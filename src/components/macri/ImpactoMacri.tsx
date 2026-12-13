import { AlertTriangle, ArrowBigDown, ArrowBigUp, Ban, Clock, Equal, HelpCircle, MapPin, ShieldCheck, Target } from 'lucide-react';
import type { EstadoOperacion } from '../../data/macriStorage';
import { formatDecimal, formatNumero } from '../../utils/aggregations';

/** Datos de un ámbito (MEPOY o zona) para la tarjeta de impacto. */
export interface AmbitoImpacto {
  /** Casos aportados por la estructura. */
  aporte: number;
  /** Casos del delito en el año (1 ene → corte). */
  total: number;
  /** Casos del delito en el mismo periodo del año anterior. */
  anterior: number;
  /** Año actual / anterior (para las etiquetas). */
  anio: number;
}

export type Conclusion =
  | 'SÍ SE EVIDENCIA REDUCCIÓN EN AMBOS ÁMBITOS'
  | 'REDUCCIÓN EN MEPOY, SIN REDUCCIÓN EN LA ZONA'
  | 'REDUCCIÓN EN LA ZONA, SIN REDUCCIÓN EN MEPOY'
  | 'NO SE EVIDENCIA REDUCCIÓN'
  | 'NO EVALUABLE';

/**
 * Situación de la operación para el impacto. Solo una operación EJECUTADA se
 * evalúa (cálculo de siempre); las demás no son «sin reducción»: no hubo
 * intervención que permita evaluar el impacto.
 */
export type SituacionOperacion = EstadoOperacion | 'SIN_REGISTRO';

const NO_EVALUADA: Record<Exclude<SituacionOperacion, 'EJECUTADA'>, { titulo: string; sub: string; explicacion: string; caja: string; aviso: string; Icono: typeof Ban }> = {
  NO_EJECUTADA: {
    titulo: 'OPERACIÓN NO EJECUTADA', sub: 'Sin evaluación de impacto delictivo',
    explicacion: 'La operación de desarticulación no se realizó; por tanto, no es posible evaluar su impacto en el comportamiento delictivo.',
    caja: 'border-amber-300 bg-amber-50', aviso: 'bg-amber-500 text-white', Icono: AlertTriangle,
  },
  CANCELADA: {
    titulo: 'OPERACIÓN CANCELADA', sub: 'Sin evaluación de impacto delictivo',
    explicacion: 'La operación de desarticulación fue cancelada; por tanto, no es posible evaluar su impacto en el comportamiento delictivo.',
    caja: 'border-slate-300 bg-slate-50', aviso: 'bg-slate-600 text-white', Icono: Ban,
  },
  PENDIENTE: {
    titulo: 'OPERACIÓN PENDIENTE', sub: 'Impacto aún no evaluable',
    explicacion: 'La operación de desarticulación todavía no se ha realizado; el impacto se evaluará cuando se registre como ejecutada.',
    caja: 'border-sky-200 bg-sky-50', aviso: 'bg-[#0f5f8f] text-white', Icono: Clock,
  },
  SIN_REGISTRO: {
    titulo: 'INFORMACIÓN INSUFICIENTE', sub: 'Registre el estado de la operación',
    explicacion: 'No hay fecha de desarticulación ni estado de la operación registrados; no se asume que la estructura fue desarticulada.',
    caja: 'border-slate-200 bg-slate-50', aviso: 'bg-slate-400 text-white', Icono: HelpCircle,
  },
};

/** Texto de resultado para tablas y Excel, según la situación de la operación. */
export function resultadoOperacion(op: SituacionOperacion, m: AmbitoImpacto | null, z: AmbitoImpacto | null): string {
  return op === 'EJECUTADA' ? concluir(m, z) : `${NO_EVALUADA[op].titulo} — NO EVALUABLE`;
}

/** Variación % = ((actual − anterior) / anterior) × 100; null si el anterior es cero. */
export function variacionPct(anterior: number, actual: number): number | null {
  return anterior > 0 ? ((actual - anterior) / anterior) * 100 : null;
}

