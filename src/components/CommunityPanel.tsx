import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  CloudOff,
  Copy,
  Crosshair,
  Droplets,
  FileText,
  Fuel,
  HeartHandshake,
  LocateFixed,
  Lock,
  MapPin,
  MessageSquarePlus,
  Pencil,
  PhoneCall,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Shield,
  Trash2,
  Truck,
  UserCheck,
  Users,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { CRITICAL_INFRA, haversineDistanceMeters, SUPPLY_ZONES } from '../data/tomeMenqueGeoJson';
import { enqueueOfflineCheckin, enqueueOfflineReport } from '../utils/offlineMapCache';
import type {
  AlertLevel,
  BrigadeResourceCategory,
  BrigadeResourceRecord,
  BrigadeResourceStatus,
  CommunityReport,
  LocalEmergencyContact,
  LocalEmergencySectorMacro,
  LocalEmergencySupportType,
  PendingOfflineCheckin,
  PendingOfflineReport,
  ReportStatus,
  SafeCheckinRecord,
  SafeCheckinStatus,
  ShelterRecord,
  ShelterStatus,
  UserRole,
  VulnerableNeighbor,
} from '../types/gird';

interface CommunityPanelProps {
  role: UserRole;
  onChangeRole: (role: UserRole) => void;
  reports: CommunityReport[];
  vulnerableRecords: VulnerableNeighbor[];
  checkins?: SafeCheckinRecord[];
  shelters?: ShelterRecord[];
  brigadeResources?: BrigadeResourceRecord[];
  pendingOfflineReports?: PendingOfflineReport[];
  pendingOfflineCheckins?: PendingOfflineCheckin[];
  isSyncingOfflineQueue?: boolean;
  onSyncOfflineQueue?: () => void;
  selectedLocation: [number, number];
  onReportCreated: (rep: CommunityReport) => void;
  onReportStatusChanged: (rep: CommunityReport) => void;
  onVulnerableCreated: () => void;
  onCheckinCreated?: (checkin: SafeCheckinRecord) => void;
  onCheckinUpdated?: (checkin: SafeCheckinRecord) => void;
  onShelterUpdated?: (shelter: ShelterRecord) => void;
  onBrigadeCreated?: (resource: BrigadeResourceRecord) => void;
  onBrigadeUpdated?: (resource: BrigadeResourceRecord) => void;
  onOpenDailyBriefing?: () => void;
}

const REPORT_TYPE_LABELS: Record<CommunityReport['type'], string> = {
  humo: 'Columna de humo / Fuego',
  via_bloqueada: 'Vía o camino bloqueado',
  fuga_agua_gas: 'Fuga de agua APR o gas',
  persona_herida: 'Persona herida / Atrapada',
  marejada: 'Marejada / Rebalse costero',
  corte_electrico: 'Corte eléctrico / Postes caídos',
};

const STATUS_LABELS: Record<ReportStatus, string> = {
  reportado: 'Reportado',
  verificado: 'Verificado',
  en_respuesta: 'En respuesta',
  resuelto: 'Resuelto',
};

const SHELTER_STATUS_META: Record<
  ShelterStatus,
  { label: string; badgeClass: string }
