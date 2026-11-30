"""Static offline contract tests; no database access and no private data."""
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "migration/neon"

class IdentitySqlTests(unittest.TestCase):
    def test_dollar_delimiters(self):
        for name, expected in (
            ("tests/15_identity_mapping_PRIVATE_READONLY.sql", 1),
            ("16_identity_closed_schema_REVIEW_ONLY.sql", 6),
            ("tests/16_identity_closed_catalog_READONLY.sql", 2),
        ):
            with self.subTest(name=name):
                s = (BASE / name).read_text()
                self.assertNotRegex(s, r"(?<!\$)\$(?!\$)")
                self.assertEqual(len(re.findall(r"\bDO\s+\$\$", s)), expected)
                self.assertEqual(len(re.findall(r"\bEND\s+\$\$;", s)), expected)

    def test_identity_wrapper(self):
        s = (BASE / "16_identity_closed_schema_REVIEW_ONLY.sql").read_text()
        self.assertIn("usuario_atual_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''", s)
        self.assertIn("REVOKE ALL ON FUNCTION public.usuario_atual_id()", s)

    def test_private_mapping(self):
        s = (BASE / "tests/15_identity_mapping_PRIVATE_READONLY.sql").read_text()
        self.assertIn(r"\set ON_ERROR_STOP on", s)
        self.assertIn("REPEATABLE READ READ ONLY", s)
        self.assertIn("inet_server_port() IS DISTINCT FROM 5433", s)
        self.assertLess(s.index("identity fingerprint mismatch"), s.index("private_confirmed_email"))
        self.assertIn("ORDER BY created_at ASC NULLS LAST,id ASC", s)
        self.assertTrue(s.strip().endswith("ROLLBACK;"))
        self.assertNotRegex(s, r"(?im)^\s*(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|COPY|GRANT)\b")

    def test_closed_schema(self):
        s = (BASE / "16_identity_closed_schema_REVIEW_ONLY.sql").read_text()
        self.assertIn(r"\set ON_ERROR_STOP on", s)
        self.assertNotRegex(s, r"(?im)^\s*(COMMIT|GRANT|INSERT|UPDATE|DELETE)\b")
        self.assertIn("wrong destination", s)
        self.assertIn("Auth prerequisites missing", s)
        self.assertIn("has_any_column_privilege", s)
        self.assertIn("has_table_privilege", s)
        self.assertEqual(len(re.findall(r"(?im)^ROLLBACK;", s)), 2)
        self.assertLess(s.index("operational fingerprint mismatch"), s.index("CREATE TABLE"))
        self.assertGreater(s.index("CLOSED_SCHEMA_ROLLBACK_VERIFIED"), s.index("ROLLBACK;"))
        for table in ("auxiliares", "restricoes_auxiliares", "rodizios", "rodizio_itens"):
            self.assertEqual(s.count("operational fingerprint mismatch: "+table+"';"), 3)

    def test_catalog(self):
        s = (BASE / "tests/16_identity_closed_catalog_READONLY.sql").read_text()
        self.assertIn(r"\set ON_ERROR_STOP on", s)
        self.assertIn("REPEATABLE READ READ ONLY", s)
        self.assertIn("has_function_privilege", s)
        self.assertIn("identity constraints missing", s)
        self.assertIn("has_any_column_privilege", s)
        self.assertEqual(s.count("operational fingerprint mismatch:"), 4)
        self.assertTrue(s.strip().endswith("ROLLBACK;"))

if __name__ == "__main__":
    unittest.main()
