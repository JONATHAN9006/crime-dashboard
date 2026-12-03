import { forwardRef, useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { calcularTopBarrios } from '../../utils/barriosAfectados';
import type { DatosMicrogerencia, NodoMicrogerencia } from '../../data/microgerencia';
import { predicadoDeNodo } from '../../hooks/useMicrogerencia';
import { esValorValido } from '../../data/microgerenciaDelito';
import { formatDecimal, formatNumero } from '../../utils/aggregations';
import {
  ALTO, ANCHO, C, EncabezadoLamina, FUENTE, MESES_CORTOS, MapaCobertura, PieLamina, etiquetaUnidad, nombreCorto, signo,
} from './InformeEjecutivoMicrogerencia';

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

const cargarImg = (src: string) => new Promise<HTMLImageElement>((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = src; });
const ESCALA_CALOR: [number, [number, number, number]][] = [[0, [120, 200, 60]], [0.35, [180, 230, 40]], [0.6, [250, 220, 40]], [0.8, [249, 115, 22]], [1, [220, 38, 38]]];
function colorCalor(t: number): [number, number, number] {
  for (let i = 1; i < ESCALA_CALOR.length; i++) {
    const [t1, c1] = ESCALA_CALOR[i]; const [t0, c0] = ESCALA_CALOR[i - 1];
    if (t <= t1) { const f = (t - t0) / (t1 - t0); return [0, 1, 2].map((k) => Math.round(c0[k] + (c1[k] - c0[k]) * f)) as [number, number, number]; }
  }
  return ESCALA_CALOR[ESCALA_CALOR.length - 1][1];
}

/** Calor de Popayán (PNG transparente del tamaño de la base), recortado a la silueta. */
async function pintarCalor(puntos: { x: number; y: number }[]): Promise<string | undefined> {
  if (!puntos.length) return undefined;
  const cv = document.createElement('canvas'); cv.width = BASE; cv.height = BASE;
  const ctx = cv.getContext('2d'); if (!ctx) return undefined;
  ctx.globalCompositeOperation = 'lighter';
  const R = 7;
  for (const p of puntos) {
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
    g.addColorStop(0, 'rgba(0,0,0,0.16)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(p.x - R, p.y - R, R * 2, R * 2);
  }
  const datos = ctx.getImageData(0, 0, BASE, BASE); const d = datos.data;
  let max = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > max) max = d[i];
  if (!max) return undefined;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3]; if (!a) continue;
    const t = Math.min(1, a / max);
    if (t < 0.12) { d[i + 3] = 0; continue; }
    const [r, gg, b] = colorCalor(t);
    d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = Math.round(255 * Math.min(1, 0.55 + t * 0.6));
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.putImageData(datos, 0, 0);
  try { const m = await cargarImg('/assets/mapa-seguridad/popayan-mascara.png'); ctx.globalCompositeOperation = 'destination-in'; ctx.drawImage(m, 0, 0, BASE, BASE); } catch { /* sin máscara */ }
  return cv.toDataURL('image/png');
}

interface Rotulo { nombre: string; px: number; py: number; lx: number; ly: number; anclaje: 'start' | 'middle' | 'end' }

