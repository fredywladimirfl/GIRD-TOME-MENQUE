import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudRain,
  Compass,
  Crosshair,
  Droplets,
  ExternalLink,
  Flame,
  HardHat,
  Megaphone,
  RefreshCw,
  ShieldCheck,
  Square,
  Sun,
  Thermometer,
  TrendingUp,
  Volume2,
  Waves,
  Wind,
} from 'lucide-react';
import { isSpeechSupported, speakAlertText, stopSpeechAlert, subscribeSpeechState } from '../utils/speechAlert';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PushRedAlertBanner } from './PushRedAlertBanner';
import { detectCurrentSeasonId, SEASON_PROFILES } from '../data/guidesAndSpecs';
import type { UsePushNotificationsState } from '../hooks/usePushNotifications';
import type {
  ActiveAlert,
  AgencyFeedStatus,
  AlertLevel,
  HazardType,
  LiveGpsSnapshot,
  WeatherLocationId,
  WeatherTelemetry,
} from '../types/gird';

interface WeatherAndAlertsPanelProps {
  weatherLocation: WeatherLocationId;
  onChangeWeatherLocation: (loc: WeatherLocationId) => void;
  weather: WeatherTelemetry | null;
  gpsPosition?: LiveGpsSnapshot | null;
  gpsTrackingState?: 'detecting' | 'active' | 'denied' | 'unavailable';
  gpsStatusMessage?: string;
  isLocatingGps?: boolean;
  alerts: ActiveAlert[];
  syncIntervalMinutes?: 15 | 30;
  onChangeSyncInterval?: (minutes: 15 | 30) => void;
  upstreamStatus?: AgencyFeedStatus;
  lastAgencySyncAt?: string;
  onRefresh: () => void;
  isRefreshing: boolean;
  onPlaySiren: (hazard: HazardType) => void;
  pushState?: UsePushNotificationsState;
}

const ALERT_BADGE: Record<AlertLevel, { label: string; classes: string }> = {
  verde: {
    label: 'Verde · Prevención',
    classes: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
  },
  amarillo: {
    label: 'Amarillo · Alerta Temprana',
    classes: 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
  },
  naranja: {
    label: 'Naranja · Alerta',
    classes: 'border-orange-400 bg-orange-50 text-orange-950 dark:border-orange-700 dark:bg-orange-950/60 dark:text-orange-200',
  },
  rojo: {
    label: 'Rojo · Alarma',
    classes: 'border-red-500 bg-red-50 text-red-950 dark:border-red-700 dark:bg-red-950/70 dark:text-red-100',
  },
};

interface UvTierInfo {
  key: 'bajo' | 'moderado' | 'alto' | 'muy_alto' | 'extremo';
  shortLabel: string;
  label: string;
  rangeLabel: string;
  colorClass: string;
  strokeHex: string;
  badgeClasses: string;
  sunscreen: string;
  workSchedule: string;
  ruralEpp: string[];
  hydrationNote: string;
}

const UV_TIERS: UvTierInfo[] = [
  {
    key: 'bajo',
    shortLabel: 'Bajo',
    label: 'Bajo (0–2)',
    rangeLabel: '0–2',
    colorClass: 'text-emerald-700 dark:text-emerald-400',
    strokeHex: '#10b981',
    badgeClasses: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
    sunscreen: 'FPS 30+ si realiza jornadas continuas en campo abierto o borde costero.',
    workSchedule: 'Condición segura para despeje de fajas, mantención APR y labores agrícolas durante todo el día.',
    ruralEpp: ['Gorro o jockey de trabajo', 'Lentes UV400 en zonas costeras o caminos despejados', 'Hidratación regular en terreno'],
    hydrationNote: 'Mantener 250–400 ml/h de agua potable en faena continua.',
  },
  {
    key: 'moderado',
    shortLabel: 'Moderado',
    label: 'Moderado (3–5)',
    rangeLabel: '3–5',
    colorClass: 'text-amber-700 dark:text-amber-300',
    strokeHex: '#f59e0b',
    badgeClasses: 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
    sunscreen: 'Protector solar FPS 30+ o 50+ reaplicado cada 2 a 3 horas (especialmente tras sudoración).',
    workSchedule: 'Priorizar pausas breves a la sombra entre 12:00 y 15:00 h en faenas sin dosel arbóreo.',
    ruralEpp: ['Sombrero ala ancha o legionario con cubrenuca', 'Camisa manga larga liviana respirable', 'Lentes filtro UV400'],
    hydrationNote: 'Asegurar 400–500 ml/h de agua fresca y puntos de sombra para cuadrillas.',
  },
  {
    key: 'alto',
    shortLabel: 'Alto',
    label: 'Alto (6–7)',
    rangeLabel: '6–7',
    colorClass: 'text-orange-700 dark:text-orange-400',
    strokeHex: '#f97316',
    badgeClasses: 'border-orange-400 bg-orange-50 text-orange-950 dark:border-orange-700 dark:bg-orange-950/60 dark:text-orange-200',
    sunscreen: 'FPS 50+ de amplio espectro obligatorio cada 2 horas en rostro, orejas, nuca y antebrazos.',
    workSchedule: 'Programar trabajos pesados (cercos, cortafuegos, cosecha) antes de las 11:00 h o después de las 16:00 h.',
    ruralEpp: ['Casco o sombrero con cubrenuca UPF 50+', 'Ropa manga larga trama densa (algodón/poliéster UV)', 'Lentes UV400 envolventes + bálsamo labial FPS'],
    hydrationNote: 'Mínimo 500–650 ml/h de agua; pausas obligatorias de 10 min bajo sombra cada hora.',
  },
  {
    key: 'muy_alto',
    shortLabel: 'Muy Alto',
    label: 'Muy Alto (8–10)',
    rangeLabel: '8–10',
    colorClass: 'text-red-700 dark:text-red-400',
    strokeHex: '#dc2626',
    badgeClasses: 'border-red-500 bg-red-50 text-red-950 dark:border-red-700 dark:bg-red-950/70 dark:text-red-100',
    sunscreen: 'FPS 50+ resistente al agua/sudor cada 90 minutos sin excepción.',
    workSchedule: 'Restringir exposición solar directa de 11:00 a 16:00 h; rotar cuadrillas rurales y usar toldos móviles.',
    ruralEpp: ['Vestimenta certificada UPF 50+ manga y pantalón largo', 'Cubrenuca legionario completo + visera', 'Lentes UV400 laterales (evitar reflejo en suelo seco)'],
    hydrationNote: '750 ml/h de agua + electrolitos; vigilar signos de agotamiento por calor o insolación.',
  },
  {
    key: 'extremo',
    shortLabel: 'Extremo',
    label: 'Extremo (11+)',
    rangeLabel: '11+',
    colorClass: 'text-purple-700 dark:text-purple-300',
    strokeHex: '#9333ea',
    badgeClasses: 'border-purple-400 bg-purple-50 text-purple-950 dark:border-purple-700 dark:bg-purple-950/60 dark:text-purple-100',
    sunscreen: 'FPS 50+ cada 60–90 min; evitar piel expuesta mediante cobertura textil total.',
    workSchedule: 'Suspender faenas rurales expuestas entre 10:30 y 16:30 h salvo emergencias (mantener relevos de 20–30 min).',
    ruralEpp: ['Cobertura textil completa UPF 50+ y guantes de faena', 'Casco/sombrero legionario cubrenuca integral', 'Gafas UV400 certificadas y sombra portátil obligatoria'],
    hydrationNote: '750–1.000 ml/h de agua fría; protocolo de alerta médica ante mareos, cefalea o piel enrojecida.',
  },
];

