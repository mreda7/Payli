import { connection } from 'next/server';
import { getTranslations } from 'next-intl/server';

import { createApiClient, unwrap } from '@/lib/api';

/** Pastille d'état de l'API, rendue côté serveur à chaque requête. */
export async function ApiStatus() {
  await connection(); // jamais pré-rendu au build : l'état est lu en direct
  const t = await getTranslations('apiStatus');
  let healthy = true;
  try {
    await unwrap(await createApiClient().health.$get());
  } catch {
    healthy = false; // API arrêtée (fetch rejeté) ou en erreur (ApiClientError)
  }

  return (
    <span className="flex items-center gap-2 text-sm text-muted-foreground">
      <span
        aria-hidden
        className={`size-2 rounded-full ${healthy ? 'bg-success' : 'bg-destructive'}`}
      />
      {healthy ? t('connected') : t('unreachable')}
    </span>
  );
}

// Probe for the ui-review CI job (BON-177): this pull request is closed without merging.
