import type { HazardType } from '../types/gird';

export interface EmergencyGuide {
  id: HazardType;
  title: string;
  agency: string;
  criticalRule: string;
  before: string[];
  during: string[];
  after: string[];
}

export const EMERGENCY_GUIDES: EmergencyGuide[] = [
  {
    id: 'sismo',
    title: 'Sismo de Mayor Intensidad',
    agency: 'SENAPRED · CSN · NCh433',
    criticalRule:
      'Si el sismo impide mantenerse en pie o dura más de 40 segundos en la costa de Menque, Dichato o Tomé: autoevacúe de inmediato hacia cota sobre 30 m sin esperar sirena.',
    before: [
      'Identifique las zonas seguras estructurales de su vivienda y corte general de gas licuado, electricidad y agua.',
      'Mantenga despejados pasillos y puertas; fije estanques de agua APR, cilindros de gas y muebles altos.',
      'Tenga siempre lista la mochila de emergencia de 72 horas junto a la salida principal.',
    ],
    during: [
      'Mantenga la calma y aplique: Agacharse, Cubrirse y Afirmarse bajo una mesa firme o junto a muro estructural.',
      'Aléjese de ventanas, espejos, postes eléctricos y laderas inestables o taludes.',
      'En zonas rurales como Menque, no corra hacia cables caídos ni cruce puentes durante la sacudida.',
    ],
    after: [
      'Si se encuentra bajo la cota ZAIT (Menque Bajo, Dichato, Coliumo, Cocholguín, borde costero Tomé), evacúe a pie inmediatamente a Zona Segura (> 30 m).',
      'No encienda fósforos ni velas ante eventual fuga de gas; use linterna LED.',
      'Use mensajes de texto o radio vecinal VHF 146.520 MHz en vez de llamadas de voz para no saturar antenas.',
    ],
  },
  {
    id: 'tsunami',
    title: 'Tsunami / Maremoto (SNAM)',
    agency: 'SHOA · SENAPRED',
    criticalRule:
      'AUTOEVACUACIÓN INMEDIATA ante sismo que impida mantenerse en pie, recogimiento inusual del mar o ruido subterráneo/marino intenso. Un tsunami llega en múltiples trenes de olas.',
    before: [
      'Memorize la ruta peatonal más rápida desde su domicilio o caleta hacia la Zona Segura sobre 30 msnm.',
      'Identifique la Zona de Abastecimiento más cercana (ej. ZA-01 Menque Alto o ZA-02 Dichato) para pernoctar si las vías quedan cortadas.',
      'Realice simulacros familiares al menos dos veces al año en horario diurno y nocturno.',
    ],
    during: [
      'Evacúe a pie por rutas señalizadas hacia cerros o zonas seguras; no utilice automóvil (los atochamientos bloquean ambulancias y bomberos).',
      'Si no logra llegar a la cota 30 m en terreno plano, busque evacuación vertical en estructura de hormigón armado sobre 4° piso.',
      'Ayude a adultos mayores y personas con movilidad reducida registrados en el padrón vecinal.',
    ],
    after: [
      'Permanezca en la Zona Segura hasta que SHOA y SENAPRED cancelen oficialmente la Alarma o Alerta de Tsunami (pueden pasar muchas horas).',
      'La primera ola rara vez es la más grande; el intervalo entre olas varía de 15 a 60 minutos.',
      'No ingrese a viviendas dañadas ni consuma agua no hervida o estancada.',
    ],
  },
  {
    id: 'incendio',
    title: 'Incendio Forestal en Interfaz (IUF)',
    agency: 'CONAF · Bomberos · SENAPRED',
    criticalRule:
      'En Menque, Cocholguín, Dichato y Rafael (rodeados de pino radiata y eucalipto), si hay viento SW > 35 km/h y humedad < 30%, evacúe preventivamente apenas reciba Alerta SAE o vea humo denso.',
    before: [
      'Construya y limpie un cortafuego perimetral de al menos 10 a 20 metros libre de pinocha, matorral y pasto seco alrededor de su casa.',
      'Pode ramas bajo 2 metros y limpie canaletas de hojas secas de pino y eucalipto.',
      'Coordine reservas de agua comunitarias y mantenga despejado el camino público para carros bomba.',
    ],
    during: [
      'Si se ordena evacuación (Alerta Roja / SAE), salga de inmediato en dirección contraria al viento y al avance del frente de llama.',
      'Cúbrase nariz y boca con mascarilla N95/P100 o paño húmedo; use ropa de algodón o lana (evite fibras sintéticas que se derriten).',
      'Si queda rodeado en vehículo, cierre ventanas y ventilación, encienda luces de emergencia y deténgase en explanada sin vegetación.',
    ],
    after: [
      'No regrese a su vivienda hasta que CONAF o Bomberos declaren área fría sin riesgo de pavesas o caída de árboles quemados.',
      'Revise entretechos y aleros por brasas latentes durante las siguientes 24 horas.',
      'Reporte focos secundarios o postes quemados mediante el módulo comunitario o al 130 CONAF.',
    ],
  },
  {
    id: 'tornado',
    title: 'Tornado / Tromba Marina',
    agency: 'DMC · SENAPRED',
    criticalRule:
      'En primavera-verano la costa del Biobío puede registrar trombas marinas que ingresan a tierra y tornados locales. Al ver nube embudo o caída brusca de presión, busque refugio interior inmediato.',
    before: [
      'Asegure techumbres de zinc, letreros, depósitos y planchas sueltas antes de frentes de inestabilidad convectiva.',
      'Identifique el espacio interior más protegido de su casa: baño, pasillo central o bajo escalera sin ventanas.',
    ],
    during: [
      'Aléjese de ventanas, puertas de vidrio y techos livianos; proteja cabeza y cuello con brazos o cojines.',
      'Si está en la costa de Menque o Dichato frente a una tromba marina, aléjese perpendicularmente de la trayectoria.',
      'Desconecte suministro eléctrico si hay riesgo de voladura de techos o inundación simultánea.',
    ],
    after: [
      'Aléjese de cables energizados cortados en la vía pública y reporte postes dañados.',
      'Verifique fugas de gas y estado estructural antes de reingresar.',
    ],
  },
  {
    id: 'volcan',
    title: 'Actividad Volcánica y Caída de Ceniza',
    agency: 'SERNAGEOMIN · DMC',
    criticalRule:
      'Aunque los volcanes activos (Nevados de Chillán, Llaima, Villarrica, Calbuco) están fuera de la comuna, vientos cordilleranos del Este (Puelche) pueden transportar ceniza fina hacia el Biobío.',
    before: [
      'Mantenga mascarillas N95, antiparras selladas y bidones de agua tapados para proteger consumo familiar y animal.',
      'Cubra filtros de vehículos, generadores APR y entradas de aire si SERNAGEOMIN eleva alerta a Naranja/Roja con viento al Oeste.',
    ],
    during: [
      'Permanezca bajo techo y selle rendijas de puertas y ventanas con paños húmedos.',
      'No utilice limpiaparabrisas en seco sobre ceniza (raya el vidrio e impide visión); use agua abundante.',
      'Cubra fuentes de agua rurales y proteja forraje de animales.',
    ],
    after: [
      'Humedece ligeramente la ceniza antes de barrer techos y patios (nunca la arroje al alcantarillado o fosas).',
      'Use protección respiratoria y ocular durante toda la limpieza.',
    ],
  },
  {
    id: 'marejada',
    title: 'Marejadas, Lluvias e Inundación',
    agency: 'SHOA (Meteorología Armada) · DMC',
    criticalRule:
      'Durante avisos de Marejadas Anormales en bahía de Concepción y Menque Bajo, prohíba el acercamiento a roqueríos, caletas y rompeolas.',
    before: [
      'Limpie acequias, alcantarillas rurales y bajadas de agua lluvia antes de abril.',
      'Revise estabilidad de taludes tras incendios forestales previos (alto riesgo de remoción en masa y aluvión local).',
    ],
    during: [
      'No cruce esteros crecidos (estero Bellavista, Dichato, Menque) a pie ni en vehículo.',
      'Retire embarcaciones artesanales a zona alta fuera de rompiente.',
    ],
    after: [
      'Verifique potabilidad del agua rural (APR) ante posible turbiedad por arrastre de sedimentos.',
      'Reporte caminos rurales cortados o socavones al 1451 Vialidad / Emergencias Tomé.',
    ],
  },
];