type Sentido = 'reduccion' | 'aumento' | 'igual' | 'ne';
export function sentido(a: AmbitoImpacto | null): Sentido {
  if (!a) return 'ne';
  const v = variacionPct(a.anterior, a.total);
  if (v == null) return 'ne';
  return v < 0 ? 'reduccion' : v > 0 ? 'aumento' : 'igual';
}

/** Conclusión: solo se habla de reducción cuando el delito bajó. */
export function concluir(m: AmbitoImpacto | null, z: AmbitoImpacto | null): Conclusion {
  const sm = sentido(m), sz = sentido(z);
  if (sm === 'ne' || sz === 'ne') return 'NO EVALUABLE';
  if (sm === 'reduccion' && sz === 'reduccion') return 'SÍ SE EVIDENCIA REDUCCIÓN EN AMBOS ÁMBITOS';
  if (sm === 'reduccion') return 'REDUCCIÓN EN MEPOY, SIN REDUCCIÓN EN LA ZONA';
  if (sz === 'reduccion') return 'REDUCCIÓN EN LA ZONA, SIN REDUCCIÓN EN MEPOY';
  return 'NO SE EVIDENCIA REDUCCIÓN';
}

const TONO = {
  reduccion: { borde: 'border-emerald-300', chip: 'bg-emerald-600 text-white', txt: 'text-emerald-700', texto: 'Se evidencia reducción', Icono: ArrowBigDown },
  aumento: { borde: 'border-rose-300', chip: 'bg-rose-600 text-white', txt: 'text-rose-600', texto: 'No se evidencia reducción', Icono: ArrowBigUp },
  igual: { borde: 'border-slate-300', chip: 'bg-slate-500 text-white', txt: 'text-slate-600', texto: 'Sin variación', Icono: Equal },
  ne: { borde: 'border-slate-300', chip: 'bg-slate-400 text-white', txt: 'text-slate-500', texto: 'No evaluable', Icono: Equal },
} as const;

