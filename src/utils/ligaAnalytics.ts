import {
  ActiveAsset,
  AuditAssetItem,
  AuditItem,
  AuditSession,
  BlitzRefugoEntry,
  CarregamentoProcess,
  FiveSEntry,
  ImportedRoute,
  SafetyReport,
  User,
  ZeroBreakDeclaration,
  getAssetCanonicalName,
  getAssetCode,
  getAssetUnitCost,
  normalizeMapCode
} from '../types';
import { DEFAULT_ACTIVE_ASSETS, DEFAULT_USERS } from '../data';
import { EFD_REAL_RECORDS_160 } from '../efdRecords160';

export function getLocalHHMM(timeStr?: string): string {
  if (!timeStr) return '';
  if (timeStr.includes('T')) {
    const dt = new Date(timeStr);
    if (!isNaN(dt.getTime())) {
      const hh = String(dt.getHours()).padStart(2, '0');
      const mm = String(dt.getMinutes()).padStart(2, '0');
      return `${hh}:${mm}`;
    }
    return timeStr.split('T')[1].substring(0, 5);
  }
  return timeStr.substring(0, 5);
}

export function getLocalDateStr(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function ensureNormalizedSessionAssets(
  existingAssets: AuditAssetItem[] | undefined,
  catalogAssets: ActiveAsset[] | undefined
): AuditAssetItem[] {
  const mergedCatalogMap = new Map<string, ActiveAsset>();
  const combinedCatalog = [...(catalogAssets || []), ...DEFAULT_ACTIVE_ASSETS];
  combinedCatalog.forEach(ca => {
    if (!ca) return;
    const code = getAssetCode(ca.id, ca.name) || ca.id;
    if (!mergedCatalogMap.has(code)) {
      mergedCatalogMap.set(code, {
        ...ca,
        id: code,
        name: getAssetCanonicalName(code) || ca.name,
        cost: getAssetUnitCost(code, ca.name, ca.cost)
      });
    }
  });

  const byCode = new Map<string, AuditAssetItem>();
  const hadExplicitCode = new Set<string>();

  (existingAssets || []).forEach(a => {
    if (!a) return;
    const code = getAssetCode(a.assetId, a.assetName) || a.assetId;
    hadExplicitCode.add(code);
    const existing = byCode.get(code);
    if (existing) {
      byCode.set(code, {
        ...existing,
        physicalQty: (Number(existing.physicalQty) || 0) + (Number(a.physicalQty) || 0),
        rePhysicalQty: (existing.rePhysicalQty !== undefined || a.rePhysicalQty !== undefined)
          ? (Number(existing.rePhysicalQty ?? existing.physicalQty) || 0) + (Number(a.rePhysicalQty ?? a.physicalQty) || 0)
          : undefined,
        conferentePhysicalQty: (existing.conferentePhysicalQty !== undefined || a.conferentePhysicalQty !== undefined)
          ? (Number(existing.conferentePhysicalQty ?? existing.physicalQty) || 0) + (Number(a.conferentePhysicalQty ?? a.physicalQty) || 0)
          : undefined,
        conferenteRePhysicalQty: (existing.conferenteRePhysicalQty !== undefined || a.conferenteRePhysicalQty !== undefined)
          ? (Number(existing.conferenteRePhysicalQty ?? existing.rePhysicalQty ?? existing.physicalQty) || 0) +
            (Number(a.conferenteRePhysicalQty ?? a.rePhysicalQty ?? a.physicalQty) || 0)
          : undefined,
        fiscalEditedPhysical: Boolean(existing.fiscalEditedPhysical || a.fiscalEditedPhysical),
        fiscalQty: (existing.fiscalQty !== undefined || a.fiscalQty !== undefined)
          ? (Number(existing.fiscalQty) || 0) + (Number(a.fiscalQty) || 0)
          : undefined
      });
    } else {
      byCode.set(code, {
        ...a,
        assetId: code,
        assetName: getAssetCanonicalName(code) || a.assetName,
        cost: getAssetUnitCost(code, a.assetName, a.cost)
      });
    }
  });

  mergedCatalogMap.forEach((ca, code) => {
    if (!byCode.has(code)) {
      byCode.set(code, {
        assetId: ca.id,
        assetName: ca.name,
        cost: ca.cost,
        physicalQty: 0
      });
    }
  });

  const crate300 = byCode.get('863059');
  const bottle300 = byCode.get('198214');
  if (crate300 && bottle300 && !hadExplicitCode.has('198214')) {
    if ((Number(crate300.physicalQty) || 0) > 0) {
      bottle300.physicalQty = (Number(crate300.physicalQty) || 0) * 23;
    }
    if (crate300.rePhysicalQty !== undefined) {
      bottle300.rePhysicalQty = (Number(crate300.rePhysicalQty) || 0) * 23;
    }
  }

  const crate1L = byCode.get('188005');
  const bottle1L = byCode.get('188006');
  if (crate1L && bottle1L && !hadExplicitCode.has('188006')) {
    if ((Number(crate1L.physicalQty) || 0) > 0) {
      bottle1L.physicalQty = (Number(crate1L.physicalQty) || 0) * 12;
    }
    if (crate1L.rePhysicalQty !== undefined) {
      bottle1L.rePhysicalQty = (Number(crate1L.rePhysicalQty) || 0) * 12;
    }
  }

  return Array.from(byCode.values());
}

export function extractNormalizedMapTokens(routeMap?: string, unifiedMaps?: string[]): string[] {
  const rawList: string[] = [];
  if (unifiedMaps && unifiedMaps.length > 0) {
    rawList.push(...unifiedMaps);
  }
  if (routeMap) {
    rawList.push(...String(routeMap).split(/[+,;]/));
  }
  const normalized = rawList
    .map(m => normalizeMapCode(m).toUpperCase().trim())
    .filter(Boolean);
  return Array.from(new Set(normalized));
}

export function getAuditWorkDate(audit: AuditSession): string {
  if (!audit.isPernoite && audit.routeDate && audit.routeDate.length >= 10) {
    return audit.routeDate.substring(0, 10);
  }
  if (audit.arrivalDate && audit.arrivalDate.length >= 10) {
    return audit.arrivalDate.substring(0, 10);
  }
  if (audit.endTime && audit.endTime.length >= 10) {
    return audit.endTime.substring(0, 10);
  }
  if (audit.startTime && audit.startTime.length >= 10) {
    return audit.startTime.substring(0, 10);
  }
  if (audit.routeDate && audit.routeDate.length >= 10) {
    return audit.routeDate.substring(0, 10);
  }
  return '';
}

export const MIN_BLITZ_REFUGO_VEHICLES = 2;

export function getCanonicalRefugoVehicleKey(plate?: string, routeMap?: string, unifiedMaps?: string[]): string {
  const plateTokens = String(plate || '')
    .split('/')
    .map(p => p.trim().toUpperCase())
    .filter(p => Boolean(p) && p !== '-' && p !== 'N/A');
  if (plateTokens.length > 0) {
    return plateTokens[0];
  }
  const mapTokens = extractNormalizedMapTokens(routeMap, unifiedMaps);
  return mapTokens[0] || '';
}

export function getRouteOperationalDate(route: ImportedRoute): string {
  if (route.routeDate && route.routeDate.length >= 10) {
    return route.routeDate.substring(0, 10);
  }
  if (route.importedAt && route.importedAt.length >= 10) {
    return route.importedAt.substring(0, 10);
  }
  return '';
}

function normalizeIdentityStr(val?: string): string {
  return String(val || '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function getBaseLoginStr(val?: string): string {
  const lower = String(val || '').trim().toLowerCase();
  if (!lower) return '';
  return lower.includes('@') ? lower.split('@')[0] : lower;
}

export type UserIdentityAliases = {
  idsLower: Set<string>;
  usernamesLower: Set<string>;
  namesNorm: Set<string>;
};

export function buildUserIdentityAliases(userObj: User, allUsers: User[] = []): UserIdentityAliases {
  const idsLower = new Set<string>();
  const usernamesLower = new Set<string>();
  const namesNorm = new Set<string>();

  const addUserKeys = (u?: Partial<User> | null) => {
    if (!u) return;
    const idL = String(u.id || '').trim().toLowerCase();
    if (idL) {
      idsLower.add(idL);
      if (idL.startsWith('emp-')) idsLower.add(idL.slice(4));
      if (idL.startsWith('usr_emp_')) idsLower.add(idL.slice(8));
    }
    const unameBase = getBaseLoginStr(u.username);
    const unameFull = String(u.username || '').trim().toLowerCase();
    if (unameFull) usernamesLower.add(unameFull);
    if (unameBase) {
      usernamesLower.add(unameBase);
      idsLower.add(`emp-${unameBase}`);
      idsLower.add(`usr_emp_${unameBase}`);
    }
    const nNorm = normalizeIdentityStr(u.name);
    if (nNorm) namesNorm.add(nNorm);
  };

  addUserKeys(userObj);

  const combinedPool = [...DEFAULT_USERS, ...(allUsers || [])];
  for (const candidate of combinedPool) {
    if (!candidate) continue;
    const cId = String(candidate.id || '').trim().toLowerCase();
    const cUserFull = String(candidate.username || '').trim().toLowerCase();
    const cUserBase = getBaseLoginStr(candidate.username);
    const cName = normalizeIdentityStr(candidate.name);

    const isSameIdentity =
      (cId && (idsLower.has(cId) || usernamesLower.has(cId))) ||
      (cUserFull && (usernamesLower.has(cUserFull) || idsLower.has(cUserFull))) ||
      (cUserBase && (usernamesLower.has(cUserBase) || idsLower.has(cUserBase))) ||
      (cName && namesNorm.has(cName));

    if (isSameIdentity) {
      addUserKeys(candidate);
    }
  }

  return { idsLower, usernamesLower, namesNorm };
}

export function doesUserRecordMatch(
  record: { userId?: string; username?: string; userName?: string },
  userObj: User,
  allUsers: User[] = [],
  precomputedAliases?: UserIdentityAliases
): boolean {
  if (!userObj) return false;
  const aliases = precomputedAliases || buildUserIdentityAliases(userObj, allUsers);
  const rId = String(record.userId || '').trim().toLowerCase();
  const rUser = getBaseLoginStr(record.username);
  const rUserFull = String(record.username || '').trim().toLowerCase();
  const rName = normalizeIdentityStr(record.userName);

  if (rId && (aliases.idsLower.has(rId) || aliases.usernamesLower.has(rId))) return true;
  if (rUser && (aliases.usernamesLower.has(rUser) || aliases.idsLower.has(rUser))) return true;
  if (rUserFull && (aliases.usernamesLower.has(rUserFull) || aliases.idsLower.has(rUserFull))) return true;
  if (rName && aliases.namesNorm.has(rName)) return true;
  return false;
}

export function doesBlitzEntryBelongToUser(
  entry: Pick<BlitzRefugoEntry, 'userId' | 'userName'>,
  userObj: User,
  allUsers: User[] = []
): boolean {
  return doesUserRecordMatch({ userId: entry.userId, userName: entry.userName }, userObj, allUsers);
}

export function doesAuditBelongToConferente(
  audit: AuditSession,
  userObj: User,
  allUsers: User[] = []
): boolean {
  if (!audit || !userObj) return false;
  const aliases = buildUserIdentityAliases(userObj, allUsers);

  const confUsername = getBaseLoginStr(audit.conferenteUsername);
  if (confUsername && (aliases.usernamesLower.has(confUsername) || aliases.idsLower.has(confUsername))) {
    return true;
  }

  const confIdLower = String(audit.conferenteId || '').trim().toLowerCase();
  if (confIdLower && (aliases.idsLower.has(confIdLower) || aliases.usernamesLower.has(confIdLower))) {
    return true;
  }

  const checkerNorm = normalizeIdentityStr(audit.checkerName);
  if (checkerNorm && aliases.namesNorm.has(checkerNorm)) {
    return true;
  }

  const hasMatchingConfHistory = Boolean(
    audit.history &&
    audit.history.length > 0 &&
    audit.history.some(h => {
      const actionLower = (h.action || '').toLowerCase();
      const isConfAction =
        actionLower.includes('conferência física') ||
        actionLower.includes('reconferência física') ||
        actionLower.includes('recontagem física') ||
        actionLower.includes('conferência unificada') ||
        actionLower.includes('blitz');
      return isConfAction && aliases.namesNorm.has(normalizeIdentityStr(h.user));
    })
  );

  if (hasMatchingConfHistory) {
    // Only defer to another user if conferenteId explicitly belongs to a distinct known non-alias user AND checkerName doesn't match
    if (confIdLower) {
      const combinedPool = [...DEFAULT_USERS, ...(allUsers || [])];
      const explicitOwner = combinedPool.find(u => {
        const uId = String(u.id || '').trim().toLowerCase();
        const uName = getBaseLoginStr(u.username);
        return uId === confIdLower || uName === confIdLower;
      });
      if (explicitOwner && !aliases.namesNorm.has(normalizeIdentityStr(explicitOwner.name))) {
        return false;
      }
    }
    return true;
  }

  return false;
}

/**
 * Returns the physical quantity counted by the Conferente (ignoring any later Fiscal edits).
 */
export function getConferenteCountSnapshot(entry: Pick<AuditItem | AuditAssetItem, 'physicalQty' | 'rePhysicalQty' | 'conferentePhysicalQty' | 'conferenteRePhysicalQty' | 'fiscalEditedPhysical'>): {
  initial: number;
  recount: number | undefined;
  finalForAccuracy: number;
} {
  const initial = entry.conferentePhysicalQty !== undefined
    ? Number(entry.conferentePhysicalQty) || 0
    : (Number(entry.physicalQty) || 0);

  const recount = entry.conferenteRePhysicalQty !== undefined
    ? Number(entry.conferenteRePhysicalQty) || 0
    : (entry.fiscalEditedPhysical ? undefined : entry.rePhysicalQty);

  const finalForAccuracy = recount !== undefined ? recount : initial;
  return { initial, recount, finalForAccuracy };
}

/**
 * Calculates Conferente First-Pass Accuracy for a single audit session.
 * Fiscal edits to physical count NEVER alter this score because it strictly
 * compares the Conferente's original count against the Conferente's own recount.
 */
export function calculateAuditAccuracy(audit: AuditSession): number {
  if (!audit) return 100;

  const items = audit.items || [];
  const assets = audit.assets || [];

  const hasConferenteRecountValue =
    items.some(i => getConferenteCountSnapshot(i).recount !== undefined) ||
    assets.some(a => getConferenteCountSnapshot(a).recount !== undefined);

  const hasConferenteRecountHistory = (audit.history || []).some(h => {
    const act = (h?.action || '').toLowerCase();
    return act.includes('reconferência física') || act.includes('recontagem física');
  });

  if (!hasConferenteRecountValue && !hasConferenteRecountHistory) {
    return 100;
  }

  let totalConferente = 0;
  let qtyDivergente = 0;
  let changedAny = false;

  items.forEach(item => {
    const snap = getConferenteCountSnapshot(item);
    totalConferente += snap.finalForAccuracy;
    const diff = Math.abs(snap.finalForAccuracy - snap.initial);
    qtyDivergente += diff;
    if (diff > 0) changedAny = true;
  });

  assets.forEach(asset => {
    const snap = getConferenteCountSnapshot(asset);
    totalConferente += snap.finalForAccuracy;
    const diff = Math.abs(snap.finalForAccuracy - snap.initial);
    qtyDivergente += diff;
    if (diff > 0) changedAny = true;
  });

  if (!changedAny) return 100;
  if (totalConferente === 0) return qtyDivergente === 0 ? 100 : 0;

  return Math.max(0, (1 - qtyDivergente / totalConferente) * 100);
}

export function getAuditCountingDurationMinutes(audit: AuditSession): number | null {
  if (audit.totalCountingDurationMs && audit.totalCountingDurationMs > 0) {
    const mins = audit.totalCountingDurationMs / (1000 * 60);
    if (mins > 0 && mins < 240) return mins;
  }
  if (audit.startTime && audit.endTime) {
    const diffMs = new Date(audit.endTime).getTime() - new Date(audit.startTime).getTime();
    if (diffMs > 0 && diffMs < 4 * 3600 * 1000) {
      return diffMs / (1000 * 60);
    }
  }
  return null;
}

export interface BlitzTargetVehicle {
  plate: string;
  routeMap: string;
  driverName: string;
  helperName: string;
  isMarkedBlitz: boolean;
}

/**
 * Resolves the active Blitz alert vehicles for a given day.
 * Pernoite vehicles are excluded from Blitz obligations.
 */
export function resolveDailyBlitzTargetVehicles(
  dateStr: string,
  importedRoutes: ImportedRoute[]
): BlitzTargetVehicle[] {
  const dayNonPernoiteRoutes = (importedRoutes || []).filter(r => {
    if (!r || r.isPernoite) return false;
    return getRouteOperationalDate(r) === dateStr;
  });

  if (dayNonPernoiteRoutes.length === 0) {
    return [];
  }

  const markedBlitz = dayNonPernoiteRoutes.filter(r => r.isBlitz);
  const nonMarked = dayNonPernoiteRoutes.filter(r => !r.isBlitz);

  let selected: ImportedRoute[];
  if (markedBlitz.length >= 2) {
    selected = markedBlitz;
  } else if (markedBlitz.length === 1) {
    selected = [markedBlitz[0], ...nonMarked.slice(0, 1)];
  } else {
    selected = nonMarked.slice(0, 2);
  }

  return selected.map(r => ({
    plate: (r.plate || '').trim().toUpperCase(),
    routeMap: (r.routeMap || '').trim().toUpperCase(),
    driverName: r.driverName || '',
    helperName: r.helperName || '',
    isMarkedBlitz: !!r.isBlitz
  }));
}

export function isBlitzTargetCoveredByAuditOrEntry(
  target: Pick<BlitzTargetVehicle, 'plate' | 'routeMap'>,
  blitzEntriesForDay: BlitzRefugoEntry[],
  submittedAuditsForDay: AuditSession[]
): boolean {
  const targetPlate = (target.plate || '').trim().toUpperCase();
  const targetMapTokens = extractNormalizedMapTokens(target.routeMap);

  const matchedEntry = blitzEntriesForDay.some(b => {
    const hasQty = (b.items || []).some(it => (Number(it.qty) || 0) > 0);
    if (!hasQty) return false;
    const bPlate = (b.plate || '').trim().toUpperCase();
    const bTokens = extractNormalizedMapTokens(b.routeMap);
    const mapMatch = targetMapTokens.length > 0 && bTokens.some(t => targetMapTokens.includes(t));
    const plateMatch = Boolean(targetPlate && bPlate && bPlate === targetPlate);
    return mapMatch || plateMatch;
  });

  if (matchedEntry) return true;

  return submittedAuditsForDay.some(a => {
    if (a.isPernoite || a.isEstimated || a.status === 'em_aberto') return false;
    const hasRefugo = (a.refugos || []).some(rf => (Number(rf.qty) || 0) > 0);
    if (!hasRefugo) return false;

    const aTokens = extractNormalizedMapTokens(a.routeMap, a.unifiedMaps);
    const aPlateTokens = (a.plate || '')
      .split('/')
      .map(p => p.trim().toUpperCase())
      .filter(Boolean);

    const mapMatch = targetMapTokens.length > 0 && aTokens.some(t => targetMapTokens.includes(t));
    const plateMatch = Boolean(targetPlate && aPlateTokens.includes(targetPlate));
    return mapMatch || plateMatch;
  });
}

export interface ConferenteDailyMetrics {
  date: string;
  userRole: 'conferente';
  hasOperationalActivity: boolean;
  auditsCount: number;
  submittedAuditsCount: number;
  timedAuditsCount: number;
  avgDurationMinutes: number;
  avgTimePassed: boolean;
  avgTimePoints: number;
  accuracyRate: number;
  accuracyPassed: boolean;
  accuracyPoints: number;
  blitzPassed: boolean;
  blitzImpacted: boolean;
  blitzReason: string;
  targetVehiclesForDay: BlitzTargetVehicle[];
  coveredTargetsCount: number;
  refugoVehiclesCount: number;
  requiredRefugoVehiclesCount: number;
  blitzPoints: number;
  dayBlitzCount: number;
  totalPoints: number;
  maxPoints: number;
  allGoalsMet: boolean;
}

export function calculateConferenteDailyMetrics(
  dateStr: string,
  userObj: User,
  audits: AuditSession[],
  importedRoutes: ImportedRoute[],
  blitzEntries: BlitzRefugoEntry[],
  todayStr: string = getLocalDateStr(),
  allUsers: User[] = []
): ConferenteDailyMetrics {
  const dayAudits = (audits || []).filter(a => {
    if (a.isEstimated) return false;
    const aDate = getAuditWorkDate(a);
    return aDate === dateStr && doesAuditBelongToConferente(a, userObj, allUsers);
  });

  const submittedAudits = dayAudits.filter(a => a.status !== 'em_aberto');

  // 1. Tempo Médio de Conferência (<= 15 min) - 2 Pontos
  let totalDurationMinutes = 0;
  let timedAuditsCount = 0;
  submittedAudits.forEach(a => {
    const mins = getAuditCountingDurationMinutes(a);
    if (mins !== null) {
      totalDurationMinutes += mins;
      timedAuditsCount++;
    }
  });

  const avgDurationMinutes = timedAuditsCount > 0
    ? Number((totalDurationMinutes / timedAuditsCount).toFixed(1))
    : 0;
  const avgTimePassed = timedAuditsCount > 0 && avgDurationMinutes <= 15.0;

  // 2. Acuracidade na 1ª Contagem (>= 95%) - 2 Pontos
  let accuracyRate = 0;
  if (submittedAudits.length > 0) {
    const sumAccuracy = submittedAudits.reduce((sum, a) => sum + calculateAuditAccuracy(a), 0);
    accuracyRate = Number((sumAccuracy / submittedAudits.length).toFixed(1));
  }
  const accuracyPassed = submittedAudits.length > 0 && accuracyRate >= 95.0;

  // 3. Aderência à Blitz / Refugos - 1 Ponto
  // Regra estrita: sem isenção gratuita; exige registro real de refugo/anomalia em ao menos 2 veículos diferentes não-pernoite no dia,
  // além de cobrir todos os veículos explicitamente sorteados na Blitz do dia (quando houver rotas sorteadas).
  const pernoiteRoutesOnDay = (importedRoutes || []).filter(r => r && r.isPernoite && getRouteOperationalDate(r) === dateStr);
  const pernoitePlates = new Set(pernoiteRoutesOnDay.map(r => (r.plate || '').trim().toUpperCase()).filter(Boolean));
  const pernoiteMaps = new Set(pernoiteRoutesOnDay.map(r => normalizeMapCode(r.routeMap).toUpperCase()).filter(Boolean));

  const dayBlitzList = (blitzEntries || []).filter(b => {
    if (b.date !== dateStr || !doesBlitzEntryBelongToUser(b, userObj, allUsers)) return false;
    const hasQty = (b.items || []).some(it => (Number(it.qty) || 0) > 0);
    if (!hasQty) return false;
    const bPlate = (b.plate || '').trim().toUpperCase();
    const bMap = normalizeMapCode(b.routeMap).toUpperCase();
    if ((bPlate && pernoitePlates.has(bPlate)) || (bMap && pernoiteMaps.has(bMap))) return false;
    return true;
  });

  const targetVehiclesForDay = resolveDailyBlitzTargetVehicles(dateStr, importedRoutes);
  const hasOperationalActivity = submittedAudits.length > 0 || dayBlitzList.length > 0;

  const submittedNonPernoiteAudits = submittedAudits.filter(a => !a.isPernoite);

  const distinctRefugoVehicles = new Set<string>();
  dayBlitzList.forEach(b => {
    const key = getCanonicalRefugoVehicleKey(b.plate, b.routeMap);
    if (key) distinctRefugoVehicles.add(key);
  });
  submittedNonPernoiteAudits.forEach(a => {
    const hasRefugo = (a.refugos || []).some(rf => (Number(rf.qty) || 0) > 0);
    if (hasRefugo) {
      const key = getCanonicalRefugoVehicleKey(a.plate, a.routeMap, a.unifiedMaps);
      if (key) distinctRefugoVehicles.add(key);
    }
  });

  const markedTargets = targetVehiclesForDay.filter(t => t.isMarkedBlitz);
  const coveredTargets = targetVehiclesForDay.filter(tv =>
    isBlitzTargetCoveredByAuditOrEntry(tv, dayBlitzList, submittedNonPernoiteAudits)
  );
  const coveredTargetsCount = coveredTargets.length;
  const coveredMarkedCount = markedTargets.filter(mt =>
    isBlitzTargetCoveredByAuditOrEntry(mt, dayBlitzList, submittedNonPernoiteAudits)
  ).length;
  const allMarkedCovered = markedTargets.length === 0 || coveredMarkedCount === markedTargets.length;

  const refugoVehiclesCount = distinctRefugoVehicles.size;
  const requiredRefugoVehiclesCount = Math.max(MIN_BLITZ_REFUGO_VEHICLES, markedTargets.length);

  const blitzImpacted = true;
  const blitzPassed = hasOperationalActivity && allMarkedCovered && refugoVehiclesCount >= requiredRefugoVehiclesCount;

  let blitzReason = '';
  if (!hasOperationalActivity) {
    blitzReason = dateStr === todayStr
      ? 'Sem conferências ou movimentação registrada hoje'
      : 'Sem conferências registradas na data';
  } else if (markedTargets.length > 0 && !allMarkedCovered) {
    blitzReason = `Pendente: concluir Blitz nos veículos sorteados (${coveredMarkedCount}/${markedTargets.length}) e apontar refugo em ${refugoVehiclesCount}/${requiredRefugoVehiclesCount} veículo(s)`;
  } else if (blitzPassed) {
    blitzReason = `${refugoVehiclesCount} veículo(s) diferente(s) com refugo apontado`;
  } else {
    blitzReason = `Aponte refugo/anomalia em ao menos ${requiredRefugoVehiclesCount} veículos diferentes (${refugoVehiclesCount}/${requiredRefugoVehiclesCount})`;
  }

  let points = 0;
  if (avgTimePassed) points += 2;
  if (accuracyPassed) points += 2;
  if (blitzPassed) points += 1;

  const allGoalsMet = avgTimePassed && accuracyPassed && blitzPassed && hasOperationalActivity;

  return {
    date: dateStr,
    userRole: 'conferente',
    hasOperationalActivity,
    auditsCount: dayAudits.length,
    submittedAuditsCount: submittedAudits.length,
    timedAuditsCount,
    avgDurationMinutes,
    avgTimePassed,
    avgTimePoints: avgTimePassed ? 2 : 0,
    accuracyRate,
    accuracyPassed,
    accuracyPoints: accuracyPassed ? 2 : 0,
    blitzPassed,
    blitzImpacted,
    blitzReason,
    targetVehiclesForDay,
    coveredTargetsCount,
    refugoVehiclesCount,
    requiredRefugoVehiclesCount,
    blitzPoints: blitzPassed ? 1 : 0,
    dayBlitzCount: dayBlitzList.length,
    totalPoints: points,
    maxPoints: 5,
    allGoalsMet
  };
}

export interface LastNonPernoiteGoalItem {
  key: 'acuracidade' | 'blitz' | 'tempoMedio';
  label: string;
  targetLabel: string;
  passed: boolean;
  valueText: string;
  points: number;
  maxPoints: number;
}

export interface LastNonPernoiteVehicleGoalSummary {
  dateStr: string;
  hasNonPernoiteVehicles: boolean;
  totalNonPernoiteCount: number;
  pendingNonPernoiteCount: number;
  isLastNonPernoiteInProgress: boolean;
  isLastNonPernoiteCompleted: boolean;
  lastVehicle?: {
    routeMap: string;
    plate: string;
    endTime?: string;
  };
  pendingLastRoute?: {
    routeMap: string;
    plate: string;
  };
  metrics: ConferenteDailyMetrics;
  goals: LastNonPernoiteGoalItem[];
  goalsMetCount: number;
  totalGoals: 3;
  allGoalsMet: boolean;
}

export function getLastNonPernoiteVehicleGoalSummary(params: {
  dateStr: string;
  userObj: User;
  audits: AuditSession[];
  importedRoutes: ImportedRoute[];
  blitzEntries: BlitzRefugoEntry[];
  allUsers?: User[];
}): LastNonPernoiteVehicleGoalSummary {
  const { dateStr, userObj, audits, importedRoutes, blitzEntries, allUsers = [] } = params;
  const metrics = calculateConferenteDailyMetrics(dateStr, userObj, audits, importedRoutes, blitzEntries, dateStr, allUsers);

  const dayNonPernoiteRoutes = (importedRoutes || []).filter(r => {
    if (!r || r.isPernoite) return false;
    return getRouteOperationalDate(r) === dateStr;
  });

  const daySubmittedAudits = (audits || []).filter(a => {
    if (a.isPernoite || a.status === 'em_aberto') return false;
    return getAuditWorkDate(a) === dateStr;
  });

  const isRoutePhysicallyCompleted = (r: ImportedRoute): boolean => {
    if (r.status === 'fechado' || r.status === 'em_analise') return true;
    const rNorm = normalizeMapCode(r.routeMap).toUpperCase();
    return daySubmittedAudits.some(a => {
      const aTokens = extractNormalizedMapTokens(a.routeMap, a.unifiedMaps);
      return aTokens.includes(rNorm);
    });
  };

  const pendingRoutes = dayNonPernoiteRoutes.filter(r => !isRoutePhysicallyCompleted(r));
  const completedRoutes = dayNonPernoiteRoutes.filter(r => isRoutePhysicallyCompleted(r));

  const userSubmittedNonPernoite = daySubmittedAudits
    .filter(a => doesAuditBelongToConferente(a, userObj, allUsers))
    .sort((a, b) => {
      const ta = new Date(a.endTime || a.updatedAt || a.startTime || 0).getTime();
      const tb = new Date(b.endTime || b.updatedAt || b.startTime || 0).getTime();
      return tb - ta;
    });

  let lastVehicle: { routeMap: string; plate: string; endTime?: string } | undefined;
  if (userSubmittedNonPernoite.length > 0) {
    const latest = userSubmittedNonPernoite[0];
    lastVehicle = {
      routeMap: latest.routeMap,
      plate: latest.plate,
      endTime: latest.endTime
    };
  } else if (completedRoutes.length > 0) {
    const lastR = completedRoutes[completedRoutes.length - 1];
    lastVehicle = {
      routeMap: lastR.routeMap,
      plate: lastR.plate
    };
  }

  const pendingLastRoute = pendingRoutes.length === 1
    ? { routeMap: pendingRoutes[0].routeMap, plate: pendingRoutes[0].plate }
    : undefined;

  const totalNonPernoiteCount = dayNonPernoiteRoutes.length > 0
    ? dayNonPernoiteRoutes.length
    : userSubmittedNonPernoite.length;

  const isLastNonPernoiteInProgress = dayNonPernoiteRoutes.length > 0 && pendingRoutes.length === 1;
  const isLastNonPernoiteCompleted =
    (dayNonPernoiteRoutes.length > 0 && pendingRoutes.length === 0 && (completedRoutes.length > 0 || userSubmittedNonPernoite.length > 0)) ||
    (dayNonPernoiteRoutes.length === 0 && userSubmittedNonPernoite.length > 0 &&
      !(audits || []).some(a => !a.isPernoite && getAuditWorkDate(a) === dateStr && (a.status === 'em_aberto' || a.status === 'reconferencia')));

  const goals: LastNonPernoiteGoalItem[] = [
    {
      key: 'acuracidade',
      label: 'Acuracidade',
      targetLabel: 'Meta: ≥ 95,0%',
      passed: metrics.accuracyPassed,
      valueText: metrics.submittedAuditsCount > 0 ? `${metrics.accuracyRate}%` : 'Sem conferência',
      points: metrics.accuracyPoints,
      maxPoints: 2
    },
    {
      key: 'blitz',
      label: 'Aderência à Blitz',
      targetLabel: `Meta: ≥ ${metrics.requiredRefugoVehiclesCount} veículos c/ refugo`,
      passed: metrics.blitzPassed,
      valueText: metrics.blitzReason,
      points: metrics.blitzPoints,
      maxPoints: 1
    },
    {
      key: 'tempoMedio',
      label: 'Tempo Médio de Conferência',
      targetLabel: 'Meta: ≤ 15,0 min',
      passed: metrics.avgTimePassed,
      valueText: metrics.avgDurationMinutes > 0 ? `${metrics.avgDurationMinutes} min` : 'Sem conferências',
      points: metrics.avgTimePoints,
      maxPoints: 2
    }
  ];

  const goalsMetCount = goals.filter(g => g.passed).length;

  return {
    dateStr,
    hasNonPernoiteVehicles: totalNonPernoiteCount > 0,
    totalNonPernoiteCount,
    pendingNonPernoiteCount: pendingRoutes.length,
    isLastNonPernoiteInProgress,
    isLastNonPernoiteCompleted,
    lastVehicle,
    pendingLastRoute,
    metrics,
    goals,
    goalsMetCount,
    totalGoals: 3,
    allGoalsMet: goalsMetCount === 3 && metrics.submittedAuditsCount > 0
  };
}

// =====================================================================
// EMPILHADOR DAILY METRICS (4 METAS / 5 PONTOS — COM 5S EMPILHADEIRA & PONTUAÇÃO ASSISTENTE)
// =====================================================================
export type EmpilhadorEvalStatus = 'pontuou' | 'nao_pontuou' | 'pendente';

export interface EmpilhadorDailyMetrics {
  date: string;
  userRole: 'empilhador';
  hasOperationalActivity: boolean;
  efdPassed: boolean;
  efdPoints: number;
  zeroBreaksPassed: boolean;
  zeroBreaksPoints: number;
  zeroBreaksStatus: EmpilhadorEvalStatus;
  fiveSPassed: boolean;
  fiveSPoints: number;
  fiveSStatus: EmpilhadorEvalStatus;
  fiveSEntry?: FiveSEntry;
  safetyPassed: boolean;
  safetyPoints: number;
  anomaliaStatus: EmpilhadorEvalStatus;
  safetyReportEntry?: SafetyReport;
  safetyReportsCountToday: number;
  totalUserReports: number;
  totalPoints: number;
  maxPoints: number;
  allGoalsMet: boolean;
  breakDecl?: ZeroBreakDeclaration;
  vehiclesCount: number;
  nonPernoiteTotalCount: number;
  nonPernoiteUnloadedCount: number;
  pendingNonPernoiteCount: number;
  lateVehiclesCount: number;
}

function parseBrDateTimeToIsoDate(dtStr?: string): { dateStr: string; hhmm: string } {
  if (!dtStr) return { dateStr: '', hhmm: '' };
  const trimmed = dtStr.trim();
  const match = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}:\d{2}))?/);
  if (match) {
    return {
      dateStr: `${match[3]}-${match[2]}-${match[1]}`,
      hhmm: match[4] || ''
    };
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return {
      dateStr: trimmed.substring(0, 10),
      hhmm: getLocalHHMM(trimmed)
    };
  }
  return { dateStr: '', hhmm: '' };
}

