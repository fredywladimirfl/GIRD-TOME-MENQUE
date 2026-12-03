import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-600/30 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-400/30 dark:bg-sky-950/60 dark:text-sky-200 dark:hover:bg-sky-900/70 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        Instalar App PWA
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
      >
        <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
        {isIOS ? 'Instalar en iOS' : 'Modo App Offline'}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-4">
              <h3 id="pwa-guide-title" className="text-lg font-bold text-slate-900 dark:text-white">
                Instalar GIRD Tomé–Menque en su teléfono
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Cerrar instrucciones de instalación"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Al instalar esta Aplicación Web Progresiva (PWA), los mapas de Menque–Tomé, sus fichas de emergencia y su
              Plan Familiar de 72 horas quedan guardados en su dispositivo para funcionar sin señal móvil.
            </p>
            <ol className="mt-4 space-y-2 text-sm text-slate-700 dark:text-slate-200 list-decimal pl-5">
              {isIOS ? (
                <>
                  <li>Toque el botón <strong>Compartir</strong> en la barra inferior de Safari.</li>
                  <li>Deslice hacia abajo y seleccione <strong>Agregar a pantalla de inicio</strong>.</li>
                  <li>Confirme tocando <strong>Agregar</strong> en la esquina superior derecha.</li>
                </>
              ) : (
                <>
                  <li>En Chrome o Edge, abra el menú del navegador (tres puntos).</li>
                  <li>Seleccione <strong>Instalar aplicación</strong> o <strong>Agregar a la pantalla principal</strong>.</li>
                  <li>Acepte para acceder directo como aplicación nativa sin conexión.</li>
                </>
              )}
            </ol>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 min-h-[44px]"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-4 left-4 z-40 flex items-center gap-2 rounded-lg border border-amber-700/30 bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>Modo Sin Señal · Usando guías, plan 72h y mapas en caché</span>
    </div>
  );
};
