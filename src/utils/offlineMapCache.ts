import evacIufMapUrl from '../assets/images/tome_menque_evac_iuf_map_1795926691453.jpg';
import stylizedIufMapUrl from '../assets/images/tome_menque_iuf_map_1795925986450.jpg';
import girdAppIcon from '../assets/images/gird_app_icon_1795939925001.jpg';
import {
  EMERGENCY_DIRECTORY,
  EMERGENCY_GUIDES,
  KIT_72H_ITEMS,
  LOCAL_RADIO_CHANNELS,
  SEASON_PROFILES,
} from '../data/guidesAndSpecs';
import {
  BOTTLENECK_CORRIDORS,
  CRITICAL_INFRA,
  EVACUATION_ROUTES,
  generateForestGridCells,
  HYDRANTS,
  IUF_POLYGONS,
  RURAL_WATER_POINTS,
  SAFE_ZONES,
  SCI_FACILITIES,
  SECTOR_PRESETS,
  SUPPLY_ZONES,
  TOURIST_BEACH_SPOTS,
  ZAIT_POLYGONS,
} from '../data/tomeMenqueGeoJson';
import type {
  ActiveAlert,
  CommunityReport,
  EarthquakeEvent,
  PendingOfflineCheckin,
  PendingOfflineReport,
  ThermalAnomaly,
  VolcanoStatus,
  WeatherTelemetry,
} from '../types/gird';

const TILE_CACHE_NAME = 'osm-tome-menque-tiles';
const SAT_TILE_CACHE_NAME = 'esri-satellite-tome-menque-tiles';
const API_CACHE_NAME = 'gird-api-offline-cache';
const APP_SHELL_CACHE_NAME = 'gird-app-shell';
const RUNTIME_ASSETS_CACHE_NAME = 'gird-runtime-assets';
const PACK_META_STORAGE_KEY = 'gird_offline_map_pack_v1';
const OFFLINE_DB_NAME = 'gird-tome-menque-offline-v1';
const OFFLINE_DB_STORE = 'bundles';
const PENDING_REPORTS_RECORD_ID = 'pending_community_reports';
const PENDING_CHECKINS_RECORD_ID = 'pending_safe_checkins';
export const OFFLINE_PACK_UPDATED_EVENT = 'gird-offline-pack-updated';
export const OFFLINE_QUEUE_UPDATED_EVENT = 'gird-offline-queue-updated';

export interface OfflinePackMetadata {
  downloadedAt: string;
  tileCount: number;
  apiCount: number;
  imageCount: number;
  shellAssetCount: number;
  riskLayersCount: number;
  safeZonesCount: number;
  supplyZonesCount: number;
  guidesCount: number;
  estimatedKb: number;
  indexedDbSaved: boolean;
}

export interface OfflineDownloadProgress {
  completed: number;
  total: number;
  phase: 'shell' | 'layers' | 'api' | 'images' | 'tiles' | 'done';
  label: string;
}

export interface OfflineTelemetrySnapshot {
  savedAt: string;
  menqueWeather: WeatherTelemetry | null;
  tomeWeather: WeatherTelemetry | null;
  alerts: ActiveAlert[];
  alertHistory48h: ActiveAlert[];
  earthquakes: EarthquakeEvent[];
  volcanoes: VolcanoStatus[];
  thermalAnomalies: ThermalAnomaly[];
  reports: CommunityReport[];
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const req = window.indexedDB.open(OFFLINE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(OFFLINE_DB_STORE)) {
        db.createObjectStore(OFFLINE_DB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Error abriendo IndexedDB'));
  });
}

async function putDbRecord<T>(id: string, payload: T): Promise<void> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_DB_STORE, 'readwrite');
    const store = tx.objectStore(OFFLINE_DB_STORE);
    store.put({ id, payload, updatedAt: new Date().toISOString() });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Error guardando en IndexedDB'));
    };
  });
}

