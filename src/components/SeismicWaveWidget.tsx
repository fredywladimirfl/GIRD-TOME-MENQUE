import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ChevronDown, ChevronUp, Crosshair, Radio } from 'lucide-react';
import type { EarthquakeEvent } from '../types/gird';

interface SeismicWaveWidgetProps {
  earthquakes: EarthquakeEvent[];
  onFocusQuake?: (eq: EarthquakeEvent) => void;
  onCenterTome?: () => void;
  className?: string;
}

interface EnrichedQuake {
  event: EarthquakeEvent;
  distanceToTomeKm: number;
  bearingDeg: number;
  cardinal: string;
  radarX: number;
  radarY: number;
}

const TOME_LAT = -36.6176;
const TOME_LON = -72.9569;
const RADAR_SIZE = 68;
const RADAR_CENTER = RADAR_SIZE / 2;
const RADAR_MAX_R = 28;

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

function bearingFromTomeDeg(lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const lat1 = toRad(TOME_LAT);
  const lat2Rad = toRad(lat2);
  const dLon = toRad(lon2 - TOME_LON);
  const y = Math.sin(dLon) * Math.cos(lat2Rad);
  const x = Math.cos(lat1) * Math.sin(lat2Rad) - Math.sin(lat1) * Math.cos(lat2Rad) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function bearingToCardinal(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  return dirs[Math.round(deg / 45) % 8];
}

function formatRelativeAge(isoTime: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(isoTime).getTime());
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `hace ${hrs} h`;
  const days = Math.floor(hrs / 24);
  return `hace ${days} d`;
}

function getQuakeVisualMeta(eq: EarthquakeEvent, distanceKm: number): {
  stroke: string;
  fill: string;
  textClass: string;
  severityLabel: string;
  waveDurationSec: number;
} {
  if (eq.tsunamiEvaluation === 'alerta_tsunami' || eq.magnitude >= 6.0) {
    return {
      stroke: '#dc2626',
      fill: '#ef4444',
      textClass: 'text-red-700 dark:text-red-400',
      severityLabel: eq.tsunamiEvaluation === 'alerta_tsunami' ? 'Alerta Tsunami' : 'Sismo Mayor',
      waveDurationSec: 1.35,
    };
  }
  if (eq.tsunamiEvaluation === 'evaluacion_shoa' || eq.magnitude >= 4.5 || distanceKm <= 60) {
    return {
      stroke: '#ea580c',
      fill: '#f97316',
      textClass: 'text-orange-700 dark:text-orange-400',
      severityLabel: eq.tsunamiEvaluation === 'evaluacion_shoa' ? 'Eval. SHOA' : 'Perceptible Biobío',
      waveDurationSec: 1.85,
    };
  }
  return {
    stroke: '#0284c7',
    fill: '#0ea5e9',
    textClass: 'text-sky-700 dark:text-sky-400',
    severityLabel: 'Sin peligro tsunami',
    waveDurationSec: 2.5,
  };
}

