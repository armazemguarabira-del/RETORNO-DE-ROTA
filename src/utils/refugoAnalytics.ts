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

export type RefugoOriginFilter = 'todos' | 'real' | 'blitz' | 'estimado';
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
  routineRealRefugos: number;
  blitzRefugos: number;
  estimatedRefugos: number;
  measuredRefugos: number;
  totalMeasuredVolume: number;
  globalRefugoIndexPct: number;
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

function normalizePersonKey(name: string): string {
  return (name || '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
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

function computeAuditAssetVolume(audit: AuditSession): number {
  let bottleUnits = 0;
  let crateUnits = 0;

  (audit.assets || []).forEach(asset => {
    if (!asset) return;
    if (!isTreatableAssetId(asset.assetId) || isExemptAsset(asset.assetId, asset.assetName)) {
      return;
    }
    const qty = Math.max(0, (asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty) || 0);
    if (qty <= 0) return;

    const code = getAssetCode(asset.assetId, asset.assetName);
    const upperName = (asset.assetName || '').toUpperCase();

    if (
      ['899599', '188005', '863059'].includes(code) ||
      upperName.includes('GARRAFEIRA')
    ) {
      crateUnits += qty;
    } else {
      bottleUnits += qty;
    }
  });

  if (bottleUnits > 0) {
    return bottleUnits + crateUnits;
  }
  if (crateUnits > 0) {
    return crateUnits * 24;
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

  // Build quick driver/route/forecast lookup indexes
  const driverByIdUpper = new Map<string, Driver>();
  const driverByNameNorm = new Map<string, Driver>();
  (drivers || []).forEach(d => {
    if (!d) return;
    if (d.id) driverByIdUpper.set(d.id.trim().toUpperCase(), d);
    if (d.name) driverByNameNorm.set(normalizePersonKey(d.name), d);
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
  const forecastByPlateUpper = new Map<string, ReturnForecast>();
  (returnForecasts || []).forEach(f => {
    if (!f) return;
    if (f.routeMap) {
      forecastByMapUpper.set(f.routeMap.trim().toUpperCase(), f);
      forecastByMapUpper.set(normalizeMapCode(f.routeMap).toUpperCase(), f);
    }
    if (f.plate) {
      forecastByPlateUpper.set(f.plate.trim().toUpperCase(), f);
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

  const resolveDriver = (audit: AuditSession, matchedRoute?: ImportedRoute) => {
    const rawId = (audit.driverId || matchedRoute?.driverId || '').trim();
    const idUpper = rawId.toUpperCase();
    const isPlaceholderId = !rawId || ['TEMPORARIO', 'SOLICITAR_CADASTRO', 'DESCONHECIDO'].includes(idUpper);
    const byId = !isPlaceholderId ? driverByIdUpper.get(idUpper) : undefined;
    const rawName = (byId?.name || audit.tempDriverName || matchedRoute?.driverName || (!isPlaceholderId ? rawId : '')).trim();
    const byName = !byId && rawName ? driverByNameNorm.get(normalizePersonKey(rawName)) : undefined;

    const finalId = byId?.id || byName?.id || (!isPlaceholderId ? rawId : 'SEM_MATRICULA');
    const finalName = (byId?.name || byName?.name || rawName || 'Motorista Não Informado').toUpperCase();
    const key = !isPlaceholderId ? `ID:${finalId.toUpperCase()}` : `NAME:${normalizePersonKey(finalName)}`;
    return { key, id: finalId, name: finalName };
  };

  const resolveHelper = (audit: AuditSession, matchedRoute?: ImportedRoute, plateUpper?: string) => {
    const forecast = forecastByMapUpper.get((audit.routeMap || '').trim().toUpperCase())
      || forecastByMapUpper.get(normalizeMapCode(audit.routeMap || '').toUpperCase())
      || (plateUpper ? forecastByPlateUpper.get(plateUpper) : undefined);

    const rawId = (audit.helperId || matchedRoute?.helperId || '').trim();
    const idUpper = rawId.toUpperCase();
    const isPlaceholderId = !rawId || ['TEMPORARIO', 'SOLICITAR_CADASTRO', 'DESCONHECIDO', 'N/A'].includes(idUpper);
    const byId = !isPlaceholderId ? driverByIdUpper.get(idUpper) : undefined;

    const rawName = (
      byId?.name ||
      audit.tempHelperName ||
      matchedRoute?.helperName ||
      forecast?.helperName ||
      (!isPlaceholderId ? rawId : '')
    ).trim();

    const cleanUpper = rawName.toUpperCase();
    const hasRealHelper = Boolean(cleanUpper && !['N/A', 'SEM AJUDANTE', 'NÃO INFORMADO', 'NAO INFORMADO'].includes(cleanUpper));

    if (!hasRealHelper) {
      return { key: 'SEM_AJUDANTE', id: 'N/A', name: 'Sem Ajudante Informado', hasHelper: false };
    }

    const byName = !byId ? driverByNameNorm.get(normalizePersonKey(rawName)) : undefined;
    const finalId = byId?.id || byName?.id || (!isPlaceholderId ? rawId : 'TEMP');
    const finalName = (byId?.name || byName?.name || cleanUpper);
    const key = (byId || byName || !isPlaceholderId)
      ? `ID:${finalId.toUpperCase()}`
      : `NAME:${normalizePersonKey(finalName)}`;
    return { key, id: finalId, name: finalName, hasHelper: true };
  };

  // Accumulators
  const motiveMap: Record<string, number> = {};
  DEFAULT_MOTIVE_KEYS.forEach(k => { motiveMap[k] = 0; });

  const assetMap: Record<string, { assetId: string; assetName: string; totalQty: number; reasons: Record<string, number> }> = {};
  const blitzPlateMap: Record<string, BlitzPlateRankItem> = {};

  interface InternalVehicleAccum {
    plate: string;
    totalRefugoQty: number;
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
  let routineRealRefugos = 0;
  let blitzRefugos = 0;
  let estimatedRefugos = 0;
  let measuredRefugos = 0;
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

    if (origin === 'blitz' && !isAuditBlitz) return;
    if (origin === 'estimado' && !isAuditEstimated) return;
    if (origin === 'real' && isAuditEstimated) return;

    const plateUpper = (audit.plate || matchedRoute?.plate || 'SEM PLACA').trim().toUpperCase();
    const driverInfo = resolveDriver(audit, matchedRoute);
    const helperInfo = resolveHelper(audit, matchedRoute, plateUpper);

    if (searchLower) {
      const hay = `${plateUpper} ${audit.routeMap || ''} ${driverInfo.name} ${driverInfo.id} ${helperInfo.name} ${helperInfo.id}`.toLowerCase();
      if (!hay.includes(searchLower)) return;
    }

    const routineItems = Array.isArray(audit.refugos) ? audit.refugos.filter(r => (Number(r.qty) || 0) > 0) : [];
    const routineQty = routineItems.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
    const blitzRecordedAvarias = Number(audit.blitzAvariasFound) || 0;
    // Never double-count routine items and blitzAvariasFound on the same audit
    const effectiveAuditRefugoQty = Math.max(routineQty, blitzRecordedAvarias);

    const measuredVolume = computeAuditAssetVolume(audit);

    if (effectiveDate && plateUpper && effectiveAuditRefugoQty > 0) {
      auditCoveredDatePlateKeys.add(`${effectiveDate}|${plateUpper}`);
    }

    totalAuditsAnalysed += 1;
    if (effectiveAuditRefugoQty > 0) {
      auditsWithRefugoCount += 1;
      filteredAuditsWithRefugos.push(audit);
    }

    totalRefugos += effectiveAuditRefugoQty;
    if (isAuditEstimated) {
      estimatedRefugos += effectiveAuditRefugoQty;
    } else if (isAuditBlitz) {
      blitzRefugos += effectiveAuditRefugoQty;
    } else {
      routineRealRefugos += effectiveAuditRefugoQty;
    }

    if (measuredVolume > 0) {
      totalMeasuredVolume += measuredVolume;
      measuredRefugos += effectiveAuditRefugoQty;
    }

    // Track Blitz statistics (include completed blitz audits even if blitzBoxesChecked was filled or isBlitz set on finalized)
    const isCompletedAudit = audit.status !== 'em_aberto' && audit.status !== 'reconferencia';
    if (audit.blitzBoxesChecked !== undefined || (isAuditBlitz && isCompletedAudit && effectiveAuditRefugoQty > 0)) {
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

    // Reasons and Assets aggregation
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
          assetMap[aId] = { assetId: aId, assetName: aName, totalQty: 0, reasons: {} };
        }
        assetMap[aId].totalQty += q;
        assetMap[aId].reasons[reasonName] = (assetMap[aId].reasons[reasonName] || 0) + q;
      });
    } else if (blitzRecordedAvarias > 0) {
      const fallbackMotive = 'AVARIA EM BLITZ';
      motiveMap[fallbackMotive] = (motiveMap[fallbackMotive] || 0) + blitzRecordedAvarias;
      tripMotives[fallbackMotive] = blitzRecordedAvarias;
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
      if (isAuditBlitz) veh.blitzRefugoQty += effectiveAuditRefugoQty;
      else veh.routineRefugoQty += effectiveAuditRefugoQty;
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
      if (measuredVolume > 0) drvVeh.measuredRefugoQty += effectiveAuditRefugoQty;
    }

    const drvGlobal = ensurePersonGlobal(driverGlobalMap, driverInfo, 'MOTORISTA');
    drvGlobal.totalTrips += 1;
    drvGlobal.measuredVolume += measuredVolume;
    if (effectiveAuditRefugoQty > 0) {
      drvGlobal.tripsWithRefugo += 1;
      drvGlobal.totalRefugoQty += effectiveAuditRefugoQty;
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
        if (measuredVolume > 0) hlpVeh.measuredRefugoQty += effectiveAuditRefugoQty;
      }

      const hlpGlobal = ensurePersonGlobal(helperGlobalMap, helperInfo, 'AJUDANTE');
      hlpGlobal.totalTrips += 1;
      hlpGlobal.measuredVolume += measuredVolume;
      if (effectiveAuditRefugoQty > 0) {
        hlpGlobal.tripsWithRefugo += 1;
        hlpGlobal.totalRefugoQty += effectiveAuditRefugoQty;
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
        driverName: driverInfo.name,
        driverId: driverInfo.id,
        helperName: helperInfo.name,
        helperId: helperInfo.id,
        refugoQty: effectiveAuditRefugoQty,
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
  if (origin !== 'estimado' && origin !== 'real') {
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
      const helperInfo = resolveHelper(fakeAudit, matchedRoute, plateUpper);

      if (searchLower) {
        const hay = `${plateUpper} ${entry.routeMap || ''} ${driverInfo.name} ${helperInfo.name}`.toLowerCase();
        if (!hay.includes(searchLower)) return;
      }

      totalRefugos += itemsSum;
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
      veh.blitzRefugoQty += itemsSum;
      Object.entries(tripMotives).forEach(([m, q]) => {
        veh.reasons[m] = (veh.reasons[m] || 0) + q;
      });

      const drvVeh = ensurePersonOnVehicle(veh.driversMap, driverInfo, 'MOTORISTA');
      drvVeh.tripsCount += 1;
      drvVeh.tripsWithRefugo += 1;
      drvVeh.refugoQty += itemsSum;

      const drvGlobal = ensurePersonGlobal(driverGlobalMap, driverInfo, 'MOTORISTA');
      drvGlobal.totalTrips += 1;
      drvGlobal.tripsWithRefugo += 1;
      drvGlobal.totalRefugoQty += itemsSum;
      drvGlobal.platesMap[plateUpper] = (drvGlobal.platesMap[plateUpper] || 0) + itemsSum;
      Object.entries(tripMotives).forEach(([m, q]) => {
        drvGlobal.reasons[m] = (drvGlobal.reasons[m] || 0) + q;
      });

      if (helperInfo.hasHelper) {
        const hlpVeh = ensurePersonOnVehicle(veh.helpersMap, helperInfo, 'AJUDANTE');
        hlpVeh.tripsCount += 1;
        hlpVeh.tripsWithRefugo += 1;
        hlpVeh.refugoQty += itemsSum;

        const hlpGlobal = ensurePersonGlobal(helperGlobalMap, helperInfo, 'AJUDANTE');
        hlpGlobal.totalTrips += 1;
        hlpGlobal.tripsWithRefugo += 1;
        hlpGlobal.totalRefugoQty += itemsSum;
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
        driverName: driverInfo.name,
        driverId: driverInfo.id,
        helperName: helperInfo.name,
        helperId: helperInfo.id,
        refugoQty: itemsSum,
        measuredVolume: 0,
        refugoRatePct: null,
        isBlitz: true,
        isEstimated: false,
        motivesSummary: Object.entries(tripMotives).map(([m, q]) => `${m} (${q})`).join(', ') || 'Blitz DPO',
        source: 'liga_blitz'
      });
    });
  }

  // Finalize vehicle ranking list (only vehicles with refugos or blitz activity)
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
      .sort((a, b) => b.totalRefugoQty - a.totalRefugoQty || (b.refugoRatePct ?? -1) - (a.refugoRatePct ?? -1));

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
    routineRealRefugos,
    blitzRefugos,
    estimatedRefugos,
    measuredRefugos,
    totalMeasuredVolume,
    globalRefugoIndexPct,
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
