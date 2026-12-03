export type AlertLevel = 'verde' | 'amarillo' | 'naranja' | 'rojo';

export type HazardType =
  | 'sismo'
  | 'tsunami'
  | 'incendio'
  | 'volcan'
  | 'tornado'
  | 'marejada'
  | 'inundacion'
  | 'uv_calor';

export type UserRole = 'vecino' | 'brigada' | 'coordinador' | 'admin';

export type ReportStatus = 'reportado' | 'verificado' | 'en_respuesta' | 'resuelto';

export interface ActiveAlert {
  id: string;
  source: 'SENAPRED' | 'CAT_BIOBIO' | 'SHOA' | 'CONAF' | 'SERNAGEOMIN' | 'DMC' | 'CSN' | 'MUNICIPAL';
  hazard: HazardType;
  level: AlertLevel;
  title: string;
  commune: string;
  sector: string;
  description: string;
  issuedAt: string;
  expiresAt?: string;
  actionRequired: string;
  officialUrl?: string;
}

export interface AgencyFeedStatus {
  senapred: 'live' | 'cached' | 'offline';
  catBiobio: 'live' | 'cached' | 'offline';
  lastCheckedAt: string;
  senapredActiveBiobioCount: number;
  catBiobioBulletinsCount: number;
}

export interface StateAgencySyncInfo {
  lastAgencySyncAt: string;
  nextAgencySyncAt: string;
  syncIntervalMinutes: number;
  monitoredAgencies: string[];
  upstreamStatus?: AgencyFeedStatus;
}

export type WeatherLocationId = 'menque' | 'tome' | 'gps';

export interface LiveGpsSnapshot {
  lat: number;
  lon: number;
  accuracyM: number;
  speedKmh?: number | null;
  headingDeg?: number | null;
  updatedAt: string;
  isoTimestamp: string;
  sectorLabel?: string;
}

export interface WeatherTelemetry {
  locationId: WeatherLocationId;
  locationName: string;
  lat: number;
  lon: number;
  current: {
    temperature: number;
    apparentTemperature: number;
    humidity: number;
    dewPoint: number;
    windSpeed: number;
    windDirection: number;
    windCardinal: string;
    windGusts: number;
    pressure: number;
    precipitation: number;
    precipitationProb: number;
    uvIndex: number;
    visibilityMeters: number;
    weatherCode: number;
    weatherLabel: string;
  };
  fireWeather: {
    fwiScore: number;
    fuelMoistureEstimate: number;
    riskLevel: AlertLevel;
    riskLabel: string;
    crossRuleTriggered: boolean;
    crossRuleMessage: string;
    rain7dMm: number;
  };
  hourlyPast24h?: Array<{
    time: string;
    temp: number;
    humidity: number;
    windSpeed: number;
    precipProb: number;
  }>;
  hourly: Array<{
    time: string;
    temp: number;
    humidity: number;
    windSpeed: number;
    windGusts: number;
    windDirection?: number;
    windCardinal?: string;
    uvIndex: number;
    precipProb: number;
  }>;
  daily: Array<{
    date: string;
    tempMax: number;
    tempMin: number;
    windMax: number;
    uvMax: number;
    precipSum: number;
    precipProbMax: number;
  }>;
  lastUpdated: string;
  isCachedFallback: boolean;
  sourceNote: string;
}

export interface EarthquakeEvent {
  id: string;
  magnitude: number;
  depthKm: number;
  place: string;
  lat: number;
  lon: number;
  time: string;
  distanceToMenqueKm: number;
  tsunamiEvaluation: 'sin_peligro' | 'evaluacion_shoa' | 'alerta_tsunami';
  source: 'CSN' | 'EMSC' | 'CSN / EMSC' | 'CSN / USGS' | 'USGS' | 'Histórico 27F';
}

export type EavTechnicalLevel = 0 | 1 | 2 | 3 | 4 | 5;

export interface VolcanoStatus {
  id: string;
  name: string;
  region: string;
  distanceToTomeKm: number;
  elevationM: number;
  eavLevel: EavTechnicalLevel;
  eavLabel: string;
  alertLevel: AlertLevel;
  senapredAlertLabel: string;
  sernageominNote: string;
  ashRiskBiobio: string;
  lat: number;
  lon: number;
  updatedAt: string;
}

export interface ThermalAnomaly {
  id: string;
  lat: number;
  lon: number;
  sector: string;
  frpMw: number;
  confidence: 'alta' | 'media' | 'baja';
  detectedAt: string;
  source: string;
  status: 'monitoreo' | 'controlado' | 'activo';
}

