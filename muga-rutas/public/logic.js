// Lógica pura de costos y rutas. Sin dependencias: se usa en el navegador y en las pruebas.
// Convención de índices: 0 = domicilio (origen), 1..N = pedidos, en matrices NxN de km y segundos.

export const DEFAULTS = {
  originAddress:
    'Av. Nereo Rodríguez Barragán 220, Int. 1, Fracc. del Valle, 78200 San Luis Potosí, S.L.P.',
  kmPerLiter: 10,
  fuelPrice: 24,
  wearPerKm: 0,
  hourly: 150,
  stopMin: 7,
  trafficPct: 15,
  departure: '10:00',
  courierBase: 50,
  courierBaseKm: 5,
  courierPerKm: 10,
  roundUpKm: false,
};

const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);

/** Costo por km del coche propio (gasolina + desgaste). */
export function carCostPerKm(s) {
  const kmpl = num(s.kmPerLiter, 0);
  const fuel = kmpl > 0 ? num(s.fuelPrice) / kmpl : 0;
  return fuel + num(s.wearPerKm);
}

/** Tarifa del repartidor para UN viaje de `km` (solo ida, desde el domicilio). */
export function courierCost(km, s) {
  const k = s.roundUpKm ? Math.ceil(km - 1e-9) : km;
  const extra = Math.max(0, k - num(s.courierBaseKm));
  return num(s.courierBase) + extra * num(s.courierPerKm);
}

const trafficFactor = (s) => 1 + num(s.trafficPct) / 100;

/** Costo de un tramo i→j según el criterio: km × costo/km + horas × valor de la hora. */
function edgeCostFn(M, s, includeTime) {
  const cpk = carCostPerKm(s);
  const perSec = includeTime ? (num(s.hourly) * trafficFactor(s)) / 3600 : 0;
  return (i, j) => M.km[i][j] * cpk + M.sec[i][j] * perSec;
}

/** Costo de recorrer 0 → order... → 0 con una función de tramo. */
function tourCost(order, edge) {
  if (!order.length) return 0;
  let c = edge(0, order[0]);
  for (let k = 1; k < order.length; k++) c += edge(order[k - 1], order[k]);
  return c + edge(order[order.length - 1], 0);
}

/**
 * Mejor orden de visita (salida y regreso al domicilio).
 * Vecino más cercano desde cada primer pedido posible + mejoras 2-opt y or-opt.
 * Evalúa el recorrido completo en cada movimiento, así que respeta calles de un solo sentido.
 */
export function solveRoute(stops, M, s, includeTime = true) {
  const edge = edgeCostFn(M, s, includeTime);
  if (stops.length <= 1) return stops.slice();
  if (stops.length <= 7) return bruteForce(stops, edge);

  let best = null;
  let bestCost = Infinity;
  for (const first of stops) {
    let order = nearestNeighbor(first, stops, edge);
    order = improve(order, edge);
    const c = tourCost(order, edge);
    if (c < bestCost - 1e-9) {
      bestCost = c;
      best = order;
    }
  }
  return best;
}

function bruteForce(stops, edge) {
  let best = null;
  let bestCost = Infinity;
  const used = new Array(stops.length).fill(false);
  const cur = [];
  const rec = () => {
    if (cur.length === stops.length) {
      const c = tourCost(cur, edge);
      if (c < bestCost - 1e-9) {
        bestCost = c;
        best = cur.slice();
      }
      return;
    }
    for (let i = 0; i < stops.length; i++) {
      if (used[i]) continue;
      used[i] = true;
      cur.push(stops[i]);
      rec();
      cur.pop();
      used[i] = false;
    }
  };
  rec();
  return best;
}

function nearestNeighbor(first, stops, edge) {
  const left = new Set(stops);
  left.delete(first);
  const order = [first];
  while (left.size) {
    const last = order[order.length - 1];
    let pick = null;
    let pc = Infinity;
    for (const j of left) {
      const c = edge(last, j);
      if (c < pc) {
        pc = c;
        pick = j;
      }
    }
    order.push(pick);
    left.delete(pick);
  }
  return order;
}

