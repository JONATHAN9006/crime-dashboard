// Puente entre Microgerencia y el sistema de mapas — genera una imagen
// real (calles + mapa de calor) para incrustar en el PDF, reutilizando las
// MISMAS capas y puntos que ya se cargaron en "Mapa / Georreferenciación"
// (se leen directo de su almacenamiento local, sin que el usuario tenga
// que tener esa página abierta). Si no hay capas o puntos cargados
// todavía, devuelve undefined — el PDF ya sabe mostrar la lista de
// delitos como respaldo cuando no hay imagen disponible.
import { cargarCapas, estiloDeElemento } from './geoStorage';
import { cargarCapasPuntos } from './puntosStorage';
import { generarDataUrlPoligonoAislado, type OpcionesPoligonoAislado } from '../utils/exportarPoligonoMapa';
/**
 * Mapa de la lámina ejecutiva: IGUAL al de «Mapa / Georreferenciación» —
 * calles de fondo en toda la imagen, los polígonos de la unidad con su borde
 * y el MISMO mapa de calor (Kernel) — en la proporción exacta de la caja.
 * Puede además acotar los puntos a una zona de atención o a unos barrios.
 */
export interface EstiloMapaLamina {
  aspecto: number; ancho?: number; zona?: string; barrios?: readonly string[];
  /** Fondo transparente: calles y calor solo dentro de los polígonos (Mapa de Seguridad del Territorio). */
  transparente?: boolean;
  /** Mapa general con las estaciones rurales (Timbío, Coconuco y Sotará/Paispamba) además de Norte y Sur. */
  incluirRurales?: boolean;
  /** Flechas con los barrios más afectados (Mapa de Seguridad por estación). */
  flechas?: import('../utils/barriosAfectados').FlechaBarrio[];
  escalaFlechas?: number;
}

// ── Estilo que el usuario dejó en «Mapa / Georreferenciación» ──────────
// (se guarda en este navegador): paleta del calor, colores de CAI y capas
// «colorear por casos». La lámina dibuja el mapa con ESOS mismos colores.
const PALETA_CALOR: { id: string; hex: string }[] = [
  { id: 'verde', hex: '#22c55e' }, { id: 'verde-lima', hex: '#a3e635' }, { id: 'amarillo', hex: '#facc15' },
  { id: 'naranja', hex: '#f97316' }, { id: 'rojo', hex: '#dc2626' },
];
const PALETA_CAI_DEFECTO = ['#3b82f6', '#ef4444', '#22c55e', '#a855f7', '#f97316', '#14b8a6', '#eab308', '#ec4899'];
function leerLocal<T>(clave: string, defecto: T): T {
  try { const v = JSON.parse(localStorage.getItem(clave) || 'null'); return (v ?? defecto) as T; } catch { return defecto; }
}
/** Igual a la escala de «colorear por casos» de la pantalla del mapa. */
function colorPorIntensidad(valor: number, max: number): string {
  if (max === 0 || valor === 0) return '#eef2f0';
  const i = valor / max;
  if (i < 0.2) return '#c7ecd3';
  if (i < 0.4) return '#8fd6a3';
  if (i < 0.6) return '#f5d949';
  if (i < 0.8) return '#f2a340';
  return '#d92b2b';
}
const normEspacios = (v: unknown) => normalizar(v).replace(/\s+/g, ' ');

async function estiloUsuario(features: any[], puntos: any[]) {
  const ids = leerLocal<string[]>('mepoy-paleta-calor-delitos', PALETA_CALOR.map((o) => o.id));
  const colores = PALETA_CALOR.map((o) => (ids.includes(o.id) ? o.hex : null));
  const coloresCai = leerLocal<Record<string, string>>('mepoy-colores-cai', {});
  let colorearCai = false;
  try { colorearCai = localStorage.getItem('mepoy-colorear-zonas-cai') === '1'; } catch { /* sin almacenamiento */ }

  // Capa de origen de cada polígono (por sus propiedades).
  const capas = await cargarCapas();
  const capaDe = new Map<string, (typeof capas)[number]>();
  for (const c of capas) for (const f of extraerFeatures(c.geojson)) capaDe.set(JSON.stringify(f?.properties ?? {}), c);

  // Conteos por dimensión con los MISMOS puntos del mapa.
  const valorPunto = (p: any, dim: string) => dim === 'estacion' ? p.estacionCorta : dim === 'cuadrante' ? p.fila?.ZONA : p.fila?.BARRIO;
  const conteos = new Map<string, Map<string, number>>();
  const conteoDe = (dim: string) => {
    let m = conteos.get(dim);
    if (!m) { m = new Map(); for (const p of puntos) { const k = normEspacios(valorPunto(p, dim)); if (k) m.set(k, (m.get(k) ?? 0) + 1); } conteos.set(dim, m); }
    return m;
  };
  const nombreCaiDe = (f: any): string | null => {
    for (const v of Object.values(f?.properties ?? {})) if (typeof v === 'string' && /^CAI\s+\S/i.test(v.trim())) return v.trim();
    return null;
  };
  const caisOrdenados = Array.from(new Set(features.map(nombreCaiDe).filter((x): x is string => !!x))).sort((a, b) => {
    const na = Number(a.match(/\d+/)?.[0]), nb = Number(b.match(/\d+/)?.[0]);
    return !isNaN(na) && !isNaN(nb) && na !== nb ? na - nb : a.localeCompare(b);
  });
  const rellenos: { anillos: [number, number][][]; color: string; opacidad: number }[] = [];
  for (const f of features) {
    const capa = capaDe.get(JSON.stringify(f?.properties ?? {}));
    if (capa?.colorearPorCasos && capa.dimension && capa.campoUnion) {
      const m = conteoDe(capa.dimension);
      const max = Math.max(0, ...m.values());
      rellenos.push({ anillos: extraerAnillosDeFeature(f), color: colorPorIntensidad(m.get(normEspacios(f?.properties?.[capa.campoUnion])) ?? 0, max), opacidad: 0.65 });
      continue;
    }
    // Color / transparencia que el usuario le dio al polígono o a su capa.
    const propio = estiloDeElemento(capa, f, capa?.campoUnion ?? null);
    const colorPropio = propio?.color ?? capa?.color ?? null;
    if (colorPropio) {
      rellenos.push({ anillos: extraerAnillosDeFeature(f), color: colorPropio, opacidad: (propio?.opacidad ?? capa?.opacidad ?? 25) / 100 });
      continue;
    }
    const cai = colorearCai ? nombreCaiDe(f) : null;
    if (cai) {
      const clave = Object.keys(coloresCai).find((k) => normEspacios(k) === normEspacios(cai));
      const color = clave ? coloresCai[clave] : PALETA_CAI_DEFECTO[Math.max(0, caisOrdenados.indexOf(cai)) % PALETA_CAI_DEFECTO.length];
      rellenos.push({ anillos: extraerAnillosDeFeature(f), color, opacidad: 0.25 });
    }
  }
  return { colores, rellenos };
}

async function renderizarMapa(estilo: EstiloMapaLamina | undefined, op: OpcionesPoligonoAislado): Promise<string> {
  if (!estilo) return generarDataUrlPoligonoAislado(op);
  const feats: any[] = op.feature?.type === 'FeatureCollection' ? op.feature.features ?? [] : [op.feature];
  const usuario = await estiloUsuario(feats, op.puntos as any[]).catch(() => null);
  return generarDataUrlPoligonoAislado({
    ...op,
    margen: 0.05,
    aspectoObjetivo: estilo.aspecto,
    anchoLienzo: estilo.ancho ?? 900,
    mostrarCalles: true,
    fondoCompleto: !estilo.transparente,
    // Igual que la pantalla: relleno verde suave en cada polígono, encima
    // los colores que el usuario configuró y el calor con SU paleta.
    opacidadPoligono: 0.15,
    opacidadCalor: 0.88,
    ...(usuario ? { colores: usuario.colores, rellenos: usuario.rellenos } : {}),
    ...(estilo.flechas?.length ? { flechas: estilo.flechas, escalaFlechas: estilo.escalaFlechas } : {}),
  });
}
import { MAPA_ESTACION, MAPA_CAI, MAPA_CUADRANTE } from './db2Mapeos';
import { elegirColumnaFechaConfiable, extraerFechaDePunto } from '../utils/fechaPunto';
import type { NodoMicrogerencia } from './microgerencia';