function getUvTier(uv: number): UvTierInfo {
  if (uv >= 11) return UV_TIERS[4];
  if (uv >= 8) return UV_TIERS[3];
  if (uv >= 6) return UV_TIERS[2];
  if (uv >= 3) return UV_TIERS[1];
  return UV_TIERS[0];
}

function uvCategory(uv: number): { label: string; colorClass: string } {
  const tier = getUvTier(uv);
  return { label: tier.label, colorClass: tier.colorClass };
}

const UvCircularGauge: React.FC<{ uvIndex: number; tier: UvTierInfo }> = ({ uvIndex, tier }) => {
  const size = 180;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 68;
  const circumference = 2 * Math.PI * radius;
  const normalized = Math.max(0, Math.min(1, uvIndex / 12));
  const strokeDashoffset = circumference * (1 - normalized);

  // Position dot on progress arc tip (starting at -90deg top)
  const angleRad = (-90 + normalized * 360) * (Math.PI / 180);
  const tipX = cx + radius * Math.cos(angleRad);
  const tipY = cy + radius * Math.sin(angleRad);

  return (
    <div className="relative flex items-center justify-center">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="overflow-visible"
        role="img"
        aria-label={`Indicador circular Índice UV: ${uvIndex.toFixed(1)}, categoría ${tier.label}`}
      >
        <defs>
          <linearGradient id="girdUvRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={tier.strokeHex} stopOpacity="0.82" />
            <stop offset="100%" stopColor={tier.strokeHex} stopOpacity="1" />
          </linearGradient>
        </defs>

        {/* Subtle outer scale ticks (0..12) */}
        {Array.from({ length: 12 }).map((_, i) => {
          const tickAngle = (-90 + (i * 360) / 12) * (Math.PI / 180);
          const x1 = cx + (radius + 11) * Math.cos(tickAngle);
          const y1 = cy + (radius + 11) * Math.sin(tickAngle);
          const x2 = cx + (radius + 15) * Math.cos(tickAngle);
          const y2 = cy + (radius + 15) * Math.sin(tickAngle);
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              className="text-slate-300 dark:text-slate-700"
            />
          );
        })}

        {/* Background track circle */}
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="14"
          className="text-slate-200 dark:text-slate-800"
        />

        {/* Active progress ring starting at 12 o'clock */}
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="url(#girdUvRingGrad)"
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          transform={`rotate(-90 ${cx} ${cy})`}
          style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />

        {/* Active indicator dot */}
        <circle
          cx={tipX}
          cy={tipY}
          r="6"
          fill="#ffffff"
          stroke={tier.strokeHex}
          strokeWidth="3.5"
        />
      </svg>

      {/* Center Readout */}
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Índice UV
        </span>
        <span className={`font-mono text-3xl font-extrabold tabular-nums leading-none mt-1 ${tier.colorClass}`}>
          {uvIndex.toFixed(1)}
        </span>
        <span
          className={`mt-1.5 rounded-md border px-2 py-0.5 text-[11px] font-bold leading-tight ${tier.badgeClasses}`}
        >
          {tier.shortLabel}
        </span>
      </div>
    </div>
  );
};

