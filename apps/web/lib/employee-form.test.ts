import { EmployeeInputSchema, type Employee } from '@payli/contracts';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';

import fr from '../messages/fr.json';
import { ApiClientError } from './api';
import {
  EMPTY_EMPLOYEE_VALUES,
  describeEmployeeError,
  employeeFormValues,
  parseEuros,
  parseHours,
  toEmployeeInput,
  validateEmployeeForm,
  type EmployeeFormValues,
} from './employee-form';

const tErrors = createTranslator({ locale: 'fr', messages: fr, namespace: 'errors' });
const tEmployee = createTranslator({
  locale: 'fr',
  messages: fr,
  namespace: 'employees.form.errors',
});
const messages = fr.employees.form.errors;

// Fictitious employee; the NIR key is 97 − (first 13 digits mod 97).
const values: EmployeeFormValues = {
  ...EMPTY_EMPLOYEE_VALUES,
  lastName: 'Durand',
  firstName: 'Léa',
  nir: '185057800608491',
  birthDate: '1990-04-12',
  addressLine1: '8 rue des Lilas',
  postalCode: '69003',
  city: 'Lyon',
  jobTitle: 'Vendeuse',
  status: 'non_cadre',
  contractType: 'CDI',
  hireDate: '2024-09-02',
  baseSalary: '1 897,35',
};

describe('parseEuros', () => {
  it.each([
    ['1 897,35', 189_735],
    ['1 897,35 €', 189_735],
    ['1897.35', 189_735],
    ['1897,3', 189_730],
    ['2100', 210_000],
    ['0', 0],
  ])('reads %j as %i cents', (text, cents) => {
    expect(parseEuros(text)).toBe(cents);
  });

  it.each(['', '  ', 'abc', '1,234', '-5', '12,3,4', '1 897,35 $', '1e3'])('refuses %j', (text) => {
    expect(parseEuros(text)).toBeNull();
  });
});

describe('parseHours', () => {
  it.each([
    ['151,67', 15_167],
    ['151.67', 15_167],
    ['151', 15_100],
    ['35,5', 3_550],
  ])('reads %j as %i hundredths of an hour', (text, hundredths) => {
    expect(parseHours(text)).toBe(hundredths);
  });

  it.each(['', 'abc', '151,678', '-1', '151 h'])('refuses %j', (text) => {
    expect(parseHours(text)).toBeNull();
  });
});

describe('toEmployeeInput', () => {
  it('converts the typed amounts and keeps 151,67 h by default', () => {
    expect(EMPTY_EMPLOYEE_VALUES.monthlyHours).toBe('151,67');
    expect(EmployeeInputSchema.parse(toEmployeeInput(values))).toMatchObject({
      baseSalary: 189_735,
      monthlyHours: 15_167,
      pasRate: null,
      exitDate: null,
      addressLine2: null,
      classification: null,
    });
  });

  it('reads a PAS rate in percent as a Rate', () => {
    expect(EmployeeInputSchema.parse(toEmployeeInput({ ...values, pasRate: '7,5' })).pasRate).toBe(
      75_000,
    );
  });

  it('reads a blank PAS rate as the neutral rate', () => {
    expect(toEmployeeInput({ ...values, pasRate: '  ' }).pasRate).toBeNull();
  });

  it('keeps an exit date when one is typed', () => {
    expect(toEmployeeInput({ ...values, exitDate: '2025-08-31' }).exitDate).toBe('2025-08-31');
  });
});

describe('validateEmployeeForm', () => {
  it('returns the parsed input of a valid form', () => {
    const result = validateEmployeeForm(values);
    expect(result.ok && result.input.baseSalary).toBe(189_735);
  });

  it('refuses unreadable amounts on their own fields', () => {
    const result = validateEmployeeForm({
      ...values,
      baseSalary: '1 897,355',
      monthlyHours: 'beaucoup',
      pasRate: '7,5,1',
    });
    if (result.ok) throw new Error('expected an invalid form');
    expect(describeEmployeeError(result.error, tErrors, tEmployee, 'fr').fields).toEqual({
      baseSalary: messages.salaryInvalid,
      monthlyHours: messages.hoursInvalid,
      pasRate: messages.pasRateInvalid,
    });
  });

  it('gives each rule of the contract its French message, under its field', () => {
    const result = validateEmployeeForm({
      ...values,
      lastName: ' ',
      nir: '185057800608490',
      postalCode: '6900',
      status: '',
      exitDate: '2024-09-01',
    });
    if (result.ok) throw new Error('expected an invalid form');
    expect(describeEmployeeError(result.error, tErrors, tEmployee, 'fr')).toEqual({
      fields: {
        lastName: messages.required,
        nir: messages.nirKey,
        postalCode: messages.postalCodeFormat,
        status: messages.required,
        exitDate: messages.exitBeforeHire,
      },
    });
  });

  it('tells a NIR of the wrong length from one with a wrong key', () => {
    const result = validateEmployeeForm({ ...values, nir: '18505780060849' });
    if (result.ok) throw new Error('expected an invalid form');
    expect(describeEmployeeError(result.error, tErrors, tEmployee, 'fr').fields).toEqual({
      nir: messages.nirFormat,
    });
  });

  it('refuses an employee under 14 on the hire date, on the birth date', () => {
    const result = validateEmployeeForm({ ...values, birthDate: '2015-01-01' });
    if (result.ok) throw new Error('expected an invalid form');
    expect(describeEmployeeError(result.error, tErrors, tEmployee, 'fr').fields).toEqual({
      birthDate: messages.tooYoung,
    });
  });
});

