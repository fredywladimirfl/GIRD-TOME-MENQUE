import type { SciDivisionId, SciIncidentState } from '../types/gird';

export const SCI_STATE_STORAGE_KEY = 'gird_tome_sci_state_v1';
export const SCI_STATE_UPDATED_EVENT = 'gird-sci-state-updated';

export const SCI_DIVISIONS: Array<{
  id: SciDivisionId;
  label: string;
  shortLabel: string;
  supervisorRole: string;
  vhfChannel: string;
}> = [
  {
    id: 'div_alfa',
    label: 'División Alfa (Cabeza / Menque Norte)',
    shortLabel: 'Div. Alfa',
    supervisorRole: 'Líder Div. Alfa (Bomberos / CONAF)',
    vhfChannel: '151.625 MHz · Táctico 1',
  },
  {
    id: 'div_bravo',
    label: 'División Bravo (Flanco Poblado / Dichato)',
    shortLabel: 'Div. Bravo',
    supervisorRole: 'Líder Div. Bravo (6ª Cía / Brigada)',
    vhfChannel: '146.520 MHz · Táctico 2',
  },
  {
    id: 'grupo_agua',
    label: 'Grupo Abastecimiento Hídrico (Aljibes / APR)',
    shortLabel: 'Grupo Agua',
    supervisorRole: 'Coord. Hídrico (Z-4 / APR)',
    vhfChannel: '462.5625 MHz · Red APR',
  },
  {
    id: 'grupo_evac',
    label: 'Grupo Evacuación y Control Vial',
    shortLabel: 'Grupo Evac.',
    supervisorRole: 'Carabineros / Seguridad Municipal',
    vhfChannel: '154.350 MHz · Comando',
  },
  {
    id: 'acv_espera',
    label: 'Área de Espera (ACV / Staging)',
    shortLabel: 'ACV Espera',
    supervisorRole: 'Encargado ACV (Check-in SCI-211)',
    vhfChannel: '151.625 MHz · ACV',
  },
];

