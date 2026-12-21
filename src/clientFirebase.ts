import { initializeApp, getApps, getApp, deleteApp } from "firebase/app";
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  deleteDoc,
  collection,
  onSnapshot,
  terminate,
  setLogLevel,
  writeBatch
} from "firebase/firestore";
import { getAuth, signInAnonymously, onAuthStateChanged } from "firebase/auth";
import firebaseConfig from "../firebase-applet-config.json";
import { DEFAULT_USERS, DEFAULT_DRIVERS, DEFAULT_VEHICLES, DEFAULT_PRODUCTS, DEFAULT_ACTIVE_ASSETS, DEFAULT_EMPILHADORES, DEFAULT_CARREGAMENTOS } from "./data";
import { FIREBASE_PRESETS } from "./firebasePresets";
import { isAutoScheduleEnabled, getCurrentScheduledPreset } from "./utils/databaseScheduler";
import { fetchAndMergeClientRecoverySources } from "./utils/retroactiveRecovery";

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

// Silence verbose or harmless Firestore warnings/info logs in browser
try {
  setLogLevel("silent");
} catch (e) {
  // ignore
}

// Collection mapping
const COLLECTION_MAP: Record<string, string> = {
  users: "users",
  drivers: "drivers",
  vehicles: "vehicles",
  products: "products",
  activeAssets: "activeAssets",
  audits: "audits",
  vales: "vales",
  returnForecasts: "returnForecasts",
  fiscalAlerts: "fiscalAlerts",
  importedRoutes: "importedRoutes",
  audit_logs: "auditLogs",
  auditLogs: "auditLogs",
  customManual: "customManual",
  empilhadores: "empilhadores",
  carregamentoProcesses: "carregamentoProcesses",
  controleSobras: "controleSobras",
  fiveSEntries: "fiveSEntries",
  safetyReports: "safetyReports",
  blitzEntries: "blitzEntries",
  zeroBreakDeclarations: "zeroBreakDeclarations"
};

const TRACKED_COLLECTIONS = [
  "users",
  "drivers",
  "vehicles",
  "products",
  "activeAssets",
  "audits",
  "vales",
  "returnForecasts",
  "fiscalAlerts",
  "importedRoutes",
  "auditLogs",
  "customManual",
  "empilhadores",
  "carregamentoProcesses",
  "controleSobras",
  "fiveSEntries",
  "safetyReports",
  "blitzEntries",
  "zeroBreakDeclarations"
];

/**
 * Fast deterministic canonical JSON stringifier to guarantee identical key order,
 * eliminating redundant writes caused by differing field order.
 */
export function canonicalJson(obj: any): string {
  if (obj === null || typeof obj !== "object") {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    let res = "[";
    for (let i = 0; i < obj.length; i++) {
      if (i > 0) res += ",";
      res += obj[i] === undefined ? "null" : canonicalJson(obj[i]);
    }
    return res + "]";
  }
  const keys = Object.keys(obj).sort();
  let res = "{";
  let first = true;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const val = obj[k];
    if (val === undefined) continue;
    if (!first) res += ",";
    first = false;
    res += JSON.stringify(k) + ":" + canonicalJson(val);
  }
  res += "}";
  return res;
}

/**
 * Requirement 1: Unique and stable document ID per collection
 * importedRoutes MUST use routeMap + routeDate combined (e.g., 03.11.49.02_2026-07-22)
 * so new and old routes with the same map number never collide.
 */
export function getDocIdForCollection(colName: string, item: any): string {
  if (!item) return `item_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  const mappedCol = COLLECTION_MAP[colName] || colName;
  const sanitizeId = (val: any) => String(val || '').trim().replace(/[\/\\]/g, '_');

  if (mappedCol === "importedRoutes") {
    const mapStr = item.routeMap ? sanitizeId(item.routeMap) : "";
    const rawDate = item.routeDate ? String(item.routeDate).trim().slice(0, 10) : "";
    const dateStr = rawDate ? sanitizeId(rawDate) : "";
    if (mapStr && dateStr) {
      return `${mapStr}_${dateStr}`;
    }
    if (mapStr) {
      return mapStr;
    }
  }

  if (mappedCol === "users") {
    const rawLogin = (item.username || item.id || '').trim().toLowerCase();
    const baseLogin = rawLogin.includes('@') ? rawLogin.split('@')[0] : rawLogin;
    if (baseLogin) return sanitizeId(baseLogin);
    if (item.id) return sanitizeId(item.id);
  }

  if (
    mappedCol === "drivers" ||
    mappedCol === "activeAssets" ||
    mappedCol === "audits" ||
    mappedCol === "vales" ||
    mappedCol === "returnForecasts" ||
    mappedCol === "fiscalAlerts" ||
    mappedCol === "auditLogs" ||
    mappedCol === "empilhadores" ||
    mappedCol === "carregamentoProcesses"
  ) {
    if (item.id) return sanitizeId(item.id);
  }

  if (mappedCol === "vehicles") {
    if (item.id) return sanitizeId(item.id);
    if (item.plate) return sanitizeId(item.plate);
  }

  if (mappedCol === "products") {
    if (item.code) return sanitizeId(item.code);
    if (item.id) return sanitizeId(item.id);
  }

  if (item.id) return sanitizeId(item.id);
  if (item.code) return sanitizeId(item.code);
  if (item.plate) return sanitizeId(item.plate);
  if (item.username) return sanitizeId(item.username);
  if (item.routeMap) {
    const mapStr = sanitizeId(item.routeMap);
    const dateStr = item.routeDate ? sanitizeId(item.routeDate) : "";
    return dateStr ? `${mapStr}_${dateStr}` : mapStr;
  }

  return `item_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

export function getItemDocId(item: any): string {
  return getDocIdForCollection("generic", item);
}

let firestoreInstance: any = null;
let isAuthenticating = false;
let isAuthenticated = false;

// In-memory cache of document JSON hashes for the active session to avoid redundant network churn
const inMemoryDocCache: Record<string, Map<string, string>> = {};

function getColCache(colName: string): Map<string, string> {
  const targetCol = COLLECTION_MAP[colName] || colName;
  if (!inMemoryDocCache[targetCol]) {
    inMemoryDocCache[targetCol] = new Map<string, string>();
  }
  return inMemoryDocCache[targetCol];
}

function persistColCache(_colName: string) {
  // Ephemeral in-memory cache only; no sessionStorage persistence to prevent stale cross-user cache
}
let clientAuthError: string | null = null;
let lastAuthAttemptTime = 0;
const AUTH_COOLDOWN_MS = 25000;
let lastSuccessfulSyncTime = 0;
const lastSyncTimeByCollection: Record<string, number> = {};

export function getLastSuccessfulSyncTime(): number {
  return lastSuccessfulSyncTime;
}

export function getLastCollectionSyncTime(colName: string): number {
  const targetCol = COLLECTION_MAP[colName] || colName;
  return lastSyncTimeByCollection[targetCol] || 0;
}

function markCollectionSyncSuccess(colName: string) {
  const now = Date.now();
  const targetCol = COLLECTION_MAP[colName] || colName;
  lastSyncTimeByCollection[targetCol] = now;
  markSyncSuccess();
}

let isFirestoreQuotaExceeded = false;
let hasClientPermissionError = false;

// --- Auto-recuperação (backoff) para erros de permissão/cota --------------
// ANTES: uma única ocorrência de permission-denied ou resource-exhausted
// travava hasClientPermissionError/isFirestoreQuotaExceeded em `true` para
// sempre (só eram resetadas dentro de switchActiveFirebaseConfig, que nunca
// é chamada automaticamente). Isso desligava TODOS os listeners do app até
// um reload manual da página. Agora ambos os erros disparam uma rotina de
// nova tentativa com backoff exponencial (2s, 4s, 8s... até 60s), e o app
// se reconecta sozinho assim que o Firestore voltar a responder.
const MAX_AUTO_RETRY_DELAY_MS = 60000;
let permissionRetryAttempts = 0;
let permissionRetryTimer: any = null;
let quotaRetryAttempts = 0;
let quotaRetryTimer: any = null;

export function isPermissionError(err: any): boolean {
  if (!err) return false;
  const msg = String(err.message || err.code || err).toLowerCase();
  return (
    err.code === "permission-denied" ||
    msg.includes("missing or insufficient permissions") ||
    msg.includes("permission-denied") ||
    msg.includes("insufficient permissions")
  );
}

function buildFirestoreErrorInfo(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
  let currentUser: any = null;
  try {
    currentUser = getAuth().currentUser;
  } catch {
    currentUser = null;
  }
  return {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo: Array.isArray(currentUser?.providerData)
        ? currentUser.providerData.map((provider: any) => ({
            providerId: provider?.providerId ?? null,
            email: provider?.email ?? null,
          }))
        : [],
    },
  };
}

