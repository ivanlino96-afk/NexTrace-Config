"""Replay the GM INSERT and its genealogy link in local SQL temporary tables."""

import argparse
import hashlib
import json
import re
from collections import defaultdict
from math import ceil
from pathlib import Path
from statistics import median

import pyodbc


CONFIG_PATH = Path(__file__).resolve().parents[1] / "db_config.json"
ORIGINAL_GATE = "IF @StationOP IN (1100, 1105) AND @Debug = 0"
PILOT_GATE = "IF @StationOP IN (1015, 1100, 1105) AND @Debug = 0"
VALIDATED_GATE = "IF @StationOP IN (1000, 1005, 1010, 1015, 1050, 1055, 1100, 1105) AND @Debug = 0"
LOWER_ASSEMBLY_OPS = frozenset({1020, 1040, 1045})
LOWER_ASSEMBLY_GATE = "IF @StationOP IN (1000, 1005, 1010, 1015, 1020, 1040, 1045, 1050, 1055, 1100, 1105) AND @Debug = 0"
ORIGINAL_HASH = "cbbd01044d0728ab4b302129d04bb3a62f723071a8051b9d18508e605730d848"
LOWER_ASSEMBLY_ORIGINAL_HASH = "53d2857b31f5e02ba2d135d61a86ffd1e3c6fc35af9550fcdb59f9eb18bf5e40"
FIXED_FIELDS = {
    "Timestamp": ("TIMESTAMP", "datetime2(3)"), "PLCID": ("PLCID", "varchar(255)"),
    "StationOP": ("StationOP", "int"), "StationID": ("StationID", "varchar(50)"),
    "DataFunction": ("DataFunction", "varchar(255)"), "Serial": ("Serial", "varchar(150)"),
    "Status": ("Status", "tinyint"), "PLC_Status": ("PLC_Status", "varchar(20)"),
    "Model": ("Model", "varchar(255)"), "PN": ("PN", "varchar(255)"),
    "StationName": ("StationName", "varchar(100)"), "FTQ_Failed_OP": ("FTQ_Failed_OP", "varchar(255)"),
    "FTQ_ErrorCode": ("FTQ_ErrorCode", "varchar(255)"), "FTQ_FirstTime": ("FTQ_FirstTime", "tinyint"),
    "FTQ_PreviousRun": ("FTQ_PreviousRun", "varchar(255)"), "MasterPart": ("isMasterPart", "bit"),
    "FTQ_Result": ("FTQ_Result", "varchar(255)"), "FTQ_Desc": ("FTQ_Desc", "varchar(255)"),
    "FTQ_ErrorGroup": ("FTQ_ErrorGroup", "varchar(255)"), "FTQ_UTT": ("FTQ_UTT", "varchar(255)"),
    "FTC": ("FTC", "tinyint"), "OrigSerial": ("OriginalSerialNumber", "varchar(150)"),
}


def ident(value):
    return "[" + value.replace("]", "]]") + "]"


def odbc_value(value):
    return "{" + str(value).replace("}", "}}") + "}"


def connect_source():
    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8-sig"))
    server = cfg["host"] + ("," + str(cfg["port"]) if cfg.get("port") else "")
    values = {
        "DRIVER": cfg["driver"], "SERVER": server, "DATABASE": "NexTrace_GM",
        "UID": cfg["user"], "PWD": cfg["pass"], "APP": "NHC_GM_Parity_Read",
    }
    return pyodbc.connect(
        ";".join(f"{key}={odbc_value(value)}" for key, value in values.items()),
        autocommit=True, timeout=6,
    )


