import { forwardRef, useMemo } from 'react';
import type { DatosMicrogerencia, NodoMicrogerencia } from '../../data/microgerencia';
import { predicadoDeNodo } from '../../hooks/useMicrogerencia';
import { esValorValido } from '../../data/microgerenciaDelito';
import { MESES_NOMBRES, formatDecimal, formatNumero } from '../../utils/aggregations';
import { colorAnio } from '../../utils/coloresAnio';
import { TrendChart } from '../charts/TrendChart';
import { analizarTendenciaMensual } from '../../utils/analisisTendencia';
import type { CrimeRecord } from '../../types/crime';
import { leerPosicionesRotuloGuardadas } from '../mapa/FlechasBarrios';
import { normalizarNombre } from '../../utils/barriosAfectados';
import { ALTO, ANCHO, EncabezadoLamina, FUENTE, MESES_CORTOS, MapaCobertura, PieLamina, etiquetaUnidad, nombreCorto } from './InformeEjecutivoMicrogerencia';
import {
  IconoEdificio, MapaSeguridadGeneral, fondoSegunVariacion, MatrizCalor, TablaUnidades, matrizDiaHora, nombreDelitoLargo, rankingBarrios, tablasUnidadesMapa, topZonasMapa,
} from './LaminaMapaSeguridad';

// ───────────────────────────────────────────────────────────────────────
// MAPA DE SEGURIDAD DEL TERRITORIO — VISTA POR DELITO.
// Misma regla de periodos que la lámina de los 15 delitos:
//   Total {P}  = {P} completo (consolidado anual)
//   {P} / {A}  = 1 ene → fecha de corte equivalente
//   Diferencia = {A} − {P} · % = diferencia / {P} (sin base → N/A)
//   Proyección = casos por día × 365 (misma fórmula de la lámina general)
// Todo (KPI, mapa, tablas, rankings, matriz, tendencia y análisis) usa SOLO
// el delito elegido, la cobertura de la lámina y los filtros del informe.
// ───────────────────────────────────────────────────────────────────────

const MARINO = '#1f3864';
const ROJO = '#e11d1d';
const VERDE = '#2e8b57';
const LIMA = '#9bd33c';

