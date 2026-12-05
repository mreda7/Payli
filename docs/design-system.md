# Payli — Design System

> Source de vérité unique de l'interface. Le skill `/ui` envoie ce fichier à v0 à chaque génération, et chaque écran importé doit le respecter.
> Les valeurs des tokens vivent dans `apps/web/app/globals.css` : ce document décrit **comment** les utiliser, jamais d'autres valeurs.

## 1. Principes

1. **Les montants d'abord.** L'utilisateur vient vérifier des chiffres. Un montant est toujours lisible, aligné et formaté de la même façon.
2. **Calme et confiance.** Surfaces neutres, une seule couleur de marque, du relief par les bordures et l'espacement plutôt que par les ombres et les dégradés.
3. **Guider, pas impressionner.** Un écran = une tâche. L'action principale est unique et évidente ; les actions dangereuses sont confirmées.
4. **Densité maîtrisée.** Assez compact pour un tableau de 5 salariés × 10 variables, jamais tassé.
5. **Homogène avant original.** On réutilise un pattern existant avant d'en inventer un.

## 2. Tokens

N'utilise **que** les classes adossées aux tokens. Aucune couleur brute (`bg-emerald-500`, `#4f46e5`, `text-gray-600`…), aucune valeur arbitraire (`p-[13px]`).

| Usage | Classes |
| --- | --- |
| Fond de page / texte | `bg-background` `text-foreground` |
| Carte, panneau | `bg-card` `text-card-foreground` `border` |
| Texte secondaire, libellés | `text-muted-foreground` |
| Zone en retrait (en-tête de tableau, ligne de total) | `bg-muted` |
| Action principale, lien, focus, élément actif | `bg-primary` `text-primary-foreground` `text-primary` `ring-ring` |
| Survol discret | `hover:bg-muted` / `bg-accent` |
| Succès (bulletin clôturé, API connectée) | `text-success` `bg-success/10` |
| Avertissement (à vérifier, taux manquant) | `text-warning` `bg-warning/10` |
| Information (brouillon, en cours) | `text-info` `bg-info/10` |
| Erreur, action destructive | `text-destructive` `bg-destructive/10` |
| Graphiques | `chart-1` … `chart-5` |

- **Rayons :** `rounded-lg` pour les cartes, champs et boutons ; `rounded-full` pour les pastilles et avatars. Rien d'autre.
- **Ombres :** aucune sur les cartes (bordure seule). `shadow-sm` réservé aux éléments flottants (popover, menu, dialog) — déjà géré par les composants.
- **Mode sombre :** les tokens le gèrent. N'écris jamais de classe `dark:` dans un écran.

## 3. Typographie

Police unique : **Geist** (`font-sans`). Échelle fermée :

| Rôle | Classes |
| --- | --- |
| Titre de page (`h1`, un seul par page) | `text-2xl font-semibold tracking-tight` |
| Titre de section / carte (`h2`) | `text-base font-semibold` |
| Corps | `text-sm` |
| Libellé, aide, méta | `text-xs text-muted-foreground` ou `text-sm text-muted-foreground` |
| Chiffre clé (KPI) | `text-3xl font-semibold tracking-tight tabular-nums` |

Pas de `font-bold`, pas de `text-4xl` et plus, pas de texte en majuscules hors micro-libellés (`text-xs uppercase tracking-wide text-muted-foreground`).

## 4. Mise en page

- La coque (sidebar + en-tête avec `SidebarTrigger`) est fournie par `app/(app)/layout.tsx`, qui exige une session. Un écran rend **uniquement** le contenu de `<main>` : ne regénère jamais de sidebar, de header global ni de logo.
- **Pages hors coque** : la connexion et l'inscription vivent dans `app/(auth)/`, dont le layout rend `AuthShell` (`components/auth/auth-shell.tsx`) ; voir le pattern « Authentification » au § 7. L'onboarding vit dans `app/(onboarding)/` : session exigée, mais pas de sidebar. Son layout rend `OnboardingShell` (`components/onboarding/onboarding-shell.tsx`) : barre avec le nom « Payli » et « Se déconnecter », une colonne centrée `max-w-2xl`, pied de page.
- **Structure d'une page :**
  ```tsx
  <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
    <PageHeader title="Salariés" description="…" actions={<Button>Ajouter un salarié</Button>} />
    {/* contenu : cartes, tableau, formulaire */}
  </div>
  ```
  `PageHeader` : titre + description à gauche, actions alignées à droite, empilés sous `sm`.
