import { Fragment, forwardRef, useEffect, useMemo, useState } from 'react';
import { generarPiezaPopayanSeguridad } from '../../data/microgerenciaMapas';
import { leerPosicionesRotuloGuardadas } from '../mapa/FlechasBarrios';
import { normalizarNombre } from '../../utils/barriosAfectados';
import type { DatosMicrogerencia, NodoMicrogerencia } from '../../data/microgerencia';
import { predicadoDeNodo } from '../../hooks/useMicrogerencia';
import { esValorValido } from '../../data/microgerenciaDelito';
import { formatDecimal, formatNumero } from '../../utils/aggregations';
import {
  ALTO, ANCHO, C, EncabezadoLamina, FUENTE, MESES_CORTOS, MapaCobertura, PieLamina, etiquetaUnidad, nombreCorto, perteneceAUnidad, signo, subunidades,
} from './InformeEjecutivoMicrogerencia';
import type { CrimeRecord } from '../../types/crime';
import { calcularNiveles, type NivelCalor } from '../../hooks/useHeatmap';
import { COLOR_NIVEL } from '../../pages/MatrizCalor';

// ───────────────────────────────────────────────────────────────────────
// PRODUCTO N.º 2 · «MAPA DE SEGURIDAD DEL TERRITORIO».
// Reproduce la hoja «Presentacion» del libro institucional (Producto 2):
// KPI arriba, mapa de la jurisdicción en el círculo central y, a cada lado,
// los 15 delitos de impacto con su diferencia y su aporte.
// Mismo lienzo, encabezado y pie del Informe Estadístico del Servicio de
// Policía. Cifras con los registros reales del dashboard (misma regla de
// tres periodos que la tabla dinámica del libro):
//   Total {P}  = año anterior A LA FECHA de corte (AÑO ANTERIOR A LA FECHA)
//   Total {A}  = año actual a la fecha (AÑO ACTUAL A LA FECHA)
//   Diferencia = {A} − {P} · % = diferencia / {P}
//   Aporte     = casos del delito en {A} / total {A} de los 15 delitos
//   Proyección = casos por día × 365; se compara con el año {P} COMPLETO
//                (Total General Año Anterior).
// ───────────────────────────────────────────────────────────────────────

interface DelitoMapa { claves: string[]; nombre: string; icono: string }

/** Delitos del producto, en el mismo orden y lado de la hoja institucional. */
export const DELITOS_PATRIMONIO: DelitoMapa[] = [
  { claves: ['H. Personas', 'Hurto Personas', 'Hurto a Personas'], nombre: 'Hurto Personas', icono: 'hurto-personas' },
  { claves: ['H. Motos', 'Hurto Motos', 'Hurto a Motocicletas', 'H. Motocicletas'], nombre: 'Hurto Motos', icono: 'hurto-motos' },
  { claves: ['H. Residencias', 'Hurto Residencias', 'Hurto a Residencias'], nombre: 'Hurto Residencias', icono: 'hurto-residencias' },
  { claves: ['H. Automotores', 'Hurto Automotores', 'Hurto a Automotores'], nombre: 'Hurto Automotores', icono: 'hurto-automotores' },
  { claves: ['H. Comercio', 'Hurto Comercio', 'Hurto a Comercio'], nombre: 'Hurto Comercio', icono: 'hurto-comercio' },
  { claves: ['H. Semovientes', 'Hurto Semovientes', 'Abigeato'], nombre: 'Hurto Semovientes', icono: 'hurto-semovientes' },
  { claves: ['H. Pirateria', 'Hurto Pirateria', 'Pirateria Terrestre'], nombre: 'Hurto Piratería', icono: 'hurto-pirateria' },
];
export const DELITOS_VIDA: DelitoMapa[] = [
  { claves: ['V. Intrafamiliar', 'Violencia Intrafamiliar'], nombre: 'V. Intrafamiliar', icono: 'violencia-intrafamiliar' },
  { claves: ['L. Personales', 'Lesiones Personales'], nombre: 'Lesiones Personales', icono: 'lesiones-personales' },
  { claves: ['Homicidio', 'Homicidios'], nombre: 'Homicidios', icono: 'homicidios' },
  { claves: ['Delitos Sexuales'], nombre: 'Delitos Sexuales', icono: 'delitos-sexuales' },
  { claves: ['Extorsion'], nombre: 'Extorsión', icono: 'extorsion' },
  { claves: ['Terrorismo'], nombre: 'Terrorismo', icono: 'terrorismo' },
  { claves: ['Secuestro Simple'], nombre: 'Secuestro Simple', icono: 'secuestro-simple' },
  { claves: ['Secuestro Extorsivo'], nombre: 'Secuestro Extorsivo', icono: 'secuestro-extorsivo' },
];
const TODOS = [...DELITOS_PATRIMONIO, ...DELITOS_VIDA];

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '');
const INDICE = new Map<string, number>();
TODOS.forEach((d, i) => d.claves.forEach((k) => INDICE.set(norm(k), i)));
/** Índice del delito del producto (o −1 si el registro no es de los 15). */
export const indiceDelitoMapa = (delito: string | null | undefined) => (delito ? INDICE.get(norm(delito)) ?? -1 : -1);
/** Nombres reales (como vienen en la matriz) de los 15 delitos presentes en los datos. */
/** ¿El registro entra en la lámina? Con `solo`, únicamente ese delito; si no, los 15 delitos del mapa. */
export const enLamina = (delito: string, solo?: string | null) => (solo ? delito === solo : indiceDelitoMapa(delito) >= 0);

export function delitosMapaEnDatos(datos: DatosMicrogerencia): string[] {
  const vistos = new Set<string>();
  const reg = datos.registros;
  if (reg) for (const l of [reg.completo, reg.anterior, reg.actual]) for (const r of l) if (r.delito && indiceDelitoMapa(r.delito) >= 0) vistos.add(r.delito);
  return [...vistos];
}

export interface CalculoMapaSeguridad {
  porDelito: { anterior: number; actual: number; total: number }[];
  totalAnterior: number; totalActual: number; totalAnioAnterior: number;
  barrios: { nombre: string; casos: number }[];
}

export function calcularMapaSeguridad(datos: DatosMicrogerencia, nodo: NodoMicrogerencia, esGeneral: boolean): CalculoMapaSeguridad | null {
  const reg = datos.registros;
  if (!reg) return null;
  const pred = esGeneral ? () => true : predicadoDeNodo(nodo);
  const porDelito = TODOS.map(() => ({ anterior: 0, actual: 0, total: 0 }));
  const barrios = new Map<string, number>();
  for (const r of reg.completo) { const i = indiceDelitoMapa(r.delito); if (i >= 0 && pred(r)) porDelito[i].total++; }
  for (const r of reg.anterior) { const i = indiceDelitoMapa(r.delito); if (i >= 0 && pred(r)) porDelito[i].anterior++; }
  for (const r of reg.actual) {
    const i = indiceDelitoMapa(r.delito);
    if (i < 0 || !pred(r)) continue;
    porDelito[i].actual++;
    const b = r.barrioHecho;
    if (esValorValido(b)) barrios.set(b, (barrios.get(b) ?? 0) + 1);
  }
  const sum = (k: 'anterior' | 'actual' | 'total') => porDelito.reduce((s, d) => s + d[k], 0);
  return {
    porDelito, totalAnterior: sum('anterior'), totalActual: sum('actual'), totalAnioAnterior: sum('total'),
    barrios: [...barrios].map(([nombre, casos]) => ({ nombre, casos })).sort((a, b) => b.casos - a.casos || a.nombre.localeCompare(b.nombre, 'es')).slice(0, 6),
  };
}

/**
 * Análisis descriptivo general (automático, con las mismas cifras de la lámina).
 * Solo describe lo que muestran los datos; no infiere causas.
 */