def statement_blocks(body):
    first = body.index("-- Prepare INSERT statement _TRACEABILITY")
    begin_fields = body.index("-- Build _TRACEABILITY insert query", first)
    predicate = re.search(r"WHERE\s+\[Num\]\s*<=\s*399\b", body[begin_fields:])
    if predicate is None:
        raise ValueError("Review the legacy field-selection predicate.")
    fields_end = begin_fields + predicate.end()
    finish = body.index("SET @strsql =   @strsql + ',[FTQ_Result]", fields_end)
    finish_end = body.index("BEGIN TRY", body.index("CRITICAL ERROR (Empty @strsql)", finish))
    preparation = (
        body[first:body.index("SET @strsql_EXT", first)]
        + body[begin_fields:fields_end] + ";\n" + body[finish:finish_end]
    )
    branch_start = body.index(ORIGINAL_GATE, finish_end)
    branch = body[branch_start:body.index("END TRY", branch_start)].strip()
    genealogy_start = body.index("INSERT INTO dbo._GEN_TRACEABILITY")
    genealogy = body[genealogy_start:body.index(";", genealogy_start) + 1]
    if not branch.endswith("END") or "FROM dbo._GEN_ASSEMBLY" not in genealogy:
        raise ValueError("Review changed statement boundaries.")
    return preparation, branch, genealogy


def read_samples(cursor, target_ops=None):
    mappings = defaultdict(set)
    groups = {}
    for op, station, group, raw in cursor.execute("""
        SELECT o.StationOP, o.StationID, o.id_GROUP, m.NAME_IN_TABLE
        FROM dbo.TA_LINE_OPERATION o WITH (NOLOCK)
        JOIN dbo.TA_LINE_OPERATION_MAPPING m WITH (NOLOCK) ON m.LINE_OPERATION = o.ID
        WHERE ISNULL(o.Deleted, 0) = 0 AND o.StationOP IS NOT NULL
    """):
        if target_ops is not None and op not in target_ops:
            continue
        if not raw or not re.fullmatch(r"\d{3}", raw.strip()):
            raise ValueError("Review a nonstandard destination in the active mapping.")
        mappings[op, station].add(raw.strip())
        groups[op, station] = group

    all_fields = sorted({f"Data{field}" for fields in mappings.values() for field in fields})
    selected = ", ".join(ident(field) for field in [*FIXED_FIELDS, *all_fields])
    samples = []
    for (op, station), fields in sorted(mappings.items()):
        records = cursor.execute(f"""
            WITH Periods AS (
                SELECT DATEFROMPARTS(y, 1, 1) AS date_from, DATEFROMPARTS(y + 1, 1, 1) AS date_to
                FROM (VALUES (2017),(2018),(2019),(2020),(2021),(2022),(2023),(2024),(2025),(2026)) v(y)
            )
            SELECT t.*
            FROM Periods p
            CROSS APPLY (
                SELECT TOP (12) ID, {selected}
                FROM dbo._TRACEABILITY WITH (NOLOCK, INDEX(IX__TRACEABILITY_FTC_Query), FORCESEEK)
                WHERE StationOP = ? AND StationID = ?
                    AND [Timestamp] >= p.date_from AND [Timestamp] < p.date_to
                ORDER BY [Timestamp] DESC
            ) t
            OPTION (MAXDOP 1)
        """, op, station).fetchall()
        columns = [column[0] for column in cursor.description]
        for record in records:
            data = dict(zip(columns, record))
            required = ("Timestamp", "StationID", "Serial", "Status", "FTQ_FirstTime", "FTQ_PreviousRun",
                        "MasterPart", "FTQ_Result", "FTQ_Desc", "FTQ_ErrorGroup", "FTQ_UTT", "FTC")
            if any(data[field] is None for field in required):
                continue
            values = [{"n": field, "v": data[f"Data{field}"]} for field in sorted(fields)
                      if data[f"Data{field}"] is not None]
            fixed = {field: int(data[field]) if isinstance(data[field], bool) else data[field]
                     for field in FIXED_FIELDS}
            if any(isinstance(value, str) and "'" in value
                   for value in [*fixed.values(), *(item["v"] for item in values)]):
                continue
            samples.append((data["ID"], fixed, values, groups[op, station]))

    if not samples:
        raise ValueError("No compatible historical samples were found.")
    trace_ids = list(dict.fromkeys(trace_id for trace_id, _, _, _ in samples))
    placeholders = ",".join("?" for _ in trace_ids)
    links = defaultdict(list)
    for trace_id, data_id, genealogy_id in cursor.execute(f"""
        SELECT Traceability_ID, Data_ID, Genealogy_ID
        FROM dbo._GEN_TRACEABILITY WITH (NOLOCK, INDEX(IX__GEN_TRACEABILITY_Traceability_ID), FORCESEEK)
        WHERE Traceability_ID IN ({placeholders})
        OPTION (MAXDOP 1)
    """, *trace_ids):
        links[trace_id].append((data_id, genealogy_id))
    linked_samples = [(fixed, values, links[trace_id], group) for trace_id, fixed, values, group in samples]
    return linked_samples, all_fields, {op for op, _ in mappings}


