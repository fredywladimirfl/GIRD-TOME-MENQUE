import React, { useEffect, useState } from 'react';
import { Activity, MapPin, Megaphone, Square, Volume2, VolumeX, Waves, X } from 'lucide-react';
import { isSpeechSupported, speakAlertText, stopSpeechAlert, subscribeSpeechState } from '../utils/speechAlert';
import type { EarthquakeEvent, SeismicThresholdMag } from '../types/gird';

interface MajorEarthquakeAlertToastProps {
  quake: EarthquakeEvent | null;
  isSimulated?: boolean;
  thresholdMag?: SeismicThresholdMag;
  isAlarmPlaying: boolean;
  onSilenceAlarm: () => void;
  onReplayAlarm: () => void;
  onInspectOnMap: (coords: [number, number]) => void;
  onDismiss: () => void;
}

export const MajorEarthquakeAlertToast: React.FC<MajorEarthquakeAlertToastProps> = ({
  quake,
  isSimulated = false,
  thresholdMag = 4,
  isAlarmPlaying,
  onSilenceAlarm,
  onReplayAlarm,
  onInspectOnMap,
  onDismiss,
}) => {
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  useEffect(() => subscribeSpeechState(setSpeakingId), []);

  if (!quake) return null;

  const isCritical =
    quake.magnitude >= 5.5 || quake.tsunamiEvaluation === 'alerta_tsunami';
  const isModerateOrClose =
    !isCritical && (quake.magnitude >= 4.5 || quake.distanceToMenqueKm <= 150);

  const containerStyle = isCritical
    ? 'border-red-500 bg-red-950/95 gird-alert-rojo-pulse'
    : isModerateOrClose
      ? 'border-orange-500 bg-orange-950/95'
      : 'border-amber-400 bg-slate-950/95';

  const magBadgeStyle = isCritical
    ? 'bg-red-600 text-white border-red-300'
    : isModerateOrClose
      ? 'bg-orange-600 text-white border-orange-300'
      : 'bg-amber-500 text-slate-950 border-amber-200';

  const formattedTime = new Date(quake.time).toLocaleTimeString('es-CL', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const tsunamiNote =
    quake.tsunamiEvaluation === 'alerta_tsunami'
      ? 'Alerta de Tsunami SHOA: evacuar hacia Zona Segura (> 30 msnm).'
      : quake.tsunamiEvaluation === 'evaluacion_shoa'
        ? 'SHOA en evaluación de posible amenaza costera.'
        : quake.distanceToMenqueKm <= 150
          ? `Sismo > ${thresholdMag}.0° cercano a Tomé–Menque: verificar gas, agua y entorno.`
          : 'Sin peligro de tsunami para costas de Chile (CSN/SHOA).';

  const speechId = `quake-toast-${quake.id}`;
  const isSpeaking = speakingId === speechId;
  const handleToggleVoice = () => {
    if (isSpeaking) {
      stopSpeechAlert();
    } else {
      speakAlertText(
        speechId,
        `${isSimulated ? 'Simulacro de sismo. ' : 'Aviso sísmico inmediato. '}Magnitud ${quake.magnitude.toFixed(1)}. Epicentro: ${quake.place}. A ${quake.distanceToMenqueKm} kilómetros de Menque, profundidad ${quake.depthKm} kilómetros. ${tsunamiNote}`
      );
    }
  };

  return (
    <div
      role="alert"
      aria-live="assertive"
      aria-atomic="true"
      className={`fixed bottom-20 right-3 lg:bottom-5 lg:right-5 z-[58] w-[calc(100vw-1.5rem)] sm:w-[420px] rounded-xl border-2 text-white shadow-2xl backdrop-blur-md print:hidden ${containerStyle}`}
    >
      <div className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`flex h-11 w-14 shrink-0 flex-col items-center justify-center rounded-lg border font-mono font-extrabold tabular-nums ${magBadgeStyle}`}
            >
              <span className="text-[10px] leading-none opacity-85">MAG</span>
              <span className="text-base leading-tight">
                {quake.magnitude.toFixed(1)}
              </span>
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-[11px] font-bold text-amber-200 tabular-nums">
                <Activity className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {isSimulated
                    ? `SIMULACRO SISMO > ${thresholdMag}.0°`
                    : `AVISO SÍSMICO INMEDIATO (> ${thresholdMag}.0°)`}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formattedTime} h</span>
              </div>
              <h2 className="font-display text-sm font-extrabold leading-snug text-white">
                {quake.place}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Cerrar aviso sísmico"
            className="rounded-md p-1.5 text-slate-300 hover:bg-white/10 hover:text-white shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-lg bg-black/25 px-3 py-2 font-mono text-[11px] tabular-nums">
          <div>
            <span className="block text-[10px] text-slate-300">Dist. Menque</span>
            <span className="font-bold text-white">{quake.distanceToMenqueKm} km</span>
          </div>
          <div>
            <span className="block text-[10px] text-slate-300">Profundidad</span>
            <span className="font-bold text-white">{quake.depthKm} km</span>
          </div>
          <div>
            <span className="block text-[10px] text-slate-300">Fuente</span>
            <span className="font-bold text-white">{quake.source}</span>
          </div>
        </div>

        <p className="flex items-start gap-1.5 text-xs text-slate-100 leading-relaxed">
          <Waves className="h-3.5 w-3.5 mt-0.5 shrink-0 text-amber-300" aria-hidden="true" />
          <span>{tsunamiNote}</span>
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/15">
          <div className="flex flex-wrap items-center gap-1.5">
            {isAlarmPlaying ? (
              <button
                type="button"
                onClick={onSilenceAlarm}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/30 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20 min-h-[38px]"
              >
                <VolumeX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Silenciar
              </button>
            ) : (
              <button
                type="button"
                onClick={onReplayAlarm}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/30 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20 min-h-[38px]"
              >
                <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Tono
              </button>
            )}

            {isSpeechSupported() && (
              <button
                type="button"
                onClick={handleToggleVoice}
                aria-pressed={isSpeaking}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/60 bg-amber-500/20 px-2.5 py-2 text-xs font-bold text-amber-100 hover:bg-amber-500/30 min-h-[38px]"
              >
                {isSpeaking ? (
                  <Square className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Megaphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                {isSpeaking ? 'Detener' : 'Escuchar'}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              onInspectOnMap([quake.lat, quake.lon]);
              onDismiss();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-extrabold text-slate-950 hover:bg-slate-100 min-h-[38px]"
          >
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Ver en mapa
          </button>
        </div>
      </div>
    </div>
  );
};
