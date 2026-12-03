import type { ErrorEvent, StreamedSpanJSON } from '@sentry/core';
import { describe, expect, it } from 'vitest';

import { FILTERED, scrubEvent, scrubSpan, scrubString, scrubValue } from './scrub.ts';

describe('scrubString', () => {
  it.each([
    ['contact jean.dupont+paie@exemple.fr', 'contact [email]'],
    ['NIR 1 85 05 78 006 084 36 invalide', 'NIR [nir] invalide'],
    ['NIR 185057800608436', 'NIR [nir]'],
    ['né en Corse : 2 90 12 2A 004 123', 'né en Corse : [nir]'],
    ['salaire de 2 345,67 € brut', 'salaire de [montant] brut'],
    ['total 1500.00 EUR', 'total [montant]'],
    ['formaté 2\u202f345,67\u00a0€', 'formaté [montant]'],
  ])('masks %s', (input, expected) => {
    expect(scrubString(input)).toBe(expected);
  });

  it.each([
    // Query strings are dropped whole, whatever their parameter names.
    ['/payroll?salary=2500&page=2', '/payroll?[Filtered]'],
    ['https://api.payli.fr/x?grossCents=250000#top', 'https://api.payli.fr/x?[Filtered]#top'],
    ['GET /employees/42?nir=185057800608436', 'GET /employees/42?[Filtered]'],
    ['/payroll?%73alary=2500&page=2', '/payroll?[Filtered]'],
    ['/payroll?page=2,net=1950&filter[grossPay]=2500', '/payroll?[Filtered]'],
    ['/payroll/page=2?net=1950', '/payroll/page=2?[Filtered]'],
    ['/x?page=2&month=2026-11?salary=2500', '/x?[Filtered]'],
    ['/payroll?netCents=0', '/payroll?[Filtered]'],
    ['/payroll?amount=-15000', '/payroll?[Filtered]'],
    ['/payroll?salary=2345.675', '/payroll?[Filtered]'],
    ['/payroll?grossCents=9007199254740991', '/payroll?[Filtered]'],
    // Bare query values, without any key=value pair.
    ['/health?7319468', '/health?[Filtered]'],
    ['https://api.payli.fr/x?185057800608436#top', 'https://api.payli.fr/x?[Filtered]#top'],
    ['?net=1950', '?[Filtered]'],
    // Encoded characters that would end the query once decoded.
    ['/health?x=ok%207319468', '/health?[Filtered]'],
    ['/health?x=%23%207319468', '/health?[Filtered]'],
    ['/health?x=%22%3E7319468', '/health?[Filtered]'],
    // A question mark in prose is not a query string.
    ['Pourquoi ? Le calcul est refusé.', 'Pourquoi ? Le calcul est refusé.'],
    ['Why? Because it failed.', 'Why? Because it failed.'],
    ['Encore raté?', 'Encore raté?'],
  ])('drops the query string in %s', (input, expected) => {
    expect(scrubString(input)).toBe(expected);
  });

  it.each([
    // Outside query strings, key=value pairs are still filtered by key (safety net).
    ['net=1950;mode=draft', 'net=[Filtered];mode=draft'],
    ['token=abc&month=2026-11', 'token=[Filtered]&month=2026-11'],
    // The value runs to the next separator: the rest of the path is dropped too (fail closed).
    ['/payroll/salary=2500/edit', '/payroll/salary=[Filtered]'],
    ['calcul refusé net=1950 mois=11', 'calcul refusé net=[Filtered] mois=11'],
    ['/payroll/page=2/net=1950', '/payroll/page=2/net=[Filtered]'],
    ['token=ab/cd&page=2', 'token=[Filtered]&page=2'],
  ])('filters sensitive key=value pairs in %s', (input, expected) => {
    expect(scrubString(input)).toBe(expected);
  });

  it.each([
    // Any character that cannot be part of a key separates pairs.
    ['page=2,net=1950', 'page=2,net=[Filtered]'],
    ['page=2|net=1950', 'page=2|net=[Filtered]'],
    ['(net=1950)', '(net=[Filtered])'],
    // Bracketed, dotted, compound and upper-case keys.
    ['filter[net]=1950&page=2', 'filter[net]=[Filtered]&page=2'],
    ['user.net=1950', 'user.net=[Filtered]'],
    ['payroll.grossPay=2500&page=2', 'payroll.grossPay=[Filtered]&page=2'],
    ['netPay=1950 brutMensuel=2500', 'netPay=[Filtered] brutMensuel=[Filtered]'],
    ['NET=1950', 'NET=[Filtered]'],
    ['prime=300 cotisations=450', 'prime=[Filtered] cotisations=[Filtered]'],
    // "key: value" in messages, JSON and dict-like text.
    ['salaire invalide (net: 1950, mois: 11)', 'salaire invalide (net: [Filtered], mois: 11)'],
    ['{"netCents":180000,"page":2}', '{"netCents":[Filtered],"page":2}'],
    ["{'salary': 2500, 'page': 2}", "{'salary': [Filtered], 'page': 2}"],
    ['{"nir":"1 85 05 78 006 084 36","id":"e_1"}', '{"nir":[Filtered],"id":"e_1"}'],
    // Bracketed values are dropped whole, nesting included.
    ['{"salaries":[1950,2000],"page":2}', '{"salaries":[Filtered],"page":2}'],
    ['{"salaries":[1950, 2000],"page":2}', '{"salaries":[Filtered],"page":2}'],
    ['{"net":{"amount":1950, "label":"a]b"},"page":2}', '{"net":[Filtered],"page":2}'],
    ['{"nir":"1 85 \\"x\\" 05","page":2}', '{"nir":[Filtered],"page":2}'],
    // JSON escaped inside a string.
    ['body={\\"a\\":1}', 'body=[Filtered]'],
    [
      'payload={\\"netCents\\":180000,\\"page\\":2}',
      'payload={\\"netCents\\":[Filtered],\\"page\\":2}',
    ],
    ['{\\"salary\\":\\"2 500\\",\\"page\\":2}', '{\\"salary\\":[Filtered],\\"page\\":2}'],
    // "salarie" (employee) is not a payroll amount: employee ids stay readable.
    ['salarieId=e_42', 'salarieId=e_42'],
    // Decimals and digit groups stay together.
    ['net=1950,50&page=2', 'net=[Filtered]&page=2'],
    ['salary: 2 345,67 brut', 'salary: [Filtered] brut'],
    // Percent-encoded text is checked once decoded.
    ['/login?next=%2Fpayroll%3Fnet%3D1950', '/login?[Filtered]'],
    ['next=%2Fpayroll%2Fnet%3D1950', 'next=/payroll/net=[Filtered]'],
    ['contact jean%40exemple.fr', 'contact [email]'],
    // A malformed sequence elsewhere does not stop the decoding of valid ones.
    ['taux 5% /payroll/net%3D1950', 'taux 5% /payroll/net=[Filtered]'],
    ['100%zz&next=%2Fx%3Fsalary%3D2500', '100%zz&next=/x?[Filtered]'],
  ])('filters %s', (input, expected) => {
    expect(scrubString(input)).toBe(expected);
  });

  it.each([
    'GET https://api.payli.fr/health 503',
    'Error: boom at handler (app.ts:12:5)',
    'clôture à 12:30, page=2',
    'network.peer.address=10.0.0.1 server.address=api.payli.fr',
    'payload=ok primetime=1 internet=on',
  ])('keeps %s', (input) => {
    expect(scrubString(input)).toBe(input);
  });

  it('keeps technical values', () => {
    const text = 'GET /health 503 in 12 ms, trace 4bf92f3577b34da6a3ce929d0e0e4736';
    expect(scrubString(text)).toBe(text);
  });
});

