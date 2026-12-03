import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  MapPin,
  Network,
  Plus,
  Printer,
  Radio,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Truck,
  Users,
} from 'lucide-react';
import { SCI_FACILITIES } from '../data/tomeMenqueGeoJson';
import type {
  SciCommandTransfer,
  SciDivisionId,
  SciIncidentState,
  SciResourceEntry,
  SciResourceStatus,
} from '../types/gird';
import {
  createDefaultSciState,
  loadSciState,
  saveSciState,
  SCI_DIVISIONS,
  SCI_STATE_UPDATED_EVENT,
} from '../utils/sciStorage';
import type { DashboardTargetView } from './SummaryDashboardPanel';

interface SciCommandModuleProps {
  onNavigate?: (view: DashboardTargetView) => void;
}

const AGENCY_OPTIONS: SciResourceEntry['agency'][] = [
  'Bomberos Tomé',
  'CONAF',
  'Municipalidad / COGRID',
  'Carabineros',
  'Armada / Capitanía',
  'SAMU / Salud',
  'Brigada Vecinal',
];

const STATUS_BADGE: Record<SciResourceStatus, { label: string; cls: string }> = {
  acv_espera: {
    label: 'En ACV (Espera)',
    cls: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
  },
  asignado: {
    label: 'Asignado en Línea',
    cls: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
  },
  fuera_servicio: {
    label: 'Fuera Servicio / Mant.',
    cls: 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200',
  },
  desmovilizado: {
    label: 'Desmovilizado',
    cls: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
};

function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const SciCommandModule: React.FC<SciCommandModuleProps> = ({ onNavigate }) => {
  const [sci, setSci] = useState<SciIncidentState>(() => loadSciState());
  const [copiedPai, setCopiedPai] = useState(false);

  // Command transfer form
  const [toCommander, setToCommander] = useState('');
  const [toAgency, setToAgency] = useState('CONAF / Comando Unificado');
  const [transferSummary, setTransferSummary] = useState('');

  // SCI-211 Check-In form
  const [resUnit, setResUnit] = useState('');
  const [resAgency, setResAgency] = useState<SciResourceEntry['agency']>('Bomberos Tomé');
  const [resType, setResType] = useState('Carro / Brigada');
  const [resPersonnel, setResPersonnel] = useState(5);
  const [resDivision, setResDivision] = useState<SciDivisionId>('acv_espera');
  const [resVhf, setResVhf] = useState('151.625 MHz');

  useEffect(() => {
    const handleExternalSync = (ev: Event) => {
      const detail = (ev as CustomEvent<SciIncidentState>).detail;
      if (detail) setSci(detail);
    };
    window.addEventListener(SCI_STATE_UPDATED_EVENT, handleExternalSync);
    return () => window.removeEventListener(SCI_STATE_UPDATED_EVENT, handleExternalSync);
  }, []);

  const updateSci = (updater: (prev: SciIncidentState) => SciIncidentState) => {
    setSci((prev) => {
      const next = updater(prev);
      saveSciState(next);
      return next;
    });
  };

  const pcFacilities = useMemo(() => SCI_FACILITIES.filter((f) => f.kind === 'pc'), []);
  const acvFacilities = useMemo(() => SCI_FACILITIES.filter((f) => f.kind === 'acv'), []);

  // Span of control metrics (ideal 3-5, max 7 per supervisor)
  const divisionLoad = useMemo(() => {
    return SCI_DIVISIONS.map((div) => {
      const assigned = sci.resources.filter(
        (r) => r.divisionId === div.id && r.status !== 'desmovilizado'
      );
      const count = assigned.length;
      const personnel = assigned.reduce((sum, r) => sum + r.personnelCount, 0);
      const isOperationalSpan = div.id !== 'acv_espera';
      const spanStatus: 'ok' | 'warning' | 'overload' =
        !isOperationalSpan
          ? 'ok'
          : count > 7
            ? 'overload'
            : count > 5
              ? 'warning'
              : 'ok';
      return {
        ...div,
        resources: assigned,
        count,
        personnel,
        spanStatus,
      };
    });
  }, [sci.resources]);

  const activeTotalUnits = useMemo(
    () => sci.resources.filter((r) => r.status === 'asignado' || r.status === 'acv_espera').length,
    [sci.resources]
  );
  const activeTotalPersonnel = useMemo(
    () =>
      sci.resources
        .filter((r) => r.status === 'asignado' || r.status === 'acv_espera')
        .reduce((sum, r) => sum + r.personnelCount, 0),
    [sci.resources]
  );
  const stagingCount = useMemo(
    () => sci.resources.filter((r) => r.status === 'acv_espera').length,
    [sci.resources]
  );
  const spanAlerts = useMemo(
    () => divisionLoad.filter((d) => d.spanStatus !== 'ok'),
    [divisionLoad]
  );

  const lacesDoneCount = Object.values(sci.lacesChecked).filter(Boolean).length;

  const handleTransferCommand = (e: React.FormEvent) => {
    e.preventDefault();
    if (!toCommander.trim()) return;
    const entry: SciCommandTransfer = {
      id: `tr-${Date.now()}`,
      time: nowHHMM(),
      fromCommander: sci.incidentCommander,
      fromAgency: sci.icAgency,
      toCommander: toCommander.trim(),
      toAgency: toAgency.trim() || 'Comando Unificado',
      mode: sci.commandMode,
      summary:
        transferSummary.trim() ||
        `Relevo formal cara a cara/radio en ${sci.sector}. Objetivos PAI y LACES entregados.`,
    };
    updateSci((prev) => ({
      ...prev,
      incidentCommander: entry.toCommander,
      icAgency: entry.toAgency,
      transfers: [entry, ...prev.transfers],
    }));
    setToCommander('');
    setTransferSummary('');
  };

  const handleAddResource = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resUnit.trim()) return;
    const nextEntry: SciResourceEntry = {
      id: `res-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      unitName: resUnit.trim(),
      agency: resAgency,
      resourceType: resType.trim() || 'Unidad Operativa',
      personnelCount: Math.max(1, Number(resPersonnel) || 1),
      divisionId: resDivision,
      status: resDivision === 'acv_espera' ? 'acv_espera' : 'asignado',
      vhfChannel: resVhf.trim() || '151.625 MHz',
      checkInTime: nowHHMM(),
    };
    updateSci((prev) => ({
      ...prev,
      resources: [nextEntry, ...prev.resources],
    }));
    setResUnit('');
  };

  const handleUpdateResource = (
    id: string,
    patch: Partial<Pick<SciResourceEntry, 'divisionId' | 'status'>>
  ) => {
    updateSci((prev) => ({
      ...prev,
      resources: prev.resources.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  };

  const handleRemoveResource = (id: string) => {
    updateSci((prev) => ({
      ...prev,
      resources: prev.resources.filter((r) => r.id !== id),
    }));
  };

  const handleCopyPai = async () => {
    const activePc = pcFacilities.find((f) => f.id === sci.activePcFacilityId);
    const activeAcv = acvFacilities.find((f) => f.id === sci.activeAcvFacilityId);
    const lines = [
      `FORMULARIO SCI-201 / PAI · ${sci.incidentName} (${sci.incidentCode})`,
      `Sector: ${sci.sector} | Cuadrante: ${sci.gridCode} | Periodo: ${sci.operationalPeriod}`,
      `Modo Mando: ${sci.commandMode === 'comando_unificado' ? 'COMANDO UNIFICADO' : 'MANDO ÚNICO'} · CI: ${sci.incidentCommander} (${sci.icAgency})`,
      `Oficial Seguridad: ${sci.safetyOfficer} | LACES: ${lacesDoneCount}/5 | Detención Seguridad: ${sci.safetyStopActive ? 'ACTIVA' : 'No'}`,
      `PC Activo: ${activePc?.code || 'N/A'} ${activePc?.name || ''} | ACV Espera: ${activeAcv?.code || 'N/A'} ${activeAcv?.name || ''}`,
      `--- OBJETIVOS DEL PAI ---`,
      ...sci.objectives,
      `Rutas de Escape: ${sci.escapeRouteNote}`,
      `Zonas de Seguridad: ${sci.safetyZoneNote}`,
      `--- RECURSOS CHECK-IN SCI-211 (${activeTotalUnits} unidades · ${activeTotalPersonnel} personas) ---`,
      ...sci.resources.map(
        (r) =>
          `[${r.checkInTime}] ${r.unitName} (${r.agency}) · ${r.personnelCount} pax · ${
            SCI_DIVISIONS.find((d) => d.id === r.divisionId)?.shortLabel || r.divisionId
          } · ${STATUS_BADGE[r.status].label} · VHF ${r.vhfChannel}`
      ),
    ].join('\n');

    try {
      await navigator.clipboard.writeText(lines);
      setCopiedPai(true);
      window.setTimeout(() => setCopiedPai(false), 2000);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const handleResetDefault = () => {
    const fresh = createDefaultSciState();
    saveSciState(fresh);
    setSci(fresh);
  };

  return (
    <div className="space-y-6">
      {/* Safety Stop Banner if Officer of Safety activates halt */}
      {sci.safetyStopActive && (
        <div
          role="alert"
          className="rounded-xl border-2 border-red-600 bg-red-600 px-5 py-4 text-white flex flex-wrap items-center justify-between gap-3 shadow-md"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-6 w-6 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="text-sm font-extrabold uppercase tracking-wide">
                ORDEN DE SEGURIDAD SCI · DETENCIÓN INMEDIATA DE MANIOBRAS
              </div>
              <p className="text-xs text-red-100 mt-0.5">
                El Oficial de Seguridad activó detención por cambio de riesgo (viento, ruta de escape o LACES
                incompleto). Reagrupar personal en Zona de Seguridad: {sci.safetyZoneNote}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => updateSci((p) => ({ ...p, safetyStopActive: false }))}
            className="rounded-lg bg-white px-3.5 py-2 text-xs font-extrabold text-red-700 hover:bg-red-50 min-h-[38px]"
          >
            Levantar Detención
          </button>
        </div>
      )}

      {/* Top SCI KPI Strip & Actions */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Network className="h-4 w-4 text-sky-600 shrink-0" aria-hidden="true" />
              Sistema de Comando de Incidentes (SCI-201 · Organigrama · SCI-211)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Estructura estándar SENAPRED / Ley 21.364 / Bomberos / CONAF operativa 100% sin conexión y sincronizada con
              el mapa territorial.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('mapa')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-900 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200 min-h-[36px]"
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                Ver PC y ACV en Mapa
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyPai}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 min-h-[36px]"
            >
              {copiedPai ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedPai ? 'SCI-201 / PAI copiado' : 'Copiar SCI-201 / PAI'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 min-h-[36px]"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Imprimir
            </button>
            <button
              type="button"
              onClick={handleResetDefault}
              title="Restablecer plantilla base SCI"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 min-h-[36px]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-slate-500 dark:text-slate-400">Modo de Mando</div>
            <div className="mt-1 font-bold text-slate-900 dark:text-white">
              {sci.commandMode === 'comando_unificado' ? 'Comando Unificado (CU)' : 'Mando Único'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-slate-500 dark:text-slate-400">Recursos / Personal</div>
            <div className="mt-1 font-mono text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
              {activeTotalUnits} unid. · {activeTotalPersonnel} pax ({stagingCount} en ACV)
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-slate-500 dark:text-slate-400">Alcance de Control (3–7)</div>
            <div
              className={`mt-1 font-bold ${
                spanAlerts.some((a) => a.spanStatus === 'overload')
                  ? 'text-red-600 dark:text-red-400'
                  : spanAlerts.length > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {spanAlerts.length === 0
                ? 'Óptimo (≤ 5 por jefe)'
                : `${spanAlerts.length} div. requiere dividir`}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-slate-500 dark:text-slate-400">Protocolo LACES</div>
            <div className="mt-1 font-mono text-sm font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {lacesDoneCount}/5 verificado
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 1: SCI-201 + PAI + LACES + COMMAND TRANSFER */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <article className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-sky-600" aria-hidden="true" />
              Formulario SCI-201 (Primeros 15 Minutos) y PAI
            </h3>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800 text-xs">
              <button
                type="button"
                onClick={() => updateSci((p) => ({ ...p, commandMode: 'mando_unico' }))}
                className={`rounded-md px-2.5 py-1 font-semibold ${
                  sci.commandMode === 'mando_unico'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Mando Único
              </button>
              <button
                type="button"
                onClick={() => updateSci((p) => ({ ...p, commandMode: 'comando_unificado' }))}
                className={`rounded-md px-2.5 py-1 font-semibold ${
                  sci.commandMode === 'comando_unificado'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Comando Unificado
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="block sm:col-span-2">
              <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nombre del Incidente
              </span>
              <input
                type="text"
                value={sci.incidentName}
                onChange={(e) => updateSci((p) => ({ ...p, incidentName: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950 min-h-[38px]"
              />
            </label>
            <label className="block">
              <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Sector / Cuadrante CONAF-CORMA
              </span>
              <input
                type="text"
                value={`${sci.sector} · ${sci.gridCode}`}
                onChange={(e) => {
                  const [sec, grid] = e.target.value.split('·').map((s) => s.trim());
                  updateSci((p) => ({
                    ...p,
                    sector: sec || p.sector,
                    gridCode: grid || p.gridCode,
                  }));
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950 min-h-[38px]"
              />
            </label>
            <label className="block">
              <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Periodo Operacional PAI
              </span>
              <input
                type="text"
                value={sci.operationalPeriod}
                onChange={(e) => updateSci((p) => ({ ...p, operationalPeriod: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono dark:border-slate-700 dark:bg-slate-950 min-h-[38px]"
              />
            </label>

            <label className="block">
              <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Puesto de Comando Activo (PC)
              </span>
              <select
                value={sci.activePcFacilityId}
                onChange={(e) => updateSci((p) => ({ ...p, activePcFacilityId: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950 min-h-[38px]"
              >
                {pcFacilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.code} · {f.name} ({f.elevationM}m)
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Área de Espera Activa (ACV / Staging)
              </span>
              <select
                value={sci.activeAcvFacilityId}
                onChange={(e) => updateSci((p) => ({ ...p, activeAcvFacilityId: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950 min-h-[38px]"
              >
                {acvFacilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.code} · {f.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="space-y-2 text-xs">
            <div className="font-semibold text-slate-800 dark:text-slate-200">
              Objetivos del Plan de Acción del Incidente (PAI):
            </div>
            {sci.objectives.map((obj, idx) => (
              <input
                key={idx}
                type="text"
                value={obj}
                onChange={(e) => {
                  const val = e.target.value;
                  updateSci((p) => ({
                    ...p,
                    objectives: p.objectives.map((item, i) => (i === idx ? val : item)),
                  }));
                }}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950 min-h-[36px]"
              />
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="block">
              <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Rutas de Escape Definidas
              </span>
              <input
                type="text"
                value={sci.escapeRouteNote}
                onChange={(e) => updateSci((p) => ({ ...p, escapeRouteNote: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950 min-h-[36px]"
              />
            </label>
            <label className="block">
              <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Zona de Seguridad del Personal
              </span>
              <input
                type="text"
                value={sci.safetyZoneNote}
                onChange={(e) => updateSci((p) => ({ ...p, safetyZoneNote: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950 min-h-[36px]"
              />
            </label>
          </div>

          {/* LACES & Safety Officer Stop */}
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 dark:border-amber-900/60 dark:bg-amber-950/30 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-amber-950 dark:text-amber-100 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                Protocolo de Seguridad LACES (Oficial de Seguridad: {sci.safetyOfficer})
              </span>
              <button
                type="button"
                onClick={() => updateSci((p) => ({ ...p, safetyStopActive: !p.safetyStopActive }))}
                className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  sci.safetyStopActive
                    ? 'bg-red-700 text-white'
                    : 'border border-red-300 bg-white text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300'
                }`}
              >
                {sci.safetyStopActive ? 'Detención Activa' : 'Ordenar Detención Segura'}
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
              {(
                [
                  ['lookouts', 'L · Vigías'],
                  ['anchorPoint', 'A · Punto Anclaje'],
                  ['communications', 'C · Canal VHF'],
                  ['escapeRoutes', 'E · Rutas Escape'],
                  ['safetyZones', 'S · Zona Segura'],
                ] as const
              ).map(([key, label]) => {
                const checked = sci.lacesChecked[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      updateSci((p) => ({
                        ...p,
                        lacesChecked: { ...p.lacesChecked, [key]: !p.lacesChecked[key] },
                      }))
                    }
                    className={`rounded-md border px-2 py-1.5 font-semibold text-left flex items-center gap-1.5 ${
                      checked
                        ? 'border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                        : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${checked ? 'text-emerald-600' : 'text-slate-300'}`} />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </article>

        {/* Right: Transferencia Formal de Mando + Historial */}
        <article className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4 text-orange-600" aria-hidden="true" />
              Transferencia Formal de Mando
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Regla SCI: el primer respondedor mantiene el mando hasta traspaso cara a cara o por radio con resumen de
              situación.
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950 space-y-1">
            <div className="text-slate-500 dark:text-slate-400">Comandante del Incidente Actual (CI):</div>
            <div className="font-bold text-sm text-slate-900 dark:text-white">{sci.incidentCommander}</div>
            <div className="text-slate-600 dark:text-slate-300">{sci.icAgency}</div>
          </div>

          <form onSubmit={handleTransferCommand} className="space-y-2.5 text-xs">
            <label className="block">
              <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nuevo Comandante / Entidad Receptora
              </span>
              <input
                type="text"
                required
                placeholder="Ej. Comandante Bomberos Tomé / Jefe Brigada CONAF"
                value={toCommander}
                onChange={(e) => setToCommander(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950 min-h-[36px]"
              />
            </label>
            <label className="block">
              <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Institución / Comando</span>
              <input
                type="text"
                value={toAgency}
                onChange={(e) => setToAgency(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950 min-h-[36px]"
              />
            </label>
            <label className="block">
              <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Resumen entregado en relevo (briefing)
              </span>
              <input
                type="text"
                placeholder="Ej. Flanco norte contenido, agua garantizada en Estanque APR..."
                value={transferSummary}
                onChange={(e) => setTransferSummary(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950 min-h-[36px]"
              />
            </label>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-orange-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-orange-700 min-h-[38px]"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Registrar Transferencia de Mando
            </button>
          </form>

          <div className="border-t border-slate-100 pt-3 dark:border-slate-800 space-y-2">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Historial de Relevo ({sci.transfers.length})
            </div>
            <div className="max-h-44 overflow-y-auto space-y-2 pr-1">
              {sci.transfers.map((tr) => (
                <div
                  key={tr.id}
                  className="rounded-lg border border-slate-200 p-2.5 text-[11px] dark:border-slate-800 space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2 font-mono font-bold text-slate-700 dark:text-slate-200">
                    <span>{tr.time} hrs</span>
                    <span className="text-orange-700 dark:text-orange-400">
                      {tr.mode === 'comando_unificado' ? 'Comando Unificado' : 'Mando Único'}
                    </span>
                  </div>
                  <div className="text-slate-800 dark:text-slate-100 font-semibold">
                    {tr.fromCommander} → {tr.toCommander}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">{tr.summary}</div>
                </div>
              ))}
            </div>
          </div>
        </article>
      </div>

      {/* SECTION 2: ORGANIGRAMA SCI DINÁMICO Y ALCANCE DE CONTROL */}
      <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="h-4 w-4 text-sky-600" aria-hidden="true" />
              Organigrama SCI Dinámico · Monitor de Alcance de Control (3–7 Unidades)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Si un jefe de División o Grupo supera las 5 unidades asignadas aparece alerta preventiva; sobre 7 se exige
              desdoblar la división.
            </p>
          </div>
          {spanAlerts.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
              Alerta Alcance de Control en {spanAlerts.map((d) => d.shortLabel).join(', ')}
            </span>
          )}
        </div>

        {/* Staff de Comando + Secciones */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg border border-slate-300 bg-slate-900 text-white p-3 dark:border-sky-700 dark:bg-sky-950/60 space-y-1">
            <div className="text-[11px] font-semibold text-sky-300 uppercase">Comandante Incidente (CI / CU)</div>
            <input
              type="text"
              value={sci.incidentCommander}
              onChange={(e) => updateSci((p) => ({ ...p, incidentCommander: e.target.value }))}
              className="w-full rounded bg-slate-800/80 px-2 py-1 text-xs font-bold text-white border border-slate-700"
            />
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950 space-y-1">
            <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 uppercase">
              Oficial de Seguridad (SO)
            </div>
            <input
              type="text"
              value={sci.safetyOfficer}
              onChange={(e) => updateSci((p) => ({ ...p, safetyOfficer: e.target.value }))}
              className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950 space-y-1">
            <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 uppercase">
              Oficial Enlace (LO) · CONAF/COGRID
            </div>
            <input
              type="text"
              value={sci.liaisonOfficer}
              onChange={(e) => updateSci((p) => ({ ...p, liaisonOfficer: e.target.value }))}
              className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950 space-y-1">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase">
              Secciones (Op · Plan · Log)
            </div>
            <input
              type="text"
              value={sci.opsChief}
              onChange={(e) => updateSci((p) => ({ ...p, opsChief: e.target.value }))}
              className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
        </div>

        {/* Divisiones Geográficas y Grupos Funcionales + ACV */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3 text-xs">
          {divisionLoad.map((div) => (
            <div
              key={div.id}
              className={`rounded-lg border p-3 space-y-2 ${
                div.spanStatus === 'overload'
                  ? 'border-red-400 bg-red-50/70 dark:border-red-800 dark:bg-red-950/35'
                  : div.spanStatus === 'warning'
                    ? 'border-amber-400 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/35'
                    : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">{div.shortLabel}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{div.supervisorRole}</div>
                </div>
                <span
                  className={`font-mono text-xs font-extrabold tabular-nums px-1.5 py-0.5 rounded ${
                    div.spanStatus === 'overload'
                      ? 'bg-red-600 text-white'
                      : div.spanStatus === 'warning'
                        ? 'bg-amber-500 text-white'
                        : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {div.count} unid.
                </span>
              </div>
              <div className="text-[11px] font-mono text-violet-700 dark:text-violet-400">{div.vhfChannel}</div>
              {div.spanStatus === 'overload' && (
                <div className="text-[11px] font-bold text-red-700 dark:text-red-300">
                  Excede alcance (&gt;7). Crear División Charlie.
                </div>
              )}
              {div.spanStatus === 'warning' && (
                <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  Alcance límite (6–7). Preparar desdoble.
                </div>
              )}
              <div className="space-y-1 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                {div.resources.length === 0 ? (
                  <div className="text-[11px] text-slate-400 italic">Sin unidades asignadas</div>
                ) : (
                  div.resources.map((r) => (
                    <div key={r.id} className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate">
                      • {r.unitName} ({r.personnelCount})
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      </article>

      {/* SECTION 3: SCI-211 CONTROL DE RECURSOS Y ÁREA DE ESPERA (ACV) */}
      <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Truck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            Control de Recursos SCI-211 (Check-In, Área de Espera ACV y Asignación)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Todo refuerzo que llega a Menque o Dichato debe registrarse en ACV antes de ingresar a caminos estrechos.
          </p>
        </div>

        <form
          onSubmit={handleAddResource}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60 text-xs items-end"
        >
          <label className="block">
            <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Unidad / Recurso</span>
            <input
              type="text"
              required
              placeholder="Ej. B-2 Bellavista / Aljibe"
              value={resUnit}
              onChange={(e) => setResUnit(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900 min-h-[36px]"
            />
          </label>
          <label className="block">
            <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Institución</span>
            <select
              value={resAgency}
              onChange={(e) => setResAgency(e.target.value as SciResourceEntry['agency'])}
              className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900 min-h-[36px]"
            >
              {AGENCY_OPTIONS.map((ag) => (
                <option key={ag} value={ag}>
                  {ag}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Tipo / Capacidad</span>
            <input
              type="text"
              value={resType}
              onChange={(e) => setResType(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900 min-h-[36px]"
            />
          </label>
          <label className="block">
            <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Destino Inicial</span>
            <select
              value={resDivision}
              onChange={(e) => setResDivision(e.target.value as SciDivisionId)}
              className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900 min-h-[36px]"
            >
              {SCI_DIVISIONS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.shortLabel}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="block">
              <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Pax</span>
              <input
                type="number"
                min={1}
                max={40}
                value={resPersonnel}
                onChange={(e) => setResPersonnel(Number(e.target.value))}
                className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900 min-h-[36px]"
              />
            </label>
            <label className="block">
              <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">VHF</span>
              <input
                type="text"
                value={resVhf}
                onChange={(e) => setResVhf(e.target.value)}
                className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900 min-h-[36px]"
              />
            </label>
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 min-h-[36px]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Check-In SCI-211
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2 pr-3 font-semibold">Hora</th>
                <th className="py-2 pr-3 font-semibold">Unidad / Recurso</th>
                <th className="py-2 pr-3 font-semibold">Institución</th>
                <th className="py-2 pr-3 font-semibold text-right">Pax</th>
                <th className="py-2 pr-3 font-semibold">División / Grupo</th>
                <th className="py-2 pr-3 font-semibold">Estado</th>
                <th className="py-2 pr-3 font-semibold">VHF</th>
                <th className="py-2 font-semibold text-right print:hidden">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sci.resources.map((res) => (
                <tr key={res.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-500">{res.checkInTime}</td>
                  <td className="py-2.5 pr-3">
                    <div className="font-semibold text-slate-900 dark:text-white">{res.unitName}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{res.resourceType}</div>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-300">{res.agency}</td>
                  <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums">{res.personnelCount}</td>
                  <td className="py-2.5 pr-3">
                    <select
                      value={res.divisionId}
                      onChange={(e) => {
                        const nextDiv = e.target.value as SciDivisionId;
                        handleUpdateResource(res.id, {
                          divisionId: nextDiv,
                          status: nextDiv === 'acv_espera' ? 'acv_espera' : 'asignado',
                        });
                      }}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-950"
                    >
                      {SCI_DIVISIONS.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.shortLabel}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2.5 pr-3">
                    <select
                      value={res.status}
                      onChange={(e) =>
                        handleUpdateResource(res.id, { status: e.target.value as SciResourceStatus })
                      }
                      className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${STATUS_BADGE[res.status].cls}`}
                    >
                      {Object.entries(STATUS_BADGE).map(([k, meta]) => (
                        <option key={k} value={k}>
                          {meta.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-violet-700 dark:text-violet-400">
                    {res.vhfChannel}
                  </td>
                  <td className="py-2.5 text-right print:hidden">
                    <button
                      type="button"
                      onClick={() => handleRemoveResource(res.id)}
                      aria-label={`Eliminar ${res.unitName}`}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>

      {/* SECTION 4: SCI-205 PLAN DE COMUNICACIONES (TERMINOLOGÍA COMÚN) */}
      <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Radio className="h-4 w-4 text-violet-600" aria-hidden="true" />
          Plan de Comunicaciones SCI-205 · Terminología Clara Multi-Agencia
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Regla SCI: al trabajar en Comando Unificado (Bomberos, CONAF, Carabineros, Armada y Municipio) se debe usar{' '}
          <strong>lenguaje claro</strong> sin claves internas ambiguas y separar tráfico por canal funcional.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <div className="font-mono font-extrabold text-red-700 dark:text-red-400">154.350 MHz</div>
            <div className="font-bold text-slate-900 dark:text-white mt-0.5">Canal Comando / PCU</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Comandante Incidente, Central 132, Jefes de División y Relevos de Mando.
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <div className="font-mono font-extrabold text-orange-700 dark:text-orange-400">151.625 MHz</div>
            <div className="font-bold text-slate-900 dark:text-white mt-0.5">Canal Táctico 1 · Div. Alfa / ACV</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Combate directo en frente norte, brigadas CONAF y despacho desde Área de Espera.
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <div className="font-mono font-extrabold text-violet-700 dark:text-violet-400">146.520 MHz</div>
            <div className="font-bold text-slate-900 dark:text-white mt-0.5">Canal Táctico 2 · Menque / JJ.VV.</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Enlace Brigada Rural Menque, evacuación de viviendas y vecinos vulnerables.
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <div className="font-mono font-extrabold text-sky-700 dark:text-sky-400">462.5625 / 156.800</div>
            <div className="font-bold text-slate-900 dark:text-white mt-0.5">Logística APR y Banda Marina Ch 16</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Noria de aljibes/estanques APR (UHF) y coordinación costera Capitanía de Puerto.
            </div>
          </div>
        </div>
      </article>
    </div>
  );
};
