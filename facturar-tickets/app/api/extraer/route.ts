import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { NextResponse } from "next/server";
import { TicketExtraidoSchema } from "@/lib/schema";

export const runtime = "nodejs";
export const maxDuration = 60;

const client = new Anthropic();

const TIPOS = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type TipoImagen = (typeof TIPOS)[number];

const SYSTEM = `Eres un asistente que lee tickets de compra mexicanos para facturarlos (CFDI 4.0).
Extrae los datos exactamente como aparecen impresos; no inventes folios ni montos.
Para "portal_facturacion": usa la URL impresa en el ticket; si no está impresa pero conoces con certeza el portal oficial de autofacturación del comercio, úsalo; si no, deja cadena vacía.
En "datos_para_portal" incluye cada identificador que el portal de ese comercio suele pedir (folio, ticket, código de facturación, Web ID, número de estación, transacción, etc.).
Montos como número en pesos, sin símbolo.

Portales conocidos (úsalos si el ticket es de estos comercios):
- Walmart, Walmart Express, Bodega Aurrera, Sam's Club: https://facturacion.walmartmexico.com.mx — pide "Número de Ticket" (TC) y "# Transacción" (TR), impresos cerca del código de barras.
- OXXO (tienda): https://www4.oxxo.com:9443/facturacionElectronica-web/views/layout/inicio.do
- OXXO Gas: https://facturacion.oxxogas.com/login — requiere cuenta del cliente.`;

export async function POST(req: Request) {
  try {
    const { imagen, tipo } = (await req.json()) as { imagen?: string; tipo?: string };
    if (!imagen || !tipo || !TIPOS.includes(tipo as TipoImagen)) {
      return NextResponse.json({ error: "Envía una imagen JPG, PNG o WEBP." }, { status: 400 });
    }

    const response = await client.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      output_config: { effort: "low", format: zodOutputFormat(TicketExtraidoSchema) },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: tipo as TipoImagen, data: imagen } },
            { type: "text", text: "Extrae los datos de facturación de este ticket." },
          ],
        },
      ],
    });

    if (response.stop_reason === "refusal" || !response.parsed_output) {
      return NextResponse.json({ error: "No se pudo leer el ticket. Intenta con una foto más clara." }, { status: 422 });
    }
    if (!response.parsed_output.es_ticket) {
      return NextResponse.json({ error: "La imagen no parece un ticket de compra." }, { status: 422 });
    }
    return NextResponse.json({ ticket: response.parsed_output });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      return NextResponse.json({ error: "Falta configurar ANTHROPIC_API_KEY en el servidor." }, { status: 500 });
    }
    if (err instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: "Demasiadas solicitudes, intenta en un momento." }, { status: 429 });
    }
    if (err instanceof Anthropic.APIError) {
      return NextResponse.json({ error: `Error del servicio de lectura (${err.status ?? "red"}).` }, { status: 502 });
    }
    console.error(err);
    return NextResponse.json({ error: "Error inesperado." }, { status: 500 });
  }
}
