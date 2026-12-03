import React, { useEffect, useMemo, useState } from 'react';
import { Bell, CalendarClock, CheckSquare, Flame, ShieldCheck, Square } from 'lucide-react';
import type { WeatherTelemetry } from '../types/gird';

interface IufFirebreakChecklistCardProps {
  menqueWeather?: WeatherTelemetry | null;
  tomeWeather?: WeatherTelemetry | null;
  activeWeather: WeatherTelemetry | null;
}

interface FirebreakTaskItem {
  id: string;
  label: string;
  zoneSpec: string;
}

const FIREBREAK_TASKS: FirebreakTaskItem[] = [
  {
    id: 'desmalezado_10m',
    label: 'Desmalezado y retiro de pasto seco en franja de 10 m alrededor de la vivienda',
    zoneSpec: 'Franja Crítica 0–10 m (CONAF)',
  },
  {
    id: 'poda_copas_30m',
    label: 'Poda de ramas bajas (> 2 m del suelo) y separación de copas en perímetro 10–30 m',
    zoneSpec: 'Zona Amortiguación 10–30 m',
  },
  {
    id: 'canaletas_techos',
    label: 'Limpieza de acículas de pino y hojas secas en techos, canaletas y bajadas de agua',
    zoneSpec: 'Prevención Pavesas IUF',
  },
  {
    id: 'acceso_carro_35m',
    label: 'Portón y camino interior despejado (ancho ≥ 3,5 m) para ingreso de carro bomba o aljibe',
    zoneSpec: 'Acceso Combate 4x4',
  },
  {
    id: 'reserva_agua_manguera',
    label: 'Estanque o tambores con reserva de agua ≥ 200 L y manguera/motobomba operativa',
    zoneSpec: 'Autonomía Primer Ataque',
  },
  {
    id: 'lena_combustible_lejos',
    label: 'Leña, gas y bidones reubicados a más de 10 m de muros y aleros inflamables',
    zoneSpec: 'Seguridad Domiciliaria',
  },
];

const FIREBREAK_STORAGE_KEY = 'gird_iuf_firebreak_v1';

interface FirebreakStorageState {
  sector: 'Menque Rural' | 'Cerros de Tomé' | 'Dichato / Coliumo' | 'Punta de Parra / Rafael';
  checked: Record<string, boolean>;
  reminderEnabled: boolean;
  nextReviewDate: string;
}

function getDefaultNextSunday(): string {
  const now = new Date();
  const daysToSunday = (7 - now.getDay()) % 7 || 7;
  const target = new Date(now.getTime() + daysToSunday * 86_400_000);
  return target.toISOString().slice(0, 10);
}

