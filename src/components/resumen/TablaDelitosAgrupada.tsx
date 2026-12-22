import { formatDecimal, formatNumero } from '../../utils/aggregations';
import { ArrowDown, ArrowUp, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { VariacionPct, claseDif } from './ComparativoComun';

// Comparativo de delitos: cada delito en su propia fila (sin agrupaciones),
// con los nombres y el orden institucional (Homicidio, Lesiones,
// Feminicidios, hurtos, secuestros, Delitos sexuales, Extorsión…). Sin
// Hurto a celular, bicicletas, cable ni acciones subversivas (a pedido).

export interface CifraDelito { key: string; anterior: number; actual: number; totalAnterior?: number }
interface FilaT { etiqueta: string; anterior: number; actual: number; totalAnterior: number }
interface Seccion {
  titulo?: string; filas: FilaT[];
  // Solo en la vista por tendencia (una estación elegida): texto del
  // subtotal, nota bajo el título y color del bloque.
  etiquetaTotal?: string; nota?: string; tono?: 'rojo' | 'verde' | 'gris';
}

const norm = (s: string) => (s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
type Regla = [RegExp, string];
const SUELTAS_ARRIBA: Regla[] = [
  [/^HOMICIDIO$/, 'Homicidio doloso o intencional'],
  [/^L\.?\s*PERSONALES$|^LESIONES PERSONALES$/, 'Lesiones personales'],
  [/FEMINICID/, 'Feminicidios'],
];
const HURTO: Regla[] = [
  [/^H\.?\s*PERSONAS$/, 'Hurto a personas'],
  [/^H\.?\s*RESIDENCIAS$/, 'Hurto a residencias'],
  [/^H\.?\s*COMERCIO$/, 'Hurto a comercio'],
  [/^H\.?\s*AUTOMOTORES$/, 'Hurto a automotores'],
  [/^H\.?\s*MOTOS$/, 'Hurto a motocicletas'],
  [/FINANCIERA|BANCO/, 'Hurto a entidades financieras'],
  [/SEMOVIENTE|ABIGEATO|GANADO/, 'Hurto a semovientes'],
];
const SECUESTRO: Regla[] = [
  [/^SECUESTRO SIMPLE$/, 'Secuestro simple'],
  [/^SECUESTRO EXTORSIVO$/, 'Secuestro extorsivo'],
];
const SUELTAS_ABAJO: Regla[] = [
  [/^DELITOS SEXUALES$/, 'Delitos sexuales'],
  [/^EXTORSION$/, 'Extorsión'],
  [/PIRATERIA/, 'Piratería'],
  [/^TERRORISMO$/, 'Terrorismo'],
  [/^V\.?\s*INTRAFAMILIAR$|VIOLENCIA INTRAFAMILIAR/, 'Violencia intrafamiliar'],
];
// Fuera de la tabla (a pedido) y los que MEPOY no mide.
const EXCLUIDOS = /CELULAR|BICICLETA|CABLE|SUBVERSIV|EN AT$|\bAT$/;

export function construirTablaDelitos(cifras: CifraDelito[], soloConDatos = false): Seccion[] {
  const usados = new Set<string>();
  const tomar = (reglas: Regla[]): FilaT[] => reglas.map(([re, etiqueta]) => {
    const encontrados = cifras.filter((c) => !usados.has(c.key) && re.test(norm(c.key)));
    encontrados.forEach((c) => usados.add(c.key));
    return {
      etiqueta,
      anterior: encontrados.reduce((a, c) => a + c.anterior, 0),
      actual: encontrados.reduce((a, c) => a + c.actual, 0),
      totalAnterior: encontrados.reduce((a, c) => a + (c.totalAnterior ?? 0), 0),
      existe: encontrados.length > 0,
    };
  }).filter((f) => f.existe || (!soloConDatos && f.etiqueta !== 'Feminicidios')).map(({ etiqueta, anterior, actual, totalAnterior }) => ({ etiqueta, anterior, actual, totalAnterior }));
  cifras.filter((c) => EXCLUIDOS.test(norm(c.key))).forEach((c) => usados.add(c.key));
  const arriba = tomar(SUELTAS_ARRIBA);
  const hurto = tomar(HURTO);
  const secuestro = tomar(SECUESTRO);
  const abajo = tomar(SUELTAS_ABAJO);
  // Cualquier otro delito que traiga la base (sin inventar ni perder nada).
  const otros = cifras.filter((c) => !usados.has(c.key)).map((c) => ({ etiqueta: c.key, anterior: c.anterior, actual: c.actual, totalAnterior: c.totalAnterior ?? 0 }));
  return [
    { filas: arriba },
    { titulo: 'Modalidades de hurto', filas: hurto },
    { titulo: 'Modalidades de secuestro', filas: secuestro },
    { filas: [...abajo, ...otros] },
  ].filter((s) => s.filas.length > 0);
}

/**
 * Filas de la tabla «Comparativo de delitos»: CADA delito en su propia fila,
 * sin agrupaciones (antes: «Modalidades de hurto / de secuestro» con
 * subtotales). Mismas cifras de siempre — solo cambia cómo se muestran:
 *  · Sin filtro: orden institucional (homicidio, lesiones, hurtos…).
 *  · «Aumento»: solo DIF > 0, de mayor a menor incremento.
 *  · «Disminución»: solo DIF < 0, de la mayor reducción a la menor.
 *  · Ambos: primero los aumentos y luego las disminuciones.
 * Cada delito aparece UNA sola vez (las variantes de nombre de la base se
 * suman bajo su nombre institucional).
 */
export function construirFilasDelitos(cifras: CifraDelito[], opciones: { aumento: boolean; disminucion: boolean; porTendencia?: boolean; soloSeleccionados?: boolean }): FilaT[] {
  // soloSeleccionados: hay delitos elegidos en el filtro principal → solo
  // esos (sin agregar en cero el resto de la lista institucional).
  const { aumento, disminucion, porTendencia = false, soloSeleccionados = false } = opciones;
  const filtrando = aumento || disminucion;
  const todas = construirTablaDelitos(cifras, filtrando || porTendencia || soloSeleccionados).flatMap((s) => s.filas);
  const unicas = new Map<string, FilaT>();
  for (const f of todas) {
    const previa = unicas.get(f.etiqueta);
    if (previa) { previa.anterior += f.anterior; previa.actual += f.actual; previa.totalAnterior += f.totalAnterior; }
    else unicas.set(f.etiqueta, { ...f });
  }
  const filas = [...unicas.values()].filter((f) => !porTendencia || f.anterior + f.actual > 0);
  const dif = (f: FilaT) => f.actual - f.anterior;
  const suben = filas.filter((f) => dif(f) > 0).sort((a, b) => dif(b) - dif(a) || b.actual - a.actual);
  const bajan = filas.filter((f) => dif(f) < 0).sort((a, b) => dif(a) - dif(b) || b.actual - a.actual);
  if (filtrando) return [...(aumento ? suben : []), ...(disminucion ? bajan : [])];
  if (porTendencia) return [...suben, ...bajan, ...filas.filter((f) => dif(f) === 0).sort((a, b) => b.actual - a.actual)];
  return filas;
}

/** Variación % = DIF ÷ casos del año anterior × 100; sin casos el año anterior, no se puede calcular. */
function VariacionDelito({ anterior, actual, negrita = false }: { anterior: number; actual: number; negrita?: boolean }) {
  if (anterior === 0) {
    return <span title={`Sin casos en el año anterior: la variación porcentual no se puede calcular${actual > 0 ? ` (${formatNumero(actual)} casos nuevos)` : ''}`} className="inline-flex items-center justify-end whitespace-nowrap rounded-md bg-slate-100 px-1.5 py-[2px] text-[11px] font-bold text-slate-500 @min-[620px]:text-[12px]">No calculable</span>;
  }
  return <VariacionPct anterior={anterior} actual={actual} subirEsBueno={false} negrita={negrita} compacta />;
}

function IconoTendencia({ dif }: { dif: number }) {
  const clase = dif > 0 ? 'bg-rose-100 text-rose-600' : dif < 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400';
  return (
    <span aria-label={dif > 0 ? 'Aumenta' : dif < 0 ? 'Disminuye' : 'Sin variación'} className={`inline-grid h-6 w-6 shrink-0 place-items-center rounded-md ${clase}`}>
      {dif > 0 ? <ArrowUp size={15} strokeWidth={3} /> : dif < 0 ? <ArrowDown size={15} strokeWidth={3} /> : <Minus size={14} strokeWidth={3} />}
    </span>
  );
}

export function TablaDelitosAgrupada({ filas, anioAnterior, anioActual, mostrarAporte, aumento = false, disminucion = false }: {
  filas: FilaT[]; anioAnterior: number; anioActual: number; mostrarAporte: boolean; aumento?: boolean; disminucion?: boolean;
}) {
  // Total general = SOLO las filas que se ven (sin subtotales que duplicar).
  const granAnt = filas.reduce((a, f) => a + f.anterior, 0);
  const granAct = filas.reduce((a, f) => a + f.actual, 0);
  const granTot = filas.reduce((a, f) => a + f.totalAnterior, 0);
  const aporte = (n: number) => (mostrarAporte ? <span className="block whitespace-nowrap text-[11px] @min-[620px]:text-[11.5px] font-semibold text-[#1d4ed8]">{granAct > 0 ? `${formatDecimal((n / granAct) * 100, 1)}%` : '—'}<span className="hidden @min-[620px]:inline"> aporte</span></span> : null);
  const fmtDif = (n: number) => `${n > 0 ? '+' : ''}${formatNumero(n)}`;
  const celda = 'border-b border-slate-200 px-1.5 @min-[620px]:px-2.5 py-[7px]';
  const nSuben = filas.filter((f) => f.actual > f.anterior).length;
  const nBajan = filas.filter((f) => f.actual < f.anterior).length;
  return (
    <div className="@container">
      {(aumento || disminucion) && (
        <div className="mb-2 flex flex-wrap gap-2 text-[12.5px] font-semibold @min-[620px]:text-[13.5px]">
          {aumento && <span className="inline-flex items-center gap-1.5 rounded-md bg-rose-50 px-2.5 py-1 text-[#10233f]"><TrendingUp size={15} className="text-rose-600" strokeWidth={2.6} /> Delitos con incremento en el periodo: {nSuben}</span>}
          {disminucion && <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2.5 py-1 text-[#10233f]"><TrendingDown size={15} className="text-emerald-700" strokeWidth={2.6} /> Delitos con disminución en el periodo: {nBajan}</span>}
        </div>
      )}
      <div className="overflow-x-auto">
      <table className="w-full min-w-[460px] table-auto border-separate border-spacing-0 text-[13.5px] @min-[620px]:text-[15px]">
        <thead>
          <tr className="text-white">
            <th className="rounded-tl-md bg-[#10233f] px-3 py-2 text-left text-[13px] font-bold uppercase @min-[620px]:text-[14px]">Tipo de delito</th>
            <th title={`Total del año ${anioAnterior} completo`} className="bg-[#1e3a5f] px-1.5 py-2 text-right text-[12px] font-bold uppercase leading-tight @min-[620px]:px-2.5 @min-[620px]:text-[13px]">Total<span className="block">{anioAnterior}</span></th>
            <th title={`Casos de ${anioAnterior} hasta la fecha de corte`} className="bg-[#10233f] px-1.5 py-2 text-right text-[13px] font-bold leading-tight @min-[620px]:px-2.5 @min-[620px]:text-[14px]">{anioAnterior}<span className="block whitespace-nowrap text-[11px] font-semibold text-white/80">(a la fecha)</span></th>
            <th title={`Casos de ${anioActual} hasta la misma fecha de corte`} className="bg-[#10233f] px-1.5 py-2 text-right text-[13px] font-bold leading-tight @min-[620px]:px-2.5 @min-[620px]:text-[14px]">{anioActual}<span className="block whitespace-nowrap text-[11px] font-semibold text-white/80">(a la fecha)</span></th>
            <th title={`${anioActual} menos ${anioAnterior}`} className="bg-[#10233f] px-1.5 py-2 text-right text-[12px] font-bold uppercase leading-tight @min-[620px]:px-2.5 @min-[620px]:text-[13px]">Variación<span className="block">dif.</span></th>
            <th title={`(Dif. ÷ casos ${anioAnterior}) × 100`} className="rounded-tr-md bg-[#10233f] px-1.5 py-2 text-right text-[12px] font-bold uppercase leading-tight @min-[620px]:px-2.5 @min-[620px]:text-[13px]">Variación<span className="block">%</span></th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={f.etiqueta} className={i % 2 === 1 ? 'bg-slate-50' : 'bg-white'} data-fila-delito={f.etiqueta}>
              <td className={`${celda} text-left`}>
                <span className="flex items-center gap-2">
                  <IconoTendencia dif={f.actual - f.anterior} />
                  <span className="text-[12.5px] font-semibold uppercase text-[#10233f] @min-[620px]:text-[14.5px]">{f.etiqueta}</span>
                </span>
              </td>
              <td className={`${celda} text-right tabular-nums text-slate-500`}>{formatNumero(f.totalAnterior)}</td>
              <td className={`${celda} text-right tabular-nums text-slate-700`}>{formatNumero(f.anterior)}</td>
              <td className={`${celda} text-right tabular-nums text-slate-700`}>{formatNumero(f.actual)}{aporte(f.actual)}</td>
              <td className={`${celda} whitespace-nowrap text-right font-bold tabular-nums ${claseDif(f.actual - f.anterior, false)}`}>{fmtDif(f.actual - f.anterior)}</td>
              <td className={`${celda} whitespace-nowrap text-right text-[12.5px] @min-[620px]:text-[13.5px]`}><VariacionDelito anterior={f.anterior} actual={f.actual} /></td>
            </tr>
          ))}
          <tr className="bg-[#10233f] font-bold text-white">
            <td className="rounded-bl-md px-3 py-2 text-left text-[13px] uppercase @min-[620px]:text-[14.5px]">Total general</td>
            <td className="px-1.5 py-2 text-right tabular-nums text-white/80 @min-[620px]:px-2.5">{formatNumero(granTot)}</td>
            <td className="px-1.5 py-2 text-right tabular-nums @min-[620px]:px-2.5">{formatNumero(granAnt)}</td>
            <td className="px-1.5 py-2 text-right tabular-nums @min-[620px]:px-2.5">{formatNumero(granAct)}</td>
            <td className="whitespace-nowrap px-1.5 py-2 text-right tabular-nums @min-[620px]:px-2.5">{fmtDif(granAct - granAnt)}</td>
            <td className="whitespace-nowrap rounded-br-md px-1.5 py-2 text-right text-[12.5px] @min-[620px]:px-2.5 @min-[620px]:text-[13.5px]"><VariacionDelito anterior={granAnt} actual={granAct} negrita /></td>
          </tr>
        </tbody>
      </table>
      </div>
    </div>
  );
}
