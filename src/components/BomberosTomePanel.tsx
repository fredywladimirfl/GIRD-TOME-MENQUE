import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckSquare,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Flame,
  Mail,
  MapPin,
  Plus,
  Printer,
  Radio,
  RotateCcw,
  ShieldAlert,
  Siren,
  Square,
  Trash2,
  Truck,
  Users,
} from 'lucide-react';
import {
  BOMBEROS_TOME_DOC_META,
  CONAF_CORMA_BOMBEROS_2024,
  CONAF_SENAPRED_BOMBEROS_2025,
  HIGH_RISK_COMMUNES_MINVU,
  LEY_21364_FRAMEWORK,
  SEASON_2026_2027_DIAGNOSIS,
  TOME_DISPATCH_RULES_2026,
  TOME_PC_AND_PRIORITY_RULES,
  type DispatchRuleCard,
} from '../data/bomberosTomeProtocol';
import { CRITICAL_INFRA } from '../data/tomeMenqueGeoJson';
import type { PcuLogEntry } from '../types/gird';
import { SciCommandModule } from './SciCommandModule';
import type { DashboardTargetView } from './SummaryDashboardPanel';

interface BomberosTomePanelProps {
  onNavigate: (view: DashboardTargetView) => void;
}

type ProtocolSubTab = 'diagnostico' | 'despacho_sci' | 'sci_operativo' | 'protocolos_sae';

const OBAC_CHECKLIST_STORAGE_KEY = 'gird_tome_obac_checklist_v1';
const PCU_LOG_STORAGE_KEY = 'gird_tome_pcu_log_v1';

const PCU_COMPANY_OPTIONS = [
  'CG · Cuartel General',
  '1ª Cía · Tomé Centro',
  '2ª Cía · Bellavista',
  '4ª Cía · Tomé Alto',
  '5ª Cía · Menque',
  '6ª Cía · Dichato',
  '7ª Cía · California',
  '8ª Cía · Rafael',
  'X-4 · Puesto Comando',
  'CONAF · Brigada / Aljibe',
];