export interface CommunityReport {
  id: string;
  type: 'humo' | 'fuga_agua_gas' | 'via_bloqueada' | 'persona_herida' | 'marejada' | 'corte_electrico';
  title: string;
  description: string;
  sector: string;
  lat: number;
  lon: number;
  status: ReportStatus;
  severity: AlertLevel;
  reporterName: string;
  createdAt: string;
  updatedAt: string;
  photoDataUrl?: string;
}

export interface VulnerableNeighbor {
  id: string;
  alias: string;
  sector: string;
  needCategory: 'movilidad_reducida' | 'adulto_mayor_solo' | 'oxigeno_dependiente' | 'discapacidad_auditiva_visual';
  assistanceNote: string;
  lat: number;
  lon: number;
  consentLey19628: boolean;
  assignedBrigade: string;
  createdAt: string;
}

export interface FamilyMember {
  id: string;
  name: string;
  relation: string;
  medicalNotes: string;
  phone: string;
}

export interface FamilyPlan {
  householdName: string;
  sector: string;
  primaryMeetingPoint: string;
  secondaryMeetingPoint: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  members: FamilyMember[];
  kitChecklist: Record<string, boolean>;
}

export interface RiskAssessmentResult {
  lat: number;
  lon: number;
  nearestSector: string;
  insideZait: boolean;
  zaitZoneName: string | null;
  distanceToSafeZoneM: number;
  nearestSafeZoneName: string;
  nearestSafeZoneCoords: [number, number];
  distanceToSupplyZoneM: number;
  nearestSupplyZoneName: string;
  nearestSupplyZoneCoords: [number, number];
  insideIuf: boolean;
  iufZoneName: string | null;
  wildfireExposure: AlertLevel;
  tsunamiExposure: AlertLevel;
  seismicSoilNote: string;
  uvRecommendation: string;
}

export interface ActiveFirePoint {
  id: string;
  label: string;
  sector: string;
  lat: number;
  lon: number;
  intensityMw: number;
  source: 'CONAF / FIRMS' | 'Reporte Vecinal' | 'Simulacro IUF';
  isSimulated?: boolean;
}

export interface FireIsochrone {
  hours: 1 | 2 | 4;
  label: string;
  headDistanceM: number;
  flankWidthM: number;
  areaHectares: number;
  polygon: [number, number][];
}

export interface FireSpreadProjection {
  firePoint: ActiveFirePoint;
  windFromDeg: number;
  windFromCardinal: string;
  spreadToDeg: number;
  spreadToCardinal: string;
  windSpeedKmh: number;
  windGustsKmh: number;
  rateOfSpreadMPerHour: number;
  spottingRisk: boolean;
  coneHalfAngleDeg: number;
  spreadConePolygon: [number, number][];
  windVectorTip: [number, number];
  isochrones: FireIsochrone[];
  heatNodes: Array<{ lat: number; lon: number; weight: number }>;
  threatenedSafeZones: string[];
  threatenedSupplyZones: string[];
}

export interface FireHydrantPoint {
  id: string;
  code: string;
  address: string;
  sector: string;
  lat: number;
  lon: number;
  hydrantType: 'columna' | 'subterraneo' | 'grifo_rural_apr';
  status: 'operativo' | 'baja_presion' | 'mantencion';
  flowLpm: number;
  operator: string;
  source: 'SISS / Catastro Oficial' | 'Catastro Tomé / Essbio' | 'Red APR Rural' | 'OpenStreetMap';
  note?: string;
}

export type ForestGridPriority = 'critica_iuf' | 'alta_iuf' | 'costera_zait' | 'urbana_rural';

export interface ForestGridCell {
  id: string;
  code: string;
  utmCode: string;
  conafPriorityCode: 'P1' | 'P2' | 'P3' | 'ZC';
  fuelModel: string;
  colLetter: string;
  rowNumber: number;
  bounds: [[number, number], [number, number]];
  center: [number, number];
  sector: string;
  iufZoneName: string | null;
  zaitZoneName: string | null;
  priority: ForestGridPriority;
  hydrantCount: number;
  safeZoneCount: number;
  supplyZoneCount: number;
  dispatchProtocol: string;
}

