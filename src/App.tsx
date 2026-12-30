import React, { useState, useEffect, useRef } from 'react';
import { User, Driver, Vehicle, Product, ActiveAsset, AuditSession, ReturnForecast, FiscalAlert, ImportedRoute, Vale, Empilhador, CarregamentoProcess, ControleSobraItem, FiveSEntry, SafetyReport, BlitzRefugoEntry, ZeroBreakDeclaration, normalizeMapCode } from './types';
import { DEFAULT_PRODUCTS, DEFAULT_USERS, DEFAULT_EMPILHADORES, DEFAULT_CARREGAMENTOS, deduplicateUsersComprehensive } from './data';
import { ImageDB } from './imageDb';
import { isClientFirebaseActive, fetchDirectlyFromFirestore, fetchCollectionsFromFirestore, saveDirectlyToFirestore, saveTargetedBatchToFirestore, deleteDocFromFirestore, subscribeToFirestore, getClientAuthError, getIsFirestoreQuotaExceeded, setFirestoreQuotaExceeded, getActiveFirebaseConfig, switchActiveFirebaseConfig, forceReconnect, getLastSuccessfulSyncTime, getLastCollectionSyncTime } from './clientFirebase';
import { fetchAndMergeClientRecoverySources, mergeHistoricalDbDatasets, mergeIncrementalDbUpdate } from './utils/retroactiveRecovery';
import Header from './components/Header';
import ConferenteView from './components/ConferenteView';
import FiscalView from './components/FiscalView';
import GestorDashboard from './components/GestorDashboard';
import LoginView from './components/LoginView';
import MonitoramentoView from './components/MonitoramentoView';
import EmpilhadorView from './components/EmpilhadorView';
import ExportDataView from './components/ExportDataView';
import PlatformManual from './components/PlatformManual';
import AIAgentChat from './components/AIAgentChat';
import ControleSobrasView from './components/ControleSobrasView';
import LigaView from './components/LigaView';
import Sidebar from './components/Sidebar';
import { DatabaseScheduleBanner } from './components/DatabaseScheduleBanner';
import { ClipboardCheck, ShieldCheck, BarChart3, AlertCircle, Bell, CheckCircle2, Settings, RefreshCw, Layers } from 'lucide-react';

