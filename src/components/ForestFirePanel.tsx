import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Droplets,
  Flame,
  MapPin,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Thermometer,
  Volume2,
  Wind,
} from 'lucide-react';
import { D3IncidentFrequencyHeatmap } from './D3IncidentFrequencyHeatmap';
import { IgnitionProbability24hChart } from './IgnitionProbability24hChart';
import { IufFirebreakChecklistCard } from './IufFirebreakChecklistCard';
import type { DashboardTargetView } from './SummaryDashboardPanel';
import type {
  ActiveAlert,
  AlertLevel,
  CommunityReport,
  HazardType,
  LiveGpsSnapshot,
  ThermalAnomaly,
  WeatherLocationId,
  WeatherTelemetry,
} from '../types/gird';

interface ForestFirePanelProps {
  weatherLocation: WeatherLocationId;
  onChangeWeatherLocation: (loc: WeatherLocationId) => void;
  onSelectLocation: (coords: [number, number]) => void;
  weather: WeatherTelemetry | null;
  menqueWeather: WeatherTelemetry | null;
  tomeWeather: WeatherTelemetry | null;
  gpsPosition?: LiveGpsSnapshot | null;
  alerts: ActiveAlert[];
  thermalAnomalies: ThermalAnomaly[];
  reports: CommunityReport[];
  onRefresh: () => void;
  isRefreshing: boolean;
  onNavigate: (view: DashboardTargetView) => void;
  onPlaySiren: (hazard: HazardType) => void;
}

interface FWIGaugeProps {
  score: number;
  riskLevel: AlertLevel;
  riskLabel: string;
}

function computeDynamicFwi(temp: number, humidity: number, wind: number): {
  fwiScore: number;
  riskLevel: AlertLevel;
  riskLabel: string;
  fuelMoisture: number;
  rule3030: boolean;
} {
  const tempFactor = Math.max(0, Math.min(35, ((temp - 10) / 30) * 35));
  const dryFactor = Math.max(0, Math.min(35, ((95 - humidity) / 85) * 35));
  const windFactor = Math.max(0, Math.min(30, (wind / 65) * 30));
  const rule3030 = temp >= 30 && humidity <= 30 && wind >= 30;
  const rawScore = Math.round(tempFactor + dryFactor + windFactor + (rule3030 ? 8 : 0));
  const fwiScore = Math.max(0, Math.min(100, rawScore));

  const fuelMoisture = Math.max(4, Math.min(38, Math.round(humidity * 0.28 + Math.max(0, 32 - temp) * 0.18)));

  let riskLevel: AlertLevel = 'verde';
  let riskLabel = 'Bajo · Condición controlada';
  if (fwiScore >= 75 || rule3030) {
    riskLevel = 'rojo';
    riskLabel = rule3030 ? 'Extremo · Regla 30-30-30 activa' : 'Muy Alto / Extremo';
  } else if (fwiScore >= 55) {
    riskLevel = 'naranja';
    riskLabel = 'Alto · Peligro rápido de propagación';
  } else if (fwiScore >= 30) {
    riskLevel = 'amarillo';
    riskLabel = 'Moderado · Vigilancia preventiva';
  }

  return { fwiScore, riskLevel, riskLabel, fuelMoisture, rule3030 };
}

