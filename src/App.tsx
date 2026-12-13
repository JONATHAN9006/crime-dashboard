import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { sincronizarCapasDesdeServidor } from './data/geoSync';
import { DataProvider, useData } from './context/DataContext';
import { Sidebar, type PaginaId } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { FilterPanel } from './components/filters/FilterPanel';
import { ResumenEjecutivo } from './pages/ResumenEjecutivo';
import { AnalisisUnidad } from './pages/AnalisisUnidad';
import { OperatividadUnidad } from './pages/OperatividadUnidad';
import { Rnmc } from './pages/Rnmc';
import { Macri } from './pages/Macri';
import { Irisp1 } from './pages/Irisp1';
import { UltimasSemanas } from './pages/UltimasSemanas';
import { MatrizCalor } from './pages/MatrizCalor';
import { MapaGeorreferenciacion } from './pages/MapaGeorreferenciacion';
import { IndicadoresTasaCosec } from './pages/IndicadoresTasaCosec';
import { Comparativo } from './pages/Comparativo';
import { TablaDatos } from './pages/TablaDatos';
import { CalidadDatos } from './pages/CalidadDatos';
import { ProductosEsperados } from './pages/ProductosEsperados';
import { AgenteIAFlotante } from './components/analitica/AgenteIAFlotante';
import { obtenerModoAcceso, rutaValida } from './utils/modoAcceso';
import { useTemporada } from './config/temporadas';
import { DASHBOARD_ACCESS } from './config/dashboardAccess';
import { AccesosCuentas } from './pages/AccesosCuentas';
import { PlanCandado2026 } from './pages/PlanCandado2026';
import { PuertaCuenta } from './cuentas/PuertaCuenta';
import { PaginaNoDisponible } from './cuentas/PaginaNoDisponible';
import { AvisoTendencia } from './components/filters/AvisoTendencia';
import { PuertaAdmin } from './admin/PuertaAdmin';
import { tieneAcceso } from './utils/permisos';
// Centro de Inteligencia: solo administrador; su código se descarga aparte
// (las cuentas interno y piloto nunca lo cargan).
const CentroInteligencia = lazy(() => import('./inteligencia/CentroInteligencia').then((m) => ({ default: m.CentroInteligencia })));
function PaginaCentroInteligencia() {
  return <Suspense fallback={<div className="p-6 text-sm text-slate-500">Cargando Centro de Inteligencia…</div>}><CentroInteligencia /></Suspense>;
}

// Protección de RUTA, no solo de menú: aunque algo intente abrir una página
// no autorizada para el modo actual (/piloto, /cai, /jefe…), se muestra
// Inicio / Resumen en su lugar. El administrador (ruta raíz) lo ve todo.
function paginaPermitida(p: PaginaId): boolean {
  return p in PAGINAS && tieneAcceso(p as Parameters<typeof tieneAcceso>[0]);
}

const PAGINAS: Record<PaginaId, React.ComponentType> = {
  resumen: ResumenEjecutivo,
  unidad: AnalisisUnidad,
  operatividadUnidad: OperatividadUnidad,
  rnmc: Rnmc,
  irisp1: Irisp1,
  macri: Macri,
  ultimasSemanas: UltimasSemanas,
  matrizCalor: MatrizCalor,
  mapa: MapaGeorreferenciacion,
  tasaCosec: IndicadoresTasaCosec,
  comparativo: Comparativo,
  tabla: TablaDatos,
  calidad: CalidadDatos,
  productos: ProductosEsperados,
  accesosCai: AccesosCuentas,
  planCandado: PlanCandado2026,
  centroInteligencia: PaginaCentroInteligencia,
};

// El mapa, "Indicadores Tasa Cosec" y "Productos Esperados" pueden abrirse
// aunque todavía no haya datos cargados — ninguno de los tres depende de la
// base de datos de delitos.
const PAGINAS_SIN_DATOS: PaginaId[] = ['mapa', 'tasaCosec', 'productos', 'rnmc', 'irisp1', 'macri', 'accesosCai', 'planCandado'];

// Páginas que NO muestran el panel de filtros generales de delitos: el mapa
// tiene el suyo propio, IRISP1 también (sus campos — Estado, Existencia,
// Fuente, Clase — no existen en Delictividad) y MACRI es una tabla de
// seguimiento de objetivos que cruza Delictividad por su cuenta.
// El mapa YA usa el filtro principal (una sola fuente de verdad): lo que se
// filtra aquí —delito, modalidad, estación, fechas…— se ve también en el mapa.
// Plan Candado tiene su propia barra compacta (Estación y CAI son los del filtro principal).
const PAGINAS_SIN_FILTRO_GENERAL: PaginaId[] = ['irisp1', 'macri', 'accesosCai', 'planCandado'];

// Pantalla de carga; en el enlace piloto muestra el avance de la descarga.
function CargandoInformacion() {
  const [pct, setPct] = useState<number | null>(null);
  useEffect(() => {
    const f = (e: Event) => setPct((e as CustomEvent<number>).detail);
    window.addEventListener('mepoy-progreso-carga', f);
    return () => window.removeEventListener('mepoy-progreso-carga', f);
  }, []);
  return (
    <div className="flex h-64 flex-col items-center justify-center gap-2 text-sm text-slate-400">
      <span>Cargando información{pct !== null ? ` · ${pct} %` : '...'}</span>
      {pct !== null && (
        <span className="h-1.5 w-56 overflow-hidden rounded-full bg-slate-200">
          <span className="block h-full rounded-full bg-[#116762] transition-all" style={{ width: `${pct}%` }} />
        </span>
      )}
    </div>
  );
}

