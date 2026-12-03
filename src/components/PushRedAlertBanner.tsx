import React from 'react';
import { BellOff, BellRing, CheckCircle2, Send, ShieldAlert } from 'lucide-react';
import type { PushSectorPref, UsePushNotificationsState } from '../hooks/usePushNotifications';

interface PushRedAlertBannerProps {
  push: UsePushNotificationsState;
  compact?: boolean;
}

export const PushRedAlertBanner: React.FC<PushRedAlertBannerProps> = ({ push, compact = false }) => {
  const {
    isSupported,
    isIOSNeedsInstall,
    permission,
    isSubscribed,
    isBusy,
    sectorPref,
    statusMessage,
    statusTone,
    setSectorPref,
    subscribeToRedAlerts,
    unsubscribeFromPush,
    sendTestRedPush,
  } = push;

  return (
    <div
      className={`rounded-xl border border-slate-200 bg-slate-50/90 dark:border-slate-800 dark:bg-slate-950/75 ${
        compact ? 'px-4 py-3' : 'p-4'
      } space-y-2.5`}
    >
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
            {isSubscribed ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
            )}
            <span>Notificaciones Push en Segundo Plano · Alarma Roja</span>
            <span
              className={`font-mono text-[11px] font-extrabold ${
                isSubscribed
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : permission === 'denied'
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {isSubscribed
                ? '· Activo en este dispositivo'
                : permission === 'denied'
                  ? '· Bloqueado en navegador'
                  : '· Inactivo'}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Reciba avisos críticos de Alarma Roja (SHOA, CONAF, SENAPRED) directamente en su celular mediante el Service Worker PWA, incluso con la aplicación cerrada.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="sr-only" htmlFor={compact ? 'push-sector-compact' : 'push-sector-panel'}>
            Sector de cobertura Push
          </label>
          <select
            id={compact ? 'push-sector-compact' : 'push-sector-panel'}
            value={sectorPref}
            disabled={isBusy}
            onChange={(e) => {
              const next = e.target.value as PushSectorPref;
              setSectorPref(next);
              if (isSubscribed) {
                void subscribeToRedAlerts(next);
              }
            }}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 min-h-[36px]"
          >
            <option value="ambos">Toda la comuna (Tomé y Menque)</option>
            <option value="menque">Priorizar Menque y Dichato</option>
            <option value="tome">Priorizar Tomé y Coliumo</option>
          </select>

          {!isSubscribed ? (
            <button
              type="button"
              disabled={isBusy || (!isSupported && !isIOSNeedsInstall)}
              onClick={() => void subscribeToRedAlerts()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[36px]"
            >
              <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
              {isBusy ? 'Activando...' : 'Activar Push Alarma Roja'}
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void sendTestRedPush()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-50 disabled:opacity-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-red-950/50 whitespace-nowrap shrink-0 min-h-[36px]"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Probar Push Rojo
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void unsubscribeFromPush()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap shrink-0 min-h-[36px]"
              >
                <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
                Desactivar
              </button>
            </>
          )}
        </div>
      </div>

      {isIOSNeedsInstall && !isSubscribed && (
        <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
          Nota iOS: En iPhone/iPad, instale primero la PWA con Compartir → «Agregar a pantalla de inicio» antes de activar las notificaciones Push.
        </p>
      )}

      {statusMessage && (
        <p
          role="status"
          className={`text-[11px] font-medium ${
            statusTone === 'error'
              ? 'text-red-700 dark:text-red-400'
              : statusTone === 'success'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          {statusMessage}
        </p>
      )}
    </div>
  );
};
