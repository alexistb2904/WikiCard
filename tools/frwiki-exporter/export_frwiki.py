#!/usr/bin/env python3
from __future__ import annotations

import argparse
import bz2
import calendar
import gzip
import json
import os
import re
import sqlite3
import time
import xml.etree.ElementTree as ET
from collections.abc import Iterator
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

try:
    import mwparserfromhell
except ImportError as exc:
    raise SystemExit("Dépendance manquante : pip install -r requirements.txt") from exc

SCHEMA_VERSION = 1
MIN_ARTICLE_BYTES = 500
MAX_EXTRACT_CHARS = 900
MAX_DESCRIPTION_CHARS = 260

DISAMBIG_TEMPLATES = {
    "homonymie", "homonymie2", "homonymie-nombre", "homonymie dynastique",
    "bandeau standard pour page d'homonymie", "page d'homonymie",
}

TYPE_RULES: list[tuple[str, tuple[str, ...]]] = [
    ("PERSON", ("naissance en ", "décès en ", "acteur français", "actrice française", "chanteur français", "chanteuse française", "personnalité française", "footballeur français", "écrivain français", "femme politique française", "homme politique français")),
    ("PLACE", ("commune en france", "ville en france", "département français", "région française", "pays d'europe", "capitale", "île en france", "montagne en france", "cours d'eau en france")),
    ("FILM_TV", ("film français", "film américain", "film britannique", "série télévisée", "émission de télévision", "personnage de série télévisée")),
    ("MUSIC", ("album musical", "chanson française", "chanson de ", "groupe musical", "rappeur français", "chanteur français", "chanteuse française")),
    ("VIDEO_GAME", ("jeu vidéo", "personnage de jeu vidéo", "développeur de jeux vidéo", "éditeur de jeux vidéo")),
    ("SPORT", ("club de football", "football en france", "compétition de football", "sport en france", "sportif français", "sportive française")),
    ("ORGANIZATION", ("entreprise française", "entreprise fondée", "association française", "organisation internationale", "parti politique", "université en france")),
    ("SCIENCE", ("physique", "chimie", "mathématiques", "biologie", "astronomie", "médecine", "scientifique français")),
    ("TECHNOLOGY", ("informatique", "logiciel", "site web", "réseau social", "intelligence artificielle", "internet")),
    ("HISTORY", ("histoire de france", "bataille", "guerre", "révolution", "empire", "dynastie")),
    ("NATURE", ("espèce", "genre (nom scientifique)", "animal", "plante", "oiseau", "mammifère", "poisson")),
    ("EVENT", ("festival", "événement sportif", "catastrophe", "élection", "manifestation")),
    ("WORK", ("roman français", "roman de ", "bande dessinée", "manga", "œuvre littéraire", "livre paru")),
]

INFOBOX_TYPE_RULES: list[tuple[str, tuple[str, ...]]] = [
    ("PERSON", ("biographie", "personnalité", "acteur", "actrice", "artiste", "chanteur", "chanteuse", "rappeur", "footballeur", "sportif", "joueur", "politique", "écrivain")),
    ("VIDEO_GAME", ("jeu vidéo", "personnage de jeu vidéo")),
    ("FILM_TV", ("film", "série télévisée", "émission de télévision", "télévision")),
    ("MUSIC", ("album", "chanson", "musique", "groupe musical")),
    ("SPORT", ("club sportif", "équipe de football", "compétition sportive")),
    ("ORGANIZATION", ("entreprise", "organisation", "association", "université", "parti politique")),
    ("PLACE", ("commune", "ville", "pays", "localité", "montagne", "cours d'eau", "île", "géographie")),
    ("NATURE", ("taxobox", "espèce", "plante", "animal")),
    ("WORK", ("livre", "roman", "bande dessinée", "manga", "œuvre")),
    ("EVENT", ("événement", "festival", "élection")),
]

