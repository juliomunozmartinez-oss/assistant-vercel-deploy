import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { iniciarTrabajo, obtenerTrabajo } from "./agente.js";

const TOKEN = process.env.ROBOT_TOKEN ?? "";
const PORT = Number(process.env.PORT ?? 8080);
if (TOKEN.length < 16) {
  console.error("Define ROBOT_TOKEN (mínimo 16 caracteres).");
  process.exit(1);
}

const Entrada = z.object({
  ticket: z.object({
    comercio: z.string(),
    sucursal: z.string().optional(),
    fecha: z.string(),
    hora: z.string().optional(),
    total: z.number(),
    forma_pago: z.string().optional(),
    rfc_emisor: z.string().optional(),
    portal_facturacion: z.string().min(4),
    datos_para_portal: z.array(z.object({ campo: z.string(), valor: z.string() })),
  }),
  perfil: z.object({ rfc: z.string(), nombre: z.string(), regimen: z.string(), cp: z.string(), usoCfdi: z.string(), correo: z.string() }),
  credenciales: z.array(z.object({ dominio: z.string(), usuario: z.string(), contrasena: z.string() })).default([]),
});

function autorizado(req: IncomingMessage) {
  const h = Buffer.from(req.headers.authorization ?? "");
  const esperado = Buffer.from(`Bearer ${TOKEN}`);
  return h.length === esperado.length && timingSafeEqual(h, esperado);
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

async function leerCuerpo(req: IncomingMessage): Promise<unknown> {
  let datos = "";
  for await (const parte of req) {
    datos += parte;
    if (datos.length > 1_000_000) throw new Error("Cuerpo demasiado grande");
  }
  return JSON.parse(datos);
}

let activos = 0;
const MAX_ACTIVOS = Number(process.env.MAX_ACTIVOS ?? 2);

createServer(async (req, res) => {
  try {
    if (req.url === "/salud") return json(res, 200, { ok: true });
    if (!autorizado(req)) return json(res, 401, { error: "No autorizado" });

    if (req.method === "POST" && req.url === "/facturar") {
      if (activos >= MAX_ACTIVOS) return json(res, 429, { error: "El robot está ocupado, intenta en un momento." });
      const p = Entrada.safeParse(await leerCuerpo(req));
      if (!p.success) return json(res, 400, { error: "Datos inválidos", detalle: p.error.issues.slice(0, 5) });
      activos++;
      const t = iniciarTrabajo(p.data.ticket, p.data.perfil, p.data.credenciales);
      const liberar = setInterval(() => {
        if (obtenerTrabajo(t.id)?.estado !== "en_proceso") {
          activos--;
          clearInterval(liberar);
        }
      }, 1000);
      return json(res, 202, { id: t.id });
    }

    const m = req.url?.match(/^\/trabajos\/([0-9a-f-]{36})$/);
    if (req.method === "GET" && m) {
      const t = obtenerTrabajo(m[1]);
      return t ? json(res, 200, t) : json(res, 404, { error: "No existe" });
    }
    json(res, 404, { error: "Ruta no encontrada" });
  } catch (e) {
    json(res, 400, { error: (e as Error).message });
  }
}).listen(PORT, () => console.log(`Robot de facturación escuchando en :${PORT}`));
