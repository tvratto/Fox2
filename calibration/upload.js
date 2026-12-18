(function(){
  'use strict';
  const base = 'https://byysvwdsbpmbypflqcjs.supabase.co';
  const publicKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ5eXN2d2RzYnBtYnlwZmxxY2pzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg2MTEwNTYsImV4cCI6MjA5NDE4NzA1Nn0.uAKOkd9vNhtN7umEGrVLcQLNjWOnn33n-xKVT25mFzw';
  const sessionKey = 'fox2-calibration-staff';
  const status = document.getElementById('status');
  const form = document.getElementById('sign-in');
  const retry = document.getElementById('retry');
  const svgNamespace = 'http://www.w3.org/2000/svg';
  let record;
  let session;

  function remember(value) {
    session = value;
    try {
      if (value) localStorage.setItem(sessionKey, JSON.stringify(value));
      else localStorage.removeItem(sessionKey);
    } catch {}
  }

  function svgNode(id, attributes) {
    const element = document.createElementNS(svgNamespace, id);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  }

  function showRecord() {
    document.getElementById('device').textContent = record.device_id;
    document.getElementById('firmware').textContent = record.firmware_version;
    document.getElementById('date').textContent = record.calibrated_at_local.replace('T', ' ');
    document.getElementById('summary').hidden = false;
    const plots = document.getElementById('plots');
    for (const [name, point] of Object.entries(record.points)) {
      const figure = document.createElement('figure');
      const caption = document.createElement('figcaption');
      caption.textContent = 'Point ' + name + ' · ' + point.value_mv.toFixed(3) + ' mV';
      figure.append(caption);

      const chart = svgNode('svg', {viewBox:'0 0 240 96', role:'img', 'aria-label':'Voltage curve for point '+name});
      const values = point.curve_mv.filter(value => value !== null);
      const minimum = Math.min(...values, point.baseline_mv);
      const maximum = Math.max(...values, point.endpoint_mv);
      const x = index => 8 + index * 224 / (point.curve_mv.length - 1);
      const y = value => 87 - 78 * (value - minimum) / Math.max(1, maximum - minimum);
      const arrival = x(-record.curve_start_second - 0.5);
      chart.append(svgNode('line', {x1:arrival,x2:arrival,y1:6,y2:90,stroke:'#a7a7ad','stroke-dasharray':'3 3'}));
      let drawing = false;
      let path = '';
      point.curve_mv.forEach((value, index) => {
        if (value === null) { drawing = false; return; }
        path += (drawing ? 'L' : 'M') + x(index) + ' ' + y(value);
        drawing = true;
      });
      chart.append(svgNode('path', {d:path,fill:'none',stroke:'#ffab62','stroke-width':2}));
      figure.append(chart);
      const details = document.createElement('small');
      details.textContent = 'Baseline '+point.baseline_mv.toFixed(3)+' mV · Endpoint '+point.endpoint_mv.toFixed(3)+' mV';
      figure.append(details);
      plots.append(figure);
    }
    document.getElementById('curves').hidden = false;
  }

  async function auth(grant, credentials) {
    return fetch(base + '/auth/v1/token?grant_type=' + grant, {
      method:'POST', headers:{apikey:publicKey,'Content-Type':'application/json'},
      body:JSON.stringify(credentials)
    });
  }

  function showSignIn(message) {
    form.hidden = false;
    status.textContent = message;
  }

  async function save(refreshed = false) {
    retry.hidden = true;
    if (!session?.access_token) {
      showSignIn('Sign in with an authorized Fox 2 staff account to save this calibration.');
      return;
    }
    form.hidden = true;
    status.textContent = 'Saving calibration…';
    try {
      const response = await fetch(base + '/rest/v1/calibration_snapshots?on_conflict=payload', {
        method:'POST',
        headers:{apikey:publicKey,Authorization:'Bearer '+session.access_token,
          'Content-Type':'application/json',Prefer:'resolution=ignore-duplicates,return=representation'},
        body:JSON.stringify(record)
      });
      if (response.status === 401 && !refreshed && session.refresh_token) {
        const refreshedSession = await auth('refresh_token',{refresh_token:session.refresh_token});
        if (refreshedSession.ok) {
          remember(await refreshedSession.json());
          return save(true);
        }
        if (refreshedSession.status >= 500) throw new Error('Session refresh temporarily unavailable.');
      }
      if (response.status === 401 || response.status === 403) {
        remember(null);
        showSignIn('Sign in with a Fox 2 staff account authorized for calibration uploads.');
        return;
      }
      if (!response.ok) throw new Error('Upload failed.');
      const saved = await response.json();
      status.textContent = saved.length ? 'Calibration saved.' : 'This calibration is already saved.';
    } catch {
      status.textContent = 'Could not save calibration. Check your connection and try again.';
      retry.hidden = false;
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    const fields = new FormData(form);
    button.disabled = true;
    try {
      const response = await auth('password',{email:fields.get('email'),password:fields.get('password')});
      form.elements.password.value = '';
      if (response.ok) {
        remember(await response.json());
        await save();
      } else {
        status.textContent = 'Could not sign in. Check your staff credentials.';
      }
    } catch {
      status.textContent = 'Could not reach the sign-in service. Try again.';
    } finally {
      button.disabled = false;
    }
  });
  retry.addEventListener('click', () => save());

  try {
    record = Fox2CalibrationCodec.decode(location.hash.slice(1));
    showRecord();
  } catch (error) {
    status.textContent = error.message + ' Open the calibration link from Fox 2.';
    return;
  }
  try { session = JSON.parse(localStorage.getItem(sessionKey)); } catch {}
  save();
})();
