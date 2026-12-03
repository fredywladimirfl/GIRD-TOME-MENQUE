import React, { useMemo, useState } from 'react';
import { Check, Copy, FileDown, FileText, MessageCircle, X } from 'lucide-react';
import type {
  ActiveAlert,
  CommunityReport,
  EarthquakeEvent,
  SafeCheckinRecord,
  WeatherTelemetry,
} from '../types/gird';
import {
  buildDailyBriefingText,
  computeAprBriefingSummaryFromStorage,
  downloadDailyBriefingPdf,
} from '../utils/generateDailyBriefingPdf';

interface DailyBriefingModalProps {
  isOpen: boolean;
  onClose: () => void;
  weatherLocation: 'menque' | 'tome';
  weather: WeatherTelemetry | null;
  alerts: ActiveAlert[];
  earthquakes: EarthquakeEvent[];
  reports: CommunityReport[];
  checkins: SafeCheckinRecord[];
}

export const DailyBriefingModal: React.FC<DailyBriefingModalProps> = ({
  isOpen,
  onClose,
  weatherLocation,
  weather,
  alerts,
  earthquakes,
  reports,
  checkins,
}) => {
  const [copied, setCopied] = useState(false);

  const briefingData = useMemo(() => {
    const aprSummary = computeAprBriefingSummaryFromStorage();
    return {
      generatedAt: new Date().toISOString(),
      locationLabel: weatherLocation === 'menque' ? 'Menque Rural' : 'Tomé Centro',
      weather,
      alerts,
      earthquakes,
      reports,
      checkins,
      aprSummary,
    };
  }, [weatherLocation, weather, alerts, earthquakes, reports, checkins]);

  const plainText = useMemo(() => buildDailyBriefingText(briefingData), [briefingData]);

  if (!isOpen) return null;

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(plainText)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(plainText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-briefing-title"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-950 max-h-[90vh] flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3.5 dark:border-slate-800">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-700 dark:text-sky-400">
              <FileText className="h-4 w-4" aria-hidden="true" />
              Coordinación COGRID / Junta de Vecinos
            </div>
            <h2 id="daily-briefing-title" className="text-lg font-extrabold text-slate-900 dark:text-white">
              Parte Operativo del Día · Tomé y Menque
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar parte del día"
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-slate-500 dark:text-slate-400">Alertas Activas</div>
            <div className="font-mono font-bold text-sm text-slate-900 dark:text-white tabular-nums">
              {alerts.length} ({alerts.filter((a) => a.level === 'rojo').length} roja)
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-slate-500 dark:text-slate-400">Reserva APR</div>
            <div className="font-mono font-bold text-sm text-blue-700 dark:text-blue-400 tabular-nums">
              {briefingData.aprSummary.reservePct}%
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-slate-500 dark:text-slate-400">Reportes Abiertos</div>
            <div className="font-mono font-bold text-sm text-slate-900 dark:text-white tabular-nums">
              {reports.filter((r) => r.status !== 'resuelto').length}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-slate-500 dark:text-slate-400">Check-in Familias</div>
            <div className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-400 tabular-nums">
              {checkins.length} ({checkins.filter((c) => c.status === 'necesita_apoyo' && !c.resolvedByBrigade).length} apoyo)
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200">
            {plainText}
          </pre>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-white min-h-[40px]"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
            {copied ? 'Copiado al portapapeles' : 'Copiar texto'}
          </button>

          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 min-h-[40px]"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            Enviar por WhatsApp
          </a>

          <button
            type="button"
            onClick={() => downloadDailyBriefingPdf(briefingData)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 min-h-[40px]"
          >
            <FileDown className="h-4 w-4" aria-hidden="true" />
            Descargar Parte PDF
          </button>
        </div>
      </div>
    </div>
  );
};