const FWIGaugeSvg: React.FC<FWIGaugeProps> = ({ score, riskLevel, riskLabel }) => {
  const clamped = Math.max(0, Math.min(100, score));
  const cx = 130;
  const cy = 118;
  const radius = 92;

  const polarToCartesian = (angleDeg: number, r = radius) => {
    const rad = (angleDeg * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad),
    };
  };

  const describeArc = (startDeg: number, endDeg: number) => {
    const start = polarToCartesian(startDeg);
    const end = polarToCartesian(endDeg);
    const largeArcFlag = endDeg - startDeg <= 180 ? '0' : '1';
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  };

  const needleAngleDeg = -180 + (clamped / 100) * 180;
  const needleTip = polarToCartesian(needleAngleDeg, radius - 14);

  const scoreColorClass =
    riskLevel === 'rojo'
      ? 'text-red-700 dark:text-red-400'
      : riskLevel === 'naranja'
        ? 'text-orange-700 dark:text-orange-400'
        : riskLevel === 'amarillo'
          ? 'text-amber-700 dark:text-amber-300'
          : 'text-emerald-700 dark:text-emerald-400';

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox="0 0 260 144"
        className="w-full max-w-[260px] overflow-visible"
        role="img"
        aria-label={`Medidor FWI: ${clamped} de 100, nivel ${riskLabel}`}
      >
        <path
          d={describeArc(-180, 0)}
          fill="none"
          stroke="currentColor"
          className="text-slate-200 dark:text-slate-800"
          strokeWidth="16"
          strokeLinecap="butt"
        />
        <path d={describeArc(-180, -128)} fill="none" stroke="#16a34a" strokeWidth="16" opacity="0.88" />
        <path d={describeArc(-126, -83)} fill="none" stroke="#d97706" strokeWidth="16" opacity="0.9" />
        <path d={describeArc(-81, -47)} fill="none" stroke="#ea580c" strokeWidth="16" opacity="0.92" />
        <path d={describeArc(-45, 0)} fill="none" stroke="#dc2626" strokeWidth="16" opacity="0.95" />

        {[0, 30, 55, 75, 100].map((val) => {
          const ang = -180 + (val / 100) * 180;
          const labelPt = polarToCartesian(ang, radius + 18);
          return (
            <text
              key={val}
              x={labelPt.x}
              y={labelPt.y}
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px] font-semibold"
            >
              {val}
            </text>
          );
        })}

        <line
          x1={cx}
          y1={cy}
          x2={needleTip.x}
          y2={needleTip.y}
          stroke="currentColor"
          className="text-slate-900 dark:text-white transition-all duration-200"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx={cx} cy={cy} r="6.5" fill="currentColor" className="text-slate-900 dark:text-white" />
        <circle cx={cx} cy={cy} r="2.5" fill="currentColor" className="text-white dark:text-slate-900" />
      </svg>

      <div className="-mt-2 text-center">
        <div className={`font-mono text-3xl font-extrabold tabular-nums ${scoreColorClass}`}>
          {clamped}
          <span className="text-base font-semibold text-slate-400 dark:text-slate-500">/100</span>
        </div>
        <div className={`text-xs font-bold mt-0.5 ${scoreColorClass}`}>{riskLabel}</div>
      </div>
    </div>
  );
};

