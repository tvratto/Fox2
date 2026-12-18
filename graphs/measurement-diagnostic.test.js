const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const codec = require('./payload-codec');

// Produced by MeasurementSync::encode for 12:35:42 local, represented as UTC.
const diagnostic = 'AQFrJSieIvYkWwAsAFoBkAEs_4MAUgAT';
const latest = { reading_ts: '2026-12-18T12:36:00.000Z' };
const older = { reading_ts: '2026-12-18T11:00:00.000Z' };

test('diagnostic is 36 URL characters and only matches the latest reading', () => {
  assert.equal(('&sd=' + diagnostic).length, 36);
  assert.equal(codec.measurementDiagnosticReading(diagnostic, [latest, older]), latest);
  assert.equal(codec.measurementDiagnosticReading(diagnostic, [older]), null);
  assert.equal(codec.measurementDiagnosticReading(diagnostic, [latest, { reading_ts: '2026-12-18T12:37:00.000Z' }]), null);
  assert.equal(codec.measurementDiagnosticReading('bad', [latest]), null);
});

test('normal sync saves the reading before attaching its diagnostic', async () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  const start = app.indexOf('  async function savePayload()');
  const end = app.indexOf('  function csvCell(', start);
  const calls = [];
  const deviceId = '020000000001';
  const context = {
    SUPABASE_URL: 'https://test.invalid',
    deviceId, readOnlyShare: false, Fox2PayloadCodec: codec,
    params: new URLSearchParams({ d: 'm:dummy', ws: '1', v: '3.849', sd: diagnostic }),
    payloadMeta: { supported: true, schemaLabel: 'legacy_v1' },
    payloadDays: [{ localDate: '2026-12-18', readings: [{ minute: 756, value: 2.6 }] }],
    timeMeta: null, headers: (extra) => extra || {},
    latestMeasurementIso: () => latest.reading_ts,
    fetch: async (url, options) => {
      calls.push({ url, options });
      return { ok: true, json: async () => [] };
    }
  };
  const run = () => vm.runInNewContext(app.slice(start, end) + '\nsavePayload()', context);
  assert.equal(await run(), true);
  const readingWrite = calls.findIndex(({ url }) => url.includes('/readings?'));
  const diagnosticWrite = calls.findIndex(({ url }) => url.endsWith('/rpc/save_measurement_diagnostic'));
  assert.ok(readingWrite >= 0 && diagnosticWrite > readingWrite);
  assert.deepEqual(JSON.parse(calls[diagnosticWrite].options.body), {
    p_device_id: deviceId, p_reading_ts: latest.reading_ts, p_firmware: '3.849', p_payload: diagnostic
  });
  calls.length = 0;
  context.params.delete('sd');
  assert.equal(await run(), true);
  assert.ok(calls.every(({ url }) => !url.includes('save_measurement_diagnostic')));
  calls.length = 0;
  context.params.set('sd', diagnostic);
  context.readOnlyShare = true;
  assert.equal(await run(), true);
  assert.equal(calls.length, 0);
});
