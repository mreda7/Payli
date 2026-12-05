/**
 * Authentication with Better Auth: email and password, sessions in Postgres, carried by an
 * httpOnly, Secure, SameSite=Lax cookie.
 *
 * Routes, under `/api/auth`: `POST /sign-up/email`, `POST /send-verification-email`,
 * `GET /verify-email`, `POST /sign-in/email`, `POST /sign-out` and `GET /get-session`. Only these
 * reach Better Auth, each with a validated body or none at all; its other endpoints (update-user,
 * change-password…) answer 404 until a ticket exposes them with their own schema. Sign-up also
 * creates the user's company, named after `companyName`, and opens no session: the user verifies
 * their email (link sent to the web app), then signs in. Errors leave in the API format
 * (`{ error: { code, message, details: { reason } } }`), `reason` being Better Auth's code.
 *
 * Business routes use `requireAuth`: 401 without a valid session, otherwise `userId` and
 * `companyId` in the Hono context. Every query on tenant data filters on that `companyId`.
 */
import {
  CompanyLegalNameSchema,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  ResendVerificationBodySchema,
  SignInBodySchema,
  SignUpBodySchema,
  VerifyEmailQuerySchema,
  type ResendVerificationResponse,
  type SignUpResponse,
  type VerifyEmailResponse,
} from '@payli/contracts';
import { schema } from '@payli/db';
import { tagCompany } from '@payli/observability';
import { captureException } from '@sentry/hono/node';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError } from 'better-auth/api';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

import {
  existingAccountEmail,
  verificationEmail,
  verificationLink,
  type EmailMessage,
  type EmailSender,
} from './email.ts';
import { ApiError, codeForStatus } from './errors.ts';
import { validate } from './validation.ts';

export interface AuthConfig {
  db: PostgresJsDatabase<typeof schema>;
  /** Signs the session cookie: at least 32 random characters (`BETTER_AUTH_SECRET`). */
  secret: string;
  /** Public URL of the API. Defaults to `BETTER_AUTH_URL`, else the request's origin. */
  baseURL?: string | undefined;
  /** Sends the verification and "existing account" emails. */
  emailSender: EmailSender;
  /** Public URL of the web app, from configuration only (`WEB_URL`): the emails link to it. */
  webUrl: string;
}

