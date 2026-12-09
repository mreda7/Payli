import { redirect } from 'next/navigation';

import { EmployeeFormContainer } from '@/components/employees/employee-form-container';
import { getSession } from '@/lib/session';

/** Creation form of an employee file, bound to the session's company. */
export default async function NewEmployeePage() {
  const session = await getSession();
  if (!session) redirect('/login');
  return <EmployeeFormContainer key={session.companyId} companyId={session.companyId} />;
}