const PCU_STATUS_META: Record<PcuLogEntry['status'], { label: string; badgeClass: string }> = {
  en_ruta: {
    label: 'En ruta',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
  },
  en_escena: {
    label: 'En escena',
    badgeClass: 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200',
  },
  abasteciendo: {
    label: 'Abasteciendo',
    badgeClass: 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200',
  },
  retirada: {
    label: 'Retirada',
    badgeClass: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
};

function currentHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

const SAE_SECTORS = [
  { commune: 'Tomé', sector: 'Menque y Menque Bajo' },
  { commune: 'Tomé', sector: 'Punta de Parra – Coroney' },
  { commune: 'Tomé', sector: 'Dichato y Pingueral' },
  { commune: 'Tomé', sector: 'Cocholguín y Colomines' },
  { commune: 'Tomé', sector: 'Rafael y sectores rurales' },
  { commune: 'Tomé', sector: 'Radio Urbano Tomé Alto' },
];

export const BomberosTomePanel: React.FC<BomberosTomePanelProps> = ({ onNavigate }) => {
  const [subTab, setSubTab] = useState<ProtocolSubTab>('diagnostico');
  const [showPdfPreview, setShowPdfPreview] = useState(false);
  const [rankingFilter, setRankingFilter] = useState<'nacional' | 'biobio'>('nacional');
  const [selectedDispatchId, setSelectedDispatchId] = useState<DispatchRuleCard['id']>('alarma_forestal');
  const [saeSectorIdx, setSaeSectorIdx] = useState(0);
  const [copiedSaeIdx, setCopiedSaeIdx] = useState<number | null>(null);

  const [checkedObac, setCheckedObac] = useState<boolean[]>(() => {
    try {
      const raw = localStorage.getItem(OBAC_CHECKLIST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length === TOME_PC_AND_PRIORITY_RULES.obacObligations.length) {
          return parsed.map(Boolean);
        }
      }
    } catch {
      // Ignore storage error
    }
    return TOME_PC_AND_PRIORITY_RULES.obacObligations.map(() => false);
  });

  // Bitácora PCU state
  const [pcuEntries, setPcuEntries] = useState<PcuLogEntry[]>(() => {
    try {
      const raw = localStorage.getItem(PCU_LOG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });
  const [pcuIncident, setPcuIncident] = useState('Alarma Forestal 10-2 · IUF Menque');
  const [pcuGridCode, setPcuGridCode] = useState('D-03');
  const [pcuCompany, setPcuCompany] = useState(PCU_COMPANY_OPTIONS[4]);
  const [pcuDispatchTime, setPcuDispatchTime] = useState(() => currentHHMM());
  const [pcuDepartTime, setPcuDepartTime] = useState('');
  const [pcuArrivalTime, setPcuArrivalTime] = useState('');
  const [pcuPersonnel, setPcuPersonnel] = useState(6);
  const [pcuWaterLiters, setPcuWaterLiters] = useState(3500);
  const [pcuStatus, setPcuStatus] = useState<PcuLogEntry['status']>('en_ruta');
  const [pcuNotes, setPcuNotes] = useState('');
  const [copiedPcu, setCopiedPcu] = useState(false);

  const persistPcuEntries = (next: PcuLogEntry[]) => {
    setPcuEntries(next);
    try {
      localStorage.setItem(PCU_LOG_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  };

  const handleAddPcuEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pcuIncident.trim()) return;
    const entry: PcuLogEntry = {
      id: `pcu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      incidentName: pcuIncident.trim(),
      gridCode: pcuGridCode.trim().toUpperCase() || 'SIN-CUAD',
      companyCode: pcuCompany,
      dispatchTime: pcuDispatchTime || currentHHMM(),
      departTime: pcuDepartTime.trim(),
      arrivalTime: pcuArrivalTime.trim(),
      personnelCount: Math.max(1, Number(pcuPersonnel) || 1),
      waterLiters: Math.max(0, Number(pcuWaterLiters) || 0),
      status: pcuStatus,
      notes: pcuNotes.trim(),
      createdAt: new Date().toISOString(),
    };
    persistPcuEntries([entry, ...pcuEntries]);
    setPcuNotes('');
    setPcuDispatchTime(currentHHMM());
  };

  const handleUpdatePcuStatus = (id: string, nextStatus: PcuLogEntry['status']) => {
    persistPcuEntries(
      pcuEntries.map((item) => {
        if (item.id !== id) return item;
        const arrivalAuto =
          nextStatus === 'en_escena' && !item.arrivalTime ? currentHHMM() : item.arrivalTime;
        return { ...item, status: nextStatus, arrivalTime: arrivalAuto };
      })
    );
  };

  const handleDeletePcuEntry = (id: string) => {
    persistPcuEntries(pcuEntries.filter((item) => item.id !== id));
  };

  const pcuTotals = useMemo(() => {
    const active = pcuEntries.filter((e) => e.status !== 'retirada');
    return {
      activeUnits: active.length,
      totalPersonnel: active.reduce((sum, e) => sum + e.personnelCount, 0),
      totalWaterLiters: pcuEntries.reduce((sum, e) => sum + e.waterLiters, 0),
    };
  }, [pcuEntries]);

  const handleCopyPcuLog = async () => {
    if (!pcuEntries.length) return;
    const text = [
      `BITÁCORA COMANDO UNIFICADO (PCU) · CUERPO DE BOMBEROS DE TOMÉ`,
      `Activos: ${pcuTotals.activeUnits} carros · Personal en escena/ruta: ${pcuTotals.totalPersonnel} · Agua acumulada: ${pcuTotals.totalWaterLiters.toLocaleString('es-CL')} L`,
      `---`,
      ...pcuEntries.map(
        (e) =>
          `[${e.gridCode}] ${e.companyCode} | ${e.incidentName} | Desp: ${e.dispatchTime || '—'} Sal: ${
            e.departTime || '—'
          } Lleg: ${e.arrivalTime || '—'} | ${e.personnelCount} bomb. | ${e.waterLiters.toLocaleString(
            'es-CL'
          )} L | ${PCU_STATUS_META[e.status].label}${e.notes ? ` · ${e.notes}` : ''}`
      ),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPcu(true);
      setTimeout(() => setCopiedPcu(false), 1800);
    } catch {
      // Clipboard fallback not critical
    }
  };

  const toggleObacItem = (idx: number) => {
    setCheckedObac((prev) => {
      const next = prev.map((val, i) => (i === idx ? !val : val));
      try {
        localStorage.setItem(OBAC_CHECKLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const resetObacChecklist = () => {
    const empty = TOME_PC_AND_PRIORITY_RULES.obacObligations.map(() => false);
    setCheckedObac(empty);
    try {
      localStorage.setItem(OBAC_CHECKLIST_STORAGE_KEY, JSON.stringify(empty));
    } catch {
      // Ignore storage error
    }
  };

  const filteredRanking = useMemo(() => {
    if (rankingFilter === 'biobio') {
      return HIGH_RISK_COMMUNES_MINVU.filter((c) => c.isBiobio);
    }
    return HIGH_RISK_COMMUNES_MINVU;
  }, [rankingFilter]);

  const maxHectares = HIGH_RISK_COMMUNES_MINVU[0]?.hectares || 13336.8;

  const selectedDispatch = useMemo(
    () =>
      TOME_DISPATCH_RULES_2026.find((d) => d.id === selectedDispatchId) || TOME_DISPATCH_RULES_2026[0],
    [selectedDispatchId]
  );

  const completedObacCount = checkedObac.filter(Boolean).length;
  const activeSaeTarget = SAE_SECTORS[saeSectorIdx] || SAE_SECTORS[0];

  const handleCopySae = async (idx: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSaeIdx(idx);
      setTimeout(() => setCopiedSaeIdx(null), 1800);
    } catch {
      // Clipboard fallback not critical
    }
  };

  return (
    <section className="space-y-6" aria-label="Comandancia Cuerpo de Bomberos de Tomé">
      {/* Institutional Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-400">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{BOMBEROS_TOME_DOC_META.institution}</span>
              <span aria-hidden="true">·</span>
              <span>Fundado {BOMBEROS_TOME_DOC_META.foundedDate}</span>
            </div>
            <h1 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
              {BOMBEROS_TOME_DOC_META.meetingTitle} · Operación Forestal 2026–2027
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              {BOMBEROS_TOME_DOC_META.emails.map((email) => (
                <a
                  key={email}
                  href={`mailto:${email}`}
                  className="inline-flex items-center gap-1 hover:text-sky-700 dark:hover:text-sky-400"
                >
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  {email}
                </a>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPdfPreview((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 min-h-[40px] whitespace-nowrap"
            >
              {showPdfPreview ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
              {showPdfPreview ? 'Ocultar PDF Original' : 'Ver PDF Original'}
            </button>

            <a
              href={BOMBEROS_TOME_DOC_META.pdfPath}
              download="Comandancia_Bomberos_Tome_24Nov2026.pdf"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 min-h-[40px] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Descargar PDF
            </a>

            <button
              type="button"
              onClick={() => onNavigate('mapa')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 min-h-[40px] whitespace-nowrap"
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              Mapa de Calor IUF y Viento
            </button>
          </div>
        </div>

        {/* Collapsible PDF Viewer */}
        {showPdfPreview && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <FileText className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                Documento oficial Comandancia Tomé (24 Noviembre 2026 · 8 páginas)
              </span>
              <a
                href={BOMBEROS_TOME_DOC_META.pdfPath}
                download="Comandancia_Bomberos_Tome_24Nov2026.pdf"
                className="font-semibold text-sky-700 hover:underline dark:text-sky-400"
              >
                Guardar copia local
              </a>
            </div>
            <iframe
              src={BOMBEROS_TOME_DOC_META.pdfPath}
              title="Presentación Reunión de Capitanes Cuerpo de Bomberos de Tomé 24 de Noviembre de 2026"
              className="w-full h-[540px] rounded-md border border-slate-200 bg-white dark:border-slate-800"
            />
          </div>
        )}

        {/* Sub-navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800" role="tablist" aria-label="Secciones de pauta Comandancia Tomé">
          {(
            [
              { id: 'diagnostico', label: '1. Diagnóstico Biobío & Tomé (2026–2027)' },
              { id: 'despacho_sci', label: '2. Pauta Despacho 10-2 / Alarma Forestal y PCU' },
              { id: 'sci_operativo', label: '3. Tablero SCI (SCI-201 · Organigrama · SCI-211)' },
              { id: 'protocolos_sae', label: '4. Protocolos Ley 21.364 y SAE' },
            ] as const
          ).map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(tab.id)}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors min-h-[40px] whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-sky-600'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: DIAGNÓSTICO BIOBÍO & TOMÉ 2026-2027 */}
      {subTab === 'diagnostico' && (
        <div className="space-y-6">
          {/* 4-Card Numeric KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <article className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Incendios Forestales Biobío (2002–2025)
              </div>
              <div className="mt-1.5 font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {SEASON_2026_2027_DIAGNOSIS.biobioTotalFires2002_2025.toLocaleString('es-CL')}
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {SEASON_2026_2027_DIAGNOSIS.biobioTopCommunesCount}
              </p>
            </article>

            <article className="rounded-xl border border-orange-200 bg-orange-50/60 p-4 dark:border-orange-900/60 dark:bg-orange-950/30">
              <div className="text-xs font-medium text-orange-800 dark:text-orange-300">
                Ocurrencia Nacional · Comuna de Tomé
              </div>
              <div className="mt-1.5 font-display text-2xl font-extrabold text-orange-900 dark:text-orange-200">
                3° Lugar Nacional
              </div>
              <p className="mt-1 text-xs text-orange-800/90 dark:text-orange-300/90">
                {SEASON_2026_2027_DIAGNOSIS.tomeNationalRankOccurrence}
              </p>
            </article>

            <article className="rounded-xl border border-red-200 bg-red-50/60 p-4 dark:border-red-900/60 dark:bg-red-950/30">
              <div className="text-xs font-medium text-red-800 dark:text-red-300">
                Superficie Riesgo Muy Alto IUF · Tomé (MINVU)
              </div>
              <div className="mt-1.5 font-mono text-2xl font-extrabold text-red-900 dark:text-red-200 tabular-nums">
                {SEASON_2026_2027_DIAGNOSIS.tomeVeryHighRiskHa.toLocaleString('es-CL', {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })}{' '}
                ha
              </div>
              <p className="mt-1 text-xs text-red-800/90 dark:text-red-300/90">
                4° lugar nacional entre {SEASON_2026_2027_DIAGNOSIS.minvuCommunesOver1000Ha} comunas &gt; 1.000 ha
              </p>
            </article>

            <article className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Prioridad Nacional SENAPRED 2026–2027
              </div>
              <div className="mt-1.5 font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {SEASON_2026_2027_DIAGNOSIS.senapredPriorityCommunes} comunas
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Tomé bajo seguimiento prioritario y reforzamiento de despacho forestal
              </p>
            </article>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Ranking Nacional MINVU Table */}
            <article className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Flame className="h-4 w-4 text-orange-600 shrink-0" aria-hidden="true" />
                    Ranking MINVU · Superficie Urbana-Forestal en Riesgo Muy Alto
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    7 de las 10 comunas más expuestas de Chile pertenecen a la Región del Biobío
                  </p>
                </div>

                <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800" role="group" aria-label="Filtrar ranking MINVU">
                  <button
                    type="button"
                    onClick={() => setRankingFilter('nacional')}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      rankingFilter === 'nacional'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                    }`}
                  >
                    Top 10 Nacional
                  </button>
                  <button
                    type="button"
                    onClick={() => setRankingFilter('biobio')}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      rankingFilter === 'biobio'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                    }`}
                  >
                    Solo Biobío (7)
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-2 pr-3 font-semibold">#</th>
                      <th className="py-2 pr-3 font-semibold">Comuna</th>
                      <th className="py-2 pr-3 font-semibold">Región</th>
                      <th className="py-2 pr-3 font-semibold text-right">Riesgo Muy Alto</th>
                      <th className="py-2 font-semibold w-36 hidden sm:table-cell">Proporción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredRanking.map((row) => {
                      const pct = Math.max(8, Math.round((row.hectares / maxHectares) * 100));
                      return (
                        <tr
                          key={row.commune}
                          className={
                            row.isTome
                              ? 'bg-orange-50/80 font-semibold dark:bg-orange-950/35'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }
                        >
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {row.rank}°
                          </td>
                          <td className="py-2.5 pr-3 text-slate-900 dark:text-white">
                            <span>{row.commune}</span>
                            {row.isTome && (
                              <span className="block text-[11px] font-semibold text-orange-700 dark:text-orange-400">
                                {row.note}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">{row.region}</td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                            {row.hectares.toLocaleString('es-CL', {
                              minimumFractionDigits: 1,
                              maximumFractionDigits: 1,
                            })}{' '}
                            ha
                          </td>
                          <td className="py-2.5 hidden sm:table-cell">
                            <div className="h-2 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full rounded-sm ${
                                  row.isTome ? 'bg-orange-600' : row.isBiobio ? 'bg-sky-600' : 'bg-slate-400'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </article>

            {/* El Niño Causal Chain & Operational Consequences */}
            <article className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                  Escenario Climático 2026–2027 (Fenómeno del Niño → IUF)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Secuencia estacional de acumulación y secado rápido de combustible fino
                </p>
              </div>

              <div className="space-y-3">
                {SEASON_2026_2027_DIAGNOSIS.elNinoChain.map((step, idx) => (
                  <div
                    key={step.trigger}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="font-bold text-slate-900 dark:text-white">
                      <span className="font-mono text-orange-700 dark:text-orange-400 mr-1.5">
                        0{idx + 1}.
                      </span>
                      {step.trigger}
                    </div>
                    <div className="text-slate-600 dark:text-slate-300">
                      <span className="font-semibold">Efecto:</span> {step.effect}
                    </div>
                    <div className="text-slate-700 dark:text-slate-200">
                      <span className="font-semibold">Impacto IUF:</span> {step.consequence}
                    </div>
                  </div>
                ))}
              </div>

              <div className="border-t border-slate-100 pt-3 dark:border-slate-800 space-y-2">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  Consecuencias Operacionales en Tomé y Menque
                </h3>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                  {SEASON_2026_2027_DIAGNOSIS.operationalConsequences.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </article>
          </div>
        </div>
      )}

      {/* TAB 2: PAUTA DESPACHO 10-2 / ALARMA FORESTAL Y PCU */}
      {subTab === 'despacho_sci' && (
        <div className="space-y-6">
          {/* Interactive Dispatch Selector */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <article className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Truck className="h-4 w-4 text-red-600 shrink-0" aria-hidden="true" />
                  Pauta de Despacho Forestal · Cuerpo de Bomberos de Tomé
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Seleccione el tipo de clave o sector para revisar dotación inicial, apoyo y mando X-4
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {TOME_DISPATCH_RULES_2026.map((rule) => {
                  const active = rule.id === selectedDispatch.id;
                  return (
                    <button
                      key={rule.id}
                      type="button"
                      onClick={() => setSelectedDispatchId(rule.id)}
                      className={`rounded-lg border px-3 py-2.5 text-left transition-colors min-h-[56px] ${
                        active
                          ? 'border-red-600 bg-red-50 text-red-950 dark:border-red-500 dark:bg-red-950/40 dark:text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                      }`}
                    >
                      <div className="font-mono text-xs font-extrabold">{rule.code}</div>
                      <div className="text-[11px] font-medium truncate mt-0.5">{rule.sector}</div>
                    </button>
                  );
                })}
              </div>

              {/* Selected Dispatch Card Detail */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {selectedDispatch.title}
                  </h3>
                  <span className="font-mono text-xs font-bold text-red-700 dark:text-red-400">
                    {selectedDispatch.code}
                  </span>
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">Despacho inicial:</div>
                  <ul className="space-y-1 list-disc pl-4 text-slate-700 dark:text-slate-300">
                    {selectedDispatch.initialDispatch.map((unit) => (
                      <li key={unit}>{unit}</li>
                    ))}
                  </ul>
                </div>

                <div className="border-t border-slate-200 pt-2.5 text-xs dark:border-slate-800 space-y-1">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">Apoyo y regla hídrica:</div>
                  <p className="text-slate-700 dark:text-slate-300">{selectedDispatch.supportRequest}</p>
                </div>

                <div className="border-t border-slate-200 pt-2.5 text-xs dark:border-slate-800 space-y-1">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    Criterio operacional / Puesto de Comando:
                  </div>
                  <p className="text-slate-700 dark:text-slate-300">{selectedDispatch.pcNote}</p>
                </div>
              </div>
            </article>

            {/* Combat Priorities */}
            <article className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Siren className="h-4 w-4 text-orange-600 shrink-0" aria-hidden="true" />
                  Prioridades Jerárquicas de Combate
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Orden estricto para toma de decisiones del OBAC y Comando Unificado
                </p>
              </div>

              <div className="space-y-3">
                {TOME_PC_AND_PRIORITY_RULES.combatPriorities.map((prio) => (
                  <div
                    key={prio.order}
                    className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <span className="font-mono text-lg font-extrabold text-red-700 dark:text-red-400 tabular-nums shrink-0 leading-none pt-0.5">
                      0{prio.order}
                    </span>
                    <div className="space-y-0.5">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">{prio.title}</div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{prio.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </div>

          {/* Interactive OBAC / CU / PAI Checklist */}
          <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Radio className="h-4 w-4 text-sky-600 shrink-0" aria-hidden="true" />
                  Lista de Verificación OBAC · Comando Unificado (CU) y PAI
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Obligaciones operacionales de la primera unidad en escena y Central de Bomberos Tomé
                </p>
              </div>

              <div className="flex items-center gap-3">
                <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                  {completedObacCount} / {TOME_PC_AND_PRIORITY_RULES.obacObligations.length} cumplidas
                </span>
                <button
                  type="button"
                  onClick={resetObacChecklist}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 min-h-[34px]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reiniciar
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {TOME_PC_AND_PRIORITY_RULES.obacObligations.map((item, idx) => {
                const done = Boolean(checkedObac[idx]);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleObacItem(idx)}
                    aria-pressed={done}
                    className="w-full py-3 flex items-start gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 rounded-lg transition-colors"
                  >
                    {done ? (
                      <CheckSquare className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <Square className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <span
                      className={`text-xs leading-relaxed ${
                        done
                          ? 'text-slate-500 line-through dark:text-slate-400'
                          : 'text-slate-800 dark:text-slate-200 font-medium'
                      }`}
                    >
                      {item}
                    </span>
                  </button>
                );
              })}
            </div>
          </article>

          {/* Bitácora de Comando Unificado (PCU) y Despacho de Carros */}
          <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Clock className="h-4 w-4 text-red-600 shrink-0" aria-hidden="true" />
                  Bitácora de Comando Unificado (PCU) y Despacho de Carros
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Registro operacional en terreno con respaldo local automático (Central 132 · Grilla Forestal · X-4).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={handleCopyPcuLog}
                  disabled={pcuEntries.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 min-h-[36px]"
                >
                  {copiedPcu ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedPcu ? 'Bitácora copiada' : 'Copiar Bitácora PCU'}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 min-h-[36px]"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  Imprimir / PDF
                </button>
              </div>
            </div>

            {/* Live Totals Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950 flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                  <Truck className="h-4 w-4 text-red-600" aria-hidden="true" />
                  Carros Activos
                </span>
                <span className="font-mono text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {pcuTotals.activeUnits}
                </span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950 flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-sky-600" aria-hidden="true" />
                  Bomberos en Operación
                </span>
                <span className="font-mono text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {pcuTotals.totalPersonnel}
                </span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950 flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                  <Flame className="h-4 w-4 text-orange-600" aria-hidden="true" />
                  Agua Despachada
                </span>
                <span className="font-mono text-base font-extrabold text-blue-700 dark:text-blue-400 tabular-nums">
                  {pcuTotals.totalWaterLiters.toLocaleString('es-CL')} L
                </span>
              </div>
            </div>

            {/* New Entry Form */}
            <form
              onSubmit={handleAddPcuEntry}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60 space-y-3 print:hidden"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                <label className="block">
                  <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Incidente / Clave</span>
                  <input
                    type="text"
                    required
                    value={pcuIncident}
                    onChange={(e) => setPcuIncident(e.target.value)}
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900 min-h-[36px]"
                  />
                </label>
                <label className="block">
                  <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Cuadrante Grilla</span>
                  <input
                    type="text"
                    value={pcuGridCode}
                    onChange={(e) => setPcuGridCode(e.target.value)}
                    placeholder="Ej. D-03"
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900 min-h-[36px]"
                  />
                </label>
                <label className="block">
                  <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Compañía / Unidad</span>
                  <select
                    value={pcuCompany}
                    onChange={(e) => setPcuCompany(e.target.value)}
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900 min-h-[36px]"
                  >
                    {PCU_COMPANY_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Estado Inicial</span>
                  <select
                    value={pcuStatus}
                    onChange={(e) => setPcuStatus(e.target.value as PcuLogEntry['status'])}
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900 min-h-[36px]"
                  >
                    {Object.entries(PCU_STATUS_META).map(([k, meta]) => (
                      <option key={k} value={k}>
                        {meta.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs items-end">
                <label className="block">
                  <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Hora Despacho</span>
                  <input
                    type="time"
                    value={pcuDispatchTime}
                    onChange={(e) => setPcuDispatchTime(e.target.value)}
                    className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900 min-h-[36px]"
                  />
                </label>
                <label className="block">
                  <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Hora Salida (6-0)</span>
                  <input
                    type="time"
                    value={pcuDepartTime}
                    onChange={(e) => setPcuDepartTime(e.target.value)}
                    className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900 min-h-[36px]"
                  />
                </label>
                <label className="block">
                  <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Llegada (6-3)</span>
                  <input
                    type="time"
                    value={pcuArrivalTime}
                    onChange={(e) => setPcuArrivalTime(e.target.value)}
                    className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900 min-h-[36px]"
                  />
                </label>
                <label className="block">
                  <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Personal</span>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    value={pcuPersonnel}
                    onChange={(e) => setPcuPersonnel(Number(e.target.value))}
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900 min-h-[36px]"
                  />
                </label>
                <label className="block">
                  <span className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Agua (Litros)</span>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={pcuWaterLiters}
                    onChange={(e) => setPcuWaterLiters(Number(e.target.value))}
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900 min-h-[36px]"
                  />
                </label>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 rounded-md bg-red-700 px-3 py-2 text-xs font-bold text-white hover:bg-red-800 min-h-[36px]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Registrar Despacho
                </button>
              </div>

              <label className="block text-xs">
                <span className="sr-only">Notas tácticas</span>
                <input
                  type="text"
                  value={pcuNotes}
                  onChange={(e) => setPcuNotes(e.target.value)}
                  placeholder="Nota breve (ej. Puesto abastecimiento Grifo GR-042, viento ESE, solicita Z-4)..."
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900 min-h-[34px]"
                />
              </label>
            </form>

            {/* Logged Units Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                    <th className="py-2 px-3">Cuad.</th>
                    <th className="py-2 px-3">Compañía / Unidad</th>
                    <th className="py-2 px-3">Incidente y Notas</th>
                    <th className="py-2 px-3">Desp / 6-0 / 6-3</th>
                    <th className="py-2 px-3 text-right">Dotación</th>
                    <th className="py-2 px-3 text-right">Agua</th>
                    <th className="py-2 px-3">Estado</th>
                    <th className="py-2 px-3 print:hidden" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pcuEntries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-mono font-bold text-amber-800 dark:text-amber-300 whitespace-nowrap">
                        {entry.gridCode}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {entry.companyCode}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                        <div className="font-medium text-slate-900 dark:text-white">{entry.incidentName}</div>
                        {entry.notes && <div className="text-[11px] text-slate-500">{entry.notes}</div>}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                        {entry.dispatchTime || '—'} / {entry.departTime || '—'} / {entry.arrivalTime || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                        {entry.personnelCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                        {entry.waterLiters.toLocaleString('es-CL')} L
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          aria-label={`Cambiar estado de ${entry.companyCode}`}
                          value={entry.status}
                          onChange={(e) => handleUpdatePcuStatus(entry.id, e.target.value as PcuLogEntry['status'])}
                          className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${PCU_STATUS_META[entry.status].badgeClass}`}
                        >
                          {Object.entries(PCU_STATUS_META).map(([k, meta]) => (
                            <option key={k} value={k}>
                              {meta.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-2 text-right print:hidden">
                        <button
                          type="button"
                          onClick={() => handleDeletePcuEntry(entry.id)}
                          aria-label={`Eliminar registro de ${entry.companyCode}`}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {pcuEntries.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-500 dark:text-slate-400">
                        Sin despachos registrados en esta sesión. Use el formulario superior para iniciar la bitácora PCU.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </article>

          {/* Directory of all Cuerpo de Bomberos de Tomé Companies */}
          <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Compañías y Cuarteles del Cuerpo de Bomberos de Tomé
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Despliegue territorial completo de la comuna (Cuartel General y Compañías 1ª, 2ª, 4ª, 5ª, 6ª, 7ª y 8ª).
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('mapa')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <MapPin className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                Ver cuarteles en el mapa
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {CRITICAL_INFRA.filter((inf) => inf.type === 'bomberos').map((station) => (
                <div
                  key={station.id}
                  className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-red-700 font-mono text-[10.5px] font-extrabold text-white mt-0.5">
                    {station.shortBadge || 'B'}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5 text-xs">
                    <div className="font-bold text-slate-900 dark:text-white">{station.name}</div>
                    {station.address && (
                      <div className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        {station.address}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{station.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </article>
        </div>
      )}

      {/* TAB 3: TABLERO OPERATIVO SCI-201 / ORGANIGRAMA / SCI-211 */}
      {subTab === 'sci_operativo' && <SciCommandModule onNavigate={onNavigate} />}

      {/* TAB 4: PROTOCOLOS SCI, LEY 21.364 Y EVACUACIÓN SAE */}
      {subTab === 'protocolos_sae' && (
        <div className="space-y-6">
          {/* Dual Institutional Protocols */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {CONAF_CORMA_BOMBEROS_2024.title}
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {CONAF_CORMA_BOMBEROS_2024.summary}
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  6 Acciones Principales en Escena
                </h3>
                <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  {CONAF_CORMA_BOMBEROS_2024.sixMainActions.map((act) => (
                    <li key={act}>{act}</li>
                  ))}
                </ul>
              </div>

              <div className="border-t border-slate-100 pt-3 dark:border-slate-800 space-y-2">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  4 Obligaciones Institucionales (A–D)
                </h3>
                <div className="grid grid-cols-1 gap-2">
                  {CONAF_CORMA_BOMBEROS_2024.fourInstitutionalObligations.map((ob) => (
                    <div
                      key={ob.code}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                    >
                      <span className="font-mono font-bold text-sky-700 dark:text-sky-400 mr-1.5">
                        [{ob.code}]
                      </span>
                      {ob.text}
                    </div>
                  ))}
                </div>
              </div>
            </article>

            <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {CONAF_SENAPRED_BOMBEROS_2025.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    {CONAF_SENAPRED_BOMBEROS_2025.summary}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    8 Ejes de Coordinación Interinstitucional
                  </h3>
                  <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                    {CONAF_SENAPRED_BOMBEROS_2025.eightAxes.map((axis) => (
                      <li key={axis}>{axis}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
                {CONAF_SENAPRED_BOMBEROS_2025.mandateNote}
              </div>
            </article>
          </div>

          {/* Ley 21.364 + SAE Templates */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <article className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Marco Legal Ley N° 21.364 y Escala de Severidad
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {LEY_21364_FRAMEWORK.legalDefinition}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {LEY_21364_FRAMEWORK.severityScale.map((lvl, idx) => (
                  <div
                    key={lvl.level}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="font-bold text-slate-900 dark:text-white">
                      <span className="font-mono text-slate-400 mr-1.5">N{idx + 1}</span>
                      {lvl.level}
                    </div>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-300">{lvl.detail}</p>
                  </div>
                ))}
              </div>

              <div className="border-t border-slate-100 pt-3 dark:border-slate-800 space-y-2">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  Activación de Evacuaciones y Contingencia sin Comunicaciones
                </h3>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                  {LEY_21364_FRAMEWORK.evacuationTriggers.map((trg) => (
                    <li key={trg}>{trg}</li>
                  ))}
                </ul>
              </div>
            </article>

            {/* Interactive SAE Message Template Previewer */}
            <article className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Plantillas Oficiales Mensajería SAE (SENAPRED)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Previsualice los textos oficiales de Sistema de Alerta de Emergencia para sectores de Tomé
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Seleccionar sector para vista previa SAE">
                {SAE_SECTORS.map((item, idx) => (
                  <button
                    key={item.sector}
                    type="button"
                    onClick={() => setSaeSectorIdx(idx)}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                      idx === saeSectorIdx
                        ? 'bg-slate-900 text-white dark:bg-sky-600'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                    }`}
                  >
                    {item.sector}
                  </button>
                ))}
              </div>

              <div className="space-y-3">
                {LEY_21364_FRAMEWORK.saeTemplates.map((tpl, idx) => {
                  const rendered = tpl.template
                    .replace(/\[Nombre de la comuna\]|\[nombre comuna\]/g, activeSaeTarget.commune)
                    .replace(/\[nombre sector\]/g, activeSaeTarget.sector);
                  const isImminent = idx === 1;
                  return (
                    <div
                      key={tpl.type}
                      className={`rounded-lg border p-3.5 space-y-2 ${
                        isImminent
                          ? 'border-red-300 bg-red-50/70 dark:border-red-900 dark:bg-red-950/35'
                          : 'border-amber-300 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/35'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-bold ${
                            isImminent
                              ? 'text-red-900 dark:text-red-200'
                              : 'text-amber-900 dark:text-amber-200'
                          }`}
                        >
                          {tpl.type}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopySae(idx, rendered)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          {copiedSaeIdx === idx ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" aria-hidden="true" />
                              Copiar texto
                            </>
                          )}
                        </button>
                      </div>
                      <p className="font-mono text-xs font-bold text-slate-900 dark:text-white leading-relaxed">
                        {rendered}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Formato oficial: {tpl.template}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800 text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  Ver rutas de evacuación y zonas seguras en Menque y Tomé
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('mapa')}
                  className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline dark:text-sky-400 whitespace-nowrap"
                >
                  Ir al Mapa IUF
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </article>
          </div>
        </div>
      )}
    </section>
  );
};