export function analisisDescriptivoMapa(c: CalculoMapaSeguridad, o: { P: number; A: number; periodoA: string; periodoP: string; casosDia: number; proyeccion: number; sinProyeccion: boolean }): string[] {
  const n = formatNumero;
  const dif = c.totalActual - c.totalAnterior;
  const pct = c.totalAnterior > 0 ? (dif / c.totalAnterior) * 100 : null;
  const pctTxt = pct === null ? '' : ` (${pct > 0 ? '+' : ''}${formatDecimal(pct, 1)} %)`;
  const items = TODOS.map((d, i) => ({ nombre: d.nombre, ...c.porDelito[i], dif: c.porDelito[i].actual - c.porDelito[i].anterior }));
  const lineas: string[] = [];
  lineas.push(dif === 0
    ? `En ${o.periodoA} se registran ${n(c.totalActual)} casos en los 15 delitos de impacto, la misma cifra de ${o.periodoP}.`
    : `En ${o.periodoA} se registran ${n(c.totalActual)} casos en los 15 delitos de impacto: ${dif > 0 ? 'aumento' : 'reducción'} de ${n(Math.abs(dif))}${pctTxt} frente a ${o.periodoP} (${n(c.totalAnterior)}).`);
  const top = [...items].filter((x) => x.actual > 0).sort((a, b) => b.actual - a.actual).slice(0, 3);
  if (top.length && c.totalActual > 0) {
    const ap = (x: { actual: number }) => `${formatDecimal((x.actual / c.totalActual) * 100, 1)} %`;
    lineas.push(`${top[0].nombre} concentra el ${ap(top[0])} de los casos${top.length > 1 ? `, seguido de ${top.slice(1).map((x) => `${x.nombre} (${ap(x)})`).join(' y ')}` : ''}.`);
  }
  const suben = items.filter((x) => x.dif > 0).sort((a, b) => b.dif - a.dif).slice(0, 3);
  const bajan = items.filter((x) => x.dif < 0).sort((a, b) => a.dif - b.dif).slice(0, 3);
  if (suben.length) lineas.push(`Mayores incrementos: ${suben.map((x) => `${x.nombre} (+${n(x.dif)})`).join(', ')}.${bajan.length ? ` Reducciones: ${bajan.map((x) => `${x.nombre} (${n(x.dif)})`).join(', ')}.` : ''}`);
  else if (bajan.length) lineas.push(`Ningún delito aumenta. Reducciones: ${bajan.map((x) => `${x.nombre} (${n(x.dif)})`).join(', ')}.`);
  if (!o.sinProyeccion && o.casosDia > 0) {
    const dp = o.proyeccion - c.totalAnioAnterior;
    lineas.push(`Con ${formatDecimal(o.casosDia, 1)} casos por día, ${o.A} cerraría con cerca de ${n(o.proyeccion)} casos, ${dp === 0 ? 'igual que' : `${n(Math.abs(dp))} ${dp > 0 ? 'más' : 'menos'} que`} ${o.P} completo (${n(c.totalAnioAnterior)}).`);
  }
  return lineas;
}

// ── MEPOY General: mapa institucional de la hoja (Producto 2) ────────
// Base: la imagen de la hoja institucional (Popayán con la Sur en verde
// azulado y la Norte en gris, Puracé, Coconuco, Timbío y Sotará, nombres,
// «MEPOY» y rosa de los vientos), limpia de calor y flechas. Encima, con los
// datos vivos: el mapa de calor de los 15 delitos en Popayán y las flechas
// de los barrios con mayor concentración. Coordenadas de la base: 690 × 690.
const BASE = 690;
/** Dónde están en la base los barrios de referencia (para ubicar lat/lon). */
const ANCLAS: { barrio: string; x: number; y: number }[] = [
  { barrio: 'CENTRO', x: 249, y: 329 }, { barrio: 'LA ESMERALDA', x: 210, y: 325 }, { barrio: 'ALFONSO LOPEZ', x: 241, y: 368 },
  { barrio: 'CIUDAD JARDIN', x: 303, y: 264 }, { barrio: 'SANTA CLARA', x: 275, y: 282 }, { barrio: 'BOLIVAR', x: 272, y: 302 },
];
const COS_LAT = Math.cos((2.44 * Math.PI) / 180);
const normB = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z ]+/g, ' ').replace(/\s+/g, ' ').trim();
const mediana = (v: number[]) => { const o = [...v].sort((a, b) => a - b); const m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };

type Rec = { barrioHecho?: string | null; lat: number | null; lon: number | null; delito?: string | null };
/** Proyección lat/lon → base, ajustada con los barrios de referencia presentes en los datos. */
function proyeccion(recs: Rec[]): (lat: number, lon: number) => { x: number; y: number } {
  const grupos = new Map<string, { la: number[]; lo: number[] }>();
  for (const r of recs) {
    if (typeof r.lat !== 'number' || typeof r.lon !== 'number' || !r.barrioHecho) continue;
    const k = normB(r.barrioHecho);
    const a = ANCLAS.find((x) => k === x.barrio || k.startsWith(`${x.barrio} `));
    if (!a) continue;
    const g = grupos.get(a.barrio) ?? { la: [], lo: [] };
    g.la.push(r.lat); g.lo.push(r.lon); grupos.set(a.barrio, g);
  }
  const pares = ANCLAS.filter((a) => (grupos.get(a.barrio)?.la.length ?? 0) >= 3).map((a) => {
    const g = grupos.get(a.barrio)!;
    return { X: mediana(g.lo) * COS_LAT, Y: mediana(g.la), x: a.x, y: a.y };
  });
  // Mínimos cuadrados: x = s·X + tx ; y = −s·Y + ty
  if (pares.length >= 2) {
    const n = pares.length;
    const mX = pares.reduce((t, p) => t + p.X, 0) / n, mY = pares.reduce((t, p) => t + p.Y, 0) / n;
    const mx = pares.reduce((t, p) => t + p.x, 0) / n, my = pares.reduce((t, p) => t + p.y, 0) / n;
    let num = 0, den = 0;
    for (const p of pares) { num += (p.X - mX) * (p.x - mx) - (p.Y - mY) * (p.y - my); den += (p.X - mX) ** 2 + (p.Y - mY) ** 2; }
    const s = den > 0 ? num / den : 0;
    if (s > 1500 && s < 12000) return (lat, lon) => ({ x: mx + s * (lon * COS_LAT - mX), y: my - s * (lat - mY) });
  }
  // Respaldo: el Centro de Popayán (Parque Caldas) en su lugar de la hoja.
  const s = 3650, X0 = -76.6063 * COS_LAT, Y0 = 2.4419;
  return (lat, lon) => ({ x: 249 + s * (lon * COS_LAT - X0), y: 329 - s * (lat - Y0) });
}

// Puntos de calor «como la hoja»: una mancha por barrio (halo verde, anillo
// amarillo y, en los de más casos, núcleo rojo), NO un mapa de densidad.
// Los barrios de la hoja van en su mismo lugar; los demás se ubican con la
// proyección y se acotan al casco urbano.
const NUCLEO = { x0: 196, x1: 318, y0: 252, y1: 386 };
/** Rótulos en los mismos sitios de la hoja: izquierda, arriba y derecha del casco urbano. */
const RANURAS: { x: number; y: number; anclaje: 'start' | 'middle' | 'end'; ang: number }[] = [
  { x: 168, y: 300, anclaje: 'end', ang: 180 },      // La Esmeralda
  { x: 262, y: 168, anclaje: 'middle', ang: -70 },   // Ciudad Jardín
  { x: 182, y: 206, anclaje: 'middle', ang: -130 },  // Santa Clara…
  { x: 338, y: 335, anclaje: 'start', ang: 20 },     // Bolívar
  { x: 314, y: 358, anclaje: 'start', ang: 45 },     // Centro
  { x: 300, y: 408, anclaje: 'start', ang: 75 },     // Alfonso López
  { x: 170, y: 262, anclaje: 'end', ang: -160 },
  { x: 330, y: 300, anclaje: 'start', ang: -10 },
];


interface Mancha { nombre: string; x: number; y: number; casos: number; rango: number }
interface Rotulo { nombre: string; px: number; py: number; lx: number; ly: number; anclaje: 'start' | 'middle' | 'end' }

/** Dónde está Popayán en la base institucional (px de 690): ahí va la pieza vectorial. */
const CAJA_POPAYAN = { x: 62, y: 42, w: 458, h: 400 };

