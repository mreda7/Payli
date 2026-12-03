import type { Locale } from './i18n/config';
import type messages from './messages/fr.json';

// Clés de traduction typées à partir de la locale par défaut.
declare module 'next-intl' {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof messages;
  }
}

// Browser variables, read with dot access so that Next inlines them at build time.
declare global {
  namespace NodeJS {
    interface ProcessEnv {
      NEXT_PUBLIC_SENTRY_DSN?: string;
      NEXT_PUBLIC_SENTRY_ENVIRONMENT?: string;
      NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE?: string;
    }
  }
}
