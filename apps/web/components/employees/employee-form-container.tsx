'use client';

import type { Employee, ParsedEmployeeInput } from '@payli/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { createEmployee, updateEmployee } from '@/app/(app)/employees/actions';
import {
  EmployeeFormView,
  type EmployeeFocusRequest,
} from '@/components/employees/employee-form-view';
import { ApiClientError } from '@/lib/api';
import {
  EMPLOYEE_FIELDS,
  EMPTY_EMPLOYEE_VALUES,
  describeEmployeeError,
  employeeFormValues,
  validateEmployeeForm,
  type EmployeeField,
  type EmployeeFormError,
} from '@/lib/employee-form';
import { queryKeys } from '@/lib/query-keys';

export interface EmployeeFormContainerProps {
  /** The file to edit; absent on the creation form. */
  employee?: Employee | undefined;
}

export function EmployeeFormContainer({ employee }: EmployeeFormContainerProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const locale = useLocale();
  const tErrors = useTranslations('errors');
  const tEmployee = useTranslations('employees.form.errors');
  const [initialValues] = useState(() =>
    employee ? employeeFormValues(employee) : EMPTY_EMPLOYEE_VALUES,
  );
  const [values, setValues] = useState(initialValues);
  const [formError, setFormError] = useState<EmployeeFormError>({ fields: {} });
  const [focusRequest, setFocusRequest] = useState<EmployeeFocusRequest>();

  function showError(error: unknown) {
    const described = describeEmployeeError(error, tErrors, tEmployee, locale);
    setFormError(described);
    const field = EMPLOYEE_FIELDS.find((key) => described.fields[key] !== undefined);
    if (field) setFocusRequest((previous) => ({ field, id: (previous?.id ?? 0) + 1 }));
  }

  const save = useMutation({
    mutationFn: async (input: ParsedEmployeeInput) => {
      const result = employee
        ? await updateEmployee(employee.id, input)
        : await createEmployee(input);
      if (!result.ok) {
        const { status, code, message, details } = result.error;
        throw new ApiClientError(status, code, message, details);
      }
      return result.data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.employees() });
      router.push('/employees');
    },
    onError: showError,
  });

  const isDirty =
    !save.isSuccess &&
    (Object.keys(values) as EmployeeField[]).some((key) => values[key] !== initialValues[key]);
  // Closing or reloading the tab with unsaved changes asks the browser's confirmation.
  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [isDirty]);

  return (
    <EmployeeFormView
      employeeName={employee ? `${employee.firstName} ${employee.lastName}` : undefined}
      isArchived={employee?.archivedAt != null}
      values={values}
      onFieldChange={(field: EmployeeField, value: string) => {
        setValues((current) => ({ ...current, [field]: value }));
        // The message of a field goes as soon as it is changed.
        setFormError((current) => ({
          ...current,
          fields: Object.fromEntries(
            Object.entries(current.fields).filter(([key]) => key !== field),
          ),
        }));
      }}
      errors={formError.fields}
      error={formError.message}
      focusRequest={focusRequest}
      // Still saving while the list opens: the form is not sent twice.
      isSaving={save.isPending || save.isSuccess}
      isDirty={isDirty}
      onLeave={() => {
        router.push('/employees');
      }}
      onSubmit={() => {
        const result = validateEmployeeForm(values);
        if (!result.ok) {
          showError(result.error);
          return;
        }
        setFormError({ fields: {} });
        save.mutate(result.input);
      }}
    />
  );
}
