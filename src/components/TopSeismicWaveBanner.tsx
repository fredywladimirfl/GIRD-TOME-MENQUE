import React, { useMemo } from 'react';
import { Activity, Crosshair, Eye, EyeOff, RefreshCw, Waves } from 'lucide-react';
import { haversineDistanceMeters } from '../data/tomeMenqueGeoJson';
import type { EarthquakeEvent } from '../types/gird';

interface TopSeismicWaveBannerProps {
  earthquakes: EarthquakeEvent[];
  selectedQuakeId: string | null;
  onSelectQuake: (eq: EarthquakeEvent) => void;
  onFocusQuake: (eq: EarthquakeEvent) => void;
  showLeafletWaves: boolean;
  onToggleLeafletWaves: () => void;
  quakesLayerVisible: boolean;
  onEnableQuakesLayer: () => void;
  isRefreshing?: boolean;
  onRefresh?: () => void;
}

const TOME_LAT = -36.6176;
const TOME_LON = -72.9569;

const WAVE_BAR_HEIGHTS = [0.42, 0.78, 0.56, 0.96, 0.68, 1.0, 0.74, 0.88, 0.52, 0.84, 0.48, 0.66];

function formatRelativeAgeEs(iso: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `hace ${hrs} h`;
  const days = Math.floor(hrs / 24);
  return `hace ${days} d`;
}

function getSeismicSeverityTheme(eq: EarthquakeEvent, distKm: number) {
  if (eq.tsunamiEvaluation === 'alerta_tsunami' || eq.magnitude >= 5.5) {
    return {
      containerClass:
        'border-red-200 bg-red-50/90 dark:border-red-900/70 dark:bg-red-950/45',
      accentText: 'text-red-700 dark:text-red-300',
      strokeHex: '#dc2626',
      coreBg: 'bg-red-600 text-white',
      barBg: 'bg-red-600 dark:bg-red-400',
      waveDurationSec: 1.35,
      barDurationSec: 0.85,
      statusLabel:
        eq.tsunamiEvaluation === 'alerta_tsunami'
          ? 'Alerta Tsunami SHOA'
          : 'Sismo Mayor M5.5+',
    };
  }
  if (eq.tsunamiEvaluation === 'evaluacion_shoa' || eq.magnitude >= 4.0 || distKm <= 80) {
    return {
      containerClass:
        'border-orange-200 bg-orange-50/85 dark:border-orange-900/70 dark:bg-orange-950/40',
      accentText: 'text-orange-700 dark:text-orange-300',
      strokeHex: '#ea580c',
      coreBg: 'bg-orange-600 text-white',
      barBg: 'bg-orange-600 dark:bg-orange-400',
      waveDurationSec: 1.8,
      barDurationSec: 1.15,
      statusLabel:
        eq.tsunamiEvaluation === 'evaluacion_shoa'
          ? 'En evaluación SHOA'
          : 'Onda M2.5+ Cercana',
    };
  }
  return {
    containerClass:
      'border-sky-200 bg-sky-50/85 dark:border-sky-900/60 dark:bg-sky-950/35',
    accentText: 'text-sky-700 dark:text-sky-300',
    strokeHex: '#0284c7',
    coreBg: 'bg-sky-600 text-white',
    barBg: 'bg-sky-600 dark:bg-sky-400',
    waveDurationSec: 2.35,
    barDurationSec: 1.4,
    statusLabel: 'Evento M2.5+ Activo',
  };
}

