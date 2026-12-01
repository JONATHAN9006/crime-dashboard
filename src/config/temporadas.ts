<<<<<<< HEAD
import { obtenerModoAcceso, type ModoAcceso } from '../utils/modoAcceso';
=======
import { obtenerModoAcceso } from '../utils/modoAcceso';
>>>>>>> ce45e6c3ce4a8b3f859bea7c7c88007e06fc22fe
import { useEffect, useState } from 'react';

// ──────────────────────────────────────────────────────────────────────────
// TEMPORADAS ESPECIALES — configuración central.
//
// Cada temporada define un rango de fechas (mes/día, inclusivo) evaluado en
// la zona horaria indicada. Fuera del rango el dashboard se ve exactamente
// igual que siempre. No se guarda nada en el navegador: el estado se
// calcula con la fecha cada vez.
//
// Para revisar el diseño en otra fecha: ?tema=halloween (forzar) o
// ?tema=normal (apagar) en la dirección. Solo dura mientras esté en la URL.
// ──────────────────────────────────────────────────────────────────────────

export type TemporadaId = 'halloween' | 'navidad';

export interface Temporada {
  id: TemporadaId;
  /** Primer día activo (inclusivo). */
  inicio: { mes: number; dia: number };
  /** Último día activo (inclusivo). Al día siguiente a las 00:00 vuelve a normal. */
  fin: { mes: number; dia: number };
  zona: string;
  /**
   * Vigencia EXACTA por instante (opcional): activo si desde <= ahora < hasta.
   * Si existe, reemplaza a inicio/fin (que entonces solo documentan el rango).
   */
  instante?: { desde: number; hasta: number };
<<<<<<< HEAD
  /** Enlaces donde aplica (null = administrador «/»). Sin lista: en todos. */
  modos?: ModoAcceso[];
=======
  /** Solo en el enlace del administrador («/»): interno y piloto se ven normales. */
  soloAdmin?: boolean;
>>>>>>> ce45e6c3ce4a8b3f859bea7c7c88007e06fc22fe
}

/** Instante de una fecha y hora de Colombia (UTC−5, sin horario de verano). */
const horaColombia = (anio: number, mes: number, dia: number, h = 0, m = 0, sg = 0) => Date.UTC(anio, mes - 1, dia, h + 5, m, sg);

export const TEMPORADAS: Temporada[] = [
  { id: 'halloween', inicio: { mes: 10, dia: 1 }, fin: { mes: 10, dia: 31 }, zona: 'America/Bogota' },
  // Navidad institucional MEPOY 2026: desde el 1 dic 2026 00:00:00 hasta el
  // 31 dic 2026 23:59:59 (hora de Colombia). El 1 ene 2027 00:00:00 vuelve solo
<<<<<<< HEAD
  // al diseño normal. Aplica al administrador («/») y a consulta (/interno); /piloto no cambia.
  {
    id: 'navidad', inicio: { mes: 12, dia: 1 }, fin: { mes: 12, dia: 31 }, zona: 'America/Bogota', modos: [null, 'interno'],
=======
  // al diseño normal. Solo el administrador; /interno y /piloto no cambian.
  {
    id: 'navidad', inicio: { mes: 12, dia: 1 }, fin: { mes: 12, dia: 31 }, zona: 'America/Bogota', soloAdmin: true,
>>>>>>> ce45e6c3ce4a8b3f859bea7c7c88007e06fc22fe
    instante: { desde: horaColombia(2026, 12, 1), hasta: horaColombia(2027, 1, 1) },
  },
];

/** Mes y día de una fecha en la zona horaria indicada. */
export function fechaEnZona(fecha: Date, zona: string): { mes: number; dia: number } {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: zona, month: 'numeric', day: 'numeric' }).formatToParts(fecha);
  return {
    mes: Number(partes.find((p) => p.type === 'month')?.value),
    dia: Number(partes.find((p) => p.type === 'day')?.value),
  };
}

function enRango(t: Temporada, fecha: Date): boolean {
  if (t.instante) { const v = fecha.getTime(); return v >= t.instante.desde && v < t.instante.hasta; }
  const { mes, dia } = fechaEnZona(fecha, t.zona);
  const v = mes * 100 + dia;
  const a = t.inicio.mes * 100 + t.inicio.dia;
  const b = t.fin.mes * 100 + t.fin.dia;
  return a <= b ? v >= a && v <= b : v >= a || v <= b; // admite rangos que cruzan el año
}

