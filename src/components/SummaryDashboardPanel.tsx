import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Eye,
  EyeOff,
  FileText,
  Flame,
  LayoutGrid,
  MapPin,
  Megaphone,
  Mountain,
  Navigation,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Users,
  Volume2,
  Waves,
  X,
} from 'lucide-react';
import { isSpeechSupported, speakAlertText, stopSpeechAlert, subscribeSpeechState } from '../utils/speechAlert';
import { evaluatePointRisk, SECTOR_PRESETS } from '../data/tomeMenqueGeoJson';
import type {
  ActiveAlert,
  AgencyFeedStatus,
  AlertLevel,
  CommunityReport,
  EarthquakeEvent,
  HazardType,
  LiveGpsSnapshot,
  RoadCorridorState,
  SafeCheckinRecord,
  SeismicThresholdMag,
  ThermalAnomaly,
  VolcanoStatus,
  WeatherLocationId,
  WeatherTelemetry,
} from '../types/gird';

export type DashboardTargetView =
  | 'resumen'
  | 'sismologia'
  | 'incendios'
  | 'mapa'
  | 'clima'
  | 'bomberos'
  | 'guias'
  | 'comunidad'
  | 'arquitectura';

interface SummaryDashboardPanelProps {
  weatherLocation: WeatherLocationId;
  onChangeWeatherLocation: (loc: WeatherLocationId) => void;
  selectedLocation: [number, number];
  onSelectLocation: (coords: [number, number]) => void;
  weather: WeatherTelemetry | null;
  gpsPosition?: LiveGpsSnapshot | null;
  gpsTrackingState?: 'detecting' | 'active' | 'denied' | 'unavailable';
  onRefreshWeatherAndGps?: () => void;
  alerts: ActiveAlert[];
  earthquakes: EarthquakeEvent[];
  volcanoes: VolcanoStatus[];
  thermalAnomalies: ThermalAnomaly[];
  reports: CommunityReport[];
  roadStatuses?: RoadCorridorState[];
  upstreamStatus?: AgencyFeedStatus;
  checkins?: SafeCheckinRecord[];
  pendingOfflineCount?: number;
  seismicThresholdMag?: SeismicThresholdMag;
  onRefresh: () => void;
  isRefreshing: boolean;
  onNavigate: (view: DashboardTargetView) => void;
  onPlaySiren: (hazard: HazardType) => void;
  onOpenDailyBriefing?: () => void;
}

type WidgetId = 'operacion_actual' | 'pulso_territorial' | 'modulos_riesgo';

interface WidgetConfig {
  order: WidgetId[];
  collapsed: Record<WidgetId, boolean>;
  hidden: WidgetId[];
}

const LAYOUT_STORAGE_KEY = 'gird_summary_panel_layout_v1';

const DEFAULT_WIDGET_CONFIG: WidgetConfig = {
  order: ['operacion_actual', 'pulso_territorial', 'modulos_riesgo'],
  collapsed: {
    operacion_actual: false,
    pulso_territorial: false,
    modulos_riesgo: false,
  },
  hidden: [],
};

const WIDGET_LABELS: Record<WidgetId, string> = {
  operacion_actual: 'Alertas Activas y Exposición Territorial',
  pulso_territorial: 'Pulso Territorial en Tiempo Real',
  modulos_riesgo: 'Ventanas de Sismología e Incendios IUF',
};

const LEVEL_RANK: Record<AlertLevel, number> = {
  verde: 0,
  amarillo: 1,
  naranja: 2,
  rojo: 3,
};