async function getDbRecord<T>(id: string): Promise<T | null> {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(OFFLINE_DB_STORE, 'readonly');
      const store = tx.objectStore(OFFLINE_DB_STORE);
      const req = store.get(id);
      req.onsuccess = () => {
        db.close();
        const row = req.result as { payload?: T } | undefined;
        resolve(row?.payload ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function saveTelemetrySnapshotToDb(snapshot: OfflineTelemetrySnapshot): Promise<void> {
  try {
    await putDbRecord('live_telemetry_snapshot', snapshot);
  } catch {
    // Soft ignore if IndexedDB is blocked in private mode
  }
}

export async function loadTelemetrySnapshotFromDb(): Promise<OfflineTelemetrySnapshot | null> {
  return getDbRecord<OfflineTelemetrySnapshot>('live_telemetry_snapshot');
}

function buildTerritorialOfflineBundle() {
  const forestGrid = generateForestGridCells(HYDRANTS);
  return {
    version: 2,
    savedAt: new Date().toISOString(),
    riskLayers: {
      zaitPolygons: ZAIT_POLYGONS,
      iufPolygons: IUF_POLYGONS,
      evacuationRoutes: EVACUATION_ROUTES,
      bottleneckCorridors: BOTTLENECK_CORRIDORS,
      criticalInfra: CRITICAL_INFRA,
      sciFacilities: SCI_FACILITIES,
      forestGridCells: forestGrid,
      hydrants: HYDRANTS,
      sectorPresets: SECTOR_PRESETS,
    },
    safeZones: {
      safeZones: SAFE_ZONES,
      supplyZones: SUPPLY_ZONES,
      ruralWaterPoints: RURAL_WATER_POINTS,
      touristBeachSpots: TOURIST_BEACH_SPOTS,
    },
    emergencyGuides: {
      guides: EMERGENCY_GUIDES,
      kit72hItems: KIT_72H_ITEMS,
      directory: EMERGENCY_DIRECTORY,
      radioChannels: LOCAL_RADIO_CHANNELS,
      seasonProfiles: SEASON_PROFILES,
    },
  };
}

function latLonToTile(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const latRad = (lat * Math.PI) / 180;
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lon + 180) / 360) * n);
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  return { x, y };
}

function buildPriorityTileUrls(): string[] {
  const urls: string[] = [];
  const servers = ['a', 'b', 'c'];

  // Zoom 13: Entire coastal + interior corridor (Menque, Dichato, Coliumo, Tomé, Punta de Parra, Rafael)
  const z13NW = latLonToTile(-36.495, -72.985, 13);
  const z13SE = latLonToTile(-36.665, -72.785, 13);
  for (let x = z13NW.x; x <= z13SE.x; x++) {
    for (let y = z13NW.y; y <= z13SE.y; y++) {
      const s = servers[(x + y) % servers.length];
      urls.push(`https://${s}.tile.openstreetmap.org/13/${x}/${y}.png`);
    }
  }

  // Zoom 14: Coastal + Menque high-detail evacuation corridor
  const z14NW = latLonToTile(-36.498, -72.982, 14);
  const z14SE = latLonToTile(-36.662, -72.905, 14);
  for (let x = z14NW.x; x <= z14SE.x; x++) {
    for (let y = z14NW.y; y <= z14SE.y; y++) {
      const s = servers[(x + y) % servers.length];
      urls.push(`https://${s}.tile.openstreetmap.org/14/${x}/${y}.png`);
    }
  }

  return Array.from(new Set(urls));
}

function buildSatelliteTileUrls(): string[] {
  const urls: string[] = [];

  // Esri ArcGIS uses /{z}/{y}/{x} order
  const z13NW = latLonToTile(-36.495, -72.985, 13);
  const z13SE = latLonToTile(-36.665, -72.785, 13);
  for (let x = z13NW.x; x <= z13SE.x; x++) {
    for (let y = z13NW.y; y <= z13SE.y; y++) {
      urls.push(
        `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/13/${y}/${x}`,
        `https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/13/${y}/${x}`,
        `https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/13/${y}/${x}`
      );
    }
  }

  return Array.from(new Set(urls));
}

