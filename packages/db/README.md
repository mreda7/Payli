# @payli/db

Schéma Drizzle, client Postgres et migrations.

## Commandes (depuis la racine)

| Commande                   | Effet                                                                      |
| -------------------------- | -------------------------------------------------------------------------- |
| `pnpm db:generate`         | Génère la migration up (`NNNN_x.sql`) à partir du schéma Drizzle           |
| `pnpm db:migrate`          | Applique les migrations non encore appliquées                              |
| `pnpm db:rollback`         | Annule la dernière migration appliquée                                     |
| `pnpm db:rollback --to N`  | Garde les N premières migrations et annule les suivantes (`--to 0` : tout) |
| `pnpm db:check-reversible` | Sur une base **vide** : up → down → up, schéma comparé (lancé en CI)       |

## Convention : migrations réversibles

Drizzle ne génère que les migrations « up ». **Chaque migration doit être accompagnée d'un
fichier down écrit à la main**, dans le même dossier et avec le même nom :

```
migrations/
  0003_add_employees.sql        ← généré par pnpm db:generate
  0003_add_employees.down.sql   ← écrit à la main, dans la même PR
```

Règles d'écriture du down :

- Il défait exactement la migration up, dans l'ordre inverse : on supprime d'abord ce qui
  dépend des autres objets (tables avec clés étrangères, puis tables référencées, puis types
  enum, séquences…).
- Il ne touche pas à la table de suivi `drizzle.__drizzle_migrations` : `db:rollback` s'en
  charge.
- Un down qui détruit des données (suppression de colonne ou de table) est accepté. Il sert
  à revenir en arrière en développement ou juste après un déploiement raté, pas à restaurer
  des données. En production, on préfère une nouvelle migration corrective.
- Ne jamais modifier une migration déjà mergée sur `main` (ni son up, ni son down).

`db:rollback` applique les down de la plus récente à la plus ancienne, **dans une seule
transaction** : en cas d'erreur, rien n'est annulé. Il refuse de s'exécuter si un down manque.

## Contrôle en CI

Le job CI lance `pnpm db:check-reversible` sur un Postgres vide. Il échoue si :

- une migration n'a pas de fichier `.down.sql` ;
- après toutes les down, le schéma n'est pas revenu à l'état vide (objet oublié) ;
- après up → down → up, le schéma diffère du premier passage.

Le schéma comparé couvre les schémas, colonnes, index, contraintes, types enum, séquences et
vues (hors schéma `drizzle`).
