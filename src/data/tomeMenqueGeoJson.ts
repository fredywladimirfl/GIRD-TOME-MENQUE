import type {
  AlertLevel,
  BottleneckCorridor,
  FireHydrantPoint,
  ForestGridCell,
  ForestGridPriority,
  RiskAssessmentResult,
  RuralWaterPoint,
  SciFacility,
  TouristBeachSpot,
} from '../types/gird';
import tomeSissHydrantsRaw from './tomeSissHydrants.json';

export interface SectorPreset {
  id: string;
  name: string;
  lat: number;
  lon: number;
  zoom: number;
  description: string;
}

export const SECTOR_PRESETS: SectorPreset[] = [
  {
    id: 'menque',
    name: 'Menque (Bajo y Alto)',
    lat: -36.5085,
    lon: -72.9275,
    zoom: 14,
    description: 'Sector costero-rural norte de Tomé, interfaz pino/eucalipto y caleta expuesta a tsunami.',
  },
  {
    id: 'dichato',
    name: 'Dichato y Pingueral',
    lat: -36.5445,
    lon: -72.9335,
    zoom: 14,
    description: 'Bahía de alta exposición ZAIT (histórico 27F 2010) y laderas boscosas.',
  },
  {
    id: 'coliumo',
    name: 'Coliumo (Colomines)',
    lat: -36.5565,
    lon: -72.957,
    zoom: 14,
    description: 'Caleta pesquera y península con rutas de evacuación hacia sector Mirador.',
  },
  {
    id: 'cocholgue',
    name: 'Cocholguín (Cocholgüe)',
    lat: -36.5935,
    lon: -72.9765,
    zoom: 14,
    description: 'Caleta costera con pendientes pronunciadas e interfaz urbano-forestal contigua.',
  },
  {
    id: 'tome_centro',
    name: 'Tomé Centro',
    lat: -36.6176,
    lon: -72.9569,
    zoom: 14,
    description: 'Área urbana, borde costero Bellavista–El Morro, Hospital y Hub Logístico Municipal.',
  },
  {
    id: 'punta_parra',
    name: 'Punta de Parra',
    lat: -36.658,
    lon: -72.9755,
    zoom: 14,
    description: 'Acceso sur de Tomé, balneario costero y quebradas forestales.',
  },
  {
    id: 'rafael',
    name: 'Rafael (Rural Interior)',
    lat: -36.6285,
    lon: -72.796,
    zoom: 13,
    description: 'Sector agrícola y forestal interior, alta prioridad de incendios en verano.',
  },
];

export interface ZonePolygonFeature {
  id: string;
  name: string;
  sector: string;
  category: 'zait' | 'iuf' | 'safe_polygon';
  level: AlertLevel;
  cotaOrFuel: string;
  description: string;
  coordinates: [number, number][]; // [lat, lon]
}

export interface SafeZonePoint {
  id: string;
  name: string;
  sector: string;
  lat: number;
  lon: number;
  elevationM: number;
  capacityPersons: number;
  hazardScope: 'Tsunami e Incendio' | 'Tsunami' | 'Incendio Forestal';
  accessNote: string;
}

export interface SupplyZonePoint {
  id: string;
  code: string;
  name: string;
  sector: string;
  lat: number;
  lon: number;
  waterLiters: number;
  foodRations72h: number;
  powerBackup: string;
  medicalSupport: string;
  operationalStatus: 'operativo' | 'reserva_parcial';
  suppliesList: string[];
}

export interface EvacuationRouteFeature {
  id: string;
  name: string;
  sector: string;
  hazard: 'tsunami' | 'incendio' | 'dual';
  targetSafeZoneId: string;
  distanceM: number;
  coordinates: [number, number][];
}

export interface CriticalInfraPoint {
  id: string;
  type: 'bomberos' | 'salud' | 'carabineros' | 'radio_vecinal' | 'agua_incendio' | 'historico';
  name: string;
  sector: string;
  lat: number;
  lon: number;
  detail: string;
  phone?: string;
  shortBadge?: string;
  address?: string;
}

// 1. ZAIT / CITSU SHOA Tsunami Inundation Polygons (Cota < 30m)
export const ZAIT_POLYGONS: ZonePolygonFeature[] = [
  {
    id: 'zait-menque-bajo',
    name: 'ZAIT Menque Bajo · Caleta y Borde Costero',
    sector: 'Menque',
    category: 'zait',
    level: 'rojo',
    cotaOrFuel: 'Cota 0–30 msnm (SHOA)',
    description:
      'Planicie costera de Menque Bajo y desembocadura de estero. Evacuación obligatoria inmediata ante sismo que impida mantenerse en pie.',
    coordinates: [
      [-36.5015, -72.9368],
      [-36.5018, -72.9305],
      [-36.5088, -72.9288],
      [-36.5112, -72.9332],
      [-36.5072, -72.9382],
    ],
  },
  {
    id: 'zait-pingueral',
    name: 'ZAIT Pingueral Norte–Sur',
    sector: 'Pingueral',
    category: 'zait',
    level: 'rojo',
    cotaOrFuel: 'Cota 0–30 msnm (SHOA)',
    description: 'Estero Pingueral y borde costero residencial; evacuación hacia ladera oriente.',
    coordinates: [
      [-36.5295, -72.9395],
      [-36.5302, -72.9312],
      [-36.5385, -72.9305],
      [-36.5382, -72.9392],
    ],
  },
  {
    id: 'zait-dichato',
    name: 'ZAIT Bahía de Dichato (Zona Cero 27F)',
    sector: 'Dichato',
    category: 'zait',
    level: 'rojo',
    cotaOrFuel: 'Cota 0–30 msnm (SHOA / CITSU)',
    description: 'Planicie urbana completa de Dichato y estero. Histórica penetración de tsunami 27F 2010.',
    coordinates: [
      [-36.5435, -72.9375],
      [-36.5442, -72.9255],
      [-36.5545, -72.9262],
      [-36.5538, -72.9378],
    ],
  },
  {
    id: 'zait-coliumo',
    name: 'ZAIT Caleta Coliumo y Vegas de Coliumo',
    sector: 'Coliumo',
    category: 'zait',
    level: 'rojo',
    cotaOrFuel: 'Cota 0–30 msnm (SHOA)',
    description: 'Borde costero y vega baja de Coliumo/Colomines; evacuar hacia lomas centrales.',
    coordinates: [
      [-36.5512, -72.9615],
      [-36.5522, -72.9502],
      [-36.5618, -72.9515],
      [-36.5605, -72.9625],
    ],
  },
  {
    id: 'zait-cocholgue',
    name: 'ZAIT Caleta Cocholguín',
    sector: 'Cocholguín',
    category: 'zait',
    level: 'rojo',
    cotaOrFuel: 'Cota 0–30 msnm (SHOA)',
    description: 'Borde costero inferior de caleta Cocholguín; acceso directo a escalas hacia zona alta.',
    coordinates: [
      [-36.5895, -72.9812],
      [-36.5902, -72.9742],
      [-36.5975, -72.9748],
      [-36.5968, -72.9818],
    ],
  },
  {
    id: 'zait-tome-centro',
    name: 'ZAIT Tomé Centro · Bellavista y El Morro',
    sector: 'Tomé Centro',
    category: 'zait',
    level: 'rojo',
    cotaOrFuel: 'Cota 0–30 msnm (SHOA)',
    description: 'Costanera Tomé, sector textil Bellavista y playa El Morro.',
    coordinates: [
      [-36.6115, -72.9625],
      [-36.6122, -72.9535],
      [-36.6238, -72.9542],
      [-36.6232, -72.9632],
    ],
  },
  {
    id: 'zait-punta-parra',
    name: 'ZAIT Punta de Parra',
    sector: 'Punta de Parra',
    category: 'zait',
    level: 'rojo',
    cotaOrFuel: 'Cota 0–30 msnm (SHOA)',
    description: 'Planicie costera y estero Punta de Parra.',
    coordinates: [
      [-36.6542, -72.9802],
      [-36.6548, -72.9722],
      [-36.6625, -72.9732],
      [-36.6618, -72.9808],
    ],
  },
];