describe('scrubValue', () => {
  it('filters sensitive keys at any depth, whatever their casing', () => {
    expect(
      scrubValue({
        employee: {
          NIR: '185057800608436',
          grossSalaryCents: 250_000,
          net: 1950,
          firstName: 'Jean',
        },
        lines: [{ montant_brut: 100, label: 'Prime' }],
        headers: { Authorization: 'Bearer x', Cookie: 'session=y', 'x-auth-token': 'z' },
        user_email: 'a@b.fr',
      }),
    ).toEqual({
      employee: { NIR: FILTERED, grossSalaryCents: FILTERED, net: FILTERED, firstName: 'Jean' },
      lines: [{ montant_brut: FILTERED, label: 'Prime' }],
      headers: { Authorization: FILTERED, Cookie: FILTERED, 'x-auth-token': FILTERED },
      user_email: FILTERED,
    });
  });

  it('drops a subtree too deep to inspect instead of sending it unchecked', () => {
    let deep: unknown = { info: 'NIR 185057800608436' };
    for (let level = 0; level < 22; level++) deep = { level: deep };
    const scrubbed = JSON.stringify(scrubValue(deep));
    expect(scrubbed).not.toContain('185057800608436');
    expect(scrubbed).toContain(FILTERED);
  });

  it('filters compound payroll keys', () => {
    expect(
      scrubValue({
        netPay: 1,
        grossPay: 2,
        brutMensuel: 3,
        prime: 4,
        cotisations: 5,
        numeroSecu: 6,
      }),
    ).toEqual({
      netPay: FILTERED,
      grossPay: FILTERED,
      brutMensuel: FILTERED,
      prime: FILTERED,
      cotisations: FILTERED,
      numeroSecu: FILTERED,
    });
  });

  it('leaves non-sensitive keys and primitives alone', () => {
    expect(scrubValue({ status: 503, route: '/health', ok: false, nothing: null })).toEqual({
      status: 503,
      route: '/health',
      ok: false,
      nothing: null,
    });
  });
});

