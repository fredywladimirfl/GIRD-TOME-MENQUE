import React, { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  HardDriveDownload,
  Layers,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useOfflinePack } from '../hooks/useOfflinePack';

interface OfflinePackButtonProps {
  variant?: 'topbar' | 'sidebar' | 'mobile' | 'card';
}

export const OfflinePackButton: React.FC<OfflinePackButtonProps> = ({ variant = 'topbar' }) => {
  const { packMeta, downloading, progress, errorMsg, downloadPack, clearPack, exportJson } = useOfflinePack();
  const [modalOpen, setModalOpen] = useState(false);

  const pct = progress ? Math.min(100, Math.round((progress.completed / Math.max(1, progress.total)) * 100)) : 0;

  const handlePrimaryClick = async () => {
    if (downloading) {
      setModalOpen(true);
      return;
    }
    if (!packMeta) {
      setModalOpen(true);
      await downloadPack();
    } else {
      setModalOpen(true);
    }
  };

  const formattedSize = packMeta
    ? packMeta.estimatedKb >= 1024
      ? `${(packMeta.estimatedKb / 1024).toFixed(1)} MB`
      : `${packMeta.estimatedKb} KB`
    : null;

  const formattedDate = packMeta
    ? new Date(packMeta.downloadedAt).toLocaleString('es-CL', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <>
      {variant === 'card' ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/25 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <HardDriveDownload className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              Almacenamiento Local Completo (Uso Total Sin Internet)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Descargue en su dispositivo las capas de mapas de riesgo (ZAIT Tsunami, IUF CONAF, cuadrícula táctica),
              todas las zonas seguras, puntos de agua APR y guías de emergencia para operar aunque se caiga la red móvil.
            </p>
            {packMeta && !downloading && (
              <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                Listo en almacenamiento local ({formattedSize}) · Actualizado {formattedDate}
              </p>
            )}
            {downloading && progress && (
              <div className="pt-1 space-y-1 max-w-md">
                <div className="flex items-center justify-between text-[11px] font-semibold text-sky-900 dark:text-sky-200">
                  <span>{progress.label}</span>
                  <span className="font-mono tabular-nums">{pct}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-emerald-200/70 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-emerald-600 transition-all duration-150" style={{ width: `${pct}%` }} />
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setModalOpen(true);
                if (!downloading) void downloadPack();
              }}
              disabled={downloading}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60 min-h-[42px] whitespace-nowrap shadow-xs"
            >
              {downloading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Descargando ({pct}%)
                </>
              ) : packMeta ? (
                <>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Actualizar Paquete Offline
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Descargar Mapas, Zonas y Guías
                </>
              )}
            </button>
            {packMeta && (
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200 min-h-[42px]"
              >
                Ver Estado Local
              </button>
            )}
          </div>
        </div>
      ) : variant === 'sidebar' ? (
        <button
          type="button"
          onClick={handlePrimaryClick}
          className={`w-full inline-flex items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs font-bold min-h-[38px] transition-colors ${
            downloading
              ? 'border-sky-400 bg-sky-50 text-sky-900 dark:border-sky-700 dark:bg-sky-950/60 dark:text-sky-100'
              : packMeta
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
          }`}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            {downloading ? (
              <Loader2 className="h-4 w-4 animate-spin shrink-0 text-sky-600" aria-hidden="true" />
            ) : packMeta ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <HardDriveDownload className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">
              {downloading ? `Guardando Offline (${pct}%)` : packMeta ? 'Uso Offline Listo' : 'Descargar Sin Internet'}
            </span>
          </span>
          {packMeta && !downloading && (
            <span className="font-mono text-[10px] font-extrabold tabular-nums shrink-0">{formattedSize}</span>
          )}
        </button>
      ) : variant === 'mobile' ? (
        <button
          type="button"
          onClick={handlePrimaryClick}
          title="Descargar mapas de riesgo, zonas seguras y guías para uso sin conexión"
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold min-h-[36px] whitespace-nowrap shrink-0 ${
            downloading
              ? 'border-sky-400 bg-sky-50 text-sky-900 dark:border-sky-700 dark:bg-sky-950/60 dark:text-sky-100'
              : packMeta
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
          }`}
        >
          {downloading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" aria-hidden="true" />
          ) : packMeta ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          ) : (
            <HardDriveDownload className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{downloading ? `${pct}%` : packMeta ? 'Offline OK' : 'Offline'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handlePrimaryClick}
          title="Descargar capas de mapas de riesgo, zonas seguras y guías de emergencia para uso total sin internet"
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold min-h-[38px] whitespace-nowrap shrink-0 transition-colors ${
            downloading
              ? 'border-sky-400 bg-sky-50 text-sky-900 dark:border-sky-700 dark:bg-sky-950/60 dark:text-sky-100'
              : packMeta
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                : 'border-emerald-500/50 bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs'
          }`}
        >
          {downloading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
              <span>Descargando {pct}%</span>
            </>
          ) : packMeta ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>App Offline ({formattedSize})</span>
            </>
          ) : (
            <>
              <HardDriveDownload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Descargar Offline</span>
            </>
          )}
        </button>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="offline-pack-modal-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h3
                  id="offline-pack-modal-title"
                  className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2"
                >
                  <HardDriveDownload className="h-5 w-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  Uso Total Sin Conexión · Almacenamiento Local
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Guarda la aplicación PWA, cartografía de riesgo, zonas seguras y guías en la memoria interna de este
                  dispositivo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                aria-label="Cerrar ventana de descarga offline"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {downloading && progress && (
              <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-4 dark:border-sky-800 dark:bg-sky-950/40 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-sky-950 dark:text-sky-100">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-sky-600" aria-hidden="true" />
                    {progress.label}
                  </span>
                  <span className="font-mono tabular-nums">{pct}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-sky-200 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-sky-600 transition-all duration-150" style={{ width: `${pct}%` }} />
                </div>
                <div className="text-[11px] font-mono text-sky-800 dark:text-sky-300">
                  Elemento {progress.completed} de {progress.total}
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                {errorMsg}
              </div>
            )}

            {/* 3 Pillars Checklist */}
            <div className="space-y-2.5">
              <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800 flex items-start gap-3">
                <Layers className="h-4 w-4 text-orange-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      1. Capas de Mapas de Riesgo
                    </span>
                    <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {packMeta ? `${packMeta.riskLayersCount} capas + ${packMeta.tileCount} tiles OSM` : 'Pendiente'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    Polígonos ZAIT Tsunami (SHOA), IUF Interfaz (CONAF), cuadrícula táctica CONAF/CORMA, rutas de
                    evacuación, cuellos de botella y mapas base Z13–Z14 Menque–Tomé.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800 flex items-start gap-3">
                <MapPin className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      2. Zonas Seguras y Abastecimiento
                    </span>
                    <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {packMeta ? `${packMeta.safeZonesCount} seguras · ${packMeta.supplyZonesCount} agua/abasto` : 'Pendiente'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    Puntos de encuentro sobre cota 30 m, reservas APR, piscinas forestales, helipuntos, grifos y rutas
                    QR para veraneantes.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800 flex items-start gap-3">
                <BookOpen className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      3. Guías de Emergencia y App PWA
                    </span>
                    <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {packMeta ? `${packMeta.guidesCount} protocolos · ${packMeta.apiCount} feeds` : 'Pendiente'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    Guías SENAPRED/SHOA/CONAF/SERNAGEOMIN, Kit 72h, Plan Familiar, frecuencias VHF/UHF y última
                    telemetría guardada en IndexedDB y Cache Storage.
                  </p>
                </div>
              </div>
            </div>

            {packMeta && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-900 dark:text-emerald-200">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  Respaldo local activo ({formattedSize})
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-800 dark:text-emerald-300">
                  <Database className="h-3.5 w-3.5" aria-hidden="true" />
                  {packMeta.indexedDbSaved ? 'IndexedDB + Caché SW' : 'Caché SW'} · {formattedDate}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void downloadPack()}
                  disabled={downloading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60 min-h-[40px]"
                >
                  {downloading ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : packMeta ? (
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Download className="h-4 w-4" aria-hidden="true" />
                  )}
                  {downloading ? 'Descargando...' : packMeta ? 'Actualizar Todo' : 'Descargar Ahora'}
                </button>

                <button
                  type="button"
                  onClick={exportJson}
                  title="Exportar un archivo JSON con las capas de riesgo, zonas seguras, guías y su plan familiar"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 min-h-[40px]"
                >
                  <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
                  Exportar JSON
                </button>
              </div>

              {packMeta && !downloading && (
                <button
                  type="button"
                  onClick={() => void clearPack()}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 min-h-[40px]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Limpiar Caché
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
