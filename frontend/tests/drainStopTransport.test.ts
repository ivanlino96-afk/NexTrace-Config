import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { build } from 'esbuild';

test('Stop frees legacy progress connections without cancelling the other drains', { timeout: 10_000 }, async () => {
  const { outputFiles } = await build({
    stdin: {
      contents: await readFile(new URL('../src/data/datasources/api.ts', import.meta.url), 'utf8'),
      loader: 'ts',
      sourcefile: 'api.ts',
    },
    bundle: true,
    format: 'esm',
    write: false,
    plugins: [{
      name: 'mock-entra-token',
      setup(builder) {
        builder.onResolve({ filter: /^\.\.\/\.\.\/config\/msalInstance$/ },
          ({ path }) => ({ path, namespace: 'mock-auth' }));
        builder.onLoad({ filter: /.*/, namespace: 'mock-auth' },
          () => ({ contents: 'export async function acquireAccessToken() { return "test-token"; }' }));
      },
    }],
  });
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`;
  const { ApiService } = await import(moduleUrl) as typeof import('../src/data/datasources/api');

  const originalFetch = globalThis.fetch;
  const controllers = Array.from({ length: 8 }, () => new AbortController());
  const pollEvents = new EventTarget();
  const firstPolls = new Promise<void>(resolve => {
    pollEvents.addEventListener('ready', () => resolve(), { once: true });
  });
  const pending = new Set<AbortSignal>();
  let attempts = 0;
  let target: string | undefined;
  let stopCount = 0;

  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input), 'http://localhost');
    if (init?.method === 'POST') {
      assert.equal(url.pathname, '/api/v1/parse/drain-station/cancel');
      assert.equal(pending.size, 0);
      target = (JSON.parse(String(init.body)) as { run_id: string }).run_id;
      stopCount++;
      return Response.json({ ok: true });
    }

    const run = url.searchParams.get('run_id');
    if (target) return Response.json({ done: true, cancelled: run === target });

    const signal = init?.signal;
    assert.ok(signal);
    pending.add(signal);
    if (++attempts === controllers.length) pollEvents.dispatchEvent(new Event('ready'));
    return new Response(
      new ReadableStream({
        start(stream) {
          signal.addEventListener('abort', () => {
            pending.delete(signal);
            stream.error(signal.reason);
          }, { once: true });
        },
      }),
      { headers: { 'Content-Type': 'text/event-stream' } },
    );
  };

  const drains = controllers.map((controller, i) => ApiService.drainStation(
    i === 0 ? 1645 : 1650 + i,
    'NexTrace_CD6',
    `drain-${i}`,
    () => {},
    500,
    controller.signal,
    undefined,
    () => assert.fail('Yielding a progress poll must not trigger connection recovery.'),
  ));
  try {
    await firstPolls;
    const stop = ApiService.cancelDrainStation('drain-0');
    assert.equal(ApiService.cancelDrainStation('drain-0'), stop);
    assert.deepEqual(await stop, { ok: true });
    assert.equal(stopCount, 1);
    const result = await Promise.all(drains);
    assert.deepEqual(result.map(event => event.cancelled),
      [true, false, false, false, false, false, false, false]);
    assert.equal(controllers.some(controller => controller.signal.aborted), false);
  } finally {
    controllers.forEach(controller => controller.abort());
    await Promise.allSettled(drains);
    globalThis.fetch = originalFetch;
  }
});
