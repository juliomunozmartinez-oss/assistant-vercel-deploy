"use client";

import { useEffect, useRef, useState } from "react";
import type { TicketExtraido } from "@/lib/schema";
import {
  type Perfil,
  type Ticket,
  REGIMENES,
  USOS_CFDI,
  cargarPerfil,
  cargarTickets,
  diasRestantes,
  fechaLimite,
  guardarPerfil,
  guardarTickets,
} from "@/lib/storage";

const pesos = (n: number) => n.toLocaleString("es-MX", { style: "currency", currency: "MXN" });

/** Reduce la imagen en el navegador para no exceder el límite de subida. */
async function redimensionar(file: File, max: number, calidad: number): Promise<string> {
  const bmp = await createImageBitmap(file);
  const escala = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * escala);
  c.height = Math.round(bmp.height * escala);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", calidad);
}

function Copiar({ texto, etiqueta = "Copiar" }: { texto: string; etiqueta?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      className="btn-mini"
      disabled={!texto}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          setOk(true);
          setTimeout(() => setOk(false), 1200);
        } catch {}
      }}
    >
      {ok ? "✓ Copiado" : etiqueta}
    </button>
  );
}

function Fila({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="fila">
      <div>
        <div className="etq">{etiqueta}</div>
        <div className="val">{valor || <span className="tenue">—</span>}</div>
      </div>
      <Copiar texto={valor} />
    </div>
  );
}

export default function Home() {
  const [tab, setTab] = useState<"tickets" | "perfil">("tickets");
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [filtro, setFiltro] = useState<"pendiente" | "facturado" | "todos">("pendiente");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const p = cargarPerfil();
    setPerfil(p);
    setTickets(cargarTickets());
    if (!p.rfc) setTab("perfil");
  }, []);

  const actualizar = (lista: Ticket[]) => {
    setTickets(lista);
    if (!guardarTickets(lista)) setError("No se pudo guardar en este navegador (almacenamiento lleno o bloqueado).");
  };

  async function subir(files: FileList | null) {
    if (!files?.length) return;
    setError("");
    setCargando(true);
    const nuevos: Ticket[] = [];
    for (const file of Array.from(files)) {
      try {
        const grande = await redimensionar(file, 1600, 0.85);
        const miniatura = await redimensionar(file, 360, 0.6);
        const res = await fetch("/api/extraer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imagen: grande.split(",")[1], tipo: "image/jpeg" }),
        });
        const data = (await res.json()) as { ticket?: TicketExtraido; error?: string };
        if (!res.ok || !data.ticket) throw new Error(data.error || "Error al leer el ticket");
        nuevos.push({
          ...data.ticket,
          id: crypto.randomUUID(),
          creado: new Date().toISOString(),
          miniatura,
          estado: "pendiente",
        });
      } catch (e) {
        setError(`${file.name}: ${(e as Error).message}`);
      }
    }
    if (nuevos.length) {
      actualizar([...nuevos, ...tickets]);
      setAbierto(nuevos[0].id);
      setFiltro("pendiente");
    }
    setCargando(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  const cambiar = (id: string, cambios: Partial<Ticket>) =>
    actualizar(tickets.map((t) => (t.id === id ? { ...t, ...cambios } : t)));

  const borrar = (id: string) => {
    if (confirm("¿Eliminar este ticket?")) actualizar(tickets.filter((t) => t.id !== id));
  };

  if (!perfil) return null;

  const visibles = tickets.filter((t) => filtro === "todos" || t.estado === filtro);
  const pendientes = tickets.filter((t) => t.estado === "pendiente");
  const porFacturar = pendientes.reduce((s, t) => s + (t.total || 0), 0);

  return (
    <main>
      <header>
        <h1>🧾 Facturar Tickets</h1>
        <nav>
          <button className={tab === "tickets" ? "activo" : ""} onClick={() => setTab("tickets")}>
            Tickets {pendientes.length > 0 && <span className="badge">{pendientes.length}</span>}
          </button>
          <button className={tab === "perfil" ? "activo" : ""} onClick={() => setTab("perfil")}>
            Mis datos fiscales
          </button>
        </nav>
      </header>

      {tab === "perfil" && (
        <PerfilForm
          perfil={perfil}
          onGuardar={(p) => {
            setPerfil(p);
            guardarPerfil(p);
            setTab("tickets");
          }}
        />
      )}

      {tab === "tickets" && (
        <>
          {!perfil.rfc && (
            <div className="aviso">
              Primero captura tus <a onClick={() => setTab("perfil")}>datos fiscales</a> para tenerlos a la mano al facturar.
            </div>
          )}

          <label className={`subir ${cargando ? "ocupado" : ""}`}>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              disabled={cargando}
              onChange={(e) => subir(e.target.files)}
            />
            {cargando ? (
              <>
                <span className="spinner" /> Leyendo ticket…
              </>
            ) : (
              <>📷 Tomar foto o subir ticket</>
            )}
          </label>
          {error && <div className="error">{error}</div>}

          <div className="resumen">
            <div>
              <b>{pendientes.length}</b> por facturar · <b>{pesos(porFacturar)}</b>
            </div>
            <select value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)}>
              <option value="pendiente">Pendientes</option>
              <option value="facturado">Facturados</option>
              <option value="todos">Todos</option>
            </select>
          </div>

          {visibles.length === 0 && (
            <p className="vacio">
              {tickets.length === 0
                ? "Aún no tienes tickets. Toma una foto de tu primer ticket de compra."
                : "No hay tickets en esta vista."}
            </p>
          )}

          <ul className="lista">
            {visibles.map((t) => (
              <TicketCard
                key={t.id}
                t={t}
                perfil={perfil}
                abierto={abierto === t.id}
                onToggle={() => setAbierto(abierto === t.id ? null : t.id)}
                onCambiar={(c) => cambiar(t.id, c)}
                onBorrar={() => borrar(t.id)}
              />
            ))}
          </ul>
        </>
      )}
    </main>
  );
}