let permissionFallbackDispatched = false;

export function checkPermissionError(
  err: any,
  operationType: OperationType = OperationType.LIST,
  path: string | null = null
) {
  if (!err || !isPermissionError(err)) return;
  const errInfo = buildFirestoreErrorInfo(err, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  hasClientPermissionError = true;
  if (typeof window !== 'undefined' && !permissionFallbackDispatched) {
    permissionFallbackDispatched = true;
    window.dispatchEvent(new Event('client_firestore_permission_denied'));
    window.dispatchEvent(new CustomEvent('firestore_permission_fallback', { detail: errInfo }));
  }
  scheduleAutoRecovery('permission');
}

export function getIsFirestoreQuotaExceeded(): boolean {
  // Plano Blaze ativo: sem limitação de cota diária
  return false;
}

export function setFirestoreQuotaExceeded(val: boolean) {
  isFirestoreQuotaExceeded = false;
  if (permissionRetryTimer) { clearTimeout(permissionRetryTimer); permissionRetryTimer = null; }
  if (quotaRetryTimer) { clearTimeout(quotaRetryTimer); quotaRetryTimer = null; }
  quotaRetryAttempts = 0;
}

export function isQuotaError(err: any): boolean {
  if (!err) return false;
  const msg = String(err.message || err.code || err).toLowerCase();
  return (
    err.code === "resource-exhausted" ||
    msg.includes("quota exceeded") ||
    msg.includes("quota-exceeded") ||
    msg.includes("resource-exhausted") ||
    msg.includes("quota limit exceeded")
  );
}

function checkQuotaError(err: any) {
  // No Plano Blaze (Google Cloud Firestore faturamento ativado), eventuais erros de
  // 'resource-exhausted' são picos transitórios de taxa por documento, não esgotamento de cota diária.
  // Mantemos o cliente operando normalmente e retentando com backoff sem desativar o Firestore.
  console.warn("[ClientFirebase] Pico transitório detectado no Firestore (Plano Blaze Oficial ativo):", err?.message || err);
}

// Agenda uma tentativa de reconexão com backoff exponencial (máx. 60s).
// Ao expirar, limpa as flags de erro e pede para a camada de listeners
// (subscribeToFirestore) reanexar tudo. Se o erro persistir, um novo
// onSnapshot vai chamar checkPermissionError/checkQuotaError de novo e o
// backoff aumenta - ele nunca desiste "para sempre" como antes.
function scheduleAutoRecovery(kind: 'permission' | 'quota') {
  if (kind === 'permission') {
    if (permissionRetryTimer) return; // já agendado
    const delay = Math.min(MAX_AUTO_RETRY_DELAY_MS, 5000 * Math.pow(2, permissionRetryAttempts));
    permissionRetryAttempts++;
    permissionRetryTimer = setTimeout(async () => {
      permissionRetryTimer = null;
      if (!firestoreInstance) return;
      try {
        // Test server read quietly before toggling permission flags back on
        await getDocFromServer(doc(firestoreInstance, 'test', 'connection'));
        hasClientPermissionError = false;
        permissionFallbackDispatched = false;
        permissionRetryAttempts = 0;
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('client_firestore_permission_restored'));
          window.dispatchEvent(new CustomEvent('firestore_request_reattach'));
        }
      } catch (probeErr: any) {
        const errCode = String(probeErr?.code || '').toLowerCase();
        if (isPermissionError(probeErr)) {
          // Keep operating cleanly on Express /api/db fallback and schedule next probe
          scheduleAutoRecovery('permission');
        } else if (errCode === 'not-found') {
          // Document doesn't exist, which means read permission is active
          hasClientPermissionError = false;
          permissionFallbackDispatched = false;
          permissionRetryAttempts = 0;
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('client_firestore_permission_restored'));
            window.dispatchEvent(new CustomEvent('firestore_request_reattach'));
          }
        } else {
          // Transient offline/network error — keep retrying safely without thrashing listeners
          scheduleAutoRecovery('permission');
        }
      }
    }, delay);
  } else {
    if (quotaRetryTimer) return;
    const delay = Math.min(MAX_AUTO_RETRY_DELAY_MS, 3000 * Math.pow(2, quotaRetryAttempts));
    quotaRetryAttempts++;
    quotaRetryTimer = setTimeout(() => {
      quotaRetryTimer = null;
      console.log(`[ClientFirebase] Retomando após resource-exhausted (tentativa ${quotaRetryAttempts})...`);
      isFirestoreQuotaExceeded = false;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('firestore_quota_restored'));
        window.dispatchEvent(new CustomEvent('firestore_request_reattach'));
      }
    }, delay);
  }
}

// Reseta os contadores de backoff quando uma sincronização bem-sucedida
// acontece, para que um problema pontual não deixe o próximo backoff mais
// lento do que precisa ser.
function markSyncSuccess() {
  lastSuccessfulSyncTime = Date.now();
  hasClientPermissionError = false;
  permissionFallbackDispatched = false;
  if (permissionRetryAttempts > 0 || quotaRetryAttempts > 0) {
    permissionRetryAttempts = 0;
    quotaRetryAttempts = 0;
  }
}

