"""Transfer four verified operational tables directly from local restore to isolated Neon.
No files with personal data, no Auth rows, no credential arguments, no production writes.
Python 3 standard library and PostgreSQL 17 psql required. Run interactively.
"""
import base64
import getpass
import json
import os
from pathlib import Path
import subprocess
import sys
import warnings

PSQL = Path(r"C:\Program Files\PostgreSQL\17\bin\psql.exe")
HOST = "ep-soft-band-b66bw530.c-2.sa-east-1.aws.neon.tech"
DB = "portaria_importacao_20261130"
OWNER = "rodizio_portas_owner"
MARKER = "isolated-import:br-plain-recipe-b61kv29s:20261130"
TABLES = {
    "auxiliares": (9, "069e31c002b034169b094f3615a1a7dc35e6e0871e54380463fb1adcbed2a129"),
    "restricoes_auxiliares": (8, "74884090ba42c71d07dc66c4ae59505f14c29b964a242aa6324a4904ff173c76"),
    "rodizios": (9, "0da211a7b9fd13f9ebe9fc126bc682971e46994e3d20cb3ebb6d5a7e5f023f3a"),
    "rodizio_itens": (432, "96ffea5c9691bdd412138ed66c977728cb888141a86198ea38a701615a057f9a"),
}
SETTINGS = """SET LOCAL TIME ZONE 'UTC';
SET LOCAL DateStyle = 'ISO, YMD';
SET LOCAL IntervalStyle = 'iso_8601';
SET LOCAL extra_float_digits = 3;
SET LOCAL client_min_messages = warning;
"""

def query(sql, password, remote=False):
    env = {k:v for k,v in os.environ.items() if not k.upper().startswith("PG")}
    env.update(PGPASSWORD=password, PGCLIENTENCODING="UTF8", PGCONNECT_TIMEOUT="15",
               PGSSLMODE="verify-full" if remote else "disable")
    if remote:
        root_cert = os.environ.get("PGSSLROOTCERT", "system")
        if root_cert != "system":
            cert_path = Path(root_cert)
            if not cert_path.is_absolute() or not cert_path.is_file():
                raise RuntimeError("PGSSLROOTCERT must be system or an existing absolute certificate file.")
        env["PGSSLROOTCERT"] = root_cert
        env["PGCHANNELBINDING"] = "require"
        env["PGGSSENCMODE"] = "disable"
    else:
        env["PGOPTIONS"] = "-c default_transaction_read_only=on"
    host, port, db, user = (HOST, "5432", DB, OWNER) if remote else (
        "127.0.0.1", "5433", "portaria_restore_20261130", "postgres")
    result = subprocess.run(
        [str(PSQL), "-X", "-q", "-A", "-t", "-w", "-v", "ON_ERROR_STOP=1",
         "-h", host, "-p", port, "-d", db, "-U", user, "-f", "-"],
        input=sql.encode("utf-8"), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        env=env, timeout=180, check=False)
    if result.returncode:
        # stderr may contain personal values from a failing constraint. Never print it.
        raise RuntimeError(("DESTINO" if remote else "ORIGEM") + ": falha psql (codigo %d). Diagnostico sensivel omitido." % result.returncode)
    return result.stdout.decode("utf-8").strip()

def fingerprint(table, target=False):
    expr = "to_jsonb(t) - 'revisao'" if target and table == "rodizios" else "to_jsonb(t)"
    return ("SELECT jsonb_build_object('count',count(*),'sha256',"
            "encode(sha256(convert_to(coalesce(string_agg((" + expr +
            ")::text,E'\\n' ORDER BY id),''),'UTF8')),'hex')) FROM public." + table + " t")

def source_sql():
    parts = []
    for table in TABLES:
        parts.extend(["'%s'" % table,
                      "(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]'::jsonb) FROM public.%s t)" % table,
                      "'%s_fingerprint'" % table, "(" + fingerprint(table) + ")"])
    return ("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\n" + SETTINGS +
            "SELECT jsonb_build_object(" + ",".join(parts) + ");\nCOMMIT;\n")