function MapaSeguridadGeneral({ datos }: { datos: DatosMicrogerencia }) {
  const [calor, setCalor] = useState<string | undefined | null>(null);
  const [rotulos, setRotulos] = useState<Rotulo[]>([]);
  const clave = `${datos.actualInicio}|${datos.actualFin}|${datos.registros?.actual.length ?? 0}`;
  useEffect(() => {
    let vivo = true;
    setCalor(null);
    const reg = datos.registros;
    const todos = (reg?.completo ?? []).concat(reg?.anterior ?? [], reg?.actual ?? []) as unknown as Rec[];
    const proy = proyeccion(todos);
    const urbanos = (reg?.actual ?? []).filter((r) => indiceDelitoMapa(r.delito) >= 0 && (r.estacion === 'E-Norte' || r.estacion === 'E-Sur')) as unknown as (Rec & { estacion?: string })[];
    const puntos = urbanos.filter((r) => typeof r.lat === 'number' && typeof r.lon === 'number').map((r) => proy(r.lat as number, r.lon as number)).filter((p) => p.x > 0 && p.y > 0 && p.x < BASE && p.y < BASE);
    // Barrios con mayor concentración: flecha desde el barrio hacia su rótulo, en abanico hacia afuera.
    const top = calcularTopBarrios(urbanos as any, 6).map((f) => ({ nombre: nombreCorto(f.barrio), ...proy(f.lat, f.lon) })).filter((p) => p.x > 30 && p.x < BASE - 30);
    const cx = top.reduce((t, p) => t + p.x, 0) / (top.length || 1), cy = top.reduce((t, p) => t + p.y, 0) / (top.length || 1);
    const rot: Rotulo[] = top.map((p, i) => {
      let dx = p.x - cx, dy = p.y - cy; const n = Math.hypot(dx, dy);
      if (n < 4) { const ang = (-150 + i * 60) * (Math.PI / 180); dx = Math.cos(ang); dy = Math.sin(ang); } else { dx /= n; dy /= n; }
      const L = 92;
      let lx = p.x + dx * L, ly = p.y + dy * L;
      const r = Math.hypot(lx - BASE / 2, ly - BASE / 2); if (r > 300) { const k = 300 / r; lx = BASE / 2 + (lx - BASE / 2) * k; ly = BASE / 2 + (ly - BASE / 2) * k; }
      return { nombre: p.nombre, px: p.x, py: p.y, lx, ly, anclaje: dx < -0.35 ? 'end' : dx > 0.35 ? 'start' : 'middle' };
    });
    // Que los rótulos no se monten: se separan en vertical.
    for (let i = 0; i < rot.length; i++) for (let j = 0; j < i; j++) {
      if (Math.abs(rot[i].lx - rot[j].lx) < 120 && Math.abs(rot[i].ly - rot[j].ly) < 17) rot[i].ly = rot[j].ly + (rot[i].ly >= rot[j].ly ? 17 : -17);
    }
    setRotulos(rot);
    pintarCalor(puntos).then((u) => { if (vivo) setCalor(u); }).catch(() => { if (vivo) setCalor(undefined); });
    return () => { vivo = false; };
  }, [clave]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="absolute inset-0" data-mapa-seguridad-general>
      <img src="/assets/mapa-seguridad/mepoy-base.png" alt="Mapa MEPOY" className="absolute inset-0 h-full w-full" draggable={false} />
      {calor === null ? <div data-mapa-cargando className="absolute inset-0 flex items-center justify-center text-slate-400"><Loader2 size={26} className="animate-spin" /></div>
        : calor && <img src={calor} alt="" className="absolute inset-0 h-full w-full" draggable={false} data-calor-popayan />}
      <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${BASE} ${BASE}`} aria-hidden>
        <defs><marker id="punta-ms" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 10 5 0 10Z" fill="#0f5f57" /></marker></defs>
        {rotulos.map((r) => {
          const fx = r.lx - (r.lx - r.px) * 0.12, fy = r.ly - (r.ly - r.py) * 0.12;
          return (
            <g key={r.nombre}>
              <line x1={r.px} y1={r.py} x2={fx} y2={fy} stroke="#0f5f57" strokeWidth={2.4} markerEnd="url(#punta-ms)" />
              <text x={r.lx + (r.anclaje === 'start' ? 4 : r.anclaje === 'end' ? -4 : 0)} y={r.ly + (r.anclaje === 'middle' ? (r.ly < r.py ? -6 : 14) : 4)} textAnchor={r.anclaje} fontSize={13.5} fontWeight={800} fill="#1f7a6e" style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 3 }}>{r.nombre}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ── Geometría (lienzo 1672 × 941) ─────────────────────────────────────
const CX = ANCHO / 2;
const CY = 532;
const R_ANILLO = 312; // anillo gris exterior
const R_MAPA = 286; // círculo del mapa
const ANCHO_TARJETA = 312;
const ALTO_TARJETA = 64;
const X_IZQ = 34;
const X_DER = ANCHO - 34 - ANCHO_TARJETA;
const Y_IZQ = (i: number) => 210 + i * 76;
const Y_DER = (i: number) => 204 + i * 69;
const ROJO = '#ff1f1f';
const GRIS_BAJA = '#a5abb1';
const TEAL = '#1f7a7a';
const MARINO = '#1f3864';

const ruta = (n: string) => `/assets/mapa-seguridad/${n}.png`;

function Tarjeta({ d, x, y, lado, dif, aporte, anterior, actual, P, A }: { d: DelitoMapa; x: number; y: number; lado: 'izq' | 'der'; dif: number; aporte: number; anterior: number; actual: number; P: number; A: number }) {
  const fondoIcono = lado === 'izq' ? 'radial-gradient(circle at 35% 30%, #8fca4e, #5a9a2c 60%, #3f7a1c)' : 'radial-gradient(circle at 35% 30%, #a3aec0, #6f7d95 60%, #4f5c73)';
  return (
    <div className="absolute" style={{ left: x, top: y, width: ANCHO_TARJETA, height: ALTO_TARJETA }} data-tarjeta-delito={d.nombre}>
      <div className="absolute inset-0 rounded-[16px] bg-white" style={{ border: `2.5px solid ${MARINO}`, boxShadow: '0 2px 6px rgba(15,30,60,0.18)', left: 30 }} />
      <span className="absolute flex items-center justify-center rounded-full" style={{ left: 0, top: (ALTO_TARJETA - 66) / 2, width: 66, height: 66, background: fondoIcono, border: '2.5px solid #1b1b1b', boxShadow: '0 2px 5px rgba(0,0,0,0.3)' }}>
        <img src={ruta(d.icono)} alt="" className="max-h-[42px] max-w-[46px] object-contain" draggable={false} />
      </span>
      <p className="absolute whitespace-nowrap font-bold leading-[1.05]" style={{ left: 76, top: 6, width: 168, fontSize: d.nombre.length > 17 ? 15 : 17, color: '#111' }}>{d.nombre}</p>
      {/* {P} a la izquierda y {A} a la derecha de la raya, ambos a la fecha de corte */}
      <div className="absolute text-right" style={{ left: 74, top: 27, width: 70 }} data-valor-anterior>
        <p className="text-[10.5px] font-bold leading-none text-slate-500">{P}</p>
        <p className="mt-[2px] text-[19px] font-extrabold leading-none" style={{ color: '#5f656b' }}>{formatNumero(anterior)}</p>
      </div>
      <span className="absolute" style={{ left: 151, top: 29, width: 2, height: 30, background: '#111' }} />
      <div className="absolute" style={{ left: 160, top: 27, width: 72 }} data-valor-actual>
        <p className="text-[10.5px] font-bold leading-none" style={{ color: '#3f7a1c' }}>{A}</p>
        <p className="mt-[2px] text-[19px] font-extrabold leading-none" style={{ color: MARINO }}>{formatNumero(actual)}</p>
      </div>
      <div className="absolute text-right" style={{ right: 10, top: 5, width: 80 }}>
        <p className="font-extrabold leading-none" style={{ fontSize: 24, color: dif > 0 ? ROJO : GRIS_BAJA }}>{dif > 0 ? `+${formatNumero(dif)}` : formatNumero(dif)}</p>
        <p className="mt-[3px] text-[13px] font-semibold leading-none" style={{ color: TEAL }}>Aporte</p>
        <p className="mt-[3px] text-[15px] font-bold leading-none" style={{ color: TEAL }}>{formatDecimal(aporte, 1)} %</p>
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

export const LaminaMapaSeguridad = forwardRef<HTMLDivElement, { datos: DatosMicrogerencia; nodo: NodoMicrogerencia; esGeneral: boolean; conAnalisis?: boolean }>(
  function LaminaMapaSeguridad({ datos, nodo, esGeneral, conAnalisis = true }, ref) {
    const c = useMemo(() => calcularMapaSeguridad(datos, nodo, esGeneral), [datos, nodo, esGeneral]);
    const delitosMapa = useMemo(() => delitosMapaEnDatos(datos), [datos]);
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

    return (
      <div ref={ref} data-informe-microgerencia data-lamina-mapa-seguridad className="relative overflow-hidden" style={{ width: ANCHO, height: ALTO, background: '#ffffff', fontFamily: FUENTE, color: C.texto }}>
        <EncabezadoLamina
          titulo="MAPA DE SEGURIDAD DEL TERRITORIO" tituloCompleto={{ blanco: 'MAPA DE SEGURIDAD', lima: 'DEL TERRITORIO' }}
          periodo={periodoA} comparacion={periodoP} corte={corte} cobertura={cobertura} fuente="SIEDCO"
        />

        {/* ── KPI ─────────────────────────────────────────────────────── */}
        <div className="absolute flex items-stretch gap-[10px]" style={{ left: CX - 470, top: 118, height: 74 }} data-kpi-mapa>
          <div className="flex w-[150px] flex-col items-center justify-center rounded-[14px] text-white" style={{ background: 'linear-gradient(180deg,#9aa0a6,#5f656b)', border: `2px solid ${MARINO}` }}>
            <p className="text-[14px] font-bold leading-none">Total {P}</p>
            <p className="mt-1 text-[27px] font-extrabold leading-none">{formatNumero(c.totalAnterior)}</p>
            <p className="mt-[3px] text-[13px] font-bold leading-none">Delitos</p>
          </div>
          <div className="flex w-[150px] flex-col items-center justify-center rounded-[14px] text-white" style={{ background: 'linear-gradient(180deg,#86c24a,#4c8a22)', border: `2px solid ${MARINO}` }}>
            <p className="text-[14px] font-bold leading-none">Total {A}</p>
            <p className="mt-1 text-[27px] font-extrabold leading-none">{formatNumero(c.totalActual)}</p>
            <p className="mt-[3px] text-[13px] font-bold leading-none">Delitos</p>
          </div>
          <div className="flex w-[236px] items-center rounded-[14px] text-white" style={{ background: 'linear-gradient(180deg,#a4a9ae,#6b7176)', border: `2px solid ${MARINO}` }}>
            <div className="flex-1 text-center">
              <p className="text-[34px] font-extrabold leading-none" style={{ color: dif > 0 ? ROJO : '#ffffff' }}>{dif > 0 ? '+' : ''}{formatNumero(dif)}</p>
              <p className="mt-1 text-[14px] font-bold leading-none">Diferencia</p>
            </div>
            <span className="h-[52px] w-[2px] bg-white/80" />
            <p className="w-[78px] text-center text-[28px] font-extrabold" style={{ color: dif > 0 ? ROJO : '#ffffff' }}>{pct === null ? 'N/A' : `${signo(pct)}${formatDecimal(Math.abs(pct) >= 10 ? Math.round(pct) : pct, Math.abs(pct) >= 10 ? 0 : 1)} %`}</p>
          </div>
          <div className="flex w-[430px] items-center rounded-[14px] px-3" style={{ background: 'linear-gradient(180deg,#d6e4f7,#9dbbe6)', border: `2px solid ${MARINO}`, color: MARINO }} data-proyeccion-mapa>
            <div className="w-[120px] shrink-0">
              <p className="text-[16px] font-extrabold leading-none">Proyección Anual</p>
              <p className="mt-1.5 text-[26px] font-extrabold leading-none">{sinProyeccion ? 'N/A' : formatNumero(Math.round(casosDia))}</p>
              <p className="mt-[2px] text-[12px] font-bold leading-none">Casos x Día</p>
            </div>
            <span className="mx-3 h-[52px] w-[2px]" style={{ background: MARINO }} />
            <div className="flex-1 text-[17px] font-bold leading-[1.25]">
              <p>{A} = <span className="text-[22px] font-extrabold" style={{ color: ROJO }}>{sinProyeccion ? 'N/A' : formatNumero(proyeccion)}</span></p>
              <p>{P} = <span className="text-[22px] font-extrabold">{formatNumero(c.totalAnioAnterior)}</span></p>
            </div>
            <span className="mx-3 h-[52px] w-[2px]" style={{ background: MARINO }} />
            <div className="w-[86px] text-center">
              <p className="text-[24px] font-extrabold leading-none" style={{ color: !sinProyeccion && difProy > 0 ? ROJO : MARINO }}>{sinProyeccion ? 'N/A' : `${difProy > 0 ? '+' : ''}${formatNumero(difProy)}`}</p>
              <p className="mt-1 text-[12px] font-bold leading-none">Dif. Vs {P}</p>
            </div>
          </div>
        </div>

        {/* ── Mapa de la jurisdicción en el círculo ─────────────────────── */}
        <div className="absolute overflow-hidden rounded-full bg-white" style={{ left: CX - R_MAPA, top: CY - R_MAPA, width: R_MAPA * 2, height: R_MAPA * 2 }} data-mapa-circulo>
          {/* Mapa en PNG transparente: solo los polígonos (en el general, las 5 estaciones: Norte, Sur, Timbío, Coconuco y Sotará/Paispamba). */}
          {esGeneral ? (
            // MEPOY General: Popayán, Puracé, Coconuco, Timbío y Sotará por separado, como la hoja institucional.
            <MapaSeguridadGeneral datos={datos} />
          ) : (
            // Estación / CAI / zona: el mapa de esa unidad (transparente).
            <div className="absolute" style={{ left: 44, top: 62, width: R_MAPA * 2 - 88, height: R_MAPA * 2 - 104 }}>
              <MapaCobertura fuente="delictividad" nodo={nodo} esGeneral={false} delitos={delitosMapa.length ? delitosMapa : null} barrios={[]} inicio={datos.actualInicio} fin={datos.actualFin} aspecto={(R_MAPA * 2 - 88) / (R_MAPA * 2 - 104)} transparente />
            </div>
          )}
          {/* En el general, «MEPOY», nombres y rosa de los vientos ya vienen en la base institucional. */}
          {!esGeneral && <p className="absolute left-0 w-full text-center text-[24px] font-extrabold" style={{ top: 24, color: '#2e8b57' }}>{nombreMapa}</p>}
          {!esGeneral && <img src={ruta('rosa-vientos')} alt="" className="absolute" style={{ left: 150, bottom: 44, width: 62 }} draggable={false} />}
        </div>

        {/* ── Anillos y conectores punteados ───────────────────────────── */}
        <svg className="pointer-events-none absolute left-0 top-0" width={ANCHO} height={ALTO} aria-hidden>
          <circle cx={CX} cy={CY} r={R_ANILLO} fill="none" stroke="#b5b3b4" strokeWidth={15} />
          <circle cx={CX} cy={CY} r={R_MAPA + 3} fill="none" stroke="#2e5d8a" strokeWidth={3} />
          {nodosIzq.map((p, i) => p && (
            <g key={`i${i}`}>
              <line x1={X_IZQ + ANCHO_TARJETA + 4} y1={p.y} x2={p.x - 9} y2={p.y} stroke={i % 2 ? '#339966' : '#8c8c8c'} strokeWidth={1.6} strokeDasharray="5 4" />
              <circle cx={p.x} cy={p.y} r={8} fill="#fff" stroke={i % 2 ? '#339966' : '#7f7f7f'} strokeWidth={2} />
            </g>
          ))}
          {nodosDer.map((p, i) => p && (
            <g key={`d${i}`}>
              <line x1={p.x + 9} y1={p.y} x2={X_DER - 4} y2={p.y} stroke={i % 2 ? '#339966' : '#8c8c8c'} strokeWidth={1.6} strokeDasharray="5 4" />
              <circle cx={p.x} cy={p.y} r={8} fill="#fff" stroke={i % 2 ? '#339966' : '#7f7f7f'} strokeWidth={2} />
            </g>
          ))}
        </svg>

        {/* ── Delitos ─────────────────────────────────────────────────── */}
        {DELITOS_PATRIMONIO.map((d, i) => <Tarjeta key={d.nombre} d={d} x={X_IZQ} y={Y_IZQ(i)} lado="izq" dif={c.porDelito[i].actual - c.porDelito[i].anterior} aporte={aporte(i)} anterior={c.porDelito[i].anterior} actual={c.porDelito[i].actual} P={P} A={A} />)}
        {DELITOS_VIDA.map((d, j) => { const i = DELITOS_PATRIMONIO.length + j; return <Tarjeta key={d.nombre} d={d} x={X_DER} y={Y_DER(j)} lado="der" dif={c.porDelito[i].actual - c.porDelito[i].anterior} aporte={aporte(i)} anterior={c.porDelito[i].anterior} actual={c.porDelito[i].actual} P={P} A={A} />; })}

        {/* ── Barrios con mayor concentración (los que la hoja rotula sobre el mapa) ── */}
        {c.barrios.length > 0 && (
          <div className="absolute rounded-[14px] bg-white px-3 py-2" style={{ left: X_IZQ, top: 758, width: 470, border: `2px solid ${MARINO}` }} data-barrios-mapa>
            <p className="text-[14px] font-extrabold leading-none" style={{ color: '#2e8b57' }}>Barrios con mayor concentración · {A}</p>
            <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-[2px] text-[12.5px] leading-[1.1]">
              {c.barrios.map((b, i) => (
                <p key={b.nombre} className="flex items-center gap-1.5">
                  <span className="flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-full text-[10.5px] font-bold text-white" style={{ background: '#2e8b57' }}>{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{nombreCorto(b.nombre)}</span>
                  <span className="font-bold tabular-nums">{formatNumero(b.casos)}</span>
                </p>
              ))}
            </div>
          </div>
        )}

        {/* ── Análisis descriptivo general (abajo a la derecha) ───────────── */}
        {conAnalisis && (
          <div className="absolute rounded-[14px] bg-white px-3 py-2" style={{ left: 1058, top: 758, width: ANCHO - 1058 - 30, height: 120, border: `2px solid ${MARINO}` }} data-analisis-mapa>
            <p className="text-[14px] font-extrabold leading-none" style={{ color: MARINO }}>Análisis descriptivo general</p>
            <ul className="mt-1 space-y-[1px] text-[11.3px] leading-[1.2] text-slate-800">
              {analisisDescriptivoMapa(c, { P, A, periodoA, periodoP, casosDia, proyeccion, sinProyeccion }).map((t, i) => (
                <li key={i} className="flex gap-1.5"><span className="mt-[5px] h-[5px] w-[5px] shrink-0 rounded-full" style={{ background: '#2e8b57' }} />{t}</li>
              ))}
            </ul>
          </div>
        )}

        <PieLamina fuente="SIEDCO" nota="Información preliminar sujeta a validación y depuración." />
      </div>
    );
  },
);