describe('scrubEvent', () => {
  it('keeps only allowlisted request, context, breadcrumb and user data', () => {
    const event: ErrorEvent = {
      type: undefined,
      message: 'Échec pour jean@exemple.fr',
      exception: { values: [{ type: 'Error', value: 'NIR 185057800608436 refusé' }] },
      request: {
        method: 'POST',
        url: 'https://api.payli.fr/employees/42?net=1950&page=2',
        query_string: 'net=1950&page=2',
        data: { nir: '185057800608436', salary: 3000 },
        cookies: { session: 'abc' },
        env: { REMOTE_ADDR: '1.2.3.4' },
        headers: {
          'User-Agent': 'Firefox',
          'content-type': 'application/json',
          cookie: 'session=abc',
          'x-forwarded-for': '1.2.3.4',
          'x-payroll-context': 'net 1950',
        },
      },
      user: { id: 'u_1', email: 'jean@exemple.fr', ip_address: '1.2.3.4' },
      breadcrumbs: [
        { category: 'console', message: 'salaire 1950 calculé', level: 'log' },
        {
          type: 'http',
          category: 'fetch',
          data: { method: 'GET', url: '/payroll?net=1950', status_code: 200, body: 'x' },
        },
      ],
      contexts: {
        os: { name: 'macOS' },
        payroll: { netCents: 180_000 },
        response: { status_code: 503, headers: { 'set-cookie': 'a=b' } },
        trace: {
          trace_id: 't',
          span_id: 's',
          data: { 'http.route': '/employees/:id', 'payroll.net': 1950 },
        },
      },
      extra: { anything: 'free-form 1950' },
      tags: { companyId: 'c_1' },
    };

    expect(scrubEvent(event)).toEqual({
      type: undefined,
      message: 'Échec pour [email]',
      exception: { values: [{ type: 'Error', value: 'NIR [nir] refusé' }] },
      request: {
        method: 'POST',
        url: 'https://api.payli.fr/employees/42?[Filtered]',
        headers: { 'User-Agent': 'Firefox', 'content-type': 'application/json' },
      },
      user: { id: 'u_1' },
      breadcrumbs: [
        {
          type: 'http',
          category: 'fetch',
          data: { method: 'GET', url: '/payroll?[Filtered]', status_code: 200 },
        },
      ],
      contexts: {
        os: { name: 'macOS' },
        response: { status_code: 503 },
        trace: { trace_id: 't', span_id: 's', data: { 'http.route': '/employees/:id' } },
      },
      tags: { companyId: 'c_1' },
    });
  });

  it('keeps only the listed sampling fields of the SDK metadata', () => {
    const event = {
      type: undefined,
      sdkProcessingMetadata: {
        dynamicSamplingContext: {
          trace_id: 't1',
          public_key: 'k1',
          transaction: 'GET /payroll?net=7319468',
          salary: 7319468,
          nested: { net: 7319468 },
        },
        normalizedRequest: { data: 'net 7319468' },
      },
    } as unknown as ErrorEvent;
    expect(scrubEvent(event).sdkProcessingMetadata).toEqual({
      dynamicSamplingContext: {
        trace_id: 't1',
        public_key: 'k1',
        transaction: 'GET /payroll?[Filtered]',
      },
    });
  });

  it('drops custom tags, context fields, trace tags, frame variables and message params', () => {
    const event = {
      type: undefined,
      event_id: 'e1',
      unknownField: { salary: 7319468 },
      spans: [{ data: { salary: 7319468 } }],
      measurements: { salary: { value: 7319468 } },
      logentry: { message: 'calcul pour %s', params: [7319468] },
      tags: { companyId: 'c_1', level: 'error', payrollRun: 7319468 },
      contexts: {
        os: { name: 'Linux', details: { value: 7319468 } },
        runtime: { name: 'node', version: 'v26.0.0', argv: ['--salary=7319468'] },
        payroll: { net: 7319468 },
        trace: { trace_id: 't', span_id: 's', op: 'http.server', tags: { salary: 7319468 } },
      },
      exception: {
        values: [
          {
            type: 'Error',
            value: 'boom',
            mechanism: { type: 'onerror', handled: false, data: { amount: 7319468 } },
            stacktrace: {
              frames: [{ filename: 'app.ts', lineno: 3, vars: { netCents: 7319468 } }],
            },
          },
        ],
      },
    } as unknown as ErrorEvent; // unknownField and partial spans: deliberately off-type

    const scrubbed = scrubEvent(event);
    expect(JSON.stringify(scrubbed)).not.toContain('7319468');
    expect(scrubbed).toEqual({
      type: undefined,
      event_id: 'e1',
      logentry: { message: 'calcul pour %s' },
      tags: { companyId: 'c_1', level: 'error' },
      contexts: {
        os: { name: 'Linux' },
        runtime: { name: 'node', version: 'v26.0.0' },
        trace: { trace_id: 't', span_id: 's', op: 'http.server' },
      },
      exception: {
        values: [
          {
            type: 'Error',
            value: 'boom',
            mechanism: { type: 'onerror', handled: false },
            stacktrace: { frames: [{ filename: 'app.ts', lineno: 3 }] },
          },
        ],
      },
    });
  });

  it('masks an email or a NIR put in the user id', () => {
    const event: ErrorEvent = { type: undefined, user: { id: 'jean@exemple.fr' } };
    expect(scrubEvent(event).user).toEqual({ id: '[email]' });
  });

  it('does not mutate the original event', () => {
    const event: ErrorEvent = { type: undefined, user: { id: 'u_1', email: 'a@b.fr' } };
    scrubEvent(event);
    expect(event.user?.email).toBe('a@b.fr');
  });
});