- **Formulaires :** largeur `max-w-2xl`, dans une `Card`.
- **Espacements :** `gap-6` entre blocs, `gap-4` dans une carte, `gap-2` entre un libellé et son champ. Padding de carte `p-6`.
- **Grilles de KPI :** `grid gap-4 sm:grid-cols-2 lg:grid-cols-4`.
- **Responsive :** conçu en largeur desktop (≥ 1280 px), utilisable dès 375 px. Les tableaux défilent horizontalement sur mobile plutôt que de casser.

## 5. Montants et données de paie

- Les montants arrivent en **centimes entiers** (`Cents`). L'UI ne calcule **jamais** : elle affiche ce que l'API renvoie.
- Formatage unique : `formatCents(amount, locale)` de `@/lib/format` → `1 234,56 €`. Jamais de `toFixed`, de division par 100 ni de `€` concaténé à la main.
- Tout chiffre porte `tabular-nums`. Dans un tableau, les colonnes de montants sont alignées **à droite** (`text-right`), en-tête compris.
- Les totaux (brut, net à payer, coût employeur) sont en `font-semibold`, sur une ligne `bg-muted`. Le **net à payer** est le chiffre le plus visible de l'écran.
- Montant négatif : signe `-` et `text-destructive` uniquement s'il s'agit d'une anomalie ; une retenue normale reste en `text-foreground`.
- Taux : `7,30 %` (virgule, espace insécable avant `%`). Dates : `5 décembre 2026` ou `05/12/2026` en tableau. Périodes : `Décembre 2026`.

## 6. Composants

La bibliothèque est **shadcn/ui, style `base-nova`, bâti sur Base UI** (`@base-ui/react`), pas sur Radix.

- Composition par la prop **`render`**, jamais `asChild` :
  `<SidebarMenuButton render={<Link href="/" />}>`.
- **Lien à l'allure de bouton** (une action qui navigue) : `<Link href="/salaries" className={buttonVariants()}>`, pas `<Button render={<Link />}>`. Avec `nativeButton={false}`, le `Button` Base UI pose `role="button"` sur le lien, que les lecteurs d'écran annoncent alors comme un bouton.
- Importe depuis `@/components/ui/<composant>`, `cn` depuis `@/lib/utils`, les icônes depuis `lucide-react` (taille par défaut, `size-4`).
- Composants disponibles : voir `apps/web/components/ui/`. Un composant shadcn manquant s'ajoute avec `pnpm --filter @payli/web exec shadcn add <nom>` (il sera généré en `base-nova`). Ne modifie pas les fichiers de `components/ui/` pour un besoin d'écran.
- **Boutons :** un seul `default` (primaire) par zone ; `outline` pour les actions secondaires ; `ghost` dans les tableaux et barres d'outils ; `destructive` pour supprimer. Libellé = verbe à l'infinitif (« Clôturer la paie »).

## 7. Patterns