export const IufFirebreakChecklistCard: React.FC<IufFirebreakChecklistCardProps> = ({
  menqueWeather,
  tomeWeather,
  activeWeather,
}) => {
  const [state, setState] = useState<FirebreakStorageState>(() => {
    try {
      const raw = localStorage.getItem(FIREBREAK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<FirebreakStorageState>;
        return {
          sector: parsed.sector || 'Menque Rural',
          checked: parsed.checked || { desmalezado_10m: true },
          reminderEnabled: Boolean(parsed.reminderEnabled),
          nextReviewDate: parsed.nextReviewDate || getDefaultNextSunday(),
        };
      }
    } catch {
      // Ignore storage read errors
    }
    return {
      sector: 'Menque Rural',
      checked: { desmalezado_10m: true },
      reminderEnabled: false,
      nextReviewDate: getDefaultNextSunday(),
    };
  });
  const [reminderFeedback, setReminderFeedback] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(FIREBREAK_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  const ruleStations = useMemo(() => {
    const stations = [menqueWeather, tomeWeather].filter((s): s is WeatherTelemetry => Boolean(s));
    if (stations.length === 0 && activeWeather) {
      stations.push(activeWeather);
    }
    return stations.map((st) => {
      const tempOk = st.current.temperature >= 30;
      const rhOk = st.current.humidity <= 30;
      const windOk = st.current.windSpeed >= 30;
      const isPuelche =
        st.current.windDirection >= 65 && st.current.windDirection <= 145 && st.current.windSpeed >= 22;
      const count = [tempOk, rhOk, windOk].filter(Boolean).length;
      return {
        id: st.locationId,
        name: st.locationId === 'menque' ? 'Menque Rural' : 'Tomé Centro',
        temp: st.current.temperature,
        rh: st.current.humidity,
        wind: st.current.windSpeed,
        windCardinal: st.current.windCardinal,
        tempOk,
        rhOk,
        windOk,
        isPuelche,
        count,
      };
    });
  }, [activeWeather, menqueWeather, tomeWeather]);

  const completedCount = FIREBREAK_TASKS.filter((t) => state.checked[t.id]).length;
  const completionPct = Math.round((completedCount / FIREBREAK_TASKS.length) * 100);

  const toggleTask = (id: string) => {
    setState((prev) => ({
      ...prev,
      checked: { ...prev.checked, [id]: !prev.checked[id] },
    }));
  };

  const handleToggleReminder = async () => {
    const nextEnabled = !state.reminderEnabled;
    setState((prev) => ({ ...prev, reminderEnabled: nextEnabled }));

    if (!nextEnabled) {
      setReminderFeedback('Recordatorio preventivo desactivado.');
      window.setTimeout(() => setReminderFeedback(''), 3000);
      return;
    }

    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const perm =
          Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
        if (perm === 'granted') {
          new Notification('Recordatorio Cortafuegos IUF · GIRD Tomé–Menque', {
            body: `Revisión programada (${state.sector}) para el ${state.nextReviewDate}. Mantenga franja de 10–30 m despejada antes de regla 30-30-30.`,
            icon: '/pwa-192x192.png',
          });
          setReminderFeedback(`Recordatorio activo para ${state.nextReviewDate} con notificación local.`);
        } else {
          setReminderFeedback(`Recordatorio guardado para ${state.nextReviewDate} (permiso notificación denegado).`);
        }
      } catch {
        setReminderFeedback(`Recordatorio preventivo guardado para ${state.nextReviewDate}.`);
      }
    } else {
      setReminderFeedback(`Recordatorio preventivo guardado para ${state.nextReviewDate}.`);
    }
    window.setTimeout(() => setReminderFeedback(''), 4500);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Flame className="h-4 w-4 text-orange-600 shrink-0" aria-hidden="true" />
            Gestión Preventiva Cortafuegos IUF (10–30 m) y Regla 30-30-30
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Vigilancia de factores 30-30-30 (≥30 °C · ≤30 % HR · ≥30 km/h) y lista de verificación comunitaria antes de viento Puelche.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
            {completedCount}/{FIREBREAK_TASKS.length} ({completionPct}%)
          </span>
        </div>
      </div>

      {/* Live 30-30-30 Meter per Station */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {ruleStations.map((st) => (
          <div
            key={st.id}
            className={`rounded-lg border p-3.5 text-xs space-y-2.5 ${
              st.count === 3
                ? 'border-red-400 bg-red-50/80 dark:border-red-800 dark:bg-red-950/40'
                : st.count === 2 || st.isPuelche
                  ? 'border-orange-300 bg-orange-50/70 dark:border-orange-800 dark:bg-orange-950/30'
                  : 'border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-950'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900 dark:text-white">{st.name}</span>
              <span
                className={`font-mono text-[11px] font-bold ${
                  st.count === 3
                    ? 'text-red-700 dark:text-red-300'
                    : st.count === 2
                      ? 'text-orange-700 dark:text-orange-300'
                      : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {st.count}/3 criterios 30-30-30 {st.isPuelche ? '· Puelche ESE' : ''}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
              <div
                className={`rounded-md border px-2 py-1.5 ${
                  st.tempOk
                    ? 'border-red-400 bg-white text-red-700 dark:bg-slate-900 dark:text-red-300'
                    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <div className="text-[10px] font-sans text-slate-500">Temp ≥30°C</div>
                <div className="font-bold">{st.temp.toFixed(1)}°C</div>
              </div>
              <div
                className={`rounded-md border px-2 py-1.5 ${
                  st.rhOk
                    ? 'border-orange-400 bg-white text-orange-700 dark:bg-slate-900 dark:text-orange-300'
                    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <div className="text-[10px] font-sans text-slate-500">HR ≤30%</div>
                <div className="font-bold">{Math.round(st.rh)}%</div>
              </div>
              <div
                className={`rounded-md border px-2 py-1.5 ${
                  st.windOk
                    ? 'border-amber-400 bg-white text-amber-700 dark:bg-slate-900 dark:text-amber-300'
                    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <div className="text-[10px] font-sans text-slate-500">Viento ≥30</div>
                <div className="font-bold">
                  {Math.round(st.wind)} km/h {st.windCardinal}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Firebreak Sector & Preventive Reminder Controls */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
        <div className="md:col-span-4">
          <label
            htmlFor="firebreak-sector-select"
            className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            Sector de Franja Cortafuego
          </label>
          <select
            id="firebreak-sector-select"
            value={state.sector}
            onChange={(e) =>
              setState((prev) => ({
                ...prev,
                sector: e.target.value as FirebreakStorageState['sector'],
              }))
            }
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white min-h-[38px]"
          >
            <option value="Menque Rural">Menque Rural (Pino / Eucalipto)</option>
            <option value="Cerros de Tomé">Cerros de Tomé (Alto / Frutillares)</option>
            <option value="Dichato / Coliumo">Laderas Dichato / Coliumo</option>
            <option value="Punta de Parra / Rafael">Punta de Parra / Valle Rafael</option>
          </select>
        </div>

        <div className="md:col-span-4">
          <label
            htmlFor="firebreak-review-date"
            className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            Próxima Jornada Desmalezado Vecinal
          </label>
          <div className="relative">
            <CalendarClock className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              id="firebreak-review-date"
              type="date"
              value={state.nextReviewDate}
              onChange={(e) => setState((prev) => ({ ...prev, nextReviewDate: e.target.value }))}
              className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white min-h-[38px]"
            />
          </div>
        </div>

        <div className="md:col-span-4">
          <button
            type="button"
            onClick={handleToggleReminder}
            className={`w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors min-h-[38px] ${
              state.reminderEnabled
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'border border-orange-300 bg-orange-50 text-orange-950 hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-100'
            }`}
          >
            {state.reminderEnabled ? <ShieldCheck className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
            {state.reminderEnabled ? 'Recordatorio Preventivo Activo' : 'Activar Recordatorio Preventivo'}
          </button>
        </div>

        {reminderFeedback && (
          <div className="md:col-span-12 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            {reminderFeedback}
          </div>
        )}
      </div>

      {/* Progress bar */}
      <div className="space-y-1.5">
        <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              completionPct === 100 ? 'bg-emerald-500' : 'bg-orange-500'
            }`}
            style={{ width: `${completionPct}%` }}
          />
        </div>
      </div>

      {/* Interactive Checklist */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {FIREBREAK_TASKS.map((task) => {
          const checked = Boolean(state.checked[task.id]);
          return (
            <button
              key={task.id}
              type="button"
              onClick={() => toggleTask(task.id)}
              aria-pressed={checked}
              className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors min-h-[48px] ${
                checked
                  ? 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/30'
                  : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-900'
              }`}
            >
              {checked ? (
                <CheckSquare className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <Square className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1 space-y-0.5">
                <span
                  className={`block text-xs font-semibold leading-snug ${
                    checked ? 'text-slate-700 line-through dark:text-slate-300' : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {task.label}
                </span>
                <span className="block text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {task.zoneSpec}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
