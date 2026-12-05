// POST { points: [{lat,lng}, ...] } en el orden de visita, empezando y terminando en el domicilio.
// Devuelve la línea de la ruta para dibujarla en el mapa.
import { guard, body, googleKey, sendError, validPoint, toWaypoint } from './_lib.js';

export default async function handler(req, res) {
  if (!guard(req, res)) return;
  const { points } = body(req);
  if (!Array.isArray(points) || points.length < 2 || points.length > 27 || !points.every(validPoint)) {
    return sendError(res, 400, 'Puntos inválidos.');
  }
  const [origin, ...rest] = points.map(toWaypoint);
  const destination = rest.pop();
  try {
    const r = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': googleKey(),
        'X-Goog-FieldMask': 'routes.polyline.encodedPolyline,routes.distanceMeters,routes.duration',
      },
      body: JSON.stringify({ origin: origin.waypoint, destination: destination.waypoint, intermediates: rest.map((w) => w.waypoint), travelMode: 'DRIVE' }),
    });
    const data = await r.json();
    if (!r.ok) return sendError(res, 502, 'Google Routes: ' + (data?.error?.message || `HTTP ${r.status}`));
    const route = data.routes?.[0];
    if (!route) return sendError(res, 404, 'Google no devolvió ruta.');
    return res.json({ polyline: route.polyline?.encodedPolyline || '', km: (route.distanceMeters || 0) / 1000 });
  } catch (e) {
    return sendError(res, 502, 'Error al consultar Google: ' + (e.message || e));
  }
}
