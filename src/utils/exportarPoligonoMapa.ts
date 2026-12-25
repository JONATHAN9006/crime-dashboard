import { canvasRelieve, ZOOM_MAX_DEM, type ModoRelieve } from './relieveDem';
// Exportador AISLADO del polígono seleccionado (Estación/CAI/Zona de
// Atención) con su mapa de calor Y las calles reales — construido
// dibujando directamente sobre un lienzo nuevo. Usa proyección Web
// Mercator (la MISMA que usan las tiles de calles de OpenStreetMap) para
// que las calles, el polígono y el mapa de calor calcen exactamente en la
// misma posición — no una proyección aproximada distinta a la de las
// tiles.
import { dibujarFlechasBarrios, type FlechaBarrio } from './barriosAfectados';
import { calcularKernelDensidad, type PuntoDensidad } from './kernelDensity';
import { maxDe, minDe } from './mathSeguro';

export interface PuntoParaMapaCalor {
  lat: number;
  lon: number;
  delitoCorto?: string | null;
}

const TAMANO_TILE = 256;

function extraerAnillos(feature: any): [number, number][][] {
  const anillos: [number, number][][] = [];
  function procesar(geom: any) {
    if (!geom) return;
    if (geom.type === 'Polygon') for (const anillo of geom.coordinates) anillos.push(anillo);
    else if (geom.type === 'MultiPolygon') for (const poligono of geom.coordinates) for (const anillo of poligono) anillos.push(anillo);
  }
  if (feature?.type === 'FeatureCollection') for (const f of feature.features || []) procesar(f.geometry);
  else procesar(feature?.geometry);
  return anillos;
}

function lonAMercatorX(lon: number): number {
  return (lon + 180) / 360;
}
function latAMercatorY(lat: number): number {
  const rad = (lat * Math.PI) / 180;
  return (1 - Math.log(Math.tan(Math.PI / 4 + rad / 2)) / Math.PI) / 2;
}