export function MapaSeguridadGeneral({ datos, delitos, solo }: { datos: DatosMicrogerencia; delitos: string[]; solo?: string | null }) {
  // Top 5 de Popayán: el MISMO ranking del recuadro «Top 5 barrios por municipio».
  const top5 = useMemo(() => rankingBarrios(datos, esPopayan, 5, solo), [datos, solo]);
  const [pieza, setPieza] = useState<{ img?: string; listo: boolean }>({ listo: false });
  // Rótulos donde el usuario los dejó en «Mapa / Georreferenciación» (si los movió).
  const guardadas = leerPosicionesRotuloGuardadas();
  const posDe = (nombre: string) => guardadas[normalizarNombre(nombre)] ?? guardadas[normalizarNombre(nombreCorto(nombre))];
  const clave = `${datos.actualInicio}|${datos.actualFin}|${delitos.join(',')}|${top5.map((b) => `${b.nombre}:${b.casos}:${JSON.stringify(posDe(b.nombre) ?? '')}`).join(',')}`;
  useEffect(() => {
    let vivo = true;
    setPieza({ listo: false });
    const flechas = top5.filter((b) => b.lat != null && b.lon != null).map((b, i) => {
      const p = posDe(b.nombre);
      return { rango: i + 1, barrio: nombreCorto(b.nombre), casos: b.casos, lat: b.lat as number, lon: b.lon as number, ...(p ? { rotuloLat: p.lat, rotuloLon: p.lon } : {}) };
    });
    generarPiezaPopayanSeguridad(delitos.length ? delitos : null, datos.actualInicio, datos.actualFin, flechas, CAJA_POPAYAN.w / CAJA_POPAYAN.h)
      .then((img) => { if (vivo) setPieza({ img, listo: true }); })
      .catch(() => { if (vivo) setPieza({ listo: true }); });
    return () => { vivo = false; };
  }, [clave]); // eslint-disable-line react-hooks/exhaustive-deps

  const { manchas, rotulos } = useMemo(() => {
    const reg = datos.registros;
    const todos = (reg?.completo ?? []).concat(reg?.anterior ?? [], reg?.actual ?? []) as unknown as Rec[];
    const proy = proyeccion(todos);
    const top = rankingBarrios(datos, esPopayan, 12, solo).filter((b) => b.lat != null && b.lon != null);
    const manchas: Mancha[] = top.map((f, i) => {
      const nombre = nombreCorto(f.nombre);
      const k = normB(f.nombre);
      const ancla = ANCLAS.find((x) => k === x.barrio || k.startsWith(`${x.barrio} `));
      const p = ancla ?? proy(f.lat as number, f.lon as number);
      return { nombre, casos: f.casos, rango: i + 1, x: Math.min(NUCLEO.x1, Math.max(NUCLEO.x0, p.x)), y: Math.min(NUCLEO.y1, Math.max(NUCLEO.y0, p.y)) };
    });
    // Los 5 primeros (los del recuadro) llevan flecha y nombre.
    const cx = 252, cy = 322;
    const libres = [...RANURAS];
    const nombresTop = new Set(top5.map((b) => normB(b.nombre)));
    const rotulos: Rotulo[] = manchas.filter((m, i) => nombresTop.has(normB(top[i].nombre))).slice(0, 5).map((m) => {
      const ang = (Math.atan2(m.y - cy, m.x - cx) * 180) / Math.PI;
      let mejor = 0, dmin = 999;
      libres.forEach((r, i) => { const d = Math.abs(((ang - r.ang + 540) % 360) - 180); if (d < dmin) { dmin = d; mejor = i; } });
      const r = libres.splice(mejor, 1)[0];
      return { nombre: m.nombre, px: m.x, py: m.y, lx: r.x, ly: r.y, anclaje: r.anclaje };
    });
    return { manchas, rotulos };
  }, [datos, top5]);

  // Con las capas cargadas: municipios de la base + Popayán vectorial (nítido).
  if (pieza.img) {
    const pc = (v: number) => `${(v / BASE) * 100}%`;
    return (
      <div className="absolute inset-0" data-mapa-seguridad-general data-popayan-vectorial>
        <img src="/assets/mapa-seguridad/mepoy-municipios.png" alt="Mapa MEPOY" className="absolute inset-0 h-full w-full" draggable={false} />
        <img src={pieza.img} alt="Popayán" className="absolute object-contain" style={{ left: pc(CAJA_POPAYAN.x), top: pc(CAJA_POPAYAN.y), width: pc(CAJA_POPAYAN.w), height: pc(CAJA_POPAYAN.h) }} draggable={false} />
      </div>
    );
  }

  const maxCasos = Math.max(1, ...manchas.map((m) => m.casos));
  return (
    <div className="absolute inset-0" data-mapa-seguridad-general>
      <img src="/assets/mapa-seguridad/mepoy-base.png" alt="Mapa MEPOY" className="absolute inset-0 h-full w-full" draggable={false} />
      <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${BASE} ${BASE}`} aria-hidden>
        <defs>
          <radialGradient id="ms-verde"><stop offset="0" stopColor="#9bd13c" stopOpacity="0.95" /><stop offset="0.75" stopColor="#8cc63f" stopOpacity="0.85" /><stop offset="1" stopColor="#8cc63f" stopOpacity="0" /></radialGradient>
          <radialGradient id="ms-amarillo"><stop offset="0" stopColor="#ffff3a" /><stop offset="0.8" stopColor="#f5f03a" stopOpacity="0.95" /><stop offset="1" stopColor="#f5f03a" stopOpacity="0" /></radialGradient>
          <radialGradient id="ms-rojo"><stop offset="0" stopColor="#e3262f" /><stop offset="0.6" stopColor="#f26522" /><stop offset="1" stopColor="#f26522" stopOpacity="0" /></radialGradient>
          <marker id="punta-ms" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10Z" fill="#0f5f57" /></marker>
        </defs>
        {/* manchas (de menor a mayor para que las grandes queden encima) */}
        {[...manchas].reverse().map((m) => {
          const t = Math.sqrt(m.casos / maxCasos);
          const rv = 6 + 12 * t; // halo verde
          return (
            <g key={m.nombre} data-mancha={m.nombre}>
              <ellipse cx={m.x} cy={m.y} rx={rv} ry={rv * 1.25} fill="url(#ms-verde)" />
              {m.rango <= 6 && <ellipse cx={m.x} cy={m.y} rx={rv * 0.6} ry={rv * 0.75} fill="url(#ms-amarillo)" />}
              {m.rango <= 3 && <ellipse cx={m.x} cy={m.y} rx={rv * 0.32} ry={rv * 0.42} fill="url(#ms-rojo)" />}
            </g>
          );
        })}
        {rotulos.map((r) => {
          const ex = r.lx + (r.anclaje === 'end' ? 6 : r.anclaje === 'start' ? -6 : 0);
          const ey = r.ly + (r.anclaje === 'middle' ? 10 : -4);
          return (
            <g key={`r-${r.nombre}`}>
              <line x1={r.px} y1={r.py} x2={ex} y2={ey} stroke="#0f5f57" strokeWidth={2.2} markerEnd="url(#punta-ms)" />
              <text x={r.lx} y={r.ly} textAnchor={r.anclaje} fontSize={17} fontWeight={800} fill="#1f7a6e" style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 4 }}>{r.nombre}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ── Comportamiento por estación / CAI y matriz día × hora ─────────────
export interface FilaUnidadMapa { nombre: string; detalle?: string; completo: number; anterior: number; actual: number }
export interface TotalUnidadMapa { completo: number; anterior: number; actual: number }

/** Casos de los 15 delitos de una unidad en {P} y {A} a la fecha (misma regla de la lámina). */
function contarUnidad(reg: NonNullable<DatosMicrogerencia['registros']>, n: NodoMicrogerencia, solo?: string | null): TotalUnidadMapa {
  const pred = predicadoDeNodo(n);
  let completo = 0, anterior = 0, actual = 0;
  for (const r of reg.completo) if (enLamina(r.delito, solo) && pred(r)) completo++;
  for (const r of reg.anterior) if (enLamina(r.delito, solo) && pred(r)) anterior++;
  for (const r of reg.actual) if (enLamina(r.delito, solo) && pred(r)) actual++;
  return { completo, anterior, actual };
}
const sumar = (fs: TotalUnidadMapa[]): TotalUnidadMapa => ({ completo: fs.reduce((t, f) => t + f.completo, 0), anterior: fs.reduce((t, f) => t + f.anterior, 0), actual: fs.reduce((t, f) => t + f.actual, 0) });

/**
 * Tablas de comportamiento delictivo de la lámina:
 *  · General  → por estación y, debajo, por CAI (todos los CAI de la MEPOY).
 *  · Estación → sus CAI (o sus zonas de atención si no tiene CAI).
 *  · CAI      → sus zonas de atención.
 */
export function tablasUnidadesMapa(datos: DatosMicrogerencia, nodo: NodoMicrogerencia, esGeneral: boolean, solo?: string | null): { titulo: string; filas: FilaUnidadMapa[]; totalEtiqueta: string; total?: TotalUnidadMapa }[] {
  const reg = datos.registros;
  if (!reg) return [];
  const fila = (n: NodoMicrogerencia, detalle?: string): FilaUnidadMapa => ({ nombre: nombreCorto(n.nombre), detalle, ...contarUnidad(reg, n, solo) });
  if (esGeneral) {
    const estaciones = subunidades(nodo, true).filas.filter((e) => e.tipo === 'estacion' || e.estacion);
    const cais = estaciones.flatMap((e) => e.hijos.filter((h) => h.tipo === 'cai' && perteneceAUnidad(h, e)).map((h) => fila(h, nombreCorto(e.nombre))));
    const filasEst = estaciones.map((e) => fila(e));
    // TOTAL MEPOY = consolidado de las estaciones.
    const tablas: { titulo: string; filas: FilaUnidadMapa[]; totalEtiqueta: string; total?: TotalUnidadMapa }[] = [
      { titulo: 'COMPORTAMIENTO DELICTIVO POR ESTACIÓN', filas: filasEst, totalEtiqueta: 'Total MEPOY', total: sumar(filasEst) },
    ];
    if (cais.length) tablas.push({ titulo: 'COMPORTAMIENTO DELICTIVO POR CAI', filas: cais, totalEtiqueta: 'Total CAI', total: sumar(cais) });
    return tablas;
  }
  const sub = subunidades(nodo, false);
  if (!sub.filas.length) return [];
  const porCai = sub.filas.some((h) => h.tipo === 'cai');
  const filas = (porCai ? sub.filas.filter((h) => h.tipo === 'cai') : sub.filas).map((h) => fila(h));
  return [{ titulo: porCai ? 'COMPORTAMIENTO DELICTIVO POR CAI' : 'COMPORTAMIENTO DELICTIVO POR ZONA DE ATENCIÓN', filas, totalEtiqueta: `Total ${nombreCorto(nodo.nombre)}`, total: contarUnidad(reg, nodo, solo) }];
}

/**
 * Ranking de barrios (15 delitos, {A} a la fecha) — ÚNICA fuente para el mapa y
 * los recuadros «Top barrios», así siempre muestran lo mismo. Agrupa el nombre
 * sin tildes ni mayúsculas y ubica cada barrio en la mediana de sus coordenadas.
 */
export function rankingBarrios(datos: DatosMicrogerencia, pred: (r: CrimeRecord) => boolean, n: number, solo?: string | null): { nombre: string; casos: number; lat: number | null; lon: number | null }[] {
  const reg = datos.registros;
  if (!reg) return [];
  const g = new Map<string, { nombre: string; casos: number; la: number[]; lo: number[] }>();
  for (const r of reg.actual as CrimeRecord[]) {
    if (!enLamina(r.delito, solo) || !pred(r) || !esValorValido(r.barrioHecho)) continue;
    const nombre = String(r.barrioHecho).trim();
    const k = normB(nombre);
    if (!k) continue;
    const x = g.get(k) ?? { nombre, casos: 0, la: [], lo: [] };
    x.casos++;
    if (typeof r.lat === 'number' && typeof r.lon === 'number' && isFinite(r.lat) && isFinite(r.lon)) { x.la.push(r.lat); x.lo.push(r.lon); }
    g.set(k, x);
  }
  return [...g.values()]
    .sort((a, b) => b.casos - a.casos || a.nombre.localeCompare(b.nombre, 'es'))
    .slice(0, n)
    .map((x) => ({ nombre: x.nombre, casos: x.casos, lat: x.la.length ? mediana(x.la) : null, lon: x.lo.length ? mediana(x.lo) : null }));
}
const ESTACIONES_POPAYAN = ['E-Norte', 'E-Sur'];
const esPopayan = (r: CrimeRecord) => ESTACIONES_POPAYAN.includes(r.estacion);

/** Top 10 de zonas de atención (15 delitos, {A} a la fecha) de una unidad. */
export function topZonasMapa(datos: DatosMicrogerencia, nodo: NodoMicrogerencia, solo?: string | null): { nombre: string; casos: number }[] {
  const reg = datos.registros;
  if (!reg) return [];
  const pred = predicadoDeNodo(nodo);
  const m = new Map<string, number>();
  for (const r of reg.actual as CrimeRecord[]) {
    if (!enLamina(r.delito, solo) || !pred(r) || !esValorValido(r.cuadrante)) continue;
    const z = String(r.cuadrante).trim();
    if (/NO REPORTAD|PENDIENTE/i.test(z)) continue;
    m.set(z, (m.get(z) ?? 0) + 1);
  }
  return [...m].map(([nombre, casos]) => ({ nombre, casos })).sort((a, b) => b.casos - a.casos || a.nombre.localeCompare(b.nombre, 'es')).slice(0, 10);
}

/** Municipios de la MEPOY por estación (Coconuco atiende también Puracé). */
const MUNICIPIOS: { nombre: string; estaciones: string[]; color: string; icono: string }[] = [
  { nombre: 'POPAYÁN', estaciones: ['E-Norte', 'E-Sur'], color: '#0f7a3c', icono: '★' },
  { nombre: 'TIMBÍO', estaciones: ['E-Timbio'], color: '#087BEE', icono: '◆' },
  { nombre: 'SOTARÁ', estaciones: ['E-Sotara'], color: '#e8890c', icono: '▲' },
  { nombre: 'COCONUCO – PURACÉ', estaciones: ['E-Coconuco'], color: '#7c3aa8', icono: '●' },
];
/**
 * Top 5 de barrios (15 delitos, {A} a la fecha): por municipio en el general;
 * en una estación / CAI, los de esa unidad.
 */
export function topBarriosMapa(datos: DatosMicrogerencia, nodo: NodoMicrogerencia, esGeneral: boolean): { nombre: string; color: string; icono: string; barrios: { nombre: string; casos: number }[] }[] {
  if (!datos.registros) return [];
  if (esGeneral) return MUNICIPIOS.map((mu) => ({ nombre: mu.nombre, color: mu.color, icono: mu.icono, barrios: rankingBarrios(datos, (r) => mu.estaciones.includes(r.estacion), 5) }));
  return [{ nombre: nombreCorto(nodo.nombre).toUpperCase(), color: '#0f7a3c', icono: '★', barrios: rankingBarrios(datos, predicadoDeNodo(nodo), 10) }];
}

const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
/** Matriz 7 × 24 (lunes→domingo × 00→23) de los 15 delitos en {A} a la fecha. */
export function matrizDiaHora(datos: DatosMicrogerencia, nodo: NodoMicrogerencia, esGeneral: boolean, solo?: string | null): { celdas: number[][]; sinHora: number } {
  const celdas = DIAS_SEMANA.map(() => Array<number>(24).fill(0));
  let sinHora = 0;
  const reg = datos.registros;
  if (!reg) return { celdas, sinHora };
  const pred = esGeneral ? () => true : predicadoDeNodo(nodo);
  for (const r of reg.actual as CrimeRecord[]) {
    if (!enLamina(r.delito, solo) || !pred(r)) continue;
    const d = r.diaSemanaIndex ?? (r.fecha ? (r.fecha.getDay() + 6) % 7 : null);
    const h = r.hora;
    if (d == null || h == null || h < 0 || h > 23) { sinHora++; continue; }
    celdas[d][h]++;
  }
  return { celdas, sinHora };
}

// ── Geometría (lienzo 1672 × 941) ─────────────────────────────────────
const CX = 557;
const CY = 414;
const R_ANILLO = 200; // anillo gris exterior
const R_MAPA = 183; // círculo del mapa
const ALTO_TARJETA = 54;
const ANCHO_IZQ = 328;
const ANCHO_DER = 314;
const X_IZQ = 10;
const X_DER = 772;
const Y_IZQ = (i: number) => 198 + i * 61;
const Y_DER = (i: number) => 198 + i * 54;
const X_TABLAS = 1096;
const ANCHO_TABLAS = ANCHO - X_TABLAS - 10;
const Y_ABAJO = 648;
const Y_TABLAS = 108;
const ROJO = '#ff1f1f';
const GRIS_BAJA = '#a5abb1';
const TEAL = '#1f7a7a';
const MARINO = '#1f3864';
const VERDE = '#2e8b57';

const ruta = (n: string) => `/assets/mapa-seguridad/${n}.png`;

/** Nombre de la tarjeta en mayúsculas y en dos renglones, como la hoja institucional. */
const NOMBRE_TARJETA: Record<string, string[]> = {
  'Hurto Personas': ['HURTO A', 'PERSONAS'], 'Hurto Motos': ['HURTO', 'A MOTOS'], 'Hurto Residencias': ['HURTO', 'A RESIDENCIAS'],
  'Hurto Automotores': ['HURTO', 'A AUTOMOTORES'], 'Hurto Comercio': ['HURTO', 'A COMERCIO'], 'Hurto Semovientes': ['HURTO', 'A SEMOVIENTES'],
  'Hurto Piratería': ['HURTO', 'A PIRATERÍA'], 'V. Intrafamiliar': ['VIOLENCIA', 'INTRAFAMILIAR'], 'Lesiones Personales': ['LESIONES', 'PERSONALES'],
  Homicidios: ['HOMICIDIOS'], 'Delitos Sexuales': ['DELITOS', 'SEXUALES'], 'Extorsión': ['EXTORSIÓN'], Terrorismo: ['TERRORISMO'],
  'Secuestro Simple': ['SECUESTRO', 'SIMPLE'], 'Secuestro Extorsivo': ['SECUESTRO', 'EXTORSIVO'],
};
const VERDE_BAJA = '#2e9a3e';

function Tarjeta({ d, x, y, ancho, lado, dif, aporte, anterior, actual, P, A }: { d: DelitoMapa; x: number; y: number; ancho: number; lado: 'izq' | 'der'; dif: number; aporte: number; anterior: number; actual: number; P: number; A: number }) {
  // Círculos como estaban: verde a la izquierda (patrimonio) y gris a la derecha (vida).
  const fondoIcono = lado === 'izq' ? 'radial-gradient(circle at 35% 30%, #8fca4e, #5a9a2c 60%, #3f7a1c)' : 'radial-gradient(circle at 35% 30%, #a3aec0, #6f7d95 60%, #4f5c73)';
  const ic = ALTO_TARJETA + 2;
  const renglones = NOMBRE_TARJETA[d.nombre] ?? [d.nombre.toUpperCase()];
  const largo = Math.max(...renglones.map((r) => r.length));
  const fsNombre = (largo > 12 ? 13 : largo > 9 ? 14.5 : 16) - (ancho < 320 ? 1.5 : 0);
  const Valor = ({ anio, n }: { anio: number; n: number }) => (
    <div className="flex w-[50px] flex-col items-center gap-[3px]">
      <span className="rounded-[6px] px-[7px] py-[1px] text-[10px] font-extrabold leading-[1.15] text-white" style={{ background: 'linear-gradient(180deg,#1f4a8f,#0b2556)', boxShadow: '0 1px 2px rgba(0,0,0,.35)' }}>{anio}</span>
      <span className="text-[18px] font-extrabold leading-none tabular-nums" style={{ color: '#111827' }}>{formatNumero(n)}</span>
    </div>
  );
  return (
    <div className="absolute" style={{ left: x, top: y, width: ancho, height: ALTO_TARJETA }} data-tarjeta-delito={d.nombre}>
      <div className="absolute inset-y-0 right-0 rounded-[14px] bg-white" style={{ left: 28, border: `2.5px solid ${MARINO}`, boxShadow: '0 2px 6px rgba(15,30,60,0.18)' }} />
      <span className="absolute flex items-center justify-center rounded-full" style={{ left: 0, top: (ALTO_TARJETA - ic) / 2, width: ic, height: ic, background: fondoIcono, border: '2.5px solid #1b1b1b', boxShadow: '0 2px 5px rgba(0,0,0,0.3)' }}>
        <img src={ruta(d.icono)} alt="" className="max-h-[36px] max-w-[40px] object-contain" draggable={false} />
      </span>
      <div className="absolute inset-y-0 flex items-center" style={{ left: ic + 4, right: 8 }}>
        <div className="min-w-0 flex-1 text-center font-extrabold leading-[1.08]" style={{ fontSize: fsNombre, color: '#0b2556', letterSpacing: '-0.2px' }}>
          {renglones.map((r) => <p key={r} className="whitespace-nowrap">{r}</p>)}
        </div>
        <span className="mx-1 h-[38px] w-[1.5px] shrink-0 bg-[#102D54]/70" />
        <div className="flex shrink-0 items-center" data-valor-anterior>
          <Valor anio={P} n={anterior} />
        </div>
        <div className="flex shrink-0 items-center" data-valor-actual>
          <Valor anio={A} n={actual} />
        </div>
        <span className="mx-1 h-[38px] w-[1.5px] shrink-0 bg-[#102D54]/70" />
        <div className="w-[52px] shrink-0 text-center leading-none">
          <p className="font-extrabold" style={{ fontSize: 18, color: dif > 0 ? ROJO : VERDE_BAJA }}>{dif > 0 ? `+${formatNumero(dif)}` : formatNumero(dif)}</p>
          <p className="mt-[2px] text-[10.5px] font-bold" style={{ color: VERDE_BAJA }}>Aporte</p>
          <p className="mt-[1px] text-[11.5px] font-extrabold" style={{ color: VERDE_BAJA }}>{formatDecimal(aporte, 1)} %</p>
        </div>
      </div>
    </div>
  );
}

/** Punto del anillo a la altura y del centro de una tarjeta (o null si queda por fuera). */
function puntoAnillo(y: number, lado: 'izq' | 'der') {
  const dy = y - CY;
  if (Math.abs(dy) >= R_ANILLO - 4) return null;
  const dx = Math.sqrt(R_ANILLO * R_ANILLO - dy * dy);
  return { x: lado === 'izq' ? CX - dx : CX + dx, y };
}

/** Ícono de edificio (estación / CAI) para las tablas. */
export function IconoEdificio({ size = 15, color = MARINO }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" aria-hidden>
      <path d="M3 9 12 4l9 5" /><path d="M5 10v9M9.5 10v9M14.5 10v9M19 10v9" /><path d="M3 20h18" />
    </svg>
  );
}

const textoPct = (a: number, b: number) => { if (a <= 0) return 'Sin base'; const v = ((b - a) / a) * 100; return `${v > 0 ? '+' : v < 0 ? '−' : ''}${formatDecimal(Math.abs(v), 1)} %`; };

/** Cuadro «Comportamiento delictivo por …» con el estilo de la hoja institucional. */
export function TablaUnidades({ titulo, filas, totalEtiqueta, total, P, A, top, alto, left = X_TABLAS, ancho = ANCHO_TABLAS, compacto = false }: { titulo: string; filas: FilaUnidadMapa[]; totalEtiqueta: string; total: TotalUnidadMapa; P: number; A: number; top: number; alto: number; left?: number; ancho?: number; compacto?: boolean }) {
  const encab = 32, cab = 26, pie = 28;
  const altoFila = Math.max(14, Math.min(40, (alto - encab - cab - pie - 12) / Math.max(1, filas.length)));
  const fs = altoFila >= 30 ? 16 : altoFila >= 23 ? 14.5 : altoFila >= 18 ? 13 : 11.5;
  const dTot = total.actual - total.anterior;
  const cols = compacto ? 'grid-cols-[1fr_50px_46px_46px_44px_60px]' : 'grid-cols-[1fr_72px_66px_66px_70px_72px]';
  return (
    <div className="absolute overflow-hidden rounded-[16px] bg-white" style={{ left, top, width: ancho, height: alto, border: `2px solid ${MARINO}`, boxShadow: '0 2px 8px rgba(15,30,60,0.15)' }} data-tabla-unidades={titulo}>
      <div className="flex items-center gap-2 px-3 text-white" style={{ height: encab, background: 'linear-gradient(90deg, #081A36, #102D54)' }}>
        <span className="grid h-[22px] w-[26px] place-items-center rounded-md bg-white"><IconoEdificio size={17} /></span>
        <p className={`whitespace-nowrap font-extrabold tracking-wide ${compacto ? 'text-[14px]' : 'text-[16px]'}`}>{titulo}</p>
      </div>
      <div className="px-2 pt-1">
        <div className={`grid ${cols} gap-[3px] text-center text-white`} style={{ height: cab }}>
          {[titulo.includes('ESTACI') ? 'Estación' : titulo.includes('CAI') ? 'CAI' : 'Zona', `Total ${P}`, `${P}`, `${A}`, compacto ? 'Dif.' : 'Variación Absoluta', compacto ? '%' : 'Variación %'].map((h, i) => (
            <div key={h} className={`flex items-center ${i === 0 ? 'justify-start gap-1.5 pl-2' : 'justify-center text-center'} rounded-t-[6px] text-[11.5px] font-bold leading-[1.05]`} style={{ background: '#081A36' }}>{i === 0 && <IconoEdificio size={13} color="#fff" />}{h}</div>
          ))}
        </div>
        {filas.map((f, i) => {
          const d = f.actual - f.anterior;
          return (
            <div key={`${f.nombre}-${i}`} className={`grid ${cols} items-center gap-[3px] border-b border-[#d7dfeb]`} style={{ height: altoFila, background: i % 2 ? '#f5f8fc' : '#fff' }} data-fila-unidad={f.nombre}>
              <p className="flex min-w-0 items-center gap-1.5 pl-1.5 font-bold" style={{ fontSize: fs, color: MARINO }}>
                <IconoEdificio size={fs} /><span className="truncate">{f.nombre}</span>{f.detalle && !compacto && <span className="shrink-0 font-semibold text-slate-400" style={{ fontSize: fs - 3.5 }}>{f.detalle}</span>}
              </p>
              <p className="text-center font-semibold tabular-nums text-slate-500" style={{ fontSize: fs }}>{formatNumero(f.completo)}</p>
              <p className="text-center font-semibold tabular-nums text-slate-700" style={{ fontSize: fs }}>{formatNumero(f.anterior)}</p>
              <p className="text-center font-extrabold tabular-nums" style={{ fontSize: fs, color: d > 0 ? ROJO : d < 0 ? VERDE : MARINO }}>{formatNumero(f.actual)}</p>
              <p className="text-center font-extrabold tabular-nums" style={{ fontSize: fs, color: d > 0 ? ROJO : d < 0 ? VERDE : '#6b7280' }}>{d > 0 ? '+' : ''}{formatNumero(d)}</p>
              <p className="text-center font-extrabold tabular-nums" style={{ fontSize: fs, color: d > 0 ? ROJO : d < 0 ? VERDE : '#6b7280' }}>{textoPct(f.anterior, f.actual)}</p>
            </div>
          );
        })}
        <div className={`mt-1 grid ${cols} items-center gap-[3px] overflow-hidden rounded-[8px] text-white`} style={{ height: pie, background: 'linear-gradient(90deg, #081A36, #102D54)' }}>
          <p className={`truncate pl-3 font-extrabold ${compacto ? 'text-[13px]' : 'text-[15px]'}`}>{compacto ? 'TOTAL' : totalEtiqueta}</p>
          <p className="grid h-full place-items-center bg-[#2f6b4f] text-[15px] font-extrabold tabular-nums">{formatNumero(total.completo)}</p>
          <p className="grid h-full place-items-center bg-[#2f6b4f] text-[15px] font-extrabold tabular-nums">{formatNumero(total.anterior)}</p>
          <p className="grid h-full place-items-center text-[15px] font-extrabold tabular-nums" style={{ background: dTot > 0 ? '#b91c1c' : dTot < 0 ? '#2f6b4f' : '#5f656b' }}>{formatNumero(total.actual)}</p>
          <p className="grid h-full place-items-center bg-[#0e4f45] text-[15px] font-extrabold tabular-nums" style={{ color: dTot > 0 ? '#ff5a5a' : '#7CFC9A' }}>{dTot > 0 ? '+' : ''}{formatNumero(dTot)}</p>
          <p className="grid h-full place-items-center bg-[#0e4f45] text-[15px] font-extrabold tabular-nums" style={{ color: dTot > 0 ? '#ff5a5a' : '#7CFC9A' }}>{textoPct(total.anterior, total.actual)}</p>
        </div>
      </div>
    </div>
  );
}

