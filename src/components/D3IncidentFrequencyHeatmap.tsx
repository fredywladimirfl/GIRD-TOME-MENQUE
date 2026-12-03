import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { Activity, Flame, Layers, MapPin, Navigation } from 'lucide-react';
import { HISTORICAL_IUF_FIRES } from '../data/historicalIufFires';
import { haversineDistanceMeters } from '../data/tomeMenqueGeoJson';
import type {
  AlertLevel,
  CommunityReport,
  ThermalAnomaly,
} from '../types/gird';
import type { DashboardTargetView } from './SummaryDashboardPanel';

type MacroZone = 'menque' | 'tome';
type MacroFilter = 'todos' | 'menque' | 'tome';
type HeatmapMetric = 'frequency' | 'intensity';

interface SectorDefinition {
  id: string;
  label: string;
  shortLabel: string;
  macro: MacroZone;
  macroLabel: string;
  coords: [number, number];
}

const HEATMAP_SECTORS: SectorDefinition[] = [
  {
    id: 'menque_alto',
    label: 'Menque Alto',
    shortLabel: 'Menque Alto',
    macro: 'menque',
    macroLabel: 'Menque',
    coords: [-36.5065, -72.9195],
  },
  {
    id: 'menque_bajo',
    label: 'Menque Bajo / Centro',
    shortLabel: 'Menque Bajo',
    macro: 'menque',
    macroLabel: 'Menque',
    coords: [-36.5098, -72.9268],
  },
  {
    id: 'tome_centro',
    label: 'Tomé Centro',
    shortLabel: 'Tomé Centro',
    macro: 'tome',
    macroLabel: 'Tomé',
    coords: [-36.6176, -72.9569],
  },
  {
    id: 'dichato',
    label: 'Dichato y Pingueral',
    shortLabel: 'Dichato',
    macro: 'tome',
    macroLabel: 'Tomé',
    coords: [-36.5445, -72.9335],
  },
  {
    id: 'coliumo',
    label: 'Coliumo',
    shortLabel: 'Coliumo',
    macro: 'tome',
    macroLabel: 'Tomé',
    coords: [-36.5565, -72.957],
  },
  {
    id: 'cocholgue',
    label: 'Cocholguín',
    shortLabel: 'Cocholguín',
    macro: 'tome',
    macroLabel: 'Tomé',
    coords: [-36.5935, -72.9765],
  },
  {
    id: 'punta_parra',
    label: 'Punta de Parra',
    shortLabel: 'Punta de Parra',
    macro: 'tome',
    macroLabel: 'Tomé',
    coords: [-36.658, -72.9755],
  },
  {
    id: 'rafael',
    label: 'Rafael (Interior)',
    shortLabel: 'Rafael',
    macro: 'tome',
    macroLabel: 'Tomé',
    coords: [-36.6285, -72.796],
  },
];

const PERIOD_COLUMNS = [
  { id: '2017', label: '2017' },
  { id: '2019', label: '2019' },
  { id: '2021', label: '2021' },
  { id: '2023', label: '2023' },
  { id: '2024', label: '2024' },
  { id: '2025', label: '2025' },
  { id: 'actual', label: 'Actual (Red)' },
] as const;

type PeriodId = (typeof PERIOD_COLUMNS)[number]['id'];

export interface NormalizedIncidentRecord {
  id: string;
  sectorId: string;
  macro: MacroZone;
  periodId: PeriodId;
  title: string;
  sourceKind: 'historico_iuf' | 'reporte_vecinal' | 'foco_viirs';
  sourceLabel: string;
  severity: 'critica' | 'alta' | 'media' | 'baja';
  intensityScore: number;
  hectaresAffected?: number;
  dateLabel: string;
}

interface CellAggregate {
  sector: SectorDefinition;
  periodId: PeriodId;
  periodLabel: string;
  count: number;
  intensityTotal: number;
  hectaresTotal: number;
  records: NormalizedIncidentRecord[];
}