// 2. IUF (Interfaz Urbano-Forestal) CONAF Polygons
export const IUF_POLYGONS: ZonePolygonFeature[] = [
  {
    id: 'iuf-menque-bosque',
    name: 'IUF Menque · Plantaciones Pino Radiata y Eucalipto',
    sector: 'Menque',
    category: 'iuf',
    level: 'naranja',
    cotaOrFuel: 'Combustible continuo Pino/Eucalipto + Matorral',
    description:
      'Masa forestal rodeando Camino Público Menque y quebradas hacia Dichato. Alta velocidad de propagación con viento SW.',
    coordinates: [
      [-36.4985, -72.9315],
      [-36.4995, -72.9095],
      [-36.5215, -72.9075],
      [-36.5225, -72.9275],
      [-36.5125, -72.9295],
    ],
  },
  {
    id: 'iuf-dichato-laderas',
    name: 'IUF Laderas Oriente Dichato – Pingueral',
    sector: 'Dichato',
    category: 'iuf',
    level: 'naranja',
    cotaOrFuel: 'Pino insigne adulto + pendiente > 20%',
    description: 'Cinturón forestal que rodea las zonas altas de evacuación de Dichato y Pingueral.',
    coordinates: [
      [-36.5275, -72.9285],
      [-36.5295, -72.9085],
      [-36.5575, -72.9115],
      [-36.5565, -72.9265],
    ],
  },
  {
    id: 'iuf-coliumo-sur',
    name: 'IUF Coliumo – Quebrada Las Golondrinas',
    sector: 'Coliumo',
    category: 'iuf',
    level: 'amarillo',
    cotaOrFuel: 'Matorral esclerófilo y eucalipto',
    description: 'Interfaz rural-forestal al sur de Coliumo y camino hacia Tomé.',
    coordinates: [
      [-36.5615, -72.9635],
      [-36.5625, -72.9435],
      [-36.5785, -72.9445],
      [-36.5775, -72.9645],
    ],
  },
  {
    id: 'iuf-cocholgue-alto',
    name: 'IUF Cocholguín Alto – Camino Viejo',
    sector: 'Cocholguín',
    category: 'iuf',
    level: 'naranja',
    cotaOrFuel: 'Eucalipto denso en quebrada costera',
    description: 'Pendientes con vegetación inflamable junto a viviendas en parte alta de Cocholguín.',
    coordinates: [
      [-36.5865, -72.9735],
      [-36.5875, -72.9595],
      [-36.6015, -72.9605],
      [-36.6005, -72.9745],
    ],
  },
  {
    id: 'iuf-tome-cerros',
    name: 'IUF Cerros Tomé (Frutillares – Cerro El Santo)',
    sector: 'Tomé Centro',
    category: 'iuf',
    level: 'amarillo',
    cotaOrFuel: 'Interfaz periurbana mixta',
    description: 'Borde urbano-forestal oriental de Tomé con exposición a pavesas.',
    coordinates: [
      [-36.6085, -72.9515],
      [-36.6095, -72.9365],
      [-36.6295, -72.9375],
      [-36.6285, -72.9525],
    ],
  },
  {
    id: 'iuf-rafael-valle',
    name: 'IUF Valle y Plantaciones de Rafael',
    sector: 'Rafael',
    category: 'iuf',
    level: 'naranja',
    cotaOrFuel: 'Plantaciones extensivas + pastizal seco',
    description: 'Zona crítica de incendios rurales de rápida expansión en temporada estival (dic–mar).',
    coordinates: [
      [-36.6125, -72.8185],
      [-36.6135, -72.7755],
      [-36.6455, -72.7765],
      [-36.6445, -72.8195],
    ],
  },
];

// 3. Zonas Seguras (Safe Zones > 30m / Cortafuegos)
export const SAFE_ZONES: SafeZonePoint[] = [
  {
    id: 'sz-menque-alto',
    name: 'Zona Segura Menque Alto · Camino Público',
    sector: 'Menque',
    lat: -36.5125,
    lon: -72.919,
    elevationM: 48,
    capacityPersons: 350,
    hazardScope: 'Tsunami e Incendio',
    accessNote: 'Explanada despejada con cortafuego perimetral de 30m sobre cota tsunami.',
  },
  {
    id: 'sz-menque-sede',
    name: 'Punto de Encuentro Sede Junta de Vecinos Menque',
    sector: 'Menque',
    lat: -36.5102,
    lon: -72.9242,
    elevationM: 54,
    capacityPersons: 220,
    hazardScope: 'Tsunami',
    accessNote: 'Sobre cota 30m SHOA; cuenta con radio vecinal VHF y estacionamiento para ambulancia.',
  },
  {
    id: 'sz-pingueral-alto',
    name: 'Zona Segura Ladera Oriente Pingueral',
    sector: 'Pingueral',
    lat: -36.5335,
    lon: -72.9265,
    elevationM: 44,
    capacityPersons: 400,
    hazardScope: 'Tsunami',
    accessNote: 'Acceso directo por calle principal hacia cerro oriente.',
  },
  {
    id: 'sz-dichato-cerro',
    name: 'Zona Segura Cerro Dichato · Villa Los Álamos',
    sector: 'Dichato',
    lat: -36.5482,
    lon: -72.9212,
    elevationM: 46,
    capacityPersons: 1800,
    hazardScope: 'Tsunami e Incendio',
    accessNote: 'Zona alta consolidada post-27F con iluminación autónoma y señalética SHOA/SENAPRED.',
  },
  {
    id: 'sz-coliumo-mirador',
    name: 'Zona Segura Mirador Coliumo',
    sector: 'Coliumo',
    lat: -36.5558,
    lon: -72.9475,
    elevationM: 52,
    capacityPersons: 650,
    hazardScope: 'Tsunami',
    accessNote: 'Meseta alta central de la península de Coliumo.',
  },
  {
    id: 'sz-cocholgue-alto',
    name: 'Zona Segura Alto Cocholguín',
    sector: 'Cocholguín',
    lat: -36.5928,
    lon: -72.9688,
    elevationM: 49,
    capacityPersons: 500,
    hazardScope: 'Tsunami',
    accessNote: 'Acceso mediante escaleras peatonales señalizadas desde la caleta.',
  },
  {
    id: 'sz-tome-el-santo',
    name: 'Zona Segura Cerro El Santo · Tomé Alto',
    sector: 'Tomé Centro',
    lat: -36.6182,
    lon: -72.9478,
    elevationM: 42,
    capacityPersons: 3200,
    hazardScope: 'Tsunami e Incendio',
    accessNote: 'Área abierta urbana sobre cota de inundación; próxima a recinto hospitalario.',
  },
  {
    id: 'sz-punta-parra-alto',
    name: 'Zona Segura Alto Punta de Parra',
    sector: 'Punta de Parra',
    lat: -36.6572,
    lon: -72.9675,
    elevationM: 45,
    capacityPersons: 450,
    hazardScope: 'Tsunami',
    accessNote: 'Sector alto junto a ruta hacia Tomé–Concepción.',
  },
  {
    id: 'sz-rafael-plaza',
    name: 'Zona Segura Plaza y Escuela de Rafael',
    sector: 'Rafael',
    lat: -36.6285,
    lon: -72.796,
    elevationM: 145,
    capacityPersons: 700,
    hazardScope: 'Incendio Forestal',
    accessNote: 'Área urbana despejada con perímetro sin combustible pesado.',
  },
];

