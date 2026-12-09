import { EmployeeIdParamSchema, type Employee } from '@payli/contracts';
import { notFound, redirect } from 'next/navigation';

import { EmployeeFormContainer } from '@/components/employees/employee-form-container';
import { ApiClientError, unwrap } from '@/lib/api';
import { createSessionApiClient, getSession } from '@/lib/session';

/** The employee file, or null when the API has none for the session's company. */
async function readEmployee(id: string): Promise<Employee | null> {
  const api = await createSessionApiClient();
  try {
    return await unwrap(await api.employees[':id'].$get({ param: { id } }));
  } catch (error) {
    // The API answers 404 for an unknown employee as for another company's.
    if (error instanceof ApiClientError && error.status === 404) return null;
    throw error;
  }
}

/** Employee file, editable until the employee is archived. */
export default async function EmployeePage({ params }: PageProps<'/employees/[id]'>) {
  const session = await getSession();
  if (!session) redirect('/login');
  const param = EmployeeIdParamSchema.safeParse(await params);
  const employee = param.success ? await readEmployee(param.data.id) : null;
  if (!employee) notFound();
  return (
    <EmployeeFormContainer
      key={session.companyId}
      companyId={session.companyId}
      employee={employee}
    />
  );
}