FRANCE_TERMS = (
    "france", "français", "française", "paris", "césar", "molière", "académie française",
    "équipe de france", "ligue 1", "tour de france", "victoires de la musique",
)
CULTURE_TERMS = (
    "culture", "culte", "cinéma", "film", "musique", "chanson", "album", "acteur", "actrice",
    "artiste", "littérature", "roman", "patrimoine", "télévision", "série télévisée", "bande dessinée",
    "jeu vidéo", "sport", "football",
)
HISTORY_TERMS = ("histoire", "historique", "siècle", "guerre", "empire", "révolution", "antiquité", "roi", "reine", "bataille")
INTERNET_TERMS = ("internet", "web", "logiciel", "réseau social", "mème", "informatique", "youtube", "streamer", "jeu vidéo")


def clamp(v: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, v))


def normalize01(value: float, pivot: float) -> float:
    return clamp(value / pivot) if pivot > 0 else 0.0


def keyword_score(text: str, terms: tuple[str, ...]) -> float:
    source = text.casefold()
    hits = sum(1 for term in terms if term in source)
    return clamp(hits / 4.0)


def normalize_title(title: str) -> str:
    return title.replace("_", " ").strip()


def wiki_url(title: str) -> str:
    return "https://fr.wikipedia.org/wiki/" + quote(title.replace(" ", "_"), safe="()!',-._~")


def image_redirect_url(filename: str | None) -> str | None:
    if not filename:
        return None
    return "https://fr.wikipedia.org/wiki/Special:Redirect/file/" + quote(filename.replace(" ", "_"), safe="()!',-._~")


def mysql_unescape(value: str) -> str:
    if value == "NULL":
        return ""
    if len(value) >= 2 and value[0] == "'" and value[-1] == "'":
        value = value[1:-1]
    mapping = {"0": "\0", "b": "\b", "n": "\n", "r": "\r", "t": "\t", "Z": "\x1a", "\\": "\\", "'": "'", '"': '"'}
    out: list[str] = []
    i = 0
    while i < len(value):
        ch = value[i]
        if ch == "\\" and i + 1 < len(value):
            out.append(mapping.get(value[i + 1], value[i + 1]))
            i += 2
        else:
            out.append(ch)
            i += 1
    return "".join(out)


def iter_sql_rows(path: Path) -> Iterator[list[str]]:
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", encoding="utf-8", errors="replace", newline="") as handle:
        for line in handle:
            marker = " VALUES "
            pos = line.find(marker)
            if pos < 0 or not line.startswith("INSERT INTO"):
                continue
            values = line[pos + len(marker):].rstrip().rstrip(";")
            row: list[str] = []
            field: list[str] = []
            in_string = False
            escaped = False
            depth = 0
            for ch in values:
                if in_string:
                    field.append(ch)
                    if escaped:
                        escaped = False
                    elif ch == "\\":
                        escaped = True
                    elif ch == "'":
                        in_string = False
                    continue
                if ch == "'":
                    in_string = True
                    field.append(ch)
                elif ch == "(":
                    if depth == 0:
                        row = []
                        field = []
                    else:
                        field.append(ch)
                    depth += 1
                elif ch == ")":
                    depth -= 1
                    if depth == 0:
                        row.append("".join(field).strip())
                        yield row
                        field = []
                    else:
                        field.append(ch)
                elif ch == "," and depth == 1:
                    row.append("".join(field).strip())
                    field = []
                elif depth >= 1:
                    field.append(ch)


def open_stage(path: Path) -> sqlite3.Connection:
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path)
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("PRAGMA synchronous=NORMAL")
    db.execute("PRAGMA temp_store=MEMORY")
    db.execute("PRAGMA cache_size=-524288")
    db.execute("PRAGMA mmap_size=1073741824")
    db.executescript(
        """
        CREATE TABLE IF NOT EXISTS page_props (
          page_id INTEGER PRIMARY KEY,
          wikidata_id TEXT,
          page_image_free TEXT,
          page_image TEXT
        );
        CREATE TABLE IF NOT EXISTS categorylinks (
          page_id INTEGER NOT NULL,
          category TEXT NOT NULL,
          PRIMARY KEY (page_id, category)
        ) WITHOUT ROWID;
        CREATE INDEX IF NOT EXISTS categorylinks_page_idx ON categorylinks(page_id);
        CREATE TABLE IF NOT EXISTS pageviews_monthly (
          page_id INTEGER NOT NULL,
          month TEXT NOT NULL,
          views INTEGER NOT NULL,
          days INTEGER NOT NULL,
          PRIMARY KEY (page_id, month)
        ) WITHOUT ROWID;
        CREATE INDEX IF NOT EXISTS pageviews_monthly_page_idx ON pageviews_monthly(page_id);
        CREATE TABLE IF NOT EXISTS stage_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        """
    )
    return db


