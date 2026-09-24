# WikiCard — exporteur Wikipédia FR

Programme autonome pour transformer les trois dumps officiels Wikipédia FR en un fichier compact et streamable compris par WikiCard.

## Entrées

- `frwiki-latest-pages-articles.xml.bz2`
- `frwiki-latest-page_props.sql.gz`
- `frwiki-latest-categorylinks.sql.gz`
- optionnel : un ou plusieurs `pageviews-YYYYMM-user.bz2` de Wikimedia Pageview Complete

Les trois premiers fichiers suffisent pour générer/importer le catalogue. Les pageviews sont optionnels mais recommandés pour donner immédiatement un signal de popularité aux cartes avant leur hydratation live.

L'exporteur ne décompresse jamais le XML sur disque. `page_props` et `categorylinks` sont indexés dans un cache SQLite réutilisable.

## Installation

```bash
cd tools/frwiki-exporter
python -m venv .venv
source .venv/bin/activate    # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

## Export

```bash
python export_frwiki.py \
  --pages /data/frwiki-latest-pages-articles.xml.bz2 \
  --page-props /data/frwiki-latest-page_props.sql.gz \
  --categorylinks /data/frwiki-latest-categorylinks.sql.gz \
  --pageviews /data/pageviews-202608-user.bz2 \
  --output /data/frwiki-latest.wikicard.ndjson.gz
```

Le résultat contient une première ligne d'en-tête versionnée puis une ligne JSON par article. Les redirections, espaces de noms hors article, pages d'homonymie, articles trop courts et pages sans introduction exploitable sont écartés. Une image est facultative.

Chaque article contient notamment : ID Wikipédia, titre, introduction, description courte, catégories, type WikiCard, QID Wikidata, URL Wikipédia, URL d'image si disponible, longueur, nombre de références et signaux offline de qualité/culture/France.

Le champ `imageLicense` reste volontairement `null` : les trois dumps choisis ne suffisent pas pour déterminer de façon fiable la licence de chaque média. Lorsqu'une carte est hydratée manuellement ou rafraîchie via Wikimedia, WikiCard peut enrichir ses métadonnées live.

## Cache

Le cache `.wikicard-frwiki-cache/metadata.sqlite3` évite de retraiter les deux dumps SQL à chaque essai. Il est invalidé automatiquement si la taille ou la date du fichier source change.

Pour forcer sa reconstruction :

```bash
python export_frwiki.py ... --fresh-stage
```

## Import WikiCard

Copier le fichier généré sur la machine qui exécute l'API WikiCard puis :

```bash
pnpm --filter @wikicard/api wikipedia:import -- /data/frwiki-latest.wikicard.ndjson.gz
```

L'import est effectué par lots et n'a pas besoin de charger tout le fichier en mémoire.


## Pageviews bulk (optionnel)

Les trois dumps Wikipédia ne contiennent pas le nombre de consultations. Pour éviter des millions d'appels à l'API, l'exporteur sait agréger directement les dumps mensuels Wikimedia `pageview_complete`.

On peut répéter l'option afin d'améliorer la stabilité du classement :

```bash
python export_frwiki.py \
  --pages /data/frwiki-latest-pages-articles.xml.bz2 \
  --page-props /data/frwiki-latest-page_props.sql.gz \
  --categorylinks /data/frwiki-latest-categorylinks.sql.gz \
  --pageviews /data/pageviews-202606-user.bz2 \
  --pageviews /data/pageviews-202607-user.bz2 \
  --pageviews /data/pageviews-202608-user.bz2 \
  --output /data/frwiki-latest.wikicard.ndjson.gz
```

Le parser ne garde que les lignes `fr.wikipedia` ayant un `page_id`, puis agrège desktop/mobile et les éventuels anciens titres sur le même ID. Avec 3 mois il calcule déjà une moyenne 90 jours utile ; jusqu'à 12 mois peuvent être fournis pour améliorer la moyenne longue durée.

Sans `--pageviews`, les champs de vues valent 0 dans l'export initial et les cartes restent classées provisoirement jusqu'à l'hydratation Wikimedia live.
