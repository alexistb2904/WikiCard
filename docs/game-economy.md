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

## Vente au serveur

L'administration peut activer ou désactiver `serverCardSaleEnabled` et personnaliser `serverCardSaleDiscountPercent` (0 à 99 %) dans les réglages. La valeur par défaut est une décote de 95 % : quand la vente est ouverte, un joueur peut céder un exemplaire libre pour `max(1, floor(marketValue * (100 - discountPercent) / 100))` crédits. Le serveur fournit un aperçu avec la cote et le montant ; la confirmation renvoie ces deux valeurs et refuse la vente si la cote ou le réglage ont changé. Les cartes engagées dans un deck, une enchère ou un échange ne sont pas éligibles.

La carte retirée et le crédit du wallet sont enregistrés dans une même transaction, avec clé d'idempotence et origine `CardServerSale`. Les packs spéciaux coûtent par défaut 10 000 C (chanceux) et 15 000 C (élite), au-dessus de leur valeur moyenne de revente observée sur le catalogue lors de ce réglage. Les améliorations permanentes commencent à 18 000 C. Les anciens montants de référence enregistrés en configuration sont revalorisés automatiquement ; les prix personnalisés par l'administration sont conservés.

## Inflation

L'administration expose masse monétaire, crédits créés/dépensés, volume de ventes et cartes les plus valorisées. Les ajustements admin nécessitent une raison et créent simultanément une ligne de ledger et un audit log.
