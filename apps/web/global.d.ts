import type { Locale } from './i18n/config';
import type messages from './messages/fr.json';

// Clés de traduction typées à partir de la locale par défaut.
declare module 'next-intl' {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof messages;
  }
}
