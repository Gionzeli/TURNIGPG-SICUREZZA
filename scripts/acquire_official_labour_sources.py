#!/usr/bin/env python3
"""Acquire primary legal/contract sources; distinguish PDFs from HTML source snapshots."""
import hashlib,json,pathlib,urllib.request,datetime,time
ROOT=pathlib.Path(__file__).resolve().parents[1]
MANIFEST=ROOT/"docs/hv17-acquisition-manifest.json"
data=json.loads(MANIFEST.read_text(encoding="utf-8"))
failed=[]
for item in (data.get("documents",[]) + data.get("officialSources",[])):
    if item.get("status")=="archived" and item.get("sha256"):
        continue
    dest=ROOT/item["path"]; dest.parent.mkdir(parents=True,exist_ok=True)
    req=urllib.request.Request(item["url"],headers={"User-Agent":"TURNIGPG-Legal-Archive/1.0"})
    try:
        last=None
        for attempt in range(1):
            try:
                with urllib.request.urlopen(req,timeout=20) as response:
                    payload=response.read()
                    ctype=response.headers.get("Content-Type","").lower()
                    final_url=response.geturl()
                break
            except Exception as exc:
                last=exc
                if attempt<0: time.sleep(1)
        else: raise last
        if item["kind"]=="pdf":
            if len(payload)<500 or not payload.startswith(b"%PDF-"):
                raise ValueError("La fonte non ha restituito un PDF originale")
            detected="application/pdf"
        else:
            if len(payload)<200 or not (b"<html" in payload[:4096].lower() or b"<!doctype html" in payload[:4096].lower()):
                raise ValueError("La fonte non ha restituito una pagina HTML riconoscibile")
            detected=ctype or "text/html"
        dest.write_bytes(payload)
        item.update({"status":"archived","bytes":len(payload),"sha256":hashlib.sha256(payload).hexdigest(),
                     "acquiredAt":datetime.datetime.now(datetime.timezone.utc).isoformat(),
                     "contentType":detected,"finalUrl":final_url,
                     "verification":"PDF signature verified" if item["kind"]=="pdf" else "HTML snapshot captured"})
        print("ARCHIVED",item["id"],len(payload),item["sha256"])
    except Exception as exc:
        item.update({"status":"download-failed","error":str(exc)})
        failed.append(item["id"]); print("FAILED",item["id"],str(exc))
data["archivedCount"]=sum(1 for x in data.get("documents",[]) if x.get("status")=="archived")
data["officialSourcesArchivedCount"]=sum(1 for x in data.get("officialSources",[]) if x.get("status")=="archived")
data["signedAgreementsArchivedCount"]=sum(1 for x in data.get("documents",[]) if x.get("status")=="archived")
data["documentsFailedCount"]=sum(1 for x in data.get("documents",[]) if x.get("status")=="download-failed")
data["officialSourcesFailedCount"]=sum(1 for x in data.get("officialSources",[]) if x.get("status")=="download-failed")
data["officialSourcesLastAttemptAt"]=datetime.datetime.now(datetime.timezone.utc).isoformat()
MANIFEST.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print("SUMMARY signed_agreements_archived=%d official_sources_archived=%d documents_failed=%d official_sources_failed=%d"%(data["signedAgreementsArchivedCount"],data["officialSourcesArchivedCount"],data["documentsFailedCount"],data["officialSourcesFailedCount"]))
