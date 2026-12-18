(function(root, factory) {
  const codec = factory();
  if (typeof module === 'object' && module.exports) module.exports = codec;
  else root.Fox2CalibrationCodec = codec;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';
  const names = ['A', 'B', 'C', 'D'];
  const beforeSeconds = 5;
  const missing = 65535;
  const urlPrefix = 'https://fox2.info/calibration/#';
  const maxEncodedLength = 556;

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return (~crc) >>> 0;
  }

  function validEpoch(epoch) {
    return epoch >= 1672531200;
  }

  function localTime(epoch) {
    // Firmware RTC stores device-local wall time; the epoch is its encoding.
    return new Date(epoch * 1000).toISOString().slice(0, 19);
  }

  function decode(input) {
    if (typeof input !== 'string' || input.length > maxEncodedLength ||
        !/^[A-Za-z0-9_-]+$/.test(input) || urlPrefix.length + input.length > 800)
      throw new Error('Invalid calibration link.');
    const raw = atob(input.replace(/-/g, '+').replace(/_/g, '/'));
    const canonical = btoa(raw).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    if (canonical !== input || raw.length < 17) throw new Error('Invalid calibration link.');
    const bytes = Uint8Array.from(raw, ch => ch.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    const end = bytes.length - 4;
    if (crc32(bytes.subarray(0, end)) !== view.getUint32(end))
      throw new Error('The calibration link is incomplete. Tap Fox 2 again.');

    let offset = 0;
    function take(method, size) {
      if (offset + size > end) throw new Error('The calibration link is incomplete.');
      const value = view[method](offset);
      offset += size;
      return value;
    }
    const u8 = () => take('getUint8', 1);
    const u16 = () => take('getUint16', 2);
    const u32 = () => take('getUint32', 4);
    const f32 = () => take('getFloat32', 4);
    if (u8() !== 1) throw new Error('This calibration link uses an unsupported format.');

    const deviceId = Array.from({length: 6}, () => u8().toString(16).padStart(2, '0')).join('').toUpperCase();
    const firmware = u16();
    const calibratedAt = u32();
    if (deviceId === '000000000000' || !firmware || !validEpoch(calibratedAt))
      throw new Error('The calibration link has an invalid device, firmware, or date.');

    const points = {};
    for (const name of names) {
      const traceId = u32();
      const measuredAt = u32();
      const pointFirmware = u16();
      const durationMs = u16();
      const valueMv = f32();
      const baselineMv = f32();
      const endpointMv = f32();
      if (!traceId || !validEpoch(measuredAt) || measuredAt > calibratedAt || !pointFirmware ||
          durationMs < 1000 || durationMs > 30000 ||
          ![valueMv, baselineMv, endpointMv].every(value => Number.isFinite(value) && value > 0))
        throw new Error('Calibration point ' + name + ' has an invalid value.');
      const curve = Array.from({length: beforeSeconds + Math.ceil(durationMs / 1000)}, () => {
        const voltage = u16();
        if (voltage === missing) return null;
        if (voltage > 4095) throw new Error('Calibration point ' + name + ' has an invalid curve.');
        return voltage;
      });
      if (curve.slice(beforeSeconds).every(voltage => voltage === null))
        throw new Error('Calibration point ' + name + ' has no exposure samples.');
      points[name] = {trace_id:traceId, measured_at_local:localTime(measuredAt),
        firmware_version:(pointFirmware / 1000).toFixed(3), exposure_duration_ms:durationMs,
        value_mv:valueMv, baseline_mv:baselineMv, endpoint_mv:endpointMv, curve_mv:curve};
    }
    if (offset !== end) throw new Error('The calibration link has unexpected extra data.');
    return {device_id:deviceId, firmware_version:(firmware / 1000).toFixed(3),
      calibrated_at_local:localTime(calibratedAt), curve_start_second:-beforeSeconds,
      interval_ms:1000, points, payload:input};
  }

  return {decode};
});
