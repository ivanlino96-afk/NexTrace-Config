"""
Autorizado por el usuario (2026-11-21): conexion directa a la BD configurada
en db_config.json, SOLO LECTURA (sys.indexes), para verificar si existen
indices que soporten las queries de _TA_PARSE_RESULT (FTC check, PSM module,
Simple Alerts) antes de proponer cambios. Lee credenciales del config, no las
hardcodea. Script de un solo uso, no parte de la app.
"""
import json
import os
import pyodbc

CONFIG_PATH = os.path.join(os.path.dirname(__file__), "..", "db_config.json")

with open(CONFIG_PATH, "r", encoding="utf-8") as f:
    cfg = json.load(f)

conn_str = (
    f"DRIVER={{{cfg['driver']}}};"
    f"SERVER={cfg['host']};"
    f"DATABASE={cfg['database']};"
    f"UID={cfg['user']};"
    f"PWD={cfg['pass']};"
)

conn = pyodbc.connect(conn_str, autocommit=True, timeout=30)
cur = conn.cursor()

TABLES = ["_TRACEABILITY", "_TRACEABILITY_EXT", "_ASSEMBLY_TABLE", "_GEN_DATA", "_GEN_ASSEMBLY", "_GEN_TRACEABILITY", "TA_BUFFER_TABLE"]

for tbl in TABLES:
    print(f"=== Indexes on dbo.{tbl} ===")
    cur.execute("""
        SELECT i.name AS index_name, i.is_unique, i.type_desc,
               STRING_AGG(CASE WHEN ic.is_included_column = 0 THEN c.name END, ', ')
                   WITHIN GROUP (ORDER BY ic.key_ordinal) AS key_columns,
               STRING_AGG(CASE WHEN ic.is_included_column = 1 THEN c.name END, ', ') AS included_columns
        FROM sys.indexes i
        JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id
        JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
        WHERE i.object_id = OBJECT_ID(?)
        GROUP BY i.name, i.is_unique, i.type_desc
        ORDER BY i.name
    """, f"dbo.{tbl}")
    rows = cur.fetchall()
    if not rows:
        print("  (tabla no encontrada o sin indices)")
    for r in rows:
        print(" ", tuple(r))
    print()

print("=== Row counts (sys.dm_db_partition_stats) ===")
cur.execute("""
    SELECT OBJECT_NAME(object_id) AS tbl, SUM(row_count) AS rows
    FROM sys.dm_db_partition_stats
    WHERE index_id IN (0,1) AND OBJECT_NAME(object_id) IN (
        '_TRACEABILITY','_TRACEABILITY_EXT','_ASSEMBLY_TABLE','_GEN_DATA','_GEN_ASSEMBLY','_GEN_TRACEABILITY','TA_BUFFER_TABLE'
    )
    GROUP BY object_id
""")
for r in cur.fetchall():
    print(" ", tuple(r))

conn.close()