export interface PcuLogEntry {
  id: string;
  incidentName: string;
  gridCode: string;
  companyCode: string;
  dispatchTime: string;
  departTime: string;
  arrivalTime: string;
  personnelCount: number;
  waterLiters: number;
  status: 'en_ruta' | 'en_escena' | 'abasteciendo' | 'retirada';
  notes: string;
  createdAt: string;
}

export type LocalEmergencySectorMacro = 'Menque' | 'Tomé';

export type LocalEmergencySupportType =
  | 'movilidad_traslado'
  | 'electrodependiente'
  | 'salud_posta'
  | 'brigada_evacuacion'
  | 'apr_agua'
  | 'jjvv_vecinal';

export interface LocalEmergencyContact {
  id: string;
  contactName: string;
  roleOrUnit: string;
  macroSector: LocalEmergencySectorMacro;
  subSector: string;
  phone: string;
  altChannel?: string;
  supportType: LocalEmergencySupportType;
  vulnerableFocus: string;
  availability: string;
  isDefault?: boolean;
  updatedAt: string;
}

export type HistoricalIufSector =
  | 'Menque'
  | 'Dichato'
  | 'Coliumo'
  | 'Cocholguín'
  | 'Tomé Centro'
  | 'Punta de Parra'
  | 'Rafael';

export interface HistoricalIufFirePoint {
  id: string;
  year: number;
  seasonLabel: string;
  sector: HistoricalIufSector;
  subSector: string;
  lat: number;
  lon: number;
  hectaresAffected: number;
  severity: 'baja' | 'media' | 'alta' | 'critica';
  fuelType: 'Pino Radiata' | 'Eucalipto' | 'Matorral / Pastizal' | 'Interfaz Mixta IUF';
  causeCategory: string;
  source: string;
  weight: number; // 0.25..1.0 normalized KDE weight
  isLiveReport?: boolean;
}

export type WaterPointKind = 'piscina_forestal' | 'estanque_apr' | 'vertiente_estero' | 'helipunto';
export type FireTruckAccessLevel = 'aljibe_pesado' | 'carro_forestal_4x4' | 'solo_motobomba_aereo';

export interface RuralWaterPoint {
  id: string;
  code: string;
  name: string;
  sector: string;
  waterKind: WaterPointKind;
  capacityLiters: number;
  truckAccess: FireTruckAccessLevel;
  couplingSpec: string;
  operationalStatus: 'operativo' | 'baja_reserva' | 'solo_verano';
  lat: number;
  lon: number;
  accessNote: string;
}

export interface BottleneckCorridor {
  id: string;
  name: string;
  sector: string;
  hazard: 'tsunami' | 'incendio' | 'dual';
  roadType: string;
  lat: number;
  lon: number;
  alternateNote: string;
}

export interface TouristBeachSpot {
  id: string;
  name: string;
  sector: string;
  subtitleEn: string;
  lat: number;
  lon: number;
  nearestSafeZoneId: string;
  walkingMinutes: number;
  hazardNote: string;
}

export type SciFacilityKind = 'pc' | 'acv' | 'helibase' | 'division';

export interface SciFacility {
  id: string;
  code: string;
  kind: SciFacilityKind;
  name: string;
  sector: string;
  elevationM: number;
  lat: number;
  lon: number;
  capacityNote: string;
  vhfChannel: string;
  safetyNote: string;
}

export type SciCommandMode = 'mando_unico' | 'comando_unificado';

export type SciDivisionId = 'div_alfa' | 'div_bravo' | 'grupo_agua' | 'grupo_evac' | 'acv_espera';

export type SciResourceStatus = 'acv_espera' | 'asignado' | 'fuera_servicio' | 'desmovilizado';

export interface SciResourceEntry {
  id: string;
  unitName: string;
  agency: 'Bomberos Tomé' | 'CONAF' | 'Municipalidad / COGRID' | 'Carabineros' | 'Armada / Capitanía' | 'SAMU / Salud' | 'Brigada Vecinal';
  resourceType: string;
  personnelCount: number;
  divisionId: SciDivisionId;
  status: SciResourceStatus;
  vhfChannel: string;
  checkInTime: string;
}

export interface SciCommandTransfer {
  id: string;
  time: string;
  fromCommander: string;
  fromAgency: string;
  toCommander: string;
  toAgency: string;
  mode: SciCommandMode;
  summary: string;
}