export const WeatherAndAlertsPanel: React.FC<WeatherAndAlertsPanelProps> = ({
  weatherLocation,
  onChangeWeatherLocation,
  weather,
  gpsPosition,
  gpsTrackingState,
  gpsStatusMessage,
  isLocatingGps = false,
  alerts,
  syncIntervalMinutes = 15,
  onChangeSyncInterval,
  upstreamStatus,
  lastAgencySyncAt,
  onRefresh,
  isRefreshing,
  onPlaySiren,
  pushState,
}) => {
  const currentSeasonId = detectCurrentSeasonId();
  const [selectedSeasonId, setSelectedSeasonId] = useState(currentSeasonId);
  const [forecastTab, setForecastTab] = useState<'hourly' | 'daily'>('hourly');
  const [hourlyWindow, setHourlyWindow] = useState<'12h' | '48h'>('12h');
  const [onlyRiskHours, setOnlyRiskHours] = useState(false);
  const [trendRange, setTrendRange] = useState<'12h' | '24h'>('24h');
  const [showTempLine, setShowTempLine] = useState(true);
  const [showHumidityLine, setShowHumidityLine] = useState(true);
  const [showWindLine, setShowWindLine] = useState(false);
  const [collapsedUv, setCollapsedUv] = useState(false);
  const [collapsedTrend, setCollapsedTrend] = useState(false);
  const [alertTabFilter, setAlertTabFilter] = useState<'todas' | 'altas' | 'incendio' | 'costero'>('todas');
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  useEffect(() => subscribeSpeechState(setSpeakingId), []);

  const activeSeason = SEASON_PROFILES.find((s) => s.id === selectedSeasonId) || SEASON_PROFILES[0];

  // Datos horarios de las últimas 24 horas para gráfico Recharts (Temperatura, Humedad y Viento)
  const past24hTrend = useMemo(() => {
    const rawSeries =
      weather?.hourlyPast24h && weather.hourlyPast24h.length > 0
        ? weather.hourlyPast24h
        : (weather?.hourly ?? []).slice(0, 24);

    const slicedSeries = trendRange === '12h' ? rawSeries.slice(-12) : rawSeries;

    const data = slicedSeries.map((pt) => ({
      time: pt.time,
      label: pt.time.slice(11, 16),
      dateLabel: `${pt.time.slice(8, 10)}/${pt.time.slice(5, 7)}`,
      temp: Number(pt.temp.toFixed(1)),
      humidity: Math.round(pt.humidity),
      windSpeed: Math.round(pt.windSpeed),
    }));

    if (data.length === 0) {
      return {
        data,
        isPastSeries: Boolean(weather?.hourlyPast24h?.length),
        minTemp: 0,
        maxTemp: 0,
        tempDelta24h: 0,
        minHumidity: 0,
        maxHumidity: 0,
        dryHoursCount: 0,
      };
    }

    const minTemp = data.reduce((m, d) => Math.min(m, d.temp), Infinity);
    const maxTemp = data.reduce((m, d) => Math.max(m, d.temp), -Infinity);
    const minHumidity = data.reduce((m, d) => Math.min(m, d.humidity), 100);
    const maxHumidity = data.reduce((m, d) => Math.max(m, d.humidity), 0);
    const tempDelta24h = Number((data[data.length - 1].temp - data[0].temp).toFixed(1));
    const dryHoursCount = data.filter((d) => d.humidity <= 35).length;

    return {
      data,
      isPastSeries: Boolean(weather?.hourlyPast24h?.length),
      minTemp,
      maxTemp,
      tempDelta24h,
      minHumidity,
      maxHumidity,
      dryHoursCount,
    };
  }, [weather, trendRange]);

  const filteredWeatherAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (alertTabFilter === 'altas') return a.level === 'rojo' || a.level === 'naranja';
      if (alertTabFilter === 'incendio') return a.hazard === 'incendio' || a.hazard === 'tornado';
      if (alertTabFilter === 'costero') return a.hazard === 'tsunami' || a.hazard === 'sismo';
      return true;
    });
  }, [alerts, alertTabFilter]);

  // Detector de Ventanas Críticas de Viento Puelche (ESE 65°–145°) y Regla 30-30-30 en próximas 48 horas
  const puelche3030Analysis = useMemo(() => {
    const horizon = weather?.hourly.slice(0, 48) ?? [];
    const puelcheHours = horizon.filter((h) => {
      const dir = h.windDirection;
      return typeof dir === 'number' && dir >= 65 && dir <= 145 && (h.windSpeed >= 25 || h.windGusts >= 40);
    });
    const rule3030Hours = horizon.filter(
      (h) => h.temp >= 30 && h.humidity <= 30 && h.windSpeed >= 30
    );
    const nearRule3030Hours = horizon.filter(
      (h) => h.temp >= 27 && h.humidity <= 35 && (h.windSpeed >= 25 || h.windGusts >= 38)
    );

    const maxTemp = horizon.reduce((m, h) => Math.max(m, h.temp), -99);
    const minHumidity = horizon.reduce((m, h) => Math.min(m, h.humidity), 100);
    const maxWind = horizon.reduce((m, h) => Math.max(m, h.windSpeed), 0);
    const maxGusts = horizon.reduce((m, h) => Math.max(m, h.windGusts), 0);

    const flaggedHours = horizon
      .filter((h) => {
        const isPuelche =
          typeof h.windDirection === 'number' &&
          h.windDirection >= 65 &&
          h.windDirection <= 145 &&
          (h.windSpeed >= 25 || h.windGusts >= 40);
        const isPre30 = h.temp >= 27 && h.humidity <= 35 && (h.windSpeed >= 25 || h.windGusts >= 38);
        return isPuelche || isPre30;
      })
      .slice(0, 8);

    return {
      horizonCount: horizon.length,
      puelcheHours,
      rule3030Hours,
      nearRule3030Hours,
      maxTemp,
      minHumidity,
      maxWind,
      maxGusts,
      flaggedHours,
    };
  }, [weather]);

  return (
    <section className="space-y-6" aria-label="Meteorología en tiempo real, índice de incendios, sismos y volcanes">
      {/* Top Location & Refresh Controls */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => onChangeWeatherLocation('menque')}
                className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                  weatherLocation === 'menque'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Estación Menque Rural
              </button>
              <button
                type="button"
                onClick={() => onChangeWeatherLocation('tome')}
                className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                  weatherLocation === 'tome'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Estación Tomé Centro
              </button>
              <button
                type="button"
                onClick={() => onChangeWeatherLocation('gps')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                  weatherLocation === 'gps'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-emerald-800 hover:bg-emerald-100/80 dark:text-emerald-300 dark:hover:bg-emerald-950/50'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                Mi Ubicación GPS
              </button>
            </div>
            {weather?.isCachedFallback && (
              <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                · Caché local
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
              Clima vivo 60s
            </span>
            <span className="font-mono tabular-nums">
              {weather
                ? new Date(weather.lastUpdated).toLocaleTimeString('es-CL', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })
                : '—'}
            </span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing || isLocatingGps}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-900 hover:bg-sky-100 disabled:opacity-50 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-100 min-h-[38px]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing || isLocatingGps ? 'animate-spin' : ''}`} aria-hidden="true" />
              {isRefreshing || isLocatingGps ? 'Sincronizando...' : 'Ubicar GPS + Clima'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-600 dark:border-slate-800 dark:text-slate-300">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900 dark:text-white">
              Punto meteorológico: {weather?.locationName || (weatherLocation === 'gps' ? 'Mi GPS' : weatherLocation)}
            </span>
            {weather && (
              <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                ({weather.lat.toFixed(4)}, {weather.lon.toFixed(4)})
              </span>
            )}
          </div>
          <div className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {gpsPosition
              ? `GPS dispositivo: ${gpsPosition.lat.toFixed(5)}, ${gpsPosition.lon.toFixed(5)} · ±${gpsPosition.accuracyM} m (${gpsPosition.updatedAt})`
              : gpsStatusMessage || (gpsTrackingState === 'denied' ? 'Permiso GPS desactivado' : 'Esperando señal GPS...')}
          </div>
        </div>
      </div>

      {/* Weather KPI Grid + FWI Cross-Rule */}
      {weather ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Temperatura Actual</span>
                <Thermometer className="h-4 w-4 text-orange-500" aria-hidden="true" />
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {weather.current.temperature.toFixed(1)} °C
              </div>
              <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Sensación {weather.current.apparentTemperature.toFixed(1)} °C · {weather.current.weatherLabel}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Viento y Ráfagas</span>
                <Wind className="h-4 w-4 text-sky-500" aria-hidden="true" />
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {Math.round(weather.current.windSpeed)} km/h{' '}
                <span className="text-base font-semibold text-sky-600 dark:text-sky-400">{weather.current.windCardinal}</span>
              </div>
              <div className="mt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                Ráfagas: <strong>{Math.round(weather.current.windGusts)} km/h</strong> · Presión {Math.round(weather.current.pressure)} hPa
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Humedad y Combustible</span>
                <Droplets className="h-4 w-4 text-blue-500" aria-hidden="true" />
              </div>
              <div
                className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                  weather.current.humidity < 30 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white'
                }`}
              >
                {Math.round(weather.current.humidity)}% HR
              </div>
              <div className="mt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                Rocío {weather.current.dewPoint.toFixed(1)} °C · Lluvia 7d: {weather.fireWeather.rain7dMm} mm
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Índice UV / Visibilidad</span>
                <Sun className="h-4 w-4 text-amber-500" aria-hidden="true" />
              </div>
              <div className={`mt-2 font-mono text-2xl font-bold tabular-nums ${uvCategory(weather.current.uvIndex).colorClass}`}>
                UV {weather.current.uvIndex.toFixed(1)}
              </div>
              <div className="mt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                {uvCategory(weather.current.uvIndex).label} · Vis {(weather.current.visibilityMeters / 1000).toFixed(1)} km
              </div>
            </div>
          </div>

          {/* Real-Time Circular UV Index Indicator + Rural Outdoor Work Sun Protection */}
          {(() => {
            const uv = weather.current.uvIndex;
            const uvTier = getUvTier(uv);
            const todayUvMax = weather.daily[0]?.uvMax ?? uv;
            const highUvHours = weather.hourly
              .slice(0, 24)
              .filter((h) => h.uvIndex >= 6)
              .map((h) => h.time.slice(11, 16));
            const criticalWindowLabel =
              highUvHours.length > 0
                ? `${highUvHours[0]} – ${highUvHours[highUvHours.length - 1]} h`
                : 'Sin franja UV ≥ 6 en próximas 24h';

            return (
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Sun className="h-4 w-4 text-amber-500 shrink-0" aria-hidden="true" />
                      Monitor Solar UV en Tiempo Real y Protección en Faenas Rurales
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Telemetría solar en vivo ({weather.locationName}) · UV actual {uv.toFixed(1)} · Franja ≥ 6: {criticalWindowLabel}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-md border px-2.5 py-1 text-xs font-bold ${uvTier.badgeClasses}`}>
                      Riesgo Solar: {uvTier.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCollapsedUv((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                    >
                      {collapsedUv ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
                      {collapsedUv ? 'Expandir' : 'Minimizar'}
                    </button>
                  </div>
                </div>

                {!collapsedUv && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                  {/* Left: Circular Gauge & Daily Solar Window */}
                  <div className="lg:col-span-4 flex flex-col items-center justify-center rounded-xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60 space-y-3">
                    <UvCircularGauge uvIndex={uv} tier={uvTier} />

                    <div className="w-full grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800 text-xs">
                      <div className="text-center">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Máx. esperado hoy</div>
                        <div className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                          UV {todayUvMax.toFixed(1)}
                        </div>
                      </div>
                      <div className="text-center">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Temp. / Humedad</div>
                        <div className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                          {weather.current.temperature.toFixed(1)}°C · {Math.round(weather.current.humidity)}%
                        </div>
                      </div>
                    </div>

                    <div className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                        <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                        Franja UV ≥ 6:
                      </span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                        {criticalWindowLabel}
                      </span>
                    </div>
                  </div>

                  {/* Right: Rural Outdoor Work Sun Protection Guidance */}
                  <div className="lg:col-span-8 space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60 space-y-1">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                          <ShieldCheck className="h-4 w-4 text-sky-600 shrink-0" aria-hidden="true" />
                          Bloqueador Solar y Reaplicación
                        </div>
                        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {uvTier.sunscreen}
                        </p>
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60 space-y-1">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                          <Clock className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                          Horario de Faena Rural y Pausas
                        </div>
                        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {uvTier.workSchedule}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                          <HardHat className="h-4 w-4 text-orange-600 shrink-0" aria-hidden="true" />
                          EPP Recomendado para Terreno (Menque · Rafael · Sectores Rurales)
                        </span>
                        <span className="text-[11px] font-medium text-sky-700 dark:text-sky-400">
                          Hidratación: {uvTier.hydrationNote}
                        </span>
                      </div>
                      <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-700 dark:text-slate-200">
                        {uvTier.ruralEpp.map((epp) => (
                          <li
                            key={epp}
                            className="rounded-md border border-slate-200/80 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900"
                          >
                            {epp}
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* OMS UV Scale Reference Bar */}
                    <div className="pt-1">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                        Escala OMS de Radiación UV
                      </div>
                      <div className="grid grid-cols-5 gap-1.5 text-center text-[11px]">
                        {UV_TIERS.map((t) => {
                          const isCurrent = t.key === uvTier.key;
                          return (
                            <div
                              key={t.key}
                              className={`rounded-md border px-1.5 py-1.5 transition-all ${
                                isCurrent
                                  ? `${t.badgeClasses} font-bold ring-1 ring-current`
                                  : 'border-slate-200 bg-slate-50 text-slate-500 opacity-75 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400'
                              }`}
                            >
                              <div className="font-mono font-bold tabular-nums">{t.rangeLabel}</div>
                              <div className="truncate text-[10px]">{t.shortLabel}</div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
                )}
              </div>
            );
          })()}

          {/* Recharts 24-Hour Temperature, Humidity & Wind Trend Chart */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-orange-600 dark:text-orange-400 shrink-0" aria-hidden="true" />
                  Tendencia Dinámica · Últimas {trendRange === '12h' ? '12' : '24'} Horas
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {weather.locationName} ·{' '}
                  {past24hTrend.isPastSeries
                    ? 'Registro horario observado'
                    : 'Serie horaria de referencia'}
                  {' · '}
                  <span className="font-mono tabular-nums">
                    Temp {past24hTrend.minTemp.toFixed(1)}°–{past24hTrend.maxTemp.toFixed(1)}°C (Δ{' '}
                    {past24hTrend.tempDelta24h >= 0 ? `+${past24hTrend.tempDelta24h.toFixed(1)}` : past24hTrend.tempDelta24h.toFixed(1)}°C) · HR{' '}
                    {past24hTrend.minHumidity}%–{past24hTrend.maxHumidity}%
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex rounded-md bg-slate-100 p-0.5 dark:bg-slate-800">
                  {(['12h', '24h'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setTrendRange(r)}
                      className={`rounded px-2 py-1 text-[11px] font-bold ${
                        trendRange === r
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowTempLine((v) => !v || (!showHumidityLine && !showWindLine))}
                  aria-pressed={showTempLine}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                    showTempLine
                      ? 'border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-200'
                      : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400'
                  }`}
                >
                  <span className="h-2 w-3 rounded-xs bg-orange-600 shrink-0" aria-hidden="true" />
                  Temp (°C)
                </button>
                <button
                  type="button"
                  onClick={() => setShowHumidityLine((v) => !v || (!showTempLine && !showWindLine))}
                  aria-pressed={showHumidityLine}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                    showHumidityLine
                      ? 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200'
                      : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400'
                  }`}
                >
                  <span className="h-2 w-3 rounded-xs bg-sky-600 shrink-0" aria-hidden="true" />
                  Humedad (%)
                </button>
                <button
                  type="button"
                  onClick={() => setShowWindLine((v) => !v)}
                  aria-pressed={showWindLine}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                    showWindLine
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                      : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400'
                  }`}
                >
                  <span className="h-2 w-3 rounded-xs bg-emerald-600 shrink-0" aria-hidden="true" />
                  Viento (km/h)
                </button>
                <button
                  type="button"
                  onClick={() => setCollapsedTrend((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 min-h-[34px]"
                >
                  {collapsedTrend ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            {!collapsedTrend && (past24hTrend.data.length > 0 ? (
              <div className="space-y-3">
                <div className="w-full min-w-0" style={{ height: 270 }}>
                  <ResponsiveContainer width="100%" height={270} minWidth={0}>
                    <LineChart data={past24hTrend.data} margin={{ top: 10, right: 8, left: -10, bottom: 2 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.25)" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        tickLine={false}
                        axisLine={{ stroke: 'rgba(148, 163, 184, 0.35)' }}
                        interval={2}
                      />
                      <YAxis
                        yAxisId="temp"
                        orientation="left"
                        domain={['dataMin - 2', 'dataMax + 2']}
                        tick={{ fontSize: 11, fill: '#ea580c' }}
                        tickFormatter={(v: number) => `${Math.round(v)}°`}
                        tickLine={false}
                        axisLine={false}
                        width={40}
                        hide={!showTempLine}
                      />
                      <YAxis
                        yAxisId="hum"
                        orientation="right"
                        domain={[0, 100]}
                        tick={{ fontSize: 11, fill: '#0284c7' }}
                        tickFormatter={(v: number) => `${Math.round(v)}%`}
                        tickLine={false}
                        axisLine={false}
                        width={42}
                        hide={!showHumidityLine}
                      />
                      {showHumidityLine && (
                        <ReferenceLine
                          yAxisId="hum"
                          y={30}
                          stroke="#dc2626"
                          strokeDasharray="4 4"
                          strokeOpacity={0.6}
                          label={{
                            value: '30% HR crítica',
                            position: 'insideTopRight',
                            fill: '#dc2626',
                            fontSize: 10,
                          }}
                        />
                      )}
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload || payload.length === 0) return null;
                          const row = payload[0].payload as {
                            dateLabel: string;
                            label: string;
                            temp: number;
                            humidity: number;
                            windSpeed: number;
                          };
                          return (
                            <div className="rounded-lg border border-slate-200 bg-white/95 px-3 py-2 shadow-md text-xs dark:border-slate-700 dark:bg-slate-900/95 space-y-1">
                              <div className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                                {row.dateLabel} · {row.label} h
                              </div>
                              {showTempLine && (
                                <div className="font-mono tabular-nums text-orange-700 dark:text-orange-400">
                                  Temperatura: <strong>{row.temp.toFixed(1)} °C</strong>
                                </div>
                              )}
                              {showHumidityLine && (
                                <div className="font-mono tabular-nums text-sky-700 dark:text-sky-400">
                                  Humedad Relativa: <strong>{row.humidity}%</strong>
                                </div>
                              )}
                              <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                Viento: {row.windSpeed} km/h
                              </div>
                            </div>
                          );
                        }}
                      />
                      {showTempLine && (
                        <Line
                          yAxisId="temp"
                          type="monotone"
                          dataKey="temp"
                          name="Temperatura (°C)"
                          stroke="#ea580c"
                          strokeWidth={2.4}
                          dot={{ r: 2.2, fill: '#ea580c', strokeWidth: 0 }}
                          activeDot={{ r: 5, fill: '#ea580c', stroke: '#ffffff', strokeWidth: 2 }}
                        />
                      )}
                      {showHumidityLine && (
                        <Line
                          yAxisId="hum"
                          type="monotone"
                          dataKey="humidity"
                          name="Humedad (%)"
                          stroke="#0284c7"
                          strokeWidth={2.4}
                          dot={{ r: 2.2, fill: '#0284c7', strokeWidth: 0 }}
                          activeDot={{ r: 5, fill: '#0284c7', stroke: '#ffffff', strokeWidth: 2 }}
                        />
                      )}
                      {showWindLine && (
                        <Line
                          yAxisId="hum"
                          type="monotone"
                          dataKey="windSpeed"
                          name="Viento (km/h)"
                          stroke="#059669"
                          strokeWidth={2.2}
                          strokeDasharray="4 2"
                          dot={{ r: 2, fill: '#059669', strokeWidth: 0 }}
                          activeDot={{ r: 5, fill: '#059669', stroke: '#ffffff', strokeWidth: 2 }}
                        />
                      )}
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-0.5 w-4 bg-orange-600" aria-hidden="true" />
                      Temperatura (°C, eje izquierdo)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-0.5 w-4 bg-sky-600" aria-hidden="true" />
                      Humedad Relativa (%, eje derecho)
                    </span>
                    {showWindLine && (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-0.5 w-4 border-t-2 border-dashed border-emerald-600" aria-hidden="true" />
                        Viento (km/h, escala derecha)
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-4 border-t border-dashed border-red-600" aria-hidden="true" />
                      Umbral de sequedad 30% HR
                    </span>
                  </div>
                  <span className="font-mono tabular-nums">
                    Horas secas (≤35% HR): <strong>{past24hTrend.dryHoursCount} h</strong>
                  </span>
                </div>
              </div>
            ) : (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Sin registros horarios disponibles para las últimas 24 horas.
              </p>
            ))}
          </div>

          {/* Fire Weather Index & Cross-Rule Box */}
          <div className={`rounded-xl border p-4 ${ALERT_BADGE[weather.fireWeather.riskLevel].classes}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Flame className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="text-sm font-bold">
                    Índice Meteorológico de Incendio Forestal (FWI Simplificado):{' '}
                    <span className="font-mono tabular-nums">{weather.fireWeather.fwiScore}/100</span> · {weather.fireWeather.riskLabel}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed opacity-95">
                    {weather.fireWeather.crossRuleMessage} Humedad estimada del combustible fino (pino/eucalipto):{' '}
                    <strong className="font-mono tabular-nums">{weather.fireWeather.fuelMoistureEstimate}%</strong>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onPlaySiren('incendio')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-current/25 bg-white/80 px-3 py-2 text-xs font-semibold text-slate-900 hover:bg-white dark:bg-slate-900/80 dark:text-white min-h-[38px]"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                Probar Alarma Incendio
              </button>
            </div>
          </div>

          {/* 48h Puelche ESE & Rule 30-30-30 Critical Windows Detector */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Wind className="h-4 w-4 text-orange-600 shrink-0" aria-hidden="true" />
                  Detector 48h · Viento Puelche (ESE) y Regla 30-30-30
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Vigilancia anticipada de viento cálido desde Cordillera (65°–145° ≥ 25 km/h hacia costa) y simultaneidad ≥30°C · ≤30% HR · ≥30 km/h.
                </p>
              </div>
              <span
                className={`rounded-md border px-2.5 py-1 text-xs font-bold ${
                  puelche3030Analysis.rule3030Hours.length > 0 || puelche3030Analysis.puelcheHours.length > 0
                    ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200'
                    : puelche3030Analysis.nearRule3030Hours.length > 0
                      ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                }`}
              >
                {puelche3030Analysis.rule3030Hours.length > 0
                  ? `Alerta 30-30-30 (${puelche3030Analysis.rule3030Hours.length}h)`
                  : puelche3030Analysis.puelcheHours.length > 0
                    ? `Ventana Puelche (${puelche3030Analysis.puelcheHours.length}h)`
                    : 'Sin ventanas críticas 48h'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Horas Puelche ESE (48h)</div>
                <div className="mt-1 font-mono text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {puelche3030Analysis.puelcheHours.length} h
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Horas Regla 30-30-30</div>
                <div className="mt-1 font-mono text-lg font-extrabold text-orange-700 dark:text-orange-400 tabular-nums">
                  {puelche3030Analysis.rule3030Hours.length} h{' '}
                  <span className="text-xs font-normal text-slate-500">
                    (Pre: {puelche3030Analysis.nearRule3030Hours.length}h)
                  </span>
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Extremos Temp / HR (48h)</div>
                <div className="mt-1 font-mono text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {puelche3030Analysis.maxTemp.toFixed(1)}°C · {Math.round(puelche3030Analysis.minHumidity)}% mín
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Viento / Racha Máx (48h)</div>
                <div className="mt-1 font-mono text-base font-extrabold text-sky-700 dark:text-sky-400 tabular-nums">
                  {Math.round(puelche3030Analysis.maxWind)} / {Math.round(puelche3030Analysis.maxGusts)} km/h
                </div>
              </div>
            </div>

            {puelche3030Analysis.flaggedHours.length > 0 ? (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Franjas horarias críticas detectadas ({puelche3030Analysis.horizonCount}h evaluadas):
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                  {puelche3030Analysis.flaggedHours.map((fh) => {
                    const isPuelche =
                      typeof fh.windDirection === 'number' &&
                      fh.windDirection >= 65 &&
                      fh.windDirection <= 145 &&
                      (fh.windSpeed >= 25 || fh.windGusts >= 40);
                    return (
                      <div
                        key={fh.time}
                        className="rounded-lg border border-orange-200 bg-orange-50/70 p-2.5 dark:border-orange-900/60 dark:bg-orange-950/30 space-y-1"
                      >
                        <div className="flex items-center justify-between font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                          <span>{fh.time.slice(5, 10)} {fh.time.slice(11, 16)}h</span>
                          <span className="text-[10px] text-orange-800 dark:text-orange-300">
                            {isPuelche ? 'PUELCHE ESE' : 'PRE-30-30-30'}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-700 dark:text-slate-200 tabular-nums">
                          {fh.temp.toFixed(1)}°C · {Math.round(fh.humidity)}% HR · {Math.round(fh.windSpeed)} km/h {fh.windCardinal || ''}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Evaluadas próximas {puelche3030Analysis.horizonCount} horas para {weather.locationName}: no se proyectan irrupciones de viento Puelche ESE ≥ 25 km/h ni simultaneidad crítica 30-30-30.
              </p>
            )}
          </div>

          {/* Hourly / 7-Day Forecast Table */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Pronóstico de Variables de Riesgo · {weather.locationName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{weather.sourceNote}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {forecastTab === 'hourly' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setOnlyRiskHours((v) => !v)}
                      aria-pressed={onlyRiskHours}
                      className={`rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition-colors min-h-[34px] ${
                        onlyRiskHours
                          ? 'border-orange-400 bg-orange-50 text-orange-950 dark:border-orange-700 dark:bg-orange-950/60 dark:text-orange-100'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {onlyRiskHours ? 'Solo críticas (Puelche/UV/HR)' : 'Filtrar solo críticas'}
                    </button>
                    <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                      <button
                        type="button"
                        onClick={() => setHourlyWindow('12h')}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                          hourlyWindow === '12h' ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-white' : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        12h
                      </button>
                      <button
                        type="button"
                        onClick={() => setHourlyWindow('48h')}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                          hourlyWindow === '48h' ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-white' : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        48h
                      </button>
                    </div>
                  </>
                )}
                <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setForecastTab('hourly')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold min-h-[34px] ${
                      forecastTab === 'hourly' ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-white' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Próximas Horas
                  </button>
                  <button
                    type="button"
                    onClick={() => setForecastTab('daily')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold min-h-[34px] ${
                      forecastTab === 'daily' ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-white' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Pronóstico 7 Días
                  </button>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              {forecastTab === 'hourly' ? (
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                      <th className="py-2.5 px-4">Hora</th>
                      <th className="py-2.5 px-4 text-right">Temp</th>
                      <th className="py-2.5 px-4 text-right">Humedad</th>
                      <th className="py-2.5 px-4 text-right">Viento / Racha / Dir</th>
                      <th className="py-2.5 px-4 text-right">UV</th>
                      <th className="py-2.5 px-4 text-right">Prob. Lluvia</th>
                      <th className="py-2.5 px-4">Bandera de Riesgo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {weather.hourly
                      .slice(0, hourlyWindow === '48h' ? 48 : 12)
                      .filter((h) => {
                        if (!onlyRiskHours) return true;
                        const isPuelche =
                          typeof h.windDirection === 'number' &&
                          h.windDirection >= 65 &&
                          h.windDirection <= 145 &&
                          (h.windSpeed >= 25 || h.windGusts >= 40);
                        return isPuelche || h.windGusts >= 45 || h.humidity < 30 || h.uvIndex >= 8;
                      })
                      .map((h) => {
                      const isPuelche =
                        typeof h.windDirection === 'number' &&
                        h.windDirection >= 65 &&
                        h.windDirection <= 145 &&
                        (h.windSpeed >= 25 || h.windGusts >= 40);
                      const highRisk = isPuelche || h.windGusts >= 45 || h.humidity < 30 || h.uvIndex >= 8;
                      return (
                        <tr key={h.time} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                            {hourlyWindow === '48h' ? `${h.time.slice(5, 10)} ` : ''}
                            {h.time.slice(11, 16)} h
                          </td>
                          <td className="py-2.5 px-4 text-right">{h.temp.toFixed(1)} °C</td>
                          <td className={`py-2.5 px-4 text-right ${h.humidity < 35 ? 'text-orange-600 font-bold' : ''}`}>
                            {Math.round(h.humidity)}%
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            {Math.round(h.windSpeed)} / {Math.round(h.windGusts)} km/h{' '}
                            {h.windCardinal ? <span className="text-sky-700 dark:text-sky-400">{h.windCardinal}</span> : ''}
                          </td>
                          <td className="py-2.5 px-4 text-right">{h.uvIndex.toFixed(1)}</td>
                          <td className="py-2.5 px-4 text-right">{h.precipProb}%</td>
                          <td className="py-2.5 px-4 font-sans">
                            {highRisk ? (
                              <span className="font-semibold text-orange-700 dark:text-orange-400">
                                {isPuelche
                                  ? 'Puelche ESE'
                                  : h.uvIndex >= 8
                                    ? 'Atención UV Alto'
                                    : h.windGusts >= 45
                                      ? 'Racha fuerte'
                                      : 'Sequedad'}
                              </span>
                            ) : (
                              <span className="text-slate-500">Normal</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                      <th className="py-2.5 px-4">Fecha</th>
                      <th className="py-2.5 px-4 text-right">Mín / Máx</th>
                      <th className="py-2.5 px-4 text-right">Viento Máx</th>
                      <th className="py-2.5 px-4 text-right">UV Máx</th>
                      <th className="py-2.5 px-4 text-right">Lluvia Est.</th>
                      <th className="py-2.5 px-4">Indicador</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {weather.daily.map((d) => (
                      <tr key={d.date} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 font-sans font-semibold text-slate-900 dark:text-white">{d.date}</td>
                        <td className="py-2.5 px-4 text-right">
                          {d.tempMin.toFixed(0)}° / {d.tempMax.toFixed(0)}°C
                        </td>
                        <td className="py-2.5 px-4 text-right">{Math.round(d.windMax)} km/h</td>
                        <td className="py-2.5 px-4 text-right">{d.uvMax.toFixed(1)}</td>
                        <td className="py-2.5 px-4 text-right">
                          {d.precipSum.toFixed(1)} mm ({d.precipProbMax}%)
                        </td>
                        <td className="py-2.5 px-4 font-sans">
                          {d.tempMax >= 28 || d.windMax >= 40 ? (
                            <span className="font-semibold text-orange-700 dark:text-orange-400">Vigilancia IUF/Calor</span>
                          ) : d.precipSum >= 15 ? (
                            <span className="font-semibold text-sky-700 dark:text-sky-400">Frente de lluvia</span>
                          ) : (
                            <span className="text-slate-500">Estable</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Cargando telemetría meteorológica de Open-Meteo para Menque y Tomé...
        </div>
      )}

      {/* Active Alerts + Seasonal Risk Window */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div
          id="alertas-oficiales-detalle"
          className="scroll-mt-20 lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                Alertas Oficiales y Reglas de Escalamiento
              </h3>
              {upstreamStatus && (
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        upstreamStatus.senapred === 'live' ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                      aria-hidden="true"
                    />
                    SENAPRED {upstreamStatus.senapred === 'live' ? 'en vivo' : 'caché'}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        upstreamStatus.catBiobio === 'live' ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                      aria-hidden="true"
                    />
                    CAT Biobío {upstreamStatus.catBiobio === 'live' ? 'en vivo' : 'caché'}
                  </span>
                  <span>· Vigía cada 60s</span>
                  {lastAgencySyncAt && (
                    <span className="font-mono tabular-nums">
                      ({new Date(lastAgencySyncAt).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })})
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onChangeSyncInterval && (
                <div
                  className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-900"
                  role="group"
                  aria-label="Frecuencia de actualización de alertas y sismos"
                >
                  {([15, 30] as const).map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => onChangeSyncInterval(mins)}
                      aria-pressed={syncIntervalMinutes === mins}
                      className={`rounded-md px-2 py-1 font-mono text-[11px] font-bold transition-colors whitespace-nowrap min-h-[30px] ${
                        syncIntervalMinutes === mins
                          ? 'bg-slate-900 text-white dark:bg-sky-600'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      Auto {mins}m
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => onPlaySiren('tsunami')}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 min-h-[34px]"
              >
                Sirena Tsunami
              </button>
              <button
                type="button"
                onClick={() => onPlaySiren('sismo')}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 min-h-[34px]"
              >
                Tono Sismo/SAE
              </button>
            </div>
          </div>

          {pushState && <PushRedAlertBanner push={pushState} compact />}

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar alertas oficiales por categoría">
            {(
              [
                ['todas', `Todas (${alerts.length})`],
                ['altas', 'Naranja / Roja'],
                ['incendio', 'Incendio / Viento'],
                ['costero', 'Sismo / Tsunami'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setAlertTabFilter(k)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  alertTabFilter === k
                    ? 'bg-slate-900 text-white dark:bg-sky-600'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {filteredWeatherAlerts.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                No hay alertas activas para esta categoría.
              </div>
            ) : (
              filteredWeatherAlerts.map((al) => (
                <div key={al.id} className={`rounded-lg border p-3.5 ${ALERT_BADGE[al.level].classes}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                    <span>
                      {al.source} · {al.sector}
                    </span>
                    <div className="flex items-center gap-2">
                      <span>{ALERT_BADGE[al.level].label}</span>
                      {isSpeechSupported() && (
                        <button
                          type="button"
                          onClick={() => {
                            const sid = `weather-alert-${al.id}`;
                            if (speakingId === sid) {
                              stopSpeechAlert();
                            } else {
                              speakAlertText(
                                sid,
                                `Alerta ${al.source}, nivel ${al.level}, sector ${al.sector}. ${al.title}. ${al.description}. Acción: ${al.actionRequired}`
                              );
                            }
                          }}
                          aria-pressed={speakingId === `weather-alert-${al.id}`}
                          aria-label={`Escuchar alerta ${al.title}`}
                          className="inline-flex items-center gap-1 rounded border border-current/25 bg-white/75 px-2 py-0.5 text-[11px] font-bold hover:bg-white dark:bg-slate-900/75"
                        >
                          {speakingId === `weather-alert-${al.id}` ? (
                            <Square className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <Megaphone className="h-3 w-3" aria-hidden="true" />
                          )}
                          {speakingId === `weather-alert-${al.id}` ? 'Detener' : 'Escuchar'}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="mt-1 text-sm font-bold">{al.title}</div>
                  <p className="mt-1 text-xs leading-relaxed opacity-90">{al.description}</p>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <p className="font-semibold">Acción: {al.actionRequired}</p>
                    {al.officialUrl && al.officialUrl.startsWith('https://') && (
                      <a
                        href={al.officialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold underline hover:opacity-80"
                      >
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        Ver ficha oficial
                      </a>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Seasonal Module */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Compass className="h-4 w-4 text-sky-600" aria-hidden="true" />
              Ventana Estacional de Amenazas
            </h3>
            <span className="text-xs font-medium text-sky-700 dark:text-sky-400">Estación actual</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {SEASON_PROFILES.map((sp) => (
              <button
                key={sp.id}
                type="button"
                onClick={() => setSelectedSeasonId(sp.id)}
                className={`rounded-lg px-2.5 py-2 text-xs font-semibold min-h-[38px] ${
                  selectedSeasonId === sp.id
                    ? 'bg-slate-900 text-white dark:bg-sky-600'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {sp.id === 'otono' ? 'Otoño' : sp.id.charAt(0).toUpperCase() + sp.id.slice(1)}
                {sp.id === currentSeasonId ? ' •' : ''}
              </button>
            ))}
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="font-bold text-sm text-slate-900 dark:text-white">{activeSeason.name}</div>
              <div className="text-slate-500">{activeSeason.months}</div>
            </div>
            <div>
              <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">Amenazas priorizadas:</div>
              <ul className="space-y-1 list-disc pl-4 text-slate-600 dark:text-slate-300">
                {activeSeason.prioritizedHazards.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              <div className="font-semibold text-slate-900 dark:text-white">Riesgo Permanente Todo el Año:</div>
              <div className="text-slate-600 dark:text-slate-300 mt-0.5">{activeSeason.permanentHazards.join(' · ')}</div>
              <div className="mt-2 font-semibold text-slate-900 dark:text-white">Foco Menque–Tomé:</div>
              <div className="text-slate-600 dark:text-slate-300 mt-0.5">{activeSeason.menqueFocus}</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