| Besoin | Pattern |
| --- | --- |
| Liste d'entités (salariés, bulletins) | `Card` contenant une barre (recherche à gauche, filtres/action à droite) + `Table`. Lignes cliquables avec `hover:bg-muted`. Actions de ligne dans un menu `…` (`ghost`, `icon-sm`). |
| Statut | `Badge` avec pastille, couleur sémantique : Brouillon → `info`, À vérifier → `warning`, Clôturé → `success`, Erreur → `destructive`, Inactif → neutre (`secondary`). |
| Formulaire | Libellé au-dessus du champ, aide en `text-xs text-muted-foreground` dessous, erreur en `text-destructive` sous le champ (remplace l'aide). Champs groupés par sections titrées. Boutons en bas à droite : « Annuler » (`outline`) puis action (`default`). |
| Authentification (connexion, inscription) | `AuthShell` en deux colonnes : à gauche, nom « Payli » (pastille `bg-primary` + icône), formulaire centré `max-w-sm`, pied de page ; à droite (dès `lg`), panneau de marque `bg-primary` / `text-primary-foreground` avec promesse (`text-3xl font-semibold`) et 3 arguments dans des encarts `bg-primary-foreground/10` bordés `border-primary-foreground/20`. Sous `lg`, le panneau disparaît et le formulaire passe en premier. Formulaire sans carte : `h1` + phrase, champs empilés (`AuthField`), un seul bouton primaire pleine largeur, pas de « Annuler », lien vers l'autre page en dessous. Les erreurs sont **champ par champ** ; l'`Alert` destructive en haut du formulaire est réservée aux erreurs globales (identifiants faux, service indisponible). |
| Parcours en plusieurs étapes (onboarding, campagne de paie) | Stepper horizontal numéroté en haut, une étape par écran, « Précédent » / « Continuer » en bas. L'étape courante en `primary`, les étapes faites cochées. |
| Recherche avec suggestions (annuaire, sélection d'une entité) | Combobox ARIA (`components/onboarding/company-search.tsx`) : champ unique dans un encart `bg-primary/5` bordé `border-primary/20`, liste en dessous (pas de popover flottant), lignes de 44 px min, partie tapée en `font-semibold`, flèches / Entrée / Échap, nombre de résultats annoncé dans une région `aria-live`. Recherche dès 3 caractères, après 300 ms sans frappe. États dans la liste : `Skeleton`, phrase « aucun résultat », `Alert` `warning` non bloquante si le service est indisponible. Toujours un lien de repli vers la saisie manuelle. |
| Récapitulatif avant enregistrement (fin d'un parcours en étapes) | Dernière étape du stepper (`components/onboarding/onboarding-summary-view.tsx`) : une `Card`, puis un bloc `rounded-lg border` par étape. En-tête du bloc en `bg-muted/50` : icône dans une pastille `bg-primary/10 text-primary`, titre `h2 text-sm font-semibold`, bouton « Modifier » (`ghost`, `sm`) qui rouvre l'étape. Valeurs en liste de définitions (`dl`, `divide-y`) : libellé à gauche en `text-muted-foreground`, valeur à droite en `font-medium tabular-nums`, « Non renseigné » pour un champ facultatif vide. Enregistrement : bouton désactivé + `Loader2`. Une erreur de champ renvoyée par l'API rouvre son étape sur le champ ; une erreur réseau reste sur le récapitulatif (`Alert` destructive + « Réessayer »). |
| Champ prérempli (annuaire, import) | À droite du libellé, icône `BadgeCheck` `size-3.5` + « Issu de l'annuaire » en `text-xs text-primary`. Le champ reste modifiable ; la marque disparaît dès que l'utilisateur change la valeur. Remplacer des valeurs déjà saisies passe par un `AlertDialog`. |
| Chargement | `Skeleton` qui reproduit la forme finale (lignes de tableau, cartes). Jamais de spinner pleine page. Bouton en cours : désactivé + icône `Loader2` animée. |
| Vide | Carte centrée : icône `lucide` dans un cercle `bg-muted`, titre `text-base font-semibold`, une phrase d'explication, une action primaire. |
| Erreur | Bandeau `Alert` destructive avec le message traduit (`lib/errors.ts`) et un bouton « Réessayer ». |
| Action irréversible (clôture, suppression) | `AlertDialog` qui rappelle la conséquence (« Les bulletins ne pourront plus être modifiés. ») ; bouton de confirmation au libellé explicite. |
| Retour d'action | Toast court (« Salarié ajouté. »). |
| Détail / traçabilité | `Sheet` latéral à droite, sans quitter la liste. |

## 8. Textes

- Tout texte visible est en **français**, au **tutoiement** (« Ajoute ton premier salarié »), court et concret.
- Dans le code, aucun texte en dur : tout passe par `next-intl` (`messages/fr.json`), regroupé par écran (`employees.list.title`).
- Vocabulaire fixe : salarié (pas employé), bulletin de paie, paie du mois, net à payer, salaire brut, coût employeur, cotisations, clôturer.

## 9. Accessibilité

- Contraste AA minimum (les tokens le garantissent tant qu'on ne les contourne pas).
- Chaque champ a un `<Label>` associé ; chaque bouton icône a un `aria-label`.
- Navigation clavier complète, focus visible (géré par les composants : ne supprime pas les classes `focus-visible`).
- Le statut ne repose jamais sur la couleur seule : toujours un libellé.

## 10. Interdits

Dégradés, glassmorphism, emojis dans l'interface, illustrations générées, animations décoratives, ombres sur les cartes, couleurs brutes Tailwind, `asChild`, `fetch` ou données en dur dans un composant de présentation, sidebar ou header regénérés, texte en dur hors `messages/fr.json`.