// --- Monitoramento do estado de autenticação -------------------------------
// ANTES: o app fazia signInAnonymously uma vez e nunca mais verificava se a
// sessão continuava válida (sem onAuthStateChanged/onIdTokenChanged em lugar
// nenhum do projeto). Se a sessão anônima caísse (token revogado, storage
// limpo, etc.), isAuthenticated ficava `true` para sempre e nada tentava se
// autenticar de novo.
let authStateListenerAttached = false;
let anonymousAuthUnsupported = false;
let authAttemptPromise: Promise<void> | null = null;
let initialAuthSettled = false;

export function getHasClientPermissionError(): boolean {
  return hasClientPermissionError;
}

function attachAuthStateListener() {
  if (authStateListenerAttached || typeof window === "undefined") return;
  authStateListenerAttached = true;
  try {
    const authRef = getAuth();
    onAuthStateChanged(authRef, (user) => {
      if (user) {
        isAuthenticated = true;
        isAuthenticating = false;
        initialAuthSettled = true;
        clientAuthError = null;
        if (hasClientPermissionError) {
          hasClientPermissionError = false;
          permissionFallbackDispatched = false;
          window.dispatchEvent(new Event('client_firestore_permission_restored'));
          window.dispatchEvent(new CustomEvent('firestore_request_reattach'));
        }
      } else {
        isAuthenticated = false;
        if (!anonymousAuthUnsupported) {
          triggerAnonymousAuth();
        } else {
          initialAuthSettled = true;
        }
      }
    });
  } catch (e) {
    authStateListenerAttached = false;
    initialAuthSettled = true;
  }
}

export function getClientAuthError(): string | null {
  return clientAuthError;
}

export function getFirebaseConnectionState(): 'connected' | 'connecting' | 'disconnected' {
  if (typeof window === "undefined" || (typeof navigator !== "undefined" && !navigator.onLine)) {
    return 'disconnected';
  }
  if (hasClientPermissionError) return 'disconnected';
  const db = getClientFirestore();
  if (!db) return 'disconnected';
  return 'connected';
}

function triggerAnonymousAuth(): Promise<void> {
  attachAuthStateListener();

  if (anonymousAuthUnsupported) {
    initialAuthSettled = true;
    return Promise.resolve();
  }
  if (authAttemptPromise) {
    return authAttemptPromise;
  }
  const now = Date.now();
  if (now - lastAuthAttemptTime < AUTH_COOLDOWN_MS) {
    return Promise.resolve();
  }

  try {
    const auth = getAuth();
    if (auth.currentUser) {
      isAuthenticated = true;
      initialAuthSettled = true;
      return Promise.resolve();
    }
    lastAuthAttemptTime = now;
    isAuthenticating = true;
    authAttemptPromise = signInAnonymously(auth)
      .then((userCredential) => {
        console.log("[ClientFirebase] Autenticação anônima realizada com sucesso:", userCredential.user.uid);
        isAuthenticated = true;
        isAuthenticating = false;
        initialAuthSettled = true;
        clientAuthError = null;
      })
      .catch((err) => {
        const errCode = err.code || err.message || "unknown";
        clientAuthError = errCode;
        isAuthenticating = false;
        initialAuthSettled = true;
        if (errCode === "auth/operation-not-allowed" || errCode === "auth/admin-restricted-operation") {
          anonymousAuthUnsupported = true;
        }
      })
      .finally(() => {
        authAttemptPromise = null;
      });
    return authAttemptPromise;
  } catch (e) {
    clientAuthError = "get_auth_failed";
    initialAuthSettled = true;
    return Promise.resolve();
  }
}

export async function ensureAuthReady(timeoutMs: number = 3500): Promise<void> {
  if (typeof window === "undefined") return;
  if (isAuthenticated || anonymousAuthUnsupported || initialAuthSettled) return;
  const authPromise = triggerAnonymousAuth();
  if (!authPromise) return;
  await Promise.race([
    authPromise,
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))
  ]);
}

export function isClientFirebaseActive(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const db = getClientFirestore();
    if (db) return true;
  } catch (e) {}
  return false;
}

export function getActiveFirebaseConfig(): any {
  const activePreset = FIREBASE_PRESETS[0];
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem("active_firebase_config", JSON.stringify(activePreset.config));
      localStorage.setItem("logiroute_firebase_client_config", JSON.stringify(activePreset.config));
    } catch (e) {}
  }
  return activePreset.config;
}

export async function switchActiveFirebaseConfig(newConfig: any): Promise<boolean> {
  const targetConfig = newConfig || FIREBASE_PRESETS[0].config;
  try {
    hasClientPermissionError = false;
    isFirestoreQuotaExceeded = false;
    clientAuthError = null;
    if (typeof window !== "undefined") {
      localStorage.setItem("active_firebase_config", JSON.stringify(targetConfig));
      localStorage.setItem("logiroute_firebase_client_config", JSON.stringify(targetConfig));
    }
    try {
      await fetch('/api/firebase/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(targetConfig),
      });
    } catch (e) {}

    if (firestoreInstance) {
      try {
        await terminate(firestoreInstance);
      } catch (e) {}
      firestoreInstance = null;
    }
    for (const a of getApps()) {
      try {
        await deleteApp(a);
      } catch (e) {}
    }
    authStateListenerAttached = false;
    isAuthenticated = false;
    isAuthenticating = false;
    Object.keys(inMemoryDocCache).forEach(k => delete inMemoryDocCache[k]);
    if (typeof window !== "undefined") {
      try {
        for (let i = sessionStorage.length - 1; i >= 0; i--) {
          const key = sessionStorage.key(i);
          if (key && key.startsWith('logiroute_doc_cache_')) {
            sessionStorage.removeItem(key);
          }
        }
      } catch (e) {}
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("firebase_config_changed", { detail: newConfig }));
    }
    return true;
  } catch (err) {
    console.error("[ClientFirebase] Erro ao alternar banco de dados:", err);
    return false;
  }
}