def stage_completed(db: sqlite3.Connection, key: str, path: Path) -> bool:
    value = db.execute("SELECT value FROM stage_meta WHERE key=?", (key,)).fetchone()
    if not value:
        return False
    try:
        meta = json.loads(value[0])
    except json.JSONDecodeError:
        return False
    stat = path.stat()
    return meta.get("size") == stat.st_size and meta.get("mtime_ns") == stat.st_mtime_ns


def mark_stage_completed(db: sqlite3.Connection, key: str, path: Path) -> None:
    stat = path.stat()
    payload = json.dumps({"size": stat.st_size, "mtime_ns": stat.st_mtime_ns})
    db.execute("INSERT INTO stage_meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (key, payload))
    db.commit()


def _flush_props(db: sqlite3.Connection, rows: list[tuple[int, str, str]]) -> None:
    db.executemany(
        """
        INSERT INTO page_props(page_id, wikidata_id, page_image_free, page_image)
        VALUES (?, CASE WHEN ?='wikibase_item' THEN ? END, CASE WHEN ?='page_image_free' THEN ? END, CASE WHEN ?='page_image' THEN ? END)
        ON CONFLICT(page_id) DO UPDATE SET
          wikidata_id = COALESCE(excluded.wikidata_id, page_props.wikidata_id),
          page_image_free = COALESCE(excluded.page_image_free, page_props.page_image_free),
          page_image = COALESCE(excluded.page_image, page_props.page_image)
        """,
        [(pid, prop, val, prop, val, prop, val) for pid, prop, val in rows],
    )


def load_page_props(db: sqlite3.Connection, path: Path, batch_size: int) -> None:
    if stage_completed(db, "page_props", path):
        print("[page_props] cache valide, étape ignorée", flush=True)
        return
    print(f"[page_props] lecture {path}", flush=True)
    db.execute("DELETE FROM page_props")
    pending: list[tuple[int, str, str]] = []
    accepted = 0
    for row in iter_sql_rows(path):
        if len(row) < 3:
            continue
        try:
            page_id = int(row[0])
        except ValueError:
            continue
        prop = mysql_unescape(row[1])
        if prop not in {"wikibase_item", "page_image_free", "page_image"}:
            continue
        pending.append((page_id, prop, mysql_unescape(row[2])))
        accepted += 1
        if len(pending) >= batch_size:
            _flush_props(db, pending)
            db.commit()
            pending.clear()
            if accepted % (batch_size * 20) == 0:
                print(f"[page_props] {accepted:,} propriétés utiles", flush=True)
    if pending:
        _flush_props(db, pending)
    db.commit()
    mark_stage_completed(db, "page_props", path)
    print(f"[page_props] terminé : {accepted:,}", flush=True)


def load_categories(db: sqlite3.Connection, path: Path, batch_size: int) -> None:
    if stage_completed(db, "categorylinks", path):
        print("[categorylinks] cache valide, étape ignorée", flush=True)
        return
    print(f"[categorylinks] lecture {path}", flush=True)
    db.execute("DELETE FROM categorylinks")
    pending: list[tuple[int, str]] = []
    accepted = 0
    for row in iter_sql_rows(path):
        if len(row) < 2:
            continue
        try:
            page_id = int(row[0])
        except ValueError:
            continue
        category = normalize_title(mysql_unescape(row[1]))
        if not category:
            continue
        pending.append((page_id, category))
        accepted += 1
        if len(pending) >= batch_size:
            db.executemany("INSERT OR IGNORE INTO categorylinks(page_id,category) VALUES(?,?)", pending)
            db.commit()
            pending.clear()
            if accepted % (batch_size * 20) == 0:
                print(f"[categorylinks] {accepted:,} liens", flush=True)
    if pending:
        db.executemany("INSERT OR IGNORE INTO categorylinks(page_id,category) VALUES(?,?)", pending)
    db.commit()
    mark_stage_completed(db, "categorylinks", path)
    print(f"[categorylinks] terminé : {accepted:,}", flush=True)



def pageviews_month_from_name(path: Path) -> tuple[str, int]:
    match = re.search(r"pageviews-(\d{4})(\d{2})(?:\d{2})?-user", path.name)
    if not match:
        raise SystemExit(f"Nom pageviews non reconnu : {path.name}")
    year = int(match.group(1))
    month = int(match.group(2))
    return f"{year:04d}-{month:02d}", calendar.monthrange(year, month)[1]


def flush_pageviews(db: sqlite3.Connection, month: str, days: int, pending: dict[int, int]) -> None:
    if not pending:
        return
    db.executemany(
        """
        INSERT INTO pageviews_monthly(page_id, month, views, days)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(page_id, month) DO UPDATE SET
          views = pageviews_monthly.views + excluded.views,
          days = excluded.days
        """,
        [(page_id, month, views, days) for page_id, views in pending.items()],
    )
    pending.clear()


def load_pageviews(db: sqlite3.Connection, paths: list[Path], batch_size: int) -> None:
    for path in paths:
        month, days = pageviews_month_from_name(path)
        cache_key = f"pageviews:{path.name}"
        if stage_completed(db, cache_key, path):
            print(f"[pageviews] cache valide pour {path.name}, étape ignorée", flush=True)
            continue
        print(f"[pageviews] lecture {path} ({month})", flush=True)
        db.execute("DELETE FROM pageviews_monthly WHERE month=?", (month,))
        db.commit()
        pending: dict[int, int] = {}
        accepted = 0
        with bz2.open(path, "rt", encoding="utf-8", errors="replace") as handle:
            for line in handle:
                if not line.startswith("fr.wikipedia "):
                    continue
                parts = line.split()
                # Rows with a page id have:
                # wiki title page_id access_method total hourly_counts.
                # Wikimedia documents that rows without page ids have only 5 columns.
                if len(parts) < 6 or not parts[2].isdigit() or not parts[4].isdigit():
                    continue
                page_id = int(parts[2])
                views = int(parts[4])
                pending[page_id] = pending.get(page_id, 0) + views
                accepted += 1
                if len(pending) >= max(20_000, batch_size * 5):
                    flush_pageviews(db, month, days, pending)
                    db.commit()
                    if accepted % 500_000 < max(20_000, batch_size * 5):
                        print(f"[pageviews] {month}: {accepted:,} lignes frwiki", flush=True)
        flush_pageviews(db, month, days, pending)
        db.commit()
        mark_stage_completed(db, cache_key, path)
        print(f"[pageviews] {month} terminé : {accepted:,} lignes frwiki", flush=True)


def pageview_signals(db: sqlite3.Connection, page_id: int) -> dict[str, float | int]:
    rows = list(db.execute(
        "SELECT month, views, days FROM pageviews_monthly WHERE page_id=? ORDER BY month DESC LIMIT 12",
        (page_id,),
    ))
    if not rows:
        return {
            "avgDailyViews90d": 0.0,
            "avgDailyViews365d": 0.0,
            "viewsStdDev90d": 0.0,
            "pageviewsDays": 0,
            "pageviewsTotal": 0,
        }
    recent = rows[:3]
    views365 = sum(int(row[1]) for row in rows)
    days365 = sum(int(row[2]) for row in rows)
    views90 = sum(int(row[1]) for row in recent)
    days90 = sum(int(row[2]) for row in recent)
    monthly_daily = [int(row[1]) / max(1, int(row[2])) for row in recent]
    mean90 = sum(monthly_daily) / len(monthly_daily)
    variance = sum((value - mean90) ** 2 for value in monthly_daily) / len(monthly_daily)
    return {
        "avgDailyViews90d": round(views90 / max(1, days90), 6),
        "avgDailyViews365d": round(views365 / max(1, days365), 6),
        "viewsStdDev90d": round(variance ** 0.5, 6),
        "pageviewsDays": days365,
        "pageviewsTotal": views365,
    }


def is_disambiguation(wikitext: str, categories: list[str]) -> bool:
    if any("homonymie" in c.casefold() for c in categories):
        return True
    lead = wikitext[:8000]
    try:
        code = mwparserfromhell.parse(lead)
        for template in code.filter_templates(recursive=True):
            name = str(template.name).strip().casefold().replace("_", " ")
            if name in DISAMBIG_TEMPLATES or "homonymie" in name:
                return True
    except Exception:
        return bool(re.search(r"\{\{\s*homonymie\b", lead, flags=re.I))
    return False


def extract_plain_lead(wikitext: str) -> tuple[str | None, str | None, int, int]:
    lead = re.split(r"\n==[^=]", wikitext, maxsplit=1)[0][:30000]
    reference_count = len(re.findall(r"<ref\b", wikitext, flags=re.I))
    heading_count = len(re.findall(r"^==+[^=].*==+\s*$", wikitext, flags=re.M))
    try:
        code = mwparserfromhell.parse(lead)
        for node in list(code.filter_tags(recursive=True)):
            if str(getattr(node, "tag", "")).casefold() in {"ref", "gallery", "timeline", "math", "score"}:
                code.remove(node)
        text = code.strip_code(normalize=True, collapse=True)
    except Exception:
        text = re.sub(r"\{\{.*?\}\}", " ", lead, flags=re.S)
        text = re.sub(r"<ref\b.*?</ref>|<ref\b[^>]*/>", " ", text, flags=re.I | re.S)
        text = re.sub(r"\[\[(?:Fichier|File|Image):[^\]]+\]\]", " ", text, flags=re.I)
        text = re.sub(r"\[\[([^\]|]+)\|([^\]]+)\]\]", r"\2", text)
        text = re.sub(r"\[\[([^\]]+)\]\]", r"\1", text)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) < 40:
        return None, None, reference_count, heading_count
    extract = text[:MAX_EXTRACT_CHARS].strip()
    sentences = re.findall(r".*?[.!?](?=\s|$)|.+$", extract)
    description = ""
    for sentence in sentences:
        candidate = (description + " " + sentence.strip()).strip()
        if len(candidate) > MAX_DESCRIPTION_CHARS and description:
            break
        description = candidate[:MAX_DESCRIPTION_CHARS]
        if len(description) >= 70:
            break
    return (description.strip() or None), (extract or None), reference_count, heading_count