def create_tables(source, local, all_fields):
    fields = list(dict.fromkeys([*FIXED_FIELDS, *all_fields, "Data399"]))
    metadata = {row[0]: tuple(row[1:]) for row in source.execute("""
        SELECT c.name, t.name, c.max_length, c.precision, c.scale, c.collation_name, c.is_nullable
        FROM sys.columns c WITH (NOLOCK)
        JOIN sys.types t WITH (NOLOCK) ON t.user_type_id = c.user_type_id
        WHERE c.object_id = OBJECT_ID(N'dbo._TRACEABILITY')
    """)}
    definitions = []
    for field in fields:
        typ, length, precision, scale, collation, nullable = metadata[field]
        if typ in ("varchar", "char", "nvarchar", "nchar", "varbinary"):
            size = "max" if length == -1 else length // (2 if typ.startswith("n") else 1)
            typ += f"({size})"
        elif typ in ("decimal", "numeric"):
            typ += f"({precision},{scale})"
        elif typ in ("datetime2", "datetimeoffset", "time"):
            typ += f"({scale})"
        if collation and not re.fullmatch(r"[A-Za-z0-9_]+", collation):
            raise ValueError("Review the source column collation.")
        collate = f" COLLATE {collation}" if collation else ""
        definitions.append(f"{ident(field)} {typ}{collate} " + ("NULL" if nullable else "NOT NULL"))
    columns = ", ".join(definitions)
    for suffix in ("Legacy", "Candidate"):
        local.execute(f"CREATE TABLE #Trace{suffix} (ID int IDENTITY PRIMARY KEY, {columns})")
        local.execute(f"""
            CREATE TABLE #Genealogy{suffix} (
                Data_ID int, Genealogy_ID int, Traceability_ID int, Group_ID int, StationOP int,
                StationID varchar(50), Serial varchar(150), Status tinyint, [Timestamp] datetime2(3)
            )
        """)
    local.execute("CREATE TABLE #AssemblySeed (Data_ID int, id int, Active bit NOT NULL DEFAULT 1)")