// 4. Zonas de Abastecimiento (Supply Zones - Requested explicitly)
export const SUPPLY_ZONES: SupplyZonePoint[] = [
  {
    id: 'sup-menque-apr',
    code: 'ZA-01',
    name: 'Abastecimiento Menque Alto · APR y Sede Vecinal',
    sector: 'Menque',
    lat: -36.5114,
    lon: -72.9221,
    waterLiters: 25000,
    foodRations72h: 180,
    powerBackup: 'Generador Diésel 15 kVA + Panel Solar 3 kW',
    medicalSupport: 'Botiquín trauma, férulas y desfibrilador comunitario DEA',
    operationalStatus: 'operativo',
    suppliesList: ['Agua potable (25.000 L)', 'Raciones 72h', 'Frazadas y carpas', 'Radio VHF', 'Combustible reserva'],
  },
  {
    id: 'sup-dichato-acopio',
    code: 'ZA-02',
    name: 'Centro de Abastecimiento y Acopio Dichato',
    sector: 'Dichato',
    lat: -36.5495,
    lon: -72.9225,
    waterLiters: 45000,
    foodRations72h: 520,
    powerBackup: 'Grupo electrógeno 40 kVA',
    medicalSupport: 'Puesto Médico Avanzado (PMA) / Insumos SAMU',
    operationalStatus: 'operativo',
    suppliesList: ['Agua potable (45.000 L)', 'Kit higiene y pañales', 'Raciones familiares', 'Oxígeno portátil'],
  },
  {
    id: 'sup-coliumo-abasto',
    code: 'ZA-03',
    name: 'Punto de Abastecimiento Mirador Coliumo',
    sector: 'Coliumo',
    lat: -36.5565,
    lon: -72.9488,
    waterLiters: 18000,
    foodRations72h: 160,
    powerBackup: 'Generador 10 kVA + Estación carga USB',
    medicalSupport: 'Primeros auxilios e insumos quemaduras',
    operationalStatus: 'operativo',
    suppliesList: ['Estanques agua 18.000 L', 'Alimentos no perecibles', 'Linternas y pilas'],
  },
  {
    id: 'sup-cocholgue-abasto',
    code: 'ZA-04',
    name: 'Punto de Abastecimiento Alto Cocholguín',
    sector: 'Cocholguín',
    lat: -36.5934,
    lon: -72.9698,
    waterLiters: 14000,
    foodRations72h: 140,
    powerBackup: 'Generador portátil 8 kVA',
    medicalSupport: 'Botiquín básico y mascarillas N95 humo',
    operationalStatus: 'reserva_parcial',
    suppliesList: ['Agua potable 14.000 L', 'Mascarillas P100/N95', 'Raciones 72h'],
  },
  {
    id: 'sup-tome-hub',
    code: 'ZA-05',
    name: 'Hub Logístico Central Tomé · Estadio Municipal',
    sector: 'Tomé Centro',
    lat: -36.6152,
    lon: -72.9504,
    waterLiters: 120000,
    foodRations72h: 1800,
    powerBackup: 'Planta respaldo 120 kVA + Estanque diésel 2.000 L',
    medicalSupport: 'Coordinación directa Hospital de Tomé y SAMU',
    operationalStatus: 'operativo',
    suppliesList: [
      'Cisterna 120.000 L',
      '1.800 cajas alimentación SENAPRED',
      'Helipuerto de emergencia',
      'Albergue modular',
    ],
  },
  {
    id: 'sup-rafael-rural',
    code: 'ZA-06',
    name: 'Centro de Abastecimiento Rural Rafael',
    sector: 'Rafael',
    lat: -36.6292,
    lon: -72.7945,
    waterLiters: 35000,
    foodRations72h: 320,
    powerBackup: 'Generador 25 kVA',
    medicalSupport: 'Insumos Posta Rural Rafael y tratamiento inhalación humo',
    operationalStatus: 'operativo',
    suppliesList: ['Agua 35.000 L', 'Piscina apoyo helicópteros CONAF', 'Raciones y forraje animal'],
  },
];

// 5. Recommended Evacuation Routes
export const EVACUATION_ROUTES: EvacuationRouteFeature[] = [
  {
    id: 'evac-menque-1',
    name: 'Ruta Menque Bajo → Sede Vecinal / Menque Alto',
    sector: 'Menque',
    hazard: 'tsunami',
    targetSafeZoneId: 'sz-menque-alto',
    distanceM: 1480,
    coordinates: [
      [-36.5058, -72.9345],
      [-36.5078, -72.9292],
      [-36.5102, -72.9242],
      [-36.5125, -72.919],
    ],
  },
  {
    id: 'evac-dichato-1',
    name: 'Ruta Costanera Dichato → Cerro Villa Los Álamos',
    sector: 'Dichato',
    hazard: 'tsunami',
    targetSafeZoneId: 'sz-dichato-cerro',
    distanceM: 1120,
    coordinates: [
      [-36.5486, -72.9332],
      [-36.5484, -72.9278],
      [-36.5482, -72.9212],
    ],
  },
  {
    id: 'evac-coliumo-1',
    name: 'Ruta Caleta Coliumo → Mirador Coliumo',
    sector: 'Coliumo',
    hazard: 'tsunami',
    targetSafeZoneId: 'sz-coliumo-mirador',
    distanceM: 940,
    coordinates: [
      [-36.5565, -72.9575],
      [-36.5561, -72.9522],
      [-36.5558, -72.9475],
    ],
  },
  {
    id: 'evac-cocholgue-1',
    name: 'Ruta Escalas Caleta Cocholguín → Alto Cocholguín',
    sector: 'Cocholguín',
    hazard: 'dual',
    targetSafeZoneId: 'sz-cocholgue-alto',
    distanceM: 760,
    coordinates: [
      [-36.5935, -72.9768],
      [-36.5931, -72.9725],
      [-36.5928, -72.9688],
    ],
  },
  {
    id: 'evac-tome-1',
    name: 'Ruta Costanera Tomé → Cerro El Santo',
    sector: 'Tomé Centro',
    hazard: 'tsunami',
    targetSafeZoneId: 'sz-tome-el-santo',
    distanceM: 910,
    coordinates: [
      [-36.6176, -72.9578],
      [-36.6179, -72.9525],
      [-36.6182, -72.9478],
    ],
  },
];