function normalizar(v: unknown): string {
  return String(v ?? '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function extraerFeatures(geojson: any): any[] {
  return Array.isArray(geojson) ? geojson.flatMap((g) => g.features || []) : geojson?.features || [];
}

// Nombres cortos de estación (los que ya usa el resto del dashboard, ej.
// "E-Norte") — se arma a partir de los VALORES de la misma tabla que
// traduce el dataset principal, para no duplicar la lista a mano.
export const NOMBRES_ESTACION_CORTOS = new Set(Object.values(MAPA_ESTACION));

// Microgerencia nombra sus propios nodos con la forma LARGA ("Estación
// Norte", ver NOMBRES_ESTACION en useMicrogerencia.ts) — no con la corta
// ("E-Norte") que usa el resto del dashboard. Confirmado en producción:
// por esta diferencia de nombre, el chequeo "¿esto es un nodo de
// Estación?" en ModalMicrogerencia.tsx nunca coincidía, así que la imagen
// del mapa JAMÁS se generaba para Estación Norte/Sur — no era un límite
// de los datos ni de las capas, era una comparación de texto que nunca
// iba a coincidir. Esta función reconoce CUALQUIERA de las dos formas.
const NOMBRES_ESTACION_LARGOS = new Set(Object.values(MAPA_ESTACION).map((corto) => `ESTACION ${normalizar(corto).replace(/^E-/, '')}`));
export function esNombreDeEstacion(nombre: string): boolean {
  const norm = normalizar(nombre);
  return NOMBRES_ESTACION_CORTOS.has(nombre) || NOMBRES_ESTACION_LARGOS.has(norm);
}

// Los nombres de CAI varían más que los de Estación (numerados "CAI 4" en
// los datos nuevos, o "CAI Comuna Cuatro" en el histórico) — en vez de una
// lista cerrada, se reconoce cualquier nodo que EMPIECE con "CAI", que es
// el patrón real de todos los nombres de CAI que usa el dashboard.
export const NOMBRES_CAI_CORTOS = new Set(Object.values(MAPA_CAI));
export function esNombreDeCai(nombre: string): boolean {
  return /^CAI\b/i.test(nombre.trim());
}

// Busca, entre todas las capas cargadas, la que trae los polígonos de
// Estación — probando cada columna de una muestra de features hasta
// encontrar una cuyos valores (crudos o ya traducidos) coincidan con
// nombres de estación conocidos.
async function localizarCapaDeEstaciones() {
  let capas = await cargarCapas();
  if (capas.length === 0) {
    // Justo después de un refresco de página, la base de datos local
    // puede tardar un instante en quedar lista — se reintenta una vez
    // después de una pequeña espera antes de darlo por vacío de verdad.
    await new Promise((r) => setTimeout(r, 400));
    capas = await cargarCapas();
  }
  if (capas.length === 0) {
    console.warn('[Microgerencia→Mapa] cargarCapas() no devolvió ninguna capa — no hay shapefiles guardados en este navegador.');
    return null;
  }
  for (const capa of capas) {
    const feats = extraerFeatures(capa.geojson).slice(0, 200);
    if (feats.length === 0) continue;

    // Si esta capa ya tiene un campo elegido a mano (el mismo selector de
    // respaldo del Mapa, para cuando la detección automática no basta),
    // se usa ESE directamente — sin necesidad de que vuelva a adivinar.
    if ((capa as any).campoUnion) {
      const columna = (capa as any).campoUnion as string;
      const valores = feats.map((f) => normalizar(f?.properties?.[columna]));
      const pareceEstacion = valores.some((v) => Object.keys(MAPA_ESTACION).some((k) => normalizar(k) === v)) || feats.some((f) => NOMBRES_ESTACION_CORTOS.has(f?.properties?.[columna]));
      if (pareceEstacion) return { capa, columna, features: extraerFeatures(capa.geojson) };
    }

    const columnas = Object.keys(feats[0]?.properties ?? {});
    for (const columna of columnas) {
      const coincidencias = feats.filter((f) => {
        const valor = normalizar(f?.properties?.[columna]);
        return NOMBRES_ESTACION_CORTOS.has(f?.properties?.[columna]) || Object.keys(MAPA_ESTACION).some((k) => normalizar(k) === valor);
      });
      if (coincidencias.length >= Math.min(2, feats.length)) return { capa, columna, features: extraerFeatures(capa.geojson) };
    }

    // Respaldo: si el NOMBRE de la capa ya sugiere que es de estaciones
    // (ej. "JURIS_ESTACIONES_2026") pero ninguna columna coincidió por
    // valor, se elige la columna con MENOS valores distintos entre las que
    // no sean puramente numéricas — una Estación real tiene pocos valores
    // únicos (2 a 6), muy distinto de un ID (uno por cada elemento).
    if (/ESTAC/i.test(capa.nombre)) {
      const todosLosFeatures = extraerFeatures(capa.geojson);
      let mejorColumna: string | null = null;
      let menosValores = Infinity;
      for (const columna of columnas) {
        const valores = todosLosFeatures.map((f) => String(f?.properties?.[columna] ?? '').trim());
        if (valores.some((v) => /^\d+$/.test(v))) continue; // descarta columnas puramente numéricas (IDs)
        const unicos = new Set(valores.filter(Boolean));
        if (unicos.size >= 2 && unicos.size < menosValores) {
          menosValores = unicos.size;
          mejorColumna = columna;
        }
      }
      if (mejorColumna) {
        // Se listan TODAS las columnas disponibles (no solo la elegida) —
        // el heurístico de respaldo pudo haber escogido una columna que
        // por casualidad tiene pocos valores únicos (ej. el municipio)
        // sin que esa sea en realidad la columna correcta de Estación; con
        // el listado completo se puede confirmar si existe otra columna
        // más apropiada que el heurístico pasó por alto.
        const resumenColumnas = columnas.map((c) => {
          const valores = todosLosFeatures.map((f) => String(f?.properties?.[c] ?? '').trim()).filter(Boolean);
          const unicos = [...new Set(valores)];
          return `  · "${c}": ${unicos.length} valor(es) distinto(s) — ejemplo(s): ${JSON.stringify(unicos.slice(0, 6))}`;
        }).join('\n');
        console.warn(
          `[Microgerencia→Mapa] "${capa.nombre}" — se detectó por nombre de capa (no por valor); columna elegida por respaldo: "${mejorColumna}" (${menosValores} valores distintos).\n` +
          `Todas las columnas disponibles en esta capa, por si alguna otra es la correcta:\n${resumenColumnas}`,
        );
        return { capa, columna: mejorColumna, features: todosLosFeatures };
      }
    }
  }

  // Diagnóstico: si no se encontró nada, se muestra QUÉ había disponible
  // (capas, columnas y un par de valores de ejemplo de cada una) para
  // poder identificar la causa real en vez de seguir adivinando a ciegas.
  // Se imprime como TEXTO PLANO (no un objeto colapsado) para poder
  // copiarlo directo desde la consola sin tener que expandir nada.
  const detalle = capas.map((capa) => {
    const feats = extraerFeatures(capa.geojson).slice(0, 3);
    const columnas = Object.keys(feats[0]?.properties ?? {});
    const lineas = columnas.map((col) => `      ${col}: ${JSON.stringify(feats.map((f) => f?.properties?.[col]))}`);
    return `  Capa "${capa.nombre}" (campoUnionManual: ${(capa as any).campoUnion ?? 'ninguno'}):\n${lineas.join('\n')}`;
  }).join('\n');
  console.warn(`[Microgerencia→Mapa] Ninguna columna coincidió con nombres de estación. Columnas y valores de ejemplo de cada capa:\n${detalle}`);
  return null;
}

function nombreEstacionDeFeature(feature: any, columna: string): string {
  const crudo = String(feature?.properties?.[columna] ?? '');
  return MAPA_ESTACION[crudo.toUpperCase()] ?? crudo;
}

// Igual que localizarCapaDeEstaciones, pero para la capa de CAI. Es una
// capa DISTINTA (más granular) — se reconoce por nombres que EMPIECEN con
// "CAI" en vez de comparar contra una lista cerrada, ya que el nombre
// exacto varía entre el histórico ("CAI Comuna Cuatro") y los datos nuevos
// ("CAI 4").
export async function localizarCapaDeCai() {
  let capas = await cargarCapas();
  if (capas.length === 0) {
    await new Promise((r) => setTimeout(r, 400));
    capas = await cargarCapas();
  }
  if (capas.length === 0) return null;
  for (const capa of capas) {
    const feats = extraerFeatures(capa.geojson).slice(0, 200);
    if (feats.length === 0) continue;

    if ((capa as any).campoUnion) {
      const columna = (capa as any).campoUnion as string;
      if (feats.some((f) => esNombreDeCai(String(f?.properties?.[columna] ?? '')))) {
        return { capa, columna, features: extraerFeatures(capa.geojson) };
      }
    }

    const columnas = Object.keys(feats[0]?.properties ?? {});
    for (const columna of columnas) {
      const coincidencias = feats.filter((f) => esNombreDeCai(String(f?.properties?.[columna] ?? '')));
      if (coincidencias.length >= Math.min(2, feats.length)) return { capa, columna, features: extraerFeatures(capa.geojson) };
    }

    if (/CAI/i.test(capa.nombre)) {
      const todosLosFeatures = extraerFeatures(capa.geojson);
      let mejorColumna: string | null = null;
      let menosValores = Infinity;
      for (const columna of columnas) {
        const valores = todosLosFeatures.map((f) => String(f?.properties?.[columna] ?? '').trim());
        if (valores.some((v) => /^\d+$/.test(v))) continue;
        const unicos = new Set(valores.filter(Boolean));
        if (unicos.size >= 2 && unicos.size < menosValores) {
          menosValores = unicos.size;
          mejorColumna = columna;
        }
      }
      if (mejorColumna) return { capa, columna: mejorColumna, features: todosLosFeatures };
    }
  }
  console.warn('[Microgerencia→Mapa] Ninguna capa cargada parece tener polígonos de CAI (ningún valor de columna empieza con "CAI").');
  return null;
}

export function nombreCaiDeFeature(feature: any, columna: string): string {
  const crudo = String(feature?.properties?.[columna] ?? '');
  return MAPA_CAI[crudo.toUpperCase()] ?? crudo;
}

// División oficial de CAI por Estación (misma que ya se usa para derivar el
// CAI desde la Zona de Atención — ver RANGOS_CAI_POR_ESTACION en
// csvParser.ts — y confirmada explícitamente por el usuario: Norte = CAI
// 1-4, Sur = CAI 5-10). Se usa para CONSTRUIR el contorno de cada Estación
// (y de "MEPOY General" = las dos juntas) UNIENDO los polígonos de sus
// propios CAI — no depende de tener una capa de Estación aparte, que era
// justo el problema (la única disponible, "JURIS_ESTACIONES_2026", trae
// municipios en vez de la división real de Norte/Sur). Como el CAI SÍ está
// bien cargado y confirmado, esto da un contorno confiable sin necesidad
// de conseguir un shapefile adicional.
const CAI_POR_ESTACION: Record<'NORTE' | 'SUR', Set<string>> = {
  NORTE: new Set(['CAI 1', 'CAI 2', 'CAI 3', 'CAI 4']),
  SUR: new Set(['CAI 5', 'CAI 6', 'CAI 7', 'CAI 8', 'CAI 9', 'CAI 10']),
};

async function construirEstacionDesdeCai(estacion: 'NORTE' | 'SUR' | 'AMBAS'): Promise<{ features: any[]; capaId: string } | null> {
  const localizada = await localizarCapaDeCai();
  if (!localizada) return null;
  const conjunto = estacion === 'AMBAS' ? null : CAI_POR_ESTACION[estacion];
  const features = localizada.features.filter((f) => {
    const nombreCai = nombreCaiDeFeature(f, localizada.columna);
    return conjunto === null ? esNombreDeCai(nombreCai) : conjunto.has(nombreCai);
  });
  return features.length > 0 ? { features, capaId: localizada.capa.id } : null;
}

// Las tres estaciones del Distrito Dos (rurales). A diferencia de Norte y
// Sur — que se construyen uniendo sus CAI — estas NO tienen CAI: su
// polígono sale de la capa de jurisdicción ("JURIS_ESTACIONES_2026"), donde
// cada una aparece como un elemento con su nombre (Timbío, Coconuco,
// Sotará). Esa capa NO sirve para Norte/Sur (trae el municipio completo de
// Popayán), pero sí es la fuente correcta para estas tres.
const ESTACIONES_RURALES = ['E-Timbio', 'E-Coconuco', 'E-Sotara'] as const;

// Motivo por el que un nodo se quedó sin mapa — el PDF lo muestra en vez
// del genérico "Mapa no disponible", para que se sepa QUÉ falta (capa de
// polígonos, puntos con coordenadas, o un error) sin abrir la consola.
const motivosSinMapa = new Map<string, string>();
export function obtenerMotivoSinMapa(nombreNodo: string): string | undefined {
  return motivosSinMapa.get(nombreNodo);
}
function registrarMotivo(nombreNodo: string, motivo: string | null) {
  if (motivo) motivosSinMapa.set(nombreNodo, motivo); else motivosSinMapa.delete(nombreNodo);
}

// Rectángulo que encierra unos puntos (con un poco de aire) — último
// recurso para tener un marco donde dibujar el mapa de calor cuando no se
// encuentra ninguna capa de polígonos para el área.
function rectanguloAlrededor(puntos: { lat: number; lon: number }[]): any {
  const lats = puntos.map((p) => p.lat), lons = puntos.map((p) => p.lon);
  let minLat = Math.min(...lats), maxLat = Math.max(...lats), minLon = Math.min(...lons), maxLon = Math.max(...lons);
  const dLat = Math.max(maxLat - minLat, 0.01) * 0.15, dLon = Math.max(maxLon - minLon, 0.01) * 0.15;
  minLat -= dLat; maxLat += dLat; minLon -= dLon; maxLon += dLon;
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[minLon, minLat], [maxLon, minLat], [maxLon, maxLat], [minLon, maxLat], [minLon, minLat]]] } };
}

