# Rarity Engine France-first — v3

Le moteur de rareté est une heuristique de gameplay, pas un jugement moral ni un classement objectif des personnes et sujets Wikipédia.

## Intention

Une carte premium doit représenter un sujet durablement reconnaissable, culturellement marquant ou historiquement important. Les vues comptent fortement, surtout les vues durables sur Wikipédia FR, mais elles ne peuvent plus suffire à produire une carte Légendaire ou Mythique.

Le moteur combine :

- popularité 365 jours, avec 90 jours comme signal secondaire ;
- stabilité des vues afin de réduire l'effet d'un buzz ponctuel ;
- intérêt France/francophone ;
- importance culturelle et historique ;
- backlinks, langues et sitelinks Wikidata ;
- profondeur encyclopédique : longueur, références et qualité ;
- spécificité du sujet ;
- portée communautaire ;
- confiance dans les données disponibles.

## Premium tiers

Les seuils de score restent progressifs, mais les deux niveaux supérieurs ont maintenant des conditions supplémentaires.

Une carte **Légendaire** doit disposer de plusieurs signaux indépendants : statut iconique suffisamment élevé, couverture de données correcte, spécificité minimale et au moins une preuve forte de popularité durable, importance culturelle ou importance historique.

Une carte **Mythique** demande encore plus : statut iconique très élevé, forte confiance dans les données, popularité durable et signal culturel/historique/France élevé.

Cela empêche une page momentanément virale ou très consultée mais générique d'obtenir automatiquement une rareté premium.

## Imports dump

Le programme `tools/frwiki-exporter` calcule seulement les signaux disponibles offline. Il n'a pas encore les pageviews 365 jours, backlinks, âge historique ni portée Wikidata complète.

Les cartes créées à l'import portent donc `rarity-fr-v3-cult:dump`. Elles sont jouables immédiatement mais l'import offline est volontairement plafonné sous les niveaux premium faute de preuves suffisantes.

Le worker WikiCard hydrate ensuite en priorité les cartes ayant le meilleur score offline. L'hydratation récupère les signaux live, recalcule la rareté avec `rarity-fr-v3-cult` et remplace le classement provisoire.

Les ajouts/recalculs manuels depuis l'administration utilisent exactement le même moteur live.

## À propos de « l'appréciation »

Wikipédia ne fournit pas un score fiable permettant d'affirmer qu'une personnalité est « aimée » ou « détestée ». WikiCard n'invente donc pas de sentiment. L'affinité française est approximée par l'intérêt durable observé sur Wikipédia FR et par les signaux culturels/français du sujet. Une personnalité connue et durablement suivie en France peut ainsi obtenir une forte valeur, sans prétendre mesurer l'opinion publique.
