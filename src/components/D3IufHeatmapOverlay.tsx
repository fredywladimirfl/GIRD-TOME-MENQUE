import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import * as d3 from 'd3';
import { Flame, Pause, Play, RotateCcw, Sparkles, X } from 'lucide-react';
import type { HistoricalIufFirePoint, HistoricalIufSector } from '../types/gird';

export type HistoricalPeriodFilter = 'all' | '2023' | 'recent_24_25' | '2017_2022' | 'year_step';

export const HISTORICAL_YEARS_SEQUENCE = [2017, 2019, 2021, 2023, 2024, 2025] as const;

const SEVERITY_COLORS: Record<HistoricalIufFirePoint['severity'], string> = {
  critica: '#991b1b',
  alta: '#ea580c',
  media: '#d97706',
  baja: '#ca8a04',
};

const SEVERITY_LABELS: Record<HistoricalIufFirePoint['severity'], string> = {
  critica: 'Crítica',
  alta: 'Alta',
  media: 'Media',
  baja: 'Baja',
};

interface ProjectedPoint {
  x: number;
  y: number;
  weight: number;
  raw: HistoricalIufFirePoint;
}

interface D3IufHeatmapOverlayProps {
  map: L.Map | null;
  visible: boolean;
  points: HistoricalIufFirePoint[];
  bandwidthPx: number;
  opacity: number;
  showOriginPoints: boolean;
  selectedPointId: string | null;
  onSelectPoint: (point: HistoricalIufFirePoint | null) => void;
}

