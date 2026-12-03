import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckSquare,
  Download,
  Phone,
  Plus,
  QrCode,
  Radio,
  ShieldAlert,
  Square,
  Trash2,
  Users,
} from 'lucide-react';
import {
  EMERGENCY_DIRECTORY,
  EMERGENCY_GUIDES,
  KIT_72H_ITEMS,
  LOCAL_RADIO_CHANNELS,
} from '../data/guidesAndSpecs';
import { downloadKit72hPdf } from '../utils/generateKit72hPdf';
import { OfflinePackButton } from './OfflinePackButton';
import type { FamilyPlan, HazardType } from '../types/gird';

const STORAGE_KEY_FAMILY_PLAN = 'gird_tome_menque_family_plan_v1';

const DEFAULT_FAMILY_PLAN: FamilyPlan = {
  householdName: 'Familia Sector Menque',
  sector: 'Menque Alto · Camino Público',
  primaryMeetingPoint: 'Sede Junta de Vecinos Menque (Cota 54 m)',
  secondaryMeetingPoint: 'Zona Segura Menque Alto / Estanque APR (ZA-01)',
  emergencyContactName: 'Familiar fuera de zona costera (Concepción / Chillán)',
  emergencyContactPhone: '+56 9 ',
  members: [
    { id: 'm1', name: 'Titular del Hogar', relation: 'Adulto', medicalNotes: 'Sin requerimientos especiales', phone: '' },
  ],
  kitChecklist: {
    agua: true,
    linterna: true,
  },
};

interface GuidesAndPlanPanelProps {
  onOpenTouristQr?: (tab?: 'veraneante' | 'carteles') => void;
}

