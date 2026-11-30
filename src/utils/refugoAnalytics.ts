import {
  AuditSession,
  BlitzRefugoEntry,
  Driver,
  ImportedRoute,
  ReturnForecast,
  getAssetCode,
  isExemptAsset,
  isTreatableAssetId,
  normalizeMapCode
} from '../types';

export type RefugoOriginFilter = 'todos' | 'real' | 'blitz' | 'estimado' | 'faltas';
export type VehicleRankingSortMode = 'maior_indice' | 'maior_participacao' | 'maior_volume';

export interface RefugoAnalyticsFilter {
  startDate?: string;
  endDate?: string;
  origin?: RefugoOriginFilter;
  search?: string;
}

export interface PersonRefugoOnVehicle {
  key: string;
  id: string;
  name: string;
  role: 'MOTORISTA' | 'AJUDANTE';
  refugoQty: number;
  pointedRefugoQty: number;
  assetShortageQty: number;
  measuredRefugoQty: number;
  measuredVolume: number;
  refugoRatePct: number | null;
  shareInVehiclePct: number;
  tripsCount: number;
  tripsWithRefugo: number;
  topReason: string;
}

export interface VehicleTripRefugoDetail {
  id: string;
  routeMap: string;
  date: string;
  plate: string;
  driverName: string;
  driverId: string;
  helperName: string;
  helperId: string;
  refugoQty: number;
  pointedRefugoQty: number;
  assetShortageQty: number;
  measuredVolume: number;
  refugoRatePct: number | null;
  isBlitz: boolean;
  isEstimated: boolean;
  motivesSummary: string;
  source: 'audit' | 'liga_blitz';
}

export interface VehicleRefugoRankItem {
  plate: string;
  totalRefugoQty: number;
  pointedRefugoQty: number;
  assetShortageQty: number;
  routineRefugoQty: number;
  blitzRefugoQty: number;
  measuredRefugoQty: number;
  measuredVolume: number;
  refugoRatePct: number | null;
  shareOfTotalPct: number;
  totalTrips: number;
  tripsWithRefugo: number;
  blitzTrips: number;
  blitzBoxesChecked: number;
  incidenceRatePct: number;
  topMotive: string;
  reasons: Record<string, number>;
  driversInvolved: PersonRefugoOnVehicle[];
  helpersInvolved: PersonRefugoOnVehicle[];
  records: VehicleTripRefugoDetail[];
}

export interface GlobalPersonRefugoItem {
  key: string;
  id: string;
  name: string;
  role: 'MOTORISTA' | 'AJUDANTE';
  totalRefugoQty: number;
  pointedRefugoQty: number;
  assetShortageQty: number;
  measuredRefugoQty: number;
  measuredVolume: number;
  refugoRatePct: number | null;
  shareOfTotalPct: number;
  totalTrips: number;
  tripsWithRefugo: number;
  platesMap: Record<string, number>;
  platesList: Array<{ plate: string; refugoQty: number; refugoRatePct: number | null }>;
  reasons: Record<string, number>;
  topReason: string;
  involvedInCriticalVehicles: boolean;
  criticalPlatesCount: number;
  criticalRefugoQty: number;
}

export interface MotiveRankItem {
  motive: string;
  qty: number;
  percentage: number;
}

export interface AssetRefugoRankItem {
  assetId: string;
  assetName: string;
  totalQty: number;
  pointedQty: number;
  shortageQty: number;
  percentage: number;
  reasons: Record<string, number>;
}

export interface BlitzPlateRankItem {
  plate: string;
  blitzCount: number;
  boxesChecked: number;
  avariasFound: number;
  avariasPerBox: number;
  refugoRatePct: number;
}

export interface RefugoAnalyticsSummary {
  totalRefugos: number;
  pointedRefugos: number;
  assetShortageRefugos: number;
  routineRealRefugos: number;
  blitzRefugos: number;
  estimatedRefugos: number;
  measuredRefugos: number;
  measuredPointedRefugos: number;
  totalMeasuredVolume: number;
  globalRefugoIndexPct: number;
  globalPointedOnlyIndexPct: number;
  totalAuditsAnalysed: number;
  auditsWithRefugoCount: number;
  blitzCount: number;
  blitzBoxesChecked: number;
  blitzAvariasFound: number;
  vehiclesWithRefugoCount: number;
  driversWithRefugoCount: number;
  helpersWithRefugoCount: number;
  vehicleRanking: VehicleRefugoRankItem[];
  criticalVehiclePlates: Set<string>;
  driverRanking: GlobalPersonRefugoItem[];
  helperRanking: GlobalPersonRefugoItem[];
  motiveRanking: MotiveRankItem[];
  assetRanking: AssetRefugoRankItem[];
  blitzPlateRanking: BlitzPlateRankItem[];
  filteredAuditsWithRefugos: AuditSession[];
}

const DEFAULT_MOTIVE_KEYS = [
  'FALTA DE ATIVO DE GIRO',
  'BICADA EXTERNA',
  'BICADA INTERNA',
  'QUEBRADA',
  'SEGUNDA (OUTRAS EMPRESAS)',
  'COLORAÇÃO FORA DO PADRÃO',
  'TAMPADA',
  'SUJIDADE INTERNA',
  'SUJIDADE EXTERNA',
  'GARRAFEIRA QUEBRADA'
];