function normalizeCollabMatchName(val?: string): string {
  return String(val || '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

interface PreIndexedEfdRecord {
  dateStr: string;
  empilhadorNorm: string;
  mapTokenUpper: string;
  isPernoite: boolean;
  isBefore22: boolean;
}

const PREINDEXED_EFD_160_BY_DATE: Map<string, PreIndexedEfdRecord[]> = (() => {
  const byDate = new Map<string, PreIndexedEfdRecord[]>();
  EFD_REAL_RECORDS_160.forEach(rec => {
    const parsed = parseBrDateTimeToIsoDate(rec.arrivalTime || rec.departureTime);
    if (!parsed.dateStr) return;
    const item: PreIndexedEfdRecord = {
      dateStr: parsed.dateStr,
      empilhadorNorm: normalizeCollabMatchName(rec.empilhador),
      mapTokenUpper: normalizeMapCode(rec.mapCode).toUpperCase(),
      isPernoite: Boolean(rec.isPernoite),
      isBefore22: Boolean(rec.isBefore22)
    };
    const arr = byDate.get(parsed.dateStr);
    if (arr) arr.push(item);
    else byDate.set(parsed.dateStr, [item]);
  });
  return byDate;
})();

const PREINDEXED_EFD_160_ALL: PreIndexedEfdRecord[] = Array.from(PREINDEXED_EFD_160_BY_DATE.values()).flat();

export interface EmpilhadorAnalyticsIndex {
  carregamentosByDate: Map<string, CarregamentoProcess[]>;
  routesByDate: Map<string, ImportedRoute[]>;
  auditsByDate: Map<string, AuditSession[]>;
  zeroBreaksByDate: Map<string, ZeroBreakDeclaration[]>;
  fiveSByDate: Map<string, FiveSEntry[]>;
  safetyByDate: Map<string, SafetyReport[]>;
  userAliasesCache: Map<string, UserIdentityAliases>;
  allUsers: User[];
}

export function buildEmpilhadorAnalyticsIndex(params: {
  carregamentos: CarregamentoProcess[];
  importedRoutes: ImportedRoute[];
  audits?: AuditSession[];
  zeroBreakDeclarations: ZeroBreakDeclaration[];
  fiveSEntries?: FiveSEntry[];
  safetyReports: SafetyReport[];
  allUsers?: User[];
}): EmpilhadorAnalyticsIndex {
  const {
    carregamentos = [],
    importedRoutes = [],
    audits = [],
    zeroBreakDeclarations = [],
    fiveSEntries = [],
    safetyReports = [],
    allUsers = []
  } = params;

  const carregamentosByDate = new Map<string, CarregamentoProcess[]>();
  const routesByDate = new Map<string, ImportedRoute[]>();
  const auditsByDate = new Map<string, AuditSession[]>();
  const zeroBreaksByDate = new Map<string, ZeroBreakDeclaration[]>();
  const fiveSByDate = new Map<string, FiveSEntry[]>();
  const safetyByDate = new Map<string, SafetyReport[]>();
  const userAliasesCache = new Map<string, UserIdentityAliases>();

  const pushToMap = <T>(map: Map<string, T[]>, key: string, val: T) => {
    if (!key) return;
    const list = map.get(key);
    if (list) list.push(val);
    else map.set(key, [val]);
  };

  for (const c of carregamentos) {
    if (!c) continue;
    const d =
      c.createdAt?.substring(0, 10) ||
      c.completedAt?.substring(0, 10) ||
      c.unloadingStartTime?.substring(0, 10) ||
      '';
    pushToMap(carregamentosByDate, d, c);
  }

  for (const r of importedRoutes) {
    if (!r) continue;
    const d = getRouteOperationalDate(r) || r.unloadingEndTime?.substring(0, 10) || '';
    pushToMap(routesByDate, d, r);
  }

  for (const a of audits) {
    if (!a || a.isEstimated) continue;
    const d = getAuditWorkDate(a);
    pushToMap(auditsByDate, d, a);
  }

  for (const z of zeroBreakDeclarations) {
    if (!z?.date) continue;
    pushToMap(zeroBreaksByDate, z.date, z);
  }

  for (const f of fiveSEntries) {
    if (!f?.date) continue;
    pushToMap(fiveSByDate, f.date, f);
  }

  for (const s of safetyReports) {
    if (!s?.date) continue;
    pushToMap(safetyByDate, s.date, s);
  }

  return {
    carregamentosByDate,
    routesByDate,
    auditsByDate,
    zeroBreaksByDate,
    fiveSByDate,
    safetyByDate,
    userAliasesCache,
    allUsers
  };
}

function getCachedUserAliases(
  userObj: User,
  allUsers: User[],
  index?: EmpilhadorAnalyticsIndex
): UserIdentityAliases {
  if (!index) return buildUserIdentityAliases(userObj, allUsers);
  const key = String(userObj.id || userObj.username || userObj.name || '');
  let cached = index.userAliasesCache.get(key);
  if (!cached) {
    cached = buildUserIdentityAliases(userObj, index.allUsers.length > 0 ? index.allUsers : allUsers);
    index.userAliasesCache.set(key, cached);
  }
  return cached;
}

function getNewestTimestampScore(ts?: string): number {
  if (!ts) return 0;
  const ms = Date.parse(ts);
  return Number.isNaN(ms) ? 0 : ms;
}

export function calculateEmpilhadorDailyMetrics(
  dateStr: string,
  userObj: User,
  carregamentos: CarregamentoProcess[],
  importedRoutes: ImportedRoute[],
  zeroBreakDeclarations: ZeroBreakDeclaration[],
  safetyReports: SafetyReport[],
  allUsers: User[] = [],
  fiveSEntries: FiveSEntry[] = [],
  audits: AuditSession[] = [],
  index?: EmpilhadorAnalyticsIndex
): EmpilhadorDailyMetrics {
  const aliases = getCachedUserAliases(userObj, allUsers, index);
  const userNameNorm = normalizeCollabMatchName(userObj.name);

  const dayAllCarregamentos = index
    ? (index.carregamentosByDate.get(dateStr) || [])
    : (carregamentos || []).filter(c => {
        const cDate =
          c.createdAt?.substring(0, 10) ||
          c.completedAt?.substring(0, 10) ||
          c.unloadingStartTime?.substring(0, 10);
        return cDate === dateStr;
      });

  const dayAllRoutes = index
    ? (index.routesByDate.get(dateStr) || [])
    : (importedRoutes || []).filter(r => {
        const rDate = getRouteOperationalDate(r) || r.unloadingEndTime?.substring(0, 10);
        return rDate === dateStr;
      });

  const dayAllAudits = index
    ? (index.auditsByDate.get(dateStr) || [])
    : (audits || []).filter(a => !a.isEstimated && getAuditWorkDate(a) === dateStr);

  // Live Depot Non-Pernoite Vehicles evaluation (all non-pernoite vehicles of dateStr)
  type DepotVehicleSummary = {
    isPernoite: boolean;
    isUnloaded: boolean;
    unloadingEndTime: string;
    belongsToUser: boolean;
  };
  const depotVehicles = new Map<string, DepotVehicleSummary>();

  const existingMapTokens = new Set<string>();

  dayAllRoutes.forEach((r, idx) => {
    const mapTok = normalizeMapCode(r.routeMap || '').toUpperCase();
    if (mapTok) existingMapTokens.add(mapTok);
    const key = mapTok || `PLATE_${(r.plate || '').trim().toUpperCase()}` || `R_${r.id || idx}`;
    const isPer = Boolean(r.isPernoite) || r.descarregamentoStatus === 'PERNOITE';
    const isUnl = r.descarregamentoStatus === 'DESCARREGADO' || Boolean(r.unloadingEndTime);
    const belongs = doesUserRecordMatch({ userId: r.empilhadorId, userName: r.empilhadorName }, userObj, allUsers, aliases);
    depotVehicles.set(key, {
      isPernoite: isPer,
      isUnloaded: isUnl,
      unloadingEndTime: r.unloadingEndTime || '',
      belongsToUser: belongs
    });
  });

  dayAllCarregamentos.forEach((c, idx) => {
    const mapTok = normalizeMapCode(c.routeMap || c.processNumber || '').toUpperCase();
    if (mapTok) existingMapTokens.add(mapTok);
    const plateTok = `PLATE_${(c.plate || '').trim().toUpperCase()}`;
    const key = (mapTok && depotVehicles.has(mapTok))
      ? mapTok
      : (!mapTok && c.plate && depotVehicles.has(plateTok))
        ? plateTok
        : (mapTok || plateTok || `C_${c.id || idx}`);

    const prev = depotVehicles.get(key);
    const isPer = prev ? (prev.isPernoite || Boolean(c.isPernoite)) : Boolean(c.isPernoite);
    const isUnl = Boolean(prev?.isUnloaded) || c.status === 'CONCLUIDO' || Boolean(c.unloadingEndTime || c.completedAt);
    const endTime = c.unloadingEndTime || c.completedAt || prev?.unloadingEndTime || '';
    const belongs = Boolean(prev?.belongsToUser) || doesUserRecordMatch(
      { userId: c.empilhadorId, userName: c.empilhadorName },
      userObj,
      allUsers,
      aliases
    );
    depotVehicles.set(key, {
      isPernoite: isPer,
      isUnloaded: isUnl,
      unloadingEndTime: endTime,
      belongsToUser: belongs
    });
  });

  dayAllAudits.forEach(a => {
    const mapTok = normalizeMapCode(a.routeMap || '').toUpperCase();
    const plateTok = `PLATE_${(a.plate || '').trim().toUpperCase()}`;
    const key = mapTok && depotVehicles.has(mapTok)
      ? mapTok
      : (a.plate && depotVehicles.has(plateTok) ? plateTok : '');
    if (!key) return;
    const prev = depotVehicles.get(key)!;
    const isPer = prev.isPernoite || Boolean(a.isPernoite) || a.descarregamentoStatus === 'PERNOITE';
    const isUnl = prev.isUnloaded || a.descarregamentoStatus === 'DESCARREGADO' || Boolean(a.unloadingEndTime);
    const endTime = prev.unloadingEndTime || a.unloadingEndTime || '';
    const belongs = prev.belongsToUser || doesUserRecordMatch(
      { userId: a.empilhadorId, userName: a.empilhadorName },
      userObj,
      allUsers,
      aliases
    );
    depotVehicles.set(key, { isPernoite: isPer, isUnloaded: isUnl, unloadingEndTime: endTime, belongsToUser: belongs });
  });

  // Historical fallback: pre-indexed EFD 160 records for dates without live routes/carregamentos
  const dayEfdPool = PREINDEXED_EFD_160_BY_DATE.get(dateStr) || [];
  const dayEfdRetro = dayEfdPool.filter(rec => {
    if (!userNameNorm || !rec.empilhadorNorm) return false;
    const matchesUser =
      aliases.namesNorm.has(rec.empilhadorNorm) ||
      userNameNorm === rec.empilhadorNorm ||
      userNameNorm.startsWith(rec.empilhadorNorm) ||
      userNameNorm.includes(rec.empilhadorNorm);
    if (!matchesUser) return false;
    return !existingMapTokens.has(rec.mapTokenUpper);
  });

  let nonPernoiteTotalCount = 0;
  let nonPernoiteUnloadedCount = 0;
  let pendingNonPernoiteCount = 0;
  let lateVehiclesCount = 0;
  let vehiclesCount = 0;
  let hasUnloadingActivity = false;

  const liveVehicles = Array.from(depotVehicles.values());
  const liveNonPernoite = liveVehicles.filter(v => !v.isPernoite);

  if (liveNonPernoite.length > 0) {
    nonPernoiteTotalCount = liveNonPernoite.length;
    liveNonPernoite.forEach(v => {
      if (v.isUnloaded) {
        nonPernoiteUnloadedCount++;
        if (v.unloadingEndTime) {
          const hhmm = getLocalHHMM(v.unloadingEndTime);
          if (hhmm > '22:00') {
            lateVehiclesCount++;
          }
        }
      } else {
        pendingNonPernoiteCount++;
      }
    });
    vehiclesCount = nonPernoiteUnloadedCount;
    hasUnloadingActivity = nonPernoiteUnloadedCount > 0;
  } else if (dayEfdRetro.length > 0) {
    const retroNonPernoite = dayEfdRetro.filter(r => !r.isPernoite);
    nonPernoiteTotalCount = retroNonPernoite.length;
    nonPernoiteUnloadedCount = retroNonPernoite.length;
    pendingNonPernoiteCount = 0;
    retroNonPernoite.forEach(rec => {
      if (!rec.isBefore22) lateVehiclesCount++;
    });
    vehiclesCount = dayEfdRetro.length;
    hasUnloadingActivity = dayEfdRetro.length > 0;
  }

  // EFD Rule: If ALL non-pernoite vehicles of the day were unloaded strictly <= 22:00 (0 pending, 0 late), award +2 pts
  const efdPassed =
    nonPernoiteTotalCount > 0 &&
    nonPernoiteUnloadedCount === nonPernoiteTotalCount &&
    lateVehiclesCount === 0;

  // Pillar 2: Quebra por Movimentação (1 pt) — scored by Assistente de Armazém or operator declaration
  const dayBreaks = (index ? (index.zeroBreaksByDate.get(dateStr) || []) : (zeroBreakDeclarations || []))
    .filter(z => z.date === dateStr && doesUserRecordMatch({ userId: z.userId, userName: z.userName }, userObj, allUsers, aliases))
    .sort((a, b) => getNewestTimestampScore(b.updatedAt || b.declaredAt) - getNewestTimestampScore(a.updatedAt || a.declaredAt));
  const breakDecl = dayBreaks[0];
  const zeroBreaksStatus: EmpilhadorEvalStatus = !breakDecl
    ? 'pendente'
    : breakDecl.hasBreak
      ? 'nao_pontuou'
      : 'pontuou';
  const zeroBreaksPassed = zeroBreaksStatus === 'pontuou';

  // Pillar 3: 5S Empilhadeira (1 pt) — scored by Assistente de Armazém (or operator 5S entry)
  const dayFiveS = (index ? (index.fiveSByDate.get(dateStr) || []) : (fiveSEntries || []))
    .filter(f => f.date === dateStr && doesUserRecordMatch({ userId: f.userId, userName: f.userName }, userObj, allUsers, aliases))
    .sort((a, b) => getNewestTimestampScore(b.updatedAt || b.createdAt) - getNewestTimestampScore(a.updatedAt || a.createdAt));
  const fiveSEntry = dayFiveS[0];
  const fiveSStatus: EmpilhadorEvalStatus = !fiveSEntry
    ? 'pendente'
    : fiveSEntry.passed === false
      ? 'nao_pontuou'
      : 'pontuou';
  const fiveSPassed = fiveSStatus === 'pontuou';

  // Pillar 4: Relato de Anomalia (1 pt) — scored by Assistente de Armazém or photo report
  const dayReports = (index ? (index.safetyByDate.get(dateStr) || []) : (safetyReports || []))
    .filter(s => s.date === dateStr && doesUserRecordMatch({ userId: s.userId, userName: s.userName }, userObj, allUsers, aliases))
    .sort((a, b) => getNewestTimestampScore(b.updatedAt || b.createdAt) - getNewestTimestampScore(a.updatedAt || a.createdAt));
  const safetyReportEntry = dayReports[0];
  const anomaliaStatus: EmpilhadorEvalStatus = !safetyReportEntry
    ? 'pendente'
    : safetyReportEntry.passed === false
      ? 'nao_pontuou'
      : 'pontuou';
  const safetyPassed = anomaliaStatus === 'pontuou';
  const safetyReportsCountToday = dayReports.filter(r => r.passed !== false).length;

  const totalUserReports = (safetyReports || []).filter(
    s => s.passed !== false && doesUserRecordMatch({ userId: s.userId, userName: s.userName }, userObj, allUsers, aliases)
  ).length;

  const efdPoints = efdPassed ? 2 : 0;
  const zeroBreaksPoints = zeroBreaksPassed ? 1 : 0;
  const fiveSPoints = fiveSPassed ? 1 : 0;
  const safetyPoints = safetyPassed ? 1 : 0;
  const points = efdPoints + zeroBreaksPoints + fiveSPoints + safetyPoints;

  const hasOperationalActivity =
    hasUnloadingActivity ||
    Boolean(breakDecl) ||
    Boolean(fiveSEntry) ||
    Boolean(safetyReportEntry);

  return {
    date: dateStr,
    userRole: 'empilhador',
    hasOperationalActivity,
    efdPassed,
    efdPoints,
    zeroBreaksPassed,
    zeroBreaksPoints,
    zeroBreaksStatus,
    fiveSPassed,
    fiveSPoints,
    fiveSStatus,
    fiveSEntry,
    safetyPassed,
    safetyPoints,
    anomaliaStatus,
    safetyReportEntry,
    safetyReportsCountToday,
    totalUserReports,
    totalPoints: points,
    maxPoints: 5,
    allGoalsMet: hasOperationalActivity && points === 5,
    breakDecl,
    vehiclesCount,
    nonPernoiteTotalCount,
    nonPernoiteUnloadedCount,
    pendingNonPernoiteCount,
    lateVehiclesCount
  };
}

// =====================================================================
// DAILY DIAGNOSTICS & GAP ANALYSIS ("O QUE ESTÁ FALTANDO")
// =====================================================================
export interface ConferenteDayAuditDetail {
  id: string;
  routeMap: string;
  plate: string;
  driverName: string;
  helperName: string;
  status: string;
  isPernoite: boolean;
  isBlitz: boolean;
  durationMinutes: number | null;
  accuracyRate: number;
  hasBlitzRefugo: boolean;
  refugoQty: number;
  startTime?: string;
  endTime?: string;
}

export interface ConferenteBlitzTargetStatus extends BlitzTargetVehicle {
  covered: boolean;
}

export interface DayGoalGapItem {
  key: string;
  label: string;
  points: number;
  maxPoints: number;
  passed: boolean;
  currentText: string;
  targetText: string;
  gapText: string;
}

export interface ConferenteDayDiagnostics {
  date: string;
  metrics: ConferenteDailyMetrics;
  pendingItems: string[];
  goalBreakdown: DayGoalGapItem[];
  auditsDetail: ConferenteDayAuditDetail[];
  blitzTargetsStatus: ConferenteBlitzTargetStatus[];
  blitzEntriesForDay: BlitzRefugoEntry[];
}

export function getConferenteDayDiagnostics(params: {
  dateStr: string;
  userObj: User;
  audits: AuditSession[];
  importedRoutes: ImportedRoute[];
  blitzEntries: BlitzRefugoEntry[];
  todayStr?: string;
  allUsers?: User[];
}): ConferenteDayDiagnostics {
  const { dateStr, userObj, audits, importedRoutes, blitzEntries, todayStr = getLocalDateStr(), allUsers = [] } = params;
  const metrics = calculateConferenteDailyMetrics(dateStr, userObj, audits, importedRoutes, blitzEntries, todayStr, allUsers);

  const dayAudits = (audits || []).filter(
    a => !a.isEstimated && getAuditWorkDate(a) === dateStr && doesAuditBelongToConferente(a, userObj, allUsers)
  );
  const submittedNonPernoite = dayAudits.filter(a => a.status !== 'em_aberto' && !a.isPernoite);
  const dayBlitzEntries = (blitzEntries || []).filter(
    b => b.date === dateStr && doesBlitzEntryBelongToUser(b, userObj, allUsers)
  );

  const blitzTargetsStatus: ConferenteBlitzTargetStatus[] = metrics.targetVehiclesForDay.map(tv => ({
    ...tv,
    covered: isBlitzTargetCoveredByAuditOrEntry(tv, dayBlitzEntries, submittedNonPernoite)
  }));

  const auditsDetail: ConferenteDayAuditDetail[] = dayAudits.map(a => {
    const mins = getAuditCountingDurationMinutes(a);
    const refugoQty = (a.refugos || []).reduce((s, r) => s + (Number(r.qty) || 0), 0);
    return {
      id: a.id,
      routeMap: a.routeMap || '-',
      plate: a.plate || '-',
      driverName: a.tempDriverName || '-',
      helperName: a.tempHelperName || '',
      status: a.status,
      isPernoite: Boolean(a.isPernoite),
      isBlitz: Boolean(a.isBlitz),
      durationMinutes: mins !== null ? Number(mins.toFixed(1)) : null,
      accuracyRate: Number(calculateAuditAccuracy(a).toFixed(1)),
      hasBlitzRefugo: refugoQty > 0,
      refugoQty,
      startTime: a.startTime,
      endTime: a.endTime
    };
  });

  const uncoveredMarkedBlitz = blitzTargetsStatus.filter(t => t.isMarkedBlitz && !t.covered);
  const pendingItems: string[] = [];

  if (!metrics.hasOperationalActivity) {
    pendingItems.push('Nenhuma conferência física concluída ou refugo de blitz registrado para este colaborador nesta data.');
    if (blitzTargetsStatus.length > 0) {
      pendingItems.push(
        `Veículos sorteados/alertados para Blitz no dia: ${blitzTargetsStatus.map(v => `${v.plate} (${v.routeMap})`).join(', ')}.`
      );
    }
  } else {
    if (!metrics.avgTimePassed) {
      if (metrics.timedAuditsCount === 0) {
        pendingItems.push('Tempo Médio: sem cronômetro físico válido nos envios (+2 pts pendentes).');
      } else {
        const diff = (metrics.avgDurationMinutes - 15).toFixed(1);
        pendingItems.push(
          `Tempo Médio: reduzir ${diff} min (atual ${metrics.avgDurationMinutes} min • meta ≤ 15,0 min) para ganhar +2 pts.`
        );
      }
    }

    if (!metrics.accuracyPassed) {
      if (metrics.submittedAuditsCount === 0) {
        pendingItems.push('Acuracidade: concluir o envio da conferência em aberto para apurar 1ª contagem (+2 pts pendentes).');
      } else {
        const diffPct = (95 - metrics.accuracyRate).toFixed(1);
        pendingItems.push(
          `Acuracidade: faltam ${diffPct} p.p. na 1ª contagem (atual ${metrics.accuracyRate}% • meta ≥ 95,0%) para ganhar +2 pts.`
        );
      }
    }

    if (!metrics.blitzPassed) {
      if (uncoveredMarkedBlitz.length > 0) {
        pendingItems.push(
          `Blitz de Refugo: falta concluir Blitz sorteada em ${uncoveredMarkedBlitz.map(v => `${v.plate} (${v.routeMap})`).join(', ')} (+1 pt).`
        );
      }
      if (metrics.refugoVehiclesCount < metrics.requiredRefugoVehiclesCount) {
        const missingVeh = metrics.requiredRefugoVehiclesCount - metrics.refugoVehiclesCount;
        pendingItems.push(
          `Aderência à Blitz: registrar refugo/anomalia em mais ${missingVeh} veículo(s) diferente(s) (${metrics.refugoVehiclesCount}/${metrics.requiredRefugoVehiclesCount}) para ganhar +1 pt.`
        );
      }
    }
  }

  const goalBreakdown: DayGoalGapItem[] = [
    {
      key: 'tempoMedio',
      label: 'Tempo Médio de Conferência',
      points: metrics.avgTimePoints,
      maxPoints: 2,
      passed: metrics.avgTimePassed,
      currentText: metrics.timedAuditsCount > 0 ? `${metrics.avgDurationMinutes} min` : 'Sem registro',
      targetText: '≤ 15,0 min',
      gapText: metrics.avgTimePassed
        ? 'Meta atingida (+2 pts)'
        : metrics.timedAuditsCount > 0
          ? `Excedeu ${(metrics.avgDurationMinutes - 15).toFixed(1)} min`
          : 'Aguardando conferência cronometrada'
    },
    {
      key: 'acuracidade',
      label: 'Acuracidade 1ª Contagem',
      points: metrics.accuracyPoints,
      maxPoints: 2,
      passed: metrics.accuracyPassed,
      currentText: metrics.submittedAuditsCount > 0 ? `${metrics.accuracyRate}%` : 'Sem registro',
      targetText: '≥ 95,0%',
      gapText: metrics.accuracyPassed
        ? 'Meta atingida (+2 pts)'
        : metrics.submittedAuditsCount > 0
          ? `Faltam ${(95 - metrics.accuracyRate).toFixed(1)} p.p.`
          : 'Aguardando envio de conferência'
    },
    {
      key: 'blitz',
      label: 'Aderência à Blitz',
      points: metrics.blitzPoints,
      maxPoints: 1,
      passed: metrics.blitzPassed,
      currentText: `${metrics.refugoVehiclesCount}/${metrics.requiredRefugoVehiclesCount} veículo(s)`,
      targetText: `≥ ${metrics.requiredRefugoVehiclesCount} veículo(s) c/ refugo`,
      gapText: metrics.blitzPassed
        ? 'Meta atingida (+1 pt)'
        : uncoveredMarkedBlitz.length > 0
          ? `Falta sorteado: ${uncoveredMarkedBlitz.map(v => v.plate).join(', ')}`
          : metrics.hasOperationalActivity
            ? `Falta ${Math.max(0, metrics.requiredRefugoVehiclesCount - metrics.refugoVehiclesCount)} veículo(s) c/ refugo`
            : 'Sem movimentação no dia'
    }
  ];

  return {
    date: dateStr,
    metrics,
    pendingItems,
    goalBreakdown,
    auditsDetail,
    blitzTargetsStatus,
    blitzEntriesForDay: dayBlitzEntries
  };
}

export interface EmpilhadorDayDiagnostics {
  date: string;
  metrics: EmpilhadorDailyMetrics;
  pendingItems: string[];
  goalBreakdown: DayGoalGapItem[];
}

export function getEmpilhadorDayDiagnostics(params: {
  dateStr: string;
  userObj: User;
  carregamentos: CarregamentoProcess[];
  importedRoutes: ImportedRoute[];
  zeroBreakDeclarations: ZeroBreakDeclaration[];
  safetyReports: SafetyReport[];
  fiveSEntries?: FiveSEntry[];
  audits?: AuditSession[];
  allUsers?: User[];
  index?: EmpilhadorAnalyticsIndex;
}): EmpilhadorDayDiagnostics {
  const {
    dateStr,
    userObj,
    carregamentos,
    importedRoutes,
    zeroBreakDeclarations,
    safetyReports,
    fiveSEntries = [],
    audits = [],
    allUsers = [],
    index
  } = params;

  const metrics = calculateEmpilhadorDailyMetrics(
    dateStr,
    userObj,
    carregamentos,
    importedRoutes,
    zeroBreakDeclarations,
    safetyReports,
    allUsers,
    fiveSEntries,
    audits,
    index
  );

  const pendingItems: string[] = [];
  if (!metrics.hasOperationalActivity) {
    pendingItems.push('Nenhuma movimentação de descarga ou avaliação pela Assistente registrada nesta data.');
  } else {
    if (!metrics.efdPassed) {
      if (metrics.nonPernoiteTotalCount === 0) {
        pendingItems.push('EFD até 22:00: nenhum veículo não-pernoite descarregado na data (+2 pts pendentes).');
      } else if (metrics.pendingNonPernoiteCount > 0) {
        pendingItems.push(
          `EFD até 22:00: falta descarregar ${metrics.pendingNonPernoiteCount} veículo(s) não-pernoite até 22:00 (${metrics.nonPernoiteUnloadedCount}/${metrics.nonPernoiteTotalCount} concluído(s)) (+2 pts pendentes).`
        );
      } else if (metrics.lateVehiclesCount > 0) {
        pendingItems.push(`EFD até 22:00: ${metrics.lateVehiclesCount} veículo(s) não-pernoite descarregado(s) após 22:00 (+2 pts perdidos).`);
      }
    }
    if (!metrics.zeroBreaksPassed) {
      if (metrics.zeroBreaksStatus === 'pendente') {
        pendingItems.push('Quebra por Movimentação: aguardando apontamento da Assistente de Armazém (+1 pt pendente).');
      } else {
        pendingItems.push('Quebra por Movimentação: marcado como Não Pontuou / Houve Quebra pela Assistente (+1 pt perdido).');
      }
    }
    if (!metrics.fiveSPassed) {
      if (metrics.fiveSStatus === 'pendente') {
        pendingItems.push('5S Empilhadeira: aguardando avaliação da Assistente de Armazém (+1 pt pendente).');
      } else {
        pendingItems.push('5S Empilhadeira: marcado como Não Pontuou pela Assistente (+1 pt perdido).');
      }
    }
    if (!metrics.safetyPassed) {
      if (metrics.anomaliaStatus === 'pendente') {
        pendingItems.push('Relato de Anomalia: aguardando avaliação da Assistente ou envio com foto (+1 pt pendente).');
      } else {
        pendingItems.push('Relato de Anomalia: marcado como Não Pontuou pela Assistente (+1 pt perdido).');
      }
    }
  }

  const goalBreakdown: DayGoalGapItem[] = [
    {
      key: 'efd',
      label: 'EFD Não-Pernoite (≤ 22h)',
      points: metrics.efdPoints,
      maxPoints: 2,
      passed: metrics.efdPassed,
      currentText: metrics.nonPernoiteTotalCount > 0
        ? `${metrics.nonPernoiteUnloadedCount}/${metrics.nonPernoiteTotalCount} não-pernoite`
        : `${metrics.vehiclesCount} veículo(s)`,
      targetText: '100% ≤ 22:00',
      gapText: metrics.efdPassed
        ? 'Meta atingida (+2 pts)'
        : metrics.lateVehiclesCount > 0
          ? `${metrics.lateVehiclesCount} após 22:00`
          : metrics.pendingNonPernoiteCount > 0
            ? `Falta ${metrics.pendingNonPernoiteCount} não-pernoite`
            : 'Aguardando descarregamento'
    },
    {
      key: 'zeroBreaks',
      label: 'Quebra por Movimentação',
      points: metrics.zeroBreaksPoints,
      maxPoints: 1,
      passed: metrics.zeroBreaksPassed,
      currentText:
        metrics.zeroBreaksStatus === 'pontuou'
          ? 'Pontuou (0 Quebras)'
          : metrics.zeroBreaksStatus === 'nao_pontuou'
            ? 'Não Pontuou'
            : 'Pendente Assistente',
      targetText: '0 Avarias',
      gapText:
        metrics.zeroBreaksStatus === 'pontuou'
          ? 'Meta atingida (+1 pt)'
          : metrics.zeroBreaksStatus === 'nao_pontuou'
            ? 'Houve quebra apontada'
            : 'Aguardando Assistente'
    },
    {
      key: 'fiveS',
      label: '5S Empilhadeira',
      points: metrics.fiveSPoints,
      maxPoints: 1,
      passed: metrics.fiveSPassed,
      currentText:
        metrics.fiveSStatus === 'pontuou'
          ? 'Pontuou'
          : metrics.fiveSStatus === 'nao_pontuou'
            ? 'Não Pontuou'
            : 'Pendente Assistente',
      targetText: 'Checklist 5S OK',
      gapText:
        metrics.fiveSStatus === 'pontuou'
          ? 'Meta atingida (+1 pt)'
          : metrics.fiveSStatus === 'nao_pontuou'
            ? 'Não pontuou no 5S'
            : 'Aguardando Assistente'
    },
    {
      key: 'safety',
      label: 'Relato de Anomalia',
      points: metrics.safetyPoints,
      maxPoints: 1,
      passed: metrics.safetyPassed,
      currentText:
        metrics.anomaliaStatus === 'pontuou'
          ? 'Pontuou'
          : metrics.anomaliaStatus === 'nao_pontuou'
            ? 'Não Pontuou'
            : 'Pendente Assistente',
      targetText: 'Avaliado OK / Relato',
      gapText:
        metrics.anomaliaStatus === 'pontuou'
          ? 'Meta atingida (+1 pt)'
          : metrics.anomaliaStatus === 'nao_pontuou'
            ? 'Não pontuou na anomalia'
            : 'Aguardando Assistente'
    }
  ];

  return {
    date: dateStr,
    metrics,
    pendingItems,
    goalBreakdown
  };
}

// =====================================================================
// 12-MONTH ANNUAL LIGA OVERVIEW (JAN..DEZ OF ANY SELECTED YEAR)
// =====================================================================
export interface AnnualMonthSummary {
  monthKey: string; // YYYY-MM
  monthNumber: number; // 1..12
  shortLabel: string; // Jan, Fev, ...
  label: string; // Jan/26
  isFutureMonth: boolean;
  operationalDays: number;
  daysWithFullGoal: number;
  accumulatedPoints: number;
  maxPossiblePoints: number;
  adherenceRate: number;
  pillar1PassedDays: number;
  pillar2PassedDays: number;
  pillar3PassedDays: number;
  pillar4PassedDays?: number;
  avgAccuracy: number | null;
  avgDurationMinutes: number | null;
  auditsCount: number;
  vehiclesCount: number;
  safetyReportsCount: number;
}

const MONTH_SHORT_NAMES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

export function calculateAnnualLigaOverview(params: {
  year: number;
  userObj: User;
  roleMode: 'conferente' | 'empilhador';
  audits: AuditSession[];
  importedRoutes: ImportedRoute[];
  carregamentos: CarregamentoProcess[];
  safetyReports: SafetyReport[];
  blitzEntries: BlitzRefugoEntry[];
  zeroBreakDeclarations: ZeroBreakDeclaration[];
  fiveSEntries?: FiveSEntry[];
  todayStr?: string;
  allUsers?: User[];
  empilhadorIndex?: EmpilhadorAnalyticsIndex;
}): AnnualMonthSummary[] {
  const {
    year,
    userObj,
    roleMode,
    audits,
    importedRoutes,
    carregamentos,
    safetyReports,
    blitzEntries,
    zeroBreakDeclarations,
    fiveSEntries = [],
    todayStr = getLocalDateStr(),
    allUsers = [],
    empilhadorIndex
  } = params;

  const yearStr = String(year);
  const currentMonthKey = todayStr.substring(0, 7);

  const activeEmpIndex =
    roleMode === 'empilhador'
      ? (empilhadorIndex ||
          buildEmpilhadorAnalyticsIndex({
            carregamentos,
            importedRoutes,
            audits,
            zeroBreakDeclarations,
            fiveSEntries,
            safetyReports,
            allUsers
          }))
      : undefined;

  const months: AnnualMonthSummary[] = [];

  for (let m = 1; m <= 12; m++) {
    const monthStr = String(m).padStart(2, '0');
    const monthKey = `${yearStr}-${monthStr}`;
    const shortLabel = MONTH_SHORT_NAMES[m - 1];
    const label = `${shortLabel}/${yearStr.substring(2)}`;
    const isFutureMonth = monthKey > currentMonthKey;

    if (isFutureMonth) {
      months.push({
        monthKey,
        monthNumber: m,
        shortLabel,
        label,
        isFutureMonth: true,
        operationalDays: 0,
        daysWithFullGoal: 0,
        accumulatedPoints: 0,
        maxPossiblePoints: 0,
        adherenceRate: 0,
        pillar1PassedDays: 0,
        pillar2PassedDays: 0,
        pillar3PassedDays: 0,
        pillar4PassedDays: 0,
        avgAccuracy: null,
        avgDurationMinutes: null,
        auditsCount: 0,
        vehiclesCount: 0,
        safetyReportsCount: 0
      });
      continue;
    }

    const daysInMonth = new Date(year, m, 0).getDate();
    let operationalDays = 0;
    let daysWithFullGoal = 0;
    let accumulatedPoints = 0;
    let pillar1PassedDays = 0;
    let pillar2PassedDays = 0;
    let pillar3PassedDays = 0;
    let pillar4PassedDays = 0;

    let accRateSum = 0;
    let accDays = 0;
    let durSum = 0;
    let durDays = 0;
    let auditsCount = 0;
    let vehiclesCount = 0;
    let safetyReportsCount = 0;

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${monthKey}-${String(day).padStart(2, '0')}`;
      if (dateStr > todayStr) break;

      if (roleMode === 'empilhador') {
        const em = calculateEmpilhadorDailyMetrics(
          dateStr,
          userObj,
          carregamentos,
          importedRoutes,
          zeroBreakDeclarations,
          safetyReports,
          allUsers,
          fiveSEntries,
          audits,
          activeEmpIndex
        );
        if (em.hasOperationalActivity) {
          operationalDays++;
          accumulatedPoints += em.totalPoints;
          if (em.allGoalsMet) daysWithFullGoal++;
          if (em.efdPassed) pillar1PassedDays++;
          if (em.zeroBreaksPassed) pillar2PassedDays++;
          if (em.fiveSPassed) pillar3PassedDays++;
          if (em.safetyPassed) pillar4PassedDays++;
          vehiclesCount += em.vehiclesCount;
          safetyReportsCount += em.safetyReportsCountToday;
        }
      } else {
        const cm = calculateConferenteDailyMetrics(
          dateStr,
          userObj,
          audits,
          importedRoutes,
          blitzEntries,
          todayStr,
          allUsers
        );
        if (cm.hasOperationalActivity) {
          operationalDays++;
          accumulatedPoints += cm.totalPoints;
          if (cm.allGoalsMet) daysWithFullGoal++;
          if (cm.avgTimePassed) pillar1PassedDays++;
          if (cm.accuracyPassed) pillar2PassedDays++;
          if (cm.blitzPassed) pillar3PassedDays++;
          auditsCount += cm.submittedAuditsCount;
          if (cm.submittedAuditsCount > 0) {
            accRateSum += cm.accuracyRate;
            accDays++;
          }
          if (cm.timedAuditsCount > 0 && cm.avgDurationMinutes > 0) {
            durSum += cm.avgDurationMinutes;
            durDays++;
          }
        }
      }
    }

    const maxPossiblePoints = operationalDays * 5;
    const adherenceRate = maxPossiblePoints > 0
      ? Number(((accumulatedPoints / maxPossiblePoints) * 100).toFixed(1))
      : 0;

    months.push({
      monthKey,
      monthNumber: m,
      shortLabel,
      label,
      isFutureMonth: false,
      operationalDays,
      daysWithFullGoal,
      accumulatedPoints,
      maxPossiblePoints,
      adherenceRate,
      pillar1PassedDays,
      pillar2PassedDays,
      pillar3PassedDays,
      pillar4PassedDays,
      avgAccuracy: accDays > 0 ? Number((accRateSum / accDays).toFixed(1)) : null,
      avgDurationMinutes: durDays > 0 ? Number((durSum / durDays).toFixed(1)) : null,
      auditsCount,
      vehiclesCount,
      safetyReportsCount
    });
  }

  return months;
}

export interface UserActivityOverview {
  totalRecordsCount: number;
  activeDaysCount: number;
  latestActivityDate: string | null;
  latestActivityMonth: string | null;
  activeMonths: string[];
}

export function findUserActivityOverview(params: {
  userObj: User;
  roleMode: 'conferente' | 'empilhador';
  audits: AuditSession[];
  importedRoutes: ImportedRoute[];
  carregamentos: CarregamentoProcess[];
  blitzEntries: BlitzRefugoEntry[];
  safetyReports: SafetyReport[];
  zeroBreakDeclarations: ZeroBreakDeclaration[];
  fiveSEntries?: FiveSEntry[];
  allUsers?: User[];
}): UserActivityOverview {
  const {
    userObj,
    roleMode,
    audits,
    importedRoutes,
    carregamentos,
    blitzEntries,
    safetyReports,
    zeroBreakDeclarations,
    fiveSEntries = [],
    allUsers = []
  } = params;

  const datesSet = new Set<string>();
  let totalRecordsCount = 0;

  if (roleMode === 'conferente') {
    (audits || []).forEach(a => {
      if (a.isEstimated || a.status === 'em_aberto') return;
      if (!doesAuditBelongToConferente(a, userObj, allUsers)) return;
      totalRecordsCount++;
      const d = getAuditWorkDate(a);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) datesSet.add(d);
    });
    (blitzEntries || []).forEach(b => {
      if (!doesBlitzEntryBelongToUser(b, userObj, allUsers)) return;
      if (!(b.items || []).some(it => (Number(it.qty) || 0) > 0)) return;
      totalRecordsCount++;
      if (/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) datesSet.add(b.date);
    });
  } else {
    const aliases = buildUserIdentityAliases(userObj, allUsers);
    const uNorm = normalizeCollabMatchName(userObj.name);

    (carregamentos || []).forEach(c => {
      if (!doesUserRecordMatch({ userId: c.empilhadorId, userName: c.empilhadorName }, userObj, allUsers, aliases)) return;
      totalRecordsCount++;
      const d = (c.createdAt || c.completedAt || c.unloadingStartTime || '').substring(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) datesSet.add(d);
    });
    (importedRoutes || []).forEach(r => {
      if (r.descarregamentoStatus === 'DESCARREGADO' || Boolean(r.unloadingEndTime)) {
        const d = getRouteOperationalDate(r) || (r.unloadingEndTime || '').substring(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(d)) datesSet.add(d);
      } else if (doesUserRecordMatch({ userId: r.empilhadorId, userName: r.empilhadorName }, userObj, allUsers, aliases)) {
        const d = getRouteOperationalDate(r) || (r.unloadingEndTime || '').substring(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(d)) datesSet.add(d);
      }
    });
    PREINDEXED_EFD_160_ALL.forEach(rec => {
      const recEmpNorm = rec.empilhadorNorm;
      const matches = uNorm && recEmpNorm && (aliases.namesNorm.has(recEmpNorm) || uNorm === recEmpNorm || uNorm.startsWith(recEmpNorm) || uNorm.includes(recEmpNorm));
      if (!matches) return;
      if (/^\d{4}-\d{2}-\d{2}$/.test(rec.dateStr)) datesSet.add(rec.dateStr);
    });
    (safetyReports || []).forEach(s => {
      if (doesUserRecordMatch({ userId: s.userId, userName: s.userName }, userObj, allUsers, aliases)) {
        totalRecordsCount++;
        if (/^\d{4}-\d{2}-\d{2}$/.test(s.date || '')) datesSet.add(s.date);
      }
    });
    (fiveSEntries || []).forEach(f => {
      if (doesUserRecordMatch({ userId: f.userId, userName: f.userName }, userObj, allUsers, aliases)) {
        totalRecordsCount++;
        if (/^\d{4}-\d{2}-\d{2}$/.test(f.date || '')) datesSet.add(f.date);
      }
    });
    (zeroBreakDeclarations || []).forEach(z => {
      if (doesUserRecordMatch({ userId: z.userId, userName: z.userName }, userObj, allUsers, aliases)) {
        totalRecordsCount++;
        if (/^\d{4}-\d{2}-\d{2}$/.test(z.date || '')) datesSet.add(z.date);
      }
    });
  }

  const sortedDates = Array.from(datesSet).sort((a, b) => b.localeCompare(a));
  const activeMonths = Array.from(new Set(sortedDates.map(d => d.substring(0, 7))));

  return {
    totalRecordsCount,
    activeDaysCount: sortedDates.length,
    latestActivityDate: sortedDates[0] || null,
    latestActivityMonth: sortedDates[0] ? sortedDates[0].substring(0, 7) : null,
    activeMonths
  };
}

