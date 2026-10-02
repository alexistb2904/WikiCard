# Sécurité

## Auth

- Passwords : Argon2id.
- Sessions : tokens opaques aléatoires, seuls leurs hashes sont stockés.
- Jeton d’accès : 4 heures maximum par défaut, renouvelé de manière transparente.
- Durée totale : 10 heures sans « Rester connecté » ; jusqu’à 30 jours avec l’option activée.
- Cookies : HttpOnly, SameSite=Lax, Secure en production, avec une expiration explicite pour survivre aux redémarrages normaux du navigateur et aux redéploiements.
- Les refresh simultanés entre onglets sont coordonnés côté client ; un échec temporaire de renouvellement ne révoque pas la session.
- Réponses de reset non énumérables.

## API

Zod valide les entrées, Helmet applique les headers de sécurité, CORS et la vérification de l’en-tête `Origin` sont limités à `WEB_ORIGINS` (avec `WEB_ORIGIN` toujours inclus) et le rate limiter utilise Redis. Les objets sont recherchés avec vérification d'ownership/participation et non simplement par ID fourni par le client.

Les actions sensibles utilisent transactions, contraintes uniques, locks et audit logs. Les payloads de log redacted excluent cookies et authorization headers.

## Anti-cheat

- idempotency key requise pour packs/bids/récompenses ;
- timestamps serveur ;
- contraintes de statut des instances ;
- moteur de combat serveur ;
- aucune confiance dans prix, crédits, résultat ou nombre de packs client ;
- deck adverse non exposé pendant un duel ;
- historique économique et combat durable.

## Production

Terminer TLS au niveau du reverse proxy, isoler PostgreSQL/Redis du réseau public, utiliser des credentials uniques, sauvegardes chiffrées, secret manager et rotation régulière. Activer Sentry/OpenTelemetry en conservant le redaction des tokens.
