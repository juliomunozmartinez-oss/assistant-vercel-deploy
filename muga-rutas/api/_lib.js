// Utilidades compartidas por las funciones /api. Los archivos que empiezan con "_" no son rutas en Vercel.
import { timingSafeEqual } from 'node:crypto';

export function googleKey() {
  return process.env.GOOGLE_MAPS_API_KEY || '';
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Revisa método, contraseña de acceso (APP_PASSWORD, opcional) y clave de Google.
 * Devuelve true si la petición puede seguir; si no, ya respondió con el error.
 */
export function guard(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Usa POST.' });
    return false;
  }
  const pass = process.env.APP_PASSWORD;
  if (pass && !safeEqual(req.headers['x-app-password'] || '', pass)) {
    res.status(401).json({ error: 'Contraseña incorrecta.' });
    return false;
  }
  if (!googleKey()) {
    res.status(500).json({ error: 'Falta configurar GOOGLE_MAPS_API_KEY en Vercel.' });
    return false;
  }
  return true;
}

export function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try {
    return JSON.parse(req.body || '{}');
  } catch {
    return {};
  }
}

export function validPoint(p) {
  return p && Number.isFinite(+p.lat) && Number.isFinite(+p.lng) && Math.abs(+p.lat) <= 90 && Math.abs(+p.lng) <= 180;
}

export const toWaypoint = (p) => ({ waypoint: { location: { latLng: { latitude: +p.lat, longitude: +p.lng } } } });

export function sendError(res, status, message) {
  res.status(status).json({ error: message });
}
