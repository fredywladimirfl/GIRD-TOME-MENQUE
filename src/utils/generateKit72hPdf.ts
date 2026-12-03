import { jsPDF } from 'jspdf';
import {
  EMERGENCY_DIRECTORY,
  KIT_72H_ITEMS,
  LOCAL_RADIO_CHANNELS,
  type KitChecklistItem,
} from '../data/guidesAndSpecs';
import type { FamilyPlan } from '../types/gird';

interface TerritorialExtraItem {
  id: string;
  label: string;
  category: 'Adaptación IUF y Borde Costero (Tomé–Menque)';
  reason: string;
}

const TOME_MENQUE_EXTRA_ITEMS: TerritorialExtraItem[] = [
  {
    id: 'extra-algodon',
    label: 'Polera y pantalón 100% algodón o lana + zapatos cerrados de suela firme (evitar telas sintéticas ante pavesas IUF y evacuación a pie >30 m)',
    category: 'Adaptación IUF y Borde Costero (Tomé–Menque)',
    reason: 'Interfaz pino/eucalipto en Menque, Dichato y Rafael',
  },
  {
    id: 'extra-apr',
    label: 'Reserva adicional de agua para corte prolongado de APR rural / Essbio + pastillas potabilizadoras o cloro sin aroma',
    category: 'Adaptación IUF y Borde Costero (Tomé–Menque)',
    reason: 'Autonomía hídrica 72h en sectores rurales',
  },
  {
    id: 'extra-vhf',
    label: 'Lista escrita de frecuencias locales (VHF Menque 146.520 MHz, 100.5 FM) y contactos de Junta de Vecinos / Brigada',
    category: 'Adaptación IUF y Borde Costero (Tomé–Menque)',
    reason: 'Cortes de telefonía móvil y energía en zonas costeras y cerros',
  },
  {
    id: 'extra-porton',
    label: 'Herramienta básica / linterna frontal manos libres + copia de llaves de portón rural para paso de carros bomba',
    category: 'Adaptación IUF y Borde Costero (Tomé–Menque)',
    reason: 'Accesos rurales Camino Menque, Cocholguín y Rafael',
  },
];

function drawCheckbox(doc: jsPDF, x: number, y: number, checked: boolean) {
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.35);
  doc.rect(x, y, 3.6, 3.6);
  if (checked) {
    doc.setFillColor(16, 185, 129);
    doc.rect(x + 0.3, y + 0.3, 3.0, 3.0, 'F');
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.5);
    doc.line(x + 0.8, y + 1.9, x + 1.6, y + 2.7);
    doc.line(x + 1.6, y + 2.7, x + 2.9, y + 1.0);
  }
}