// Traduce cualquier forma del nombre ("Estación Sotara" larga, "E-Sotara"
// corta) a la forma corta que usan los puntos guardados.
function aFormaCortaDeEstacion(nombre: string): string | null {
  const norm = normalizar(nombre);
  for (const corto of NOMBRES_ESTACION_CORTOS) {
    const c = normalizar(corto);
    if (norm === c || norm === `ESTACION ${c.replace(/^E-/, '')}`) return corto;
  }
  return null;
}

// Prefijos de código de cuadrante que pertenecen a una estación rural —
// se sacan de la MISMA tabla (MAPA_CUADRANTE) con la que el dashboard ya
// asigna cada registro a su zona de atención, para no duplicar esa
// información a mano. Ej.: "MEPOYMNVCCD02E01000000002" → "Z. Atención 2
// E-Timbio" da el prefijo "MEPOYMNVCCD02E01" (distrito 02, estación 01),
// que cubre TODOS los cuadrantes de Timbío aunque la tabla solo liste
// algunos.
function prefijosDeCuadranteParaEstacion(corta: string): string[] {
  const prefijos = new Set<string>();
  for (const [codigo, valor] of Object.entries(MAPA_CUADRANTE)) {
    const m = codigo.toUpperCase().match(/^(MEPOYMNVCCD\d{2}E\d{2})/);
    if (m && valor.endsWith(corta)) prefijos.add(m[1]);
  }
  return [...prefijos];
}

// Polígonos de los CUADRANTES de una estación rural (Timbío, Coconuco o
// Sotará) — los del shapefile de cuadrantes, identificados por el prefijo
// de su código. Es lo que se dibuja cuando se elige ESA estación (el
// contorno del distrito completo sí usa la capa de jurisdicción).
async function construirEstacionRuralDesdeCuadrantes(corta: string): Promise<{ features: any[]; capaId: string } | null> {
  const prefijos = prefijosDeCuadranteParaEstacion(corta);
  if (prefijos.length === 0) return null;
  let capas = await cargarCapas();
  if (capas.length === 0) {
    await new Promise((r) => setTimeout(r, 400));
    capas = await cargarCapas();
  }
  for (const capa of capas) {
    const feats = extraerFeatures(capa.geojson);
    if (feats.length === 0) continue;
    const encontrados = feats.filter((f) =>
      Object.values(f?.properties ?? {}).some((v) => {
        const s = normalizar(v);
        return prefijos.some((p) => s.startsWith(p));
      }),
    );
    if (encontrados.length > 0) return { features: encontrados, capaId: capa.id };
  }
  console.warn(`[Microgerencia→Mapa] Ninguna capa cargada tiene cuadrantes con código que empiece con ${JSON.stringify(prefijos)} (estación ${corta}) — se usará el polígono de jurisdicción como respaldo.`);
  return null;
}

