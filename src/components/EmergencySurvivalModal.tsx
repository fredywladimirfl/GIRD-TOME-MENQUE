import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BatteryLow,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Flashlight,
  MapPin,
  Moon,
  Printer,
  Radio,
  Share2,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { haversineDistanceMeters, SAFE_ZONES, SUPPLY_ZONES } from '../data/tomeMenqueGeoJson';
import type { HazardType, SafeCheckinRecord, SafeCheckinStatus } from '../types/gird';
import { enqueueOfflineCheckin } from '../utils/offlineMapCache';

interface EmergencySurvivalModalProps {
  isOpen: boolean;
  onClose: () => void;
  nightEmergencyMode: boolean;
  onToggleNightEmergency: () => void;
  selectedLocation: [number, number];
  weatherLocation: 'menque' | 'tome';
  playingType: HazardType | null;
  onPlaySiren: (type: HazardType) => void;
  onStopSiren: () => void;
  onCheckinCreated?: (checkin: SafeCheckinRecord) => void;
}

type BeaconMode = 'off' | 'linterna' | 'baliza_sos';

const SAFE_CHECKIN_KEY = 'gird_tome_safe_checkin_v1';

export const EmergencySurvivalModal: React.FC<EmergencySurvivalModalProps> = ({
  isOpen,
  onClose,
  nightEmergencyMode,
  onToggleNightEmergency,
  selectedLocation,
  weatherLocation,
  playingType,
  onPlaySiren,
  onStopSiren,
  onCheckinCreated,
}) => {
  const [beaconMode, setBeaconMode] = useState<BeaconMode>('off');
  const [beaconLit, setBeaconLit] = useState(true);
  const [familyName, setFamilyName] = useState('');
  const [peopleCount, setPeopleCount] = useState(2);
  const [checkinStatus, setCheckinStatus] = useState<SafeCheckinStatus>('a_salvo');
  const [checkinNote, setCheckinNote] = useState('');
  const [submittingCheckin, setSubmittingCheckin] = useState(false);
  const [checkinFeedback, setCheckinFeedback] = useState<string>('');
  const [copiedSafe, setCopiedSafe] = useState(false);
  const [lastCheckinAt, setLastCheckinAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem(SAFE_CHECKIN_KEY);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (beaconMode !== 'baliza_sos') {
      setBeaconLit(true);
      return;
    }
    const id = window.setInterval(() => {
      setBeaconLit((prev) => !prev);
    }, 650);
    return () => window.clearInterval(id);
  }, [beaconMode]);

  useEffect(() => {
    if (!isOpen) setBeaconMode('off');
  }, [isOpen]);

  const nearestInfo = useMemo(() => {
    const [lat, lon] = selectedLocation;
    let nearestSafe = SAFE_ZONES[0];
    let minSafeDist = Infinity;
    for (const sz of SAFE_ZONES) {
      const d = haversineDistanceMeters(lat, lon, sz.lat, sz.lon);
      if (d < minSafeDist) {
        minSafeDist = d;
        nearestSafe = sz;
      }
    }

    let nearestSupply = SUPPLY_ZONES[0];
    let minSupplyDist = Infinity;
    for (const sup of SUPPLY_ZONES) {
      const d = haversineDistanceMeters(lat, lon, sup.lat, sup.lon);
      if (d < minSupplyDist) {
        minSupplyDist = d;
        nearestSupply = sup;
      }
    }

    return {
      nearestSafe,
      safeWalkM: Math.round(minSafeDist * 1.28),
      nearestSupply,
      supplyDistM: Math.round(minSupplyDist),
    };
  }, [selectedLocation]);

  if (!isOpen) return null;

  const sectorTitle = weatherLocation === 'tome' ? 'Tomé Centro' : 'Menque Rural';
  const statusHeadline =
    checkinStatus === 'necesita_apoyo'
      ? '[GIRD TOMÉ–MENQUE · SOLICITUD DE APOYO VECINAL]'
      : '[GIRD TOMÉ–MENQUE · REPORTE ESTOY A SALVO]';
  const safeMessage = [
    statusHeadline,
    `${familyName.trim() ? `Grupo/Familia: ${familyName.trim()} (${peopleCount} pers.)` : `Grupo de ${peopleCount} persona(s)`}`,
    `Estado: ${checkinStatus === 'necesita_apoyo' ? 'NECESITA APOYO / TRASLADO' : 'A SALVO'}`,
    ...(checkinNote.trim() ? [`Nota: ${checkinNote.trim()}`] : []),
    `Ubicación GPS: ${selectedLocation[0].toFixed(5)}, ${selectedLocation[1].toFixed(5)} (${sectorTitle})`,
    `Zona Segura ref.: ${nearestInfo.nearestSafe.name} (${nearestInfo.nearestSafe.elevationM} msnm · ~${nearestInfo.safeWalkM} m)`,
    `Hora registro: ${new Date().toLocaleString('es-CL')}`,
  ].join('\n');

  const handleEstoyASalvo = async () => {
    const cleanFamily = familyName.trim() || `Grupo Familiar (${sectorTitle})`;
    const cleanNote = checkinNote.trim();
    const stamp = new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
    setLastCheckinAt(stamp);
    setCheckinFeedback('');
    setSubmittingCheckin(true);
    try {
      localStorage.setItem(SAFE_CHECKIN_KEY, stamp);
    } catch {
      // Ignore storage error
    }

    const payload = {
      familyName: cleanFamily,
      peopleCount,
      sector: sectorTitle,
      status: checkinStatus,
      note: cleanNote,
      lat: selectedLocation[0],
      lon: selectedLocation[1],
      gpsAttached: false,
    };

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        throw new Error('offline');
      }
      const res = await fetch('/api/checkins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        throw new Error('api_error');
      }
      const created = (await res.json()) as SafeCheckinRecord;
      onCheckinCreated?.(created);
      setCheckinFeedback(
        checkinStatus === 'necesita_apoyo'
          ? 'Solicitud publicada en el Tablero Vecinal para Brigada y Coordinación.'
          : 'Estado "Estoy a salvo" publicado en el Tablero Vecinal.'
      );
    } catch {
      await enqueueOfflineCheckin({
        clientId: `offline-chk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ...payload,
        queuedAt: new Date().toISOString(),
      });
      setCheckinFeedback(
        'Sin señal: registro guardado en cola offline automática y se publicará al recuperar internet.'
      );
    } finally {
      setSubmittingCheckin(false);
    }

    try {
      await navigator.clipboard.writeText(safeMessage);
      setCopiedSafe(true);
      setTimeout(() => setCopiedSafe(false), 2400);
    } catch {
      // Ignore clipboard error
    }
    if (navigator.share) {
      try {
        await navigator.share({
          title:
            checkinStatus === 'necesita_apoyo'
              ? 'Solicito Apoyo · GIRD Tomé–Menque'
              : 'Estoy a salvo · GIRD Tomé–Menque',
          text: safeMessage,
        });
      } catch {
        // User cancelled share sheet
      }
    }
  };

  const handleDownloadOfflineCard = () => {
    const htmlDoc = `<!DOCTYPE html>
<html lang="es-CL">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Ficha Familiar de Emergencia Offline · GIRD Tomé–Menque</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 720px; margin: 24px auto; padding: 16px; color: #0f172a; line-height: 1.45; }
  h1 { font-size: 20px; margin: 0 0 6px; border-bottom: 2px solid #dc2626; padding-bottom: 8px; }
  .box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 14px; margin: 12px 0; background: #f8fafc; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
  .num { border: 1px solid #fecaca; background: #fef2f2; padding: 8px; border-radius: 6px; font-weight: 700; }
  .mono { font-family: ui-monospace, monospace; }
</style>
</head>
<body>
  <h1>Ficha Familiar Offline · Emergencias Tomé y Menque</h1>
  <p>Generada: ${new Date().toLocaleString('es-CL')} · ${familyName.trim() || 'Grupo Familiar'}</p>
  <div class="box">
    <strong>Punto Evaluado:</strong> <span class="mono">${selectedLocation[0].toFixed(5)}, ${selectedLocation[1].toFixed(5)}</span> (${sectorTitle})<br/>
    <strong>Zona Segura más cercana (&gt;30 msnm):</strong> ${nearestInfo.nearestSafe.name} (${nearestInfo.nearestSafe.elevationM} msnm · ~${nearestInfo.safeWalkM} m a pie)<br/>
    <strong>Acceso Zona Segura:</strong> ${nearestInfo.nearestSafe.accessNote}<br/>
    <strong>Abastecimiento APR vinculado:</strong> ${nearestInfo.nearestSupply.code} · ${nearestInfo.nearestSupply.name} (${nearestInfo.supplyDistM} m)
  </div>
  <div class="grid">
    <div class="num">CONAF Incendios: 130</div>
    <div class="num">SAMU Urgencias: 131</div>
    <div class="num">Bomberos Tomé: 132</div>
    <div class="num">Carabineros: 133</div>
  </div>
  <div class="box">
    <strong>Sin señal celular:</strong><br/>
    Radio Vecinal / Repetidora Autónoma Solar Menque: <span class="mono">VHF 146.520 MHz</span><br/>
    Central Cuerpo de Bomberos de Tomé: <span class="mono">(41) 2657198</span>
  </div>
  <div class="box">
    <strong>Lista Mochila 72 Horas:</strong>
    <ul>
      <li>Agua 2 L por persona/día + pastillas purificadoras</li>
      <li>Linterna, pilas, radio AM/FM o VHF y batería externa</li>
      <li>Botiquín, mascarillas N95/KN95 contra humo, medicamentos crónicos</li>
      <li>Copia cédula de identidad, efectivo y silbato</li>
    </ul>
  </div>
</body>
</html>`;
    const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Ficha_Familiar_Offline_Tome_Menque.html';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (beaconMode !== 'off') {
    const isWhite = beaconMode === 'linterna';
    return (
      <div
        className={`fixed inset-0 z-50 flex flex-col items-center justify-center p-6 text-center transition-colors ${
          isWhite
            ? 'bg-white text-slate-900'
            : beaconLit
              ? 'bg-red-600 text-white'
              : 'bg-amber-400 text-slate-950'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="Baliza visual de emergencia activa"
      >
        <Flashlight className="h-14 w-14 mb-4" aria-hidden="true" />
        <h2 className="text-2xl font-extrabold">
          {isWhite ? 'Linterna de Pantalla Activa' : 'Baliza Visual SOS Activa'}
        </h2>
        <p className="mt-2 max-w-md text-sm font-medium">
          {isWhite
            ? 'Brillo máximo de pantalla para desplazamiento nocturno en corte eléctrico.'
            : 'Señal visual alternada para facilitar ubicación por brigadas y equipos de rescate.'}
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => setBeaconMode(isWhite ? 'baliza_sos' : 'linterna')}
            className="rounded-xl border-2 border-current px-5 py-3 text-sm font-bold min-h-[48px]"
          >
            {isWhite ? 'Cambiar a Baliza SOS' : 'Cambiar a Linterna Fija'}
          </button>
          <button
            type="button"
            onClick={() => setBeaconMode('off')}
            className="rounded-xl bg-slate-950 px-6 py-3 text-sm font-bold text-white min-h-[48px]"
          >
            Apagar Baliza / Volver
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="emergency-survival-title"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-red-300 bg-white p-5 sm:p-6 shadow-2xl dark:border-red-900/70 dark:bg-slate-950 max-h-[92vh] overflow-y-auto space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3.5 dark:border-slate-800 print:hidden">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-red-700 dark:text-red-400">
              <BatteryLow className="h-4 w-4" aria-hidden="true" />
              Modo Emergencia y Supervivencia Offline
            </div>
            <h2 id="emergency-survival-title" className="text-lg font-extrabold text-slate-900 dark:text-white">
              Asistencia Nocturna, Baliza SOS y Ficha Familiar
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel de modo emergencia"
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 1. Night Vision / Low Power Mode + SOS Visual Beacon */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 print:hidden">
          <button
            type="button"
            onClick={onToggleNightEmergency}
            aria-pressed={nightEmergencyMode}
            className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-all ${
              nightEmergencyMode
                ? 'border-red-600 bg-red-950 text-red-100'
                : 'border-slate-200 bg-slate-50 text-slate-900 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-white'
            }`}
          >
            <Moon className="h-5 w-5 text-red-500 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="text-sm font-bold">
                {nightEmergencyMode ? 'Modo Nocturno Rojo: ACTIVO' : 'Activar Modo Nocturno / Bajo Consumo'}
              </div>
              <p className="text-xs opacity-85 mt-0.5">
                Reduce consumo de batería en pantallas OLED y evita encandilamiento durante evacuaciones sin luz.
              </p>
            </div>
          </button>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Flashlight className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
              Linterna y Baliza Visual
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setBeaconMode('linterna')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-white min-h-[38px]"
              >
                Linterna Pantalla
              </button>
              <button
                type="button"
                onClick={() => setBeaconMode('baliza_sos')}
                className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 min-h-[38px]"
              >
                Baliza SOS
              </button>
            </div>
          </div>
        </div>

        {/* 2. Quick "Estoy a Salvo / Necesito Apoyo" GPS Check-in */}
        <div
          className={`rounded-xl border p-4 space-y-3 print:hidden ${
            checkinStatus === 'necesita_apoyo'
              ? 'border-red-300 bg-red-50/70 dark:border-red-900/70 dark:bg-red-950/30'
              : 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-900/70 dark:bg-emerald-950/30'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              {checkinStatus === 'necesita_apoyo' ? (
                <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              )}
              Tablero Post-Emergencia · Aviso con GPS
            </div>
            {lastCheckinAt && (
              <span className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Último aviso: {lastCheckinAt}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              onClick={() => setCheckinStatus('a_salvo')}
              className={`rounded-lg border px-3 py-2 font-bold min-h-[38px] transition-colors ${
                checkinStatus === 'a_salvo'
                  ? 'border-emerald-700 bg-emerald-700 text-white'
                  : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
              }`}
            >
              Estoy a Salvo
            </button>
            <button
              type="button"
              onClick={() => setCheckinStatus('necesita_apoyo')}
              className={`rounded-lg border px-3 py-2 font-bold min-h-[38px] transition-colors ${
                checkinStatus === 'necesita_apoyo'
                  ? 'border-red-600 bg-red-600 text-white'
                  : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
              }`}
            >
              Necesito Apoyo / Traslado
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <input
              type="text"
              value={familyName}
              onChange={(e) => setFamilyName(e.target.value)}
              placeholder="Nombre o familia (ej. Familia Rivas)"
              className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white min-h-[38px]"
            />
            <label className="flex items-center justify-between rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950">
              <span className="text-slate-600 dark:text-slate-300">Personas:</span>
              <input
                type="number"
                min={1}
                max={30}
                value={peopleCount}
                onChange={(e) => setPeopleCount(Math.max(1, Number(e.target.value)))}
                className="w-12 text-right font-mono font-bold bg-transparent"
              />
            </label>
          </div>

          <input
            type="text"
            value={checkinNote}
            onChange={(e) => setCheckinNote(e.target.value)}
            placeholder={
              checkinStatus === 'necesita_apoyo'
                ? 'Detalle de apoyo (ej. adulto mayor requiere traslado 4x4 / corte eléctrico)'
                : 'Nota opcional (ej. en Zona Segura Sede Menque)'
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white min-h-[38px]"
          />

          <button
            type="button"
            onClick={() => void handleEstoyASalvo()}
            disabled={submittingCheckin}
            className={`w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-bold text-white min-h-[42px] disabled:opacity-60 ${
              checkinStatus === 'necesita_apoyo'
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-emerald-700 hover:bg-emerald-800'
            }`}
          >
            {copiedSafe ? <Check className="h-4 w-4" aria-hidden="true" /> : <Share2 className="h-4 w-4" aria-hidden="true" />}
            {submittingCheckin
              ? 'Registrando...'
              : copiedSafe
                ? 'Registrado y copiado para WhatsApp / SMS'
                : checkinStatus === 'necesita_apoyo'
                  ? 'Enviar Solicitud de Apoyo + Compartir GPS'
                  : 'Estoy a Salvo · Publicar y Compartir GPS'}
          </button>

          {checkinFeedback && (
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">{checkinFeedback}</p>
          )}
        </div>

        {/* 3. Printable / Downloadable Offline Family Emergency Card */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-sky-600 shrink-0" aria-hidden="true" />
                Ficha Familiar Offline · Tomé y Menque
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Información crítica calculada para su ubicación actual para portar sin internet ni batería.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 print:hidden">
              <button
                type="button"
                onClick={handleDownloadOfflineCard}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 min-h-[34px]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Descargar HTML
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 min-h-[34px]"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Imprimir / PDF
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950 space-y-1">
              <div className="font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                Zona Segura Evaluada ({sectorTitle})
              </div>
              <div className="font-bold text-slate-900 dark:text-white">
                {nearestInfo.nearestSafe.name} ({nearestInfo.nearestSafe.elevationM} msnm)
              </div>
              <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                Ruta est.: {nearestInfo.safeWalkM} m · Abasto: {nearestInfo.nearestSupply.code}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950 space-y-1">
              <div className="font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Radio className="h-3.5 w-3.5 text-violet-600" aria-hidden="true" />
                Canales sin Señal Celular
              </div>
              <div className="font-mono font-bold text-slate-900 dark:text-white">
                VHF Repetidora Menque: 146.520 MHz
              </div>
              <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                130 CONAF · 131 SAMU · 132 Bomberos · 133 Carab.
              </div>
            </div>
          </div>
        </div>

        {/* 4. Quick Siren Acoustic Alert Trigger */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800 print:hidden">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Baliza acústica inmediata:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {playingType ? (
              <button
                type="button"
                onClick={onStopSiren}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
              >
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                Detener Sirena
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onPlaySiren('tsunami')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Volume2 className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                  Tsunami
                </button>
                <button
                  type="button"
                  onClick={() => onPlaySiren('incendio')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Volume2 className="h-3.5 w-3.5 text-orange-600" aria-hidden="true" />
                  Incendio
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
