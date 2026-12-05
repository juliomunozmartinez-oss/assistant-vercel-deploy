// Simula las respuestas de Google para pruebas locales: ubica direcciones en puntos fijos
// alrededor de San Luis Potosí y mide distancias en línea recta × 1.3 a 30 km/h.
const HOME = { lat: 22.1395, lng: -100.9895 };

function hash(s) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 2 ** 32;
}

export function haversineKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });

export function installGoogleMock() {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url ?? String(input));
    if (url.hostname === 'maps.googleapis.com' && url.pathname.includes('geocode')) {
      const latlng = url.searchParams.get('latlng');
      if (latlng) return json({ status: 'OK', results: [{ formatted_address: `Punto ${latlng}` }] });
      const address = url.searchParams.get('address') || '';
      if (/nereo/i.test(address)) {
        return json({ status: 'OK', results: [{ formatted_address: 'Av. Nereo Rodríguez Barragán 220, Del Valle, SLP', geometry: { location: HOME, location_type: 'ROOFTOP' } }] });
      }
      if (/noexiste/i.test(address)) return json({ status: 'ZERO_RESULTS', results: [] });
      const ang = hash(address) * 2 * Math.PI;
      const r = 0.01 + hash(address + 'r') * 0.09; // ~1 a 10 km
      const loc = { lat: HOME.lat + r * Math.sin(ang), lng: HOME.lng + r * Math.cos(ang) };
      return json({ status: 'OK', results: [{ formatted_address: `${address} (simulada)`, geometry: { location: loc, location_type: hash(address + 'p') > 0.7 ? 'APPROXIMATE' : 'ROOFTOP' } }] });
    }
    if (url.hostname === 'routes.googleapis.com' && url.pathname.includes('computeRouteMatrix')) {
      const body = JSON.parse(init.body);
      const pt = (w) => ({ lat: w.waypoint.location.latLng.latitude, lng: w.waypoint.location.latLng.longitude });
      const out = [];
      body.origins.forEach((o, i) => body.destinations.forEach((d, j) => {
        const km = haversineKm(pt(o), pt(d)) * 1.3;
        out.push({ originIndex: i, destinationIndex: j, condition: 'ROUTE_EXISTS', distanceMeters: Math.round(km * 1000), duration: `${Math.round((km / 30) * 3600)}s` });
      }));
      return json(out);
    }
    if (url.hostname === 'routes.googleapis.com' && url.pathname.includes('computeRoutes')) {
      return json({ routes: [{ polyline: { encodedPolyline: '' }, distanceMeters: 0, duration: '0s' }] });
    }
    if (/goo\.gl$/.test(url.hostname)) {
      return new Response(null, { status: 302, headers: { location: 'https://www.google.com/maps/place/22.1500000,-100.9700000/@22.15,-100.97,17z' } });
    }
    return realFetch(input, init);
  };
}
