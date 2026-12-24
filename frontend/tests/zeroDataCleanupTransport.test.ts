import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { build } from 'esbuild';
import type { LookupFilter } from '../src/domain/entities';
import { PrepareBackendRestartUseCase } from '../src/domain/usecases';

test('Buffer repairs use paged Lookup when the dedicated scan routes are missing', async () => {
  const repository = new URL('../src/data/repositories/index.ts', import.meta.url);
  const { outputFiles } = await build({
    stdin: {
      contents: await readFile(repository, 'utf8'), loader: 'ts', sourcefile: 'index.ts',
    },
    bundle: true,
    format: 'esm',
    write: false,
    plugins: [{
      name: 'mock-entra-token',
      setup(builder) {
        builder.onResolve({ filter: /^(\.\.\/datasources\/api|\.\.\/\.\.\/domain\/(?:zeroDataCleanup|plcHeaderEdit|processMonitor))$/ }, ({ path }) => ({
          path: new URL(`${path}.ts`, repository).href, namespace: 'cleanup-source',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'cleanup-source' }, async ({ path }) => ({
          contents: await readFile(new URL(path), 'utf8'), loader: 'ts',
        }));
        builder.onResolve({ filter: /config\/msalInstance$/ }, ({ path }) => ({ path, namespace: 'mock-auth' }));
        builder.onLoad({ filter: /.*/, namespace: 'mock-auth' }, () => ({
          contents: 'export async function acquireAccessToken() { return "test-token"; }',
        }));
      },
    }],
  });
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`;
  const { DbConfigRepositoryImpl, TraceAuditRepositoryImpl } = await import(moduleUrl) as typeof import('../src/data/repositories');
  const repo = new TraceAuditRepositoryImpl();
  const signal = new AbortController().signal;
  const scope = { dbName: 'Line', stationOp: 1200 };
  const originalFetch = globalThis.fetch;
  const lookups: LookupFilter[][] = [];
  let status = 404;
  let scanLayouts = false;
  let scanSample = false;
  const marker = 'Blank NAME found in PLC element(6)';

  globalThis.fetch = async (input, init) => {
    const path = new URL(String(input), 'http://localhost').pathname;
    if (path.endsWith('/zero-data-cleanup/1200')) return Response.json({ detail: status === 404 ? 'Not Found' : 'Forbidden' }, { status });
    if (path.endsWith('/plc-buffer-layouts/1200')) return Response.json({ detail: 'Not Found' }, { status: 404 });
    if (path.endsWith('/mapping/21')) return Response.json([{ NAME_IN_HEADER: 'SUB STRAP PART NUMBER' }]);
    if (path.endsWith('/parse/active-drains')) {
      assert.equal(init?.signal, signal);
      return Response.json({ drains: [
        { run_id: 'active', station_op: 1200, db_name: 'Line' },
        { run_id: 'queued', station_op: 1205, db_name: 'Line', queued: true },
        { run_id: 'interrupted', station_op: 1210, db_name: 'Line', interrupted: true },
        { run_id: 'paused', station_op: 1215, db_name: 'Line', paused: true },
      ] });
    }
    assert.equal(path, '/api/v1/lookup/query');
    assert.equal(init?.method, 'POST');
    assert.equal(init.signal, signal);
    const { db, table, filters, order_dir, top } = JSON.parse(String(init.body));
    assert.equal(db, 'Line');
    if (scanLayouts && table === 'TA_LINE_OPERATION') return Response.json({ rows: [{ id_GROUP: '21' }] });
    assert.equal(table, 'TA_BUFFER_TABLE');
    if (scanSample) {
      const reference = {
        ID: '10', DATA: `LOT,A,${marker},001`, Model: 'A', DataFunction: '10',
        PROCESSING_ERROR: '12', ERROR_MESSAGE: `UNKNOWN COLUMN(s) ${marker}.`,
      };
      assert.ok(filters.some((filter: LookupFilter) => filter.column === 'StationID' && filter.value === 'SD803118X01'));
      if (top === 1) {
        assert.ok(filters.some((filter: LookupFilter) => filter.column === 'ID' && filter.value === '10'));
        return Response.json({ rows: [reference] });
      }
      return Response.json({ rows: [
        { ...reference, ID: '12' }, { ...reference, ID: '11', Model: 'B' },
        reference, { ...reference, ID: '9', DATA: `LOT,B,${marker},002` },
        { ...reference, ID: '8' }, { ...reference, ID: '7', ERROR_MESSAGE: 'Other error' },
      ] });
    }
    assert.equal(order_dir, 'DESC');
    assert.equal(top, 5000);
    lookups.push(filters);
    if (scanLayouts) {
      assert.ok(filters.some((filter: LookupFilter) => filter.column === 'StationID'));
      assert.ok(!filters.some((filter: LookupFilter) => filter.column === 'PROCESSING_ERROR'));
      return Response.json({ rows: [
        { ID: '10', DATA: `LOT,A,${marker},001`, Model: 'A', DataFunction: '10', PROCESSING_ERROR: '0' },
        { ID: '9', DATA: `LOT,B,${marker},002`, Model: 'A', DataFunction: '10', PROCESSING_ERROR: '12',
          ERROR_MESSAGE: `UNKNOWN COLUMN(s) ${marker}.` },
        { ID: '8', DATA: 'LOT,C,SUB STRAP PART NUMBER,003', Model: 'A', DataFunction: '10', PROCESSING_ERROR: '85' },
      ] });
    }
    if (lookups.length === 1) {
      const rows = Array.from({ length: 5000 }, (_, index) => ({
        ID: String(10000 - index), DATA: 'TORQUE,0,,0', PROCESSING_ERROR: '12',
      }));
      rows[0] = { ID: '10000', DATA: ' ,0,,0', PROCESSING_ERROR: '0' };
      return Response.json({ rows });
    }
    if (lookups.length === 2) {
      return Response.json({ rows: [
        { ID: '5000', DATA: ', , ,', PROCESSING_ERROR: '85' },
        { ID: '4999', DATA: ',1e-400,,0', PROCESSING_ERROR: '12' },
        { ID: '4998', DATA: ',0,,0,', PROCESSING_ERROR: '12' },
      ] });
    }
    return Response.json({ rows: [{ ID: '5000', DATA: ',+0.0,,.0E2', PROCESSING_ERROR: '12' }] });
  };
  try {
    const bulk = await repo.previewZeroDataCleanup(scope, signal);
    assert.equal(bulk.records, 2);
    assert.match(bulk.sql!, /b\.ID <= 10000/);
    assert.match(bulk.sql!, /CONVERT\(nvarchar\(max\), b\.DATA\) COLLATE Latin1_General_100_BIN2 = p\.\[value\]/);
    assert.match(bulk.sql!, /THEN 0 ELSE b\.PROCESSING_ERROR END/);
    assert.ok(!lookups[0].some(filter => filter.column === 'PROCESSING_ERROR'));
    assert.deepEqual(lookups[1].at(-1), { column: 'ID', operator: '<', value: '5001', value2: '' });

    const scoped = await repo.previewZeroDataCleanup({
      ...scope, selection: { stationId: 'SD803118X01', oldestId: 4500, latestId: 5600 },
    }, signal);
    assert.equal(scoped.records, 1);
    assert.match(scoped.sql!, /b\.StationID = N'SD803118X01' AND b\.ID >= 4500/);
    assert.ok(lookups[2].some(filter => filter.column === 'PROCESSING_ERROR' && filter.value === '12'));

    status = 403;
    await assert.rejects(repo.previewZeroDataCleanup(scope, signal), /Forbidden/);
    assert.equal(lookups.length, 3);

    scanLayouts = true;
    const layouts = await repo.scanPlcBufferLayouts(1200, 'Line', {
      token: marker, stationId: 'SD803118X01', records: 2, latestId: 10n,
    }, signal);
    assert.deepEqual(layouts.mapped_headers, ['SUB STRAP PART NUMBER']);
    assert.deepEqual(layouts.layouts[0], {
      headers: `LOT,${marker}`, model: 'A', data_function: '10', latest_id: '10', records: 2, pending: 1, requeue: 1,
    });
    scanSample = true;
    assert.deepEqual(await repo.getPlcHeaderSampleScope({
      ...scope, stationId: 'SD803118X01', sampleId: 10, pairPosition: 2,
      model: 'A', dataFunction: '10', reading: '001',
    }, signal), {
      headers: `LOT,${marker}`, oldest_id: '8', latest_id: '12',
      processing_error: 12, error_message: `UNKNOWN COLUMN(s) ${marker}.`,
    });

    const preparation = new PrepareBackendRestartUseCase(new DbConfigRepositoryImpl());
    assert.deepEqual((await preparation.execute(signal)).map(drain => drain.run_id), ['active', 'queued']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
