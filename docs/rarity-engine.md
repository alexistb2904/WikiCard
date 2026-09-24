# Rareté WikiCard - v4

La rareté classe les cartes du catalogue ; les probabilités d'un pack règlent la fréquence à laquelle chaque classe sort. Ces deux répartitions sont volontairement différentes.

## Classement des cartes

Le score va de 0 à 1. Les vues moyennes quotidiennes sur un an comptent pour 85 % du signal de popularité ; les vues récentes, limitées pour amortir les pics, comptent pour 15 %. Plus les vues durables augmentent à signaux égaux, plus le score augmente. Le score hors vues combine références (24 %), profondeur de l'article (18 %), qualité (20 %), portée linguistique ou liens entrants (12 %), culture (10 %), histoire (8 %), intérêt français (5 %) et spécificité (3 %). La popularité ajoute jusqu'à 34 % de la marge restante du score.

Les seuils ont été étalonnés sur les 2,58 millions d'articles français importés le 24 septembre 2026. Ils visent cette répartition approximative :

| Rareté       | Part du catalogue | Score minimum |
| ------------ | ----------------: | ------------: |
| BASIC        |              45 % |             0 |
| COMMON       |              29 % |        0,2065 |
| ULTRA_COMMON |              15 % |        0,2762 |
| RARE         |               7 % |        0,3387 |
| ULTRA_RARE   |               3 % |        0,4155 |
| LEGENDARY    |             0,9 % |        0,5099 |
| MYTHIC       |             0,1 % |        0,6226 |

Les seuils sont fixes jusqu'à un nouvel étalonnage. Ils évitent qu'un import incomplet concentre toutes les cartes dans un seul niveau. Une mise à jour massive des vues peut déplacer la distribution : mesurer les sept effectifs après une telle mise à jour et réétalonner les seuils si nécessaire.

## Vues manquantes

Les trois dumps `pages-articles`, `page_props` et `categorylinks` ne contiennent pas les consultations. Au moment de l'étalonnage, seules 1 162 pages avaient des vues en base. Une carte sans vues est donc classée à partir des signaux encyclopédiques disponibles, sans que zéro soit interprété comme une impopularité mesurée. Son classement peut changer quand les vues sont ajoutées.

L'exporteur `tools/frwiki-exporter` accepte les dumps mensuels `pageview_complete` avec `--pageviews`. Ils sont la source à utiliser pour compléter les vues du catalogue ; les vues ne peuvent pas être déduites des trois dumps déjà importés. Le champ de diagnostic `pageviewsAvailable` permet de distinguer une estimation d'une carte mesurée.

Après avoir régénéré le NDJSON avec `--pageviews`, relancer `pnpm --filter @wikicard/api wikipedia:import -- /chemin/accessible/depuis/le/conteneur/frwiki.wikicard.ndjson.gz`. L'import complète les vues des articles déjà présents, conserve les mesures issues d'une hydratation live et ne remplace jamais des vues connues par des zéros. Le compteur `updatedViews` indique les pages modifiées ; leurs cartes sont marquées pour recalcul. Exécuter ensuite `rarity:regrade` ci-dessous. Sans dump de vues supplémentaire, ce réimport ne peut pas apporter de mesures.

## Chances d'ouverture

Les probabilités par carte tirée sont 42 % BASIC, 30 % COMMON, 17 % ULTRA_COMMON, 8 % RARE, 2,5 % ULTRA_RARE, 0,45 % LEGENDARY et 0,05 % MYTHIC. Un pack contient cinq cartes distinctes lorsque le catalogue le permet. La chance approximative d'obtenir au moins un légendaire dans un pack est de 2,2 % ; celle d'obtenir au moins un mythique est de 0,25 %. Le système de compensation garantit au moins ULTRA_RARE après 20 packs sans carte de ce niveau ou mieux. Les taux peuvent toujours être modifiés dans l'administration.

## Recalcul du catalogue

Après une modification du moteur ou un apport de vues, relancer :

```bash
docker compose run --rm api pnpm --filter @wikicard/api rarity:regrade -- --batch=5000
```

Le script traite des lots de 5 000 cartes, ignore celles déjà à la version courante et peut être relancé après une interruption. Les raretés, statistiques et valeurs définies manuellement restent prioritaires ; un prix de marché différent de l'ancienne valeur de base est conservé. Le moteur emploie la même formule pour les imports, les hydratations live et le recalcul massif.
