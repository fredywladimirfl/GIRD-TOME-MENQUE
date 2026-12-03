import React, { useState } from 'react';
import { Check, Copy, Phone, Radio, ShieldAlert, Volume2, VolumeX, X } from 'lucide-react';
import { EMERGENCY_DIRECTORY, LOCAL_RADIO_CHANNELS } from '../data/guidesAndSpecs';
import type { HazardType } from '../types/gird';

interface HelpModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedLocation: [number, number];
  playingType: HazardType | null;
  onPlaySiren: (hazard: HazardType) => void;
  onStopSiren: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({
  isOpen,
  onClose,
  selectedLocation,
  playingType,
  onPlaySiren,
  onStopSiren,
}) => {
  const [copiedCoords, setCopiedCoords] = useState(false);

  if (!isOpen) return null;

  const coordString = `${selectedLocation[0].toFixed(5)}, ${selectedLocation[1].toFixed(5)}`;

  const copyCoords = async () => {
    try {
      await navigator.clipboard.writeText(coordString);
      setCopiedCoords(true);
      window.setTimeout(() => setCopiedCoords(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-modal-title"
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl border border-red-500/40 bg-white p-6 shadow-2xl dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-red-600 text-white shrink-0">
              <ShieldAlert className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h2 id="help-modal-title" className="text-lg font-extrabold text-slate-900 dark:text-white">
                Central de Ayuda y Emergencia · Tomé–Menque
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Llamada directa a servicios oficiales y coordenadas exactas para despacho.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de ayuda"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Copyable GPS Coordinates */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
          <div>
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Su Ubicación Evaluada (Lat, Lon)</div>
            <div className="font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums">{coordString}</div>
          </div>
          <button
            type="button"
            onClick={copyCoords}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 min-h-[42px]"
          >
            {copiedCoords ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            {copiedCoords ? 'Copiadas' : 'Copiar Coordenadas'}
          </button>
        </div>

        {/* Direct Call Buttons */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {EMERGENCY_DIRECTORY.map((item) => (
            <a
              key={item.code}
              href={`tel:${item.tel}`}
              className={`flex items-center justify-between gap-3 rounded-lg border p-3 transition-colors min-h-[54px] ${
                item.priority
                  ? 'border-red-200 bg-red-50/70 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:hover:bg-red-950/70'
                  : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{item.name}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{item.scope}</div>
                </div>
              </div>
              <span className="font-mono text-lg font-extrabold text-red-700 dark:text-red-400 tabular-nums">
                {item.code}
              </span>
            </a>
          ))}
        </div>

        {/* Differentiated Acoustic Emergency Sirens */}
        <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Volume2 className="h-4 w-4 text-amber-600" aria-hidden="true" />
              Alarmas Sonoras Diferenciadas (Señal de Evacuación)
            </span>
            {playingType && (
              <button
                type="button"
                onClick={onStopSiren}
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
              >
                <VolumeX className="h-3.5 w-3.5" /> Detener
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onPlaySiren('tsunami')}
              className="rounded-lg border border-sky-300 bg-sky-50 px-3 py-2.5 text-xs font-semibold text-sky-900 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-100 min-h-[42px]"
            >
              Sirena Tsunami
            </button>
            <button
              type="button"
              onClick={() => onPlaySiren('incendio')}
              className="rounded-lg border border-orange-300 bg-orange-50 px-3 py-2.5 text-xs font-semibold text-orange-900 hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-100 min-h-[42px]"
            >
              Sirena Incendio
            </button>
            <button
              type="button"
              onClick={() => onPlaySiren('sismo')}
              className="rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-xs font-semibold text-red-900 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/60 dark:text-red-100 min-h-[42px]"
            >
              Tono Sismo / SAE
            </button>
          </div>
        </div>

        {/* Radio Fallback */}
        <div className="mt-4 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
          <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mb-1">
            <Radio className="h-4 w-4 text-violet-600" aria-hidden="true" />
            Frecuencias de Emergencia (Sin Internet)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-slate-600 dark:text-slate-300">
            {LOCAL_RADIO_CHANNELS.map((ch) => (
              <div key={ch.freq}>
                <strong>{ch.freq}</strong> · {ch.band}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
