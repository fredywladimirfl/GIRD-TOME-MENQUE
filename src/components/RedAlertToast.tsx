import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Megaphone, Square, Volume2, VolumeX, X } from 'lucide-react';
import { isSpeechSupported, speakAlertText, stopSpeechAlert, subscribeSpeechState } from '../utils/speechAlert';
import type { ActiveAlert, HazardType } from '../types/gird';

interface RedAlertToastProps {
  redAlerts: ActiveAlert[];
  isAlarmPlaying: boolean;
  isAlarmSilenced: boolean;
  onSilenceAlarm: () => void;
  onReplayAlarm: (hazard: HazardType) => void;
  onGoToDetail: () => void;
  onDismiss?: () => void;
}

export const RedAlertToast: React.FC<RedAlertToastProps> = ({
  redAlerts,
  isAlarmPlaying,
  isAlarmSilenced,
  onSilenceAlarm,
  onReplayAlarm,
  onGoToDetail,
  onDismiss,
}) => {
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  useEffect(() => subscribeSpeechState(setSpeakingId), []);

  if (redAlerts.length === 0) return null;

  const primary = redAlerts[0];
  const extraCount = redAlerts.length - 1;
  const speechId = `red-toast-${primary.id}`;
  const isSpeaking = speakingId === speechId;
  const issuedTime = new Date(primary.issuedAt).toLocaleTimeString('es-CL', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const handleToggleVoice = () => {
    if (isSpeaking) {
      stopSpeechAlert();
    } else {
      speakAlertText(
        speechId,
        `Alerta Roja ${primary.source}. Sector ${primary.sector}. ${primary.title}. ${primary.actionRequired}`
      );
    }
  };

  return (
    <div
      role="alert"
      aria-live="assertive"
      aria-atomic="true"
      className="fixed top-16 right-3 sm:top-[72px] sm:right-5 z-[60] w-[calc(100vw-1.5rem)] sm:w-[410px] rounded-xl border-2 border-red-500 bg-red-950/95 text-white shadow-2xl backdrop-blur-md print:hidden"
    >
      <div className="p-4 space-y-3">
        {/* Top Kicker & Dismiss */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="h-5 w-5 text-red-300 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-[11px] font-bold text-red-200 tabular-nums">
                <span>ALERTA ROJA</span>
                <span aria-hidden="true">·</span>
                <span>{primary.source}</span>
                <span aria-hidden="true">·</span>
                <span>{issuedTime} h</span>
                {extraCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>+{extraCount} más</span>
                  </>
                )}
              </div>
              <h2 className="font-display text-sm font-extrabold leading-snug text-white">
                {primary.title}
              </h2>
            </div>
          </div>

          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Ocultar notificación temporalmente"
              className="rounded-md p-1.5 text-red-200 hover:bg-red-900/80 hover:text-white shrink-0"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Sector & Immediate Action */}
        <div className="space-y-1 text-xs text-red-100 leading-relaxed">
          <div className="font-semibold text-white">Sector: {primary.sector}</div>
          <p className="text-red-100/95 line-clamp-2">{primary.actionRequired}</p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-red-800/80">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onSilenceAlarm}
              disabled={isAlarmSilenced && !isAlarmPlaying}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold whitespace-nowrap shrink-0 min-h-[38px] transition-colors ${
                isAlarmSilenced && !isAlarmPlaying
                  ? 'border-red-700 bg-red-900/60 text-red-200 cursor-default'
                  : 'border-red-300 bg-red-900 text-white hover:bg-red-800'
              }`}
            >
              <VolumeX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{isAlarmSilenced && !isAlarmPlaying ? 'Silenciada' : 'Silenciar'}</span>
            </button>

            {isAlarmSilenced && !isAlarmPlaying && (
              <button
                type="button"
                onClick={() => onReplayAlarm(primary.hazard)}
                aria-label="Reactivar sirena de alarma"
                title="Reactivar sirena"
                className="inline-flex items-center justify-center rounded-lg border border-red-700 bg-red-900/50 p-2 text-red-100 hover:bg-red-800 min-h-[38px] min-w-[38px]"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            {isSpeechSupported() && (
              <button
                type="button"
                onClick={handleToggleVoice}
                aria-pressed={isSpeaking}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/60 bg-red-900/70 px-2.5 py-2 text-xs font-bold text-white hover:bg-red-800 whitespace-nowrap shrink-0 min-h-[38px]"
              >
                {isSpeaking ? (
                  <Square className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Megaphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{isSpeaking ? 'Detener voz' : 'Escuchar'}</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onGoToDetail}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-extrabold text-red-950 hover:bg-red-50 whitespace-nowrap shrink-0 min-h-[38px] shadow-xs"
          >
            <span>Ir al detalle</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
