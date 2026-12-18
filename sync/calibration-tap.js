(function () {
  'use strict';

  const publicKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ5eXN2d2RzYnBtYnlwZmxxY2pzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg2MTEwNTYsImV4cCI6MjA5NDE4NzA1Nn0.uAKOkd9vNhtN7umEGrVLcQLNjWOnn33n-xKVT25mFzw';
  const endpoint = 'https://byysvwdsbpmbypflqcjs.supabase.co/rest/v1/rpc/save_calibration_tap';

  const svgNamespace = 'http://www.w3.org/2000/svg';
  const beforeExposureSeconds = 5;
  const curveStyles = {
    A: {color: '#68dce9', dash: ''},
    B: {color: '#ffae62', dash: '5 2.5'},
    C: {color: '#a2e889', dash: '1 3'},
    D: {color: '#c8a7ff', dash: '7 3 1 3'},
  };

  function readCalibration(payload) {
    const raw = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(raw, char => char.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    let offset = 13;
    const voltage = position => {
      const value = view.getFloat32(position);
      return Number.isFinite(value) ? value : null;
    };
    const points = ['A', 'B', 'C', 'D'].map(name => {
      const duration = view.getUint16(offset + 10);
      const count = duration ? beforeExposureSeconds + Math.ceil(duration / 1000) : 0;
      const curve = duration ? Array.from({length: count}, (_, index) => {
        const value = view.getUint16(offset + 24 + 2 * index);
        return value === 65535 ? null : value;
      }) : null;
      const point = {name, coefficient: voltage(offset + 12), baseline: voltage(offset + 16),
        endpoint: voltage(offset + 20), curve};
      offset += 24 + 2 * count;
      return point;
    });
    const deviceId = Array.from(bytes.subarray(1, 7), byte =>
      byte.toString(16).padStart(2, '0').toUpperCase()).join(':');
    return {deviceId, points, hasDate: Boolean(view.getUint32(9))};
  }

  function describeMissingData({points, hasDate}) {
    const missingTraces = points.filter(point => !point.curve).map(point => point.name);
    const missingValues = points.filter(point =>
      [point.coefficient, point.baseline, point.endpoint].includes(null)).map(point => point.name);
    const notes = [];
    if (missingTraces.length) notes.push('Unavailable trace' + (missingTraces.length === 1 ? '' : 's') +
      ' for ' + missingTraces.join(', ') + '.');
    if (missingValues.length) notes.push('Missing values for ' + missingValues.join(', ') + '.');
    if (!hasDate) notes.push('Calibration date unavailable.');
    return notes.join(' ');
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function svg(tag, attributes, text) {
    const node = document.createElementNS(svgNamespace, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function renderCurves(points) {
    const values = points.flatMap(point =>
      point.curve.concat(point.baseline, point.endpoint).filter(value => value !== null));
    const minimum = Math.floor(Math.min(...values) / 20) * 20;
    const maximum = Math.max(Math.ceil(Math.max(...values) / 20) * 20, minimum + 20);
    const endSecond = Math.max(...points.map(point => point.curve.length)) - beforeExposureSeconds;
    const chart = svg('svg', {viewBox: '0 0 300 158', role: 'img',
      'aria-label': 'Calibration voltage curves for ' + points.map(point => point.name).join(', ')});
    const left = 30;
    const right = 290;
    const top = 12;
    const bottom = 131;
    const x = second => left + (second + beforeExposureSeconds) /
      (endSecond + beforeExposureSeconds) * (right - left);
    const y = value => bottom - (value - minimum) / (maximum - minimum) * (bottom - top);
    for (const value of [minimum, (minimum + maximum) / 2, maximum]) {
      chart.append(svg('line', {x1: left, y1: y(value), x2: right, y2: y(value), class: 'cal-gridline'}),
        svg('text', {x: left - 5, y: y(value) + 3, 'text-anchor': 'end'}, String(value)));
    }
    chart.append(svg('line', {x1: x(0), y1: top, x2: x(0), y2: bottom, class: 'cal-exposure'}),
      svg('text', {x: left, y: 150}, '−5 s'),
      svg('text', {x: x(0), y: 150, 'text-anchor': 'middle'}, '0'),
      svg('text', {x: right, y: 150, 'text-anchor': 'end'}, endSecond + ' s'));

    for (const {name, curve} of points) {
      const {color, dash} = curveStyles[name];
      const coordinates = [];
      const series = svg('g', {'data-point': name});
      let drawing = false;
      curve.forEach((sample, index) => {
        if (sample === null) {
          drawing = false;
          return;
        }
        const time = x(index - beforeExposureSeconds + 0.5);
        const voltage = y(sample);
        coordinates.push((drawing ? 'L' : 'M') + time + ',' + voltage);
        if (curve[index - 1] == null && curve[index + 1] == null)
          series.append(svg('circle', {cx: time, cy: voltage, r: 2, fill: color}));
        drawing = true;
      });
      series.append(svg('path', {d: coordinates.join(' '), class: 'cal-curve', stroke: color, 'stroke-dasharray': dash}));
      chart.append(series);
    }
    return chart;
  }

  function renderCalibration(card, {deviceId, points}) {
    if (card.querySelector('.cal-details')) return;
    card.classList.add('calibration-result');
    const details = element('section', 'cal-details');
    details.setAttribute('aria-labelledby', 'calibration-details-heading');
    const heading = element('h2', '', 'Calibration details');
    heading.id = 'calibration-details-heading';
    const identification = element('p', 'cal-device-id', 'Device ID ');
    identification.append(element('span', '', deviceId));
    details.append(heading, identification);

    const sampled = points.filter(point => point.curve);
    if (sampled.length) {
      const figure = element('figure', 'cal-chart');
      figure.append(element('figcaption', 'cal-chart-caption', 'Sensor voltage in mV. Gas exposure starts at 0 s.'));
      const legend = element('ul', 'cal-legend');
      for (const point of sampled) {
        const item = element('li', 'cal-series');
        const {color, dash} = curveStyles[point.name];
        const swatch = svg('svg', {viewBox: '0 0 22 8', 'aria-hidden': 'true'});
        swatch.append(svg('line', {x1: 1, y1: 4, x2: 21, y2: 4, stroke: color,
          'stroke-dasharray': dash, 'stroke-width': 2}));
        item.append(swatch, element('span', '', point.name));
        legend.append(item);
      }
      figure.append(legend, renderCurves(sampled));
      details.append(figure);
    } else {
      details.append(element('p', 'cal-no-curves', 'No voltage traces available.'));
    }

    const grid = element('div', 'cal-points');
    const millivolts = value => value === null ? 'Unavailable' : value.toFixed(3) + ' mV';
    for (const point of points) {
      const panel = element('article', 'cal-point');
      const title = element('h3', '', 'Point ' + point.name);
      title.style.color = curveStyles[point.name].color;
      const readings = element('dl', 'cal-readings');
      const addMeasurement = (label, value) => {
        const group = element('div', 'cal-value');
        group.append(element('dt', '', label), element('dd', '', millivolts(value)));
        readings.append(group);
      };
      addMeasurement('Coefficient', point.coefficient);
      addMeasurement('Baseline', point.baseline);
      addMeasurement('Endpoint', point.endpoint);
      panel.append(title, readings);
      if (!point.curve) panel.append(element('p', 'cal-no-trace', 'Trace unavailable'));
      grid.append(panel);
    }

    details.append(grid);
    card.append(details);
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
        const calibration = readCalibration(payload);
        const missing = describeMissingData(calibration);
        const heading = saved ? (missing ? 'Partial calibration saved' : 'Calibration saved') : 'Calibration already saved';
        setStatus('saved', heading, missing || 'You can close this tab.');
        renderCalibration(card, calibration);
      } catch {
        setStatus('error', 'Calibration couldn’t be saved', 'Check your connection and try again.', true);
      }
    }

    button.textContent = 'Try again';
    button.addEventListener('click', save);
    save();
  };
})();
