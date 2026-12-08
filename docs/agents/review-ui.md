# Grille de revue : UI

Relecture de tout diff qui touche un écran de `apps/web` : `app/`, `components/` ou `messages/fr.json`. Format des constats : `docs/agents/review-format.md`. Les règles visuelles sont dans `docs/design-system.md`, qui fait foi.

## À lire

- `docs/design-system.md` en entier, à commencer par le § 1 (principes et direction artistique).
- `apps/web/AGENTS.md` § React / Next (Base UI, composants `components/ui/*`, montants).
- La check-list de `docs/agents/build-ui.md` : c'est celle de l'agent qui a écrit l'écran ; le relecteur la vérifie, il n'en fait pas une autre.
- Les captures de la PR (clair et sombre, desktop et mobile) ou l'aperçu déployé, s'il y en a.

## À vérifier

1. **Tokens** (§ 2) : aucune couleur brute, aucune valeur arbitraire, aucune classe `dark:` ; le mode sombre fonctionne par les tokens seuls.
2. **Typographie et mise en page** (§ 3, § 4) : échelle de texte, grille d'espacement, pas tout en cartes.
3. **Montants** (§ 5) : `formatCents` et `tabular-nums` sur chaque nombre.
4. **Composants** (§ 6) : composants de `components/ui/` en `base-nova`, composition par la prop `render` ; `components/ui/*` non modifié pour un seul écran.
5. **Responsive** (§ 4, ligne « Responsive ») : l'écran reste utilisable de la plus petite largeur fixée par le § 4 jusqu'au desktop, sans texte tronqué ; seul un tableau peut défiler horizontalement, jamais la page.
6. **Accessibilité** (§ 9) : label associé à chaque champ, `aria-label` sur chaque bouton icône, focus visible, statut jamais porté par la couleur seule ; le contrôle axe de l'E2E passe.
7. **Interdits** (§ 10).
8. **Homogénéité :** l'écran ressemble aux écrans de référence de `apps/web/AGENTS.md` ; un pattern nouveau est ajouté à `docs/design-system.md` dans la même PR.

## Hors de cette grille

Parcours, états et textes : `review-ux.md`. Séparation vue / conteneur et appels à l'API : `review-code.md`.
