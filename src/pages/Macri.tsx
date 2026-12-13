import { useEffect, useMemo, useState, type ReactNode } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle, CalendarClock, CalendarDays, CalendarRange, Check, CheckCircle2, ChevronDown, ChevronUp, ClipboardList, Clock, CloudUpload, Columns3,
  Crosshair, FileCheck2, FileSpreadsheet, FileText, FilterX, Hourglass, Info, Layers, ListChecks, MapPin, RefreshCcw, Save, Search,
  SlidersHorizontal, Target, Undo2, Upload, Users, X, Ban,
  ArrowBigDown, ArrowBigUp, BarChart3, Bike, Car, Equal, Footprints, HandCoins, HeartCrack, House, Landmark, Link, Scale, ShieldAlert, Siren, Skull, Smartphone, Store, UserX, type LucideIcon,
} from 'lucide-react';
import { Card } from '../components/ui/Card';
import { ImpactoMacri, resultadoOperacion, type AmbitoImpacto, type SituacionOperacion } from '../components/macri/ImpactoMacri';
import { useSesionCuenta } from '../cuentas/PuertaCuenta';
import { useSesionAdmin } from '../admin/PuertaAdmin';
import { AporteBarList } from '../components/charts/AporteBarList';
import { MultiSelect } from '../components/filters/MultiSelect';
import { IconoTitulo } from '../components/rnmc/RankingRnmc';
import { Top5Dona } from '../components/resumen/BloquesResumen';
import { useData } from '../context/DataContext';
import { obtenerConfig } from '../config';
import { leerMatrizMacri, interpretarAporte, delitoDashboard, extraerComunas, type ObjetivoMacri } from '../data/macriParser';
import {
  guardarMacriLocal, cargarMacriLocal, descargarMacriSupabase, subirMacriSupabase, subirSeguimientoSupabase, compararCargas,
  ETIQUETA_OPERACION, type SeguimientoMacri, type ResumenCarga, type EstadoOperacion, type CambioOperacion,
} from '../data/macriStorage';
import { sincronizarCapaMacriDesdeObjetivos } from '../data/puntosStorage';
import { formatNumero, formatDecimal } from '../utils/aggregations';
import { pedirClaveSesion, revisarErrorDeClave, MENSAJE_SIN_CLAVE } from '../utils/claveSesion';

// ──────────────────────────────────────────────────────────────────────────
// MACRI — seguimiento de objetivos GIOC. Panel principal: UNA tabla, con
// las columnas de la tabla de seguimiento que ya se lleva a mano (Fecha
// final … Impacto en reducción), más dos columnas calculadas contra la
// base de Delictividad: "Delictividad MEPOY" y "Delitos comuna".
//
// Cómo se calcula el contraste (fila por fila):
//  · Delito a contrastar: los delitos que se escriben en "Aporte en casos"
//    (ej. "6 HURTOS PERSONAS" → H. Personas). Si el aporte es solo un
//    número, se usa el delito principal del objetivo.
//  · Delictividad MEPOY: casos de ese delito en toda la MEPOY, del 1 de
//    enero a la fecha de corte de la base de Delictividad.
//  · Delitos comuna: lo mismo, solo en la comuna de la zona de injerencia
//    (Comuna N ↔ CAI N, la misma numeración CAI COMUNA UNO…DIEZ del DB2).
//  · Impacto en reducción: aporte ÷ delitos de la comuna = qué parte de lo
//    que pasa en la comuna se le atribuye al objetivo (lo que se reduciría
//    al neutralizarlo); debajo, el mismo aporte ÷ delictividad MEPOY.
//
// Fecha de referencia = FECHA FINAL del objetivo (cuando se desarticuló la
// estructura): MEPOY y comuna se cuentan del 1 de enero de ese año a esa
// fecha (si la fecha final es posterior al corte, hasta el corte).
// Zona de injerencia con varias comunas (ej. 2, 3 y 6): los delitos de la
// comuna son la SUMA de esas comunas, delito por delito del aporte.
// EVALUACIÓN ANTES / DESPUÉS (por estructura, con su propia fecha):
//  · Fecha de desarticulación = FECHA FINAL de la matriz, SOLO si el estado
//    actual indica desarticulación (FINALIZADO / NEUTRALIZADO / DESARTICULADO /
//    CERRADO). En otro estado la FECHA FINAL es un vencimiento → No evaluable.
//  · Anterior = 1 ene del año de la desarticulación → día anterior.
//    Posterior = día siguiente → corte estadístico (última fecha de la base).
//    El día de la desarticulación no entra en ningún periodo.
//  · Delitos = delito principal + delitos del aporte (sin repetir), en toda la
//    MEPOY y en la zona de injerencia (CAI N de cada comuna, sin repetir).
//  · Se comparan los CASOS antes vs. los CASOS después (indicación del
//    usuario): menos casos después = reducción; más = aumento.
//  · Cambio observado, no atribución causal. El aporte en casos es otro
//    indicador (relación descriptiva).
// ──────────────────────────────────────────────────────────────────────────

const FUNCION_SUBIR_REGISTROS = '/.netlify/functions/subirRegistros';
const DIAS_ALERTA = 15;

