import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Compass,
  Copy,
  Download,
  ExternalLink,
  LocateFixed,
  MapPin,
  Navigation,
  PhoneCall,
  Printer,
  QrCode,
  ShieldAlert,
  Waves,
  X,
} from 'lucide-react';
import {
  haversineDistanceMeters,
  SAFE_ZONES,
  SUPPLY_ZONES,
  TOURIST_BEACH_SPOTS,
} from '../data/tomeMenqueGeoJson';

interface TouristQrModeModalProps {
  isOpen: boolean;
  initialSpotId?: string | null;
  initialTab?: 'veraneante' | 'carteles';
  onClose: () => void;
  onFocusMapPoint: (coords: [number, number]) => void;
}

export const TouristQrModeModal: React.FC<TouristQrModeModalProps> = ({
  isOpen,
  initialSpotId,
  initialTab = 'veraneante',
  onClose,
  onFocusMapPoint,
}) => {
  const [activeTab, setActiveTab] = useState<'veraneante' | 'carteles'>(initialTab);
  const [selectedSpotId, setSelectedSpotId] = useState<string>(initialSpotId || TOURIST_BEACH_SPOTS[0].id);
  const [gpsCoords, setGpsCoords] = useState<[number, number] | null>(null);
  const [gpsStatus, setGpsStatus] = useState('');
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [copiedSpotId, setCopiedSpotId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState('');

  useEffect(() => {
    if (initialSpotId && TOURIST_BEACH_SPOTS.some((s) => s.id === initialSpotId)) {
      setSelectedSpotId(initialSpotId);
    }
  }, [initialSpotId]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!isOpen) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const generateAllQrs = async () => {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://gird-tome.local';
      const nextMap: Record<string, string> = {};
      for (const spot of TOURIST_BEACH_SPOTS) {
        const targetUrl = `${origin}/?modo=veraneante&sector=${encodeURIComponent(spot.id)}`;
        try {
          nextMap[spot.id] = await QRCode.toDataURL(targetUrl, {
            width: 240,
            margin: 1,
            color: { dark: '#0F172A', light: '#FFFFFF' },
          });
        } catch {
          // Skip QR error
        }
      }
      if (!cancelled) {
        setQrMap(nextMap);
      }
    };

    void generateAllQrs();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const activeSpot = useMemo(
    () => TOURIST_BEACH_SPOTS.find((s) => s.id === selectedSpotId) || TOURIST_BEACH_SPOTS[0],
    [selectedSpotId]
  );

  const originPoint: [number, number] = gpsCoords || [activeSpot.lat, activeSpot.lon];

  const nearestRoute = useMemo(() => {
    let bestSafe = SAFE_ZONES.find((z) => z.id === activeSpot.nearestSafeZoneId) || SAFE_ZONES[0];
    let minSafeM = haversineDistanceMeters(originPoint[0], originPoint[1], bestSafe.lat, bestSafe.lon);

    if (gpsCoords) {
      for (const sz of SAFE_ZONES) {
        const d = haversineDistanceMeters(gpsCoords[0], gpsCoords[1], sz.lat, sz.lon);
        if (d < minSafeM) {
          minSafeM = d;
          bestSafe = sz;
        }
      }
    }

    let bestSupply = SUPPLY_ZONES[0];
    let minSupplyM = Infinity;
    for (const sup of SUPPLY_ZONES) {
      const d = haversineDistanceMeters(bestSafe.lat, bestSafe.lon, sup.lat, sup.lon);
      if (d < minSupplyM) {
        minSupplyM = d;
        bestSupply = sup;
      }
    }

    const walkingMinutes = Math.max(1, Math.round((minSafeM * 1.25) / 72));
    return { bestSafe, minSafeM, bestSupply, walkingMinutes };
  }, [activeSpot, gpsCoords, originPoint]);

  if (!isOpen) return null;

  const handleUseGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('GPS no disponible en este navegador; usando punto de referencia del balneario.');
      return;
    }
    setGpsStatus('Ubicando posición GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords([pos.coords.latitude, pos.coords.longitude]);
        setGpsStatus(`GPS activo (±${Math.round(pos.coords.accuracy)} m) · Ruta recalculada a zona segura más cercana.`);
      },
      () => {
        setGpsStatus('No se pudo obtener permiso GPS; manteniendo referencia del sector.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const buildSpotUrl = (spotId: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/?modo=veraneante&sector=${encodeURIComponent(spotId)}`;
  };

  const handleCopyUrl = async (spotId: string) => {
    try {
      await navigator.clipboard.writeText(buildSpotUrl(spotId));
      setCopiedSpotId(spotId);
      setCopyError('');
      window.setTimeout(() => setCopiedSpotId(null), 2500);
    } catch {
      setCopyError('No se pudo copiar el enlace. Mantén presionado el botón o descarga el QR.');
      window.setTimeout(() => setCopyError(''), 4000);
    }
  };

  return (
    <div
      className="tourist-qr-modal fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-5 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tourist-qr-modal-title"
    >
      <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-900 px-5 py-4 text-white dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-300 shrink-0">
              <QrCode className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="tourist-qr-modal-title" className="text-base font-extrabold tracking-tight truncate">
                Modo Veraneante / Acceso Rápido QR
              </h2>
              <p className="text-xs text-slate-300 truncate">
                Evacuación peatonal inmediata sobre cota 30 msnm · Playas, Caletas y Campings Tomé–Menque
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modo veraneante"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div
          className="flex border-b border-slate-200 bg-slate-50 px-5 pt-2.5 gap-2 dark:border-slate-800 dark:bg-slate-950"
          role="tablist"
          aria-label="Secciones de evacuación rápida"
        >
          <button
            type="button"
            onClick={() => setActiveTab('veraneante')}
            role="tab"
            aria-selected={activeTab === 'veraneante'}
            aria-controls="tourist-qr-panel"
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors min-h-[40px] ${
              activeTab === 'veraneante'
                ? 'border-sky-600 text-sky-700 dark:text-sky-400'
                : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            Evacuación Rápida (Visitante)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('carteles')}
            role="tab"
            aria-selected={activeTab === 'carteles'}
            aria-controls="tourist-qr-panel"
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors min-h-[40px] ${
              activeTab === 'carteles'
                ? 'border-sky-600 text-sky-700 dark:text-sky-400'
                : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            Carteles QR Caletas y Playas ({TOURIST_BEACH_SPOTS.length})
          </button>
        </div>

        {/* Scrollable Body */}
        <div id="tourist-qr-panel" role="tabpanel" className="p-5 overflow-y-auto space-y-5 flex-1">
          {activeTab === 'veraneante' ? (
            <>
              {/* Bilingual Urgent Banner */}
              <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-red-950 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100 space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-extrabold">
                  <Waves className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
                  ¿Sismo que impide mantenerse en pie o Alarma SAE? EVACÚA A PIE AHORA
                </div>
                <p className="text-xs leading-relaxed">
                  No esperes confirmación ni uses vehículo. Sube hacia zona segura sobre los <strong>30 metros de altura</strong>.
                  <span className="block mt-1 opacity-85 italic">{activeSpot.subtitleEn}</span>
                </p>
              </div>

              {/* Spot Selector + GPS button */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-7">
                  <label
                    htmlFor="tourist-spot-select"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Playa, Caleta o Punto de Acceso
                  </label>
                  <select
                    id="tourist-spot-select"
                    value={selectedSpotId}
                    onChange={(e) => {
                      setSelectedSpotId(e.target.value);
                      setGpsCoords(null);
                      setGpsStatus('');
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white min-h-[42px]"
                  >
                    {TOURIST_BEACH_SPOTS.map((spot) => (
                      <option key={spot.id} value={spot.id}>
                        {spot.name} ({spot.sector})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-5">
                  <button
                    type="button"
                    onClick={handleUseGps}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-700 min-h-[42px]"
                  >
                    <LocateFixed className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Usar mi GPS actual
                  </button>
                </div>
              </div>

              {gpsStatus && (
                <p role="status" aria-live="polite" className="text-xs font-medium text-sky-700 dark:text-sky-400">{gpsStatus}</p>
              )}

              {/* Nearest Safe Zone Guidance Card */}
              <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 dark:border-emerald-800 dark:bg-emerald-950/35 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                      Zona Segura Más Cercana · {nearestRoute.bestSafe.hazardScope}
                    </div>
                    <div className="mt-0.5 text-base font-extrabold text-slate-900 dark:text-white">
                      {nearestRoute.bestSafe.name}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-300">
                      ~{nearestRoute.walkingMinutes} min a pie
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {nearestRoute.minSafeM.toLocaleString('es-CL')} m · Cota {nearestRoute.bestSafe.elevationM} msnm
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  <strong>Indicaciones:</strong> {activeSpot.hazardNote} {nearestRoute.bestSafe.accessNote}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200/80 pt-3 dark:border-emerald-800/70 text-xs">
                  <span className="text-slate-700 dark:text-slate-300">
                    <strong>Abastecimiento / Agua:</strong> {nearestRoute.bestSupply.code} · {nearestRoute.bestSupply.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onFocusMapPoint(originPoint);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 min-h-[38px]"
                  >
                    <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                    Abrir Ruta en el Mapa
                  </button>
                </div>
              </div>

              {/* Emergency Quick Dial Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                {[
                  { code: '132', label: 'Bomberos', cls: 'border-red-200 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200' },
                  { code: '131', label: 'SAMU', cls: 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200' },
                  { code: '133', label: 'Carabineros', cls: 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200' },
                  { code: '130', label: 'CONAF Fuego', cls: 'border-orange-200 bg-orange-50 text-orange-900 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-200' },
                  { code: '137', label: 'Armada Costa', cls: 'border-indigo-200 bg-indigo-50 text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200' },
                ].map((item) => (
                  <a
                    key={item.code}
                    href={`tel:${item.code}`}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2.5 font-bold ${item.cls}`}
                  >
                    <span className="truncate">{item.label}</span>
                    <span className="font-mono text-sm shrink-0">{item.code}</span>
                  </a>
                ))}
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-600 dark:text-slate-300 max-w-xl">
                  Señalética lista para imprimir o descargar e instalar en paraderos, accesos de playa, muelles y campings.
                  Al escanear el QR, el visitante abre automáticamente la ruta a cota segura (+30 m).
                </p>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white min-h-[38px]"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  Imprimir Señalética
                </button>
              </div>

              {copyError && (
                <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
                  {copyError}
                </p>
              )}

              <div className="qr-poster-grid grid grid-cols-1 sm:grid-cols-2 gap-4">
                {TOURIST_BEACH_SPOTS.map((spot) => {
                  const qrSrc = qrMap[spot.id];
                  const safeZone = SAFE_ZONES.find((z) => z.id === spot.nearestSafeZoneId);
                  return (
                    <div
                      key={spot.id}
                      className="qr-poster rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-3 dark:border-slate-800 dark:bg-slate-950"
                    >
                      <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 dark:border-red-900 dark:bg-red-950/40">
                        <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.14em] text-red-800 dark:text-red-300">
                          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                          Evacuación Tsunami
                        </div>
                      </div>

                      <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
                        {qrSrc ? (
                          <img
                            src={qrSrc}
                            alt={`Código QR Evacuación ${spot.name}`}
                            referrerPolicy="no-referrer"
                            className="h-32 w-32 shrink-0 object-contain"
                          />
                        ) : (
                          <div className="h-32 w-32 shrink-0 flex items-center justify-center text-xs text-slate-400" role="status">
                            Generando QR…
                          </div>
                        )}
                        <div className="min-w-0 space-y-1.5">
                          <div className="text-[11px] font-black uppercase tracking-wide text-sky-700 dark:text-sky-400">
                            {spot.sector}
                          </div>
                          <div className="text-sm font-extrabold text-slate-900 dark:text-white leading-tight">
                            {spot.name}
                          </div>
                          <div className="text-xs leading-snug text-slate-600 dark:text-slate-300">
                            Dirígete a pie sobre los <strong>30 msnm</strong>
                          </div>
                          <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            {safeZone?.name || 'Zona Segura'}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSpotId(spot.id);
                            setActiveTab('veraneante');
                          }}
                          className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          Probar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyUrl(spot.id)}
                          className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          {copiedSpotId === spot.id ? (
                            <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          )}
                          {copiedSpotId === spot.id ? 'Copiado' : 'Link'}
                        </button>
                        {qrSrc && (
                          <a
                            href={qrSrc}
                            download={`qr-evacuacion-${spot.id}.png`}
                            className="inline-flex items-center justify-center gap-1 rounded-md bg-sky-600 px-2 py-1.5 font-semibold text-white hover:bg-sky-700"
                          >
                            <Download className="h-3 w-3" aria-hidden="true" />
                            PNG
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