interface D3IncidentFrequencyHeatmapProps {
  reports: CommunityReport[];
  thermalAnomalies: ThermalAnomaly[];
  onNavigate: (view: DashboardTargetView) => void;
  onSelectSector: (coords: [number, number], weatherLoc: 'menque' | 'tome') => void;
}

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function resolveSectorId(
  sectorText: string,
  subSectorText: string,
  lat?: number,
  lon?: number
): string {
  const combined = `${normalizeText(sectorText)} ${normalizeText(subSectorText)}`;

  if (combined.includes('menque')) {
    if (
      combined.includes('alto') ||
      combined.includes('quebrada norte') ||
      combined.includes('cortafuego')
    ) {
      return 'menque_alto';
    }
    if (
      combined.includes('bajo') ||
      combined.includes('centro') ||
      combined.includes('cruce') ||
      combined.includes('sede apr')
    ) {
      return 'menque_bajo';
    }
    if (typeof lat === 'number' && typeof lon === 'number') {
      return lon > -72.922 ? 'menque_alto' : 'menque_bajo';
    }
    return 'menque_bajo';
  }
  if (combined.includes('dichato') || combined.includes('pingueral')) return 'dichato';
  if (combined.includes('coliumo')) return 'coliumo';
  if (combined.includes('cochol')) return 'cocholgue';
  if (combined.includes('parra')) return 'punta_parra';
  if (combined.includes('rafael') || combined.includes('santa ana')) return 'rafael';
  if (
    combined.includes('tome') ||
    combined.includes('bellavista') ||
    combined.includes('el santo') ||
    combined.includes('frutillares') ||
    combined.includes('california') ||
    combined.includes('navidad')
  ) {
    return 'tome_centro';
  }

  if (typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon)) {
    let bestId = 'tome_centro';
    let bestDist = Infinity;
    for (const s of HEATMAP_SECTORS) {
      const dist = haversineDistanceMeters(lat, lon, s.coords[0], s.coords[1]);
      if (dist < bestDist) {
        bestDist = dist;
        bestId = s.id;
      }
    }
    return bestId;
  }

  return 'tome_centro';
}

function mapAlertLevelToSeverity(level: AlertLevel): NormalizedIncidentRecord['severity'] {
  if (level === 'rojo') return 'critica';
  if (level === 'naranja') return 'alta';
  if (level === 'amarillo') return 'media';
  return 'baja';
}

function severityWeight(sev: NormalizedIncidentRecord['severity']): number {
  switch (sev) {
    case 'critica':
      return 4;
    case 'alta':
      return 3;
    case 'media':
      return 2;
    case 'baja':
      return 1;
  }
}

