# Grille de revue : UX

Relecture de tout diff qui touche un écran de `apps/web` (`app/`, `components/` ou `messages/fr.json`), donc un parcours utilisateur. Format des constats : `docs/agents/review-format.md`. Le relecteur se met à la place du persona « Dirigeant TPE » de `docs/00-product-vision.md` § 3 : il fait sa paie lui-même, sans connaître la technique de paie.

## À lire

- `docs/00-product-vision.md` § 3 (personas) et § 2 (proposition de valeur).
- Le ticket et sa user story dans `docs/prd-validated.md` (ou le PRD cité par le ticket) : le parcours attendu.
- `docs/design-system.md` § 1 (principes), § 7 (patterns) et § 8 (textes).
- Le test E2E du parcours, et les captures ou l'aperçu déployé de la PR.

## À vérifier

1. **Parcours :** l'utilisateur atteint le résultat des critères d'acceptation sans étape inutile ; un écran = une tâche, une action principale évidente, les actions dangereuses confirmées (§ 1).
2. **États :** chaque écran couvre le chargement (squelettes), le vide (état illustré qui dit quoi faire), l'erreur (message utile et moyen de réessayer) et, pour un formulaire, la validation en erreur au bon champ (§ 7).
3. **Erreurs :** chaque code d'erreur que l'API peut renvoyer pour ce parcours a un message traduit, compréhensible sans jargon technique (`apps/web/lib/errors.ts`).
4. **Textes** (§ 8) : français, tutoiement, courts et concrets, vocabulaire fixe ; aucun terme de paie non expliqué là où le dirigeant doit décider.
5. **Confiance :** les montants affichés sont ceux calculés par l'API ; l'utilisateur sait ce qui a été enregistré et ce qui reste à faire (retour après chaque action).
6. **Navigation :** l'écran est accessible depuis le menu ou le parcours prévu, et le retour arrière ne perd pas la saisie sans prévenir.

## Hors de cette grille

Rendu visuel (tokens, typographie, responsive, accessibilité) : `review-ui.md`.
