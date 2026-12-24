import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RecordPullDestination, RecordPullGroup } from '../src/domain/entities';
import { measureParserRate, processDatabaseFamilies, processJobFamilies, recordPullDatabasesByJob, type ParserRateReading } from '../src/domain/processMonitor';

function parserSample(seconds: number, completed: number) {
  return { sampled_at: new Date(seconds * 1_000).toISOString(), completed_count: completed };
}

test('measures completed records over a full minute using SQL sample timestamps', () => {
  let reading = measureParserRate(undefined, parserSample(0, 100_000));
  for (let seconds = 7; seconds < 60; seconds += 7) {
    reading = measureParserRate(reading, parserSample(seconds, 100_000 + seconds * 125));
    assert.equal(reading.rate, null);
  }
  reading = measureParserRate(reading, parserSample(63, 107_875));
  assert.equal(reading.rate, 7_500);
  reading = measureParserRate(reading, parserSample(70, 108_750));
  assert.equal(reading.rate, 7_500);
});

test('reports real zero activity and discards baselines across counter resets or polling gaps', () => {
  let reading: ParserRateReading | undefined;
  for (let seconds = 0; seconds <= 60; seconds += 5) {
    reading = measureParserRate(reading, parserSample(seconds, 1_000));
  }
  assert.equal(reading?.rate, 0);
  assert.equal(measureParserRate(reading, parserSample(65, 3)).rate, null);
  assert.equal(measureParserRate(reading, parserSample(90, 1_100)).rate, null);
  assert.equal(measureParserRate(reading, null).rate, null);
});

test('recognizes configured database variants without matching partial names', () => {
  assert.deepEqual(processDatabaseFamilies(['NexTrace_CD6Manual', 'NexTrace_CD6Power', 'CD6_Actuators']), ['CD6']);
  assert.deepEqual(processDatabaseFamilies(['PLT61_BMW', 'PLT68_31XX_GM', 'NXT_XRS']), ['XRS', 'GM', 'BMW']);
  assert.deepEqual(processDatabaseFamilies(['GMX', 'BMWTools', 'Maintenance']), []);
});

test('uses all configured Record Pull destinations before considering the SQL Agent job name', () => {
  const group = (ID: number, DestinationID: number): RecordPullGroup => ({
    ID, DestinationID, Description: '', DataFunctions: '', NumRecsPull: '1000', SourceID: 1,
    Enabled: true, FreqSec: 60, useModel: false, LastRecID: null, LastRunTime: null,
  });
  const destination = (ID: number, Database: string): RecordPullDestination => ({
    ID, Database, Server: 'Test', Schema: 'dbo', Table: 'TA_BUFFER_TABLE',
  });
  const sharedJob = { job_name: 'Record Pull GM', enabled: true };
  const routing = recordPullDatabasesByJob(
    [group(1, 1), group(2, 2), group(3, 1), group(4, 3), group(5, 1)],
    [destination(1, 'NexTrace_XRS'), destination(2, 'NexTrace_BMW'), destination(3, 'Other')],
    { 1: sharedJob, 2: sharedJob, 3: sharedJob, 4: { job_name: 'Other GM', enabled: true } },
  );
  assert.deepEqual(routing.get('RECORD PULL GM'), ['NexTrace_XRS', 'NexTrace_BMW']);
  assert.deepEqual(processJobFamilies('record pull gm', routing), ['XRS', 'BMW']);
  assert.deepEqual(processJobFamilies('Other GM', routing), []);
  assert.deepEqual(processJobFamilies('NexTrace CD6 - Parse Results', routing), ['CD6']);
  assert.deepEqual(processJobFamilies('Maintenance', routing), []);
});