export const TopSeismicWaveBanner: React.FC<TopSeismicWaveBannerProps> = ({
  earthquakes,
  selectedQuakeId,
  onSelectQuake,
  onFocusQuake,
  showLeafletWaves,
  onToggleLeafletWaves,
  quakesLayerVisible,
  onEnableQuakesLayer,
  isRefreshing = false,
  onRefresh,
}) => {
  const m25PlusQuakes = useMemo(() => {
    const live = earthquakes.filter(
      (eq) => eq.magnitude >= 2.5 && eq.source !== 'Histórico 27F'
    );
    const pool = live.length > 0 ? live : earthquakes.filter((eq) => eq.magnitude >= 2.5);
    return [...pool]
      .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
      .slice(0, 4);
  }, [earthquakes]);

  const activeQuake = useMemo(() => {
    if (m25PlusQuakes.length === 0) return null;
    if (selectedQuakeId) {
      const match = m25PlusQuakes.find((q) => q.id === selectedQuakeId);
      if (match) return match;
    }
    return m25PlusQuakes[0];
  }, [m25PlusQuakes, selectedQuakeId]);

  if (!activeQuake) {
    return (
      <div
        role="status"
        aria-label="Estado de ondas sísmicas M2.5+"
        className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Waves className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          <span className="font-medium truncate">
            Sin eventos sísmicos M2.5+ recientes en la red CSN / USGS · Animación de ondas sísmicas en espera
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Umbral activo: M ≥ 2.5
          </span>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap shrink-0 min-h-[30px]"
            >
              <RefreshCw className={`h-3 w-3 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              {isRefreshing ? 'Actualizando...' : 'Actualizar Sismos'}
            </button>
          )}
        </div>
      </div>
    );
  }

  const distToTomeKm =
    Math.round((haversineDistanceMeters(TOME_LAT, TOME_LON, activeQuake.lat, activeQuake.lon) / 1000) * 10) /
    10;
  const theme = getSeismicSeverityTheme(activeQuake, distToTomeKm);

  return (
    <section
      aria-label="Widget superior de animación de ondas sísmicas M2.5+"
      className={`border-b px-3 py-1.5 transition-colors ${theme.containerClass}`}
    >
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2">
        {/* Left: CSS Keyframe Concentric Epicenter + Waveform Oscillator + Event Telemetry */}
        <div className="flex items-center gap-2.5 min-w-0">
          {/* CSS Keyframe Concentric Seismic Ripple Emitter */}
          <div
            className="relative flex h-8 w-8 shrink-0 items-center justify-center"
            style={{ '--wave-duration': `${theme.waveDurationSec}s` } as React.CSSProperties}
            aria-hidden="true"
          >
            <svg width="32" height="32" viewBox="0 0 32 32" className="overflow-visible">
              <g transform="translate(16, 16)">
                <circle
                  r="8"
                  fill="none"
                  stroke={theme.strokeHex}
                  strokeWidth="1.4"
                  className="gird-seismic-ring-1"
                />
                <circle
                  r="8"
                  fill="none"
                  stroke={theme.strokeHex}
                  strokeWidth="1.1"
                  className="gird-seismic-ring-2"
                />
                <circle
                  r="8"
                  fill="none"
                  stroke={theme.strokeHex}
                  strokeWidth="0.9"
                  className="gird-seismic-ring-3"
                />
              </g>
            </svg>
            <span
              className={`absolute flex h-6 w-6 items-center justify-center rounded-full font-mono text-[9px] font-extrabold shadow-xs tabular-nums ${theme.coreBg}`}
            >
              {activeQuake.magnitude.toFixed(1)}
            </span>
          </div>

          {/* CSS Keyframe Dynamic Seismic Waveform Strip */}
          <div
            className="hidden sm:flex relative h-7 w-16 shrink-0 items-center justify-between gap-[1.5px] overflow-hidden rounded border border-slate-300/80 bg-slate-950 px-1 py-0.5 dark:border-slate-700"
            style={
              {
                '--bar-duration': `${theme.barDurationSec}s`,
                '--sweep-duration': `${theme.waveDurationSec * 1.1}s`,
              } as React.CSSProperties
            }
            aria-hidden="true"
          >
            <div className="gird-top-wave-sweep pointer-events-none absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-transparent via-sky-400/25 to-transparent" />
            {WAVE_BAR_HEIGHTS.map((hRatio, idx) => (
              <span
                key={idx}
                className={`gird-top-wave-bar w-[3px] rounded-xs ${theme.barBg}`}
                style={{
                  height: `${Math.round(hRatio * 18)}px`,
                  animationDelay: `${(idx * 0.09).toFixed(2)}s`,
                }}
              />
            ))}
          </div>

          {/* Unboxed Typographic Telemetry */}
          <div className="min-w-0 leading-tight">
            <div className="flex flex-wrap items-center gap-x-1.5 text-[10px]">
              <span className={`inline-flex items-center gap-1 font-bold ${theme.accentText}`}>
                <Activity className="h-3 w-3 shrink-0" aria-hidden="true" />
                {theme.statusLabel}
              </span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span className="font-mono font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                {formatRelativeAgeEs(activeQuake.time)}
              </span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {distToTomeKm} km a Tomé · Prof. {activeQuake.depthKm} km
              </span>
            </div>

            <div className="text-[11px] font-bold text-slate-900 dark:text-white truncate">
              Sismo M{activeQuake.magnitude.toFixed(1)} · {activeQuake.place}
              <span className="font-normal text-slate-500 dark:text-slate-400">
                {' '}({activeQuake.source})
              </span>
            </div>
          </div>
        </div>

        {/* Right: Event Switcher + Leaflet Layer Wave Controls */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {m25PlusQuakes.length > 1 && (
            <div
              className="flex items-center gap-0.5 rounded-md border border-slate-200/90 bg-white/80 p-0.5 dark:border-slate-700 dark:bg-slate-900/80"
              role="group"
              aria-label="Seleccionar evento sísmico M2.5+"
            >
              {m25PlusQuakes.map((q) => {
                const isSelected = q.id === activeQuake.id;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onSelectQuake(q)}
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums transition-colors whitespace-nowrap shrink-0 min-h-[26px] ${
                      isSelected
                        ? 'bg-slate-900 text-white dark:bg-sky-600'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    M{q.magnitude.toFixed(1)}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              if (!quakesLayerVisible) onEnableQuakesLayer();
              onToggleLeafletWaves();
            }}
            aria-pressed={showLeafletWaves && quakesLayerVisible}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[28px] ${
              showLeafletWaves && quakesLayerVisible
                ? 'border-sky-300 bg-white text-sky-900 hover:bg-sky-100 dark:border-sky-800 dark:bg-slate-900 dark:text-sky-200 dark:hover:bg-slate-800'
                : 'border-slate-300 bg-white/70 text-slate-600 hover:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {showLeafletWaves && quakesLayerVisible ? (
              <Eye className="h-3 w-3 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            ) : (
              <EyeOff className="h-3 w-3" aria-hidden="true" />
            )}
            Ondas
          </button>

          <button
            type="button"
            onClick={() => onFocusQuake(activeQuake)}
            className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 whitespace-nowrap shrink-0 min-h-[28px]"
          >
            <Crosshair className="h-3 w-3" aria-hidden="true" />
            Epicentro
          </button>

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              title="Consultar ahora feeds CSN, EMSC Biobío y USGS"
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white/85 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[28px]"
            >
              <RefreshCw className={`h-3 w-3 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              {isRefreshing ? 'Sinc...' : 'Actualizar'}
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
