import {
  AuditSession,
  Driver,
  ImportedRoute,
  FiscalAlert,
  User,
  normalizeMapCode
} from '../types';

export function isMockOrTestUser(u: Partial<User> | null | undefined): boolean {
  if (!u) return true;
  const id = String(u.id || '').trim().toLowerCase();
  const username = String(u.username || '').trim().toLowerCase();
  const name = String(u.name || '').trim().toLowerCase();
  return (
    id.startsWith('mock_') ||
    id.startsWith('fake_') ||
    id.startsWith('test_') ||
    id === 'usr_1' ||
    id === 'usr_2' ||
    id === 'usr_3' ||
    id === 'usr_4' ||
    id === 'usr_5' ||
    id === 'c1' ||
    id === 'e1' ||
    id === 'a1' ||
    username === 'conferente1' ||
    username === 'auxiliar1' ||
    username === 'gestor1' ||
    username === 'motorista1' ||
    username === 'monitor1' ||
    username === 'user1' ||
    username === 'user2' ||
    name.includes('mock') ||
    name.includes('fictício') ||
    name.includes('ficticio') ||
    name.includes('teste 1')
  );
}

function normalizeText(value?: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function getAuditDateKey(a: Partial<AuditSession>): string {
  const raw = a.arrivalDate || a.routeDate || a.endTime || a.startTime || '';
  return String(raw).slice(0, 10);
}

function getRecountRequestCount(a: Partial<AuditSession>): number {
  const explicit = typeof a.recountCount === 'number' && !isNaN(a.recountCount) ? a.recountCount : 0;
  const fromHistory = Array.isArray(a.history)
    ? a.history.filter(h => {
        const act = String(h?.action || '').toLowerCase();
        return act.includes('reconferência solicitada') || act.includes('reconferencia solicitada') || act.includes('recontagem solicitada');
      }).length
    : 0;
  return Math.max(explicit, fromHistory);
}

function getRecountFinishedCount(a: Partial<AuditSession>): number {
  if (!Array.isArray(a.history)) return 0;
  return a.history.filter(h => {
    const act = String(h?.action || '').toLowerCase();
    return act.includes('reconferência física finalizada') || act.includes('reconferencia fisica finalizada') || act.includes('recontagem física finalizada') || act.includes('recontagem fisica finalizada');
  }).length;
}

function getAuditScoreForMerge(a: Partial<AuditSession>): number {
  let score = 0;
  if (!a.isEstimated) score += 100;
  switch (String(a.status || '')) {
    case 'finalizado_ok':
    case 'finalizado_divergente':
      score += 40;
      break;
    case 'recontagem_finalizada':
    case 'sobra_alinhada':
    case 'conferido_fisico':
      score += 30;
      break;
    case 'recontagem_solicitada':
    case 'reconferencia':
    case 'em_aberto':
      score += 20;
      break;
    default:
      score += 10;
      break;
  }
  score += (Array.isArray(a.items) ? Math.min(a.items.length, 20) : 0);
  score += (Array.isArray(a.refugos) ? Math.min(a.refugos.length, 10) : 0);
  return score;
}

function getRouteStatusRank(status?: string): number {
  switch (status) {
    case 'fechado':
      return 4;
    case 'em_analise':
    case 'reconferir':
      return 3;
    case 'conferindo':
      return 2;
    case 'pendente':
    default:
      return 1;
  }
}

function extractCollections(raw: any): Record<string, any> {
  if (!raw || typeof raw !== 'object') return {};
  if (raw.db && typeof raw.db === 'object') return raw.db;
  if (raw.collections && typeof raw.collections === 'object') {
    return {
      ...raw.collections,
      drivers: raw.collections.drivers || raw.newDrivers || [],
      newDrivers: raw.newDrivers || []
    };
  }
  return raw;
}

export interface MergedHistoricalStats {
  audits: number;
  importedRoutes: number;
  fiscalAlerts: number;
  drivers: number;
  users: number;
  addedAudits: number;
  addedRoutes: number;
  addedAlerts: number;
  addedDrivers: number;
}

/**
 * Safely consolidates live database state with historical backup (`database_backup.json`)
 * and retroactive audit dataset (`audits_retroativos_import.json`) without ever overwriting
 * real live records with older or estimated copies.
 */
export function mergeHistoricalDbDatasets(
  primaryRaw: any,
  backupRaw?: any,
  retroRaw?: any
): { db: Record<string, any>; stats: MergedHistoricalStats } {
  const primary = extractCollections(primaryRaw);
  const backup = extractCollections(backupRaw);
  const retro = extractCollections(retroRaw);

  const initialAuditsCount = Array.isArray(primary.audits) ? primary.audits.length : 0;
  const initialRoutesCount = Array.isArray(primary.importedRoutes) ? primary.importedRoutes.length : 0;
  const initialAlertsCount = Array.isArray(primary.fiscalAlerts) ? primary.fiscalAlerts.length : 0;
  const initialDriversCount = Array.isArray(primary.drivers) ? primary.drivers.length : 0;

  // 1. Audits: merge primary + backup + retro, protecting real physical audits over estimated ones
  const auditsById = new Map<string, AuditSession>();
  const auditIdByMapDate = new Map<string, string>();

  const ingestAudit = (rawAudit: any) => {
    if (!rawAudit || typeof rawAudit !== 'object') return;
    const normMap = normalizeMapCode(rawAudit.routeMap || '');
    const id = String(rawAudit.id || `aud_${normMap}_${getAuditDateKey(rawAudit)}`).trim();
    if (!id) return;

    const normalizedAudit: AuditSession = {
      ...rawAudit,
      id,
      routeMap: normMap || rawAudit.routeMap || '',
      items: Array.isArray(rawAudit.items) ? rawAudit.items : [],
      assets: Array.isArray(rawAudit.assets) ? rawAudit.assets : [],
      history: Array.isArray(rawAudit.history) ? rawAudit.history : [],
      unifiedMaps: Array.isArray(rawAudit.unifiedMaps) ? rawAudit.unifiedMaps.map(normalizeMapCode) : [],
      refugos: Array.isArray(rawAudit.refugos) ? rawAudit.refugos : undefined
    };

    const existingById = auditsById.get(id);
    if (existingById) {
      // Never downgrade real physical audit to estimated audit
      if (!existingById.isEstimated && normalizedAudit.isEstimated) return;
      const exReq = getRecountRequestCount(existingById);
      const normReq = getRecountRequestCount(normalizedAudit);
      if (normReq > exReq && existingById.status !== 'finalizado_ok' && existingById.status !== 'finalizado_divergente') {
        auditsById.set(id, normalizedAudit);
        return;
      }
      if (getAuditScoreForMerge(normalizedAudit) > getAuditScoreForMerge(existingById)) {
        auditsById.set(id, normalizedAudit);
      }
      return;
    }

    const mapDateKey = normMap && getAuditDateKey(normalizedAudit)
      ? `${normMap.toUpperCase()}_${getAuditDateKey(normalizedAudit)}`
      : '';
    if (mapDateKey && auditIdByMapDate.has(mapDateKey)) {
      const existingId = auditIdByMapDate.get(mapDateKey)!;
      const existingMatch = auditsById.get(existingId);
      if (existingMatch && !existingMatch.isEstimated && normalizedAudit.isEstimated) {
        return;
      }
      if (existingMatch && getAuditScoreForMerge(normalizedAudit) <= getAuditScoreForMerge(existingMatch)) {
        return;
      }
      if (existingId !== id) {
        auditsById.delete(existingId);
      }
    }

    auditsById.set(id, normalizedAudit);
    if (mapDateKey) {
      auditIdByMapDate.set(mapDateKey, id);
    }
  };

  // Priority order: primary first, then backup, then retro (real wins over estimated)
  (Array.isArray(primary.audits) ? primary.audits : []).forEach(ingestAudit);
  (Array.isArray(backup.audits) ? backup.audits : []).forEach(ingestAudit);
  (Array.isArray(retro.audits) ? retro.audits : []).forEach(ingestAudit);

  const mergedAudits = Array.from(auditsById.values());

  // 2. ImportedRoutes: merge by normalized `${routeMap}_${routeDate}`
  const routesByKey = new Map<string, ImportedRoute>();
  const ingestRoute = (rawRoute: any) => {
    if (!rawRoute || typeof rawRoute !== 'object') return;
    const normMap = normalizeMapCode(rawRoute.routeMap || '');
    if (!normMap) return;
    const routeDate = String(rawRoute.routeDate || '').slice(0, 10);
    const key = `${normMap.toUpperCase()}_${routeDate}`;
    const candidate: ImportedRoute = {
      ...rawRoute,
      routeMap: normMap
    };
    const existing = routesByKey.get(key);
    if (!existing) {
      routesByKey.set(key, candidate);
    } else {
      const existingRank = getRouteStatusRank(existing.status);
      const candidateRank = getRouteStatusRank(candidate.status);
      routesByKey.set(key, {
        ...(candidateRank > existingRank ? candidate : existing),
        isBlitz: Boolean(existing.isBlitz || candidate.isBlitz),
        isPernoite: Boolean(existing.isPernoite || candidate.isPernoite)
      });
    }
  };

  (Array.isArray(primary.importedRoutes) ? primary.importedRoutes : []).forEach(ingestRoute);
  (Array.isArray(backup.importedRoutes) ? backup.importedRoutes : []).forEach(ingestRoute);

  const mergedRoutes = Array.from(routesByKey.values());

  // 3. FiscalAlerts: merge uniquely by id
  const alertsById = new Map<string, FiscalAlert>();
  const ingestAlert = (rawAlert: any) => {
    if (!rawAlert || typeof rawAlert !== 'object') return;
    const id = String(rawAlert.id || '').trim();
    if (!id) return;
    if (!alertsById.has(id)) {
      alertsById.set(id, rawAlert);
    }
  };
  (Array.isArray(primary.fiscalAlerts) ? primary.fiscalAlerts : []).forEach(ingestAlert);
  (Array.isArray(backup.fiscalAlerts) ? backup.fiscalAlerts : []).forEach(ingestAlert);
  const mergedAlerts = Array.from(alertsById.values());

  // 4. Drivers: merge by id and normalized name
  const driversById = new Map<string, Driver>();
  const driverIdByName = new Map<string, string>();
  const ingestDriver = (rawDriver: any) => {
    if (!rawDriver || typeof rawDriver !== 'object') return;
    const id = String(rawDriver.id || '').trim();
    const name = String(rawDriver.name || '').trim();
    if (!id && !name) return;
    const normName = normalizeText(name);
    if (id && driversById.has(id)) return;
    if (normName && normName.length >= 3 && driverIdByName.has(normName)) {
      // If existing driver has placeholder name and candidate has full name, enrich
      const existingId = driverIdByName.get(normName)!;
      const existing = driversById.get(existingId);
      if (existing && !existing.cpf && rawDriver.cpf) {
        driversById.set(existingId, { ...rawDriver, ...existing, cpf: existing.cpf || rawDriver.cpf });
      }
      return;
    }
    const finalId = id || `drv_${normName}`;
    driversById.set(finalId, { ...rawDriver, id: finalId });
    if (normName && normName.length >= 3) {
      driverIdByName.set(normName, finalId);
    }
  };

  (Array.isArray(primary.drivers) ? primary.drivers : []).forEach(ingestDriver);
  (Array.isArray(backup.drivers) ? backup.drivers : []).forEach(ingestDriver);
  (Array.isArray(retro.drivers) ? retro.drivers : []).forEach(ingestDriver);
  (Array.isArray(retro.newDrivers) ? retro.newDrivers : []).forEach(ingestDriver);

  const mergedDrivers = Array.from(driversById.values());

  // 5. Users: keep real users only, prefer primary IDs, deduplicate by username
  const usersByUsername = new Map<string, User>();
  const ingestUser = (rawUser: any) => {
    if (!rawUser || isMockOrTestUser(rawUser)) return;
    const usernameKey = String(rawUser.username || rawUser.id || '').trim().toLowerCase();
    if (!usernameKey) return;
    if (!usersByUsername.has(usernameKey)) {
      usersByUsername.set(usernameKey, rawUser);
    }
  };
  (Array.isArray(primary.users) ? primary.users : []).forEach(ingestUser);
  (Array.isArray(backup.users) ? backup.users : []).forEach(ingestUser);
  const mergedUsers = Array.from(usersByUsername.values());

  // 6. Auxiliary collections merged additively by unique key
  const mergeArrayByKey = <T extends Record<string, any>>(
    primaryArr: T[] | undefined,
    secondaryArr: T[] | undefined,
    getKey: (item: T) => string
  ): T[] => {
    const map = new Map<string, T>();
    (Array.isArray(primaryArr) ? primaryArr : []).forEach(item => {
      if (!item) return;
      const k = getKey(item);
      if (k && !map.has(k)) map.set(k, item);
    });
    (Array.isArray(secondaryArr) ? secondaryArr : []).forEach(item => {
      if (!item) return;
      const k = getKey(item);
      if (k && !map.has(k)) map.set(k, item);
    });
    return Array.from(map.values());
  };

  const mergedVehicles = mergeArrayByKey(
    primary.vehicles,
    backup.vehicles,
    (v: any) => String(v.plate || v.id || '').trim().toUpperCase()
  );
  const mergedProducts = mergeArrayByKey(
    primary.products,
    backup.products,
    (p: any) => String(p.code || p.id || '').trim()
  );
  const mergedAssets = mergeArrayByKey(
    primary.activeAssets,
    backup.activeAssets,
    (a: any) => String(a.id || '').trim()
  );
  const mergedVales = mergeArrayByKey(
    primary.vales,
    backup.vales,
    (v: any) => String(v.id || '').trim()
  );
  const mergedEmpilhadores = mergeArrayByKey(
    primary.empilhadores,
    backup.empilhadores,
    (e: any) => String(e.id || e.matricula || e.name || '').trim().toUpperCase()
  );
  const mergedCarregamentos = mergeArrayByKey(
    primary.carregamentoProcesses || primary.carregamentos,
    backup.carregamentoProcesses || backup.carregamentos,
    (c: any) => String(c.id || c.processNumber || '').trim()
  );

  const db: Record<string, any> = {
    ...primary,
    users: mergedUsers,
    drivers: mergedDrivers,
    vehicles: mergedVehicles,
    products: mergedProducts,
    activeAssets: mergedAssets,
    audits: mergedAudits,
    returnForecasts: mergeArrayByKey(primary.returnForecasts, backup.returnForecasts, (f: any) => String(f.id || f.routeMap || '')),
    fiscalAlerts: mergedAlerts,
    importedRoutes: mergedRoutes,
    vales: mergedVales,
    photos: Array.isArray(primary.photos) ? primary.photos : [],
    customManual: typeof primary.customManual === 'string' && primary.customManual
      ? primary.customManual
      : (typeof backup.customManual === 'string' ? backup.customManual : ''),
    empilhadores: mergedEmpilhadores,
    carregamentoProcesses: mergedCarregamentos,
    controleSobras: mergeArrayByKey(primary.controleSobras, backup.controleSobras, (s: any) => String(s.id || '')),
    fiveSEntries: mergeArrayByKey(primary.fiveSEntries, backup.fiveSEntries, (e: any) => String(e.id || '')),
    safetyReports: mergeArrayByKey(primary.safetyReports, backup.safetyReports, (r: any) => String(r.id || '')),
    blitzEntries: mergeArrayByKey(primary.blitzEntries, backup.blitzEntries, (b: any) => String(b.id || '')),
    zeroBreakDeclarations: mergeArrayByKey(primary.zeroBreakDeclarations, backup.zeroBreakDeclarations, (z: any) => String(z.id || '')),
    auditLogs: mergeArrayByKey(primary.auditLogs || primary.audit_logs, backup.auditLogs || backup.audit_logs, (l: any) => String(l.id || ''))
  };

  return {
    db,
    stats: {
      audits: mergedAudits.length,
      importedRoutes: mergedRoutes.length,
      fiscalAlerts: mergedAlerts.length,
      drivers: mergedDrivers.length,
      users: mergedUsers.length,
      addedAudits: Math.max(0, mergedAudits.length - initialAuditsCount),
      addedRoutes: Math.max(0, mergedRoutes.length - initialRoutesCount),
      addedAlerts: Math.max(0, mergedAlerts.length - initialAlertsCount),
      addedDrivers: Math.max(0, mergedDrivers.length - initialDriversCount)
    }
  };
}

/**
 * Browser-side recovery fetcher: gathers Express `/api/db` + `/database_backup.json` + `/audits_retroativos_import.json`
 * and merges them safely with the provided current database state.
 */
export async function fetchAndMergeClientRecoverySources(currentDb: Record<string, any> = {}): Promise<{
  db: Record<string, any>;
  stats: MergedHistoricalStats;
}> {
  const safeFetchJson = async (url: string) => {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return null;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json') && !url.endsWith('.json')) return null;
      return await res.json();
    } catch {
      return null;
    }
  };

  const [serverRes, backupRes, retroRes] = await Promise.all([
    safeFetchJson('/api/db'),
    safeFetchJson('/database_backup.json'),
    safeFetchJson('/audits_retroativos_import.json')
  ]);

  const serverDb = serverRes?.success && serverRes?.db ? serverRes.db : serverRes?.db || null;
  // Combine current live state with serverDb first (current live records win)
  const firstPass = mergeHistoricalDbDatasets(currentDb, serverDb, undefined);
  return mergeHistoricalDbDatasets(firstPass.db, backupRes, retroRes);
}