// Busca, en las capas cargadas, los polígonos cuyo nombre (en cualquier
// columna, sin importar tildes ni mayúsculas) coincide con las estaciones
// pedidas — "Sotará" en la capa encaja con "E-Sotara" del dashboard.
async function construirEstacionesRuralesDesdeJurisdiccion(cortas: readonly string[]): Promise<{ features: any[]; capaId: string } | null> {
  let capas = await cargarCapas();
  if (capas.length === 0) {
    await new Promise((r) => setTimeout(r, 400));
    capas = await cargarCapas();
  }
  const objetivos = new Set(cortas.map((c) => normalizar(c).replace(/^E-/, '')));
  // Primero las capas cuyo nombre sugiere jurisdicción/estaciones.
  const ordenadas = [...capas].sort((a, b) => Number(/ESTAC|JURIS/i.test(b.nombre)) - Number(/ESTAC|JURIS/i.test(a.nombre)));
  for (const capa of ordenadas) {
    const feats = extraerFeatures(capa.geojson);
    if (feats.length === 0) continue;
    const columnas = Object.keys(feats[0]?.properties ?? {});
    for (const columna of columnas) {
      const encontrados = feats.filter((f) => objetivos.has(normalizar(f?.properties?.[columna])));
      if (encontrados.length > 0) return { features: encontrados, capaId: capa.id };
    }
  }
  console.warn(`[Microgerencia→Mapa] Ninguna capa cargada tiene polígonos con los nombres ${JSON.stringify([...objetivos])} (esperados: ${JSON.stringify(cortas)}).`);
  return null;
}

async function obtenerPuntosFiltrados(delitoFiltrado: string | readonly string[] | null, estacionCorta?: string | readonly string[], caiCorto?: string, fechaInicial?: string | null, fechaFinal?: string | null, tipoCapa?: 'delitos' | 'operatividad' | 'rnmc', acotar?: EstiloMapaLamina) {
  let capasPuntos = await cargarCapasPuntos();
  if (capasPuntos.length === 0) {
    await new Promise((r) => setTimeout(r, 400));
    capasPuntos = await cargarCapasPuntos();
  }
  // BUG REAL, encontrado por diagnóstico: antes se exigía que la capa
  // estuviera "visible" — la MISMA casilla que prende/apaga cada capa en
  // el mapa interactivo. Microgerencia terminaba dependiendo de qué
  // casillas hubiera marcadas en OTRA pantalla en ese momento: si el
  // usuario desmarcaba "Delitos" ahí (para mirar Operatividad/RNMC, por
  // ejemplo), Microgerencia se quedaba sin ningún punto de Delitos, sin
  // ningún aviso más allá del mapa saliendo vacío. Microgerencia debe usar
  // los datos cargados siempre, sin importar qué esté marcado en el mapa.
  // "tipoCapa" por defecto 'delitos' (nunca "todas las capas juntas") —
  // así Delictividad tampoco arrastra sin querer puntos de
  // IRISP1/Operatividad/RNMC/Macri que compartan la misma estación/CAI.
  const tipo = tipoCapa ?? 'delitos';
  let resultado = capasPuntos
    .filter((c) => c.tipo === tipo)
    .flatMap((c) => c.puntos)
    // Uno o varios delitos (lista vacía = todos).
    .filter((p) => !delitoFiltrado || (typeof delitoFiltrado === 'string' ? p.delitoCorto === delitoFiltrado : delitoFiltrado.length === 0 || delitoFiltrado.includes(p.delitoCorto ?? '')))
    .filter((p) => !estacionCorta || (typeof estacionCorta === 'string' ? p.estacionCorta === estacionCorta : estacionCorta.includes(p.estacionCorta ?? '')))
    .filter((p) => !caiCorto || p.caiCorto === caiCorto)
    // Sección de una zona de atención o de barrios: solo sus casos.
    .filter((p) => !acotar?.zona || String((p as { fila?: Record<string, unknown> }).fila?.ZONA ?? '') === acotar.zona)
    .filter((p) => !acotar?.barrios?.length || acotar.barrios.includes(String((p as { fila?: Record<string, unknown> }).fila?.BARRIO ?? '').trim()));

  // Filtro de Fecha inicial/final — antes NO EXISTÍA en absoluto en este
  // archivo (confirmado: el mapa de calor de Microgerencia siempre usaba
  // TODO el histórico sin importar qué rango de fechas estuviera
  // seleccionado en el dashboard). Usa la misma detección "por
  // comportamiento de los datos" que ya corrige esto en el Mapa
  // interactivo (ver utils/fechaPunto.ts) — así las dos partes del
  // dashboard filtran exactamente igual.
  if (fechaInicial || fechaFinal) {
    const columnaFecha = elegirColumnaFechaConfiable(resultado);
    const desde = fechaInicial ? new Date(fechaInicial) : null;
    const hasta = fechaFinal ? new Date(`${fechaFinal}T23:59:59`) : null;
    resultado = resultado.filter((p) => {
      const f = extraerFechaDePunto(p, columnaFecha);
      if (!f) return false;
      if (desde && f < desde) return false;
      if (hasta && f > hasta) return false;
      return true;
    });
  }

  if (resultado.length === 0) {
    console.warn(
      `[Microgerencia→Mapa] 0 puntos encontrados (tipoCapa=${tipoCapa ?? 'ninguno'}, estacionCorta=${JSON.stringify(estacionCorta ?? null)}, caiCorto=${caiCorto ?? 'ninguno'}). Capas cargadas: ` +
      capasPuntos.map((c) => `"${c.nombre}" [tipo=${c.tipo}, visible=${c.visible}, puntos=${c.puntos.length}]`).join(' | '),
    );
  }
  return resultado;
}

function extraerAnillosDeFeature(feature: any): [number, number][][] {
  const anillos: [number, number][][] = [];
  const geom = feature?.geometry;
  if (!geom) return anillos;
  if (geom.type === 'Polygon') for (const anillo of geom.coordinates) anillos.push(anillo);
  else if (geom.type === 'MultiPolygon') for (const poligono of geom.coordinates) for (const anillo of poligono) anillos.push(anillo);
  return anillos;
}

// Punto-en-polígono simple (ray casting) — para ubicar un punto
// representativo de cada CAI dentro (o no) del área que se está
// exportando, y así saber si dibujar su línea interna.
function puntoEnAnillo(x: number, y: number, anillo: [number, number][]): boolean {
  let dentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i];
    const [xj, yj] = anillo[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}
function puntoEnFeature(x: number, y: number, feature: any): boolean {
  return extraerAnillosDeFeature(feature).some((anillo) => puntoEnAnillo(x, y, anillo));
}

// Límites internos (ej. CAI dentro de una Estación) que caen dentro del
// área que se está exportando — misma idea que ya usa la descarga del
// mapa principal: se identifica la capa más granular DISTINTA de la que
// ya se está usando como contorno principal, y se dibujan sus features
// cuyo punto representativo caiga dentro.
async function obtenerAnillosInternos(featureOColeccion: any, capaContornoId: string): Promise<[number, number][][]> {
  const capas = await cargarCapas();
  let mejorCapa: any = null;
  let maxElementos = 0;
  for (const capa of capas) {
    if (capa.id === capaContornoId) continue;
    const cantidad = extraerFeatures(capa.geojson).length;
    if (cantidad > maxElementos) {
      maxElementos = cantidad;
      mejorCapa = capa;
    }
  }
  if (!mejorCapa) return [];
  const anillos: [number, number][][] = [];
  for (const f of extraerFeatures(mejorCapa.geojson)) {
    const anillosF = extraerAnillosDeFeature(f);
    const punto = anillosF[0]?.[0];
    if (!punto) continue;
    if (puntoEnFeature(punto[0], punto[1], featureOColeccion)) anillos.push(...anillosF);
  }
  return anillos;
}