function Tarjeta({ titulo, subtitulo, icono, a }: { titulo: string; subtitulo: string; icono: React.ReactNode; a: AmbitoImpacto | null }) {
  const s = sentido(a);
  const t = TONO[s];
  const impacto = a && a.aporte > 0 && a.total > 0 ? (a.aporte / a.total) * 100 : null;
  const v = a ? variacionPct(a.anterior, a.total) : null;
  return (
    <div className={`flex min-w-0 flex-col overflow-hidden rounded-xl border-2 ${t.borde} bg-white shadow-sm`}>
      <div className="flex items-center gap-1.5 bg-gradient-to-r from-[#0b1f3f] to-[#123a6b] px-2 py-1.5 text-white">
        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-[#18c0b4]/25 text-[#5ff0e3]">{icono}</span>
        <div className="min-w-0 text-left leading-tight">
          <p className="whitespace-nowrap text-[10px] font-extrabold uppercase tracking-wide">{titulo}</p>
          <p className="truncate text-[9.5px] text-sky-100/80">{subtitulo}</p>
        </div>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-1 bg-[#f4f8fd] px-1.5 py-2">
        <p className="text-[9.5px] font-bold uppercase tracking-wide text-[#0f5f8f]">Impacto</p>
        <span className="text-[26px] font-black leading-none tracking-tight text-[#102746]">{impacto != null ? `${formatDecimal(impacto, 1)}%` : '—'}</span>
        <p className="text-[10px] leading-tight text-slate-500">
          {a == null ? 'Sin información' : impacto != null ? <><b className="text-[#102746]">{formatNumero(a.aporte)}</b> de {formatNumero(a.total)} casos</> : 'sin aporte registrado'}
        </p>
        <span className={`mt-0.5 flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase leading-tight ${t.chip}`}>
          {s !== 'ne' && <t.Icono size={12} fill="currentColor" />}{t.texto}
        </span>
        {a && (
          <p className={`text-[9.5px] leading-tight ${t.txt}`} title={`Mismo periodo: ${a.anio - 1} = ${a.anterior} casos · ${a.anio} = ${a.total} casos`}>
            {v != null ? `${v > 0 ? '+' : ''}${formatDecimal(v, 1)}% vs ${a.anio - 1}` : `sin casos en ${a.anio - 1}`}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Columna IMPACTO EN REDUCCIÓN (MACRI): cuánto pesan los casos aportados por la
 * estructura sobre el total del delito (MEPOY y zona de injerencia) y si el
 * delito muestra reducción. Describe lo observado; no atribuye causalidad.
 */
export function ImpactoMacri({ mepoy, zona, zonaTexto, nota, operacion = 'EJECUTADA' }: {
  mepoy: AmbitoImpacto | null; zona: AmbitoImpacto | null; zonaTexto: string; nota: string | null;
  /** Solo EJECUTADA muestra el impacto; las demás, el aviso neutral sin evaluación. */
  operacion?: SituacionOperacion;
}) {
  if (operacion !== 'EJECUTADA') return <ImpactoNoEvaluado situacion={operacion} zonaTexto={zonaTexto} />;
  const c = concluir(mepoy, zona);
  const franja = c === 'SÍ SE EVIDENCIA REDUCCIÓN EN AMBOS ÁMBITOS' ? 'from-emerald-600 to-emerald-500'
    : c === 'NO SE EVIDENCIA REDUCCIÓN' ? 'from-rose-600 to-rose-500'
      : c === 'NO EVALUABLE' ? 'from-slate-400 to-slate-400'
        : 'from-[#0f5f8f] to-[#159a9c]';
  return (
    <div className="w-[300px] text-center" data-efectividad={c}>
      <div className="grid grid-cols-2 gap-1.5">
        <Tarjeta titulo="MEPOY general" subtitulo="Toda la jurisdicción" icono={<Target size={12} />} a={mepoy} />
        <Tarjeta titulo="Zona injerencia" subtitulo={zonaTexto} icono={<MapPin size={12} />} a={zona} />
      </div>
      <div className={`mt-1.5 flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r px-2 py-1.5 text-white shadow-sm ${franja}`} title="Comportamiento observado del delito; no demuestra por sí solo que la desarticulación sea la causa.">
        <ShieldCheck size={15} className="shrink-0 opacity-90" />
        <p className="text-[11px] font-extrabold leading-tight tracking-wide">{c}</p>
      </div>
      {nota && <p className="mt-0.5 text-[9.5px] leading-tight text-slate-500">{nota}</p>}
    </div>
  );
}

/** Diseño neutral cuando no hubo operación ejecutada: sin porcentajes ni veredicto de reducción. */
function ImpactoNoEvaluado({ situacion, zonaTexto }: { situacion: Exclude<SituacionOperacion, 'EJECUTADA'>; zonaTexto: string }) {
  const t = NO_EVALUADA[situacion];
  const ambito = (titulo: string, subtitulo: string, icono: React.ReactNode) => (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center gap-1.5 bg-slate-500 px-2 py-1 text-white">
        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-white/15">{icono}</span>
        <div className="min-w-0 text-left leading-tight">
          <p className="whitespace-nowrap text-[10px] font-extrabold uppercase tracking-wide">{titulo}</p>
          <p className="truncate text-[9.5px] text-white/80">{subtitulo}</p>
        </div>
      </div>
      <p className="bg-slate-50 py-1.5 text-[11px] font-extrabold tracking-wide text-slate-500">NO EVALUABLE</p>
    </div>
  );
  return (
    <div className={`w-[300px] rounded-xl border-2 p-1.5 text-center ${t.caja}`} data-efectividad={t.titulo} data-operacion={situacion}>
      <div className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 shadow-sm ${t.aviso}`}>
        <t.Icono size={15} className="shrink-0" />
        <div className="leading-tight">
          <p className="text-[11.5px] font-extrabold tracking-wide">{t.titulo}</p>
          <p className="text-[9.5px] font-semibold opacity-90">{t.sub}</p>
        </div>
      </div>
      <div className="mt-1.5 grid grid-cols-2 gap-1.5">
        {ambito('MEPOY general', 'Toda la jurisdicción', <Target size={12} />)}
        {ambito('Zona injerencia', zonaTexto, <MapPin size={12} />)}
      </div>
      <p className="mt-1 text-[9.5px] leading-snug text-slate-600">{t.explicacion}</p>
    </div>
  );
}
