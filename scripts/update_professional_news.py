#!/usr/bin/env python3
"""Build a small, source-linked professional update feed from the official Gazzetta RSS."""
import datetime as dt
import email.utils
import html
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

FEEDS = [
    ("https://www.gazzettaufficiale.it/rss/SG", "Gazzetta Ufficiale · Serie Generale"),
    ("https://lavoro.gov.it/_layouts/15/Lavoro.Web/AppPages/RSS", "Ministero del Lavoro"),
]
OUT = Path("data/professional-news.json")
KEYWORDS = (
    "vigilanza", "guardia particolare", "guardie particolari", "guardia giurata",
    "servizi fiduciari", "portierato", "sicurezza privata", "sicurezza sul lavoro",
    "tulps", "armi", "prefett", "antincendio", "prevenzione incendi",
    "decreto legislativo", "decreto ministeriale", "contratto collettivo",
    "ccnl", "lavoratori", "lavoro", "formazione", "sorveglianza",
    "videosorveglianza", "sicurezza", "contratto", "sicurezza portuale", "sicurezza ferroviaria", "sicurezza aeroportuale", "sicurezza sussidiaria", "polizia", "inail", "inps", "retribuzione", "salario", "produttività", "occupazione", "contrattazione", "contratti",
)
LEGAL = ("legge", "decreto", "regolamento", "circolare", "ordinanza", "contratto", "ccnl", "delibera")
MAX_ITEMS = 100

def clean(value):
    value = re.sub(r"<[^>]+>", " ", value or "")
    return re.sub(r"\s+", " ", html.unescape(value)).strip()

def parse_date(value):
    if not value:
        return ""
    try:
        try:
            parsed = email.utils.parsedate_to_datetime(value)
        except Exception:
            parsed = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=dt.timezone.utc)
        return parsed.astimezone(dt.timezone.utc).isoformat()
    except Exception:
        return ""

def category(text):
    t = text.lower()
    if any(x in t for x in ("ccnl", "contratto collettivo", "lavoratori", "lavoro")):
        return "Lavoro e contratti"
    if any(x in t for x in ("vigilanza", "guardia", "portierato", "armi", "prefett", "tulps")):
        return "GPG e servizi"
    if any(x in t for x in ("antincendio", "sicurezza", "formazione", "prevenzione")):
        return "Sicurezza"
    return "Normativa"

def main():
    items = []
    successful_sources = []
    for feed_url, source_name in FEEDS:
        try:
            request = urllib.request.Request(feed_url, headers={"User-Agent": "Mozilla/5.0 (compatible; TURNIGPG-ProfessionalNews/1.0)", "Accept": "application/rss+xml, application/xml, text/xml, */*", "Referer": "https://www.lavoro.gov.it/notizie/Pagine/Notizie"})
            with urllib.request.urlopen(request, timeout=30) as response:
                payload = response.read()
            root = ET.fromstring(payload)
            successful_sources.append({"name": source_name, "url": feed_url})
            def child_text(node, names):
                for child in node.iter():
                    if child is node:
                        continue
                    local = child.tag.rsplit("}", 1)[-1].lower()
                    if local in names and child.text:
                        return child.text
                return ""
            nodes = [node for node in root.iter() if node.tag.rsplit("}", 1)[-1].lower() in ("item", "entry")]
            print(source_name, "- elementi letti:", len(nodes))
            for node in nodes:
                title = clean(child_text(node, {"title"}))
                description = clean(child_text(node, {"description", "summary", "encoded", "content"}))
                link = child_text(node, {"link"}).strip()
                if not link:
                    link_node = next((child for child in node.iter() if child.tag.rsplit("}", 1)[-1].lower() == "link" and child.attrib.get("href")), None)
                    link = link_node.attrib.get("href", "") if link_node is not None else ""
                guid = (child_text(node, {"guid", "id"}) or link or title).strip()
                published = parse_date(child_text(node, {"pubdate", "published", "updated", "date"}))
                haystack = (title + " " + description).lower()
                if not title or not link or not any(word in haystack for word in KEYWORDS):
                    continue
                items.append({
                    "id": guid,
                    "title": title[:240],
                    "url": link,
                    "published": published,
                    "summary": description[:650],
                    "category": category(haystack),
                    "archive": any(word in haystack for word in LEGAL),
                    "source": source_name,
                })
        except Exception as error:
            print("Fonte temporaneamente non disponibile:", source_name, str(error))
    if not successful_sources:
        raise RuntimeError("Nessuna fonte ufficiale raggiungibile; il feed precedente resta invariato.")
    unique = {item["id"]: item for item in items}
    items = sorted(unique.values(), key=lambda x: x["published"], reverse=True)[:MAX_ITEMS]
    document = {
        "updated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        "sources": successful_sources,
        "items": items,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Feed aggiornato: {len(items)} elementi pertinenti da {len(successful_sources)} fonti.")

if __name__ == "__main__":
    main()
