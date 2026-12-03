import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createRequire } from 'module';
import { createServer as createViteServer } from 'vite';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof import('web-push');
import type {
  ActiveAlert,
  AgencyFeedStatus,
  AlertLevel,
  BrigadeResourceCategory,
  BrigadeResourceRecord,
  BrigadeResourceStatus,
  CatBiobioBulletin,
  CommunityReport,
  EarthquakeEvent,
  FireHydrantPoint,
  HazardType,
  ReportStatus,
  RoadCorridorState,
  RoadCorridorStatus,
  RoadStatusSource,
  SafeCheckinRecord,
  SafeCheckinStatus,
  SeismicMaxDistanceKm,
  SeismicThresholdMag,
  ShelterRecord,
  ShelterStatus,
  ThermalAnomaly,
  VolcanoStatus,
  VulnerableNeighbor,
  WeatherLocationId,
  WeatherTelemetry,
} from './src/types/gird';

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');
const CACHE_PATH = path.resolve(DATA_DIR, 'weather_eq_cache.json');
const VAPID_KEYS_PATH = path.resolve(DATA_DIR, 'vapid_keys.json');
const PUSH_SUBS_PATH = path.resolve(DATA_DIR, 'push_subscriptions.json');

const MENQUE_COORDS = {
  lat: -36.5085,
  lon: -72.9275,
  elevationM: 195,
  name: 'Menque (Sector Costero-Rural, Tomé)',
};
const TOME_COORDS = {
  lat: -36.6176,
  lon: -72.9569,
  elevationM: 12,
  name: 'Tomé Centro (Urbano Costero)',
};

const KNOWN_LOCAL_WEATHER_SECTORS = [
  { name: 'Menque · Camino Público', lat: -36.5085, lon: -72.9275 },
  { name: 'Caleta Menque / Borde Costero', lat: -36.5055, lon: -72.9435 },
  { name: 'Dichato · Borde Costero', lat: -36.5485, lon: -72.931 },
  { name: 'Coliumo · Península', lat: -36.5445, lon: -72.958 },
  { name: 'Cocholgüe · Caleta Alta', lat: -36.591, lon: -72.977 },
  { name: 'Tomé Centro', lat: -36.6176, lon: -72.9569 },
  { name: 'Bellavista · Tomé', lat: -36.631, lon: -72.948 },
  { name: 'Punta de Parra', lat: -36.663, lon: -72.977 },
  { name: 'Rafael · Sector Rural', lat: -36.645, lon: -72.79 },
];

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// --- Web Push (VAPID) Server-Side Configuration ---
interface StoredVapidKeys {
  publicKey: string;
  privateKey: string;
}

interface StoredPushSubscription {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
  sector: 'menque' | 'tome' | 'ambos';
  minLevel: 'rojo' | 'naranja';
  createdAt: string;
  updatedAt: string;
}

function loadOrCreateVapidKeys(): StoredVapidKeys {
  const envPublic = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPrivate = (process.env.VAPID_PRIVATE_KEY || '').trim();
  if (envPublic && envPrivate) {
    return { publicKey: envPublic, privateKey: envPrivate };
  }

  try {
    if (fs.existsSync(VAPID_KEYS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(VAPID_KEYS_PATH, 'utf-8')) as Partial<StoredVapidKeys>;
      if (typeof parsed.publicKey === 'string' && parsed.publicKey && typeof parsed.privateKey === 'string' && parsed.privateKey) {
        return { publicKey: parsed.publicKey, privateKey: parsed.privateKey };
      }
    }
  } catch {
    // Regenerate VAPID keys cleanly
  }

  const generated = webpush.generateVAPIDKeys();
  fs.writeFileSync(VAPID_KEYS_PATH, JSON.stringify(generated, null, 2), { mode: 0o600 });
  return generated;
}

const VAPID_KEYS = loadOrCreateVapidKeys();
const VAPID_SUBJECT = (process.env.VAPID_SUBJECT || 'mailto:emergencias@gird-tome-menque.cl').trim();
webpush.setVapidDetails(VAPID_SUBJECT, VAPID_KEYS.publicKey, VAPID_KEYS.privateKey);

function isValidPushEndpoint(rawEndpoint: unknown): rawEndpoint is string {
  if (typeof rawEndpoint !== 'string' || rawEndpoint.length < 16 || rawEndpoint.length > 2048) {
    return false;
  }
  try {
    const parsed = new URL(rawEndpoint);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return Boolean(host.includes('.'));
  } catch {
    return false;
  }
}

function isValidPushKey(rawKey: unknown): rawKey is string {
  return typeof rawKey === 'string' && /^[A-Za-z0-9+/_-]{10,256}={0,2}$/.test(rawKey.trim());
}

function loadPushSubscriptions(): StoredPushSubscription[] {
  try {
    if (fs.existsSync(PUSH_SUBS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(PUSH_SUBS_PATH, 'utf-8'));
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (s): s is StoredPushSubscription =>
            s &&
            isValidPushEndpoint(s.endpoint) &&
            s.keys &&
            isValidPushKey(s.keys.p256dh) &&
            isValidPushKey(s.keys.auth)
        );
      }
    }
  } catch {
    // Ignore corrupt file
  }
  return [];
}

let pushSubscriptions: StoredPushSubscription[] = loadPushSubscriptions();

function savePushSubscriptions(): void {
  fs.writeFileSync(PUSH_SUBS_PATH, JSON.stringify(pushSubscriptions, null, 2), { mode: 0o600 });
}

const pushedRedCooldownMs = new Map<string, number>();
const RED_PUSH_COOLDOWN_MS = 30 * 60 * 1000;

async function sendWebPushBatch(
  targets: StoredPushSubscription[],
  payload: Record<string, unknown>
): Promise<{ sent: number; failed: number; pruned: number }> {
  if (targets.length === 0) {
    return { sent: 0, failed: 0, pruned: 0 };
  }
  const serialized = JSON.stringify(payload);
  const expiredEndpoints = new Set<string>();
  let sent = 0;
  let failed = 0;

  await Promise.allSettled(
    targets.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            expirationTime: sub.expirationTime ?? null,
            keys: sub.keys,
          },
          serialized,
          { TTL: 900, urgency: 'high' }
        );
        sent += 1;
      } catch (err) {
        failed += 1;
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          expiredEndpoints.add(sub.endpoint);
        }
      }
    })
  );

  let pruned = 0;
  if (expiredEndpoints.size > 0) {
    const before = pushSubscriptions.length;
    pushSubscriptions = pushSubscriptions.filter((s) => !expiredEndpoints.has(s.endpoint));
    pruned = before - pushSubscriptions.length;
    if (pruned > 0) {
      savePushSubscriptions();
    }
  }

  return { sent, failed, pruned };
}

async function dispatchRedAlertPushIfNeeded(alertsList: ActiveAlert[]): Promise<void> {
  if (pushSubscriptions.length === 0) return;
  const redAlerts = alertsList.filter((a) => a.level === 'rojo');
  if (redAlerts.length === 0) return;

  const nowMs = Date.now();
  for (const alert of redAlerts) {
    const sig = `${alert.id}::${alert.level}::${alert.title}`;
    const lastSent = pushedRedCooldownMs.get(sig) || 0;
    if (nowMs - lastSent < RED_PUSH_COOLDOWN_MS) continue;

    pushedRedCooldownMs.set(sig, nowMs);
    const matchingTargets = pushSubscriptions.filter((sub) => {
      if (sub.sector === 'ambos') return true;
      const sectorLc = alert.sector.toLowerCase();
      if (sectorLc.includes('menque') && sub.sector === 'menque') return true;
      if (sectorLc.includes('tomé') || sectorLc.includes('tome')) {
        return sub.sector === 'tome' || sectorLc.includes('comunal');
      }
      return true;
    });

    await sendWebPushBatch(matchingTargets, {
      title: `ALARMA ROJA · ${alert.source} · ${alert.title}`,
      body: `${alert.sector}: ${alert.actionRequired}`,
      level: 'rojo',
      hazard: alert.hazard,
      sector: alert.sector,
      url: '/?view=clima#alertas-oficiales-detalle',
      tag: `gird-red-${alert.id}`,
      issuedAt: alert.issuedAt,
    });
  }
}

const pushedQuakeAlertIds = new Set<string>();

async function dispatchQuakeAlertPushIfNeeded(quake: EarthquakeEvent): Promise<void> {
  if (pushSubscriptions.length === 0) return;
  if (quake.magnitude <= seismicThresholdMag) return;
  if (seismicMaxDistanceKm > 0 && quake.distanceToMenqueKm > seismicMaxDistanceKm) return;
  if (pushedQuakeAlertIds.has(quake.id)) return;
  pushedQuakeAlertIds.add(quake.id);

  const level: AlertLevel =
    quake.magnitude >= 5.5 || quake.tsunamiEvaluation === 'alerta_tsunami'
      ? 'rojo'
      : quake.magnitude >= 4.5 || quake.distanceToMenqueKm <= 150 || quake.tsunamiEvaluation === 'evaluacion_shoa'
        ? 'naranja'
        : 'amarillo';

  const hazard: HazardType = quake.tsunamiEvaluation !== 'sin_peligro' ? 'tsunami' : 'sismo';
  const tsunamiText =
    quake.tsunamiEvaluation === 'alerta_tsunami'
      ? 'Alerta de Tsunami SHOA: evacuar bajo cota 30 m.'
      : quake.tsunamiEvaluation === 'evaluacion_shoa'
        ? 'En evaluación por SHOA.'
        : 'Sin peligro de tsunami.';

  await sendWebPushBatch(pushSubscriptions, {
    title: `SISMO M${quake.magnitude.toFixed(1)} · ${quake.place}`,
    body: `A ${quake.distanceToMenqueKm} km de Menque (Prof. ${quake.depthKm} km). ${tsunamiText}`,
    level,
    hazard,
    sector: `Radio ${quake.distanceToMenqueKm} km de Menque`,
    url: '/?view=sismologia',
    tag: `gird-quake-${quake.id}`,
    issuedAt: quake.time,
  });
}

interface PersistedStore {
  reports: CommunityReport[];
  vulnerable: VulnerableNeighbor[];
  checkins: SafeCheckinRecord[];
  shelters: ShelterRecord[];
  brigadeResources: BrigadeResourceRecord[];
  roadStatuses: RoadCorridorState[];
}

const CORRIDOR_SEED_META: Array<{
  corridorId: string;
  name: string;
  sector: string;
  hazard: 'tsunami' | 'incendio' | 'dual';
  roadType: string;
  lat: number;
  lon: number;
  alternateNote: string;
  keywords: RegExp;
}> = [
  {
    corridorId: 'bn-menque-o14',
    name: 'Menque · Camino Público O-14 (Cuesta Forestal)',
    sector: 'Menque',
    hazard: 'incendio',
    roadType: 'Camino rural bidireccional angosto bajo dosel de pino',
    lat: -36.5094,
    lon: -72.9268,
    alternateNote:
      'Si hay fuego o árbol en cuesta, replegar a pie hacia explanada Sede JJVV Menque o borde costero despejado según viento.',
    keywords: /\b(o-?14|menque|cuesta forestal|camino p[uú]blico menque)\b/i,
  },
  {
    corridorId: 'bn-dichato-costanera',
    name: 'Dichato · Salida Costanera hacia Villa Los Álamos',
    sector: 'Dichato',
    hazard: 'tsunami',
    roadType: 'Eje vehicular crítico en saturación de verano',
    lat: -36.5485,
    lon: -72.9284,
    alternateNote:
      'Abandonar vehículos y usar pasajes peatonales directos hacia ladera Cerro Villa Los Álamos (+46 m).',
    keywords: /\b(dichato|villa los [áa]lamos|daniel vera)\b/i,
  },
  {
    corridorId: 'bn-coliumo-peninsula',
    name: 'Coliumo · Puente y Acceso Caleta / Vegas',
    sector: 'Coliumo',
    hazard: 'dual',
    roadType: 'Istmo bajo expuesto a marejada y congestión única de salida',
    lat: -36.5564,
    lon: -72.9542,
    alternateNote:
      'Evacuar a pie de inmediato hacia meseta Mirador Coliumo (+52 m); no intentar cruzar puente en auto en alerta roja.',
    keywords: /\b(coliumo|vegas de coliumo|los morros|necroch[eé])\b/i,
  },
  {
    corridorId: 'bn-cocholgue-escalas',
    name: 'Cocholguín · Escalas Peatonales y Camino Viejo',
    sector: 'Cocholguín',
    hazard: 'dual',
    roadType: 'Pendiente pronunciada con escalas estrechas e interfaz arbórea',
    lat: -36.5933,
    lon: -72.9735,
    alternateNote:
      'Mantener escalas iluminadas y despejadas de escombros; ruta alternativa por borde sur hacia Tomé Alto.',
    keywords: /\b(cocholgu[éeí]n|cocholgue|camino viejo)\b/i,
  },
  {
    corridorId: 'bn-tome-bellavista',
    name: 'Tomé Centro / Bellavista · Cruce Costanera – El Morro',
    sector: 'Tomé Centro',
    hazard: 'tsunami',
    roadType: 'Nudo vial urbano costero con semáforos vulnerables a corte eléctrico',
    lat: -36.6178,
    lon: -72.9558,
    alternateNote:
      'Subir a pie por calles transversales hacia Hospital de Tomé y Cerro El Santo (+42 m).',
    keywords: /\b(bellavista|el morro|tom[eé]\s+centro|werner|las camelias|almirante latorre)\b/i,
  },
  {
    corridorId: 'bn-punta-parra',
    name: 'Punta de Parra · Acceso Ruta 150 y Quebrada Sur',
    sector: 'Punta de Parra',
    hazard: 'incendio',
    roadType: 'Único acceso vehicular bajo ladera forestal (clave 10-2 Coroney)',
    lat: -36.6574,
    lon: -72.9722,
    alternateNote:
      'Ante cierre de Ruta 150 por humo, concentrar evacuación en Zona Segura Alto Punta de Parra.',
    keywords: /\b(punta de parra|ruta\s*150|coroney|lirqu[eé]n|penco\s*[-–]\s*tom[eé]|concepcion\s*[-–]\s*tome|tom[eé]\s*[-–]\s*penco)\b/i,
  },
];

function buildInitialRoadStatuses(reports: CommunityReport[]): RoadCorridorState[] {
  const now = new Date().toISOString();
  return CORRIDOR_SEED_META.map((meta) => {
    const matchedReport = reports.find(
      (rep) =>
        rep.type === 'via_bloqueada' &&
        rep.status !== 'resuelto' &&
        haversineKm(meta.lat, meta.lon, rep.lat, rep.lon) <= 0.95
    );
    const initialStatus: RoadCorridorStatus = matchedReport
      ? matchedReport.severity === 'rojo' || matchedReport.severity === 'naranja'
        ? 'bloqueada'
        : 'con_restriccion'
      : 'despejada';
    return {
      corridorId: meta.corridorId,
      name: meta.name,
      sector: meta.sector,
      hazard: meta.hazard,
      roadType: meta.roadType,
      lat: meta.lat,
      lon: meta.lon,
      alternateNote: meta.alternateNote,
      status: initialStatus,
      cause: matchedReport ? matchedReport.title : meta.alternateNote,
      source: matchedReport ? 'REPORTE_VECINAL' : 'MONITOREO_LOCAL',
      sourceLabel: matchedReport ? `Reporte · ${matchedReport.reporterName}` : 'Monitoreo Local / CAT Biobío',
      updatedBy: matchedReport ? matchedReport.reporterName : 'Sistema GIRD',
      updatedAt: matchedReport ? matchedReport.updatedAt : now,
      manualOverride: false,
      linkedReportId: matchedReport ? matchedReport.id : null,
    };
  });
}

const SEED_SHELTERS: ShelterRecord[] = [
  {
    id: 'alb-menque-sede',
    name: 'Sede Vecinal & Estanque Menque Alto',
    sector: 'Menque',
    address: 'Camino Público Menque km 4,2 · Cota Alta',
    elevationM: 195,
    capacity: 85,
    occupied: 12,
    status: 'abierto',
    hasWater: true,
    hasGenerator: true,
    accessibleMobility: true,
    urgentNeeds: ['Frazadas térmicas', 'Agua embotellada 20L'],
    notes: 'Punto de reunión principal para Menque Alto y Bajo fuera de zona de tsunami y cortafuego perimetral activo.',
    contactUnit: 'JJ.VV. Menque / Brigada Rural',
    updatedAt: new Date(Date.now() - 1000 * 60 * 35).toISOString(),
  },
  {
    id: 'alb-tome-vicente',
    name: 'Liceo Polivalente Vicente Palacios (Tomé Alto)',
    sector: 'Tomé Centro',
    address: 'Serrano 1250 · Cota segura sobre 48 msnm',
    elevationM: 52,
    capacity: 260,
    occupied: 28,
    status: 'abierto',
    hasWater: true,
    hasGenerator: true,
    accessibleMobility: true,
    urgentNeeds: ['Kits higiene infantil'],
    notes: 'Albergue municipal habilitado para evacuación costera de Tomé Centro y Bellavista; respaldo eléctrico 60 kVA.',
    contactUnit: 'DIDECO / COGRID Tomé',
    updatedAt: new Date(Date.now() - 1000 * 60 * 50).toISOString(),
  },
  {
    id: 'alb-dichato-gimnasio',
    name: 'Gimnasio Municipal & Escuela Dichato Alto',
    sector: 'Dichato',
    address: 'Sector Alto Dichato · Ruta O-14 km 1,5',
    elevationM: 64,
    capacity: 190,
    occupied: 18,
    status: 'abierto',
    hasWater: true,
    hasGenerator: true,
    accessibleMobility: true,
    urgentNeeds: ['Colchonetas extra', 'Enchufes electrodependientes'],
    notes: 'Zona de abastecimiento ZA-02 y atención primaria CESFAM para veraneantes y vecinos del borde costero.',
    contactUnit: 'Posta Dichato / Armada',
    updatedAt: new Date(Date.now() - 1000 * 60 * 42).toISOString(),
  },
  {
    id: 'alb-coliumo-escuela',
    name: 'Escuela Caleta del Medio · Coliumo Alto',
    sector: 'Coliumo',
    address: 'Camino Los Morros s/n · Cota +55 msnm',
    elevationM: 58,
    capacity: 110,
    occupied: 0,
    status: 'preparacion',
    hasWater: true,
    hasGenerator: false,
    accessibleMobility: false,
    urgentNeeds: ['Generador portátil 5 kVA', 'Linternas recargables'],
    notes: 'En apresto preventivo; apertura inmediata ante alerta SHOA o corte de ruta en península de Coliumo.',
    contactUnit: 'Delegación Coliumo',
    updatedAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
  },
  {
    id: 'alb-punta-parra',
    name: 'Centro Comunitario Punta de Parra Alto',
    sector: 'Punta de Parra',
    address: 'Subida Cerro Punta de Parra km 0,8',
    elevationM: 76,
    capacity: 95,
    occupied: 0,
    status: 'preparacion',
    hasWater: true,
    hasGenerator: true,
    accessibleMobility: true,
    urgentNeeds: ['Mascarillas KN95 humo'],
    notes: 'Resguardo rápido frente a incendios de interfaz en Ruta 150 y oleaje costero.',
    contactUnit: '7ª Cía. Bomberos / JJ.VV.',
    updatedAt: new Date(Date.now() - 1000 * 60 * 120).toISOString(),
  },
];

