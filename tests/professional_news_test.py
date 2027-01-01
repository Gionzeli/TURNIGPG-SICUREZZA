import importlib.util
import unittest
from pathlib import Path
MODULE_PATH = Path(__file__).resolve().parents[1] / "scripts" / "update_professional_news.py"
SPEC = importlib.util.spec_from_file_location("professional_news", MODULE_PATH)
news = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(news)
class ProfessionalNewsFilterTests(unittest.TestCase):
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
