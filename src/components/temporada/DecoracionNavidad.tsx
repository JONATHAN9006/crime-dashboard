import { useTemporada } from '../../config/temporadas';

// ──────────────────────────────────────────────────────────────────────────
// Decoración NAVIDEÑA institucional (1–31 dic 2026, solo administrador).
//
// Todo es decorativo y discreto: aria-hidden, sin clics y marcado con
// data-ocultar-en-descarga para que nunca tape cifras ni salga en las
// descargas de tarjetas. Nunca se coloca encima de tablas, mapas, gráficos,
// filtros ni botones: va en franjas propias (borde del encabezado, pie del
// menú) o en zonas sin contenido. Respeta «reducir movimiento».
// ──────────────────────────────────────────────────────────────────────────

const decorativo = { 'aria-hidden': true, 'data-ocultar-en-descarga': '1', className: 'decoracion-navidad' } as const;
/** En las láminas (PDF/PNG) la decoración SÍ forma parte de la imagen exportada. */
const decorativoExportable = { 'aria-hidden': true, className: 'decoracion-navidad' } as const;

export function useNavidad(): boolean {
  return useTemporada() === 'navidad';
}

/** Guirnalda de pino con luces cálidas pequeñas (se repite a lo ancho). */
export function GuirnaldaNavidad({ alto = 18, className = '', conMono = false, exportable = false }: { alto?: number; className?: string; conMono?: boolean; exportable?: boolean }) {
  const id = `gn-${alto}-${conMono ? 'm' : 's'}${exportable ? '-x' : ''}`;
  return (
    <div {...(exportable ? decorativoExportable : decorativo)} className={`decoracion-navidad relative w-full ${className}`} style={{ height: alto }}>
      <svg width="100%" height={alto} preserveAspectRatio="none" className="absolute inset-0">
        <defs>
          <pattern id={id} x="0" y="0" width="64" height={alto} patternUnits="userSpaceOnUse">
            {/* ramas */}
            <path d={`M0 ${alto * 0.42} Q16 ${alto * 0.78} 32 ${alto * 0.42} T64 ${alto * 0.42}`} stroke="#1d4d3a" strokeWidth={alto * 0.42} fill="none" strokeLinecap="round" opacity="0.95" />
            <path d={`M0 ${alto * 0.42} Q16 ${alto * 0.78} 32 ${alto * 0.42} T64 ${alto * 0.42}`} stroke="#2f6b4f" strokeWidth={alto * 0.2} fill="none" strokeDasharray="2 3" strokeLinecap="round" />
            {/* luces cálidas */}
            <circle className="navidad-luz" cx="9" cy={alto * 0.6} r={alto * 0.11} fill="#ffd27a" style={{ filter: 'drop-shadow(0 0 3px #ffcf6b)' }} />
            <circle className="navidad-luz" cx="41" cy={alto * 0.5} r={alto * 0.11} fill="#fff3c4" style={{ filter: 'drop-shadow(0 0 3px #ffe7a0)', animationDelay: '1.2s' }} />
            {/* adorno pequeño (cada dos tramos hay uno rojo y uno lima institucional) */}
            <circle cx="25" cy={alto * 0.82} r={alto * 0.14} fill="#b3122e" />
            <circle cx="57" cy={alto * 0.7} r={alto * 0.12} fill="#CDFF00" />
          </pattern>
        </defs>
        <rect width="100%" height={alto} fill={`url(#${id})`} />
      </svg>
      {conMono && (
        <svg viewBox="0 0 64 34" width="58" height="30" className="absolute left-1/2 top-[-9px] -translate-x-1/2">
          <path d="M32 17C24 6 10 4 6 11c-3 6 6 10 26 6Z" fill="#c0122f" />
          <path d="M32 17C40 6 54 4 58 11c3 6-6 10-26 6Z" fill="#c0122f" />
          <path d="M31 18 22 33l6-1 3 2 2-15ZM33 18l9 15-6-1-3 2-2-15Z" fill="#a50f28" />
          <circle cx="32" cy="17" r="4.5" fill="#e11d48" />
          <path d="M10 10c5-3 13-1 19 5M54 10c-5-3-13-1-19 5" stroke="#f87171" strokeWidth="1.4" fill="none" opacity="0.7" />
        </svg>
      )}
    </div>
  );
}