export function createDefaultSciState(): SciIncidentState {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const startHour = `${hh}:00`;
  const endHour = `${String((now.getHours() + 4) % 24).padStart(2, '0')}:00`;

  return {
    incidentName: 'Incendio Interfaz IUF · Cordón Menque–Dichato',
    incidentCode: 'SCI-TOME-2026-01',
    sector: 'Menque Alto / Camino Público',
    gridCode: 'B-03 (18H 685.6·5957.9)',
    operationalPeriod: `P1 · ${startHour}–${endHour}`,
    commandMode: 'comando_unificado',
    unifiedAgencies: ['Bomberos Tomé', 'CONAF', 'Municipalidad / COGRID', 'Carabineros'],
    incidentCommander: 'Comandante en Escena (OBAC · X-4)',
    icAgency: 'Cuerpo de Bomberos de Tomé',
    safetyOfficer: 'Oficial Seguridad (5ª Cía Menque)',
    liaisonOfficer: 'Enlace COGRID / JJ.VV. Menque',
    infoOfficer: 'Central Comunicaciones Tomé',
    opsChief: 'Jefe Operaciones (B-1 / CONAF)',
    planningChief: 'Planificación Situación y Cuadrícula',
    logisticsChief: 'Logística Hídrica y Radio VHF',
    adminChief: 'Registro SCI-211 / Bitácora',
    activePcFacilityId: 'sci-pc-menque',
    activeAcvFacilityId: 'sci-acv-menque',
    customPcCoords: null,
    objectives: [
      '1. Proteger vidas humanas y ejecutar evacuación preventiva de viviendas en cota IUF Menque.',
      '2. Contener flanco norte (Div. Alfa) evitando propagación hacia viviendas de Menque Alto y Dichato.',
      '3. Asegurar noria continua de agua desde Piscina Forestal y Estanque APR sin bloquear Camino Público.',
    ],
    escapeRouteNote: 'Camino Público Menque hacia Sede JJ.VV. (Cota 54 m) o enlace sur por Ruta O-14.',
    safetyZoneNote: 'Sede JJ.VV. Menque Alto (ZA-01) y Explanada ACV-01 Cruce Ensanche.',
    safetyStopActive: false,
    lacesChecked: {
      lookouts: true,
      anchorPoint: true,
      communications: true,
      escapeRoutes: true,
      safetyZones: true,
    },
    resources: [
      {
        id: 'res-seed-1',
        unitName: 'B-5 Menque (Bomba Forestal)',
        agency: 'Bomberos Tomé',
        resourceType: 'Carro 4x4 Forestal (3.500 L)',
        personnelCount: 6,
        divisionId: 'div_alfa',
        status: 'asignado',
        vhfChannel: '151.625 MHz',
        checkInTime: `${hh}:${mm}`,
      },
      {
        id: 'res-seed-2',
        unitName: 'Brigada Palma-1 CONAF',
        agency: 'CONAF',
        resourceType: 'Brigada Terrestre + Herramientas',
        personnelCount: 10,
        divisionId: 'div_alfa',
        status: 'asignado',
        vhfChannel: '151.625 MHz',
        checkInTime: `${hh}:${mm}`,
      },
      {
        id: 'res-seed-3',
        unitName: 'B-6 Dichato',
        agency: 'Bomberos Tomé',
        resourceType: 'Bomba Urbana/Interfaz (4.000 L)',
        personnelCount: 7,
        divisionId: 'div_bravo',
        status: 'asignado',
        vhfChannel: '146.520 MHz',
        checkInTime: `${hh}:${mm}`,
      },
      {
        id: 'res-seed-4',
        unitName: 'Z-4 Aljibe Tomé + APR Menque',
        agency: 'Municipalidad / COGRID',
        resourceType: 'Camión Aljibe 10.000 L',
        personnelCount: 2,
        divisionId: 'grupo_agua',
        status: 'asignado',
        vhfChannel: '462.5625 MHz',
        checkInTime: `${hh}:${mm}`,
      },
      {
        id: 'res-seed-5',
        unitName: 'B-1 Tomé Centro (Refuerzo)',
        agency: 'Bomberos Tomé',
        resourceType: 'Carro Agua / Rescate',
        personnelCount: 6,
        divisionId: 'acv_espera',
        status: 'acv_espera',
        vhfChannel: '151.625 MHz',
        checkInTime: `${hh}:${mm}`,
      },
    ],
    transfers: [
      {
        id: 'tr-seed-1',
        time: `${hh}:${mm}`,
        fromCommander: 'Líder Brigada Rural Menque (Primer en escena)',
        fromAgency: 'Brigada Vecinal Menque',
        toCommander: 'OBAC 5ª Cía / X-4 Comandancia Tomé',
        toAgency: 'Bomberos Tomé + CONAF',
        mode: 'comando_unificado',
        summary: 'Transferencia cara a cara en Sede Menque Alto; se activa Comando Unificado y ACV-01 en cruce O-14.',
      },
    ],
    updatedAt: now.toISOString(),
  };
}

export function loadSciState(): SciIncidentState {
  try {
    const raw = localStorage.getItem(SCI_STATE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SciIncidentState>;
      if (parsed && typeof parsed.incidentName === 'string' && Array.isArray(parsed.resources)) {
        return {
          ...createDefaultSciState(),
          ...parsed,
          lacesChecked: {
            ...createDefaultSciState().lacesChecked,
            ...(parsed.lacesChecked || {}),
          },
        };
      }
    }
  } catch {
    // Ignore parse error
  }
  return createDefaultSciState();
}

export function saveSciState(state: SciIncidentState): void {
  const updated: SciIncidentState = {
    ...state,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(SCI_STATE_STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent(SCI_STATE_UPDATED_EVENT, { detail: updated }));
  } catch {
    // Ignore storage error
  }
}