function improve(order, edge) {
  let cur = order.slice();
  let curCost = tourCost(cur, edge);
  let changed = true;
  while (changed) {
    changed = false;
    const n = cur.length;
    // 2-opt: invertir un tramo
    for (let i = 0; i < n - 1; i++) {
      for (let k = i + 1; k < n; k++) {
        const cand = cur.slice(0, i).concat(cur.slice(i, k + 1).reverse(), cur.slice(k + 1));
        const c = tourCost(cand, edge);
        if (c < curCost - 1e-9) {
          cur = cand;
          curCost = c;
          changed = true;
        }
      }
    }
    // or-opt: mover bloques de 1 a 3 pedidos a otra posición
    for (let len = 1; len <= 3; len++) {
      for (let i = 0; i + len <= cur.length; i++) {
        const seg = cur.slice(i, i + len);
        const rest = cur.slice(0, i).concat(cur.slice(i + len));
        for (let p = 0; p <= rest.length; p++) {
          if (p === i) continue;
          const cand = rest.slice(0, p).concat(seg, rest.slice(p));
          const c = tourCost(cand, edge);
          if (c < curCost - 1e-9) {
            cur = cand;
            curCost = c;
            changed = true;
          }
        }
      }
    }
  }
  return cur;
}

/** Números de una corrida propia en el orden dado. */
export function routeStats(order, M, s) {
  if (!order.length) {
    return { km: 0, driveSec: 0, stopSec: 0, totalSec: 0, fuelCost: 0, wearCost: 0, carCost: 0, timeCost: 0, totalWithTime: 0 };
  }
  const path = [0, ...order, 0];
  let km = 0;
  let sec = 0;
  for (let k = 1; k < path.length; k++) {
    km += M.km[path[k - 1]][path[k]];
    sec += M.sec[path[k - 1]][path[k]];
  }
  const driveSec = sec * trafficFactor(s);
  const stopSec = order.length * num(s.stopMin) * 60;
  const totalSec = driveSec + stopSec;
  const kmpl = num(s.kmPerLiter, 0);
  const fuelCost = kmpl > 0 ? (km / kmpl) * num(s.fuelPrice) : 0;
  const wearCost = km * num(s.wearPerKm);
  const carCost = fuelCost + wearCost;
  const timeCost = (totalSec / 3600) * num(s.hourly);
  return { km, driveSec, stopSec, totalSec, fuelCost, wearCost, carCost, timeCost, totalWithTime: carCost + timeCost };
}

/** Horas de llegada aproximadas a cada pedido y al regreso. */
export function etas(order, M, s) {
  const [h, m] = String(s.departure || '10:00').split(':').map(Number);
  let t = (num(h) * 60 + num(m)) * 60; // segundos desde medianoche
  const out = [];
  let prev = 0;
  for (const j of order) {
    t += M.sec[prev][j] * trafficFactor(s);
    out.push({ stop: j, arrive: t, legKm: M.km[prev][j] });
    t += num(s.stopMin) * 60;
    prev = j;
  }
  const back = order.length ? { arrive: t + M.sec[prev][0] * trafficFactor(s), legKm: M.km[prev][0] } : null;
  return { stops: out, back };
}

