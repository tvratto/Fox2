const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const codec = require('./payload-codec');

// Produced by MeasurementSync::encode for 12:35:42 local, represented as UTC.
const diagnostic = 'AQFrJSieIvYkWwAsAFoBkAEs_4MAUgAT';
// Produced by the version 2 firmware encoder for DA trace 283.
const diagnosticWithPpm = 'AgFrMjzfH8QiZgAEADwBkAEs__UAawAaAAol';
const daLatest = { reading_ts: '2026-12-28T10:42:00.000Z' };
const latest = { reading_ts: '2026-12-18T12:36:00.000Z' };
const older = { reading_ts: '2026-12-18T11:00:00.000Z' };

test('diagnostic is 36 URL characters and only matches the latest reading', () => {
  assert.equal(('&sd=' + diagnostic).length, 36);
  assert.equal(codec.measurementDiagnosticReading(diagnostic, [latest, older]), latest);
  assert.equal(codec.measurementDiagnosticReading(diagnostic, [older]), null);
  assert.equal(codec.measurementDiagnosticReading(diagnostic, [latest, { reading_ts: '2026-12-18T12:37:00.000Z' }]), null);
  assert.equal(codec.measurementDiagnosticReading('bad', [latest]), null);
});

test('version 2 carries measured ppm separately and matches the original reading', () => {
  assert.equal(('&sd=' + diagnosticWithPpm).length, 40);
  assert.equal(codec.measurementDiagnosticReading(diagnosticWithPpm, [older, daLatest]), daLatest);
  assert.equal(codec.measurementDiagnosticReading(diagnosticWithPpm, [older]), null);
  const bytes = Buffer.from(diagnosticWithPpm, 'base64url');
  assert.equal(bytes.readUIntBE(24, 3) / 1000, 2.597);
  assert.equal(codec.measurementDiagnosticReading(diagnosticWithPpm.slice(0, 32), [daLatest]), null);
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
  context.params.set('sd', diagnosticWithPpm);
  context.params.set('v', '3.883');
  context.payloadDays = [{ localDate: '2026-12-28', readings: [{ minute: 642, value: 5 }] }];
  context.latestMeasurementIso = () => daLatest.reading_ts;
  assert.equal(await run(), true);
  const daReadings = calls.find(({ url }) => url.includes('/readings?'));
  assert.equal(JSON.parse(daReadings.options.body)[0].ppm, 5);
  const daDiagnostic = calls.find(({ url }) => url.endsWith('/rpc/save_measurement_diagnostic'));
  assert.deepEqual(JSON.parse(daDiagnostic.options.body), {
    p_device_id: deviceId, p_reading_ts: daLatest.reading_ts, p_firmware: '3.883', p_payload: diagnosticWithPpm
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

test('version 3 carries the signed BVAR baseline difference without changing ppm', () => {
  const cases = [
    ['AwFrMjzfH8UiZgAEADwBkAEs__UAawAaAAol___W', -42],
    ['AwFrMjzfH8UiZgAEADwBkAEs__UAawAaAAolAAAh', 33],
    ['AwFrMjzfH8UiZgAEADwBkAEs__UAawAaAAolgAAA', -8388608]
  ];
  for (const [payload, signedTenths] of cases) {
    assert.equal(('&sd=' + payload).length, 44);
    assert.equal(codec.measurementDiagnosticReading(payload, [older, daLatest]), daLatest);
    const bytes = Buffer.from(payload, 'base64url');
    assert.equal(bytes.readUIntBE(24, 3), 2597);
    assert.equal(bytes.readIntBE(27, 3), signedTenths);
    assert.equal(codec.measurementDiagnosticReading(payload.slice(0, 36), [daLatest]), null);
  }
});