export async function syncFirebaseData(sourceConfig: any, targetConfig: any): Promise<{ success: boolean; count: number }> {
  let totalDocs = 0;
  const appNameSource = `syncSrc_${Date.now()}`;
  const appNameTarget = `syncTgt_${Date.now()}`;

  let sourceApp: any = null;
  let targetApp: any = null;

  const syncWorker = async () => {
    try {
      console.log(`[syncFirebaseData] Iniciando sincronização completa de '${sourceConfig.projectId}' para '${targetConfig.projectId}'...`);
      sourceApp = initializeApp(sourceConfig, appNameSource);
      targetApp = initializeApp(targetConfig, appNameTarget);

      try {
        await Promise.all([
          signInAnonymously(getAuth(sourceApp)).catch(() => null),
          signInAnonymously(getAuth(targetApp)).catch(() => null)
        ]);
      } catch (e) {
        // ignore auth error
      }

      const sourceDb = getFirestore(sourceApp);
      const targetDb = getFirestore(targetApp);

      for (const colName of TRACKED_COLLECTIONS) {
        try {
          const sourceSnap = await getDocs(collection(sourceDb, colName));
          const sourceDocs = sourceSnap.docs;
          const sourceDocIds = new Set(sourceDocs.map(d => d.id));

          // Obtain target docs to identify stale items to purge
          let idsToDelete: string[] = [];
          try {
            const targetSnap = await getDocs(collection(targetDb, colName));
            for (const tDoc of targetSnap.docs) {
              if (!sourceDocIds.has(tDoc.id)) {
                idsToDelete.push(tDoc.id);
              }
            }
          } catch (e) {
            console.warn(`[syncFirebaseData] Não foi possível listar target para ${colName}:`, e);
          }

          if (sourceDocs.length === 0 && idsToDelete.length === 0) continue;

          // Prepare operations: delete stale target docs first, then set current source docs
          const ops: Array<{ type: 'set' | 'delete'; id: string; data?: any }> = [
            ...idsToDelete.map(id => ({ type: 'delete' as const, id })),
            ...sourceDocs.map(d => ({ type: 'set' as const, id: d.id, data: d.data() }))
          ];

          const batchSize = 300;
          for (let i = 0; i < ops.length; i += batchSize) {
            const chunk = ops.slice(i, i + batchSize);
            const batch = writeBatch(targetDb);
            chunk.forEach(op => {
              const docRef = doc(targetDb, colName, op.id);
              if (op.type === 'delete') {
                batch.delete(docRef);
              } else {
                batch.set(docRef, op.data, { merge: true });
              }
            });
            await batch.commit();
          }

          console.log(`[syncFirebaseData] Coleção '${colName}': ${sourceDocs.length} atualizados, ${idsToDelete.length} obsoletos removidos.`);
          totalDocs += sourceDocs.length;
        } catch (e) {
          console.warn(`[syncFirebaseData] Aviso ao sincronizar coleção '${colName}':`, e);
        }
      }
      console.log(`[syncFirebaseData] Sincronização concluída! Total de ${totalDocs} documentos transferidos.`);
      return { success: true, count: totalDocs };
    } catch (err) {
      console.error("[syncFirebaseData] Erro de sincronização entre bancos:", err);
      return { success: false, count: 0 };
    } finally {
      if (sourceApp) { try { await deleteApp(sourceApp); } catch (e) {} }
      if (targetApp) { try { await deleteApp(targetApp); } catch (e) {} }
    }
  };

  const timeoutPromise = new Promise<{ success: boolean; count: number }>((resolve) => {
    setTimeout(() => {
      console.warn("[syncFirebaseData] Timeout de 25s atingido. Prosseguindo com troca de banco...");
      resolve({ success: false, count: totalDocs });
    }, 25000);
  });

  return Promise.race([syncWorker(), timeoutPromise]);
}

export function getClientFirestore() {
  if (hasClientPermissionError) return null;
  if (firestoreInstance) {
    if (!isAuthenticated && !isAuthenticating) {
      triggerAnonymousAuth();
    }
    return firestoreInstance;
  }

  try {
    const config = getActiveFirebaseConfig();
    if (
      !config ||
      !config.projectId ||
      config.projectId === "remixed-project-id" ||
      config.projectId.includes("placeholder")
    ) {
      return null;
    }

    const app = getApps().length === 0 ? initializeApp(config) : getApp();
    const dbId = (config.firestoreDatabaseId && config.firestoreDatabaseId !== "(default)") ? config.firestoreDatabaseId : undefined;

    // Use memoryLocalCache so normal tabs never serve stale IndexedDB snapshots across reloads or multi-tab locks
    try {
      firestoreInstance = initializeFirestore(app, {
        localCache: memoryLocalCache()
      }, dbId);
    } catch (errInit) {
      // Fallback if already initialized in another mode
      firestoreInstance = dbId ? getFirestore(app, dbId) : getFirestore(app);
    }

    triggerAnonymousAuth();
    return firestoreInstance;
  } catch (err) {
    console.warn("[ClientFirebase] Erro ao inicializar Firestore:", err);
    return null;
  }
}

/**
 * Requirement 2: Direct writes (create, edit, import) go straight to document in Firestore collection.
 */
export async function saveDocToFirestore(colName: string, item: any): Promise<boolean> {
  const db = getClientFirestore();
  if (!db || !item) return false;
  try {
    const targetCol = COLLECTION_MAP[colName] || colName;
    const docId = getDocIdForCollection(targetCol, item);
    const cleanItem = JSON.parse(JSON.stringify(item));
    cleanItem.id = docId;

    const colCache = getColCache(targetCol);
    const newJson = canonicalJson(cleanItem);

    const docRef = doc(db, targetCol, docId);
    await setDoc(docRef, cleanItem);
    colCache.set(docId, newJson);
    return true;
  } catch (err) {
    console.warn(`[ClientFirebase] Erro ao salvar documento na coleção '${colName}':`, err);
    if (isPermissionError(err)) checkPermissionError(err);
    if (isQuotaError(err)) checkQuotaError(err);
    
    // Tenta uma segunda vez com pequeno recuo para contornar oscilação de rede móvel
    try {
      await new Promise(r => setTimeout(r, 400));
      const targetCol = COLLECTION_MAP[colName] || colName;
      const docId = getDocIdForCollection(targetCol, item);
      const cleanItem = JSON.parse(JSON.stringify(item));
      cleanItem.id = docId;
      const docRef = doc(db, targetCol, docId);
      await setDoc(docRef, cleanItem);
      getColCache(targetCol).set(docId, canonicalJson(cleanItem));
      persistColCache(targetCol);
      return true;
    } catch (retryErr) {
      console.error(`[ClientFirebase] Falha definitiva na escrita direta no Firestore:`, retryErr);
      return false;
    }
  }
}

export async function patchDocInFirestore(colName: string, docId: string, partialFields: any): Promise<boolean> {
  const db = getClientFirestore();
  if (!db || !docId || !partialFields) return false;
  try {
    const targetCol = COLLECTION_MAP[colName] || colName;
    const docRef = doc(db, targetCol, docId);
    const cleanFields = JSON.parse(JSON.stringify(partialFields));
    await setDoc(docRef, cleanFields, { merge: true });

    const colCache = getColCache(targetCol);
    const existingCachedStr = colCache.get(docId);
    if (existingCachedStr) {
      try {
        const existingObj = JSON.parse(existingCachedStr);
        const mergedObj = { ...existingObj, ...cleanFields };
        colCache.set(docId, canonicalJson(mergedObj));
      } catch (e) {
        colCache.set(docId, canonicalJson({ id: docId, ...cleanFields }));
      }
    } else {
      colCache.set(docId, canonicalJson({ id: docId, ...cleanFields }));
    }
    return true;
  } catch (err) {
    console.warn(`[ClientFirebase] Erro ao atualizar documento parcial '${docId}' na coleção '${colName}':`, err);
    if (isPermissionError(err)) checkPermissionError(err);
    if (isQuotaError(err)) checkQuotaError(err);
    return false;
  }
}

export async function deleteDocFromFirestore(colName: string, docId: string): Promise<boolean> {
  const db = getClientFirestore();
  if (!db || !docId) return false;
  try {
    const targetCol = COLLECTION_MAP[colName] || colName;
    const docRef = doc(db, targetCol, docId);
    await deleteDoc(docRef);
    getColCache(targetCol).delete(docId);
    persistColCache(targetCol);
    return true;
  } catch (err) {
    console.warn(`[ClientFirebase] Erro ao deletar documento '${docId}' da coleção '${colName}':`, err);
    if (isPermissionError(err)) checkPermissionError(err);
    if (isQuotaError(err)) checkQuotaError(err);
    return false;
  }
}