const LEVEL_TEXT: Record<AlertLevel, { label: string; colorClass: string }> = {
  verde: { label: 'Verde · Normal', colorClass: 'text-emerald-700 dark:text-emerald-400' },
  amarillo: { label: 'Amarillo · Precaución', colorClass: 'text-amber-700 dark:text-amber-400' },
  naranja: { label: 'Naranja · Alerta Alta', colorClass: 'text-orange-700 dark:text-orange-400' },
  rojo: { label: 'Rojo · Crítico', colorClass: 'text-red-700 dark:text-red-400' },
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

interface LiveFeedEntry {
  id: string;
  category: 'sismos' | 'fuego' | 'vecinos' | 'alerta';
  timestamp: string;
  sourceLabel: string;
  title: string;
  subtitle: string;
  severityClass: string;
  targetView: DashboardTargetView;
  coords?: [number, number];
}

export const SummaryDashboardPanel: React.FC<SummaryDashboardPanelProps> = ({
  weatherLocation,
  onChangeWeatherLocation,
  selectedLocation,
  onSelectLocation,
  weather,
  gpsPosition,
  gpsTrackingState,
  onRefreshWeatherAndGps,
  alerts,
  earthquakes,
  volcanoes,
  thermalAnomalies,
  reports,
  roadStatuses = [],
  upstreamStatus,
  checkins = [],
  pendingOfflineCount = 0,
  seismicThresholdMag = 4,
  onRefresh,
  isRefreshing,
  onNavigate,
  onPlaySiren,
  onOpenDailyBriefing,
}) => {
  const [alertFilter, setAlertFilter] = useState<'todos' | 'urgentes' | 'focos'>('todos');
  const [alertSearch, setAlertSearch] = useState('');
  const [expandedAlertId, setExpandedAlertId] = useState<string | null>(null);
  const [feedFilter, setFeedFilter] = useState<'todo' | 'sismos' | 'fuego' | 'vecinos'>('todo');
  const [autoRotateSectors, setAutoRotateSectors] = useState(false);
  const [customizeMode, setCustomizeMode] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  useEffect(() => subscribeSpeechState(setSpeakingId), []);
  const [widgetConfig, setWidgetConfig] = useState<WidgetConfig>(() => {
    try {
      const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<WidgetConfig>;
        const validOrder = Array.isArray(parsed.order)
          ? parsed.order.filter((id): id is WidgetId =>
              id === 'operacion_actual' || id === 'pulso_territorial' || id === 'modulos_riesgo'
            )
          : [];
        const fullOrder: WidgetId[] = [
          ...validOrder,
          ...DEFAULT_WIDGET_CONFIG.order.filter((id) => !validOrder.includes(id)),
        ];
        return {
          order: fullOrder,
          collapsed: {
            ...DEFAULT_WIDGET_CONFIG.collapsed,
            ...(parsed.collapsed || {}),
          },
          hidden: Array.isArray(parsed.hidden)
            ? parsed.hidden.filter((id): id is WidgetId =>
                id === 'operacion_actual' || id === 'pulso_territorial' || id === 'modulos_riesgo'
              )
            : [],
        };
      }
    } catch {
      // Ignore storage error
    }
    return DEFAULT_WIDGET_CONFIG;
  });

  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(widgetConfig));
    } catch {
      // Ignore storage error
    }
  }, [widgetConfig]);

  // Auto-Patrol mode: rotates Menque Rural <-> Tomé Centro every 12 seconds when activated
  useEffect(() => {
    if (!autoRotateSectors) return;
    const timer = window.setInterval(() => {
      if (weatherLocation === 'menque') {
        onChangeWeatherLocation('tome');
        onSelectLocation([-36.6176, -72.9569]);
      } else {
        onChangeWeatherLocation('menque');
        onSelectLocation([-36.5085, -72.9275]);
      }
    }, 12000);
    return () => window.clearInterval(timer);
  }, [autoRotateSectors, weatherLocation, onChangeWeatherLocation, onSelectLocation]);

  const toggleCollapse = (id: WidgetId) => {
    setWidgetConfig((prev) => ({
      ...prev,
      collapsed: {
        ...prev.collapsed,
        [id]: !prev.collapsed[id],
      },
    }));
  };

  const toggleHide = (id: WidgetId) => {
    setWidgetConfig((prev) => {
      const exists = prev.hidden.includes(id);
      return {
        ...prev,
        hidden: exists ? prev.hidden.filter((h) => h !== id) : [...prev.hidden, id],
      };
    });
  };

  const moveWidget = (id: WidgetId, dir: -1 | 1) => {
    setWidgetConfig((prev) => {
      const idx = prev.order.indexOf(id);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.order.length) return prev;
      const nextOrder = [...prev.order];
      const [moved] = nextOrder.splice(idx, 1);
      nextOrder.splice(nextIdx, 0, moved);
      return { ...prev, order: nextOrder };
    });
  };

  const resetWidgetLayout = () => {
    setWidgetConfig(DEFAULT_WIDGET_CONFIG);
  };

  const sortedAlerts = useMemo(() => {
    const q = alertSearch.trim().toLowerCase();
    const base = [...alerts].sort((a, b) => LEVEL_RANK[b.level] - LEVEL_RANK[a.level]);
    return base.filter((a) => {
      if (alertFilter === 'urgentes' && a.level !== 'rojo' && a.level !== 'naranja') return false;
      if (alertFilter === 'focos' && a.hazard !== 'incendio' && a.hazard !== 'tsunami' && a.hazard !== 'sismo') {
        return false;
      }
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.sector.toLowerCase().includes(q) ||
        a.source.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q)
      );
    });
  }, [alerts, alertFilter, alertSearch]);

  const urgentAlertCount = useMemo(
    () => alerts.filter((a) => a.level === 'rojo' || a.level === 'naranja').length,
    [alerts]
  );

  const activeThermalCount = useMemo(
    () => thermalAnomalies.filter((t) => t.status === 'activo').length,
    [thermalAnomalies]
  );

  const unresolvedReportCount = useMemo(
    () => reports.filter((r) => r.status !== 'resuelto').length,
    [reports]
  );

  const disruptedRoadsCount = useMemo(
    () => roadStatuses.filter((r) => r.status !== 'despejada').length,
    [roadStatuses]
  );

  const fwiScore = weather?.fireWeather.fwiScore ?? 0;
  const fwiLevel = weather?.fireWeather.riskLevel ?? 'amarillo';
  const currentUv = weather?.current.uvIndex ?? 6;
  const pointRisk = useMemo(
    () => evaluatePointRisk(selectedLocation[0], selectedLocation[1], fwiLevel, currentUv),
    [selectedLocation, fwiLevel, currentUv]
  );

  const walkingMinutesEstimate = Math.max(
    1,
    Math.ceil((pointRisk.distanceToSafeZoneM * 1.28) / ((4.5 * 1000) / 60))
  );

  const latestQuake = earthquakes[0] || null;
  const quakesOver4Count = useMemo(
    () => earthquakes.filter((q) => q.magnitude > 4.0).length,
    [earthquakes]
  );
  const topVolcano = volcanoes[0] || null;

  const fwiColorClass =
    fwiLevel === 'rojo'
      ? 'text-red-700 dark:text-red-400'
      : fwiLevel === 'naranja'
        ? 'text-orange-700 dark:text-orange-400'
        : fwiLevel === 'amarillo'
          ? 'text-amber-700 dark:text-amber-300'
          : 'text-emerald-700 dark:text-emerald-400';

  const fwiBarBgClass =
    fwiLevel === 'rojo'
      ? 'bg-red-600'
      : fwiLevel === 'naranja'
        ? 'bg-orange-500'
        : fwiLevel === 'amarillo'
          ? 'bg-amber-500'
          : 'bg-emerald-500';

  // Live merged territorial feed
  const liveFeedEntries = useMemo<LiveFeedEntry[]>(() => {
    const items: LiveFeedEntry[] = [];

    for (const eq of earthquakes.slice(0, 6)) {
      items.push({
        id: `eq-${eq.id}`,
        category: 'sismos',
        timestamp: eq.time,
        sourceLabel: `${eq.source} · M${eq.magnitude.toFixed(1)}`,
        title: eq.place,
        subtitle: `A ${eq.distanceToMenqueKm} km de Menque · Prof. ${eq.depthKm} km`,
        severityClass:
          eq.magnitude >= 5.0
            ? 'text-red-700 dark:text-red-400'
            : eq.magnitude >= 4.0
              ? 'text-amber-700 dark:text-amber-400'
              : 'text-sky-700 dark:text-sky-400',
        targetView: 'sismologia',
        coords: [eq.lat, eq.lon],
      });
    }

    const shownQuakeIds = new Set(earthquakes.slice(0, 6).map((eq) => eq.id));
    for (const al of alerts.slice(0, 6)) {
      const eqAlertId = al.id.startsWith('al-eq-m4-')
        ? al.id.slice('al-eq-m4-'.length)
        : al.id.startsWith('al-eq-')
          ? al.id.slice('al-eq-'.length)
          : null;
      if (eqAlertId && shownQuakeIds.has(eqAlertId)) continue;
      items.push({
        id: `al-${al.id}`,
        category: al.hazard === 'incendio' || al.hazard === 'tornado' ? 'fuego' : 'alerta',
        timestamp: al.issuedAt,
        sourceLabel: `${al.source} · ${al.sector}`,
        title: al.title,
        subtitle: al.actionRequired,
        severityClass: LEVEL_TEXT[al.level].colorClass,
        targetView: al.hazard === 'incendio' ? 'incendios' : 'clima',
      });
    }

    for (const rep of reports.slice(0, 6)) {
      items.push({
        id: `rep-${rep.id}`,
        category: rep.type === 'humo' ? 'fuego' : 'vecinos',
        timestamp: rep.createdAt,
        sourceLabel: `Reporte Vecinal · ${rep.sector}`,
        title: rep.title,
        subtitle: `${rep.reporterName} · Estado: ${rep.status}`,
        severityClass:
          rep.status === 'resuelto'
            ? 'text-emerald-700 dark:text-emerald-400'
            : 'text-orange-700 dark:text-orange-400',
        targetView: 'comunidad',
        coords: [rep.lat, rep.lon],
      });
    }

    for (const chk of checkins.slice(0, 6)) {
      items.push({
        id: `chk-${chk.id}`,
        category: 'vecinos',
        timestamp: chk.createdAt,
        sourceLabel: `Check-in Familiar · ${chk.sector}`,
        title: `${chk.familyName} (${chk.peopleCount} pers.)`,
        subtitle:
          chk.status === 'necesita_apoyo'
            ? `Solicita apoyo: ${chk.note || 'Asistencia requerida'}`
            : chk.note || 'Reporta estar a salvo',
        severityClass:
          chk.status === 'necesita_apoyo'
            ? 'text-red-700 dark:text-red-400'
            : 'text-emerald-700 dark:text-emerald-400',
        targetView: 'comunidad',
        coords: chk.lat && chk.lon ? [chk.lat, chk.lon] : undefined,
      });
    }

    const seenFeedIds = new Set<string>();
    return items
      .filter((item) => {
        if (seenFeedIds.has(item.id)) return false;
        seenFeedIds.add(item.id);
        return true;
      })
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .filter((entry) => {
        if (feedFilter === 'todo') return true;
        if (feedFilter === 'sismos') return entry.category === 'sismos';
        if (feedFilter === 'fuego') return entry.category === 'fuego' || entry.category === 'alerta';
        return entry.category === 'vecinos';
      })
      .slice(0, 8);
  }, [earthquakes, alerts, reports, checkins, feedFilter]);

  const renderWidgetHeaderControls = (id: WidgetId, idx: number, visibleList: WidgetId[]) => (
    <div className="flex items-center gap-1 shrink-0">
      {customizeMode && (
        <>
          <button
            type="button"
            onClick={() => moveWidget(id, -1)}
            disabled={idx === 0}
            title="Subir panel"
            aria-label={`Subir ${WIDGET_LABELS[id]}`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => moveWidget(id, 1)}
            disabled={idx === visibleList.length - 1}
            title="Bajar panel"
            aria-label={`Bajar ${WIDGET_LABELS[id]}`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => toggleHide(id)}
            title="Ocultar panel"
            aria-label={`Ocultar ${WIDGET_LABELS[id]}`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-red-50 hover:text-red-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </>
      )}
      <button
        type="button"
        onClick={() => toggleCollapse(id)}
        aria-expanded={!widgetConfig.collapsed[id]}
        title={widgetConfig.collapsed[id] ? 'Expandir panel' : 'Minimizar panel'}
        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 min-h-[28px]"
      >
        {widgetConfig.collapsed[id] ? (
          <>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            Expandir
          </>
        ) : (
          <>
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            Minimizar
          </>
        )}
      </button>
    </div>
  );

  const visibleWidgets = widgetConfig.order.filter((id) => !widgetConfig.hidden.includes(id));

  return (
    <section className="space-y-5" aria-label="Panel de Resumen Operativo GIRD Tomé–Menque">
      {/* Control Header Strip */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
              Resumen Operativo ·{' '}
              {weatherLocation === 'gps'
                ? weather?.locationName || 'Mi Ubicación GPS'
                : weatherLocation === 'menque'
                  ? 'Menque Rural'
                  : 'Tomé Centro'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Clima en tiempo real (60s) ·{' '}
              {gpsPosition
                ? `GPS activo (${gpsPosition.lat.toFixed(4)}, ${gpsPosition.lon.toFixed(4)} · ±${gpsPosition.accuracyM} m)`
                : gpsTrackingState === 'denied'
                  ? 'GPS sin permiso en navegador; usando estación base'
                  : 'Detectando señal GPS del dispositivo...'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800" role="group" aria-label="Seleccionar ubicación de monitoreo">
              <button
                type="button"
                onClick={() => {
                  setAutoRotateSectors(false);
                  onChangeWeatherLocation('menque');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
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
                  setAutoRotateSectors(false);
                  onChangeWeatherLocation('tome');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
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
                  setAutoRotateSectors(false);
                  onChangeWeatherLocation('gps');
                }}
                className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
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
              onClick={() => setAutoRotateSectors((v) => !v)}
              aria-pressed={autoRotateSectors}
              title="Alterna automáticamente cada 12s entre estación Menque y Tomé"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                autoRotateSectors
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-100'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              {autoRotateSectors ? (
                <Pause className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              )}
              {autoRotateSectors ? 'Rotando (12s)' : 'Patrulla Auto'}
            </button>

            <button
              type="button"
              onClick={() => setCustomizeMode((v) => !v)}
              aria-pressed={customizeMode}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                customizeMode
                  ? 'border-sky-500 bg-sky-50 text-sky-900 dark:border-sky-600 dark:bg-sky-950/60 dark:text-sky-100'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              {customizeMode ? 'Listo' : 'Personalizar'}
            </button>

            <button
              type="button"
              onClick={onRefreshWeatherAndGps ?? onRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              {isRefreshing ? 'Sincronizando...' : 'Clima + GPS'}
            </button>

            {onOpenDailyBriefing && (
              <button
                type="button"
                onClick={onOpenDailyBriefing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3.5 py-2 text-xs font-bold text-sky-900 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-100 whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Parte del Día
              </button>
            )}

            {isSpeechSupported() && (
              <button
                type="button"
                onClick={() => {
                  const sid = 'summary-briefing';
                  if (speakingId === sid) {
                    stopSpeechAlert();
                  } else {
                    const topAlert = sortedAlerts[0];
                    const weatherText = weather
                      ? `Temperatura ${weather.current.temperature.toFixed(1)} grados, humedad ${Math.round(weather.current.humidity)} por ciento, viento ${Math.round(weather.current.windSpeed)} kilómetros por hora.`
                      : '';
                    const alertText = topAlert
                      ? `Alerta principal ${topAlert.source} nivel ${topAlert.level}: ${topAlert.title}. ${topAlert.actionRequired}`
                      : 'Sin alertas críticas activas.';
                    speakAlertText(
                      sid,
                      `Resumen operativo GIRD Tomé y Menque para ${pointRisk.nearestSector}. Zona segura más cercana ${pointRisk.nearestSafeZoneName} a ${pointRisk.distanceToSafeZoneM} metros. ${weatherText} ${alertText}`
                    );
                  }
                }}
                aria-pressed={speakingId === 'summary-briefing'}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px] ${
                  speakingId === 'summary-briefing'
                    ? 'border-amber-500 bg-amber-50 text-amber-950 dark:border-amber-600 dark:bg-amber-950/60 dark:text-amber-100'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                {speakingId === 'summary-briefing' ? (
                  <Square className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                ) : (
                  <Megaphone className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                )}
                {speakingId === 'summary-briefing' ? 'Detener voz' : 'Escuchar parte'}
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('mapa')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 hover:shadow-sm dark:bg-sky-600 dark:hover:bg-sky-500 whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              Abrir Mapa
            </button>
          </div>
        </div>

        {/* Dynamic Customize Toolbar when active */}
        {customizeMode && (
          <div className="gird-panel-enter flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2 text-xs dark:border-sky-900/60 dark:bg-sky-950/30">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-sky-950 dark:text-sky-100 inline-flex items-center gap-1.5">
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                Modo edición de paneles:
              </span>
              {widgetConfig.hidden.length > 0 ? (
                widgetConfig.hidden.map((hid) => (
                  <button
                    key={hid}
                    type="button"
                    onClick={() => toggleHide(hid)}
                    className="inline-flex items-center gap-1 rounded-md border border-sky-300 bg-white px-2 py-1 text-[11px] font-semibold text-sky-900 hover:bg-sky-100 dark:border-sky-800 dark:bg-slate-900 dark:text-sky-200"
                  >
                    <Eye className="h-3 w-3" aria-hidden="true" />
                    Mostrar {WIDGET_LABELS[hid]}
                  </button>
                ))
              ) : (
                <span className="text-sky-800 dark:text-sky-300">
                  Use las flechas ↑ ↓ en cada bloque para reordenar o el ícono de ojo para ocultar.
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={resetWidgetLayout}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Restaurar orden
            </button>
          </div>
        )}
      </div>

      {/* Dedicated Module Launchers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Accesos directos a ventanas especializadas">
        <button
          type="button"
          onClick={() => onNavigate('sismologia')}
          className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-4 py-3 text-left hover:border-amber-400 hover:-translate-y-0.5 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-amber-500 min-h-[48px]"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Activity className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
              Sismología (&gt;{seismicThresholdMag}°)
            </span>
          </span>
          <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('incendios')}
          className="flex items-center justify-between gap-2 rounded-xl border border-orange-200 bg-white px-4 py-3 text-left hover:border-orange-400 hover:-translate-y-0.5 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-orange-500 min-h-[48px]"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Flame className="h-4 w-4 text-orange-600 shrink-0" aria-hidden="true" />
            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">Incendios Forestales</span>
          </span>
          <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('mapa')}
          className={`flex items-center justify-between gap-2 rounded-xl border bg-white px-4 py-3 text-left hover:-translate-y-0.5 hover:shadow-sm dark:bg-slate-900 min-h-[48px] ${
            disruptedRoadsCount > 0
              ? 'border-amber-400 hover:border-amber-500 dark:border-amber-700'
              : 'border-slate-200 hover:border-sky-400 dark:border-slate-800 dark:hover:border-sky-500'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Navigation className={`h-4 w-4 shrink-0 ${disruptedRoadsCount > 0 ? 'text-amber-600' : 'text-sky-600'}`} aria-hidden="true" />
            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
              {disruptedRoadsCount > 0
                ? `Rutas (${disruptedRoadsCount} con alerta)`
                : 'Mapa y Rutas Despejadas'}
            </span>
          </span>
          <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('comunidad')}
          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left hover:border-emerald-400 hover:-translate-y-0.5 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-500 min-h-[48px]"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Users className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
              Red Vecinal ({checkins.length} check-ins)
            </span>
          </span>
          <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
        </button>
      </div>

      {/* Modular Reorderable & Collapsible Sections */}
      {visibleWidgets.map((widgetId, idx) => {
        if (widgetId === 'operacion_actual') {
          const isCollapsed = widgetConfig.collapsed.operacion_actual;
          return (
            <div key={widgetId} className="space-y-3">
              {isCollapsed ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                      {WIDGET_LABELS[widgetId]}
                    </span>
                    <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {urgentAlertCount} alta/crítica · {pointRisk.nearestSector} ({pointRisk.distanceToSafeZoneM} m a zona segura)
                    </span>
                  </div>
                  {renderWidgetHeaderControls(widgetId, idx, visibleWidgets)}
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                  <article className="lg:col-span-7 min-w-0 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                            Estados Urgentes y Alertas Activas
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-mono tabular-nums font-semibold">{urgentAlertCount}</span> alta/crítica ·{' '}
                            <span className="font-mono tabular-nums font-semibold">{activeThermalCount}</span> foco térmico ·{' '}
                            <span className="font-mono tabular-nums font-semibold">{unresolvedReportCount}</span> reporte abierto
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800" role="group" aria-label="Filtrar alertas">
                            {(
                              [
                                ['todos', 'Todas'],
                                ['urgentes', 'Naranja/Roja'],
                                ['focos', 'Fuego/Tsunami'],
                              ] as const
                            ).map(([key, label]) => (
                              <button
                                key={key}
                                type="button"
                                onClick={() => setAlertFilter(key)}
                                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[32px] ${
                                  alertFilter === key
                                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          {renderWidgetHeaderControls(widgetId, idx, visibleWidgets)}
                        </div>
                      </div>

                      {/* Real-time live search over alerts */}
                      <div className="relative">
                        <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                        <input
                          type="search"
                          value={alertSearch}
                          onChange={(e) => setAlertSearch(e.target.value)}
                          placeholder="Filtrar alertas en vivo por sector, organismo (SENAPRED, SHOA) o palabra..."
                          aria-label="Buscar alertas activas"
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-8 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-white min-h-[36px]"
                        />
                        {alertSearch && (
                          <button
                            type="button"
                            onClick={() => setAlertSearch('')}
                            aria-label="Limpiar búsqueda"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="divide-y divide-slate-100 dark:divide-slate-800 flex-1">
                      {sortedAlerts.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-8 text-center space-y-2">
                          <CheckCircle2 className="h-7 w-7 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                            Sin alertas para el criterio actual
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            El monitoreo continuo (SENAPRED{upstreamStatus?.senapred === 'live' ? ' en vivo' : ''}, CAT Biobío{upstreamStatus?.catBiobio === 'live' ? ' en vivo' : ''}, SHOA, CONAF y CSN) permanece activo.
                          </p>
                          {(alertFilter !== 'todos' || alertSearch) && (
                            <button
                              type="button"
                              onClick={() => {
                                setAlertFilter('todos');
                                setAlertSearch('');
                              }}
                              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 min-h-[36px]"
                            >
                              Restablecer filtro
                            </button>
                          )}
                        </div>
                      ) : (
                        sortedAlerts.slice(0, 5).map((alert) => {
                          const isExpanded = expandedAlertId === alert.id;
                          const isRedAlert = alert.level === 'rojo';
                          const levelStyle = LEVEL_TEXT[alert.level];
                          return (
                            <div
                              key={alert.id}
                              className={
                                isRedAlert
                                  ? 'gird-alert-rojo-pulse my-2 rounded-lg border-2 border-red-500 bg-red-50/90 px-3 py-2.5 dark:border-red-600 dark:bg-red-950/55'
                                  : 'py-3 first:pt-1 last:pb-1'
                              }
                            >
                              <button
                                type="button"
                                onClick={() => setExpandedAlertId(isExpanded ? null : alert.id)}
                                aria-expanded={isExpanded}
                                className="w-full text-left flex items-start justify-between gap-3 group"
                              >
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                                    {isRedAlert && (
                                      <span className="relative inline-flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-80" />
                                        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-600" />
                                      </span>
                                    )}
                                    <span className={`font-bold ${levelStyle.colorClass}`}>{levelStyle.label}</span>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-semibold text-slate-700 dark:text-slate-300">{alert.source}</span>
                                    <span aria-hidden="true">·</span>
                                    <span>{alert.sector}</span>
                                  </div>
                                  <div className="text-sm font-semibold text-slate-900 dark:text-white group-hover:text-sky-700 dark:group-hover:text-sky-400 transition-colors">
                                    {alert.title}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0 pt-1">
                                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                                    {formatRelativeTimeEs(alert.issuedAt)}
                                  </span>
                                  {isExpanded ? (
                                    <ChevronUp className="h-4 w-4 text-slate-400" aria-hidden="true" />
                                  ) : (
                                    <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
                                  )}
                                </div>
                              </button>

                              {isExpanded && (
                                <div className="gird-panel-enter mt-2.5 space-y-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{alert.description}</p>
                                  <p className="font-semibold text-slate-900 dark:text-white">
                                    Acción recomendada: <span className="font-normal">{alert.actionRequired}</span>
                                  </p>
                                  <div className="flex flex-wrap items-center gap-2 pt-1">
                                    <button
                                      type="button"
                                      onClick={() => onPlaySiren(alert.hazard)}
                                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 min-h-[34px]"
                                    >
                                      <Volume2 className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                                      Probar Sirena
                                    </button>
                                    {isSpeechSupported() && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const sid = `summary-alert-${alert.id}`;
                                          if (speakingId === sid) {
                                            stopSpeechAlert();
                                          } else {
                                            speakAlertText(
                                              sid,
                                              `Alerta ${alert.source} nivel ${alert.level} para ${alert.sector}. ${alert.title}. ${alert.description}. Acción recomendada: ${alert.actionRequired}`
                                            );
                                          }
                                        }}
                                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 min-h-[34px]"
                                      >
                                        {speakingId === `summary-alert-${alert.id}` ? (
                                          <Square className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                                        ) : (
                                          <Megaphone className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                                        )}
                                        {speakingId === `summary-alert-${alert.id}` ? 'Detener voz' : 'Escuchar'}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => onNavigate('guias')}
                                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 min-h-[34px]"
                                    >
                                      Ver Protocolo de Evacuación
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">
                        Toque cualquier alerta para desplegar acciones SENAPRED/SHOA.
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('clima')}
                        className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:text-sky-800 dark:text-sky-400 whitespace-nowrap shrink-0"
                      >
                        Todas las alertas
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </article>

                  {/* Territorial Exposure Card */}
                  <article className="lg:col-span-5 min-w-0 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                    <div className="space-y-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                            <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                            Exposición · {pointRisk.nearestSector}
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {selectedLocation[0].toFixed(4)}, {selectedLocation[1].toFixed(4)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigate('mapa')}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-800 dark:text-sky-400 whitespace-nowrap"
                        >
                          <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                          Simular Evacuación
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {SECTOR_PRESETS.slice(0, 6).map((sec) => {
                          const active =
                            Math.abs(sec.lat - selectedLocation[0]) < 0.004 &&
                            Math.abs(sec.lon - selectedLocation[1]) < 0.004;
                          return (
                            <button
                              key={sec.id}
                              type="button"
                              onClick={() => {
                                setAutoRotateSectors(false);
                                onSelectLocation([sec.lat, sec.lon]);
                                if (sec.id === 'tome' || sec.id === 'cocholgue' || sec.id === 'rafael') {
                                  onChangeWeatherLocation('tome');
                                } else {
                                  onChangeWeatherLocation('menque');
                                }
                              }}
                              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[32px] ${
                                active
                                  ? 'bg-slate-900 text-white dark:bg-sky-600'
                                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                              }`}
                            >
                              {sec.name.split(' (')[0]}
                            </button>
                          );
                        })}
                      </div>

                      {/* Animated FWI dynamic bar */}
                      <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            Índice de Peligro FWI (
                            {weatherLocation === 'gps'
                              ? weather?.locationName || 'Mi GPS'
                              : weatherLocation === 'menque'
                                ? 'Menque'
                                : 'Tomé'}
                            )
                          </span>
                          <span className={`font-mono font-extrabold tabular-nums ${fwiColorClass}`}>
                            {weather ? `${fwiScore}/100` : '—'}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className={`h-full w-full gird-meter-bar rounded-full ${fwiBarBgClass}`}
                            style={{ transform: `scaleX(${Math.max(0.04, Math.min(1, fwiScore / 100))})` }}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-slate-100 pt-3 dark:border-slate-800 text-xs">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                            <Waves className="h-3.5 w-3.5 text-red-600 shrink-0" aria-hidden="true" />
                            Zona Tsunami (SHOA)
                          </div>
                          <p className="text-slate-600 dark:text-slate-300">
                            {pointRisk.insideZait ? `Dentro de ${pointRisk.zaitZoneName}` : 'Fuera de cota inundable (>30 m)'}
                          </p>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                            <Flame className="h-3.5 w-3.5 text-orange-600 shrink-0" aria-hidden="true" />
                            Interfaz Forestal (IUF)
                          </div>
                          <p className="text-slate-600 dark:text-slate-300">
                            {pointRisk.insideIuf ? pointRisk.iufZoneName : 'Fuera de polígono forestal denso'}
                          </p>
                        </div>
                        <div className="space-y-1 sm:col-span-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              Zona Segura: {pointRisk.nearestSafeZoneName}
                            </span>
                            <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {pointRisk.distanceToSafeZoneM} m · ~{walkingMinutesEstimate} min a pie
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="border-t border-slate-100 pt-3 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">
                        {unresolvedReportCount} reporte{unresolvedReportCount === 1 ? '' : 's'} activo{unresolvedReportCount === 1 ? '' : 's'} · {checkins.length} check-in{checkins.length === 1 ? '' : 's'}
                        {pendingOfflineCount > 0 ? ` · ${pendingOfflineCount} en cola offline` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('comunidad')}
                        className="font-semibold text-sky-700 hover:underline dark:text-sky-400"
                      >
                        Ir a Comunidad →
                      </button>
                    </div>
                  </article>
                </div>
              )}
            </div>
          );
        }

        if (widgetId === 'pulso_territorial') {
          const isCollapsed = widgetConfig.collapsed.pulso_territorial;
          return (
            <article
              key={widgetId}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Radio className="h-4 w-4 text-sky-600 shrink-0" aria-hidden="true" />
                    Pulso Territorial en Tiempo Real
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Flujo cronológico unificado de sismos, alertas estatales, reportes vecinales y estado familiar. Toque cualquier evento para inspeccionar.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!isCollapsed && (
                    <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800" role="group" aria-label="Filtrar pulso territorial">
                      {(
                        [
                          ['todo', 'Todo'],
                          ['sismos', 'Sismos'],
                          ['fuego', 'Fuego/Alertas'],
                          ['vecinos', 'Vecinos'],
                        ] as const
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setFeedFilter(k)}
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[30px] ${
                            feedFilter === k
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  )}
                  {renderWidgetHeaderControls(widgetId, idx, visibleWidgets)}
                </div>
              </div>

              {!isCollapsed && (
                liveFeedEntries.length === 0 ? (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                    Sin eventos recientes en la categoría seleccionada.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                    {liveFeedEntries.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          if (item.coords) onSelectLocation(item.coords);
                          onNavigate(item.targetView);
                        }}
                        className="group text-left rounded-lg border border-slate-200 bg-slate-50/60 p-3 hover:border-sky-400 hover:bg-white hover:-translate-y-0.5 hover:shadow-xs transition-all dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-sky-500 dark:hover:bg-slate-950 flex flex-col justify-between gap-2"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className={`font-bold truncate ${item.severityClass}`}>{item.sourceLabel}</span>
                            <span className="font-mono text-slate-400 tabular-nums shrink-0">
                              {formatRelativeTimeEs(item.timestamp)}
                            </span>
                          </div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2 group-hover:text-sky-700 dark:group-hover:text-sky-400">
                            {item.title}
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">{item.subtitle}</p>
                        </div>
                        <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 inline-flex items-center gap-1">
                          Ir al panel <ArrowRight className="h-3 w-3 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                        </span>
                      </button>
                    ))}
                  </div>
                )
              )}
            </article>
          );
        }

        // widgetId === 'modulos_riesgo'
        const isCollapsed = widgetConfig.collapsed.modulos_riesgo;
        return (
          <div key={widgetId} className="space-y-3">
            {isCollapsed ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Activity className="h-4 w-4 text-amber-600" aria-hidden="true" />
                    {WIDGET_LABELS[widgetId]}
                  </span>
                  <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {latestQuake ? `Último M${latestQuake.magnitude.toFixed(1)}` : 'Sin sismos'} · FWI {weather ? `${fwiScore}/100` : '—'}
                  </span>
                </div>
                {renderWidgetHeaderControls(widgetId, idx, visibleWidgets)}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {WIDGET_LABELS[widgetId]}
                  </span>
                  {renderWidgetHeaderControls(widgetId, idx, visibleWidgets)}
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          <Activity className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                          Ventana de Sismología y Volcanes
                        </h2>
                        <span className="rounded-md bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                          Aviso &gt; {seismicThresholdMag}.0° activo
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950">
                        <div>
                          <div className="text-slate-500 dark:text-slate-400">Último evento</div>
                          <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                            {latestQuake ? `M${latestQuake.magnitude.toFixed(1)} · ${latestQuake.distanceToMenqueKm} km` : 'Sin sismos'}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {latestQuake ? latestQuake.place : 'Monitoreo CSN/EMSC'}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                            <Mountain className="h-3 w-3" aria-hidden="true" /> Volcán cercano
                          </div>
                          <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                            {topVolcano ? `${topVolcano.eavLabel}` : 'EAV 0–3'}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {quakesOver4Count} eventos &gt; M4.0 en catálogo
                          </div>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigate('sismologia')}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 min-h-[40px]"
                    >
                      Abrir Ventana de Sismología y Volcanes
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </article>

                  <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          <Flame className="h-4 w-4 text-orange-600 shrink-0" aria-hidden="true" />
                          Ventana de Incendios Forestales IUF
                        </h2>
                        <span className="rounded-md bg-orange-50 px-2 py-0.5 font-mono text-[11px] font-bold text-orange-900 dark:bg-orange-950/50 dark:text-orange-200">
                          Regla 30-30-30
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950">
                        <div>
                          <div className="text-slate-500 dark:text-slate-400">Índice FWI actual</div>
                          <div className={`font-mono font-extrabold text-base mt-0.5 ${fwiColorClass}`}>
                            {weather ? `${weather.fireWeather.fwiScore}/100` : '—'}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {weather ? weather.fireWeather.riskLabel : 'Cargando estación'}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                            <ShieldAlert className="h-3 w-3" aria-hidden="true" /> Vigilancia IUF
                          </div>
                          <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                            {weather ? `Comb. ${weather.fireWeather.fuelMoistureEstimate}%` : '—'}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {activeThermalCount} foco activo · Pauta Comandancia
                          </div>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigate('incendios')}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-orange-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-orange-700 min-h-[40px]"
                    >
                      Abrir Ventana de Incendios Forestales
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </article>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
};