export interface EmergencyContact {
  code: string;
  name: string;
  scope: string;
  tel: string;
  priority: boolean;
}

export const EMERGENCY_DIRECTORY: EmergencyContact[] = [
  { code: '131', name: 'SAMU (Ambulancia)', scope: 'Urgencias médicas vitales', tel: '131', priority: true },
  { code: '132', name: 'Bomberos de Chile', scope: 'Incendios, rescates, fugas de gas', tel: '132', priority: true },
  { code: '133', name: 'Carabineros de Chile', scope: 'Seguridad, tránsito y evacuación', tel: '133', priority: true },
  { code: '130', name: 'CONAF', scope: 'Denuncia de incendios forestales', tel: '130', priority: true },
  { code: '137', name: 'Armada (Búsqueda Marítima)', scope: 'Emergencias costeras y caletas', tel: '137', priority: false },
  { code: '134', name: 'PDI', scope: 'Policía de Investigaciones', tel: '134', priority: false },
  { code: '1451', name: 'Emergencias / Vialidad', scope: 'Cortes de ruta y apoyo municipal', tel: '1451', priority: false },
];

export const LOCAL_RADIO_CHANNELS = [
  { band: 'VHF Comunitario Menque', freq: '146.520 MHz', note: 'Canal directo Junta de Vecinos y Brigada Rural (autónomo solar)' },
  { band: 'Brigadas Rurales / IUF', freq: '151.625 MHz', note: 'Coordinación enlaces cortafuegos, aljibes y cuadrantes forestales' },
  { band: 'Central Bomberos Tomé', freq: '154.350 MHz', note: 'Frecuencia escucha despacho Comandancia Tomé y Cías. 1ª–8ª' },
  { band: 'Banda Marina Canal 16', freq: '156.800 MHz', note: 'Capitanía de Puerto / Armada para caletas Menque, Coliumo y Dichato' },
  { band: 'UHF Red APR Menque', freq: '462.5625 MHz (Ch 1)', note: 'Enlace local comité de Agua Potable Rural sin telefonía móvil' },
  { band: 'Radio Aguamarina / Tomé FM', freq: '100.5 FM', note: 'Difusión comunal de boletines SENAPRED y cortes de ruta' },
  { band: 'Radio Bío-Bío Concepción', freq: '98.1 FM', note: 'Cobertura regional VIII Región ante caída de telefonía' },
  { band: 'Radio Cooperativa Biobío', freq: '680 AM / 106.1 FM', note: 'Red nacional de emergencia y avisos SHOA/SNAM' },
];