export async function deleteDocsFromFirestore(colName: string, docIds: string[]): Promise<boolean> {
  const db = getClientFirestore();
  const uniqueIds = Array.from(new Set((docIds || []).map(id => String(id || '').trim()).filter(Boolean)));
  if (!db || uniqueIds.length === 0) return false;
  try {
    const targetCol = COLLECTION_MAP[colName] || colName;
    const colCache = getColCache(targetCol);
    const batchSize = 400;
    for (let i = 0; i < uniqueIds.length; i += batchSize) {
      const chunk = uniqueIds.slice(i, i + batchSize);
      const batch = writeBatch(db);
      chunk.forEach(id => {
        batch.delete(doc(db, targetCol, id));
      });
      await batch.commit();
      chunk.forEach(id => colCache.delete(id));
    }
    persistColCache(targetCol);
    return true;
  } catch (err) {
    console.warn(`[ClientFirebase] Erro ao deletar lote na coleção '${colName}':`, err);
    if (isPermissionError(err)) checkPermissionError(err);
    if (isQuotaError(err)) checkQuotaError(err);
    return false;
  }
}

export async function saveDocsToFirestore(colName: string, items: any[], syncDeletions: boolean = false, forceWrite: boolean = false): Promise<boolean> {
  const db = getClientFirestore();
  if (!db || !items) return false;
  try {
    const targetCol = COLLECTION_MAP[colName] || colName;
    const colCache = getColCache(targetCol);

    const currentDocIds = new Set<string>();
    const opsToSet: Array<{ id: string; data: any; json: string }> = [];

    // Filter only NEW or MODIFIED items using deterministic canonical JSON without cloning untouched docs
    for (const rawItem of items) {
      if (!rawItem) continue;
      const docId = getDocIdForCollection(targetCol, rawItem);
      currentDocIds.add(docId);

      const preservedId = targetCol === "users" && rawItem.id ? rawItem.id : docId;
      const candidate = rawItem.id === preservedId ? rawItem : { ...rawItem, id: preservedId };
      const newJson = canonicalJson(candidate);
      const cachedJson = colCache.get(docId);

      if (forceWrite || cachedJson !== newJson) {
        const cleanItem = JSON.parse(JSON.stringify(candidate));
        cleanItem.id = preservedId;
        opsToSet.push({ id: docId, data: cleanItem, json: newJson });
      }
    }

    let idsToDelete: string[] = [];
    if (syncDeletions) {
      // Check deletions against known keys in colCache (0 extra read operations!)
      for (const cachedId of Array.from(colCache.keys())) {
        if (!currentDocIds.has(cachedId)) {
          idsToDelete.push(cachedId);
        }
      }
    }

    const allOps: Array<{ type: 'set' | 'delete'; id: string; data?: any; json?: string }> = [
      ...opsToSet.map(op => ({ type: 'set' as const, id: op.id, data: op.data, json: op.json })),
      ...idsToDelete.map(id => ({ type: 'delete' as const, id }))
    ];

    // If nothing changed and nothing was deleted, return immediately (0 reads, 0 writes!)
    if (allOps.length === 0) {
      return true;
    }

    const batchSize = 400;
    for (let i = 0; i < allOps.length; i += batchSize) {
      const chunk = allOps.slice(i, i + batchSize);
      const batch = writeBatch(db);
      chunk.forEach(op => {
        const docRef = doc(db, targetCol, op.id);
        if (op.type === 'set') {
          batch.set(docRef, op.data);
        } else {
          batch.delete(docRef);
        }
      });
      await batch.commit();

      // Update in-memory + session cache after successful commit
      chunk.forEach(op => {
        if (op.type === 'set' && op.json) {
          colCache.set(op.id, op.json);
        } else if (op.type === 'delete') {
          colCache.delete(op.id);
        }
      });
    }
    persistColCache(targetCol);
    return true;
  } catch (err) {
    console.warn(`[ClientFirebase] Erro ao salvar documentos na coleção '${colName}':`, err);
    if (isPermissionError(err)) checkPermissionError(err);
    if (isQuotaError(err)) checkQuotaError(err);
    return false;
  }
}

export async function saveTargetedBatchToFirestore(
  operations: Array<{ colName: string; item: any }>,
  timeoutMs: number = 6000
): Promise<{ ok: boolean; syncedToServer: boolean }> {
  const db = getClientFirestore();
  if (!db || !operations || operations.length === 0) {
    return { ok: false, syncedToServer: false };
  }

  const preparedOps = operations
    .filter(op => op && op.colName && op.item)
    .map(op => {
      const targetCol = COLLECTION_MAP[op.colName] || op.colName;
      const cleanItem = JSON.parse(JSON.stringify(op.item));
      const docId = getDocIdForCollection(targetCol, cleanItem);
      if (targetCol !== "users" || !cleanItem.id) {
        cleanItem.id = docId;
      }
      return {
        targetCol,
        docId,
        data: cleanItem,
        json: canonicalJson(cleanItem)
      };
    });

  if (preparedOps.length === 0) {
    return { ok: true, syncedToServer: true };
  }

  let settled = false;

  const commitWork = async (): Promise<{ ok: boolean; syncedToServer: boolean }> => {
    try {
      const batchSize = 400;
      for (let i = 0; i < preparedOps.length; i += batchSize) {
        const chunk = preparedOps.slice(i, i + batchSize);
        const batch = writeBatch(db);
        chunk.forEach(op => {
          const docRef = doc(db, op.targetCol, op.docId);
          batch.set(docRef, op.data);
        });
        await batch.commit();

        chunk.forEach(op => {
          getColCache(op.targetCol).set(op.docId, op.json);
        });
      }
      markSyncSuccess();
      settled = true;
      return { ok: true, syncedToServer: true };
    } catch (err) {
      console.warn("[ClientFirebase] Erro no commit em lote direcionado:", err);
      if (isPermissionError(err)) checkPermissionError(err);
      if (isQuotaError(err)) checkQuotaError(err);
      settled = true;
      return { ok: false, syncedToServer: false };
    }
  };

  const timeoutGuard = new Promise<{ ok: boolean; syncedToServer: boolean }>((resolve) => {
    setTimeout(() => {
      if (!settled) {
        console.warn("[ClientFirebase] Timeout aguardando confirmação do servidor; gravação seguirá em fila local.");
        resolve({ ok: true, syncedToServer: false });
      }
    }, timeoutMs);
  });

  return Promise.race([commitWork(), timeoutGuard]);
}

