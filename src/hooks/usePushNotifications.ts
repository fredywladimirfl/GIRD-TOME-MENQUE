import { useCallback, useEffect, useState } from 'react';

export type PushPermissionState = 'unsupported' | 'default' | 'granted' | 'denied';
export type PushSectorPref = 'ambos' | 'menque' | 'tome';

export interface UsePushNotificationsState {
  isSupported: boolean;
  isIOSNeedsInstall: boolean;
  permission: PushPermissionState;
  isSubscribed: boolean;
  isBusy: boolean;
  sectorPref: PushSectorPref;
  statusMessage: string | null;
  statusTone: 'info' | 'success' | 'error';
  subscriberCount: number | null;
  setSectorPref: (sector: PushSectorPref) => void;
  subscribeToRedAlerts: (sectorOverride?: PushSectorPref) => Promise<boolean>;
  unsubscribeFromPush: () => Promise<boolean>;
  sendTestRedPush: () => Promise<boolean>;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function usePushNotifications(defaultSector: PushSectorPref = 'ambos'): UsePushNotificationsState {
  const isBrowserSupported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  const isIOSNeedsInstall =
    typeof window !== 'undefined' &&
    /iphone|ipad|ipod/i.test(window.navigator.userAgent) &&
    !window.matchMedia('(display-mode: standalone)').matches &&
    (window.navigator as unknown as { standalone?: boolean }).standalone !== true;

  const [permission, setPermission] = useState<PushPermissionState>(() =>
    isBrowserSupported ? (Notification.permission as PushPermissionState) : 'unsupported'
  );
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [sectorPref, setSectorPref] = useState<PushSectorPref>(defaultSector);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<'info' | 'success' | 'error'>('info');
  const [subscriberCount, setSubscriberCount] = useState<number | null>(null);

  const syncExistingSubscription = useCallback(async () => {
    if (!isBrowserSupported) return;
    try {
      setPermission(Notification.permission as PushPermissionState);
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      setIsSubscribed(Boolean(existing));
    } catch {
      // Ignore SW readiness errors prior to registration
    }
  }, [isBrowserSupported]);

  useEffect(() => {
    void syncExistingSubscription();
  }, [syncExistingSubscription]);

  const subscribeToRedAlerts = useCallback(
    async (sectorOverride?: PushSectorPref): Promise<boolean> => {
      if (!isBrowserSupported) {
        setStatusTone('error');
        setStatusMessage(
          isIOSNeedsInstall
            ? 'En iPhone/iPad (iOS 16.4+), primero agregue esta app a su pantalla de inicio para activar avisos Push.'
            : 'Este navegador no soporta Notificaciones Push mediante Service Worker.'
        );
        return false;
      }

      setIsBusy(true);
      setStatusMessage(null);
      const targetSector = sectorOverride || sectorPref;

      try {
        let perm = Notification.permission;
        if (perm === 'default') {
          perm = await Notification.requestPermission();
        }
        setPermission(perm as PushPermissionState);

        if (perm !== 'granted') {
          setStatusTone('error');
          setStatusMessage(
            'Permiso de notificaciones bloqueado o denegado. Habilite las notificaciones en la configuración del navegador para recibir Alarma Roja.'
          );
          return false;
        }

        const keyRes = await fetch('/api/push/vapid-public-key');
        if (!keyRes.ok) {
          throw new Error('No se pudo obtener la clave pública VAPID del servidor.');
        }
        const { publicKey } = (await keyRes.json()) as { publicKey: string };
        const reg = await navigator.serviceWorker.ready;

        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
          const applicationServerKey = urlBase64ToUint8Array(publicKey);
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
          });
        }

        const saveRes = await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subscription: sub.toJSON(),
            sector: targetSector,
            minLevel: 'rojo',
          }),
        });

        if (!saveRes.ok) {
          const errJson = (await saveRes.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || 'Error al registrar suscripción Push en el servidor.');
        }

        const saved = (await saveRes.json()) as { subscriberCount?: number };
        setIsSubscribed(true);
        if (typeof saved.subscriberCount === 'number') {
          setSubscriberCount(saved.subscriberCount);
        }
        setStatusTone('success');
        setStatusMessage(
          'Avisos Push de Alarma Roja activados. Recibirá alertas críticas en este dispositivo incluso con la app cerrada.'
        );
        return true;
      } catch (err) {
        setStatusTone('error');
        setStatusMessage(
          err instanceof Error
            ? err.message
            : 'No fue posible suscribir el dispositivo a Notificaciones Push.'
        );
        return false;
      } finally {
        setIsBusy(false);
      }
    },
    [isBrowserSupported, isIOSNeedsInstall, sectorPref]
  );

  const unsubscribeFromPush = useCallback(async (): Promise<boolean> => {
    if (!isBrowserSupported) return false;
    setIsBusy(true);
    setStatusMessage(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch('/api/push/subscribe', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => {});
        await sub.unsubscribe();
      }
      setIsSubscribed(false);
      setStatusTone('info');
      setStatusMessage('Notificaciones Push en segundo plano desactivadas para este dispositivo.');
      return true;
    } catch {
      setStatusTone('error');
      setStatusMessage('No se pudo desactivar la suscripción Push.');
      return false;
    } finally {
      setIsBusy(false);
    }
  }, [isBrowserSupported]);

  const sendTestRedPush = useCallback(async (): Promise<boolean> => {
    if (!isBrowserSupported) return false;
    setIsBusy(true);
    setStatusMessage(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (!sub) {
        setStatusTone('error');
        setStatusMessage('Primero active los avisos Push para vincular este dispositivo.');
        return false;
      }

      const res = await fetch('/api/push/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          sector: sectorPref,
        }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        sent?: number;
        failed?: number;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(json.error || 'Error enviando notificación Push de prueba.');
      }

      if ((json.sent || 0) > 0) {
        setStatusTone('success');
        setStatusMessage('Push de prueba enviado vía Service Worker. Revise el centro de notificaciones.');
        return true;
      }

      setStatusTone('error');
      setStatusMessage(
        'El servidor intentó despachar el Push, pero el servicio de mensajería del navegador no aceptó el endpoint.'
      );
      return false;
    } catch (err) {
      setStatusTone('error');
      setStatusMessage(
        err instanceof Error ? err.message : 'No se pudo enviar la notificación Push de prueba.'
      );
      return false;
    } finally {
      setIsBusy(false);
    }
  }, [isBrowserSupported, sectorPref]);

  return {
    isSupported: isBrowserSupported,
    isIOSNeedsInstall,
    permission,
    isSubscribed,
    isBusy,
    sectorPref,
    statusMessage,
    statusTone,
    subscriberCount,
    setSectorPref,
    subscribeToRedAlerts,
    unsubscribeFromPush,
    sendTestRedPush,
  };
}