/** Color de la celda de la matriz: verde (bajo) → amarillo → rojo (alto). */
function colorCelda(v: number, max: number): string {
  if (v <= 0 || max <= 0) return '#ffffff';
  const t = v / max;
  if (t < 0.5) { const k = t / 0.5; return `rgb(${Math.round(198 + (255 - 198) * k)},${Math.round(239 + (235 - 239) * k)},${Math.round(206 + (156 - 206) * k)})`; }
  const k = (t - 0.5) / 0.5;
  return `rgb(${Math.round(255 - (255 - 239) * k)},${Math.round(235 - (235 - 83) * k)},${Math.round(156 - (156 - 80) * k)})`;
}

export function MatrizCalor({ celdas, A, caja }: { celdas: number[][]; A: number; caja?: { left: number; top: number; width: number; height: number } }) {
  const totDia = celdas.map((f) => f.reduce((t, v) => t + v, 0));
  const totHora = Array.from({ length: 24 }, (_, h) => celdas.reduce((t, f) => t + f[h], 0));
  const total = totDia.reduce((t, v) => t + v, 0);
  // Mismos colores y niveles de la Matriz de Calor del dashboard (percentiles 50/80/95).
  const nivelCelda = calcularNiveles(celdas.flat());
  const nivelHora = calcularNiveles(totHora);
  const texto = (n: NivelCalor) => (n === 'crítica' ? '#ffffff' : n === 'cero' ? '#94a3b8' : '#10233f');
  const maxDia = Math.max(1, ...totDia);
  const cols = 'grid-cols-[60px_repeat(24,minmax(0,1fr))_46px]';
  const celda = 'flex items-center justify-center rounded-[2px] tabular-nums';
  return (
    <div className="absolute rounded-[14px] bg-white px-1.5 pt-1.5" style={{ ...(caja ?? { left: 8, top: Y_ABAJO, width: 712, height: 882 - Y_ABAJO - 8 }), border: `2px solid ${MARINO}` }} data-matriz-calor>
      <p className="text-center text-[15px] font-extrabold leading-none" style={{ color: MARINO }}>Matriz de calor por día y hora</p>
      <p className="mb-1 mt-[2px] text-center text-[9.5px] leading-none text-slate-500">Cada celda: casos de un día de la semana (filas) en una hora (columnas) · Vigencia {A}</p>
      <div className={`grid ${cols} gap-[1.5px] text-[9.5px]`} style={{ letterSpacing: '-0.2px' }}>
        <div className={`${celda} justify-start pl-1 font-bold text-white`} style={{ background: MARINO, height: 18 }}>Día / Hora</div>
        {Array.from({ length: 24 }, (_, h) => <div key={h} className={`${celda} font-bold`} style={{ background: '#e8eef7', color: MARINO, height: 17 }}>{String(h).padStart(2, '0')}</div>)}
        <div className={`${celda} text-[8.5px] font-bold leading-none text-white`} style={{ background: MARINO }}>TOTAL DÍA</div>
        {celdas.map((f, d) => (
          <Fragment key={`f${d}`}>
            <div className={`${celda} justify-start pl-1 font-semibold`} style={{ height: 19.5, color: '#1f2937' }}>{DIAS_SEMANA[d]}</div>
            {f.map((v, h) => { const n = nivelCelda(v); return <div key={`${d}-${h}`} className={`${celda} font-bold`} style={{ background: COLOR_NIVEL[n], color: texto(n) }}>{v || ''}</div>; })}
            <div className={`${celda} font-extrabold`} style={{ background: totDia[d] === maxDia ? '#f8c9c9' : '#eef3f9', color: totDia[d] === maxDia ? '#b91c1c' : MARINO }}>{formatNumero(totDia[d])}</div>
          </Fragment>
        ))}
        <div className={`${celda} justify-start pl-1 font-bold text-white`} style={{ background: MARINO, height: 18 }}>TOTAL HORA</div>
        {totHora.map((v, h) => { const n = nivelHora(v); return <div key={`h${h}`} className={`${celda} font-extrabold`} style={{ background: COLOR_NIVEL[n], color: texto(n) }}>{v}</div>; })}
        <div className={`${celda} font-extrabold text-white`} style={{ background: MARINO }}>{formatNumero(total)}</div>
      </div>
    </div>
  );
}

