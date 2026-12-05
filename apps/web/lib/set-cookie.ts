/**
 * Parses a `Set-Cookie` header, so that a cookie set by the API (Better Auth session) can be
 * set again by the Next server on its own response: the browser only talks to Next.
 */
export interface ParsedCookie {
  name: string;
  value: string;
  options: {
    path?: string;
    domain?: string;
    maxAge?: number;
    expires?: Date;
    httpOnly?: boolean;
    secure?: boolean;
    sameSite?: 'lax' | 'strict' | 'none';
  };
}

const SAME_SITE = new Set(['lax', 'strict', 'none']);

function isSameSite(value: string): value is 'lax' | 'strict' | 'none' {
  return SAME_SITE.has(value);
}

export function parseSetCookie(header: string): ParsedCookie | null {
  const [pair = '', ...attributes] = header.split(';');
  const separator = pair.indexOf('=');
  if (separator <= 0) return null;
  const name = pair.slice(0, separator).trim();
  const rawValue = pair.slice(separator + 1).trim();
  let value: string;
  try {
    value = decodeURIComponent(rawValue);
  } catch {
    value = rawValue;
  }

  const options: ParsedCookie['options'] = {};
  for (const attribute of attributes) {
    const [rawKey = '', ...rest] = attribute.split('=');
    const key = rawKey.trim().toLowerCase();
    const attrValue = rest.join('=').trim();
    if (key === 'path') options.path = attrValue;
    else if (key === 'domain') options.domain = attrValue;
    else if (key === 'max-age' && /^-?\d+$/.test(attrValue)) options.maxAge = Number(attrValue);
    else if (key === 'expires') {
      const date = new Date(attrValue);
      if (!Number.isNaN(date.getTime())) options.expires = date;
    } else if (key === 'httponly') options.httpOnly = true;
    else if (key === 'secure') options.secure = true;
    else if (key === 'samesite') {
      const sameSite = attrValue.toLowerCase();
      if (isSameSite(sameSite)) options.sameSite = sameSite;
    }
  }
  return { name, value, options };
}
