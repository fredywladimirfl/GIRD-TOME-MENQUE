import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Droplets,
  Flame,
  RefreshCw,
  Table2,
  Thermometer,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { WeatherTelemetry } from '../types/gird';

interface IgnitionProbability24hChartProps {
  menqueWeather: WeatherTelemetry | null;
  tomeWeather: WeatherTelemetry | null;
  activeWeatherLocation: 'menque' | 'tome';
  onFocusSector: (loc: 'menque' | 'tome') => void;
  onOpenWeatherDetail: () => void;
  onRefreshWeather: () => void;
  isRefreshing: boolean;
}

interface HourlyPointInput {
  time: string;
  temp: number;
  humidity: number;
  windSpeed: number;
  precipProb: number;
}

interface ComparativeHourDatum {
  key: string;
  hourLabel: string;
  dateLabel: string;
  menqueProb: number;
  tomeProb: number;
  menqueTemp: number;
  tomeTemp: number;
  menqueHumidity: number;
  tomeHumidity: number;
  menqueWind: number;
  tomeWind: number;
  probDelta: number;
  overlayTemp: number;
  overlayHumidity: number;
}

/**
 * Calcula la probabilidad de ignición (%) en combustible fino muerto (pino/eucalipto IUF)
 * a partir de temperatura (°C) y humedad relativa (%) del API meteorológico,
 * con atenuación por probabilidad de precipitación y ventilación base.
 */
export function computeIgnitionProbability(
  tempC: number,
  humidityPct: number,
  windKmh = 15,
  precipProbPct = 0
): number {
  const t = Number.isFinite(tempC) ? tempC : 16;
  const rh = Math.max(5, Math.min(100, Number.isFinite(humidityPct) ? humidityPct : 60));
  const w = Math.max(0, Number.isFinite(windKmh) ? windKmh : 15);
  const rainP = Math.max(0, Math.min(100, Number.isFinite(precipProbPct) ? precipProbPct : 0));

  // Impulso térmico + déficit de humedad respecto a saturación (calibrado para regla IUF 30-30)
  const thermalDrive = Math.max(0, (t - 7) * 2.25);
  const drynessDrive = Math.max(0, (86 - rh) * 0.92);
  const windVentilation = Math.max(0, (w - 14) * 0.25);
  const rainDampening = rainP >= 45 ? (rainP - 40) * 0.55 : 0;

  // Bonificación no lineal cuando T >= 28°C y HR <= 35% simultáneamente
  const crossSynergy = t >= 26 && rh <= 38 ? ((t - 25) * (40 - rh)) / 12 : 0;

  const score = thermalDrive * 0.46 + drynessDrive * 0.74 + windVentilation + crossSynergy - rainDampening;
  return Math.max(2, Math.min(99, Math.round(score)));
}

function classifyIgnitionTier(prob: number): {
  label: string;
  colorClass: string;
} {
  if (prob >= 75) {
    return { label: 'Extremo', colorClass: 'text-red-700 dark:text-red-400' };
  }
  if (prob >= 55) {
    return { label: 'Alto IUF', colorClass: 'text-orange-700 dark:text-orange-400' };
  }
  if (prob >= 32) {
    return { label: 'Moderado', colorClass: 'text-amber-700 dark:text-amber-300' };
  }
  return { label: 'Bajo', colorClass: 'text-emerald-700 dark:text-emerald-400' };
}

function formatHourShort(rawTime: string): { hourLabel: string; dateLabel: string } {
  if (rawTime.includes('T') && rawTime.length >= 13) {
    return {
      hourLabel: `${rawTime.slice(11, 13)}:00`,
      dateLabel: rawTime.slice(5, 10).split('-').reverse().join('/'),
    };
  }
  const dt = new Date(rawTime);
  if (Number.isNaN(dt.getTime())) {
    return { hourLabel: rawTime.slice(-5), dateLabel: '' };
  }
  const hh = dt.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
  const dd = dt.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit' });
  return { hourLabel: hh, dateLabel: dd };
}

function resolvePast24Series(w: WeatherTelemetry | null): {
  points: HourlyPointInput[];
  usedForecastFallback: boolean;
} {
  if (!w) return { points: [], usedForecastFallback: false };
  if (Array.isArray(w.hourlyPast24h) && w.hourlyPast24h.length > 0) {
    return { points: w.hourlyPast24h.slice(-24), usedForecastFallback: false };
  }
  if (Array.isArray(w.hourly) && w.hourly.length > 0) {
    return {
      points: w.hourly.slice(0, 24).map((h) => ({
        time: h.time,
        temp: h.temp,
        humidity: h.humidity,
        windSpeed: h.windSpeed,
        precipProb: h.precipProb,
      })),
      usedForecastFallback: true,
    };
  }
  return { points: [], usedForecastFallback: false };
}

