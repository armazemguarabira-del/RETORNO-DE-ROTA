import React, { useState, useEffect, useRef, useMemo } from 'react';
import { User, Driver, Vehicle, Product, ActiveAsset, AuditSession, AuditItem, AuditAssetItem, AuditExchangeItem, ReturnForecast, FiscalAlert, ImportedRoute, CarregamentoProcess, Empilhador, BlitzRefugoEntry, isTreatableAssetId, getAssetCode, getAssetCanonicalName, getAssetUnitCost, normalizeMapCode } from '../types';
import { ImageDB, PhotoRecord } from '../imageDb';
import { DEFAULT_ACTIVE_ASSETS } from '../data';
import { isOfficiallyRegisteredDriver } from '../utils/refugoAnalytics';
import { getAuditWorkDate, getLocalDateStr, getLastNonPernoiteVehicleGoalSummary, LastNonPernoiteVehicleGoalSummary, doesAuditBelongToConferente } from '../utils/ligaAnalytics';
import { isClientFirebaseActive, saveDirectlyToFirestore, saveTargetedBatchToFirestore, deleteDocFromFirestore } from '../clientFirebase';
import { 
  Play, ClipboardCheck, Search, Plus, Trash2, ArrowRight, AlertTriangle, 
  Clock, RefreshCw, UserCheck, Camera, Upload, Bell, CheckCircle2, 
  MapPin, Calendar, HelpCircle, Eye, EyeOff, AlertCircle, Sparkles, CheckSquare, XCircle, FileSpreadsheet, X,
  ShieldCheck, Calculator, Cloud, CloudOff, Check, Truck, Lock, Unlock, Layers, Trophy
} from 'lucide-react';

const formatDateToDiaMesAno = (dateStr?: string) => {
  if (!dateStr) return '';
  try {
    if (dateStr.includes('-')) {
      const parts = dateStr.split('-');
      if (parts.length === 3 && parts[0].length === 4) {
        return `${parts[2]}-${parts[1]}-${parts[0]}`;
      }
    }
    return dateStr;
  } catch (e) {
    return dateStr;
  }
};

const DEFAULT_EMP_LIST = [
  { id: 'EMP-G1093', name: 'JOSE RONILDO DA SILVA' },
  { id: 'EMP-G1071', name: 'MARIVALDO ARTUR ALVES' },
  { id: 'EMP-G1013', name: 'PAULO PEREIRA DA SILVA' }
];

const formatTimeSeconds = (secs: number) => {
  const m = Math.floor(secs / 60).toString().padStart(2, '0');
  const s = (secs % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
};

const SessionStopwatch = React.memo(({
  isSuspended,
  totalCountingDurationMs,
  lastTimerStart
}: {
  isSuspended?: boolean;
  totalCountingDurationMs?: number;
  lastTimerStart?: string;
}) => {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const compute = () => {
      if (isSuspended) {
        return Math.floor((totalCountingDurationMs || 0) / 1000);
      }
      const baseMs = totalCountingDurationMs || 0;
      const currentIntervalMs = lastTimerStart
        ? Math.max(0, Date.now() - new Date(lastTimerStart).getTime())
        : 0;
      return Math.floor((baseMs + currentIntervalMs) / 1000);
    };

    setElapsedSeconds(compute());
    if (isSuspended) return;

    const interval = setInterval(() => {
      setElapsedSeconds(compute());
    }, 1000);
    return () => clearInterval(interval);
  }, [isSuspended, totalCountingDurationMs, lastTimerStart]);

  return <>{formatTimeSeconds(elapsedSeconds)}</>;
});

const BLITZ_MIN_DURATION_MS = 10 * 60 * 1000;

export function getActiveCountingDurationMs(session: {
  totalCountingDurationMs?: number;
  lastTimerStart?: string;
  isSuspended?: boolean;
} | null | undefined): number {
  if (!session) return 0;
  const baseMs = Math.max(0, Number(session.totalCountingDurationMs) || 0);
  if (!session.isSuspended && session.lastTimerStart) {
    const lastStartMs = new Date(session.lastTimerStart).getTime();
    if (!isNaN(lastStartMs)) {
      return baseMs + Math.max(0, Date.now() - lastStartMs);
    }
  }
  return baseMs;
}

