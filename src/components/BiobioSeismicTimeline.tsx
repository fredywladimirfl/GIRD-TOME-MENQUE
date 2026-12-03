import React, { useMemo, useState } from 'react';
import {
  Activity,
  BellRing,
  Compass,
  Layers,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Waves,
} from 'lucide-react';
import type { EarthquakeEvent } from '../types/gird';

interface BiobioSeismicTimelineProps {
  earthquakes: EarthquakeEvent[];
  lastUpdated?: string | null;
  isRefreshing?: boolean;
  onRefresh?: () => void;
  syncIntervalMinutes?: 15 | 30;
  onChangeSyncInterval?: (minutes: 15 | 30) => void;
  onInspectOnMap?: (coords?: [number, number]) => void;
  onOpenGuides?: () => void;
  onTestMajorQuakeAlert?: () => void;
}

const MENQUE_LAT = -36.5085;
const MENQUE_LON = -72.9275;

const HISTORICAL_27F_REF: EarthquakeEvent = {
  id: 'hist-27f-2010',
  magnitude: 8.8,
  depthKm: 30.1,
  place: 'Frente a costa de Cobquecura / Biobío (Terremoto 27F 2010)',
  lat: -36.122,
  lon: -72.898,
  time: '2010-02-27T06:34:14.000Z',
  distanceToMenqueKm: 43,
  tsunamiEvaluation: 'alerta_tsunami',
  source: 'Histórico 27F',
};

function computeBearingFromMenque(targetLat: number, targetLon: number): { deg: number; cardinal: string } {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const lat1 = toRad(MENQUE_LAT);
  const lat2 = toRad(targetLat);
  const dLon = toRad(targetLon - MENQUE_LON);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const deg = Math.round((toDeg(Math.atan2(y, x)) + 360) % 360);
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const cardinal = dirs[Math.round(deg / 45) % 8];
  return { deg, cardinal };
}

function isBiobioRegionEvent(eq: EarthquakeEvent): boolean {
  const inBox = eq.lat >= -38.6 && eq.lat <= -35.7 && eq.lon >= -74.6 && eq.lon <= -70.9;
  const textMatch =
    /biob[ií]o|concepci[oó]n|tom[eé]|cobquecura|chill[aá]n|arauco|lebu|tir[uú]a|talcahuano|coronel|lota|curanilahue|los [aá]ngeles|ñuble|cañete|dichato|menque/i.test(
      eq.place
    );
  return inBox || eq.distanceToMenqueKm <= 220 || textMatch;
}

