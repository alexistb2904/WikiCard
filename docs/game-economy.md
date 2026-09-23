# Économie

`Credits` est une monnaie virtuelle sans cash-out. Toute variation durable passe par `WalletTransaction` avec balance avant/après, type, origine, timestamp, metadata et clé d'idempotence.

## Invariants

- Le client n'envoie jamais une balance faisant autorité.
- Un wallet ne peut pas devenir négatif.
- Une même idempotency key ne produit qu'une transaction.
- Une carte mise aux enchères devient `IN_AUCTION` et ne peut plus être utilisée/vendue ailleurs.
- Le bid réserve réellement les crédits. Une surenchère restitue le montant précédemment réservé de façon transactionnelle.
- Le settlement transfère carte et crédits dans la même transaction.

## Valeur des cartes

`baseValue` provient du score de rareté et des stats. `marketValue`, `lastPrice`, `avgPrice24h` et `avgPrice7d` sont prévus pour être recalculés depuis les ventes. Le prix final d'une transaction est toujours choisi/validé côté serveur.

## Inflation

L'administration expose masse monétaire, crédits créés/dépensés, volume de ventes et cartes les plus valorisées. Les ajustements admin nécessitent une raison et créent simultanément une ligne de ledger et un audit log.