const SEED_BRIGADE_RESOURCES: BrigadeResourceRecord[] = [
  {
    id: 'brg-turno-menque-a',
    code: 'TUR-MEN-A',
    name: 'Turno Alfa · Brigada Vecinal Menque',
    category: 'turno_personal',
    sector: 'Menque',
    leaderOrOperator: 'R. Contreras (Jefe Turno)',
    shiftSchedule: '08:00 – 20:00 h',
    personnelCount: 8,
    fuelOrBatteryPct: 95,
    status: 'en_terreno',
    note: 'Patrullaje preventivo cortafuegos Camino Público km 4 y verificación APR.',
    updatedAt: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
  },
  {
    id: 'brg-veh-4x4',
    code: 'CAM-4X4-01',
    name: 'Camioneta Forestal 4x4 · Estanque 600 L',
    category: 'vehiculo',
    sector: 'Menque / Dichato',
    leaderOrOperator: 'M. Saavedra (Conductor)',
    shiftSchedule: '24h Guardia',
    personnelCount: 3,
    fuelOrBatteryPct: 86,
    status: 'operativo',
    note: 'Equipada con motobomba de alta presión, 4 mangueras 38 mm y VHF.',
    updatedAt: new Date(Date.now() - 1000 * 60 * 40).toISOString(),
  },
  {
    id: 'brg-bomba-02',
    code: 'MB-18HP',
    name: 'Motobomba Portátil Estero Menque',
    category: 'equipo_bomba',
    sector: 'Menque Bajo',
    leaderOrOperator: 'J. Alarcón',
    shiftSchedule: 'Listo despacho',
    personnelCount: 2,
    fuelOrBatteryPct: 92,
    status: 'operativo',
    note: 'Acople Storz 52 mm probado; bencina mezcla lista en bidones certificados.',
    updatedAt: new Date(Date.now() - 1000 * 60 * 60).toISOString(),
  },
  {
    id: 'brg-gen-dichato',
    code: 'GEN-40KVA',
    name: 'Grupo Electrógeno 40 kVA · Electrodependientes',
    category: 'radio_energia',
    sector: 'Dichato',
    leaderOrOperator: 'Equipo Municipal / Salud',
    shiftSchedule: 'Respaldo continuo',
    personnelCount: 2,
    fuelOrBatteryPct: 78,
    status: 'operativo',
    note: 'Autonomía estimada 18 horas para ZA-02 Dichato y repetidor VHF local.',
    updatedAt: new Date(Date.now() - 1000 * 60 * 75).toISOString(),
  },
  {
    id: 'brg-radio-cerro',
    code: 'VHF-RPT-01',
    name: 'Estación Base VHF + Panel Solar Cerro Estanque',
    category: 'radio_energia',
    sector: 'Tomé / Menque',
    leaderOrOperator: 'Red Radial Comunitaria',
    shiftSchedule: 'Canal 146.520 MHz',
    personnelCount: 2,
    fuelOrBatteryPct: 88,
    status: 'operativo',
    note: 'Batería AGM 200 Ah cargando normal por panel fotovoltaico.',
    updatedAt: new Date(Date.now() - 1000 * 60 * 48).toISOString(),
  },
];

const INITIAL_STORE: PersistedStore = {
  reports: [
    {
      id: 'rep-seed-1',
      type: 'via_bloqueada',
      title: 'Rama de pino obstruyendo media calzada en Camino Público Menque',
      description: 'Caída parcial de rama por racha de viento SW km 4 hacia Menque Alto; tránsito lento para vehículos de emergencia.',
      sector: 'Menque Alto',
      lat: -36.5112,
      lon: -72.9218,
      status: 'verificado',
      severity: 'amarillo',
      reporterName: 'Junta de Vecinos Menque',
      createdAt: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
      updatedAt: new Date(Date.now() - 1000 * 60 * 40).toISOString(),
    },
    {
      id: 'rep-seed-2',
      type: 'humo',
      title: 'Fumo blanco acotado por quema agrícola revisada en sector Coliumo Sur',
      description: 'Brigada vecinal verificó columna menor en predio particular; sin propagación hacia matorral.',
      sector: 'Coliumo',
      lat: -36.5642,
      lon: -72.9531,
      status: 'resuelto',
      severity: 'verde',
      reporterName: 'Brigada Comunitaria Coliumo',
      createdAt: new Date(Date.now() - 1000 * 60 * 240).toISOString(),
      updatedAt: new Date(Date.now() - 1000 * 60 * 110).toISOString(),
    },
  ],
  vulnerable: [
    {
      id: 'vuln-seed-1',
      alias: 'Registro Adulto Mayor #M-01 (Consentido)',
      sector: 'Menque Bajo',
      needCategory: 'movilidad_reducida',
      assistanceNote: 'Requiere apoyo de vehículo 4x4 o silla de traslado hacia Sede Vecinal Menque ante sismo/tsunami.',
      lat: -36.5065,
      lon: -72.9318,
      consentLey19628: true,
      assignedBrigade: 'Brigada Vecinal Menque',
      createdAt: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString(),
    },
    {
      id: 'vuln-seed-2',
      alias: 'Registro Electrodependiente #D-04 (Consentido)',
      sector: 'Dichato',
      needCategory: 'oxigeno_dependiente',
      assistanceNote: 'Prioridad de conexión a generador 40 kVA en Zona de Abastecimiento ZA-02 Dichato.',
      lat: -36.5488,
      lon: -72.9295,
      consentLey19628: true,
      assignedBrigade: 'Equipo Salud Municipal Tomé',
      createdAt: new Date(Date.now() - 1000 * 60 * 60 * 72).toISOString(),
    },
  ],
  checkins: [],
  shelters: SEED_SHELTERS,
  brigadeResources: SEED_BRIGADE_RESOURCES,
  roadStatuses: [],
};
INITIAL_STORE.roadStatuses = buildInitialRoadStatuses(INITIAL_STORE.reports);

function normalizeLoadedRoadStatuses(rawList: unknown, reports: CommunityReport[]): RoadCorridorState[] {
  const fallbackList = buildInitialRoadStatuses(reports);
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return fallbackList;
  }
  const byId = new Map<string, Partial<RoadCorridorState>>();
  for (const item of rawList) {
    if (item && typeof item === 'object' && typeof (item as RoadCorridorState).corridorId === 'string') {
      byId.set((item as RoadCorridorState).corridorId, item as Partial<RoadCorridorState>);
    }
  }
  return fallbackList.map((seed) => {
    const saved = byId.get(seed.corridorId);
    if (!saved) return seed;
    const validStatus: RoadCorridorStatus =
      saved.status === 'bloqueada' || saved.status === 'con_restriccion' || saved.status === 'despejada'
        ? saved.status
        : seed.status;
    return {
      ...seed,
      status: validStatus,
      cause: typeof saved.cause === 'string' && saved.cause.trim() ? saved.cause.trim().slice(0, 220) : seed.cause,
      source:
        saved.source === 'SENAPRED' ||
        saved.source === 'CAT_BIOBIO' ||
        saved.source === 'BRIGADA_CORRECCION' ||
        saved.source === 'REPORTE_VECINAL' ||
        saved.source === 'MONITOREO_LOCAL'
          ? saved.source
          : seed.source,
      sourceLabel:
        typeof saved.sourceLabel === 'string' && saved.sourceLabel.trim()
          ? saved.sourceLabel.trim().slice(0, 80)
          : seed.sourceLabel,
      updatedBy:
        typeof saved.updatedBy === 'string' && saved.updatedBy.trim()
          ? saved.updatedBy.trim().slice(0, 60)
          : seed.updatedBy,
      updatedAt: typeof saved.updatedAt === 'string' && saved.updatedAt ? saved.updatedAt : seed.updatedAt,
      manualOverride: Boolean(saved.manualOverride),
      linkedReportId: typeof saved.linkedReportId === 'string' ? saved.linkedReportId : seed.linkedReportId ?? null,
      officialRefUrl: typeof saved.officialRefUrl === 'string' ? saved.officialRefUrl : undefined,
    };
  });
}

function loadStore(): PersistedStore {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8'));
      if (Array.isArray(parsed.reports) && Array.isArray(parsed.vulnerable)) {
        return {
          reports: parsed.reports,
          vulnerable: parsed.vulnerable,
          checkins: Array.isArray(parsed.checkins) ? parsed.checkins : [],
          shelters: Array.isArray(parsed.shelters) && parsed.shelters.length > 0 ? parsed.shelters : SEED_SHELTERS,
          brigadeResources:
            Array.isArray(parsed.brigadeResources) && parsed.brigadeResources.length > 0
              ? parsed.brigadeResources
              : SEED_BRIGADE_RESOURCES,
          roadStatuses: normalizeLoadedRoadStatuses(parsed.roadStatuses, parsed.reports),
        };
      }
    }
  } catch {
    // Fallback to initial store
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(INITIAL_STORE, null, 2));
  return INITIAL_STORE;
}

function saveStore(store: PersistedStore): void {
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2));
}

let store: PersistedStore = loadStore();

// Spatial & Meteorological Helpers
function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

function degToCardinal(deg: number): string {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
  return dirs[Math.round(deg / 22.5) % 16];
}

function wmoWeatherLabel(code: number): string {
  if (code === 0) return 'Despejado';
  if (code <= 3) return 'Parcialmente nublado';
  if (code === 45 || code === 48) return 'Niebla costera (Camanchaca)';
  if (code >= 51 && code <= 57) return 'Llovizna';
  if (code >= 61 && code <= 67) return 'Lluvia';
  if (code >= 80 && code <= 82) return 'Chubascos';
  if (code >= 95) return 'Tormenta eléctrica';
  return 'Nuboso variable';
}

function computeFireWeather(
  temp: number,
  rh: number,
  windKmh: number,
  gustsKmh: number,
  rain7dMm: number
): WeatherTelemetry['fireWeather'] {
  // Simplified Canadian FWI / Chilean 30-30-30 rule adaptation for Pinus radiata / Eucalyptus
  const tempFactor = Math.max(0, (temp - 10) * 1.6);
  const dryFactor = Math.max(0, (75 - rh) * 0.75);
  const windFactor = windKmh * 0.85 + Math.max(0, gustsKmh - windKmh) * 0.35;
  const rainDampening = Math.min(28, rain7dMm * 1.4);
  const rawScore = Math.max(2, Math.min(100, Math.round(tempFactor + dryFactor + windFactor - rainDampening)));
  const fuelMoistureEstimate = Math.max(5, Math.min(45, Math.round((rh * 0.32 + Math.min(20, rain7dMm) * 0.5) * 10) / 10));

  const crossRuleTriggered = windKmh > 40 && rh < 30 && temp > 30;

  let riskLevel: AlertLevel = 'verde';
  let riskLabel = 'Bajo';
  if (crossRuleTriggered || rawScore >= 72) {
    riskLevel = 'rojo';
    riskLabel = 'Extremo (Regla Crítica 30-30-40)';
  } else if (rawScore >= 52 || (rh < 35 && windKmh > 28)) {
    riskLevel = 'naranja';
    riskLabel = 'Alto · Alerta IUF';
  } else if (rawScore >= 32 || rh < 45) {
    riskLevel = 'amarillo';
    riskLabel = 'Moderado · Precaución';
  }

  const crossRuleMessage = crossRuleTriggered
    ? `ALERTA CRUZADA ACTIVA: Viento ${windKmh} km/h (>40), Humedad ${rh}% (<30%) y Temp ${temp}°C (>30°C) — RIESGO EXTREMO DE INCENDIO.`
    : `Regla 30-30-40 no activada simultáneamente (Temp ${temp}°C · HR ${rh}% · Viento ${windKmh} km/h). Mantener cortafuegos limpios.`;

  return {
    fwiScore: rawScore,
    fuelMoistureEstimate,
    riskLevel,
    riskLabel,
    crossRuleTriggered,
    crossRuleMessage,
    rain7dMm: Math.round(rain7dMm * 10) / 10,
  };
}

// Live Caches with Soft Fallback
const weatherCache: Record<'menque' | 'tome', WeatherTelemetry | null> = {
  menque: null,
  tome: null,
};
let earthquakeCache: EarthquakeEvent[] = [];
let earthquakeLastUpdated = new Date(0).toISOString();
let earthquakeIsFallback = false;
let syncIntervalMinutes: 15 | 30 = 15;
let seismicThresholdMag: SeismicThresholdMag = 4;
let seismicMaxDistanceKm: SeismicMaxDistanceKm = 0;

function getSyncIntervalMs(): number {
  return syncIntervalMinutes * 60 * 1000;
}

