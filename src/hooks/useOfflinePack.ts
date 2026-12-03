import { useCallback, useEffect, useState } from 'react';
import {
  clearOfflineMapPack,
  downloadTomeMenqueOfflinePack,
  exportOfflinePackageJson,
  getOfflinePackMetadata,
  OFFLINE_PACK_UPDATED_EVENT,
  type OfflineDownloadProgress,
  type OfflinePackMetadata,
} from '../utils/offlineMapCache';

export function useOfflinePack() {
  const [packMeta, setPackMeta] = useState<OfflinePackMetadata | null>(() => getOfflinePackMetadata());
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<OfflineDownloadProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const handleSync = (ev: Event) => {
      const detail = (ev as CustomEvent<OfflinePackMetadata | null>).detail;
      setPackMeta(detail ?? getOfflinePackMetadata());
    };
    const handleStorage = () => {
      setPackMeta(getOfflinePackMetadata());
    };
    window.addEventListener(OFFLINE_PACK_UPDATED_EVENT, handleSync);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(OFFLINE_PACK_UPDATED_EVENT, handleSync);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const downloadPack = useCallback(async (extraImageUrls: string[] = []) => {
    if (downloading) return null;
    setDownloading(true);
    setErrorMsg('');
    setProgress({
      completed: 0,
      total: 100,
      phase: 'shell',
      label: 'Preparando descarga completa para uso sin conexión...',
    });

    try {
      const meta = await downloadTomeMenqueOfflinePack(extraImageUrls, (prog) => {
        setProgress(prog);
      });
      setPackMeta(meta);
      return meta;
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'No se pudo completar la descarga local; verifique su conexión.';
      setErrorMsg(msg);
      return null;
    } finally {
      setDownloading(false);
    }
  }, [downloading]);

  const clearPack = useCallback(async () => {
    await clearOfflineMapPack();
    setPackMeta(null);
    setProgress(null);
    setErrorMsg('');
  }, []);

  const exportJson = useCallback(() => {
    exportOfflinePackageJson();
  }, []);

  return {
    packMeta,
    downloading,
    progress,
    errorMsg,
    downloadPack,
    clearPack,
    exportJson,
  };
}
