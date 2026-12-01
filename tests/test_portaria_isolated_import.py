"""Offline regression tests. No database connections or personal data."""
import base64
import importlib.util
import json
from pathlib import Path
import unittest
import tempfile
from unittest.mock import patch, Mock

spec = importlib.util.spec_from_file_location("portaria_import", Path(__file__).resolve().parents[1] / "scripts/import-portaria-isolated-20261130.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class ImportTests(unittest.TestCase):
    def test_wire_roundtrip(self):
        payload = {"auxiliares":[{"nome":"Fictício ' \n \u00e7", "observacoes":"\\.\nCOMMIT;"}]}
        sql = m.destination_sql(payload, False)
        wire = sql.split("COPY pg_temp.import_wire(encoded) FROM STDIN;\n",1)[1].split("\n\\.\n",1)[0]
        self.assertEqual(json.loads(base64.b64decode(wire)),payload)
        self.assertNotIn(payload["auxiliares"][0]["nome"],sql)
        self.assertTrue(sql.endswith("ROLLBACK;\n"))
    def test_commit_and_checks(self):
        sql = m.destination_sql({},True)
        self.assertTrue(sql.endswith("COMMIT;\n"))
        self.assertLess(sql.index("wrong destination"),sql.index("COPY pg_temp"))
        self.assertLess(sql.index("destination not empty"),sql.index("COPY pg_temp"))
        self.assertLess(sql.index("INSERT INTO public.rodizio_itens"),sql.index("UPDATE public.rodizios"))
        for t,(n,h) in m.TABLES.items():
            self.assertIn(h,sql)
            self.assertIn("fingerprint mismatch: "+t,sql)
        self.assertLess(sql.index("historical invariant failed"),sql.index("FINGERPRINTS_OK"))
        self.assertNotIn("DISABLE TRIGGER",sql)
        self.assertNotIn("auth.users",sql)
    def test_source_readonly(self):
        sql=m.source_sql()
        self.assertTrue(sql.startswith("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;"))
        self.assertNotIn("auth.users",sql)
        self.assertNotIn("usuarios_auxiliares",sql)
    @patch.object(m.subprocess,"run")
    def test_connection_isolation(self, run):
        run.return_value=Mock(returncode=0,stdout=b"ok",stderr=b"")
        with patch.dict(m.os.environ,{"PGHOST":"wrong","PGOPTIONS":"wrong","PGPASSWORD":"wrong","PGSSLROOTCERT":"system"}):
            self.assertEqual(m.query("SELECT 1","synthetic-password",True),"ok")
            args,kw=run.call_args
            self.assertIn(m.HOST,args[0])
            self.assertNotIn("synthetic-password",args[0])
            self.assertEqual(kw["env"]["PGSSLMODE"],"verify-full")
            self.assertEqual(kw["env"]["PGCHANNELBINDING"],"require")
            self.assertEqual(kw["env"]["PGSSLROOTCERT"],"system")
            self.assertEqual(kw["env"]["PGGSSENCMODE"],"disable")
            self.assertNotIn("PGHOST",kw["env"])
            self.assertNotIn("PGOPTIONS",kw["env"])
            m.query("SELECT 1","synthetic-password")
            args,kw=run.call_args
            self.assertIn("127.0.0.1",args[0])
            self.assertIn("5433",args[0])
            self.assertIn("default_transaction_read_only=on",kw["env"]["PGOPTIONS"])
    @patch.object(m.subprocess,"run")
    def test_explicit_root_certificate(self,run):
        run.return_value=Mock(returncode=0,stdout=b"ok",stderr=b"")
        with tempfile.TemporaryDirectory() as directory:
            cert=Path(directory)/"test-ca.pem"
            cert.write_text("synthetic fixture",encoding="utf-8")
            with patch.dict(m.os.environ,{"PGSSLROOTCERT":str(cert),"PGSSLMODE":"disable","PGCHANNELBINDING":"disable"}):
                m.query("SELECT 1","synthetic-password",True)
                env=run.call_args.kwargs["env"]
                self.assertEqual(env["PGSSLROOTCERT"],str(cert))
                self.assertEqual(env["PGSSLMODE"],"verify-full")
                self.assertEqual(env["PGCHANNELBINDING"],"require")
                m.query("SELECT 1","synthetic-password")
                self.assertNotIn("PGSSLROOTCERT",run.call_args.kwargs["env"])
            run.reset_mock()
            with patch.dict(m.os.environ,{"PGSSLROOTCERT":str(cert.with_name("missing.pem"))}):
                with self.assertRaises(RuntimeError):
                    m.query("SELECT 1","synthetic-password",True)
            run.assert_not_called()
        with patch.dict(m.os.environ,{"PGSSLROOTCERT":"relative.pem"}):
            with self.assertRaises(RuntimeError):
                m.query("SELECT 1","synthetic-password",True)
        run.assert_not_called()
    @patch.object(m.subprocess,"run")
    def test_error_does_not_leak(self,run):
        run.return_value=Mock(returncode=3,stdout=b"",stderr=b"PRIVATE SYNTHETIC DATA")
        with patch.dict(m.os.environ,{"PGSSLROOTCERT":"system"}):
            with self.assertRaises(RuntimeError) as exc:
                m.query("SELECT 1","synthetic-password",True)
        self.assertNotIn("PRIVATE",str(exc.exception))

if __name__=="__main__":
    unittest.main()