def local_batch(blocks, suffix, gate=None):
    preparation, branch, genealogy = blocks
    target = f"#Trace{suffix}"
    declarations = ", ".join(f"@{var} {typ}" for var, typ in FIXED_FIELDS.values())
    assignments = ", ".join(f"@{var} = {ident(field)}" for field, (var, _) in FIXED_FIELDS.items())
    schema = ", ".join(f"{ident(field)} {typ}" for field, (_, typ) in FIXED_FIELDS.items())
    preparation = preparation.replace("[dbo].[_TRACEABILITY]", target)
    if gate is None:
        insertion = "INSERT INTO @tab EXEC(@strsql); SELECT @inserted_Id = ID FROM @tab;"
    else:
        insertion = branch.replace(ORIGINAL_GATE, gate, 1).replace("dbo._TRACEABILITY", target)
        insertion = insertion.replace("DECLARE @NHCInsertColumns", "SET @UsedParameters = 1; DECLARE @NHCInsertColumns", 1)
    genealogy = genealogy.replace("dbo._GEN_TRACEABILITY", f"#Genealogy{suffix}").replace(
        "dbo._GEN_ASSEMBLY", "#AssemblySeed"
    )
    return f"""
        SET NOCOUNT ON;
        DECLARE @record nvarchar(max) = ?, @fields nvarchar(max) = ?, @Debug bit = ?, @GroupID int = ?;
        DECLARE @strsql varchar(max), @strsql2 varchar(max), @err_sev int = 16,
                @inserted_Id int, @Data_ID int, @UsedParameters bit = 0;
        DECLARE @ValuesTab table (Num varchar(10), Value varchar(max));
        DECLARE @tab table (ID int);
        DECLARE {declarations};
        SELECT {assignments} FROM OPENJSON(@record) WITH ({schema});
        INSERT INTO @ValuesTab SELECT n, v FROM OPENJSON(@fields) WITH (n varchar(10), v varchar(max));
        {preparation}
        DECLARE @InsertStarted datetime2(7) = SYSUTCDATETIME();
        {insertion}
        DECLARE @InsertMicroseconds bigint = DATEDIFF_BIG(microsecond, @InsertStarted, SYSUTCDATETIME());
        DECLARE links CURSOR LOCAL FAST_FORWARD FOR SELECT DISTINCT Data_ID FROM #AssemblySeed;
        OPEN links;
        FETCH NEXT FROM links INTO @Data_ID;
        WHILE @@FETCH_STATUS = 0
        BEGIN
            {genealogy}
            FETCH NEXT FROM links INTO @Data_ID;
        END;
        CLOSE links;
        DEALLOCATE links;
        SELECT @inserted_Id, @UsedParameters, @InsertMicroseconds;
    """


def check_sample(local, batches, sample, debug=False, expected_route=True, expected_error=None):
    fixed, values, links, group = sample
    local.execute("DELETE FROM #AssemblySeed")
    if links:
        local.executemany("INSERT INTO #AssemblySeed (Data_ID, id) VALUES (?, ?)", links)
    args = (json.dumps(fixed, default=str), json.dumps(values, default=str), debug, group)
    results = {}
    timings = {}
    for suffix, batch in batches:
        try:
            inserted_id, used_parameters, insert_us = local.execute(batch, *args).fetchone()
        except pyodbc.Error as error:
            if expected_error is None or f"({expected_error})" not in str(error):
                raise
            results[suffix] = None
            continue
        if expected_error is not None or (suffix == "Candidate" and bool(used_parameters) != expected_route):
            raise AssertionError(f"Unexpected route for OP {fixed['StationOP']}.")
        trace = local.execute(f"SELECT * FROM #Trace{suffix} WHERE ID = ?", inserted_id).fetchone()
        genealogy = local.execute(f"""
            SELECT * FROM #Genealogy{suffix}
            WHERE Traceability_ID = ? ORDER BY Data_ID, Genealogy_ID
        """, inserted_id).fetchall()
        if trace is None or len(genealogy) != len(links):
            raise AssertionError("The returned ID did not preserve the genealogy link.")
        results[suffix] = (tuple(trace), [tuple(row) for row in genealogy])
        timings[suffix] = insert_us
    if results["Legacy"] != results["Candidate"]:
        raise AssertionError(f"Different values or genealogy for OP {fixed['StationOP']}.")
    return timings


