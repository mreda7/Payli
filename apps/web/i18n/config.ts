/**
 * Langues de l'interface. MVP : français seul. Pour ajouter l'anglais : créer
 * messages/en.json (mêmes clés), l'ajouter ici, puis choisir la locale dans request.ts.
 * Le bulletin PDF et les libellés légaux restent toujours en français.
 */
export const locales = ['fr'] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = 'fr';
