import {
  DEFAULTS, analyze, carCostPerKm, decodePolyline, etas, fmtClock, fmtDuration, fmtKm, fmtMoney,
  googleMapsLinks, routeStats, wazeLink,
} from './logic.js';
import { parseOrders, extractCoords } from './parse.js';

const $ = (sel) => document.querySelector(sel);
const LS = { settings: 'muga-rutas:settings', orders: 'muga-rutas:orders', origin: 'muga-rutas:origin', geo: 'muga-rutas:geocache', pw: 'muga-rutas:pw' };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);

const SETTING_KEYS = Object.keys(DEFAULTS).filter((k) => k !== 'departure');

const state = {
  settings: { ...DEFAULTS, ...load(LS.settings, {}) },
  orders: load(LS.orders, []),
  origin: load(LS.origin, null), // {query, lat, lng, formatted}
  geoCache: load(LS.geo, {}),
  result: null, // {points, M, analysis}
  view: 'all', // 'all' | 'mixed'
};
{
  // La hora de salida empieza en el siguiente cuarto de hora; no se guarda de un día a otro.
  const d = new Date(Date.now() + 15 * 60000);
  state.settings.departure = `${String(d.getHours()).padStart(2, '0')}:${String(Math.floor(d.getMinutes() / 15) * 15).padStart(2, '0')}`;
}

