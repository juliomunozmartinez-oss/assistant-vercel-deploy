import { NextResponse } from "next/server";

// Puente hacia el robot de facturación (servicio aparte con navegador).
// Mantiene el ROBOT_TOKEN en el servidor; el navegador nunca lo ve.
export const runtime = "nodejs";

const URL_ROBOT = process.env.ROBOT_URL?.replace(/\/$/, "");
const TOKEN = process.env.ROBOT_TOKEN;
const cabeceras = () => ({ Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" });

export async function GET(req: Request) {
  if (!URL_ROBOT || !TOKEN) return NextResponse.json({ activo: false });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ activo: true });
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "id inválido" }, { status: 400 });
  try {
    const r = await fetch(`${URL_ROBOT}/trabajos/${id}`, { headers: cabeceras(), cache: "no-store" });
    return NextResponse.json(await r.json(), { status: r.status });
  } catch {
    return NextResponse.json({ error: "No se pudo contactar al robot" }, { status: 502 });
  }
}

export async function POST(req: Request) {
  if (!URL_ROBOT || !TOKEN) return NextResponse.json({ error: "El robot no está configurado (ROBOT_URL / ROBOT_TOKEN)." }, { status: 501 });
  try {
    const { ticket, perfil, credenciales } = await req.json();
    const r = await fetch(`${URL_ROBOT}/facturar`, {
      method: "POST",
      headers: cabeceras(),
      body: JSON.stringify({
        ticket: {
          comercio: ticket.comercio,
          sucursal: ticket.sucursal,
          fecha: ticket.fecha,
          hora: ticket.hora,
          total: ticket.total,
          forma_pago: ticket.forma_pago,
          rfc_emisor: ticket.rfc_emisor,
          portal_facturacion: ticket.portal_facturacion,
          datos_para_portal: ticket.datos_para_portal,
        },
        perfil,
        credenciales: credenciales ?? [],
      }),
    });
    return NextResponse.json(await r.json(), { status: r.status });
  } catch {
    return NextResponse.json({ error: "No se pudo contactar al robot" }, { status: 502 });
  }
}
