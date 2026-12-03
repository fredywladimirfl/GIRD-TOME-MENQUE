import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BatteryLow,
  BellRing,
  BookOpen,
  ChevronDown,
  CloudSun,
  Contrast,
  Crosshair,
  FileCode2,
  FileText,
  Flame,
  HeartPulse,
  LayoutDashboard,
  Map as MapIcon,
  Monitor,
  Moon,
  MoreHorizontal,
  PhoneCall,
  QrCode,
  RefreshCw,
  Share2,
  ShieldAlert,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Type,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import girdAppIcon from './assets/images/gird_app_icon_1795939925001.jpg';
import { ArchitectureDocsPanel } from './components/ArchitectureDocsPanel';
import { BomberosTomePanel } from './components/BomberosTomePanel';
import { CommunityPanel } from './components/CommunityPanel';
import { DailyBriefingModal } from './components/DailyBriefingModal';
import { EmergencySurvivalModal } from './components/EmergencySurvivalModal';
import { ForestFirePanel } from './components/ForestFirePanel';
import { GuidesAndPlanPanel } from './components/GuidesAndPlanPanel';
import { HelpModal } from './components/HelpModal';
import { MajorEarthquakeAlertToast } from './components/MajorEarthquakeAlertToast';
import { OfflinePackButton } from './components/OfflinePackButton';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { RedAlertToast } from './components/RedAlertToast';
import { RiskMapPanel } from './components/RiskMapPanel';
import { SeismologyPanel } from './components/SeismologyPanel';
import { ShareAppModal } from './components/ShareAppModal';
import { StateAlertInboxModal, getAlertSignature } from './components/StateAlertInboxModal';
import { SummaryDashboardPanel } from './components/SummaryDashboardPanel';
import { TouristQrModeModal } from './components/TouristQrModeModal';
import { WeatherAndAlertsPanel } from './components/WeatherAndAlertsPanel';
import { SAFE_ZONES, SUPPLY_ZONES } from './data/tomeMenqueGeoJson';
import { distanceKmBetweenCoords, useLiveGps } from './hooks/useLiveGps';
import { useEmergencyAudio } from './hooks/usePWAInstall';
import { usePushNotifications } from './hooks/usePushNotifications';
import {
  OFFLINE_QUEUE_UPDATED_EVENT,
  getOfflineCheckinsQueue,
  getOfflineReportsQueue,
  loadTelemetrySnapshotFromDb,
  removeOfflineCheckin,
  removeOfflineReport,
  saveTelemetrySnapshotToDb,
} from './utils/offlineMapCache';
import { dedupeActiveAlerts } from './utils/dedupeAlerts';
import type {
  ActiveAlert,
  AgencyFeedStatus,
  AlertLevel,
  AppViewMode,
  BrigadeResourceRecord,
  CatBiobioBulletin,
  CommunityReport,
  EarthquakeEvent,
  PendingOfflineCheckin,
  PendingOfflineReport,
  RoadCorridorState,
  SafeCheckinRecord,
  SeismicMaxDistanceKm,
  SeismicThresholdMag,
  ShelterRecord,
  StateAgencySyncInfo,
  ThermalAnomaly,
  UserRole,
  VolcanoStatus,
  VulnerableNeighbor,
  WeatherLocationId,
  WeatherTelemetry,
} from './types/gird';

type AppView =
  | 'resumen'
  | 'sismologia'
  | 'incendios'
  | 'mapa'
  | 'clima'
  | 'bomberos'
  | 'guias'
  | 'comunidad'
  | 'arquitectura';

interface UserPrefs {
  homeSector: 'menque' | 'tome';
  alertFilter: 'todas' | 'naranja_rojo' | 'solo_rojo';
  silentOverrideRed: boolean;
  instantQuakeAlertEnabled?: boolean;
  seismicAlertMinMag?: SeismicThresholdMag;
  seismicAlertMaxKm?: SeismicMaxDistanceKm;
  syncIntervalMinutes?: 15 | 30;
  configured: boolean;
}

const PREFS_STORAGE_KEY = 'gird_tome_menque_prefs_v1';
const STATE_ACK_STORAGE_KEY = 'gird_state_alert_ack_v1';
const VIEW_MODE_STORAGE_KEY = 'gird_view_mode_v1';
const DEFAULT_SYNC_INTERVAL_MINUTES: 15 | 30 = 15;

const LEVEL_RANK: Record<AlertLevel, number> = {
  verde: 0,
  amarillo: 1,
  naranja: 2,
  rojo: 3,
};

const LEVEL_LABEL: Record<AlertLevel, string> = {
  verde: 'Verde · Prevención',
  amarillo: 'Amarillo · Alerta Temprana',
  naranja: 'Naranja · Alerta',
  rojo: 'Rojo · Alarma',
};

const VALID_VIEWS: AppView[] = [
  'resumen',
  'sismologia',
  'incendios',
  'mapa',
  'clima',
  'bomberos',
  'guias',
  'comunidad',
  'arquitectura',
];