function cargarImagen(url: string, conCors: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (conCors) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

/** Punto individual del modo «Puntos» (mismo color y tamaño que en pantalla). */
export interface PuntoMarcadoExport { lat: number; lon: number; color: string; radio: number; relleno: number; grosor: number }

export interface OpcionesPoligonoAislado {
  feature: any;
  puntos: PuntoParaMapaCalor[];
  colores: (string | null)[];
  etiquetas: string[];
  gruposEtiquetas?: { titulo: string; lineas: string[] }[]; // varias cajas separadas (ej. una por año); si se pasa, tiene prioridad sobre "etiquetas"
  opacidadPoligono?: number;
  opacidadCalor?: number;
  opacidadEtiquetas?: number;
  colorBorde?: string;
  anillosInternos?: [number, number][][];
  anchoLienzo?: number; // más chico = más rápido (ideal para miniaturas de vista previa)
  tamanoFuenteBase?: number; // tamaño de referencia a 1200px de ancho (por defecto 15)
  margen?: number; // margen alrededor del polígono, como fracción de su ancho/alto (por defecto 0.08); 0 = recorte exacto, sin nada sobresaliendo
  // Proporción ancho/alto de la caja de destino (ej. 1.4 si la caja mide
  // 140x100) — si se pasa, el margen se agranda en UN SOLO eje (el que
  // haga falta) hasta que el recorte generado YA tenga esta proporción
  // exacta, para que el ajuste posterior a la caja (recortarImagenParaCobertura)
  // no tenga que recortar nada del polígono. Sin esto, el polígono se
  // genera con su proporción natural y puede perder un lado entero al
  // encajarlo después en una caja de proporción distinta.
  aspectoObjetivo?: number;
  // false = sin calles/terreno de fondo (solo el contorno + el mapa de
  // calor) — pensado para el mapa GENERAL de Microgerencia, que cubre
  // toda la jurisdicción: a esa escala tan grande, las calles reales solo
  // añaden ruido visual (nombres de veredas, ríos, vías) sin aportar nada
  // útil al indicador, además de ser mucho más lento (cientos de tiles) y
  // más pesado en el PDF. Por defecto en `true` — no cambia nada para
  // quien ya usa esto a nivel de Estación o CAI, donde sí ayuda ver las
  // calles reales.
  mostrarCalles?: boolean;
  // Barrios más afectados a señalar con flecha + rótulo (ver
  // utils/barriosAfectados.ts). Los que caigan fuera del recorte se omiten.
  flechas?: FlechaBarrio[];
  /** Nombres de zona (CAI, estación…) dibujados como en pantalla: texto con halo, centrado. */
  nombresZonas?: { nombre: string; lat: number; lon: number }[];
  /** Escala fija de las flechas y rótulos (1 = tamaño normal en un lienzo de 1200 px). */
  escalaFlechas?: number;
  // Rellenos de color de las capas visibles, tal como se ven en pantalla
  // (colores de CAI configurados, intensidad por casos). Se pintan bajo el
  // mapa de calor y dentro del recorte, con la misma opacidad de pantalla.
  rellenos?: { anillos: [number, number][][]; color: string; opacidad: number }[];
  // true = el mapa de calles cubre TODA la imagen (como en pantalla), no solo
  // el interior del recorte. Para la descarga del mapa general.
  fondoCompleto?: boolean;
  /**
   * Zonas extra (anillos lon/lat) que se muestran con calles y calor aunque
   * estén fuera del polígono — p. ej. un círculo alrededor de cada delito
   * ocurrido fuera del shapefile. Se recortan como el polígono, pero con un
   * borde gris suave en vez del borde negro de la jurisdicción.
   */
  zonasExtra?: [number, number][][];
  /** Color del relleno neutro dentro del polígono (por defecto #e5e3df). */
  colorFondoPoligono?: string;
  // Marcadores puntuales con número (Plan Candado): mismo color, forma y
  // número que en pantalla, dibujados sobre el calor y el borde.
  marcadores?: { lat: number; lon: number; color: string; texto: string; forma: 'pin' | 'cuadro'; rotulo?: { lat: number; lon: number; titulo: string; subtitulo: string | null } }[];
  // Escala del mapa en PANTALLA al momento de descargar (píxeles por grado).
  // Con ella, pines y etiquetas se dibujan a la misma proporción que en
  // pantalla — la imagen queda igual a lo que se acomodó — y el recorte se
  // agranda para que ninguna etiqueta quede cortada en el borde.
  escalaPantalla?: { pxPorGradoLon: number; pxPorGradoLat: number };
  // 'todos' = el recorte se amplía para que quepan TODOS los marcadores
  // recibidos (descarga general: los que se ven en pantalla). Por defecto
  // solo los que caen dentro del área (descarga de un CAI o zona).
  ampliarParaMarcadores?: 'todos' | 'dentro';
  // Mapa base de la imagen = el que está activo en pantalla (Mapa / Satélite /
  // Híbrido). Sin este dato (descargas de otros módulos, que no tienen
  // selector de fondo) se usa el mapa de calles de siempre.
  mapaBase?: 'mapa' | 'satelite' | 'hibrido';
  // Encuadre fijo (descarga general): la imagen toma EXACTAMENTE el
  // rectángulo que se ve en pantalla — mismo encuadre, misma proporción y
  // los rótulos en el mismo lugar —, sin margen ni ampliaciones.
  vistaFija?: { sur: number; norte: number; oeste: number; este: number };
  // false = sin mapa de calor (en pantalla solo se ven los puntos). Por defecto true.
  mostrarCalor?: boolean;
  // Modo «Puntos» activo en pantalla: cada punto con su color y tamaño.
  puntosMarcados?: PuntoMarcadoExport[];
  /** Convención de los puntos (p. ej. color por mes): recuadro abajo a la izquierda. */
  leyendaPuntos?: { titulo: string; subtitulo?: string; items: { color: string; texto: string }[] } | null;
  // Alto relieve activo en pantalla: se pinta el mismo relieve (DEM).
  relieve?: { modo: ModoRelieve; exageracion: number; vias: boolean };
}

// Núcleo compartido: dibuja el polígono + calles + mapa de calor + etiqueta
// en un lienzo nuevo y lo devuelve — SIN decidir qué hacer con el
// resultado (eso lo deciden las funciones de más abajo: descargar, copiar
// al portapapeles, o generar una miniatura de vista previa).
export async function generarCanvasPoligonoAislado(opciones: OpcionesPoligonoAislado): Promise<HTMLCanvasElement> {
  const { feature, puntos, colores, etiquetas, gruposEtiquetas = [], flechas = [], mostrarCalor = true, puntosMarcados = [], rellenos = [], marcadores = [], escalaPantalla, ampliarParaMarcadores = 'dentro', relieve, fondoCompleto = false, zonasExtra = [], colorFondoPoligono = '#e5e3df', opacidadPoligono = 0.08, opacidadCalor = 0.8, opacidadEtiquetas = 1, colorBorde = '#000000', anillosInternos = [], anchoLienzo = 1200, tamanoFuenteBase = 15, mostrarCalles = true, margen: margenPedido = 0.08, aspectoObjetivo, vistaFija, mapaBase = 'mapa' } = opciones;
  const margen = vistaFija ? 0 : margenPedido;

  const anillos = extraerAnillos(feature);
  if (anillos.length === 0) throw new Error('El polígono seleccionado no tiene geometría válida para exportar.');

  const todosLosPuntosAnillo = anillos.flat();
  let minLon = minDe(todosLosPuntosAnillo.map((p) => p[0]));
  let maxLon = maxDe(todosLosPuntosAnillo.map((p) => p[0]));
  let minLat = minDe(todosLosPuntosAnillo.map((p) => p[1]));
  let maxLat = maxDe(todosLosPuntosAnillo.map((p) => p[1]));

  if (vistaFija) {
    minLon = vistaFija.oeste; maxLon = vistaFija.este;
    minLat = vistaFija.sur; maxLat = vistaFija.norte;
  }

  // Etiquetas y pines del Plan Candado: el recorte se amplía para que entren
  // COMPLETOS (caja incluida), medidos con el tamaño que tienen en pantalla.
  // Con encuadre fijo no se amplía: ya son los que se ven en pantalla.
  if (escalaPantalla && marcadores.length > 0 && !vistaFija) {
    const medidor = document.createElement('canvas').getContext('2d');
    const { pxPorGradoLon: pxLon, pxPorGradoLat: pxLat } = escalaPantalla;
    const incluir = (lon: number, lat: number) => {
      minLon = Math.min(minLon, lon); maxLon = Math.max(maxLon, lon);
      minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
    };
    // Solo los puntos que caen dentro del área que se descarga (así la
    // descarga de un CAI no se agranda a toda la ciudad).
    const [bLo, bHi, aLo, aHi] = [minLon, maxLon, minLat, maxLat];
    const dentro = ampliarParaMarcadores === 'todos' ? marcadores : marcadores.filter((m) => m.lon >= bLo && m.lon <= bHi && m.lat >= aLo && m.lat <= aHi);
    for (const m of dentro) {
      incluir(m.lon - 16 / pxLon, m.lat + 44 / pxLat);
      incluir(m.lon + 16 / pxLon, m.lat - 4 / pxLat);
      if (!m.rotulo || !medidor) continue;
      medidor.font = '700 11px system-ui, Arial, sans-serif';
      const w1 = medidor.measureText(m.rotulo.titulo).width;
      medidor.font = '600 10px system-ui, Arial, sans-serif';
      const w2 = m.rotulo.subtitulo ? medidor.measureText(m.rotulo.subtitulo).width : 0;
      const medioAncho = (Math.max(w1, w2) + 14) / 2 + 8;
      const medioAlto = ((m.rotulo.subtitulo ? 26.25 : 13.75) + 6) / 2 + 8;
      incluir(m.rotulo.lon - medioAncho / pxLon, m.rotulo.lat + medioAlto / pxLat);
      incluir(m.rotulo.lon + medioAncho / pxLon, m.rotulo.lat - medioAlto / pxLat);
    }
  }

  // El "margen" que se pedía por parámetro nunca se estaba usando de
  // verdad aquí — este 0.08 estaba escrito directamente, sin conectar con
  // la opción de arriba (confirmado: por eso subir el margen una y otra
  // vez, en llamadas externas, no cambiaba nada en el resultado final).
  const margenLon = (maxLon - minLon) * margen || 0.001;
  const margenLat = (maxLat - minLat) * margen || 0.001;
  let loLon = minLon - margenLon, hiLon = maxLon + margenLon;
  let loLat = minLat - margenLat, hiLat = maxLat + margenLat;

  let mercLoX = lonAMercatorX(loLon), mercHiX = lonAMercatorX(hiLon);
  let mercLoY = latAMercatorY(hiLat), mercHiY = latAMercatorY(loLat);
  let anchoMerc = mercHiX - mercLoX;
  let altoMerc = mercHiY - mercLoY;

  // Si se pidió una proporción de destino (ancho/alto de la caja donde va
  // a caer la imagen en el PDF), se agranda el margen en UN SOLO eje —
  // el que haga falta — hasta que la proporción del recorte coincida
  // EXACTAMENTE con la de esa caja. Así, cuando después se ajuste la
  // imagen a la caja (recortarImagenParaCobertura), ya no tiene que
  // recortar NADA — las proporciones ya vienen iguales. Antes, sin esto,
  // el polígono se generaba con su proporción NATURAL (alta y angosta,
  // por la forma real de la jurisdicción) y el recorte posterior le
  // quitaba un lado entero para forzarlo a caber en una caja más ancha —
  // por eso se veía "cortado" sin importar cuánto margen tuviera de por
  // sí, el problema nunca fue la cantidad de margen sino la forma.
  if (aspectoObjetivo && aspectoObjetivo > 0) {
    const aspectoActual = anchoMerc / altoMerc;
    if (aspectoActual < aspectoObjetivo) {
      // Más angosto de lo que hace falta — se agranda el ancho (Lon).
      const anchoMercDeseado = altoMerc * aspectoObjetivo;
      const extra = (anchoMercDeseado - anchoMerc) / 2;
      mercLoX -= extra; mercHiX += extra;
      anchoMerc = mercHiX - mercLoX;
    } else if (aspectoActual > aspectoObjetivo) {
      // Más ancho de lo que hace falta — se agranda el alto (Lat).
      const altoMercDeseado = anchoMerc / aspectoObjetivo;
      const extra = (altoMercDeseado - altoMerc) / 2;
      mercLoY -= extra; mercHiY += extra;
      altoMerc = mercHiY - mercLoY;
    }
  }

  const alto = Math.max(1, Math.round(anchoLienzo * (altoMerc / anchoMerc)));

  function lonAX(lon: number): number {
    return ((lonAMercatorX(lon) - mercLoX) / anchoMerc) * anchoLienzo;
  }
  function latAY(lat: number): number {
    return ((latAMercatorY(lat) - mercLoY) / altoMerc) * alto;
  }

  const canvas = document.createElement('canvas');
  canvas.width = anchoLienzo;
  canvas.height = alto;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  // Con zonas extra, todos los anillos se trazan en el MISMO sentido para
  // que el recorte sea la unión (si no, un círculo que se cruza con el
  // polígono podría «restarse» y dejar un hueco).
  const areaFirmada = (an: [number, number][]) => { let a = 0; for (let i = 0, j = an.length - 1; i < an.length; j = i++) a += (an[j][0] - an[i][0]) * (an[j][1] + an[i][1]); return a; };
  const mismoSentido = (an: [number, number][]) => (areaFirmada(an) < 0 ? [...an].reverse() : an);
  const anillosRecorte = zonasExtra.length > 0 ? [...anillos, ...zonasExtra].map(mismoSentido) : anillos;
  function trazarAnillosComoRuta(soloJurisdiccion = false) {
    ctx.beginPath();
    for (const anillo of soloJurisdiccion ? anillos : anillosRecorte) {
      if (anillo.length === 0) continue;
      ctx.moveTo(lonAX(anillo[0][0]), latAY(anillo[0][1]));
      for (let i = 1; i < anillo.length; i++) ctx.lineTo(lonAX(anillo[i][0]), latAY(anillo[i][1]));
      ctx.closePath();
    }
  }

  // Fondo neutro — SOLO dentro del polígono (recortado, igual que las
  // calles de abajo), para el caso de que una calle puntual no llegara a
  // cargar. Antes se pintaba en TODO el lienzo, sin recortar — así,
  // cualquier hueco entre el polígono y el borde del lienzo (o entre dos
  // polígonos separados, si la capa incluye territorios lejanos) se veía
  // como un bloque beige sólido en vez de transparente. Ahora, fuera del
  // polígono, el lienzo queda genuinamente transparente.
  ctx.save();
  if (!fondoCompleto) { trazarAnillosComoRuta(); ctx.clip(); }
  ctx.fillStyle = colorFondoPoligono;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();

  // 1) CALLES REALES — recortadas al polígono con ctx.clip() antes de
  // dibujar nada más. Se salta por completo si mostrarCalles=false (ver
  // comentario en OpcionesPoligonoAislado) — el fondo neutro de arriba
  // queda tal cual, como único "terreno".
  //
  // El zoom se calcula SIEMPRE según el área real a cubrir — antes tenía
  // un mínimo forzado de 13, pensado para zonas pequeñas (un CAI, un
  // cuadrante). Para un área mucho más grande (el mapa general, que puede
  // cubrir toda la ciudad), ese mínimo obligaba a pedir muchísimas más
  // calles ("tiles") de las que en realidad hacían falta para el tamaño
  // de la imagen — cientos, en vez de una docena — y esa sobrecarga de
  // peticiones simultáneas terminaba dejando la mayoría sin cargar
  // (silenciosamente, cada una queda transparente si falla), por lo que
  // en la imagen final solo se veían los bordes de los polígonos, sin
  // calles ni mapa de calor debajo. Ahora el zoom se ajusta al tamaño
  // real del área — una zona pequeña sigue pidiendo el mismo detalle de
  // siempre, y una zona grande pide menos tiles, pero más grandes, en vez
  // de miles de tiles diminutos.
  if (mostrarCalles) {
  const zoom = Math.max(3, Math.min(18, Math.floor(Math.log2(anchoLienzo / (anchoMerc * TAMANO_TILE)))));
  const escalaMundo = Math.pow(2, zoom);
  const txMin = Math.floor(mercLoX * escalaMundo);
  const txMax = Math.floor(mercHiX * escalaMundo);
  const tyMin = Math.floor(mercLoY * escalaMundo);
  const tyMax = Math.floor(mercHiY * escalaMundo);

  ctx.save();
  if (!fondoCompleto) { trazarAnillosComoRuta(); ctx.clip(); }
  try {
    const tareasTiles: Promise<void>[] = [];
    for (let tx = txMin; tx <= txMax; tx++) {
      for (let ty = tyMin; ty <= tyMax; ty++) {
        const subdominio = ['a', 'b', 'c'][(tx + ty) % 3];
        // Mismos proveedores que el mapa en pantalla: calles de OpenStreetMap
        // o imagen satelital de Esri (Satélite e Híbrido; las vías y nombres
        // del Híbrido se dibujan encima, más abajo). Ambos permiten CORS.
        const url = mapaBase === 'mapa'
          ? `https://${subdominio}.tile.openstreetmap.org/${zoom}/${tx}/${ty}.png`
          : `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${ty}/${tx}`;
        tareasTiles.push(
          cargarImagen(url, true)
            .then((img) => {
              const xIzq = ((tx / escalaMundo - mercLoX) / anchoMerc) * anchoLienzo;
              const yArriba = ((ty / escalaMundo - mercLoY) / altoMerc) * alto;
              const anchoTile = ((1 / escalaMundo) / anchoMerc) * anchoLienzo;
              const altoTile = ((1 / escalaMundo) / altoMerc) * alto;
              ctx.drawImage(img, xIzq, yArriba, anchoTile + 0.5, altoTile + 0.5);
            })
            .catch(() => { /* tile puntual falló — se deja transparente ahí y se sigue */ }),
        );
      }
    }
    await Promise.all(tareasTiles);
    // Híbrido: vías y nombres de lugares de Esri sobre la imagen satelital,
    // igual que en pantalla.
    if (mapaBase === 'hibrido' && !relieve) {
      for (const servicio of ['World_Transportation', 'World_Boundaries_and_Places']) {
        const capasHibrido: Promise<void>[] = [];
        for (let tx = txMin; tx <= txMax; tx++) {
          for (let ty = tyMin; ty <= tyMax; ty++) {
            capasHibrido.push(cargarImagen(`https://server.arcgisonline.com/ArcGIS/rest/services/Reference/${servicio}/MapServer/tile/${zoom}/${ty}/${tx}`, true).then((img) => {
              const xIzq = ((tx / escalaMundo - mercLoX) / anchoMerc) * anchoLienzo;
              const yArriba = ((ty / escalaMundo - mercLoY) / altoMerc) * alto;
              ctx.drawImage(img, xIzq, yArriba, ((1 / escalaMundo) / anchoMerc) * anchoLienzo + 0.5, ((1 / escalaMundo) / altoMerc) * alto + 0.5);
            }).catch(() => { /* sin vías en ese pedazo */ }));
          }
        }
        await Promise.all(capasHibrido);
      }
    }
    // Alto relieve: el mismo relieve de pantalla (pintado desde el DEM).
    // «color»: tapa las calles con el relieve y, si se pidió, encima vías y
    // nombres; «sombra» (satélite): solo el sombreado, multiplicado.
    if (relieve) {
      const zr = Math.min(zoom, ZOOM_MAX_DEM);
      const er = Math.pow(2, zr);
      const dibujar = (img: CanvasImageSource, tx: number, ty: number) => {
        const xIzq = ((tx / er - mercLoX) / anchoMerc) * anchoLienzo;
        const yArriba = ((ty / er - mercLoY) / altoMerc) * alto;
        ctx.drawImage(img, xIzq, yArriba, ((1 / er) / anchoMerc) * anchoLienzo + 0.5, ((1 / er) / altoMerc) * alto + 0.5);
      };
      const tareas: Promise<void>[] = [];
      const capasRelieve: { tx: number; ty: number; c: HTMLCanvasElement }[] = [];
      for (let tx = Math.floor(mercLoX * er); tx <= Math.floor(mercHiX * er); tx++) {
        for (let ty = Math.floor(mercLoY * er); ty <= Math.floor(mercHiY * er); ty++) {
          tareas.push(canvasRelieve(zr, tx, ty, { modo: relieve.modo, exageracion: relieve.exageracion }).then((c) => { capasRelieve.push({ tx, ty, c }); }).catch(() => { /* sin relieve en ese pedazo */ }));
        }
      }
      await Promise.all(tareas);
      if (relieve.modo === 'sombra') { ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.85; }
      for (const { tx, ty, c } of capasRelieve) dibujar(c, tx, ty);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      if (relieve.modo === 'color' && relieve.vias) {
        const zv = zoom;
        const ev = Math.pow(2, zv);
        const refs: Promise<void>[] = [];
        for (const servicio of ['World_Transportation', 'World_Boundaries_and_Places']) {
          for (let tx = Math.floor(mercLoX * ev); tx <= Math.floor(mercHiX * ev); tx++) {
            for (let ty = Math.floor(mercLoY * ev); ty <= Math.floor(mercHiY * ev); ty++) {
              refs.push(cargarImagen(`https://server.arcgisonline.com/ArcGIS/rest/services/Reference/${servicio}/MapServer/tile/${zv}/${ty}/${tx}`, true).then((img) => {
                const xIzq = ((tx / ev - mercLoX) / anchoMerc) * anchoLienzo;
                const yArriba = ((ty / ev - mercLoY) / altoMerc) * alto;
                ctx.drawImage(img, xIzq, yArriba, ((1 / ev) / anchoMerc) * anchoLienzo + 0.5, ((1 / ev) / altoMerc) * alto + 0.5);
              }).catch(() => { /* sin vías en ese pedazo */ }));
            }
          }
          await Promise.all(refs.splice(0));
        }
      }
    }
  } finally {
    ctx.restore();
  }
  }

  // 2) Relleno MUY tenue adicional, encima de las calles.
  trazarAnillosComoRuta();
  ctx.fillStyle = `rgba(17, 103, 98, ${opacidadPoligono})`;
  ctx.fill();

  // 2b) Colores de las capas (CAI, intensidad) — iguales a los de pantalla.
  if (rellenos.length > 0) {
    try {
      ctx.save();
      trazarAnillosComoRuta();
      ctx.clip();
      for (const r of rellenos) {
        ctx.beginPath();
        for (const anillo of r.anillos) {
          if (anillo.length === 0) continue;
          ctx.moveTo(lonAX(anillo[0][0]), latAY(anillo[0][1]));
          for (let i = 1; i < anillo.length; i++) ctx.lineTo(lonAX(anillo[i][0]), latAY(anillo[i][1]));
          ctx.closePath();
        }
        ctx.globalAlpha = Math.max(0, Math.min(1, r.opacidad));
        ctx.fillStyle = r.color;
        ctx.fill('evenodd');
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    } catch (e) {
      console.warn('[exportarPoligonoMapa] No se pudieron pintar los colores de las capas:', e);
    }
  }

  // 3) Mapa de calor — superficie continua (Kernel Density, Silverman/ArcGIS).
  if (mostrarCalor && puntos.length > 0) {
    const resultadoKernel = calcularKernelDensidad(puntos as PuntoDensidad[], colores);
    if (resultadoKernel) {
      const img = await cargarImagen(resultadoKernel.dataUrl, false);
      const [[latSur, lonOeste], [latNorte, lonEste]] = resultadoKernel.bounds;
      const x0 = lonAX(lonOeste), x1 = lonAX(lonEste);
      const y0 = latAY(latNorte), y1 = latAY(latSur);

      ctx.save();
      trazarAnillosComoRuta();
      ctx.clip();
      ctx.globalAlpha = opacidadCalor;
      ctx.drawImage(img, Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      ctx.globalAlpha = 1;
      ctx.restore();
    }
  }

  // 3b) Puntos individuales (modo «Puntos»), con el mismo color, tamaño y
  //     relleno de pantalla. Se recortan al área, salvo con el mapa completo.
  if (puntosMarcados.length > 0) {
    const k = escalaPantalla ? Math.min(1.8, Math.max(0.55, (lonAX(1) - lonAX(0)) / escalaPantalla.pxPorGradoLon)) : Math.max(0.6, anchoLienzo / 1200);
    ctx.save();
    if (!fondoCompleto) { trazarAnillosComoRuta(); ctx.clip(); }
    for (const p of puntosMarcados) {
      const x = lonAX(p.lon), y = latAY(p.lat);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.5, p.radio * k), 0, Math.PI * 2);
      ctx.globalAlpha = Math.max(0, Math.min(1, p.relleno));
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = Math.max(0.8, p.grosor * k);
      ctx.strokeStyle = p.color;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4) Borde del polígono, sin recorte (las zonas extra llevan un borde gris suave).
  if (zonasExtra.length > 0) {
    ctx.save();
    ctx.beginPath();
    for (const an of zonasExtra) { if (!an.length) continue; ctx.moveTo(lonAX(an[0][0]), latAY(an[0][1])); for (let i = 1; i < an.length; i++) ctx.lineTo(lonAX(an[i][0]), latAY(an[i][1])); ctx.closePath(); }
    ctx.strokeStyle = 'rgba(100,116,139,0.55)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.restore();
  }
  trazarAnillosComoRuta(true);
  ctx.strokeStyle = colorBorde;
  ctx.lineWidth = 3;
  ctx.stroke();

  // 4b) Límites internos (ej. cuadrantes dentro de una estación o CAI, o
  // las capas administrativas cargadas para el mapa general). Se envuelve
  // en try/catch a propósito: esto se dibuja DESPUÉS de las calles y el
  // mapa de calor, que ya quedaron listos en el canvas — si una geometría
  // rara acá fallara, no debe borrar ni impedir lo que ya se dibujó antes.
  if (anillosInternos.length > 0) {
    try {
      ctx.beginPath();
      for (const anillo of anillosInternos) {
        if (anillo.length === 0) continue;
        ctx.moveTo(lonAX(anillo[0][0]), latAY(anillo[0][1]));
        for (let i = 1; i < anillo.length; i++) ctx.lineTo(lonAX(anillo[i][0]), latAY(anillo[i][1]));
        ctx.closePath();
      }
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 3;
      ctx.stroke();
    } catch (e) {
      console.warn('[exportarPoligonoMapa] No se pudieron dibujar los límites internos, se sigue sin ellos:', e);
    }
  }

  // 4b) Marcadores (Plan Candado). Los que caen en el mismo sitio se abren
  //     en abanico, igual que en pantalla.
  if (marcadores.length > 0) {
    // Misma proporción que en pantalla (si se conoce); si no, según el ancho.
    const k = escalaPantalla ? Math.min(1.8, Math.max(0.55, (lonAX(1) - lonAX(0)) / escalaPantalla.pxPorGradoLon)) : Math.max(0.6, anchoLienzo / 1200);
    const grupos = new Map<string, number[]>();
    marcadores.forEach((m, i) => { const c = `${m.lat.toFixed(4)},${m.lon.toFixed(4)}`; grupos.set(c, [...(grupos.get(c) ?? []), i]); });
    const off = new Map<number, [number, number]>();
    for (const ids of grupos.values()) ids.forEach((i, j) => {
      if (ids.length === 1) { off.set(i, [0, 0]); return; }
      const ang = (2 * Math.PI * j) / ids.length - Math.PI / 2;
      const r = (16 + ids.length * 2) * k;
      off.set(i, [Math.cos(ang) * r, Math.sin(ang) * r]);
    });
    const orden = marcadores.map((m, i) => ({ m, i })).sort((a, b) => b.m.lat - a.m.lat);
    // Líneas de las etiquetas (debajo de los pines), donde se dejaron en pantalla.
    for (const m of marcadores) {
      if (!m.rotulo) continue;
      const x0 = lonAX(m.rotulo.lon), y0 = latAY(m.rotulo.lat), x1 = lonAX(m.lon), y1 = latAY(m.lat);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4.5 * k;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.strokeStyle = m.color; ctx.lineWidth = 2.2 * k;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.restore();
    }
    for (const { m, i } of orden) {
      const [dx, dy] = off.get(i) ?? [0, 0];
      const x = lonAX(m.lon) + dx;
      const y = latAY(m.lat) + dy;
      ctx.save();
      ctx.shadowColor = 'rgba(15,23,42,0.45)';
      ctx.shadowBlur = 4 * k;
      ctx.shadowOffsetY = 1.5 * k;
      ctx.lineWidth = 2.2 * k;
      ctx.strokeStyle = '#ffffff';
      ctx.fillStyle = m.color;
      if (m.forma === 'pin') {
        const s = k * (40 / 40);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.bezierCurveTo(x, y, x + 12.5 * s, y - 13.4 * s, x + 12.5 * s, y - 24 * s);
        ctx.arc(x, y - 24 * s, 12.5 * s, 0, Math.PI, true);
        ctx.bezierCurveTo(x - 12.5 * s, y - 13.4 * s, x, y, x, y);
        ctx.closePath();
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y - 24 * s, 8.6 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = m.color;
        ctx.font = `800 ${(m.texto.length > 1 ? 10.5 : 12) * s}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(m.texto, x, y - 23.5 * s);
      } else {
        const t = 26 * k;
        const r = 6 * k;
        ctx.beginPath();
        ctx.roundRect(x - t / 2, y - t / 2, t, t, r);
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 ${(m.texto.length > 2 ? 9.5 : 11) * k}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(m.texto, x, y + 0.5 * k);
      }
      ctx.restore();
    }
    // Cajas de las etiquetas (encima de todo lo del Plan Candado).
    for (const m of marcadores) {
      if (!m.rotulo) continue;
      const x = lonAX(m.rotulo.lon), y = latAY(m.rotulo.lat);
      const f1 = 11 * k, f2 = 10 * k, padX = 7 * k, padY = 3 * k;
      ctx.save();
      ctx.font = `700 ${f1}px system-ui, Arial, sans-serif`;
      const w1 = ctx.measureText(m.rotulo.titulo).width;
      ctx.font = `600 ${f2}px system-ui, Arial, sans-serif`;
      const w2 = m.rotulo.subtitulo ? ctx.measureText(m.rotulo.subtitulo).width : 0;
      const ancho = Math.max(w1, w2) + padX * 2;
      const alto = (m.rotulo.subtitulo ? f1 * 1.25 + f2 * 1.25 : f1 * 1.25) + padY * 2;
      ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 6 * k; ctx.shadowOffsetY = 2 * k;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.roundRect(x - ancho / 2, y - alto / 2, ancho, alto, 6 * k); ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = m.color; ctx.lineWidth = 2 * k; ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const yTitulo = m.rotulo.subtitulo ? y - alto / 2 + padY + f1 * 0.62 : y;
      ctx.fillStyle = '#10233f'; ctx.font = `700 ${f1}px system-ui, Arial, sans-serif`;
      ctx.fillText(m.rotulo.titulo, x, yTitulo);
      if (m.rotulo.subtitulo) {
        ctx.fillStyle = '#475569'; ctx.font = `600 ${f2}px system-ui, Arial, sans-serif`;
        ctx.fillText(m.rotulo.subtitulo, x, yTitulo + f1 * 0.62 + f2 * 0.68);
      }
      ctx.restore();
    }
  }

  // 5) Etiqueta(s) — esquina con menos densidad de calor pintada ahí.
  // "gruposEtiquetas" dibuja VARIAS cajas separadas y apiladas (ej. una por
  // año: 2023, 2024, 2025 cada una aparte) en vez de una sola caja con
  // todo mezclado; si no se pasa, se usa "etiquetas" como una sola caja
  // (comportamiento de siempre, para CAI/zona que no lo necesitan).
  const grupos = gruposEtiquetas.length > 0 ? gruposEtiquetas : (etiquetas.length > 0 ? [{ titulo: '', lineas: etiquetas }] : []);
  if (grupos.length > 0) {
    const tamanoFuente = Math.max(9, Math.round(tamanoFuenteBase * (anchoLienzo / 1200)));
    const tamanoFuenteTitulo = Math.round(tamanoFuente * 1.05);
    const alturaLinea = Math.round(tamanoFuente * 1.4);
    const paddingX = Math.round(tamanoFuente * 0.7), paddingY = Math.round(tamanoFuente * 0.5), margenCaja = 16, espacioEntreCajas = 8;
    ctx.font = `bold ${tamanoFuente}px Arial`;

    const cajas = grupos.map((g) => {
      const lineasConTitulo = g.titulo ? [g.titulo, ...g.lineas] : g.lineas;
      const ancho = maxDe(lineasConTitulo.map((t) => ctx.measureText(t).width)) + paddingX * 2;
      const alto = paddingY * 2 + alturaLinea * lineasConTitulo.length;
      return { lineasConTitulo, ancho, alto };
    });
    const anchoCaja = maxDe(cajas.map((c) => c.ancho));
    const altoTotal = cajas.reduce((suma, c) => suma + c.alto, 0) + espacioEntreCajas * (cajas.length - 1);

    const candidatas = [
      { x: margenCaja, y: margenCaja },
      { x: canvas.width - anchoCaja - margenCaja, y: margenCaja },
      { x: margenCaja, y: canvas.height - altoTotal - margenCaja },
      { x: canvas.width - anchoCaja - margenCaja, y: canvas.height - altoTotal - margenCaja },
    ];

    function densidadPromedioEn(x: number, y: number, ancho: number, alto2: number): number {
      const xi = Math.max(0, Math.floor(x)), yi = Math.max(0, Math.floor(y));
      const anchoReal = Math.min(ancho, canvas.width - xi);
      const altoReal = Math.min(alto2, canvas.height - yi);
      if (anchoReal <= 0 || altoReal <= 0) return Infinity;
      const datos = ctx.getImageData(xi, yi, anchoReal, altoReal).data;
      let suma = 0;
      for (let i = 3; i < datos.length; i += 4) suma += datos[i];
      return suma / (anchoReal * altoReal);
    }

    let mejor = candidatas[0];
    let mejorDensidad = Infinity;
    for (const c of candidatas) {
      const d = densidadPromedioEn(c.x, c.y, anchoCaja, altoTotal);
      if (d < mejorDensidad) {
        mejorDensidad = d;
        mejor = c;
      }
    }

    ctx.globalAlpha = opacidadEtiquetas;
    let yActual = mejor.y;
    for (const caja of cajas) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(mejor.x, yActual, anchoCaja, caja.alto);
      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'middle';
      caja.lineasConTitulo.forEach((texto, i) => {
        ctx.fillText(texto, mejor.x + paddingX, yActual + paddingY + alturaLinea * i + alturaLinea / 2);
      });
      yActual += caja.alto + espacioEntreCajas;
    }
    ctx.globalAlpha = 1;
  }

  // 5b) Nombres de zona (los mismos rótulos «CAI 1», «CAI 2»… de la pantalla).
  const nombresZonas = opciones.nombresZonas ?? [];
  if (nombresZonas.length > 0) {
    const k = vistaFija && escalaPantalla ? (lonAX(1) - lonAX(0)) / escalaPantalla.pxPorGradoLon : canvas.width / 1200;
    const tam = Math.max(10, 13 * k);
    const oscuro = mapaBase !== 'mapa';
    ctx.save();
    ctx.globalAlpha = opacidadEtiquetas;
    ctx.font = `800 ${tam}px system-ui, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = tam * 0.3;
    ctx.strokeStyle = oscuro ? 'rgba(0,0,0,0.85)' : 'rgba(255,255,255,0.95)';
    ctx.fillStyle = oscuro ? '#ffffff' : '#10233f';
    for (const z of nombresZonas) {
      const x = lonAX(z.lon), y = latAY(z.lat);
      ctx.strokeText(z.nombre, x, y);
      ctx.fillText(z.nombre, x, y);
    }
    ctx.restore();
  }

  // 6) Flechas a los barrios más afectados — al final, encima de todo,
  //    con la MISMA proyección (lonAX/latAY) que el calor y los polígonos.
  if (flechas.length > 0) {
    // Encuadre de pantalla: 11.5 px en pantalla × (px del lienzo / px de pantalla).
    const escalaFija = opciones.escalaFlechas ?? (vistaFija && escalaPantalla ? ((lonAX(1) - lonAX(0)) / escalaPantalla.pxPorGradoLon) * (11.5 / 15) : undefined);
    dibujarFlechasBarrios(ctx, flechas, (lat, lon) => ({ x: lonAX(lon), y: latAY(lat) }), canvas.width, canvas.height, escalaFija);
  }

  // 7) Convención de los puntos (delito y color de cada mes), abajo a la izquierda.
  const leyenda = opciones.leyendaPuntos;
  if (leyenda && leyenda.items.length > 0) {
    const k = canvas.width / 1200;
    const fs = Math.max(11, 14 * k), pad = 12 * k, fila = fs * 1.55, r = fs * 0.42;
    ctx.save();
    ctx.font = `700 ${fs * 1.05}px system-ui, Arial, sans-serif`;
    const anchoTitulo = ctx.measureText(leyenda.titulo).width;
    ctx.font = `500 ${fs * 0.85}px system-ui, Arial, sans-serif`;
    const anchoSub = leyenda.subtitulo ? ctx.measureText(leyenda.subtitulo).width : 0;
    ctx.font = `600 ${fs}px system-ui, Arial, sans-serif`;
    const anchoItems = Math.max(...leyenda.items.map((it) => ctx.measureText(it.texto).width)) + r * 2 + fs * 0.6;
    const ancho = Math.max(anchoTitulo, anchoSub, anchoItems) + pad * 2;
    const alto = pad * 2 + fs * 1.3 + (leyenda.subtitulo ? fs * 1.1 : 0) + fila * leyenda.items.length;
    const x0 = pad * 1.5, y0 = canvas.height - alto - pad * 1.5;
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = Math.max(1, k);
    const rr = 8 * k;
    ctx.beginPath();
    ctx.moveTo(x0 + rr, y0); ctx.arcTo(x0 + ancho, y0, x0 + ancho, y0 + alto, rr); ctx.arcTo(x0 + ancho, y0 + alto, x0, y0 + alto, rr);
    ctx.arcTo(x0, y0 + alto, x0, y0, rr); ctx.arcTo(x0, y0, x0 + ancho, y0, rr); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.textBaseline = 'middle';
    let y = y0 + pad + fs * 0.6;
    ctx.fillStyle = '#10233f';
    ctx.font = `700 ${fs * 1.05}px system-ui, Arial, sans-serif`;
    ctx.fillText(leyenda.titulo, x0 + pad, y);
    y += fs * 1.15;
    if (leyenda.subtitulo) {
      ctx.fillStyle = '#64748b';
      ctx.font = `500 ${fs * 0.85}px system-ui, Arial, sans-serif`;
      ctx.fillText(leyenda.subtitulo, x0 + pad, y);
      y += fs * 1.1;
    }
    ctx.font = `600 ${fs}px system-ui, Arial, sans-serif`;
    for (const it of leyenda.items) {
      y += fila / 2;
      ctx.beginPath(); ctx.arc(x0 + pad + r, y, r, 0, Math.PI * 2);
      ctx.fillStyle = it.color; ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1, 1.5 * k); ctx.stroke();
      ctx.fillStyle = '#334155';
      ctx.fillText(it.texto, x0 + pad + r * 2 + fs * 0.6, y);
      y += fila / 2;
    }
    ctx.restore();
  }

  return canvas;
}

// Descarga el PNG (o lo copia al portapapeles) — construido sobre el mismo
// núcleo de arriba.
export async function exportarPoligonoAislado(opciones: OpcionesPoligonoAislado & { nombreArchivo: string; alPortapapeles?: boolean }): Promise<void> {
  const canvas = await generarCanvasPoligonoAislado(opciones);

  if (opciones.alPortapapeles) {
    const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('No fue posible generar la imagen para copiarla al portapapeles.');
    if (!navigator.clipboard || !('write' in navigator.clipboard)) {
      throw new Error('Este navegador no permite copiar imágenes al portapapeles — usa "Descargar imagen" en su lugar.');
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return;
  }

  let dataUrl: string;
  try {
    dataUrl = canvas.toDataURL('image/png');
  } catch (err) {
    console.error('[exportarPoligonoAislado] El lienzo quedó bloqueado (canvas "tainted") — probablemente por las tiles de calles:', err);
    throw new Error('No fue posible generar la imagen (el lienzo quedó bloqueado). Revisa la consola (F12) para más detalle.');
  }
  const enlace = document.createElement('a');
  enlace.download = `${opciones.nombreArchivo}.png`;
  enlace.href = dataUrl;
  enlace.click();
}

// Genera SOLO el data URL (para usarlo como miniatura de vista previa, ej.
// <img src={...}/>) — usa un lienzo más chico por defecto para que
// generar varias miniaturas a la vez (una por CAI) no sea lento.
export async function generarDataUrlPoligonoAislado(opciones: OpcionesPoligonoAislado): Promise<string> {
  const canvas = await generarCanvasPoligonoAislado({ anchoLienzo: 420, ...opciones });
  return canvas.toDataURL('image/png');
}