// 6. Critical Infrastructure & Historical Reference Markers
export const CRITICAL_INFRA: CriticalInfraPoint[] = [
  {
    id: 'inf-bomberos-cuartel-general',
    type: 'bomberos',
    shortBadge: 'CG',
    name: 'Cuartel General y Comandancia · Cuerpo de Bomberos de Tomé',
    sector: 'Tomé Centro',
    address: 'Ignacio Serrano #1097, Sector Centro, Tomé',
    lat: -36.6174,
    lon: -72.9581,
    detail: 'Comandancia, Central de Alarmas y Unidad Puesto de Comando X-4 (despacho comunal 10-2 y Alarma Forestal).',
    phone: '(41) 2657198 · 132',
  },
  {
    id: 'inf-bomberos-1cia',
    type: 'bomberos',
    shortBadge: '1ª',
    name: '1ª Compañía "Bomba Tomé"',
    sector: 'Tomé Centro / El Morro',
    address: 'Calle Maipú, Sector El Morro, Tomé',
    lat: -36.61874,
    lon: -72.95884,
    detail: 'Compañía fundadora (1891). Primera respuesta de agua, incendios estructurales y apoyo interfaz urbana.',
    phone: '132',
  },
  {
    id: 'inf-bomberos-2cia',
    type: 'bomberos',
    shortBadge: '2ª',
    name: '2ª Compañía "Salvadora y Guarda de la Propiedad"',
    sector: 'Tomé Centro',
    address: 'Diego Portales #1434, Tomé',
    lat: -36.61482,
    lon: -72.95754,
    detail: 'Especialidad de escalas, salvamento, rescate vehicular y protección de edificios públicos.',
    phone: '132',
  },
  {
    id: 'inf-bomberos-4cia',
    type: 'bomberos',
    shortBadge: '4ª',
    name: '4ª Compañía "Zapadores · Bomba Bellavista"',
    sector: 'Bellavista / Sur',
    address: 'Calle Caracol #317, Bellavista, Tomé',
    lat: -36.63533,
    lon: -72.95264,
    detail: 'Zapadores y primera respuesta para Bellavista, Punta de Parra–Coroney (10-2) e interfaz sur.',
    phone: '132',
  },
  {
    id: 'inf-bomberos-5cia',
    type: 'bomberos',
    shortBadge: '5ª',
    name: '5ª Compañía "Prontitud y Lealtad" · Tomé Alto',
    sector: 'Tomé Alto',
    address: 'Calle Enrique Molina / Pob. 18 de Septiembre, Tomé Alto',
    lat: -36.60334,
    lon: -72.95988,
    detail: 'Fundada 1958. Cobertura estratégica en Tomé Alto, Frutillares, Cerro Alegre e interfaz forestal norte.',
    phone: '132',
  },
  {
    id: 'inf-bomberos-6cia',
    type: 'bomberos',
    shortBadge: '6ª',
    name: '6ª Compañía "Bomba Menque"',
    sector: 'Menque',
    address: 'Camino Público Menque, Localidad de Menque, Tomé',
    lat: -36.5103,
    lon: -72.924,
    detail: 'Fundada 1959 al alero forestal. Primera respuesta rural, incendios IUF y soporte hídrico en Menque.',
    phone: '132',
  },
  {
    id: 'inf-bomberos-7cia',
    type: 'bomberos',
    shortBadge: '7ª',
    name: '7ª Compañía de Bomberos Dichato (GERSA)',
    sector: 'Dichato',
    address: 'Víctor Jara #291, Villa Horizonte, Dichato',
    lat: -36.5513,
    lon: -72.93864,
    detail: 'Especialidad GERSA (Rescate Subacuático y borde costero). Cobertura Dichato, Pingueral y Coliumo.',
    phone: '+56 44 288 2249 · 132',
  },
  {
    id: 'inf-bomberos-8cia',
    type: 'bomberos',
    shortBadge: '8ª',
    name: '8ª Compañía "Bomba Rafael"',
    sector: 'Rafael',
    address: "Bernardo O'Higgins esq. Arturo Prat, Rafael, Tomé",
    lat: -36.62887,
    lon: -72.79455,
    detail: 'Fundada 2007 ("Presteza y Constancia"). Combate de incendios forestales y rurales en valle de Rafael.',
    phone: '132',
  },
  {
    id: 'inf-hospital-tome',
    type: 'salud',
    name: 'Hospital de Tomé (Servicio Urgencias 24h)',
    sector: 'Tomé Centro',
    lat: -36.6141,
    lon: -72.9522,
    detail: 'Urgencia hospitalaria de mediana complejidad, fuera de cota ZAIT.',
    phone: '131',
  },
  {
    id: 'inf-posta-menque',
    type: 'salud',
    name: 'Estación Médico Rural Menque',
    sector: 'Menque',
    lat: -36.5105,
    lon: -72.9238,
    detail: 'Atención primaria, control adultos mayores y punto de estabilización.',
    phone: '131',
  },
  {
    id: 'inf-carabineros-tome',
    type: 'carabineros',
    name: '1ª Comisaría Carabineros de Tomé',
    sector: 'Tomé Centro',
    lat: -36.6186,
    lon: -72.9554,
    detail: 'Control de tránsito, orden público y perímetros de evacuación.',
    phone: '133',
  },
  {
    id: 'inf-radio-menque',
    type: 'radio_vecinal',
    name: 'Repetidora Radio Vecinal VHF Menque (146.520 MHz)',
    sector: 'Menque',
    lat: -36.5119,
    lon: -72.9205,
    detail: 'Enlace autónomo solar sin depender de telefonía celular.',
  },
  {
    id: 'inf-agua-menque',
    type: 'agua_incendio',
    shortBadge: '40K',
    name: 'Piscina / Reserva Hídrica Forestal Menque Alto',
    sector: 'Menque',
    lat: -36.5142,
    lon: -72.9145,
    detail: 'Reserva 40.000 L · Acceso Carro Forestal 4x4 · Succión 100 mm y Bambi Bucket CONAF.',
  },
  {
    id: 'inf-agua-menque-apr',
    type: 'agua_incendio',
    shortBadge: '25K',
    name: 'Estanque APR Menque · Carga Camión Aljibe',
    sector: 'Menque',
    lat: -36.5112,
    lon: -72.9224,
    detail: 'Reserva 25.000 L · Acceso Aljibe Pesado pavimentado/ripio · Salida Storz 70 mm.',
  },
  {
    id: 'inf-agua-dichato-heli',
    type: 'agua_incendio',
    shortBadge: '60K',
    name: 'Piscina y Helipunto Villa Los Álamos · Dichato',
    sector: 'Dichato',
    lat: -36.5488,
    lon: -72.9195,
    detail: 'Reserva 60.000 L · Acceso Aljibe Pesado + Helipunto CONAF despejado.',
  },
  {
    id: 'inf-agua-coliumo-apr',
    type: 'agua_incendio',
    shortBadge: '18K',
    name: 'Estanque APR Mirador Coliumo',
    sector: 'Coliumo',
    lat: -36.5563,
    lon: -72.9482,
    detail: 'Reserva 18.000 L · Acceso Carro Forestal 4x4 · Boca Storz 70 mm.',
  },
  {
    id: 'inf-agua-rafael-cancha',
    type: 'agua_incendio',
    shortBadge: '80K',
    name: 'Cancha y Piscina Acumulación CONAF Rafael',
    sector: 'Rafael',
    lat: -36.6296,
    lon: -72.7935,
    detail: 'Reserva 80.000 L · Acceso Aljibe Pesado + Helipunto principal valle interior.',
  },
  {
    id: 'inf-hist-27f',
    type: 'historico',
    name: 'Hito Histórico Tsunami 27F (27 Feb 2010)',
    sector: 'Dichato',
    lat: -36.5476,
    lon: -72.9318,
    detail: 'Referencia educativa: olas de hasta 8–10 m ingresaron >1 km tierra adentro tras sismo M8.8.',
  },
  {
    id: 'inf-hist-2023',
    type: 'historico',
    name: 'Hito Histórico Incendio Forestal 2023 (Santa Ana / Rafael)',
    sector: 'Rafael',
    lat: -36.6345,
    lon: -72.8115,
    detail: 'Referencia de propagación extrema con vientos Puelche/SW > 50 km/h y HR < 20%.',
  },
];

// 7. Catastro Comunal Completo de Grifos (351 oficiales SISS/Essbio en Tomé + Red Rural APR Menque/Coliumo)
const RURAL_AND_COMPLEMENTARY_HYDRANTS: FireHydrantPoint[] = [
  // Menque (Bocas APR y puntos de carga rural)
  {
    id: 'gr-mq-01',
    code: 'GR-MQ-01',
    address: 'Camino Público Menque alt. Sede Junta de Vecinos',
    sector: 'Menque',
    lat: -36.5108,
    lon: -72.9234,
    hydrantType: 'grifo_rural_apr',
    status: 'operativo',
    flowLpm: 650,
    operator: 'APR Menque / Bomberos Tomé',
    source: 'Red APR Rural',
    note: 'Salida storz 70 mm conectada a estanque APR 25.000 L.',
  },
  {
    id: 'gr-mq-02',
    code: 'GR-MQ-02',
    address: 'Bifurcación Menque Bajo · Acceso Caleta',
    sector: 'Menque',
    lat: -36.5062,
    lon: -72.9312,
    hydrantType: 'grifo_rural_apr',
    status: 'baja_presion',
    flowLpm: 420,
    operator: 'APR Menque',
    source: 'Red APR Rural',
    note: 'Presión variable en horas punta; priorizar apoyo aljibe en IUF.',
  },
  {
    id: 'gr-mq-03',
    code: 'GR-MQ-03',
    address: 'Menque Alto · Reserva Hídrica Forestal',
    sector: 'Menque',
    lat: -36.5138,
    lon: -72.9154,
    hydrantType: 'grifo_rural_apr',
    status: 'operativo',
    flowLpm: 900,
    operator: 'CONAF / Bomberos Tomé',
    source: 'Red APR Rural',
    note: 'Boca de succión para motobomba y recarga de carros forestales.',
  },
  // Coliumo (Red local / APR peninsular)
  {
    id: 'gr-cl-01',
    code: 'GR-CL-01',
    address: 'Camino Principal Caleta Coliumo · Muelle',
    sector: 'Coliumo',
    lat: -36.5562,
    lon: -72.9562,
    hydrantType: 'grifo_rural_apr',
    status: 'operativo',
    flowLpm: 850,
    operator: 'APR / Red Coliumo',
    source: 'Red APR Rural',
  },
  {
    id: 'gr-cl-02',
    code: 'GR-CL-02',
    address: 'Sector Mirador Coliumo · Cota Alta',
    sector: 'Coliumo',
    lat: -36.5559,
    lon: -72.9486,
    hydrantType: 'grifo_rural_apr',
    status: 'baja_presion',
    flowLpm: 680,
    operator: 'APR / Red Coliumo',
    source: 'Red APR Rural',
    note: 'Cota alta peninsular; usar en conjunto con carro bomba.',
  },
  // Punta de Parra Alto (Apoyo 10-2 Coroney)
  {
    id: 'gr-pp-02',
    code: 'GR-PP-02',
    address: 'Punta de Parra Alto · Corredor Coroney',
    sector: 'Punta de Parra / Sur',
    lat: -36.6568,
    lon: -72.9668,
    hydrantType: 'grifo_rural_apr',
    status: 'operativo',
    flowLpm: 720,
    operator: 'APR / Red IUF Sur',
    source: 'Red APR Rural',
    note: 'Punto de apoyo clave para clave 10-2 Punta de Parra–Coroney.',
  },
];

const SISS_TOME_HYDRANTS = tomeSissHydrantsRaw as FireHydrantPoint[];

export const HYDRANTS: FireHydrantPoint[] = [
  ...SISS_TOME_HYDRANTS,
  ...RURAL_AND_COMPLEMENTARY_HYDRANTS,
];

