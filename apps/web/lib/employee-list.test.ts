import { describe, expect, it } from 'vitest';

import { employeeListHref, pageCount, readEmployeeListParams } from './employee-list';

describe('readEmployeeListParams', () => {
  it('defaults to the first page of the active employees', () => {
    expect(readEmployeeListParams({})).toEqual({ page: 1, archived: false });
  });

  it('reads the page and the archived filter', () => {
    expect(readEmployeeListParams({ page: '3', archived: 'true' })).toEqual({
      page: 3,
      archived: true,
    });
    expect(readEmployeeListParams({ archived: 'false' })).toEqual({ page: 1, archived: false });
  });

  it.each(['0', '-2', '1.5', 'abc', '', '2abc'])('falls back to page 1 for %j', (page) => {
    expect(readEmployeeListParams({ page }).page).toBe(1);
  });

  it('only reads "true" as the archived filter', () => {
    expect(readEmployeeListParams({ archived: 'yes' }).archived).toBe(false);
    expect(readEmployeeListParams({ archived: '1' }).archived).toBe(false);
  });

  it('takes the first value of a repeated parameter', () => {
    expect(readEmployeeListParams({ page: ['2', '5'], archived: ['true', 'false'] })).toEqual({
      page: 2,
      archived: true,
    });
  });

  it('never reads a search text from the URL', () => {
    expect(readEmployeeListParams({ q: 'Durand' })).toEqual({ page: 1, archived: false });
  });
});

describe('employeeListHref', () => {
  it('leaves the defaults out of the URL', () => {
    expect(employeeListHref({ page: 1, archived: false })).toBe('/employees');
  });

  it('puts only the page and the archived filter in the URL', () => {
    expect(employeeListHref({ page: 2, archived: false })).toBe('/employees?page=2');
    expect(employeeListHref({ page: 1, archived: true })).toBe('/employees?archived=true');
    expect(employeeListHref({ page: 3, archived: true })).toBe('/employees?archived=true&page=3');
  });
});

describe('pageCount', () => {
  it('counts at least one page, even with no employee', () => {
    expect(pageCount(0, 20)).toBe(1);
  });

  it('rounds up to a last, partial page', () => {
    expect(pageCount(20, 20)).toBe(1);
    expect(pageCount(21, 20)).toBe(2);
    expect(pageCount(40, 20)).toBe(2);
    expect(pageCount(41, 20)).toBe(3);
  });
});
