import { useEffect, useRef, useState } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';

/**
 * Control de zoom con barra deslizante (sin los botones +/- de Leaflet).
 * Va DENTRO de <MapContainer zoomControl={false}> (usa useMap()).
 *
 * El zoom avanza de a poco (pasos de ¼ de nivel) y se ve en porcentaje:
 * 100 % = zoom con el que abre el mapa; cada nivel completo duplica
 * (200 %, 400 %…) o reduce a la mitad (50 %). Se puede escribir el
 * porcentaje exacto o usar los botones + / −.
 */
const PASO = 0.25;

export function ZoomSliderControl({ zoomBase = 12 }: { zoomBase?: number }) {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  const [textoPct, setTextoPct] = useState<string | null>(null);
  const minZoom = map.getMinZoom() || 3;
  const maxZoom = map.getMaxZoom() && map.getMaxZoom() !== Infinity ? map.getMaxZoom() : 18;
  const contenedorRef = useRef<HTMLDivElement>(null);

  // Rueda del mouse, pellizco o doble clic: la barra refleja el zoom real.
  useEffect(() => {
    const actualizar = () => setZoom(map.getZoom());
    map.on('zoom', actualizar);
    map.on('zoomend', actualizar);
    return () => { map.off('zoom', actualizar); map.off('zoomend', actualizar); };
  }, [map]);

  // Leaflet engancha sus eventos nativos de arrastre sobre el contenedor;
  // así se desactivan para este control (como hacen sus controles nativos).
  useEffect(() => {
    if (!contenedorRef.current) return;
    L.DomEvent.disableClickPropagation(contenedorRef.current);
    L.DomEvent.disableScrollPropagation(contenedorRef.current);
  }, []);

  const limitar = (z: number) => Math.min(maxZoom, Math.max(minZoom, Math.round(z * 20) / 20));
  const irA = (z: number) => { const n = limitar(z); setZoom(n); map.setZoom(n); };
  const pct = Math.round(Math.pow(2, zoom - zoomBase) * 100);
  const aplicarPct = (texto: string) => {
    const v = Number(texto.replace('%', '').replace(',', '.').trim());
    if (Number.isFinite(v) && v > 0) irA(zoomBase + Math.log2(v / 100));
    setTextoPct(null);
  };
  const boton = 'flex h-5 w-6 items-center justify-center rounded text-[13px] font-bold leading-none text-[#10233f] hover:bg-slate-100';

  return (
    <div
      ref={contenedorRef}
      className="leaflet-bar leaflet-control flex flex-col items-center gap-1 rounded bg-white p-1.5 shadow"
      style={{ position: 'absolute', top: 80, left: 10, zIndex: 1000 }}
    >
      <button type="button" className={boton} onClick={() => irA(Math.round((zoom + PASO) / PASO) * PASO)} title="Acercar (¼ de nivel)" aria-label="Acercar">+</button>
      <input
        type="range"
        min={minZoom}
        max={maxZoom}
        step={0.05}
        value={zoom}
        onChange={(e) => irA(Number(e.target.value))}
        // Barra vertical — se logra rotando un input horizontal normal.
        style={{ writingMode: 'vertical-lr' as any, direction: 'rtl', width: 20, height: 100, cursor: 'pointer' }}
        title={`Zoom: ${pct} %`}
        aria-label="Zoom del mapa"
      />
      <button type="button" className={boton} onClick={() => irA(Math.round((zoom - PASO) / PASO) * PASO)} title="Alejar (¼ de nivel)" aria-label="Alejar">−</button>
      <input
        type="text"
        inputMode="decimal"
        value={textoPct ?? `${pct}%`}
        onFocus={(e) => { setTextoPct(String(pct)); requestAnimationFrame(() => e.target.select()); }}
        onChange={(e) => setTextoPct(e.target.value)}
        onBlur={(e) => aplicarPct(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setTextoPct(null); (e.target as HTMLInputElement).blur(); } }}
        title="Escriba el porcentaje de zoom (100 % = vista inicial) y presione Enter"
        aria-label="Porcentaje de zoom"
        className="w-[46px] rounded border border-slate-200 px-0.5 py-0.5 text-center text-[10.5px] font-semibold tabular-nums text-[#10233f] focus:border-[#116762] focus:outline-none"
      />
    </div>
  );
}
