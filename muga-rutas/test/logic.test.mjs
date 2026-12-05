import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, analyze, carCostPerKm, courierCost, routeStats, solveRoute, etas, googleMapsLinks, decodePolyline } from '../public/logic.js';

const S = { ...DEFAULTS, trafficPct: 0, departure: '10:00' };

// Matriz simétrica a partir de puntos en un plano (km), a 30 km/h.
function matrix(pts) {
  const km = pts.map((a) => pts.map((b) => Math.hypot(a[0] - b[0], a[1] - b[1])));
  const sec = km.map((r) => r.map((d) => (d / 30) * 3600));
  return { km, sec };
}

test('costo del coche: 24 / 10 = 2.40 por km', () => {
  assert.equal(carCostPerKm(S), 2.4);
  assert.equal(carCostPerKm({ ...S, wearPerKm: 1 }), 3.4);
});

test('tarifa del repartidor: banderazo de $50 hasta 5 km y $10 por km extra', () => {
  assert.equal(courierCost(3, S), 50);
  assert.equal(courierCost(5, S), 50);
  assert.equal(courierCost(8, S), 80);
  assert.equal(Math.round(courierCost(7.3, S) * 100) / 100, 73);
  assert.equal(courierCost(7.3, { ...S, roundUpKm: true }), 80);
});

test('la ruta óptima en una línea recorre en orden y regresa', () => {
  const M = matrix([[0, 0], [3, 0], [1, 0], [2, 0]]);
  const order = solveRoute([1, 2, 3], M, S);
  const st = routeStats(order, M, S);
  assert.equal(st.km, 6); // 3 de ida + 3 de regreso
  assert.ok(JSON.stringify(order) === '[2,3,1]' || JSON.stringify(order) === '[1,3,2]');
});

test('el optimizador iguala la fuerza bruta en un caso de 9 pedidos', () => {
  const pts = [[0, 0], [2, 7], [-5, 3], [8, -1], [4, 4], [-3, -6], [6, 9], [-8, -2], [1, -9], [9, 5]];
  const M = matrix(pts);
  const stops = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const order = solveRoute(stops, M, S);
  // fuerza bruta
  let best = Infinity;
  const perm = (arr, cur = []) => {
    if (!arr.length) { best = Math.min(best, routeStats(cur, M, S).totalWithTime); return; }
    arr.forEach((x, i) => perm(arr.filter((_, k) => k !== i), [...cur, x]));
  };
  perm(stops);
  assert.ok(Math.abs(routeStats(order, M, S).totalWithTime - best) < 1e-6);
});

test('costos de la corrida: gasolina, tiempo y entregas', () => {
  const M = matrix([[0, 0], [15, 0]]); // 15 km ida, 15 vuelta = 30 km, 1 h manejando
  const st = routeStats([1], M, S);
  assert.equal(st.km, 30);
  assert.equal(st.fuelCost, 72); // 30 km / 10 × 24
  assert.equal(st.driveSec, 3600);
  assert.equal(st.stopSec, 7 * 60);
  assert.equal(Math.round(st.timeCost * 100) / 100, Math.round((67 / 60) * 150 * 100) / 100);
});

test('horas de llegada con salida 10:00', () => {
  const M = matrix([[0, 0], [15, 0], [30, 0]]);
  const e = etas([1, 2], M, S);
  assert.equal(e.stops[0].arrive, 10 * 3600 + 1800); // 10:30
  assert.equal(e.stops[1].arrive, 10 * 3600 + 1800 + 7 * 60 + 1800); // 11:07
  assert.equal(e.back.arrive, e.stops[1].arrive + 7 * 60 + 3600); // 12:14
});

test('pedidos cercanos: conviene llevarlos tú', () => {
  const M = matrix([[0, 0], [1, 1], [1.5, 0.5], [2, 1], [0.5, 2]]);
  const a = analyze(M, S);
  assert.equal(a.verdictGas, 'own');
  assert.equal(a.courierTotal, 200);
  assert.equal(a.mixed.sent.length, 0);
});

test('un pedido muy lejos en otra dirección: la combinación lo manda con repartidor', () => {
  // Varios pedidos cerca al norte y uno a 6 km al sur: el desvío (12 km + 24 min) cuesta más que $60.
  const M = matrix([[0, 0], [0, 1], [0.5, 1.5], [-0.5, 1.2], [0, -6]]);
  const a = analyze(M, S);
  assert.deepEqual(a.mixed.sent, [4]);
  assert.ok(a.mixed.total < a.own.totalWithTime);
});

test('sin tiempo que cobrar, la gasolina sola favorece llevarlos tú', () => {
  const pts = [[0, 0], ...Array.from({ length: 15 }, (_, i) => [Math.cos(i) * (2 + i), Math.sin(i) * (2 + i)])];
  const a = analyze(matrix(pts), S);
  assert.equal(a.verdictGas, 'own');
  assert.equal(a.order.length, 15);
  assert.equal(new Set(a.order).size, 15);
});

test('enlaces de Google Maps: máximo 9 paradas intermedias por enlace', () => {
  const origin = { lat: 22.1, lng: -100.9 };
  const pts = Array.from({ length: 15 }, (_, i) => ({ lat: 22 + i / 100, lng: -101 }));
  const links = googleMapsLinks(origin, pts);
  assert.equal(links.length, 2);
  for (const l of links) {
    const wp = new URL(l).searchParams.get('waypoints');
    assert.ok(!wp || wp.split('|').length <= 9);
  }
  assert.ok(links.at(-1).includes('destination=22.1%2C-100.9'));
});

test('decodifica polilíneas de Google', () => {
  assert.deepEqual(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@'), [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
});

test('hasta 9 pedidos: un solo enlace que regresa a casa; 10 pedidos: un enlace que termina en el último', () => {
  const origin = { lat: 22.1, lng: -100.9 };
  const mk = (n) => Array.from({ length: n }, (_, i) => ({ lat: 22 + i / 100, lng: -101 }));
  const nine = googleMapsLinks(origin, mk(9));
  assert.equal(nine.length, 1);
  assert.equal(new URL(nine[0]).searchParams.get('destination'), '22.1,-100.9');
  assert.equal(new URL(nine[0]).searchParams.get('waypoints').split('|').length, 9);
  const ten = googleMapsLinks(origin, mk(10));
  assert.equal(ten.length, 1);
  assert.equal(new URL(ten[0]).searchParams.get('destination'), '22.09,-101');
});
