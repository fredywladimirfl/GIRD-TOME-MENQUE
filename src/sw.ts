/// <reference types="vite/client" />
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst, StaleWhileRevalidate } from 'workbox-strategies';

interface SwManifestEntry {
  url: string;
  revision: string | null;
}

declare global {
  interface Window {
    __WB_MANIFEST?: Array<string | SwManifestEntry>;
  }
}

interface SwExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}

interface SwPushMessageData {
  text(): string;
  json(): unknown;
}

interface SwPushEvent extends SwExtendableEvent {
  data: SwPushMessageData | null;
}

interface SwNotificationAction {
  action: string;
  title: string;
}

interface SwNotificationOptions {
  body?: string;
  icon?: string;
  badge?: string;
  tag?: string;
  renotify?: boolean;
  requireInteraction?: boolean;
  vibrate?: number[];
  data?: Record<string, unknown>;
  actions?: SwNotificationAction[];
}

interface SwNotification {
  data?: Record<string, unknown>;
  close(): void;
}

interface SwNotificationEvent extends SwExtendableEvent {
  action: string;
  notification: SwNotification;
}

interface SwWindowClient {
  url: string;
  focused?: boolean;
  focus(): Promise<SwWindowClient>;
  navigate?(url: string): Promise<SwWindowClient | null>;
  postMessage(message: unknown): void;
}

interface SwGlobalScope {
  location: Location;
  registration: {
    showNotification(title: string, options?: SwNotificationOptions): Promise<void>;
  };
  clients: {
    claim(): Promise<void>;
    matchAll(options?: { type?: string; includeUncontrolled?: boolean }): Promise<SwWindowClient[]>;
    openWindow(url: string): Promise<SwWindowClient | null>;
  };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install' | 'activate', listener: (event: SwExtendableEvent) => void): void;
  addEventListener(type: 'push', listener: (event: SwPushEvent) => void): void;
  addEventListener(type: 'notificationclick', listener: (event: SwNotificationEvent) => void): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
}

const sw = self as unknown as SwGlobalScope;

// 1. Precache Vite build assets injected by vite-plugin-pwa (must reference self.__WB_MANIFEST literally)
precacheAndRoute(self.__WB_MANIFEST || []);
cleanupOutdatedCaches();

// 2. Runtime Caching (App Shell Navigation, Runtime Assets, Google Fonts, OpenStreetMap Tomé–Menque tiles, API Offline Fallback)
registerRoute(
  ({ request, url }) => request.mode === 'navigate' && url.origin === sw.location.origin,
  new NetworkFirst({
    cacheName: 'gird-app-shell',
    networkTimeoutSeconds: 3,
    matchOptions: { ignoreSearch: true },
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      {
        handlerDidError: async () => {
          const fallback = await caches.match('/', { ignoreSearch: true });
          return fallback || undefined;
        },
      },
    ],
  })
);

registerRoute(
  ({ request, url }) =>
    url.origin === sw.location.origin &&
    !url.pathname.startsWith('/api/') &&
    ['script', 'style', 'image', 'font', 'manifest'].includes(request.destination),
  new StaleWhileRevalidate({
    cacheName: 'gird-runtime-assets',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 150,
        maxAgeSeconds: 60 * 60 * 24 * 30,
      }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  })
);

registerRoute(
  /^https:\/\/fonts\.googleapis\.com\/.*/i,
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  })
);

registerRoute(
  /^https:\/\/fonts\.gstatic\.com\/.*/i,
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  })
);

registerRoute(
  /^https:\/\/[a-c]\.tile\.openstreetmap\.org\/.*/i,
  new CacheFirst({
    cacheName: 'osm-tome-menque-tiles',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 450,
        maxAgeSeconds: 60 * 60 * 24 * 30,
      }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  })
);

registerRoute(
  /^https:\/\/(server|services)\.arcgisonline\.com\/ArcGIS\/rest\/services\/.*/i,
  new CacheFirst({
    cacheName: 'esri-satellite-tome-menque-tiles',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 600,
        maxAgeSeconds: 60 * 60 * 24 * 30,
      }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  })
);