def destination_sql(payload, commit):
    encoded = base64.b64encode(json.dumps(payload, ensure_ascii=True, separators=(",", ":")).encode("utf-8")).decode("ascii")
    sql = ["BEGIN;", SETTINGS, "SET LOCAL lock_timeout='10s';", "SET LOCAL statement_timeout='60s';",
           """DO $$ BEGIN
           IF current_database() <> 'portaria_importacao_20261130'
             OR current_user <> 'rodizio_portas_owner'
             OR (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database())
                IS DISTINCT FROM 'isolated-import:br-plain-recipe-b61kv29s:20261130'
           THEN RAISE EXCEPTION 'wrong destination'; END IF;
           END $$;""",
           "LOCK TABLE public.auxiliares,public.restricoes_auxiliares,public.rodizios,public.rodizio_itens IN ACCESS EXCLUSIVE MODE;",
           """DO $$ BEGIN
           IF EXISTS(SELECT 1 FROM public.auxiliares) OR EXISTS(SELECT 1 FROM public.restricoes_auxiliares)
              OR EXISTS(SELECT 1 FROM public.rodizios) OR EXISTS(SELECT 1 FROM public.rodizio_itens)
           THEN RAISE EXCEPTION 'destination not empty'; END IF;
           IF (SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace
                 AND relname IN ('auxiliares','restricoes_auxiliares','rodizios','rodizio_itens')
                 AND relrowsecurity) <> 4
              OR (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgenabled IN ('O','A')
                  AND ((tgrelid='public.rodizios'::regclass AND tgname='trg_bloquear_rodizio_travado')
                  OR (tgrelid='public.rodizio_itens'::regclass AND tgname='trg_bloquear_itens_travados'))) <> 2
              OR (SELECT count(*) FROM pg_constraint WHERE contype='f' AND convalidated
                  AND conrelid IN ('public.restricoes_auxiliares'::regclass,'public.rodizio_itens'::regclass)) <> 3
           THEN RAISE EXCEPTION 'security/integrity prerequisites missing'; END IF;
           END $$;""",
           "CREATE TEMP TABLE import_payload(data jsonb) ON COMMIT DROP;",
           "CREATE TEMP TABLE import_wire(encoded text) ON COMMIT DROP;",
           "COPY pg_temp.import_wire(encoded) FROM STDIN;", encoded, r"\.",
           "INSERT INTO pg_temp.import_payload SELECT convert_from(decode(encoded,'base64'),'UTF8')::jsonb FROM pg_temp.import_wire;"]
    for table in TABLES:
        sql.append("CREATE TEMP TABLE stage_%s ON COMMIT DROP AS SELECT x.* FROM import_payload p CROSS JOIN LATERAL jsonb_populate_recordset(NULL::public.%s,p.data->'%s') x;" % (table,table,table))
    sql.extend([
        "INSERT INTO public.auxiliares(id,nome,telefone,email,ativa,observacoes,created_at) SELECT id,nome,telefone,email,ativa,observacoes,created_at FROM stage_auxiliares;",
        "INSERT INTO public.restricoes_auxiliares(id,auxiliar_id,data,motivo,tipo,dia_semana,porta,ativa,created_at) SELECT id,auxiliar_id,data,motivo,tipo,dia_semana,porta,ativa,created_at FROM stage_restricoes_auxiliares;",
        "INSERT INTO public.rodizios(id,titulo,data_inicio,data_fim,status,travado,travado_em,observacoes,created_at,revisao) SELECT id,titulo,data_inicio,data_fim,'rascunho',false,NULL,observacoes,created_at,0 FROM stage_rodizios;",
        "INSERT INTO public.rodizio_itens(id,rodizio_id,data,porta,periodo,auxiliar_id,observacoes,created_at) SELECT id,rodizio_id,data,porta,periodo,auxiliar_id,observacoes,created_at FROM stage_rodizio_itens;",
        "UPDATE public.rodizios r SET status=s.status,travado=s.travado,travado_em=s.travado_em FROM stage_rodizios s WHERE r.id=s.id;",
    ])
    for table,(count,digest) in TABLES.items():
        sql.append("DO $$ BEGIN IF (%s) IS DISTINCT FROM jsonb_build_object('count',%d,'sha256','%s') THEN RAISE EXCEPTION 'fingerprint mismatch: %s'; END IF; END $$;" % (fingerprint(table,True),count,digest,table))
    sql.append("""DO $$ BEGIN
    IF (SELECT count(*) FROM public.rodizios WHERE travado) <> 8
       OR (SELECT count(*) FROM public.rodizios WHERE revisao<>0) <> 0
       OR (SELECT count(*) FROM public.rodizio_itens i JOIN public.rodizios r ON r.id=i.rodizio_id
           WHERE r.travado AND i.data NOT BETWEEN r.data_inicio AND r.data_fim) <> 8
       OR (SELECT count(*) FROM public.rodizio_itens i JOIN public.rodizios r ON r.id=i.rodizio_id
           WHERE r.data_inicio='2026-12-01' AND r.data_fim='2026-12-31' AND r.travado AND r.status='travado') <> 52
    THEN RAISE EXCEPTION 'historical invariant failed'; END IF;
    END $$;""")
    sql.append("SELECT 'FINGERPRINTS_OK';")
    sql.append("COMMIT;" if commit else "ROLLBACK;")
    return "\n".join(sql) + "\n"

