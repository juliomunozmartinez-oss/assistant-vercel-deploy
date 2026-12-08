// Convierte el texto pegado desde WhatsApp en una lista de pedidos.

// "[5/12/26, 10:32:11 a.m.] Ana López: ..."  o  "5/12/26 10:32 - Ana López: ..."
const WA_PREFIX =
  /^\s*\[?(\d{1,2}\/\d{1,2}\/\d{2,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?)\s*([ap]\.?\s?m\.?)?\]?\s*(?:-\s*)?([^:\n]{1,60}?):\s*/i;

const URL_RE = /https?:\/\/[^\s<>"]+/gi;

const SHORT_MAP_HOSTS = /(^|\.)(goo\.gl|maps\.app\.goo\.gl|g\.co)$/i;

function validCoords(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
}

/** Busca coordenadas en un enlace de mapas o texto ("22.15,-100.98"). */
export function extractCoords(text) {
  if (!text) return null;
  let s = String(text);
  try {
    s = decodeURIComponent(s);
  } catch {
    /* texto con % sueltos: se usa tal cual */
  }
  const patterns = [
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/, // datos internos de Google Maps
    /[?&](?:q|query|ll|sll|daddr|destination|center)=(?:loc:)?\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/i,
    /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/,
    /\/(?:search|place|dir)\/(?:[^/]*\/)?(-?\d{1,2}\.\d+),\+?\s*(-?\d{1,3}\.\d+)/i,
    /(?:^|[^\d.])(-?\d{1,2}\.\d{4,})\s*,\s*(-?\d{1,3}\.\d{4,})(?![\d.])/,
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (m) {
      const lat = parseFloat(m[1]);
      const lng = parseFloat(m[2]);
      if (validCoords(lat, lng)) return { lat, lng };
    }
  }
  return null;
}

export function isShortMapUrl(url) {
  try {
    const u = new URL(url);
    return SHORT_MAP_HOSTS.test(u.hostname) || (/google\./i.test(u.hostname) && /\/maps/.test(u.pathname) && !extractCoords(url));
  } catch {
    return false;
  }
}

function isMapUrl(url) {
  try {
    const u = new URL(url);
    return /google\.|goo\.gl|g\.co|apple\.com|waze\.com|openstreetmap|here\.com/i.test(u.hostname);
  } catch {
    return false;
  }
}

function msgMinutes(date, time, ampm) {
  const [d, mo, y] = date.split('/').map(Number);
  let [h, mi] = time.split(':').map(Number);
  if (ampm) {
    const pm = /^p/i.test(ampm);
    if (pm && h < 12) h += 12;
    if (!pm && h === 12) h = 0;
  }
  if (![d, mo, y, h, mi].every(Number.isFinite)) return null;
  return ((y * 400 + mo * 32 + d) * 24 + h) * 60 + mi;
}

function hasPin(text) {
  const urls = String(text).match(URL_RE) || [];
  return urls.some(isMapUrl) || !!extractCoords(text);
}

const NOISE =/^(<multimedia omitido>|<media omitted>|imagen omitida|ubicaci[oó]n( en tiempo real)?( compartida)?:?|location:?|este mensaje fue eliminado|se elimin[oó] este mensaje)$/i;

/** Convierte un bloque de líneas en un pedido. */
function toOrder(lines, sender) {
  const urls = [];
  const textLines = [];
  for (const raw of lines) {
    const line = raw.replace(URL_RE, (u) => {
      urls.push(u.replace(/[),.;]+$/, ''));
      return ' ';
    }).trim();
    if (line && !NOISE.test(line)) textLines.push(line.replace(/^ubicaci[oó]n:\s*/i, ''));
  }
  const mapUrls = urls.filter(isMapUrl);
  let coords = null;
  for (const u of mapUrls) {
    coords = extractCoords(u);
    if (coords) break;
  }
  if (!coords) {
    for (const t of textLines) {
      coords = extractCoords(t);
      if (coords) break;
    }
  }
  const pendingUrl = !coords ? mapUrls.find(isShortMapUrl) || null : null;

  // Si la primera línea es corta y sin números, suele ser el nombre del cliente.
  let name = sender || '';
  let addrLines = textLines.filter((t) => !(coords && extractCoords(t)));
  const hasPinOnly = !!(coords || pendingUrl || mapUrls.length);
  if (!name && (addrLines.length > 1 || hasPinOnly) && addrLines.length && addrLines[0].length <= 40 && !/\d/.test(addrLines[0])) {
    name = addrLines[0];
    addrLines = addrLines.slice(1);
  }
  const address = addrLines.join(', ').replace(/\s+/g, ' ').replace(/,\s*,/g, ',').trim();
  if (!address && !coords && !pendingUrl) return null;
  return { name, address, coords, pinUrl: pendingUrl || mapUrls[0] || null, raw: lines.join('\n') };
}

// Renglones que continúan una dirección: colonia, código postal, ciudad, referencias.
const CONTINUATION = /^\s*(col\.?|colonia|fracc?\.?|fraccionamiento|barrio|b[°o]\.?|c\.?\s?p\.?|c[oó]digo|entre|esquina|esq\.?|ref(erencia)?s?\.?|int(erior)?\.?|depto\.?|departamento|piso|manzana|mz\.?|lote|lt\.?|san luis|soledad|s\.?\s?l\.?\s?p)\b/i;
const STREET_WORD = /^\s*(calle|c\.|av\.?|avenida|blvd\.?|boulevard|bulevar|privada|priv\.?|prol\.?|prolongaci[oó]n|cerrada|cda\.?|circuito|cto\.?|andador|carretera|carr\.?|camino|callej[oó]n|retorno|paseo|calzada|calz\.?|eje)\s/i;
// Palabras y luego un número de casa (no un código postal): "Pedregal núm 19 A", "Av. Carranza 1200".
const HOUSE_NUMBER = /\p{L}{3,}[^\d]*?\s(?:#\s*|n[uú]m(?:ero)?\.?\s*|no\.?\s*)?\d{1,4}(?:\s*[a-z])?\b/iu;

function startsAddress(line) {
  if (CONTINUATION.test(line)) return false;
  const text = line.replace(URL_RE, ' ');
  return STREET_WORD.test(text) || HOUSE_NUMBER.test(text);
}

/**
 * Sin líneas en blanco: junta los renglones de una misma dirección (calle, colonia, CP, ciudad)
 * y abre un pedido nuevo cuando aparece otra calle con número u otro pin.
 */
function groupLines(lines) {
  const groups = [];
  let cur = null;
  for (const l of lines) {
    const pin = hasPin(l);
    const street = !pin && startsAddress(l);
    const isNew = !cur || (street && (cur.street || cur.pin)) || (pin && cur.pin);
    if (isNew) {
      cur = { lines: [], street: false, pin: false };
      groups.push(cur);
    }
    cur.lines.push(l);
    cur.street ||= street;
    cur.pin ||= pin;
  }
  return groups.map((g) => g.lines);
}

function onlySingleLineBlocks(lines) {
  let run = 0;
  for (const l of lines) {
    if (l.trim()) {
      run += 1;
      if (run > 1) return false;
    } else run = 0;
  }
  return true;
}

/**
 * Separa el texto en pedidos:
 *  - Chat de WhatsApp con fecha y nombre: agrupa mensajes seguidos de la misma persona.
 *  - Pedidos separados por una línea en blanco: un pedido por bloque.
 *  - Si no hay líneas en blanco: agrupa los renglones de cada dirección (ver groupLines).
 */
export function parseOrders(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const hasWa = lines.some((l) => WA_PREFIX.test(l));
  const blocks = [];

  if (hasWa) {
    // Mensajes seguidos de la misma persona, con menos de 5 minutos entre ellos, son el mismo
    // pedido (p. ej. nombre, luego dirección, luego pin). Un segundo pin abre un pedido nuevo.
    let cur = null;
    for (const l of lines) {
      const m = l.match(WA_PREFIX);
      if (m) {
        const sender = m[4].trim();
        const rest = l.slice(m[0].length);
        const when = msgMinutes(m[1], m[2], m[3]);
        const isPin = hasPin(rest);
        const sameGroup =
          cur && cur.sender === sender && when != null && cur.when != null &&
          Math.abs(when - cur.when) <= 5 && !(isPin && cur.pin);
        if (!sameGroup) {
          cur = { sender, lines: [], when, pin: false };
          blocks.push(cur);
        }
        cur.when = when;
        cur.pin = cur.pin || isPin;
        cur.lines.push(rest);
      } else if (cur) {
        if (l.trim()) cur.lines.push(l); // continuación de un mensaje de varias líneas
      }
    }
  } else {
    const nonEmpty = lines.filter((l) => l.trim());
    // Algunos teléfonos copian con una línea en blanco entre cada renglón. Si todos los
    // bloques son de un solo renglón, las líneas en blanco no separan pedidos.
    const hasBlank = /\n\s*\n/.test(String(text).trim()) && !onlySingleLineBlocks(lines);
    if (!hasBlank) {
      for (const g of groupLines(nonEmpty)) blocks.push({ sender: '', lines: g });
    } else {
      let cur = [];
      for (const l of lines) {
        if (l.trim()) cur.push(l);
        else if (cur.length) {
          blocks.push({ sender: '', lines: cur });
          cur = [];
        }
      }
      if (cur.length) blocks.push({ sender: '', lines: cur });
    }
  }

  return blocks.map((b) => toOrder(b.lines, b.sender)).filter(Boolean);
}