export const D3IncidentFrequencyHeatmap: React.FC<D3IncidentFrequencyHeatmapProps> = ({
  reports,
  thermalAnomalies,
  onNavigate,
  onSelectSector,
}) => {
  const [macroFilter, setMacroFilter] = useState<MacroFilter>('todos');
  const [metric, setMetric] = useState<HeatmapMetric>('frequency');
  const [includeLiveSources, setIncludeLiveSources] = useState<boolean>(true);
  const [selectedCellKey, setSelectedCellKey] = useState<string | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{
    cell: CellAggregate;
    clientX: number;
    clientY: number;
  } | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [chartWidth, setChartWidth] = useState<number>(760);

  // Sync SVG palette with root dark class changes
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const syncTheme = () => {
      setIsDark(document.documentElement.classList.contains('dark'));
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  // Responsive container measurement
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateWidth = () => {
      const next = Math.max(540, Math.floor(el.clientWidth));
      setChartWidth(next);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Build unified normalized dataset from system records
  const allIncidents = useMemo<NormalizedIncidentRecord[]>(() => {
    const items: NormalizedIncidentRecord[] = [];

    for (const hist of HISTORICAL_IUF_FIRES) {
      const sectorId = resolveSectorId(hist.sector, hist.subSector, hist.lat, hist.lon);
      const sectorDef = HEATMAP_SECTORS.find((s) => s.id === sectorId) || HEATMAP_SECTORS[0];
      const periodId = String(hist.year) as PeriodId;
      items.push({
        id: hist.id,
        sectorId,
        macro: sectorDef.macro,
        periodId,
        title: `${hist.subSector} (${hist.causeCategory})`,
        sourceKind: 'historico_iuf',
        sourceLabel: hist.source,
        severity: hist.severity,
        intensityScore: Math.max(severityWeight(hist.severity), Math.round(Math.sqrt(hist.hectaresAffected))),
        hectaresAffected: hist.hectaresAffected,
        dateLabel: hist.seasonLabel,
      });
    }

    if (includeLiveSources) {
      for (const rep of reports) {
        const sectorId = resolveSectorId(rep.sector, rep.title, rep.lat, rep.lon);
        const sectorDef = HEATMAP_SECTORS.find((s) => s.id === sectorId) || HEATMAP_SECTORS[0];
        const sev = mapAlertLevelToSeverity(rep.severity);
        items.push({
          id: `rep-${rep.id}`,
          sectorId,
          macro: sectorDef.macro,
          periodId: 'actual',
          title: `${rep.title} (${rep.sector})`,
          sourceKind: 'reporte_vecinal',
          sourceLabel: `Red Vecinal · ${rep.reporterName}`,
          severity: sev,
          intensityScore: severityWeight(sev),
          dateLabel: new Date(rep.createdAt).toLocaleDateString('es-CL', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          }),
        });
      }

      for (const anom of thermalAnomalies) {
        const sectorId = resolveSectorId(anom.sector, anom.source, anom.lat, anom.lon);
        const sectorDef = HEATMAP_SECTORS.find((s) => s.id === sectorId) || HEATMAP_SECTORS[0];
        const sev: NormalizedIncidentRecord['severity'] =
          anom.frpMw >= 25 ? 'critica' : anom.frpMw >= 12 ? 'alta' : 'media';
        items.push({
          id: `viirs-${anom.id}`,
          sectorId,
          macro: sectorDef.macro,
          periodId: 'actual',
          title: `Anomalía térmica ${anom.frpMw.toFixed(1)} MW (${anom.sector})`,
          sourceKind: 'foco_viirs',
          sourceLabel: anom.source,
          severity: sev,
          intensityScore: severityWeight(sev),
          dateLabel: new Date(anom.detectedAt).toLocaleDateString('es-CL', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          }),
        });
      }
    }

    return items;
  }, [reports, thermalAnomalies, includeLiveSources]);

  const visibleSectors = useMemo(() => {
    if (macroFilter === 'todos') return HEATMAP_SECTORS;
    return HEATMAP_SECTORS.filter((s) => s.macro === macroFilter);
  }, [macroFilter]);

  const macroSummary = useMemo(() => {
    const menqueInc = allIncidents.filter((i) => i.macro === 'menque');
    const tomeInc = allIncidents.filter((i) => i.macro === 'tome');
    const totalCount = Math.max(1, allIncidents.length);

    const menqueHa = menqueInc.reduce((acc, cur) => acc + (cur.hectaresAffected || 0), 0);
    const tomeHa = tomeInc.reduce((acc, cur) => acc + (cur.hectaresAffected || 0), 0);

    const tomeSectorCounts = new Map<string, number>();
    for (const i of tomeInc) {
      tomeSectorCounts.set(i.sectorId, (tomeSectorCounts.get(i.sectorId) || 0) + 1);
    }
    let topTomeSector = 'Rafael';
    let topTomeCount = 0;
    for (const [sid, count] of tomeSectorCounts.entries()) {
      if (count > topTomeCount) {
        topTomeCount = count;
        topTomeSector = HEATMAP_SECTORS.find((s) => s.id === sid)?.shortLabel || sid;
      }
    }

    return {
      total: allIncidents.length,
      menqueCount: menqueInc.length,
      menquePct: Math.round((menqueInc.length / totalCount) * 100),
      menqueHa: Math.round(menqueHa),
      menqueCritical: menqueInc.filter((i) => i.severity === 'critica' || i.severity === 'alta').length,
      tomeCount: tomeInc.length,
      tomePct: Math.round((tomeInc.length / totalCount) * 100),
      tomeHa: Math.round(tomeHa),
      topTomeSector,
      topTomeCount,
    };
  }, [allIncidents]);

  const matrixCells = useMemo<CellAggregate[]>(() => {
    const map = new Map<string, CellAggregate>();
    for (const sector of visibleSectors) {
      for (const period of PERIOD_COLUMNS) {
        map.set(`${sector.id}__${period.id}`, {
          sector,
          periodId: period.id,
          periodLabel: period.label,
          count: 0,
          intensityTotal: 0,
          hectaresTotal: 0,
          records: [],
        });
      }
    }

    for (const inc of allIncidents) {
      const key = `${inc.sectorId}__${inc.periodId}`;
      const cell = map.get(key);
      if (!cell) continue;
      cell.count += 1;
      cell.intensityTotal += inc.intensityScore;
      cell.hectaresTotal += inc.hectaresAffected || 0;
      cell.records.push(inc);
    }

    return Array.from(map.values());
  }, [visibleSectors, allIncidents]);

  const rowTotals = useMemo(() => {
    const totals = new Map<string, { count: number; intensity: number }>();
    for (const s of visibleSectors) {
      totals.set(s.id, { count: 0, intensity: 0 });
    }
    for (const cell of matrixCells) {
      const current = totals.get(cell.sector.id);
      if (!current) continue;
      current.count += cell.count;
      current.intensity += cell.intensityTotal;
    }
    return totals;
  }, [visibleSectors, matrixCells]);

  const selectedCell = useMemo(() => {
    if (selectedCellKey) {
      const found = matrixCells.find((c) => `${c.sector.id}__${c.periodId}` === selectedCellKey);
      if (found) return found;
    }
    // Default to peak cell so inspector always shows rich real data
    const sorted = [...matrixCells].sort((a, b) =>
      metric === 'frequency' ? b.count - a.count : b.intensityTotal - a.intensityTotal
    );
    return sorted[0] || null;
  }, [matrixCells, selectedCellKey, metric]);

  // Render D3 SVG heatmap matrix
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const margin = {
      top: 40,
      right: 92,
      bottom: 52,
      left: 158,
    };

    const rowHeight = 42;
    const innerWidth = Math.max(300, chartWidth - margin.left - margin.right);
    const innerHeight = visibleSectors.length * rowHeight;
    const totalHeight = margin.top + innerHeight + margin.bottom;

    svg
      .attr('width', chartWidth)
      .attr('height', totalHeight)
      .attr('viewBox', `0 0 ${chartWidth} ${totalHeight}`);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const xScale = d3
      .scaleBand<string>()
      .domain(PERIOD_COLUMNS.map((p) => p.id))
      .range([0, innerWidth])
      .padding(0.08);

    const yScale = d3
      .scaleBand<string>()
      .domain(visibleSectors.map((s) => s.id))
      .range([0, innerHeight])
      .padding(0.1);

    const getCellValue = (cell: CellAggregate) =>
      metric === 'frequency' ? cell.count : cell.intensityTotal;

    const maxCellVal = Math.max(1, d3.max(matrixCells, getCellValue) || 1);

    const colorInterpolator =
      macroFilter === 'menque' ? d3.interpolateOranges : d3.interpolateYlOrRd;

    const colorScale = d3
      .scaleSequential(colorInterpolator)
      .domain([0, maxCellVal]);

    const textPrimary = isDark ? '#e2e8f0' : '#0f172a';
    const textMuted = isDark ? '#94a3b8' : '#475569';
    const emptyFill = isDark ? '#0f172a' : '#f8fafc';
    const emptyStroke = isDark ? '#1e293b' : '#e2e8f0';
    const dividerStroke = isDark ? '#334155' : '#cbd5e1';

    // Top X-Axis (Periods)
    const periodLabels = new Map(PERIOD_COLUMNS.map((p) => [p.id, p.label]));
    const xAxisGroup = g
      .append('g')
      .attr('class', 'x-axis')
      .call(
        d3
          .axisTop(xScale)
          .tickSize(0)
          .tickFormat((d) => periodLabels.get(d as PeriodId) || d)
      );

    xAxisGroup.select('.domain').remove();
    xAxisGroup
      .selectAll('text')
      .style('font-size', '11px')
      .style('font-weight', '700')
      .style('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      .style('fill', (d) => (d === 'actual' ? (isDark ? '#38bdf8' : '#0369a1') : textPrimary))
      .attr('dy', '-8');

    // Macro-group separator band when both Menque and Tomé are shown
    const menqueRows = visibleSectors.filter((s) => s.macro === 'menque');
    const tomeRows = visibleSectors.filter((s) => s.macro === 'tome');

    if (menqueRows.length > 0 && tomeRows.length > 0) {
      const lastMenqueY = (yScale(menqueRows[menqueRows.length - 1].id) || 0) + yScale.bandwidth();
      const firstTomeY = yScale(tomeRows[0].id) || 0;
      const midY = (lastMenqueY + firstTomeY) / 2;

      g.append('line')
        .attr('x1', -margin.left + 8)
        .attr('x2', innerWidth + margin.right - 8)
        .attr('y1', midY)
        .attr('y2', midY)
        .attr('stroke', dividerStroke)
        .attr('stroke-width', 1.5)
        .attr('stroke-dasharray', '4 3');
    }

    // Left Y-Axis custom sector rows + macro accent bar
    const yAxisRows = g
      .selectAll('.y-row-label')
      .data(visibleSectors)
      .enter()
      .append('g')
      .attr('class', 'y-row-label')
      .attr('transform', (d) => `translate(0, ${yScale(d.id) || 0})`);

    // Macro indicator bar on left margin (amber for Menque, sky for Tomé)
    yAxisRows
      .append('rect')
      .attr('x', -margin.left + 8)
      .attr('y', 4)
      .attr('width', 4)
      .attr('height', Math.max(12, yScale.bandwidth() - 8))
      .attr('rx', 2)
      .attr('fill', (d) => (d.macro === 'menque' ? '#d97706' : '#0284c7'));

    yAxisRows
      .append('text')
      .attr('x', -12)
      .attr('y', yScale.bandwidth() / 2 - 3)
      .attr('text-anchor', 'end')
      .style('font-size', '11.5px')
      .style('font-weight', '600')
      .style('fill', textPrimary)
      .text((d) => d.shortLabel);

    yAxisRows
      .append('text')
      .attr('x', -12)
      .attr('y', yScale.bandwidth() / 2 + 10)
      .attr('text-anchor', 'end')
      .style('font-size', '9.5px')
      .style('font-weight', '700')
      .style('letter-spacing', '0.04em')
      .style('fill', (d) =>
        d.macro === 'menque'
          ? isDark
            ? '#fbbf24'
            : '#b45309'
          : isDark
            ? '#38bdf8'
            : '#0369a1'
      )
      .text((d) => (d.macro === 'menque' ? 'MENQUE' : 'TOMÉ'));

    // Heatmap Cells
    const cellGroups = g
      .selectAll('.heatmap-cell')
      .data(matrixCells, (d) => `${(d as CellAggregate).sector.id}__${(d as CellAggregate).periodId}`)
      .enter()
      .append('g')
      .attr('class', 'heatmap-cell')
      .style('cursor', 'pointer')
      .attr(
        'transform',
        (d) => `translate(${xScale(d.periodId) || 0}, ${yScale(d.sector.id) || 0})`
      );

    cellGroups
      .append('rect')
      .attr('width', xScale.bandwidth())
      .attr('height', yScale.bandwidth())
      .attr('rx', 6)
      .attr('ry', 6)
      .attr('fill', (d) => {
        const val = getCellValue(d);
        if (val <= 0) return emptyFill;
        // Scale starting slightly above 0.14 so single incidents are visibly warm
        const normalized = 0.14 + (val / maxCellVal) * 0.86;
        return d3.interpolateYlOrRd(Math.min(1, normalized));
      })
      .attr('stroke', (d) => {
        const key = `${d.sector.id}__${d.periodId}`;
        if (selectedCell && `${selectedCell.sector.id}__${selectedCell.periodId}` === key) {
          return isDark ? '#38bdf8' : '#0f172a';
        }
        return getCellValue(d) > 0 ? 'rgba(15,23,42,0.12)' : emptyStroke;
      })
      .attr('stroke-width', (d) => {
        const key = `${d.sector.id}__${d.periodId}`;
        return selectedCell && `${selectedCell.sector.id}__${selectedCell.periodId}` === key
          ? 2.2
          : 1;
      });

    // Cell value text
    cellGroups
      .append('text')
      .attr('x', xScale.bandwidth() / 2)
      .attr('y', yScale.bandwidth() / 2 + 4)
      .attr('text-anchor', 'middle')
      .style('font-size', '11.5px')
      .style('font-weight', '700')
      .style('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      .style('pointer-events', 'none')
      .style('fill', (d) => {
        const val = getCellValue(d);
        if (val <= 0) return textMuted;
        const ratio = val / maxCellVal;
        return ratio >= 0.45 ? '#ffffff' : '#0f172a';
      })
      .text((d) => {
        const val = getCellValue(d);
        return val > 0 ? String(val) : '—';
      });

    // Interactions
    cellGroups
      .on('mouseenter', function (event: MouseEvent, d) {
        d3.select(this)
          .select('rect')
          .attr('stroke', isDark ? '#f8fafc' : '#0f172a')
          .attr('stroke-width', 2);
        setHoveredCell({
          cell: d,
          clientX: event.clientX,
          clientY: event.clientY,
        });
      })
      .on('mousemove', function (event: MouseEvent, d) {
        setHoveredCell({
          cell: d,
          clientX: event.clientX,
          clientY: event.clientY,
        });
      })
      .on('mouseleave', function (_event, d) {
        const key = `${d.sector.id}__${d.periodId}`;
        const isSel =
          selectedCell && `${selectedCell.sector.id}__${selectedCell.periodId}` === key;
        d3.select(this)
          .select('rect')
          .attr(
            'stroke',
            isSel
              ? isDark
                ? '#38bdf8'
                : '#0f172a'
              : getCellValue(d) > 0
                ? 'rgba(15,23,42,0.12)'
                : emptyStroke
          )
          .attr('stroke-width', isSel ? 2.2 : 1);
        setHoveredCell(null);
      })
      .on('click', (_event, d) => {
        setSelectedCellKey(`${d.sector.id}__${d.periodId}`);
      });

    // Right Column: D3 Row Total Bars
    const maxRowTotal = Math.max(
      1,
      d3.max(visibleSectors, (s) => {
        const t = rowTotals.get(s.id);
        return metric === 'frequency' ? t?.count || 0 : t?.intensity || 0;
      }) || 1
    );

    const barMaxW = margin.right - 22;
    const totalColX = innerWidth + 12;

    g.append('text')
      .attr('x', totalColX)
      .attr('y', -12)
      .style('font-size', '10.5px')
      .style('font-weight', '700')
      .style('fill', textMuted)
      .text(metric === 'frequency' ? 'TOTAL' : 'ÍNDICE');

    const barGroups = g
      .selectAll('.row-total-bar')
      .data(visibleSectors)
      .enter()
      .append('g')
      .attr('transform', (d) => `translate(${totalColX}, ${yScale(d.id) || 0})`);

    barGroups
      .append('rect')
      .attr('x', 0)
      .attr('y', 7)
      .attr('width', barMaxW)
      .attr('height', Math.max(12, yScale.bandwidth() - 14))
      .attr('rx', 4)
      .attr('fill', isDark ? '#1e293b' : '#f1f5f9');

    barGroups
      .append('rect')
      .attr('x', 0)
      .attr('y', 7)
      .attr('width', (d) => {
        const t = rowTotals.get(d.id);
        const val = metric === 'frequency' ? t?.count || 0 : t?.intensity || 0;
        return val > 0 ? Math.max(6, (val / maxRowTotal) * barMaxW) : 0;
      })
      .attr('height', Math.max(12, yScale.bandwidth() - 14))
      .attr('rx', 4)
      .attr('fill', (d) => (d.macro === 'menque' ? '#d97706' : '#ea580c'));

    barGroups
      .append('text')
      .attr('x', barMaxW - 4)
      .attr('y', yScale.bandwidth() / 2 + 4)
      .attr('text-anchor', 'end')
      .style('font-size', '10.5px')
      .style('font-weight', '700')
      .style('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      .style('fill', textPrimary)
      .text((d) => {
        const t = rowTotals.get(d.id);
        const val = metric === 'frequency' ? t?.count || 0 : t?.intensity || 0;
        return String(val);
      });

    // Bottom Color Scale Legend
    const legendWidth = Math.min(240, innerWidth * 0.55);
    const legendHeight = 10;
    const legendY = innerHeight + 22;

    const defs = svg.append('defs');
    const gradId = 'd3-summary-heatmap-legend-grad';
    const linearGrad = defs
      .append('linearGradient')
      .attr('id', gradId)
      .attr('x1', '0%')
      .attr('x2', '100%');

    const stops = [0.14, 0.35, 0.55, 0.78, 1];
    stops.forEach((s, idx) => {
      linearGrad
        .append('stop')
        .attr('offset', `${(idx / (stops.length - 1)) * 100}%`)
        .attr('stop-color', colorScale(s * maxCellVal));
    });

    const legendG = g.append('g').attr('transform', `translate(0, ${legendY})`);
    legendG
      .append('rect')
      .attr('width', legendWidth)
      .attr('height', legendHeight)
      .attr('rx', 3)
      .attr('fill', `url(#${gradId})`);

    legendG
      .append('text')
      .attr('x', 0)
      .attr('y', 22)
      .style('font-size', '10px')
      .style('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      .style('fill', textMuted)
      .text('0 (Sin registros)');

    legendG
      .append('text')
      .attr('x', legendWidth)
      .attr('y', 22)
      .attr('text-anchor', 'end')
      .style('font-size', '10px')
      .style('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      .style('fill', textMuted)
      .text(
        metric === 'frequency'
          ? `${maxCellVal} incidentes (máx. celda)`
          : `${maxCellVal} pts intensidad`
      );
  }, [
    chartWidth,
    visibleSectors,
    matrixCells,
    rowTotals,
    metric,
    macroFilter,
    isDark,
    selectedCell,
  ]);

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Flame className="h-5 w-5 text-orange-600 dark:text-orange-400 shrink-0" aria-hidden="true" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Mapa de Calor D3 · Frecuencia Histórica de Incidentes (Menque vs. Tomé)
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-3xl">
            Matriz dinámica construida con D3 sobre la serie histórica IUF (2017–2025) y registros activos en el sistema, comparando los sectores rurales-costeros de <strong className="text-amber-700 dark:text-amber-400">Menque</strong> frente a los sectores urbanos, caletas e interior de <strong className="text-sky-700 dark:text-sky-400">Tomé</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-950">
            {(
              [
                { id: 'todos', label: 'Todos (8 sectores)' },
                { id: 'menque', label: 'Solo Menque' },
                { id: 'tome', label: 'Solo Tomé' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setMacroFilter(btn.id)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                  macroFilter === btn.id
                    ? 'bg-slate-900 text-white dark:bg-sky-600'
                    : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => setMetric('frequency')}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                metric === 'frequency'
                  ? 'bg-orange-600 text-white'
                  : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              Frecuencia (N°)
            </button>
            <button
              type="button"
              onClick={() => setMetric('intensity')}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                metric === 'intensity'
                  ? 'bg-orange-600 text-white'
                  : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              Intensidad / Ha
            </button>
          </div>
        </div>
      </div>

      {/* Comparative Menque vs Tomé Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900/60 dark:bg-amber-950/25 flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              Macro-Sector Menque
            </span>
            <p className="text-xs text-slate-700 dark:text-slate-300">
              {macroSummary.menqueCritical} eventos críticos/altos ·{' '}
              <span className="font-mono tabular-nums">{macroSummary.menqueHa} ha</span> históricas
            </p>
          </div>
          <div className="text-right shrink-0">
            <div className="font-mono text-2xl font-extrabold tabular-nums text-amber-800 dark:text-amber-300">
              {macroSummary.menqueCount}
            </div>
            <div className="font-mono text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-400">
              {macroSummary.menquePct}% del total
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-3 dark:border-sky-900/60 dark:bg-sky-950/25 flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-sky-800 dark:text-sky-300">
              Sectores de Tomé
            </span>
            <p className="text-xs text-slate-700 dark:text-slate-300">
              Mayor foco: <strong>{macroSummary.topTomeSector}</strong> ({macroSummary.topTomeCount}) ·{' '}
              <span className="font-mono tabular-nums">{macroSummary.tomeHa.toLocaleString('es-CL')} ha</span>
            </p>
          </div>
          <div className="text-right shrink-0">
            <div className="font-mono text-2xl font-extrabold tabular-nums text-sky-800 dark:text-sky-300">
              {macroSummary.tomeCount}
            </div>
            <div className="font-mono text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-400">
              {macroSummary.tomePct}% del total
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950 flex flex-col justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={includeLiveSources}
              onChange={(e) => setIncludeLiveSources(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
            />
            <span>Incluir reportes vecinales ({reports.length}) y focos VIIRS ({thermalAnomalies.length})</span>
          </label>
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Registros analizados:
            </span>
            <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
              {macroSummary.total}
            </strong>
          </div>
        </div>
      </div>

      {/* D3 SVG Matrix Container */}
      <div
        ref={containerRef}
        className="relative w-full overflow-x-auto rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-950"
      >
        <svg
          ref={svgRef}
          role="img"
          aria-label="Mapa de calor D3 de frecuencia histórica de incidentes por sector en Menque y Tomé"
          className="block min-w-[540px]"
        />

        {hoveredCell && (
          <div
            className="pointer-events-none fixed z-50 w-64 rounded-lg border border-slate-300 bg-slate-900/95 p-2.5 text-xs text-white shadow-xl"
            style={{
              left: Math.min(window.innerWidth - 270, hoveredCell.clientX + 14),
              top: Math.max(12, hoveredCell.clientY - 76),
            }}
          >
            <div className="flex items-center justify-between gap-2 font-bold">
              <span>{hoveredCell.cell.sector.label}</span>
              <span className="font-mono text-amber-300">{hoveredCell.cell.periodLabel}</span>
            </div>
            <div className="mt-1 grid grid-cols-2 gap-1 text-[11px] text-slate-200 font-mono tabular-nums">
              <span>Incidentes: {hoveredCell.cell.count}</span>
              <span>Índice: {hoveredCell.cell.intensityTotal}</span>
              {hoveredCell.cell.hectaresTotal > 0 && (
                <span className="col-span-2 text-orange-300">
                  Superficie IUF: {hoveredCell.cell.hectaresTotal.toFixed(1)} ha
                </span>
              )}
            </div>
            <p className="mt-1 text-[10px] text-slate-400">
              Clic en la celda para revisar detalle y ubicar en mapa.
            </p>
          </div>
        )}
      </div>

      {/* Selected Cell Drilldown */}
      {selectedCell && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Activity className="h-4 w-4 text-orange-600 dark:text-orange-400 shrink-0" aria-hidden="true" />
              <span className="font-bold text-slate-900 dark:text-white">
                {selectedCell.sector.label} · {selectedCell.periodLabel}
              </span>
              <span
                className={`font-semibold ${
                  selectedCell.sector.macro === 'menque'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-sky-700 dark:text-sky-400'
                }`}
              >
                ({selectedCell.sector.macro === 'menque' ? 'Sector Menque' : 'Sector Tomé'})
              </span>
              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {selectedCell.count} {selectedCell.count === 1 ? 'registro' : 'registros'}
                {selectedCell.hectaresTotal > 0 ? ` · ${selectedCell.hectaresTotal.toFixed(1)} ha` : ''}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                onSelectSector(selectedCell.sector.coords, selectedCell.sector.macro);
                onNavigate('mapa');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 min-h-[36px] whitespace-nowrap shrink-0"
            >
              <Navigation className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              Inspeccionar {selectedCell.sector.shortLabel} en Mapa
            </button>
          </div>

          {selectedCell.records.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No se registran incidentes documentados en {selectedCell.sector.label} para el período {selectedCell.periodLabel}.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {selectedCell.records.slice(0, 4).map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900 space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white truncate">
                      {rec.title}
                    </span>
                    <span
                      className={`font-mono text-[11px] font-bold uppercase shrink-0 ${
                        rec.severity === 'critica'
                          ? 'text-red-700 dark:text-red-400'
                          : rec.severity === 'alta'
                            ? 'text-orange-700 dark:text-orange-400'
                            : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {rec.severity}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1 truncate">
                      <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                      {rec.sourceLabel}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">
                      {rec.dateLabel}
                      {rec.hectaresAffected ? ` · ${rec.hectaresAffected} ha` : ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
};