const BlitzCountdownTimer = React.memo(({
  totalCountingDurationMs,
  lastTimerStart,
  isSuspended
}: {
  startTime?: string;
  totalCountingDurationMs?: number;
  lastTimerStart?: string;
  isSuspended?: boolean;
}) => {
  const computeRemainingMs = () => {
    const countingMs = getActiveCountingDurationMs({ totalCountingDurationMs, lastTimerStart, isSuspended });
    return Math.max(0, BLITZ_MIN_DURATION_MS - countingMs);
  };

  const [remainingMs, setRemainingMs] = useState<number>(computeRemainingMs);

  useEffect(() => {
    setRemainingMs(computeRemainingMs());
    if (isSuspended) return;
    const interval = setInterval(() => {
      const next = computeRemainingMs();
      setRemainingMs(next);
      if (next <= 0) {
        clearInterval(interval);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [totalCountingDurationMs, lastTimerStart, isSuspended]);

  if (remainingMs <= 0) {
    return <span>00:00 (Liberado)</span>;
  }
  const totalSec = Math.ceil(remainingMs / 1000);
  const mins = Math.floor(totalSec / 60).toString().padStart(2, '0');
  const secs = (totalSec % 60).toString().padStart(2, '0');
  return <span>{mins}:{secs}{isSuspended ? ' (Pausado)' : ''}</span>;
});

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(max-width: 639px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    if (mq.addEventListener) {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  return isMobile;
}

interface ConferenteViewProps {
  currentUser: User;
  drivers: Driver[];
  vehicles: Vehicle[];
  products: Product[];
  activeAssets: ActiveAsset[];
  audits: AuditSession[];
  onSaveAudits: (audits: AuditSession[]) => void;
  onSaveDrivers: (drivers: Driver[]) => void;
  onSaveVehicles: (vehicles: Vehicle[]) => void;
  returnForecasts: ReturnForecast[];
  onSaveForecasts: (forecasts: ReturnForecast[]) => void;
  fiscalAlerts: FiscalAlert[];
  onSaveAlerts: (alerts: FiscalAlert[]) => void;
  importedRoutes?: ImportedRoute[];
  onSaveImportedRoutes?: (routes: ImportedRoute[]) => void;
  carregamentos?: CarregamentoProcess[];
  onSaveCarregamentos?: (carregamentos: CarregamentoProcess[]) => void;
  empilhadores?: Empilhador[];
  onSaveEmpilhadores?: (empilhadores: Empilhador[]) => void;
  blitzEntries?: BlitzRefugoEntry[];
  onNavigateTab?: (tab: string) => void;
  onRefreshMaps?: () => Promise<void>;
  onCleanCache?: () => Promise<void>;
  onSubmitAuditBundle?: (bundle: {
    audits: AuditSession[];
    alerts?: FiscalAlert[];
    importedRoutes?: ImportedRoute[];
    targetAudit: AuditSession;
    targetRoutes?: ImportedRoute[];
    newAlert?: FiscalAlert | null;
  }) => Promise<{ ok: boolean; firestoreOk: boolean; serverOk: boolean; firestoreBlocked: boolean }>;
}

const ensureNormalizedSessionAssets = (
  existingAssets: AuditAssetItem[] | undefined,
  catalogAssets: ActiveAsset[] | undefined
): AuditAssetItem[] => {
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

  // If 300ml/1L crate was counted while the corresponding bottle row was missing from the session, populate bottle count automatically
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
};

export default function ConferenteView({
  currentUser,
  drivers,
  vehicles,
  products,
  activeAssets,
  audits,
  onSaveAudits,
  onSaveDrivers,
  onSaveVehicles,
  returnForecasts,
  onSaveForecasts,
  fiscalAlerts,
  onSaveAlerts,
  importedRoutes = [],
  onSaveImportedRoutes,
  carregamentos = [],
  onSaveCarregamentos,
  empilhadores = [],
  onSaveEmpilhadores,
  blitzEntries = [],
  onNavigateTab,
  onRefreshMaps,
  onCleanCache,
  onSubmitAuditBundle
}: ConferenteViewProps) {
  const registeredMotoristas = useMemo(
    () => (drivers || []).filter(d => d.role === 'MOTORISTA' && isOfficiallyRegisteredDriver(d)),
    [drivers]
  );
  const registeredAjudantes = useMemo(
    () => (drivers || []).filter(d => d.role === 'AJUDANTE' && isOfficiallyRegisteredDriver(d)),
    [drivers]
  );
  const isRegisteredCollabId = (id?: string) => {
    if (!id) return false;
    const found = (drivers || []).find(d => d.id === id);
    return isOfficiallyRegisteredDriver(found);
  };

  const getDriverName = (id: string) => {
    if (!id || id === 'temporario' || id === 'DIARISTA') return 'Diarista (Não Cadastrado)';
    return drivers.find(d => d.id === id)?.name || id;
  };
  const getHelperName = (id?: string) => id ? drivers.find(d => d.id === id)?.name || id : 'Sem ajudante';

  // Navigation / active sub-view
  const [activeSession, setActiveSession] = useState<AuditSession | null>(null);
  const [inlineAssignDriverId, setInlineAssignDriverId] = useState('');
  const [inlineAssignHelperId, setInlineAssignHelperId] = useState('');
  const [isFinishingAudit, setIsFinishingAudit] = useState(false);
  const [isRefreshingMaps, setIsRefreshingMaps] = useState(false);
  const [isCleaningCache, setIsCleaningCache] = useState(false);
  const handleRefreshMapsClick = async () => {
    if (!onRefreshMaps || isRefreshingMaps) return;
    setIsRefreshingMaps(true);
    try {
      await onRefreshMaps();
    } finally {
      setIsRefreshingMaps(false);
    }
  };
  const handleCleanCacheClick = async () => {
    if (!onCleanCache || isCleaningCache) return;
    setIsCleaningCache(true);
    try {
      await onCleanCache();
    } finally {
      setIsCleaningCache(false);
    }
  };
  const isMobileViewport = useIsMobileViewport();

  const auditsRef = useRef<AuditSession[]>(audits);
  const onSaveAuditsRef = useRef(onSaveAudits);
  auditsRef.current = audits;
  onSaveAuditsRef.current = onSaveAudits;

  const debouncedAuditSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingAuditSessionRef = useRef<AuditSession | null>(null);

  const clearPendingDebouncedSave = () => {
    if (debouncedAuditSaveTimerRef.current) {
      clearTimeout(debouncedAuditSaveTimerRef.current);
      debouncedAuditSaveTimerRef.current = null;
    }
    pendingAuditSessionRef.current = null;
  };

  const flushPendingAuditSave = () => {
    if (debouncedAuditSaveTimerRef.current) {
      clearTimeout(debouncedAuditSaveTimerRef.current);
      debouncedAuditSaveTimerRef.current = null;
    }
    const pending = pendingAuditSessionRef.current;
    if (pending) {
      pendingAuditSessionRef.current = null;
      const baseAudits = auditsRef.current || [];
      const exists = baseAudits.some(a => a.id === pending.id);
      const updatedAudits = exists
        ? baseAudits.map(a => a.id === pending.id ? pending : a)
        : [pending, ...baseAudits];
      onSaveAuditsRef.current(updatedAudits);
    }
  };

  const scheduleDebouncedAuditSave = (updatedSession: AuditSession) => {
    pendingAuditSessionRef.current = updatedSession;
    if (debouncedAuditSaveTimerRef.current) {
      clearTimeout(debouncedAuditSaveTimerRef.current);
    }
    debouncedAuditSaveTimerRef.current = setTimeout(() => {
      debouncedAuditSaveTimerRef.current = null;
      const pending = pendingAuditSessionRef.current;
      if (pending) {
        pendingAuditSessionRef.current = null;
        const baseAudits = auditsRef.current || [];
        const exists = baseAudits.some(a => a.id === pending.id);
        const updatedAudits = exists
          ? baseAudits.map(a => a.id === pending.id ? pending : a)
          : [pending, ...baseAudits];
        onSaveAuditsRef.current(updatedAudits);
      }
    }, 350);
  };

  useEffect(() => {
    return () => {
      flushPendingAuditSave();
    };
  }, []);

  // Custom Confirmation Modal state
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const requestConfirm = (title: string, message: string, onConfirm: () => void) => {
    setConfirmModal({
      isOpen: true,
      title,
      message,
      onConfirm: () => {
        onConfirm();
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
      }
    });
  };
  
  // Suspension modal states
  const [showSuspensionModal, setShowSuspensionModal] = useState(false);
  const [suspensionNotesText, setSuspensionNotesText] = useState('');

  
  const getForecastStatusLabel = (f: ReturnForecast) => {
    const matchingAudit = audits.find(a => a.routeMap.toUpperCase() === f.routeMap.toUpperCase());
    const matchingRoute = importedRoutes.find(r => r.routeMap.toUpperCase() === f.routeMap.toUpperCase());
    
    if (f.tripStatus === 'pernoitam') {
      const todayStr = new Date().toISOString().split('T')[0];
      const isClosed = (matchingAudit && (matchingAudit.status === 'finalizado_ok' || matchingAudit.status === 'finalizado_divergente' || matchingAudit.surplusFlowStatus === 'BAIXADO')) || (matchingRoute && matchingRoute.status === 'fechado');
      const isDateRolledOver = f.updatedAt && f.updatedAt.split('T')[0] < todayStr;

      if (!isClosed && !isDateRolledOver && f.status !== 'no_patio') {
        return {
          label: 'PERNOITE',
          color: 'bg-red-100 text-red-700 border-red-300 font-extrabold uppercase'
        };
      }
    }

    if (
      (matchingAudit && (matchingAudit.status === 'em_aberto' || matchingAudit.status === 'conferido_fisico')) ||
      (matchingRoute && (matchingRoute.status === 'conferindo' || matchingRoute.status === 'em_analise'))
    ) {
      return {
        label: 'CONFERINDO / PÁTIO',
        color: 'bg-emerald-100 text-emerald-800 border-emerald-200 font-bold uppercase'
      };
    }

    try {
      const timePart = f.eta.includes(' as ') ? f.eta.split(' as ')[0] : f.eta;
      const [hoursStr, minutesStr] = timePart.trim().split(':');
      const etaHours = parseInt(hoursStr, 10);
      const etaMinutes = parseInt(minutesStr, 10) || 0;

      if (!isNaN(etaHours)) {
        const etaTime = new Date();
        etaTime.setHours(etaHours, etaMinutes, 0, 0);

        const currentTime = new Date();
        const diffMs = etaTime.getTime() - currentTime.getTime();
        const diffHours = diffMs / (1000 * 60 * 60);

        if (diffHours >= -12 && diffHours <= 2) {
          return {
            label: 'CHEGANDO',
            color: 'bg-amber-100 text-amber-800 border-amber-200 font-bold uppercase animate-pulse'
          };
        }
      }
    } catch (e) {
      console.error(e);
    }

    return {
      label: 'EM ROTA',
      color: 'bg-blue-100 text-blue-800 border-blue-200 font-bold uppercase'
    };
  };
  
  // Form states for new return
  const [routeMap, setRouteMap] = useState('');
  const [selectedRouteMaps, setSelectedRouteMaps] = useState<string[]>([]);
  const [typedMapInput, setTypedMapInput] = useState('');
  const [plate, setPlate] = useState('');
  const [exchangePlate, setExchangePlate] = useState('');
  const [driverId, setDriverId] = useState('');
  const [helperId, setHelperId] = useState('');
  const [arrivalKm, setArrivalKm] = useState<number | ''>('');
  const [selectedRoutesForUnify, setSelectedRoutesForUnify] = useState<string[]>([]);
  const [mobileUnifyMode, setMobileUnifyMode] = useState(false);
  const [unifyFormHint, setUnifyFormHint] = useState<string | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef<boolean>(false);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    };
  }, []);
  
  // Temporary registration request states
  const [tempPlate, setTempPlate] = useState('');
  const [tempDriverName, setTempDriverName] = useState('');
  const [tempHelperName, setTempHelperName] = useState('');
  
  // Add item search states
  const [productSearch, setProductSearch] = useState('');
  const [selectedProductCode, setSelectedProductCode] = useState('');
  const [productQtyToAdd, setProductQtyToAdd] = useState<number | ''>('');

  // Exchange addition states
  const [exchangeSearch, setExchangeSearch] = useState('');
  const [selectedExchangeProductCode, setSelectedExchangeProductCode] = useState('');
  const [exchangeQtyToAdd, setExchangeQtyToAdd] = useState<number | ''>('');

  // Return forecast scheduler sub-form
  const [showForecastForm, setShowForecastForm] = useState(false);
  const [fcPlate, setFcPlate] = useState('');
  const [fcDriver, setFcDriver] = useState('');
  const [fcHelper, setFcHelper] = useState('');
  const [fcRoute, setFcRoute] = useState('');
  const [fcEta, setFcEta] = useState('');
  const [fcTripStatus, setFcTripStatus] = useState<'retornam' | 'pernoitam'>('retornam');

  // Photos evidence states for active audit
  const [sessionPhotos, setSessionPhotos] = useState<PhotoRecord[]>([]);
  const [photoItemTarget, setPhotoItemTarget] = useState('Geral / Multi-itens');
  const [photoComment, setPhotoComment] = useState('');

  // PA and AG separate evidence states
  const [paSelectedCode, setPaSelectedCode] = useState('Geral / PA');
  const [paComment, setPaComment] = useState('');
  const [agSelectedId, setAgSelectedId] = useState('Geral / AG');
  const [agComment, setAgComment] = useState('');
  
  // Refugo state
  const [refugoAssetId, setRefugoAssetId] = useState<string>('');
  const [refugoQty, setRefugoQty] = useState<number | ''>('');
  const [refugoReason, setRefugoReason] = useState<'BICADA EXTERNA' | 'BICADA INTERNA' | 'QUEBRADA' | 'SEGUNDA (OUTRAS EMPRESAS)' | 'COLORAÇÃO FORA DO PADRÃO' | 'TAMPADA' | 'SUJIDADE INTERNA' | 'SUJIDADE EXTERNA' | 'GARRAFEIRA QUEBRADA'>('BICADA EXTERNA');
  const [refugoPhotos, setRefugoPhotos] = useState<string[]>([]);
  const [refugoFormValues, setRefugoFormValues] = useState<Record<string, { qty: string; reason: string }>>({});
  const [webcamTargetRefugo, setWebcamTargetRefugo] = useState<boolean>(false);

  // Webcam native integration states
  const [showWebcam, setShowWebcam] = useState(false);
  const [isWebcamSimulated, setIsWebcamSimulated] = useState(false);
  const [webcamTarget, setWebcamTarget] = useState<'pa' | 'ag' | 'troca_reposicao' | 'refugo' | null>(null);
  const [exchangeSelectedCode, setExchangeSelectedCode] = useState<string>('');
  const [webcamStream, setWebcamStream] = useState<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastSessionIdRef = useRef<string | null>(null);

  // Guia de Descarregamento Obrigatória State (DPO Ambev)
  const [showGuiaDescarregamentoModal, setShowGuiaDescarregamentoModal] = useState(false);
  const [pendingUnloadData, setPendingUnloadData] = useState<{
    routeMap: string;
    plate: string;
    driverName?: string;
    helperName?: string;
    targetAudit?: AuditSession | null;
  } | null>(null);

  const [guiaStartTime, setGuiaStartTime] = useState('');
  const [guiaEndTime, setGuiaEndTime] = useState('');
  const [guiaDock, setGuiaDock] = useState('DOCA 01');
  const [guiaEmpilhadorName, setGuiaEmpilhadorName] = useState('José Ronildo');
  const [guiaHelperName, setGuiaHelperName] = useState('');
  const [guiaPallets, setGuiaPallets] = useState<number>(10);
  const [guiaIsPernoite, setGuiaIsPernoite] = useState(false);
  const [guiaObs, setGuiaObs] = useState('');

  const checkSingleMapIsUnloaded = (singleMap: string): { found: boolean; unloaded: boolean } => {
    const normMap = normalizeMapCode(singleMap).toUpperCase();
    const upperMap = singleMap.trim().toUpperCase();
    if (!normMap && !upperMap) return { found: false, unloaded: false };

    const matchingRoute = (importedRoutes || []).find(r => {
      const rNorm = normalizeMapCode(r.routeMap || '').toUpperCase();
      const rUpper = (r.routeMap || '').trim().toUpperCase();
      return rNorm === normMap || rUpper === upperMap;
    });

    if (matchingRoute) {
      if (matchingRoute.descarregamentoStatus === 'DESCARREGADO') return { found: true, unloaded: true };
      if (matchingRoute.unloadingEndTime && matchingRoute.unloadingEndTime.trim().length > 0) return { found: true, unloaded: true };
      if (matchingRoute.descarregamentoStatus === 'AGUARDANDO_DESCARGA' || matchingRoute.descarregamentoStatus === 'EM_DESCARGA' || matchingRoute.descarregamentoStatus === 'PERNOITE') {
        return { found: true, unloaded: false };
      }
    }

    const matchingAudit = (audits || []).find(a => {
      const aNorm = normalizeMapCode(a.routeMap || '').toUpperCase();
      const aUpper = (a.routeMap || '').trim().toUpperCase();
      if (aNorm === normMap || aUpper === upperMap) return true;
      if (a.unifiedMaps) {
        return a.unifiedMaps.some(m => normalizeMapCode(m).toUpperCase() === normMap || m.trim().toUpperCase() === upperMap);
      }
      return false;
    });

    if (matchingAudit) {
      if (matchingAudit.descarregamentoStatus === 'DESCARREGADO') return { found: true, unloaded: true };
      if (matchingAudit.unloadingEndTime && matchingAudit.unloadingEndTime.trim().length > 0) return { found: true, unloaded: true };
    }

    return { found: !!matchingRoute || !!matchingAudit, unloaded: false };
  };

  const checkRouteIsUnloaded = (mapCode: string, _plateStr?: string): boolean => {
    if (!mapCode) return false;
    const parts = mapCode.split(/[+,;]/).map(p => p.trim()).filter(Boolean);
    if (parts.length > 1) {
      const statuses = parts.map(p => checkSingleMapIsUnloaded(p));
      return statuses.every(s => s.unloaded);
    }
    return checkSingleMapIsUnloaded(mapCode).unloaded;
  };

  const handleOpenGuiaModal = (params: {
    routeMap: string;
    plate: string;
    driverName?: string;
    helperName?: string;
    targetAudit?: AuditSession | null;
  }) => {
    setPendingUnloadData(params);
    const now = new Date();
    const endH = String(now.getHours()).padStart(2, '0');
    const endM = String(now.getMinutes()).padStart(2, '0');
    const past = new Date(now.getTime() - 25 * 60 * 1000);
    const startH = String(past.getHours()).padStart(2, '0');
    const startM = String(past.getMinutes()).padStart(2, '0');
    setGuiaStartTime(`${startH}:${startM}`);
    setGuiaEndTime(`${endH}:${endM}`);
    setGuiaHelperName(params.helperName || '');
    setShowGuiaDescarregamentoModal(true);
  };

  const handleConfirmSaveGuia = () => {
    if (!pendingUnloadData) return;
    
    // Auto-fallback times so user never gets blocked on mobile
    const now = new Date();
    const endH = String(now.getHours()).padStart(2, '0');
    const endM = String(now.getMinutes()).padStart(2, '0');
    const past = new Date(now.getTime() - 25 * 60 * 1000);
    const startH = String(past.getHours()).padStart(2, '0');
    const startM = String(past.getMinutes()).padStart(2, '0');

    const effectiveStartTime = guiaStartTime || `${startH}:${startM}`;
    const effectiveEndTime = guiaEndTime || `${endH}:${endM}`;

    const todayDateStr = new Date().toISOString().split('T')[0];
    const startTimeIso = `${todayDateStr}T${effectiveStartTime}:00.000Z`;
    const endTimeIso = `${todayDateStr}T${effectiveEndTime}:00.000Z`;

    const targetPartsUpper = pendingUnloadData.routeMap
      .split(/[+,;]/)
      .map(p => p.trim().toUpperCase())
      .filter(Boolean);
    const targetPartsNorm = targetPartsUpper.map(p => normalizeMapCode(p).toUpperCase());
    const pNorm = normalizeMapCode(pendingUnloadData.routeMap).toUpperCase();
    const pUpper = pendingUnloadData.routeMap.toUpperCase().trim();

    const matchesUnloadTarget = (candidate?: string, candidateUnified?: string[]) => {
      const cUpper = (candidate || '').toUpperCase().trim();
      const cNorm = normalizeMapCode(candidate || '').toUpperCase();
      if (cNorm === pNorm || cUpper === pUpper || targetPartsUpper.includes(cUpper) || targetPartsNorm.includes(cNorm)) {
        return true;
      }
      if (candidateUnified && candidateUnified.length > 0) {
        return candidateUnified.some(m => {
          const mUpper = (m || '').toUpperCase().trim();
          const mNorm = normalizeMapCode(m || '').toUpperCase();
          return mNorm === pNorm || mUpper === pUpper || targetPartsUpper.includes(mUpper) || targetPartsNorm.includes(mNorm);
        });
      }
      return false;
    };

    // 1. Update importedRoutes
    if (importedRoutes.length > 0 && onSaveImportedRoutes) {
      const updatedRoutes = importedRoutes.map(r => {
        if (matchesUnloadTarget(r.routeMap)) {
          return {
            ...r,
            descarregamentoStatus: 'DESCARREGADO' as const,
            unloadingStartTime: startTimeIso,
            unloadingEndTime: endTimeIso,
            dock: guiaDock,
            empilhadorName: guiaEmpilhadorName,
            helperName: guiaHelperName || r.helperName,
            totalPallets: guiaPallets || r.totalPallets || 10,
            isPernoite: guiaIsPernoite
          };
        }
        return r;
      });
      onSaveImportedRoutes(updatedRoutes);
    }

    // 2. Update carregamentos
    let updatedCarregamentos = carregamentos || [];
    const existingCarregamento = updatedCarregamentos.find(c => matchesUnloadTarget(c.routeMap));

    if (existingCarregamento) {
      updatedCarregamentos = updatedCarregamentos.map(c => {
        if (matchesUnloadTarget(c.routeMap)) {
          return {
            ...c,
            status: 'CONCLUIDO' as const,
            unloadingStartTime: startTimeIso,
            unloadingEndTime: endTimeIso,
            dock: guiaDock,
            empilhadorName: guiaEmpilhadorName,
            isPernoite: guiaIsPernoite
          };
        }
        return c;
      });
    } else {
      updatedCarregamentos = [
        ...updatedCarregamentos,
        {
          id: `desc_${Date.now()}`,
          processNumber: `DESC-${pendingUnloadData.routeMap}`,
          routeMap: pendingUnloadData.routeMap,
          plate: pendingUnloadData.plate,
          driverName: pendingUnloadData.driverName || 'Não informado',
          dock: guiaDock,
          shift: '1_TURNO' as const,
          priority: 'MEDIA' as const,
          status: 'CONCLUIDO' as const,
          totalPallets: guiaPallets || 10,
          loadedPallets: guiaPallets || 10,
          createdAt: new Date().toISOString(),
          unloadingStartTime: startTimeIso,
          unloadingEndTime: endTimeIso,
          empilhadorName: guiaEmpilhadorName,
          isPernoite: guiaIsPernoite
        }
      ];
    }
    if (onSaveCarregamentos) onSaveCarregamentos(updatedCarregamentos);

    // 3. Update audits if exist
    if (audits.length > 0 && onSaveAudits) {
      const updatedAudits = audits.map(a => {
        if (matchesUnloadTarget(a.routeMap, a.unifiedMaps)) {
          return {
            ...a,
            descarregamentoStatus: 'DESCARREGADO' as const,
            unloadingStartTime: startTimeIso,
            unloadingEndTime: endTimeIso,
            unloadingDock: guiaDock
          };
        }
        return a;
      });
      onSaveAudits(updatedAudits);
    }

    const targetAuditToOpen = pendingUnloadData.targetAudit;
    const targetMap = pendingUnloadData.routeMap;
    const targetPlate = pendingUnloadData.plate;

    setShowGuiaDescarregamentoModal(false);
    setPendingUnloadData(null);

    // If an existing audit exists, open it right now
    if (targetAuditToOpen) {
      handleOpenSession(targetAuditToOpen);
    } else {
      // Prepopulate the form with route details ready to start conference
      setRouteMap(targetMap);
      if (targetPartsUpper.length > 0) {
        const normalizedParts = Array.from(new Set(targetPartsUpper.map(p => normalizeMapCode(p).toUpperCase()).filter(Boolean)));
        setSelectedRouteMaps(normalizedParts);
        setSelectedRoutesForUnify(normalizedParts);
      }
      setPlate(targetPlate);
      if (pendingUnloadData.helperName) {
        autoSelectHelperForRoute({ helperName: pendingUnloadData.helperName });
      }
    }
  };

  const findRegisteredDriver = (val: string, roleFilter: 'MOTORISTA' | 'AJUDANTE' = 'MOTORISTA'): Driver | null => {
    if (!val) return null;
    const rawValUpper = val.trim().toUpperCase();
    if (!rawValUpper) return null;

    const eligibleDrivers = (drivers || []).filter(d => d && isOfficiallyRegisteredDriver(d) && d.role === roleFilter);
    const removeAccents = (str: string) => (str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const normalizeId = (id: string) => (id || '').toUpperCase().replace(/^G/, '').replace(/^0+/, '').trim();
    const toNumericOnly = (str: string) => (str || '').replace(/\D/g, '').replace(/^0+/, '');

    // 1. Numeric-only match (e.g. "1053" matches "G1053" or "1053")
    const inputNumeric = toNumericOnly(rawValUpper);
    if (inputNumeric) {
      const foundByNumeric = eligibleDrivers.find(d => toNumericOnly(d.id || '') === inputNumeric || (d.cpf && toNumericOnly(d.cpf) === inputNumeric));
      if (foundByNumeric) return foundByNumeric;
    }

    // 2. Exact match on ID
    let found = eligibleDrivers.find(d => (d.id || '').toUpperCase() === rawValUpper);
    if (found) return found;

    // 3. Normalize ID match (remove leading G and zeros)
    const cleanVal = rawValUpper.replace(/^G/, '').replace(/^0+/, '').trim();
    if (cleanVal) {
      found = eligibleDrivers.find(d => normalizeId(d.id || '') === cleanVal);
      if (found) return found;
    }

    // 4. Extract sequences of digits
    const digitSequences = rawValUpper.match(/\d+/g);
    if (digitSequences) {
      for (const seq of digitSequences) {
        const cleanSeq = seq.replace(/^0+/, '');
        if (cleanSeq) {
          found = eligibleDrivers.find(d => {
            const dbCleanId = normalizeId(d.id || '');
            const dbNumericOnly = toNumericOnly(d.id || '');
            return dbCleanId === cleanSeq || dbNumericOnly === cleanSeq;
          });
          if (found) return found;
        }
      }
    }

    // 5. Exact name match with accent stripping
    const normalizedVal = removeAccents(rawValUpper);
    found = eligibleDrivers.find(d => d.name && removeAccents((d.name || '').toUpperCase()) === normalizedVal);
    if (found) return found;

    // 6. Partial name match (contains)
    found = eligibleDrivers.find(d => {
      if (!d.name) return false;
      const dbName = removeAccents(d.name.toUpperCase());
      return dbName.includes(normalizedVal) || normalizedVal.includes(dbName);
    });
    if (found) return found;

    // 7. Token-based match (e.g. "ADELSON ARAUJO" matches "ADELSON SANTOS DE ARAUJO")
    const valTokens = normalizedVal.split(/\s+/).filter(t => t.length > 2);
    if (valTokens.length >= 2) {
      found = eligibleDrivers.find(d => {
        if (!d.name) return false;
        const dbTokens = removeAccents(d.name.toUpperCase()).split(/\s+/);
        const matchCount = valTokens.filter(vt => dbTokens.includes(vt)).length;
        return matchCount >= Math.min(2, valTokens.length);
      });
      if (found) return found;
    }

    return null;
  };

  const autoSelectDriverForRoute = (routeInfo: { driverId?: string; driverName?: string } | ImportedRoute | null | undefined) => {
    if (!routeInfo) {
      setDriverId('');
      setTempDriverName('');
      return;
    }

    const dId = (routeInfo as any).driverId;
    const dName = (routeInfo as any).driverName;

    // 1. Try finding officially registered driver by driverId first
    if (dId && dId !== 'solicitar_cadastro') {
      const matchedById = findRegisteredDriver(dId, 'MOTORISTA');
      if (matchedById) {
        setDriverId(matchedById.id);
        setTempDriverName('');
        return;
      }
    }

    // 2. Try finding officially registered driver by driverName
    if (dName && dName !== 'Não informado' && dName !== 'Motorista Não Informado') {
      const matchedByName = findRegisteredDriver(dName, 'MOTORISTA');
      if (matchedByName) {
        setDriverId(matchedByName.id);
        setTempDriverName('');
        return;
      }
    }

    // 3. Fallback: mark as Diarista/Temporário (unregistered) so conferente must pair with a registered Ajudante or pick a registered Motorista
    const fallbackVal = dName || dId;
    if (fallbackVal && fallbackVal !== 'Não informado') {
      setDriverId('temporario');
      setTempDriverName(fallbackVal.toUpperCase());
    } else {
      setDriverId('');
      setTempDriverName('');
    }
  };

  // Blitz confirmation states
  const [showBlitzModal, setShowBlitzModal] = useState(false);
  const [blitzBoxesChecked, setBlitzBoxesChecked] = useState<number>(10);
  const [blitzAvariasFound, setBlitzAvariasFound] = useState<number>(0);

  // Concurrency tracking state
  const [loadedSessionTime, setLoadedSessionTime] = useState<string | undefined>(undefined);
  const [recountDrafts, setRecountDrafts] = useState<Record<string, string>>({});

  // Floating Bottle Calculator states
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);
  const [calc600Ambar, setCalc600Ambar] = useState<number | ''>('');
  const [calc600Verde, setCalc600Verde] = useState<number | ''>('');
  const [calc1L, setCalc1L] = useState<number | ''>('');
  const [calc300, setCalc300] = useState<number | ''>('');
  const [ligaLastVehicleModal, setLigaLastVehicleModal] = useState<LastNonPernoiteVehicleGoalSummary | null>(null);

  const handleApplyCalculator = () => {
    if (!activeSession) return;
    clearPendingDebouncedSave();
    const isRecon = activeSession.status === 'reconferencia';
    const nowStr = new Date().toISOString();
    const normalizedAssets = ensureNormalizedSessionAssets(activeSession.assets, activeAssets);

    const has600Ambar = calc600Ambar !== '';
    const has600Verde = calc600Verde !== '';
    const ambarCrates = has600Ambar ? Math.max(0, Math.round(Number(calc600Ambar) || 0)) : 0;
    const verdeCrates = has600Verde ? Math.max(0, Math.round(Number(calc600Verde) || 0)) : 0;

    const clearedDraftKeys: string[] = [];
    const updatedAssets = normalizedAssets.map(asset => {
      const code = getAssetCode(asset.assetId, asset.assetName);
      const setVal = (val: number) => {
        clearedDraftKeys.push(`ag_${asset.assetId}`);
        if (isRecon) {
          return {
            ...asset,
            rePhysicalQty: val,
            ...(asset.conferentePhysicalQty !== undefined || asset.fiscalEditedPhysical ? { conferenteRePhysicalQty: val } : {})
          };
        }
        return { ...asset, physicalQty: val };
      };

      if (has600Ambar || has600Verde) {
        if (code === '899599') {
          return setVal(ambarCrates + verdeCrates);
        }
        if (code === '27983' && has600Ambar) {
          return setVal(ambarCrates * 24);
        }
        if (code === '786238' && has600Verde) {
          return setVal(verdeCrates * 24);
        }
      }
      if (calc1L !== '') {
        if (code === '188005') {
          return setVal(Math.max(0, Math.round(Number(calc1L) || 0)));
        }
        if (code === '188006') {
          return setVal(Math.max(0, Math.round(Number(calc1L) || 0) * 12));
        }
      }
      if (calc300 !== '') {
        if (code === '863059') {
          return setVal(Math.max(0, Math.round(Number(calc300) || 0)));
        }
        if (code === '198214') {
          return setVal(Math.max(0, Math.round(Number(calc300) || 0) * 23));
        }
      }
      return asset;
    });

    if (clearedDraftKeys.length > 0) {
      setRecountDrafts(prev => {
        const next = { ...prev };
        clearedDraftKeys.forEach(k => delete next[k]);
        return next;
      });
    }

    const updatedSession: AuditSession = {
      ...activeSession,
      assets: updatedAssets,
      updatedAt: nowStr,
      lastUpdatedBy: currentUser.name
    };
    setLoadedSessionTime(nowStr);
    setActiveSession(updatedSession);
    const updatedAudits = audits.map(a => a.id === activeSession.id ? updatedSession : a);
    onSaveAudits(updatedAudits);
    alert('Quantidades da calculadora aplicadas com sucesso na contagem física!');
  };

  // Prevent accidental tab closing or reload during active physical conference
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (activeSession) {
        e.preventDefault();
        e.returnValue = 'Você possui uma conferência física em andamento. Para evitar perda de dados, salve ou finalize antes de sair.';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [activeSession]);

  // Load photos ONLY when switching activeSession.id (not on every quantity keypress)
  const activeSessionId = activeSession?.id || null;

  // Determine whether the active session is under Blitz de Refugo
  const isActiveSessionBlitz = useMemo(() => {
    if (!activeSession) return false;
    const sessionMapNorm = normalizeMapCode(activeSession.routeMap || '').toUpperCase();
    const memberMaps = (activeSession.unifiedMaps && activeSession.unifiedMaps.length > 0)
      ? activeSession.unifiedMaps.map(m => normalizeMapCode(m).toUpperCase())
      : (activeSession.routeMap || '').split('+').map(m => normalizeMapCode(m).toUpperCase()).filter(Boolean);
    const sessionDate = activeSession.routeDate || activeSession.arrivalDate || activeSession.startTime?.split('T')[0];

    const matchingRoutes = (importedRoutes || []).filter(r => {
      if (!r) return false;
      const rNorm = normalizeMapCode(r.routeMap).toUpperCase();
      return rNorm === sessionMapNorm || memberMaps.includes(rNorm);
    });
    const dateMatchedRoutes = sessionDate
      ? matchingRoutes.filter(r => !r.routeDate || r.routeDate === sessionDate)
      : matchingRoutes;
    const effectiveRoutes = dateMatchedRoutes.length > 0 ? dateMatchedRoutes : matchingRoutes;

    const routeMarkedPernoite = effectiveRoutes.some(r => r.isPernoite);
    if ((activeSession.isPernoite || routeMarkedPernoite) && activeSession.blitzBoxesChecked === undefined) {
      return false;
    }
    if (activeSession.isBlitz) return true;
    return effectiveRoutes.some(r => !!r.isBlitz && !r.isPernoite);
  }, [activeSession?.id, activeSession?.isBlitz, activeSession?.isPernoite, activeSession?.blitzBoxesChecked, activeSession?.routeMap, activeSession?.unifiedMaps, activeSession?.routeDate, activeSession?.arrivalDate, activeSession?.startTime, importedRoutes]);

  const totalSessionRefugoQty = useMemo(() => {
    if (!activeSession?.refugos) return 0;
    return activeSession.refugos.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
  }, [activeSession?.refugos]);

  const getSessionElapsedMs = (session: AuditSession | null): number => {
    return getActiveCountingDurationMs(session);
  };

  const [isBlitzMinTimeReached, setIsBlitzMinTimeReached] = useState<boolean>(true);
  useEffect(() => {
    if (!activeSession || !isActiveSessionBlitz) {
      setIsBlitzMinTimeReached(true);
      return;
    }
    const elapsed = getActiveCountingDurationMs(activeSession);
    if (elapsed >= BLITZ_MIN_DURATION_MS) {
      setIsBlitzMinTimeReached(true);
      return;
    }
    setIsBlitzMinTimeReached(false);
    if (activeSession.isSuspended || !activeSession.lastTimerStart) {
      return;
    }
    const remaining = BLITZ_MIN_DURATION_MS - elapsed + 100;
    const timer = setTimeout(() => {
      setIsBlitzMinTimeReached(true);
    }, remaining);
    return () => clearTimeout(timer);
  }, [activeSession?.id, activeSession?.totalCountingDurationMs, activeSession?.lastTimerStart, activeSession?.isSuspended, isActiveSessionBlitz]);

  useEffect(() => {
    if (activeSessionId && activeSession) {
      loadSessionPhotos(activeSessionId);

      // Only reset form inputs if we are switching to a DIFFERENT session
      if (lastSessionIdRef.current !== activeSessionId) {
        lastSessionIdRef.current = activeSessionId;
        if (activeSession.assets && activeSession.assets.length > 0) {
          setRefugoAssetId(activeSession.assets[0].assetId);
        } else {
          setRefugoAssetId('');
        }
        setRefugoQty(1);
        setRefugoReason('BICADA EXTERNA');
        setRefugoPhotos([]);
        setRefugoFormValues({});
      }

      const handlePhotosUpdated = () => {
        loadSessionPhotos(activeSessionId);
      };
      window.addEventListener('logiroute_photos_updated', handlePhotosUpdated);
      return () => {
        window.removeEventListener('logiroute_photos_updated', handlePhotosUpdated);
      };
    } else {
      lastSessionIdRef.current = null;
      setSessionPhotos([]);
      stopWebcamStream();
    }
  }, [activeSessionId]);

  // Clear temporary recount input drafts when switching session or status
  useEffect(() => {
    setRecountDrafts({});
  }, [activeSession?.id, activeSession?.status]);

  // Keep activeSession in sync with updates from parent audits (real-time/collaboration sync, checking for conflicts)
  useEffect(() => {
    if (activeSession) {
      const currentInAudits = audits.find(a => a.id === activeSession.id);
      if (currentInAudits) {
        const isCurrentFinalized = (
          currentInAudits.status === 'finalizado_ok' ||
          currentInAudits.status === 'finalizado_divergente' ||
          (currentInAudits as any).pdfDownloaded === true ||
          (currentInAudits as any).surplusFlowStatus === 'BAIXADO'
        ) && !currentInAudits.reopeningRequested && !currentInAudits.reopened;

        // If Fiscal/Gestor already finalized this map remotely, close immediately so Conferente never overwrites a closed map
        if (isCurrentFinalized) {
          localStorage.removeItem('conferente_active_session_id');
          setActiveSession(null);
          setLoadedSessionTime(undefined);
          alert(`Aviso: O mapa ${currentInAudits.routeMap} já foi conciliado e fechado por ${currentInAudits.lastUpdatedBy || 'Auxiliar/Gestor'}.`);
          return;
        }

        // If Fiscal sent this map back to reconferencia (including a 2nd/subsequent recount cycle) while Conferente had it open, sync immediately preserving original counts
        const getReqCycle = (s: AuditSession) => {
          const explicit = typeof s.recountCount === 'number' && !isNaN(s.recountCount) ? s.recountCount : 0;
          const histCount = (s.history || []).filter(h => {
            const act = String(h?.action || '').toLowerCase();
            return act.includes('reconferência solicitada') || act.includes('reconferencia solicitada') || act.includes('recontagem solicitada');
          }).length;
          return Math.max(explicit, histCount);
        };
        const isNewRecountCycle = currentInAudits.status === 'reconferencia' && (
          activeSession.status !== 'reconferencia' ||
          getReqCycle(currentInAudits) > getReqCycle(activeSession)
        );
        if (isNewRecountCycle) {
          const syncedItems = (currentInAudits.items || []).map(item => ({
            ...item,
            rePhysicalQty: item.rePhysicalQty !== undefined ? item.rePhysicalQty : item.physicalQty
          }));
          const syncedAssets = (currentInAudits.assets || []).map(asset => ({
            ...asset,
            rePhysicalQty: asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty
          }));
          setActiveSession({
            ...currentInAudits,
            items: syncedItems,
            assets: syncedAssets
          });
          setLoadedSessionTime(currentInAudits.updatedAt);
          return;
        }

        // Avoid running expensive deep JSON comparison if reference is identical or user has an active local typing debounce
        if (currentInAudits === activeSession) return;
        if (pendingAuditSessionRef.current?.id === currentInAudits.id) return;

        const sameQuickSignature =
          currentInAudits.updatedAt === activeSession.updatedAt &&
          currentInAudits.status === activeSession.status &&
          currentInAudits.items?.length === activeSession.items?.length &&
          currentInAudits.assets?.length === activeSession.assets?.length &&
          currentInAudits.refugos?.length === activeSession.refugos?.length &&
          currentInAudits.exchanges?.length === activeSession.exchanges?.length;

        if (!sameQuickSignature || JSON.stringify(currentInAudits) !== JSON.stringify(activeSession)) {
          // If there is an active concurrency conflict, we do NOT auto-overwrite,
          // giving the user the opportunity to resolve or sync via the banner
          const hasConflict = currentInAudits.updatedAt && 
                              loadedSessionTime && 
                              currentInAudits.updatedAt !== loadedSessionTime && 
                              currentInAudits.lastUpdatedBy !== currentUser.name;
          
          if (!hasConflict) {
            const mergedSession = {
              ...currentInAudits,
              assets: ensureNormalizedSessionAssets(currentInAudits.assets, activeAssets)
            };
            setActiveSession(mergedSession);
            // Also keep loadedSessionTime updated if we seamlessly merged
            setLoadedSessionTime(currentInAudits.updatedAt);
          }
        }
      } else {
        // If the session is not found in the parent audits list, it might be due to temporary sync lag,
        // local-only creations, or network latency on mobile. To prevent kicking the user out of their
        // active screen (which they perceive as an automatic restart), we DO NOT set activeSession to null.
        console.warn("[ConferenteView] Active session not found in parent audits. Retaining local session in memory.");
      }
    }
  }, [audits, activeSession?.id, loadedSessionTime, currentUser.name, activeAssets]);

  // Auto-repair empty or incomplete assets array (ensuring 198214 Garrafa 300ML, 188006 Garrafa 1L, etc. are always present)
  useEffect(() => {
    if (activeSession) {
      const normalized = ensureNormalizedSessionAssets(activeSession.assets, activeAssets);
      if (normalized.length !== (activeSession.assets || []).length) {
        console.log("Repairing activeSession: syncing missing canonical active assets");
        const updatedSession = { ...activeSession, assets: normalized };
        setActiveSession(updatedSession);
        const updatedAudits = audits.map(a => a.id === activeSession.id ? updatedSession : a);
        onSaveAudits(updatedAudits);
      }
    }
  }, [activeSession?.id, activeAssets]);

  const loadSessionPhotos = async (auditId: string) => {
    try {
      const photos = await ImageDB.getPhotosByAudit(auditId);
      setSessionPhotos(photos);
    } catch (e) {
      console.error('Failed to load photos from IndexedDB:', e);
    }
  };

  // Auto-persist active session ID in localStorage and restore on mount
  useEffect(() => {
    if (activeSession) {
      localStorage.setItem('conferente_active_session_id', activeSession.id);
    } else {
      localStorage.removeItem('conferente_active_session_id');
    }
  }, [activeSession?.id]);

  useEffect(() => {
    if (!activeSession && audits && audits.length > 0) {
      const savedSessionId = localStorage.getItem('conferente_active_session_id');
      if (savedSessionId) {
        const found = audits.find(a => 
          a.id === savedSessionId && 
          (a.status === 'em_aberto' || a.status === 'reconferencia')
        );
        if (found) {
          handleOpenSession(found);
          return;
        } else {
          localStorage.removeItem('conferente_active_session_id');
        }
      }
      const todayStr = getLocalDateStr();
      const activeForUser = audits.find(a =>
        (a.status === 'em_aberto' || a.status === 'reconferencia') &&
        getAuditWorkDate(a) === todayStr &&
        doesAuditBelongToConferente(a, currentUser)
      );
      if (activeForUser) {
        handleOpenSession(activeForUser);
      }
    }
  }, []);

  const handleOpenSession = (audit: AuditSession) => {
    const latestAudit = audits.find(a => a.id === audit.id) || audit;
    const isLatestFinalized = (
      latestAudit.status === 'finalizado_ok' ||
      latestAudit.status === 'finalizado_divergente' ||
      (latestAudit as any).pdfDownloaded === true ||
      (latestAudit as any).surplusFlowStatus === 'BAIXADO'
    ) && !latestAudit.reopeningRequested && !latestAudit.reopened;

    if (isLatestFinalized) {
      localStorage.removeItem('conferente_active_session_id');
      alert(`O mapa ${latestAudit.routeMap} já foi finalizado e fechado fiscalmente.`);
      return;
    }

    const nowStr = new Date().toISOString();
    
    const auditMapNorm = normalizeMapCode(latestAudit.routeMap || '').toUpperCase();
    const auditMemberMaps = (latestAudit.unifiedMaps && latestAudit.unifiedMaps.length > 0)
      ? latestAudit.unifiedMaps.map(m => normalizeMapCode(m).toUpperCase())
      : (latestAudit.routeMap || '').split('+').map(m => normalizeMapCode(m).toUpperCase()).filter(Boolean);
    const auditDate = latestAudit.routeDate || latestAudit.arrivalDate || latestAudit.startTime?.split('T')[0];
    const matchedRoutesForAudit = (importedRoutes || []).filter(r => {
      const rNorm = normalizeMapCode(r.routeMap).toUpperCase();
      return rNorm === auditMapNorm || auditMemberMaps.includes(rNorm);
    });
    const dateMatchedForAudit = auditDate
      ? matchedRoutesForAudit.filter(r => !r.routeDate || r.routeDate === auditDate)
      : matchedRoutesForAudit;
    const effectiveAuditRoutes = dateMatchedForAudit.length > 0 ? dateMatchedForAudit : matchedRoutesForAudit;
    const anyRoutePernoite = Boolean(latestAudit.isPernoite || effectiveAuditRoutes.some(r => r.isPernoite));
    const anyRouteBlitz = effectiveAuditRoutes.some(r => !!r.isBlitz && !r.isPernoite);
    const effectiveIsBlitz = (anyRoutePernoite && latestAudit.blitzBoxesChecked === undefined)
      ? false
      : Boolean(latestAudit.isBlitz || anyRouteBlitz);

    // Ensure exchanges are populated
    let initialExchanges = latestAudit.exchanges;
    if (!initialExchanges || initialExchanges.length === 0) {
      const matchingRoute = effectiveAuditRoutes.find(r => r.exchanges && r.exchanges.length > 0)
        || importedRoutes.find(r => r.routeMap.toUpperCase() === latestAudit.routeMap.trim().toUpperCase());
      if (matchingRoute && matchingRoute.exchanges && matchingRoute.exchanges.length > 0) {
        initialExchanges = matchingRoute.exchanges;
      } else {
        initialExchanges = [];
      }
    }

    // Ensure complete canonical assets are populated (including 300ml crates & bottles)
    let initialAssets = ensureNormalizedSessionAssets(latestAudit.assets, activeAssets);

    // Ensure items and assets preserve first count as rePhysicalQty if in reconferencia
    let initialItems = latestAudit.items || [];
    if (latestAudit.status === 'reconferencia') {
      initialItems = initialItems.map(item => ({
        ...item,
        rePhysicalQty: item.rePhysicalQty !== undefined ? item.rePhysicalQty : item.physicalQty
      }));
      initialAssets = initialAssets.map(asset => ({
        ...asset,
        rePhysicalQty: asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty
      }));
    }

    // Calculate accumulated elapsed duration from previous session run if active
    let accumulatedMs = latestAudit.totalCountingDurationMs || 0;
    if (!latestAudit.isSuspended && latestAudit.lastTimerStart) {
      const delta = Date.now() - new Date(latestAudit.lastTimerStart).getTime();
      if (delta > 0 && !isNaN(delta)) {
        accumulatedMs += delta;
      }
    }

    const isReopeningFlow = Boolean(latestAudit.reopeningRequested || latestAudit.reopened);

    // If already suspended, don't start ticking. Else, tick starting now.
    const updatedSession: AuditSession = {
      ...latestAudit,
      isBlitz: effectiveIsBlitz,
      items: initialItems,
      status: isReopeningFlow && (latestAudit.status === 'finalizado_ok' || latestAudit.status === 'finalizado_divergente') ? 'em_aberto' : latestAudit.status,
      conferenteId: latestAudit.conferenteId || currentUser.id,
      conferenteUsername: latestAudit.conferenteUsername || currentUser.username,
      checkerName: latestAudit.checkerName || currentUser.name,
      reopened: isReopeningFlow ? true : latestAudit.reopened,
      reopenedAt: isReopeningFlow ? (latestAudit.reopenedAt || nowStr) : latestAudit.reopenedAt,
      reopenedBy: isReopeningFlow ? (latestAudit.reopenedBy || latestAudit.reopeningRequestUser || currentUser.name) : latestAudit.reopenedBy,
      pdfDownloaded: isReopeningFlow ? false : latestAudit.pdfDownloaded,
      baixaConcluida: isReopeningFlow ? false : latestAudit.baixaConcluida,
      closedAt: isReopeningFlow ? undefined : latestAudit.closedAt,
      surplusFlowStatus: isReopeningFlow ? undefined : latestAudit.surplusFlowStatus,
      lastTimerStart: latestAudit.isSuspended ? undefined : nowStr,
      totalCountingDurationMs: accumulatedMs,
      exchanges: initialExchanges,
      assets: initialAssets,
      updatedAt: nowStr,
      lastUpdatedBy: currentUser.name
    };
    
    setLoadedSessionTime(nowStr);
    setActiveSession(updatedSession);
    const updatedAudits = audits.map(a => a.id === latestAudit.id ? updatedSession : a);
    onSaveAudits(updatedAudits);
  };

  const handleExitSession = () => {
    if (!activeSession) return;
    if (debouncedAuditSaveTimerRef.current) {
      clearTimeout(debouncedAuditSaveTimerRef.current);
      debouncedAuditSaveTimerRef.current = null;
    }
    pendingAuditSessionRef.current = null;

    const latestInAudits = audits.find(a => a.id === activeSession.id);
    if (
      latestInAudits &&
      (latestInAudits.status === 'finalizado_ok' || latestInAudits.status === 'finalizado_divergente') &&
      !latestInAudits.reopeningRequested &&
      !latestInAudits.reopened
    ) {
      localStorage.removeItem('conferente_active_session_id');
      setActiveSession(null);
      return;
    }
    
    let updatedSession = { ...activeSession };
    if (!activeSession.isSuspended && activeSession.lastTimerStart) {
      const delta = Date.now() - new Date(activeSession.lastTimerStart).getTime();
      updatedSession.totalCountingDurationMs = (activeSession.totalCountingDurationMs || 0) + delta;
    }
    updatedSession.lastTimerStart = undefined; // pause ticking
    
    const updatedAudits = audits.map(a => a.id === activeSession.id ? updatedSession : a);
    onSaveAudits(updatedAudits);
    setActiveSession(null);
  };

  const handleUrgentSuspend = (notes: string) => {
    if (!activeSession) return;
    if (debouncedAuditSaveTimerRef.current) {
      clearTimeout(debouncedAuditSaveTimerRef.current);
      debouncedAuditSaveTimerRef.current = null;
    }
    pendingAuditSessionRef.current = null;
    const nowStr = new Date().toISOString();
    
    let updatedSession = { ...activeSession };
    if (!activeSession.isSuspended && activeSession.lastTimerStart) {
      const delta = Date.now() - new Date(activeSession.lastTimerStart).getTime();
      updatedSession.totalCountingDurationMs = (activeSession.totalCountingDurationMs || 0) + delta;
    }
    updatedSession.isSuspended = true;
    updatedSession.suspensionNotes = notes;
    updatedSession.lastTimerStart = undefined; // pause ticking
    updatedSession.history = [
      ...activeSession.history,
      {
        timestamp: nowStr,
        action: 'Contagem Suspensa (Urgência)',
        user: currentUser.name,
        details: `Motivo: ${notes}`
      }
    ];

    setActiveSession(updatedSession);
    const updatedAudits = audits.map(a => a.id === activeSession.id ? updatedSession : a);
    onSaveAudits(updatedAudits);
  };

  const handleUrgentResume = () => {
    if (!activeSession) return;
    clearPendingDebouncedSave();
    const nowStr = new Date().toISOString();

    const updatedSession: AuditSession = {
      ...activeSession,
      isSuspended: false,
      lastTimerStart: nowStr,
      history: [
        ...activeSession.history,
        {
          timestamp: nowStr,
          action: 'Contagem Retomada',
          user: currentUser.name,
          details: 'Retomado após pausa de urgência.'
        }
      ]
    };

    setActiveSession(updatedSession);
    const updatedAudits = audits.map(a => a.id === activeSession.id ? updatedSession : a);
    onSaveAudits(updatedAudits);
  };

  const handleUpdateBlitzData = (boxes: number, avarias: number) => {
    if (!activeSession) return;
    clearPendingDebouncedSave();
    const updatedSession = {
      ...activeSession,
      blitzBoxesChecked: boxes,
      blitzAvariasFound: avarias
    };
    setActiveSession(updatedSession);
    const updatedAudits = audits.map(a => a.id === activeSession.id ? updatedSession : a);
    onSaveAudits(updatedAudits);
  };

  const findMapInfo = (mCode: string) => {
    const mapUpper = mCode.trim().toUpperCase();
    const mapNorm = normalizeMapCode(mCode).toUpperCase();
    const openItem = openRoutesList.find(x => x.routeMap.toUpperCase() === mapUpper || normalizeMapCode(x.routeMap).toUpperCase() === mapNorm);
    const impItem = importedRoutes.find(x => x.routeMap.toUpperCase() === mapUpper || normalizeMapCode(x.routeMap).toUpperCase() === mapNorm);
    if (openItem) {
      return {
        plate: openItem.plate,
        driverName: openItem.driverName,
        driverId: (openItem as any).driverId || impItem?.driverId,
        helperId: impItem?.helperId || openItem.audit?.helperId,
        helperName: openItem.helperName || impItem?.helperName
      };
    }
    if (impItem) {
      return { 
        plate: impItem.plate, 
        driverName: (impItem as any).driverName || (impItem.driverId ? getDriverName(impItem.driverId) : undefined),
        driverId: impItem.driverId,
        helperId: impItem.helperId,
        helperName: impItem.helperName
      };
    }
    const audItem = audits.find(a => a.routeMap.toUpperCase() === mapUpper || normalizeMapCode(a.routeMap).toUpperCase() === mapNorm);
    if (audItem) {
      return {
        plate: audItem.plate,
        driverName: getDriverName(audItem.driverId),
        driverId: audItem.driverId,
        helperId: audItem.helperId,
        helperName: audItem.tempHelperName || (audItem.helperId ? getHelperName(audItem.helperId) : undefined)
      };
    }
    return undefined;
  };

  const autoSelectHelperForRoute = (routeInfo: { helperId?: string; helperName?: string } | null | undefined) => {
    if (!routeInfo) {
      setHelperId('');
      setTempHelperName('');
      return;
    }
    const hId = routeInfo.helperId;
    const hName = routeInfo.helperName;

    if (hId && hId !== 'solicitar_cadastro') {
      const matchedById = findRegisteredDriver(hId, 'AJUDANTE');
      if (matchedById) {
        setHelperId(matchedById.id);
        setTempHelperName('');
        return;
      }
    }
    if (hName && hName !== 'Sem ajudante' && hName !== 'Não informado' && hName !== 'N/A') {
      const matchedByName = findRegisteredDriver(hName, 'AJUDANTE');
      if (matchedByName) {
        setHelperId(matchedByName.id);
        setTempHelperName('');
        return;
      }
      setHelperId('');
      setTempHelperName(hName.trim().toUpperCase());
      return;
    }
    setHelperId('');
    setTempHelperName('');
  };

  const parseMapTokens = (raw: string): string[] => {
    if (!raw) return [];
    const tokens = String(raw)
      .split(/[+,;]/)
      .map(p => normalizeMapCode(p).toUpperCase() || p.trim().toUpperCase())
      .filter(Boolean);
    return Array.from(new Set(tokens));
  };

  const isMapSelectedInUnify = (mapStr: string, selectedList: string[]): boolean => {
    const tokens = parseMapTokens(mapStr);
    if (tokens.length === 0 || selectedList.length === 0) return false;
    const selectedNorms = new Set(selectedList.map(m => normalizeMapCode(m).toUpperCase() || m.trim().toUpperCase()));
    return tokens.every(t => selectedNorms.has(t));
  };

  const syncFormFieldsFromSelectedMaps = (next: string[]) => {
    if (next.length === 0) {
      setRouteMap('');
      setPlate('');
      setDriverId('');
      setHelperId('');
      setTempDriverName('');
      setTempHelperName('');
      setSelectedRoutesForUnify([]);
      setMobileUnifyMode(false);
      setUnifyFormHint(null);
      return;
    }

    setRouteMap(next.join(' + '));
    setSelectedRoutesForUnify(next);

    const infos = next.map(m => findMapInfo(m)).filter(Boolean) as NonNullable<ReturnType<typeof findMapInfo>>[];
    const plates = infos.map(info => info.plate).filter(Boolean);
    const uniquePlates = Array.from(new Set(plates));
    if (uniquePlates.length > 0) {
      setPlate(uniquePlates.join(' / '));
    }

    // Search all selected maps for a registered driver first, then fallback to first available
    let driverMatched = false;
    for (const info of infos) {
      if ((info.driverId && isRegisteredCollabId(info.driverId)) || (info.driverName && findRegisteredDriver(info.driverName, 'MOTORISTA'))) {
        autoSelectDriverForRoute({ driverId: info.driverId, driverName: info.driverName });
        driverMatched = true;
        break;
      }
    }
    if (!driverMatched && infos[0]) {
      autoSelectDriverForRoute({ driverId: infos[0].driverId, driverName: infos[0].driverName });
    }

    // Search all selected maps for a registered helper first, then fallback to first available
    let helperMatched = false;
    for (const info of infos) {
      if ((info.helperId && isRegisteredCollabId(info.helperId)) || (info.helperName && findRegisteredDriver(info.helperName, 'AJUDANTE'))) {
        autoSelectHelperForRoute({ helperId: info.helperId, helperName: info.helperName });
        helperMatched = true;
        break;
      }
    }
    if (!helperMatched) {
      const firstWithHelper = infos.find(info => info.helperId || info.helperName);
      if (firstWithHelper) {
        autoSelectHelperForRoute({ helperId: firstWithHelper.helperId, helperName: firstWithHelper.helperName });
      } else {
        setHelperId('');
        setTempHelperName('');
      }
    }

    // Auto-fill arrivalKm if an active/reopened audit for any selected map already has arrivalKm
    if (arrivalKm === '' || arrivalKm === 0) {
      const nextNormSet = new Set(next.map(m => normalizeMapCode(m).toUpperCase()));
      const activeWithKm = audits.find(a => {
        if (!a || !a.arrivalKm) return false;
        const isOpen = a.status === 'em_aberto' || a.status === 'reconferencia' || a.reopeningRequested === true;
        if (!isOpen) return false;
        const aTokens = [
          ...(a.unifiedMaps || []),
          ...(a.routeMap ? a.routeMap.split(/[+,;]/) : [])
        ].map(m => normalizeMapCode(m).toUpperCase()).filter(Boolean);
        return aTokens.some(t => nextNormSet.has(t));
      });
      if (activeWithKm?.arrivalKm) {
        setArrivalKm(activeWithKm.arrivalKm);
      }
    }
  };

  const handleClearUnifySelection = () => {
    setSelectedRouteMaps([]);
    syncFormFieldsFromSelectedMaps([]);
  };

  const selectedRouteMapsRef = useRef<string[]>(selectedRouteMaps);
  selectedRouteMapsRef.current = selectedRouteMaps;

  const selectMapForUnify = (mapCode: string) => {
    const tokens = parseMapTokens(mapCode);
    if (tokens.length === 0) return;

    const current = selectedRouteMapsRef.current;
    const next = [...current];
    tokens.forEach(t => {
      if (!next.some(m => normalizeMapCode(m).toUpperCase() === t)) {
        next.push(t);
      }
    });
    selectedRouteMapsRef.current = next;
    setSelectedRouteMaps(next);
    setMobileUnifyMode(true);
    syncFormFieldsFromSelectedMaps(next);
  };

  const handleCardTouchStart = (mapCode: string, e: React.TouchEvent) => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    const touch = e.touches?.[0];
    if (!touch) return;
    longPressStartPosRef.current = { x: touch.clientX, y: touch.clientY };
    longPressTriggeredRef.current = false;

    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      longPressTriggeredRef.current = true;
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(35);
        }
      } catch {}
      selectMapForUnify(mapCode);
    }, 450);
  };

  const handleCardTouchMove = (e: React.TouchEvent) => {
    if (!longPressTimerRef.current || !longPressStartPosRef.current) return;
    const touch = e.touches?.[0];
    if (!touch) return;
    const dx = touch.clientX - longPressStartPosRef.current.x;
    const dy = touch.clientY - longPressStartPosRef.current.y;
    if (Math.hypot(dx, dy) > 10) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleCardTouchEnd = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartPosRef.current = null;
    if (longPressTriggeredRef.current) {
      setTimeout(() => {
        longPressTriggeredRef.current = false;
      }, 350);
    }
  };

  const handleCardContextMenu = (e: React.MouseEvent) => {
    if (isMobileViewport || mobileUnifyMode || longPressTriggeredRef.current) {
      e.preventDefault();
    }
  };

  const handleAddMapTag = (value: string) => {
    const parts = parseMapTokens(value);
    if (parts.length === 0) return;

    const next = [...selectedRouteMapsRef.current];
    parts.forEach(clean => {
      if (!next.some(m => normalizeMapCode(m).toUpperCase() === clean)) {
        next.push(clean);
      }
    });
    selectedRouteMapsRef.current = next;
    setSelectedRouteMaps(next);
    syncFormFieldsFromSelectedMaps(next);
  };

  const handleRemoveMapTag = (mapToRemove: string) => {
    const cleanToRemove = normalizeMapCode(mapToRemove).toUpperCase() || mapToRemove.trim().toUpperCase();
    const next = selectedRouteMapsRef.current.filter(
      m => (normalizeMapCode(m).toUpperCase() || m.trim().toUpperCase()) !== cleanToRemove
    );
    selectedRouteMapsRef.current = next;
    setSelectedRouteMaps(next);
    syncFormFieldsFromSelectedMaps(next);
  };

  const handleToggleRouteMap = (mapCode: string) => {
    const tokens = parseMapTokens(mapCode);
    if (tokens.length === 0) return;

    const current = selectedRouteMapsRef.current;
    const prevNorms = new Set(current.map(m => normalizeMapCode(m).toUpperCase() || m.trim().toUpperCase()));
    const allSelected = tokens.every(t => prevNorms.has(t));
    let next: string[];
    if (allSelected) {
      const toRemove = new Set(tokens);
      next = current.filter(m => !toRemove.has(normalizeMapCode(m).toUpperCase() || m.trim().toUpperCase()));
    } else {
      next = [...current];
      tokens.forEach(t => {
        if (!next.some(m => (normalizeMapCode(m).toUpperCase() || m.trim().toUpperCase()) === t)) {
          next.push(t);
        }
      });
    }

    selectedRouteMapsRef.current = next;
    setSelectedRouteMaps(next);
    syncFormFieldsFromSelectedMaps(next);
  };

  const runSessionStartOrUnify = (mapsOverride?: string[], triggeredFromUnifyBanner: boolean = false) => {
    const rawMapsSource = mapsOverride && mapsOverride.length > 0
      ? mapsOverride
      : (selectedRouteMaps.length > 0 ? selectedRouteMaps : parseMapTokens(routeMap));

    const pendingTypedParts = !mapsOverride && typedMapInput
      ? parseMapTokens(typedMapInput)
      : [];

    const combinedSelectedMaps = Array.from(new Set([
      ...rawMapsSource.flatMap(m => parseMapTokens(m)),
      ...pendingTypedParts
    ]));

    if (combinedSelectedMaps.length === 0) {
      alert('Por favor, selecione ou informe pelo menos um Mapa de Rota.');
      return;
    }

    const targetMapsNorm = new Set(combinedSelectedMaps.map(m => normalizeMapCode(m).toUpperCase()));
    const auditMatchesTarget = (a: AuditSession): boolean => {
      const aTokens = [
        ...(a.unifiedMaps || []),
        ...(a.routeMap ? a.routeMap.split(/[+,;]/) : [])
      ].map(m => normalizeMapCode(m).toUpperCase()).filter(Boolean);
      return aTokens.some(t => targetMapsNorm.has(t));
    };

    // Resolve route metadata across all target maps
    const infos = combinedSelectedMaps.map(m => findMapInfo(m)).filter(Boolean) as NonNullable<ReturnType<typeof findMapInfo>>[];
    const uniqueInfoPlates = Array.from(new Set(infos.map(i => i.plate).filter(Boolean)));
    const resolvedPlate = (plate && plate.trim()) ? plate : uniqueInfoPlates.join(' / ');

    // Resolve driver/helper from form first, then fall back to existing active member audits or route info
    const candidateMemberAudits = audits.filter(a => {
      if (!a) return false;
      const isClosedPermanent = (a.status === 'finalizado_ok' || a.status === 'finalizado_divergente' || (a.status as string) === 'fechado') && !a.reopeningRequested && !a.reopened;
      return !isClosedPermanent && auditMatchesTarget(a);
    });

    let effectiveDriverId = driverId;
    if (!effectiveDriverId) {
      const auditWithRegDriver = candidateMemberAudits.find(a => isRegisteredCollabId(a.driverId));
      if (auditWithRegDriver) {
        effectiveDriverId = auditWithRegDriver.driverId;
      } else {
        for (const info of infos) {
          const found = info.driverId && isRegisteredCollabId(info.driverId)
            ? drivers.find(d => d.id === info.driverId)
            : (info.driverName ? findRegisteredDriver(info.driverName, 'MOTORISTA') : null);
          if (found) {
            effectiveDriverId = found.id;
            break;
          }
        }
      }
    }

    let effectiveHelperId = helperId;
    if (!effectiveHelperId) {
      const auditWithRegHelper = candidateMemberAudits.find(a => isRegisteredCollabId(a.helperId));
      if (auditWithRegHelper && auditWithRegHelper.helperId) {
        effectiveHelperId = auditWithRegHelper.helperId;
      } else {
        for (const info of infos) {
          const found = info.helperId && isRegisteredCollabId(info.helperId)
            ? drivers.find(d => d.id === info.helperId)
            : (info.helperName ? findRegisteredDriver(info.helperName, 'AJUDANTE') : null);
          if (found) {
            effectiveHelperId = found.id;
            break;
          }
        }
      }
    }

    const effectiveArrivalKm = (arrivalKm !== '' && Number(arrivalKm) > 0)
      ? Number(arrivalKm)
      : (candidateMemberAudits.find(a => a.arrivalKm && a.arrivalKm > 0)?.arrivalKm || 0);

    const hasRegisteredFormDriver = isRegisteredCollabId(effectiveDriverId);
    const hasRegisteredFormHelper = isRegisteredCollabId(effectiveHelperId);

    // If triggered from the Unify banner and required fields (plate, arrivalKm, or registered collab) are still missing,
    // populate the form cleanly and scroll straight to the form with clear guidance.
    if (triggeredFromUnifyBanner) {
      setSelectedRouteMaps(combinedSelectedMaps);
      setSelectedRoutesForUnify(combinedSelectedMaps);
      setRouteMap(combinedSelectedMaps.join(' + '));
      if (resolvedPlate) setPlate(resolvedPlate);
      if (effectiveDriverId && !driverId) setDriverId(effectiveDriverId);
      if (effectiveHelperId && !helperId) setHelperId(effectiveHelperId);
      if (effectiveArrivalKm > 0 && (arrivalKm === '' || arrivalKm === 0)) setArrivalKm(effectiveArrivalKm);

      if (!resolvedPlate || effectiveArrivalKm <= 0 || (!hasRegisteredFormDriver && !hasRegisteredFormHelper)) {
        const missingParts: string[] = [];
        if (effectiveArrivalKm <= 0) missingParts.push('KM de Chegada');
        if (!resolvedPlate) missingParts.push('Placa do Veículo');
        if (!hasRegisteredFormDriver && !hasRegisteredFormHelper) missingParts.push('Motorista ou Ajudante cadastrado');
        setUnifyFormHint(`Mapas unificados (${combinedSelectedMaps.join(' + ')}). Falta informar: ${missingParts.join(', ')} e clicar em "Iniciar Conferência Física".`);
        const targetEl = document.getElementById('arrival-km-input') || document.getElementById('unify-form-section');
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          if (effectiveArrivalKm <= 0 && targetEl instanceof HTMLInputElement) {
            setTimeout(() => targetEl.focus(), 250);
          }
        }
        return;
      }
    }

    if (!resolvedPlate || effectiveArrivalKm <= 0) {
      alert('Por favor, preencha os campos obrigatórios (Mapa, Placa e KM de Chegada).');
      return;
    }

    if (!hasRegisteredFormDriver && !hasRegisteredFormHelper) {
      alert('BLOQUEIO DE CONFERÊNCIA: O conferente não pode conferir sem colocar pelo menos um Motorista OU um Ajudante cadastrado na plataforma (ou um ou outro).');
      return;
    }

    // Validation checks for temporary registration requests
    if (resolvedPlate === 'solicitar_cadastro' && !tempPlate.trim()) {
      alert('Por favor, preencha a placa temporária do veículo solicitado.');
      return;
    }
    if (effectiveDriverId === 'solicitar_cadastro' && !tempDriverName.trim()) {
      alert('Por favor, preencha o nome do motorista temporário solicitado.');
      return;
    }
    if (effectiveHelperId === 'solicitar_cadastro' && !tempHelperName.trim()) {
      alert('Por favor, preencha o nome do ajudante temporário solicitado.');
      return;
    }

    // Handle temporary vehicle registration
    let finalPlate = resolvedPlate;
    if (resolvedPlate === 'solicitar_cadastro') {
      const plateClean = tempPlate.trim().toUpperCase();
      const existing = vehicles.find(v => v.plate === plateClean);
      if (!existing) {
        const newVeh: Vehicle = {
          plate: plateClean,
          capacityPallets: 10,
          isTemporary: true
        };
        onSaveVehicles([...vehicles, newVeh]);
      }
      finalPlate = plateClean;
    }

    // Handle temporary driver and helper registrations (batch save to avoid state overwrites)
    let finalDriverId = effectiveDriverId || (hasRegisteredFormHelper ? 'temporario' : '');
    let finalHelperId = effectiveHelperId;
    let updatedDrivers = [...drivers];
    let driversChanged = false;

    if (effectiveDriverId === 'solicitar_cadastro') {
      const nameClean = tempDriverName.trim().toUpperCase();
      const existing = drivers.find(d => d.name === nameClean && d.role === 'MOTORISTA');
      if (existing) {
        finalDriverId = existing.id;
      } else {
        const generatedId = `TEMP_M_${Date.now()}`;
        const newDrv: Driver = {
          id: generatedId,
          name: nameClean,
          role: 'MOTORISTA',
          cpf: 'TEMPORÁRIO',
          isTemporary: true
        };
        updatedDrivers.push(newDrv);
        finalDriverId = generatedId;
        driversChanged = true;
      }
    }

    if (effectiveHelperId === 'solicitar_cadastro') {
      const nameClean = tempHelperName.trim().toUpperCase();
      const existing = drivers.find(d => d.name === nameClean && d.role === 'AJUDANTE');
      if (existing) {
        finalHelperId = existing.id;
      } else {
        const generatedId = `TEMP_A_${Date.now()}`;
        const newHlp: Driver = {
          id: generatedId,
          name: nameClean,
          role: 'AJUDANTE',
          cpf: 'TEMPORÁRIO',
          isTemporary: true
        };
        updatedDrivers.push(newHlp);
        finalHelperId = generatedId;
        driversChanged = true;
      }
    }

    if (driversChanged) {
      onSaveDrivers(updatedDrivers);
    }

    let unifiedMaps: string[] | undefined = combinedSelectedMaps.length > 1 ? combinedSelectedMaps : undefined;
    let finalRouteMap = combinedSelectedMaps.join(' + ');

    // ENFORCE UNLOADING REQUIREMENT (DPO AMBEV)
    const isUnloaded = checkRouteIsUnloaded(finalRouteMap, finalPlate);
    if (!isUnloaded) {
      const helperObj = drivers.find(d => d.id === finalHelperId);
      const driverObj = drivers.find(d => d.id === finalDriverId);
      handleOpenGuiaModal({
        routeMap: finalRouteMap,
        plate: finalPlate,
        driverName: driverObj?.name || tempDriverName,
        helperName: helperObj?.name || tempHelperName,
        targetAudit: null
      });
      return;
    }

    const targetMapsUpper = unifiedMaps && unifiedMaps.length > 0 ? unifiedMaps : [finalRouteMap];

    const matchingRoutesForDate = (importedRoutes || []).filter(r => {
      const rNorm = normalizeMapCode(r.routeMap).toUpperCase();
      return targetMapsNorm.has(rNorm) || targetMapsUpper.includes((r.routeMap || '').trim().toUpperCase());
    });
    const resolvedRouteDate = matchingRoutesForDate.find(r => r.routeDate)?.routeDate;

    // Prevent restarting a conference on a map that is already finalized and closed (without re-opening request)
    const isAlreadyClosed = audits.some(a => {
      if (!auditMatchesTarget(a)) return false;
      if (resolvedRouteDate) {
        const aDate = a.routeDate || a.arrivalDate || a.endTime?.split('T')[0] || a.startTime?.split('T')[0];
        if (aDate && aDate !== resolvedRouteDate) return false;
      }
      return (a.status === 'finalizado_ok' || a.status === 'finalizado_divergente') && !a.reopeningRequested && !a.reopened;
    });

    if (isAlreadyClosed) {
      alert(`Aviso: O mapa ${finalRouteMap} já foi finalizado e baixado fiscalmente. Para realizar uma nova conferência física, é necessário que a Auxiliar de Armazém/Gestor reabra o mapa.`);
      return;
    }

    // Resume only if there is already a single exact session covering the exact same set of maps (and no other separate member audits to merge)
    const activeMatchingAudits = audits.filter(a =>
      (a.status === 'em_aberto' || a.status === 'reconferencia' || a.reopeningRequested === true) &&
      (a.status as string) !== 'fechado' &&
      auditMatchesTarget(a)
    );

    if (activeMatchingAudits.length === 1) {
      const onlyMatch = activeMatchingAudits[0];
      const existingTokens = new Set([
        ...(onlyMatch.unifiedMaps || []),
        ...(onlyMatch.routeMap ? onlyMatch.routeMap.split(/[+,;]/) : [])
      ].map(m => normalizeMapCode(m).toUpperCase()).filter(Boolean));
      const sameExactSet =
        existingTokens.size === targetMapsNorm.size &&
        Array.from(targetMapsNorm).every(t => existingTokens.has(t));

      if (sameExactSet && (onlyMatch.status === 'em_aberto' || onlyMatch.status === 'reconferencia')) {
        alert(`Aviso: Já existe uma conferência física em andamento para o mapa ${onlyMatch.routeMap}. Retomando a sessão existente...`);
        handleOpenSession(onlyMatch);
        setRouteMap('');
        setTypedMapInput('');
        setSelectedRouteMaps([]);
        setPlate('');
        setExchangePlate('');
        setDriverId('');
        setHelperId('');
        setArrivalKm('');
        setSelectedRoutesForUnify([]);
        setMobileUnifyMode(false);
        setUnifyFormHint(null);
        setTempPlate('');
        setTempDriverName('');
        setTempHelperName('');
        return;
      }
    }

    const existingMemberAudit = activeMatchingAudits[0];

    // Expand unifiedMaps to preserve any pre-existing member maps on merged audits
    if (existingMemberAudit || activeMatchingAudits.length > 1) {
      const expandedMapList = Array.from(new Set([
        ...combinedSelectedMaps,
        ...activeMatchingAudits.flatMap(a => [
          ...(a.unifiedMaps || []),
          ...(a.routeMap ? a.routeMap.split(/[+,;]/) : [])
        ].map(m => normalizeMapCode(m).toUpperCase()).filter(Boolean))
      ]));
      if (expandedMapList.length > 1) {
        unifiedMaps = expandedMapList;
        finalRouteMap = expandedMapList.join(' + ');
      }
    }

    const expandedMapsNorm = new Set((unifiedMaps || [finalRouteMap]).map(m => normalizeMapCode(m).toUpperCase()));

    // Initialize clean audit items & complete canonical assets (including 863059 & 198214)
    const initialAssets: AuditAssetItem[] = ensureNormalizedSessionAssets([], activeAssets);

    const initialItems: AuditItem[] = [];

    // Initialize and combine exchanges from unified maps if present
    let initialExchanges: AuditExchangeItem[] = [];
    const exchangeMapsList = unifiedMaps && unifiedMaps.length > 0 ? unifiedMaps : [finalRouteMap];
    const combinedExchangesMap: { [key: string]: AuditExchangeItem } = {};
    exchangeMapsList.forEach(mapCode => {
      const normM = normalizeMapCode(mapCode).toUpperCase();
      const r = importedRoutes.find(route => {
        const normR = normalizeMapCode(route.routeMap).toUpperCase();
        return normR === normM || route.routeMap.toUpperCase().trim() === mapCode.toUpperCase().trim();
      });
      if (r && r.exchanges) {
        r.exchanges.forEach(ex => {
          const key = `${ex.productCode}_${ex.type}`;
          if (combinedExchangesMap[key]) {
            combinedExchangesMap[key].qty += ex.qty;
          } else {
            combinedExchangesMap[key] = { ...ex };
          }
        });
      }
    });
    initialExchanges = Object.values(combinedExchangesMap);

    const expandedMatchingRoutes = (importedRoutes || []).filter(r =>
      expandedMapsNorm.has(normalizeMapCode(r.routeMap).toUpperCase())
    );
    const nonFinalMatchingRoutes = expandedMatchingRoutes.filter(r => r.status !== 'fechado');
    const candidateBlitzRoutes = nonFinalMatchingRoutes.length > 0 ? nonFinalMatchingRoutes : expandedMatchingRoutes;
    const isBlitzRoute = candidateBlitzRoutes.some(r => !!r.isBlitz && !r.isPernoite);

    const nowStr = new Date().toISOString();
    let sessionToActivate: AuditSession;

    if (existingMemberAudit) {
      const isReconferencia = existingMemberAudit.status === 'reconferencia';
      const isReopeningFlow = Boolean(existingMemberAudit.reopeningRequested || existingMemberAudit.reopened);

      // Merge items, assets, refugos, and plates from any other member audits so physical counts are preserved
      const otherMemberAudits = activeMatchingAudits.filter(a => a.id !== existingMemberAudit.id);

      let mergedItems = [...(existingMemberAudit.items || [])];
      otherMemberAudits.forEach(oma => {
        (oma.items || []).forEach(oItem => {
          const exIdx = mergedItems.findIndex(i => i.productCode === oItem.productCode);
          if (exIdx >= 0) {
            mergedItems[exIdx] = {
              ...mergedItems[exIdx],
              physicalQty: (mergedItems[exIdx].physicalQty || 0) + (oItem.physicalQty || 0),
              fiscalQty: (mergedItems[exIdx].fiscalQty !== undefined || oItem.fiscalQty !== undefined)
                ? (mergedItems[exIdx].fiscalQty || 0) + (oItem.fiscalQty || 0)
                : undefined,
              rePhysicalQty: (mergedItems[exIdx].rePhysicalQty !== undefined || oItem.rePhysicalQty !== undefined)
                ? (mergedItems[exIdx].rePhysicalQty || 0) + (oItem.rePhysicalQty || 0)
                : undefined
            };
          } else {
            mergedItems.push({ ...oItem });
          }
        });
      });

      let mergedAssets = ensureNormalizedSessionAssets(existingMemberAudit.assets, activeAssets);
      otherMemberAudits.forEach(oma => {
        (oma.assets || []).forEach(oAsset => {
          const oCode = getAssetCode(oAsset.assetId, oAsset.assetName);
          const aIdx = mergedAssets.findIndex(a => getAssetCode(a.assetId, a.assetName) === oCode || a.assetId === oAsset.assetId);
          if (aIdx >= 0) {
            mergedAssets[aIdx] = {
              ...mergedAssets[aIdx],
              physicalQty: (mergedAssets[aIdx].physicalQty || 0) + (oAsset.physicalQty || 0),
              fiscalQty: (mergedAssets[aIdx].fiscalQty !== undefined || oAsset.fiscalQty !== undefined)
                ? (mergedAssets[aIdx].fiscalQty || 0) + (oAsset.fiscalQty || 0)
                : undefined,
              rePhysicalQty: (mergedAssets[aIdx].rePhysicalQty !== undefined || oAsset.rePhysicalQty !== undefined)
                ? (mergedAssets[aIdx].rePhysicalQty || 0) + (oAsset.rePhysicalQty || 0)
                : undefined
            };
          } else {
            mergedAssets.push({ ...oAsset });
          }
        });
      });

      const mergedRefugos = [
        ...(existingMemberAudit.refugos || []),
        ...otherMemberAudits.flatMap(oma => oma.refugos || [])
      ];

      const mergedPlates = Array.from(new Set([
        ...finalPlate.split('/').map(p => p.trim().toUpperCase()).filter(Boolean),
        ...(existingMemberAudit.plate || '').split('/').map(p => p.trim().toUpperCase()).filter(Boolean),
        ...otherMemberAudits.flatMap(oma => (oma.plate || '').split('/').map(p => p.trim().toUpperCase()).filter(Boolean))
      ])).join(' / ');

      sessionToActivate = {
        ...existingMemberAudit,
        isBlitz: Boolean(existingMemberAudit.isBlitz || otherMemberAudits.some(oma => oma.isBlitz) || isBlitzRoute),
        items: mergedItems,
        assets: mergedAssets,
        refugos: mergedRefugos.length > 0 ? mergedRefugos : existingMemberAudit.refugos,
        routeMap: finalRouteMap,
        unifiedMaps: unifiedMaps,
        routeDate: existingMemberAudit.routeDate || resolvedRouteDate,
        plate: mergedPlates || finalPlate.toUpperCase(),
        exchangePlate: exchangePlate.trim().toUpperCase() || existingMemberAudit.exchangePlate,
        driverId: finalDriverId,
        helperId: finalHelperId || existingMemberAudit.helperId,
        arrivalKm: Number(effectiveArrivalKm) || existingMemberAudit.arrivalKm,
        exchanges: initialExchanges.length > 0 ? initialExchanges : existingMemberAudit.exchanges,
        status: isReconferencia ? 'reconferencia' : 'em_aberto',
        conferenteId: existingMemberAudit.conferenteId || currentUser.id,
        conferenteUsername: existingMemberAudit.conferenteUsername || currentUser.username,
        checkerName: existingMemberAudit.checkerName || currentUser.name,
        reopened: isReopeningFlow ? true : existingMemberAudit.reopened,
        pdfDownloaded: isReopeningFlow ? false : existingMemberAudit.pdfDownloaded,
        baixaConcluida: isReopeningFlow ? false : existingMemberAudit.baixaConcluida,
        closedAt: isReopeningFlow ? undefined : existingMemberAudit.closedAt,
        surplusFlowStatus: isReopeningFlow ? undefined : existingMemberAudit.surplusFlowStatus,
        updatedAt: nowStr,
        lastUpdatedBy: currentUser.name,
        history: [
          ...(existingMemberAudit.history || []),
          {
            timestamp: nowStr,
            action: 'Conferência Unificada',
            user: currentUser.name,
            details: `Mapas unificados na mesma conferência: ${finalRouteMap} (KM Chegada: ${effectiveArrivalKm})`
          }
        ]
      };

      const otherMemberIds = new Set(otherMemberAudits.map(oma => oma.id));
      const updatedAuditsList = audits
        .filter(a => !otherMemberIds.has(a.id))
        .map(a => a.id === existingMemberAudit.id ? sessionToActivate : a);

      const matchedRoutesUpdated: ImportedRoute[] = [];
      let updatedRoutesList = importedRoutes;
      if (onSaveImportedRoutes) {
        updatedRoutesList = importedRoutes.map(r => {
          const normR = normalizeMapCode(r.routeMap).toUpperCase();
          const isMatched = r.routeMap.toUpperCase() === finalRouteMap ||
            expandedMapsNorm.has(normR) ||
            targetMapsUpper.includes(r.routeMap.toUpperCase());
          if (isMatched) {
            const newStatus: 'reconferir' | 'conferindo' = isReconferencia ? 'reconferir' : 'conferindo';
            const updatedR: ImportedRoute = { ...r, status: newStatus, updatedAt: nowStr };
            matchedRoutesUpdated.push(updatedR);
            return updatedR;
          }
          return r;
        });
      }

      if (isClientFirebaseActive()) {
        const batchOps: Array<{ colName: string; item: any }> = [
          { colName: 'audits', item: sessionToActivate },
          ...matchedRoutesUpdated.map(r => ({ colName: 'importedRoutes', item: r }))
        ];
        saveTargetedBatchToFirestore(batchOps, 5000).catch(() => {});
        otherMemberAudits.forEach(oma => {
          deleteDocFromFirestore('audits', oma.id).catch(() => {});
        });
      }

      onSaveAudits(updatedAuditsList);
      if (onSaveImportedRoutes) {
        onSaveImportedRoutes(updatedRoutesList);
      }
    } else {
      const routeHelperNameFallback = expandedMatchingRoutes.find(r => r.helperName)?.helperName?.trim().toUpperCase();
      const newSession: AuditSession = {
        id: 'aud_' + Date.now(),
        routeMap: finalRouteMap,
        unifiedMaps,
        plate: finalPlate.toUpperCase(),
        exchangePlate: exchangePlate.trim().toUpperCase() || undefined,
        driverId: finalDriverId,
        helperId: finalHelperId || undefined,
        tempDriverName: tempDriverName.trim() ? tempDriverName.trim().toUpperCase() : undefined,
        tempHelperName: tempHelperName.trim() ? tempHelperName.trim().toUpperCase() : (!finalHelperId ? routeHelperNameFallback : undefined),
        arrivalKm: Number(effectiveArrivalKm),
        arrivalDate: getLocalDateStr(),
        routeDate: resolvedRouteDate,
        startTime: nowStr,
        lastTimerStart: nowStr,
        totalCountingDurationMs: 0,
        isSuspended: false,
        isBlitz: isBlitzRoute,
        status: 'em_aberto',
        conferenteId: currentUser.id,
        conferenteUsername: currentUser.username,
        checkerName: currentUser.name,
        updatedAt: nowStr,
        lastUpdatedBy: currentUser.name,
        items: initialItems,
        assets: initialAssets,
        exchanges: initialExchanges,
        history: [
          {
            timestamp: nowStr,
            action: 'Conferência Física Iniciada',
            user: currentUser.name,
            details: `KM Chegada: ${effectiveArrivalKm}${unifiedMaps && unifiedMaps.length > 0 ? ` (Unificados: ${unifiedMaps.join(', ')})` : ''}`
          }
        ]
      };
      sessionToActivate = newSession;

      const matchedRoutesUpdated: ImportedRoute[] = [];
      let updatedRoutesList = importedRoutes;
      if (onSaveImportedRoutes) {
        updatedRoutesList = importedRoutes.map(r => {
          const normR = normalizeMapCode(r.routeMap).toUpperCase();
          const isMatched = r.routeMap.toUpperCase() === finalRouteMap ||
            expandedMapsNorm.has(normR) ||
            targetMapsUpper.includes(r.routeMap.toUpperCase()) ||
            (unifiedMaps && unifiedMaps.some(m => m.toUpperCase() === r.routeMap.toUpperCase() || normalizeMapCode(m).toUpperCase() === normR));
          if (isMatched) {
            const updatedR: ImportedRoute = { ...r, status: 'conferindo' as const, updatedAt: nowStr };
            matchedRoutesUpdated.push(updatedR);
            return updatedR;
          }
          return r;
        });
      }

      if (isClientFirebaseActive()) {
        const batchOps: Array<{ colName: string; item: any }> = [
          { colName: 'audits', item: newSession },
          ...matchedRoutesUpdated.map(r => ({ colName: 'importedRoutes', item: r }))
        ];
        saveTargetedBatchToFirestore(batchOps, 5000).catch(() => {});
      }

      onSaveAudits([newSession, ...audits]);
      if (onSaveImportedRoutes) {
        onSaveImportedRoutes(updatedRoutesList);
      }
    }

    setLoadedSessionTime(sessionToActivate.updatedAt || nowStr);
    handleOpenSession(sessionToActivate);

    // Clear form
    setRouteMap('');
    setTypedMapInput('');
    setSelectedRouteMaps([]);
    setPlate('');
    setExchangePlate('');
    setDriverId('');
    setHelperId('');
    setArrivalKm('');
    setSelectedRoutesForUnify([]);
    setMobileUnifyMode(false);
    setUnifyFormHint(null);
    setTempPlate('');
    setTempDriverName('');
    setTempHelperName('');
  };

  const handleStartNewSession = (e: React.FormEvent) => {
    e.preventDefault();
    runSessionStartOrUnify(undefined, false);
  };

  const handleConfirmUnifySelectedMaps = () => {
    const mapsToUnify = selectedRouteMaps.length > 0 ? selectedRouteMaps : selectedRoutesForUnify;
    if (mapsToUnify.length < 2) {
      alert('Selecione pelo menos 2 mapas para unificar na mesma conferência.');
      return;
    }
    runSessionStartOrUnify(mapsToUnify, true);
  };

  const handleLoadDemoForm = () => {
    const randomMap = 'MAPA-' + Math.floor(100 + Math.random() * 900);
    setRouteMap(randomMap);
    setSelectedRouteMaps([randomMap]);
    if (vehicles.length > 0) setPlate(vehicles[Math.floor(Math.random() * vehicles.length)].plate);
    const motoristas = drivers.filter(d => d.role === 'MOTORISTA');
    const ajudantes = drivers.filter(d => d.role === 'AJUDANTE');
    if (motoristas.length > 0) setDriverId(motoristas[Math.floor(Math.random() * motoristas.length)].id);
    if (ajudantes.length > 0) setHelperId(ajudantes[Math.floor(Math.random() * ajudantes.length)].id);
    setArrivalKm(Math.floor(50000 + Math.random() * 150000));
  };

  const handleAddProductToSession = () => {
    if (!activeSession) return;
    if (!selectedProductCode) {
      alert('Por favor, selecione um produto.');
      return;
    }
    const qty = Number(productQtyToAdd);
    if (isNaN(qty) || qty < 0) {
      alert('Por favor, informe uma quantidade válida.');
      return;
    }
    if (activeSession.status !== 'reconferencia' && qty <= 0) {
      alert('Por favor, informe uma quantidade maior que zero.');
      return;
    }
    
    const prod = products.find(p => p.code === selectedProductCode);
    if (!prod) return;

    const existingIndex = activeSession.items.findIndex(i => i.productCode === selectedProductCode);
    let updatedItems = [...activeSession.items];

    if (existingIndex > -1) {
      if (activeSession.status === 'reconferencia') {
        updatedItems[existingIndex].rePhysicalQty = qty;
      } else {
        updatedItems[existingIndex].physicalQty = qty;
      }
    } else {
      // Find matching imported route(s) for the current session to pull expected fiscal quantity
      const memberMaps = (activeSession.unifiedMaps && activeSession.unifiedMaps.length > 0)
        ? activeSession.unifiedMaps.map(m => normalizeMapCode(m).toUpperCase())
        : (activeSession.routeMap ? activeSession.routeMap.split('+').map(m => normalizeMapCode(m).toUpperCase()) : []);
      const sessionMapNorm = normalizeMapCode(activeSession.routeMap).toUpperCase();

      const matchingRoutes = (importedRoutes || []).filter(r => {
        const rNorm = normalizeMapCode(r.routeMap).toUpperCase();
        return rNorm === sessionMapNorm || memberMaps.includes(rNorm);
      });

      let fiscalQty = 0;
      matchingRoutes.forEach(r => {
        const item = r.items?.find(it => it.productCode === selectedProductCode);
        if (item) fiscalQty += Number(item.qty || 0);
      });

      const newItem: AuditItem = {
        productCode: prod.code,
        productDescription: prod.description,
        cost: prod.cost,
        physicalQty: activeSession.status === 'reconferencia' ? 0 : qty,
        rePhysicalQty: activeSession.status === 'reconferencia' ? qty : undefined,
        fiscalQty: fiscalQty
      };
      updatedItems.push(newItem);
    }

    if (debouncedAuditSaveTimerRef.current) {
      clearTimeout(debouncedAuditSaveTimerRef.current);
      debouncedAuditSaveTimerRef.current = null;
    }
    pendingAuditSessionRef.current = null;
    const updatedSession = { ...activeSession, items: updatedItems };
    setActiveSession(updatedSession);
    
    const updatedAudits = audits.map(a => a.id === activeSession.id ? updatedSession : a);
    onSaveAudits(updatedAudits);

    setProductSearch('');
    setSelectedProductCode('');
    setProductQtyToAdd('');
  };

  const handleAddExchangeToSession = () => {
    if (!activeSession) return;
    if (!selectedExchangeProductCode) {
      alert('Por favor, selecione um produto para a troca.');
      return;
    }
    const qty = Number(exchangeQtyToAdd) || 0;
    if (qty <= 0) {
      alert('A quantidade deve ser maior que zero.');
      return;
    }
    
    const prod = products.find(p => p.code === selectedExchangeProductCode);
    if (!prod) return;

    const existingExchanges = activeSession.exchanges || [];
    const existingIndex = existingExchanges.findIndex(e => e.productCode === selectedExchangeProductCode && e.type === 'TROCA');
    let updatedExchanges = [...existingExchanges];

    if (existingIndex > -1) {
      updatedExchanges[existingIndex] = {
        ...updatedExchanges[existingIndex],
        qty: updatedExchanges[existingIndex].qty + qty
      };
    } else {
      updatedExchanges.push({
        productCode: prod.code,
        productDescription: prod.description,
        qty: qty,
        type: 'TROCA'
      });
    }

    if (debouncedAuditSaveTimerRef.current) {
      clearTimeout(debouncedAuditSaveTimerRef.current);
      debouncedAuditSaveTimerRef.current = null;
    }
    pendingAuditSessionRef.current = null;
    const updatedSession = {
      ...activeSession,
      exchanges: updatedExchanges
    };

    setActiveSession(updatedSession);
    
    const updatedAudits = audits.map(a => a.id === activeSession.id ? updatedSession : a);
    onSaveAudits(updatedAudits);

    // Reset fields
    setExchangeSearch('');
    setSelectedExchangeProductCode('');
    setExchangeQtyToAdd('');
  };

  const handleDeleteExchangeFromSession = (productCode: string) => {
    if (!activeSession) return;
    if (debouncedAuditSaveTimerRef.current) {
      clearTimeout(debouncedAuditSaveTimerRef.current);
      debouncedAuditSaveTimerRef.current = null;
    }
    pendingAuditSessionRef.current = null;
    const existingExchanges = activeSession.exchanges || [];
    const updatedExchanges = existingExchanges.filter(e => !(e.productCode === productCode && e.type === 'TROCA'));

    const updatedSession = {
      ...activeSession,
      exchanges: updatedExchanges
    };

    setActiveSession(updatedSession);

    const updatedAudits = audits.map(a => a.id === activeSession.id ? updatedSession : a);
    onSaveAudits(updatedAudits);
  };

  const handleUpdateProductQty = (code: string, val: number) => {
    if (!activeSession) return;
    const updatedItems = activeSession.items.map(item => {
      if (item.productCode === code) {
        if (activeSession.status === 'reconferencia') {
          return {
            ...item,
            rePhysicalQty: val,
            ...(item.conferentePhysicalQty !== undefined || item.fiscalEditedPhysical ? { conferenteRePhysicalQty: val } : {})
          };
        } else {
          return { ...item, physicalQty: val };
        }
      }
      return item;
    });

    const updatedSession = { ...activeSession, items: updatedItems };
    setActiveSession(updatedSession);
    scheduleDebouncedAuditSave(updatedSession);
  };

  const handleUpdateAssetQty = (assetId: string, val: number) => {
    if (!activeSession) return;

    const safeVal = Math.max(0, Math.round(Number(val) || 0));
    const isRecon = activeSession.status === 'reconferencia';
    const nowStr = new Date().toISOString();

    const normalizedAssets = ensureNormalizedSessionAssets(activeSession.assets, activeAssets);
    const currentAsset = normalizedAssets.find(a => a.assetId === assetId) || activeSession.assets.find(a => a.assetId === assetId);
    const code = currentAsset ? getAssetCode(currentAsset.assetId, currentAsset.assetName) : getAssetCode(assetId, '');

    let targetCodes: string[] = [];
    let multiplier = 1;
    if (code === '188005') {
      targetCodes = ['188006', 'g_1l'];
      multiplier = 12;
    } else if (code === '863059') {
      targetCodes = ['198214', 'g_300'];
      multiplier = 23;
    }

    const clearedDraftIds: string[] = [];
    const updatedAssets = normalizedAssets.map(asset => {
      const otherCode = getAssetCode(asset.assetId, asset.assetName);
      if (asset.assetId === assetId || otherCode === code) {
        if (isRecon) {
          return {
            ...asset,
            rePhysicalQty: safeVal,
            ...(asset.conferentePhysicalQty !== undefined || asset.fiscalEditedPhysical ? { conferenteRePhysicalQty: safeVal } : {})
          };
        }
        return { ...asset, physicalQty: safeVal };
      }

      if (targetCodes.includes(otherCode) || targetCodes.includes(asset.assetId)) {
        clearedDraftIds.push(`ag_${asset.assetId}`);
        const calcQty = safeVal * multiplier;
        if (isRecon) {
          return {
            ...asset,
            rePhysicalQty: calcQty,
            ...(asset.conferentePhysicalQty !== undefined || asset.fiscalEditedPhysical ? { conferenteRePhysicalQty: calcQty } : {})
          };
        }
        return { ...asset, physicalQty: calcQty };
      }
      return asset;
    });

    if (isRecon && clearedDraftIds.length > 0) {
      setRecountDrafts(prev => {
        const next = { ...prev };
        clearedDraftIds.forEach(k => delete next[k]);
        return next;
      });
    }

    const updatedSession: AuditSession = {
      ...activeSession,
      assets: updatedAssets,
      updatedAt: nowStr,
      lastUpdatedBy: currentUser.name
    };
    setLoadedSessionTime(nowStr);
    setActiveSession(updatedSession);
    scheduleDebouncedAuditSave(updatedSession);
  };

  const handleUpdateRefugo = (assetId: string, qtyVal: string, reasonVal: string) => {
    if (!activeSession) return;
    
    // Convert to quantity number
    const qty = qtyVal === '' ? 0 : parseInt(qtyVal, 10) || 0;
    
    // Find asset
    const asset = activeSession.assets.find(a => a.assetId === assetId);
    if (!asset) return;
    
    // Filter out existing refugo for this asset while preserving attached photo metadata
    const existingRefugo = (activeSession.refugos || []).find(r => r.assetId === assetId);
    const otherRefugos = (activeSession.refugos || []).filter(r => r.assetId !== assetId);
    
    let updatedRefugos = [...otherRefugos];
    
    if (qty > 0) {
      // If qty > 0, we add or update it
      updatedRefugos.push({
        id: existingRefugo?.id || ('ref_' + assetId),
        assetId: assetId,
        assetName: asset.assetName,
        qty: qty,
        reason: reasonVal as any,
        ...(existingRefugo?.photoId ? { photoId: existingRefugo.photoId } : {}),
        ...(existingRefugo?.photoUrl ? { photoUrl: existingRefugo.photoUrl } : {}),
      });
    }
    
    const updatedSession = { ...activeSession, refugos: updatedRefugos };
    setActiveSession(updatedSession);
    scheduleDebouncedAuditSave(updatedSession);
  };

  const handleRemoveProduct = (code: string) => {
    if (!activeSession) return;
    if (debouncedAuditSaveTimerRef.current) {
      clearTimeout(debouncedAuditSaveTimerRef.current);
      debouncedAuditSaveTimerRef.current = null;
    }
    pendingAuditSessionRef.current = null;
    const updatedItems = activeSession.items.map(item => {
      if (item.productCode === code) {
        if (activeSession.status === 'reconferencia') {
          return { ...item, rePhysicalQty: undefined };
        } else {
          return { ...item, physicalQty: 0 };
        }
      }
      return item;
    }).filter(item => {
      const hasFiscal = (item.fiscalQty ?? 0) > 0;
      const hasPhysical = (item.physicalQty ?? 0) > 0;
      const hasRecount = item.rePhysicalQty !== undefined;
      
      if (activeSession.status === 'reconferencia') {
        return hasFiscal || hasPhysical || hasRecount;
      }
      return hasFiscal || hasPhysical;
    });

    const updatedSession = { ...activeSession, items: updatedItems };
    setActiveSession(updatedSession);
    const updatedAudits = audits.map(a => a.id === activeSession.id ? updatedSession : a);
    onSaveAudits(updatedAudits);
  };

  const handleConfirmBlitz = async () => {
    if (!activeSession || isFinishingAudit) return;
    if (debouncedAuditSaveTimerRef.current) {
      clearTimeout(debouncedAuditSaveTimerRef.current);
      debouncedAuditSaveTimerRef.current = null;
    }
    pendingAuditSessionRef.current = null;

    // Double-check Blitz rules (mandatory refugo pointing + 10 min minimum duration)
    const refugosTotal = (activeSession.refugos || []).reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
    if (refugosTotal <= 0) {
      setShowBlitzModal(false);
      alert('BLITZ DE REFUGO OBRIGATÓRIA: Você deve realizar o apontamento de pelo menos 1 refugo/avaria na seção "Refugo & Avarias de Ativos de Giro" antes de encaminhar para análise.');
      document.getElementById('section_refugos_ag')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const elapsedMs = getSessionElapsedMs(activeSession);
    if (elapsedMs < BLITZ_MIN_DURATION_MS) {
      const remainingSec = Math.ceil((BLITZ_MIN_DURATION_MS - elapsedMs) / 1000);
      const mins = Math.floor(remainingSec / 60).toString().padStart(2, '0');
      const secs = (remainingSec % 60).toString().padStart(2, '0');
      setShowBlitzModal(false);
      alert(`TEMPO MÍNIMO DE BLITZ (10 MINUTOS): Este veículo sorteado na Blitz permanece travado por 10 minutos completos de conferência ativa. Aguarde ${mins}:${secs}.`);
      return;
    }

    const latestAudit = audits.find(a => a.id === activeSession.id);
    if (latestAudit && (latestAudit.status === 'finalizado_ok' || latestAudit.status === 'finalizado_divergente') && !latestAudit.reopened && !latestAudit.reopeningRequested) {
      alert(`O mapa ${latestAudit.routeMap} já foi finalizado pela conciliação fiscal. Esta tela será fechada para evitar alteração indevida.`);
      localStorage.removeItem('conferente_active_session_id');
      setShowBlitzModal(false);
      setActiveSession(null);
      return;
    }
    setIsFinishingAudit(true);

    try {
      const isReconferindo = activeSession.status === 'reconferencia';
      const now = new Date().toISOString();
      const nextStatus = isReconferindo ? 'recontagem_finalizada' : 'conferido_fisico';
      const actionText = isReconferindo ? 'Reconferência Física Finalizada' : 'Conferência Física Finalizada';

      // Auto-associate any captured refugoPhotos to the refugos in the session
      let updatedRefugos = [...(activeSession.refugos || [])];
      if (refugoPhotos.length > 0 && updatedRefugos.length > 0) {
        const savedPhotoIds: string[] = [];
        for (let pIdx = 0; pIdx < refugoPhotos.length; pIdx++) {
          const photo = refugoPhotos[pIdx];
          const savedRecord = await savePhotoRecordToDb(
            photo,
            `ref_batch_${Date.now()}_${pIdx}`,
            `Refugo Blitz (${updatedRefugos.length} itens)`,
            'refugo'
          );
          if (savedRecord) {
            savedPhotoIds.push(savedRecord.id);
          }
        }

        if (savedPhotoIds.length > 0) {
          updatedRefugos = updatedRefugos.map((ref, index) => {
            const photoId = savedPhotoIds[index % savedPhotoIds.length] || savedPhotoIds[0];
            return { ...ref, photoId, photoUrl: undefined };
          });
        }
      }

      const countedGarrafeiras = (activeSession.assets || []).reduce((sum, a) => {
        const code = getAssetCode(a.assetId, a.assetName);
        if (['899599', '188005', '863059'].includes(code) || a.assetName.toUpperCase().includes('GARRAFEIRA')) {
          return sum + ((a.rePhysicalQty !== undefined ? a.rePhysicalQty : a.physicalQty) || 0);
        }
        return sum;
      }, 0);
      const effectiveBoxesChecked = Math.max(1, Number(blitzBoxesChecked) || countedGarrafeiras || 10);

      const detailsText = isReconferindo 
        ? `Re-conferido com ${sessionPhotos.length} fotos salvas como prova. Blitz de Refugo (${effectiveBoxesChecked} cx vistoriadas, ${refugosTotal} un refugadas).` 
        : `Aguardando validação fiscal. Blitz de Refugo (${effectiveBoxesChecked} cx vistoriadas, ${refugosTotal} un refugadas).`;

      let finalDurationMs = activeSession.totalCountingDurationMs || 0;
      if (!activeSession.isSuspended && activeSession.lastTimerStart) {
        finalDurationMs += Date.now() - new Date(activeSession.lastTimerStart).getTime();
      }

      const wasReopenedFlow = Boolean(
        activeSession.reopened ||
        activeSession.reopeningRequested ||
        activeSession.pdfDownloaded ||
        activeSession.baixaConcluida ||
        activeSession.closedAt ||
        activeSession.surplusFlowStatus === 'BAIXADO'
      );

      const normalizedFinalAssets = ensureNormalizedSessionAssets(activeSession.assets, activeAssets);
      const finalizedSession: AuditSession = {
        ...activeSession,
        isBlitz: true,
        blitzBoxesChecked: effectiveBoxesChecked,
        blitzAvariasFound: refugosTotal,
        refugos: updatedRefugos,
        items: getMergedFinalItems(activeSession),
        assets: normalizedFinalAssets,
        status: nextStatus,
        conferenteId: (currentUser.role === 'conferente' || !activeSession.conferenteId) ? currentUser.id : activeSession.conferenteId,
        conferenteUsername: (currentUser.role === 'conferente' || !activeSession.conferenteUsername) ? currentUser.username : activeSession.conferenteUsername,
        checkerName: (currentUser.role === 'conferente' || !activeSession.checkerName) ? currentUser.name : activeSession.checkerName,
        reopened: wasReopenedFlow ? true : activeSession.reopened,
        reopenedAt: wasReopenedFlow ? (activeSession.reopenedAt || now) : activeSession.reopenedAt,
        reopenedBy: wasReopenedFlow ? (activeSession.reopenedBy || activeSession.reopeningRequestUser || currentUser.name) : activeSession.reopenedBy,
        reopeningRequested: false,
        pdfDownloaded: false,
        baixaConcluida: false,
        closedAt: undefined,
        surplusFlowStatus: undefined,
        surplusActionStatus: undefined,
        deficitActionStatus: undefined,
        endTime: now,
        lastTimerStart: undefined,
        totalCountingDurationMs: finalDurationMs,
        updatedAt: now,
        lastUpdatedBy: currentUser.name,
        history: [
          ...activeSession.history,
          {
            timestamp: now,
            action: actionText,
            user: currentUser.name,
            details: detailsText
          }
        ]
      };

      const finalAudits = audits.some(a => a.id === activeSession.id)
        ? audits.map(a => a.id === activeSession.id ? finalizedSession : a)
        : [finalizedSession, ...audits];

      let newAlert: FiscalAlert | null = null;
      let updatedAlerts = fiscalAlerts;
      if (onSaveAlerts && fiscalAlerts) {
        newAlert = {
          id: 'al_' + Date.now(),
          routeMap: activeSession.routeMap,
          plate: activeSession.plate,
          status: isReconferindo ? 'recontagem_finalizada' as const : 'conferido_fisico' as const,
          timestamp: now,
          read: false,
          title: isReconferindo ? 'Recontagem Finalizada (Blitz)' : 'Veículo Conferido (Blitz)',
          message: isReconferindo 
            ? `O conferente ${currentUser.name} finalizou a recontagem com blitz do mapa ${activeSession.routeMap} (${activeSession.plate}) com ${refugosTotal} un de refugo apontado.`
            : `O conferente ${currentUser.name} finalizou a conferência física com blitz do mapa ${activeSession.routeMap} (${activeSession.plate}) com ${refugosTotal} un de refugo apontado.`,
          targetRole: 'auxiliar_logistica'
        };
        updatedAlerts = [newAlert, ...fiscalAlerts];
      }

      const matchedUpdatedRoutes: ImportedRoute[] = [];
      let updatedRoutes = importedRoutes;
      const sessionDateNorm = String(activeSession.routeDate || activeSession.arrivalDate || activeSession.startTime || '').slice(0, 10);
      if (onSaveImportedRoutes && importedRoutes) {
        const targetMapCodes = (activeSession.unifiedMaps && activeSession.unifiedMaps.length > 0)
          ? activeSession.unifiedMaps.map(m => normalizeMapCode(m).toUpperCase())
          : activeSession.routeMap.split('+').map(m => normalizeMapCode(m).toUpperCase());
        const sessionMapNorm = normalizeMapCode(activeSession.routeMap).toUpperCase();

        updatedRoutes = importedRoutes.map(r => {
          const rNorm = normalizeMapCode(r.routeMap).toUpperCase();
          const rDateNorm = String(r.routeDate || '').slice(0, 10);
          const dateCompatible = !sessionDateNorm || !rDateNorm || rDateNorm === sessionDateNorm;
          const isMatched = dateCompatible && (rNorm === sessionMapNorm || targetMapCodes.includes(rNorm));
          if (isMatched) {
            const updatedRoute: ImportedRoute = { ...r, status: 'em_analise' as const, updatedAt: now };
            matchedUpdatedRoutes.push(updatedRoute);
            return updatedRoute;
          }
          return r;
        });
      }

      let firestoreOk = false;
      let serverOk = false;
      let firestoreBlocked = !isClientFirebaseActive();

      if (onSubmitAuditBundle) {
        const bundleRes = await onSubmitAuditBundle({
          audits: finalAudits,
          alerts: newAlert ? updatedAlerts : undefined,
          importedRoutes: importedRoutes ? updatedRoutes : undefined,
          targetAudit: finalizedSession,
          targetRoutes: matchedUpdatedRoutes,
          newAlert
        });
        firestoreOk = bundleRes.firestoreOk;
        serverOk = bundleRes.serverOk;
        firestoreBlocked = bundleRes.firestoreBlocked;
      } else {
        if (isClientFirebaseActive()) {
          const batchOps: Array<{ colName: string; item: any }> = [
            { colName: 'audits', item: finalizedSession }
          ];
          if (newAlert) batchOps.push({ colName: 'fiscalAlerts', item: newAlert });
          matchedUpdatedRoutes.forEach(r => batchOps.push({ colName: 'importedRoutes', item: r }));
          const syncRes = await saveTargetedBatchToFirestore(batchOps, 7000);
          firestoreOk = Boolean(syncRes?.syncedToServer);
        }
        onSaveAudits(finalAudits);
        if (onSaveAlerts && newAlert) onSaveAlerts(updatedAlerts);
        if (onSaveImportedRoutes && importedRoutes) onSaveImportedRoutes(updatedRoutes);
        serverOk = firestoreOk;
      }

      setShowBlitzModal(false);
      setIsFinishingAudit(false);

      if (!firestoreOk && !serverOk) {
        alert(`Atenção: não foi possível confirmar o envio da rota ${activeSession.routeMap} para o servidor nem para a nuvem.\n\nA conferência ficou salva localmente na fila automática e continua aberta na tela. Assim que o sinal estabilizar, toque em finalizar novamente ou avise o Fiscal.`);
        return;
      }

      const goalDateStr = getAuditWorkDate(finalizedSession) || getLocalDateStr();
      const goalSummary = !finalizedSession.isPernoite
        ? getLastNonPernoiteVehicleGoalSummary({
            dateStr: goalDateStr,
            userObj: currentUser,
            audits: finalAudits,
            importedRoutes: updatedRoutes || [],
            blitzEntries
          })
        : null;

      if (goalSummary && goalSummary.isLastNonPernoiteCompleted) {
        setLigaLastVehicleModal(goalSummary);
      } else if (firestoreOk) {
        alert(`Conferência e Blitz finalizadas com sucesso! (${refugosTotal} un de refugo apontadas). Rota ${activeSession.routeMap} enviada imediatamente para conciliação fiscal.`);
      } else {
        alert(`Conferência e Blitz da rota ${activeSession.routeMap} salvas em contingência local (${firestoreBlocked ? 'nuvem bloqueada por permissão' : 'nuvem indisponível no momento'}).\n\nSe o Fiscal estiver em outro aparelho/rede, confirme o recebimento na tela Fiscal antes de liberar o veículo.`);
      }

      setRefugoPhotos([]);
      localStorage.removeItem('conferente_active_session_id');
      setActiveSession(null);
    } finally {
      setIsFinishingAudit(false);
    }
  };

  // Action: Complete physical conference & save
  const handleFinishPhysicalAudit = async () => {
    if (!activeSession || isFinishingAudit) return;
    if (debouncedAuditSaveTimerRef.current) {
      clearTimeout(debouncedAuditSaveTimerRef.current);
      debouncedAuditSaveTimerRef.current = null;
    }
    pendingAuditSessionRef.current = null;
    const latestAudit = audits.find(a => a.id === activeSession.id);
    if (latestAudit && (latestAudit.status === 'finalizado_ok' || latestAudit.status === 'finalizado_divergente') && !latestAudit.reopened && !latestAudit.reopeningRequested) {
      alert(`O mapa ${latestAudit.routeMap} já foi finalizado pela conciliação fiscal. Esta tela será fechada para evitar alteração indevida.`);
      localStorage.removeItem('conferente_active_session_id');
      setActiveSession(null);
      return;
    }

    const sessionHasRegisteredCollab = isRegisteredCollabId(activeSession.driverId) || isRegisteredCollabId(activeSession.helperId);
    if (!sessionHasRegisteredCollab) {
      alert('BLOQUEIO DE CONFERÊNCIA: É obrigatório vincular pelo menos um Motorista OU um Ajudante cadastrado na plataforma antes de finalizar a conferência.');
      document.getElementById('collab_required_banner')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    // Strict Blitz de Refugo enforcement:
    // 1. Mandatory refugo pointing whenever Blitz is on the map
    // 2. Minimum 10 minutes elapsed after starting the conference before forwarding to analysis
    if (isActiveSessionBlitz) {
      const refugosTotal = (activeSession.refugos || []).reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
      if (refugosTotal <= 0) {
        alert('BLITZ DE REFUGO OBRIGATÓRIA: Este mapa possui Blitz de Refugo ativa. Realize o apontamento de pelo menos 1 refugo/avaria na seção "Refugo & Avarias de Ativos de Giro" antes de encaminhar para análise.');
        document.getElementById('section_refugos_ag')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      const elapsedMs = getSessionElapsedMs(activeSession);
      if (elapsedMs < BLITZ_MIN_DURATION_MS) {
        const remainingSec = Math.ceil((BLITZ_MIN_DURATION_MS - elapsedMs) / 1000);
        const mins = Math.floor(remainingSec / 60).toString().padStart(2, '0');
        const secs = (remainingSec % 60).toString().padStart(2, '0');
        alert(`BLOQUEIO DE TEMPO DA BLITZ DE REFUGO: Os veículos sorteados na Blitz permanecem travados por 10 minutos completos de conferência ativa antes de encaminhar para análise.\n\nTempo restante: ${mins}:${secs}`);
        return;
      }

      if (activeSession.blitzBoxesChecked === undefined) {
        const countedGarrafeiras = (activeSession.assets || []).reduce((sum, a) => {
          const code = getAssetCode(a.assetId, a.assetName);
          if (['899599', '188005', '863059'].includes(code) || a.assetName.toUpperCase().includes('GARRAFEIRA')) {
            return sum + ((a.rePhysicalQty !== undefined ? a.rePhysicalQty : a.physicalQty) || 0);
          }
          return sum;
        }, 0);
        setBlitzBoxesChecked(countedGarrafeiras > 0 ? countedGarrafeiras : 10);
        setBlitzAvariasFound(refugosTotal);
        setShowBlitzModal(true);
        return;
      }
    }

    const isReconferindo = activeSession.status === 'reconferencia';

    // If reconferência, photo is OBLIGATORY as proof for driver vales / confrontation
    if (isReconferindo && sessionPhotos.length === 0) {
      alert('ERRO: Como esta é uma Reconferência por divergências apontadas pelo Fiscal, é OBRIGATÓRIO anexar foto(s) de evidência física (ativos de giro ou produtos) como prova documental antes de finalizar.');
      return;
    }

    setIsFinishingAudit(true);
    try {
      const now = new Date().toISOString();
      const nextStatus = isReconferindo ? 'recontagem_finalizada' : 'conferido_fisico';
      const actionText = isReconferindo ? 'Reconferência Física Finalizada' : 'Conferência Física Finalizada';

      let finalDurationMs = activeSession.totalCountingDurationMs || 0;
      if (!activeSession.isSuspended && activeSession.lastTimerStart) {
        finalDurationMs += Date.now() - new Date(activeSession.lastTimerStart).getTime();
      }

      // Auto-associate any captured refugoPhotos to the refugos in the session
      let updatedRefugos = [...(activeSession.refugos || [])];
      if (refugoPhotos.length > 0 && updatedRefugos.length > 0) {
        const savedPhotoIds: string[] = [];
        for (let pIdx = 0; pIdx < refugoPhotos.length; pIdx++) {
          const photo = refugoPhotos[pIdx];
          const savedRecord = await savePhotoRecordToDb(
            photo,
            `ref_batch_${Date.now()}_${pIdx}`,
            `Refugo e Avarias (${updatedRefugos.length} itens)`,
            'refugo'
          );
          if (savedRecord) {
            savedPhotoIds.push(savedRecord.id);
          }
        }

        if (savedPhotoIds.length > 0) {
          updatedRefugos = updatedRefugos.map((ref, index) => {
            const photoId = savedPhotoIds[index % savedPhotoIds.length] || savedPhotoIds[0];
            return { ...ref, photoId, photoUrl: undefined };
          });
        }
      }

      const refugosTotal = updatedRefugos.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
      const detailsText = isReconferindo 
        ? `Re-conferido com ${sessionPhotos.length} fotos salvas como prova.${isActiveSessionBlitz ? ` Blitz de Refugo (${refugosTotal} un refugadas).` : ''}` 
        : isActiveSessionBlitz
          ? `Aguardando validação fiscal. Blitz de Refugo (${refugosTotal} un refugadas).`
          : 'Aguardando validação fiscal';

      const wasReopenedFlow = Boolean(
        activeSession.reopened ||
        activeSession.reopeningRequested ||
        activeSession.pdfDownloaded ||
        activeSession.baixaConcluida ||
        activeSession.closedAt ||
        activeSession.surplusFlowStatus === 'BAIXADO'
      );

      const normalizedFinalAssets = ensureNormalizedSessionAssets(activeSession.assets, activeAssets);
      const updatedSession: AuditSession = {
        ...activeSession,
        isBlitz: isActiveSessionBlitz ? true : activeSession.isBlitz,
        blitzAvariasFound: isActiveSessionBlitz ? refugosTotal : activeSession.blitzAvariasFound,
        items: getMergedFinalItems(activeSession),
        assets: normalizedFinalAssets,
        status: nextStatus,
        conferenteId: (currentUser.role === 'conferente' || !activeSession.conferenteId) ? currentUser.id : activeSession.conferenteId,
        conferenteUsername: (currentUser.role === 'conferente' || !activeSession.conferenteUsername) ? currentUser.username : activeSession.conferenteUsername,
        checkerName: (currentUser.role === 'conferente' || !activeSession.checkerName) ? currentUser.name : activeSession.checkerName,
        reopened: wasReopenedFlow ? true : activeSession.reopened,
        reopenedAt: wasReopenedFlow ? (activeSession.reopenedAt || now) : activeSession.reopenedAt,
        reopenedBy: wasReopenedFlow ? (activeSession.reopenedBy || activeSession.reopeningRequestUser || currentUser.name) : activeSession.reopenedBy,
        reopeningRequested: false,
        pdfDownloaded: false,
        baixaConcluida: false,
        closedAt: undefined,
        surplusFlowStatus: undefined,
        surplusActionStatus: undefined,
        deficitActionStatus: undefined,
        endTime: now,
        lastTimerStart: undefined,
        totalCountingDurationMs: finalDurationMs,
        refugos: updatedRefugos,
        updatedAt: now,
        lastUpdatedBy: currentUser.name,
        history: [
          ...activeSession.history,
          {
            timestamp: now,
            action: actionText,
            user: currentUser.name,
            details: detailsText
          }
        ]
      };

      const updatedAudits = audits.some(a => a.id === activeSession.id)
        ? audits.map(a => a.id === activeSession.id ? updatedSession : a)
        : [updatedSession, ...audits];

      let newAlert: FiscalAlert | null = null;
      let updatedAlerts = fiscalAlerts;
      if (onSaveAlerts && fiscalAlerts) {
        newAlert = {
          id: 'al_' + Date.now(),
          routeMap: activeSession.routeMap,
          plate: activeSession.plate,
          status: isReconferindo ? 'recontagem_finalizada' as const : 'conferido_fisico' as const,
          timestamp: now,
          read: false,
          title: isReconferindo ? 'Recontagem Finalizada' : 'Veículo Conferido',
          message: isReconferindo 
            ? `O conferente ${currentUser.name} finalizou a recontagem do mapa ${activeSession.routeMap} (${activeSession.plate}).`
            : `O conferente ${currentUser.name} finalizou a conferência física do mapa ${activeSession.routeMap} (${activeSession.plate}).`,
          targetRole: 'auxiliar_logistica'
        };
        updatedAlerts = [newAlert, ...fiscalAlerts];
      }

      // Transition matching ImportedRoute to em_analise (filtered by normalized date to avoid touching historical maps)
      const matchedUpdatedRoutes: ImportedRoute[] = [];
      let updatedRoutes = importedRoutes;
      const sessionDateNorm = String(activeSession.routeDate || activeSession.arrivalDate || activeSession.startTime || '').slice(0, 10);
      if (onSaveImportedRoutes && importedRoutes) {
        const targetMapCodes = (activeSession.unifiedMaps && activeSession.unifiedMaps.length > 0)
          ? activeSession.unifiedMaps.map(m => normalizeMapCode(m).toUpperCase())
          : activeSession.routeMap.split('+').map(m => normalizeMapCode(m).toUpperCase());
        const sessionMapNormInner = normalizeMapCode(activeSession.routeMap).toUpperCase();

        updatedRoutes = importedRoutes.map(r => {
          const rNorm = normalizeMapCode(r.routeMap).toUpperCase();
          const rDateNorm = String(r.routeDate || '').slice(0, 10);
          const dateCompatible = !sessionDateNorm || !rDateNorm || rDateNorm === sessionDateNorm;
          const isMatched = dateCompatible && (rNorm === sessionMapNormInner || targetMapCodes.includes(rNorm));
          if (isMatched) {
            const updatedRoute: ImportedRoute = { ...r, status: 'em_analise' as const, updatedAt: now };
            matchedUpdatedRoutes.push(updatedRoute);
            return updatedRoute;
          }
          return r;
        });
      }

      let firestoreOk = false;
      let serverOk = false;
      let firestoreBlocked = !isClientFirebaseActive();

      if (onSubmitAuditBundle) {
        const bundleRes = await onSubmitAuditBundle({
          audits: updatedAudits,
          alerts: newAlert ? updatedAlerts : undefined,
          importedRoutes: importedRoutes ? updatedRoutes : undefined,
          targetAudit: updatedSession,
          targetRoutes: matchedUpdatedRoutes,
          newAlert
        });
        firestoreOk = bundleRes.firestoreOk;
        serverOk = bundleRes.serverOk;
        firestoreBlocked = bundleRes.firestoreBlocked;
      } else {
        if (isClientFirebaseActive()) {
          try {
            const batchOps: Array<{ colName: string; item: any }> = [
              { colName: 'audits', item: updatedSession }
            ];
            if (newAlert) batchOps.push({ colName: 'fiscalAlerts', item: newAlert });
            matchedUpdatedRoutes.forEach(r => batchOps.push({ colName: 'importedRoutes', item: r }));
            const syncRes = await saveTargetedBatchToFirestore(batchOps, 7000);
            firestoreOk = Boolean(syncRes?.syncedToServer);
          } catch (fsErr) {
            console.warn('[Conferente] Aviso ao sincronizar conferência com o Firestore:', fsErr);
            firestoreOk = false;
          }
        }
        onSaveAudits(updatedAudits);
        if (onSaveAlerts && newAlert) onSaveAlerts(updatedAlerts);
        if (onSaveImportedRoutes && importedRoutes) onSaveImportedRoutes(updatedRoutes);
        serverOk = firestoreOk;
      }

      setIsFinishingAudit(false);

      if (!firestoreOk && !serverOk) {
        alert(`Atenção: não foi possível confirmar o envio da rota ${activeSession.routeMap} para o servidor nem para a nuvem.\n\nA conferência ficou salva localmente na fila automática e continua aberta na tela. Assim que o sinal estabilizar, toque em finalizar novamente ou avise o Fiscal.`);
        return;
      }

      const goalDateStr = getAuditWorkDate(updatedSession) || getLocalDateStr();
      const goalSummary = !updatedSession.isPernoite
        ? getLastNonPernoiteVehicleGoalSummary({
            dateStr: goalDateStr,
            userObj: currentUser,
            audits: updatedAudits,
            importedRoutes: updatedRoutes || [],
            blitzEntries
          })
        : null;

      if (goalSummary && goalSummary.isLastNonPernoiteCompleted) {
        setLigaLastVehicleModal(goalSummary);
      } else if (firestoreOk) {
        alert(`${actionText} com sucesso! Enviado imediatamente para conciliação do Auxiliar de Armazém/Logística.`);
      } else {
        alert(`${actionText} salva em contingência local (${firestoreBlocked ? 'nuvem bloqueada por permissão' : 'nuvem indisponível no momento'}).\n\nSe o Fiscal estiver em outro aparelho/rede, confirme o recebimento na tela Fiscal antes de liberar o veículo.`);
      }

      setRefugoPhotos([]);
      localStorage.removeItem('conferente_active_session_id');
      setActiveSession(null);
    } finally {
      setIsFinishingAudit(false);
    }
  };

  // Webcam stream handlers
  const startWebcam = async (target: 'pa' | 'ag' | 'refugo' | 'troca_reposicao', codeForExchange?: string) => {
    setErrorMsg('');
    if (target === 'refugo') {
      setWebcamTarget('refugo');
      setWebcamTargetRefugo(true);
    } else if (target === 'troca_reposicao') {
      setWebcamTarget('troca_reposicao');
      setWebcamTargetRefugo(false);
      if (codeForExchange) {
        setExchangeSelectedCode(codeForExchange);
      }
    } else {
      setWebcamTarget(target);
      setWebcamTargetRefugo(false);
    }
    setIsWebcamSimulated(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { facingMode: 'environment', width: 640, height: 480 } 
      });
      setWebcamStream(stream);
      setShowWebcam(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 150);
    } catch (err) {
      console.warn('Failed to open native webcam, initiating fallback simulator:', err);
      // Fallback Simulator activated
      setIsWebcamSimulated(true);
      setShowWebcam(true);
    }
  };

  const stopWebcamStream = () => {
    if (webcamStream) {
      webcamStream.getTracks().forEach(track => track.stop());
      setWebcamStream(null);
    }
    setShowWebcam(false);
    setWebcamTarget(null);
    setWebcamTargetRefugo(false);
  };

  const handleCaptureSnapshot = () => {
    if (!activeSession) return;
    
    // Choose item details based on target
    let currentTargetItem = '';
    let currentTargetComment = '';
    let photoItemTargetType: 'produto' | 'ativo' | 'refugo' | 'troca_reposicao' = 'produto';

    if (webcamTarget === 'pa') {
      currentTargetItem = paSelectedCode;
      currentTargetComment = paComment || 'Evidência de Produto Acabado (PA)';
      photoItemTargetType = 'produto';
    } else if (webcamTarget === 'ag') {
      currentTargetItem = agSelectedId;
      currentTargetComment = agComment || 'Evidência de Ativo de Giro (AG)';
      photoItemTargetType = 'ativo';
    } else if (webcamTarget === 'refugo') {
      currentTargetItem = refugoAssetId;
      currentTargetComment = `Refugo de Ativo: ${refugoReason}`;
      photoItemTargetType = 'refugo';
    } else if (webcamTarget === 'troca_reposicao') {
      currentTargetItem = exchangeSelectedCode;
      const matchedEx = activeSession.exchanges?.find(e => e.productCode === exchangeSelectedCode);
      const desc = matchedEx ? matchedEx.productDescription : 'Troca/Reposição';
      const typeLabel = matchedEx ? matchedEx.type : 'TROCA/REPOSIÇÃO';
      currentTargetComment = `Foto de ${typeLabel}: ${desc}`;
      photoItemTargetType = 'troca_reposicao';
    }

    if (isWebcamSimulated) {
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 360;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        // Draw background simulated warehouse
        if (webcamTargetRefugo) {
          ctx.fillStyle = '#ef4444';
        } else if (photoItemTargetType === 'troca_reposicao') {
          ctx.fillStyle = '#581c87'; // dark purple
        } else {
          ctx.fillStyle = photoItemTargetType === 'produto' ? '#111827' : '#0f172a';
        }
        ctx.fillRect(0, 0, 480, 360);
        
        // Draw some mock pallets/boxes
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        
        if (webcamTargetRefugo) {
          // Draw simulated broken glass/boxes
          ctx.fillStyle = '#fecaca';
          ctx.fillRect(100, 100, 280, 160);
          ctx.fillStyle = '#dc2626';
          ctx.font = 'bold 14px sans-serif';
          ctx.fillText("SIMULAÇÃO REFUGO / AVARIA", 130, 160);
          ctx.font = '11px sans-serif';
          ctx.fillText(`MOTIVO: DIVERSOS / EM LOTE`, 130, 190);
          ctx.fillText(`ATIVO: MULTIPLOS RETORNOS`, 130, 210);
        } else if (photoItemTargetType === 'troca_reposicao') {
          // Draw simulated exchange items
          ctx.fillStyle = '#6b21a8'; // purple
          ctx.fillRect(100, 100, 280, 160);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 13px sans-serif';
          ctx.fillText("SIMULAÇÃO TROCA / REPOSIÇÃO PA", 115, 150);
          ctx.font = '10px sans-serif';
          const matchedEx = activeSession.exchanges?.find(e => e.productCode === exchangeSelectedCode);
          ctx.fillText(`PRODUTO: ${matchedEx ? matchedEx.productDescription : exchangeSelectedCode}`, 115, 180);
          ctx.fillText(`TIPO: ${matchedEx ? matchedEx.type : 'N/A'} • QTD: ${matchedEx ? matchedEx.qty : 0}`, 115, 200);
        } else {
          ctx.fillStyle = photoItemTargetType === 'produto' ? '#f59e0b' : '#3b82f6';
          for (let i = 0; i < 4; i++) {
            ctx.fillRect(60 + i * 95, 100, 80, 110);
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1;
            ctx.strokeRect(60 + i * 95, 100, 80, 110);
            
            // Draw "AMBEV" text on simulated boxes
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 11px sans-serif';
            ctx.fillText("AMBEV", 82 + i * 95, 150);
            ctx.font = '8px sans-serif';
            ctx.fillText(photoItemTargetType === 'produto' ? 'PA-PRODUTO' : 'AG-ATIVO', 75 + i * 95, 170);
            
            ctx.fillStyle = photoItemTargetType === 'produto' ? '#f59e0b' : '#3b82f6';
          }
        }
        
        // Draw simulated webcam overlays
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2;
        ctx.strokeRect(15, 15, 450, 330);
        
        // Watermark overlay
        ctx.fillStyle = 'rgba(15, 53, 169, 0.8)';
        ctx.fillRect(0, 310, 480, 50);
        
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 9px monospace';
        let titleLabel = `SIMULADOR CÂMERA INTELIGENTE AMBEV - ${photoItemTargetType.toUpperCase()}`;
        if (webcamTargetRefugo) {
          titleLabel = "SIMULADOR REFUGOS AMBEV";
        } else if (photoItemTargetType === 'troca_reposicao') {
          titleLabel = "SIMULADOR TROCA E REPOSIÇÃO PA AMBEV";
        }
        ctx.fillText(titleLabel, 10, 325);
        ctx.font = '7.5px sans-serif';
        ctx.fillText(`MAPA: ${activeSession.routeMap} • PLACA: ${activeSession.plate} • CONFERENTE: ${currentUser.name}`, 10, 337);
        ctx.fillText(`DATA AUTOMÁTICA: ${new Date().toLocaleString()}`, 10, 347);
        
        const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        
        if (webcamTargetRefugo) {
          setRefugoPhotos(prev => [...prev, dataUrl]);
          stopWebcamStream();
          alert('Foto do refugo gerada com sucesso pelo simulador!');
          return;
        }

        savePhotoRecordToDb(dataUrl, currentTargetItem, currentTargetComment, photoItemTargetType);
        
        // Clear inputs after capture
        if (webcamTarget === 'pa') {
          setPaComment('');
        } else {
          setAgComment('');
        }
        stopWebcamStream();
        alert('Foto evidência gerada com sucesso pelo simulador!');
        return;
      }
    }

    if (!videoRef.current) return;
    
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    
    if (ctx) {
      // Draw video frame
      ctx.drawImage(videoRef.current, 0, 0, 480, 360);
      
      // Draw brand and timestamp watermark (ensures legal and audit legitimacy)
      let watermarkBg = 'rgba(15, 53, 169, 0.75)';
      let titleLabel = `PAU BRASIL AMBEV - PROVA FÍSICA RETORNO`;
      if (webcamTargetRefugo) {
        watermarkBg = 'rgba(220, 38, 38, 0.85)';
        titleLabel = "REFUGO REGISTRADO - CÂMERA AMBEV";
      } else if (photoItemTargetType === 'troca_reposicao') {
        watermarkBg = 'rgba(107, 33, 168, 0.85)'; // purple
        titleLabel = "TROCA / REPOSIÇÃO REGISTRADA - CÂMERA AMBEV";
      }
      ctx.fillStyle = watermarkBg;
      ctx.fillRect(0, 325, 480, 35);
      
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(titleLabel, 10, 338);
      ctx.font = '8px sans-serif';
      ctx.fillText(`Mapa: ${activeSession.routeMap} • Placa: ${activeSession.plate} • Data: ${new Date().toLocaleString()}`, 10, 348);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.65); // high compression, keeps payload ~15KB
      
      if (webcamTargetRefugo) {
        setRefugoPhotos(prev => [...prev, dataUrl]);
        stopWebcamStream();
        alert('Foto do refugo capturada com sucesso pela câmera!');
        return;
      }

      savePhotoRecordToDb(dataUrl, currentTargetItem, currentTargetComment, photoItemTargetType);
      
      if (webcamTarget === 'pa') {
        setPaComment('');
      } else {
        setAgComment('');
      }
      stopWebcamStream();
    }
  };

  const [errorMsg, setErrorMsg] = useState('');

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, target: 'pa' | 'ag' | 'troca_reposicao') => {
    const files = e.target.files;
    if (!files || !activeSession) return;

    let currentTargetItem = '';
    let currentTargetComment = '';
    let photoItemTargetType: 'produto' | 'ativo' | 'troca_reposicao' = 'produto';

    if (target === 'pa') {
      currentTargetItem = paSelectedCode;
      currentTargetComment = paComment || 'Evidência de Produto Acabado (PA)';
      photoItemTargetType = 'produto';
    } else if (target === 'ag') {
      currentTargetItem = agSelectedId;
      currentTargetComment = agComment || 'Evidência de Ativo de Giro (AG)';
      photoItemTargetType = 'ativo';
    } else {
      currentTargetItem = 'TROCAS_REUNIDAS';
      currentTargetComment = 'Evidência Fotográfica das Trocas Reunidas';
      photoItemTargetType = 'troca_reposicao';
    }

    (Array.from(files) as File[]).forEach((file) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = 480;
          canvas.height = 360;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, 480, 360);
            
            // Draw watermark
            let watermarkBg = 'rgba(15, 53, 169, 0.75)';
            let titleLabel = `PAU BRASIL AMBEV - PROVA REGISTRADA`;
            if (photoItemTargetType === 'troca_reposicao') {
              watermarkBg = 'rgba(107, 33, 168, 0.85)';
              titleLabel = "TROCA / REPOSIÇÃO REGISTRADA - CÂMERA AMBEV";
            }
            ctx.fillStyle = watermarkBg;
            ctx.fillRect(0, 325, 480, 35);
            
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 9px monospace';
            ctx.fillText(titleLabel, 10, 338);
            ctx.font = '8px sans-serif';
            ctx.fillText(`Mapa: ${activeSession.routeMap} • Placa: ${activeSession.plate} • Data: ${new Date().toLocaleString()}`, 10, 348);
            
            const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
            savePhotoRecordToDb(dataUrl, currentTargetItem, currentTargetComment, photoItemTargetType);
          }
        };
        img.src = event.target?.result as string;
      };
      reader.readAsDataURL(file);
    });

    if (target === 'pa') {
      setPaComment('');
    } else if (target === 'ag') {
      setAgComment('');
    }
    
    alert(`Enviando ${files.length} foto(s) de evidência...`);
  };

  const savePhotoRecordToDb = async (base64Photo: string, itemCode: string, comment: string, photoType: 'produto' | 'ativo' | 'refugo' | 'troca_reposicao'): Promise<PhotoRecord | null> => {
    if (!activeSession) return null;
    
    const matchedDriver = drivers.find(d => d.id === activeSession.driverId);
    const dName = matchedDriver ? matchedDriver.name : activeSession.driverId;

    try {
      const saved = await ImageDB.savePhoto({
        auditId: activeSession.id,
        itemCode: itemCode,
        itemName: comment || (photoType === 'produto' ? 'Evidência fotográfica de Produto Acabado (PA).' : 'Evidência fotográfica de Ativo de Giro (AG).'),
        photoUrl: base64Photo,
        conferenteId: currentUser.id,
        driverId: activeSession.driverId,
        driverName: dName,
        type: photoType
      });
      
      // Reload photos list
      loadSessionPhotos(activeSession.id);
      return saved;
    } catch (e) {
      alert('Erro ao salvar foto de evidência no banco de dados local. Limite atingido.');
      return null;
    }
  };

  const handleDeletePhoto = async (photoId: string) => {
    if (!activeSession) return;
    requestConfirm(
      "Excluir Imagem",
      "Deseja excluir esta imagem de prova?",
      async () => {
        await ImageDB.deletePhoto(photoId);
        loadSessionPhotos(activeSession.id);
      }
    );
  };

  // Return Forecast Scheduler submit handler
  const handleAddForecast = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fcPlate || !fcDriver || !fcRoute || !fcEta) {
      alert('Por favor, informe todos os campos da previsão.');
      return;
    }

    const newFc: ReturnForecast = {
      id: 'fc_' + Date.now(),
      plate: fcPlate.trim().toUpperCase(),
      driverName: fcDriver.trim().toUpperCase(),
      helperName: fcHelper ? fcHelper.trim().toUpperCase() : undefined,
      routeMap: fcRoute.trim().toUpperCase(),
      eta: fcEta,
      status: 'em_rota',
      tripStatus: fcTripStatus,
      updatedAt: new Date().toISOString()
    };

    onSaveForecasts([newFc, ...returnForecasts]);
    setFcPlate('');
    setFcDriver('');
    setFcHelper('');
    setFcRoute('');
    setFcEta('');
    setFcTripStatus('retornam');
    setShowForecastForm(false);
    alert('Nova previsão de retorno cadastrada para monitoramento!');
  };

  const handleUpdateForecastStatus = (id: string, nextStatus: 'em_rota' | 'chegando' | 'no_patio') => {
    const updated = returnForecasts.map(f => {
      if (f.id === id) {
        return { ...f, status: nextStatus, updatedAt: new Date().toISOString() };
      }
      return f;
    });
    onSaveForecasts(updated);
  };

  const handleRemoveForecast = (id: string) => {
    requestConfirm(
      "Remover Previsão",
      "Remover esta previsão de chegada do painel?",
      () => {
        onSaveForecasts(returnForecasts.filter(f => f.id !== id));
      }
    );
  };

  const handleMarkAlertAsRead = (alertId: string) => {
    const updated = fiscalAlerts.map(a => a.id === alertId ? { ...a, read: true } : a);
    onSaveAlerts(updated);
  };

  const handleClearAllAlerts = () => {
    onSaveAlerts([]);
  };

  // Helper to determine if a route is closed based on audits
  const isRouteClosedInAudits = (routeMap: string, routeDate?: string) => {
    const norm = normalizeMapCode(routeMap).toUpperCase();
    const upper = routeMap.trim().toUpperCase();
    return audits.some(a => {
      const aNorm = normalizeMapCode(a.routeMap).toUpperCase();
      const aUpper = a.routeMap.trim().toUpperCase();
      const isMatch = aNorm === norm || aUpper === upper ||
        (a.unifiedMaps && a.unifiedMaps.some(m => normalizeMapCode(m).toUpperCase() === norm || m.trim().toUpperCase() === upper));
      if (!isMatch) return false;

      if (routeDate) {
        const routeDateNorm = String(routeDate).slice(0, 10);
        const rawADate = a.arrivalDate || a.routeDate || a.endTime || a.startTime || '';
        const aDateNorm = String(rawADate).slice(0, 10);
        if (routeDateNorm && (!aDateNorm || aDateNorm !== routeDateNorm)) return false;
      }

      const isFinished = a.status === 'finalizado_ok' || a.status === 'finalizado_divergente' || (a.status as string) === 'fechado' || (a as any).pdfDownloaded === true || (a as any).surplusFlowStatus === 'BAIXADO';
      return isFinished && !a.reopeningRequested;
    });
  };

  // List of all open/pending routes including those requested for reopening
  const openRoutesList = useMemo(() => {
    const list: Array<{
      id: string;
      routeMap: string;
      plate: string;
      driverId?: string;
      driverName?: string;
      helperName?: string;
      status: string;
      isBlitz?: boolean;
      reopeningRequested?: boolean;
      audit?: AuditSession;
      descarregamentoStatus?: string;
      isPernoite?: boolean;
      dock?: string;
      empilhadorName?: string;
      unloadingTime?: string;
    }> = [];

    const processedMaps = new Set<string>();

    // Pre-index audits and importedRoutes by map code to avoid O(M*N) scans
    const auditsByMapKey = new Map<string, AuditSession[]>();
    const addAuditToIndex = (key: string, a: AuditSession) => {
      if (!key) return;
      const arr = auditsByMapKey.get(key);
      if (arr) {
        if (!arr.includes(a)) arr.push(a);
      } else {
        auditsByMapKey.set(key, [a]);
      }
    };
    (audits || []).forEach(a => {
      if (!a) return;
      addAuditToIndex((a.routeMap || '').trim().toUpperCase(), a);
      addAuditToIndex(normalizeMapCode(a.routeMap || '').toUpperCase(), a);
      if (a.unifiedMaps) {
        a.unifiedMaps.forEach(m => {
          addAuditToIndex((m || '').trim().toUpperCase(), a);
          addAuditToIndex(normalizeMapCode(m || '').toUpperCase(), a);
        });
      }
    });

    const importedByMapUpper = new Map<string, ImportedRoute>();
    (importedRoutes || []).forEach(r => {
      if (!r) return;
      const key = (r.routeMap || '').toUpperCase();
      if (key && !importedByMapUpper.has(key)) {
        importedByMapUpper.set(key, r);
      }
    });

    // 1. Process imported routes
    (importedRoutes || []).forEach(route => {
      if (!route) return;
      const routeMapUpper = (route.routeMap || '').trim().toUpperCase();
      const routeMapNorm = normalizeMapCode(route.routeMap || '').toUpperCase();

      const normMatches = auditsByMapKey.get(routeMapNorm);
      const upperMatches = routeMapUpper !== routeMapNorm ? auditsByMapKey.get(routeMapUpper) : undefined;
      const candidateAudits = normMatches && upperMatches
        ? [...normMatches, ...upperMatches.filter(a => !normMatches.includes(a))]
        : (normMatches || upperMatches || []);
      let matchingAudit: AuditSession | undefined;
      let isClosedInAuditsFlag = false;

      for (let i = 0; i < candidateAudits.length; i++) {
        const a = candidateAudits[i];
        if (route.routeDate) {
          const routeDateNorm = String(route.routeDate).slice(0, 10);
          const rawADate = a.arrivalDate || a.routeDate || a.endTime || a.startTime || '';
          const aDateNorm = String(rawADate).slice(0, 10);
          if (routeDateNorm && (!aDateNorm || aDateNorm !== routeDateNorm)) continue;
        }
        if (!matchingAudit) matchingAudit = a;
        const isFinished = a.status === 'finalizado_ok' || a.status === 'finalizado_divergente' || (a.status as string) === 'fechado' || (a as any).pdfDownloaded === true || (a as any).surplusFlowStatus === 'BAIXADO';
        if (isFinished && !a.reopeningRequested) {
          isClosedInAuditsFlag = true;
        }
      }

      const isFinalizedInAudit = matchingAudit && (
        matchingAudit.status === 'finalizado_ok' || 
        matchingAudit.status === 'finalizado_divergente' || 
        (matchingAudit.status as string) === 'fechado' ||
        (matchingAudit as any).pdfDownloaded === true || 
        (matchingAudit as any).surplusFlowStatus === 'BAIXADO'
      );
      const isReopeningReq = matchingAudit?.reopeningRequested === true;
      const isReconRequested = matchingAudit?.status === 'reconferencia';
      const isSubmittedToFiscal = matchingAudit && (matchingAudit.status === 'conferido_fisico' || matchingAudit.status === 'recontagem_finalizada');
      const isClosed = (isClosedInAuditsFlag || (route.status as string) === 'fechado' || isFinalizedInAudit) && !isReopeningReq && !isReconRequested;

      // Only include routes that are truly open/pending for physical count (or explicitly requested for recount!)
      if ((!isClosed && !isSubmittedToFiscal && (route.status as string) !== 'em_analise') || isReopeningReq || isReconRequested) {
        processedMaps.add(routeMapUpper);
        processedMaps.add(routeMapNorm);
        
        let effectiveStatus: string = route.status || 'pendente';
        if (isReopeningReq) {
          effectiveStatus = 'solicitado_reabertura';
        } else if (matchingAudit?.status === 'reconferencia') {
          effectiveStatus = 'reconferir';
        } else if (matchingAudit?.status === 'em_aberto') {
          effectiveStatus = 'conferindo';
        }

        // Status de descarregamento estritamente condicionado ao registro do empilhador
        const isDesc = route.descarregamentoStatus === 'DESCARREGADO' || 
          (route.unloadingEndTime && route.unloadingEndTime.trim().length > 0) ||
          matchingAudit?.descarregamentoStatus === 'DESCARREGADO' ||
          (matchingAudit?.unloadingEndTime && matchingAudit.unloadingEndTime.trim().length > 0);
        
        const isEmDesc = !isDesc && (
          route.descarregamentoStatus === 'EM_DESCARGA' ||
          (route.unloadingStartTime && route.unloadingStartTime.trim().length > 0) ||
          matchingAudit?.descarregamentoStatus === 'EM_DESCARGA' ||
          (matchingAudit?.unloadingStartTime && matchingAudit.unloadingStartTime.trim().length > 0)
        );

        const descStatus = isDesc ? 'DESCARREGADO' : isEmDesc ? 'EM_DESCARGA' : 'AGUARDANDO_DESCARGA';
        const isPernoite = route.isPernoite || matchingAudit?.isPernoite || false;
        const dock = route.dock || matchingAudit?.dock;
        const empName = route.empilhadorName || matchingAudit?.empilhadorName;
        const unTime = route.unloadingEndTime || matchingAudit?.unloadingEndTime || route.unloadingStartTime || matchingAudit?.unloadingStartTime;

        const effectiveDriverId = route.driverId || matchingAudit?.driverId || '';
        const effectiveDriverName = (route as any).driverName || (effectiveDriverId ? getDriverName(effectiveDriverId) : undefined);
        const effectiveHelperName = (route as any).helperName || (matchingAudit as any)?.helperName;

        list.push({
          id: route.id,
          routeMap: route.routeMap,
          plate: route.plate,
          driverId: effectiveDriverId,
          driverName: effectiveDriverName,
          helperName: effectiveHelperName,
          status: effectiveStatus,
          isBlitz: !!route.isBlitz && !isPernoite,
          reopeningRequested: isReopeningReq,
          audit: matchingAudit,
          descarregamentoStatus: isPernoite ? 'PERNOITE' : descStatus,
          isPernoite,
          dock,
          empilhadorName: empName,
          unloadingTime: unTime
        });
      }
    });

    // 2. Add any audit that has reopeningRequested === true or is active, but wasn't added yet
    (audits || []).forEach(audit => {
      if (!audit) return;
      const auditMapUpper = (audit.routeMap || '').toUpperCase();
      const auditMapNorm = normalizeMapCode(audit.routeMap || '').toUpperCase();
      const isReopeningReq = audit.reopeningRequested === true;
      const isClosedAudit = (audit.status as string) === 'fechado' || audit.status === 'finalizado_ok' || audit.status === 'finalizado_divergente' || (audit as any).pdfDownloaded === true || (audit as any).surplusFlowStatus === 'BAIXADO';
      const isAuditActive = (audit.status === 'em_aberto' || audit.status === 'reconferencia') && !isClosedAudit;

      if ((isReopeningReq || isAuditActive) && !processedMaps.has(auditMapUpper) && !processedMaps.has(auditMapNorm)) {
        processedMaps.add(auditMapUpper);
        processedMaps.add(auditMapNorm);

        let effectiveStatus: string = audit.status;
        if (isReopeningReq) {
          effectiveStatus = 'solicitado_reabertura';
        } else if (audit.status === 'reconferencia') {
          effectiveStatus = 'reconferir';
        } else if (audit.status === 'em_aberto') {
          effectiveStatus = 'conferindo';
        }

        const matchingRoute = importedByMapUpper.get(auditMapUpper);
        const isPernoite = audit.isPernoite || matchingRoute?.isPernoite || false;
        const isRouteBlitz = !isPernoite && (audit.isBlitz || matchingRoute?.isBlitz || false);

        // Status de descarregamento estritamente condicionado ao registro do empilhador
        const isDesc = audit.descarregamentoStatus === 'DESCARREGADO' || 
          (audit.unloadingEndTime && audit.unloadingEndTime.trim().length > 0) ||
          matchingRoute?.descarregamentoStatus === 'DESCARREGADO' || 
          (matchingRoute?.unloadingEndTime && matchingRoute.unloadingEndTime.trim().length > 0);

        const isEmDesc = !isDesc && (
          audit.descarregamentoStatus === 'EM_DESCARGA' || 
          (audit.unloadingStartTime && audit.unloadingStartTime.trim().length > 0) ||
          matchingRoute?.descarregamentoStatus === 'EM_DESCARGA' || 
          (matchingRoute?.unloadingStartTime && matchingRoute.unloadingStartTime.trim().length > 0)
        );

        const descStatus = isDesc ? 'DESCARREGADO' : isEmDesc ? 'EM_DESCARGA' : 'AGUARDANDO_DESCARGA';
        const dock = audit.dock || matchingRoute?.dock;
        const empName = audit.empilhadorName || matchingRoute?.empilhadorName;
        const unTime = audit.unloadingEndTime || matchingRoute?.unloadingEndTime || audit.unloadingStartTime || matchingRoute?.unloadingStartTime;

        const effectiveDriverId = audit.driverId || matchingRoute?.driverId || '';
        const effectiveDriverName = getDriverName(audit.driverId) || (matchingRoute as any)?.driverName;
        const effectiveHelperName = (matchingRoute as any)?.helperName || (audit as any)?.helperName;

        list.push({
          id: 'audit_open_' + audit.id,
          routeMap: audit.routeMap,
          plate: audit.plate,
          driverId: effectiveDriverId,
          driverName: effectiveDriverName,
          helperName: effectiveHelperName,
          status: effectiveStatus,
          isBlitz: isRouteBlitz,
          reopeningRequested: isReopeningReq,
          audit: audit,
          descarregamentoStatus: isPernoite ? 'PERNOITE' : descStatus,
          isPernoite,
          dock,
          empilhadorName: empName,
          unloadingTime: unTime
        });
      }
    });

    return list;
  }, [importedRoutes, audits]);

  // Helper stats for today (single pass memoized)
  const mapsToday = openRoutesList.length;
  const mapsInCount = openRoutesList.length;
  const { mapsCompletedOk, mapsCompletedDivergent, mapsInRecon } = useMemo(() => {
    let ok = 0;
    let div = 0;
    let recon = 0;
    for (const a of audits) {
      if (!a) continue;
      if (a.status === 'finalizado_ok') ok++;
      else if (a.status === 'finalizado_divergente') div++;
      else if (a.status === 'reconferencia') recon++;
    }
    return { mapsCompletedOk: ok, mapsCompletedDivergent: div, mapsInRecon: recon };
  }, [audits]);
  const mapsCompletedCount = mapsCompletedOk + mapsCompletedDivergent;

  // Only index historic product counts when user is actually typing in a product/exchange search box
  const isSearchingAnyProduct = Boolean((productSearch && !selectedProductCode) || (exchangeSearch && !selectedExchangeProductCode));
  const productUsageCounts = useMemo(() => {
    if (!isSearchingAnyProduct) return {};
    const counts: Record<string, number> = {};
    audits.forEach(audit => {
      if (audit.items) {
        audit.items.forEach(item => {
          counts[item.productCode] = (counts[item.productCode] || 0) + (item.physicalQty || 1);
        });
      }
      if (audit.exchanges) {
        audit.exchanges.forEach(exch => {
          counts[exch.productCode] = (counts[exch.productCode] || 0) + (exch.qty || 1);
        });
      }
    });
    return counts;
  }, [audits, isSearchingAnyProduct]);

  const filteredProducts = useMemo(() => {
    const searchLower = (productSearch || '').toLowerCase().trim();
    if (!searchLower || selectedProductCode) return [];
    return (products || [])
      .filter(p => {
        if (!p) return false;
        const desc = (p.description || (p as any).productDescription || (p as any).name || '').toLowerCase();
        const code = (p.code || (p as any).productCode || '').toString().toLowerCase();
        return desc.includes(searchLower) || code.includes(searchLower);
      })
      .sort((a, b) => {
        const countA = (a?.code && productUsageCounts[a.code]) || 0;
        const countB = (b?.code && productUsageCounts[b.code]) || 0;
        return countB - countA;
      })
      .slice(0, 5);
  }, [products, productSearch, selectedProductCode, productUsageCounts]);

  const filteredExchangeProducts = useMemo(() => {
    const searchLower = (exchangeSearch || '').toLowerCase().trim();
    if (!searchLower || selectedExchangeProductCode) return [];
    return (products || [])
      .filter(p => {
        if (!p) return false;
        const desc = (p.description || (p as any).productDescription || (p as any).name || '').toLowerCase();
        const code = (p.code || (p as any).productCode || '').toString().toLowerCase();
        return desc.includes(searchLower) || code.includes(searchLower);
      })
      .sort((a, b) => {
        const countA = (a?.code && productUsageCounts[a.code]) || 0;
        const countB = (b?.code && productUsageCounts[b.code]) || 0;
        return countB - countA;
      })
      .slice(0, 5);
  }, [products, exchangeSearch, selectedExchangeProductCode, productUsageCounts]);

  const getMergedFinalItems = (session: AuditSession): AuditItem[] => {
    const normalizeProdCode = (c?: string) => {
      const s = String(c || '').trim().toUpperCase();
      return s.replace(/^0+/, '') || s;
    };

    const routeItems: { [key: string]: AuditItem } = {};
    const mapsToSearch = (session.unifiedMaps && session.unifiedMaps.length > 0)
      ? session.unifiedMaps
      : (session.routeMap ? session.routeMap.split('+').map(s => s.trim()) : []);

    mapsToSearch.forEach(mapCode => {
      const normMap = normalizeMapCode(mapCode).toUpperCase();
      const r = importedRoutes.find(route => {
        const normR = normalizeMapCode(route.routeMap).toUpperCase();
        return normR === normMap || route.routeMap.toUpperCase() === mapCode.toUpperCase();
      });
      if (r && r.items) {
        r.items.forEach(item => {
          const prod = products.find(p => normalizeProdCode(p.code) === normalizeProdCode(item.productCode));
          const cost = prod ? prod.cost : 0;
          const key = normalizeProdCode(item.productCode);
          if (routeItems[key]) {
            routeItems[key].fiscalQty = (routeItems[key].fiscalQty || 0) + item.qty;
          } else {
            routeItems[key] = {
              productCode: item.productCode,
              productDescription: item.productDescription,
              cost: cost,
              physicalQty: 0,
              fiscalQty: item.qty
            };
          }
        });
      }
    });

    const matchedCheckerKeys = new Set<string>();
    const finalizedItems: AuditItem[] = Object.entries(routeItems).map(([key, routeItem]) => {
      const checkerItem = session.items.find(i =>
        i.productCode === routeItem.productCode || normalizeProdCode(i.productCode) === key
      );
      if (checkerItem) {
        matchedCheckerKeys.add(normalizeProdCode(checkerItem.productCode));
        return {
          ...routeItem,
          ...checkerItem,
          productCode: checkerItem.productCode || routeItem.productCode,
          productDescription: checkerItem.productDescription || routeItem.productDescription,
          cost: checkerItem.cost || routeItem.cost,
          fiscalQty: checkerItem.fiscalQty !== undefined ? checkerItem.fiscalQty : routeItem.fiscalQty,
          physicalQty: checkerItem.physicalQty ?? 0,
          rePhysicalQty: (session.status === 'reconferencia' || session.status === 'recontagem_finalizada')
            ? (checkerItem.rePhysicalQty !== undefined ? checkerItem.rePhysicalQty : (checkerItem.physicalQty ?? 0))
            : checkerItem.rePhysicalQty
        };
      }
      return routeItem;
    });

    // Also include any custom items that the checker added which were NOT on the route maps
    session.items.forEach(checkerItem => {
      const key = normalizeProdCode(checkerItem.productCode);
      if (!routeItems[key] && !matchedCheckerKeys.has(key)) {
        finalizedItems.push({
          ...checkerItem,
          rePhysicalQty: (session.status === 'reconferencia' || session.status === 'recontagem_finalizada')
            ? (checkerItem.rePhysicalQty !== undefined ? checkerItem.rePhysicalQty : (checkerItem.physicalQty ?? 0))
            : checkerItem.rePhysicalQty
        });
      }
    });

    return finalizedItems;
  };

  const visibleItems = useMemo(() => {
    if (!activeSession) return [];
    return activeSession.items.filter(item => {
      if (activeSession.status === 'reconferencia') {
        return (item.physicalQty ?? 0) > 0 || (item.fiscalQty ?? 0) > 0 || item.rePhysicalQty !== undefined;
      }
      return item.physicalQty > 0;
    });
  }, [activeSession]);

  const pendingOrActiveAudits = useMemo(() => audits.filter(a => 
    (a.status === 'em_aberto' || a.status === 'reconferencia' || a.reopeningRequested === true) &&
    (a.status as string) !== 'fechado' &&
    a.status !== 'finalizado_ok' &&
    a.status !== 'finalizado_divergente'
  ), [audits]);

  return (
    <div className="w-full px-2 sm:px-6 lg:px-8 pt-3 pb-28 sm:pb-12 animate-fade-in overflow-x-hidden" id="conferente_view">
      
      {/* Banner / Instructions with Pau Brasil distribution look */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 rounded-2xl p-5 sm:p-6 mb-8 text-white shadow-xl border border-blue-900 relative overflow-hidden">
        <div className="absolute top-0 right-0 p-8 opacity-10 pointer-events-none">
          <ClipboardCheck className="h-40 w-40 text-blue-500" />
        </div>
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <span className="bg-[#38bdf8] text-slate-950 font-mono text-xxs font-bold uppercase tracking-widest px-2.5 py-1 rounded-full">
              PAU BRASIL • Distribuição Ambev Tech
            </span>
            <h1 className="text-2xl sm:text-3xl font-sans font-bold tracking-tight text-white mt-2 flex items-center gap-2">
              Aferição Física de Retornos de Rota
            </h1>
            <p className="text-slate-300 mt-2 max-w-3xl text-xs sm:text-sm leading-relaxed">
              Área de recepção do conferente físico. Realize as contagens de PA (Cegas) e de AG. Em caso de reconferência por divergência fiscal, <strong>a evidência fotográfica é obrigatória</strong> para a geração segura de vales do motorista.
            </p>
          </div>

          {/* Botão da Liga Operacional DPO para o Conferente */}
          <div className="shrink-0 flex items-center">
            <button
              id="conferente_banner_liga_btn"
              type="button"
              onClick={() => onNavigateTab && onNavigateTab('liga')}
              className="w-full md:w-auto bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 font-black text-xs sm:text-sm px-4 py-3 rounded-xl shadow-lg border-2 border-amber-300 flex items-center justify-center space-x-2 transition cursor-pointer"
              title="Acompanhar Meu Desempenho, Acuracidade, Tempo Médio e Blitz de Refugo na Liga DPO"
            >
              <Trophy className="h-4 w-4 sm:h-5 sm:w-5 fill-slate-950 text-slate-950 shrink-0" />
              <span>Ver Minha Liga DPO</span>
              <span className="bg-slate-950 text-amber-400 text-[10px] font-black px-2 py-0.5 rounded-full ml-1 uppercase">5 Pts</span>
            </button>
          </div>
        </div>
      </div>

      {/* PERSISTENT ALERTS BANNER PANEL */}
      {(() => {
        const relevantAlerts = (fiscalAlerts || []).filter(a => 
          !a.read && (a.targetRole === 'conferente' || a.targetRole === 'todos' || !a.targetRole)
        );
        if (relevantAlerts.length === 0) return null;

        return (
          <div className="mb-8 bg-amber-50 border-2 border-amber-200 rounded-2xl p-5 shadow-sm space-y-4 animate-fade-in" id="persistent_alerts_panel">
            <div className="flex items-center justify-between border-b border-amber-200 pb-3">
              <div className="flex items-center space-x-2.5">
                <div className="p-1.5 bg-amber-100 rounded-lg text-amber-600 border border-amber-200">
                  <AlertCircle className="h-5 w-5 animate-bounce" />
                </div>
                <div>
                  <h3 className="font-sans font-extrabold text-slate-900 text-sm uppercase tracking-wide">
                    Alertas do Fiscal de Baixa ({relevantAlerts.length})
                  </h3>
                  <p className="text-slate-500 text-xxs font-sans">
                    Novas solicitações de recontagem ou avisos importantes da balança/fiscalia.
                  </p>
                </div>
              </div>
              <button 
                onClick={() => {
                  const updated = fiscalAlerts.map(a => 
                    (a.targetRole === 'conferente' || a.targetRole === 'todos' || !a.targetRole) ? { ...a, read: true } : a
                  );
                  onSaveAlerts && onSaveAlerts(updated);
                }}
                className="text-amber-800 hover:text-amber-950 font-sans font-bold text-xxs uppercase bg-amber-100/60 hover:bg-amber-100 border border-amber-200 px-3 py-1.5 rounded-lg transition"
              >
                Marcar Todos como Lidos
              </button>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {relevantAlerts.map(alert => (
                <div key={alert.id} className="bg-white p-4 rounded-xl border border-amber-150 shadow-xs hover:shadow-sm transition flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="bg-red-500 text-white font-mono text-[9px] font-black uppercase px-2 py-0.5 rounded-md">
                        {alert.title}
                      </span>
                      <span className="text-xxs text-slate-400 font-mono">
                        {new Date(alert.timestamp).toLocaleDateString('pt-BR')} {new Date(alert.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    
                    <h4 className="font-sans font-bold text-xs text-slate-800 mt-2 flex items-center gap-1.5">
                      Roteiro: <span className="text-slate-950 font-extrabold">{alert.routeMap}</span> 
                      <span className="text-slate-400 font-normal">|</span> 
                      Placa: <span className="text-slate-950 font-mono font-bold bg-slate-100 px-1 py-0.2 rounded text-[10px]">{alert.plate}</span>
                    </h4>
                    
                    <p className="text-xxs text-slate-600 mt-1 leading-relaxed bg-slate-50 p-2 rounded-lg border border-slate-100">
                      {alert.message}
                    </p>
                  </div>
                  
                  <div className="flex justify-end mt-3 pt-2.5 border-t border-slate-100">
                    <button 
                      onClick={() => handleMarkAlertAsRead(alert.id)}
                      className="text-blue-600 hover:text-blue-800 font-sans font-extrabold text-[10px] uppercase flex items-center space-x-1 cursor-pointer"
                    >
                      <span>Entendido, arquivar alerta</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {!activeSession ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 w-full min-w-0">
          
          {/* LEFT & CENTER: Status of the Day + Pending Audits */}
          <div className="lg:col-span-7 xl:col-span-8 space-y-6 min-w-0">
            
            {/* STATUS DO DIA (Dashboard Widget) */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
              <h3 className="font-sans font-bold text-slate-900 text-sm uppercase tracking-wider mb-4 flex items-center justify-between">
                <span>Painel Operacional do Dia</span>
                <span className="text-xxs font-semibold text-slate-400">Tempo real</span>
              </h3>
              
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 sm:gap-3">
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 text-center">
                  <span className="text-xxs font-medium text-slate-400 block uppercase">Registros</span>
                  <span className="text-xl font-bold text-slate-900 block">{mapsToday}</span>
                </div>
                <div className="bg-amber-50 p-3 rounded-lg border border-amber-100 text-center">
                  <span className="text-xxs font-medium text-amber-700 block uppercase">Em Aberto</span>
                  <span className="text-xl font-bold text-amber-800 block">{mapsInCount}</span>
                </div>
                <div className="bg-red-50 p-3 rounded-lg border border-red-100 text-center">
                  <span className="text-xxs font-medium text-red-700 block uppercase">Recount</span>
                  <span className="text-xl font-bold text-red-800 block">{mapsInRecon}</span>
                </div>
                <div className="bg-emerald-50 p-3 rounded-lg border border-emerald-100 text-center">
                  <span className="text-xxs font-medium text-emerald-700 block uppercase">Baixa OK</span>
                  <span className="text-xl font-bold text-emerald-800 block">{mapsCompletedOk}</span>
                </div>
                <div className="bg-purple-50 p-3 rounded-lg border border-purple-100 text-center col-span-2 sm:col-span-1">
                  <span className="text-xxs font-medium text-purple-700 block uppercase">Baixa Div.</span>
                  <span className="text-xl font-bold text-purple-800 block">{mapsCompletedDivergent}</span>
                </div>
              </div>
            </div>

            {/* MENSAGEM DE METAS NO ÚLTIMO VEÍCULO NÃO-PERNOITE DO DIA */}
            {(() => {
              const todayDate = getLocalDateStr();
              const summary = getLastNonPernoiteVehicleGoalSummary({
                dateStr: todayDate,
                userObj: currentUser,
                audits,
                importedRoutes,
                blitzEntries
              });
              if (!summary.isLastNonPernoiteCompleted) return null;

              return (
                <div
                  id="last_non_pernoite_goals_banner"
                  className={`rounded-xl border-2 p-4 sm:p-5 shadow-sm space-y-3 ${
                    summary.allGoalsMet
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                      : 'bg-amber-50 border-amber-300 text-amber-950'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center space-x-2">
                      <Trophy className={`h-5 w-5 ${summary.allGoalsMet ? 'text-emerald-600' : 'text-amber-600'}`} />
                      <div>
                        <h4 className="font-sans font-black text-xs sm:text-sm uppercase tracking-wide">
                          {summary.allGoalsMet
                            ? 'Metas Atingidas no Último Veículo (Não Pernoite)!'
                            : `Resumo das 3 Metas no Último Veículo (Não Pernoite): ${summary.goalsMetCount} de 3 Atingidas`}
                        </h4>
                        {summary.lastVehicle && (
                          <span className="text-[11px] font-semibold opacity-80 block">
                            Último carro não pernoite: {summary.lastVehicle.routeMap} ({summary.lastVehicle.plate})
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigateTab && onNavigateTab('liga')}
                      className="text-xs font-extrabold underline cursor-pointer"
                    >
                      Ver Guia Liga
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {summary.goals.map(g => (
                      <div
                        key={g.key}
                        className={`p-2.5 rounded-lg border text-xs flex items-center justify-between ${
                          g.passed
                            ? 'bg-white border-emerald-200 text-emerald-900'
                            : 'bg-white border-red-200 text-red-900'
                        }`}
                      >
                        <div>
                          <div className="font-extrabold">{g.label}</div>
                          <div className="text-[10px] text-slate-500">{g.valueText}</div>
                        </div>
                        <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded ${
                          g.passed ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                        }`}>
                          {g.passed ? 'Atingiu' : 'Não Atingiu'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* PENDING AUDITS LIST */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
              <div className="flex justify-between items-center mb-4">
                <h2 className="font-sans font-bold text-lg text-slate-900 flex items-center space-x-2">
                  <span>Conferências Físicas de Hoje</span>
                  <span className="bg-amber-100 text-amber-800 text-xs px-2.5 py-0.5 rounded-full font-medium">
                    {pendingOrActiveAudits.length}
                  </span>
                </h2>
              </div>

              {pendingOrActiveAudits.length > 0 && (mobileUnifyMode || selectedRoutesForUnify.length > 0) && (
                <div className="mb-4 bg-amber-50 border border-amber-300 p-3 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="text-slate-800 font-medium">
                    <span className="font-bold text-amber-900">
                      {selectedRoutesForUnify.length} {selectedRoutesForUnify.length === 1 ? 'mapa selecionado' : 'mapas selecionados'}
                    </span>
                    {selectedRoutesForUnify.length > 0 ? `: ${selectedRoutesForUnify.join(' + ')}` : ' — toque nos mapas abaixo para selecionar'}
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <button
                      type="button"
                      onClick={handleClearUnifySelection}
                      className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold px-2.5 py-1.5 rounded-lg text-[10px] uppercase cursor-pointer"
                    >
                      Cancelar
                    </button>
                    {selectedRoutesForUnify.length > 1 && (
                      <button
                        type="button"
                        onClick={handleConfirmUnifySelectedMaps}
                        className="bg-slate-900 hover:bg-slate-800 text-amber-400 font-bold px-3 py-1.5 rounded-lg transition shadow-xs text-[10px] uppercase cursor-pointer"
                      >
                        Unificar Mapas ({selectedRoutesForUnify.length})
                      </button>
                    )}
                  </div>
                </div>
              )}

              {pendingOrActiveAudits.length === 0 ? (
                <div className="text-center py-12 bg-slate-50 rounded-lg border border-dashed border-slate-300">
                  <ClipboardCheck className="h-12 w-12 text-slate-400 mx-auto mb-3" />
                  <p className="text-slate-600 font-medium">Nenhuma conferência ativa ou pendente.</p>
                  <p className="text-xs text-slate-400 mt-1">Utilize o painel lateral para iniciar o registro físico.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {pendingOrActiveAudits.map((audit) => {
                    const isReconferindo = audit.status === 'reconferencia';
                    const isAuditSelected = isMapSelectedInUnify(audit.routeMap, selectedRouteMaps);
                    return (
                      <div 
                        key={audit.id}
                        onTouchStart={(e) => handleCardTouchStart(audit.routeMap, e)}
                        onTouchMove={handleCardTouchMove}
                        onTouchEnd={handleCardTouchEnd}
                        onTouchCancel={handleCardTouchEnd}
                        onContextMenu={handleCardContextMenu}
                        onClick={() => {
                          if (longPressTriggeredRef.current) {
                            longPressTriggeredRef.current = false;
                            return;
                          }
                          if (mobileUnifyMode) {
                            handleToggleRouteMap(audit.routeMap);
                          }
                        }}
                        className={`p-5 rounded-xl border flex flex-col md:flex-row md:items-center justify-between transition-all select-none touch-manipulation ${
                          isAuditSelected
                            ? 'ring-2 ring-amber-500 border-amber-500 bg-amber-50/80 shadow-xs'
                            : isReconferindo 
                            ? 'border-red-200 bg-red-50/40 hover:bg-red-50/60 shadow-xs' 
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                            <span className="font-sans font-bold text-slate-900 text-base">
                              {audit.routeMap}
                            </span>
                            <span className="font-mono text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                              Placa: {audit.plate}
                            </span>
                            {audit.reopeningRequested ? (
                              <span className="bg-amber-600 text-white text-xxs font-bold uppercase tracking-wider px-2 py-0.5 rounded border border-amber-500 animate-pulse flex items-center space-x-1">
                                <RefreshCw className="h-3 w-3 animate-spin" />
                                <span>REABERTURA SOLICITADA</span>
                              </span>
                            ) : isReconferindo ? (
                              <span className="bg-red-600 text-white text-xxs font-bold uppercase tracking-wider px-2 py-0.5 rounded border border-red-500 animate-pulse flex items-center space-x-1">
                                <AlertTriangle className="h-3 w-3" />
                                <span>
                                  {audit.recountCount && audit.recountCount > 1
                                    ? `RECONFERÊNCIA COMPULSÓRIA #${audit.recountCount}`
                                    : 'RECONFERÊNCIA COMPULSÓRIA'}
                                </span>
                              </span>
                            ) : (
                              <span className="bg-amber-100 text-amber-800 text-xxs font-bold uppercase tracking-wider px-2 py-0.5 rounded border border-amber-200">
                                Em aberto
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600">
                            <div>
                              <strong className="text-slate-700">Motorista:</strong> {getDriverName(audit.driverId)}
                            </div>
                            <div>
                              <strong className="text-slate-700">Ajudante:</strong> {getHelperName(audit.helperId)}
                            </div>
                            <div>
                              <strong className="text-slate-700">KM Chegada:</strong> {typeof audit.arrivalKm === 'number' ? audit.arrivalKm.toLocaleString() : (audit.arrivalKm || 'N/A')} km
                            </div>
                            <div>
                              <strong className="text-slate-700">Data:</strong> {formatDateToDiaMesAno(audit.arrivalDate)}
                            </div>
                          </div>

                          {audit.reopeningRequested && audit.reopeningJustification && (
                            <div className="mt-2 bg-amber-50 border-l-4 border-amber-500 p-3 text-xs text-amber-900 rounded-lg">
                              <strong>Motivo da Reabertura:</strong> "{audit.reopeningJustification}"
                              {audit.reopeningRequestUser && <span className="block mt-0.5 text-[10px] text-amber-700">Solicitado por: {audit.reopeningRequestUser}</span>}
                            </div>
                          )}

                          {isReconferindo && audit.reconciliationNotes && (
                            <div className="mt-2 bg-red-50 border-l-4 border-red-500 p-3 text-xs text-red-900 rounded-lg">
                              <strong>Divergência Fiscal apontada:</strong> "{audit.reconciliationNotes}"
                              <span className="block mt-1 font-semibold text-red-700 uppercase text-[10px]">⚠️ Re-confronte e tire fotos provas obrigatórias</span>
                            </div>
                          )}
                        </div>

                        <div className="mt-3 md:mt-0 flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleRouteMap(audit.routeMap);
                            }}
                            className={`${mobileUnifyMode || selectedRoutesForUnify.length > 0 ? 'inline-flex' : 'hidden sm:inline-flex'} px-3 py-2 rounded-lg font-bold text-xs border transition-all cursor-pointer ${
                              isAuditSelected
                                ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                            }`}
                            title="Marcar para unificar com outro mapa"
                          >
                            {isAuditSelected ? '✓ Selecionado' : '+ Unificar'}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (mobileUnifyMode) {
                                handleToggleRouteMap(audit.routeMap);
                                return;
                              }
                              handleOpenSession(audit);
                            }}
                            className={`flex-grow md:flex-grow-0 flex items-center justify-center space-x-2 px-4 py-2 rounded-lg font-bold text-xs md:text-sm transition-all shadow-sm ${
                              audit.reopeningRequested
                                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                : isReconferindo
                                ? 'bg-red-600 hover:bg-red-700 text-white'
                                : 'bg-[#0f35a9] hover:bg-blue-800 text-white'
                            }`}
                          >
                            <span>{audit.reopeningRequested ? 'Re-conferir Mapa Reaberto' : isReconferindo ? 'Sanar Divergência' : 'Lançar'}</span>
                            <ArrowRight className="h-4 w-4 shrink-0" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* PREVISÕES DE RETORNO DO MONITORAMENTO PANEL */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
              <div className="flex justify-between items-center mb-4">
                <div>
                  <h3 className="font-sans font-bold text-slate-900 text-lg flex items-center space-x-2">
                    <MapPin className="h-5 w-5 text-[#0f35a9]" />
                    <span>Monitoramento: Previsões de Retorno</span>
                  </h3>
                  <p className="text-xs text-slate-400">Previsões registradas pelo monitoramento para sua organização de pátio.</p>
                </div>
                <button
                  onClick={() => setShowForecastForm(!showForecastForm)}
                  className="bg-slate-100 hover:bg-slate-200 text-[#0f35a9] font-semibold text-xs px-3 py-1.5 rounded-lg transition border border-slate-200"
                >
                  {showForecastForm ? 'Fechar Cadastro' : 'Informar Previsão'}
                </button>
              </div>

              {/* Sub-form for scheduler simulation */}
              {showForecastForm && (
                <form onSubmit={handleAddForecast} className="bg-slate-50 p-4 rounded-xl border border-slate-200 mb-4 space-y-3">
                  <span className="text-xxs font-bold text-slate-400 uppercase tracking-wider block">Registrar Novo Veículo em Rota</span>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xxs font-semibold text-slate-600 mb-1">Placa <span className="text-red-500 font-extrabold">*</span></label>
                      <input 
                        type="text" required placeholder="Ex: TOU7F39" 
                        value={fcPlate} onChange={e => setFcPlate(e.target.value)}
                        className="w-full text-xs p-2 bg-white border border-slate-200 rounded-md uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-xxs font-semibold text-slate-600 mb-1">Motorista <span className="text-red-500 font-extrabold">*</span></label>
                      <input 
                        type="text" required placeholder="Ex: EDENILSON" 
                        value={fcDriver} onChange={e => setFcDriver(e.target.value)}
                        className="w-full text-xs p-2 bg-white border border-slate-200 rounded-md uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-xxs font-semibold text-slate-600 mb-1">Mapa de Rota <span className="text-red-500 font-extrabold">*</span></label>
                      <input 
                        type="text" required placeholder="Ex: MAPA-502" 
                        value={fcRoute} onChange={e => setFcRoute(e.target.value)}
                        className="w-full text-xs p-2 bg-white border border-slate-200 rounded-md uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-xxs font-semibold text-slate-600 mb-1">Previsão Chegada <span className="text-red-500 font-extrabold">*</span></label>
                      <input 
                        type="time" required 
                        value={fcEta} onChange={e => setFcEta(e.target.value)}
                        className="w-full text-xs p-1.5 bg-white border border-slate-200 rounded-md"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end space-x-2">
                    <button 
                      type="button" onClick={() => setShowForecastForm(false)}
                      className="text-xxs text-slate-500 hover:bg-slate-100 px-3 py-1.5 rounded"
                    >
                      Cancelar
                    </button>
                    <button 
                      type="submit"
                      className="bg-[#0f35a9] text-white text-xxs font-bold px-4 py-1.5 rounded-lg hover:bg-blue-800 transition"
                    >
                      Prever Chegada
                    </button>
                  </div>
                </form>
              )}

              {returnForecasts.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400 bg-slate-50 rounded-lg">
                  Nenhum retorno previsto cadastrado no momento. Use o botão acima para simular previsões de entrada.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {returnForecasts.map((f) => {
                    const statusInfo = getForecastStatusLabel(f);

                    return (
                      <div key={f.id} className="p-4 rounded-xl border border-slate-150 bg-slate-50/50 hover:bg-slate-50 flex flex-col justify-between">
                        <div>
                          <div className="flex justify-between items-start">
                            <div>
                              <span className="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                {f.plate}
                              </span>
                              <span className="text-slate-400 text-xxs ml-2 font-mono">{f.routeMap}</span>
                            </div>
                            <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${statusInfo.color}`}>
                              {statusInfo.label}
                            </span>
                          </div>

                          <div className="text-xs text-slate-700 mt-2 font-medium">
                            <span className="text-slate-400 block text-xxs uppercase">Colaborador</span>
                            {f.driverName}
                          </div>

                          <div className="flex items-center space-x-1.5 mt-2 text-xs font-bold text-slate-900">
                            <Clock className="h-3.5 w-3.5 text-blue-600" />
                            <span>ETA Previsto: {f.eta}h</span>
                          </div>
                        </div>

                        <div className="mt-4 pt-3 border-t border-slate-200 flex justify-end items-center">
                          <button
                            onClick={() => handleRemoveForecast(f.id)}
                            title="Remover"
                            className="text-slate-400 hover:text-red-600 transition"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

          </div>
          
          {/* RIGHT: REGISTER RETURN FROM ROUTE PANEL */}
          <div className="lg:col-span-5 xl:col-span-4 space-y-6 min-w-0">
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
              <div className="flex justify-between items-center mb-4">
                <h2 className="font-sans font-bold text-lg text-slate-900 flex items-center space-x-2">
                  <Play className="h-5 w-5 text-amber-500" />
                  <span>MAPAS EM ABERTO</span>
                </h2>
                <button
                  type="button"
                  onClick={handleLoadDemoForm}
                  className="text-xxs font-semibold uppercase tracking-wider text-amber-600 hover:text-amber-700 hover:bg-amber-50 px-2 py-1 rounded transition border border-amber-200"
                >
                  Autopreencher Teste
                </button>
              </div>

              {/* Mapas Importados e Reabertos Quick Fill Panel */}
              <div className="mb-5 bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                <div className="flex flex-col gap-1">
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider flex items-center space-x-1.5 font-mono">
                      <span className={`h-2 w-2 rounded-full ${openRoutesList.length > 0 ? 'bg-amber-500 animate-pulse' : 'bg-slate-300'}`} />
                      <span>Veículos com Mapas em Aberto</span>
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] text-slate-500 font-semibold font-mono">
                        {openRoutesList.length} abertos
                      </span>
                      {onRefreshMaps && (
                        <button
                          type="button"
                          onClick={handleRefreshMapsClick}
                          disabled={isRefreshingMaps}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-700 hover:text-amber-700 bg-white hover:bg-amber-50 border border-slate-200 hover:border-amber-300 px-2 py-1 rounded-md transition cursor-pointer disabled:opacity-60"
                          title="Atualizar mapas importados em tempo real"
                        >
                          <RefreshCw className={`h-3 w-3 ${isRefreshingMaps ? 'animate-spin text-amber-600' : ''}`} />
                          <span>{isRefreshingMaps ? 'Atualizando...' : 'Atualizar'}</span>
                        </button>
                      )}
                      {onCleanCache && (
                        <button
                          type="button"
                          onClick={handleCleanCacheClick}
                          disabled={isCleaningCache}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2 py-1 rounded-md transition cursor-pointer disabled:opacity-60"
                          title="Limpar cache do celular sem sair do login e recarregar os mapas atualizados"
                        >
                          <span>{isCleaningCache ? 'Limpando...' : 'Limpar Cache'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                  {isMobileViewport && openRoutesList.length > 0 && !mobileUnifyMode && selectedRoutesForUnify.length === 0 && (
                    <p className="text-[10px] text-slate-500 font-medium sm:hidden">
                      Aperte e segure um mapa para liberar a opção de unificar mapas.
                    </p>
                  )}
                </div>

                {openRoutesList.length === 0 ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white border border-dashed border-slate-200 rounded-lg px-3 py-3 text-xs text-slate-500">
                    <span>Nenhum mapa em aberto recebido até o momento.</span>
                    <div className="flex items-center gap-2 shrink-0">
                      {onRefreshMaps && (
                        <button
                          type="button"
                          onClick={handleRefreshMapsClick}
                          disabled={isRefreshingMaps}
                          className="inline-flex items-center justify-center gap-1.5 text-[11px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1.5 rounded-md transition cursor-pointer disabled:opacity-60"
                        >
                          <RefreshCw className={`h-3 w-3 ${isRefreshingMaps ? 'animate-spin' : ''}`} />
                          <span>{isRefreshingMaps ? 'Buscando mapas...' : 'Atualizar Mapas'}</span>
                        </button>
                      )}
                      {onCleanCache && (
                        <button
                          type="button"
                          onClick={handleCleanCacheClick}
                          disabled={isCleaningCache}
                          className="inline-flex items-center justify-center gap-1 text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2.5 py-1.5 rounded-md transition cursor-pointer disabled:opacity-60"
                        >
                          <span>{isCleaningCache ? 'Limpando...' : 'Limpar Cache'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <>

                  {/* Unify Maps Button Banner (shows whenever 1+ map selected in mobileUnifyMode or 2+ maps selected) */}
                  {(mobileUnifyMode || selectedRoutesForUnify.length > 1) && (
                    <div className="bg-amber-50 border border-amber-300 p-3 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="text-slate-700 font-medium">
                        {selectedRoutesForUnify.length > 1 ? (
                          <>
                            <span className="font-bold text-amber-800">{selectedRoutesForUnify.length} mapas</span> selecionados para unificar: {selectedRoutesForUnify.join(' + ')}
                          </>
                        ) : (
                          <>
                            <span className="font-bold text-amber-800">Modo Unificação ativo:</span> {selectedRoutesForUnify.length === 1 ? `${selectedRoutesForUnify[0]} selecionado. Toque em outro mapa para unificar.` : 'Toque nos mapas abaixo para unificar.'}
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-2 self-end sm:self-auto">
                        <button
                          type="button"
                          onClick={handleClearUnifySelection}
                          className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold px-2.5 py-1.5 rounded transition text-[10px] uppercase cursor-pointer"
                        >
                          Cancelar
                        </button>
                        {selectedRoutesForUnify.length > 1 && (
                          <button
                            type="button"
                            onClick={handleConfirmUnifySelectedMaps}
                            className="bg-slate-900 hover:bg-slate-800 text-amber-400 font-bold px-3 py-1.5 rounded transition shadow-xs text-[10px] uppercase cursor-pointer"
                          >
                            Unificar Mapas ({selectedRoutesForUnify.length})
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="flex flex-col gap-2">
                    {openRoutesList.map(route => {
                      const isPendente = route.status === 'pendente' || !route.status;
                      const isConferindo = route.status === 'conferindo';
                      const isEmAnalise = route.status === 'em_analise';
                      const isReconferir = route.status === 'reconferir';
                      const isReabertura = route.status === 'solicitado_reabertura' || route.reopeningRequested;

                      let btnStyle = "bg-red-50 text-red-950 border-red-200";
                      let badgeStyle = "bg-red-100 text-red-800 border border-red-200";
                      let statusText = "Pendente";

                      if (isReabertura) {
                        btnStyle = "bg-amber-50/80 text-amber-950 border-amber-300 font-extrabold";
                        badgeStyle = "bg-amber-600 text-white border border-amber-700 font-extrabold animate-pulse";
                        statusText = "🔄 Reabertura Solicitada";
                      } else if (isConferindo) {
                        btnStyle = "bg-amber-50 text-amber-950 border-amber-200";
                        badgeStyle = "bg-amber-100 text-amber-800 border border-amber-200";
                        statusText = "Conferindo";
                      } else if (isEmAnalise) {
                        btnStyle = "bg-emerald-50 text-emerald-950 border-emerald-200";
                        badgeStyle = "bg-emerald-100 text-emerald-800 border border-emerald-200";
                        statusText = "Em Análise";
                      } else if (isReconferir) {
                        btnStyle = "bg-purple-50 text-purple-950 border-purple-200";
                        badgeStyle = "bg-purple-100 text-purple-800 border border-purple-200";
                        statusText = "Reconferir";
                      }

                      const isSelected = isMapSelectedInUnify(route.routeMap, selectedRouteMaps);
                      const showMobileUnifyControls = !isMobileViewport || mobileUnifyMode || selectedRoutesForUnify.length > 0;

                      return (
                        <div
                          key={route.id}
                          onTouchStart={(e) => handleCardTouchStart(route.routeMap, e)}
                          onTouchMove={handleCardTouchMove}
                          onTouchEnd={handleCardTouchEnd}
                          onTouchCancel={handleCardTouchEnd}
                          onContextMenu={handleCardContextMenu}
                          className={`w-full max-w-full text-left border text-xs p-3 sm:p-3.5 rounded-xl space-y-2 font-medium shadow-3xs transition-all duration-150 relative overflow-hidden box-border select-none touch-manipulation ${btnStyle} ${isSelected ? 'ring-2 ring-amber-500 border-amber-500 bg-amber-50/90' : ''}`}
                        >
                          {/* Top Header Row */}
                          <div 
                            className="flex items-center justify-between gap-2 cursor-pointer hover:opacity-90 w-full min-w-0"
                            onClick={() => {
                              if (longPressTriggeredRef.current) {
                                longPressTriggeredRef.current = false;
                                return;
                              }
                              if (mobileUnifyMode) {
                                handleToggleRouteMap(route.routeMap);
                                return;
                              }
                              const isUnloaded = checkRouteIsUnloaded(route.routeMap, route.plate);
                              if (!isUnloaded) {
                                handleOpenGuiaModal({
                                  routeMap: route.routeMap,
                                  plate: route.plate,
                                  driverName: route.driverName,
                                  helperName: route.helperName,
                                  targetAudit: route.audit || null
                                });
                                return;
                              }
                              if (route.audit) {
                                handleOpenSession(route.audit);
                                return;
                              }
                              if (isConferindo || isReconferir) {
                                const rNorm = normalizeMapCode(route.routeMap).toUpperCase();
                                const matchingAudit = audits.find(a =>
                                  (a.status === 'em_aberto' || a.status === 'reconferencia' || a.reopeningRequested === true) &&
                                  (normalizeMapCode(a.routeMap).toUpperCase() === rNorm ||
                                   (a.unifiedMaps && a.unifiedMaps.some(m => normalizeMapCode(m).toUpperCase() === rNorm)))
                                );
                                if (matchingAudit) {
                                  handleOpenSession(matchingAudit);
                                  return;
                                }
                              }
                              // Selecting a single route for conference
                              const upper = normalizeMapCode(route.routeMap).toUpperCase() || route.routeMap.trim().toUpperCase();
                              if (selectedRouteMaps.length === 1 && (normalizeMapCode(selectedRouteMaps[0]).toUpperCase() === upper)) {
                                handleClearUnifySelection();
                              } else {
                                setSelectedRouteMaps([upper]);
                                syncFormFieldsFromSelectedMaps([upper]);
                              }
                            }}
                            title={mobileUnifyMode ? "Toque para selecionar/remover na unificação" : (route.audit ? "Clique para abrir e conferir este mapa" : "Clique para selecionar apenas este mapa")}
                          >
                            <div className="flex items-center space-x-2 min-w-0 flex-1 truncate">
                              {(isPendente || isReabertura || isReconferir || isConferindo || showMobileUnifyControls) && (
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={(e) => {
                                    e.stopPropagation();
                                    handleToggleRouteMap(route.routeMap);
                                  }}
                                  className={`${showMobileUnifyControls ? 'block' : 'hidden sm:block'} h-4 w-4 rounded text-amber-500 border-slate-300 focus:ring-amber-500 cursor-pointer shrink-0`}
                                  title="Marcar para unificar com outro mapa"
                                />
                              )}
                              <span className="font-extrabold text-sm tracking-tight text-slate-900 truncate">{route.routeMap}</span>
                              <span className="text-[10px] font-mono font-bold text-slate-600 bg-white/80 border border-slate-300/80 px-1.5 py-0.5 rounded shrink-0">({route.plate})</span>
                              {route.isBlitz && !route.isPernoite && (
                                <span className="bg-red-600 text-white text-[8px] font-extrabold px-1.5 py-0.5 rounded uppercase tracking-wider animate-pulse flex items-center gap-0.5 shrink-0">
                                  ⚡ Blitz
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {isReabertura && (
                                <span className="text-[8px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-600 text-white border border-amber-700 animate-pulse whitespace-nowrap">
                                  🔄 Reabertura
                                </span>
                              )}
                              {isConferindo && (
                                <span className="text-[8px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 whitespace-nowrap">
                                  🔄 Conferindo
                                </span>
                              )}
                              {isReconferir && (
                                <span className="text-[8px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-300 whitespace-nowrap">
                                  ⚠️ Reconferir
                                </span>
                              )}
                              {isEmAnalise && (
                                <span className="text-[8px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 whitespace-nowrap">
                                  Em Análise
                                </span>
                              )}
                              {showMobileUnifyControls && (isPendente || isReabertura || isReconferir || isConferindo || route.audit || selectedRoutesForUnify.length > 0 || mobileUnifyMode) && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleRouteMap(route.routeMap);
                                  }}
                                  className={`text-[9px] font-bold px-2 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${isSelected ? 'bg-amber-600 text-white border-amber-700' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'}`}
                                  title="Unificar este mapa"
                                >
                                  {isSelected ? '✓ Selecionado' : '+ Unificar'}
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Driver / Team Context line if available */}
                          {(route.driverName || route.helperName) && (
                            <div className="flex items-center text-[11px] text-slate-600 min-w-0 truncate gap-1">
                              <span className="text-slate-400 font-medium shrink-0">Motorista:</span>
                              <span className="font-semibold text-slate-700 truncate">{route.driverName || 'Não informado'}</span>
                              {route.helperName && (
                                <span className="text-slate-500 truncate">• Aj: {route.helperName}</span>
                              )}
                            </div>
                          )}

                          {/* Symmetric Footer: Operador à esquerda, Status badge à direita (sem docas) */}
                          <div className="flex items-center justify-between gap-2 text-[10px] pt-1.5 border-t border-slate-200/70 text-slate-600 w-full min-w-0">
                            <div className="flex items-center space-x-1.5 min-w-0 flex-1 truncate">
                              {route.empilhadorName ? (
                                <span className="text-slate-600 font-semibold text-[10px] truncate flex items-center space-x-1">
                                  <span className="opacity-75">🚜</span>
                                  <span className="truncate max-w-[130px] sm:max-w-[170px]">{route.empilhadorName}</span>
                                </span>
                              ) : (
                                <span className="text-slate-400 italic text-[10px] truncate">
                                  Aguardando descarga
                                </span>
                              )}
                            </div>

                            <div className="shrink-0 flex items-center">
                              {route.isPernoite ? (
                                <span className="inline-flex items-center gap-1 text-[9px] font-black text-purple-700 bg-purple-100 border border-purple-200 px-2 py-0.5 rounded-full whitespace-nowrap shadow-3xs">
                                  <span>🌙 Pernoite</span>
                                </span>
                              ) : route.descarregamentoStatus === 'DESCARREGADO' ? (
                                <span className="inline-flex items-center gap-1 text-[9px] font-black text-emerald-800 bg-emerald-100/90 border border-emerald-300 px-2 py-0.5 rounded-full whitespace-nowrap shadow-3xs">
                                  <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                                  <span>Descarregado</span>
                                  {route.unloadingTime && (
                                    <span className="font-mono text-emerald-950 font-bold">({route.unloadingTime.substring(11, 16)})</span>
                                  )}
                                </span>
                              ) : route.descarregamentoStatus === 'EM_DESCARGA' ? (
                                <span className="inline-flex items-center gap-1 text-[9px] font-black text-amber-800 bg-amber-100/90 border border-amber-300 px-2 py-0.5 rounded-full whitespace-nowrap shadow-3xs animate-pulse">
                                  <Clock className="h-3 w-3 text-amber-600 shrink-0" />
                                  <span>Em Descarga</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[9px] font-bold text-amber-900 bg-amber-50 border border-amber-300 px-2 py-0.5 rounded-full whitespace-nowrap shadow-3xs">
                                  <Clock className="h-3 w-3 text-amber-600 shrink-0" />
                                  <span>Pendente</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  </>
                )}
              </div>
 
              <form id="unify-form-section" onSubmit={handleStartNewSession} className="space-y-4">
                {unifyFormHint && (
                  <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-lg p-3 text-xs font-medium flex items-start justify-between gap-2">
                    <span>{unifyFormHint}</span>
                    <button
                      type="button"
                      onClick={() => setUnifyFormHint(null)}
                      className="text-amber-700 hover:text-amber-950 shrink-0 cursor-pointer"
                      title="Fechar aviso"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mapa de Rota <span className="text-red-500 font-extrabold">*</span>
                  </label>
                  {/* Visual container mimicking an input field with interactive map tags/balloons */}
                  <div 
                    className="flex flex-wrap gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg focus-within:ring-2 focus-within:ring-amber-500 focus-within:border-transparent min-h-[44px] items-center cursor-text"
                    onClick={() => {
                      const inputElement = document.getElementById('route-map-tag-input');
                      if (inputElement) inputElement.focus();
                    }}
                  >
                    {selectedRouteMaps.map(map => (
                      <div 
                        key={map} 
                        className="flex items-center space-x-1 bg-amber-100 border border-amber-200 text-amber-950 pl-2.5 pr-1 py-1 rounded-md text-xs font-extrabold font-sans select-none animate-fade-in shadow-xs transition-transform hover:scale-[1.02]"
                      >
                        <span>{map}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveMapTag(map);
                          }}
                          className="text-amber-600 hover:text-red-600 hover:bg-red-50 rounded-full p-0.5 transition-colors cursor-pointer"
                          title="Remover este mapa"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    
                    <input
                      id="route-map-tag-input"
                      type="text"
                      placeholder={selectedRouteMaps.length === 0 ? "Ex: MAPA-201" : ""}
                      value={typedMapInput}
                      onChange={(e) => setTypedMapInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ',' || e.key === ';') {
                          e.preventDefault();
                          const val = typedMapInput.trim().toUpperCase();
                          if (val) {
                            handleAddMapTag(val);
                            setTypedMapInput('');
                          }
                        } else if (e.key === 'Backspace' && !typedMapInput && selectedRouteMaps.length > 0) {
                          handleRemoveMapTag(selectedRouteMaps[selectedRouteMaps.length - 1]);
                        }
                      }}
                      onBlur={() => {
                        const val = typedMapInput.trim().toUpperCase();
                        if (val) {
                          handleAddMapTag(val);
                          setTypedMapInput('');
                        }
                      }}
                      className="flex-grow bg-transparent border-none outline-none text-sm p-1 text-slate-900 focus:ring-0 min-w-[100px] uppercase placeholder-slate-400"
                    />
                  </div>
                  {/* Hidden input to preserve native form validation for required routeMap, placed relatively so tooltip centers on the box */}
                  <div className="relative w-full h-0">
                    <input
                      type="text"
                      required
                      value={routeMap}
                      onChange={() => {}} // dummy handler to avoid warning
                      className="absolute left-0 right-0 -top-8 h-8 w-full opacity-0 pointer-events-none"
                      tabIndex={-1}
                    />
                  </div>
                  {selectedRouteMaps.length > 1 && (
                    <span className="text-[10px] font-semibold text-amber-600 mt-1 block">
                      💡 {selectedRouteMaps.length} Mapas selecionados serão unificados na mesma conferência de pátio.
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Placa do Veículo <span className="text-red-500 font-extrabold">*</span>
                  </label>
                  <select
                    required
                    value={plate}
                    onChange={(e) => setPlate(e.target.value)}
                    className="w-full text-sm bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="">Selecione...</option>
                    <option value="solicitar_cadastro">⚠️ Não localizado (Solicitar Cadastro)...</option>
                    {plate && plate !== 'solicitar_cadastro' && !vehicles.some(v => v.plate === plate) && (
                      <option value={plate}>{plate} (Unificada / Rota)</option>
                    )}
                    {vehicles.map(v => (
                      <option key={v.plate} value={v.plate}>{v.plate} ({v.capacityPallets} Pallets)</option>
                    ))}
                  </select>
                </div>

                {plate === 'solicitar_cadastro' && (
                  <div className="space-y-1 animate-fade-in bg-amber-50/30 p-3 rounded-lg border border-amber-200">
                    <label className="block text-xxs font-bold text-amber-850 uppercase">
                      Solicitar Cadastro de Veículo - Placa Temporária <span className="text-red-500 font-extrabold">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: ABC1234"
                      value={tempPlate}
                      onChange={(e) => setTempPlate(e.target.value.toUpperCase())}
                      className="w-full text-sm bg-white border border-slate-200 rounded-lg p-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 uppercase font-mono font-bold"
                    />
                    <span className="text-[10px] text-amber-700 font-medium block">
                      Isso enviará uma solicitação de cadastro de placa temporária ao gestor.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      KM de Chegada <span className="text-red-500 font-extrabold">*</span>
                    </label>
                    <input
                      id="arrival-km-input"
                      type="number"
                      required
                      placeholder="Ex: 125300"
                      value={arrivalKm}
                      onChange={(e) => setArrivalKm(e.target.value === '' ? '' : Number(e.target.value))}
                      className="w-full text-sm bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Prestador de Contas (Motorista) {isRegisteredCollabId(helperId) ? '(Opcional se Ajudante cadastrado)' : <span className="text-red-500 font-extrabold">*</span>}
                  </label>
                  <select
                    value={driverId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDriverId(val);
                    }}
                    className="w-full text-sm bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="">Selecione...</option>
                    <option value="temporario">Diarista / Temporário (Não Cadastrado)</option>
                    <option value="solicitar_cadastro">⚠️ Não localizado (Solicitar Cadastro)...</option>
                    {registeredMotoristas.map(d => (
                      <option key={d.id} value={d.id}>{d.name} ({d.id})</option>
                    ))}
                  </select>
                </div>

                {driverId === 'solicitar_cadastro' && (
                  <div className="space-y-1 animate-fade-in bg-amber-50/30 p-3 rounded-lg border border-amber-200">
                    <label className="block text-xxs font-bold text-amber-850 uppercase">
                      Solicitar Cadastro de Motorista - Nome Temporário *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: CARLOS ALBERTO DE SOUZA"
                      value={tempDriverName}
                      onChange={(e) => setTempDriverName(e.target.value.toUpperCase())}
                      className="w-full text-sm bg-white border border-slate-200 rounded-lg p-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 uppercase font-bold"
                    />
                    <span className="text-[10px] text-amber-700 font-medium block">
                      Será gerado um registro temporário visível para homologação do gestor (índice agrupado em Diarista até homologação).
                    </span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ajudante {!isRegisteredCollabId(driverId) ? <span className="text-red-500 font-extrabold">* (Obrigatório sem motorista cadastrado)</span> : '(Opcional)'}
                  </label>
                  <select
                    required={!isRegisteredCollabId(driverId)}
                    value={helperId}
                    onChange={(e) => setHelperId(e.target.value)}
                    className={`w-full text-sm rounded-lg p-2.5 text-slate-900 focus:outline-none focus:ring-2 ${
                      !isRegisteredCollabId(driverId) && !isRegisteredCollabId(helperId)
                        ? 'bg-red-50 border-red-300 focus:ring-red-500 border-2'
                        : 'bg-slate-50 border border-slate-200 focus:ring-amber-500'
                    }`}
                  >
                    <option value="">Selecione...</option>
                    <option value="solicitar_cadastro">⚠️ Não localizado (Solicitar Cadastro)...</option>
                    {registeredAjudantes.map(d => (
                      <option key={d.id} value={d.id}>{d.name} ({d.id})</option>
                    ))}
                  </select>
                </div>

                {helperId === 'solicitar_cadastro' && (
                  <div className="space-y-1 animate-fade-in bg-amber-50/30 p-3 rounded-lg border border-amber-200">
                    <label className="block text-xxs font-bold text-amber-850 uppercase">
                      Solicitar Cadastro de Ajudante - Nome Temporário *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: JOÃO BATISTA DOS SANTOS"
                      value={tempHelperName}
                      onChange={(e) => setTempHelperName(e.target.value.toUpperCase())}
                      className="w-full text-sm bg-white border border-slate-200 rounded-lg p-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 uppercase font-bold"
                    />
                    <span className="text-[10px] text-amber-700 font-medium block">
                      Será gerado um registro temporário para o gestor homologar posteriormente.
                    </span>
                  </div>
                )}

                {!isRegisteredCollabId(driverId) && !isRegisteredCollabId(helperId) && (
                  <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-800 flex items-start space-x-2">
                    <Lock className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Bloqueio de Conferência:</strong> Selecione pelo menos um <strong>Motorista</strong> ou um <strong>Ajudante</strong> cadastrado na plataforma para liberar a conferência.
                    </span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!isRegisteredCollabId(driverId) && !isRegisteredCollabId(helperId)}
                  className={`w-full font-semibold py-3 px-4 rounded-lg shadow-md transition-all flex items-center justify-center space-x-2 ${
                    !isRegisteredCollabId(driverId) && !isRegisteredCollabId(helperId)
                      ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                      : 'bg-slate-900 hover:bg-slate-800 text-white hover:shadow-lg cursor-pointer'
                  }`}
                >
                  <Play className="h-4 w-4 text-amber-500" />
                  <span>Iniciar Conferência Física</span>
                </button>
              </form>
            </div>

            {/* QUICK NOTIFICATIONS STATUS CLEAR */}
            {fiscalAlerts.length > 0 && (
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 flex justify-between items-center text-xs">
                <span className="text-slate-500 font-medium">Alerta de baixa fiscal ativo ({fiscalAlerts.length})</span>
                <button 
                  onClick={handleClearAllAlerts}
                  className="text-red-600 hover:text-red-700 font-bold uppercase text-[10px]"
                >
                  Limpar Histórico de Alertas
                </button>
              </div>
            )}
          </div>

        </div>
      ) : (
        /* ACTIVE CONFERÊNCIA EM ANDAMENTO */
        <div className="space-y-8" id="active_audit_panel">
          
          {(() => {
            const currentInAudits = audits.find(a => a.id === activeSession.id);
            const hasConflict = currentInAudits &&
                                currentInAudits.updatedAt &&
                                loadedSessionTime &&
                                currentInAudits.updatedAt !== loadedSessionTime &&
                                currentInAudits.lastUpdatedBy !== currentUser.name;

            if (hasConflict) {
              return (
                <div className="bg-amber-500/15 border-l-4 border-amber-500 rounded-xl p-4 text-slate-900 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 shadow-md animate-fade-in animate-pulse-slow" id="concurrency_conflict_banner">
                  <div className="flex items-start space-x-3">
                    <AlertTriangle className="h-5 w-5 text-amber-600 mt-0.5 shrink-0 animate-bounce" />
                    <div>
                      <strong className="text-amber-900 block font-bold text-xs uppercase tracking-wide">⚠️ Atenção: Conflito de Edição de Rede</strong>
                      <p className="text-xxs text-slate-700 mt-0.5 font-sans leading-relaxed">
                        Este mapa de rota foi atualizado por <strong>{currentInAudits.lastUpdatedBy || 'outro usuário'}</strong> às <strong>{new Date(currentInAudits.updatedAt!).toLocaleTimeString()}</strong>. Para evitar que suas alterações locais apaguem as dele, clique em "Sincronizar com a Rede" para carregar os dados mais recentes.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      handleOpenSession(currentInAudits);
                    }}
                    className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] uppercase rounded-lg transition shrink-0 shadow-sm"
                  >
                    Sincronizar com a Rede
                  </button>
                </div>
              );
            }
            return null;
          })()}

          {/* Header Info Panel */}
          <div className="bg-slate-900 text-white p-6 rounded-xl border border-slate-800 flex flex-col md:flex-row justify-between items-start md:items-center shadow-lg gap-4">
            <div className="space-y-1">
              <span className="text-xs text-amber-500 font-mono tracking-widest uppercase font-bold">
                PROCESSO DE CONFERÊNCIA EM ANDAMENTO
              </span>
              <div className="flex items-center space-x-3">
                <h2 className="text-2xl font-sans font-bold tracking-tight">
                  {activeSession.routeMap}
                </h2>
                <span className="bg-slate-800 text-slate-300 font-mono text-xs px-2.5 py-0.5 rounded border border-slate-700">
                  {activeSession.plate} {activeSession.exchangePlate ? `🔄 ${activeSession.exchangePlate}` : ''}
                </span>
                {activeSession.status === 'reconferencia' && (
                  <span className="bg-red-600 text-white border border-red-500 text-[10px] font-bold px-2.5 py-0.5 rounded-full animate-pulse uppercase">
                    DIVERGÊNCIA IDENTIFICADA
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-400 mt-1 flex flex-wrap gap-x-4">
                <span><strong>Motorista:</strong> {getDriverName(activeSession.driverId)}</span>
                <span>•</span>
                <span><strong>Ajudante:</strong> {getHelperName(activeSession.helperId)}</span>
                <span>•</span>
                <span><strong>KM Chegada:</strong> {activeSession.arrivalKm}</span>
              </div>
            </div>

            {/* Timer Block */}
            <div className="flex items-center space-x-3 bg-slate-850 p-3 rounded-lg border border-slate-800 self-stretch md:self-auto justify-between md:justify-start">
              <div className="flex items-center space-x-2">
                <Clock className="h-5 w-5 text-amber-500" />
                <div>
                  <span className="text-xxs text-slate-400 block font-sans">TEMPO DECORRIDO</span>
                  <span className="font-mono text-xl font-bold tracking-wider text-amber-400">
                    <SessionStopwatch
                      isSuspended={activeSession.isSuspended}
                      totalCountingDurationMs={activeSession.totalCountingDurationMs}
                      lastTimerStart={activeSession.lastTimerStart}
                    />
                  </span>
                </div>
              </div>
              <div className="flex space-x-1.5">
                <button
                  type="button"
                  onClick={() => setShowSuspensionModal(true)}
                  className="text-[10px] bg-red-600/20 text-red-400 hover:bg-red-600 hover:text-white px-2.5 py-1.5 rounded-lg transition border border-red-500/30 cursor-pointer font-bold font-sans"
                >
                  Pausa
                </button>
                <button
                  type="button"
                  onClick={handleExitSession}
                  className="text-[10px] bg-slate-800 text-slate-300 hover:text-white px-2.5 py-1.5 rounded-lg transition border border-slate-700 cursor-pointer font-sans"
                >
                  Sair (Salvar)
                </button>
              </div>
            </div>
          </div>

          {/* Blitz de Refugo warning banner */}
          {isActiveSessionBlitz && (
            <div className="bg-red-50 border-l-4 border-red-600 rounded-xl p-5 text-slate-950 shadow-xs space-y-3" id="blitz_warning_banner">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div className="flex items-start space-x-3">
                  <AlertCircle className="h-6 w-6 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-red-900 block font-sans text-sm uppercase tracking-wider font-bold">
                      🚨 VEÍCULO EM BLITZ DE REFUGO OBRIGATÓRIA 🚨
                    </strong>
                    <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                      Este mapa está marcado em <strong>Blitz de Refugo</strong>. É obrigatório realizar o apontamento de refugo na seção <strong>"Refugo & Avarias de Ativos de Giro"</strong> e permanecer travado por no mínimo <strong>10 minutos de conferência ativa</strong> para encaminhar para análise.
                    </p>
                  </div>
                </div>
                <div className="bg-white border border-red-200 rounded-xl px-3.5 py-2 shrink-0 text-center shadow-2xs">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-red-500 block font-mono">
                    Liberação (10 min)
                  </span>
                  <span className={`font-mono text-sm font-black ${isBlitzMinTimeReached ? 'text-emerald-600' : 'text-red-700'}`}>
                    <BlitzCountdownTimer
                      startTime={activeSession.startTime || activeSession.history?.[0]?.timestamp}
                      totalCountingDurationMs={activeSession.totalCountingDurationMs}
                      lastTimerStart={activeSession.lastTimerStart}
                      isSuspended={activeSession.isSuspended}
                    />
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div className={`px-3 py-2 rounded-lg border text-xs font-bold flex items-center justify-between ${
                  totalSessionRefugoQty > 0
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-white border-red-300 text-red-800'
                }`}>
                  <span>1. Apontamento de Refugo</span>
                  <span className="font-mono">
                    {totalSessionRefugoQty > 0 ? `✓ ${totalSessionRefugoQty} un` : '✗ Pendente'}
                  </span>
                </div>
                <div className={`px-3 py-2 rounded-lg border text-xs font-bold flex items-center justify-between ${
                  isBlitzMinTimeReached
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-amber-50 border-amber-300 text-amber-900'
                }`}>
                  <span>2. Tempo Mínimo (10 min)</span>
                  <span className="font-mono">
                    {isBlitzMinTimeReached ? '✓ Liberado' : '⏳ Em contagem'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Re-audit warning */}
          {activeSession.status === 'reconferencia' && (
            <div className="bg-red-50 border-l-4 border-red-600 rounded-xl p-4 text-slate-950 flex items-start space-x-3">
              <AlertTriangle className="h-5 w-5 text-red-600 mt-0.5 shrink-0" />
              <div>
                <strong className="text-red-900 block font-sans text-sm">RECONFERÊNCIA DE DIVERGÊNCIA OBRIGATÓRIA</strong>
                <p className="text-xs text-slate-700 mt-1">
                  O setor auxiliar fiscal retornou este mapa devido a contagens de produtos ou ativos de giro conflitantes. <strong>A lei interna da Pau Brasil exige evidências fotográficas das divergências físicas</strong> para instruir a emissão de vales/vouchers.
                </p>
                {activeSession.reconciliationNotes && (
                  <div className="mt-2 text-xs bg-white p-2.5 rounded border border-red-100 font-mono text-red-800 font-semibold">
                    MOTIVO DO RE-AUDIT: "{activeSession.reconciliationNotes}"
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Banner Informativo quando este for o Último Veículo Não-Pernoite do Dia */}
          {!activeSession.isPernoite && (() => {
            const sessionDateStr = activeSession.routeDate || activeSession.arrivalDate || getLocalDateStr();
            const liveSummary = getLastNonPernoiteVehicleGoalSummary({
              dateStr: sessionDateStr,
              userObj: currentUser,
              audits,
              importedRoutes,
              blitzEntries
            });
            const sessionTokens = (activeSession.unifiedMaps && activeSession.unifiedMaps.length > 0
              ? activeSession.unifiedMaps
              : (activeSession.routeMap || '').split(/[+,;]/)
            ).map(m => normalizeMapCode(m).toUpperCase()).filter(Boolean);
            const isThisLastPending =
              liveSummary.isLastNonPernoiteInProgress &&
              liveSummary.pendingLastRoute &&
              sessionTokens.includes(normalizeMapCode(liveSummary.pendingLastRoute.routeMap).toUpperCase());

            if (!isThisLastPending) return null;

            return (
              <div className="bg-indigo-50 border-l-4 border-indigo-600 rounded-xl p-4 text-slate-900 space-y-2.5" id="active_last_non_pernoite_banner">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-2">
                    <Trophy className="h-5 w-5 text-indigo-600 shrink-0" />
                    <strong className="text-indigo-950 font-sans text-xs sm:text-sm uppercase tracking-wide">
                      Último Veículo do Dia (Não Pernoite) • Parcial das 3 Metas da Liga
                    </strong>
                  </div>
                  <span className="text-[10px] font-black uppercase bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded">
                    {liveSummary.goalsMetCount} / 3 metas atingidas até agora
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  {liveSummary.goals.map(g => (
                    <div key={g.key} className="bg-white rounded-lg border border-indigo-100 px-3 py-2 flex items-center justify-between">
                      <div>
                        <span className="font-bold text-slate-800 block">{g.label}</span>
                        <span className="text-[10px] text-slate-500">{g.valueText}</span>
                      </div>
                      <span className={`text-[10px] font-black uppercase px-1.5 py-0.5 rounded ${
                        g.passed ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {g.passed ? 'Atingida' : 'Pendente'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Dual Category Grid: PA and AG */}
          {(!isRegisteredCollabId(activeSession.driverId) && !isRegisteredCollabId(activeSession.helperId)) ? (
            <div id="collab_required_banner" className="bg-white rounded-2xl border-2 border-red-300 p-6 sm:p-8 max-w-2xl mx-auto shadow-md space-y-5 animate-fade-in">
              <div className="flex items-start space-x-3">
                <div className="bg-red-100 p-2.5 rounded-xl text-red-600 shrink-0">
                  <Lock className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-sans font-bold text-base text-red-900 uppercase">
                    Conferência Bloqueada: Motorista ou Ajudante Cadastrado Obrigatório
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Esta conferência não possui nenhum motorista nem ajudante oficialmente cadastrado vinculado. Selecione pelo menos <strong>um Motorista</strong> ou <strong>um Ajudante</strong> cadastrado na plataforma abaixo para liberar a contagem física.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Motorista Cadastrado</label>
                  <select
                    value={inlineAssignDriverId}
                    onChange={(e) => setInlineAssignDriverId(e.target.value)}
                    className="w-full text-sm bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-900"
                  >
                    <option value="">Manter atual ({getDriverName(activeSession.driverId)})</option>
                    {registeredMotoristas.map(d => (
                      <option key={d.id} value={d.id}>{d.name} ({d.id})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Ajudante Cadastrado</label>
                  <select
                    value={inlineAssignHelperId}
                    onChange={(e) => setInlineAssignHelperId(e.target.value)}
                    className="w-full text-sm bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-900"
                  >
                    <option value="">Selecione um ajudante...</option>
                    {registeredAjudantes.map(d => (
                      <option key={d.id} value={d.id}>{d.name} ({d.id})</option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="button"
                disabled={!isRegisteredCollabId(inlineAssignDriverId) && !isRegisteredCollabId(inlineAssignHelperId)}
                onClick={() => {
                  const hasD = isRegisteredCollabId(inlineAssignDriverId);
                  const hasH = isRegisteredCollabId(inlineAssignHelperId);
                  if (!hasD && !hasH) return;
                  const nowStr = new Date().toISOString();
                  const updatedSession: AuditSession = {
                    ...activeSession,
                    driverId: hasD ? inlineAssignDriverId : activeSession.driverId,
                    helperId: hasH ? inlineAssignHelperId : activeSession.helperId,
                    updatedAt: nowStr,
                    lastUpdatedBy: currentUser.name
                  };
                  setActiveSession(updatedSession);
                  onSaveAudits(audits.map(a => a.id === updatedSession.id ? updatedSession : a));
                  setInlineAssignDriverId('');
                  setInlineAssignHelperId('');
                }}
                className={`w-full py-3 px-4 rounded-xl font-bold text-xs uppercase tracking-wider transition flex items-center justify-center space-x-2 ${
                  isRegisteredCollabId(inlineAssignDriverId) || isRegisteredCollabId(inlineAssignHelperId)
                    ? 'bg-red-600 hover:bg-red-700 text-white cursor-pointer shadow-sm'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Vincular Cadastro e Liberar Conferência</span>
              </button>
            </div>
          ) : activeSession.isSuspended ? (
            <div className="bg-white rounded-2xl border border-red-200 p-8 text-center space-y-6 max-w-2xl mx-auto shadow-md animate-fade-in" id="suspension_view">
              <div className="mx-auto h-16 w-16 bg-red-100 rounded-full flex items-center justify-center">
                <AlertTriangle className="h-10 w-10 text-red-600 animate-pulse" />
              </div>
              <div className="space-y-2">
                <h3 className="font-sans font-black text-2xl text-red-900 uppercase tracking-tight">CONTAGEM FÍSICA PAUSADA</h3>
                <p className="text-sm text-slate-500">
                  Este processo de contagem foi temporariamente suspenso para que você possa atender a uma demanda de urgência.
                </p>
              </div>

              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-left font-mono space-y-2">
                <div>
                  <span className="text-[10px] text-slate-400 block font-sans font-bold uppercase">MOTIVO DA PAUSA / URGÊNCIA:</span>
                  <span className="text-sm font-semibold text-slate-800 font-sans">"{activeSession.suspensionNotes || 'Nenhum motivo informado'}"</span>
                </div>
                <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-200 text-xs">
                  <div>
                    <span className="text-[10px] text-slate-400 block font-sans font-bold">Tempo acumulado:</span>
                    <span className="font-bold text-slate-700">
                      <SessionStopwatch
                        isSuspended={true}
                        totalCountingDurationMs={activeSession.totalCountingDurationMs}
                      />
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block font-sans font-bold">Pausado por:</span>
                    <span className="font-bold text-slate-700">{currentUser.name}</span>
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleUrgentResume}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-4 px-6 rounded-xl shadow-lg hover:shadow-xl transition-all flex items-center justify-center space-x-2 text-base cursor-pointer uppercase"
                >
                  <Play className="h-5 w-5 animate-pulse text-amber-300" />
                  <span>Informar Retomada do Processo</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* LEFT COLUMN: Products Finished Goods (PA) */}
            <div className="lg:col-span-7 space-y-6">
              
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
                <div className="border-b border-slate-100 pb-4 mb-4">
                  <h3 className="font-sans font-bold text-lg text-slate-900 flex items-center space-x-2">
                    <span className="bg-[#0f35a9] text-white text-xs px-2.5 py-0.5 rounded-full font-sans uppercase font-extrabold">PA</span>
                    <span>Produtos Acabados</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">Insira os produtos e as quantidades aferidas às cegas.</p>
                </div>

                {/* Add Item Form */}
                <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 mb-6 space-y-3">
                  <span className="text-xxs font-bold text-slate-400 uppercase tracking-wider block">Adicionar Produto à Lista</span>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-7 relative">
                      <label className="block text-xxs font-semibold text-slate-600 mb-1">Pesquisar por Código ou Descrição</label>
                      <div className="relative">
                        <input
                          type="text"
                          placeholder="Digite para pesquisar..."
                          value={productSearch}
                          onChange={(e) => {
                            setProductSearch(e.target.value);
                            setSelectedProductCode('');
                          }}
                          className="w-full text-xs bg-white border border-slate-200 rounded p-2.5 pl-8 focus:outline-none"
                        />
                        <Search className="absolute left-2.5 top-3 h-3.5 w-3.5 text-slate-400" />
                      </div>

                      {/* Search Autocomplete List */}
                      {productSearch && !selectedProductCode && (
                        <div className="absolute z-20 left-0 right-0 bg-white border border-slate-200 rounded-b-lg shadow-lg max-h-48 overflow-y-auto mt-1">
                          {filteredProducts.length === 0 ? (
                            <div className="p-3 text-xxs text-slate-400 text-center">Nenhum produto cadastrado encontrado</div>
                          ) : (
                            filteredProducts.map(p => (
                              <button
                                type="button"
                                key={p.code}
                                onClick={() => {
                                  setSelectedProductCode(p.code);
                                  setProductSearch(`[${p.code}] ${p.description}`);
                                }}
                                className="w-full text-left px-3 py-2 text-xxs hover:bg-slate-50 border-b border-slate-100 flex justify-between items-center cursor-pointer"
                              >
                                <span>{p.description}</span>
                                <span className="font-mono text-slate-400 font-bold bg-slate-100 px-1.5 py-0.5 rounded text-[10px]">{p.code}</span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-xxs font-semibold text-slate-600 mb-1">Qtd Férrea <span className="text-red-500 font-extrabold">*</span></label>
                      <input
                        type="number"
                        min="0"
                        placeholder="Qtd"
                        value={productQtyToAdd}
                        onChange={(e) => setProductQtyToAdd(e.target.value === '' ? '' : Number(e.target.value))}
                        className="w-full text-xs bg-white border border-slate-200 rounded p-2.5 text-center font-bold focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        onClick={handleAddProductToSession}
                        className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-2.5 px-2 rounded flex items-center justify-center space-x-1 text-xs cursor-pointer shadow-sm"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Products Checked Table */}
                {visibleItems.length === 0 ? (
                  <div className="text-center py-10 bg-slate-50 rounded-lg border border-dashed border-slate-300">
                    <ClipboardCheck className="h-10 w-10 text-slate-300 mx-auto mb-2" />
                    <p className="text-xs text-slate-500 font-medium">Contagem de PA vazia. Adicione os produtos acabados que retornaram de rota.</p>
                  </div>
                ) : (
                  <div>
                    {isMobileViewport ? (
                    /* MOBILE VIEW (card list) */
                    <div className="space-y-3">
                      {visibleItems.map((item) => {
                        const isReconferindo = activeSession.status === 'reconferencia';
                        const difference = isReconferindo 
                          ? ((item.rePhysicalQty ?? 0) - (item.fiscalQty ?? 0))
                          : ((item.physicalQty ?? 0) - (item.fiscalQty ?? 0));

                        return (
                          <div 
                            key={item.productCode} 
                            className={`p-4 rounded-xl border bg-white shadow-xs space-y-3 transition-all ${
                              isReconferindo ? 'border-red-200 bg-red-50/5' : 'border-slate-200'
                            }`}
                            id={`pa-mobile-card-${item.productCode}`}
                          >
                            {/* Header: Code & Description & Delete Action */}
                            <div className="flex justify-between items-start gap-2.5">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                                  <span className="inline-block font-mono text-[9px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded font-black">
                                    SKU {item.productCode}
                                  </span>
                                  {isReconferindo && (
                                    <span className="inline-block font-sans text-[8px] bg-red-100 text-red-700 font-extrabold px-1.5 py-0.5 rounded uppercase tracking-wider animate-pulse">
                                      Recontar
                                    </span>
                                  )}
                                </div>
                                <h4 className="font-sans font-extrabold text-slate-900 text-xs leading-tight break-words">
                                  {item.productDescription}
                                </h4>
                              </div>
                              
                              {/* Delete button: larger touch target, colored icon */}
                              <button
                                type="button"
                                onClick={() => handleRemoveProduct(item.productCode)}
                                className="text-red-500 hover:text-red-700 bg-red-50 active:bg-red-100 p-2.5 rounded-lg transition cursor-pointer shrink-0 border border-red-200/50"
                                title="Excluir produto"
                                id={`pa-mobile-delete-${item.productCode}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                            
                            {/* Detailed Info Grid */}
                            <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-slate-150">
                              {/* Column 1: Expected/Fiscal */}
                              <div className="bg-slate-50 border border-slate-200 p-1.5 rounded text-center">
                                <span className="block text-[8px] text-slate-500 font-black uppercase tracking-wider mb-0.5">Nota (Fisc)</span>
                                <span className="font-mono text-xs font-bold text-slate-700">
                                  {item.fiscalQty ?? 0}
                                </span>
                              </div>

                              {/* Column 2: First Count / Old count */}
                              <div className="bg-amber-50/50 border border-amber-200 p-1.5 rounded text-center">
                                <span className="block text-[8px] text-amber-700 font-black uppercase tracking-wider mb-0.5">Contagem 1</span>
                                <span className="font-mono text-xs font-bold text-amber-800">
                                  {item.physicalQty}
                                </span>
                              </div>

                              {/* Column 3: Status / Difference */}
                              <div className={`p-1.5 rounded border text-center ${
                                difference === 0 
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800' 
                                  : 'bg-red-50 border-red-200 text-red-800'
                              }`}>
                                <span className="block text-[8px] font-black uppercase tracking-wider mb-0.5">Dif.</span>
                                <span className="font-mono text-xs font-bold">
                                  {difference > 0 ? `+${difference}` : difference}
                                </span>
                              </div>
                            </div>

                            {/* Quantity Input Area */}
                            <div className="pt-2">
                              {isReconferindo ? (
                                <div className="space-y-1">
                                  <label className="block text-[9px] text-red-600 font-black uppercase tracking-wide">
                                    Novo Recount (Quantidade Correta) *
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    placeholder="Informe o recount..."
                                    value={
                                      recountDrafts[`pa_${item.productCode}`] !== undefined
                                        ? recountDrafts[`pa_${item.productCode}`]
                                        : (item.rePhysicalQty !== undefined ? item.rePhysicalQty : (item.physicalQty ?? 0))
                                    }
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      const draftKey = `pa_${item.productCode}`;
                                      setRecountDrafts(prev => ({ ...prev, [draftKey]: raw }));
                                      if (raw.trim() !== '') {
                                        const parsed = Math.max(0, Number(raw) || 0);
                                        handleUpdateProductQty(item.productCode, parsed);
                                      }
                                    }}
                                    onBlur={() => {
                                      const draftKey = `pa_${item.productCode}`;
                                      setRecountDrafts(prev => {
                                        if (prev[draftKey] === undefined) return prev;
                                        const next = { ...prev };
                                        delete next[draftKey];
                                        return next;
                                      });
                                    }}
                                    className="w-full text-xs bg-white border border-red-300 rounded-lg p-2.5 text-center font-bold focus:outline-none focus:ring-2 focus:ring-red-500 font-sans"
                                    id={`pa-mobile-recount-${item.productCode}`}
                                  />
                                </div>
                              ) : (
                                <div className="space-y-1">
                                  <label className="block text-[9px] text-slate-600 font-black uppercase tracking-wide">
                                    Quantidade Férrea Aferida *
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    value={item.physicalQty}
                                    onChange={(e) => handleUpdateProductQty(item.productCode, Number(e.target.value) || 0)}
                                    className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-center font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
                                    id={`pa-mobile-qty-${item.productCode}`}
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    ) : (
                    /* DESKTOP VIEW (table) */
                    <div className="border border-slate-100 rounded-lg overflow-x-auto shadow-xs">
                      <table className="min-w-full divide-y divide-slate-100 text-left">
                        <thead className="bg-slate-50">
                          <tr>
                            <th className="px-4 py-2 font-sans font-bold text-xxs text-slate-500 uppercase tracking-wider">Cód / Descrição</th>
                            <th className="px-4 py-2 font-sans font-bold text-xxs text-slate-500 uppercase tracking-wider text-center w-28">
                              {activeSession.status === 'reconferencia' ? 'Antigo' : 'Quantidade'}
                            </th>
                            {activeSession.status === 'reconferencia' && (
                              <th className="px-4 py-2 font-sans font-bold text-xxs text-slate-500 uppercase tracking-wider text-center w-28 bg-red-50 text-red-950">
                                Novo Recount *
                              </th>
                            )}
                            <th className="px-4 py-2 w-12"></th>
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-slate-100">
                          {visibleItems.map((item) => (
                            <tr key={item.productCode} className="hover:bg-slate-50 transition-colors">
                              <td className="px-4 py-2.5">
                                <span className="font-mono text-[10px] text-slate-400 bg-slate-100 px-1 py-0.5 rounded font-bold mr-2">{item.productCode}</span>
                                <span className="font-sans font-semibold text-slate-800 text-xs">{item.productDescription}</span>
                              </td>
                              <td className="px-4 py-2.5 text-center">
                                {activeSession.status === 'reconferencia' ? (
                                  <span className="font-mono text-xs font-bold text-slate-500 bg-slate-100 px-2 py-1 rounded">
                                    {item.physicalQty}
                                  </span>
                                ) : (
                                  <input
                                    type="number"
                                    min="0"
                                    value={item.physicalQty}
                                    onChange={(e) => handleUpdateProductQty(item.productCode, Number(e.target.value) || 0)}
                                    className="w-20 text-xs bg-slate-50 border border-slate-200 rounded p-1 text-center font-bold focus:outline-none focus:ring-1 focus:ring-amber-500"
                                    id={`pa-desktop-qty-${item.productCode}`}
                                  />
                                )}
                              </td>
                              {activeSession.status === 'reconferencia' && (
                                <td className="px-4 py-2.5 text-center bg-red-50/20">
                                  <input
                                    type="number"
                                    min="0"
                                    placeholder="Recount"
                                    value={
                                      recountDrafts[`pa_${item.productCode}`] !== undefined
                                        ? recountDrafts[`pa_${item.productCode}`]
                                        : (item.rePhysicalQty !== undefined ? item.rePhysicalQty : (item.physicalQty ?? 0))
                                    }
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      const draftKey = `pa_${item.productCode}`;
                                      setRecountDrafts(prev => ({ ...prev, [draftKey]: raw }));
                                      if (raw.trim() !== '') {
                                        const parsed = Math.max(0, Number(raw) || 0);
                                        handleUpdateProductQty(item.productCode, parsed);
                                      }
                                    }}
                                    onBlur={() => {
                                      const draftKey = `pa_${item.productCode}`;
                                      setRecountDrafts(prev => {
                                        if (prev[draftKey] === undefined) return prev;
                                        const next = { ...prev };
                                        delete next[draftKey];
                                        return next;
                                      });
                                    }}
                                    className="w-20 text-xs bg-white border border-red-200 rounded p-1 text-center font-bold focus:outline-none focus:ring-1 focus:ring-red-500 font-sans"
                                    id={`pa-desktop-recount-${item.productCode}`}
                                  />
                                </td>
                              )}
                              <td className="px-4 py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveProduct(item.productCode)}
                                  className="text-slate-400 hover:text-red-600 transition p-1 cursor-pointer"
                                  id={`pa-desktop-delete-${item.productCode}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    )}
                  </div>
                )}
              </div>

              {/* Card de Trocas */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
                <div className="border-b border-slate-100 pb-4 mb-4">
                  <h3 className="font-sans font-bold text-base text-slate-900 flex items-center space-x-2">
                    <span className="bg-purple-600 text-white text-xxs font-sans uppercase font-extrabold px-2 py-0.5 rounded-full">TROCA</span>
                    <span>Trocas de PA (Opcional)</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Se houver produtos de troca (avariados que retornaram na rota), adicione-os na lista abaixo para registrar as evidências fotográficas.
                  </p>
                </div>

                {/* Add Exchange Form */}
                <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 mb-6 space-y-3">
                  <span className="text-xxs font-bold text-slate-400 uppercase tracking-wider block">Adicionar Troca à Lista</span>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-7 relative">
                      <label className="block text-xxs font-semibold text-slate-600 mb-1">Pesquisar por Código ou Descrição</label>
                      <div className="relative">
                        <input
                          type="text"
                          placeholder="Digite para pesquisar produto..."
                          value={exchangeSearch}
                          onChange={(e) => {
                            setExchangeSearch(e.target.value);
                            setSelectedExchangeProductCode('');
                          }}
                          className="w-full text-xs bg-white border border-slate-200 rounded p-2.5 pl-8 focus:outline-none focus:ring-1 focus:ring-purple-500"
                        />
                        <Search className="absolute left-2.5 top-3 h-3.5 w-3.5 text-slate-400" />
                      </div>

                      {/* Autocomplete List */}
                      {exchangeSearch && !selectedExchangeProductCode && (
                        <div className="absolute z-20 left-0 right-0 bg-white border border-slate-200 rounded-b-lg shadow-lg max-h-48 overflow-y-auto mt-1">
                          {filteredExchangeProducts.length === 0 ? (
                            <div className="p-3 text-xxs text-slate-400 text-center">Nenhum produto encontrado</div>
                          ) : (
                            filteredExchangeProducts.map(p => (
                              <button
                                type="button"
                                key={p.code}
                                onClick={() => {
                                  setSelectedExchangeProductCode(p.code);
                                  setExchangeSearch(`[${p.code}] ${p.description}`);
                                }}
                                className="w-full text-left px-3 py-2 text-xxs hover:bg-slate-50 border-b border-slate-100 flex justify-between items-center cursor-pointer"
                              >
                                <span>{p.description}</span>
                                <span className="font-mono text-slate-400 font-bold bg-slate-100 px-1.5 py-0.5 rounded text-[10px]">{p.code}</span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-xxs font-semibold text-slate-600 mb-1">Qtd Troca <span className="text-red-500 font-extrabold">*</span></label>
                      <input
                        type="number"
                        min="1"
                        placeholder="Qtd"
                        value={exchangeQtyToAdd}
                        onChange={(e) => setExchangeQtyToAdd(e.target.value === '' ? '' : Number(e.target.value))}
                        className="w-full text-xs bg-white border border-slate-200 rounded p-2.5 text-center font-bold focus:outline-none focus:ring-1 focus:ring-purple-500"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        onClick={handleAddExchangeToSession}
                        className="w-full bg-purple-600 hover:bg-purple-700 text-white font-bold py-2.5 px-2 rounded flex items-center justify-center space-x-1 text-xs cursor-pointer shadow-sm transition"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Table of Exchanges */}
                {!(activeSession.exchanges || []).filter(e => e.type === 'TROCA').length ? (
                  <div className="text-center py-8 bg-slate-50 rounded-lg text-slate-400 text-xs border border-dashed border-slate-300">
                    Nenhuma troca registrada para esta rota. (Opcional)
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="border border-slate-100 rounded-lg overflow-x-auto shadow-xs">
                      <table className="min-w-full divide-y divide-slate-100 text-left">
                        <thead className="bg-slate-50">
                          <tr>
                            <th className="px-4 py-2 font-sans font-bold text-xxs text-slate-500 uppercase tracking-wider">Cód / Descrição</th>
                            <th className="px-4 py-2 font-sans font-bold text-xxs text-slate-500 uppercase tracking-wider text-center w-20">Qtd</th>
                            <th className="px-4 py-2 w-16"></th>
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-slate-100">
                          {(activeSession.exchanges || [])
                            .filter(e => e.type === 'TROCA')
                            .map((item) => {
                              return (
                                <tr key={item.productCode} className="hover:bg-slate-50 transition-colors">
                                  <td className="px-4 py-2.5">
                                    <span className="font-mono text-[10px] text-purple-700 bg-purple-50 px-1 py-0.5 rounded font-bold mr-2">{item.productCode}</span>
                                    <span className="font-sans font-semibold text-slate-800 text-xs">{item.productDescription}</span>
                                  </td>
                                  <td className="px-4 py-2.5 text-center font-mono text-xs font-bold text-slate-700">
                                    {item.qty}
                                  </td>
                                  <td className="px-4 py-2.5 text-right">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteExchangeFromSession(item.productCode)}
                                      className="text-red-500 hover:bg-red-50 p-1.5 rounded transition cursor-pointer"
                                      title="Excluir troca"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>

                    {/* Single Combined Photo Capture Section for all swaps gathered together */}
                    {(() => {
                      const exPhoto = sessionPhotos.find(p => p.itemCode === 'TROCAS_REUNIDAS' && p.type === 'troca_reposicao');
                      return (
                        <div className="bg-purple-50/45 rounded-xl border border-purple-100 p-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <div className="space-y-0.5">
                              <h5 className="font-sans font-bold text-slate-900 text-xs">📸 Foto das Trocas Reunidas</h5>
                              <p className="text-[10px] text-slate-500">Agrupe todas as trocas listadas acima em um só local e bata uma única foto de prova das mesmas juntas.</p>
                            </div>
                            {exPhoto && (
                              <span className="bg-green-100 text-green-800 text-[9px] font-bold px-2 py-0.5 rounded-full">✓ Foto Salva</span>
                            )}
                          </div>

                          <div className="flex items-center space-x-4">
                            {exPhoto ? (
                              <div className="relative w-24 h-24 rounded-lg border border-purple-200 overflow-hidden bg-slate-100 shadow-sm flex-shrink-0">
                                <img src={exPhoto.photoUrl} alt="Trocas Reunidas" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                <button
                                  type="button"
                                  onClick={() => handleDeletePhoto(exPhoto.id)}
                                  className="absolute top-1 right-1 bg-red-600 hover:bg-red-700 text-white p-1 rounded-full shadow-md transition cursor-pointer"
                                  title="Remover foto"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            ) : (
                              <div className="w-24 h-24 rounded-lg border-2 border-dashed border-purple-200 bg-purple-50/30 flex flex-col items-center justify-center text-purple-400 flex-shrink-0">
                                <Camera className="h-6 w-6 stroke-1 mb-1" />
                                <span className="text-[9px] font-medium font-sans">Sem Foto</span>
                              </div>
                            )}

                            <div className="flex-1 space-y-2">
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => startWebcam('troca_reposicao', 'TROCAS_REUNIDAS')}
                                  className="bg-purple-600 hover:bg-purple-700 text-white font-bold py-1.5 px-3 rounded-lg text-xs flex items-center space-x-1.5 cursor-pointer transition shadow-3xs"
                                >
                                  <Camera className="h-3.5 w-3.5" />
                                  <span>{exPhoto ? 'Bater Nova Foto' : 'Bater Foto Reunida'}</span>
                                </button>

                                <label className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold py-1.5 px-3 rounded-lg text-xs flex items-center space-x-1.5 cursor-pointer transition shadow-3xs">
                                  <Upload className="h-3.5 w-3.5 text-slate-500" />
                                  <span>Anexar Foto</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    capture="environment"
                                    onChange={(e) => handleFileUpload(e, 'troca_reposicao')}
                                    className="hidden"
                                  />
                                </label>
                              </div>
                              <p className="text-[9px] text-slate-400 italic">Formato aceito: JPEG/PNG de até 15MB. A imagem será comprimida automaticamente para auditoria rápida.</p>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>

              {/* REQUIRED PHOTO EVIDENCE WORKSPACE: TWO ALIGNED BALLOON CARDS */}
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  
                  {/* BALLOON 1: Evidência PA (Produto Acabado) */}
                  <div className="bg-amber-50/20 rounded-xl shadow-xs border border-amber-200 p-5 space-y-4 relative flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center space-x-1.5">
                        <span className="bg-amber-600 text-white text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded shadow-2xs">PA</span>
                        <h4 className="font-sans font-bold text-slate-900 text-xs uppercase tracking-wider">Evidência PA (Produto Acabado)</h4>
                      </div>
                      <p className="text-[10px] text-slate-500">Registre divergências de caixas quebradas, sobra de produto ou falta física de PA.</p>
                      
                      <div className="space-y-2.5 pt-2">
                        <div>
                          <label className="block text-[9px] font-bold text-slate-600 uppercase mb-1">Selecione o Produto Acabado</label>
                          <select
                            value={paSelectedCode}
                            onChange={e => setPaSelectedCode(e.target.value)}
                            className="w-full text-xs p-2 bg-white border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-amber-500 font-sans"
                          >
                            <option value="Geral / PA">Geral / Produto Acabado</option>
                            {visibleItems.map(i => (
                              <option key={i.productCode} value={i.productCode}>
                                {i.productDescription} ({i.productCode})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[9px] font-bold text-slate-600 uppercase mb-1 font-sans">Observação de Divergência PA <span className="text-red-500 font-extrabold">*</span></label>
                          <input
                            type="text"
                            placeholder="Ex: Amassados / Sobra de 5 un na caixa"
                            value={paComment}
                            onChange={e => setPaComment(e.target.value)}
                            className="w-full text-xs p-2 bg-white border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-amber-500"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => startWebcam('pa')}
                        className="bg-[#0f35a9] hover:bg-blue-800 text-white font-bold py-2 px-2.5 rounded text-[10px] flex items-center justify-center space-x-1 cursor-pointer transition shadow-2xs"
                      >
                        <Camera className="h-3.5 w-3.5 text-amber-400" />
                        <span>Câmera PA</span>
                      </button>
                      
                      <label className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold py-2 px-2.5 rounded text-[10px] flex items-center justify-center space-x-1 cursor-pointer transition text-center shadow-2xs">
                        <Upload className="h-3.5 w-3.5 text-slate-600" />
                        <span>Anexar (Multi)</span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={e => handleFileUpload(e, 'pa')}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>

                  {/* BALLOON 2: Evidência AG (Ativo de Giro) */}
                  <div className="bg-blue-50/20 rounded-xl shadow-xs border border-blue-200 p-5 space-y-4 relative flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center space-x-1.5">
                        <span className="bg-blue-600 text-white text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded shadow-2xs">AG</span>
                        <h4 className="font-sans font-bold text-slate-900 text-xs uppercase tracking-wider">Evidência AG (Ativo de Giro)</h4>
                      </div>
                      <p className="text-[10px] text-slate-500">Comprovação fotográfica de Garrafeiras, Chapatex quebrados ou divergência AG.</p>
                      
                      <div className="space-y-2.5 pt-2">
                        <div>
                          <label className="block text-[9px] font-bold text-slate-600 uppercase mb-1">Selecione o Ativo de Giro</label>
                          <select
                            value={agSelectedId}
                            onChange={e => setAgSelectedId(e.target.value)}
                            className="w-full text-xs p-2 bg-white border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-500 font-sans"
                          >
                            <option value="Geral / AG">Geral / Ativo de Giro</option>
                            {activeSession.assets.map(a => {
                              const code = getAssetCode(a.assetId, a.assetName);
                              const displayName = code ? `[${code}] ${getAssetCanonicalName(code) || a.assetName}` : a.assetName;
                              return (
                                <option key={a.assetId} value={a.assetId}>
                                  {displayName}
                                </option>
                              );
                            })}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[9px] font-bold text-slate-600 uppercase mb-1 font-sans">Observação de Divergência AG <span className="text-red-500 font-extrabold">*</span></label>
                          <input
                            type="text"
                            placeholder="Ex: 2 Garrafeiras 1L quebradas / Sem Chapatex"
                            value={agComment}
                            onChange={e => setAgComment(e.target.value)}
                            className="w-full text-xs p-2 bg-white border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => startWebcam('ag')}
                        className="bg-[#0f35a9] hover:bg-blue-800 text-white font-bold py-2 px-2.5 rounded text-[10px] flex items-center justify-center space-x-1 cursor-pointer transition shadow-2xs"
                      >
                        <Camera className="h-3.5 w-3.5 text-amber-400" />
                        <span>Câmera AG</span>
                      </button>
                      
                      <label className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold py-2 px-2.5 rounded text-[10px] flex items-center justify-center space-x-1 cursor-pointer transition text-center shadow-2xs">
                        <Upload className="h-3.5 w-3.5 text-slate-600" />
                        <span>Anexar (Multi)</span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={e => handleFileUpload(e, 'ag')}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>

                </div>

                {/* Webcam Live Capture / Simulator block (Floating Modal Overlay for Pristine UX) */}
                {showWebcam && (
                  <div className="fixed inset-0 bg-black/85 backdrop-blur-xs z-[9999] flex items-center justify-center p-2 sm:p-4 overflow-hidden">
                    <div className="bg-slate-950 p-4 sm:p-6 rounded-2xl border border-slate-800 max-w-md w-full space-y-3.5 sm:space-y-4 flex flex-col items-center shadow-2xl relative max-h-[92dvh] overflow-y-auto animate-in fade-in zoom-in-95 duration-200">
                      <div className="flex items-center justify-between w-full pb-2 border-b border-slate-800">
                        <div className="flex items-center space-x-2">
                          <span className="h-2.5 w-2.5 rounded-full bg-red-600 animate-pulse" />
                          <span className="text-xs font-bold text-slate-300 uppercase tracking-wider font-sans">
                            {isWebcamSimulated ? 'Simulador Digital Ambev Ativo (Sandbox)' : 'Câmera do Dispositivo Ativa'}
                          </span>
                        </div>
                        <span className="text-[10px] bg-amber-500/10 text-amber-400 px-2 py-0.5 rounded border border-amber-500/20 uppercase font-extrabold font-mono">
                          {webcamTargetRefugo ? 'Alvo: Refugo' :
                           webcamTarget === 'pa' ? 'Alvo: PA' :
                           webcamTarget === 'troca_reposicao' ? 'Alvo: Troca/Rep' : 'Alvo: AG'}
                        </span>
                      </div>

                      {isWebcamSimulated ? (
                        <div className="w-full aspect-video bg-slate-900 rounded-lg flex flex-col items-center justify-center border border-slate-800 relative overflow-hidden group">
                          <Sparkles className="h-8 w-8 text-amber-400 animate-bounce mb-2" />
                          <span className="text-xs font-bold text-white text-center px-4 font-sans uppercase tracking-tight">Visualização da Carga de Retorno</span>
                          <span className="text-[10px] text-slate-400 text-center px-4 mt-1">Pronto para simular registro fotográfico do mapa {activeSession.routeMap}</span>
                          <div className="absolute bottom-2 left-2 right-2 text-center text-[8px] font-mono text-slate-500 bg-black/50 py-1 rounded">
                            Foco Inteligente Automático Ativo
                          </div>
                        </div>
                      ) : (
                        <video ref={videoRef} autoPlay playsInline className="w-full rounded-lg border border-slate-800 aspect-video bg-slate-900" />
                      )}

                      {errorMsg && (
                        <p className="text-xxs font-semibold text-red-500 bg-red-500/10 p-2.5 rounded-lg w-full text-center border border-red-500/20">{errorMsg}</p>
                      )}

                      <div className="flex space-x-3 w-full">
                        <button
                          type="button"
                          onClick={handleCaptureSnapshot}
                          className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold py-2.5 px-4 rounded-xl transition flex items-center justify-center space-x-1.5 cursor-pointer shadow-md"
                        >
                          <Camera className="h-4 w-4 text-amber-300" />
                          <span>Capturar Foto</span>
                        </button>
                        <button
                          type="button"
                          onClick={stopWebcamStream}
                          className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs py-2.5 px-4 rounded-xl cursor-pointer transition border border-slate-700 font-bold"
                        >
                          Cancelar
                        </button>
                      </div>

                      <div className="flex items-center justify-between w-full pt-2.5 border-t border-slate-900">
                        <button
                          type="button"
                          onClick={async () => {
                            if (isWebcamSimulated) {
                              try {
                                const stream = await navigator.mediaDevices.getUserMedia({ 
                                  video: { facingMode: 'environment', width: 640, height: 480 } 
                                });
                                setWebcamStream(stream);
                                setIsWebcamSimulated(false);
                                setTimeout(() => {
                                  if (videoRef.current) videoRef.current.srcObject = stream;
                                }, 150);
                              } catch (err) {
                                alert('Não foi possível acessar a câmera web do dispositivo: ' + err);
                              }
                            } else {
                              if (webcamStream) {
                                webcamStream.getTracks().forEach(track => track.stop());
                                setWebcamStream(null);
                              }
                              setIsWebcamSimulated(true);
                            }
                          }}
                          className="text-[10px] font-sans font-bold text-amber-500 hover:text-amber-400 bg-slate-900 hover:bg-slate-850 px-2.5 py-1.5 rounded-lg border border-slate-800 transition cursor-pointer flex items-center space-x-1 uppercase"
                        >
                          <span>{isWebcamSimulated ? "🔌 Forçar Câmera Real" : "🧪 Ativar Simulador"}</span>
                        </button>
                        <span className="text-[9px] text-slate-500 italic font-sans">Alternar método de captura</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Captured Evidence Gallery */}
                <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3 shadow-inner">
                  <span className="text-xxs font-bold text-slate-500 uppercase tracking-wider block">Galeria de Provas Registradas ({sessionPhotos.length})</span>
                  {sessionPhotos.length === 0 ? (
                    <p className="text-[10px] text-slate-400 italic py-6 text-center border border-dashed border-slate-300 rounded-lg bg-white">Nenhuma foto anexada a este mapa até o momento.</p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {sessionPhotos.map(photo => {
                        const isAsset = photo.type === 'ativo';
                        return (
                          <div key={photo.id} className="border border-slate-200 rounded-lg p-2 bg-white relative flex flex-col justify-between group shadow-xs">
                            <div className="relative">
                              <img 
                                src={photo.photoUrl} 
                                alt="evidência" 
                                className="w-full h-24 object-cover rounded border border-slate-100"
                                referrerPolicy="no-referrer"
                              />
                              <span className={`absolute top-1 left-1 text-[8px] font-extrabold uppercase px-1.5 py-0.5 rounded shadow-sm ${
                                photo.type === 'ativo' ? 'bg-blue-600 text-white' :
                                photo.type === 'refugo' ? 'bg-red-600 text-white' :
                                photo.type === 'troca_reposicao' ? 'bg-purple-600 text-white' :
                                'bg-amber-600 text-white'
                              }`}>
                                {photo.type === 'ativo' ? 'Ativo AG' :
                                 photo.type === 'refugo' ? 'Refugo' :
                                 photo.type === 'troca_reposicao' ? 'Troca/Rep' :
                                 'Prod PA'}
                              </span>

                              {/* Sync and Cloud Storage state overlays */}
                              <span className={`absolute bottom-1 right-1 text-[7px] font-extrabold uppercase px-1 py-0.5 rounded shadow-sm flex items-center gap-0.5 ${
                                photo.syncPending ? 'bg-amber-500 text-white animate-pulse' : 'bg-emerald-600 text-white'
                              }`} title={photo.syncPending ? "Aguardando sincronização com o Firebase Storage" : "Sincronizado e seguro na nuvem (Firebase Storage)"}>
                                {photo.syncPending ? (
                                  <>
                                    <CloudOff className="h-2 w-2" />
                                    <span>Pendente</span>
                                  </>
                                ) : (
                                  <>
                                    <Cloud className="h-2 w-2" />
                                    <Check className="h-2 w-2 stroke-[3px]" />
                                  </>
                                )}
                              </span>
                            </div>
                            <div className="mt-1.5 pt-1.5 border-t border-slate-100">
                              <span className="text-[9px] font-bold text-slate-800 block truncate" title={photo.itemCode}>
                                {photo.itemCode}
                              </span>
                              <span className="text-[8px] text-slate-400 block truncate" title={photo.itemName}>
                                {photo.itemName}
                              </span>
                            </div>
                            
                            <button
                              type="button"
                              onClick={() => handleDeletePhoto(photo.id)}
                              className="absolute top-1 right-1 bg-red-600 hover:bg-red-700 text-white p-1 rounded-full shadow-md cursor-pointer transition opacity-90"
                              title="Remover prova fotográfica"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

              </div>

            </div>

            {/* RIGHT COLUMN: Active Circulation Assets (AG) */}
            <div className="lg:col-span-5 space-y-6">
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
                <div className="border-b border-slate-100 pb-4 mb-4">
                  <h3 className="font-sans font-bold text-lg text-slate-900 flex items-center space-x-2">
                    <span className="bg-amber-500 text-slate-950 text-xs px-2.5 py-0.5 rounded-full font-sans uppercase font-extrabold">AG</span>
                    <span>Ativos de Giro (Ativos Retornados)</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">Preencha as garrafeiras, garrafas e paletes retornados.</p>
                </div>

                <div className="space-y-4">
                  {activeSession.assets.map((asset) => {
                    const isGarrafeira = asset.assetName.includes('GARRAFEIRA');
                    const isPallet = asset.assetName.includes('PALETE') || asset.assetName.includes('CHAPATEX');
                    
                    let bgBadge = 'bg-slate-100 text-slate-700';
                    if (isGarrafeira) bgBadge = 'bg-amber-50 text-amber-800 border-amber-100';
                    else if (isPallet) bgBadge = 'bg-blue-50 text-blue-800 border-blue-100';

                    const mappedCode = getAssetCode(asset.assetId, asset.assetName);
                    const canonicalName = getAssetCanonicalName(mappedCode) || asset.assetName;

                    return (
                      <div 
                        key={asset.assetId} 
                        className={`flex items-center justify-between p-3 rounded-lg border border-slate-150 hover:bg-slate-50 transition-all ${
                          activeSession.status === 'reconferencia' ? 'bg-red-50/10' : ''
                        }`}
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border ${bgBadge}`}>
                              {asset.assetName.includes('GARRAFEIRA') ? 'Garrafeira' : 
                               asset.assetName.includes('GARRAFA') ? 'Garrafa' : 'Estrutura'}
                            </span>
                            {mappedCode && (
                              <span className="font-mono text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                                {mappedCode}
                              </span>
                            )}
                          </div>
                          <span className="font-sans font-semibold text-slate-800 text-xs block pt-1">
                            {canonicalName}
                          </span>
                          {mappedCode === '863059' && (
                            <span className="text-[10px] font-bold text-indigo-600 block">
                              Auto: x23 Garrafa 300ML ({((activeSession.status === 'reconferencia' ? (asset.rePhysicalQty ?? asset.physicalQty) : asset.physicalQty) || 0) * 23} un)
                            </span>
                          )}
                          {mappedCode === '188005' && (
                            <span className="text-[10px] font-bold text-indigo-600 block">
                              Auto: x12 Garrafa 1L ({((activeSession.status === 'reconferencia' ? (asset.rePhysicalQty ?? asset.physicalQty) : asset.physicalQty) || 0) * 12} un)
                            </span>
                          )}
                          {mappedCode === '899599' && (() => {
                            const crateQty = (activeSession.status === 'reconferencia' ? (asset.rePhysicalQty ?? asset.physicalQty) : asset.physicalQty) || 0;
                            if (crateQty <= 0) {
                              return (
                                <span className="text-[10px] font-semibold text-slate-500 block">
                                  x24 garrafas/cx (escolha Âmbar ou Verde após digitar)
                                </span>
                              );
                            }
                            return (
                              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                <span className="text-[10px] font-bold text-indigo-600">
                                  x24 = {crateQty * 24} un:
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateAssetQty('27983', crateQty * 24)}
                                  className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 cursor-pointer"
                                >
                                  Aplicar Âmbar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateAssetQty('786238', crateQty * 24)}
                                  className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300 cursor-pointer"
                                >
                                  Aplicar Verde
                                </button>
                              </div>
                            );
                          })()}
                        </div>

                        <div className="flex items-center space-x-3">
                          {activeSession.status === 'reconferencia' && (
                            <div className="text-right">
                              <span className="text-xxs text-slate-400 block font-sans">Aferido</span>
                              <span className="font-mono text-xs font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                                {asset.physicalQty}
                              </span>
                            </div>
                          )}

                          <div className="text-right">
                            <span className="text-xxs font-semibold text-slate-500 block font-sans">
                              {activeSession.status === 'reconferencia' ? 'Recount' : 'Contagem'}
                            </span>
                            <input
                              type="number"
                              min="0"
                              value={
                                activeSession.status === 'reconferencia'
                                  ? (recountDrafts[`ag_${asset.assetId}`] !== undefined
                                      ? recountDrafts[`ag_${asset.assetId}`]
                                      : (asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : (asset.physicalQty ?? 0)))
                                  : (asset.physicalQty === 0 ? '' : asset.physicalQty)
                              }
                              onChange={(e) => {
                                const raw = e.target.value;
                                if (activeSession.status === 'reconferencia') {
                                  const draftKey = `ag_${asset.assetId}`;
                                  setRecountDrafts(prev => ({ ...prev, [draftKey]: raw }));
                                  if (raw.trim() !== '') {
                                    const parsed = Math.max(0, Number(raw) || 0);
                                    handleUpdateAssetQty(asset.assetId, parsed);
                                  }
                                } else {
                                  handleUpdateAssetQty(asset.assetId, raw === '' ? 0 : Number(raw));
                                }
                              }}
                              onBlur={() => {
                                if (activeSession.status === 'reconferencia') {
                                  const draftKey = `ag_${asset.assetId}`;
                                  setRecountDrafts(prev => {
                                    if (prev[draftKey] === undefined) return prev;
                                    const next = { ...prev };
                                    delete next[draftKey];
                                    return next;
                                  });
                                }
                              }}
                              className={`w-16 text-xs text-center font-bold rounded p-1.5 focus:outline-none ${
                                activeSession.status === 'reconferencia'
                                  ? 'bg-white border border-red-200 focus:ring-1 focus:ring-red-500 font-sans'
                                  : 'bg-slate-50 border border-slate-200 focus:ring-1 focus:ring-amber-500'
                              }`}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* SEÇÃO REFUGOS DE ATIVOS DE GIRO */}
              <div className={`bg-white rounded-xl border shadow-sm p-6 space-y-4 ${
                isActiveSessionBlitz && totalSessionRefugoQty <= 0
                  ? 'border-red-400 ring-2 ring-red-200'
                  : 'border-slate-200'
              }`} id="section_refugos_ag">
                <div className="border-b border-slate-100 pb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-2">
                    <span className="bg-red-500 text-white text-xs px-2.5 py-0.5 rounded-full font-sans uppercase font-extrabold">Refugos AG</span>
                    <h3 className="font-sans font-bold text-slate-950 text-sm uppercase">Refugo & Avarias de Ativos de Giro</h3>
                    {isActiveSessionBlitz && (
                      <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${
                        totalSessionRefugoQty > 0
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                          : 'bg-red-600 text-white border-red-700 animate-pulse'
                      }`}>
                        {totalSessionRefugoQty > 0 ? `✓ Blitz Apontada (${totalSessionRefugoQty} un)` : 'Obrigatório na Blitz'}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">Registro e Evidenciamento por Câmera</span>
                </div>

                <p className="text-xs text-slate-500">
                  Caso existam garrafas trincadas/quebradas, garrafeiras quebradas ou outros ativos com avaria, registre as quantidades e motivos abaixo. Tire fotos para auditoria.
                </p>

                {/* Refugo addition sub-form */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-150 space-y-4">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200">
                          <th className="pb-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider font-sans">Ativo de Giro (Retornado)</th>
                          <th className="pb-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider font-sans text-center w-28">Qtd Refugada</th>
                          <th className="pb-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider font-sans w-52">Motivo do Refugo / Avaria</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeSession.assets.map((asset) => {
                          const mappedCode = getAssetCode(asset.assetId, asset.assetName);
                          const canonicalName = getAssetCanonicalName(mappedCode) || asset.assetName;
                          
                          // Read directly from the persistent refugos array in activeSession
                          const refugoEntry = (activeSession.refugos || []).find(r => r.assetId === asset.assetId);
                          const currentQty = refugoEntry ? String(refugoEntry.qty) : '';
                          const currentReason = refugoEntry ? refugoEntry.reason : 'BICADA EXTERNA';
                          
                          return (
                            <tr key={asset.assetId} className="hover:bg-slate-100/50 transition-colors">
                              <td className="py-2.5">
                                <span className="font-sans font-semibold text-slate-800 text-xs block">
                                  {canonicalName}
                                </span>
                                {mappedCode && (
                                  <span className="font-mono text-[9px] font-bold text-slate-400 bg-slate-150 px-1 py-0.2 rounded border border-slate-200 mt-0.5 inline-block">
                                    {mappedCode}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 text-center">
                                <input
                                  type="number"
                                  min="1"
                                  value={currentQty}
                                  placeholder=""
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    handleUpdateRefugo(asset.assetId, val, currentReason);
                                  }}
                                  className="w-20 text-xs p-1.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-red-500 font-mono text-center font-bold"
                                />
                              </td>
                              <td className="py-2.5">
                                <select
                                  value={currentReason}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    handleUpdateRefugo(asset.assetId, currentQty, val);
                                  }}
                                  className="w-full text-xxs p-1.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-red-500 font-sans"
                                >
                                  <option value="BICADA EXTERNA">BICADA EXTERNA</option>
                                  <option value="BICADA INTERNA">BICADA INTERNA</option>
                                  <option value="QUEBRADA">QUEBRADA</option>
                                  <option value="SEGUNDA (OUTRAS EMPRESAS)">SEGUNDA (GARRAFAS DE OUTRAS EMPRESAS)</option>
                                  <option value="COLORAÇÃO FORA DO PADRÃO">COLORAÇÃO FORA DO PADRÃO</option>
                                  <option value="TAMPADA">TAMPADA</option>
                                  <option value="SUJIDADE INTERNA">SUJIDADE INTERNA</option>
                                  <option value="SUJIDADE EXTERNA">SUJIDADE EXTERNA</option>
                                  <option value="GARRAFEIRA QUEBRADA">GARRAFEIRA QUEBRADA</option>
                                </select>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
                    {/* Refugo Camera Integration (Multi-photo!) */}
                    <div className="space-y-2">
                      <span className="block text-[10px] font-bold text-slate-600 uppercase font-sans">4. Evidência Fotográfica do Refugo</span>
                      <p className="text-[10px] text-slate-500">Tire fotos ou anexe imagens que comprovem os refugos registrados.</p>
                      
                      <div className="grid grid-cols-3 gap-2">
                        {refugoPhotos.map((photo, pIdx) => (
                          <div key={pIdx} className="relative aspect-video rounded-lg overflow-hidden border border-slate-300 shadow-sm bg-slate-900 group">
                            <img src={photo} alt={`Refugo ${pIdx + 1}`} className="w-full h-full object-contain" referrerPolicy="no-referrer" />
                            <button
                              type="button"
                              onClick={() => setRefugoPhotos(prev => prev.filter((_, idx) => idx !== pIdx))}
                              className="absolute top-1 right-1 bg-red-600 hover:bg-red-700 text-white p-1 rounded-full shadow-md transition cursor-pointer animate-fade-in"
                              title="Remover foto"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                        {refugoPhotos.length === 0 && (
                          <div className="border-2 border-dashed border-slate-300 rounded-lg p-4 text-center bg-slate-100/50 flex flex-col items-center justify-center space-y-1 h-32 col-span-3">
                            <Camera className="h-8 w-8 text-slate-400" />
                            <span className="text-xxs text-slate-400">Nenhuma foto do refugo capturada</span>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            startWebcam('refugo');
                          }}
                          className="bg-slate-800 hover:bg-slate-900 text-white font-bold py-2 px-2 rounded-lg text-[10px] flex items-center justify-center space-x-1 cursor-pointer transition shadow-2xs font-sans uppercase"
                        >
                          <Camera className="h-3 w-3" />
                          <span>Tirar Foto</span>
                        </button>

                        <label className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2 px-2 rounded-lg text-[10px] flex items-center justify-center space-x-1 cursor-pointer border border-slate-300 transition shadow-2xs text-center font-sans uppercase">
                          <span>Anexar Foto</span>
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            onChange={(e) => {
                              const files = e.target.files;
                              if (files) {
                                Array.from(files).forEach(file => {
                                  const reader = new FileReader();
                                  reader.onload = (event) => {
                                    const img = new Image();
                                    img.onload = () => {
                                      const canvas = document.createElement('canvas');
                                      canvas.width = 480;
                                      canvas.height = 360;
                                      const ctx = canvas.getContext('2d');
                                      if (ctx) {
                                        ctx.drawImage(img, 0, 0, 480, 360);
                                        
                                        // Draw watermark
                                        ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
                                        ctx.fillRect(0, 325, 480, 35);
                                        
                                        ctx.fillStyle = '#ffffff';
                                        ctx.font = 'bold 9px monospace';
                                        ctx.fillText(`REFUGO REGISTRADO - AMBEV`, 10, 338);
                                        ctx.font = '8px sans-serif';
                                        ctx.fillText(`Mapa: ${activeSession.routeMap} • Data: ${new Date().toLocaleString()}`, 10, 348);
                                        
                                        const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
                                        setRefugoPhotos(prev => [...prev, dataUrl]);
                                      }
                                    };
                                    img.src = event.target?.result as string;
                                  };
                                  reader.readAsDataURL(file as any);
                                });
                              }
                            }}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    {/* Informative Help Panel */}
                    <div className="flex flex-col justify-center space-y-3 bg-red-50/40 p-4 rounded-xl border border-red-100">
                      <div className="flex items-start space-x-2.5">
                        <Camera className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <span className="block text-xs font-bold text-red-950 uppercase tracking-wider font-sans">Vínculo Automático de Fotos</span>
                          <p className="text-[11px] text-red-800 leading-relaxed font-sans">
                            As fotos capturadas ou anexadas acima serão salvas e associadas automaticamente aos itens de refugo preenchidos assim que você enviar a conferência física. Não é necessário salvar individualmente!
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Display list of refugos */}
                {(activeSession.refugos || []).length > 0 ? (
                  <div className="space-y-2 pt-2">
                    <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider font-mono">Refugos Adicionados na Sessão ({activeSession.refugos?.length}):</span>
                    <div className="border border-slate-150 rounded-lg overflow-hidden bg-white divide-y divide-slate-100">
                      {activeSession.refugos?.map((ref) => (
                        <div key={ref.id} className="flex items-center justify-between p-3 hover:bg-slate-50 transition">
                          <div className="flex items-center space-x-3">
                            {(() => {
                              const photoUrl = ref.photoId
                                ? sessionPhotos.find(p => p.id === ref.photoId)?.photoUrl
                                : (ref.photoUrl || sessionPhotos.find(p => p.itemCode === ref.id || p.itemCode === ref.assetId)?.photoUrl);
                              return photoUrl ? (
                                <div className="w-10 h-10 rounded border border-slate-200 overflow-hidden bg-slate-50 shrink-0">
                                  <img src={photoUrl} alt="Thumbnail" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                </div>
                              ) : (
                                <div className="w-10 h-10 rounded border border-dashed border-slate-200 flex items-center justify-center bg-slate-50 shrink-0">
                                  <Camera className="h-4 w-4 text-slate-300" />
                                </div>
                              );
                            })()}
                            <div>
                              <div className="font-sans font-bold text-slate-900 text-xs">{ref.assetName}</div>
                              <div className="flex items-center space-x-2 mt-0.5">
                                <span className="bg-red-50 text-red-700 font-extrabold text-[9px] px-1.5 py-0.2 rounded font-sans uppercase">{ref.reason}</span>
                                <span className="text-xxs text-slate-400">Qtd: <strong>{ref.qty} un</strong></span>
                              </div>
                            </div>
                          </div>
                          
                          <button
                            type="button"
                            onClick={() => {
                              clearPendingDebouncedSave();
                              const updatedRefugos = (activeSession.refugos || []).filter(r => r.id !== ref.id);
                              const updatedSession = { ...activeSession, refugos: updatedRefugos };
                              setActiveSession(updatedSession);
                              const updatedAudits = audits.map(a => a.id === activeSession.id ? updatedSession : a);
                              onSaveAudits(updatedAudits);
                            }}
                            className="text-slate-400 hover:text-red-600 p-1.5 rounded transition hover:bg-red-50 cursor-pointer"
                            title="Remover refugo"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-4 border border-dashed border-slate-200 rounded-xl text-xxs text-slate-400 italic">
                    Nenhum refugo registrado nesta conferência.
                  </div>
                )}
              </div>

              {/* Action Operations Card with obligatoriness logic display */}
              <div className="bg-slate-50 p-5 rounded-xl border border-slate-200 flex flex-col space-y-3 shadow-inner">
                {isActiveSessionBlitz && (
                  <div className={`border rounded-lg p-3 text-xxs font-sans flex items-start space-x-2 ${
                    totalSessionRefugoQty > 0 && isBlitzMinTimeReached
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                      : 'bg-red-50 border-red-200 text-red-950'
                  }`}>
                    <ShieldCheck className={`h-4 w-4 shrink-0 mt-0.5 ${
                      totalSessionRefugoQty > 0 && isBlitzMinTimeReached ? 'text-emerald-600' : 'text-red-600'
                    }`} />
                    <div className="space-y-1 flex-1">
                      <strong className="uppercase block">TRAVA DE BLITZ DE REFUGO ATIVA NO MAPA:</strong>
                      <div className={totalSessionRefugoQty > 0 ? 'text-emerald-700 font-bold' : 'text-red-700 font-bold'}>
                        {totalSessionRefugoQty > 0
                          ? `✓ Apontamento de refugo realizado (${totalSessionRefugoQty} un registradas).`
                          : '✗ Pendente: aponte os refugos encontrados na seção acima para liberar o envio.'}
                      </div>
                      <div className={isBlitzMinTimeReached ? 'text-emerald-700 font-bold' : 'text-amber-800 font-bold'}>
                        {isBlitzMinTimeReached ? (
                          '✓ Tempo mínimo de 10 minutos de conferência ativa atingido.'
                        ) : (
                          <span>
                            ⏳ Liberação para análise em:{' '}
                            <span className="font-mono font-black">
                              <BlitzCountdownTimer
                                startTime={activeSession.startTime || activeSession.history?.[0]?.timestamp}
                                totalCountingDurationMs={activeSession.totalCountingDurationMs}
                                lastTimerStart={activeSession.lastTimerStart}
                                isSuspended={activeSession.isSuspended}
                              />
                            </span>{' '}
                            (mínimo 10 min obrigatórios)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {activeSession.status === 'reconferencia' && (
                  <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-red-900 text-xxs font-sans flex items-start space-x-1.5">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-600 mt-0.5" />
                    <div>
                      <strong>CONTROLE DE QUALIDADE OBRIGATÓRIO ATIVO:</strong>
                      <span className="block mt-0.5">
                        Como há divergências abertas, você deve anexar pelo menos 1 foto prova. {sessionPhotos.length > 0 ? (
                          <span className="text-emerald-700 font-bold block mt-0.5">✓ Evidência adicionada! Liberado para envio.</span>
                        ) : (
                          <span className="text-red-700 font-bold block mt-0.5">✗ Nenhuma evidência adicionada. Envio travado!</span>
                        )}
                      </span>
                    </div>
                  </div>
                )}

                <span className="text-xxs text-slate-500 block text-center font-sans">
                  Ao finalizar, sua contagem física será travada e disponibilizada para reconciliação fiscal do auxiliar de logística.
                </span>
                
                {(() => {
                  const blockedByBlitz = isActiveSessionBlitz && (totalSessionRefugoQty <= 0 || !isBlitzMinTimeReached);
                  const blockedByRecon = activeSession.status === 'reconferencia' && sessionPhotos.length === 0;
                  return (
                    <button
                      type="button"
                      disabled={isFinishingAudit}
                      onClick={handleFinishPhysicalAudit}
                      className={`w-full text-white font-bold py-3.5 px-4 rounded-lg shadow-md transition-all flex items-center justify-center space-x-2 text-base ${
                        isFinishingAudit
                          ? 'bg-emerald-700/80 cursor-wait opacity-90'
                          : (blockedByBlitz || blockedByRecon)
                            ? 'bg-red-500 hover:bg-red-600 cursor-not-allowed opacity-90'
                            : 'bg-emerald-600 hover:bg-emerald-700 cursor-pointer'
                      }`}
                    >
                      {isFinishingAudit ? (
                        <RefreshCw className="h-5 w-5 animate-spin" />
                      ) : (blockedByBlitz || blockedByRecon) ? (
                        <Lock className="h-5 w-5" />
                      ) : (
                        <UserCheck className="h-5 w-5" />
                      )}
                      <span>
                        {isFinishingAudit
                          ? 'Sincronizando com a central...'
                          : blockedByBlitz && totalSessionRefugoQty <= 0
                            ? 'Bloqueado: Aponte o Refugo da Blitz'
                            : blockedByBlitz && !isBlitzMinTimeReached
                              ? 'Bloqueado: Aguarde 10 min de Conferência'
                              : activeSession.status === 'reconferencia'
                                ? 'Enviar Reconferência Física'
                                : 'Enviar Conferência Física'}
                      </span>
                    </button>
                  );
                })()}
              </div>

            </div>

          </div>
          )}
        </div>
      )}

      {/* URGENT SUSPENSION MODAL */}
      {/* MODAL: PAUSA / SUSPENSÃO URGENTE */}
      {showSuspensionModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden animate-fade-in" aria-labelledby="modal-title" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 flex flex-col max-h-[92dvh] sm:max-h-[90vh] my-auto overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 p-3.5 sm:p-4 shrink-0 bg-white">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-500 shrink-0">
                  <AlertTriangle className="h-5 w-5 animate-pulse" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 uppercase tracking-tight" id="modal-title">
                    Confirmar Pausa da Conferência?
                  </h3>
                  <p className="text-[10px] sm:text-xs text-slate-500 font-bold">O cronômetro será congelado</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowSuspensionModal(false);
                  setSuspensionNotesText('');
                }}
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-3.5 sm:p-5 overflow-y-auto space-y-3.5 flex-1 overscroll-contain text-xs">
              <p className="text-xs text-slate-600 leading-relaxed">
                Você tem certeza de que deseja pausar a conferência física? Para prosseguir, selecione ou informe o motivo abaixo.
              </p>

              {/* Pre-defined options */}
              <div className="space-y-1.5">
                <span className="text-[10px] text-slate-500 font-bold block uppercase tracking-wider">Selecione o Motivo da Pausa:</span>
                <div className="grid grid-cols-1 gap-1.5">
                  {[
                    'Ida ao banheiro / Necessidade Fisiológica',
                    'Parada técnica solicitada pela supervisão',
                    'Necessidade urgente de apoio em outro veículo',
                    'Dúvida de carga / Conferência de Nota Fiscal com Divergência',
                  ].map((reasonOption) => (
                    <button
                      key={reasonOption}
                      type="button"
                      onClick={() => setSuspensionNotesText(reasonOption)}
                      className={`w-full text-left text-xs px-3 py-2 rounded-xl transition cursor-pointer font-medium border ${
                        suspensionNotesText === reasonOption
                          ? 'bg-amber-100 text-amber-900 border-amber-400 font-bold'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {reasonOption}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="suspension_notes" className="text-[10px] text-slate-500 font-bold block uppercase mb-1 tracking-wider">
                  Ou digite o motivo detalhado:
                </label>
                <textarea
                  id="suspension_notes"
                  rows={2}
                  className="w-full p-2.5 bg-slate-50 text-slate-850 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none font-sans"
                  placeholder="Informe o motivo da parada técnica ou urgência..."
                  value={suspensionNotesText}
                  onChange={(e) => setSuspensionNotesText(e.target.value)}
                ></textarea>
              </div>
            </div>

            {/* Sticky Footer */}
            <div className="p-3 sm:p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowSuspensionModal(false);
                  setSuspensionNotesText('');
                }}
                className="w-1/3 py-2.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold rounded-xl transition"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={!suspensionNotesText.trim()}
                onClick={() => {
                  handleUrgentSuspend(suspensionNotesText.trim());
                  setShowSuspensionModal(false);
                  setSuspensionNotesText('');
                }}
                className={`flex-1 py-2.5 text-xs font-black uppercase tracking-wider rounded-xl transition ${
                  suspensionNotesText.trim()
                    ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 cursor-pointer shadow-sm'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                Confirmar Pausa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Confirmation Modal */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs animate-fade-in" id="custom_confirm_modal_conferente">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-100 space-y-4 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center space-x-3 text-amber-600">
              <div className="p-2 bg-amber-50 rounded-lg shrink-0">
                <AlertCircle className="h-5 w-5 text-amber-600 animate-bounce" />
              </div>
              <h3 className="font-sans font-bold text-slate-950 text-sm">{confirmModal.title}</h3>
            </div>
            
            <p className="text-xs text-slate-600 leading-relaxed">
              {confirmModal.message}
            </p>
            
            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmModal.onConfirm}
                className="px-4 py-2 bg-[#0f35a9] hover:bg-[#0c2a86] text-white text-xs font-bold rounded-xl transition shadow-3xs"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BLITZ DE REFUGO CONFIRMATION MODAL */}
      {showBlitzModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-xs animate-fade-in overflow-hidden" id="blitz_refugo_modal">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 flex flex-col max-h-[92dvh] my-auto overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 p-3.5 sm:p-4 shrink-0 bg-white">
              <div className="flex items-center space-x-2.5 text-red-600">
                <div className="p-2 bg-red-50 rounded-xl border border-red-200 shrink-0">
                  <ShieldCheck className="h-5 w-5 text-red-600 animate-pulse" />
                </div>
                <div>
                  <h3 className="font-sans font-black text-slate-950 text-sm uppercase tracking-tight">Blitz de Refugo Obrigatória!</h3>
                  <p className="text-[10px] text-red-500 font-bold uppercase tracking-wider font-mono">Veículo Sorteado em Sistema</p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setShowBlitzModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-3.5 sm:p-4 overflow-y-auto flex-1 overscroll-contain text-xs text-slate-600 leading-relaxed font-sans space-y-3">
              <p>
                Este veículo (Placa: <strong>{activeSession?.plate}</strong>, Rota: <strong>{activeSession?.routeMap}</strong>) realizou a <strong>Blitz de Refugo</strong>.
              </p>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Caixas / Garrafeiras Vistoriadas (Rebatidas) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={blitzBoxesChecked}
                    onChange={(e) => setBlitzBoxesChecked(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono font-bold text-slate-900 focus:ring-2 focus:ring-red-500 outline-none"
                  />
                </div>
                <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-200">
                  <span className="font-bold text-slate-700">Refugos Apontados no Mapa:</span>
                  <span className="font-mono font-black text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded">
                    {totalSessionRefugoQty} un
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-slate-500">
                Confirme o total de caixas vistoriadas acima para registrar o indicador da Blitz e encaminhar para a análise fiscal.
              </p>
            </div>

            <div className="flex items-center justify-end space-x-2 p-3 sm:p-4 border-t border-slate-100 shrink-0 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowBlitzModal(false)}
                className="w-1/3 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={isFinishingAudit}
                onClick={handleConfirmBlitz}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-70 text-white text-xs font-bold rounded-xl transition shadow-sm uppercase font-sans text-center cursor-pointer"
              >
                {isFinishingAudit ? 'Sincronizando...' : 'Finalizar com Blitz'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: GUIA DE DESCARREGAMENTO OBRIGATÓRIA (DPO AMBEV) */}
      {showGuiaDescarregamentoModal && pendingUnloadData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-xs animate-fade-in overflow-hidden" id="guia_descarregamento_modal">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 flex flex-col max-h-[92dvh] sm:max-h-[90vh] my-auto overflow-hidden">
            {/* Sticky Header */}
            <div className="flex items-center justify-between border-b border-slate-100 p-3.5 sm:p-4 shrink-0 bg-white">
              <div className="flex items-center space-x-2.5 text-amber-600">
                <div className="p-2 bg-amber-50 rounded-xl border border-amber-200 shrink-0">
                  <Clock className="h-5 w-5 text-amber-600 animate-pulse" />
                </div>
                <div>
                  <h3 className="font-sans font-black text-slate-900 text-xs sm:text-base uppercase tracking-tight">
                    Guia de Descarregamento Obrigatória
                  </h3>
                  <p className="text-[10px] sm:text-[11px] text-amber-700 font-bold uppercase tracking-wider font-mono">
                    DPO Ambev • Registro de Horários da Carga
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowGuiaDescarregamentoModal(false);
                  setPendingUnloadData(null);
                }}
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable Form Body */}
            <div className="p-3.5 sm:p-5 overflow-y-auto space-y-3.5 flex-1 overscroll-contain text-xs">
              <div className="p-2.5 sm:p-3 bg-amber-50/70 rounded-xl border border-amber-200/80 text-amber-950 text-xs leading-relaxed space-y-1">
                <div className="flex items-center gap-1.5 font-extrabold text-amber-900 text-xs">
                  <ShieldCheck className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>Bloqueio Operacional DPO: Iniciar Descarregamento</span>
                </div>
                <p className="text-[10px] sm:text-[11px] text-amber-800">
                  Registre o <strong>Início</strong> e <strong>Término do Descarregamento</strong> para liberar a contagem física dos produtos.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:gap-3 bg-slate-50 p-2.5 sm:p-3 rounded-xl border border-slate-100 text-xs">
                <div>
                  <span className="text-[10px] text-slate-400 font-bold uppercase block">Mapa da Rota</span>
                  <span className="font-black text-slate-900 font-mono text-xs sm:text-sm">{pendingUnloadData.routeMap}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-bold uppercase block">Placa do Veículo</span>
                  <span className="font-black text-slate-900 font-mono text-xs sm:text-sm">{pendingUnloadData.plate}</span>
                </div>
                {pendingUnloadData.driverName && (
                  <div className="col-span-2">
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Motorista</span>
                    <span className="font-bold text-slate-800 text-xs">{pendingUnloadData.driverName}</span>
                  </div>
                )}
              </div>

              <div className="space-y-3 text-xs font-sans">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                  <div>
                    <label className="block text-[10px] sm:text-[11px] font-extrabold text-slate-700 uppercase mb-1">
                      Hora de Início da Descarga <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="time"
                      value={guiaStartTime}
                      onChange={(e) => setGuiaStartTime(e.target.value)}
                      required
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs sm:text-sm font-mono font-bold text-slate-900 focus:ring-2 focus:ring-amber-500 focus:border-amber-500 shadow-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] sm:text-[11px] font-extrabold text-slate-700 uppercase mb-1">
                      Hora de Término da Descarga <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="time"
                      value={guiaEndTime}
                      onChange={(e) => setGuiaEndTime(e.target.value)}
                      required
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs sm:text-sm font-mono font-bold text-slate-900 focus:ring-2 focus:ring-amber-500 focus:border-amber-500 shadow-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                  <div>
                    <label className="block text-[10px] sm:text-[11px] font-extrabold text-slate-700 uppercase mb-1">
                      Doca de Descarregamento
                    </label>
                    <select
                      value={guiaDock}
                      onChange={(e) => setGuiaDock(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-amber-500"
                    >
                      <option value="DOCA 01">DOCA 01</option>
                      <option value="DOCA 02">DOCA 02</option>
                      <option value="DOCA 03">DOCA 03</option>
                      <option value="DOCA 04">DOCA 04</option>
                      <option value="DOCA 05">DOCA 05</option>
                      <option value="DOCA 06">DOCA 06</option>
                      <option value="DOCA 07">DOCA 07</option>
                      <option value="DOCA 08">DOCA 08</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] sm:text-[11px] font-extrabold text-slate-700 uppercase mb-1">
                      Empilhador Responsável
                    </label>
                    <select
                      value={guiaEmpilhadorName}
                      onChange={(e) => setGuiaEmpilhadorName(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-amber-500"
                    >
                      {Array.from(
                        new Map(
                          (empilhadores && empilhadores.length > 0 ? empilhadores : DEFAULT_EMP_LIST)
                            .filter(Boolean)
                            .map(e => [(e.name || e.id || '').trim().toLowerCase(), e])
                        ).values()
                      ).map((emp, idx) => (
                        <option key={`${emp.id || 'emp'}_${idx}`} value={emp.name}>{emp.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                  <div>
                    <label className="block text-[10px] sm:text-[11px] font-extrabold text-slate-700 uppercase mb-1">
                      Ajudante Responsável
                    </label>
                    <input
                      type="text"
                      value={guiaHelperName}
                      onChange={(e) => setGuiaHelperName(e.target.value)}
                      placeholder="Nome do ajudante"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] sm:text-[11px] font-extrabold text-slate-700 uppercase mb-1">
                      Paletes Descarregados
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={guiaPallets}
                      onChange={(e) => setGuiaPallets(Number(e.target.value))}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                </div>

                <div className="flex items-center space-x-2 pt-1 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                  <input
                    type="checkbox"
                    id="guia_pernoite_check"
                    checked={guiaIsPernoite}
                    onChange={(e) => setGuiaIsPernoite(e.target.checked)}
                    className="h-4 w-4 rounded text-indigo-600 border-slate-300 focus:ring-indigo-500"
                  />
                  <label htmlFor="guia_pernoite_check" className="text-xs font-bold text-slate-700 cursor-pointer">
                    Veículo liberado para Pernoite (isenção de penalidade 22h)
                  </label>
                </div>
              </div>
            </div>

            {/* Sticky Footer: The "Salvar" button is ALWAYS visible and directly clickable! */}
            <div className="flex items-center justify-end space-x-2 p-3 sm:p-4 border-t border-slate-100 shrink-0 bg-slate-50/95">
              <button
                type="button"
                onClick={() => {
                  setShowGuiaDescarregamentoModal(false);
                  setPendingUnloadData(null);
                }}
                className="w-1/3 py-2.5 sm:py-3 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold rounded-xl transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmSaveGuia}
                className="flex-1 py-2.5 sm:py-3 px-3 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 text-xs font-black rounded-xl transition shadow-md flex items-center justify-center space-x-1.5 cursor-pointer"
              >
                <Check className="h-4 w-4 stroke-[3] shrink-0" />
                <span className="truncate">Salvar Guia e Liberar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Botão Flutuante da Calculadora de Garrafas */}
      <div className="fixed bottom-20 right-3 sm:bottom-24 sm:right-6 z-40 font-sans max-w-[calc(100vw-1.5rem)]" id="bottle_calculator_fab_wrapper">
        <button
          type="button"
          id="btn_toggle_calculator"
          onClick={() => setIsCalculatorOpen(!isCalculatorOpen)}
          className={`flex items-center justify-center p-3.5 rounded-full shadow-lg border text-white transition-all hover:scale-105 active:scale-95 ${
            isCalculatorOpen
              ? 'bg-amber-600 border-amber-700 ring-2 ring-amber-500'
              : 'bg-indigo-600 hover:bg-indigo-700 border-indigo-700'
          }`}
          title="Calculadora de Garrafas"
        >
          <Calculator className="h-5 w-5" />
        </button>
      </div>

      {/* Janela Flutuante da Calculadora */}
      {isCalculatorOpen && (
        <div 
          id="bottle_calculator_window"
          className="fixed bottom-32 right-3 sm:bottom-36 sm:right-6 z-50 bg-slate-900 border border-slate-700 shadow-2xl rounded-2xl w-[calc(100vw-1.5rem)] max-w-xs sm:w-80 p-5 text-white animate-fade-in"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
            <div className="flex items-center space-x-2 text-amber-400">
              <Calculator className="h-5 w-5" />
              <span className="font-sans font-bold text-sm uppercase tracking-wider">Calculadora de Garrafas</span>
            </div>
            <button
              type="button"
              onClick={() => setIsCalculatorOpen(false)}
              className="text-slate-400 hover:text-white transition-colors p-1"
            >
              ✕
            </button>
          </div>

          <div className="space-y-4">
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Digite a quantidade de garrafeiras para multiplicar automaticamente em garrafas (600ml x24, 1L x12, 300ml x23).
            </p>

            {/* Garrafeira 600ml Âmbar */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase block font-sans">Garrafeira 600ML Âmbar (x24)</label>
              <div className="flex items-center space-x-2">
                <input
                  type="number"
                  min="0"
                  placeholder="Qtd Caixas"
                  value={calc600Ambar}
                  onChange={(e) => setCalc600Ambar(e.target.value === '' ? '' : Number(e.target.value))}
                  className="bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500 w-full font-mono font-bold"
                />
                <span className="text-xs text-slate-400 font-bold shrink-0">➔</span>
                <div className="bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-amber-400 font-mono font-extrabold w-28 text-center shrink-0">
                  {calc600Ambar !== '' ? calc600Ambar * 24 : 0} <span className="text-[9px] text-slate-400 uppercase font-sans font-bold">garras</span>
                </div>
              </div>
            </div>

            {/* Garrafeira 600ml Verde */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase block font-sans">Garrafeira 600ML Verde (x24)</label>
              <div className="flex items-center space-x-2">
                <input
                  type="number"
                  min="0"
                  placeholder="Qtd Caixas"
                  value={calc600Verde}
                  onChange={(e) => setCalc600Verde(e.target.value === '' ? '' : Number(e.target.value))}
                  className="bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 w-full font-mono font-bold"
                />
                <span className="text-xs text-slate-400 font-bold shrink-0">➔</span>
                <div className="bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-emerald-400 font-mono font-extrabold w-28 text-center shrink-0">
                  {calc600Verde !== '' ? calc600Verde * 24 : 0} <span className="text-[9px] text-slate-400 uppercase font-sans font-bold">garras</span>
                </div>
              </div>
            </div>

            {/* Garrafeira 1L */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase block font-sans">Garrafeira 1 Litro (x12)</label>
              <div className="flex items-center space-x-2">
                <input
                  type="number"
                  min="0"
                  placeholder="Qtd Garrafeiras"
                  value={calc1L}
                  onChange={(e) => setCalc1L(e.target.value === '' ? '' : Number(e.target.value))}
                  className="bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500 w-full font-mono font-bold"
                />
                <span className="text-xs text-slate-400 font-bold shrink-0">➔</span>
                <div className="bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-amber-400 font-mono font-extrabold w-28 text-center shrink-0">
                  {calc1L !== '' ? calc1L * 12 : 0} <span className="text-[9px] text-slate-400 uppercase font-sans font-bold">garras</span>
                </div>
              </div>
            </div>

            {/* Garrafeira 300ml */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase block font-sans">Garrafeira 300ML (x23)</label>
              <div className="flex items-center space-x-2">
                <input
                  type="number"
                  min="0"
                  placeholder="Qtd Garrafeiras"
                  value={calc300}
                  onChange={(e) => setCalc300(e.target.value === '' ? '' : Number(e.target.value))}
                  className="bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500 w-full font-mono font-bold"
                />
                <span className="text-xs text-slate-400 font-bold shrink-0">➔</span>
                <div className="bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-amber-400 font-mono font-extrabold w-28 text-center shrink-0">
                  {calc300 !== '' ? calc300 * 23 : 0} <span className="text-[9px] text-slate-400 uppercase font-sans font-bold">garras</span>
                </div>
              </div>
            </div>

            {/* Apply & Reset Buttons */}
            <div className="pt-2 flex space-x-2">
              <button
                type="button"
                onClick={() => {
                  setCalc600Ambar('');
                  setCalc600Verde('');
                  setCalc1L('');
                  setCalc300('');
                }}
                className="w-1/2 bg-slate-800 hover:bg-slate-750 text-slate-300 py-1.5 rounded-lg text-[10px] font-bold uppercase transition"
              >
                Limpar
              </button>
              {activeSession ? (
                <button
                  type="button"
                  onClick={handleApplyCalculator}
                  className="w-1/2 bg-amber-500 hover:bg-amber-600 text-slate-950 py-1.5 rounded-lg text-[10px] font-bold uppercase transition"
                >
                  Aplicar Saldo
                </button>
              ) : (
                <div className="w-1/2 text-center text-[9px] text-slate-500 py-1.5 font-sans">
                  Abra uma rota para aplicar
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: VEREDITO DAS 3 METAS NO ÚLTIMO VEÍCULO NÃO-PERNOITE DO DIA */}
      {ligaLastVehicleModal && (
        <div
          id="liga_last_non_pernoite_modal"
          className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in"
        >
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className={`p-5 text-white ${ligaLastVehicleModal.allGoalsMet ? 'bg-gradient-to-r from-emerald-600 to-teal-700' : 'bg-gradient-to-r from-slate-900 via-amber-900 to-slate-900'}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2.5">
                  <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                    <Trophy className="h-5 w-5 text-amber-300" />
                  </div>
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest opacity-90 block">
                      Último Veículo Não Pernoite Finalizado
                    </span>
                    <h3 className="text-base sm:text-lg font-black leading-tight">
                      {ligaLastVehicleModal.allGoalsMet
                        ? 'Parabéns! Você atingiu as 3 metas hoje!'
                        : `Resultado da Liga: ${ligaLastVehicleModal.goalsMetCount} de 3 metas atingidas`}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLigaLastVehicleModal(null)}
                  className="text-white/80 hover:text-white p-1"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {ligaLastVehicleModal.lastVehicle && (
                <div className="mt-2 text-xs text-white/90 font-semibold">
                  Veículo: {ligaLastVehicleModal.lastVehicle.routeMap} • Placa {ligaLastVehicleModal.lastVehicle.plate}
                </div>
              )}
            </div>

            <div className="p-5 space-y-3">
              <p className="text-xs text-slate-600">
                Conferência do último veículo não marcado como pernoite concluída e enviada para conciliação fiscal. Confira o desempenho nas 3 metas da Liga DPO:
              </p>

              <div className="space-y-2">
                {ligaLastVehicleModal.goals.map(g => (
                  <div
                    key={g.key}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                      g.passed ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-black text-slate-900">{g.label}</div>
                      <div className="text-[11px] text-slate-600">
                        {g.valueText} • <span className="font-semibold">{g.targetLabel}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className={`inline-block text-[10px] font-black uppercase px-2.5 py-1 rounded-full ${
                        g.passed ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                      }`}>
                        {g.passed ? `Atingiu (+${g.points} pts)` : 'Não Atingiu (0 pts)'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => {
                      setLigaLastVehicleModal(null);
                      onNavigateTab('liga');
                    }}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black rounded-xl transition cursor-pointer"
                  >
                    Abrir Guia da Liga
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLigaLastVehicleModal(null)}
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition cursor-pointer"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
