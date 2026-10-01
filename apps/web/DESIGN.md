---
name: WikiCard — identité commune
description: Identité commune à la vitrine, aux routes de jeu et aux interfaces de compte.
colors:
  pine-ground: "#0e211c"
  pine-surface: "#18332b"
  pine-ink: "#173c2e"
  warm-paper: "#f7f5ed"
  discovery-gold: "#f4bf58"
  sage-muted: "#b1c4ba"
  pine-divider: "#375147"
  field-paper: "#fffefa"
  form-muted: "#53695e"
  field-border: "#b9c8b9"
  control-border: "#c3cec1"
  form-divider: "#cdd5ca"
  sage-hover: "#e8ecdf"
  focus-green: "#37644b"
  gold-border: "#cf9c41"
  gold-hover: "#ffcf74"
  pine-control-border: "#668477"
  danger-surface: "#602e29"
  danger-border: "#b96859"
  danger-ink: "#ffe5dc"
  danger-hover: "#75382f"
typography:
  display: {fontFamily: '"WikiCard Display", sans-serif', fontSize: "clamp(44px, 4.15vw, 64px)", fontWeight: 700, lineHeight: 1.04, letterSpacing: "-0.035em"}
  headline: {fontFamily: '"WikiCard Display", sans-serif', fontSize: "clamp(30px, 3.2vw, 44px)", fontWeight: 600, lineHeight: 1.12, letterSpacing: "-0.03em"}
  form-title: {fontFamily: '"WikiCard Display", sans-serif', fontSize: "30px", fontWeight: 700, lineHeight: 1.1, letterSpacing: "-0.03em"}
  body: {fontFamily: '"WikiCard Text", sans-serif', fontSize: "16px", fontWeight: 400, lineHeight: 1.7}
  label: {fontFamily: '"WikiCard Text", sans-serif', fontSize: "13px", fontWeight: 600, lineHeight: 1.4}
  button: {fontFamily: '"WikiCard Text", sans-serif', fontSize: "14px", fontWeight: 600}
rounded:
  tab: "6px"
  control: "8px"
  form: "18px"
  form-small: "14px"
spacing:
  control-gap: "10px"
  field-gap: "14px"
  form-inset: "28px"
  form-inset-mobile: "24px"
  form-inset-small: "20px"
  section-inset: "70px"
  section-inset-mobile: "48px"
components:
  button-primary: {backgroundColor: "{colors.pine-ink}", textColor: "{colors.warm-paper}", typography: "{typography.button}", rounded: "{rounded.control}", padding: "0 16px", height: "46px"}
  button-demo: {backgroundColor: "{colors.discovery-gold}", textColor: "{colors.pine-ink}", rounded: "{rounded.control}", padding: "10px 15px"}
  button-oauth: {backgroundColor: "{colors.field-paper}", textColor: "{colors.pine-ink}", typography: "{typography.button}", rounded: "{rounded.control}", padding: "0 10px", height: "44px"}
  field: {backgroundColor: "{colors.field-paper}", textColor: "{colors.pine-ink}", rounded: "{rounded.control}", padding: "0 12px", height: "44px"}
  auth-form: {backgroundColor: "{colors.warm-paper}", textColor: "{colors.pine-ink}", rounded: "{rounded.form}", padding: "{spacing.form-inset}"}
---

# Design System: WikiCard — identité commune

## Overview

Cette documentation décrit la vitrine de connexion construite dans `src/pages/LoginPage.tsx` et les règles ciblées de `src/styles/auth.css`. Elle conserve l'identité WikiCard choisie par l'utilisateur : logo existant, vert profond, or, Bricolage Grotesque et Instrument Sans. Cette identité s'étend désormais à toutes les routes via `src/styles/theme.css`, chargé après les feuilles de composants. Les dispositions de jeu, les raretés et les médias conservent leurs règles propres.

Le contraste entre le fond sombre et le formulaire clair donne la priorité à l'entrée dans le jeu. Les cartes réelles présentent le produit ; les sections explicatives utilisent des titres, du texte et des séparateurs plutôt qu'une succession de panneaux.

**Key Characteristics:**

- Vert profond et accents dorés issus de l'identité existante.
- Titres expressifs, texte courant sobre et champs lisibles.
- Formulaire clair, démonstration avec les vrais composants WikiCard.
- Sections ouvertes séparées par des lignes fines.

## Colors

Les couleurs de marque sont communes à toutes les routes. `--brand-*` constitue la source des alias historiques `--arcade-*`, `--casino-*` et `--play-*`. Les couleurs de rareté et les états de jeu restent sémantiques et distincts.

### Primary

L'or de découverte souligne la promesse principale, les pictogrammes et l'ouverture du pack d'exemple. Le vert d'encre porte le texte du formulaire et son action principale.

### Neutral

Le vert profond constitue le fond ; sa variante de surface sert aux interactions sur fond sombre. Le papier chaud sert au formulaire et au texte principal extérieur. La sauge atténuée porte le texte secondaire extérieur. À l'intérieur du formulaire, le texte secondaire utilise le vert atténué plus sombre, avec des bordures pâles et un papier légèrement plus clair pour les champs.

Le vert de focus marque les interactions sur papier. Les états d'erreur existants restent rouges et accompagnés de texte ; ils ne sont pas transformés en accents de marque.

## Typography

**Display Font:** Bricolage Grotesque, auto-hébergée sous le nom CSS « WikiCard Display », avec fallback sans-serif.

**Body Font:** Instrument Sans, auto-hébergée sous le nom CSS « WikiCard Text », avec fallback sans-serif. Les fichiers WOFF2 et leurs licences OFL se trouvent dans `public/fonts/` ; `font-display: swap` est utilisé.