function collectRuntimeAssetUrls(): string[] {
  const urls = new Set<string>([
    '/icon.svg',
    '/pwa-192x192.png',
    '/pwa-512x512.png',
    '/pwa-maskable-512x512.png',
    '/apple-touch-icon.png',
    '/manifest.webmanifest',
  ]);

  if (typeof document !== 'undefined') {
    document.querySelectorAll('script[src]').forEach((el) => {
      const src = el.getAttribute('src');
      if (src && src.startsWith('/')) urls.add(src);
    });
    document.querySelectorAll('link[rel="stylesheet"][href], link[rel="modulepreload"][href]').forEach((el) => {
      const href = el.getAttribute('href');
      if (href && href.startsWith('/')) urls.add(href);
    });
  }

  if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
    const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    for (const r of resources) {
      try {
        const parsed = new URL(r.name);
        if (
          parsed.origin === window.location.origin &&
          !parsed.pathname.startsWith('/api/') &&
          !parsed.pathname.includes('hot-update')
        ) {
          urls.add(`${parsed.pathname}${parsed.search}`);
        }
      } catch {
        // Ignore malformed URL
      }
    }
  }

  return Array.from(urls);
}

export function getOfflinePackMetadata(): OfflinePackMetadata | null {
  try {
    const raw = localStorage.getItem(PACK_META_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflinePackMetadata>;
    if (typeof parsed?.downloadedAt === 'string') {
      return {
        downloadedAt: parsed.downloadedAt,
        tileCount: parsed.tileCount ?? 0,
        apiCount: parsed.apiCount ?? 0,
        imageCount: parsed.imageCount ?? 0,
        shellAssetCount: parsed.shellAssetCount ?? 0,
        riskLayersCount: parsed.riskLayersCount ?? ZAIT_POLYGONS.length + IUF_POLYGONS.length + EVACUATION_ROUTES.length,
        safeZonesCount: parsed.safeZonesCount ?? SAFE_ZONES.length,
        supplyZonesCount: parsed.supplyZonesCount ?? SUPPLY_ZONES.length,
        guidesCount: parsed.guidesCount ?? EMERGENCY_GUIDES.length,
        estimatedKb: parsed.estimatedKb ?? 12,
        indexedDbSaved: parsed.indexedDbSaved ?? false,
      };
    }
  } catch {
    // Ignore storage error
  }
  return null;
}

export async function inspectCachedOfflineCount(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0;
  try {
    const [tileCache, satTileCache, apiCache, shellCache, runtimeCache] = await Promise.all([
      window.caches.open(TILE_CACHE_NAME),
      window.caches.open(SAT_TILE_CACHE_NAME),
      window.caches.open(API_CACHE_NAME),
      window.caches.open(APP_SHELL_CACHE_NAME),
      window.caches.open(RUNTIME_ASSETS_CACHE_NAME),
    ]);
    const [tileKeys, satTileKeys, apiKeys, shellKeys, runtimeKeys] = await Promise.all([
      tileCache.keys(),
      satTileCache.keys(),
      apiCache.keys(),
      shellCache.keys(),
      runtimeCache.keys(),
    ]);
    return tileKeys.length + satTileKeys.length + apiKeys.length + shellKeys.length + runtimeKeys.length;
  } catch {
    return 0;
  }
}

export async function downloadTomeMenqueOfflinePack(
  baseImageUrls: string[] = [],
  onProgress?: (progress: OfflineDownloadProgress) => void,
  signal?: AbortSignal
): Promise<OfflinePackMetadata> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    throw new Error('Este navegador no soporta almacenamiento Cache Storage para uso offline.');
  }

  const shellUrls = ['/', '/?view=mapa', '/?view=guias', '/?view=clima', '/?modo=veraneante'];
  const assetUrls = collectRuntimeAssetUrls();
  const tileUrls = buildPriorityTileUrls();
  const satTileUrls = buildSatelliteTileUrls();
  const apiUrls = [
    '/api/weather?location=menque',
    '/api/weather?location=tome',
    '/api/earthquakes',
    '/api/alerts',
    '/api/reports',
    '/api/hydrants',
  ];
  const uniqueImages = Array.from(
    new Set(
      [evacIufMapUrl, stylizedIufMapUrl, girdAppIcon, ...baseImageUrls].filter(
        (u) => typeof u === 'string' && u.length > 0
      )
    )
  );

  // +1 step for IndexedDB territorial bundle serialization
  const total =
    shellUrls.length + assetUrls.length + 1 + apiUrls.length + uniqueImages.length + tileUrls.length + satTileUrls.length;

  const [shellCache, runtimeCache, tileCache, satTileCache, apiCache] = await Promise.all([
    window.caches.open(APP_SHELL_CACHE_NAME),
    window.caches.open(RUNTIME_ASSETS_CACHE_NAME),
    window.caches.open(TILE_CACHE_NAME),
    window.caches.open(SAT_TILE_CACHE_NAME),
    window.caches.open(API_CACHE_NAME),
  ]);

  let completed = 0;
  let shellAssetCount = 0;
  let tileCount = 0;
  let apiCount = 0;
  let imageCount = 0;
  let estimatedBytes = 0;
  let indexedDbSaved = false;

  const reportProgress = (phase: OfflineDownloadProgress['phase'], label: string) => {
    onProgress?.({ completed, total, phase, label });
  };

  // 1. Cache Application Shell & Static Assets (HTML, JS, CSS, PWA Icons)
  reportProgress('shell', 'Guardando aplicación PWA y recursos gráficos...');
  for (const pageUrl of shellUrls) {
    if (signal?.aborted) throw new DOMException('Descarga cancelada', 'AbortError');
    try {
      const res = await fetch(pageUrl, { signal });
      if (res.ok) {
        const clone = res.clone();
        const blob = await clone.blob();
        estimatedBytes += blob.size;
        await shellCache.put(pageUrl, res);
        shellAssetCount++;
      }
    } catch {
      // Skip on transient fetch failure
    }
    completed++;
    reportProgress('shell', 'Guardando aplicación PWA y recursos gráficos...');
  }

  for (const assetUrl of assetUrls) {
    if (signal?.aborted) throw new DOMException('Descarga cancelada', 'AbortError');
    try {
      const res = await fetch(assetUrl, { signal });
      if (res.ok) {
        const clone = res.clone();
        const blob = await clone.blob();
        estimatedBytes += blob.size;
        await runtimeCache.put(assetUrl, res);
        shellAssetCount++;
      }
    } catch {
      // Skip non-critical asset
    }
    completed++;
    reportProgress('shell', 'Guardando aplicación PWA y recursos gráficos...');
  }

  // 2. Persist Risk Layers, Safe Zones, Supply & Emergency Guides into IndexedDB
  reportProgress('layers', 'Guardando capas de riesgo, zonas seguras y guías de emergencia...');
  const territorialBundle = buildTerritorialOfflineBundle();
  const bundleBytes = new Blob([JSON.stringify(territorialBundle)]).size;
  estimatedBytes += bundleBytes;
  try {
    await putDbRecord('full_territorial_pack', territorialBundle);
    indexedDbSaved = true;
  } catch {
    indexedDbSaved = false;
  }
  completed++;
  reportProgress('layers', 'Capas territoriales y guías indexadas localmente.');

  // 3. Cache Live API Snapshots & Persist Telemetry Snapshot in IndexedDB
  reportProgress('api', 'Respaldando últimas alertas, sismos, clima y reportes...');
  const apiJsonByPath = new Map<string, unknown>();
  for (const url of apiUrls) {
    if (signal?.aborted) throw new DOMException('Descarga cancelada', 'AbortError');
    try {
      const res = await fetch(url, { signal });
      if (res.ok) {
        const clone = res.clone();
        const blob = await clone.blob();
        estimatedBytes += blob.size;
        try {
          const text = await blob.text();
          apiJsonByPath.set(url, JSON.parse(text));
        } catch {
          // Non-JSON payload
        }
        await apiCache.put(url, res);
        apiCount++;
      }
    } catch {
      // Skip failed API item gracefully
    }
    completed++;
    reportProgress('api', 'Respaldando últimas alertas, sismos, clima y reportes...');
  }

  const alertsPayload = apiJsonByPath.get('/api/alerts') as
    | {
        alerts?: ActiveAlert[];
        alertHistory48h?: ActiveAlert[];
        volcanoes?: VolcanoStatus[];
        thermalAnomalies?: ThermalAnomaly[];
      }
    | undefined;
  const eqPayload = apiJsonByPath.get('/api/earthquakes') as { events?: EarthquakeEvent[] } | undefined;
  const repPayload = apiJsonByPath.get('/api/reports') as { reports?: CommunityReport[] } | undefined;

  if (apiCount > 0) {
    await saveTelemetrySnapshotToDb({
      savedAt: new Date().toISOString(),
      menqueWeather: (apiJsonByPath.get('/api/weather?location=menque') as WeatherTelemetry) ?? null,
      tomeWeather: (apiJsonByPath.get('/api/weather?location=tome') as WeatherTelemetry) ?? null,
      alerts: alertsPayload?.alerts ?? [],
      alertHistory48h: alertsPayload?.alertHistory48h ?? [],
      earthquakes: eqPayload?.events ?? [],
      volcanoes: alertsPayload?.volcanoes ?? [],
      thermalAnomalies: alertsPayload?.thermalAnomalies ?? [],
      reports: repPayload?.reports ?? [],
    });
  }

  // 4. Cache Base IUF / Evacuation Map Plates & App Icon
  reportProgress('images', 'Guardando mapas base IUF y cartografía de evacuación...');
  for (const imgUrl of uniqueImages) {
    if (signal?.aborted) throw new DOMException('Descarga cancelada', 'AbortError');
    try {
      const res = await fetch(imgUrl, { signal });
      if (res.ok) {
        const clone = res.clone();
        const blob = await clone.blob();
        estimatedBytes += blob.size;
        await runtimeCache.put(imgUrl, res.clone());
        await apiCache.put(imgUrl, res);
        imageCount++;
      }
    } catch {
      // Skip if offline
    }
    completed++;
    reportProgress('images', 'Guardando mapas base IUF y cartografía de evacuación...');
  }

  // 5. Batch-download OSM & Satellite tiles for Menque – Tomé corridor
  reportProgress('tiles', 'Descargando cuadrantes satelitales y callejeros Z13–Z14...');
  const BATCH_SIZE = 6;
  for (let i = 0; i < tileUrls.length; i += BATCH_SIZE) {
    if (signal?.aborted) throw new DOMException('Descarga cancelada', 'AbortError');
    const batch = tileUrls.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (tileUrl) => {
        try {
          const existing = await tileCache.match(tileUrl);
          if (existing) {
            tileCount++;
            estimatedBytes += 18_000;
            return;
          }
          const res = await fetch(tileUrl, { mode: 'no-cors', signal });
          if (res.type === 'opaque' || res.ok) {
            await tileCache.put(tileUrl, res);
            tileCount++;
            estimatedBytes += 18_000;
          }
        } catch {
          // Ignore individual tile fetch errors
        } finally {
          completed++;
          reportProgress('tiles', 'Descargando cuadrantes satelitales y callejeros Z13–Z14...');
        }
      })
    );
  }

  for (let i = 0; i < satTileUrls.length; i += BATCH_SIZE) {
    if (signal?.aborted) throw new DOMException('Descarga cancelada', 'AbortError');
    const batch = satTileUrls.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (tileUrl) => {
        try {
          const existing = await satTileCache.match(tileUrl);
          if (existing) {
            tileCount++;
            estimatedBytes += 26_000;
            return;
          }
          const res = await fetch(tileUrl, { mode: 'no-cors', signal });
          if (res.type === 'opaque' || res.ok) {
            await satTileCache.put(tileUrl, res);
            tileCount++;
            estimatedBytes += 26_000;
          }
        } catch {
          // Ignore individual satellite tile fetch errors
        } finally {
          completed++;
          reportProgress('tiles', 'Descargando vista satelital Tomé–Menque Z13...');
        }
      })
    );
  }

  const meta: OfflinePackMetadata = {
    downloadedAt: new Date().toISOString(),
    tileCount,
    apiCount,
    imageCount,
    shellAssetCount,
    riskLayersCount:
      ZAIT_POLYGONS.length +
      IUF_POLYGONS.length +
      EVACUATION_ROUTES.length +
      BOTTLENECK_CORRIDORS.length +
      territorialBundle.riskLayers.forestGridCells.length,
    safeZonesCount: SAFE_ZONES.length,
    supplyZonesCount: SUPPLY_ZONES.length + RURAL_WATER_POINTS.length,
    guidesCount: EMERGENCY_GUIDES.length,
    estimatedKb: Math.max(48, Math.round(estimatedBytes / 1024)),
    indexedDbSaved,
  };

  try {
    localStorage.setItem(PACK_META_STORAGE_KEY, JSON.stringify(meta));
    window.dispatchEvent(new CustomEvent(OFFLINE_PACK_UPDATED_EVENT, { detail: meta }));
  } catch {
    // Ignore storage quota error
  }

  reportProgress('done', 'Paquete completo listo para uso sin internet.');
  return meta;
}

