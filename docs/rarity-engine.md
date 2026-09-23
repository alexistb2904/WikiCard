# RarityEngine — `rarity-fr-v1`

La rareté n'est jamais un alias du nombre de vues. Elle est calculée à partir de facteurs normalisés et reproductibles, avec une pondération volontairement sensible à l'impact en France.

Facteurs principaux : importance culturelle, qualité encyclopédique, popularité long terme, intérêt France, influence internet, importance historique, unicité, intérêt communautaire et stabilité.

Les signaux mesurés comprennent notamment : vues moyennes 90/365 jours, variance, longueur, références, backlinks, âge, catégories, langues/sitelinks et signaux sémantiques déterministes. `franceRelevance` combine contexte francophone/français persistant en base et popularité observée sur Wikipédia FR.

Le moteur produit `rarityScore`, `rarity`, `rarityVersion` et `rarityFactors`. Les overrides administrateur sont conservés séparément pour ne jamais perdre le résultat automatique lors d'un recalcul.

## Drops

Le pack ne choisit pas une page au hasard pour accepter ensuite sa rareté. Il tire d'abord une rareté selon la configuration : 45 / 28 / 14 / 8 / 3.5 / 1.2 / 0.3 %, puis cherche une `CardDefinition` active dans cette classe. Cela garantit une économie maîtrisable même lorsque la distribution naturelle du catalogue évolue.

Le pity est appliqué après le tirage et avant la sélection de carte, avec seuil et rareté minimale configurables.
