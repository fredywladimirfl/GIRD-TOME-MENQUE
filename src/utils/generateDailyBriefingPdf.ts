import { jsPDF } from 'jspdf';
import { SUPPLY_ZONES } from '../data/tomeMenqueGeoJson';
import type {
  ActiveAlert,
  CommunityReport,
  EarthquakeEvent,
  SafeCheckinRecord,
  WeatherTelemetry,
} from '../types/gird';

export interface AprBriefingSummary {
  availableLiters: number;
  capacityLiters: number;
  reservePct: number;
  criticalNodes: string[];
}

export interface DailyBriefingInput {
  generatedAt: string;
  locationLabel: string;
  weather: WeatherTelemetry | null;
  alerts: ActiveAlert[];
  earthquakes: EarthquakeEvent[];
  reports: CommunityReport[];
  checkins: SafeCheckinRecord[];
  aprSummary: AprBriefingSummary;
}

export function computeAprBriefingSummaryFromStorage(): AprBriefingSummary {
  const capacityLiters = SUPPLY_ZONES.reduce((sum, z) => sum + z.waterLiters, 0);
  let stored: Record<string, { waterReservePct?: number; batteryOrFuelHours?: number }> = {};
  try {
    const raw = localStorage.getItem('gird_tome_apr_autonomy_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        stored = parsed;
      }
    }
  } catch {
    // Use default values
  }

  let availableLiters = 0;
  const criticalNodes: string[] = [];

  for (const zone of SUPPLY_ZONES) {
    const defaultPct = zone.operationalStatus === 'operativo' ? 88 : 56;
    const defaultHours = zone.id.includes('menque') ? 48 : zone.id.includes('tome') ? 72 : 24;
    const nodeState = stored[zone.id];
    const pct =
      typeof nodeState?.waterReservePct === 'number'
        ? Math.max(0, Math.min(100, nodeState.waterReservePct))
        : defaultPct;
    const hours =
      typeof nodeState?.batteryOrFuelHours === 'number'
        ? Math.max(0, nodeState.batteryOrFuelHours)
        : defaultHours;

    availableLiters += Math.round((zone.waterLiters * pct) / 100);
    if (pct < 30 || hours < 12) {
      criticalNodes.push(`${zone.code} (${pct}%, ${hours}h)`);
    }
  }

  const reservePct = capacityLiters > 0 ? Math.round((availableLiters / capacityLiters) * 100) : 0;
  return {
    availableLiters,
    capacityLiters,
    reservePct,
    criticalNodes,
  };
}

