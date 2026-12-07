# Règles de livraison (`/implement`, `/ui`, `/coderabbit`, `/ci`)

Ces règles valent pour toute livraison d'un ticket, quel que soit le mode ou la commande. Les règles de code (Contract-First, filtre `companyId`, `Cents` entiers, migrations, langue du code) sont dans `AGENTS.md` à la racine et dans celui de chaque dossier touché.

- **Taille :** garde la Pull Request atomique et lisible : environ 400 lignes de code modifiées au plus, sans compter les tests, les lockfiles ni les fichiers générés. Au-delà, justifie le dépassement dans la description de la PR. Cette règle du PRD prime sur le « ≤ 300 lignes » encore écrit dans certains tickets. Un ticket Full-Stack qui dépasse nettement cette limite doit être signalé à l'utilisateur avant de commencer.
- **Commits :** format Conventional Commits, identifiant du PRD en scope, identifiant Linear en pied de commit, en anglais, **sans aucune ligne d'attribution** (ni `Co-Authored-By`, ni mention de Claude, de l'auteur ou d'un outil) :
  ```
  feat(M0-US1-T1): description claire

  Refs BON-16
  ```
  Un ticket sans identifiant du PRD (outillage, CI) garde le pied `Refs <ID-LINEAR>` et prend un scope descriptif, ex. `chore(implement): …`.
- **Tests d'abord, dans la même PR** (décision D1 de `docs/outillage-agentique.md`) : un ticket produit livre ses tests avec son code, jamais dans un ticket séparé. Les tests sont écrits à partir des critères d'acceptation du ticket, commités seuls en premier (`test(<ID-PRD>): add failing tests` + `Refs <ID-LINEAR>`), et ceux d'un comportement absent sont vus en échec avant toute implémentation (un test de non-régression peut déjà passer) ; l'implémentation les fait passer **sans les modifier ni les supprimer**. Ajouter des tests ensuite (cas oublié, tour de revue) reste permis. Un test qui se révèle faux (critère mal compris, cas impossible) : arrête-toi et demande à l'utilisateur, puis note la correction et sa raison dans la description de la PR.
- **Test d'acceptation verrouillé :** le test E2E d'une user story (livré par son ticket E2E, label `tests`, en attente avec `test.fixme` tant que le parcours n'est pas livré) et les cas de référence de paie (décision D2) ne se modifient pas dans un ticket d'implémentation. Seule exception : le dernier ticket de la user story retire le `test.fixme` de l'E2E, et rien d'autre. Toute autre modification est un point d'arrêt humain (décision D3, arrêt 4).
- **Pushes :** jamais de `git push --force`. Une seule commande à la fois commite et pousse sur la branche : voir « Un seul écrivain » dans `/ci`.