export const D3IufHeatmapOverlay: React.FC<D3IufHeatmapOverlayProps> = ({
  map,
  visible,
  points,
  bandwidthPx,
  opacity,
  showOriginPoints,
  selectedPointId,
  onSelectPoint,
}) => {
  const svgElRef = useRef<SVGSVGElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const renderD3Overlay = useCallback(() => {
    const svgEl = svgElRef.current;
    if (!map || !svgEl) return;

    const svg = d3.select(svgEl);

    if (!visible) {
      svg.style('display', 'none');
      svg.selectAll('*').remove();
      return;
    }

    svg.style('display', 'block');

    const size = map.getSize();
    if (size.x <= 0 || size.y <= 0) return;

    const topLeft = map.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(svgEl as unknown as HTMLElement, topLeft);

    svg
      .attr('width', size.x)
      .attr('height', size.y)
      .style('width', `${size.x}px`)
      .style('height', `${size.y}px`);

    svg.selectAll('*').remove();

    if (points.length === 0) return;

    const zoom = map.getZoom();
    const zoomScale = Math.max(0.55, Math.min(1.85, Math.pow(1.22, zoom - 13)));
    const effectiveBandwidth = Math.max(12, bandwidthPx * zoomScale);
    const pad = effectiveBandwidth * 2.2;

    const projectedAll: ProjectedPoint[] = points.map((pt) => {
      const cPt = map.latLngToContainerPoint([pt.lat, pt.lon]);
      return {
        x: cPt.x,
        y: cPt.y,
        weight: pt.weight,
        raw: pt,
      };
    });

    const projectedInViewport = projectedAll.filter(
      (p) => p.x >= -pad && p.y >= -pad && p.x <= size.x + pad && p.y <= size.y + pad
    );

    if (projectedInViewport.length === 0) return;

    // 1. D3 Kernel Density Estimation (KDE) Contours
    const densityGenerator = d3
      .contourDensity<ProjectedPoint>()
      .x((d) => d.x)
      .y((d) => d.y)
      .weight((d) => d.weight)
      .size([size.x, size.y])
      .cellSize(4)
      .bandwidth(effectiveBandwidth)
      .thresholds(12);

    const contours = densityGenerator(projectedInViewport);
    const maxDensity = d3.max(contours, (c) => c.value) ?? 0.001;

    const colorScale = d3
      .scaleSequential((t) => d3.interpolateYlOrRd(0.2 + t * 0.8))
      .domain([0, maxDensity]);

    const pathGenerator = d3.geoPath();

    const contourGroup = svg
      .append('g')
      .attr('class', 'd3-iuf-contours')
      .style('pointer-events', 'none');

    contourGroup
      .selectAll('path')
      .data(contours)
      .join('path')
      .attr('d', (d) => pathGenerator(d) || '')
      .attr('fill', (d) => colorScale(d.value))
      .attr('fill-opacity', (d) => {
        const norm = maxDensity > 0 ? d.value / maxDensity : 0;
        return Math.min(0.88, opacity * (0.28 + 0.72 * Math.pow(norm, 0.75)));
      })
      .attr('stroke', (d) => {
        const c = d3.color(colorScale(d.value));
        return c ? c.darker(0.35).formatHex() : '#9a3412';
      })
      .attr('stroke-width', 0.7)
      .attr('stroke-opacity', Math.min(0.65, opacity * 0.65));

    // 2. Optional D3 Interactive Origin Points
    if (showOriginPoints) {
      const pointsGroup = svg.append('g').attr('class', 'd3-iuf-origin-points');

      pointsGroup
        .selectAll('circle')
        .data(projectedInViewport, (d) => (d as ProjectedPoint).raw.id)
        .join('circle')
        .attr('cx', (d) => d.x)
        .attr('cy', (d) => d.y)
        .attr('r', (d) => {
          const base = Math.max(4.5, Math.min(11, 3.8 + Math.sqrt(d.raw.hectaresAffected) * 0.25));
          return d.raw.id === selectedPointId ? base + 2.5 : base;
        })
        .attr('fill', (d) => (d.raw.isLiveReport ? '#ec4899' : SEVERITY_COLORS[d.raw.severity]))
        .attr('fill-opacity', 0.92)
        .attr('stroke', (d) => (d.raw.id === selectedPointId ? '#fef08a' : '#ffffff'))
        .attr('stroke-width', (d) => (d.raw.id === selectedPointId ? 2.5 : 1.4))
        .style('pointer-events', 'auto')
        .style('cursor', 'pointer')
        .on('click', (event: MouseEvent, d: ProjectedPoint) => {
          event.stopPropagation();
          onSelectPoint(d.raw);
        })
        .append('title')
        .text(
          (d) =>
            `${d.raw.seasonLabel} · ${d.raw.sector} (${d.raw.subSector}) — ${d.raw.hectaresAffected} ha · ${d.raw.fuelType}`
        );
    }
  }, [map, visible, points, bandwidthPx, opacity, showOriginPoints, selectedPointId, onSelectPoint]);

  // Mount / unmount the D3 SVG inside Leaflet's overlayPane
  useEffect(() => {
    if (!map) return;

    const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svgEl.setAttribute('class', 'leaflet-d3-iuf-heatmap leaflet-zoom-hide');
    svgEl.style.position = 'absolute';
    svgEl.style.top = '0';
    svgEl.style.left = '0';
    svgEl.style.pointerEvents = 'none';
    svgEl.style.zIndex = '340';
    svgElRef.current = svgEl;

    const overlayPane = map.getPanes().overlayPane;
    overlayPane.appendChild(svgEl);

    const scheduleRender = () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        renderD3Overlay();
      });
    };

    const handleZoomStart = () => {
      if (svgElRef.current) {
        svgElRef.current.style.opacity = '0.25';
      }
    };

    const handleZoomEnd = () => {
      if (svgElRef.current) {
        svgElRef.current.style.opacity = '1';
      }
      renderD3Overlay();
    };

    map.on('move', scheduleRender);
    map.on('moveend viewreset resize', renderD3Overlay);
    map.on('zoomstart', handleZoomStart);
    map.on('zoomend', handleZoomEnd);

    renderD3Overlay();

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      map.off('move', scheduleRender);
      map.off('moveend viewreset resize', renderD3Overlay);
      map.off('zoomstart', handleZoomStart);
      map.off('zoomend', handleZoomEnd);
      if (svgEl.parentNode) {
        svgEl.parentNode.removeChild(svgEl);
      }
      svgElRef.current = null;
    };
  }, [map, renderD3Overlay]);

  // Trigger re-render when parameters/data change
  useEffect(() => {
    renderD3Overlay();
  }, [renderD3Overlay]);

  return null;
};

