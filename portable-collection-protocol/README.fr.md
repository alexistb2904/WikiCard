# Protocole de collection portable WikiCard

Ce dossier est une version autonome du système d’import/export sécurisé de WikiCard. Il peut être extrait dans un autre dépôt et déployé indépendamment du jeu.

Le protocole sépare volontairement deux choses :

- le **fichier exporté signé**, qui prouve ce qu’un site a déclaré à un instant donné ;
- l’**autorisation live**, qui prouve que la personne contrôle encore le compte source et permet de récupérer la collection actuelle.

Un fichier JSON, même authentique, ne suffit donc jamais à créer une propriété actuelle sur un autre site.

Pour commencer, consultez `docs/quick-start.md` puis `docs/integration-guide.md`. La documentation canonique est en anglais afin de faciliter l’intégration internationale.

Contact intégration : **alexistb2904** sur Discord ou **wikicard@alexistb.com**.