def infobox_type_hint(wikitext: str) -> str | None:
    lead = wikitext[:16000]
    names = re.findall(r"\{\{\s*Infobox\s+([^|}\n]+)", lead, flags=re.I)
    if re.search(r"\{\{\s*Taxobox\b", lead, flags=re.I):
        names.append("taxobox")
    for raw_name in names[:8]:
        name = re.sub(r"\s+", " ", raw_name).strip().casefold()
        for type_name, terms in INFOBOX_TYPE_RULES:
            if any(term in name for term in terms):
                return type_name
    return None


def classify_type(title: str, description: str, categories: list[str], wikitext: str = "") -> str:
    infobox_hint = infobox_type_hint(wikitext)
    if infobox_hint:
        return infobox_hint
    source = f"{title} {description} {' '.join(categories)}".casefold()
    best = ("OTHER", 0)
    for type_name, terms in TYPE_RULES:
        score = sum(1 for term in terms if term in source)
        if score > best[1]:
            best = (type_name, score)
    return best[0]


def semantic_signals(title: str, description: str, categories: list[str], article_length: int, reference_count: int, heading_count: int, internal_links: int) -> dict[str, float]:
    text = f"{title} {description} {' '.join(categories)}"
    return {
        "franceRelevance": round(keyword_score(text, FRANCE_TERMS), 6),
        "culturalSignal": round(keyword_score(text, CULTURE_TERMS), 6),
        "historicalSignal": round(keyword_score(text, HISTORY_TERMS), 6),
        "internetSignal": round(keyword_score(text, INTERNET_TERMS), 6),
        "uniquenessSignal": round(clamp(0.20 + normalize01(len(categories), 30) * 0.35 + normalize01(internal_links, 220) * 0.25 + normalize01(len(title), 45) * 0.20), 6),
        "qualitySignal": round(clamp(
            normalize01(article_length, 100000) * 0.30
            + normalize01(reference_count, 250) * 0.30
            + normalize01(heading_count, 20) * 0.15
            + normalize01(len(categories), 30) * 0.10
            + normalize01(internal_links, 250) * 0.15
        ), 6),
    }


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def child_text(node: ET.Element, name: str) -> str | None:
    for child in node:
        if local_name(child.tag) == name:
            return child.text
    return None