function TicketCard({
  t,
  perfil,
  abierto,
  onToggle,
  onCambiar,
  onBorrar,
}: {
  t: Ticket;
  perfil: Perfil;
  abierto: boolean;
  onToggle: () => void;
  onCambiar: (c: Partial<Ticket>) => void;
  onBorrar: () => void;
}) {
  const lim = fechaLimite(t);
  const dias = diasRestantes(lim.fecha);
  const urgencia = t.estado === "facturado" ? "ok" : dias === null ? "" : dias < 0 ? "vencido" : dias <= 3 ? "urgente" : "";

  const regimen = REGIMENES.find(([k]) => k === perfil.regimen)?.[1] ?? perfil.regimen;
  const uso = USOS_CFDI.find(([k]) => k === perfil.usoCfdi)?.[1] ?? perfil.usoCfdi;

  const cuerpoCorreo = [
    `Buen día, solicito la factura (CFDI 4.0) de la siguiente compra:`,
    ``,
    `Comercio: ${t.comercio}${t.sucursal ? " – " + t.sucursal : ""}`,
    `Fecha: ${t.fecha} ${t.hora}`,
    `Total: ${pesos(t.total)}`,
    ...t.datos_para_portal.map((d) => `${d.campo}: ${d.valor}`),
    ``,
    `Mis datos fiscales:`,
    `RFC: ${perfil.rfc}`,
    `Nombre / Razón social: ${perfil.nombre}`,
    `Régimen fiscal: ${regimen}`,
    `Código postal: ${perfil.cp}`,
    `Uso de CFDI: ${uso}`,
    `Forma de pago: ${t.forma_pago}`,
    `Enviar a: ${perfil.correo}`,
    ``,
    `Adjunto foto del ticket. Gracias.`,
  ].join("\n");

  return (
    <li className={`card ${urgencia}`}>
      <button className="card-head" onClick={onToggle}>
        <img src={t.miniatura} alt="" />
        <div className="card-info">
          <div className="comercio">{t.comercio || "Comercio sin nombre"}</div>
          <div className="tenue">
            {t.fecha || "sin fecha"}
            {t.sucursal && ` · ${t.sucursal}`}
          </div>
          <div className="estado">
            {t.estado === "facturado" ? (
              <span className="pill ok">Facturado</span>
            ) : dias === null ? (
              <span className="pill">Pendiente</span>
            ) : dias < 0 ? (
              <span className="pill vencido">Venció {lim.fecha}</span>
            ) : (
              <span className={`pill ${dias <= 3 ? "urgente" : ""}`}>
                {dias === 0 ? "Vence hoy" : `${dias} día${dias === 1 ? "" : "s"} para facturar`}
                {lim.estimada && "*"}
              </span>
            )}
          </div>
        </div>
        <div className="total">{pesos(t.total)}</div>
      </button>

      {abierto && (
        <div className="detalle">
          <ol className="pasos">
            <li>
              <b>Abre el portal del comercio</b>
              <div className="portal">
                <input
                  value={t.portal_facturacion}
                  placeholder="https://… (no venía en el ticket)"
                  onChange={(e) => onCambiar({ portal_facturacion: e.target.value })}
                />
                <a
                  className={`btn ${t.portal_facturacion ? "" : "deshabilitado"}`}
                  href={t.portal_facturacion ? (t.portal_facturacion.startsWith("http") ? t.portal_facturacion : "https://" + t.portal_facturacion) : undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Abrir portal ↗
                </a>
              </div>
              {!t.portal_facturacion && (
                <a
                  className="link"
                  href={`https://www.google.com/search?q=${encodeURIComponent(`${t.comercio} facturación electrónica portal`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Buscar portal de {t.comercio}
                </a>
              )}
            </li>
            <li>
              <b>Copia los datos del ticket</b>
              {t.datos_para_portal.map((d, i) => (
                <Fila key={i} etiqueta={d.campo} valor={d.valor} />
              ))}
              <Fila etiqueta="Fecha de compra" valor={t.fecha} />
              <Fila etiqueta="Total" valor={t.total.toFixed(2)} />
              {t.rfc_emisor && <Fila etiqueta="RFC del comercio" valor={t.rfc_emisor} />}
              {t.forma_pago && <Fila etiqueta="Forma de pago" valor={t.forma_pago} />}
            </li>
            <li>
              <b>Copia tus datos fiscales</b>
              <Fila etiqueta="RFC" valor={perfil.rfc} />
              <Fila etiqueta="Nombre / Razón social" valor={perfil.nombre} />
              <Fila etiqueta="Código postal fiscal" valor={perfil.cp} />
              <Fila etiqueta="Régimen fiscal" valor={regimen} />
              <Fila etiqueta="Uso de CFDI" valor={uso} />
              <Fila etiqueta="Correo" valor={perfil.correo} />
            </li>
          </ol>

          {t.notas && <p className="notas">💡 {t.notas}</p>}
          {lim.estimada && t.estado === "pendiente" && (
            <p className="tenue chico">* Fecha límite estimada: la mayoría de los comercios solo facturan dentro del mes de la compra.</p>
          )}

          <div className="acciones">
            {t.estado === "pendiente" ? (
              <button className="btn primario" onClick={() => onCambiar({ estado: "facturado" })}>
                ✓ Ya lo facturé
              </button>
            ) : (
              <button className="btn" onClick={() => onCambiar({ estado: "pendiente" })}>
                Regresar a pendiente
              </button>
            )}
            {t.correo_facturacion && (
              <a
                className="btn"
                href={`mailto:${t.correo_facturacion}?subject=${encodeURIComponent("Solicitud de factura – " + t.comercio)}&body=${encodeURIComponent(cuerpoCorreo)}`}
              >
                ✉️ Pedir por correo
              </a>
            )}
            <Copiar texto={cuerpoCorreo} etiqueta="📋 Copiar todo" />
            <button className="btn peligro" onClick={onBorrar}>
              Eliminar
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function PerfilForm({ perfil, onGuardar }: { perfil: Perfil; onGuardar: (p: Perfil) => void }) {
  const [p, setP] = useState(perfil);
  const set = (k: keyof Perfil) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setP({ ...p, [k]: k === "rfc" || k === "nombre" ? e.target.value.toUpperCase() : e.target.value });
  const rfcValido = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(p.rfc.trim());

  return (
    <form
      className="perfil"
      onSubmit={(e) => {
        e.preventDefault();
        onGuardar({ ...p, rfc: p.rfc.trim(), nombre: p.nombre.trim() });
      }}
    >
      <p className="tenue">
        Captúralos tal como aparecen en tu Constancia de Situación Fiscal. Se guardan solo en este dispositivo.
      </p>
      <label>
        RFC
        <input value={p.rfc} onChange={set("rfc")} required maxLength={13} placeholder="XAXX010101000" />
        {p.rfc && !rfcValido && <span className="error-campo">Revisa el formato del RFC</span>}
      </label>
      <label>
        Nombre o razón social (sin régimen societario, ej. sin “S.A. de C.V.”)
        <input value={p.nombre} onChange={set("nombre")} required />
      </label>
      <label>
        Código postal del domicilio fiscal
        <input value={p.cp} onChange={set("cp")} required inputMode="numeric" pattern="\d{5}" maxLength={5} />
      </label>
      <label>
        Régimen fiscal
        <select value={p.regimen} onChange={set("regimen")} required>
          <option value="">Selecciona…</option>
          {REGIMENES.map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label>
        Uso de CFDI
        <select value={p.usoCfdi} onChange={set("usoCfdi")}>
          {USOS_CFDI.map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label>
        Correo donde recibir las facturas
        <input type="email" value={p.correo} onChange={set("correo")} required />
      </label>
      <button className="btn primario" type="submit">
        Guardar
      </button>
    </form>
  );
}