export function normalizePersonKey(name: string): string {
  return (name || '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function isOfficiallyRegisteredDriver(d?: Driver | null): boolean {
  if (!d) return false;
  const idUp = (d.id || '').trim().toUpperCase();
  const cpfUp = (d.cpf || '').trim().toUpperCase();
  if (d.isTemporary) return false;
  if (
    !idUp ||
    idUp.startsWith('TEMP_') ||
    ['TEMPORARIO', 'SOLICITAR_CADASTRO', 'DIARISTA', 'SEM_MATRICULA', 'N/A', 'DESCONHECIDO'].includes(idUp)
  ) {
    return false;
  }
  if (cpfUp === 'TEMPORÁRIO' || cpfUp === 'TEMPORARIO') return false;
  return true;
}

function getAuditEffectiveDate(audit: AuditSession): string {
  const candidates = [
    audit.arrivalDate,
    audit.routeDate,
    audit.endTime ? audit.endTime.split('T')[0] : '',
    audit.startTime ? audit.startTime.split('T')[0] : '',
    audit.closedAt ? audit.closedAt.split('T')[0] : ''
  ];
  for (const c of candidates) {
    if (c && /^\d{4}-\d{2}-\d{2}/.test(c.trim())) {
      return c.trim().slice(0, 10);
    }
  }
  return '';
}

function isCrateAsset(assetId?: string, assetName?: string): boolean {
  const code = getAssetCode(assetId || '', assetName || '');
  const upperName = (assetName || '').toUpperCase();
  return ['899599', '188005', '863059'].includes(code) || upperName.includes('GARRAFEIRA');
}

export interface AuditAssetShortageItem {
  assetId: string;
  assetName: string;
  qty: number;
  isCrate: boolean;
}

export function computeAuditAssetShortages(audit: AuditSession): {
  shortageQty: number;
  bottleShortageQty: number;
  crateShortageQty: number;
  shortageItems: AuditAssetShortageItem[];
} {
  const isFiscallySettled = Boolean(
    audit.status === 'finalizado_ok' ||
    audit.status === 'finalizado_divergente' ||
    (audit.status as string) === 'fechado' ||
    audit.status === 'recontagem_finalizada' ||
    audit.baixaConcluida ||
    audit.pdfDownloaded
  );

  if (!isFiscallySettled) {
    return { shortageQty: 0, bottleShortageQty: 0, crateShortageQty: 0, shortageItems: [] };
  }

  let shortageQty = 0;
  let bottleShortageQty = 0;
  let crateShortageQty = 0;
  const shortageItems: AuditAssetShortageItem[] = [];

  (audit.assets || []).forEach(asset => {
    if (!asset) return;
    if (!isTreatableAssetId(asset.assetId) || isExemptAsset(asset.assetId, asset.assetName)) {
      return;
    }
    if (asset.fiscalQty === undefined || asset.fiscalQty === null) {
      return;
    }

    const phys = Math.max(0, (asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty) || 0);
    const fisc = Math.max(0, Number(asset.fiscalQty) || 0);
    const comodato = Math.max(0, Number(asset.comodatoQty) || 0);
    const recolha = Math.max(0, Number(asset.recolhaQty) || 0);

    const netDiff = phys + comodato - recolha - fisc;
    if (netDiff < 0) {
      const falta = Math.abs(netDiff);
      const isCrate = isCrateAsset(asset.assetId, asset.assetName);
      shortageQty += falta;
      if (isCrate) crateShortageQty += falta;
      else bottleShortageQty += falta;
      shortageItems.push({
        assetId: asset.assetId || 'desconhecido',
        assetName: asset.assetName || 'Ativo de Giro',
        qty: falta,
        isCrate
      });
    }
  });

  return { shortageQty, bottleShortageQty, crateShortageQty, shortageItems };
}

function computeAuditAssetVolume(
  audit: AuditSession,
  hasBottlePointedRefugos: boolean,
  isAuditBlitz: boolean
): number {
  const isFiscallySettled = Boolean(
    audit.status === 'finalizado_ok' ||
    audit.status === 'finalizado_divergente' ||
    (audit.status as string) === 'fechado' ||
    audit.status === 'recontagem_finalizada' ||
    audit.baixaConcluida ||
    audit.pdfDownloaded
  );

  let bottleUnits = 0;
  let crateUnits = 0;

  (audit.assets || []).forEach(asset => {
    if (!asset) return;
    if (!isTreatableAssetId(asset.assetId) || isExemptAsset(asset.assetId, asset.assetName)) {
      return;
    }
    const phys = Math.max(0, (asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty) || 0);
    const fisc = (isFiscallySettled && asset.fiscalQty !== undefined && asset.fiscalQty !== null)
      ? Math.max(0, Number(asset.fiscalQty) || 0)
      : 0;

    // Volume base = max between physical returned and fiscal expected so 100% shortages still have denominator > 0
    const qty = Math.max(phys, fisc);
    if (qty <= 0) return;

    if (isCrateAsset(asset.assetId, asset.assetName)) {
      crateUnits += qty;
    } else {
      bottleUnits += qty;
    }
  });

  if (bottleUnits > 0) {
    return bottleUnits + crateUnits;
  }
  if (crateUnits > 0) {
    // Only multiply crates by 24 when measuring bottle-level refugos/blitz without bottle asset counts
    if (hasBottlePointedRefugos || isAuditBlitz) {
      return crateUnits * 24;
    }
    return crateUnits;
  }
  if ((audit.blitzBoxesChecked || 0) > 0) {
    return (audit.blitzBoxesChecked || 0) * 24;
  }
  return 0;
}

export function computeRefugoAnalytics({
  audits,
  drivers,
  importedRoutes = [],
  blitzEntries = [],
  returnForecasts = [],
  filter = {}
}: {
  audits: AuditSession[];
  drivers: Driver[];
  importedRoutes?: ImportedRoute[];
  blitzEntries?: BlitzRefugoEntry[];
  returnForecasts?: ReturnForecast[];
  filter?: RefugoOriginFilter | RefugoAnalyticsFilter;
}): RefugoAnalyticsSummary {
  const normalizedFilter: RefugoAnalyticsFilter =
    typeof filter === 'string' ? { origin: filter } : filter;

  const { startDate, endDate, origin = 'todos', search = '' } = normalizedFilter;
  const searchLower = search.trim().toLowerCase();

  const cleanIdForMatch = (id: string) => (id || '').trim().toUpperCase().replace(/^G/, '').replace(/^0+/, '');

  // Raw map only to extract label of historical TEMP_ entries if needed
  const rawDriverByIdUpper = new Map<string, Driver>();
  (drivers || []).forEach(d => {
    if (d && d.id) rawDriverByIdUpper.set(d.id.trim().toUpperCase(), d);
  });

  // Build quick driver/route/forecast lookup indexes ONLY from officially registered collaborators
  const registeredDrivers = (drivers || []).filter(isOfficiallyRegisteredDriver);
  const regMotoristaByIdUpper = new Map<string, Driver>();
  const regMotoristaByCleanId = new Map<string, Driver>();
  const regMotoristaByNameNorm = new Map<string, Driver>();
  const regHelperByIdUpper = new Map<string, Driver>();
  const regHelperByCleanId = new Map<string, Driver>();
  const regHelperByNameNorm = new Map<string, Driver>();
  const regAnyByIdUpper = new Map<string, Driver>();
  const regAnyByCleanId = new Map<string, Driver>();
  const regAnyByNameNorm = new Map<string, Driver>();

  registeredDrivers.forEach(d => {
    const idUp = (d.id || '').trim().toUpperCase();
    const idClean = cleanIdForMatch(d.id || '');
    const nameNorm = d.name ? normalizePersonKey(d.name) : '';

    if (idUp) {
      regAnyByIdUpper.set(idUp, d);
      if (d.role === 'MOTORISTA') regMotoristaByIdUpper.set(idUp, d);
      else if (d.role === 'AJUDANTE') regHelperByIdUpper.set(idUp, d);
    }
    if (idClean) {
      regAnyByCleanId.set(idClean, d);
      if (d.role === 'MOTORISTA') regMotoristaByCleanId.set(idClean, d);
      else if (d.role === 'AJUDANTE') regHelperByCleanId.set(idClean, d);
    }
    if (nameNorm) {
      regAnyByNameNorm.set(nameNorm, d);
      if (d.role === 'MOTORISTA') regMotoristaByNameNorm.set(nameNorm, d);
      else if (d.role === 'AJUDANTE') regHelperByNameNorm.set(nameNorm, d);
    }
  });

  const routeByMapUpper = new Map<string, ImportedRoute>();
  (importedRoutes || []).forEach(r => {
    if (!r || !r.routeMap) return;
    const upper = r.routeMap.trim().toUpperCase();
    const norm = normalizeMapCode(r.routeMap).toUpperCase();
    if (upper && !routeByMapUpper.has(upper)) routeByMapUpper.set(upper, r);
    if (norm && !routeByMapUpper.has(norm)) routeByMapUpper.set(norm, r);
  });

  const forecastByMapUpper = new Map<string, ReturnForecast>();
  const forecastByDatePlateUpper = new Map<string, ReturnForecast>();
  const forecastByPlateUpper = new Map<string, ReturnForecast>();
  (returnForecasts || []).forEach(f => {
    if (!f) return;
    if (f.routeMap) {
      forecastByMapUpper.set(f.routeMap.trim().toUpperCase(), f);
      forecastByMapUpper.set(normalizeMapCode(f.routeMap).toUpperCase(), f);
    }
    if (f.plate) {
      const pUp = f.plate.trim().toUpperCase();
      forecastByPlateUpper.set(pUp, f);
      const fDate = (f.updatedAt || '').slice(0, 10);
      if (fDate) {
        forecastByDatePlateUpper.set(`${fDate}|${pUp}`, f);
      }
    }
  });

  const resolveRouteForAudit = (audit: AuditSession): ImportedRoute | undefined => {
    const upper = (audit.routeMap || '').trim().toUpperCase();
    const norm = normalizeMapCode(audit.routeMap || '').toUpperCase();
    return (
      routeByMapUpper.get(upper) ||
      routeByMapUpper.get(norm) ||
      (audit.unifiedMaps || [])
        .map(m => routeByMapUpper.get(m.trim().toUpperCase()) || routeByMapUpper.get(normalizeMapCode(m).toUpperCase()))
        .find(Boolean)
    );
  };

  const findRegisteredPerson = (
    rawId: string,
    rawName: string,
    preferredRole: 'MOTORISTA' | 'AJUDANTE'
  ): Driver | undefined => {
    const idMap = preferredRole === 'MOTORISTA' ? regMotoristaByIdUpper : regHelperByIdUpper;
    const cleanMap = preferredRole === 'MOTORISTA' ? regMotoristaByCleanId : regHelperByCleanId;
    const nameMap = preferredRole === 'MOTORISTA' ? regMotoristaByNameNorm : regHelperByNameNorm;

    const idUp = (rawId || '').trim().toUpperCase();
    const isPlaceholderId =
      !idUp ||
      idUp.startsWith('TEMP_') ||
      ['TEMPORARIO', 'SOLICITAR_CADASTRO', 'DESCONHECIDO', 'N/A', 'DIARISTA', 'SEM_MATRICULA'].includes(idUp);

    if (!isPlaceholderId) {
      const byExact = idMap.get(idUp) || regAnyByIdUpper.get(idUp);
      if (byExact && byExact.role === preferredRole) return byExact;
      const clean = cleanIdForMatch(idUp);
      if (clean) {
        const byClean = cleanMap.get(clean);
        if (byClean) return byClean;
      }
    }

    const nameNorm = rawName ? normalizePersonKey(rawName) : '';
    if (nameNorm && !['MOTORISTA NAO INFORMADO', 'NAO INFORMADO', 'SEM AJUDANTE', 'N/A', 'TEMPORARIO', 'DIARISTA'].includes(nameNorm)) {
      const byName = nameMap.get(nameNorm);
      if (byName) return byName;
    }

    return undefined;
  };

  const resolveDriver = (audit: AuditSession, matchedRoute?: ImportedRoute) => {
    const rawId = (audit.driverId || matchedRoute?.driverId || '').trim();
    const idUp = rawId.toUpperCase();
    const rawTempObj = idUp ? rawDriverByIdUpper.get(idUp) : undefined;
    const candidateName = (
      (rawTempObj && !isOfficiallyRegisteredDriver(rawTempObj) ? rawTempObj.name : '') ||
      audit.tempDriverName ||
      matchedRoute?.driverName ||
      ''
    ).trim();

    const matchedRegistered = findRegisteredPerson(rawId, candidateName, 'MOTORISTA');
    if (matchedRegistered) {
      return {
        key: `ID:${matchedRegistered.id.trim().toUpperCase()}`,
        id: matchedRegistered.id.trim(),
        name: matchedRegistered.name.trim().toUpperCase(),
        rawLabel: matchedRegistered.name.trim().toUpperCase(),
        isRegistered: true
      };
    }

    // Any unregistered / temporary / unknown driver collapses into ONE single DIARISTA index
    const rawLabel = (candidateName || (!idUp.startsWith('TEMP_') && !['TEMPORARIO', 'SOLICITAR_CADASTRO', 'DESCONHECIDO', 'N/A', ''].includes(idUp) ? rawId : '')).trim().toUpperCase();
    return {
      key: 'DIARISTA_UNIFICADO',
      id: 'DIARISTA',
      name: 'DIARISTA',
      rawLabel: rawLabel || 'DIARISTA',
      isRegistered: false
    };
  };

  const resolveHelper = (audit: AuditSession, matchedRoute?: ImportedRoute, plateUpper?: string, effectiveDate?: string) => {
    const forecast = forecastByMapUpper.get((audit.routeMap || '').trim().toUpperCase())
      || forecastByMapUpper.get(normalizeMapCode(audit.routeMap || '').toUpperCase())
      || (effectiveDate && plateUpper ? forecastByDatePlateUpper.get(`${effectiveDate}|${plateUpper}`) : undefined)
      || (plateUpper ? forecastByPlateUpper.get(plateUpper) : undefined);

    const rawId = (audit.helperId || matchedRoute?.helperId || '').trim();
    const idUp = rawId.toUpperCase();
    const rawTempObj = idUp ? rawDriverByIdUpper.get(idUp) : undefined;
    const candidateName = (
      (rawTempObj && !isOfficiallyRegisteredDriver(rawTempObj) ? rawTempObj.name : '') ||
      audit.tempHelperName ||
      matchedRoute?.helperName ||
      forecast?.helperName ||
      ''
    ).trim();

    // Primary lookup: officially registered AJUDANTE
    let matchedRegistered = findRegisteredPerson(rawId, candidateName, 'AJUDANTE');

    // Fallback: if helper was omitted and driverId itself happened to belong to a registered AJUDANTE
    if (!matchedRegistered && audit.driverId) {
      const driverSlotAsHelper = findRegisteredPerson(audit.driverId, audit.tempDriverName || '', 'AJUDANTE');
      if (driverSlotAsHelper) {
        matchedRegistered = driverSlotAsHelper;
      }
    }

    // Fallback: if helperId/name matches any officially registered collaborator (e.g., motorista atuando como ajudante)
    if (!matchedRegistered) {
      const clean = cleanIdForMatch(rawId);
      const isPlaceholderId = !idUp || idUp.startsWith('TEMP_') || ['TEMPORARIO', 'SOLICITAR_CADASTRO', 'DESCONHECIDO', 'N/A', 'DIARISTA'].includes(idUp);
      if (!isPlaceholderId) {
        matchedRegistered = regAnyByIdUpper.get(idUp) || (clean ? regAnyByCleanId.get(clean) : undefined);
      }
      if (!matchedRegistered && candidateName) {
        const nameNorm = normalizePersonKey(candidateName);
        if (nameNorm && !['SEM AJUDANTE', 'NAO INFORMADO', 'N/A'].includes(nameNorm)) {
          matchedRegistered = regAnyByNameNorm.get(nameNorm);
        }
      }
    }

    if (matchedRegistered) {
      return {
        key: `ID:${matchedRegistered.id.trim().toUpperCase()}`,
        id: matchedRegistered.id.trim(),
        name: matchedRegistered.name.trim().toUpperCase(),
        hasHelper: true,
        isRegistered: true
      };
    }

    return { key: 'SEM_AJUDANTE', id: 'N/A', name: 'Sem Ajudante Informado', hasHelper: false, isRegistered: false };
  };

  // Accumulators
  const motiveMap: Record<string, number> = {};
  DEFAULT_MOTIVE_KEYS.forEach(k => { motiveMap[k] = 0; });

  const assetMap: Record<string, { assetId: string; assetName: string; totalQty: number; pointedQty: number; shortageQty: number; reasons: Record<string, number> }> = {};
  const blitzPlateMap: Record<string, BlitzPlateRankItem> = {};

  interface InternalVehicleAccum {
    plate: string;
    totalRefugoQty: number;
    pointedRefugoQty: number;
    assetShortageQty: number;
    routineRefugoQty: number;
    blitzRefugoQty: number;
    measuredRefugoQty: number;
    measuredVolume: number;
    totalTrips: number;
    tripsWithRefugo: number;
    blitzTrips: number;
    blitzBoxesChecked: number;
    reasons: Record<string, number>;
    driversMap: Record<string, PersonRefugoOnVehicle>;
    helpersMap: Record<string, PersonRefugoOnVehicle>;
    records: VehicleTripRefugoDetail[];
  }

  interface InternalPersonAccum {
    key: string;
    id: string;
    name: string;
    role: 'MOTORISTA' | 'AJUDANTE';
    totalRefugoQty: number;
    pointedRefugoQty: number;
    assetShortageQty: number;
    measuredRefugoQty: number;
    measuredVolume: number;
    totalTrips: number;
    tripsWithRefugo: number;
    platesMap: Record<string, number>;
    reasons: Record<string, number>;
  }

  const vehicleMap: Record<string, InternalVehicleAccum> = {};
  const driverGlobalMap: Record<string, InternalPersonAccum> = {};
  const helperGlobalMap: Record<string, InternalPersonAccum> = {};

  let totalRefugos = 0;
  let pointedRefugos = 0;
  let assetShortageRefugos = 0;
  let routineRealRefugos = 0;
  let blitzRefugos = 0;
  let estimatedRefugos = 0;
  let measuredRefugos = 0;
  let measuredPointedRefugos = 0;
  let totalMeasuredVolume = 0;
  let totalAuditsAnalysed = 0;
  let auditsWithRefugoCount = 0;
  let blitzCount = 0;
  let blitzBoxesChecked = 0;
  let blitzAvariasFound = 0;

  const filteredAuditsWithRefugos: AuditSession[] = [];
  const auditCoveredDatePlateKeys = new Set<string>();

  const ensureVehicle = (plate: string): InternalVehicleAccum => {
    if (!vehicleMap[plate]) {
      vehicleMap[plate] = {
        plate,
        totalRefugoQty: 0,
        pointedRefugoQty: 0,
        assetShortageQty: 0,
        routineRefugoQty: 0,
        blitzRefugoQty: 0,
        measuredRefugoQty: 0,
        measuredVolume: 0,
        totalTrips: 0,
        tripsWithRefugo: 0,
        blitzTrips: 0,
        blitzBoxesChecked: 0,
        reasons: {},
        driversMap: {},
        helpersMap: {},
        records: []
      };
    }
    return vehicleMap[plate];
  };

  const ensurePersonGlobal = (
    targetMap: Record<string, InternalPersonAccum>,
    person: { key: string; id: string; name: string },
    role: 'MOTORISTA' | 'AJUDANTE'
  ): InternalPersonAccum => {
    if (!targetMap[person.key]) {
      targetMap[person.key] = {
        key: person.key,
        id: person.id,
        name: person.name,
        role,
        totalRefugoQty: 0,
        pointedRefugoQty: 0,
        assetShortageQty: 0,
        measuredRefugoQty: 0,
        measuredVolume: 0,
        totalTrips: 0,
        tripsWithRefugo: 0,
        platesMap: {},
        reasons: {}
      };
    }
    return targetMap[person.key];
  };

  const ensurePersonOnVehicle = (
    targetMap: Record<string, PersonRefugoOnVehicle>,
    person: { key: string; id: string; name: string },
    role: 'MOTORISTA' | 'AJUDANTE'
  ): PersonRefugoOnVehicle => {
    if (!targetMap[person.key]) {
      targetMap[person.key] = {
        key: person.key,
        id: person.id,
        name: person.name,
        role,
        refugoQty: 0,
        pointedRefugoQty: 0,
        assetShortageQty: 0,
        measuredRefugoQty: 0,
        measuredVolume: 0,
        refugoRatePct: null,
        shareInVehiclePct: 0,
        tripsCount: 0,
        tripsWithRefugo: 0,
        topReason: '-'
      };
    }
    return targetMap[person.key];
  };

  // Process all audits
  (audits || []).forEach(audit => {
    if (!audit) return;

    const matchedRoute = resolveRouteForAudit(audit);
    const effectiveDate = getAuditEffectiveDate(audit);

    if (startDate && (!effectiveDate || effectiveDate < startDate)) return;
    if (endDate && (!effectiveDate || effectiveDate > endDate)) return;

    const isAuditBlitz = Boolean(
      audit.isBlitz ||
      audit.blitzBoxesChecked !== undefined ||
      matchedRoute?.isBlitz
    );
    const isAuditEstimated = Boolean(audit.isEstimated);

    const shortageStats = computeAuditAssetShortages(audit);
    const auditShortageQty = shortageStats.shortageQty;

    if (origin === 'blitz' && !isAuditBlitz) return;
    if (origin === 'estimado' && !isAuditEstimated) return;
    if (origin === 'real' && isAuditEstimated) return;
    if (origin === 'faltas' && auditShortageQty <= 0) return;

    const plateUpper = (audit.plate || matchedRoute?.plate || 'SEM PLACA').trim().toUpperCase();
    const driverInfo = resolveDriver(audit, matchedRoute);
    const helperInfo = resolveHelper(audit, matchedRoute, plateUpper, effectiveDate);

    if (searchLower) {
      const hay = `${plateUpper} ${audit.routeMap || ''} ${driverInfo.name} ${driverInfo.id} ${driverInfo.rawLabel || ''} ${helperInfo.name} ${helperInfo.id}`.toLowerCase();
      if (!hay.includes(searchLower)) return;
    }

    const routineItems = Array.isArray(audit.refugos) ? audit.refugos.filter(r => (Number(r.qty) || 0) > 0) : [];
    const routineQty = routineItems.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
    const blitzRecordedAvarias = Number(audit.blitzAvariasFound) || 0;
    // Never double-count routine items and blitzAvariasFound on the same audit
    const pointedAuditQty = Math.max(routineQty, blitzRecordedAvarias);

    // Combined refugo qty = apontamentos de refugo + faltas de ativos de giro
    const effectiveAuditRefugoQty = pointedAuditQty + auditShortageQty;

    const hasBottlePointedRefugos = routineItems.some(r => !isCrateAsset(r.assetId, r.assetName)) || blitzRecordedAvarias > 0;
    const measuredVolume = computeAuditAssetVolume(audit, hasBottlePointedRefugos, isAuditBlitz);

    if (effectiveDate && plateUpper && pointedAuditQty > 0) {
      auditCoveredDatePlateKeys.add(`${effectiveDate}|${plateUpper}`);
    }

    totalAuditsAnalysed += 1;
    if (effectiveAuditRefugoQty > 0) {
      auditsWithRefugoCount += 1;
      filteredAuditsWithRefugos.push(audit);
    }

    totalRefugos += effectiveAuditRefugoQty;
    pointedRefugos += pointedAuditQty;
    assetShortageRefugos += auditShortageQty;

    if (isAuditEstimated) {
      estimatedRefugos += pointedAuditQty;
    } else if (isAuditBlitz) {
      blitzRefugos += pointedAuditQty;
    } else {
      routineRealRefugos += pointedAuditQty;
    }

    if (measuredVolume > 0) {
      totalMeasuredVolume += measuredVolume;
      measuredRefugos += effectiveAuditRefugoQty;
      measuredPointedRefugos += pointedAuditQty;
    }

    // Track Blitz statistics (include completed blitz audits even if blitzBoxesChecked was filled or isBlitz set on finalized)
    const isCompletedAudit = audit.status !== 'em_aberto' && audit.status !== 'reconferencia';
    if (audit.blitzBoxesChecked !== undefined || (isAuditBlitz && isCompletedAudit && pointedAuditQty > 0)) {
      const boxes = audit.blitzBoxesChecked ?? 0;
      const avarias = Math.max(blitzRecordedAvarias, isAuditBlitz ? routineQty : 0);
      blitzCount += 1;
      blitzBoxesChecked += boxes;
      blitzAvariasFound += avarias;

      if (!blitzPlateMap[plateUpper]) {
        blitzPlateMap[plateUpper] = {
          plate: plateUpper,
          blitzCount: 0,
          boxesChecked: 0,
          avariasFound: 0,
          avariasPerBox: 0,
          refugoRatePct: 0
        };
      }
      blitzPlateMap[plateUpper].blitzCount += 1;
      blitzPlateMap[plateUpper].boxesChecked += boxes;
      blitzPlateMap[plateUpper].avariasFound += avarias;
    }

    // Reasons and Assets aggregation (pointed refugos + asset shortages)
    const tripMotives: Record<string, number> = {};
    if (routineItems.length > 0) {
      routineItems.forEach(ref => {
        const q = Number(ref.qty) || 0;
        if (q <= 0) return;
        const reasonName = (ref.reason || 'OUTROS').trim().toUpperCase();
        motiveMap[reasonName] = (motiveMap[reasonName] || 0) + q;
        tripMotives[reasonName] = (tripMotives[reasonName] || 0) + q;

        const aId = ref.assetId || 'desconhecido';
        const aName = ref.assetName || 'Ativo de Giro';
        if (!assetMap[aId]) {
          assetMap[aId] = { assetId: aId, assetName: aName, totalQty: 0, pointedQty: 0, shortageQty: 0, reasons: {} };
        }
        assetMap[aId].totalQty += q;
        assetMap[aId].pointedQty += q;
        assetMap[aId].reasons[reasonName] = (assetMap[aId].reasons[reasonName] || 0) + q;
      });
    } else if (blitzRecordedAvarias > 0) {
      const fallbackMotive = 'AVARIA EM BLITZ';
      motiveMap[fallbackMotive] = (motiveMap[fallbackMotive] || 0) + blitzRecordedAvarias;
      tripMotives[fallbackMotive] = blitzRecordedAvarias;
    }

    if (auditShortageQty > 0) {
      const shortageMotive = 'FALTA DE ATIVO DE GIRO';
      motiveMap[shortageMotive] = (motiveMap[shortageMotive] || 0) + auditShortageQty;
      tripMotives[shortageMotive] = (tripMotives[shortageMotive] || 0) + auditShortageQty;

      shortageStats.shortageItems.forEach(sItem => {
        const aId = sItem.assetId || 'desconhecido';
        const aName = sItem.assetName || 'Ativo de Giro';
        if (!assetMap[aId]) {
          assetMap[aId] = { assetId: aId, assetName: aName, totalQty: 0, pointedQty: 0, shortageQty: 0, reasons: {} };
        }
        assetMap[aId].totalQty += sItem.qty;
        assetMap[aId].shortageQty += sItem.qty;
        assetMap[aId].reasons[shortageMotive] = (assetMap[aId].reasons[shortageMotive] || 0) + sItem.qty;
      });
    }

    // Aggregate per Vehicle
    const veh = ensureVehicle(plateUpper);
    veh.totalTrips += 1;
    veh.measuredVolume += measuredVolume;
    if (isAuditBlitz) {
      veh.blitzTrips += 1;
      veh.blitzBoxesChecked += audit.blitzBoxesChecked || 0;
    }
    if (effectiveAuditRefugoQty > 0) {
      veh.tripsWithRefugo += 1;
      veh.totalRefugoQty += effectiveAuditRefugoQty;
      veh.pointedRefugoQty += pointedAuditQty;
      veh.assetShortageQty += auditShortageQty;
      if (isAuditBlitz) veh.blitzRefugoQty += pointedAuditQty;
      else veh.routineRefugoQty += pointedAuditQty;
      if (measuredVolume > 0) veh.measuredRefugoQty += effectiveAuditRefugoQty;
      Object.entries(tripMotives).forEach(([m, q]) => {
        veh.reasons[m] = (veh.reasons[m] || 0) + q;
      });
    }

    // Driver on this Vehicle & Global Driver
    const drvVeh = ensurePersonOnVehicle(veh.driversMap, driverInfo, 'MOTORISTA');
    drvVeh.tripsCount += 1;
    drvVeh.measuredVolume += measuredVolume;
    if (effectiveAuditRefugoQty > 0) {
      drvVeh.tripsWithRefugo += 1;
      drvVeh.refugoQty += effectiveAuditRefugoQty;
      drvVeh.pointedRefugoQty += pointedAuditQty;
      drvVeh.assetShortageQty += auditShortageQty;
      if (measuredVolume > 0) drvVeh.measuredRefugoQty += effectiveAuditRefugoQty;
    }

    const drvGlobal = ensurePersonGlobal(driverGlobalMap, driverInfo, 'MOTORISTA');
    drvGlobal.totalTrips += 1;
    drvGlobal.measuredVolume += measuredVolume;
    if (effectiveAuditRefugoQty > 0) {
      drvGlobal.tripsWithRefugo += 1;
      drvGlobal.totalRefugoQty += effectiveAuditRefugoQty;
      drvGlobal.pointedRefugoQty += pointedAuditQty;
      drvGlobal.assetShortageQty += auditShortageQty;
      if (measuredVolume > 0) drvGlobal.measuredRefugoQty += effectiveAuditRefugoQty;
      drvGlobal.platesMap[plateUpper] = (drvGlobal.platesMap[plateUpper] || 0) + effectiveAuditRefugoQty;
      Object.entries(tripMotives).forEach(([m, q]) => {
        drvGlobal.reasons[m] = (drvGlobal.reasons[m] || 0) + q;
      });
    }

    // Helper on this Vehicle & Global Helper (only real identified helpers enter helper rankings)
    if (helperInfo.hasHelper) {
      const hlpVeh = ensurePersonOnVehicle(veh.helpersMap, helperInfo, 'AJUDANTE');
      hlpVeh.tripsCount += 1;
      hlpVeh.measuredVolume += measuredVolume;
      if (effectiveAuditRefugoQty > 0) {
        hlpVeh.tripsWithRefugo += 1;
        hlpVeh.refugoQty += effectiveAuditRefugoQty;
        hlpVeh.pointedRefugoQty += pointedAuditQty;
        hlpVeh.assetShortageQty += auditShortageQty;
        if (measuredVolume > 0) hlpVeh.measuredRefugoQty += effectiveAuditRefugoQty;
      }

      const hlpGlobal = ensurePersonGlobal(helperGlobalMap, helperInfo, 'AJUDANTE');
      hlpGlobal.totalTrips += 1;
      hlpGlobal.measuredVolume += measuredVolume;
      if (effectiveAuditRefugoQty > 0) {
        hlpGlobal.tripsWithRefugo += 1;
        hlpGlobal.totalRefugoQty += effectiveAuditRefugoQty;
        hlpGlobal.pointedRefugoQty += pointedAuditQty;
        hlpGlobal.assetShortageQty += auditShortageQty;
        if (measuredVolume > 0) hlpGlobal.measuredRefugoQty += effectiveAuditRefugoQty;
        hlpGlobal.platesMap[plateUpper] = (hlpGlobal.platesMap[plateUpper] || 0) + effectiveAuditRefugoQty;
        Object.entries(tripMotives).forEach(([m, q]) => {
          hlpGlobal.reasons[m] = (hlpGlobal.reasons[m] || 0) + q;
        });
      }
    }

    if (effectiveAuditRefugoQty > 0 || isAuditBlitz) {
      const motivesSummary = Object.entries(tripMotives)
        .sort((a, b) => b[1] - a[1])
        .map(([m, q]) => `${m} (${q})`)
        .join(', ');

      veh.records.push({
        id: audit.id,
        routeMap: audit.routeMap,
        date: effectiveDate,
        plate: plateUpper,
        driverName: driverInfo.isRegistered
          ? driverInfo.name
          : (driverInfo.rawLabel && driverInfo.rawLabel !== 'DIARISTA' ? `DIARISTA (${driverInfo.rawLabel})` : 'DIARISTA'),
        driverId: driverInfo.id,
        helperName: helperInfo.name,
        helperId: helperInfo.id,
        refugoQty: effectiveAuditRefugoQty,
        pointedRefugoQty: pointedAuditQty,
        assetShortageQty: auditShortageQty,
        measuredVolume,
        refugoRatePct: measuredVolume > 0 ? Math.min(100, (effectiveAuditRefugoQty / measuredVolume) * 100) : null,
        isBlitz: isAuditBlitz,
        isEstimated: isAuditEstimated,
        motivesSummary: motivesSummary || 'Sem detalhe de motivo',
        source: 'audit'
      });
    }
  });

  // Also integrate standalone BlitzRefugoEntry records (recorded in Liga DPO) if not already covered by an audit on the same date+plate
  if (origin !== 'estimado' && origin !== 'real' && origin !== 'faltas') {
    (blitzEntries || []).forEach(entry => {
      if (!entry) return;
      const entryDate = (entry.date || entry.completedAt?.split('T')[0] || '').slice(0, 10);
      if (startDate && (!entryDate || entryDate < startDate)) return;
      if (endDate && (!entryDate || entryDate > endDate)) return;

      const plateUpper = (entry.plate || 'SEM PLACA').trim().toUpperCase();
      if (entryDate && plateUpper && auditCoveredDatePlateKeys.has(`${entryDate}|${plateUpper}`)) {
        return; // Already represented in audits
      }

      const itemsSum = (entry.items || []).reduce((s, it) => s + (Number(it.qty) || 0), 0);
      if (itemsSum <= 0) return;

      const matchedRoute = entry.routeMap
        ? (routeByMapUpper.get(entry.routeMap.trim().toUpperCase()) || routeByMapUpper.get(normalizeMapCode(entry.routeMap).toUpperCase()))
        : undefined;

      const fakeAudit = {
        routeMap: entry.routeMap || 'BLITZ-DPO',
        driverId: matchedRoute?.driverId || '',
        tempDriverName: matchedRoute?.driverName,
        helperId: matchedRoute?.helperId,
        tempHelperName: matchedRoute?.helperName
      } as AuditSession;

      const driverInfo = resolveDriver(fakeAudit, matchedRoute);
      const helperInfo = resolveHelper(fakeAudit, matchedRoute, plateUpper, entryDate);

      if (searchLower) {
        const hay = `${plateUpper} ${entry.routeMap || ''} ${driverInfo.name} ${driverInfo.rawLabel || ''} ${helperInfo.name}`.toLowerCase();
        if (!hay.includes(searchLower)) return;
      }

      totalRefugos += itemsSum;
      pointedRefugos += itemsSum;
      blitzRefugos += itemsSum;
      blitzCount += 1;
      blitzAvariasFound += itemsSum;
      auditsWithRefugoCount += 1;
      totalAuditsAnalysed += 1;

      if (!blitzPlateMap[plateUpper]) {
        blitzPlateMap[plateUpper] = {
          plate: plateUpper,
          blitzCount: 0,
          boxesChecked: 0,
          avariasFound: 0,
          avariasPerBox: 0,
          refugoRatePct: 0
        };
      }
      blitzPlateMap[plateUpper].blitzCount += 1;
      blitzPlateMap[plateUpper].avariasFound += itemsSum;

      const tripMotives: Record<string, number> = {};
      (entry.items || []).forEach(it => {
        const q = Number(it.qty) || 0;
        if (q <= 0) return;
        const rName = (it.reason || 'BLITZ DE REFUGO').trim().toUpperCase();
        motiveMap[rName] = (motiveMap[rName] || 0) + q;
        tripMotives[rName] = (tripMotives[rName] || 0) + q;
      });

      const veh = ensureVehicle(plateUpper);
      veh.totalTrips += 1;
      veh.tripsWithRefugo += 1;
      veh.blitzTrips += 1;
      veh.totalRefugoQty += itemsSum;
      veh.pointedRefugoQty += itemsSum;
      veh.blitzRefugoQty += itemsSum;
      Object.entries(tripMotives).forEach(([m, q]) => {
        veh.reasons[m] = (veh.reasons[m] || 0) + q;
      });

      const drvVeh = ensurePersonOnVehicle(veh.driversMap, driverInfo, 'MOTORISTA');
      drvVeh.tripsCount += 1;
      drvVeh.tripsWithRefugo += 1;
      drvVeh.refugoQty += itemsSum;
      drvVeh.pointedRefugoQty += itemsSum;

      const drvGlobal = ensurePersonGlobal(driverGlobalMap, driverInfo, 'MOTORISTA');
      drvGlobal.totalTrips += 1;
      drvGlobal.tripsWithRefugo += 1;
      drvGlobal.totalRefugoQty += itemsSum;
      drvGlobal.pointedRefugoQty += itemsSum;
      drvGlobal.platesMap[plateUpper] = (drvGlobal.platesMap[plateUpper] || 0) + itemsSum;
      Object.entries(tripMotives).forEach(([m, q]) => {
        drvGlobal.reasons[m] = (drvGlobal.reasons[m] || 0) + q;
      });

      if (helperInfo.hasHelper) {
        const hlpVeh = ensurePersonOnVehicle(veh.helpersMap, helperInfo, 'AJUDANTE');
        hlpVeh.tripsCount += 1;
        hlpVeh.tripsWithRefugo += 1;
        hlpVeh.refugoQty += itemsSum;
        hlpVeh.pointedRefugoQty += itemsSum;

        const hlpGlobal = ensurePersonGlobal(helperGlobalMap, helperInfo, 'AJUDANTE');
        hlpGlobal.totalTrips += 1;
        hlpGlobal.tripsWithRefugo += 1;
        hlpGlobal.totalRefugoQty += itemsSum;
        hlpGlobal.pointedRefugoQty += itemsSum;
        hlpGlobal.platesMap[plateUpper] = (hlpGlobal.platesMap[plateUpper] || 0) + itemsSum;
        Object.entries(tripMotives).forEach(([m, q]) => {
          hlpGlobal.reasons[m] = (hlpGlobal.reasons[m] || 0) + q;
        });
      }

      veh.records.push({
        id: entry.id,
        routeMap: entry.routeMap || 'BLITZ-DPO',
        date: entryDate,
        plate: plateUpper,
        driverName: driverInfo.isRegistered
          ? driverInfo.name
          : (driverInfo.rawLabel && driverInfo.rawLabel !== 'DIARISTA' ? `DIARISTA (${driverInfo.rawLabel})` : 'DIARISTA'),
        driverId: driverInfo.id,
        helperName: helperInfo.name,
        helperId: helperInfo.id,
        refugoQty: itemsSum,
        pointedRefugoQty: itemsSum,
        assetShortageQty: 0,
        measuredVolume: 0,
        refugoRatePct: null,
        isBlitz: true,
        isEstimated: false,
        motivesSummary: Object.entries(tripMotives).map(([m, q]) => `${m} (${q})`).join(', ') || 'Blitz DPO',
        source: 'liga_blitz'
      });
    });
  }

  // Finalize vehicle ranking list (vehicles with refugos, asset shortages, or blitz activity)
  const vehicleRanking: VehicleRefugoRankItem[] = Object.values(vehicleMap)
    .filter(v => v.totalRefugoQty > 0 || v.blitzTrips > 0)
    .map(v => {
      const refugoRatePct = v.measuredVolume > 0
        ? Math.min(100, (v.measuredRefugoQty / v.measuredVolume) * 100)
        : null;
      const shareOfTotalPct = totalRefugos > 0 ? (v.totalRefugoQty / totalRefugos) * 100 : 0;
      const topMotiveEntry = Object.entries(v.reasons).sort((a, b) => b[1] - a[1])[0];

      const driversInvolved = Object.values(v.driversMap)
        .filter(d => d.refugoQty > 0 || d.tripsCount > 0)
        .map(d => ({
          ...d,
          refugoRatePct: d.measuredVolume > 0 ? Math.min(100, (d.measuredRefugoQty / d.measuredVolume) * 100) : null,
          shareInVehiclePct: v.totalRefugoQty > 0 ? (d.refugoQty / v.totalRefugoQty) * 100 : 0
        }))
        .sort((a, b) => b.refugoQty - a.refugoQty || (b.refugoRatePct ?? -1) - (a.refugoRatePct ?? -1));

      const helpersInvolved = Object.values(v.helpersMap)
        .filter(h => h.refugoQty > 0 || h.tripsCount > 0)
        .map(h => ({
          ...h,
          refugoRatePct: h.measuredVolume > 0 ? Math.min(100, (h.measuredRefugoQty / h.measuredVolume) * 100) : null,
          shareInVehiclePct: v.totalRefugoQty > 0 ? (h.refugoQty / v.totalRefugoQty) * 100 : 0
        }))
        .sort((a, b) => b.refugoQty - a.refugoQty || (b.refugoRatePct ?? -1) - (a.refugoRatePct ?? -1));

      return {
        plate: v.plate,
        totalRefugoQty: v.totalRefugoQty,
        pointedRefugoQty: v.pointedRefugoQty,
        assetShortageQty: v.assetShortageQty,
        routineRefugoQty: v.routineRefugoQty,
        blitzRefugoQty: v.blitzRefugoQty,
        measuredRefugoQty: v.measuredRefugoQty,
        measuredVolume: v.measuredVolume,
        refugoRatePct,
        shareOfTotalPct,
        totalTrips: v.totalTrips,
        tripsWithRefugo: v.tripsWithRefugo,
        blitzTrips: v.blitzTrips,
        blitzBoxesChecked: v.blitzBoxesChecked,
        incidenceRatePct: v.totalTrips > 0 ? (v.tripsWithRefugo / v.totalTrips) * 100 : 0,
        topMotive: topMotiveEntry ? topMotiveEntry[0] : '-',
        reasons: v.reasons,
        driversInvolved,
        helpersInvolved,
        records: v.records.sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      };
    })
    .sort((a, b) => {
      const aRate = a.refugoRatePct ?? -1;
      const bRate = b.refugoRatePct ?? -1;
      if (bRate !== aRate) return bRate - aRate;
      return b.totalRefugoQty - a.totalRefugoQty;
    });

  const globalRefugoIndexPct = totalMeasuredVolume > 0
    ? Math.min(100, (measuredRefugos / totalMeasuredVolume) * 100)
    : 0;

  const globalPointedOnlyIndexPct = totalMeasuredVolume > 0
    ? Math.min(100, (measuredPointedRefugos / totalMeasuredVolume) * 100)
    : 0;

  // Critical vehicles: top 5 by refugo rate (or top by share if unmeasured) OR above global index
  const criticalVehiclePlates = new Set<string>();
  const vehiclesWithRefugo = vehicleRanking.filter(v => v.totalRefugoQty > 0);
  vehiclesWithRefugo.slice(0, 5).forEach(v => criticalVehiclePlates.add(v.plate));
  vehiclesWithRefugo.forEach(v => {
    if (v.refugoRatePct !== null && globalRefugoIndexPct > 0 && v.refugoRatePct > globalRefugoIndexPct) {
      criticalVehiclePlates.add(v.plate);
    }
  });

  const vehicleRateByPlate = new Map<string, number | null>();
  vehicleRanking.forEach(v => vehicleRateByPlate.set(v.plate, v.refugoRatePct));

  const finalizePersonList = (mapObj: Record<string, InternalPersonAccum>): GlobalPersonRefugoItem[] =>
    Object.values(mapObj)
      .filter(p => p.totalRefugoQty > 0)
      .map(p => {
        const refugoRatePct = p.measuredVolume > 0
          ? Math.min(100, (p.measuredRefugoQty / p.measuredVolume) * 100)
          : null;
        const shareOfTotalPct = totalRefugos > 0 ? (p.totalRefugoQty / totalRefugos) * 100 : 0;
        const topEntry = Object.entries(p.reasons).sort((a, b) => b[1] - a[1])[0];
        const platesList = Object.entries(p.platesMap)
          .map(([plate, refugoQty]) => ({
            plate,
            refugoQty,
            refugoRatePct: vehicleRateByPlate.get(plate) ?? null
          }))
          .sort((a, b) => b.refugoQty - a.refugoQty);

        const criticalPlates = platesList.filter(pl => criticalVehiclePlates.has(pl.plate));
        const criticalRefugoQty = criticalPlates.reduce((s, pl) => s + pl.refugoQty, 0);

        return {
          key: p.key,
          id: p.id,
          name: p.name,
          role: p.role,
          totalRefugoQty: p.totalRefugoQty,
          pointedRefugoQty: p.pointedRefugoQty,
          assetShortageQty: p.assetShortageQty,
          measuredRefugoQty: p.measuredRefugoQty,
          measuredVolume: p.measuredVolume,
          refugoRatePct,
          shareOfTotalPct,
          totalTrips: p.totalTrips,
          tripsWithRefugo: p.tripsWithRefugo,
          platesMap: p.platesMap,
          platesList,
          reasons: p.reasons,
          topReason: topEntry ? topEntry[0] : '-',
          involvedInCriticalVehicles: criticalPlates.length > 0,
          criticalPlatesCount: criticalPlates.length,
          criticalRefugoQty
        };
      })
      .sort((a, b) => {
        const aRate = a.refugoRatePct ?? -1;
        const bRate = b.refugoRatePct ?? -1;
        if (bRate !== aRate) return bRate - aRate;
        return b.totalRefugoQty - a.totalRefugoQty;
      });

  const driverRanking = finalizePersonList(driverGlobalMap);
  const helperRanking = finalizePersonList(helperGlobalMap);

  const motiveRanking: MotiveRankItem[] = Object.entries(motiveMap)
    .filter(([, qty]) => qty > 0)
    .map(([motive, qty]) => ({
      motive,
      qty,
      percentage: totalRefugos > 0 ? (qty / totalRefugos) * 100 : 0
    }))
    .sort((a, b) => b.qty - a.qty);

  const assetRanking: AssetRefugoRankItem[] = Object.values(assetMap)
    .map(asset => ({
      ...asset,
      percentage: totalRefugos > 0 ? (asset.totalQty / totalRefugos) * 100 : 0
    }))
    .sort((a, b) => b.totalQty - a.totalQty);

  const blitzPlateRanking: BlitzPlateRankItem[] = Object.values(blitzPlateMap)
    .map(item => {
      const unitsChecked = item.boxesChecked * 24;
      return {
        ...item,
        avariasPerBox: item.boxesChecked > 0 ? item.avariasFound / item.boxesChecked : 0,
        refugoRatePct: unitsChecked > 0 ? Math.min(100, (item.avariasFound / unitsChecked) * 100) : 0
      };
    })
    .sort((a, b) => b.avariasFound - a.avariasFound || b.blitzCount - a.blitzCount || b.boxesChecked - a.boxesChecked);

  return {
    totalRefugos,
    pointedRefugos,
    assetShortageRefugos,
    routineRealRefugos,
    blitzRefugos,
    estimatedRefugos,
    measuredRefugos,
    measuredPointedRefugos,
    totalMeasuredVolume,
    globalRefugoIndexPct,
    globalPointedOnlyIndexPct,
    totalAuditsAnalysed,
    auditsWithRefugoCount,
    blitzCount,
    blitzBoxesChecked,
    blitzAvariasFound,
    vehiclesWithRefugoCount: vehiclesWithRefugo.length,
    driversWithRefugoCount: driverRanking.length,
    helpersWithRefugoCount: helperRanking.length,
    vehicleRanking,
    criticalVehiclePlates,
    driverRanking,
    helperRanking,
    motiveRanking,
    assetRanking,
    blitzPlateRanking,
    filteredAuditsWithRefugos: filteredAuditsWithRefugos.sort((a, b) =>
      getAuditEffectiveDate(b).localeCompare(getAuditEffectiveDate(a))
    )
  };
}
