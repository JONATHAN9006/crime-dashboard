import { ArrowBigDown, ArrowBigUp, Equal, MapPin, ShieldCheck, Target } from 'lucide-react';
import { formatDecimal, formatNumero } from '../../utils/aggregations';

/** Datos de un ámbito (MEPOY o zona) para la tarjeta de impacto. */
export interface AmbitoImpacto {
  /** Casos del periodo anterior y posterior a la desarticulación. */
  antes: number;
  despues: number;
  /** ((después − antes) / antes) × 100; null = no evaluable. */
  variacion: number | null;
  /** Motivo cuando no es evaluable. */
  causa: string | null;
}

export type Conclusion =
  | 'SÍ SE EVIDENCIA REDUCCIÓN EN AMBOS ÁMBITOS'
  | 'REDUCCIÓN EN MEPOY, SIN REDUCCIÓN EN LA ZONA'
  | 'REDUCCIÓN EN LA ZONA, SIN REDUCCIÓN EN MEPOY'
  | 'NO SE EVIDENCIA REDUCCIÓN'
  | 'NO EVALUABLE';

/** Variación % según la fórmula pedida; null si el valor anterior es cero. */
export function variacionPct(antes: number, despues: number): number | null {
  return antes > 0 ? ((despues - antes) / antes) * 100 : null;
}

type Sentido = 'reduccion' | 'aumento' | 'igual' | 'ne';
export function sentido(a: AmbitoImpacto | null): Sentido {
  if (!a || a.variacion == null) return 'ne';
  return a.variacion < 0 ? 'reduccion' : a.variacion > 0 ? 'aumento' : 'igual';
}

/** Conclusión: solo se habla de reducción cuando la variación es negativa. */
export function concluir(m: AmbitoImpacto | null, z: AmbitoImpacto | null): Conclusion {
  const sm = sentido(m), sz = sentido(z);
  if (sm === 'ne' || sz === 'ne') return 'NO EVALUABLE';
  if (sm === 'reduccion' && sz === 'reduccion') return 'SÍ SE EVIDENCIA REDUCCIÓN EN AMBOS ÁMBITOS';
  if (sm === 'reduccion') return 'REDUCCIÓN EN MEPOY, SIN REDUCCIÓN EN LA ZONA';
  if (sz === 'reduccion') return 'REDUCCIÓN EN LA ZONA, SIN REDUCCIÓN EN MEPOY';
  return 'NO SE EVIDENCIA REDUCCIÓN';
}

const TONO = {
  reduccion: { borde: 'border-emerald-300', fondo: 'bg-emerald-50', num: 'text-emerald-600', chip: 'bg-emerald-600 text-white', texto: 'Reducción', Icono: ArrowBigDown },
  aumento: { borde: 'border-rose-300', fondo: 'bg-rose-50', num: 'text-rose-600', chip: 'bg-rose-600 text-white', texto: 'Aumento', Icono: ArrowBigUp },
  igual: { borde: 'border-slate-300', fondo: 'bg-slate-50', num: 'text-slate-600', chip: 'bg-slate-500 text-white', texto: 'Sin variación', Icono: Equal },
  ne: { borde: 'border-slate-300', fondo: 'bg-slate-50', num: 'text-slate-400', chip: 'bg-slate-400 text-white', texto: 'No evaluable', Icono: Equal },
} as const;

function Tarjeta({ titulo, subtitulo, icono, a }: { titulo: string; subtitulo: string; icono: React.ReactNode; a: AmbitoImpacto | null }) {
  const s = sentido(a);
  const t = TONO[s];
  return (
    <div className={`flex min-w-0 flex-col overflow-hidden rounded-xl border-2 ${t.borde} bg-white shadow-sm`}>
      <div className="flex items-center gap-1.5 bg-gradient-to-r from-[#0b1f3f] to-[#123a6b] px-2 py-1.5 text-white">
        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-[#18c0b4]/25 text-[#5ff0e3]">{icono}</span>
        <div className="min-w-0 text-left leading-tight">
          <p className="whitespace-nowrap text-[10px] font-extrabold uppercase tracking-wide">{titulo}</p>
          <p className="truncate text-[9.5px] text-sky-100/80">{subtitulo}</p>
        </div>
      </div>
      <div className={`flex flex-1 flex-col items-center justify-center gap-1 px-1.5 py-2 ${t.fondo}`}>
        <div className={`flex items-center gap-0.5 ${t.num}`}>
          {s !== 'ne' && <t.Icono size={22} fill="currentColor" className="shrink-0" />}
          <span className="text-[23px] font-black leading-none tracking-tight">
            {a?.variacion != null ? `${a.variacion > 0 ? '+' : ''}${formatDecimal(a.variacion, 1)}%` : '—'}
          </span>
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wide ${t.chip}`}>{t.texto}</span>
        <p className="text-[10px] leading-tight text-slate-500">
          {a == null ? 'Sin información' : s === 'ne' ? (a.causa ?? 'Sin información') : <>Antes <b className="text-[#102746]">{formatNumero(a.antes)}</b> → Después <b className={t.num}>{formatNumero(a.despues)}</b></>}
        </p>
      </div>
    </div>
  );
}

/**
 * Columna IMPACTO EN REDUCCIÓN (MACRI): variación % del delito en la MEPOY y
 * en la zona de injerencia (antes vs. después de la desarticulación) y la
 * conclusión. Describe el comportamiento observado; no atribuye causalidad.
 */
export function ImpactoMacri({ mepoy, zona, zonaTexto, periodo, motivo }: {
  mepoy: AmbitoImpacto | null; zona: AmbitoImpacto | null; zonaTexto: string; periodo: string | null; motivo: string | null;
}) {
  const c: Conclusion = motivo ? 'NO EVALUABLE' : concluir(mepoy, zona);
  const franja = c === 'SÍ SE EVIDENCIA REDUCCIÓN EN AMBOS ÁMBITOS' ? 'from-emerald-600 to-emerald-500 text-white'
    : c === 'NO SE EVIDENCIA REDUCCIÓN' ? 'from-rose-600 to-rose-500 text-white'
      : c === 'NO EVALUABLE' ? 'from-slate-400 to-slate-400 text-white'
        : 'from-[#0f5f8f] to-[#159a9c] text-white';
  return (
    <div className="w-[300px] text-center" data-efectividad={c}>
      <div className="grid grid-cols-2 gap-1.5">
        <Tarjeta titulo="MEPOY general" subtitulo="Toda la jurisdicción" icono={<Target size={12} />} a={motivo ? null : mepoy} />
        <Tarjeta titulo="Zona injerencia" subtitulo={zonaTexto} icono={<MapPin size={12} />} a={motivo ? null : zona} />
      </div>
      <div className={`mt-1.5 flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r px-2 py-1.5 shadow-sm ${franja}`} title="Comportamiento observado del delito; no demuestra por sí solo que la desarticulación sea la causa.">
        <ShieldCheck size={15} className="shrink-0 opacity-90" />
        <p className="text-[11px] font-extrabold leading-tight tracking-wide">{c}</p>
      </div>
      <p className="mt-0.5 text-[9.5px] leading-tight text-slate-500">{motivo ? motivo : periodo}</p>
    </div>
  );
}
