import { z } from "zod";

// Datos que Claude extrae de la foto de un ticket de compra.
export const TicketExtraidoSchema = z.object({
  es_ticket: z.boolean().describe("true si la imagen es un ticket/nota de compra legible"),
  comercio: z.string().describe("Nombre comercial de la tienda, ej. OXXO, Walmart, Pemex"),
  razon_social_emisor: z.string().describe("Razón social del emisor si aparece, si no cadena vacía"),
  rfc_emisor: z.string().describe("RFC del comercio si aparece, si no cadena vacía"),
  sucursal: z.string().describe("Sucursal o número de tienda/estación, si no cadena vacía"),
  fecha: z.string().describe("Fecha de compra en formato AAAA-MM-DD, si no cadena vacía"),
  hora: z.string().describe("Hora HH:MM si aparece, si no cadena vacía"),
  subtotal: z.number().describe("Subtotal en MXN, 0 si no aparece"),
  iva: z.number().describe("IVA en MXN, 0 si no aparece"),
  total: z.number().describe("Total pagado en MXN"),
  forma_pago: z.string().describe("Efectivo, tarjeta de crédito, débito, etc. Cadena vacía si no aparece"),
  portal_facturacion: z
    .string()
    .describe("URL del portal de facturación impreso en el ticket (o el portal oficial conocido del comercio). Incluye https://. Cadena vacía si no se sabe"),
  correo_facturacion: z.string().describe("Correo para solicitar factura si aparece, si no cadena vacía"),
  datos_para_portal: z
    .array(
      z.object({
        campo: z.string().describe("Nombre del dato tal como lo pide el portal, ej. 'Folio', 'No. de ticket', 'Código de facturación', 'Web ID', 'TR', 'Estación'"),
        valor: z.string(),
      })
    )
    .describe("Todos los identificadores del ticket que el portal pedirá para facturar"),
  fecha_limite: z
    .string()
    .describe("Fecha límite para facturar AAAA-MM-DD si aparece en el ticket; si no, cadena vacía"),
  notas: z.string().describe("Indicaciones de facturación impresas en el ticket u observaciones útiles, en español"),
});

export type TicketExtraido = z.infer<typeof TicketExtraidoSchema>;