export interface SciIncidentState {
  incidentName: string;
  incidentCode: string;
  sector: string;
  gridCode: string;
  operationalPeriod: string;
  commandMode: SciCommandMode;
  unifiedAgencies: string[];
  incidentCommander: string;
  icAgency: string;
  safetyOfficer: string;
  liaisonOfficer: string;
  infoOfficer: string;
  opsChief: string;
  planningChief: string;
  logisticsChief: string;
  adminChief: string;
  activePcFacilityId: string;
  activeAcvFacilityId: string;
  customPcCoords: [number, number] | null;
  objectives: string[];
  escapeRouteNote: string;
  safetyZoneNote: string;
  safetyStopActive: boolean;
  lacesChecked: {
    lookouts: boolean;
    anchorPoint: boolean;
    communications: boolean;
    escapeRoutes: boolean;
    safetyZones: boolean;
  };
  resources: SciResourceEntry[];
  transfers: SciCommandTransfer[];
  updatedAt: string;
}

export type SafeCheckinStatus = 'a_salvo' | 'necesita_apoyo';

export interface SafeCheckinRecord {
  id: string;
  familyName: string;
  peopleCount: number;
  sector: string;
  status: SafeCheckinStatus;
  note: string;
  lat: number;
  lon: number;
  gpsAttached: boolean;
  createdAt: string;
  updatedAt: string;
  resolvedByBrigade?: boolean;
}

export interface PendingOfflineReport {
  clientId: string;
  type: CommunityReport['type'];
  severity: AlertLevel;
  sector: string;
  title: string;
  description: string;
  reporterName: string;
  lat: number;
  lon: number;
  photoDataUrl?: string;
  queuedAt: string;
}

export interface PendingOfflineCheckin {
  clientId: string;
  familyName: string;
  peopleCount: number;
  sector: string;
  status: SafeCheckinStatus;
  note: string;
  lat: number;
  lon: number;
  gpsAttached: boolean;
  queuedAt: string;
}

export type SeismicThresholdMag = 3 | 4 | 5;
export type SeismicMaxDistanceKm = 0 | 150 | 250 | 400;

export type AppViewMode = 'auto' | 'web' | 'app';

export type ShelterStatus = 'abierto' | 'preparacion' | 'lleno' | 'cerrado';

export interface ShelterRecord {
  id: string;
  name: string;
  sector: 'Menque' | 'Tomé Centro' | 'Dichato' | 'Coliumo' | 'Bellavista' | 'Punta de Parra';
  address: string;
  elevationM: number;
  capacity: number;
  occupied: number;
  status: ShelterStatus;
  hasWater: boolean;
  hasGenerator: boolean;
  accessibleMobility: boolean;
  urgentNeeds: string[];
  notes: string;
  contactUnit: string;
  updatedAt: string;
}

export type BrigadeResourceCategory = 'turno_personal' | 'vehiculo' | 'equipo_bomba' | 'radio_energia';
export type BrigadeResourceStatus = 'operativo' | 'en_terreno' | 'recarga' | 'fuera_servicio';

export interface BrigadeResourceRecord {
  id: string;
  code: string;
  name: string;
  category: BrigadeResourceCategory;
  sector: string;
  leaderOrOperator: string;
  shiftSchedule: string;
  personnelCount: number;
  fuelOrBatteryPct: number;
  status: BrigadeResourceStatus;
  note: string;
  updatedAt: string;
}

export type RoadCorridorStatus = 'despejada' | 'con_restriccion' | 'bloqueada';

export type RoadStatusSource =
  | 'MONITOREO_LOCAL'
  | 'SENAPRED'
  | 'CAT_BIOBIO'
  | 'BRIGADA_CORRECCION'
  | 'REPORTE_VECINAL';

export interface RoadCorridorState {
  corridorId: string;
  name: string;
  sector: string;
  hazard: 'tsunami' | 'incendio' | 'dual';
  roadType: string;
  lat: number;
  lon: number;
  alternateNote: string;
  status: RoadCorridorStatus;
  cause: string;
  source: RoadStatusSource;
  sourceLabel: string;
  updatedBy: string;
  updatedAt: string;
  manualOverride?: boolean;
  linkedReportId?: string | null;
  officialRefUrl?: string;
}

export interface CatBiobioBulletin {
  id: string;
  source: 'SENAPRED' | 'CAT_BIOBIO';
  title: string;
  location: string;
  zone: string;
  category: string;
  dateLabel: string;
  description: string;
  url?: string;
  affectsTomeCorridor: boolean;
  matchedCorridorId?: string;
  suggestedRoadStatus?: RoadCorridorStatus;
  issuedAt: string;
}
