# `/implement` — MODE D : Outillage

À lire seulement quand `/implement` a retenu le MODE D. Les notations (`<branche-finale>`, `<ID-LINEAR>`) sont celles de `/implement`. Les décisions que l'outillage applique sont dans `docs/outillage-agentique.md`, les **Règles de livraison** dans `.claude/shared/common-rules.md`.

Un changement d'outillage agit sur tous les tickets suivants : le plan est validé par l'utilisateur avant d'écrire, et la PR n'est jamais fusionnée sans sa relecture.

1. **Lire**, sur la branche finale :
   - chaque fichier existant que le ticket modifie, en entier ; pour un nouveau fichier, un fichier existant du même type comme modèle (ex. `.claude/skills/ci/scripts/ci.sh` pour un script) ;
   - la décision de `docs/outillage-agentique.md` que le ticket applique ;
   - les commandes qui appellent ces fichiers ou qu'ils appellent (ex. `/implement` appelle `/ui`, `/ci` et `/coderabbit`).
2. **Plan, puis arrêt obligatoire.** Présente à l'utilisateur :
   - les fichiers créés ou modifiés, et le changement prévu dans chacun ;
   - l'effet attendu sur le workflow (ce qui se passera autrement au prochain ticket) ;
   - la méthode de vérification (point 4).

   **Attends son « OK »** avant d'écrire quoi que ce soit, comme au point d'arrêt de `/ui`. S'il demande des changements, présente le plan corrigé et attends de nouveau.
3. **Écrire**, avec ces règles :
   - une règle n'existe qu'à un endroit : renvoie vers le fichier qui la porte (`AGENTS.md`, `common-rules.md`, `docs/outillage-agentique.md`…) au lieu de la recopier ;
   - si le changement contredit `docs/outillage-agentique.md`, modifie d'abord le document, dans la même PR ;
   - garde la langue de chaque fichier : commandes et docs en français, `AGENTS.md`, commentaires de code et `.coderabbit.yaml` en anglais.
4. **Vérifier**, selon ce qui change :
   - **skill ou fichier partagé de `.claude/`** : essai à blanc sur un ticket déjà livré. Lance un sous-agent avec l'outil `Agent` (`general-purpose`) : son prompt contient le contenu de la nouvelle version, l'identifiant du ticket et la consigne de **ne rien écrire** (ni branche, ni statut Linear, ni commit, ni PR) et de décrire ce qu'il ferait, étape par étape, jusqu'au commit et à la PR, en supposant chaque point d'arrêt validé. Compare avec ce qui a réellement été fait pour ce ticket (`gh pr view`, historique git) et note les écarts dans la description de la PR. Un ticket d'outillage encore ouvert peut aussi servir d'essai, dans les mêmes conditions ;
   - **script shell** : `bash -n <script>`, puis ses sous-commandes en lecture seule sur une PR existante ;
   - **GitHub Actions, jobs et chemins que la CI de la PR exécute** : la vérification réelle est la CI de la PR elle-même (Étape 5 de `/implement`) ; décris dans la PR les cas que le changement doit couvrir et le résultat observé. La règle porte sur chaque job ou chemin modifié, pas sur le fichier : un job sauté sur la PR relève du point suivant ;
   - **job ou chemin que la CI de la PR n'exécute pas** (job réservé au push sur `main` comme `production` dans `ci.yml`, workflow manuel comme `rollback.yml`, à la fermeture d'une PR comme `preview-cleanup.yml`, planifié) : vérifie-le **après le push** de l'Étape 5 de `/implement`, sur la tête finale de la PR (relance la vérification si un push ultérieur modifie le workflow), et note le résultat dans la PR avant la fusion :
     - s'il existe déjà sur `main` avec un déclencheur `workflow_dispatch` et n'a aucun effet sur la production : `gh workflow run <fichier> --ref <branche-finale>`, puis vérifie dans le run (`gh run view`) que chaque job modifié a bien tourné, et pas été sauté ; sinon, applique le cas suivant. Un run en échec bloque la PR comme un check rouge : diagnostique-le et corrige-le selon `/ci` ;
     - sinon (job réservé à `main`, workflow nouveau et absent de `main`, autre déclencheur, effet sur la production) : décris dans la PR la vérification prévue, ce qui reste non testé et le contrôle à faire au premier déclenchement réel après la fusion, et obtiens l'accord explicite de l'utilisateur avant la fusion ;
   - **toujours** : chaque chemin, commande ou script cité dans les fichiers modifiés existe.
5. **Commit** sur la branche finale, au format des **Règles de livraison** : type `feat`, `fix`, `docs` ou `chore` ; scope = identifiant du PRD si le ticket en a un, sinon un scope descriptif (`implement`, `ci`, `tooling`…) ; `Refs <ID-LINEAR>` en pied. Passe ensuite à l'Étape 4 de `/implement`.