export function buildDailyBriefingText(data: DailyBriefingInput): string {
  const dateStr = new Date(data.generatedAt).toLocaleString('es-CL', {
    dateStyle: 'short',
    timeStyle: 'short',
  });

  const redCount = data.alerts.filter((a) => a.level === 'rojo').length;
  const orangeCount = data.alerts.filter((a) => a.level === 'naranja').length;
  const recentQuakes = data.earthquakes.filter((q) => q.source !== 'Histórico 27F');
  const quakesOver4 = recentQuakes.filter((q) => q.magnitude > 4.0);
  const topQuake = recentQuakes[0];
  const openReports = data.reports.filter((r) => r.status !== 'resuelto');
  const activeCheckins = data.checkins;
  const safeFamilies = activeCheckins.filter((c) => c.status === 'a_salvo');
  const helpFamilies = activeCheckins.filter((c) => c.status === 'necesita_apoyo' && !c.resolvedByBrigade);
  const totalPeople = activeCheckins.reduce((sum, c) => sum + c.peopleCount, 0);

  const lines: string[] = [
    `*PARTE OPERATIVO DEL DÍA · GIRD TOMÉ–MENQUE*`,
    `Emisión: ${dateStr} | Base: ${data.locationLabel}`,
    ``,
    `1) *CLIMA Y RIESGO FORESTAL (FWI)*`,
    data.weather
      ? `• Temp ${data.weather.current.temperature.toFixed(1)}°C | HR ${Math.round(data.weather.current.humidity)}% | Viento ${Math.round(data.weather.current.windSpeed)} km/h ${data.weather.current.windCardinal} (Rachas ${Math.round(data.weather.current.windGusts)} km/h)`
      : `• Telemetría meteorológica en actualización.`,
    data.weather
      ? `• FWI: ${data.weather.fireWeather.fwiScore}/100 (${data.weather.fireWeather.riskLabel}) | Combustible fino: ${data.weather.fireWeather.fuelMoistureEstimate}%`
      : `• FWI: sin dato momentáneo.`,
    ``,
    `2) *ALERTAS OFICIALES ACTIVAS (${data.alerts.length})*`,
    `• Críticas (Roja): ${redCount} | Altas (Naranja): ${orangeCount}`,
    ...data.alerts.slice(0, 4).map((a) => `• [${a.level.toUpperCase()} · ${a.source}] ${a.title}`),
    ``,
    `3) *SISMOLOGÍA BIOBÍO (CSN / EMSC / USGS)*`,
    `• Eventos en ventana reciente: ${recentQuakes.length} (${quakesOver4.length} sobre 4.0°)`,
    topQuake
      ? `• Último sismo: M${topQuake.magnitude.toFixed(1)} a ${topQuake.distanceToMenqueKm} km de Menque (${topQuake.place})`
      : `• Sin sismos recientes registrados.`,
    ``,
    `4) *RESERVA HÍDRICA APR Y RESPALDO*`,
    `• Disponible: ${data.aprSummary.availableLiters.toLocaleString('es-CL')} L / ${data.aprSummary.capacityLiters.toLocaleString('es-CL')} L (${data.aprSummary.reservePct}%)`,
    data.aprSummary.criticalNodes.length > 0
      ? `• Nodos críticos: ${data.aprSummary.criticalNodes.join(', ')}`
      : `• Todos los nodos APR sobre umbral mínimo operativo.`,
    ``,
    `5) *RED VECINAL Y TABLERO POST-EMERGENCIA*`,
    `• Reportes ciudadanos abiertos: ${openReports.length} (de ${data.reports.length} totales)`,
    `• Familias registradas: ${activeCheckins.length} (${totalPeople} pers.) · A salvo: ${safeFamilies.length} · Solicitan apoyo activo: ${helpFamilies.length}`,
    ...(helpFamilies.length > 0
      ? helpFamilies.slice(0, 4).map(
          (h) => `  - [APOYO] ${h.familyName} (${h.peopleCount} pers., ${h.sector}): ${h.note || 'Sin nota'}`
        )
      : []),
    ``,
    `Emergencias: CONAF 130 | SAMU 131 | Bomberos 132 | Carabineros 133 | VHF 146.520 MHz`,
  ];

  return lines.join('\n');
}

