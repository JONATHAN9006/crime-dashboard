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

/** Gorro navideño (rojo, borde de piel y pompón): se superpone al escudo SIN modificar el archivo original. */
export function GorroNavideno({ ancho = 30, className = '', style, exportable = false }: { ancho?: number; className?: string; style?: React.CSSProperties; exportable?: boolean }) {
  const id = `gorro-${Math.round(ancho)}`;
  return (
    <svg {...(exportable ? decorativoExportable : decorativo)} viewBox="0 0 120 92" width={ancho} height={(ancho * 92) / 120} className={`decoracion-navidad ${className}`} style={{ filter: 'drop-shadow(0 2px 2px rgba(0,0,0,0.35))', ...style }}>
      <defs>
        <linearGradient id={`${id}-r`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ef3b4c" /><stop offset="0.55" stopColor="#c8102e" /><stop offset="1" stopColor="#8f0a1f" /></linearGradient>
        <linearGradient id={`${id}-b`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#d9dee6" /></linearGradient>
      </defs>
      {/* cuerpo */}
      <path d="M22 66C24 36 46 14 74 12c20-1 34 12 36 34l2 20Z" fill={`url(#${id}-r)`} />
      {/* punta caída hacia la izquierda */}
      <path d="M58 14C40 12 24 20 15 36l9 6c7-12 19-18 34-18Z" fill="#a50d25" />
      <path d="M74 12c-10 6-18 18-22 34" stroke="#ff6b78" strokeWidth="3" fill="none" opacity="0.35" strokeLinecap="round" />
      {/* borde de piel */}
      <path d="M14 70C40 54 82 48 114 58" stroke={`url(#${id}-b)`} strokeWidth="17" fill="none" strokeLinecap="round" />
      <path d="M18 74C42 61 80 55 110 63" stroke="#c7ccd6" strokeWidth="2" fill="none" opacity="0.6" strokeLinecap="round" />
      {/* pompón */}
      <circle cx="15" cy="42" r="11" fill={`url(#${id}-b)`} />
      <circle cx="12" cy="39" r="4" fill="#fff" opacity="0.9" />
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

// ── Recursos gráficos tomados de la imagen de referencia institucional ──
const IMG = '/assets/navidad';

/** Guirnalda de pino con luces cálidas, carámbanos y moño verde lima (imagen). */
export function GuirnaldaImagen({ alto = 40, className = '' }: { alto?: number; className?: string }) {
  return (
    <div
      {...decorativo}
      className={`decoracion-navidad w-full ${className}`}
      data-guirnalda-navidad
      style={{ height: alto, backgroundImage: `url(${IMG}/guirnalda.webp)`, backgroundRepeat: 'repeat-x', backgroundPosition: 'center top', backgroundSize: `auto ${alto}px` }}
    />
  );
}

/** Pie del menú: árbol iluminado, regalos, nieve y un muñeco de nieve (imágenes). */
export function ArbolNavidadSidebar() {
  return (
    <div {...decorativo} className="decoracion-navidad relative shrink-0 overflow-hidden [@media(max-height:640px)]:hidden" data-escena-navidad="1">
      <img src={`${IMG}/arbol-sidebar.webp`} alt="" draggable={false} className="mx-auto block h-[190px] w-auto max-w-full [@media(max-height:899px)]:h-[140px] [@media(min-height:1050px)]:h-[240px]" />
      <img src={`${IMG}/muneco-pequeno.webp`} alt="" draggable={false} className="absolute bottom-1 right-2 h-auto w-[44px] [@media(max-height:899px)]:w-[34px]" />
    </div>
  );
}

/** Cabecera navideña del menú: árboles nevados, escudo ORIGINAL con gorro y nombre del sistema. */
export function CabeceraNavidadSidebar() {
  // Recorte de la referencia a 260 px de ancho (escala 1,092): el escudo ORIGINAL
  // va donde estaba el dibujado y el gorro encima. En pantallas bajas se sube un poco.
  return (
    <div className="relative h-[196px] shrink-0 overflow-hidden [background-position:0_0] [@media(max-height:860px)]:h-[160px] [@media(max-height:860px)]:[background-position:0_-18px]" data-cabecera-navidad style={{ backgroundImage: `url(${IMG}/cabecera-sidebar.webp)`, backgroundSize: '260px auto', backgroundRepeat: 'no-repeat', backgroundColor: '#09214e' }}>
      <span className="absolute left-[100px] top-[38px] flex h-[128px] w-[128px] items-center justify-center rounded-full bg-white p-[3px] shadow-[0_3px_10px_rgba(0,0,0,0.45)] ring-2 ring-white/30 [@media(max-height:860px)]:top-[20px]">
        <img src="/assets/escudo-sidebar.png" alt="Escudo Policía Nacional" className="h-full w-full object-contain" draggable={false} />
      </span>
      <GorroNavideno ancho={98} className="absolute left-[68px] top-[10px] -rotate-[14deg] [@media(max-height:860px)]:top-[-8px]" />
    </div>
  );
}

/** Banner navideño del encabezado (reproduce la referencia). Solo decoración + datos ya visibles en el dashboard. */
export function BannerNavidad({ periodo, corte, cobertura, fuente }: { periodo: string; corte: string; cobertura: string; fuente: string }) {
  const item = 'flex items-center gap-2 whitespace-nowrap';
  return (
    <section
      data-banner-navidad
      className="relative overflow-hidden text-white"
      style={{ background: 'radial-gradient(120% 140% at 72% 0%, #12357a 0%, #0b234c 42%, #071a3f 100%)', fontFamily: "'Roboto Condensed Variable', 'Roboto Condensed', 'Arial Narrow', sans-serif" }}
      aria-label="Tablero Integral de Análisis — S2IP MEPOY"
    >
      <CoposNieve posiciones={[{ x: '2%', y: '12px', t: 14 }, { x: '27%', y: '70px', t: 10 }, { x: '44%', y: '10px', t: 12 }, { x: '49%', y: '96px', t: 9 }, { x: '57%', y: '30px', t: 10, estrella: true }, { x: '34%', y: '18px', t: 8, estrella: true }]} />
      {/* Escena derecha: nacimiento (María, José y el Niño Jesús) y muñecos de nieve con regalos */}
      <img {...decorativo} src={`${IMG}/nacimiento.webp`} alt="" draggable={false} className="decoracion-navidad absolute bottom-[78px] right-[250px] hidden h-[140px] w-auto min-[1600px]:block" />
      <img {...decorativo} src={`${IMG}/munecos.webp`} alt="" draggable={false} className="decoracion-navidad absolute bottom-[40px] right-0 hidden h-[192px] w-auto md:block" />

      <div className="relative flex items-start gap-6 px-5 pb-2 pt-3 lg:px-7" style={{ minHeight: 150 }}>
        <div className="min-w-0">
          <p className="text-[19px] font-extrabold leading-tight tracking-[0.2px] sm:text-[26px]">POLICÍA NACIONAL DE COLOMBIA</p>
          <p className="text-[14px] font-bold leading-tight sm:text-[19px]">POLICÍA METROPOLITANA DE POPAYÁN – MEPOY</p>
          <div className="mt-1.5 flex items-end gap-3">
            <p className="text-[28px] font-extrabold leading-none sm:text-[38px]">S2IP <span className="text-[#CDFF00]">–</span> MEPOY</p>
            <span className="mb-1 hidden h-8 w-[3px] rounded bg-[#CDFF00] sm:block" />
            <img {...decorativo} src={`${IMG}/ciudad.webp`} alt="" draggable={false} className="decoracion-navidad hidden h-[64px] w-auto sm:block" />
            <img {...decorativo} src={`${IMG}/reyes.webp`} alt="" draggable={false} className="decoracion-navidad -ml-1 hidden h-[40px] w-auto lg:block" />
          </div>
          <p className="mt-0.5 text-[13px] text-white/90 sm:text-[15px]">Sistema Integral de Información Policial</p>
        </div>
        <div className="hidden shrink-0 items-start gap-4 pt-1 lg:flex">
          <span className="mt-1 h-[74px] w-[4px] rotate-[18deg] rounded bg-[#CDFF00]/90" />
          <h1 className="text-[30px] font-extrabold uppercase leading-[1.02] tracking-[0.3px] min-[1800px]:text-[38px]">Tablero integral<br />de <span className="text-[#CDFF00]">análisis</span></h1>
        </div>
      </div>

      {/* Fila de datos: periodo, corte, cobertura y fuente */}
      <div className="relative px-4 lg:px-6">
        <div className="flex max-w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-white/15 px-4 py-2 text-[13px] sm:text-[15px] md:mr-[250px] md:inline-flex" style={{ background: 'linear-gradient(90deg, rgba(4,18,52,0.92), rgba(9,33,80,0.85))' }}>
          <span className={item}><CalendarioIco /> Periodo de análisis: {periodo}</span>
          <span className="hidden text-white/50 sm:inline">|</span>
          <span className={item}><CalendarioIco /> Fecha de corte: {corte}</span>
          <span className="hidden text-white/50 sm:inline">|</span>
          <span className={item}><PinIco /> Cobertura: {cobertura}</span>
          <span className="hidden text-white/50 sm:inline">|</span>
          <span className={item}><BaseIco /> Fuente: {fuente}</span>
        </div>
      </div>
      <GuirnaldaImagen alto={40} className="relative mt-1" />
    </section>
  );
}

const CalendarioIco = () => (<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden><rect x="3" y="4.5" width="18" height="16" rx="2" /><path d="M3 9.5h18M8 3v3M16 3v3M7.5 13h2M11 13h2M14.5 13h2M7.5 16.5h2M11 16.5h2" /></svg>);
const PinIco = () => (<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" /></svg>);
const BaseIco = () => (<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden><ellipse cx="12" cy="5.5" rx="8" ry="3" /><path d="M4 5.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6M4 11.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" /></svg>);

/** Encabezado compacto: nacimiento, árboles nevados y muñecos de nieve entre el estado y los botones. */
export function EscenaEncabezadoNavidad() {
  return (
    <div {...decorativo} className="decoracion-navidad -my-3 ml-auto hidden h-[60px] shrink-0 items-end xl:flex" data-escena-encabezado>
      <img src={`${IMG}/nacimiento.webp`} alt="" draggable={false} className="h-[56px] w-auto" />
      <img src={`${IMG}/munecos-hdr.webp`} alt="" draggable={false} className="-ml-3 h-[60px] w-auto" />
    </div>
  );
}

/** Guirnalda inferior del encabezado con moño rojo al centro (como la referencia). */
export function GuirnaldaEncabezado() {
  return (
    <div {...decorativo} className="decoracion-navidad relative -mb-[14px] h-[30px]" data-guirnalda-encabezado>
      <div className="absolute inset-0" style={{ backgroundImage: `url(${IMG}/guirnalda-tramo.webp)`, backgroundRepeat: 'repeat-x', backgroundPosition: 'left top', backgroundSize: 'auto 30px' }} />
      <svg viewBox="0 0 64 44" width="62" height="42" className="absolute left-1/2 top-[-10px] -translate-x-1/2" style={{ filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.45))' }}>
        <path d="M32 16C23 4 8 2 4 10c-3 7 7 12 28 6Z" fill="#d1162f" />
        <path d="M32 16C41 4 56 2 60 10c3 7-7 12-28 6Z" fill="#d1162f" />
        <path d="M30 18 19 42l7-2 4 3 3-24ZM34 18l11 24-7-2-4 3-3-24Z" fill="#a50f28" />
        <path d="M8 9c6-4 15-2 21 5M56 9c-6-4-15-2-21 5" stroke="#ff7385" strokeWidth="1.6" fill="none" opacity="0.8" />
        <ellipse cx="32" cy="17" rx="5.5" ry="5" fill="#e11d48" />
      </svg>
    </div>
  );
}

/**
 * Escudo con gorro navideño «tal cual» la imagen institucional de referencia.
 * Se superpone EXACTO sobre el círculo del escudo (el padre debe ser
 * `position: relative|absolute` y cuadrado): el círculo del recurso ocupa el
 * 81,4 % del ancho del archivo y el gorro sobresale arriba a la izquierda.
 * Va también en las láminas exportadas (sin data-ocultar-en-descarga).
 */
export function EscudoConGorro({ className = '' }: { className?: string }) {
  return (
    <img
      src={`${IMG}/escudo-gorro.webp`}
      alt="Escudo Policía Nacional"
      draggable={false}
      data-escudo-gorro
      className={`pointer-events-none absolute z-[2] max-w-none select-none ${className}`}
      style={{ left: '-22.14%', top: '-22.14%', width: '122.88%', height: '122.88%' }}
    />
  );
}