export function fmtClock(sec) {
  const total = Math.round(sec / 60);
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function fmtDuration(sec) {
  const total = Math.round(sec / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h} h ${m} min` : `${m} min`;
}

export const fmtMoney = (v) =>
  '$' + (Math.round(v * 100) / 100).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fmtKm = (v) => `${(Math.round(v * 10) / 10).toLocaleString('es-MX')} km`;

/**
 * Plan mixto con tu tiempo incluido: empieza llevando todo tú y pasa al repartidor
 * el pedido que más ahorra quitar de tu ruta, mientras haya ahorro.
 */
export function mixedPlan(stops, M, s) {
  const courier = Object.fromEntries(stops.map((j) => [j, courierCost(M.km[0][j], s)]));
  const cost = (order) => routeStats(order, M, s).totalWithTime;
  let own = solveRoute(stops, M, s, true);
  const sent = [];
  for (;;) {
    const base = cost(own);
    let bestIdx = -1;
    let bestSave = 0.01;
    for (let i = 0; i < own.length; i++) {
      const without = own.slice(0, i).concat(own.slice(i + 1));
      const save = base - cost(without) - courier[own[i]];
      if (save > bestSave) {
        bestSave = save;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    sent.push(own[bestIdx]);
    own = solveRoute(own.filter((_, i) => i !== bestIdx), M, s, true);
  }
  // Si llevar todo con el repartidor resulta más barato, eso gana.
  const totalCourier = stops.reduce((a, j) => a + courier[j], 0);
  const mixedTotal = cost(own) + sent.reduce((a, j) => a + courier[j], 0);
  if (totalCourier < mixedTotal) return { own: [], sent: stops.slice(), total: totalCourier, courier };
  return { own, sent, total: mixedTotal, courier };
}

/** Todo el análisis a partir de la matriz (índice 0 = domicilio). */
export function analyze(M, s) {
  const n = M.km.length - 1;
  const stops = Array.from({ length: n }, (_, i) => i + 1);
  const courierEach = stops.map((j) => ({ stop: j, km: M.km[0][j], cost: courierCost(M.km[0][j], s) }));
  const courierTotal = courierEach.reduce((a, c) => a + c.cost, 0);
  const order = solveRoute(stops, M, s, true);
  const own = routeStats(order, M, s);
  const mixed = mixedPlan(stops, M, s);
  return {
    order,
    own,
    eta: etas(order, M, s),
    courierEach,
    courierTotal,
    mixed: { ...mixed, ownStats: routeStats(mixed.own, M, s), eta: etas(mixed.own, M, s) },
    verdictGas: own.carCost <= courierTotal ? 'own' : 'courier',
    verdictTime: own.totalWithTime <= courierTotal ? 'own' : 'courier',
  };
}

/** Decodifica una polilínea codificada de Google en [[lat,lng],...]. */
export function decodePolyline(str) {
  const pts = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  while (i < str.length) {
    for (const which of [0, 1]) {
      let shift = 0;
      let result = 0;
      let b;
      do {
        b = str.charCodeAt(i++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += d;
      else lng += d;
    }
    pts.push([lat / 1e5, lng / 1e5]);
  }
  return pts;
}

/**
 * Enlaces de Google Maps (máx. 9 paradas intermedias por enlace).
 * Hasta 9 pedidos: un enlace que sale y regresa a casa.
 * 10 pedidos: un enlace que termina en el último cliente (el regreso ya lo conoces).
 * Más de 10: varios tramos.
 */
export function googleMapsLinks(origin, points) {
  const fmt = (p) => `${p.lat},${p.lng}`;
  const full = points.length === 10 ? [origin, ...points] : [origin, ...points, origin];
  const links = [];
  let start = 0;
  while (start < full.length - 1) {
    const end = Math.min(start + 10, full.length - 1);
    const mids = full.slice(start + 1, end);
    const u = new URL('https://www.google.com/maps/dir/');
    u.searchParams.set('api', '1');
    u.searchParams.set('origin', fmt(full[start]));
    u.searchParams.set('destination', fmt(full[end]));
    if (mids.length) u.searchParams.set('waypoints', mids.map(fmt).join('|'));
    u.searchParams.set('travelmode', 'driving');
    links.push(u.toString());
    start = end;
  }
  return links;
}

export const wazeLink = (p) => `https://waze.com/ul?ll=${p.lat},${p.lng}&navigate=yes`;