function Shell() {
  const [pagina, setPagina] = useState<PaginaId>('resumen');
  const [menuAbierto, setMenuAbierto] = useState(false);
  const { loading, loadError, records } = useData();
  const paginaSegura: PaginaId = paginaPermitida(pagina) ? pagina : 'resumen';
  const Pagina = PAGINAS[paginaSegura];
  const requiereDatos = !PAGINAS_SIN_DATOS.includes(paginaSegura);
  const cambiarPagina = (p: PaginaId) => setPagina(paginaPermitida(p) ? p : 'resumen');
  // Al abrir otro módulo, el contenido vuelve arriba: suave si está cerca,
  // directo si está muy abajo (el módulo nuevo ya entra con fundido).
  const mainRef = useRef<HTMLElement>(null);
  const primeraVez = useRef(true);
  useEffect(() => {
    if (primeraVez.current) { primeraVez.current = false; return; }
    const main = mainRef.current;
    if (!main || main.scrollTop === 0) return;
    const reducido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    main.scrollTo({ top: 0, behavior: !reducido && main.scrollTop <= main.clientHeight ? 'smooth' : 'auto' });
  }, [paginaSegura]);

  return (
    <div data-app-shell className="flex h-screen overflow-hidden bg-slate-50">
      <Sidebar activo={paginaSegura} onCambiar={cambiarPagina} abierto={menuAbierto} onCerrar={() => setMenuAbierto(false)} />
      <div data-columna-principal className="flex min-w-0 flex-1 flex-col">
        <Header onAbrirMenu={() => setMenuAbierto(true)} />
        <main ref={mainRef} data-contenido-principal className="flex-1 overflow-y-auto px-4 py-5 lg:px-6">
          {loading && (
            <CargandoInformacion />
          )}
          {!loading && loadError && records.length === 0 && requiereDatos && (
            <div className="mx-auto max-w-lg rounded-xl border border-amber-200 bg-amber-50 p-5 text-center text-sm text-amber-800">
              {loadError}
            </div>
          )}
          {!loading && (records.length > 0 || !requiereDatos) && (
            <div className="space-y-5">
              {/* El Mapa de Georreferenciación tiene su PROPIO panel de
                  filtros (dentro de la página misma) — los filtros
                  generales del dashboard no se muestran ahí, mientras que
                  el resto de los módulos los sigue usando exactamente igual
                  que siempre. */}
              {records.length > 0 && !PAGINAS_SIN_FILTRO_GENERAL.includes(paginaSegura) && <FilterPanel />}
              {records.length > 0 && <AvisoTendencia />}
              {/* Cambio de módulo: aparece con un fundido corto (solo opacidad, sin transform, para no afectar modales fijos). */}
              <div key={paginaSegura} data-pagina-animada className="s2ip-aparecer">
                <Pagina />
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  // Cualquier ruta que no sea uno de los tres enlaces (p. ej. la antigua
  // /interno, o /jefe y /cai) muestra solo «Página no disponible»: no abre
  // el ingreso ni, con una sesión guardada, el dashboard.
  if (!rutaValida()) return <PaginaNoDisponible />;
  return <AppEnlaceValido />;
}

function AppEnlaceValido() {
  const modoAcceso = obtenerModoAcceso();
  // Tema de temporada por fecha (p. ej. Navidad, solo administrador): se marca
  // en <html data-temporada> y los estilos centrales (styles/tema-navidad.css)
  // hacen el resto. Fuera de la vigencia el atributo no existe.
  const temporada = useTemporada();
  useEffect(() => {
    const raiz = document.documentElement;
    if (temporada) raiz.setAttribute('data-temporada', temporada); else raiz.removeAttribute('data-temporada');
  }, [temporada]);
  const accesoAnalistaIA = !modoAcceso || DASHBOARD_ACCESS[modoAcceso].analistaIA;
  // Capas geográficas compartidas (shapefiles que cargaron otros equipos):
  // se traen al abrir el dashboard, en segundo plano, para que el mapa y
  // Microgerencia las tengan sin que nadie tenga que volver a subirlas.
  useEffect(() => {
    sincronizarCapasDesdeServidor().catch((e) => console.warn('[Capas compartidas] No se pudo sincronizar al abrir:', e));
  }, []);
  const app = (
    <DataProvider>
      <Shell />
      {/* Flotante, fuera del intercambio de páginas: disponible en
          Indicadores, Análisis por Unidad, Resumen o cualquier otra
          pantalla, sin necesidad de una página dedicada. Se oculta por
          completo (bloqueo funcional real, no solo visual) si está
          deshabilitado para el modo de acceso actual (/jefe). */}
      {accesoAnalistaIA && <AgenteIAFlotante />}
    </DataProvider>
  );
  // TRES enlaces, cada uno con su propia pantalla de ingreso validada en el
  // servidor: "/" administrador, RUTA_INTERNO (config/rutasAcceso.ts) y "/piloto". Nada del dashboard
  // (ni los datos) se carga antes de ingresar.
  if (modoAcceso === 'interno' || modoAcceso === 'piloto') return <PuertaCuenta>{app}</PuertaCuenta>;
  return <PuertaAdmin>{app}</PuertaAdmin>;
}