export interface KitChecklistItem {
  id: string;
  label: string;
  category: 'Agua y Alimento' | 'Salud y Seguridad' | 'Comunicación y Documentos';
}

export const KIT_72H_ITEMS: KitChecklistItem[] = [
  { id: 'agua', label: 'Agua potable embotellada (2 litros por persona al día x 3 días)', category: 'Agua y Alimento' },
  { id: 'alimentos', label: 'Alimentos no perecibles, abrelatas manual y barras energéticas', category: 'Agua y Alimento' },
  { id: 'botiquin', label: 'Botiquín de primeros auxilios, gasas, suero y medicamentos crónicos (7 días)', category: 'Salud y Seguridad' },
  { id: 'mascarillas', label: 'Mascarillas N95/P100 (humo forestal y ceniza) y antiparras', category: 'Salud y Seguridad' },
  { id: 'linterna', label: 'Linterna LED con pilas de repuesto y silbato de emergencia', category: 'Salud y Seguridad' },
  { id: 'abrigo', label: 'Ropa de algodón/abrigo, manta térmica y calzado firme para caminar por escombros', category: 'Salud y Seguridad' },
  { id: 'radio', label: 'Radio portátil AM/FM a pilas o dínamo + cargador solar / powerbank', category: 'Comunicación y Documentos' },
  { id: 'docs', label: 'Copia cédulas de identidad, recetas médicas y efectivo en bolsa hermética', category: 'Comunicación y Documentos' },
  { id: 'llaves', label: 'Duplicado de llaves de vivienda, portón rural y vehículo', category: 'Comunicación y Documentos' },
];