// Spatial Utilities
export function haversineDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function isPointInPolygon(lat: number, lon: number, polygon: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0];
    const yi = polygon[i][1];
    const xj = polygon[j][0];
    const yj = polygon[j][1];
    const intersect = yi > lon !== yj > lon && lat < ((xj - xi) * (lon - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function evaluatePointRisk(
  lat: number,
  lon: number,
  currentFwiLevel: AlertLevel = 'amarillo',
  currentUv = 6
): RiskAssessmentResult {
  const matchedZait = ZAIT_POLYGONS.find((z) => isPointInPolygon(lat, lon, z.coordinates));
  const matchedIuf = IUF_POLYGONS.find((z) => isPointInPolygon(lat, lon, z.coordinates));

  // Nearest Safe Zone
  let nearestSafe = SAFE_ZONES[0];
  let minSafeDist = Infinity;
  for (const sz of SAFE_ZONES) {
    const d = haversineDistanceMeters(lat, lon, sz.lat, sz.lon);
    if (d < minSafeDist) {
      minSafeDist = d;
      nearestSafe = sz;
    }
  }

  // Nearest Supply Zone
  let nearestSupply = SUPPLY_ZONES[0];
  let minSupplyDist = Infinity;
  for (const sup of SUPPLY_ZONES) {
    const d = haversineDistanceMeters(lat, lon, sup.lat, sup.lon);
    if (d < minSupplyDist) {
      minSupplyDist = d;
      nearestSupply = sup;
    }
  }

  // Nearest Sector name
  let nearestSector = 'Tomé / Menque';
  let minPresetDist = Infinity;
  for (const p of SECTOR_PRESETS) {
    const d = haversineDistanceMeters(lat, lon, p.lat, p.lon);
    if (d < minPresetDist) {
      minPresetDist = d;
      nearestSector = p.name;
    }
  }

  const tsunamiExposure: AlertLevel = matchedZait ? 'rojo' : minSafeDist < 250 ? 'amarillo' : 'verde';
  const wildfireExposure: AlertLevel = matchedIuf
    ? currentFwiLevel === 'rojo'
      ? 'rojo'
      : 'naranja'
    : currentFwiLevel === 'rojo' || currentFwiLevel === 'naranja'
      ? 'amarillo'
      : 'verde';

  const seismicSoilNote = matchedZait
    ? 'Suelo sedimentario/aluvial costero (Tipo D/E NCh433): mayor amplificación de ondas sísmicas y riesgo de licuefacción.'
    : 'Suelo firme / macizo costero de Cordillera de la Costa (Tipo B/C NCh433): menor amplificación relativa; verificar anclaje de techos y estanques.';

  let uvRecommendation = 'Índice UV moderado: usar protector FPS 30+ si permanece al aire libre.';
  if (currentUv >= 11) {
    uvRecommendation = 'UV Extremo (11+): evitar exposición directa entre 11:00 y 16:00 h; sombrero ala ancha y FPS 50+.';
  } else if (currentUv >= 8) {
    uvRecommendation = 'UV Muy Alto (8–10): protección FPS 50+ obligatoria cada 2 horas y lentes filtro UV400.';
  } else if (currentUv <= 2) {
    uvRecommendation = 'UV Bajo (0–2): riesgo mínimo en horario actual.';
  }

  return {
    lat,
    lon,
    nearestSector,
    insideZait: Boolean(matchedZait),
    zaitZoneName: matchedZait ? matchedZait.name : null,
    distanceToSafeZoneM: minSafeDist,
    nearestSafeZoneName: nearestSafe.name,
    nearestSafeZoneCoords: [nearestSafe.lat, nearestSafe.lon],
    distanceToSupplyZoneM: minSupplyDist,
    nearestSupplyZoneName: nearestSupply.name,
    nearestSupplyZoneCoords: [nearestSupply.lat, nearestSupply.lon],
    insideIuf: Boolean(matchedIuf),
    iufZoneName: matchedIuf ? matchedIuf.name : null,
    wildfireExposure,
    tsunamiExposure,
    seismicSoilNote,
    uvRecommendation,
  };
}

export function findNearestHydrant(
  lat: number,
  lon: number,
  hydrants: FireHydrantPoint[] = HYDRANTS
): { hydrant: FireHydrantPoint; distanceM: number } | null {
  if (!hydrants.length) return null;
  let nearest = hydrants[0];
  let minDist = Infinity;
  for (const h of hydrants) {
    const d = haversineDistanceMeters(lat, lon, h.lat, h.lon);
    if (d < minDist) {
      minDist = d;
      nearest = h;
    }
  }
  return { hydrant: nearest, distanceM: minDist };
}

// Grilla Forestal Táctica CONAF / SCI (cuadrantes de ~2 × 2 km: A-01 a J-10)
const FOREST_GRID_NORTH = -36.485;
const FOREST_GRID_SOUTH = -36.670;
const FOREST_GRID_WEST = -72.990;
const FOREST_GRID_EAST = -72.766;
const FOREST_GRID_ROWS = 10;
const FOREST_GRID_COLS = 10;
const FOREST_GRID_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

function approximateCoastlineWestLon(lat: number): number {
  const controlPoints: Array<[number, number]> = [
    [-36.485, -72.938],
    [-36.525, -72.942],
    [-36.555, -72.968],
    [-36.595, -72.986],
    [-36.620, -72.966],
    [-36.665, -72.985],
  ];
  if (lat >= controlPoints[0][0]) return controlPoints[0][1];
  const last = controlPoints[controlPoints.length - 1];
  if (lat <= last[0]) return last[1];
  for (let i = 0; i < controlPoints.length - 1; i++) {
    const [latA, lonA] = controlPoints[i];
    const [latB, lonB] = controlPoints[i + 1];
    if (lat <= latA && lat >= latB) {
      const t = (latA - lat) / (latA - latB);
      return lonA + t * (lonB - lonA);
    }
  }
  return -72.97;
}

function polygonOverlapsBounds(
  polygon: [number, number][],
  south: number,
  west: number,
  north: number,
  east: number
): boolean {
  const latSpan = north - south;
  const lonSpan = east - west;
  const samplePoints: [number, number][] = [
    [south + latSpan * 0.5, west + lonSpan * 0.5],
    [south + latSpan * 0.2, west + lonSpan * 0.2],
    [south + latSpan * 0.2, west + lonSpan * 0.8],
    [south + latSpan * 0.8, west + lonSpan * 0.2],
    [south + latSpan * 0.8, west + lonSpan * 0.8],
  ];
  if (samplePoints.some(([plat, plon]) => isPointInPolygon(plat, plon, polygon))) {
    return true;
  }
  return polygon.some(([plat, plon]) => plat >= south && plat <= north && plon >= west && plon <= east);
}

// Conversión WGS84 -> UTM Zona 18H (Biobío / Tomé–Menque, meridiano central -75°)
function latLonToUtm18H(latDeg: number, lonDeg: number): { easting: number; northing: number; shortCode: string } {
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const e2 = 2 * f - f * f;
  const ep2 = e2 / (1 - e2);
  const k0 = 0.9996;
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const lon0 = (-75 * Math.PI) / 180;

  const N = a / Math.sqrt(1 - e2 * Math.sin(lat) * Math.sin(lat));
  const T = Math.tan(lat) * Math.tan(lat);
  const C = ep2 * Math.cos(lat) * Math.cos(lat);
  const A = Math.cos(lat) * (lon - lon0);
  const M =
    a *
    ((1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 * e2 * e2) / 256) * lat -
      ((3 * e2) / 8 + (3 * e2 * e2) / 32 + (45 * e2 * e2 * e2) / 1024) * Math.sin(2 * lat) +
      ((15 * e2 * e2) / 256 + (45 * e2 * e2 * e2) / 1024) * Math.sin(4 * lat) -
      ((35 * e2 * e2 * e2) / 3072) * Math.sin(6 * lat));

  const easting = Math.round(
    500000 +
      k0 *
        N *
        (A +
          ((1 - T + C) * Math.pow(A, 3)) / 6 +
          ((5 - 18 * T + T * T + 72 * C - 58 * ep2) * Math.pow(A, 5)) / 120)
  );
  const northingRaw =
    k0 *
    (M +
      N *
        Math.tan(lat) *
        ((A * A) / 2 +
          ((5 - T + 9 * C + 4 * C * C) * Math.pow(A, 4)) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * ep2) * Math.pow(A, 6)) / 720));
  const northing = Math.round(latDeg < 0 ? northingRaw + 10000000 : northingRaw);

  const eKm = Math.floor(easting / 1000);
  const nKm = Math.floor(northing / 1000);
  return {
    easting,
    northing,
    shortCode: `18H ${eKm}·${nKm}`,
  };
}

