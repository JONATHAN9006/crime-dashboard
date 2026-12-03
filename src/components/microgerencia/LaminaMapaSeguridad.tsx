import { forwardRef, useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { generarPiezasMapaSeguridad, type PiezaMapaSeguridad } from '../../data/microgerenciaMapas';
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

// ── MEPOY General: mapa compuesto como la hoja institucional ──────────
// Posiciones medidas sobre la imagen de referencia (círculo de 572 px).
const PIEZAS: { clave: PiezaMapaSeguridad; nombre: string; caja: [number, number, number, number]; rotulo: [number, number] }[] = [
  { clave: 'popayan', nombre: 'Popayán', caja: [34, 66, 374, 300], rotulo: [178, 100] },
  { clave: 'purace', nombre: 'Puracé', caja: [362, 192, 184, 92], rotulo: [486, 172] },
  { clave: 'coconuco', nombre: 'Coconuco', caja: [331, 318, 144, 214], rotulo: [424, 304] },
  { clave: 'timbio', nombre: 'Timbío', caja: [32, 338, 152, 110], rotulo: [108, 456] },
  { clave: 'sotara', nombre: 'Sotará', caja: [204, 414, 128, 146], rotulo: [256, 398] },
];

function MapaSeguridadGeneral({ datos, delitos }: { datos: DatosMicrogerencia; delitos: string[] }) {
  const [piezas, setPiezas] = useState<Partial<Record<PiezaMapaSeguridad, string>> | null>(null);
  const clave = `${datos.actualInicio}|${datos.actualFin}|${delitos.join(',')}`;
  useEffect(() => {
    let vivo = true;
    setPiezas(null);
    const recs = (datos.registros?.actual ?? []).filter((r) => indiceDelitoMapa(r.delito) >= 0);
    const flechas = calcularTopBarrios(recs, 6);
    const aspectos = Object.fromEntries(PIEZAS.map((p) => [p.clave, p.caja[2] / p.caja[3]])) as Record<PiezaMapaSeguridad, number>;
    generarPiezasMapaSeguridad(delitos.length ? delitos : null, datos.actualInicio, datos.actualFin, flechas, aspectos)
      .then((x) => { if (vivo) setPiezas(x); })
      .catch(() => { if (vivo) setPiezas({}); });
    return () => { vivo = false; };
  }, [clave]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!piezas) return <div data-mapa-cargando className="flex h-full items-center justify-center text-slate-400"><Loader2 size={26} className="animate-spin" /></div>;
  return (
    <div className="absolute inset-0" data-mapa-seguridad-general>
      {PIEZAS.map((p) => {
        const src = piezas[p.clave] ?? (p.clave === 'popayan' ? undefined : `/assets/mapa-seguridad/municipios/${p.clave}.png`);
        return src ? <img key={p.clave} src={src} alt={`Mapa ${p.nombre}`} className="absolute object-contain" style={{ left: p.caja[0], top: p.caja[1], width: p.caja[2], height: p.caja[3] }} data-pieza={p.clave} data-pieza-viva={piezas[p.clave] ? '1' : '0'} draggable={false} /> : null;
      })}
      {PIEZAS.map((p) => (
        <p key={`r-${p.clave}`} className="absolute -translate-x-1/2 whitespace-nowrap text-[23px] font-extrabold leading-none" style={{ left: p.rotulo[0], top: p.rotulo[1], color: '#2e8b57' }}>{p.nombre}</p>
      ))}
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
            <MapaSeguridadGeneral datos={datos} delitos={delitosMapa} />
          ) : (
            // Estación / CAI / zona: el mapa de esa unidad (transparente).
            <div className="absolute" style={{ left: 44, top: 62, width: R_MAPA * 2 - 88, height: R_MAPA * 2 - 104 }}>
              <MapaCobertura fuente="delictividad" nodo={nodo} esGeneral={false} delitos={delitosMapa.length ? delitosMapa : null} barrios={[]} inicio={datos.actualInicio} fin={datos.actualFin} aspecto={(R_MAPA * 2 - 88) / (R_MAPA * 2 - 104)} transparente />
            </div>
          )}
          <p className="absolute left-0 w-full text-center text-[24px] font-extrabold" style={{ top: 24, color: '#2e8b57' }}>{nombreMapa}</p>
          <img src={ruta('rosa-vientos')} alt="" className="absolute" style={esGeneral ? { left: 136, top: 482, width: 58 } : { left: 150, bottom: 44, width: 62 }} draggable={false} />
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