def revision_text(page: ET.Element) -> str:
    for child in page:
        if local_name(child.tag) != "revision":
            continue
        for rev_child in child:
            if local_name(rev_child.tag) == "text":
                return rev_child.text or ""
    return ""


def page_has_redirect(page: ET.Element) -> bool:
    return any(local_name(child.tag) == "redirect" for child in page)


def export_articles(db: sqlite3.Connection, pages_path: Path, output_path: Path, source_files: dict[str, Path], progress_every: int) -> dict[str, int]:
    if not output_path.name.endswith(".ndjson.gz"):
        raise SystemExit("--output doit se terminer par .ndjson.gz")
    output_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = output_path.with_name(output_path.name + ".partial")
    stats = {"seen": 0, "written": 0, "redirects": 0, "nonMain": 0, "tooShort": 0, "noDescription": 0, "disambiguation": 0}
    header = {
        "kind": "wikicard-frwiki-export",
        "schemaVersion": SCHEMA_VERSION,
        "language": "fr",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "source": {name: {"filename": path.name, "size": path.stat().st_size} for name, path in source_files.items()},
        "license": {"articleText": "CC BY-SA 4.0", "source": "https://fr.wikipedia.org/"},
    }
    started = time.time()
    with bz2.open(pages_path, "rb") as xml, gzip.open(tmp, "wt", encoding="utf-8", compresslevel=6) as out:
        out.write(json.dumps(header, ensure_ascii=False, separators=(",", ":")) + "\n")
        context = ET.iterparse(xml, events=("start", "end"))
        _, root = next(context)
        for event, elem in context:
            if event != "end" or local_name(elem.tag) != "page":
                continue
            stats["seen"] += 1
            title = child_text(elem, "title") or ""
            ns = child_text(elem, "ns") or ""
            page_id_text = child_text(elem, "id") or "0"
            if ns != "0":
                stats["nonMain"] += 1
                elem.clear()
                root.clear()
                continue
            if page_has_redirect(elem):
                stats["redirects"] += 1
                elem.clear()
                root.clear()
                continue
            try:
                page_id = int(page_id_text)
            except ValueError:
                elem.clear()
                root.clear()
                continue
            text = revision_text(elem)
            article_length = len(text.encode("utf-8", errors="ignore"))
            if article_length < MIN_ARTICLE_BYTES:
                stats["tooShort"] += 1
                elem.clear()
                root.clear()
                continue
            categories = [row[0] for row in db.execute("SELECT category FROM categorylinks WHERE page_id=? ORDER BY category", (page_id,))]
            if is_disambiguation(text, categories):
                stats["disambiguation"] += 1
                elem.clear()
                root.clear()
                continue
            description, extract, reference_count, heading_count = extract_plain_lead(text)
            if not description or not extract:
                stats["noDescription"] += 1
                elem.clear()
                root.clear()
                continue
            props = db.execute("SELECT wikidata_id, page_image_free, page_image FROM page_props WHERE page_id=?", (page_id,)).fetchone()
            wikidata_id = props[0] if props else None
            image_filename = (props[1] or props[2]) if props else None
            internal_links = len(re.findall(r"\[\[(?!Catégorie:|Category:|Fichier:|File:|Image:)", text, flags=re.I))
            views = pageview_signals(db, page_id)
            record = {
                "kind": "article",
                "pageId": page_id,
                "title": title,
                "normalizedTitle": title.casefold(),
                "description": description,
                "extract": extract,
                "url": wiki_url(title),
                "imageUrl": image_redirect_url(image_filename),
                "wikidataId": wikidata_id or None,
                "articleType": classify_type(title, description, categories, text),
                "articleLength": article_length,
                "categories": categories,
                "tags": categories[:12],
                "referenceCount": reference_count,
                "avgDailyViews90d": views["avgDailyViews90d"],
                "avgDailyViews365d": views["avgDailyViews365d"],
                "viewsStdDev90d": views["viewsStdDev90d"],
                **semantic_signals(title, description, categories, article_length, reference_count, heading_count, internal_links),
                "rawMetadata": {
                    "source": "frwiki-dump",
                    "schemaVersion": SCHEMA_VERSION,
                    "imageFilename": image_filename,
                    "imageLicense": None,
                    "articleLicense": "CC BY-SA 4.0",
                    "headingCount": heading_count,
                    "internalLinkCount": internal_links,
                    "pageviewsDays": views["pageviewsDays"],
                    "pageviewsTotal": views["pageviewsTotal"],
                    "eligibility": {"eligible": True, "source": "dump"},
                },
            }
            out.write(json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n")
            stats["written"] += 1
            elem.clear()
            root.clear()
            if progress_every and stats["seen"] % progress_every == 0:
                rate = stats["seen"] / max(0.001, time.time() - started)
                print(f"[pages] vues={stats['seen']:,} exportées={stats['written']:,} débit={rate:,.0f}/s", flush=True)
    os.replace(tmp, output_path)
    return stats


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Construit un export WikiCard depuis les trois dumps officiels frwiki.")
    parser.add_argument("--pages", required=True, type=Path, help="frwiki-latest-pages-articles.xml.bz2")
    parser.add_argument("--page-props", required=True, type=Path, help="frwiki-latest-page_props.sql.gz")
    parser.add_argument("--categorylinks", required=True, type=Path, help="frwiki-latest-categorylinks.sql.gz")
    parser.add_argument("--pageviews", action="append", type=Path, default=[], help="Optionnel, répétable : pageviews-YYYYMM-user.bz2 de pageview_complete")
    parser.add_argument("--output", required=True, type=Path, help="Sortie *.wikicard.ndjson.gz")
    parser.add_argument("--work-dir", type=Path, default=Path(".wikicard-frwiki-cache"), help="Cache SQLite des métadonnées")
    parser.add_argument("--sql-batch-size", type=int, default=20000)
    parser.add_argument("--progress-every", type=int, default=10000)
    parser.add_argument("--fresh-stage", action="store_true", help="Reconstruire le cache SQLite")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    for path in (args.pages, args.page_props, args.categorylinks, *args.pageviews):
        if not path.is_file():
            raise SystemExit(f"Fichier introuvable : {path}")
    args.work_dir.mkdir(parents=True, exist_ok=True)
    stage_path = args.work_dir / "metadata.sqlite3"
    if args.fresh_stage and stage_path.exists():
        stage_path.unlink()
    db = open_stage(stage_path)
    try:
        load_page_props(db, args.page_props, args.sql_batch_size)
        load_categories(db, args.categorylinks, args.sql_batch_size)
        load_pageviews(db, args.pageviews, args.sql_batch_size)
        stats = export_articles(
            db,
            args.pages,
            args.output,
            {
                "pagesArticles": args.pages,
                "pageProps": args.page_props,
                "categorylinks": args.categorylinks,
                **{f"pageviews{index + 1}": path for index, path in enumerate(args.pageviews)},
            },
            args.progress_every,
        )
    finally:
        db.close()
    print(json.dumps({"output": str(args.output), "stats": stats}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
