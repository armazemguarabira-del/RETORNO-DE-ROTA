import {
  ActiveAsset,
  AuditAssetItem,
  AuditItem,
  AuditSession,
  BlitzRefugoEntry,
  CarregamentoProcess,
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

export function buildUserIdentityAliases(userObj: User, allUsers: User[] = []): {
  idsLower: Set<string>;
  usernamesLower: Set<string>;
  namesNorm: Set<string>;
} {
  const idsLower = new Set<string>();
  const usernamesLower = new Set<string>();
  const namesNorm = new Set<string>();

  const addUserKeys = (u?: Partial<User> | null) => {
    if (!u) return;
    const idL = String(u.id || '').trim().toLowerCase();
    if (idL) idsLower.add(idL);
    const unameBase = getBaseLoginStr(u.username);
    const unameFull = String(u.username || '').trim().toLowerCase();
    if (unameFull) usernamesLower.add(unameFull);
    if (unameBase) usernamesLower.add(unameBase);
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
  allUsers: User[] = []
): boolean {
  if (!userObj) return false;
  const aliases = buildUserIdentityAliases(userObj, allUsers);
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
// EMPILHADOR DAILY METRICS (3 METAS / 5 PONTOS — SEM 5S)
// =====================================================================
export interface EmpilhadorDailyMetrics {
  date: string;
  userRole: 'empilhador';
  hasOperationalActivity: boolean;
  efdPassed: boolean;
  efdPoints: number;
  zeroBreaksPassed: boolean;
  zeroBreaksPoints: number;
  safetyPassed: boolean;
  safetyPoints: number;
  safetyReportsCountToday: number;
  totalUserReports: number;
  totalPoints: number;
  maxPoints: number;
  allGoalsMet: boolean;
  breakDecl?: ZeroBreakDeclaration;
  vehiclesCount: number;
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

export function calculateEmpilhadorDailyMetrics(
  dateStr: string,
  userObj: User,
  carregamentos: CarregamentoProcess[],
  importedRoutes: ImportedRoute[],
  zeroBreakDeclarations: ZeroBreakDeclaration[],
  safetyReports: SafetyReport[],
  allUsers: User[] = []
): EmpilhadorDailyMetrics {
  const aliases = buildUserIdentityAliases(userObj, allUsers);
  const userNameNorm = normalizeCollabMatchName(userObj.name);

  const dayCarregamentos = (carregamentos || []).filter(c => {
    const cDate =
      c.createdAt?.substring(0, 10) ||
      c.completedAt?.substring(0, 10) ||
      c.unloadingStartTime?.substring(0, 10);
    const matchEmp = doesUserRecordMatch(
      { userId: c.empilhadorId, userName: c.empilhadorName },
      userObj,
      allUsers
    );
    return cDate === dateStr && matchEmp;
  });

  const dayRoutes = (importedRoutes || []).filter(r => {
    const rDate = getRouteOperationalDate(r) || r.unloadingEndTime?.substring(0, 10);
    const matchEmp = doesUserRecordMatch(
      { userId: r.empilhadorId, userName: r.empilhadorName },
      userObj,
      allUsers
    );
    return rDate === dateStr && matchEmp;
  });

  // Fallback/merge retroactive 160 EFD unloading records (avoiding duplicates against live carregamentos/routes)
  const existingMapTokens = new Set<string>();
  dayCarregamentos.forEach(c => {
    const tok = normalizeMapCode(c.routeMap || c.processNumber || '').toUpperCase();
    if (tok) existingMapTokens.add(tok);
  });
  dayRoutes.forEach(r => {
    const tok = normalizeMapCode(r.routeMap || '').toUpperCase();
    if (tok) existingMapTokens.add(tok);
  });

  const dayEfdRetro = EFD_REAL_RECORDS_160.filter(rec => {
    const parsed = parseBrDateTimeToIsoDate(rec.arrivalTime || rec.departureTime);
    if (parsed.dateStr !== dateStr) return false;
    const recEmpNorm = normalizeCollabMatchName(rec.empilhador);
    if (!userNameNorm || !recEmpNorm) return false;
    const matchesUser =
      aliases.namesNorm.has(recEmpNorm) ||
      userNameNorm === recEmpNorm ||
      userNameNorm.startsWith(recEmpNorm) ||
      userNameNorm.includes(recEmpNorm);
    if (!matchesUser) return false;
    const tok = normalizeMapCode(rec.mapCode).toUpperCase();
    return !existingMapTokens.has(tok);
  });

  const baseCount = dayCarregamentos.length || dayRoutes.length;
  const vehiclesCount = baseCount + dayEfdRetro.length;
  let lateVehiclesCount = 0;

  dayCarregamentos.forEach(c => {
    if (!c.isPernoite && c.unloadingEndTime) {
      const timePart = getLocalHHMM(c.unloadingEndTime);
      if (timePart > '22:00') lateVehiclesCount++;
    }
  });
  if (dayCarregamentos.length === 0) {
    dayRoutes.forEach(r => {
      if (!r.isPernoite && r.unloadingEndTime) {
        const timePart = getLocalHHMM(r.unloadingEndTime);
        if (timePart > '22:00') lateVehiclesCount++;
      }
    });
  }
  dayEfdRetro.forEach(rec => {
    if (!rec.isPernoite && !rec.isBefore22) {
      lateVehiclesCount++;
    }
  });

  const efdPassed = vehiclesCount > 0 && lateVehiclesCount === 0;
  const breakDecl = (zeroBreakDeclarations || []).find(
    z => z.date === dateStr && doesUserRecordMatch({ userId: z.userId, userName: z.userName }, userObj, allUsers)
  );
  const zeroBreaksPassed = breakDecl ? !breakDecl.hasBreak : false;
  const dayReports = (safetyReports || []).filter(
    s => s.date === dateStr && doesUserRecordMatch({ userId: s.userId, userName: s.userName }, userObj, allUsers)
  );
  const safetyPassed = dayReports.length >= 1;
  const totalUserReports = (safetyReports || []).filter(
    s => doesUserRecordMatch({ userId: s.userId, userName: s.userName }, userObj, allUsers)
  ).length;

  let points = 0;
  if (efdPassed) points += 2;
  if (zeroBreaksPassed) points += 2;
  if (safetyPassed) points += 1;

  const hasOperationalActivity = vehiclesCount > 0 || Boolean(breakDecl) || dayReports.length > 0;

  return {
    date: dateStr,
    userRole: 'empilhador',
    hasOperationalActivity,
    efdPassed,
    efdPoints: efdPassed ? 2 : 0,
    zeroBreaksPassed,
    zeroBreaksPoints: zeroBreaksPassed ? 2 : 0,
    safetyPassed,
    safetyPoints: safetyPassed ? 1 : 0,
    safetyReportsCountToday: dayReports.length,
    totalUserReports,
    totalPoints: points,
    maxPoints: 5,
    allGoalsMet: points === 5,
    breakDecl,
    vehiclesCount,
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
  allUsers?: User[];
}): EmpilhadorDayDiagnostics {
  const { dateStr, userObj, carregamentos, importedRoutes, zeroBreakDeclarations, safetyReports, allUsers = [] } = params;
  const metrics = calculateEmpilhadorDailyMetrics(
    dateStr,
    userObj,
    carregamentos,
    importedRoutes,
    zeroBreakDeclarations,
    safetyReports,
    allUsers
  );

  const pendingItems: string[] = [];
  if (!metrics.hasOperationalActivity) {
    pendingItems.push('Nenhuma atividade operacional (descarregamento, declaração de quebras ou relato) registrada nesta data.');
  } else {
    if (!metrics.efdPassed) {
      if (metrics.vehiclesCount === 0) {
        pendingItems.push('EFD até 22:00: nenhum descarregamento vinculado a este operador na data (+2 pts pendentes).');
      } else {
        pendingItems.push(`EFD até 22:00: ${metrics.lateVehiclesCount} veículo(s) finalizado(s) após 22:00 (+2 pts perdidos).`);
      }
    }
    if (!metrics.zeroBreaksPassed) {
      if (!metrics.breakDecl) {
        pendingItems.push('Zero Quebras: confirmar declaração "Não Houve Quebras" do turno (+2 pts pendentes).');
      } else {
        pendingItems.push('Zero Quebras: houve registro de quebra na movimentação neste dia (+2 pts perdidos).');
      }
    }
    if (!metrics.safetyPassed) {
      pendingItems.push('Segurança / Anomalia: registrar ao menos 1 relato com foto na data (+1 pt pendente).');
    }
  }

  const goalBreakdown: DayGoalGapItem[] = [
    {
      key: 'efd',
      label: 'EFD Descarregamento (≤ 22h)',
      points: metrics.efdPoints,
      maxPoints: 2,
      passed: metrics.efdPassed,
      currentText: metrics.vehiclesCount > 0 ? `${metrics.vehiclesCount} veículo(s)` : '0 veículos',
      targetText: '100% ≤ 22:00',
      gapText: metrics.efdPassed
        ? 'Meta atingida (+2 pts)'
        : metrics.lateVehiclesCount > 0
          ? `${metrics.lateVehiclesCount} veículo(s) após 22:00`
          : 'Aguardando descarregamento'
    },
    {
      key: 'zeroBreaks',
      label: '0 Quebras por Movimentação',
      points: metrics.zeroBreaksPoints,
      maxPoints: 2,
      passed: metrics.zeroBreaksPassed,
      currentText: metrics.breakDecl
        ? metrics.breakDecl.hasBreak
          ? 'Com quebra'
          : 'Zero quebras'
        : 'Não declarado',
      targetText: '0 Avarias',
      gapText: metrics.zeroBreaksPassed
        ? 'Meta atingida (+2 pts)'
        : metrics.breakDecl?.hasBreak
          ? 'Quebra registrada no turno'
          : 'Falta declarar no painel'
    },
    {
      key: 'safety',
      label: 'Relato Segurança / Anomalia',
      points: metrics.safetyPoints,
      maxPoints: 1,
      passed: metrics.safetyPassed,
      currentText: `${metrics.safetyReportsCountToday} relato(s)`,
      targetText: '≥ 1 relato com foto',
      gapText: metrics.safetyPassed ? 'Meta atingida (+1 pt)' : 'Falta 1 relato com foto'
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
  todayStr?: string;
  allUsers?: User[];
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
    todayStr = getLocalDateStr(),
    allUsers = []
  } = params;

  const yearStr = String(year);
  const currentMonthKey = todayStr.substring(0, 7);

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
          allUsers
        );
        if (em.hasOperationalActivity) {
          operationalDays++;
          accumulatedPoints += em.totalPoints;
          if (em.allGoalsMet) daysWithFullGoal++;
          if (em.efdPassed) pillar1PassedDays++;
          if (em.zeroBreaksPassed) pillar2PassedDays++;
          if (em.safetyPassed) pillar3PassedDays++;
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
    (carregamentos || []).forEach(c => {
      if (!doesUserRecordMatch({ userId: c.empilhadorId, userName: c.empilhadorName }, userObj, allUsers)) return;
      totalRecordsCount++;
      const d = (c.createdAt || c.completedAt || c.unloadingStartTime || '').substring(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) datesSet.add(d);
    });
    (importedRoutes || []).forEach(r => {
      if (!doesUserRecordMatch({ userId: r.empilhadorId, userName: r.empilhadorName }, userObj, allUsers)) return;
      const d = getRouteOperationalDate(r) || (r.unloadingEndTime || '').substring(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) datesSet.add(d);
    });
    const aliases = buildUserIdentityAliases(userObj, allUsers);
    const uNorm = normalizeCollabMatchName(userObj.name);
    EFD_REAL_RECORDS_160.forEach(rec => {
      const recEmpNorm = normalizeCollabMatchName(rec.empilhador);
      const matches = uNorm && recEmpNorm && (aliases.namesNorm.has(recEmpNorm) || uNorm === recEmpNorm || uNorm.startsWith(recEmpNorm) || uNorm.includes(recEmpNorm));
      if (!matches) return;
      const parsed = parseBrDateTimeToIsoDate(rec.arrivalTime || rec.departureTime);
      if (/^\d{4}-\d{2}-\d{2}$/.test(parsed.dateStr)) datesSet.add(parsed.dateStr);
    });
    (safetyReports || []).forEach(s => {
      if (doesUserRecordMatch({ userId: s.userId, userName: s.userName }, userObj, allUsers)) {
        totalRecordsCount++;
        if (/^\d{4}-\d{2}-\d{2}$/.test(s.date || '')) datesSet.add(s.date);
      }
    });
    (zeroBreakDeclarations || []).forEach(z => {
      if (doesUserRecordMatch({ userId: z.userId, userName: z.userName }, userObj, allUsers)) {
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