export interface SeasonProfile {
  id: 'verano' | 'otono' | 'invierno' | 'primavera';
  name: string;
  months: string;
  prioritizedHazards: string[];
  permanentHazards: string[];
  menqueFocus: string;
}

export const SEASON_PROFILES: SeasonProfile[] = [
  {
    id: 'primavera',
    name: 'Primavera (Transición Estival)',
    months: 'Septiembre – Diciembre',
    prioritizedHazards: ['Tormentas eléctricas y tornados locales', 'Primeros focos de incendio IUF', 'Índice UV creciente (8–11)', 'Vientos SW vespertinos'],
    permanentHazards: ['Sismos (Subducción Nazca–Sudamericana)', 'Tsunami (ZAIT SHOA)'],
    menqueFocus: 'Ventana crítica de limpieza de cortafuegos en Menque, Cocholguín y Rafael antes del alza térmica de diciembre.',
  },
  {
    id: 'verano',
    name: 'Verano (Alerta Forestal Máxima)',
    months: 'Diciembre – Marzo',
    prioritizedHazards: ['Incendios forestales extremos (pino/eucalipto)', 'Índice UV Extremo (11+)', 'Olas de calor > 30°C', 'Tornados/trombas y marejadas de verano'],
    permanentHazards: ['Sismos', 'Tsunami'],
    menqueFocus: 'Monitoreo continuo de regla crítica (Viento > 40 km/h + HR < 30% + T° > 30°C) y disponibilidad de estanques APR/piscinas CONAF.',
  },
  {
    id: 'otono',
    name: 'Otoño',
    months: 'Marzo – Junio',
    prioritizedHazards: ['Lluvias intensas y anegamientos', 'Vientos del Norte/Sur', 'Primeros frentes fríos', 'Remoción en masa en laderas quemadas'],
    permanentHazards: ['Sismos', 'Tsunami'],
    menqueFocus: 'Despeje de alcantarillas en camino público Menque–Dichato y evaluación de quebradas post-incendios.',
  },
  {
    id: 'invierno',
    name: 'Invierno',
    months: 'Junio – Septiembre',
    prioritizedHazards: ['Marejadas anormales en caletas', 'Inundaciones urbanas y rurales', 'Frío extremo y heladas', 'Temporal de viento norte con lluvia'],
    permanentHazards: ['Sismos', 'Tsunami'],
    menqueFocus: 'Cierre preventivo de borde costero Menque Bajo/Dichato en marejadas y apoyo térmico a adultos mayores.',
  },
];

export function detectCurrentSeasonId(date = new Date()): SeasonProfile['id'] {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  if ((m === 12 && d >= 21) || m === 1 || m === 2 || (m === 3 && d < 20)) return 'verano';
  if ((m === 3 && d >= 20) || m === 4 || m === 5 || (m === 6 && d < 21)) return 'otono';
  if ((m === 6 && d >= 21) || m === 7 || m === 8 || (m === 9 && d < 22)) return 'invierno';
  return 'primavera';
}