def replay_lower_assembly(local, blocks, samples):
    baseline = ("Legacy", local_batch(blocks, "Legacy", VALIDATED_GATE))
    candidate = ("Candidate", local_batch(blocks, "Candidate", LOWER_ASSEMBLY_GATE))
    batches = (baseline, candidate)
    for op in sorted(LOWER_ASSEMBLY_OPS):
        op_samples = [sample for sample in samples if sample[0]["StationOP"] == op]
        if not op_samples or not any(sample[2] for sample in op_samples):
            raise AssertionError(f"Missing historical samples or genealogy for OP {op}.")

        timings = defaultdict(list)
        eligible_count = 0
        for index, sample in enumerate(op_samples):
            eligible = all(sample[0][key] in (0, 1) for key in ("Status", "FTQ_FirstTime", "FTC"))
            observed = check_sample(local, batches if index % 2 == 0 else batches[::-1], sample,
                                    expected_route=eligible)
            if eligible:
                eligible_count += 1
                for route, duration in observed.items():
                    timings[route].append(duration)
        if not eligible_count:
            raise AssertionError(f"The candidate did not use the parameterized route for OP {op}.")

        edge_sample = next((sample for sample in op_samples if sample[2] and sample[1]
                            and all(sample[0][key] in (0, 1) for key in ("Status", "FTQ_FirstTime", "FTC"))), None)
        if edge_sample is None:
            raise AssertionError(f"Missing eligible sample with genealogy and mapped values for OP {op}.")
        fixed, values, links, group = edge_sample
        for value, expected_route in ((None, True), ("", True), ("O''Brien", False)):
            check_sample(local, batches, (fixed, values + [{"n": "399", "v": value}], links, group),
                         expected_route=expected_route)
        check_sample(local, batches, (fixed, values + [values[0]], links, group),
                     expected_route=False, expected_error=264)
        check_sample(local, batches, (fixed, values, links, group), debug=True, expected_route=False)
        check_sample(local, batches, (fixed, [], links, group))
        print(json.dumps({"op": op, "historical_records": len(op_samples), "parameterized": eligible_count,
                          "genealogy_links": sum(len(sample[2]) for sample in op_samples),
                          "column_shapes": len({tuple(item["n"] for item in sample[1]) for sample in op_samples}),
                          "insert_median_us": {route: median(times) for route, times in timings.items()},
                          "insert_p95_us": {route: sorted(times)[ceil(len(times) * .95) - 1]
                                            for route, times in timings.items()},
                          "edge_cases": 6}), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lower-assembly", action="store_true", help="Replay OPs 1020, 1040 and 1045.")
    args = parser.parse_args()
    with connect_source() as source, pyodbc.connect(
        "DRIVER={ODBC Driver 18 for SQL Server};SERVER=lpc:localhost;DATABASE=tempdb;"
        "Trusted_Connection=yes;Encrypt=Optional;TrustServerCertificate=yes",
        autocommit=True, timeout=6,
    ) as sandbox:
        source.timeout = 8
        sandbox.timeout = 12
        prod, local = source.cursor(), sandbox.cursor()
        identity = "SELECT DB_NAME(), CONVERT(varchar(128), SERVERPROPERTY('MachineName'))"
        source_db, source_host = prod.execute(identity).fetchone()
        local_db, local_host = local.execute(identity).fetchone()
        if (source_db, local_db) != ("NexTrace_GM", "tempdb") or source_host.casefold() == local_host.casefold():
            raise ValueError("Validation requires a different, local SQL Server.")
        installed = prod.execute("""
            SELECT OBJECT_DEFINITION(OBJECT_ID(N'dbo._TA_PARSE_RESULT_NHC'))
        """).fetchval()
        original = installed.replace("ALTER PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]",
                                     "CREATE PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]")
        original = original.replace(LOWER_ASSEMBLY_GATE, ORIGINAL_GATE).replace(
            VALIDATED_GATE, ORIGINAL_GATE).replace(PILOT_GATE, ORIGINAL_GATE)
        expected_hash = LOWER_ASSEMBLY_ORIGINAL_HASH if args.lower_assembly else ORIGINAL_HASH
        if hashlib.sha256(original.encode("utf-16-le")).hexdigest() != expected_hash:
            raise ValueError("The deployed definition has not been reviewed for this replay.")
        blocks = statement_blocks(original)
        samples, all_fields, mapped_ops = read_samples(prod, LOWER_ASSEMBLY_OPS if args.lower_assembly else None)
        print(f"Read {len(samples)} historical rows from {len(mapped_ops)} mapped operations.", flush=True)
        create_tables(prod, local, all_fields)
        print("Local traceability and genealogy copies ready.", flush=True)
        if args.lower_assembly:
            replay_lower_assembly(local, blocks, samples)
            return
        legacy = ("Legacy", local_batch(blocks, "Legacy"))
        batches = [legacy, ("Candidate", local_batch(blocks, "Candidate", VALIDATED_GATE))]
        pilot = [legacy, ("Candidate", local_batch(blocks, "Candidate", PILOT_GATE))]
        counts, linked = defaultdict(int), defaultdict(int)
        shapes, years = defaultdict(set), defaultdict(set)
        timings = defaultdict(lambda: defaultdict(list))
        for index, sample in enumerate(samples):
            fixed, _, links, _ = sample
            op = fixed["StationOP"]
            eligible = all(fixed[key] in (0, 1) for key in ("Status", "FTQ_FirstTime", "FTC"))
            batch_pair = pilot if op == 1015 else batches
            observed = check_sample(local, batch_pair if index % 2 == 0 else batch_pair[::-1], sample,
                                    expected_route=eligible)
            if eligible:
                counts[op] += 1
                linked[op] += len(links)
                years[op].add(fixed["Timestamp"].year)
                shapes[op].add(tuple(item["n"] for item in sample[1]))
                for variant, insert_us in observed.items():
                    timings[op][variant].append(insert_us)
        uncovered = mapped_ops - counts.keys()
        print(json.dumps({"validated_records_by_op": counts, "genealogy_links_by_op": linked,
                          "historical_years_by_op": {op: sorted(values) for op, values in years.items()},
                          "column_shapes_by_op": {op: len(values) for op, values in shapes.items()},
                          "median_insert_us_by_op": {op: {route: median(values) for route, values in routes.items()}
                                                     for op, routes in timings.items()},
                          "mapped_operations_without_parity": sorted(uncovered)}, sort_keys=True), flush=True)
        if uncovered or not linked[1015]:
            raise AssertionError("Incomplete operation or pilot genealogy coverage.")

        fixed, values, links, group = next(sample for sample in samples
                                           if sample[0]["StationOP"] == 1015 and sample[2])
        fixed = {**fixed, "OrigSerial": "ReplayOriginalSerial"}
        synthetic = [item for item in values if item["n"] != "399"]
        check_sample(local, pilot, (fixed, synthetic + [{"n": "399", "v": None}], links, group))
        check_sample(local, pilot, (fixed, synthetic + [{"n": "399", "v": ""}], links, group))
        check_sample(local, pilot, (fixed, synthetic + [{"n": "399", "v": "O''Brien"}], links, group),
                     expected_route=False)
        check_sample(local, pilot, (fixed, synthetic + [synthetic[0]], links, group),
                     expected_route=False, expected_error=264)
        check_sample(local, pilot, (fixed, synthetic, links, group), debug=True, expected_route=False)
        check_sample(local, batches, ({**fixed, "StationOP": 1020}, synthetic, links, group),
                     expected_route=False)
        print("NULL, empty string, apostrophe, duplicate destination and debug replay passed.", flush=True)


if __name__ == "__main__":
    try:
        main()
    except pyodbc.Error as exc:
        # SQL diagnostics can include a value from the production sample.
        code = re.findall(r"\((\d+)\)", str(exc))
        token = re.search(r"Incorrect syntax near '([\w@;.)#]{1,24})'", str(exc))
        detail = f", token={token.group(1)}" if token else ""
        raise SystemExit(f"SQL replay failed: {exc.args[0]}, SQL codes={code}{detail}") from None
