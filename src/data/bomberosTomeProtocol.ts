export interface MinvuHighRiskCommune {
  rank: number;
  commune: string;
  region: string;
  hectares: number;
  isTome?: boolean;
  isBiobio: boolean;
  note?: string;
}

export interface DispatchRuleCard {
  id: 'pastizal_urbano' | 'pastizal_punta_parra' | 'alarma_forestal';
  code: string;
  title: string;
  sector: string;
  initialDispatch: string[];
  supportRequest: string;
  pcNote: string;
}

export const BOMBEROS_TOME_DOC_META = {
  institution: 'Cuerpo de Bomberos de Tomé · Comandancia',
  foundedDate: '28 de Septiembre de 1891',
  meetingTitle: 'Reunión de Capitanes · 24 de Noviembre de 2026',
  emails: ['comandanteunotome@gmail.com', 'secrecomandancia@gmail.com'],
  pdfPath: '/assets/aistudio/DOC-20261124-WA0114_378b3dd0.pdf',
};

export const SEASON_2026_2027_DIAGNOSIS = {
  biobioTotalFires2002_2025: 48154,
  biobioTopCommunesCount: '5 de las 7 comunas con mayor número de incendios del país (Curanilahue, Tomé, Los Ángeles, Los Álamos, Lebu)',
  tomeNationalRankOccurrence: '3er lugar nacional en ocurrencia de incendios forestales (1er lugar: Curanilahue)',
  minvuCommunesOver1000Ha: 64,
  senapredPriorityCommunes: 90,
  tomeVeryHighRiskHa: 10408.7,
  elNinoChain: [
    {
      trigger: 'Más lluvia invernal en parte de la zona centro-sur',
      effect: 'Mayor crecimiento de pastos y vegetación herbácea',
      consequence: 'Más combustible fino disponible al llegar el secado estival',
    },
    {
      trigger: 'Primavera–verano más cálidos',
      effect: 'Mayor secado acelerado de combustibles forestales y pastizales',
      consequence: 'Ignición rápida ante cualquier fuente de calor o pavesas',
    },
    {
      trigger: 'Olas de calor + baja humedad relativa + viento',
      effect: 'Mayor velocidad de propagación del frente de llama',
      consequence: 'Mayor exposición crítica en Interfaz Urbano-Forestal (IUF)',
    },
  ],
  operationalConsequences: [
    'Más combustible fino disponible en sectores rurales y periurbanos de Tomé y Menque.',
    'Mayor probabilidad de incendios de rápida propagación en interfaz urbano-forestal.',
    'Temporada más exigente para el despliegue y sostenimiento de recursos de combate.',
    'Mayor amenaza directa para viviendas, infraestructura crítica y salud poblacional por humo.',
  ],
};

export const HIGH_RISK_COMMUNES_MINVU: MinvuHighRiskCommune[] = [
  { rank: 1, commune: 'Curanilahue', region: 'Biobío', hectares: 13336.8, isBiobio: true, note: 'Encabeza ranking nacional' },
  { rank: 2, commune: 'Collipulli', region: 'La Araucanía', hectares: 12563.7, isBiobio: false },
  { rank: 3, commune: 'Los Álamos', region: 'Biobío', hectares: 11344.4, isBiobio: true },
  { rank: 4, commune: 'Tomé', region: 'Biobío', hectares: 10408.7, isBiobio: true, isTome: true, note: 'Comuna monitoreada · 3° en ocurrencia nacional' },
  { rank: 5, commune: 'Penco', region: 'Biobío', hectares: 5337.3, isBiobio: true },
  { rank: 6, commune: 'Lampa', region: 'Región Metropolitana', hectares: 4195.6, isBiobio: false },
  { rank: 7, commune: 'Colina', region: 'Región Metropolitana', hectares: 3119.7, isBiobio: false },
  { rank: 8, commune: 'Coronel', region: 'Biobío', hectares: 3063.3, isBiobio: true },
  { rank: 9, commune: 'Lota', region: 'Biobío', hectares: 2832.9, isBiobio: true },
  { rank: 10, commune: 'San Pedro de la Paz', region: 'Biobío', hectares: 2094.0, isBiobio: true },
];