export function generateForestGridCells(hydrants: FireHydrantPoint[] = HYDRANTS): ForestGridCell[] {
  const latStep = (FOREST_GRID_NORTH - FOREST_GRID_SOUTH) / FOREST_GRID_ROWS;
  const lonStep = (FOREST_GRID_EAST - FOREST_GRID_WEST) / FOREST_GRID_COLS;
  const cells: ForestGridCell[] = [];

  for (let r = 0; r < FOREST_GRID_ROWS; r++) {
    const north = Number((FOREST_GRID_NORTH - r * latStep).toFixed(5));
    const south = Number((FOREST_GRID_NORTH - (r + 1) * latStep).toFixed(5));
    const centerLat = Number(((north + south) / 2).toFixed(5));
    const coastLon = approximateCoastlineWestLon(centerLat);

    for (let c = 0; c < FOREST_GRID_COLS; c++) {
      const west = Number((FOREST_GRID_WEST + c * lonStep).toFixed(5));
      const east = Number((FOREST_GRID_WEST + (c + 1) * lonStep).toFixed(5));
      const centerLon = Number(((west + east) / 2).toFixed(5));

      const hydrantCount = hydrants.filter(
        (h) => h.lat >= south && h.lat < north && h.lon >= west && h.lon < east
      ).length;
      const safeZoneCount = SAFE_ZONES.filter(
        (sz) => sz.lat >= south && sz.lat < north && sz.lon >= west && sz.lon < east
      ).length;
      const supplyZoneCount = SUPPLY_ZONES.filter(
        (sup) => sup.lat >= south && sup.lat < north && sup.lon >= west && sup.lon < east
      ).length;
      const infraCount = CRITICAL_INFRA.filter(
        (inf) => inf.lat >= south && inf.lat < north && inf.lon >= west && inf.lon < east
      ).length;

      const matchedIuf = IUF_POLYGONS.find((p) => polygonOverlapsBounds(p.coordinates, south, west, north, east));
      const matchedZait = ZAIT_POLYGONS.find((p) => polygonOverlapsBounds(p.coordinates, south, west, north, east));

      // Omitir cuadrantes puramente oceánicos al poniente de la línea de costa
      const hasLandFeature =
        hydrantCount > 0 || safeZoneCount > 0 || supplyZoneCount > 0 || infraCount > 0 || Boolean(matchedIuf || matchedZait);
      if (!hasLandFeature && east <= coastLon - 0.004) {
        continue;
      }

      let nearestSector = 'Tomé / Menque';
      let minPresetDist = Infinity;
      for (const p of SECTOR_PRESETS) {
        const d = haversineDistanceMeters(centerLat, centerLon, p.lat, p.lon);
        if (d < minPresetDist) {
          minPresetDist = d;
          nearestSector = p.name.split(' (')[0];
        }
      }

      let priority: ForestGridPriority = 'urbana_rural';
      if (matchedIuf?.level === 'naranja' || matchedIuf?.level === 'rojo') {
        priority = 'critica_iuf';
      } else if (matchedIuf) {
        priority = 'alta_iuf';
      } else if (matchedZait) {
        priority = 'costera_zait';
      } else if (centerLon >= -72.905) {
        // Patrimonio forestal CORMA e interior hacia Rafael
        priority = 'alta_iuf';
      }

      const conafPriorityCode: ForestGridCell['conafPriorityCode'] =
        priority === 'critica_iuf'
          ? 'P1'
          : priority === 'alta_iuf'
            ? 'P2'
            : priority === 'costera_zait'
              ? 'ZC'
              : 'P3';

      const fuelModel =
        priority === 'critica_iuf'
          ? 'Modelo 4/6 CONAF · Pino Radiata / Eucalipto en IUF'
          : priority === 'alta_iuf'
            ? 'Modelo 5/9 CORMA · Plantación Forestal y Matorral'
            : priority === 'costera_zait'
              ? 'Zona Costera / Urbano Borde Mar (combustible disperso)'
              : 'Modelo 1/2 · Pastizal, Agrícola y Periurbano';

      const colLetter = FOREST_GRID_LETTERS[c];
      const rowNumber = r + 1;
      const code = `${colLetter}-${String(rowNumber).padStart(2, '0')}`;
      const utm = latLonToUtm18H(centerLat, centerLon);

      let dispatchProtocol = 'Despacho Urbano/Rural · Verificación grifos y enlace 132';
      if (priority === 'critica_iuf' || priority === 'alta_iuf') {
        if (centerLat < -36.645) {
          dispatchProtocol =
            'KIT CONAF/CORMA P1 · Clave 10-2 Punta de Parra–Coroney (2 Forestales + Brigada Helitransportada + X-4)';
        } else if (nearestSector.includes('Rafael') || centerLon >= -72.83) {
          dispatchProtocol =
            'KIT CONAF/CORMA P2 · Valle Rafael (2 Forestales + 1 Aljibe + Avión AT / Helipunto Rafael)';
        } else {
          dispatchProtocol =
            'KIT CONAF/CORMA P1 · Interfaz IUF (2 Brigadas + 2 Forestales + Apoyo Aéreo + Puesto X-4)';
        }
      } else if (priority === 'costera_zait') {
        dispatchProtocol = 'Borde Costero ZAIT · Coordinación SHOA/Armada y soporte hídrico urbano';
      }

      cells.push({
        id: `grid-${code.toLowerCase()}`,
        code,
        utmCode: utm.shortCode,
        conafPriorityCode,
        fuelModel,
        colLetter,
        rowNumber,
        bounds: [
          [south, west],
          [north, east],
        ],
        center: [centerLat, centerLon],
        sector: nearestSector,
        iufZoneName: matchedIuf ? matchedIuf.name : null,
        zaitZoneName: matchedZait ? matchedZait.name : null,
        priority,
        hydrantCount,
        safeZoneCount,
        supplyZoneCount,
        dispatchProtocol,
      });
    }
  }

  return cells;
}

export function findForestGridCell(lat: number, lon: number, cells: ForestGridCell[]): ForestGridCell | null {
  return (
    cells.find((cell) => {
      const [[south, west], [north, east]] = cell.bounds;
      return lat >= south && lat <= north && lon >= west && lon <= east;
    }) || null
  );
}

export interface HazardAvoidanceResult {
  primarySafeZone: SafeZonePoint;
  primaryDistanceM: number;
  alternativeSafeZone: SafeZonePoint | null;
  alternativeDistanceM: number | null;
  isPrimaryCompromised: boolean;
  compromiseReasons: string[];
}

function pointToSegmentDistanceMeters(
  pLat: number,
  pLon: number,
  aLat: number,
  aLon: number,
  bLat: number,
  bLon: number
): number {
  const cosLat = Math.cos(((aLat + bLat) * 0.5 * Math.PI) / 180);
  const ax = aLon * cosLat;
  const ay = aLat;
  const bx = bLon * cosLat;
  const by = bLat;
  const px = pLon * cosLat;
  const py = pLat;
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return haversineDistanceMeters(pLat, pLon, aLat, aLon);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projLat = aLat + t * (bLat - aLat);
  const projLon = aLon + t * (bLon - aLon);
  return haversineDistanceMeters(pLat, pLon, projLat, projLon);
}

export function evaluateHazardAvoidingRoute(
  originLat: number,
  originLon: number,
  candidates: SafeZonePoint[],
  firePolygons: [number, number][][],
  blockedPoints: Array<{ lat: number; lon: number; label: string }>
): HazardAvoidanceResult | null {
  if (!candidates.length) return null;

  const sorted = candidates
    .map((sz) => ({
      sz,
      distM: haversineDistanceMeters(originLat, originLon, sz.lat, sz.lon),
    }))
    .sort((a, b) => a.distM - b.distM);

  const inspectCandidate = (sz: SafeZonePoint) => {
    const reasons: string[] = [];
    // Check sample points along route against active fire cones
    let hitsFire = false;
    for (let s = 0.15; s <= 1.0; s += 0.17) {
      const sLat = originLat + (sz.lat - originLat) * s;
      const sLon = originLon + (sz.lon - originLon) * s;
      if (firePolygons.some((poly) => poly.length >= 3 && isPointInPolygon(sLat, sLon, poly))) {
        hitsFire = true;
        break;
      }
    }
    if (hitsFire) {
      reasons.push('Intercepta cono activo o proyectado de incendio');
    }

    const nearBlock = blockedPoints.find(
      (bp) => pointToSegmentDistanceMeters(bp.lat, bp.lon, originLat, originLon, sz.lat, sz.lon) <= 180
    );
    if (nearBlock) {
      reasons.push(`Vía obstruida reportada: ${nearBlock.label}`);
    }

    return { compromised: reasons.length > 0, reasons };
  };

  const primary = sorted[0];
  const primaryCheck = inspectCandidate(primary.sz);

  if (!primaryCheck.compromised) {
    return {
      primarySafeZone: primary.sz,
      primaryDistanceM: primary.distM,
      alternativeSafeZone: null,
      alternativeDistanceM: null,
      isPrimaryCompromised: false,
      compromiseReasons: [],
    };
  }

  let alternative: { sz: SafeZonePoint; distM: number } | null = null;
  for (let i = 1; i < sorted.length; i++) {
    const chk = inspectCandidate(sorted[i].sz);
    if (!chk.compromised) {
      alternative = sorted[i];
      break;
    }
  }
  if (!alternative && sorted.length > 1) {
    alternative = sorted[1];
  }

  return {
    primarySafeZone: primary.sz,
    primaryDistanceM: primary.distM,
    alternativeSafeZone: alternative ? alternative.sz : null,
    alternativeDistanceM: alternative ? alternative.distM : null,
    isPrimaryCompromised: true,
    compromiseReasons: primaryCheck.reasons,
  };
}

