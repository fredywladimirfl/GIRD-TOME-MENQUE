import { useCallback, useEffect, useRef, useState } from 'react';
import type { LiveGpsSnapshot } from '../types/gird';

export type LiveGpsTrackingState = 'detecting' | 'active' | 'denied' | 'unavailable';

function toSnapshot(coords: GeolocationCoordinates): LiveGpsSnapshot {
  const now = new Date();
  const speedKmh =
    typeof coords.speed === 'number' && Number.isFinite(coords.speed) && coords.speed >= 0
      ? Math.round(coords.speed * 3.6)
      : null;
  const headingDeg =
    typeof coords.heading === 'number' && Number.isFinite(coords.heading) && coords.heading >= 0
      ? Math.round(coords.heading)
      : null;
  return {
    lat: Number(coords.latitude.toFixed(6)),
    lon: Number(coords.longitude.toFixed(6)),
    accuracyM: Math.max(1, Math.round(coords.accuracy)),
    speedKmh,
    headingDeg,
    updatedAt: now.toLocaleTimeString('es-CL', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    isoTimestamp: now.toISOString(),
  };
}

export function distanceKmBetweenCoords(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function useLiveGps() {
  const isSupported = typeof navigator !== 'undefined' && 'geolocation' in navigator;
  const [position, setPosition] = useState<LiveGpsSnapshot | null>(null);
  const [trackingState, setTrackingState] = useState<LiveGpsTrackingState>(
    isSupported ? 'detecting' : 'unavailable'
  );
  const [statusMessage, setStatusMessage] = useState<string>(
    isSupported
      ? 'Buscando señal GPS del dispositivo...'
      : 'Geolocalización no disponible en este navegador.'
  );
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const hasInitialLockRef = useRef(false);
  const [hasInitialLock, setHasInitialLock] = useState(false);

  useEffect(() => {
    if (!isSupported) {
      setTrackingState('unavailable');
      setStatusMessage('Geolocalización no disponible en este navegador.');
      return;
    }

    let cancelled = false;

    const watchId = navigator.geolocation.watchPosition(
      (geoPos) => {
        if (cancelled) return;
        const snap = toSnapshot(geoPos.coords);
        setPosition(snap);
        setTrackingState('active');
        setStatusMessage(`GPS en vivo (±${snap.accuracyM} m)`);
        if (!hasInitialLockRef.current) {
          hasInitialLockRef.current = true;
          setHasInitialLock(true);
        }
      },
      (err) => {
        if (cancelled) return;
        if (err.code === err.PERMISSION_DENIED) {
          setTrackingState('denied');
          setStatusMessage('Permiso GPS denegado en el navegador.');
        } else if (!hasInitialLockRef.current) {
          setTrackingState('detecting');
          setStatusMessage('Esperando fijación satelital / Wi-Fi...');
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 8000,
        timeout: 12000,
      }
    );

    return () => {
      cancelled = true;
      navigator.geolocation.clearWatch(watchId);
    };
  }, [isSupported]);

  const requestGpsFix = useCallback(
    (onSuccess?: (snap: LiveGpsSnapshot) => void) => {
      if (!isSupported) {
        setTrackingState('unavailable');
        setStatusMessage('Navegador sin soporte GPS.');
        return;
      }

      setIsLocating(true);
      navigator.geolocation.getCurrentPosition(
        (geoPos) => {
          const snap = toSnapshot(geoPos.coords);
          setPosition(snap);
          setTrackingState('active');
          setStatusMessage(`GPS actualizado (±${snap.accuracyM} m)`);
          if (!hasInitialLockRef.current) {
            hasInitialLockRef.current = true;
            setHasInitialLock(true);
          }
          setIsLocating(false);
          onSuccess?.(snap);
        },
        (err) => {
          setIsLocating(false);
          if (err.code === err.PERMISSION_DENIED) {
            setTrackingState('denied');
            setStatusMessage('Permiso de ubicación denegado. Habilita GPS en tu navegador.');
          } else {
            setStatusMessage('No se pudo fijar GPS instantáneo. Usando última señal o estación base.');
          }
        },
        {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: 10000,
        }
      );
    },
    [isSupported]
  );

  return {
    position,
    trackingState,
    statusMessage,
    hasInitialLock,
    isLocating,
    requestGpsFix,
  };
}