export const CONAF_CORMA_BOMBEROS_2024 = {
  title: 'Protocolo CONAF – CORMA – Bomberos (03.10.2024)',
  summary: 'Establece bases de cooperación técnica para responder en base al Sistema de Comando de Incidentes (SCI) y constituir Puestos de Comando Unificados (PCU).',
  sixMainActions: [
    '1. Obligaciones de la primera organización en llegar a la escena.',
    '2. Funciones de las Centrales de Operaciones y coordinadores interinstitucionales.',
    '3. Responsabilidades de los representantes de las instituciones que arriben a la escena.',
    '4. Acciones del Comando Unificado en el primer período operacional.',
    '5. Obligaciones de las instituciones a partir de cada período operacional.',
    '6. Establecimiento de un Comandante de Incidente (CI) Adjunto en caso de ausencia del titular.',
  ],
  fourInstitutionalObligations: [
    { code: 'A', text: 'Adoptar institucionalmente el Sistema de Comando de Incidentes (SCI).' },
    { code: 'B', text: 'Integrarse obligatoriamente a Comandos Unificados cuando concurra junto a CONAF y/o CORMA.' },
    { code: 'C', text: 'Capacitar y estandarizar a todo su personal bajo la doctrina SCI.' },
    { code: 'D', text: 'Planificar, coordinar y evaluar conjuntamente las operaciones de combate de incendios forestales.' },
  ],
};

export const CONAF_SENAPRED_BOMBEROS_2025 = {
  title: 'Protocolo CONAF – SENAPRED – Bomberos (21.11.2025)',
  summary: 'Marco de coordinación operativa ante ocurrencia de incendios forestales, evacuaciones, difusión y protección de infraestructura crítica.',
  eightAxes: [
    '1. Consideraciones sobre la aplicación del SCI.',
    '2. Recopilación de información y monitoreo permanente de la amenaza.',
    '3. Intercambio continuo de información respecto de las amenazas.',
    '4. Evaluación de la amenaza y declaración de Alertas Técnicas.',
    '5. Difusión oficial de la emergencia.',
    '6. Gestión y coordinación de evacuaciones de la población.',
    '7. Procedimiento de contingencia ante imposibilidad de comunicación entre el Comando Unificado (CU) y SENAPRED.',
    '8. Acuerdos complementarios: obligaciones de PCU, evacuaciones y protección de infraestructura crítica.',
  ],
  mandateNote:
    'Bomberos es un Organismo Técnico del sistema: es deber informar oportunamente a SENAPRED todas las situaciones que representen riesgo para la población o infraestructura.',
};

export const LEY_21364_FRAMEWORK = {
  legalDefinition:
    'Evento, o la inminencia de éste, que altere el funcionamiento de una comunidad debido a la manifestación de una amenaza de origen natural, biológico o antrópico, que interactúan con las condiciones de exposición, vulnerabilidad y capacidad de afrontamiento, ocasionando pérdidas, impactos humanos, materiales, económicos o ambientales (Ley N° 21.364).',
  severityScale: [
    { level: 'Emergencia Menor', detail: 'Respuesta resuelta con capacidades locales ordinarias.' },
    { level: 'Emergencia Mayor', detail: 'Requiere movilización reforzada de recursos comunales y apoyo mutuo.' },
    { level: 'Desastres', detail: 'Supera la capacidad de respuesta local; exige coordinación regional SENAPRED.' },
    { level: 'Catástrofe', detail: 'Impacto multisectorial severo con conducción nacional y medidas excepcionales.' },
  ],
  evacuationTriggers: [
    'Las evacuaciones preventivas se activan según antecedentes técnicos, evaluación en terreno y el Plan Comunal de Emergencia / Anexo de Incendio Forestal (Informes APREL – APIF de CONAF).',
    'El inicio de la evacuación se define según evaluación y proyección del incendio realizada por el Comando Unificado (CONAF, Bomberos, Encargado GRD Municipal, Carabineros) o el Comandante del Incidente (CI) al arribar.',
    'En ausencia de CONAF en el lugar, Bomberos puede informar directamente a SENAPRED sobre la amenaza y sectores susceptibles de evacuar.',
    'Si el Comando Unificado no está conformado o no hay comunicación con SENAPRED, las instituciones en terreno deben actuar según el riesgo observado y coordinar la evacuación con actores locales.',
  ],
  saeTemplates: [
    {
      type: 'Mensaje preventivo',
      template: 'SENAPRED: Incendio forestal en [Nombre de la comuna]. Mira a tu alrededor e infórmate.',
    },
    {
      type: 'Amenaza inminente',
      template: 'SENAPRED: EVACUE [nombre sector] por incendio forestal [nombre comuna].',
    },
  ],
};