// 8. Catastro Hídrico Rural, Helipuntos y Acceso Carros Bomba (Menque y Tomé)
export const RURAL_WATER_POINTS: RuralWaterPoint[] = [
  {
    id: 'rw-menque-piscina',
    code: 'PH-MQ-01',
    name: 'Piscina Acumulación Forestal Menque Alto',
    sector: 'Menque',
    waterKind: 'piscina_forestal',
    capacityLiters: 40000,
    truckAccess: 'carro_forestal_4x4',
    couplingSpec: 'Succión 100 mm + Bambi Bucket CONAF',
    operationalStatus: 'operativo',
    lat: -36.5142,
    lon: -72.9145,
    accessNote: 'Huella forestal afirmada apta para carros 4x4 y motobombas; área despejada para carga aérea.',
  },
  {
    id: 'rw-menque-apr',
    code: 'APR-MQ-02',
    name: 'Estanque Elevado APR Menque (Sede Vecinal)',
    sector: 'Menque',
    waterKind: 'estanque_apr',
    capacityLiters: 25000,
    truckAccess: 'aljibe_pesado',
    couplingSpec: 'Salida Storz 70 mm + Hidrante rural',
    operationalStatus: 'operativo',
    lat: -36.5112,
    lon: -72.9224,
    accessNote: 'Acceso directo desde Camino Público Menque con espacio de giro para camión aljibe 10.000 L.',
  },
  {
    id: 'rw-menque-estero',
    code: 'VE-MQ-03',
    name: 'Poza Estero Menque Bajo · Puente Acceso',
    sector: 'Menque',
    waterKind: 'vertiente_estero',
    capacityLiters: 18000,
    truckAccess: 'solo_motobomba_aereo',
    couplingSpec: 'Chupador motobomba portátil (desnivel 4 m)',
    operationalStatus: 'baja_reserva',
    lat: -36.5068,
    lon: -72.9296,
    accessNote: 'Caudal variable en febrero–marzo; útil con motobomba de succión rápida y línea de 50 mm.',
  },
  {
    id: 'rw-dichato-alamos',
    code: 'HL-DC-01',
    name: 'Helipunto y Piscina Villa Los Álamos · Dichato',
    sector: 'Dichato',
    waterKind: 'helipunto',
    capacityLiters: 60000,
    truckAccess: 'aljibe_pesado',
    couplingSpec: 'Succión doble 100 mm + Plataforma Bambi Bucket',
    operationalStatus: 'operativo',
    lat: -36.5488,
    lon: -72.9195,
    accessNote: 'Cancha despejada libre de tendido eléctrico; ingreso pavimentado para carros pesados.',
  },
  {
    id: 'rw-coliumo-mirador',
    code: 'APR-CL-01',
    name: 'Estanque APR Mirador Coliumo',
    sector: 'Coliumo',
    waterKind: 'estanque_apr',
    capacityLiters: 18000,
    truckAccess: 'carro_forestal_4x4',
    couplingSpec: 'Storz 70 mm + Llave de paso municipal',
    operationalStatus: 'operativo',
    lat: -36.5563,
    lon: -72.9482,
    accessNote: 'Pendiente media en acceso final; prioridad para brigadas forestales y 7ª Cía.',
  },
  {
    id: 'rw-cocholgue-estanque',
    code: 'APR-CH-01',
    name: 'Reservorio Alto Cocholguín · Camino Viejo',
    sector: 'Cocholguín',
    waterKind: 'estanque_apr',
    capacityLiters: 20000,
    truckAccess: 'carro_forestal_4x4',
    couplingSpec: 'Storz 70 mm / 50 mm',
    operationalStatus: 'baja_reserva',
    lat: -36.5931,
    lon: -72.9692,
    accessNote: 'Calzada angosta; se recomienda camión forestal liviano o apoyo desde Tomé Alto.',
  },
  {
    id: 'rw-tome-estadio',
    code: 'HL-TM-01',
    name: 'Cisterna Central y Helipuerto Estadio Municipal Tomé',
    sector: 'Tomé Centro',
    waterKind: 'helipunto',
    capacityLiters: 120000,
    truckAccess: 'aljibe_pesado',
    couplingSpec: 'Múltiple Storz 70/100 mm + Zona H145/Bell',
    operationalStatus: 'operativo',
    lat: -36.6152,
    lon: -72.9504,
    accessNote: 'Hub comunal de recarga continua con acceso libre para aljibes de 20.000–30.000 L.',
  },
  {
    id: 'rw-rafael-conaf',
    code: 'PH-RF-01',
    name: 'Piscina Forestal y Helipunto Rafael (Cancha)',
    sector: 'Rafael',
    waterKind: 'piscina_forestal',
    capacityLiters: 80000,
    truckAccess: 'aljibe_pesado',
    couplingSpec: 'Succión 100 mm + Piscina portátil 80 m³',
    operationalStatus: 'operativo',
    lat: -36.6296,
    lon: -72.7935,
    accessNote: 'Base hídrica clave para 8ª Cía. Bomba Rafael y operaciones aéreas en valle interior.',
  },
];

// 9. Rutas Cuello de Botella (Monitoreo de obstrucción en vivo)
export const BOTTLENECK_CORRIDORS: BottleneckCorridor[] = [
  {
    id: 'bn-menque-o14',
    name: 'Menque · Camino Público O-14 (Cuesta Forestal)',
    sector: 'Menque',
    hazard: 'incendio',
    roadType: 'Camino rural bidireccional angosto bajo dosel de pino',
    lat: -36.5094,
    lon: -72.9268,
    alternateNote: 'Si hay fuego o árbol en cuesta, replegar a pie hacia explanada Sede JJVV Menque o borde costero despejado según viento.',
  },
  {
    id: 'bn-dichato-costanera',
    name: 'Dichato · Salida Costanera hacia Villa Los Álamos',
    sector: 'Dichato',
    hazard: 'tsunami',
    roadType: 'Eje vehicular crítico en saturación de verano',
    lat: -36.5485,
    lon: -72.9284,
    alternateNote: 'Abandonar vehículos y usar pasajes peatonales directos hacia ladera Cerro Villa Los Álamos (+46 m).',
  },
  {
    id: 'bn-coliumo-peninsula',
    name: 'Coliumo · Puente y Acceso Caleta / Vegas',
    sector: 'Coliumo',
    hazard: 'dual',
    roadType: 'Istmo bajo expuesto a marejada y congestión única de salida',
    lat: -36.5564,
    lon: -72.9542,
    alternateNote: 'Evacuar a pie de inmediato hacia meseta Mirador Coliumo (+52 m); no intentar cruzar puente en auto en alerta roja.',
  },
  {
    id: 'bn-cocholgue-escalas',
    name: 'Cocholguín · Escalas Peatonales y Camino Viejo',
    sector: 'Cocholguín',
    hazard: 'dual',
    roadType: 'Pendiente pronunciada con escalas estrechas e interfaz arbórea',
    lat: -36.5933,
    lon: -72.9735,
    alternateNote: 'Mantener escalas iluminadas y despejadas de escombros; ruta alternativa por borde sur hacia Tomé Alto.',
  },
  {
    id: 'bn-tome-bellavista',
    name: 'Tomé Centro / Bellavista · Cruce Costanera – El Morro',
    sector: 'Tomé Centro',
    hazard: 'tsunami',
    roadType: 'Nudo vial urbano costero con semáforos vulnerables a corte eléctrico',
    lat: -36.6178,
    lon: -72.9558,
    alternateNote: 'Subir a pie por calles transversales hacia Hospital de Tomé y Cerro El Santo (+42 m).',
  },
  {
    id: 'bn-punta-parra',
    name: 'Punta de Parra · Acceso Ruta 150 y Quebrada Sur',
    sector: 'Punta de Parra',
    hazard: 'incendio',
    roadType: 'Único acceso vehicular bajo ladera forestal (clave 10-2 Coroney)',
    lat: -36.6574,
    lon: -72.9722,
    alternateNote: 'Ante cierre de Ruta 150 por humo, concentrar evacuación en Zona Segura Alto Punta de Parra.',
  },
];