function loadDiskCache() {
  try {
    if (fs.existsSync(CACHE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf-8'));
      if (parsed.weather?.menque) weatherCache.menque = { ...parsed.weather.menque, isCachedFallback: true };
      if (parsed.weather?.tome) weatherCache.tome = { ...parsed.weather.tome, isCachedFallback: true };
      if (Array.isArray(parsed.earthquakes)) earthquakeCache = parsed.earthquakes;
      if (parsed.earthquakeLastUpdated) earthquakeLastUpdated = parsed.earthquakeLastUpdated;
      if (parsed.syncIntervalMinutes === 30 || parsed.syncIntervalMinutes === 15) {
        syncIntervalMinutes = parsed.syncIntervalMinutes;
      }
      if (parsed.seismicThresholdMag === 3 || parsed.seismicThresholdMag === 4 || parsed.seismicThresholdMag === 5) {
        seismicThresholdMag = parsed.seismicThresholdMag;
      }
      if (
        parsed.seismicMaxDistanceKm === 0 ||
        parsed.seismicMaxDistanceKm === 150 ||
        parsed.seismicMaxDistanceKm === 250 ||
        parsed.seismicMaxDistanceKm === 400
      ) {
        seismicMaxDistanceKm = parsed.seismicMaxDistanceKm;
      }
    }
  } catch {
    // Ignore corrupted cache
  }
}
loadDiskCache();

function saveDiskCache() {
  try {
    fs.writeFileSync(
      CACHE_PATH,
      JSON.stringify({
        weather: weatherCache,
        earthquakes: earthquakeCache,
        earthquakeLastUpdated,
        syncIntervalMinutes,
        seismicThresholdMag,
        seismicMaxDistanceKm,
      })
    );
  } catch {
    // Ignore disk write issues
  }
}

const gpsWeatherCache = new Map<string, { data: WeatherTelemetry; fetchedAtMs: number }>();
const gpsLocationLabelCache = new Map<string, string>();
const GPS_WEATHER_TTL_MS = 45_000;

async function resolveGpsLocationName(lat: number, lon: number): Promise<string> {
  let closestLocal: { name: string; km: number } | null = null;
  for (const s of KNOWN_LOCAL_WEATHER_SECTORS) {
    const km = haversineKm(lat, lon, s.lat, s.lon);
    if (!closestLocal || km < closestLocal.km) {
      closestLocal = { name: s.name, km };
    }
  }
  if (closestLocal && closestLocal.km <= 3.5) {
    return `GPS · ${closestLocal.name}`;
  }

  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  const cachedLabel = gpsLocationLabelCache.get(key);
  if (cachedLabel) return cachedLabel;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2200);
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat.toFixed(5))}&lon=${encodeURIComponent(lon.toFixed(5))}&zoom=14&accept-language=es`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'GIRD-Tome-Menque/1.0',
        Accept: 'application/json',
      },
    });
    clearTimeout(timeout);
    if (res.ok) {
      const json = (await res.json()) as {
        name?: string;
        address?: {
          neighbourhood?: string;
          suburb?: string;
          village?: string;
          town?: string;
          city?: string;
          municipality?: string;
          state?: string;
        };
      };
      const addr = json.address || {};
      const primary =
        addr.neighbourhood ||
        addr.suburb ||
        addr.village ||
        addr.town ||
        addr.city ||
        json.name ||
        '';
      const secondary = addr.municipality || addr.city || addr.state || '';
      const rawParts = [primary, secondary && secondary !== primary ? secondary : '']
        .filter(Boolean)
        .map((p) => stripHtmlToText(String(p)))
        .filter(Boolean);
      if (rawParts.length > 0) {
        const label = `GPS · ${rawParts.join(', ').slice(0, 60)}`;
        if (gpsLocationLabelCache.size > 80) gpsLocationLabelCache.clear();
        gpsLocationLabelCache.set(key, label);
        return label;
      }
    }
  } catch {
    // Soft fallback to local coordinate label
  }

  if (closestLocal && closestLocal.km <= 25) {
    return `GPS · Cerca de ${closestLocal.name}`;
  }
  return `GPS (${lat.toFixed(3)}, ${lon.toFixed(3)})`;
}

async function fetchOpenMeteoByCoords(
  locId: WeatherLocationId,
  coords: { lat: number; lon: number; elevationM?: number; name: string },
  forceRefresh = false
): Promise<WeatherTelemetry> {
  const gpsCacheKey = `${coords.lat.toFixed(3)},${coords.lon.toFixed(3)}`;
  if (locId === 'gps' && !forceRefresh) {
    const cached = gpsWeatherCache.get(gpsCacheKey);
    if (cached && Date.now() - cached.fetchedAtMs < GPS_WEATHER_TTL_MS) {
      return { ...cached.data, locationName: coords.name };
    }
  }

  const elevationParam =
    typeof coords.elevationM === 'number' ? `&elevation=${coords.elevationM}` : '';
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat.toFixed(5)}&longitude=${coords.lon.toFixed(5)}${elevationParam}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,dew_point_2m,precipitation,weather_code,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,visibility` +
    `&hourly=temperature_2m,relative_humidity_2m,precipitation_probability,wind_speed_10m,wind_gusts_10m,wind_direction_10m,uv_index` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,uv_index_max` +
    `&past_days=7&forecast_days=7&timezone=auto`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
    const data = await res.json();

    const c = data.current;
    // Past 7 days rain are the first 7 elements of daily.precipitation_sum (indices 0..6)
    const dailyTimes: string[] = data.daily?.time || [];
    const dailyPrecip: number[] = data.daily?.precipitation_sum || [];
    const rain7dMm = dailyPrecip.slice(0, 7).reduce((acc, v) => acc + (Number(v) || 0), 0);

    // Find today's index in daily (index 7 when past_days=7)
    const todayStartIdx = Math.min(7, Math.max(0, dailyTimes.length - 7));

    // Current hour slice in Chile local time for past 24h + next 48h
    const hourlyTimes: string[] = data.hourly?.time || [];
    const chileNowParts = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'America/Santiago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
    })
      .format(new Date())
      .replace(' ', 'T')
      .slice(0, 13);
    let startHourIdx = hourlyTimes.findIndex((t) => t >= chileNowParts);
    if (startHourIdx < 0) startHourIdx = Math.max(0, hourlyTimes.length - 48);

    const pastStartIdx = Math.max(0, startHourIdx - 23);
    const hourlyPast24h = hourlyTimes.slice(pastStartIdx, startHourIdx + 1).map((t, i) => {
      const idx = pastStartIdx + i;
      return {
        time: t,
        temp: Number(data.hourly.temperature_2m?.[idx] ?? 0),
        humidity: Number(data.hourly.relative_humidity_2m?.[idx] ?? 0),
        windSpeed: Number(data.hourly.wind_speed_10m?.[idx] ?? 0),
        precipProb: Number(data.hourly.precipitation_probability?.[idx] ?? 0),
      };
    });

    const hourly = hourlyTimes.slice(startHourIdx, startHourIdx + 48).map((t, i) => {
      const idx = startHourIdx + i;
      const wDir = Number(data.hourly.wind_direction_10m?.[idx] ?? c.wind_direction_10m ?? 225);
      return {
        time: t,
        temp: Number(data.hourly.temperature_2m?.[idx] ?? 0),
        humidity: Number(data.hourly.relative_humidity_2m?.[idx] ?? 0),
        windSpeed: Number(data.hourly.wind_speed_10m?.[idx] ?? 0),
        windGusts: Number(data.hourly.wind_gusts_10m?.[idx] ?? 0),
        windDirection: wDir,
        windCardinal: degToCardinal(wDir),
        uvIndex: Number(data.hourly.uv_index?.[idx] ?? 0),
        precipProb: Number(data.hourly.precipitation_probability?.[idx] ?? 0),
      };
    });

    const daily = dailyTimes.slice(todayStartIdx, todayStartIdx + 7).map((d, i) => {
      const idx = todayStartIdx + i;
      return {
        date: d,
        tempMax: Number(data.daily.temperature_2m_max?.[idx] ?? 0),
        tempMin: Number(data.daily.temperature_2m_min?.[idx] ?? 0),
        windMax: Number(data.daily.wind_speed_10m_max?.[idx] ?? 0),
        uvMax: Number(data.daily.uv_index_max?.[idx] ?? 0),
        precipSum: Number(data.daily.precipitation_sum?.[idx] ?? 0),
        precipProbMax: Number(data.daily.precipitation_probability_max?.[idx] ?? 0),
      };
    });

    const temp = Number(c.temperature_2m ?? 16);
    const rh = Number(c.relative_humidity_2m ?? 60);
    const windSpeed = Number(c.wind_speed_10m ?? 15);
    const gusts = Number(c.wind_gusts_10m ?? windSpeed);

    const telemetry: WeatherTelemetry = {
      locationId: locId,
      locationName: coords.name,
      lat: coords.lat,
      lon: coords.lon,
      current: {
        temperature: temp,
        apparentTemperature: Number(c.apparent_temperature ?? temp),
        humidity: rh,
        dewPoint: Number(c.dew_point_2m ?? 10),
        windSpeed,
        windDirection: Number(c.wind_direction_10m ?? 225),
        windCardinal: degToCardinal(Number(c.wind_direction_10m ?? 225)),
        windGusts: gusts,
        pressure: Number(c.surface_pressure ?? 1015),
        precipitation: Number(c.precipitation ?? 0),
        precipitationProb: hourly[0]?.precipProb ?? 0,
        uvIndex: Number(c.uv_index ?? 0),
        visibilityMeters: Number(c.visibility ?? 15000),
        weatherCode: Number(c.weather_code ?? 0),
        weatherLabel: wmoWeatherLabel(Number(c.weather_code ?? 0)),
      },
      fireWeather: computeFireWeather(temp, rh, windSpeed, gusts, rain7dMm),
      hourlyPast24h,
      hourly,
      daily,
      lastUpdated: new Date().toISOString(),
      isCachedFallback: false,
      sourceNote:
        locId === 'gps'
          ? 'Open-Meteo Live · Coordenadas GPS en tiempo real'
          : 'Open-Meteo Live (Modelo ICON/GFS calibrado para Biobío)',
    };

    if (locId === 'menque' || locId === 'tome') {
      weatherCache[locId] = telemetry;
      saveDiskCache();
    } else {
      if (gpsWeatherCache.size > 40) gpsWeatherCache.clear();
      gpsWeatherCache.set(gpsCacheKey, { data: telemetry, fetchedAtMs: Date.now() });
    }
    return telemetry;
  } catch {
    if ((locId === 'menque' || locId === 'tome') && weatherCache[locId]) {
      return { ...weatherCache[locId]!, isCachedFallback: true };
    }
    if (locId === 'gps') {
      const cached = gpsWeatherCache.get(gpsCacheKey);
      if (cached) {
        return { ...cached.data, locationName: coords.name, isCachedFallback: true };
      }
      if (weatherCache.menque) {
        return {
          ...weatherCache.menque,
          locationId: 'gps',
          locationName: coords.name,
          lat: coords.lat,
          lon: coords.lon,
          isCachedFallback: true,
        };
      }
    }
    const nowMs = Date.now();
    const fallbackPast24h = Array.from({ length: 24 }, (_, idx) => {
      const ts = new Date(nowMs - (23 - idx) * 3600_000);
      const hr = Number(
        new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santiago', hour: '2-digit' }).format(ts)
      );
      const localIso = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'America/Santiago',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
        .format(ts)
        .replace(' ', 'T');
      const diurnal = Math.sin(((hr - 9) / 24) * Math.PI * 2);
      const tempVal = Number((16.5 + diurnal * 4.8).toFixed(1));
      const humVal = Math.max(25, Math.min(92, Math.round(66 - diurnal * 18)));
      return {
        time: localIso,
        temp: tempVal,
        humidity: humVal,
        windSpeed: Math.round(16 + Math.max(0, diurnal) * 9),
        precipProb: 10,
      };
    });

    // Deterministic baseline if offline on very first cold boot
    const fallback: WeatherTelemetry = {
      locationId: locId,
      locationName: coords.name,
      lat: coords.lat,
      lon: coords.lon,
      current: {
        temperature: 18.4,
        apparentTemperature: 17.8,
        humidity: 58,
        dewPoint: 10.1,
        windSpeed: 22.5,
        windDirection: 225,
        windCardinal: 'SO',
        windGusts: 34.0,
        pressure: 1016,
        precipitation: 0,
        precipitationProb: 10,
        uvIndex: 7.4,
        visibilityMeters: 16000,
        weatherCode: 1,
        weatherLabel: 'Parcialmente nublado (Caché offline)',
      },
      fireWeather: computeFireWeather(18.4, 58, 22.5, 34.0, 4.2),
      hourlyPast24h: fallbackPast24h,
      hourly: [],
      daily: [],
      lastUpdated: new Date().toISOString(),
      isCachedFallback: true,
      sourceNote: 'Respaldo local offline (sin conectividad a Open-Meteo)',
    };
    if (locId === 'menque' || locId === 'tome') {
      weatherCache[locId] = fallback;
    }
    return fallback;
  }
}

async function fetchOpenMeteo(locId: 'menque' | 'tome'): Promise<WeatherTelemetry> {
  const coords = locId === 'menque' ? MENQUE_COORDS : TOME_COORDS;
  return fetchOpenMeteoByCoords(locId, coords, true);
}

async function fetchGpsWeather(
  lat: number,
  lon: number,
  forceRefresh = false
): Promise<WeatherTelemetry> {
  const name = await resolveGpsLocationName(lat, lon);
  return fetchOpenMeteoByCoords('gps', { lat, lon, name }, forceRefresh);
}

function normalizeEmscRegionEs(raw: string): string {
  const upper = raw.trim().toUpperCase();
  if (upper.includes('OFFSHORE BIO-BIO') || upper.includes('OFFSHORE BIOBIO')) {
    return 'Frente a costa Región del Biobío, Chile';
  }
  if (upper.includes('BIO-BIO') || upper.includes('BIOBIO')) {
    return 'Región del Biobío, Chile';
  }
  if (upper.includes('OFFSHORE MAULE')) return 'Frente a costa Región del Maule, Chile';
  if (upper.includes('MAULE')) return 'Región del Maule, Chile';
  if (upper.includes('OFFSHORE ARAUCANIA')) return 'Frente a costa Región de La Araucanía, Chile';
  if (upper.includes('ARAUCANIA')) return 'Región de La Araucanía, Chile';
  if (upper.includes("O'HIGGINS") || upper.includes('OHIGGINS')) return "Región de O'Higgins, Chile";
  if (upper.includes('VALPARAISO')) return 'Región de Valparaíso, Chile';
  if (upper.includes('METROPOLITANA') || upper.includes('SANTIAGO')) return 'Región Metropolitana, Chile';
  return raw.trim();
}

async function fetchUpstreamEarthquakes(): Promise<{
  fetchedAny: boolean;
  events: EarthquakeEvent[];
}> {
  const events: EarthquakeEvent[] = [];
  let fetchedAny = false;

  const isDuplicateEvent = (lat: number, lon: number, mag: number, timeMs: number) =>
    events.some(
      (e) =>
        Math.abs(new Date(e.time).getTime() - timeMs) < 1000 * 60 * 5 &&
        Math.abs(e.magnitude - mag) < 0.6 &&
        haversineKm(e.lat, e.lon, lat, lon) < 65
    );

  const startDate = new Date(Date.now() - 1000 * 60 * 60 * 24 * 14).toISOString().slice(0, 10);
  const usgsUrl = `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${startDate}&minlatitude=-45&maxlatitude=-17&minlongitude=-78&maxlongitude=-66&minmagnitude=2.5&orderby=time&limit=25`;
  const emscBiobioUrl =
    'https://www.seismicportal.eu/fdsnws/event/1/query?format=json&minlat=-39.5&maxlat=-34.0&minlon=-76.0&maxlon=-70.5&minmag=2.0&limit=25';
  const csnUrl = 'https://api.xor.cl/sismo/recent';

  const fetchWithTimeout = async (url: string, timeoutMs = 7000) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json', 'User-Agent': 'GIRD-Tome-Menque/1.0' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timeout);
    }
  };

  const [csnRes, emscRes, usgsRes] = await Promise.allSettled([
    fetchWithTimeout(csnUrl, 6500),
    fetchWithTimeout(emscBiobioUrl, 6500),
    fetchWithTimeout(usgsUrl, 7000),
  ]);

  // 1. Official CSN (sismologia.cl via api.xor.cl) — primary Chilean catalog with exact coordinates & Spanish geo references
  if (csnRes.status === 'fulfilled' && Array.isArray(csnRes.value?.events)) {
    fetchedAny = true;
    for (const item of csnRes.value.events.slice(0, 40)) {
      const lat = Number(item.latitude);
      const lon = Number(item.longitude);
      const mag = Number(item.magnitude?.value);
      const depth = Number(item.depth);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(mag)) continue;

      const utcStr = typeof item.utc_date === 'string' ? item.utc_date.trim().replace(' ', 'T') + 'Z' : '';
      const parsedTime = utcStr ? new Date(utcStr) : new Date(String(item.local_date || '').replace(' ', 'T') + '-03:00');
      if (Number.isNaN(parsedTime.getTime())) continue;

      if (!isDuplicateEvent(lat, lon, mag, parsedTime.getTime())) {
        const dist = haversineKm(lat, lon, MENQUE_COORDS.lat, MENQUE_COORDS.lon);
        const tsunamiEvaluation: EarthquakeEvent['tsunamiEvaluation'] =
          mag >= 7.5 && depth < 70 && lon < -71
            ? 'alerta_tsunami'
            : mag >= 6.5 && depth < 70 && lon < -71
              ? 'evaluacion_shoa'
              : 'sin_peligro';
        events.push({
          id: `csn-${item.id || parsedTime.getTime()}`,
          magnitude: Math.round(mag * 10) / 10,
          depthKm: Number.isFinite(depth) ? Math.round(depth * 10) / 10 : 30,
          place: String(item.geo_reference || 'Chile (CSN)'),
          lat,
          lon,
          time: parsedTime.toISOString(),
          distanceToMenqueKm: dist,
          tsunamiEvaluation,
          source: 'CSN',
        });
      }
    }
  }

  // 2. EMSC FDSNWS focused on Biobío / Ñuble / Maule / Araucanía (captures local offshore M2.0+ Biobío events)
  if (emscRes.status === 'fulfilled' && Array.isArray(emscRes.value?.features)) {
    fetchedAny = true;
    for (const feat of emscRes.value.features) {
      const props = feat.properties || {};
      const coords = feat.geometry?.coordinates || [];
      const lon = Number(props.lon ?? coords[0]);
      const lat = Number(props.lat ?? coords[1]);
      const depth = Math.abs(Number(props.depth ?? coords[2] ?? 25));
      const mag = Number(props.mag);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(mag)) continue;
      const parsedTime = new Date(String(props.time || ''));
      if (Number.isNaN(parsedTime.getTime())) continue;

      if (!isDuplicateEvent(lat, lon, mag, parsedTime.getTime())) {
        const dist = haversineKm(lat, lon, MENQUE_COORDS.lat, MENQUE_COORDS.lon);
        const tsunamiEvaluation: EarthquakeEvent['tsunamiEvaluation'] =
          mag >= 7.5 && depth < 70 && lon < -71
            ? 'alerta_tsunami'
            : mag >= 6.5 && depth < 70 && lon < -71
              ? 'evaluacion_shoa'
              : 'sin_peligro';
        const authLabel = typeof props.auth === 'string' && props.auth.toUpperCase() === 'CSN' ? 'CSN / EMSC' : 'EMSC';
        events.push({
          id: `emsc-${feat.id || parsedTime.getTime()}`,
          magnitude: Math.round(mag * 10) / 10,
          depthKm: Number.isFinite(depth) ? Math.round(depth * 10) / 10 : 25,
          place: normalizeEmscRegionEs(String(props.flynn_region || 'Región del Biobío, Chile')),
          lat,
          lon,
          time: parsedTime.toISOString(),
          distanceToMenqueKm: dist,
          tsunamiEvaluation,
          source: authLabel,
        });
      }
    }
  }

  // 3. USGS FDSNWS Chile bounding box
  if (usgsRes.status === 'fulfilled' && Array.isArray(usgsRes.value?.features)) {
    fetchedAny = true;
    for (const feat of usgsRes.value.features) {
      const [lon, lat, depth] = feat.geometry?.coordinates || [0, 0, 10];
      const mag = Number(feat.properties?.mag ?? 0);
      const timeMs = Number(feat.properties?.time || Date.now());
      if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon)) || !Number.isFinite(mag)) continue;

      if (!isDuplicateEvent(Number(lat), Number(lon), mag, timeMs)) {
        const dist = haversineKm(Number(lat), Number(lon), MENQUE_COORDS.lat, MENQUE_COORDS.lon);
        const tsunamiEvaluation: EarthquakeEvent['tsunamiEvaluation'] =
          mag >= 7.5 && depth < 70 && lon < -71
            ? 'alerta_tsunami'
            : mag >= 6.5 && depth < 70 && lon < -71
              ? 'evaluacion_shoa'
              : 'sin_peligro';
        events.push({
          id: String(feat.id),
          magnitude: Math.round(mag * 10) / 10,
          depthKm: Math.round(Number(depth) * 10) / 10,
          place: String(feat.properties?.place || 'Chile'),
          lat: Number(lat),
          lon: Number(lon),
          time: new Date(timeMs).toISOString(),
          distanceToMenqueKm: dist,
          tsunamiEvaluation,
          source: 'USGS',
        });
      }
    }
  }

  if (fetchedAny && events.length > 0) {
    events.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
  }

  return { fetchedAny, events };
}

async function fetchEarthquakes(
  forceRefresh = false
): Promise<{ events: EarthquakeEvent[]; lastUpdated: string; isFallback: boolean }> {
  if (!forceRefresh && earthquakeCache.length > 0 && earthquakeLastUpdated) {
    const cacheAgeMs = Date.now() - new Date(earthquakeLastUpdated).getTime();
    if (Number.isFinite(cacheAgeMs) && cacheAgeMs >= 0 && cacheAgeMs < getSyncIntervalMs()) {
      return {
        events: earthquakeCache,
        lastUpdated: earthquakeLastUpdated,
        isFallback: earthquakeIsFallback,
      };
    }
  }

  const { fetchedAny, events } = await fetchUpstreamEarthquakes();

  if (fetchedAny && events.length > 0) {
    earthquakeCache = events.slice(0, 45);
    earthquakeLastUpdated = new Date().toISOString();
    earthquakeIsFallback = false;
    saveDiskCache();
  } else if (earthquakeCache.length > 0) {
    earthquakeIsFallback = true;
  }

  return {
    events: earthquakeCache,
    lastUpdated: earthquakeLastUpdated,
    isFallback: earthquakeIsFallback,
  };
}

function getVolcanoesStatus(windDirDeg: number): VolcanoStatus[] {
  const windToWest = windDirDeg >= 45 && windDirDeg <= 135;
  const now = new Date().toISOString();
  return [
    {
      id: 'nevados-chillan',
      name: 'Complejo Volcánico Nevados de Chillán',
      region: 'Región de Ñuble (límite Biobío)',
      distanceToTomeKm: 132,
      elevationM: 3212,
      eavLevel: 3,
      eavLabel: 'EAV 3 · Erupción Menor',
      alertLevel: 'naranja',
      senapredAlertLabel: 'Alerta Amarilla SENAPRED · Seguimiento REAV',
      sernageominNote:
        'Nivel Técnico EAV 3 (SERNAGEOMIN RNVV): erupción menor acotada al cráter activo, con episodios explosivos, columnas de emisión y reportes REAV continuos.',
      ashRiskBiobio: windToWest
        ? 'Viento del Este activo: trayectoria potencial de ceniza fina hacia valle central y costa del Biobío (Tomé–Menque).'
        : 'Viento predominante Oeste/SW: dispersión de pluma hacia Cordillera / sector oriental.',
      lat: -36.868,
      lon: -71.377,
      updatedAt: now,
    },
    {
      id: 'antuco',
      name: 'Volcán Antuco',
      region: 'Región del Biobío',
      distanceToTomeKm: 155,
      elevationM: 2979,
      eavLevel: 0,
      eavLabel: 'EAV 0 · Estado Base',
      alertLevel: 'verde',
      senapredAlertLabel: 'Sin alerta territorial SENAPRED',
      sernageominNote:
        'Nivel Técnico EAV 0 (SERNAGEOMIN RNVV): comportamiento sísmico y superficial en línea base habitual, bajo vigilancia instrumental 24/7.',
      ashRiskBiobio: 'Sin emisión de ceniza ni afectación prevista para Tomé–Menque.',
      lat: -37.406,
      lon: -71.349,
      updatedAt: now,
    },
    {
      id: 'copahue',
      name: 'Volcán Copahue',
      region: 'Región del Biobío (Alto Biobío)',
      distanceToTomeKm: 182,
      elevationM: 2997,
      eavLevel: 0,
      eavLabel: 'EAV 0 · Estado Base',
      alertLevel: 'verde',
      senapredAlertLabel: 'Sin alerta territorial SENAPRED',
      sernageominNote:
        'Nivel Técnico EAV 0 (SERNAGEOMIN RNVV): por debajo del umbral de alerta activa; monitoreo instrumental OVDAS permanente.',
      ashRiskBiobio: windToWest
        ? 'Sin emisiones activas; solo pulsos mayores con viento Este alcanzarían el valle del Biobío.'
        : 'Dispersión normal hacia cordillera; sin impacto en costa de Tomé.',
      lat: -37.856,
      lon: -71.183,
      updatedAt: now,
    },
    {
      id: 'laguna-del-maule',
      name: 'Complejo Volcánico Laguna del Maule',
      region: 'Región del Maule',
      distanceToTomeKm: 215,
      elevationM: 3092,
      eavLevel: 1,
      eavLabel: 'EAV 1 · Inestabilidad Menor',
      alertLevel: 'amarillo',
      senapredAlertLabel: 'Vigilancia instrumental reforzada',
      sernageominNote:
        'Nivel Técnico EAV 1 (SERNAGEOMIN RNVV): variaciones menores por sobre la línea base en deformación cortical y sismicidad volcano-tectónica.',
      ashRiskBiobio: 'Distancia > 210 km al NE; sin riesgo de caída de ceniza en Tomé–Menque.',
      lat: -36.02,
      lon: -70.58,
      updatedAt: now,
    },
    {
      id: 'planchon-peteroa',
      name: 'Complejo Volcánico Planchón-Peteroa',
      region: 'Región del Maule',
      distanceToTomeKm: 260,
      elevationM: 4107,
      eavLevel: 1,
      eavLabel: 'EAV 1 · Inestabilidad Menor',
      alertLevel: 'amarillo',
      senapredAlertLabel: 'Vigilancia sistema hidrotermal',
      sernageominNote:
        'Nivel Técnico EAV 1 (SERNAGEOMIN RNVV): fluctuaciones habituales en su sistema hidrotermal y sismicidad de fondo baja sin alertamiento mayor.',
      ashRiskBiobio: 'Sin afectación prevista para Tomé–Menque.',
      lat: -35.24,
      lon: -70.57,
      updatedAt: now,
    },
    {
      id: 'llaima',
      name: 'Volcán Llaima',
      region: 'Región de La Araucanía',
      distanceToTomeKm: 268,
      elevationM: 3125,
      eavLevel: 0,
      eavLabel: 'EAV 0 · Estado Base',
      alertLevel: 'verde',
      senapredAlertLabel: 'Sin alerta territorial SENAPRED',
      sernageominNote:
        'Nivel Técnico EAV 0 (SERNAGEOMIN RNVV): parámetros instrumentales estables en estado base dentro de la red prioritaria RNVV.',
      ashRiskBiobio: 'Sin riesgo actual de caída de ceniza en Tomé–Menque.',
      lat: -38.692,
      lon: -71.729,
      updatedAt: now,
    },
    {
      id: 'villarrica',
      name: 'Volcán Villarrica (Ruka Pillán)',
      region: 'Araucanía / Los Ríos',
      distanceToTomeKm: 335,
      elevationM: 2847,
      eavLevel: 1,
      eavLabel: 'EAV 1 · Inestabilidad Menor',
      alertLevel: 'amarillo',
      senapredAlertLabel: 'Alerta Amarilla SENAPRED · Radio cráter',
      sernageominNote:
        'Nivel Técnico EAV 1 (SERNAGEOMIN RNVV): inestabilidad menor con desgasificación y lago de lava superficial; monitoreo directo en cráter.',
      ashRiskBiobio: 'Afectación acotada a entorno volcánico (<15 km); sin impacto previsto en Tomé.',
      lat: -39.42,
      lon: -71.939,
      updatedAt: now,
    },
    {
      id: 'calbuco',
      name: 'Volcán Calbuco',
      region: 'Región de Los Lagos',
      distanceToTomeKm: 525,
      elevationM: 2015,
      eavLevel: 0,
      eavLabel: 'EAV 0 · Estado Base',
      alertLevel: 'verde',
      senapredAlertLabel: 'Sin alerta territorial SENAPRED',
      sernageominNote:
        'Nivel Técnico EAV 0 (SERNAGEOMIN RNVV): monitoreo instrumental estable en reposo habitual.',
      ashRiskBiobio: 'Distancia > 500 km; solo erupciones mayores con viento Sur transportarían traza fina.',
      lat: -41.33,
      lon: -72.618,
      updatedAt: now,
    },
  ];
}

// --- Real-Time Official Feeds: SENAPRED (AppSync Biobío) & CAT Biobío / TransporteInforma Biobío ---
const SENAPRED_COGNITO_IDENTITY_POOL_ID = 'us-east-1:17c696bc-53e1-49a2-991f-f1b65f752fda';
const SENAPRED_APPSYNC_HOST = 'rz2uv7ifxbgflh2bqmp6kmh4le.appsync-api.us-east-1.amazonaws.com';
const SENAPRED_BIOBIO_REGION_ID = 'b979c493-82fd-4a50-9300-6de753b87b7b';
const SENAPRED_NUBLE_REGION_ID = '55fdac71-9f5c-4f77-93fe-141f8a042369';

const ALLOWED_OFFICIAL_URL_HOSTS = new Set([
  'senapred.cl',
  'www.senapred.cl',
  'senapred.gob.cl',
  'biobio.transporteinforma.cl',
  'www.transporteinforma.cl',
  'sernageomin.cl',
  'rnvv.sernageomin.cl',
  'shoa.cl',
  'www.shoa.cl',
  'conaf.cl',
  'www.conaf.cl',
  'meteochile.gob.cl',
]);

function sanitizeOfficialUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return undefined;
    if (!ALLOWED_OFFICIAL_URL_HOSTS.has(parsed.hostname.toLowerCase())) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function stripHtmlToText(raw: string): string {
  return raw
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/p>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&aacute;/gi, 'á')
    .replace(/&eacute;/gi, 'é')
    .replace(/&iacute;/gi, 'í')
    .replace(/&oacute;/gi, 'ó')
    .replace(/&uacute;/gi, 'ú')
    .replace(/&ntilde;/gi, 'ñ')
    .replace(/&Aacute;/gi, 'Á')
    .replace(/&Eacute;/gi, 'É')
    .replace(/&Iacute;/gi, 'Í')
    .replace(/&Oacute;/gi, 'Ó')
    .replace(/&Uacute;/gi, 'Ú')
    .replace(/&Ntilde;/gi, 'Ñ')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n >= 32 && n <= 65535 ? String.fromCharCode(n) : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function parseSpanishDateEs(dateStr: string): string {
  const months: Record<string, number> = {
    enero: 0,
    febrero: 1,
    marzo: 2,
    abril: 3,
    mayo: 4,
    junio: 5,
    julio: 6,
    agosto: 7,
    septiembre: 8,
    setiembre: 8,
    octubre: 9,
    noviembre: 10,
    diciembre: 11,
  };
  const m = dateStr.toLowerCase().match(/(\d{1,2})\s+de\s+([a-záéíóú]+)\s+de\s+(\d{4})/);
  if (m) {
    const day = Number(m[1]);
    const month = months[m[2]];
    const year = Number(m[3]);
    if (Number.isFinite(day) && month !== undefined && Number.isFinite(year)) {
      return new Date(Date.UTC(year, month, day, 15, 0, 0)).toISOString();
    }
  }
  return new Date().toISOString();
}

function inferRoadStatusFromText(text: string): RoadCorridorStatus | undefined {
  const norm = text.toLowerCase();
  if (
    /\b(habilitad[ao]|despejad[ao]|reabiert[ao]|retorna al tr[áa]nsito habitual|normalizad[ao]|tr[áa]nsito normal)\b/.test(
      norm
    )
  ) {
    return 'despejada';
  }
  if (
    /\b(corte de ruta|ruta cortada|tr[áa]nsito suspendido|suspende el tr[áa]nsito|suspender[áa] el tr[áa]nsito|camino bloqueado|v[íi]a bloqueada|cierre total|derrumbe|socav[oó]n|evac[úu]e)\b/.test(
      norm
    )
  ) {
    return 'bloqueada';
  }
  if (
    /\b(restricci[oó]n|desv[íi]o|una pista|media calzada|trabajos|tr[áa]nsito lento|precauci[oó]n|congesti[oó]n|humo denso)\b/.test(
      norm
    )
  ) {
    return 'con_restriccion';
  }
  return undefined;
}

function matchTomeCorridorFromText(text: string): { corridorId: string; affectsTomeCorridor: boolean } | null {
  for (const meta of CORRIDOR_SEED_META) {
    if (meta.keywords.test(text)) {
      return { corridorId: meta.corridorId, affectsTomeCorridor: true };
    }
  }
  return null;
}

interface SenapredCreds {
  accessKeyId: string;
  secretKey: string;
  sessionToken: string;
  expiresAtMs: number;
}
let cachedSenapredCreds: SenapredCreds | null = null;

async function getSenapredCognitoCreds(): Promise<SenapredCreds> {
  if (cachedSenapredCreds && Date.now() < cachedSenapredCreds.expiresAtMs - 5 * 60_000) {
    return cachedSenapredCreds;
  }
  const fetchJson = async (target: string, bodyObj: Record<string, unknown>) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5500);
    try {
      const res = await fetch('https://cognito-identity.us-east-1.amazonaws.com/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-amz-json-1.1',
          'X-Amz-Target': target,
        },
        body: JSON.stringify(bodyObj),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Cognito HTTP ${res.status}`);
      return (await res.json()) as Record<string, unknown>;
    } finally {
      clearTimeout(timeout);
    }
  };

  const idResp = await fetchJson('AWSCognitoIdentityService.GetId', {
    IdentityPoolId: SENAPRED_COGNITO_IDENTITY_POOL_ID,
  });
  const identityId = typeof idResp.IdentityId === 'string' ? idResp.IdentityId : '';
  if (!identityId) throw new Error('Cognito IdentityId vacío');

  const credResp = await fetchJson('AWSCognitoIdentityService.GetCredentialsForIdentity', {
    IdentityId: identityId,
  });
  const creds = credResp.Credentials as
    | { AccessKeyId?: string; SecretKey?: string; SessionToken?: string; Expiration?: number }
    | undefined;
  if (!creds?.AccessKeyId || !creds?.SecretKey || !creds?.SessionToken) {
    throw new Error('Credenciales SENAPRED incompletas');
  }
  const expiresAtMs =
    typeof creds.Expiration === 'number' ? creds.Expiration * 1000 : Date.now() + 45 * 60_000;
  cachedSenapredCreds = {
    accessKeyId: creds.AccessKeyId,
    secretKey: creds.SecretKey,
    sessionToken: creds.SessionToken,
    expiresAtMs,
  };
  return cachedSenapredCreds;
}

