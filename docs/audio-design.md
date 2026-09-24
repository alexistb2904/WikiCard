# WikiCard - direction sonore

## Intention

WikiCard doit sonner comme un jeu de cartes physique : déchirure du booster, glissement de papier/carton, contact sec d'une carte, impacts et jingles courts. La musique reste discrète pour laisser la lecture au premier plan.

## Fichiers audio réels

Le moteur n'utilise plus de synthèse Web Audio pour fabriquer les sons. La musique et les effets utilisent désormais de vrais fichiers **MP3/WAV** lus par le navigateur.

Les assets viennent d'OpenGameArt et sont publiés sous **CC0 / domaine public** :

- **Musique** - `fast_background.mp3`, par pauliuw, collection _Music Loops_.
- **Ouverture du pack** - `paper_ripped_-_1.mp3`, par Luckius, _Various Paper Sound Effects_.
- **Carte qui glisse / menus papier** - `paper_sound_-_1.mp3` et `paper_sound_-_4.mp3`, par Luckius.
- **Carte retournée** - `contact1.wav`, par BMacZero, _Playing Card Sounds_.
- **UI** - `click.wav`, par qubodup.
- **Crédits** - `coin_drop_0.mp3`, par Vinrax.
- **Récompenses / fin de pack** - `completetask_0.mp3`, par Brandon Morris / HaelDB.
- **Combat** - `attack_hit.mp3`, par pauliuw.
- **Erreur** - `playerhit.mp3`, par GreyFrogGames.

Les raretés utilisent le même vrai sample de récompense avec des vitesses/volumes différents et peuvent être superposées avec le son réel de pièce. Cela garde une identité cohérente tout en évitant des oscillateurs générés.

## Mix et accessibilité

Les réglages restent persistés localement. Le joueur peut couper séparément la musique et les effets, régler leurs volumes, couper chaque famille d'effet individuellement ou couper tout le son. La musique démarre après la première interaction utilisateur pour respecter les restrictions d'autoplay des navigateurs.