describe('describeEmployeeError', () => {
  it('shows the SMIC minimum sent by the API under the salary', () => {
    const error = new ApiClientError(422, 'SALARY_BELOW_SMIC', 'Salaire sous le SMIC', {
      minimumSalary: 180_180,
      smicHourly: 1_188,
      referenceDate: '2026-12-09',
    });
    const { message, fields } = describeEmployeeError(error, tErrors, tEmployee, 'fr');
    expect(message).toBeUndefined();
    expect(fields.baseSalary).toContain('SMIC');
    expect(fields.baseSalary).toContain('1 801,80 €');
  });

  it('keeps the generic SMIC message when the details are unreadable', () => {
    const error = new ApiClientError(422, 'SALARY_BELOW_SMIC', 'Salaire sous le SMIC');
    expect(describeEmployeeError(error, tErrors, tEmployee, 'fr')).toEqual({
      fields: { baseSalary: fr.errors.codes.SALARY_BELOW_SMIC },
    });
  });

  it('puts a NIR already taken under the NIR field', () => {
    const error = new ApiClientError(409, 'EMPLOYEE_NIR_TAKEN', 'NIR déjà utilisé');
    expect(describeEmployeeError(error, tErrors, tEmployee, 'fr')).toEqual({
      fields: { nir: fr.errors.codes.EMPLOYEE_NIR_TAKEN },
    });
  });

  it('keeps the generic message for an error that is not about a field', () => {
    const error = new ApiClientError(409, 'EMPLOYEE_ARCHIVED', 'Archivé');
    expect(describeEmployeeError(error, tErrors, tEmployee, 'fr')).toEqual({
      message: fr.errors.codes.EMPLOYEE_ARCHIVED,
      fields: {},
    });
  });
});

describe('employeeFormValues', () => {
  it('writes an employee back as typed text, read again unchanged', () => {
    const employee = {
      ...EmployeeInputSchema.parse(toEmployeeInput({ ...values, pasRate: '7,5' })),
      id: '00000000-0000-4000-8000-000000000000',
      archivedAt: null,
      createdAt: '2026-12-09T10:00:00.000Z',
      updatedAt: '2026-12-09T10:00:00.000Z',
    } as Employee;
    const typed = employeeFormValues(employee);
    expect(typed).toMatchObject({ monthlyHours: '151,67', pasRate: '7,5', exitDate: '' });
    expect(parseEuros(typed.baseSalary)).toBe(189_735);
    expect(EmployeeInputSchema.parse(toEmployeeInput(typed))).toEqual(
      EmployeeInputSchema.parse(toEmployeeInput({ ...values, pasRate: '7,5' })),
    );
  });
});

describe('conversion edge cases', () => {
  it('reads an amount under one euro and refuses one of 11 digits', () => {
    expect(parseEuros('0,05')).toBe(5);
    expect(parseEuros('12345678901')).toBeNull();
  });

  it.each([
    [5, 0, '0,05', '0'],
    [189_735, 1_000_000, '1897,35', '100'],
  ])(
    'writes back a salary of %i cents and a PAS rate of %i, read again unchanged',
    (baseSalary, pasRate, salaryText, rateText) => {
      const employee = {
        ...EmployeeInputSchema.parse(toEmployeeInput(values)),
        baseSalary,
        pasRate,
        id: '00000000-0000-4000-8000-000000000000',
        archivedAt: null,
        createdAt: '2026-12-09T10:00:00.000Z',
        updatedAt: '2026-12-09T10:00:00.000Z',
      } as Employee;
      const typed = employeeFormValues(employee);
      expect(typed).toMatchObject({ baseSalary: salaryText, pasRate: rateText });
      expect(EmployeeInputSchema.parse(toEmployeeInput(typed))).toMatchObject({
        baseSalary,
        pasRate,
      });
    },
  );
});
