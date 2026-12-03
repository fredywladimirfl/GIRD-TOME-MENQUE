import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpDown,
  BellRing,
  ChevronDown,
  ChevronUp,
  MapPin,
  Mountain,
  RefreshCw,
  Search,
  ShieldAlert,
  Waves,
  X,
} from 'lucide-react';
import { BiobioSeismicTimeline } from './BiobioSeismicTimeline';
import type { DashboardTargetView } from './SummaryDashboardPanel';
import type {
  EarthquakeEvent,
  EavTechnicalLevel,
  SeismicMaxDistanceKm,
  SeismicThresholdMag,
  VolcanoStatus,
} from '../types/gird';

interface SeismologyPanelProps {
  earthquakes: EarthquakeEvent[];
  earthquakeLastUpdated?: string | null;
  isRefreshingQuakes?: boolean;
  onRefreshEarthquakes: () => void;
  syncIntervalMinutes?: 15 | 30;
  onChangeSyncInterval?: (minutes: 15 | 30) => void;
  seismicThresholdMag?: SeismicThresholdMag;
  seismicMaxDistanceKm?: SeismicMaxDistanceKm;
  onChangeSeismicConfig?: (mag: SeismicThresholdMag, maxKm: SeismicMaxDistanceKm) => void;
  volcanoes: VolcanoStatus[];
  onSelectLocation: (coords: [number, number]) => void;
  onNavigate: (view: DashboardTargetView) => void;
  onTestMajorQuakeAlert?: () => void;
}

const TSUNAMI_EVAL_LABEL: Record<
  EarthquakeEvent['tsunamiEvaluation'],
  { label: string; colorClass: string }
> = {
  sin_peligro: {
    label: 'Sin amenaza tsunami',
    colorClass: 'text-emerald-700 dark:text-emerald-400',
  },
  evaluacion_shoa: {
    label: 'En evaluación SHOA',
    colorClass: 'text-amber-700 dark:text-amber-400',
  },
  alerta_tsunami: {
    label: 'Alerta Tsunami SNAM',
    colorClass: 'text-red-700 dark:text-red-400',
  },
};

function formatRelativeTimeEs(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return iso;
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'hace instantes';
  if (diffMin < 60) return `hace ${diffMin} min`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) return `hace ${diffHours} h`;
  return new Date(iso).toLocaleDateString('es-CL', { day: '2-digit', month: 'short' });
}

