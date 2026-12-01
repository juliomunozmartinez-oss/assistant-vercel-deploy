import type { TicketExtraido } from "./schema";

export type Perfil = {
  rfc: string;
  nombre: string;
  regimen: string;
  cp: string;
  usoCfdi: string;
  correo: string;
  autoRobot: boolean;
};

export type Credencial = { dominio: string; usuario: string; contrasena: string };

export type RobotEstado = {
  id: string;
  estado: "en_proceso" | "facturado" | "necesita_usuario" | "error";
  mensaje: string;
  pasos: string[];
  uuid?: string;
};

export type Estado = "pendiente" | "facturado";

export type Ticket = TicketExtraido & {
  id: string;
  creado: string;
  miniatura: string; // data URL pequeña
  estado: Estado;
  robot?: RobotEstado;
};

const K_PERFIL = "ft_perfil";
const K_TICKETS = "ft_tickets";

export const PERFIL_VACIO: Perfil = { rfc: "", nombre: "", regimen: "", cp: "", usoCfdi: "G03", correo: "", autoRobot: true };

function leer<T>(k: string, def: T): T {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : def;
  } catch {
    return def;
  }
}

function escribir(k: string, v: unknown): boolean {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
}

export const cargarPerfil = () => ({ ...PERFIL_VACIO, ...leer<Partial<Perfil>>(K_PERFIL, {}) });
export const guardarPerfil = (p: Perfil) => escribir(K_PERFIL, p);
const K_CREDS = "ft_credenciales";
export const cargarCredenciales = () => leer<Credencial[]>(K_CREDS, []);
export const guardarCredenciales = (c: Credencial[]) => escribir(K_CREDS, c);
export const cargarTickets = () => leer<Ticket[]>(K_TICKETS, []);
export const guardarTickets = (t: Ticket[]) => escribir(K_TICKETS, t);

export const REGIMENES: [string, string][] = [
  ["605", "605 Sueldos y Salarios"],
  ["606", "606 Arrendamiento"],
  ["612", "612 Actividades Empresariales y Profesionales"],
  ["616", "616 Sin obligaciones fiscales"],
  ["621", "621 Incorporación Fiscal"],
  ["625", "625 Plataformas Tecnológicas"],
  ["626", "626 Régimen Simplificado de Confianza (RESICO)"],
  ["601", "601 General de Ley Personas Morales"],
  ["603", "603 Personas Morales sin fines de lucro"],
];

export const USOS_CFDI: [string, string][] = [
  ["G03", "G03 Gastos en general"],
  ["G01", "G01 Adquisición de mercancías"],
  ["I04", "I04 Equipo de cómputo"],
  ["D01", "D01 Honorarios médicos y dentales"],
  ["D10", "D10 Colegiaturas"],
  ["S01", "S01 Sin efectos fiscales"],
  ["CP01", "CP01 Pagos"],
];

/** Fecha límite: la impresa en el ticket o, si no hay, el último día del mes de compra (regla habitual de los portales). */
export function fechaLimite(t: Ticket): { fecha: string; estimada: boolean } {
  if (t.fecha_limite) return { fecha: t.fecha_limite, estimada: false };
  const base = t.fecha ? new Date(t.fecha + "T12:00:00") : new Date(t.creado);
  if (isNaN(base.getTime())) return { fecha: "", estimada: true };
  const fin = new Date(base.getFullYear(), base.getMonth() + 1, 0);
  const iso = `${fin.getFullYear()}-${String(fin.getMonth() + 1).padStart(2, "0")}-${String(fin.getDate()).padStart(2, "0")}`;
  return { fecha: iso, estimada: true };
}

export function diasRestantes(fecha: string): number | null {
  if (!fecha) return null;
  const f = new Date(fecha + "T23:59:59");
  if (isNaN(f.getTime())) return null;
  return Math.ceil((f.getTime() - Date.now()) / 86400000);
}
