import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Home, Building2, CalendarDays, Flame, Map, X, Table2, Database, ChevronsLeft, ChevronsRight,
  Eye, Target, Scale, Shield, Network, UserCheck, LogOut, Lock, Radar,
} from 'lucide-react';
import clsx from 'clsx';
import { esModoConsulta } from '../../utils/modoConsulta';
import { obtenerModoAcceso } from '../../utils/modoAcceso';
import { DASHBOARD_ACCESS } from '../../config/dashboardAccess';
import { tieneAcceso } from '../../utils/permisos';
import { useSesionCuenta } from '../../cuentas/PuertaCuenta';
import { CalabazaItemActivo, DecoracionHalloween, useTemporadaHalloween } from './TemaHalloween';
import { SombreroBruja } from '../temporada/DecoracionTemporada';
import { ArbolNavidadSidebar, EscudoConGorro, useNavidad } from '../temporada/DecoracionNavidad';
import { useSesionAdmin } from '../../admin/PuertaAdmin';
import { useContadorCuentas } from '../../pages/AccesosCuentas';

export type PaginaId =
  | 'resumen' | 'unidad' | 'operatividadUnidad' | 'rnmc' | 'irisp1' | 'macri' | 'ultimasSemanas'
  | 'matrizCalor' | 'mapa' | 'tasaCosec'
  | 'comparativo' | 'tabla' | 'calidad' | 'productos' | 'accesosCai' | 'planCandado' | 'centroInteligencia';

// Ítems bloqueados temporalmente para presentarle al jefe por partes — se ven
// atenuados, no se puede entrar, y al pasar el mouse se explica por qué. Para
// habilitar uno, basta con quitarlo de esta lista.
const MENSAJE_BLOQUEADO = 'Este componente se encuentra en análisis y construcción.';

type ItemMenu = { id: PaginaId; label: string; icon: React.ElementType };

// Mismos módulos de siempre, agrupados por sección (solo cambia la
// presentación del menú, no qué módulos existen ni sus permisos).
const GRUPOS: { titulo: string; items: ItemMenu[]; soloCompleto?: boolean; soloAdmin?: boolean }[] = [
  {
    // Solo el administrador (ruta raíz): análisis estratégico y priorización.
    // Va de primero, arriba de «Inicio / Resumen».
    titulo: 'Inteligencia',
    soloCompleto: true,
    soloAdmin: true,
    items: [
      { id: 'centroInteligencia', label: 'Centro de Inteligencia', icon: Radar },
    ],
  },
  {
    titulo: 'Análisis principal',
    items: [
      { id: 'resumen', label: 'Inicio / Resumen', icon: Home },
      { id: 'unidad', label: 'Delictividad por Unidad', icon: Building2 },
      { id: 'operatividadUnidad', label: 'Operatividad por Unidad', icon: Target },
      { id: 'rnmc', label: 'RNMC', icon: Scale },
      { id: 'irisp1', label: 'IRISP1', icon: Shield },
    ],
  },
  {
    // MACRI queda aquí, solo, mientras se decide si se mantiene.
    titulo: 'Análisis especializado',
    items: [
      { id: 'macri', label: 'MACRI', icon: Network },
    ],
  },
  {
    titulo: 'Seguimiento',
    items: [
      { id: 'ultimasSemanas', label: 'Últimas 4 Semanas', icon: CalendarDays },
      { id: 'matrizCalor', label: 'Matriz de Calor', icon: Flame },
      { id: 'mapa', label: 'Mapa / Georreferenciación', icon: Map },
      { id: 'planCandado', label: 'Plan Candado 2026', icon: Lock },
    ],
  },
  {
    // En modo consulta (solo lectura) esta sección no se muestra, igual que antes.
    titulo: 'Análisis adicionales',
    soloCompleto: true,
    items: [
      { id: 'tabla', label: 'Tabla de Datos', icon: Table2 },
      { id: 'calidad', label: 'Calidad de Datos', icon: Database },
    ],
  },
  {
    // Solo el administrador (vista interna / ruta raíz): quién de los
    // comandantes de CAI ha ingresado, con fecha y hora.
    titulo: 'Administración',
    soloCompleto: true,
    soloAdmin: true,
    items: [
      { id: 'accesosCai', label: 'Cuentas de acceso', icon: UserCheck },
    ],
  },
];