export async function generarImagenMapaGeneral(delitoFiltrado: string | readonly string[] | null, fechaInicial?: string | null, fechaFinal?: string | null, tipoCapa?: 'operatividad' | 'rnmc', estilo?: EstiloMapaLamina): Promise<string | undefined> {
  try {
    // Prioridad 1: construir el contorno UNIENDO los CAI 1-10 (confiables,
    // ya confirmados) — evita depender de una capa de Estación aparte,
    // que en la práctica ha resultado ser la equivocada (municipios en
    // vez de la división real de Norte/Sur). Prioridad 2 (respaldo): la
    // capa de Estación de siempre, solo si no hay ninguna capa de CAI
    // cargada todavía.
    const desdeCai = await construirEstacionDesdeCai('AMBAS');
    let featuresParaMapa: any[];
    let capaContornoId: string;

    if (desdeCai) {
      featuresParaMapa = [...desdeCai.features];
      capaContornoId = desdeCai.capaId;
    } else {
      const localizada = await localizarCapaDeEstaciones();
      if (!localizada || localizada.features.length === 0) {
        console.warn('[Microgerencia→Mapa] No se encontró ninguna capa de CAI ni de Estación cargada en "Mapa/Georreferenciación".');
        return undefined;
      }
      const featuresNorteSur = localizada.features.filter((f) => {
        const nombre = normalizar(nombreEstacionDeFeature(f, localizada.columna));
        return nombre === normalizar('E-Norte') || nombre === normalizar('E-Sur');
      });
      featuresParaMapa = [...(featuresNorteSur.length > 0 ? featuresNorteSur : localizada.features)];
      capaContornoId = localizada.capa.id;
    }

    // "General" = Norte + Sur (uniendo sus CAI) + Timbío — a pedido
    // explícito, se dejaron afuera Coconuco y Sotará para que el mapa se
    // vea más grande y legible (con las 5 estaciones, el área quedaba
    // demasiado repartida y cada una se veía chica).
    // En la lámina, el general es solo el casco urbano (Norte + Sur), igual
    // que el mapa general de la pantalla de Georreferenciación.
    // Mapa de Seguridad del Territorio: TODA la jurisdicción (Norte, Sur, Timbío, Coconuco y Sotará/Paispamba).
    if (estilo?.incluirRurales) {
      for (const est of ESTACIONES_RURALES) {
        const rural = (await construirEstacionRuralDesdeCuadrantes(est)) ?? (await construirEstacionesRuralesDesdeJurisdiccion([est]));
        if (rural) featuresParaMapa.push(...rural.features);
      }
    }
    const desdeCuadrantesTimbio = estilo ? null : await construirEstacionRuralDesdeCuadrantes('E-Timbio');
    if (estilo) { /* sin Timbío (salvo incluirRurales, arriba) */ } else if (desdeCuadrantesTimbio) {
      featuresParaMapa.push(...desdeCuadrantesTimbio.features);
    } else {
      const desdeJurisdiccionTimbio = await construirEstacionesRuralesDesdeJurisdiccion(['E-Timbio']);
      if (desdeJurisdiccionTimbio) featuresParaMapa.push(...desdeJurisdiccionTimbio.features);
    }

    const puntos = await obtenerPuntosFiltrados(delitoFiltrado, estilo?.incluirRurales ? ['E-Norte', 'E-Sur', ...ESTACIONES_RURALES] : estilo ? ['E-Norte', 'E-Sur'] : ['E-Norte', 'E-Sur', 'E-Timbio'], undefined, fechaInicial, fechaFinal, tipoCapa, estilo);
    if (puntos.length === 0) {
      console.warn('[Microgerencia→Mapa] No hay puntos disponibles: revisa que exista una capa de PUNTOS visible (ej. "Delitos") cargada en "Mapa/Georreferenciación".', { delitoFiltrado });
      return undefined;
    }
    const featureCollection = { type: 'FeatureCollection', features: featuresParaMapa };
    const anillosInternos = await obtenerAnillosInternos(featureCollection, capaContornoId);
    return await renderizarMapa(estilo, {
      // Más margen (por defecto 0.08) — a pedido explícito: el polígono se
      // veía "cortado", pegado a los bordes del recuadro; con más aire
      // alrededor se ve completo y mejor ubicado dentro del marco.
      margen: 0.3,
      // Proporción típica de la caja del mapa en el PDF (ancho/alto). No es
      // exacta para CADA tarjeta (varía un poco según cuántos delitos
      // tenga), pero acerca mucho más el resultado a la forma real de la
      // caja que la proporción natural del polígono (más alta y angosta),
      // que era la fuente real del recorte.
      aspectoObjetivo: 0.85,
      feature: featureCollection,
      puntos,
      colores: ['#22c55e', '#a3e635', '#facc15', '#f97316', '#dc2626'],
      etiquetas: [],
      anchoLienzo: 700,
      anillosInternos,
      // Solo el contorno de Estación Norte+Sur + el mapa de calor — sin
      // calles ni terreno de fondo (a pedido explícito: a la escala de
      // toda la jurisdicción, las calles reales solo metían ruido visual
      // — nombres de veredas, ríos, vías — sin aportar nada al indicador).
      mostrarCalles: false,
    });
  } catch (err) {
    console.error('[Microgerencia→Mapa] Falló generando el mapa general:', err);
    return undefined;
  }
}