export const POSTGIS_SQL_SCHEMA = `-- ============================================================================
-- ESQUEMA POSTGRESQL 16 + POSTGIS 3.4 · GIRD TOMÉ–MENQUE (LEY 19.628 CHILE)
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Sectores comunales y perfiles territoriales (Tomé, Menque, Dichato, etc.)
CREATE TABLE sectors (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code            VARCHAR(32) UNIQUE NOT NULL,
  name            TEXT NOT NULL,
  geom            GEOMETRY(MultiPolygon, 4326) NOT NULL,
  centroid        GEOMETRY(Point, 4326) NOT NULL,
  population_est  INTEGER DEFAULT 0,
  senior_pct      NUMERIC(5,2) DEFAULT 0,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_sectors_geom ON sectors USING GIST (geom);

-- 2. Capas oficiales ZAIT / CITSU (SHOA) y zonas de Interfaz Urbano-Forestal (CONAF)
CREATE TABLE hazard_zones (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_type       VARCHAR(16) NOT NULL CHECK (zone_type IN ('ZAIT_TSUNAMI', 'IUF_INCENDIO', 'REMOCION_MASA')),
  official_source VARCHAR(32) NOT NULL, -- 'SHOA', 'CONAF', 'SERNAGEOMIN'
  name            TEXT NOT NULL,
  sector_id       UUID REFERENCES sectors(id),
  elevation_band  TEXT,                 -- ej. '0-30 msnm'
  fuel_model      TEXT,                 -- ej. 'Pino radiata / Eucalipto'
  base_severity   VARCHAR(16) NOT NULL CHECK (base_severity IN ('verde','amarillo','naranja','rojo')),
  geom            GEOMETRY(Polygon, 4326) NOT NULL,
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_hazard_zones_geom ON hazard_zones USING GIST (geom);

-- 3. Zonas Seguras (Puntos de Encuentro Tsunami / Incendio > 30m)
CREATE TABLE safe_zones (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT NOT NULL,
  sector_id       UUID REFERENCES sectors(id),
  elevation_m     NUMERIC(6,1) NOT NULL,
  capacity_pax    INTEGER NOT NULL,
  hazard_scope    VARCHAR(32) NOT NULL,
  geom            GEOMETRY(Point, 4326) NOT NULL,
  polygon_area    GEOMETRY(Polygon, 4326),
  verified_at     TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_safe_zones_geom ON safe_zones USING GIST (geom);

-- 4. Zonas de Abastecimiento (Agua APR, Raciones 72h, Generadores, Insumos Médicos)
CREATE TABLE supply_zones (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code               VARCHAR(16) UNIQUE NOT NULL,
  name               TEXT NOT NULL,
  sector_id          UUID REFERENCES sectors(id),
  water_liters       INTEGER NOT NULL DEFAULT 0,
  food_rations_72h   INTEGER NOT NULL DEFAULT 0,
  power_backup_spec  TEXT,
  medical_support    TEXT,
  operational_status VARCHAR(24) NOT NULL DEFAULT 'operativo',
  geom               GEOMETRY(Point, 4326) NOT NULL,
  updated_at         TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_supply_zones_geom ON supply_zones USING GIST (geom);

-- 5. Rutas de Evacuación (Grafos/LineStrings con costo por pendiente y superficie)
CREATE TABLE evacuation_routes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT NOT NULL,
  hazard_target   VARCHAR(16) NOT NULL,
  safe_zone_id    UUID REFERENCES safe_zones(id),
  distance_m      NUMERIC(8,1) NOT NULL,
  avg_slope_pct   NUMERIC(5,2) DEFAULT 0,
  geom            GEOMETRY(LineString, 4326) NOT NULL
);
CREATE INDEX idx_evac_routes_geom ON evacuation_routes USING GIST (geom);

-- 6. Alertas Oficiales Multiagencia (SENAPRED, SHOA, CONAF, SERNAGEOMIN, DMC, CSN)
CREATE TABLE official_alerts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id     TEXT UNIQUE,
  source_agency   VARCHAR(24) NOT NULL,
  hazard_type     VARCHAR(24) NOT NULL,
  alert_level     VARCHAR(16) NOT NULL CHECK (alert_level IN ('verde','amarillo','naranja','rojo')),
  title           TEXT NOT NULL,
  description     TEXT NOT NULL,
  affected_geom   GEOMETRY(Geometry, 4326),
  issued_at       TIMESTAMPTZ NOT NULL,
  expires_at      TIMESTAMPTZ,
  is_active       BOOLEAN DEFAULT TRUE
);
CREATE INDEX idx_alerts_active ON official_alerts (is_active, alert_level, issued_at DESC);

-- 7. Series Temporales Meteorológicas e Índice FWI (TimescaleDB Hypertable compatible)
CREATE TABLE weather_observations (
  observed_at     TIMESTAMPTZ NOT NULL,
  station_id      VARCHAR(32) NOT NULL,
  location_point  GEOMETRY(Point, 4326) NOT NULL,
  temp_c          NUMERIC(5,2),
  humidity_pct    NUMERIC(5,2),
  wind_kmh        NUMERIC(5,2),
  wind_gust_kmh   NUMERIC(5,2),
  wind_dir_deg    SMALLINT,
  uv_index        NUMERIC(4,1),
  rain_7d_mm      NUMERIC(6,2),
  fwi_score       NUMERIC(5,2),
  PRIMARY KEY (observed_at, station_id)
);

-- 8. Reportes Ciudadanos Geolocalizados con Flujo de Validación
CREATE TABLE community_reports (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_type     VARCHAR(32) NOT NULL,
  title           TEXT NOT NULL,
  description     TEXT NOT NULL,
  sector_name     TEXT NOT NULL,
  severity        VARCHAR(16) NOT NULL DEFAULT 'amarillo',
  status          VARCHAR(24) NOT NULL DEFAULT 'reportado'
                  CHECK (status IN ('reportado','verificado','en_respuesta','resuelto')),
  reporter_alias  TEXT NOT NULL,
  validated_by    UUID,
  geom            GEOMETRY(Point, 4326) NOT NULL,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_reports_geom ON community_reports USING GIST (geom);

-- 9. Padrón Prioritario de Vecinos Vulnerables (Cifrado & Consentimiento Ley 19.628)
CREATE TABLE vulnerable_neighbors (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alias_code      VARCHAR(32) NOT NULL,
  sector_name     TEXT NOT NULL,
  need_category   VARCHAR(32) NOT NULL,
  encrypted_pii   BYTEA NOT NULL, -- Cifrado AES-256-GCM vía KMS / pgcrypto; acceso solo Brigada/Coordinador
  consent_signed  BOOLEAN NOT NULL CHECK (consent_signed = TRUE),
  geom            GEOMETRY(Point, 4326) NOT NULL,
  assigned_brigade TEXT,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_vulnerable_geom ON vulnerable_neighbors USING GIST (geom);`;