export const SeismologyPanel: React.FC<SeismologyPanelProps> = ({
  earthquakes,
  earthquakeLastUpdated,
  isRefreshingQuakes = false,
  onRefreshEarthquakes,
  syncIntervalMinutes = 15,
  onChangeSyncInterval,
  seismicThresholdMag = 4,
  seismicMaxDistanceKm = 0,
  onChangeSeismicConfig,
  volcanoes,
  onSelectLocation,
  onNavigate,
  onTestMajorQuakeAlert,
}) => {
  const [quakeFilter, setQuakeFilter] = useState<'todos' | 'cercanos' | 'significativos'>('todos');
  const [quakeSearch, setQuakeSearch] = useState('');
  const [quakeSort, setQuakeSort] = useState<'reciente' | 'magnitud' | 'cercano'>('reciente');
  const [selectedQuakeId, setSelectedQuakeId] = useState<string | null>(null);
  const [selectedVolcanoId, setSelectedVolcanoId] = useState<string | null>(null);
  const [eavFilter, setEavFilter] = useState<EavTechnicalLevel | 'todos'>('todos');

  const [collapsedFeed, setCollapsedFeed] = useState(false);
  const [collapsedTimeline, setCollapsedTimeline] = useState(false);
  const [collapsedVolcanoes, setCollapsedVolcanoes] = useState(false);

  const filteredQuakes = useMemo(() => {
    const qLower = quakeSearch.trim().toLowerCase();
    const list = earthquakes.filter((q) => {
      if (quakeFilter === 'cercanos' && q.distanceToMenqueKm > 160) return false;
      if (quakeFilter === 'significativos' && q.magnitude < 4.0) return false;
      if (qLower) {
        return (
          q.place.toLowerCase().includes(qLower) ||
          q.source.toLowerCase().includes(qLower)
        );
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (quakeSort === 'magnitud') return b.magnitude - a.magnitude;
      if (quakeSort === 'cercano') return a.distanceToMenqueKm - b.distanceToMenqueKm;
      return new Date(b.time).getTime() - new Date(a.time).getTime();
    });
  }, [earthquakes, quakeFilter, quakeSearch, quakeSort]);

  const activeQuake = useMemo(() => {
    if (filteredQuakes.length === 0) return null;
    return filteredQuakes.find((q) => q.id === selectedQuakeId) || filteredQuakes[0];
  }, [filteredQuakes, selectedQuakeId]);

  const activeQuakeWavePhysics = useMemo(() => {
    if (!activeQuake) return null;
    const hypocentralKm = Math.sqrt(
      activeQuake.distanceToMenqueKm * activeQuake.distanceToMenqueKm +
        activeQuake.depthKm * activeQuake.depthKm
    );
    const pWaveSec = Math.round(hypocentralKm / 6.0);
    const sWaveSec = Math.round(hypocentralKm / 3.5);
    const deltaWarningSec = Math.max(0, sWaveSec - pWaveSec);
    const depthLabel =
      activeQuake.depthKm < 35
        ? 'Superficial (<35 km)'
        : activeQuake.depthKm <= 70
          ? 'Intermedio (35–70 km)'
          : 'Profundo (>70 km)';
    return { pWaveSec, sWaveSec, deltaWarningSec, depthLabel };
  }, [activeQuake]);

  const activeVolcano = useMemo(
    () => volcanoes.find((v) => v.id === selectedVolcanoId) || volcanoes[0] || null,
    [volcanoes, selectedVolcanoId]
  );

  const filteredVolcanoes = useMemo(() => {
    if (eavFilter === 'todos') return volcanoes;
    return volcanoes.filter((v) => v.eavLevel === eavFilter);
  }, [volcanoes, eavFilter]);

  const countOver4 = useMemo(
    () => earthquakes.filter((q) => q.magnitude > 4.0).length,
    [earthquakes]
  );

  return (
    <section className="space-y-6" aria-label="Ventana de Sismología, Tsunami y Volcanes">
      {/* Header Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Activity className="h-5 w-5 text-amber-600 shrink-0" aria-hidden="true" />
                Sismología, Tsunami y Volcanes
              </h1>
              <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                Vigía &gt; {seismicThresholdMag}.0° · {seismicMaxDistanceKm === 0 ? 'Todo Chile' : `≤ ${seismicMaxDistanceKm} km`} (45 s)
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Monitoreo sísmico CSN / EMSC / USGS, cálculo dinámico de onda P/S hacia Menque, evaluación SHOA y complejos SERNAGEOMIN.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onChangeSyncInterval && (
              <div
                className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-950"
                role="group"
                aria-label="Frecuencia de actualización automática de sismos"
              >
                {([15, 30] as const).map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => onChangeSyncInterval(mins)}
                    aria-pressed={syncIntervalMinutes === mins}
                    className={`rounded-md px-2.5 py-1.5 font-mono text-xs font-bold transition-colors min-h-[34px] ${
                      syncIntervalMinutes === mins
                        ? 'bg-slate-900 text-white dark:bg-sky-600'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
            )}

            {onTestMajorQuakeAlert && (
              <button
                type="button"
                onClick={onTestMajorQuakeAlert}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 min-h-[38px]"
              >
                <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                Probar aviso &gt;{seismicThresholdMag}°
              </button>
            )}

            <button
              type="button"
              onClick={onRefreshEarthquakes}
              disabled={isRefreshingQuakes}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 min-h-[38px]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingQuakes ? 'animate-spin' : ''}`} aria-hidden="true" />
              {isRefreshingQuakes ? 'Actualizando...' : 'Actualizar Sismos'}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('mapa')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 min-h-[38px]"
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              Mapa Sísmico
            </button>
          </div>
        </div>

        {onChangeSeismicConfig && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Umbral alerta inmediata:
              </span>
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800" role="group" aria-label="Umbral mínimo de magnitud para aviso inmediato">
                {([3, 4, 5] as const).map((mag) => (
                  <button
                    key={mag}
                    type="button"
                    onClick={() => onChangeSeismicConfig(mag, seismicMaxDistanceKm)}
                    aria-pressed={seismicThresholdMag === mag}
                    className={`rounded-md px-2.5 py-1 font-mono text-xs font-bold transition-colors ${
                      seismicThresholdMag === mag
                        ? 'bg-amber-600 text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                    }`}
                  >
                    &gt; {mag}.0°
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Radio desde Menque:
              </span>
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800" role="group" aria-label="Radio máximo desde Menque para aviso inmediato">
                {(
                  [
                    [0, 'Todo Chile'],
                    [150, '≤ 150 km'],
                    [250, '≤ 250 km'],
                    [400, '≤ 400 km'],
                  ] as const
                ).map(([km, label]) => (
                  <button
                    key={km}
                    type="button"
                    onClick={() => onChangeSeismicConfig(seismicThresholdMag, km)}
                    aria-pressed={seismicMaxDistanceKm === km}
                    className={`rounded-md px-2.5 py-1 font-mono text-xs font-bold transition-colors ${
                      seismicMaxDistanceKm === km
                        ? 'bg-slate-900 text-white dark:bg-sky-600'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Primary Row: Recent Earthquakes + Selected Event Protocol / Volcano Quick View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <article className="lg:col-span-7 min-w-0 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Activity className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                  Actividad Sísmica Reciente ({filteredQuakes.length}/{earthquakes.length} · {countOver4} &gt; M4.0)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Subducción Nazca–Sudamericana · Referencia de distancia respecto a Menque
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800" role="group" aria-label="Filtrar sismos">
                  {(
                    [
                      ['todos', 'Todos'],
                      ['cercanos', '< 160 km'],
                      ['significativos', 'M4.0+'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setQuakeFilter(key)}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[32px] ${
                        quakeFilter === key
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setCollapsedFeed((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 min-h-[30px]"
                >
                  {collapsedFeed ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
                  {collapsedFeed ? 'Expandir' : 'Minimizar'}
                </button>
              </div>
            </div>

            {!collapsedFeed && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                  <input
                    type="search"
                    value={quakeSearch}
                    onChange={(e) => setQuakeSearch(e.target.value)}
                    placeholder="Buscar epicentro (Tomé, Cobquecura, Lebu, CSN)..."
                    aria-label="Buscar sismos por localidad o agencia"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-7 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-white min-h-[34px]"
                  />
                  {quakeSearch && (
                    <button
                      type="button"
                      onClick={() => setQuakeSearch('')}
                      aria-label="Limpiar búsqueda de sismos"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950 min-h-[34px]">
                  <ArrowUpDown className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <select
                    aria-label="Ordenar sismos"
                    value={quakeSort}
                    onChange={(e) => setQuakeSort(e.target.value as 'reciente' | 'magnitud' | 'cercano')}
                    className="bg-transparent text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none"
                  >
                    <option value="reciente">Más reciente</option>
                    <option value="magnitud">Mayor magnitud</option>
                    <option value="cercano">Más cercano a Menque</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {!collapsedFeed && (
            filteredQuakes.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                <p>Sin sismos registrados para el filtro seleccionado.</p>
                {(quakeFilter !== 'todos' || quakeSearch) && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuakeFilter('todos');
                      setQuakeSearch('');
                    }}
                    className="rounded-md border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
                  >
                    Ver todos los sismos
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[300px] overflow-y-auto pr-1">
                  {filteredQuakes.slice(0, 12).map((eq) => {
                    const isSelected = activeQuake?.id === eq.id;
                    const magColor =
                      eq.magnitude >= 5.5
                        ? 'text-red-700 dark:text-red-400'
                        : eq.magnitude > 4.0
                          ? 'text-orange-700 dark:text-orange-400'
                          : 'text-slate-900 dark:text-white';
                    return (
                      <button
                        key={eq.id}
                        type="button"
                        onClick={() => setSelectedQuakeId(eq.id)}
                        className={`w-full text-left py-2.5 px-2.5 rounded-lg transition-colors flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'bg-sky-50/90 ring-1 ring-sky-300 dark:bg-sky-950/45 dark:ring-sky-700'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className={`font-mono text-base font-extrabold tabular-nums w-12 shrink-0 ${magColor}`}>
                            M{eq.magnitude.toFixed(1)}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {eq.place}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                              {eq.distanceToMenqueKm} km de Menque · Prof. {eq.depthKm} km · {eq.source}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                          {formatRelativeTimeEs(eq.time)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {activeQuake && activeQuakeWavePhysics && (
                  <div className="gird-panel-enter rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-2.5 dark:border-slate-800 dark:bg-slate-950">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">
                        Inspector Epicentro · M{activeQuake.magnitude.toFixed(1)} ({activeQuakeWavePhysics.depthLabel})
                      </span>
                      <span className={`font-bold ${TSUNAMI_EVAL_LABEL[activeQuake.tsunamiEvaluation].colorClass}`}>
                        {TSUNAMI_EVAL_LABEL[activeQuake.tsunamiEvaluation].label}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-md border border-slate-200/80 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900 font-mono tabular-nums">
                      <div>
                        <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">Onda P (6 km/s)</div>
                        <div className="font-bold text-sky-700 dark:text-sky-400">{activeQuakeWavePhysics.pWaveSec} s</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">Onda S (3.5 km/s)</div>
                        <div className="font-bold text-orange-700 dark:text-orange-400">{activeQuakeWavePhysics.sWaveSec} s</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">Margen P→S</div>
                        <div className="font-bold text-slate-900 dark:text-white">{activeQuakeWavePhysics.deltaWarningSec} s</div>
                      </div>
                    </div>

                    <p className="text-slate-600 dark:text-slate-300">
                      Epicentro {activeQuake.lat.toFixed(2)}°, {activeQuake.lon.toFixed(2)}° a{' '}
                      <strong className="font-mono tabular-nums">{activeQuake.distanceToMenqueKm} km</strong> de Menque.{' '}
                      {activeQuake.magnitude >= 6.5
                        ? 'Protocolo costa Biobío: autoevacuación inmediata a Zona Segura sobre 30 msnm.'
                        : 'Sismo menor a umbral de tsunami costero; mantenga mochila 72h operativa.'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectLocation([activeQuake.lat, activeQuake.lon]);
                          onNavigate('mapa');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 min-h-[34px]"
                      >
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                        Ver Epicentro en Mapa
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('guias')}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 min-h-[34px]"
                      >
                        Protocolo Sismo / 27F
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          )}
        </article>

        {/* Right Column: Tsunami Protocol + Volcano Selector */}
        <div className="lg:col-span-5 min-w-0 flex flex-col gap-6">
          <article className="rounded-xl border border-sky-200 bg-sky-50/70 p-5 dark:border-sky-900/60 dark:bg-sky-950/30 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-sky-950 dark:text-sky-100">
              <Waves className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
              Regla Costera Tomé–Menque (SHOA / SNAM)
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              Si un sismo le impide mantenerse en pie en zona costera bajo cota 30 m (Menque Bajo, Dichato, Coliumo o Tomé Centro), inicie autoevacuación inmediata hacia las Zonas Seguras en altura sin esperar alerta oficial.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('mapa')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800 min-h-[36px]"
              >
                Ver Rutas de Evacuación ZAIT
              </button>
              <a
                href="https://www.sismologia.cl/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-sky-900 hover:bg-sky-50 dark:border-sky-800 dark:bg-slate-900 dark:text-sky-200 min-h-[36px]"
              >
                CSN Chile ↗
              </a>
            </div>
          </article>

          <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3.5 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Mountain className="h-4 w-4 text-slate-600 dark:text-slate-300 shrink-0" aria-hidden="true" />
                Resumen Volcánico (SERNAGEOMIN)
              </h2>
              <ShieldAlert className="h-4 w-4 text-orange-500 shrink-0" aria-hidden="true" />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {volcanoes.map((v) => {
                const isSel = activeVolcano?.id === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedVolcanoId(v.id)}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] font-mono tabular-nums ${
                      isSel
                        ? 'bg-slate-900 text-white dark:bg-sky-600'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                    }`}
                  >
                    {v.name.replace('Complejo Volcánico ', '').replace('Volcán ', '')} · EAV {v.eavLevel}
                  </button>
                );
              })}
            </div>

            {activeVolcano && (
              <div
                className={`text-xs text-slate-600 dark:text-slate-300 space-y-1.5 pt-2.5 ${
                  activeVolcano.eavLevel >= 4
                    ? 'gird-alert-rojo-pulse rounded-lg border-2 border-red-500 bg-red-50/90 p-3 dark:border-red-600 dark:bg-red-950/55'
                    : 'border-t border-slate-100 dark:border-slate-800'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {activeVolcano.name} ({activeVolcano.region})
                  </span>
                  <span className="font-mono font-bold text-orange-700 dark:text-orange-400">
                    {activeVolcano.eavLabel}
                  </span>
                </div>
                <p>{activeVolcano.sernageominNote}</p>
                <p className="text-slate-500 dark:text-slate-400">
                  SENAPRED: {activeVolcano.senapredAlertLabel} · Dispersión Biobío: {activeVolcano.ashRiskBiobio}
                </p>
              </div>
            )}
          </article>
        </div>
      </div>

      {/* Collapsible Biobío Seismic Visual Timeline */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Línea Temporal Sísmica del Biobío
          </span>
          <button
            type="button"
            onClick={() => setCollapsedTimeline((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            {collapsedTimeline ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            {collapsedTimeline ? 'Mostrar línea temporal' : 'Ocultar línea temporal'}
          </button>
        </div>

        {!collapsedTimeline && (
          <BiobioSeismicTimeline
            earthquakes={earthquakes}
            lastUpdated={earthquakeLastUpdated}
            isRefreshing={isRefreshingQuakes}
            onRefresh={onRefreshEarthquakes}
            syncIntervalMinutes={syncIntervalMinutes}
            onChangeSyncInterval={onChangeSyncInterval}
            onInspectOnMap={(coords) => {
              if (coords) onSelectLocation(coords);
              onNavigate('mapa');
            }}
            onOpenGuides={() => onNavigate('guias')}
            onTestMajorQuakeAlert={onTestMajorQuakeAlert}
          />
        )}
      </div>

      {/* Full Southern Volcanic Complexes Grid with Interactive EAV Level Filter */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Mountain className="h-4 w-4 text-slate-600 dark:text-slate-300 shrink-0" aria-hidden="true" />
              Complejos Volcánicos Sur · Nivel Técnico SERNAGEOMIN (EAV 0–5)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Toque cualquier nivel EAV 0–5 para filtrar los complejos volcánicos activos.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {eavFilter !== 'todos' && (
              <button
                type="button"
                onClick={() => setEavFilter('todos')}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                Ver todos ({volcanoes.length})
              </button>
            )}
            <a
              href="https://rnvv.sernageomin.cl/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400 whitespace-nowrap"
            >
              Portal RNVV SERNAGEOMIN ↗
            </a>
            <button
              type="button"
              onClick={() => setCollapsedVolcanoes((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
            >
              {collapsedVolcanoes ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-[11px]">
          {(
            [
              { lvl: 0 as EavTechnicalLevel, name: 'Estado Base', cls: 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-200' },
              { lvl: 1 as EavTechnicalLevel, name: 'Inestabilidad Menor', cls: 'border-amber-200 bg-amber-50/70 text-amber-950 dark:border-amber-900 dark:bg-amber-950/35 dark:text-amber-200' },
              { lvl: 2 as EavTechnicalLevel, name: 'Inestabilidad Mayor', cls: 'border-amber-400 bg-amber-100/70 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100' },
              { lvl: 3 as EavTechnicalLevel, name: 'Erupción Menor', cls: 'border-orange-300 bg-orange-50/80 text-orange-950 dark:border-orange-800 dark:bg-orange-950/45 dark:text-orange-200' },
              { lvl: 4 as EavTechnicalLevel, name: 'Erupción Moderada', cls: 'border-red-300 bg-red-50/80 text-red-950 dark:border-red-800 dark:bg-red-950/45 dark:text-red-200' },
              { lvl: 5 as EavTechnicalLevel, name: 'Erupción Mayor', cls: 'border-red-500 bg-red-100/80 text-red-950 dark:border-red-700 dark:bg-red-950/70 dark:text-red-100' },
            ]
          ).map((item) => {
            const countAtLevel = volcanoes.filter((v) => v.eavLevel === item.lvl).length;
            const isSelectedLevel = eavFilter === item.lvl;
            return (
              <button
                key={item.lvl}
                type="button"
                onClick={() => setEavFilter((prev) => (prev === item.lvl ? 'todos' : item.lvl))}
                aria-pressed={isSelectedLevel}
                className={`text-left rounded-lg border px-2.5 py-2 transition-all ${item.cls} ${
                  isSelectedLevel ? 'ring-2 ring-slate-900 dark:ring-white shadow-xs' : 'hover:opacity-90'
                }`}
              >
                <div className="flex items-center justify-between gap-1 font-mono font-bold tabular-nums">
                  <span>EAV {item.lvl}</span>
                  <span>{countAtLevel}</span>
                </div>
                <div className="truncate text-[10px] font-medium opacity-90">{item.name}</div>
              </button>
            );
          })}
        </div>

        {!collapsedVolcanoes && (
          filteredVolcanoes.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              No hay volcanes monitoreados en nivel técnico EAV {eavFilter}.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 pt-1">
              {filteredVolcanoes.map((v) => {
                const eavColorClass =
                  v.eavLevel >= 4
                    ? 'text-red-700 dark:text-red-400'
                    : v.eavLevel === 3
                      ? 'text-orange-700 dark:text-orange-400'
                      : v.eavLevel >= 1
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400';

                return (
                  <div
                    key={v.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                        {v.name}
                      </span>
                      <span className={`font-mono text-xs font-extrabold whitespace-nowrap tabular-nums ${eavColorClass}`}>
                        EAV {v.eavLevel}
                      </span>
                    </div>
                    <div className={`text-xs font-bold ${eavColorClass}`}>{v.eavLabel}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {v.region} · {v.distanceToTomeKm} km de Tomé · {v.elevationM} msnm
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{v.sernageominNote}</p>
                    <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      SENAPRED: {v.senapredAlertLabel}
                    </div>
                    <p className="text-xs text-sky-700 dark:text-sky-400">{v.ashRiskBiobio}</p>
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>
    </section>
  );
};