export async function saveDirectlyToFirestore(payload: any, forceWrite: boolean = false, syncDeletions: boolean = false): Promise<boolean> {
  const db = getClientFirestore();
  if (!db || !payload || hasClientPermissionError) return false;
  try {
    const savePromise = (async () => {
      const keys = Object.keys(payload);
      const results = await Promise.all(
        keys.map(async (key): Promise<boolean> => {
          const colName = COLLECTION_MAP[key] || key;
          const rawData = payload[key];
          if (rawData === undefined) return true;

          if (colName === "customManual") {
            const docRef = doc(db, "customManual", "main");
            const htmlContent = typeof rawData === "string" ? rawData : rawData?.html || rawData?.content || "";
            await setDoc(docRef, { html: htmlContent, updatedAt: new Date().toISOString() });
            return true;
          }

          if (Array.isArray(rawData)) {
            return await saveDocsToFirestore(colName, rawData, syncDeletions, forceWrite);
          }

          return true;
        })
      );
      return results.every(Boolean);
    })();

    const timeoutPromise = new Promise<boolean>((resolve) => {
      setTimeout(() => {
        console.warn("[ClientFirebase] Timeout (15s) ao aguardar confirmação de gravação no Firestore; acionando fallback/servidor.");
        resolve(false);
      }, 15000);
    });

    const ok = await Promise.race([savePromise, timeoutPromise]);
    if (ok) {
      markSyncSuccess();
    }
    return ok;
  } catch (err) {
    console.warn("[ClientFirebase] Erro ao persistir no Firestore:", err);
    if (isPermissionError(err)) checkPermissionError(err, OperationType.WRITE, "batch");
    if (isQuotaError(err)) checkQuotaError(err);
    return false;
  }
}

// --- Gerente de reconexão dos listeners em tempo real ----------------------
// ANTES: cada uma das 15 coleções tinha um único onSnapshot que, ao dar
// erro (rede instável, stream expirado, permission-denied pontual etc.),
// simplesmente MORRIA - o SDK do Firestore não tenta de novo sozinho depois
// que o callback de erro do onSnapshot é chamado, e nada aqui reanexava o
// listener. Isso fazia com que, "depois de um tempo", uma ou mais coleções
// parassem de atualizar silenciosamente (sem nenhum aviso na tela), até o
// usuário recarregar o app manualmente.
//
// Agora cada coleção tem sua própria reanexação com backoff exponencial
// (1s, 2s, 4s... até 30s), independente das outras, e existe um watchdog
// que força a reconexão completa se nenhuma sincronização acontecer por
// muito tempo (cobre o caso raro do stream travar sem chamar o erro).
let reconnectGeneration = 0;
let activeOnUpdateCallback: ((db: any) => void) | null = null;
let activeUnsubscribes: Record<string, () => void> = {};
const COLLECTION_RETRY_STATE: Record<string, { attempts: number; timer: any }> = {};
let watchdogInterval: any = null;
let reattachRequestListenerAttached = false;

function resetCollectionRetryState(colName: string) {
  const prev = COLLECTION_RETRY_STATE[colName];
  if (prev?.timer) clearTimeout(prev.timer);
  COLLECTION_RETRY_STATE[colName] = { attempts: 0, timer: null };
}

const MAX_COLLECTION_RETRY_DELAY_MS = 30000;

function scheduleCollectionRetry(colName: string, generation: number, attach: (c: string) => void) {
  const state = COLLECTION_RETRY_STATE[colName] || { attempts: 0, timer: null };
  if (state.timer) return; // já existe uma tentativa agendada para essa coleção
  const delay = Math.min(MAX_COLLECTION_RETRY_DELAY_MS, 1000 * Math.pow(2, state.attempts));
  state.attempts++;
  state.timer = setTimeout(() => {
    state.timer = null;
    if (generation !== reconnectGeneration) return; // essa inscrição já foi encerrada/substituída
    attach(colName);
  }, delay);
  COLLECTION_RETRY_STATE[colName] = state;
}

function attachReattachRequestListener() {
  if (reattachRequestListenerAttached || typeof window === "undefined") return;
  reattachRequestListenerAttached = true;
  // Disparado quando uma flag global (permissão/cota/autenticação) se
  // recupera - qualquer coleção que ainda esteja esperando seu backoff
  // é reanexada na hora, em vez de esperar o timer correr.
  window.addEventListener('firestore_request_reattach', () => {
    forceReconnect();
  });
  window.addEventListener('online', () => {
    console.log("[ClientFirebase] Conexão de rede restabelecida. Revalidando ouvintes em tempo real...");
    forceReconnect();
  });
}

const WATCHDOG_INTERVAL_MS = 30000;
let activeAttachFn: ((colName: string) => void) | null = null;

function startConnectionWatchdog() {
  if (watchdogInterval || typeof window === "undefined") return;
  watchdogInterval = setInterval(() => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    if (typeof document !== "undefined" && document.visibilityState !== 'visible') return;
    if (!activeOnUpdateCallback) return;
    const skipSet = new Set(activeSubscribeOptions?.skipCollections || []);
    const activeCount = Object.keys(activeUnsubscribes).length;
    if (activeCount === 0 && TRACKED_COLLECTIONS.length > 0) {
      console.warn(`[ClientFirebase] Listeners do Firestore vazios. Restaurando escuta em tempo real...`);
      forceReconnect();
      return;
    }
    // Re-attach any individual dropped collection listener (e.g. importedRoutes or audits) without waiting for all 18 to drop
    if (activeAttachFn && !hasClientPermissionError) {
      TRACKED_COLLECTIONS.forEach((colName) => {
        if (skipSet.has(colName)) return;
        const retryState = COLLECTION_RETRY_STATE[colName];
        if (!activeUnsubscribes[colName] && !retryState?.timer) {
          console.warn(`[ClientFirebase] Listener da coleção '${colName}' ausente. Reanexando...`);
          activeAttachFn?.(colName);
        }
      });
    }
  }, WATCHDOG_INTERVAL_MS);
}

function stopConnectionWatchdog() {
  if (watchdogInterval) {
    clearInterval(watchdogInterval);
    watchdogInterval = null;
  }
}

/**
 * Força o encerramento e a reconstrução de TODOS os listeners em tempo
 * real, reaproveitando o último callback registrado. Chamada automaticamente
 * pelo watchdog e ao restaurar permissão/cota/autenticação, e também deve
 * ser chamada manualmente quando o app volta ao primeiro plano
 * (ver o handler de visibilitychange em App.tsx).
 */
let activeSubscribeOptions: { skipCollections?: string[] } | undefined = undefined;

export function forceReconnect(): void {
  if (!activeOnUpdateCallback) return;
  subscribeToFirestore(activeOnUpdateCallback, activeSubscribeOptions);
}

/**
 * Requirement 3: Real-time queries straight from Firestore collections.
 * Seed default initial values directly to Firestore if collections are empty.
 */