export const EXTERNAL_AND_INTERNAL_APIS = {
  chileanAndGlobal: [
    {
      agency: 'Open-Meteo (Clima + UV + Viento en vivo)',
      endpoint: 'https://api.open-meteo.com/v1/forecast?latitude=-36.5085&longitude=-72.9275&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,surface_pressure,uv_index,visibility&hourly=...&daily=...&timezone=America/Santiago',
      cadence: 'Cada 3 min (worker + caché soft-fallback)',
      purpose: 'Temperatura, HR%, ráfagas de viento, punto de rocío, UV y cálculo FWI para Menque y Tomé.',
    },
    {
      agency: 'USGS FDSN + CSN (Centro Sismológico Nacional)',
      endpoint: 'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&minlatitude=-45&maxlatitude=-17&minlongitude=-78&maxlongitude=-66&minmagnitude=2.5',
      cadence: 'Cada 15 o 30 min (configurable) + SSE push',
      purpose: 'Sismos en Chile con cálculo de distancia epicentral a Menque y evaluación preliminar de tsunami.',
    },
    {
      agency: 'CSN Chile (Sismología Universidad de Chile)',
      endpoint: 'https://api.gael.cloud/general/public/sismos (proxy comunitario CSN) / https://www.sismologia.cl/sismicidad/catalogo.html',
      cadence: 'Cada 15 o 30 min (sincronizado con alertas)',
      purpose: 'Parámetros oficiales CSN (magnitud Mw/Ml, profundidad, localización percibida en Biobío).',
    },
    {
      agency: 'SHOA · SNAM (Sistema Nacional de Alarma de Maremotos)',
      endpoint: 'https://www.snamchile.cl/ / https://www.shoa.cl/servicios/tsunami/',
      cadence: 'Cada 15 o 30 min / Evento inmediato tras sismo >= M6.5 costero',
      purpose: 'Estados oficiales (Informativo, Precaución, Alerta, Alarma) y cartas oficiales CITSU / ZAIT.',
    },
    {
      agency: 'SENAPRED (ex ONEMI) · Alertas y SAE',
      endpoint: 'https://senapred.cl/alertas/ / RSS & GeoJSON IDE Chile',
      cadence: 'Cada 15 o 30 min (sincronizado)',
      purpose: 'Alertas Temprana Preventiva, Amarilla y Roja por comuna (Tomé) y difusión de evacuación SAE.',
    },
    {
      agency: 'CONAF · Situación de Incendios y Botón Rojo',
      endpoint: 'https://www.conaf.cl/incendios-forestales/ / SIDCO + NASA FIRMS VIIRS (https://firms.modaps.eosdis.nasa.gov/api/area/csv/)',
      cadence: 'Cada 5 min (meteorología) / cada paso satelital VIIRS',
      purpose: 'Detección temprana de anomalías térmicas en plantaciones de Menque, Dichato y Rafael.',
    },
    {
      agency: 'SERNAGEOMIN · Red Nacional de Vigilancia Volcánica',
      endpoint: 'https://rnvv.sernageomin.cl/ / Reportes de Actividad Volcánica (RAV / REAV)',
      cadence: 'Cada 15 min',
      purpose: 'Escala técnica EAV (0 a 5) para Nevados de Chillán, Antuco, Copahue, Laguna del Maule, Planchón-Peteroa, Llaima, Villarrica y Calbuco.',
    },
    {
      agency: 'DMC (Dirección Meteorológica de Chile) & Datos Abiertos',
      endpoint: 'https://climatologia.meteochile.gob.cl/ · https://datos.gob.cl/ · https://www.ide.cl/',
      cadence: 'Cada 5–15 min / Capas base GeoJSON',
      purpose: 'Avisos/Alarmas meteorológicas (viento, lluvia, tormentas) y cartografía censal/infraestructura.',
    },
  ],
  internalEndpoints: [
    { method: 'GET', path: '/api/health', desc: 'Estado del servidor, antigüedad de cachés y conectividad con APIs externas.' },
    { method: 'GET', path: '/api/weather?location=menque|tome', desc: 'Telemetría en vivo Open-Meteo, pronóstico 24h/7d e índice FWI + alertas cruzadas.' },
    { method: 'GET', path: '/api/earthquakes', desc: 'Sismos recientes en Chile ordenados por fecha con distancia Haversine a Menque e hito 27F.' },
    { method: 'GET', path: '/api/alerts', desc: 'Alertas activas multi-organismo (SENAPRED, SHOA, CONAF, SERNAGEOMIN, DMC) y estado volcánico.' },
    { method: 'GET', path: '/api/stream', desc: 'Canal Server-Sent Events (SSE) para push en tiempo real de clima, sismos, alertas y reportes.' },
    { method: 'GET / POST', path: '/api/reports', desc: 'Listado y creación de reportes ciudadanos geolocalizados con validación.' },
    { method: 'PATCH', path: '/api/reports/:id/status', desc: 'Transición de estado de reporte (reportado → verificado → en_respuesta → resuelto) para Brigada/Coordinador.' },
    { method: 'GET / POST', path: '/api/vulnerable', desc: 'Padrón prioritario de adultos mayores/movilidad reducida con consentimiento Ley 19.628.' },
  ],
};