type Item = { nombre: string; casos: number };
const capital = (t: string) => nombreCorto(t).toLowerCase().replace(/(^|[\s(/-])([a-záéíóúñ])/g, (_, a, b) => a + b.toUpperCase());

function ranking(recs: CrimeRecord[], campo: (r: CrimeRecord) => string | null | undefined, n = 5): { items: Item[]; total: number } {
  const m = new Map<string, number>();
  let total = 0;
  for (const r of recs) {
    const v = campo(r);
    if (!esValorValido(v) || /^sin |no reportad|pendiente|^n\/?a$/i.test(String(v).trim())) continue;
    const k = String(v).trim();
    m.set(k, (m.get(k) ?? 0) + 1);
    total++;
  }
  return { items: [...m].map(([nombre, casos]) => ({ nombre, casos })).sort((a, b) => b.casos - a.casos || a.nombre.localeCompare(b.nombre, 'es')).slice(0, n), total };
}

/** Tarjeta de ranking (Top 5) con barra, casos y aporte sobre el total del delito. */
function TarjetaRanking({ titulo, subtitulo, encabezado, datos, totalDelito, icono }: { titulo: string; subtitulo: string; encabezado: string; datos: { items: Item[]; total: number }; totalDelito: number; icono: React.ReactNode }) {
  const max = Math.max(1, ...datos.items.map((i) => i.casos));
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[12px] border border-[#c9d6e8] bg-white px-2.5 py-2" data-ranking={titulo}>
      <div className="flex items-start gap-2">
        <span className="mt-[1px] shrink-0" style={{ color: MARINO }}>{icono}</span>
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[13.5px] font-extrabold" style={{ color: '#0b2556' }}>{titulo}</p>
          <p className="text-[10px] text-slate-500">{subtitulo}</p>
        </div>
      </div>
      {datos.items.length === 0 ? (
        <p className="m-auto text-center text-[11.5px] text-slate-400">Sin información registrada<br />para este delito</p>
      ) : (
        <>
          <div className="mt-1.5 grid grid-cols-[1fr_36px_36px_42px] items-center gap-x-1.5 border-b border-slate-200 pb-[2px] text-[9.5px] font-bold uppercase text-slate-500">
            <span>{encabezado}</span><span /><span className="text-right">Casos</span><span className="text-right">Aporte</span>
          </div>
          <div className="flex flex-1 flex-col justify-around">
            {datos.items.map((it, i) => (
              <div key={it.nombre} className="grid grid-cols-[1fr_36px_36px_42px] items-center gap-x-1.5 text-[11.5px]">
                <span className="truncate font-semibold text-slate-700" title={it.nombre}>{capital(it.nombre)}</span>
                <span className="h-[7px] overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full" style={{ width: `${(it.casos / max) * 100}%`, background: i === 0 ? '#0b2556' : i < 2 ? '#1f4a8f' : LIMA }} /></span>
                <span className="text-right font-extrabold tabular-nums" style={{ color: '#0b2556' }}>{formatNumero(it.casos)}</span>
                <span className="text-right tabular-nums text-slate-600">{totalDelito > 0 ? `${formatDecimal((it.casos / totalDelito) * 100, 1)}%` : '—'}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Donut urbano / rural del delito ({A}). */
function TarjetaZonas({ urbano, rural, A }: { urbano: number; rural: number; A: number }) {
  const total = urbano + rural;
  const r = 38, c = 2 * Math.PI * r;
  const fr = total > 0 ? urbano / total : 0;
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[12px] border border-[#c9d6e8] bg-white px-2.5 py-2" data-zonas>
      <div className="flex items-start gap-2">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={MARINO} strokeWidth={2} aria-hidden><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" /><path d="M9 4v14M15 6v14" /></svg>
        <div className="leading-tight">
          <p className="text-[13.5px] font-extrabold" style={{ color: '#0b2556' }}>Zonas con mayor concentración</p>
          <p className="text-[10px] text-slate-500">Urbano / rural, vigencia {A}</p>
        </div>
      </div>
      {total === 0 ? <p className="m-auto text-[11.5px] text-slate-400">Sin información registrada</p> : (
        <div className="flex flex-1 items-center justify-around">
          <svg width="90" height="90" viewBox="0 0 104 104" className="shrink-0" aria-hidden>
            <circle cx="52" cy="52" r={r} fill="none" stroke={LIMA} strokeWidth="14" />
            <circle cx="52" cy="52" r={r} fill="none" stroke="#0b2556" strokeWidth="14" strokeDasharray={`${fr * c} ${c}`} transform="rotate(-90 52 52)" />
            <text x="52" y="52" textAnchor="middle" fontSize="17" fontWeight="800" fill="#0b2556">{formatNumero(total)}</text>
            <text x="52" y="66" textAnchor="middle" fontSize="9.5" fill="#64748b">casos</text>
          </svg>
          <div className="space-y-1.5 text-[11px]">
            {[{ k: 'URBANO', v: urbano, col: '#0b2556' }, { k: 'RURAL', v: rural, col: LIMA }].map((x) => (
              <div key={x.k} className="flex items-center gap-1.5">
                <span className="h-[9px] w-[9px] rounded-full" style={{ background: x.col }} />
                <span className="w-[46px] font-bold text-slate-700">{x.k}</span>
                <span className="w-[34px] text-right font-extrabold tabular-nums" style={{ color: '#0b2556' }}>{formatNumero(x.v)}</span>
                <span className="w-[38px] text-right tabular-nums text-slate-500">{formatDecimal((x.v / total) * 100, 1)}%</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Tendencia mensual — la MISMA gráfica del dashboard (TrendChart): {P} y {A}
 * en el mismo periodo evaluable (1 ene → corte de cada año), los 3 meses más
 * altos en recuadro rojo punteado y, si hay datos suficientes, la línea de
 * tendencia y la proyección calculadas con analizarTendenciaMensual.
 */
function TarjetaTendencia({ nombre, mesesP, mesesA, P, A, mesCorte, ultimoMesCompleto, totalAnioP, alto }: { nombre: string; mesesP: number[]; mesesA: number[]; P: number; A: number; mesCorte: number; ultimoMesCompleto: boolean; totalAnioP: number; alto: number }) {
  const kP = String(P), kA = String(A);
  const meses = MESES_NOMBRES.slice(0, mesCorte + 1);
  const serieA = meses.map((mes, i) => ({ mes, casos: mesesA[i] }));
  const serieP = meses.map((mes, i) => ({ mes, casos: mesesP[i] }));
  const casosA = mesesA.reduce((t, v) => t + v, 0), casosP = mesesP.reduce((t, v) => t + v, 0);
  const analisis = analizarTendenciaMensual(serieA, serieP, { casosActual: casosA, casosAnterior: casosP, variacionPct: casosP > 0 ? ((casosA - casosP) / casosP) * 100 : null, disponible: true }, totalAnioP, ultimoMesCompleto, A, P);
  const tend = new Map(analisis.serieConLineaTendencia.map((p: Record<string, any>) => [p.mes, p]));
  const datos = meses.map((mes, i) => ({ mes, [kP]: mesesP[i], [kA]: mesesA[i], _tendencia: (tend.get(mes) as any)?._tendencia ?? null, _proyeccion: (tend.get(mes) as any)?._proyeccion ?? null }));
  const colores: Record<string, string> = { [kP]: colorAnio(0, 2), [kA]: colorAnio(1, 2) };
  const conTendencia = !!analisis.tendenciaGeneral?.lineaTendencia;
  return (
    <div className="h-full overflow-hidden rounded-[12px] border border-[#c9d6e8] bg-white px-2.5 pt-1.5" data-tendencia>
      <div className="flex items-center gap-2">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={MARINO} strokeWidth={2.2} aria-hidden><path d="M4 20V10M10 20V4M16 20v-8M22 20H2" /></svg>
        <p className="text-[13.5px] font-extrabold" style={{ color: '#0b2556' }}>Tendencia Mensual — {nombre}</p>
      </div>
      <p className="text-[10px] text-slate-500">Casos por mes · mismo periodo evaluable: 1 ene – corte de cada año</p>
      <TrendChart data={datos} xKey="mes" seriesKeys={[kP, kA]} seriesColors={colores} resaltarMaximos={Math.min(3, datos.length)} mostrarLineaTendencia={conTendencia} height={alto} sinAnimacion />
    </div>
  );
}

export const LaminaMapaSeguridadDelito = forwardRef<HTMLDivElement, { datos: DatosMicrogerencia; nodo: NodoMicrogerencia; esGeneral: boolean; delito: string }>(
  function LaminaMapaSeguridadDelito({ datos, nodo, esGeneral, delito }, ref) {
    const { anioActual: A, anioAnterior: P } = datos;
    const corte = datos.fechaCorte ?? datos.actualFin;
    const mesCorte = Number(corte.split('-')[1]) - 1;
    const periodoA = datos.periodoEtiqueta ?? `Ene – ${MESES_CORTOS[mesCorte]} ${A}`;
    const periodoP = datos.comparacionEtiqueta ?? `Ene – ${MESES_CORTOS[mesCorte]} ${P}`;
    const cobertura = esGeneral ? 'MEPOY' : etiquetaUnidad(nodo, esGeneral);
    const nombre = nombreDelitoLargo(delito);
    const nombreTitulo = nombre.charAt(0) + nombre.slice(1).toLowerCase();

    const c = useMemo(() => {
      const reg = datos.registros;
      if (!reg) return null;
      const pred = esGeneral ? () => true : predicadoDeNodo(nodo);
      const f = (l: CrimeRecord[]) => l.filter((r) => r.delito === delito && pred(r));
      const completo = f(reg.completo), anterior = f(reg.anterior), actual = f(reg.actual);
      // Mismo periodo evaluable de cada año (como la Tendencia Mensual del dashboard).
      const mesesP = Array<number>(12).fill(0), mesesA = Array<number>(12).fill(0);
      for (const r of anterior) if (r.mes) mesesP[r.mes - 1]++;
      for (const r of actual) if (r.mes) mesesA[r.mes - 1]++;
      let urbano = 0, rural = 0;
      for (const r of actual) { const z = String(r.zona ?? '').toUpperCase(); if (z.startsWith('URB')) urbano++; else if (z.startsWith('RUR')) rural++; }
      return {
        totalAnio: completo.length, anterior: anterior.length, actual: actual.length, actualRecs: actual,
        barrios: rankingBarrios(datos, pred, 5, delito).map((b) => ({ nombre: b.nombre, casos: b.casos })),
        armas: ranking(actual, (r) => r.armas), modalidades: ranking(actual, (r) => r.modalidad), sitios: ranking(actual, (r) => r.claseSitio), causas: ranking(actual, (r) => r.causaLesion),
        mesesP, mesesA, urbano, rural,
      };
    }, [datos, nodo, esGeneral, delito, mesCorte]);
    const tablas = useMemo(() => tablasUnidadesMapa(datos, nodo, esGeneral, delito), [datos, nodo, esGeneral, delito]);
    // Estación / CAI: flechas con los 5 barrios más afectados (mismo ranking de la tarjeta «Barrios más afectados»),
    // en la posición que el usuario dejó en «Mapa / Georreferenciación» si los movió.
    const flechasUnidad = useMemo(() => {
      if (esGeneral) return undefined;
      const guardadas = leerPosicionesRotuloGuardadas();
      return rankingBarrios(datos, predicadoDeNodo(nodo), 5, delito)
        .filter((b) => b.lat != null && b.lon != null)
        .map((b, i) => {
          const p = guardadas[normalizarNombre(b.nombre)] ?? guardadas[normalizarNombre(nombreCorto(b.nombre))];
          return { rango: i + 1, barrio: nombreCorto(b.nombre), casos: b.casos, lat: b.lat as number, lon: b.lon as number, ...(p ? { rotuloLat: p.lat, rotuloLon: p.lon } : {}) };
        });
    }, [datos, nodo, esGeneral, delito]);
    const matriz = useMemo(() => matrizDiaHora(datos, nodo, esGeneral, delito), [datos, nodo, esGeneral, delito]);
    if (!c) return <div ref={ref} style={{ width: ANCHO, height: ALTO }} />;

    const dif = c.actual - c.anterior;
    const pct = c.anterior > 0 ? (dif / c.anterior) * 100 : null;
    const sinProyeccion = (datos.mesesSeleccionados?.length ?? 0) > 0 || /^\d/.test(periodoA);
    const dias = datos.diasHastaLaFecha ?? 0;
    const casosDia = dias > 0 ? c.actual / dias : 0;
    const proyeccion = Math.round(casosDia * 365);
    const difProy = proyeccion - c.totalAnio;
    const signoPct = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${formatDecimal(Math.abs(v), 1)} %`;

    // Análisis: solo afirmaciones respaldadas por las cifras de la lámina.
    const analisis: string[] = [];
    analisis.push(`En ${periodoA} se registran ${formatNumero(c.actual)} casos de ${nombre.toLowerCase()}: ${dif === 0 ? 'la misma cantidad que' : `${dif > 0 ? 'aumento' : 'reducción'} de ${formatNumero(Math.abs(dif))} casos${pct != null ? ` (${signoPct(pct)})` : ''} frente a`} ${periodoP} (${formatNumero(c.anterior)}).`);
    const filasT = tablas[0]?.filas ?? [];
    const mayor = [...filasT].sort((a, b) => b.actual - a.actual)[0];
    if (mayor && mayor.actual > 0) analisis.push(`${tablas[0].titulo.includes('ESTACI') ? 'La estación' : 'La unidad'} con más casos es ${mayor.nombre} (${formatNumero(mayor.actual)}${c.actual > 0 ? `, ${formatDecimal((mayor.actual / c.actual) * 100, 1)} %` : ''}).`);
    const sube = [...filasT].filter((f) => f.actual > f.anterior).sort((a, b) => (b.actual - b.anterior) - (a.actual - a.anterior))[0];
    const baja = [...filasT].filter((f) => f.actual < f.anterior).sort((a, b) => (a.actual - a.anterior) - (b.actual - b.anterior))[0];
    if (sube || baja) analisis.push([sube ? `Mayor incremento: ${sube.nombre} (+${formatNumero(sube.actual - sube.anterior)})` : '', baja ? `mayor reducción: ${baja.nombre} (${formatNumero(baja.actual - baja.anterior)})` : ''].filter(Boolean).join('; ') + '.');
    if (c.barrios.length) analisis.push(`Barrios más afectados: ${c.barrios.slice(0, 3).map((b) => `${capital(b.nombre)} (${formatNumero(b.casos)})`).join(', ')}.`);
    const caract = [c.modalidades.items[0] ? `modalidad «${capital(c.modalidades.items[0].nombre)}»` : '', c.armas.items[0] ? `arma «${capital(c.armas.items[0].nombre)}»` : '', c.sitios.items[0] ? `sitio «${capital(c.sitios.items[0].nombre)}»` : ''].filter(Boolean);
    if (caract.length) analisis.push(`Predominan: ${caract.join(', ')}.`);
    const totDia = matriz.celdas.map((f) => f.reduce((t, v) => t + v, 0));
    const totHora = Array.from({ length: 24 }, (_, h) => matriz.celdas.reduce((t, f) => t + f[h], 0));
    const dMax = totDia.indexOf(Math.max(...totDia)), hMax = totHora.indexOf(Math.max(...totHora));
    if (totDia[dMax] > 0) analisis.push(`Mayor concentración temporal: ${['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'][dMax]} (${formatNumero(totDia[dMax])} casos) y la franja de las ${String(hMax).padStart(2, '0')}:00 (${formatNumero(totHora[hMax])} casos).`);
    if (!sinProyeccion && dias > 0) analisis.push(`Con ${formatDecimal(casosDia, 1)} casos por día, ${A} cerraría con cerca de ${formatNumero(proyeccion)} casos, ${difProy === 0 ? 'igual que' : `${formatNumero(Math.abs(difProy))} ${difProy > 0 ? 'más' : 'menos'} que`} ${P} completo (${formatNumero(c.totalAnio)}).`);

    const kpi = (titulo: string, v: number, fondo: string, color = '#fff') => (
      <div className="flex w-[128px] flex-col items-center justify-center rounded-[12px]" style={{ background: fondo, border: '2px solid #102D54', color }}>
        <p className="text-[14px] font-bold leading-none">{titulo}</p>
        <p className="mt-1 text-[27px] font-extrabold leading-none">{formatNumero(v)}</p>
        <p className="mt-[3px] text-[11.5px] font-bold leading-none">Casos</p>
      </div>
    );
    // Rejilla: márgenes de 12 px, separación de 8 px y todo termina antes del pie (58 px).
    const M = 12, G = 8, FIN = ALTO - 58 - 10;
    const xR = 998, wR = ANCHO - xR - M;
    const yMatriz = 642;
    const ALTO_CARDS = 304;
    // Análisis más compacto abajo a la derecha; la tendencia gana ese alto.
    const ALTO_ANALISIS = 168;
    const yAnalisis = FIN - ALTO_ANALISIS;
    const altoTend = yAnalisis - G - (110 + ALTO_CARDS + G);
    const [anioC, mesC, diaC] = corte.split('-').map(Number);
    const ultimoMesCompleto = new Date(anioC, mesC, 0).getDate() === diaC;
    const R = 210; // radio del círculo del mapa
    const xT = 566, wT = xR - G - xT;
    // Círculo centrado en su espacio: entre el margen izquierdo y las tablas, y entre los KPI y la matriz.
    const CXm = Math.round((M + xT - G) / 2), CYm = Math.round((194 + yMatriz - G) / 2);
    // Estaciones arriba (alto según sus filas) y CAI debajo con el resto, hasta la matriz.
    const tA = 194, finT = yMatriz - G;
    const hT0 = tablas.length === 2 ? Math.min(200, 100 + tablas[0].filas.length * 20) : finT - tA;
    // Estación / CAI con pocas filas: el cuadro a su medida y, debajo, las zonas de atención con más casos.
    const zonas = !esGeneral ? topZonasMapa(datos, nodo, delito).slice(0, 5) : [];
    // Siempre se reservan ~170 px para las zonas (antes, con 6 CAI como la Est. Sur, el cuadro
    // de CAI ocupaba el espacio y las zonas no cabían): el cuadro se ajusta a lo que quede.
    const ALTO_ZONAS = 170;
    const altoUnico = zonas.length ? Math.min(finT - tA - G - ALTO_ZONAS, 120 + (tablas[0]?.filas.length ?? 0) * 30) : finT - tA;
    const cajasT = tablas.length === 2 ? [{ top: tA, alto: hT0 }, { top: tA + hT0 + 8, alto: finT - tA - hT0 - 8 }] : [{ top: tA, alto: altoUnico }];
    const yZonasT = tA + altoUnico + 8;

    return (
      <div ref={ref} data-informe-microgerencia data-lamina-mapa-delito={delito} className="relative overflow-hidden" style={{ width: ANCHO, height: ALTO, background: '#ffffff', fontFamily: FUENTE, color: '#1f2937' }}>
        <EncabezadoLamina
          titulo={`MAPA DE SEGURIDAD DEL TERRITORIO – ${nombre}`} tituloCompleto={{ blanco: 'MAPA DE SEGURIDAD DEL TERRITORIO –', lima: nombre, colorLima: '#ffe14a' }}
          periodo={periodoA} comparacion={periodoP} corte={corte} cobertura={cobertura} fuente="ANDES"
        />

        {/* KPI */}
        <div className="absolute flex items-stretch gap-[8px]" style={{ left: M, top: 110, height: 76 }} data-kpi-delito>
          {kpi(`Total ${P}`, c.totalAnio, 'linear-gradient(180deg,#9aa0a6,#5f656b)')}
          {kpi(`${P}`, c.anterior, '#ffffff', '#102D54')}
          {kpi(`${A}`, c.actual, fondoSegunVariacion(dif))}
          <div className="flex w-[206px] items-center rounded-[12px] bg-white" style={{ border: '2px solid #102D54' }}>
            <div className="flex-1 text-center">
              <p className="text-[29px] font-extrabold leading-none" style={{ color: dif > 0 ? ROJO : VERDE }}>{dif > 0 ? '+' : ''}{formatNumero(dif)}</p>
              <p className="mt-1 text-[13px] font-bold leading-none" style={{ color: MARINO }}>Diferencia</p>
            </div>
            <span className="h-[46px] w-[2px]" style={{ background: MARINO }} />
            <div className="w-[96px] text-center">
              <p className="text-[24px] font-extrabold leading-none" style={{ color: dif > 0 ? ROJO : VERDE }}>{pct == null ? 'N/A' : signoPct(pct)}</p>
              <p className="mt-1 text-[13px] font-bold leading-none" style={{ color: MARINO }}>Variación</p>
            </div>
          </div>
          <div className="flex w-[322px] items-center rounded-[12px] px-2" style={{ background: 'linear-gradient(180deg,#e3edf9,#b9cfee)', border: '2px solid #102D54', color: MARINO }}>
            <div className="w-[86px] shrink-0 text-center">
              <p className="text-[12.5px] font-extrabold leading-none">Proyección Anual</p>
              <p className="mt-1 text-[24px] font-extrabold leading-none">{sinProyeccion ? 'N/A' : formatDecimal(casosDia, casosDia < 10 ? 1 : 0)}</p>
              <p className="mt-[2px] text-[10.5px] font-bold leading-none">Casos x Día</p>
            </div>
            <span className="mx-1.5 h-[48px] w-[2px]" style={{ background: MARINO }} />
            <div className="flex-1 text-[14px] font-bold leading-[1.3]">
              <p>{A} = <span className="text-[19px] font-extrabold" style={{ color: ROJO }}>{sinProyeccion ? 'N/A' : formatNumero(proyeccion)}</span></p>
              <p>{P} = <span className="text-[19px] font-extrabold">{formatNumero(c.totalAnio)}</span></p>
            </div>
            <span className="mx-1.5 h-[48px] w-[2px]" style={{ background: MARINO }} />
            <div className="w-[64px] text-center">
              <p className="text-[21px] font-extrabold leading-none" style={{ color: !sinProyeccion && difProy > 0 ? ROJO : MARINO }}>{sinProyeccion ? 'N/A' : `${difProy > 0 ? '+' : ''}${formatNumero(difProy)}`}</p>
              <p className="mt-1 text-[10.5px] font-bold leading-none">Dif. Vs {P}</p>
            </div>
          </div>
        </div>

        {/* Mapa: círculo limpio, sin líneas ni conectores */}
        <div className="absolute overflow-hidden rounded-full bg-white" style={{ left: CXm - R, top: CYm - R, width: R * 2, height: R * 2, border: '3px solid #2e5d8a', boxShadow: '0 0 0 7px #e3e7ec' }} data-mapa-circulo>
          {esGeneral ? (
            <MapaSeguridadGeneral datos={datos} delitos={[delito]} solo={delito} />
          ) : (
            <>
              <div className="absolute" style={{ left: 34, top: 52, width: R * 2 - 68, height: R * 2 - 90 }}>
                <MapaCobertura fuente="delictividad" nodo={nodo} esGeneral={false} delitos={[delito]} barrios={[]} inicio={datos.actualInicio} fin={datos.actualFin} aspecto={(R * 2 - 68) / (R * 2 - 90)} transparente flechas={flechasUnidad} escalaFlechas={1.9} />
              </div>
              <p className="absolute left-0 w-full text-center text-[21px] font-extrabold" style={{ top: 18, color: VERDE }}>{nombreCorto(cobertura)}</p>
            </>
          )}
        </div>

        {/* Comportamiento por estación / CAI */}
        {tablas.map((t, k) => (
          <TablaUnidades key={t.titulo} {...t} total={t.total ?? { completo: c.totalAnio, anterior: c.anterior, actual: c.actual }} P={P} A={A} left={xT} ancho={wT} top={cajasT[k].top} alto={cajasT[k].alto} compacto />
        ))}

        {zonas.length > 0 && tablas.length < 2 && (
          <div className="absolute" style={{ left: xT, top: yZonasT, width: wT, height: finT - yZonasT }}>
            <TarjetaRanking titulo="Zonas de atención con más casos" subtitulo={`Top 5, vigencia ${A}`} encabezado="Zona" datos={{ items: zonas, total: c.actual }} totalDelito={c.actual} icono={<IconoEdificio size={18} />} />
          </div>
        )}

        {/* Componentes de análisis */}
        <div className="absolute grid grid-cols-3 grid-rows-2" style={{ left: xR, top: 110, width: wR, height: ALTO_CARDS, gap: G }}>
          <TarjetaRanking titulo="Barrios más afectados" subtitulo={`Top 5, vigencia ${A}`} encabezado="Barrio" datos={{ items: c.barrios, total: c.actual }} totalDelito={c.actual} icono={<IconoEdificio size={18} />} />
          <TarjetaRanking titulo="Armas empleadas" subtitulo={`Top 5, vigencia ${A}`} encabezado="Arma" datos={c.armas} totalDelito={c.actual} icono={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden><path d="M3 21l7-7M14 4l6 6-8 8-6-6z" /></svg>} />
          <TarjetaRanking titulo="Modalidades principales" subtitulo={`Top 5, vigencia ${A}`} encabezado="Modalidad" datos={c.modalidades} totalDelito={c.actual} icono={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden><circle cx="12" cy="13" r="8" /><path d="M12 9v4l3 2M9 2h6" /></svg>} />
          <TarjetaRanking titulo="Clase de sitio" subtitulo={`Top 5, vigencia ${A}`} encabezado="Clase" datos={c.sitios} totalDelito={c.actual} icono={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden><rect x="4" y="3" width="16" height="18" rx="1" /><path d="M8 7h2M14 7h2M8 11h2M14 11h2M8 15h2M14 15h2" /></svg>} />
          <TarjetaRanking titulo="Causa de lesión" subtitulo={`Top 5, vigencia ${A}`} encabezado="Causa" datos={c.causas} totalDelito={c.actual} icono={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} aria-hidden><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></svg>} />
          <TarjetaZonas urbano={c.urbano} rural={c.rural} A={A} />
        </div>
        <div className="absolute" style={{ left: xR, top: 110 + ALTO_CARDS + G, width: wR, height: altoTend }}>
          <TarjetaTendencia nombre={nombreTitulo} mesesP={c.mesesP} mesesA={c.mesesA} P={P} A={A} mesCorte={mesCorte} ultimoMesCompleto={ultimoMesCompleto} totalAnioP={c.totalAnio} alto={altoTend - 44} />
        </div>

        {/* Matriz de calor (abajo a la izquierda) */}
        <MatrizCalor celdas={matriz.celdas} A={A} caja={{ left: M, top: yMatriz, width: xR - G - M, height: FIN - yMatriz }} />

        {/* Análisis descriptivo general (abajo a la derecha) */}
        <div className="absolute overflow-hidden rounded-[14px] bg-white" style={{ left: xR, top: yAnalisis, width: wR, height: ALTO_ANALISIS, border: '2px solid #1f3864' }} data-analisis-delito>
          <div className="flex items-center gap-2 px-3 text-white" style={{ height: 28, background: 'linear-gradient(90deg, #0c2350, #1f3864)' }}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2} aria-hidden><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h4" /></svg>
            <p className="text-[14.5px] font-extrabold">Análisis descriptivo general</p>
          </div>
          <ul className="space-y-[2px] px-3 py-1 text-[11px] leading-[1.22] text-slate-800">
            {analisis.map((t, i) => <li key={i} className="flex gap-2"><span className="mt-[5px] h-[6px] w-[6px] shrink-0 rounded-full" style={{ background: LIMA }} />{t}</li>)}
          </ul>
        </div>
        <PieLamina fuente="ANDES" nota="Información preliminar sujeta a validación y depuración." />
      </div>
    );
  },
);
