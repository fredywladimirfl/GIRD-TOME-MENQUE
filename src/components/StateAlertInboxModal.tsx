import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  Check,
  CheckCheck,
  Clock,
  ExternalLink,
  Filter,
  Map as MapIcon,
  RefreshCw,
  ShieldAlert,
  Volume2,
  X,
} from 'lucide-react';
import type { ActiveAlert, AlertLevel, HazardType, StateAgencySyncInfo } from '../types/gird';
import type { UsePushNotificationsState } from '../hooks/usePushNotifications';
import { PushRedAlertBanner } from './PushRedAlertBanner';
import { dedupeActiveAlerts, getCanonicalAlertKey } from '../utils/dedupeAlerts';

interface StateAlertInboxModalProps {
  open: boolean;
  onClose: () => void;
  alerts: ActiveAlert[];
  alertHistory48h?: ActiveAlert[];
  acknowledgedSignatures: Set<string>;
  onAcknowledgeAlert: (signature: string) => void;
  onAcknowledgeAll: () => void;
  syncInfo: StateAgencySyncInfo;
  isSyncing: boolean;
  onManualSync: () => void;
  onChangeSyncInterval?: (minutes: 15 | 30) => void;
  onNavigateToAlerts: () => void;
  onNavigateToMap: () => void;
  onPlaySiren: (hazard: HazardType) => void;
  pushState?: UsePushNotificationsState;
}

export function getAlertSignature(alert: ActiveAlert): string {
  return `${alert.id}::${alert.level}::${alert.title}`;
}

type AgencyFilterValue = 'TODAS' | ActiveAlert['source'];
type ModalViewMode = 'timeline48h' | 'activeOnly';

const LEVEL_STYLES: Record<
  AlertLevel,
  { label: string; border: string; bg: string; text: string; nodeBg: string }
> = {
  verde: {
    label: 'Verde · Prevención',
    border: 'border-emerald-200 dark:border-emerald-800',
    bg: 'bg-emerald-50/60 dark:bg-emerald-950/35',
    text: 'text-emerald-800 dark:text-emerald-300',
    nodeBg: 'bg-emerald-600 dark:bg-emerald-400',
  },
  amarillo: {
    label: 'Amarillo · Alerta Temprana',
    border: 'border-amber-300 dark:border-amber-800',
    bg: 'bg-amber-50/70 dark:bg-amber-950/35',
    text: 'text-amber-900 dark:text-amber-300',
    nodeBg: 'bg-amber-500 dark:bg-amber-400',
  },
  naranja: {
    label: 'Naranja · Alerta',
    border: 'border-orange-400 dark:border-orange-700',
    bg: 'bg-orange-50/80 dark:bg-orange-950/45',
    text: 'text-orange-900 dark:text-orange-300',
    nodeBg: 'bg-orange-600 dark:bg-orange-400',
  },
  rojo: {
    label: 'Rojo · Alarma',
    border: 'border-red-500 dark:border-red-700',
    bg: 'bg-red-50/85 dark:bg-red-950/60',
    text: 'text-red-900 dark:text-red-200',
    nodeBg: 'bg-red-600 dark:bg-red-400',
  },
};

const ALL_AGENCIES_ORDER: ActiveAlert['source'][] = [
  'SENAPRED',
  'CAT_BIOBIO',
  'SHOA',
  'CONAF',
  'SERNAGEOMIN',
  'DMC',
  'CSN',
  'MUNICIPAL',
];

function formatRelativeHoursEs(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'ahora';
  if (diffMin < 60) return `hace ${diffMin} min`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `hace ${hrs} h`;
  const days = Math.floor(hrs / 24);
  const remH = hrs % 24;
  return remH > 0 ? `hace ${days} d ${remH} h` : `hace ${days} d`;
}

function getTimelineGroupKey(iso: string): 'hoy' | 'ayer' | 'prev48' {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'hoy';
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = startToday - 86_400_000;
  const itemMs = d.getTime();
  if (itemMs >= startToday) return 'hoy';
  if (itemMs >= startYesterday) return 'ayer';
  return 'prev48';
}

