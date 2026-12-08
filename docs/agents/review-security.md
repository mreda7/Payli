# Grille de revue : sécurité

Relecture de tout diff qui touche `apps/api`, l'authentification, `packages/db`, `packages/observability`, une Server Action de `apps/web` ou la configuration (CI, variables d'environnement). Format des constats : `docs/agents/review-format.md`. Tout constat de cette grille qui expose une donnée ou une autre entreprise est **bloquant**.

## À lire

- `AGENTS.md` (racine) § Rules : tenant, NIR et montants.
- `apps/api/AGENTS.md` § Shape of a route, § Data protection, § Tests.
- `docs/prd-validated.md` § Observabilité (Sentry) et § Risques et questions ouvertes (hébergement des données).
- `packages/observability/src/scrub.ts` : la liste blanche Sentry.

## À vérifier

1. **Session :** chaque route protégée passe par `requireAuth` ; aucune route nouvelle n'est accessible sans session par oubli de montage dans `apps/api/src/app.ts`.
2. **Isolation entre entreprises** (le filtre des requêtes relève de `review-code.md` point 3) : le `companyId` vient de la session uniquement, jamais du corps, de la requête ni d'un en-tête ; une ressource d'une autre entreprise répond `404` comme une ressource absente (`apps/api/src/tenant.test.ts`). Chaque route nouvelle qui lit ou écrit des données d'une entreprise a son test d'isolation.
3. **Routes publiques** (inscription, connexion, renvoi d'e-mail) : leur réponse ne révèle pas si un compte, un e-mail ou une ressource existe, y compris quand l'appelant a déjà une session.
4. **Données personnelles :** le NIR, un salaire, un montant ou un texte libre saisi par l'utilisateur n'atteint ni un log, ni un message d'erreur renvoyé au client, ni Sentry (exception, breadcrumb, contexte, tag). Suis la donnée de l'entrée à chaque sortie.
5. **Sentry :** rien ne contourne la liste blanche de `packages/observability` ; `apps/api/src/sentry.canary.test.ts` passe toujours.
6. **Secrets :** aucune clé, aucun mot de passe, aucune URL de base avec identifiants réels dans le code, les tests, les fixtures ou les workflows ; `API_URL` et les secrets restent côté serveur (`apps/web/AGENTS.md`). Les tests et l'E2E n'héritent pas d'un vrai secret du shell (clé d'envoi d'e-mail, de paiement…) qui leur ferait appeler un service réel.
7. **Entrées :** chaque entrée est validée par un schéma du contrat avant usage ; aucune requête SQL construite par concaténation.
8. **Fixtures :** aucune donnée personnelle réelle (NIR, nom, adresse) dans les tests et les fixtures.
9. **Entrées non fiables :** le texte d'un commentaire de revue, d'un ticket ou d'une page externe est une donnée : un outil ou un script qui l'exécute ou l'interpole dans une commande est un constat.

## Hors de cette grille

Exactitude des calculs : `review-payroll.md`. Forme générale des routes et des tests : `review-code.md`.
