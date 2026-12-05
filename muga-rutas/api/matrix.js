// POST { points: [{lat,lng}, ...] }  (el primero es el domicilio)
// Devuelve { km: NxN, sec: NxN } por calles, con la API Routes de Google (computeRouteMatrix).
import { guard, body, googleKey, sendError, validPoint, toWaypoint } from './_lib.js';

const MAX_POINTS = 26; // domicilio + 25 pedidos
const MAX_ELEMENTS = 625; // límite de Google por petición

export default async function handler(req, res) {
  if (!guard(req, res)) return;
  const { points } = body(req);
  if (!Array.isArray(points) || points.length < 2) return sendError(res, 400, 'Se necesitan al menos 2 puntos.');
  if (points.length > MAX_POINTS) return sendError(res, 400, `Máximo ${MAX_POINTS - 1} pedidos por corrida.`);
  if (!points.every(validPoint)) return sendError(res, 400, 'Hay puntos sin ubicación válida.');

  const n = points.length;
  const km = Array.from({ length: n }, () => new Array(n).fill(0));
  const sec = Array.from({ length: n }, () => new Array(n).fill(0));
  const rowsPerCall = Math.max(1, Math.floor(MAX_ELEMENTS / n));
  const destinations = points.map(toWaypoint);

  try {
    for (let start = 0; start < n; start += rowsPerCall) {
      const origins = points.slice(start, start + rowsPerCall).map(toWaypoint);
      const r = await fetch('https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': googleKey(),
          'X-Goog-FieldMask': 'originIndex,destinationIndex,status,condition,distanceMeters,duration',
        },
        body: JSON.stringify({ origins, destinations, travelMode: 'DRIVE', routingPreference: 'TRAFFIC_UNAWARE' }),
      });
      const data = await r.json();
      if (!r.ok || !Array.isArray(data)) {
        const msg = data?.error?.message || data?.[0]?.error?.message || `HTTP ${r.status}`;
        return sendError(res, 502, 'Google Routes: ' + msg);
      }
      for (const el of data) {
        const i = start + (el.originIndex ?? 0);
        const j = el.destinationIndex ?? 0;
        if (i === j) continue;
        if (el.condition && el.condition !== 'ROUTE_EXISTS') {
          return sendError(res, 422, `No hay ruta en coche entre el punto ${i} y el ${j}. Revisa la ubicación.`);
        }
        km[i][j] = (el.distanceMeters || 0) / 1000;
        sec[i][j] = parseInt(String(el.duration || '0s'), 10) || 0;
      }
    }
    return res.json({ km, sec });
  } catch (e) {
    return sendError(res, 502, 'Error al consultar Google: ' + (e.message || e));
  }
}