export function downloadKit72hPdf(plan: FamilyPlan): void {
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

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(marginX, cursorY, contentWidth, 23, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('LISTA DE CHEQUEO · KIT DE EMERGENCIA 72 HORAS', marginX + 4, cursorY + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(203, 213, 225);
  doc.text(
    'Adaptada para Tomé y Menque · Interfaz Forestal (IUF), Borde Costero Tsunami (ZAIT) y Autonomía Rural APR',
    marginX + 4,
    cursorY + 14
  );

  const completedCount = KIT_72H_ITEMS.filter((item) => plan.kitChecklist[item.id]).length;
  const pct = Math.round((completedCount / KIT_72H_ITEMS.length) * 100);
  const generatedStr = new Date().toLocaleDateString('es-CL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  doc.setFontSize(8.2);
  doc.setTextColor(125, 211, 252);
  doc.text(
    `Emitido: ${generatedStr}   |   Estado actual del kit: ${completedCount}/${KIT_72H_ITEMS.length} (${pct}%)`,
    marginX + 4,
    cursorY + 19.5
  );

  cursorY += 27;

  // Household & Evacuation Plan Summary Box
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(marginX, cursorY, contentWidth, 27, 1.5, 1.5, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('FICHA FAMILIAR Y PUNTO DE ENCUENTRO (TOMÉ – MENQUE)', marginX + 3.5, cursorY + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);

  const colMid = marginX + contentWidth / 2;
  doc.text(`Grupo Familiar: ${plan.householdName || '_______________________'}`, marginX + 3.5, cursorY + 11);
  doc.text(`Sector Base: ${plan.sector || '_______________________'}`, colMid, cursorY + 11);

  const meetingLines = doc.splitTextToSize(
    `Punto Seguro (>30 msnm): ${plan.primaryMeetingPoint || 'Zona Segura sectorial'}`,
    contentWidth - 7
  );
  doc.text(meetingLines[0], marginX + 3.5, cursorY + 16);

  doc.text(
    `Contacto Externo: ${plan.emergencyContactName || '___________________'} (${plan.emergencyContactPhone || '+56 9 ________'})`,
    marginX + 3.5,
    cursorY + 21
  );

  const memberSummary =
    plan.members.length > 0
      ? plan.members.map((m) => `${m.name} (${m.relation})`).join(' · ')
      : 'Sin integrantes registrados';
  const memberLine = doc.splitTextToSize(`Integrantes (${plan.members.length}): ${memberSummary}`, contentWidth - 7);
  doc.text(memberLine[0], marginX + 3.5, cursorY + 25.2);

  cursorY += 32;

  // Group Core Kit Items by Category
  const categories: Array<KitChecklistItem['category']> = [
    'Agua y Alimento',
    'Salud y Seguridad',
    'Comunicación y Documentos',
  ];

  for (const category of categories) {
    const items = KIT_72H_ITEMS.filter((item) => item.category === category);
    if (items.length === 0) continue;

    ensureSpace(14 + items.length * 9);

    doc.setFillColor(241, 245, 249);
    doc.rect(marginX, cursorY, contentWidth, 6.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(category.toUpperCase(), marginX + 2.5, cursorY + 4.3);
    cursorY += 8.2;

    for (const item of items) {
      const checked = Boolean(plan.kitChecklist[item.id]);
      const wrapped = doc.splitTextToSize(item.label, contentWidth - 10);
      const rowHeight = Math.max(6.2, wrapped.length * 4.1 + 1.8);
      ensureSpace(rowHeight + 1);

      drawCheckbox(doc, marginX + 1.5, cursorY + 0.3, checked);
      doc.setFont('helvetica', checked ? 'bold' : 'normal');
      doc.setFontSize(8.6);
      doc.setTextColor(checked ? 21 : 30, checked ? 128 : 41, checked ? 61 : 59);
      doc.text(wrapped, marginX + 7.5, cursorY + 3.2);

      cursorY += rowHeight;
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(marginX, cursorY - 0.6, marginX + contentWidth, cursorY - 0.6);
    }

    cursorY += 3;
  }

  // Tomé & Menque Specific Territorial Additions
  ensureSpace(44);
  doc.setFillColor(254, 243, 199);
  doc.rect(marginX, cursorY, contentWidth, 6.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(146, 64, 14);
  doc.text('REQUISITOS ESPECÍFICOS TOMÉ Y MENQUE (IUF · TSUNAMI ZAIT · RURAL APR)', marginX + 2.5, cursorY + 4.4);
  cursorY += 8.5;

  for (const extra of TOME_MENQUE_EXTRA_ITEMS) {
    const wrapped = doc.splitTextToSize(extra.label, contentWidth - 10);
    const rowHeight = Math.max(7.5, wrapped.length * 4.0 + 4.2);
    ensureSpace(rowHeight + 1);

    drawCheckbox(doc, marginX + 1.5, cursorY + 0.3, false);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    doc.setTextColor(30, 41, 59);
    doc.text(wrapped, marginX + 7.5, cursorY + 3.2);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.4);
    doc.setTextColor(100, 116, 139);
    doc.text(`Prioridad local: ${extra.reason}`, marginX + 7.5, cursorY + 3.2 + wrapped.length * 3.8);

    cursorY += rowHeight;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginX, cursorY - 0.6, marginX + contentWidth, cursorY - 0.6);
  }

  cursorY += 4;

  // Emergency Numbers & Radio Reference Footer Card
  ensureSpace(34);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(marginX, cursorY, contentWidth, 30, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text('TELÉFONOS DE EMERGENCIA Y FRECUENCIAS SIN SEÑAL CELULAR', marginX + 3.5, cursorY + 5.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.9);
  doc.setTextColor(51, 65, 85);
  const phonesLine = EMERGENCY_DIRECTORY.map((c) => `${c.code} ${c.name.split(' (')[0]}`).join('  ·  ');
  const wrappedPhones = doc.splitTextToSize(phonesLine, contentWidth - 7);
  doc.text(wrappedPhones, marginX + 3.5, cursorY + 10.2);

  const radioLine = LOCAL_RADIO_CHANNELS.map((r) => `${r.band}: ${r.freq}`).join('  |  ');
  const wrappedRadios = doc.splitTextToSize(`Radio de emergencia: ${radioLine}`, contentWidth - 7);
  doc.text(wrappedRadios, marginX + 3.5, cursorY + 18.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(185, 28, 28);
  doc.text(
    'Regla costera SHOA: Si un sismo impide mantenerse en pie en Menque, Dichato, Coliumo o Tomé, autoevacúe a pie a cota >30 m.',
    marginX + 3.5,
    cursorY + 26.8
  );

  doc.save('Kit-72h-GIRD-Tome-Menque.pdf');
}