describe('scrubSpan', () => {
  const span: StreamedSpanJSON = {
    trace_id: '0123456789abcdef0123456789abcdef',
    span_id: '89abcdef01234567',
    name: 'GET /employees?email=jean@exemple.fr',
    start_timestamp: 1,
    status: 'ok',
    is_segment: true,
    attributes: {
      'sentry.op': 'http.server',
      'http.route': '/employees',
      'http.request.method': 'GET',
      'http.response.status_code': 200,
      'url.full': 'http://localhost:3001/employees?email=jean@exemple.fr',
      'url.path': '/employees',
      'url.query': 'email=jean@exemple.fr',
      'http.request.header.user-agent': ['Firefox'],
      'http.request.header.cookie': ['session=abc'],
      'http.request.header.x-payroll': ['net 1950'],
      'client.address': '1.2.3.4',
      'db.system': 'postgresql',
      'db.query.text': 'select * from payslips where net = 1950',
      'payroll.netCents': 180_000,
      companyId: 'c_1',
    },
  };

  it('keeps allowlisted attributes only, with query strings dropped', () => {
    expect(scrubSpan(span)).toEqual({
      ...span,
      name: 'GET /employees?[Filtered]',
      attributes: {
        'sentry.op': 'http.server',
        'http.route': '/employees',
        'http.request.method': 'GET',
        'http.response.status_code': 200,
        'url.full': 'http://localhost:3001/employees?[Filtered]',
        'url.path': '/employees',
        'http.request.header.user-agent': ['Firefox'],
        'db.system': 'postgresql',
        companyId: 'c_1',
      },
    });
  });

  it('drops attributes with a sensitive key, even under an allowed prefix', () => {
    const attributes = { 'next.salary': 1950, 'hono.netCents': 1950, 'url.path': '/x' };
    expect(scrubSpan({ ...span, attributes }).attributes).toEqual({ 'url.path': '/x' });
  });

  it('applies the allowlist to link attributes', () => {
    const links = [
      { trace_id: 'a', span_id: 'b', attributes: { 'sentry.link.type': 'previous', netCents: 1 } },
    ];
    expect(scrubSpan({ ...span, links }).links).toEqual([
      { trace_id: 'a', span_id: 'b', attributes: { 'sentry.link.type': 'previous' } },
    ]);
  });
});
