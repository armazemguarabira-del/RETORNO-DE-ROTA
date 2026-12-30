var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// server.ts
var import_express = __toESM(require("express"), 1);
var import_path = __toESM(require("path"), 1);
var import_fs = __toESM(require("fs"), 1);
var import_vite = require("vite");
var import_genai = require("@google/genai");

// src/types.ts
var normalizeMapCode = (mapCode) => {
  if (mapCode === void 0 || mapCode === null) return "";
  const str = String(mapCode).trim();
  if (!str) return "";
  if (str.includes("+")) {
    return str.split("+").map((part) => normalizeMapCode(part)).filter(Boolean).join(" + ");
  }
  const clean = str.trim();
  const stripped = clean.replace(/^0+/, "");
  return stripped.length > 0 ? stripped : clean.match(/^0+$/) ? "0" : clean;
};

// src/utils/retroactiveRecovery.ts
function isMockOrTestUser(u) {
  if (!u) return true;
  const id = String(u.id || "").trim().toLowerCase();
  const username = String(u.username || "").trim().toLowerCase();
  const name = String(u.name || "").trim().toLowerCase();
  return id.startsWith("mock_") || id.startsWith("fake_") || id.startsWith("test_") || id === "usr_1" || id === "usr_2" || id === "usr_3" || id === "usr_4" || id === "usr_5" || id === "c1" || id === "e1" || id === "a1" || username === "conferente1" || username === "auxiliar1" || username === "gestor1" || username === "motorista1" || username === "monitor1" || username === "user1" || username === "user2" || name.includes("mock") || name.includes("fict\xEDcio") || name.includes("ficticio") || name.includes("teste 1");
}
function normalizeText(value) {
  return String(value || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}
function getAuditDateKey(a) {
  const raw = a.arrivalDate || a.routeDate || a.endTime || a.startTime || "";
  return String(raw).slice(0, 10);
}
function getRecountRequestCount(a) {
  const explicit = typeof a.recountCount === "number" && !isNaN(a.recountCount) ? a.recountCount : 0;
  const fromHistory = Array.isArray(a.history) ? a.history.filter((h) => {
    const act = String(h?.action || "").toLowerCase();
    return act.includes("reconfer\xEAncia solicitada") || act.includes("reconferencia solicitada") || act.includes("recontagem solicitada");
  }).length : 0;
  return Math.max(explicit, fromHistory);
}
function getRecountFinishedCount(a) {
  if (!Array.isArray(a.history)) return 0;
  return a.history.filter((h) => {
    const act = String(h?.action || "").toLowerCase();
    return act.includes("reconfer\xEAncia f\xEDsica finalizada") || act.includes("reconferencia fisica finalizada") || act.includes("recontagem f\xEDsica finalizada") || act.includes("recontagem fisica finalizada");
  }).length;
}
function getAuditScoreForMerge(a) {
  let score = 0;
  if (!a.isEstimated) score += 100;
  switch (String(a.status || "")) {
    case "finalizado_ok":
    case "finalizado_divergente":
      score += 40;
      break;
    case "recontagem_finalizada":
    case "sobra_alinhada":
    case "conferido_fisico":
      score += 30;
      break;
    case "recontagem_solicitada":
    case "reconferencia":
    case "em_aberto":
      score += 20;
      break;
    default:
      score += 10;
      break;
  }
  score += Array.isArray(a.items) ? Math.min(a.items.length, 20) : 0;
  score += Array.isArray(a.refugos) ? Math.min(a.refugos.length, 10) : 0;
  return score;
}
function getRouteStatusRank(status) {
  switch (status) {
    case "fechado":
      return 4;
    case "em_analise":
    case "reconferir":
      return 3;
    case "conferindo":
      return 2;
    case "pendente":
    default:
      return 1;
  }
}
function extractCollections(raw) {
  if (!raw || typeof raw !== "object") return {};
  if (raw.db && typeof raw.db === "object") return raw.db;
  if (raw.collections && typeof raw.collections === "object") {
    return {
      ...raw.collections,
      drivers: raw.collections.drivers || raw.newDrivers || [],
      newDrivers: raw.newDrivers || []
    };
  }
  return raw;
}
function mergeHistoricalDbDatasets(primaryRaw, backupRaw, retroRaw) {
  const primary = extractCollections(primaryRaw);
  const backup = extractCollections(backupRaw);
  const retro = extractCollections(retroRaw);
  const initialAuditsCount = Array.isArray(primary.audits) ? primary.audits.length : 0;
  const initialRoutesCount = Array.isArray(primary.importedRoutes) ? primary.importedRoutes.length : 0;
  const initialAlertsCount = Array.isArray(primary.fiscalAlerts) ? primary.fiscalAlerts.length : 0;
  const initialDriversCount = Array.isArray(primary.drivers) ? primary.drivers.length : 0;
  const auditsById = /* @__PURE__ */ new Map();
  const auditIdByMapDate = /* @__PURE__ */ new Map();
  const ingestAudit = (rawAudit) => {
    if (!rawAudit || typeof rawAudit !== "object") return;
    const normMap = normalizeMapCode(rawAudit.routeMap || "");
    const id = String(rawAudit.id || `aud_${normMap}_${getAuditDateKey(rawAudit)}`).trim();
    if (!id) return;
    const normalizedAudit = {
      ...rawAudit,
      id,
      routeMap: normMap || rawAudit.routeMap || "",
      items: Array.isArray(rawAudit.items) ? rawAudit.items : [],
      assets: Array.isArray(rawAudit.assets) ? rawAudit.assets : [],
      history: Array.isArray(rawAudit.history) ? rawAudit.history : [],
      unifiedMaps: Array.isArray(rawAudit.unifiedMaps) ? rawAudit.unifiedMaps.map(normalizeMapCode) : [],
      refugos: Array.isArray(rawAudit.refugos) ? rawAudit.refugos : void 0
    };
    const existingById = auditsById.get(id);
    if (existingById) {
      if (!existingById.isEstimated && normalizedAudit.isEstimated) return;
      const exReq = getRecountRequestCount(existingById);
      const normReq = getRecountRequestCount(normalizedAudit);
      if (normReq > exReq && existingById.status !== "finalizado_ok" && existingById.status !== "finalizado_divergente") {
        auditsById.set(id, normalizedAudit);
        return;
      }
      if (getAuditScoreForMerge(normalizedAudit) > getAuditScoreForMerge(existingById)) {
        auditsById.set(id, normalizedAudit);
      }
      return;
    }
    const mapDateKey = normMap && getAuditDateKey(normalizedAudit) ? `${normMap.toUpperCase()}_${getAuditDateKey(normalizedAudit)}` : "";
    if (mapDateKey && auditIdByMapDate.has(mapDateKey)) {
      const existingId = auditIdByMapDate.get(mapDateKey);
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
  (Array.isArray(primary.audits) ? primary.audits : []).forEach(ingestAudit);
  (Array.isArray(backup.audits) ? backup.audits : []).forEach(ingestAudit);
  (Array.isArray(retro.audits) ? retro.audits : []).forEach(ingestAudit);
  const mergedAudits = Array.from(auditsById.values());
  const routesByKey = /* @__PURE__ */ new Map();
  const ingestRoute = (rawRoute) => {
    if (!rawRoute || typeof rawRoute !== "object") return;
    const normMap = normalizeMapCode(rawRoute.routeMap || "");
    if (!normMap) return;
    const routeDate = String(rawRoute.routeDate || "").slice(0, 10);
    const key = `${normMap.toUpperCase()}_${routeDate}`;
    const candidate = {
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
        ...candidateRank > existingRank ? candidate : existing,
        isBlitz: Boolean(existing.isBlitz || candidate.isBlitz),
        isPernoite: Boolean(existing.isPernoite || candidate.isPernoite)
      });
    }
  };
  (Array.isArray(primary.importedRoutes) ? primary.importedRoutes : []).forEach(ingestRoute);
  (Array.isArray(backup.importedRoutes) ? backup.importedRoutes : []).forEach(ingestRoute);
  const mergedRoutes = Array.from(routesByKey.values());
  const alertsById = /* @__PURE__ */ new Map();
  const ingestAlert = (rawAlert) => {
    if (!rawAlert || typeof rawAlert !== "object") return;
    const id = String(rawAlert.id || "").trim();
    if (!id) return;
    if (!alertsById.has(id)) {
      alertsById.set(id, rawAlert);
    }
  };
  (Array.isArray(primary.fiscalAlerts) ? primary.fiscalAlerts : []).forEach(ingestAlert);
  (Array.isArray(backup.fiscalAlerts) ? backup.fiscalAlerts : []).forEach(ingestAlert);
  const mergedAlerts = Array.from(alertsById.values());
  const driversById = /* @__PURE__ */ new Map();
  const driverIdByName = /* @__PURE__ */ new Map();
  const ingestDriver = (rawDriver) => {
    if (!rawDriver || typeof rawDriver !== "object") return;
    const id = String(rawDriver.id || "").trim();
    const name = String(rawDriver.name || "").trim();
    if (!id && !name) return;
    const normName = normalizeText(name);
    if (id && driversById.has(id)) return;
    if (normName && normName.length >= 3 && driverIdByName.has(normName)) {
      const existingId = driverIdByName.get(normName);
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
  const usersByUsername = /* @__PURE__ */ new Map();
  const ingestUser = (rawUser) => {
    if (!rawUser || isMockOrTestUser(rawUser)) return;
    const usernameKey = String(rawUser.username || rawUser.id || "").trim().toLowerCase();
    if (!usernameKey) return;
    if (!usersByUsername.has(usernameKey)) {
      usersByUsername.set(usernameKey, rawUser);
    }
  };
  (Array.isArray(primary.users) ? primary.users : []).forEach(ingestUser);
  (Array.isArray(backup.users) ? backup.users : []).forEach(ingestUser);
  const mergedUsers = Array.from(usersByUsername.values());
  const mergeArrayByKey = (primaryArr, secondaryArr, getKey) => {
    const map = /* @__PURE__ */ new Map();
    (Array.isArray(primaryArr) ? primaryArr : []).forEach((item) => {
      if (!item) return;
      const k = getKey(item);
      if (k && !map.has(k)) map.set(k, item);
    });
    (Array.isArray(secondaryArr) ? secondaryArr : []).forEach((item) => {
      if (!item) return;
      const k = getKey(item);
      if (k && !map.has(k)) map.set(k, item);
    });
    return Array.from(map.values());
  };
  const mergedVehicles = mergeArrayByKey(
    primary.vehicles,
    backup.vehicles,
    (v) => String(v.plate || v.id || "").trim().toUpperCase()
  );
  const mergedProducts = mergeArrayByKey(
    primary.products,
    backup.products,
    (p) => String(p.code || p.id || "").trim()
  );
  const mergedAssets = mergeArrayByKey(
    primary.activeAssets,
    backup.activeAssets,
    (a) => String(a.id || "").trim()
  );
  const mergedVales = mergeArrayByKey(
    primary.vales,
    backup.vales,
    (v) => String(v.id || "").trim()
  );
  const mergedEmpilhadores = mergeArrayByKey(
    primary.empilhadores,
    backup.empilhadores,
    (e) => String(e.id || e.matricula || e.name || "").trim().toUpperCase()
  );
  const mergedCarregamentos = mergeArrayByKey(
    primary.carregamentoProcesses || primary.carregamentos,
    backup.carregamentoProcesses || backup.carregamentos,
    (c) => String(c.id || c.processNumber || "").trim()
  );
  const db = {
    ...primary,
    users: mergedUsers,
    drivers: mergedDrivers,
    vehicles: mergedVehicles,
    products: mergedProducts,
    activeAssets: mergedAssets,
    audits: mergedAudits,
    returnForecasts: mergeArrayByKey(primary.returnForecasts, backup.returnForecasts, (f) => String(f.id || f.routeMap || "")),
    fiscalAlerts: mergedAlerts,
    importedRoutes: mergedRoutes,
    vales: mergedVales,
    photos: Array.isArray(primary.photos) ? primary.photos : [],
    customManual: typeof primary.customManual === "string" && primary.customManual ? primary.customManual : typeof backup.customManual === "string" ? backup.customManual : "",
    empilhadores: mergedEmpilhadores,
    carregamentoProcesses: mergedCarregamentos,
    controleSobras: mergeArrayByKey(primary.controleSobras, backup.controleSobras, (s) => String(s.id || "")),
    fiveSEntries: mergeArrayByKey(primary.fiveSEntries, backup.fiveSEntries, (e) => String(e.id || "")),
    safetyReports: mergeArrayByKey(primary.safetyReports, backup.safetyReports, (r) => String(r.id || "")),
    blitzEntries: mergeArrayByKey(primary.blitzEntries, backup.blitzEntries, (b) => String(b.id || "")),
    zeroBreakDeclarations: mergeArrayByKey(primary.zeroBreakDeclarations, backup.zeroBreakDeclarations, (z) => String(z.id || "")),
    auditLogs: mergeArrayByKey(primary.auditLogs || primary.audit_logs, backup.auditLogs || backup.audit_logs, (l) => String(l.id || ""))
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
function mergeIncrementalDbUpdate(currentRaw = {}, incomingRaw = {}) {
  if (!incomingRaw || typeof incomingRaw !== "object") {
    return currentRaw || {};
  }
  if (incomingRaw._explicitlyReset === true) {
    return { ...incomingRaw };
  }
  const nextDb = {
    ...currentRaw,
    ...incomingRaw
  };
  delete nextDb._explicitlyReset;
  const isAuditClosedLike = (a) => {
    if (!a) return false;
    const fin = a.status === "finalizado_ok" || a.status === "finalizado_divergente" || a.pdfDownloaded === true || a.surplusFlowStatus === "BAIXADO";
    return fin && !a.reopeningRequested && !a.reopened;
  };
  if (Array.isArray(incomingRaw.audits)) {
    const existingList = Array.isArray(currentRaw.audits) ? currentRaw.audits : [];
    const incomingList = incomingRaw.audits.filter(Boolean);
    const supersededMapDates = /* @__PURE__ */ new Set();
    const incomingById = /* @__PURE__ */ new Map();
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
    const existingById = /* @__PURE__ */ new Map();
    existingList.forEach((ex) => {
      if (ex && ex.id) existingById.set(ex.id, ex);
    });
    const resultMap = /* @__PURE__ */ new Map();
    incomingList.forEach((inc) => {
      if (!inc || !inc.id) return;
      const ex = existingById.get(inc.id);
      if (!ex) {
        resultMap.set(inc.id, inc);
        return;
      }
      if (!ex.isEstimated && inc.isEstimated) {
        resultMap.set(inc.id, ex);
        return;
      }
      if (isAuditClosedLike(ex) && !isAuditClosedLike(inc)) {
        const reopenTs = inc.reopened ? inc.reopenedAt || inc.updatedAt || inc.reopeningRequestDate || "" : inc.reopeningRequestDate || inc.updatedAt || inc.reopenedAt || "";
        const closeTs = ex.closedAt || ex.endTime || ex.updatedAt || "";
        if (!((inc.reopeningRequested || inc.reopened) && (!closeTs || !reopenTs || reopenTs >= closeTs))) {
          resultMap.set(inc.id, ex);
          return;
        }
      }
      const exUpdated = ex.updatedAt || ex.endTime || ex.startTime || "";
      const incUpdated = inc.updatedAt || inc.endTime || inc.startTime || "";
      const exScore = getAuditScoreForMerge(ex);
      const incScore = getAuditScoreForMerge(inc);
      const exReqCount = getRecountRequestCount(ex);
      const incReqCount = getRecountRequestCount(inc);
      const exFinCount = getRecountFinishedCount(ex);
      const incFinCount = getRecountFinishedCount(inc);
      if (incReqCount > exReqCount && !isAuditClosedLike(ex)) {
        resultMap.set(inc.id, inc);
        return;
      }
      if (exReqCount > incReqCount && !isAuditClosedLike(inc)) {
        resultMap.set(inc.id, ex);
        return;
      }
      if (incReqCount === exReqCount && incFinCount > exFinCount) {
        resultMap.set(inc.id, inc);
        return;
      }
      if (incReqCount === exReqCount && exFinCount > incFinCount && inc.status === "reconferencia") {
        resultMap.set(inc.id, ex);
        return;
      }
      if (ex.status === "reconferencia" && inc.status === "conferido_fisico" && !inc.reopened && !inc.reopeningRequested) {
        resultMap.set(inc.id, ex);
        return;
      }
      if ((ex.status === "conferido_fisico" || ex.status === "recontagem_finalizada") && inc.status === "reconferencia" && (incReqCount > exReqCount || (inc.history?.length || 0) > (ex.history?.length || 0) || incUpdated && exUpdated && incUpdated >= exUpdated)) {
        resultMap.set(inc.id, inc);
        return;
      }
      const exIsSubmitted = ex.status === "conferido_fisico" || ex.status === "recontagem_finalizada";
      const incIsPlainOpenDraft = inc.status === "em_aberto";
      if (exIsSubmitted && incIsPlainOpenDraft && !inc.reopened && !inc.reopeningRequested) {
        resultMap.set(inc.id, ex);
        return;
      }
      if (incScore > exScore) {
        resultMap.set(inc.id, inc);
        return;
      }
      if (exUpdated && incUpdated && incUpdated < exUpdated && incScore <= exScore && !inc.reopened && !inc.reopeningRequested) {
        resultMap.set(inc.id, ex);
      } else {
        resultMap.set(inc.id, inc);
      }
    });
    existingList.forEach((ex) => {
      if (!ex || !ex.id || resultMap.has(ex.id)) return;
      const exNorm = normalizeMapCode(ex.routeMap || "").toUpperCase();
      const exDateKey = getAuditDateKey(ex);
      if (exNorm && supersededMapDates.has(`${exNorm}_${exDateKey}`) && (ex.status === "em_aberto" || ex.status === "reconferencia")) {
        return;
      }
      resultMap.set(ex.id, ex);
    });
    nextDb.audits = Array.from(resultMap.values());
  }
  const deletedRouteIds = Array.isArray(incomingRaw._deletedRouteIds) ? new Set(incomingRaw._deletedRouteIds.map((v) => String(v || "").trim())) : null;
  const deletedRouteKeys = Array.isArray(incomingRaw._deletedRouteKeys) ? new Set(incomingRaw._deletedRouteKeys.map((v) => String(v || "").trim().toUpperCase())) : null;
  delete nextDb._deletedRouteIds;
  delete nextDb._deletedRouteKeys;
  if (Array.isArray(incomingRaw.importedRoutes)) {
    const existingRoutes = Array.isArray(currentRaw.importedRoutes) ? currentRaw.importedRoutes : [];
    const incomingRoutes = incomingRaw.importedRoutes.filter(Boolean);
    const routeMapByKey = /* @__PURE__ */ new Map();
    const getRouteKey = (r) => `${normalizeMapCode(r.routeMap || "").toUpperCase()}_${String(r.routeDate || "").slice(0, 10)}`;
    existingRoutes.forEach((r) => {
      const k = getRouteKey(r);
      if (k === "_") return;
      if (deletedRouteIds && r.id && deletedRouteIds.has(String(r.id).trim())) return;
      if (deletedRouteKeys && deletedRouteKeys.has(k.toUpperCase())) return;
      routeMapByKey.set(k, r);
    });
    incomingRoutes.forEach((inc) => {
      const k = getRouteKey(inc);
      if (k === "_") return;
      const ex = routeMapByKey.get(k);
      if (!ex) {
        routeMapByKey.set(k, inc);
        return;
      }
      const exRank = getRouteStatusRank(ex.status);
      const incRank = getRouteStatusRank(inc.status);
      const exUp = ex.updatedAt || ex.importedAt || "";
      const incUp = inc.updatedAt || inc.importedAt || "";
      if (incRank > exRank || incUp && exUp && incUp > exUp || incRank === exRank && (!exUp || incUp >= exUp)) {
        const keepExistingPernoite = ex.isPernoite === true && inc.isPernoite === void 0;
        routeMapByKey.set(k, {
          ...ex,
          ...inc,
          isPernoite: keepExistingPernoite ? true : inc.isPernoite,
          isBlitz: keepExistingPernoite ? false : inc.isBlitz,
          descarregamentoStatus: keepExistingPernoite && ex.descarregamentoStatus === "PERNOITE" ? "PERNOITE" : inc.descarregamentoStatus ?? ex.descarregamentoStatus,
          // Keep higher status unless incoming explicitly carries a newer timestamp for the transition
          status: incRank >= exRank || incUp && exUp && incUp > exUp ? inc.status : ex.status
        });
      }
    });
    nextDb.importedRoutes = Array.from(routeMapByKey.values());
  } else if (deletedRouteIds || deletedRouteKeys) {
    const existingRoutes = Array.isArray(currentRaw.importedRoutes) ? currentRaw.importedRoutes : [];
    nextDb.importedRoutes = existingRoutes.filter((r) => {
      if (!r) return false;
      const k = `${normalizeMapCode(r.routeMap || "").toUpperCase()}_${String(r.routeDate || "").slice(0, 10)}`.toUpperCase();
      if (deletedRouteIds && r.id && deletedRouteIds.has(String(r.id).trim())) return false;
      if (deletedRouteKeys && deletedRouteKeys.has(k)) return false;
      return true;
    });
  }
  if (Array.isArray(nextDb.importedRoutes) && Array.isArray(nextDb.audits)) {
    const reconMapDates = /* @__PURE__ */ new Set();
    const reconMapsNoDate = /* @__PURE__ */ new Set();
    const submittedMapDates = /* @__PURE__ */ new Set();
    const submittedMapsNoDate = /* @__PURE__ */ new Set();
    nextDb.audits.forEach((a) => {
      if (!a || isAuditClosedLike(a) || a.reopeningRequested) return;
      const d = getAuditDateKey(a);
      const codes = /* @__PURE__ */ new Set();
      const mainNorm = normalizeMapCode(a.routeMap || "").toUpperCase();
      if (mainNorm) codes.add(mainNorm);
      (a.unifiedMaps || []).forEach((m) => {
        const nm = normalizeMapCode(m).toUpperCase();
        if (nm) codes.add(nm);
      });
      if (a.status === "reconferencia") {
        codes.forEach((c) => {
          if (d) reconMapDates.add(`${c}_${d}`);
          else reconMapsNoDate.add(c);
        });
      } else if (a.status === "conferido_fisico" || a.status === "recontagem_finalizada") {
        codes.forEach((c) => {
          if (d) submittedMapDates.add(`${c}_${d}`);
          else submittedMapsNoDate.add(c);
        });
      }
    });
    nextDb.importedRoutes = nextDb.importedRoutes.map((r) => {
      if (!r || r.status === "fechado") return r;
      const code = normalizeMapCode(r.routeMap || "").toUpperCase();
      if (!code) return r;
      const rDate = String(r.routeDate || "").slice(0, 10);
      const isRecon = rDate && reconMapDates.has(`${code}_${rDate}`) || !rDate && reconMapsNoDate.has(code);
      if (isRecon && r.status !== "reconferir") {
        return { ...r, status: "reconferir" };
      }
      const isSubmitted = !isRecon && (rDate && submittedMapDates.has(`${code}_${rDate}`) || !rDate && submittedMapsNoDate.has(code));
      if (isSubmitted && r.status === "reconferir") {
        return { ...r, status: "em_analise" };
      }
      return r;
    });
  }
  const collaborativeKeys = [
    "fiscalAlerts",
    "vales",
    "carregamentoProcesses",
    "controleSobras",
    "fiveSEntries",
    "safetyReports",
    "blitzEntries",
    "zeroBreakDeclarations",
    "returnForecasts",
    "auditLogs"
  ];
  collaborativeKeys.forEach((key) => {
    const incomingArr = incomingRaw[key];
    if (!Array.isArray(incomingArr)) return;
    const existingArr = Array.isArray(currentRaw[key]) ? currentRaw[key] : [];
    const byId = /* @__PURE__ */ new Map();
    existingArr.forEach((item) => {
      if (!item) return;
      const id = String(item.id || item.processNumber || item.routeMap || "").trim();
      if (id) byId.set(id, item);
    });
    incomingArr.forEach((item) => {
      if (!item) return;
      const id = String(item.id || item.processNumber || item.routeMap || "").trim();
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

// server.ts
process.env.TZ = "America/Sao_Paulo";
var PORT = 3e3;
var DB_FILE = import_path.default.join(process.cwd(), "database.json");
var BACKUP_FILE = import_path.default.join(process.cwd(), "public", "database_backup.json");
var RETRO_FILE = import_path.default.join(process.cwd(), "public", "audits_retroativos_import.json");
var currentDb = {
  users: [],
  drivers: [],
  vehicles: [],
  products: [],
  activeAssets: [],
  audits: [],
  returnForecasts: [],
  fiscalAlerts: [],
  importedRoutes: [],
  vales: [],
  photos: [],
  customManual: "",
  empilhadores: [],
  carregamentoProcesses: [],
  controleSobras: [],
  fiveSEntries: [],
  safetyReports: [],
  blitzEntries: [],
  zeroBreakDeclarations: []
};
function readJsonIfExists(filePath) {
  try {
    if (import_fs.default.existsSync(filePath)) {
      const raw = import_fs.default.readFileSync(filePath, "utf-8").trim();
      return raw ? JSON.parse(raw) : null;
    }
  } catch (err) {
    console.warn(`[Database] Failed to parse ${filePath}:`, err);
  }
  return null;
}
function recoverHistoricalIntoCurrentDb(forceRecover = false) {
  if (!forceRecover && currentDb._explicitlyReset === true) {
    return null;
  }
  const backupRaw = readJsonIfExists(BACKUP_FILE);
  const retroRaw = readJsonIfExists(RETRO_FILE);
  if (!backupRaw && !retroRaw) return null;
  const { db, stats } = mergeHistoricalDbDatasets(currentDb, backupRaw, retroRaw);
  if (forceRecover || stats.addedAudits > 0 || stats.addedRoutes > 0 || stats.addedAlerts > 0 || stats.addedDrivers > 0) {
    const cleanMerged = { ...db };
    delete cleanMerged._explicitlyReset;
    currentDb = { ...currentDb, ...cleanMerged };
    saveDatabaseToFile();
    console.log(`[Database] Historical recovery consolidated: +${stats.addedAudits} audits, +${stats.addedRoutes} routes, +${stats.addedAlerts} alerts, +${stats.addedDrivers} drivers (total audits: ${stats.audits}).`);
    return stats;
  }
  return stats;
}
function loadDatabaseFromFile() {
  try {
    if (import_fs.default.existsSync(DB_FILE)) {
      const raw = import_fs.default.readFileSync(DB_FILE, "utf-8").trim();
      if (raw) {
        const parsed = JSON.parse(raw);
        currentDb = { ...currentDb, ...parsed };
        if (!currentDb.photos) currentDb.photos = [];
        console.log(`[Database] Loaded database from ${DB_FILE}`);
      } else {
        saveDatabaseToFile();
      }
    } else {
      saveDatabaseToFile();
    }
  } catch (err) {
    console.error("[Database] Failed to read database.json, reinitializing with default state:", err);
    saveDatabaseToFile();
  }
  if ((currentDb.audits || []).length < 10 && currentDb._explicitlyReset !== true) {
    recoverHistoricalIntoCurrentDb(false);
  }
}
function saveDatabaseToFile() {
  try {
    import_fs.default.writeFileSync(DB_FILE, JSON.stringify(currentDb, null, 2), "utf-8");
  } catch (err) {
    console.error("[Database] Failed to write database.json:", err);
  }
}
loadDatabaseFromFile();
var sseClients = /* @__PURE__ */ new Set();
function broadcastSSEUpdate(data) {
  const payload = `data: ${JSON.stringify(data)}

`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch (e) {
      sseClients.delete(res);
    }
  }
}
async function startServer() {
  const app = (0, import_express.default)();
  app.use(import_express.default.json({ limit: "50mb" }));
  app.use(import_express.default.urlencoded({ extended: true, limit: "50mb" }));
  app.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.setHeader("Surrogate-Control", "no-store");
    next();
  });
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", timestamp: (/* @__PURE__ */ new Date()).toISOString() });
  });
  const SERVER_BUILD_ID = (() => {
    try {
      const distIndex = import_path.default.join(process.cwd(), "dist", "index.html");
      if (import_fs.default.existsSync(distIndex)) {
        const stat = import_fs.default.statSync(distIndex);
        return `prod_${Math.floor(stat.mtimeMs).toString(36)}_${stat.size.toString(36)}`;
      }
    } catch {
    }
    return `dev_${Date.now().toString(36)}`;
  })();
  app.get("/api/version", (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.json({ version: SERVER_BUILD_ID, timestamp: (/* @__PURE__ */ new Date()).toISOString() });
  });
  app.get("/api/maps-live", (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    const cutoff = new Date(Date.now() - 3 * 24 * 60 * 60 * 1e3).toISOString().slice(0, 10);
    const allAudits = Array.isArray(currentDb?.audits) ? currentDb.audits : [];
    const activeAudits = allAudits.filter((a) => {
      if (!a) return false;
      if (a.status === "em_aberto" || a.status === "reconferencia" || a.status === "conferido_fisico" || a.status === "recontagem_finalizada" || a.reopened === true || a.reopeningRequested === true) {
        return true;
      }
      const d = String(a.routeDate || a.arrivalDate || a.endTime || a.startTime || "").slice(0, 10);
      return Boolean(d && d >= cutoff);
    });
    res.json({
      success: true,
      version: SERVER_BUILD_ID,
      serverTime: (/* @__PURE__ */ new Date()).toISOString(),
      _explicitlyReset: currentDb?._explicitlyReset === true,
      importedRoutes: Array.isArray(currentDb?.importedRoutes) ? currentDb.importedRoutes : [],
      returnForecasts: Array.isArray(currentDb?.returnForecasts) ? currentDb.returnForecasts : [],
      activeAudits
    });
  });
  app.get("/api/db", (req, res) => {
    res.json({ success: true, db: currentDb });
  });
  app.get("/api/export-database", (req, res) => {
    try {
      if (import_fs.default.existsSync(DB_FILE)) {
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Content-Disposition", 'attachment; filename="backup_completo_plataforma.json"');
        const fileStream = import_fs.default.createReadStream(DB_FILE);
        return fileStream.pipe(res);
      } else {
        return res.status(404).json({ success: false, error: "Arquivo database.json ainda n\xE3o foi gerado." });
      }
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || "Erro ao exportar banco" });
    }
  });
  const FIREBASE_CONFIG_FILE = import_path.default.join(process.cwd(), "firebase-applet-config.json");
  const SCHEDULE_RULES_FILE = import_path.default.join(process.cwd(), "schedule-rules.json");
  const AUTO_SCHEDULE_FILE = import_path.default.join(process.cwd(), "auto-schedule-setting.json");
  let serverFirebaseConfig = {};
  try {
    if (import_fs.default.existsSync(FIREBASE_CONFIG_FILE)) {
      serverFirebaseConfig = JSON.parse(import_fs.default.readFileSync(FIREBASE_CONFIG_FILE, "utf-8"));
    }
  } catch (e) {
  }
  if (!serverFirebaseConfig.projectId) {
    serverFirebaseConfig.projectId = "retorno-de-rota-pau-brasil";
    serverFirebaseConfig.appId = "1:792483558739:web:1bcaba10d2038d7a6ddda6";
    serverFirebaseConfig.apiKey = "AIzaSyC8Xkvh4Nj-VjzzDwqSNjefu3a79Y6ti2A";
    serverFirebaseConfig.authDomain = "retorno-de-rota-pau-brasil.firebaseapp.com";
    serverFirebaseConfig.storageBucket = "retorno-de-rota-pau-brasil.firebasestorage.app";
    serverFirebaseConfig.firestoreDatabaseId = "default";
    serverFirebaseConfig.messagingSenderId = "792483558739";
    serverFirebaseConfig.measurementId = "G-FTGZF84NKM";
  }
  const SERVER_FIREBASE_PRESETS = [
    {
      id: "banco-oficial",
      name: "Banco de Dados Oficial (Google Cloud Firestore)",
      config: {
        projectId: serverFirebaseConfig.projectId || "retorno-de-rota-pau-brasil",
        appId: serverFirebaseConfig.appId || "1:792483558739:web:1bcaba10d2038d7a6ddda6",
        apiKey: serverFirebaseConfig.apiKey || "AIzaSyC8Xkvh4Nj-VjzzDwqSNjefu3a79Y6ti2A",
        authDomain: serverFirebaseConfig.authDomain || "retorno-de-rota-pau-brasil.firebaseapp.com",
        firestoreDatabaseId: serverFirebaseConfig.firestoreDatabaseId || "default",
        storageBucket: serverFirebaseConfig.storageBucket || "retorno-de-rota-pau-brasil.firebasestorage.app",
        messagingSenderId: serverFirebaseConfig.messagingSenderId || "792483558739",
        measurementId: serverFirebaseConfig.measurementId || "G-FTGZF84NKM",
        oAuthClientId: serverFirebaseConfig.oAuthClientId || ""
      }
    }
  ];
  let pendingDbSwitch = null;
  let customScheduleRules = null;
  let isAutoScheduleServerEnabled = false;
  try {
    if (import_fs.default.existsSync(SCHEDULE_RULES_FILE)) {
      const raw = import_fs.default.readFileSync(SCHEDULE_RULES_FILE, "utf-8");
      customScheduleRules = JSON.parse(raw);
    }
  } catch (e) {
    console.warn("[Firebase] Failed to load schedule-rules.json:", e);
  }
  try {
    if (import_fs.default.existsSync(AUTO_SCHEDULE_FILE)) {
      const raw = import_fs.default.readFileSync(AUTO_SCHEDULE_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      if (typeof parsed.enabled === "boolean") {
        isAutoScheduleServerEnabled = parsed.enabled;
      }
    }
  } catch (e) {
  }
  function getServerScheduledPreset() {
    const rules = Array.isArray(customScheduleRules) && customScheduleRules.length > 0 ? customScheduleRules : [
      { id: "banco_oficial_fixo", name: "Banco Oficial (Todos os Usu\xE1rios)", triggerHour: 0, triggerMinute: 0, presetId: SERVER_FIREBASE_PRESETS[0].id }
    ];
    const now = /* @__PURE__ */ new Date();
    let currentHours = now.getHours();
    let currentMins = now.getMinutes();
    try {
      const formatter = new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      });
      const parts = formatter.formatToParts(now);
      for (const p of parts) {
        if (p.type === "hour") currentHours = parseInt(p.value, 10);
        if (p.type === "minute") currentMins = parseInt(p.value, 10);
      }
    } catch (e) {
    }
    const currentMinutes = currentHours * 60 + currentMins;
    const ruleMinutes = rules.map((r) => ({
      presetId: r.presetId,
      mins: (r.triggerHour || 0) * 60 + (r.triggerMinute || 0)
    })).sort((a, b) => a.mins - b.mins);
    if (ruleMinutes.length === 0) return SERVER_FIREBASE_PRESETS[0];
    let activePresetId = ruleMinutes[ruleMinutes.length - 1].presetId;
    for (let i = 0; i < ruleMinutes.length; i++) {
      if (currentMinutes >= ruleMinutes[i].mins) {
        activePresetId = ruleMinutes[i].presetId;
      } else {
        break;
      }
    }
    const found = SERVER_FIREBASE_PRESETS.find((p) => p.id === activePresetId || p.config.projectId === activePresetId);
    return found || SERVER_FIREBASE_PRESETS[0];
  }
  try {
    if (!import_fs.default.existsSync(FIREBASE_CONFIG_FILE) || !serverFirebaseConfig.projectId) {
      const officialConfig = SERVER_FIREBASE_PRESETS[0].config;
      import_fs.default.writeFileSync(FIREBASE_CONFIG_FILE, JSON.stringify(officialConfig, null, 2), "utf-8");
      console.log("[ServerDB] Configura\xE7\xE3o inicial do Firebase gravada em firebase-applet-config.json");
    }
  } catch (e) {
    console.error("[ServerDB] Erro ao sincronizar firebase-applet-config.json:", e);
  }
  setInterval(() => {
    if (pendingDbSwitch && pendingDbSwitch.switchAtTimestamp) {
      if (Date.now() >= pendingDbSwitch.switchAtTimestamp) {
        console.log(`[ServerDB] Timer de troca expirou. Alternando banco no servidor para: ${pendingDbSwitch.targetName || "Novo Banco"}`);
        if (pendingDbSwitch.targetConfig) {
          try {
            import_fs.default.writeFileSync(FIREBASE_CONFIG_FILE, JSON.stringify(pendingDbSwitch.targetConfig, null, 2), "utf-8");
            const newConfig = pendingDbSwitch.targetConfig;
            if (pendingDbSwitch.requestedType === "manual") {
              isAutoScheduleServerEnabled = false;
              try {
                import_fs.default.writeFileSync(AUTO_SCHEDULE_FILE, JSON.stringify({ enabled: false }), "utf-8");
              } catch (e) {
              }
            }
            pendingDbSwitch = null;
            broadcastSSEUpdate({ pendingDbSwitch: null, autoScheduleEnabled: isAutoScheduleServerEnabled, config: newConfig });
          } catch (err) {
            console.error("[ServerDB] Erro ao gravar novo banco no disco:", err);
          }
        } else {
          pendingDbSwitch = null;
          broadcastSSEUpdate({ pendingDbSwitch: null, autoScheduleEnabled: isAutoScheduleServerEnabled });
        }
      }
      return;
    }
    if (isAutoScheduleServerEnabled && !pendingDbSwitch) {
      const scheduledPreset = getServerScheduledPreset();
      let currentProjectId = "";
      if (import_fs.default.existsSync(FIREBASE_CONFIG_FILE)) {
        try {
          const raw = import_fs.default.readFileSync(FIREBASE_CONFIG_FILE, "utf-8");
          const parsed = JSON.parse(raw);
          currentProjectId = parsed.projectId || "";
        } catch (e) {
        }
      }
      if (currentProjectId !== scheduledPreset.config.projectId) {
        console.log(`[ServerDB] Mudan\xE7a de turno programada detectada (${currentProjectId || "Nenhum"} \u2794 ${scheduledPreset.config.projectId}). Alternando banco no servidor...`);
        try {
          import_fs.default.writeFileSync(FIREBASE_CONFIG_FILE, JSON.stringify(scheduledPreset.config, null, 2), "utf-8");
          broadcastSSEUpdate({ pendingDbSwitch: null, autoScheduleEnabled: true, config: scheduledPreset.config });
        } catch (e) {
          console.error("[ServerDB] Erro ao corrigir banco agendado:", e);
        }
      }
    }
  }, 2e3);
  app.get("/api/firebase/auto-schedule", (req, res) => {
    return res.json({ success: true, enabled: isAutoScheduleServerEnabled });
  });
  app.post("/api/firebase/auto-schedule", (req, res) => {
    try {
      const { enabled } = req.body || {};
      isAutoScheduleServerEnabled = !!enabled;
      try {
        import_fs.default.writeFileSync(AUTO_SCHEDULE_FILE, JSON.stringify({ enabled: isAutoScheduleServerEnabled }), "utf-8");
      } catch (e) {
      }
      if (isAutoScheduleServerEnabled) {
        const scheduledPreset = getServerScheduledPreset();
        try {
          import_fs.default.writeFileSync(FIREBASE_CONFIG_FILE, JSON.stringify(scheduledPreset.config, null, 2), "utf-8");
          broadcastSSEUpdate({ autoScheduleEnabled: true, pendingDbSwitch: null, config: scheduledPreset.config, db: currentDb });
          return res.json({ success: true, enabled: true, config: scheduledPreset.config });
        } catch (e) {
        }
      }
      broadcastSSEUpdate({ autoScheduleEnabled: isAutoScheduleServerEnabled, db: currentDb });
      return res.json({ success: true, enabled: isAutoScheduleServerEnabled });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || "Erro ao alterar agendamento autom\xE1tico" });
    }
  });
  app.get("/api/firebase/schedule-rules", (req, res) => {
    return res.json({ success: true, rules: customScheduleRules });
  });
  app.post("/api/firebase/schedule-rules", (req, res) => {
    try {
      const { rules } = req.body || {};
      customScheduleRules = rules;
      try {
        import_fs.default.writeFileSync(SCHEDULE_RULES_FILE, JSON.stringify(rules, null, 2), "utf-8");
      } catch (e) {
      }
      broadcastSSEUpdate({ scheduleRules: customScheduleRules, db: currentDb });
      return res.json({ success: true, rules: customScheduleRules });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || "Erro ao salvar hor\xE1rios de troca" });
    }
  });
  app.get("/api/firebase/pending-switch", (req, res) => {
    return res.json({ success: true, pendingSwitch: pendingDbSwitch });
  });
  app.post("/api/firebase/trigger-switch", (req, res) => {
    try {
      const { targetPresetId, targetConfig, targetName, countdownSeconds = 60, requestedBy, requestedType = "manual" } = req.body || {};
      const now = Date.now();
      if (requestedType === "manual") {
        isAutoScheduleServerEnabled = false;
        try {
          import_fs.default.writeFileSync(AUTO_SCHEDULE_FILE, JSON.stringify({ enabled: false }), "utf-8");
        } catch (e) {
        }
      }
      pendingDbSwitch = {
        targetPresetId,
        targetConfig,
        targetName,
        switchAtTimestamp: now + countdownSeconds * 1e3,
        startedAt: now,
        requestedBy: requestedBy || "Gestor Administrador",
        requestedType: requestedType || "manual"
      };
      broadcastSSEUpdate({ pendingDbSwitch, autoScheduleEnabled: isAutoScheduleServerEnabled, db: currentDb });
      return res.json({ success: true, pendingSwitch: pendingDbSwitch });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || "Erro ao iniciar troca de banco" });
    }
  });
  app.post("/api/firebase/cancel-switch", (req, res) => {
    pendingDbSwitch = null;
    broadcastSSEUpdate({ pendingDbSwitch: null, db: currentDb });
    return res.json({ success: true, message: "Troca de banco de dados cancelada" });
  });
  app.get("/api/firebase/config", (req, res) => {
    try {
      if (isAutoScheduleServerEnabled) {
        const scheduledPreset = getServerScheduledPreset();
        if (scheduledPreset && scheduledPreset.config) {
          try {
            import_fs.default.writeFileSync(FIREBASE_CONFIG_FILE, JSON.stringify(scheduledPreset.config, null, 2), "utf-8");
          } catch (e) {
          }
          return res.json({ success: true, config: scheduledPreset.config, pendingSwitch: pendingDbSwitch });
        }
      }
      if (import_fs.default.existsSync(FIREBASE_CONFIG_FILE)) {
        const raw = import_fs.default.readFileSync(FIREBASE_CONFIG_FILE, "utf-8");
        const config = JSON.parse(raw);
        return res.json({ success: true, config, pendingSwitch: pendingDbSwitch });
      }
    } catch (err) {
      console.error("[Firebase] Failed to read config file:", err);
    }
    const fallback = getServerScheduledPreset();
    return res.json({ success: true, config: fallback.config, pendingSwitch: pendingDbSwitch });
  });
  app.post("/api/firebase/config", (req, res) => {
    try {
      const config = req.body;
      if (!config || !config.apiKey || !config.projectId) {
        return res.status(400).json({ success: false, error: "API Key e Project ID s\xE3o obrigat\xF3rios" });
      }
      import_fs.default.writeFileSync(FIREBASE_CONFIG_FILE, JSON.stringify(config, null, 2), "utf-8");
      isAutoScheduleServerEnabled = false;
      try {
        import_fs.default.writeFileSync(AUTO_SCHEDULE_FILE, JSON.stringify({ enabled: false }), "utf-8");
      } catch (e) {
      }
      pendingDbSwitch = null;
      broadcastSSEUpdate({ pendingDbSwitch: null, autoScheduleEnabled: false, config });
      return res.json({ success: true, message: "Configura\xE7\xE3o salva com sucesso", config });
    } catch (err) {
      console.error("[Firebase] Failed to save config file:", err);
      return res.status(500).json({ success: false, error: err?.message || "Erro ao salvar configura\xE7\xE3o" });
    }
  });
  app.post("/api/firebase/test", async (req, res) => {
    try {
      const config = req.body;
      if (!config || !config.apiKey || !config.projectId) {
        return res.status(400).json({ success: false, error: "API Key e Project ID s\xE3o obrigat\xF3rios para testar a conex\xE3o." });
      }
      const dbId = config.firestoreDatabaseId || "default";
      const testUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${encodeURIComponent(dbId)}/documents/system_status/database_info?key=${encodeURIComponent(config.apiKey)}`;
      try {
        const response = await fetch(testUrl);
        if (response.ok) {
          return res.json({
            success: true,
            message: `Conex\xE3o bem sucedida com o Google Cloud Firestore! Projeto: "${config.projectId}", Banco: "${dbId}".`
          });
        }
        if (response.status === 404) {
          const usersTestUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${encodeURIComponent(dbId)}/documents/users?key=${encodeURIComponent(config.apiKey)}`;
          const usersRes = await fetch(usersTestUrl);
          if (usersRes.ok) {
            return res.json({
              success: true,
              message: `Conex\xE3o bem sucedida com o Google Cloud Firestore! Projeto: "${config.projectId}", Banco: "${dbId}".`
            });
          }
          return res.status(404).json({
            success: false,
            error: `Projeto "${config.projectId}" ou Banco "${dbId}" n\xE3o foi encontrado no Google Cloud. Verifique se o ID do banco \xE9 'default' ou '(default)'.`
          });
        }
        if (response.status === 403) {
          return res.status(403).json({
            success: false,
            error: `Acesso negado (403). Verifique se a API Key \xE9 v\xE1lida ou se as Regras de Seguran\xE7a do Firestore est\xE3o configuradas.`
          });
        }
        const errText = await response.text();
        return res.status(response.status).json({
          success: false,
          error: `Resposta do Google Cloud (${response.status}): ${errText.slice(0, 150)}`
        });
      } catch (fetchErr) {
        return res.status(500).json({ success: false, error: `Erro ao contatar Google Cloud: ${fetchErr?.message}` });
      }
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || "Erro no teste de conex\xE3o." });
    }
  });
  app.post("/api/firebase/clear", (req, res) => {
    try {
      const emptyConfig = {
        projectId: "",
        appId: "",
        apiKey: "",
        authDomain: "",
        firestoreDatabaseId: "(default)",
        storageBucket: "",
        messagingSenderId: "",
        measurementId: "",
        oAuthClientId: ""
      };
      import_fs.default.writeFileSync(FIREBASE_CONFIG_FILE, JSON.stringify(emptyConfig, null, 2), "utf-8");
      return res.json({ success: true, message: "Configura\xE7\xF5es do Firebase zeradas com sucesso." });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || "Erro ao limpar configura\xE7\xF5es." });
    }
  });
  app.post("/api/db", (req, res) => {
    const { db } = req.body || {};
    if (db && typeof db === "object") {
      const nextDb = mergeIncrementalDbUpdate(currentDb, db);
      if (Array.isArray(nextDb.audits) && nextDb.audits.length > 0 && db._explicitlyReset !== true) {
        delete nextDb._explicitlyReset;
      }
      currentDb = nextDb;
      saveDatabaseToFile();
      if (db._explicitlyReset === true) {
        broadcastSSEUpdate({ db: currentDb });
      } else {
        const partialBroadcast = {};
        Object.keys(db).forEach((k) => {
          if (k === "_explicitlyReset" || k === "_deletedRouteIds" || k === "_deletedRouteKeys") return;
          if (k === "carregamentos" && currentDb.carregamentoProcesses !== void 0) {
            partialBroadcast.carregamentoProcesses = currentDb.carregamentoProcesses;
            return;
          }
          if (currentDb[k] !== void 0) {
            partialBroadcast[k] = currentDb[k];
          }
        });
        if (Object.keys(partialBroadcast).length > 0) {
          broadcastSSEUpdate({ db: partialBroadcast, partial: true });
        }
      }
      res.json({ success: true, db: currentDb });
    } else {
      res.status(400).json({ success: false, error: "Invalid db payload" });
    }
  });
  app.post("/api/db/delete-routes", (req, res) => {
    const { routeIds, routeKeys } = req.body || {};
    const idSet = new Set(Array.isArray(routeIds) ? routeIds.map((v) => String(v || "").trim()).filter(Boolean) : []);
    const keySet = new Set(Array.isArray(routeKeys) ? routeKeys.map((v) => String(v || "").trim().toUpperCase()).filter(Boolean) : []);
    if (Array.isArray(currentDb.importedRoutes) && (idSet.size > 0 || keySet.size > 0)) {
      currentDb.importedRoutes = currentDb.importedRoutes.filter((r) => {
        if (!r) return false;
        const normMap = String(r.routeMap || "").trim().replace(/^0+/, "").toUpperCase();
        const rDate = String(r.routeDate || "").slice(0, 10);
        const key = `${normMap}_${rDate}`;
        if (r.id && idSet.has(String(r.id).trim())) return false;
        if (keySet.has(key)) return false;
        return true;
      });
      saveDatabaseToFile();
      broadcastSSEUpdate({ db: { importedRoutes: currentDb.importedRoutes } });
    }
    return res.json({ success: true, importedRoutes: currentDb.importedRoutes || [] });
  });
  app.post("/api/recover-historical", (req, res) => {
    try {
      const stats = recoverHistoricalIntoCurrentDb(true);
      broadcastSSEUpdate({ db: currentDb });
      return res.json({ success: true, stats, db: currentDb });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || "Erro ao recuperar dados hist\xF3ricos" });
    }
  });
  app.get("/api/db/events", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();
    sseClients.add(res);
    res.write(`data: ${JSON.stringify({ db: currentDb })}

`);
    const heartbeat = setInterval(() => {
      try {
        res.write(`data: ${JSON.stringify({ type: "heartbeat", ts: Date.now() })}

`);
      } catch (e) {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 15e3);
    req.on("close", () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });
  app.post("/api/concluir-baixa", (req, res) => {
    try {
      const { auditId, pdfBase64, filename, updatedAuditSession, updatedImportedRoutes, updatedAlerts } = req.body || {};
      if (updatedAuditSession) {
        if (!currentDb.audits) currentDb.audits = [];
        const idx = currentDb.audits.findIndex((a) => a.id === auditId);
        if (idx >= 0) {
          currentDb.audits[idx] = updatedAuditSession;
        } else {
          currentDb.audits.push(updatedAuditSession);
        }
      }
      if (Array.isArray(updatedImportedRoutes)) {
        currentDb.importedRoutes = updatedImportedRoutes;
      }
      if (Array.isArray(updatedAlerts)) {
        currentDb.fiscalAlerts = updatedAlerts;
      }
      saveDatabaseToFile();
      broadcastSSEUpdate({ db: currentDb });
      return res.json({
        success: true,
        message: "Baixa processada com sucesso no servidor.",
        auditId,
        filename,
        durableBackup: { cloudStorage: false, firestore: true }
      });
    } catch (err) {
      console.error("[Server] Erro em /api/concluir-baixa:", err);
      return res.status(500).json({
        success: false,
        error: err?.message || "Erro ao processar baixa no servidor"
      });
    }
  });
  app.get("/api/photos", (req, res) => {
    const { auditId } = req.query;
    let photos = currentDb.photos || [];
    if (auditId && typeof auditId === "string") {
      photos = photos.filter((p) => p.auditId === auditId);
    }
    res.json({ success: true, photos });
  });
  app.post("/api/photos", (req, res) => {
    const { photo } = req.body || {};
    if (!photo || !photo.id) {
      return res.status(400).json({ success: false, error: "Invalid photo payload" });
    }
    if (!currentDb.photos) currentDb.photos = [];
    const index = currentDb.photos.findIndex((p) => p.id === photo.id);
    const syncedPhoto = { ...photo, syncPending: false };
    if (index >= 0) {
      currentDb.photos[index] = syncedPhoto;
    } else {
      currentDb.photos.push(syncedPhoto);
    }
    saveDatabaseToFile();
    broadcastSSEUpdate({ db: currentDb });
    res.json({ success: true, photo: syncedPhoto });
  });
  app.delete("/api/photos/:id", (req, res) => {
    const { id } = req.params;
    if (currentDb.photos) {
      currentDb.photos = currentDb.photos.filter((p) => p.id !== id);
      saveDatabaseToFile();
      broadcastSSEUpdate({ db: currentDb });
    }
    res.json({ success: true });
  });
  app.post("/api/photos/clear", (req, res) => {
    currentDb.photos = [];
    saveDatabaseToFile();
    broadcastSSEUpdate({ db: currentDb });
    res.json({ success: true });
  });
  app.post("/api/photos/prune", (req, res) => {
    const { daysRetention } = req.body || {};
    const retention = typeof daysRetention === "number" ? daysRetention : 30;
    const cutoff = Date.now() - retention * 24 * 60 * 60 * 1e3;
    const initialCount = (currentDb.photos || []).length;
    currentDb.photos = (currentDb.photos || []).filter((p) => {
      const pTime = new Date(p.timestamp || 0).getTime();
      return pTime >= cutoff;
    });
    const prunedCount = initialCount - currentDb.photos.length;
    saveDatabaseToFile();
    broadcastSSEUpdate({ db: currentDb });
    res.json({ success: true, prunedCount });
  });
  app.post("/api/chat", async (req, res) => {
    const { message, history } = req.body || {};
    if (!message) {
      return res.status(400).json({ error: "Mensagem em branco" });
    }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        error: "Chave GEMINI_API_KEY n\xE3o configurada no servidor."
      });
    }
    try {
      const ai = new import_genai.GoogleGenAI({ apiKey });
      const routes = currentDb.importedRoutes || [];
      const audits = currentDb.audits || [];
      const vales = currentDb.vales || [];
      const drivers = currentDb.drivers || [];
      const openRoutes = routes.filter((r) => r.status !== "fechado");
      const closedRoutes = routes.filter((r) => r.status === "fechado");
      const systemInstruction = `Voc\xEA \xE9 o Assistente Virtual Inteligente da plataforma "Aferi\xE7\xE3o de Retorno de Rota - Pau Brasil Distribuidora Ambev".
Seu papel \xE9 tirar d\xFAvidas dos usu\xE1rios de forma prestativa, direta, simples e profissional, dando respostas EXTREMAMENTE ASSERTIVAS baseadas nos dados ativos da unidade.

DADOS ATIVOS DA UNIDADE:
- Rotas Importadas: ${routes.length} (Abertas: ${openRoutes.length}, Fechadas: ${closedRoutes.length})
- Rotas Abertas: ${openRoutes.map((r) => `Mapa ${r.routeMap} (Placa ${r.plate})`).join(", ") || "Nenhuma"}
- Auditorias com Diverg\xEAncia Registradas: ${audits.filter((a) => a.status === "finalizado_divergente").length}
- Vales Registrados: ${vales.length}
`;
      const contents = [
        ...Array.isArray(history) ? history.map((h) => ({
          role: h.role === "user" ? "user" : "model",
          parts: [{ text: h.text || "" }]
        })) : [],
        {
          role: "user",
          parts: [{ text: message }]
        }
      ];
      let modelResponse;
      try {
        modelResponse = await ai.models.generateContent({
          model: "gemini-2.5-flash",
          contents,
          config: { systemInstruction }
        });
      } catch (err) {
        modelResponse = await ai.models.generateContent({
          model: "gemini-1.5-flash",
          contents,
          config: { systemInstruction }
        });
      }
      res.json({ text: modelResponse.text || "Sem resposta." });
    } catch (err) {
      console.error("[Gemini API Error]", err);
      res.status(500).json({ error: err?.message || "Erro ao comunicar com a intelig\xEAncia artificial" });
    }
  });
  if (process.env.NODE_ENV !== "production") {
    const vite = await (0, import_vite.createServer)({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = import_path.default.join(process.cwd(), "dist");
    app.use(import_express.default.static(distPath, {
      etag: false,
      lastModified: false,
      setHeaders: (res) => {
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
        res.setHeader("Pragma", "no-cache");
        res.setHeader("Expires", "0");
      }
    }));
    app.get("*", (req, res) => {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      res.sendFile(import_path.default.join(distPath, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[LogiRoute] Server running on http://0.0.0.0:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("[Server Start Error]", err);
  process.exit(1);
});
//# sourceMappingURL=server.cjs.map