// Tres tamaños de pantalla, con los mismos cortes de Tailwind:
//  · 'movil'   (< 768 px)        → menú oculto; se abre con ☰ como cajón encima.
//  · 'compacto'(768 – 1023 px)  → franja angosta FIJA, solo íconos, con el
//                                   nombre en un recuadro al pasar el mouse
//                                   (ej. el dashboard a media pantalla).
//  · 'amplio'  (≥ 1024 px)       → menú completo, con la flecha para angostarlo.
type TamanoPantalla = 'movil' | 'compacto' | 'amplio';
function tamanoActual(): TamanoPantalla {
  if (typeof window === 'undefined') return 'amplio';
  if (window.matchMedia('(min-width: 1024px)').matches) return 'amplio';
  if (window.matchMedia('(min-width: 768px)').matches) return 'compacto';
  return 'movil';
}
function useTamanoPantalla(): TamanoPantalla {
  const [tamano, setTamano] = useState<TamanoPantalla>(tamanoActual);
  useEffect(() => {
    const consultas = [window.matchMedia('(min-width: 1024px)'), window.matchMedia('(min-width: 768px)')];
    const actualizar = () => setTamano(tamanoActual());
    consultas.forEach((q) => q.addEventListener('change', actualizar));
    return () => consultas.forEach((q) => q.removeEventListener('change', actualizar));
  }, []);
  return tamano;
}

// Tooltip propio (CSS puro con group-hover): aparece de inmediato al pasar el
// cursor, sin depender del tooltip nativo del navegador (que tiene retraso y
// no se puede darle estilo). Solo se activa cuando el sidebar está angosto.
function TooltipLateral({ texto, posicion = 'lateral' }: { texto: string; posicion?: 'lateral' | 'arriba' }) {
  return (
    <span
      className={clsx(
        'pointer-events-none absolute z-50 whitespace-nowrap rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100',
        posicion === 'lateral' ? 'left-full top-1/2 ml-2 -translate-y-1/2' : 'bottom-full left-1/2 mb-2 -translate-x-1/2',
      )}
    >
      {texto}
      <span
        className={clsx(
          'absolute h-2 w-2 rotate-45 bg-slate-900',
          posicion === 'lateral' ? 'left-0 top-1/2 -translate-x-1/2 -translate-y-1/2' : 'left-1/2 top-full -translate-x-1/2 -translate-y-1/2',
        )}
      />
    </span>
  );
}