function formatDateTimeEs(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('es-CL', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatRelativeEs(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '';
  const diffMin = Math.round((Date.now() - ts) / 60000);
  if (diffMin < 1) return 'Hace instantes';
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHrs = Math.round(diffMin / 60);
  if (diffHrs < 24) return `Hace ${diffHrs} h`;
  const diffDays = Math.round(diffHrs / 24);
  if (diffDays <= 60) return `Hace ${diffDays} d`;
  return new Date(iso).getFullYear().toString();
}

function magnitudeMeta(mag: number): {
  nodeBg: string;
  textColor: string;
  barFill: string;
  label: string;
} {
  if (mag >= 6.0) {
    return {
      nodeBg: 'bg-red-600 ring-red-200 dark:ring-red-900/60',
      textColor: 'text-red-700 dark:text-red-400',
      barFill: '#dc2626',
      label: 'Mayor / Severo',
    };
  }
  if (mag >= 4.5) {
    return {
      nodeBg: 'bg-orange-500 ring-orange-200 dark:ring-orange-900/60',
      textColor: 'text-orange-700 dark:text-orange-400',
      barFill: '#ea580c',
      label: 'Moderado / Perceptible',
    };
  }
  if (mag >= 3.5) {
    return {
      nodeBg: 'bg-amber-500 ring-amber-200 dark:ring-amber-900/60',
      textColor: 'text-amber-700 dark:text-amber-300',
      barFill: '#d97706',
      label: 'Menor / Local',
    };
  }
  return {
    nodeBg: 'bg-emerald-600 ring-emerald-200 dark:ring-emerald-900/60',
    textColor: 'text-emerald-700 dark:text-emerald-400',
    barFill: '#059669',
    label: 'Microsismo',
  };
}

function depthCategory(depthKm: number): string {
  if (depthKm < 35) return 'Superficial (< 35 km · mayor aceleración local)';
  if (depthKm < 70) return 'Intermedio (35–70 km · zona de subducción costera)';
  return 'Profundo (> 70 km · atenuación en superficie)';
}

export const BiobioSeismicTimeline: React.FC<BiobioSeismicTimelineProps> = ({
  earthquakes,
  lastUpdated,
  isRefreshing = false,
  onRefresh,
  syncIntervalMinutes = 15,
  onChangeSyncInterval,
  onInspectOnMap,
  onOpenGuides,
  onTestMajorQuakeAlert,
}) => {
  const [scope, setScope] = useState<'biobio' | 'cercano' | 'chile'>('biobio');
  const [include27F, setInclude27F] = useState<boolean>(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const liveSorted = useMemo(
    () =>
      [...earthquakes].sort(
        (a, b) => new Date(b.time).getTime() - new Date(a.time).getTime()
      ),
    [earthquakes]
  );

  const biobioEvents = useMemo(
    () => liveSorted.filter(isBiobioRegionEvent),
    [liveSorted]
  );

  const closeEvents = useMemo(
    () => liveSorted.filter((eq) => eq.distanceToMenqueKm <= 120),
    [liveSorted]
  );

  const displayedEvents = useMemo(() => {
    const base =
      scope === 'biobio'
        ? biobioEvents
        : scope === 'cercano'
          ? closeEvents
          : liveSorted;

    const list = base.slice(0, 12);
    if (include27F) {
      return [...list, HISTORICAL_27F_REF];
    }
    return list;
  }, [scope, biobioEvents, closeEvents, liveSorted, include27F]);

  const activeEvent = useMemo(() => {
    if (displayedEvents.length === 0) return null;
    return displayedEvents.find((e) => e.id === selectedId) || displayedEvents[0];
  }, [displayedEvents, selectedId]);

  const stats = useMemo(() => {
    const liveOnly = displayedEvents.filter((e) => e.source !== 'Histórico 27F');
    if (liveOnly.length === 0) {
      return {
        count: 0,
        closestKm: null as number | null,
        maxMag: null as number | null,
        avgDistKm: null as number | null,
      };
    }
    const closestKm = Math.min(...liveOnly.map((e) => e.distanceToMenqueKm));
    const maxMag = Math.max(...liveOnly.map((e) => e.magnitude));
    const avgDistKm = Math.round(
      liveOnly.reduce((sum, e) => sum + e.distanceToMenqueKm, 0) / liveOnly.length
    );
    return { count: liveOnly.length, closestKm, maxMag, avgDistKm };
  }, [displayedEvents]);

  const activeBearing = useMemo(() => {
    if (!activeEvent) return null;
    return computeBearingFromMenque(activeEvent.lat, activeEvent.lon);
  }, [activeEvent]);

  // Events for horizontal visual bar chart (oldest -> newest from left to right, excluding 27F outlier year)
  const chartEvents = useMemo(
    () =>
      [...displayedEvents]
        .filter((e) => e.source !== 'Histórico 27F')
        .slice(0, 10)
        .reverse(),
    [displayedEvents]
  );

  return (
    <section
      className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900"
      aria-label="Línea de tiempo sísmica de la Región del Biobío y distancia a Menque"
    >
      {/* Header & Interactive Scope Filters */}
      <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Activity className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
            Línea de Tiempo Sísmica · Región del Biobío (Distancia a Menque)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Histórico reciente CSN / EMSC / USGS con cálculo geodésico desde Menque (-36.5085°, -72.9275°)
            <span className="font-mono tabular-nums"> · Auto cada {syncIntervalMinutes} min · Vigía inmediata &gt; 4.0°</span>
            {lastUpdated ? (
              <span className="font-mono tabular-nums">
                {' '}
                · Sincronizado {new Date(lastUpdated).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}
              </span>
            ) : null}
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
            role="group"
            aria-label="Filtrar alcance geográfico de la línea de tiempo"
          >
            <button
              type="button"
              onClick={() => setScope('biobio')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                scope === 'biobio'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              Biobío ({biobioEvents.length})
            </button>
            <button
              type="button"
              onClick={() => setScope('cercano')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                scope === 'cercano'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              &le; 120 km ({closeEvents.length})
            </button>
            <button
              type="button"
              onClick={() => setScope('chile')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                scope === 'chile'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              Todo Chile ({liveSorted.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => setInclude27F((v) => !v)}
            aria-pressed={include27F}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
              include27F
                ? 'border-sky-600 bg-sky-50 text-sky-900 dark:border-sky-500 dark:bg-sky-950/60 dark:text-sky-200'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {include27F ? 'Ocultar hito 27F' : 'Comparar con 27F (2010)'}
          </button>

          {onChangeSyncInterval && (
            <div
              className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-900"
              role="group"
              aria-label="Frecuencia de actualización automática de sismos y alertas"
            >
              {([15, 30] as const).map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => onChangeSyncInterval(mins)}
                  aria-pressed={syncIntervalMinutes === mins}
                  className={`rounded-md px-2 py-1 font-mono text-[11px] font-bold transition-colors whitespace-nowrap min-h-[32px] ${
                    syncIntervalMinutes === mins
                      ? 'bg-slate-900 text-white dark:bg-sky-600'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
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
              title="Probar aviso inmediato para sismo mayor a 4.0 grados"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-900/60 whitespace-nowrap shrink-0 min-h-[36px]"
            >
              <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
              Probar aviso &gt;4°
            </button>
          )}

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 min-h-[36px]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              {isRefreshing ? 'Actualizando...' : 'Actualizar Sismos'}
            </button>
          )}
        </div>
      </div>

      {/* KPI Metric Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 border-b border-slate-200 bg-slate-50/70 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/50 text-xs">
        <div className="px-5 py-3">
          <div className="text-slate-500 dark:text-slate-400">Eventos recientes</div>
          <div className="mt-0.5 font-mono text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
            {stats.count}
          </div>
        </div>
        <div className="px-5 py-3">
          <div className="text-slate-500 dark:text-slate-400">Más cercano a Menque</div>
          <div className="mt-0.5 font-mono text-base font-extrabold text-sky-700 dark:text-sky-400 tabular-nums">
            {stats.closestKm !== null ? `${stats.closestKm} km` : '—'}
          </div>
        </div>
        <div className="px-5 py-3">
          <div className="text-slate-500 dark:text-slate-400">Magnitud máxima</div>
          <div className="mt-0.5 font-mono text-base font-extrabold text-amber-700 dark:text-amber-400 tabular-nums">
            {stats.maxMag !== null ? `M${stats.maxMag.toFixed(1)}` : '—'}
          </div>
        </div>
        <div className="px-5 py-3">
          <div className="text-slate-500 dark:text-slate-400">Distancia promedio</div>
          <div className="mt-0.5 font-mono text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
            {stats.avgDistKm !== null ? `${stats.avgDistKm} km` : '—'}
          </div>
        </div>
      </div>

      {/* Empty State */}
      {displayedEvents.length === 0 ? (
        <div className="p-8 text-center space-y-3">
          <Activity className="h-8 w-8 mx-auto text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <div className="text-sm font-bold text-slate-900 dark:text-white">
            Sin sismos M2.5+ recientes dentro de este radio en los últimos 14 días
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            El feed CSN/USGS permanece activo en tiempo real. Puede ampliar la vista a todo Chile o activar el hito histórico 27F (2010) como referencia costera.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {scope !== 'chile' && (
              <button
                type="button"
                onClick={() => setScope('chile')}
                className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 min-h-[38px]"
              >
                Ver todo Chile ({liveSorted.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setInclude27F(true)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 min-h-[38px]"
            >
              Mostrar hito 27F (2010)
            </button>
          </div>
        </div>
      ) : (
        <div className="p-5 space-y-6">
          {/* Chronological Magnitude & Epicentral Distance Visual Pulse Bar */}
          {chartEvents.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Secuencia Cronológica Reciente (Antiguo → Más Reciente)
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  Toque una barra para inspeccionar su distancia a Menque
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2 items-end pt-2">
                {chartEvents.map((eq) => {
                  const isSel = activeEvent?.id === eq.id;
                  const meta = magnitudeMeta(eq.magnitude);
                  const heightPct = Math.max(22, Math.min(100, Math.round((eq.magnitude / 7.5) * 100)));
                  return (
                    <button
                      key={`bar-${eq.id}`}
                      type="button"
                      onClick={() => setSelectedId(eq.id)}
                      className={`group flex flex-col items-center gap-1 rounded-lg p-1.5 transition-all border ${
                        isSel
                          ? 'border-sky-500 bg-white shadow-xs dark:bg-slate-900'
                          : 'border-transparent hover:bg-white/70 dark:hover:bg-slate-900/60'
                      }`}
                      title={`${eq.place} · M${eq.magnitude} · ${eq.distanceToMenqueKm} km de Menque`}
                    >
                      <span className={`font-mono text-[11px] font-extrabold tabular-nums ${meta.textColor}`}>
                        M{eq.magnitude.toFixed(1)}
                      </span>
                      <div className="w-full h-14 flex items-end justify-center px-2">
                        <div
                          className="w-full max-w-[26px] rounded-t-md transition-all"
                          style={{
                            height: `${heightPct}%`,
                            backgroundColor: meta.barFill,
                            opacity: isSel ? 1 : 0.72,
                          }}
                        />
                      </div>
                      <span className="font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                        {eq.distanceToMenqueKm} km
                      </span>
                      <span className="font-mono text-[9px] text-slate-400 tabular-nums truncate max-w-full">
                        {new Date(eq.time).toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit' })}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2-Column Split: Vertical Visual Timeline (7 cols) + Active Epicentral Detail Panel (5 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Vertical Timeline Rail */}
            <div className="lg:col-span-7 relative pl-7 space-y-3">
              {/* Vertical chronological line */}
              <div
                className="absolute left-[11px] top-3 bottom-3 w-px bg-slate-200 dark:bg-slate-800"
                aria-hidden="true"
              />

              {displayedEvents.map((eq) => {
                const isSel = activeEvent?.id === eq.id;
                const meta = magnitudeMeta(eq.magnitude);
                const distancePct = Math.min(100, Math.round((eq.distanceToMenqueKm / 260) * 100));
                const bearing = computeBearingFromMenque(eq.lat, eq.lon);

                return (
                  <div key={eq.id} className="relative">
                    {/* Timeline Node Dot */}
                    <span
                      className={`absolute -left-7 top-4 h-5 w-5 rounded-full ring-4 flex items-center justify-center ${meta.nodeBg}`}
                      aria-hidden="true"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-white" />
                    </span>

                    <button
                      type="button"
                      onClick={() => setSelectedId(eq.id)}
                      className={`w-full text-left rounded-xl border p-3.5 transition-all space-y-2 ${
                        isSel
                          ? 'border-sky-500 bg-sky-50/50 shadow-xs dark:border-sky-500 dark:bg-sky-950/30'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <span className={`font-mono text-sm font-extrabold tabular-nums ${meta.textColor}`}>
                            M{eq.magnitude.toFixed(1)}
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                          <span className="font-semibold text-slate-700 dark:text-slate-300">{meta.label}</span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{eq.source}</span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatRelativeEs(eq.time)} · {formatDateTimeEs(eq.time)}
                        </span>
                      </div>

                      <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                        {eq.place}
                      </div>

                      {/* Epicentral Distance to Menque Visual Meter */}
                      <div className="pt-1 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-slate-600 dark:text-slate-300">
                            Distancia a Menque:{' '}
                            <strong className="font-mono text-sky-700 dark:text-sky-400 tabular-nums">
                              {eq.distanceToMenqueKm} km ({bearing.cardinal})
                            </strong>
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            Prof. {eq.depthKm} km
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.max(8, distancePct)}%`,
                              backgroundColor: eq.distanceToMenqueKm <= 90 ? '#dc2626' : '#0284c7',
                            }}
                          />
                        </div>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Active Event Epicentral Analysis Card */}
            {activeEvent && activeBearing && (
              <aside className="lg:col-span-5 lg:sticky lg:top-20 rounded-xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-sky-700 dark:text-sky-400">
                      Análisis Epicentral respecto a Menque
                    </div>
                    <h3 className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
                      {activeEvent.place}
                    </h3>
                  </div>
                  <span
                    className={`font-mono text-xl font-extrabold tabular-nums shrink-0 ${
                      magnitudeMeta(activeEvent.magnitude).textColor
                    }`}
                  >
                    M{activeEvent.magnitude.toFixed(1)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 border-y border-slate-200 py-3 dark:border-slate-800 text-xs">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Compass className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                      Distancia / Rumbo desde Menque
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                      {activeEvent.distanceToMenqueKm} km · {activeBearing.cardinal} ({activeBearing.deg}°)
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Layers className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                      Profundidad Focal
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                      {activeEvent.depthKm} km
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Coordenadas Epicentro</div>
                    <div className="mt-0.5 font-mono text-xs font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                      {activeEvent.lat.toFixed(3)}°, {activeEvent.lon.toFixed(3)}°
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Fecha y Hora Local</div>
                    <div className="mt-0.5 font-mono text-xs font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                      {formatDateTimeEs(activeEvent.time)}
                    </div>
                  </div>
                </div>

                <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                  <div>
                    <strong className="text-slate-900 dark:text-white">Régimen sísmico:</strong>{' '}
                    {depthCategory(activeEvent.depthKm)}
                  </div>
                  <div className="flex items-start gap-2">
                    <Waves className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      <strong className="text-slate-900 dark:text-white">Evaluación SHOA / SNAM:</strong>{' '}
                      {activeEvent.tsunamiEvaluation === 'alerta_tsunami'
                        ? 'Alerta de Tsunami. En Menque Bajo, Dichato y Tomé, autoevacuación inmediata a Zona Segura (> 30 msnm).'
                        : activeEvent.tsunamiEvaluation === 'evaluacion_shoa'
                          ? 'Sismo sobre M6.5 costero en evaluación por SHOA. Aléjese preventivamente de borde costero.'
                          : 'Sin amenaza de tsunami generada por este evento.'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {onInspectOnMap && (
                    <button
                      type="button"
                      onClick={() => onInspectOnMap([activeEvent.lat, activeEvent.lon])}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 min-h-[40px]"
                    >
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      Ver Epicentro en Mapa
                    </button>
                  )}
                  {onOpenGuides && (
                    <button
                      type="button"
                      onClick={onOpenGuides}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 min-h-[40px]"
                    >
                      <ShieldAlert className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                      Guía Sismo y 27F
                    </button>
                  )}
                </div>
              </aside>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
