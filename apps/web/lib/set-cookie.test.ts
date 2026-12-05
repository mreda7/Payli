import { describe, expect, it } from 'vitest';

import { parseSetCookie } from './set-cookie';

describe('parseSetCookie', () => {
  it('reads the name, the decoded value and every attribute of a Better Auth cookie', () => {
    const parsed = parseSetCookie(
      '__Secure-better-auth.session_token=abc.def%3D; Max-Age=604800; Path=/; HttpOnly; Secure; SameSite=Lax',
    );
    expect(parsed).toEqual({
      name: '__Secure-better-auth.session_token',
      value: 'abc.def=',
      options: { maxAge: 604800, path: '/', httpOnly: true, secure: true, sameSite: 'lax' },
    });
  });

  it('keeps an expiry date and a zero Max-Age (cookie deletion)', () => {
    const parsed = parseSetCookie(
      'token=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/',
    );
    expect(parsed?.value).toBe('');
    expect(parsed?.options.maxAge).toBe(0);
    expect(parsed?.options.expires).toEqual(new Date(0));
  });

  it('ignores unknown attributes, invalid values and malformed headers', () => {
    expect(parseSetCookie('a=b; SameSite=Weird; Max-Age=soon; Priority=High')).toEqual({
      name: 'a',
      value: 'b',
      options: {},
    });
    expect(parseSetCookie('no-equal-sign')).toBeNull();
    expect(parseSetCookie('=value')).toBeNull();
  });

  it('keeps a value that is not URI-encoded as it is', () => {
    expect(parseSetCookie('a=100%; Path=/')?.value).toBe('100%');
  });
});