/** Gorro navideño pequeño: se superpone al escudo SIN modificar el archivo original. */
export function GorroNavideno({ ancho = 30, className = '', style, exportable = false }: { ancho?: number; className?: string; style?: React.CSSProperties; exportable?: boolean }) {
  return (
    <svg {...(exportable ? decorativoExportable : decorativo)} viewBox="0 0 48 40" width={ancho} height={(ancho * 40) / 48} className={`decoracion-navidad ${className}`} style={style}>
      <path d="M6 30C9 16 20 5 34 6c5 .4 8 3 9 7l-6-2c-3 0-5 2-6 5l-3 14Z" fill="#c8102e" />
      <path d="M28 30 31 16c1-3 3-5 6-5l6 2c-2-1-5 0-6 2l-2 15Z" fill="#9e0d24" />
      <rect x="3" y="27" width="31" height="9" rx="4.5" fill="#f8fafc" />
      <circle cx="44" cy="15" r="4.2" fill="#f8fafc" />
    </svg>
  );
}

/** Copos de nieve y estrellas en una zona sin contenido. */
export function CoposNieve({ className = '', color = 'rgba(255,255,255,0.75)', posiciones, exportable = false }: { className?: string; color?: string; posiciones: { x: string; y: string; t: number; estrella?: boolean }[]; exportable?: boolean }) {
  return (
    <div {...(exportable ? decorativoExportable : decorativo)} className={`decoracion-navidad absolute inset-0 overflow-hidden ${className}`}>
      {posiciones.map((p, i) => (
        <svg key={i} viewBox="0 0 24 24" width={p.t} height={p.t} className="absolute" style={{ left: p.x, top: p.y }}>
          {p.estrella
            ? <path d="M12 2l2.6 6.6L21 9.5l-5 4.4 1.6 6.6L12 17l-5.6 3.5L8 13.9 3 9.5l6.4-.9Z" fill="#CDFF00" opacity="0.9" />
            : <g stroke={color} strokeWidth="1.6" strokeLinecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7" /><path d="M9.5 3.5 12 6l2.5-2.5M9.5 20.5 12 18l2.5 2.5" fill="none" /></g>}
        </svg>
      ))}
    </div>
  );
}

/** Pie del menú: guirnalda + Popayán (logo institucional) + arbolito y regalos. */
export function EscenaNavidadSidebar() {
  return (
    <div {...decorativo} className="decoracion-navidad relative z-0 mx-3 mb-1 shrink-0 [@media(max-height:760px)]:hidden" data-escena-navidad="1">
      <div className="relative flex h-[86px] items-end justify-between overflow-hidden">
        <svg viewBox="0 0 60 86" width="52" height="76" className="shrink-0">
          <path d="M30 4l2.2 4.6 5 .7-3.6 3.5.9 5L30 15.4l-4.5 2.4.9-5-3.6-3.5 5-.7Z" fill="#CDFF00" />
          <path d="M30 16 12 44h9L8 64h12L5 80h50L40 64h12L39 44h9Z" fill="#1d4d3a" />
          <path d="M30 16 21 30h7l-9 14h22l-9-14h7Z" fill="#2f6b4f" opacity="0.7" />
          <rect x="26" y="80" width="8" height="6" fill="#6b4a2b" />
          {[[22, 40, '#ffd27a'], [37, 52, '#fff3c4'], [18, 66, '#ffd27a'], [42, 72, '#CDFF00'], [30, 58, '#b3122e']].map(([x, y, c], i) => (
            <circle key={i} className="navidad-luz" cx={x as number} cy={y as number} r="2.4" fill={c as string} style={{ animationDelay: `${i * 0.7}s` }} />
          ))}
        </svg>
        <img src="/assets/popayan-territorio-seguro-blanco.png" alt="" draggable={false} className="mb-1 h-[62px] w-auto opacity-80" />
        <svg viewBox="0 0 54 40" width="48" height="36" className="shrink-0">
          <rect x="2" y="14" width="24" height="24" rx="2" fill="#002A66" />
          <rect x="12" y="14" width="4" height="24" fill="#CDFF00" />
          <rect x="2" y="23" width="24" height="4" fill="#CDFF00" />
          <rect x="28" y="22" width="22" height="16" rx="2" fill="#c8102e" />
          <rect x="37" y="22" width="4" height="16" fill="#f8fafc" />
          <path d="M14 14c-6-8-12-4-6 0M14 14c6-8 12-4 6 0" stroke="#CDFF00" strokeWidth="2" fill="none" />
        </svg>
      </div>
      <GuirnaldaNavidad alto={14} />
    </div>
  );
}