/* ---------- Ajustes ---------- */
function initSettings() {
  for (const k of [...SETTING_KEYS, 'departure']) {
    const el = document.getElementById(k);
    if (!el) continue;
    if (el.type === 'checkbox') el.checked = !!state.settings[k];
    else el.value = state.settings[k];
    el.addEventListener('change', () => {
      state.settings[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value;
      save(LS.settings, state.settings);
      if (k === 'originAddress') state.origin = null;
      if (state.result && k !== 'originAddress') { state.result.analysis = analyze(state.result.M, state.settings); renderResults(true); }
    });
  }
  $('#toggleSettings').addEventListener('click', () => {
    const s = $('#settings');
    s.hidden = !s.hidden;
    $('#toggleSettings').setAttribute('aria-expanded', String(!s.hidden));
  });
  $('#resetSettings').addEventListener('click', () => {
    const dep = state.settings.departure;
    state.settings = { ...DEFAULTS, departure: dep };
    save(LS.settings, state.settings);
    state.origin = null;
    initSettingsValues();
    if (state.result) { state.result.analysis = analyze(state.result.M, state.settings); renderResults(true); }
  });
}
function initSettingsValues() {
  for (const k of [...SETTING_KEYS, 'departure']) {
    const el = document.getElementById(k);
    if (!el) continue;
    if (el.type === 'checkbox') el.checked = !!state.settings[k];
    else el.value = state.settings[k];
  }
}

/* ---------- Lista de pedidos ---------- */
function persistOrders() { save(LS.orders, state.orders); }

function locTag(o) {
  if (o.error) return `<span class="tag bad">${esc(o.error)}</span>`;
  if (!o.coords) return o.pinUrl || extractCoords(o.address) ? '<span class="tag muted">Pin por ubicar</span>' : '<span class="tag muted">Por ubicar</span>';
  if (o.manual) return '<span class="tag ok">Ajustado a mano</span>';
  if (o.precision === 'PIN') return '<span class="tag ok">Pin exacto</span>';
  if (o.precision === 'ROOFTOP' && !o.partial) return '<span class="tag ok">Encontrada</span>';
  return '<span class="tag warn" title="Google no encontró el número exacto. Revisa el punto en el mapa.">Aproximada: revisa</span>';
}

function renderOrders() {
  const tb = $('#ordersTable tbody');
  tb.innerHTML = state.orders.map((o, i) => `
    <tr data-id="${o.id}">
      <td>${i + 1}</td>
      <td><input data-f="name" value="${esc(o.name)}" aria-label="Cliente ${i + 1}" /></td>
      <td><input data-f="address" value="${esc(o.address)}" aria-label="Dirección ${i + 1}" placeholder="${o.pinUrl ? 'Pin de WhatsApp' : 'Calle, número, colonia'}" />
        ${o.pinUrl ? `<div class="loc">📍 <a href="${esc(o.pinUrl)}" target="_blank" rel="noopener">pin</a></div>` : ''}
        ${o.formatted ? `<div class="loc">${esc(o.formatted)}</div>` : ''}</td>
      <td>${locTag(o)}</td>
      <td><button type="button" class="iconbtn" data-del aria-label="Quitar pedido ${i + 1}">✕</button></td>
    </tr>`).join('');
  $('#count').textContent = state.orders.length;
  $('#emptyMsg').hidden = state.orders.length > 0;
}

function initOrders() {
  $('#parseBtn').addEventListener('click', () => {
    const found = parseOrders($('#paste').value);
    if (!found.length) return setStatus('No encontré direcciones ni pines en el texto.', true);
    for (const f of found) state.orders.push({ id: uid(), name: f.name, address: f.address, pinUrl: f.pinUrl, coords: f.coords, precision: f.coords ? 'PIN' : null });
    $('#paste').value = '';
    persistOrders();
    renderOrders();
    setStatus(`Se agregaron ${found.length} pedido(s). Revisa que cada renglón sea un pedido.`);
  });
  $('#addRow').addEventListener('click', () => {
    state.orders.push({ id: uid(), name: '', address: '', pinUrl: null, coords: null });
    persistOrders();
    renderOrders();
    $('#ordersTable tbody tr:last-child input[data-f=name]').focus();
  });
  $('#clearAll').addEventListener('click', () => {
    if (!state.orders.length || !confirm('¿Borrar todos los pedidos de la lista?')) return;
    state.orders = [];
    state.result = null;
    persistOrders();
    renderOrders();
    $('#results').hidden = true;
  });
  const tb = $('#ordersTable tbody');
  tb.addEventListener('change', (e) => {
    const tr = e.target.closest('tr');
    const o = state.orders.find((x) => x.id === tr?.dataset.id);
    if (!o || !e.target.dataset.f) return;
    o[e.target.dataset.f] = e.target.value.trim();
    if (e.target.dataset.f === 'address') {
      Object.assign(o, { coords: null, formatted: null, precision: null, partial: false, manual: false, error: null });
      const c = extractCoords(o.address);
      if (c) Object.assign(o, { coords: c, precision: 'PIN' });
      if (o.address) o.pinUrl = null;
    }
    persistOrders();
    renderOrders();
  });
  tb.addEventListener('click', (e) => {
    if (!e.target.closest('[data-del]')) return;
    const id = e.target.closest('tr').dataset.id;
    state.orders = state.orders.filter((o) => o.id !== id);
    persistOrders();
    renderOrders();
  });
}

/* ---------- Servidor ---------- */
async function api(path, payload) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(`/api/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-app-password': load(LS.pw, '') },
      body: JSON.stringify(payload),
    });
    if (r.status === 401) {
      const pw = await askPassword();
      if (!pw) throw new Error('Se necesita la contraseña de acceso.');
      save(LS.pw, pw);
      continue;
    }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(data.error || `Error ${r.status}`), { status: r.status });
    return data;
  }
  throw new Error('Contraseña incorrecta.');
}

function askPassword() {
  const dlg = $('#pwDialog');
  $('#pwInput').value = '';
  dlg.showModal();
  return new Promise((resolve) => dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok' ? $('#pwInput').value : ''), { once: true }));
}

async function geocode(payload) {
  const key = JSON.stringify(payload);
  if (state.geoCache[key]) return state.geoCache[key];
  const g = await api('geocode', payload);
  state.geoCache[key] = g;
  const keys = Object.keys(state.geoCache);
  if (keys.length > 400) for (const k of keys.slice(0, keys.length - 400)) delete state.geoCache[k];
  save(LS.geo, state.geoCache);
  return g;
}

async function locateOrder(o) {
  if (o.coords && (o.manual || o.formatted)) return;
  o.error = null;
  try {
    const g = o.coords ? await geocode({ lat: o.coords.lat, lng: o.coords.lng })
      : o.address ? await geocode({ query: o.address, url: o.pinUrl || undefined })
      : o.pinUrl ? await geocode({ url: o.pinUrl })
      : null;
    if (!g) { o.error = 'Sin dirección'; return; }
    Object.assign(o, { coords: { lat: g.lat, lng: g.lng }, formatted: g.formatted, precision: g.precision, partial: g.partial });
  } catch (e) {
    if (e.status === 401 || e.status === 500) throw e;
    o.error = e.status === 404 ? 'No encontrada' : 'Error al ubicar';
  }
}

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}

function setStatus(msg, err = false) {
  const s = $('#status');
  s.textContent = msg;
  s.classList.toggle('err', err);
}

async function calculate() {
  const btn = $('#calcBtn');
  const orders = state.orders.filter((o) => o.address || o.pinUrl || o.coords);
  if (!orders.length) return setStatus('Agrega al menos un pedido.', true);
  if (orders.length > 25) return setStatus('Máximo 25 pedidos por corrida.', true);
  btn.disabled = true;
  try {
    setStatus('Ubicando tu punto de salida…');
    if (!state.origin || state.origin.query !== state.settings.originAddress) {
      const g = await geocode({ query: state.settings.originAddress });
      state.origin = { query: state.settings.originAddress, lat: g.lat, lng: g.lng, formatted: g.formatted };
      save(LS.origin, state.origin);
    }
    setStatus('Ubicando direcciones…');
    await pool(orders, 4, locateOrder);
    persistOrders();
    renderOrders();
    const bad = orders.filter((o) => !o.coords);
    if (bad.length) return setStatus(`No pude ubicar ${bad.length} pedido(s). Corrige la dirección o quítalos y vuelve a calcular.`, true);

    setStatus('Midiendo distancias por calle…');
    const points = [state.origin, ...orders.map((o) => o.coords)];
    const M = await api('matrix', { points: points.map(({ lat, lng }) => ({ lat, lng })) });
    state.result = { points, orders, M, analysis: analyze(M, state.settings), polylines: {} };
    state.view = 'all';
    await renderResults(true);
    const approx = orders.filter((o) => o.precision !== 'PIN' && !o.manual && (o.precision !== 'ROOFTOP' || o.partial)).length;
    setStatus(approx ? `Listo. ${approx} dirección(es) son aproximadas: revisa sus puntos en el mapa.` : 'Listo.');
  } catch (e) {
    setStatus(e.message || String(e), true);
  } finally {
    btn.disabled = false;
  }
}

/* ---------- Resultados ---------- */
let map;
let layer;

function line(label, value, win = false, detail = '') {
  return `<div class="line"><span>${label}</span><b class="${win ? 'win' : ''}">${value}</b></div>${detail ? `<div class="detail">${detail}</div>` : ''}`;
}

function renderComparisons(a) {
  const s = state.settings;
  const own = a.own;
  const cpk = carCostPerKm(s);
  $('.wearLbl').hidden = !(+s.wearPerKm > 0);
  const gasWin = own.carCost <= a.courierTotal;
  $('#cmpGas').innerHTML = `<div class="cmp">
    ${line('Tú en tu coche', fmtMoney(own.carCost), gasWin, `${fmtKm(own.km)} × ${fmtMoney(cpk)}/km`)}
    ${line('Repartidor', fmtMoney(a.courierTotal), !gasWin, `${a.courierEach.length} viaje(s) por separado`)}
    ${line(gasWin ? 'Ahorras llevándolos tú' : 'Ahorras con repartidor', fmtMoney(Math.abs(a.courierTotal - own.carCost)))}
  </div>`;
  const timeWin = own.totalWithTime <= a.courierTotal;
  $('#cmpTime').innerHTML = `<div class="cmp">
    ${line('Tú en tu coche', fmtMoney(own.totalWithTime), timeWin, `${fmtMoney(own.carCost)} coche + ${fmtMoney(own.timeCost)} de tu tiempo (${fmtDuration(own.totalSec)} a ${fmtMoney(+s.hourly)}/h)`)}
    ${line('Repartidor', fmtMoney(a.courierTotal), !timeWin)}
    ${line(timeWin ? 'Ahorras llevándolos tú' : 'Ahorras con repartidor', fmtMoney(Math.abs(a.courierTotal - own.totalWithTime)))}
  </div>`;
  const mx = a.mixed;
  const best = Math.min(own.totalWithTime, a.courierTotal);
  const mixedUseful = mx.sent.length > 0 && mx.own.length > 0 && mx.total < best - 0.5;
  $('#cmpMixed').innerHTML = mixedUseful
    ? `<div class="cmp">
        ${line(`Tú llevas ${mx.own.length}`, fmtMoney(mx.ownStats.totalWithTime), false, `${fmtKm(mx.ownStats.km)}, ${fmtDuration(mx.ownStats.totalSec)}`)}
        ${line(`Repartidor lleva ${mx.sent.length}`, fmtMoney(mx.sent.reduce((t, j) => t + mx.courier[j], 0)))}
        ${line('Total', fmtMoney(mx.total), true, `Ahorras ${fmtMoney(best - mx.total)} contra la mejor opción sola.`)}
        <div class="row"><button type="button" class="ghost" id="viewToggle">${state.view === 'mixed' ? 'Ver ruta con todos los pedidos' : 'Ver ruta de esta combinación'}</button></div>
      </div>`
    : `<div class="cmp"><div class="detail">Contando tu tiempo, no conviene repartir los pedidos entre los dos: ${timeWin ? 'sale mejor llevar todos tú.' : 'sale mejor mandar todos con el repartidor.'}</div></div>`;
  $('#viewToggle')?.addEventListener('click', () => { state.view = state.view === 'mixed' ? 'all' : 'mixed'; renderResults(true); });

  // Veredicto principal (dinero + tiempo)
  const opts = [
    { k: 'own', total: own.totalWithTime, text: 'Llévalos tú en una sola corrida' },
    { k: 'courier', total: a.courierTotal, text: 'Mándalos con el repartidor' },
  ];
  if (mixedUseful) opts.push({ k: 'mixed', total: mx.total, text: `Lleva tú ${mx.own.length} y manda ${mx.sent.length} con el repartidor` });
  opts.sort((x, y) => x.total - y.total);
  const w = opts[0];
  const second = opts[1];
  $('#verdict').innerHTML = `
    <h2>${esc(w.text)}</h2>
    <p>Contando gasolina${+s.wearPerKm > 0 ? ', desgaste' : ''} y tu tiempo: <b>${fmtMoney(w.total)}</b>, ${fmtMoney(second.total - w.total)} menos que la siguiente opción.</p>
    <p>Solo en dinero (sin tu tiempo): ${gasWin ? `llevarlos tú cuesta ${fmtMoney(own.carCost)} contra ${fmtMoney(a.courierTotal)} del repartidor.` : `el repartidor cuesta ${fmtMoney(a.courierTotal)} contra ${fmtMoney(own.carCost)} de tu coche.`}</p>
    <p class="hint">Tu corrida completa: ${fmtKm(own.km)}, unas ${fmtDuration(own.totalSec)} (${fmtDuration(own.driveSec)} manejando + ${a.order.length} entregas de ${+s.stopMin} min), saliendo a las ${esc(s.departure)} y regresando a las ${fmtClock(a.eta.back?.arrive || 0)}.</p>`;
}

function currentRoute() {
  const a = state.result.analysis;
  if (state.view === 'mixed' && a.mixed.sent.length && a.mixed.own.length) {
    return { order: a.mixed.own, eta: a.mixed.eta, sent: a.mixed.sent };
  }
  return { order: a.order, eta: a.eta, sent: [] };
}

async function renderResults(redrawRoute) {
  const r = state.result;
  if (!r) return;
  const a = r.analysis;
  $('#results').hidden = false;
  renderComparisons(a);

  const { order, eta, sent } = currentRoute();
  const sentSet = new Set(a.mixed.sent);
  const mixedUseful = a.mixed.sent.length > 0 && a.mixed.own.length > 0 && a.mixed.total < Math.min(a.own.totalWithTime, a.courierTotal) - 0.5;
  const rec = (j) => (!mixedUseful ? (a.verdictTime === 'own' ? 'Tú' : 'Repartidor') : sentSet.has(j) ? 'Repartidor' : 'Tú');
  const rows = [];
  eta.stops.forEach((e, k) => {
    const o = r.orders[e.stop - 1];
    const c = a.courierEach[e.stop - 1];
    rows.push(`<tr><td>${k + 1}</td><td>${esc(o.name || '—')}</td><td>${esc(o.address || o.formatted || '')}${o.address && o.formatted ? `<div class="loc">${esc(o.formatted)}</div>` : ''}</td>
      <td class="num">${fmtClock(e.arrive)}</td><td class="num">${fmtKm(e.legKm)}</td><td class="num">${fmtKm(c.km)}</td><td class="num">${fmtMoney(c.cost)}</td>
      <td>${rec(e.stop)}</td><td><a class="btn" href="${wazeLink(o.coords)}" target="_blank" rel="noopener">Waze</a></td></tr>`);
  });
  if (eta.back) rows.push(`<tr><td>↩</td><td colspan="2">Regreso a casa</td><td class="num">${fmtClock(eta.back.arrive)}</td><td class="num">${fmtKm(eta.back.legKm)}</td><td colspan="4"></td></tr>`);
  for (const j of sent) {
    const o = r.orders[j - 1];
    const c = a.courierEach[j - 1];
    rows.push(`<tr><td>R</td><td>${esc(o.name || '—')}</td><td>${esc(o.address || o.formatted || '')}</td><td class="num">—</td><td class="num">—</td>
      <td class="num">${fmtKm(c.km)}</td><td class="num">${fmtMoney(c.cost)}</td><td>Repartidor</td><td></td></tr>`);
  }
  $('#routeTable tbody').innerHTML = rows.join('');

  const pts = order.map((j) => r.points[j]);
  $('#gmLinks').innerHTML = pts.length
    ? googleMapsLinks(r.points[0], pts).map((u, i, all) => `<a class="btn" href="${u}" target="_blank" rel="noopener">Google Maps${all.length > 1 ? ` (tramo ${i + 1})` : ''}</a>`).join(' ')
    : '';
  drawMap(order, sent, redrawRoute);
}

async function drawMap(order, sent, redrawRoute) {
  const r = state.result;
  if (typeof L === 'undefined') return; // sin mapa: la tabla y los enlaces siguen funcionando
  if (!map) {
    map = L.map('map');
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
  }
  if (layer) layer.remove();
  layer = L.layerGroup().addTo(map);
  const icon = (txt, cls = '') => L.divIcon({ className: '', html: `<div class="num-marker ${cls}">${txt}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] });

  L.marker([r.points[0].lat, r.points[0].lng], { icon: icon('⌂', 'home'), title: 'Salida' }).bindPopup('Salida y regreso').addTo(layer);
  const addStop = (j, label, cls) => {
    const o = r.orders[j - 1];
    const m = L.marker([o.coords.lat, o.coords.lng], { icon: icon(label, cls), draggable: true, title: o.name || o.address })
      .bindPopup(`<b>${esc(o.name || 'Pedido')}</b><br>${esc(o.address || '')}<br><small>${esc(o.formatted || '')}</small>`)
      .addTo(layer);
    m.on('dragend', () => {
      const p = m.getLatLng();
      Object.assign(o, { coords: { lat: p.lat, lng: p.lng }, manual: true, precision: 'PIN', error: null });
      persistOrders();
      renderOrders();
      setStatus('Ubicación corregida. Vuelve a calcular para actualizar la ruta.');
    });
  };
  order.forEach((j, k) => addStop(j, String(k + 1), ''));
  sent.forEach((j) => addStop(j, 'R', 'courier'));

  const all = [r.points[0], ...order.map((j) => r.points[j]), ...sent.map((j) => r.points[j])];
  map.fitBounds(L.latLngBounds(all.map((p) => [p.lat, p.lng])), { padding: [30, 30] });

  if (!order.length) return;
  const key = order.join(',');
  if (!r.polylines[key] && redrawRoute) {
    try {
      const pts = [r.points[0], ...order.map((j) => r.points[j]), r.points[0]].map(({ lat, lng }) => ({ lat, lng }));
      const route = await api('route', { points: pts });
      r.polylines[key] = decodePolyline(route.polyline);
    } catch {
      r.polylines[key] = [r.points[0], ...order.map((j) => r.points[j]), r.points[0]].map((p) => [p.lat, p.lng]);
    }
  }
  if (r.polylines[key]) L.polyline(r.polylines[key], { color: '#0f5ea8', weight: 4, opacity: 0.8 }).addTo(layer);
}

