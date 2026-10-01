# WikiCard

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Joueurs qui découvrent et collectionnent des cartes, puis utilisent leur collection dans des duels. L'accès se fait dans le navigateur.

## Product Purpose

Transformer les articles de Wikipédia francophone en cartes à collectionner et à jouer. Le visiteur peut découvrir le jeu sur la vitrine, ouvrir un pack de démonstration et rejoindre sa collection depuis le formulaire en haut de page.

## Operating Context

Packs, collection, decks, duels, guildes, quêtes et marché. La vitrine sert à la fois aux nouveaux joueurs et aux joueurs qui reviennent se connecter.

## Capabilities and Constraints

Connexion par identifiants, inscription, fournisseurs Google et Discord lorsqu'ils sont activés, passkey dans les navigateurs compatibles, captcha, récupération du mot de passe et option de session persistante. Préserver la confirmation de majorité et les liens juridiques lors de l'inscription. Les succès d'authentification ouvrent `/play`.

## Brand Commitments

Nom WikiCard, langue française et logo existant à conserver, confirmés par l'utilisateur pour cette refonte. La page reste une vitrine avec le formulaire en haut, également confirmé par l'utilisateur.

## Evidence on Hand

`src/pages/LoginPage.tsx`, `public/brand-icon.png`, `public/brand-logo.png`, packs dans `public/packs/`, cartes de démonstration obtenues par `/public/demo-pack`. Projet indépendant, non affilié à Wikimedia Foundation. Ne pas inventer de chiffres de joueurs, de témoignages ou de promesses commerciales.
