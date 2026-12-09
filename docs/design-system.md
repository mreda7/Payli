# Payli — Design System

> Source de vérité unique de l'interface. L'agent `ui-builder` (skill `/ui`) le lit avant chaque écran, et chaque écran doit le respecter.
> Les valeurs des tokens vivent dans `apps/web/app/globals.css` : ce document décrit **comment** les utiliser, jamais d'autres valeurs.
> L'identité visuelle (palette gris-violet, accent violet unique) vient de maquettes v0, qui ne sont pas versionnées : la direction artistique du § 1 en garde l'intention, et c'est elle qui fait foi.

## 1. Principes

1. **Les montants d'abord.** L'utilisateur vient vérifier des chiffres. Un montant est toujours lisible, aligné et formaté de la même façon.
2. **Calme et confiance.** Surfaces neutres, une seule couleur de marque. La page se structure par l'espace et l'alignement plutôt que par des bordures ; pas d'ombre portée ni de dégradé.
3. **Guider, pas impressionner.** Un écran = une tâche. L'action principale est unique et évidente ; les actions dangereuses sont confirmées.
4. **Densité maîtrisée.** Assez compact pour un tableau de 5 salariés × 10 variables, jamais tassé.
5. **Homogène avant original.** On réutilise un pattern existant avant d'en inventer un.

### Direction artistique

Tous les écrans suivent la même direction. Les valeurs exactes sont dans `globals.css` ; ce qui suit dit l'intention, à respecter à chaque nouvel écran.

**Identité visuelle**

- Police **Geist** pour toute l'interface, titres resserrés (`tracking-tight`).
- Palette sombre de référence : fond presque noir `#0B0B0F`, surfaces `#141419`, texte `#EDEDF0`, texte secondaire `#8A8A93`, **un seul accent `#7C5CFF`**. Le thème clair en dérive (fond `#F6F6F8`, surfaces blanches). Pour tenir le contraste AA, le token `primary` utilise une nuance plus foncée de l'accent en clair (`#5B3FE0`) et plus claire en sombre (`#A893FF`) ; l'accent pur sert au focus et aux graphiques.
- Rayon 10 px pour les cartes, bordures d'un pixel très discrètes (`border`), aucune ombre portée lourde, une lueur intérieure légère sur les cartes (`shadow-card`).
- Hiérarchie typographique forte : chiffres clés en 32 px semi-gras, libellés en 13 px atténués.
- Espacement généreux sur une grille de 8 px (`gap-2`, `gap-4`, `gap-6`, `gap-8`…), avec un rythme vertical régulier.

**Mise en page de l'application**

- Menu latéral repliable, icônes et libellés ; barre de commandes (⌘K) en haut.
- Tableau de bord : une rangée de 4 chiffres clés, chacun avec une courbe (sparkline) et une variation verte ou rouge ; un graphique principal en aires, minimaliste, du coût de la paie sur 12 mois ; un tableau des prochaines paies avec pastilles de statut, avatars et actions au survol.

**Les détails qui font la qualité**

- Un état de survol sur chaque élément interactif, avec des transitions de 150 ms en sortie douce (la courbe du thème).
- Squelettes de chargement, et un état vide illustré.
- Chiffres tabulaires (`tabular-nums`) pour tous les nombres.
- Entièrement responsive, contraste accessible (WCAG AA).

**Pas tout en cartes.** L'espace et l'alignement structurent la page, plutôt que des bordures : une carte regroupe ce qui doit l'être (un formulaire, un graphique), pas chaque bloc.

## 2. Tokens

N'utilise **que** les classes adossées aux tokens. Aucune couleur brute (`bg-emerald-500`, `#4f46e5`, `text-gray-600`…), aucune valeur arbitraire (`p-[13px]`). Seule exception : les logos de marques tierces (Google, Microsoft) gardent leurs couleurs officielles dans leur SVG, comme leurs chartes l'exigent ; ils ne changent pas avec le thème et ne deviennent pas des tokens.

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

- **Rayons :** `rounded-lg` (10 px) pour les cartes ; `rounded-md` (8 px) pour les champs et boutons, déjà portés par les composants ; `rounded-full` pour les pastilles et avatars. Rien d'autre.
- **Raccourcis clavier :** `Kbd` en Geist Mono 11 px (`text-2xs`), contour fin sans fond, comme sur les maquettes.
- **Curseur :** main sur tout ce qui agit (boutons, options, cases), flèche sur ce qui est désactivé ; réglé une fois dans `globals.css`.
- **Survol et mouvement :** une seule courbe pour toutes les transitions, 150 ms `cubic-bezier(0.16, 1, 0.3, 1)` (défaut du thème). Bouton primaire : liseré clair en haut (`shadow-primary`), son fond s'éclaircit au survol (`bg-primary-hover`). Bouton secondaire et champ : bordure qui fonce au survol. Bouton fantôme : fond `foreground/5`.
- **Ombres :** aucune ombre portée sur les cartes ; elles ont leur bordure et la lueur intérieure `shadow-card`. `shadow-sm` est réservé aux éléments flottants (popover, menu, dialog), déjà géré par les composants.
- **Mode sombre :** les tokens le gèrent. N'écris jamais de classe `dark:` dans un écran.

