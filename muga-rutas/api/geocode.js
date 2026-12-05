// POST { query?: string, url?: string, lat?, lng? }
// Ubica una dirección escrita, un enlace de pin (incluidos los cortos maps.app.goo.gl) o coordenadas.
import { guard, body, googleKey, sendError, validPoint } from './_lib.js';
import { extractCoords } from '../public/parse.js';

// Rectángulo aproximado de la zona metropolitana de San Luis Potosí / Soledad, para dar preferencia.
const SLP_BOUNDS = '21.95,-101.15|22.30,-100.80';
const ALLOWED_SHORT_HOSTS = /^(maps\.app\.goo\.gl|goo\.gl|g\.co|maps\.google\.[a-z.]+|www\.google\.[a-z.]+|google\.[a-z.]+)$/i;

async function resolveShortUrl(url) {
  let current = url;
  for (let i = 0; i < 6; i++) {
    let u;
    try {
      u = new URL(current);
    } catch {
      return null;
    }
    if (u.protocol !== 'https:' || !ALLOWED_SHORT_HOSTS.test(u.hostname)) return null;
    const found = extractCoords(current);
    if (found) return found;
    const r = await fetch(current, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0' } });
    const loc = r.headers.get('location');
    if (!loc) {
      // Algunas páginas de Google traen las coordenadas en el HTML.
      if (r.ok) {
        const html = (await r.text()).slice(0, 200000);
        return extractCoords(html);
      }
      return null;
    }
    current = new URL(loc, current).toString();
  }
  return extractCoords(current);
}

async function google(params) {
  const u = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  u.searchParams.set('key', googleKey());
  u.searchParams.set('language', 'es');
  const r = await fetch(u);
  return r.json();
}

export default async function handler(req, res) {
  if (!guard(req, res)) return;
  const { query, url, lat, lng } = body(req);
  try {
    let point = validPoint({ lat, lng }) ? { lat: +lat, lng: +lng } : null;
    if (!point && url) point = await resolveShortUrl(String(url));
    if (!point && query) point = extractCoords(String(query));

    if (point) {
      // Pin exacto: solo buscamos un nombre legible para mostrar.
      const g = await google({ latlng: `${point.lat},${point.lng}` });
      const formatted = g.results?.[0]?.formatted_address || `${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}`;
      return res.json({ ...point, formatted, precision: 'PIN', partial: false });
    }

    if (!query || !String(query).trim()) return sendError(res, 400, 'No hay dirección ni pin que ubicar.');
    let q = String(query).trim().slice(0, 300);
    if (!/san luis|s\.?\s?l\.?\s?p|soledad|potos/i.test(q)) q += ', San Luis Potosí, S.L.P.';
    const g = await google({ address: q, region: 'mx', components: 'country:MX', bounds: SLP_BOUNDS });
    if (g.status === 'ZERO_RESULTS') return sendError(res, 404, 'No se encontró la dirección.');
    if (g.status !== 'OK') return sendError(res, 502, `Google respondió: ${g.status}${g.error_message ? ' – ' + g.error_message : ''}`);
    const best = g.results[0];
    return res.json({
      lat: best.geometry.location.lat,
      lng: best.geometry.location.lng,
      formatted: best.formatted_address,
      precision: best.geometry.location_type, // ROOFTOP, RANGE_INTERPOLATED, GEOMETRIC_CENTER, APPROXIMATE
      partial: !!best.partial_match,
    });
  } catch (e) {
    return sendError(res, 502, 'Error al consultar Google: ' + (e.message || e));
  }
}