function temporadaForzada(): TemporadaId | 'normal' | null {
  try {
    const t = new URLSearchParams(window.location.search).get('tema');
    if (t === 'normal') return 'normal';
    if (t && TEMPORADAS.some((x) => x.id === t)) return t as TemporadaId;
  } catch { /* sin ventana */ }
  return null;
}

/**
 * Temporada activa para una fecha (función pura respecto a la fecha: se
 * puede probar con cualquier día sin tocar el reloj del sistema).
 */
<<<<<<< HEAD
function modoActual(): ModoAcceso {
  try { return obtenerModoAcceso(); } catch { return null; }
}

const aplicaEn = (t: Temporada, modo: ModoAcceso) => !t.modos || t.modos.includes(modo);

export function temporadaActiva(fecha: Date = new Date(), usarUrl = true, modo: ModoAcceso = modoActual()): TemporadaId | null {
  if (usarUrl) {
    const f = temporadaForzada();
    if (f === 'normal') return null;
    const t = f ? TEMPORADAS.find((x) => x.id === f) : undefined;
    if (t && aplicaEn(t, modo)) return t.id;
  }
  return TEMPORADAS.find((t) => aplicaEn(t, modo) && enRango(t, fecha))?.id ?? null;
=======
/** ¿Enlace del administrador? (no /interno ni /piloto). */
function esEnlaceAdmin(): boolean {
  try { return obtenerModoAcceso() === null; } catch { return true; }
}

export function temporadaActiva(fecha: Date = new Date(), usarUrl = true, esAdmin = esEnlaceAdmin()): TemporadaId | null {
  if (usarUrl) {
    const f = temporadaForzada();
    if (f === 'normal') return null;
    if (f && (esAdmin || !TEMPORADAS.find((t) => t.id === f)?.soloAdmin)) return f;
  }
  return TEMPORADAS.find((t) => (!t.soloAdmin || esAdmin) && enRango(t, fecha))?.id ?? null;
>>>>>>> ce45e6c3ce4a8b3f859bea7c7c88007e06fc22fe
}

/** Próximo instante en que cambia alguna temporada con vigencia exacta (o null). */
function proximoCambio(ahora: number): number | null {
  const marcas = TEMPORADAS.flatMap((t) => (t.instante ? [t.instante.desde, t.instante.hasta] : [])).filter((x) => x > ahora);
  return marcas.length ? Math.min(...marcas) : null;
}

/**
 * Temporada activa. Se calcula al cargar; si la pantalla queda abierta se
 * vuelve a calcular cada minuto, al volver a la pestaña y justo en el
 * instante del cambio (p. ej. 1 dic 00:00:00 o 1 ene 00:00:00). Nada de esto
 * es necesario para que funcione: al abrir siempre se calcula con la fecha.
 */
export function useTemporada(): TemporadaId | null {
  const [activa, setActiva] = useState<TemporadaId | null>(() => temporadaActiva());
  useEffect(() => {
    const revisar = () => setActiva(temporadaActiva());
    const id = window.setInterval(revisar, 60 * 1000);
    const cambio = proximoCambio(Date.now());
    // setTimeout admite hasta ~24,8 días; más allá, el intervalo de cada minuto lo cubre.
    const espera = cambio !== null ? cambio - Date.now() + 50 : null;
    const t = espera !== null && espera < 2 ** 31 - 1 ? window.setTimeout(revisar, espera) : undefined;
    const alVolver = () => { if (document.visibilityState === 'visible') revisar(); };
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('focus', revisar);
    return () => { window.clearInterval(id); if (t) window.clearTimeout(t); document.removeEventListener('visibilitychange', alVolver); window.removeEventListener('focus', revisar); };
  }, []);
  return activa;
}

/** Temporadas que tienen banner y adornos propios en los módulos (Halloween). */
export function useTemporadaConBanner(): 'halloween' | null {
  return useTemporada() === 'halloween' ? 'halloween' : null;
}

/** ¿Tema navideño aplicado ahora mismo? (lo marca <html data-temporada>). */
export function esNavidadActiva(): boolean {
  return typeof document !== 'undefined' && document.documentElement.getAttribute('data-temporada') === 'navidad';
}
