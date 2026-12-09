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
export type CollaboratorRankingSortMode = 'maior_indice' | 'maior_volume' | 'maior_participacao' | 'maior_incidencia';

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
  isBlitzExecuted?: boolean;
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
  incidenceRatePct: number;
  blitzTrips: number;
  blitzRefugoQty: number;
  platesMap: Record<string, number>;
  platesList: Array<{ plate: string; refugoQty: number; refugoRatePct: number | null }>;
  reasons: Record<string, number>;
  topReason: string;
  involvedInCriticalVehicles: boolean;
  criticalPlatesCount: number;
  criticalRefugoQty: number;
  records: VehicleTripRefugoDetail[];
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

export interface MapRefugoRankItem {
  routeMap: string;
  date: string;
  plate: string;
  driverName: string;
  helperName: string;
  totalRefugoQty: number;
  pointedRefugoQty: number;
  assetShortageQty: number;
  totalAssetsChecked: number;
  refugoRatePct: number | null;
  topMotive: string;
  isBlitz: boolean;
}

export interface BlitzPendingRouteItem {
  routeMap: string;
  plate: string;
  date: string;
  driverName: string;
  status: string;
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
  eligibleMeasuredCount: number;
  globalRefugoIndexPct: number;
  globalPointedOnlyIndexPct: number;
  globalWeightedIndexPct: number;
  blitzRgbRefugos: number;
  blitzRgbVolume: number;
  blitzRgbIndexPct: number;
  totalAuditsAnalysed: number;
  auditsWithRefugoCount: number;
  blitzCount: number;
  blitzDrawnCount: number;
  blitzPendingRoutes: BlitzPendingRouteItem[];
  blitzBoxesChecked: number;
  blitzAvariasFound: number;
  vehiclesWithRefugoCount: number;
  driversWithRefugoCount: number;
  helpersWithRefugoCount: number;
  vehicleRanking: VehicleRefugoRankItem[];
  criticalVehiclePlates: Set<string>;
  driverRanking: GlobalPersonRefugoItem[];
  helperRanking: GlobalPersonRefugoItem[];
  mapRanking: MapRefugoRankItem[];
  mapCollabRanking: GlobalPersonRefugoItem[];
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

export function isRgbAsset(assetId?: string, assetName?: string): boolean {
  const code = getAssetCode(assetId || '', assetName || '');
  const upper = (assetName || '').toUpperCase();
  const rgbCodes = ['786238', '27983', '188006', '198214'];
  if (rgbCodes.includes(code)) return true;
  if (upper.includes('GARRAFA') && !upper.includes('GARRAFEIRA') && !upper.includes('PALETE') && !upper.includes('CHAPATEX')) {
    return true;
  }
  return false;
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
  const hasFiscalEvaluation = Boolean(
    audit.status !== 'em_aberto' ||
    audit.baixaConcluida ||
    audit.pdfDownloaded
  );

  if (!hasFiscalEvaluation) {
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

function getCrateBottleMultiplier(assetId?: string, assetName?: string): number {
  const code = getAssetCode(assetId || '', assetName || '');
  const upperName = (assetName || '').toUpperCase();
  if (code === '188005' || upperName.includes('1L')) return 12;
  if (code === '863059' || upperName.includes('300')) return 23;
  return 24;
}

interface AuditVolumeMetrics {
  measuredVolume: number;
  rgbVolume: number;
}

function computeAuditAssetVolumeMetrics(
  audit: AuditSession,
  hasBottleActivity: boolean,
  hasCrateActivity: boolean,
  isAuditBlitz: boolean
): AuditVolumeMetrics {
  const hasFiscalEvaluation = Boolean(
    audit.status !== 'em_aberto' ||
    audit.baixaConcluida ||
    audit.pdfDownloaded
  );

  let bottleUnits = 0;
  let rgbBottleUnits = 0;
  let crateUnits = 0;
  let crateBottleEquivalent = 0;

  (audit.assets || []).forEach(asset => {
    if (!asset) return;
    if (!isTreatableAssetId(asset.assetId) || isExemptAsset(asset.assetId, asset.assetName)) {
      return;
    }
    const phys = Math.max(0, (asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty) || 0);
    const comodato = Math.max(0, Number(asset.comodatoQty) || 0);
    const recolha = Math.max(0, Number(asset.recolhaQty) || 0);
    const fisc = (hasFiscalEvaluation && asset.fiscalQty !== undefined && asset.fiscalQty !== null)
      ? Math.max(0, (Number(asset.fiscalQty) || 0) - comodato + recolha)
      : 0;

    // Volume base = max between physical returned and fiscal expected so 100% shortages still have denominator > 0
    const qty = Math.max(phys, fisc);
    if (qty <= 0) return;

    if (isCrateAsset(asset.assetId, asset.assetName)) {
      crateUnits += qty;
      crateBottleEquivalent += qty * getCrateBottleMultiplier(asset.assetId, asset.assetName);
    } else {
      bottleUnits += qty;
      if (isRgbAsset(asset.assetId, asset.assetName)) {
        rgbBottleUnits += qty;
      }
    }
  });

  const rgbVolume = rgbBottleUnits > 0
    ? rgbBottleUnits
    : (crateBottleEquivalent > 0 ? crateBottleEquivalent : ((audit.blitzBoxesChecked || 0) * 24));

  if (bottleUnits > 0) {
    // Only add crateUnits if crates themselves had refugo/shortage; otherwise avoid mixing container counts with bottle units
    return {
      measuredVolume: bottleUnits + (hasCrateActivity ? crateUnits : 0),
      rgbVolume
    };
  }
  if (crateUnits > 0) {
    if (hasBottleActivity || (isAuditBlitz && !hasCrateActivity)) {
      return {
        measuredVolume: crateBottleEquivalent,
        rgbVolume
      };
    }
    return {
      measuredVolume: crateUnits,
      rgbVolume
    };
  }
  if ((audit.blitzBoxesChecked || 0) > 0) {
    const blitzVol = (audit.blitzBoxesChecked || 0) * 24;
    return {
      measuredVolume: blitzVol,
      rgbVolume: blitzVol
    };
  }
  return { measuredVolume: 0, rgbVolume: 0 };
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

  interface InternalPersonOnVehicleAccum extends PersonRefugoOnVehicle {
    ratePctSum: number;
    ratePctCount: number;
  }

  interface InternalVehicleAccum {
    plate: string;
    totalRefugoQty: number;
    pointedRefugoQty: number;
    assetShortageQty: number;
    routineRefugoQty: number;
    blitzRefugoQty: number;
    measuredRefugoQty: number;
    measuredVolume: number;
    ratePctSum: number;
    ratePctCount: number;
    totalTrips: number;
    tripsWithRefugo: number;
    blitzTrips: number;
    blitzBoxesChecked: number;
    reasons: Record<string, number>;
    driversMap: Record<string, InternalPersonOnVehicleAccum>;
    helpersMap: Record<string, InternalPersonOnVehicleAccum>;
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
    ratePctSum: number;
    ratePctCount: number;
    totalTrips: number;
    tripsWithRefugo: number;
    blitzTrips: number;
    blitzRefugoQty: number;
    platesMap: Record<string, number>;
    reasons: Record<string, number>;
    records: VehicleTripRefugoDetail[];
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
  let globalRatePctSum = 0;
  let globalPointedRatePctSum = 0;
  let eligibleMeasuredCount = 0;
  let blitzRgbRefugos = 0;
  let blitzRgbVolume = 0;
  let blitzRgbRateSum = 0;
  let blitzRgbRateCount = 0;
  let totalAuditsAnalysed = 0;
  let auditsWithRefugoCount = 0;
  let blitzCount = 0;
  let blitzBoxesChecked = 0;
  let blitzAvariasFound = 0;

  const filteredAuditsWithRefugos: AuditSession[] = [];
  const mapRankingAccum: MapRefugoRankItem[] = [];
  const auditCoveredDatePlateKeys = new Set<string>();
  const auditCoveredDateMapKeys = new Set<string>();
  const cleanAuditVolumeByDateMap = new Map<string, number>();
  const cleanAuditVolumeByDatePlate = new Map<string, number>();
  const executedBlitzDateMapKeys = new Set<string>();
  const executedBlitzDatePlateKeys = new Set<string>();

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
        ratePctSum: 0,
        ratePctCount: 0,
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
        ratePctSum: 0,
        ratePctCount: 0,
        totalTrips: 0,
        tripsWithRefugo: 0,
        blitzTrips: 0,
        blitzRefugoQty: 0,
        platesMap: {},
        reasons: {},
        records: []
      };
    }
    return targetMap[person.key];
  };

  const ensurePersonOnVehicle = (
    targetMap: Record<string, InternalPersonOnVehicleAccum>,
    person: { key: string; id: string; name: string },
    role: 'MOTORISTA' | 'AJUDANTE'
  ): InternalPersonOnVehicleAccum => {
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
        ratePctSum: 0,
        ratePctCount: 0,
        refugoRatePct: null,
        shareInVehiclePct: 0,
        tripsCount: 0,
        tripsWithRefugo: 0,
        topReason: '-'
      };
    }
    return targetMap[person.key];
  };

  // Deduplicate audits to guarantee zero double-counting:
  // 1) Deduplicate by audit.id
  // 2) Deduplicate multiple copies of the same (effectiveDate, normalizeMapCode(routeMap)) (e.g. closedDuplicateAudits)
  const scoreAuditCompleteness = (a: AuditSession): number => {
    let score = 0;
    const isFinalized = a.status === 'finalizado_ok' || a.status === 'finalizado_divergente' || a.baixaConcluida || a.pdfDownloaded;
    if (isFinalized && (a.auxiliarId || (a.history || []).some(h => (h.action || '').includes('Baixa Concluída')))) {
      score += 1000;
    } else if (isFinalized) {
      score += 500;
    } else if (a.status === 'recontagem_finalizada') {
      score += 400;
    } else if (a.status === 'conferido_fisico') {
      score += 300;
    } else if (a.status === 'reconferencia') {
      score += 200;
    }
    if (a.blitzBoxesChecked !== undefined) score += 100;
    if ((a.refugos || []).some(r => (Number(r.qty) || 0) > 0)) score += 80;
    if ((a.assets || []).some(as => (as.physicalQty || 0) > 0 || (as.fiscalQty || 0) > 0 || (as.rePhysicalQty || 0) > 0)) score += 50;
    return score;
  };

  const getAuditTs = (a: AuditSession): string =>
    a.updatedAt || a.closedAt || a.endTime || a.startTime || '';

  const auditsByIdMap = new Map<string, AuditSession>();
  (audits || []).forEach(a => {
    if (!a) return;
    const key = a.id || `anon_${a.routeMap}_${getAuditEffectiveDate(a)}_${a.startTime || ''}`;
    const existing = auditsByIdMap.get(key);
    if (!existing) {
      auditsByIdMap.set(key, a);
    } else {
      const sNew = scoreAuditCompleteness(a);
      const sOld = scoreAuditCompleteness(existing);
      if (sNew > sOld || (sNew === sOld && getAuditTs(a) > getAuditTs(existing))) {
        auditsByIdMap.set(key, a);
      }
    }
  });

  const auditsByDateMap = new Map<string, AuditSession>();
  const standaloneNoMapKeyAudits: AuditSession[] = [];
  auditsByIdMap.forEach(a => {
    const effDate = getAuditEffectiveDate(a);
    const normMap = normalizeMapCode(a.routeMap || '').toUpperCase();
    if (!effDate || !normMap || normMap === 'N/A') {
      standaloneNoMapKeyAudits.push(a);
      return;
    }
    const key = `${effDate}|${normMap}`;
    const existing = auditsByDateMap.get(key);
    if (!existing) {
      auditsByDateMap.set(key, a);
    } else {
      const sNew = scoreAuditCompleteness(a);
      const sOld = scoreAuditCompleteness(existing);
      if (sNew > sOld || (sNew === sOld && getAuditTs(a) > getAuditTs(existing))) {
        auditsByDateMap.set(key, a);
      }
    }
  });

  // Also exclude empty closed-duplicate shells covered by a unifiedMaps audit on the same date
  const unifiedCoveredKeys = new Set<string>();
  auditsByDateMap.forEach(a => {
    if (a.unifiedMaps && a.unifiedMaps.length > 1) {
      const effDate = getAuditEffectiveDate(a);
      if (effDate) {
        a.unifiedMaps.forEach(um => {
          const normUm = normalizeMapCode(um).toUpperCase();
          if (normUm) unifiedCoveredKeys.add(`${effDate}|${normUm}`);
        });
      }
    }
  });

  const deduplicatedAudits: AuditSession[] = [];
  auditsByDateMap.forEach((a, key) => {
    const hasOwnUnified = Boolean(a.unifiedMaps && a.unifiedMaps.length > 1);
    if (!hasOwnUnified && unifiedCoveredKeys.has(key)) {
      const hasOwnData = (a.refugos || []).some(r => (Number(r.qty) || 0) > 0) ||
        a.blitzBoxesChecked !== undefined ||
        (a.assets || []).some(as => (as.physicalQty || 0) > 0 || (as.fiscalQty || 0) > 0 || (as.rePhysicalQty || 0) > 0);
      if (!hasOwnData) return;
    }
    deduplicatedAudits.push(a);
  });
  standaloneNoMapKeyAudits.forEach(a => deduplicatedAudits.push(a));

  // Process all deduplicated audits
  deduplicatedAudits.forEach(audit => {
    if (!audit) return;

    const matchedRoute = resolveRouteForAudit(audit);
    const effectiveDate = getAuditEffectiveDate(audit);

    if (startDate && (!effectiveDate || effectiveDate < startDate)) return;
    if (endDate && (!effectiveDate || effectiveDate > endDate)) return;

    const isRouteOrAuditPernoite = Boolean(audit.isPernoite || matchedRoute?.isPernoite);
    const isAuditBlitz = Boolean(
      audit.blitzBoxesChecked !== undefined ||
      (!isRouteOrAuditPernoite && (audit.isBlitz || matchedRoute?.isBlitz))
    );
    const isAuditEstimated = Boolean(audit.isEstimated);

    const shortageStats = computeAuditAssetShortages(audit);
    const auditShortageQty = shortageStats.shortageQty;

    const routineItems = Array.isArray(audit.refugos) ? audit.refugos.filter(r => (Number(r.qty) || 0) > 0) : [];
    const routineQty = routineItems.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
    const blitzRecordedAvarias = Number(audit.blitzAvariasFound) || 0;
    // Never double-count routine items and blitzAvariasFound on the same audit
    const pointedAuditQty = Math.max(routineQty, blitzRecordedAvarias);

    // Combined refugo qty = apontamentos de refugo + faltas de ativos de giro
    const effectiveAuditRefugoQty = pointedAuditQty + auditShortageQty;

    const hasBottleActivity =
      shortageStats.bottleShortageQty > 0 ||
      routineItems.some(r => !isCrateAsset(r.assetId, r.assetName)) ||
      blitzRecordedAvarias > 0;
    const hasCrateActivity =
      shortageStats.crateShortageQty > 0 ||
      routineItems.some(r => isCrateAsset(r.assetId, r.assetName));

    const volMetrics = computeAuditAssetVolumeMetrics(
      audit,
      hasBottleActivity,
      hasCrateActivity,
      isAuditBlitz
    );
    const measuredVolume = volMetrics.measuredVolume;

    // Skip empty unstarted em_aberto shells that haven't counted anything or pointed any refugos yet
    if (audit.status === 'em_aberto' && effectiveAuditRefugoQty === 0 && measuredVolume === 0 && audit.blitzBoxesChecked === undefined) {
      return;
    }

    if (origin === 'blitz' && !isAuditBlitz) return;
    if (origin === 'estimado' && !isAuditEstimated) return;
    if (origin === 'real' && isAuditEstimated) return;
    if (origin === 'faltas' && auditShortageQty <= 0) return;

    const plateUpper = (audit.plate || matchedRoute?.plate || 'SEM PLACA').trim().toUpperCase();
    const normAuditMap = normalizeMapCode(audit.routeMap || '').toUpperCase();
    const driverInfo = resolveDriver(audit, matchedRoute);
    const helperInfo = resolveHelper(audit, matchedRoute, plateUpper, effectiveDate);

    if (searchLower) {
      const hay = `${plateUpper} ${audit.routeMap || ''} ${driverInfo.name} ${driverInfo.id} ${driverInfo.rawLabel || ''} ${helperInfo.name} ${helperInfo.id}`.toLowerCase();
      if (!hay.includes(searchLower)) return;
    }

    if (effectiveDate && plateUpper && (pointedAuditQty > 0 || audit.blitzBoxesChecked !== undefined)) {
      auditCoveredDatePlateKeys.add(`${effectiveDate}|${plateUpper}`);
    }
    if (effectiveDate && normAuditMap && (pointedAuditQty > 0 || audit.blitzBoxesChecked !== undefined)) {
      auditCoveredDateMapKeys.add(`${effectiveDate}|${normAuditMap}`);
      (audit.unifiedMaps || []).forEach(um => {
        const nUm = normalizeMapCode(um).toUpperCase();
        if (nUm) auditCoveredDateMapKeys.add(`${effectiveDate}|${nUm}`);
      });
    }

    // ONLY conferences drawn in Blitz OR with pointed refugo/asset shortage enter the % Refugo metric
    const hasFinishedOrActivePointing = Boolean(
      audit.status !== 'em_aberto' ||
      effectiveAuditRefugoQty > 0 ||
      audit.blitzBoxesChecked !== undefined
    );
    const isEligibleForRefugoRate = Boolean(
      hasFinishedOrActivePointing && (isAuditBlitz || effectiveAuditRefugoQty > 0)
    );
    const tripRatePct = (isEligibleForRefugoRate && measuredVolume > 0)
      ? Math.min(100, (effectiveAuditRefugoQty / measuredVolume) * 100)
      : null;
    const tripPointedRatePct = (isEligibleForRefugoRate && measuredVolume > 0)
      ? Math.min(100, (pointedAuditQty / measuredVolume) * 100)
      : null;

    // Save clean non-eligible audit volumes to enrich standalone Liga DPO entries if needed
    if (!isEligibleForRefugoRate && measuredVolume > 0 && audit.status !== 'em_aberto') {
      if (effectiveDate && normAuditMap && !cleanAuditVolumeByDateMap.has(`${effectiveDate}|${normAuditMap}`)) {
        cleanAuditVolumeByDateMap.set(`${effectiveDate}|${normAuditMap}`, measuredVolume);
      }
      if (effectiveDate && plateUpper && plateUpper !== 'SEM PLACA' && !cleanAuditVolumeByDatePlate.has(`${effectiveDate}|${plateUpper}`)) {
        cleanAuditVolumeByDatePlate.set(`${effectiveDate}|${plateUpper}`, measuredVolume);
      }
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

    if (isEligibleForRefugoRate && measuredVolume > 0 && tripRatePct !== null && tripPointedRatePct !== null) {
      totalMeasuredVolume += measuredVolume;
      measuredRefugos += effectiveAuditRefugoQty;
      measuredPointedRefugos += pointedAuditQty;
      globalRatePctSum += tripRatePct;
      globalPointedRatePctSum += tripPointedRatePct;
      eligibleMeasuredCount += 1;
    }

    // Track Blitz statistics (only executed Blitzes enter blitzCount & blitzPlateMap)
    const isCompletedAudit = audit.status !== 'em_aberto' && audit.status !== 'reconferencia';
    const isBlitzExecuted = Boolean(
      audit.blitzBoxesChecked !== undefined ||
      (isAuditBlitz && isCompletedAudit && pointedAuditQty > 0)
    );
    if (isBlitzExecuted) {
      const boxes = audit.blitzBoxesChecked ?? 0;
      const avarias = Math.max(blitzRecordedAvarias, isAuditBlitz ? routineQty : 0);
      blitzCount += 1;
      blitzBoxesChecked += boxes;
      blitzAvariasFound += avarias;

      if (effectiveDate && normAuditMap) {
        executedBlitzDateMapKeys.add(`${effectiveDate}|${normAuditMap}`);
        (audit.unifiedMaps || []).forEach(um => {
          const nUm = normalizeMapCode(um).toUpperCase();
          if (nUm) executedBlitzDateMapKeys.add(`${effectiveDate}|${nUm}`);
        });
      }
      if (effectiveDate && plateUpper && plateUpper !== 'SEM PLACA') {
        executedBlitzDatePlateKeys.add(`${effectiveDate}|${plateUpper}`);
      }

      if (volMetrics.rgbVolume > 0) {
        const rgbPointedQty = routineItems.length > 0
          ? routineItems
              .filter(r => isRgbAsset(r.assetId, r.assetName))
              .reduce((s, r) => s + (Number(r.qty) || 0), 0)
          : blitzRecordedAvarias;
        blitzRgbRefugos += rgbPointedQty;
        blitzRgbVolume += volMetrics.rgbVolume;
        blitzRgbRateSum += Math.min(100, (rgbPointedQty / volMetrics.rgbVolume) * 100);
        blitzRgbRateCount += 1;
      }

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

    // Aggregate per Vehicle (only eligible Blitz or refugo/shortage conferences add measuredVolume & rate)
    const veh = ensureVehicle(plateUpper);
    veh.totalTrips += 1;
    if (isEligibleForRefugoRate && measuredVolume > 0 && tripRatePct !== null) {
      veh.measuredVolume += measuredVolume;
      veh.measuredRefugoQty += effectiveAuditRefugoQty;
      veh.ratePctSum += tripRatePct;
      veh.ratePctCount += 1;
    }
    if (isBlitzExecuted) {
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
      Object.entries(tripMotives).forEach(([m, q]) => {
        veh.reasons[m] = (veh.reasons[m] || 0) + q;
      });
    }

    // Driver on this Vehicle & Global Driver
    const drvVeh = ensurePersonOnVehicle(veh.driversMap, driverInfo, 'MOTORISTA');
    drvVeh.tripsCount += 1;
    if (isEligibleForRefugoRate && measuredVolume > 0 && tripRatePct !== null) {
      drvVeh.measuredVolume += measuredVolume;
      drvVeh.measuredRefugoQty += effectiveAuditRefugoQty;
      drvVeh.ratePctSum += tripRatePct;
      drvVeh.ratePctCount += 1;
    }
    if (effectiveAuditRefugoQty > 0) {
      drvVeh.tripsWithRefugo += 1;
      drvVeh.refugoQty += effectiveAuditRefugoQty;
      drvVeh.pointedRefugoQty += pointedAuditQty;
      drvVeh.assetShortageQty += auditShortageQty;
    }

    const drvGlobal = ensurePersonGlobal(driverGlobalMap, driverInfo, 'MOTORISTA');
    drvGlobal.totalTrips += 1;
    if (isEligibleForRefugoRate && measuredVolume > 0 && tripRatePct !== null) {
      drvGlobal.measuredVolume += measuredVolume;
      drvGlobal.measuredRefugoQty += effectiveAuditRefugoQty;
      drvGlobal.ratePctSum += tripRatePct;
      drvGlobal.ratePctCount += 1;
    }
    if (isBlitzExecuted) drvGlobal.blitzTrips += 1;
    if (effectiveAuditRefugoQty > 0) {
      drvGlobal.tripsWithRefugo += 1;
      drvGlobal.totalRefugoQty += effectiveAuditRefugoQty;
      drvGlobal.pointedRefugoQty += pointedAuditQty;
      drvGlobal.assetShortageQty += auditShortageQty;
      if (isAuditBlitz) drvGlobal.blitzRefugoQty += pointedAuditQty;
      drvGlobal.platesMap[plateUpper] = (drvGlobal.platesMap[plateUpper] || 0) + effectiveAuditRefugoQty;
      Object.entries(tripMotives).forEach(([m, q]) => {
        drvGlobal.reasons[m] = (drvGlobal.reasons[m] || 0) + q;
      });
    }

    // Helper on this Vehicle & Global Helper (only real identified helpers enter helper rankings)
    let hlpGlobalRef: InternalPersonAccum | null = null;
    if (helperInfo.hasHelper) {
      const hlpVeh = ensurePersonOnVehicle(veh.helpersMap, helperInfo, 'AJUDANTE');
      hlpVeh.tripsCount += 1;
      if (isEligibleForRefugoRate && measuredVolume > 0 && tripRatePct !== null) {
        hlpVeh.measuredVolume += measuredVolume;
        hlpVeh.measuredRefugoQty += effectiveAuditRefugoQty;
        hlpVeh.ratePctSum += tripRatePct;
        hlpVeh.ratePctCount += 1;
      }
      if (effectiveAuditRefugoQty > 0) {
        hlpVeh.tripsWithRefugo += 1;
        hlpVeh.refugoQty += effectiveAuditRefugoQty;
        hlpVeh.pointedRefugoQty += pointedAuditQty;
        hlpVeh.assetShortageQty += auditShortageQty;
      }

      const hlpGlobal = ensurePersonGlobal(helperGlobalMap, helperInfo, 'AJUDANTE');
      hlpGlobalRef = hlpGlobal;
      hlpGlobal.totalTrips += 1;
      if (isEligibleForRefugoRate && measuredVolume > 0 && tripRatePct !== null) {
        hlpGlobal.measuredVolume += measuredVolume;
        hlpGlobal.measuredRefugoQty += effectiveAuditRefugoQty;
        hlpGlobal.ratePctSum += tripRatePct;
        hlpGlobal.ratePctCount += 1;
      }
      if (isBlitzExecuted) hlpGlobal.blitzTrips += 1;
      if (effectiveAuditRefugoQty > 0) {
        hlpGlobal.tripsWithRefugo += 1;
        hlpGlobal.totalRefugoQty += effectiveAuditRefugoQty;
        hlpGlobal.pointedRefugoQty += pointedAuditQty;
        hlpGlobal.assetShortageQty += auditShortageQty;
        if (isAuditBlitz) hlpGlobal.blitzRefugoQty += pointedAuditQty;
        hlpGlobal.platesMap[plateUpper] = (hlpGlobal.platesMap[plateUpper] || 0) + effectiveAuditRefugoQty;
        Object.entries(tripMotives).forEach(([m, q]) => {
          hlpGlobal.reasons[m] = (hlpGlobal.reasons[m] || 0) + q;
        });
      }
    }

    const displayDriverName = driverInfo.isRegistered
      ? driverInfo.name
      : (driverInfo.rawLabel && driverInfo.rawLabel !== 'DIARISTA' ? `DIARISTA (${driverInfo.rawLabel})` : 'DIARISTA');

    const topMotiveForMap = Object.entries(tripMotives).sort((a, b) => b[1] - a[1])[0];

    if (effectiveAuditRefugoQty > 0 || isBlitzExecuted || isEligibleForRefugoRate) {
      mapRankingAccum.push({
        routeMap: audit.routeMap || 'N/A',
        date: effectiveDate,
        plate: plateUpper,
        driverName: displayDriverName,
        helperName: helperInfo.name,
        totalRefugoQty: effectiveAuditRefugoQty,
        pointedRefugoQty: pointedAuditQty,
        assetShortageQty: auditShortageQty,
        totalAssetsChecked: isEligibleForRefugoRate ? measuredVolume : 0,
        refugoRatePct: tripRatePct,
        topMotive: topMotiveForMap ? topMotiveForMap[0] : (auditShortageQty > 0 ? 'FALTA DE ATIVO DE GIRO' : '-'),
        isBlitz: isAuditBlitz
      });
    }

    if (effectiveAuditRefugoQty > 0 || isBlitzExecuted || isEligibleForRefugoRate) {
      const motivesSummary = Object.entries(tripMotives)
        .sort((a, b) => b[1] - a[1])
        .map(([m, q]) => `${m} (${q})`)
        .join(', ');

      const tripDetail: VehicleTripRefugoDetail = {
        id: audit.id,
        routeMap: audit.routeMap,
        date: effectiveDate,
        plate: plateUpper,
        driverName: displayDriverName,
        driverId: driverInfo.id,
        helperName: helperInfo.name,
        helperId: helperInfo.id,
        refugoQty: effectiveAuditRefugoQty,
        pointedRefugoQty: pointedAuditQty,
        assetShortageQty: auditShortageQty,
        measuredVolume: isEligibleForRefugoRate ? measuredVolume : 0,
        refugoRatePct: tripRatePct,
        isBlitz: isAuditBlitz,
        isBlitzExecuted,
        isEstimated: isAuditEstimated,
        motivesSummary: motivesSummary || 'Sem detalhe de motivo',
        source: 'audit'
      };

      veh.records.push(tripDetail);
      drvGlobal.records.push(tripDetail);
      if (hlpGlobalRef) hlpGlobalRef.records.push(tripDetail);
    }
  });

  // Also integrate standalone BlitzRefugoEntry records (recorded in Liga DPO) if not already covered by an audit on the same date+plate or date+map
  if (origin !== 'estimado' && origin !== 'real' && origin !== 'faltas') {
    (blitzEntries || []).forEach(entry => {
      if (!entry) return;
      const entryDate = (entry.date || entry.completedAt?.split('T')[0] || '').slice(0, 10);
      if (startDate && (!entryDate || entryDate < startDate)) return;
      if (endDate && (!entryDate || entryDate > endDate)) return;

      const plateUpper = (entry.plate || 'SEM PLACA').trim().toUpperCase();
      const normEntryMap = entry.routeMap ? normalizeMapCode(entry.routeMap).toUpperCase() : '';
      if (entryDate && plateUpper && auditCoveredDatePlateKeys.has(`${entryDate}|${plateUpper}`)) {
        return; // Already represented in audits
      }
      if (entryDate && normEntryMap && auditCoveredDateMapKeys.has(`${entryDate}|${normEntryMap}`)) {
        return; // Already represented in audits
      }

      const itemsSum = (entry.items || []).reduce((s, it) => s + (Number(it.qty) || 0), 0);
      if (itemsSum <= 0) return;

      const matchedRoute = entry.routeMap
        ? (routeByMapUpper.get(entry.routeMap.trim().toUpperCase()) || routeByMapUpper.get(normalizeMapCode(entry.routeMap).toUpperCase()))
        : undefined;

      const fakeAudit = {
        routeMap: entry.routeMap || 'BLITZ-DPO',
        driverId: entry.driverId || matchedRoute?.driverId || '',
        tempDriverName: entry.driverName || matchedRoute?.driverName,
        helperId: entry.helperId || matchedRoute?.helperId || '',
        tempHelperName: entry.helperName || matchedRoute?.helperName
      } as AuditSession;

      const driverInfo = resolveDriver(fakeAudit, matchedRoute);
      const helperInfo = resolveHelper(fakeAudit, matchedRoute, plateUpper, entryDate);

      if (searchLower) {
        const hay = `${plateUpper} ${entry.routeMap || ''} ${driverInfo.name} ${driverInfo.rawLabel || ''} ${helperInfo.name}`.toLowerCase();
        if (!hay.includes(searchLower)) return;
      }

      const entryMeasuredVolume =
        (entryDate && normEntryMap ? cleanAuditVolumeByDateMap.get(`${entryDate}|${normEntryMap}`) : undefined) ||
        (entryDate && plateUpper ? cleanAuditVolumeByDatePlate.get(`${entryDate}|${plateUpper}`) : undefined) ||
        0;
      const entryRatePct = entryMeasuredVolume > 0
        ? Math.min(100, (itemsSum / entryMeasuredVolume) * 100)
        : null;

      totalRefugos += itemsSum;
      pointedRefugos += itemsSum;
      blitzRefugos += itemsSum;
      blitzCount += 1;
      blitzAvariasFound += itemsSum;
      auditsWithRefugoCount += 1;
      totalAuditsAnalysed += 1;

      if (entryMeasuredVolume > 0 && entryRatePct !== null) {
        totalMeasuredVolume += entryMeasuredVolume;
        measuredRefugos += itemsSum;
        measuredPointedRefugos += itemsSum;
        globalRatePctSum += entryRatePct;
        globalPointedRatePctSum += entryRatePct;
        eligibleMeasuredCount += 1;
      }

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
      if (entryMeasuredVolume > 0 && entryRatePct !== null) {
        veh.measuredVolume += entryMeasuredVolume;
        veh.measuredRefugoQty += itemsSum;
        veh.ratePctSum += entryRatePct;
        veh.ratePctCount += 1;
      }
      Object.entries(tripMotives).forEach(([m, q]) => {
        veh.reasons[m] = (veh.reasons[m] || 0) + q;
      });

      const drvVeh = ensurePersonOnVehicle(veh.driversMap, driverInfo, 'MOTORISTA');
      drvVeh.tripsCount += 1;
      drvVeh.tripsWithRefugo += 1;
      drvVeh.refugoQty += itemsSum;
      drvVeh.pointedRefugoQty += itemsSum;
      if (entryMeasuredVolume > 0 && entryRatePct !== null) {
        drvVeh.measuredVolume += entryMeasuredVolume;
        drvVeh.measuredRefugoQty += itemsSum;
        drvVeh.ratePctSum += entryRatePct;
        drvVeh.ratePctCount += 1;
      }

      const drvGlobal = ensurePersonGlobal(driverGlobalMap, driverInfo, 'MOTORISTA');
      drvGlobal.totalTrips += 1;
      drvGlobal.tripsWithRefugo += 1;
      drvGlobal.blitzTrips += 1;
      drvGlobal.totalRefugoQty += itemsSum;
      drvGlobal.pointedRefugoQty += itemsSum;
      drvGlobal.blitzRefugoQty += itemsSum;
      if (entryMeasuredVolume > 0 && entryRatePct !== null) {
        drvGlobal.measuredVolume += entryMeasuredVolume;
        drvGlobal.measuredRefugoQty += itemsSum;
        drvGlobal.ratePctSum += entryRatePct;
        drvGlobal.ratePctCount += 1;
      }
      drvGlobal.platesMap[plateUpper] = (drvGlobal.platesMap[plateUpper] || 0) + itemsSum;
      Object.entries(tripMotives).forEach(([m, q]) => {
        drvGlobal.reasons[m] = (drvGlobal.reasons[m] || 0) + q;
      });

      let hlpGlobalBlitzRef: InternalPersonAccum | null = null;
      if (helperInfo.hasHelper) {
        const hlpVeh = ensurePersonOnVehicle(veh.helpersMap, helperInfo, 'AJUDANTE');
        hlpVeh.tripsCount += 1;
        hlpVeh.tripsWithRefugo += 1;
        hlpVeh.refugoQty += itemsSum;
        hlpVeh.pointedRefugoQty += itemsSum;
        if (entryMeasuredVolume > 0 && entryRatePct !== null) {
          hlpVeh.measuredVolume += entryMeasuredVolume;
          hlpVeh.measuredRefugoQty += itemsSum;
          hlpVeh.ratePctSum += entryRatePct;
          hlpVeh.ratePctCount += 1;
        }

        const hlpGlobal = ensurePersonGlobal(helperGlobalMap, helperInfo, 'AJUDANTE');
        hlpGlobalBlitzRef = hlpGlobal;
        hlpGlobal.totalTrips += 1;
        hlpGlobal.tripsWithRefugo += 1;
        hlpGlobal.blitzTrips += 1;
        hlpGlobal.totalRefugoQty += itemsSum;
        hlpGlobal.pointedRefugoQty += itemsSum;
        hlpGlobal.blitzRefugoQty += itemsSum;
        if (entryMeasuredVolume > 0 && entryRatePct !== null) {
          hlpGlobal.measuredVolume += entryMeasuredVolume;
          hlpGlobal.measuredRefugoQty += itemsSum;
          hlpGlobal.ratePctSum += entryRatePct;
          hlpGlobal.ratePctCount += 1;
        }
        hlpGlobal.platesMap[plateUpper] = (hlpGlobal.platesMap[plateUpper] || 0) + itemsSum;
        Object.entries(tripMotives).forEach(([m, q]) => {
          hlpGlobal.reasons[m] = (hlpGlobal.reasons[m] || 0) + q;
        });
      }

      if (entryDate && normEntryMap) executedBlitzDateMapKeys.add(`${entryDate}|${normEntryMap}`);
      if (entryDate && plateUpper && plateUpper !== 'SEM PLACA') executedBlitzDatePlateKeys.add(`${entryDate}|${plateUpper}`);

      const displayBlitzDriver = driverInfo.isRegistered
        ? driverInfo.name
        : (driverInfo.rawLabel && driverInfo.rawLabel !== 'DIARISTA' ? `DIARISTA (${driverInfo.rawLabel})` : 'DIARISTA');
      const topBlitzMotive = Object.entries(tripMotives).sort((a, b) => b[1] - a[1])[0];

      mapRankingAccum.push({
        routeMap: entry.routeMap || 'BLITZ-DPO',
        date: entryDate,
        plate: plateUpper,
        driverName: displayBlitzDriver,
        helperName: helperInfo.name,
        totalRefugoQty: itemsSum,
        pointedRefugoQty: itemsSum,
        assetShortageQty: 0,
        totalAssetsChecked: entryMeasuredVolume,
        refugoRatePct: entryRatePct,
        topMotive: topBlitzMotive ? topBlitzMotive[0] : 'BLITZ DE REFUGO',
        isBlitz: true
      });

      const blitzDetail: VehicleTripRefugoDetail = {
        id: entry.id,
        routeMap: entry.routeMap || 'BLITZ-DPO',
        date: entryDate,
        plate: plateUpper,
        driverName: displayBlitzDriver,
        driverId: driverInfo.id,
        helperName: helperInfo.name,
        helperId: helperInfo.id,
        refugoQty: itemsSum,
        pointedRefugoQty: itemsSum,
        assetShortageQty: 0,
        measuredVolume: entryMeasuredVolume,
        refugoRatePct: entryRatePct,
        isBlitz: true,
        isBlitzExecuted: true,
        isEstimated: false,
        motivesSummary: Object.entries(tripMotives).map(([m, q]) => `${m} (${q})`).join(', ') || 'Blitz DPO',
        source: 'liga_blitz'
      };

      veh.records.push(blitzDetail);
      drvGlobal.records.push(blitzDetail);
      if (hlpGlobalBlitzRef) hlpGlobalBlitzRef.records.push(blitzDetail);
    });
  }

  // Evaluate Blitz Drawn vs Executed compliance (excluding routes marked as Pernoite)
  let blitzDrawnCount = 0;
  const blitzPendingRoutes: BlitzPendingRouteItem[] = [];
  const pernoiteForecastKeys = new Set<string>();
  (returnForecasts || []).forEach(f => {
    if (f && f.tripStatus === 'pernoitam' && f.status !== 'no_patio') {
      if (f.plate) pernoiteForecastKeys.add(f.plate.trim().toUpperCase());
      if (f.routeMap) pernoiteForecastKeys.add(normalizeMapCode(f.routeMap).toUpperCase());
    }
  });

  (importedRoutes || []).forEach(r => {
    if (!r || !r.isBlitz) return;
    const rPlate = (r.plate || '').trim().toUpperCase();
    const rNormMap = normalizeMapCode(r.routeMap || '').toUpperCase();
    const isRoutePernoite = Boolean(
      r.isPernoite ||
      (r.status !== 'fechado' && (pernoiteForecastKeys.has(rPlate) || pernoiteForecastKeys.has(rNormMap)))
    );
    if (isRoutePernoite) return;

    const rDate = (r.routeDate || (r.importedAt ? r.importedAt.slice(0, 10) : '')).slice(0, 10);
    if (startDate && (!rDate || rDate < startDate)) return;
    if (endDate && (!rDate || rDate > endDate)) return;

    if (searchLower) {
      const hay = `${rPlate} ${r.routeMap || ''} ${r.driverName || ''}`.toLowerCase();
      if (!hay.includes(searchLower)) return;
    }

    blitzDrawnCount += 1;
    const wasExecuted = Boolean(
      (rDate && rNormMap && executedBlitzDateMapKeys.has(`${rDate}|${rNormMap}`)) ||
      (rDate && rPlate && executedBlitzDatePlateKeys.has(`${rDate}|${rPlate}`))
    );
    if (!wasExecuted) {
      const regDrv = r.driverId ? regAnyByIdUpper.get(r.driverId.trim().toUpperCase()) : undefined;
      blitzPendingRoutes.push({
        routeMap: r.routeMap,
        plate: rPlate || 'SEM PLACA',
        date: rDate,
        driverName: regDrv?.name || r.driverName || 'Não informado',
        status: r.status
      });
    }
  });

  // Finalize vehicle ranking list (vehicles with refugos, asset shortages, or blitz activity)
  const vehicleRanking: VehicleRefugoRankItem[] = Object.values(vehicleMap)
    .filter(v => v.totalRefugoQty > 0 || v.blitzTrips > 0 || v.ratePctCount > 0)
    .map(v => {
      const refugoRatePct = v.ratePctCount > 0
        ? Math.min(100, v.ratePctSum / v.ratePctCount)
        : (v.measuredVolume > 0 ? Math.min(100, (v.measuredRefugoQty / v.measuredVolume) * 100) : null);
      const shareOfTotalPct = totalRefugos > 0 ? (v.totalRefugoQty / totalRefugos) * 100 : 0;
      const topMotiveEntry = Object.entries(v.reasons).sort((a, b) => b[1] - a[1])[0];

      const driversInvolved: PersonRefugoOnVehicle[] = Object.values(v.driversMap)
        .filter(d => d.refugoQty > 0 || d.tripsCount > 0)
        .map(({ ratePctSum: dSum, ratePctCount: dCount, ...d }) => ({
          ...d,
          refugoRatePct: dCount > 0
            ? Math.min(100, dSum / dCount)
            : (d.measuredVolume > 0 ? Math.min(100, (d.measuredRefugoQty / d.measuredVolume) * 100) : null),
          shareInVehiclePct: v.totalRefugoQty > 0 ? (d.refugoQty / v.totalRefugoQty) * 100 : 0
        }))
        .sort((a, b) => b.refugoQty - a.refugoQty || (b.refugoRatePct ?? -1) - (a.refugoRatePct ?? -1));

      const helpersInvolved: PersonRefugoOnVehicle[] = Object.values(v.helpersMap)
        .filter(h => h.refugoQty > 0 || h.tripsCount > 0)
        .map(({ ratePctSum: hSum, ratePctCount: hCount, ...h }) => ({
          ...h,
          refugoRatePct: hCount > 0
            ? Math.min(100, hSum / hCount)
            : (h.measuredVolume > 0 ? Math.min(100, (h.measuredRefugoQty / h.measuredVolume) * 100) : null),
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

  const globalWeightedIndexPct = totalMeasuredVolume > 0
    ? Math.min(100, (measuredRefugos / totalMeasuredVolume) * 100)
    : 0;

  // Final percentage = arithmetic average across eligible conferences (Blitz OR pointed refugo / shortage)
  const globalRefugoIndexPct = eligibleMeasuredCount > 0
    ? Math.min(100, globalRatePctSum / eligibleMeasuredCount)
    : globalWeightedIndexPct;

  const globalPointedOnlyIndexPct = eligibleMeasuredCount > 0
    ? Math.min(100, globalPointedRatePctSum / eligibleMeasuredCount)
    : (totalMeasuredVolume > 0 ? Math.min(100, (measuredPointedRefugos / totalMeasuredVolume) * 100) : 0);

  const blitzRgbIndexPct = blitzRgbRateCount > 0
    ? Math.min(100, blitzRgbRateSum / blitzRgbRateCount)
    : (blitzRgbVolume > 0 ? Math.min(100, (blitzRgbRefugos / blitzRgbVolume) * 100) : 0);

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
        const refugoRatePct = p.ratePctCount > 0
          ? Math.min(100, p.ratePctSum / p.ratePctCount)
          : (p.measuredVolume > 0 ? Math.min(100, (p.measuredRefugoQty / p.measuredVolume) * 100) : null);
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
          incidenceRatePct: p.totalTrips > 0 ? (p.tripsWithRefugo / p.totalTrips) * 100 : 0,
          blitzTrips: p.blitzTrips,
          blitzRefugoQty: p.blitzRefugoQty,
          platesMap: p.platesMap,
          platesList,
          reasons: p.reasons,
          topReason: topEntry ? topEntry[0] : '-',
          involvedInCriticalVehicles: criticalPlates.length > 0,
          criticalPlatesCount: criticalPlates.length,
          criticalRefugoQty,
          records: p.records.sort((a, b) => (b.date || '').localeCompare(a.date || ''))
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

  const mapRanking: MapRefugoRankItem[] = [...mapRankingAccum].sort((a, b) => {
    const aRate = a.refugoRatePct ?? -1;
    const bRate = b.refugoRatePct ?? -1;
    if (b.totalRefugoQty !== a.totalRefugoQty) return b.totalRefugoQty - a.totalRefugoQty;
    return bRate - aRate;
  });

  const mapCollabRanking = [
    ...driverRanking,
    ...helperRanking
  ].sort((a, b) => {
    const aRate = a.refugoRatePct ?? -1;
    const bRate = b.refugoRatePct ?? -1;
    if (bRate !== aRate) return bRate - aRate;
    return b.totalRefugoQty - a.totalRefugoQty;
  });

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
    eligibleMeasuredCount,
    globalRefugoIndexPct,
    globalPointedOnlyIndexPct,
    globalWeightedIndexPct,
    blitzRgbRefugos,
    blitzRgbVolume,
    blitzRgbIndexPct,
    totalAuditsAnalysed,
    auditsWithRefugoCount,
    blitzCount,
    blitzDrawnCount,
    blitzPendingRoutes: blitzPendingRoutes.sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    blitzBoxesChecked,
    blitzAvariasFound,
    vehiclesWithRefugoCount: vehiclesWithRefugo.length,
    driversWithRefugoCount: driverRanking.length,
    helpersWithRefugoCount: helperRanking.length,
    vehicleRanking,
    criticalVehiclePlates,
    driverRanking,
    helperRanking,
    mapRanking,
    mapCollabRanking,
    motiveRanking,
    assetRanking,
    blitzPlateRanking,
    filteredAuditsWithRefugos: filteredAuditsWithRefugos.sort((a, b) =>
      getAuditEffectiveDate(b).localeCompare(getAuditEffectiveDate(a))
    )
  };
}