interface D3IufHeatmapPanelProps {
  visible: boolean;
  onToggleVisible: () => void;
  allPoints: HistoricalIufFirePoint[];
  filteredPoints: HistoricalIufFirePoint[];
  periodFilter: HistoricalPeriodFilter;
  onChangePeriodFilter: (next: HistoricalPeriodFilter) => void;
  activeStepYear: number;
  onChangeStepYear: (year: number) => void;
  isPlayingTimeline: boolean;
  onTogglePlayTimeline: () => void;
  sectorFilter: 'Todos' | HistoricalIufSector;
  onChangeSectorFilter: (sector: 'Todos' | HistoricalIufSector) => void;
  includeLiveSmoke: boolean;
  onToggleIncludeLiveSmoke: () => void;
  liveSmokeCount: number;
  showOriginPoints: boolean;
  onToggleShowOriginPoints: () => void;
  bandwidthPx: number;
  onChangeBandwidthPx: (val: number) => void;
  opacity: number;
  onChangeOpacity: (val: number) => void;
  selectedPoint: HistoricalIufFirePoint | null;
  onSelectPoint: (pt: HistoricalIufFirePoint | null) => void;
  onFocusSectorOnMap: (sector: HistoricalIufSector) => void;
}

export const D3IufHeatmapPanel: React.FC<D3IufHeatmapPanelProps> = ({
  visible,
  onToggleVisible,
  allPoints,
  filteredPoints,
  periodFilter,
  onChangePeriodFilter,
  activeStepYear,
  onChangeStepYear,
  isPlayingTimeline,
  onTogglePlayTimeline,
  sectorFilter,
  onChangeSectorFilter,
  includeLiveSmoke,
  onToggleIncludeLiveSmoke,
  liveSmokeCount,
  showOriginPoints,
  onToggleShowOriginPoints,
  bandwidthPx,
  onChangeBandwidthPx,
  opacity,
  onChangeOpacity,
  selectedPoint,
  onSelectPoint,
  onFocusSectorOnMap,
}) => {
  const colorbarSvgRef = useRef<SVGSVGElement | null>(null);
  const sectorBarSvgRef = useRef<SVGSVGElement | null>(null);

  const summaryStats = useMemo(() => {
    const totalHa = filteredPoints.reduce((acc, p) => acc + p.hectaresAffected, 0);
    const criticalCount = filteredPoints.filter(
      (p) => p.severity === 'critica' || p.severity === 'alta'
    ).length;

    const sectorMap = new Map<
      HistoricalIufSector,
      { sector: HistoricalIufSector; count: number; hectares: number; weightSum: number }
    >();

    const sectorOrder: HistoricalIufSector[] = [
      'Rafael',
      'Menque',
      'Tomé Centro',
      'Dichato',
      'Punta de Parra',
      'Cocholguín',
      'Coliumo',
    ];
    sectorOrder.forEach((sec) => {
      sectorMap.set(sec, { sector: sec, count: 0, hectares: 0, weightSum: 0 });
    });

    filteredPoints.forEach((p) => {
      const entry = sectorMap.get(p.sector);
      if (entry) {
        entry.count += 1;
        entry.hectares += p.hectaresAffected;
        entry.weightSum += p.weight;
      }
    });

    const sectors = Array.from(sectorMap.values()).sort((a, b) => b.count - a.count || b.hectares - a.hectares);
    return { totalHa, criticalCount, sectors };
  }, [filteredPoints]);

  // 1. D3 Continuous Colorbar SVG
  useEffect(() => {
    const el = colorbarSvgRef.current;
    if (!el) return;

    const width = 300;
    const height = 34;
    const marginLeft = 8;
    const marginRight = 8;
    const barWidth = width - marginLeft - marginRight;

    const svg = d3.select(el);
    svg.selectAll('*').remove();

    const defs = svg.append('defs');
    const gradId = 'd3-iuf-colorbar-grad';
    const linearGrad = defs
      .append('linearGradient')
      .attr('id', gradId)
      .attr('x1', '0%')
      .attr('x2', '100%');

    const stops = d3.range(0, 1.01, 0.1);
    stops.forEach((t) => {
      linearGrad
        .append('stop')
        .attr('offset', `${Math.round(t * 100)}%`)
        .attr('stop-color', d3.interpolateYlOrRd(0.2 + t * 0.8));
    });

    svg
      .append('rect')
      .attr('x', marginLeft)
      .attr('y', 4)
      .attr('width', barWidth)
      .attr('height', 10)
      .attr('rx', 3)
      .attr('fill', `url(#${gradId})`)
      .attr('stroke', 'rgba(100,116,139,0.35)')
      .attr('stroke-width', 0.8);

    const scale = d3.scaleLinear().domain([0, 100]).range([marginLeft, marginLeft + barWidth]);
    const axis = d3
      .axisBottom(scale)
      .tickValues([0, 25, 50, 75, 100])
      .tickSize(3)
      .tickFormat((v) => {
        if (v === 0) return 'Baja';
        if (v === 50) return 'Media';
        if (v === 100) return 'Crítica';
        return '';
      });

    const axisG = svg
      .append('g')
      .attr('transform', 'translate(0, 15)')
      .call(axis);

    axisG.select('.domain').remove();
    axisG.selectAll('line').attr('stroke', 'currentColor').attr('stroke-opacity', 0.45);
    axisG
      .selectAll('text')
      .attr('fill', 'currentColor')
      .style('font-size', '10px')
      .style('font-family', 'ui-monospace, SFMono-Regular, monospace');
  }, [filteredPoints.length, visible]);

  // 2. D3 Horizontal Sector Concentration Bar Chart SVG
  useEffect(() => {
    const el = sectorBarSvgRef.current;
    if (!el) return;

    const data = summaryStats.sectors;
    const width = 460;
    const height = 196;
    const margin = { top: 6, right: 88, bottom: 8, left: 108 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    const svg = d3.select(el);
    svg.selectAll('*').remove();

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const maxCount = Math.max(1, d3.max(data, (d) => d.count) ?? 1);
    const x = d3.scaleLinear().domain([0, maxCount]).range([0, innerW]);
    const y = d3
      .scaleBand<HistoricalIufSector>()
      .domain(data.map((d) => d.sector))
      .range([0, innerH])
      .padding(0.28);

    const barColorScale = d3
      .scaleSequential((t) => d3.interpolateYlOrRd(0.28 + t * 0.68))
      .domain([0, maxCount]);

    const rows = g
      .selectAll('g.d3-sector-row')
      .data(data, (d) => (d as { sector: HistoricalIufSector }).sector)
      .join('g')
      .attr('class', 'd3-sector-row')
      .style('cursor', 'pointer')
      .on('click', (_ev: MouseEvent, d) => {
        const nextSector = sectorFilter === d.sector ? 'Todos' : d.sector;
        onChangeSectorFilter(nextSector);
        if (nextSector !== 'Todos') {
          onFocusSectorOnMap(d.sector);
        }
      });

    // Background track
    rows
      .append('rect')
      .attr('x', 0)
      .attr('y', (d) => y(d.sector) ?? 0)
      .attr('width', innerW)
      .attr('height', y.bandwidth())
      .attr('rx', 3)
      .attr('fill', 'currentColor')
      .attr('fill-opacity', 0.06);

    // Value bar
    rows
      .append('rect')
      .attr('x', 0)
      .attr('y', (d) => y(d.sector) ?? 0)
      .attr('width', (d) => (d.count > 0 ? Math.max(6, x(d.count)) : 0))
      .attr('height', y.bandwidth())
      .attr('rx', 3)
      .attr('fill', (d) => (d.count > 0 ? barColorScale(d.count) : '#cbd5e1'))
      .attr('stroke', (d) => (sectorFilter === d.sector ? '#0f172a' : 'none'))
      .attr('stroke-width', 1.5);

    // Sector labels on left
    rows
      .append('text')
      .attr('x', -8)
      .attr('y', (d) => (y(d.sector) ?? 0) + y.bandwidth() / 2)
      .attr('dy', '0.35em')
      .attr('text-anchor', 'end')
      .attr('fill', 'currentColor')
      .style('font-size', '11px')
      .style('font-weight', (d) => (sectorFilter === d.sector || d.sector === 'Menque' ? '700' : '500'))
      .text((d) => d.sector);

    // Count + hectares on right
    rows
      .append('text')
      .attr('x', innerW + 8)
      .attr('y', (d) => (y(d.sector) ?? 0) + y.bandwidth() / 2)
      .attr('dy', '0.35em')
      .attr('text-anchor', 'start')
      .attr('fill', 'currentColor')
      .style('font-size', '10.5px')
      .style('font-family', 'ui-monospace, SFMono-Regular, monospace')
      .text((d) => `${d.count} · ${Math.round(d.hectares)} ha`);
  }, [summaryStats, sectorFilter, onChangeSectorFilter, onFocusSectorOnMap]);

  return (
    <div
      className="border-t border-slate-200 bg-white px-4 py-4 dark:border-slate-800 dark:bg-slate-900 space-y-4"
      aria-label="Mapa de calor histórico IUF con D3 para Tomé y Menque"
    >
      {/* Header & Main Toggle */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Flame className="h-4 w-4 text-orange-600 dark:text-orange-400 shrink-0" aria-hidden="true" />
            Mapa de Calor Histórico IUF (D3 KDE) · Tomé y Menque
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
            Densidad kernel bidimensional (<span className="font-mono">d3.contourDensity</span>) de focos históricos en interfaz urbano-forestal (2017–2025).{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100">
              {filteredPoints.length}/{allPoints.length} focos · {Math.round(summaryStats.totalHa).toLocaleString('es-CL')} ha · {summaryStats.criticalCount} críticos/altos
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleVisible}
            aria-pressed={visible}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
              visible
                ? 'bg-orange-700 text-white hover:bg-orange-600'
                : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
            }`}
          >
            {visible ? 'Capa D3 Activa' : 'Activar Capa D3'}
          </button>

          <button
            type="button"
            onClick={onTogglePlayTimeline}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
              isPlayingTimeline
                ? 'border-amber-500 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            {isPlayingTimeline ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                Pausar ({activeStepYear})
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Animar evolución
              </>
            )}
          </button>
        </div>
      </div>

      {/* Period Filter & Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar período histórico IUF">
          {(
            [
              ['all', 'Todas (2017–2025)'],
              ['2023', 'Temporada 2023'],
              ['recent_24_25', 'Recientes 2024–2025'],
              ['2017_2022', 'Base 2017–2022'],
            ] as [HistoricalPeriodFilter, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => onChangePeriodFilter(key)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                periodFilter === key
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
          {periodFilter === 'year_step' && (
            <span className="font-mono text-xs font-bold text-orange-700 dark:text-orange-400 px-2 tabular-nums">
              Hasta año {activeStepYear}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showOriginPoints}
              onChange={onToggleShowOriginPoints}
              className="h-3.5 w-3.5 rounded border-slate-300"
            />
            Puntos de origen IUF
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeLiveSmoke}
              onChange={onToggleIncludeLiveSmoke}
              className="h-3.5 w-3.5 rounded border-slate-300"
            />
            Sumar reportes humo/VIIRS ({liveSmokeCount})
          </label>
        </div>
      </div>

      {/* Year Step Scrubber (shown during year_step or anytime user wants to inspect progression) */}
      {periodFilter === 'year_step' && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 dark:border-amber-900 dark:bg-amber-950/30">
          <span className="text-[11px] font-semibold text-amber-950 dark:text-amber-200 flex items-center gap-1">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Corte acumulado:
          </span>
          {HISTORICAL_YEARS_SEQUENCE.map((yr) => (
            <button
              key={yr}
              type="button"
              onClick={() => onChangeStepYear(yr)}
              className={`rounded px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                activeStepYear === yr
                  ? 'bg-orange-700 text-white'
                  : 'bg-white text-slate-700 border border-amber-200 hover:bg-amber-100 dark:bg-slate-900 dark:text-slate-300 dark:border-amber-800'
              }`}
            >
              {yr}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onChangePeriodFilter('all')}
            className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 hover:text-slate-950 dark:text-slate-300"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Ver todo
          </button>
        </div>
      )}

      {/* Sliders + D3 Colorbar + D3 Sector Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 pt-1">
        {/* Left: Kernel Controls & D3 Colorbar (5 cols) */}
        <div className="xl:col-span-5 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50 space-y-3">
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="block">
              <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 font-mono tabular-nums mb-1">
                Radio Kernel D3: {bandwidthPx} px
              </span>
              <input
                type="range"
                min={18}
                max={60}
                step={2}
                value={bandwidthPx}
                onChange={(e) => onChangeBandwidthPx(Number(e.target.value))}
                className="w-full accent-orange-600"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 font-mono tabular-nums mb-1">
                Opacidad: {Math.round(opacity * 100)}%
              </span>
              <input
                type="range"
                min={0.25}
                max={0.9}
                step={0.05}
                value={opacity}
                onChange={(e) => onChangeOpacity(Number(e.target.value))}
                className="w-full accent-orange-600"
              />
            </label>
          </div>

          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Escala D3 de Densidad Histórica (YlOrRd)
            </div>
            <svg
              ref={colorbarSvgRef}
              viewBox="0 0 300 34"
              className="w-full max-w-[300px] h-[34px] text-slate-600 dark:text-slate-300 overflow-visible"
              role="img"
              aria-label="Escala de colores D3 de densidad de incendios IUF"
            />
          </div>

          {/* Selected Point Inspector */}
          {selectedPoint ? (
            <div className="rounded-lg border border-orange-300 bg-white p-2.5 dark:border-orange-800 dark:bg-slate-900 text-xs space-y-1">
              <div className="flex items-start justify-between gap-2">
                <div className="font-bold text-slate-900 dark:text-white">
                  {selectedPoint.seasonLabel} · {selectedPoint.sector}
                </div>
                <button
                  type="button"
                  onClick={() => onSelectPoint(null)}
                  aria-label="Cerrar detalle de foco histórico"
                  className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="text-[11px] text-slate-700 dark:text-slate-300 font-medium">
                {selectedPoint.subSector} · {selectedPoint.fuelType}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                Severidad <strong className="text-orange-700 dark:text-orange-400">{SEVERITY_LABELS[selectedPoint.severity]}</strong> ·{' '}
                <span className="font-mono tabular-nums font-semibold">{selectedPoint.hectaresAffected} ha</span> ·{' '}
                {selectedPoint.causeCategory}
              </div>
              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                Fuente: {selectedPoint.source}
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              Toque cualquier punto de origen en el mapa para inspeccionar hectáreas afectadas, combustible y fuente CONAF/FIRMS, o haga clic en una barra sectorial para enfocar la zona.
            </p>
          )}
        </div>

        {/* Right: D3 Sector Concentration Bar Chart (7 cols) */}
        <div className="xl:col-span-7 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              Concentración por Sector IUF (clic en barra para filtrar y centrar mapa)
            </span>
            {sectorFilter !== 'Todos' && (
              <button
                type="button"
                onClick={() => onChangeSectorFilter('Todos')}
                className="text-[11px] font-semibold text-sky-700 hover:underline dark:text-sky-400"
              >
                Mostrar todos los sectores
              </button>
            )}
          </div>
          <svg
            ref={sectorBarSvgRef}
            viewBox="0 0 460 196"
            className="w-full h-[196px] text-slate-700 dark:text-slate-200"
            role="img"
            aria-label="Gráfico D3 de concentración histórica de focos IUF por sector en Tomé y Menque"
          />
        </div>
      </div>
    </div>
  );
};
