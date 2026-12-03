import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  MapPin,
  MessageCircle,
  QrCode,
  Share2,
  X,
} from 'lucide-react';

interface ShareAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  weatherLocation: 'menque' | 'tome';
}

type ShareTargetView = 'inicio' | 'mapa' | 'clima' | 'veraneante';

const SHARE_TARGETS: Array<{ id: ShareTargetView; label: string; query: string }> = [
  { id: 'inicio', label: 'Tablero completo', query: '' },
  { id: 'mapa', label: 'Mapa y evacuación', query: '?view=mapa' },
  { id: 'clima', label: 'Clima y alertas', query: '?view=clima' },
  { id: 'veraneante', label: 'Modo veraneante', query: '?modo=veraneante' },
];

export const ShareAppModal: React.FC<ShareAppModalProps> = ({
  isOpen,
  onClose,
  weatherLocation,
}) => {
  const [targetView, setTargetView] = useState<ShareTargetView>('inicio');
  const [preferPublicUrl, setPreferPublicUrl] = useState(true);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedType, setCopiedType] = useState<'url' | 'message' | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string>('');

  const { isDevHost, baseOrigin, publicOrigin } = useMemo(() => {
    if (typeof window === 'undefined') {
      return {
        isDevHost: false,
        baseOrigin: 'https://gird-tome-menque.local',
        publicOrigin: 'https://gird-tome-menque.local',
      };
    }
    const { origin, protocol, hostname, port } = window.location;
    const isDev = hostname.startsWith('ais-dev-');
    const derivedPublic = isDev
      ? `${protocol}//${hostname.replace(/^ais-dev-/, 'ais-pre-')}${port ? `:${port}` : ''}`
      : origin;
    return {
      isDevHost: isDev,
      baseOrigin: origin,
      publicOrigin: derivedPublic,
    };
  }, []);

  const selectedQuery = useMemo(
    () => SHARE_TARGETS.find((t) => t.id === targetView)?.query || '',
    [targetView]
  );

  const shareUrl = useMemo(() => {
    const root = isDevHost && preferPublicUrl ? publicOrigin : baseOrigin;
    return `${root}/${selectedQuery}`;
  }, [isDevHost, preferPublicUrl, publicOrigin, baseOrigin, selectedQuery]);

  const sectorTitle = weatherLocation === 'tome' ? 'Tomé Centro' : 'Menque';

  const shareMessage = useMemo(
    () =>
      `GIRD Tomé–Menque (${sectorTitle}): plataforma comunitaria de alertas oficiales (SENAPRED, SHOA, CONAF, CSN), mapa de zonas seguras, agua APR y evacuación.\n\nÁbrela o instálala aquí: ${shareUrl}`,
    [sectorTitle, shareUrl]
  );

  const whatsappHref = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(shareMessage)}`,
    [shareMessage]
  );

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setShareFeedback('');

    void QRCode.toDataURL(shareUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, shareUrl]);

  if (!isOpen) return null;

  const handleCopy = async (kind: 'url' | 'message', text: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setCopiedType(kind);
      setShareFeedback(
        kind === 'url'
          ? 'Enlace copiado al portapapeles.'
          : 'Mensaje de invitación copiado al portapapeles.'
      );
      window.setTimeout(() => setCopiedType(null), 2200);
    } catch {
      setShareFeedback('No se pudo copiar automáticamente; selecciona el enlace arriba.');
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'GIRD Tomé–Menque · Gestión de Riesgos y Emergencias',
          text: `Accede al monitoreo de alertas, sismos y rutas de evacuación para Tomé y Menque:`,
          url: shareUrl,
        });
        setShareFeedback('Compartido correctamente.');
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    await handleCopy('message', shareMessage);
  };

  const canUseNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-app-modal-title"
    >
      <div className="relative w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-600 text-white shrink-0">
              <Share2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="share-app-modal-title"
                className="font-display text-base font-extrabold text-slate-900 dark:text-white truncate"
              >
                Compartir GIRD Tomé–Menque
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Envía acceso directo a vecinos, brigadistas y veraneantes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de compartir"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-5 text-xs">
          {/* Destination view selector */}
          <div>
            <span className="block font-bold text-slate-800 dark:text-slate-200 mb-2">
              ¿Qué pantalla quieres abrir al compartir?
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {SHARE_TARGETS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTargetView(item.id)}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-semibold text-center transition-colors min-h-[38px] ${
                    targetView === item.id
                      ? 'border-sky-600 bg-sky-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {isDevHost && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 dark:border-amber-900/60 dark:bg-amber-950/30 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-amber-950 dark:text-amber-200">
                  Tipo de enlace
                </span>
                <div className="inline-flex rounded-lg border border-amber-300 bg-white p-0.5 dark:border-amber-800 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setPreferPublicUrl(true)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      preferPublicUrl
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Enlace compartido
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreferPublicUrl(false)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      !preferPublicUrl
                        ? 'bg-slate-800 text-white dark:bg-slate-700'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Vista actual
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-amber-900 dark:text-amber-300">
                Para que terceros abran el enlace compartido, recuerda habilitar el acceso desde el botón <strong>Share</strong> de la plataforma.
              </p>
            </div>
          )}

          {/* URL Copy box */}
          <div>
            <label
              htmlFor="gird-share-url-input"
              className="block font-bold text-slate-800 dark:text-slate-200 mb-1.5"
            >
              Enlace directo de la aplicación
            </label>
            <div className="flex items-stretch gap-2">
              <input
                id="gird-share-url-input"
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              />
              <button
                type="button"
                onClick={() => void handleCopy('url', shareUrl)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700 shrink-0 min-h-[40px]"
              >
                {copiedType === 'url' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copiar
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Primary Share Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {canUseNativeShare && (
              <button
                type="button"
                onClick={() => void handleNativeShare()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-sky-700 min-h-[44px]"
              >
                <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                Compartir ahora
              </button>
            )}
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 min-h-[44px]"
            >
              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              Enviar por WhatsApp
            </a>
            <button
              type="button"
              onClick={() => void handleCopy('message', shareMessage)}
              className={`inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700 min-h-[44px] ${
                canUseNativeShare ? '' : 'sm:col-span-2'
              }`}
            >
              {copiedType === 'message' ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  Invitación copiada
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Copiar invitación
                </>
              )}
            </button>
          </div>

          {shareFeedback && (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              {shareFeedback}
            </div>
          )}

          {/* QR Code Block for in-person neighborhood / brigade sharing */}
          <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex h-32 w-32 items-center justify-center rounded-xl border border-slate-200 bg-white p-2 shrink-0 dark:border-slate-700">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Código QR para compartir ${shareUrl}`}
                  className="h-full w-full object-contain"
                />
              ) : (
                <QrCode className="h-10 w-10 text-slate-400" aria-hidden="true" />
              )}
            </div>
            <div className="flex-1 space-y-2 text-center sm:text-left">
              <div className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                <MapPin className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                Escaneo rápido en terreno (Junta de Vecinos / Sede APR)
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Cualquier persona puede apuntar la cámara de su teléfono a este código QR para abrir inmediatamente el tablero en el enlace seleccionado.
              </p>
              {qrDataUrl && (
                <a
                  href={qrDataUrl}
                  download={`gird-tome-menque-qr-${targetView}.png`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Descargar QR (PNG)
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