export async function clearOfflineMapPack(): Promise<void> {
  if (typeof window !== 'undefined' && 'caches' in window) {
    await Promise.all([
      window.caches.delete(TILE_CACHE_NAME),
      window.caches.delete(SAT_TILE_CACHE_NAME),
      window.caches.delete(API_CACHE_NAME),
      window.caches.delete(APP_SHELL_CACHE_NAME),
      window.caches.delete(RUNTIME_ASSETS_CACHE_NAME),
    ]);
  }
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(OFFLINE_DB_STORE, 'readwrite');
      tx.objectStore(OFFLINE_DB_STORE).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore
  }
  try {
    localStorage.removeItem(PACK_META_STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(OFFLINE_PACK_UPDATED_EVENT, { detail: null }));
  } catch {
    // Ignore
  }
}

export function exportOfflinePackageJson(): void {
  const bundle = buildTerritorialOfflineBundle();
  let familyPlan: unknown = null;
  let sciState: unknown = null;
  try {
    const raw = localStorage.getItem('gird_tome_menque_family_plan_v1');
    if (raw) familyPlan = JSON.parse(raw);
    const rawSci = localStorage.getItem('gird_tome_sci_state_v1');
    if (rawSci) sciState = JSON.parse(rawSci);
  } catch {
    // Ignore
  }
  const payload = {
    app: 'GIRD Tomé–Menque',
    exportedAt: new Date().toISOString(),
    ...bundle,
    familyPlan,
    sciState,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `gird-tome-menque-offline-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function notifyOfflineQueueChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_UPDATED_EVENT));
  }
}

export async function getOfflineReportsQueue(): Promise<PendingOfflineReport[]> {
  const list = await getDbRecord<PendingOfflineReport[]>(PENDING_REPORTS_RECORD_ID);
  return Array.isArray(list) ? list : [];
}

export async function enqueueOfflineReport(report: PendingOfflineReport): Promise<PendingOfflineReport[]> {
  const current = await getOfflineReportsQueue();
  const deduped = current.filter((item) => item.clientId !== report.clientId);
  const next = [report, ...deduped].slice(0, 40);
  await putDbRecord(PENDING_REPORTS_RECORD_ID, next);
  notifyOfflineQueueChanged();
  return next;
}

export async function removeOfflineReport(clientId: string): Promise<PendingOfflineReport[]> {
  const current = await getOfflineReportsQueue();
  const next = current.filter((item) => item.clientId !== clientId);
  await putDbRecord(PENDING_REPORTS_RECORD_ID, next);
  notifyOfflineQueueChanged();
  return next;
}

export async function getOfflineCheckinsQueue(): Promise<PendingOfflineCheckin[]> {
  const list = await getDbRecord<PendingOfflineCheckin[]>(PENDING_CHECKINS_RECORD_ID);
  return Array.isArray(list) ? list : [];
}

export async function enqueueOfflineCheckin(checkin: PendingOfflineCheckin): Promise<PendingOfflineCheckin[]> {
  const current = await getOfflineCheckinsQueue();
  const deduped = current.filter((item) => item.clientId !== checkin.clientId);
  const next = [checkin, ...deduped].slice(0, 40);
  await putDbRecord(PENDING_CHECKINS_RECORD_ID, next);
  notifyOfflineQueueChanged();
  return next;
}

export async function removeOfflineCheckin(clientId: string): Promise<PendingOfflineCheckin[]> {
  const current = await getOfflineCheckinsQueue();
  const next = current.filter((item) => item.clientId !== clientId);
  await putDbRecord(PENDING_CHECKINS_RECORD_ID, next);
  notifyOfflineQueueChanged();
  return next;
}