export const GuidesAndPlanPanel: React.FC<GuidesAndPlanPanelProps> = ({ onOpenTouristQr }) => {
  const [selectedGuideId, setSelectedGuideId] = useState<HazardType>('tsunami');
  const [plan, setPlan] = useState<FamilyPlan>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_FAMILY_PLAN);
      if (saved) return JSON.parse(saved);
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_FAMILY_PLAN;
  });

  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberRelation, setNewMemberRelation] = useState('Adulto Mayor');
  const [newMemberMedical, setNewMemberMedical] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [pdfNotice, setPdfNotice] = useState('');

  const handleDownloadKitPdf = () => {
    downloadKit72hPdf(plan);
    setPdfNotice('PDF imprimible descargado.');
    window.setTimeout(() => setPdfNotice(''), 3500);
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_FAMILY_PLAN, JSON.stringify(plan));
    } catch {
      // Ignore storage quota errors
    }
  }, [plan]);

  const activeGuide = EMERGENCY_GUIDES.find((g) => g.id === selectedGuideId) || EMERGENCY_GUIDES[0];

  const completedKitCount = KIT_72H_ITEMS.filter((item) => plan.kitChecklist[item.id]).length;
  const kitPct = Math.round((completedKitCount / KIT_72H_ITEMS.length) * 100);

  const toggleKitItem = (id: string) => {
    setPlan((prev) => ({
      ...prev,
      kitChecklist: {
        ...prev.kitChecklist,
        [id]: !prev.kitChecklist[id],
      },
    }));
  };

  const addMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim()) return;
    setPlan((prev) => ({
      ...prev,
      members: [
        ...prev.members,
        {
          id: `mem-${Date.now()}`,
          name: newMemberName.trim(),
          relation: newMemberRelation,
          medicalNotes: newMemberMedical.trim() || 'Sin observaciones médicas',
          phone: '',
        },
      ],
    }));
    setNewMemberName('');
    setNewMemberMedical('');
    setSavedNotice('Integrante guardado en dispositivo para acceso sin señal.');
    window.setTimeout(() => setSavedNotice(''), 3000);
  };

  const removeMember = (id: string) => {
    setPlan((prev) => ({
      ...prev,
      members: prev.members.filter((m) => m.id !== id),
    }));
  };

  return (
    <section className="space-y-6" aria-label="Guías offline, plan familiar de emergencia y directorio">
      <OfflinePackButton variant="card" />

      {/* Offline Emergency Action Cards */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-sky-600" aria-hidden="true" />
              Guías de Actuación por Amenaza (Disponibles Offline)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Protocolos alineados con SENAPRED, SHOA (autoevacuación costera), CONAF, DMC y SERNAGEOMIN.
            </p>
          </div>
          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            Guardado en dispositivo para uso sin señal
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {EMERGENCY_GUIDES.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setSelectedGuideId(g.id)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                selectedGuideId === g.id
                  ? 'bg-slate-900 text-white dark:bg-sky-600'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {g.title.split(' (')[0]}
            </button>
          ))}
        </div>

        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" aria-hidden="true" />
            <div>
              <div className="text-xs font-bold uppercase tracking-wide opacity-80">{activeGuide.agency}</div>
              <p className="mt-1 text-sm font-semibold leading-relaxed">{activeGuide.criticalRule}</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-1">
          <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2.5">Antes (Prevención)</h3>
            <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4 leading-relaxed">
              {activeGuide.before.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2.5">Durante (Respuesta)</h3>
            <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4 leading-relaxed">
              {activeGuide.during.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2.5">Después (Recuperación)</h3>
            <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4 leading-relaxed">
              {activeGuide.after.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Interactive Family Plan + 72h Emergency Kit */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="h-4 w-4 text-sky-600" aria-hidden="true" />
              Plan de Emergencia Familiar (Guardado Local)
            </h2>
            {savedNotice && <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{savedNotice}</span>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Nombre Grupo Familiar</label>
              <input
                type="text"
                value={plan.householdName}
                onChange={(e) => setPlan({ ...plan, householdName: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white min-h-[40px]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Sector / Domicilio Base</label>
              <input
                type="text"
                value={plan.sector}
                onChange={(e) => setPlan({ ...plan, sector: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white min-h-[40px]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Punto de Encuentro Principal (Zona Segura)
              </label>
              <input
                type="text"
                value={plan.primaryMeetingPoint}
                onChange={(e) => setPlan({ ...plan, primaryMeetingPoint: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white min-h-[40px]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Contacto Externo (Fuera de Tomé para avisar estado)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Nombre contacto"
                  value={plan.emergencyContactName}
                  onChange={(e) => setPlan({ ...plan, emergencyContactName: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white min-h-[40px]"
                />
                <input
                  type="tel"
                  placeholder="+56 9 1234 5678"
                  value={plan.emergencyContactPhone}
                  onChange={(e) => setPlan({ ...plan, emergencyContactPhone: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white min-h-[40px]"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-3 dark:border-slate-800 space-y-2">
            <div className="text-xs font-bold text-slate-900 dark:text-white">Integrantes Registrados ({plan.members.length})</div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {plan.members.map((m) => (
                <div key={m.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-white">{m.name}</span>
                    <span className="text-slate-500"> · {m.relation} · {m.medicalNotes}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeMember(m.id)}
                    aria-label={`Eliminar integrante ${m.name}`}
                    className="p-2 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={addMember} className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
              <input
                type="text"
                placeholder="Nombre integrante"
                value={newMemberName}
                onChange={(e) => setNewMemberName(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 min-h-[40px]"
              />
              <select
                value={newMemberRelation}
                onChange={(e) => setNewMemberRelation(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 min-h-[40px]"
              >
                <option>Adulto Mayor</option>
                <option>Adulto</option>
                <option>Niño / Niña</option>
                <option>Movilidad Reducida</option>
                <option>Mascota</option>
              </select>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  placeholder="Medicación / alergia"
                  value={newMemberMedical}
                  onChange={(e) => setNewMemberMedical(e.target.value)}
                  className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 min-h-[40px]"
                />
                <button
                  type="submit"
                  aria-label="Agregar integrante"
                  className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-3 text-white hover:bg-slate-800 dark:bg-sky-600 min-h-[40px]"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* 72-Hour Kit Checklist */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CheckSquare className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                Mochila de Emergencia · Kit 72 Horas
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Autonomía básica ante corte de luz, agua APR y caminos rurales en Menque–Tomé.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {completedKitCount}/{KIT_72H_ITEMS.length} ({kitPct}%)
              </span>
              <button
                type="button"
                onClick={handleDownloadKitPdf}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 whitespace-nowrap shrink-0 min-h-[38px]"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Descargar PDF Imprimible
              </button>
            </div>
          </div>

          {pdfNotice && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {pdfNotice}
            </p>
          )}

          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-emerald-600 transition-all duration-200"
              style={{ width: `${kitPct}%` }}
            />
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {KIT_72H_ITEMS.map((item) => {
              const checked = Boolean(plan.kitChecklist[item.id]);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleKitItem(item.id)}
                  className="w-full py-2.5 flex items-start gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 px-1 rounded-md transition-colors min-h-[44px]"
                >
                  {checked ? (
                    <CheckSquare className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <Square className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <div className="text-xs">
                    <div className={`font-medium ${checked ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'}`}>
                      {item.label}
                    </div>
                    <div className="text-slate-500">{item.category}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Emergency Dial Directory + Local Radio Mode */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Phone className="h-4 w-4 text-red-600" aria-hidden="true" />
            Directorio de Emergencias con Llamada Directa (Chile)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {EMERGENCY_DIRECTORY.map((c) => (
              <a
                key={c.code}
                href={`tel:${c.tel}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60 transition-colors min-h-[56px]"
              >
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{c.name}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{c.scope}</div>
                </div>
                <span className="font-mono text-base font-extrabold text-red-600 dark:text-red-400 tabular-nums shrink-0">
                  {c.code}
                </span>
              </a>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Radio className="h-4 w-4 text-violet-600" aria-hidden="true" />
            Modo Radio de Emergencia (Sin Señal Móvil)
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            En cortes de energía o congestión celular en Menque, Dichato y Tomé, sintonice radio analógica o canal VHF vecinal. Esta ficha permanece accesible offline.
          </p>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {LOCAL_RADIO_CHANNELS.map((ch) => (
              <div key={ch.freq} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">{ch.band}</div>
                  <div className="text-slate-500 dark:text-slate-400">{ch.note}</div>
                </div>
                <span className="font-mono font-bold text-violet-700 dark:text-violet-400 whitespace-nowrap shrink-0">
                  {ch.freq}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {onOpenTouristQr && (
        <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-5 dark:border-sky-900/60 dark:bg-sky-950/30 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <QrCode className="h-4 w-4 text-sky-600" aria-hidden="true" />
              Modo Veraneante y Señalética QR para Playas y Caletas
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Genere carteles QR listos para imprimir en Dichato, Coliumo, Menque Bajo, Cocholguín, Bellavista y Punta de Parra con acceso directo en 1 toque a rutas sobre cota 30 m.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenTouristQr('veraneante')}
              className="rounded-lg border border-sky-300 bg-white px-3.5 py-2 text-xs font-semibold text-sky-900 hover:bg-sky-100 dark:border-sky-800 dark:bg-slate-900 dark:text-sky-200 min-h-[40px]"
            >
              Probar Vista Veraneante
            </button>
            <button
              type="button"
              onClick={() => onOpenTouristQr('carteles')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-700 min-h-[40px]"
            >
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              Abrir Carteles QR Imprimibles
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
