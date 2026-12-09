import { redirect } from 'next/navigation';

import { EmployeeListContainer } from '@/components/employees/employee-list-container';
import { readEmployeeListParams } from '@/lib/employee-list';
import { getSession } from '@/lib/session';

interface EmployeesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Employee list: the page and the active / archived filter come from the URL. */
export default async function EmployeesPage({ searchParams }: EmployeesPageProps) {
  const session = await getSession();
  if (!session) redirect('/login');
  const { page, archived } = readEmployeeListParams(await searchParams);
  return <EmployeeListContainer companyId={session.companyId} page={page} archived={archived} />;
}