function buildWaveformPath(phase: number, magnitude: number, distanceKm: number): string {
  const width = 200;
  const height = 20;
  const mid = height / 2;
  const proximityFactor = Math.max(0.32, Math.min(1.1, 160 / Math.max(35, distanceKm)));
  const amp = Math.max(1.6, Math.min(7.5, ((magnitude - 1.8) * 1.45) * proximityFactor));
  const freq = 0.14 + Math.min(0.14, magnitude * 0.02);

  const pts: string[] = [];
  for (let x = 0; x <= width; x += 4) {
    const normX = x / width;
    // P-wave + S-wave packet envelope traveling across the strip
    const packetCenter = ((phase * 0.22) % 1.3) - 0.15;
    const distFromPacket = Math.abs(normX - packetCenter);
    const envelope = Math.exp(-Math.pow(distFromPacket / 0.19, 2));
    const secondaryEnvelope = Math.exp(-Math.pow(Math.abs(normX - ((packetCenter + 0.45) % 1.15)) / 0.14, 2)) * 0.45;
    const wave =
      Math.sin(x * freq - phase * 2.8) * (0.22 + envelope * 0.95 + secondaryEnvelope) +
      Math.sin(x * (freq * 2.15) - phase * 4.4) * (envelope * 0.35);
    const y = mid + wave * amp;
    pts.push(`${x === 0 ? 'M' : 'L'}${x},${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

export const SeismicWaveWidget: React.FC<SeismicWaveWidgetProps> = ({
  earthquakes,
  onFocusQuake,
  onCenterTome,
  className = '',
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const pathRef = useRef<SVGPathElement | null>(null);

  const enrichedQuakes = useMemo<EnrichedQuake[]>(() => {
    const live = earthquakes.filter((e) => e.source !== 'Histórico 27F');
    const sourceList = live.length > 0 ? live : earthquakes;

    const mapped = sourceList.map((event) => {
      const distanceToTomeKm = haversineKm(TOME_LAT, TOME_LON, event.lat, event.lon);
      const bearingDeg = bearingFromTomeDeg(event.lat, event.lon);
      const rad = (bearingDeg * Math.PI) / 180;
      // Logarithmic radial mapping so events at 25–350 km sit cleanly on the scope
      const r = Math.min(RADAR_MAX_R - 3, Math.max(5, Math.log10(1 + distanceToTomeKm) * 9.8));
      const radarX = RADAR_CENTER + Math.sin(rad) * r;
      const radarY = RADAR_CENTER - Math.cos(rad) * r;
      return {
        event,
        distanceToTomeKm,
        bearingDeg,
        cardinal: bearingToCardinal(bearingDeg),
        radarX,
        radarY,
      };
    });

    const nearTome = mapped.filter((q) => q.distanceToTomeKm <= 350);
    const ordered =
      nearTome.length > 0
        ? nearTome.sort((a, b) => new Date(b.event.time).getTime() - new Date(a.event.time).getTime())
        : mapped.sort((a, b) => a.distanceToTomeKm - b.distanceToTomeKm);

    return ordered.slice(0, 5);
  }, [earthquakes]);

  const activeQuake = useMemo(() => {
    if (enrichedQuakes.length === 0) return null;
    if (selectedId) {
      const match = enrichedQuakes.find((q) => q.event.id === selectedId);
      if (match) return match;
    }
    return enrichedQuakes[0];
  }, [enrichedQuakes, selectedId]);

  const activeVisual = useMemo(() => {
    if (!activeQuake) {
      return {
        stroke: '#0284c7',
        fill: '#0ea5e9',
        textClass: 'text-sky-700 dark:text-sky-400',
        severityLabel: 'Vigilancia CSN / USGS',
        waveDurationSec: 2.8,
      };
    }
    return getQuakeVisualMeta(activeQuake.event, activeQuake.distanceToTomeKm);
  }, [activeQuake]);

  // Animate dynamic P/S wave trace smoothly via requestAnimationFrame
  useEffect(() => {
    const pathEl = pathRef.current;
    if (!pathEl || collapsed) return;

    const mag = activeQuake?.event.magnitude ?? 2.6;
    const dist = activeQuake?.distanceToTomeKm ?? 180;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      pathEl.setAttribute('d', buildWaveformPath(1.2, mag, dist));
      return;
    }

    let rafId = 0;
    let lastTick = 0;
    let phase = 0;

    const animate = (ts: number) => {
      if (ts - lastTick >= 38) {
        lastTick = ts;
        phase += 0.11;
        pathEl.setAttribute('d', buildWaveformPath(phase, mag, dist));
      }
      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeQuake, collapsed]);

  const nearCount = useMemo(
    () =>
      earthquakes.filter(
        (e) => e.source !== 'Histórico 27F' && haversineKm(TOME_LAT, TOME_LON, e.lat, e.lon) <= 350
      ).length,
    [earthquakes]
  );

  return (
    <aside
      aria-label="Monitor de onda sísmica en tiempo real cerca de Tomé"
      className={`rounded-xl border border-slate-200/95 bg-white/95 text-slate-900 shadow-lg backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100 ${className}`}
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 border-b border-slate-200/80 dark:border-slate-800">
        <div className="flex items-center gap-1 min-w-0">
          <Radio className={`h-3 w-3 shrink-0 ${activeVisual.textClass}`} aria-hidden="true" />
          <span className="text-[11px] font-bold truncate">Onda Sísmica</span>
          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
            · {nearCount > 0 ? `${nearCount}` : 'CSN'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expandir widget de onda sísmica' : 'Minimizar widget de onda sísmica'}
          className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white shrink-0"
        >
          {collapsed ? (
            <>
              <span>Ver</span>
              <ChevronUp className="h-3 w-3" aria-hidden="true" />
            </>
          ) : (
            <ChevronDown className="h-3 w-3" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Minimized single-line summary */}
      {collapsed ? (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]">
          {activeQuake ? (
            <>
              <span className="font-mono font-extrabold tabular-nums">
                M{activeQuake.event.magnitude.toFixed(1)}{' '}
                <span className="font-sans font-medium text-slate-600 dark:text-slate-300">
                  · {activeQuake.distanceToTomeKm} km
                </span>
              </span>
              {onFocusQuake && (
                <button
                  type="button"
                  onClick={() => onFocusQuake(activeQuake.event)}
                  className="text-[10px] font-semibold text-sky-700 hover:underline dark:text-sky-400 shrink-0"
                >
                  Ver
                </button>
              )}
            </>
          ) : (
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              Sin sismos M2.5+ cercanos
            </span>
          )}
        </div>
      ) : (
        <div className="p-2 space-y-1.5">
          {/* Top split: Radial Seismic Wave Radar + Active Quake Readout */}
          <div className="flex items-center gap-2">
            {/* Radial Wave Scope centered on Tomé */}
            <div className="relative shrink-0">
              <svg
                width={RADAR_SIZE}
                height={RADAR_SIZE}
                viewBox={`0 0 ${RADAR_SIZE} ${RADAR_SIZE}`}
                role="img"
                aria-label="Radar radial de ondas sísmicas alrededor de Tomé"
                className="rounded-full bg-slate-950/95 border border-slate-700/80 shadow-inner"
              >
                {/* Concentric distance rings */}
                <circle cx={RADAR_CENTER} cy={RADAR_CENTER} r={9} fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth="0.7" />
                <circle cx={RADAR_CENTER} cy={RADAR_CENTER} r={18} fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth="0.7" strokeDasharray="2 2" />
                <circle cx={RADAR_CENTER} cy={RADAR_CENTER} r={RADAR_MAX_R} fill="none" stroke="rgba(148,163,184,0.28)" strokeWidth="0.8" />

                {/* Crosshair axes */}
                <line x1={RADAR_CENTER} y1={3} x2={RADAR_CENTER} y2={RADAR_SIZE - 3} stroke="rgba(148,163,184,0.18)" strokeWidth="0.7" />
                <line x1={3} y1={RADAR_CENTER} x2={RADAR_SIZE - 3} y2={RADAR_CENTER} stroke="rgba(148,163,184,0.18)" strokeWidth="0.7" />

                {/* Cardinal hints */}
                <text x={RADAR_CENTER} y={8} textAnchor="middle" fill="#94a3b8" fontSize="5.5" fontFamily="monospace">
                  N
                </text>
                <text x={RADAR_SIZE - 5.5} y={RADAR_CENTER + 1.8} textAnchor="middle" fill="#94a3b8" fontSize="5.5" fontFamily="monospace">
                  E
                </text>

                {/* Tomé ambient scan wave when idle */}
                {!activeQuake && (
                  <g transform={`translate(${RADAR_CENTER}, ${RADAR_CENTER})`} style={{ '--wave-duration': '2.8s' } as React.CSSProperties}>
                    <circle r={9} fill="none" stroke="#38bdf8" strokeWidth="1" className="gird-seismic-ring-1" />
                    <circle r={9} fill="none" stroke="#38bdf8" strokeWidth="0.8" className="gird-seismic-ring-2" />
                  </g>
                )}

                {/* Secondary nearby quakes */}
                {enrichedQuakes.map((item) => {
                  const isSelected = activeQuake?.event.id === item.event.id;
                  if (isSelected) return null;
                  const vis = getQuakeVisualMeta(item.event, item.distanceToTomeKm);
                  return (
                    <g
                      key={item.event.id}
                      transform={`translate(${item.radarX.toFixed(1)}, ${item.radarY.toFixed(1)})`}
                      className="cursor-pointer"
                      onClick={() => setSelectedId(item.event.id)}
                    >
                      <circle r={4.5} fill="none" stroke={vis.stroke} strokeWidth="0.8" opacity="0.45" />
                      <circle r={2} fill={vis.fill} stroke="#ffffff" strokeWidth="0.6" />
                    </g>
                  );
                })}

                {/* Active quake with dynamic triple expanding seismic wave rings */}
                {activeQuake && (
                  <g
                    transform={`translate(${activeQuake.radarX.toFixed(1)}, ${activeQuake.radarY.toFixed(1)})`}
                    style={{ '--wave-duration': `${activeVisual.waveDurationSec}s` } as React.CSSProperties}
                  >
                    <circle r={8} fill="none" stroke={activeVisual.stroke} strokeWidth="1.2" className="gird-seismic-ring-1" />
                    <circle r={8} fill="none" stroke={activeVisual.stroke} strokeWidth="1" className="gird-seismic-ring-2" />
                    <circle r={8} fill="none" stroke={activeVisual.stroke} strokeWidth="0.8" className="gird-seismic-ring-3" />
                    <circle r={3.2} fill={activeVisual.fill} stroke="#ffffff" strokeWidth="1" />
                  </g>
                )}

                {/* Tomé reference point in center */}
                <circle
                  cx={RADAR_CENTER}
                  cy={RADAR_CENTER}
                  r={2.2}
                  fill="#38bdf8"
                  stroke="#0f172a"
                  strokeWidth="0.8"
                />
                <text
                  x={RADAR_CENTER}
                  y={RADAR_CENTER + 7.5}
                  textAnchor="middle"
                  fill="#e2e8f0"
                  fontSize="4.8"
                  fontWeight="700"
                  fontFamily="monospace"
                >
                  TOMÉ
                </text>
              </svg>
            </div>

            {/* Active Quake Readout */}
            <div className="min-w-0 flex-1 space-y-0.5">
              {activeQuake ? (
                <>
                  <div className="flex items-baseline justify-between gap-1">
                    <span className={`font-mono text-sm font-extrabold leading-none tabular-nums ${activeVisual.textClass}`}>
                      M{activeQuake.event.magnitude.toFixed(1)}
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                      {formatRelativeAge(activeQuake.event.time)}
                    </span>
                  </div>
                  <div className="text-[10px] font-semibold text-slate-900 dark:text-white truncate" title={activeQuake.event.place}>
                    {activeQuake.event.place}
                  </div>
                  <div className="font-mono text-[10px] text-slate-600 dark:text-slate-300 tabular-nums">
                    {activeQuake.distanceToTomeKm} km {activeQuake.cardinal} · {activeQuake.event.depthKm} km
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[9px]">
                    <span className={`font-semibold truncate ${activeVisual.textClass}`}>
                      {activeVisual.severityLabel}
                    </span>
                    <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0">
                      {activeQuake.event.source}
                    </span>
                  </div>
                </>
              ) : (
                <div className="space-y-0.5">
                  <div className="text-[11px] font-bold text-slate-900 dark:text-white">Sin sismos recientes</div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                    Escucha CSN / USGS activa.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Real-Time Dynamic Seismic Waveform Trace */}
          <div className="rounded-md border border-slate-200/80 bg-slate-950 px-2 py-1 dark:border-slate-800">
            <div className="flex items-center justify-between text-[9px] font-mono text-slate-400 mb-0.5">
              <span className="inline-flex items-center gap-1">
                <Activity className="h-2.5 w-2.5 text-sky-400" aria-hidden="true" />
                Onda P/S
              </span>
              <span className="tabular-nums">
                {activeQuake ? `${activeQuake.distanceToTomeKm} km` : 'Base'}
              </span>
            </div>
            <svg
              width="100%"
              height="20"
              viewBox="0 0 200 20"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="block"
            >
              <line x1="0" y1="10" x2="200" y2="10" stroke="rgba(148,163,184,0.22)" strokeWidth="0.7" strokeDasharray="3 3" />
              <path
                ref={pathRef}
                d={buildWaveformPath(0, activeQuake?.event.magnitude ?? 2.6, activeQuake?.distanceToTomeKm ?? 180)}
                fill="none"
                stroke={activeVisual.fill}
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          {/* Quake Switcher & Map Action Footer */}
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1 overflow-x-auto" role="group" aria-label="Seleccionar sismo reciente cercano a Tomé">
              {enrichedQuakes.slice(0, 3).map((q) => {
                const isSelected = activeQuake?.event.id === q.event.id;
                return (
                  <button
                    key={q.event.id}
                    type="button"
                    onClick={() => setSelectedId(q.event.id)}
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums transition-colors whitespace-nowrap shrink-0 min-h-[24px] ${
                      isSelected
                        ? 'bg-slate-900 text-white dark:bg-sky-600'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    M{q.event.magnitude.toFixed(1)}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {activeQuake && onFocusQuake && (
                <button
                  type="button"
                  onClick={() => onFocusQuake(activeQuake.event)}
                  className="inline-flex items-center gap-0.5 rounded border border-sky-300 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-900 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200 whitespace-nowrap min-h-[24px]"
                >
                  <Crosshair className="h-2.5 w-2.5" aria-hidden="true" />
                  Ver
                </button>
              )}
              {onCenterTome && (
                <button
                  type="button"
                  onClick={onCenterTome}
                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap min-h-[24px]"
                >
                  Tomé
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