def main():
    if len(sys.argv)!=2 or sys.argv[1] not in ("--dry-run","--commit"):
        raise RuntimeError("Use --dry-run or --commit; no default write mode.")
    if not PSQL.is_file():
        raise RuntimeError("PostgreSQL 17 psql not found.")
    commit = sys.argv[1]=="--commit"
    print("Source: local 127.0.0.1:5433 / portaria_restore_20261130")
    print("Target: "+HOST+" / "+DB)
    if not sys.stdin.isatty():
        raise RuntimeError("Execute em terminal interativo, sem redirecionamento.")
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        local = getpass.getpass("Local PostgreSQL password: ")
        remote = getpass.getpass("Neon target owner password: ")
    preflight = """BEGIN READ ONLY;
    SELECT CASE WHEN current_database() = 'portaria_importacao_20261130'
      AND current_user = 'rodizio_portas_owner'
      AND (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()) = 'isolated-import:br-plain-recipe-b61kv29s:20261130'
      THEN 'TARGET_OK' ELSE 'WRONG_TARGET' END;
    COMMIT;"""
    if query(preflight,remote,True)!="TARGET_OK":
        raise RuntimeError("Destino nao confirmado; nenhuma transferencia iniciada.")
    print("Destino confirmado; verificando origem local.")
    raw = query(source_sql(),local)
    del local
    payload = json.loads(raw)
    del raw
    for table,(count,digest) in TABLES.items():
        if payload[table+"_fingerprint"] != {"count":count,"sha256":digest} or len(payload[table])!=count:
            raise RuntimeError("Source differs from verified baseline: "+table)
        del payload[table+"_fingerprint"]
    result = query(destination_sql(payload,commit),remote,True)
    if result!="FINGERPRINTS_OK":
        raise RuntimeError("Unexpected response; independently reconcile destination.")
    verification = "BEGIN READ ONLY;\n"+SETTINGS+"SELECT jsonb_build_object("+",".join("'%s',(%s)"%(t,fingerprint(t,True)) for t in TABLES)+");\nCOMMIT;"
    actual = json.loads(query(verification,remote,True))
    expected = {t:{"count":n,"sha256":h} for t,(n,h) in TABLES.items()}
    empty = {t:{"count":0,"sha256":"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"} for t in TABLES}
    if actual != (expected if commit else empty):
        raise RuntimeError("Post-transaction reconciliation failed; do not retry.")
    print("COMMIT VERIFIED: 9/8/9/432; 4/4 SHA-256 equal." if commit else "DRY RUN VERIFIED: 4/4 SHA-256 equal inside transaction; target empty after rollback.")

if __name__=="__main__":
    try:
        main()
    except RuntimeError as exc:
        print("TRANSFER STOPPED: "+str(exc),file=sys.stderr)
        sys.exit(1)
    except (Exception,KeyboardInterrupt):
        print("TRANSFER STOPPED. No sensitive diagnostics printed. Check target independently before retry.",file=sys.stderr)
        sys.exit(1)