export function downloadDailyBriefingPdf(data: DailyBriefingInput): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  let cursorY = 14;

  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > pageHeight - 16) {
      doc.addPage();
      cursorY = 14;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(12);
    doc.setFillColor(241, 245, 249);
    doc.rect(marginX, cursorY, contentWidth, 7, 'F');
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(title, marginX + 3, cursorY + 4.8);
    cursorY += 10;
  };

  const addWrappedLine = (text: string, fontSize = 8.8, color: [number, number, number] = [30, 41, 59]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(text, contentWidth - 4) as string[];
    ensureSpace(lines.length * 4.4 + 2);
    doc.text(lines, marginX + 2, cursorY);
    cursorY += lines.length * 4.4 + 1.5;
  };

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(marginX, cursorY, contentWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('PARTE OPERATIVO DEL DÍA · GIRD TOMÉ–MENQUE', marginX + 4, cursorY + 8.5);

  const dateStr = new Date(data.generatedAt).toLocaleString('es-CL', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Territorio: Comuna de Tomé y Sector Rural Menque · Base activa: ${data.locationLabel}`,
    marginX + 4,
    cursorY + 14.5
  );
  doc.setTextColor(125, 211, 252);
  doc.text(`Emitido: ${dateStr} · Resguardo Multi-Amenaza Biobío`, marginX + 4, cursorY + 20);
  cursorY += 29;

  // 1. Clima & FWI
  addSectionTitle('1. CONDICIÓN METEOROLÓGICA Y RIESGO DE INCENDIO FORESTAL (FWI)');
  if (data.weather) {
    addWrappedLine(
      `Temperatura: ${data.weather.current.temperature.toFixed(1)} °C | Humedad Relativa: ${Math.round(data.weather.current.humidity)}% | Viento: ${Math.round(data.weather.current.windSpeed)} km/h ${data.weather.current.windCardinal} (Rachas ${Math.round(data.weather.current.windGusts)} km/h) | UV: ${data.weather.current.uvIndex.toFixed(1)}`
    );
    addWrappedLine(
      `Índice FWI: ${data.weather.fireWeather.fwiScore}/100 (${data.weather.fireWeather.riskLabel}) | Humedad combustible fino: ${data.weather.fireWeather.fuelMoistureEstimate}% | Lluvia 7d: ${data.weather.fireWeather.rain7dMm} mm`
    );
    addWrappedLine(`Regla 30-30-40: ${data.weather.fireWeather.crossRuleMessage}`, 8.3, [71, 85, 105]);
  } else {
    addWrappedLine('Telemetría meteorológica pendiente de sincronización.');
  }
  cursorY += 2;

  // 2. Alertas Oficiales
  const redCount = data.alerts.filter((a) => a.level === 'rojo').length;
  const orangeCount = data.alerts.filter((a) => a.level === 'naranja').length;
  addSectionTitle(`2. ALERTAS OFICIALES ACTIVAS (${data.alerts.length} · Rojas: ${redCount} · Naranjas: ${orangeCount})`);
  if (data.alerts.length === 0) {
    addWrappedLine('Sin alertas activas registradas.');
  } else {
    for (const al of data.alerts.slice(0, 6)) {
      addWrappedLine(`[${al.level.toUpperCase()} · ${al.source}] ${al.title} — ${al.sector}. Acción: ${al.actionRequired}`);
    }
  }
  cursorY += 2;

  // 3. Sismologia
  const recentQuakes = data.earthquakes.filter((q) => q.source !== 'Histórico 27F');
  const quakesOver4 = recentQuakes.filter((q) => q.magnitude > 4.0);
  addSectionTitle(`3. SISMOLOGÍA RECIENTE BIOBÍO (${recentQuakes.length} eventos · ${quakesOver4.length} sobre 4.0°)`);
  if (recentQuakes.length === 0) {
    addWrappedLine('Sin sismos recientes en catálogo CSN/EMSC/USGS.');
  } else {
    for (const q of recentQuakes.slice(0, 5)) {
      const qTime = new Date(q.time).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' });
      addWrappedLine(
        `M${q.magnitude.toFixed(1)} · ${q.place} · ${q.distanceToMenqueKm} km de Menque · Prof. ${q.depthKm} km · ${qTime} (${q.source})`
      );
    }
  }
  cursorY += 2;

  // 4. APR Reserves
  addSectionTitle('4. AUTONOMÍA HÍDRICA APR Y NODOS DE ABASTECIMIENTO');
  addWrappedLine(
    `Reserva consolidada actual: ${data.aprSummary.availableLiters.toLocaleString('es-CL')} litros de ${data.aprSummary.capacityLiters.toLocaleString('es-CL')} litros (${data.aprSummary.reservePct}%).`
  );
  addWrappedLine(
    data.aprSummary.criticalNodes.length > 0
      ? `Nodos bajo umbral crítico (<30% agua o <12h respaldo): ${data.aprSummary.criticalNodes.join(' · ')}`
      : 'Todos los nodos APR y puntos de abastecimiento operando sobre umbral mínimo.'
  );
  cursorY += 2;

  // 5. Reports & Check-ins
  const openReports = data.reports.filter((r) => r.status !== 'resuelto');
  const safeCheckins = data.checkins.filter((c) => c.status === 'a_salvo');
  const supportNeeded = data.checkins.filter((c) => c.status === 'necesita_apoyo' && !c.resolvedByBrigade);
  const totalPeople = data.checkins.reduce((sum, c) => sum + c.peopleCount, 0);

  addSectionTitle('5. REPORTES CIUDADANOS Y TABLERO POST-EMERGENCIA');
  addWrappedLine(
    `Reportes abiertos: ${openReports.length} de ${data.reports.length} registrados. Check-in vecinal: ${data.checkins.length} familias (${totalPeople} personas) · A salvo: ${safeCheckins.length} · Solicitudes de apoyo pendientes: ${supportNeeded.length}.`
  );
  for (const h of supportNeeded.slice(0, 5)) {
    addWrappedLine(
      `[SOLICITA APOYO] ${h.familyName} (${h.peopleCount} pers.) en ${h.sector} (${h.lat.toFixed(4)}, ${h.lon.toFixed(4)}): ${h.note || 'Sin nota adicional.'}`,
      8.6,
      [185, 28, 28]
    );
  }
  for (const r of openReports.slice(0, 5)) {
    addWrappedLine(
      `[REPORTE ${r.status.toUpperCase()}] ${r.title} (${r.sector}) — ${r.reporterName}`
    );
  }

  // Footer
  ensureSpace(14);
  doc.setDrawColor(203, 213, 225);
  doc.line(marginX, pageHeight - 16, pageWidth - marginX, pageHeight - 16);
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Emergencias: CONAF 130 | SAMU 131 | Bomberos Tomé 132 | Carabineros 133 | Radio Vecinal VHF 146.520 MHz',
    marginX,
    pageHeight - 10
  );

  const stamp = new Date().toISOString().slice(0, 10);
  doc.save(`Parte_Operativo_GIRD_Tome_Menque_${stamp}.pdf`);
}
