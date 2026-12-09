# Grilles de revue : format d'un constat

Format commun aux cinq grilles de revue (`review-code.md`, `review-security.md`, `review-payroll.md`, `review-ui.md`, `review-ux.md`), quel que soit l'agent qui relit (décisions D4 et D6 de `docs/outillage-agentique.md`). Une grille dit **quoi** vérifier ; ce fichier dit **comment rendre** ce qu'elle trouve.

## Ce que reçoit le relecteur

Le diff à relire (`git diff main...HEAD`, ou celui de la PR), le ticket Linear (critères d'acceptation compris) et l'accès en lecture au dépôt. Le relecteur ne modifie rien : il lit, lance au besoin les commandes de vérification en lecture seule (`pnpm test`, `pnpm typecheck`…) et rend ses constats. Une règle s'applique telle qu'elle est écrite au commit de base du diff : une règle ajoutée après ne crée pas de constat.

S'il manque le diff, sa base, sa tête ou le ticket, le relecteur le dit et s'arrête sans rendre de constat. Un élément qui ne sert qu'à certains points de la grille (résultat d'un test ou d'une commande, comparaison, captures ou aperçu) ne l'arrête pas : ces points sont des points non vérifiés (§ Le rapport).

**Relecture de spec** (avant l'arrêt 1 de `/implement-us`, D3) : il n'y a pas encore de code. Le prompt le dit explicitement et fournit le texte des tickets de la user story et les réponses proposées par l'orchestrateur ; ils tiennent lieu de diff, de base et de tête, et leur absence de diff n'arrête pas le relecteur. Il applique les points « À vérifier » de sa grille à la spec et rend chaque ambiguïté, manque ou contradiction comme un constat au format ci-dessous : **Fichier** = l'identifiant Linear du ticket, **Ligne** = la section du ticket, **Preuve** = une citation (§ Preuve). Les points qui demandent du code sont des points non vérifiés.

## Un constat

Chaque constat est un bloc, dans cet ordre :

```markdown
### <titre court du défaut>

- **Fichier :** `apps/api/src/employee.ts`
- **Ligne :** 42 (ou 42-48)
- **Gravité :** bloquant | à corriger | suggestion
- **Grille :** code | sécurité | paie | UI | UX
- **Règle :** <le fichier et la section qui portent la règle, ex. `apps/api/AGENTS.md` § Shape of a route>
- **Preuve :** <voir ci-dessous>
- **Correction proposée :** <une ou deux phrases ; facultatif>
```

### Gravité

| Gravité | Quand |
|---|---|
| **bloquant** | La PR ne peut pas être fusionnée : bulletin faux, fuite de donnée personnelle ou de secret, rupture de l'isolation entre entreprises, route sans session, appel sortant sans délai, test verrouillé modifié (hors retrait du `test.fixme` permis au dernier ticket de la user story), critère d'acceptation non tenu, ou défaut qui casse le parcours ou le déploiement. |
| **à corriger** | Défaut réel à corriger dans la PR, sans ce risque : autre règle d'un `AGENTS.md` ou du design system enfreinte, état d'écran manquant, cas limite non testé, texte trompeur. |
| **suggestion** | Amélioration facultative. Le correcteur peut l'ignorer. |

### Preuve

Les preuves acceptées, et le rejet d'un constat sans preuve, sont fixés par la décision D6 de `docs/outillage-agentique.md`. Voici comment écrire chacune :

- **Reproduction :** la commande ou les étapes, puis le résultat observé et le résultat attendu.
- **Test qui échoue :** le chemin du test (ou son code complet s'il n'est pas commité) et sa sortie d'échec.
- **Raisonnement sur le code :** les `fichier:ligne` en cause et l'enchaînement qui mène au défaut, sans hypothèse invérifiable.
- **Citation (relecture de spec seulement) :** la phrase du ticket ou de la source citée ; pour un manque, la règle ou le point de grille qui exige l'information et la section du ticket où elle manque.

## Le rapport

- Les constats triés par gravité (bloquant d'abord), puis par fichier.
- Aucun doublon : un défaut qui relève de deux grilles est rendu une fois, dans la première grille de cet ordre : paie, sécurité, code, UX, UI.
- Aucune donnée personnelle dans une preuve : ni NIR, ni salaire réel, ni nom de salarié réel. Utilise les fixtures du dépôt.
- Sans constat, le rapport tient en une ligne, suivie au besoin des points non vérifiés : `Aucun constat (grille <nom>, diff <base>..<tête>).`
- Un point de la grille que le relecteur n'a pas pu vérifier, faute d'élément (résultat d'un test ou d'une commande, comparaison, capture), n'est pas un constat : il est listé en fin de rapport, sous `Points non vérifiés :`, avec l'élément qui manque.