export const ForestFirePanel: React.FC<ForestFirePanelProps> = ({
  weatherLocation,
  onChangeWeatherLocation,
  onSelectLocation,
  weather,
  menqueWeather,
  tomeWeather,
  gpsPosition,
  alerts,
  thermalAnomalies,
  reports,
  onRefresh,
  isRefreshing,
  onNavigate,
  onPlaySiren,
}) => {
  const [fwiScenario, setFwiScenario] = useState<'real' | 'extremo_30' | 'libre'>('real');
  const [simTemp, setSimTemp] = useState<number>(() => Math.round(weather?.current.temperature ?? 26));
  const [simHumidity, setSimHumidity] = useState<number>(() => Math.round(weather?.current.humidity ?? 42));
  const [simWind, setSimWind] = useState<number>(() => Math.round(weather?.current.windSpeed ?? 24));

  const [collapsedCharts, setCollapsedCharts] = useState(false);
  const [collapsedHeatmap, setCollapsedHeatmap] = useState(false);
  const [collapsedChecklist, setCollapsedChecklist] = useState(false);

  const fireAlerts = useMemo(
    () => alerts.filter((a) => a.hazard === 'incendio' || a.hazard === 'tornado'),
    [alerts]
  );

  const smokeReports = useMemo(
    () => reports.filter((r) => r.type === 'humo' && r.status !== 'resuelto'),
    [reports]
  );

  const activeThermalCount = useMemo(
    () => thermalAnomalies.filter((t) => t.status === 'activo').length,
    [thermalAnomalies]
  );

  const simulatedFwi = useMemo(
    () => computeDynamicFwi(simTemp, simHumidity, simWind),
    [simTemp, simHumidity, simWind]
  );

  const displayScore =
    fwiScenario === 'extremo_30'
      ? 91
      : fwiScenario === 'libre'
        ? simulatedFwi.fwiScore
        : weather?.fireWeather.fwiScore ?? 0;

  const displayRiskLevel: AlertLevel =
    fwiScenario === 'extremo_30'
      ? 'rojo'
      : fwiScenario === 'libre'
        ? simulatedFwi.riskLevel
        : weather?.fireWeather.riskLevel ?? 'amarillo';

  const displayRiskLabel =
    fwiScenario === 'extremo_30'
      ? 'Simulación Regla 30-30-30 · Extremo'
      : fwiScenario === 'libre'
        ? simulatedFwi.riskLabel
        : weather?.fireWeather.riskLabel ?? 'Cargando...';

  const displayTemp =
    fwiScenario === 'extremo_30'
      ? 34.0
      : fwiScenario === 'libre'
        ? simTemp
        : weather?.current.temperature ?? 0;

  const displayHumidity =
    fwiScenario === 'extremo_30'
      ? 22
      : fwiScenario === 'libre'
        ? simHumidity
        : Math.round(weather?.current.humidity ?? 0);

  const displayWind =
    fwiScenario === 'extremo_30'
      ? 45
      : fwiScenario === 'libre'
        ? simWind
        : Math.round(weather?.current.windSpeed ?? 0);

  const displayFuelMoisture =
    fwiScenario === 'extremo_30'
      ? 7
      : fwiScenario === 'libre'
        ? simulatedFwi.fuelMoisture
        : weather?.fireWeather.fuelMoistureEstimate ?? 0;

  return (
    <section className="space-y-6" aria-label="Ventana de Incendios Forestales IUF">
      {/* Header Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Flame className="h-5 w-5 text-orange-600 shrink-0" aria-hidden="true" />
              Incendios Forestales IUF ·{' '}
              {weatherLocation === 'gps'
                ? weather?.locationName || 'Mi GPS'
                : weatherLocation === 'menque'
                  ? 'Menque Rural'
                  : 'Tomé Centro'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Índice FWI en tiempo real (60s), simulador 30-30-30
              {gpsPosition ? ` · GPS (±${gpsPosition.accuracyM} m)` : ''}
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800" role="group" aria-label="Seleccionar sector forestal">
              <button
                type="button"
                onClick={() => {
                  onChangeWeatherLocation('menque');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors min-h-[34px] ${
                  weatherLocation === 'menque'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Menque Rural
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeWeatherLocation('tome');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors min-h-[34px] ${
                  weatherLocation === 'tome'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Tomé Centro
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeWeatherLocation('gps');
                }}
                className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors min-h-[34px] ${
                  weatherLocation === 'gps'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-emerald-800 hover:bg-emerald-100/80 dark:text-emerald-300 dark:hover:bg-emerald-950/50'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                Mi GPS
              </button>
            </div>

            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 min-h-[38px]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              {isRefreshing ? 'Actualizando...' : 'Clima + GPS'}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('mapa')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-orange-700 min-h-[38px]"
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              Mapa Calor y Viento
            </button>
          </div>
        </div>

        {/* Live Side-by-Side Comparison Strip Menque vs Tomé */}
        {(menqueWeather || tomeWeather) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 border-t border-slate-100 pt-3 dark:border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => {
                onChangeWeatherLocation('menque');
                onSelectLocation([-36.5085, -72.9275]);
              }}
              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                weatherLocation === 'menque'
                  ? 'border-orange-300 bg-orange-50/70 dark:border-orange-800 dark:bg-orange-950/35'
                  : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60'
              }`}
            >
              <span className="font-bold text-slate-900 dark:text-white">Menque Rural (Interior IUF)</span>
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {menqueWeather
                  ? `${menqueWeather.current.temperature.toFixed(1)}°C · ${Math.round(menqueWeather.current.humidity)}% · ${Math.round(menqueWeather.current.windSpeed)} km/h · FWI ${menqueWeather.fireWeather.fwiScore}`
                  : 'Cargando...'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeWeatherLocation('tome');
                onSelectLocation([-36.6176, -72.9569]);
              }}
              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                weatherLocation === 'tome'
                  ? 'border-sky-300 bg-sky-50/70 dark:border-sky-800 dark:bg-sky-950/35'
                  : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60'
              }`}
            >
              <span className="font-bold text-slate-900 dark:text-white">Tomé Centro (Borde Costero)</span>
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {tomeWeather
                  ? `${tomeWeather.current.temperature.toFixed(1)}°C · ${Math.round(tomeWeather.current.humidity)}% · ${Math.round(tomeWeather.current.windSpeed)} km/h · FWI ${tomeWeather.fireWeather.fwiScore}`
                  : 'Cargando...'}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Top Row: FWI Gauge + Live Interactive Sliders (5 cols) + Forest Fire Watch & Comandancia (7 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <article className="lg:col-span-5 min-w-0 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Flame className="h-4 w-4 text-orange-600 shrink-0" aria-hidden="true" />
                Medidor FWI de Incendio Forestal
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {weather ? `${weather.locationName} · ${weather.current.weatherLabel}` : 'Cargando estación...'}
              </p>
            </div>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800" role="group" aria-label="Modo de lectura FWI">
              <button
                type="button"
                onClick={() => setFwiScenario('real')}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  fwiScenario === 'real'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Real
              </button>
              <button
                type="button"
                onClick={() => setFwiScenario('extremo_30')}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  fwiScenario === 'extremo_30'
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                30-30-30
              </button>
              <button
                type="button"
                onClick={() => {
                  if (weather) {
                    setSimTemp(Math.round(weather.current.temperature));
                    setSimHumidity(Math.round(weather.current.humidity));
                    setSimWind(Math.round(weather.current.windSpeed));
                  }
                  setFwiScenario('libre');
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  fwiScenario === 'libre'
                    ? 'bg-orange-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                Simulador
              </button>
            </div>
          </div>

          {weather ? (
            <>
              <div className="py-1">
                <FWIGaugeSvg
                  score={displayScore}
                  riskLevel={displayRiskLevel}
                  riskLabel={displayRiskLabel}
                />
              </div>

              {fwiScenario === 'libre' && (
                <div className="gird-panel-enter rounded-lg border border-orange-200 bg-orange-50/60 p-3 space-y-2.5 text-xs dark:border-orange-900/50 dark:bg-orange-950/30">
                  <div className="font-bold text-orange-950 dark:text-orange-100 flex items-center justify-between">
                    <span>Simulador Dinámico (Arrastre los controles)</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSimTemp(Math.round(weather.current.temperature));
                        setSimHumidity(Math.round(weather.current.humidity));
                        setSimWind(Math.round(weather.current.windSpeed));
                      }}
                      className="text-[11px] font-semibold text-orange-700 hover:underline dark:text-orange-300"
                    >
                      Restaurar real
                    </button>
                  </div>
                  <div className="space-y-2 font-mono tabular-nums">
                    <label className="block space-y-0.5">
                      <span className="flex justify-between font-sans font-semibold text-slate-700 dark:text-slate-300">
                        <span>Temperatura aire</span>
                        <span className="font-mono font-bold">{simTemp} °C</span>
                      </span>
                      <input
                        type="range"
                        min={10}
                        max={42}
                        value={simTemp}
                        onChange={(e) => setSimTemp(Number(e.target.value))}
                        className="gird-range-slider w-full h-1.5"
                      />
                    </label>
                    <label className="block space-y-0.5">
                      <span className="flex justify-between font-sans font-semibold text-slate-700 dark:text-slate-300">
                        <span>Humedad relativa</span>
                        <span className="font-mono font-bold">{simHumidity}%</span>
                      </span>
                      <input
                        type="range"
                        min={10}
                        max={95}
                        value={simHumidity}
                        onChange={(e) => setSimHumidity(Number(e.target.value))}
                        className="gird-range-slider w-full h-1.5"
                      />
                    </label>
                    <label className="block space-y-0.5">
                      <span className="flex justify-between font-sans font-semibold text-slate-700 dark:text-slate-300">
                        <span>Velocidad del viento</span>
                        <span className="font-mono font-bold">{simWind} km/h</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={75}
                        value={simWind}
                        onChange={(e) => setSimWind(Number(e.target.value))}
                        className="gird-range-slider w-full h-1.5"
                      />
                    </label>
                  </div>
                </div>
              )}

              {(fwiScenario === 'extremo_30' ||
                (fwiScenario === 'libre' && simulatedFwi.rule3030) ||
                (fwiScenario === 'real' && weather.fireWeather.crossRuleTriggered)) && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                    displayRiskLevel === 'rojo'
                      ? 'gird-alert-rojo-pulse border-red-500 bg-red-50/95 text-red-950 dark:border-red-600 dark:bg-red-950/70 dark:text-red-100'
                      : 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-100'
                  }`}
                >
                  {fwiScenario === 'extremo_30'
                    ? 'Escenario de prueba 30-30-30 activo: T° 34°C + HR 22% + Viento SW 45 km/h → Propagación extrema en IUF.'
                    : fwiScenario === 'libre'
                      ? `Simulación activa regla 30-30-30 (${simTemp}°C · ${simHumidity}% HR · ${simWind} km/h) → Riesgo crítico de propagación.`
                      : weather.fireWeather.crossRuleMessage}
                </div>
              )}

              <div className="grid grid-cols-4 gap-2 border-t border-slate-100 pt-3 text-center dark:border-slate-800">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1">
                    <Thermometer className="h-3 w-3" aria-hidden="true" /> Temp
                  </div>
                  <div className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                    {displayTemp.toFixed(1)}°C
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1">
                    <Droplets className="h-3 w-3" aria-hidden="true" /> HR
                  </div>
                  <div className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                    {displayHumidity}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1">
                    <Wind className="h-3 w-3" aria-hidden="true" /> Viento
                  </div>
                  <div className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                    {displayWind} km/h
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Humedad Comb.</div>
                  <div className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                    {displayFuelMoisture}%
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="h-56 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
          )}
        </article>

        {/* Right Column: Forest Alerts, Thermal Watch, Comandancia */}
        <div className="lg:col-span-7 min-w-0 flex flex-col gap-5">
          <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Alertas IUF, Focos Térmicos y Reportes de Humo
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {activeThermalCount} foco térmico activo · {smokeReports.length} reporte de humo vecinal abierto
                </p>
              </div>
              <button
                type="button"
                onClick={() => onPlaySiren('incendio')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-900 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200 min-h-[36px]"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                Probar Sirena Incendio
              </button>
            </div>

            <div className="space-y-2.5">
              {fireAlerts.map((al) => (
                <div
                  key={al.id}
                  className={`rounded-lg border p-3 text-xs ${
                    al.level === 'rojo'
                      ? 'gird-alert-rojo-pulse border-red-500 bg-red-50/90 text-red-950 dark:border-red-600 dark:bg-red-950/55 dark:text-red-100'
                      : al.level === 'naranja'
                        ? 'border-orange-300 bg-orange-50 text-orange-950 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-100'
                        : 'border-amber-200 bg-amber-50/70 text-amber-950 dark:border-amber-800 dark:bg-amber-950/35 dark:text-amber-100'
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>{al.source} · {al.sector}</span>
                    <span className="uppercase font-mono text-[11px]">{al.level}</span>
                  </div>
                  <div className="font-bold text-sm mt-0.5">{al.title}</div>
                  <p className="mt-1 opacity-90">{al.description}</p>
                  <p className="mt-1 font-semibold">Acción: {al.actionRequired}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => onNavigate('comunidad')}
                className="font-semibold text-orange-700 hover:underline dark:text-orange-400"
              >
                Reportar columna de humo vecinal →
              </button>
              <button
                type="button"
                onClick={() => onNavigate('clima')}
                className="font-semibold text-sky-700 hover:underline dark:text-sky-400"
              >
                Ver pronóstico viento Puelche 48h →
              </button>
            </div>
          </article>

          <article className="rounded-xl border border-orange-200 bg-orange-50/70 p-4 dark:border-orange-900/60 dark:bg-orange-950/30 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-orange-900 dark:text-orange-200">
                <ShieldAlert className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
                <span>Comandancia Cuerpo de Bomberos de Tomé · Temporada 2026–2027</span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300">
                Tomé registra <strong className="font-mono tabular-nums">10.408,7 ha</strong> en riesgo muy alto MINVU. Pauta <strong className="font-mono">10-2 / Alarma Forestal + X-4</strong>, checklist OBAC/PCU y plantillas SAE SENAPRED.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('bomberos')}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 min-h-[40px] whitespace-nowrap shrink-0"
            >
              Ver Pauta Comandancia
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </article>
        </div>
      </div>

      {/* Collapsible Comparative 24h Ignition Probability Bar Chart */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Curva Comparativa de Probabilidad de Ignición 24h
          </span>
          <button
            type="button"
            onClick={() => setCollapsedCharts((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            {collapsedCharts ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            {collapsedCharts ? 'Mostrar gráfico' : 'Ocultar gráfico'}
          </button>
        </div>
        {!collapsedCharts && (
          <IgnitionProbability24hChart
            menqueWeather={menqueWeather}
            tomeWeather={tomeWeather}
            activeWeatherLocation={weatherLocation === 'tome' ? 'tome' : 'menque'}
            onFocusSector={(loc) => {
              onChangeWeatherLocation(loc);
              onSelectLocation(loc === 'tome' ? [-36.6176, -72.9569] : [-36.5085, -72.9275]);
            }}
            onOpenWeatherDetail={() => onNavigate('clima')}
            onRefreshWeather={onRefresh}
            isRefreshing={isRefreshing}
          />
        )}
      </div>

      {/* Collapsible D3 Historical & Live Incident Frequency Heatmap */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Mapa de Calor Histórico de Incidentes IUF ({reports.length} reportes · {activeThermalCount} focos)
          </span>
          <button
            type="button"
            onClick={() => setCollapsedHeatmap((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            {collapsedHeatmap ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            {collapsedHeatmap ? 'Mostrar mapa de calor' : 'Ocultar mapa de calor'}
          </button>
        </div>
        {!collapsedHeatmap && (
          <D3IncidentFrequencyHeatmap
            reports={reports}
            thermalAnomalies={thermalAnomalies}
            onNavigate={onNavigate}
            onSelectSector={(coords, weatherLoc) => {
              onSelectLocation(coords);
              onChangeWeatherLocation(weatherLoc);
            }}
          />
        )}
      </div>

      {/* Collapsible IUF Firebreak Checklist */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Lista Operativa de Cortafuegos Domiciliarios IUF
          </span>
          <button
            type="button"
            onClick={() => setCollapsedChecklist((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            {collapsedChecklist ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            {collapsedChecklist ? 'Mostrar checklist' : 'Ocultar checklist'}
          </button>
        </div>
        {!collapsedChecklist && (
          <IufFirebreakChecklistCard
            menqueWeather={menqueWeather}
            tomeWeather={tomeWeather}
            activeWeather={weather}
          />
        )}
      </div>
    </section>
  );
};