export default function App() {
  const [activeView, setActiveView] = useState<AppView>(() => {
    if (typeof window !== 'undefined') {
      const paramView = new URLSearchParams(window.location.search).get('view') as AppView | null;
      if (paramView && VALID_VIEWS.includes(paramView)) {
        return paramView;
      }
    }
    return 'resumen';
  });
  const [darkMode, setDarkMode] = useState(false);
  const [largeText, setLargeText] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [nightEmergencyMode, setNightEmergencyMode] = useState(false);
  const [viewMode, setViewMode] = useState<AppViewMode>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
        if (stored === 'web' || stored === 'app' || stored === 'auto') return stored;
      } catch {
        // Ignore storage error
      }
    }
    return 'auto';
  });
  const [isWideViewport, setIsWideViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );
  const [isTabletOrLarger, setIsTabletOrLarger] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 640px)').matches : true
  );
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [appMoreMenuOpen, setAppMoreMenuOpen] = useState(false);
  const toolsPopoverRef = useRef<HTMLDivElement | null>(null);
  const [showPrefsDrawer, setShowPrefsDrawer] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [stateInboxOpen, setStateInboxOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [touristQrState, setTouristQrState] = useState<{
    open: boolean;
    spotId: string | null;
    tab: 'veraneante' | 'carteles';
  }>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('modo') === 'veraneante') {
        return {
          open: true,
          spotId: params.get('sector'),
          tab: 'veraneante',
        };
      }
    }
    return { open: false, spotId: null, tab: 'veraneante' };
  });
  const [isManualSyncing, setIsManualSyncing] = useState(false);
  const [silencedRedSignature, setSilencedRedSignature] = useState<string | null>(null);
  const [dismissedRedSignature, setDismissedRedSignature] = useState<string | null>(null);

  const [prefs, setPrefs] = useState<UserPrefs>(() => {
    try {
      const raw = localStorage.getItem(PREFS_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // Ignore storage error
    }
    return {
      homeSector: 'menque',
      alertFilter: 'todas',
      silentOverrideRed: true,
      instantQuakeAlertEnabled: true,
      seismicAlertMinMag: 4,
      seismicAlertMaxKm: 0,
      syncIntervalMinutes: DEFAULT_SYNC_INTERVAL_MINUTES,
      configured: false,
    };
  });

  const [acknowledgedList, setAcknowledgedList] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STATE_ACK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === 'string');
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });

  const initialIntervalMin: 15 | 30 = prefs.syncIntervalMinutes === 30 ? 30 : 15;
  const [syncInfo, setSyncInfo] = useState<StateAgencySyncInfo>(() => ({
    lastAgencySyncAt: new Date().toISOString(),
    nextAgencySyncAt: new Date(Date.now() + initialIntervalMin * 60 * 1000).toISOString(),
    syncIntervalMinutes: initialIntervalMin,
    monitoredAgencies: ['SENAPRED', 'CAT_BIOBIO', 'SHOA', 'CONAF', 'SERNAGEOMIN', 'DMC', 'CSN'],
  }));

  const gps = useLiveGps();
  const [weatherLocation, setWeatherLocation] = useState<WeatherLocationId>(prefs.homeSector);
  const [selectedLocation, setSelectedLocation] = useState<[number, number]>(
    prefs.homeSector === 'tome' ? [-36.6176, -72.9569] : [-36.5085, -72.9275]
  );

  const [weatherByLocation, setWeatherByLocation] = useState<
    Record<WeatherLocationId, WeatherTelemetry | null>
  >({
    menque: null,
    tome: null,
    gps: null,
  });
  const weather =
    weatherByLocation[weatherLocation] ?? weatherByLocation.menque ?? weatherByLocation.tome;
  const baseWeatherLocation: 'menque' | 'tome' =
    weatherLocation === 'tome'
      ? 'tome'
      : weatherLocation === 'menque'
        ? 'menque'
        : selectedLocation[0] < -36.57
          ? 'tome'
          : 'menque';
  const [rawAlerts, setAlerts] = useState<ActiveAlert[]>([]);
  const [rawAlertHistory48h, setAlertHistory48h] = useState<ActiveAlert[]>([]);
  const alerts = useMemo(() => dedupeActiveAlerts(rawAlerts, 'preserve'), [rawAlerts]);
  const alertHistory48h = useMemo(
    () => dedupeActiveAlerts(rawAlertHistory48h, 'time'),
    [rawAlertHistory48h]
  );
  const [roadStatuses, setRoadStatuses] = useState<RoadCorridorState[]>([]);
  const [catBiobioBulletins, setCatBiobioBulletins] = useState<CatBiobioBulletin[]>([]);
  const [realtimeAlertNotice, setRealtimeAlertNotice] = useState<string | null>(null);
  const [earthquakes, setEarthquakes] = useState<EarthquakeEvent[]>([]);
  const [earthquakeLastUpdated, setEarthquakeLastUpdated] = useState<string | null>(null);
  const [isRefreshingQuakes, setIsRefreshingQuakes] = useState(false);
  const [volcanoes, setVolcanoes] = useState<VolcanoStatus[]>([]);
  const [thermalAnomalies, setThermalAnomalies] = useState<ThermalAnomaly[]>([]);
  const [reports, setReports] = useState<CommunityReport[]>([]);
  const [checkins, setCheckins] = useState<SafeCheckinRecord[]>([]);
  const [shelters, setShelters] = useState<ShelterRecord[]>([]);
  const [brigadeResources, setBrigadeResources] = useState<BrigadeResourceRecord[]>([]);
  const [pendingOfflineReports, setPendingOfflineReports] = useState<PendingOfflineReport[]>([]);
  const [pendingOfflineCheckins, setPendingOfflineCheckins] = useState<PendingOfflineCheckin[]>([]);
  const [isSyncingOfflineQueue, setIsSyncingOfflineQueue] = useState(false);
  const [offlineSyncBanner, setOfflineSyncBanner] = useState<string | null>(null);
  const [vulnerableRecords, setVulnerableRecords] = useState<VulnerableNeighbor[]>([]);
  const [role, setRole] = useState<UserRole>('vecino');
  const [sseConnected, setSseConnected] = useState(false);
  const [livePulseTick, setLivePulseTick] = useState(0);
  const [syncCountdownSec, setSyncCountdownSec] = useState<number>(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeMajorQuakeAlert, setActiveMajorQuakeAlert] = useState<{
    quake: EarthquakeEvent;
    isSimulated: boolean;
  } | null>(null);

  const seismicAlertMinMag: SeismicThresholdMag =
    prefs.seismicAlertMinMag === 3 || prefs.seismicAlertMinMag === 5 ? prefs.seismicAlertMinMag : 4;
  const seismicAlertMaxKm: SeismicMaxDistanceKm =
    prefs.seismicAlertMaxKm === 150 || prefs.seismicAlertMaxKm === 250 || prefs.seismicAlertMaxKm === 400
      ? prefs.seismicAlertMaxKm
      : 0;

  const { playingType, playSiren, stop } = useEmergencyAudio();
  const pushNotifications = usePushNotifications('ambos');
  const silentOverrideRedRef = React.useRef(prefs.silentOverrideRed);
  const instantQuakeAlertEnabledRef = React.useRef(prefs.instantQuakeAlertEnabled !== false);
  const seismicAlertMinMagRef = React.useRef<SeismicThresholdMag>(seismicAlertMinMag);
  const seismicAlertMaxKmRef = React.useRef<SeismicMaxDistanceKm>(seismicAlertMaxKm);
  const ackSetRef = React.useRef<Set<string>>(new Set(acknowledgedList));
  const playSirenRef = React.useRef(playSiren);
  const silencedRedSigRef = React.useRef<string | null>(silencedRedSignature);
  const lastAutoPlayedRedSigRef = React.useRef<string | null>(null);
  const baselineQuakeIdsRef = React.useRef<Set<string> | null>(null);
  const alertedMajorQuakeIdsRef = React.useRef<Set<string>>(new Set());
  const flushingQueueRef = React.useRef(false);
  const manualStationOverrideRef = React.useRef(false);
  const gpsAutoActivatedRef = React.useRef(false);
  const lastGpsWeatherFetchRef = React.useRef<{ lat: number; lon: number; fetchedAtMs: number } | null>(null);
  const gpsPositionRef = React.useRef(gps.position);
  const weatherLocationRef = React.useRef(weatherLocation);

  useEffect(() => {
    gpsPositionRef.current = gps.position;
  }, [gps.position]);

  useEffect(() => {
    weatherLocationRef.current = weatherLocation;
  }, [weatherLocation]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.hash === '#alertas-oficiales-detalle' && activeView === 'clima') {
      const timer = window.setTimeout(() => {
        const el = document.getElementById('alertas-oficiales-detalle');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 220);
      return () => window.clearTimeout(timer);
    }
  }, [activeView]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; view?: string; hash?: string } | null;
      if (!data || data.type !== 'PUSH_NAVIGATE') return;
      if (data.view && VALID_VIEWS.includes(data.view as AppView)) {
        setActiveView(data.view as AppView);
      }
      if (data.hash === '#alertas-oficiales-detalle') {
        window.setTimeout(() => {
          const el = document.getElementById('alertas-oficiales-detalle');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, []);

  useEffect(() => {
    silentOverrideRedRef.current = prefs.silentOverrideRed;
  }, [prefs.silentOverrideRed]);

  useEffect(() => {
    instantQuakeAlertEnabledRef.current = prefs.instantQuakeAlertEnabled !== false;
  }, [prefs.instantQuakeAlertEnabled]);

  useEffect(() => {
    seismicAlertMinMagRef.current = seismicAlertMinMag;
  }, [seismicAlertMinMag]);

  useEffect(() => {
    seismicAlertMaxKmRef.current = seismicAlertMaxKm;
  }, [seismicAlertMaxKm]);

  const triggerImmediateMajorQuakeAlert = useCallback(
    (quake: EarthquakeEvent, isSimulated = false) => {
      if (!isSimulated) {
        if (!instantQuakeAlertEnabledRef.current) return;
        if (quake.magnitude <= seismicAlertMinMagRef.current) return;
        if (seismicAlertMaxKmRef.current > 0 && quake.distanceToMenqueKm > seismicAlertMaxKmRef.current) {
          return;
        }
        if (alertedMajorQuakeIdsRef.current.has(quake.id)) return;
        alertedMajorQuakeIdsRef.current.add(quake.id);
      }

      setActiveMajorQuakeAlert({ quake, isSimulated });

      try {
        playSirenRef.current('sismo');
      } catch {
        // Ignore browser autoplay block prior to user gesture
      }

      if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        const title = `${isSimulated ? '[Simulacro] ' : ''}SISMO M${quake.magnitude.toFixed(1)} (> ${seismicAlertMinMagRef.current}.0°)`;
        const body = `${quake.place} · A ${quake.distanceToMenqueKm} km de Menque (Prof. ${quake.depthKm} km).`;
        if ('serviceWorker' in navigator) {
          void navigator.serviceWorker.ready
            .then((reg) =>
              reg.showNotification(title, {
                body,
                tag: `gird-major-quake-${quake.id}`,
                requireInteraction: true,
                data: { url: '/?view=sismologia' },
              })
            )
            .catch(() => {
              try {
                new Notification(title, { body, tag: `gird-major-quake-${quake.id}` });
              } catch {
                // Ignore Notification fallback error
              }
            });
        } else {
          try {
            new Notification(title, { body, tag: `gird-major-quake-${quake.id}` });
          } catch {
            // Ignore Notification fallback error
          }
        }
      }
    },
    []
  );

  const handleTestMajorQuakeAlert = useCallback(() => {
    const sampleMag = seismicAlertMinMagRef.current >= 5 ? 5.2 : seismicAlertMinMagRef.current >= 4 ? 4.3 : 3.4;
    const sampleQuake: EarthquakeEvent = {
      id: `sim-quake-${Date.now()}`,
      magnitude: sampleMag,
      depthKm: 28,
      place: '18 km al NO de Tomé / Costa de Menque (Simulacro)',
      lat: -36.49,
      lon: -73.09,
      time: new Date().toISOString(),
      distanceToMenqueKm: 15,
      tsunamiEvaluation: 'sin_peligro',
      source: 'CSN',
    };
    triggerImmediateMajorQuakeAlert(sampleQuake, true);
  }, [triggerImmediateMajorQuakeAlert]);

  useEffect(() => {
    silencedRedSigRef.current = silencedRedSignature;
  }, [silencedRedSignature]);

  useEffect(() => {
    ackSetRef.current = new Set(acknowledgedList);
    try {
      localStorage.setItem(STATE_ACK_STORAGE_KEY, JSON.stringify(acknowledgedList));
    } catch {
      // Ignore storage error
    }
  }, [acknowledgedList]);

  useEffect(() => {
    playSirenRef.current = playSiren;
  }, [playSiren]);

  // Sync theme & accessibility classes on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', darkMode || nightEmergencyMode);
    root.classList.toggle('large-text', largeText);
    root.classList.toggle('high-contrast', highContrast);
    root.classList.toggle('night-emergency', nightEmergencyMode);
  }, [darkMode, largeText, highContrast, nightEmergencyMode]);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage error
    }
  }, [prefs]);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode);
    } catch {
      // Ignore storage error
    }
  }, [viewMode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mqWide = window.matchMedia('(min-width: 1024px)');
    const mqTablet = window.matchMedia('(min-width: 640px)');
    const handleWide = (e: MediaQueryListEvent) => setIsWideViewport(e.matches);
    const handleTablet = (e: MediaQueryListEvent) => setIsTabletOrLarger(e.matches);
    setIsWideViewport(mqWide.matches);
    setIsTabletOrLarger(mqTablet.matches);
    mqWide.addEventListener('change', handleWide);
    mqTablet.addEventListener('change', handleTablet);
    return () => {
      mqWide.removeEventListener('change', handleWide);
      mqTablet.removeEventListener('change', handleTablet);
    };
  }, []);

  useEffect(() => {
    setToolsMenuOpen(false);
    setAppMoreMenuOpen(false);
  }, [activeView, viewMode]);

  useEffect(() => {
    if (!toolsMenuOpen) return;
    const handlePointerDown = (ev: MouseEvent) => {
      if (toolsPopoverRef.current && !toolsPopoverRef.current.contains(ev.target as Node)) {
        setToolsMenuOpen(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setToolsMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [toolsMenuOpen]);

  // Hydrate cached telemetry immediately from IndexedDB on boot so offline restarts show full data
  useEffect(() => {
    let active = true;
    void loadTelemetrySnapshotFromDb().then((snap) => {
      if (!active || !snap) return;
      setWeatherByLocation((prev) => ({
        menque: prev.menque ?? snap.menqueWeather,
        tome: prev.tome ?? snap.tomeWeather,
        gps: prev.gps,
      }));
      if (snap.alerts?.length) setAlerts((prev) => (prev.length > 0 ? prev : snap.alerts));
      if (snap.alertHistory48h?.length) setAlertHistory48h((prev) => (prev.length > 0 ? prev : snap.alertHistory48h));
      if (snap.earthquakes?.length) setEarthquakes((prev) => (prev.length > 0 ? prev : snap.earthquakes));
      if (snap.volcanoes?.length) setVolcanoes((prev) => (prev.length > 0 ? prev : snap.volcanoes));
      if (snap.thermalAnomalies?.length) setThermalAnomalies((prev) => (prev.length > 0 ? prev : snap.thermalAnomalies));
      if (snap.reports?.length) setReports((prev) => (prev.length > 0 ? prev : snap.reports));
    });
    return () => {
      active = false;
    };
  }, []);

  const reloadOfflineQueues = useCallback(async () => {
    const [qReps, qChks] = await Promise.all([getOfflineReportsQueue(), getOfflineCheckinsQueue()]);
    setPendingOfflineReports(qReps);
    setPendingOfflineCheckins(qChks);
    return { qReps, qChks };
  }, []);

  const flushOfflineQueues = useCallback(async () => {
    if (flushingQueueRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    flushingQueueRef.current = true;
    setIsSyncingOfflineQueue(true);
    let syncedCount = 0;

    try {
      const [queuedReports, queuedCheckins] = await Promise.all([
        getOfflineReportsQueue(),
        getOfflineCheckinsQueue(),
      ]);

      for (const item of queuedReports) {
        try {
          const res = await fetch('/api/reports', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: item.type,
              severity: item.severity,
              sector: item.sector,
              title: item.title,
              description: item.description,
              reporterName: item.reporterName,
              lat: item.lat,
              lon: item.lon,
              photoDataUrl: item.photoDataUrl,
            }),
          });
          if (res.ok) {
            const created = (await res.json()) as CommunityReport;
            setReports((prev) => (prev.some((r) => r.id === created.id) ? prev : [created, ...prev]));
            await removeOfflineReport(item.clientId);
            syncedCount++;
          } else if (res.status >= 400 && res.status < 500) {
            await removeOfflineReport(item.clientId);
          }
        } catch {
          break;
        }
      }

      for (const chk of queuedCheckins) {
        try {
          const res = await fetch('/api/checkins', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              familyName: chk.familyName,
              peopleCount: chk.peopleCount,
              sector: chk.sector,
              status: chk.status,
              note: chk.note,
              lat: chk.lat,
              lon: chk.lon,
              gpsAttached: chk.gpsAttached,
            }),
          });
          if (res.ok) {
            const created = (await res.json()) as SafeCheckinRecord;
            setCheckins((prev) => (prev.some((c) => c.id === created.id) ? prev : [created, ...prev]));
            await removeOfflineCheckin(chk.clientId);
            syncedCount++;
          } else if (res.status >= 400 && res.status < 500) {
            await removeOfflineCheckin(chk.clientId);
          }
        } catch {
          break;
        }
      }

      await reloadOfflineQueues();
      if (syncedCount > 0) {
        setOfflineSyncBanner(`Se sincronizaron ${syncedCount} registro(s) guardados sin señal.`);
        window.setTimeout(() => setOfflineSyncBanner(null), 5000);
      }
    } finally {
      flushingQueueRef.current = false;
      setIsSyncingOfflineQueue(false);
    }
  }, [reloadOfflineQueues]);

  useEffect(() => {
    void reloadOfflineQueues().then(({ qReps, qChks }) => {
      if ((qReps.length > 0 || qChks.length > 0) && navigator.onLine) {
        void flushOfflineQueues();
      }
    });
    const onQueueChange = () => {
      void reloadOfflineQueues();
    };
    const onOnline = () => {
      void flushOfflineQueues();
    };
    window.addEventListener(OFFLINE_QUEUE_UPDATED_EVENT, onQueueChange);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener(OFFLINE_QUEUE_UPDATED_EVENT, onQueueChange);
      window.removeEventListener('online', onOnline);
    };
  }, [reloadOfflineQueues, flushOfflineQueues]);

  const fetchGpsWeather = useCallback(
    async (lat: number, lon: number, forceRefresh = false): Promise<WeatherTelemetry | null> => {
      try {
        const res = await fetch(
          `/api/weather?location=gps&lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}${forceRefresh ? '&refresh=1' : ''}`
        );
        if (!res.ok) return null;
        const data = (await res.json()) as WeatherTelemetry;
        lastGpsWeatherFetchRef.current = { lat, lon, fetchedAtMs: Date.now() };
        setWeatherByLocation((prev) => ({
          ...prev,
          gps: data,
        }));
        return data;
      } catch {
        return null;
      }
    },
    []
  );

  const handleSelectWeatherStation = useCallback((loc: WeatherLocationId) => {
    if (loc === 'menque') {
      manualStationOverrideRef.current = true;
      setWeatherLocation('menque');
      setSelectedLocation([-36.5085, -72.9275]);
      return;
    }
    if (loc === 'tome') {
      manualStationOverrideRef.current = true;
      setWeatherLocation('tome');
      setSelectedLocation([-36.6176, -72.9569]);
      return;
    }
    manualStationOverrideRef.current = false;
    setWeatherLocation('gps');
    if (gpsPositionRef.current) {
      const snap = gpsPositionRef.current;
      setSelectedLocation([snap.lat, snap.lon]);
      void fetchGpsWeather(snap.lat, snap.lon, false);
    }
    gps.requestGpsFix((snap) => {
      setWeatherLocation('gps');
      setSelectedLocation([snap.lat, snap.lon]);
      void fetchGpsWeather(snap.lat, snap.lon, true);
    });
  }, [fetchGpsWeather, gps.requestGpsFix]);

  const handleRefreshWeatherAndGps = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const activeGps = gpsPositionRef.current;
      const bodyPayload = activeGps ? { lat: activeGps.lat, lon: activeGps.lon } : {};
      const res = await fetch('/api/weather/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      if (res.ok) {
        const payload = (await res.json()) as {
          menque?: WeatherTelemetry;
          tome?: WeatherTelemetry;
          gps?: WeatherTelemetry | null;
          alerts?: ActiveAlert[];
        };
        setWeatherByLocation((prev) => ({
          menque: payload.menque ?? prev.menque,
          tome: payload.tome ?? prev.tome,
          gps: payload.gps ?? prev.gps,
        }));
        if (payload.gps && activeGps) {
          lastGpsWeatherFetchRef.current = {
            lat: activeGps.lat,
            lon: activeGps.lon,
            fetchedAtMs: Date.now(),
          };
        }
        if (Array.isArray(payload.alerts)) {
          setAlerts(payload.alerts);
        }
        setLivePulseTick((n) => n + 1);
      }
      if (weatherLocationRef.current === 'gps' || activeGps) {
        gps.requestGpsFix((snap) => {
          if (weatherLocationRef.current === 'gps' && !manualStationOverrideRef.current) {
            setSelectedLocation([snap.lat, snap.lon]);
          }
          void fetchGpsWeather(snap.lat, snap.lon, true);
        });
      }
    } catch {
      // Offline fallback keeps cached weather
    } finally {
      setIsRefreshing(false);
    }
  }, [fetchGpsWeather, gps.requestGpsFix]);

  // React to live GPS coordinates automatically: center first lock & refresh local GPS weather
  useEffect(() => {
    if (!gps.position) return;
    const { lat, lon } = gps.position;

    if (!gpsAutoActivatedRef.current) {
      gpsAutoActivatedRef.current = true;
      if (!manualStationOverrideRef.current) {
        setSelectedLocation([lat, lon]);
        setWeatherLocation('gps');
      }
    } else if (weatherLocationRef.current === 'gps' && !manualStationOverrideRef.current) {
      setSelectedLocation([lat, lon]);
    }

    const last = lastGpsWeatherFetchRef.current;
    const movedKm = last ? distanceKmBetweenCoords(last.lat, last.lon, lat, lon) : Infinity;
    const ageMs = last ? Date.now() - last.fetchedAtMs : Infinity;
    if (!last || movedKm >= 0.35 || ageMs >= 55_000) {
      void fetchGpsWeather(lat, lon, false);
    }
  }, [gps.position, fetchGpsWeather]);

  const fetchAllData = useCallback(
    async (_loc: WeatherLocationId = weatherLocation, currentRole: UserRole = role) => {
      setIsRefreshing(true);
      try {
        const activeGps = gpsPositionRef.current;
        const [wMenqueRes, wTomeRes, wGpsRes, eqRes, alRes, roadRes, repRes, chkRes, vulnRes, shltRes, brgRes] =
          await Promise.all([
            fetch('/api/weather?location=menque'),
            fetch('/api/weather?location=tome'),
            activeGps
              ? fetch(
                  `/api/weather?location=gps&lat=${activeGps.lat.toFixed(5)}&lon=${activeGps.lon.toFixed(5)}`
                )
              : Promise.resolve(null),
            fetch('/api/earthquakes'),
            fetch('/api/alerts'),
            fetch('/api/road-status'),
            fetch('/api/reports'),
            fetch('/api/checkins'),
            fetch('/api/vulnerable', { headers: { 'x-gird-role': currentRole } }),
            fetch('/api/shelters'),
            fetch('/api/brigade-resources'),
          ]);

        let nextMenque: WeatherTelemetry | null = null;
        let nextTome: WeatherTelemetry | null = null;
        let nextGps: WeatherTelemetry | null = null;
        let nextEvents: EarthquakeEvent[] | null = null;
        let nextAlerts: ActiveAlert[] | null = null;
        let nextHistory: ActiveAlert[] | null = null;
        let nextVolcanoes: VolcanoStatus[] | null = null;
        let nextThermal: ThermalAnomaly[] | null = null;
        let nextReports: CommunityReport[] | null = null;

        if (wMenqueRes.ok || wTomeRes.ok || (wGpsRes && wGpsRes.ok)) {
          const [mData, tData, gData] = await Promise.all([
            wMenqueRes.ok ? (wMenqueRes.json() as Promise<WeatherTelemetry>) : Promise.resolve(null),
            wTomeRes.ok ? (wTomeRes.json() as Promise<WeatherTelemetry>) : Promise.resolve(null),
            wGpsRes && wGpsRes.ok ? (wGpsRes.json() as Promise<WeatherTelemetry>) : Promise.resolve(null),
          ]);
          nextMenque = mData;
          nextTome = tData;
          nextGps = gData;
          if (nextGps && activeGps) {
            lastGpsWeatherFetchRef.current = {
              lat: activeGps.lat,
              lon: activeGps.lon,
              fetchedAtMs: Date.now(),
            };
          }
          setWeatherByLocation((prev) => ({
            menque: mData ?? prev.menque,
            tome: tData ?? prev.tome,
            gps: gData ?? prev.gps,
          }));
        }
        if (eqRes.ok) {
          const eqJson = await eqRes.json();
          nextEvents = eqJson.events || [];
          setEarthquakes(nextEvents || []);
          if (eqJson.lastUpdated) setEarthquakeLastUpdated(eqJson.lastUpdated);
        }
        if (alRes.ok) {
          const alJson = await alRes.json();
          nextAlerts = alJson.alerts || [];
          setAlerts(nextAlerts || []);
          if (Array.isArray(alJson.alertHistory48h)) {
            const historyList = alJson.alertHistory48h as ActiveAlert[];
            nextHistory = historyList;
            setAlertHistory48h(historyList);
          }
          nextVolcanoes = alJson.volcanoes || [];
          nextThermal = alJson.thermalAnomalies || [];
          setVolcanoes(nextVolcanoes || []);
          setThermalAnomalies(nextThermal || []);
          if (Array.isArray(alJson.roadStatuses)) {
            setRoadStatuses(alJson.roadStatuses as RoadCorridorState[]);
          }
          if (Array.isArray(alJson.catBiobioBulletins)) {
            setCatBiobioBulletins(alJson.catBiobioBulletins as CatBiobioBulletin[]);
          }
          if (alJson.lastAgencySyncAt && alJson.nextAgencySyncAt) {
            setSyncInfo((prev) => ({
              lastAgencySyncAt: alJson.lastAgencySyncAt,
              nextAgencySyncAt: alJson.nextAgencySyncAt,
              syncIntervalMinutes: alJson.syncIntervalMinutes === 30 ? 30 : 15,
              monitoredAgencies: alJson.monitoredAgencies || ['SENAPRED', 'CAT_BIOBIO', 'SHOA', 'CONAF', 'SERNAGEOMIN', 'DMC', 'CSN'],
              upstreamStatus: (alJson.upstreamStatus as AgencyFeedStatus | undefined) ?? prev.upstreamStatus,
            }));
          }
        }
        if (roadRes.ok) {
          const roadJson = await roadRes.json();
          if (Array.isArray(roadJson.corridors)) {
            setRoadStatuses(roadJson.corridors as RoadCorridorState[]);
          }
          if (Array.isArray(roadJson.bulletins)) {
            setCatBiobioBulletins(roadJson.bulletins as CatBiobioBulletin[]);
          }
          if (roadJson.upstreamStatus) {
            setSyncInfo((prev) => ({
              ...prev,
              upstreamStatus: roadJson.upstreamStatus as AgencyFeedStatus,
            }));
          }
        }
        if (repRes.ok) {
          const repJson = await repRes.json();
          nextReports = repJson.reports || [];
          setReports(nextReports || []);
        }
        if (chkRes.ok) {
          const chkJson = await chkRes.json();
          if (Array.isArray(chkJson.checkins)) {
            setCheckins(chkJson.checkins as SafeCheckinRecord[]);
          }
        }
        if (vulnRes.ok) {
          const vulnJson = await vulnRes.json();
          setVulnerableRecords(vulnJson.records || []);
        }
        if (shltRes.ok) {
          const shltJson = await shltRes.json();
          if (Array.isArray(shltJson.shelters)) {
            setShelters(shltJson.shelters as ShelterRecord[]);
          }
        }
        if (brgRes.ok) {
          const brgJson = await brgRes.json();
          if (Array.isArray(brgJson.resources)) {
            setBrigadeResources(brgJson.resources as BrigadeResourceRecord[]);
          }
        }

        if (nextMenque || nextTome || nextAlerts || nextEvents || nextReports) {
          void saveTelemetrySnapshotToDb({
            savedAt: new Date().toISOString(),
            menqueWeather: nextMenque,
            tomeWeather: nextTome,
            alerts: nextAlerts ?? [],
            alertHistory48h: nextHistory ?? [],
            earthquakes: nextEvents ?? [],
            volcanoes: nextVolcanoes ?? [],
            thermalAnomalies: nextThermal ?? [],
            reports: nextReports ?? [],
          });
        }
      } catch {
        // Offline fallback handled by Service Worker / IndexedDB cached state
      } finally {
        setIsRefreshing(false);
      }
    },
    [weatherLocation, role]
  );

  useEffect(() => {
    fetchAllData(weatherLocation, role);
  }, [weatherLocation, role, fetchAllData]);

  // Synchronized fallback polling every 15 or 30 minutes for both earthquakes & official alerts
  const syncIntervalMs = (syncInfo.syncIntervalMinutes === 30 ? 30 : 15) * 60 * 1000;
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      void fetchAllData(weatherLocation, role);
    }, syncIntervalMs);
    return () => window.clearInterval(intervalId);
  }, [weatherLocation, role, fetchAllData, syncIntervalMs]);

  // Real-Time Server-Sent Events (SSE) Stream
  useEffect(() => {
    const es = new EventSource('/api/stream');

    es.addEventListener('connected', () => setSseConnected(true));

    es.addEventListener('weather:update', (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent).data) as {
          menque?: WeatherTelemetry;
          tome?: WeatherTelemetry;
        };
        setWeatherByLocation((prev) => ({
          menque: payload.menque ?? prev.menque,
          tome: payload.tome ?? prev.tome,
          gps: prev.gps,
        }));
        const currentGps = gpsPositionRef.current;
        if (currentGps && (weatherLocationRef.current === 'gps' || lastGpsWeatherFetchRef.current)) {
          void fetchGpsWeather(currentGps.lat, currentGps.lon, false);
        }
        setLivePulseTick((n) => n + 1);
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener('earthquakes:update', (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent).data);
        if (Array.isArray(payload.events)) setEarthquakes(payload.events);
        if (payload.lastUpdated) setEarthquakeLastUpdated(payload.lastUpdated);
        setLivePulseTick((n) => n + 1);
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener('earthquake:major_alert', (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent).data) as {
          earthquake?: EarthquakeEvent;
          alerts?: ActiveAlert[];
        };
        if (Array.isArray(payload.alerts)) {
          setAlerts(payload.alerts);
        }
        if (payload.earthquake && payload.earthquake.magnitude > 3.0) {
          setEarthquakes((prev) =>
            prev.some((e) => e.id === payload.earthquake!.id)
              ? prev
              : [payload.earthquake!, ...prev]
          );
          triggerImmediateMajorQuakeAlert(payload.earthquake, false);
        }
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener('alerts:update', (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent).data);
        if (Array.isArray(payload)) {
          setAlerts(payload);
          setLivePulseTick((n) => n + 1);
        }
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener('road_status:update', (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent).data);
        if (Array.isArray(payload.corridors)) {
          setRoadStatuses(payload.corridors as RoadCorridorState[]);
        }
        if (Array.isArray(payload.bulletins)) {
          setCatBiobioBulletins(payload.bulletins as CatBiobioBulletin[]);
        }
        if (payload.upstreamStatus) {
          setSyncInfo((prev) => ({
            ...prev,
            upstreamStatus: payload.upstreamStatus as AgencyFeedStatus,
          }));
        }
        setLivePulseTick((n) => n + 1);
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener('alert:realtime_change', (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent).data) as {
          addedAlerts?: ActiveAlert[];
          roadUpdatesCount?: number;
        };
        const titles = Array.isArray(payload.addedAlerts)
          ? payload.addedAlerts.slice(0, 2).map((a) => `${a.source}: ${a.title}`).join(' · ')
          : '';
        const roadTxt =
          typeof payload.roadUpdatesCount === 'number' && payload.roadUpdatesCount > 0
            ? `${payload.roadUpdatesCount} actualización(es) viales`
            : '';
        const summary = [titles, roadTxt].filter(Boolean).join(' · ') || 'Nuevos boletines SENAPRED / CAT Biobío';
        setRealtimeAlertNotice(`En vivo: ${summary}`);
        setLivePulseTick((n) => n + 1);
        window.setTimeout(() => setRealtimeAlertNotice(null), 9000);
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener('state_alerts:sync', (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent).data);
        if (Array.isArray(payload.alerts)) {
          setAlerts(payload.alerts);
        }
        if (Array.isArray(payload.alertHistory48h)) {
          setAlertHistory48h(payload.alertHistory48h);
        }
        if (Array.isArray(payload.volcanoes)) setVolcanoes(payload.volcanoes);
        if (Array.isArray(payload.thermalAnomalies)) setThermalAnomalies(payload.thermalAnomalies);
        if (Array.isArray(payload.roadStatuses)) {
          setRoadStatuses(payload.roadStatuses as RoadCorridorState[]);
        }
        if (Array.isArray(payload.catBiobioBulletins)) {
          setCatBiobioBulletins(payload.catBiobioBulletins as CatBiobioBulletin[]);
        }
        if (payload.lastAgencySyncAt && payload.nextAgencySyncAt) {
          setSyncInfo((prev) => ({
            lastAgencySyncAt: payload.lastAgencySyncAt,
            nextAgencySyncAt: payload.nextAgencySyncAt,
            syncIntervalMinutes: payload.syncIntervalMinutes === 30 ? 30 : 15,
            monitoredAgencies: payload.monitoredAgencies || ['SENAPRED', 'CAT_BIOBIO', 'SHOA', 'CONAF', 'SERNAGEOMIN', 'DMC', 'CSN'],
            upstreamStatus: (payload.upstreamStatus as AgencyFeedStatus | undefined) ?? prev.upstreamStatus,
          }));
        } else if (payload.upstreamStatus) {
          setSyncInfo((prev) => ({
            ...prev,
            upstreamStatus: payload.upstreamStatus as AgencyFeedStatus,
          }));
        }
        setLivePulseTick((n) => n + 1);
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener('report:created', (ev) => {
      try {
        const rep = JSON.parse((ev as MessageEvent).data) as CommunityReport;
        setReports((prev) => (prev.some((r) => r.id === rep.id) ? prev : [rep, ...prev]));
        setLivePulseTick((n) => n + 1);
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener('report:updated', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as CommunityReport;
        setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        setLivePulseTick((n) => n + 1);
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener('checkin:created', (ev) => {
      try {
        const created = JSON.parse((ev as MessageEvent).data) as SafeCheckinRecord;
        setCheckins((prev) => (prev.some((c) => c.id === created.id) ? prev : [created, ...prev]));
        setLivePulseTick((n) => n + 1);
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener('checkin:updated', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as SafeCheckinRecord;
        setCheckins((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
        setLivePulseTick((n) => n + 1);
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener('shelter:updated', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as ShelterRecord;
        setShelters((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        setLivePulseTick((n) => n + 1);
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener('brigade:created', (ev) => {
      try {
        const created = JSON.parse((ev as MessageEvent).data) as BrigadeResourceRecord;
        setBrigadeResources((prev) => (prev.some((b) => b.id === created.id) ? prev : [created, ...prev]));
        setLivePulseTick((n) => n + 1);
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener('brigade:updated', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as BrigadeResourceRecord;
        setBrigadeResources((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
        setLivePulseTick((n) => n + 1);
      } catch {
        // Ignore parse error
      }
    });

    es.onerror = () => {
      setSseConnected(false);
    };

    return () => {
      es.close();
      setSseConnected(false);
    };
  }, [triggerImmediateMajorQuakeAlert, fetchGpsWeather]);

  useEffect(() => {
    const updateCountdown = () => {
      const targetMs = new Date(syncInfo.nextAgencySyncAt).getTime();
      if (!Number.isFinite(targetMs)) {
        setSyncCountdownSec(0);
        return;
      }
      setSyncCountdownSec(Math.max(0, Math.round((targetMs - Date.now()) / 1000)));
    };
    updateCountdown();
    const timer = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(timer);
  }, [syncInfo.nextAgencySyncAt]);

  // Detect any newly arrived earthquake meeting configured magnitude & radius (within 6h) after initial load
  useEffect(() => {
    if (earthquakes.length === 0) return;
    if (baselineQuakeIdsRef.current === null) {
      baselineQuakeIdsRef.current = new Set(earthquakes.map((q) => q.id));
      return;
    }

    const nowMs = Date.now();
    const newlyDetectedMajor = earthquakes.find((q) => {
      if (q.magnitude <= seismicAlertMinMagRef.current || q.source === 'Histórico 27F') return false;
      if (seismicAlertMaxKmRef.current > 0 && q.distanceToMenqueKm > seismicAlertMaxKmRef.current) {
        return false;
      }
      const eqMs = new Date(q.time).getTime();
      if (!Number.isFinite(eqMs) || nowMs - eqMs > 6 * 60 * 60 * 1000) return false;
      return !baselineQuakeIdsRef.current!.has(q.id);
    });

    for (const q of earthquakes) {
      baselineQuakeIdsRef.current.add(q.id);
    }

    if (newlyDetectedMajor) {
      triggerImmediateMajorQuakeAlert(newlyDetectedMajor, false);
    }
  }, [earthquakes, triggerImmediateMajorQuakeAlert]);

  const handleManualStateSync = useCallback(async () => {
    setIsManualSyncing(true);
    try {
      const res = await fetch('/api/alerts/sync', { method: 'POST' });
      if (res.ok) {
        const payload = await res.json();
        if (Array.isArray(payload.alerts)) setAlerts(payload.alerts);
        if (Array.isArray(payload.alertHistory48h)) setAlertHistory48h(payload.alertHistory48h);
        if (Array.isArray(payload.volcanoes)) setVolcanoes(payload.volcanoes);
        if (Array.isArray(payload.thermalAnomalies)) setThermalAnomalies(payload.thermalAnomalies);
        if (Array.isArray(payload.roadStatuses)) {
          setRoadStatuses(payload.roadStatuses as RoadCorridorState[]);
        }
        if (Array.isArray(payload.catBiobioBulletins)) {
          setCatBiobioBulletins(payload.catBiobioBulletins as CatBiobioBulletin[]);
        }
        if (payload.lastAgencySyncAt && payload.nextAgencySyncAt) {
          setSyncInfo((prev) => ({
            lastAgencySyncAt: payload.lastAgencySyncAt,
            nextAgencySyncAt: payload.nextAgencySyncAt,
            syncIntervalMinutes: payload.syncIntervalMinutes === 30 ? 30 : 15,
            monitoredAgencies: payload.monitoredAgencies || ['SENAPRED', 'CAT_BIOBIO', 'SHOA', 'CONAF', 'SERNAGEOMIN', 'DMC', 'CSN'],
            upstreamStatus: (payload.upstreamStatus as AgencyFeedStatus | undefined) ?? prev.upstreamStatus,
          }));
        }
      }
    } catch {
      // Soft fallback if offline
    } finally {
      setIsManualSyncing(false);
    }
  }, []);

  const handleChangeSyncInterval = useCallback(async (minutes: 15 | 30) => {
    setPrefs((p) => ({ ...p, syncIntervalMinutes: minutes, configured: true }));
    setSyncInfo((prev) => ({
      ...prev,
      syncIntervalMinutes: minutes,
      nextAgencySyncAt: new Date(
        Math.max(Date.now() + 5000, new Date(prev.lastAgencySyncAt).getTime() + minutes * 60 * 1000)
      ).toISOString(),
    }));
    try {
      const res = await fetch('/api/sync-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intervalMinutes: minutes }),
      });
      if (res.ok) {
        const payload = await res.json();
        if (payload.lastAgencySyncAt && payload.nextAgencySyncAt) {
          setSyncInfo({
            lastAgencySyncAt: payload.lastAgencySyncAt,
            nextAgencySyncAt: payload.nextAgencySyncAt,
            syncIntervalMinutes: payload.syncIntervalMinutes === 30 ? 30 : 15,
            monitoredAgencies: payload.monitoredAgencies || ['SENAPRED', 'SHOA', 'CONAF', 'SERNAGEOMIN', 'DMC', 'CSN'],
          });
        }
      }
    } catch {
      // Keep local interval update if offline
    }
  }, []);

  const handleChangeSeismicConfig = useCallback(
    async (mag: SeismicThresholdMag, maxKm: SeismicMaxDistanceKm) => {
      setPrefs((p) => ({
        ...p,
        seismicAlertMinMag: mag,
        seismicAlertMaxKm: maxKm,
        configured: true,
      }));
      try {
        const res = await fetch('/api/sync-config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ seismicThresholdMag: mag, seismicMaxDistanceKm: maxKm }),
        });
        if (res.ok) {
          const payload = await res.json();
          if (Array.isArray(payload.alerts)) setAlerts(payload.alerts);
          if (Array.isArray(payload.alertHistory48h)) setAlertHistory48h(payload.alertHistory48h);
        }
      } catch {
        // Keep local threshold & radius if offline
      }
    },
    []
  );

  const handleRefreshEarthquakes = useCallback(async () => {
    setIsRefreshingQuakes(true);
    try {
      let res = await fetch('/api/earthquakes/refresh', { method: 'POST' });
      if (!res.ok) {
        res = await fetch('/api/earthquakes');
      }
      if (res.ok) {
        const eqJson = await res.json();
        if (Array.isArray(eqJson.events)) setEarthquakes(eqJson.events);
        if (eqJson.lastUpdated) setEarthquakeLastUpdated(eqJson.lastUpdated);
      }
    } catch {
      // Soft offline fallback
    } finally {
      setIsRefreshingQuakes(false);
    }
  }, []);

  const acknowledgedSignatures = useMemo(() => new Set(acknowledgedList), [acknowledgedList]);

  const unreadStateAlerts = useMemo(
    () => alerts.filter((a) => !acknowledgedSignatures.has(getAlertSignature(a))),
    [alerts, acknowledgedSignatures]
  );

  const unreadCount = unreadStateAlerts.length;

  const highestUnreadLevel = useMemo<AlertLevel | null>(() => {
    if (unreadStateAlerts.length === 0) return null;
    return unreadStateAlerts.reduce(
      (max, cur) => (LEVEL_RANK[cur.level] > LEVEL_RANK[max] ? cur.level : max),
      unreadStateAlerts[0].level
    );
  }, [unreadStateAlerts]);

  const handleAcknowledgeAlert = useCallback((signature: string) => {
    setAcknowledgedList((prev) => (prev.includes(signature) ? prev : [...prev, signature]));
  }, []);

  const handleAcknowledgeAll = useCallback(() => {
    setAcknowledgedList((prev) => {
      const merged = new Set(prev);
      for (const a of alerts) merged.add(getAlertSignature(a));
      return Array.from(merged);
    });
  }, [alerts]);

  const highestAlert = useMemo(() => {
    if (alerts.length === 0) return { level: 'verde' as AlertLevel, title: 'Monitoreo preventivo activo' };
    return alerts.reduce((max, cur) => (LEVEL_RANK[cur.level] > LEVEL_RANK[max.level] ? cur : max), alerts[0]);
  }, [alerts]);

  const redAlerts = useMemo(() => alerts.filter((a) => a.level === 'rojo'), [alerts]);
  const redAlertSignature = useMemo(
    () => redAlerts.map((a) => getAlertSignature(a)).join('|'),
    [redAlerts]
  );

  useEffect(() => {
    if (highestAlert.level !== 'rojo' || redAlerts.length === 0) {
      lastAutoPlayedRedSigRef.current = null;
      return;
    }
    if (
      prefs.silentOverrideRed &&
      silencedRedSignature !== redAlertSignature &&
      lastAutoPlayedRedSigRef.current !== redAlertSignature
    ) {
      lastAutoPlayedRedSigRef.current = redAlertSignature;
      try {
        playSiren(redAlerts[0].hazard);
      } catch {
        // Ignore browser autoplay block prior to user gesture
      }
    }
  }, [highestAlert.level, redAlerts, redAlertSignature, prefs.silentOverrideRed, silencedRedSignature, playSiren]);

  const handleSilenceRedAlarm = useCallback(() => {
    stop();
    if (redAlertSignature) {
      setSilencedRedSignature(redAlertSignature);
    }
  }, [stop, redAlertSignature]);

  const handleGoToRedAlertDetail = useCallback(() => {
    setActiveView('clima');
    window.setTimeout(() => {
      const target = document.getElementById('alertas-oficiales-detalle');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 90);
  }, []);

  const filteredAlerts = useMemo(() => {
    if (prefs.alertFilter === 'solo_rojo') return alerts.filter((a) => a.level === 'rojo');
    if (prefs.alertFilter === 'naranja_rojo') return alerts.filter((a) => a.level === 'rojo' || a.level === 'naranja');
    return alerts;
  }, [alerts, prefs.alertFilter]);

  const totalWaterLiters = useMemo(
    () => SUPPLY_ZONES.reduce((sum, z) => sum + z.waterLiters, 0),
    []
  );

  interface SidebarNavItem {
    id: AppView;
    label: string;
    shortLabel: string;
    count?: number;
    icon: React.ReactNode;
  }

  const navItems: SidebarNavItem[] = [
    {
      id: 'resumen',
      label: 'Resumen Operativo',
      shortLabel: 'Resumen',
      count: alerts.filter((a) => a.level === 'rojo' || a.level === 'naranja').length || undefined,
      icon: <LayoutDashboard className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'sismologia',
      label: 'Sismología y Volcanes',
      shortLabel: 'Sismos',
      count: earthquakes.filter((q) => q.magnitude > 4.0).length || undefined,
      icon: <Activity className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'incendios',
      label: 'Incendios Forestales',
      shortLabel: 'Incendios',
      count: thermalAnomalies.filter((t) => t.status === 'activo').length || undefined,
      icon: <Flame className="h-4 w-4 shrink-0" />,
    },
    { id: 'mapa', label: 'Mapa y Riesgo', shortLabel: 'Mapa', icon: <MapIcon className="h-4 w-4 shrink-0" /> },
    {
      id: 'clima',
      label: 'Clima y Alertas',
      shortLabel: 'Clima',
      count: filteredAlerts.length || undefined,
      icon: <CloudSun className="h-4 w-4 shrink-0" />,
    },
  ];

  const allSidebarItems: SidebarNavItem[] = [
    ...navItems,
    { id: 'guias', label: 'Guías y Kit 72h', shortLabel: 'Guías', icon: <BookOpen className="h-4 w-4 shrink-0" /> },
    {
      id: 'comunidad',
      label: 'Comunidad y Red',
      shortLabel: 'Comunidad',
      count: reports.filter((r) => r.status !== 'resuelto').length || undefined,
      icon: <Users className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'bomberos',
      label: 'Comandancia Tomé',
      shortLabel: 'Bomberos',
      icon: <ShieldAlert className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'arquitectura',
      label: 'Arquitectura y API',
      shortLabel: 'Sistema',
      icon: <FileCode2 className="h-4 w-4 shrink-0" />,
    },
  ];

  const activeViewTitle =
    allSidebarItems.find((item) => item.id === activeView)?.label || 'Resumen Operativo';

  const nearestQuake = earthquakes[0] || null;
  const isDesktopLayout =
    viewMode === 'web' ? isTabletOrLarger : viewMode === 'app' ? false : isWideViewport;
  const isSimulatedPhoneShell = viewMode === 'app';
  const bottomNavItems = navItems.slice(0, 4);
  const secondaryAppItems = allSidebarItems.slice(4);
  const isSecondaryViewActive = secondaryAppItems.some((item) => item.id === activeView);

  const renderViewModeSwitcher = (compact = false) => (
    <div
      className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800 shrink-0"
      role="group"
      aria-label="Selector de interfaz Web o App"
    >
      <button
        type="button"
        onClick={() => setViewMode('web')}
        aria-pressed={viewMode === 'web' || (viewMode === 'auto' && isDesktopLayout)}
        title="Ver como panel web completo con barra lateral"
        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold transition-colors whitespace-nowrap min-h-[30px] ${
          viewMode === 'web' || (viewMode === 'auto' && isDesktopLayout)
            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
        }`}
      >
        <Monitor className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {!compact && <span>Web</span>}
      </button>
      <button
        type="button"
        onClick={() => setViewMode('app')}
        aria-pressed={viewMode === 'app' || (viewMode === 'auto' && !isDesktopLayout)}
        title="Ver en formato App móvil compacto con barra inferior"
        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold transition-colors whitespace-nowrap min-h-[30px] ${
          viewMode === 'app' || (viewMode === 'auto' && !isDesktopLayout)
            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
        }`}
      >
        <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {!compact && <span>App</span>}
      </button>
    </div>
  );

  return (
    <div
      className={`min-h-screen bg-slate-100/80 text-slate-900 dark:bg-slate-950 dark:text-slate-100 ${
        isDesktopLayout ? 'pb-8' : 'pb-20'
      }`}
    >
      {/* Desktop Persistent Web Dashboard Sidebar (w-64, active in Modo Web) */}
      {isDesktopLayout && (
        <aside
          className="flex w-64 flex-col fixed inset-y-0 left-0 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 z-30"
          aria-label="Barra lateral de navegación"
        >
          {/* Brand Zone */}
          <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
            <button
              type="button"
              onClick={() => setActiveView('resumen')}
              className="flex items-center gap-3 text-left focus-visible:outline-none min-w-0"
            >
              <img
                src={girdAppIcon}
                alt="Icono GIRD Tomé–Menque"
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-lg object-cover border border-slate-700/60 shadow-xs shrink-0 bg-[#111C2E]"
              />
              <div className="min-w-0">
                <div className="font-display text-sm font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
                  GIRD Tomé–Menque
                </div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  Centro Territorial Biobío
                </div>
              </div>
            </button>
          </div>

          {/* Sidebar Navigation & Station Switcher */}
          <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-5">
            <div>
              <div className="px-2.5 mb-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Vistas del Tablero
              </div>
              <nav className="space-y-1" aria-label="Navegación principal escritorio">
                {allSidebarItems.map((item) => {
                  const isActive = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveView(item.id)}
                      className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all whitespace-nowrap min-h-[38px] ${
                        isActive
                          ? 'bg-slate-900 text-white shadow-xs dark:bg-sky-600 dark:text-white'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {item.icon}
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.count === 'number' && item.count > 0 && (
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            isActive ? 'text-sky-200 dark:text-white' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {item.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Active Weather/Risk Station Switcher */}
            <div className="border-t border-slate-200 pt-4 dark:border-slate-800 space-y-2">
              <div className="px-2.5 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span>Estación y Clima Vivo</span>
                <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">SSE 60s</span>
              </div>
              <div className="grid grid-cols-3 gap-1 px-1">
                <button
                  type="button"
                  onClick={() => handleSelectWeatherStation('menque')}
                  className={`rounded-lg px-2 py-2 text-[11px] font-semibold min-h-[36px] ${
                    weatherLocation === 'menque'
                      ? 'bg-sky-600 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  Menque
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectWeatherStation('tome')}
                  className={`rounded-lg px-2 py-2 text-[11px] font-semibold min-h-[36px] ${
                    weatherLocation === 'tome'
                      ? 'bg-sky-600 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  Tomé
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectWeatherStation('gps')}
                  title={gps.statusMessage}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold min-h-[36px] ${
                    weatherLocation === 'gps'
                      ? 'bg-emerald-600 text-white'
                      : 'border border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'
                  }`}
                >
                  <Crosshair className="h-3 w-3 shrink-0" aria-hidden="true" />
                  GPS
                </button>
              </div>
              <div className="px-2 flex items-center justify-between gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                <span className="truncate">
                  {gps.position
                    ? `GPS ±${gps.position.accuracyM}m (${gps.position.updatedAt})`
                    : gps.trackingState === 'denied'
                      ? 'GPS sin permiso'
                      : 'GPS detectando...'}
                </span>
                <button
                  type="button"
                  onClick={() => void handleRefreshWeatherAndGps()}
                  title="Actualizar clima y GPS ahora"
                  className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline dark:text-sky-400 shrink-0"
                >
                  <RefreshCw className={`h-2.5 w-2.5 ${isRefreshing || gps.isLocating ? 'animate-spin' : ''}`} aria-hidden="true" />
                  Sync
                </button>
              </div>
            </div>

            {/* Direct Chilean Emergency Numbers inside Sidebar */}
            <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="px-2.5 mb-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Emergencias Directas
              </div>
              <div className="grid grid-cols-2 gap-1.5 px-1">
                <a
                  href="tel:130"
                  className="flex items-center justify-between rounded-lg border border-orange-200 bg-orange-50/70 px-2.5 py-2 text-xs font-semibold text-slate-900 hover:bg-orange-100 dark:border-orange-900/60 dark:bg-orange-950/30 dark:text-white min-h-[36px]"
                >
                  <span>CONAF</span>
                  <span className="font-mono font-extrabold text-orange-700 dark:text-orange-400 tabular-nums">130</span>
                </a>
                <a
                  href="tel:132"
                  className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50/70 px-2.5 py-2 text-xs font-semibold text-slate-900 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-white min-h-[36px]"
                >
                  <span>Bomberos</span>
                  <span className="font-mono font-extrabold text-red-700 dark:text-red-400 tabular-nums">132</span>
                </a>
                <a
                  href="tel:131"
                  className="flex items-center justify-between rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-2 text-xs font-semibold text-slate-900 hover:bg-sky-100 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-white min-h-[36px]"
                >
                  <span>SAMU</span>
                  <span className="font-mono font-extrabold text-sky-700 dark:text-sky-400 tabular-nums">131</span>
                </a>
                <a
                  href="tel:133"
                  className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-2 text-xs font-semibold text-slate-900 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-white min-h-[36px]"
                >
                  <span>Carab.</span>
                  <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">133</span>
                </a>
              </div>
            </div>
          </div>

          {/* Sidebar Footer: Live Connection Status + Primary Emergency Action */}
          <div className="border-t border-slate-200 p-4 space-y-2.5 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-2 min-w-0">
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${sseConnected ? 'bg-emerald-500' : 'bg-amber-500'}`}
                  aria-hidden="true"
                />
                <span className="truncate">
                  {sseConnected ? `SSE · Sync ${syncInfo.syncIntervalMinutes}m` : 'Reconectando'}
                </span>
              </span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                {String(Math.floor(syncCountdownSec / 60)).padStart(2, '0')}:{String(syncCountdownSec % 60).padStart(2, '0')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-red-700 hover:shadow-sm min-h-[42px]"
            >
              <PhoneCall className="h-4 w-4 shrink-0" aria-hidden="true" />
              AYUDA Y SIRENAS 131–133
            </button>
          </div>
        </aside>
      )}

      {/* Main Workspace Column (Web Full-Width or Centered App Shell) */}
      <div
        className={
          isDesktopLayout
            ? 'pl-64 flex flex-col min-h-screen min-w-0 bg-slate-50 dark:bg-slate-950'
            : isSimulatedPhoneShell
              ? 'mx-auto w-full max-w-[460px] min-h-screen border-x border-slate-200 dark:border-slate-800 shadow-2xl bg-slate-50 dark:bg-slate-950 flex flex-col min-w-0'
              : 'flex flex-col min-h-screen min-w-0 bg-slate-50 dark:bg-slate-950'
        }
      >
        {/* App Header (shown when viewMode === 'app' or narrow mobile viewport) */}
        {!isDesktopLayout && (
          <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/95 print:hidden">
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => setActiveView('resumen')}
                className="flex items-center gap-2 text-left min-w-0"
              >
                <img
                  src={girdAppIcon}
                  alt="Icono GIRD Tomé–Menque"
                  referrerPolicy="no-referrer"
                  className="h-8 w-8 rounded-lg object-cover border border-slate-700/50 shrink-0 bg-[#111C2E]"
                />
                <div className="min-w-0">
                  <div className="font-display text-sm font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
                    GIRD Tomé–Menque
                  </div>
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                    <span
                      className={`h-1.5 w-1.5 rounded-full shrink-0 ${sseConnected ? 'bg-emerald-500' : 'bg-amber-500'}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{activeViewTitle}</span>
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                {isTabletOrLarger && renderViewModeSwitcher(true)}
                <button
                  type="button"
                  onClick={() => setStateInboxOpen(true)}
                  aria-label={`Avisos Oficiales (${unreadCount} sin confirmar)`}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-bold min-h-[36px] ${
                    highestUnreadLevel === 'rojo'
                      ? 'border-red-600 bg-red-600 text-white'
                      : unreadCount > 0
                        ? 'border-orange-400 bg-orange-50 text-orange-950 dark:border-orange-700 dark:bg-orange-950/60 dark:text-orange-100'
                        : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                  }`}
                >
                  <BellRing className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {unreadCount > 0 && (
                    <span className="font-mono text-[11px] font-extrabold tabular-nums">{unreadCount}</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setAppMoreMenuOpen((v) => !v)}
                  aria-label="Abrir herramientas y preferencias"
                  className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 min-h-[36px] min-w-[36px]"
                >
                  <Wrench className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setHelpOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-700 whitespace-nowrap shrink-0 min-h-[36px]"
                >
                  <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                  131–133
                </button>
              </div>
            </div>
          </header>
        )}

        {/* Streamlined Desktop Web Header (Breadcrumbs + Web/App Mode + Consolidated Tools + Alerts) */}
        {isDesktopLayout && (
          <header className="flex h-16 sticky top-0 z-20 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 backdrop-blur-md px-6 xl:px-8 dark:border-slate-800 dark:bg-slate-950/95 print:hidden">
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden xl:inline font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                GIRD Tomé–Menque
              </span>
              <span className="hidden xl:inline text-slate-300 dark:text-slate-700" aria-hidden="true">/</span>
              <span className="font-display font-bold text-slate-900 dark:text-white truncate">
                {activeViewTitle}
              </span>
              <span className="hidden 2xl:inline text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
              <span className="hidden 2xl:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap truncate max-w-[260px]">
                {weatherLocation === 'gps'
                  ? `${weather?.locationName || 'Mi GPS'}${gps.position ? ` (±${gps.position.accuracyM} m)` : ''}`
                  : weatherLocation === 'menque'
                    ? 'Menque Rural'
                    : 'Tomé Centro'}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {renderViewModeSwitcher(false)}

              <div className="relative" ref={toolsPopoverRef}>
                <button
                  type="button"
                  onClick={() => setToolsMenuOpen((v) => !v)}
                  aria-expanded={toolsMenuOpen}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 min-h-[38px] whitespace-nowrap"
                >
                  <Wrench className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Herramientas</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${toolsMenuOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>

                {toolsMenuOpen && (
                  <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-slate-900 space-y-3.5 z-40">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        Herramientas y Accesibilidad
                      </span>
                      <button
                        type="button"
                        onClick={() => setToolsMenuOpen(false)}
                        aria-label="Cerrar menú herramientas"
                        className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setLargeText((v) => !v)}
                        aria-pressed={largeText}
                        className={`flex flex-col items-center justify-center gap-1 rounded-lg border py-2 text-[11px] font-semibold ${
                          largeText
                            ? 'border-sky-600 bg-sky-50 text-sky-900 dark:bg-sky-950 dark:text-sky-200'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Type className="h-3.5 w-3.5" aria-hidden="true" />
                        Texto A+
                      </button>
                      <button
                        type="button"
                        onClick={() => setHighContrast((v) => !v)}
                        aria-pressed={highContrast}
                        className={`flex flex-col items-center justify-center gap-1 rounded-lg border py-2 text-[11px] font-semibold ${
                          highContrast
                            ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Contrast className="h-3.5 w-3.5" aria-hidden="true" />
                        Contraste
                      </button>
                      <button
                        type="button"
                        onClick={() => setDarkMode((v) => !v)}
                        aria-pressed={darkMode}
                        className="flex flex-col items-center justify-center gap-1 rounded-lg border border-slate-200 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                        {darkMode ? 'Modo Claro' : 'Oscuro'}
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setShowPrefsDrawer((v) => !v);
                          setToolsMenuOpen(false);
                        }}
                        className="w-full flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <span className="inline-flex items-center gap-2">
                          <SlidersHorizontal className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                          Preferencias y Umbral Sísmico
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">&gt;{seismicAlertMinMag}°</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTouristQrState({ open: true, spotId: null, tab: 'veraneante' });
                          setToolsMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <QrCode className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                        Modo Veraneante QR
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBriefingOpen(true);
                          setToolsMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <FileText className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                        Parte del Día (PDF)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShareOpen(true);
                          setToolsMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                      >
                        <Share2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        Compartir Aplicación / WhatsApp
                      </button>
                    </div>

                    <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <OfflinePackButton variant="sidebar" />
                      <div className="flex justify-stretch">
                        <PWAInstallButton />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setStateInboxOpen(true)}
                title={`Buzón oficial cada ${syncInfo.syncIntervalMinutes} min`}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold min-h-[38px] whitespace-nowrap shrink-0 transition-colors ${
                  highestUnreadLevel === 'rojo'
                    ? 'border-red-600 bg-red-600 text-white hover:bg-red-700 shadow-sm'
                    : unreadCount > 0
                      ? 'border-orange-400 bg-orange-50 text-orange-950 hover:bg-orange-100 dark:border-orange-700 dark:bg-orange-950/60 dark:text-orange-100'
                      : 'border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100'
                }`}
              >
                <BellRing className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Avisos</span>
                <span className="font-mono text-[11px] font-extrabold tabular-nums">
                  {unreadCount > 0 ? `(${unreadCount})` : `· ${syncInfo.syncIntervalMinutes}m`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setEmergencyOpen(true)}
                title="Modo Emergencia Nocturno"
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold min-h-[38px] whitespace-nowrap shrink-0 ${
                  nightEmergencyMode
                    ? 'border-red-500 bg-red-950 text-red-100'
                    : 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100'
                }`}
              >
                <BatteryLow className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden xl:inline">Emergencia</span>
              </button>
            </div>
          </header>
        )}

        {/* Inline Onboarding & Alert Filter Preferences Panel */}
        {showPrefsDrawer && (
          <div className="border-b border-slate-200 bg-slate-50 px-4 sm:px-8 py-4 dark:border-slate-800 dark:bg-slate-900/90">
            <div className="mx-auto max-w-[1600px] grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 text-xs">
              <div>
                <label className="block font-bold text-slate-900 dark:text-white mb-1.5">
                  Ubicación Favorita (Hogar / Base)
                </label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPrefs((p) => ({ ...p, homeSector: 'menque', configured: true }));
                      handleSelectWeatherStation('menque');
                    }}
                    className={`flex-1 rounded-lg px-2.5 py-2 font-semibold min-h-[38px] ${
                      prefs.homeSector === 'menque' && weatherLocation !== 'gps'
                        ? 'bg-slate-900 text-white dark:bg-sky-600'
                        : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    Menque Rural
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPrefs((p) => ({ ...p, homeSector: 'tome', configured: true }));
                      handleSelectWeatherStation('tome');
                    }}
                    className={`flex-1 rounded-lg px-2.5 py-2 font-semibold min-h-[38px] ${
                      prefs.homeSector === 'tome' && weatherLocation !== 'gps'
                        ? 'bg-slate-900 text-white dark:bg-sky-600'
                        : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    Tomé Centro
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectWeatherStation('gps')}
                    className={`inline-flex items-center justify-center gap-1 rounded-lg px-2.5 py-2 font-semibold min-h-[38px] ${
                      weatherLocation === 'gps'
                        ? 'bg-emerald-600 text-white'
                        : 'border border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                    }`}
                  >
                    <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                    Mi GPS
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-900 dark:text-white mb-1.5">
                  Filtro de Alertas Activas
                </label>
                <select
                  value={prefs.alertFilter}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, alertFilter: e.target.value as UserPrefs['alertFilter'], configured: true }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 min-h-[38px]"
                >
                  <option value="todas">Todas (Verde, Amarilla, Naranja, Roja)</option>
                  <option value="naranja_rojo">Solo Naranja y Roja (Tsunami / IUF)</option>
                  <option value="solo_rojo">Solo Alarma Roja Crítica</option>
                </select>
              </div>

              <div>
                <span className="block font-bold text-slate-900 dark:text-white mb-1.5">
                  Actualización Sismos y Alertas
                </span>
                <div className="flex gap-2" role="group" aria-label="Intervalo de actualización automática de sismos y alertas">
                  {([15, 30] as const).map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => void handleChangeSyncInterval(mins)}
                      aria-pressed={syncInfo.syncIntervalMinutes === mins}
                      className={`flex-1 rounded-lg px-3 py-2 font-mono font-semibold min-h-[38px] ${
                        syncInfo.syncIntervalMinutes === mins
                          ? 'bg-slate-900 text-white dark:bg-sky-600'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      Cada {mins} min
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col justify-between gap-2">
                <div className="space-y-2">
                  <label className="flex items-start gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={prefs.silentOverrideRed}
                      onChange={(e) => setPrefs((p) => ({ ...p, silentOverrideRed: e.target.checked, configured: true }))}
                      className="mt-0.5 h-4 w-4 rounded"
                    />
                    <span>
                      <strong>Modo Emergencia Silencioso:</strong> priorizar alarma sonora ante Alerta Roja en mi ubicación.
                    </span>
                  </label>
                  <label className="flex items-start gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={prefs.instantQuakeAlertEnabled !== false}
                      onChange={(e) =>
                        setPrefs((p) => ({ ...p, instantQuakeAlertEnabled: e.target.checked, configured: true }))
                      }
                      className="mt-0.5 h-4 w-4 rounded"
                    />
                    <span>
                      <strong>Vigía sísmica inmediata (&gt; {seismicAlertMinMag}.0°):</strong> avisar al instante ante sismos sobre el umbral ({seismicAlertMaxKm === 0 ? 'todo Chile' : `≤ ${seismicAlertMaxKm} km`}).
                    </span>
                  </label>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <select
                      aria-label="Umbral mínimo de magnitud sísmica"
                      value={seismicAlertMinMag}
                      onChange={(e) =>
                        void handleChangeSeismicConfig(
                          Number(e.target.value) as SeismicThresholdMag,
                          seismicAlertMaxKm
                        )
                      }
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value={3}>Umbral &gt; 3.0°</option>
                      <option value={4}>Umbral &gt; 4.0°</option>
                      <option value={5}>Umbral &gt; 5.0°</option>
                    </select>
                    <select
                      aria-label="Radio máximo desde Menque"
                      value={seismicAlertMaxKm}
                      onChange={(e) =>
                        void handleChangeSeismicConfig(
                          seismicAlertMinMag,
                          Number(e.target.value) as SeismicMaxDistanceKm
                        )
                      }
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value={0}>Todo Chile</option>
                      <option value={150}>≤ 150 km</option>
                      <option value={250}>≤ 250 km</option>
                      <option value={400}>≤ 400 km</option>
                    </select>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleTestMajorQuakeAlert}
                    className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                  >
                    Probar aviso &gt; {seismicAlertMinMag}.0°
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPrefsDrawer(false)}
                    className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                  >
                    Cerrar preferencias
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Dashboard / App Workspace Canvas */}
        <main
          className={`mx-auto w-full max-w-[1600px] flex-1 min-w-0 space-y-5 ${
            isSimulatedPhoneShell ? 'px-3.5 py-4' : 'px-4 sm:px-6 lg:px-8 py-6'
          }`}
        >
          {/* Executive KPI Cards & Emergency Strip shown exclusively in Resumen view */}
          {activeView === 'resumen' && (
            <>
              <section
                className={`grid gap-3.5 ${
                  isSimulatedPhoneShell ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'
                }`}
                aria-label="Resumen interactivo de riesgo actual"
              >
            <button
              key={`kpi-alert-${livePulseTick}`}
              type="button"
              onClick={() => setActiveView('clima')}
              className={`group text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-sky-400 hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-sky-500 flex flex-col justify-between ${
                livePulseTick > 0 ? 'gird-live-flash' : ''
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>Nivel de Alerta Comunal · {highestAlert.level === 'rojo' ? 'CRÍTICO' : 'SNPC'}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-sky-600 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                </div>
                <div className="mt-1.5 font-display text-lg font-extrabold text-slate-900 dark:text-white">
                  {LEVEL_LABEL[highestAlert.level]}
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 truncate">{highestAlert.title}</p>
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-sky-700 dark:text-sky-400">Abrir alertas y sirenas</span>
                <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  Sync {String(Math.floor(syncCountdownSec / 60)).padStart(2, '0')}:{String(syncCountdownSec % 60).padStart(2, '0')}
                </span>
              </div>
            </button>

            <div
              key={`kpi-weather-${livePulseTick}`}
              className={`rounded-xl border border-slate-200 bg-white p-4 hover:border-sky-400 hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-sky-500 flex flex-col justify-between transition-all ${
                livePulseTick > 0 ? 'gird-live-flash' : ''
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span className="truncate">
                    Clima{' '}
                    {weatherLocation === 'gps'
                      ? weather?.locationName || 'Mi GPS'
                      : weather?.locationId === 'tome'
                        ? 'Tomé'
                        : 'Menque'}
                  </span>
                  <div className="inline-flex rounded-md bg-slate-100 p-0.5 dark:bg-slate-800 shrink-0" role="group" aria-label="Cambiar estación clima">
                    <button
                      type="button"
                      onClick={() => handleSelectWeatherStation('menque')}
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold transition-colors ${
                        weatherLocation === 'menque'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                          : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                      }`}
                    >
                      Menque
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectWeatherStation('tome')}
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold transition-colors ${
                        weatherLocation === 'tome'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                          : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                      }`}
                    >
                      Tomé
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectWeatherStation('gps')}
                      title={gps.statusMessage}
                      className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold transition-colors ${
                        weatherLocation === 'gps'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300'
                      }`}
                    >
                      <Crosshair className="h-2.5 w-2.5" aria-hidden="true" />
                      GPS
                    </button>
                  </div>
                </div>
                <div className="mt-1.5 font-mono text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {weather ? `${weather.current.temperature.toFixed(1)}°C · ${Math.round(weather.current.windSpeed)} km/h` : 'Cargando...'}
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums truncate">
                  {weather
                    ? `HR ${Math.round(weather.current.humidity)}% · UV ${weather.current.uvIndex.toFixed(1)} · FWI ${weather.fireWeather.fwiScore}/100${
                        gps.position && weatherLocation === 'gps' ? ` · ±${gps.position.accuracyM}m` : ''
                      }`
                    : 'Conectando Open-Meteo'}
                </p>
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setActiveView('clima')}
                  className="font-semibold text-sky-700 hover:underline dark:text-sky-400"
                >
                  Clima vivo · 60s
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRefreshWeatherAndGps()}
                    title="Sincronizar clima y GPS ahora"
                    className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    <RefreshCw className={`h-3 w-3 ${isRefreshing || gps.isLocating ? 'animate-spin' : ''}`} aria-hidden="true" />
                    GPS+Clima
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveView('incendios')}
                    className="font-semibold text-orange-700 hover:underline dark:text-orange-400"
                  >
                    FWI →
                  </button>
                </div>
              </div>
            </div>

            <button
              key={`kpi-quake-${livePulseTick}`}
              type="button"
              onClick={() => setActiveView('sismologia')}
              className={`group text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-amber-400 hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-amber-500 flex flex-col justify-between ${
                livePulseTick > 0 ? 'gird-live-flash' : ''
              }`}
            >
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center justify-between">
                  <span>Último Sismo · Vigía &gt;{seismicAlertMinMag}°</span>
                  <Activity className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                </div>
                <div className="mt-1.5 font-mono text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {nearestQuake ? `M${nearestQuake.magnitude.toFixed(1)} · ${nearestQuake.distanceToMenqueKm} km` : 'Sin eventos M2.5+'}
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 truncate">
                  {nearestQuake ? nearestQuake.place : 'Feed CSN / USGS en monitoreo'}
                </p>
              </div>
              <span className="mt-2.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400 inline-flex items-center gap-1">
                Abrir Sismología <ArrowRight className="h-3 w-3 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('mapa')}
              className="group text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-sky-400 hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-sky-500 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>Respaldo Territorial Tomé–Menque</span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-sky-600 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                </div>
                <div className="mt-1.5 font-mono text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {SAFE_ZONES.length} Seguras · {SUPPLY_ZONES.length} Abasto
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                  Reserva agua: {totalWaterLiters.toLocaleString('es-CL')} L
                </p>
              </div>
              <span className="mt-2.5 text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                Ver zonas seguras y agua APR
              </span>
            </button>
          </section>

          {/* Direct Emergency Numbers Quick-Dial Strip */}
          <section
            aria-label="Números de emergencia directos"
            className="rounded-xl border border-red-200 bg-red-50/75 px-4 py-3 dark:border-red-900/60 dark:bg-red-950/30"
          >
            <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold text-red-900 dark:text-red-200 shrink-0">
                <PhoneCall className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
                <span>Teléfonos de Emergencia Directos (Chile · Tomé / Menque)</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <a
                  href="tel:130"
                  className="inline-flex items-center justify-between gap-2 rounded-lg border border-orange-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-orange-50 hover:-translate-y-0.5 hover:shadow-sm transition-all dark:border-orange-800 dark:bg-slate-900 dark:text-white dark:hover:bg-orange-950/50 min-h-[44px]"
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <Flame className="h-4 w-4 text-orange-600 shrink-0" aria-hidden="true" />
                    <span className="truncate">CONAF</span>
                  </span>
                  <span className="font-mono text-sm font-extrabold text-orange-700 dark:text-orange-400 tabular-nums shrink-0">
                    130
                  </span>
                </a>

                <a
                  href="tel:132"
                  className="inline-flex items-center justify-between gap-2 rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-red-50 hover:-translate-y-0.5 hover:shadow-sm transition-all dark:border-red-800 dark:bg-slate-900 dark:text-white dark:hover:bg-red-950/50 min-h-[44px]"
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <ShieldAlert className="h-4 w-4 text-red-600 shrink-0" aria-hidden="true" />
                    <span className="truncate">Bomberos</span>
                  </span>
                  <span className="font-mono text-sm font-extrabold text-red-700 dark:text-red-400 tabular-nums shrink-0">
                    132
                  </span>
                </a>

                <a
                  href="tel:131"
                  className="inline-flex items-center justify-between gap-2 rounded-lg border border-sky-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-sky-50 hover:-translate-y-0.5 hover:shadow-sm transition-all dark:border-sky-800 dark:bg-slate-900 dark:text-white dark:hover:bg-sky-950/50 min-h-[44px]"
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <HeartPulse className="h-4 w-4 text-sky-600 shrink-0" aria-hidden="true" />
                    <span className="truncate">Ambulancia SAMU</span>
                  </span>
                  <span className="font-mono text-sm font-extrabold text-sky-700 dark:text-sky-400 tabular-nums shrink-0">
                    131
                  </span>
                </a>

                <a
                  href="tel:133"
                  className="inline-flex items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-emerald-50 hover:-translate-y-0.5 hover:shadow-sm transition-all dark:border-emerald-800 dark:bg-slate-900 dark:text-white dark:hover:bg-emerald-950/50 min-h-[44px]"
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <PhoneCall className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span className="truncate">Carabineros</span>
                  </span>
                  <span className="font-mono text-sm font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                    133
                  </span>
                </a>
              </div>
            </div>
          </section>
            </>
          )}

          {realtimeAlertNotice && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-sky-300 bg-sky-50 px-4 py-2.5 text-xs font-semibold text-sky-950 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-100">
              <span>{realtimeAlertNotice}</span>
              <button
                type="button"
                onClick={() => setRealtimeAlertNotice(null)}
                aria-label="Cerrar aviso en vivo"
                className="rounded p-1 hover:bg-sky-100 dark:hover:bg-sky-900/60 shrink-0"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {offlineSyncBanner && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100">
              {offlineSyncBanner}
            </div>
          )}

          {/* Active Dashboard View Content with Smooth Panel Entrance */}
          <div key={activeView} className="gird-panel-enter">
            {activeView === 'resumen' && (
              <SummaryDashboardPanel
                weatherLocation={weatherLocation}
                onChangeWeatherLocation={handleSelectWeatherStation}
                selectedLocation={selectedLocation}
                onSelectLocation={setSelectedLocation}
                weather={weather}
                gpsPosition={gps.position}
                gpsTrackingState={gps.trackingState}
                onRefreshWeatherAndGps={handleRefreshWeatherAndGps}
                alerts={filteredAlerts}
                earthquakes={earthquakes}
                volcanoes={volcanoes}
                thermalAnomalies={thermalAnomalies}
                reports={reports}
                roadStatuses={roadStatuses}
                upstreamStatus={syncInfo.upstreamStatus}
                checkins={checkins}
                pendingOfflineCount={pendingOfflineReports.length + pendingOfflineCheckins.length}
                seismicThresholdMag={seismicAlertMinMag}
                onRefresh={handleRefreshWeatherAndGps}
                isRefreshing={isRefreshing}
                onNavigate={setActiveView}
                onPlaySiren={playSiren}
                onOpenDailyBriefing={() => setBriefingOpen(true)}
              />
            )}

            {activeView === 'sismologia' && (
              <SeismologyPanel
                earthquakes={earthquakes}
                earthquakeLastUpdated={earthquakeLastUpdated}
                isRefreshingQuakes={isRefreshingQuakes}
                onRefreshEarthquakes={handleRefreshEarthquakes}
                syncIntervalMinutes={syncInfo.syncIntervalMinutes === 30 ? 30 : 15}
                onChangeSyncInterval={handleChangeSyncInterval}
                seismicThresholdMag={seismicAlertMinMag}
                seismicMaxDistanceKm={seismicAlertMaxKm}
                onChangeSeismicConfig={handleChangeSeismicConfig}
                volcanoes={volcanoes}
                onSelectLocation={setSelectedLocation}
                onNavigate={setActiveView}
                onTestMajorQuakeAlert={handleTestMajorQuakeAlert}
              />
            )}

            {activeView === 'incendios' && (
              <ForestFirePanel
                weatherLocation={weatherLocation}
                onChangeWeatherLocation={handleSelectWeatherStation}
                onSelectLocation={setSelectedLocation}
                weather={weather}
                menqueWeather={weatherByLocation.menque}
                tomeWeather={weatherByLocation.tome}
                gpsPosition={gps.position}
                alerts={filteredAlerts}
                thermalAnomalies={thermalAnomalies}
                reports={reports}
                onRefresh={handleRefreshWeatherAndGps}
                isRefreshing={isRefreshing}
                onNavigate={setActiveView}
                onPlaySiren={playSiren}
              />
            )}

            {activeView === 'mapa' && (
              <RiskMapPanel
                weather={weather}
                earthquakes={earthquakes}
                isRefreshingQuakes={isRefreshingQuakes}
                onRefreshEarthquakes={handleRefreshEarthquakes}
                syncIntervalMinutes={syncInfo.syncIntervalMinutes === 30 ? 30 : 15}
                reports={reports}
                roadStatuses={roadStatuses}
                catBiobioBulletins={catBiobioBulletins}
                upstreamStatus={syncInfo.upstreamStatus}
                thermalAnomalies={thermalAnomalies}
                selectedLocation={selectedLocation}
                onSelectLocation={setSelectedLocation}
                liveGpsPosition={gps.position}
                liveGpsTrackingState={gps.trackingState}
                liveGpsStatusMessage={gps.statusMessage}
                onRequestGlobalGps={() => handleSelectWeatherStation('gps')}
                role={role}
                onReportCreated={(rep) =>
                  setReports((prev) => (prev.some((r) => r.id === rep.id) ? prev : [rep, ...prev]))
                }
                onReportStatusChanged={(updated) =>
                  setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
                }
                onRoadStatusesUpdated={setRoadStatuses}
                onAlertsUpdated={setAlerts}
                onSyncRoadAndAlerts={handleManualStateSync}
                isSyncingRoadAndAlerts={isManualSyncing}
              />
            )}

            {activeView === 'clima' && (
              <WeatherAndAlertsPanel
                weatherLocation={weatherLocation}
                onChangeWeatherLocation={handleSelectWeatherStation}
                weather={weather}
                gpsPosition={gps.position}
                gpsTrackingState={gps.trackingState}
                gpsStatusMessage={gps.statusMessage}
                isLocatingGps={gps.isLocating}
                alerts={filteredAlerts}
                syncIntervalMinutes={syncInfo.syncIntervalMinutes === 30 ? 30 : 15}
                onChangeSyncInterval={handleChangeSyncInterval}
                upstreamStatus={syncInfo.upstreamStatus}
                lastAgencySyncAt={syncInfo.lastAgencySyncAt}
                onRefresh={handleRefreshWeatherAndGps}
                isRefreshing={isRefreshing}
                onPlaySiren={playSiren}
                pushState={pushNotifications}
              />
            )}

            {activeView === 'bomberos' && <BomberosTomePanel onNavigate={setActiveView} />}

            {activeView === 'guias' && (
              <GuidesAndPlanPanel
                onOpenTouristQr={(tab = 'carteles') =>
                  setTouristQrState({ open: true, spotId: null, tab })
                }
              />
            )}

            {activeView === 'comunidad' && (
              <CommunityPanel
                role={role}
                onChangeRole={setRole}
                reports={reports}
                vulnerableRecords={vulnerableRecords}
                checkins={checkins}
                shelters={shelters}
                brigadeResources={brigadeResources}
                pendingOfflineReports={pendingOfflineReports}
                pendingOfflineCheckins={pendingOfflineCheckins}
                isSyncingOfflineQueue={isSyncingOfflineQueue}
                onSyncOfflineQueue={() => void flushOfflineQueues()}
                selectedLocation={selectedLocation}
                onReportCreated={(rep) =>
                  setReports((prev) => (prev.some((r) => r.id === rep.id) ? prev : [rep, ...prev]))
                }
                onReportStatusChanged={(updated) =>
                  setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
                }
                onVulnerableCreated={() => fetchAllData(weatherLocation, role)}
                onCheckinCreated={(created) =>
                  setCheckins((prev) => (prev.some((c) => c.id === created.id) ? prev : [created, ...prev]))
                }
                onCheckinUpdated={(updated) =>
                  setCheckins((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
                }
                onShelterUpdated={(updated) =>
                  setShelters((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
                }
                onBrigadeCreated={(created) =>
                  setBrigadeResources((prev) =>
                    prev.some((b) => b.id === created.id) ? prev : [created, ...prev]
                  )
                }
                onBrigadeUpdated={(updated) =>
                  setBrigadeResources((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
                }
                onOpenDailyBriefing={() => setBriefingOpen(true)}
              />
            )}

            {activeView === 'arquitectura' && <ArchitectureDocsPanel />}
          </div>
        </main>

        {/* App Mode Bottom-Sheet Drawer ("Más vistas y herramientas") */}
        {!isDesktopLayout && appMoreMenuOpen && (
          <div
            className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setAppMoreMenuOpen(false)}
          >
            <div
              className={`w-full ${
                isSimulatedPhoneShell ? 'max-w-[460px]' : 'max-w-lg'
              } rounded-t-2xl border border-slate-200 bg-white p-4 pb-20 shadow-2xl dark:border-slate-800 dark:bg-slate-900 space-y-4`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  Más Ventanas y Herramientas
                </span>
                <div className="flex items-center gap-2">
                  {renderViewModeSwitcher(false)}
                  <button
                    type="button"
                    onClick={() => setAppMoreMenuOpen(false)}
                    aria-label="Cerrar menú móvil"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {secondaryAppItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setAppMoreMenuOpen(false);
                    }}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold text-left min-h-[42px] ${
                      activeView === item.id
                        ? 'border-sky-600 bg-sky-50 text-sky-900 dark:border-sky-500 dark:bg-sky-950/60 dark:text-sky-100'
                        : 'border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200'
                    }`}
                  >
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleSelectWeatherStation('menque')}
                  className={`rounded-lg py-2 text-xs font-semibold border ${
                    weatherLocation === 'menque'
                      ? 'border-sky-600 bg-sky-600 text-white'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Menque
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectWeatherStation('tome')}
                  className={`rounded-lg py-2 text-xs font-semibold border ${
                    weatherLocation === 'tome'
                      ? 'border-sky-600 bg-sky-600 text-white'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Tomé
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectWeatherStation('gps')}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 text-xs font-semibold border ${
                    weatherLocation === 'gps'
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'
                  }`}
                >
                  <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                  Mi GPS
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setShowPrefsDrawer((v) => !v);
                    setAppMoreMenuOpen(false);
                  }}
                  className="flex flex-col items-center justify-center gap-1 rounded-lg border border-slate-200 py-2 font-semibold dark:border-slate-700"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  Umbral
                </button>
                <button
                  type="button"
                  onClick={() => setLargeText((v) => !v)}
                  className={`flex flex-col items-center justify-center gap-1 rounded-lg border py-2 font-semibold ${
                    largeText ? 'border-sky-600 bg-sky-50 text-sky-900' : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Type className="h-3.5 w-3.5" aria-hidden="true" />
                  Texto A+
                </button>
                <button
                  type="button"
                  onClick={() => setHighContrast((v) => !v)}
                  className={`flex flex-col items-center justify-center gap-1 rounded-lg border py-2 font-semibold ${
                    highContrast ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Contrast className="h-3.5 w-3.5" aria-hidden="true" />
                  Contraste
                </button>
                <button
                  type="button"
                  onClick={() => setDarkMode((v) => !v)}
                  className="flex flex-col items-center justify-center gap-1 rounded-lg border border-slate-200 py-2 font-semibold dark:border-slate-700"
                >
                  {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  {darkMode ? 'Claro' : 'Oscuro'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEmergencyOpen(true);
                    setAppMoreMenuOpen(false);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100"
                >
                  <BatteryLow className="h-3.5 w-3.5" aria-hidden="true" />
                  Emergencia Nocturna
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTouristQrState({ open: true, spotId: null, tab: 'veraneante' });
                    setAppMoreMenuOpen(false);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-100"
                >
                  <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                  Veraneante QR
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBriefingOpen(true);
                    setAppMoreMenuOpen(false);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold dark:border-slate-700"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  Parte PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShareOpen(true);
                    setAppMoreMenuOpen(false);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100"
                >
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Compartir
                </button>
              </div>

              <div className="pt-1 flex flex-col gap-2">
                <OfflinePackButton variant="sidebar" />
                <PWAInstallButton />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mobile / App Mode Bottom Tab Bar (Thumb Zone, <= 64px height) */}
      {!isDesktopLayout && (
        <nav
          className={`fixed bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/95 ${
            isSimulatedPhoneShell ? 'left-1/2 -translate-x-1/2 w-full max-w-[460px] border-x' : 'left-0 right-0'
          }`}
          aria-label="Navegación rápida App"
        >
          <div className="grid grid-cols-5 h-16">
            {bottomNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveView(item.id);
                  setAppMoreMenuOpen(false);
                }}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[10px] font-semibold ${
                  activeView === item.id
                    ? 'text-sky-700 dark:text-sky-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {item.icon}
                <span className="truncate max-w-[64px]">{item.shortLabel}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setAppMoreMenuOpen((v) => !v)}
              aria-expanded={appMoreMenuOpen}
              className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[10px] font-semibold ${
                appMoreMenuOpen || isSecondaryViewActive
                  ? 'text-sky-700 dark:text-sky-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <MoreHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Más</span>
            </button>
          </div>
        </nav>
      )}

      <OfflineIndicator />

      <HelpModal
        isOpen={helpOpen}
        onClose={() => setHelpOpen(false)}
        selectedLocation={selectedLocation}
        playingType={playingType}
        onPlaySiren={playSiren}
        onStopSiren={stop}
      />

      <EmergencySurvivalModal
        isOpen={emergencyOpen}
        onClose={() => setEmergencyOpen(false)}
        nightEmergencyMode={nightEmergencyMode}
        onToggleNightEmergency={() => setNightEmergencyMode((v) => !v)}
        selectedLocation={selectedLocation}
        weatherLocation={baseWeatherLocation}
        playingType={playingType}
        onPlaySiren={playSiren}
        onStopSiren={stop}
        onCheckinCreated={(created) =>
          setCheckins((prev) => (prev.some((c) => c.id === created.id) ? prev : [created, ...prev]))
        }
      />

      <TouristQrModeModal
        isOpen={touristQrState.open}
        initialSpotId={touristQrState.spotId}
        initialTab={touristQrState.tab}
        onClose={() => setTouristQrState((prev) => ({ ...prev, open: false }))}
        onFocusMapPoint={(coords) => {
          setSelectedLocation(coords);
          setActiveView('mapa');
        }}
      />

      <ShareAppModal
        isOpen={shareOpen}
        onClose={() => setShareOpen(false)}
        weatherLocation={baseWeatherLocation}
      />

      <DailyBriefingModal
        isOpen={briefingOpen}
        onClose={() => setBriefingOpen(false)}
        weatherLocation={baseWeatherLocation}
        weather={weather}
        alerts={alerts}
        earthquakes={earthquakes}
        reports={reports}
        checkins={checkins}
      />

      <StateAlertInboxModal
        open={stateInboxOpen}
        onClose={() => setStateInboxOpen(false)}
        alerts={alerts}
        alertHistory48h={alertHistory48h}
        acknowledgedSignatures={acknowledgedSignatures}
        onAcknowledgeAlert={handleAcknowledgeAlert}
        onAcknowledgeAll={handleAcknowledgeAll}
        syncInfo={syncInfo}
        isSyncing={isManualSyncing}
        onManualSync={handleManualStateSync}
        onChangeSyncInterval={handleChangeSyncInterval}
        onNavigateToAlerts={() => setActiveView('clima')}
        onNavigateToMap={() => setActiveView('mapa')}
        onPlaySiren={playSiren}
        pushState={pushNotifications}
      />

      {activeMajorQuakeAlert && (
        <MajorEarthquakeAlertToast
          quake={activeMajorQuakeAlert.quake}
          isSimulated={activeMajorQuakeAlert.isSimulated}
          thresholdMag={seismicAlertMinMag}
          isAlarmPlaying={playingType === 'sismo'}
          onSilenceAlarm={stop}
          onReplayAlarm={() => playSiren('sismo')}
          onInspectOnMap={(coords) => {
            setSelectedLocation(coords);
            setActiveView('mapa');
          }}
          onDismiss={() => setActiveMajorQuakeAlert(null)}
        />
      )}

      {highestAlert.level === 'rojo' && dismissedRedSignature !== redAlertSignature && (
        <RedAlertToast
          redAlerts={redAlerts}
          isAlarmPlaying={playingType !== null}
          isAlarmSilenced={Boolean(redAlertSignature) && silencedRedSignature === redAlertSignature}
          onSilenceAlarm={handleSilenceRedAlarm}
          onReplayAlarm={(hazard) => {
            setSilencedRedSignature(null);
            playSiren(hazard);
          }}
          onGoToDetail={handleGoToRedAlertDetail}
          onDismiss={() => {
            if (redAlertSignature) setDismissedRedSignature(redAlertSignature);
          }}
        />
      )}
    </div>
  );
}
