import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Activity,
  AlertTriangle,
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Crosshair,
  Download,
  Droplets,
  ExternalLink,
  Flame,
  Grid3x3,
  Layers,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Megaphone,
  Minimize2,
  Navigation,
  Pencil,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Square,
  Timer,
  Truck,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import { isSpeechSupported, speakAlertText, stopSpeechAlert, subscribeSpeechState } from '../utils/speechAlert';
import stylizedIufMapUrl from '../assets/images/tome_menque_iuf_map_1795925986450.jpg';
import evacIufMapUrl from '../assets/images/tome_menque_evac_iuf_map_1795926691453.jpg';
import {
  BOTTLENECK_CORRIDORS,
  CRITICAL_INFRA,
  EVACUATION_ROUTES,
  evaluateHazardAvoidingRoute,
  evaluatePointRisk,
  findForestGridCell,
  findNearestHydrant,
  generateForestGridCells,
  haversineDistanceMeters,
  HYDRANTS,
  isPointInPolygon,
  IUF_POLYGONS,
  RURAL_WATER_POINTS,
  SAFE_ZONES,
  SCI_FACILITIES,
  SECTOR_PRESETS,
  SUPPLY_ZONES,
  ZAIT_POLYGONS,
} from '../data/tomeMenqueGeoJson';
import { LOCAL_RADIO_CHANNELS } from '../data/guidesAndSpecs';
import type {
  ActiveAlert,
  ActiveFirePoint,
  AgencyFeedStatus,
  AlertLevel,
  CatBiobioBulletin,
  CommunityReport,
  EarthquakeEvent,
  FireHydrantPoint,
  FireSpreadProjection,
  FireTruckAccessLevel,
  ForestGridPriority,
  LiveGpsSnapshot,
  RoadCorridorState,
  RoadCorridorStatus,
  RoadStatusSource,
  SciIncidentState,
  ThermalAnomaly,
  UserRole,
  WeatherTelemetry,
} from '../types/gird';
import { computeFireSpreadProjection, degToCardinalEs, destinationPoint } from '../utils/fireSpreadModel';
import { ThermalHeatmapLayer } from '../utils/leafletHeatmapLayer';
import {
  downloadTomeMenqueOfflinePack,
  getOfflinePackMetadata,
  OFFLINE_PACK_UPDATED_EVENT,
  type OfflineDownloadProgress,
  type OfflinePackMetadata,
} from '../utils/offlineMapCache';
import { loadSciState, SCI_STATE_UPDATED_EVENT } from '../utils/sciStorage';
import { SeismicWaveWidget } from './SeismicWaveWidget';
import { TopSeismicWaveBanner } from './TopSeismicWaveBanner';

function computeBearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const deltaLambda = toRad(lon2 - lon1);
  const y = Math.sin(deltaLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);
  return (Math.round(toDeg(Math.atan2(y, x))) + 360) % 360;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ROAD_SOURCE_LABELS: Record<RoadStatusSource, string> = {
  MONITOREO_LOCAL: 'Monitoreo Local',
  SENAPRED: 'SENAPRED',
  CAT_BIOBIO: 'CAT Biobío',
  BRIGADA_CORRECCION: 'Corrección En Vivo',
  REPORTE_VECINAL: 'Reporte Vecinal',
};