export const StateAlertInboxModal: React.FC<StateAlertInboxModalProps> = ({
  open,
  onClose,
  alerts,
  alertHistory48h = [],
  acknowledgedSignatures,
  onAcknowledgeAlert,
  onAcknowledgeAll,
  syncInfo,
  isSyncing,
  onManualSync,
  onChangeSyncInterval,
  onNavigateToAlerts,
  onNavigateToMap,
  onPlaySiren,
  pushState,
}) => {
  const activeIntervalMin = syncInfo.syncIntervalMinutes === 30 ? 30 : 15;
  const [countdownLabel, setCountdownLabel] = useState(`${String(activeIntervalMin).padStart(2, '0')}:00`);
  const [viewMode, setViewMode] = useState<ModalViewMode>('timeline48h');
  const [agencyFilter, setAgencyFilter] = useState<AgencyFilterValue>('TODAS');

  useEffect(() => {
    const updateCountdown = () => {
      const targetMs = new Date(syncInfo.nextAgencySyncAt).getTime();
      if (!Number.isFinite(targetMs)) {
        setCountdownLabel(`${String(activeIntervalMin).padStart(2, '0')}:00`);
        return;
      }
      const diffSec = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
      const m = Math.floor(diffSec / 60);
      const s = diffSec % 60;
      setCountdownLabel(`${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
    };
    updateCountdown();
    const id = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(id);
  }, [syncInfo.nextAgencySyncAt, activeIntervalMin]);

  const dedupedActiveAlerts = useMemo(
    () => dedupeActiveAlerts(alerts, 'preserve'),
    [alerts]
  );

  const activeCanonicalKeySet = useMemo(
    () => new Set(dedupedActiveAlerts.map((a) => getCanonicalAlertKey(a))),
    [dedupedActiveAlerts]
  );

  // Combine live alerts + 48h history, canonically deduplicate without hourly copies, and restrict to last 48 hours
  const combined48hAlerts = useMemo(() => {
    const cutoffMs = Date.now() - 48 * 60 * 60 * 1000;
    const recentItems = [...dedupedActiveAlerts, ...alertHistory48h].filter((item) => {
      const ts = new Date(item.issuedAt).getTime();
      return Number.isFinite(ts) && ts >= cutoffMs;
    });
    return dedupeActiveAlerts(recentItems, 'time');
  }, [dedupedActiveAlerts, alertHistory48h]);

  const baseDataset = useMemo(
    () => (viewMode === 'timeline48h' ? combined48hAlerts : dedupedActiveAlerts),
    [viewMode, combined48hAlerts, dedupedActiveAlerts]
  );

  const agencyCounts = useMemo(() => {
    const counts = new Map<ActiveAlert['source'], number>();
    for (const a of baseDataset) {
      counts.set(a.source, (counts.get(a.source) || 0) + 1);
    }
    return counts;
  }, [baseDataset]);

  const availableAgencies = useMemo(() => {
    const fromData = Array.from(agencyCounts.keys());
    const ordered = ALL_AGENCIES_ORDER.filter(
      (ag) =>
        fromData.includes(ag) ||
        syncInfo.monitoredAgencies.includes(ag)
    );
    return ordered;
  }, [agencyCounts, syncInfo.monitoredAgencies]);

  const filteredAlerts = useMemo(() => {
    if (agencyFilter === 'TODAS') return baseDataset;
    return baseDataset.filter((a) => a.source === agencyFilter);
  }, [baseDataset, agencyFilter]);

  const timelineGroups = useMemo(() => {
    const groups: Array<{
      id: 'hoy' | 'ayer' | 'prev48';
      label: string;
      subtitle: string;
      items: ActiveAlert[];
    }> = [
      { id: 'hoy', label: 'Hoy', subtitle: 'Últimas 24 horas en curso', items: [] },
      { id: 'ayer', label: 'Ayer', subtitle: 'Jornada anterior', items: [] },
      { id: 'prev48', label: 'Hace 24–48 horas', subtitle: 'Ventana histórica 48h', items: [] },
    ];

    const byId = new Map(groups.map((g) => [g.id, g]));
    for (const item of filteredAlerts) {
      const bucket = byId.get(getTimelineGroupKey(item.issuedAt));
      if (bucket) bucket.items.push(item);
    }
    return groups.filter((g) => g.items.length > 0);
  }, [filteredAlerts]);

  if (!open) return null;

  const unreadAlerts = dedupedActiveAlerts.filter(
    (a) => !acknowledgedSignatures.has(getAlertSignature(a))
  );
  const orderedActiveAlerts = [
    ...filteredAlerts.filter((a) => !acknowledgedSignatures.has(getAlertSignature(a))),
    ...filteredAlerts.filter((a) => acknowledgedSignatures.has(getAlertSignature(a))),
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="state-alert-inbox-title"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="space-y-1">
            <h2
              id="state-alert-inbox-title"
              className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2"
            >
              <BellRing
                className={`h-5 w-5 shrink-0 ${
                  unreadAlerts.length > 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-sky-600 dark:text-sky-400'
                }`}
                aria-hidden="true"
              />
              Buzón Especial de Avisos Oficiales · Historial 48 Horas
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Recepción automática cada <strong className="font-mono">{activeIntervalMin} minutos</strong> de boletines y sismos emitidos por{' '}
              {syncInfo.monitoredAgencies.join(' · ')}.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar buzón de avisos oficiales"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white min-h-[40px] min-w-[40px] inline-flex items-center justify-center"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 15-min Sync Status Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3 text-xs dark:border-slate-800 dark:bg-slate-950/70">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700 dark:text-slate-300 font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              Última verificación:{' '}
              <strong>
                {new Date(syncInfo.lastAgencySyncAt).toLocaleTimeString('es-CL', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </strong>
            </span>
            <span>
              Próxima en: <strong className="text-sky-700 dark:text-sky-400">{countdownLabel}</strong>
            </span>
            <span>
              Sin confirmar: <strong className="text-rose-700 dark:text-rose-400">{unreadAlerts.length}</strong>
            </span>
            {syncInfo.upstreamStatus && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-sans">
                <span
                  className={`h-2 w-2 rounded-full ${
                    syncInfo.upstreamStatus.senapred === 'live' ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                  aria-hidden="true"
                />
                <span>SENAPRED {syncInfo.upstreamStatus.senapred === 'live' ? 'Vivo' : 'Caché'}</span>
                <span className="text-slate-400">·</span>
                <span
                  className={`h-2 w-2 rounded-full ${
                    syncInfo.upstreamStatus.catBiobio === 'live' ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                  aria-hidden="true"
                />
                <span>CAT Biobío {syncInfo.upstreamStatus.catBiobio === 'live' ? 'Vivo' : 'Caché'} (60s)</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onChangeSyncInterval && (
              <div
                className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900"
                role="group"
                aria-label="Frecuencia de actualización automática de sismos y alertas"
              >
                {([15, 30] as const).map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => onChangeSyncInterval(mins)}
                    aria-pressed={activeIntervalMin === mins}
                    className={`rounded-md px-2 py-1 font-mono text-[11px] font-bold transition-colors whitespace-nowrap min-h-[30px] ${
                      activeIntervalMin === mins
                        ? 'bg-slate-900 text-white dark:bg-sky-600'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
            )}
            {unreadAlerts.length > 0 && (
              <button
                type="button"
                onClick={onAcknowledgeAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200 whitespace-nowrap min-h-[36px]"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Marcar todos revisados
              </button>
            )}
            <button
              type="button"
              onClick={onManualSync}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500 whitespace-nowrap min-h-[36px]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
              {isSyncing ? 'Verificando...' : 'Verificar ahora'}
            </button>
          </div>
        </div>

        {pushState && (
          <div className="border-b border-slate-200 px-5 py-2.5 dark:border-slate-800 bg-white dark:bg-slate-900">
            <PushRedAlertBanner push={pushState} compact />
          </div>
        )}

        {/* View Mode + Agency Filter Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar alertas por agencia estatal">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
              <Filter className="h-3.5 w-3.5" aria-hidden="true" />
              Agencia:
            </span>
            <button
              type="button"
              onClick={() => setAgencyFilter('TODAS')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[30px] font-mono tabular-nums ${
                agencyFilter === 'TODAS'
                  ? 'bg-slate-900 text-white dark:bg-sky-600'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
              }`}
            >
              Todas ({baseDataset.length})
            </button>
            {availableAgencies.map((agency) => {
              const count = agencyCounts.get(agency) || 0;
              const isSelected = agencyFilter === agency;
              return (
                <button
                  key={agency}
                  type="button"
                  onClick={() => setAgencyFilter(agency)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[30px] font-mono tabular-nums ${
                    isSelected
                      ? 'bg-slate-900 text-white dark:bg-sky-600'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  {agency} ({count})
                </button>
              );
            })}
          </div>

          <div
            className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-950 self-start sm:self-auto shrink-0"
            role="group"
            aria-label="Seleccionar vista de avisos"
          >
            <button
              type="button"
              onClick={() => setViewMode('timeline48h')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[30px] ${
                viewMode === 'timeline48h'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              Línea de Tiempo 48h
            </button>
            <button
              type="button"
              onClick={() => setViewMode('activeOnly')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[30px] ${
                viewMode === 'activeOnly'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Solo Vigentes ({dedupedActiveAlerts.length})
            </button>
          </div>
        </div>

        {/* Alerts Timeline / Active List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {filteredAlerts.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No se registran avisos de <strong>{agencyFilter}</strong> en{' '}
                {viewMode === 'timeline48h' ? 'las últimas 48 horas' : 'el ciclo vigente actual'}.
              </p>
              {agencyFilter !== 'TODAS' && (
                <button
                  type="button"
                  onClick={() => setAgencyFilter('TODAS')}
                  className="text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
                >
                  Mostrar todas las agencias
                </button>
              )}
            </div>
          ) : viewMode === 'timeline48h' ? (
            <div className="space-y-6">
              {timelineGroups.map((group) => (
                <section key={group.id} className="space-y-3" aria-label={`Alertas de ${group.label}`}>
                  <div className="flex items-baseline justify-between gap-2 border-b border-slate-200 pb-1.5 dark:border-slate-800">
                    <div className="flex items-baseline gap-2">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">
                        {group.label}
                      </h3>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {group.subtitle}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                      {group.items.length} {group.items.length === 1 ? 'boletín' : 'boletines'}
                    </span>
                  </div>

                  {/* Vertical Timeline Track */}
                  <div className="relative pl-7 space-y-3 before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200 dark:before:bg-slate-700">
                    {group.items.map((alert) => {
                      const sig = getAlertSignature(alert);
                      const canonicalKey = getCanonicalAlertKey(alert);
                      const isActiveNow = activeCanonicalKeySet.has(canonicalKey);
                      const isUnread = isActiveNow && !acknowledgedSignatures.has(sig);
                      const st = LEVEL_STYLES[alert.level];

                      return (
                        <div key={canonicalKey} className="relative">
                          {/* Timeline Axis Node */}
                          <span
                            aria-hidden="true"
                            className={`absolute -left-7 top-4 h-3.5 w-3.5 rounded-full ring-4 ring-white dark:ring-slate-900 ${st.nodeBg}`}
                          />

                          <article
                            className={`rounded-xl border p-4 space-y-2 transition-colors ${st.border} ${st.bg}`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                                  <span className="font-mono font-extrabold text-slate-900 dark:text-white">
                                    {alert.source}
                                  </span>
                                  <span className="text-slate-400">·</span>
                                  <span className={`font-bold ${st.text}`}>{st.label}</span>
                                  <span className="text-slate-400">·</span>
                                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                                    {alert.sector}
                                  </span>
                                  {isUnread ? (
                                    <>
                                      <span className="text-slate-400">·</span>
                                      <span className="font-mono text-[11px] font-extrabold text-rose-700 dark:text-rose-400 uppercase">
                                        Vigente · Nuevo
                                      </span>
                                    </>
                                  ) : isActiveNow ? (
                                    <>
                                      <span className="text-slate-400">·</span>
                                      <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                        Vigente
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <span className="text-slate-400">·</span>
                                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                        Histórico 48h
                                      </span>
                                    </>
                                  )}
                                </div>
                                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                                  {alert.level === 'rojo' || alert.level === 'naranja' ? (
                                    <AlertTriangle
                                      className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <ShieldAlert
                                      className="h-4 w-4 text-slate-600 dark:text-slate-300 shrink-0"
                                      aria-hidden="true"
                                    />
                                  )}
                                  {alert.title}
                                </h4>
                              </div>

                              <div className="text-right font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                                <div className="font-bold">
                                  {new Date(alert.issuedAt).toLocaleTimeString('es-CL', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}{' '}
                                  ·{' '}
                                  {new Date(alert.issuedAt).toLocaleDateString('es-CL', {
                                    day: '2-digit',
                                    month: 'short',
                                  })}
                                </div>
                                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                  {formatRelativeHoursEs(alert.issuedAt)}
                                </div>
                              </div>
                            </div>

                            <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                              {alert.description}
                            </p>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 text-xs">
                              <span className="text-slate-800 dark:text-slate-100">
                                <strong>Acción requerida:</strong> {alert.actionRequired}
                              </span>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {alert.officialUrl && alert.officialUrl.startsWith('https://') && (
                                  <a
                                    href={alert.officialUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                                  >
                                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                    Fuente oficial
                                  </a>
                                )}
                                {(alert.level === 'rojo' || alert.level === 'naranja') && (
                                  <button
                                    type="button"
                                    onClick={() => onPlaySiren(alert.hazard)}
                                    className="inline-flex items-center gap-1 rounded-md border border-red-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 dark:border-red-700 dark:bg-slate-900 dark:text-red-300"
                                  >
                                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    Sirena
                                  </button>
                                )}
                                {isUnread ? (
                                  <button
                                    type="button"
                                    onClick={() => onAcknowledgeAlert(sig)}
                                    className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                                  >
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    Confirmar lectura
                                  </button>
                                ) : isActiveNow ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    Revisado
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </article>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {orderedActiveAlerts.map((alert) => {
                const sig = getAlertSignature(alert);
                const canonicalKey = getCanonicalAlertKey(alert);
                const isUnread = !acknowledgedSignatures.has(sig);
                const st = LEVEL_STYLES[alert.level];

                return (
                  <article
                    key={canonicalKey}
                    className={`rounded-xl border p-4 space-y-2 transition-colors ${st.border} ${st.bg}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="font-mono font-extrabold text-slate-900 dark:text-white">
                            {alert.source}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className={`font-bold ${st.text}`}>{st.label}</span>
                          <span className="text-slate-400">·</span>
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {alert.sector}
                          </span>
                          {isUnread && (
                            <>
                              <span className="text-slate-400">·</span>
                              <span className="font-mono text-[11px] font-extrabold text-rose-700 dark:text-rose-400 uppercase">
                                Nuevo aviso
                              </span>
                            </>
                          )}
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          {alert.level === 'rojo' || alert.level === 'naranja' ? (
                            <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
                          ) : (
                            <ShieldAlert className="h-4 w-4 text-slate-600 dark:text-slate-300 shrink-0" aria-hidden="true" />
                          )}
                          {alert.title}
                        </h3>
                      </div>

                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {new Date(alert.issuedAt).toLocaleTimeString('es-CL', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      {alert.description}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-700/70 text-xs">
                      <span className="text-slate-800 dark:text-slate-100">
                        <strong>Acción requerida:</strong> {alert.actionRequired}
                      </span>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(alert.level === 'rojo' || alert.level === 'naranja') && (
                          <button
                            type="button"
                            onClick={() => onPlaySiren(alert.hazard)}
                            className="inline-flex items-center gap-1 rounded-md border border-red-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 dark:border-red-700 dark:bg-slate-900 dark:text-red-300"
                          >
                            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Sirena
                          </button>
                        )}
                        {isUnread ? (
                          <button
                            type="button"
                            onClick={() => onAcknowledgeAlert(sig)}
                            className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Confirmar lectura
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Revisado
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer quick navigation */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigateToAlerts();
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 min-h-[36px]"
            >
              Ver tablero Clima y Alertas
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigateToMap();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 min-h-[36px]"
            >
              <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
              Ir al Mapa de Riesgo
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white min-h-[36px]"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
