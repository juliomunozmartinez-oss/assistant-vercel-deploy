"use client";

import { useEffect, useRef, useState } from "react";
import type { TicketExtraido } from "@/lib/schema";
import {
  type Credencial,
  type Perfil,
  type Ticket,
  REGIMENES,
  USOS_CFDI,
  cargarCredenciales,
  cargarPerfil,
  cargarTickets,
  diasRestantes,
  fechaLimite,
  guardarCredenciales,
  guardarPerfil,
  guardarTickets,
} from "@/lib/storage";

type RobotRespuesta = {
  estado: "en_proceso" | "facturado" | "necesita_usuario" | "error";
  mensaje: string;
  pasos: string[];
  uuid?: string;
  captura?: string;
  archivos?: { nombre: string; base64: string }[];
};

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
  const [robotActivo, setRobotActivo] = useState(false);
  const [archivos, setArchivos] = useState<Record<string, { nombre: string; base64: string }[]>>({});
  const [capturas, setCapturas] = useState<Record<string, string>>({});
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const p = cargarPerfil();
    setPerfil(p);
    setTickets(cargarTickets());
    if (!p.rfc) setTab("perfil");
    fetch("/api/robot")
      .then((r) => r.json())
      .then((d: { activo?: boolean }) => setRobotActivo(!!d.activo))
      .catch(() => {});
  }, []);

  const actualizar = (f: (prev: Ticket[]) => Ticket[]) => {
    setTickets((prev) => {
      const lista = f(prev);
      if (!guardarTickets(lista)) setError("No se pudo guardar en este navegador (almacenamiento lleno o bloqueado).");
      return lista;
    });
  };

  const cambiar = (id: string, cambios: Partial<Ticket>) =>
    actualizar((prev) => prev.map((t) => (t.id === id ? { ...t, ...cambios } : t)));

  async function lanzarRobot(t: Ticket, p: Perfil) {
    cambiar(t.id, { robot: { id: "", estado: "en_proceso", mensaje: "Enviando al robot…", pasos: [] } });
    try {
      const res = await fetch("/api/robot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket: t, perfil: p, credenciales: cargarCredenciales() }),
      });
      const data = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !data.id) throw new Error(data.error || "El robot no respondió");
      cambiar(t.id, { robot: { id: data.id, estado: "en_proceso", mensaje: "El robot está abriendo el portal…", pasos: [] } });
    } catch (e) {
      cambiar(t.id, { robot: { id: "", estado: "error", mensaje: (e as Error).message, pasos: [] } });
    }
  }

  // Consulta el avance de los robots en curso.
  const enCurso = tickets.filter((t) => t.robot?.estado === "en_proceso" && t.robot.id).map((t) => `${t.id}:${t.robot!.id}`).join(",");
  useEffect(() => {
    if (!enCurso) return;
    const intervalo = setInterval(async () => {
      for (const par of enCurso.split(",")) {
        const [ticketId, trabajoId] = par.split(":");
        try {
          const res = await fetch(`/api/robot?id=${trabajoId}`);
          if (!res.ok) continue;
          const r = (await res.json()) as RobotRespuesta;
          setArchivos((a) => (r.archivos?.length ? { ...a, [ticketId]: r.archivos } : a));
          setCapturas((c) => (r.captura ? { ...c, [ticketId]: r.captura } : c));
          actualizar((prev) =>
            prev.map((t) =>
              t.id !== ticketId
                ? t
                : {
                    ...t,
                    estado: r.estado === "facturado" ? "facturado" : t.estado,
                    robot: { id: trabajoId, estado: r.estado, mensaje: r.mensaje, pasos: r.pasos.slice(-8), uuid: r.uuid },
                  }
            )
          );
        } catch {}
      }
    }, 4000);
    return () => clearInterval(intervalo);
  }, [enCurso]);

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
      actualizar((prev) => [...nuevos, ...prev]);
      setAbierto(nuevos[0].id);
      setFiltro("pendiente");
      if (robotActivo && perfil?.autoRobot && perfil.rfc) {
        for (const t of nuevos) if (t.portal_facturacion) lanzarRobot(t, perfil);
      }
    }
    setCargando(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  const borrar = (id: string) => {
    if (confirm("¿Eliminar este ticket?")) actualizar((prev) => prev.filter((t) => t.id !== id));
  };

  if (!perfil) return null;

  // El ticket abierto sigue visible aunque cambie de estado (p. ej. cuando el robot termina).
  const visibles = tickets.filter((t) => filtro === "todos" || t.estado === filtro || t.id === abierto);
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
          robotActivo={robotActivo}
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
                robotActivo={robotActivo}
                onRobot={() => lanzarRobot(t, perfil)}
                archivos={archivos[t.id]}
                captura={capturas[t.id]}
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
  robotActivo,
  onRobot,
  archivos,
  captura,
}: {
  t: Ticket;
  perfil: Perfil;
  abierto: boolean;
  onToggle: () => void;
  onCambiar: (c: Partial<Ticket>) => void;
  onBorrar: () => void;
  robotActivo: boolean;
  onRobot: () => void;
  archivos?: { nombre: string; base64: string }[];
  captura?: string;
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
            {t.robot?.estado === "en_proceso" ? (
              <span className="pill robot">🤖 Facturando…</span>
            ) : t.estado === "pendiente" && t.robot?.estado === "necesita_usuario" ? (
              <span className="pill urgente">🤖 Necesita tu ayuda</span>
            ) : t.estado === "facturado" ? (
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
          {robotActivo && (
            <div className={`robot-panel ${t.robot?.estado ?? ""}`}>
              {!t.robot || (t.robot.estado !== "en_proceso" && t.estado === "pendiente") ? (
                <>
                  {t.robot && <p className="robot-msg">{t.robot.estado === "error" ? "❌" : "⚠️"} {t.robot.mensaje}</p>}
                  <button
                    className="btn primario ancho"
                    disabled={!t.portal_facturacion || !perfil.rfc}
                    onClick={onRobot}
                  >
                    🤖 {t.robot ? "Reintentar con el robot" : "Facturar automáticamente"}
                  </button>
                  {!t.portal_facturacion && <p className="tenue chico">Agrega la dirección del portal abajo para usar el robot.</p>}
                </>
              ) : t.robot.estado === "en_proceso" ? (
                <>
                  <p className="robot-msg">
                    <span className="spinner chico-spin" /> {t.robot.mensaje}
                  </p>
                  {t.robot.pasos.length > 1 && (
                    <ul className="robot-pasos">
                      {t.robot.pasos.slice(0, -1).map((p, i) => (
                        <li key={i}>✓ {p}</li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <p className="robot-msg">✅ {t.robot.mensaje}{t.robot.uuid && <><br /><span className="val">UUID: {t.robot.uuid}</span></>}</p>
              )}
              {captura && t.robot && (
                <details>
                  <summary className="tenue chico">Ver pantalla del portal</summary>
                  <img className="captura" src={`data:image/jpeg;base64,${captura}`} alt="Pantalla del portal" />
                </details>
              )}
              {archivos && archivos.length > 0 && (
                <div className="acciones">
                  {archivos.map((a) => (
                    <a key={a.nombre} className="btn" download={a.nombre} href={`data:application/octet-stream;base64,${a.base64}`}>
                      ⬇️ {a.nombre}
                    </a>
                  ))}
                </div>
              )}
              {t.robot?.estado === "necesita_usuario" && <p className="tenue chico">Termina con los pasos de abajo:</p>}
            </div>
          )}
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

function PerfilForm({ perfil, robotActivo, onGuardar }: { perfil: Perfil; robotActivo: boolean; onGuardar: (p: Perfil) => void }) {
  const [p, setP] = useState(perfil);
  const [creds, setCreds] = useState<Credencial[]>(() => cargarCredenciales());
  const set = (k: keyof Perfil) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setP({ ...p, [k]: k === "rfc" || k === "nombre" ? e.target.value.toUpperCase() : e.target.value });
  const rfcValido = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(p.rfc.trim());

  return (
    <form
      className="perfil"
      onSubmit={(e) => {
        e.preventDefault();
        guardarCredenciales(creds.filter((c) => c.dominio.trim() && c.usuario.trim()));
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
      {robotActivo && (
        <>
          <label className="check">
            <input type="checkbox" checked={p.autoRobot} onChange={(e) => setP({ ...p, autoRobot: e.target.checked })} />
            Facturar automáticamente con el robot al subir cada ticket
          </label>
          <fieldset>
            <legend>Cuentas en portales (opcional)</legend>
            <p className="tenue chico">
              Algunos portales (como OXXO Gas) piden iniciar sesión. Si guardas tu cuenta, el robot la usa solo en ese sitio.
              Se guarda en este dispositivo y se envía a tu robot únicamente al facturar.
            </p>
            {creds.map((c, i) => (
              <div className="cred" key={i}>
                <input placeholder="Sitio (ej. oxxogas.com)" value={c.dominio} onChange={(e) => setCreds(creds.map((x, j) => (j === i ? { ...x, dominio: e.target.value.trim() } : x)))} />
                <input placeholder="Usuario o correo" value={c.usuario} onChange={(e) => setCreds(creds.map((x, j) => (j === i ? { ...x, usuario: e.target.value } : x)))} />
                <input type="password" placeholder="Contraseña" value={c.contrasena} onChange={(e) => setCreds(creds.map((x, j) => (j === i ? { ...x, contrasena: e.target.value } : x)))} />
                <button type="button" className="btn-mini" onClick={() => setCreds(creds.filter((_, j) => j !== i))}>
                  Quitar
                </button>
              </div>
            ))}
            <button type="button" className="btn" onClick={() => setCreds([...creds, { dominio: "", usuario: "", contrasena: "" }])}>
              + Agregar cuenta
            </button>
          </fieldset>
        </>
      )}
      <button className="btn primario" type="submit">
        Guardar
      </button>
    </form>
  );
}