export const DEVELOPMENT_ROADMAP = [
  {
    phase: 'Fase 1 · MVP Territorial y Offline-First',
    duration: 'Semanas 1–5',
    deliverables: [
      'Mapa interactivo Leaflet/OSM centrado en Menque y Tomé con capas ZAIT, IUF, Zonas Seguras y Zonas de Abastecimiento.',
      'Integración en vivo Open-Meteo (viento, humedad, UV, FWI) y feed sísmico USGS/CSN con cálculo de distancia a Menque.',
      'PWA instalable con Service Worker (precaché de mapas, guías SENAPRED/SHOA/CONAF, Plan Familiar y Kit 72h offline).',
    ],
  },
  {
    phase: 'Fase 2 · Motor de Riesgo y Reporte Vecinal',
    duration: 'Semanas 6–9',
    deliverables: [
      'Motor de alertas cruzadas (Viento > 40 km/h + HR < 30% + T° > 30°C → Riesgo Extremo IUF) y sirenas diferenciadas Web Audio.',
      'Simulador de ruta de evacuación con velocidad caminante adulto mayor/estándar/trote hacia Zona Segura y Abastecimiento.',
      'Módulo comunitario en tiempo real vía SSE con flujo de moderación vecinal y padrón de vecinos vulnerables (Ley 19.628).',
    ],
  },
  {
    phase: 'Fase 3 · Conectores Oficiales y Resiliencia',
    duration: 'Semanas 10–16',
    deliverables: [
      'Ingesta automatizada de feeds SENAPRED, SHOA SNAM, SERNAGEOMIN y detección térmica satelital NASA FIRMS VIIRS.',
      'Despliegue PostGIS + Redis + pasarela de respaldo SMS/Telegram/WhatsApp para zonas rurales con señal móvil intermitente.',
      'Panel coordinador municipal Tomé con gestión de capacidad en tiempo real de bodegas y estanques APR.',
    ],
  },
  {
    phase: 'Fase 4 · Sensores DIY, Simulacros e Inclusión',
    duration: 'Continuo',
    deliverables: [
      'Integración MQTT de estaciones meteorológicas comunitarias ESP32 instaladas en Sede Menque, Rafael y Dichato.',
      'Simulacros calendariados con registro comunitario y soporte multilingüe (Español, Mapudungun e Inglés turístico).',
    ],
  },
];

