import type { Page } from "playwright";

export type Elemento = {
  ref: number;
  tipo: string;
  etiqueta: string;
  valor: string;
  opciones?: string[];
};

/**
 * Marca los elementos interactivos visibles con data-ft-ref y devuelve una
 * descripción compacta de la página para que el modelo decida qué hacer.
 */
export async function describirPagina(page: Page): Promise<string> {
  const datos = await page.evaluate(() => {
    const visible = (el: Element) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    };
    const etiquetaDe = (el: HTMLElement): string => {
      const id = el.getAttribute("id");
      const porFor = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent : "";
      const padre = el.closest("label")?.textContent;
      const tag = el.tagName.toLowerCase();
      const textoPropio = tag === "a" || tag === "button" || el.getAttribute("role") ? el.innerText : "";
      return (
        textoPropio ||
        el.getAttribute("aria-label") ||
        porFor ||
        padre ||
        el.getAttribute("placeholder") ||
        el.getAttribute("title") ||
        (el as HTMLInputElement).name ||
        el.innerText ||
        (el as HTMLInputElement).value ||
        ""
      )
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 80);
    };
    document.querySelectorAll("[data-ft-ref]").forEach((e) => e.removeAttribute("data-ft-ref"));
    const sel = "input:not([type=hidden]),select,textarea,button,a[href],[role=button],[role=link],[role=checkbox],[role=radio],[role=option],[role=tab]";
    const elementos: { ref: number; tipo: string; etiqueta: string; valor: string; opciones?: string[] }[] = [];
    let i = 0;
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
      if (!visible(el) || (el as HTMLInputElement).disabled) continue;
      if (i >= 150) break;
      el.setAttribute("data-ft-ref", String(++i));
      const tag = el.tagName.toLowerCase();
      const tipo = tag === "input" ? `input:${(el as HTMLInputElement).type}` : tag;
      let valor = "";
      if (tag === "input" || tag === "textarea") {
        const inp = el as HTMLInputElement;
        valor = inp.type === "password" ? (inp.value ? "••••" : "") : inp.type === "checkbox" || inp.type === "radio" ? (inp.checked ? "marcado" : "") : inp.value;
      }
      const opciones = tag === "select" ? Array.from((el as HTMLSelectElement).options).map((o) => o.text.trim()).slice(0, 60) : undefined;
      if (tag === "select") valor = (el as HTMLSelectElement).selectedOptions[0]?.text.trim() ?? "";
      elementos.push({ ref: i, tipo, etiqueta: etiquetaDe(el), valor: valor.slice(0, 80), opciones });
    }
    const captcha = !!document.querySelector(
      'iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"], .g-recaptcha, .h-captcha, .cf-turnstile, img[src*="captcha" i], input[name*="captcha" i]'
    );
    const texto = document.body.innerText.replace(/\n{2,}/g, "\n").slice(0, 3500);
    return { elementos, captcha, texto };
  });

  const lineas = datos.elementos.map(
    (e) => `[${e.ref}] ${e.tipo} "${e.etiqueta}"${e.valor ? ` = "${e.valor}"` : ""}${e.opciones ? ` opciones: ${e.opciones.join(" | ")}` : ""}`
  );
  return [
    `URL: ${page.url()}`,
    `Título: ${await page.title()}`,
    datos.captcha ? "⚠️ SE DETECTÓ UN CAPTCHA EN LA PÁGINA" : "",
    "",
    "Elementos interactivos:",
    ...lineas,
    "",
    "Texto visible:",
    datos.texto,
  ]
    .filter((l, i) => l !== "" || i > 2)
    .join("\n");
}

export function localizar(page: Page, ref: number) {
  return page.locator(`[data-ft-ref="${ref}"]`).first();
}

/** Dominio registrable aproximado (ej. facturacion.oxxogas.com -> oxxogas.com, x.gob.mx -> x.gob.mx). */
export function dominioBase(host: string): string {
  const partes = host.toLowerCase().split(".");
  const sld2 = ["com.mx", "gob.mx", "org.mx", "net.mx", "edu.mx", "com.br", "co.uk"];
  const ult2 = partes.slice(-2).join(".");
  return sld2.includes(ult2) ? partes.slice(-3).join(".") : ult2;
}