export function createAuth({ db, secret, baseURL, emailSender, webUrl }: AuthConfig) {
  // Not awaited, as Better Auth advises: the answer must not wait on (nor time) the email
  // provider, and a failed send must not fail the sign-up.
  const send = (message: EmailMessage) => {
    void emailSender.send(message).catch((error: unknown) => {
      console.error('Email not sent', error);
      captureException(error);
    });
  };
  return betterAuth({
    secret,
    baseURL,
    // Other origins allowed to call the auth routes come from BETTER_AUTH_TRUSTED_ORIGINS.
    database: drizzleAdapter(db, { provider: 'pg', schema, usePlural: true }),
    advanced: {
      database: { generateId: 'uuid' },
      // Secure even on http://localhost, which browsers treat as a secure origin.
      useSecureCookies: true,
    },
    // Enumeration protection: sign-up answers the same for a new and a taken email, hashing the
    // password on both paths and opening no session; the address's owner learns the rest by
    // email. Sign-in is refused until the email is verified. Residual timing difference: only a
    // new email inserts rows. Better Auth's rate limit (3 sign-ups per 10 s and per IP) remains.
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      requireEmailVerification: true,
      onExistingUserSignUp: ({ user }) => {
        send(existingAccountEmail(user.email, webUrl));
        return Promise.resolve();
      },
    },
    emailVerification: {
      // Better Auth's url points to the API: the link goes to the web app's page instead.
      sendVerificationEmail: ({ user, token }) => {
        send(verificationEmail(user.email, verificationLink(webUrl, token)));
        return Promise.resolve();
      },
      // A sign-in with the right password but an unverified email sends a new link.
      sendOnSignIn: true,
      expiresIn: 3600,
    },
    // Not `required`: Better Auth would then demand it in the sign-up body. The database
    // requires it, and the hook below always sets it.
    user: { additionalFields: { companyId: { type: 'string', input: false } } },
    databaseHooks: {
      user: {
        create: {
          // The company is created first, as users.company_id is required. It is not in Better
          // Auth's transaction: if the user insert then fails (a concurrent sign-up with the
          // same email), an empty company is left behind, with no access to anything.
          before: async (user, ctx) => {
            const body = ctx?.body as { companyName?: unknown } | undefined;
            const legalName = CompanyLegalNameSchema.safeParse(body?.companyName);
            if (!legalName.success) {
              throw new APIError('BAD_REQUEST', {
                code: 'INVALID_COMPANY_NAME',
                message: 'A company name is required',
              });
            }
            const [company] = await db
              .insert(schema.companies)
              .values({ legalName: legalName.data })
              .returning({ id: schema.companies.id });
            if (!company) throw new Error('Company not created');
            return { data: { ...user, companyId: company.id } };
          },
        },
      },
    },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** Variables set by `requireAuth`. */
export interface AuthEnv {
  Variables: { userId: string; companyId: string };
}

/** 401 without a valid session; otherwise sets `userId` and `companyId` and tags Sentry. */
export function requireAuth(auth: Auth) {
  return createMiddleware<AuthEnv>(async (c, next) => {
    const { headers, response: session } = await auth.api.getSession({
      headers: c.req.raw.headers,
      returnHeaders: true,
    });
    if (!session) throw new ApiError(401, 'UNAUTHORIZED', 'Authentification requise');
    const { id: userId, companyId } = session.user;
    // users.company_id is NOT NULL: a session without it means a broken setup, never a tenant.
    if (!companyId) throw new Error('Session user without a companyId');
    // A session close to expiry is extended: send its refreshed cookie back.
    for (const cookie of headers.getSetCookie()) c.header('set-cookie', cookie, { append: true });
    c.set('userId', userId);
    c.set('companyId', companyId);
    tagCompany(companyId);
    await next();
  });
}

/** Rewrites a Better Auth error (`{ code, message }`) in the API error format. */
async function toApiFormat(res: Response): Promise<Response> {
  if (res.status < 400) return res;
  const body = (await res
    .clone()
    .json()
    .catch(() => null)) as { code?: unknown; message?: unknown } | null;
  const status = res.status as ContentfulStatusCode;
  const message =
    status >= 500
      ? 'Erreur interne du serveur'
      : typeof body?.message === 'string'
        ? body.message
        : 'Requête refusée';
  const reason = typeof body?.code === 'string' ? body.code : undefined;
  const error = { code: codeForStatus(status), message, ...(reason && { details: { reason } }) };
  const headers = new Headers(res.headers);
  headers.delete('content-length');
  headers.set('content-type', 'application/json');
  return new Response(JSON.stringify({ error }), { status, headers });
}

/**
 * Hands a request to Better Auth with only what was validated: `body` in place of the
 * original one (none when undefined), and `query` as the only query string. Headers (cookie,
 * origin) are kept, unless `withoutSession` drops the cookie.
 */
function forward(
  auth: Auth,
  c: Context,
  body?: unknown,
  query: Record<string, string> = {},
  { withoutSession = false } = {},
): Promise<Response> {
  const url = new URL(c.req.raw.url);
  url.search = new URLSearchParams(query).toString();
  const headers = new Headers(c.req.raw.headers);
  headers.delete('content-length');
  if (body === undefined) headers.delete('content-type');
  if (withoutSession) headers.delete('cookie');
  const request = new Request(url, {
    method: c.req.method,
    headers,
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  return auth.handler(request).then(toApiFormat);
}

/** Better Auth routes, to mount on `/api/auth` (its default base path). */
export function authRoutes(auth: Auth) {
  return new Hono()
    .post('/sign-up/email', validate('json', SignUpBodySchema), async (c) => {
      const res = await forward(auth, c, c.req.valid('json'));
      if (!res.ok) return res;
      // Better Auth's own body differs for a taken email (a synthetic user, without companyId):
      // one fixed body keeps the answer identical. No session cookie is set either way.
      return c.json({ status: 'verification_email_sent' } satisfies SignUpResponse, 200);
    })
    .post('/send-verification-email', validate('json', ResendVerificationBodySchema), async (c) => {
      // Without a session Better Auth answers alike for every address (500 ms floor); with one,
      // it would refuse another or a verified address (EMAIL_MISMATCH, EMAIL_ALREADY_VERIFIED).
      const res = await forward(auth, c, c.req.valid('json'), {}, { withoutSession: true });
      if (!res.ok) return res;
      return c.json(
        { status: 'verification_email_sent' } satisfies ResendVerificationResponse,
        200,
      );
    })
    .get('/verify-email', validate('query', VerifyEmailQuerySchema), async (c) => {
      // No callbackURL: Better Auth answers in JSON instead of redirecting.
      const res = await forward(auth, c, undefined, { token: c.req.valid('query').token });
      if (!res.ok) return res;
      return c.json({ status: 'verified' } satisfies VerifyEmailResponse, 200);
    })
    .post('/sign-in/email', validate('json', SignInBodySchema), (c) =>
      forward(auth, c, c.req.valid('json')),
    )
    .post('/sign-out', (c) => forward(auth, c))
    .get('/get-session', (c) => forward(auth, c));
}
