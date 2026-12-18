(function () {
  'use strict';

  const publicKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ5eXN2d2RzYnBtYnlwZmxxY2pzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg2MTEwNTYsImV4cCI6MjA5NDE4NzA1Nn0.uAKOkd9vNhtN7umEGrVLcQLNjWOnn33n-xKVT25mFzw';
  const endpoint = 'https://byysvwdsbpmbypflqcjs.supabase.co/rest/v1/rpc/save_calibration_tap';

  function describeMissingData(payload) {
    const raw = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(raw, char => char.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    if (view.getUint8(0) !== 2) return '';

    const missingTraces = [];
    const missingValues = [];
    let offset = 13;
    for (const point of ['A', 'B', 'C', 'D']) {
      const duration = view.getUint16(offset + 10);
      if (!duration) missingTraces.push(point);
      if ([12, 16, 20].some(field => view.getUint32(offset + field) === 0x7fc00000))
        missingValues.push(point);
      offset += 24 + (duration ? 2 * (5 + Math.ceil(duration / 1000)) : 0);
    }

    const notes = [];
    if (missingTraces.length) notes.push('Unavailable trace' + (missingTraces.length === 1 ? '' : 's') +
      ' for ' + missingTraces.join(', ') + '.');
    if (missingValues.length) notes.push('Missing values for ' + missingValues.join(', ') + '.');
    if (!view.getUint32(9)) notes.push('Calibration date unavailable.');
    return notes.join(' ');
  }

  window.saveFox2Calibration = function (payload) {
    const card = document.getElementById('card');
    const mark = document.getElementById('mark');
    const title = document.getElementById('title');
    const message = document.getElementById('message');
    const button = document.getElementById('continue');

    function setStatus(state, heading, text, allowRetry = false) {
      card.classList.toggle('error', state === 'error');
      mark.classList.toggle('syncing', state === 'saving');
      mark.textContent = state === 'error' ? '!' : '✓';
      title.textContent = heading;
      message.textContent = text;
      button.style.display = allowRetry ? 'block' : 'none';
    }

    async function save() {
      setStatus('saving', 'Saving calibration…', 'Keep this page open for a moment.');
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {apikey: publicKey, 'Content-Type': 'application/json'},
          body: JSON.stringify({calibration_link: payload}),
        });
        if (response.status === 400) {
          setStatus('error', 'Calibration link couldn’t be read', 'Tap Fox 2 again while the calibration coefficients are on screen.');
          return;
        }
        if (!response.ok) throw new Error('Upload failed');
        const saved = await response.json();
        const missing = describeMissingData(payload);
        const heading = saved ? (missing ? 'Partial calibration saved' : 'Calibration saved') : 'Calibration already saved';
        setStatus('saved', heading, missing || 'You can close this tab.');
      } catch {
        setStatus('error', 'Calibration couldn’t be saved', 'Check your connection and try again.', true);
      }
    }

    button.textContent = 'Try again';
    button.addEventListener('click', save);
    save();
  };
})();