export const TOME_DISPATCH_RULES_2026: DispatchRuleCard[] = [
  {
    id: 'pastizal_urbano',
    code: '10-2 Urbano',
    title: 'Incendios de Pastizales · Sector Urbano de Tomé',
    sector: 'Radio urbano de Tomé',
    initialDispatch: ['1 Bomba convencional (del sector correspondiente o unidad en servicio).'],
    supportRequest: 'Petición de apoyo: Bomba forestal + Unidad aljibe. De no disponibilizarse unidad Z, un carro de 5.000 litros cumple la función.',
    pcNote: 'Si el foco escala hacia interfaz urbano-forestal, activar transición inmediata a Comando Unificado y Alarma Forestal.',
  },
  {
    id: 'pastizal_punta_parra',
    code: '10-2 Ruta / Rural',
    title: 'Incendios de Pastizales · Sector Punta de Parra – Coroney',
    sector: 'Punta de Parra – Coroney (Corredor Sur Tomé)',
    initialDispatch: ['1 Bomba convencional (o del sector)', '1 Unidad Aljibe desde el despacho inicial'],
    supportRequest: 'Primer apoyo prioritario: Unidad Forestal debido a pendiente, matorral denso y cercanía a plantaciones.',
    pcNote: 'Verificar puntos de abastecimiento hídrico y accesibilidad de carros bomba en caminos secundarios.',
  },
  {
    id: 'alarma_forestal',
    code: 'Alarma Forestal',
    title: 'Despacho Reforzado por Alarma Forestal + X-4',
    sector: 'Toda la comuna de Tomé (incluye Menque, Dichato, Rafael, Cocholguín)',
    initialDispatch: [
      '2 Unidades Forestales agregadas al despacho inicial',
      '1 Bomba Convencional para protección estructural / interfaz',
      'Unidad X-4 movilizada con Operadores de Puesto de Comando (PC)',
    ],
    supportRequest: 'Integración inmediata en Puesto de Comando Unificado (CU) con CONAF, brigadas forestales y Encargado GRD Municipal.',
    pcNote: 'Central de Bomberos y CONAF deben mantener registro espejado de dotación, agua, material y tiempos operacionales.',
  },
];

export const TOME_PC_AND_PRIORITY_RULES = {
  obacObligations: [
    'Es deber de los OBAC a cargo de la primera unidad establecer Comando Unificado (CU) con personal de CONAF y/o empresa forestal.',
    'Registrar con total claridad: cantidad de personal, capacidad de agua disponible, material desplegado, hora de despacho, hora de salida y hora de llegada.',
    'Asegurar que tanto CONAF como la Central de Bomberos de Tomé dejen registro formal de toda la información operacional.',
    'En el Comando Unificado DEBE existir siempre un representante de Bomberos con poder de decisión.',
    'Si Bomberos llega primero a la emergencia, será responsable de elaborar el Plan de Acción del Incidente (PAI) definiendo Objetivos, Estrategias y Tácticas.',
  ],
  combatPriorities: [
    { order: 1, title: 'La vida de las personas', detail: 'Evacuación oportuna, resguardo de vecinos vulnerables y seguridad de brigadistas/bomberos.' },
    { order: 2, title: 'Casas o infraestructura', detail: 'Defensa de viviendas en interfaz (IUF), colegios, APR rurales, subestaciones y caminos de evacuación.' },
    { order: 3, title: 'El bosque', detail: 'Contención perimetral, líneas cortafuego y liquidación de masa forestal.' },
  ],
};