export const IgnitionProbability24hChart: React.FC<IgnitionProbability24hChartProps> = ({
  menqueWeather,
  tomeWeather,
  activeWeatherLocation,
  onFocusSector,
  onOpenWeatherDetail,
  onRefreshWeather,
  isRefreshing,
}) => {
  const [viewMode, setViewMode] = useState<'chart' | 'table'>('chart');
  const [showTempOverlay, setShowTempOverlay] = useState(true);
  const [showHumidityOverlay, setShowHumidityOverlay] = useState(true);
  const [overlayStation, setOverlayStation] = useState<'menque' | 'tome'>(activeWeatherLocation);
  const [selectedHourKey, setSelectedHourKey] = useState<string | null>(null);
  const [hoveredBarStation, setHoveredBarStation] = useState<'menque' | 'tome' | null>(null);

  const isLoading = !menqueWeather || !tomeWeather;

  const { rows, usedFallback } = useMemo(() => {
    const menqueSeries = resolvePast24Series(menqueWeather);
    const tomeSeries = resolvePast24Series(tomeWeather);
    const length = Math.min(menqueSeries.points.length, tomeSeries.points.length);

    if (length === 0) {
      return { rows: [] as ComparativeHourDatum[], usedFallback: false };
    }

    const combined: ComparativeHourDatum[] = [];
    for (let i = 0; i < length; i += 1) {
      const m = menqueSeries.points[i];
      const t = tomeSeries.points[i];
      const { hourLabel, dateLabel } = formatHourShort(m.time || t.time);
      const menqueProb = computeIgnitionProbability(m.temp, m.humidity, m.windSpeed, m.precipProb);
      const tomeProb = computeIgnitionProbability(t.temp, t.humidity, t.windSpeed, t.precipProb);

      combined.push({
        key: m.time || `${i}`,
        hourLabel,
        dateLabel,
        menqueProb,
        tomeProb,
        menqueTemp: Number(m.temp.toFixed(1)),
        tomeTemp: Number(t.temp.toFixed(1)),
        menqueHumidity: Math.round(m.humidity),
        tomeHumidity: Math.round(t.humidity),
        menqueWind: Math.round(m.windSpeed),
        tomeWind: Math.round(t.windSpeed),
        probDelta: menqueProb - tomeProb,
        overlayTemp:
          overlayStation === 'menque' ? Number(m.temp.toFixed(1)) : Number(t.temp.toFixed(1)),
        overlayHumidity:
          overlayStation === 'menque' ? Math.round(m.humidity) : Math.round(t.humidity),
      });
    }

    return {
      rows: combined,
      usedFallback: menqueSeries.usedForecastFallback || tomeSeries.usedForecastFallback,
    };
  }, [menqueWeather, tomeWeather, overlayStation]);

  const stats = useMemo(() => {
    if (rows.length === 0) return null;
    const latest = rows[rows.length - 1];
    const menquePeak = rows.reduce((best, cur) => (cur.menqueProb > best.menqueProb ? cur : best), rows[0]);
    const tomePeak = rows.reduce((best, cur) => (cur.tomeProb > best.tomeProb ? cur : best), rows[0]);

    const menqueAvg = Math.round(rows.reduce((sum, r) => sum + r.menqueProb, 0) / rows.length);
    const tomeAvg = Math.round(rows.reduce((sum, r) => sum + r.tomeProb, 0) / rows.length);

    const menqueHighHours = rows.filter((r) => r.menqueProb >= 55).length;
    const tomeHighHours = rows.filter((r) => r.tomeProb >= 55).length;

    const avgGap = menqueAvg - tomeAvg;

    return {
      latest,
      menquePeak,
      tomePeak,
      menqueAvg,
      tomeAvg,
      menqueHighHours,
      tomeHighHours,
      avgGap,
    };
  }, [rows]);

  const activeDatum = useMemo(() => {
    if (rows.length === 0) return null;
    if (selectedHourKey) {
      const found = rows.find((r) => r.key === selectedHourKey);
      if (found) return found;
    }
    return stats?.menquePeak && stats.tomePeak
      ? stats.menquePeak.menqueProb >= stats.tomePeak.tomeProb
        ? stats.menquePeak
        : stats.tomePeak
      : rows[rows.length - 1];
  }, [rows, selectedHourKey, stats]);

  const isCachedData = Boolean(menqueWeather?.isCachedFallback || tomeWeather?.isCachedFallback);

  return (
    <article
      className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4"
      aria-label="Comparativo 24 horas de probabilidad de ignición para Tomé y Menque"
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-orange-700 dark:text-orange-400">
              Análisis Horario IUF · Últimas 24 h
            </span>
            <span aria-hidden="true">·</span>
            <span>Open-Meteo Biobío (Temp + Humedad Relativa)</span>
            {isCachedData && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 dark:text-amber-400 font-medium">Respaldo caché</span>
              </>
            )}
            {usedFallback && (
              <>
                <span aria-hidden="true">·</span>
                <span>Ventana horaria de respaldo</span>
              </>
            )}
          </div>
          <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Flame className="h-5 w-5 text-orange-600 shrink-0" aria-hidden="true" />
            <span>Probabilidad de Ignición Comparativa (24h): Menque vs Tomé</span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Comparación hora a hora del potencial de ignición en combustible fino según la temperatura (°C) y humedad relativa (%) recibidas desde el API meteorológico.
          </p>
        </div>

        {/* Interactive Toolbar */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {viewMode === 'chart' && (
            <>
              <button
                type="button"
                aria-pressed={showTempOverlay}
                onClick={() => setShowTempOverlay((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                  showTempOverlay
                    ? 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <Thermometer className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
                Temp °C
              </button>

              <button
                type="button"
                aria-pressed={showHumidityOverlay}
                onClick={() => setShowHumidityOverlay((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                  showHumidityOverlay
                    ? 'border-teal-300 bg-teal-50 text-teal-900 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <Droplets className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400 shrink-0" aria-hidden="true" />
                HR %
              </button>

              {(showTempOverlay || showHumidityOverlay) && (
                <div
                  className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800"
                  role="group"
                  aria-label="Estación de curva meteorológica superpuesta"
                >
                  <button
                    type="button"
                    onClick={() => setOverlayStation('menque')}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[32px] ${
                      overlayStation === 'menque'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                    }`}
                  >
                    Curva Menque
                  </button>
                  <button
                    type="button"
                    onClick={() => setOverlayStation('tome')}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[32px] ${
                      overlayStation === 'tome'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                    }`}
                  >
                    Curva Tomé
                  </button>
                </div>
              )}
            </>
          )}

          <div
            className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800"
            role="group"
            aria-label="Cambiar vista entre gráfico y tabla horaria"
          >
            <button
              type="button"
              onClick={() => setViewMode('chart')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[32px] ${
                viewMode === 'chart'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Gráfico
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[32px] ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <Table2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Tabla 24h
            </button>
          </div>
        </div>
      </div>

      {/* Loading State */}
      {isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-y border-slate-100 py-3 dark:border-slate-800">
            {[0, 1, 2, 3].map((k) => (
              <div key={k} className="h-12 animate-pulse rounded-md bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
          <div className="h-[300px] animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
        </div>
      ) : rows.length === 0 || !stats ? (
        /* Empty / No-Data Recovery State */
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 py-12 px-4 text-center dark:border-slate-700 space-y-3">
          <Flame className="h-7 w-7 text-slate-400" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Sin serie horaria de las últimas 24 horas disponible
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No fue posible obtener las mediciones conjuntas de temperatura y humedad para Tomé y Menque.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefreshWeather}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-sky-600 dark:hover:bg-sky-500 min-h-[38px]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            Reintentar sincronización
          </button>
        </div>
      ) : (
        <>
          {/* 4-Column Comparative KPI Strip (hairline grid, zero nested cards) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-y border-slate-100 py-3.5 dark:border-slate-800">
            <div className="space-y-0.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-orange-600 shrink-0" aria-hidden="true" />
                <span>Menque Rural (Actual / Pico)</span>
              </div>
              <div className="font-mono text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                {stats.latest.menqueProb}%
                <span className="text-xs font-semibold text-orange-700 dark:text-orange-400 ml-1.5">
                  máx {stats.menquePeak.menqueProb}% ({stats.menquePeak.hourLabel})
                </span>
              </div>
              <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                T {stats.latest.menqueTemp.toFixed(1)}°C · HR {stats.latest.menqueHumidity}%
              </div>
            </div>

            <div className="space-y-0.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-sky-600 shrink-0" aria-hidden="true" />
                <span>Tomé Centro (Actual / Pico)</span>
              </div>
              <div className="font-mono text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                {stats.latest.tomeProb}%
                <span className="text-xs font-semibold text-sky-700 dark:text-sky-400 ml-1.5">
                  máx {stats.tomePeak.tomeProb}% ({stats.tomePeak.hourLabel})
                </span>
              </div>
              <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                T {stats.latest.tomeTemp.toFixed(1)}°C · HR {stats.latest.tomeHumidity}%
              </div>
            </div>

            <div className="space-y-0.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Promedio y Brecha 24h
              </div>
              <div className="font-mono text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                {stats.menqueAvg}% vs {stats.tomeAvg}%
              </div>
              <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {stats.avgGap === 0
                  ? 'Sin diferencia media entre sectores'
                  : stats.avgGap > 0
                    ? `Menque +${stats.avgGap} pts sobre Tomé`
                    : `Tomé +${Math.abs(stats.avgGap)} pts sobre Menque`}
              </div>
            </div>

            <div className="space-y-0.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Horas en Nivel Alto IUF (≥ 55%)
              </div>
              <div className="font-mono text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                {stats.menqueHighHours} h Menque · {stats.tomeHighHours} h Tomé
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {stats.menqueHighHours > 0 || stats.tomeHighHours > 0
                  ? 'Ventana de vigilancia en interfase forestal'
                  : 'Sin ventanas críticas en las últimas 24 h'}
              </div>
            </div>
          </div>

          {viewMode === 'chart' ? (
            <div className="space-y-3">
              {/* Main Grouped Bar + Temp/HR Overlay Chart */}
              <div className="w-full min-w-0" style={{ height: 320 }}>
                <ResponsiveContainer width="100%" height={320} minWidth={0}>
                  <ComposedChart
                    data={rows}
                    margin={{ top: 18, right: showTempOverlay ? 6 : 12, left: -10, bottom: 2 }}
                    barGap={2}
                    barCategoryGap="20%"
                    onMouseLeave={() => setHoveredBarStation(null)}
                    onClick={(state) => {
                      const clickedLabel = state?.activeLabel;
                      if (typeof clickedLabel === 'string') {
                        const hit = rows.find((r) => r.hourLabel === clickedLabel);
                        if (hit) setSelectedHourKey(hit.key);
                      }
                    }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.24)" vertical={false} />
                    <XAxis
                      dataKey="hourLabel"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickLine={false}
                      axisLine={{ stroke: 'rgba(148, 163, 184, 0.35)' }}
                      interval={2}
                    />
                    <YAxis
                      yAxisId="pct"
                      orientation="left"
                      domain={[0, 100]}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickFormatter={(v: number) => `${Math.round(v)}%`}
                      tickLine={false}
                      axisLine={false}
                      width={42}
                    />
                    <YAxis
                      yAxisId="temp"
                      orientation="right"
                      domain={[0, 42]}
                      tick={{ fontSize: 11, fill: '#e11d48' }}
                      tickFormatter={(v: number) => `${Math.round(v)}°`}
                      tickLine={false}
                      axisLine={false}
                      width={38}
                      hide={!showTempOverlay}
                    />

                    <ReferenceLine
                      yAxisId="pct"
                      y={55}
                      stroke="#d97706"
                      strokeDasharray="4 4"
                      strokeOpacity={0.7}
                      label={{
                        value: '55% Alto IUF',
                        position: 'insideTopLeft',
                        fill: '#d97706',
                        fontSize: 10,
                      }}
                    />
                    <ReferenceLine
                      yAxisId="pct"
                      y={75}
                      stroke="#dc2626"
                      strokeDasharray="4 4"
                      strokeOpacity={0.55}
                      label={{
                        value: '75% Extremo',
                        position: 'insideTopRight',
                        fill: '#dc2626',
                        fontSize: 10,
                      }}
                    />

                    <Tooltip
                      trigger="hover"
                      shared
                      allowEscapeViewBox={{ x: false, y: true }}
                      wrapperStyle={{ zIndex: 50, pointerEvents: 'none', outline: 'none' }}
                      cursor={{ fill: 'rgba(148, 163, 184, 0.14)' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const d = payload[0].payload as ComparativeHourDatum;
                        const mTier = classifyIgnitionTier(d.menqueProb);
                        const tTier = classifyIgnitionTier(d.tomeProb);
                        return (
                          <div className="rounded-lg border border-slate-200 bg-white/95 px-3.5 py-2.5 shadow-lg text-xs dark:border-slate-700 dark:bg-slate-900/95 space-y-2 min-w-[255px]">
                            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-1.5 dark:border-slate-800">
                              <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                                {d.dateLabel} · {d.hourLabel} h
                              </span>
                              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                Brecha {d.probDelta >= 0 ? `+${d.probDelta}` : d.probDelta}%
                              </span>
                            </div>

                            <div
                              className={`space-y-1 rounded-md p-1.5 transition-colors ${
                                hoveredBarStation === 'menque'
                                  ? 'bg-orange-50/90 dark:bg-orange-950/50'
                                  : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-3">
                                <span className="inline-flex items-center gap-1.5 font-semibold text-orange-700 dark:text-orange-400">
                                  <span className="h-2.5 w-2.5 rounded-xs bg-orange-600 shrink-0" aria-hidden="true" />
                                  Menque Rural
                                  {hoveredBarStation === 'menque' && (
                                    <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                      (barra activa)
                                    </span>
                                  )}
                                </span>
                                <span className={`font-mono font-bold tabular-nums ${mTier.colorClass}`}>
                                  {d.menqueProb}% · {mTier.label}
                                </span>
                              </div>
                              <div className="grid grid-cols-3 gap-2 font-mono text-[11px] text-slate-700 dark:text-slate-200 tabular-nums pl-4">
                                <span>
                                  Temp: <strong>{d.menqueTemp.toFixed(1)}°C</strong>
                                </span>
                                <span>
                                  HR: <strong>{d.menqueHumidity}%</strong>
                                </span>
                                <span className="text-slate-500 dark:text-slate-400">
                                  {d.menqueWind} km/h
                                </span>
                              </div>
                            </div>

                            <div
                              className={`space-y-1 rounded-md p-1.5 transition-colors border-t border-slate-100 dark:border-slate-800 ${
                                hoveredBarStation === 'tome'
                                  ? 'bg-sky-50/90 dark:bg-sky-950/50'
                                  : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-3">
                                <span className="inline-flex items-center gap-1.5 font-semibold text-sky-700 dark:text-sky-400">
                                  <span className="h-2.5 w-2.5 rounded-xs bg-sky-600 shrink-0" aria-hidden="true" />
                                  Tomé Centro
                                  {hoveredBarStation === 'tome' && (
                                    <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                      (barra activa)
                                    </span>
                                  )}
                                </span>
                                <span className={`font-mono font-bold tabular-nums ${tTier.colorClass}`}>
                                  {d.tomeProb}% · {tTier.label}
                                </span>
                              </div>
                              <div className="grid grid-cols-3 gap-2 font-mono text-[11px] text-slate-700 dark:text-slate-200 tabular-nums pl-4">
                                <span>
                                  Temp: <strong>{d.tomeTemp.toFixed(1)}°C</strong>
                                </span>
                                <span>
                                  HR: <strong>{d.tomeHumidity}%</strong>
                                </span>
                                <span className="text-slate-500 dark:text-slate-400">
                                  {d.tomeWind} km/h
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      }}
                    />

                    <Bar
                      yAxisId="pct"
                      dataKey="menqueProb"
                      name="Ignición Menque (%)"
                      fill="#ea580c"
                      radius={[3, 3, 0, 0]}
                      maxBarSize={14}
                      minPointSize={6}
                      activeBar={{ stroke: '#9a3412', strokeWidth: 1.5, fill: '#f97316' }}
                      onMouseEnter={() => setHoveredBarStation('menque')}
                      onMouseLeave={() => setHoveredBarStation(null)}
                    />
                    <Bar
                      yAxisId="pct"
                      dataKey="tomeProb"
                      name="Ignición Tomé (%)"
                      fill="#0284c7"
                      radius={[3, 3, 0, 0]}
                      maxBarSize={14}
                      minPointSize={6}
                      activeBar={{ stroke: '#075985', strokeWidth: 1.5, fill: '#0ea5e9' }}
                      onMouseEnter={() => setHoveredBarStation('tome')}
                      onMouseLeave={() => setHoveredBarStation(null)}
                    />

                    {showHumidityOverlay && (
                      <Line
                        yAxisId="pct"
                        type="monotone"
                        dataKey="overlayHumidity"
                        name={`HR ${overlayStation === 'menque' ? 'Menque' : 'Tomé'} (%)`}
                        stroke="#0d9488"
                        strokeWidth={2}
                        strokeDasharray="3 3"
                        dot={false}
                        activeDot={{ r: 4 }}
                      />
                    )}

                    {showTempOverlay && (
                      <Line
                        yAxisId="temp"
                        type="monotone"
                        dataKey="overlayTemp"
                        name={`Temp ${overlayStation === 'menque' ? 'Menque' : 'Tomé'} (°C)`}
                        stroke="#e11d48"
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 4 }}
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              {/* Clean Chart Legend + Selected Hour Inspector Strip */}
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 border-t border-slate-100 pt-3 dark:border-slate-800 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-orange-600 shrink-0" aria-hidden="true" />
                    Prob. Ignición Menque (%)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-sky-600 shrink-0" aria-hidden="true" />
                    Prob. Ignición Tomé (%)
                  </span>
                  {showTempOverlay && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-0.5 w-4 bg-rose-600 shrink-0" aria-hidden="true" />
                      Temperatura {overlayStation === 'menque' ? 'Menque' : 'Tomé'} (°C)
                    </span>
                  )}
                  {showHumidityOverlay && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-0.5 w-4 border-t-2 border-dashed border-teal-600 shrink-0" aria-hidden="true" />
                      Humedad {overlayStation === 'menque' ? 'Menque' : 'Tomé'} (%)
                    </span>
                  )}
                </div>

                {activeDatum && (
                  <div className="font-mono text-[11px] text-slate-700 dark:text-slate-200 tabular-nums">
                    Hora enfocada <strong>{activeDatum.hourLabel}</strong>: Menque{' '}
                    <strong className="text-orange-700 dark:text-orange-400">
                      {activeDatum.menqueProb}%
                    </strong>{' '}
                    ({activeDatum.menqueTemp.toFixed(1)}°C / {activeDatum.menqueHumidity}% HR) · Tomé{' '}
                    <strong className="text-sky-700 dark:text-sky-400">{activeDatum.tomeProb}%</strong> (
                    {activeDatum.tomeTemp.toFixed(1)}°C / {activeDatum.tomeHumidity}% HR)
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* 24-Hour Tabular Comparison View */
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Hora (24h)</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Menque Ignición</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Menque T° / HR</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Tomé Ignición</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Tomé T° / HR</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Brecha (Δ)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rows
                    .slice()
                    .reverse()
                    .map((row) => {
                      const mTier = classifyIgnitionTier(row.menqueProb);
                      const tTier = classifyIgnitionTier(row.tomeProb);
                      const isSelected = activeDatum?.key === row.key;
                      return (
                        <tr
                          key={row.key}
                          onClick={() => setSelectedHourKey(row.key)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-sky-50/70 dark:bg-sky-950/30'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                            {row.dateLabel} · {row.hourLabel}
                          </td>
                          <td className={`py-2 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${mTier.colorClass}`}>
                            {row.menqueProb}% · {mTier.label}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                            {row.menqueTemp.toFixed(1)}°C / {row.menqueHumidity}%
                          </td>
                          <td className={`py-2 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${tTier.colorClass}`}>
                            {row.tomeProb}% · {tTier.label}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                            {row.tomeTemp.toFixed(1)}°C / {row.tomeHumidity}%
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                            {row.probDelta > 0
                              ? `Menque +${row.probDelta}%`
                              : row.probDelta < 0
                                ? `Tomé +${Math.abs(row.probDelta)}%`
                                : '0%'}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}

          {/* Footer Controls Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800 text-xs">
            <p className="text-slate-500 dark:text-slate-400">
              Cálculo horario directo desde Temperatura y Humedad Open-Meteo (toque una barra para fijar la hora).
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onFocusSector('menque')}
                className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                  activeWeatherLocation === 'menque'
                    ? 'border-orange-500 bg-orange-50 text-orange-900 dark:border-orange-700 dark:bg-orange-950/60 dark:text-orange-100'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                Enfocar Menque
              </button>
              <button
                type="button"
                onClick={() => onFocusSector('tome')}
                className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                  activeWeatherLocation === 'tome'
                    ? 'border-sky-500 bg-sky-50 text-sky-900 dark:border-sky-700 dark:bg-sky-950/60 dark:text-sky-100'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                Enfocar Tomé
              </button>
              <button
                type="button"
                onClick={onOpenWeatherDetail}
                className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:text-sky-800 dark:text-sky-400 whitespace-nowrap shrink-0 min-h-[34px] px-1"
              >
                Ir a Clima y FWI
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </>
      )}
    </article>
  );
};