function ItemBoton({ item, activo, onCambiar, onCerrar, colapsado, onHover, onSalir, insignia, halloween = false, indicadorListo = false, registrar }: {
  halloween?: boolean;
  /** El fondo del ítem activo lo pinta el indicador deslizante del <nav> (cuando ya está medido). */
  indicadorListo?: boolean;
  registrar?: (id: PaginaId, el: HTMLButtonElement | null) => void;
  insignia?: { texto: string; titulo: string } | null;
  item: ItemMenu;
  activo: PaginaId;
  onCambiar: (id: PaginaId) => void;
  onCerrar: () => void;
  colapsado: boolean;
  onHover: (texto: string, top: number, esBloqueo: boolean) => void;
  onSalir: () => void;
}) {
  const Icon = item.icon;
  const activeItem = activo === item.id;
  const modoAcceso = obtenerModoAcceso();
  // Enlace principal = ADMINISTRADOR: todo habilitado. En /interno y /piloto
  // se consulta la configuración centralizada (dashboardAccess.ts).
  const bloqueado = modoAcceso
    ? !DASHBOARD_ACCESS[modoAcceso][item.id as keyof typeof DASHBOARD_ACCESS['interno']]
    : false;
  const mensajeBloqueo = modoAcceso === 'piloto' ? 'No habilitado para esta consulta.' : MENSAJE_BLOQUEADO;
  return (
    <button
      ref={(el) => registrar?.(item.id, el)}
      data-nav-item
      aria-current={activeItem && !bloqueado ? 'page' : undefined}
      onClick={() => { if (bloqueado) return; onCambiar(item.id); onCerrar(); }}
      onMouseEnter={(e) => {
        // Los ítems bloqueados muestran su mensaje siempre (esté el sidebar
        // colapsado o no) — los demás solo muestran su etiqueta cuando el
        // sidebar está colapsado (y por lo tanto el texto no se ve).
        if (!bloqueado && !colapsado) return;
        const rect = e.currentTarget.getBoundingClientRect();
        onHover(bloqueado ? mensajeBloqueo : item.label, rect.top + rect.height / 2, bloqueado);
      }}
      onMouseLeave={onSalir}
      aria-label={item.label}
      aria-disabled={bloqueado}
      className={clsx(
        'relative z-[1] flex w-full items-center rounded-lg text-left text-[14px] font-semibold tracking-[-0.01em] transition-colors duration-300 ease-out',
        halloween && '[text-shadow:0_1px_3px_rgba(0,0,0,0.75)]',
        colapsado ? 'h-11 justify-center' : 'gap-3 px-3 py-2.5',
        // La calabaza del ítem activo (temporada) reserva su espacio a la derecha para no tapar el texto.
        halloween && activeItem && !bloqueado && !colapsado && !insignia && 'pr-11',
        bloqueado
          ? 'cursor-not-allowed text-white/35'
          : activeItem
            ? (indicadorListo ? 'text-white' : 'bg-[#1d6f68] text-white shadow-sm')
            : 'text-white/90 hover:bg-white/[0.07] hover:text-white',
      )}
    >
      {/* Elemento activo: barra lateral de color a la izquierda. */}
      {activeItem && !bloqueado && !indicadorListo && <span className="absolute inset-y-1 left-0 w-1 rounded-r-full bg-[#5eead4]" />}
      <Icon size={colapsado ? 21 : 19} strokeWidth={1.9} data-nav-icono className={clsx('shrink-0 transition-colors duration-300 ease-out', activeItem && !bloqueado && 'text-[#a7f3e4]')} />
      {!colapsado && <span className="leading-tight">{item.label}</span>}
      {halloween && activeItem && !bloqueado && !colapsado && !insignia && <CalabazaItemActivo />}
      {/* Sombrero de bruja (temporada): a la derecha, antes de la insignia;
          no en el ítem activo (lleva la calabaza), ni colapsado, ni bloqueado. */}
      {halloween && !colapsado && !bloqueado && !activeItem && <SombreroBruja className="ml-auto" />}
      {insignia && (
        <span
          title={insignia.titulo}
          className={clsx('rounded-full bg-[#5eead4] font-bold tabular-nums text-[#0a3d39]', colapsado ? 'absolute right-1 top-1 px-1 text-[9px]' : clsx('px-1.5 py-[1px] text-[10.5px]', halloween && !bloqueado && !activeItem ? 'max-md:ml-auto md:ml-0' : 'ml-auto'))}
        >
          {insignia.texto}
        </span>
      )}
    </button>
  );
}

