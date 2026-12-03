import { getRequestConfig } from 'next-intl/server';

import fr from '../messages/fr.json';
import { defaultLocale, type Locale } from './config';

// Toute nouvelle locale doit fournir exactement les mêmes clés que fr.json.
const messages: Record<Locale, typeof fr> = { fr };

export default getRequestConfig(() => {
  // Une seule locale pour le MVP. Plus tard : cookie ou en-tête Accept-Language.
  const locale = defaultLocale;
  return { locale, messages: messages[locale] };
});