export function subscribeToFirestore(
  onUpdate: (db: any) => void,
  options?: { skipCollections?: string[] }
): () => void {
  const db = getClientFirestore();
  if (!db) return () => {};

  const myGeneration = ++reconnectGeneration;
  activeOnUpdateCallback = onUpdate;
  activeSubscribeOptions = options;
  const skipSet = new Set(options?.skipCollections || []);

  // Encerra qualquer inscrição/tentativa agendada da geração anterior antes de recomeçar
  Object.values(activeUnsubscribes).forEach((unsub) => { try { unsub(); } catch (e) {} });
  activeUnsubscribes = {};
  Object.values(COLLECTION_RETRY_STATE).forEach((s) => { if (s.timer) clearTimeout(s.timer); });

  console.log("[ClientFirebase] Inscrevendo para atualizações em tempo real nas coleções do Firestore...");

  const combinedDb: Record<string, any> = {
    users: [],
    drivers: [],
    vehicles: [],
    products: [],
    activeAssets: [],
    audits: [],
    vales: [],
    returnForecasts: [],
    fiscalAlerts: [],
    importedRoutes: [],
    audit_logs: [],
    auditLogs: [],
    customManual: "",
    empilhadores: [],
    carregamentoProcesses: [],
    controleSobras: [],
    fiveSEntries: [],
    safetyReports: [],
    blitzEntries: [],
    zeroBreakDeclarations: []
  };

  // Per-collection materialized item maps so incremental snapshots only parse changed docs
  const colItemsMaps: Record<string, Map<string, any>> = {};
  const initializedCollections = new Set<string>();

  const normalizeCollectionDoc = (colName: string, docId: string, data: any) => {
    const resolvedId = colName === "users" ? (data?.id || docId) : docId;
    const itemWithId = { ...data, id: resolvedId };
    if (colName === "audits") {
      return {
        ...itemWithId,
        items: Array.isArray(data.items) ? data.items : [],
        assets: Array.isArray(data.assets) ? data.assets : [],
        history: Array.isArray(data.history) ? data.history : [],
        unifiedMaps: Array.isArray(data.unifiedMaps) ? data.unifiedMaps : [],
      };
    }
    return itemWithId;
  };

  const attach = (colName: string) => {
    if (myGeneration !== reconnectGeneration) return; // geração substituída - não faz nada
    try {
      if (colName === "customManual") {
        const docRef = doc(db, "customManual", "main");
        const unsub = onSnapshot(docRef, (docSnap) => {
          if (myGeneration !== reconnectGeneration) return;
          resetCollectionRetryState(colName);
          markCollectionSyncSuccess(colName);
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent('firestore_synced', { detail: { time: lastSuccessfulSyncTime, colName } }));
          }
          if (docSnap.exists()) {
            const data = docSnap.data();
            combinedDb.customManual = data.html || data.content || "";
          } else {
            combinedDb.customManual = "";
            fetch('/api/db')
              .then(res => res.ok ? res.json() : null)
              .then(resData => {
                if (resData?.db?.customManual) {
                  setDoc(docRef, { html: resData.db.customManual, updatedAt: new Date().toISOString() }).catch(() => {});
                }
              }).catch(() => {});
          }
          onUpdate({ customManual: combinedDb.customManual });
        }, (error) => handleSubscriptionError(error, colName, myGeneration, attach));
        activeUnsubscribes[colName] = unsub;
      } else {
        const collRef = collection(db, colName);
        const unsub = onSnapshot(collRef, (snapshot) => {
          if (myGeneration !== reconnectGeneration) return;
          resetCollectionRetryState(colName);
          markCollectionSyncSuccess(colName);
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent('firestore_synced', { detail: { time: lastSuccessfulSyncTime, colName } }));
          }

          // Seed consolidated historical + default records when server collections are empty (unless platform was explicitly reset)
          const wasExplicitlyReset = typeof window !== 'undefined' && localStorage.getItem('logiroute_explicit_reset') === 'true';
          if (
            !wasExplicitlyReset &&
            !snapshot.metadata.fromCache &&
            snapshot.empty &&
            (colName === "users" ||
              colName === "drivers" ||
              colName === "vehicles" ||
              colName === "products" ||
              colName === "activeAssets" ||
              colName === "audits" ||
              colName === "importedRoutes" ||
              colName === "fiscalAlerts")
          ) {
            fetchAndMergeClientRecoverySources()
              .then(({ db: recoveredDb }) => {
                const itemsToSeed = Array.isArray(recoveredDb[colName]) && recoveredDb[colName].length > 0
                  ? recoveredDb[colName]
                  : (colName === "users" ? DEFAULT_USERS :
                     colName === "drivers" ? DEFAULT_DRIVERS :
                     colName === "vehicles" ? DEFAULT_VEHICLES :
                     colName === "products" ? DEFAULT_PRODUCTS :
                     colName === "activeAssets" ? DEFAULT_ACTIVE_ASSETS : []);

                if (itemsToSeed && itemsToSeed.length > 0) {
                  combinedDb[colName] = itemsToSeed;
                  onUpdate({ [colName]: itemsToSeed });
                  saveDocsToFirestore(colName, itemsToSeed);
                }
              })
              .catch(() => {
                if (colName === "users" && DEFAULT_USERS.length > 0) {
                  saveDocsToFirestore("users", DEFAULT_USERS);
                } else if (colName === "drivers" && DEFAULT_DRIVERS.length > 0) {
                  saveDocsToFirestore("drivers", DEFAULT_DRIVERS);
                } else if (colName === "vehicles" && DEFAULT_VEHICLES.length > 0) {
                  saveDocsToFirestore("vehicles", DEFAULT_VEHICLES);
                } else if (colName === "products" && DEFAULT_PRODUCTS.length > 0) {
                  saveDocsToFirestore("products", DEFAULT_PRODUCTS);
                } else if (colName === "activeAssets" && DEFAULT_ACTIVE_ASSETS.length > 0) {
                  saveDocsToFirestore("activeAssets", DEFAULT_ACTIVE_ASSETS);
                }
              });
          }

          const targetCol = COLLECTION_MAP[colName] || colName;
          const colCache = getColCache(targetCol);
          if (!colItemsMaps[colName]) {
            colItemsMaps[colName] = new Map<string, any>();
          }
          const itemsMap = colItemsMaps[colName];

          const changes = snapshot.docChanges();
          const isInitial = !initializedCollections.has(colName);

          if (isInitial || changes.length >= snapshot.docs.length) {
            initializedCollections.add(colName);
            itemsMap.clear();
            const currentServerIds = new Set<string>();
            snapshot.docs.forEach((d) => {
              const data = d.data();
              const docId = d.id;
              currentServerIds.add(docId);
              const rawWithId = { ...data, id: docId };
              colCache.set(docId, canonicalJson(rawWithId));
              itemsMap.set(docId, normalizeCollectionDoc(colName, docId, data));
            });
            for (const cachedId of Array.from(colCache.keys())) {
              if (!currentServerIds.has(cachedId)) {
                colCache.delete(cachedId);
              }
            }
          } else {
            // Incremental update: only parse & canonicalize documents that actually changed
            if (changes.length === 0) return;
            for (const change of changes) {
              const docId = change.doc.id;
              if (change.type === "removed") {
                itemsMap.delete(docId);
                colCache.delete(docId);
              } else {
                const data = change.doc.data();
                const rawWithId = { ...data, id: docId };
                colCache.set(docId, canonicalJson(rawWithId));
                itemsMap.set(docId, normalizeCollectionDoc(colName, docId, data));
              }
            }
          }

          const items = Array.from(itemsMap.values());

          if (colName === "auditLogs") {
            combinedDb.auditLogs = items;
            combinedDb.audit_logs = items;
            onUpdate({ auditLogs: items, audit_logs: items });
          } else {
            combinedDb[colName] = items;
            onUpdate({ [colName]: items });
          }
        }, (error) => handleSubscriptionError(error, colName, myGeneration, attach));
        activeUnsubscribes[colName] = unsub;
      }
    } catch (err) {
      handleSubscriptionError(err, colName, myGeneration, attach);
    }
  };

  activeAttachFn = attach;

  const startListeners = () => {
    if (myGeneration !== reconnectGeneration || hasClientPermissionError) return;
    TRACKED_COLLECTIONS.forEach((colName) => {
      if (skipSet.has(colName)) return;
      resetCollectionRetryState(colName);
      attach(colName);
    });
    attachReattachRequestListener();
    startConnectionWatchdog();
  };

  // Aguarda breve tentativa de autenticação anônima antes de abrir onSnapshot
  // para evitar erros permission-denied imediatos caso as regras exijam request.auth != null
  if (isAuthenticated || anonymousAuthUnsupported || initialAuthSettled) {
    startListeners();
  } else {
    ensureAuthReady(3500).finally(() => {
      startListeners();
    });
  }

  return () => {
    if (myGeneration === reconnectGeneration) {
      activeOnUpdateCallback = null;
      activeAttachFn = null;
      stopConnectionWatchdog();
      Object.values(activeUnsubscribes).forEach((unsub) => {
        try {
          unsub();
        } catch (e) {}
      });
      activeUnsubscribes = {};
      Object.values(COLLECTION_RETRY_STATE).forEach((s) => { if (s.timer) clearTimeout(s.timer); });
    }
  };
}