async function querySenapredAppSync(
  query: string,
  variables: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const creds = await getSenapredCognitoCreds();
  const body = JSON.stringify({ query, variables });
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const canonicalHeaders =
    `content-type:application/json\nhost:${SENAPRED_APPSYNC_HOST}\n` +
    `x-amz-date:${amzDate}\nx-amz-security-token:${creds.sessionToken}\n`;
  const signedHeaders = 'content-type;host;x-amz-date;x-amz-security-token';
  const payloadHash = crypto.createHash('sha256').update(body).digest('hex');
  const canonicalReq = `POST\n/graphql\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
  const scope = `${dateStamp}/us-east-1/appsync/aws4_request`;
  const stringToSign =
    `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n` +
    crypto.createHash('sha256').update(canonicalReq).digest('hex');
  const hmac = (key: crypto.BinaryLike, data: string) =>
    crypto.createHmac('sha256', key).update(data).digest();
  const kDate = hmac(`AWS4${creds.secretKey}`, dateStamp);
  const kRegion = hmac(kDate, 'us-east-1');
  const kService = hmac(kRegion, 'appsync');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');
  const auth = `AWS4-HMAC-SHA256 Credential=${creds.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(`https://${SENAPRED_APPSYNC_HOST}/graphql`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-amz-date': amzDate,
        'x-amz-security-token': creds.sessionToken,
        Authorization: auth,
      },
      body,
      signal: controller.signal,
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) cachedSenapredCreds = null;
      throw new Error(`SENAPRED AppSync HTTP ${res.status}`);
    }
    return (await res.json()) as Record<string, unknown>;
  } finally {
    clearTimeout(timeout);
  }
}

function mapSenapredHazard(nombreVariable: string, titulo: string): HazardType {
  const txt = `${nombreVariable} ${titulo}`.toLowerCase();
  if (/incendio|forestal/.test(txt)) return 'incendio';
  if (/tsunami/.test(txt)) return 'tsunami';
  if (/marejada|oleaje/.test(txt)) return 'marejada';
  if (/sismo|terremoto/.test(txt)) return 'sismo';
  if (/volc[áa]n/.test(txt)) return 'volcan';
  if (/viento|tornado|tromba/.test(txt)) return 'tornado';
  if (/calor|temperatura|uv/.test(txt)) return 'uv_calor';
  return 'inundacion';
}

function mapSenapredLevel(codigo: string, titulo: string): AlertLevel {
  const t = titulo.toLowerCase();
  if (codigo === 'r' || /alerta roja|evacuaci[óo]n|alarma/.test(t)) return 'rojo';
  if (codigo === 'a' || /alerta amarilla/.test(t)) return 'naranja';
  return 'amarillo';
}

let cachedSenapredLiveAlerts: ActiveAlert[] = [];
let cachedCatBiobioBulletins: CatBiobioBulletin[] = [];
let cachedUpstreamFeedStatus: AgencyFeedStatus = {
  senapred: 'offline',
  catBiobio: 'offline',
  lastCheckedAt: new Date(0).toISOString(),
  senapredActiveBiobioCount: 0,
  catBiobioBulletinsCount: 0,
};

const ALERT_LEVEL_PRIORITY: Record<AlertLevel, number> = {
  rojo: 4,
  naranja: 3,
  amarillo: 2,
  verde: 1,
};

const ALERT_DEDUPE_STOPWORDS = new Set([
  'para',
  'comuna',
  'comunas',
  'region',
  'regiones',
  'alerta',
  'temprana',
  'preventiva',
  'monitoreo',
  'boletin',
  'estado',
  'nivel',
  'actividad',
  'amenaza',
  'entre',
  'sector',
  'chile',
  'biobio',
  'actualizacion',
  'vigente',
]);

function normalizeAlertText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSignificantAlertTokens(value: string): Set<string> {
  const norm = normalizeAlertText(value);
  return new Set(norm.split(' ').filter((w) => w.length >= 4 && !ALERT_DEDUPE_STOPWORDS.has(w)));
}

function tokenJaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const tok of a) {
    if (b.has(tok)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function getCanonicalAlertKey(alert: ActiveAlert): string {
  const id = alert.id || '';
  if (id.startsWith('al-eq-m4-')) return `quake:${id.slice('al-eq-m4-'.length)}`;
  if (id.startsWith('al-eq-')) return `quake:${id.slice('al-eq-'.length)}`;
  if (id.startsWith('hist-csn-')) return `quake:${id.slice('hist-csn-'.length)}`;
  if (id === 'al-shoa-verde' || id === 'hist-shoa-38h') return 'standing:shoa:snam_normal';
  if (id === 'al-sernageomin-chillan-eav3' || id === 'hist-sernageomin-32h') {
    return 'standing:sernageomin:nevados_chillan_eav3';
  }
  if (id === 'hist-senapred-30h') return 'standing:senapred:prev_biobio';
  if (id.startsWith('al-fwi-')) return 'standing:conaf:fwi';
  if (id.startsWith('al-dmc-')) return `standing:dmc:${id}`;
  if (id.startsWith('al-road-')) return `standing:road:${id}`;

  const normTitle = normalizeAlertText(alert.title || '');
  if (alert.source === 'SENAPRED') {
    if (normTitle.includes('nevados de chillan')) return 'senapred:volcan:nevados_chillan';
    if (normTitle.includes('marejada')) return 'senapred:marejada:borde_costero';
    if (normTitle.includes('incendios forestales') && normTitle.includes('biobio')) {
      return 'senapred:incendio:biobio_if';
    }
  }

  const strippedTitle = normTitle
    .replace(/^(se declara|se actualiza|se modifica|se amplia|amplia|cancelacion|monitoreo|boletin)\s+/g, '')
    .replace(/\bregion de valparaiso\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return `${alert.source}::${alert.hazard}::${strippedTitle}`;
}

function pickPreferredAlert(existing: ActiveAlert, candidate: ActiveAlert): ActiveAlert {
  const existingHist = existing.id.startsWith('hist-');
  const candidateHist = candidate.id.startsWith('hist-');
  if (existingHist !== candidateHist) {
    return existingHist ? candidate : existing;
  }

  const sevDiff = (ALERT_LEVEL_PRIORITY[candidate.level] || 0) - (ALERT_LEVEL_PRIORITY[existing.level] || 0);
  if (sevDiff > 0) return candidate;
  if (sevDiff < 0) return existing;

  const existingMs = new Date(existing.issuedAt).getTime();
  const candidateMs = new Date(candidate.issuedAt).getTime();
  if (Number.isFinite(candidateMs) && (!Number.isFinite(existingMs) || candidateMs >= existingMs)) {
    return {
      ...candidate,
      officialUrl: candidate.officialUrl || existing.officialUrl,
    };
  }
  return {
    ...existing,
    officialUrl: existing.officialUrl || candidate.officialUrl,
  };
}

function dedupeAlerts(list: ActiveAlert[]): ActiveAlert[] {
  const unique: Array<{ alert: ActiveAlert; key: string; tokens: Set<string> }> = [];
  for (const item of list) {
    if (!item || !item.id || !item.title) continue;
    const key = getCanonicalAlertKey(item);
    const tokens = extractSignificantAlertTokens(`${item.title} ${item.sector}`);

    let matchIdx = unique.findIndex((entry) => entry.alert.id === item.id || entry.key === key);
    if (matchIdx === -1) {
      matchIdx = unique.findIndex(
        (entry) =>
          entry.alert.source === item.source &&
          entry.alert.hazard === item.hazard &&
          entry.alert.commune === item.commune &&
          tokenJaccardSimilarity(entry.tokens, tokens) >= 0.65
      );
    }

    if (matchIdx === -1) {
      unique.push({ alert: item, key, tokens });
    } else {
      const winner = pickPreferredAlert(unique[matchIdx].alert, item);
      unique[matchIdx] = {
        alert: winner,
        key: getCanonicalAlertKey(winner),
        tokens: extractSignificantAlertTokens(`${winner.title} ${winner.sector}`),
      };
    }
  }
  return unique.map((u) => u.alert);
}

function dedupeBulletins(list: CatBiobioBulletin[]): CatBiobioBulletin[] {
  const byKey = new Map<string, CatBiobioBulletin>();
  for (const b of list) {
    const key = b.matchedCorridorId
      ? `${b.source}::corridor::${b.matchedCorridorId}`
      : `${b.source}::${normalizeAlertText(b.location)}::${normalizeAlertText(b.description.slice(0, 90))}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, b);
    } else {
      const existingMs = new Date(existing.issuedAt).getTime();
      const candMs = new Date(b.issuedAt).getTime();
      if (Number.isFinite(candMs) && (!Number.isFinite(existingMs) || candMs > existingMs)) {
        byKey.set(key, b);
      }
    }
  }
  return Array.from(byKey.values());
}

async function fetchLiveSenapredBiobio(): Promise<{
  ok: boolean;
  alerts: ActiveAlert[];
  roadBulletins: CatBiobioBulletin[];
}> {
  try {
    const gql = await querySenapredAppSync(
      `query AlertasByDate($type: String!, $sortDirection: ModelSortDirection, $limit: Int) {
        alertasByDate(type: $type, sortDirection: $sortDirection, limit: $limit) {
          items {
            id
            titulo
            contenido
            fechaHora
            isActive
            isDeleted
            urlAccess
            metaData
            regionesIds
            variableRiesgo { nombre codigo }
          }
        }
      }`,
      { type: 'Alerta', sortDirection: 'DESC', limit: 60 }
    );

    const dataObj = gql.data as { alertasByDate?: { items?: Array<Record<string, unknown>> } } | undefined;
    const rawItems = Array.isArray(dataObj?.alertasByDate?.items) ? dataObj!.alertasByDate!.items! : [];

    const alerts: ActiveAlert[] = [];
    const roadBulletins: CatBiobioBulletin[] = [];

    for (const item of rawItems) {
      if (item.isActive !== true || item.isDeleted === true) continue;
      const titulo = String(item.titulo || '').trim();
      if (!titulo) continue;

      let meta: Record<string, string> = {};
      if (typeof item.metaData === 'string' && item.metaData.trim().startsWith('{')) {
        try {
          meta = JSON.parse(item.metaData) as Record<string, string>;
        } catch {
          meta = {};
        }
      }
      const regionesIds = Array.isArray(item.regionesIds) ? item.regionesIds.map(String) : [];
      const regionesTxt = String(meta.regiones || '');
      const comunasTxt = String(meta.comunas || '');
      const contenidoPlain = stripHtmlToText(String(item.contenido || ''));
      const fullText = `${titulo} ${regionesTxt} ${comunasTxt} ${contenidoPlain}`;

      const targetsBiobio =
        regionesIds.includes(SENAPRED_BIOBIO_REGION_ID) ||
        /\b(biob[ií]o|tom[eé]|menque|dichato|coliumo|punta de parra|rafael|concepci[oó]n|penco)\b/i.test(fullText);

      const isCriticalNubleNeighbor =
        regionesIds.includes(SENAPRED_NUBLE_REGION_ID) &&
        (meta.codigoAlertaEvento === 'r' || /chill[áa]n|coe[lc]emu|ranquil|trehuaco|quirihue/i.test(fullText));

      if (!targetsBiobio && !isCriticalNubleNeighbor) continue;

      const variableObj = item.variableRiesgo as { nombre?: string } | undefined;
      const nombreVar = String(meta.nombreVariable || variableObj?.nombre || 'Emergencia');
      const level = mapSenapredLevel(String(meta.codigoAlertaEvento || 'v'), titulo);
      const hazard = mapSenapredHazard(nombreVar, titulo);
      const parsedDate = new Date(String(item.fechaHora || ''));
      const issuedAt = Number.isNaN(parsedDate.getTime()) ? new Date().toISOString() : parsedDate.toISOString();
      const urlSlug = typeof item.urlAccess === 'string' ? item.urlAccess.trim().replace(/[^a-zA-Z0-9-_/]/g, '') : '';
      const officialUrl = urlSlug
        ? sanitizeOfficialUrl(`https://senapred.cl/alerta/${urlSlug}`)
        : 'https://senapred.cl/alertas/';

      const sectorLabel =
        comunasTxt.trim() ||
        (targetsBiobio ? 'Región del Biobío (Cobertura Tomé–Menque)' : 'Región vecina de Ñuble');

      const summaryText = contenidoPlain
        ? contenidoPlain.slice(0, 320) + (contenidoPlain.length > 320 ? '…' : '')
        : `${titulo}. Boletín oficial emitido por SENAPRED / CAT Biobío.`;

      const actionRequired =
        level === 'rojo'
          ? 'Activar evacuación preventiva según protocolo SAE / SENAPRED y despejar rutas.'
          : hazard === 'marejada'
            ? 'Evitar borde costero, roqueríos y caletas mientras siga el aviso de marejadas.'
            : hazard === 'incendio'
              ? 'Prohibición de quemas y fuego al aire libre; vigilar focos en interfaz IUF.'
              : 'Mantener monitoreo oficial de boletines SENAPRED / CAT Biobío.';

      alerts.push({
        id: `senapred-live-${String(item.id || alerts.length)}`,
        source: 'SENAPRED',
        hazard,
        level,
        title: titulo,
        commune: targetsBiobio ? 'Tomé / Biobío' : 'Ñuble (Vecino)',
        sector: sectorLabel,
        description: summaryText,
        issuedAt,
        actionRequired,
        officialUrl,
      });

      const corridorMatch = matchTomeCorridorFromText(fullText);
      const inferredRoad = inferRoadStatusFromText(fullText);
      if (corridorMatch || /ruta|camino|tr[áa]nsito|corte|evacu/i.test(fullText)) {
        roadBulletins.push({
          id: `senapred-road-${String(item.id || roadBulletins.length)}`,
          source: 'SENAPRED',
          title: titulo,
          location: sectorLabel,
          zone: 'CAT SENAPRED Biobío',
          category: nombreVar,
          dateLabel: new Date(issuedAt).toLocaleDateString('es-CL', { day: '2-digit', month: 'short' }),
          description: summaryText,
          url: officialUrl,
          affectsTomeCorridor: Boolean(corridorMatch),
          matchedCorridorId: corridorMatch?.corridorId,
          suggestedRoadStatus:
            inferredRoad ?? (corridorMatch && level === 'rojo' ? 'bloqueada' : undefined),
          issuedAt,
        });
      }
    }

    return {
      ok: true,
      alerts: dedupeAlerts(alerts),
      roadBulletins: dedupeBulletins(roadBulletins),
    };
  } catch {
    return { ok: false, alerts: [], roadBulletins: [] };
  }
}

async function fetchLiveCatBiobioTransport(): Promise<{
  ok: boolean;
  bulletins: CatBiobioBulletin[];
}> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    const res = await fetch('https://biobio.transporteinforma.cl/estado-de-movilidad/', {
      signal: controller.signal,
      headers: {
        Accept: 'text/html',
        'User-Agent': 'GIRD-Tome-Menque/1.0',
      },
    });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`TransporteInforma HTTP ${res.status}`);
    const html = await res.text();

    const cards: CatBiobioBulletin[] = [];
    const cardRegex = /<div class="card card--state">([\s\S]*?)<\/div>\s*<\/div>/g;
    let match: RegExpExecArray | null;
    while ((match = cardRegex.exec(html)) !== null && cards.length < 15) {
      const block = match[1];
      const headerLocMatch = block.match(/location_on<\/i>([\s\S]*?)<\/p>/i);
      const headerZoneMatch = block.match(/explore<\/i>([\s\S]*?)<\/p>/i);
      const categoryMatch = block.match(/Categor[íi]a:<\/strong>([\s\S]*?)<\/p>/i);
      const dateMatch = block.match(/<p>\s*<strong>(\d{1,2}\s+de\s+[a-záéíóú]+\s+de\s+\d{4})<\/strong>\s*<\/p>/i);
      const descMatch = block.match(/Descripci[óo]n<\/strong>([\s\S]*?)<\/p>/i);
      const hrefMatch = block.match(/href="([^"]+)"/i);

      const location = stripHtmlToText(headerLocMatch?.[1] || 'Región del Biobío');
      const zone = stripHtmlToText(headerZoneMatch?.[1] || 'CAT / UOCT Biobío');
      const category = stripHtmlToText(categoryMatch?.[1] || 'Movilidad');
      const dateLabel = stripHtmlToText(dateMatch?.[1] || 'Reciente');
      const description = stripHtmlToText(descMatch?.[1] || '');
      const officialUrl = sanitizeOfficialUrl(hrefMatch?.[1]) || 'https://biobio.transporteinforma.cl/estado-de-movilidad/';

      if (!description && !location) continue;
      const combinedText = `${location} ${zone} ${category} ${description}`;
      const corridorMatch = matchTomeCorridorFromText(combinedText);
      const suggestedRoadStatus = inferRoadStatusFromText(combinedText);
      const issuedAt = parseSpanishDateEs(dateLabel);

      const uniqueHash = crypto
        .createHash('md5')
        .update(`${location}:${dateLabel}:${description.slice(0, 80)}`)
        .digest('hex')
        .slice(0, 10);

      cards.push({
        id: `cat-ti-${uniqueHash}`,
        source: 'CAT_BIOBIO',
        title: `${location} (${category})`,
        location,
        zone,
        category,
        dateLabel,
        description: description.slice(0, 320) + (description.length > 320 ? '…' : ''),
        url: officialUrl,
        affectsTomeCorridor: Boolean(corridorMatch),
        matchedCorridorId: corridorMatch?.corridorId,
        suggestedRoadStatus,
        issuedAt,
      });
    }

    return { ok: true, bulletins: dedupeBulletins(cards) };
  } catch {
    return { ok: false, bulletins: [] };
  }
}