function formatDistanceEs(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${meters} m`;
}

function distancePointToSegmentMeters(
  pLat: number,
  pLon: number,
  aLat: number,
  aLon: number,
  bLat: number,
  bLon: number
): number {
  const cosLat = Math.cos(((aLat + bLat) / 2) * (Math.PI / 180));
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * cosLat;
  const ax = 0;
  const ay = 0;
  const bx = (bLon - aLon) * mPerDegLon;
  const by = (bLat - aLat) * mPerDegLat;
  const px = (pLon - aLon) * mPerDegLon;
  const py = (pLat - aLat) * mPerDegLat;
  const lenSq = bx * bx + by * by;
  if (lenSq <= 0.001) return Math.round(Math.hypot(px - ax, py - ay));
  const t = Math.max(0, Math.min(1, (px * bx + py * by) / lenSq));
  const projX = ax + t * bx;
  const projY = ay + t * by;
  return Math.round(Math.hypot(px - projX, py - projY));
}

function getQuakeMagnitudeMeta(mag: number): {
  label: string;
  badgeClass: string;
  dotColorClass: string;
} {
  if (mag >= 6.0) {
    return {
      label: 'Crítico',
      badgeClass: 'bg-red-600 text-white border-red-700',
      dotColorClass: 'bg-red-600',
    };
  }
  if (mag >= 5.0) {
    return {
      label: 'Fuerte',
      badgeClass: 'bg-orange-600 text-white border-orange-700',
      dotColorClass: 'bg-orange-600',
    };
  }
  if (mag >= 4.0) {
    return {
      label: 'Moderado',
      badgeClass: 'bg-amber-500 text-slate-950 border-amber-600',
      dotColorClass: 'bg-amber-500',
    };
  }
  if (mag >= 3.0) {
    return {
      label: 'Menor',
      badgeClass: 'bg-sky-600 text-white border-sky-700',
      dotColorClass: 'bg-sky-600',
    };
  }
  return {
    label: 'Leve',
    badgeClass: 'bg-emerald-600 text-white border-emerald-700',
    dotColorClass: 'bg-emerald-600',
  };
}

function formatQuakeRelativeTimeEs(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return iso;
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'Hace instantes';
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) return `Hace ${diffHours} h`;
  return new Date(iso).toLocaleDateString('es-CL', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

interface RiskMapPanelProps {
  weather: WeatherTelemetry | null;
  earthquakes: EarthquakeEvent[];
  isRefreshingQuakes?: boolean;
  onRefreshEarthquakes?: () => void;
  syncIntervalMinutes?: 15 | 30;
  reports: CommunityReport[];
  roadStatuses?: RoadCorridorState[];
  catBiobioBulletins?: CatBiobioBulletin[];
  upstreamStatus?: AgencyFeedStatus;
  thermalAnomalies: ThermalAnomaly[];
  selectedLocation: [number, number];
  onSelectLocation: (coords: [number, number]) => void;
  liveGpsPosition?: LiveGpsSnapshot | null;
  liveGpsTrackingState?: 'detecting' | 'active' | 'denied' | 'unavailable';
  liveGpsStatusMessage?: string;
  onRequestGlobalGps?: () => void;
  role?: UserRole;
  onReportCreated?: (rep: CommunityReport) => void;
  onReportStatusChanged?: (rep: CommunityReport) => void;
  onRoadStatusesUpdated?: (corridors: RoadCorridorState[]) => void;
  onAlertsUpdated?: (alerts: ActiveAlert[]) => void;
  onSyncRoadAndAlerts?: () => Promise<void> | void;
  isSyncingRoadAndAlerts?: boolean;
}

type BaseMapMode = 'satellite' | 'satellite_iuf' | 'evac_iuf' | 'hybrid' | 'stylized' | 'osm';

const STYLIZED_IUF_MAP_BOUNDS: [[number, number], [number, number]] = [
  [-36.68, -73.045],
  [-36.472, -72.735],
];

type LayerKey =
  | 'forestGrid'
  | 'zait'
  | 'iuf'
  | 'safeZones'
  | 'waterApr'
  | 'supplyZones'
  | 'evacRoutes'
  | 'hydrants'
  | 'sciFacilities'
  | 'quakes'
  | 'reports'
  | 'fireHeatmap'
  | 'windVectors';

const LEVEL_STYLES: Record<AlertLevel, { label: string; badgeClass: string }> = {
  verde: {
    label: 'Verde · Bajo',
    badgeClass: 'text-emerald-700 dark:text-emerald-300',
  },
  amarillo: {
    label: 'Amarillo · Moderado',
    badgeClass: 'text-amber-700 dark:text-amber-300',
  },
  naranja: {
    label: 'Naranja · Alto',
    badgeClass: 'text-orange-700 dark:text-orange-300',
  },
  rojo: {
    label: 'Rojo · Crítico',
    badgeClass: 'text-red-700 dark:text-red-300',
  },
};

type HydrantKindKey = 'urbano_operativo' | 'rural_apr' | 'baja_presion' | 'mantencion';

const HYDRANT_LEGEND_META: Array<{
  key: HydrantKindKey;
  label: string;
  color: string;
  description: string;
}> = [
  {
    key: 'urbano_operativo',
    label: 'Grifo Urbano / Subt. Operativo',
    color: '#dc2626',
    description: 'Red Essbio SISS · Caudal ref. 750–1.250 L/min',
  },
  {
    key: 'rural_apr',
    label: 'Grifo Rural / Boca APR',
    color: '#0284c7',
    description: 'Salida storz APR Menque, Coliumo y Coroney',
  },
  {
    key: 'baja_presion',
    label: 'Grifo Baja Presión',
    color: '#d97706',
    description: 'Presión variable; apoyar con carro aljibe o bomba',
  },
  {
    key: 'mantencion',
    label: 'En Mantención',
    color: '#64748b',
    description: 'Válvula en revisión técnica; usar grifo alternativo',
  },
];

function getHydrantKindKey(hyd: FireHydrantPoint): HydrantKindKey {
  if (hyd.status === 'mantencion') return 'mantencion';
  if (hyd.status === 'baja_presion') return 'baja_presion';
  if (hyd.hydrantType === 'grifo_rural_apr') return 'rural_apr';
  return 'urbano_operativo';
}

const GRID_PRIORITY_META: Record<
  ForestGridPriority,
  {
    label: string;
    shortTier: 'P1' | 'P2' | 'P3' | 'ZC';
    stroke: string;
    fill: string;
    fillOpacity: number;
    badgeBg: string;
    badgeText: string;
  }
> = {
  critica_iuf: {
    label: 'P1 · IUF Crítica CONAF',
    shortTier: 'P1',
    stroke: '#dc2626',
    fill: '#ef4444',
    fillOpacity: 0.08,
    badgeBg: '#b91c1c',
    badgeText: 'text-red-700 dark:text-red-300',
  },
  alta_iuf: {
    label: 'P2 · Masa Forestal CORMA',
    shortTier: 'P2',
    stroke: '#ea580c',
    fill: '#f97316',
    fillOpacity: 0.045,
    badgeBg: '#c2410c',
    badgeText: 'text-orange-700 dark:text-orange-300',
  },
  costera_zait: {
    label: 'ZC · Borde Costero',
    shortTier: 'ZC',
    stroke: '#0284c7',
    fill: '#38bdf8',
    fillOpacity: 0.015,
    badgeBg: '#0369a1',
    badgeText: 'text-sky-700 dark:text-sky-300',
  },
  urbana_rural: {
    label: 'P3 · Matorral / Rural',
    shortTier: 'P3',
    stroke: '#64748b',
    fill: '#94a3b8',
    fillOpacity: 0.01,
    badgeBg: '#475569',
    badgeText: 'text-slate-700 dark:text-slate-300',
  },
};

export const RiskMapPanel: React.FC<RiskMapPanelProps> = ({
  weather,
  earthquakes,
  isRefreshingQuakes,
  onRefreshEarthquakes,
  syncIntervalMinutes = 15,
  reports,
  roadStatuses = [],
  catBiobioBulletins = [],
  upstreamStatus,
  thermalAnomalies,
  selectedLocation,
  onSelectLocation,
  liveGpsPosition,
  liveGpsTrackingState,
  liveGpsStatusMessage,
  onRequestGlobalGps,
  role = 'vecino',
  onReportCreated,
  onRoadStatusesUpdated,
  onAlertsUpdated,
  onSyncRoadAndAlerts,
  isSyncingRoadAndAlerts = false,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupsRef = useRef<Record<string, L.LayerGroup>>({});
  const simLayerRef = useRef<L.LayerGroup | null>(null);
  const activeGridLayerRef = useRef<L.LayerGroup | null>(null);
  const heatmapLayerRef = useRef<ThermalHeatmapLayer | null>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);
  const gpsLayerRef = useRef<L.LayerGroup | null>(null);
  const gpsAutoAppliedRef = useRef<boolean>(false);
  const customPoiLayerRef = useRef<L.LayerGroup | null>(null);
  const customPoiModeRef = useRef<boolean>(false);
  const quakeMarkerMapRef = useRef<Record<string, L.Layer>>({});
  const osmTileLayerRef = useRef<L.TileLayer | null>(null);
  const satelliteTileLayerRef = useRef<L.TileLayer | null>(null);
  const satelliteTransLayerRef = useRef<L.TileLayer | null>(null);
  const satelliteLabelsLayerRef = useRef<L.TileLayer | null>(null);
  const stylizedOverlayRef = useRef<L.ImageOverlay | null>(null);

  const [baseMapMode, setBaseMapMode] = useState<BaseMapMode>('satellite');
  const [stylizedBaseOpacity, setStylizedBaseOpacity] = useState<number>(0.88);
  const [focusedQuakeId, setFocusedQuakeId] = useState<string | null>(null);
  const [quakeHistoryOpen, setQuakeHistoryOpen] = useState<boolean>(false);
  const [quakeMinMag, setQuakeMinMag] = useState<0 | 3 | 4 | 5>(0);
  const [quakeRadiusKm, setQuakeRadiusKm] = useState<0 | 100 | 200 | 350>(0);
  const [quakeRefOrigin, setQuakeRefOrigin] = useState<'menque' | 'tome'>('menque');
  const [newQuakeIds, setNewQuakeIds] = useState<Set<string>>(() => new Set());
  const [dismissedNearbyQuakeId, setDismissedNearbyQuakeId] = useState<string | null>(null);
  const knownQuakeIdsRef = useRef<Set<string>>(new Set());
  const hasSeededQuakesRef = useRef<boolean>(false);
  const [layerControlOpen, setLayerControlOpen] = useState<boolean>(true);
  const [showLeafletQuakeWaves, setShowLeafletQuakeWaves] = useState<boolean>(true);
  const [activeSectorId, setActiveSectorId] = useState<string>('menque');
  const [customPoiMode, setCustomPoiMode] = useState<boolean>(false);
  const [customPoi, setCustomPoi] = useState<[number, number] | null>(null);
  const [allHydrants, setAllHydrants] = useState<FireHydrantPoint[]>(HYDRANTS);
  const [hydrantSectorFilter, setHydrantSectorFilter] = useState<string>('Todos');
  const [hydrantQuery, setHydrantQuery] = useState<string>('');
  const [gridFilterMode, setGridFilterMode] = useState<'all' | 'iuf_only'>('iuf_only');
  const [layers, setLayers] = useState<Record<LayerKey, boolean>>({
    forestGrid: false,
    zait: true,
    iuf: true,
    safeZones: true,
    waterApr: true,
    supplyZones: true,
    evacRoutes: true,
    hydrants: true,
    sciFacilities: true,
    quakes: true,
    reports: true,
    fireHeatmap: true,
    windVectors: true,
  });
  const [sciState, setSciState] = useState<SciIncidentState>(() => loadSciState());

  useEffect(() => {
    const handleSciSync = (ev: Event) => {
      const detail = (ev as CustomEvent<SciIncidentState>).detail;
      setSciState(detail ?? loadSciState());
    };
    window.addEventListener(SCI_STATE_UPDATED_EVENT, handleSciSync);
    return () => window.removeEventListener(SCI_STATE_UPDATED_EVENT, handleSciSync);
  }, []);
  const [hydrantKindFilter, setHydrantKindFilter] = useState<Record<HydrantKindKey, boolean>>({
    urbano_operativo: true,
    rural_apr: true,
    baja_presion: true,
    mantencion: true,
  });
  const [legendExpanded, setLegendExpanded] = useState<boolean>(true);

  // Simulated Wildfire Foci (for drills or testing spread when no live fire is burning)
  const [simulatedFires, setSimulatedFires] = useState<ActiveFirePoint[]>([]);
  const [windMode, setWindMode] = useState<'live' | 'custom'>('live');
  const [customWindFromDeg, setCustomWindFromDeg] = useState<number>(225);
  const [customWindSpeedKmh, setCustomWindSpeedKmh] = useState<number>(42);

  // Evacuation Simulator state
  const [simThreat, setSimThreat] = useState<'tsunami' | 'incendio'>('tsunami');
  const [simPace, setSimPace] = useState<'senior' | 'standard' | 'run'>('standard');
  const [simActive, setSimActive] = useState(false);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>('');
  const [userGpsPosition, setUserGpsPosition] = useState<{
    lat: number;
    lon: number;
    accuracyM: number;
    updatedAt: string;
    isSimulated?: boolean;
    simulatedLabel?: string;
  } | null>(null);
  const [gpsTrackingState, setGpsTrackingState] = useState<'detecting' | 'active' | 'denied' | 'unavailable'>(
    'detecting'
  );
  const [showGpsSafeRoute, setShowGpsSafeRoute] = useState<boolean>(true);
  const [dismissedGeofenceKey, setDismissedGeofenceKey] = useState<string | null>(null);
  const lastGeofenceKeyRef = useRef<string>('');
  const simulatedGpsActiveRef = useRef<boolean>(false);
  const [offlineCachingMsg, setOfflineCachingMsg] = useState<string>('');
  const [offlineDownloading, setOfflineDownloading] = useState<boolean>(false);
  const [offlineProgress, setOfflineProgress] = useState<OfflineDownloadProgress | null>(null);
  const [offlinePackMeta, setOfflinePackMeta] = useState<OfflinePackMetadata | null>(() =>
    getOfflinePackMetadata()
  );

  useEffect(() => {
    const handlePackSync = (ev: Event) => {
      const detail = (ev as CustomEvent<OfflinePackMetadata | null>).detail;
      setOfflinePackMeta(detail ?? getOfflinePackMetadata());
    };
    window.addEventListener(OFFLINE_PACK_UPDATED_EVENT, handlePackSync);
    return () => window.removeEventListener(OFFLINE_PACK_UPDATED_EVENT, handlePackSync);
  }, []);
  const [showRadioDrawer, setShowRadioDrawer] = useState<boolean>(false);
  const [waterAccessFilter, setWaterAccessFilter] = useState<'todos' | FireTruckAccessLevel>('todos');
  const [blockageCause, setBlockageCause] = useState<string>('Árbol o rama caída');
  const [blockageTargetId, setBlockageTargetId] = useState<string>('punto_actual');
  const [blockageBusy, setBlockageBusy] = useState<boolean>(false);
  const [blockageFeedback, setBlockageFeedback] = useState<string>('');
  const [corridorBusyId, setCorridorBusyId] = useState<string | null>(null);
  const [editingCorridorId, setEditingCorridorId] = useState<string | null>(null);
  const [editingReason, setEditingReason] = useState<string>('');
  const [syncingRoadsLocal, setSyncingRoadsLocal] = useState<boolean>(false);
  const [showBulletinsStrip, setShowBulletinsStrip] = useState<boolean>(false);
  const [copiedDispatch, setCopiedDispatch] = useState<boolean>(false);
  const [terrainMode, setTerrainMode] = useState<boolean>(false);
  const [followGps, setFollowGps] = useState<boolean>(false);
  const [mapFocusMode, setMapFocusMode] = useState<boolean>(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  useEffect(() => subscribeSpeechState(setSpeakingId), []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = window.setTimeout(() => {
      map.invalidateSize();
    }, 120);
    return () => window.clearTimeout(t);
  }, [mapFocusMode, terrainMode]);

  useEffect(() => {
    if (followGps && userGpsPosition && mapRef.current) {
      mapRef.current.panTo([userGpsPosition.lat, userGpsPosition.lon], { animate: true });
    }
  }, [followGps, userGpsPosition]);

  // Detectar sismos nuevos tras cada ciclo de actualización de 15 o 30 minutos
  useEffect(() => {
    if (earthquakes.length === 0) return;
    if (!hasSeededQuakesRef.current) {
      hasSeededQuakesRef.current = true;
      for (const eq of earthquakes) {
        knownQuakeIdsRef.current.add(eq.id);
      }
      return;
    }

    const arrivedIds: string[] = [];
    for (const eq of earthquakes) {
      if (!knownQuakeIdsRef.current.has(eq.id)) {
        knownQuakeIdsRef.current.add(eq.id);
        arrivedIds.push(eq.id);
      }
    }
    if (arrivedIds.length > 0) {
      setNewQuakeIds((prev) => {
        const next = new Set(prev);
        for (const id of arrivedIds) next.add(id);
        return next;
      });
      setDismissedNearbyQuakeId(null);
    }
  }, [earthquakes]);

  const sortedAllQuakes = useMemo(
    () =>
      [...earthquakes].sort(
        (a, b) => new Date(b.time).getTime() - new Date(a.time).getTime()
      ),
    [earthquakes]
  );

  const getQuakeDistanceKm = (eq: EarthquakeEvent, origin: 'menque' | 'tome' = quakeRefOrigin): number => {
    if (origin === 'menque') return eq.distanceToMenqueKm;
    return Math.round(haversineDistanceMeters(-36.6176, -72.9569, eq.lat, eq.lon) / 1000);
  };

  const recentTenQuakes = useMemo(
    () =>
      sortedAllQuakes
        .filter((eq) => {
          if (eq.magnitude < quakeMinMag) return false;
          if (quakeRadiusKm > 0 && getQuakeDistanceKm(eq, quakeRefOrigin) > quakeRadiusKm) return false;
          return true;
        })
        .slice(0, 10),
    [sortedAllQuakes, quakeMinMag, quakeRadiusKm, quakeRefOrigin]
  );

  const nearbyQuakeAlert = useMemo(() => {
    const nowMs = Date.now();
    const recent48hMs = 48 * 60 * 60 * 1000;

    // 1. Priorizar sismos recién llegados en el último ciclo de 15/30 min
    const newlyArrived = sortedAllQuakes.find((eq) => newQuakeIds.has(eq.id));
    if (newlyArrived && dismissedNearbyQuakeId !== newlyArrived.id) {
      return {
        quake: newlyArrived,
        distKm: getQuakeDistanceKm(newlyArrived, quakeRefOrigin),
        reason:
          getQuakeDistanceKm(newlyArrived, quakeRefOrigin) <= 120
            ? 'Nuevo sismo cercano detectado'
            : 'Nuevo sismo en ciclo reciente',
        isNewCycle: true,
      };
    }

    // 2. Sismo cercano reciente (<= 120 km o M4.5+ <= 250 km en últimas 48h)
    const closeRecent = sortedAllQuakes.find((eq) => {
      if (eq.source === 'Histórico 27F') return false;
      const ageMs = nowMs - new Date(eq.time).getTime();
      if (!Number.isFinite(ageMs) || ageMs > recent48hMs) return false;
      const distKm = getQuakeDistanceKm(eq, quakeRefOrigin);
      return distKm <= 120 || (eq.magnitude >= 4.5 && distKm <= 250);
    });
    if (closeRecent && dismissedNearbyQuakeId !== closeRecent.id) {
      return {
        quake: closeRecent,
        distKm: getQuakeDistanceKm(closeRecent, quakeRefOrigin),
        reason: closeRecent.magnitude >= 4.5 ? 'Sismo significativo en la zona' : 'Sismo cercano (< 120 km)',
        isNewCycle: false,
      };
    }
    return null;
  }, [sortedAllQuakes, newQuakeIds, dismissedNearbyQuakeId, quakeRefOrigin]);

  const fwiLevel = weather?.fireWeather.riskLevel ?? 'amarillo';
  const currentUv = weather?.current.uvIndex ?? 6;

  // Effective wind parameters (live Open-Meteo or scenario override)
  const effectiveWind = useMemo(() => {
    const liveFrom = weather?.current.windDirection ?? 225;
    const liveSpeed = weather?.current.windSpeed ?? 20;
    const liveGusts = weather?.current.windGusts ?? 32;
    const fromDeg = windMode === 'live' ? liveFrom : customWindFromDeg;
    const speedKmh = windMode === 'live' ? liveSpeed : customWindSpeedKmh;
    const gustsKmh = windMode === 'live' ? liveGusts : Math.round(customWindSpeedKmh * 1.4);
    const spreadToDeg = (fromDeg + 180) % 360;

    return {
      fromDeg,
      fromCardinal: degToCardinalEs(fromDeg),
      spreadToDeg,
      spreadToCardinal: degToCardinalEs(spreadToDeg),
      speedKmh,
      gustsKmh,
      temperatureC: weather?.current.temperature ?? 22,
      humidityPct: weather?.current.humidity ?? 45,
    };
  }, [weather, windMode, customWindFromDeg, customWindSpeedKmh]);

  // Real active wildfires from thermal anomalies + active citizen smoke/fire reports + simulated drill foci
  const activeFires = useMemo<ActiveFirePoint[]>(() => {
    const realAnomalies: ActiveFirePoint[] = thermalAnomalies
      .filter((ta) => ta.status === 'activo')
      .map((ta) => ({
        id: ta.id,
        label: `Foco Activo · ${ta.sector}`,
        sector: ta.sector,
        lat: ta.lat,
        lon: ta.lon,
        intensityMw: Math.max(15, ta.frpMw),
        source: 'CONAF / FIRMS',
      }));

    const smokeReports: ActiveFirePoint[] = reports
      .filter((r) => r.type === 'humo' && r.status !== 'resuelto' && (r.severity === 'naranja' || r.severity === 'rojo'))
      .map((r) => ({
        id: r.id,
        label: r.title,
        sector: r.sector,
        lat: r.lat,
        lon: r.lon,
        intensityMw: r.severity === 'rojo' ? 48 : 26,
        source: 'Reporte Vecinal',
      }));

    return [...realAnomalies, ...smokeReports, ...simulatedFires];
  }, [thermalAnomalies, reports, simulatedFires]);

  // Compute Wildfire Spread Projections (+1h, +2h, +4h) and Heatmap Nodes
  const fireProjections = useMemo<FireSpreadProjection[]>(() => {
    return activeFires.map((fp) =>
      computeFireSpreadProjection(fp, {
        windFromDeg: effectiveWind.fromDeg,
        windSpeedKmh: effectiveWind.speedKmh,
        windGustsKmh: effectiveWind.gustsKmh,
        temperatureC: effectiveWind.temperatureC,
        humidityPct: effectiveWind.humidityPct,
      })
    );
  }, [activeFires, effectiveWind]);

  // Calcular polígonos de "cono de propagación" directamente desde los puntos de thermalAnomalies
  const thermalPropagationCones = useMemo(() => {
    const spreadDirDeg = effectiveWind.spreadToDeg;
    const windSpeedKmh = Math.max(0, effectiveWind.speedKmh);

    return thermalAnomalies.map((anomaly) => {
      // Radio del cono aumenta proporcionalmente con la velocidad del viento actual y potencia térmica (FRP)
      const radiusM = Math.round(900 + windSpeedKmh * 135 + anomaly.frpMw * 25);
      // Apertura angular del cono: más focalizado a mayor viento
      const halfAngleDeg = Math.round(Math.max(16, Math.min(40, 44 - windSpeedKmh * 0.45)));
      const arcSteps = 20;

      const polygonCoords: [number, number][] = [[anomaly.lat, anomaly.lon]];
      for (let i = 0; i <= arcSteps; i++) {
        const angle = spreadDirDeg - halfAngleDeg + (2 * halfAngleDeg * i) / arcSteps;
        polygonCoords.push(destinationPoint(anomaly.lat, anomaly.lon, radiusM, angle));
      }
      polygonCoords.push([anomaly.lat, anomaly.lon]);

      // Evaluar sectores cercanos expuestos dentro del cono o corredor inmediato
      const coneTip = destinationPoint(anomaly.lat, anomaly.lon, radiusM, spreadDirDeg);
      const nearbySectors = SECTOR_PRESETS.filter((sec) => {
        if (isPointInPolygon(sec.lat, sec.lon, polygonCoords)) return true;
        const distFromOrigin = haversineDistanceMeters(anomaly.lat, anomaly.lon, sec.lat, sec.lon);
        const distFromTip = haversineDistanceMeters(coneTip[0], coneTip[1], sec.lat, sec.lon);
        return distFromOrigin <= radiusM * 1.15 && distFromTip <= radiusM * 0.85;
      }).map((s) => s.name.split(' (')[0]);

      return {
        anomaly,
        radiusM,
        halfAngleDeg,
        spreadDirDeg,
        spreadDirCardinal: effectiveWind.spreadToCardinal,
        windSpeedKmh: Math.round(windSpeedKmh),
        coneTip,
        polygonCoords,
        nearbySectors,
      };
    });
  }, [thermalAnomalies, effectiveWind]);

  const riskAssessment = useMemo(
    () => evaluatePointRisk(selectedLocation[0], selectedLocation[1], fwiLevel, currentUv),
    [selectedLocation, fwiLevel, currentUv]
  );

  const forestGridCells = useMemo(() => generateForestGridCells(allHydrants), [allHydrants]);

  const visibleForestGridCells = useMemo(
    () =>
      gridFilterMode === 'iuf_only'
        ? forestGridCells.filter((c) => c.priority === 'critica_iuf' || c.priority === 'alta_iuf')
        : forestGridCells,
    [forestGridCells, gridFilterMode]
  );

  const activeGridCell = useMemo(
    () => findForestGridCell(selectedLocation[0], selectedLocation[1], forestGridCells),
    [selectedLocation, forestGridCells]
  );

  const gridPriorityCounts = useMemo(() => {
    const counts: Record<ForestGridPriority, number> = {
      critica_iuf: 0,
      alta_iuf: 0,
      costera_zait: 0,
      urbana_rural: 0,
    };
    forestGridCells.forEach((c) => {
      counts[c.priority] += 1;
    });
    return counts;
  }, [forestGridCells]);

  const visibleHydrantsOnMap = useMemo(
    () => allHydrants.filter((h) => hydrantKindFilter[getHydrantKindKey(h)]),
    [allHydrants, hydrantKindFilter]
  );

  const hydrantKindCounts = useMemo(() => {
    const counts: Record<HydrantKindKey, number> = {
      urbano_operativo: 0,
      rural_apr: 0,
      baja_presion: 0,
      mantencion: 0,
    };
    allHydrants.forEach((h) => {
      counts[getHydrantKindKey(h)] += 1;
    });
    return counts;
  }, [allHydrants]);

  const nearestHydrantInfo = useMemo(
    () => findNearestHydrant(selectedLocation[0], selectedLocation[1], visibleHydrantsOnMap.length ? visibleHydrantsOnMap : allHydrants),
    [selectedLocation, visibleHydrantsOnMap, allHydrants]
  );

  const hydrantSectorCounts = useMemo(() => {
    const mapCount = new Map<string, number>();
    allHydrants.forEach((h) => {
      mapCount.set(h.sector, (mapCount.get(h.sector) || 0) + 1);
    });
    return Array.from(mapCount.entries()).sort((a, b) => b[1] - a[1]);
  }, [allHydrants]);

  const filteredHydrantsWithDist = useMemo(() => {
    const q = hydrantQuery.trim().toLowerCase();
    return allHydrants
      .filter((h) => {
        if (hydrantSectorFilter !== 'Todos' && h.sector !== hydrantSectorFilter) return false;
        if (!q) return true;
        return (
          h.address.toLowerCase().includes(q) ||
          h.code.toLowerCase().includes(q) ||
          h.sector.toLowerCase().includes(q) ||
          (h.note || '').toLowerCase().includes(q)
        );
      })
      .map((h) => ({
        hydrant: h,
        distanceM: haversineDistanceMeters(selectedLocation[0], selectedLocation[1], h.lat, h.lon),
      }))
      .sort((a, b) => a.distanceM - b.distanceM);
  }, [allHydrants, hydrantSectorFilter, hydrantQuery, selectedLocation]);

  // Polígonos activos de fuego/propagación y vías bloqueadas para ruteo seguro dinámico
  const activeHazardPolygons = useMemo(
    () => [
      ...fireProjections.map((p) => p.spreadConePolygon),
      ...thermalPropagationCones
        .filter((c) => c.anomaly.status === 'activo')
        .map((c) => c.polygonCoords),
    ],
    [fireProjections, thermalPropagationCones]
  );

  const activeBlockedPoints = useMemo(() => {
    const fromReports = reports
      .filter((r) => r.status !== 'resuelto' && (r.type === 'via_bloqueada' || (r.type === 'humo' && r.severity === 'rojo')))
      .map((r) => ({ lat: r.lat, lon: r.lon, label: r.title }));

    const fromCorridors = roadStatuses
      .filter((rs) => rs.status !== 'despejada')
      .map((rs) => ({
        lat: rs.lat,
        lon: rs.lon,
        label: `${rs.name}: ${rs.cause}`,
      }));

    return [...fromCorridors, ...fromReports];
  }, [reports, roadStatuses]);

  // Calculadora Táctica de Despacho X-4 sobre Grilla Forestal
  const x4DispatchCalc = useMemo(() => {
    const [originLat, originLon] = selectedLocation;
    const gridCode = activeGridCell?.code ?? 'SIN-CUAD';
    const gridSector = activeGridCell?.sector ?? riskAssessment.nearestSector;

    const closestStations = CRITICAL_INFRA.filter((inf) => inf.type === 'bomberos')
      .map((station) => {
        const straightM = haversineDistanceMeters(originLat, originLon, station.lat, station.lon);
        const roadM = Math.round(straightM * 1.28);
        const etaMin = Math.max(2, Math.round((roadM / 1000 / 42) * 60));
        return { station, straightM, roadM, etaMin };
      })
      .sort((a, b) => a.roadM - b.roadM)
      .slice(0, 3);

    const waterSources = [
      ...allHydrants
        .filter((h) => h.status !== 'mantencion')
        .map((h) => ({
          id: h.id,
          code: h.code,
          label: `${h.address} (${h.sector})`,
          kind: h.hydrantType === 'grifo_rural_apr' ? 'Boca APR' : 'Grifo Red',
          capacityLabel: `${h.flowLpm.toLocaleString('es-CL')} L/min`,
          lat: h.lat,
          lon: h.lon,
          distM: haversineDistanceMeters(originLat, originLon, h.lat, h.lon),
        })),
      ...CRITICAL_INFRA.filter((i) => i.type === 'agua_incendio').map((pool) => ({
        id: pool.id,
        code: pool.shortBadge || 'AGUA',
        label: `${pool.name} (${pool.sector})`,
        kind: 'Piscina Forestal',
        capacityLabel: '40.000 L',
        lat: pool.lat,
        lon: pool.lon,
        distM: haversineDistanceMeters(originLat, originLon, pool.lat, pool.lon),
      })),
    ]
      .sort((a, b) => a.distM - b.distM)
      .slice(0, 3);

    const nearestWaterM = waterSources[0]?.distM ?? Infinity;
    const within1500m = waterSources.filter((w) => w.distM <= 1500).length;

    let dispatchRule =
      activeGridCell?.dispatchProtocol ||
      'Alarma Forestal Comunal · 2 Carros Forestales + 1 Bomba + Puesto X-4';
    if (originLat < -36.645) {
      dispatchRule = 'Clave 10-2 Punta de Parra–Coroney: 2 Forestales + 1 Bomba Urbana + X-4 Comandancia';
    } else if (gridSector.includes('Rafael') || originLon >= -72.83) {
      dispatchRule = 'Alarma Forestal Sector Rafael: 2 Forestales + 1 Aljibe + Puesto Comando X-4';
    }

    const requiresTankerSupport = nearestWaterM > 1500;
    const summaryLines = [
      `FICHA DESPACHO X-4 · BOMBEROS TOMÉ`,
      `Cuadrante: ${gridCode} (${gridSector}) · Coord: ${originLat.toFixed(5)}, ${originLon.toFixed(5)}`,
      `Regla Comandancia: ${dispatchRule}`,
      `Carros más cercanos:`,
      ...closestStations.map(
        (s, i) => `  ${i + 1}. ${s.station.name} [${s.station.shortBadge || 'B'}] · ${s.roadM} m ruta (~${s.etaMin} min)`
      ),
      `Fuentes hídricas cercanas (${within1500m} dentro de 1,5 km):`,
      ...waterSources.map((w, i) => `  ${i + 1}. ${w.code} (${w.kind}) ${w.label} · ${w.distM} m [${w.capacityLabel}]`),
      requiresTankerSupport
        ? `ALERTA HÍDRICA: Fuente > 1,5 km — Solicitar carro aljibe Z-4 / soporte CONAF.`
        : `Abastecimiento hídrico verificado dentro del radio táctico de 1,5 km.`,
    ].join('\n');

    return {
      gridCode,
      gridSector,
      dispatchRule,
      closestStations,
      waterSources,
      within1500m,
      requiresTankerSupport,
      summaryLines,
    };
  }, [selectedLocation, activeGridCell, riskAssessment.nearestSector, allHydrants]);

  // Compute simulated evacuation route to nearest UNCOMPROMISED Safe Zone
  const simulationResult = useMemo(() => {
    const candidates =
      simThreat === 'tsunami'
        ? SAFE_ZONES.filter((s) => s.hazardScope.includes('Tsunami'))
        : SAFE_ZONES;

    const hazardEval = evaluateHazardAvoidingRoute(
      selectedLocation[0],
      selectedLocation[1],
      candidates,
      activeHazardPolygons,
      activeBlockedPoints
    );

    const best =
      hazardEval?.isPrimaryCompromised && hazardEval.alternativeSafeZone
        ? hazardEval.alternativeSafeZone
        : hazardEval?.primarySafeZone || candidates[0];
    const bestDist =
      hazardEval?.isPrimaryCompromised && hazardEval.alternativeDistanceM !== null
        ? hazardEval.alternativeDistanceM
        : hazardEval?.primaryDistanceM ?? haversineDistanceMeters(selectedLocation[0], selectedLocation[1], best.lat, best.lon);

    const routeDistanceM = Math.round(bestDist * 1.28);
    const speedKmh = simPace === 'senior' ? 3.2 : simPace === 'standard' ? 4.8 : 8.5;
    const speedMPerSec = (speedKmh * 1000) / 3600;
    const etaSec = Math.max(30, Math.round(routeDistanceM / speedMPerSec));
    const etaMin = Math.ceil(etaSec / 60);

    let nearestSupply = SUPPLY_ZONES[0];
    let supplyDist = Infinity;
    for (const sup of SUPPLY_ZONES) {
      const d = haversineDistanceMeters(best.lat, best.lon, sup.lat, sup.lon);
      if (d < supplyDist) {
        supplyDist = d;
        nearestSupply = sup;
      }
    }

    return {
      targetSafeZone: best,
      routeDistanceM,
      etaSec,
      etaMin,
      speedKmh,
      nearestSupply,
      supplyFromSafeM: Math.round(supplyDist * 1.2),
      isCompromised: Boolean(hazardEval?.isPrimaryCompromised && hazardEval.alternativeSafeZone),
      compromisedSafeZone: hazardEval?.isPrimaryCompromised ? hazardEval.primarySafeZone : null,
      compromiseReasons: hazardEval?.compromiseReasons ?? [],
    };
  }, [selectedLocation, simThreat, simPace, activeHazardPolygons, activeBlockedPoints]);

  // Keep ref and Leaflet cursor synchronized for click placement mode
  useEffect(() => {
    customPoiModeRef.current = customPoiMode;
    if (mapRef.current) {
      mapRef.current.getContainer().style.cursor = customPoiMode ? 'crosshair' : '';
    }
  }, [customPoiMode]);

  // Cálculo automático de Zona Segura más cercana (evitando fuego y vías cortadas) desde Punto de Interés Personalizado
  const customPoiMetrics = useMemo(() => {
    if (!customPoi) return null;
    const hazardEval = evaluateHazardAvoidingRoute(
      customPoi[0],
      customPoi[1],
      SAFE_ZONES,
      activeHazardPolygons,
      activeBlockedPoints
    );
    const nearest =
      hazardEval?.isPrimaryCompromised && hazardEval.alternativeSafeZone
        ? hazardEval.alternativeSafeZone
        : hazardEval?.primarySafeZone || SAFE_ZONES[0];
    const minDistM =
      hazardEval?.isPrimaryCompromised && hazardEval.alternativeDistanceM !== null
        ? hazardEval.alternativeDistanceM
        : hazardEval?.primaryDistanceM ?? haversineDistanceMeters(customPoi[0], customPoi[1], nearest.lat, nearest.lon);

    const straightDistanceM = Math.round(minDistM);
    const walkingDistanceM = Math.round(minDistM * 1.28); // Factor rural de calles/senderos
    const standardSpeedMPerMin = (4.5 * 1000) / 60; // 4.5 km/h caminata estándar
    const seniorSpeedMPerMin = (3.2 * 1000) / 60; // 3.2 km/h adulto mayor
    const walkingMinutes = Math.max(1, Math.ceil(walkingDistanceM / standardSpeedMPerMin));
    const seniorMinutes = Math.max(1, Math.ceil(walkingDistanceM / seniorSpeedMPerMin));

    return {
      nearestSafeZone: nearest,
      straightDistanceM,
      walkingDistanceM,
      walkingMinutes,
      seniorMinutes,
      isCompromised: Boolean(hazardEval?.isPrimaryCompromised && hazardEval.alternativeSafeZone),
      compromisedSafeZone: hazardEval?.isPrimaryCompromised ? hazardEval.primarySafeZone : null,
      compromiseReasons: hazardEval?.compromiseReasons ?? [],
    };
  }, [customPoi, activeHazardPolygons, activeBlockedPoints]);

  // Cálculo automático de distancia y ruta a la Zona Segura más cercana desde el GPS actual del usuario
  const userGpsMetrics = useMemo(() => {
    if (!userGpsPosition) return null;
    const hazardEval = evaluateHazardAvoidingRoute(
      userGpsPosition.lat,
      userGpsPosition.lon,
      SAFE_ZONES,
      activeHazardPolygons,
      activeBlockedPoints
    );
    const nearest =
      hazardEval?.isPrimaryCompromised && hazardEval.alternativeSafeZone
        ? hazardEval.alternativeSafeZone
        : hazardEval?.primarySafeZone || SAFE_ZONES[0];
    const minDistM =
      hazardEval?.isPrimaryCompromised && hazardEval.alternativeDistanceM !== null
        ? hazardEval.alternativeDistanceM
        : hazardEval?.primaryDistanceM ??
          haversineDistanceMeters(userGpsPosition.lat, userGpsPosition.lon, nearest.lat, nearest.lon);

    const straightDistanceM = Math.round(minDistM);
    const walkingDistanceM = Math.round(minDistM * 1.28);
    const walkingMinutes = Math.max(1, Math.ceil(walkingDistanceM / ((4.5 * 1000) / 60)));
    const seniorMinutes = Math.max(1, Math.ceil(walkingDistanceM / ((3.2 * 1000) / 60)));
    const bearingDeg = computeBearingDeg(userGpsPosition.lat, userGpsPosition.lon, nearest.lat, nearest.lon);

    return {
      nearestSafeZone: nearest,
      straightDistanceM,
      walkingDistanceM,
      walkingMinutes,
      seniorMinutes,
      bearingDeg,
      bearingCardinal: degToCardinalEs(bearingDeg),
      isCompromised: Boolean(hazardEval?.isPrimaryCompromised && hazardEval.alternativeSafeZone),
      compromisedSafeZone: hazardEval?.isPrimaryCompromised ? hazardEval.primarySafeZone : null,
      compromiseReasons: hazardEval?.compromiseReasons ?? [],
    };
  }, [userGpsPosition, activeHazardPolygons, activeBlockedPoints]);

  // Guía Paso a Paso en Modo Terreno (origen GPS o punto seleccionado en mapa)
  const terrainNavPlan = useMemo(() => {
    const originLat = userGpsPosition ? userGpsPosition.lat : selectedLocation[0];
    const originLon = userGpsPosition ? userGpsPosition.lon : selectedLocation[1];
    const usingGps = Boolean(userGpsPosition);
    const target = userGpsMetrics ? userGpsMetrics.nearestSafeZone : simulationResult.targetSafeZone;
    const straightM = userGpsMetrics
      ? userGpsMetrics.straightDistanceM
      : haversineDistanceMeters(originLat, originLon, target.lat, target.lon);
    const walkingM = userGpsMetrics ? userGpsMetrics.walkingDistanceM : Math.round(straightM * 1.28);
    const walkingMin = userGpsMetrics
      ? userGpsMetrics.walkingMinutes
      : Math.max(1, Math.ceil(walkingM / ((4.5 * 1000) / 60)));
    const seniorMin = userGpsMetrics
      ? userGpsMetrics.seniorMinutes
      : Math.max(1, Math.ceil(walkingM / ((3.2 * 1000) / 60)));
    const bearingDeg = computeBearingDeg(originLat, originLon, target.lat, target.lon);
    const bearingCardinal = degToCardinalEs(bearingDeg);

    const corridorBlockages = activeBlockedPoints.filter(
      (bp) => distancePointToSegmentMeters(bp.lat, bp.lon, originLat, originLon, target.lat, target.lon) <= 280
    );

    const originRisk = evaluatePointRisk(
      originLat,
      originLon,
      weather?.fireWeather.riskLevel ?? 'amarillo',
      weather?.current.uvIndex ?? 6
    );

    let nearestSupplyAfter = SUPPLY_ZONES[0];
    let nearestSupplyDist = Infinity;
    for (const sup of SUPPLY_ZONES) {
      const d = haversineDistanceMeters(target.lat, target.lon, sup.lat, sup.lon);
      if (d < nearestSupplyDist) {
        nearestSupplyDist = d;
        nearestSupplyAfter = sup;
      }
    }

    const steps = [
      {
        step: 1,
        title: originRisk.insideZait
          ? 'Salga inmediatamente de Zona Inundable ZAIT hacia terreno elevado'
          : originRisk.insideIuf
            ? 'Aléjese de ladera con pino/eucalipto hacia vía despejada'
            : `Origen verificado en ${originRisk.nearestSector}`,
        detail: originRisk.insideZait
          ? `Está dentro de ${originRisk.zaitZoneName || 'borde costero'}. Priorice ascenso sobre cota 30 msnm.`
          : originRisk.insideIuf
            ? `Sector de interfaz forestal (${originRisk.iufZoneName}). Avance cubriendo vías respiratorias si hay humo.`
            : 'Mantenga ruta expedita llevando documento de identidad, agua y radio.',
        urgent: originRisk.insideZait || originRisk.insideIuf,
      },
      {
        step: 2,
        title: `Siga rumbo ${bearingCardinal} (${bearingDeg}°) hacia ${target.name}`,
        detail: `Distancia estimada a pie: ${formatDistanceEs(walkingM)} (~${walkingMin} min estándar · ${seniorMin} min asistido). Cota destino: ${target.elevationM} msnm.`,
        urgent: false,
      },
      {
        step: 3,
        title:
          corridorBlockages.length > 0
            ? `Precaución: ${corridorBlockages.length} vía(s) bloqueada(s) cerca del corredor`
            : 'Corredor libre de bloqueos vecinales reportados',
        detail:
          corridorBlockages.length > 0
            ? `Desvíese evitando: ${corridorBlockages.map((b) => b.label).join(' · ')}.`
            : 'Ruta sin reportes activos de árboles caídos o cortes de tránsito.',
        urgent: corridorBlockages.length > 0,
      },
      {
        step: 4,
        title: `Al llegar a ${target.name}, confirme su estado y abastecimiento`,
        detail: `Punto de apoyo vinculado: ${nearestSupplyAfter.code} · ${nearestSupplyAfter.name} (+${Math.round(nearestSupplyDist)} m).`,
        urgent: false,
      },
    ];

    const voiceSummary = `Guía de evacuación modo terreno desde ${usingGps ? 'su ubicación GPS' : originRisk.nearestSector}. Siga rumbo ${bearingCardinal} hacia ${target.name} a ${target.elevationM} metros sobre el nivel del mar. Distancia aproximada a pie: ${walkingM} metros, alrededor de ${walkingMin} minutos caminando. ${
      corridorBlockages.length > 0
        ? `Atención: hay ${corridorBlockages.length} bloqueo reportado cerca del corredor: ${corridorBlockages[0].label}.`
        : 'Corredor sin bloqueos reportados.'
    } ${steps[0].title}.`;

    return {
      usingGps,
      originLat,
      originLon,
      target,
      walkingM,
      walkingMin,
      seniorMin,
      bearingDeg,
      bearingCardinal,
      corridorBlockages,
      steps,
      voiceSummary,
    };
  }, [
    userGpsPosition,
    userGpsMetrics,
    selectedLocation,
    simulationResult.targetSafeZone,
    activeBlockedPoints,
    weather,
  ]);

  // Evaluación automática de Geocerca GPS (ZAIT tsunami, IUF forestal crítica, cono de avance de fuego)
  const userGpsGeofence = useMemo(() => {
    if (!userGpsPosition) return null;
    const { lat, lon } = userGpsPosition;

    const hits: Array<{
      kind: 'zait' | 'iuf' | 'fuego';
      badge: string;
      zoneName: string;
      level: AlertLevel;
      detail: string;
    }> = [];

    const matchedZait = ZAIT_POLYGONS.find((z) => isPointInPolygon(lat, lon, z.coordinates));
    if (matchedZait) {
      hits.push({
        kind: 'zait',
        badge: 'ZAIT Tsunami (SHOA)',
        zoneName: matchedZait.name,
        level: matchedZait.level,
        detail: matchedZait.description,
      });
    }

    const matchedIuf = IUF_POLYGONS.find((z) => isPointInPolygon(lat, lon, z.coordinates));
    if (matchedIuf) {
      hits.push({
        kind: 'iuf',
        badge: matchedIuf.level === 'rojo' ? 'IUF Crítica (CONAF)' : 'Interfaz Forestal (IUF)',
        zoneName: matchedIuf.name,
        level: matchedIuf.level,
        detail: matchedIuf.description,
      });
    }

    const matchedFireProj = fireProjections.find((p) => isPointInPolygon(lat, lon, p.spreadConePolygon));
    const matchedThermalCone = thermalPropagationCones.find(
      (c) => c.anomaly.status === 'activo' && isPointInPolygon(lat, lon, c.polygonCoords)
    );
    if (matchedFireProj) {
      hits.push({
        kind: 'fuego',
        badge: 'Cono de Avance de Fuego',
        zoneName: matchedFireProj.firePoint.label,
        level: 'rojo',
        detail: `Propagación proyectada hacia ${matchedFireProj.spreadToCardinal} (${Math.round(matchedFireProj.rateOfSpreadMPerHour)} m/h).`,
      });
    } else if (matchedThermalCone) {
      hits.push({
        kind: 'fuego',
        badge: 'Cono Térmico Activo',
        zoneName: matchedThermalCone.anomaly.sector,
        level: 'rojo',
        detail: `Anomalía ${matchedThermalCone.anomaly.source} (${matchedThermalCone.anomaly.frpMw} MW) con viento hacia ${matchedThermalCone.spreadDirCardinal}.`,
      });
    }

    const isCritical = hits.some(
      (h) => h.kind === 'zait' || h.kind === 'fuego' || (h.kind === 'iuf' && h.level === 'rojo')
    );
    const status: 'critico' | 'precaucion' | 'seguro' = isCritical
      ? 'critico'
      : hits.length > 0
        ? 'precaucion'
        : 'seguro';

    const key = hits.map((h) => `${h.kind}:${h.zoneName}`).join('|') || 'seguro';

    return {
      status,
      hits,
      key,
    };
  }, [userGpsPosition, fireProjections, thermalPropagationCones]);

  // Activar ruta segura automáticamente cuando la geocerca GPS detecta ingreso a zona de riesgo
  useEffect(() => {
    if (!userGpsGeofence) return;
    if (userGpsGeofence.status === 'critico' || userGpsGeofence.status === 'precaucion') {
      if (lastGeofenceKeyRef.current !== userGpsGeofence.key) {
        lastGeofenceKeyRef.current = userGpsGeofence.key;
        setDismissedGeofenceKey(null);
        setShowGpsSafeRoute(true);
        setLayers((prev) => ({
          ...prev,
          safeZones: true,
          zait: userGpsGeofence.hits.some((h) => h.kind === 'zait') ? true : prev.zait,
          iuf: userGpsGeofence.hits.some((h) => h.kind === 'iuf') ? true : prev.iuf,
          fireHeatmap: userGpsGeofence.hits.some((h) => h.kind === 'fuego') ? true : prev.fireHeatmap,
        }));
      }
    } else {
      lastGeofenceKeyRef.current = 'seguro';
    }
  }, [userGpsGeofence]);

  // Sincronizar con el rastreo GPS global continuo del sistema (cuando no hay simulacro GPS activo)
  useEffect(() => {
    if (liveGpsTrackingState === undefined) return;
    if (simulatedGpsActiveRef.current) return;
    setGpsTrackingState(liveGpsTrackingState);
    if (liveGpsStatusMessage) {
      setGpsStatus(liveGpsStatusMessage);
    }
    if (liveGpsPosition) {
      setUserGpsPosition({
        lat: liveGpsPosition.lat,
        lon: liveGpsPosition.lon,
        accuracyM: liveGpsPosition.accuracyM,
        updatedAt: liveGpsPosition.updatedAt,
        isSimulated: false,
      });
      if (!gpsAutoAppliedRef.current) {
        gpsAutoAppliedRef.current = true;
        const distToTomeMenqueM = haversineDistanceMeters(
          liveGpsPosition.lat,
          liveGpsPosition.lon,
          -36.56,
          -72.93
        );
        if (distToTomeMenqueM <= 45000) {
          mapRef.current?.flyTo([liveGpsPosition.lat, liveGpsPosition.lon], 15, { duration: 0.7 });
        }
      }
    }
  }, [liveGpsPosition, liveGpsTrackingState, liveGpsStatusMessage]);

  // Suscripción local de respaldo solo si el componente se usa de forma aislada sin GPS global
  useEffect(() => {
    if (liveGpsTrackingState !== undefined) return;
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      setGpsTrackingState('unavailable');
      setGpsStatus('Geolocalización no disponible en este navegador.');
      return;
    }

    setGpsTrackingState('detecting');
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (simulatedGpsActiveRef.current) return;
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lon = Number(pos.coords.longitude.toFixed(5));
        const accuracyM = Math.max(1, Math.round(pos.coords.accuracy));
        const updatedAt = new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

        setUserGpsPosition({ lat, lon, accuracyM, updatedAt, isSimulated: false });
        setGpsTrackingState('active');
        setGpsStatus(`GPS en vivo activo (±${accuracyM} m · act. ${updatedAt}).`);

        if (!gpsAutoAppliedRef.current) {
          gpsAutoAppliedRef.current = true;
          const distToTomeMenqueM = haversineDistanceMeters(lat, lon, -36.56, -72.93);
          if (distToTomeMenqueM <= 45000) {
            onSelectLocation([lat, lon]);
            mapRef.current?.flyTo([lat, lon], 15, { duration: 0.7 });
          }
        }
      },
      (err) => {
        if (simulatedGpsActiveRef.current) return;
        if (err.code === err.PERMISSION_DENIED) {
          setGpsTrackingState('denied');
          setGpsStatus('Permiso de ubicación denegado. Toque "Usar mi GPS" o seleccione un punto en el mapa.');
        } else {
          setGpsTrackingState('unavailable');
          setGpsStatus('Señal GPS no disponible por ahora. Puede tocar el mapa para evaluar un punto.');
        }
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 10000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [liveGpsTrackingState]);

  useEffect(() => {
    if (countdownSec === null || countdownSec <= 0) return;
    const id = window.setInterval(() => {
      setCountdownSec((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [countdownSec]);

  // Fetch optional live OpenStreetMap Overpass fire hydrants & merge deduplicated points
  useEffect(() => {
    let active = true;
    fetch('/api/hydrants')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { hydrants?: FireHydrantPoint[] } | null) => {
        if (!active || !data?.hydrants?.length) return;
        const extraOsm = data.hydrants.filter(
          (osmH) =>
            !HYDRANTS.some((localH) => haversineDistanceMeters(osmH.lat, osmH.lon, localH.lat, localH.lon) < 25)
        );
        if (extraOsm.length > 0) {
          setAllHydrants([...HYDRANTS, ...extraOsm]);
        }
      })
      .catch(() => {
        // Keep curated local hydrants
      });
    return () => {
      active = false;
    };
  }, []);

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [-36.5085, -72.9275],
      zoom: 14,
      zoomControl: true,
    });

    const satelliteLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        attribution:
          '&copy; Esri World Imagery · GIRD Tomé–Menque (SHOA / CONAF / SENAPRED)',
        maxZoom: 18,
        zIndex: 1,
      }
    ).addTo(map);
    satelliteTileLayerRef.current = satelliteLayer;

    const satelliteTransLayer = L.tileLayer(
      'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 18,
        zIndex: 3,
        opacity: 0.85,
      }
    ).addTo(map);
    satelliteTransLayerRef.current = satelliteTransLayer;

    const satelliteLabelsLayer = L.tileLayer(
      'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 18,
        zIndex: 4,
        opacity: 0.95,
      }
    ).addTo(map);
    satelliteLabelsLayerRef.current = satelliteLabelsLayer;

    const osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; OpenStreetMap · Capas GIRD Tomé–Menque (SHOA / CONAF / SENAPRED)',
      maxZoom: 18,
      zIndex: 1,
    });
    osmTileLayerRef.current = osmLayer;

    const stylizedLayer = L.imageOverlay(evacIufMapUrl, STYLIZED_IUF_MAP_BOUNDS, {
      opacity: 0,
      interactive: false,
      zIndex: 2,
      alt: 'Mapa estilizado de alto contraste de zonas IUF y vías críticas de evacuación en Tomé y Menque',
    });
    stylizedOverlayRef.current = stylizedLayer;

    const groups: Record<string, L.LayerGroup> = {
      forestGrid: L.layerGroup().addTo(map),
      zait: L.layerGroup().addTo(map),
      iuf: L.layerGroup().addTo(map),
      fireProjections: L.layerGroup().addTo(map),
      windVectors: L.layerGroup().addTo(map),
      evacRoutes: L.layerGroup().addTo(map),
      safeZones: L.layerGroup().addTo(map),
      waterApr: L.layerGroup().addTo(map),
      supplyZones: L.layerGroup().addTo(map),
      hydrants: L.layerGroup().addTo(map),
      sciFacilities: L.layerGroup().addTo(map),
      quakes: L.layerGroup().addTo(map),
      reports: L.layerGroup().addTo(map),
    };

    const heatmap = new ThermalHeatmapLayer([], 48).addTo(map);
    heatmapLayerRef.current = heatmap;
    layerGroupsRef.current = groups;
    activeGridLayerRef.current = L.layerGroup().addTo(map);
    simLayerRef.current = L.layerGroup().addTo(map);
    gpsLayerRef.current = L.layerGroup().addTo(map);
    customPoiLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', (ev: L.LeafletMouseEvent) => {
      const coords: [number, number] = [Number(ev.latlng.lat.toFixed(5)), Number(ev.latlng.lng.toFixed(5))];
      if (customPoiModeRef.current) {
        setCustomPoi(coords);
        setCustomPoiMode(false);
        customPoiModeRef.current = false;
      } else {
        onSelectLocation(coords);
      }
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      osmTileLayerRef.current = null;
      satelliteTileLayerRef.current = null;
      satelliteTransLayerRef.current = null;
      satelliteLabelsLayerRef.current = null;
      stylizedOverlayRef.current = null;
      heatmapLayerRef.current = null;
      activeGridLayerRef.current = null;
      gpsLayerRef.current = null;
      customPoiLayerRef.current = null;
    };
  }, []);

  // Sync Satellite, OSM & Stylized IUF Base Layers
  useEffect(() => {
    const map = mapRef.current;
    const osm = osmTileLayerRef.current;
    const sat = satelliteTileLayerRef.current;
    const satTrans = satelliteTransLayerRef.current;
    const satLabels = satelliteLabelsLayerRef.current;
    const stylized = stylizedOverlayRef.current;
    if (!map || !osm || !sat || !satTrans || !satLabels || !stylized) return;

    const useSat = baseMapMode === 'satellite' || baseMapMode === 'satellite_iuf';
    if (useSat) {
      if (!map.hasLayer(sat)) sat.addTo(map);
      if (!map.hasLayer(satTrans)) satTrans.addTo(map);
      if (!map.hasLayer(satLabels)) satLabels.addTo(map);
      if (map.hasLayer(osm)) map.removeLayer(osm);
      sat.setOpacity(1);
      satTrans.setOpacity(0.85);
      satLabels.setOpacity(0.95);
    } else {
      if (!map.hasLayer(osm)) osm.addTo(map);
      if (map.hasLayer(sat)) map.removeLayer(sat);
      if (map.hasLayer(satTrans)) map.removeLayer(satTrans);
      if (map.hasLayer(satLabels)) map.removeLayer(satLabels);
    }

    if (baseMapMode === 'satellite') {
      if (map.hasLayer(stylized)) map.removeLayer(stylized);
      stylized.setOpacity(0);
    } else if (baseMapMode === 'satellite_iuf') {
      stylized.setUrl(evacIufMapUrl);
      if (!map.hasLayer(stylized)) stylized.addTo(map);
      stylized.setOpacity(stylizedBaseOpacity);
    } else if (baseMapMode === 'evac_iuf') {
      stylized.setUrl(evacIufMapUrl);
      if (!map.hasLayer(stylized)) stylized.addTo(map);
      osm.setOpacity(0.18);
      stylized.setOpacity(stylizedBaseOpacity);
    } else if (baseMapMode === 'stylized') {
      stylized.setUrl(stylizedIufMapUrl);
      if (!map.hasLayer(stylized)) stylized.addTo(map);
      osm.setOpacity(0.06);
      stylized.setOpacity(1);
    } else if (baseMapMode === 'hybrid') {
      stylized.setUrl(stylizedIufMapUrl);
      if (!map.hasLayer(stylized)) stylized.addTo(map);
      osm.setOpacity(1);
      stylized.setOpacity(stylizedBaseOpacity);
    } else {
      if (map.hasLayer(stylized)) map.removeLayer(stylized);
      osm.setOpacity(1);
      stylized.setOpacity(0);
    }
  }, [baseMapMode, stylizedBaseOpacity]);

  // Populate CONAF / CORMA Tactical Cartographic Grid (clean UTM 18H corner labels, zero clutter)
  useEffect(() => {
    const g = layerGroupsRef.current;
    if (!g.forestGrid) return;

    g.forestGrid.clearLayers();
    if (!layers.forestGrid) return;

    visibleForestGridCells.forEach((cell) => {
      const styleMeta = GRID_PRIORITY_META[cell.priority];
      const isPriorityIuf = cell.priority === 'critica_iuf' || cell.priority === 'alta_iuf';
      L.rectangle(cell.bounds, {
        color: styleMeta.stroke,
        weight: cell.priority === 'critica_iuf' ? 1.35 : isPriorityIuf ? 0.95 : 0.65,
        opacity: cell.priority === 'critica_iuf' ? 0.72 : isPriorityIuf ? 0.48 : 0.28,
        fillColor: styleMeta.fill,
        fillOpacity: styleMeta.fillOpacity,
        dashArray: cell.priority === 'critica_iuf' ? undefined : '3 4',
      })
        .bindPopup(
          `<div class="text-xs space-y-1.5 max-w-[280px]">
            <div class="flex items-center justify-between gap-2 border-b border-slate-200 pb-1">
              <strong style="color:${styleMeta.stroke}">Cuadrante CONAF/CORMA ${cell.code}</strong>
              <span class="font-mono text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-slate-100 text-slate-900">${cell.conafPriorityCode}</span>
            </div>
            <div class="font-mono text-[11px] text-slate-600">UTM WGS84: <strong>${cell.utmCode}</strong> · ${cell.sector}</div>
            <div><strong>Combustible:</strong> ${cell.fuelModel}</div>
            ${cell.iufZoneName ? `<div><strong>Interfaz IUF:</strong> ${cell.iufZoneName}</div>` : ''}
            ${cell.zaitZoneName ? `<div><strong>Borde ZAIT:</strong> ${cell.zaitZoneName}</div>` : ''}
            <div>Recursos: <strong>${cell.hydrantCount}</strong> grifo(s) · <strong>${cell.safeZoneCount}</strong> zona(s) segura(s) · <strong>${cell.supplyZoneCount}</strong> abast.</div>
            <div class="pt-1 border-t border-slate-200 text-slate-800"><strong>Protocolo:</strong> ${cell.dispatchProtocol}</div>
          </div>`
        )
        .addTo(g.forestGrid);

      // Subtle corner-anchored cartographic label (no heavy opaque pills blocking terrain)
      if (isPriorityIuf) {
        const [[south, west], [north]] = cell.bounds;
        const cornerLat = north - (north - south) * 0.14;
        const cornerLon = west + 0.0014;
        const gridLabelIcon = L.divIcon({
          className: 'gird-conaf-grid-label',
          iconSize: [62, 14],
          iconAnchor: [0, 7],
          html: `<div style="pointer-events:none;font-family:ui-monospace,monospace;font-size:9.5px;font-weight:800;line-height:1.1;color:${styleMeta.stroke};text-shadow:0 0 3px #ffffff,0 0 3px #ffffff,0 1px 2px #ffffff;white-space:nowrap;">${cell.conafPriorityCode}·${cell.code}</div>`,
        });
        L.marker([cornerLat, cornerLon], { icon: gridLabelIcon, interactive: false }).addTo(g.forestGrid);
      }
    });
  }, [layers.forestGrid, visibleForestGridCells]);

  // Active CONAF / CORMA Quadrant Highlight Border
  useEffect(() => {
    const activeLayer = activeGridLayerRef.current;
    if (!activeLayer) return;
    activeLayer.clearLayers();
    if (!layers.forestGrid || !activeGridCell) return;

    L.rectangle(activeGridCell.bounds, {
      color: '#b91c1c',
      weight: 2.4,
      opacity: 0.92,
      fill: false,
      interactive: false,
    }).addTo(activeLayer);
  }, [layers.forestGrid, activeGridCell]);

  // Populate static GeoJSON layers
  useEffect(() => {
    const map = mapRef.current;
    const g = layerGroupsRef.current;
    if (!map || !g.zait) return;

    g.zait.clearLayers();
    if (layers.zait) {
      ZAIT_POLYGONS.forEach((poly) => {
        L.polygon(poly.coordinates, {
          color: '#dc2626',
          weight: 2,
          fillColor: '#ef4444',
          fillOpacity: 0.25,
          dashArray: '4 4',
        })
          .bindPopup(
            `<div class="text-xs space-y-1">
              <strong class="text-red-600">${poly.name}</strong>
              <div>${poly.cotaOrFuel}</div>
              <div>${poly.description}</div>
            </div>`
          )
          .addTo(g.zait);
      });
    }

    g.iuf.clearLayers();
    if (layers.iuf) {
      IUF_POLYGONS.forEach((poly) => {
        L.polygon(poly.coordinates, {
          color: '#ea580c',
          weight: 1.8,
          fillColor: '#f97316',
          fillOpacity: 0.16,
        })
          .bindPopup(
            `<div class="text-xs space-y-1">
              <strong class="text-orange-600">${poly.name}</strong>
              <div>Combustible: ${poly.cotaOrFuel}</div>
              <div>${poly.description}</div>
            </div>`
          )
          .addTo(g.iuf);
      });
    }

    g.evacRoutes.clearLayers();
    if (layers.evacRoutes) {
      EVACUATION_ROUTES.forEach((route) => {
        const isDual = route.hazard === 'dual';
        const haloColor = isDual ? '#fb923c' : '#38bdf8';
        const lineColor = isDual ? '#ea580c' : '#0284c7';

        // Halo pulsante exterior de alta visibilidad en emergencia
        L.polyline(route.coordinates, {
          color: haloColor,
          weight: 10,
          opacity: 0.42,
          interactive: false,
          className: 'gird-evac-route-halo',
        }).addTo(g.evacRoutes);

        // Trazado direccional animado hacia Zona Segura
        L.polyline(route.coordinates, {
          color: lineColor,
          weight: 4.5,
          dashArray: '10 8',
          opacity: 0.96,
          className: 'gird-evac-route-flow',
        })
          .bindPopup(
            `<div class="text-xs space-y-1">
              <strong class="text-sky-700">${route.name}</strong>
              <div>Distancia aproximada: <strong>${route.distanceM} m</strong></div>
              <div>Amenaza: ${route.hazard.toUpperCase()} · Ruta pulsante activa</div>
            </div>`
          )
          .addTo(g.evacRoutes);

        // Marcador direccional pulsante en el tramo final hacia la Zona Segura
        if (route.coordinates.length >= 2) {
          const prev = route.coordinates[route.coordinates.length - 2];
          const dest = route.coordinates[route.coordinates.length - 1];
          const midLat = (prev[0] + dest[0]) / 2;
          const midLon = (prev[1] + dest[1]) / 2;
          const dLat = dest[0] - prev[0];
          const dLon = (dest[1] - prev[1]) * Math.cos((prev[0] * Math.PI) / 180);
          const bearingDeg = (Math.atan2(dLon, dLat) * 180) / Math.PI;

          const chevronIcon = L.divIcon({
            className: 'gird-evac-arrow-pulse',
            iconSize: [24, 24],
            iconAnchor: [12, 12],
            html: `<div style="width:24px;height:24px;display:flex;align-items:center;justify-content:center;">
              <svg width="20" height="20" viewBox="0 0 24 24" style="transform:rotate(${bearingDeg.toFixed(1)}deg);filter:drop-shadow(0 1px 3px rgba(15,23,42,0.5));">
                <polygon points="12,2 21,20 12,15 3,20" fill="${lineColor}" stroke="#ffffff" stroke-width="2" />
              </svg>
            </div>`,
          });
          L.marker([midLat, midLon], { icon: chevronIcon, interactive: false }).addTo(g.evacRoutes);
        }
      });
    }

    g.safeZones.clearLayers();
    if (layers.safeZones) {
      SAFE_ZONES.forEach((sz) => {
        L.circleMarker([sz.lat, sz.lon], {
          radius: 9,
          color: '#065f46',
          weight: 2.5,
          fillColor: '#10b981',
          fillOpacity: 0.9,
        })
          .bindPopup(
            `<div class="text-xs space-y-1">
              <strong class="text-emerald-700">${sz.name}</strong>
              <div>Cota: <strong>${sz.elevationM} msnm</strong> · Capacidad: ${sz.capacityPersons} pers.</div>
              <div>Cobertura: ${sz.hazardScope}</div>
              <div>${sz.accessNote}</div>
            </div>`
          )
          .addTo(g.safeZones);
      });
    }

    if (g.waterApr) {
      g.waterApr.clearLayers();
      if (layers.waterApr) {
        RURAL_WATER_POINTS.forEach((wp) => {
          const kindColor =
            wp.waterKind === 'estanque_apr'
              ? '#0284c7'
              : wp.waterKind === 'piscina_forestal'
                ? '#0369a1'
                : wp.waterKind === 'helipunto'
                  ? '#4f46e5'
                  : '#0d9488';
          const shortTag = wp.code.split('-')[0] || 'APR';
          const accessLabel =
            wp.truckAccess === 'aljibe_pesado'
              ? 'Aljibe Pesado'
              : wp.truckAccess === 'carro_forestal_4x4'
                ? 'Carro Forestal 4x4'
                : 'Motobomba / Aéreo';
          const statusLabel = wp.operationalStatus === 'operativo' ? 'Operativo' : 'Reserva Parcial';

          const aprIcon = L.divIcon({
            className: 'gird-apr-water-marker',
            iconSize: [34, 22],
            iconAnchor: [17, 11],
            popupAnchor: [0, -11],
            html: `<div style="min-width:32px;height:22px;padding:0 4px;border-radius:6px;background:${kindColor};border:2px solid #ffffff;box-shadow:0 2px 5px rgba(15,23,42,0.42);display:flex;align-items:center;justify-content:center;color:#ffffff;font-family:ui-monospace,monospace;font-size:10px;font-weight:800;letter-spacing:-0.02em;">${shortTag}</div>`,
          });

          L.marker([wp.lat, wp.lon], { icon: aprIcon })
            .bindPopup(
              `<div class="text-xs space-y-1 max-w-[250px]">
                <strong style="color:${kindColor}">${wp.code} · ${wp.name}</strong>
                <div>Sector: <strong>${wp.sector}</strong> · Estado: <strong>${statusLabel}</strong></div>
                <div>Capacidad: <strong>${wp.capacityLiters.toLocaleString('es-CL')} L</strong> · Acceso: <strong>${accessLabel}</strong></div>
                <div>Acople: ${wp.couplingSpec}</div>
                <div class="text-slate-600">${wp.accessNote}</div>
              </div>`
            )
            .addTo(g.waterApr);
        });
      }
    }

    g.supplyZones.clearLayers();
    if (layers.supplyZones) {
      SUPPLY_ZONES.forEach((sup) => {
        L.circleMarker([sup.lat, sup.lon], {
          radius: 9,
          color: '#1e3a8a',
          weight: 2.5,
          fillColor: '#2563eb',
          fillOpacity: 0.92,
        })
          .bindPopup(
            `<div class="text-xs space-y-1 max-w-[240px]">
              <strong class="text-blue-700">${sup.code} · ${sup.name}</strong>
              <div>Agua: <strong>${sup.waterLiters.toLocaleString('es-CL')} L</strong> · Raciones 72h: <strong>${sup.foodRations72h}</strong></div>
              <div>Energía: ${sup.powerBackup}</div>
              <div>Salud: ${sup.medicalSupport}</div>
              <div>Insumos: ${sup.suppliesList.join(', ')}</div>
            </div>`
          )
          .addTo(g.supplyZones);
      });
    }

    if (g.hydrants) {
      g.hydrants.clearLayers();
      if (layers.hydrants) {
        const nearestId = nearestHydrantInfo?.hydrant.id;
        visibleHydrantsOnMap.forEach((hyd) => {
          const distM = haversineDistanceMeters(selectedLocation[0], selectedLocation[1], hyd.lat, hyd.lon);
          const isNearest = hyd.id === nearestId;
          const statusLabel =
            hyd.status === 'operativo'
              ? 'Operativo'
              : hyd.status === 'baja_presion'
                ? 'Baja Presión'
                : 'En Mantención';
          const typeLabel =
            hyd.hydrantType === 'grifo_rural_apr'
              ? 'Grifo Rural / Boca APR'
              : hyd.hydrantType === 'subterraneo'
                ? 'Grifo Subterráneo'
                : 'Grifo de Columna';

          const badgeColor =
            hyd.status === 'mantencion'
              ? '#64748b'
              : hyd.status === 'baja_presion'
                ? '#d97706'
                : hyd.hydrantType === 'grifo_rural_apr'
                  ? '#0284c7'
                  : '#dc2626';

          L.circleMarker([hyd.lat, hyd.lon], {
            radius: isNearest ? 8.5 : 5.5,
            color: isNearest ? '#fef08a' : '#ffffff',
            weight: isNearest ? 2.5 : 1.5,
            fillColor: badgeColor,
            fillOpacity: 0.94,
          })
            .bindPopup(
              `<div class="text-xs space-y-1 max-w-[250px]">
                <strong style="color:${badgeColor}">Grifo ${hyd.code} · ${statusLabel}</strong>
                <div><strong>${hyd.address}</strong></div>
                <div>Sector: ${hyd.sector} · ${typeLabel}</div>
                <div>Caudal ref.: <strong>${hyd.flowLpm.toLocaleString('es-CL')} L/min</strong> · ${hyd.operator}</div>
                <div>Distancia desde punto evaluado: <strong>${distM} m</strong></div>
                <div class="text-slate-500">Fuente: ${hyd.source}</div>
                ${hyd.note ? `<div><em>${hyd.note}</em></div>` : ''}
              </div>`
            )
            .addTo(g.hydrants);
        });
      }
    }

    if (g.sciFacilities) {
      g.sciFacilities.clearLayers();
      if (layers.sciFacilities) {
        SCI_FACILITIES.forEach((fac) => {
          const isActivePc = fac.id === sciState.activePcFacilityId;
          const isActiveAcv = fac.id === sciState.activeAcvFacilityId;
          const isActive = isActivePc || isActiveAcv;
          const bg =
            fac.kind === 'pc'
              ? '#1e3a8a'
              : fac.kind === 'acv'
                ? '#b45309'
                : fac.kind === 'helibase'
                  ? '#7c3aed'
                  : '#0f766e';
          const ring = isActive ? '#22c55e' : '#ffffff';
          const kindLabel =
            fac.kind === 'pc'
              ? 'Puesto de Comando (PC)'
              : fac.kind === 'acv'
                ? 'Área de Espera (ACV / Staging)'
                : fac.kind === 'helibase'
                  ? 'Helibase / Helipunto SCI'
                  : 'División Geográfica SCI';

          const sciIcon = L.divIcon({
            className: 'gird-sci-facility-marker',
            iconSize: [42, 22],
            iconAnchor: [21, 11],
            popupAnchor: [0, -11],
            html: `<div style="min-width:38px;height:22px;padding:0 5px;border-radius:6px;background:${bg};border:2px solid ${ring};box-shadow:0 2px 6px rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;color:#ffffff;font-family:ui-monospace,monospace;font-size:10px;font-weight:800;letter-spacing:-0.02em;white-space:nowrap;">${fac.code}${isActive ? '★' : ''}</div>`,
          });

          L.marker([fac.lat, fac.lon], { icon: sciIcon, zIndexOffset: isActive ? 450 : 200 })
            .bindPopup(
              `<div class="text-xs space-y-1 max-w-[260px]">
                <strong style="color:${bg}">${fac.code} · ${kindLabel}</strong>
                ${isActive ? '<div class="font-bold text-emerald-700">★ INSTALACIÓN ACTIVA EN SCI ACTUAL</div>' : ''}
                <div><strong>${fac.name}</strong></div>
                <div>Sector: ${fac.sector} · Cota: <strong>${fac.elevationM} msnm</strong></div>
                <div>Canal VHF: <strong>${fac.vhfChannel}</strong></div>
                <div>${fac.capacityNote}</div>
                <div class="text-slate-500">${fac.safetyNote}</div>
              </div>`
            )
            .addTo(g.sciFacilities);
        });
      }
    }
  }, [layers, visibleHydrantsOnMap, selectedLocation, nearestHydrantInfo, sciState]);

  /**
   * Dibuja vectores de dirección del viento superpuestos directamente sobre cada marcador
   * de incendio activo y proyecta su cono de propagación estimado según la velocidad y
   * dirección actual del viento del módulo meteorológico.
   */
  const drawWindVectorsAndSpreadCones = (
    targetGroup: L.LayerGroup,
    projections: FireSpreadProjection[]
  ): void => {
    projections.forEach((proj) => {
      const origin: [number, number] = [proj.firePoint.lat, proj.firePoint.lon];

      // 1. Cono de propagación estimado del incendio (sector angular ±coneHalfAngleDeg)
      L.polygon(proj.spreadConePolygon, {
        color: '#dc2626',
        weight: 2,
        dashArray: '5 4',
        fillColor: '#f97316',
        fillOpacity: 0.14,
      })
        .bindPopup(
          `<div class="text-xs space-y-1">
            <strong class="text-red-700">Cono de Propagación Estimado</strong>
            <div>Foco: ${proj.firePoint.label}</div>
            <div>Dirección viento: <strong>${proj.windFromCardinal} (${proj.windFromDeg}°)</strong> → Avance hacia <strong>${proj.spreadToCardinal} (${proj.spreadToDeg}°)</strong></div>
            <div>Velocidad viento: <strong>${proj.windSpeedKmh} km/h</strong> (Ráfagas ${proj.windGustsKmh} km/h)</div>
            <div>Apertura del cono: <strong>±${proj.coneHalfAngleDeg}°</strong> · Alcance 4h: <strong>${(proj.isochrones[2].headDistanceM / 1000).toFixed(2)} km</strong></div>
          </div>`
        )
        .addTo(targetGroup);

      // 2. Polígonos isócronos (+4h, +2h, +1h) dentro del frente de avance
      const styleByHour: Record<1 | 2 | 4, L.PathOptions> = {
        4: { color: '#eab308', weight: 1.8, dashArray: '6 5', fillColor: '#facc15', fillOpacity: 0.1 },
        2: { color: '#ea580c', weight: 2.2, dashArray: '4 3', fillColor: '#fb923c', fillOpacity: 0.16 },
        1: { color: '#b91c1c', weight: 2.5, fillColor: '#ef4444', fillOpacity: 0.24 },
      };

      [...proj.isochrones].reverse().forEach((iso) => {
        L.polygon(iso.polygon, styleByHour[iso.hours])
          .bindPopup(
            `<div class="text-xs space-y-1">
              <strong class="text-red-700">Proyección Incendio ${iso.label}</strong>
              <div>Foco: ${proj.firePoint.label}</div>
              <div>Avance cabeza: <strong>${iso.headDistanceM} m</strong> · Ancho flanco: ${iso.flankWidthM} m</div>
              <div>Área estimada: <strong>${iso.areaHectares} ha</strong></div>
              <div>Propagación hacia <strong>${proj.spreadToCardinal} (${proj.spreadToDeg}°)</strong> a ${proj.rateOfSpreadMPerHour} m/h</div>
            </div>`
          )
          .addTo(targetGroup);
      });

      // 3. Eje vectorial de dirección del viento desde el marcador de incendio activo
      L.polyline([origin, proj.windVectorTip], {
        color: '#0369a1',
        weight: 3.2,
        opacity: 0.95,
      }).addTo(targetGroup);

      // Punta de flecha orientada hacia el vector de propagación del viento
      const tipArrowIcon = L.divIcon({
        className: 'gird-fire-wind-tip',
        iconSize: [24, 24],
        iconAnchor: [12, 12],
        html: `<div style="transform: rotate(${proj.spreadToDeg}deg); width: 24px; height: 24px; display: flex; align-items: center; justify-content: center;">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="#0369a1" stroke="#ffffff" stroke-width="1.5">
            <polygon points="12,2 20,20 12,15 4,20" />
          </svg>
        </div>`,
      });
      L.marker(proj.windVectorTip, { icon: tipArrowIcon, interactive: false }).addTo(targetGroup);

      // 4. Marcador base de incendio activo
      L.circleMarker(origin, {
        radius: 10,
        color: '#fef08a',
        weight: 2.5,
        fillColor: '#dc2626',
        fillOpacity: 1,
      })
        .bindPopup(
          `<div class="text-xs space-y-1">
            <strong class="text-red-700">${proj.firePoint.label}</strong>
            <div>Fuente: ${proj.firePoint.source} · Intensidad: ${proj.firePoint.intensityMw} MW</div>
            <div>Viento actual: <strong>${proj.windSpeedKmh} km/h</strong> desde ${proj.windFromCardinal} (${proj.windFromDeg}°)</div>
            <div>Vector propagación: <strong>${proj.rateOfSpreadMPerHour} m/h</strong> hacia <strong>${proj.spreadToCardinal} (${proj.spreadToDeg}°)</strong></div>
          </div>`
        )
        .addTo(targetGroup);

      // 5. Vector de dirección del viento superpuesto directamente sobre el marcador del incendio
      const superimposedWindIcon = L.divIcon({
        className: 'gird-fire-superimposed-wind',
        iconSize: [52, 52],
        iconAnchor: [26, 26],
        html: `<div style="position: relative; width: 52px; height: 52px; pointer-events: none;">
          <div style="transform: rotate(${proj.spreadToDeg}deg); width: 52px; height: 52px; display: flex; align-items: center; justify-content: center;">
            <svg width="38" height="38" viewBox="0 0 36 36" fill="none">
              <circle cx="18" cy="18" r="15" stroke="#ffffff" stroke-width="1.8" stroke-dasharray="3 2" fill="rgba(2,132,199,0.22)" />
              <line x1="18" y1="29" x2="18" y2="7" stroke="#0284c7" stroke-width="3.2" stroke-linecap="round" />
              <polyline points="12,13 18,6 24,13" stroke="#ffffff" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round" />
              <polyline points="12,13 18,6 24,13" stroke="#0284c7" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </div>
          <div style="position: absolute; bottom: -10px; left: 50%; transform: translateX(-50%); background: rgba(15,23,42,0.88); color: #fff; font-family: monospace; font-size: 9px; font-weight: 700; padding: 1px 4px; border-radius: 4px; white-space: nowrap;">
            ${proj.windSpeedKmh}km/h ${proj.spreadToCardinal}
          </div>
        </div>`,
      });
      L.marker(origin, { icon: superimposedWindIcon, interactive: false }).addTo(targetGroup);
    });
  };

  // Dynamic Wildfire Heatmap, Fire Spread Cones (including thermalAnomalies cones) & Superimposed Wind Vectors
  useEffect(() => {
    const g = layerGroupsRef.current;
    const heatmap = heatmapLayerRef.current;
    if (!g.fireProjections || !g.windVectors || !heatmap) return;

    g.fireProjections.clearLayers();
    if (layers.fireHeatmap) {
      // 1. Renderizar polígonos de Cono de Propagación desde los puntos de thermalAnomalies
      thermalPropagationCones.forEach((cone) => {
        const isActiveAnomaly = cone.anomaly.status === 'activo';
        L.polygon(cone.polygonCoords, {
          color: isActiveAnomaly ? '#dc2626' : '#d97706',
          weight: isActiveAnomaly ? 2.4 : 1.8,
          dashArray: isActiveAnomaly ? undefined : '6 5',
          fillColor: isActiveAnomaly ? '#ef4444' : '#f59e0b',
          fillOpacity: isActiveAnomaly ? 0.22 : 0.14,
        })
          .bindPopup(
            `<div class="text-xs space-y-1">
              <strong class="text-orange-700">Cono de Propagación · ${cone.anomaly.sector}</strong>
              <div>Estado foco: <strong>${cone.anomaly.status.toUpperCase()}</strong> (FRP ${cone.anomaly.frpMw} MW)</div>
              <div>Dirección viento: <strong>${cone.spreadDirCardinal} (${cone.spreadDirDeg}°)</strong> · Velocidad: <strong>${cone.windSpeedKmh} km/h</strong></div>
              <div>Radio estimado por viento: <strong>${(cone.radiusM / 1000).toFixed(2)} km</strong> (±${cone.halfAngleDeg}°)</div>
              <div>Sectores cercanos en trayectoria: <strong>${
                cone.nearbySectors.length > 0 ? cone.nearbySectors.join(', ') : 'Sin centros poblados directos en el cono'
              }</strong></div>
            </div>`
          )
          .addTo(g.fireProjections);

        // Vector de viento superpuesto desde el foco de thermalAnomalies
        L.polyline([[cone.anomaly.lat, cone.anomaly.lon], cone.coneTip], {
          color: '#0284c7',
          weight: 2.5,
          dashArray: '4 4',
          opacity: 0.85,
        }).addTo(g.fireProjections);
      });

      // 2. Renderizar mapa de calor y proyecciones completas para focos activos o simulados
      if (fireProjections.length > 0) {
        const allHeatNodes = fireProjections.flatMap((p) => p.heatNodes);
        heatmap.setPoints(allHeatNodes);
        drawWindVectorsAndSpreadCones(g.fireProjections, fireProjections);
      } else {
        // Si no hay foco rojo activo, proyectar mapa de calor tenue sobre focos de vigilancia thermalAnomalies
        const watchHeatNodes = thermalPropagationCones.map((c) => ({
          lat: c.anomaly.lat,
          lon: c.anomaly.lon,
          weight: c.anomaly.status === 'activo' ? 0.95 : 0.45,
        }));
        heatmap.setPoints(watchHeatNodes);
      }
    } else {
      heatmap.setPoints([]);
    }

    // Wind Direction Field Vectors across Menque / Dichato / Coliumo / Tomé / Rafael
    g.windVectors.clearLayers();
    if (layers.windVectors) {
      const windAnchors: Array<[number, number, string]> = [
        [-36.5085, -72.9275, 'Menque'],
        [-36.5486, -72.9325, 'Dichato'],
        [-36.5565, -72.957, 'Coliumo'],
        [-36.5935, -72.9765, 'Cocholguín'],
        [-36.6176, -72.9569, 'Tomé Centro'],
        [-36.6285, -72.796, 'Rafael'],
      ];

      windAnchors.forEach(([lat, lon, sectorName]) => {
        const icon = L.divIcon({
          className: 'gird-wind-arrow-icon',
          iconSize: [34, 34],
          iconAnchor: [17, 17],
          html: `<div style="transform: rotate(${effectiveWind.spreadToDeg}deg); width: 34px; height: 34px; display: flex; align-items: center; justify-content: center;">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="filter: drop-shadow(0 1px 2px rgba(255,255,255,0.9));">
              <line x1="12" y1="20" x2="12" y2="4" />
              <polyline points="6 10 12 4 18 10" />
            </svg>
          </div>`,
        });

        L.marker([lat, lon], { icon, interactive: true })
          .bindPopup(
            `<div class="text-xs space-y-1">
              <strong>Vector de Viento · ${sectorName}</strong>
              <div>Viento desde: <strong>${effectiveWind.fromDeg}° (${effectiveWind.fromCardinal})</strong></div>
              <div>Propagación hacia: <strong>${effectiveWind.spreadToDeg}° (${effectiveWind.spreadToCardinal})</strong></div>
              <div>Velocidad: <strong>${Math.round(effectiveWind.speedKmh)} km/h</strong> · Ráfagas: ${Math.round(effectiveWind.gustsKmh)} km/h</div>
            </div>`
          )
          .addTo(g.windVectors);
      });
    }
  }, [fireProjections, thermalPropagationCones, effectiveWind, layers.fireHeatmap, layers.windVectors]);

  // Dynamic Layers: Earthquakes (with integrated CSS keyframe waves for M2.5+) + Thermal Anomalies + Community Reports
  useEffect(() => {
    const g = layerGroupsRef.current;
    if (!g.quakes || !g.reports) return;

    g.quakes.clearLayers();
    quakeMarkerMapRef.current = {};

    if (layers.quakes) {
      earthquakes.slice(0, 15).forEach((eq) => {
        const distToTomeKm = haversineDistanceMeters(-36.6176, -72.9569, eq.lat, eq.lon) / 1000;
        const isCritical = eq.magnitude >= 5.5 || eq.tsunamiEvaluation === 'alerta_tsunami';
        const isModerate =
          eq.magnitude >= 4.0 || eq.tsunamiEvaluation === 'evaluacion_shoa' || distToTomeKm <= 80;
        const waveColor = isCritical ? '#dc2626' : isModerate ? '#ea580c' : '#0284c7';
        const coreBg = isCritical ? '#dc2626' : isModerate ? '#ea580c' : '#0284c7';
        const isM25Plus = eq.magnitude >= 2.5;
        const isFocused = focusedQuakeId === eq.id;

        const popupHtml = `<div class="text-xs space-y-1">
          <strong>Sismo M${eq.magnitude.toFixed(1)} · ${eq.place}</strong>
          <div>Profundidad: ${eq.depthKm} km · Distancia a Tomé: ${distToTomeKm.toFixed(1)} km</div>
          <div>TSUNAMI/SHOA: ${
            eq.tsunamiEvaluation === 'alerta_tsunami'
              ? 'Alerta Tsunami SNAM'
              : eq.tsunamiEvaluation === 'evaluacion_shoa'
                ? 'En evaluación SHOA'
                : 'Sin amenaza tsunami'
          }</div>
          <div>Fuente: ${eq.source}</div>
        </div>`;

        if (isM25Plus && showLeafletQuakeWaves) {
          const ringSize = Math.round(Math.max(66, Math.min(108, eq.magnitude * 13.5)));
          const coreSize = Math.round(Math.max(24, Math.min(34, 18 + eq.magnitude * 2.2)));
          const waveDuration = isCritical ? '1.35s' : isModerate ? '1.85s' : '2.45s';
          const focusHalo = isFocused
            ? `<circle cx="40" cy="40" r="19" fill="none" stroke="#0f172a" stroke-width="2" stroke-dasharray="3 2" />`
            : '';

          const integratedWaveMarkerIcon = L.divIcon({
            className: 'gird-map-quake-marker-icon',
            iconSize: [ringSize, ringSize],
            iconAnchor: [ringSize / 2, ringSize / 2],
            popupAnchor: [0, -(coreSize / 2 + 4)],
            html: `<div style="position:relative;width:${ringSize}px;height:${ringSize}px;display:flex;align-items:center;justify-content:center;--wave-duration:${waveDuration};">
              <svg width="${ringSize}" height="${ringSize}" viewBox="0 0 80 80" style="position:absolute;inset:0;overflow:visible;pointer-events:none;">
                <circle cx="40" cy="40" r="14" fill="none" stroke="${waveColor}" stroke-width="2" class="gird-map-quake-wave-ring" />
                <circle cx="40" cy="40" r="14" fill="none" stroke="${waveColor}" stroke-width="1.5" class="gird-map-quake-wave-ring-delayed" />
                <circle cx="40" cy="40" r="14" fill="none" stroke="${waveColor}" stroke-width="1.1" class="gird-map-quake-wave-ring-outer" />
                ${focusHalo}
              </svg>
              <button
                type="button"
                aria-label="Sismo M${eq.magnitude.toFixed(1)} en ${eq.place}"
                class="gird-map-quake-core"
                style="position:relative;z-index:2;width:${coreSize}px;height:${coreSize}px;border-radius:9999px;background:${coreBg};color:#ffffff;border:2px solid #ffffff;box-shadow:0 2px 8px rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;font-weight:800;line-height:1;"
              >
                ${eq.magnitude.toFixed(1)}
              </button>
            </div>`,
          });

          const marker = L.marker([eq.lat, eq.lon], {
            icon: integratedWaveMarkerIcon,
            zIndexOffset: isFocused ? 900 : Math.round(eq.magnitude * 80),
          })
            .bindPopup(popupHtml)
            .on('click', () => setFocusedQuakeId(eq.id))
            .addTo(g.quakes);

          quakeMarkerMapRef.current[eq.id] = marker;
        } else {
          const radius = Math.max(6, Math.min(18, eq.magnitude * 2.4));
          const marker = L.circleMarker([eq.lat, eq.lon], {
            radius,
            color: isFocused ? '#0f172a' : isCritical ? '#dc2626' : isM25Plus ? waveColor : '#d97706',
            weight: isFocused ? 3 : 2,
            fillColor: isCritical ? '#ef4444' : isM25Plus ? waveColor : '#f59e0b',
            fillOpacity: 0.65,
          })
            .bindPopup(popupHtml)
            .on('click', () => setFocusedQuakeId(eq.id))
            .addTo(g.quakes);

          quakeMarkerMapRef.current[eq.id] = marker;
        }
      });

      thermalAnomalies.forEach((ta) => {
        L.circleMarker([ta.lat, ta.lon], {
          radius: 8,
          color: '#ea580c',
          weight: 2,
          fillColor: '#fb923c',
          fillOpacity: 0.75,
        })
          .bindPopup(
            `<div class="text-xs space-y-1">
              <strong>Anomalía Térmica / Vigilancia · ${ta.sector}</strong>
              <div>FRP: ${ta.frpMw} MW · Estado: ${ta.status}</div>
              <div>${ta.source}</div>
            </div>`
          )
          .addTo(g.quakes);
      });
    }

    g.reports.clearLayers();
    if (layers.reports) {
      roadStatuses
        .filter((rs) => rs.status !== 'despejada')
        .forEach((rs) => {
          const isBlocked = rs.status === 'bloqueada';
          L.circleMarker([rs.lat, rs.lon], {
            radius: isBlocked ? 10 : 8,
            color: '#ffffff',
            weight: 2.5,
            fillColor: isBlocked ? '#dc2626' : '#d97706',
            fillOpacity: 0.95,
          })
            .bindPopup(
              `<div class="text-xs space-y-1 max-w-[230px]">
                <strong>${escapeHtml(rs.name)}</strong>
                <div>Estado: <strong>${isBlocked ? 'BLOQUEADA' : 'CON RESTRICCIÓN'}</strong> · Fuente: ${escapeHtml(rs.sourceLabel || ROAD_SOURCE_LABELS[rs.source])}</div>
                <div>${escapeHtml(rs.cause)}</div>
              </div>`
            )
            .addTo(g.reports);
        });

      reports.forEach((rep) => {
        const fill =
          rep.status === 'resuelto'
            ? '#64748b'
            : rep.severity === 'rojo'
              ? '#dc2626'
              : rep.severity === 'naranja'
                ? '#ea580c'
                : '#eab308';
        L.circleMarker([rep.lat, rep.lon], {
          radius: 8,
          color: '#0f172a',
          weight: 2,
          fillColor: fill,
          fillOpacity: 0.9,
        })
          .bindPopup(
            `<div class="text-xs space-y-1 max-w-[220px]">
              <strong>Reporte Vecinal: ${escapeHtml(rep.title)}</strong>
              <div>Estado: <strong>${escapeHtml(rep.status.toUpperCase())}</strong> · Sector: ${escapeHtml(rep.sector)}</div>
              <div>${escapeHtml(rep.description)}</div>
            </div>`
          )
          .addTo(g.reports);
      });
    }
  }, [earthquakes, thermalAnomalies, reports, roadStatuses, layers.quakes, layers.reports, showLeafletQuakeWaves, focusedQuakeId]);

  // Selected Location Marker & Evacuation Simulation Polyline
  useEffect(() => {
    const map = mapRef.current;
    const simLayer = simLayerRef.current;
    if (!map || !simLayer) return;

    if (userMarkerRef.current) {
      userMarkerRef.current.remove();
    }
    userMarkerRef.current = L.circleMarker(selectedLocation, {
      radius: 10,
      color: '#ffffff',
      weight: 3,
      fillColor: '#0284c7',
      fillOpacity: 1,
    })
      .bindPopup(
        `<div class="text-xs"><strong>Punto Evaluado</strong><br/>Lat: ${selectedLocation[0].toFixed(4)}, Lon: ${selectedLocation[1].toFixed(4)}</div>`
      )
      .addTo(map);

    simLayer.clearLayers();
    if (simActive) {
      if (simulationResult.isCompromised && simulationResult.compromisedSafeZone) {
        L.polyline(
          [
            selectedLocation,
            [simulationResult.compromisedSafeZone.lat, simulationResult.compromisedSafeZone.lon],
          ],
          {
            color: '#ef4444',
            weight: 3,
            dashArray: '4 8',
            opacity: 0.5,
          }
        )
          .bindPopup(
            `<div class="text-xs"><strong class="text-red-700">Ruta primaria comprometida</strong><br/>${simulationResult.compromiseReasons.join('<br/>')}</div>`
          )
          .addTo(simLayer);
      }

      const activeHaloColor = simulationResult.isCompromised
        ? '#34d399'
        : simThreat === 'tsunami'
          ? '#38bdf8'
          : '#fb923c';
      const activeLineColor = simulationResult.isCompromised
        ? '#059669'
        : simThreat === 'tsunami'
          ? '#0ea5e9'
          : '#f97316';

      L.polyline(
        [
          selectedLocation,
          [simulationResult.targetSafeZone.lat, simulationResult.targetSafeZone.lon],
        ],
        {
          color: activeHaloColor,
          weight: 10,
          opacity: 0.48,
          interactive: false,
          className: 'gird-evac-route-halo',
        }
      ).addTo(simLayer);

      L.polyline(
        [
          selectedLocation,
          [simulationResult.targetSafeZone.lat, simulationResult.targetSafeZone.lon],
        ],
        {
          color: activeLineColor,
          weight: 4.5,
          dashArray: '10 6',
          className: 'gird-evac-route-flow',
        }
      ).addTo(simLayer);

      L.polyline(
        [
          [simulationResult.targetSafeZone.lat, simulationResult.targetSafeZone.lon],
          [simulationResult.nearestSupply.lat, simulationResult.nearestSupply.lon],
        ],
        {
          color: '#2563eb',
          weight: 2.5,
          dashArray: '4 6',
        }
      ).addTo(simLayer);
    }
  }, [selectedLocation, simActive, simThreat, simulationResult]);

  // Custom Blue Point of Interest Marker & Automatic Safe Zone Route (with Hazard Avoidance)
  useEffect(() => {
    const poiLayer = customPoiLayerRef.current;
    if (!poiLayer) return;

    poiLayer.clearLayers();
    if (!customPoi || !customPoiMetrics) return;

    const {
      nearestSafeZone,
      straightDistanceM,
      walkingDistanceM,
      walkingMinutes,
      seniorMinutes,
      isCompromised,
      compromisedSafeZone,
      compromiseReasons,
    } = customPoiMetrics;

    if (isCompromised && compromisedSafeZone) {
      L.polyline([customPoi, [compromisedSafeZone.lat, compromisedSafeZone.lon]], {
        color: '#ef4444',
        weight: 2.8,
        dashArray: '4 8',
        opacity: 0.5,
      })
        .bindPopup(
          `<div class="text-xs"><strong class="text-red-700">Ruta directa evitada</strong><br/>${compromiseReasons.join('<br/>')}</div>`
        )
        .addTo(poiLayer);
    }

    // Halo pulsante para la ruta automática desde Punto de Interés
    L.polyline(
      [customPoi, [nearestSafeZone.lat, nearestSafeZone.lon]],
      {
        color: isCompromised ? '#34d399' : '#60a5fa',
        weight: 10,
        opacity: 0.45,
        interactive: false,
        className: 'gird-evac-route-halo',
      }
    ).addTo(poiLayer);

    // Línea punteada automática hacia la Zona Segura más cercana (o desvío seguro)
    L.polyline(
      [customPoi, [nearestSafeZone.lat, nearestSafeZone.lon]],
      {
        color: isCompromised ? '#059669' : '#2563eb',
        weight: 4,
        dashArray: '8 6',
        opacity: 0.96,
        className: 'gird-evac-route-flow',
      }
    )
      .bindPopup(
        `<div class="text-xs space-y-1">
          <strong class="${isCompromised ? 'text-emerald-700' : 'text-blue-700'}">${
            isCompromised ? 'Desvío Seguro Activado' : 'Ruta a Zona Segura más cercana'
          }</strong>
          <div>Destino: <strong>${nearestSafeZone.name}</strong> (${nearestSafeZone.elevationM} msnm)</div>
          <div>Distancia estimada caminando: <strong>${walkingDistanceM} m</strong> (${straightDistanceM} m recta)</div>
          <div>Tiempo estimado caminando: <strong>${walkingMinutes} min</strong> (4,5 km/h)</div>
        </div>`
      )
      .addTo(poiLayer);

    // Halo azul alrededor del Punto de Interés
    L.circleMarker(customPoi, {
      radius: 15,
      color: '#1d4ed8',
      weight: 1.5,
      fillColor: '#3b82f6',
      fillOpacity: 0.22,
      interactive: false,
    }).addTo(poiLayer);

    // Marcador azul personalizado (Pin SVG)
    const bluePoiIcon = L.divIcon({
      className: 'gird-custom-poi-marker',
      iconSize: [34, 44],
      iconAnchor: [17, 42],
      popupAnchor: [0, -38],
      html: `<div style="width:34px;height:44px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 3px 6px rgba(15,23,42,0.45));">
        <svg width="32" height="42" viewBox="0 0 24 32" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M12 1C6.477 1 2 5.477 2 11c0 7.5 10 19.5 10 19.5S22 18.5 22 11c0-5.523-4.477-10-10-10z" fill="#2563eb" stroke="#ffffff" stroke-width="2"/>
          <circle cx="12" cy="11" r="4" fill="#ffffff"/>
        </svg>
      </div>`,
    });

    const marker = L.marker(customPoi, { icon: bluePoiIcon })
      .bindPopup(
        `<div class="text-xs space-y-1 max-w-[240px]">
          <strong class="text-blue-700">Punto de Interés Personalizado</strong>
          <div class="font-mono text-[11px] text-slate-600">${customPoi[0].toFixed(5)}, ${customPoi[1].toFixed(5)}</div>
          <div><strong>Zona Segura más cercana:</strong> ${nearestSafeZone.name} (${nearestSafeZone.elevationM} msnm)</div>
          <div><strong>Distancia a pie:</strong> ${walkingDistanceM} m <span class="text-slate-500">(${straightDistanceM} m en línea recta)</span></div>
          <div><strong>Tiempo caminando:</strong> <strong class="text-blue-700">${walkingMinutes} min</strong> (adulto mayor: ${seniorMinutes} min)</div>
        </div>`
      )
      .addTo(poiLayer);

    marker.openPopup();
  }, [customPoi, customPoiMetrics]);

  // Live Browser Geolocation Marker + Accuracy Circle + Automatic Safe Zone Vector
  useEffect(() => {
    const gpsLayer = gpsLayerRef.current;
    if (!gpsLayer) return;

    gpsLayer.clearLayers();
    if (!userGpsPosition || !userGpsMetrics) return;

    const coords: [number, number] = [userGpsPosition.lat, userGpsPosition.lon];
    const {
      nearestSafeZone,
      straightDistanceM,
      walkingDistanceM,
      walkingMinutes,
      seniorMinutes,
      bearingCardinal,
      bearingDeg,
      isCompromised,
      compromisedSafeZone,
      compromiseReasons,
    } = userGpsMetrics;

    const isCritFence = userGpsGeofence?.status === 'critico';
    const isWarnFence = userGpsGeofence?.status === 'precaucion';
    const fenceStrokeColor = isCritFence ? '#dc2626' : isWarnFence ? '#ea580c' : '#0284c7';
    const fenceFillColor = isCritFence ? '#ef4444' : isWarnFence ? '#f97316' : '#38bdf8';
    const fencePulseBg = isCritFence ? 'bg-red-500' : isWarnFence ? 'bg-orange-500' : 'bg-sky-400';
    const fenceDotBg = isCritFence ? 'bg-red-600' : isWarnFence ? 'bg-orange-600' : 'bg-sky-600';

    // Círculo de precisión GPS (coloreado según geocerca activa)
    L.circle(coords, {
      radius: Math.min(Math.max(userGpsPosition.accuracyM, 18), 800),
      color: fenceStrokeColor,
      weight: isCritFence || isWarnFence ? 2 : 1.5,
      fillColor: fenceFillColor,
      fillOpacity: isCritFence ? 0.2 : 0.14,
      interactive: false,
    }).addTo(gpsLayer);

    // Ruta automática hacia la Zona Segura más cercana desde la posición GPS
    if (showGpsSafeRoute) {
      if (isCompromised && compromisedSafeZone) {
        L.polyline([coords, [compromisedSafeZone.lat, compromisedSafeZone.lon]], {
          color: '#ef4444',
          weight: 2.5,
          dashArray: '4 8',
          opacity: 0.55,
        })
          .bindPopup(
            `<div class="text-xs"><strong class="text-red-700">Ruta directa evitada</strong><br/>${compromiseReasons.join('<br/>')}</div>`
          )
          .addTo(gpsLayer);
      }

      L.polyline([coords, [nearestSafeZone.lat, nearestSafeZone.lon]], {
        color: isCompromised || isCritFence ? '#10b981' : '#0ea5e9',
        weight: isCritFence ? 4.2 : 3.5,
        dashArray: '7 6',
        opacity: 0.95,
      })
        .bindPopup(
          `<div class="text-xs space-y-1">
            <strong class="text-emerald-700">${
              isCompromised ? 'Desvío Seguro desde tu GPS' : 'Ruta GPS a Zona Segura más cercana'
            }</strong>
            <div>Destino: <strong>${nearestSafeZone.name}</strong> (${nearestSafeZone.elevationM} msnm)</div>
            <div>Distancia recta: <strong>${formatDistanceEs(straightDistanceM)}</strong> · A pie: <strong>${formatDistanceEs(walkingDistanceM)}</strong></div>
            <div>Tiempo estimado: <strong>${walkingMinutes} min</strong> · Rumbo ${bearingCardinal} (${bearingDeg}°)</div>
          </div>`
        )
        .addTo(gpsLayer);
    }

    // Marcador pulsante de posición actual del usuario
    const userGpsIcon = L.divIcon({
      className: 'gird-user-gps-marker',
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      popupAnchor: [0, -14],
      html: `<div class="relative flex h-7 w-7 items-center justify-center">
        <span class="animate-ping absolute inline-flex h-6 w-6 rounded-full ${fencePulseBg} opacity-75"></span>
        <span class="relative inline-flex h-4 w-4 rounded-full ${fenceDotBg} border-[3px] border-white shadow-md"></span>
      </div>`,
    });

    const geofencePopupLine =
      userGpsGeofence && userGpsGeofence.hits.length > 0
        ? `<div class="rounded bg-red-50 border border-red-200 px-1.5 py-1 text-[11px] font-bold text-red-800">Geocerca activa: ${userGpsGeofence.hits
            .map((h) => `${h.badge} (${h.zoneName})`)
            .join(' · ')}</div>`
        : `<div class="text-[11px] font-semibold text-emerald-700">Geocerca: fuera de ZAIT, IUF y cono de fuego</div>`;

    L.marker(coords, { icon: userGpsIcon, zIndexOffset: 650 })
      .bindPopup(
        `<div class="text-xs space-y-1 max-w-[260px]">
          <strong class="${isCritFence ? 'text-red-700' : 'text-sky-700'}">${
            userGpsPosition.isSimulated
              ? `GPS de Prueba (${userGpsPosition.simulatedLabel || 'Simulación'})`
              : 'Tu Posición Actual (GPS)'
          }</strong>
          <div class="font-mono text-[11px] text-slate-600">${userGpsPosition.lat.toFixed(5)}, ${userGpsPosition.lon.toFixed(5)} (±${userGpsPosition.accuracyM} m)</div>
          ${geofencePopupLine}
          <div><strong>Zona segura más cercana:</strong> ${nearestSafeZone.name} (${nearestSafeZone.elevationM} msnm)</div>
          <div><strong>Distancia:</strong> ${formatDistanceEs(straightDistanceM)} recta · <strong>${formatDistanceEs(walkingDistanceM)}</strong> caminando</div>
          <div><strong>Tiempo a pie:</strong> <strong class="text-emerald-700">${walkingMinutes} min</strong> (asistido: ${seniorMinutes} min) · Rumbo ${bearingCardinal}</div>
        </div>`
      )
      .addTo(gpsLayer);
  }, [userGpsPosition, userGpsMetrics, showGpsSafeRoute, userGpsGeofence]);

  const handleSectorChange = (presetId: string) => {
    setActiveSectorId(presetId);
    const preset = SECTOR_PRESETS.find((p) => p.id === presetId);
    if (preset && mapRef.current) {
      mapRef.current.flyTo([preset.lat, preset.lon], preset.zoom, { duration: 0.7 });
      onSelectLocation([preset.lat, preset.lon]);
    }
  };

  const handleSimulateGeofenceGps = (lat: number, lon: number, label: string) => {
    simulatedGpsActiveRef.current = true;
    const updatedAt = new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
    setUserGpsPosition({
      lat,
      lon,
      accuracyM: 12,
      updatedAt,
      isSimulated: true,
      simulatedLabel: label,
    });
    setGpsTrackingState('active');
    setShowGpsSafeRoute(true);
    setGpsStatus(`Prueba de geocerca activa en ${label} (${updatedAt}).`);
    onSelectLocation([lat, lon]);
    mapRef.current?.flyTo([lat, lon], 15, { duration: 0.7 });
  };

  const handleUseGps = () => {
    simulatedGpsActiveRef.current = false;
    onRequestGlobalGps?.();
    if (!navigator.geolocation) {
      setGpsTrackingState('unavailable');
      setGpsStatus('Geolocalización no disponible en este navegador.');
      return;
    }
    setGpsStatus('Obteniendo señal GPS y clima local...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lon = Number(pos.coords.longitude.toFixed(5));
        const accuracyM = Math.max(1, Math.round(pos.coords.accuracy));
        const updatedAt = new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
        setUserGpsPosition({ lat, lon, accuracyM, updatedAt, isSimulated: false });
        setGpsTrackingState('active');
        onSelectLocation([lat, lon]);
        mapRef.current?.flyTo([lat, lon], 15, { duration: 0.7 });
        setGpsStatus(`Ubicación GPS centrada (±${accuracyM} m · act. ${updatedAt}).`);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsTrackingState('denied');
          setGpsStatus('Permiso de ubicación denegado. Habilítelo en el navegador o toque directo en el mapa.');
        } else {
          setGpsTrackingState('unavailable');
          setGpsStatus('No se pudo obtener GPS. Haga clic directo sobre el mapa en Menque o Tomé.');
        }
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handlePreCacheOfflineTiles = async () => {
    if (offlineDownloading) return;
    setOfflineDownloading(true);
    setOfflineCachingMsg('Descargando capas de riesgo, zonas seguras, guías y cuadrantes Z13–Z14 para uso sin internet...');
    try {
      const meta = await downloadTomeMenqueOfflinePack(
        [evacIufMapUrl, stylizedIufMapUrl],
        (prog) => setOfflineProgress(prog)
      );
      setOfflinePackMeta(meta);
      setOfflineCachingMsg(
        `App y mapas sin conexión listos: ${meta.riskLayersCount} capas de riesgo, ${meta.safeZonesCount} zonas seguras, ${meta.guidesCount} guías y ${meta.tileCount} cuadrantes OSM (~${(
          meta.estimatedKb / 1024
        ).toFixed(1)} MB guardados localmente).`
      );
    } catch {
      setOfflineCachingMsg('No se pudo completar la descarga offline; reintente con conexión estable.');
    } finally {
      setOfflineDownloading(false);
    }
  };

  const activeBlockedReports = useMemo(
    () => reports.filter((r) => r.type === 'via_bloqueada' && r.status !== 'resuelto'),
    [reports]
  );

  const bottleneckStatuses = useMemo(
    () =>
      BOTTLENECK_CORRIDORS.map((corridor) => {
        const liveState = roadStatuses.find((rs) => rs.corridorId === corridor.id);
        const matchedReport = activeBlockedReports.find(
          (rep) => haversineDistanceMeters(corridor.lat, corridor.lon, rep.lat, rep.lon) <= 950
        );
        const status: RoadCorridorStatus = liveState
          ? liveState.status
          : matchedReport
            ? 'bloqueada'
            : 'despejada';
        const source: RoadStatusSource = liveState
          ? liveState.source
          : matchedReport
            ? 'REPORTE_VECINAL'
            : 'MONITOREO_LOCAL';
        const reason = liveState
          ? liveState.cause
          : matchedReport
            ? matchedReport.title
            : corridor.alternateNote;
        const updatedAt = liveState?.updatedAt || matchedReport?.updatedAt || new Date().toISOString();
        return {
          corridor,
          status,
          source,
          reason,
          updatedAt,
          manualOverride: liveState?.manualOverride ?? false,
          activeReport: matchedReport || null,
        };
      }),
    [roadStatuses, activeBlockedReports]
  );

  const disruptedCorridorsCount = useMemo(
    () => bottleneckStatuses.filter((b) => b.status !== 'despejada').length,
    [bottleneckStatuses]
  );

  const handleQuickReportBlockage = async () => {
    if (blockageBusy) return;
    setBlockageBusy(true);
    setBlockageFeedback('');

    const corridor = BOTTLENECK_CORRIDORS.find((c) => c.id === blockageTargetId);
    const targetLat = corridor ? corridor.lat : selectedLocation[0];
    const targetLon = corridor ? corridor.lon : selectedLocation[1];
    const targetSector = corridor ? corridor.sector : riskAssessment.nearestSector;
    const title = corridor
      ? `${blockageCause} en ${corridor.name.split(' · ')[1] || corridor.name}`
      : `${blockageCause} en ruta de evacuación (${targetSector})`;

    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'via_bloqueada',
          title,
          description: corridor
            ? `Cuello de botella reportado desde visor táctico. Alternativa: ${corridor.alternateNote}`
            : `Obstrucción reportada directamente en visor de mapa (${targetLat.toFixed(4)}, ${targetLon.toFixed(4)}).`,
          sector: targetSector,
          lat: targetLat,
          lon: targetLon,
          severity: 'naranja',
          reporterName: 'Reporte Rápido Mapa',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBlockageFeedback(data.error || 'No se pudo registrar el bloqueo.');
        return;
      }
      onReportCreated?.(data as CommunityReport);
      setLayers((prev) => ({ ...prev, reports: true }));
      mapRef.current?.flyTo([targetLat, targetLon], 15, { duration: 0.6 });
      setBlockageFeedback('Bloqueo publicado y ruta de desvío recalculada automáticamente.');
      window.setTimeout(() => setBlockageFeedback(''), 4500);
    } catch {
      setBlockageFeedback('Error de red al reportar bloqueo; revise conectividad.');
    } finally {
      setBlockageBusy(false);
    }
  };

  const handleCorrectRoadStatus = async (
    corridorId: string,
    nextStatus: RoadCorridorStatus,
    customReason?: string
  ) => {
    if (corridorBusyId) return;
    setCorridorBusyId(corridorId);
    setBlockageFeedback('');
    try {
      const res = await fetch(`/api/road-status/${encodeURIComponent(corridorId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-gird-role': role,
        },
        body: JSON.stringify({
          status: nextStatus,
          cause: customReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBlockageFeedback(data.error || 'No se pudo corregir el estado de la ruta.');
        return;
      }
      if (Array.isArray(data.corridors)) {
        onRoadStatusesUpdated?.(data.corridors as RoadCorridorState[]);
      }
      if (Array.isArray(data.alerts)) {
        onAlertsUpdated?.(data.alerts as ActiveAlert[]);
      }
      if (nextStatus !== 'despejada') {
        setLayers((prev) => ({ ...prev, reports: true }));
      }
      setEditingCorridorId(null);
      setEditingReason('');
      const label =
        nextStatus === 'despejada'
          ? 'Ruta corregida a DESPEJADA en tiempo real.'
          : nextStatus === 'con_restriccion'
            ? 'Ruta actualizada a CON RESTRICCIÓN y alertas sincronizadas.'
            : 'Ruta marcada como BLOQUEADA; desvío de evacuación recalculado.';
      setBlockageFeedback(label);
      window.setTimeout(() => setBlockageFeedback(''), 4200);
    } catch {
      setBlockageFeedback('Error de red al corregir ruta en tiempo real.');
    } finally {
      setCorridorBusyId(null);
    }
  };

  const handleSyncRoadFeed = async () => {
    if (syncingRoadsLocal || isSyncingRoadAndAlerts) return;
    setSyncingRoadsLocal(true);
    setBlockageFeedback('');
    try {
      if (onSyncRoadAndAlerts) {
        await onSyncRoadAndAlerts();
      } else {
        const res = await fetch('/api/road-status/sync', { method: 'POST' });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.corridors)) {
            onRoadStatusesUpdated?.(data.corridors as RoadCorridorState[]);
          }
          if (Array.isArray(data.alerts)) {
            onAlertsUpdated?.(data.alerts as ActiveAlert[]);
          }
        }
      }
      setBlockageFeedback('Sincronizado con SENAPRED y CAT Biobío.');
      window.setTimeout(() => setBlockageFeedback(''), 3500);
    } catch {
      setBlockageFeedback('No se pudo consultar SENAPRED / CAT Biobío ahora.');
    } finally {
      setSyncingRoadsLocal(false);
    }
  };

  const filteredRuralWater = useMemo(() => {
    return RURAL_WATER_POINTS.map((wp) => ({
      point: wp,
      distanceM: haversineDistanceMeters(selectedLocation[0], selectedLocation[1], wp.lat, wp.lon),
    }))
      .filter((item) => waterAccessFilter === 'todos' || item.point.truckAccess === waterAccessFilter)
      .sort((a, b) => a.distanceM - b.distanceM);
  }, [selectedLocation, waterAccessFilter]);

  const toggleLayer = (key: LayerKey) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const spawnDrillFire = (id: string, label: string, sector: string, lat: number, lon: number, zoom = 13) => {
    setLayers((prev) => ({ ...prev, fireHeatmap: true, windVectors: true }));
    setSimulatedFires([
      {
        id,
        label,
        sector,
        lat,
        lon,
        intensityMw: 45,
        source: 'Simulacro IUF',
        isSimulated: true,
      },
    ]);
    mapRef.current?.flyTo([lat, lon], zoom, { duration: 0.7 });
  };

  const formatCountdown = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <section className="space-y-6" aria-label="Mapa interactivo, mapa de calor de incendios y proyección por viento">
      {/* Sector Quick Selector & GPS Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1.5">
          {SECTOR_PRESETS.map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() => handleSectorChange(sec.id)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                activeSectorId === sec.id
                  ? 'bg-slate-900 text-white dark:bg-sky-600'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {sec.name.split(' (')[0]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleUseGps}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-600/40 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-400/30 dark:bg-sky-950/60 dark:text-sky-200 whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <Crosshair className="h-4 w-4" aria-hidden="true" />
            Usar mi GPS
          </button>
          <button
            type="button"
            onClick={handlePreCacheOfflineTiles}
            disabled={offlineDownloading}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px] transition-colors ${
              offlinePackMeta
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {offlineDownloading && offlineProgress
              ? `Descargando ${Math.round((offlineProgress.completed / Math.max(1, offlineProgress.total)) * 100)}%`
              : offlinePackMeta
                ? `Offline Listo (${offlinePackMeta.tileCount} tiles)`
                : 'Descargar Todo Offline'}
          </button>
          <button
            type="button"
            onClick={() => {
              setTerrainMode((v) => !v);
              setShowGpsSafeRoute(true);
              setLayers((prev) => ({ ...prev, safeZones: true, evacRoutes: true }));
            }}
            aria-pressed={terrainMode}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold whitespace-nowrap shrink-0 min-h-[40px] transition-colors ${
              terrainMode
                ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                : 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
            }`}
          >
            <Compass className="h-4 w-4" aria-hidden="true" />
            Modo Terreno
          </button>
          <button
            type="button"
            onClick={() => setMapFocusMode((v) => !v)}
            aria-pressed={mapFocusMode}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px] transition-colors ${
              mapFocusMode
                ? 'border-slate-900 bg-slate-900 text-white dark:border-sky-500 dark:bg-sky-600'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            {mapFocusMode ? (
              <Minimize2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
            )}
            {mapFocusMode ? 'Salir Foco' : 'Foco Mapa'}
          </button>
          <button
            type="button"
            onClick={() => setShowRadioDrawer((v) => !v)}
            aria-expanded={showRadioDrawer}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px] ${
              showRadioDrawer
                ? 'border-violet-500 bg-violet-600 text-white'
                : 'border-violet-200 bg-violet-50 text-violet-900 hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-200'
            }`}
          >
            <Radio className="h-4 w-4" aria-hidden="true" />
            Radio VHF
          </button>
        </div>
      </div>

      {/* Step-by-Step Field Evacuation Navigation Console ("Modo Terreno") */}
      {terrainMode && (
        <div
          className="gird-panel-enter rounded-xl border-2 border-emerald-500/80 bg-emerald-50/75 p-4 dark:border-emerald-700 dark:bg-emerald-950/35 space-y-3"
          aria-label="Modo terreno: guía GPS paso a paso hacia zona segura"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-emerald-600 bg-white shadow-xs dark:bg-slate-900"
                aria-hidden="true"
              >
                <Navigation
                  className="h-5 w-5 text-emerald-600 dark:text-emerald-400 transition-transform duration-300"
                  style={{ transform: `rotate(${terrainNavPlan.bearingDeg}deg)` }}
                />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Modo Terreno · Rumbo {terrainNavPlan.bearingCardinal} ({terrainNavPlan.bearingDeg}°)
                  </h3>
                  <span className="font-mono text-[11px] font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">
                    {formatDistanceEs(terrainNavPlan.walkingM)} · ~{terrainNavPlan.walkingMin} min a pie
                  </span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-200 truncate">
                  Destino: <strong>{terrainNavPlan.target.name}</strong> ({terrainNavPlan.target.elevationM} msnm) ·{' '}
                  {terrainNavPlan.usingGps ? 'Siguiendo tu GPS en vivo' : 'Desde el punto evaluado en el mapa'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  handleUseGps();
                  setFollowGps((v) => !v);
                }}
                aria-pressed={followGps}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold min-h-[36px] ${
                  followGps
                    ? 'border-sky-600 bg-sky-600 text-white'
                    : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                {followGps ? 'Siguiendo GPS' : 'Centrar GPS'}
              </button>

              {isSpeechSupported() && (
                <button
                  type="button"
                  onClick={() => {
                    const sid = 'terrain-nav-voice';
                    if (speakingId === sid) {
                      stopSpeechAlert();
                    } else {
                      speakAlertText(sid, terrainNavPlan.voiceSummary);
                    }
                  }}
                  aria-pressed={speakingId === 'terrain-nav-voice'}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400 bg-white px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-200 min-h-[36px]"
                >
                  {speakingId === 'terrain-nav-voice' ? (
                    <Square className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                  ) : (
                    <Megaphone className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  )}
                  {speakingId === 'terrain-nav-voice' ? 'Detener guía' : 'Escuchar guía'}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  mapRef.current?.fitBounds(
                    [
                      [terrainNavPlan.originLat, terrainNavPlan.originLon],
                      [terrainNavPlan.target.lat, terrainNavPlan.target.lon],
                    ],
                    { padding: [55, 55], maxZoom: 15 }
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 min-h-[36px]"
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                Encuadrar ruta
              </button>
            </div>
          </div>

          <ol className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5 text-xs">
            {terrainNavPlan.steps.map((st) => (
              <li
                key={st.step}
                className={`rounded-lg border p-3 space-y-1 ${
                  st.urgent
                    ? 'border-red-300 bg-red-50/90 text-red-950 dark:border-red-800 dark:bg-red-950/60 dark:text-red-100'
                    : 'border-emerald-200 bg-white/90 text-slate-800 dark:border-emerald-900 dark:bg-slate-900/90 dark:text-slate-100'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold">
                  <span
                    className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-extrabold text-white ${
                      st.urgent ? 'bg-red-600' : 'bg-emerald-700'
                    }`}
                  >
                    {st.step}
                  </span>
                  <span className="leading-snug">{st.title}</span>
                </div>
                <p className="text-[11px] opacity-85 leading-relaxed pl-6">{st.detail}</p>
              </li>
            ))}
          </ol>
        </div>
      )}

      {offlineDownloading && offlineProgress && (
        <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-4 py-2.5 dark:border-sky-800 dark:bg-sky-950/40 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-sky-900 dark:text-sky-100">
            <span>{offlineProgress.label}</span>
            <span className="font-mono tabular-nums">
              {offlineProgress.completed}/{offlineProgress.total}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-sky-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-sky-600 transition-all duration-150"
              style={{ width: `${Math.round((offlineProgress.completed / Math.max(1, offlineProgress.total)) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {showRadioDrawer && (
        <div className="rounded-xl border border-violet-200 bg-violet-50/70 p-4 dark:border-violet-900/60 dark:bg-violet-950/30 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-violet-950 dark:text-violet-100 flex items-center gap-1.5">
              <Radio className="h-4 w-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
              Enlace Radial Vecinal Menque–Tomé (Operativo ante corte celular o eléctrico)
            </h3>
            <button
              type="button"
              onClick={() => setShowRadioDrawer(false)}
              className="text-xs font-semibold text-violet-700 dark:text-violet-300 hover:underline"
            >
              Ocultar
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
            {LOCAL_RADIO_CHANNELS.slice(0, 4).map((ch) => (
              <div
                key={ch.freq}
                className="rounded-lg border border-violet-200/80 bg-white/90 p-2.5 dark:border-violet-800 dark:bg-slate-900/90"
              >
                <div className="font-mono font-extrabold text-violet-700 dark:text-violet-300">{ch.freq}</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5">{ch.band}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">{ch.note}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {(gpsStatus || offlineCachingMsg || weather) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 px-1">
          <span>
            {gpsStatus} {offlineCachingMsg}
          </span>
          {weather && (
            <span className="font-mono text-[11px] font-semibold text-sky-800 dark:text-sky-300 tabular-nums">
              Clima en vivo ({weather.locationName}): {weather.current.temperature.toFixed(1)}°C · {Math.round(weather.current.humidity)}% HR · Viento {Math.round(weather.current.windSpeed)} km/h {weather.current.windCardinal}
            </span>
          )}
        </div>
      )}

      {/* Automatic GPS Geofencing Immediate Hazard Alert */}
      {userGpsPosition &&
        userGpsMetrics &&
        userGpsGeofence &&
        userGpsGeofence.status !== 'seguro' &&
        dismissedGeofenceKey !== userGpsGeofence.key && (
          <div
            role="alert"
            className={`rounded-xl border-2 px-4 py-3.5 shadow-md ${
              userGpsGeofence.status === 'critico'
                ? 'gird-alert-rojo-pulse border-red-600 bg-red-50/95 text-red-950 dark:border-red-500 dark:bg-red-950/75 dark:text-red-50'
                : 'border-orange-500 bg-orange-50/95 text-orange-950 dark:border-orange-600 dark:bg-orange-950/65 dark:text-orange-50'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle
                  className={`h-5 w-5 shrink-0 mt-0.5 ${
                    userGpsGeofence.status === 'critico'
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-orange-600 dark:text-orange-400'
                  }`}
                  aria-hidden="true"
                />
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide">
                    <span>
                      {userGpsGeofence.status === 'critico'
                        ? 'Alerta de Geocerca GPS · Zona de Riesgo Inmediato'
                        : 'Aviso de Geocerca GPS · Zona Forestal IUF'}
                    </span>
                    {userGpsPosition.isSimulated && (
                      <span className="rounded bg-slate-900/15 px-1.5 py-0.5 font-mono text-[10px] dark:bg-white/15">
                        PRUEBA: {userGpsPosition.simulatedLabel}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {userGpsGeofence.hits.map((hit) => (
                      <span
                        key={`${hit.kind}-${hit.zoneName}`}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                          hit.kind === 'zait' || hit.kind === 'fuego' || hit.level === 'rojo'
                            ? 'border-red-400 bg-red-100 text-red-900 dark:border-red-700 dark:bg-red-900/60 dark:text-red-100'
                            : 'border-orange-400 bg-orange-100 text-orange-900 dark:border-orange-700 dark:bg-orange-900/60 dark:text-orange-100'
                        }`}
                      >
                        {hit.badge}: {hit.zoneName}
                      </span>
                    ))}
                  </div>
                  <p className="text-xs leading-relaxed">
                    Ruta de evacuación activada hacia{' '}
                    <strong className="underline decoration-emerald-600/60">
                      {userGpsMetrics.nearestSafeZone.name}
                    </strong>{' '}
                    ({userGpsMetrics.nearestSafeZone.elevationM} msnm) ·{' '}
                    <strong className="font-mono tabular-nums">
                      {formatDistanceEs(userGpsMetrics.walkingDistanceM)} (~{userGpsMetrics.walkingMinutes} min a pie,
                      rumbo {userGpsMetrics.bearingCardinal} {userGpsMetrics.bearingDeg}°)
                    </strong>
                    .
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowGpsSafeRoute(true);
                    setLayers((prev) => ({ ...prev, safeZones: true }));
                    mapRef.current?.fitBounds(
                      [
                        [userGpsPosition.lat, userGpsPosition.lon],
                        [userGpsMetrics.nearestSafeZone.lat, userGpsMetrics.nearestSafeZone.lon],
                      ],
                      { padding: [55, 55], maxZoom: 15 }
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 whitespace-nowrap min-h-[34px]"
                >
                  <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                  Ver ruta segura
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedGeofenceKey(userGpsGeofence.key)}
                  className="rounded-lg border border-current/25 bg-white/75 px-2.5 py-1.5 text-xs font-semibold hover:bg-white dark:bg-slate-900/60 dark:hover:bg-slate-900 whitespace-nowrap min-h-[34px]"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>
        )}

      {/* Automatic Browser Geolocation & Nearest Safe Zone Card */}
      {userGpsPosition && userGpsMetrics ? (
        <div
          className={`rounded-xl border px-4 py-3 ${
            userGpsGeofence?.status === 'critico'
              ? 'border-red-400 bg-red-50/75 dark:border-red-800 dark:bg-red-950/35'
              : userGpsGeofence?.status === 'precaucion'
                ? 'border-orange-300 bg-orange-50/75 dark:border-orange-800 dark:bg-orange-950/35'
                : 'border-sky-300 bg-sky-50/85 dark:border-sky-800 dark:bg-sky-950/40'
          }`}
          aria-label="Ubicación actual por GPS y zona segura más cercana"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <span
                className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white shadow-2xs ${
                  userGpsGeofence?.status === 'critico'
                    ? 'bg-red-600'
                    : userGpsGeofence?.status === 'precaucion'
                      ? 'bg-orange-600'
                      : 'bg-sky-600'
                }`}
              >
                <Crosshair className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                  <span>
                    {userGpsPosition.isSimulated
                      ? `GPS Simulado (${userGpsPosition.simulatedLabel})`
                      : 'Tu Ubicación GPS en Tiempo Real'}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-sky-800 dark:text-sky-300 tabular-nums">
                    {userGpsPosition.lat.toFixed(5)}, {userGpsPosition.lon.toFixed(5)} (±{userGpsPosition.accuracyM} m)
                  </span>
                  {userGpsGeofence && (
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        userGpsGeofence.status === 'critico'
                          ? 'border-red-400 bg-red-100 text-red-900 dark:border-red-700 dark:bg-red-950 dark:text-red-200'
                          : userGpsGeofence.status === 'precaucion'
                            ? 'border-orange-400 bg-orange-100 text-orange-900 dark:border-orange-700 dark:bg-orange-950 dark:text-orange-200'
                            : 'border-emerald-400 bg-emerald-100 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                      }`}
                    >
                      {userGpsGeofence.status === 'critico'
                        ? `Geocerca Crítica (${userGpsGeofence.hits[0]?.badge})`
                        : userGpsGeofence.status === 'precaucion'
                          ? `Geocerca IUF (${userGpsGeofence.hits[0]?.zoneName})`
                          : 'Geocerca Segura · Fuera de ZAIT/IUF/Fuego'}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-700 dark:text-slate-200 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {userGpsMetrics.isCompromised ? 'Alternativa segura: ' : 'Zona segura más cercana: '}
                    </span>
                    <strong className="text-emerald-800 dark:text-emerald-300">
                      {userGpsMetrics.nearestSafeZone.name}
                    </strong>{' '}
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      ({userGpsMetrics.nearestSafeZone.elevationM} msnm · Rumbo {userGpsMetrics.bearingCardinal}{' '}
                      {userGpsMetrics.bearingDeg}°)
                    </span>
                  </span>
                </div>
                {userGpsMetrics.isCompromised && (
                  <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Desvío seguro activo: ruta directa ({userGpsMetrics.compromisedSafeZone?.name}) evitada por{' '}
                    {userGpsMetrics.compromiseReasons[0]?.toLowerCase() || 'amenaza activa'}.
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-sky-200 bg-white/90 px-3 py-1.5 text-xs font-mono tabular-nums dark:border-sky-900 dark:bg-slate-900/90">
                <div>
                  <div className="font-sans text-[10px] text-slate-500 dark:text-slate-400">Distancia recta</div>
                  <div className="font-extrabold text-slate-900 dark:text-white">
                    {formatDistanceEs(userGpsMetrics.straightDistanceM)}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[10px] text-slate-500 dark:text-slate-400">A pie estimado</div>
                  <div className="font-extrabold text-emerald-700 dark:text-emerald-400">
                    {formatDistanceEs(userGpsMetrics.walkingDistanceM)} · {userGpsMetrics.walkingMinutes} min
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onSelectLocation([userGpsPosition.lat, userGpsPosition.lon]);
                    mapRef.current?.flyTo([userGpsPosition.lat, userGpsPosition.lon], 15, { duration: 0.7 });
                  }}
                  className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 whitespace-nowrap min-h-[34px]"
                >
                  Centrar en mi GPS
                </button>
                <button
                  type="button"
                  onClick={() => setShowGpsSafeRoute((v) => !v)}
                  aria-pressed={showGpsSafeRoute}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap min-h-[34px] ${
                    showGpsSafeRoute
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                      : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {showGpsSafeRoute ? 'Ruta GPS visible' : 'Ver ruta GPS'}
                </button>
                {userGpsPosition.isSimulated ? (
                  <button
                    type="button"
                    onClick={handleUseGps}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap min-h-[34px]"
                  >
                    Restaurar GPS real
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSimulateGeofenceGps(-36.5445, -72.933, 'Dichato Costero ZAIT')}
                    className="rounded-lg border border-slate-200 bg-white/85 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 whitespace-nowrap min-h-[34px]"
                    title="Probar alerta automática de geocerca dentro de zona ZAIT/IUF"
                  >
                    Probar geocerca
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        gpsTrackingState === 'detecting' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
            <span>Detectando tu posición actual mediante el navegador para calcular la zona segura más cercana...</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSimulateGeofenceGps(-36.5445, -72.933, 'Dichato Costero ZAIT')}
                className="font-semibold text-amber-700 hover:underline dark:text-amber-400 whitespace-nowrap"
              >
                Probar geocerca ZAIT
              </button>
              <button
                type="button"
                onClick={handleUseGps}
                className="font-semibold text-sky-700 hover:underline dark:text-sky-400 whitespace-nowrap"
              >
                Reintentar GPS
              </button>
            </div>
          </div>
        )
      )}

      {/* Main 2-Column Map + Risk/Fire/Evacuation Console (expands to 12 cols in Foco Mapa) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Interactive Leaflet Map (8 cols normal, 12 cols in Focus Mode) */}
        <div
          className={`${
            mapFocusMode ? 'lg:col-span-12' : 'lg:col-span-8'
          } flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-slate-500" aria-hidden="true" />
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                Cartografía Territorial Tomé–Menque
              </span>
              <span className="hidden sm:inline text-xs text-slate-500">· Toque el mapa para evaluar otro punto</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Base Map Layer Mode Switcher (Satellite vs Stylized IUF Plate vs Hybrid vs OSM) */}
              <div
                className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-950"
                role="group"
                aria-label="Seleccionar capa base cartográfica"
              >
                {(
                  [
                    { id: 'satellite', label: 'Satélite' },
                    { id: 'satellite_iuf', label: 'Satélite + IUF' },
                    { id: 'evac_iuf', label: 'Evacuación IUF' },
                    { id: 'hybrid', label: 'Híbrido OSM' },
                    { id: 'stylized', label: 'Ilustrado' },
                    { id: 'osm', label: 'OSM Callejero' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      setBaseMapMode(mode.id);
                      if (mode.id === 'stylized' || mode.id === 'evac_iuf' || mode.id === 'satellite_iuf') {
                        mapRef.current?.fitBounds(STYLIZED_IUF_MAP_BOUNDS, { padding: [12, 12] });
                      }
                    }}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[28px] ${
                      baseMapMode === mode.id
                        ? 'bg-slate-900 text-white dark:bg-sky-600'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              {baseMapMode !== 'osm' && baseMapMode !== 'satellite' && (
                <button
                  type="button"
                  onClick={() => mapRef.current?.fitBounds(STYLIZED_IUF_MAP_BOUNDS, { padding: [12, 12] })}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 whitespace-nowrap shrink-0 min-h-[28px]"
                >
                  <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  Encuadrar IUF
                </button>
              )}

              {(baseMapMode === 'hybrid' || baseMapMode === 'evac_iuf' || baseMapMode === 'satellite_iuf') && (
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  <span>Opacidad</span>
                  <input
                    type="range"
                    min={0.25}
                    max={1}
                    step={0.05}
                    value={stylizedBaseOpacity}
                    onChange={(e) => setStylizedBaseOpacity(Number(e.target.value))}
                    aria-label="Opacidad de capa base estilizada IUF"
                    className="w-16 accent-amber-600 cursor-pointer"
                  />
                </label>
              )}

              <button
                type="button"
                onClick={() => setQuakeHistoryOpen((v) => !v)}
                aria-expanded={quakeHistoryOpen}
                aria-controls="riskmap-quake-history-drawer"
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[28px] ${
                  quakeHistoryOpen
                    ? 'border-amber-500 bg-amber-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                Últimos 10 Sismos ({recentTenQuakes.length})
              </button>

              <div className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                {selectedLocation[0].toFixed(4)}, {selectedLocation[1].toFixed(4)}
              </div>
            </div>
          </div>

          {/* Toggleable GeoJSON & Thermal Layer Bar */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-950/50">
            {(
              [
                ['forestGrid', `Cuadrícula CONAF/CORMA (${visibleForestGridCells.length})`],
                ['fireHeatmap', 'Mapa Calor + Proyección'],
                ['windVectors', 'Dirección del Viento'],
                ['zait', 'ZAIT Tsunami (SHOA)'],
                ['iuf', 'IUF Forestal (CONAF)'],
                ['safeZones', 'Zonas Seguras (>30m)'],
                ['waterApr', `Agua APR (${RURAL_WATER_POINTS.length})`],
                ['supplyZones', 'Zonas Abastecimiento'],
                ['hydrants', `Grifos (${allHydrants.length})`],
                ['evacRoutes', 'Rutas Evacuación'],
                ['sciFacilities', 'Instalaciones SCI (PC/ACV)'],
                ['quakes', 'Sismos y Focos'],
                ['reports', 'Reportes Vecinos'],
              ] as [LayerKey, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => toggleLayer(key)}
                aria-pressed={layers[key]}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                  layers[key]
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Top-of-Map Seismic Wave Animation Widget (CSS Keyframes for M2.5+ events) */}
          <TopSeismicWaveBanner
            earthquakes={earthquakes}
            selectedQuakeId={focusedQuakeId}
            onSelectQuake={(eq) => {
              setFocusedQuakeId(eq.id);
              setLayers((prev) => ({ ...prev, quakes: true }));
            }}
            onFocusQuake={(eq) => {
              setFocusedQuakeId(eq.id);
              setLayers((prev) => ({ ...prev, quakes: true }));
              mapRef.current?.flyTo([eq.lat, eq.lon], 10, { duration: 0.7 });
              window.setTimeout(() => {
                quakeMarkerMapRef.current[eq.id]?.openPopup();
              }, 120);
            }}
            showLeafletWaves={showLeafletQuakeWaves}
            onToggleLeafletWaves={() => setShowLeafletQuakeWaves((v) => !v)}
            quakesLayerVisible={layers.quakes}
            onEnableQuakesLayer={() => setLayers((prev) => ({ ...prev, quakes: true }))}
            isRefreshing={isRefreshingQuakes}
            onRefresh={onRefreshEarthquakes}
          />

          {/* Map Viewport with Wind Compass HUD, Collapsible 10-Quake Side Drawer & Custom POI Button */}
          <div className="relative overflow-hidden">
            <div
              ref={mapContainerRef}
              className={`w-full bg-slate-200 dark:bg-slate-800 ${
                mapFocusMode ? 'h-[560px] lg:h-[720px]' : 'h-[460px] lg:h-[610px]'
              } ${
                customPoiMode ? 'cursor-crosshair' : ''
              }`}
            />

            {/* Floating Independent Layer Control (Compact HUD) */}
            <div
              className="absolute top-[78px] left-2.5 z-[410] max-w-[186px]"
              aria-label="Control de capas de emergencia en el mapa"
            >
              {layerControlOpen ? (
                <div className="rounded-lg border border-slate-300/90 bg-white/95 p-1.5 shadow-md backdrop-blur-xs dark:border-slate-700 dark:bg-slate-900/95 space-y-1">
                  <div className="flex items-center justify-between gap-1.5 border-b border-slate-200 pb-1 dark:border-slate-800">
                    <div className="flex items-center gap-1 text-[10px] font-bold text-slate-900 dark:text-white">
                      <Layers className="h-3 w-3 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                      <span>Capas</span>
                      <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                        ({[layers.safeZones, layers.waterApr, layers.zait].filter(Boolean).length}/3)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLayerControlOpen(false)}
                      aria-label="Contraer control de capas"
                      className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>

                  <div className="space-y-0.5 text-[11px]">
                    <label className="flex items-center justify-between gap-1.5 rounded px-1 py-0.5 hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={layers.safeZones}
                          onChange={() => toggleLayer('safeZones')}
                          className="h-3 w-3 rounded accent-emerald-600 cursor-pointer"
                        />
                        <span className="h-2 w-2 rounded-full bg-emerald-500 border border-emerald-800 shrink-0" aria-hidden="true" />
                        <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                          Seguras
                        </span>
                      </span>
                      <span className="font-mono text-[9px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {SAFE_ZONES.length}
                      </span>
                    </label>

                    <label className="flex items-center justify-between gap-1.5 rounded px-1 py-0.5 hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={layers.waterApr}
                          onChange={() => toggleLayer('waterApr')}
                          className="h-3 w-3 rounded accent-sky-600 cursor-pointer"
                        />
                        <span className="h-2 w-2 rounded-xs bg-sky-600 border border-white ring-1 ring-sky-700 shrink-0" aria-hidden="true" />
                        <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                          Agua APR
                        </span>
                      </span>
                      <span className="font-mono text-[9px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {RURAL_WATER_POINTS.length}
                      </span>
                    </label>

                    <label className="flex items-center justify-between gap-1.5 rounded px-1 py-0.5 hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={layers.zait}
                          onChange={() => toggleLayer('zait')}
                          className="h-3 w-3 rounded accent-red-600 cursor-pointer"
                        />
                        <span className="h-2 w-2 rounded-xs bg-red-500/70 border border-red-600 shrink-0" aria-hidden="true" />
                        <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                          Tsunami ZAIT
                        </span>
                      </span>
                      <span className="font-mono text-[9px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {ZAIT_POLYGONS.length}
                      </span>
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-1 border-t border-slate-200 pt-1 dark:border-slate-800 text-[9px]">
                    <button
                      type="button"
                      onClick={() =>
                        setLayers((prev) => ({
                          ...prev,
                          safeZones: true,
                          waterApr: true,
                          zait: true,
                        }))
                      }
                      className="font-semibold text-sky-700 hover:underline dark:text-sky-400"
                    >
                      Todas
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setLayers((prev) => ({
                          ...prev,
                          safeZones: false,
                          waterApr: false,
                          zait: false,
                        }))
                      }
                      className="font-semibold text-slate-500 hover:text-slate-800 hover:underline dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      Ninguna
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setLayerControlOpen(true)}
                  aria-expanded={false}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white/95 px-2 py-1 text-[11px] font-bold text-slate-800 shadow-md backdrop-blur-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <Layers className="h-3 w-3 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                  <span>Capas ({[layers.safeZones, layers.waterApr, layers.zait].filter(Boolean).length}/3)</span>
                </button>
              )}
            </div>

            {/* Wind Direction & Propagation HUD Overlay */}
            <div className="pointer-events-none absolute top-3 right-3 z-[400] rounded-lg border border-slate-300/80 bg-white/92 px-3 py-2.5 shadow-md backdrop-blur-xs dark:border-slate-700 dark:bg-slate-900/92">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-sky-500/40 bg-sky-50 dark:bg-sky-950/70"
                  style={{ transform: `rotate(${effectiveWind.spreadToDeg}deg)` }}
                  aria-hidden="true"
                >
                  <Navigation className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                </div>
                <div className="text-xs">
                  <div className="font-bold text-slate-900 dark:text-white">
                    Viento {effectiveWind.fromCardinal} ({effectiveWind.fromDeg}°)
                  </div>
                  <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                    {Math.round(effectiveWind.speedKmh)} km/h · Racha {Math.round(effectiveWind.gustsKmh)} km/h
                  </div>
                  <div className="text-[11px] font-semibold text-orange-700 dark:text-orange-400">
                    Avance fuego → {effectiveWind.spreadToCardinal} ({effectiveWind.spreadToDeg}°)
                  </div>
                </div>
              </div>
            </div>

            {/* Collapsible Lateral Toggle Tab (when drawer is closed) */}
            {!quakeHistoryOpen && (
              <button
                type="button"
                onClick={() => setQuakeHistoryOpen(true)}
                aria-expanded={false}
                aria-controls="riskmap-quake-history-drawer"
                className={`absolute top-24 right-3 z-[410] inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-bold shadow-md backdrop-blur-xs ${
                  nearbyQuakeAlert
                    ? 'border-amber-500 bg-amber-50/95 text-amber-950 hover:bg-amber-100 dark:border-amber-600 dark:bg-amber-950/90 dark:text-amber-100'
                    : 'border-slate-300 bg-white/95 text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <ChevronLeft className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <Activity className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span>Sismos ({recentTenQuakes.length})</span>
                {nearbyQuakeAlert && (
                  <span className="inline-flex items-center gap-1 rounded bg-red-600 px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-white">
                    {nearbyQuakeAlert.isNewCycle ? 'NUEVO' : 'CERCA'}
                  </span>
                )}
              </button>
            )}

            {/* Collapsible Lateral Drawer: Last 10 Earthquakes History with Magnitude/Radius Filters & Nearby Alert */}
            <aside
              id="riskmap-quake-history-drawer"
              aria-label="Historial de los últimos 10 sismos registrados en la zona"
              aria-hidden={!quakeHistoryOpen}
              className={`absolute top-0 right-0 bottom-0 z-[450] w-[310px] sm:w-[355px] flex flex-col border-l border-slate-200 bg-white/96 shadow-2xl backdrop-blur-md transition-transform duration-200 dark:border-slate-700 dark:bg-slate-900/96 ${
                quakeHistoryOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'
              }`}
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                    <Activity className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                    <span className="truncate">Últimos {recentTenQuakes.length} Sismos en la Zona</span>
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    Auto cada <span className="font-mono font-semibold">{syncIntervalMinutes} min</span> · Toque para centrar epicentro
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {onRefreshEarthquakes && (
                    <button
                      type="button"
                      onClick={onRefreshEarthquakes}
                      disabled={isRefreshingQuakes}
                      aria-label="Actualizar sismos"
                      className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingQuakes ? 'animate-spin' : ''}`} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setQuakeHistoryOpen(false)}
                    aria-label="Cerrar panel de sismos"
                    className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    Cerrar
                  </button>
                </div>
              </div>

              {/* Nearby / Newly Detected Quake Highlight Banner */}
              {nearbyQuakeAlert && (
                <div
                  className={`border-b px-3.5 py-2 text-[11px] space-y-1.5 ${
                    nearbyQuakeAlert.quake.magnitude >= 4.5 || nearbyQuakeAlert.isNewCycle
                      ? 'border-red-300 bg-red-50/90 text-red-950 dark:border-red-800 dark:bg-red-950/60 dark:text-red-100'
                      : 'border-amber-300 bg-amber-50/90 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-bold">
                    <span className="inline-flex items-center gap-1">
                      <AlertTriangle className="h-3.5 w-3.5 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
                      {nearbyQuakeAlert.reason}
                    </span>
                    <span className="font-mono font-extrabold tabular-nums">
                      M{nearbyQuakeAlert.quake.magnitude.toFixed(1)} · {nearbyQuakeAlert.distKm} km
                    </span>
                  </div>
                  <div className="text-[10px] opacity-90 truncate">
                    {nearbyQuakeAlert.quake.place} ({formatQuakeRelativeTimeEs(nearbyQuakeAlert.quake.time)})
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFocusedQuakeId(nearbyQuakeAlert.quake.id);
                        setLayers((prev) => ({ ...prev, quakes: true }));
                        mapRef.current?.flyTo([nearbyQuakeAlert.quake.lat, nearbyQuakeAlert.quake.lon], 10, {
                          duration: 0.65,
                        });
                        window.setTimeout(() => {
                          quakeMarkerMapRef.current[nearbyQuakeAlert.quake.id]?.openPopup();
                        }, 140);
                      }}
                      className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-800 dark:bg-sky-600"
                    >
                      Centrar epicentro
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDismissedNearbyQuakeId(nearbyQuakeAlert.quake.id);
                        if (newQuakeIds.size > 0) setNewQuakeIds(new Set());
                      }}
                      className="text-[10px] font-semibold underline opacity-85 hover:opacity-100"
                    >
                      Marcar visto
                    </button>
                  </div>
                </div>
              )}

              {/* Quick Magnitude & Radius Filters */}
              <div className="border-b border-slate-200 bg-white px-3.5 py-2 dark:border-slate-800 dark:bg-slate-900 space-y-1.5">
                <div className="flex items-center justify-between gap-1 text-[10px]">
                  <span className="font-semibold text-slate-500 dark:text-slate-400">Magnitud:</span>
                  <div className="flex items-center gap-1" role="group" aria-label="Filtrar sismos por magnitud mínima">
                    {(
                      [
                        [0, 'Todas'],
                        [3, 'M3+'],
                        [4, 'M4+'],
                        [5, 'M5+'],
                      ] as const
                    ).map(([magVal, label]) => (
                      <button
                        key={magVal}
                        type="button"
                        onClick={() => setQuakeMinMag(magVal)}
                        aria-pressed={quakeMinMag === magVal}
                        className={`rounded px-1.5 py-0.5 font-mono font-bold transition-colors ${
                          quakeMinMag === magVal
                            ? 'bg-slate-900 text-white dark:bg-sky-600'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                  <div className="flex items-center gap-1">
                    <span className="font-semibold text-slate-500 dark:text-slate-400">Radio:</span>
                    <button
                      type="button"
                      onClick={() => setQuakeRefOrigin((v) => (v === 'menque' ? 'tome' : 'menque'))}
                      className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                      title="Alternar punto de referencia entre Menque y Tomé"
                    >
                      {quakeRefOrigin === 'menque' ? 'Menque' : 'Tomé'} ⇄
                    </button>
                  </div>
                  <div className="flex items-center gap-1" role="group" aria-label="Filtrar sismos por radio en kilómetros">
                    {(
                      [
                        [0, 'Todos'],
                        [100, '≤100 km'],
                        [200, '≤200 km'],
                        [350, '≤350 km'],
                      ] as const
                    ).map(([radVal, label]) => (
                      <button
                        key={radVal}
                        type="button"
                        onClick={() => setQuakeRadiusKm(radVal)}
                        aria-pressed={quakeRadiusKm === radVal}
                        className={`rounded px-1.5 py-0.5 font-mono font-bold transition-colors ${
                          quakeRadiusKm === radVal
                            ? 'bg-slate-900 text-white dark:bg-sky-600'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Magnitude Color Scale Legend */}
              <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-slate-50/80 px-3.5 py-1.5 text-[10px] font-semibold dark:border-slate-800 dark:bg-slate-950/60">
                <span className="inline-flex items-center gap-1 rounded border border-red-700 bg-red-600 px-1.5 py-0.5 text-white">
                  M6.0+ Crítico
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-orange-700 bg-orange-600 px-1.5 py-0.5 text-white">
                  M5.0+ Fuerte
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-amber-600 bg-amber-500 px-1.5 py-0.5 text-slate-950">
                  M4.0+ Moderado
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-sky-700 bg-sky-600 px-1.5 py-0.5 text-white">
                  M3.0+ Menor
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-emerald-700 bg-emerald-600 px-1.5 py-0.5 text-white">
                  &lt;M3.0 Leve
                </span>
              </div>

              {/* Scrollable List of Latest 10 Filtered Earthquakes */}
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {recentTenQuakes.length === 0 ? (
                  <div className="p-6 text-center space-y-2 text-xs text-slate-500 dark:text-slate-400">
                    <div>Sin sismos que coincidan con los filtros seleccionados.</div>
                    {(quakeMinMag > 0 || quakeRadiusKm > 0) && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuakeMinMag(0);
                          setQuakeRadiusKm(0);
                        }}
                        className="font-semibold text-sky-700 hover:underline dark:text-sky-400"
                      >
                        Restablecer filtros
                      </button>
                    )}
                  </div>
                ) : (
                  recentTenQuakes.map((eq, idx) => {
                    const magMeta = getQuakeMagnitudeMeta(eq.magnitude);
                    const isFocused = focusedQuakeId === eq.id;
                    const distKm = getQuakeDistanceKm(eq, quakeRefOrigin);
                    const isNewInCycle = newQuakeIds.has(eq.id);
                    const isNearbyQuake = distKm <= 120;
                    return (
                      <button
                        key={eq.id}
                        type="button"
                        onClick={() => {
                          setFocusedQuakeId(eq.id);
                          setLayers((prev) => ({ ...prev, quakes: true }));
                          if (isNewInCycle) {
                            setNewQuakeIds((prev) => {
                              const next = new Set(prev);
                              next.delete(eq.id);
                              return next;
                            });
                          }
                          mapRef.current?.flyTo([eq.lat, eq.lon], 10, { duration: 0.65 });
                          window.setTimeout(() => {
                            quakeMarkerMapRef.current[eq.id]?.openPopup();
                          }, 140);
                        }}
                        className={`w-full text-left px-3.5 py-2.5 transition-colors flex items-start gap-2.5 ${
                          isFocused
                            ? 'bg-sky-50/90 dark:bg-sky-950/50'
                            : isNewInCycle
                              ? 'bg-amber-50/60 hover:bg-amber-50 dark:bg-amber-950/25 dark:hover:bg-amber-950/40'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <div className="flex flex-col items-center gap-1 shrink-0 pt-0.5">
                          <span
                            className={`inline-flex items-center justify-center rounded-md border px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums min-w-[52px] ${magMeta.badgeClass}`}
                          >
                            M{eq.magnitude.toFixed(1)}
                          </span>
                          <span className="text-[9px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            {magMeta.label}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                              #{idx + 1} · {eq.place}
                            </span>
                            {isNewInCycle && (
                              <span className="rounded bg-red-600 px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-white uppercase">
                                Nuevo
                              </span>
                            )}
                            {isNearbyQuake && (
                              <span className="rounded bg-amber-100 border border-amber-300 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-900 dark:bg-amber-950 dark:border-amber-700 dark:text-amber-200 uppercase">
                                Cercano
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                            <span>
                              {distKm} km de {quakeRefOrigin === 'menque' ? 'Menque' : 'Tomé'}
                            </span>
                            <span>·</span>
                            <span>Prof. {eq.depthKm} km</span>
                            <span>·</span>
                            <span>{eq.source}</span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                            <span className="text-slate-500 dark:text-slate-400">
                              {formatQuakeRelativeTimeEs(eq.time)}
                            </span>
                            {eq.tsunamiEvaluation !== 'sin_peligro' && (
                              <span
                                className={`rounded px-1.5 py-0.5 font-bold ${
                                  eq.tsunamiEvaluation === 'alerta_tsunami'
                                    ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                }`}
                              >
                                {eq.tsunamiEvaluation === 'alerta_tsunami' ? 'Alerta Tsunami' : 'Eval. SHOA'}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Custom Point of Interest (Blue Marker) Control & Automatic Safe Zone ETA Overlay */}
            <div className="absolute bottom-3 left-3 z-[400] flex flex-col gap-2 max-w-[calc(100%-24px)] sm:max-w-[360px]">
              {customPoi && customPoiMetrics && (
                <div className="rounded-lg border border-blue-300 bg-white/95 p-3 shadow-lg backdrop-blur-xs dark:border-blue-800 dark:bg-slate-900/95 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-bold text-blue-800 dark:text-blue-300">
                      <span className="h-2.5 w-2.5 rounded-full bg-blue-600 shrink-0" aria-hidden="true" />
                      Punto de Interés Personalizado
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomPoi(null);
                        setCustomPoiMode(false);
                      }}
                      aria-label="Eliminar punto de interés personalizado"
                      className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {customPoiMetrics.isCompromised && (
                    <div className="rounded-md border border-emerald-400 bg-emerald-50 px-2 py-1.5 text-[11px] font-semibold text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200 flex items-start gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                      <span>
                        Desvío Seguro Activado · Ruta previa ({customPoiMetrics.compromisedSafeZone?.name}) comprometida por{' '}
                        {customPoiMetrics.compromiseReasons[0]?.toLowerCase() || 'amenaza activa'}.
                      </span>
                    </div>
                  )}
                  <div className="text-slate-700 dark:text-slate-200">
                    <span className="text-slate-500 dark:text-slate-400">
                      {customPoiMetrics.isCompromised ? 'Alternativa segura: ' : 'Zona segura más cercana: '}
                    </span>
                    <strong>{customPoiMetrics.nearestSafeZone.name}</strong>{' '}
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      ({customPoiMetrics.nearestSafeZone.elevationM} msnm)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200 dark:border-slate-800 font-mono tabular-nums">
                    <div>
                      <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">
                        Distancia caminando
                      </div>
                      <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {customPoiMetrics.walkingDistanceM} m
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {customPoiMetrics.straightDistanceM} m recta
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">
                        Llegada a pie (4,5 km/h)
                      </div>
                      <div className="text-sm font-extrabold text-blue-700 dark:text-blue-400">
                        {customPoiMetrics.walkingMinutes} min
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        Asistido: {customPoiMetrics.seniorMinutes} min
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCustomPoiMode((prev) => !prev)}
                  aria-pressed={customPoiMode}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold shadow-md transition-colors whitespace-nowrap shrink-0 min-h-[42px] ${
                    customPoiMode
                      ? 'bg-blue-700 text-white ring-2 ring-white/80'
                      : 'border border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {customPoiMode
                    ? 'Haga clic en el mapa (Cancelar)'
                    : customPoi
                      ? 'Mover Punto de Interés'
                      : 'Fijar Punto de Interés'}
                </button>
              </div>
            </div>

            {/* Desktop/Tablet Floating Seismic Wave Radar HUD (bottom-right, compact) */}
            <div className="hidden md:block absolute bottom-6 right-2.5 z-[400] w-[224px]">
              <SeismicWaveWidget
                earthquakes={earthquakes}
                onFocusQuake={(eq) => {
                  setFocusedQuakeId(eq.id);
                  setLayers((prev) => ({ ...prev, quakes: true }));
                  mapRef.current?.flyTo([eq.lat, eq.lon], 10, { duration: 0.7 });
                  window.setTimeout(() => {
                    quakeMarkerMapRef.current[eq.id]?.openPopup();
                  }, 120);
                }}
                onCenterTome={() => handleSectorChange('tome_centro')}
              />
            </div>
          </div>

          {/* Mobile Seismic Wave Widget (inline below map viewport to avoid covering map) */}
          <div className="md:hidden border-t border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
            <SeismicWaveWidget
              earthquakes={earthquakes}
              onFocusQuake={(eq) => {
                setFocusedQuakeId(eq.id);
                setLayers((prev) => ({ ...prev, quakes: true }));
                mapRef.current?.flyTo([eq.lat, eq.lon], 10, { duration: 0.7 });
                window.setTimeout(() => {
                  quakeMarkerMapRef.current[eq.id]?.openPopup();
                }, 120);
              }}
              onCenterTome={() => handleSectorChange('tome_centro')}
            />
          </div>

          {/* General Map Layers Reference */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-200 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-4 rounded-xs border border-red-600 bg-red-500/10" /> Cuadrícula CONAF/CORMA (UTM 18H)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-5 rounded-xs bg-gradient-to-r from-amber-300 via-orange-500 to-red-700" /> Calor Activo
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-xs border border-dashed border-yellow-500 bg-yellow-400/20" /> Proyección +1h/+2h/+4h
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-xs bg-red-500/60 border border-red-600" /> ZAIT Tsunami
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-xs bg-orange-500/50 border border-orange-600" /> IUF Pino/Eucalipto
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-5 rounded-full bg-sky-500 ring-2 ring-sky-300/80 animate-pulse" /> Rutas Evacuación (Pulsante)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-emerald-500 border border-emerald-800" /> Zona Segura
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-xs bg-sky-600 border border-white ring-1 ring-sky-700" /> Abastecimiento Agua (APR)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-blue-600 border border-blue-900" /> Zona de Abastecimiento
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-sky-600 border-2 border-white ring-1 ring-sky-400" /> Tu Ubicación GPS
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-blue-600 border border-white ring-1 ring-blue-700" /> Punto de Interés (Azul)
            </span>
          </div>

          {/* Interactive Legend & Type Filter for Fire Hydrants and Tactical Grid */}
          <div
            className="border-t border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60 space-y-3"
            aria-label="Leyenda interactiva de grifos y cuadrícula forestal"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-slate-900 dark:text-white">
                  Leyenda Interactiva · Red de Grifos y Cuadrícula CONAF/CORMA
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {layers.hydrants ? visibleHydrantsOnMap.length : 0}/{allHydrants.length} grifos visibles
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setLayers((prev) => ({ ...prev, hydrants: true }));
                    setHydrantKindFilter({
                      urbano_operativo: true,
                      rural_apr: true,
                      baja_presion: true,
                      mantencion: true,
                    });
                  }}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Mostrar todo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLayers((prev) => ({ ...prev, hydrants: true }));
                    setHydrantKindFilter({
                      urbano_operativo: true,
                      rural_apr: true,
                      baja_presion: true,
                      mantencion: false,
                    });
                  }}
                  className="rounded-md border border-orange-300 bg-orange-50 px-2.5 py-1 text-[11px] font-semibold text-orange-900 hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-200"
                >
                  Solo respuesta fuego
                </button>
                <button
                  type="button"
                  onClick={() => setLegendExpanded((v) => !v)}
                  aria-expanded={legendExpanded}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  {legendExpanded ? 'Contraer' : 'Expandir'}
                </button>
              </div>
            </div>

            {legendExpanded && (
              <div className="space-y-3">

                {/* Fire Hydrants Interactive Legend Grid */}
                <div className="space-y-1.5 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <span>Red de Grifos (SISS / Essbio y Bocas Rurales APR · toque para filtrar)</span>
                    <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-normal">
                      <span className="inline-block h-3 w-3 rounded-full bg-red-600 ring-2 ring-yellow-300" aria-hidden="true" />
                      Borde amarillo = grifo más cercano al punto evaluado
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
                    {HYDRANT_LEGEND_META.map((hItem) => {
                      const active = layers.hydrants && hydrantKindFilter[hItem.key];
                      return (
                        <button
                          key={hItem.key}
                          type="button"
                          onClick={() => {
                            if (!layers.hydrants) {
                              setLayers((prev) => ({ ...prev, hydrants: true }));
                              setHydrantKindFilter((prev) => ({ ...prev, [hItem.key]: true }));
                            } else {
                              setHydrantKindFilter((prev) => ({ ...prev, [hItem.key]: !prev[hItem.key] }));
                            }
                          }}
                          aria-pressed={active}
                          className={`flex items-start gap-2 rounded-lg border p-2 text-left transition-all ${
                            active
                              ? 'border-slate-300 bg-white shadow-2xs dark:border-slate-700 dark:bg-slate-900'
                              : 'border-slate-200/70 bg-slate-100/60 opacity-55 hover:opacity-85 dark:border-slate-800 dark:bg-slate-950/40'
                          }`}
                        >
                          <span
                            className="inline-block h-4 w-4 shrink-0 rounded-full border-2 border-white shadow-xs mt-0.5"
                            style={{ backgroundColor: hItem.color }}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-1 text-[11px] font-bold text-slate-900 dark:text-white">
                              <span className="truncate">{hItem.label}</span>
                              <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                                {hydrantKindCounts[hItem.key]}
                              </span>
                            </span>
                            <span className="block text-[10px] leading-snug text-slate-500 dark:text-slate-400 mt-0.5">
                              {hItem.description}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Tactical Forest Grid (CONAF SIDCO / CORMA UTM 18H) */}
                <div className="space-y-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      <Grid3x3 className="h-3.5 w-3.5 text-red-600 dark:text-red-400" aria-hidden="true" />
                      <span>Cuadrícula Táctica CONAF / CORMA (UTM WGS84 Huso 18H · P1–P3)</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setLayers((prev) => ({ ...prev, forestGrid: !prev.forestGrid }))}
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          layers.forestGrid
                            ? 'border-red-700 bg-red-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {layers.forestGrid ? 'Ocultar Grilla' : 'Mostrar Grilla'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLayers((prev) => ({ ...prev, forestGrid: true }));
                          setGridFilterMode('all');
                        }}
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          layers.forestGrid && gridFilterMode === 'all'
                            ? 'border-slate-800 bg-slate-900 text-white dark:border-slate-200 dark:bg-slate-100 dark:text-slate-900'
                            : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        Todos ({forestGridCells.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLayers((prev) => ({ ...prev, forestGrid: true }));
                          setGridFilterMode('iuf_only');
                        }}
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          layers.forestGrid && gridFilterMode === 'iuf_only'
                            ? 'border-orange-700 bg-orange-600 text-white'
                            : 'border-orange-200 bg-orange-50 text-orange-900 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-200'
                        }`}
                      >
                        Prioridad P1/P2 ({gridPriorityCounts.critica_iuf + gridPriorityCounts.alta_iuf})
                      </button>
                      <select
                        aria-label="Ir a cuadrante CONAF CORMA"
                        value={activeGridCell?.code ?? ''}
                        onChange={(e) => {
                          const target = forestGridCells.find((c) => c.code === e.target.value);
                          if (!target) return;
                          setLayers((prev) => ({ ...prev, forestGrid: true }));
                          onSelectLocation(target.center);
                          mapRef.current?.flyTo(target.center, 13, { duration: 0.6 });
                        }}
                        className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-mono text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        <option value="">Ir a cuadrante UTM...</option>
                        {forestGridCells.map((c) => (
                          <option key={c.id} value={c.code}>
                            {c.conafPriorityCode}·{c.code} · {c.utmCode} · {c.sector}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                    {(Object.keys(GRID_PRIORITY_META) as ForestGridPriority[]).map((pKey) => {
                      const gm = GRID_PRIORITY_META[pKey];
                      return (
                        <span key={pKey} className="inline-flex items-center gap-1.5">
                          <span
                            className="inline-block h-3 w-3 rounded-xs border"
                            style={{ borderColor: gm.stroke, backgroundColor: `${gm.fill}33` }}
                            aria-hidden="true"
                          />
                          <span>{gm.label}</span>
                          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                            ({gridPriorityCounts[pKey]})
                          </span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

        </div>

        {/* Right: Fire Projection + Personalized Exposure + Evacuation Simulator (4 cols, hidden in Focus Mode) */}
        {!mapFocusMode && (
        <div className="lg:col-span-4 flex flex-col gap-5">
          {/* Wildfire Heatmap, Wind & Spread Projection Control Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Flame className="h-4 w-4 text-orange-600" aria-hidden="true" />
                  Mapa de Calor y Proyección de Incendio
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeFires.length > 0
                    ? `${activeFires.length} foco(s) con mapa térmico y conos +1h / +2h / +4h.`
                    : 'Sin incendios activos reales en este momento. Active un foco de simulación IUF para proyectar dispersión.'}
                </p>
              </div>
            </div>

            {/* Drill / Simulation Ignition Triggers */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() =>
                  spawnDrillFire('sim-menque', 'Foco Simulado IUF Menque', 'Menque', -36.5135, -72.9175, 13)
                }
                className="rounded-md border border-orange-300 bg-orange-50 px-2.5 py-1.5 text-xs font-semibold text-orange-900 hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-100 min-h-[34px]"
              >
                Simular Menque
              </button>
              <button
                type="button"
                onClick={() =>
                  spawnDrillFire('sim-cocholgue', 'Foco Simulado Cocholguín', 'Cocholguín', -36.5945, -72.967, 13)
                }
                className="rounded-md border border-orange-300 bg-orange-50 px-2.5 py-1.5 text-xs font-semibold text-orange-900 hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-100 min-h-[34px]"
              >
                Simular Cocholguín
              </button>
              <button
                type="button"
                onClick={() =>
                  spawnDrillFire('sim-rafael', 'Foco Simulado Rafael', 'Rafael', -36.625, -72.802, 12)
                }
                className="rounded-md border border-orange-300 bg-orange-50 px-2.5 py-1.5 text-xs font-semibold text-orange-900 hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-100 min-h-[34px]"
              >
                Simular Rafael
              </button>
              <button
                type="button"
                onClick={() =>
                  spawnDrillFire(
                    'sim-custom',
                    'Foco en Punto Evaluado',
                    riskAssessment.nearestSector,
                    selectedLocation[0],
                    selectedLocation[1],
                    13
                  )
                }
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 min-h-[34px]"
              >
                Foco en Mi Punto
              </button>
              {simulatedFires.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSimulatedFires([])}
                  className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 min-h-[34px]"
                >
                  Limpiar
                </button>
              )}
            </div>

            {/* Wind Mode & Vector Adjuster */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-950">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Wind className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                  Viento para Proyección
                </span>
                <div className="inline-flex rounded-md bg-white p-0.5 border border-slate-200 dark:bg-slate-900 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setWindMode('live')}
                    className={`rounded px-2 py-1 text-[11px] font-semibold ${
                      windMode === 'live' ? 'bg-slate-900 text-white dark:bg-sky-600' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Real Open-Meteo
                  </button>
                  <button
                    type="button"
                    onClick={() => setWindMode('custom')}
                    className={`rounded px-2 py-1 text-[11px] font-semibold ${
                      windMode === 'custom' ? 'bg-slate-900 text-white dark:bg-sky-600' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Escenario Manual
                  </button>
                </div>
              </div>

              {windMode === 'custom' ? (
                <div className="space-y-2 text-xs">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomWindFromDeg(225);
                        setCustomWindSpeedKmh(45);
                      }}
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-900"
                    >
                      SW Estival 45 km/h
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomWindFromDeg(120);
                        setCustomWindSpeedKmh(52);
                      }}
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-900"
                    >
                      Puelche ESE 52 km/h (Hacia Costa)
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                        Desde: {customWindFromDeg}° ({degToCardinalEs(customWindFromDeg)})
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={355}
                        step={5}
                        value={customWindFromDeg}
                        onChange={(e) => setCustomWindFromDeg(Number(e.target.value))}
                        className="w-full"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                        Velocidad: {customWindSpeedKmh} km/h
                      </span>
                      <input
                        type="range"
                        min={5}
                        max={80}
                        step={1}
                        value={customWindSpeedKmh}
                        onChange={(e) => setCustomWindSpeedKmh(Number(e.target.value))}
                        className="w-full"
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                  Origen: <strong>{effectiveWind.fromDeg}° ({effectiveWind.fromCardinal})</strong> · Propagación:{' '}
                  <strong>{effectiveWind.spreadToDeg}° ({effectiveWind.spreadToCardinal})</strong> · {Math.round(effectiveWind.speedKmh)} km/h
                </div>
              )}
            </div>

            {/* Thermal Anomalies Propagation Cones Summary */}
            {thermalPropagationCones.length > 0 && (
              <div className="space-y-2 text-xs">
                {thermalPropagationCones.map((cone) => (
                  <div
                    key={cone.anomaly.id}
                    className="rounded-lg border border-amber-300 bg-amber-50/70 p-2.5 dark:border-amber-800 dark:bg-amber-950/35 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold text-amber-950 dark:text-amber-100">
                      <span>Cono Térmico · {cone.anomaly.sector}</span>
                      <span className="font-mono tabular-nums">{(cone.radiusM / 1000).toFixed(2)} km</span>
                    </div>
                    <div className="text-[11px] text-amber-900 dark:text-amber-200">
                      Viento {cone.windSpeedKmh} km/h hacia {cone.spreadDirCardinal} (±{cone.halfAngleDeg}°) ·{' '}
                      {cone.nearbySectors.length > 0
                        ? `Sectores en riesgo: ${cone.nearbySectors.join(', ')}`
                        : 'Sin sectores urbanos directos en el cono'}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Projection Breakdown for Active / Simulated Fires */}
            {fireProjections.length > 0 && (
              <div className="space-y-2.5 text-xs">
                {fireProjections.map((proj) => (
                  <div
                    key={proj.firePoint.id}
                    className="rounded-lg border border-orange-300 bg-orange-50/70 p-3 dark:border-orange-800 dark:bg-orange-950/40 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 font-bold text-orange-950 dark:text-orange-100">
                      <span>{proj.firePoint.label}</span>
                      <span className="font-mono tabular-nums">
                        {proj.rateOfSpreadMPerHour} m/h · Cono ±{proj.coneHalfAngleDeg}°
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px] tabular-nums">
                      {proj.isochrones.map((iso) => (
                        <div
                          key={iso.hours}
                          className="rounded bg-white/80 px-2 py-1 text-center dark:bg-slate-900/80 border border-orange-200/70 dark:border-orange-900"
                        >
                          <div className="font-bold text-slate-900 dark:text-white">+{iso.hours}h</div>
                          <div className="text-orange-700 dark:text-orange-300">{(iso.headDistanceM / 1000).toFixed(2)} km</div>
                          <div className="text-slate-500">{iso.areaHectares} ha</div>
                        </div>
                      ))}
                    </div>
                    {proj.spottingRisk && (
                      <p className="text-[11px] font-semibold text-red-700 dark:text-red-300">
                        Riesgo de pavesas a distancia por ráfagas de {proj.windGustsKmh} km/h.
                      </p>
                    )}
                    {(proj.threatenedSafeZones.length > 0 || proj.threatenedSupplyZones.length > 0) && (
                      <p className="text-[11px] font-semibold text-red-800 dark:text-red-200">
                        Trayectoria +4h intercepta:{' '}
                        {[...proj.threatenedSafeZones, ...proj.threatenedSupplyZones].join(' · ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Personalized Risk Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Evaluación de Exposición Local
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sector más cercano: {riskAssessment.nearestSector}
                </p>
              </div>
              <MapPin className="h-5 w-5 text-sky-600 shrink-0" aria-hidden="true" />
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {activeGridCell && (
                <div className="py-2.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <Grid3x3 className="h-4 w-4 mt-0.5 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                          <span>Cuadrante CONAF/CORMA</span>
                          <span className="font-mono text-xs font-extrabold text-red-700 dark:text-red-300">
                            {activeGridCell.conafPriorityCode} · {activeGridCell.code}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            ({activeGridCell.utmCode})
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {activeGridCell.fuelModel}
                        </div>
                        <div className="text-xs text-slate-700 dark:text-slate-300 mt-0.5">
                          {activeGridCell.dispatchProtocol}
                        </div>
                      </div>
                    </div>
                    <span className={`text-xs font-bold whitespace-nowrap ${GRID_PRIORITY_META[activeGridCell.priority].badgeText}`}>
                      {GRID_PRIORITY_META[activeGridCell.priority].label}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pl-6 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    <span>
                      {activeGridCell.hydrantCount} grifo(s) · {activeGridCell.safeZoneCount} zona(s) segura(s) ·{' '}
                      {activeGridCell.supplyZoneCount} abast.
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        spawnDrillFire(
                          `sim-grid-${activeGridCell.code}`,
                          `Foco Simulado Cuadrante ${activeGridCell.code}`,
                          activeGridCell.sector,
                          activeGridCell.center[0],
                          activeGridCell.center[1],
                          13
                        )
                      }
                      className="font-sans font-semibold text-orange-700 hover:underline dark:text-orange-400"
                    >
                      Simular foco en {activeGridCell.code}
                    </button>
                  </div>
                </div>
              )}

              <div className="py-2.5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                  <Waves className="h-4 w-4 mt-0.5 text-red-600 shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">Tsunami (ZAIT SHOA)</div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {riskAssessment.insideZait
                        ? `Dentro de ${riskAssessment.zaitZoneName}`
                        : 'Sobre cota segura (> 30 msnm)'}
                    </div>
                  </div>
                </div>
                <span className={`text-xs font-bold whitespace-nowrap ${LEVEL_STYLES[riskAssessment.tsunamiExposure].badgeClass}`}>
                  {LEVEL_STYLES[riskAssessment.tsunamiExposure].label}
                </span>
              </div>

              <div className="py-2.5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                  <Flame className="h-4 w-4 mt-0.5 text-orange-600 shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">Incendio Forestal (IUF)</div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {riskAssessment.insideIuf
                        ? `En interfaz: ${riskAssessment.iufZoneName}`
                        : 'Fuera de polígono denso de plantación'}
                    </div>
                  </div>
                </div>
                <span className={`text-xs font-bold whitespace-nowrap ${LEVEL_STYLES[riskAssessment.wildfireExposure].badgeClass}`}>
                  {LEVEL_STYLES[riskAssessment.wildfireExposure].label}
                </span>
              </div>

              <div className="py-2.5 space-y-1">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  Zona Segura más cercana
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {riskAssessment.nearestSafeZoneName} ·{' '}
                  <strong className="font-mono tabular-nums">
                    {formatDistanceEs(riskAssessment.distanceToSafeZoneM)}
                  </strong>{' '}
                  en línea recta
                </p>
                {userGpsMetrics && (
                  <p className="text-[11px] text-sky-700 dark:text-sky-300 font-medium">
                    Desde tu GPS: <strong>{userGpsMetrics.nearestSafeZone.name}</strong> a{' '}
                    <span className="font-mono tabular-nums font-bold">
                      {formatDistanceEs(userGpsMetrics.straightDistanceM)}
                    </span>{' '}
                    ({formatDistanceEs(userGpsMetrics.walkingDistanceM)} caminando · {userGpsMetrics.walkingMinutes} min)
                  </p>
                )}
              </div>

              <div className="py-2.5 space-y-1">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                  <Droplets className="h-4 w-4 text-blue-600 shrink-0" aria-hidden="true" />
                  Zona de Abastecimiento más cercana
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {riskAssessment.nearestSupplyZoneName} ·{' '}
                  <strong className="font-mono tabular-nums">{riskAssessment.distanceToSupplyZoneM} m</strong>
                </p>
              </div>

              {nearestHydrantInfo && (
                <div className="py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[9px] font-mono font-bold text-white shrink-0">
                        H
                      </span>
                      Grifo más cercano ({nearestHydrantInfo.hydrant.code})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setLayers((prev) => ({ ...prev, hydrants: true }));
                        mapRef.current?.flyTo(
                          [nearestHydrantInfo.hydrant.lat, nearestHydrantInfo.hydrant.lon],
                          16,
                          { duration: 0.6 }
                        );
                      }}
                      className="text-[11px] font-semibold text-red-700 hover:underline dark:text-red-400 whitespace-nowrap"
                    >
                      Centrar en grifo
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {nearestHydrantInfo.hydrant.address} ·{' '}
                    <strong className="font-mono tabular-nums">{nearestHydrantInfo.distanceM} m</strong> (
                    {nearestHydrantInfo.hydrant.flowLpm.toLocaleString('es-CL')} L/min ·{' '}
                    {nearestHydrantInfo.hydrant.status === 'operativo'
                      ? 'Operativo'
                      : nearestHydrantInfo.hydrant.status === 'baja_presion'
                        ? 'Baja Presión'
                        : 'Mantención'}
                    )
                  </p>
                </div>
              )}

              <div className="pt-2.5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                <p><strong>Suelo Sísmico:</strong> {riskAssessment.seismicSoilNote}</p>
                <p><strong>UV Actual:</strong> {riskAssessment.uvRecommendation}</p>
              </div>
            </div>
          </div>

          {/* X-4 Dispatch Calculator Card on Forest Grid */}
          <div className="rounded-xl border border-red-200 bg-white p-5 dark:border-red-900/60 dark:bg-slate-900 space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Truck className="h-4 w-4 text-red-600 shrink-0" aria-hidden="true" />
                  Calculadora de Despacho X-4 · {x4DispatchCalc.gridCode}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {x4DispatchCalc.gridSector} · Cálculo automático en el punto evaluado
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(x4DispatchCalc.summaryLines);
                    setCopiedDispatch(true);
                    setTimeout(() => setCopiedDispatch(false), 1800);
                  } catch {
                    // Clipboard ignore
                  }
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 shrink-0"
              >
                {copiedDispatch ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    Copiada
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copiar Ficha X-4
                  </>
                )}
              </button>
            </div>

            <div className="rounded-lg border border-orange-200 bg-orange-50/70 px-3 py-2 text-[11px] font-medium text-orange-950 dark:border-orange-900/70 dark:bg-orange-950/35 dark:text-orange-100">
              <strong>Regla Comandancia:</strong> {x4DispatchCalc.dispatchRule}
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                3 Compañías / Cuarteles más cercanos (ETA ruta):
              </div>
              <div className="space-y-1">
                {x4DispatchCalc.closestStations.map((item, idx) => (
                  <button
                    key={item.station.id}
                    type="button"
                    onClick={() => mapRef.current?.flyTo([item.station.lat, item.station.lon], 15, { duration: 0.6 })}
                    className="w-full flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left hover:border-red-300 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <span className="truncate font-semibold text-slate-900 dark:text-white">
                      {idx + 1}. [{item.station.shortBadge || 'B'}] {item.station.name}
                    </span>
                    <span className="font-mono text-[11px] font-bold text-red-700 dark:text-red-400 tabular-nums shrink-0">
                      {(item.roadM / 1000).toFixed(1)} km · ~{item.etaMin} min
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                <span>Grifos y Piscinas Forestales (radio 1,5 km):</span>
                <span
                  className={`font-mono ${
                    x4DispatchCalc.requiresTankerSupport
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {x4DispatchCalc.within1500m} en radio
                </span>
              </div>
              <div className="space-y-1">
                {x4DispatchCalc.waterSources.map((w) => (
                  <div
                    key={w.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <span className="truncate text-[11px] text-slate-800 dark:text-slate-200">
                      <strong className="font-mono text-sky-700 dark:text-sky-400">{w.code}</strong> · {w.label}
                    </span>
                    <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-300 tabular-nums shrink-0">
                      {w.distM} m
                    </span>
                  </div>
                ))}
              </div>
              {x4DispatchCalc.requiresTankerSupport && (
                <p className="text-[11px] font-semibold text-red-700 dark:text-red-300">
                  Sin fuente &lt; 1,5 km: Despachar carro aljibe Z-4 de apoyo en primer llamado.
                </p>
              )}
            </div>
          </div>

          {/* Evacuation Route Simulator */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Simulador de Evacuación</h2>
              <Navigation className="h-4 w-4 text-sky-600" aria-hidden="true" />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSimThreat('tsunami')}
                className={`rounded-lg px-3 py-2 text-xs font-semibold min-h-[40px] ${
                  simThreat === 'tsunami'
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                Tsunami tras sismo
              </button>
              <button
                type="button"
                onClick={() => setSimThreat('incendio')}
                className={`rounded-lg px-3 py-2 text-xs font-semibold min-h-[40px] ${
                  simThreat === 'incendio'
                    ? 'bg-orange-600 text-white'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                Incendio Forestal
              </button>
            </div>

            <div>
              <label htmlFor="sim-pace" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Velocidad de desplazamiento (incluye factor pendiente rural 1.28x)
              </label>
              <select
                id="sim-pace"
                value={simPace}
                onChange={(e) => setSimPace(e.target.value as 'senior' | 'standard' | 'run')}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white min-h-[42px]"
              >
                <option value="senior">Adulto mayor / Asistido (3.2 km/h)</option>
                <option value="standard">Caminata estándar (4.8 km/h)</option>
                <option value="run">Trote / Evacuación rápida (8.5 km/h)</option>
              </select>
            </div>

            {simulationResult.isCompromised && (
              <div className="rounded-lg border border-emerald-400 bg-emerald-50 p-3 text-xs text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-100 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  Desvío Seguro Activado automáticamente
                </div>
                <p className="text-[11px]">
                  La ruta directa hacia <strong>{simulationResult.compromisedSafeZone?.name}</strong> fue evitada:{' '}
                  {simulationResult.compromiseReasons.join(' · ')}.
                </p>
              </div>
            )}

            <div className="rounded-lg bg-slate-50 p-3.5 text-xs space-y-1.5 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="flex justify-between">
                <span className="text-slate-500">
                  {simulationResult.isCompromised ? 'Destino seguro alternativo:' : 'Destino seguro:'}
                </span>
                <span className="font-semibold text-slate-900 dark:text-white text-right">
                  {simulationResult.targetSafeZone.name}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Distancia estimada ruta:</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                  {simulationResult.routeDistanceM} m
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tiempo estimado evacuación:</span>
                <span className="font-mono font-bold text-sky-700 dark:text-sky-400 tabular-nums">
                  {simulationResult.etaMin} min ({simulationResult.speedKmh} km/h)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Abastecimiento vinculado:</span>
                <span className="font-medium text-blue-700 dark:text-blue-400 text-right">
                  {simulationResult.nearestSupply.code} (+{simulationResult.supplyFromSafeM} m)
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSimActive(true);
                  setCountdownSec(simulationResult.etaSec);
                }}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 min-h-[44px]"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                Trazar Ruta y Cuenta Regresiva
              </button>
              {simActive && (
                <button
                  type="button"
                  onClick={() => {
                    setSimActive(false);
                    setCountdownSec(null);
                  }}
                  aria-label="Reiniciar simulador de evacuación"
                  className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-3 py-2.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 min-h-[44px]"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              )}
            </div>

            {countdownSec !== null && (
              <div className="flex items-center justify-between rounded-lg bg-sky-50 px-3.5 py-2.5 text-sky-900 dark:bg-sky-950/60 dark:text-sky-100 border border-sky-200 dark:border-sky-800">
                <span className="inline-flex items-center gap-2 text-xs font-semibold">
                  <Timer className="h-4 w-4" aria-hidden="true" />
                  Tiempo restante simulado a cota segura:
                </span>
                <span className="font-mono text-base font-bold tabular-nums">
                  {formatCountdown(countdownSec)}
                </span>
              </div>
            )}
          </div>

          {/* Bottleneck Corridors & Real-Time SENAPRED / CAT Biobío Correction Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Ban className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                  Estado de Rutas en Tiempo Real
                </h2>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        upstreamStatus?.senapred === 'live' ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                      aria-hidden="true"
                    />
                    SENAPRED {upstreamStatus?.senapred === 'live' ? 'Vivo' : 'Caché'}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        upstreamStatus?.catBiobio === 'live' ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                      aria-hidden="true"
                    />
                    CAT Biobío {upstreamStatus?.catBiobio === 'live' ? 'Vivo' : 'Caché'}
                  </span>
                  <span>·</span>
                  <span className="font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                    {disruptedCorridorsCount === 0
                      ? 'Todas despejadas'
                      : `${disruptedCorridorsCount} con novedad`}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSyncRoadFeed}
                disabled={syncingRoadsLocal || isSyncingRoadAndAlerts}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 min-h-[32px]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncingRoadsLocal || isSyncingRoadAndAlerts ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Sync Vivo
              </button>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {bottleneckStatuses.map(
                ({ corridor, status, source, reason, updatedAt, manualOverride }) => {
                  const isBlocked = status === 'bloqueada';
                  const isRestricted = status === 'con_restriccion';
                  const isEditing = editingCorridorId === corridor.id;
                  const isBusy = corridorBusyId === corridor.id;

                  return (
                    <div
                      key={corridor.id}
                      className={`rounded-lg border p-2.5 text-xs space-y-1.5 ${
                        isBlocked
                          ? 'border-red-300 bg-red-50/75 dark:border-red-800 dark:bg-red-950/35'
                          : isRestricted
                            ? 'border-amber-300 bg-amber-50/75 dark:border-amber-800 dark:bg-amber-950/30'
                            : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectLocation([corridor.lat, corridor.lon]);
                            mapRef.current?.flyTo([corridor.lat, corridor.lon], 15, { duration: 0.6 });
                          }}
                          className="font-semibold text-left text-slate-900 dark:text-white hover:text-sky-700 dark:hover:text-sky-400 truncate"
                        >
                          {corridor.name}
                        </button>
                        <span
                          className={`font-mono text-[10px] font-bold shrink-0 ${
                            isBlocked
                              ? 'text-red-700 dark:text-red-300'
                              : isRestricted
                                ? 'text-amber-800 dark:text-amber-300'
                                : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {isBlocked ? 'BLOQUEADA' : isRestricted ? 'CON RESTRICCIÓN' : 'DESPEJADA'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {ROAD_SOURCE_LABELS[source]}
                        </span>
                        {manualOverride && (
                          <span className="rounded bg-sky-100 px-1 py-0.5 font-semibold text-sky-800 dark:bg-sky-900/50 dark:text-sky-300">
                            Corregida
                          </span>
                        )}
                        <span>·</span>
                        <span>{formatQuakeRelativeTimeEs(updatedAt)}</span>
                      </div>

                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                        {reason}
                      </p>

                      {/* Real-Time Inline Correction Controls */}
                      <div className="pt-1 flex flex-wrap items-center justify-between gap-1.5">
                        <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                          {(
                            [
                              ['despejada', 'Despejada'],
                              ['con_restriccion', 'Restricción'],
                              ['bloqueada', 'Bloqueada'],
                            ] as const
                          ).map(([stKey, stLabel]) => {
                            const active = status === stKey;
                            return (
                              <button
                                key={stKey}
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleCorrectRoadStatus(corridor.id, stKey)}
                                className={`rounded px-2 py-1 text-[10px] font-bold transition-colors disabled:opacity-50 ${
                                  active
                                    ? stKey === 'bloqueada'
                                      ? 'bg-red-600 text-white'
                                      : stKey === 'con_restriccion'
                                        ? 'bg-amber-600 text-white'
                                        : 'bg-emerald-600 text-white'
                                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                                }`}
                              >
                                {stLabel}
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) {
                              setEditingCorridorId(null);
                              setEditingReason('');
                            } else {
                              setEditingCorridorId(corridor.id);
                              setEditingReason(reason);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          {isEditing ? 'Cancelar' : 'Corregir motivo'}
                        </button>
                      </div>

                      {isEditing && (
                        <div className="pt-1.5 flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editingReason}
                            onChange={(e) => setEditingReason(e.target.value)}
                            maxLength={200}
                            placeholder="Ej: Despejada por cuadrilla / Pista habilitada..."
                            aria-label={`Motivo actualizado para ${corridor.name}`}
                            className="flex-1 min-w-0 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleCorrectRoadStatus(
                                corridor.id,
                                status,
                                editingReason.trim() || undefined
                              )
                            }
                            className="rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-700 disabled:opacity-50 shrink-0"
                          >
                            Guardar
                          </button>
                        </div>
                      )}
                    </div>
                  );
                }
              )}
            </div>

            {catBiobioBulletins.length > 0 && (
              <div className="border-t border-slate-200 pt-2.5 dark:border-slate-800 space-y-2">
                <button
                  type="button"
                  onClick={() => setShowBulletinsStrip((v) => !v)}
                  className="w-full flex items-center justify-between text-[11px] font-bold text-sky-800 hover:text-sky-900 dark:text-sky-300"
                >
                  <span>
                    Boletines en vivo CAT Biobío / UOCT ({catBiobioBulletins.length})
                  </span>
                  <span>{showBulletinsStrip ? 'Ocultar' : 'Ver'}</span>
                </button>
                {showBulletinsStrip && (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1 text-[11px]">
                    {catBiobioBulletins.slice(0, 6).map((b) => (
                      <div
                        key={b.id}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950 space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold text-slate-900 dark:text-white">
                          <span className="truncate">{b.location}</span>
                          <span
                            className={`font-mono text-[10px] shrink-0 ${
                              b.suggestedRoadStatus === 'bloqueada'
                                ? 'text-red-600 dark:text-red-400'
                                : b.suggestedRoadStatus === 'con_restriccion'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {b.category}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 leading-snug line-clamp-2">
                          {b.description}
                        </p>
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                          <span>{b.dateLabel}</span>
                          {b.url && b.url.startsWith('https://') && (
                            <a
                              href={b.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 font-semibold text-sky-700 hover:underline dark:text-sky-400"
                            >
                              <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                              Fuente
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="border-t border-slate-200 pt-3 dark:border-slate-800 space-y-2 text-xs">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                Reportar vía bloqueada en vivo (recalcula desvío):
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  aria-label="Seleccionar cuello de botella o punto evaluado"
                  value={blockageTargetId}
                  onChange={(e) => setBlockageTargetId(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white min-h-[38px]"
                >
                  <option value="punto_actual">Punto actual en mapa ({riskAssessment.nearestSector.split(' (')[0]})</option>
                  {BOTTLENECK_CORRIDORS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Causa del bloqueo vial"
                  value={blockageCause}
                  onChange={(e) => setBlockageCause(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white min-h-[38px]"
                >
                  <option value="Árbol o rama caída">Árbol o rama caída</option>
                  <option value="Fuego / humo denso en berma">Fuego / humo denso en berma</option>
                  <option value="Congestión vehicular extrema">Congestión vehicular extrema</option>
                  <option value="Derrumbe o socavón">Derrumbe o socavón</option>
                  <option value="Poste o cable eléctrico caído">Poste o cable eléctrico caído</option>
                </select>
              </div>
              <button
                type="button"
                disabled={blockageBusy}
                onClick={handleQuickReportBlockage}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60 min-h-[38px]"
              >
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {blockageBusy ? 'Publicando bloqueo...' : 'Reportar Vía Bloqueada'}
              </button>
              {blockageFeedback && (
                <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">{blockageFeedback}</p>
              )}
            </div>
          </div>
        </div>
        )}
      </div>

      {!mapFocusMode && (
      <>
      {/* Dedicated Supply Zones & Safe Zones Directory Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Zonas de Abastecimiento y Puntos Seguros · Comuna de Tomé y Menque
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Stock de agua potable APR, raciones 72 horas, respaldo eléctrico y soporte médico fuera de cota de inundación.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                <th className="py-3 px-4">Código / Zona de Abastecimiento</th>
                <th className="py-3 px-4">Sector</th>
                <th className="py-3 px-4 text-right">Agua Potable</th>
                <th className="py-3 px-4 text-right">Raciones 72h</th>
                <th className="py-3 px-4">Energía y Soporte Médico</th>
                <th className="py-3 px-4">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {SUPPLY_ZONES.map((sup) => (
                <tr
                  key={sup.id}
                  onClick={() => {
                    onSelectLocation([sup.lat, sup.lon]);
                    mapRef.current?.flyTo([sup.lat, sup.lon], 15, { duration: 0.6 });
                  }}
                  className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900 dark:text-white">{sup.code} · {sup.name}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{sup.suppliesList.join(' · ')}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">{sup.sector}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                    {sup.waterLiters.toLocaleString('es-CL')} L
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                    {sup.foodRations72h}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                    <div>{sup.powerBackup}</div>
                    <div className="text-slate-500 dark:text-slate-400">{sup.medicalSupport}</div>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-xs font-semibold">
                    {sup.operationalStatus === 'operativo' ? (
                      <span className="text-emerald-700 dark:text-emerald-400">Operativo</span>
                    ) : (
                      <span className="text-amber-700 dark:text-amber-400">Reserva parcial</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cuerpo de Bomberos de Tomé · Todas las Compañías y Cuartel General */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-red-700 text-[10px] font-mono font-extrabold text-white shrink-0">
                B
              </span>
              Cuerpo de Bomberos de Tomé · Cuartel General y Cías. 1ª, 2ª, 4ª, 5ª, 6ª, 7ª y 8ª
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Todas las compañías y cuarteles de la comuna (Centro, Bellavista, Tomé Alto, Menque, Dichato y Rafael). Toque una estación para centrar el mapa.
            </p>
          </div>
          <span className="font-mono text-xs font-bold text-red-700 dark:text-red-400">
            Emergencias 132 · Central (41) 2657198
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 p-4">
          {CRITICAL_INFRA.filter((inf) => inf.type === 'bomberos').map((station) => {
            const distM = haversineDistanceMeters(selectedLocation[0], selectedLocation[1], station.lat, station.lon);
            return (
              <button
                key={station.id}
                type="button"
                onClick={() => {
                  onSelectLocation([station.lat, station.lon]);
                  mapRef.current?.flyTo([station.lat, station.lon], 16, { duration: 0.6 });
                }}
                className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-left hover:border-red-300 hover:bg-red-50/40 transition-colors dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-red-800"
              >
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-red-700 font-mono text-[11px] font-extrabold text-white shadow-2xs mt-0.5">
                  {station.shortBadge || 'B'}
                </span>
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="flex items-center justify-between gap-2 text-xs font-bold text-slate-900 dark:text-white">
                    <span className="truncate">{station.name}</span>
                    <span className="font-mono text-[11px] text-sky-700 dark:text-sky-400 tabular-nums shrink-0">
                      {distM >= 1000 ? `${(distM / 1000).toFixed(1)} km` : `${distM} m`}
                    </span>
                  </span>
                  {station.address && (
                    <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      {station.address}
                    </span>
                  )}
                  <span className="block text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                    {station.detail}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Catastro Hídrico Rural, Helipuntos y Acceso Carros Bomba */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Droplets className="h-4 w-4 text-sky-600 shrink-0" aria-hidden="true" />
              Catastro Hídrico Rural, Helipuntos y Acceso Carros Bomba (Menque y Tomé)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Estanques APR, piscinas forestales, vertientes y helipuntos CONAF con capacidad en litros, acople y aptitud de ingreso para aljibes o carros 4x4.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar reservas hídricas por acceso de carros">
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'aljibe_pesado', label: 'Aljibe Pesado' },
                { id: 'carro_forestal_4x4', label: 'Forestal 4x4' },
                { id: 'solo_motobomba_aereo', label: 'Motobomba / Aéreo' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setWaterAccessFilter(f.id)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors min-h-[34px] ${
                  waterAccessFilter === f.id
                    ? 'bg-sky-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                <th className="py-2.5 px-4">Código / Reserva Hídrica</th>
                <th className="py-2.5 px-4">Sector</th>
                <th className="py-2.5 px-4 text-right">Capacidad</th>
                <th className="py-2.5 px-4">Acceso Carros y Acople</th>
                <th className="py-2.5 px-4 text-right">Distancia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredRuralWater.map(({ point, distanceM }) => (
                <tr
                  key={point.id}
                  onClick={() => {
                    setLayers((prev) => ({ ...prev, waterApr: true }));
                    onSelectLocation([point.lat, point.lon]);
                    mapRef.current?.flyTo([point.lat, point.lon], 15, { duration: 0.6 });
                  }}
                  className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      <span className="font-mono text-sky-700 dark:text-sky-400 mr-1.5">{point.code}</span>
                      {point.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{point.accessNote}</div>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-slate-700 dark:text-slate-300">{point.sector}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                    {point.capacityLiters.toLocaleString('es-CL')} L
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {point.truckAccess === 'aljibe_pesado'
                        ? 'Apto Camión Aljibe Pesado'
                        : point.truckAccess === 'carro_forestal_4x4'
                          ? 'Apto Carro Forestal 4x4'
                          : 'Solo Motobomba / Aéreo'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{point.couplingSpec}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-sky-700 dark:text-sky-400 whitespace-nowrap">
                    {distanceM >= 1000 ? `${(distanceM / 1000).toFixed(1)} km` : `${distanceM} m`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Catastro Comunal Completo de Grifos (SISS / Essbio + APR Rural) */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-[10px] font-mono font-extrabold text-white shrink-0">
                  H
                </span>
                Catastro Comunal de Grifos · Comuna de Tomé ({allHydrants.length} puntos)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Catastro oficial SISS / Essbio (Tomé Urbano, Bellavista, Dichato, Pingueral, Cocholguín, Rafael, Punta de Parra) + bocas rurales APR (Menque y Coliumo). Ordenados por cercanía al punto evaluado.
              </p>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={hydrantQuery}
                onChange={(e) => setHydrantQuery(e.target.value)}
                placeholder="Buscar calle, sector o código SISS..."
                aria-label="Buscar grifo en la comuna de Tomé"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white min-h-[38px]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar grifos por sector">
            <button
              type="button"
              onClick={() => setHydrantSectorFilter('Todos')}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                hydrantSectorFilter === 'Todos'
                  ? 'bg-slate-900 text-white dark:bg-sky-600'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
              }`}
            >
              Todos ({allHydrants.length})
            </button>
            {hydrantSectorCounts.map(([sectorName, count]) => (
              <button
                key={sectorName}
                type="button"
                onClick={() => setHydrantSectorFilter(sectorName)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                  hydrantSectorFilter === sectorName
                    ? 'bg-slate-900 text-white dark:bg-sky-600'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                {sectorName} ({count})
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                <th className="py-2.5 px-4">Código / Dirección</th>
                <th className="py-2.5 px-4">Sector</th>
                <th className="py-2.5 px-4">Tipo y Especificación</th>
                <th className="py-2.5 px-4 text-right">Caudal Ref.</th>
                <th className="py-2.5 px-4 text-right">Distancia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredHydrantsWithDist.slice(0, 25).map(({ hydrant, distanceM }) => (
                <tr
                  key={hydrant.id}
                  onClick={() => {
                    setLayers((prev) => ({ ...prev, hydrants: true }));
                    mapRef.current?.flyTo([hydrant.lat, hydrant.lon], 17, { duration: 0.6 });
                  }}
                  className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      <span className="font-mono text-red-700 dark:text-red-400 mr-1.5">{hydrant.code}</span>
                      {hydrant.address}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {hydrant.operator} · {hydrant.source}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {hydrant.sector}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                    <div>
                      {hydrant.hydrantType === 'grifo_rural_apr'
                        ? 'Grifo Rural / Boca APR'
                        : hydrant.hydrantType === 'subterraneo'
                          ? 'Subterráneo'
                          : 'Columna'}
                    </div>
                    {hydrant.note && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{hydrant.note}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                    {hydrant.flowLpm.toLocaleString('es-CL')} L/min
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-sky-700 dark:text-sky-400 whitespace-nowrap">
                    {distanceM.toLocaleString('es-CL')} m
                  </td>
                </tr>
              ))}
              {filteredHydrantsWithDist.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500 dark:text-slate-400">
                    Sin grifos coincidentes con el filtro actual.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {filteredHydrantsWithDist.length > 25 && (
            <div className="border-t border-slate-100 px-4 py-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
              Mostrando los <strong className="font-mono tabular-nums">25</strong> grifos más cercanos de{' '}
              <strong className="font-mono tabular-nums">{filteredHydrantsWithDist.length}</strong> coincidentes. Use el buscador de calle para ubicar un grifo específico y centrar el mapa.
            </div>
          )}
        </div>
      </div>
      </>
      )}
    </section>
  );
};