function handleSubscriptionError(error: any, colName: string, generation: number, attach: (c: string) => void) {
  delete activeUnsubscribes[colName];
  if (isPermissionError(error)) {
    checkPermissionError(error, OperationType.LIST, colName);
  } else if (isQuotaError(error)) {
    checkQuotaError(error);
  } else {
    console.warn(`[ClientFirebase] Listener da coleção '${colName}' caiu (${error?.code || error}). Reagendando...`);
  }
  if (generation === reconnectGeneration && !hasClientPermissionError) {
    scheduleCollectionRetry(colName, generation, attach);
  }
}

export async function fetchCollectionsFromFirestore(colNames: string[]): Promise<Record<string, any> | null> {
  const db = getClientFirestore();
  if (!db || !Array.isArray(colNames) || colNames.length === 0) return null;
  const result: Record<string, any> = {};
  try {
    await Promise.all(
      colNames.map(async (colName) => {
        try {
          const targetCol = COLLECTION_MAP[colName] || colName;
          const snap = await getDocs(collection(db, targetCol));
          const colCache = getColCache(targetCol);
          const currentServerIds = new Set<string>();
          const items = snap.docs.map((d) => {
            const data = d.data();
            const docId = d.id;
            currentServerIds.add(docId);
            const itemWithId = { ...data, id: docId };
            colCache.set(docId, canonicalJson(itemWithId));
            if (targetCol === "audits") {
              return {
                ...itemWithId,
                items: Array.isArray(data.items) ? data.items : [],
                assets: Array.isArray(data.assets) ? data.assets : [],
                history: Array.isArray(data.history) ? data.history : [],
                unifiedMaps: Array.isArray(data.unifiedMaps) ? data.unifiedMaps : [],
              };
            }
            return itemWithId;
          });
          for (const cachedId of Array.from(colCache.keys())) {
            if (!currentServerIds.has(cachedId)) {
              colCache.delete(cachedId);
            }
          }
          result[targetCol] = items;
          markCollectionSyncSuccess(targetCol);
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent('firestore_synced', { detail: { time: lastSuccessfulSyncTime, colName: targetCol } }));
          }
        } catch (err) {
          if (isPermissionError(err)) {
            checkPermissionError(err, OperationType.LIST, colName);
          } else {
            checkQuotaError(err);
          }
        }
      })
    );
    return Object.keys(result).length > 0 ? result : null;
  } catch {
    return null;
  }
}

export async function fetchDirectlyFromFirestore(): Promise<any> {
  const db = getClientFirestore();
  if (!db) return null;

  const combinedDb: Record<string, any> = {
    users: [],
    drivers: [],
    vehicles: [],
    products: [],
    activeAssets: [],
    audits: [],
    vales: [],
    returnForecasts: [],
    fiscalAlerts: [],
    importedRoutes: [],
    audit_logs: [],
    auditLogs: [],
    customManual: "",
    empilhadores: [],
    carregamentoProcesses: [],
    controleSobras: [],
    fiveSEntries: [],
    safetyReports: [],
    blitzEntries: [],
    zeroBreakDeclarations: []
  };

  try {
    const promises = TRACKED_COLLECTIONS.map(async (colName) => {
      try {
        if (colName === "customManual") {
          const docRef = doc(db, "customManual", "main");
          const snap = await getDoc(docRef);
          if (snap.exists()) {
            const data = snap.data();
            combinedDb.customManual = data.html || data.content || "";
          }
        } else {
          const collRef = collection(db, colName);
          const snap = await getDocs(collRef);
          const targetCol = COLLECTION_MAP[colName] || colName;
          const colCache = getColCache(targetCol);
          const items = snap.docs.map((d) => {
            const data = d.data();
            const itemWithId = { ...data, id: d.id };
            colCache.set(d.id, canonicalJson(itemWithId));
            if (colName === "audits") {
              return {
                ...itemWithId,
                items: Array.isArray(data.items) ? data.items : [],
                assets: Array.isArray(data.assets) ? data.assets : [],
                history: Array.isArray(data.history) ? data.history : [],
                unifiedMaps: Array.isArray(data.unifiedMaps) ? data.unifiedMaps : [],
              };
            }
            return itemWithId;
          });
          if (colName === "auditLogs") {
            combinedDb.auditLogs = items;
            combinedDb.audit_logs = items;
          } else {
            combinedDb[colName] = items;
          }
        }
      } catch (err) {
        if (isPermissionError(err)) {
          checkPermissionError(err);
        } else {
          checkQuotaError(err);
        }
      }
    });

    await Promise.all(promises);
    lastSuccessfulSyncTime = Date.now();
    return combinedDb;
  } catch (e) {
    return null;
  }
}

export async function getGeminiKeyFromFirestore(): Promise<string | null> {
  const db = getClientFirestore();
  if (!db) return null;
  try {
    const docRef = doc(db, "app_state", "gemini_config");
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return snap.data()?.apiKey || null;
    }
  } catch (e) {}
  return null;
}

export async function saveGeminiKeyToFirestore(apiKey: string): Promise<boolean> {
  const db = getClientFirestore();
  if (!db) return false;
  try {
    const docRef = doc(db, "app_state", "gemini_config");
    await setDoc(docRef, { apiKey: apiKey });
    return true;
  } catch (e) {}
  return false;
}