export const TEST_AND_GOVERNANCE_PLAN = {
  testing: [
    {
      suite: 'Pruebas Unitarias y Espaciales',
      detail: 'Validación de punto-en-polígono ZAIT/IUF, cálculo Haversine, fórmulas FWI y reglas de escalamiento de alerta roja.',
    },
    {
      suite: 'Prueba de Carga (Escenario Alerta Roja Masiva)',
      detail: 'Simulación con k6/Artillery de 15.000 conexiones SSE simultáneas en Tomé/Dichato/Menque + ráfaga de 500 reportes/min con caché Redis.',
    },
    {
      suite: 'Prueba Offline-First y Degradación de Red',
      detail: 'Verificación en Chrome DevTools (Offline/Slow 3G): acceso sin conexión a fichas, Kit 72h, Plan Familiar y tiles precacheados de Menque.',
    },
    {
      suite: 'Accesibilidad WCAG AA y Adulto Mayor',
      detail: 'Contraste >= 4.5:1, navegación completa por teclado, objetivos táctiles >= 44 px, modo Texto Grande (A+) y Alto Contraste.',
    },
  ],
  governance: [
    {
      role: 'Vecino / Residente (Menque–Tomé)',
      responsibilities: 'Configura su ubicación, Plan Familiar 72h, reporta humo/vías cortadas y sigue rutas de evacuación a Zona Segura.',
    },
    {
      role: 'Brigada / Junta de Vecinos (Menque, Dichato, Rafael)',
      responsibilities: 'Valida reportes locales en terreno para evitar falsas alarmas, opera radio VHF 146.520 MHz y asiste a vecinos vulnerables.',
    },
    {
      role: 'Coordinador Municipal / Comité GRD Tomé',
      responsibilities: 'Emite avisos comunales, actualiza stock real de Zonas de Abastecimiento (agua APR/raciones) y coordina con SENAPRED/Bomberos.',
    },
    {
      role: 'Privacidad y Gobernanza (Ley 19.628)',
      responsibilities: 'Consentimiento explícito y revocable para padrón de vulnerabilidad; datos sensibles cifrados y ocultos para vistas públicas.',
    },
  ],
};