function reconcileRoadStatusesWithSignals(
  currentList: RoadCorridorState[],
  reports: CommunityReport[],
  bulletins: CatBiobioBulletin[]
): { list: RoadCorridorState[]; changed: boolean } {
  let changed = false;
  const nextList = currentList.map((corridor) => {
    const matchingReport = reports.find(
      (rep) =>
        rep.type === 'via_bloqueada' &&
        rep.status !== 'resuelto' &&
        haversineKm(corridor.lat, corridor.lon, rep.lat, rep.lon) <= 0.95
    );
    const matchingBulletin = bulletins.find(
      (b) => b.matchedCorridorId === corridor.corridorId && b.suggestedRoadStatus
    );

    const manualTimeMs = corridor.manualOverride ? new Date(corridor.updatedAt).getTime() : 0;

    // 1. Check if a newer official SENAPRED / CAT Biobío bulletin dictates road status
    if (matchingBulletin && matchingBulletin.suggestedRoadStatus) {
      const bulletinMs = new Date(matchingBulletin.issuedAt).getTime();
      if (!corridor.manualOverride || (Number.isFinite(bulletinMs) && bulletinMs > manualTimeMs)) {
        const nextSource: RoadStatusSource =
          matchingBulletin.source === 'SENAPRED' ? 'SENAPRED' : 'CAT_BIOBIO';
        const nextLabel =
          matchingBulletin.source === 'SENAPRED' ? 'SENAPRED Oficial' : 'CAT / TransporteInforma Biobío';
        if (
          corridor.status !== matchingBulletin.suggestedRoadStatus ||
          corridor.source !== nextSource ||
          corridor.cause !== matchingBulletin.description
        ) {
          changed = true;
          return {
            ...corridor,
            status: matchingBulletin.suggestedRoadStatus,
            cause: matchingBulletin.description || matchingBulletin.title,
            source: nextSource,
            sourceLabel: nextLabel,
            updatedBy: nextLabel,
            updatedAt: matchingBulletin.issuedAt,
            manualOverride: false,
            officialRefUrl: matchingBulletin.url,
          };
        }
        return corridor;
      }
    }

    // 2. Check active community blockage report (unless manually overridden more recently)
    if (matchingReport) {
      const reportMs = new Date(matchingReport.updatedAt || matchingReport.createdAt).getTime();
      if (!corridor.manualOverride || (Number.isFinite(reportMs) && reportMs > manualTimeMs)) {
        const mappedStatus: RoadCorridorStatus =
          matchingReport.severity === 'rojo' || matchingReport.severity === 'naranja'
            ? 'bloqueada'
            : 'con_restriccion';
        if (
          corridor.status !== mappedStatus ||
          corridor.linkedReportId !== matchingReport.id ||
          corridor.cause !== matchingReport.title
        ) {
          changed = true;
          return {
            ...corridor,
            status: mappedStatus,
            cause: matchingReport.title,
            source: 'REPORTE_VECINAL' as RoadStatusSource,
            sourceLabel: `Reporte · ${matchingReport.reporterName}`,
            updatedBy: matchingReport.reporterName,
            updatedAt: matchingReport.updatedAt || matchingReport.createdAt,
            manualOverride: false,
            linkedReportId: matchingReport.id,
          };
        }
      }
      return corridor;
    }

    // 3. If corridor was previously tied to a community report that is now resolved, reset to despejada
    if (corridor.source === 'REPORTE_VECINAL' && corridor.linkedReportId && !corridor.manualOverride) {
      if (corridor.status !== 'despejada') {
        changed = true;
        return {
          ...corridor,
          status: 'despejada' as RoadCorridorStatus,
          cause: corridor.alternateNote,
          source: 'MONITOREO_LOCAL' as RoadStatusSource,
          sourceLabel: 'Monitoreo Local / CAT Biobío',
          updatedBy: 'Sistema GIRD',
          updatedAt: new Date().toISOString(),
          linkedReportId: null,
        };
      }
    }

    return corridor;
  });

  return { list: nextList, changed };
}

async function refreshLiveAgencyFeeds(): Promise<{
  senapredOk: boolean;
  catOk: boolean;
  bulletins: CatBiobioBulletin[];
}> {
  const [senapredRes, catRes] = await Promise.all([
    fetchLiveSenapredBiobio(),
    fetchLiveCatBiobioTransport(),
  ]);

  if (senapredRes.ok) {
    cachedSenapredLiveAlerts = dedupeAlerts(senapredRes.alerts);
  }
  const combinedBulletins = dedupeBulletins([
    ...senapredRes.roadBulletins,
    ...(catRes.ok ? catRes.bulletins : cachedCatBiobioBulletins.filter((b) => b.source === 'CAT_BIOBIO')),
  ]).slice(0, 20);

  if (senapredRes.ok || catRes.ok) {
    cachedCatBiobioBulletins = combinedBulletins;
  }

  cachedUpstreamFeedStatus = {
    senapred: senapredRes.ok ? 'live' : cachedSenapredLiveAlerts.length > 0 ? 'cached' : 'offline',
    catBiobio: catRes.ok ? 'live' : cachedCatBiobioBulletins.some((b) => b.source === 'CAT_BIOBIO') ? 'cached' : 'offline',
    lastCheckedAt: new Date().toISOString(),
    senapredActiveBiobioCount: cachedSenapredLiveAlerts.length,
    catBiobioBulletinsCount: cachedCatBiobioBulletins.length,
  };

  return {
    senapredOk: senapredRes.ok,
    catOk: catRes.ok,
    bulletins: cachedCatBiobioBulletins,
  };
}

function buildActiveAlerts(
  weather: WeatherTelemetry,
  earthquakes: EarthquakeEvent[],
  roadStatuses: RoadCorridorState[] = store.roadStatuses
): ActiveAlert[] {
  const alerts: ActiveAlert[] = [];
  const now = new Date().toISOString();

  // 0. Live SENAPRED Biobío Alerts (from official SENAPRED AppSync feed)
  for (const sAlert of cachedSenapredLiveAlerts) {
    alerts.push(sAlert);
  }

  // 0b. Blocked / Restricted Critical Evacuation Corridors (real-time SENAPRED / CAT Biobío / Field overrides)
  const disruptedRoads = roadStatuses.filter((r) => r.status !== 'despejada');
  const disruptedCorridorIds = new Set(disruptedRoads.map((r) => r.corridorId));
  for (const road of disruptedRoads) {
    const isBlocked = road.status === 'bloqueada';
    alerts.push({
      id: `al-road-${road.corridorId}`,
      source: road.source === 'SENAPRED' ? 'SENAPRED' : road.source === 'CAT_BIOBIO' ? 'CAT_BIOBIO' : 'MUNICIPAL',
      hazard: road.hazard === 'incendio' ? 'incendio' : 'inundacion',
      level: isBlocked ? 'naranja' : 'amarillo',
      title: `${isBlocked ? 'Ruta Bloqueada' : 'Ruta con Restricción'} · ${road.name}`,
      commune: 'Tomé',
      sector: road.sector,
      description: `${road.cause} (Fuente: ${road.sourceLabel}).`,
      issuedAt: road.updatedAt,
      actionRequired: road.alternateNote,
      officialUrl: road.officialRefUrl,
    });
  }

  // 0c. Live CAT Biobío / TransporteInforma Tomé corridor notices not already covered in 0b
  const tomeCatBulletins = cachedCatBiobioBulletins.filter(
    (b) =>
      b.source === 'CAT_BIOBIO' &&
      b.affectsTomeCorridor &&
      b.suggestedRoadStatus !== 'despejada' &&
      !(b.matchedCorridorId && disruptedCorridorIds.has(b.matchedCorridorId))
  );
  for (const b of tomeCatBulletins.slice(0, 3)) {
    alerts.push({
      id: `al-cat-${b.id}`,
      source: 'CAT_BIOBIO',
      hazard: 'inundacion',
      level: b.suggestedRoadStatus === 'bloqueada' ? 'naranja' : 'amarillo',
      title: `CAT / TransporteInforma Biobío · ${b.title}`,
      commune: 'Tomé',
      sector: b.location,
      description: b.description,
      issuedAt: b.issuedAt,
      actionRequired: 'Verificar desvíos en Visor de Rutas Bloqueadas antes de evacuar o despachar unidades.',
      officialUrl: b.url,
    });
  }

  // 1. Wildfire Cross-Rule & FWI Alert (CONAF / SENAPRED)
  if (weather.fireWeather.crossRuleTriggered || weather.fireWeather.riskLevel === 'rojo') {
    alerts.push({
      id: 'al-fwi-red',
      source: 'CONAF',
      hazard: 'incendio',
      level: 'rojo',
      title: 'Alarma por Riesgo Extremo de Incendios Forestales IUF',
      commune: 'Tomé',
      sector: 'Menque · Cocholguín · Dichato · Rafael',
      description: weather.fireWeather.crossRuleMessage,
      issuedAt: now,
      actionRequired: 'Prohibición absoluta de uso de fuego. Preparar evacuación si hay humo visible o viento SW intenso.',
    });
  } else if (weather.fireWeather.riskLevel === 'naranja') {
    alerts.push({
      id: 'al-fwi-orange',
      source: 'CONAF',
      hazard: 'incendio',
      level: 'naranja',
      title: 'Alerta Temprana Reforzada por Propagación Forestal IUF',
      commune: 'Tomé',
      sector: 'Menque y plantaciones de pino/eucalipto',
      description: `Índice FWI en ${weather.fireWeather.fwiScore}/100 con HR ${weather.current.humidity}% y viento ${weather.current.windSpeed} km/h (${weather.current.windCardinal}).`,
      issuedAt: now,
      actionRequired: 'Mantener cortafuegos despejados, acceso libre para bomberos y vigilancia vecinal.',
    });
  } else if (!cachedSenapredLiveAlerts.some((a) => a.hazard === 'incendio')) {
    alerts.push({
      id: 'al-fwi-prev',
      source: 'SENAPRED',
      hazard: 'incendio',
      level: 'amarillo',
      title: 'Monitoreo Estacional Interfaz Urbano-Forestal (Primavera–Verano)',
      commune: 'Tomé',
      sector: 'Menque · Rafael · Dichato',
      description: `Índice FWI actual: ${weather.fireWeather.fwiScore}/100 (${weather.fireWeather.riskLabel}). Humedad combustible fino estimada: ${weather.fireWeather.fuelMoistureEstimate}%.`,
      issuedAt: now,
      actionRequired: 'Limpieza preventiva de pinocha y pasto seco en perímetro de 20 m alrededor de viviendas.',
    });
  }

  // 2. Seismic / Tsunami Check (major >= 5.5 nearby OR immediate > 4.0 recent alert)
  const nearStrongQuake = earthquakes.find((q) => q.magnitude >= 5.5 && q.distanceToMenqueKm <= 250);
  const recentMajorQuake = earthquakes.find((q) => {
    if (q.magnitude <= seismicThresholdMag || q.source === 'Histórico 27F') return false;
    if (seismicMaxDistanceKm > 0 && q.distanceToMenqueKm > seismicMaxDistanceKm) return false;
    const ageMs = Date.now() - new Date(q.time).getTime();
    return Number.isFinite(ageMs) && ageMs >= -60_000 && ageMs <= 3 * 60 * 60 * 1000;
  });

  if (nearStrongQuake) {
    alerts.push({
      id: `al-eq-${nearStrongQuake.id}`,
      source: nearStrongQuake.tsunamiEvaluation === 'alerta_tsunami' ? 'SHOA' : 'CSN',
      hazard: nearStrongQuake.tsunamiEvaluation !== 'sin_peligro' ? 'tsunami' : 'sismo',
      level: nearStrongQuake.tsunamiEvaluation === 'alerta_tsunami' ? 'rojo' : 'naranja',
      title: `Sismo Relevante M${nearStrongQuake.magnitude} a ${nearStrongQuake.distanceToMenqueKm} km de Menque`,
      commune: 'Tomé',
      sector: 'Borde Costero ZAIT (Menque Bajo – Dichato – Coliumo – Tomé)',
      description: `Localización: ${nearStrongQuake.place}. Profundidad: ${nearStrongQuake.depthKm} km.`,
      issuedAt: nearStrongQuake.time,
      actionRequired:
        nearStrongQuake.tsunamiEvaluation !== 'sin_peligro'
          ? 'Evacuar de inmediato borde costero bajo cota 30 m hacia Zonas Seguras.'
          : 'Revisar estado estructural de viviendas, cortes de gas y seguimiento de boletín SHOA.',
    });
  } else {
    if (recentMajorQuake) {
      const quakeLevel: AlertLevel =
        recentMajorQuake.tsunamiEvaluation === 'alerta_tsunami'
          ? 'rojo'
          : recentMajorQuake.magnitude >= 4.5 ||
              recentMajorQuake.distanceToMenqueKm <= 150 ||
              recentMajorQuake.tsunamiEvaluation === 'evaluacion_shoa'
            ? 'naranja'
            : 'amarillo';
      alerts.push({
        id: `al-eq-m4-${recentMajorQuake.id}`,
        source: recentMajorQuake.tsunamiEvaluation !== 'sin_peligro' ? 'SHOA' : 'CSN',
        hazard: recentMajorQuake.tsunamiEvaluation !== 'sin_peligro' ? 'tsunami' : 'sismo',
        level: quakeLevel,
        title: `Sismo M${recentMajorQuake.magnitude.toFixed(1)} (> ${seismicThresholdMag}.0°) · ${recentMajorQuake.place}`,
        commune: 'Tomé',
        sector: `A ${recentMajorQuake.distanceToMenqueKm} km de Menque · Prof. ${recentMajorQuake.depthKm} km`,
        description: `Registro ${recentMajorQuake.source} detectado por vigía sísmica inmediata (> ${seismicThresholdMag}.0°). Evaluación marítima: ${
          recentMajorQuake.tsunamiEvaluation === 'alerta_tsunami'
            ? 'Alerta de Tsunami SHOA'
            : recentMajorQuake.tsunamiEvaluation === 'evaluacion_shoa'
              ? 'En evaluación SHOA'
              : 'Sin peligro de tsunami'
        }.`,
        issuedAt: recentMajorQuake.time,
        actionRequired:
          recentMajorQuake.distanceToMenqueKm <= 150
            ? 'Verificar entorno, cortes de gas/agua y rutas de evacuación a Zonas Seguras.'
            : 'Mantener monitoreo preventivo CSN/SHOA; sin amenaza costera prevista.',
      });
    }
    alerts.push({
      id: 'al-shoa-verde',
      source: 'SHOA',
      hazard: 'tsunami',
      level: 'verde',
      title: 'Estado SNAM: Sin Alerta de Tsunami Vigente',
      commune: 'Tomé',
      sector: 'Costa Tomé · Dichato · Coliumo · Menque Bajo',
      description: 'Monitoreo sísmico continuo CSN/SHOA activo. Recordar regla de autoevacuación ante sismo que impida mantenerse en pie.',
      issuedAt: now,
      actionRequired: 'Conocer ruta peatonal hacia Zona Segura sobre 30 msnm.',
    });
  }

  // 3. UV & Wind / Camanchaca DMC alerts
  if (weather.current.uvIndex >= 8) {
    alerts.push({
      id: 'al-dmc-uv',
      source: 'DMC',
      hazard: 'uv_calor',
      level: weather.current.uvIndex >= 11 ? 'naranja' : 'amarillo',
      title: `Radiación Solar UV Muy Alta / Extrema (Índice ${weather.current.uvIndex.toFixed(1)})`,
      commune: 'Tomé',
      sector: 'Toda la comuna',
      description: 'Radiación ultravioleta elevada en horarios entre 11:00 y 16:30 h.',
      issuedAt: now,
      actionRequired: 'Uso de protector solar FPS 50+, sombrero, hidratación y resguardo de adultos mayores.',
    });
  }

  if (weather.current.visibilityMeters < 1500) {
    alerts.push({
      id: 'al-dmc-fog',
      source: 'DMC',
      hazard: 'marejada',
      level: 'amarillo',
      title: 'Visibilidad Reducida por Niebla Costera (Camanchaca)',
      commune: 'Tomé',
      sector: 'Camino Público Menque – Dichato – Ruta 150',
      description: `Visibilidad estimada en ${(weather.current.visibilityMeters / 1000).toFixed(1)} km.`,
      issuedAt: now,
      actionRequired: 'Conducir con luces bajas/neblineros y velocidad reducida en curvas costeras.',
    });
  }

  if (weather.current.windGusts >= 50) {
    alerts.push({
      id: 'al-dmc-wind',
      source: 'DMC',
      hazard: 'tornado',
      level: weather.current.windGusts >= 70 ? 'naranja' : 'amarillo',
      title: `Rachas de Viento Intensas (${weather.current.windGusts} km/h)`,
      commune: 'Tomé',
      sector: 'Borde costero y zonas altas rurales',
      description: `Viento sostenido ${weather.current.windSpeed} km/h dirección ${weather.current.windCardinal}.`,
      issuedAt: now,
      actionRequired: 'Precaución por caída de ramas, tendido eléctrico y rápida propagación de fuego.',
    });
  }

  // 4. SERNAGEOMIN RNVV EAV 3 (Nevados de Chillán) monitoring alert
  const windToWest = weather.current.windDirection >= 45 && weather.current.windDirection <= 135;
  alerts.push({
    id: 'al-sernageomin-chillan-eav3',
    source: 'SERNAGEOMIN',
    hazard: 'volcan',
    level: windToWest ? 'naranja' : 'amarillo',
    title: 'Complejo Volcánico Nevados de Chillán en Nivel Técnico EAV 3 (Erupción Menor)',
    commune: 'Tomé',
    sector: windToWest
      ? 'Valle Biobío / Costa Tomé–Menque (Viento desde Cordillera)'
      : 'Seguimiento regional RNVV (132 km al SE de Tomé)',
    description: windToWest
      ? 'SERNAGEOMIN RNVV mantiene Nivel Técnico EAV 3 y SENAPRED Alerta Amarilla. Con viento del Este activo se vigila eventual transporte de ceniza fina hacia Biobío.'
      : 'SERNAGEOMIN RNVV mantiene Nivel Técnico EAV 3 (erupción menor acotada al cráter) y SENAPRED Alerta Amarilla. Viento actual dispersa hacia cordillera.',
    issuedAt: now,
    actionRequired: windToWest
      ? 'Mantener mascarillas KN95 y resguardo preventivo de filtros APR ante eventual caída de ceniza fina.'
      : 'Seguir reportes REAV oficiales en rnvv.sernageomin.cl; sin impacto directo previsto en Tomé.',
  });

  return dedupeAlerts(alerts);
}

