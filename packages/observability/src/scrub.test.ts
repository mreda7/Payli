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
    ['/payroll?salary=2500&page=2', '/payroll?salary=[Filtered]&page=2'],
    [
      'https://api.payli.fr/x?grossCents=250000#top',
      'https://api.payli.fr/x?grossCents=[Filtered]#top',
    ],
    ['net=1950;mode=draft', 'net=[Filtered];mode=draft'],
    ['token=abc&month=2026-11', 'token=[Filtered]&month=2026-11'],
    // Short exact names after a path, which a greedy name capture would miss.
    ['/payroll?net=1950&page=2', '/payroll?net=[Filtered]&page=2'],
    ['GET /employees/42?nir=185057800608436', 'GET /employees/42?nir=[Filtered]'],
    // Percent-encoded names are decoded before the check; malformed ones are filtered.
    ['/payroll?%73alary=2500&page=2', '/payroll?salary=[Filtered]&page=2'],
    ['/payroll?%E0%A4%A=1&page=2', '/payroll?%E0%A4%A=[Filtered]&page=2'],
    // Path segments and messages.
    // The value runs to the next separator: the rest of the path is dropped too (fail closed).
    ['/payroll/salary=2500/edit', '/payroll/salary=[Filtered]'],
    ['calcul refusé net=1950 mois=11', 'calcul refusé net=[Filtered] mois=11'],
    // A harmless pair must not hide a later sensitive one.
    ['/payroll/page=2?net=1950', '/payroll/page=2?net=[Filtered]'],
    ['/payroll/page=2/net=1950', '/payroll/page=2/net=[Filtered]'],
    ['/x?page=2&month=2026-11?salary=2500', '/x?page=2&month=2026-11?salary=[Filtered]'],
    // A sensitive value is dropped whole, even when it contains "/" or "?".
    ['token=ab/cd?ef&page=2', 'token=[Filtered]&page=2'],
    // Amount boundaries: zero, negative, half cent, large.
    ['/payroll?netCents=0&month=2026-11', '/payroll?netCents=[Filtered]&month=2026-11'],
    ['/payroll?amount=-15000&month=2026-11', '/payroll?amount=[Filtered]&month=2026-11'],
    ['/payroll?salary=2345.675&month=2026-11', '/payroll?salary=[Filtered]&month=2026-11'],
    ['/payroll?grossCents=9007199254740991&page=2', '/payroll?grossCents=[Filtered]&page=2'],
  ])('filters sensitive query parameters in %s', (input, expected) => {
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
    ['/login?next=%2Fpayroll%3Fnet%3D1950', '/login?next=/payroll?net=[Filtered]'],
    ['contact jean%40exemple.fr', 'contact [email]'],
    // A malformed sequence elsewhere does not stop the decoding of valid ones.
    ['taux 5% /payroll?net%3D1950', 'taux 5% /payroll?net=[Filtered]'],
    ['100%zz&next=%2Fx%3Fsalary%3D2500', '100%zz&next=/x?salary=[Filtered]'],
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
  it('scrubs an error event: body, user, message, exception, breadcrumbs, extra', () => {
    const event: ErrorEvent = {
      type: undefined,
      message: 'Échec pour jean@exemple.fr',
      exception: { values: [{ type: 'Error', value: 'NIR 185057800608436 refusé' }] },
      request: {
        url: 'https://api.payli.fr/employees/page=2?net=1950&email=jean@exemple.fr',
        data: { nir: '185057800608436', salary: 3000 },
        headers: { cookie: 'session=abc', 'user-agent': 'Firefox' },
      },
      user: { id: 'u_1', email: 'jean@exemple.fr', ip_address: '1.2.3.4' },
      breadcrumbs: [
        { message: 'paie de 2 000 € calculée', data: { url: '/payroll', amount: 2000 } },
      ],
      extra: { salaireBrutCents: 300_000 },
      tags: { companyId: 'c_1' },
    };

    expect(scrubEvent(event)).toEqual({
      type: undefined,
      message: 'Échec pour [email]',
      exception: { values: [{ type: 'Error', value: 'NIR [nir] refusé' }] },
      request: {
        url: 'https://api.payli.fr/employees/page=2?net=[Filtered]&email=[Filtered]',
        data: FILTERED,
        headers: { cookie: FILTERED, 'user-agent': 'Firefox' },
      },
      user: { id: 'u_1' },
      breadcrumbs: [
        { message: 'paie de [montant] calculée', data: { url: '/payroll', amount: FILTERED } },
      ],
      extra: { salaireBrutCents: FILTERED },
      tags: { companyId: 'c_1' },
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
  it('keeps tracing attributes and filters headers, PII and amounts', () => {
    const span: StreamedSpanJSON = {
      trace_id: '0123456789abcdef0123456789abcdef',
      span_id: '89abcdef01234567',
      name: 'GET /employees?email=jean@exemple.fr',
      start_timestamp: 1,
      status: 'ok',
      is_segment: true,
      attributes: {
        'http.route': '/employees',
        'http.response.status_code': 200,
        'url.full': 'http://localhost:3001/employees?email=jean@exemple.fr',
        'url.path': '/employees/page=2/net=1950',
        'http.request.header.cookie': ['session=abc'],
        'http.request.header.authorization': ['Bearer x'],
        'http.request.header.sentry-trace': ['0123456789abcdef0123456789abcdef-89abcdef01234567-1'],
        'payroll.netCents': 180_000,
        companyId: 'c_1',
      },
    };

    expect(
      scrubSpan({ ...span, links: [{ trace_id: 'a', span_id: 'b', attributes: { netCents: 1 } }] })
        .links,
    ).toEqual([{ trace_id: 'a', span_id: 'b', attributes: { netCents: FILTERED } }]);
    expect(scrubSpan(span)).toEqual({
      ...span,
      name: 'GET /employees?email=[Filtered]',
      attributes: {
        'http.route': '/employees',
        'http.response.status_code': 200,
        'url.full': 'http://localhost:3001/employees?email=[Filtered]',
        'url.path': '/employees/page=2/net=[Filtered]',
        'http.request.header.cookie': FILTERED,
        'http.request.header.authorization': FILTERED,
        'http.request.header.sentry-trace': ['0123456789abcdef0123456789abcdef-89abcdef01234567-1'],
        'payroll.netCents': FILTERED,
        companyId: 'c_1',
      },
    });
  });
});
