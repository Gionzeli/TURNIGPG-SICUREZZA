import importlib.util
import unittest
from unittest import mock
from pathlib import Path
import tempfile
import json
MODULE_PATH = Path(__file__).resolve().parents[1] / "scripts" / "update_professional_news.py"
SPEC = importlib.util.spec_from_file_location("professional_news", MODULE_PATH)
news = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(news)
class ProfessionalNewsFilterTests(unittest.TestCase):
    def test_items_from_failed_source_are_retained(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "feed.json"
            output.write_text(json.dumps({"items": [
                {"id": "old-ministry", "source": "Ministero del Lavoro"},
                {"id": "old-gazzetta", "source": "Gazzetta Ufficiale · Serie Generale"},
            ]}), encoding="utf-8")
            fresh = [{"id": "new-gazzetta", "source": "Gazzetta Ufficiale · Serie Generale"}]
            merged = news.retain_items_from_unavailable_sources(
                fresh, ["Ministero del Lavoro"], output)
            ids = {item["id"] for item in merged}
            self.assertEqual(ids, {"old-ministry", "new-gazzetta"})

    def test_no_failed_sources_does_not_retain_old_items(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "feed.json"
            output.write_text(json.dumps({"items": [
                {"id": "old-ministry", "source": "Ministero del Lavoro"}
            ]}), encoding="utf-8")
            fresh = [{"id": "new-gazzetta", "source": "Gazzetta Ufficiale · Serie Generale"}]
            self.assertEqual(news.retain_items_from_unavailable_sources(fresh, [], output), fresh)

    def test_empty_refresh_preserves_existing_nonempty_feed(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "feed.json"
            output.write_text(json.dumps({"items": [{"id": "old"}]}), encoding="utf-8")
            self.assertTrue(news.should_preserve_previous_feed([], output))
            self.assertFalse(news.should_preserve_previous_feed([{"id": "new"}], output))

    def test_empty_refresh_can_write_when_no_previous_items_exist(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "feed.json"
            output.write_text(json.dumps({"items": []}), encoding="utf-8")
            self.assertFalse(news.should_preserve_previous_feed([], output))
            self.assertFalse(news.should_preserve_previous_feed([], Path(directory) / "missing.json"))

    def test_accepts_valid_rss_and_atom_feeds(self):
        rss = news.parse_feed(b"<rss version='2.0'><channel><title>Official</title></channel></rss>")
        atom = news.parse_feed(b"<feed xmlns='http://www.w3.org/2005/Atom'><title>Official</title></feed>")
        self.assertEqual(rss.tag, "rss")
        self.assertTrue(atom.tag.endswith("feed"))

    def test_rejects_non_feed_xml_and_rss_without_channel(self):
        with self.assertRaisesRegex(ValueError, "non RSS/Atom"):
            news.parse_feed(b"<html><body>Access denied</body></html>")
        with self.assertRaisesRegex(ValueError, "privo del canale"):
            news.parse_feed(b"<rss version='2.0'/>")

    def test_feed_fetch_retries_transient_failures(self):
        response = mock.MagicMock()
        response.__enter__.return_value.read.return_value = b"<rss/>"
        with mock.patch.object(news.urllib.request, "urlopen",
                               side_effect=[TimeoutError("temporary timeout"), response]) as urlopen, \
             mock.patch.object(news.time, "sleep") as sleep:
            payload = news.fetch_feed("https://official.example/rss")
        self.assertEqual(payload, b"<rss/>")
        self.assertEqual(urlopen.call_count, 2)
        sleep.assert_called_once_with(2)

    def test_feed_fetch_fails_after_bounded_retries(self):
        with mock.patch.object(news.urllib.request, "urlopen",
                               side_effect=OSError("offline")) as urlopen, \
             mock.patch.object(news.time, "sleep") as sleep:
            with self.assertRaisesRegex(RuntimeError, "3 tentativi"):
                news.fetch_feed("https://official.example/rss")
        self.assertEqual(urlopen.call_count, 3)
        self.assertEqual(sleep.call_count, 2)

    def test_excludes_unrelated_general_official_publications(self):
        self.assertFalse(news.is_relevant("Regolamento sulla gestione collettiva del risparmio"))
        self.assertFalse(news.is_relevant("Accreditamento per il trattamento di informazioni commerciali"))
        self.assertFalse(news.is_relevant("Nomina di un componente del Consiglio nazionale dell'economia e del lavoro"))
    def test_keeps_specific_gpg_and_contract_topics(self):
        self.assertTrue(news.is_relevant("Rinnovo del CCNL vigilanza privata e servizi fiduciari"))
        self.assertTrue(news.is_relevant("Disposizioni sul porto d'armi per guardie particolari giurate"))
        self.assertTrue(news.is_relevant("Nuove regole sull'orario di lavoro subordinato"))
    def test_categories_follow_the_actual_subject(self):
        self.assertEqual(news.category("Regole per la vigilanza privata e le guardie giurate"), "GPG e vigilanza")
        self.assertEqual(news.category("Aggiornamento per il portierato e i servizi fiduciari"), "Portierato e servizi fiduciari")
        self.assertEqual(news.category("Formazione antincendio e sicurezza sul lavoro"), "Sicurezza sul lavoro e servizi")
        self.assertEqual(news.category("Contratto collettivo e retribuzione"), "Lavoro e contratti")
if __name__ == "__main__":
    unittest.main()