## 3. Typographie

Police unique : **Geist** (`font-sans`), avec ses variantes `ss01` et `cv11` comme sur les maquettes. Texte de base 14 px (`text-sm`, posé sur `body`). L'échelle reprend celle des maquettes (valeurs dans le `@theme` de `globals.css`) :

| Rôle | Classes |
| --- | --- |
| Titre de page (`h1`, un seul par page) | `text-2xl font-semibold tracking-tight` (28 px, −0,035em) |
| Titre de section / carte (`h2`) | `text-base font-semibold` |
| Corps | `text-sm` |
| Libellé, aide, méta | `text-xs text-muted-foreground` ou `text-sm text-muted-foreground` |
| Libellé de champ, menu, fil d'Ariane | `text-md` (13 px, entre `text-xs` et `text-sm`) |
| Chiffre clé (KPI) | `text-3xl font-semibold tracking-tight tabular-nums` (32 px) |

Pas de `font-bold`, pas de `text-4xl` et plus, pas de texte en majuscules hors micro-libellés (`text-xs uppercase tracking-wide text-muted-foreground`).

## 4. Mise en page

- La coque (sidebar + en-tête avec `SidebarTrigger`) est fournie par `app/(app)/layout.tsx`, qui exige une session. Un écran rend **uniquement** le contenu de `<main>` : ne regénère jamais de sidebar, de header global ni de logo. Menu latéral `AppSidebar` (`components/app-shell/`) : entreprise en haut, pages principales puis section « Espace de travail », page active en `text-foreground` avec icône `text-primary`, page pas encore livrée désactivée avec « Bientôt » ; il se réduit en icônes avec ⌘B / Ctrl+B (jamais un raccourci d'une seule touche, WCAG 2.1.4). En-tête `AppHeader` collant (`bg-background/80` + flou) : fil d'Ariane entreprise / page, barre de recherche qui ouvre le menu de commandes (aussi sur ⌘K / Ctrl+K), notifications en `Popover`, bouton « Lancer la paie ». Les pages et actions viennent d'une seule liste, `components/app-shell/nav-items.ts`.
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
| Liste d'entités (salariés, bulletins) | `Card` contenant une barre (recherche à gauche, filtres/action à droite) + `Table`. Lignes cliquables avec `hover:bg-muted` : le lien du nom couvre la ligne (`after:absolute after:inset-0`, ligne en `relative`). Actions de ligne dans un menu `…` (`ghost`, `icon-sm`). Référence : `components/employees/employee-list-view.tsx`. Filtre en `Tabs` ; en-tête de table `bg-muted/50` en `text-xs text-muted-foreground` ; dates `05/12/2026` (`formatTableDate` de `lib/date.ts`). Seuls la page et le filtre vont dans l'URL, jamais le texte cherché (un nom de personne). Pagination : `nav` sous la table, « Page n sur N » à gauche, liens « Page précédente » / « Page suivante » (`outline`, `sm`) à droite, affichée seulement s'il y a plusieurs pages. Pendant un changement de page ou de recherche, la liste précédente reste affichée en `opacity-60` avec `aria-busy`. Sur mobile, la table défile dans une `region` focalisable. Sans aucune entité, seul l'état vide porte l'action d'ajout. |
| Statut | `Badge` avec pastille, couleur sémantique : Brouillon → `info`, À vérifier → `warning`, Clôturé → `success`, Erreur → `destructive`, Inactif → neutre (`secondary`). |
| Formulaire | Libellé au-dessus du champ, aide en `text-xs text-muted-foreground` dessous, erreur en `text-destructive` sous le champ (remplace l'aide). Champs groupés par sections titrées. Boutons en bas à droite : « Annuler » (`outline`) puis action (`default`). Référence : `components/employees/employee-form-view.tsx` (sections séparées par `border-t`, `h2 text-base font-semibold`). Champ facultatif : « Facultatif » en `text-xs text-muted-foreground` à droite du libellé, hors du `<label>`. Montant, heures ou taux : unité (`€`, `h`, `%`) dans le champ, à droite, en `text-muted-foreground` ; saisie à la française (`1 897,35`) convertie par un helper de `lib/`, jamais par un calcul. Choix exclusif court (statut, contrat) : `RadioGroup` en tuiles bordées côte à côte. Fiche en lecture seule (salarié archivé) : mêmes champs désactivés, `Alert` neutre (`bg-muted`) en tête de carte, ni aides ni boutons. Action sur la fiche elle-même (« Archiver ») : bouton `outline` avec icône, à droite du `h1` (sous lui en mobile), distinct des boutons du bas, confirmé par un `AlertDialog` au bouton `destructive`. |
| Authentification (connexion, inscription) | `AuthShell` en une seule colonne : nom « Payli » (pastille `bg-primary` + icône) en haut, formulaire centré `max-w-sm`, pied de page centré. Formulaire sans carte, dans cet ordre : `h1` + phrase, sélecteur segmenté « Connexion / Inscription » (`AuthModeSwitch`, une navigation avec `aria-current`), boutons Google / Microsoft (`SsoButtons`) puis séparateur « ou avec ton e-mail », champs empilés (`AuthField`, hauteur `h-10` ; « Mot de passe oublié ? » à droite du libellé), case « Rester connecté » (connexion) ou nombre de salariés, jauge de mot de passe (`PasswordStrengthMeter` : barres décoratives, mot annoncé en `aria-live` poli) et case des conditions obligatoire (inscription), un seul bouton primaire pleine largeur `h-10`, lien vers l'autre page en dessous. Une fonction pas encore disponible reste affichée, désactivée, avec l'infobulle « Bientôt disponible » posée sur un élément englobant (un bouton désactivé ignore le pointeur). Les erreurs sont **champ par champ** ; l'`Alert` destructive en haut du formulaire est réservée aux erreurs globales (identifiants faux, service indisponible). |
| Parcours en plusieurs étapes (onboarding, campagne de paie) | « Étape n sur N » puis une barre segmentée (`OnboardingStepper` : un segment `h-1` par étape, `bg-primary` jusqu'à l'étape courante, nom de l'étape dessous dès `sm`). Une étape par écran : `h1` `text-2xl` + phrase **au-dessus** de la carte, champs (`h-10`, fond `bg-card`) dans la carte, « Précédent » / « Continuer » (`h-10`) en bas. |
| Recherche avec suggestions (annuaire, sélection d'une entité) | Combobox ARIA (`components/onboarding/company-search.tsx`) : champ unique dans un encart `bg-primary/5` bordé `border-primary/20`, liste en dessous (pas de popover flottant), lignes de 44 px min, partie tapée en `font-semibold`, flèches / Entrée / Échap, nombre de résultats annoncé dans une région `aria-live`. Recherche dès 3 caractères, après 300 ms sans frappe. États dans la liste : `Skeleton`, phrase « aucun résultat », `Alert` `warning` non bloquante si le service est indisponible. Toujours un lien de repli vers la saisie manuelle. |
| Récapitulatif avant enregistrement (fin d'un parcours en étapes) | Dernière étape du stepper (`components/onboarding/onboarding-summary-view.tsx`) : une `Card`, puis un bloc `rounded-lg border` par étape. En-tête du bloc en `bg-muted/50` : icône dans une pastille `bg-primary/10 text-primary`, titre `h2 text-sm font-semibold`, bouton « Modifier » (`ghost`, `sm`) qui rouvre l'étape. Valeurs en liste de définitions (`dl`, `divide-y`) : libellé à gauche en `text-muted-foreground`, valeur à droite en `font-medium tabular-nums`, « Non renseigné » pour un champ facultatif vide. Enregistrement : bouton désactivé + `Loader2`. Une erreur de champ renvoyée par l'API rouvre son étape sur le champ ; une erreur réseau reste sur le récapitulatif (`Alert` destructive + « Réessayer »). |
| Champ prérempli (annuaire, import) | À droite du libellé, icône `BadgeCheck` `size-3.5` + « Issu de l'annuaire » en `text-xs text-primary`. Le champ reste modifiable ; la marque disparaît dès que l'utilisateur change la valeur. Remplacer des valeurs déjà saisies passe par un `AlertDialog`. |
| Chargement | `Skeleton` qui reproduit la forme finale (lignes de tableau, cartes). Jamais de spinner pleine page. Bouton en cours : désactivé + icône `Loader2` animée. |
| Vide | Bloc centré, sans carte : une petite illustration au trait (SVG dessiné avec les tokens, `border` et `primary`, jamais d'image générée) ou à défaut une icône `lucide` dans un cercle `bg-muted`, titre `text-base font-semibold`, une phrase d'explication, une action primaire. |
| Erreur | Bandeau `Alert` destructive avec le message traduit (`lib/errors.ts`) et un bouton « Réessayer ». |
| Action irréversible (clôture, suppression) | `AlertDialog` qui rappelle la conséquence (« Les bulletins ne pourront plus être modifiés. ») ; bouton de confirmation au libellé explicite. |
| Retour d'action | Toast court (« Salarié ajouté. ») : `toast.success` de `sonner`, texte dans `messages/fr.json`. Le `Toaster` est monté une seule fois dans `components/providers.tsx`, en bas à droite, pour rester visible après une navigation. |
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

Dégradés, glassmorphism (seule exception : le fond légèrement translucide de l'en-tête collant), emojis dans l'interface, illustrations générées ou matricielles, animations décoratives, ombres portées sur les cartes, tout mettre en cartes, couleurs brutes Tailwind, `asChild`, `fetch` ou données en dur dans un composant de présentation, sidebar ou header regénérés, texte en dur hors `messages/fr.json`.
