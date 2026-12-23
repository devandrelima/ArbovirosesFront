import { useEffect, useMemo, useState } from 'react';
import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import { GeoJSON, MapContainer, TileLayer, useMap } from 'react-leaflet';
import type { NeighborhoodInfo } from '../Entity/NeighborhoodInfo';
import 'leaflet/dist/leaflet.css';

type NeighborhoodGeoJSON = FeatureCollection<Polygon | MultiPolygon, { bairro: string }>;
type NeighborhoodCases = Pick<NeighborhoodInfo, 'nomeBairro' | 'casosReportados' | 'curados' | 'mortePorAgravo'>;

const colors = ['#ffffcc', '#ffeda0', '#fed976', '#feb24c', '#fd8d3c', '#fc4e2a', '#e31a1c', '#bd0026', '#800026'];
const aliases = new Map([
  ['ABOLICAO', 'ABOLICOES'],
  ['DIX SEPT ROSADO', 'GOV DIX SEPT ROSADO'],
  ['MONS ALFREDO SIMONNETI', 'MONSENHOR ALFREDO SIMONETI'],
  ['SAO MANOEL', 'ALTO DE SAO MANOEL'],
  ['VINGT ROSADO', 'RINCAO'],
  ['CONJ VINGT ROSADO', 'RINCAO'],
]);

function neighborhoodKey(name: string) {
  const normalized = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase().replace(/[.-]/g, ' ').replace(/\s+/g, ' ').trim();
  return aliases.get(normalized) ?? normalized;
}

function colorForCount(count: number, maximum: number) {
  const position = (count / maximum) * (colors.length - 1);
  const index = Math.min(Math.floor(position), colors.length - 2);
  const fraction = position - index;
  const channels = [1, 3, 5].map((offset) => {
    const start = parseInt(colors[index].slice(offset, offset + 2), 16);
    const end = parseInt(colors[index + 1].slice(offset, offset + 2), 16);
    return Math.round(start + (end - start) * fraction);
  });
  return `rgb(${channels.join(', ')})`;
}

function DarkModeTiles({ dark }: { dark: boolean }) {
  const map = useMap();
  useEffect(() => {
    const pane = map.getPane('tilePane');
    if (pane) pane.style.filter = dark ? 'invert(1) hue-rotate(180deg)' : '';
  }, [dark, map]);
  return null;
}