function summaryText() {
  const r = state.result;
  const a = r.analysis;
  const s = state.settings;
  const { order, eta, sent } = currentRoute();
  const st = routeStats(order, r.M, s);
  const links = order.length ? googleMapsLinks(r.points[0], order.map((j) => r.points[j])) : [];
  const lines = [`*Ruta de entregas* (salida ${s.departure})`, `${fmtKm(st.km)} · ${fmtDuration(st.totalSec)} · gasolina ${fmtMoney(st.fuelCost)}`, ''];
  links.forEach((u, i) => lines.push(`${links.length > 1 ? `Ruta en Google Maps, tramo ${i + 1}` : 'Ruta completa en Google Maps'}:`, u));
  if (links.length) lines.push('');
  eta.stops.forEach((e, k) => {
    const o = r.orders[e.stop - 1];
    lines.push(`${k + 1}. ${fmtClock(e.arrive)} – ${o.name ? o.name + ': ' : ''}${o.address || o.formatted || ''}`);
    lines.push(`   https://maps.google.com/?q=${o.coords.lat.toFixed(6)},${o.coords.lng.toFixed(6)}`);
  });
  if (eta.back) lines.push(`Regreso: ${fmtClock(eta.back.arrive)}`);
  if (sent.length) {
    lines.push('', '*Con repartidor:*');
    for (const j of sent) {
      const o = r.orders[j - 1];
      lines.push(`- ${o.name ? o.name + ': ' : ''}${o.address || o.formatted || ''} (${fmtMoney(a.courierEach[j - 1].cost)})`);
    }
  }
  return lines.join('\n');
}

/* ---------- Arranque ---------- */
initSettings();
initOrders();
renderOrders();
$('#calcBtn').addEventListener('click', calculate);
$('#printBtn').addEventListener('click', () => window.print());
$('#copyBtn').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(summaryText());
    setStatus('Resumen copiado. Pégalo en WhatsApp.');
  } catch {
    setStatus('No se pudo copiar automáticamente.', true);
  }
});
// Para pruebas manuales en consola.
window.__rutas = { state, etas };
