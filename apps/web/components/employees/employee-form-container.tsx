'use client';

import type { Employee, ParsedEmployeeInput } from '@payli/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';

import { archiveEmployee, createEmployee, updateEmployee } from '@/app/(app)/employees/actions';
import {
  EmployeeFormView,
  type EmployeeFocusRequest,
} from '@/components/employees/employee-form-view';
import { useLeaveGuard } from '@/components/employees/use-leave-guard';
import { ApiClientError } from '@/lib/api';
import { describeArchiveError } from '@/lib/employee-archive';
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
  /** Company the form was opened for: a save is refused if the session has changed since. */
  companyId: string;
  /** The file to edit; absent on the creation form. */
  employee?: Employee | undefined;
}

export function EmployeeFormContainer({ companyId, employee }: EmployeeFormContainerProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const locale = useLocale();
  const tErrors = useTranslations('errors');
  const tEmployee = useTranslations('employees.form.errors');
  const tSaved = useTranslations('employees.form.saved');
  const [initialValues] = useState(() =>
    employee ? employeeFormValues(employee) : EMPTY_EMPLOYEE_VALUES,
  );
  const [values, setValues] = useState(initialValues);
  const [formError, setFormError] = useState<EmployeeFormError>({ fields: {} });
  const [focusRequest, setFocusRequest] = useState<EmployeeFocusRequest>();
  const [isAskingToArchive, setIsAskingToArchive] = useState(false);
  // Archived from this page: read-only at once, before the refreshed file arrives.
  const [archivedHere, setArchivedHere] = useState(false);
  const isArchived = employee?.archivedAt != null || archivedHere;

  function showError(error: unknown) {
    const described = describeEmployeeError(error, tErrors, tEmployee, locale);
    setFormError(described);
    const field = EMPLOYEE_FIELDS.find((key) => described.fields[key] !== undefined);
    if (field) setFocusRequest((previous) => ({ field, id: (previous?.id ?? 0) + 1 }));
  }

  const save = useMutation({
    mutationFn: async (input: ParsedEmployeeInput) => {
      const result = employee
        ? await updateEmployee(companyId, employee.id, input)
        : await createEmployee(companyId, input);
      if (!result.ok) {
        const { status, code, message, details } = result.error;
        throw new ApiClientError(status, code, message, details);
      }
      return result.data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.employees() });
      // The Toaster lives in the root providers: the toast stays visible on the list.
      toast.success(tSaved(employee ? 'updated' : 'created'));
      router.push('/employees');
    },
    onError: async (error) => {
      showError(error);
      // Archived in another tab meanwhile: read-only, as when archiving from here fails.
      if (describeArchiveError(error, tErrors).alreadyArchived) await showArchived();
    },
  });

  /** The file is now archived: it turns read-only, and the list and this page are read again. */
  async function showArchived() {
    setArchivedHere(true);
    router.refresh();
    await queryClient.invalidateQueries({ queryKey: queryKeys.employees() });
  }

  const archive = useMutation({
    mutationFn: async (id: string) => {
      const result = await archiveEmployee(companyId, id);
      if (!result.ok) {
        const { status, code, message, details } = result.error;
        throw new ApiClientError(status, code, message, details);
      }
      return result.data;
    },
    onSuccess: async () => {
      setIsAskingToArchive(false);
      setFormError({ fields: {} });
      await showArchived();
    },
    onError: async (error) => {
      setIsAskingToArchive(false);
      const described = describeArchiveError(error, tErrors);
      setFormError({ message: described.message, fields: {} });
      if (described.alreadyArchived) await showArchived();
    },
  });

  // An archived file shows its saved values: unsaved changes neither stay nor guard the exit.
  const shownValues = employee && isArchived ? employeeFormValues(employee) : values;
  const isDirty =
    !save.isSuccess &&
    !isArchived &&
    (Object.keys(values) as EmployeeField[]).some((key) => values[key] !== initialValues[key]);
  const leaveGuard = useLeaveGuard(isDirty);

  return (
    <EmployeeFormView
      employeeName={employee ? `${employee.firstName} ${employee.lastName}` : undefined}
      isArchived={isArchived}
      values={shownValues}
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
      isAskingToLeave={leaveGuard.isAsking}
      onStay={leaveGuard.stay}
      onLeave={leaveGuard.leave}
      canArchive={employee !== undefined && !isArchived}
      isAskingToArchive={isAskingToArchive}
      isArchiving={archive.isPending}
      onArchive={() => {
        setIsAskingToArchive(true);
      }}
      onCancelArchive={() => {
        setIsAskingToArchive(false);
      }}
      onConfirmArchive={() => {
        if (employee) archive.mutate(employee.id);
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
