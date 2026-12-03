import React, { useState } from 'react';
import { Check, Copy, Database, FileCode2, GitBranch, Layers, ShieldCheck } from 'lucide-react';
import {
  DEVELOPMENT_ROADMAP,
  EXTERNAL_AND_INTERNAL_APIS,
  POSTGIS_SQL_SCHEMA,
  TEST_AND_GOVERNANCE_PLAN,
} from '../data/guidesAndSpecs';

type DocTab = 'architecture' | 'postgis' | 'apis' | 'roadmap';

export const ArchitectureDocsPanel: React.FC = () => {
  const [tab, setTab] = useState<DocTab>('architecture');
  const [copiedSql, setCopiedSql] = useState(false);

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(POSTGIS_SQL_SCHEMA);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <section className="space-y-6" aria-label="Documentación técnica, arquitectura PostGIS, APIs y roadmap">
      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Especificación Técnica GIRD Tomé–Menque (SNPC / SENAPRED / SHOA / CONAF)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Arquitectura de referencia, esquema PostGIS, inventario de APIs chilenas, wireframes, roadmap y gobernanza comunitaria.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['architecture', '01. Arquitectura'],
              ['postgis', '02. Esquema PostGIS'],
              ['apis', '03. APIs y Endpoints'],
              ['roadmap', '04. Roadmap y Pruebas'],
            ] as [DocTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                tab === id
                  ? 'bg-slate-900 text-white dark:bg-sky-600'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'architecture' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Layers className="h-4 w-4 text-sky-600" aria-hidden="true" />
              Arquitectura Técnica Event-Driven & Offline-First
            </h3>
            <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                <div className="font-bold text-slate-900 dark:text-white">Capa Cliente (PWA React + Vite + Leaflet)</div>
                <p className="mt-1">
                  Service Worker (Workbox) con estrategia CacheFirst para tiles OpenStreetMap de Menque/Tomé y NetworkFirst con timeout 4s para APIs. Almacenamiento local del Plan Familiar 72h, fichas SENAPRED/SHOA y geometrías GeoJSON base para operación sin señal móvil.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                <div className="font-bold text-slate-900 dark:text-white">Capa API y Tiempo Real (Node.js / Express + SSE)</div>
                <p className="mt-1">
                  Ingesta periódica desacoplada con caché soft-fallback (Open-Meteo cada 3 min; sismos USGS/CSN/EMSC y alertas oficiales sincronizados cada 15 o 30 min configurables). Motor de reglas cruzadas FWI (viento &gt; 40 km/h + HR &lt; 30% + T &gt; 30°C) y difusión vía Server-Sent Events (/api/stream) con reconexión automática.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                <div className="font-bold text-slate-900 dark:text-white">Capa Geoespacial y Persistencia (PostgreSQL + PostGIS + Redis)</div>
                <p className="mt-1">
                  En despliegue productivo: PostGIS 3.4 con índices GIST para intersección espacial ST_Contains contra polígonos ZAIT/IUF y rutas de evacuación, Redis para colas de notificaciones (FCM/APNs + SMS Twilio + Telegram) y TimescaleDB para series climáticas y nodos ESP32 MQTT.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                <div className="font-bold text-slate-900 dark:text-white">Seguridad, Roles y Cumplimiento Ley 19.628</div>
                <p className="mt-1">
                  Cifrado TLS en tránsito, cifrado en reposo para PII de vecinos vulnerables, consentimiento explícito auditable, y control de acceso por rol (Vecino, Brigada Vecinal, Coordinador Municipal, Admin).
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Wireframe Funcional de Pantallas</h3>
            <pre className="overflow-x-auto rounded-lg bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-200">
{`+--------------------------------------------------+
| GIRD Tomé–Menque  | Mapa | Clima | Guías | AYUDA |
+--------------------------------------------------+
| [Menque][Dichato][Tomé]  [GPS]  [A+] [Tema] [PWA]|
+--------------------------------------------------+
|                              | Evaluador Riesgo  |
|   MAPA LEAFLET TOMÉ-MENQUE   | · ZAIT Tsunami    |
|   - Polígonos ZAIT (SHOA)    | · IUF Forestal    |
|   - Polígonos IUF (CONAF)    | · Zona Segura más |
|   - Zonas Seguras (>30m)     |   cercana (m)     |
|   - Zonas Abastecimiento     | · Abastecimiento  |
|   - Rutas de Evacuación      +-------------------+
|   - Sismos y Reportes        | Simulador Ruta    |
|                              | [Tsunami/Incend.] |
|                              | ETA + Countdown   |
+--------------------------------------------------+
| Tabla Zonas de Abastecimiento (Agua/Raciones/kVA)|
+--------------------------------------------------+`}
            </pre>
            <div className="rounded-lg border border-slate-200 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300 space-y-1.5">
              <div className="font-bold text-slate-900 dark:text-white">Despliegue Contenerizado (Docker / Sudamérica)</div>
              <p>
                Contenedor Node.js multi-stage + PostgreSQL/PostGIS + Redis detrás de balanceador TLS (región Santiago/São Paulo con CDN para tiles y assets PWA). Monitoreo con Prometheus (/metrics) y alertas de latencia de ingestión.
              </p>
            </div>
          </div>
        </div>
      )}

      {tab === 'postgis' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-sky-600" aria-hidden="true" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                DDL Completo PostgreSQL 16 + PostGIS 3.4 (Incluye Zonas Seguras y Abastecimiento)
              </h3>
            </div>
            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 min-h-[36px]"
            >
              {copiedSql ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedSql ? 'SQL Copiado' : 'Copiar DDL SQL'}
            </button>
          </div>
          <pre className="overflow-x-auto bg-slate-950 p-5 font-mono text-xs leading-relaxed text-slate-200">
            {POSTGIS_SQL_SCHEMA}
          </pre>
        </div>
      )}

      {tab === 'apis' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800 flex items-center gap-2">
              <FileCode2 className="h-4 w-4 text-sky-600" aria-hidden="true" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                APIs Externas Consumidas (Fuentes Oficiales Chile y Globales)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                    <th className="py-2.5 px-4">Fuente / Organismo</th>
                    <th className="py-2.5 px-4">Endpoint / Feed</th>
                    <th className="py-2.5 px-4">Cadencia</th>
                    <th className="py-2.5 px-4">Uso Operacional</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {EXTERNAL_AND_INTERNAL_APIS.chileanAndGlobal.map((api) => (
                    <tr key={api.agency}>
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white whitespace-nowrap">{api.agency}</td>
                      <td className="py-3 px-4 font-mono text-[11px] text-sky-700 dark:text-sky-400 break-all max-w-md">
                        {api.endpoint}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-600 dark:text-slate-300">{api.cadence}</td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{api.purpose}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                APIs Propias Expuestas (Backend Express Activo en Puerto 3000)
              </h3>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {EXTERNAL_AND_INTERNAL_APIS.internalEndpoints.map((ep) => (
                <div key={ep.path} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-bold text-sky-700 dark:text-sky-400 w-24 shrink-0">{ep.method}</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">{ep.path}</span>
                  </div>
                  <span className="text-slate-600 dark:text-slate-300">{ep.desc}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'roadmap' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {DEVELOPMENT_ROADMAP.map((item) => (
              <div key={item.phase} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <GitBranch className="h-4 w-4 text-sky-600" aria-hidden="true" />
                    {item.phase}
                  </h3>
                  <span className="font-mono text-xs font-semibold text-slate-500">{item.duration}</span>
                </div>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4 leading-relaxed">
                  {item.deliverables.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                Plan de Pruebas (Carga Alerta Roja, Offline, WCAG AA)
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {TEST_AND_GOVERNANCE_PLAN.testing.map((t) => (
                  <div key={t.suite} className="py-2.5">
                    <div className="font-semibold text-slate-900 dark:text-white">{t.suite}</div>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-300">{t.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Plan de Operación Comunitaria (Menque – Municipalidad de Tomé)
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {TEST_AND_GOVERNANCE_PLAN.governance.map((g) => (
                  <div key={g.role} className="py-2.5">
                    <div className="font-semibold text-slate-900 dark:text-white">{g.role}</div>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-300">{g.responsibilities}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