> = {
  abierto: {
    label: 'Abierto',
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  preparacion: {
    label: 'En preparación',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  },
  lleno: {
    label: 'Lleno / Sin cupo',
    badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  },
  cerrado: {
    label: 'Cerrado',
    badgeClass: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
};

const BRIGADE_CATEGORY_LABELS: Record<BrigadeResourceCategory, string> = {
  turno_personal: 'Turnos',
  vehiculo: 'Vehículos',
  equipo_bomba: 'Bombas y agua',
  radio_energia: 'Radio / Energía',
};

const BRIGADE_STATUS_META: Record<
  BrigadeResourceStatus,
  { label: string; badgeClass: string }
> = {
  operativo: {
    label: 'Operativo',
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  en_terreno: {
    label: 'En terreno',
    badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  },
  recarga: {
    label: 'En recarga',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  },
  fuera_servicio: {
    label: 'Fuera de servicio',
    badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  },
};

const LOCAL_DIRECTORY_STORAGE_KEY = 'gird_tome_local_directory_v1';

const SUPPORT_TYPE_LABELS: Record<LocalEmergencySupportType, string> = {
  movilidad_traslado: 'Movilidad reducida / Traslado',
  electrodependiente: 'Electrodependiente / Oxígeno',
  salud_posta: 'Salud rural / Posta / SAMU',
  brigada_evacuacion: 'Brigada / Evacuación',
  apr_agua: 'APR / Agua y respaldo',
  jjvv_vecinal: 'JJVV / Red vecinal',
};

const SUBSECTOR_SUGGESTIONS: Record<LocalEmergencySectorMacro, string[]> = {
  Menque: ['Menque Alto', 'Menque Bajo', 'Menque Centro', 'Camino Menque / Rafael'],
  Tomé: ['Tomé Centro', 'Tomé Alto', 'Dichato', 'Coliumo', 'Cocholgüe', 'Bellavista'],
};

const DEFAULT_LOCAL_DIRECTORY: LocalEmergencyContact[] = [
  {
    id: 'dir-menque-brigada',
    contactName: 'Enlace Brigada Vecinal Menque Alto',
    roleOrUnit: 'Coordinación de Evacuación Rural',
    macroSector: 'Menque',
    subSector: 'Menque Alto',
    phone: '+56 9 4100 0101',
    altChannel: 'VHF 146.520 MHz',
    supportType: 'brigada_evacuacion',
    vulnerableFocus:
      'Evacuación asistida en camioneta 4x4 para adultos mayores y vecinos con movilidad reducida en caminos forestales.',
    availability: '24/7 en alerta amarilla/roja',
    isDefault: true,
    updatedAt: '2026-11-24T00:00:00Z',
  },
  {
    id: 'dir-menque-apr',
    contactName: 'Operador Red APR Menque Bajo',
    roleOrUnit: 'Comité Agua Potable Rural Menque',
    macroSector: 'Menque',
    subSector: 'Menque Bajo',
    phone: '+56 9 4100 0102',
    altChannel: 'Radio Canal 2 APR',
    supportType: 'apr_agua',
    vulnerableFocus:
      'Prioridad de reparto de agua potable y coordinación de respaldo eléctrico para hogares con pacientes postrados.',
    availability: '07:00 – 22:00 / Guardias de emergencia',
    isDefault: true,
    updatedAt: '2026-11-24T00:00:00Z',
  },
  {
    id: 'dir-menque-salud',
    contactName: 'Enlace Posta Rural / Ronda Médica Menque',
    roleOrUnit: 'SAMU Biobío / Posta Rafael',
    macroSector: 'Menque',
    subSector: 'Camino Menque / Rafael',
    phone: '131',
    altChannel: 'Radio Posta Rafael · Central SAMU',
    supportType: 'salud_posta',
    vulnerableFocus:
      'Despacho de ambulancia rural, reposición de oxígeno domiciliario y atención prioritaria de pacientes crónicos.',
    availability: '24/7 Urgencias SAMU',
    isDefault: true,
    updatedAt: '2026-11-24T00:00:00Z',
  },
  {
    id: 'dir-menque-bomberos-5',
    contactName: '5ª Compañía de Bomberos (Sector Menque)',
    roleOrUnit: 'Cuerpo de Bomberos de Tomé',
    macroSector: 'Menque',
    subSector: 'Menque Centro',
    phone: '132',
    altChannel: 'Central Alarmas Tomé · Grilla M3',
    supportType: 'brigada_evacuacion',
    vulnerableFocus:
      'Rescate, apertura de rutas bloqueadas y protección prioritaria de viviendas IUF con residentes vulnerables.',
    availability: '24/7 Despacho Central',
    isDefault: true,
    updatedAt: '2026-11-24T00:00:00Z',
  },
  {
    id: 'dir-tome-hospital-electro',
    contactName: 'Programa Electrodependientes – Hospital de Tomé',
    roleOrUnit: 'Urgencia y Red Asistencial Talcahuano',
    macroSector: 'Tomé',
    subSector: 'Tomé Centro',
    phone: '+56 41 272 4800',
    altChannel: 'SAMU 131',
    supportType: 'electrodependiente',
    vulnerableFocus:
      'Activación de traslado clínico o equipo de respaldo energético ante cortes prolongados de suministro eléctrico.',
    availability: '24/7 Urgencia Hospitalaria',
    isDefault: true,
    updatedAt: '2026-11-24T00:00:00Z',
  },
  {
    id: 'dir-tome-municipal-grd',
    contactName: 'Dirección de Seguridad Pública y GRD Tomé',
    roleOrUnit: 'Ilustre Municipalidad de Tomé',
    macroSector: 'Tomé',
    subSector: 'Tomé Centro / Borde Costero',
    phone: '+56 41 265 7198',
    altChannel: 'Fono Seguridad 1421',
    supportType: 'movilidad_traslado',
    vulnerableFocus:
      'Vehículos municipales de apoyo para evacuación desde zona ZAIT hacia puntos de encuentro altos y albergues.',
    availability: '24/7 Central Municipal',
    isDefault: true,
    updatedAt: '2026-11-24T00:00:00Z',
  },
  {
    id: 'dir-tome-jjvv-alto',
    contactName: 'Coordinación JJVV Tomé Alto & Coliumo',
    roleOrUnit: 'Red Vecinal de Apoyo Mutuo',
    macroSector: 'Tomé',
    subSector: 'Tomé Alto / Coliumo',
    phone: '+56 9 4100 0203',
    altChannel: 'Red Vecinal VHF / WhatsApp Sectorial',
    supportType: 'jjvv_vecinal',
    vulnerableFocus:
      'Verificación puerta a puerta de adultos mayores viviendo solos y vecinos con discapacidad auditiva o visual.',
    availability: 'Activa ante sismo ≥ V o alarma incendio',
    isDefault: true,
    updatedAt: '2026-11-24T00:00:00Z',
  },
  {
    id: 'dir-tome-dichato-traslado',
    contactName: 'Red de Apoyo Traslado Costero (Dichato – Cocholgüe)',
    roleOrUnit: 'Coordinación Costera Norte',
    macroSector: 'Tomé',
    subSector: 'Dichato / Cocholgüe',
    phone: '+56 9 4100 0204',
    altChannel: '1ª y 2ª Cía Bomberos 132',
    supportType: 'movilidad_traslado',
    vulnerableFocus:
      'Traslado prioritario en vehículos vecinales desde borde costero inundable hacia zonas seguras sobre cota 30 m.',
    availability: '24/7 en alerta SHOA / Marejadas',
    isDefault: true,
    updatedAt: '2026-11-24T00:00:00Z',
  },
];

function sanitizeTelHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

function classifyMacroSector(sectorText: string): LocalEmergencySectorMacro {
  return sectorText.toLowerCase().includes('menque') ? 'Menque' : 'Tomé';
}

const APR_AUTONOMY_STORAGE_KEY = 'gird_tome_apr_autonomy_v1';

interface AprAutonomyState {
  waterReservePct: number;
  batteryOrFuelHours: number;
  onBackupPower: boolean;
}

interface AprNodeSeed {
  id: string;
  code: string;
  name: string;
  sector: string;
  lat: number;
  lon: number;
  capacityLiters: number;
  powerSourceLabel: string;
  defaultWaterPct: number;
  defaultBackupHours: number;
}

const BASE_APR_NODES: AprNodeSeed[] = [
  ...SUPPLY_ZONES.map((z) => ({
    id: z.id,
    code: z.code,
    name: z.name,
    sector: z.sector,
    lat: z.lat,
    lon: z.lon,
    capacityLiters: z.waterLiters,
    powerSourceLabel: z.powerBackup,
    defaultWaterPct: z.operationalStatus === 'operativo' ? 88 : 56,
    defaultBackupHours: z.id.includes('menque') ? 48 : z.id.includes('tome') ? 72 : 24,
  })),
  ...CRITICAL_INFRA.filter((inf) => inf.id === 'inf-repetidora-menque').map((rep) => ({
    id: rep.id,
    code: rep.shortBadge || 'VHF',
    name: rep.name,
    sector: rep.sector,
    lat: rep.lat,
    lon: rep.lon,
    capacityLiters: 0,
    powerSourceLabel: 'Banco Litio + Panel Solar 146.520 MHz',
    defaultWaterPct: 100,
    defaultBackupHours: 72,
  })),
];

function buildDefaultAutonomyMap(): Record<string, AprAutonomyState> {
  return Object.fromEntries(
    BASE_APR_NODES.map((n) => [
      n.id,
      {
        waterReservePct: n.defaultWaterPct,
        batteryOrFuelHours: n.defaultBackupHours,
        onBackupPower: n.id === 'inf-repetidora-menque',
      },
    ])
  );
}

export const CommunityPanel: React.FC<CommunityPanelProps> = ({
  role,
  onChangeRole,
  reports,
  vulnerableRecords,
  checkins = [],
  shelters = [],
  brigadeResources = [],
  pendingOfflineReports = [],
  pendingOfflineCheckins = [],
  isSyncingOfflineQueue = false,
  onSyncOfflineQueue,
  selectedLocation,
  onReportCreated,
  onReportStatusChanged,
  onVulnerableCreated,
  onCheckinCreated,
  onCheckinUpdated,
  onShelterUpdated,
  onBrigadeCreated,
  onBrigadeUpdated,
  onOpenDailyBriefing,
}) => {
  const [statusFilter, setStatusFilter] = useState<'todos' | ReportStatus>('todos');
  const [type, setType] = useState<CommunityReport['type']>('humo');
  const [severity, setSeverity] = useState<AlertLevel>('naranja');
  const [sector, setSector] = useState('Menque');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');
  const [submitMsg, setSubmitMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Post-emergency check-in board state
  const [checkinFilter, setCheckinFilter] = useState<'todos' | SafeCheckinStatus>('todos');
  const [chkFamily, setChkFamily] = useState('');
  const [chkPeople, setChkPeople] = useState(2);
  const [chkSector, setChkSector] = useState('Menque');
  const [chkStatus, setChkStatus] = useState<SafeCheckinStatus>('a_salvo');
  const [chkNote, setChkNote] = useState('');
  const [chkMsg, setChkMsg] = useState('');
  const [chkSubmitting, setChkSubmitting] = useState(false);

  // Automatic GPS Geolocation Attachment State for New Reports
  const sectorManuallyEditedRef = useRef(false);
  const [autoAttachGps, setAutoAttachGps] = useState<boolean>(true);
  const [coordSource, setCoordSource] = useState<'gps' | 'map'>('gps');
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'ready' | 'out_of_bounds' | 'error'>('idle');
  const [gpsFix, setGpsFix] = useState<{
    lat: number;
    lon: number;
    accuracyM: number;
    capturedAt: string;
    inBounds: boolean;
  } | null>(null);
  const [gpsErrorMsg, setGpsErrorMsg] = useState<string>('');

  const isWithinBiobioCoverage = useCallback((lat: number, lon: number) => {
    return lat >= -38 && lat <= -35 && lon >= -75 && lon <= -71;
  }, []);

  const inferSectorFromCoords = useCallback((lat: number, lon: number): string => {
    const anchors: Array<{ name: string; lat: number; lon: number }> = [
      { name: 'Menque', lat: -36.5085, lon: -72.9275 },
      { name: 'Dichato', lat: -36.5445, lon: -72.9335 },
      { name: 'Coliumo', lat: -36.5565, lon: -72.957 },
      { name: 'Cocholguín', lat: -36.5935, lon: -72.9765 },
      { name: 'Tomé Centro', lat: -36.6176, lon: -72.9569 },
      { name: 'Punta de Parra', lat: -36.658, lon: -72.9755 },
      { name: 'Rafael', lat: -36.6285, lon: -72.796 },
    ];
    let best = anchors[0];
    let minMeters = Infinity;
    for (const a of anchors) {
      const dist = haversineDistanceMeters(lat, lon, a.lat, a.lon);
      if (dist < minMeters) {
        minMeters = dist;
        best = a;
      }
    }
    return best.name;
  }, []);

  const captureGpsCoordinates = useCallback(
    (options?: { switchSourceOnSuccess?: boolean }): Promise<{
      lat: number;
      lon: number;
      accuracyM: number;
      inBounds: boolean;
    } | null> => {
      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        setGpsStatus('error');
        setGpsErrorMsg('Este navegador no soporta geolocalización; se usarán coordenadas del mapa.');
        setCoordSource('map');
        return Promise.resolve(null);
      }

      setGpsStatus('locating');
      setGpsErrorMsg('');

      return new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const lat = Number(pos.coords.latitude.toFixed(6));
            const lon = Number(pos.coords.longitude.toFixed(6));
            const accuracyM = Math.max(1, Math.round(pos.coords.accuracy || 15));
            const inBounds = isWithinBiobioCoverage(lat, lon);
            const fix = {
              lat,
              lon,
              accuracyM,
              capturedAt: new Date().toISOString(),
              inBounds,
            };
            setGpsFix(fix);
            if (inBounds) {
              setGpsStatus('ready');
              setGpsErrorMsg('');
              if (options?.switchSourceOnSuccess !== false) {
                setCoordSource('gps');
              }
              if (!sectorManuallyEditedRef.current) {
                setSector(inferSectorFromCoords(lat, lon));
              }
            } else {
              setGpsStatus('out_of_bounds');
              setGpsErrorMsg(
                `GPS detectado (${lat.toFixed(4)}, ${lon.toFixed(4)}) fuera de la cobertura Biobío/Tomé; se usará el punto del mapa para el despacho.`
              );
              setCoordSource('map');
            }
            resolve({ lat, lon, accuracyM, inBounds });
          },
          (err) => {
            let reason = 'No se pudo obtener ubicación GPS; usando punto del mapa.';
            if (err.code === err.PERMISSION_DENIED) {
              reason = 'Permiso de ubicación denegado; usando coordenadas seleccionadas en el mapa.';
            } else if (err.code === err.TIMEOUT) {
              reason = 'Tiempo de espera GPS agotado; usando punto del mapa.';
            }
            setGpsStatus('error');
            setGpsErrorMsg(reason);
            setCoordSource('map');
            resolve(null);
          },
          {
            enableHighAccuracy: true,
            timeout: 5500,
            maximumAge: 30000,
          }
        );
      });
    },
    [inferSectorFromCoords, isWithinBiobioCoverage]
  );

  useEffect(() => {
    if (autoAttachGps && gpsStatus === 'idle') {
      void captureGpsCoordinates({ switchSourceOnSuccess: true });
    }
  }, [autoAttachGps, gpsStatus, captureGpsCoordinates]);

  // APR & Energy Reserve Autonomy State
  const [aprStates, setAprStates] = useState<Record<string, AprAutonomyState>>(() => {
    const defaults = buildDefaultAutonomyMap();
    try {
      const raw = localStorage.getItem(APR_AUTONOMY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return { ...defaults, ...parsed };
        }
      }
    } catch {
      // Ignore storage error
    }
    return defaults;
  });

  const updateAprNode = (id: string, patch: Partial<AprAutonomyState>) => {
    setAprStates((prev) => {
      const next = {
        ...prev,
        [id]: { ...(prev[id] || { waterReservePct: 80, batteryOrFuelHours: 24, onBackupPower: false }), ...patch },
      };
      try {
        localStorage.setItem(APR_AUTONOMY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const resetAprNodes = () => {
    const defaults = buildDefaultAutonomyMap();
    setAprStates(defaults);
    try {
      localStorage.setItem(APR_AUTONOMY_STORAGE_KEY, JSON.stringify(defaults));
    } catch {
      // Ignore storage error
    }
  };

  const aprEvaluations = useMemo(() => {
    const unresolvedOutages = reports.filter((r) => r.status !== 'resuelto' && r.type === 'corte_electrico');
    const unresolvedLeaks = reports.filter((r) => r.status !== 'resuelto' && r.type === 'fuga_agua_gas');

    return BASE_APR_NODES.map((node) => {
      const st = aprStates[node.id] || {
        waterReservePct: node.defaultWaterPct,
        batteryOrFuelHours: node.defaultBackupHours,
        onBackupPower: false,
      };
      const sectorMatch = (r: CommunityReport) =>
        r.sector.toLowerCase().includes(node.sector.toLowerCase()) ||
        node.sector.toLowerCase().includes(r.sector.toLowerCase()) ||
        haversineDistanceMeters(node.lat, node.lon, r.lat, r.lon) <= 3500;

      const outageReport = unresolvedOutages.find(sectorMatch);
      const leakReport = unresolvedLeaks.find(sectorMatch);

      const effectiveBackup = st.onBackupPower || Boolean(outageReport);
      const currentWaterLiters = Math.round((node.capacityLiters * st.waterReservePct) / 100);
      const criticalAutonomy =
        (node.capacityLiters > 0 && st.waterReservePct < 30) || st.batteryOrFuelHours < 12;

      return {
        node,
        state: st,
        effectiveBackup,
        outageReport,
        leakReport,
        currentWaterLiters,
        criticalAutonomy,
      };
    });
  }, [aprStates, reports]);

  // Vulnerable neighbor registration form
  const [vAlias, setVAlias] = useState('');
  const [vSector, setVSector] = useState('Menque Bajo');
  const [vNeed, setVNeed] = useState<VulnerableNeighbor['needCategory']>('movilidad_reducida');
  const [vNote, setVNote] = useState('');
  const [vConsent, setVConsent] = useState(false);
  const [vMsg, setVMsg] = useState('');

  // Local Emergency Directory State (Menque / Tomé for vulnerable neighbors)
  const directoryFormRef = useRef<HTMLFormElement | null>(null);
  const [directoryContacts, setDirectoryContacts] = useState<LocalEmergencyContact[]>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_DIRECTORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // Ignore storage error
    }
    return DEFAULT_LOCAL_DIRECTORY;
  });
  const [dirSectorFilter, setDirSectorFilter] = useState<'todos' | LocalEmergencySectorMacro>('todos');
  const [dirSupportFilter, setDirSupportFilter] = useState<'todos' | LocalEmergencySupportType>('todos');
  const [dirQuery, setDirQuery] = useState('');
  const [editingContactId, setEditingContactId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmResetDir, setConfirmResetDir] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [dirMsg, setDirMsg] = useState('');

  const [dName, setDName] = useState('');
  const [dRole, setDRole] = useState('');
  const [dMacroSector, setDMacroSector] = useState<LocalEmergencySectorMacro>('Menque');
  const [dSubSector, setDSubSector] = useState('Menque Bajo');
  const [dPhone, setDPhone] = useState('');
  const [dAltChannel, setDAltChannel] = useState('');
  const [dSupportType, setDSupportType] = useState<LocalEmergencySupportType>('movilidad_traslado');
  const [dAvailability, setDAvailability] = useState('24/7 en alerta');
  const [dFocus, setDFocus] = useState('');

  const persistDirectory = (next: LocalEmergencyContact[]) => {
    setDirectoryContacts(next);
    try {
      localStorage.setItem(LOCAL_DIRECTORY_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  };

  const resetDirectoryForm = (nextMacro: LocalEmergencySectorMacro = 'Menque') => {
    setEditingContactId(null);
    setDName('');
    setDRole('');
    setDMacroSector(nextMacro);
    setDSubSector(nextMacro === 'Menque' ? 'Menque Bajo' : 'Tomé Centro');
    setDPhone('');
    setDAltChannel('');
    setDSupportType('movilidad_traslado');
    setDAvailability('24/7 en alerta');
    setDFocus('');
  };

  const handleSaveDirectoryContact = (e: React.FormEvent) => {
    e.preventDefault();
    setDirMsg('');
    const cleanName = dName.trim();
    const cleanPhone = dPhone.trim();
    const cleanSubSector = dSubSector.trim() || dMacroSector;

    if (cleanName.length < 3) {
      setDirMsg('Ingrese un nombre o unidad de contacto válida (mínimo 3 caracteres).');
      return;
    }
    if (cleanPhone.replace(/[^\d+]/g, '').length < 3) {
      setDirMsg('Ingrese un número telefónico válido (ej. 131, +56 9 4100 0101).');
      return;
    }

    const now = new Date().toISOString();
    if (editingContactId) {
      const updated = directoryContacts.map((item) =>
        item.id === editingContactId
          ? {
              ...item,
              contactName: cleanName,
              roleOrUnit: dRole.trim() || 'Enlace Comunitario',
              macroSector: dMacroSector,
              subSector: cleanSubSector,
              phone: cleanPhone,
              altChannel: dAltChannel.trim() || undefined,
              supportType: dSupportType,
              vulnerableFocus:
                dFocus.trim() || 'Asistencia prioritaria a vecinos vulnerables del sector.',
              availability: dAvailability.trim() || 'Según requerimiento',
              updatedAt: now,
            }
          : item
      );
      persistDirectory(updated);
      setDirMsg(`Contacto actualizado en el sector ${dMacroSector}.`);
      resetDirectoryForm(dMacroSector);
      return;
    }

    const created: LocalEmergencyContact = {
      id: `dir-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      contactName: cleanName,
      roleOrUnit: dRole.trim() || 'Enlace Comunitario',
      macroSector: dMacroSector,
      subSector: cleanSubSector,
      phone: cleanPhone,
      altChannel: dAltChannel.trim() || undefined,
      supportType: dSupportType,
      vulnerableFocus:
        dFocus.trim() || 'Asistencia prioritaria a vecinos vulnerables del sector.',
      availability: dAvailability.trim() || '24/7 en alerta',
      isDefault: false,
      updatedAt: now,
    };
    persistDirectory([created, ...directoryContacts]);
    setDirSectorFilter(dMacroSector);
    setDirMsg(`Contacto agregado al directorio del sector ${dMacroSector}.`);
    resetDirectoryForm(dMacroSector);
  };

  const handleStartEditContact = (contact: LocalEmergencyContact) => {
    setEditingContactId(contact.id);
    setDName(contact.contactName);
    setDRole(contact.roleOrUnit);
    setDMacroSector(contact.macroSector);
    setDSubSector(contact.subSector);
    setDPhone(contact.phone);
    setDAltChannel(contact.altChannel || '');
    setDSupportType(contact.supportType);
    setDAvailability(contact.availability);
    setDFocus(contact.vulnerableFocus);
    setDirMsg('');
    directoryFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handleDeleteContact = (id: string) => {
    const next = directoryContacts.filter((c) => c.id !== id);
    persistDirectory(next);
    if (editingContactId === id) {
      resetDirectoryForm();
    }
    setConfirmDeleteId(null);
    setDirMsg('Contacto eliminado del directorio local.');
  };

  const handleResetDirectory = () => {
    persistDirectory(DEFAULT_LOCAL_DIRECTORY);
    resetDirectoryForm();
    setConfirmResetDir(false);
    setDirMsg('Directorio base de Menque y Tomé restablecido.');
  };

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      setDirMsg('No se pudo copiar al portapapeles en este navegador.');
    }
  };

  const directoryCounts = useMemo(() => {
    const menqueContacts = directoryContacts.filter((c) => c.macroSector === 'Menque').length;
    const tomeContacts = directoryContacts.filter((c) => c.macroSector === 'Tomé').length;
    const menqueVulnerable = vulnerableRecords.filter(
      (v) => classifyMacroSector(v.sector) === 'Menque'
    ).length;
    const tomeVulnerable = vulnerableRecords.filter(
      (v) => classifyMacroSector(v.sector) === 'Tomé'
    ).length;
    return {
      total: directoryContacts.length,
      menqueContacts,
      tomeContacts,
      menqueVulnerable,
      tomeVulnerable,
    };
  }, [directoryContacts, vulnerableRecords]);

  const filteredDirectoryContacts = useMemo(() => {
    const q = dirQuery.trim().toLowerCase();
    return directoryContacts.filter((c) => {
      if (dirSectorFilter !== 'todos' && c.macroSector !== dirSectorFilter) return false;
      if (dirSupportFilter !== 'todos' && c.supportType !== dirSupportFilter) return false;
      if (!q) return true;
      return (
        c.contactName.toLowerCase().includes(q) ||
        c.roleOrUnit.toLowerCase().includes(q) ||
        c.subSector.toLowerCase().includes(q) ||
        c.macroSector.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.vulnerableFocus.toLowerCase().includes(q) ||
        SUPPORT_TYPE_LABELS[c.supportType].toLowerCase().includes(q)
      );
    });
  }, [directoryContacts, dirSectorFilter, dirSupportFilter, dirQuery]);

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 900_000) {
      setSubmitMsg('La fotografía debe pesar menos de 900 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const activeReportCoords: [number, number] =
    coordSource === 'gps' && gpsFix?.inBounds
      ? [gpsFix.lat, gpsFix.lon]
      : [selectedLocation[0], selectedLocation[1]];

  const handleCreateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitMsg('');
    if (title.trim().length < 4) {
      setSubmitMsg('Ingrese un título breve de al menos 4 caracteres.');
      return;
    }
    setSubmitting(true);
    try {
      let targetLat = selectedLocation[0];
      let targetLon = selectedLocation[1];
      let usedGpsFix: { lat: number; lon: number; accuracyM: number } | null = null;

      if (autoAttachGps && coordSource === 'gps') {
        if (gpsFix?.inBounds) {
          targetLat = gpsFix.lat;
          targetLon = gpsFix.lon;
          usedGpsFix = { lat: gpsFix.lat, lon: gpsFix.lon, accuracyM: gpsFix.accuracyM };
        } else if (gpsStatus !== 'out_of_bounds') {
          const freshFix = await captureGpsCoordinates({ switchSourceOnSuccess: true });
          if (freshFix?.inBounds) {
            targetLat = freshFix.lat;
            targetLon = freshFix.lon;
            usedGpsFix = { lat: freshFix.lat, lon: freshFix.lon, accuracyM: freshFix.accuracyM };
          }
        }
      } else if (coordSource === 'gps' && gpsFix?.inBounds) {
        targetLat = gpsFix.lat;
        targetLon = gpsFix.lon;
        usedGpsFix = { lat: gpsFix.lat, lon: gpsFix.lon, accuracyM: gpsFix.accuracyM };
      }

      const reportPayload = {
        type,
        severity,
        sector,
        title,
        description,
        reporterName: reporterName || 'Vecino Sector ' + sector,
        lat: targetLat,
        lon: targetLon,
        photoDataUrl: photoDataUrl || undefined,
      };

      const queueReportOffline = async () => {
        await enqueueOfflineReport({
          clientId: `offline-rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          ...reportPayload,
          queuedAt: new Date().toISOString(),
        });
        setTitle('');
        setDescription('');
        setPhotoDataUrl('');
        setSubmitMsg(
          'Sin señal celular o Wi-Fi: reporte guardado en cola offline automática. Se publicará apenas recupere conexión.'
        );
      };

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await queueReportOffline();
        return;
      }

      try {
        const res = await fetch('/api/reports', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(reportPayload),
        });
        if (res.status >= 500) {
          await queueReportOffline();
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          setSubmitMsg(data.error || 'No se pudo enviar el reporte.');
        } else {
          onReportCreated(data);
          setTitle('');
          setDescription('');
          setPhotoDataUrl('');
          setSubmitMsg(
            usedGpsFix
              ? `Reporte enviado con coordenadas GPS reales (${usedGpsFix.lat.toFixed(5)}, ${usedGpsFix.lon.toFixed(5)} · ±${usedGpsFix.accuracyM} m) para despacho prioritario.`
              : `Reporte enviado con coordenadas de referencia del mapa (${targetLat.toFixed(5)}, ${targetLon.toFixed(5)}) y sincronizado en la red comunitaria.`
          );
        }
      } catch {
        await queueReportOffline();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    setChkMsg('');
    const cleanFamily = chkFamily.trim();
    if (cleanFamily.length < 2) {
      setChkMsg('Ingrese el nombre de la familia o vecino (mínimo 2 caracteres).');
      return;
    }
    setChkSubmitting(true);
    const targetLat = activeReportCoords[0];
    const targetLon = activeReportCoords[1];
    const usedGps = coordSource === 'gps' && Boolean(gpsFix?.inBounds);

    const payload = {
      familyName: cleanFamily,
      peopleCount: chkPeople,
      sector: chkSector.trim() || 'Menque',
      status: chkStatus,
      note: chkNote.trim(),
      lat: targetLat,
      lon: targetLon,
      gpsAttached: usedGps,
    };

    const queueCheckinOffline = async () => {
      await enqueueOfflineCheckin({
        clientId: `offline-chk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ...payload,
        queuedAt: new Date().toISOString(),
      });
      setChkFamily('');
      setChkNote('');
      setChkMsg('Sin señal: registro guardado en cola offline automática para publicación al reconectar.');
    };

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await queueCheckinOffline();
        return;
      }
      const res = await fetch('/api/checkins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.status >= 500) {
        await queueCheckinOffline();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setChkMsg(data.error || 'No se pudo registrar el estado.');
      } else {
        onCheckinCreated?.(data as SafeCheckinRecord);
        setChkFamily('');
        setChkNote('');
        setChkMsg(
          chkStatus === 'necesita_apoyo'
            ? 'Solicitud de apoyo publicada en tiempo real para Brigada y Coordinación.'
            : 'Check-in "Estoy a salvo" publicado en el tablero vecinal.'
        );
      }
    } catch {
      await queueCheckinOffline();
    } finally {
      setChkSubmitting(false);
    }
  };

  const handleResolveCheckin = async (id: string) => {
    try {
      const res = await fetch(`/api/checkins/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-gird-role': role,
        },
        body: JSON.stringify({ resolvedByBrigade: true, status: 'a_salvo' }),
      });
      if (res.ok) {
        const updated = (await res.json()) as SafeCheckinRecord;
        onCheckinUpdated?.(updated);
      }
    } catch {
      // Ignore transient offline error
    }
  };

  const handleUpdateStatus = async (reportId: string, nextStatus: ReportStatus) => {
    try {
      const res = await fetch(`/api/reports/${reportId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-gird-role': role,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        const updated = await res.json();
        onReportStatusChanged(updated);
      }
    } catch {
      // Ignore transient network errors
    }
  };

  const handleRegisterVulnerable = async (e: React.FormEvent) => {
    e.preventDefault();
    setVMsg('');
    if (!vConsent) {
      setVMsg('Debe marcar el consentimiento explícito Ley 19.628 antes de registrar.');
      return;
    }
    try {
      const res = await fetch('/api/vulnerable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alias: vAlias,
          sector: vSector,
          needCategory: vNeed,
          assistanceNote: vNote,
          lat: selectedLocation[0],
          lon: selectedLocation[1],
          consentLey19628: vConsent,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setVMsg(data.error || 'No se pudo guardar el registro.');
      } else {
        setVAlias('');
        setVNote('');
        setVConsent(false);
        setVMsg('Registro prioritario guardado bajo resguardo Ley 19.628.');
        onVulnerableCreated();
      }
    } catch {
      setVMsg('Error de red al registrar.');
    }
  };

  const [shelterSectorFilter, setShelterSectorFilter] = useState<'todos' | string>('todos');
  const [shelterBusyId, setShelterBusyId] = useState<string | null>(null);
  const [shelterFeedback, setShelterFeedback] = useState<string>('');
  const [editingShelterNeedId, setEditingShelterNeedId] = useState<string | null>(null);
  const [shelterNeedDraft, setShelterNeedDraft] = useState<string>('');

  const [brigadeCategoryFilter, setBrigadeCategoryFilter] = useState<'todos' | BrigadeResourceCategory>('todos');
  const [brigadeBusyId, setBrigadeBusyId] = useState<string | null>(null);
  const [brigadeFeedback, setBrigadeFeedback] = useState<string>('');
  const [showBrigadeForm, setShowBrigadeForm] = useState<boolean>(false);
  const [bCode, setBCode] = useState('');
  const [bName, setBName] = useState('');
  const [bCategory, setBCategory] = useState<BrigadeResourceCategory>('turno_personal');
  const [bSector, setBSector] = useState('Menque');
  const [bLeader, setBLeader] = useState('');
  const [bShift, setBShift] = useState('Turno activo 08:00–20:00');
  const [bPersonnel, setBPersonnel] = useState(4);
  const [bFuelPct, setBFuelPct] = useState(100);
  const [bNote, setBNote] = useState('');
  const [bSubmitting, setBSubmitting] = useState(false);

  const filteredReports =
    statusFilter === 'todos' ? reports : reports.filter((r) => r.status === statusFilter);

  const canModerate = role === 'brigada' || role === 'coordinador' || role === 'admin';

  const shelterSummary = useMemo(() => {
    const openCount = shelters.filter((s) => s.status === 'abierto').length;
    const totalCapacity = shelters.reduce((acc, s) => acc + s.capacity, 0);
    const totalOccupied = shelters.reduce((acc, s) => acc + s.occupied, 0);
    const availableSlots = shelters
      .filter((s) => s.status === 'abierto' || s.status === 'preparacion')
      .reduce((acc, s) => acc + Math.max(0, s.capacity - s.occupied), 0);
    return { openCount, totalCapacity, totalOccupied, availableSlots };
  }, [shelters]);

  const filteredShelters = useMemo(() => {
    if (shelterSectorFilter === 'todos') return shelters;
    return shelters.filter((s) => s.sector === shelterSectorFilter);
  }, [shelters, shelterSectorFilter]);

  const filteredBrigadeResources = useMemo(() => {
    if (brigadeCategoryFilter === 'todos') return brigadeResources;
    return brigadeResources.filter((r) => r.category === brigadeCategoryFilter);
  }, [brigadeResources, brigadeCategoryFilter]);

  const handlePatchShelter = async (
    shelter: ShelterRecord,
    patch: {
      occupied?: number;
      status?: ShelterStatus;
      hasWater?: boolean;
      hasGenerator?: boolean;
      urgentNeeds?: string[];
    }
  ) => {
    setShelterFeedback('');
    if (!canModerate) {
      setShelterFeedback('Cambie su rol arriba a Brigada Vecinal o Coordinador Municipal para actualizar cupos.');
      return;
    }
    setShelterBusyId(shelter.id);
    try {
      const res = await fetch(`/api/shelters/${shelter.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-gird-role': role,
        },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        setShelterFeedback(data.error || 'No se pudo actualizar el albergue.');
      } else {
        onShelterUpdated?.(data as ShelterRecord);
        setShelterFeedback(`Albergue "${shelter.name}" actualizado (${data.occupied}/${data.capacity} personas).`);
      }
    } catch {
      setShelterFeedback('Error de conexión al actualizar el albergue.');
    } finally {
      setShelterBusyId(null);
    }
  };

  const handleSaveShelterNeeds = async (shelter: ShelterRecord) => {
    const parsedNeeds = shelterNeedDraft
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 6);
    await handlePatchShelter(shelter, { urgentNeeds: parsedNeeds });
    setEditingShelterNeedId(null);
  };

  const handlePatchBrigadeResource = async (
    resource: BrigadeResourceRecord,
    patch: {
      status?: BrigadeResourceStatus;
      fuelOrBatteryPct?: number;
    }
  ) => {
    setBrigadeFeedback('');
    if (!canModerate) {
      setBrigadeFeedback('Cambie su rol arriba a Brigada Vecinal o Coordinador Municipal para gestionar turnos y equipos.');
      return;
    }
    setBrigadeBusyId(resource.id);
    try {
      const res = await fetch(`/api/brigade-resources/${resource.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-gird-role': role,
        },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        setBrigadeFeedback(data.error || 'No se pudo actualizar el recurso.');
      } else {
        onBrigadeUpdated?.(data as BrigadeResourceRecord);
        setBrigadeFeedback(`Recurso "${resource.code}" actualizado en tiempo real.`);
      }
    } catch {
      setBrigadeFeedback('Error de conexión al actualizar la brigada.');
    } finally {
      setBrigadeBusyId(null);
    }
  };

  const handleCreateBrigadeResource = async (e: React.FormEvent) => {
    e.preventDefault();
    setBrigadeFeedback('');
    if (!canModerate) {
      setBrigadeFeedback('Cambie su rol a Brigada Vecinal o Coordinador Municipal para registrar turnos.');
      return;
    }
    setBSubmitting(true);
    try {
      const res = await fetch('/api/brigade-resources', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-gird-role': role,
        },
        body: JSON.stringify({
          code: bCode,
          name: bName,
          category: bCategory,
          sector: bSector,
          leaderOrOperator: bLeader,
          shiftSchedule: bShift,
          personnelCount: bPersonnel,
          fuelOrBatteryPct: bFuelPct,
          status: 'operativo',
          note: bNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBrigadeFeedback(data.error || 'No se pudo registrar la unidad o turno.');
      } else {
        onBrigadeCreated?.(data as BrigadeResourceRecord);
        setBCode('');
        setBName('');
        setBLeader('');
        setBNote('');
        setShowBrigadeForm(false);
        setBrigadeFeedback(`Unidad "${data.code} · ${data.name}" registrada y compartida.`);
      }
    } catch {
      setBrigadeFeedback('Error de conexión al registrar unidad.');
    } finally {
      setBSubmitting(false);
    }
  };

  return (
    <section className="space-y-6" aria-label="Coordinación comunitaria, reportes ciudadanos y vecinos vulnerables">
      {/* Role Selector Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Shield className="h-4 w-4 text-sky-600" aria-hidden="true" />
            Gobernanza Local · Junta de Vecinos Menque y Comité GRD Tomé
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cambie de rol para probar la validación de reportes ciudadanos y acceso protegido al padrón de vulnerabilidad.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenDailyBriefing && (
            <button
              type="button"
              onClick={onOpenDailyBriefing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-900 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-100 min-h-[38px]"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Parte del Día (PDF)
            </button>
          )}
          <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {(
              [
                ['vecino', 'Vecino'],
                ['brigada', 'Brigada Vecinal'],
                ['coordinador', 'Coordinador Municipal'],
              ] as [UserRole, string][]
            ).map(([r, label]) => (
              <button
                key={r}
                type="button"
                onClick={() => onChangeRole(r)}
                className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                  role === r
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Monitor de Autonomía APR y Reservas Críticas de Agua y Energía */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Droplets className="h-4 w-4 text-blue-600 shrink-0" aria-hidden="true" />
              Monitor de Autonomía APR, Agua y Respaldo Eléctrico
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cruce automático con reportes vecinales de corte eléctrico y fugas APR. Alerta crítica bajo 30% de agua o menos de 12 h de respaldo.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400 tabular-nums">
              {aprEvaluations.reduce((s, e) => s + e.currentWaterLiters, 0).toLocaleString('es-CL')} L disponibles
            </span>
            <button
              type="button"
              onClick={resetAprNodes}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Restablecer
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {aprEvaluations.map(({ node, state, effectiveBackup, outageReport, leakReport, currentWaterLiters, criticalAutonomy }) => (
            <div
              key={node.id}
              className={`rounded-lg border p-3.5 space-y-2.5 text-xs ${
                criticalAutonomy
                  ? 'border-red-300 bg-red-50/70 dark:border-red-800 dark:bg-red-950/35'
                  : effectiveBackup || leakReport
                    ? 'border-amber-300 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/30'
                    : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    {node.capacityLiters === 0 ? (
                      <Radio className="h-3.5 w-3.5 text-violet-600 shrink-0" aria-hidden="true" />
                    ) : (
                      <BatteryCharging className="h-3.5 w-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{node.code} · {node.name}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {node.sector} · {node.powerSourceLabel}
                  </div>
                </div>
                {criticalAutonomy && (
                  <span className="rounded border border-red-400 bg-red-100 px-1.5 py-0.5 text-[10px] font-extrabold text-red-900 dark:border-red-700 dark:bg-red-900/60 dark:text-red-100 shrink-0">
                    CRÍTICO
                  </span>
                )}
              </div>

              {(outageReport || leakReport) && (
                <div className="space-y-1 text-[11px] font-semibold">
                  {outageReport && (
                    <div className="flex items-center gap-1.5 text-amber-900 dark:text-amber-300">
                      <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Corte eléctrico reportado: operando con respaldo</span>
                    </div>
                  )}
                  {leakReport && (
                    <div className="flex items-center gap-1.5 text-red-700 dark:text-red-300">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Fuga APR/red activa: {leakReport.title}</span>
                    </div>
                  )}
                </div>
              )}

              {node.capacityLiters > 0 && (
                <label className="block space-y-1">
                  <div className="flex justify-between font-mono tabular-nums text-[11px]">
                    <span className="font-sans text-slate-600 dark:text-slate-300">Reserva agua APR:</span>
                    <span className="font-bold text-blue-700 dark:text-blue-400">
                      {state.waterReservePct}% ({currentWaterLiters.toLocaleString('es-CL')} L)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={state.waterReservePct}
                    onChange={(e) => updateAprNode(node.id, { waterReservePct: Number(e.target.value) })}
                    className="w-full"
                  />
                </label>
              )}

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  <span>Autonomía (h):</span>
                  <input
                    type="number"
                    min={0}
                    max={168}
                    value={state.batteryOrFuelHours}
                    onChange={(e) => updateAprNode(node.id, { batteryOrFuelHours: Math.max(0, Number(e.target.value)) })}
                    className="w-14 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => updateAprNode(node.id, { onBackupPower: !state.onBackupPower })}
                  className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${
                    effectiveBackup
                      ? 'border-amber-400 bg-amber-100 text-amber-950 dark:border-amber-700 dark:bg-amber-900/50 dark:text-amber-100'
                      : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {effectiveBackup ? 'En Respaldo' : 'Red Normal'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Report Form + Live Reports Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleCreateReport}
          className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <MessageSquarePlus className="h-4 w-4 text-orange-600" aria-hidden="true" />
              Enviar Reporte Geolocalizado
            </h3>
            <span className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              {coordSource === 'gps' && gpsFix?.inBounds ? 'GPS' : 'Mapa'}:{' '}
              {activeReportCoords[0].toFixed(5)}, {activeReportCoords[1].toFixed(5)}
            </span>
          </div>

          {/* Automatic GPS Geolocation Box */}
          <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-3 dark:border-sky-900/60 dark:bg-sky-950/25 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoAttachGps}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setAutoAttachGps(checked);
                    if (checked) {
                      void captureGpsCoordinates({ switchSourceOnSuccess: true });
                    }
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span>Adjuntar coordenadas GPS actuales automáticamente</span>
              </label>

              <button
                type="button"
                onClick={() => void captureGpsCoordinates({ switchSourceOnSuccess: true })}
                disabled={gpsStatus === 'locating'}
                className="inline-flex items-center gap-1.5 rounded-md border border-sky-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50 dark:border-sky-800 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                {gpsStatus === 'locating' ? 'Obteniendo GPS...' : 'Actualizar GPS'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                <button
                  type="button"
                  disabled={!gpsFix?.inBounds}
                  onClick={() => setCoordSource('gps')}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    coordSource === 'gps' && gpsFix?.inBounds
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-600 disabled:opacity-40 dark:text-slate-300'
                  }`}
                >
                  <Crosshair className="h-3 w-3" aria-hidden="true" />
                  GPS del dispositivo
                </button>
                <button
                  type="button"
                  onClick={() => setCoordSource('map')}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    coordSource === 'map' || !gpsFix?.inBounds
                      ? 'bg-slate-900 text-white dark:bg-slate-700'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <MapPin className="h-3 w-3" aria-hidden="true" />
                  Punto del mapa
                </button>
              </div>

              {gpsStatus === 'ready' && gpsFix?.inBounds ? (
                <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  GPS activo · precisión ±{gpsFix.accuracyM} m
                </span>
              ) : gpsStatus === 'locating' ? (
                <span className="text-[11px] font-medium text-sky-700 dark:text-sky-300">
                  Consultando geolocalización del navegador...
                </span>
              ) : null}
            </div>

            {gpsErrorMsg && (
              <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-snug">
                {gpsErrorMsg}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Tipo de Incidente</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as CommunityReport['type'])}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 min-h-[40px]"
              >
                {Object.entries(REPORT_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Severidad Estimada</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as AlertLevel)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 min-h-[40px]"
              >
                <option value="amarillo">Amarillo · Precaución</option>
                <option value="naranja">Naranja · Urgente</option>
                <option value="rojo">Rojo · Peligro Inmediato</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Sector</label>
              <input
                type="text"
                value={sector}
                onChange={(e) => {
                  sectorManuallyEditedRef.current = true;
                  setSector(e.target.value);
                }}
                placeholder="Ej. Menque Bajo"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 min-h-[40px]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Su Nombre / Alias</label>
              <input
                type="text"
                value={reporterName}
                onChange={(e) => setReporterName(e.target.value)}
                placeholder="Opcional"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 min-h-[40px]"
              />
            </div>
          </div>

          <div className="text-xs">
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Título del Reporte</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Humo denso en quebrada camino a Menque"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 min-h-[42px]"
            />
          </div>

          <div className="text-xs">
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Descripción y Referencias de Acceso
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Indique punto de referencia, viento observado o requerimiento de acceso."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 min-h-[40px]">
              <Camera className="h-4 w-4" aria-hidden="true" />
              {photoDataUrl ? 'Foto adjunta lista' : 'Adjuntar Foto (opcional)'}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoUpload} className="sr-only" />
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 min-h-[42px]"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {submitting ? 'Enviando...' : 'Publicar Reporte'}
            </button>
          </div>
          {submitMsg && <p className="text-xs font-medium text-sky-700 dark:text-sky-300">{submitMsg}</p>}
        </form>

        {/* Live Reports Moderation & Feed */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Reportes Ciudadanos Activos ({filteredReports.length})
            </h3>
            <div className="flex flex-wrap gap-1">
              {(['todos', 'reportado', 'verificado', 'en_respuesta', 'resuelto'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium min-h-[34px] ${
                    statusFilter === st
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {st === 'todos' ? 'Todos' : STATUS_LABELS[st]}
                </button>
              ))}
            </div>
          </div>

          {(pendingOfflineReports.length > 0 || pendingOfflineCheckins.length > 0) && (
            <div className="rounded-lg border border-amber-300 bg-amber-50/80 p-3 dark:border-amber-800 dark:bg-amber-950/35 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-amber-950 dark:text-amber-100 font-semibold">
                <CloudOff className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
                <span>
                  Cola Offline Automática: {pendingOfflineReports.length} reporte(s) y {pendingOfflineCheckins.length} check-in(s) esperando señal.
                </span>
              </div>
              {onSyncOfflineQueue && (
                <button
                  type="button"
                  onClick={onSyncOfflineQueue}
                  disabled={isSyncingOfflineQueue}
                  className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isSyncingOfflineQueue ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {isSyncingOfflineQueue ? 'Sincronizando...' : 'Sincronizar ahora'}
                </button>
              )}
            </div>
          )}

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pendingOfflineReports.map((queued) => (
              <div key={queued.clientId} className="py-3.5 space-y-1.5 bg-amber-50/40 px-2.5 rounded-lg dark:bg-amber-950/20">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-900 dark:text-white">{REPORT_TYPE_LABELS[queued.type]}</span>
                    <span>·</span>
                    <span>{queued.sector}</span>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded bg-amber-200/80 px-2 py-0.5 text-[11px] font-bold text-amber-950 dark:bg-amber-900/60 dark:text-amber-100">
                    <CloudOff className="h-3 w-3" aria-hidden="true" />
                    Cola Offline (Pendiente)
                  </span>
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">{queued.title}</div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{queued.description || 'Guardado sin internet.'}</p>
              </div>
            ))}

            {filteredReports.map((rep) => (
              <div key={rep.id} className="py-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-900 dark:text-white">{REPORT_TYPE_LABELS[rep.type]}</span>
                    <span>·</span>
                    <span>{rep.sector}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(rep.createdAt).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <span
                    className={`font-semibold ${
                      rep.status === 'resuelto'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : rep.status === 'en_respuesta'
                          ? 'text-orange-700 dark:text-orange-400'
                          : rep.status === 'verificado'
                            ? 'text-sky-700 dark:text-sky-400'
                            : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {STATUS_LABELS[rep.status]}
                  </span>
                </div>

                <div className="text-sm font-bold text-slate-900 dark:text-white">{rep.title}</div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{rep.description}</p>

                {rep.photoDataUrl && (
                  <img
                    src={rep.photoDataUrl}
                    alt={`Fotografía de reporte en ${rep.sector}`}
                    className="h-32 w-auto rounded-lg border border-slate-200 object-cover dark:border-slate-700"
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <span className="text-slate-500 inline-flex items-center gap-1 font-mono tabular-nums">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    {rep.lat.toFixed(4)}, {rep.lon.toFixed(4)} · Por {rep.reporterName}
                  </span>

                  {canModerate && (
                    <div className="flex flex-wrap gap-1">
                      {(['verificado', 'en_respuesta', 'resuelto'] as ReportStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleUpdateStatus(rep.id, st)}
                          disabled={rep.status === st}
                          className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
                        >
                          Marcar {STATUS_LABELS[st]}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {filteredReports.length === 0 && pendingOfflineReports.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-500">No hay reportes en este estado.</p>
            )}
          </div>
        </div>
      </div>

      {/* Tablero Vecinal Post-Emergencia ("Estoy a Salvo / Necesito Apoyo") */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
              Tablero Vecinal Post-Emergencia · "Estoy a Salvo / Necesito Apoyo"
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Registro en tiempo real para que familias confirmen resguardo o soliciten traslado/apoyo a la Brigada Vecinal (con cola offline automática si se corta la señal).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
            <span className="rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 font-bold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
              {checkins.filter((c) => c.status === 'a_salvo').length} a salvo
            </span>
            <span className="rounded-md border border-red-300 bg-red-50 px-2.5 py-1 font-bold text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200">
              {checkins.filter((c) => c.status === 'necesita_apoyo' && !c.resolvedByBrigade).length} apoyo activo
            </span>
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
              {checkins.reduce((s, c) => s + c.peopleCount, 0)} personas
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleCreateCheckin} className="lg:col-span-5 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setChkStatus('a_salvo')}
                className={`rounded-lg border px-3 py-2 font-bold min-h-[38px] ${
                  chkStatus === 'a_salvo'
                    ? 'border-emerald-700 bg-emerald-700 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
                }`}
              >
                Estoy a Salvo
              </button>
              <button
                type="button"
                onClick={() => setChkStatus('necesita_apoyo')}
                className={`rounded-lg border px-3 py-2 font-bold min-h-[38px] ${
                  chkStatus === 'necesita_apoyo'
                    ? 'border-red-600 bg-red-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
                }`}
              >
                Necesito Apoyo
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={chkFamily}
                onChange={(e) => setChkFamily(e.target.value)}
                placeholder="Familia o vecino"
                className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950 min-h-[38px]"
              />
              <label className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950">
                <span>Pers.:</span>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={chkPeople}
                  onChange={(e) => setChkPeople(Math.max(1, Number(e.target.value)))}
                  className="w-12 text-right font-mono font-bold bg-transparent"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={chkSector}
                onChange={(e) => setChkSector(e.target.value)}
                placeholder="Sector (ej. Menque Bajo)"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950 min-h-[38px]"
              />
              <input
                type="text"
                value={chkNote}
                onChange={(e) => setChkNote(e.target.value)}
                placeholder="Nota breve / requerimiento"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950 min-h-[38px]"
              />
            </div>

            <button
              type="submit"
              disabled={chkSubmitting}
              className={`w-full rounded-lg px-4 py-2.5 text-xs font-bold text-white min-h-[40px] disabled:opacity-50 ${
                chkStatus === 'necesita_apoyo'
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-emerald-700 hover:bg-emerald-800'
              }`}
            >
              {chkSubmitting
                ? 'Publicando...'
                : chkStatus === 'necesita_apoyo'
                  ? 'Publicar Solicitud de Apoyo'
                  : 'Publicar Estoy a Salvo'}
            </button>
            {chkMsg && <p className="text-xs font-medium text-sky-700 dark:text-sky-300">{chkMsg}</p>}
          </form>

          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Estado de Familias Registradas
              </span>
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                {(
                  [
                    ['todos', 'Todos'],
                    ['necesita_apoyo', 'Necesita apoyo'],
                    ['a_salvo', 'A salvo'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCheckinFilter(key)}
                    className={`rounded-md px-2.5 py-1 font-semibold ${
                      checkinFilter === key
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[300px] overflow-y-auto pr-1">
              {pendingOfflineCheckins.map((qChk) => (
                <div key={qChk.clientId} className="py-2.5 px-2 rounded-lg bg-amber-50/50 dark:bg-amber-950/20 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {qChk.familyName} ({qChk.peopleCount} pers.) · {qChk.sector}
                    </span>
                    <span className="font-bold text-amber-800 dark:text-amber-300">Cola Offline</span>
                  </div>
                  {qChk.note && <p className="text-slate-600 dark:text-slate-300">{qChk.note}</p>}
                </div>
              ))}

              {checkins
                .filter((c) => (checkinFilter === 'todos' ? true : c.status === checkinFilter))
                .map((chk) => (
                  <div key={chk.id} className="py-2.5 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {chk.familyName}{' '}
                        <span className="font-mono font-normal text-slate-500">
                          ({chk.peopleCount} pers. · {chk.sector})
                        </span>
                      </div>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                          chk.status === 'necesita_apoyo' && !chk.resolvedByBrigade
                            ? 'bg-red-100 text-red-900 dark:bg-red-950/70 dark:text-red-200'
                            : 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                        }`}
                      >
                        {chk.status === 'necesita_apoyo' && !chk.resolvedByBrigade
                          ? 'Solicita Apoyo'
                          : chk.resolvedByBrigade
                            ? 'Asistido / A Salvo'
                            : 'A Salvo'}
                      </span>
                    </div>
                    {chk.note && <p className="text-slate-600 dark:text-slate-300">{chk.note}</p>}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
                      <span>
                        {chk.lat.toFixed(4)}, {chk.lon.toFixed(4)} ·{' '}
                        {new Date(chk.createdAt).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      {canModerate && chk.status === 'necesita_apoyo' && !chk.resolvedByBrigade && (
                        <button
                          type="button"
                          onClick={() => void handleResolveCheckin(chk.id)}
                          className="rounded border border-emerald-400 bg-emerald-50 px-2 py-0.5 font-sans text-[11px] font-bold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200"
                        >
                          Marcar Asistido
                        </button>
                      )}
                    </div>
                  </div>
                ))}

              {checkins.length === 0 && pendingOfflineCheckins.length === 0 && (
                <p className="py-6 text-center text-xs text-slate-500">
                  Sin registros familiares aún. Use el formulario para reportar su estado o el botón Modo Emergencia.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Vulnerable Neighbors Priority Registry (Ley 19.628) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleRegisterVulnerable}
          className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3"
        >
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <HeartHandshake className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            Registro de Vecinos Prioritarios (Ley 19.628)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Padrón confidencial para priorizar traslado de adultos mayores, personas electrodependientes o con movilidad reducida en Menque y Tomé.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Alias / Código Familiar</label>
              <input
                type="text"
                required
                value={vAlias}
                onChange={(e) => setVAlias(e.target.value)}
                placeholder="Ej. Casa #14 Camino Menque"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 min-h-[40px]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Sector</label>
              <input
                type="text"
                value={vSector}
                onChange={(e) => setVSector(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 min-h-[40px]"
              />
            </div>
          </div>

          <div className="text-xs">
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Categoría de Apoyo</label>
            <select
              value={vNeed}
              onChange={(e) => setVNeed(e.target.value as VulnerableNeighbor['needCategory'])}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 min-h-[40px]"
            >
              <option value="movilidad_reducida">Movilidad reducida / Silla de ruedas</option>
              <option value="adulto_mayor_solo">Adulto mayor viviendo solo</option>
              <option value="oxigeno_dependiente">Paciente electrodependiente / Oxígeno</option>
              <option value="discapacidad_auditiva_visual">Discapacidad auditiva o visual</option>
            </select>
          </div>

          <div className="text-xs">
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Instrucción para Brigada</label>
            <textarea
              rows={2}
              required
              value={vNote}
              onChange={(e) => setVNote(e.target.value)}
              placeholder="Ej. Requiere camioneta por camino de tierra; medicación refrigerada."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={vConsent}
              onChange={(e) => setVConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300"
            />
            <span>
              Autorizo el tratamiento de estos datos exclusivamente para asistencia en emergencias conforme a la Ley 19.628 (solo visible para Brigada y Coordinador).
            </span>
          </label>

          <button
            type="submit"
            className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-600 min-h-[42px]"
          >
            Registrar Prioridad Vecinal
          </button>
          {vMsg && <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{vMsg}</p>}
        </form>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Lock className="h-4 w-4 text-slate-500" aria-hidden="true" />
              Padrón Prioritario Activo ({vulnerableRecords.length})
            </h3>
            <span className="text-xs font-medium text-slate-500">
              {canModerate ? 'Vista autorizada (Brigada/Coordinador)' : 'Vista protegida (Datos sensibles ocultos)'}
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {vulnerableRecords.map((v) => (
              <div key={v.id} className="py-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">{v.alias}</span>
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Ley 19.628 · {v.sector}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-300">{v.assistanceNote}</p>
                <div className="text-slate-500 font-mono tabular-nums">
                  Brigada asignada: {v.assignedBrigade} · Coord: {v.lat.toFixed(4)}, {v.lon.toFixed(4)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Gestión de Albergues y Cupos en Vivo (Menque y Tomé) */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              Albergues y Cupos en Vivo — Tomé y Menque
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-3xl leading-relaxed">
              Estado de recintos habilitados sobre cota segura, disponibilidad de agua y generador, requerimientos urgentes y control de aforo en tiempo real.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-950">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Abiertos</div>
              <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                {shelterSummary.openCount}/{shelters.length}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-950">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Albergados</div>
              <div className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                {shelterSummary.totalOccupied}/{shelterSummary.totalCapacity}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-950">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Cupos libres</div>
              <div className="text-sm font-bold text-sky-700 dark:text-sky-400 font-mono tabular-nums">
                {shelterSummary.availableSlots}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['todos', 'Menque', 'Tomé Centro', 'Dichato', 'Coliumo', 'Punta de Parra'] as const).map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setShelterSectorFilter(sec)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                  shelterSectorFilter === sec
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {sec === 'todos' ? 'Todos los sectores' : sec}
              </button>
            ))}
          </div>

          {!canModerate && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Modo lectura: cambie su rol arriba a Brigada o Coordinador para actualizar cupos.
            </span>
          )}
        </div>

        {shelterFeedback && (
          <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200">
            {shelterFeedback}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredShelters.map((shelter) => {
            const pct = shelter.capacity > 0 ? Math.min(100, Math.round((shelter.occupied / shelter.capacity) * 100)) : 0;
            const free = Math.max(0, shelter.capacity - shelter.occupied);
            const stMeta = SHELTER_STATUS_META[shelter.status];
            const isBusy = shelterBusyId === shelter.id;

            return (
              <div
                key={shelter.id}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${stMeta.badgeClass}`}>
                        {stMeta.label}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        {shelter.sector} · {shelter.elevationM} m s.n.m.
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                      {shelter.name}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {shelter.address} · Enlace: {shelter.contactUnit}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-lg font-extrabold text-slate-900 dark:text-white font-mono tabular-nums leading-none">
                      {shelter.occupied}
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">/{shelter.capacity}</span>
                    </div>
                    <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mt-1 font-mono tabular-nums">
                      {free} libres ({pct}%)
                    </div>
                  </div>
                </div>

                {/* Live occupancy bar */}
                <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      pct >= 90 ? 'bg-rose-600' : pct >= 65 ? 'bg-amber-500' : 'bg-emerald-600'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {/* Infrastructure & urgent needs */}
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold ${
                      shelter.hasWater
                        ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                        : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                    }`}
                  >
                    <Droplets className="h-3 w-3" aria-hidden="true" />
                    {shelter.hasWater ? 'Agua operativa' : 'Sin agua'}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold ${
                      shelter.hasGenerator
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <Zap className="h-3 w-3" aria-hidden="true" />
                    {shelter.hasGenerator ? 'Generador activo' : 'Sin generador'}
                  </span>
                  {shelter.accessibleMobility && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-200 px-2 py-1 font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                      Acceso movilidad reducida
                    </span>
                  )}
                </div>

                <div className="text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">Insumos requeridos: </span>
                  {shelter.urgentNeeds.length > 0 ? shelter.urgentNeeds.join(', ') : 'Stock cubierto por ahora'}
                </div>

                {canModerate && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy || shelter.occupied <= 0}
                          onClick={() => void handlePatchShelter(shelter, { occupied: Math.max(0, shelter.occupied - 1) })}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 min-h-[34px] font-mono tabular-nums"
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handlePatchShelter(shelter, { occupied: shelter.occupied + 1 })}
                          className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-40 min-h-[34px] font-mono tabular-nums"
                        >
                          +1
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handlePatchShelter(shelter, { occupied: shelter.occupied + 5 })}
                          className="rounded-md bg-sky-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-sky-600 disabled:opacity-40 min-h-[34px] font-mono tabular-nums"
                        >
                          +5
                        </button>
                      </div>

                      <select
                        aria-label={`Estado de ${shelter.name}`}
                        disabled={isBusy}
                        value={shelter.status}
                        onChange={(e) => void handlePatchShelter(shelter, { status: e.target.value as ShelterStatus })}
                        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 min-h-[34px]"
                      >
                        <option value="abierto">Abierto</option>
                        <option value="preparacion">En preparación</option>
                        <option value="lleno">Lleno</option>
                        <option value="cerrado">Cerrado</option>
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handlePatchShelter(shelter, { hasWater: !shelter.hasWater })}
                        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 min-h-[32px]"
                      >
                        {shelter.hasWater ? 'Marcar sin agua' : 'Restablecer agua'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handlePatchShelter(shelter, { hasGenerator: !shelter.hasGenerator })}
                        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 min-h-[32px]"
                      >
                        {shelter.hasGenerator ? 'Apagar generador' : 'Activar generador'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editingShelterNeedId === shelter.id) {
                            setEditingShelterNeedId(null);
                          } else {
                            setEditingShelterNeedId(shelter.id);
                            setShelterNeedDraft(shelter.urgentNeeds.join(', '));
                          }
                        }}
                        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 min-h-[32px]"
                      >
                        Editar insumos
                      </button>
                    </div>

                    {editingShelterNeedId === shelter.id && (
                      <div className="flex items-center gap-1.5 pt-1">
                        <input
                          type="text"
                          value={shelterNeedDraft}
                          onChange={(e) => setShelterNeedDraft(e.target.value)}
                          placeholder="Ej. Frazadas, agua embotellada, pañales"
                          className="flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 min-h-[34px]"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveShelterNeeds(shelter)}
                          className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-slate-950 min-h-[34px]"
                        >
                          Guardar
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Control de Turnos, Vehículos y Equipos de Brigada */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Truck className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              Control de Turnos, Vehículos y Equipos de Brigada
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-3xl leading-relaxed">
              Relevo de cuadrillas vecinales, disponibilidad de camionetas 4x4, motobombas forestales y nivel de combustible o batería en terreno.
            </p>
          </div>

          {canModerate && (
            <button
              type="button"
              onClick={() => setShowBrigadeForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200 whitespace-nowrap shrink-0 min-h-[38px]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {showBrigadeForm ? 'Ocultar formulario' : 'Registrar turno / equipo'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['todos', `Todos (${brigadeResources.length})`],
              ['turno_personal', BRIGADE_CATEGORY_LABELS.turno_personal],
              ['vehiculo', BRIGADE_CATEGORY_LABELS.vehiculo],
              ['equipo_bomba', BRIGADE_CATEGORY_LABELS.equipo_bomba],
              ['radio_energia', BRIGADE_CATEGORY_LABELS.radio_energia],
            ] as ['todos' | BrigadeResourceCategory, string][]
          ).map(([cat, label]) => (
            <button
              key={cat}
              type="button"
              onClick={() => setBrigadeCategoryFilter(cat)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                brigadeCategoryFilter === cat
                  ? 'bg-sky-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {brigadeFeedback && (
          <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200">
            {brigadeFeedback}
          </div>
        )}

        {showBrigadeForm && canModerate && (
          <form
            onSubmit={handleCreateBrigadeResource}
            className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60 space-y-3"
          >
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Nueva Unidad, Turno o Equipo de Terreno
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Código</label>
                <input
                  type="text"
                  value={bCode}
                  onChange={(e) => setBCode(e.target.value)}
                  placeholder="Ej. TUR-C / 4X4-03"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 min-h-[38px]"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Nombre Unidad / Turno</label>
                <input
                  type="text"
                  required
                  value={bName}
                  onChange={(e) => setBName(e.target.value)}
                  placeholder="Ej. Turno Nocturno Menque Alto"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 min-h-[38px]"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Categoría</label>
                <select
                  value={bCategory}
                  onChange={(e) => setBCategory(e.target.value as BrigadeResourceCategory)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 min-h-[38px]"
                >
                  <option value="turno_personal">Turno de personal</option>
                  <option value="vehiculo">Vehículo / 4x4</option>
                  <option value="equipo_bomba">Motobomba / Agua</option>
                  <option value="radio_energia">Radio / Generador</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Responsable</label>
                <input
                  type="text"
                  required
                  value={bLeader}
                  onChange={(e) => setBLeader(e.target.value)}
                  placeholder="Ej. Jefe de Turno A."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 min-h-[38px]"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Sector</label>
                <input
                  type="text"
                  value={bSector}
                  onChange={(e) => setBSector(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 min-h-[38px]"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Horario de turno</label>
                <input
                  type="text"
                  value={bShift}
                  onChange={(e) => setBShift(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 min-h-[38px]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Integrantes</label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={bPersonnel}
                    onChange={(e) => setBPersonnel(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono tabular-nums dark:border-slate-700 dark:bg-slate-900 min-h-[38px]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Comb./Bat %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={bFuelPct}
                    onChange={(e) => setBFuelPct(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono tabular-nums dark:border-slate-700 dark:bg-slate-900 min-h-[38px]"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="text"
                value={bNote}
                onChange={(e) => setBNote(e.target.value)}
                placeholder="Observación rápida (frecuencia VHF, equipo a bordo, etc.)"
                className="flex-1 min-w-[220px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 min-h-[38px]"
              />
              <button
                type="submit"
                disabled={bSubmitting}
                className="rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-600 disabled:opacity-50 min-h-[38px]"
              >
                {bSubmitting ? 'Guardando...' : 'Guardar en pizarra'}
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredBrigadeResources.map((resItem) => {
            const st = BRIGADE_STATUS_META[resItem.status];
            const isBusy = brigadeBusyId === resItem.id;
            const fuelPct = Math.max(0, Math.min(100, resItem.fuelOrBatteryPct));

            return (
              <div
                key={resItem.id}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40 space-y-2.5 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[11px] font-bold text-white font-mono dark:bg-slate-700">
                          {resItem.code}
                        </span>
                        <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${st.badgeClass}`}>
                          {st.label}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-1.5 leading-snug">
                        {resItem.name}
                      </h4>
                    </div>
                    <Wrench className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                  </div>

                  <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    <div className="flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                      <span>
                        <strong>{resItem.leaderOrOperator}</strong> · {resItem.personnelCount} pers. · {resItem.sector}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                      <span>{resItem.shiftSchedule}</span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                        <Fuel className="h-3 w-3" aria-hidden="true" />
                        Combustible / Batería
                      </span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-white">{fuelPct}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          fuelPct <= 25 ? 'bg-rose-600' : fuelPct <= 55 ? 'bg-amber-500' : 'bg-emerald-600'
                        }`}
                        style={{ width: `${fuelPct}%` }}
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    {resItem.note}
                  </p>
                </div>

                {canModerate && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <select
                      aria-label={`Estado de ${resItem.name}`}
                      disabled={isBusy}
                      value={resItem.status}
                      onChange={(e) =>
                        void handlePatchBrigadeResource(resItem, {
                          status: e.target.value as BrigadeResourceStatus,
                        })
                      }
                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 min-h-[32px]"
                    >
                      <option value="operativo">Operativo</option>
                      <option value="en_terreno">En terreno</option>
                      <option value="recarga">En recarga</option>
                      <option value="fuera_servicio">Fuera de servicio</option>
                    </select>

                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={isBusy || fuelPct <= 0}
                        onClick={() =>
                          void handlePatchBrigadeResource(resItem, {
                            fuelOrBatteryPct: Math.max(0, fuelPct - 10),
                          })
                        }
                        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 min-h-[32px] font-mono tabular-nums"
                      >
                        -10%
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || fuelPct >= 100}
                        onClick={() =>
                          void handlePatchBrigadeResource(resItem, {
                            fuelOrBatteryPct: Math.min(100, fuelPct + 10),
                          })
                        }
                        className="rounded-md bg-emerald-700 px-2 py-1 text-[11px] font-bold text-white hover:bg-emerald-600 disabled:opacity-40 min-h-[32px] font-mono tabular-nums"
                      >
                        +10%
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Directorio de Emergencia Local (Menque / Tomé — Vecinos Vulnerables) */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <PhoneCall className="h-4 w-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
              Directorio de Emergencia Local — Menque y Tomé
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-3xl leading-relaxed">
              Gestión de contactos operativos y redes vecinales por sector para activar traslado, respaldo eléctrico, agua potable o atención clínica prioritaria de vecinos vulnerables.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const textList = filteredDirectoryContacts
                  .map(
                    (c) =>
                      `[${c.macroSector} · ${c.subSector}] ${c.contactName}: ${c.phone}${c.altChannel ? ` (${c.altChannel})` : ''} — ${SUPPORT_TYPE_LABELS[c.supportType]}`
                  )
                  .join('\n');
                if (textList) {
                  void handleCopyText('copy-all', textList);
                }
              }}
              disabled={filteredDirectoryContacts.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {copiedId === 'copy-all' ? 'Lista copiada' : 'Copiar lista visible'}
            </button>

            {confirmResetDir ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleResetDirectory}
                  className="rounded-lg bg-rose-700 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-600 whitespace-nowrap shrink-0 min-h-[40px]"
                >
                  Confirmar restablecer
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetDir(false)}
                  className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 min-h-[40px]"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmResetDir(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Restablecer base
              </button>
            )}
          </div>
        </div>

        {/* Sector Filter Bar & Demand Indicator */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  id: 'todos',
                  label: `Todos (${directoryCounts.total})`,
                },
                {
                  id: 'Menque',
                  label: `Menque (${directoryCounts.menqueContacts} · ${directoryCounts.menqueVulnerable} prioritarios)`,
                },
                {
                  id: 'Tomé',
                  label: `Tomé (${directoryCounts.tomeContacts} · ${directoryCounts.tomeVulnerable} prioritarios)`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDirSectorFilter(tab.id)}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[40px] font-mono tabular-nums ${
                  dirSectorFilter === tab.id
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 lg:w-[460px]">
            <div className="relative">
              <Search
                className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={dirQuery}
                onChange={(e) => setDirQuery(e.target.value)}
                placeholder="Buscar subsector, teléfono o apoyo..."
                aria-label="Buscar en el directorio de emergencia local"
                className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 min-h-[40px]"
              />
            </div>

            <select
              value={dirSupportFilter}
              onChange={(e) =>
                setDirSupportFilter(e.target.value as 'todos' | LocalEmergencySupportType)
              }
              aria-label="Filtrar por tipo de apoyo"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 min-h-[40px]"
            >
              <option value="todos">Todos los tipos de apoyo</option>
              {(Object.keys(SUPPORT_TYPE_LABELS) as LocalEmergencySupportType[]).map((key) => (
                <option key={key} value={key}>
                  {SUPPORT_TYPE_LABELS[key]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Directory Grid: Form (left) + Contact Rows (right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-1">
          <form
            ref={directoryFormRef}
            onSubmit={handleSaveDirectoryContact}
            className="lg:col-span-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50 space-y-3 self-start"
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingContactId ? 'Editar contacto sectorial' : 'Agregar número de contacto'}
              </h4>
              {editingContactId && (
                <button
                  type="button"
                  onClick={() => resetDirectoryForm(dMacroSector)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Cancelar
                </button>
              )}
            </div>

            <div className="text-xs">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nombre, Unidad o Enlace Vecinal
              </label>
              <input
                type="text"
                required
                value={dName}
                onChange={(e) => setDName(e.target.value)}
                placeholder="Ej. Delegación JJVV Menque Bajo"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 min-h-[40px]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Sector Principal
                </label>
                <select
                  value={dMacroSector}
                  onChange={(e) => {
                    const next = e.target.value as LocalEmergencySectorMacro;
                    setDMacroSector(next);
                    if (!editingContactId) {
                      setDSubSector(next === 'Menque' ? 'Menque Bajo' : 'Tomé Centro');
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 min-h-[40px]"
                >
                  <option value="Menque">Menque</option>
                  <option value="Tomé">Tomé</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Subsector específico
                </label>
                <input
                  type="text"
                  list={`subsectores-${dMacroSector}`}
                  value={dSubSector}
                  onChange={(e) => setDSubSector(e.target.value)}
                  placeholder="Ej. Menque Alto / Dichato"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 min-h-[40px]"
                />
                <datalist id={`subsectores-${dMacroSector}`}>
                  {SUBSECTOR_SUGGESTIONS[dMacroSector].map((sub) => (
                    <option key={sub} value={sub} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Teléfono de Emergencia
                </label>
                <input
                  type="tel"
                  required
                  value={dPhone}
                  onChange={(e) => setDPhone(e.target.value)}
                  placeholder="Ej. +56 9 4100 0199"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-mono tabular-nums dark:border-slate-700 dark:bg-slate-900 min-h-[40px]"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Radio VHF / Canal Alterno
                </label>
                <input
                  type="text"
                  value={dAltChannel}
                  onChange={(e) => setDAltChannel(e.target.value)}
                  placeholder="Ej. VHF 146.520 MHz"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 min-h-[40px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Tipo de Apoyo Prioritario
                </label>
                <select
                  value={dSupportType}
                  onChange={(e) => setDSupportType(e.target.value as LocalEmergencySupportType)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 min-h-[40px]"
                >
                  {(Object.keys(SUPPORT_TYPE_LABELS) as LocalEmergencySupportType[]).map((key) => (
                    <option key={key} value={key}>
                      {SUPPORT_TYPE_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Cargo / Institución
                </label>
                <input
                  type="text"
                  value={dRole}
                  onChange={(e) => setDRole(e.target.value)}
                  placeholder="Ej. Brigada / Delegado JJVV"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 min-h-[40px]"
                />
              </div>
            </div>

            <div className="text-xs">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Horario / Disponibilidad
              </label>
              <input
                type="text"
                value={dAvailability}
                onChange={(e) => setDAvailability(e.target.value)}
                placeholder="Ej. 24/7 en alerta o 08:00 – 20:00"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 min-h-[40px]"
              />
            </div>

            <div className="text-xs">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Cobertura para Vecinos Vulnerables
              </label>
              <textarea
                rows={2}
                value={dFocus}
                onChange={(e) => setDFocus(e.target.value)}
                placeholder="Ej. Vehículo disponible para traslado de silla de ruedas o entrega de generador portátil."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white min-h-[42px]"
            >
              {editingContactId ? 'Guardar cambios del contacto' : 'Guardar en Directorio Local'}
            </button>

            {dirMsg && (
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {dirMsg}
              </p>
            )}
          </form>

          <div className="lg:col-span-7 divide-y divide-slate-100 dark:divide-slate-800">
            {filteredDirectoryContacts.map((contact) => {
              const isEditing = editingContactId === contact.id;
              const isConfirmingDelete = confirmDeleteId === contact.id;
              return (
                <div
                  key={contact.id}
                  className={`py-3.5 first:pt-0 space-y-2 transition-colors ${
                    isEditing ? 'bg-amber-50/50 dark:bg-amber-950/20 -mx-2 px-2 rounded-lg' : ''
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {contact.contactName}
                        </span>
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          · {contact.roleOrUnit}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        <span
                          className={
                            contact.macroSector === 'Menque'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-sky-700 dark:text-sky-400'
                          }
                        >
                          {contact.macroSector}
                        </span>
                        {' · '}
                        {contact.subSector}
                        {' · '}
                        {SUPPORT_TYPE_LABELS[contact.supportType]}
                        {' · '}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          {contact.availability}
                        </span>
                      </div>
                    </div>

                    <a
                      href={sanitizeTelHref(contact.phone)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-700 px-3 py-2 text-xs font-bold text-white hover:bg-rose-600 font-mono tabular-nums whitespace-nowrap shrink-0 min-h-[40px]"
                    >
                      <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                      {contact.phone}
                    </a>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {contact.vulnerableFocus}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
                    <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {contact.altChannel ? `Canal alterno: ${contact.altChannel}` : 'Sin canal alterno registrado'}
                    </span>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            contact.id,
                            `${contact.contactName} (${contact.macroSector} · ${contact.subSector}): ${contact.phone}`
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 min-h-[36px]"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        {copiedId === contact.id ? 'Copiado' : 'Copiar'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStartEditContact(contact)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 min-h-[36px]"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Editar
                      </button>

                      {isConfirmingDelete ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleDeleteContact(contact.id)}
                            className="inline-flex items-center gap-1 rounded-md bg-rose-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-600 min-h-[36px]"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-md border border-slate-200 px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 min-h-[36px]"
                          >
                            No
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(contact.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-slate-700 dark:text-rose-400 dark:hover:bg-rose-950/40 min-h-[36px]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Eliminar
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {filteredDirectoryContacts.length === 0 && (
              <div className="py-8 text-center space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No se encontraron contactos para los filtros seleccionados en Menque o Tomé.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setDirSectorFilter('todos');
                    setDirSupportFilter('todos');
                    setDirQuery('');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Limpiar filtros del directorio
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