// 10. Puntos de Acceso Rápido Veraneante / Códigos QR en Caletas y Playas
export const TOURIST_BEACH_SPOTS: TouristBeachSpot[] = [
  {
    id: 'dichato',
    name: 'Playa Grande de Dichato',
    sector: 'Dichato',
    subtitleEn: 'Tsunami Evacuation Point · Walk uphill above 30m',
    lat: -36.5484,
    lon: -72.9334,
    nearestSafeZoneId: 'sz-dichato-cerro',
    walkingMinutes: 12,
    hazardNote: 'Zona inundable ZAIT (histórico 27F). Ante sismo fuerte o alarma SAE, sube a pie por Av. Daniel Vera hacia Villa Los Álamos.',
  },
  {
    id: 'coliumo',
    name: 'Caleta y Playa de Coliumo',
    sector: 'Coliumo',
    subtitleEn: 'Coliumo Cove · Immediate uphill evacuation to Mirador',
    lat: -36.5565,
    lon: -72.9572,
    nearestSafeZoneId: 'sz-coliumo-mirador',
    walkingMinutes: 10,
    hazardNote: 'Borde costero bajo. Sube inmediatamente hacia el Mirador Coliumo (+52 msnm) sin esperar confirmación oficial si no puedes mantenerte en pie.',
  },
  {
    id: 'menque',
    name: 'Caleta y Playa Menque Bajo',
    sector: 'Menque',
    subtitleEn: 'Menque Cove · Rural Tsunami & Wildfire Safe Route',
    lat: -36.5056,
    lon: -72.9346,
    nearestSafeZoneId: 'sz-menque-sede',
    walkingMinutes: 14,
    hazardNote: 'Caleta aislada con doble amenaza (tsunami e interfaz bosque). Evacúa subiendo por Camino Público hacia Sede JJVV Menque (+54 m).',
  },
  {
    id: 'cocholgue',
    name: 'Caleta Cocholguín (Cocholgüe)',
    sector: 'Cocholguín',
    subtitleEn: 'Cocholgüe Cove · Use pedestrian stairs uphill',
    lat: -36.5936,
    lon: -72.9772,
    nearestSafeZoneId: 'sz-cocholgue-alto',
    walkingMinutes: 9,
    hazardNote: 'Sube de inmediato por las escalas peatonales señalizadas hacia Alto Cocholguín (+49 msnm).',
  },
  {
    id: 'bellavista',
    name: 'Playa Bellavista / El Morro (Tomé)',
    sector: 'Tomé Centro',
    subtitleEn: 'Bellavista Beach · Walk east uphill to Cerro El Santo',
    lat: -36.6184,
    lon: -72.9585,
    nearestSafeZoneId: 'sz-tome-el-santo',
    walkingMinutes: 11,
    hazardNote: 'Cruza la costanera y avanza hacia el oriente por calles perpendiculares en dirección a Cerro El Santo / Hospital de Tomé.',
  },
  {
    id: 'punta_parra',
    name: 'Balneario Punta de Parra',
    sector: 'Punta de Parra',
    subtitleEn: 'Punta de Parra · Walk uphill past Ruta 150',
    lat: -36.6578,
    lon: -72.9762,
    nearestSafeZoneId: 'sz-punta-parra-alto',
    walkingMinutes: 10,
    hazardNote: 'Balneario rodeado de quebradas forestales y zona costera baja. Sube a pie hacia Sector Alto junto a Ruta 150.',
  },
];

// 11. Instalaciones SCI Pre-mapeadas (Puesto de Comando PC, Área de Espera ACV, Helibase y Divisiones)
export const SCI_FACILITIES: SciFacility[] = [
  {
    id: 'sci-pc-menque',
    code: 'PC-01',
    kind: 'pc',
    name: 'Puesto de Comando Menque Alto (Sede JJ.VV.)',
    sector: 'Menque',
    elevationM: 54,
    lat: -36.5085,
    lon: -72.9275,
    capacityNote: 'Tablero táctico, respaldo fotovoltaico y vista directa al cordón Menque.',
    vhfChannel: '146.520 / 154.350 MHz',
    safetyNote: 'Sobre cota ZAIT (54 m), despejado de pinocha (cortafuego 25 m).',
  },
  {
    id: 'sci-pc-dichato',
    code: 'PC-02',
    kind: 'pc',
    name: 'Puesto de Comando Unificado Dichato Alto',
    sector: 'Dichato',
    elevationM: 42,
    lat: -36.5446,
    lon: -72.9255,
    capacityNote: 'Apto para unidad X-4, CONAF, Armada y COGRID comunal.',
    vhfChannel: '154.350 / 156.800 MHz',
    safetyNote: 'Fuera de área inundable 27F; acceso expedito desde Ruta 150.',
  },
  {
    id: 'sci-pc-tome',
    code: 'PC-03',
    kind: 'pc',
    name: 'Puesto de Comando Central / Tomé Alto',
    sector: 'Tomé Centro',
    elevationM: 78,
    lat: -36.6158,
    lon: -72.9482,
    capacityNote: 'Coordinación urbana central, enlaces SAMU, Carabineros y 1ª–8ª Cías.',
    vhfChannel: '154.350 MHz',
    safetyNote: 'Cota segura 78 m con acceso doble hacia Ruta O-14 y Ruta 150.',
  },
  {
    id: 'sci-acv-menque',
    code: 'ACV-01',
    kind: 'acv',
    name: 'Área de Espera (ACV) Cruce Ensanche Menque',
    sector: 'Menque',
    elevationM: 72,
    lat: -36.5162,
    lon: -72.9135,
    capacityNote: 'Capacidad 8 carros/aljibes sin bloquear camino angosto de Menque.',
    vhfChannel: '151.625 MHz',
    safetyNote: 'Punto obligatorio de check-in SCI-211 antes de ingresar a quebradas.',
  },
  {
    id: 'sci-acv-dichato',
    code: 'ACV-02',
    kind: 'acv',
    name: 'Área de Espera (ACV) Explanada Acceso Dichato',
    sector: 'Dichato',
    elevationM: 36,
    lat: -36.5418,
    lon: -72.9205,
    capacityNote: 'Estacionamiento táctico para camiones aljibe, ambulancias y relevos.',
    vhfChannel: '151.625 / 154.350 MHz',
    safetyNote: 'Conexión rápida hacia Menque, Pingueral y Coliumo.',
  },
  {
    id: 'sci-acv-punta-parra',
    code: 'ACV-03',
    kind: 'acv',
    name: 'Área de Espera (ACV) Bypass Punta de Parra',
    sector: 'Punta de Parra',
    elevationM: 65,
    lat: -36.6542,
    lon: -72.9675,
    capacityNote: 'Concentración de refuerzos procedentes desde Concepción / Penco.',
    vhfChannel: '154.350 MHz',
    safetyNote: 'Evita colapsar entrada sur por Ruta 150.',
  },
  {
    id: 'sci-heli-menque',
    code: 'H-01',
    kind: 'helibase',
    name: 'Helipunto / Helibase Táctica Menque–Dichato',
    sector: 'Menque',
    elevationM: 118,
    lat: -36.5238,
    lon: -72.9112,
    capacityNote: 'Explanada libre de tendido eléctrico para Bambi Bucket y evacuación aérea.',
    vhfChannel: '151.625 MHz · Aire-Tierra',
    safetyNote: 'Mantener perímetro despejado a 60 m en aproximación.',
  },
  {
    id: 'sci-div-alfa',
    code: 'DIV-A',
    kind: 'division',
    name: 'División Alfa · Cordón Forestal Menque Norte',
    sector: 'Menque',
    elevationM: 145,
    lat: -36.5045,
    lon: -72.9155,
    capacityNote: 'Sectorización táctica frente norte / interfaz pino radiata.',
    vhfChannel: '151.625 MHz (Táctico 1)',
    safetyNote: 'Ruta de escape hacia Sede JJ.VV. Menque o Ruta O-14.',
  },
  {
    id: 'sci-div-bravo',
    code: 'DIV-B',
    kind: 'division',
    name: 'División Bravo · Quebrada Dichato / Camino Público',
    sector: 'Dichato',
    elevationM: 88,
    lat: -36.5355,
    lon: -72.9188,
    capacityNote: 'Protección de viviendas interfaz y corredor hídrico estero.',
    vhfChannel: '146.520 MHz (Táctico 2)',
    safetyNote: 'Ruta de escape hacia Explanada ACV-02 / Dichato Alto.',
  },
];