export default function App() {
  const lastWriteTime = useRef<number>(0);
  const lastWriteByKeyRef = useRef<Record<string, number>>({});
  const pendingUpdatesRef = useRef<any>({});
  const pushTimeoutRef = useRef<any>(null);
  const lastSyncAlertTime = useRef<number>(0);
  const applyDirectDbRef = useRef<(db: any) => void>(() => {});

  // Database states loaded from AppStore (direct from live database without stale cache)
  const [users, setUsers] = useState<User[]>(DEFAULT_USERS);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [products, setProducts] = useState<Product[]>(DEFAULT_PRODUCTS);
  const [activeAssets, setActiveAssets] = useState<ActiveAsset[]>([]);
  const [audits, setAudits] = useState<AuditSession[]>([]);
  const [vales, setVales] = useState<Vale[]>([]);
  const [empilhadores, setEmpilhadores] = useState<Empilhador[]>(() => {
    // Deduplicate and sanitize default list on boot
    const seen = new Set<string>();
    return DEFAULT_EMPILHADORES.filter(e => {
      if (!e) return false;
      const k = (e.id || e.matricula || e.name || '').trim().toLowerCase();
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  });
  const [carregamentos, setCarregamentos] = useState<CarregamentoProcess[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [customManualHTML, setCustomManualHTML] = useState<string>('');
  const [controleSobras, setControleSobras] = useState<ControleSobraItem[]>(() => {
    try {
      const saved = localStorage.getItem('logiroute_cached_controle_sobras');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('logiroute_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleSidebar = () => {
    setSidebarCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem('logiroute_sidebar_collapsed', String(next));
      } catch {}
      return next;
    });
  };

  const handleSaveControleSobras = (newSobras: ControleSobraItem[]) => {
    setControleSobras(newSobras);
    try {
      localStorage.setItem('logiroute_cached_controle_sobras', JSON.stringify(newSobras));
    } catch {}
    pushDatabaseToServer({ controleSobras: newSobras });
  };

  // Forecasts and Notifications
  const [returnForecasts, setReturnForecasts] = useState<ReturnForecast[]>([]);
  const [fiscalAlerts, setFiscalAlerts] = useState<FiscalAlert[]>([]);
  const [importedRoutes, setImportedRoutes] = useState<ImportedRoute[]>([]);

  const auditsRef = useRef<AuditSession[]>(audits);
  const importedRoutesRef = useRef<ImportedRoute[]>(importedRoutes);
  const driversRef = useRef<Driver[]>(drivers);
  const hasReceivedRemoteRoutesRef = useRef<boolean>(false);
  useEffect(() => { auditsRef.current = audits; }, [audits]);
  useEffect(() => { importedRoutesRef.current = importedRoutes; }, [importedRoutes]);
  useEffect(() => { driversRef.current = drivers; }, [drivers]);

  // Liga DPO State (5S, Relatos de Segurança, Blitz de Refugo, Declaração de Zero Quebras)
  const [fiveSEntries, setFiveSEntries] = useState<FiveSEntry[]>(() => {
    try {
      const saved = localStorage.getItem('ambev_liga_5s_entries');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [safetyReports, setSafetyReports] = useState<SafetyReport[]>(() => {
    try {
      const saved = localStorage.getItem('ambev_liga_safety_reports');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [blitzEntries, setBlitzEntries] = useState<BlitzRefugoEntry[]>(() => {
    try {
      const saved = localStorage.getItem('ambev_liga_blitz_entries');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [zeroBreakDeclarations, setZeroBreakDeclarations] = useState<ZeroBreakDeclaration[]>(() => {
    try {
      const saved = localStorage.getItem('ambev_liga_break_declarations');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Session & UI Navigation states with robust persistence (never arbitrarily revert to another user)
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const savedUserStr = localStorage.getItem('logiroute_authenticated_user');
      if (savedUserStr) {
        const parsed = JSON.parse(savedUserStr);
        if (parsed && parsed.id) return parsed;
      }
      const savedUserId = localStorage.getItem('logiroute_authenticated_user_id');
      if (savedUserId) {
        const found = DEFAULT_USERS.find(u => u.id === savedUserId || (u.username && u.username.toLowerCase() === savedUserId.toLowerCase()));
        if (found) return found;
      }
    } catch (e) {}
    return null;
  });
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return localStorage.getItem('logiroute_is_authenticated') === 'true';
  });
  const [activeTab, setActiveTab] = useState<string>(() => {
    try {
      let role = '';
      const savedUserStr = localStorage.getItem('logiroute_authenticated_user');
      if (savedUserStr) {
        const parsed = JSON.parse(savedUserStr);
        if (parsed?.role) role = parsed.role;
      }
      if (!role) {
        const savedUserId = localStorage.getItem('logiroute_authenticated_user_id');
        if (savedUserId) {
          const found = DEFAULT_USERS.find(u => u.id === savedUserId || (u.username && u.username.toLowerCase() === savedUserId.toLowerCase()));
          if (found?.role) role = found.role;
        }
      }
      const savedTab = localStorage.getItem('logiroute_active_tab');
      if (savedTab) {
        return savedTab;
      }
      if (role === 'empilhador') return 'carregamento';
      if (role === 'conferente') return 'conferencias';
      if (role === 'auxiliar_logistica' || role === 'financeiro') return 'reconciliacao';
      if (role === 'gestor') return 'dashboard';
      if (role === 'monitoramento') return 'monitoramento_view';
    } catch (e) {}
    return 'reconciliacao';
  });

  // Quota & Permission status state
  const [isQuotaExceeded, setIsQuotaExceeded] = useState(getIsFirestoreQuotaExceeded());
  const [clientPermissionDenied, setClientPermissionDenied] = useState(false);

  useEffect(() => {
    const handleQuotaExceeded = () => setIsQuotaExceeded(true);
    const handleQuotaRestored = () => setIsQuotaExceeded(false);
    const handlePermissionDenied = () => {
      setClientPermissionDenied(true);
      if (localStorage.getItem('logiroute_explicit_reset') !== 'true') {
        fetchAndMergeClientRecoverySources({
          audits: auditsRef.current,
          importedRoutes: importedRoutesRef.current,
          drivers: driversRef.current
        })
          .then(({ db }) => {
            applyDirectDbRef.current(db);
          })
          .catch(() => {});
      }
    };
    const handlePermissionRestored = () => setClientPermissionDenied(false);

    window.addEventListener('firestore_quota_exceeded', handleQuotaExceeded);
    window.addEventListener('firestore_quota_restored', handleQuotaRestored);
    window.addEventListener('client_firestore_permission_denied', handlePermissionDenied);
    window.addEventListener('client_firestore_permission_restored', handlePermissionRestored);

    return () => {
      window.removeEventListener('firestore_quota_exceeded', handleQuotaExceeded);
      window.removeEventListener('firestore_quota_restored', handleQuotaRestored);
      window.removeEventListener('client_firestore_permission_denied', handlePermissionDenied);
      window.removeEventListener('client_firestore_permission_restored', handlePermissionRestored);
    };
  }, []);

  // Trata o ciclo de vida do app ao voltar ao primeiro plano (aba visível ou retorno do app minimizado).
  // Usa forceReconnect() para revalidar os ouvintes onSnapshot apenas se a aba ficou oculta >= 10s,
  // evitando derrubar conexões saudáveis em trocas rápidas de janela.
  useEffect(() => {
    let hasMounted = false;
    let lastHiddenAt = 0;
    const handleVisibilityChange = () => {
      if (!hasMounted) {
        hasMounted = true;
        return;
      }
      if (document.visibilityState === 'hidden') {
        lastHiddenAt = Date.now();
        return;
      }
      if (document.visibilityState === 'visible') {
        const hiddenDurationMs = lastHiddenAt > 0 ? Date.now() - lastHiddenAt : 0;
        if (hiddenDurationMs >= 15000) {
          console.log('[App] App voltou ao primeiro plano - reconectando ouvintes em tempo real com Firestore...');
          forceReconnect();
        }
        if (isClientFirebaseActive()) {
          if (hiddenDurationMs >= 5000) {
            fetchCollectionsFromFirestore(['importedRoutes', 'audits', 'returnForecasts'])
              .then((partial) => {
                if (partial) {
                  applyDirectDbRef.current(partial);
                }
              })
              .catch(() => {});
          }
        } else {
          fetch('/api/db', { cache: 'no-store' })
            .then(res => res.ok ? res.json() : null)
            .then(data => {
              if (data?.success && data?.db) {
                applyDirectDbRef.current(data.db);
              }
            })
            .catch(() => {});
        }
      }
    };

    const timer = setTimeout(() => { hasMounted = true; }, 1000);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Theme state
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('logiroute_theme');
    return (saved === 'dark' || saved === 'light') ? saved : 'light';
  });

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('logiroute_theme', theme);
  }, [theme]);

  // Warning & Reset States
  const [hasShownDeadlinePopup, setHasShownDeadlinePopup] = useState<boolean>(false);
  const [acknowledgedSent, setAcknowledgedSent] = useState<string[]>(() => {
    const saved = localStorage.getItem('logiroute_acknowledged_sent_audits');
    return saved ? JSON.parse(saved) : [];
  });

  const handleResetPlatformData = async (skipConfirmation: boolean = false) => {
    if (!currentUser || currentUser.role !== 'gestor') {
      alert("Acesso Negado: Apenas usuários com perfil Gestor possuem permissão para redefinir a base de dados da plataforma.");
      return;
    }

    if (!skipConfirmation) {
      const firstConfirm = window.confirm(
        "⚠️ ATENÇÃO: ZERAR BASE DE DADOS DA PLATAFORMA ⚠️\n\n" +
        "Esta ação irá apagar permanentemente todas as rotas importadas, conferências, previsões, alertas e vales de TODOS os dispositivos conectados ao mesmo Firestore.\n\n" +
        "Deseja realmente prosseguir com o reset?"
      );
      if (!firstConfirm) return;

      const secondConfirm = window.confirm(
        "❗ CONFIRMAÇÃO FINAL DE SEGURANÇA ❗\n\n" +
        "Confirma novamente a exclusão completa e irreversível dos dados da plataforma?"
      );
      if (!secondConfirm) return;
    }

    // Clear major functional arrays in state
    setImportedRoutes([]);
    setAudits([]);
    setReturnForecasts([]);
    setFiscalAlerts([]);
    setVales([]);
    setControleSobras([]);

    // Clear IndexedDB photos
    try {
      await ImageDB.clearAllPhotos();
    } catch (e) {
      console.warn("Error clearing photos during platform reset:", e);
    }

    // Clear cached app state from localStorage & mark explicit reset
    try {
      localStorage.removeItem('logiroute_cached_app_db');
      localStorage.setItem('logiroute_explicit_reset', 'true');
    } catch (e) {}

    // Cancel pending throttled writes
    pendingUpdatesRef.current = {};
    if (pushTimeoutRef.current) {
      clearTimeout(pushTimeoutRef.current);
      pushTimeoutRef.current = null;
    }
    lastWriteTime.current = Date.now();

    const emptyPayload = {
      importedRoutes: [],
      audits: [],
      returnForecasts: [],
      fiscalAlerts: [],
      vales: [],
      controleSobras: [],
      _explicitlyReset: true
    };

    if (isClientFirebaseActive()) {
      await saveDirectlyToFirestore(emptyPayload, true, true);
    }

    try {
      await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ db: emptyPayload })
      });
    } catch (e) {
      console.warn("Reset server push error:", e);
    }

    // Broadcast reset event across browser tabs
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const channel = new BroadcastChannel('logiroute_sync');
        channel.postMessage({ type: 'RESET_PLATFORM' });
        channel.close();
      } catch (e) {}
    }

    if (!skipConfirmation) {
      alert("Base de dados da plataforma redefinida com sucesso.");
    }
  };

  const handleSaveCustomManual = (html: string) => {
    setCustomManualHTML(html);
    pushDatabaseToServer({ customManual: html });
  };

  const PENDING_SYNC_STORAGE_KEY = 'logiroute_pending_sync_payload';
  const PENDING_SYNC_TS_KEY = 'logiroute_pending_sync_ts';
  const PENDING_FS_KEYS_STORAGE_KEY = 'logiroute_pending_fs_keys';
  const pendingServerRetryRef = useRef<Record<string, any>>({});
  const pendingFirestoreRetryRef = useRef<Record<string, any>>({});
  const lastQuotaWarnRef = useRef<number>(0);

  const readPendingSyncQueue = (): Record<string, any> => {
    try {
      const raw = localStorage.getItem(PENDING_SYNC_STORAGE_KEY);
      if (!raw) return {};
      const ts = Number(localStorage.getItem(PENDING_SYNC_TS_KEY) || '0');
      const MAX_QUEUE_AGE_MS = 6 * 60 * 60 * 1000;
      if (!ts || Date.now() - ts > MAX_QUEUE_AGE_MS || raw.length > 1500000) {
        localStorage.removeItem(PENDING_SYNC_STORAGE_KEY);
        localStorage.removeItem(PENDING_SYNC_TS_KEY);
        localStorage.removeItem(PENDING_FS_KEYS_STORAGE_KEY);
        return {};
      }
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  };

  const readPendingFsKeys = (): string[] => {
    try {
      const raw = localStorage.getItem(PENDING_FS_KEYS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((k) => typeof k === 'string') : [];
    } catch {
      return [];
    }
  };

  const writePendingFsKeys = (keys: string[]) => {
    try {
      const unique = Array.from(new Set(keys.filter(Boolean)));
      if (unique.length === 0) {
        localStorage.removeItem(PENDING_FS_KEYS_STORAGE_KEY);
      } else {
        localStorage.setItem(PENDING_FS_KEYS_STORAGE_KEY, JSON.stringify(unique));
      }
    } catch {}
  };

  const writePendingSyncQueue = (updates: Record<string, any>) => {
    try {
      const existing = readPendingSyncQueue();
      const merged = mergeIncrementalDbUpdate(existing, updates);
      const serialized = JSON.stringify(merged);
      const nowStr = String(Date.now());
      try {
        if (serialized.length > 1500000) throw new Error('payload_too_large');
        localStorage.setItem(PENDING_SYNC_STORAGE_KEY, serialized);
        localStorage.setItem(PENDING_SYNC_TS_KEY, nowStr);
      } catch (quotaErr) {
        // Fallback: preserve only active/recent operational records so mobile browsers never bloat
        const cutoff = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const compact: Record<string, any> = {};
        if (Array.isArray(merged.audits)) {
          compact.audits = merged.audits.filter((a: any) => {
            if (!a) return false;
            const d = String(a.routeDate || a.arrivalDate || a.endTime || a.startTime || a.updatedAt || '').slice(0, 10);
            return a.status === 'conferido_fisico' || a.status === 'recontagem_finalizada' || a.status === 'em_aberto' || a.status === 'reconferencia' || !d || d >= cutoff;
          });
        }
        if (Array.isArray(merged.importedRoutes)) {
          compact.importedRoutes = merged.importedRoutes.filter((r: any) => {
            if (!r) return false;
            const d = String(r.routeDate || r.importedAt || r.updatedAt || '').slice(0, 10);
            return r.status !== 'fechado' || !d || d >= cutoff;
          });
        }
        if (Array.isArray(merged.fiscalAlerts)) {
          compact.fiscalAlerts = merged.fiscalAlerts.slice(0, 50);
        }
        try {
          localStorage.setItem(PENDING_SYNC_STORAGE_KEY, JSON.stringify(compact));
          localStorage.setItem(PENDING_SYNC_TS_KEY, nowStr);
        } catch {
          if (Date.now() - lastQuotaWarnRef.current > 30000) {
            lastQuotaWarnRef.current = Date.now();
            console.warn('[AppSync] Armazenamento local cheio; fila mantida apenas em memória até reconectar.', quotaErr);
          }
        }
      }
    } catch (e) {}
  };

  const clearKeysFromPendingSyncQueue = (flushedKeys: string[]) => {
    try {
      const existing = readPendingSyncQueue();
      let changed = false;
      flushedKeys.forEach((k) => {
        if (k in existing) {
          delete existing[k];
          changed = true;
        }
      });
      if (changed) {
        if (Object.keys(existing).length === 0) {
          localStorage.removeItem(PENDING_SYNC_STORAGE_KEY);
          localStorage.removeItem(PENDING_SYNC_TS_KEY);
        } else {
          localStorage.setItem(PENDING_SYNC_STORAGE_KEY, JSON.stringify(existing));
          localStorage.setItem(PENDING_SYNC_TS_KEY, String(Date.now()));
        }
      }
    } catch (e) {}
  };

  const postPayloadToServer = async (pld: any): Promise<boolean> => {
    const attempts = 3;
    let delay = 300;
    for (let i = 0; i < attempts; i++) {
      try {
        const res = await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            db: pld,
            user: currentUser ? { id: currentUser.id, name: currentUser.name, role: currentUser.role } : null
          })
        });
        if (res.ok) {
          return true;
        }
      } catch (err) {
        console.warn(`Tentativa ${i + 1} de salvar banco de dados falhou:`, err);
      }
      if (i < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, delay));
        delay *= 2;
      }
    }
    return false;
  };

  // Push changes to server & Firestore with persistent offline queue + dual-write resilience
  const pushDatabaseToServer = (updates: {
    users?: User[];
    drivers?: Driver[];
    vehicles?: Vehicle[];
    products?: Product[];
    activeAssets?: ActiveAsset[];
    audits?: AuditSession[];
    returnForecasts?: ReturnForecast[];
    fiscalAlerts?: FiscalAlert[];
    importedRoutes?: ImportedRoute[];
    vales?: Vale[];
    empilhadores?: Empilhador[];
    carregamentos?: CarregamentoProcess[];
    carregamentoProcesses?: CarregamentoProcess[];
    customManual?: string;
    controleSobras?: ControleSobraItem[];
    fiveSEntries?: FiveSEntry[];
    safetyReports?: SafetyReport[];
    blitzEntries?: BlitzRefugoEntry[];
    zeroBreakDeclarations?: ZeroBreakDeclaration[];
  }, immediate: boolean = false) => {
    const writeNow = Date.now();
    lastWriteTime.current = writeNow;
    if ((updates.audits && updates.audits.length > 0) || (updates.importedRoutes && updates.importedRoutes.length > 0)) {
      try { localStorage.removeItem('logiroute_explicit_reset'); } catch (e) {}
    }
    Object.keys(updates).forEach((k) => {
      if ((updates as any)[k] !== undefined) {
        lastWriteByKeyRef.current[k] = writeNow;
      }
    });

    // Accumulate atomically + safeguard immediately in localStorage queue
    pendingUpdatesRef.current = {
      ...pendingUpdatesRef.current,
      ...updates
    };
    writePendingSyncQueue(updates as Record<string, any>);

    if (pushTimeoutRef.current) {
      clearTimeout(pushTimeoutRef.current);
      pushTimeoutRef.current = null;
    }

    const flushNow = async () => {
      const payload = { ...pendingUpdatesRef.current };
      pendingUpdatesRef.current = {};
      pushTimeoutRef.current = null;

      const payloadKeys = Object.keys(payload);
      if (payloadKeys.length === 0) return;

      let fsSuccess = false;
      let srvSuccess = false;
      const fsNeeded = isClientFirebaseActive() && !clientPermissionDenied;

      if (fsNeeded) {
        const [fsRes, srvRes] = await Promise.all([
          saveDirectlyToFirestore(payload, false, false).catch((err) => {
            console.warn('[ClientFirebase] Erro ao sincronizar diretamente com o Firestore:', err);
            return false;
          }),
          postPayloadToServer(payload).catch(() => false)
        ]);
        fsSuccess = fsRes;
        srvSuccess = srvRes;
      } else {
        srvSuccess = await postPayloadToServer(payload).catch(() => false);
      }

      if (srvSuccess) {
        payloadKeys.forEach((k) => { delete pendingServerRetryRef.current[k]; });
      } else {
        pendingServerRetryRef.current = mergeIncrementalDbUpdate(pendingServerRetryRef.current, payload);
      }

      if (fsNeeded) {
        if (fsSuccess) {
          payloadKeys.forEach((k) => { delete pendingFirestoreRetryRef.current[k]; });
          const remainingFsKeys = readPendingFsKeys().filter((k) => !payloadKeys.includes(k));
          writePendingFsKeys(remainingFsKeys);
        } else {
          pendingFirestoreRetryRef.current = mergeIncrementalDbUpdate(pendingFirestoreRetryRef.current, payload);
          writePendingFsKeys([...readPendingFsKeys(), ...payloadKeys]);
        }
      }

      // Only remove keys from persistent offline queue when ALL active destinations confirmed!
      const fullyClearedKeys = payloadKeys.filter((k) => {
        const srvDone = !(k in pendingServerRetryRef.current);
        const fsDone = !fsNeeded || !(k in pendingFirestoreRetryRef.current);
        return srvDone && fsDone;
      });
      if (fullyClearedKeys.length > 0) {
        clearKeysFromPendingSyncQueue(fullyClearedKeys);
      }

      if (!srvSuccess || (fsNeeded && !fsSuccess)) {
        if (Date.now() - lastSyncAlertTime.current > 60000) {
          lastSyncAlertTime.current = Date.now();
          console.warn(
            `[AppSync] Sincronização parcial/pendente (servidor=${srvSuccess}, nuvem=${fsNeeded ? fsSuccess : 'desativada'}). Fila preservada para reenvio.`
          );
        }
      }
    };

    if (immediate) {
      flushNow();
    } else {
      pushTimeoutRef.current = setTimeout(flushNow, 300);
    }
  };

  // Helper to repair missing, broken or misaligned product descriptions
  const repairProductsList = (list: Product[]): Product[] => {
    const productMap = new Map<string, Product>();

    // Seed with all DEFAULT_PRODUCTS first
    DEFAULT_PRODUCTS.forEach(dp => {
      productMap.set(dp.code, { ...dp });
    });

    if (Array.isArray(list)) {
      list.filter(Boolean).forEach(p => {
        // Check if this was a misaligned import where code was set to skuFactor (e.g. "100", "12", "15"...)
        const canonicalByDesc = DEFAULT_PRODUCTS.find(dp => 
          dp.description.trim().toUpperCase() === (p.description || '').trim().toUpperCase()
        );

        const realCode = canonicalByDesc ? canonicalByDesc.code : p.code;
        const original = DEFAULT_PRODUCTS.find(dp => dp.code === realCode);

        const numCost = typeof p.cost === 'number' && !isNaN(p.cost) && p.cost > 0
          ? p.cost
          : (original?.cost !== undefined ? original.cost : (parseFloat(String(p.cost || 0)) || 0));

        const numHecto = typeof p.hectoFactor === 'number' && !isNaN(p.hectoFactor) && p.hectoFactor > 0 && p.hectoFactor < 10
          ? p.hectoFactor
          : (original?.hectoFactor !== undefined ? original.hectoFactor : (parseFloat(String(p.hectoFactor || 0)) || 0.01));

        const desc = (p.description === p.code || !p.description || p.description.trim() === '')
          ? (original?.description || p.description || realCode || 'Produto')
          : (canonicalByDesc?.description || p.description);

        const merged: Product = {
          code: realCode,
          description: desc,
          group: original?.group || p.group || 'CERVEJA',
          unit: original?.unit || p.unit || 'cx',
          palletFactor: original?.palletFactor || p.palletFactor || 84,
          skuFactor: original?.skuFactor || p.skuFactor || 1,
          hectoFactor: numHecto,
          cost: numCost,
          curve: original?.curve || p.curve || 'C',
          photoUrl: p.photoUrl || original?.photoUrl
        };

        productMap.set(realCode, merged);
      });
    }

    return Array.from(productMap.values());
  };

  const cleanAudits = (list: AuditSession[]): AuditSession[] => {
    if (!list || !Array.isArray(list)) return [];
    const cleanedList = list.filter(Boolean).map(a => ({
      ...a,
      items: Array.isArray(a.items) ? a.items : [],
      assets: Array.isArray(a.assets) ? a.assets : [],
      history: Array.isArray(a.history) 
        ? a.history.filter(Boolean).map(h => ({
            ...h,
            action: h.action || 'Ação Registrada',
            user: h.user || 'Sistema',
            details: h.details || ''
          })) 
        : [],
      unifiedMaps: Array.isArray(a.unifiedMaps) ? a.unifiedMaps.map(normalizeMapCode) : [],
      routeMap: normalizeMapCode(a.routeMap),
    }));

    // Pre-index finished map+date keys in O(N) so we avoid O(N^2) scanning on every audit change
    const finishedMapDates = new Map<string, string[]>(); // normMap -> list of audit IDs + dates
    const finishedEntriesByMap = new Map<string, Array<{ id: string; date: string }>>();
    for (const other of cleanedList) {
      const isFinished =
        (other.status === 'finalizado_ok' ||
         other.status === 'finalizado_divergente' ||
         (other as any).pdfDownloaded === true ||
         (other as any).surplusFlowStatus === 'BAIXADO') &&
        !other.reopeningRequested &&
        !other.reopened;
      if (!isFinished) continue;
      const otherDate = String(other.arrivalDate || other.routeDate || other.endTime || other.startTime || '').slice(0, 10);
      if (!otherDate) continue;
      const maps = new Set<string>();
      const normOther = normalizeMapCode(other.routeMap).toUpperCase();
      if (normOther) maps.add(normOther);
      if (other.unifiedMaps) {
        for (const m of other.unifiedMaps) {
          const nm = normalizeMapCode(m).toUpperCase();
          if (nm) maps.add(nm);
        }
      }
      maps.forEach(m => {
        const arr = finishedEntriesByMap.get(m);
        if (arr) arr.push({ id: other.id, date: otherDate });
        else finishedEntriesByMap.set(m, [{ id: other.id, date: otherDate }]);
      });
    }
    void finishedMapDates;

    // Auto-resolve any duplicate/stale pending sessions ONLY if a finalized audit exists for the EXACT same map and exact same date
    return cleanedList.map(a => {
      const isPendingStatus = a.status === 'conferido_fisico' || a.status === 'recontagem_finalizada' || a.status === 'em_aberto' || a.status === 'reconferencia';
      if (isPendingStatus && !a.reopeningRequested && !a.reopened) {
        const aDate = String(a.arrivalDate || a.routeDate || a.endTime || a.startTime || '').slice(0, 10);
        const normMap = normalizeMapCode(a.routeMap).toUpperCase();
        if (!normMap || !aDate) return a;

        const candidates = finishedEntriesByMap.get(normMap);
        const hasFinishedDuplicate = candidates ? candidates.some(c => c.id !== a.id && c.date === aDate) : false;

        if (hasFinishedDuplicate) {
          return {
            ...a,
            status: 'finalizado_ok' as const,
            pdfDownloaded: true
          };
        }
      }
      return a;
    });
  };

  const cleanEmpilhadores = (list: Empilhador[]): Empilhador[] => {
    if (!list || !Array.isArray(list)) return [];
    const seenIds = new Set<string>();
    const seenMatriculas = new Set<string>();
    const seenNames = new Set<string>();
    const result: Empilhador[] = [];

    for (const raw of list) {
      if (!raw) continue;
      const cleanId = (raw.id || '').trim();
      const cleanMatricula = (raw.matricula || '').trim().toUpperCase();
      const cleanName = (raw.name || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

      // Check if duplicate
      if (cleanId && seenIds.has(cleanId)) continue;
      if (cleanMatricula && cleanMatricula !== 'MAT-DPO' && seenMatriculas.has(cleanMatricula)) continue;
      if (cleanName && cleanName.length >= 3 && seenNames.has(cleanName)) continue;

      if (cleanId) seenIds.add(cleanId);
      if (cleanMatricula && cleanMatricula !== 'MAT-DPO') seenMatriculas.add(cleanMatricula);
      if (cleanName && cleanName.length >= 3) seenNames.add(cleanName);

      result.push({
        ...raw,
        id: cleanId || `EMP-${cleanMatricula || Math.random().toString(36).substring(2, 7).toUpperCase()}`,
        name: raw.name || 'Empilhador',
        matricula: raw.matricula || 'MAT-DPO',
        shift: raw.shift || '1_TURNO',
        status: raw.status || 'DISPONIVEL'
      });
    }
    return result;
  };

  const isAuditFinalized = (a?: AuditSession | null): boolean => {
    if (!a) return false;
    const isFinished =
      a.status === 'finalizado_ok' ||
      a.status === 'finalizado_divergente' ||
      (a as any).pdfDownloaded === true ||
      (a as any).surplusFlowStatus === 'BAIXADO';
    return isFinished && !a.reopeningRequested && !a.reopened;
  };

  const canRegressFinalizedAudit = (existing: AuditSession, incoming: AuditSession): boolean => {
    if (incoming.reopeningRequested === true) {
      const reqTs = incoming.reopeningRequestDate || incoming.updatedAt || '';
      const closeTs = existing.closedAt || existing.endTime || existing.updatedAt || '';
      return !closeTs || !reqTs || reqTs >= closeTs;
    }
    if (incoming.reopened === true) {
      const reopenTs = incoming.reopenedAt || incoming.updatedAt || '';
      const closeTs = existing.closedAt || existing.endTime || existing.updatedAt || '';
      return !closeTs || !reopenTs || reopenTs >= closeTs;
    }
    return false;
  };

  const mergeAuditsPreventRegression = (incomingList: AuditSession[], currentList: AuditSession[]): AuditSession[] => {
    const cleanedIncoming = cleanAudits(incomingList);
    if (!currentList || currentList.length === 0) return cleanedIncoming;

    const merged = mergeIncrementalDbUpdate(
      { audits: currentList },
      { audits: cleanedIncoming }
    );
    return cleanAudits(merged.audits || []);
  };

  const cleanImportedRoutes = (list: ImportedRoute[], currentAudits?: AuditSession[]): ImportedRoute[] => {
    if (!list) return [];
    const now = new Date().toISOString();
    const effectiveAudits = currentAudits || auditsRef.current || audits || [];

    // Pre-index audits by normalized map code in O(N) instead of O(M * N) nested .some() loops
    const activeAuditDatesByMap = new Map<string, string[]>();
    const reconAuditDatesByMap = new Map<string, string[]>();
    const submittedAuditDatesByMap = new Map<string, string[]>();
    const closedAuditDatesByMap = new Map<string, string[]>();

    for (const a of effectiveAudits) {
      if (!a) continue;
      const isPendingOrOpen = a.reopeningRequested || a.reopened || a.status === 'conferido_fisico' || a.status === 'recontagem_finalizada' || a.status === 'em_aberto' || a.status === 'reconferencia';
      const isClosed = !isPendingOrOpen && isAuditFinalized(a);
      if (!isPendingOrOpen && !isClosed) continue;

      const aDate = String(a.routeDate || a.arrivalDate || a.endTime || a.startTime || '').slice(0, 10);
      const mapCodes = new Set<string>();
      const aNorm = normalizeMapCode(a.routeMap).toUpperCase();
      if (aNorm) mapCodes.add(aNorm);
      if (a.unifiedMaps) {
        for (const m of a.unifiedMaps) {
          const nm = normalizeMapCode(m).toUpperCase();
          if (nm) mapCodes.add(nm);
        }
      }

      const targetIndex = isPendingOrOpen ? activeAuditDatesByMap : closedAuditDatesByMap;
      mapCodes.forEach(code => {
        const arr = targetIndex.get(code);
        if (arr) arr.push(aDate);
        else targetIndex.set(code, [aDate]);
        if (a.status === 'reconferencia' && !a.reopeningRequested) {
          const rArr = reconAuditDatesByMap.get(code);
          if (rArr) rArr.push(aDate);
          else reconAuditDatesByMap.set(code, [aDate]);
        } else if ((a.status === 'conferido_fisico' || a.status === 'recontagem_finalizada') && !a.reopeningRequested) {
          const sArr = submittedAuditDatesByMap.get(code);
          if (sArr) sArr.push(aDate);
          else submittedAuditDatesByMap.set(code, [aDate]);
        }
      });
    }

    return list.filter(Boolean).map(r => {
      const normMap = normalizeMapCode(r.routeMap).toUpperCase();
      const rDateNorm = String(r.routeDate || '').slice(0, 10);
      const activeDates = activeAuditDatesByMap.get(normMap);
      const hasActiveAudit = activeDates
        ? activeDates.some(aDate => !rDateNorm || !aDate || aDate === rDateNorm)
        : false;

      const closedDates = !hasActiveAudit ? closedAuditDatesByMap.get(normMap) : undefined;
      const isClosedByAudit = closedDates
        ? closedDates.some(aDate => !rDateNorm || !aDate || aDate === rDateNorm)
        : false;

      const reconDates = reconAuditDatesByMap.get(normMap);
      const isReconByAudit = reconDates
        ? reconDates.some(aDate => !rDateNorm || !aDate || aDate === rDateNorm)
        : false;

      const submittedDates = !isReconByAudit ? submittedAuditDatesByMap.get(normMap) : undefined;
      const isSubmittedByAudit = submittedDates
        ? submittedDates.some(aDate => !rDateNorm || !aDate || aDate === rDateNorm)
        : false;

      let nextStatus = r.status;
      if (isClosedByAudit) {
        nextStatus = 'fechado';
      } else if (isReconByAudit && r.status !== 'fechado') {
        nextStatus = 'reconferir';
      } else if (isSubmittedByAudit && r.status === 'reconferir') {
        nextStatus = 'em_analise';
      }

      if (r.routeMap === normalizeMapCode(r.routeMap) && r.status === nextStatus && r.importedAt && r.updatedAt) {
        return r;
      }

      return {
        ...r,
        routeMap: normalizeMapCode(r.routeMap),
        status: nextStatus,
        importedAt: r.importedAt || now,
        updatedAt: r.updatedAt || r.importedAt || now
      };
    });
  };

  const cleanVales = (list: Vale[]): Vale[] => {
    if (!list || !Array.isArray(list)) return [];
    
    // Deduplicate identical vale emissions and sanitize
    const seenIds = new Set<string>();
    const seenMapAndDate = new Map<string, Vale>();
    const result: Vale[] = [];

    // Sort by id descending so the newest/most complete record is preserved
    const sorted = [...list].filter(Boolean).sort((a, b) => (b.id || '').localeCompare(a.id || ''));

    for (const v of sorted) {
      if (!v || !v.id) continue;
      // Filter out dummy/seed records, undefined maps, or empty 0-value placeholders (user circled items)
      if (v.id === 'vale_seed' || v.id.includes('seed')) continue;
      if (v.routeMap === 'undefined' || v.routeMap === 'null') continue;
      if (seenIds.has(v.id)) continue;
      seenIds.add(v.id);

      const numValor = typeof v.valor === 'number' && !isNaN(v.valor) ? v.valor : (parseFloat(String(v.valor || 0)) || 0);
      // Discard empty zero-value vales that have no route map or have zero value
      if (numValor <= 0 && (!v.routeMap || v.routeMap === '')) continue;
      const numColabValor = v.colaboradorValor !== undefined ? (typeof v.colaboradorValor === 'number' && !isNaN(v.colaboradorValor) ? v.colaboradorValor : (parseFloat(String(v.colaboradorValor || 0)) || 0)) : undefined;
      const cleanMap = v.routeMap ? normalizeMapCode(v.routeMap) : undefined;
      const cleanDate = v.dataGeracao || '';

      // Check if driver name is just digits or matricula, try to enrich from drivers list
      let driverName = v.colaboradorName || '';
      if (!driverName || /^\d+$/.test(driverName.trim())) {
        const foundDriver = drivers.find(d => d.id === v.colaboradorId || d.id === driverName.trim());
        if (foundDriver && foundDriver.name) {
          driverName = foundDriver.name;
        } else {
          const foundRoute = importedRoutes.find(r => cleanMap && normalizeMapCode(r.routeMap) === cleanMap);
          if (foundRoute && foundRoute.driverName && !/^\d+$/.test(foundRoute.driverName.trim())) {
            driverName = foundRoute.driverName;
          }
        }
      }

      // Check duplicate vale for the exact same map and date with identical or subtotal value
      if (cleanMap && cleanMap !== 'AVULSO' && cleanDate) {
        const key = `${cleanMap.toUpperCase()}_${cleanDate}`;
        const existing = seenMapAndDate.get(key);
        if (existing) {
          // If existing vale for this map already has the same or higher value, skip duplicate duplicate creation
          if (existing.valor >= numValor) {
            continue;
          }
        }
        seenMapAndDate.set(key, { ...v, valor: numValor });
      }

      result.push({
        ...v,
        valor: numValor,
        colaboradorName: driverName || v.colaboradorName || 'Motorista',
        colaboradorValor: numColabValor,
        routeMap: cleanMap
      });
    }

    return result.reverse();
  };

  const cleanReturnForecasts = (list: ReturnForecast[]): ReturnForecast[] => {
    if (!list) return [];
    return list.map(f => ({
      ...f,
      routeMap: normalizeMapCode(f.routeMap)
    }));
  };

  const getRouteStatusRank = (status?: string): number => {
    switch (status) {
      case 'fechado': return 4;
      case 'em_analise':
      case 'reconferir': return 3;
      case 'conferindo': return 2;
      case 'pendente':
      default: return 1;
    }
  };

  const getAuditStatusRank = (status?: string): number => {
    switch (status) {
      case 'finalizado_ok':
      case 'finalizado_divergente': return 4;
      case 'recontagem_finalizada':
      case 'sobra_alinhada':
      case 'conferido_fisico': return 3;
      case 'conferindo':
      case 'reconferencia':
      case 'recontagem_solicitada': return 2;
      case 'pendente':
      default: return 1;
    }
  };

  const applyDirectDb = (db: any) => {
    if (!db) return;

    const now = Date.now();
    const isKeyLockedLocally = (key: string) => {
      const lastKeyWrite = lastWriteByKeyRef.current[key] || 0;
      return now - lastKeyWrite < 1200;
    };

    if (db.users !== undefined && Array.isArray(db.users) && !isKeyLockedLocally('users')) {
      const isFictitious = (u: User) => {
        const id = (u.id || '').toLowerCase();
        const name = (u.name || '').toLowerCase();
        const username = (u.username || '').toLowerCase();
        return id.startsWith('mock_') || id.startsWith('fake_') || id.startsWith('test_') ||
               name.includes('mock') || name.includes('fictício') || name.includes('ficticio') || name.includes('teste 1') ||
               id === 'usr_1' || id === 'usr_2' || id === 'c1' || id === 'e1' || id === 'a1' ||
               username === 'user1' || username === 'user2';
      };
      const cleanedRemote = db.users.filter((u: User) => !isFictitious(u));
      
      // Strict comprehensive deduplication by username, id, and normalized name
      const { cleanedUsers: deduplicated, duplicateIds } = deduplicateUsersComprehensive(cleanedRemote);
      if (duplicateIds.length > 0) {
        duplicateIds.forEach(id => {
          deleteDocFromFirestore('users', id).catch(() => {});
        });
      }

      // If remote database is completely empty (e.g. brand new initialization), use DEFAULT_USERS; otherwise respect the DB
      const activeUsers = deduplicated.length > 0 ? deduplicated : DEFAULT_USERS;
      setUsers(activeUsers);
      setCurrentUser(prevUser => {
        const savedUserId = localStorage.getItem('logiroute_authenticated_user_id');
        const targetId = prevUser?.id || savedUserId;
        const targetUsername = prevUser?.username?.trim().toLowerCase() || '';
        const targetNameUpper = prevUser?.name?.trim().toUpperCase() || '';
        if (targetId || targetUsername || targetNameUpper) {
          const matched = activeUsers.find((u: User) => {
            const uIdL = (u.id || '').trim().toLowerCase();
            const uUserL = (u.username || '').trim().toLowerCase();
            const uNameU = (u.name || '').trim().toUpperCase();
            return (
              (targetId && (u.id === targetId || uIdL === targetId.toLowerCase() || uUserL === targetId.toLowerCase())) ||
              (targetUsername && (uUserL === targetUsername || uIdL === targetUsername)) ||
              (targetNameUpper && uNameU === targetNameUpper)
            );
          });
          if (matched) {
            try {
              localStorage.setItem('logiroute_authenticated_user_id', matched.id);
              localStorage.setItem('logiroute_authenticated_user', JSON.stringify(matched));
            } catch (e) {}
            return matched;
          }
          if (prevUser) return prevUser;
        }
        return prevUser;
      });
    }

    if (db.drivers !== undefined && Array.isArray(db.drivers) && !isKeyLockedLocally('drivers')) {
      driversRef.current = db.drivers;
      setDrivers(db.drivers);
    }

    if (db.vehicles !== undefined && Array.isArray(db.vehicles) && !isKeyLockedLocally('vehicles')) {
      setVehicles(db.vehicles);
    }

    if (db.products !== undefined && Array.isArray(db.products) && !isKeyLockedLocally('products')) {
      const repaired = repairProductsList(db.products);
      setProducts(repaired);
    }

    if (db.activeAssets !== undefined && Array.isArray(db.activeAssets) && !isKeyLockedLocally('activeAssets')) {
      setActiveAssets(db.activeAssets);
    }

    let activeAudits = auditsRef.current;
    if (db.audits !== undefined && Array.isArray(db.audits) && !isKeyLockedLocally('audits')) {
      activeAudits = mergeAuditsPreventRegression(db.audits, auditsRef.current);
      auditsRef.current = activeAudits;
      setAudits(activeAudits);
    }

    if (db.vales !== undefined && Array.isArray(db.vales) && !isKeyLockedLocally('vales')) {
      const cleaned = cleanVales(db.vales);
      setVales(cleaned);
    }

    if (db.empilhadores !== undefined && Array.isArray(db.empilhadores) && !isKeyLockedLocally('empilhadores')) {
      const cleaned = cleanEmpilhadores(db.empilhadores);
      setEmpilhadores(cleaned.length > 0 ? cleaned : DEFAULT_EMPILHADORES);
    }

    if (db.carregamentoProcesses !== undefined && Array.isArray(db.carregamentoProcesses) && !isKeyLockedLocally('carregamentoProcesses') && !isKeyLockedLocally('carregamentos')) {
      setCarregamentos(db.carregamentoProcesses);
    } else if (db.carregamentos !== undefined && Array.isArray(db.carregamentos) && !isKeyLockedLocally('carregamentos') && !isKeyLockedLocally('carregamentoProcesses')) {
      setCarregamentos(db.carregamentos);
    }

    if (db.controleSobras !== undefined && Array.isArray(db.controleSobras) && !isKeyLockedLocally('controleSobras')) {
      setControleSobras(db.controleSobras);
    }

    if (db.fiveSEntries !== undefined && Array.isArray(db.fiveSEntries) && !isKeyLockedLocally('fiveSEntries')) {
      setFiveSEntries(db.fiveSEntries);
      try { localStorage.setItem('ambev_liga_5s_entries', JSON.stringify(db.fiveSEntries)); } catch (e) {}
    }

    if (db.safetyReports !== undefined && Array.isArray(db.safetyReports) && !isKeyLockedLocally('safetyReports')) {
      setSafetyReports(db.safetyReports);
      try { localStorage.setItem('ambev_liga_safety_reports', JSON.stringify(db.safetyReports)); } catch (e) {}
    }

    if (db.blitzEntries !== undefined && Array.isArray(db.blitzEntries) && !isKeyLockedLocally('blitzEntries')) {
      setBlitzEntries(db.blitzEntries);
      try { localStorage.setItem('ambev_liga_blitz_entries', JSON.stringify(db.blitzEntries)); } catch (e) {}
    }

    if (db.zeroBreakDeclarations !== undefined && Array.isArray(db.zeroBreakDeclarations) && !isKeyLockedLocally('zeroBreakDeclarations')) {
      setZeroBreakDeclarations(db.zeroBreakDeclarations);
      try { localStorage.setItem('ambev_liga_break_declarations', JSON.stringify(db.zeroBreakDeclarations)); } catch (e) {}
    }

    if (db.returnForecasts !== undefined && Array.isArray(db.returnForecasts) && !isKeyLockedLocally('returnForecasts')) {
      const cleaned = cleanReturnForecasts(db.returnForecasts);
      setReturnForecasts(cleaned);
    }

    if (db.fiscalAlerts !== undefined && Array.isArray(db.fiscalAlerts) && !isKeyLockedLocally('fiscalAlerts')) {
      setFiscalAlerts(db.fiscalAlerts);
    }

    // Smart Merge Imported Routes using fresh auditsRef
    if (db.importedRoutes !== undefined && !isKeyLockedLocally('importedRoutes')) {
      if (Array.isArray(db.importedRoutes) && db.importedRoutes.length > 0) {
        hasReceivedRemoteRoutesRef.current = true;
        if (db._explicitlyReset !== true && localStorage.getItem('logiroute_explicit_reset') === 'true') {
          try { localStorage.removeItem('logiroute_explicit_reset'); } catch (e) {}
        }
      }
      const remoteCleaned = cleanImportedRoutes(db.importedRoutes, activeAudits);
      importedRoutesRef.current = remoteCleaned;
      setImportedRoutes(remoteCleaned);
    } else if (db.audits !== undefined && !isKeyLockedLocally('importedRoutes') && importedRoutesRef.current.length > 0) {
      const reconciledRoutes = cleanImportedRoutes(importedRoutesRef.current, activeAudits);
      const hasStatusChange = reconciledRoutes.some((r, idx) => r.status !== importedRoutesRef.current[idx]?.status);
      if (hasStatusChange) {
        importedRoutesRef.current = reconciledRoutes;
        setImportedRoutes(reconciledRoutes);
      }
    }

    if (db.audit_logs || db.auditLogs) {
      const logs = db.audit_logs || db.auditLogs;
      setAuditLogs(logs);
    }

    if (db.customManual !== undefined && !isKeyLockedLocally('customManual')) {
      const manualContent = typeof db.customManual === 'string' ? db.customManual : db.customManual?.html || '';
      setCustomManualHTML(manualContent);
    }
  };
  applyDirectDbRef.current = applyDirectDb;

  // Immediate flush of pending database updates on page reload / unload + reconnect queue replay
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (pushTimeoutRef.current) {
        clearTimeout(pushTimeoutRef.current);
        pushTimeoutRef.current = null;
      }
      const payload = { ...pendingUpdatesRef.current };
      if (Object.keys(payload).length > 0) {
        pendingUpdatesRef.current = {};
        writePendingSyncQueue(payload);
        try {
          fetch('/api/db', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ db: payload }),
            keepalive: true
          }).catch(() => {});
        } catch (e) {
          // ignore unload fetch error
        }
        if (isClientFirebaseActive()) {
          saveDirectlyToFirestore(payload).catch(() => {});
        }
      }
    };

    const flushPendingRetries = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const srvPayload = { ...pendingServerRetryRef.current };
      const srvKeys = Object.keys(srvPayload);
      if (srvKeys.length > 0) {
        pendingServerRetryRef.current = {};
        const ok = await postPayloadToServer(srvPayload).catch(() => false);
        if (ok) {
          const cleared = srvKeys.filter((k) => !(k in pendingFirestoreRetryRef.current));
          if (cleared.length > 0) clearKeysFromPendingSyncQueue(cleared);
        } else {
          pendingServerRetryRef.current = mergeIncrementalDbUpdate(srvPayload, pendingServerRetryRef.current);
        }
      }

      const fsCanRun = isClientFirebaseActive() && !clientPermissionDenied;
      if (fsCanRun) {
        const fsPayload = { ...pendingFirestoreRetryRef.current };
        const fsKeys = Object.keys(fsPayload);
        if (fsKeys.length > 0) {
          pendingFirestoreRetryRef.current = {};
          const ok = await saveDirectlyToFirestore(fsPayload, false, false).catch(() => false);
          if (ok) {
            writePendingFsKeys(readPendingFsKeys().filter((k) => !fsKeys.includes(k)));
            const cleared = fsKeys.filter((k) => !(k in pendingServerRetryRef.current));
            if (cleared.length > 0) clearKeysFromPendingSyncQueue(cleared);
          } else {
            pendingFirestoreRetryRef.current = mergeIncrementalDbUpdate(fsPayload, pendingFirestoreRetryRef.current);
          }
        }
      }
    };

    const handleOnlineReplay = () => {
      const queued = readPendingSyncQueue();
      const qKeys = Object.keys(queued);
      if (qKeys.length > 0) {
        pushDatabaseToServer(queued);
      } else {
        flushPendingRetries();
      }
    };

    const retryInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      flushPendingRetries();
    }, 12000);

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('online', handleOnlineReplay);
    return () => {
      clearInterval(retryInterval);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('online', handleOnlineReplay);
    };
  }, [clientPermissionDenied]);

  // Reusable force sync handler (used at startup and manually via Liga/Sync actions)
  const handleForceSyncServer = async (ignoreLocalResetFlag: boolean = false) => {
    try {
      if (!ignoreLocalResetFlag && localStorage.getItem('logiroute_explicit_reset') === 'true') {
        return;
      }
      const res = await fetch(`/api/db?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' }
      });
      let serverDb: any = null;
      if (res.ok) {
        const contentType = res.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
          const data = await res.json();
          if (data.success && data.db && data.db._explicitlyReset !== true) {
            serverDb = data.db;
            if ((serverDb.importedRoutes?.length > 0 || serverDb.audits?.length > 0) && localStorage.getItem('logiroute_explicit_reset') === 'true') {
              try { localStorage.removeItem('logiroute_explicit_reset'); } catch (e) {}
            }
          }
        }
      }

      const pendingQueued = readPendingSyncQueue();
      const hasQueued = Object.keys(pendingQueued).length > 0;

      if (serverDb && ((Array.isArray(serverDb.audits) && serverDb.audits.length >= 10) || (Array.isArray(serverDb.importedRoutes) && serverDb.importedRoutes.length > 0))) {
        const consolidated = hasQueued ? mergeIncrementalDbUpdate(serverDb, pendingQueued) : serverDb;
        delete lastWriteByKeyRef.current['importedRoutes'];
        applyDirectDb(consolidated);
        if (hasQueued) {
          pushDatabaseToServer(pendingQueued);
        }
      } else {
        const { db: recoveredDb } = await fetchAndMergeClientRecoverySources(serverDb || {});
        const consolidated = hasQueued ? mergeIncrementalDbUpdate(recoveredDb || {}, pendingQueued) : recoveredDb;
        if (consolidated && (consolidated.audits?.length > 0 || consolidated.importedRoutes?.length > 0 || consolidated.users?.length > 0)) {
          applyDirectDb(consolidated);
          if (hasQueued) {
            pushDatabaseToServer(pendingQueued);
          }
        }
      }
    } catch (err) {
      console.warn('Error fetching server database:', err);
    }
  };

  // Auto-detect newer server bundle version and silently refresh stale mobile tabs (never mid-audit)
  const checkServerVersionFreshness = (serverVersion?: string) => {
    if (!serverVersion || typeof window === 'undefined') return;
    try {
      const VERSION_KEY = 'logiroute_server_version';
      const RELOAD_GUARD_KEY = 'logiroute_reloaded_for_version';
      const prevVersion = localStorage.getItem(VERSION_KEY);
      if (!prevVersion) {
        localStorage.setItem(VERSION_KEY, serverVersion);
        return;
      }
      if (prevVersion !== serverVersion) {
        localStorage.setItem(VERSION_KEY, serverVersion);
        const alreadyReloaded = sessionStorage.getItem(RELOAD_GUARD_KEY);
        const hasOpenAudit = Boolean(localStorage.getItem('conferente_active_session_id'));
        if (alreadyReloaded !== serverVersion && !hasOpenAudit) {
          sessionStorage.setItem(RELOAD_GUARD_KEY, serverVersion);
          const purgeFn = (window as any).__logiroutePurgeCaches;
          if (typeof purgeFn === 'function') {
            purgeFn(true, true);
          }
        }
      }
    } catch {}
  };

  // Ultra-fast lightweight live maps fetch (bypasses browser/SW cache completely and skips giant archives)
  const fetchLiveMapsFromServer = async (forceBypassLocks: boolean = false): Promise<boolean> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(`/api/maps-live?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' },
        signal: controller.signal
      });
      if (!res.ok) return false;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return false;
      const data = await res.json();
      if (!data?.success) return false;

      if (data.version) {
        checkServerVersionFreshness(data.version);
      }

      if (data._explicitlyReset === true) return false;
      if (Array.isArray(data.importedRoutes) && data.importedRoutes.length > 0) {
        try { localStorage.removeItem('logiroute_explicit_reset'); } catch {}
        hasReceivedRemoteRoutesRef.current = true;
      }

      if (forceBypassLocks) {
        delete lastWriteByKeyRef.current['importedRoutes'];
      }

      const partial: Record<string, any> = {};
      if (Array.isArray(data.importedRoutes)) {
        partial.importedRoutes = data.importedRoutes;
      }
      if (Array.isArray(data.returnForecasts)) {
        partial.returnForecasts = data.returnForecasts;
      }
      if (Array.isArray(data.activeAudits) && data.activeAudits.length > 0) {
        const merged = mergeIncrementalDbUpdate(
          { audits: auditsRef.current || [] },
          { audits: data.activeAudits }
        );
        if (Array.isArray(merged.audits)) {
          partial.audits = merged.audits;
        }
      }
      if (Object.keys(partial).length > 0) {
        applyDirectDbRef.current(partial);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  };

  // One-tap Incognito-like cache reset keeping user logged in
  const handleHardCleanCache = async () => {
    const purgeFn = (window as any).__logiroutePurgeCaches;
    if (typeof purgeFn === 'function') {
      await purgeFn(true, true);
    } else {
      window.location.reload();
    }
  };

  // Fast targeted refresh for Conferente/Fiscal maps & conferences (runs lightweight server fetch in parallel with Firestore!)
  const handleRefreshMaps = async () => {
    try {
      delete lastWriteByKeyRef.current['importedRoutes'];
      delete lastWriteByKeyRef.current['audits'];

      const fastServerPromise = fetchLiveMapsFromServer(true);

      if (isClientFirebaseActive() && !clientPermissionDenied) {
        const lastRoutesSync = getLastCollectionSyncTime('importedRoutes');
        if (lastRoutesSync === 0 || Date.now() - lastRoutesSync > 20000) {
          forceReconnect();
        }
        const fsPromise = Promise.race([
          fetchCollectionsFromFirestore(['importedRoutes', 'audits', 'returnForecasts', 'carregamentoProcesses']),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500))
        ]).catch(() => null);

        const [srvOk, partial] = await Promise.all([fastServerPromise, fsPromise]);
        if (partial && Array.isArray(partial.importedRoutes) && partial.importedRoutes.length > 0) {
          hasReceivedRemoteRoutesRef.current = true;
          applyDirectDb(partial);
          return;
        }
        if (srvOk) return;
      } else {
        const srvOk = await fastServerPromise;
        if (srvOk) return;
      }

      await handleForceSyncServer(true);
    } catch (err) {
      console.warn('Error refreshing maps:', err);
    }
  };

  // Establish direct Firestore / server synchronization on mount
  useEffect(() => {
    // Limpa imediatamente qualquer cache legado de banco local
    try {
      localStorage.removeItem('logiroute_cached_app_db');
    } catch (e) {}

    // 1. Check persistent user ID if authenticated
    const savedUserId = localStorage.getItem('logiroute_authenticated_user_id');
    const savedUserStr = localStorage.getItem('logiroute_authenticated_user');
    let defaultUser: User | null = null;
    if (savedUserStr) {
      try { defaultUser = JSON.parse(savedUserStr); } catch (e) {}
    }
    if (!defaultUser && savedUserId) {
      defaultUser = users.find(u => u.id === savedUserId || (u.username && u.username.toLowerCase() === savedUserId.toLowerCase())) || DEFAULT_USERS.find(u => u.id === savedUserId) || null;
    }
    if (defaultUser) {
      setCurrentUser(defaultUser);
    }

    // 2. Fetch consolidated server + historical baseline + replay any queued offline saves immediately on startup
    handleForceSyncServer();
  }, []);

  const userRoleForSync = currentUser?.role || '';
  const syncProfileForFirestore = (
    userRoleForSync === 'gestor' ||
    userRoleForSync === 'auxiliar_logistica' ||
    userRoleForSync === 'financeiro' ||
    userRoleForSync === 'monitoramento'
  ) ? 'full' : 'mobile';

  // 4a. Setup real-time database updates via Firestore Live Sync if active
  useEffect(() => {
    let unsubscribe: (() => void) | null = null;
    let pendingSnapshotTimeout: any = null;
    let pendingSnapshotDb: Record<string, any> = {};
    let immediateBatchTimeout: any = null;
    let immediateBatchDb: Record<string, any> = {};

    const flushImmediateBatch = () => {
      immediateBatchTimeout = null;
      const payload = immediateBatchDb;
      immediateBatchDb = {};
      if (Object.keys(payload).length > 0) {
        applyDirectDbRef.current(payload);
      }
    };

    const flushPendingSnapshots = () => {
      pendingSnapshotTimeout = null;
      const now = Date.now();
      const readyPayload: Record<string, any> = {};
      const stillLockedPayload: Record<string, any> = {};

      Object.keys(pendingSnapshotDb).forEach((key) => {
        const lastKeyWrite = lastWriteByKeyRef.current[key] || 0;
        if (now - lastKeyWrite < 1200) {
          stillLockedPayload[key] = pendingSnapshotDb[key];
        } else {
          readyPayload[key] = pendingSnapshotDb[key];
        }
      });

      pendingSnapshotDb = stillLockedPayload;
      if (Object.keys(readyPayload).length > 0) {
        applyDirectDbRef.current(readyPayload);
      }
      if (Object.keys(pendingSnapshotDb).length > 0) {
        pendingSnapshotTimeout = setTimeout(flushPendingSnapshots, 600);
      }
    };

    const initSubscription = () => {
      if (unsubscribe) {
        try { unsubscribe(); } catch (e) {}
      }
      if (isClientFirebaseActive()) {
        console.log("[ClientFirebase] Inicializando sincronização em tempo real nativa com Firestore (Plano Blaze)...");
        // Field mobile roles (and unauthenticated pre-login state) skip heavy desktop-only collections
        // so logging in as conferente/empilhador never tears down and rebuilds active listeners
        const skipCollections = syncProfileForFirestore === 'mobile'
          ? ['auditLogs', 'controleSobras']
          : [];
        unsubscribe = subscribeToFirestore((db) => {
          if (!db || typeof db !== 'object') return;
          const now = Date.now();
          let hasImmediate = false;
          let hasDeferred = false;

          const safeDb: Record<string, any> = { ...db };
          // Protect pre-loaded retroactive/historical baseline if Firestore collection is still sparse/unmigrated
          if (
            localStorage.getItem('logiroute_explicit_reset') !== 'true' &&
            Array.isArray(safeDb.audits) &&
            safeDb.audits.length === 0 &&
            auditsRef.current.length > 0
          ) {
            delete safeDb.audits;
          } else if (
            localStorage.getItem('logiroute_explicit_reset') !== 'true' &&
            Array.isArray(safeDb.audits) &&
            auditsRef.current.length > safeDb.audits.length
          ) {
            const { db: merged } = mergeHistoricalDbDatasets(safeDb, { audits: auditsRef.current });
            safeDb.audits = merged.audits;
          }
          if (
            localStorage.getItem('logiroute_explicit_reset') !== 'true' &&
            Array.isArray(safeDb.importedRoutes) &&
            safeDb.importedRoutes.length === 0 &&
            importedRoutesRef.current.length > 0 &&
            !hasReceivedRemoteRoutesRef.current
          ) {
            // Only protect pre-loaded baseline while Firestore collection is still completely unmigrated/empty
            delete safeDb.importedRoutes;
          } else if (Array.isArray(safeDb.importedRoutes) && safeDb.importedRoutes.length > 0) {
            hasReceivedRemoteRoutesRef.current = true;
          }

          Object.keys(safeDb).forEach((key) => {
            const lastKeyWrite = lastWriteByKeyRef.current[key] || 0;
            if (now - lastKeyWrite < 1200) {
              pendingSnapshotDb[key] = safeDb[key];
              hasDeferred = true;
            } else {
              immediateBatchDb[key] = safeDb[key];
              delete pendingSnapshotDb[key];
              hasImmediate = true;
            }
          });

          // Coalesce burst snapshots (e.g. startup 18 collections) into a single React commit
          if (hasImmediate && !immediateBatchTimeout) {
            immediateBatchTimeout = setTimeout(flushImmediateBatch, 60);
          }

          if (hasDeferred && !pendingSnapshotTimeout) {
            pendingSnapshotTimeout = setTimeout(flushPendingSnapshots, 1300);
          }
        }, { skipCollections });
      }
    };

    initSubscription();

    const handleConfigChange = () => {
      console.log("[ClientFirebase] Configuração de banco alterada. Reinicializando inscrição...");
      initSubscription();
    };

    const handleForceApply = (e: any) => {
      if (e.detail) {
        console.log("[AppSync] Forçando aplicação manual de dados do banco...");
        applyDirectDbRef.current(e.detail);
      }
    };

    window.addEventListener('firebase_config_changed', handleConfigChange);
    window.addEventListener('force_database_apply', handleForceApply);

    return () => {
      if (immediateBatchTimeout) {
        clearTimeout(immediateBatchTimeout);
      }
      if (pendingSnapshotTimeout) {
        clearTimeout(pendingSnapshotTimeout);
      }
      window.removeEventListener('firebase_config_changed', handleConfigChange);
      window.removeEventListener('force_database_apply', handleForceApply);
      if (unsubscribe) {
        console.log("[ClientFirebase] Cancelando inscrição em tempo real com Firestore...");
        unsubscribe();
      }
    };
  }, [clientPermissionDenied, syncProfileForFirestore]);

  // 4b. Setup global server events (DB switch countdowns, config changes, schedule rules & live DB fallback) via SSE
  useEffect(() => {
    let eventSource: EventSource | null = null;
    let reconnectTimeout: any = null;
    let sseWatchdogInterval: any = null;
    let pendingSseTimeout: any = null;
    let pendingSseDb: Record<string, any> = {};
    let sseFailures = 0;
    let lastSseMessageAt = Date.now();
    let lastHiddenAt = 0;
    let isDisposed = false;

    const flushPendingSse = () => {
      pendingSseTimeout = null;
      const now = Date.now();
      const readyPayload: Record<string, any> = {};
      const stillLockedPayload: Record<string, any> = {};

      Object.keys(pendingSseDb).forEach((key) => {
        const lastKeyWrite = lastWriteByKeyRef.current[key] || 0;
        if (now - lastKeyWrite < 1200) {
          stillLockedPayload[key] = pendingSseDb[key];
        } else {
          readyPayload[key] = pendingSseDb[key];
        }
      });

      pendingSseDb = stillLockedPayload;
      if (Object.keys(readyPayload).length > 0) {
        applyDirectDbRef.current(readyPayload);
      }
      if (Object.keys(pendingSseDb).length > 0) {
        pendingSseTimeout = setTimeout(flushPendingSse, 600);
      }
    };

    const enqueueSseDbUpdate = (incomingDb: Record<string, any>) => {
      const now = Date.now();
      const immediatePayload: Record<string, any> = {};
      let hasDeferred = false;

      Object.keys(incomingDb).forEach((key) => {
        const lastKeyWrite = lastWriteByKeyRef.current[key] || 0;
        if (now - lastKeyWrite < 1200) {
          pendingSseDb[key] = incomingDb[key];
          hasDeferred = true;
        } else {
          immediatePayload[key] = incomingDb[key];
          delete pendingSseDb[key];
        }
      });

      if (Object.keys(immediatePayload).length > 0) {
        applyDirectDbRef.current(immediatePayload);
      }
      if (hasDeferred && !pendingSseTimeout) {
        pendingSseTimeout = setTimeout(flushPendingSse, 1300);
      }
    };

    const scheduleReconnect = (delayOverride?: number) => {
      if (isDisposed) return;
      if (reconnectTimeout) {
        clearTimeout(reconnectTimeout);
        reconnectTimeout = null;
      }
      const delayMs = delayOverride ?? Math.min(60000, 2000 * Math.pow(2, Math.min(sseFailures, 5)));
      reconnectTimeout = setTimeout(() => {
        reconnectTimeout = null;
        connectSSE();
      }, delayMs);
    };

    const connectSSE = () => {
      if (isDisposed) return;
      if (eventSource) {
        try { eventSource.close(); } catch (e) {}
        eventSource = null;
      }
      eventSource = new EventSource('/api/db/events');

      eventSource.onopen = () => {
        sseFailures = 0;
        lastSseMessageAt = Date.now();
      };

      eventSource.onmessage = (event) => {
        sseFailures = 0;
        lastSseMessageAt = Date.now();
        try {
          const data = JSON.parse(event.data);
          
          if (data) {
            if (data.type === 'heartbeat') {
              return;
            }

            // Handle pending DB switch broadcast
            if (data.pendingDbSwitch !== undefined) {
              window.dispatchEvent(new CustomEvent('server_pending_switch_updated', { detail: data.pendingDbSwitch }));
            }

            // Handle config update broadcast across all connected devices
            if (data.config && data.config.projectId) {
              window.dispatchEvent(new CustomEvent('server_config_updated', { detail: data.config }));
              const currentLocalConfig = getActiveFirebaseConfig();
              if (currentLocalConfig?.projectId !== data.config.projectId) {
                console.log(`[SSE] Servidor informou troca de banco para ${data.config.projectId}. Atualizando localmente...`);
                switchActiveFirebaseConfig(data.config).then(() => {
                  window.location.reload();
                });
              }
            }

            // Handle custom schedule rules broadcast
            if (data.scheduleRules) {
              window.dispatchEvent(new CustomEvent('server_schedule_rules_updated', { detail: data.scheduleRules }));
            }

            // Synchronize database updates from SSE in real-time across all connected devices
            if (data.db) {
              const db = data.db;
              
              if (db.photos && !isClientFirebaseActive()) {
                ImageDB.syncPhotos(db.photos).catch(e => console.error("Error syncing photos from SSE:", e));
              }

              // When Client Firebase is actively syncing cleanly, let Firestore be the primary stream;
              // if importedRoutes or audits listener specifically stalled (>20s) or permission is denied,
              // accept fresh SSE updates immediately (buffering only the specific key currently being written locally).
              const nowTs = Date.now();
              const fsActive = isClientFirebaseActive() && !clientPermissionDenied;
              const fsGlobalFresh = fsActive && getLastSuccessfulSyncTime() > 0 && nowTs - getLastSuccessfulSyncTime() < 20000;
              const fsRoutesFresh = fsActive && getLastCollectionSyncTime('importedRoutes') > 0 && nowTs - getLastCollectionSyncTime('importedRoutes') < 20000;
              const fsAuditsFresh = fsActive && getLastCollectionSyncTime('audits') > 0 && nowTs - getLastCollectionSyncTime('audits') < 20000;

              if (fsGlobalFresh) {
                const staleFallback: Record<string, any> = {};
                if (!fsRoutesFresh && Array.isArray(db.importedRoutes)) {
                  staleFallback.importedRoutes = db.importedRoutes;
                }
                if (!fsAuditsFresh && Array.isArray(db.audits)) {
                  staleFallback.audits = db.audits;
                }
                if (Object.keys(staleFallback).length > 0) {
                  enqueueSseDbUpdate(staleFallback);
                }
                return;
              }

              enqueueSseDbUpdate(db);
            }
          }
        } catch (err) {
          console.error("Error parsing real-time database event:", err);
        }
      };

      eventSource.onerror = () => {
        sseFailures++;
        if (eventSource) {
          try { eventSource.close(); } catch (e) {}
          eventSource = null;
        }
        scheduleReconnect();
      };
    };

    const handleVisibilityReconnect = () => {
      if (document.visibilityState === 'hidden') {
        lastHiddenAt = Date.now();
        return;
      }
      if (document.visibilityState === 'visible') {
        const hiddenMs = lastHiddenAt > 0 ? Date.now() - lastHiddenAt : 0;
        const silentMs = Date.now() - lastSseMessageAt;
        if (!eventSource || eventSource.readyState !== EventSource.OPEN || hiddenMs >= 5000 || silentMs >= 12000) {
          sseFailures = 0;
          connectSSE();
          if (clientPermissionDenied || !isClientFirebaseActive()) {
            handleForceSyncServer(true);
          }
        }
      }
    };

    const handleOnlineReconnect = () => {
      sseFailures = 0;
      connectSSE();
      if (clientPermissionDenied || !isClientFirebaseActive()) {
        handleForceSyncServer(true);
      }
    };

    const handleBfcacheRestore = () => {
      console.log('[AppSync] Página restaurada do cache do celular (bfcache). Atualizando mapas agora...');
      sseFailures = 0;
      connectSSE();
      fetchLiveMapsFromServer(true);
    };

    sseWatchdogInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const silentMs = Date.now() - lastSseMessageAt;
      if (!eventSource || eventSource.readyState !== EventSource.OPEN || silentMs > 35000) {
        console.warn('[SSE] Stream silencioso ou fechado no dispositivo móvel. Reconectando...');
        sseFailures = 0;
        connectSSE();
        fetchLiveMapsFromServer(false);
      } else if (syncProfileForFirestore === 'mobile') {
        const fsFresh = isClientFirebaseActive() && !clientPermissionDenied && getLastCollectionSyncTime('importedRoutes') > 0 && Date.now() - getLastCollectionSyncTime('importedRoutes') < 20000;
        if (!fsFresh) {
          fetchLiveMapsFromServer(false);
        }
      }
    }, 15000);

    document.addEventListener('visibilitychange', handleVisibilityReconnect);
    window.addEventListener('online', handleOnlineReconnect);
    window.addEventListener('logiroute_bfcache_restore', handleBfcacheRestore);
    connectSSE();

    return () => {
      isDisposed = true;
      document.removeEventListener('visibilitychange', handleVisibilityReconnect);
      window.removeEventListener('online', handleOnlineReconnect);
      window.removeEventListener('logiroute_bfcache_restore', handleBfcacheRestore);
      if (sseWatchdogInterval) {
        clearInterval(sseWatchdogInterval);
      }
      if (pendingSseTimeout) {
        clearTimeout(pendingSseTimeout);
      }
      if (eventSource) {
        try { eventSource.close(); } catch (e) {}
      }
      if (reconnectTimeout) {
        clearTimeout(reconnectTimeout);
      }
    };
  }, [clientPermissionDenied]);

  // Real-time synchronization across tabs of the SAME browser
  useEffect(() => {
    const channel = typeof window !== 'undefined' && 'BroadcastChannel' in window
      ? new BroadcastChannel('logiroute_realtime_sync')
      : null;

    const reloadServerState = async () => {
      if (isClientFirebaseActive()) {
        const directDb = await fetchDirectlyFromFirestore();
        if (directDb) applyDirectDb(directDb);
      } else {
        try {
          const res = await fetch('/api/db');
          if (res.ok) {
            const data = await res.json();
            if (data.success && data.db) applyDirectDb(data.db);
          }
        } catch (e) {}
      }
    };

    if (channel) {
      channel.onmessage = (event) => {
        if (event.data && event.data.type === 'RESET_PLATFORM') {
          reloadServerState();
        }
      };
    }

    return () => {
      if (channel) channel.close();
    };
  }, []);

  // Global tab navigation event listener
  useEffect(() => {
    const handleNav = (e: any) => {
      if (e?.detail) {
        setActiveTab(e.detail);
        try { localStorage.setItem('logiroute_active_tab', e.detail); } catch (err) {}
      }
    };
    window.addEventListener('logiroute:navigate-tab', handleNav);
    return () => window.removeEventListener('logiroute:navigate-tab', handleNav);
  }, []);

  // Guardião anti tela branca: valida e normaliza a aba ativa para o perfil logado
  useEffect(() => {
    if (!currentUser) return;
    const role = currentUser.role;

    const allowedTabs: Record<string, string[]> = {
      conferente: ['conferencias', 'carregamento', 'liga'],
      empilhador: ['carregamento', 'descarregamento', 'liga'],
      auxiliar_logistica: [
        'reconciliacao', 'historico', 'divergencias', 'mapas_importados',
        'sincronizador', 'vales_view', 'pasta_evidencias', 'sobras',
        'monitoramento_view', 'dashboard', 'cadastros', 'efd_histograma',
        'liga', 'backup', 'exportar', 'carregamento', 'conferencias'
      ],
      financeiro: [
        'reconciliacao', 'historico', 'divergencias', 'mapas_importados',
        'sincronizador', 'vales_view', 'pasta_evidencias', 'sobras',
        'monitoramento_view', 'dashboard', 'cadastros', 'efd_histograma',
        'liga', 'backup', 'exportar', 'carregamento', 'conferencias'
      ],
      monitoramento: [
        'monitoramento_view', 'historico', 'divergencias', 'sobras',
        'carregamento', 'liga'
      ],
      gestor: [
        'dashboard', 'cadastros', 'efd_histograma', 'reconciliacao',
        'historico', 'divergencias', 'mapas_importados', 'sincronizador',
        'vales_view', 'pasta_evidencias', 'sobras', 'carregamento',
        'conferencias', 'monitoramento_view', 'liga', 'backup', 'exportar'
      ]
    };

    const allowed = allowedTabs[role];
    if (allowed && !allowed.includes(activeTab)) {
      const defaultTab = 
        role === 'empilhador' ? 'carregamento' :
        role === 'conferente' ? 'conferencias' :
        role === 'auxiliar_logistica' ? 'reconciliacao' :
        role === 'financeiro' ? 'reconciliacao' :
        role === 'monitoramento' ? 'monitoramento_view' :
        'dashboard';
      setActiveTab(defaultTab);
      try { localStorage.setItem('logiroute_active_tab', defaultTab); } catch (e) {}
    } else {
      try { localStorage.setItem('logiroute_active_tab', activeTab); } catch (e) {}
    }
  }, [currentUser, activeTab]);

  // Disabled auto-generation of delay alerts to keep database alerts pristine
  /*
  useEffect(() => {
    ...
  }, [importedRoutes, fiscalAlerts]);
  */

  // Sync state changes back to AppStore (localStorage) and Server
  const handleSaveUsers = (newUsers: User[]) => {
    const { cleanedUsers: deduplicated, duplicateIds } = deduplicateUsersComprehensive(newUsers);
    if (duplicateIds.length > 0) {
      duplicateIds.forEach(id => {
        deleteDocFromFirestore('users', id).catch(() => {});
      });
    }
    setUsers(deduplicated);
    pushDatabaseToServer({ users: deduplicated });
  };

  const handleSaveDrivers = (newDrivers: Driver[]) => {
    setDrivers(newDrivers);
    pushDatabaseToServer({ drivers: newDrivers });
  };

  const handleSaveVehicles = (newVehicles: Vehicle[]) => {
    setVehicles(newVehicles);
    pushDatabaseToServer({ vehicles: newVehicles });
  };

  const handleSaveProducts = (newProducts: Product[]) => {
    const repaired = repairProductsList(newProducts);
    setProducts(repaired);
    pushDatabaseToServer({ products: repaired });
  };

  const handleSaveAudits = (newAudits: AuditSession[]) => {
    const timestamp = new Date().toISOString();
    const prevAudits = auditsRef.current || audits;
    const prevMap = new Map<string, AuditSession>();
    prevAudits.forEach(a => { if (a?.id) prevMap.set(a.id, a); });

    const updatedAudits = newAudits.map(newAudit => {
      const oldAudit = prevMap.get(newAudit.id);
      // Fast-path O(1): untouched objects keep the exact same reference
      if (oldAudit && oldAudit === newAudit) {
        return newAudit;
      }
      const isExplicitLocalReopen =
        (newAudit.reopened === true && (!oldAudit?.reopened || newAudit.reopenedAt !== oldAudit?.reopenedAt) && (newAudit.history?.length || 0) > (oldAudit?.history?.length || 0)) ||
        (newAudit.reopeningRequested === true && !oldAudit?.reopeningRequested);
      if (oldAudit && isAuditFinalized(oldAudit) && !isAuditFinalized(newAudit) && !canRegressFinalizedAudit(oldAudit, newAudit) && !isExplicitLocalReopen) {
        return oldAudit;
      }
      const oldFunctional = oldAudit ? { ...oldAudit, updatedAt: undefined, lastUpdatedBy: undefined } : null;
      const newFunctional = { ...newAudit, updatedAt: undefined, lastUpdatedBy: undefined };
      if (!oldFunctional || JSON.stringify(oldFunctional) !== JSON.stringify(newFunctional)) {
        const hasFreshPreStamp = Boolean(
          newAudit.updatedAt &&
          (!oldAudit?.updatedAt || newAudit.updatedAt > oldAudit.updatedAt) &&
          Date.now() - new Date(newAudit.updatedAt).getTime() < 10000
        );
        return {
          ...newAudit,
          updatedAt: hasFreshPreStamp ? newAudit.updatedAt : timestamp,
          lastUpdatedBy: (hasFreshPreStamp && newAudit.lastUpdatedBy) ? newAudit.lastUpdatedBy : (currentUser?.name || 'Sistema')
        };
      }
      return newAudit;
    });

    const cleaned = cleanAudits(updatedAudits);
    auditsRef.current = cleaned;
    setAudits(cleaned);
    pushDatabaseToServer({ audits: cleaned });
  };

  const handleSaveForecasts = (newForecasts: ReturnForecast[]) => {
    const cleaned = cleanReturnForecasts(newForecasts);
    setReturnForecasts(cleaned);
    pushDatabaseToServer({ returnForecasts: cleaned });
  };

  const handleSaveAlerts = (newAlerts: FiscalAlert[]) => {
    setFiscalAlerts(newAlerts);
    pushDatabaseToServer({ fiscalAlerts: newAlerts });
  };

  const handleSaveImportedRoutes = (newRoutes: ImportedRoute[]) => {
    const timestamp = new Date().toISOString();
    const prevRoutes = importedRoutesRef.current || importedRoutes;
    const prevMap = new Map<string, ImportedRoute>();
    prevRoutes.forEach(r => {
      if (!r) return;
      const k = `${normalizeMapCode(r.routeMap).toUpperCase()}_${r.routeDate || ''}`;
      prevMap.set(k, r);
    });

    const updatedRoutes = newRoutes.map(newRoute => {
      const k = `${normalizeMapCode(newRoute.routeMap).toUpperCase()}_${newRoute.routeDate || ''}`;
      const oldRoute = prevMap.get(k);
      // Fast-path O(1): untouched route reference
      if (oldRoute && oldRoute === newRoute) {
        return newRoute;
      }
      const oldFunctional = oldRoute ? { ...oldRoute, updatedAt: undefined } : null;
      const newFunctional = { ...newRoute, updatedAt: undefined };
      if (!oldFunctional || JSON.stringify(oldFunctional) !== JSON.stringify(newFunctional)) {
        const hasFreshPreStamp = Boolean(
          newRoute.updatedAt &&
          (!oldRoute?.updatedAt || newRoute.updatedAt > oldRoute.updatedAt) &&
          Date.now() - new Date(newRoute.updatedAt).getTime() < 10000
        );
        return {
          ...newRoute,
          updatedAt: hasFreshPreStamp ? newRoute.updatedAt : timestamp
        };
      }
      return newRoute;
    });

    const cleaned = cleanImportedRoutes(updatedRoutes, auditsRef.current);
    importedRoutesRef.current = cleaned;
    setImportedRoutes(cleaned);
    pushDatabaseToServer({ importedRoutes: cleaned }, true);
  };

  // Atomic submission bundle for Conferente -> Fiscal (saves audit + route status + alert in ONE shot)
  const handleSubmitAuditBundle = async (bundle: {
    audits: AuditSession[];
    alerts?: FiscalAlert[];
    importedRoutes?: ImportedRoute[];
    targetAudit: AuditSession;
    targetRoutes?: ImportedRoute[];
    newAlert?: FiscalAlert | null;
  }): Promise<{ ok: boolean; firestoreOk: boolean; serverOk: boolean; firestoreBlocked: boolean }> => {
    const nowIso = new Date().toISOString();
    const writeNow = Date.now();
    lastWriteTime.current = writeNow;
    try { localStorage.removeItem('logiroute_explicit_reset'); } catch (e) {}

    // 1. Clean & stamp audits (anti-regression preserved)
    const prevAudits = auditsRef.current || audits;
    const prevAuditMap = new Map<string, AuditSession>();
    prevAudits.forEach(a => { if (a?.id) prevAuditMap.set(a.id, a); });

    const stampedAudits = bundle.audits.map(newAudit => {
      const oldAudit = prevAuditMap.get(newAudit.id);
      if (oldAudit && oldAudit === newAudit) return newAudit;
      if (newAudit.id === bundle.targetAudit.id) {
        return {
          ...newAudit,
          updatedAt: newAudit.updatedAt || nowIso,
          lastUpdatedBy: newAudit.lastUpdatedBy || currentUser?.name || 'Sistema'
        };
      }
      return newAudit;
    });
    const cleanedAudits = cleanAudits(stampedAudits);
    auditsRef.current = cleanedAudits;
    setAudits(cleanedAudits);
    lastWriteByKeyRef.current['audits'] = writeNow;

    // 2. Clean & stamp importedRoutes if provided
    let cleanedRoutes: ImportedRoute[] | undefined;
    if (bundle.importedRoutes) {
      const stampedRoutes = bundle.importedRoutes.map(r => {
        const isTarget = bundle.targetRoutes?.some(tr =>
          normalizeMapCode(tr.routeMap).toUpperCase() === normalizeMapCode(r.routeMap).toUpperCase() &&
          (tr.routeDate || '').slice(0, 10) === (r.routeDate || '').slice(0, 10)
        );
        return isTarget ? { ...r, updatedAt: r.updatedAt || nowIso } : r;
      });
      cleanedRoutes = cleanImportedRoutes(stampedRoutes, cleanedAudits);
      importedRoutesRef.current = cleanedRoutes;
      setImportedRoutes(cleanedRoutes);
      lastWriteByKeyRef.current['importedRoutes'] = writeNow;
    }

    // 3. Alerts if provided
    let nextAlerts: FiscalAlert[] | undefined;
    if (bundle.alerts) {
      nextAlerts = bundle.alerts;
      setFiscalAlerts(nextAlerts);
      lastWriteByKeyRef.current['fiscalAlerts'] = writeNow;
    }

    // 4. Unified payload saved to persistent local queue BEFORE network attempt
    const serverPayload: Record<string, any> = { audits: cleanedAudits };
    if (cleanedRoutes) serverPayload.importedRoutes = cleanedRoutes;
    if (nextAlerts) serverPayload.fiscalAlerts = nextAlerts;
    writePendingSyncQueue(serverPayload);

    // 5. Execute Firestore targeted batch + Server POST atomically in parallel
    const fsActive = isClientFirebaseActive() && !clientPermissionDenied;
    const firestoreBlocked = clientPermissionDenied || !isClientFirebaseActive();
    let firestoreOk = false;
    let serverOk = false;

    const batchOps: Array<{ colName: string; item: any }> = [
      { colName: 'audits', item: { ...bundle.targetAudit, updatedAt: bundle.targetAudit.updatedAt || nowIso } }
    ];
    if (bundle.newAlert) {
      batchOps.push({ colName: 'fiscalAlerts', item: bundle.newAlert });
    }
    if (bundle.targetRoutes && bundle.targetRoutes.length > 0) {
      bundle.targetRoutes.forEach(tr => {
        batchOps.push({ colName: 'importedRoutes', item: { ...tr, updatedAt: tr.updatedAt || nowIso } });
      });
    }

    const [fsRes, srvRes] = await Promise.all([
      fsActive
        ? saveTargetedBatchToFirestore(batchOps, 7000).catch((err) => {
            console.warn('[AtomicSubmit] Falha no lote Firestore:', err);
            return { ok: false, syncedToServer: false };
          })
        : Promise.resolve({ ok: false, syncedToServer: false }),
      postPayloadToServer(serverPayload).catch(() => false)
    ]);

    firestoreOk = Boolean(fsRes?.syncedToServer);
    serverOk = Boolean(srvRes);

    const payloadKeys = Object.keys(serverPayload);
    if (serverOk) {
      payloadKeys.forEach((k) => { delete pendingServerRetryRef.current[k]; });
    } else {
      pendingServerRetryRef.current = mergeIncrementalDbUpdate(pendingServerRetryRef.current, serverPayload);
    }

    if (fsActive) {
      if (firestoreOk) {
        payloadKeys.forEach((k) => { delete pendingFirestoreRetryRef.current[k]; });
        writePendingFsKeys(readPendingFsKeys().filter((k) => !payloadKeys.includes(k)));
      } else {
        pendingFirestoreRetryRef.current = mergeIncrementalDbUpdate(pendingFirestoreRetryRef.current, serverPayload);
        writePendingFsKeys([...readPendingFsKeys(), ...payloadKeys]);
      }
    }

    const clearedKeys = payloadKeys.filter((k) => {
      const srvDone = !(k in pendingServerRetryRef.current);
      const fsDone = !fsActive || !(k in pendingFirestoreRetryRef.current);
      return srvDone && fsDone;
    });
    if (clearedKeys.length > 0) {
      clearKeysFromPendingSyncQueue(clearedKeys);
    }

    return {
      ok: firestoreOk || serverOk,
      firestoreOk,
      serverOk,
      firestoreBlocked
    };
  };

  const handleSaveVales = (newVales: Vale[]) => {
    const cleaned = cleanVales(newVales);
    setVales(cleaned);
    pushDatabaseToServer({ vales: cleaned });
  };

  const handleSaveEmpilhadores = (newEmpilhadores: Empilhador[]) => {
    const cleaned = cleanEmpilhadores(newEmpilhadores);
    setEmpilhadores(cleaned);
    pushDatabaseToServer({ empilhadores: cleaned });
  };

  const handleSaveCarregamentos = (newCarregamentos: CarregamentoProcess[]) => {
    setCarregamentos(newCarregamentos);
    pushDatabaseToServer({ carregamentos: newCarregamentos, carregamentoProcesses: newCarregamentos });
  };

  const handleSaveLigaData = (data: {
    fiveSEntries?: FiveSEntry[];
    safetyReports?: SafetyReport[];
    blitzEntries?: BlitzRefugoEntry[];
    zeroBreakDeclarations?: ZeroBreakDeclaration[];
  }) => {
    const payload: any = {};
    if (data.fiveSEntries !== undefined) {
      setFiveSEntries(data.fiveSEntries);
      try { localStorage.setItem('ambev_liga_5s_entries', JSON.stringify(data.fiveSEntries)); } catch (e) {}
      payload.fiveSEntries = data.fiveSEntries;
    }
    if (data.safetyReports !== undefined) {
      setSafetyReports(data.safetyReports);
      try { localStorage.setItem('ambev_liga_safety_reports', JSON.stringify(data.safetyReports)); } catch (e) {}
      payload.safetyReports = data.safetyReports;
    }
    if (data.blitzEntries !== undefined) {
      setBlitzEntries(data.blitzEntries);
      try { localStorage.setItem('ambev_liga_blitz_entries', JSON.stringify(data.blitzEntries)); } catch (e) {}
      payload.blitzEntries = data.blitzEntries;
    }
    if (data.zeroBreakDeclarations !== undefined) {
      setZeroBreakDeclarations(data.zeroBreakDeclarations);
      try { localStorage.setItem('ambev_liga_break_declarations', JSON.stringify(data.zeroBreakDeclarations)); } catch (e) {}
      payload.zeroBreakDeclarations = data.zeroBreakDeclarations;
    }
    pushDatabaseToServer(payload);
  };

  // Switch tabs when current user role changes
  const handleUserChange = (user: User) => {
    setCurrentUser(user);
    try {
      localStorage.setItem('logiroute_authenticated_user_id', user.id);
      localStorage.setItem('logiroute_authenticated_user', JSON.stringify(user));
      localStorage.setItem('logiroute_last_login_username', user.username || user.id);
    } catch (e) {}
    if (user.role === 'empilhador') {
      setActiveTab('carregamento');
    } else if (user.role === 'conferente') {
      setActiveTab('conferencias');
    } else if (user.role === 'auxiliar_logistica' || user.role === 'financeiro') {
      setActiveTab('reconciliacao');
    } else if (user.role === 'gestor') {
      setActiveTab('dashboard');
    } else if (user.role === 'monitoramento') {
      setActiveTab('monitoramento_view');
    }
  };

  const handleLoginSuccess = (user: User) => {
    setCurrentUser(user);
    setIsAuthenticated(true);
    try {
      localStorage.setItem('logiroute_is_authenticated', 'true');
      localStorage.setItem('logiroute_authenticated_user_id', user.id);
      localStorage.setItem('logiroute_authenticated_user', JSON.stringify(user));
      localStorage.setItem('logiroute_last_login_username', user.username || user.id);
    } catch (e) {}

    // Route active tabs based on permission roles
    if (user.role === 'empilhador') {
      setActiveTab('carregamento');
    } else if (user.role === 'conferente') {
      setActiveTab('conferencias');
    } else if (user.role === 'auxiliar_logistica' || user.role === 'financeiro') {
      setActiveTab('reconciliacao');
    } else if (user.role === 'gestor') {
      setActiveTab('dashboard');
    } else if (user.role === 'monitoramento') {
      setActiveTab('monitoramento_view');
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    try {
      localStorage.removeItem('logiroute_is_authenticated');
      localStorage.removeItem('logiroute_authenticated_user_id');
      localStorage.removeItem('logiroute_authenticated_user');
    } catch (e) {}
  };

  // Render branded Login View if not authenticated
  if (!isAuthenticated) {
    return <LoginView users={users} onLoginSuccess={handleLoginSuccess} />;
  }

  if (!currentUser) {
    const availableUsers = users.length > 0 ? users : DEFAULT_USERS;
    const savedUserId = localStorage.getItem('logiroute_authenticated_user_id');
    const savedUserStr = localStorage.getItem('logiroute_authenticated_user');
    let fallbackUser: User | null = null;
    if (savedUserStr) {
      try { fallbackUser = JSON.parse(savedUserStr); } catch (e) {}
    }
    if (!fallbackUser && savedUserId) {
      fallbackUser = availableUsers.find(u => u.id === savedUserId || (u.username && u.username.toLowerCase() === savedUserId.toLowerCase())) || null;
    }

    if (fallbackUser) {
      setTimeout(() => setCurrentUser(fallbackUser), 0);
    } else {
      setTimeout(() => {
        setIsAuthenticated(false);
        try { localStorage.removeItem('logiroute_is_authenticated'); } catch (e) {}
      }, 0);
    }

    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="text-white text-center">
          <div className="w-10 h-10 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="font-semibold text-lg">Carregando plataforma de retornos...</p>
        </div>
      </div>
    );
  }

  // Tomorrow's date string
  const tomorrowStr = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  })();

  // Filter audits for deadlines only for roles that see the popup
  const shouldCheckDeadlines = currentUser && (currentUser.role === 'gestor' || currentUser.role === 'auxiliar_logistica') && !hasShownDeadlinePopup;
  const pendingDeadlines = shouldCheckDeadlines
    ? (audits || []).filter(audit => {
        if (!audit) return false;
        if (audit.surplusFlowStatus === 'ENVIADO') return false;
        if (!audit.deliveryDate || audit.deliveryDate !== tomorrowStr) return false;
        
        const hasSurplus = (audit.items || []).some(i => {
          const phys = i.rePhysicalQty !== undefined ? i.rePhysicalQty : i.physicalQty;
          return phys > (i.fiscalQty ?? 0);
        }) || (audit.assets || []).some(a => {
          const phys = a.rePhysicalQty !== undefined ? a.rePhysicalQty : a.physicalQty;
          return phys > (a.fiscalQty ?? 0);
        });
        
        return hasSurplus;
      })
    : [];

  const showDeadlineModal = shouldCheckDeadlines && pendingDeadlines.length > 0;

  // Sent audits to notify monitoramento
  const sentAuditsToNotify = currentUser && currentUser.role === 'monitoramento'
    ? (audits || []).filter(audit => {
        if (!audit) return false;
        if (audit.surplusFlowStatus !== 'ENVIADO') return false;
        
        const hasSurplus = (audit.items || []).some(i => {
          const phys = i.rePhysicalQty !== undefined ? i.rePhysicalQty : i.physicalQty;
          return phys > (i.fiscalQty ?? 0);
        }) || (audit.assets || []).some(a => {
          const phys = a.rePhysicalQty !== undefined ? a.rePhysicalQty : a.physicalQty;
          return phys > (a.fiscalQty ?? 0);
        });
        
        return hasSurplus && !acknowledgedSent.includes(audit.id);
      })
    : [];

  const downloadSobrasCSV = (auditsToDownload: AuditSession[]) => {
    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Mapa;Placa;Motorista;Codigo NB;Data de Entrega;Produto/Ativo;Quantidade Sobra\n";
    
    auditsToDownload.forEach(audit => {
      const driver = drivers.find(d => d.id === audit.driverId)?.name || 'Desconhecido';
      
      const surpluses = [
        ...audit.items.filter(i => (i.rePhysicalQty !== undefined ? i.rePhysicalQty : i.physicalQty) > (i.fiscalQty ?? 0)).map(i => ({
          description: i.productDescription,
          qty: (i.rePhysicalQty !== undefined ? i.rePhysicalQty : i.physicalQty) - (i.fiscalQty ?? 0)
        })),
        ...audit.assets.filter(a => (a.rePhysicalQty !== undefined ? a.rePhysicalQty : a.physicalQty) > (a.fiscalQty ?? 0)).map(a => ({
          description: a.assetName,
          qty: (a.rePhysicalQty !== undefined ? a.rePhysicalQty : a.physicalQty) - (a.fiscalQty ?? 0)
        }))
      ];
      
      surpluses.forEach(s => {
        csvContent += `"${audit.routeMap}";"${audit.plate}";"${driver}";"${audit.clientCodeNB || ''}";"${audit.deliveryDate || ''}";"${s.description}";"${s.qty}"\n`;
      });
    });
    
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `sobras_prazo_amanha_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };


  return (
    <div className="min-h-screen bg-slate-50 flex flex-row font-sans text-slate-800" id="main_app_wrapper">
      {/* Sidebar with collapse toggle - Oculta para Conferente e Empilhador para liberar 100% de tela no celular */}
      {isAuthenticated && currentUser && currentUser.role !== 'conferente' && currentUser.role !== 'empilhador' && (
        <Sidebar
          currentUser={currentUser}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          audits={audits}
          vales={vales}
          pendingSobrasCount={controleSobras.filter(s => s.status === 'PENDENTE').length}
          collapsed={sidebarCollapsed}
          onToggleCollapse={handleToggleSidebar}
          onLogout={handleLogout}
        />
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Shared Navigation Header with Profile Switcher */}
        <Header
          currentUser={currentUser}
          users={users}
          onUserChange={handleUserChange}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          onLogout={handleLogout}
          fiscalAlerts={fiscalAlerts}
          onSaveAlerts={handleSaveAlerts}
          theme={theme}
          onToggleTheme={() => setTheme(t => t === 'dark' ? 'light' : 'dark')}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={handleToggleSidebar}
        />

      {/* Database Schedule Countdown Warning Banner */}
      <DatabaseScheduleBanner currentUser={currentUser} />

      {/* Permission Denied Operational Fallback Banner (visível para gestão, fiscal, conferente e empilhador) */}
      {clientPermissionDenied && (
        <div className="bg-amber-500/10 border-b border-amber-500/30 text-amber-900 dark:text-amber-200 py-2.5 px-4" id="firestore_permission_warning_banner">
          <div className="w-full px-1 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                {(currentUser?.role === 'gestor' || currentUser?.role === 'auxiliar_logistica') ? (
                  <>
                    <span className="font-bold block text-sm">
                      Modo Servidor Local + Histórico Recuperado Ativo ({audits.length} auditorias • {importedRoutes.length} rotas)
                    </span>
                    <span className="text-xs text-slate-700 dark:text-slate-300">
                      O Firestore da nuvem (<code>retorno-de-rota-pau-brasil</code> / <code>default</code>) retornou permissão bloqueada. Todos os registros anteriores e retroativos foram carregados do servidor local enquanto as regras do Firebase Console não forem liberadas.
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-bold block text-xs sm:text-sm">
                      Sincronização em modo contingência ({importedRoutes.length} mapas disponíveis)
                    </span>
                    <span className="text-[11px] sm:text-xs text-slate-700 dark:text-slate-300">
                      Conexão direta com a nuvem bloqueada por permissão. Usando o servidor local como fallback — toque em Atualizar Mapas se algum veículo não aparecer.
                    </span>
                  </>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
              <button
                type="button"
                onClick={() => handleRefreshMaps()}
                className="bg-white/90 hover:bg-white text-amber-900 text-xs font-semibold py-1.5 px-3 rounded-md border border-amber-500/30 transition-all flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Atualizar
              </button>
              <button
                type="button"
                onClick={() => handleHardCleanCache()}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold py-1.5 px-3 rounded-md transition-all flex items-center gap-1 cursor-pointer"
                title="Limpa o cache do navegador sem deslogar e busca os mapas atualizados"
              >
                Limpar Cache
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Workspace Routing based on Profile & Tab */}
      <main className="flex-grow">
        
        {/* VIEW SOBRAS: CONTROLE DE SOBRAS E VALIDADE 30 DIAS */}
        {activeTab === 'sobras' && (
          <ControleSobrasView
            currentUser={currentUser}
            audits={audits}
            onSaveAudits={handleSaveAudits}
            products={products}
            controleSobras={controleSobras}
            onSaveControleSobras={handleSaveControleSobras}
          />
        )}

        {/* VIEW: DESCARREGAMENTO, CARREGAMENTO & DISTRIBUIÇÃO COM EMPILHADOR */}
        {activeTab === 'carregamento' && (
          <EmpilhadorView
            currentUser={currentUser}
            empilhadores={empilhadores}
            onSaveEmpilhadores={handleSaveEmpilhadores}
            carregamentos={carregamentos}
            onSaveCarregamentos={handleSaveCarregamentos}
            importedRoutes={importedRoutes}
            onSaveImportedRoutes={handleSaveImportedRoutes}
            audits={audits}
            onSaveAudits={handleSaveAudits}
            returnForecasts={returnForecasts}
            onSaveForecasts={handleSaveForecasts}
            fiscalAlerts={fiscalAlerts}
            onSaveAlerts={handleSaveAlerts}
            vehicles={vehicles}
            drivers={drivers}
            products={products}
            activeAssets={activeAssets}
            users={users}
            fiveSEntries={fiveSEntries}
            safetyReports={safetyReports}
            zeroBreakDeclarations={zeroBreakDeclarations}
            onNavigateTab={(tab: string) => setActiveTab(tab)}
          />
        )}

        {/* VIEW 1: CONFERENTE (PHYSICAL AUDITOR) */}
        {(currentUser.role === 'conferente' || currentUser.role === 'gestor' || currentUser.role === 'auxiliar_logistica' || currentUser.role === 'financeiro') && activeTab === 'conferencias' && (
          <ConferenteView
            currentUser={currentUser}
            drivers={drivers}
            vehicles={vehicles}
            products={products}
            activeAssets={activeAssets}
            audits={audits}
            onSaveAudits={handleSaveAudits}
            onSaveDrivers={handleSaveDrivers}
            onSaveVehicles={handleSaveVehicles}
            returnForecasts={returnForecasts}
            onSaveForecasts={handleSaveForecasts}
            fiscalAlerts={fiscalAlerts}
            onSaveAlerts={handleSaveAlerts}
            importedRoutes={importedRoutes}
            onSaveImportedRoutes={handleSaveImportedRoutes}
            carregamentos={carregamentos}
            onSaveCarregamentos={handleSaveCarregamentos}
            empilhadores={empilhadores}
            onSaveEmpilhadores={handleSaveEmpilhadores}
            blitzEntries={blitzEntries}
            onRefreshMaps={handleRefreshMaps}
            onCleanCache={handleHardCleanCache}
            onSubmitAuditBundle={handleSubmitAuditBundle}
            onNavigateTab={(tab: string) => setActiveTab(tab)}
          />
        )}

        {/* VIEW 2: AUXILIAR DE LOGÍSTICA & FINANCEIRO (FISCAL WORKSPACE & HISTORY) */}
        {(currentUser.role === 'auxiliar_logistica' || currentUser.role === 'financeiro' || currentUser.role === 'gestor') && (activeTab === 'reconciliacao' || activeTab === 'historico' || activeTab === 'divergencias' || activeTab === 'mapas_importados' || activeTab === 'sincronizador' || activeTab === 'vales_view' || activeTab === 'pasta_evidencias') && (
          <FiscalView
            currentUser={currentUser}
            users={users}
            drivers={drivers}
            onSaveDrivers={handleSaveDrivers}
            vehicles={vehicles}
            products={products}
            onSaveProducts={handleSaveProducts}
            activeAssets={activeAssets}
            audits={audits}
            onSaveAudits={handleSaveAudits}
            fiscalAlerts={fiscalAlerts}
            onSaveAlerts={handleSaveAlerts}
            importedRoutes={importedRoutes}
            onSaveImportedRoutes={handleSaveImportedRoutes}
            vales={vales}
            onSaveVales={handleSaveVales}
            carregamentos={carregamentos}
            onSaveCarregamentos={handleSaveCarregamentos}
            activeTab={activeTab}
            onResetPlatformData={handleResetPlatformData}
            returnForecasts={returnForecasts}
            onSaveForecasts={handleSaveForecasts}
            fiveSEntries={fiveSEntries}
            safetyReports={safetyReports}
            zeroBreakDeclarations={zeroBreakDeclarations}
            onSaveLigaData={handleSaveLigaData}
            onRefreshMaps={handleRefreshMaps}
            onTabChange={setActiveTab}
            onSubmitAuditBundle={handleSubmitAuditBundle}
          />
        )}

        {/* VIEW 4: MONITORAMENTO SPECIFIC ROUTING */}
        {(currentUser.role === 'monitoramento' || currentUser.role === 'gestor' || currentUser.role === 'financeiro' || currentUser.role === 'auxiliar_logistica') && activeTab === 'monitoramento_view' && (
          <MonitoramentoView
            currentUser={currentUser}
            importedRoutes={importedRoutes}
            onSaveImportedRoutes={handleSaveImportedRoutes}
            returnForecasts={returnForecasts}
            onSaveForecasts={handleSaveForecasts}
            drivers={drivers}
            onSaveDrivers={handleSaveDrivers}
            vehicles={vehicles}
            audits={audits}
            onSaveAudits={handleSaveAudits}
          />
        )}
        {currentUser.role === 'monitoramento' && (activeTab === 'historico' || activeTab === 'divergencias') && (
          <FiscalView
            currentUser={currentUser}
            users={users}
            drivers={drivers}
            onSaveDrivers={handleSaveDrivers}
            vehicles={vehicles}
            products={products}
            onSaveProducts={handleSaveProducts}
            activeAssets={activeAssets}
            audits={audits}
            onSaveAudits={handleSaveAudits}
            fiscalAlerts={fiscalAlerts}
            onSaveAlerts={handleSaveAlerts}
            importedRoutes={importedRoutes}
            onSaveImportedRoutes={handleSaveImportedRoutes}
            vales={vales}
            onSaveVales={handleSaveVales}
            carregamentos={carregamentos}
            onSaveCarregamentos={handleSaveCarregamentos}
            activeTab={activeTab}
            onResetPlatformData={handleResetPlatformData}
            returnForecasts={returnForecasts}
            onSaveForecasts={handleSaveForecasts}
            fiveSEntries={fiveSEntries}
            safetyReports={safetyReports}
            zeroBreakDeclarations={zeroBreakDeclarations}
            onSaveLigaData={handleSaveLigaData}
            onRefreshMaps={handleRefreshMaps}
          />
        )}

        {/* VIEW 3: GESTOR & AUXILIAR DE LOGÍSTICA & FINANCEIRO (CADASTROS & DASHBOARD ACCESS) */}
        {(currentUser.role === 'gestor' || currentUser.role === 'auxiliar_logistica' || currentUser.role === 'financeiro') && (
          <>
            {(currentUser.role === 'gestor' || currentUser.role === 'auxiliar_logistica' || currentUser.role === 'financeiro') && activeTab === 'dashboard' && (
              <GestorDashboard
                currentUser={currentUser}
                drivers={drivers}
                vehicles={vehicles}
                products={products}
                activeAssets={activeAssets}
                audits={audits}
                users={users}
                onSaveUsers={handleSaveUsers}
                onSaveDrivers={handleSaveDrivers}
                onSaveVehicles={handleSaveVehicles}
                onSaveProducts={handleSaveProducts}
                onSaveAudits={handleSaveAudits}
                importedRoutes={importedRoutes}
                onSaveImportedRoutes={handleSaveImportedRoutes}
                vales={vales}
                onSaveVales={handleSaveVales}
                carregamentos={carregamentos}
                onSaveCarregamentos={handleSaveCarregamentos}
                empilhadores={empilhadores}
                onSaveEmpilhadores={handleSaveEmpilhadores}
                forceTab="dashboard"
                auditLogs={auditLogs}
                blitzEntries={blitzEntries}
                returnForecasts={returnForecasts}
                customManualHTML={customManualHTML}
                onSaveCustomManual={handleSaveCustomManual}
                onResetPlatformData={handleResetPlatformData}
                onNavigateTab={(tab: string) => setActiveTab(tab)}
              />
            )}

            {activeTab === 'cadastros' && (
              <GestorDashboard
                currentUser={currentUser}
                drivers={drivers}
                vehicles={vehicles}
                products={products}
                activeAssets={activeAssets}
                audits={audits}
                users={users}
                onSaveUsers={handleSaveUsers}
                onSaveDrivers={handleSaveDrivers}
                onSaveVehicles={handleSaveVehicles}
                onSaveProducts={handleSaveProducts}
                onSaveAudits={handleSaveAudits}
                importedRoutes={importedRoutes}
                onSaveImportedRoutes={handleSaveImportedRoutes}
                vales={vales}
                onSaveVales={handleSaveVales}
                carregamentos={carregamentos}
                onSaveCarregamentos={handleSaveCarregamentos}
                empilhadores={empilhadores}
                onSaveEmpilhadores={handleSaveEmpilhadores}
                forceTab="cadastros"
                auditLogs={auditLogs}
                blitzEntries={blitzEntries}
                returnForecasts={returnForecasts}
                customManualHTML={customManualHTML}
                onSaveCustomManual={handleSaveCustomManual}
                onResetPlatformData={handleResetPlatformData}
                onNavigateTab={(tab: string) => setActiveTab(tab)}
              />
            )}

            {activeTab === 'efd_histograma' && (
              <GestorDashboard
                currentUser={currentUser}
                drivers={drivers}
                vehicles={vehicles}
                products={products}
                activeAssets={activeAssets}
                audits={audits}
                users={users}
                onSaveUsers={handleSaveUsers}
                onSaveDrivers={handleSaveDrivers}
                onSaveVehicles={handleSaveVehicles}
                onSaveProducts={handleSaveProducts}
                onSaveAudits={handleSaveAudits}
                importedRoutes={importedRoutes}
                onSaveImportedRoutes={handleSaveImportedRoutes}
                vales={vales}
                onSaveVales={handleSaveVales}
                carregamentos={carregamentos}
                onSaveCarregamentos={handleSaveCarregamentos}
                empilhadores={empilhadores}
                onSaveEmpilhadores={handleSaveEmpilhadores}
                forceTab="efd_histograma"
                auditLogs={auditLogs}
                blitzEntries={blitzEntries}
                returnForecasts={returnForecasts}
                customManualHTML={customManualHTML}
                onSaveCustomManual={handleSaveCustomManual}
                onResetPlatformData={handleResetPlatformData}
                onNavigateTab={(tab: string) => setActiveTab(tab)}
              />
            )}
          </>
        )}

        {/* VIEW: LIGA OPERACIONAL DPO (GAMIFICAÇÃO, HISTÓRICO INDIVIDUAL E PONTOS) */}
        {activeTab === 'liga' && (
          <div className="w-full px-4 sm:px-6 lg:px-8 py-6">
            <LigaView
              currentUser={currentUser}
              users={users}
              drivers={drivers}
              audits={audits}
              importedRoutes={importedRoutes}
              carregamentos={carregamentos}
              empilhadores={empilhadores}
              fiveSEntries={fiveSEntries}
              safetyReports={safetyReports}
              blitzEntries={blitzEntries}
              zeroBreakDeclarations={zeroBreakDeclarations}
              onSaveLigaData={handleSaveLigaData}
              onForceSync={() => handleForceSyncServer(true)}
              onNavigateTab={(tab: string) => setActiveTab(tab)}
            />
          </div>
        )}

        {/* VIEW: CENTRAL DE BACKUP DIÁRIO & EXPORTAÇÃO MULTIPLATAFORMA */}
        {(activeTab === 'backup' || activeTab === 'exportar') && (
          <div className="w-full px-4 sm:px-6 lg:px-8 py-6">
            <ExportDataView
              currentUser={currentUser}
              drivers={drivers}
              vehicles={vehicles}
              products={products}
              activeAssets={activeAssets}
              audits={audits}
              users={users}
              importedRoutes={importedRoutes}
              vales={vales}
              auditLogs={auditLogs}
              customManualHTML={customManualHTML}
              carregamentos={carregamentos}
              fiscalAlerts={fiscalAlerts}
            />
          </div>
        )}

        {/* VIEW FALLBACK DE SEGURANÇA TOTAL (ANTI TELA BRANCA): CASO NENHUMA ABA ESPECÍFICA TENHA SIDO ACIONADA */}
        {!['sobras', 'carregamento', 'descarregamento', 'conferencias', 'reconciliacao', 'historico', 'divergencias', 'mapas_importados', 'sincronizador', 'vales_view', 'pasta_evidencias', 'monitoramento_view', 'dashboard', 'cadastros', 'efd_histograma', 'liga', 'backup', 'exportar'].includes(activeTab) && (
          currentUser.role === 'conferente' ? (
            <ConferenteView
              currentUser={currentUser}
              drivers={drivers}
              vehicles={vehicles}
              products={products}
              activeAssets={activeAssets}
              audits={audits}
              onSaveAudits={handleSaveAudits}
              onSaveDrivers={handleSaveDrivers}
              onSaveVehicles={handleSaveVehicles}
              returnForecasts={returnForecasts}
              onSaveForecasts={handleSaveForecasts}
              fiscalAlerts={fiscalAlerts}
              onSaveAlerts={handleSaveAlerts}
              importedRoutes={importedRoutes}
              onSaveImportedRoutes={handleSaveImportedRoutes}
              carregamentos={carregamentos}
              onSaveCarregamentos={handleSaveCarregamentos}
              empilhadores={empilhadores}
              onSaveEmpilhadores={handleSaveEmpilhadores}
              blitzEntries={blitzEntries}
              onRefreshMaps={handleRefreshMaps}
              onCleanCache={handleHardCleanCache}
              onSubmitAuditBundle={handleSubmitAuditBundle}
              onNavigateTab={(tab: string) => setActiveTab(tab)}
            />
          ) : currentUser.role === 'empilhador' ? (
            <EmpilhadorView
              currentUser={currentUser}
              empilhadores={empilhadores}
              onSaveEmpilhadores={handleSaveEmpilhadores}
              carregamentos={carregamentos}
              onSaveCarregamentos={handleSaveCarregamentos}
              importedRoutes={importedRoutes}
              onSaveImportedRoutes={handleSaveImportedRoutes}
              audits={audits}
              onSaveAudits={handleSaveAudits}
              returnForecasts={returnForecasts}
              onSaveForecasts={handleSaveForecasts}
              fiscalAlerts={fiscalAlerts}
              onSaveAlerts={handleSaveAlerts}
              vehicles={vehicles}
              drivers={drivers}
              products={products}
              activeAssets={activeAssets}
              users={users}
              fiveSEntries={fiveSEntries}
              safetyReports={safetyReports}
              zeroBreakDeclarations={zeroBreakDeclarations}
              onNavigateTab={(tab: string) => setActiveTab(tab)}
            />
          ) : currentUser.role === 'monitoramento' ? (
            <MonitoramentoView
              currentUser={currentUser}
              importedRoutes={importedRoutes}
              onSaveImportedRoutes={handleSaveImportedRoutes}
              returnForecasts={returnForecasts}
              onSaveForecasts={handleSaveForecasts}
              drivers={drivers}
              onSaveDrivers={handleSaveDrivers}
              vehicles={vehicles}
              audits={audits}
              onSaveAudits={handleSaveAudits}
            />
          ) : currentUser.role === 'gestor' ? (
            <GestorDashboard
              currentUser={currentUser}
              drivers={drivers}
              vehicles={vehicles}
              products={products}
              activeAssets={activeAssets}
              audits={audits}
              users={users}
              onSaveUsers={handleSaveUsers}
              onSaveDrivers={handleSaveDrivers}
              onSaveVehicles={handleSaveVehicles}
              onSaveProducts={handleSaveProducts}
              onSaveAudits={handleSaveAudits}
              importedRoutes={importedRoutes}
              onSaveImportedRoutes={handleSaveImportedRoutes}
              vales={vales}
              onSaveVales={handleSaveVales}
              carregamentos={carregamentos}
              onSaveCarregamentos={handleSaveCarregamentos}
              empilhadores={empilhadores}
              onSaveEmpilhadores={handleSaveEmpilhadores}
              forceTab="dashboard"
              auditLogs={auditLogs}
              customManualHTML={customManualHTML}
              onSaveCustomManual={handleSaveCustomManual}
              onResetPlatformData={handleResetPlatformData}
              onNavigateTab={(tab: string) => setActiveTab(tab)}
            />
          ) : (
            <FiscalView
              currentUser={currentUser}
              users={users}
              drivers={drivers}
              onSaveDrivers={handleSaveDrivers}
              vehicles={vehicles}
              products={products}
              onSaveProducts={handleSaveProducts}
              activeAssets={activeAssets}
              audits={audits}
              onSaveAudits={handleSaveAudits}
              fiscalAlerts={fiscalAlerts}
              onSaveAlerts={handleSaveAlerts}
              importedRoutes={importedRoutes}
              onSaveImportedRoutes={handleSaveImportedRoutes}
              vales={vales}
              onSaveVales={handleSaveVales}
              carregamentos={carregamentos}
              onSaveCarregamentos={handleSaveCarregamentos}
              activeTab="reconciliacao"
              onResetPlatformData={handleResetPlatformData}
              returnForecasts={returnForecasts}
              onSaveForecasts={handleSaveForecasts}
              fiveSEntries={fiveSEntries}
              safetyReports={safetyReports}
              zeroBreakDeclarations={zeroBreakDeclarations}
              onSaveLigaData={handleSaveLigaData}
              onRefreshMaps={handleRefreshMaps}
            />
          )
        )}
      </main>

      {/* Manual de uso da plataforma com exportação para PDF */}
      {isAuthenticated && currentUser && <PlatformManual customManualHTML={customManualHTML} />}

      {/* Sticky footer indicating production-ready definitive system */}
      <footer className="bg-white border-t border-slate-200 py-4 text-center text-xxs text-slate-400 font-medium font-sans">
        <div className="w-full px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row justify-between items-center gap-2">
          <span>RETORNO DE ROTA PAU BRASIL GUARABIRA © 2026 • Sistema de Monitoramento e Máxima Eficiência de Retornos de Rota</span>
          <div className="flex items-center space-x-2">
            <span className="bg-emerald-100 text-emerald-800 text-[10px] px-2 py-0.5 rounded-full border border-emerald-200 uppercase font-extrabold font-mono flex items-center gap-1">
              <span className="h-1.5 w-1.5 bg-emerald-600 rounded-full animate-ping"></span>
              Modelo Definitivo Ativo
            </span>
            <span className="text-slate-500 font-medium">Ambiente Operacional Homologado Pau Brasil Distribuidora</span>
          </div>
        </div>
      </footer>

      {/* Agente de I.A flutuante para tirar dúvidas dos usuários */}
      {isAuthenticated && currentUser && (
        <AIAgentChat 
          importedRoutes={importedRoutes}
          audits={audits}
          vales={vales}
          drivers={drivers}
        />
      )}

      {/* MODAL 1: Sobra Deadline Warning for Gestor / Auxiliar Logística */}
      {showDeadlineModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 border border-slate-200 space-y-4">
            <div className="flex items-center space-x-3 text-amber-500">
              <div className="bg-amber-100 p-2.5 rounded-full">
                <AlertCircle className="h-6 w-6 text-amber-600 animate-pulse" />
              </div>
              <div>
                <h3 className="font-sans font-black text-slate-900 uppercase text-sm">Prazo de Entrega Amanhã!</h3>
                <span className="text-[10px] text-slate-400 font-semibold font-mono">Alerta de Sobra de Rota</span>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Identificamos <strong>{pendingDeadlines.length}</strong> mapa(s) de sobras cujas datas de entrega se encerram amanhã (<strong>{new Date(tomorrowStr + 'T00:00:00').toLocaleDateString('pt-BR')}</strong>). Por favor, realize a baixa no sistema para evitar desvios fora do prazo.
            </p>

            <div className="bg-slate-50 rounded-lg p-3 space-y-1.5 border border-slate-100 max-h-36 overflow-y-auto">
              {pendingDeadlines.map(d => (
                <div key={d.id} className="flex justify-between items-center text-xxs font-mono text-slate-500 border-b border-slate-100 pb-1 last:border-none last:pb-0">
                  <span>Mapa: <strong>{d.routeMap}</strong> ({d.plate})</span>
                  <span>NB: {d.clientCodeNB || 'Não informado'}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  downloadSobrasCSV(pendingDeadlines);
                  setHasShownDeadlinePopup(true);
                }}
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xxs py-2.5 px-3 rounded-lg transition uppercase text-center cursor-pointer shadow-sm flex items-center justify-center space-x-1"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Baixar do Sistema</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('divergencias');
                  setHasShownDeadlinePopup(true);
                }}
                className="flex-1 bg-slate-900 hover:bg-slate-850 text-white font-bold text-xxs py-2.5 px-3 rounded-lg transition uppercase text-center cursor-pointer shadow-sm"
              >
                Ver no Painel
              </button>
              <button
                type="button"
                onClick={() => setHasShownDeadlinePopup(true)}
                className="bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xxs py-2.5 px-3 rounded-lg transition uppercase text-center cursor-pointer"
              >
                Ignorar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Sobra Sent Notice for Monitoramento */}
      {sentAuditsToNotify.length > 0 && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 border border-slate-200 space-y-4">
            <div className="flex items-center space-x-3 text-emerald-500">
              <div className="bg-emerald-100 p-2.5 rounded-full">
                <Bell className="h-6 w-6 text-emerald-600 animate-bounce" />
              </div>
              <div>
                <h3 className="font-sans font-black text-slate-900 uppercase text-sm">Item de Sobra Enviado!</h3>
                <span className="text-[10px] text-slate-400 font-semibold font-mono">Notificação de Monitoramento</span>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              O item de sobra referente ao mapa <strong>{sentAuditsToNotify[0].routeMap}</strong> (Placa: <strong>{sentAuditsToNotify[0].plate}</strong>) foi enviado com sucesso para o cliente! O status do fluxo de sobras agora é oficialmente <strong>ENVIADO (Baixado)</strong>.
            </p>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => {
                  const currentId = sentAuditsToNotify[0].id;
                  const updated = [...acknowledgedSent, currentId];
                  setAcknowledgedSent(updated);
                  localStorage.setItem('logiroute_acknowledged_sent_audits', JSON.stringify(updated));
                }}
                className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-xxs py-2.5 px-6 rounded-lg transition uppercase cursor-pointer shadow-sm"
              >
                Confirmar Ciente
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
