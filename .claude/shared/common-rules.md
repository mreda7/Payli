# Règles de livraison (`/implement`, `/ui`, `/coderabbit`, `/ci`)

Ces règles valent pour toute livraison d'un ticket, quel que soit le mode ou la commande. Les règles de code (Contract-First, filtre `companyId`, `Cents` entiers, migrations, langue du code) sont dans `AGENTS.md` à la racine et dans celui de chaque dossier touché.

- **Taille :** garde la Pull Request atomique et lisible : environ 400 lignes de code modifiées au plus, sans compter les tests, les lockfiles ni les fichiers générés. Au-delà, justifie le dépassement dans la description de la PR. Cette règle du PRD prime sur le « ≤ 300 lignes » encore écrit dans certains tickets. Un ticket Full-Stack qui dépasse nettement cette limite doit être signalé à l'utilisateur avant de commencer.
- **Commits :** format Conventional Commits, identifiant du PRD en scope, identifiant Linear en pied de commit, en anglais, **sans aucune ligne d'attribution** (ni `Co-Authored-By`, ni mention de Claude, de l'auteur ou d'un outil) :
  ```
  feat(M0-US1-T1): description claire

  Refs BON-16
  ```
  Un ticket sans identifiant du PRD (outillage, CI) garde le pied `Refs <ID-LINEAR>` et prend un scope descriptif, ex. `chore(implement): …`.
- **Pushes :** jamais de `git push --force`. Une seule commande à la fois commite et pousse sur la branche : voir « Un seul écrivain » dans `/ci`.
