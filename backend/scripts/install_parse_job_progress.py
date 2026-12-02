"""Install Parse Results monitoring in the configured line database."""

import argparse
import hashlib
import json
import re
from pathlib import Path

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Connection, URL
from sqlalchemy.exc import SQLAlchemyError


SCRIPTS = Path(__file__).resolve().parent
BACKEND = SCRIPTS.parent
PROCEDURES = {
    "_TA_PARSE_RESULT": (
        "_sp_definition_legacy_child.sql",
        "55bb7b5ebd6671d27cf0600cfbb39586d20634b6c9a675d24339000a878aeada",
    ),
    "_TA_PARSE_RESULTS": (
        "_sp_definition_legacy.sql",
        "bacba8d37f1acb09b48eb1a54fff7fc860a7590cacbf56d7a0074930adf90f34",
    ),
}


def fingerprint(sql: str) -> str:
    normalized = re.sub(
        r"\b(?:CREATE\s+OR\s+ALTER|CREATE|ALTER)\s+PROCEDURE\b",
        "CREATE PROCEDURE", sql, count=1, flags=re.IGNORECASE,
    )
    return hashlib.sha256("".join(normalized.split()).encode()).hexdigest()


def install(conn: Connection, database: str, apply: bool) -> None:
    active_db = conn.exec_driver_sql("SELECT DB_NAME()").scalar_one()
    if active_db.casefold() != database.casefold() or active_db.lower() in {"master", "tempdb", "msdb", "model"}:
        raise ValueError("La conexión debe apuntar a la base de línea configurada.")

    pending = []
    for name, (filename, baseline) in PROCEDURES.items():
        source = (SCRIPTS / filename).read_text(encoding="utf-8-sig")
        definition = conn.execute(text("SELECT OBJECT_DEFINITION(OBJECT_ID(:name, 'P'))"), {
            "name": f"dbo.{name}",
        }).scalar_one()
        if not definition:
            raise ValueError(f"No se pudo leer dbo.{name} en {active_db}.")

        current = fingerprint(definition)
        if current == fingerprint(source):
            continue
        if current != baseline:
            raise ValueError(f"dbo.{name} tiene una versión distinta. Revisa su definición antes de actualizarla.")
        pending.append(source)

    print(f"Base {active_db}. Procedimientos por actualizar: {len(pending)}.")
    if not apply:
        return

    schema = (BACKEND / "sql" / "parse_job_progress.sql").read_text(encoding="utf-8-sig")
    for batch in re.split(r"^GO[ \t]*$", schema, flags=re.MULTILINE):
        if batch.strip():
            conn.exec_driver_sql(batch)
    for source in pending:
        conn.exec_driver_sql(source)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Aplica los cambios en una transacción.")
    args = parser.parse_args()
    config = json.loads((BACKEND / "db_config.json").read_text(encoding="utf-8-sig"))
    port = str(config.get("port") or "").strip()
    engine = create_engine(URL.create(
        "mssql+pyodbc", username=config["user"], password=config["pass"],
        host=config["host"], port=int(port) if port else None, database=config["database"],
        query={"driver": config["driver"]},
    ), connect_args={"timeout": 5})
    try:
        with engine.begin() as conn:
            conn.exec_driver_sql("SET XACT_ABORT ON; SET LOCK_TIMEOUT 2000;")
            install(conn, config["database"], args.apply)
        if args.apply:
            print("Avance de Parse Results instalado.")
    except ValueError as exc:
        raise SystemExit(str(exc)) from None
    except SQLAlchemyError as exc:
        original = getattr(exc, "orig", None)
        sqlstate = (getattr(original, "args", ()) or ("",))[0]
        raise SystemExit(f"La instalación se canceló. Estado ODBC {sqlstate}.") from None
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