export const LaminaMapaSeguridad = forwardRef<HTMLDivElement, { datos: DatosMicrogerencia; nodo: NodoMicrogerencia; esGeneral: boolean; conAnalisis?: boolean }>(
  function LaminaMapaSeguridad({ datos, nodo, esGeneral, conAnalisis = true }, ref) {
    const c = useMemo(() => calcularMapaSeguridad(datos, nodo, esGeneral), [datos, nodo, esGeneral]);
    const delitosMapa = useMemo(() => delitosMapaEnDatos(datos), [datos]);
    const tablas = useMemo(() => tablasUnidadesMapa(datos, nodo, esGeneral), [datos, nodo, esGeneral]);
    const topBarrios = useMemo(() => topBarriosMapa(datos, nodo, esGeneral), [datos, nodo, esGeneral]);
    const topZonas = useMemo(() => (esGeneral ? [] : topZonasMapa(datos, nodo)), [datos, nodo, esGeneral]);
    const matriz = useMemo(() => matrizDiaHora(datos, nodo, esGeneral), [datos, nodo, esGeneral]);
    const { anioActual: A, anioAnterior: P } = datos;
    const corte = datos.fechaCorte ?? datos.actualFin;
    const mesCorte = Number(corte.split('-')[1]) - 1;
    const periodoA = datos.periodoEtiqueta ?? `Ene – ${MESES_CORTOS[mesCorte]} ${A}`;
    const periodoP = datos.comparacionEtiqueta ?? `Ene – ${MESES_CORTOS[mesCorte]} ${P}`;
    const cobertura = esGeneral ? 'MEPOY' : etiquetaUnidad(nodo, esGeneral);
    if (!c) return <div ref={ref} style={{ width: ANCHO, height: ALTO }} />;

    const dif = c.totalActual - c.totalAnterior;
    const pct = c.totalAnterior > 0 ? (dif / c.totalAnterior) * 100 : null;
    // Igual que la hoja 1 del informe: con meses sueltos o fechas personalizadas no se proyecta.
    const sinProyeccion = (datos.mesesSeleccionados?.length ?? 0) > 0 || /^\d/.test(periodoA);
    const dias = datos.diasHastaLaFecha ?? 0;
    const casosDia = dias > 0 ? c.totalActual / dias : 0;
    const proyeccion = Math.round(casosDia * 365);
    const difProy = proyeccion - c.totalAnioAnterior;
    const aporte = (i: number) => (c.totalActual > 0 ? (c.porDelito[i].actual / c.totalActual) * 100 : 0);
    const nombreMapa = esGeneral ? 'MEPOY' : nombreCorto(cobertura);

    const nodosIzq = DELITOS_PATRIMONIO.map((_, i) => puntoAnillo(Y_IZQ(i) + ALTO_TARJETA / 2, 'izq'));
    const nodosDer = DELITOS_VIDA.map((_, i) => puntoAnillo(Y_DER(i) + ALTO_TARJETA / 2, 'der'));

    // Cuadros de la derecha: en el general, estaciones arriba y CAI abajo (alto según las filas).
    // Debajo: Top 5 de barrios (por municipio en el general).
    const yTablas = Y_TABLAS;
    const altoMin = (n: number) => 32 + 26 + 28 + 14 + n * 19;
    let cajas: { top: number; alto: number }[];
    let yBarrios: number;
    if (esGeneral) {
      yBarrios = 882 - 8 - 304;
      const disp = yBarrios - 8 - yTablas;
      if (tablas.length === 2) {
        const a1 = Math.min(altoMin(tablas[0].filas.length), Math.round(disp * 0.42));
        cajas = [{ top: yTablas, alto: a1 }, { top: yTablas + a1 + 7, alto: disp - a1 - 7 }];
      } else cajas = [{ top: yTablas, alto: disp }];
    } else {
      // Estación / CAI: su cuadro arriba y, debajo, Top 10 barrios y Top 10 zonas lado a lado
      // (hasta la altura del mapa); abajo queda la franja ancha para el análisis.
      const ALTO_TOPS = 292;
      yBarrios = tablas.length ? Y_ABAJO - 8 - ALTO_TOPS : yTablas;
      cajas = [{ top: yTablas, alto: yBarrios - 8 - yTablas }];
    }
    const conZonas = !esGeneral && topZonas.length > 0;
    const altoBarrios = esGeneral ? 882 - 8 - yBarrios : Y_ABAJO - 8 - yBarrios;
    const anchoMitad = Math.floor((ANCHO_TABLAS - 8) / 2);
    const anchoBarrios = conZonas ? anchoMitad : ANCHO_TABLAS;
    const xZonas = X_TABLAS + anchoMitad + 8;

    return (
      <div ref={ref} data-informe-microgerencia data-lamina-mapa-seguridad className="relative overflow-hidden" style={{ width: ANCHO, height: ALTO, background: '#ffffff', fontFamily: FUENTE, color: C.texto }}>
        <EncabezadoLamina
          titulo="MAPA DE SEGURIDAD DEL TERRITORIO" tituloCompleto={{ blanco: 'MAPA DE SEGURIDAD', lima: 'DEL TERRITORIO' }}
          periodo={periodoA} comparacion={periodoP} corte={corte} cobertura={cobertura} fuente="ANDES"
        />

        {/* ── KPI: Total {P} (año completo) · {P} y {A} a la fecha de corte ── */}
        <div className="absolute flex items-stretch gap-[9px]" style={{ left: 26, top: 110, height: 72 }} data-kpi-mapa>
          <div className="flex w-[148px] flex-col items-center justify-center rounded-[14px] text-white" style={{ background: 'linear-gradient(180deg,#9aa0a6,#5f656b)', border: '2px solid #102D54' }} title={`Todo el año ${P}`}>
            <p className="text-[15px] font-bold leading-none">Total {P}</p>
            <p className="mt-1 text-[28px] font-extrabold leading-none">{formatNumero(c.totalAnioAnterior)}</p>
            <p className="mt-[3px] text-[13px] font-bold leading-none">Delitos</p>
          </div>
          <div className="flex w-[148px] flex-col items-center justify-center rounded-[14px] bg-white" style={{ border: '2px solid #102D54', color: '#102D54' }} title={`${P} hasta la misma fecha del corte`}>
            <p className="text-[15px] font-bold leading-none">{P}</p>
            <p className="mt-1 text-[28px] font-extrabold leading-none">{formatNumero(c.totalAnterior)}</p>
            <p className="mt-[3px] text-[13px] font-bold leading-none">Delitos</p>
          </div>
          <div className="flex w-[148px] flex-col items-center justify-center rounded-[14px] text-white" style={{ background: fondoSegunVariacion(dif), border: '2px solid #102D54' }} title={`${A} hasta la fecha de corte`}>
            <p className="text-[15px] font-bold leading-none">{A}</p>
            <p className="mt-1 text-[28px] font-extrabold leading-none">{formatNumero(c.totalActual)}</p>
            <p className="mt-[3px] text-[13px] font-bold leading-none">Delitos</p>
          </div>
          <div className="flex w-[210px] items-center rounded-[14px] bg-white" style={{ border: '2px solid #102D54' }}>
            <div className="flex-1 text-center">
              <p className="text-[30px] font-extrabold leading-none" style={{ color: dif > 0 ? ROJO : VERDE }}>{dif > 0 ? '+' : ''}{formatNumero(dif)}</p>
              <p className="mt-1 text-[14px] font-bold leading-none" style={{ color: MARINO }}>Diferencia</p>
            </div>
            <span className="h-[46px] w-[2px]" style={{ background: MARINO }} />
            <p className="w-[86px] text-center text-[25px] font-extrabold" style={{ color: dif > 0 ? ROJO : VERDE }}>{pct === null ? 'N/A' : `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${formatDecimal(Math.abs(pct), 1)} %`}</p>
          </div>
          <div className="flex w-[370px] items-center rounded-[14px] px-2.5" style={{ background: 'linear-gradient(180deg,#e3edf9,#b9cfee)', border: '2px solid #102D54', color: MARINO }} data-proyeccion-mapa>
            <div className="w-[104px] shrink-0 text-center">
              <p className="text-[13.5px] font-extrabold leading-none">Proyección Anual</p>
              <p className="mt-1 text-[26px] font-extrabold leading-none">{sinProyeccion ? 'N/A' : formatNumero(Math.round(casosDia))}</p>
              <p className="mt-[2px] text-[11.5px] font-bold leading-none">Casos x Día</p>
            </div>
            <span className="mx-2 h-[48px] w-[2px]" style={{ background: MARINO }} />
            <div className="flex-1 text-[16px] font-bold leading-[1.25]">
              <p>{A} = <span className="text-[21px] font-extrabold" style={{ color: ROJO }}>{sinProyeccion ? 'N/A' : formatNumero(proyeccion)}</span></p>
              <p>{P} = <span className="text-[21px] font-extrabold">{formatNumero(c.totalAnioAnterior)}</span></p>
            </div>
            <span className="mx-2 h-[48px] w-[2px]" style={{ background: MARINO }} />
            <div className="w-[74px] text-center">
              <p className="text-[23px] font-extrabold leading-none" style={{ color: !sinProyeccion && difProy > 0 ? ROJO : MARINO }}>{sinProyeccion ? 'N/A' : `${difProy > 0 ? '+' : ''}${formatNumero(difProy)}`}</p>
              <p className="mt-1 text-[11.5px] font-bold leading-none">Dif. Vs {P}</p>
            </div>
          </div>
        </div>

        {/* ── Mapa de la jurisdicción en el círculo ─────────────────────── */}
        <div className="absolute overflow-hidden rounded-full bg-white" style={{ left: CX - R_MAPA, top: CY - R_MAPA, width: R_MAPA * 2, height: R_MAPA * 2 }} data-mapa-circulo>
          {esGeneral ? (
            // MEPOY General: Popayán, Puracé, Coconuco, Timbío y Sotará por separado, como la hoja institucional.
            <MapaSeguridadGeneral datos={datos} delitos={delitosMapa} />
          ) : (
            // Estación / CAI / zona: el mapa de esa unidad (transparente).
            <div className="absolute" style={{ left: 30, top: 44, width: R_MAPA * 2 - 60, height: R_MAPA * 2 - 72 }}>
              <MapaCobertura fuente="delictividad" nodo={nodo} esGeneral={false} delitos={delitosMapa.length ? delitosMapa : null} barrios={[]} inicio={datos.actualInicio} fin={datos.actualFin} aspecto={(R_MAPA * 2 - 60) / (R_MAPA * 2 - 72)} transparente />
            </div>
          )}
          {!esGeneral && <p className="absolute left-0 w-full text-center text-[20px] font-extrabold" style={{ top: 16, color: VERDE }}>{nombreMapa}</p>}
          {!esGeneral && <img src={ruta('rosa-vientos')} alt="" className="absolute" style={{ right: 50, bottom: 40, width: 44 }} draggable={false} />}
        </div>

        {/* ── Anillos y conectores punteados ───────────────────────────── */}
        <svg className="pointer-events-none absolute left-0 top-0" width={ANCHO} height={ALTO} aria-hidden>
          <circle cx={CX} cy={CY} r={R_ANILLO} fill="none" stroke="#b5b3b4" strokeWidth={13} />
          <circle cx={CX} cy={CY} r={R_MAPA + 3} fill="none" stroke="#2e5d8a" strokeWidth={3} />
          {nodosIzq.map((p, i) => p && (
            <g key={`i${i}`}>
              <line x1={X_IZQ + ANCHO_IZQ + 4} y1={p.y} x2={p.x - 9} y2={p.y} stroke={i % 2 ? '#339966' : '#8c8c8c'} strokeWidth={1.6} strokeDasharray="5 4" />
              <circle cx={p.x} cy={p.y} r={7} fill="#fff" stroke={i % 2 ? '#339966' : '#7f7f7f'} strokeWidth={2} />
            </g>
          ))}
          {nodosDer.map((p, i) => p && (
            <g key={`d${i}`}>
              <line x1={p.x + 9} y1={p.y} x2={X_DER - 4} y2={p.y} stroke={i % 2 ? '#339966' : '#8c8c8c'} strokeWidth={1.6} strokeDasharray="5 4" />
              <circle cx={p.x} cy={p.y} r={7} fill="#fff" stroke={i % 2 ? '#339966' : '#7f7f7f'} strokeWidth={2} />
            </g>
          ))}
        </svg>

        {/* ── Delitos ─────────────────────────────────────────────────── */}
        {DELITOS_PATRIMONIO.map((d, i) => <Tarjeta key={d.nombre} d={d} x={X_IZQ} y={Y_IZQ(i)} ancho={ANCHO_IZQ} lado="izq" dif={c.porDelito[i].actual - c.porDelito[i].anterior} aporte={aporte(i)} anterior={c.porDelito[i].anterior} actual={c.porDelito[i].actual} P={P} A={A} />)}
        {DELITOS_VIDA.map((d, j) => { const i = DELITOS_PATRIMONIO.length + j; return <Tarjeta key={d.nombre} d={d} x={X_DER} y={Y_DER(j)} ancho={ANCHO_DER} lado="der" dif={c.porDelito[i].actual - c.porDelito[i].anterior} aporte={aporte(i)} anterior={c.porDelito[i].anterior} actual={c.porDelito[i].actual} P={P} A={A} />; })}

        {/* ── Comportamiento delictivo por estación / CAI (derecha) ──────── */}
        {tablas.map((t, k) => (
          <TablaUnidades key={t.titulo} {...t} total={t.total ?? { completo: c.totalAnioAnterior, anterior: c.totalAnterior, actual: c.totalActual }} P={P} A={A} top={cajas[k].top} alto={cajas[k].alto} />
        ))}

        {/* ── Top 5 de barrios por municipio (abajo a la derecha) ───────── */}
        {topBarrios.length > 0 && (
          <div className="absolute overflow-hidden rounded-[16px] bg-white" style={{ left: X_TABLAS, top: yBarrios, width: anchoBarrios, height: altoBarrios, border: `2px solid ${MARINO}` }} data-top-barrios>
            <div className="flex items-center gap-2 px-3 text-white" style={{ height: 32, background: 'linear-gradient(90deg, #081A36, #102D54)' }}>
              <span className="grid h-[22px] w-[26px] place-items-center rounded-md bg-white"><IconoEdificio size={17} /></span>
              <p className={`whitespace-nowrap font-extrabold tracking-wide ${esGeneral ? 'text-[16px]' : 'text-[15px]'}`}>{esGeneral ? 'TOP 5 BARRIOS POR MUNICIPIO' : 'TOP 10 BARRIOS'}</p>
              {(esGeneral || !conZonas) && <p className="whitespace-nowrap text-[12px] font-semibold text-sky-100/90">(15 delitos de impacto · {A})</p>}
            </div>
            <div className={esGeneral ? `grid gap-2 p-2 ${topBarrios.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}` : 'flex flex-col p-2'} style={esGeneral ? undefined : { height: altoBarrios - 36 }}>
              {topBarrios.map((m) => (
                <div key={m.nombre} className={`overflow-hidden rounded-[10px] border-2 ${esGeneral ? '' : 'flex flex-1 flex-col'}`} style={{ borderColor: m.color }} data-barrios-municipio={m.nombre}>
                  <p className="flex items-center gap-1.5 px-2 py-[3px] text-[14px] font-extrabold text-white" style={{ background: m.color }}><span className="text-[12px]">{m.icono}</span>{m.nombre}</p>
                  <ol className={`px-2 py-1 leading-[1.28] ${esGeneral ? 'text-[12.5px]' : 'flex flex-1 flex-col justify-around text-[14px]'}`}>
                    {m.barrios.length === 0 && <li className="text-slate-400">Sin registros con barrio</li>}
                    {m.barrios.map((b, i) => (
                      <li key={b.nombre} className="flex items-center gap-1.5">
                        <span className="w-[16px] font-bold text-slate-500">{i + 1}.</span>
                        <span className="min-w-0 flex-1 truncate font-semibold" style={{ color: '#102D54' }}>{nombreCorto(b.nombre)}</span>
                        <span className="font-extrabold tabular-nums" style={{ color: '#102D54' }}>{formatNumero(b.casos)}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Top 10 zonas de atención (estación / CAI) ─────────────────── */}
        {conZonas && (
          <div className="absolute overflow-hidden rounded-[16px] bg-white" style={{ left: xZonas, top: yBarrios, width: anchoMitad, height: altoBarrios, border: `2px solid ${MARINO}` }} data-top-zonas>
            <div className="flex items-center gap-2 px-3 text-white" style={{ height: 32, background: 'linear-gradient(90deg, #081A36, #102D54)' }}>
              <span className="grid h-[22px] w-[26px] place-items-center rounded-md bg-white"><IconoEdificio size={17} /></span>
              <p className="whitespace-nowrap text-[15px] font-extrabold tracking-wide">TOP 10 ZONAS DE ATENCIÓN</p>
            </div>
            <div className="flex flex-col p-2" style={{ height: altoBarrios - 36 }}>
              <div className="flex flex-1 flex-col overflow-hidden rounded-[10px] border-2" style={{ borderColor: '#087BEE' }}>
                <p className="flex items-center gap-1.5 px-2 py-[3px] text-[14px] font-extrabold text-white" style={{ background: '#087BEE' }}><span className="text-[12px]">◆</span>{nombreCorto(nodo.nombre).toUpperCase()}</p>
                <ol className="flex flex-1 flex-col justify-around px-2 py-1 text-[14px] leading-[1.28]">
                  {topZonas.map((z, i) => (
                    <li key={z.nombre} className="flex items-center gap-1.5">
                      <span className="w-[22px] font-bold text-slate-500">{i + 1}.</span>
                      <span className="min-w-0 flex-1 truncate font-semibold" style={{ color: '#102D54' }}>{nombreCorto(z.nombre)}</span>
                      <span className="font-extrabold tabular-nums" style={{ color: '#102D54' }}>{formatNumero(z.casos)}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        )}

        {/* ── Matriz de calor por día y hora (abajo a la izquierda) ─────── */}
        <MatrizCalor celdas={matriz.celdas} A={A} />

        {/* ── Análisis descriptivo general (abajo a la derecha) ───────────── */}
        {conAnalisis && (
          <div className="absolute overflow-hidden rounded-[16px] bg-white" style={{ left: 728, top: Y_ABAJO, width: (esGeneral ? X_TABLAS - 8 : ANCHO - 10) - 728, height: 882 - Y_ABAJO - 8, border: `2px solid ${MARINO}` }} data-analisis-mapa>
            <div className="flex items-center gap-2 px-3 text-white" style={{ height: 34, background: `linear-gradient(90deg, #0c2350, ${MARINO})` }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2} aria-hidden><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h4" /></svg>
              <p className="text-[17px] font-extrabold">Análisis descriptivo general</p>
            </div>
            <ul className={`px-3 py-2 leading-[1.3] text-slate-800 ${esGeneral ? 'space-y-[4px] text-[12.3px]' : 'space-y-[10px] pt-3 text-[16px]'}`}>
              {analisisDescriptivoMapa(c, { P, A, periodoA, periodoP, casosDia, proyeccion, sinProyeccion }).map((t, i) => (
                <li key={i} className="flex gap-2"><span className="mt-[6px] h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: VERDE }} />{t}</li>
              ))}
            </ul>
          </div>
        )}

        <PieLamina fuente="ANDES" nota="Información preliminar sujeta a validación y depuración." />
      </div>
    );
  },
);

/** Nombre completo del delito en mayúsculas (p. ej. «H. Personas» → «HURTO A PERSONAS»). */
export function nombreDelitoLargo(delito: string): string {
  const d = TODOS.find((x) => x.claves.includes(delito));
  if (d) return (NOMBRE_TARJETA[d.nombre] ?? [d.nombre]).join(' ').replace(/^HOMICIDIOS$/, 'HOMICIDIO').toUpperCase();
  return delito.replace(/^H\. /, 'HURTO A ').replace(/^V\. /, 'VIOLENCIA ').replace(/^L\. /, 'LESIONES ').toUpperCase();
}

/** Fondo del indicador {A}: rojo si el delito aumenta, verde si disminuye, gris si no cambia. */
export function fondoSegunVariacion(dif: number): string {
  return dif > 0 ? 'linear-gradient(180deg,#ef4444,#b91c1c)' : dif < 0 ? 'linear-gradient(180deg,#86c24a,#4c8a22)' : 'linear-gradient(180deg,#9aa0a6,#5f656b)';
}
