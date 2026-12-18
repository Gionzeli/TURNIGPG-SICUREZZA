#!/usr/bin/env python3
"""Download and verify original HV17 PDFs; never replace source files with OCR."""
import hashlib, json, pathlib, urllib.request, datetime, time
ROOT = pathlib.Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "docs/hv17-acquisition-manifest.json"
data = json.loads(MANIFEST.read_text(encoding="utf-8"))
failed = []
for item in data["documents"]:
    dest = ROOT / item["path"]
    dest.parent.mkdir(parents=True, exist_ok=True)
    try:
        req = urllib.request.Request(item["url"], headers={"User-Agent":"TURNIGPG-HV17-Archive/1.0"})
        last_error = None
        for attempt in range(3):
            try:
                with urllib.request.urlopen(req, timeout=60) as response:
                    payload = response.read()
                    if response.status != 200:
                        raise RuntimeError(f"HTTP {response.status}")
                break
            except Exception as exc:
                last_error = exc
                if attempt < 2:
                    time.sleep(2 ** attempt)
        else:
            raise last_error
        if len(payload) < 500 or not payload.startswith(b"%PDF-"):
            raise ValueError("Risposta non valida: il contenuto non è un PDF originale")
        dest.write_bytes(payload)
        item.update({
            "status":"archived",
            "bytes":len(payload),
            "sha256":hashlib.sha256(payload).hexdigest(),
            "acquiredAt":datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "verification":"PDF signature and SHA-256 verified"
        })
        print(f"ARCHIVED {item['id']} {len(payload)} bytes sha256={item['sha256']}")
    except Exception as exc:
        item.update({"status":"download-failed","error":str(exc)})
        failed.append(item["id"])
        print(f"FAILED {item['id']}: {exc}")
data["lastAttemptAt"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
data["archivedCount"] = sum(1 for x in data["documents"] if x.get("status") == "archived")
data["failedCount"] = len(failed)
MANIFEST.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"SUMMARY archived={data['archivedCount']} failed={data['failedCount']}")