/** Imagen de UNA estación específica (ej. "E-Norte") — para los nodos de Distrito/Estación. Incluye las líneas internas de CAI. */
export async function generarImagenMapaEstacion(nombreEstacionCorta: string, delitoFiltrado: string | readonly string[] | null, fechaInicial?: string | null, fechaFinal?: string | null, tipoCapa?: 'operatividad' | 'rnmc', estilo?: EstiloMapaLamina): Promise<string | undefined> {
  try {
    // Misma prioridad que en generarImagenMapaGeneral: construir el
    // contorno de la Estación uniendo sus propios CAI (Norte = CAI 1-4,
    // Sur = CAI 5-10) — confiable y ya cargado — antes de recurrir a una
    // capa de Estación aparte.
    // Reconoce tanto la forma corta ("E-Norte", la que usa el resto del
    // dashboard) como la larga ("Estación Norte", la que usa Microgerencia
    // para nombrar sus propios nodos) — ver esNombreDeEstacion más arriba.
    const nombreNorm = normalizar(nombreEstacionCorta);
    const claveEstacion = (nombreNorm === normalizar('E-Norte') || nombreNorm === normalizar('Estacion Norte')) ? 'NORTE'
      : (nombreNorm === normalizar('E-Sur') || nombreNorm === normalizar('Estacion Sur')) ? 'SUR' : null;
    const desdeCai = claveEstacion ? await construirEstacionDesdeCai(claveEstacion) : null;
    // Estaciones rurales (Timbío, Coconuco, Sotará): no tienen CAI, su
    // polígono sale de la capa de jurisdicción, buscado por nombre.
    const cortaRural = aFormaCortaDeEstacion(nombreEstacionCorta);
    const esRural = cortaRural != null && (ESTACIONES_RURALES as readonly string[]).includes(cortaRural);
    // Al elegir una estación rural se dibujan los polígonos de SUS
    // cuadrantes; solo si no se encuentran, se cae al polígono de
    // jurisdicción de esa estación.
    const desdeCuadrantes = !desdeCai && esRural ? await construirEstacionRuralDesdeCuadrantes(cortaRural!) : null;
    const desdeJurisdiccion = !desdeCai && !desdeCuadrantes && esRural ? await construirEstacionesRuralesDesdeJurisdiccion([cortaRural!]) : null;

    let feature: any;
    let capaContornoId: string;

    if (desdeCai) {
      feature = { type: 'FeatureCollection', features: desdeCai.features };
      capaContornoId = desdeCai.capaId;
    } else if (desdeCuadrantes) {
      feature = { type: 'FeatureCollection', features: desdeCuadrantes.features };
      capaContornoId = desdeCuadrantes.capaId;
    } else if (desdeJurisdiccion) {
      feature = { type: 'FeatureCollection', features: desdeJurisdiccion.features };
      capaContornoId = desdeJurisdiccion.capaId;
    } else {
      const localizada = await localizarCapaDeEstaciones();
      if (!localizada) {
        console.warn(`[Microgerencia→Mapa] No se encontró la capa de CAI ni la de Estación (para "${nombreEstacionCorta}").`);
        return undefined;
      }
      const featureEncontrada = localizada.features.find((f) => normalizar(nombreEstacionDeFeature(f, localizada.columna)) === normalizar(nombreEstacionCorta));
      if (!featureEncontrada) {
        const valoresCrudos = [...new Set(localizada.features.map((f) => String(f?.properties?.[localizada.columna] ?? '')))];
        console.warn(
          `[Microgerencia→Mapa] La capa de Estación no tiene ningún polígono que coincida con "${nombreEstacionCorta}" en la columna "${localizada.columna}".\n` +
          `Valores encontrados en esa columna: ${JSON.stringify(valoresCrudos)}`,
        );
        return undefined;
      }
      feature = featureEncontrada;
      capaContornoId = localizada.capa.id;
    }

    // Los puntos guardan la estación en forma CORTA ("E-Norte") — si al
    // nodo le llegó la forma larga ("Estación Norte"), se traduce antes de
    // filtrar, o el filtro nunca encontraría ningún punto.
    const estacionCortaParaFiltro = claveEstacion === 'NORTE' ? 'E-Norte' : claveEstacion === 'SUR' ? 'E-Sur' : (cortaRural ?? nombreEstacionCorta);
    const puntos = await obtenerPuntosFiltrados(delitoFiltrado, estacionCortaParaFiltro, undefined, fechaInicial, fechaFinal, tipoCapa, estilo);
    if (puntos.length === 0) {
      console.warn(`[Microgerencia→Mapa] No hay puntos disponibles para "${nombreEstacionCorta}" — revisa la capa de PUNTOS (ej. "Delitos") en "Mapa/Georreferenciación".`, { delitoFiltrado });
      return undefined;
    }
    // Con cuadrantes como contorno, cada uno ya dibuja su propio borde —
    // no hacen falta líneas internas aparte.
    const anillosInternos = desdeCuadrantes ? [] : await obtenerAnillosInternos(feature, capaContornoId);
    return await renderizarMapa(estilo, {
      // Más margen (por defecto 0.08) — a pedido explícito: el polígono se
      // veía "cortado", pegado a los bordes del recuadro; con más aire
      // alrededor se ve completo y mejor ubicado dentro del marco.
      margen: 0.3,
      // Proporción típica de la caja del mapa en el PDF (ancho/alto). No es
      // exacta para CADA tarjeta (varía un poco según cuántos delitos
      // tenga), pero acerca mucho más el resultado a la forma real de la
      // caja que la proporción natural del polígono (más alta y angosta),
      // que era la fuente real del recorte.
      aspectoObjetivo: 0.85,
      feature,
      puntos,
      colores: ['#22c55e', '#a3e635', '#facc15', '#f97316', '#dc2626'],
      etiquetas: [],
      anchoLienzo: 700,
      anillosInternos,
      // Las estaciones rurales abarcan cientos de km²: las calles reales a
      // esa escala solo meten ruido (y miles de teselas por descargar).
      mostrarCalles: !esRural,
    });
  } catch (err) {
    console.error(`[Microgerencia→Mapa] Falló generando el mapa de "${nombreEstacionCorta}":`, err);
    return undefined;
  }
}

/**
 * Imagen de un DISTRITO completo — Distrito Uno = Estación Norte + Sur (los
 * CAI 1 al 10 unidos), Distrito Dos = Timbío + Coconuco + Sotará (sus
 * polígonos de la capa de jurisdicción). Los puntos del mapa de calor son
 * solo los de las estaciones de ese distrito.
 */
export async function generarImagenMapaDistrito(distrito: 'UNO' | 'DOS', delitoFiltrado: string | readonly string[] | null, fechaInicial?: string | null, fechaFinal?: string | null, tipoCapa?: 'operatividad' | 'rnmc', estilo?: EstiloMapaLamina): Promise<string | undefined> {
  const nombreNodo = distrito === 'UNO' ? 'Distrito Uno' : 'Distrito Dos';
  const clave = tipoCapa ? `${nombreNodo} (${tipoCapa === 'operatividad' ? 'Operatividad' : 'RNMC'})` : nombreNodo;
  try {
    const estaciones: readonly string[] = distrito === 'UNO' ? ['E-Norte', 'E-Sur'] : ESTACIONES_RURALES;
    const puntos = await obtenerPuntosFiltrados(delitoFiltrado, estaciones, undefined, fechaInicial, fechaFinal, tipoCapa, estilo);

    // Contorno del distrito, con respaldos en cadena (antes había UNA sola
    // fuente para el Distrito Dos — la capa de jurisdicción — y si esa capa
    // no estaba cargada, o sus nombres no coincidían, el mapa salía
    // "no disponible" aunque las estaciones sueltas sí tuvieran mapa):
    //   Distrito Uno: CAI 1-10 unidos.
    //   Distrito Dos: 1) capa de jurisdicción (Timbío/Coconuco/Sotará),
    //                 2) los cuadrantes de cada estación rural (la misma
    //                    fuente que ya usa el mapa de cada estación),
    //                 3) un rectángulo alrededor de los casos.
    let origen = distrito === 'UNO' ? await construirEstacionDesdeCai('AMBAS') : await construirEstacionesRuralesDesdeJurisdiccion(ESTACIONES_RURALES);
    let usaCuadrantes = false;
    if (!origen && distrito === 'DOS') {
      const partes = await Promise.all(ESTACIONES_RURALES.map((e) => construirEstacionRuralDesdeCuadrantes(e)));
      const validas = partes.filter((p): p is { features: any[]; capaId: string } => p != null);
      if (validas.length > 0) {
        origen = { features: validas.flatMap((p) => p.features), capaId: validas[0].capaId };
        usaCuadrantes = true;
      }
    }
    let feature: any;
    let anillosInternos: Awaited<ReturnType<typeof obtenerAnillosInternos>> = [];
    if (origen) {
      feature = { type: 'FeatureCollection', features: origen.features };
      anillosInternos = usaCuadrantes ? [] : await obtenerAnillosInternos(feature, origen.capaId);
    } else if (puntos.length > 0) {
      console.warn(`[Microgerencia→Mapa] Sin polígonos para el ${nombreNodo} — se dibuja el mapa de calor sobre un recuadro alrededor de los casos.`);
      feature = rectanguloAlrededor(puntos);
    } else {
      registrarMotivo(clave, `no se encontró la capa de polígonos del ${nombreNodo} (${distrito === 'UNO' ? 'CAI 1-10' : 'jurisdicción o cuadrantes de Timbío, Coconuco y Sotará'}) ni casos con coordenadas`);
      return undefined;
    }

    // Sin casos georreferenciados en el periodo/delito elegido: antes eso
    // también dejaba el recuadro en "Mapa no disponible"; ahora se dibuja
    // el contorno del distrito igual (sin calor), que es la respuesta real:
    // no hay casos ubicados ahí en ese periodo.
    if (puntos.length === 0) {
      console.warn(`[Microgerencia→Mapa] 0 casos con coordenadas para el ${nombreNodo} en el periodo/delito elegido — se dibuja solo el contorno.`, { delitoFiltrado, fechaInicial, fechaFinal });
    }
    registrarMotivo(clave, null);
    return await renderizarMapa(estilo, {
      margen: 0.3,
      aspectoObjetivo: 0.85,
      feature,
      puntos,
      colores: ['#22c55e', '#a3e635', '#facc15', '#f97316', '#dc2626'],
      etiquetas: [],
      anchoLienzo: 700,
      anillosInternos,
      // A escala de distrito completo, las calles solo meten ruido.
      mostrarCalles: false,
    });
  } catch (err) {
    console.error(`[Microgerencia→Mapa] Falló generando el mapa del ${nombreNodo}:`, err);
    registrarMotivo(clave, `error al generar el mapa (${err instanceof Error ? err.message : 'desconocido'})`);
    return undefined;
  }
}

