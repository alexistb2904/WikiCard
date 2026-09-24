# WikiCard — direction sonore

## Intention

WikiCard doit sonner comme un jeu de cartes physique installé dans une salle de jeu feutrée : carton, papier, film du booster, petites mécaniques, crédits métalliques et ponctuations musicales courtes. Les sons d'interface restent très courts pour ne pas fatiguer le joueur ; les révélations rares gagnent progressivement en largeur et en durée.

## Références de banques libres de droits

La direction a été construite après écoute/recherche de catégories proches dans :

- Mixkit — **Paper Sound Effects**, notamment les familles *paper slide*, *page turn* et *stiff paper paging*.
- Mixkit — **Interface Sound Effects**, pour des clics très courts et des confirmations discrètes.
- Pixabay — recherches **shuffling paper / cards / casino**, dont *Shuffling Deck of Cards* (OxidVideos) et plusieurs shuffles de cartes.

Mixkit autorise l'usage de ses effets sous sa Sound Effects Free License dans les jeux et projets commerciaux, mais limite la redistribution des fichiers sonores comme assets/source indépendants. Pixabay propose ses effets sous la Pixabay Content License.

Pour garder le dépôt autonome et éviter de redistribuer des fichiers stock tiers, **aucun fichier audio tiers n'est embarqué**. Les sons livrés dans WikiCard sont générés en Web Audio à partir de bruit filtré, transitoires, enveloppes et oscillateurs. Les banques ci-dessus servent de références de texture et de timing.

## Palette

- **Paquet** : déchirure longue en bruit haute fréquence + micro-craquements + impact grave.
- **Carte qui glisse** : frottement filtré ascendant, très court, avec un léger corps bas.
- **Carte retournée** : flick sec + petit impact de carton.
- **Rare / Légendaire / Mythique** : mêmes gestes physiques, puis stingers de plus en plus larges.
- **Crédits** : clochettes métalliques courtes, sans son de machine à sous agressif.
- **Combat** : impact grave + couche métallique filtrée.
- **Récompense** : accord montant et particules aiguës.
- **Ambiance** : lit de bruit brun très faible, filtré comme une salle calme.
- **Musique** : pads génératifs lents et peu mélodiques afin de ne pas gêner la lecture.

## Mix et accessibilité

Les réglages sont persistés localement. Le joueur peut couper séparément la musique, l'ambiance et les effets, régler leurs volumes, couper chaque famille d'effet individuellement ou couper tout le son. Le moteur respecte l'interdiction d'autoplay des navigateurs et ne démarre qu'après la première interaction utilisateur.
