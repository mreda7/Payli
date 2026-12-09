import { UserX } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { buttonVariants } from '@/components/ui/button';

/** An unknown employee, or another company's: the same answer for both. */
export default async function EmployeeNotFound() {
  const t = await getTranslations('employees.notFound');
  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3 py-16 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-muted">
        <UserX className="text-muted-foreground" aria-hidden="true" />
      </div>
      <h1 className="text-base font-semibold">{t('title')}</h1>
      <p className="text-sm text-muted-foreground">{t('description')}</p>
      <Link href="/employees" className={buttonVariants()}>
        {t('back')}
      </Link>
    </div>
  );
}
