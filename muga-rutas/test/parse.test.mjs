import test from 'node:test';
import assert from 'node:assert/strict';
import { parseOrders, extractCoords } from '../public/parse.js';

test('coordenadas desde los enlaces que manda WhatsApp', () => {
  assert.deepEqual(extractCoords('https://maps.google.com/?q=22.140412,-101.011745'), { lat: 22.140412, lng: -101.011745 });
  assert.deepEqual(extractCoords('https://maps.google.com/maps?q=22.15%2C-100.97&z=17&hl=es'), { lat: 22.15, lng: -100.97 });
  assert.deepEqual(extractCoords('https://maps.apple.com/?ll=22.1404,-101.0117&q=Ubicación'), { lat: 22.1404, lng: -101.0117 });
  assert.deepEqual(extractCoords('https://www.google.com/maps/place/x/@22.1500,-100.9700,17z/data=!3d22.1511!4d-100.9711'), { lat: 22.1511, lng: -100.9711 });
  assert.deepEqual(extractCoords('Ubicación: 22.1404, -101.0117'), { lat: 22.1404, lng: -101.0117 });
  assert.equal(extractCoords('Calle 5 de Mayo 120, Centro'), null);
});

test('bloques separados por línea en blanco', () => {
  const t = `Ana López
Av. Himno Nacional 1500, Col. Tequisquiapan

Carlos
https://maps.google.com/?q=22.1404,-101.0117

Venustiano Carranza 2000, Polanco`;
  const o = parseOrders(t);
  assert.equal(o.length, 3);
  assert.equal(o[0].name, 'Ana López');
  assert.equal(o[0].address, 'Av. Himno Nacional 1500, Col. Tequisquiapan');
  assert.equal(o[0].coords, null);
  assert.equal(o[1].name, 'Carlos');
  assert.deepEqual(o[1].coords, { lat: 22.1404, lng: -101.0117 });
  assert.equal(o[2].address, 'Venustiano Carranza 2000, Polanco');
});

test('un pedido por línea si no hay líneas en blanco', () => {
  const o = parseOrders('Calle 1 #10, Centro\nCalle 2 #20, Centro\n');
  assert.equal(o.length, 2);
});

test('chat de WhatsApp: agrupa mensajes seguidos de la misma persona', () => {
  const t = `[5/12/26, 10:01:05 a.m.] Ana López: Hola, mi dirección es
Sierra Leona 360, Lomas
[5/12/26, 10:01:40 a.m.] Ana López: Ubicación: https://maps.google.com/?q=22.1301,-101.0302
[5/12/26, 10:20:00 a.m.] Pedro Ruiz: Av. Salvador Nava 2500
[5/12/26, 10:40:00 a.m.] Pedro Ruiz: https://maps.app.goo.gl/AbCdEf123`;
  const o = parseOrders(t);
  assert.equal(o.length, 3);
  assert.equal(o[0].name, 'Ana López');
  assert.deepEqual(o[0].coords, { lat: 22.1301, lng: -101.0302 });
  assert.match(o[0].address, /Sierra Leona 360/);
  assert.equal(o[1].address, 'Av. Salvador Nava 2500');
  assert.equal(o[2].pinUrl, 'https://maps.app.goo.gl/AbCdEf123');
  assert.equal(o[2].coords, null);
});

test('chat de WhatsApp: dos pines seguidos de la misma persona son dos pedidos', () => {
  const t = `5/12/26 10:01 - Julio: https://maps.google.com/?q=22.13,-101.03
5/12/26 10:02 - Julio: https://maps.google.com/?q=22.16,-100.95`;
  assert.equal(parseOrders(t).length, 2);
});

test('ignora mensajes de multimedia omitida', () => {
  const t = `[5/12/26, 10:01:05] Ana: <Multimedia omitido>`;
  assert.equal(parseOrders(t).length, 0);
});

test('una dirección en varios renglones es un solo pedido', () => {
  const o = parseOrders(`Calle pedregal núm 19 A
Tierra blanca
78364
San Luis Potosí`);
  assert.equal(o.length, 1);
  assert.equal(o[0].address, 'Calle pedregal núm 19 A, Tierra blanca, 78364, San Luis Potosí');
  assert.equal(o[0].name, '');
});

test('varias direcciones de varios renglones sin línea en blanco', () => {
  const o = parseOrders(`Calle pedregal núm 19 A
Tierra blanca
78364
Av. Carranza 1200
Col. Tequisquiapan
https://maps.google.com/?q=22.15,-100.99
Sierra Leona 360, Lomas 2da sección`);
  assert.equal(o.length, 3);
  assert.equal(o[1].address, 'Av. Carranza 1200, Col. Tequisquiapan');
  assert.deepEqual(o[1].coords, { lat: 22.15, lng: -100.99 });
  assert.equal(o[2].address, 'Sierra Leona 360, Lomas 2da sección');
});

test('nombre, dirección y ciudad en renglones seguidos', () => {
  const o = parseOrders(`María González
Fray Diego de la Magdalena 300
Soledad de Graciano Sánchez`);
  assert.equal(o.length, 1);
  assert.equal(o[0].name, 'María González');
  assert.equal(o[0].address, 'Fray Diego de la Magdalena 300, Soledad de Graciano Sánchez');
});

test('dirección copiada con una línea en blanco entre cada renglón', () => {
  const o = parseOrders('Calle pedregal número 19 A\n\nTierra blanca\n\n78364\n\nSan Luis Potosí,');
  assert.equal(o.length, 1);
  assert.equal(o[0].address, 'Calle pedregal número 19 A, Tierra blanca, 78364, San Luis Potosí,');
});

test('dos direcciones de un renglón separadas por líneas en blanco siguen siendo dos', () => {
  const o = parseOrders('Av. Carranza 1200\n\nSierra Leona 360');
  assert.equal(o.length, 2);
});