/**
 * Concurrency-safe non-regressive merge for live incremental updates (`POST /api/db` and offline replay).
 * Ensures one collaborator saving an audit or Liga entry never overwrites concurrent saves from another device.
 */
export function mergeIncrementalDbUpdate(
  currentRaw: Record<string, any> = {},
  incomingRaw: Record<string, any> = {}
): Record<string, any> {
  if (!incomingRaw || typeof incomingRaw !== 'object') {
    return currentRaw || {};
  }
  if (incomingRaw._explicitlyReset === true) {
    return { ...incomingRaw };
  }

  const nextDb: Record<string, any> = {
    ...currentRaw,
    ...incomingRaw
  };
  delete nextDb._explicitlyReset;

  const isAuditClosedLike = (a: any): boolean => {
    if (!a) return false;
    const fin =
      a.status === 'finalizado_ok' ||
      a.status === 'finalizado_divergente' ||
      a.pdfDownloaded === true ||
      a.surplusFlowStatus === 'BAIXADO';
    return fin && !a.reopeningRequested && !a.reopened;
  };

  // 1. Audits: merge non-regressively (incoming updates matching IDs cleanly unless regressive, and keeps other devices' unabsorbed audits)
  if (Array.isArray(incomingRaw.audits)) {
    const existingList: AuditSession[] = Array.isArray(currentRaw.audits) ? currentRaw.audits : [];
    const incomingList: AuditSession[] = incomingRaw.audits.filter(Boolean);

    // Track maps unified inside incoming audits so superseded single-map open drafts aren't resurrected
    const supersededMapDates = new Set<string>();
    const incomingById = new Map<string, AuditSession>();
    incomingList.forEach((inc) => {
      if (!inc || !inc.id) return;
      incomingById.set(inc.id, inc);
      const uMaps = Array.isArray(inc.unifiedMaps) ? inc.unifiedMaps : [];
      if (uMaps.length > 1) {
        const dKey = getAuditDateKey(inc);
        uMaps.forEach((m) => {
          const nm = normalizeMapCode(m).toUpperCase();
          if (nm) supersededMapDates.add(`${nm}_${dKey}`);
        });
      }
    });

    const existingById = new Map<string, AuditSession>();
    existingList.forEach((ex) => {
      if (ex && ex.id) existingById.set(ex.id, ex);
    });

    const resultMap = new Map<string, AuditSession>();

    incomingList.forEach((inc) => {
      if (!inc || !inc.id) return;
      const ex = existingById.get(inc.id);
      if (!ex) {
        resultMap.set(inc.id, inc);
        return;
      }

      // Never downgrade real audit to estimated audit
      if (!ex.isEstimated && inc.isEstimated) {
        resultMap.set(inc.id, ex);
        return;
      }

      // Prevent regressive finalized -> open overwrite unless reopening/reopened is explicitly newer
      if (isAuditClosedLike(ex) && !isAuditClosedLike(inc)) {
        const reopenTs = inc.reopened
          ? (inc.reopenedAt || inc.updatedAt || inc.reopeningRequestDate || '')
          : (inc.reopeningRequestDate || inc.updatedAt || inc.reopenedAt || '');
        const closeTs = ex.closedAt || ex.endTime || ex.updatedAt || '';
        if (!((inc.reopeningRequested || inc.reopened) && (!closeTs || !reopenTs || reopenTs >= closeTs))) {
          resultMap.set(inc.id, ex);
          return;
        }
      }

      const exUpdated = ex.updatedAt || ex.endTime || ex.startTime || '';
      const incUpdated = inc.updatedAt || inc.endTime || inc.startTime || '';
      const exScore = getAuditScoreForMerge(ex);
      const incScore = getAuditScoreForMerge(inc);

      const exReqCount = getRecountRequestCount(ex);
      const incReqCount = getRecountRequestCount(inc);
      const exFinCount = getRecountFinishedCount(ex);
      const incFinCount = getRecountFinishedCount(inc);

      // Recount lifecycle precedence (immune to mobile/PC clock skew!)
      // 1. Incoming carries a strictly newer Fiscal recount request -> ALWAYS accept
      if (incReqCount > exReqCount && !isAuditClosedLike(ex)) {
        resultMap.set(inc.id, inc);
        return;
      }
      // 2. Existing carries a strictly newer Fiscal recount request -> NEVER let an older copy overwrite it
      if (exReqCount > incReqCount && !isAuditClosedLike(inc)) {
        resultMap.set(inc.id, ex);
        return;
      }
      // 3. Same recount cycle: Conferente completed recount -> ALWAYS accept even if phone clock is behind Fiscal PC
      if (incReqCount === exReqCount && incFinCount > exFinCount) {
        resultMap.set(inc.id, inc);
        return;
      }
      // 4. Same recount cycle: do NOT let a stale reconferencia overwrite an already completed recount
      if (incReqCount === exReqCount && exFinCount > incFinCount && inc.status === 'reconferencia') {
        resultMap.set(inc.id, ex);
        return;
      }
      // 5. Never let a stale 1st-conference retry overwrite an active reconferencia
      if (ex.status === 'reconferencia' && inc.status === 'conferido_fisico' && !inc.reopened && !inc.reopeningRequested) {
        resultMap.set(inc.id, ex);
        return;
      }
      // 6. Legacy fallback: explicit reconferencia request from conferido_fisico without recountCount increment
      if (
        (ex.status === 'conferido_fisico' || ex.status === 'recontagem_finalizada') &&
        inc.status === 'reconferencia' &&
        (incReqCount > exReqCount || (inc.history?.length || 0) > (ex.history?.length || 0) || (incUpdated && exUpdated && incUpdated >= exUpdated))
      ) {
        resultMap.set(inc.id, inc);
        return;
      }

      const exIsSubmitted = ex.status === 'conferido_fisico' || ex.status === 'recontagem_finalizada';
      const incIsPlainOpenDraft = inc.status === 'em_aberto';
      // Never let a stale em_aberto draft overwrite an already-submitted physical conference unless explicitly reopened
      if (exIsSubmitted && incIsPlainOpenDraft && !inc.reopened && !inc.reopeningRequested) {
        resultMap.set(inc.id, ex);
        return;
      }

      // Always accept higher workflow stage (e.g. em_aberto -> conferido_fisico) even if mobile clock is slightly behind
      if (incScore > exScore) {
        resultMap.set(inc.id, inc);
        return;
      }

      // Prefer incoming when same or newer timestamp; keep existing only if incoming is demonstrably stale
      if (exUpdated && incUpdated && incUpdated < exUpdated && incScore <= exScore && !inc.reopened && !inc.reopeningRequested) {
        resultMap.set(inc.id, ex);
      } else {
        resultMap.set(inc.id, inc);
      }
    });

    // Preserve concurrent audits created/updated on other devices unless absorbed by unification or stale estimated copy
    existingList.forEach((ex) => {
      if (!ex || !ex.id || resultMap.has(ex.id)) return;
      const exNorm = normalizeMapCode(ex.routeMap || '').toUpperCase();
      const exDateKey = getAuditDateKey(ex);
      if (exNorm && supersededMapDates.has(`${exNorm}_${exDateKey}`) && (ex.status === 'em_aberto' || ex.status === 'reconferencia')) {
        return;
      }
      resultMap.set(ex.id, ex);
    });

    nextDb.audits = Array.from(resultMap.values());
  }

  // 2. ImportedRoutes: merge by routeMap_routeDate, respecting explicit deletions and newer updatedAt changes
  const deletedRouteIds = Array.isArray(incomingRaw._deletedRouteIds) ? new Set(incomingRaw._deletedRouteIds.map((v: any) => String(v || '').trim())) : null;
  const deletedRouteKeys = Array.isArray(incomingRaw._deletedRouteKeys) ? new Set(incomingRaw._deletedRouteKeys.map((v: any) => String(v || '').trim().toUpperCase())) : null;
  delete nextDb._deletedRouteIds;
  delete nextDb._deletedRouteKeys;

  if (Array.isArray(incomingRaw.importedRoutes)) {
    const existingRoutes: ImportedRoute[] = Array.isArray(currentRaw.importedRoutes) ? currentRaw.importedRoutes : [];
    const incomingRoutes: ImportedRoute[] = incomingRaw.importedRoutes.filter(Boolean);
    const routeMapByKey = new Map<string, ImportedRoute>();

    const getRouteKey = (r: ImportedRoute) => `${normalizeMapCode(r.routeMap || '').toUpperCase()}_${String(r.routeDate || '').slice(0, 10)}`;

    existingRoutes.forEach((r) => {
      const k = getRouteKey(r);
      if (k === '_') return;
      if (deletedRouteIds && r.id && deletedRouteIds.has(String(r.id).trim())) return;
      if (deletedRouteKeys && deletedRouteKeys.has(k.toUpperCase())) return;
      routeMapByKey.set(k, r);
    });

    incomingRoutes.forEach((inc) => {
      const k = getRouteKey(inc);
      if (k === '_') return;
      const ex = routeMapByKey.get(k);
      if (!ex) {
        routeMapByKey.set(k, inc);
        return;
      }
      const exRank = getRouteStatusRank(ex.status);
      const incRank = getRouteStatusRank(inc.status);
      const exUp = ex.updatedAt || ex.importedAt || '';
      const incUp = inc.updatedAt || inc.importedAt || '';
      if (incRank > exRank || (incUp && exUp && incUp > exUp) || (incRank === exRank && (!exUp || incUp >= exUp))) {
        const keepExistingPernoite = ex.isPernoite === true && inc.isPernoite === undefined;
        routeMapByKey.set(k, {
          ...ex,
          ...inc,
          isPernoite: keepExistingPernoite ? true : inc.isPernoite,
          isBlitz: keepExistingPernoite ? false : inc.isBlitz,
          descarregamentoStatus: keepExistingPernoite && ex.descarregamentoStatus === 'PERNOITE'
            ? 'PERNOITE'
            : (inc.descarregamentoStatus ?? ex.descarregamentoStatus),
          // Keep higher status unless incoming explicitly carries a newer timestamp for the transition
          status: incRank >= exRank || (incUp && exUp && incUp > exUp) ? inc.status : ex.status
        });
      }
    });

    nextDb.importedRoutes = Array.from(routeMapByKey.values());
  } else if (deletedRouteIds || deletedRouteKeys) {
    const existingRoutes: ImportedRoute[] = Array.isArray(currentRaw.importedRoutes) ? currentRaw.importedRoutes : [];
    nextDb.importedRoutes = existingRoutes.filter((r) => {
      if (!r) return false;
      const k = `${normalizeMapCode(r.routeMap || '').toUpperCase()}_${String(r.routeDate || '').slice(0, 10)}`.toUpperCase();
      if (deletedRouteIds && r.id && deletedRouteIds.has(String(r.id).trim())) return false;
      if (deletedRouteKeys && deletedRouteKeys.has(k)) return false;
      return true;
    });
  }

  // Keep non-closed importedRoute statuses aligned with authoritative merged audits (fixes reconferir <-> em_analise drift under clock skew)
  if (Array.isArray(nextDb.importedRoutes) && Array.isArray(nextDb.audits)) {
    const reconMapDates = new Set<string>();
    const reconMapsNoDate = new Set<string>();
    const submittedMapDates = new Set<string>();
    const submittedMapsNoDate = new Set<string>();

    nextDb.audits.forEach((a: AuditSession) => {
      if (!a || isAuditClosedLike(a) || a.reopeningRequested) return;
      const d = getAuditDateKey(a);
      const codes = new Set<string>();
      const mainNorm = normalizeMapCode(a.routeMap || '').toUpperCase();
      if (mainNorm) codes.add(mainNorm);
      (a.unifiedMaps || []).forEach(m => {
        const nm = normalizeMapCode(m).toUpperCase();
        if (nm) codes.add(nm);
      });
      if (a.status === 'reconferencia') {
        codes.forEach(c => {
          if (d) reconMapDates.add(`${c}_${d}`);
          else reconMapsNoDate.add(c);
        });
      } else if (a.status === 'conferido_fisico' || a.status === 'recontagem_finalizada') {
        codes.forEach(c => {
          if (d) submittedMapDates.add(`${c}_${d}`);
          else submittedMapsNoDate.add(c);
        });
      }
    });

    nextDb.importedRoutes = nextDb.importedRoutes.map((r: ImportedRoute) => {
      if (!r || r.status === 'fechado') return r;
      const code = normalizeMapCode(r.routeMap || '').toUpperCase();
      if (!code) return r;
      const rDate = String(r.routeDate || '').slice(0, 10);
      const isRecon = (rDate && reconMapDates.has(`${code}_${rDate}`)) || (!rDate && reconMapsNoDate.has(code));
      if (isRecon && r.status !== 'reconferir') {
        return { ...r, status: 'reconferir' as const };
      }
      const isSubmitted = !isRecon && ((rDate && submittedMapDates.has(`${code}_${rDate}`)) || (!rDate && submittedMapsNoDate.has(code)));
      if (isSubmitted && r.status === 'reconferir') {
        return { ...r, status: 'em_analise' as const };
      }
      return r;
    });
  }

  // 3. Collaborative productivity & alert arrays: union by id (incoming overrides matching id, preserves other collaborators' items)
  const collaborativeKeys = [
    'fiscalAlerts',
    'vales',
    'carregamentoProcesses',
    'controleSobras',
    'fiveSEntries',
    'safetyReports',
    'blitzEntries',
    'zeroBreakDeclarations',
    'returnForecasts',
    'auditLogs'
  ];

  collaborativeKeys.forEach((key) => {
    const incomingArr = incomingRaw[key];
    if (!Array.isArray(incomingArr)) return;
    const existingArr = Array.isArray(currentRaw[key]) ? currentRaw[key] : [];
    const byId = new Map<string, any>();

    existingArr.forEach((item: any) => {
      if (!item) return;
      const id = String(item.id || item.processNumber || item.routeMap || '').trim();
      if (id) byId.set(id, item);
    });
    incomingArr.forEach((item: any) => {
      if (!item) return;
      const id = String(item.id || item.processNumber || item.routeMap || '').trim();
      if (id) byId.set(id, item);
    });

    nextDb[key] = Array.from(byId.values());
  });

  if (Array.isArray(incomingRaw.carregamentos) && !Array.isArray(incomingRaw.carregamentoProcesses)) {
    const mergedCarreg = mergeIncrementalDbUpdate(
      { carregamentoProcesses: currentRaw.carregamentoProcesses || currentRaw.carregamentos || [] },
      { carregamentoProcesses: incomingRaw.carregamentos }
    );
    nextDb.carregamentoProcesses = mergedCarreg.carregamentoProcesses;
    delete nextDb.carregamentos;
  }

  return nextDb;
}
