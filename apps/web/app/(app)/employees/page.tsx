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
  return (
    // Keyed by company: a session opened on another company (in another tab) starts a new list,
    // never showing the previous company's rows while the new ones load.
    <EmployeeListContainer
      key={session.companyId}
      companyId={session.companyId}
      page={page}
      archived={archived}
    />
  );
}
