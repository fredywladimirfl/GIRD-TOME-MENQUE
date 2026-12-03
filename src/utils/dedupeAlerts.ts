import type { ActiveAlert, AlertLevel } from '../types/gird';

const LEVEL_PRIORITY: Record<AlertLevel, number> = {
  rojo: 4,
  naranja: 3,
  amarillo: 2,
  verde: 1,
};

const STOPWORDS = new Set([
  'para',
  'comuna',
  'comunas',
  'region',
  'regiones',
  'alerta',
  'temprana',
  'preventiva',
  'monitoreo',
  'boletin',
  'estado',
  'nivel',
  'actividad',
  'amenaza',
  'entre',
  'sector',
  'chile',
  'biobio',
  'actualizacion',
  'vigente',
]);

export function normalizeAlertText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSignificantTokens(value: string): Set<string> {
  const norm = normalizeAlertText(value);
  const tokens = norm.split(' ').filter((w) => w.length >= 4 && !STOPWORDS.has(w));
  return new Set(tokens);
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function getCanonicalAlertKey(alert: ActiveAlert): string {
  const id = alert.id || '';
  if (id.startsWith('al-eq-m4-')) return `quake:${id.slice('al-eq-m4-'.length)}`;
  if (id.startsWith('al-eq-')) return `quake:${id.slice('al-eq-'.length)}`;
  if (id.startsWith('hist-csn-')) return `quake:${id.slice('hist-csn-'.length)}`;
  if (id === 'al-shoa-verde' || id === 'hist-shoa-38h') return 'standing:shoa:snam_normal';
  if (id === 'al-sernageomin-chillan-eav3' || id === 'hist-sernageomin-32h') {
    return 'standing:sernageomin:nevados_chillan_eav3';
  }
  if (id === 'hist-senapred-30h') return 'standing:senapred:prev_biobio';
  if (id.startsWith('al-fwi-')) return 'standing:conaf:fwi';
  if (id.startsWith('al-dmc-')) return `standing:dmc:${id}`;
  if (id.startsWith('al-road-')) return `standing:road:${id}`;

  const normTitle = normalizeAlertText(alert.title || '');
  if (alert.source === 'SENAPRED') {
    if (normTitle.includes('nevados de chillan')) return 'senapred:volcan:nevados_chillan';
    if (normTitle.includes('marejada')) return 'senapred:marejada:borde_costero';
    if (normTitle.includes('incendios forestales') && normTitle.includes('biobio')) {
      return 'senapred:incendio:biobio_if';
    }
  }

  const strippedTitle = normTitle
    .replace(
      /^(se declara|se actualiza|se modifica|se amplia|amplia|cancelacion|monitoreo|boletin)\s+/g,
      ''
    )
    .replace(/\bregion de valparaiso\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return `${alert.source}::${alert.hazard}::${strippedTitle}`;
}

function isSyntheticHistoryId(id: string): boolean {
  return id.startsWith('hist-');
}

function pickPreferredAlert(existing: ActiveAlert, candidate: ActiveAlert): ActiveAlert {
  const existingHist = isSyntheticHistoryId(existing.id);
  const candidateHist = isSyntheticHistoryId(candidate.id);
  if (existingHist !== candidateHist) {
    return existingHist ? candidate : existing;
  }

  const sevDiff = (LEVEL_PRIORITY[candidate.level] || 0) - (LEVEL_PRIORITY[existing.level] || 0);
  if (sevDiff > 0) return candidate;
  if (sevDiff < 0) return existing;

  const existingMs = new Date(existing.issuedAt).getTime();
  const candidateMs = new Date(candidate.issuedAt).getTime();
  if (Number.isFinite(candidateMs) && (!Number.isFinite(existingMs) || candidateMs >= existingMs)) {
    return {
      ...candidate,
      officialUrl: candidate.officialUrl || existing.officialUrl,
    };
  }
  return {
    ...existing,
    officialUrl: existing.officialUrl || candidate.officialUrl,
  };
}

export function dedupeActiveAlerts(
  list: ActiveAlert[],
  sortMode: 'preserve' | 'severity' | 'time' = 'preserve'
): ActiveAlert[] {
  const unique: Array<{ alert: ActiveAlert; key: string; tokens: Set<string> }> = [];

  for (const item of list) {
    if (!item || !item.id || !item.title) continue;
    const key = getCanonicalAlertKey(item);
    const tokens = extractSignificantTokens(`${item.title} ${item.sector}`);

    let matchIdx = unique.findIndex((entry) => entry.alert.id === item.id || entry.key === key);

    if (matchIdx === -1) {
      matchIdx = unique.findIndex(
        (entry) =>
          entry.alert.source === item.source &&
          entry.alert.hazard === item.hazard &&
          entry.alert.commune === item.commune &&
          jaccardSimilarity(entry.tokens, tokens) >= 0.65
      );
    }

    if (matchIdx === -1) {
      unique.push({ alert: item, key, tokens });
    } else {
      const winner = pickPreferredAlert(unique[matchIdx].alert, item);
      unique[matchIdx] = {
        alert: winner,
        key: getCanonicalAlertKey(winner),
        tokens: extractSignificantTokens(`${winner.title} ${winner.sector}`),
      };
    }
  }

  const result = unique.map((u) => u.alert);
  if (sortMode === 'severity') {
    return result.sort((a, b) => {
      const diff = (LEVEL_PRIORITY[b.level] || 0) - (LEVEL_PRIORITY[a.level] || 0);
      if (diff !== 0) return diff;
      return new Date(b.issuedAt).getTime() - new Date(a.issuedAt).getTime();
    });
  }
  if (sortMode === 'time') {
    return result.sort((a, b) => new Date(b.issuedAt).getTime() - new Date(a.issuedAt).getTime());
  }
  return result;
}