function CaseLayer({ geo, data, dark }: { geo: NeighborhoodGeoJSON; data: NeighborhoodCases[]; dark: boolean }) {
  const { byNeighborhood, urban, rural, unmapped, maximum } = useMemo(() => {
    const byNeighborhood = new Map<string, { cases: number; recovered: number; deaths: number }>();
    for (const row of data) {
      const key = neighborhoodKey(row.nomeBairro ?? '');
      const totals = byNeighborhood.get(key) ?? { cases: 0, recovered: 0, deaths: 0 };
      totals.cases += row.casosReportados;
      totals.recovered += row.curados;
      totals.deaths += row.mortePorAgravo;
      byNeighborhood.set(key, totals);
    }
    const mappedKeys = new Set(geo.features.map(({ properties }) => neighborhoodKey(properties.bairro)));
    const counts = [...mappedKeys].map((key) => byNeighborhood.get(key)?.cases ?? 0);
    const rural = byNeighborhood.get('ZONA RURAL')?.cases ?? 0;
    const unmapped = [...byNeighborhood].reduce((total, [key, row]) =>
      mappedKeys.has(key) || key === 'ZONA RURAL' ? total : total + row.cases, 0);
    return {
      byNeighborhood,
      urban: counts.reduce((total, count) => total + count, 0),
      rural,
      unmapped,
      maximum: Math.max(0, ...counts),
    };
  }, [data, geo]);
  const [minimum, setMinimum] = useState(0);
  const [upper, setUpper] = useState(maximum);
  const [hovered, setHovered] = useState<number | null>(null);
  const total = urban + rural;
  const percentage = (count: number) => total ? (count / total) * 100 : 0;
  const format = (count: number) => count.toLocaleString('pt-BR');

  return (
    <>
      <div className="relative isolate">
        <MapContainer center={[-5.18, -37.34]} zoom={12} className="h-[480px] w-full" scrollWheelZoom={false}>
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          />
          <DarkModeTiles dark={dark} />
          <GeoJSON
            data={geo}
            style={(feature) => {
              const count = byNeighborhood.get(neighborhoodKey(feature?.properties.bairro ?? ''))?.cases ?? 0;
              const inRange = count >= minimum && count <= upper;
              const highlighted = inRange && hovered !== null && Math.abs(count - hovered) <= 1;
              const neutral = dark ? '#334155' : '#e2e8f0';
              return {
                color: dark ? '#f8fafc' : '#0f172a',
                weight: highlighted ? 2.4 : 0.5,
                fillColor: inRange && count > 0 ? colorForCount(count, maximum) : neutral,
                fillOpacity: highlighted ? 1 : inRange ? 0.85 : 0.3,
              };
            }}
            onEachFeature={(feature, layer) => {
              const name = feature.properties.bairro;
              const row = byNeighborhood.get(neighborhoodKey(name));
              const tooltip = document.createElement('div');
              const title = document.createElement('strong');
              title.textContent = name;
              tooltip.append(title);
              for (const line of [
                `${format(row?.cases ?? 0)} casos`,
                `Curados: ${format(row?.recovered ?? 0)}`,
                `Óbitos pelo agravo: ${format(row?.deaths ?? 0)}`,
              ]) {
                const detail = document.createElement('div');
                detail.textContent = line;
                tooltip.append(detail);
              }
              layer.bindTooltip(tooltip, { sticky: true });
            }}
          />
        </MapContainer>

        <div className="absolute bottom-7 left-3 z-[500] w-52 max-w-[calc(100%-1.5rem)] rounded-lg border border-stroke bg-white/95 p-3 text-xs text-black shadow-md dark:border-strokedark dark:bg-boxdark dark:text-white">
          <p className="mb-2 font-semibold">Casos por bairro</p>
          <div
            className="h-3 rounded"
            style={{ background: maximum ? `linear-gradient(to right, ${colors.join(', ')})` : '#94a3b8' }}
            onMouseMove={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect();
              setHovered(Math.round(((event.clientX - bounds.left) / bounds.width) * maximum));
            }}
            onMouseLeave={() => setHovered(null)}
          />
          <div className="mb-2 flex justify-between">
            <span>0</span>
            {hovered !== null && <span>{format(hovered)}</span>}
            <span>{format(maximum)}</span>
          </div>
          <label className="flex items-center justify-between gap-2">
            <span>Mín. {format(minimum)}</span>
            <input className="w-24 accent-orange-500" type="range" min={0} max={maximum}
              value={minimum} disabled={!maximum} onChange={(event) => setMinimum(Math.min(event.target.valueAsNumber, upper))} />
          </label>
          <label className="mt-1 flex items-center justify-between gap-2">
            <span>Máx. {format(upper)}</span>
            <input className="w-24 accent-red-600" type="range" min={0} max={maximum}
              value={upper} disabled={!maximum} onChange={(event) => setUpper(Math.max(event.target.valueAsNumber, minimum))} />
          </label>
        </div>
      </div>

      <div className="mt-5 border-t border-stroke pt-4 dark:border-strokedark">
        <p className="mb-2 text-sm font-semibold text-black dark:text-white">Distribuição por zona</p>
        <div className="flex h-3 overflow-hidden rounded-full bg-gray-200 dark:bg-slate-700" aria-hidden="true">
          <div className="bg-teal-700" style={{ width: `${percentage(urban)}%` }} />
          <div className="bg-amber-600" style={{ width: `${percentage(rural)}%` }} />
        </div>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <span><strong>Urbana</strong> {format(urban)} casos</span>
          <span><strong>Rural</strong> {format(rural)} casos</span>
          {unmapped > 0 && <span><strong>Sem área no mapa</strong> {format(unmapped)} casos</span>}
        </div>
      </div>
    </>
  );
}

export default function HeatMap({ data }: { data: NeighborhoodCases[] }) {
  const [geo, setGeo] = useState<NeighborhoodGeoJSON | null>(null);
  const [failed, setFailed] = useState(false);
  const [dark, setDark] = useState(() => document.body.classList.contains('dark'));

  useEffect(() => {
    const observer = new MutationObserver(() => setDark(document.body.classList.contains('dark')));
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}geo/mossoro_bairros.geojson`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('Falha ao carregar a malha de bairros');
        return response.json();
      })
      .then((geometry: NeighborhoodGeoJSON) => setGeo(geometry))
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  if (failed) return <p role="alert">Não foi possível carregar os limites dos bairros de Mossoró.</p>;
  if (!geo) return <p role="status">Carregando mapa...</p>;

  return (
    <section aria-label="Mapa territorial" className="rounded-sm border border-stroke bg-white p-3 shadow-default dark:border-strokedark dark:bg-boxdark sm:p-5">
      <CaseLayer geo={geo} data={data} dark={dark} />
    </section>
  );
}