const aISO = (d: Date | null | undefined) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : null);
const deISO = (t: string | null | undefined) => { const m = (t ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null; };
/** Fecha de desarticulación vigente: la digitada en el dashboard; si no hay, la de la matriz. */
function fechaDesartDe(o: ObjetivoMacri, s: SeguimientoMacri): Date | null {
  if (s.fechaDesarticulacion !== undefined && s.fechaDesarticulacion !== null) return deISO(s.fechaDesarticulacion);
  return o.fechaDesarticulacion ?? null;
}

function seguimientoInicial(o: ObjetivoMacri): SeguimientoMacri {
  return {
    __id: o.__id,
    seCumple: o.seCumpleArchivo,
    prorroga: o.prorrogaArchivo,
    aporte: o.aporteArchivo,
    zonaTexto: null,
    observacion: '',
    actualizadoEn: '',
    actualizadoPor: '',
  };
}

function fechaCorta(d: Date | null): string {
  return d ? d.toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
}

function diasHasta(d: Date | null): number | null {
  if (!d) return null;
  const hoy = new Date();
  const h = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  return Math.round((d.getTime() - h.getTime()) / 86400000);
}

function pct(parte: number, total: number): string {
  return total > 0 ? `${formatDecimal((parte / total) * 100, 1)}%` : '—';
}

// Colores de estado — los conocidos tienen color fijo; cualquier estado
// nuevo que traiga la matriz cae en gris, sin romper nada.
function colorEstado(estado: string): string {
  const e = estado.toUpperCase();
  if (e.includes('PRIORIZADO')) return 'bg-sky-100 text-sky-800';
  if (e.includes('DESARROLLO') || e.includes('EJECUCI')) return 'bg-amber-100 text-amber-800';
  if (e.includes('PENDIENTE')) return 'bg-orange-100 text-orange-800';
  if (e.includes('FINALIZ') || e.includes('CERRAD') || e.includes('NEUTRALIZ') || e.includes('DESARTICUL')) return 'bg-emerald-100 text-emerald-800';
  if (e.includes('CANCEL') || e.includes('SUSPEND')) return 'bg-rose-100 text-rose-800';
  return 'bg-slate-100 text-slate-700';
}

interface FilaCalculada {
  o: ObjetivoMacri;
  s: SeguimientoMacri;
  zonaTexto: string;
  comuna: number | null;
  delitos: { delito: string; mepoy: number; comuna: number | null; aporte: number | null; mepoyAnt: number; comunaAnt: number | null }[];
  /** Periodo de las cifras (año del corte, 1 ene → corte) y el mismo periodo del año anterior. */
  periodoActual: [Date, Date] | null;
  periodoAnterior: [Date, Date] | null;
  /** Totales de los delitos evaluados, mismo periodo del año anterior. */
  mepoyAntTotal: number;
  comunaAntTotal: number;
  comunas: number[];
  /** Fecha a la que se miden MEPOY y comuna (fecha final, o el corte si es posterior). */
  fechaRef: Date | null;
  /** Evaluación antes/después de la desarticulación (ver EvaluacionMacri). */
  evaluacion: EvaluacionMacri;
  /** Fecha de desarticulación usada (dashboard o matriz). */
  fechaDesart: Date | null;
  /** true = digitada en el dashboard. */
  fechaDesartManual: boolean;
  aporteTotal: number;
  comunaTotal: number;
  mepoyTotal: number;
  noMedible: string | null;
  sinEquivalente: boolean;
  dias: number | null;
  /** Estado de la operación usado para el impacto (registrado, o inferido de la fecha de desarticulación). */
  operacion: SituacionOperacion;
  /** true = no se registró a mano: se dedujo (fecha de desarticulación o estado de la matriz). */
  operacionInferida: boolean;
}

/**
 * Estado de la operación: el registrado en el dashboard; si no hay registro,
 * se deduce SOLO de evidencia de ejecución (fecha de desarticulación, o un
 * estado de la matriz como «desarticulado/neutralizado»). Nunca se asume que
 * una estructura priorizada fue desarticulada.
 */
function situacionOperacion(o: ObjetivoMacri, s: SeguimientoMacri, fechaDesart: Date | null): { operacion: SituacionOperacion; inferida: boolean } {
  if (s.estadoOperacion) return { operacion: s.estadoOperacion, inferida: false };
  const e = o.estadoActual.toUpperCase();
  if (fechaDesart || e.includes('DESARTICUL') || e.includes('NEUTRALIZ')) return { operacion: 'EJECUTADA', inferida: true };
  if (e.includes('CANCEL')) return { operacion: 'CANCELADA', inferida: true };
  return { operacion: 'SIN_REGISTRO', inferida: true };
}

const OPCIONES_OPERACION: EstadoOperacion[] = ['EJECUTADA', 'NO_EJECUTADA', 'CANCELADA', 'PENDIENTE'];
const etiquetaSituacion = (op: SituacionOperacion) => (op === 'SIN_REGISTRO' ? 'Sin registrar' : ETIQUETA_OPERACION[op]);

// ── Efectividad (antes / después de la fecha final, en las comunas) ───────
type EstadoAmbito = 'Hubo reducción' | 'Hubo aumento' | 'Sin variación' | 'No evaluable';
interface Ambito {
  antes: number; despues: number;
  tasaAntes: number | null; tasaDespues: number | null;
  /** Variación % de casos (después vs. antes). */
  variacion: number | null;
  estado: EstadoAmbito;
  causa: string | null;
}
export interface EvaluacionMacri {
  /** Motivo por el que no se pudo evaluar la estructura (sin periodos). */
  noEvaluable: string | null;
  fechaDesarticulacion: Date | null;
  corte: Date | null;
  rangoAntes: [Date, Date] | null; rangoDespues: [Date, Date] | null;
  diasAntes: number; diasDespues: number;
  delitos: { delito: string; principal: boolean; aporte: number | null; mAntes: number; mDespues: number; zAntes: number | null; zDespues: number | null }[];
  mepoy: Ambito | null;
  zona: Ambito | null;
  consolidado: string;
}


function evaluarAmbito(antes: number, despues: number, diasAntes: number, diasDespues: number, sinZona?: string): Ambito {
  const tasaAntes = diasAntes > 0 ? antes / diasAntes : null;
  const tasaDespues = diasDespues > 0 ? despues / diasDespues : null;
  if (sinZona) return { antes, despues, tasaAntes, tasaDespues, variacion: null, estado: 'No evaluable', causa: sinZona };
  // Se comparan los CASOS: después < antes = reducción; después > antes = aumento.
  // Fórmula: ((casos después − casos antes) / casos antes) × 100. Sin casos antes: No evaluable.
  const variacion = antes > 0 ? ((despues - antes) / antes) * 100 : null;
  if (variacion == null) return { antes, despues, tasaAntes, tasaDespues, variacion: null, estado: 'No evaluable', causa: 'sin casos en el periodo anterior' };
  const estado: EstadoAmbito = variacion < 0 ? 'Hubo reducción' : variacion > 0 ? 'Hubo aumento' : 'Sin variación';
  return { antes, despues, tasaAntes, tasaDespues, variacion, estado, causa: null };
}

/** Texto del estado de un ámbito: efectivo solo si hay MENOS casos después que antes. */
function etiquetaEstado(e: EstadoAmbito): string {
  return e === 'Hubo reducción' ? 'Reducción' : e === 'Hubo aumento' ? 'Aumento' : e === 'Sin variación' ? 'Sin variación' : 'No evaluable';
}

function consolidar(m: Ambito | null, z: Ambito | null): string {
  if (!m || !z || m.estado === 'No evaluable' || z.estado === 'No evaluable') return 'NO EVALUABLE';
  const bm = m.estado === 'Hubo reducción', bz = z.estado === 'Hubo reducción';
  return bm && bz ? 'SÍ SE EVIDENCIA REDUCCIÓN EN AMBOS ÁMBITOS' : bm ? 'REDUCCIÓN EN MEPOY, SIN REDUCCIÓN EN LA ZONA' : bz ? 'REDUCCIÓN EN LA ZONA, SIN REDUCCIÓN EN MEPOY' : 'NO SE EVIDENCIA REDUCCIÓN';
}

/** Ámbitos del impacto: aporte vs. total del año, y el mismo periodo del año anterior. */
function ambitosImpacto(f: FilaCalculada): { mepoy: AmbitoImpacto | null; zona: AmbitoImpacto | null } {
  if (f.delitos.length === 0 || !f.periodoActual) return { mepoy: null, zona: null };
  const anio = f.periodoActual[1].getFullYear();
  const con = f.delitos.filter((d) => d.aporte != null);
  const ds = con.length ? con : f.delitos;
  const mepoy: AmbitoImpacto = { aporte: f.aporteTotal, total: ds.reduce((t, d) => t + d.mepoy, 0), anterior: ds.reduce((t, d) => t + d.mepoyAnt, 0), anio };
  const zona: AmbitoImpacto | null = f.comunas.length ? { aporte: f.aporteTotal, total: ds.reduce((t, d) => t + (d.comuna ?? 0), 0), anterior: ds.reduce((t, d) => t + (d.comunaAnt ?? 0), 0), anio } : null;
  return { mepoy, zona };
}

function textoEfectividad(f: FilaCalculada): string {
  const a = ambitosImpacto(f);
  return resultadoOperacion(f.operacion, a.mepoy, a.zona);
}

/** Hoja de auditoría: una fila por delito de cada estructura + fila TOTAL. */
function hojaAuditoria(filas: FilaCalculada[]) {
  const enc = ['N°', 'OBJETIVO', 'ESTADO ACTUAL', 'FECHA FINAL', 'FECHA DE DESARTICULACIÓN', 'CORTE ESTADÍSTICO', 'PERIODO ANTERIOR', 'DÍAS ANT.', 'PERIODO POSTERIOR', 'DÍAS POST.', 'ZONA DE INJERENCIA', 'DELITO', 'TIPO', 'APORTE',
    'MEPOY CASOS ANTES', 'MEPOY CASOS DESPUÉS', 'MEPOY DIFERENCIA', 'MEPOY VAR. %', 'MEPOY ESTADO',
    'ZONA CASOS ANTES', 'ZONA CASOS DESPUÉS', 'ZONA DIFERENCIA', 'ZONA VAR. %', 'ZONA ESTADO', 'RESULTADO CONSOLIDADO / MOTIVO'];
  const vp = (a: number, d: number) => (a > 0 ? Math.round(((d - a) / a) * 1000) / 10 : '');
  const est = (a: number, d: number) => etiquetaEstado(d < a ? 'Hubo reducción' : d > a ? 'Hubo aumento' : 'Sin variación');
  const r1 = (n: number | null | undefined) => (n == null ? '' : Math.round(n * 10) / 10);
  const filasX: (string | number)[][] = [];
  filas.forEach((f, i) => {
    const e = f.evaluacion;
    const comun = [i + 1, f.o.nombreObjetivo, f.o.estadoActual, fechaCorta(f.o.fechaFinal), fechaCorta(f.fechaDesart), fechaCorta(e.corte),
      e.rangoAntes ? `${fechaCorta(e.rangoAntes[0])} a ${fechaCorta(e.rangoAntes[1])}` : '', e.rangoAntes ? e.diasAntes : '',
      e.rangoDespues ? `${fechaCorta(e.rangoDespues[0])} a ${fechaCorta(e.rangoDespues[1])}` : '', e.rangoDespues ? e.diasDespues : '',
      f.comunas.length ? f.comunas.map((c) => `Comuna ${c}`).join(', ') : 'sin zona'];
    if (f.operacion !== 'EJECUTADA') { const fila: (string | number)[] = [...comun, f.delitos.map((d) => d.delito).join(', ')]; while (fila.length < enc.length - 1) fila.push(''); fila.push(`No evaluable: ${textoEfectividad(f)} (${etiquetaSituacion(f.operacion)}${f.operacionInferida ? ', deducido' : ''})`); filasX.push(fila); return; }
    if (e.noEvaluable) { const fila: (string | number)[] = [...comun, f.delitos.map((d) => d.delito).join(', ')]; while (fila.length < enc.length - 1) fila.push(''); fila.push(`No evaluable: ${e.noEvaluable}`); filasX.push(fila); return; }
    for (const d of e.delitos) {
      const za = d.zAntes, zd = d.zDespues;
      filasX.push([...comun, d.delito, d.principal ? 'Principal' : 'Asociado (aporte)', d.aporte ?? '',
        d.mAntes, d.mDespues, d.mDespues - d.mAntes, vp(d.mAntes, d.mDespues), est(d.mAntes, d.mDespues),
        za ?? '', zd ?? '', za != null && zd != null ? zd - za : '', za != null && zd != null ? vp(za, zd) : '', za != null && zd != null ? est(za, zd) : '', '']);
    }
    const m = e.mepoy!, z = e.zona!;
    const hz = f.comunas.length > 0;
    filasX.push([...comun, 'TOTAL', '', f.aporteTotal || '',
      m.antes, m.despues, m.despues - m.antes, m.variacion != null ? r1(m.variacion) : '', etiquetaEstado(m.estado),
      hz ? z.antes : '', hz ? z.despues : '', hz ? z.despues - z.antes : '', z.variacion != null ? r1(z.variacion) : '', etiquetaEstado(z.estado) + (z.causa ? ` (${z.causa})` : ''), e.consolidado]);
  });
  const hoja = XLSX.utils.aoa_to_sheet([enc, ...filasX]);
  hoja['!cols'] = [5, 26, 18, 12, 14, 12, 24, 8, 24, 8, 18, 16, 16, 8, 10, 10, 10, 10, 16, 10, 10, 10, 10, 16, 40].map((wch) => ({ wch }));
  return hoja;
}

const textoVar = (v: number | null) => (v == null ? '—' : `${v > 0 ? '+' : ''}${formatDecimal(v, 1)} %`);
const tonoEstado = (e: EstadoAmbito) => (e === 'Hubo reducción' ? { txt: 'text-emerald-700', bg: 'bg-emerald-50', borde: 'border-emerald-200', flecha: '↓' } : e === 'Hubo aumento' ? { txt: 'text-rose-700', bg: 'bg-rose-50', borde: 'border-rose-200', flecha: '↑' } : { txt: 'text-slate-600', bg: 'bg-slate-100', borde: 'border-slate-200', flecha: '=' });

/** Columnas Delictividad MEPOY / Delitos comuna: casos antes y después de la desarticulación, por delito. */
/** Ícono por delito (genérico si no hay uno propio). */
function iconoDelito(delito: string): LucideIcon {
  const d = delito.toUpperCase();
  if (d.includes('MOTO')) return Bike;
  if (d.includes('AUTOMOTOR')) return Car;
  if (d.includes('PERSONA') && d.startsWith('H.')) return Footprints;
  if (d.includes('RESIDENC')) return House;
  if (d.includes('COMERCIO')) return Store;
  if (d.includes('CELULAR')) return Smartphone;
  if (d.includes('FINANCIER')) return Landmark;
  if (d.includes('SEMOVIENT')) return Link;
  if (d.includes('HOMICIDIO')) return Skull;
  if (d.includes('LESION')) return Siren;
  if (d.includes('INTRAFAMILIAR')) return HeartCrack;
  if (d.includes('SEXUAL')) return ShieldAlert;
  if (d.includes('SECUESTRO')) return UserX;
  if (d.includes('EXTORSION')) return HandCoins;
  return Scale;
}

/** Tarjeta de un delito: antes vs. después de la desarticulación + variación. */
function TarjetaAntesDespues({ nombre, Icono, antes, despues, rangoA, rangoD, total }: { nombre: string; Icono: LucideIcon; antes: number; despues: number; rangoA: string; rangoD: string; total?: boolean }) {
  const dif = despues - antes;
  const v = antes > 0 ? (dif / antes) * 100 : null;
  const tono = dif > 0
    ? { caja: 'bg-rose-50 border-rose-200', num: 'text-rose-600', tit: 'text-rose-600', franja: 'bg-rose-50 border-rose-200', txt: 'text-rose-700', pill: 'border-rose-300 bg-white text-rose-600', etiqueta: 'Aumento', Flecha: ArrowBigUp }
    : dif < 0
      ? { caja: 'bg-emerald-50 border-emerald-200', num: 'text-emerald-600', tit: 'text-emerald-700', franja: 'bg-emerald-50 border-emerald-200', txt: 'text-emerald-700', pill: 'border-emerald-300 bg-white text-emerald-700', etiqueta: 'Disminución', Flecha: ArrowBigDown }
      : { caja: 'bg-slate-50 border-slate-200', num: 'text-slate-600', tit: 'text-slate-600', franja: 'bg-slate-50 border-slate-200', txt: 'text-slate-600', pill: 'border-slate-300 bg-white text-slate-600', etiqueta: 'Sin variación', Flecha: Equal };
  return (
    <div className={`overflow-hidden rounded-xl border bg-white shadow-sm ${total ? 'border-[#102746]/40' : 'border-[#d5e1ef]'}`}>
      <div className="grid grid-cols-[78px_1fr_1fr] items-stretch gap-1.5 p-1.5">
        <div className={`flex flex-col items-center justify-center rounded-lg border px-1 py-1.5 text-center ${total ? 'border-[#102746] bg-[#102746] text-white' : 'border-[#cfe0f3] bg-[#eaf2fc] text-[#102746]'}`}>
          <Icono size={24} strokeWidth={1.8} />
          <p className="mt-0.5 text-[10.5px] font-bold leading-tight">{nombre}</p>
        </div>
        <div className="flex flex-col items-center justify-center rounded-lg border border-[#e3eaf3] bg-white px-1 py-1 text-center">
          <p className="text-[11px] font-bold text-[#102746]">Antes</p>
          <p className="text-[24px] font-extrabold leading-none text-[#102746]">{formatNumero(antes)}</p>
          <p className="mt-0.5 text-[9.5px] text-slate-500">({rangoA})</p>
        </div>
        <div className={`flex flex-col items-center justify-center rounded-lg border px-1 py-1 text-center ${tono.caja}`}>
          <p className={`text-[11px] font-bold ${tono.tit}`}>Después</p>
          <p className={`text-[24px] font-extrabold leading-none ${tono.num}`}>{formatNumero(despues)}</p>
          <p className="mt-0.5 text-[9.5px] text-slate-500">({rangoD})</p>
        </div>
      </div>
      <div className={`mx-1.5 mb-1.5 flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 ${tono.franja}`}>
        <span className={`flex items-center gap-1 text-[12px] font-bold ${tono.txt}`}>
          <tono.Flecha size={18} className="shrink-0" fill="currentColor" />
          Variación: <span className="text-[14px] font-extrabold">{v != null ? `${v > 0 ? '+' : ''}${formatDecimal(v, 1)} %` : `${dif > 0 ? '+' : ''}${formatNumero(dif)} casos`}</span>
        </span>
        <span className={`flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-bold ${tono.pill}`}><BarChart3 size={13} />{tono.etiqueta}</span>
      </div>
    </div>
  );
}

/** Columnas Delictividad MEPOY / Delitos comuna: casos antes y después de la desarticulación, por delito. */
function ColAntesDespues({ f, ambito }: { f: FilaCalculada; ambito: 'mepoy' | 'zona' }) {
  const e = f.evaluacion;
  if (!e.rangoAntes || !e.rangoDespues || !e.mepoy || !e.zona) return null;
  const tot = ambito === 'mepoy' ? e.mepoy : e.zona;
  const rangoA = `${fechaCorta(e.rangoAntes[0]).slice(0, 5)} – ${fechaCorta(e.rangoAntes[1]).slice(0, 5)}`;
  const rangoD = `${fechaCorta(e.rangoDespues[0]).slice(0, 5)} – ${fechaCorta(e.rangoDespues[1]).slice(0, 5)}`;
  return (
    <div className="w-[330px] space-y-1.5" title={`Antes: ${fechaCorta(e.rangoAntes[0])} a ${fechaCorta(e.rangoAntes[1])} · Después: ${fechaCorta(e.rangoDespues[0])} a ${fechaCorta(e.rangoDespues[1])} · El día de la desarticulación (${fechaCorta(e.fechaDesarticulacion)}) no se cuenta`}>
      {ambito === 'zona' && (
        <p className="flex items-center gap-1 text-[10.5px] font-bold text-[#102746]"><MapPin size={12} />{f.comunas.length > 1 ? `Comunas ${f.comunas.join(', ')}` : `Comuna ${f.comunas[0]}`}</p>
      )}
      {e.delitos.map((d) => (
        <TarjetaAntesDespues
          key={d.delito} nombre={d.delito} Icono={iconoDelito(d.delito)} rangoA={rangoA} rangoD={rangoD}
          antes={ambito === 'mepoy' ? d.mAntes : d.zAntes ?? 0} despues={ambito === 'mepoy' ? d.mDespues : d.zDespues ?? 0}
        />
      ))}
      {e.delitos.length > 1 && <TarjetaAntesDespues total nombre="Total" Icono={ListChecks} antes={tot.antes} despues={tot.despues} rangoA={rangoA} rangoD={rangoD} />}
    </div>
  );
}

/** Bloque MEPOY / Zona: casos antes vs. después, variación y estado. */
function BloqueAmbito({ icono, titulo, nota, a }: { icono: ReactNode; titulo: string; nota: string; a: Ambito }) {
  const t = tonoEstado(a.estado);
  const celdas = [
    { k: 'Antes de la desarticulación', n: a.antes, c: 'text-[#102746]' },
    { k: 'Después de la desarticulación', n: a.despues, c: t.txt },
  ];
  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-[#c9d6e8] bg-white">
      <p className="flex items-center gap-1.5 bg-[#102746] px-2 py-1 text-[11.5px] font-extrabold text-white">{icono}<span className="truncate">{titulo}</span></p>
      <p className="bg-[#eef3fa] px-2 py-0.5 text-[9.5px] font-semibold text-slate-500">{nota}</p>
      <div className="grid grid-cols-2 gap-1.5 p-1.5">
        {celdas.map((x) => (
          <div key={x.k} className="overflow-hidden rounded-md border border-[#c9d6e8]">
            <p className="bg-[#1b3a66] px-1 py-0.5 text-[9.5px] font-bold leading-tight text-white">{x.k}</p>
            <p className={`pt-0.5 text-[19px] font-extrabold leading-tight ${x.c}`}>{formatNumero(x.n)}</p>
            <p className="pb-0.5 text-[9.5px] text-slate-500">casos</p>
          </div>
        ))}
      </div>
      <div className={`mx-1.5 mb-1.5 rounded-md border px-1 py-1 ${t.bg} ${t.borde}`}>
        <p className={`text-[14px] font-extrabold leading-tight ${t.txt}`}>{a.estado === 'No evaluable' ? 'No evaluable' : `${t.flecha} ${a.variacion != null ? textoVar(a.variacion) : `${formatNumero(a.despues - a.antes)} casos`}`}</p>
        <p className="text-[9.5px] font-semibold text-slate-600">{a.estado === 'No evaluable' ? a.causa : `${a.despues - a.antes > 0 ? '+' : ''}${formatNumero(a.despues - a.antes)} casos · ${etiquetaEstado(a.estado)}`}</p>
      </div>
    </div>
  );
}

/** ¿Impactó la reducción? Solo SÍ cuando hay MENOS casos después de la desarticulación que antes. */
function veredictoImpacto(f: FilaCalculada, ambito: 'mepoy' | 'zona'): { si: boolean | null; texto: string; detalle: string } {
  const e = f.evaluacion;
  if (e.noEvaluable) return { si: null, texto: 'Sin evaluar', detalle: e.noEvaluable };
  const a = ambito === 'mepoy' ? e.mepoy : e.zona;
  if (!a || a.estado === 'No evaluable') return { si: null, texto: 'Sin evaluar', detalle: a?.causa ?? 'sin datos' };
  const detalle = `Casos ${ambito === 'mepoy' ? 'MEPOY' : 'comuna'}: ${a.antes} antes (${fechaCorta(e.rangoAntes![0])} a ${fechaCorta(e.rangoAntes![1])}) · ${a.despues} después (${fechaCorta(e.rangoDespues![0])} a ${fechaCorta(e.rangoDespues![1])})`;
  return a.despues < a.antes ? { si: true, texto: 'SÍ impactó la reducción', detalle } : { si: false, texto: 'NO impactó la reducción', detalle };
}

/** Impacto en reducción: % del aporte en comuna y en MEPOY y, debajo, si impactó o no la reducción. */
function ImpactoSimple({ f }: { f: FilaCalculada }) {
  const bloques = [
    { k: 'Comuna', total: f.comunaTotal, v: f.aporteTotal > 0 && f.comunaTotal > 0 ? (f.aporteTotal / f.comunaTotal) * 100 : null, ver: f.comunas.length ? veredictoImpacto(f, 'zona') : { si: null, texto: 'Sin zona', detalle: 'sin zona de injerencia registrada' } },
    { k: 'MEPOY', total: f.mepoyTotal, v: f.aporteTotal > 0 && f.mepoyTotal > 0 ? (f.aporteTotal / f.mepoyTotal) * 100 : null, ver: veredictoImpacto(f, 'mepoy') },
  ];
  return (
    <div className="grid w-[260px] grid-cols-2 gap-1.5" data-efectividad={textoEfectividad(f)}>
      {bloques.map((b) => (
        <div key={b.k} className="flex flex-col overflow-hidden rounded-lg border border-[#c9d6e8] bg-white">
          <p className="bg-[#102746] py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">{b.k}</p>
          <p className="pt-1 text-[20px] font-extrabold leading-none text-[#102746]">{b.v != null ? `${formatDecimal(b.v, 1)}%` : '—'}</p>
          <p className="px-1 pb-1 text-[9.5px] text-slate-500">{b.v != null ? `${f.aporteTotal} de ${formatNumero(b.total)} casos` : 'sin aporte'}</p>
          <p
            title={b.ver.detalle}
            className={`mt-auto px-1 py-1 text-[10.5px] font-extrabold leading-tight ${b.ver.si === true ? 'bg-emerald-100 text-emerald-700' : b.ver.si === false ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-500'}`}
          >
            {b.ver.si === true ? '✓ ' : b.ver.si === false ? '✗ ' : ''}{b.ver.texto}
          </p>
        </div>
      ))}
    </div>
  );
}

/** Recuadro «Impacto en reducción»: evaluación antes/después por ámbito + relación descriptiva del aporte. */
function PanelImpacto({ f, relacion }: { f: FilaCalculada; relacion: number | null }) {
  const e = f.evaluacion;
  const [verDesglose, setVerDesglose] = useState(false);
  const zona = f.comunas.length > 1 ? `Comunas ${f.comunas.join(', ')}` : f.comunas.length ? `Comuna ${f.comunas[0]}` : 'Sin zona registrada';
  const c = e.consolidado;
  const tonoC = e.noEvaluable || c === 'Sin información suficiente' ? 'bg-slate-100 text-slate-600 border-slate-200'
    : c.startsWith('EFECTIVO') ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : c.startsWith('NO EFECTIVO') ? 'bg-rose-50 text-rose-700 border-rose-200'
        : 'bg-amber-50 text-amber-700 border-amber-200';
  const [veredicto, detalle] = e.noEvaluable ? ['NO EVALUABLE', e.noEvaluable] : c.includes(' · ') ? c.split(' · ') : [c, ''];
  return (
    <div className="w-[420px] text-center" data-efectividad={textoEfectividad(f)}>
      <div className="flex items-stretch gap-1.5 rounded-lg border border-[#c9d6e8] bg-[#f7f9fc] p-1.5">
        <div className="flex flex-1 flex-col justify-center" title="Relación descriptiva entre el aporte en casos y los casos registrados; no es un porcentaje de reducción causado por la estructura.">
          {relacion != null ? (
            <>
              <p className="text-[19px] font-extrabold leading-tight text-[#102746]">{formatDecimal(relacion, 1)}%</p>
              <p className="text-[10px] text-slate-600">aporte {f.aporteTotal} de {formatNumero(f.comunaTotal)} casos en {f.comunas.length > 1 ? 'las comunas' : 'la comuna'}</p>
              <p className="text-[9.5px] text-slate-400">MEPOY: {pct(f.aporteTotal, f.mepoyTotal)} · relación descriptiva</p>
              {relacion > 100 && <p className="text-[9.5px] font-semibold text-rose-600">aporte mayor que lo registrado</p>}
            </>
          ) : <p className="text-[10px] text-slate-400">Sin relación de aporte</p>}
        </div>
        <div className={`flex flex-1 flex-col justify-center rounded-md border px-1 py-1 ${tonoC}`}>
          <p className="text-[9px] font-bold uppercase tracking-wide opacity-80">Impacto</p>
          <p className="text-[14px] font-extrabold leading-tight">{veredicto}</p>
          {detalle && <p className="text-[10px] font-semibold leading-tight">{detalle}</p>}
        </div>
      </div>
      {!e.noEvaluable && e.mepoy && e.zona && e.rangoAntes && e.rangoDespues && (
        <>
          <p className="mt-1 text-[9.5px] text-slate-500">
            Desarticulación {fechaCorta(e.fechaDesarticulacion)} (ese día no se cuenta) · Anterior {fechaCorta(e.rangoAntes[0])}–{fechaCorta(e.rangoAntes[1])} · Posterior {fechaCorta(e.rangoDespues[0])}–{fechaCorta(e.rangoDespues[1])} (corte)
          </p>
          <div className="mt-1 grid grid-cols-2 gap-1.5">
            <BloqueAmbito icono={<Target size={13} />} titulo="MEPOY general" nota={`${e.delitos.length} delito(s) del objetivo`} a={e.mepoy} />
            <BloqueAmbito icono={<MapPin size={13} />} titulo="Zona de injerencia" nota={zona} a={e.zona} />
          </div>
          <div className="mt-1.5 overflow-hidden rounded-lg border border-[#c9d6e8] bg-white">
            <p className="flex items-center gap-1.5 bg-[#102746] px-2 py-1 text-[11.5px] font-extrabold text-white"><ListChecks size={13} />Resumen del impacto</p>
            <div className="grid grid-cols-2 divide-x divide-slate-200 p-1.5">
              {[{ k: 'MEPOY', a: e.mepoy }, { k: 'Zona de injerencia', a: e.zona }].map((x) => {
                const t = tonoEstado(x.a.estado);
                return (
                  <div key={x.k} className="flex items-center gap-1.5 px-1.5">
                    {x.a.estado === 'Hubo reducción' ? <CheckCircle2 size={22} className="shrink-0 text-emerald-600" />
                      : x.a.estado === 'Hubo aumento' ? <span className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full bg-rose-600 text-white"><X size={14} strokeWidth={3} /></span>
                        : <span className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full bg-slate-300 text-[12px] font-bold text-white">=</span>}
                    <div className="min-w-0 flex-1 text-left">
                      <p className="text-[10px] font-bold leading-tight text-[#102746]">{x.k}: {etiquetaEstado(x.a.estado)}</p>
                      <p className={`mt-0.5 rounded px-1 text-center text-[13px] font-extrabold ${t.bg} ${t.txt}`}>{x.a.estado === 'No evaluable' ? (x.a.causa ?? '—') : `${formatNumero(x.a.antes)} → ${formatNumero(x.a.despues)}${x.a.variacion != null ? ` (${textoVar(x.a.variacion)})` : ''}`}</p>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="border-t border-slate-100 px-2 py-0.5 text-[9px] text-slate-400">Casos antes vs. casos después de la desarticulación. Cambio observado; no implica por sí solo que se deba a la desarticulación.</p>
          </div>
          <button type="button" onClick={() => setVerDesglose((v) => !v)} className="mt-1 text-[10px] font-semibold text-[#2f7de1] hover:underline">{verDesglose ? 'Ocultar' : 'Ver'} desglose por delito</button>
          {verDesglose && (
            <table className="mt-0.5 w-full text-[10px]">
              <thead><tr className="bg-[#eef3fa] text-slate-600"><th className="px-1 text-left">Delito</th><th className="px-1">Aporte</th><th className="px-1">MEPOY ant.</th><th className="px-1">MEPOY post.</th><th className="px-1">Zona ant.</th><th className="px-1">Zona post.</th></tr></thead>
              <tbody>
                {e.delitos.map((d) => (
                  <tr key={d.delito} className="border-b border-slate-100">
                    <td className="px-1 text-left">{d.delito}{d.principal && <span className="ml-0.5 text-[9px] text-slate-400">(principal)</span>}</td>
                    <td className="px-1">{d.aporte ?? '—'}</td><td className="px-1">{formatNumero(d.mAntes)}</td><td className="px-1">{formatNumero(d.mDespues)}</td>
                    <td className="px-1">{d.zAntes ?? '—'}</td><td className="px-1">{d.zDespues ?? '—'}</td>
                  </tr>
                ))}
                <tr className="font-bold text-[#102746]"><td className="px-1 text-left">Total</td><td className="px-1">{f.aporteTotal || '—'}</td><td className="px-1">{formatNumero(e.mepoy.antes)}</td><td className="px-1">{formatNumero(e.mepoy.despues)}</td><td className="px-1">{f.comunas.length ? formatNumero(e.zona.antes) : '—'}</td><td className="px-1">{f.comunas.length ? formatNumero(e.zona.despues) : '—'}</td></tr>
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}

/** Zona de injerencia: una o varias comunas (ej. 2, 3 y 6). */
/** Estado de la operación de desarticulación (columna Fecha de desarticulación). */
function SelectorOperacion({ f, onChange }: { f: FilaCalculada; onChange: (e: EstadoOperacion | null) => void }) {
  const h = f.s.historialOperacion?.at(-1);
  const tono = f.operacion === 'EJECUTADA' ? 'border-emerald-300 text-emerald-800' : f.operacion === 'NO_EJECUTADA' ? 'border-amber-400 bg-amber-50 text-amber-800' : f.operacion === 'CANCELADA' ? 'border-slate-400 text-slate-700' : f.operacion === 'PENDIENTE' ? 'border-sky-300 text-sky-800' : 'border-slate-300 text-slate-500';
  const historial = (f.s.historialOperacion ?? []).map((c) => `${new Date(c.fecha).toLocaleString('es-CO')} · ${c.por}: ${c.de ? ETIQUETA_OPERACION[c.de] : 'sin registrar'} → ${c.a ? ETIQUETA_OPERACION[c.a] : 'sin registrar'}`).join('\n');
  return (
    <div className="mt-1.5 border-t border-[#cfe0f1] pt-1" data-estado-operacion={f.operacion}>
      <p className="text-[9px] font-bold uppercase tracking-wide text-slate-500">Operación</p>
      <select
        value={f.s.estadoOperacion ?? ''}
        onChange={(e) => onChange((e.target.value || null) as EstadoOperacion | null)}
        className={`w-[128px] rounded border bg-white px-1 py-0.5 text-[11px] font-semibold ${tono}`}
        title="Estado de la operación de desarticulación. Solo una operación ejecutada se evalúa en «Impacto en reducción»."
      >
        <option value="">{f.operacionInferida && f.operacion !== 'SIN_REGISTRO' ? `Auto · ${ETIQUETA_OPERACION[f.operacion].replace('Operación ', '')}` : 'Sin registrar'}</option>
        {OPCIONES_OPERACION.map((o) => <option key={o} value={o}>{ETIQUETA_OPERACION[o].replace('Operación ', '').replace(/^./, (c) => c.toUpperCase())}</option>)}
      </select>
      {h && <p className="mt-0.5 max-w-[128px] truncate text-[9px] text-slate-500" title={historial}>{new Date(h.fecha).toLocaleDateString('es-CO')} · {h.por}</p>}
      {f.operacion !== 'EJECUTADA' && f.fechaDesart && f.s.estadoOperacion && <p className="max-w-[128px] text-[9px] leading-tight text-amber-700">Tiene fecha de desarticulación; se conserva, pero no se evalúa impacto.</p>}
    </div>
  );
}

function SelectorComunas({ comunas, texto, onChange }: { comunas: number[]; texto: string; onChange: (c: number[]) => void }) {
  const [abierto, setAbierto] = useState(false);
  const etiqueta = comunas.length === 0 ? (texto || 'Sin zona') : comunas.length === 1 ? `Comuna ${comunas[0]}` : `Comunas ${comunas.join(', ')}`;
  return (
    <div className="relative" data-selector-comunas>
      <button type="button" onClick={() => setAbierto((a) => !a)} className={`w-[130px] truncate rounded-md border px-2 py-1 text-left text-[12px] ${comunas.length === 0 ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-slate-300 bg-white text-[#102746]'}`} title={etiqueta}>{etiqueta} ▾</button>
      {abierto && (
        <div className="absolute left-0 top-full z-30 mt-1 w-[150px] rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl">
          <p className="px-1 pb-1 text-[10px] font-semibold text-slate-500">Marque una o varias</p>
          {Array.from({ length: 10 }, (_, k) => k + 1).map((n) => (
            <label key={n} className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-[12px] hover:bg-slate-50">
              <input type="checkbox" checked={comunas.includes(n)} onChange={() => onChange(comunas.includes(n) ? comunas.filter((c) => c !== n) : [...comunas, n].sort((a, b) => a - b))} />
              Comuna {n}
            </label>
          ))}
          <button type="button" onClick={() => setAbierto(false)} className="mt-1 w-full rounded bg-[#102746] py-1 text-[11px] font-semibold text-white">Listo</button>
        </div>
      )}
    </div>
  );
}

// ── Celdas editables ─────────────────────────────────────────────────────

function Marca({ activo, onClick, color, titulo }: { activo: boolean; onClick: () => void; color: 'verde' | 'rojo' | 'azul'; titulo: string }) {
  const tonos = { verde: 'border-[#008A63] bg-[#008A63]', rojo: 'border-rose-600 bg-rose-600', azul: 'border-[#102746] bg-[#102746]' };
  return (
    <button
      type="button"
      title={titulo}
      aria-pressed={activo}
      onClick={onClick}
      className={`mx-auto flex h-[22px] w-[22px] items-center justify-center rounded-[5px] border-[1.5px] transition ${activo ? `${tonos[color]} text-white` : 'border-slate-300 bg-white text-transparent hover:border-slate-500'}`}
    >
      {color === 'rojo' ? <X size={14} strokeWidth={3} /> : <Check size={14} strokeWidth={3} />}
    </button>
  );
}

/** Líneas del aporte para mostrar: casos + delito (sin alterar lo registrado). */
function lineasAporte(valor: string, delitoPrincipal: string | null): { casos: number | null; delito: string; medible: boolean }[] {
  const crudo = String(valor ?? '').trim();
  if (!crudo) return [];
  if (/^\d+(?:[.,]\d+)?$/.test(crudo)) return [{ casos: Number(crudo.replace(',', '.')), delito: delitoPrincipal ?? 'delito principal', medible: !!delitoPrincipal }];
  return crudo.split(/\n|;|,|\+|\s+Y\s+/i).map((p) => p.trim()).filter(Boolean).map((p) => {
    const m = p.match(/^(\d+)\s+(.+)$/);
    if (!m) return { casos: null, delito: p, medible: false };
    const d = delitoDashboard(m[2]);
    return { casos: Number(m[1]), delito: d ?? m[2].trim().toLowerCase(), medible: !!d };
  });
}

function CeldaAporte({ valor, onChange, delitoPrincipal }: { valor: string; onChange: (v: string) => void; delitoPrincipal: string | null }) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(valor);
  if (editando) {
    return (
      <textarea
        autoFocus
        value={texto}
        rows={2}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={() => { setEditando(false); if (texto !== valor) onChange(texto); }}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } if (e.key === 'Escape') { setTexto(valor); setEditando(false); } }}
        placeholder="ej. 6 hurtos personas"
        className="w-40 rounded border border-brand-green px-1.5 py-1 text-xs outline-none"
      />
    );
  }
  return (
    <button type="button" onClick={() => { setTexto(valor); setEditando(true); }} className="w-full min-w-[110px] whitespace-pre-line rounded px-1.5 py-1 text-left text-xs hover:bg-emerald-50" title="Clic para editar (Enter guarda, Shift+Enter nueva línea)">
      {valor ? (() => {
        const ls = lineasAporte(valor, delitoPrincipal);
        const total = ls.reduce((t, l) => t + (l.casos ?? 0), 0);
        return (
          <span className="block space-y-0.5">
            {ls.map((l, i) => (
              <span key={i} className="flex items-baseline gap-1 whitespace-nowrap">
                {l.casos != null && <b className="text-[13px] font-extrabold text-[#102746]">{formatNumero(l.casos)}</b>}
                <span className={l.medible ? 'text-slate-600' : 'text-slate-400'}>{l.casos != null ? `caso${l.casos === 1 ? '' : 's'} de ` : ''}{l.delito}{!l.medible && l.casos != null && <span className="ml-0.5 text-[9.5px] italic">(sin equivalente)</span>}</span>
              </span>
            ))}
            {ls.filter((l) => l.casos != null).length > 1 && <span className="mt-0.5 block border-t border-slate-200 pt-0.5 text-[10.5px] font-bold text-[#102746]">Total: {formatNumero(total)} casos</span>}
          </span>
        );
      })() : <span className="text-slate-300">+ agregar</span>}
    </button>
  );
}

// ── Filtros, columnas y piezas visuales (solo presentación) ──────────────

const CLASE_TITULO = 'text-[14px] font-bold leading-snug text-[#102746]';
const ETIQUETAS_MES = Object.fromEntries(['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'].map((m, i) => [String(i + 1), m]));

interface FiltrosMacri { anio: string[]; mes: string[]; estado: string[]; grupo: string[]; delito: string[]; estrategia: string[]; zona: string[]; cumplimiento: string[] }
const FILTROS_MACRI_VACIOS: FiltrosMacri = { anio: [], mes: [], estado: [], grupo: [], delito: [], estrategia: [], zona: [], cumplimiento: [] };
const GETTERS_MACRI: Record<keyof FiltrosMacri, (f: FilaCalculada) => string> = {
  anio: (f) => (f.o.fechaFinal ? String(f.o.fechaFinal.getFullYear()) : ''),
  mes: (f) => (f.o.fechaFinal ? String(f.o.fechaFinal.getMonth() + 1) : ''),
  estado: (f) => f.o.estadoActual,
  grupo: (f) => f.o.grupo,
  delito: (f) => f.o.delitoPrincipal,
  estrategia: (f) => f.o.estrategia,
  zona: (f) => (f.comunas.length ? f.comunas.map((c) => `Comuna ${c}`).join(', ') : 'Sin zona'),
  cumplimiento: (f) => (f.s.seCumple === 'SI' ? 'Se cumple' : f.s.seCumple === 'NO' ? 'No se cumple' : 'Sin evaluar'),
};
function cumpleFiltros(f: FilaCalculada, filtros: FiltrosMacri, omitir?: keyof FiltrosMacri): boolean {
  return (Object.keys(filtros) as (keyof FiltrosMacri)[]).every((k) => k === omitir || filtros[k].length === 0 || filtros[k].includes(GETTERS_MACRI[k](f)));
}
const CAMPOS_FILTRO: { k: keyof FiltrosMacri; label: string; icono: ReactNode }[] = [
  { k: 'anio', label: 'Año (fecha final)', icono: <CalendarDays size={18} /> },
  { k: 'mes', label: 'Mes (fecha final)', icono: <CalendarRange size={18} /> },
  { k: 'estado', label: 'Estado actual', icono: <ListChecks size={18} /> },
  { k: 'grupo', label: 'Grupo', icono: <Users size={18} /> },
  { k: 'delito', label: 'Delito principal', icono: <FileText size={18} /> },
  { k: 'estrategia', label: 'Estrategia', icono: <Layers size={18} /> },
  { k: 'zona', label: 'Zona injerencia', icono: <MapPin size={18} /> },
  { k: 'cumplimiento', label: 'Cumplimiento', icono: <CheckCircle2 size={18} /> },
];

type ColumnaOpcional = 'grupo' | 'delito' | 'estrategia' | 'zona' | 'mepoy' | 'comuna' | 'aporte' | 'impacto';
const COLUMNAS_OPCIONALES: { k: ColumnaOpcional; label: string }[] = [
  { k: 'grupo', label: 'Grupo' }, { k: 'delito', label: 'Delito principal' }, { k: 'estrategia', label: 'Estrategia' }, { k: 'zona', label: 'Zona injerencia' },
  { k: 'mepoy', label: 'Delictividad MEPOY' }, { k: 'comuna', label: 'Delitos comuna' }, { k: 'aporte', label: 'Aporte en casos' }, { k: 'impacto', label: 'Impacto en reducción' },
];

/** Conteo de objetivos por un campo, con su participación (para las barras). */
function contarObjetivos(filas: FilaCalculada[], campo: (f: FilaCalculada) => string) {
  const m = new Map<string, number>();
  for (const f of filas) { const v = campo(f); m.set(v, (m.get(v) || 0) + 1); }
  const total = filas.length;
  return Array.from(m.entries()).map(([key, casos]) => ({ key, casos, aportePct: total > 0 ? (casos / total) * 100 : 0 })).sort((a, b) => b.casos - a.casos);
}

/** Dona de cumplimiento: % que se cumple en el centro. */
function DonaCumplimiento({ si, no, sinEvaluar }: { si: number; no: number; sinEvaluar: number }) {
  const total = si + no + sinEvaluar;
  const items = [
    { k: 'Se cumple', n: si, color: '#16a34a' },
    { k: 'No se cumple', n: no, color: '#ef4444' },
    { k: 'Sin evaluar', n: sinEvaluar, color: '#cbd5e1' },
  ];
  const R = 62, r = 42, C = 80;
  let ang = -Math.PI / 2;
  const arcos = items.filter((it) => it.n > 0).map((it) => {
    const frac = total > 0 ? it.n / total : 0;
    const a0 = ang, a1 = ang + frac * Math.PI * 2; ang = a1;
    const p = (rad: number, a: number) => `${C + rad * Math.cos(a)} ${C + rad * Math.sin(a)}`;
    const grande = a1 - a0 > Math.PI ? 1 : 0;
    const d = frac >= 0.9999
      ? `M ${p(R, 0)} A ${R} ${R} 0 1 1 ${p(R, Math.PI)} A ${R} ${R} 0 1 1 ${p(R, 0)} M ${p(r, 0)} A ${r} ${r} 0 1 0 ${p(r, Math.PI)} A ${r} ${r} 0 1 0 ${p(r, 0)} Z`
      : `M ${p(R, a0)} A ${R} ${R} 0 ${grande} 1 ${p(R, a1)} L ${p(r, a1)} A ${r} ${r} 0 ${grande} 0 ${p(r, a0)} Z`;
    return { ...it, d };
  });
  return (
    <div className="flex flex-wrap items-center gap-4">
      <svg width={150} height={150} viewBox="0 0 160 160" className="shrink-0" role="img" aria-label="Cumplimiento de objetivos">
        {arcos.map((a) => <path key={a.k} d={a.d} fill={a.color} stroke="#fff" strokeWidth="1.5" />)}
        <text x={C} y={C + 2} textAnchor="middle" fontSize="21" fontWeight="800" fill="#102746">{pct(si, total)}</text>
        <text x={C} y={C + 19} textAnchor="middle" fontSize="11" fill="#64748b">{si} de {total}</text>
      </svg>
      <table className="min-w-[150px] flex-1 text-[12.5px]">
        <tbody>
          {items.map((it) => (
            <tr key={it.k}>
              <td className="py-[3px] pr-2"><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm align-[-1px]" style={{ background: it.color }} /><span className="text-slate-700">{it.k}</span></td>
              <td className="py-[3px] pr-2 text-right font-bold tabular-nums text-[#102746]">{it.n}</td>
              <td className="py-[3px] text-right tabular-nums text-slate-500">{pct(it.n, total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Página ────────────────────────────────────────────────────────────────

export function Macri() {
  const { records, meta } = useData();
  const [objetivos, setObjetivos] = useState<ObjetivoMacri[] | null>(null);
  const [seguimiento, setSeguimiento] = useState<Record<string, SeguimientoMacri>>({});
  const [borrador, setBorrador] = useState<Record<string, SeguimientoMacri>>({});
  const [resumen, setResumen] = useState<ResumenCarga | null>(null);
  const [verResumen, setVerResumen] = useState(true);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [filtroEstado, setFiltroEstado] = useState<string | null>(null);
  const [filtroAlerta, setFiltroAlerta] = useState<'vencidos' | 'porVencer' | 'cumplidos' | 'noCumplidos' | 'sinEvaluar' | 'prorroga' | 'noEjecutadas' | null>(null);
  const [busqueda, setBusqueda] = useState('');
  // Filtros de análisis (sobre campos que ya trae la matriz). No cambian
  // ningún cálculo: solo deciden qué objetivos entran en indicadores,
  // gráficos y tabla.
  const [filtrosMacri, setFiltrosMacri] = useState<FiltrosMacri>(FILTROS_MACRI_VACIOS);
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(true);
  const [columnasOcultas, setColumnasOcultas] = useState<ColumnaOpcional[]>([]);
  const [menuColumnas, setMenuColumnas] = useState(false);
  const [topDelitos, setTopDelitos] = useState<5 | 10 | 'todos'>(5);

  const { backendUrl, supabaseAnonKey } = obtenerConfig();
  const servidor = !!backendUrl && !!supabaseAnonKey;

  useEffect(() => {
    (async () => {
      if (servidor) {
        try {
          const r = await descargarMacriSupabase(backendUrl, supabaseAnonKey);
          if (r.objetivos.length > 0) {
            setObjetivos(r.objetivos); setSeguimiento(r.seguimiento); setResumen(r.resumen);
            await guardarMacriLocal(r);
            sincronizarCapaMacriDesdeObjetivos(r.objetivos).catch(() => {});
            return;
          }
        } catch { /* sin servidor — se usa la copia local */ }
      }
      const local = await cargarMacriLocal();
      if (local) {
        setObjetivos(local.objetivos); setSeguimiento(local.seguimiento); setResumen(local.resumen);
        sincronizarCapaMacriDesdeObjetivos(local.objetivos).catch(() => {});
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Aviso antes de cerrar la pestaña con cambios sin guardar.
  const pendientes = Object.keys(borrador).length;
  const sesionCuenta = useSesionCuenta();
  const sesionAdmin = useSesionAdmin();
  const usuarioActual = sesionCuenta?.sesion?.nombre || sesionCuenta?.sesion?.usuario || (sesionAdmin ? 'Administrador' : 'Dashboard');
  useEffect(() => {
    if (pendientes === 0) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [pendientes]);

  async function manejarArchivo(file: File) {
    setCargando(true); setError(null); setAviso(null);
    try {
      const nuevos = await leerMatrizMacri(file);
      if (nuevos.length === 0) throw new Error('La matriz no tiene objetivos.');
      const res = compararCargas(objetivos ?? [], nuevos, file.name);
      // Lo que trae el archivo manual en SE CUMPLE / PRÓRROGA / APORTE solo
      // se toma para objetivos que todavía NO tienen seguimiento guardado.
      setObjetivos(nuevos); setResumen(res); setVerResumen(true); setFiltroEstado(null);
      await guardarMacriLocal({ objetivos: nuevos, seguimiento, resumen: res });
      sincronizarCapaMacriDesdeObjetivos(nuevos).catch(() => {});
      setAviso(`${nuevos.length} objetivo(s) cargados.`);
      if (servidor) {
        try {
          const clave = pedirClaveSesion('subir la matriz GIOC');
          if (!clave) throw new Error(MENSAJE_SIN_CLAVE);
          await subirMacriSupabase(FUNCION_SUBIR_REGISTROS, clave, nuevos, res, 'No identificado');
          setAviso(`${nuevos.length} objetivo(s) cargados y sincronizados con el servidor central.`);
        } catch (e) {
          revisarErrorDeClave(e);
          setAviso(`${nuevos.length} objetivo(s) cargados en este navegador, pero no se pudo sincronizar: ${e instanceof Error ? e.message : 'error desconocido'}`);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer el archivo.');
    } finally {
      setCargando(false);
    }
  }

  function seguimientoDe(o: ObjetivoMacri): SeguimientoMacri {
    return borrador[o.__id] ?? seguimiento[o.__id] ?? seguimientoInicial(o);
  }

  function editar(o: ObjetivoMacri, cambio: Partial<SeguimientoMacri>) {
    setBorrador((b) => ({ ...b, [o.__id]: { ...seguimientoDe(o), ...cambio } }));
  }

  async function guardar() {
    if (pendientes === 0 || !objetivos) return;
    setGuardando(true); setError(null);
    const ahora = new Date().toISOString();
    // Trazabilidad: quién guardó, y cada cambio de estado de la operación se AGREGA al historial (nunca se borra).
    const cambios = Object.values(borrador).map((s) => {
      const previo = seguimiento[s.__id];
      const antes = previo?.estadoOperacion ?? null, ahoraEstado = s.estadoOperacion ?? null;
      const historial: CambioOperacion[] = [...(previo?.historialOperacion ?? [])];
      if (antes !== ahoraEstado) historial.push({ de: antes, a: ahoraEstado, fecha: ahora, por: usuarioActual });
      return { ...s, historialOperacion: historial, actualizadoEn: ahora, actualizadoPor: usuarioActual };
    });
    const nuevoSeguimiento = { ...seguimiento };
    for (const c of cambios) nuevoSeguimiento[c.__id] = c;
    try {
      await guardarMacriLocal({ objetivos, seguimiento: nuevoSeguimiento, resumen });
      setSeguimiento(nuevoSeguimiento);
      setBorrador({});
      if (servidor) {
        try {
          const clave = pedirClaveSesion('guardar el seguimiento');
          if (!clave) throw new Error(MENSAJE_SIN_CLAVE);
          await subirSeguimientoSupabase(FUNCION_SUBIR_REGISTROS, clave, cambios, usuarioActual);
          setAviso(`${cambios.length} cambio(s) guardados y sincronizados — todos verán el seguimiento actualizado.`);
        } catch (e) {
          revisarErrorDeClave(e);
          setAviso(`${cambios.length} cambio(s) guardados en este navegador, pero no se pudieron sincronizar: ${e instanceof Error ? e.message : 'error desconocido'}`);
        }
      } else {
        setAviso(`${cambios.length} cambio(s) guardados en este navegador.`);
      }
    } finally {
      setGuardando(false);
    }
  }

  // ── Delictividad: año de la fecha de corte, 1 de enero → corte ─────────
  const corte = useMemo(() => meta?.fechaMaxParametro ?? meta?.fechaMax ?? null, [meta]);
  // Índice de fechas (día) por delito y por delito+CAI, para contar en
  // cualquier rango de fechas sin recorrer la base en cada fila.
  const indice = useMemo(() => {
    const porDelito = new Map<string, number[]>();
    const porCai = new Map<string, number[]>();
    const meter = (m: Map<string, number[]>, k: string, t: number, n: number) => { const a = m.get(k) ?? []; for (let i = 0; i < n; i++) a.push(t); m.set(k, a); };
    for (const r of records) {
      if (!r.fecha) continue;
      const t = new Date(r.fecha.getFullYear(), r.fecha.getMonth(), r.fecha.getDate()).getTime();
      const n = r.cantidad || 1;
      meter(porDelito, r.delito, t, n);
      meter(porCai, `${r.delito}|${r.cai}`, t, n);
    }
    for (const a of porDelito.values()) a.sort((x, y) => x - y);
    for (const a of porCai.values()) a.sort((x, y) => x - y);
    return { porDelito, porCai };
  }, [records]);
  /** Casos en [desde, hasta] (días, inclusive). */
  const contar = (arr: number[] | undefined, desde: number, hasta: number) => {
    if (!arr || !arr.length) return 0;
    const lb = (v: number) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < v) lo = m + 1; else hi = m; } return lo; };
    return lb(hasta + 1) - lb(desde);
  };

  /** Evaluación antes/después de UNA estructura con su propia fecha de desarticulación. */
  function evaluarEstructura(
    ff: number | null, corteT: number | null, comunas: number[], base: string | null,
    delitos: { delito: string; aporte: number | null }[], enComunas: (d: string, desde: number, hasta: number) => number,
  ): EvaluacionMacri {
    const DIA = 86400000;
    const vacia = (motivo: string): EvaluacionMacri => ({ noEvaluable: motivo, fechaDesarticulacion: ff != null ? new Date(ff) : null, corte: corteT != null ? new Date(corteT) : null, rangoAntes: null, rangoDespues: null, diasAntes: 0, diasDespues: 0, delitos: [], mepoy: null, zona: null, consolidado: 'Sin información suficiente' });
    if (ff == null) return vacia('sin fecha de desarticulación (digítela en la columna)');
    if (corteT == null) return vacia('sin fecha de corte de la base');
    const antesIni = new Date(new Date(ff).getFullYear(), 0, 1).getTime();
    const diasAntes = Math.round((ff - antesIni) / DIA);
    const diasDespues = Math.round((corteT - ff) / DIA);
    if (diasDespues < 1) return vacia('la desarticulación es igual o posterior al corte');
    if (diasAntes < 1) return vacia('desarticulación el 1 de enero: sin periodo anterior');
    // Delitos del objetivo: los que aporta (APORTE EN CASOS); si no hay aporte, el delito principal.
    const lista = new Map<string, { aporte: number | null; principal: boolean }>();
    for (const d of delitos) lista.set(d.delito, { aporte: d.aporte, principal: d.delito === base });
    if (lista.size === 0) return vacia('delito sin equivalente en la base de delitos');
    const hayZona = comunas.length > 0;
    const det = Array.from(lista.entries()).map(([delito, x]) => ({
      delito, principal: x.principal, aporte: x.aporte,
      mAntes: contar(indice.porDelito.get(delito), antesIni, ff - DIA),
      mDespues: contar(indice.porDelito.get(delito), ff + DIA, corteT),
      zAntes: hayZona ? enComunas(delito, antesIni, ff - DIA) : null,
      zDespues: hayZona ? enComunas(delito, ff + DIA, corteT) : null,
    }));
    const sum = (k: 'mAntes' | 'mDespues' | 'zAntes' | 'zDespues') => det.reduce((t, d) => t + (d[k] ?? 0), 0);
    const mepoy = evaluarAmbito(sum('mAntes'), sum('mDespues'), diasAntes, diasDespues);
    const zona = evaluarAmbito(sum('zAntes'), sum('zDespues'), diasAntes, diasDespues, hayZona ? undefined : 'sin zona de injerencia registrada');
    return {
      noEvaluable: null, fechaDesarticulacion: new Date(ff), corte: new Date(corteT),
      rangoAntes: [new Date(antesIni), new Date(ff - DIA)], rangoDespues: [new Date(ff + DIA), new Date(corteT)],
      diasAntes, diasDespues, delitos: det, mepoy, zona, consolidado: consolidar(mepoy, zona),
    };
  }

  const filas: FilaCalculada[] = useMemo(() => {
    if (!objetivos) return [];
    return objetivos
      .map((o) => {
        const s = borrador[o.__id] ?? seguimiento[o.__id] ?? seguimientoInicial(o);
        const zonaTexto = s.zonaTexto ?? o.zonaTexto;
        const comunasTxt = extraerComunas(zonaTexto);
        const comunas = comunasTxt.length ? comunasTxt : o.comuna != null && s.zonaTexto == null ? [o.comuna] : [];
        const comuna = comunas[0] ?? null;
        // Fecha de referencia: fecha final (desarticulación); si es posterior al corte, el corte.
        const DIA = 86400000;
        const corteT = corte ? new Date(corte.getFullYear(), corte.getMonth(), corte.getDate()).getTime() : null;
        const ff = o.fechaFinal ? new Date(o.fechaFinal.getFullYear(), o.fechaFinal.getMonth(), o.fechaFinal.getDate()).getTime() : null;
        // Fecha de desarticulación (columna de la matriz). Las columnas y el
        // aporte se miden hasta el día anterior a ella; sin ella, a la fecha final.
        const fechaDesart = fechaDesartDe(o, s);
        const fd = fechaDesart ? new Date(fechaDesart.getFullYear(), fechaDesart.getMonth(), fechaDesart.getDate()).getTime() : null;
        // Cifras generales del delito: todo lo que lleva el año (1 ene → corte de la base).
        const refT = corteT;
        const fechaRef = refT != null ? new Date(refT) : null;
        const inicioAnio = fechaRef ? new Date(fechaRef.getFullYear(), 0, 1).getTime() : 0;
        // Mismo periodo del año anterior (para saber si el delito se reduce).
        const antIni = fechaRef ? new Date(fechaRef.getFullYear() - 1, 0, 1).getTime() : 0;
        const antFin = fechaRef ? new Date(fechaRef.getFullYear() - 1, fechaRef.getMonth(), fechaRef.getDate()).getTime() : 0;
        const enComunas = (delito: string, desde: number, hasta: number) => comunas.reduce((t, c) => t + contar(indice.porCai.get(`${delito}|CAI ${c}`), desde, hasta), 0);
        const base = delitoDashboard(o.delitoPrincipalTexto);
        const { items, noMedible } = interpretarAporte(s.aporte, base);
        const porDelito = new Map<string, number | null>();
        for (const it of items) if (it.delito) porDelito.set(it.delito, (porDelito.get(it.delito) ?? 0) + it.casos);
        if (porDelito.size === 0 && base) porDelito.set(base, null);
        const delitos = Array.from(porDelito.entries()).map(([delito, aporte]) => ({
          delito,
          aporte,
          mepoy: refT != null ? contar(indice.porDelito.get(delito), inicioAnio, refT) : 0,
          comuna: refT != null && comunas.length ? enComunas(delito, inicioAnio, refT) : null,
          mepoyAnt: refT != null ? contar(indice.porDelito.get(delito), antIni, antFin) : 0,
          comunaAnt: refT != null && comunas.length ? enComunas(delito, antIni, antFin) : null,
        }));
        const conAporte = delitos.filter((d) => d.aporte != null);
        const medibles = conAporte.length ? conAporte : delitos;
        const evaluacion = evaluarEstructura(fd, corteT, comunas, base, delitos, enComunas);
        const sit = situacionOperacion(o, s, fechaDesart);
        return {
          operacion: sit.operacion, operacionInferida: sit.inferida,
          o, s, zonaTexto, comuna, comunas, fechaRef, evaluacion, fechaDesart, fechaDesartManual: s.fechaDesarticulacion != null, delitos, noMedible,
          sinEquivalente: delitos.length === 0,
          aporteTotal: conAporte.reduce((a, d) => a + (d.aporte ?? 0), 0),
          comunaTotal: conAporte.reduce((a, d) => a + (d.comuna ?? 0), 0),
          mepoyTotal: conAporte.reduce((a, d) => a + d.mepoy, 0),
          mepoyAntTotal: medibles.reduce((a, d) => a + d.mepoyAnt, 0),
          comunaAntTotal: medibles.reduce((a, d) => a + (d.comunaAnt ?? 0), 0),
          periodoActual: refT != null ? [new Date(inicioAnio), new Date(refT)] as [Date, Date] : null,
          periodoAnterior: refT != null ? [new Date(antIni), new Date(antFin)] as [Date, Date] : null,
          dias: diasHasta(o.fechaFinal),
        };
      })
      .sort((a, b) => (a.o.fechaFinal?.getTime() ?? Infinity) - (b.o.fechaFinal?.getTime() ?? Infinity) || a.o.nombreObjetivo.localeCompare(b.o.nombreObjetivo, 'es'));
  }, [objetivos, seguimiento, borrador, indice, corte]); // eslint-disable-line react-hooks/exhaustive-deps

  const opcionesFiltro = useMemo(() => {
    const o = {} as Record<keyof FiltrosMacri, string[]>;
    for (const k of Object.keys(GETTERS_MACRI) as (keyof FiltrosMacri)[]) {
      const otros = filas.filter((f) => cumpleFiltros(f, filtrosMacri, k));
      o[k] = Array.from(new Set(otros.map(GETTERS_MACRI[k]).filter(Boolean))).sort((x, y) => (k === 'anio' || k === 'mes' ? Number(x) - Number(y) : x.localeCompare(y, 'es')));
    }
    return o;
  }, [filas, filtrosMacri]);
  const filasFiltradas = useMemo(() => filas.filter((f) => cumpleFiltros(f, filtrosMacri)), [filas, filtrosMacri]);

  const estados = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of filasFiltradas) m.set(f.o.estadoActual, (m.get(f.o.estadoActual) || 0) + 1);
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [filasFiltradas]);

  const esVencido = (f: FilaCalculada) => f.dias != null && f.dias < 0 && f.s.seCumple !== 'SI';
  const esPorVencer = (f: FilaCalculada) => f.dias != null && f.dias >= 0 && f.dias <= DIAS_ALERTA && f.s.seCumple !== 'SI';
  const indicadores = useMemo(() => ({
    cumplidos: filasFiltradas.filter((f) => f.s.seCumple === 'SI').length,
    noCumplidos: filasFiltradas.filter((f) => f.s.seCumple === 'NO').length,
    sinEvaluar: filasFiltradas.filter((f) => f.s.seCumple == null).length,
    prorroga: filasFiltradas.filter((f) => f.s.prorroga).length,
    vencidos: filasFiltradas.filter(esVencido).length,
    porVencer: filasFiltradas.filter(esPorVencer).length,
    noEjecutadas: filasFiltradas.filter((f) => f.operacion === 'NO_EJECUTADA').length,
  }), [filasFiltradas]); // eslint-disable-line react-hooks/exhaustive-deps

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return filasFiltradas.filter((f) => {
      if (filtroEstado && f.o.estadoActual !== filtroEstado) return false;
      if (filtroAlerta === 'vencidos' && !esVencido(f)) return false;
      if (filtroAlerta === 'porVencer' && !esPorVencer(f)) return false;
      if (filtroAlerta === 'cumplidos' && f.s.seCumple !== 'SI') return false;
      if (filtroAlerta === 'noCumplidos' && f.s.seCumple !== 'NO') return false;
      if (filtroAlerta === 'sinEvaluar' && f.s.seCumple != null) return false;
      if (filtroAlerta === 'prorroga' && !f.s.prorroga) return false;
      if (filtroAlerta === 'noEjecutadas' && f.operacion !== 'NO_EJECUTADA') return false;
      if (q && ![f.o.nombreObjetivo, f.o.grupo, f.o.delitoPrincipal, f.o.estrategia, f.zonaTexto].some((v) => v.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [filasFiltradas, filtroEstado, filtroAlerta, busqueda]); // eslint-disable-line react-hooks/exhaustive-deps

  function descargarExcel() {
    const enc1 = ['FECHA FINAL', 'ESTADO ACTUAL', 'GRUPO', 'NOMBRE OBJETIVO', 'DELITO PRINCIPAL', 'ESTRATEGIA', 'SE CUMPLE', '', 'PRÓRROGA', 'ZONA INJERENCIA', 'DELICTIVIDAD MEPOY', 'DELITOS COMUNA', 'APORTE EN CASOS', 'IMPACTO MEPOY (%)', 'IMPACTO ZONA (%)', 'FECHA DE DESARTICULACIÓN', 'MEPOY: AÑO ACTUAL vs ANTERIOR', 'ZONA: AÑO ACTUAL vs ANTERIOR', 'MEPOY: ¿REDUCCIÓN?', 'ZONA: ¿REDUCCIÓN?', 'RESULTADO DE LA EVALUACIÓN', 'ESTADO DE LA OPERACIÓN', 'ÚLTIMO CAMBIO DE ESTADO'];
    const enc2 = ['', '', '', '', '', '', 'SI', 'NO', 'X', '', '', '', '', '', '', '', '', '', '', '', '', '', ''];
    const datos = visibles.map((f) => [
      fechaCorta(f.o.fechaFinal), f.o.estadoActual, f.o.grupo, f.o.nombreObjetivo, f.o.delitoPrincipalTexto, f.o.estrategia,
      f.s.seCumple === 'SI' ? 'X' : '', f.s.seCumple === 'NO' ? 'X' : '', f.s.prorroga ? 'X' : '', f.zonaTexto,
      f.delitos.map((d) => `${d.delito}: ${d.mepoy}`).join('\n'),
      f.delitos.map((d) => `${d.delito}: ${d.comuna ?? 'n/a'}`).join('\n'),
      f.s.aporte,
      ...(() => {
        const { mepoy: m, zona: z } = ambitosImpacto(f);
        const h = f.s.historialOperacion?.at(-1);
        const op = [etiquetaSituacion(f.operacion) + (f.operacionInferida && f.operacion !== 'SIN_REGISTRO' ? ' (deducido)' : ''), h ? `${new Date(h.fecha).toLocaleString('es-CO')} · ${h.por}` : ''];
        // Sin operación ejecutada: sin porcentajes ni veredicto de reducción.
        const imp = (a: AmbitoImpacto | null) => (a && a.aporte > 0 && a.total > 0 ? pct(a.aporte, a.total) : '');
        const comp = (a: AmbitoImpacto | null) => (a ? `${a.anio}: ${a.total} · ${a.anio - 1}: ${a.anterior}${a.anterior > 0 ? ` (${textoVar(((a.total - a.anterior) / a.anterior) * 100)})` : ''}` : '');
        const red = (a: AmbitoImpacto | null) => (!a || a.anterior === 0 ? 'No evaluable' : a.total < a.anterior ? 'Se evidencia reducción' : a.total > a.anterior ? 'No se evidencia reducción' : 'Sin variación');
        if (f.operacion !== 'EJECUTADA') return ['', '', fechaCorta(f.fechaDesart), comp(m), comp(z), 'No evaluable', 'No evaluable', textoEfectividad(f), ...op];
        return [imp(m), imp(z), fechaCorta(f.fechaDesart), comp(m), comp(z), red(m), red(z), textoEfectividad(f), ...op];
      })(),
    ]);
    const hoja = XLSX.utils.aoa_to_sheet([enc1, enc2, ...datos]);
    hoja['!merges'] = [
      ...[0, 1, 2, 3, 4, 5, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22].map((c) => ({ s: { r: 0, c }, e: { r: 1, c } })),
      { s: { r: 0, c: 6 }, e: { r: 0, c: 7 } },
    ];
    hoja['!cols'] = [12, 20, 10, 24, 40, 12, 5, 5, 9, 16, 22, 22, 22, 14, 12, 12, 18, 18, 12, 12, 34, 22, 30].map((wch) => ({ wch }));
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, 'Seguimiento GIOC');
    XLSX.utils.book_append_sheet(libro, hojaAuditoria(visibles), 'Auditoría impacto');
    XLSX.writeFile(libro, `seguimiento_GIOC_MEPOY_${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  const hayCambiosCarga = resumen && (resumen.nuevos.length + resumen.retirados.length + resumen.cambiosEstado.length + resumen.cambiosFecha.length) > 0;
  const total = filasFiltradas.length;
  const porcentaje = (n: number) => (total > 0 ? `${formatDecimal((n / total) * 100, 1)}% del total` : '—');
  const hayFiltros = Object.values(filtrosMacri).some((v) => v.length > 0);
  const setFiltro = (k: keyof FiltrosMacri) => (v: string[]) => setFiltrosMacri((f) => ({ ...f, [k]: v }));
  const visible = (c: ColumnaOpcional) => !columnasOcultas.includes(c);
  const porEstrategia = contarObjetivos(filasFiltradas, (f) => f.o.estrategia || 'Sin estrategia');
  const porDelito = contarObjetivos(filasFiltradas, (f) => f.o.delitoPrincipal || 'Sin delito');
  const ESTADO_COLORES = ['#006F68', '#5aaee8', '#f2b233', '#8b5cf6', '#94a3b8', '#ef4444'];

  // Tarjetas: Total, una por estado actual, y los indicadores de seguimiento.
  const tarjetas: { clave: string; titulo: string; n: number; icono: ReactNode; tono: string; tile: string; numero: string; activa: boolean; onClick: () => void }[] = [
    ...estados.map(([estado, n], i) => ({
      clave: `estado-${estado}`, titulo: estado, n,
      icono: i % 2 === 0 ? <FileText size={22} /> : <FileCheck2 size={22} />,
      tono: i % 2 === 0 ? 'bg-[#e8f7f0] border-[#cdeee0]' : 'bg-[#eaf4fb] border-[#d3e3f4]',
      tile: i % 2 === 0 ? 'bg-[#008A63] text-white' : 'bg-[#2f7de1] text-white',
      numero: 'text-[#102746]',
      activa: filtroEstado === estado,
      onClick: () => setFiltroEstado(filtroEstado === estado ? null : estado),
    })),
    ...([
      ['cumplidos', 'Se cumple', indicadores.cumplidos, <Check key="i" size={22} strokeWidth={3} />, 'bg-[#e8f7f0] border-[#cdeee0]', 'bg-[#22c55e] text-white', 'text-[#102746]'],
      ['noCumplidos', 'No se cumple', indicadores.noCumplidos, <X key="i" size={22} strokeWidth={3} />, 'bg-rose-50 border-rose-100', 'bg-rose-500 text-white', 'text-rose-600'],
      ['sinEvaluar', 'Sin evaluar', indicadores.sinEvaluar, <Clock key="i" size={22} />, 'bg-slate-100 border-slate-200', 'bg-slate-500 text-white', 'text-[#102746]'],
      ['prorroga', 'Con prórroga', indicadores.prorroga, <Hourglass key="i" size={22} />, 'bg-amber-50 border-amber-100', 'bg-amber-500 text-white', 'text-amber-600'],
      ['porVencer', `Vence ≤ ${DIAS_ALERTA} días`, indicadores.porVencer, <CalendarClock key="i" size={22} />, 'bg-violet-50 border-violet-100', 'bg-violet-500 text-white', 'text-violet-700'],
      ['vencidos', 'Vencidos', indicadores.vencidos, <AlertTriangle key="i" size={22} />, 'bg-rose-50 border-rose-100', 'bg-rose-500 text-white', 'text-rose-600'],
      ['noEjecutadas', 'Op. no ejecutada', indicadores.noEjecutadas, <Ban key="i" size={22} />, 'bg-amber-50 border-amber-200', 'bg-amber-500 text-white', 'text-amber-700'],
    ] as const).map(([clave, titulo, n, icono, tono, tile, numero]) => ({
      clave, titulo, n, icono, tono, tile, numero,
      activa: filtroAlerta === clave,
      onClick: () => setFiltroAlerta(filtroAlerta === clave ? null : clave),
    })),
  ];

  return (
    <div className="space-y-3">
      {/* ENCABEZADO */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#DDF5EC] text-[#006F68]"><Crosshair size={28} /></span>
          <div className="min-w-0">
            <h1 className="text-[22px] font-extrabold leading-tight text-[#102746]">MACRI — Seguimiento de objetivos GIOC</h1>
            <p className="text-[13px] text-slate-500">Monitoreo, control y análisis del cumplimiento de objetivos operacionales.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2.5 rounded-xl border border-[#cfe8e1] bg-[#eef8f5] px-3.5 py-2">
            <CalendarDays size={18} className="text-[#006F68]" />
            <div className="text-[11.5px] leading-tight text-[#102746]">
              <p>Periodo de análisis</p>
              <p className="font-semibold">{corte ? `1/01/${corte.getFullYear()} a ${fechaCorta(corte)}` : 'sin base de Delictividad cargada'}</p>
            </div>
          </div>
          {objetivos && (
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2">
              <Target size={18} className="text-[#102746]" />
              <div className="text-[11.5px] leading-tight text-[#102746]">
                <p className="font-bold">{objetivos.length} objetivo(s)</p>
                <p className="text-slate-600">Delictividad</p>
              </div>
            </div>
          )}
          {resumen && (
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2">
              <RefreshCcw size={18} className="text-[#006F68]" />
              <div className="text-[11.5px] leading-tight text-[#102746]">
                <p>Última carga:</p>
                <p className="text-slate-600">{new Date(resumen.fecha).toLocaleString('es-CO')}</p>
              </div>
            </div>
          )}
          <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-[#102746] px-4 py-2.5 text-[13px] font-semibold text-white hover:opacity-90">
            {cargando ? <CloudUpload size={16} className="animate-pulse" /> : objetivos ? <RefreshCcw size={16} /> : <Upload size={16} />}
            {cargando ? 'Leyendo…' : objetivos ? 'Actualizar matriz GIOC' : 'Cargar matriz GIOC'}
            <input type="file" accept=".xlsx,.xls" className="hidden" disabled={cargando} onChange={(e) => { const f = e.target.files?.[0]; if (f) manejarArchivo(f); e.target.value = ''; }} />
          </label>
        </div>
      </div>

      {error && <div className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      {aviso && <div className="flex items-start justify-between gap-2 rounded-lg bg-sky-50 p-3 text-sm text-sky-800"><span>{aviso}</span><button onClick={() => setAviso(null)}><X size={14} /></button></div>}
      {objetivos && objetivos.length > 0 && filas.every((f) => !f.fechaDesart) && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-[13px] text-amber-900" data-aviso-desarticulacion>
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <span><b>La matriz cargada no trae «FECHA DE DESARTICULACION».</b> Los objetivos que se ven se subieron con una versión anterior que no guardaba esa columna. Digite la fecha en la columna «Fecha de desarticulación» de cada estructura (y pulse Guardar), o vuelva a cargar la matriz con «Actualizar matriz GIOC».</span>
        </div>
      )}

      {/* Última carga: cambios respecto a la matriz anterior (alerta compacta) */}
      {resumen && verResumen && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[12px]">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-amber-900">
              <Info size={15} className="shrink-0 text-amber-600" />
              <b>Última carga:</b> {resumen.archivo} · {new Date(resumen.fecha).toLocaleString('es-CO')}
              {!hayCambiosCarga && <span className="text-amber-800">— Sin cambios respecto a la matriz anterior (o es la primera carga).</span>}
            </p>
            <button onClick={() => setVerResumen(false)} className="text-amber-700 hover:text-amber-900" aria-label="Cerrar aviso"><X size={14} /></button>
          </div>
          {hayCambiosCarga && (
            <div className="mt-1.5 grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-4">
              {resumen.nuevos.length > 0 && <div><p className="font-semibold text-emerald-700">Nuevos ({resumen.nuevos.length})</p>{resumen.nuevos.map((n) => <p key={n}>{n}</p>)}</div>}
              {resumen.cambiosEstado.length > 0 && <div><p className="font-semibold text-sky-700">Cambiaron de estado ({resumen.cambiosEstado.length})</p>{resumen.cambiosEstado.map((c) => <p key={c.nombre}>{c.nombre}: {c.de} → <b>{c.a}</b></p>)}</div>}
              {resumen.cambiosFecha.length > 0 && <div><p className="font-semibold text-amber-700">Cambió la fecha final ({resumen.cambiosFecha.length})</p>{resumen.cambiosFecha.map((c) => <p key={c.nombre}>{c.nombre}: {c.de} → <b>{c.a}</b></p>)}</div>}
              {resumen.retirados.length > 0 && <div><p className="font-semibold text-rose-700">Ya no aparecen ({resumen.retirados.length})</p>{resumen.retirados.map((n) => <p key={n}>{n}</p>)}</div>}
            </div>
          )}
        </div>
      )}

      {!objetivos ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-400">
          Carga la matriz GIOC (exportación del aplicativo o la tabla de seguimiento) para ver los objetivos.
        </div>
      ) : (
        <>
          {/* FILTROS DE ANÁLISIS */}
          <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#006F68] text-white"><SlidersHorizontal size={18} /></span>
                <div className="min-w-0">
                  <p className="text-[16px] font-bold leading-tight text-[#102746]">Filtros de análisis</p>
                  <p className="text-[12px] text-slate-500">Seleccione los criterios para consultar la información. Los indicadores y la tabla se actualizarán automáticamente.</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" disabled={!hayFiltros} onClick={() => setFiltrosMacri(FILTROS_MACRI_VACIOS)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#102746] hover:bg-slate-50 disabled:opacity-50">
                  <FilterX size={14} /> Limpiar filtros
                </button>
                <button type="button" onClick={() => setFiltrosAbiertos((v) => !v)} aria-label={filtrosAbiertos ? 'Contraer filtros' : 'Expandir filtros'} className="rounded-md border border-slate-200 p-1.5 text-[#102746] hover:bg-slate-100">
                  {filtrosAbiertos ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
              </div>
            </div>
            {filtrosAbiertos && (
              <div className="grid grid-cols-1 gap-3 border-t border-slate-100 px-4 py-3 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-8">
                {CAMPOS_FILTRO.map((c) => (
                  <MultiSelect key={c.k} institucional icono={c.icono} tonoIcono="bg-[#eaf4fb] text-[#102746]" label={c.label} options={opcionesFiltro[c.k]} selected={filtrosMacri[c.k]} onChange={setFiltro(c.k)} labels={c.k === 'mes' ? ETIQUETAS_MES : undefined} />
                ))}
              </div>
            )}
          </section>

          {/* INDICADORES (clic = filtra la tabla) */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5 2xl:grid-cols-[1.25fr_repeat(8,1fr)]">
            <button type="button" onClick={() => { setFiltroEstado(null); setFiltroAlerta(null); }} className={`flex items-center gap-3 rounded-xl bg-[#102746] px-3.5 py-3 text-left text-white shadow-sm transition hover:brightness-110 ${!filtroEstado && !filtroAlerta ? 'ring-2 ring-[#5eead4]/70' : ''}`}>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10"><Target size={24} /></span>
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold uppercase tracking-wide text-white/80">Total objetivos</p>
                <p className="text-[26px] font-extrabold leading-none tabular-nums">{total}</p>
                <p className="text-[11px] text-white/75">100% del total</p>
              </div>
            </button>
            {tarjetas.map((t) => (
              <button key={t.clave} type="button" onClick={t.onClick} className={`flex min-w-0 items-center gap-2.5 rounded-xl border px-3 py-3 text-left transition hover:shadow-sm ${t.tono} ${t.activa ? 'ring-2 ring-[#102746]' : ''}`}>
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${t.tile}`}>{t.icono}</span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase leading-tight tracking-wide text-slate-600">{t.titulo}</p>
                  <p className={`text-[24px] font-extrabold leading-none tabular-nums ${t.numero}`}>{t.n}</p>
                  <p className="text-[10.5px] text-slate-500">{porcentaje(t.n)}</p>
                </div>
              </button>
            ))}
          </div>

          {/* ANÁLISIS RÁPIDO */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-4">
            <Card title="Distribución por estado actual" descargable="macri-estado" icono={<IconoTitulo tono="bg-[#DDF5EC] text-[#006F68]"><Target size={16} /></IconoTitulo>} claseTitulo={CLASE_TITULO} className="h-full">
              <Top5Dona filas={estados.map(([key, casos]) => ({ key, casos }))} total={total} colores={ESTADO_COLORES} etiquetaCentro="objetivos" anchoNombre={150} />
            </Card>
            <Card title="Cumplimiento de objetivos" descargable="macri-cumplimiento" icono={<IconoTitulo tono="bg-[#DDF5EC] text-[#006F68]"><CheckCircle2 size={16} /></IconoTitulo>} claseTitulo={CLASE_TITULO} className="h-full">
              <DonaCumplimiento si={indicadores.cumplidos} no={indicadores.noCumplidos} sinEvaluar={indicadores.sinEvaluar} />
            </Card>
            <Card title="Distribución por estrategia" descargable="macri-estrategia" icono={<IconoTitulo tono="bg-[#DDF5EC] text-[#006F68]"><Layers size={16} /></IconoTitulo>} claseTitulo={CLASE_TITULO} className="h-full">
              <AporteBarList data={porEstrategia} compacta textoVacio="Sin objetivos para los filtros seleccionados." />
            </Card>
            <Card
              title="Delitos principales"
              descargable="macri-delitos"
              icono={<IconoTitulo tono="bg-[#DDF5EC] text-[#006F68]"><FileText size={16} /></IconoTitulo>}
              claseTitulo={CLASE_TITULO}
              className="h-full"
              actions={
                <div className="flex overflow-hidden rounded-md border border-slate-300">
                  {([5, 10, 'todos'] as const).map((op) => (
                    <button key={String(op)} type="button" onClick={() => setTopDelitos(op)} className={`border-l border-slate-300 px-2 py-[3px] text-[11px] font-semibold first:border-l-0 ${topDelitos === op ? 'bg-[#102746] text-white' : 'bg-white text-[#102746] hover:bg-slate-50'}`}>
                      {op === 'todos' ? 'Todas' : `Top ${op}`}
                    </button>
                  ))}
                </div>
              }
            >
              <AporteBarList data={topDelitos === 'todos' ? porDelito : porDelito.slice(0, topDelitos)} compacta textoVacio="Sin objetivos para los filtros seleccionados." />
            </Card>
          </div>

          {/* SEGUIMIENTO DE OBJETIVOS */}
          <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#006F68] text-white"><ClipboardList size={18} /></span>
                <div className="min-w-0">
                  <p className="text-[16px] font-bold leading-tight text-[#102746]">Seguimiento de objetivos <span className="text-[13px] font-normal text-slate-400">({visibles.length} de {filas.length})</span></p>
                  <p className="text-[12px] text-slate-500">Detalle de los objetivos operacionales y su estado de cumplimiento.</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">
                  <Search size={14} className="text-slate-400" />
                  <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar objetivo, grupo, delito, comuna…" className="w-60 text-[12px] outline-none" />
                </label>
                <div className="relative">
                  <button type="button" onClick={() => setMenuColumnas((v) => !v)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#102746] hover:bg-slate-50">
                    <Columns3 size={14} /> Columnas
                  </button>
                  {menuColumnas && (
                    <div className="absolute right-0 z-30 mt-1 w-56 rounded-lg border border-slate-200 bg-white p-2 text-[12px] shadow-lg">
                      {COLUMNAS_OPCIONALES.map((c) => (
                        <label key={c.k} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-slate-50">
                          <input type="checkbox" checked={visible(c.k)} onChange={() => setColumnasOcultas((prev) => (prev.includes(c.k) ? prev.filter((x) => x !== c.k) : [...prev, c.k]))} className="accent-[#102746]" />
                          {c.label}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
                <button type="button" onClick={descargarExcel} title="Descargar Excel" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#102746] hover:border-[#006F68] hover:text-[#006F68]">
                  <FileSpreadsheet size={14} /> Exportar Excel
                </button>
                <button type="button" onClick={() => { const l = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(l, hojaAuditoria(visibles), 'Auditoría impacto'); XLSX.writeFile(l, `auditoria_impacto_MACRI_${new Date().toISOString().slice(0, 10)}.xlsx`); }} title="Tabla de auditoría: periodos, días, casos, tasas diarias y variaciones por estructura y delito" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#102746] hover:border-[#006F68] hover:text-[#006F68]">
                  <ListChecks size={14} /> Auditoría impacto
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[12px]">
                <thead className="sticky top-0 z-10 text-[10.5px] uppercase tracking-wide text-white">
                  <tr className="bg-[#102746]">
                    <th rowSpan={2} className="border border-white/10 px-2 py-2 text-center font-bold">#</th>
                    <th rowSpan={2} className="border border-white/10 px-2 py-2 text-left font-bold">Fecha final</th>
                    <th rowSpan={2} className="border border-white/10 bg-[#0b5c8a] px-2 py-2 text-left font-bold" title="Con esta fecha se calculan los casos antes y después">Fecha de<br />desarticulación</th>
                    <th rowSpan={2} className="border border-white/10 px-2 py-2 text-left font-bold">Estado actual</th>
                    {visible('grupo') && <th rowSpan={2} className="border border-white/10 px-2 py-2 text-left font-bold">Grupo</th>}
                    <th rowSpan={2} className="border border-white/10 px-2 py-2 text-left font-bold">Nombre objetivo</th>
                    {visible('delito') && <th rowSpan={2} className="border border-white/10 px-2 py-2 text-left font-bold">Delito principal</th>}
                    {visible('estrategia') && <th rowSpan={2} className="border border-white/10 px-2 py-2 text-left font-bold">Estrategia</th>}
                    <th colSpan={2} className="border border-white/10 px-2 py-1 text-center font-bold">Se cumple</th>
                    <th className="border border-white/10 px-2 py-1 text-center font-bold">Prórroga</th>
                    {visible('zona') && <th rowSpan={2} className="border border-white/10 px-2 py-2 text-left font-bold">Zona injerencia</th>}
                    {visible('mepoy') && <th rowSpan={2} className="border border-white/10 bg-[#0b2a55] px-2 py-2 text-left font-bold">Delictividad MEPOY</th>}
                    {visible('comuna') && <th rowSpan={2} className="border border-white/10 bg-[#0b2a55] px-2 py-2 text-left font-bold">Delitos comuna</th>}
                    {visible('aporte') && <th rowSpan={2} className="border border-white/10 px-2 py-2 text-left font-bold">Aporte en casos</th>}
                    {visible('impacto') && <th rowSpan={2} className="border border-white/10 px-2 py-2 text-center font-bold">Impacto en reducción</th>}
                  </tr>
                  <tr className="bg-[#1c3557]">
                    <th className="w-10 border border-white/10 px-1 py-1 text-center">Si</th>
                    <th className="w-10 border border-white/10 px-1 py-1 text-center">No</th>
                    <th className="w-14 border border-white/10 px-1 py-1 text-center">X</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((f, i) => {
                    const editada = !!borrador[f.o.__id];
                    const relacion = f.aporteTotal > 0 && f.comunaTotal > 0 ? (f.aporteTotal / f.comunaTotal) * 100 : null;
                    return (
                      <tr key={f.o.__id} className={`${editada ? 'bg-amber-50' : i % 2 ? 'bg-[#f7f9fb]' : 'bg-white'} border-b border-slate-100 align-middle`}>
                        <td className="px-2 py-2 text-center"><span className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 text-[11px] font-semibold text-slate-600">{i + 1}</span></td>
                        <td className="whitespace-nowrap px-2 py-2">
                          <p className="font-semibold text-slate-700">{fechaCorta(f.o.fechaFinal)}</p>
                          {f.dias != null && f.s.seCumple !== 'SI' && (
                            <p className={`text-[10.5px] font-semibold ${f.dias < 0 ? 'text-rose-600' : f.dias <= DIAS_ALERTA ? 'text-orange-600' : 'text-slate-500'}`}>
                              {f.dias < 0 ? <><AlertTriangle size={10} className="mr-0.5 inline" />vencido hace {-f.dias} d</> : `faltan ${f.dias} d`}
                            </p>
                          )}
                          {f.s.seCumple === 'SI' && <p className="text-[10.5px] font-semibold text-[#008A63]"><CheckCircle2 size={10} className="mr-0.5 inline" />cumplido</p>}
                        </td>
                        <td className="bg-[#eef5fb] px-2 py-2" data-desart>
                          <input
                            type="date"
                            value={aISO(f.fechaDesart) ?? ''}
                            onChange={(e) => editar(f.o, { fechaDesarticulacion: e.target.value || '' })}
                            className={`w-[128px] rounded border px-1.5 py-1 text-[12px] font-semibold ${f.fechaDesart ? 'border-[#9cc3e6] bg-white text-[#102746]' : 'border-amber-300 bg-amber-50 text-amber-700'}`}
                            title="Fecha de desarticulación de la estructura"
                          />
                          <p className="mt-0.5 text-[9.5px] text-slate-500">
                            {!f.fechaDesart ? <span className="font-semibold text-amber-700">sin fecha: digítela</span> : f.fechaDesartManual ? 'digitada en el dashboard' : 'tomada de la matriz'}
                            {f.fechaDesartManual && f.o.fechaDesarticulacion && aISO(f.o.fechaDesarticulacion) !== aISO(f.fechaDesart) && <> · matriz: {fechaCorta(f.o.fechaDesarticulacion)}</>}
                          </p>
                          {f.fechaDesartManual && f.o.fechaDesarticulacion && <button type="button" onClick={() => editar(f.o, { fechaDesarticulacion: null })} className="text-[9.5px] font-semibold text-[#2f7de1] hover:underline">usar la de la matriz</button>}
                          {/* Estado de la operación: un solo valor (no puede quedar ejecutada y no ejecutada a la vez). */}
                          <SelectorOperacion f={f} onChange={(estado) => editar(f.o, { estadoOperacion: estado })} />
                        </td>
                        <td className="px-2 py-2"><span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${colorEstado(f.o.estadoActual)}`}>{f.o.estadoActual}</span></td>
                        {visible('grupo') && <td className="px-2 py-2 font-semibold text-slate-600">{f.o.grupo}</td>}
                        <td className="px-2 py-2 font-extrabold uppercase text-[#102746]">{f.o.nombreObjetivo}</td>
                        {visible('delito') && <td className="max-w-[150px] px-2 py-2" title={f.o.delitoPrincipalTexto}>{f.o.delitoPrincipal}</td>}
                        {visible('estrategia') && <td className="px-2 py-2 font-semibold text-slate-600">{f.o.estrategia || '—'}</td>}
                        <td className="border-l border-slate-100 px-1 py-2 text-center">
                          <Marca activo={f.s.seCumple === 'SI'} color="verde" titulo="Se cumple" onClick={() => editar(f.o, { seCumple: f.s.seCumple === 'SI' ? null : 'SI' })} />
                        </td>
                        <td className="px-1 py-2 text-center">
                          <Marca activo={f.s.seCumple === 'NO'} color="rojo" titulo="No se cumple" onClick={() => editar(f.o, { seCumple: f.s.seCumple === 'NO' ? null : 'NO' })} />
                        </td>
                        <td className="border-x border-slate-100 px-1 py-2 text-center">
                          <Marca activo={f.s.prorroga} color="azul" titulo="Prórroga" onClick={() => editar(f.o, { prorroga: !f.s.prorroga })} />
                        </td>
                        {visible('zona') && (
                          <td className="px-2 py-2">
                            <SelectorComunas comunas={f.comunas} texto={f.zonaTexto} onChange={(cs) => editar(f.o, { zonaTexto: cs.length ? `Comuna ${cs.join(', ')}` : '' })} />
                          </td>
                        )}
                        {visible('mepoy') && (
                          <td className="bg-[#eef8f4] px-2 py-2">
                            {f.fechaRef && f.delitos.length > 0 && <p className="mb-0.5 text-[10px] font-semibold text-slate-500">Año {f.fechaRef.getFullYear()} (total)</p>}
                            {f.delitos.length === 0 ? <span className="text-slate-400" title="El delito principal no existe en la base de Delictividad">n/a</span> : f.delitos.map((d) => (
                              <p key={d.delito} className="whitespace-nowrap"><span className="text-slate-500">{d.delito}</span> <b className="text-[#102746]">{formatNumero(d.mepoy)}</b></p>
                            ))}
                          </td>
                        )}
                        {visible('comuna') && (
                          <td className="bg-[#eef8f4] px-2 py-2">
                            {f.delitos.length > 0 && f.comunas.length > 0 && f.fechaRef && <p className="mb-0.5 text-[10px] font-semibold text-slate-500">{f.comunas.length > 1 ? `Comunas ${f.comunas.join(', ')}` : `Comuna ${f.comunas[0]}`} · año {f.fechaRef.getFullYear()} (total)</p>}
                            {f.delitos.length === 0 ? <span className="text-slate-400">n/a</span> : f.comunas.length === 0 ? <span className="text-amber-600">sin zona</span> : f.delitos.map((d) => (
                              <p key={d.delito} className="whitespace-nowrap"><span className="text-slate-500">{d.delito}</span> <b className="text-[#102746]">{formatNumero(d.comuna ?? 0)}</b></p>
                            ))}
                          </td>
                        )}
                        {visible('aporte') && <td className="px-1 py-1"><CeldaAporte valor={f.s.aporte} delitoPrincipal={delitoDashboard(f.o.delitoPrincipal)} onChange={(v) => editar(f.o, { aporte: v })} /></td>}
                        {visible('impacto') && (
                          <td className="px-2 py-2 text-center">
                            {f.operacion !== 'EJECUTADA' || relacion != null || f.delitos.length > 0 ? (
                              <ImpactoMacri
                                operacion={f.operacion}
                                {...ambitosImpacto(f)}
                                zonaTexto={f.comunas.length > 1 ? `Comunas ${f.comunas.join(', ')}` : f.comunas.length ? `Comuna ${f.comunas[0]}` : 'Sin zona registrada'}
                                nota={f.periodoActual && f.periodoAnterior ? `${fechaCorta(f.periodoActual[0])} – ${fechaCorta(f.periodoActual[1])} vs. mismo periodo ${f.periodoAnterior[1].getFullYear()}` : null}
                              />
                            ) : f.noMedible ? (
                              <span className="text-[10px] text-slate-500" title="Resultado no medible en casos de delictividad">{f.noMedible}</span>
                            ) : f.aporteTotal > 0 && f.comunas.length === 0 ? (
                              <span className="text-[10.5px] text-amber-600">asigna zona</span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {visibles.length === 0 && (
                    <tr><td colSpan={17} className="py-8 text-center text-[12px] text-slate-400">Ningún objetivo coincide con los filtros seleccionados.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="m-3 flex items-start gap-2 rounded-lg border border-slate-200 bg-[#f4f7fa] px-3 py-2 text-[11px] text-slate-500">
              <Info size={14} className="mt-[1px] shrink-0 text-[#2f7de1]" />
              <p>
                Delictividad MEPOY y Delitos comuna se miden del 1 de enero a la FECHA FINAL de cada objetivo (fecha de desarticulación). Con varias comunas en la zona de injerencia se suman los delitos de todas. Impacto en reducción = aporte en casos ÷ delitos de esos tipos en la(s) comuna(s); debajo, frente a toda la MEPOY. Delictividad MEPOY y Delitos comuna: total del delito en lo que va del año (1 de enero → corte de la base), en toda la MEPOY y en la(s) comuna(s) de la zona de injerencia. Impacto = casos aportados por la estructura ÷ total del delito (MEPOY y zona). «Se evidencia reducción» si el delito tiene menos casos que en el mismo periodo del año anterior; si tiene igual o más, no se evidencia reducción. Describe lo observado; no demuestra causalidad.
                Comuna N se cruza con CAI N de la base de Delictividad. Se cumple, Prórroga, Zona y Aporte se diligencian aquí y se guardan con el botón “Guardar”.
              </p>
            </div>
          </section>
        </>
      )}

      {pendientes > 0 && (
        <div className="sticky bottom-3 z-20 mx-auto flex w-fit items-center gap-3 rounded-xl border border-amber-300 bg-white px-4 py-2.5 shadow-lg">
          <span className="text-sm font-semibold text-amber-800">{pendientes} objetivo(s) con cambios sin guardar</span>
          <button onClick={() => setBorrador({})} className="flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-slate-500"><Undo2 size={13} /> Descartar</button>
          <button onClick={guardar} disabled={guardando} className="flex items-center gap-1 rounded-lg bg-[#006F68] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60">
            {guardando ? <CloudUpload size={13} className="animate-pulse" /> : <Save size={13} />} Guardar
          </button>
        </div>
      )}
    </div>
  );
}