Les grands titres utilisent un interlettrage resserré et un interligne court ; le texte descriptif dispose d'un interligne plus généreux. Le titre du formulaire reste distinct du titre de vitrine. Les corps de section emploient aussi une taille observée de 15px ; les champs conservent 16px. Les indications auxiliaires du formulaire sont plus petites, sans servir de texte principal.

## Layout

La composition suivante est propre à cette vitrine. Au-delà de 1150px, le hero répartit la promesse, le formulaire et les cartes en trois colonnes ; le formulaire central mesure entre 360px et 400px. Le header et le hero plafonnent à 1400px, avec 40px de marge de chaque côté. Les sections suivantes plafonnent à 1240px.

À 1150px et moins, le formulaire occupe la colonne droite ; la promesse et la démonstration se partagent la gauche. À 800px et moins, la page devient une colonne : formulaire, promesse, cartes, puis explications. Le hero plafonne alors à 540px, avec des marges latérales de 20px ; la navigation intermédiaire du header disparaît, le logo et l'action restent visibles. À 400px et moins, header et hero passent à des marges de 14px, le formulaire à son rayon et son inset réduits. L'inscription peut augmenter la hauteur du formulaire ; aucune hauteur fixe ne doit couper ses contrôles.

## Elevation & Depth

Le formulaire reçoit une ombre diffuse (`0 18px 48px rgb(0 0 0 / 18%)`). Les cartes de démonstration conservent leur propre matière et une ombre (`0 14px 28px rgb(0 0 0 / 24%)`). Les sections explicatives restent plates ; leurs séparateurs assurent le rythme. Les panneaux partagés utilisent une ombre douce et les contrôles restent plats. Les cartes conservent leurs effets de rareté et leur matière.

## Shapes

Les contrôles utilisent des angles doucement arrondis ; le formulaire adopte un rayon plus ample. Les changements de mode sont plats et signalés par un trait intérieur inférieur. Les articles explicatifs restent sans boîtes ni angles décoratifs supplémentaires. Les silhouettes des cartes et du logo sont celles des assets et composants existants.

## Components

**Actions.** L'entrée dans le jeu utilise une action verte pleine ; la démonstration une action dorée ; les fournisseurs et la passkey des contrôles secondaires à bordure. Les boutons proposent des zones de 44px au minimum, 46px pour les principales actions. Les états désactivés sont atténués à 0,6. Les transitions de couleur durent 180ms. Le focus visible est doré sur fond sombre et vert sur papier, avec une marge extérieure.

**Formulaire.** Les labels restent visibles au-dessus des champs. Les champs clairs ont une bordure de sauge et un focus vert de 2px décalé de 2px. L'œil du mot de passe dispose d'une zone de 44px ; les cases de majorité et de session persistante conservent leurs labels. Captcha, erreurs, récupération et méthodes disponibles font partie du formulaire, sans être masqués pour réduire sa hauteur. Les fournisseurs sont affichés uniquement lorsqu'ils sont activés et la passkey selon la compatibilité du navigateur.

**Navigation.** Le header associe le logo existant aux liens de découverte et à l'action de création de compte. Le formulaire peut être rejoint et focalisé depuis les actions de la page. Le footer existant conserve les accès communautaires, juridiques et de contact.

**Démonstration.** Trois vrais composants WikiCard forment un éventail ; leur contenu provient du pack de cinq cartes renvoyé par l'API. Le pack peut s'ouvrir depuis les cartes ou l'action dédiée. Le booster existant remplace l'éventail pendant le chargement ou l'indisponibilité. Le survol sépare les cartes seulement avec un pointeur fin ; le mode de mouvement réduit supprime les transitions et conserve leur position au repos.

## Do's and Don'ts

### Do:

- **Do** conserver le logo et les deux familles typographiques existantes.
- **Do** appliquer les contrastes de texte et de focus adaptés au fond sombre ou au papier clair.
- **Do** utiliser les vraies cartes et traiter explicitement le chargement ou l'indisponibilité du pack.
- **Do** préserver les champs, les erreurs et les contrôles de majorité lors des changements de mode et de viewport.

### Don't:

- **Don't** dupliquer les polices ou recréer une palette locale pour une nouvelle route.
- **Don't** remplacer les médias API ou les rasters existants par des cartes fictives pour illustrer cette surface.
- **Don't** généraliser la composition centrée du formulaire aux autres écrans : elle répond au choix de vitrine confirmé ici.


## Application et maintenance

`--font-display` porte les titres (Bricolage Grotesque 500–800), `--font-text` les textes et les contrôles (Instrument Sans 400–700), `--font-code` le code avec une police système. Les anciens noms de familles et les imports Google ont été remplacés dans les feuilles de composants. Les deux fichiers locaux sont préchargés dans `index.html` et déclarés dans `theme.css` avec `font-display: swap`. Les textures de texte de l’arène utilisent aussi ces familles.

Les titres de pages utilisent 30–44px, les descriptions 16px, les contrôles principaux 13–14px et les champs 16px. Les cartes miniatures gardent leurs tailles proportionnelles au conteneur. Les tableaux, le solde et les compteurs utilisent des chiffres tabulaires. Le focus est doré sur fond vert et vert sur papier. La récupération de mot de passe reprend le formulaire papier ; les pages juridiques disposent d’une mesure de lecture de 70ch.

Les rayons communs sont 8px pour les contrôles, 14px pour les petits groupes, 18px pour les panneaux et 24px pour les grandes surfaces ; les onglets internes utilisent 6px. Les panneaux du marché, de la boutique et de la collection restent plats, les fenêtres reçoivent une ombre douce. Les layouts desktop/mobile existants restent responsables du placement.
