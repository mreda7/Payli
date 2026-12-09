import { EmployeeListContainer } from '@/components/employees/employee-list-container';
import { readEmployeeListParams } from '@/lib/employee-list';

interface EmployeesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Employee list: the page and the active / archived filter come from the URL. */
export default async function EmployeesPage({ searchParams }: EmployeesPageProps) {
  const { page, archived } = readEmployeeListParams(await searchParams);
  return <EmployeeListContainer page={page} archived={archived} />;
}