/**
 * Mapa general para una fuente CUALQUIERA que ya esté cargada como capa de
 * puntos (Operatividad, RNMC...) — a diferencia de generarImagenMapaGeneral
 * (pensado solo para Delitos), este SÍ filtra los puntos por su propio
 * "tipo" de capa, para no mezclarlos con los de otras fuentes que
 * casualmente estén visibles al mismo tiempo en el mapa interactivo.
 */
export async function generarImagenMapaGeneralPorTipo(tipo: 'operatividad' | 'rnmc', colores: string[]): Promise<string | undefined> {
  try {
    const capas = await cargarCapasPuntos();
    // Mismo bug que obtenerPuntosFiltrados — no debe depender de la
    // casilla "visible" del mapa interactivo.
    const puntos = capas.filter((c) => c.tipo === tipo).flatMap((c) => c.puntos);
    if (puntos.length === 0) {
      console.warn(`[Microgerencia→Mapa] No hay puntos visibles de "${tipo}" — revisa que esa capa esté cargada y su checkbox activo en Mapa/Georreferenciación.`);
      return undefined;
    }
    const origen = (await construirEstacionDesdeCai('AMBAS')) ?? null;
    let featuresParaMapa: any[];
    let capaContornoId: string;
    if (origen) {
      featuresParaMapa = [...origen.features];
      capaContornoId = origen.capaId;
      const desdeCuadrantesTimbio = await construirEstacionRuralDesdeCuadrantes('E-Timbio');
      if (desdeCuadrantesTimbio) featuresParaMapa.push(...desdeCuadrantesTimbio.features);
    } else {
      const localizada = await localizarCapaDeEstaciones();
      if (!localizada || localizada.features.length === 0) return undefined;
      featuresParaMapa = [...localizada.features];
      capaContornoId = localizada.capa.id;
    }
    const featureCollection = { type: 'FeatureCollection', features: featuresParaMapa };
    const anillosInternos = await obtenerAnillosInternos(featureCollection, capaContornoId);
    return await generarDataUrlPoligonoAislado({
      margen: 0.3,
      aspectoObjetivo: 1.1,
      feature: featureCollection,
      puntos: puntos.map((p) => ({ lat: p.lat, lon: p.lon })),
      colores,
      etiquetas: [],
      anchoLienzo: 700,
      anillosInternos,
      mostrarCalles: false,
    });
  } catch (err) {
    console.error(`[Microgerencia→Mapa] Falló generando el mapa general de "${tipo}":`, err);
    return undefined;
  }
}

/**
 * Imágenes para el árbol de Operatividad — a diferencia de
 * generarImagenesParaNodos (Delictividad, que adivina el tipo de nodo por
 * el PATRÓN del nombre), aquí se sabe de antemano exactamente qué es cada
 * nodo porque useMicrogerenciaOperatividad.ts siempre arma el árbol igual:
 * 1 general + Distrito Uno/Dos + sus 5 estaciones. Los nombres llevan el
 * sufijo "(Operatividad)" (ver ese hook) precisamente para no chocar con
 * los de Delictividad cuando ambos grupos van en el mismo PDF.
 */
export async function generarImagenesParaNodosOperatividad(nodos: NodoMicrogerencia[], fechaInicial: string, fechaFinal: string): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  const ESTACION_POR_NOMBRE: Record<string, string> = {
    'Estación Norte (Operatividad)': 'E-Norte',
    'Estación Sur (Operatividad)': 'E-Sur',
    'Estación Timbio (Operatividad)': 'E-Timbio',
    'Estación Coconuco (Operatividad)': 'E-Coconuco',
    'Estación Sotara (Operatividad)': 'E-Sotara',
  };
  for (const nodo of nodos) {
    let img: string | undefined;
    if (nodo.nombre === 'Operatividad — Consolidado') {
      img = await generarImagenMapaGeneral(null, fechaInicial, fechaFinal, 'operatividad');
    } else if (nodo.nombre === 'Distrito Uno (Operatividad)') {
      img = await generarImagenMapaDistrito('UNO', null, fechaInicial, fechaFinal, 'operatividad');
    } else if (nodo.nombre === 'Distrito Dos (Operatividad)') {
      img = await generarImagenMapaDistrito('DOS', null, fechaInicial, fechaFinal, 'operatividad');
    } else if (ESTACION_POR_NOMBRE[nodo.nombre]) {
      img = await generarImagenMapaEstacion(ESTACION_POR_NOMBRE[nodo.nombre], null, fechaInicial, fechaFinal, 'operatividad');
    } else if (nodo.nombre.endsWith(' (Operatividad)') && esNombreDeCai(nodo.nombre.replace(' (Operatividad)', ''))) {
      img = await generarImagenMapaCai(nodo.nombre.replace(' (Operatividad)', ''), null, fechaInicial, fechaFinal, 'operatividad');
    }
    if (img) mapa.set(nodo.nombre, img);
  }
  return mapa;
}

/** Imagen de UN CAI específico (ej. "CAI 4") — recortada solo a su propio polígono. */
export async function generarImagenMapaCai(nombreCai: string, delitoFiltrado: string | readonly string[] | null, fechaInicial?: string | null, fechaFinal?: string | null, tipoCapa?: 'operatividad' | 'rnmc', estilo?: EstiloMapaLamina): Promise<string | undefined> {
  try {
    const localizada = await localizarCapaDeCai();
    if (!localizada) {
      console.warn(`[Microgerencia→Mapa] No se encontró la capa de CAI (para "${nombreCai}").`);
      return undefined;
    }
    const feature = localizada.features.find((f) => normalizar(nombreCaiDeFeature(f, localizada.columna)) === normalizar(nombreCai));
    if (!feature) {
      console.warn(`[Microgerencia→Mapa] La capa de CAI no tiene ningún polígono que coincida con "${nombreCai}" en la columna "${localizada.columna}".`);
      return undefined;
    }
    const puntos = await obtenerPuntosFiltrados(delitoFiltrado, undefined, nombreCai, fechaInicial, fechaFinal, tipoCapa, estilo);
    if (puntos.length === 0) {
      console.warn(`[Microgerencia→Mapa] No hay puntos disponibles para "${nombreCai}" — revisa la capa de PUNTOS (ej. "Delitos") en "Mapa/Georreferenciación".`, { delitoFiltrado });
      return undefined;
    }
    const anillosInternos = await obtenerAnillosInternos(feature, localizada.capa.id);
    return await renderizarMapa(estilo, {
      // Más margen (por defecto 0.08) — a pedido explícito: el polígono se
      // veía "cortado", pegado a los bordes del recuadro; con más aire
      // alrededor se ve completo y mejor ubicado dentro del marco.
      margen: 0.3,
      // Proporción típica de la caja del mapa en el PDF (ancho/alto). No es
      // exacta para CADA tarjeta (varía un poco según cuántos delitos
      // tenga), pero acerca mucho más el resultado a la forma real de la
      // caja que la proporción natural del polígono (más alta y angosta),
      // que era la fuente real del recorte.
      aspectoObjetivo: 0.85,
      feature,
      puntos,
      colores: ['#22c55e', '#a3e635', '#facc15', '#f97316', '#dc2626'],
      etiquetas: [],
      anchoLienzo: 700,
      anillosInternos,
    });
  } catch (err) {
    console.error(`[Microgerencia→Mapa] Falló generando el mapa de "${nombreCai}":`, err);
    return undefined;
  }
}

/**
 * Mapa de la lámina ejecutiva para CUALQUIER unidad del informe (General,
 * Distrito, Estación, CAI, Zona de atención o Barrio), con el estilo de la
 * lámina. Zonas y barrios no tienen polígono propio: se dibuja la silueta de
 * su estación (o de MEPOY) y el calor SOLO con los casos de la unidad.
 */
