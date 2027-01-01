#!/usr/bin/env python3
"""Build a source-linked feed limited to GPG, portierato and workplace-safety topics."""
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
TOPIC_PHRASES = (
    "vigilanza privata", "guardia particolare", "guardie particolari",
    "guardia giurata", "servizi fiduciari", "portierato", "sicurezza privata",
    "sicurezza sul lavoro", "salute e sicurezza sul lavoro",
    "decreto legislativo 81/2008", "tulps", "porto d'armi", "porto di armi",
    "antincendio", "prevenzione incendi", "contratto collettivo", "ccnl",
    "rapporto di lavoro", "lavoro subordinato", "orario di lavoro",
    "retribuzione", "salario", "busta paga", "contributi previdenziali",
    "formazione dei lavoratori", "formazione lavoratori", "sorveglianza sanitaria",
    "videosorveglianza", "sicurezza portuale", "sicurezza ferroviaria",
    "sicurezza aeroportuale", "sicurezza sussidiaria", "inail", "inps",
    "addetti al controllo", "servizi di controllo",
)
LEGAL = ("legge", "decreto", "regolamento", "circolare", "ordinanza",
         "contratto", "ccnl", "delibera", "provvedimento")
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
def is_relevant(text):
    haystack = re.sub(r"\s+", " ", (text or "").lower())
    return any(phrase in haystack for phrase in TOPIC_PHRASES)
def category(text):
    t = (text or "").lower()
    if any(x in t for x in ("vigilanza privata", "guardia particolare", "guardie particolari",
                            "guardia giurata", "tulps", "porto d'armi", "porto di armi",
                            "servizi di controllo", "sicurezza sussidiaria")):
        return "GPG e vigilanza"
    if any(x in t for x in ("portierato", "servizi fiduciari", "gestione accessi",
                            "addetti al controllo")):
        return "Portierato e servizi fiduciari"
    if any(x in t for x in ("sicurezza sul lavoro", "salute e sicurezza sul lavoro",
                            "antincendio", "prevenzione incendi", "sorveglianza sanitaria",
                            "videosorveglianza", "sicurezza portuale", "sicurezza ferroviaria",
                            "sicurezza aeroportuale", "inail")):
        return "Sicurezza sul lavoro e servizi"
    return "Lavoro e contratti"
def main():
    items = []
    successful_sources = []
    for feed_url, source_name in FEEDS:
        try:
            request = urllib.request.Request(
                feed_url,
                headers={"User-Agent": "Mozilla/5.0 (compatible; TURNIGPG-ProfessionalNews/1.1)",
                         "Accept": "application/rss+xml, application/xml, text/xml, */*",
                         "Referer": "https://www.lavoro.gov.it/notizie/Pagine/Notizie"},
            )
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
            nodes = [node for node in root.iter()
                     if node.tag.rsplit("}", 1)[-1].lower() in ("item", "entry")]
            print(source_name, "- elementi letti:", len(nodes))
            for node in nodes:
                title = clean(child_text(node, {"title"}))
                description = clean(child_text(node, {"description", "summary", "encoded", "content"}))
                link = child_text(node, {"link"}).strip()
                if not link:
                    link_node = next((child for child in node.iter()
                                      if child.tag.rsplit("}", 1)[-1].lower() == "link"
                                      and child.attrib.get("href")), None)
                    link = link_node.attrib.get("href", "") if link_node is not None else ""
                guid = (child_text(node, {"guid", "id"}) or link or title).strip()
                published = parse_date(child_text(node, {"pubdate", "published", "updated", "date"}))
                haystack = title + " " + description
                if not title or not link or not is_relevant(haystack):
                    continue
                items.append({
                    "id": guid, "title": title[:240], "url": link,
                    "published": published, "summary": description[:650],
                    "category": category(haystack),
                    "archive": any(word in haystack.lower() for word in LEGAL),
                    "source": source_name,
                })
        except Exception as error:
            print("Fonte temporaneamente non disponibile:", source_name, str(error))
    if not successful_sources:
        raise RuntimeError("Nessuna fonte ufficiale raggiungibile; il feed precedente resta invariato.")
    unique = {item["id"]: item for item in items}
    items = sorted(unique.values(), key=lambda x: x["published"], reverse=True)[:MAX_ITEMS]
    document = {"updated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
                "sources": successful_sources, "items": items}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Feed aggiornato: {len(items)} elementi pertinenti da {len(successful_sources)} fonti.")
if __name__ == "__main__":
    main()