// Reference Thermal Anomalies / Active Fires Watch (empty when none active, plus seasonal watch point in Rafael/Menque)
const THERMAL_WATCH_POINTS: ThermalAnomaly[] = [
  {
    id: 'firms-ref-1',
    lat: -36.631,
    lon: -72.812,
    sector: 'Sector Forestal Rafael Norte (Monitoreo VIIRS)',
    frpMw: 4.2,
    confidence: 'baja',
    detectedAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
    source: 'NASA FIRMS VIIRS · Verificado sin fuego activo',
    status: 'controlado',
  },
];

// SSE Clients Registry
const sseClients = new Set<express.Response>();

function broadcastSse(event: string, payload: unknown) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(msg);
    } catch {
      sseClients.delete(res);
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Prime initial data (Weather, Earthquakes, and Live SENAPRED + CAT Biobío feeds)
  const [menqueWeather, tomeWeather, eqData] = await Promise.all([
    fetchOpenMeteo('menque'),
    fetchOpenMeteo('tome'),
    fetchEarthquakes(true),
    refreshLiveAgencyFeeds(),
  ]);

  const initialRoadSync = reconcileRoadStatusesWithSignals(
    store.roadStatuses,
    store.reports,
    cachedCatBiobioBulletins
  );
  if (initialRoadSync.changed) {
    store.roadStatuses = initialRoadSync.list;
    saveStore(store);
  }

  // Synchronized Official State Agencies & Earthquakes Sync (15 or 30 minute configurable cycle + 60s real-time SENAPRED/CAT sentinel)
  const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;
  const MONITORED_AGENCIES = ['SENAPRED', 'CAT_BIOBIO', 'SHOA', 'CONAF', 'SERNAGEOMIN', 'DMC', 'CSN'];
  let lastAgencySyncAt = new Date().toISOString();
  let nextAgencySyncAt = new Date(Date.now() + getSyncIntervalMs()).toISOString();
  let cachedAlerts: ActiveAlert[] = buildActiveAlerts(menqueWeather, eqData.events, store.roadStatuses);
  let lastAlertSignatures = new Set<string>(
    cachedAlerts.map((a) => `${a.id}::${a.level}::${a.title}::${a.description}`)
  );
  let lastRoadSignature = store.roadStatuses
    .map((r) => `${r.corridorId}:${r.status}:${r.cause}:${r.source}`)
    .join('|');

  const alertHistoryMap = new Map<string, ActiveAlert>();

  const upsertHistoryAlert = (alert: ActiveAlert) => {
    const ts = new Date(alert.issuedAt).getTime();
    if (!Number.isFinite(ts) || Date.now() - ts > FORTY_EIGHT_HOURS_MS) return;
    const canonicalKey = getCanonicalAlertKey(alert);
    const existing = alertHistoryMap.get(canonicalKey);
    if (!existing) {
      alertHistoryMap.set(canonicalKey, alert);
    } else {
      alertHistoryMap.set(canonicalKey, pickPreferredAlert(existing, alert));
    }
  };

  const seedAndMerge48hHistory = (
    currentAlerts: ActiveAlert[],
    weather: WeatherTelemetry,
    earthquakes: EarthquakeEvent[]
  ) => {
    const nowMs = Date.now();
    const activeQuakeIds = new Set<string>();
    for (const a of currentAlerts) {
      if (a.id.startsWith('al-eq-m4-')) activeQuakeIds.add(a.id.slice('al-eq-m4-'.length));
      else if (a.id.startsWith('al-eq-')) activeQuakeIds.add(a.id.slice('al-eq-'.length));
      upsertHistoryAlert(a);
    }

    // 2. Include real seismic events from CSN / USGS in the last 48 hours (skip if already active in currentAlerts)
    for (const eq of earthquakes) {
      if (eq.source === 'Histórico 27F') continue;
      if (activeQuakeIds.has(eq.id)) continue;
      const eqMs = new Date(eq.time).getTime();
      if (!Number.isFinite(eqMs) || nowMs - eqMs > FORTY_EIGHT_HOURS_MS) continue;
      const level: AlertLevel =
        eq.tsunamiEvaluation === 'alerta_tsunami'
          ? 'rojo'
          : eq.tsunamiEvaluation === 'evaluacion_shoa' || eq.magnitude >= 4.5
            ? 'naranja'
            : eq.magnitude >= 3.2
              ? 'amarillo'
              : 'verde';
      upsertHistoryAlert({
        id: `hist-csn-${eq.id}`,
        source: eq.tsunamiEvaluation !== 'sin_peligro' ? 'SHOA' : 'CSN',
        hazard: eq.tsunamiEvaluation !== 'sin_peligro' ? 'tsunami' : 'sismo',
        level,
        title: `Boletín Sísmico M${eq.magnitude.toFixed(1)} · ${eq.place}`,
        commune: 'Tomé',
        sector: `Radio ${eq.distanceToMenqueKm} km de Menque`,
        description: `Registro ${eq.source} con profundidad ${eq.depthKm} km. Evaluación marítima: ${
          eq.tsunamiEvaluation === 'alerta_tsunami'
            ? 'Alerta de Tsunami'
            : eq.tsunamiEvaluation === 'evaluacion_shoa'
              ? 'En evaluación SHOA'
              : 'Sin amenaza de tsunami para costas de Chile'
        }.`,
        issuedAt: eq.time,
        actionRequired:
          eq.tsunamiEvaluation !== 'sin_peligro'
            ? 'Activar autoevacuación hacia cota sobre 30 msnm.'
            : 'Sin restricción costera; mantener monitoreo preventivo.',
      });
    }

    // 3. Synthesize 48h baseline agency bulletins from observed past-24h weather & regional monitoring
    const pastPoints = weather.hourlyPast24h || [];
    if (pastPoints.length > 0) {
      const peakWindPt = pastPoints.reduce((best, cur) => (cur.windSpeed > best.windSpeed ? cur : best), pastPoints[0]);
      const driestPt = pastPoints.reduce((best, cur) => (cur.humidity < best.humidity ? cur : best), pastPoints[0]);

      if (!currentAlerts.some((a) => a.id === 'al-dmc-wind')) {
        upsertHistoryAlert({
          id: 'hist-dmc-wind-24h',
          source: 'DMC',
          hazard: 'tornado',
          level: peakWindPt.windSpeed >= 40 ? 'naranja' : 'amarillo',
          title: `Registro Horario Viento Costero (${Math.round(peakWindPt.windSpeed)} km/h)`,
          commune: 'Tomé',
          sector: 'Menque · Dichato · Borde Costero',
          description: `Estación Open-Meteo / DMC registró racha máxima sostenida de ${peakWindPt.windSpeed.toFixed(1)} km/h con ${peakWindPt.temp.toFixed(1)}°C.`,
          issuedAt: new Date(peakWindPt.time).toISOString(),
          actionRequired: 'Vigilar tendido eléctrico rural y propagación potencial de pavesas.',
        });
      }

      upsertHistoryAlert({
        id: 'hist-conaf-dry-24h',
        source: 'CONAF',
        hazard: 'incendio',
        level: driestPt.humidity < 35 ? 'naranja' : 'amarillo',
        title: `Ventana de Sequedad Superficial IUF (HR ${Math.round(driestPt.humidity)}%)`,
        commune: 'Tomé',
        sector: 'Menque Alto · Rafael · Cocholguín',
        description: `Mínima de humedad relativa observada (${driestPt.humidity.toFixed(0)}%) con temperatura de ${driestPt.temp.toFixed(1)}°C en interfase pino/eucalipto.`,
        issuedAt: new Date(driestPt.time).toISOString(),
        actionRequired: 'Reforzar prohibición de quemas agrícolas y mantener agua APR disponible.',
      });
    }

    // 4. Recent 48h verification milestones only when not already represented in active alerts
    const thermalPoint = THERMAL_WATCH_POINTS[0];
    if (thermalPoint) {
      upsertHistoryAlert({
        id: 'hist-conaf-firms-watch',
        source: 'CONAF',
        hazard: 'incendio',
        level: 'amarillo',
        title: `Verificación Satelital VIIRS · ${thermalPoint.sector}`,
        commune: 'Tomé',
        sector: thermalPoint.sector,
        description: `Paso satelital ${thermalPoint.source} (${thermalPoint.frpMw} MW). Estado en terreno: ${thermalPoint.status}.`,
        issuedAt: thermalPoint.detectedAt,
        actionRequired: 'Mantener patrullaje preventivo en fajas cortafuego.',
      });
    }

    if (currentAlerts.some((a) => a.source === 'SENAPRED' && a.hazard === 'incendio')) {
      alertHistoryMap.delete('standing:senapred:prev_biobio');
    } else {
      upsertHistoryAlert({
        id: 'hist-senapred-30h',
        source: 'SENAPRED',
        hazard: 'incendio',
        level: 'amarillo',
        title: 'Boletín Preventivo Regional Biobío · Coordinación Comunal Tomé',
        commune: 'Tomé',
        sector: 'Tomé Centro · Menque · Dichato · Rafael',
        description: 'Actualización de monitoreo multi-amenaza SENAPRED para la Provincia de Concepción y borde costero comunal.',
        issuedAt: new Date(nowMs - 1000 * 60 * 60 * 14).toISOString(),
        actionRequired: 'Verificar operatividad de canales VHF vecinales y padrón vulnerable.',
      });
    }

    if (!currentAlerts.some((a) => a.id === 'al-sernageomin-chillan-eav3')) {
      upsertHistoryAlert({
        id: 'hist-sernageomin-32h',
        source: 'SERNAGEOMIN',
        hazard: 'volcan',
        level: 'amarillo',
        title: 'REAV Complejo Volcánico Nevados de Chillán · Nivel Técnico EAV 3',
        commune: 'Tomé',
        sector: 'Vigilancia Cordillera Ñuble–Biobío',
        description: 'Red Nacional de Vigilancia Volcánica (OVDAS) ratifica Nivel Técnico EAV 3 con actividad menor confinada al cráter.',
        issuedAt: new Date(nowMs - 1000 * 60 * 60 * 27).toISOString(),
        actionRequired: 'Seguir dirección de viento en altura y boletines diarios RNVV.',
      });
    }

    if (!currentAlerts.some((a) => a.source === 'SHOA')) {
      upsertHistoryAlert({
        id: 'hist-shoa-38h',
        source: 'SHOA',
        hazard: 'tsunami',
        level: 'verde',
        title: 'Boletín de Rutina SNAM · Estado Costero Normal',
        commune: 'Tomé',
        sector: 'Bahía de Coliumo · Dichato · Tomé · Menque Bajo',
        description: 'Sistema Nacional de Alarma de Maremotos sin eventos tsunamigénicos activos en el Pacífico Suroriental.',
        issuedAt: new Date(nowMs - 1000 * 60 * 60 * 36).toISOString(),
        actionRequired: 'Sin restricciones en caletas y borde costero.',
      });
    }

    // Prune older than 48h
    for (const [k, v] of alertHistoryMap.entries()) {
      const t = new Date(v.issuedAt).getTime();
      if (!Number.isFinite(t) || nowMs - t > FORTY_EIGHT_HOURS_MS) {
        alertHistoryMap.delete(k);
      }
    }
  };

  const getSorted48hHistory = (): ActiveAlert[] => {
    return dedupeAlerts(Array.from(alertHistoryMap.values())).sort(
      (a, b) => new Date(b.issuedAt).getTime() - new Date(a.issuedAt).getTime()
    );
  };

  // Seed initial 48h timeline on boot
  seedAndMerge48hHistory(cachedAlerts, menqueWeather, eqData.events);

  const buildSyncPayload = (newlyDetectedCount = 0) => {
    const w = weatherCache.menque || menqueWeather;
    return {
      alerts: cachedAlerts,
      alertHistory48h: getSorted48hHistory(),
      volcanoes: getVolcanoesStatus(w.current.windDirection),
      thermalAnomalies: THERMAL_WATCH_POINTS,
      roadStatuses: store.roadStatuses,
      catBiobioBulletins: cachedCatBiobioBulletins,
      lastAgencySyncAt,
      nextAgencySyncAt,
      syncIntervalMinutes,
      seismicThresholdMag,
      seismicMaxDistanceKm,
      monitoredAgencies: MONITORED_AGENCIES,
      upstreamStatus: cachedUpstreamFeedStatus,
      newlyDetectedCount,
    };
  };

  const runStateAgencySync = async (refreshUpstream = true) => {
    const [m, , eq] = refreshUpstream
      ? await Promise.all([
          fetchOpenMeteo('menque'),
          fetchOpenMeteo('tome'),
          fetchEarthquakes(true),
          refreshLiveAgencyFeeds(),
        ])
      : [
          weatherCache.menque || menqueWeather,
          weatherCache.tome || tomeWeather,
          { events: earthquakeCache.length ? earthquakeCache : eqData.events, lastUpdated: earthquakeLastUpdated, isFallback: earthquakeIsFallback },
          null,
        ];

    const roadSync = reconcileRoadStatusesWithSignals(
      store.roadStatuses,
      store.reports,
      cachedCatBiobioBulletins
    );
    if (roadSync.changed) {
      store.roadStatuses = roadSync.list;
      saveStore(store);
    }

    const currentAlerts = buildActiveAlerts(m, eq.events, store.roadStatuses);
    cachedAlerts = currentAlerts;
    seedAndMerge48hHistory(currentAlerts, m, eq.events);

    const nowMs = Date.now();
    lastAgencySyncAt = new Date(nowMs).toISOString();
    nextAgencySyncAt = new Date(nowMs + getSyncIntervalMs()).toISOString();

    const nextSignatures = new Set(currentAlerts.map((a) => `${a.id}::${a.level}::${a.title}::${a.description}`));
    let newlyDetectedCount = 0;
    for (const sig of nextSignatures) {
      if (!lastAlertSignatures.has(sig)) newlyDetectedCount += 1;
    }
    lastAlertSignatures = nextSignatures;
    lastRoadSignature = store.roadStatuses
      .map((r) => `${r.corridorId}:${r.status}:${r.cause}:${r.source}`)
      .join('|');

    const syncPayload = buildSyncPayload(newlyDetectedCount);

    broadcastSse('earthquakes:update', eq);
    broadcastSse('alerts:update', currentAlerts);
    broadcastSse('road_status:update', {
      corridors: store.roadStatuses,
      bulletins: cachedCatBiobioBulletins,
      upstreamStatus: cachedUpstreamFeedStatus,
    });
    broadcastSse('state_alerts:sync', syncPayload);
    void dispatchRedAlertPushIfNeeded(currentAlerts);
    return syncPayload;
  };

  // Known earthquakes registry for immediate > 4.0° sentinel (avoids false alarms on boot)
  const knownQuakeIds = new Set<string>();
  const knownQuakeSignatures: Array<{ lat: number; lon: number; mag: number; timeMs: number }> = [];
  const isAlreadyKnownQuake = (q: EarthquakeEvent): boolean => {
    if (knownQuakeIds.has(q.id)) return true;
    const t = new Date(q.time).getTime();
    return knownQuakeSignatures.some(
      (s) =>
        Math.abs(s.timeMs - t) < 1000 * 60 * 5 &&
        Math.abs(s.mag - q.magnitude) < 0.6 &&
        haversineKm(s.lat, s.lon, q.lat, q.lon) < 65
    );
  };
  const recordKnownQuakes = (list: EarthquakeEvent[]) => {
    for (const q of list) {
      knownQuakeIds.add(q.id);
      const t = new Date(q.time).getTime();
      if (Number.isFinite(t)) {
        knownQuakeSignatures.push({ lat: q.lat, lon: q.lon, mag: q.magnitude, timeMs: t });
      }
    }
    if (knownQuakeSignatures.length > 200) {
      knownQuakeSignatures.splice(0, knownQuakeSignatures.length - 200);
    }
  };
  recordKnownQuakes(eqData.events);

  // Synchronized background refresh every 15 or 30 minutes for both earthquakes & official alerts
  let syncedAlertsAndQuakesTimer: ReturnType<typeof setInterval> | null = null;
  const scheduleSyncedAlertsAndQuakes = () => {
    if (syncedAlertsAndQuakesTimer) {
      clearInterval(syncedAlertsAndQuakesTimer);
    }
    syncedAlertsAndQuakesTimer = setInterval(() => {
      void runStateAgencySync(true).then((payload) => {
        if (earthquakeCache.length > 0) recordKnownQuakes(earthquakeCache);
        return payload;
      });
    }, getSyncIntervalMs());
  };
  scheduleSyncedAlertsAndQuakes();

  // Fast seismic sentinel (every 45s): immediately alerts SSE (> 3.0° so per-device filters apply) & Push (server threshold)
  const SEISMIC_SENTINEL_INTERVAL_MS = 45_000;
  let sentinelChecking = false;
  const checkImmediateMajorEarthquakes = async () => {
    if (sentinelChecking) return;
    sentinelChecking = true;
    try {
      const { fetchedAny, events } = await fetchUpstreamEarthquakes();
      if (!fetchedAny || events.length === 0) return;

      const nowMs = Date.now();
      const newMajorQuakes = events.filter((q) => {
        if (q.magnitude <= 3.0) return false;
        const eqMs = new Date(q.time).getTime();
        if (!Number.isFinite(eqMs) || nowMs - eqMs > 6 * 60 * 60 * 1000) return false;
        return !isAlreadyKnownQuake(q);
      });

      recordKnownQuakes(events);

      if (newMajorQuakes.length > 0) {
        earthquakeCache = events.slice(0, 45);
        earthquakeLastUpdated = new Date().toISOString();
        earthquakeIsFallback = false;
        saveDiskCache();

        const m = weatherCache.menque || menqueWeather;
        const nextAlerts = buildActiveAlerts(m, earthquakeCache);
        cachedAlerts = nextAlerts;
        seedAndMerge48hHistory(nextAlerts, m, earthquakeCache);

        const eqPayload = {
          events: earthquakeCache,
          lastUpdated: earthquakeLastUpdated,
          isFallback: false,
        };

        broadcastSse('earthquake:major_alert', {
          earthquake: newMajorQuakes[0],
          newMajorQuakes,
          alerts: nextAlerts,
          triggeredAt: new Date().toISOString(),
        });
        broadcastSse('earthquakes:update', eqPayload);
        broadcastSse('alerts:update', nextAlerts);
        void dispatchQuakeAlertPushIfNeeded(newMajorQuakes[0]);
        void dispatchRedAlertPushIfNeeded(nextAlerts);
      }
    } catch {
      // Keep sentinel silent on transient upstream network error
    } finally {
      sentinelChecking = false;
    }
  };
  setInterval(() => {
    void checkImmediateMajorEarthquakes();
  }, SEISMIC_SENTINEL_INTERVAL_MS);

  // Fast Real-Time SENAPRED & CAT Biobío Sentinel (every 60s)
  const AGENCY_SENTINEL_INTERVAL_MS = 60_000;
  let agencySentinelChecking = false;
  const checkLiveSenapredAndCatBiobio = async () => {
    if (agencySentinelChecking) return;
    agencySentinelChecking = true;
    try {
      await refreshLiveAgencyFeeds();

      const roadSync = reconcileRoadStatusesWithSignals(
        store.roadStatuses,
        store.reports,
        cachedCatBiobioBulletins
      );
      if (roadSync.changed) {
        store.roadStatuses = roadSync.list;
        saveStore(store);
      }

      const m = weatherCache.menque || menqueWeather;
      const eqList = earthquakeCache.length ? earthquakeCache : eqData.events;
      const nextAlerts = buildActiveAlerts(m, eqList, store.roadStatuses);
      const nextSignatures = new Set(nextAlerts.map((a) => `${a.id}::${a.level}::${a.title}::${a.description}`));

      let newlyDetectedCount = 0;
      const addedAlerts: ActiveAlert[] = [];
      for (const a of nextAlerts) {
        const sig = `${a.id}::${a.level}::${a.title}::${a.description}`;
        if (!lastAlertSignatures.has(sig)) {
          newlyDetectedCount += 1;
          addedAlerts.push(a);
        }
      }

      const nextRoadSig = store.roadStatuses
        .map((r) => `${r.corridorId}:${r.status}:${r.cause}:${r.source}`)
        .join('|');
      const roadChanged = nextRoadSig !== lastRoadSignature;
      const alertSetChanged =
        newlyDetectedCount > 0 || nextSignatures.size !== lastAlertSignatures.size;

      cachedAlerts = nextAlerts;
      seedAndMerge48hHistory(nextAlerts, m, eqList);
      lastAgencySyncAt = new Date().toISOString();

      if (alertSetChanged || roadChanged) {
        lastAlertSignatures = nextSignatures;
        lastRoadSignature = nextRoadSig;
        const syncPayload = buildSyncPayload(newlyDetectedCount);
        broadcastSse('alerts:update', nextAlerts);
        broadcastSse('road_status:update', {
          corridors: store.roadStatuses,
          bulletins: cachedCatBiobioBulletins,
          upstreamStatus: cachedUpstreamFeedStatus,
        });
        broadcastSse('state_alerts:sync', syncPayload);
        if (addedAlerts.length > 0 || roadChanged) {
          broadcastSse('alert:realtime_change', {
            addedAlerts,
            roadChanged,
            triggeredAt: lastAgencySyncAt,
          });
        }
        void dispatchRedAlertPushIfNeeded(nextAlerts);
      }
    } catch {
      // Keep sentinel silent on transient upstream network error
    } finally {
      agencySentinelChecking = false;
    }
  };
  setInterval(() => {
    void checkLiveSenapredAndCatBiobio();
  }, AGENCY_SENTINEL_INTERVAL_MS);

  // Background real-time weather telemetry refresh (every 60s for live SSE updates)
  const WEATHER_SENTINEL_INTERVAL_MS = 60_000;
  setInterval(async () => {
    try {
      const [m, t] = await Promise.all([fetchOpenMeteo('menque'), fetchOpenMeteo('tome')]);
      broadcastSse('weather:update', {
        menque: m,
        tome: t,
        updatedAt: new Date().toISOString(),
      });
    } catch {
      // Keep weather loop resilient
    }
  }, WEATHER_SENTINEL_INTERVAL_MS);

  // API Routes
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'GIRD Tomé–Menque',
      timestamp: new Date().toISOString(),
      weatherCachedAt: weatherCache.menque?.lastUpdated ?? null,
      earthquakesCachedAt: earthquakeLastUpdated,
      lastAgencySyncAt,
      nextAgencySyncAt,
      syncIntervalMinutes,
      seismicSentinelThresholdMag: seismicThresholdMag,
      seismicSentinelMaxDistanceKm: seismicMaxDistanceKm,
      seismicSentinelIntervalSec: 45,
      agencySentinelIntervalSec: 60,
      weatherSentinelIntervalSec: 60,
      upstreamStatus: cachedUpstreamFeedStatus,
      sseConnections: sseClients.size,
    });
  });

  app.get('/api/weather', async (req, res) => {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const rawLat = req.query.lat !== undefined ? Number(req.query.lat) : NaN;
    const rawLon = req.query.lon !== undefined ? Number(req.query.lon) : NaN;

    if (req.query.location === 'gps' || (Number.isFinite(rawLat) && Number.isFinite(rawLon))) {
      if (
        !Number.isFinite(rawLat) ||
        !Number.isFinite(rawLon) ||
        rawLat < -90 ||
        rawLat > 90 ||
        rawLon < -180 ||
        rawLon > 180
      ) {
        res.status(400).json({ error: 'Coordenadas GPS inválidas para consultar clima.' });
        return;
      }
      const data = await fetchGpsWeather(rawLat, rawLon, forceRefresh);
      res.json(data);
      return;
    }

    const loc = req.query.location === 'tome' ? 'tome' : 'menque';
    const data = await fetchOpenMeteo(loc);
    res.json(data);
  });

  app.post('/api/weather/refresh', async (req, res) => {
    const body = req.body || {};
    const lat = body.lat !== undefined ? Number(body.lat) : NaN;
    const lon = body.lon !== undefined ? Number(body.lon) : NaN;
    const hasValidGps =
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      lat >= -90 &&
      lat <= 90 &&
      lon >= -180 &&
      lon <= 180;

    const [m, t, gps] = await Promise.all([
      fetchOpenMeteo('menque'),
      fetchOpenMeteo('tome'),
      hasValidGps ? fetchGpsWeather(lat, lon, true) : Promise.resolve(null),
    ]);

    const eqList = earthquakeCache.length ? earthquakeCache : eqData.events;
    cachedAlerts = buildActiveAlerts(m, eqList, store.roadStatuses);
    seedAndMerge48hHistory(cachedAlerts, m, eqList);

    broadcastSse('weather:update', {
      menque: m,
      tome: t,
      updatedAt: new Date().toISOString(),
    });
    broadcastSse('alerts:update', cachedAlerts);

    res.json({
      menque: m,
      tome: t,
      gps,
      updatedAt: new Date().toISOString(),
    });
  });

  app.get('/api/earthquakes', async (_req, res) => {
    const data = await fetchEarthquakes(false);
    res.json({
      ...data,
      syncIntervalMinutes,
      nextSyncAt: nextAgencySyncAt,
    });
  });

  app.post('/api/earthquakes/refresh', async (_req, res) => {
    const eq = await fetchEarthquakes(true);
    broadcastSse('earthquakes:update', eq);
    if (weatherCache.menque) {
      const nextAlerts = buildActiveAlerts(weatherCache.menque, eq.events, store.roadStatuses);
      cachedAlerts = nextAlerts;
      seedAndMerge48hHistory(nextAlerts, weatherCache.menque, eq.events);
      broadcastSse('alerts:update', nextAlerts);
      void dispatchRedAlertPushIfNeeded(nextAlerts);
    }
    res.json({
      ...eq,
      syncIntervalMinutes,
      nextSyncAt: nextAgencySyncAt,
    });
  });

  app.get('/api/alerts', async (_req, res) => {
    const w = weatherCache.menque || menqueWeather;
    if (cachedAlerts.length === 0) {
      const eq = earthquakeCache.length ? earthquakeCache : (await fetchEarthquakes(false)).events;
      cachedAlerts = buildActiveAlerts(w, eq, store.roadStatuses);
      seedAndMerge48hHistory(cachedAlerts, w, eq);
    }
    res.json({
      ...buildSyncPayload(0),
      updatedAt: lastAgencySyncAt,
    });
  });

  app.post('/api/alerts/sync', async (_req, res) => {
    try {
      const payload = await runStateAgencySync(true);
      res.json(payload);
    } catch {
      res.status(503).json({ error: 'No se pudo completar la verificación con organismos estatales.' });
    }
  });

  // Real-Time Bottleneck Corridors & SENAPRED / CAT Biobío Road Status API
  app.get('/api/road-status', (_req, res) => {
    res.json({
      corridors: store.roadStatuses,
      bulletins: cachedCatBiobioBulletins,
      upstreamStatus: cachedUpstreamFeedStatus,
      lastCheckedAt: cachedUpstreamFeedStatus.lastCheckedAt,
    });
  });

  app.post('/api/road-status/sync', async (_req, res) => {
    try {
      const payload = await runStateAgencySync(true);
      res.json({
        corridors: store.roadStatuses,
        bulletins: cachedCatBiobioBulletins,
        upstreamStatus: cachedUpstreamFeedStatus,
        alerts: payload.alerts,
        lastCheckedAt: cachedUpstreamFeedStatus.lastCheckedAt,
      });
    } catch {
      res.status(503).json({ error: 'No se pudo consultar SENAPRED / CAT Biobío en este momento.' });
    }
  });

  app.patch('/api/road-status/:corridorId', (req, res) => {
    const corridorId = String(req.params.corridorId || '').trim();
    const idx = store.roadStatuses.findIndex((r) => r.corridorId === corridorId);
    if (idx === -1) {
      res.status(404).json({ error: 'Corredor vial no encontrado.' });
      return;
    }

    const body = req.body || {};
    const allowedStatuses: RoadCorridorStatus[] = ['despejada', 'con_restriccion', 'bloqueada'];
    if (!allowedStatuses.includes(body.status)) {
      res.status(400).json({ error: 'Estado de vía inválido (use despejada, con_restriccion o bloqueada).' });
      return;
    }

    const nextStatus = body.status as RoadCorridorStatus;
    const roleHeader = String(req.headers['x-gird-role'] || 'vecino');
    const isBrigadeRole = ['brigada', 'coordinador', 'admin'].includes(roleHeader);
    const existing = store.roadStatuses[idx];
    const now = new Date().toISOString();

    const defaultCause =
      nextStatus === 'despejada'
        ? existing.alternateNote
        : existing.status === 'despejada'
          ? 'Obstrucción o restricción vial corregida en vivo desde visor táctico'
          : existing.cause;

    const rawCause = typeof body.cause === 'string' ? body.cause.trim().slice(0, 220) : '';
    const nextCause = rawCause || defaultCause;
    const updatedBy =
      typeof body.updatedBy === 'string' && body.updatedBy.trim()
        ? body.updatedBy.trim().slice(0, 60)
        : isBrigadeRole
          ? 'Brigada / Coordinación en Terreno'
          : 'Reporte Comunitario en Vivo';

    const requestedSource: RoadStatusSource =
      body.source === 'SENAPRED' ||
      body.source === 'CAT_BIOBIO' ||
      body.source === 'BRIGADA_CORRECCION' ||
      body.source === 'REPORTE_VECINAL'
        ? body.source
        : isBrigadeRole
          ? 'BRIGADA_CORRECCION'
          : 'REPORTE_VECINAL';

    const sourceLabel =
      requestedSource === 'SENAPRED'
        ? 'SENAPRED Oficial (Confirmado)'
        : requestedSource === 'CAT_BIOBIO'
          ? 'CAT Biobío (Confirmado)'
          : isBrigadeRole
            ? `Corrección Brigada · ${updatedBy}`
            : `Corrección en Vivo · ${updatedBy}`;

    // If corridor is corrected to despejada, resolve any linked/nearby unresolved via_bloqueada community reports so map & list stay 100% synced
    const updatedReports: CommunityReport[] = [];
    if (nextStatus === 'despejada') {
      store.reports = store.reports.map((rep) => {
        const isLinked =
          rep.id === existing.linkedReportId ||
          (rep.type === 'via_bloqueada' &&
            rep.status !== 'resuelto' &&
            haversineKm(existing.lat, existing.lon, rep.lat, rep.lon) <= 0.95);
        if (isLinked) {
          const resolvedRep: CommunityReport = {
            ...rep,
            status: 'resuelto',
            updatedAt: now,
          };
          updatedReports.push(resolvedRep);
          return resolvedRep;
        }
        return rep;
      });
    }

    const updatedCorridor: RoadCorridorState = {
      ...existing,
      status: nextStatus,
      cause: nextCause,
      source: requestedSource,
      sourceLabel,
      updatedBy,
      updatedAt: now,
      manualOverride: true,
      linkedReportId: nextStatus === 'despejada' ? null : existing.linkedReportId ?? null,
    };

    store.roadStatuses[idx] = updatedCorridor;
    saveStore(store);

    const w = weatherCache.menque || menqueWeather;
    const eqList = earthquakeCache.length ? earthquakeCache : eqData.events;
    cachedAlerts = buildActiveAlerts(w, eqList, store.roadStatuses);
    seedAndMerge48hHistory(cachedAlerts, w, eqList);
    lastAgencySyncAt = now;
    lastAlertSignatures = new Set(cachedAlerts.map((a) => `${a.id}::${a.level}::${a.title}::${a.description}`));
    lastRoadSignature = store.roadStatuses
      .map((r) => `${r.corridorId}:${r.status}:${r.cause}:${r.source}`)
      .join('|');

    for (const rep of updatedReports) {
      broadcastSse('report:updated', rep);
    }
    broadcastSse('road_status:update', {
      corridors: store.roadStatuses,
      bulletins: cachedCatBiobioBulletins,
      upstreamStatus: cachedUpstreamFeedStatus,
      changedCorridorId: corridorId,
    });
    broadcastSse('alerts:update', cachedAlerts);
    broadcastSse('state_alerts:sync', buildSyncPayload(0));

    res.json({
      corridor: updatedCorridor,
      corridors: store.roadStatuses,
      alerts: cachedAlerts,
    });
  });

  app.post('/api/sync-config', (req, res) => {
    const body = req.body || {};
    if (body.intervalMinutes !== undefined) {
      const requestedMinutes = Number(body.intervalMinutes);
      if (requestedMinutes !== 15 && requestedMinutes !== 30) {
        res.status(400).json({ error: 'El intervalo de actualización debe ser 15 o 30 minutos.' });
        return;
      }
      syncIntervalMinutes = requestedMinutes;
    }

    let seismicChanged = false;
    if (body.seismicThresholdMag !== undefined) {
      const requestedMag = Number(body.seismicThresholdMag);
      if (requestedMag !== 3 && requestedMag !== 4 && requestedMag !== 5) {
        res.status(400).json({ error: 'El umbral sísmico debe ser 3, 4 o 5 grados.' });
        return;
      }
      seismicThresholdMag = requestedMag;
      seismicChanged = true;
    }

    if (body.seismicMaxDistanceKm !== undefined) {
      const requestedKm = Number(body.seismicMaxDistanceKm);
      if (requestedKm !== 0 && requestedKm !== 150 && requestedKm !== 250 && requestedKm !== 400) {
        res.status(400).json({ error: 'El radio sísmico debe ser 0 (Todo Chile), 150, 250 o 400 km.' });
        return;
      }
      seismicMaxDistanceKm = requestedKm;
      seismicChanged = true;
    }

    saveDiskCache();

    const lastMs = new Date(lastAgencySyncAt).getTime();
    const targetNextMs = Number.isFinite(lastMs)
      ? Math.max(Date.now() + 5000, lastMs + getSyncIntervalMs())
      : Date.now() + getSyncIntervalMs();
    nextAgencySyncAt = new Date(targetNextMs).toISOString();
    scheduleSyncedAlertsAndQuakes();

    const w = weatherCache.menque || menqueWeather;
    if (seismicChanged) {
      cachedAlerts = buildActiveAlerts(w, earthquakeCache, store.roadStatuses);
      seedAndMerge48hHistory(cachedAlerts, w, earthquakeCache);
    }

    const syncPayload = buildSyncPayload(0);

    broadcastSse('state_alerts:sync', syncPayload);
    res.json(syncPayload);
  });

  // Web Push (VAPID) Subscription & Background Red Alarm Dispatch Routes
  app.get('/api/push/vapid-public-key', (_req, res) => {
    res.json({
      publicKey: VAPID_KEYS.publicKey,
      subscriberCount: pushSubscriptions.length,
    });
  });

  app.post('/api/push/subscribe', (req, res) => {
    const body = req.body || {};
    const sub = body.subscription || body;
    if (!sub || !isValidPushEndpoint(sub.endpoint) || !sub.keys || !isValidPushKey(sub.keys.p256dh) || !isValidPushKey(sub.keys.auth)) {
      res.status(400).json({ error: 'Suscripción Web Push inválida o endpoint no permitido.' });
      return;
    }

    const sector: StoredPushSubscription['sector'] =
      body.sector === 'menque' || body.sector === 'tome' ? body.sector : 'ambos';
    const minLevel: StoredPushSubscription['minLevel'] = body.minLevel === 'naranja' ? 'naranja' : 'rojo';
    const now = new Date().toISOString();

    const existingIdx = pushSubscriptions.findIndex((s) => s.endpoint === sub.endpoint);
    const nextRecord: StoredPushSubscription = {
      endpoint: sub.endpoint,
      expirationTime: typeof sub.expirationTime === 'number' ? sub.expirationTime : null,
      keys: {
        p256dh: String(sub.keys.p256dh).trim(),
        auth: String(sub.keys.auth).trim(),
      },
      sector,
      minLevel,
      createdAt: existingIdx >= 0 ? pushSubscriptions[existingIdx].createdAt : now,
      updatedAt: now,
    };

    if (existingIdx >= 0) {
      pushSubscriptions[existingIdx] = nextRecord;
    } else {
      pushSubscriptions = [nextRecord, ...pushSubscriptions].slice(0, 500);
    }
    savePushSubscriptions();

    res.status(201).json({
      subscribed: true,
      sector: nextRecord.sector,
      minLevel: nextRecord.minLevel,
      subscriberCount: pushSubscriptions.length,
    });
  });

  app.delete('/api/push/subscribe', (req, res) => {
    const endpoint = req.body?.endpoint;
    if (!isValidPushEndpoint(endpoint)) {
      res.status(400).json({ error: 'Endpoint de suscripción inválido.' });
      return;
    }

    const before = pushSubscriptions.length;
    pushSubscriptions = pushSubscriptions.filter((s) => s.endpoint !== endpoint);
    if (pushSubscriptions.length !== before) {
      savePushSubscriptions();
    }

    res.json({
      unsubscribed: true,
      removed: before - pushSubscriptions.length,
      subscriberCount: pushSubscriptions.length,
    });
  });

  app.post('/api/push/test', async (req, res) => {
    const body = req.body || {};
    const requestedEndpoint = body.endpoint;
    let targets: StoredPushSubscription[] = [];

    if (isValidPushEndpoint(requestedEndpoint)) {
      const matched = pushSubscriptions.find((s) => s.endpoint === requestedEndpoint);
      if (matched) {
        targets = [matched];
      }
    } else {
      targets = pushSubscriptions;
    }

    if (targets.length === 0) {
      res.status(404).json({ error: 'No hay dispositivos suscritos para enviar la notificación Push de prueba.' });
      return;
    }

    const sectorLabel =
      body.sector === 'tome' ? 'Tomé Centro y Coliumo' : body.sector === 'menque' ? 'Menque y Dichato' : 'Tomé y Menque';

    const result = await sendWebPushBatch(targets, {
      title: 'ALARMA ROJA · Prueba Push GIRD Tomé–Menque',
      body: `Simulacro de aviso crítico en segundo plano (${sectorLabel}). Toque para abrir alertas y rutas de evacuación.`,
      level: 'rojo',
      hazard: 'incendio',
      sector: sectorLabel,
      url: '/?view=clima#alertas-oficiales-detalle',
      tag: `gird-test-red-${Date.now()}`,
      issuedAt: new Date().toISOString(),
    });

    res.json({
      ...result,
      subscriberCount: pushSubscriptions.length,
    });
  });

  // Live OpenStreetMap Overpass API fire hydrants for Tomé / Menque (6h memory cache)
  let osmHydrantsCache: { data: FireHydrantPoint[]; fetchedAt: number } = { data: [], fetchedAt: 0 };

  app.get('/api/hydrants', async (_req, res) => {
    const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
    if (Date.now() - osmHydrantsCache.fetchedAt < SIX_HOURS_MS && osmHydrantsCache.data.length > 0) {
      res.json({ hydrants: osmHydrantsCache.data, cached: true });
      return;
    }

    try {
      const overpassQuery =
        '[out:json][timeout:10];node["emergency"="fire_hydrant"](-36.70,-73.02,-36.46,-72.68);out body;';
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8500);
      const response = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          Accept: 'application/json',
          'User-Agent': 'GIRD-Tome-Menque/1.0',
        },
        body: `data=${encodeURIComponent(overpassQuery)}`,
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!response.ok) {
        throw new Error(`Overpass HTTP ${response.status}`);
      }

      const json = (await response.json()) as {
        elements?: Array<{
          id: number;
          lat?: number;
          lon?: number;
          tags?: Record<string, string>;
        }>;
      };

      const parsed: FireHydrantPoint[] = (json.elements || [])
        .filter((el) => typeof el.lat === 'number' && typeof el.lon === 'number')
        .map((el) => {
          const tags = el.tags || {};
          const street = tags['addr:street'] || tags['fire_hydrant:position'] || tags['note'] || 'Vía pública Tomé';
          const hydrantType: FireHydrantPoint['hydrantType'] =
            tags['fire_hydrant:type'] === 'underground' ? 'subterraneo' : 'columna';
          return {
            id: `osm-hyd-${el.id}`,
            code: tags.ref ? `OSM-${tags.ref}` : `OSM-${String(el.id).slice(-4)}`,
            address: street,
            sector: tags['addr:city'] || 'Comuna de Tomé',
            lat: Number(el.lat),
            lon: Number(el.lon),
            hydrantType,
            status: 'operativo',
            flowLpm: 1000,
            operator: tags.operator || 'Essbio / Red Pública',
            source: 'OpenStreetMap',
            note: tags['fire_hydrant:diameter'] ? `Diámetro ${tags['fire_hydrant:diameter']}` : undefined,
          };
        });

      osmHydrantsCache = { data: parsed, fetchedAt: Date.now() };
      res.json({ hydrants: parsed, cached: false });
    } catch {
      res.json({ hydrants: osmHydrantsCache.data, cached: true, fallback: true });
    }
  });

  app.get('/api/stream', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ timestamp: new Date().toISOString() })}\n\n`);
    sseClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(`event: heartbeat\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`);
      } catch {
        clearInterval(heartbeat);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  // Community Reports CRUD
  app.get('/api/reports', (_req, res) => {
    res.json({ reports: store.reports });
  });

  app.post('/api/reports', (req, res) => {
    const body = req.body || {};
    const allowedTypes = ['humo', 'fuga_agua_gas', 'via_bloqueada', 'persona_herida', 'marejada', 'corte_electrico'];
    const allowedSeverities: AlertLevel[] = ['verde', 'amarillo', 'naranja', 'rojo'];

    const type = allowedTypes.includes(body.type) ? body.type : 'humo';
    const severity: AlertLevel = allowedSeverities.includes(body.severity) ? body.severity : 'amarillo';
    const title = String(body.title || '').trim().slice(0, 120);
    const description = String(body.description || '').trim().slice(0, 500);
    const sector = String(body.sector || 'Menque').trim().slice(0, 80);
    const reporterName = String(body.reporterName || 'Vecino Anónimo').trim().slice(0, 60);
    const lat = Number(body.lat);
    const lon = Number(body.lon);

    if (!title || title.length < 4) {
      res.status(400).json({ error: 'Debe ingresar un título descriptivo breve.' });
      return;
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -38 || lat > -35 || lon < -75 || lon > -71) {
      res.status(400).json({ error: 'Coordenadas fuera de la zona de cobertura Biobío/Tomé.' });
      return;
    }

    let photoDataUrl: string | undefined;
    if (typeof body.photoDataUrl === 'string' && body.photoDataUrl.length > 0) {
      if (
        /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(body.photoDataUrl) &&
        body.photoDataUrl.length < 1_500_000
      ) {
        photoDataUrl = body.photoDataUrl;
      } else {
        res.status(400).json({ error: 'Formato de fotografía inválido o excede límite permitido.' });
        return;
      }
    }

    const now = new Date().toISOString();
    const newReport: CommunityReport = {
      id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      title,
      description: description || 'Sin detalle adicional.',
      sector,
      lat,
      lon,
      status: 'reportado',
      severity,
      reporterName,
      createdAt: now,
      updatedAt: now,
      photoDataUrl,
    };

    store.reports = [newReport, ...store.reports].slice(0, 100);
    if (newReport.type === 'via_bloqueada') {
      const roadSync = reconcileRoadStatusesWithSignals(
        store.roadStatuses,
        store.reports,
        cachedCatBiobioBulletins
      );
      if (roadSync.changed) {
        store.roadStatuses = roadSync.list;
        const w = weatherCache.menque || menqueWeather;
        const eqList = earthquakeCache.length ? earthquakeCache : eqData.events;
        cachedAlerts = buildActiveAlerts(w, eqList, store.roadStatuses);
        seedAndMerge48hHistory(cachedAlerts, w, eqList);
        broadcastSse('road_status:update', {
          corridors: store.roadStatuses,
          bulletins: cachedCatBiobioBulletins,
          upstreamStatus: cachedUpstreamFeedStatus,
        });
        broadcastSse('alerts:update', cachedAlerts);
      }
    }
    saveStore(store);
    broadcastSse('report:created', newReport);
    res.status(201).json(newReport);
  });

  app.patch('/api/reports/:id/status', (req, res) => {
    const role = String(req.headers['x-gird-role'] || 'vecino');
    if (!['brigada', 'coordinador', 'admin'].includes(role)) {
      res.status(403).json({ error: 'Se requiere rol Brigada o Coordinador para validar o cambiar el estado de reportes.' });
      return;
    }
    const allowedStatuses: ReportStatus[] = ['reportado', 'verificado', 'en_respuesta', 'resuelto'];
    const nextStatus = req.body?.status;
    if (!allowedStatuses.includes(nextStatus)) {
      res.status(400).json({ error: 'Estado inválido.' });
      return;
    }

    const idx = store.reports.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Reporte no encontrado.' });
      return;
    }

    store.reports[idx] = {
      ...store.reports[idx],
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    if (store.reports[idx].type === 'via_bloqueada') {
      if (nextStatus === 'resuelto') {
        store.roadStatuses = store.roadStatuses.map((r) =>
          r.linkedReportId === store.reports[idx].id ? { ...r, manualOverride: false } : r
        );
      }
      const roadSync = reconcileRoadStatusesWithSignals(
        store.roadStatuses,
        store.reports,
        cachedCatBiobioBulletins
      );
      if (roadSync.changed) {
        store.roadStatuses = roadSync.list;
        const w = weatherCache.menque || menqueWeather;
        const eqList = earthquakeCache.length ? earthquakeCache : eqData.events;
        cachedAlerts = buildActiveAlerts(w, eqList, store.roadStatuses);
        seedAndMerge48hHistory(cachedAlerts, w, eqList);
        broadcastSse('road_status:update', {
          corridors: store.roadStatuses,
          bulletins: cachedCatBiobioBulletins,
          upstreamStatus: cachedUpstreamFeedStatus,
        });
        broadcastSse('alerts:update', cachedAlerts);
      }
    }
    saveStore(store);
    broadcastSse('report:updated', store.reports[idx]);
    res.json(store.reports[idx]);
  });

  // Vulnerable Neighbors Registry (Ley 19.628 privacy guard)
  app.get('/api/vulnerable', (req, res) => {
    const role = String(req.headers['x-gird-role'] || 'vecino');
    const isAuthorized = ['brigada', 'coordinador', 'admin'].includes(role);
    const records = store.vulnerable.map((v) =>
      isAuthorized
        ? v
        : {
            ...v,
            assistanceNote: 'Detalle protegido por Ley 19.628 (visible solo para Brigada Vecinal / Coordinador).',
            lat: Math.round(v.lat * 100) / 100,
            lon: Math.round(v.lon * 100) / 100,
          }
    );
    res.json({ records, authorizedView: isAuthorized });
  });

  app.post('/api/vulnerable', (req, res) => {
    const body = req.body || {};
    const allowedNeeds = ['movilidad_reducida', 'adulto_mayor_solo', 'oxigeno_dependiente', 'discapacidad_auditiva_visual'];
    if (body.consentLey19628 !== true) {
      res.status(400).json({ error: 'Debe otorgar consentimiento explícito conforme a la Ley 19.628 de Protección de Datos.' });
      return;
    }
    const alias = String(body.alias || '').trim().slice(0, 60);
    const sector = String(body.sector || 'Menque').trim().slice(0, 60);
    const assistanceNote = String(body.assistanceNote || '').trim().slice(0, 240);
    const needCategory = allowedNeeds.includes(body.needCategory) ? body.needCategory : 'adulto_mayor_solo';
    const lat = Number(body.lat) || MENQUE_COORDS.lat;
    const lon = Number(body.lon) || MENQUE_COORDS.lon;

    if (!alias || !assistanceNote) {
      res.status(400).json({ error: 'Complete identificador/alias y nota de asistencia prioritaria.' });
      return;
    }

    const record: VulnerableNeighbor = {
      id: `vuln-${Date.now()}`,
      alias,
      sector,
      needCategory,
      assistanceNote,
      lat,
      lon,
      consentLey19628: true,
      assignedBrigade: `Brigada Vecinal ${sector}`,
      createdAt: new Date().toISOString(),
    };

    store.vulnerable = [record, ...store.vulnerable].slice(0, 100);
    saveStore(store);
    broadcastSse('vulnerable:created', { id: record.id, sector: record.sector });
    res.status(201).json(record);
  });

  // Post-Emergency Neighborhood Check-in Board ("Estoy a salvo / Necesito apoyo")
  app.get('/api/checkins', (_req, res) => {
    res.json({ checkins: store.checkins });
  });

  app.post('/api/checkins', (req, res) => {
    const body = req.body || {};
    const familyName = String(body.familyName || '').trim().slice(0, 60);
    const sector = String(body.sector || 'Menque').trim().slice(0, 60);
    const note = String(body.note || '').trim().slice(0, 280);
    const peopleCountRaw = Number(body.peopleCount);
    const peopleCount = Number.isInteger(peopleCountRaw) && peopleCountRaw >= 1 && peopleCountRaw <= 40 ? peopleCountRaw : 1;
    const status: SafeCheckinStatus = body.status === 'necesita_apoyo' ? 'necesita_apoyo' : 'a_salvo';
    const lat = Number(body.lat);
    const lon = Number(body.lon);
    const gpsAttached = Boolean(body.gpsAttached);

    if (familyName.length < 2) {
      res.status(400).json({ error: 'Ingrese el nombre de la familia o persona (mínimo 2 caracteres).' });
      return;
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -38 || lat > -35 || lon < -75 || lon > -71) {
      res.status(400).json({ error: 'Coordenadas fuera de la zona de cobertura Biobío/Tomé.' });
      return;
    }

    const now = new Date().toISOString();
    const record: SafeCheckinRecord = {
      id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      familyName,
      peopleCount,
      sector: sector || 'Menque',
      status,
      note,
      lat,
      lon,
      gpsAttached,
      createdAt: now,
      updatedAt: now,
      resolvedByBrigade: false,
    };

    store.checkins = [record, ...store.checkins].slice(0, 200);
    saveStore(store);
    broadcastSse('checkin:created', record);
    res.status(201).json(record);
  });

  app.patch('/api/checkins/:id', (req, res) => {
    const role = String(req.headers['x-gird-role'] || 'vecino');
    if (!['brigada', 'coordinador', 'admin'].includes(role)) {
      res.status(403).json({ error: 'Se requiere rol Brigada o Coordinador para actualizar el estado de asistencia.' });
      return;
    }

    const idx = store.checkins.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Registro vecinal no encontrado.' });
      return;
    }

    const body = req.body || {};
    const existing = store.checkins[idx];
    const nextStatus: SafeCheckinStatus =
      body.status === 'a_salvo' || body.status === 'necesita_apoyo' ? body.status : existing.status;
    const resolvedByBrigade =
      typeof body.resolvedByBrigade === 'boolean' ? body.resolvedByBrigade : existing.resolvedByBrigade;

    store.checkins[idx] = {
      ...existing,
      status: nextStatus,
      resolvedByBrigade,
      updatedAt: new Date().toISOString(),
    };
    saveStore(store);
    broadcastSse('checkin:updated', store.checkins[idx]);
    res.json(store.checkins[idx]);
  });

  // Live Shelters & Capacity Management (Menque & Tomé)
  app.get('/api/shelters', (_req, res) => {
    res.json({ shelters: store.shelters });
  });

  app.patch('/api/shelters/:id', (req, res) => {
    const role = String(req.headers['x-gird-role'] || 'vecino');
    if (!['brigada', 'coordinador', 'admin'].includes(role)) {
      res.status(403).json({
        error: 'Se requiere rol Brigada o Coordinador para actualizar cupos o estado de albergues.',
      });
      return;
    }

    const idx = store.shelters.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Albergue no encontrado.' });
      return;
    }

    const existing = store.shelters[idx];
    const body = req.body || {};
    const allowedStatuses: ShelterStatus[] = ['abierto', 'preparacion', 'lleno', 'cerrado'];
    let nextStatus: ShelterStatus = allowedStatuses.includes(body.status) ? body.status : existing.status;

    let nextOccupied = existing.occupied;
    if (body.occupied !== undefined) {
      const parsedOcc = Number(body.occupied);
      if (!Number.isFinite(parsedOcc) || parsedOcc < 0 || parsedOcc > existing.capacity * 2) {
        res.status(400).json({ error: 'Cantidad de albergados fuera de rango válido.' });
        return;
      }
      nextOccupied = Math.round(parsedOcc);
      if (nextOccupied >= existing.capacity && body.status === undefined && existing.status === 'abierto') {
        nextStatus = 'lleno';
      } else if (nextOccupied < existing.capacity && body.status === undefined && existing.status === 'lleno') {
        nextStatus = 'abierto';
      }
    }

    const hasWater = typeof body.hasWater === 'boolean' ? body.hasWater : existing.hasWater;
    const hasGenerator = typeof body.hasGenerator === 'boolean' ? body.hasGenerator : existing.hasGenerator;
    const urgentNeeds = Array.isArray(body.urgentNeeds)
      ? body.urgentNeeds
          .filter((item: unknown): item is string => typeof item === 'string')
          .map((item: string) => item.trim().slice(0, 60))
          .filter(Boolean)
          .slice(0, 6)
      : existing.urgentNeeds;
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 240) : existing.notes;

    store.shelters[idx] = {
      ...existing,
      status: nextStatus,
      occupied: nextOccupied,
      hasWater,
      hasGenerator,
      urgentNeeds,
      notes,
      updatedAt: new Date().toISOString(),
    };
    saveStore(store);
    broadcastSse('shelter:updated', store.shelters[idx]);
    res.json(store.shelters[idx]);
  });

  // Brigade Shifts, Vehicles & Field Equipment Control
  app.get('/api/brigade-resources', (_req, res) => {
    res.json({ resources: store.brigadeResources });
  });

  app.post('/api/brigade-resources', (req, res) => {
    const role = String(req.headers['x-gird-role'] || 'vecino');
    if (!['brigada', 'coordinador', 'admin'].includes(role)) {
      res.status(403).json({
        error: 'Se requiere rol Brigada o Coordinador para registrar turnos o unidades de respuesta.',
      });
      return;
    }

    const body = req.body || {};
    const allowedCategories: BrigadeResourceCategory[] = [
      'turno_personal',
      'vehiculo',
      'equipo_bomba',
      'radio_energia',
    ];
    const allowedStatuses: BrigadeResourceStatus[] = ['operativo', 'en_terreno', 'recarga', 'fuera_servicio'];

    const name = String(body.name || '').trim().slice(0, 80);
    const code = String(body.code || '').trim().toUpperCase().slice(0, 16);
    const category: BrigadeResourceCategory = allowedCategories.includes(body.category)
      ? body.category
      : 'turno_personal';
    const sector = String(body.sector || 'Menque').trim().slice(0, 60);
    const leaderOrOperator = String(body.leaderOrOperator || '').trim().slice(0, 60);
    const shiftSchedule = String(body.shiftSchedule || 'Turno activo').trim().slice(0, 60);
    const note = String(body.note || '').trim().slice(0, 200);
    const status: BrigadeResourceStatus = allowedStatuses.includes(body.status) ? body.status : 'operativo';
    const personnelRaw = Number(body.personnelCount);
    const personnelCount = Number.isInteger(personnelRaw) && personnelRaw >= 0 && personnelRaw <= 60 ? personnelRaw : 2;
    const fuelRaw = Number(body.fuelOrBatteryPct);
    const fuelOrBatteryPct = Number.isFinite(fuelRaw) ? Math.max(0, Math.min(100, Math.round(fuelRaw))) : 100;

    if (name.length < 3 || leaderOrOperator.length < 2) {
      res.status(400).json({ error: 'Ingrese el nombre de la unidad o turno y su responsable.' });
      return;
    }

    const created: BrigadeResourceRecord = {
      id: `brg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code: code || `UNI-${Math.floor(10 + Math.random() * 89)}`,
      name,
      category,
      sector: sector || 'Menque',
      leaderOrOperator,
      shiftSchedule: shiftSchedule || 'Turno activo',
      personnelCount,
      fuelOrBatteryPct,
      status,
      note: note || 'Sin observaciones adicionales.',
      updatedAt: new Date().toISOString(),
    };

    store.brigadeResources = [created, ...store.brigadeResources].slice(0, 60);
    saveStore(store);
    broadcastSse('brigade:created', created);
    res.status(201).json(created);
  });

  app.patch('/api/brigade-resources/:id', (req, res) => {
    const role = String(req.headers['x-gird-role'] || 'vecino');
    if (!['brigada', 'coordinador', 'admin'].includes(role)) {
      res.status(403).json({
        error: 'Se requiere rol Brigada o Coordinador para actualizar turnos o estado de equipos.',
      });
      return;
    }

    const idx = store.brigadeResources.findIndex((b) => b.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Recurso de brigada no encontrado.' });
      return;
    }

    const existing = store.brigadeResources[idx];
    const body = req.body || {};
    const allowedStatuses: BrigadeResourceStatus[] = ['operativo', 'en_terreno', 'recarga', 'fuera_servicio'];

    const status: BrigadeResourceStatus = allowedStatuses.includes(body.status) ? body.status : existing.status;
    let fuelOrBatteryPct = existing.fuelOrBatteryPct;
    if (body.fuelOrBatteryPct !== undefined) {
      const parsedFuel = Number(body.fuelOrBatteryPct);
      if (!Number.isFinite(parsedFuel) || parsedFuel < 0 || parsedFuel > 100) {
        res.status(400).json({ error: 'El nivel de combustible o batería debe estar entre 0 y 100%.' });
        return;
      }
      fuelOrBatteryPct = Math.round(parsedFuel);
    }

    const leaderOrOperator =
      typeof body.leaderOrOperator === 'string' && body.leaderOrOperator.trim().length >= 2
        ? body.leaderOrOperator.trim().slice(0, 60)
        : existing.leaderOrOperator;
    const shiftSchedule =
      typeof body.shiftSchedule === 'string' && body.shiftSchedule.trim()
        ? body.shiftSchedule.trim().slice(0, 60)
        : existing.shiftSchedule;
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 200) : existing.note;

    store.brigadeResources[idx] = {
      ...existing,
      status,
      fuelOrBatteryPct,
      leaderOrOperator,
      shiftSchedule,
      note,
      updatedAt: new Date().toISOString(),
    };
    saveStore(store);
    broadcastSse('brigade:updated', store.brigadeResources[idx]);
    res.json(store.brigadeResources[idx]);
  });

  const httpServer = http.createServer(app);

  // Vite dev middleware or static dist serving
  const isProd = process.env.NODE_ENV === 'production';
  const isHmrDisabled =
    process.env.DISABLE_HMR === 'true' || Boolean(process.env.K_SERVICE || process.env.APP_URL);
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: isHmrDisabled ? false : { server: httpServer },
        hmr: !isHmrDisabled,
      },
      appType: 'spa',
    });
    if (isHmrDisabled) {
      const viteClientNoHmr = `
const sheetsMap = new Map();
let lastInsertedStyle;
export const updateStyle = (id, content) => {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
};
export const removeStyle = (id) => {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
};
export const createHotContext = () => ({ data: {}, accept(){}, dispose(){}, prune(){}, invalidate(){}, decline(){}, on(){}, off(){}, send(){} });
export const injectQuery = (url, queryToInject) => {
  if (!queryToInject || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
};
export class ErrorOverlay {}
`.trim();
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.type('application/javascript').send(viteClientNoHmr);
      });
    }
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(
      `GIRD Tomé–Menque server listening on http://0.0.0.0:${PORT} (Menque T=${menqueWeather.current.temperature}°C, Tomé T=${tomeWeather.current.temperature}°C, Quakes=${eqData.events.length})`
    );
  });
}

startServer();