export function Sidebar({ activo, onCambiar, abierto, onCerrar }: {
  activo: PaginaId;
  onCambiar: (id: PaginaId) => void;
  abierto: boolean;
  onCerrar: () => void;
}) {
  // Preferencia del usuario (flecha) — solo aplica en pantalla amplia. En
  // pantalla compacta el menú SIEMPRE va angosto (solo íconos), y en móvil
  // el cajón que se abre con ☰ SIEMPRE va completo (con nombres).
  const [colapsadoManual, setColapsadoManual] = useState(false);
  const tamano = useTamanoPantalla();
  const colapsado = tamano === 'compacto' || (tamano === 'amplio' && colapsadoManual);
  // El tooltip de los ítems del menú se maneja aquí (fuera del <nav>, que
  // tiene scroll vertical) para que NO quede recortado por el overflow del
  // contenedor con scroll — así siempre se sobrepone visible al sidebar.
  const [tooltipItem, setTooltipItem] = useState<{ texto: string; top: number; esBloqueo: boolean } | null>(null);
  const esAdmin = tieneAcceso('accesosCai') && !esModoConsulta();
  const contadorCai = useContadorCuentas(esAdmin);
  const sesionCuenta = useSesionCuenta();
  const sesionAdmin = useSesionAdmin();
  const cerrarSesion = sesionCuenta?.salir ?? sesionAdmin?.salir;
  // Tema de temporada (solo del 15 al 31 de octubre; el 1 de noviembre vuelve solo al normal).
  const halloween = useTemporadaHalloween();
  // Navidad institucional (1–31 dic 2026, solo administrador): colores en styles/tema-navidad.css.
  const navidad = useNavidad();

  // ── Indicador deslizante del ítem activo ──
  // Un solo fondo (mismo color y barra lateral de siempre) que se desliza
  // suavemente hasta el ítem elegido; el texto y el ícono cambian de color
  // con una transición corta. Respeta prefers-reduced-motion (index.css).
  const navRef = useRef<HTMLElement>(null);
  const listaRef = useRef<HTMLDivElement>(null);
  const botones = useRef(new globalThis.Map<PaginaId, HTMLButtonElement>());
  const registrar = useCallback((id: PaginaId, el: HTMLButtonElement | null) => {
    if (el) botones.current.set(id, el); else botones.current.delete(id);
  }, []);
  const [indicador, setIndicador] = useState<{ top: number; alto: number; animar: boolean } | null>(null);
  const medir = useCallback((animar: boolean) => {
    const el = botones.current.get(activo);
    if (!el || el.getAttribute('aria-current') !== 'page') { setIndicador(null); return; }
    const top = el.offsetTop, alto = el.offsetHeight;
    setIndicador((prev) => (prev && prev.top === top && prev.alto === alto ? prev : { top, alto, animar: animar && prev !== null }));
  }, [activo]);
  // Al cambiar de módulo: se desliza. Al cambiar el ancho del menú: se reubica sin animar.
  useLayoutEffect(() => { medir(true); }, [medir]);
  useLayoutEffect(() => { medir(false); }, [colapsado, esAdmin, medir]);
  useEffect(() => {
    const lista = listaRef.current;
    if (!lista || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => medir(false));
    ro.observe(lista);
    return () => ro.disconnect();
  }, [medir]);
  // Si el ítem activo queda fuera de la vista del menú, el menú se desplaza suave hasta él.
  useEffect(() => {
    const nav = navRef.current, el = botones.current.get(activo);
    if (!nav || !el) return;
    const arriba = el.offsetTop - 8, abajo = el.offsetTop + el.offsetHeight + 8;
    if (arriba >= nav.scrollTop && abajo <= nav.scrollTop + nav.clientHeight) return;
    const reducido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    nav.scrollTo({ top: Math.max(0, arriba < nav.scrollTop ? arriba : abajo - nav.clientHeight), behavior: reducido ? 'auto' : 'smooth' });
  }, [activo]);

  return (
    <>
      {abierto && <div className="fixed inset-0 z-30 bg-black/30 md:hidden" onClick={onCerrar} />}
      {/* CAUSA del espacio en blanco a media pantalla: antes este <aside>
          llevaba "relative" y "fixed" a la vez. En Tailwind v4 "relative"
          queda después en el CSS y gana, así que por debajo de 1024 px el
          menú NO salía del flujo: se corría hacia la izquierda (fuera de
          vista) pero seguía ocupando sus 256 px — de ahí la franja vacía.
          Ahora: en móvil es "fixed" (cajón encima del contenido); desde
          768 px es "relative" (ocupa su ancho real y el resto del dashboard
          se reacomoda en el espacio que queda). */}
      <aside
        data-sidebar
        className={clsx(
          'fixed inset-y-0 left-0 z-40 flex shrink-0 transform flex-col transition-[width,transform] duration-300 ease-in-out md:relative md:translate-x-0',
          halloween ? 'bg-[linear-gradient(180deg,#0a3d39_0%,#08332f_55%,#062925_100%)]' : 'bg-[#0a3d39]',
          colapsado ? 'w-[68px]' : 'w-[260px]',
          abierto ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {halloween && <DecoracionHalloween colapsado={colapsado} />}
          <div className={clsx('relative z-10 flex shrink-0 items-center border-b border-white/10', colapsado ? 'justify-center px-2 py-4' : 'gap-3 px-4 py-4')}>
            <div className="group relative shrink-0">
              {/* Escudo recortado sobre fondo transparente y a mayor resolución
                  (escudo-sidebar.png): ocupa todo el círculo blanco, sin el
                  recuadro blanco pixelado del archivo original. */}
              <div className={clsx('relative flex items-center justify-center rounded-full bg-white p-[2px] shadow-[0_2px_6px_rgba(0,0,0,0.25)] ring-2 ring-white/20', colapsado ? 'h-10 w-10' : 'h-[50px] w-[50px]')}>
                <img src="/assets/escudo-sidebar.png" alt="Escudo Policía Nacional" className="h-full w-full object-contain" draggable={false} />
                {navidad && <EscudoConGorro />}
              </div>
              {colapsado && <TooltipLateral texto="Sistema Integral de Información Policial — MEPOY" />}
            </div>
            {!colapsado && (
              <div className="min-w-0 flex-1">
                <p className="text-[11.5px] font-extrabold uppercase leading-[1.25] tracking-[0.02em] text-white">Sistema Integral de Información Policial</p>
                <p className="mt-0.5 truncate text-[13px] font-extrabold tracking-[0.04em] text-white">— MEPOY <span className="text-[11.5px] font-medium tracking-normal text-emerald-100/75">· Popayán</span></p>
              </div>
            )}
            {!colapsado && (
              <button aria-label="Cerrar menú" className="text-emerald-100/70 hover:text-white md:hidden" onClick={onCerrar}>
                <X size={20} />
              </button>
            )}
          </div>
        {/* Botón contraer / expandir: montado SOBRE la línea del borde derecho
            del menú (mitad adentro, mitad afuera), a la altura del escudo —
            el mismo botón y en el mismo lugar con el menú abierto o contraído. */}
        {tamano === 'amplio' && (
          <button
            type="button"
            onClick={() => setColapsadoManual((v) => !v)}
            title={colapsado ? 'Expandir menú' : 'Contraer menú'}
            aria-label={colapsado ? 'Expandir menú' : 'Contraer menú'}
            className="absolute -right-[15px] top-[27px] z-50 flex h-[30px] w-[30px] items-center justify-center rounded-full border-2 border-[#0a3d39] bg-white text-[#0a3d39] shadow-[0_2px_6px_rgba(0,0,0,0.2)] transition-colors hover:bg-[#e3f2ef] hover:text-[#116762]"
          >
            {colapsado ? <ChevronsRight size={16} strokeWidth={2.4} /> : <ChevronsLeft size={16} strokeWidth={2.4} />}
          </button>
        )}

        {/* ── Secciones del menú ── */}
        <nav ref={navRef} className={clsx('relative z-10 flex-1 overflow-y-auto py-3', colapsado ? 'px-2' : 'px-3')}>
          <div ref={listaRef} className="relative">
          {indicador && (
            <div
              aria-hidden
              data-nav-indicador
              className={clsx(
                'pointer-events-none absolute inset-x-0 top-0 z-0 rounded-lg bg-[#1d6f68] shadow-sm',
                indicador.animar && 'transition-[transform,height] duration-[380ms] ease-[cubic-bezier(0.22,0.61,0.36,1)]',
              )}
              style={{ transform: `translateY(${indicador.top}px)`, height: indicador.alto }}
            >
              <span className="absolute inset-y-1 left-0 w-1 rounded-r-full bg-[#5eead4]" />
            </div>
          )}
          {GRUPOS.filter((g) => (!g.soloCompleto || !esModoConsulta()) && (!g.soloAdmin || esAdmin))
            // Perfil piloto (/piloto): solo los módulos autorizados; los demás
            // DESAPARECEN (no se muestran atenuados) y una sección sin
            // módulos visibles no se muestra. Mismos estilos de siempre.
            .map((g) => (obtenerModoAcceso() === 'piloto' ? { ...g, items: g.items.filter((item) => tieneAcceso(item.id as Parameters<typeof tieneAcceso>[0])) } : g))
            .filter((g) => g.items.length > 0)
            .map((grupo, gi) => (
            <div key={grupo.titulo} className={clsx(gi > 0 && (colapsado ? 'mt-2.5 border-t border-white/10 pt-2.5' : 'mt-3 border-t border-white/10 pt-3'))}>
              {!colapsado && (
                <p className="mb-1.5 flex items-center gap-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-emerald-100/55">
                  {grupo.titulo}
                  <span className="h-px w-6 bg-emerald-100/30" />
                </p>
              )}
              <div className="flex flex-col gap-0.5">
                {grupo.items.filter((item) => !(item.id === 'planCandado' && obtenerModoAcceso())).map((item) => (
                  <ItemBoton
                    key={item.id}
                    item={item}
                    activo={activo}
                    onCambiar={onCambiar}
                    onCerrar={onCerrar}
                    colapsado={colapsado}
                    onHover={(texto, top, esBloqueo) => setTooltipItem({ texto, top, esBloqueo })}
                    onSalir={() => setTooltipItem(null)}
                    halloween={halloween}
                    indicadorListo={indicador !== null}
                    registrar={registrar}
                    insignia={item.id === 'accesosCai' && contadorCai ? { texto: String(contadorCai.hoy), titulo: `${contadorCai.hoy} ingreso(s) hoy · ${contadorCai.enLinea} en línea ahora` } : null}
                  />
                ))}
              </div>
            </div>
          ))}
          </div>
        </nav>

        {/* Tooltip flotante de los ítems (fuera del <nav> con scroll para que nunca se recorte). */}
        {tooltipItem && (colapsado || tooltipItem.esBloqueo) && (
          <span
            className={clsx(
              'pointer-events-none absolute z-50 -translate-y-1/2 whitespace-nowrap rounded-lg bg-[#10233f] px-3 py-2 text-[13px] font-semibold text-white shadow-lg',
              colapsado ? 'left-[76px]' : 'left-[268px]',
            )}
            style={{ top: tooltipItem.top }}
          >
            {tooltipItem.texto}
            <span className="absolute left-0 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-[#10233f]" />
          </span>
        )}

        {navidad && !colapsado && <ArbolNavidadSidebar />}
        {/* ── Pie institucional ── */}
        <div className={clsx('relative z-10 shrink-0 border-t border-white/10', colapsado ? 'flex justify-center px-2 py-3' : 'flex items-center gap-3 px-4 py-3')}>
          <div className="group relative shrink-0">
            <div className={clsx('flex items-center justify-center rounded-full border border-white/25 bg-white/5', colapsado ? 'h-10 w-10' : 'h-12 w-12')}>
              <img src="/assets/icono-analitica.svg" alt="Análisis de datos" className={colapsado ? 'h-7 w-7' : 'h-8 w-8'} />
            </div>
            {colapsado && <TooltipLateral texto="Elaborado por: Ing. Jonathan Gomez · v2026.12.22 · v337" posicion="arriba" />}
          </div>
          {!colapsado && (
            <div className="min-w-0">
              {esModoConsulta() && (
                <p className="flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wide text-amber-300">
                  <Eye size={11} /> Modo consulta — solo lectura
                </p>
              )}
              {sesionAdmin && <p className="text-[11px] font-bold uppercase tracking-wide text-[#5eead4]">Administrador</p>}
              {obtenerModoAcceso() && (
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#5eead4]">
                  {obtenerModoAcceso() === 'piloto' ? 'Cuenta piloto · consulta' : 'Cuenta interna'}
                </p>
              )}
              <p className="truncate text-[11.5px] text-emerald-100/75">Elaborado por: <span className="font-semibold text-white">Ing. Jonathan Gomez</span></p>
              <p className="text-[10.5px] text-emerald-100/50">v2026.12.22 · v337</p>
            </div>
          )}
        </div>
        {cerrarSesion && (
          <button
            type="button"
            onClick={cerrarSesion}
            title="Cerrar sesión"
            className={clsx('relative z-10 mb-3 flex shrink-0 items-center justify-center gap-2 rounded-lg border border-white/20 bg-[#0a3d39]/60 py-2 text-[12.5px] font-semibold text-white/90 hover:bg-white/10', colapsado ? 'mx-2' : 'mx-4')}
          >
            <LogOut size={15} /> {!colapsado && 'Cerrar sesión'}
          </button>
        )}
        {/* Halloween: zombi decorativo saliendo del suelo, debajo de «Cerrar
            sesión». Solo con el menú expandido y si la pantalla tiene altura
            suficiente (si no, se oculta para no quitarle espacio al menú).
            No recibe clics. Imagen WebP con transparencia real. */}
        {halloween && !colapsado && (
          <div className="pointer-events-none relative z-10 -mt-2 flex shrink-0 justify-end pr-1 [@media(max-height:780px)]:hidden" aria-hidden data-zombi-sidebar="1">
            {/* Animación sutil (solo CSS, sin librerías): el cuerpo «respira» e
                intenta levantarse (sube ≤3 px y se inclina <1°, girando sobre la
                base para que la tierra casi no se mueva); los ojos —ubicados en
                la imagen en (56 %, 35 %) y (68 %, 43 %)— pulsan con un brillo
                que solo SUMA luz (mezcla «screen»), sin tapar ni deformar; y una
                neblina tenue cubre el borde del suelo. Con «reducir movimiento»
                todo queda quieto. Las manos no se animan: la imagen es una sola
                capa y separarlas dejaría huecos. */}
            <style>{`
              @keyframes zb-cuerpo { 0%,100% { transform: translateY(0) rotate(-0.8deg) } 45% { transform: translateY(-3px) rotate(0.6deg) } 70% { transform: translateY(-1.5px) rotate(0.2deg) } }
              @keyframes zb-ojos { 0%,100% { opacity: .35 } 50% { opacity: .75 } }
              @keyframes zb-niebla { 0%,100% { transform: translateX(-6px); opacity: .8 } 50% { transform: translateX(6px); opacity: 1 } }
              .zb-cuerpo { animation: zb-cuerpo 4.5s ease-in-out infinite; transform-origin: 50% 100%; will-change: transform }
              .zb-ojo { animation: zb-ojos 3.8s ease-in-out infinite }
              .zb-niebla { animation: zb-niebla 7s ease-in-out infinite }
              @media (prefers-reduced-motion: reduce) {
                .zb-cuerpo, .zb-niebla { animation: none; transform: none }
                .zb-ojo { animation: none; opacity: .45 }
              }
            `}</style>
            <div className="relative w-[200px] overflow-hidden pt-1.5" data-zombi-escena="1">
              <div className="zb-cuerpo relative">
                <img src="/assets/zombi-sidebar.webp" alt="" width={200} height={166} draggable={false} className="block h-auto w-[200px] select-none" />
                {([[55.9, 35.4], [68, 43.2]] as const).map(([x, y]) => (
                  <span
                    key={x}
                    className="zb-ojo absolute h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full mix-blend-screen"
                    style={{ left: `${x}%`, top: `${y}%`, background: 'radial-gradient(circle, rgba(236,252,170,0.95) 0%, rgba(190,242,100,0.5) 35%, rgba(163,230,53,0) 70%)' }}
                    data-zombi-ojo="1"
                  />
                ))}
              </div>
              {/* Neblina verde petróleo sobre el borde del suelo */}
              <div className="zb-niebla absolute inset-x-[-8px] bottom-0 h-7" style={{ background: 'radial-gradient(ellipse 55% 100% at 30% 100%, rgba(8,51,47,0.55), transparent 70%), radial-gradient(ellipse 50% 90% at 75% 100%, rgba(10,61,57,0.5), transparent 70%)' }} />
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