export async function generarImagenMapaLaminaNodo(
  nodo: NodoMicrogerencia, esGeneral: boolean, delitos: string | readonly string[] | null,
  inicio: string, fin: string, estilo: EstiloMapaLamina, tipoCapa?: 'operatividad',
): Promise<string | undefined> {
  // Operatividad nombra sus nodos con «(Operatividad)» al final.
  const nombre = nodo.nombre.replace(/\s*\(Operatividad\)$/, '');
  if (esGeneral) return generarImagenMapaGeneral(delitos, inicio, fin, tipoCapa, estilo);
  if (nombre === 'Distrito Uno' || nombre === 'Distrito Dos') return generarImagenMapaDistrito(nombre === 'Distrito Uno' ? 'UNO' : 'DOS', delitos, inicio, fin, tipoCapa, estilo);
  if (nodo.tipo === 'zona' && nodo.estacion) return generarImagenMapaEstacion(nodo.estacion, delitos, inicio, fin, tipoCapa, { ...estilo, zona: nombre });
  if (nodo.tipo === 'barrio') {
    const acotado = { ...estilo, barrios: [nombre] };
    return nodo.estacion ? generarImagenMapaEstacion(nodo.estacion, delitos, inicio, fin, tipoCapa, acotado) : generarImagenMapaGeneral(delitos, inicio, fin, tipoCapa, acotado);
  }
  if (nodo.tipo === 'cai' || (nodo.tipo !== 'estacion' && esNombreDeCai(nombre))) return generarImagenMapaCai(nombre, delitos, inicio, fin, tipoCapa, estilo);
  if (nodo.estacion || esNombreDeEstacion(nombre)) return generarImagenMapaEstacion(nodo.estacion ?? nombre, delitos, inicio, fin, tipoCapa, estilo);
  return undefined;
}


// ─────────────────────────────────────────────────────────────────────────
// MAPA DE SEGURIDAD DEL TERRITORIO · MEPOY General
// Como la hoja institucional: cada municipio por separado (Popayán, Puracé,
// Coconuco, Timbío y Sotará), en gris, Popayán con el casco urbano (Norte +
// Sur) en verde azulado, el calor de los casos y las flechas de los barrios.
// Cada pieza es un PNG transparente; si una capa no está cargada, la lámina
// usa la silueta institucional de ese municipio (sin calor).
// ─────────────────────────────────────────────────────────────────────────
export type PiezaMapaSeguridad = 'popayan' | 'purace' | 'coconuco' | 'timbio' | 'sotara';

const GRIS_MUNICIPIO = '#c9c9c7';
const BORDE_MUNICIPIO = '#5f5f5f';
const CALOR_MAPA_SEGURIDAD = ['#22c55e', '#a3e635', '#facc15', '#f97316', '#dc2626'];

function anillosDe(feature: any): [number, number][][] {
  const g = feature?.geometry;
  if (!g) return [];
  const polis: number[][][][] = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return polis.map((p) => p[0] as [number, number][]).filter((a) => Array.isArray(a) && a.length > 2);
}

async function piezaRural(corta: string, delitos: string | readonly string[] | null, ini?: string | null, fin?: string | null, aspecto = 1): Promise<string | undefined> {
  const capa = corta === 'E-Purace'
    ? await construirEstacionesRuralesDesdeJurisdiccion(['E-Purace', 'S-Purace'])
    : (await construirEstacionRuralDesdeCuadrantes(corta)) ?? (await construirEstacionesRuralesDesdeJurisdiccion([corta]));
  if (!capa || capa.features.length === 0) return undefined;
  const puntos = corta === 'E-Purace' ? [] : await obtenerPuntosFiltrados(delitos, [corta], undefined, ini, fin);
  return generarDataUrlPoligonoAislado({
    feature: { type: 'FeatureCollection', features: capa.features }, puntos, colores: CALOR_MAPA_SEGURIDAD, etiquetas: [],
    mostrarCalles: false, fondoCompleto: false, colorFondoPoligono: GRIS_MUNICIPIO, colorBorde: BORDE_MUNICIPIO, opacidadPoligono: 0,
    opacidadCalor: 0.9, margen: 0.03, aspectoObjetivo: aspecto, anchoLienzo: 520,
  });
}

/** Piezas del mapa general (cada una o undefined si no hay capa). */
export async function generarPiezasMapaSeguridad(
  delitos: string | readonly string[] | null, ini: string | null | undefined, fin: string | null | undefined,
  flechas: import('../utils/barriosAfectados').FlechaBarrio[], aspectos: Record<PiezaMapaSeguridad, number>,
): Promise<Record<PiezaMapaSeguridad, string | undefined>> {
  const salida: Record<PiezaMapaSeguridad, string | undefined> = { popayan: undefined, purace: undefined, coconuco: undefined, timbio: undefined, sotara: undefined };
  try {
    // Popayán: municipio completo en gris (si la capa de jurisdicción lo trae) + casco urbano Norte/Sur en verde azulado.
    const urbano = await construirEstacionDesdeCai('AMBAS');
    const municipio = await construirEstacionesRuralesDesdeJurisdiccion(['E-Popayan', 'Popayan']);
    const base = municipio?.features?.length ? municipio.features : urbano?.features ?? [];
    if (base.length) {
      const puntos = await obtenerPuntosFiltrados(delitos, ['E-Norte', 'E-Sur'], undefined, ini, fin);
      const rellenos = municipio?.features?.length && urbano ? urbano.features.flatMap((f: any) => anillosDe(f)).map((a) => ({ anillos: [a], color: '#3f8f80', opacidad: 0.85 })) : [];
      salida.popayan = await generarDataUrlPoligonoAislado({
        feature: { type: 'FeatureCollection', features: base }, puntos, colores: CALOR_MAPA_SEGURIDAD, etiquetas: [],
        mostrarCalles: false, fondoCompleto: false, colorFondoPoligono: municipio?.features?.length ? GRIS_MUNICIPIO : '#3f8f80', colorBorde: BORDE_MUNICIPIO,
        opacidadPoligono: 0, opacidadCalor: 0.92, margen: 0.03, aspectoObjetivo: aspectos.popayan, anchoLienzo: 900, rellenos, flechas,
      });
    }
  } catch (e) { console.warn('[Mapa de Seguridad] Popayán:', e); }
  const rurales: [PiezaMapaSeguridad, string][] = [['timbio', 'E-Timbio'], ['coconuco', 'E-Coconuco'], ['sotara', 'E-Sotara'], ['purace', 'E-Purace']];
  for (const [clave, corta] of rurales) {
    try { salida[clave] = await piezaRural(corta, delitos, ini, fin, aspectos[clave]); } catch (e) { console.warn(`[Mapa de Seguridad] ${corta}:`, e); }
  }
  return salida;
}

/**
 * Solo la pieza de Popayán del Mapa de Seguridad (vectorial, alta resolución):
 * municipio en gris + casco urbano Norte/Sur en verde azulado, calor de los
 * casos y flechas de los barrios indicados. undefined si las capas no están cargadas.
 */
export async function generarPiezaPopayanSeguridad(
  delitos: string | readonly string[] | null, ini: string | null | undefined, fin: string | null | undefined,
  flechas: import('../utils/barriosAfectados').FlechaBarrio[], aspecto: number,
): Promise<string | undefined> {
  // Solo el casco urbano: Estación Norte y Estación Sur juntas (sus CAI), sin el resto del municipio.
  const norte = await construirEstacionDesdeCai('NORTE');
  const sur = await construirEstacionDesdeCai('SUR');
  const base = [...(norte?.features ?? []), ...(sur?.features ?? [])];
  if (!base.length) return undefined;
  const puntos = await obtenerPuntosFiltrados(delitos, ['E-Norte', 'E-Sur'], undefined, ini, fin);
  // Como la hoja institucional: Norte en gris y Sur en verde azulado.
  const rellenos = [
    ...(norte?.features ?? []).flatMap((f: any) => anillosDe(f)).map((a) => ({ anillos: [a], color: '#b9bcb6', opacidad: 0.9 })),
    ...(sur?.features ?? []).flatMap((f: any) => anillosDe(f)).map((a) => ({ anillos: [a], color: '#3f8f80', opacidad: 0.85 })),
  ];
  const ancho = 1600;
  return generarDataUrlPoligonoAislado({
    feature: { type: 'FeatureCollection', features: base }, puntos, colores: CALOR_MAPA_SEGURIDAD, etiquetas: [],
    mostrarCalles: false, fondoCompleto: false, colorFondoPoligono: '#b9bcb6', colorBorde: BORDE_MUNICIPIO,
    opacidadPoligono: 0, opacidadCalor: 0.9, margen: 0.03, aspectoObjetivo: aspecto, anchoLienzo: ancho, rellenos, flechas,
    // La pieza se ve a ~250 px de ancho: rótulos grandes en el lienzo para que se lean.
    escalaFlechas: 3.6,
  });
}