registerRoute(
  /\/api\/(geojson|guides|weather|earthquakes|alerts|reports|hydrants)/i,
  new NetworkFirst({
    cacheName: 'gird-api-offline-cache',
    networkTimeoutSeconds: 4,
    plugins: [
      new ExpirationPlugin({
        maxEntries: 40,
        maxAgeSeconds: 60 * 60 * 24 * 7,
      }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  })
);

// 3. Immediate activation for emergency readiness
sw.addEventListener('install', (event) => {
  event.waitUntil(sw.skipWaiting());
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(sw.clients.claim());
});

sw.addEventListener('message', (event) => {
  if (event.data && typeof event.data === 'object' && (event.data as { type?: string }).type === 'SKIP_WAITING') {
    void sw.skipWaiting();
  }
});

// 4. Web Push Notification Listener (Red Alarm alerts even when PWA is closed)
interface RedAlarmPushPayload {
  title?: string;
  body?: string;
  level?: string;
  hazard?: string;
  sector?: string;
  url?: string;
  tag?: string;
  issuedAt?: string;
}

function resolveSameOriginPath(rawUrl: unknown, fallbackPath: string): string {
  try {
    const candidate = typeof rawUrl === 'string' && rawUrl.trim().length > 0 ? rawUrl.trim() : fallbackPath;
    const parsed = new URL(candidate, sw.location.origin);
    if (parsed.origin !== sw.location.origin) {
      return fallbackPath;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallbackPath;
  }
}

sw.addEventListener('push', (event) => {
  let payload: RedAlarmPushPayload = {};
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = parsed as RedAlarmPushPayload;
      }
    } catch {
      const fallbackText = event.data.text();
      if (fallbackText) {
        payload = { body: fallbackText };
      }
    }
  }

  const isRedAlarm = !payload.level || payload.level === 'rojo';
  const title =
    typeof payload.title === 'string' && payload.title.trim().length > 0
      ? payload.title.trim().slice(0, 120)
      : 'ALARMA ROJA · GIRD Tomé–Menque';
  const body =
    typeof payload.body === 'string' && payload.body.trim().length > 0
      ? payload.body.trim().slice(0, 320)
      : 'Se ha activado una Alarma Roja oficial en la comuna de Tomé / Menque. Revise rutas de evacuación.';

  const targetUrl = resolveSameOriginPath(payload.url, '/?view=clima#alertas-oficiales-detalle');

  const options: SwNotificationOptions = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: typeof payload.tag === 'string' && payload.tag ? payload.tag.slice(0, 64) : 'gird-alerta-roja',
    renotify: true,
    requireInteraction: isRedAlarm,
    vibrate: isRedAlarm ? [350, 120, 350, 120, 500] : [200, 100, 200],
    data: {
      url: targetUrl,
      mapUrl: '/?view=mapa',
      level: payload.level || 'rojo',
      hazard: payload.hazard || 'tsunami',
      sector: payload.sector || 'Tomé / Menque',
      issuedAt: payload.issuedAt || new Date().toISOString(),
    },
    actions: [
      { action: 'detail', title: 'Ir al detalle' },
      { action: 'map', title: 'Ver Mapa' },
    ],
  };

  event.waitUntil(sw.registration.showNotification(title, options));
});

// 5. Notification Click Handler (opens PWA or focuses existing tab on the exact view)
sw.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = event.notification.data || {};
  const rawTarget =
    event.action === 'map'
      ? data.mapUrl || '/?view=mapa'
      : data.url || '/?view=clima#alertas-oficiales-detalle';

  const safePath = resolveSameOriginPath(rawTarget, '/?view=clima#alertas-oficiales-detalle');
  const targetUrl = new URL(safePath, sw.location.origin);
  const viewParam = targetUrl.searchParams.get('view') || (event.action === 'map' ? 'mapa' : 'clima');

  event.waitUntil(
    sw.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (windowClients) => {
        for (const client of windowClients) {
          try {
            const clientUrl = new URL(client.url);
            if (clientUrl.origin === sw.location.origin) {
              client.postMessage({
                type: 'PUSH_NAVIGATE',
                view: viewParam,
                hash: targetUrl.hash,
              });
              return client.focus();
            }
          } catch {
            // Continue searching other clients
          }
        }
        return sw.clients.openWindow(targetUrl.href);
      })
  );
});
