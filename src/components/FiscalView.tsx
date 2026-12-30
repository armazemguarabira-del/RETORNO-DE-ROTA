import React, { useState } from 'react';
import { User, Driver, Vehicle, Product, ActiveAsset, AuditSession, AuditItem, AuditAssetItem, AuditExchangeItem, FiscalAlert, ImportedRoute, RouteObservation, Vale, ValeCollaborator, ReturnForecast, CarregamentoProcess, FiveSEntry, SafetyReport, ZeroBreakDeclaration, getAssetCode, getAssetCanonicalName, isExemptAsset, getAssetUnitCost, normalizeMapCode } from '../types';
import { UnifiedCalendarPicker } from './UnifiedCalendarPicker';
import { isClientFirebaseActive, saveDirectlyToFirestore, saveTargetedBatchToFirestore, deleteDocsFromFirestore, getDocIdForCollection } from '../clientFirebase';
import { ClipboardCheck, ShieldAlert, ArrowRight, ShieldCheck, CheckSquare, AlertTriangle, HelpCircle, Search, RefreshCw, XCircle, DollarSign, Calendar, SlidersHorizontal, FileSpreadsheet, Clock, CheckCircle2, Shield, Trash2, Camera, BarChart3, AlertCircle, Plus, PlusCircle, FileText, Check, Award, Eye, Calculator, Folder, Copy, X, ArrowUpCircle, ArrowDownCircle, Sparkles, FolderOpen, Download, FileCheck, PackageCheck, UserPlus, FileJson, Archive, Moon, Info, Edit3, Users, Table, LayoutGrid, Filter, Layers, Printer, Zap } from 'lucide-react';
import { ImageDB, PhotoRecord } from '../imageDb';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import { DEFAULT_USERS } from '../data';
import { getSkuClosedPrice } from '../utils/prices';
import { parseAndProcessFile, ProcessImportResult } from '../utils/excelImportHelper';
import * as XLSX from 'xlsx';
import { ensureNormalizedSessionAssets } from '../utils/ligaAnalytics';
import AssistenteEmpilhadorSideGuide from './AssistenteEmpilhadorSideGuide';

function AuditPhotoViewer({ auditId }: { auditId: string }) {
  const [photos, setPhotos] = React.useState<PhotoRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [previewPhoto, setPreviewPhoto] = React.useState<PhotoRecord | null>(null);
  const [scale, setScale] = React.useState(1);

  const reloadPhotos = React.useCallback((forceCloud: boolean = false) => {
    if (forceCloud) setIsRefreshing(true);
    ImageDB.getPhotosByAudit(auditId, forceCloud)
      .then(res => {
        setPhotos(res);
        setLoading(false);
        setIsRefreshing(false);
      })
      .catch(() => {
        setLoading(false);
        setIsRefreshing(false);
      });
  }, [auditId]);

  React.useEffect(() => {
    reloadPhotos(false);

    const handlePhotosUpdated = () => {
      reloadPhotos(false);
    };
    window.addEventListener('logiroute_photos_updated', handlePhotosUpdated);

    return () => {
      window.removeEventListener('logiroute_photos_updated', handlePhotosUpdated);
    };
  }, [auditId, reloadPhotos]);

  if (loading) {
    return <div className="text-xxs text-slate-400 animate-pulse py-1">Carregando fotos dos PA e AG...</div>;
  }

  if (photos.length === 0) {
    return (
      <div className="flex items-center space-x-2 text-xxs text-slate-400 italic py-1">
        <span>Nenhuma foto de evidência cadastrada.</span>
        <button
          type="button"
          onClick={() => reloadPhotos(true)}
          disabled={isRefreshing}
          className="text-[9px] font-medium text-indigo-600 hover:text-indigo-800 not-italic underline cursor-pointer"
        >
          {isRefreshing ? 'Buscando...' : 'Buscar fotos na nuvem'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-1.5 pt-2">
      <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase tracking-wider">
        <span>Evidências Fotográficas (PA / AG / Refugos):</span>
        <button
          type="button"
          onClick={() => reloadPhotos(true)}
          disabled={isRefreshing}
          className="text-[9px] font-semibold text-indigo-500 hover:text-indigo-700 normal-case flex items-center space-x-1 cursor-pointer"
        >
          <span>{isRefreshing ? 'Atualizando...' : '↻ Recarregar fotos'}</span>
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {photos.map(p => (
          <div 
            key={p.id} 
            onClick={() => { setPreviewPhoto(p); setScale(1); }}
            className="relative group bg-slate-100 rounded-lg overflow-hidden border border-slate-200 w-16 h-16 sm:w-20 sm:h-20 flex-shrink-0 cursor-pointer hover:border-amber-500 transition-all"
          >
            <img 
              src={p.photoUrl} 
              alt={p.itemName} 
              className="w-full h-full object-cover" 
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-1 text-[8px] text-white">
              <span className="font-semibold truncate text-[7px]">{p.itemName}</span>
              <span className="opacity-75 text-[7px]">
                {p.type === 'produto' ? 'PA' : 
                 p.type === 'refugo' ? 'REFUGO' : 
                 p.type === 'troca_reposicao' ? 'TROCA/REP' : 'AG'}
              </span>
              <span className="text-amber-400 text-[6px] font-bold block mt-0.5">Clique para Zoom</span>
            </div>
          </div>
        ))}
      </div>

      {previewPhoto && (
        <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-center p-4 bg-black/95 backdrop-blur-md">
          <div className="absolute top-4 right-4 flex items-center space-x-3 z-50">
            <div className="bg-slate-900/90 border border-slate-700 rounded-lg p-1 flex items-center space-x-1 shadow-lg text-white">
              <button
                type="button"
                onClick={() => setScale(s => Math.max(s - 0.25, 0.5))}
                className="p-1.5 hover:bg-slate-800 rounded font-bold text-sm h-8 w-8 flex items-center justify-center cursor-pointer transition"
                title="Zoom Out"
              >
                -
              </button>
              <span className="px-2 font-mono text-xs font-bold w-12 text-center">{Math.round(scale * 100)}%</span>
              <button
                type="button"
                onClick={() => setScale(s => Math.min(s + 0.25, 4))}
                className="p-1.5 hover:bg-slate-800 rounded font-bold text-sm h-8 w-8 flex items-center justify-center cursor-pointer transition"
                title="Zoom In"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => setScale(1)}
                className="px-2 py-1 hover:bg-slate-800 rounded font-bold text-xs cursor-pointer transition"
                title="Reset Zoom"
              >
                1x
              </button>
            </div>
            <button
              type="button"
              onClick={() => { setPreviewPhoto(null); setScale(1); }}
              className="bg-red-600 hover:bg-red-700 text-white rounded-lg px-3 py-1.5 text-xs font-bold uppercase transition cursor-pointer font-sans"
            >
              Fechar [X]
            </button>
          </div>

          <div className="w-full h-full flex items-center justify-center overflow-auto p-4 cursor-zoom-in">
            <div 
              className="transition-transform duration-100 ease-out flex items-center justify-center"
              style={{ transform: `scale(${scale})` }}
            >
              <img
                src={previewPhoto.photoUrl}
                alt={previewPhoto.itemName}
                className="max-h-[85vh] max-w-[90vw] object-contain rounded-lg shadow-2xl border border-slate-800 bg-slate-950"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>

          <div className="absolute bottom-4 left-4 right-4 bg-slate-950/85 border border-slate-800 text-white p-3 rounded-xl max-w-2xl mx-auto flex flex-col space-y-1 text-center font-sans">
            <div className="font-bold text-xs uppercase tracking-wider">{previewPhoto.itemName || 'Sem descrição'}</div>
            <div className="text-[10px] text-slate-400 font-mono">
              Código / Ativo: {previewPhoto.itemCode} • Categoria: {
                previewPhoto.type === 'produto' ? 'PA' : 
                previewPhoto.type === 'refugo' ? 'REFUGO/AVARIA' : 
                previewPhoto.type === 'troca_reposicao' ? 'TROCA/REPOSIÇÃO' : 'AG'
              }
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AuditHistoryDetails({ audit }: { audit: AuditSession }) {
  const [isOpen, setIsOpen] = React.useState(false);

  return (
    <div className="mt-4 border-t border-slate-150/50 pt-3">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="text-xxs font-bold text-slate-700 hover:text-indigo-600 flex items-center space-x-1 uppercase focus:outline-none cursor-pointer"
      >
        <span>{isOpen ? '▲ Ocultar Detalhes da Conciliação' : '▼ Visualizar Detalhes e Itens Reconciliados'}</span>
      </button>

      {isOpen && (
        <div className="mt-3 space-y-4">
          {/* PA Products Table */}
          {audit.items && audit.items.length > 0 && (
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase font-mono block">Produtos Acabados (PA)</span>
              <div className="border border-slate-200 rounded-lg overflow-x-auto bg-slate-50/30">
                <table className="w-full text-left text-[10px]">
                  <thead className="bg-slate-100 text-slate-500 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-2">Item</th>
                      <th className="p-2 text-center">Físico</th>
                      <th className="p-2 text-center">Fiscal</th>
                      <th className="p-2 text-center">Como.</th>
                      <th className="p-2 text-center">Rec.</th>
                      <th className="p-2 text-right">Divergência</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {audit.items.map(item => {
                      const phys = item.rePhysicalQty !== undefined ? item.rePhysicalQty : item.physicalQty;
                      const fisc = item.fiscalQty ?? 0;
                      const comodato = item.comodatoQty ?? 0;
                      const recolha = item.recolhaQty ?? 0;
                      const diff = (phys + comodato - recolha) - fisc;
                      return (
                        <tr key={item.productCode} className="hover:bg-slate-100/30">
                          <td className="p-2 font-medium">{item.productDescription || item.productCode}</td>
                          <td className="p-2 text-center font-mono">{phys}</td>
                          <td className="p-2 text-center font-mono">{fisc}</td>
                          <td className="p-2 text-center font-mono text-slate-500">{comodato || '-'}</td>
                          <td className="p-2 text-center font-mono text-slate-500">{recolha || '-'}</td>
                          <td className={`p-2 text-right font-bold font-mono ${
                            diff === 0 ? 'text-emerald-600' : diff > 0 ? 'text-amber-600' : 'text-red-600'
                          }`}>
                            {diff === 0 ? 'OK' : diff > 0 ? `+${diff}` : `${diff}`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* AG Assets Table */}
          {audit.assets && audit.assets.length > 0 && (
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase font-mono block">Ativos de Giro (AG)</span>
              <div className="border border-slate-200 rounded-lg overflow-x-auto bg-slate-50/30">
                <table className="w-full text-left text-[10px]">
                  <thead className="bg-slate-100 text-slate-500 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-2">Ativo</th>
                      <th className="p-2 text-center">Físico</th>
                      <th className="p-2 text-center">Fiscal</th>
                      <th className="p-2 text-center">Como.</th>
                      <th className="p-2 text-center">Rec.</th>
                      <th className="p-2 text-right">Divergência</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {audit.assets.map(asset => {
                      const phys = asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty;
                      const fisc = asset.fiscalQty ?? 0;
                      const comodato = asset.comodatoQty ?? 0;
                      const recolha = asset.recolhaQty ?? 0;
                      const diff = phys - fisc + comodato - recolha;
                      return (
                        <tr key={asset.assetId} className="hover:bg-slate-100/30">
                          <td className="p-2 font-medium">{asset.assetName || asset.assetId}</td>
                          <td className="p-2 text-center font-mono">{phys}</td>
                          <td className="p-2 text-center font-mono">{fisc}</td>
                          <td className="p-2 text-center font-mono text-slate-500">{comodato || '-'}</td>
                          <td className="p-2 text-center font-mono text-slate-500">{recolha || '-'}</td>
                          <td className={`p-2 text-right font-bold font-mono ${
                            diff === 0 ? 'text-emerald-600' : diff > 0 ? 'text-amber-600' : 'text-red-600'
                          }`}>
                            {diff === 0 ? 'OK' : diff > 0 ? `+${diff}` : `${diff}`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Photo viewer component */}
          <AuditPhotoViewer auditId={audit.id} />
        </div>
      )}
    </div>
  );
}

interface FiscalViewProps {
  currentUser: User;
  users?: User[];
  drivers: Driver[];
  onSaveDrivers?: (drivers: Driver[]) => void;
  vehicles: Vehicle[];
  products: Product[];
  onSaveProducts?: (products: Product[]) => void;
  activeAssets: ActiveAsset[];
  audits: AuditSession[];
  onSaveAudits: (audits: AuditSession[]) => void;
  fiscalAlerts?: FiscalAlert[];
  onSaveAlerts?: (alerts: FiscalAlert[]) => void;
  importedRoutes?: ImportedRoute[];
  onSaveImportedRoutes?: (routes: ImportedRoute[]) => void;
  vales?: Vale[];
  onSaveVales?: (vales: Vale[]) => void;
  activeTab?: string;
  onTabChange?: (tab: string) => void;
  onResetPlatformData?: (skipConfirmation?: boolean) => void;
  returnForecasts?: ReturnForecast[];
  onSaveForecasts?: (forecasts: ReturnForecast[]) => void;
  carregamentos?: any[];
  onSaveCarregamentos?: (carregamentos: any[]) => void;
  fiveSEntries?: FiveSEntry[];
  safetyReports?: SafetyReport[];
  zeroBreakDeclarations?: ZeroBreakDeclaration[];
  onSaveLigaData?: (data: {
    fiveSEntries?: FiveSEntry[];
    safetyReports?: SafetyReport[];
    zeroBreakDeclarations?: ZeroBreakDeclaration[];
  }) => void;
  onRefreshMaps?: () => Promise<void>;
  onSubmitAuditBundle?: (bundle: {
    audits: AuditSession[];
    alerts?: FiscalAlert[];
    importedRoutes?: ImportedRoute[];
    targetAudit: AuditSession;
    targetRoutes?: ImportedRoute[];
    newAlert?: FiscalAlert | null;
  }) => Promise<{ ok: boolean; firestoreOk: boolean; serverOk: boolean; firestoreBlocked: boolean }>;
}

function splitCsvLine(line: string, sep: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === sep && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}

function matchDriverFromColumnValue(val: string, currentDrivers: Driver[]): string {
  if (!val) return '';
  const rawValUpper = val.trim().toUpperCase();
  if (!rawValUpper) return '';

  const removeAccents = (str: string) => str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const normalizeId = (id: string) => id.toUpperCase().replace(/^G/, '').replace(/^0+/, '').trim();
  const toNumericOnly = (str: string) => str.replace(/\D/g, '').replace(/^0+/, '');

  // 1. Numeric-only match (highest priority for matrícula codes like 1053 matching G1053)
  const inputNumeric = toNumericOnly(rawValUpper);
  if (inputNumeric) {
    const foundByNumeric = currentDrivers.find(d => toNumericOnly(d.id) === inputNumeric || (d.cpf && toNumericOnly(d.cpf) === inputNumeric));
    if (foundByNumeric) return foundByNumeric.id;
  }

  // 2. Exact match on ID (case-insensitive)
  let found = currentDrivers.find(d => d.id.toUpperCase() === rawValUpper);
  if (found) return found.id;

  // 3. Normalize the spreadsheet value (remove G prefix and leading zeros)
  const cleanVal = rawValUpper.replace(/^G/, '').replace(/^0+/, '').trim();
  if (cleanVal) {
    found = currentDrivers.find(d => normalizeId(d.id) === cleanVal);
    if (found) return found.id;
  }

  // 4. Extract any numbers in the string that could represent a driver ID
  const digitSequences = rawValUpper.match(/\d+/g);
  if (digitSequences) {
    for (const seq of digitSequences) {
      const cleanSeq = seq.replace(/^0+/, ''); // strip leading zeros
      if (cleanSeq) {
        found = currentDrivers.find(d => {
          const dbCleanId = normalizeId(d.id);
          const dbNumericOnly = toNumericOnly(d.id);
          return dbCleanId === cleanSeq || dbNumericOnly === cleanSeq;
        });
        if (found) return found.id;
      }
    }
  }

  // 5. Exact name matching with accent stripping
  const normalizedVal = removeAccents(rawValUpper);
  found = currentDrivers.find(d => removeAccents(d.name.toUpperCase()) === normalizedVal);
  if (found) return found.id;

  // 6. Partial / contains name matching (fuzzy match)
  found = currentDrivers.find(d => {
    const dbName = removeAccents(d.name.toUpperCase());
    return dbName.includes(normalizedVal) || normalizedVal.includes(dbName);
  });
  if (found) return found.id;

  // 7. Token-based matching (e.g. "EDENILSON SILVA" matches "EDENILSON DE SOUSA SILVA")
  const valTokens = normalizedVal.split(/\s+/).filter(t => t.length > 2);
  if (valTokens.length >= 2) {
    found = currentDrivers.find(d => {
      const dbTokens = removeAccents(d.name.toUpperCase()).split(/\s+/);
      const matchCount = valTokens.filter(vt => dbTokens.includes(vt)).length;
      return matchCount >= Math.min(2, valTokens.length);
    });
    if (found) return found.id;
  }

  // 8. Split by delimiters and match parts
  const parts = rawValUpper.split(/[\s\-;(),]+/);
  for (const part of parts) {
    const cleanPart = part.replace(/^G/, '').replace(/^0+/, '').trim();
    if (cleanPart) {
      found = currentDrivers.find(d => normalizeId(d.id) === cleanPart);
      if (found) return found.id;
    }
  }

  return '';
}

function isForecastActivePernoite(
  f: ReturnForecast,
  audits: AuditSession[] = [],
  importedRoutes: ImportedRoute[] = []
): boolean {
  if (f.tripStatus !== 'pernoitam') return false;
  if (f.status === 'no_patio') return false;

  const todayStr = new Date().toISOString().split('T')[0];

  // 1. Date rollover: if pernoite was registered on a previous day, it is no longer active today
  if (f.updatedAt) {
    const fDate = f.updatedAt.split('T')[0];
    if (fDate < todayStr) return false;
  }

  // 2. Audit check: if map is downloaded/finalized
  const normFMap = normalizeMapCode(f.routeMap).toUpperCase();
  const matchingAudit = audits.find(a => {
    const aNorm = normalizeMapCode(a.routeMap).toUpperCase();
    return aNorm === normFMap || (a.unifiedMaps && a.unifiedMaps.some(m => normalizeMapCode(m).toUpperCase() === normFMap));
  });
  if (matchingAudit && (
    matchingAudit.status === 'finalizado_ok' || 
    matchingAudit.status === 'finalizado_divergente' || 
    matchingAudit.surplusFlowStatus === 'BAIXADO' ||
    (matchingAudit as any).pdfDownloaded === true
  )) {
    return false;
  }

  // 3. Route check: if closed
  const matchingRoute = importedRoutes.find(r => normalizeMapCode(r.routeMap).toUpperCase() === normFMap);
  if (matchingRoute && matchingRoute.status === 'fechado') {
    return false;
  }

  return true;
}

function buildActivePernoiteKeys(
  importedRoutesList: ImportedRoute[] = [],
  returnForecasts: ReturnForecast[] = [],
  audits: AuditSession[] = []
): { plates: Set<string>; maps: Set<string> } {
  const plates = new Set<string>();
  const maps = new Set<string>();

  const explicitNonPernoiteMaps = new Set<string>();
  (importedRoutesList || []).forEach(r => {
    if (!r) return;
    const normMap = r.routeMap ? normalizeMapCode(r.routeMap).toUpperCase() : '';
    const plateUp = (r.plate || '').trim().toUpperCase();
    if (r.isPernoite === true) {
      if (plateUp) plates.add(plateUp);
      if (normMap) maps.add(normMap);
    } else if (r.isPernoite === false && normMap) {
      explicitNonPernoiteMaps.add(normMap);
    }
  });

  (audits || []).forEach(a => {
    if (!a || !a.isPernoite) return;
    const isClosed = (a.status === 'finalizado_ok' || a.status === 'finalizado_divergente') && !a.reopeningRequested;
    if (isClosed) return;
    const normMap = a.routeMap ? normalizeMapCode(a.routeMap).toUpperCase() : '';
    const plateUp = (a.plate || '').trim().toUpperCase();
    if (plateUp) plates.add(plateUp);
    if (normMap) maps.add(normMap);
    (a.unifiedMaps || []).forEach(um => {
      const nUm = normalizeMapCode(um).toUpperCase();
      if (nUm) maps.add(nUm);
    });
  });

  (returnForecasts || []).forEach(f => {
    if (!f || !isForecastActivePernoite(f, audits, importedRoutesList)) return;
    const normFMap = f.routeMap ? normalizeMapCode(f.routeMap).toUpperCase() : '';
    if (normFMap && explicitNonPernoiteMaps.has(normFMap)) return;
    const plateUp = (f.plate || '').trim().toUpperCase();
    if (plateUp) plates.add(plateUp);
    if (normFMap) maps.add(normFMap);
  });

  return { plates, maps };
}

function isRoutePernoiteActive(
  route: ImportedRoute,
  pernoiteKeys: { plates: Set<string>; maps: Set<string> }
): boolean {
  if (!route) return false;
  if (route.isPernoite) return true;
  const normMap = route.routeMap ? normalizeMapCode(route.routeMap).toUpperCase() : '';
  const plateUp = (route.plate || '').trim().toUpperCase();
  if (normMap && pernoiteKeys.maps.has(normMap)) return true;
  if (plateUp && pernoiteKeys.plates.has(plateUp)) return true;
  return false;
}

function selectCircularBlitzRoutes(
  importedRoutesForDate: ImportedRoute[],
  returnForecasts: ReturnForecast[] = [],
  currentBlitzRoutes: ImportedRoute[] = [],
  audits: AuditSession[] = [],
  targetCount: number = 2
): string[] {
  if (importedRoutesForDate.length === 0) return [];

  const pernoiteKeys = buildActivePernoiteKeys(importedRoutesForDate, returnForecasts, audits);

  // A blitz route is valid if it is currently marked as blitz, belongs to the active date,
  // and is NOT pernoitando (by route flag, active audit, or forecast).
  const validBlitzRoutes = currentBlitzRoutes.filter(r =>
    !isRoutePernoiteActive(r, pernoiteKeys)
  );

  // Keep valid existing Blitzes (do not drop them when drawing a substitute!)
  const keptMaps = validBlitzRoutes.map(r => r.routeMap);
  const desiredCount = Math.max(targetCount, keptMaps.length);

  if (keptMaps.length >= desiredCount) {
    return keptMaps;
  }

  const neededCount = desiredCount - keptMaps.length;

  // Gather plates that have ALREADY been audited or drawn for blitz previously across historical audits
  const checkedPlatesSet = new Set(
    (audits || [])
      .filter(a => a.blitzBoxesChecked !== undefined || a.isBlitz)
      .map(a => (a.plate || '').trim().toUpperCase())
      .filter(Boolean)
  );

  // Candidates must NOT be kept already and must NOT be pernoitando
  const allNonPernoite = importedRoutesForDate.filter(r =>
    !keptMaps.includes(r.routeMap) &&
    !isRoutePernoiteActive(r, pernoiteKeys)
  );

  // Prefer open/non-closed routes with valid plates first
  const candidatesWithPlate = allNonPernoite.filter(r => r.plate && r.plate.trim() !== '' && r.status !== 'fechado');
  const fallbackWithPlate = allNonPernoite.filter(r => r.plate && r.plate.trim() !== '' && r.status === 'fechado');
  const orderedPool = candidatesWithPlate.length > 0 ? candidatesWithPlate : allNonPernoite;

  function shuffle<T>(arr: T[]): T[] {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  const uncheckedCandidates = shuffle(
    orderedPool.filter(r => !r.plate || !checkedPlatesSet.has(r.plate.trim().toUpperCase()))
  );
  const shuffledOrdered = shuffle(orderedPool);
  const shuffledFallback = shuffle([...fallbackWithPlate, ...allNonPernoite]);

  const selectedNewMaps: string[] = [];

  uncheckedCandidates.forEach(r => {
    if (selectedNewMaps.length < neededCount) {
      selectedNewMaps.push(r.routeMap);
    }
  });

  if (selectedNewMaps.length < neededCount) {
    shuffledOrdered.forEach(r => {
      if (selectedNewMaps.length < neededCount && !selectedNewMaps.includes(r.routeMap)) {
        selectedNewMaps.push(r.routeMap);
      }
    });
  }

  if (selectedNewMaps.length < neededCount) {
    shuffledFallback.forEach(r => {
      if (selectedNewMaps.length < neededCount && !selectedNewMaps.includes(r.routeMap)) {
        selectedNewMaps.push(r.routeMap);
      }
    });
  }

  return [...keptMaps, ...selectedNewMaps];
}

interface ReopeningInfo {
  requestedAt?: string;
  requestedBy?: string;
  justification?: string;
  reopenedAt?: string;
  reopenedBy?: string;
  closedAgainAt?: string;
  closedAgainBy?: string;
  isReopened: boolean;
}

const getReopeningInfo = (audit: AuditSession): ReopeningInfo => {
  const info: ReopeningInfo = { isReopened: false };
  if (!audit || !audit.history) return info;

  const approvedLog = audit.history.find(h => h.action.includes('Reabertura Aprovada') || h.action.includes('Reaberto'));
  if (approvedLog) {
    info.isReopened = true;
    info.reopenedAt = approvedLog.timestamp;
    info.reopenedBy = approvedLog.user;
  }

  const requestLog = audit.history.find(h => h.action.includes('Solicitou Reabertura') || h.action.includes('Solicitação de Reabertura'));
  if (requestLog) {
    info.requestedAt = requestLog.timestamp;
    info.requestedBy = requestLog.user;
    if (requestLog.details) {
      const match = requestLog.details.match(/Justificativa:\s*(.*)/);
      info.justification = match ? match[1] : requestLog.details;
    } else if (audit.reopeningJustification) {
      info.justification = audit.reopeningJustification;
    }
  }

  if (info.reopenedAt) {
    const closedLog = audit.history.find(h => 
      (h.action.includes('Baixa Concluída') || h.action.includes('Finalizado') || h.action.includes('Concluída')) && 
      new Date(h.timestamp) > new Date(info.reopenedAt)
    );
    if (closedLog) {
      info.closedAgainAt = closedLog.timestamp;
      info.closedAgainBy = closedLog.user;
    }
  }

  return info;
};

interface TimelineEvent {
  id: string;
  timestamp: string;
  action: string;
  user: string;
  details: string;
  type: 'action' | 'observation' | 'reopening' | 'delay' | 'alignment';
}

const getUnifiedTimeline = (audit: AuditSession, importedRoutes: ImportedRoute[] = []): TimelineEvent[] => {
  if (!audit) return [];
  
  const events: TimelineEvent[] = [];

  // 1. Audit Session History Events
  if (audit.history) {
    audit.history.forEach((h, index) => {
      let evType: 'action' | 'reopening' = 'action';
      if (h.action.includes('Reabert') || h.action.includes('Reabertura')) {
        evType = 'reopening';
      }
      events.push({
        id: `hist_${index}_${h.timestamp}`,
        timestamp: h.timestamp,
        action: h.action,
        user: h.user,
        details: h.details || '',
        type: evType
      });
    });
  }

  // Find matching imported route
  const matchingRoute = importedRoutes.find(
    r => r.routeMap.toUpperCase() === audit.routeMap.toUpperCase()
  );

  // 2. Observations from AuditSession
  if (audit.routeObservations) {
    audit.routeObservations.forEach((o, index) => {
      let ts = o.timestamp || new Date().toISOString();
      if (ts.includes('/')) {
        try {
          const parts = ts.split(' ');
          const dateParts = parts[0].split('/');
          const timeParts = parts[1] || '12:00';
          ts = `${dateParts[2]}-${dateParts[1]}-${dateParts[0]}T${timeParts}:00`;
        } catch(e) {}
      }
      events.push({
        id: `obs_audit_${o.id || index}`,
        timestamp: ts,
        action: `Anotação de Campo [${(o.type || 'geral').toUpperCase()}]`,
        user: o.author || 'Sistema',
        details: o.text,
        type: 'observation'
      });
    });
  }

  // 3. Observations from matching ImportedRoute (de-duplicate by text)
  if (matchingRoute && matchingRoute.routeObservations) {
    matchingRoute.routeObservations.forEach((o, index) => {
      const isDuplicate = events.some(e => e.details === o.text);
      if (!isDuplicate) {
        let ts = o.timestamp || new Date().toISOString();
        if (ts.includes('/')) {
          try {
            const parts = ts.split(' ');
            const dateParts = parts[0].split('/');
            const timeParts = parts[1] || '12:00';
            ts = `${dateParts[2]}-${dateParts[1]}-${dateParts[0]}T${timeParts}:00`;
          } catch(e) {}
        }
        events.push({
          id: `obs_route_${o.id || index}`,
          timestamp: ts,
          action: `Observação do Monitoramento/Balança [${(o.type || 'geral').toUpperCase()}]`,
          user: o.author || 'Monitoramento',
          details: o.text,
          type: 'observation'
        });
      }
    });
  }

  // 4. Delay Justifications (Justificativas de Atraso)
  if (matchingRoute && matchingRoute.justification) {
    events.push({
      id: `delay_${matchingRoute.id}`,
      timestamp: audit.arrivalDate ? `${audit.arrivalDate}T18:00:00.000Z` : new Date().toISOString(),
      action: `Justificativa de Atraso no Fechamento`,
      user: 'Monitoramento / Logística',
      details: matchingRoute.justification,
      type: 'delay'
    });
  }

  // 5. Surplus alignment info (Alinhamento de Sobras/Reposição)
  if (audit.clientCodeNB || audit.deliveryDate) {
    events.push({
      id: `align_${audit.id}`,
      timestamp: audit.updatedAt || new Date().toISOString(),
      action: `Alinhamento de Reposição / Sobras de P.A.`,
      user: audit.lastUpdatedBy || 'Monitoramento/Gestor',
      details: `Código NB do Cliente: ${audit.clientCodeNB || 'Não informado'} | Data Agendada para Entrega da Sobra: ${audit.deliveryDate ? new Date(audit.deliveryDate + 'T12:00:00').toLocaleDateString('pt-BR') : 'Não alinhada'}. Status do Fluxo: ${audit.surplusFlowStatus || 'PENDENTE'}.`,
      type: 'alignment'
    });
  }

  // Sort chronologically (ascending)
  return events.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
};

function formatDateBR(dateStr?: string): string {
  if (!dateStr) return '-';
  try {
    const clean = dateStr.split('T')[0].trim();
    if (clean.includes('/')) {
      const parts = clean.split('/');
      if (parts.length === 3) {
        if (parts[0].length === 4) return `${parts[2]}/${parts[1]}/${parts[0]}`;
        return `${parts[0]}/${parts[1]}/${parts[2]}`;
      }
    }
    if (clean.includes('-')) {
      const parts = clean.split('-');
      if (parts.length === 3) {
        if (parts[0].length === 4) return `${parts[2]}/${parts[1]}/${parts[0]}`;
        return `${parts[0]}/${parts[1]}/${parts[2]}`;
      }
    }
    return new Date(dateStr).toLocaleDateString('pt-BR');
  } catch (e) {
    return dateStr;
  }
}

function normalizeToYYYYMMDD(d?: string): string {
  if (!d) return '';
  const clean = d.split('T')[0].trim();
  if (clean.includes('/')) {
    const parts = clean.split('/');
    if (parts.length === 3) {
      if (parts[0].length === 4) return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
      return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
    }
  }
  if (clean.includes('-')) {
    const parts = clean.split('-');
    if (parts.length === 3) {
      if (parts[0].length === 4) return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
      return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
    }
  }
  return clean;
}

function getTodayYYYYMMDD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLastNDaysYYYYMMDD(days: number): string {
  const past = new Date();
  past.setDate(past.getDate() - days);
  const y = past.getFullYear();
  const m = String(past.getMonth() + 1).padStart(2, '0');
  const d = String(past.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getMonthStartYYYYMMDD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export default function FiscalView({
  currentUser,
  users = DEFAULT_USERS,
  drivers,
  onSaveDrivers,
  vehicles,
  products,
  onSaveProducts,
  activeAssets,
  audits,
  onSaveAudits,
  fiscalAlerts,
  onSaveAlerts,
  importedRoutes = [],
  onSaveImportedRoutes,
  vales = [],
  onSaveVales,
  activeTab = 'reconciliacao',
  onTabChange,
  onResetPlatformData,
  returnForecasts = [],
  onSaveForecasts,
  carregamentos = [],
  onSaveCarregamentos,
  fiveSEntries = [],
  safetyReports = [],
  zeroBreakDeclarations = [],
  onSaveLigaData,
  onRefreshMaps,
  onSubmitAuditBundle
}: FiscalViewProps) {
  // Navigation / Workspace selection
  const [activeSession, setActiveSession] = useState<AuditSession | null>(null);
  const [isRefreshingMaps, setIsRefreshingMaps] = useState(false);
  const handleRefreshQueue = async () => {
    if (!onRefreshMaps || isRefreshingMaps) return;
    setIsRefreshingMaps(true);
    try {
      await onRefreshMaps();
    } finally {
      setIsRefreshingMaps(false);
    }
  };
  const canScoreEmpilhadores = currentUser.role === 'auxiliar_logistica' || currentUser.role === 'gestor';
  const [showEmpilhadorSideGuide, setShowEmpilhadorSideGuide] = useState<boolean>(
    () => currentUser.role === 'auxiliar_logistica'
  );
  // Daily scope for Monitoramento Integrado de Processos / Sendo Trabalhados
  const [monitorDate, setMonitorDate] = useState<string>(() => getTodayYYYYMMDD());
  const [monitorDateManuallyPicked, setMonitorDateManuallyPicked] = useState<boolean>(false);
  const [monitorOnlySelectedDay, setMonitorOnlySelectedDay] = useState<boolean>(true);

  // Toggle Pernoite across all modules (Imported Routes, Audits, Forecasts, Carregamentos)
  const handleTogglePernoite = (target: { routeMap?: string; plate?: string; isPernoite?: boolean }) => {
    const targetMap = (target.routeMap || '').trim().toUpperCase();
    const targetMapNorm = targetMap ? normalizeMapCode(targetMap).toUpperCase() : '';
    const targetPlate = (target.plate || '').trim().toUpperCase();
    const nextPernoite = !target.isPernoite;
    const nowIso = new Date().toISOString();

    const matchesRouteOrMap = (mapVal?: string, plateVal?: string, unified?: string[]): boolean => {
      if (targetMap) {
        const mUp = (mapVal || '').trim().toUpperCase();
        const mNorm = mUp ? normalizeMapCode(mUp).toUpperCase() : '';
        if (mUp === targetMap || (targetMapNorm && mNorm === targetMapNorm)) return true;
        if (unified && unified.some(u => normalizeMapCode(u).toUpperCase() === targetMapNorm || u.trim().toUpperCase() === targetMap)) {
          return true;
        }
        return false;
      }
      return Boolean(targetPlate && plateVal && plateVal.trim().toUpperCase() === targetPlate);
    };

    let removedBlitzFromRoute = false;

    // 1. Update importedRoutes (if marked pernoite, strip isBlitz immediately so a pernoite vehicle NEVER keeps Blitz)
    let updatedRoutes = importedRoutes;
    const changedRoutesForFirestore: ImportedRoute[] = [];
    if (onSaveImportedRoutes && importedRoutes.length > 0) {
      updatedRoutes = importedRoutes.map(r => {
        if (matchesRouteOrMap(r.routeMap, r.plate)) {
          if (nextPernoite && r.isBlitz) removedBlitzFromRoute = true;
          const nextRoute: ImportedRoute = {
            ...r,
            isPernoite: nextPernoite,
            isBlitz: nextPernoite ? false : r.isBlitz,
            descarregamentoStatus: (nextPernoite ? 'PERNOITE' : (r.unloadingEndTime ? 'DESCARREGADO' : (r.unloadingStartTime ? 'EM_DESCARGA' : 'AGUARDANDO_DESCARGA'))) as any,
            updatedAt: nowIso
          };
          changedRoutesForFirestore.push(nextRoute);
          return nextRoute;
        }
        return r;
      });
      onSaveImportedRoutes(updatedRoutes);
    }

    // 2. Update audits (only active/matching audits, never re-stamping closed historical sessions)
    let updatedAudits = audits;
    const changedAuditsForFirestore: AuditSession[] = [];
    if (onSaveAudits && audits.length > 0) {
      updatedAudits = audits.map(a => {
        const isClosed = (a.status === 'finalizado_ok' || a.status === 'finalizado_divergente') && !a.reopeningRequested;
        if (isClosed) return a;
        if (matchesRouteOrMap(a.routeMap, a.plate, a.unifiedMaps)) {
          if (nextPernoite && a.isBlitz) removedBlitzFromRoute = true;
          const nextAudit: AuditSession = {
            ...a,
            isPernoite: nextPernoite,
            isBlitz: nextPernoite ? false : a.isBlitz,
            descarregamentoStatus: (nextPernoite ? 'PERNOITE' : (a.unloadingEndTime ? 'DESCARREGADO' : (a.unloadingStartTime ? 'EM_DESCARGA' : 'AGUARDANDO_DESCARGA'))) as any,
            updatedAt: nowIso,
            lastUpdatedBy: currentUser.name
          };
          changedAuditsForFirestore.push(nextAudit);
          return nextAudit;
        }
        return a;
      });
      onSaveAudits(updatedAudits);
    }

    // 3. Update returnForecasts
    let updatedForecasts = returnForecasts;
    const changedForecastsForFirestore: ReturnForecast[] = [];
    if (onSaveForecasts && returnForecasts.length > 0) {
      updatedForecasts = returnForecasts.map(f => {
        if (matchesRouteOrMap(f.routeMap, f.plate)) {
          const nextForecast: ReturnForecast = {
            ...f,
            tripStatus: (nextPernoite ? 'pernoitam' : 'retornam') as 'pernoitam' | 'retornam',
            updatedAt: nowIso
          };
          changedForecastsForFirestore.push(nextForecast);
          return nextForecast;
        }
        return f;
      });
      onSaveForecasts(updatedForecasts);
    }

    // 4. Update carregamentos
    let updatedCarreg = carregamentos;
    const changedCarregForFirestore: CarregamentoProcess[] = [];
    if (onSaveCarregamentos && carregamentos && carregamentos.length > 0) {
      updatedCarreg = carregamentos.map(c => {
        if (matchesRouteOrMap(c.routeMap, c.plate)) {
          const nextC = { ...c, isPernoite: nextPernoite };
          changedCarregForFirestore.push(nextC);
          return nextC;
        }
        return c;
      });
      onSaveCarregamentos(updatedCarreg);
    }

    // 5. Direct Firestore persistence if active
    if (isClientFirebaseActive()) {
      const batchOps: Array<{ colName: string; item: any }> = [
        ...changedRoutesForFirestore.map(item => ({ colName: 'importedRoutes', item })),
        ...changedAuditsForFirestore.map(item => ({ colName: 'audits', item })),
        ...changedForecastsForFirestore.map(item => ({ colName: 'returnForecasts', item })),
        ...changedCarregForFirestore.map(item => ({ colName: 'carregamentoProcesses', item }))
      ];
      if (batchOps.length > 0) {
        saveTargetedBatchToFirestore(batchOps, 5000).catch(err => console.error("Error saving pernoite:", err));
      }
    }

    // 6. Dispatch custom event for real-time local sync
    window.dispatchEvent(new CustomEvent('logiroute_pernoite_updated', {
      detail: { routeMap: targetMap, plate: targetPlate, isPernoite: nextPernoite }
    }));

    if (nextPernoite && removedBlitzFromRoute) {
      alert(`🌙 Veículo ${targetPlate || targetMap} marcado como PERNOITE.\n\n⚡ Como ele estava sorteado na Blitz de Refugo, a Blitz foi removida automaticamente deste veículo. Agora você pode clicar em "Sortear Substituto (Blitz)" ou marcar manualmente "+ Blitz" em qualquer outro veículo sem pernoite.`);
    }
  };

  // Manual toggle Blitz de Refugo by Auxiliar de Armazém on any non-pernoite vehicle
  const handleToggleRouteBlitz = (route: ImportedRoute) => {
    if (!onSaveImportedRoutes) return;
    const routesForDate = importedRoutes.filter(r =>
      r.routeDate === (route.routeDate || routeImportDate) ||
      (!r.routeDate && r.importedAt && r.importedAt.startsWith(route.routeDate || routeImportDate))
    );
    const pernoiteKeys = buildActivePernoiteKeys(routesForDate, returnForecasts, audits);
    const routeIsPernoite = isRoutePernoiteActive(route, pernoiteKeys);

    if (!route.isBlitz && routeIsPernoite) {
      alert(`BLOQUEIO DE BLITZ EM PERNOITE: O mapa ${route.routeMap} (${route.plate}) está marcado como PERNOITE e não pode ser selecionado para a Blitz de Refugo. Selecione qualquer veículo que NÃO esteja em pernoite.`);
      return;
    }

    const normTarget = normalizeMapCode(route.routeMap).toUpperCase();
    const targetUpper = route.routeMap.trim().toUpperCase();

    const applyBlitzFlag = (nextBlitz: boolean) => {
      const nowIso = new Date().toISOString();
      const changedRoutes: ImportedRoute[] = [];
      const updatedRoutes = importedRoutes.map(r => {
        const sameId = r.id === route.id;
        const sameMapSameDate =
          normalizeMapCode(r.routeMap).toUpperCase() === normTarget &&
          (r.routeDate || '') === (route.routeDate || '');
        if (sameId || sameMapSameDate) {
          const nextR: ImportedRoute = { ...r, isBlitz: nextBlitz, updatedAt: nowIso };
          changedRoutes.push(nextR);
          return nextR;
        }
        return r;
      });
      onSaveImportedRoutes(updatedRoutes);

      const changedAudits: AuditSession[] = [];
      if (onSaveAudits && audits.length > 0) {
        const updatedAudits = audits.map(a => {
          const isClosed = (a.status === 'finalizado_ok' || a.status === 'finalizado_divergente') && !a.reopeningRequested;
          if (isClosed) return a;
          const aNorm = normalizeMapCode(a.routeMap).toUpperCase();
          const sameMap = aNorm === normTarget || a.routeMap.trim().toUpperCase() === targetUpper ||
            (a.unifiedMaps && a.unifiedMaps.some(um => normalizeMapCode(um).toUpperCase() === normTarget));
          const aDate = a.routeDate || a.arrivalDate;
          const sameDate = !route.routeDate || !aDate || aDate === route.routeDate;
          if (sameMap && sameDate) {
            const nextA: AuditSession = { ...a, isBlitz: nextBlitz, updatedAt: nowIso, lastUpdatedBy: currentUser.name };
            changedAudits.push(nextA);
            return nextA;
          }
          return a;
        });
        if (changedAudits.length > 0) {
          onSaveAudits(updatedAudits);
        }
      }

      if (isClientFirebaseActive()) {
        const batchOps: Array<{ colName: string; item: any }> = [
          ...changedRoutes.map(item => ({ colName: 'importedRoutes', item })),
          ...changedAudits.map(item => ({ colName: 'audits', item }))
        ];
        if (batchOps.length > 0) {
          saveTargetedBatchToFirestore(batchOps, 5000).catch(err => console.error('Error saving blitz toggle:', err));
        }
      }
    };

    const nextBlitz = !route.isBlitz;
    if (!nextBlitz) {
      const hasExecutedAudit = audits.some(a => {
        const aNorm = normalizeMapCode(a.routeMap).toUpperCase();
        const sameMap = aNorm === normTarget || a.routeMap.trim().toUpperCase() === targetUpper ||
          (a.unifiedMaps && a.unifiedMaps.some(um => normalizeMapCode(um).toUpperCase() === normTarget));
        if (!sameMap) return false;
        const aDate = a.routeDate || a.arrivalDate;
        if (route.routeDate && aDate && aDate !== route.routeDate) return false;
        return a.blitzBoxesChecked !== undefined || ((a.refugos || []).some(ref => (Number(ref.qty) || 0) > 0) && a.isBlitz);
      });
      if (hasExecutedAudit) {
        requestConfirm(
          '⚡ Remover Blitz já iniciada/realizada?',
          `O mapa ${route.routeMap} (${route.plate}) já possui apontamentos de Blitz registrados. Deseja realmente remover a marcação de Blitz deste veículo?`,
          () => applyBlitzFlag(false)
        );
        return;
      }
    }

    applyBlitzFlag(nextBlitz);
  };

  // Draw a replacement Blitz vehicle (preserving valid non-pernoite Blitz vehicles)
  const handleDrawSubstituteBlitz = () => {
    if (!onSaveImportedRoutes) return;
    const routesForActiveDate = importedRoutes.filter(r =>
      r.routeDate === routeImportDate ||
      (!r.routeDate && r.importedAt && r.importedAt.startsWith(routeImportDate))
    );
    if (routesForActiveDate.length === 0) {
      alert(`Nenhum mapa importado para a data ${routeImportDate}.`);
      return;
    }

    const pernoiteKeys = buildActivePernoiteKeys(routesForActiveDate, returnForecasts, audits);
    const nonPernoiteRoutes = routesForActiveDate.filter(r => !isRoutePernoiteActive(r, pernoiteKeys));
    if (nonPernoiteRoutes.length === 0) {
      alert('Todos os veículos desta data estão marcados como PERNOITE. Desmarque o pernoite de algum veículo antes de sortear a Blitz.');
      return;
    }

    const validExistingBlitz = nonPernoiteRoutes.filter(r => r.isBlitz);
    const desiredTarget = validExistingBlitz.length < 2
      ? Math.min(2, nonPernoiteRoutes.length)
      : Math.min(validExistingBlitz.length + 1, nonPernoiteRoutes.length);

    const blitzMaps = selectCircularBlitzRoutes(
      routesForActiveDate,
      returnForecasts,
      validExistingBlitz,
      audits,
      desiredTarget
    );

    const nowIso = new Date().toISOString();
    const changedRoutes: ImportedRoute[] = [];
    const updatedRoutes = importedRoutes.map(r => {
      const isThisDate = r.routeDate === routeImportDate || (!r.routeDate && r.importedAt && r.importedAt.startsWith(routeImportDate));
      if (!isThisDate) return r;
      const shouldBeBlitz = blitzMaps.includes(r.routeMap);
      if (Boolean(r.isBlitz) !== shouldBeBlitz) {
        const nextR: ImportedRoute = { ...r, isBlitz: shouldBeBlitz, updatedAt: nowIso };
        changedRoutes.push(nextR);
        return nextR;
      }
      return r;
    });

    onSaveImportedRoutes(updatedRoutes);

    const changedAudits: AuditSession[] = [];
    if (onSaveAudits && audits.length > 0) {
      const blitzMapNorms = new Set(blitzMaps.map(m => normalizeMapCode(m).toUpperCase()));
      const updatedAudits = audits.map(a => {
        const isClosed = (a.status === 'finalizado_ok' || a.status === 'finalizado_divergente') && !a.reopeningRequested;
        if (isClosed) return a;
        const aDate = a.routeDate || a.arrivalDate;
        if (aDate && aDate !== routeImportDate) return a;
        const aNorm = normalizeMapCode(a.routeMap).toUpperCase();
        const isInDate = routesForActiveDate.some(r => normalizeMapCode(r.routeMap).toUpperCase() === aNorm);
        if (!isInDate) return a;
        const shouldBeBlitz = !a.isPernoite && (blitzMapNorms.has(aNorm) || (a.unifiedMaps || []).some(um => blitzMapNorms.has(normalizeMapCode(um).toUpperCase())));
        if (Boolean(a.isBlitz) !== shouldBeBlitz) {
          const nextA: AuditSession = { ...a, isBlitz: shouldBeBlitz, updatedAt: nowIso, lastUpdatedBy: currentUser.name };
          changedAudits.push(nextA);
          return nextA;
        }
        return a;
      });
      if (changedAudits.length > 0) onSaveAudits(updatedAudits);
    }

    if (isClientFirebaseActive()) {
      const batchOps: Array<{ colName: string; item: any }> = [
        ...changedRoutes.map(item => ({ colName: 'importedRoutes', item })),
        ...changedAudits.map(item => ({ colName: 'audits', item }))
      ];
      if (batchOps.length > 0) {
        saveTargetedBatchToFirestore(batchOps, 5000).catch(err => console.error('Error saving substitute blitz:', err));
      }
    }

    const blitzDetails = routesForActiveDate
      .filter(r => blitzMaps.includes(r.routeMap))
      .map(r => `• Mapa: ${r.routeMap} - Placa: ${r.plate || 'S/P'}`)
      .join('\n');

    alert(`⚡ Sorteio de Blitz Atualizado (Sem Pernoite)!\n\nVeículos ativos na Blitz (${blitzMaps.length}):\n${blitzDetails}`);
  };

  // Concurrency tracking state
  const [loadedSessionTime, setLoadedSessionTime] = useState<string | undefined>(undefined);

  // Prevent accidental tab closing or reload during active fiscal reconciliation
  React.useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (activeSession) {
        e.preventDefault();
        e.returnValue = 'Você possui uma reconciliação fiscal em andamento. Para evitar perda de dados, conclua ou feche o painel antes de sair.';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [activeSession]);

  // Automatically reset loadedSessionTime if session is closed
  React.useEffect(() => {
    if (!activeSession) {
      setLoadedSessionTime(undefined);
    }
  }, [activeSession]);

  // Helper to determine if a route is closed based on audits
  const isRouteClosed = (routeMap: string, routeDate?: string) => {
    const norm = normalizeMapCode(routeMap).toUpperCase();
    const upper = routeMap.trim().toUpperCase();
    return audits.some(a => {
      if (a.reopeningRequested || a.status === 'conferido_fisico' || a.status === 'recontagem_finalizada' || a.status === 'em_aberto' || a.status === 'reconferencia') return false;
      const aNorm = normalizeMapCode(a.routeMap).toUpperCase();
      const aUpper = a.routeMap.trim().toUpperCase();
      const isMatch = aNorm === norm || aUpper === upper ||
        (a.unifiedMaps && a.unifiedMaps.some(m => normalizeMapCode(m).toUpperCase() === norm || m.trim().toUpperCase() === upper));
      if (!isMatch) return false;

      // If routeDate is specified, only match audits that share the same normalized date
      if (routeDate) {
        const rDateNorm = String(routeDate).slice(0, 10);
        const aDate = String(a.routeDate || a.arrivalDate || a.endTime || a.startTime || '').slice(0, 10);
        if (aDate && rDateNorm && aDate !== rDateNorm) return false;
      }

      const isFinished = (a.status === 'finalizado_ok' || a.status === 'finalizado_divergente') && !a.reopeningRequested;
      return isFinished;
    });
  };

  // States for shared PDFs explorer
  const [sharedPdfs, setSharedPdfs] = useState<any[]>([]);
  const [loadingSharedPdfs, setLoadingSharedPdfs] = useState<boolean>(false);

  // State for Retroactive Refugo & Avaria Import inside Sincronizador
  const [retroImportResult, setRetroImportResult] = useState<ProcessImportResult | null>(null);
  const [isProcessingRetro, setIsProcessingRetro] = useState(false);
  const [isSavingRetro, setIsSavingRetro] = useState(false);
  const retroRefugoFileInputRef = React.useRef<HTMLInputElement>(null);

  const handleRetroRefugoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessingRetro(true);
    try {
      const result = await parseAndProcessFile(file, audits, drivers);
      setRetroImportResult(result);
    } catch (err: any) {
      console.error('Erro ao analisar arquivo de refugo:', err);
      alert('Erro ao analisar planilha ou JSON de refugo: ' + (err?.message || 'Arquivo inválido'));
    } finally {
      setIsProcessingRetro(false);
      if (retroRefugoFileInputRef.current) retroRefugoFileInputRef.current.value = '';
    }
  };

  const handleImportPreloadedRetroJson = async () => {
    setIsProcessingRetro(true);
    try {
      const res = await fetch('/audits_retroativos_import.json');
      if (!res.ok) throw new Error('Arquivo audits_retroativos_import.json não encontrado no servidor');
      const json = await res.json();

      let auditsList: any[] = json.collections?.audits || json.audits || [];
      const blob = new Blob([JSON.stringify(auditsList)], { type: 'application/json' });
      const file = new File([blob], 'audits_retroativos_import.json', { type: 'application/json' });

      const result = await parseAndProcessFile(file, audits, drivers);
      setRetroImportResult(result);
    } catch (err: any) {
      console.error('Erro ao carregar JSON pré-gerado:', err);
      alert('Erro ao carregar arquivo oficial: ' + err.message);
    } finally {
      setIsProcessingRetro(false);
    }
  };

  const handleConfirmSaveRetroAudits = async () => {
    if (!retroImportResult || retroImportResult.auditsToSave.length === 0) return;

    setIsSavingRetro(true);
    try {
      let updatedAudits = [...audits];

      for (const newAudit of retroImportResult.auditsToSave) {
        const existingIdx = updatedAudits.findIndex(a =>
          a.routeMap.toUpperCase() === newAudit.routeMap.toUpperCase() ||
          a.id === newAudit.id
        );

        if (existingIdx >= 0) {
          const existing = updatedAudits[existingIdx];
          if (!existing.isEstimated) {
            // Protection: Real physical audits conducted by conferente are kept intact
            continue;
          }
          updatedAudits[existingIdx] = { ...existing, ...newAudit };
        } else {
          updatedAudits.push(newAudit);
        }
      }

      let updatedDrivers = [...drivers];
      if (retroImportResult.newDriversToSave.length > 0) {
        for (const newDrv of retroImportResult.newDriversToSave) {
          if (!updatedDrivers.some(d => d.id === newDrv.id)) {
            updatedDrivers.push(newDrv);
          }
        }
        if (onSaveDrivers) {
          onSaveDrivers(updatedDrivers);
        }
      }

      onSaveAudits(updatedAudits);

      if (isClientFirebaseActive()) {
        await saveDirectlyToFirestore({
          audits: updatedAudits,
          drivers: updatedDrivers
        });
      }

      alert(`Sincronização realizada com sucesso!\n\n${retroImportResult.auditsToSave.length} auditorias retroativas e ${retroImportResult.unregisteredDriversCount} motoristas integrados na plataforma.`);
      setRetroImportResult(null);
    } catch (err: any) {
      console.error('Erro ao salvar auditorias retroativas:', err);
      alert('Falha ao salvar auditorias retroativas: ' + (err?.message || 'Erro desconhecido'));
    } finally {
      setIsSavingRetro(false);
    }
  };

  const fetchSharedPdfs = async () => {
    if (isClientFirebaseActive()) {
      console.log("[ClientFirebase] Ignorando carregamento de PDFs de rede locais (GitHub Pages).");
      setSharedPdfs([]);
      return;
    }
    setLoadingSharedPdfs(true);
    try {
      const res = await fetch("/api/shared-pdfs");
      const data = await res.json();
      if (data.success && data.files) {
        setSharedPdfs(data.files);
      }
    } catch (err) {
      console.error("Erro ao obter PDFs compartilhados:", err);
    } finally {
      setLoadingSharedPdfs(false);
    }
  };

  React.useEffect(() => {
    if (activeTab === 'pasta_evidencias') {
      fetchSharedPdfs();
    }
  }, [activeTab]);

  // Monitoramento alerts overlay toggle state
  const [showMonitorAlerts, setShowMonitorAlerts] = useState(false);

  // Bottle Calculator states
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);
  const [calc600Ambar, setCalc600Ambar] = useState<number | ''>('');
  const [calc600Verde, setCalc600Verde] = useState<number | ''>('');
  const [calc1L, setCalc1L] = useState<number | ''>('');
  const [calc300, setCalc300] = useState<number | ''>('');

  // States for adding products manually in Reconciliation Screen (FiscalView)
  const [recProductSearch, setRecProductSearch] = useState('');
  const [recSelectedProductCode, setRecSelectedProductCode] = useState('');
  const [recProductQtyToAdd, setRecProductQtyToAdd] = useState<number | ''>('');
  const [recProductFiscalQtyToAdd, setRecProductFiscalQtyToAdd] = useState<number | ''>('');

  // Observation Type tracking for each discrepancy card
  const [cardObsTypes, setCardObsTypes] = useState<Record<string, 'sobra' | 'falta' | 'todos'>>({});

  // Filter states for Sobras & Faltas
  const [filterNB, setFilterNB] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'sobra' | 'falta'>('all');
  const [subTabDivergencias, setSubTabDivergencias] = useState<'all' | 'pa' | 'ag'>('all');
  const [sobrasViewMode, setSobrasViewMode] = useState<'operacional' | 'master'>('operacional');
  const [divergenciasDisplayFormat, setDivergenciasDisplayFormat] = useState<'tabela' | 'cartoes'>('tabela');
  const [reprovingAuditId, setReprovingAuditId] = useState<string | null>(null);
  const [reprovalObservation, setReprovalObservation] = useState('');
  const [dismissedPopupAuditIds, setDismissedPopupAuditIds] = useState<string[]>([]);

  // Calculate pending surpluses aligned by Monitoramento/Gestor awaiting Auxiliar launch/reproval (1 day before delivery date)
  const pendingSurplusesForAuxiliary = React.useMemo(() => {
    return audits.filter(audit => {
      if (audit.status !== 'finalizado_ok' && audit.status !== 'finalizado_divergente') return false;
      
      // Must have NB and Delivery Date aligned
      if (!audit.clientCodeNB || !audit.deliveryDate) return false;
      
      // Must NOT be already sent, launched, closed, or reproved
      if (
        audit.surplusFlowStatus === 'ENVIADO' || 
        audit.surplusFlowStatus === 'BAIXADO' || 
        audit.surplusFlowStatus === 'REPROVADO' ||
        audit.surplusActionStatus === 'enviado_cliente' ||
        audit.surplusActionStatus === 'baixado_direto'
      ) {
        return false;
      }

      // Must not be dismissed in current local session
      if (dismissedPopupAuditIds.includes(audit.id)) return false;

      // Must have surplus items (PA or AG)
      const hasProductSurplus = (audit.items || []).some(i => {
        const phys = i.rePhysicalQty !== undefined ? i.rePhysicalQty : i.physicalQty;
        const fisc = i.fiscalQty ?? 0;
        const comodato = i.comodatoQty ?? 0;
        const recolha = i.recolhaQty ?? 0;
        return (phys + comodato - recolha) > fisc;
      });
      const hasAssetSurplus = (audit.assets || []).some(a => {
        if (isExemptAsset(a.assetId, a.assetName)) return false;

        const phys = a.rePhysicalQty !== undefined ? a.rePhysicalQty : a.physicalQty;
        const fisc = a.fiscalQty ?? 0;
        const comodato = a.comodatoQty ?? 0;
        const recolha = a.recolhaQty ?? 0;
        return (phys + comodato - recolha) > fisc;
      });

      if (!hasProductSurplus && !hasAssetSurplus) return false;

      // Delivery date rule: Pop-up triggers 1 day before delivery date or on/after delivery date
      try {
        const [year, month, day] = audit.deliveryDate.split('-').map(Number);
        const deliveryDateVal = new Date(year, month - 1, day).getTime();

        const now = new Date();
        const todayVal = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

        const oneDayMs = 24 * 60 * 60 * 1000;
        const triggerTimeStart = deliveryDateVal - oneDayMs; // 1 day before

        return todayVal >= triggerTimeStart;
      } catch (err) {
        return false;
      }
    });
  }, [audits, dismissedPopupAuditIds]);
  
  // Vales State and Form States
  const [viewingVale, setViewingVale] = useState<Vale | null>(null);
  const [editingVale, setEditingVale] = useState<Vale | null>(null);
  const [valeColaboradorId, setValeColaboradorId] = useState('');
  const [valeColaboradorName, setValeColaboradorName] = useState('');
  const [valeColaboradorRole, setValeColaboradorRole] = useState('MOTORISTA');
  const [valeColaboradorValor, setValeColaboradorValor] = useState<number | undefined>(undefined);
  const [valeQuantidadeColaboradores, setValeQuantidadeColaboradores] = useState<number>(1);
  const [valeRouteMap, setValeRouteMap] = useState('');
  const [valeValeValor, setValeValeValor] = useState('');
  const [valeQuantidade, setValeQuantidade] = useState('');
  const [valeDescricao, setValeDescricao] = useState('');
  const [valeObservacao, setValeObservacao] = useState('');
  const [valeColaboradoresAdicionais, setValeColaboradoresAdicionais] = useState<ValeCollaborator[]>([]);
  const [uploadingValeId, setUploadingValeId] = useState<string | null>(null);
  const [valeSearchTerm, setValeSearchTerm] = useState('');
  const [valeFilterCategory, setValeFilterCategory] = useState<'todos' | 'pa' | 'ag' | 'ambos' | 'pendente'>('todos');
  const [valesFilterDate, setValesFilterDate] = useState('');
  const [valesFilterStartDate, setValesFilterStartDate] = useState('');
  const [valesFilterEndDate, setValesFilterEndDate] = useState('');

  // Rateio utility: splits total value evenly among count people, distributing remainder cents exactly
  const calculateRateioShares = (totalValue: number, count: number): number[] => {
    if (count <= 0) return [totalValue];
    if (!totalValue || totalValue <= 0) return Array(count).fill(0);
    const totalCents = Math.round(totalValue * 100);
    const baseCents = Math.floor(totalCents / count);
    const remainderCents = totalCents % count;
    const shares: number[] = [];
    for (let i = 0; i < count; i++) {
      const cents = baseCents + (i < remainderCents ? 1 : 0);
      shares.push(cents / 100);
    }
    return shares;
  };

  // Adjust number of collaborators in Emission Form and automatically calculate rateio
  const handleSetEmissionNumColaboradores = (count: number) => {
    const targetCount = Math.max(1, count);
    setValeQuantidadeColaboradores(targetCount);
    const totalVal = Number(valeValeValor) || 0;
    const shares = calculateRateioShares(totalVal, targetCount);
    setValeColaboradorValor(shares[0]);

    const currentAdicionais = [...valeColaboradoresAdicionais];
    const newAdicionais: ValeCollaborator[] = [];
    for (let i = 0; i < targetCount - 1; i++) {
      const existing = currentAdicionais[i];
      newAdicionais.push({
        id: existing?.id || 'colab_' + Date.now() + '_' + i + '_' + Math.random().toString(36).substring(2, 5),
        name: existing?.name || '',
        role: existing?.role || 'AJUDANTE',
        valor: shares[i + 1]
      });
    }
    setValeColaboradoresAdicionais(newAdicionais);
  };

  // When discount value changes in Emission Form, recalculate rateio shares immediately
  const handleEmissionValorChange = (newValStr: string) => {
    setValeValeValor(newValStr);
    const totalVal = Number(newValStr) || 0;
    const targetCount = Math.max(1, valeQuantidadeColaboradores);
    const shares = calculateRateioShares(totalVal, targetCount);
    setValeColaboradorValor(shares[0]);

    const updatedAdicionais = valeColaboradoresAdicionais.map((c, idx) => ({
      ...c,
      valor: shares[idx + 1]
    }));
    setValeColaboradoresAdicionais(updatedAdicionais);
  };

  const handleUpdateEmissionHelper = (index: number, updates: Partial<ValeCollaborator>) => {
    const next = [...valeColaboradoresAdicionais];
    while (next.length <= index) {
      next.push({
        id: 'colab_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        name: '',
        role: 'AJUDANTE'
      });
    }
    next[index] = {
      ...next[index],
      ...updates
    };
    setValeColaboradoresAdicionais(next);
  };

  const handleClearEmissionHelper = (index: number) => {
    const next = valeColaboradoresAdicionais.filter((_, i) => i !== index);
    setValeColaboradoresAdicionais(next);
    const newCount = Math.max(1, 1 + next.length);
    setValeQuantidadeColaboradores(newCount);
    const totalVal = Number(valeValeValor) || 0;
    const shares = calculateRateioShares(totalVal, newCount);
    setValeColaboradorValor(shares[0]);
  };

  // Adjust number of collaborators in Editing Modal and automatically recalculate rateio
  const handleSetEditingNumColaboradores = (count: number) => {
    if (!editingVale) return;
    const targetCount = Math.max(1, count);
    const totalVal = Number(editingVale.valor) || 0;
    const shares = calculateRateioShares(totalVal, targetCount);

    const currentAdicionais = editingVale.colaboradoresAdicionais || [];
    const newAdicionais: ValeCollaborator[] = [];
    for (let i = 0; i < targetCount - 1; i++) {
      const existing = currentAdicionais[i];
      newAdicionais.push({
        id: existing?.id || 'colab_' + Date.now() + '_' + i + '_' + Math.random().toString(36).substring(2, 5),
        name: existing?.name || '',
        role: existing?.role || 'AJUDANTE',
        valor: shares[i + 1]
      });
    }

    setEditingVale({
      ...editingVale,
      colaboradorValor: shares[0],
      colaboradoresAdicionais: newAdicionais
    });
  };

  // When discount value changes in Editing Modal, recalculate rateio shares immediately
  const handleEditingValorChange = (newVal: number) => {
    if (!editingVale) return;
    const currentCount = 1 + (editingVale.colaboradoresAdicionais?.length || 0);
    const shares = calculateRateioShares(newVal, currentCount);

    const updatedAdicionais = (editingVale.colaboradoresAdicionais || []).map((c, idx) => ({
      ...c,
      valor: shares[idx + 1]
    }));

    setEditingVale({
      ...editingVale,
      valor: newVal,
      colaboradorValor: shares[0],
      colaboradoresAdicionais: updatedAdicionais
    });
  };

  const handleUpdateEditingHelper = (index: number, updates: Partial<ValeCollaborator>) => {
    if (!editingVale) return;
    const next = [...(editingVale.colaboradoresAdicionais || [])];
    while (next.length <= index) {
      next.push({
        id: 'colab_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        name: '',
        role: 'AJUDANTE'
      });
    }
    next[index] = {
      ...next[index],
      ...updates
    };
    setEditingVale({
      ...editingVale,
      colaboradoresAdicionais: next
    });
  };

  const handleClearEditingHelper = (index: number) => {
    if (!editingVale) return;
    const next = (editingVale.colaboradoresAdicionais || []).filter((_, i) => i !== index);
    const newCount = Math.max(1, 1 + next.length);
    const shares = calculateRateioShares(Number(editingVale.valor) || 0, newCount);
    setEditingVale({
      ...editingVale,
      colaboradorValor: shares[0],
      colaboradoresAdicionais: next.map((c, idx) => ({
        ...c,
        valor: shares[idx + 1]
      }))
    });
  };

  // Helper to extract detailed shortages separated by P.A. and A.G. for any vale
  const getValeAuditShortages = (vale: Vale) => {
    const cleanValeMap = normalizeMapCode(vale.routeMap).toUpperCase();
    const vDate = vale.dataGeracao ? normalizeToYYYYMMDD(vale.dataGeracao) : '';

    const associatedAudit = (audits || []).find(a => {
      if (vale.auditId && a.id === vale.auditId) return true;
      const aMap = normalizeMapCode(a.routeMap).toUpperCase();
      const aDate = a.arrivalDate || a.routeDate || a.endTime?.split('T')[0] || a.startTime?.split('T')[0];
      const aDateNorm = aDate ? normalizeToYYYYMMDD(aDate) : '';

      // If both have dates, they must match to avoid cross-referencing old audits from past days
      if (vDate && aDateNorm && vDate !== aDateNorm) return false;

      if (cleanValeMap && aMap === cleanValeMap) return true;
      if (a.unifiedMaps && a.unifiedMaps.some(m => normalizeMapCode(m).toUpperCase() === cleanValeMap)) return true;
      return false;
    });

    const paShortages: Array<{
      code: string;
      name: string;
      expected: number;
      found: number;
      comodato: number;
      recolha: number;
      diff: number;
      cost: number;
      totalCost: number;
      isAsset: false;
      unit: string;
    }> = [];

    const agShortages: Array<{
      code: string;
      name: string;
      expected: number;
      found: number;
      comodato: number;
      recolha: number;
      diff: number;
      cost: number;
      totalCost: number;
      isAsset: true;
      unit: string;
    }> = [];

    const paSurpluses: Array<{
      code: string;
      name: string;
      expected: number;
      found: number;
      comodato: number;
      recolha: number;
      diff: number;
      cost: number;
      totalCost: number;
      isAsset: false;
      unit: string;
    }> = [];

    const agSurpluses: Array<{
      code: string;
      name: string;
      expected: number;
      found: number;
      comodato: number;
      recolha: number;
      diff: number;
      cost: number;
      totalCost: number;
      isAsset: true;
      unit: string;
    }> = [];

    if (associatedAudit) {
      (associatedAudit.items || []).forEach(i => {
        const phys = i.rePhysicalQty !== undefined ? i.rePhysicalQty : (i.physicalQty ?? 0);
        const fisc = i.fiscalQty ?? 0;
        const comodato = i.comodatoQty ?? 0;
        const recolha = i.recolhaQty ?? 0;
        const netDiff = (phys + comodato - recolha) - fisc;
        if (netDiff < 0) {
          const diff = Math.abs(netDiff);
          const unitCost = getSkuClosedPrice(i.productCode, i.cost ?? 45.0);
          paShortages.push({
            code: i.productCode,
            name: i.productDescription || `SKU ${i.productCode}`,
            expected: fisc,
            found: phys,
            comodato,
            recolha,
            diff,
            cost: unitCost,
            totalCost: diff * unitCost,
            isAsset: false,
            unit: 'cx'
          });
        } else if (netDiff > 0) {
          const diff = netDiff;
          const unitCost = getSkuClosedPrice(i.productCode, i.cost ?? 45.0);
          paSurpluses.push({
            code: i.productCode,
            name: i.productDescription || `SKU ${i.productCode}`,
            expected: fisc,
            found: phys,
            comodato,
            recolha,
            diff,
            cost: unitCost,
            totalCost: diff * unitCost,
            isAsset: false,
            unit: 'cx'
          });
        }
      });

      (associatedAudit.assets || []).forEach(a => {
        if (isExemptAsset(a.assetId, a.assetName)) return;

        const phys = a.rePhysicalQty !== undefined ? a.rePhysicalQty : (a.physicalQty ?? 0);
        const fisc = a.fiscalQty ?? 0;
        const comodato = a.comodatoQty ?? 0;
        const recolha = a.recolhaQty ?? 0;
        const netDiff = (phys + comodato - recolha) - fisc;
        const assetCode = getAssetCode(a.assetId, a.assetName);
        const assetName = a.assetName || getAssetCanonicalName(assetCode) || 'Ativo de Giro';
        const unitCost = getAssetUnitCost(a.assetId, a.assetName, a.cost);

        if (netDiff < 0) {
          const diff = Math.abs(netDiff);
          agShortages.push({
            code: assetCode,
            name: assetName,
            expected: fisc,
            found: phys,
            comodato,
            recolha,
            diff,
            cost: unitCost,
            totalCost: diff * unitCost,
            isAsset: true,
            unit: 'un'
          });
        } else if (netDiff > 0) {
          const diff = netDiff;
          agSurpluses.push({
            code: assetCode,
            name: assetName,
            expected: fisc,
            found: phys,
            comodato,
            recolha,
            diff,
            cost: unitCost,
            totalCost: diff * unitCost,
            isAsset: true,
            unit: 'un'
          });
        }
      });
    }

    const paTotalCost = paShortages.reduce((sum, d) => sum + d.totalCost, 0);
    const agTotalCost = agShortages.reduce((sum, d) => sum + d.totalCost, 0);
    const paTotalDiff = paShortages.reduce((sum, d) => sum + d.diff, 0);
    const agTotalDiff = agShortages.reduce((sum, d) => sum + d.diff, 0);
    const grandTotalCost = paTotalCost + agTotalCost;
    const grandTotalDiff = paTotalDiff + agTotalDiff;

    const paSurplusCost = paSurpluses.reduce((sum, d) => sum + d.totalCost, 0);
    const agSurplusCost = agSurpluses.reduce((sum, d) => sum + d.totalCost, 0);
    const paSurplusDiff = paSurpluses.reduce((sum, d) => sum + d.diff, 0);
    const agSurplusDiff = agSurpluses.reduce((sum, d) => sum + d.diff, 0);

    return {
      associatedAudit,
      paShortages,
      agShortages,
      paSurpluses,
      agSurpluses,
      paTotalCost,
      agTotalCost,
      paTotalDiff,
      agTotalDiff,
      paSurplusCost,
      agSurplusCost,
      paSurplusDiff,
      agSurplusDiff,
      grandTotalCost,
      grandTotalDiff,
      hasPA: paShortages.length > 0,
      hasAG: agShortages.length > 0,
      hasSobras: paSurpluses.length > 0 || agSurpluses.length > 0
    };
  };

  // Generate printable document strictly formatted to fit exactly 1 single A4 page with separated P.A. and A.G. tables
  const generatePrintableValeDocument = (valeToPrint: Vale) => {
    const {
      associatedAudit,
      paShortages,
      agShortages,
      paTotalCost,
      agTotalCost,
      paTotalDiff,
      agTotalDiff,
      grandTotalCost,
      grandTotalDiff,
      hasPA,
      hasAG
    } = getValeAuditShortages(valeToPrint);

    const vehiclePlate = associatedAudit?.plate || 'Não cadastrada';
    const arrivalDateFormatted = associatedAudit?.arrivalDate 
      ? new Date(associatedAudit.arrivalDate + 'T00:00:00').toLocaleDateString('pt-BR') 
      : new Date(valeToPrint.dataGeracao + 'T00:00:00').toLocaleDateString('pt-BR');
    const helperName = associatedAudit?.helperId ? getHelperName(associatedAudit.helperId) : 'N/A';
    const usersList = users || DEFAULT_USERS;
    const foundUser = usersList.find(u => u.id === associatedAudit?.conferenteId || u.username === associatedAudit?.conferenteId);
    const conferenteName = foundUser 
      ? foundUser.name 
      : (associatedAudit?.conferenteId 
          ? (associatedAudit.conferenteId === 'conferente_01' ? 'João Conferente' : associatedAudit.conferenteId === 'conferente_02' ? 'Pedro Ajudante' : associatedAudit.conferenteId) 
          : 'Conferente de Pátio');

    const finalValeValue = Math.max(Number(valeToPrint.valor) || 0, grandTotalCost);

    const additionalColabs = valeToPrint.colaboradoresAdicionais || [];
    const totalInvolvedColabs = 1 + additionalColabs.length;
    const printCalculatedShares = calculateRateioShares(finalValeValue, totalInvolvedColabs);
    const principalPrintShare = valeToPrint.colaboradorValor !== undefined && valeToPrint.colaboradorValor > 0
      ? (grandTotalCost > Number(valeToPrint.valor) ? printCalculatedShares[0] : valeToPrint.colaboradorValor)
      : printCalculatedShares[0];

    const additionalColabsStatement = additionalColabs.length > 0 
      ? ` em conjunto com o(s) colaborador(es) co-responsável(is) ${additionalColabs.map((c, i) => `<strong>${c.name}</strong> (${c.role} - R$ ${(c.valor !== undefined && c.valor > 0 && !(grandTotalCost > Number(valeToPrint.valor)) ? c.valor : (printCalculatedShares[i + 1] ?? 0)).toFixed(2)})`).join(', ')},` 
      : '';

    const totalQty = valeToPrint.quantidade !== undefined 
      ? valeToPrint.quantidade 
      : (grandTotalDiff > 0 ? grandTotalDiff : null);

    // Limit shortage items per section to ensure 1-page fit
    const maxPaToShow = hasAG ? 5 : 8;
    const paToShow = paShortages.slice(0, maxPaToShow);
    const hiddenPaCount = paShortages.length - maxPaToShow;
    const hiddenPaCost = hiddenPaCount > 0 ? paShortages.slice(maxPaToShow).reduce((s, it) => s + it.totalCost, 0) : 0;
    const hiddenPaDiff = hiddenPaCount > 0 ? paShortages.slice(maxPaToShow).reduce((s, it) => s + it.diff, 0) : 0;

    const maxAgToShow = hasPA ? 5 : 8;
    const agToShow = agShortages.slice(0, maxAgToShow);
    const hiddenAgCount = agShortages.length - maxAgToShow;
    const hiddenAgCost = hiddenAgCount > 0 ? agShortages.slice(maxAgToShow).reduce((s, it) => s + it.totalCost, 0) : 0;
    const hiddenAgDiff = hiddenAgCount > 0 ? agShortages.slice(maxAgToShow).reduce((s, it) => s + it.diff, 0) : 0;

    const paRowsHtml = paToShow.map(item => `
      <tr>
        <td style="padding: 4px 6px; font-family: monospace; font-weight: bold; color: #1e3a8a;">${item.code}</td>
        <td style="padding: 4px 6px; font-weight: 600; font-size: 9.5px;">${item.name}</td>
        <td style="padding: 4px 6px; text-align: center; font-family: monospace;">${item.expected}</td>
        <td style="padding: 4px 6px; text-align: center; font-family: monospace;">${item.found}</td>
        <td style="padding: 4px 6px; text-align: center; font-family: monospace; font-weight: bold; color: #d97706;">${item.comodato > 0 ? item.comodato : '-'}</td>
        <td style="padding: 4px 6px; text-align: center; font-family: monospace; font-weight: bold; color: #dc2626;">-${item.diff} cx</td>
        <td style="padding: 4px 6px; text-align: right; font-family: monospace; font-size: 9px;">R$ ${item.cost.toFixed(2)}</td>
        <td style="padding: 4px 6px; text-align: right; font-family: monospace; font-weight: bold; color: #0f172a;">R$ ${item.totalCost.toFixed(2)}</td>
      </tr>
    `).join('');

    const hiddenPaHtml = hiddenPaCount > 0 ? `
      <tr style="background: #f8fafc; font-style: italic; color: #64748b; font-size: 8.5px;">
        <td colspan="5" style="padding: 3px 6px;">+ ${hiddenPaCount} outros produtos acabados em falta</td>
        <td style="padding: 3px 6px; text-align: center; font-family: monospace; font-weight: bold; color: #dc2626;">-${hiddenPaDiff} cx</td>
        <td style="padding: 3px 6px; text-align: right;">---</td>
        <td style="padding: 3px 6px; text-align: right; font-family: monospace; font-weight: bold;">R$ ${hiddenPaCost.toFixed(2)}</td>
      </tr>
    ` : '';

    const agRowsHtml = agToShow.map(item => `
      <tr>
        <td style="padding: 4px 6px; font-family: monospace; font-weight: bold; color: #4338ca;">${item.code}</td>
        <td style="padding: 4px 6px; font-weight: 600; font-size: 9.5px;">${item.name}</td>
        <td style="padding: 4px 6px; text-align: center; font-family: monospace;">${item.expected}</td>
        <td style="padding: 4px 6px; text-align: center; font-family: monospace;">${item.found}</td>
        <td style="padding: 4px 6px; text-align: center; font-family: monospace; font-weight: bold; color: #d97706;">${item.comodato > 0 ? item.comodato : '-'}</td>
        <td style="padding: 4px 6px; text-align: center; font-family: monospace; font-weight: bold; color: #dc2626;">-${item.diff} un</td>
        <td style="padding: 4px 6px; text-align: right; font-family: monospace; font-size: 9px;">R$ ${item.cost.toFixed(2)}</td>
        <td style="padding: 4px 6px; text-align: right; font-family: monospace; font-weight: bold; color: #0f172a;">R$ ${item.totalCost.toFixed(2)}</td>
      </tr>
    `).join('');

    const hiddenAgHtml = hiddenAgCount > 0 ? `
      <tr style="background: #f8fafc; font-style: italic; color: #64748b; font-size: 8.5px;">
        <td colspan="5" style="padding: 3px 6px;">+ ${hiddenAgCount} outros ativos de giro em falta</td>
        <td style="padding: 3px 6px; text-align: center; font-family: monospace; font-weight: bold; color: #dc2626;">-${hiddenAgDiff} un</td>
        <td style="padding: 3px 6px; text-align: right;">---</td>
        <td style="padding: 3px 6px; text-align: right; font-family: monospace; font-weight: bold;">R$ ${hiddenAgCost.toFixed(2)}</td>
      </tr>
    ` : '';

    return `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Termo de Vale ${valeToPrint.id}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 6mm 8mm;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      width: 100%;
      height: 100%;
      background: #ffffff;
      color: #0f172a;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 10px;
      line-height: 1.35;
    }
    .print-card {
      width: 100%;
      min-height: calc(297mm - 12mm);
      height: 100%;
      padding: 2px 4px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      box-sizing: border-box;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 6px;
      margin-bottom: 6px;
    }
    .company-title {
      font-size: 17px;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: -0.01em;
      color: #0f172a;
    }
    .company-sub {
      font-size: 9.5px;
      color: #475569;
      font-family: monospace;
      text-transform: uppercase;
      margin-top: 1px;
    }
    .company-tag {
      font-size: 9px;
      font-weight: bold;
      color: #b45309;
      text-transform: uppercase;
      margin-top: 2px;
      display: block;
    }
    .badge-vale {
      background: #f1f5f9;
      border: 1.5px solid #cbd5e1;
      border-radius: 5px;
      padding: 4px 10px;
      text-align: right;
    }
    .badge-vale-label {
      font-size: 8.5px;
      color: #64748b;
      font-weight: bold;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .badge-vale-id {
      font-family: monospace;
      font-size: 15px;
      font-weight: 900;
      color: #dc2626;
      line-height: 1.1;
    }
    .badge-vale-date {
      font-size: 8.5px;
      color: #475569;
      font-family: monospace;
    }
    .title-banner {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 5px;
      text-align: center;
      padding: 6px 10px;
      margin-bottom: 6px;
    }
    .title-banner h2 {
      font-size: 12.5px;
      font-weight: 900;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      color: #0f172a;
    }
    .title-banner span {
      font-size: 9px;
      color: #64748b;
      font-weight: 600;
      display: block;
      margin-top: 1px;
    }
    .declaration {
      background: #fffbeb;
      border: 1px solid #fde68a;
      border-left: 3.5px solid #f59e0b;
      padding: 7px 10px;
      border-radius: 5px;
      font-size: 10px;
      line-height: 1.4;
      text-align: justify;
      color: #78350f;
      margin-bottom: 6px;
    }
    .declaration strong {
      color: #0f172a;
    }
    .info-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 5px;
      padding: 7px 10px;
      font-size: 10px;
      line-height: 1.45;
      margin-bottom: 6px;
    }
    .info-col-title {
      font-weight: 900;
      font-size: 9px;
      text-transform: uppercase;
      color: #475569;
      letter-spacing: 0.04em;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 2px;
      margin-bottom: 3px;
    }
    .info-grid strong {
      color: #0f172a;
    }
    .section-title {
      font-size: 9.5px;
      font-weight: 900;
      text-transform: uppercase;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 3px 6px;
      border-radius: 4px;
      margin-bottom: 3px;
      letter-spacing: 0.02em;
    }
    .section-title-pa {
      background: #eff6ff;
      color: #1e40af;
      border: 1px solid #bfdbfe;
    }
    .section-title-ag {
      background: #faf5ff;
      color: #6b21a8;
      border: 1px solid #e9d5ff;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 9.5px;
      margin-bottom: 5px;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 4px 6px;
    }
    th {
      background: #f1f5f9;
      font-weight: 800;
      text-transform: uppercase;
      font-size: 8.5px;
      color: #334155;
      letter-spacing: 0.02em;
    }
    .consolidated-box {
      background: #f8fafc;
      border: 1.5px solid #cbd5e1;
      border-radius: 6px;
      padding: 6px 10px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 6px;
    }
    .obs-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 5px;
      padding: 5px 8px;
      font-size: 9.5px;
      color: #475569;
      font-style: italic;
      margin-bottom: 5px;
    }
    .legal-notice {
      font-size: 8.5px;
      color: #64748b;
      text-align: justify;
      line-height: 1.35;
      margin-bottom: 8px;
      padding: 0 2px;
    }
    .signatures-area {
      margin-top: auto;
      padding-top: 6px;
    }
    .signatures {
      display: grid;
      grid-template-columns: repeat(${additionalColabs.length > 2 ? 4 : (additionalColabs.length > 0 ? 3 + additionalColabs.length : 3)}, 1fr);
      gap: 8px 10px;
      text-align: center;
    }
    .sig-line {
      border-top: 1.5px solid #475569;
      padding-top: 4px;
      margin-top: 24px;
    }
    .sig-name {
      font-weight: 800;
      font-size: 10px;
      color: #0f172a;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      display: block;
    }
    .sig-role {
      font-size: 8.5px;
      color: #64748b;
      text-transform: uppercase;
      font-family: monospace;
      font-weight: 600;
      display: block;
      margin-top: 1px;
    }
    .sig-cota {
      font-size: 9px;
      font-weight: 900;
      font-family: monospace;
      color: #065f46;
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      border-radius: 3px;
      padding: 1px 4px;
      display: inline-block;
      margin-top: 3px;
      letter-spacing: 0.02em;
    }
    .sig-auth {
      font-size: 8px;
      font-weight: 600;
      color: #64748b;
      background: #f1f5f9;
      border: 1px solid #e2e8f0;
      border-radius: 3px;
      padding: 1px 4px;
      display: inline-block;
      margin-top: 3px;
    }
  </style>
</head>
<body>
  <div class="print-card">
    <div>
      <!-- Header -->
      <div class="header">
        <div>
          <div class="company-title">PAU BRASIL DISTRIBUIDORA LTDA</div>
          <div class="company-sub">Logística de Retorno & Aferição Física • Unidade Guarabira/PB</div>
          <div class="company-tag">
            Documento Oficial de Termo de Responsabilidade e Desconto
          </div>
        </div>
        <div class="badge-vale">
          <div class="badge-vale-label">Vale Financeiro Nº</div>
          <div class="badge-vale-id">${valeToPrint.id}</div>
          <div class="badge-vale-date">Emissão: ${new Date(valeToPrint.dataGeracao + 'T00:00:00').toLocaleDateString('pt-BR')}</div>
        </div>
      </div>

      <!-- Title Banner -->
      <div class="title-banner">
        <h2>Autorização de Desconto em Folha de Pagamento</h2>
        <span>Fundamentação Legal: Artigo 462, § 1º da Consolidação das Leis do Trabalho (CLT)</span>
      </div>

      <!-- Main Declaration -->
      <div class="declaration">
        Eu, <strong>${valeToPrint.colaboradorName}</strong>, registrado na função de <strong>${valeToPrint.colaboradorRole}</strong>,${additionalColabsStatement} autorizo(amos) expressamente a empresa <strong>PAU BRASIL DISTRIBUIDORA LTDA</strong> a proceder com o desconto em folha de pagamento da importância líquida de <strong>R$ ${finalValeValue.toFixed(2)}</strong> (${finalValeValue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}), referente a desvios físicos de estoque, faltas de Produtos Acabados (P.A.) e/ou Ativos de Giro (A.G.) apurados no encerramento logístico do <strong>${valeToPrint.routeMap !== 'AVULSO' ? `Mapa de Carga nº ${valeToPrint.routeMap}` : 'Mapa de Carga Avulso'}</strong>.
      </div>

      <!-- Info Grid -->
      <div class="info-grid">
        <div>
          <div class="info-col-title">Informações da Rota / Transporte</div>
          <div><strong>Mapa de Carga:</strong> <span style="font-family: monospace; font-weight: bold;">${valeToPrint.routeMap}</span></div>
          <div><strong>Placa do Veículo:</strong> <span style="font-family: monospace; text-transform: uppercase; font-weight: bold;">${vehiclePlate}</span></div>
          <div><strong>Data da Viagem:</strong> ${arrivalDateFormatted}</div>
          <div><strong>Volumes Declarados:</strong> <span style="font-weight: bold;">${totalQty !== null ? `${totalQty} volumes/itens` : 'Conforme laudo'}</span></div>
        </div>
        <div>
          <div class="info-col-title">Equipe da Operação & Aferição</div>
          <div><strong>Responsável Principal:</strong> ${valeToPrint.colaboradorName} (${valeToPrint.colaboradorRole}${valeToPrint.colaboradorValor ? ` - Cota: R$ ${valeToPrint.colaboradorValor.toFixed(2)}` : ''})</div>
          ${additionalColabs.length > 0 ? `<div><strong>Co-responsáveis:</strong> ${additionalColabs.map(c => `${c.name} (${c.role}${c.valor ? ` - Cota: R$ ${c.valor.toFixed(2)}` : ''})`).join(', ')}</div>` : `<div><strong>Ajudante da Rota:</strong> ${helperName}</div>`}
          <div><strong>Conferente de Pátio:</strong> ${conferenteName}</div>
          <div><strong>Fiscal / Emissor:</strong> ${currentUser.name}</div>
        </div>
      </div>

      ${hasPA || hasAG ? `
        <!-- TABELA 1: PRODUTOS ACABADOS (P.A.) -->
        <div style="margin-bottom: 5px;">
          <div class="section-title section-title-pa">
            <span>📦 1. DEMONSTRATIVO DE PRODUTOS ACABADOS (P.A.) EM FALTA</span>
            <span>Subtotal P.A.: R$ ${paTotalCost.toFixed(2)} (-${paTotalDiff} cx)</span>
          </div>
          ${paShortages.length > 0 ? `
            <table>
              <thead>
                <tr>
                  <th style="width: 55px;">Cód.</th>
                  <th>Descrição do Produto Acabado</th>
                  <th style="width: 45px; text-align: center;">Fat.</th>
                  <th style="width: 45px; text-align: center;">Conf.</th>
                  <th style="width: 45px; text-align: center; color: #d97706;">Comod.</th>
                  <th style="width: 55px; text-align: center; color: #dc2626;">Falta</th>
                  <th style="width: 65px; text-align: right;">Custo Unit.</th>
                  <th style="width: 75px; text-align: right;">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                ${paRowsHtml}
                ${hiddenPaHtml}
                <tr style="background: #eff6ff; font-weight: bold; border-top: 1.5px solid #bfdbfe;">
                  <td colspan="5" style="text-align: right; text-transform: uppercase; font-size: 8.5px; color: #1e40af;">Subtotal Faltas Produtos Acabados (P.A.):</td>
                  <td style="text-align: center; font-family: monospace; color: #dc2626; font-weight: bold;">-${paTotalDiff} cx</td>
                  <td colspan="2" style="text-align: right; font-family: monospace; font-size: 10.5px; font-weight: 900; color: #1e3a8a;">R$ ${paTotalCost.toFixed(2)}</td>
                </tr>
              </tbody>
            </table>
          ` : `
            <div style="background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 4px; padding: 4px 8px; font-size: 8.5px; color: #64748b; font-style: italic; margin-bottom: 4px;">
              ✓ Sem registro de faltas de Produtos Acabados (P.A.) apuradas nesta aferição física.
            </div>
          `}
        </div>

        <!-- TABELA 2: ATIVOS DE GIRO (A.G.) / VASILHAMES -->
        <div style="margin-bottom: 5px;">
          <div class="section-title section-title-ag">
            <span>🔄 2. DEMONSTRATIVO DE ATIVOS DE GIRO (A.G.) / VASILHAMES EM FALTA</span>
            <span>Subtotal A.G.: R$ ${agTotalCost.toFixed(2)} (-${agTotalDiff} un)</span>
          </div>
          ${agShortages.length > 0 ? `
            <table>
              <thead>
                <tr>
                  <th style="width: 55px;">Cód.</th>
                  <th>Descrição do Vasilhame / Ativo</th>
                  <th style="width: 45px; text-align: center;">Fat.</th>
                  <th style="width: 45px; text-align: center;">Conf.</th>
                  <th style="width: 45px; text-align: center; color: #d97706;">Comod.</th>
                  <th style="width: 55px; text-align: center; color: #dc2626;">Falta</th>
                  <th style="width: 65px; text-align: right;">Custo Unit.</th>
                  <th style="width: 75px; text-align: right;">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                ${agRowsHtml}
                ${hiddenAgHtml}
                <tr style="background: #faf5ff; font-weight: bold; border-top: 1.5px solid #e9d5ff;">
                  <td colspan="5" style="text-align: right; text-transform: uppercase; font-size: 8.5px; color: #6b21a8;">Subtotal Faltas Ativos de Giro (A.G.):</td>
                  <td style="text-align: center; font-family: monospace; color: #dc2626; font-weight: bold;">-${agTotalDiff} un</td>
                  <td colspan="2" style="text-align: right; font-family: monospace; font-size: 10.5px; font-weight: 900; color: #581c87;">R$ ${agTotalCost.toFixed(2)}</td>
                </tr>
              </tbody>
            </table>
          ` : `
            <div style="background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 4px; padding: 4px 8px; font-size: 8.5px; color: #64748b; font-style: italic; margin-bottom: 4px;">
              ✓ Sem registro de faltas de Ativos de Giro / Vasilhames (A.G.) apuradas nesta aferição física.
            </div>
          `}
        </div>

        <!-- QUADRO CONSOLIDADO DO MESMO VALE -->
        <div class="consolidated-box">
          <div>
            <span style="font-size: 10px; font-weight: 900; text-transform: uppercase; color: #0f172a; display: block;">
              Total Consolidado do Vale a Descontar:
            </span>
            <div style="display: flex; gap: 8px; margin-top: 2px;">
              <span style="background: #eff6ff; color: #1e40af; border: 1px solid #bfdbfe; font-size: 8.5px; font-weight: bold; padding: 1px 5px; border-radius: 3px;">
                📦 P.A.: R$ ${paTotalCost.toFixed(2)} (-${paTotalDiff} cx)
              </span>
              <span style="background: #faf5ff; color: #6b21a8; border: 1px solid #e9d5ff; font-size: 8.5px; font-weight: bold; padding: 1px 5px; border-radius: 3px;">
                🔄 A.G.: R$ ${agTotalCost.toFixed(2)} (-${agTotalDiff} un)
              </span>
              <span style="background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; font-size: 8.5px; font-weight: bold; padding: 1px 5px; border-radius: 3px;">
                👥 Rateio: ${totalInvolvedColabs} colab.
              </span>
            </div>
          </div>
          <div style="text-align: right;">
            <span style="font-size: 8.5px; color: #64748b; text-transform: uppercase; font-weight: bold; display: block;">Valor Total Geral</span>
            <span style="font-size: 15px; font-family: monospace; font-weight: 900; color: #dc2626;">R$ ${finalValeValue.toFixed(2)}</span>
          </div>
        </div>
      ` : `
        <div style="background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 5px; padding: 8px 12px; font-size: 10px; margin-bottom: 6px;">
          <div><strong>Descrição da Falta:</strong> ${valeToPrint.descricao}</div>
          <div style="margin-top: 4px; font-weight: bold; color: #dc2626; font-size: 12px;">Valor Total Autorizado: R$ ${(Number(valeToPrint.valor) || 0).toFixed(2)}</div>
        </div>
      `}

      ${valeToPrint.observacao ? `
        <div class="obs-box">
          <strong>Observações do Emissor:</strong> ${valeToPrint.observacao}
        </div>
      ` : ''}

      <div class="legal-notice">
        O presente termo decorre de procedimento de aferição física no retorno de rota e expressa a concordância do colaborador com a reposição do prejuízo constatado, em estrita conformidade com o Artigo 462, § 1º da CLT e com as normas regulamentares internas de guarda e responsabilidade patrimonial da Pau Brasil Distribuidora Ltda.
      </div>
    </div>

    <!-- Signatures -->
    <div class="signatures-area">
      <div class="signatures">
        <div class="sig-block">
          <div class="sig-line">
            <span class="sig-name">${valeToPrint.colaboradorName}</span>
            <span class="sig-role">${valeToPrint.colaboradorRole} (Principal)</span>
            <div class="sig-cota">Valor Rateado: R$ ${principalPrintShare.toFixed(2)}</div>
          </div>
        </div>
        ${additionalColabs.map((c, i) => {
          const helperShare = c.valor !== undefined && c.valor > 0 ? c.valor : (printCalculatedShares[i + 1] ?? 0);
          return `
            <div class="sig-block">
              <div class="sig-line">
                <span class="sig-name">${c.name}</span>
                <span class="sig-role">${c.role} ${additionalColabs.length > 1 ? `(${i + 1}º Ajudante)` : ''}</span>
                <div class="sig-cota">Valor Rateado: R$ ${helperShare.toFixed(2)}</div>
              </div>
            </div>
          `;
        }).join('')}
        <div class="sig-block">
          <div class="sig-line">
            <span class="sig-name">${currentUser.name}</span>
            <span class="sig-role">Fiscal de Logística</span>
            <div class="sig-auth">Emissor / Aferição</div>
          </div>
        </div>
        <div class="sig-block">
          <div class="sig-line">
            <span class="sig-name">Elisson Minervino</span>
            <span class="sig-role">Gestor de Logística</span>
            <div class="sig-auth">Autorização Gerencial</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>
    `;
  };

  const handlePrintVale = (valeToPrint: Vale) => {
    const rawShortages = getValeAuditShortages(valeToPrint);
    const shortages = {
      associatedAudit: rawShortages?.associatedAudit,
      paShortages: rawShortages?.paShortages || [],
      agShortages: rawShortages?.agShortages || [],
      paTotalCost: rawShortages?.paTotalCost || 0,
      agTotalCost: rawShortages?.agTotalCost || 0,
      paTotalDiff: rawShortages?.paTotalDiff || 0,
      agTotalDiff: rawShortages?.agTotalDiff || 0,
      hasPA: (rawShortages?.paShortages || []).length > 0,
      hasAG: (rawShortages?.agShortages || []).length > 0
    };

    const finalValeValue = Number(valeToPrint.valor) || 0;
    const additionalColabs = valeToPrint.colaboradoresAdicionais || [];
    const totalTeamCount = 1 + additionalColabs.length;

    const equalShare = totalTeamCount > 0 ? finalValeValue / totalTeamCount : finalValeValue;
    const printCalculatedShares: number[] = (valeToPrint as any).shares && (valeToPrint as any).shares.length === totalTeamCount
      ? (valeToPrint as any).shares
      : new Array(totalTeamCount).fill(equalShare);

    const principalPrintShare = valeToPrint.colaboradorValor !== undefined && valeToPrint.colaboradorValor > 0 
      ? valeToPrint.colaboradorValor 
      : (printCalculatedShares[0] ?? finalValeValue);

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    let currentY = 15;

    // Header
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text("PAU BRASIL DISTRIBUIDORA LTDA", 14, currentY);

    doc.setFont("Helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text("Sistema de Controle Operacional e Retorno de Rota • Guarabira/PB", 14, currentY + 4.5);

    doc.setFont("Courier", "bold");
    doc.setFontSize(12);
    doc.setTextColor(220, 38, 38);
    doc.text(`VALE Nº #${valeToPrint.id}`, 196, currentY, { align: 'right' });
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Emissão: ${valeToPrint.dataGeracao ? formatDateBR(valeToPrint.dataGeracao) : ''}`, 196, currentY + 4.5, { align: 'right' });

    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.6);
    doc.line(14, currentY + 7, 196, currentY + 7);

    currentY += 13;

    // Title Banner
    doc.setFillColor(248, 250, 252);
    doc.rect(14, currentY, 182, 8, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.rect(14, currentY, 182, 8, 'S');
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text("TERMO DE AUTORIZAÇÃO DE DESCONTO EM FOLHA E AFERIÇÃO DE FALTAS", 105, currentY + 5.5, { align: 'center' });

    currentY += 12;

    // Route Info Box
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    doc.text(`Mapa de Carga: ${valeToPrint.routeMap !== 'AVULSO' ? `Mapa ${valeToPrint.routeMap}` : 'AVULSO'}`, 14, currentY);
    if (shortages.associatedAudit?.plate) {
      doc.text(`Placa do Veículo: ${shortages.associatedAudit.plate}`, 105, currentY);
    }
    doc.text(`Status: ${valeToPrint.status}`, 196, currentY, { align: 'right' });

    currentY += 6;

    // Responsibility Rateio Table Header
    doc.setFillColor(241, 245, 249);
    doc.rect(14, currentY, 182, 6, 'F');
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    doc.text("COLABORADOR RESPONSÁVEL", 16, currentY + 4.2);
    doc.text("CARGO / FUNÇÃO", 110, currentY + 4.2);
    doc.text("VALOR RATEADO", 194, currentY + 4.2, { align: 'right' });
    currentY += 6;

    // Principal
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(valeToPrint.colaboradorName || 'Colaborador', 16, currentY + 4);
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(`${valeToPrint.colaboradorRole || ''} (Principal)`, 110, currentY + 4);
    doc.setFont("Courier", "bold");
    doc.setTextColor(220, 38, 38);
    doc.text(`R$ ${principalPrintShare.toFixed(2)}`, 194, currentY + 4, { align: 'right' });
    currentY += 6;

    additionalColabs.forEach((c, i) => {
      const helperShare = c.valor !== undefined && c.valor > 0 ? c.valor : (printCalculatedShares[i + 1] ?? 0);
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);
      doc.text(`+ ${c.name || 'Ajudante'}`, 16, currentY + 4);
      doc.text(`${c.role || 'Ajudante'} (${i + 1}º Ajudante)`, 110, currentY + 4);
      doc.setFont("Courier", "bold");
      doc.setTextColor(220, 38, 38);
      doc.text(`R$ ${helperShare.toFixed(2)}`, 194, currentY + 4, { align: 'right' });
      currentY += 6;
    });

    currentY += 4;

    // PA Shortages Table if present
    if (shortages.paShortages.length > 0) {
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(30, 64, 175);
      doc.text(`📦 FALTAS DE PRODUTOS ACABADOS (P.A.) - Subtotal: R$ ${shortages.paTotalCost.toFixed(2)} (-${shortages.paTotalDiff} cx)`, 14, currentY);
      currentY += 4.5;

      shortages.paShortages.forEach(p => {
        doc.setFont("Helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(15, 23, 42);
        doc.text(`• ${p.diff || 0} cx - ${p.name || ''}`, 16, currentY);
        doc.setFont("Courier", "normal");
        doc.text(`R$ ${(p.totalCost || 0).toFixed(2)}`, 194, currentY, { align: 'right' });
        currentY += 4.2;
      });
      currentY += 2;
    }

    // AG Shortages Table if present
    if (shortages.agShortages.length > 0) {
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(107, 33, 168);
      doc.text(`🔄 FALTAS DE ATIVOS DE GIRO (A.G.) - Subtotal: R$ ${shortages.agTotalCost.toFixed(2)} (-${shortages.agTotalDiff} un)`, 14, currentY);
      currentY += 4.5;

      shortages.agShortages.forEach(a => {
        doc.setFont("Helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(15, 23, 42);
        doc.text(`• ${a.diff || 0} un - [${a.code || ''}] ${a.name || ''}`, 16, currentY);
        doc.setFont("Courier", "normal");
        doc.text(`R$ ${(a.totalCost || 0).toFixed(2)}`, 194, currentY, { align: 'right' });
        currentY += 4.2;
      });
      currentY += 2;
    }

    if (!shortages.hasPA && !shortages.hasAG && valeToPrint.descricao) {
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`Descrição da Falta: ${valeToPrint.descricao}`, 14, currentY);
      currentY += 6;
    }

    if (valeToPrint.observacao) {
      doc.setFont("Helvetica", "italic");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(`Observações: ${valeToPrint.observacao}`, 14, currentY);
      currentY += 6;
    }

    // Grand Total Bar
    doc.setFillColor(254, 242, 242);
    doc.rect(14, currentY, 182, 9, 'F');
    doc.setDrawColor(248, 113, 113);
    doc.rect(14, currentY, 182, 9, 'S');
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(185, 28, 28);
    doc.text("VALOR TOTAL AUTORIZADO DO VALE:", 18, currentY + 5.8);
    doc.setFont("Courier", "bold");
    doc.setFontSize(11);
    doc.text(`R$ ${finalValeValue.toFixed(2)}`, 192, currentY + 5.8, { align: 'right' });

    currentY += 15;

    // Legal Statement
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    const legalText = "O presente termo decorre de procedimento de aferição física no retorno de rota e expressa a concordância do colaborador com a reposição do prejuízo constatado, em estrita conformidade com o Artigo 462, § 1º da CLT e com as normas regulamentares internas de guarda e responsabilidade patrimonial da Pau Brasil Distribuidora Ltda.";
    const splitLegal = doc.splitTextToSize(legalText, 182);
    doc.text(splitLegal, 14, currentY);

    currentY += splitLegal.length * 3.5 + 15;

    // Signatures
    const s1X = 20;
    const s2X = 115;
    
    // Principal signature
    doc.setDrawColor(71, 85, 105);
    doc.line(s1X, currentY, s1X + 70, currentY);
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(valeToPrint.colaboradorName || 'Colaborador', s1X + 35, currentY + 4, { align: 'center' });
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(`${valeToPrint.colaboradorRole || ''} (Principal) - R$ ${principalPrintShare.toFixed(2)}`, s1X + 35, currentY + 7.5, { align: 'center' });

    // Additional signatures or Fiscal
    if (additionalColabs.length > 0) {
      const firstHelp = additionalColabs[0];
      const hShare = firstHelp.valor !== undefined && firstHelp.valor > 0 ? firstHelp.valor : (printCalculatedShares[1] ?? 0);
      doc.line(s2X, currentY, s2X + 70, currentY);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(firstHelp.name || 'Ajudante', s2X + 35, currentY + 4, { align: 'center' });
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(`${firstHelp.role || ''} (Ajudante) - R$ ${hShare.toFixed(2)}`, s2X + 35, currentY + 7.5, { align: 'center' });

      currentY += 18;

      doc.line(s1X, currentY, s1X + 70, currentY);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(currentUser.name || 'Fiscal', s1X + 35, currentY + 4, { align: 'center' });
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text("Fiscal de Logística (Emissor)", s1X + 35, currentY + 7.5, { align: 'center' });

      doc.line(s2X, currentY, s2X + 70, currentY);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text("Elisson Minervino", s2X + 35, currentY + 4, { align: 'center' });
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text("Gestão de Logística (Autorização)", s2X + 35, currentY + 7.5, { align: 'center' });
    } else {
      doc.line(s2X, currentY, s2X + 70, currentY);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(currentUser.name || 'Fiscal', s2X + 35, currentY + 4, { align: 'center' });
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text("Fiscal de Logística (Emissor)", s2X + 35, currentY + 7.5, { align: 'center' });
    }

    doc.save(`vale_desconto_${valeToPrint.id}_${(valeToPrint.colaboradorName || 'vale').replace(/\s+/g, '_')}.pdf`);
  };

  // Memoized filtered vales based on text search, category, and date filtering (specific day or range)
  const filteredVales = React.useMemo(() => {
    return vales.filter(v => {
      // 0. Exclude dummy seed or corrupted entries (removes circled unneeded rows)
      if (!v || !v.id) return false;
      if (v.id === 'vale_seed' || v.id.includes('seed')) return false;
      if (!v.routeMap || v.routeMap === 'undefined' || v.routeMap === 'null') return false;
      const numVal = Number(v.valor) || 0;
      if (numVal <= 0 && (!v.routeMap || v.routeMap === '')) return false;

      // 1. Text search
      if (valeSearchTerm.trim()) {
        const q = valeSearchTerm.trim().toLowerCase();
        const matchName = (v.colaboradorName || '').toLowerCase().includes(q);
        const matchMap = (v.routeMap || '').toLowerCase().includes(q);
        const matchDesc = (v.descricao || '').toLowerCase().includes(q);
        const matchId = (v.id || '').toLowerCase().includes(q);
        if (!matchName && !matchMap && !matchDesc && !matchId) return false;
      }

      // 2. Category filter
      if (valeFilterCategory !== 'todos') {
        const shortages = getValeAuditShortages(v);
        if (valeFilterCategory === 'pa' && (!shortages.hasPA || shortages.hasAG)) return false;
        if (valeFilterCategory === 'ag' && (!shortages.hasAG || shortages.hasPA)) return false;
        if (valeFilterCategory === 'ambos' && (!shortages.hasPA || !shortages.hasAG)) return false;
        if (valeFilterCategory === 'pendente' && v.status !== 'PENDENTE_ASSINATURA') return false;
      }

      // 3. Date filtering (Dia específico ou Entre datas)
      const vDate = normalizeToYYYYMMDD(v.dataGeracao);
      if (valesFilterDate) {
        if (vDate !== valesFilterDate) return false;
      } else {
        if (valesFilterStartDate && vDate && vDate < valesFilterStartDate) return false;
        if (valesFilterEndDate && vDate && vDate > valesFilterEndDate) return false;
      }

      return true;
    });
  }, [vales, valeSearchTerm, valeFilterCategory, valesFilterDate, valesFilterStartDate, valesFilterEndDate]);

  // Generate and export official PDF report of vales with PA/AG segregation, shortened IDs, vehicle shortage metrics, and zero-overlap layout
  const exportValesSummaryPDF = (customValesList?: Vale[], reportScope: 'TODOS' | 'PA' | 'AG' = 'TODOS') => {
    const rawList = customValesList || filteredVales;
    
    // 1. Strict sanitation: filter out any seed/dummy or undefined map rows (User circled item)
    const validRawList = (rawList || []).filter(v => {
      if (!v || !v.id) return false;
      if (v.id === 'vale_seed' || v.id.includes('seed')) return false;
      if (!v.routeMap || v.routeMap === 'undefined' || v.routeMap === 'null') return false;
      const numVal = Number(v.valor) || 0;
      if (numVal <= 0 && (!v.routeMap || v.routeMap === '')) return false;
      return true;
    });

    if (validRawList.length === 0) {
      alert('Nenhum vale emitido válido encontrado para o período/filtro selecionado.');
      return;
    }

    let periodoLabel = 'Todas as Datas Registradas';
    if (valesFilterDate) {
      periodoLabel = `Data Específica: ${formatDateBR(valesFilterDate)}`;
    } else if (valesFilterStartDate && valesFilterEndDate) {
      periodoLabel = `Período: ${formatDateBR(valesFilterStartDate)} até ${formatDateBR(valesFilterEndDate)}`;
    } else if (valesFilterStartDate) {
      periodoLabel = `A partir de: ${formatDateBR(valesFilterStartDate)}`;
    } else if (valesFilterEndDate) {
      periodoLabel = `Até: ${formatDateBR(valesFilterEndDate)}`;
    }

    // 2. Deduplicate repeated vales for the same map and date
    const uniqueValesMap = new Map<string, typeof validRawList[0]>();
    validRawList.forEach(v => {
      const cleanMap = v.routeMap ? normalizeMapCode(v.routeMap).toUpperCase() : '';
      const vDate = v.dataGeracao || '';
      const key = (cleanMap && cleanMap !== 'AVULSO' && vDate) ? `${cleanMap}_${vDate}` : v.id;
      const existing = uniqueValesMap.get(key);
      if (!existing || (Number(v.valor) || 0) > (Number(existing.valor) || 0)) {
        uniqueValesMap.set(key, v);
      }
    });

    const uniqueList = Array.from(uniqueValesMap.values());

    // 3. Enrich with audit shortages and driver name reconciliation
    let enrichedVales = uniqueList.map(v => {
      const shortages = getValeAuditShortages(v);
      const paShortages = shortages?.paShortages || [];
      const agShortages = shortages?.agShortages || [];
      const paSurpluses = shortages?.paSurpluses || [];
      const agSurpluses = shortages?.agSurpluses || [];
      const paTotalCost = shortages?.paTotalCost || 0;
      const agTotalCost = shortages?.agTotalCost || 0;
      const paTotalDiff = shortages?.paTotalDiff || 0;
      const agTotalDiff = shortages?.agTotalDiff || 0;
      const paSurplusCost = shortages?.paSurplusCost || 0;
      const agSurplusCost = shortages?.agSurplusCost || 0;
      const paSurplusDiff = shortages?.paSurplusDiff || 0;
      const agSurplusDiff = shortages?.agSurplusDiff || 0;

      // Reconcile driver name if numeric
      let resolvedDriverName = v.colaboradorName || '';
      if (!resolvedDriverName || /^\d+$/.test(resolvedDriverName.trim())) {
        const foundDriver = drivers.find(d => d.id === v.colaboradorId || d.id === resolvedDriverName.trim());
        if (foundDriver && foundDriver.name) {
          resolvedDriverName = foundDriver.name;
        } else {
          const cleanMap = v.routeMap ? normalizeMapCode(v.routeMap).toUpperCase() : '';
          const foundRoute = (importedRoutes || []).find(r => cleanMap && normalizeMapCode(r.routeMap).toUpperCase() === cleanMap);
          if (foundRoute && foundRoute.driverName && !/^\d+$/.test(foundRoute.driverName.trim())) {
            resolvedDriverName = foundRoute.driverName;
          }
        }
      }

      return {
        vale: {
          ...v,
          colaboradorName: resolvedDriverName || v.colaboradorName || 'Motorista'
        },
        shortages: {
          associatedAudit: shortages?.associatedAudit,
          paShortages,
          agShortages,
          paSurpluses,
          agSurpluses,
          paTotalCost,
          agTotalCost,
          paTotalDiff,
          agTotalDiff,
          paSurplusCost,
          agSurplusCost,
          paSurplusDiff,
          agSurplusDiff,
          hasPA: paShortages.length > 0 || paTotalCost > 0 || paTotalDiff > 0,
          hasAG: agShortages.length > 0 || agTotalCost > 0 || agTotalDiff > 0,
          hasSobras: paSurpluses.length > 0 || agSurpluses.length > 0
        }
      };
    });

    // 4. Segregate by Scope (PA only or AG only) if requested
    if (reportScope === 'PA') {
      enrichedVales = enrichedVales.filter(item => item.shortages.hasPA || item.shortages.paTotalDiff > 0 || item.shortages.paTotalCost > 0);
      if (enrichedVales.length === 0) {
        alert('Nenhum vale emitido com falta de Produtos Acabados (P.A.) no período selecionado.');
        return;
      }
    } else if (reportScope === 'AG') {
      enrichedVales = enrichedVales.filter(item => item.shortages.hasAG || item.shortages.agTotalDiff > 0 || item.shortages.agTotalCost > 0);
      if (enrichedVales.length === 0) {
        alert('Nenhum vale emitido com falta de Ativos de Giro (A.G.) no período selecionado.');
        return;
      }
    }

    // Sort by Date descending, then by Map
    enrichedVales.sort((a, b) => {
      const dateA = a.vale.dataGeracao || '';
      const dateB = b.vale.dataGeracao || '';
      if (dateA !== dateB) return dateB.localeCompare(dateA);
      const mapA = a.vale.routeMap || '';
      const mapB = b.vale.routeMap || '';
      return mapA.localeCompare(mapB);
    });

    // Calculate aggregated metrics
    let totalGeralDescontos = 0;
    let totalGeralPA = 0;
    let totalGeralAG = 0;
    let totalQtdPA = 0;
    let totalQtdAG = 0;
    let totalSobrasPA = 0;
    let totalSobrasAG = 0;
    let totalSobrasCost = 0;
    let pendentesCount = 0;
    let assinadosCount = 0;
    let compensadosCount = 0;

    enrichedVales.forEach(item => {
      const valNum = Number(item.vale.valor) || 0;
      totalGeralDescontos += valNum;
      totalGeralPA += item.shortages.paTotalCost;
      totalGeralAG += item.shortages.agTotalCost;
      totalQtdPA += item.shortages.paTotalDiff;
      totalQtdAG += item.shortages.agTotalDiff;
      totalSobrasPA += item.shortages.paSurplusDiff;
      totalSobrasAG += item.shortages.agSurplusDiff;
      totalSobrasCost += (item.shortages.paSurplusCost + item.shortages.agSurplusCost);

      if (item.vale.status === 'PENDENTE_ASSINATURA') pendentesCount++;
      else if (item.vale.status === 'ASSINADO') assinadosCount++;
      else if (item.vale.status === 'COMPENSADO') compensadosCount++;
    });

    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    let currentY = 12;
    let pageNum = 1;

    const reportTitle = reportScope === 'PA'
      ? `RELATÓRIO DE CONFERÊNCIA POR MAPA • FALTAS & SOBRAS DE PRODUTOS ACABADOS (P.A.)`
      : reportScope === 'AG'
      ? `RELATÓRIO DE CONFERÊNCIA POR MAPA • FALTAS & SOBRAS DE ATIVOS DE GIRO (A.G.)`
      : `RELATÓRIO ANALÍTICO POR MAPA • CONFERÊNCIA DE FALTAS & SOBRAS (P.A. & A.G.)`;

    const drawHeader = (pageNumber: number) => {
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text("PAU BRASIL DISTRIBUIDORA LTDA", 10, currentY);

      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text("Gestão Logística de Retorno • Unidade Guarabira/PB • CD 04", 10, currentY + 4);

      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8.5);
      if (reportScope === 'PA') doc.setTextColor(30, 64, 175);
      else if (reportScope === 'AG') doc.setTextColor(107, 33, 168);
      else doc.setTextColor(180, 83, 9);
      doc.text(`${reportTitle} • ${periodoLabel.toUpperCase()}`, 10, currentY + 9);

      // Right header box
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      const nowFormatted = new Date().toLocaleString('pt-BR');
      doc.text(`Emissão: ${nowFormatted} | Pág. ${pageNumber}`, 287, currentY, { align: 'right' });
      doc.text(`Operador: ${currentUser.name || 'Fiscal'}`, 287, currentY + 4, { align: 'right' });

      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.6);
      doc.line(10, currentY + 11, 287, currentY + 11);

      currentY += 15;
    };

    drawHeader(1);

    // KPI Cards row (Page 1)
    // Card 1: Mapas com Desvio
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(10, currentY, 52, 14, 1.5, 1.5, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(10, currentY, 52, 14, 1.5, 1.5, 'S');
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("MAPAS COM DESVIO", 13, currentY + 4);
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(`${enrichedVales.length} mapas auditados`, 13, currentY + 10);

    // Card 2: Total Descontos R$
    doc.setFillColor(254, 242, 242);
    doc.roundedRect(66, currentY, 52, 14, 1.5, 1.5, 'F');
    doc.setDrawColor(248, 113, 113);
    doc.roundedRect(66, currentY, 52, 14, 1.5, 1.5, 'S');
    doc.setFontSize(7);
    doc.setTextColor(185, 28, 28);
    doc.text("TOTAL DESCONTOS (R$)", 69, currentY + 4);
    doc.setFontSize(10);
    const displayTotalR = reportScope === 'PA' ? totalGeralPA : reportScope === 'AG' ? totalGeralAG : totalGeralDescontos;
    doc.text(`R$ ${displayTotalR.toFixed(2)}`, 69, currentY + 10);

    // Card 3: PA
    doc.setFillColor(239, 246, 255);
    doc.roundedRect(122, currentY, 52, 14, 1.5, 1.5, 'F');
    doc.setDrawColor(147, 197, 253);
    doc.roundedRect(122, currentY, 52, 14, 1.5, 1.5, 'S');
    doc.setFontSize(7);
    doc.setTextColor(30, 64, 175);
    doc.text("FALTAS VEÍCULOS P.A.", 125, currentY + 4);
    doc.setFontSize(9);
    doc.text(`-${totalQtdPA} cx (R$ ${totalGeralPA.toFixed(2)})`, 125, currentY + 10);

    // Card 4: AG
    doc.setFillColor(250, 245, 255);
    doc.roundedRect(178, currentY, 52, 14, 1.5, 1.5, 'F');
    doc.setDrawColor(216, 180, 254);
    doc.roundedRect(178, currentY, 52, 14, 1.5, 1.5, 'S');
    doc.setFontSize(7);
    doc.setTextColor(107, 33, 168);
    doc.text("FALTAS VEÍCULOS A.G.", 181, currentY + 4);
    doc.setFontSize(9);
    doc.text(`-${totalQtdAG} un (R$ ${totalGeralAG.toFixed(2)})`, 181, currentY + 10);

    // Card 5: Sobras no Veículo
    doc.setFillColor(240, 253, 244);
    doc.roundedRect(234, currentY, 53, 14, 1.5, 1.5, 'F');
    doc.setDrawColor(134, 239, 172);
    doc.roundedRect(234, currentY, 53, 14, 1.5, 1.5, 'S');
    doc.setFontSize(7);
    doc.setTextColor(21, 128, 61);
    doc.text("SOBRAS NO MESMO VEÍCULO", 237, currentY + 4);
    doc.setFontSize(8.5);
    doc.text(`+${totalSobrasPA} cx PA | +${totalSobrasAG} un AG`, 237, currentY + 10);

    currentY += 17;

    // Visual Charts Section
    const totalShortageCost = (totalGeralPA + totalGeralAG) || 1;
    const paPct = ((totalGeralPA / totalShortageCost) * 100);
    const agPct = ((totalGeralAG / totalShortageCost) * 100);

    // Chart Box 1: PA vs AG Distribution
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(10, currentY, 135, 16, 1.5, 1.5, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(10, currentY, 135, 16, 1.5, 1.5, 'S');

    doc.setFont("Helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(30, 41, 59);
    doc.text("PROPORÇÃO FINANCEIRA DO DESVIO (P.A. vs A.G.)", 14, currentY + 3.8);

    const barX = 14;
    const barY = currentY + 5.5;
    const barW = 127;
    const barH = 4.2;

    doc.setFillColor(226, 232, 240);
    doc.roundedRect(barX, barY, barW, barH, 1, 1, 'F');

    const paBarW = (barW * paPct) / 100;
    if (paBarW > 0) {
      doc.setFillColor(37, 99, 235);
      doc.roundedRect(barX, barY, paBarW, barH, 1, 1, 'F');
    }
    const agBarW = (barW * agPct) / 100;
    if (agBarW > 0) {
      doc.setFillColor(124, 58, 237);
      doc.roundedRect(barX + paBarW, barY, agBarW, barH, 1, 1, 'F');
    }

    doc.setFontSize(6.5);
    doc.setFillColor(37, 99, 235);
    doc.rect(14, currentY + 11.5, 2.5, 2.5, 'F');
    doc.setFont("Helvetica", "bold");
    doc.setTextColor(30, 64, 175);
    doc.text(`P.A.: R$ ${totalGeralPA.toFixed(2)} (${paPct.toFixed(1)}%)`, 18, currentY + 13.5);

    doc.setFillColor(124, 58, 237);
    doc.rect(75, currentY + 11.5, 2.5, 2.5, 'F');
    doc.setTextColor(107, 33, 168);
    doc.text(`A.G.: R$ ${totalGeralAG.toFixed(2)} (${agPct.toFixed(1)}%)`, 79, currentY + 13.5);

    // Chart Box 2: Progress of Signatures
    const totalValesCount = enrichedVales.length || 1;
    const conclCount = assinadosCount + compensadosCount;
    const conclPct = (conclCount / totalValesCount) * 100;
    const pendPct = (pendentesCount / totalValesCount) * 100;

    doc.setFillColor(248, 250, 252);
    doc.roundedRect(150, currentY, 137, 16, 1.5, 1.5, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(150, currentY, 137, 16, 1.5, 1.5, 'S');

    doc.setFont("Helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(30, 41, 59);
    doc.text("PROGRESSO DE CONCILIAÇÃO & ASSINATURAS", 154, currentY + 3.8);

    const sBarX = 154;
    const sBarY = currentY + 5.5;
    const sBarW = 129;

    doc.setFillColor(226, 232, 240);
    doc.roundedRect(sBarX, sBarY, sBarW, barH, 1, 1, 'F');

    const cW = (sBarW * conclPct) / 100;
    if (cW > 0) {
      doc.setFillColor(16, 185, 129);
      doc.roundedRect(sBarX, sBarY, cW, barH, 1, 1, 'F');
    }
    const pW = (sBarW * pendPct) / 100;
    if (pW > 0) {
      doc.setFillColor(245, 158, 11);
      doc.roundedRect(sBarX + cW, sBarY, pW, barH, 1, 1, 'F');
    }

    doc.setFontSize(6.5);
    doc.setFillColor(16, 185, 129);
    doc.rect(154, currentY + 11.5, 2.5, 2.5, 'F');
    doc.setTextColor(5, 150, 105);
    doc.text(`Finalizados: ${conclCount} (${conclPct.toFixed(0)}%)`, 158, currentY + 13.5);

    doc.setFillColor(245, 158, 11);
    doc.rect(205, currentY + 11.5, 2.5, 2.5, 'F');
    doc.setTextColor(180, 83, 9);
    doc.text(`Pendentes: ${pendentesCount} (${pendPct.toFixed(0)}%)`, 209, currentY + 13.5);

    currentY += 20;

    // Helper to draw Faltas Table Header for any map or after a page break
    const drawFaltasTableHeader = () => {
      doc.setFillColor(241, 245, 249);
      doc.rect(10, currentY, 277, 6, 'F');
      doc.setDrawColor(203, 213, 225);
      doc.line(10, currentY, 287, currentY);
      doc.line(10, currentY + 6, 287, currentY + 6);

      doc.setFont("Helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(51, 65, 85);

      doc.text("CÓDIGO", 12, currentY + 4.2);
      doc.text("DESCRIÇÃO DO PRODUTO / ATIVO COM FALTA", 34, currentY + 4.2);
      doc.text("QTD FISCAL", 174, currentY + 4.2, { align: 'right' });
      doc.text("QTD FÍSICA", 198, currentY + 4.2, { align: 'right' });
      doc.text("DIFERENÇA (FALTA)", 230, currentY + 4.2, { align: 'right' });
      doc.text("VALOR TOTAL (R$)", 284, currentY + 4.2, { align: 'right' });

      currentY += 6;
    };

    // Helper to draw Sobras Table Header
    const drawSobrasTableHeader = () => {
      doc.setFillColor(240, 253, 244);
      doc.rect(10, currentY, 277, 6, 'F');
      doc.setDrawColor(187, 247, 208);
      doc.line(10, currentY, 287, currentY);
      doc.line(10, currentY + 6, 287, currentY + 6);

      doc.setFont("Helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(21, 128, 61);

      doc.text("CÓDIGO", 12, currentY + 4.2);
      doc.text("DESCRIÇÃO DO ITEM SOBRANTE (NO MESMO VEÍCULO)", 34, currentY + 4.2);
      doc.text("QTD FISCAL", 174, currentY + 4.2, { align: 'right' });
      doc.text("QTD FÍSICA", 198, currentY + 4.2, { align: 'right' });
      doc.text("DIFERENÇA (SOBRA)", 230, currentY + 4.2, { align: 'right' });
      doc.text("VALOR ESTIMADO (R$)", 284, currentY + 4.2, { align: 'right' });

      currentY += 6;
    };

    // RENDER MAP BY MAP - ZERO HIDDEN ROWS, SEPARATED AND SYSTEMATIC
    enrichedVales.forEach((item, mapIdx) => {
      const { vale: v, shortages } = item;
      const cleanMap = v.routeMap ? normalizeMapCode(v.routeMap).toUpperCase() : 'AVULSO';
      const plate = shortages?.associatedAudit?.plate || 'Não informada';
      const dateFormatted = v.dataGeracao ? formatDateBR(v.dataGeracao) : 'Data Não Informada';
      const cleanIdStr = v.id.toString().replace(/^val_/, '');
      const shortHash = cleanIdStr.length > 5 ? cleanIdStr.slice(-5) : cleanIdStr;
      const valeCode = `V-${String(mapIdx + 1).padStart(2, '0')}`;
      const st = v.status === 'COMPENSADO' ? 'COMPENSADO' : v.status === 'ASSINADO' ? 'ASSINADO' : 'PENDENTE';

      // Shortages list for this map
      const faltasList = reportScope === 'PA'
        ? shortages.paShortages
        : reportScope === 'AG'
        ? shortages.agShortages
        : [...shortages.paShortages, ...shortages.agShortages];

      // Surpluses (sobras) list for this map
      const sobrasList = reportScope === 'PA'
        ? shortages.paSurpluses
        : reportScope === 'AG'
        ? shortages.agSurpluses
        : [...shortages.paSurpluses, ...shortages.agSurpluses];

      // Estimate height needed for map header + table header + at least 1 row
      const estimatedMapBlockHeight = 24 + (faltasList.length * 5.2);
      if (currentY + Math.min(estimatedMapBlockHeight, 35) > 190) {
        doc.addPage();
        currentY = 12;
        pageNum++;
        drawHeader(pageNum);
      }

      // Map Section Container Header Card
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(10, currentY, 277, 8.5, 1, 1, 'F');
      doc.setDrawColor(148, 163, 184);
      doc.roundedRect(10, currentY, 277, 8.5, 1, 1, 'S');

      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(`MAPA: ${cleanMap}   |   PLACA: ${plate}   |   DATA: ${dateFormatted}   |   MOTORISTA: ${v.colaboradorName.toUpperCase()}`, 13, currentY + 4);

      // Rateio info & Vale Code on right
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(6.8);
      doc.setTextColor(71, 85, 105);
      const helperListStr = (v.colaboradoresAdicionais || []).map(c => `+ ${c.name} (R$ ${(c.valor ?? 0).toFixed(2)})`).join(' ');
      const rateioStr = `Vale: ${valeCode} (#${shortHash})   |   Status: ${st}   |   Rateio: ${v.colaboradorRole || 'Motorista'} (R$ ${(v.colaboradorValor || Number(v.valor) || 0).toFixed(2)}) ${helperListStr}`;
      doc.text(rateioStr, 13, currentY + 7.2);

      currentY += 9.5;

      // Table 1: FALTAS CONFERIDAS
      doc.setFillColor(254, 242, 242);
      doc.rect(10, currentY, 277, 4.8, 'F');
      doc.setTextColor(185, 28, 28);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(7);
      doc.text(`FALTAS CONFERIDAS NO VEÍCULO (DESCONTO DE VALE EMITIDO):`, 12, currentY + 3.4);
      currentY += 4.8;

      drawFaltasTableHeader();

      let mapFaltasDiff = 0;
      let mapFaltasCost = 0;

      if (faltasList.length > 0) {
        faltasList.forEach(p => {
          mapFaltasDiff += p.diff;
          mapFaltasCost += p.totalCost;

          if (currentY + 5.5 > 190) {
            doc.addPage();
            currentY = 12;
            pageNum++;
            drawHeader(pageNum);
            drawFaltasTableHeader();
          }

          doc.setFont("Courier", "bold");
          doc.setFontSize(7);
          doc.setTextColor(15, 23, 42);
          doc.text(String(p.code), 12, currentY + 3.8);

          doc.setFont("Helvetica", "normal");
          doc.setFontSize(7);
          doc.setTextColor(30, 41, 59);
          const pNameClamped = p.name.length > 68 ? p.name.substring(0, 68) + '...' : p.name;
          doc.text(pNameClamped, 34, currentY + 3.8);

          doc.text(`${p.expected} ${p.unit}`, 174, currentY + 3.8, { align: 'right' });
          doc.text(`${p.found} ${p.unit}`, 198, currentY + 3.8, { align: 'right' });

          doc.setFont("Helvetica", "bold");
          doc.setTextColor(220, 38, 38);
          doc.text(`-${p.diff} ${p.unit}`, 230, currentY + 3.8, { align: 'right' });

          doc.setFont("Courier", "bold");
          doc.setTextColor(185, 28, 28);
          doc.setFontSize(7.5);
          doc.text(`R$ ${(p.totalCost).toFixed(2)}`, 284, currentY + 3.8, { align: 'right' });

          doc.setDrawColor(241, 245, 249);
          doc.line(10, currentY + 5.2, 287, currentY + 5.2);
          currentY += 5.2;
        });

        // Subtotal Faltas Row
        doc.setFillColor(248, 250, 252);
        doc.rect(10, currentY, 277, 5.5, 'F');
        doc.setDrawColor(226, 232, 240);
        doc.line(10, currentY + 5.5, 287, currentY + 5.5);

        doc.setFont("Helvetica", "bold");
        doc.setFontSize(7);
        doc.setTextColor(15, 23, 42);
        doc.text(`SUBTOTAL FALTAS MAPA ${cleanMap}:`, 12, currentY + 3.8);

        doc.setTextColor(220, 38, 38);
        doc.text(`-${mapFaltasDiff} vol.`, 230, currentY + 3.8, { align: 'right' });

        doc.setFont("Courier", "bold");
        doc.setFontSize(8);
        doc.text(`R$ ${mapFaltasCost.toFixed(2)}`, 284, currentY + 3.8, { align: 'right' });
        currentY += 6.5;
      } else {
        doc.setFont("Helvetica", "italic");
        doc.setFontSize(7);
        doc.setTextColor(148, 163, 184);
        doc.text("Nenhuma falta registrada nesta conferência física.", 12, currentY + 4);
        currentY += 6;
      }

      // Table 2: SOBRAS NO MESMO VEÍCULO
      if (sobrasList.length > 0) {
        if (currentY + 18 > 190) {
          doc.addPage();
          currentY = 12;
          pageNum++;
          drawHeader(pageNum);
        }

        doc.setFillColor(236, 253, 245);
        doc.rect(10, currentY, 277, 4.8, 'F');
        doc.setTextColor(6, 95, 70);
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(7);
        doc.text(`⚠ SOBRAS IDENTIFICADAS NESTE MESMO VEÍCULO (ANÁLISE DE TROCA / INVERSÃO FISCAL):`, 12, currentY + 3.4);
        currentY += 4.8;

        drawSobrasTableHeader();

        let mapSobrasDiff = 0;
        let mapSobrasCost = 0;

        sobrasList.forEach(s => {
          mapSobrasDiff += s.diff;
          mapSobrasCost += s.totalCost;

          if (currentY + 5.5 > 190) {
            doc.addPage();
            currentY = 12;
            pageNum++;
            drawHeader(pageNum);
            drawSobrasTableHeader();
          }

          doc.setFont("Courier", "bold");
          doc.setFontSize(7);
          doc.setTextColor(15, 23, 42);
          doc.text(String(s.code), 12, currentY + 3.8);

          doc.setFont("Helvetica", "normal");
          doc.setFontSize(7);
          doc.setTextColor(30, 41, 59);
          const sNameClamped = s.name.length > 68 ? s.name.substring(0, 68) + '...' : s.name;
          doc.text(sNameClamped, 34, currentY + 3.8);

          doc.text(`${s.expected} ${s.unit}`, 174, currentY + 3.8, { align: 'right' });
          doc.text(`${s.found} ${s.unit}`, 198, currentY + 3.8, { align: 'right' });

          doc.setFont("Helvetica", "bold");
          doc.setTextColor(5, 150, 105);
          doc.text(`+${s.diff} ${s.unit}`, 230, currentY + 3.8, { align: 'right' });

          doc.setFont("Courier", "bold");
          doc.setTextColor(4, 120, 87);
          doc.setFontSize(7.5);
          doc.text(`R$ ${(s.totalCost).toFixed(2)}`, 284, currentY + 3.8, { align: 'right' });

          doc.setDrawColor(241, 245, 249);
          doc.line(10, currentY + 5.2, 287, currentY + 5.2);
          currentY += 5.2;
        });

        // Subtotal Sobras Row
        doc.setFillColor(240, 253, 244);
        doc.rect(10, currentY, 277, 5.5, 'F');
        doc.setDrawColor(187, 247, 208);
        doc.line(10, currentY + 5.5, 287, currentY + 5.5);

        doc.setFont("Helvetica", "bold");
        doc.setFontSize(7);
        doc.setTextColor(6, 95, 70);
        doc.text(`TOTAL SOBRAS MAPA ${cleanMap}:`, 12, currentY + 3.8);

        doc.text(`+${mapSobrasDiff} vol.`, 230, currentY + 3.8, { align: 'right' });

        doc.setFont("Courier", "bold");
        doc.setFontSize(8);
        doc.text(`R$ ${mapSobrasCost.toFixed(2)}`, 284, currentY + 3.8, { align: 'right' });
        currentY += 7.5;
      } else {
        // No surplus on this vehicle - explicit informative line
        doc.setFillColor(248, 250, 252);
        doc.roundedRect(10, currentY, 277, 4.8, 1, 1, 'F');
        doc.setFont("Helvetica", "italic");
        doc.setFontSize(6.5);
        doc.setTextColor(100, 116, 139);
        doc.text(`✓ Sobras no Veículo: Nenhuma sobra física registrada na conferência deste veículo.`, 13, currentY + 3.4);
        currentY += 6.5;
      }

      currentY += 3.5;
    });

    // Grand Totals Summary Row across all maps
    if (currentY + 12 > 185) {
      doc.addPage();
      currentY = 12;
      pageNum++;
      drawHeader(pageNum);
    }

    doc.setFillColor(241, 245, 249);
    doc.rect(10, currentY, 277, 8, 'F');
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.5);
    doc.rect(10, currentY, 277, 8, 'S');

    doc.setFont("Helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(`TOTAIS GERAIS CONSOLIDADOS (${enrichedVales.length} MAPAS AUDITADOS):`, 12, currentY + 5.2);

    if (reportScope === 'TODOS' || reportScope === 'PA') {
      doc.setFont("Courier", "bold");
      doc.setTextColor(30, 64, 175);
      doc.text(`PA: R$ ${totalGeralPA.toFixed(2)} (-${totalQtdPA} cx)`, 110, currentY + 5.2);
    }

    if (reportScope === 'TODOS' || reportScope === 'AG') {
      doc.setFont("Courier", "bold");
      doc.setTextColor(107, 33, 168);
      doc.text(`AG: R$ ${totalGeralAG.toFixed(2)} (-${totalQtdAG} un)`, 165, currentY + 5.2);
    }

    doc.setFont("Courier", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(220, 38, 38);
    const finalGrandTotal = reportScope === 'PA' ? totalGeralPA : reportScope === 'AG' ? totalGeralAG : totalGeralDescontos;
    doc.text(`R$ ${finalGrandTotal.toFixed(2)}`, 284, currentY + 5.2, { align: 'right' });

    currentY += 14;

    // Signatures Section
    if (currentY + 25 > 195) {
      doc.addPage();
      currentY = 15;
    }

    const sigY = currentY + 12;

    // Sig 1
    doc.setDrawColor(71, 85, 105);
    doc.line(20, sigY, 90, sigY);
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(currentUser.name || 'Fiscal', 55, sigY + 4, { align: 'center' });
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("Fiscal de Logística (Emissão / Aferição)", 55, sigY + 7.5, { align: 'center' });

    // Sig 2
    doc.line(113, sigY, 183, sigY);
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text("Elisson Minervino", 148, sigY + 4, { align: 'center' });
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("Gestão de Logística (Aprovação)", 148, sigY + 7.5, { align: 'center' });

    // Sig 3
    doc.line(206, sigY, 276, sigY);
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text("Departamento Pessoal / RH", 241, sigY + 4, { align: 'center' });
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("Lançamento & Desconto em Folha", 241, sigY + 7.5, { align: 'center' });

    // Trigger direct file download with clear file names
    const dateStr = valesFilterDate || new Date().toISOString().slice(0, 10);
    const fileName = reportScope === 'PA' 
      ? `relatorio_vales_PA_${dateStr}.pdf` 
      : reportScope === 'AG'
      ? `relatorio_vales_AG_${dateStr}.pdf`
      : `relatorio_geral_vales_pa_ag_${dateStr}.pdf`;

    doc.save(fileName);
  };

  // Vale Map mode: 'lista' (from maps with shortage) or 'manual' (type any map number)
  const [valeMapMode, setValeMapMode] = useState<'lista' | 'manual'>('lista');
  const [valeAssociatedInfo, setValeAssociatedInfo] = useState<{
    found: boolean;
    hasShortage: boolean;
    map: string;
    auditId?: string;
    driverName?: string;
    driverId?: string;
    plate?: string;
    totalValue?: number;
    paTotal?: number;
    agTotal?: number;
    description?: string;
    alreadyHasVale?: boolean;
    items?: Array<{ name: string; qty: number; unitCost: number; totalCost: number; isAsset: boolean }>;
    paItems?: Array<{ name: string; qty: number; unitCost: number; totalCost: number }>;
    agItems?: Array<{ name: string; qty: number; unitCost: number; totalCost: number }>;
  } | null>(null);

  // Dynamic helper to inspect and associate any map (manual or list) with audits and missing items
  const inspectAndAssociateMap = (mapCode: string, autoFill = true) => {
    const raw = (mapCode || '').trim();
    if (!raw) {
      setValeAssociatedInfo(null);
      return null;
    }

    const norm = raw.toUpperCase();
    const cleanNum = normalizeMapCode(raw);

    // Look in audits first
    const matchingAudit = (audits || []).find(a => {
      const aMap = (a.routeMap || '').trim();
      return aMap.toUpperCase() === norm || (cleanNum && normalizeMapCode(aMap) === cleanNum);
    });

    if (matchingAudit) {
      let totalVal = 0;
      let paTotal = 0;
      let agTotal = 0;
      const parts: string[] = [];
      const itemDetails: Array<{ name: string; qty: number; unitCost: number; totalCost: number; isAsset: boolean }> = [];
      const paDetails: Array<{ name: string; qty: number; unitCost: number; totalCost: number }> = [];
      const agDetails: Array<{ name: string; qty: number; unitCost: number; totalCost: number }> = [];

      (matchingAudit.items || []).forEach(i => {
        const phys = i.rePhysicalQty !== undefined ? i.rePhysicalQty : (i.physicalQty ?? 0);
        const fisc = i.fiscalQty ?? 0;
        const comodato = i.comodatoQty ?? 0;
        const recolha = i.recolhaQty ?? 0;
        const netDiff = (phys + comodato - recolha) - fisc;
        if (netDiff < 0) {
          const diff = Math.abs(netDiff);
          const unitCost = getSkuClosedPrice(i.productCode, i.cost ?? 45.0);
          const subtotal = diff * unitCost;
          totalVal += subtotal;
          paTotal += subtotal;
          const comodatoText = comodato > 0 ? ` (${comodato} em comodato deduzido)` : '';
          parts.push(`Falta de ${diff} cx de ${i.productDescription || 'Produto'}${comodatoText}`);
          const it = {
            name: i.productDescription || `Produto ${i.productCode}`,
            qty: diff,
            unitCost,
            totalCost: subtotal
          };
          itemDetails.push({ ...it, isAsset: false });
          paDetails.push(it);
        }
      });

      (matchingAudit.assets || []).forEach(a => {
        if (isExemptAsset(a.assetId, a.assetName)) return;

        const phys = a.rePhysicalQty !== undefined ? a.rePhysicalQty : (a.physicalQty ?? 0);
        const fisc = a.fiscalQty ?? 0;
        const comodato = a.comodatoQty ?? 0;
        const recolha = a.recolhaQty ?? 0;
        const netDiff = (phys + comodato - recolha) - fisc;
        if (netDiff < 0) {
          const diff = Math.abs(netDiff);
          const unitCost = getAssetUnitCost(a.assetId, a.assetName, a.cost);
          const subtotal = diff * unitCost;
          totalVal += subtotal;
          agTotal += subtotal;
          const comodatoText = comodato > 0 ? ` (${comodato} em comodato deduzido)` : '';
          const code = getAssetCode(a.assetId, a.assetName);
          const name = a.assetName || getAssetCanonicalName(code) || 'Ativo de Giro';
          parts.push(`Falta de ${diff}x [${code}] ${name}${comodatoText}`);
          const it = {
            name: `[${code}] ${name}`,
            qty: diff,
            unitCost,
            totalCost: subtotal
          };
          itemDetails.push({ ...it, isAsset: true });
          agDetails.push(it);
        }
      });

      const matchedDriver = drivers.find(d => d.id === matchingAudit.driverId);
      const matchedRoute = (importedRoutes || []).find(r => (r.routeMap || '').trim().toUpperCase() === norm || (cleanNum && normalizeMapCode(r.routeMap) === cleanNum));
      const driverName = matchedDriver?.name || matchedRoute?.driverName || (matchingAudit.driverId ? `Motorista (${matchingAudit.driverId})` : 'Motorista não vinculado');
      const plate = matchingAudit.plate || matchedRoute?.plate || '---';
      const alreadyHasVale = (vales || []).some(v => (v.routeMap || '').trim().toUpperCase() === norm || (cleanNum && normalizeMapCode(v.routeMap) === cleanNum));

      const info = {
        found: true,
        auditId: matchingAudit.id,
        hasShortage: totalVal > 0 || itemDetails.length > 0,
        map: matchingAudit.routeMap || raw,
        driverName,
        driverId: matchingAudit.driverId || matchedRoute?.driverId,
        plate,
        totalValue: totalVal,
        paTotal,
        agTotal,
        description: parts.join(' e ') || `Conferência do mapa ${matchingAudit.routeMap || raw} sem divergências de falta.`,
        alreadyHasVale,
        items: itemDetails,
        paItems: paDetails,
        agItems: agDetails
      };

      setValeAssociatedInfo(info);

      if (autoFill) {
        if (info.driverId) {
          setValeColaboradorId(info.driverId);
          setValeColaboradorName(info.driverName || '');
          setValeColaboradorRole('MOTORISTA');
        }
        if (info.hasShortage) {
          setValeValeValor(totalVal.toFixed(2));
          setValeDescricao(info.description);
          const totalQty = itemDetails.reduce((sum, it) => sum + it.qty, 0);
          setValeQuantidade(totalQty > 0 ? String(totalQty) : '');
        }

        // Pre-fill Helper 1 if present in audit session or route and calculate rateio
        const matchedHelperId = matchingAudit.helperId || matchedRoute?.helperId;
        const matchedHelper = drivers.find(d => d.id === matchedHelperId);
        if (matchedHelper) {
          setValeQuantidadeColaboradores(2);
          const shares = calculateRateioShares(totalVal, 2);
          setValeColaboradorValor(shares[0]);
          setValeColaboradoresAdicionais([{
            id: matchedHelper.id,
            name: matchedHelper.name,
            role: 'AJUDANTE',
            valor: shares[1]
          }]);
        } else {
          setValeQuantidadeColaboradores(1);
          setValeColaboradorValor(totalVal > 0 ? totalVal : undefined);
          setValeColaboradoresAdicionais([]);
        }
      }
      return info;
    }

    // Check importedRoutes
    const matchedRoute = (importedRoutes || []).find(r => (r.routeMap || '').trim().toUpperCase() === norm || (cleanNum && normalizeMapCode(r.routeMap) === cleanNum));
    if (matchedRoute) {
      const matchedDriver = drivers.find(d => d.id === matchedRoute.driverId || d.name?.toUpperCase() === matchedRoute.driverName?.toUpperCase());
      const alreadyHasVale = (vales || []).some(v => (v.routeMap || '').trim().toUpperCase() === norm || (cleanNum && normalizeMapCode(v.routeMap) === cleanNum));
      const info = {
        found: true,
        hasShortage: false,
        map: matchedRoute.routeMap || raw,
        driverName: matchedDriver?.name || matchedRoute.driverName || 'Motorista da rota',
        driverId: matchedDriver?.id || matchedRoute.driverId,
        plate: matchedRoute.plate || '---',
        totalValue: 0,
        paTotal: 0,
        agTotal: 0,
        description: `Mapa ${raw} localizado na grade de rotas (sem divergência cadastrada).`,
        alreadyHasVale,
        items: [],
        paItems: [],
        agItems: []
      };
      setValeAssociatedInfo(info);
      if (autoFill && info.driverId) {
        setValeColaboradorId(info.driverId);
        setValeColaboradorName(info.driverName || '');
        setValeColaboradorRole('MOTORISTA');
        const matchedHelperId = matchedRoute.helperId;
        const matchedHelper = drivers.find(d => d.id === matchedHelperId);
        if (matchedHelper) {
          setValeQuantidadeColaboradores(2);
          const shares = calculateRateioShares(0, 2);
          setValeColaboradorValor(shares[0]);
          setValeColaboradoresAdicionais([{
            id: matchedHelper.id,
            name: matchedHelper.name,
            role: 'AJUDANTE',
            valor: shares[1]
          }]);
        } else {
          setValeQuantidadeColaboradores(1);
          setValeColaboradorValor(undefined);
          setValeColaboradoresAdicionais([]);
        }
      }
      return info;
    }

    // Completely manual / unlisted map
    const info = {
      found: false,
      hasShortage: false,
      map: raw,
      driverName: undefined,
      driverId: undefined,
      plate: undefined,
      totalValue: 0,
      paTotal: 0,
      agTotal: 0,
      description: `Mapa ${raw} manual (avulso). Preencha o colaborador, valor e motivo.`,
      alreadyHasVale: (vales || []).some(v => (v.routeMap || '').trim().toUpperCase() === norm || (cleanNum && normalizeMapCode(v.routeMap) === cleanNum)),
      items: [],
      paItems: [],
      agItems: []
    };
    setValeAssociatedInfo(info);
    return info;
  };

  // Comprehensive list of maps with registered shortages
  const mapsWithShortagesList = React.useMemo(() => {
    const list: Array<{
      routeMap: string;
      driverId?: string;
      driverName: string;
      plate: string;
      totalShortageValue: number;
      paValue: number;
      agValue: number;
      paCount: number;
      agCount: number;
      description: string;
      missingCount: number;
      alreadyHasVale: boolean;
      items: Array<{ name: string; qty: number; unitCost: number; totalCost: number; isAsset: boolean }>;
    }> = [];

    const seen = new Set<string>();

    (audits || []).forEach(audit => {
      const rawMap = (audit.routeMap || '').trim();
      if (!rawMap) return;
      const key = rawMap.toUpperCase();
      if (seen.has(key)) return;

      let totalVal = 0;
      let paVal = 0;
      let agVal = 0;
      let paCount = 0;
      let agCount = 0;
      const parts: string[] = [];
      const itemDetails: Array<{ name: string; qty: number; unitCost: number; totalCost: number; isAsset: boolean }> = [];

      (audit.items || []).forEach(i => {
        const phys = i.rePhysicalQty !== undefined ? i.rePhysicalQty : (i.physicalQty ?? 0);
        const fisc = i.fiscalQty ?? 0;
        const comodato = i.comodatoQty ?? 0;
        const recolha = i.recolhaQty ?? 0;
        const netDiff = (phys + comodato - recolha) - fisc;
        if (netDiff < 0) {
          const diff = Math.abs(netDiff);
          const unitCost = getSkuClosedPrice(i.productCode, i.cost ?? 45.0);
          const subtotal = diff * unitCost;
          totalVal += subtotal;
          paVal += subtotal;
          paCount += diff;
          parts.push(`Falta de ${diff} cx de ${i.productDescription || 'Produto'}`);
          itemDetails.push({
            name: i.productDescription || `SKU ${i.productCode}`,
            qty: diff,
            unitCost,
            totalCost: subtotal,
            isAsset: false
          });
        }
      });

      (audit.assets || []).forEach(a => {
        if (isExemptAsset(a.assetId, a.assetName)) return;

        const phys = a.rePhysicalQty !== undefined ? a.rePhysicalQty : (a.physicalQty ?? 0);
        const fisc = a.fiscalQty ?? 0;
        const comodato = a.comodatoQty ?? 0;
        const recolha = a.recolhaQty ?? 0;
        const netDiff = (phys + comodato - recolha) - fisc;
        if (netDiff < 0) {
          const diff = Math.abs(netDiff);
          const unitCost = getAssetUnitCost(a.assetId, a.assetName, a.cost);
          const subtotal = diff * unitCost;
          totalVal += subtotal;
          agVal += subtotal;
          agCount += diff;
          const code = getAssetCode(a.assetId, a.assetName);
          const name = a.assetName || getAssetCanonicalName(code) || 'Ativo de Giro';
          parts.push(`Falta de ${diff}x [${code}] ${name}`);
          itemDetails.push({
            name: `[${code}] ${name}`,
            qty: diff,
            unitCost,
            totalCost: subtotal,
            isAsset: true
          });
        }
      });

      if (totalVal > 0 || itemDetails.length > 0) {
        seen.add(key);
        const matchedDriver = drivers.find(d => d.id === audit.driverId);
        const matchedRoute = (importedRoutes || []).find(r => (r.routeMap || '').trim().toUpperCase() === key);
        const driverName = matchedDriver?.name || matchedRoute?.driverName || (audit.driverId ? `Motorista (${audit.driverId})` : 'Motorista não vinculado');
        const plate = audit.plate || matchedRoute?.plate || '---';
        const alreadyHasVale = (vales || []).some(v => (v.routeMap || '').trim().toUpperCase() === key);

        list.push({
          routeMap: audit.routeMap,
          driverId: audit.driverId || matchedRoute?.driverId,
          driverName,
          plate,
          totalShortageValue: totalVal,
          paValue: paVal,
          agValue: agVal,
          paCount,
          agCount,
          description: parts.join(' e ') || `Faltas encontradas no mapa ${rawMap}`,
          missingCount: itemDetails.length,
          alreadyHasVale,
          items: itemDetails
        });
      }
    });

    (importedRoutes || []).forEach(r => {
      const rawMap = (r.routeMap || '').trim();
      if (!rawMap) return;
      const key = rawMap.toUpperCase();
      if (seen.has(key)) return;

      const audit = (audits || []).find(a => (a.routeMap || '').trim().toUpperCase() === key);
      if (!audit) return;

      let totalVal = 0;
      let paVal = 0;
      let agVal = 0;
      let paCount = 0;
      let agCount = 0;
      const parts: string[] = [];
      const itemDetails: Array<{ name: string; qty: number; unitCost: number; totalCost: number; isAsset: boolean }> = [];

      (audit.items || []).forEach(i => {
        const phys = i.rePhysicalQty !== undefined ? i.rePhysicalQty : (i.physicalQty ?? 0);
        const fisc = i.fiscalQty ?? 0;
        const comodato = i.comodatoQty ?? 0;
        const recolha = i.recolhaQty ?? 0;
        const netDiff = (phys + comodato - recolha) - fisc;
        if (netDiff < 0) {
          const diff = Math.abs(netDiff);
          const unitCost = getSkuClosedPrice(i.productCode, i.cost ?? 45.0);
          const subtotal = diff * unitCost;
          totalVal += subtotal;
          paVal += subtotal;
          paCount += diff;
          parts.push(`Falta de ${diff} cx de ${i.productDescription || 'Produto'}`);
          itemDetails.push({
            name: i.productDescription || `SKU ${i.productCode}`,
            qty: diff,
            unitCost,
            totalCost: subtotal,
            isAsset: false
          });
        }
      });

      (audit.assets || []).forEach(a => {
        if (isExemptAsset(a.assetId, a.assetName)) return;

        const phys = a.rePhysicalQty !== undefined ? a.rePhysicalQty : (a.physicalQty ?? 0);
        const fisc = a.fiscalQty ?? 0;
        const comodato = a.comodatoQty ?? 0;
        const recolha = a.recolhaQty ?? 0;
        const netDiff = (phys + comodato - recolha) - fisc;
        if (netDiff < 0) {
          const diff = Math.abs(netDiff);
          const unitCost = getAssetUnitCost(a.assetId, a.assetName, a.cost);
          const subtotal = diff * unitCost;
          totalVal += subtotal;
          agVal += subtotal;
          agCount += diff;
          const code = getAssetCode(a.assetId, a.assetName);
          const name = a.assetName || getAssetCanonicalName(code) || 'Ativo de Giro';
          parts.push(`Falta de ${diff}x [${code}] ${name}`);
          itemDetails.push({
            name: `[${code}] ${name}`,
            qty: diff,
            unitCost,
            totalCost: subtotal,
            isAsset: true
          });
        }
      });

      if (totalVal > 0) {
        seen.add(key);
        const matchedDriver = drivers.find(d => d.id === r.driverId || d.name?.toUpperCase() === r.driverName?.toUpperCase());
        const driverName = matchedDriver?.name || r.driverName || 'Motorista da rota';
        const alreadyHasVale = (vales || []).some(v => (v.routeMap || '').trim().toUpperCase() === key);

        list.push({
          routeMap: r.routeMap,
          driverId: r.driverId,
          driverName,
          plate: r.plate || '---',
          totalShortageValue: totalVal,
          paValue: paVal,
          agValue: agVal,
          paCount,
          agCount,
          description: parts.join(' e ') || `Faltas encontradas no mapa ${rawMap}`,
          missingCount: itemDetails.length,
          alreadyHasVale,
          items: itemDetails
        });
      }
    });

    return list.sort((a, b) => {
      if (a.alreadyHasVale !== b.alreadyHasVale) return a.alreadyHasVale ? 1 : -1;
      return b.totalShortageValue - a.totalShortageValue;
    });
  }, [audits, drivers, importedRoutes, vales]);

  // Custom Confirmation Modal state
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
  }>({
    isOpen: false,
    title: '',
    message: '',
  });

  const confirmCallbackRef = React.useRef<(() => void) | null>(null);

  const requestConfirm = (title: string, message: string, onConfirm: () => void) => {
    confirmCallbackRef.current = onConfirm;
    setConfirmModal({
      isOpen: true,
      title,
      message,
    });
  };
  const [isResetPasswordModalOpen, setIsResetPasswordModalOpen] = useState(false);
  const [resetPasswordInput, setResetPasswordInput] = useState('');
  const [resetPasswordError, setResetPasswordError] = useState('');
  const [activeSessionPhotos, setActiveSessionPhotos] = useState<PhotoRecord[]>([]);
  const [selectedPhotoForPreview, setSelectedPhotoForPreview] = useState<PhotoRecord | null>(null);
  const [selectedPhotoScale, setSelectedPhotoScale] = useState(1);
  const [reconciliationNotes, setReconciliationNotes] = useState('');
  const [isFinalizing, setIsFinalizing] = useState(false);

  // Daily Production & Simulated Memory States
  const [dailyProductionDate, setDailyProductionDate] = useState('2026-07-05');
  const [exportingDailyProduction, setExportingDailyProduction] = useState(false);
  const [showMemoryWarning, setShowMemoryWarning] = useState(false);
  const [isBatchDownloadingHistory, setIsBatchDownloadingHistory] = useState(false);
  const [batchDownloadProgress, setBatchDownloadProgress] = useState<{ current: number; total: number; map: string } | null>(null);
  const [isExportingHistoryExcel, setIsExportingHistoryExcel] = useState(false);
  const [isExportingHistoryPDF, setIsExportingHistoryPDF] = useState(false);
  const [isExportingHistoryJSON, setIsExportingHistoryJSON] = useState(false);

  React.useEffect(() => {
    let active = true;
    let interval: any = null;

    const load = () => {
      if (activeSession?.id) {
        ImageDB.getPhotosByAudit(activeSession.id)
          .then(res => {
            if (active) setActiveSessionPhotos(res);
          })
          .catch(err => console.error("Erro ao carregar fotos da sessão ativa:", err));
      }
    };

    if (activeSession?.id) {
      load();
    } else {
      setActiveSessionPhotos([]);
    }

    const handlePhotosUpdated = () => {
      load();
    };
    window.addEventListener('logiroute_photos_updated', handlePhotosUpdated);

    return () => {
      active = false;
      window.removeEventListener('logiroute_photos_updated', handlePhotosUpdated);
    };
  }, [activeSession?.id, activeSession?.status, activeSession?.refugos?.length, activeSession?.history?.length]);

  // Synchronize activeSession with updates from parent audits (real-time sync, checking for conflicts)
  React.useEffect(() => {
    if (activeSession) {
      const currentInAudits = audits.find(a => a.id === activeSession.id);
      if (currentInAudits) {
        const isFinalizedRemotely =
          (currentInAudits.status === 'finalizado_ok' ||
           currentInAudits.status === 'finalizado_divergente') &&
          !currentInAudits.reopened &&
          !currentInAudits.reopeningRequested;
        if (isFinalizedRemotely && !isFinalizing) {
          setActiveSession(null);
          setLoadedSessionTime(undefined);
          alert(`O mapa ${currentInAudits.routeMap} já foi finalizado e fechado em outro dispositivo ou aba.`);
          return;
        }
        // Construct a merged version that preserves locally typed fiscal quantities and locally added items
        const mergedItems: AuditItem[] = (currentInAudits.items || []).map(item => {
          const localItem = (activeSession.items || []).find(i => i.productCode === item.productCode);
          return {
            ...item,
            ...(localItem?.fiscalEditedPhysical ? {
              physicalQty: localItem.physicalQty,
              rePhysicalQty: localItem.rePhysicalQty,
              conferentePhysicalQty: localItem.conferentePhysicalQty,
              conferenteRePhysicalQty: localItem.conferenteRePhysicalQty,
              fiscalEditedPhysical: true
            } : {}),
            fiscalQty: localItem && localItem.fiscalQty !== undefined ? localItem.fiscalQty : item.fiscalQty,
            comodatoQty: localItem && localItem.comodatoQty !== undefined ? localItem.comodatoQty : item.comodatoQty,
            recolhaQty: localItem && localItem.recolhaQty !== undefined ? localItem.recolhaQty : item.recolhaQty
          };
        });
        // Preserve any items manually added in activeSession not yet synced into currentInAudits
        (activeSession.items || []).forEach(localItem => {
          if (!mergedItems.some(i => i.productCode === localItem.productCode)) {
            mergedItems.push(localItem);
          }
        });

        const mergedAssetsRaw = ensureNormalizedSessionAssets(currentInAudits.assets, activeAssets).map(asset => {
          const normCode = getAssetCode(asset.assetId, asset.assetName);
          const localAsset = (activeSession.assets || []).find(a =>
            a.assetId === asset.assetId || getAssetCode(a.assetId, a.assetName) === normCode
          );
          return {
            ...asset,
            ...(localAsset?.fiscalEditedPhysical ? {
              physicalQty: localAsset.physicalQty,
              rePhysicalQty: localAsset.rePhysicalQty,
              conferentePhysicalQty: localAsset.conferentePhysicalQty,
              conferenteRePhysicalQty: localAsset.conferenteRePhysicalQty,
              fiscalEditedPhysical: true
            } : {}),
            fiscalQty: localAsset && localAsset.fiscalQty !== undefined ? localAsset.fiscalQty : asset.fiscalQty,
            comodatoQty: localAsset && localAsset.comodatoQty !== undefined ? localAsset.comodatoQty : asset.comodatoQty,
            recolhaQty: localAsset && localAsset.recolhaQty !== undefined ? localAsset.recolhaQty : asset.recolhaQty
          };
        });

        const mergedSession: AuditSession = {
          ...currentInAudits,
          items: mergedItems,
          assets: mergedAssetsRaw
        };

        if (JSON.stringify(mergedSession) !== JSON.stringify(activeSession)) {
          const isIncomingCheckerUpdate =
            currentInAudits.status === 'recontagem_finalizada' ||
            currentInAudits.status === 'conferido_fisico' ||
            currentInAudits.status === 'reconferencia';
          const hasConflict = !isIncomingCheckerUpdate &&
                              currentInAudits.updatedAt && 
                              loadedSessionTime && 
                              currentInAudits.updatedAt !== loadedSessionTime && 
                              currentInAudits.lastUpdatedBy !== currentUser.name;

          if (!hasConflict) {
            setActiveSession(mergedSession);
            // Also keep loadedSessionTime updated if seamlessly merged
            setLoadedSessionTime(currentInAudits.updatedAt);
          }
        }
      }
    }
  }, [audits, activeSession?.id, loadedSessionTime, currentUser.name, isFinalizing]);
  
  // Helper to get local date in YYYY-MM-DD format
  const getTodayLocalDateStr = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Date and state for Route Import - ALWAYS starts on today's local date, fully controllable by the user
  const [routeImportDate, setRouteImportDate] = useState<string>(() => getTodayLocalDateStr());
  const autoDrawnBlitzDatesRef = React.useRef<Set<string>>(new Set());

  // Enforce pernoite exclusion from Blitz without overwriting manual selections by Auxiliar de Armazém
  React.useEffect(() => {
    if (!importedRoutes || importedRoutes.length === 0 || !onSaveImportedRoutes) return;

    const routesForActiveDate = importedRoutes.filter(r =>
      r.routeDate === routeImportDate ||
      (!r.routeDate && r.importedAt && r.importedAt.startsWith(routeImportDate))
    );
    if (routesForActiveDate.length === 0) return;

    const pernoiteKeys = buildActivePernoiteKeys(routesForActiveDate, returnForecasts, audits);
    const currentBlitzRoutes = routesForActiveDate.filter(r => r.isBlitz);
    const pernoiteBlitzRoutes = currentBlitzRoutes.filter(r => isRoutePernoiteActive(r, pernoiteKeys));

    // 1. Always strip Blitz from any route that became Pernoite
    if (pernoiteBlitzRoutes.length > 0) {
      const nowIso = new Date().toISOString();
      const pernoiteIds = new Set(pernoiteBlitzRoutes.map(r => r.id));
      const updated = importedRoutes.map(r => pernoiteIds.has(r.id) ? { ...r, isBlitz: false, updatedAt: nowIso } : r);
      onSaveImportedRoutes(updated);
      return;
    }

    // 2. Only auto-draw initial circular Blitz once per date when ZERO Blitz routes exist yet
    if (currentBlitzRoutes.length === 0 && !autoDrawnBlitzDatesRef.current.has(routeImportDate)) {
      const nonPernoiteRoutes = routesForActiveDate.filter(r => !isRoutePernoiteActive(r, pernoiteKeys));
      if (nonPernoiteRoutes.length === 0) return;
      autoDrawnBlitzDatesRef.current.add(routeImportDate);

      const nowIso = new Date().toISOString();
      const targetCount = Math.min(2, nonPernoiteRoutes.length);
      const blitzMaps = selectCircularBlitzRoutes(routesForActiveDate, returnForecasts, [], audits, targetCount);
      const updated = importedRoutes.map(r => {
        const isThisDate = r.routeDate === routeImportDate || (!r.routeDate && r.importedAt && r.importedAt.startsWith(routeImportDate));
        if (isThisDate) {
          const shouldBeBlitz = blitzMaps.includes(r.routeMap);
          if (Boolean(r.isBlitz) !== shouldBeBlitz) {
            return { ...r, isBlitz: shouldBeBlitz, updatedAt: nowIso };
          }
        }
        return r;
      });

      const isDifferent = updated.some((r, idx) => Boolean(r.isBlitz) !== Boolean(importedRoutes[idx].isBlitz));
      if (isDifferent) {
        onSaveImportedRoutes(updated);
      }
    } else if (currentBlitzRoutes.length > 0) {
      autoDrawnBlitzDatesRef.current.add(routeImportDate);
    }
  }, [importedRoutes, routeImportDate, returnForecasts, audits, onSaveImportedRoutes]);

  // Retroactively align driverIds of imported routes with the registered drivers on the platform
  React.useEffect(() => {
    if (!importedRoutes || importedRoutes.length === 0 || !onSaveImportedRoutes || !drivers || drivers.length === 0) return;

    let hasChanges = false;
    const updatedRoutes = importedRoutes.map(route => {
      // If the route has a driverId, but it is NOT an exact match of any driver.id and is not 'temporario'
      if (route.driverId && route.driverId !== 'temporario') {
        const exactDriver = drivers.find(d => d.id === route.driverId);
        if (!exactDriver) {
          // Try to match it using our robust matching logic
          const matchedId = matchDriverFromColumnValue(route.driverId, drivers);
          if (matchedId && matchedId !== route.driverId) {
            hasChanges = true;
            return { ...route, driverId: matchedId };
          }
        }
      }
      return route;
    });

    if (hasChanges) {
      onSaveImportedRoutes(updatedRoutes);
    }
  }, [importedRoutes, drivers, onSaveImportedRoutes]);

  const [isDragOver, setIsDragOver] = useState(false);
  const [isMergeMode, setIsMergeMode] = useState(true);

  // States for manual map insertion
  const [manualMap, setManualMap] = useState('');
  const [manualPlate, setManualPlate] = useState('');
  const [manualDate, setManualDate] = useState(routeImportDate);
  const [manualDriverId, setManualDriverId] = useState('');

  React.useEffect(() => {
    setManualDate(routeImportDate);
  }, [routeImportDate]);

  // States for History dashboard & search
  const [historyStartDate, setHistoryStartDate] = useState('');
  const [historyEndDate, setHistoryEndDate] = useState('');
  const [selectedHistoryAudit, setSelectedHistoryAudit] = useState<AuditSession | null>(null);
  const [reopeningJustificationText, setReopeningJustificationText] = useState('');

  const handleDeleteRouteComplete = (route: ImportedRoute) => {
    const routeMapNorm = normalizeMapCode(route.routeMap).toUpperCase();
    const routeMapUpper = (route.routeMap || '').toUpperCase().trim();
    const plateUpper = (route.plate || '').toUpperCase().trim();

    // 1. Remove from imported routes (track exact doc IDs and routeKeys for safe deletion)
    const deletedRoutesList = (importedRoutes || []).filter(r => {
      const rMapNorm = normalizeMapCode(r.routeMap).toUpperCase();
      const rMapUpper = (r.routeMap || '').toUpperCase().trim();
      if (r.id === route.id) return true;
      if (routeMapUpper && (rMapUpper === routeMapUpper || rMapNorm === routeMapNorm)) return true;
      return false;
    });
    const deletedRouteDocIds = deletedRoutesList.map(r => getDocIdForCollection('importedRoutes', r));
    const deletedRouteRawIds = deletedRoutesList.map(r => r.id).filter(Boolean);
    const deletedRouteKeys = deletedRoutesList.map(r => `${normalizeMapCode(r.routeMap).toUpperCase()}_${String(r.routeDate || '').slice(0, 10)}`);

    const updatedRoutes = (importedRoutes || []).filter(r => {
      const rMapNorm = normalizeMapCode(r.routeMap).toUpperCase();
      const rMapUpper = (r.routeMap || '').toUpperCase().trim();
      if (r.id === route.id) return false;
      if (routeMapUpper && (rMapUpper === routeMapUpper || rMapNorm === routeMapNorm)) return false;
      return true;
    });
    if (onSaveImportedRoutes) {
      onSaveImportedRoutes(updatedRoutes);
    }

    // 2. Remove from audits
    let updatedAudits = audits || [];
    let deletedAuditIds: string[] = [];
    if (onSaveAudits && audits) {
      const isMatchAudit = (a: AuditSession) => {
        const aMapNorm = normalizeMapCode(a.routeMap).toUpperCase();
        const aMapUpper = (a.routeMap || '').toUpperCase().trim();
        const aPlateUpper = (a.plate || '').toUpperCase().trim();
        const isMapMatch = routeMapUpper && (aMapUpper === routeMapUpper || aMapNorm === routeMapNorm);
        const isPlateMatch = plateUpper && aPlateUpper === plateUpper && (isMapMatch || !a.routeMap);
        return Boolean(isMapMatch || isPlateMatch);
      };
      deletedAuditIds = audits.filter(isMatchAudit).map(a => getDocIdForCollection('audits', a));
      updatedAudits = audits.filter(a => !isMatchAudit(a));
      onSaveAudits(updatedAudits);
    }

    // 3. Remove from carregamentos
    let updatedCarreg = carregamentos || [];
    let deletedCarregIds: string[] = [];
    if (onSaveCarregamentos && carregamentos) {
      const isMatchCarreg = (c: CarregamentoProcess) => {
        const cMapNorm = normalizeMapCode(c.routeMap).toUpperCase();
        const cMapUpper = (c.routeMap || '').toUpperCase().trim();
        const cPlateUpper = (c.plate || '').toUpperCase().trim();
        const isMapMatch = routeMapUpper && (cMapUpper === routeMapUpper || cMapNorm === routeMapNorm);
        const isPlateMatch = plateUpper && cPlateUpper === plateUpper && (isMapMatch || !c.routeMap);
        return Boolean(isMapMatch || isPlateMatch);
      };
      deletedCarregIds = carregamentos.filter(isMatchCarreg).map(c => getDocIdForCollection('carregamentoProcesses', c));
      updatedCarreg = carregamentos.filter(c => !isMatchCarreg(c));
      onSaveCarregamentos(updatedCarreg);
    }

    // 4. Remove from vales
    let updatedVales = vales || [];
    let deletedValeIds: string[] = [];
    if (onSaveVales && vales) {
      const isMatchVale = (v: Vale) => {
        const vMapNorm = normalizeMapCode(v.routeMap).toUpperCase();
        const vMapUpper = (v.routeMap || '').toUpperCase().trim();
        return Boolean(routeMapUpper && (vMapUpper === routeMapUpper || vMapNorm === routeMapNorm));
      };
      deletedValeIds = vales.filter(isMatchVale).map(v => getDocIdForCollection('vales', v));
      updatedVales = vales.filter(v => !isMatchVale(v));
      onSaveVales(updatedVales);
    }

    // 5. Remove from alerts
    let updatedAlerts = fiscalAlerts || [];
    let deletedAlertIds: string[] = [];
    if (onSaveAlerts && fiscalAlerts) {
      const isMatchAlert = (al: FiscalAlert) => {
        const alMapNorm = normalizeMapCode(al.routeMap).toUpperCase();
        const alMapUpper = (al.routeMap || '').toUpperCase().trim();
        return Boolean(routeMapUpper && (alMapUpper === routeMapUpper || alMapNorm === routeMapNorm));
      };
      deletedAlertIds = fiscalAlerts.filter(isMatchAlert).map(al => getDocIdForCollection('fiscalAlerts', al));
      updatedAlerts = fiscalAlerts.filter(al => !isMatchAlert(al));
      onSaveAlerts(updatedAlerts);
    }

    // 6. Explicit targeted deletes (never wipes unrelated routes created on other devices)
    if (isClientFirebaseActive()) {
      deleteDocsFromFirestore('importedRoutes', [...deletedRouteDocIds, ...deletedRouteRawIds]).catch(() => {});
      if (deletedAuditIds.length > 0) deleteDocsFromFirestore('audits', deletedAuditIds).catch(() => {});
      if (deletedCarregIds.length > 0) deleteDocsFromFirestore('carregamentoProcesses', deletedCarregIds).catch(() => {});
      if (deletedValeIds.length > 0) deleteDocsFromFirestore('vales', deletedValeIds).catch(() => {});
      if (deletedAlertIds.length > 0) deleteDocsFromFirestore('fiscalAlerts', deletedAlertIds).catch(() => {});
    }
    fetch('/api/db/delete-routes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ routeIds: [...deletedRouteRawIds, ...deletedRouteDocIds], routeKeys: deletedRouteKeys })
    }).catch(() => {});
  };

  // Custom platform reset modal states
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetConfirmText, setResetConfirmText] = useState('');

  // Backup PDF states
  const [showBackupModal, setShowBackupModal] = useState(false);
  const [backupPhotos, setBackupPhotos] = useState<any[]>([]);
  const [loadingBackupPhotos, setLoadingBackupPhotos] = useState(false);
  const [backupMonthFilter, setBackupMonthFilter] = useState('all');
  const [backupStatusFilter, setBackupStatusFilter] = useState('all');

  const handleFileImport = (file: File, isMerge: boolean = false) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      if (!text) return;

      const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
      if (lines.length <= 1) {
        alert("O arquivo importado está vazio ou não possui cabeçalhos.");
        return;
      }

      // Detect separator and parse headers
      const sep = lines[0].includes(';') ? ';' : ',';
      const headers = lines[0].split(sep).map(h => h.trim().toLowerCase().replace(/^"|"$/g, ''));
      
      let mapIndex = headers.findIndex(h => h.includes('mapa') || h.includes('nro do mapa') || h.includes('nro. do mapa') || h.includes('número do mapa') || h.includes('numero do mapa') || h.includes('cod.mapa') || h.includes('cód.mapa'));
      let plateIndex = headers.findIndex(h => h.includes('placa') || h.includes('veiculo') || h.includes('veículo') || h.includes('cod.veiculo') || h.includes('placa do veículo'));
      let driverIndex = headers.findIndex(h => h.includes('motorista') || h.includes('condutor') || h.includes('matricula') || h.includes('matr') || h.includes('nome do motorista') || h.includes('cód.motorista') || h.includes('cod.motorista'));
      let dateIndex = headers.findIndex(h => h.includes('dt.saida') || h.includes('dt_saida') || h.includes('data da rota') || h.includes('data rota') || h.includes('dt.rota') || h === 'data');

      // Fallback index-based coordinates (G, M, O) if headers not found
      if (mapIndex === -1) mapIndex = 6;
      if (plateIndex === -1) plateIndex = 12;
      if (driverIndex === -1) driverIndex = 14;

      const parsedRoutes: ImportedRoute[] = [];
      const currentDrivers = [...drivers];

      for (let i = 1; i < lines.length; i++) {
        const row = lines[i];
        const cols = splitCsvLine(row, sep).map(c => c.trim().replace(/^"|"$/g, ''));
        if (cols.length <= Math.max(mapIndex, plateIndex)) continue;

        const rawMapCode = cols[mapIndex] || '';
        const mapCode = rawMapCode.trim().replace(/^0+/, '');
        const rawPlate = cols[plateIndex] || '';
        const plateClean = rawPlate.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

        if (!mapCode) continue;

        const rawDateVal = (dateIndex !== -1 && cols[dateIndex]) ? cols[dateIndex].trim() : '';
        const rowRouteDate = rawDateVal ? (normalizeToYYYYMMDD(rawDateVal) || routeImportDate) : routeImportDate;

        // Discard route map if both Column L (index 11) and Column M (index 12 / plateIndex) are empty.
        // ONLY perform this check if we are using the fallback 15-column Pau Brasil spreadsheet format (where mapIndex is 6, plateIndex is 12)
        // and columns 11 and 12 actually exist in the parsed row.
        if (mapIndex === 6 && plateIndex === 12 && cols.length > 12) {
          const colL = cols[11] ? cols[11].trim() : '';
          const colM = cols[12] ? cols[12].trim() : '';
          if (!colL && !colM) {
            continue;
          }
        }

        // Gather candidate values for driver matching (O is Column 14, driverIndex is matched header)
        const candidateValues: string[] = [];
        const colOVal = cols[14] ? cols[14].trim() : '';
        if (colOVal) candidateValues.push(colOVal);
        const colDriverVal = (driverIndex !== -1 && cols[driverIndex]) ? cols[driverIndex].trim() : '';
        if (colDriverVal && !candidateValues.includes(colDriverVal)) {
          candidateValues.push(colDriverVal);
        }
        // Also check columns 13, 15, 16 if available
        [13, 15, 16].forEach(idx => {
          if (cols[idx] && cols[idx].trim() && !candidateValues.includes(cols[idx].trim())) {
            candidateValues.push(cols[idx].trim());
          }
        });

        let matchedDriverId = '';
        let matchedDriverName = '';

        for (const val of candidateValues) {
          const matched = matchDriverFromColumnValue(val, currentDrivers);
          if (matched) {
            matchedDriverId = matched;
            const dObj = currentDrivers.find(d => d.id === matched);
            if (dObj) matchedDriverName = dObj.name;
            break;
          }
        }

        // If no driver found by column value, check if any column in the row matches a registered driver
        if (!matchedDriverId) {
          for (const col of cols) {
            if (col && col.length > 2) {
              const matched = matchDriverFromColumnValue(col, currentDrivers);
              if (matched) {
                matchedDriverId = matched;
                const dObj = currentDrivers.find(d => d.id === matched);
                if (dObj) matchedDriverName = dObj.name;
                break;
              }
            }
          }
        }

        if (!matchedDriverName && candidateValues[0]) {
          matchedDriverName = candidateValues[0];
        }

        // Avoid duplicate route maps for the same routeDate in this file import
        if (parsedRoutes.some(r => r.routeMap.trim().toUpperCase() === mapCode.trim().toUpperCase() && (r.routeDate || '') === (rowRouteDate || ''))) {
          continue;
        }

        const nowISO = new Date().toISOString();
        parsedRoutes.push({
          id: `imp_${Date.now()}_csv_${i}_${Math.floor(Math.random() * 1000)}`,
          routeMap: mapCode,
          plate: plateClean,
          driverId: matchedDriverId,
          driverName: matchedDriverName,
          routeDate: rowRouteDate,
          status: 'pendente' as const,
          importedAt: nowISO,
          updatedAt: nowISO,
          itemsCount: 0,
          items: []
        });
      }

      if (parsedRoutes.length === 0) {
        alert("Não foi possível identificar nenhuma rota ou mapa válido no arquivo. Verifique as colunas de Mapa (G) e Placa (M).");
        return;
      }

      const nowISO = new Date().toISOString();
      const normalizeDateKey = (val?: string) => String(val || '').trim().slice(0, 10);
      const existingPernoiteKeys = buildActivePernoiteKeys(importedRoutes || [], returnForecasts, audits);
      const pernoiteMapsFromForecastOrAudit = new Set<string>();
      (returnForecasts || []).forEach(f => {
        if (!f || !isForecastActivePernoite(f, audits, importedRoutes || [])) return;
        const nm = f.routeMap ? normalizeMapCode(f.routeMap).toUpperCase() : '';
        if (nm) pernoiteMapsFromForecastOrAudit.add(nm);
      });
      (audits || []).forEach(a => {
        if (!a || !a.isPernoite) return;
        const isClosed = (a.status === 'finalizado_ok' || a.status === 'finalizado_divergente') && !a.reopeningRequested;
        if (isClosed) return;
        const nm = a.routeMap ? normalizeMapCode(a.routeMap).toUpperCase() : '';
        if (nm) pernoiteMapsFromForecastOrAudit.add(nm);
        (a.unifiedMaps || []).forEach(um => {
          const nUm = normalizeMapCode(um).toUpperCase();
          if (nUm) pernoiteMapsFromForecastOrAudit.add(nUm);
        });
      });

      let mergedRoutes = [...(importedRoutes || [])];
      let addedCount = 0;
      let updatedCount = 0;
      let pernoitePreservedCount = 0;

      // Always sum imported maps with existing maps (never drop or overwrite active pernoite maps)
      parsedRoutes.forEach(newR => {
        const newNormMap = normalizeMapCode(newR.routeMap).toUpperCase();
        const newNormDate = normalizeDateKey(newR.routeDate);

        // 1. Exact match by normalized map code + route date
        let existingIdx = mergedRoutes.findIndex(r =>
          normalizeMapCode(r.routeMap).toUpperCase() === newNormMap &&
          normalizeDateKey(r.routeDate) === newNormDate
        );

        // 2. Fallback: if importing without losing an already-open pernoite route of the same map code
        if (existingIdx === -1) {
          existingIdx = mergedRoutes.findIndex(r => {
            if (normalizeMapCode(r.routeMap).toUpperCase() !== newNormMap) return false;
            const isClosed = r.status === 'fechado' || isRouteClosed(r.routeMap, r.routeDate);
            if (isClosed) return false;
            return isRoutePernoiteActive(r, existingPernoiteKeys);
          });
        }

        if (existingIdx >= 0) {
          const currentRoute = mergedRoutes[existingIdx];
          const existingIsPernoite = isRoutePernoiteActive(currentRoute, existingPernoiteKeys);
          const isPendente = currentRoute.status === 'pendente';
          mergedRoutes[existingIdx] = {
            ...currentRoute,
            plate: newR.plate || currentRoute.plate,
            driverId: newR.driverId || currentRoute.driverId,
            driverName: newR.driverName || (currentRoute as any).driverName,
            isPernoite: existingIsPernoite ? true : currentRoute.isPernoite,
            isBlitz: existingIsPernoite ? false : currentRoute.isBlitz,
            descarregamentoStatus: existingIsPernoite ? 'PERNOITE' : currentRoute.descarregamentoStatus,
            itemsCount: (isPendente && !existingIsPernoite) ? 0 : currentRoute.itemsCount,
            items: (isPendente && !existingIsPernoite) ? [] : currentRoute.items,
            updatedAt: nowISO
          };
          updatedCount += 1;
          if (existingIsPernoite) pernoitePreservedCount += 1;
        } else {
          const inheritPernoite = pernoiteMapsFromForecastOrAudit.has(newNormMap);
          mergedRoutes.push(
            inheritPernoite
              ? {
                  ...newR,
                  isPernoite: true,
                  isBlitz: false,
                  descarregamentoStatus: 'PERNOITE' as any,
                  updatedAt: nowISO
                }
              : newR
          );
          addedCount += 1;
          if (inheritPernoite) pernoitePreservedCount += 1;
        }
      });

      const postMergePernoiteKeys = buildActivePernoiteKeys(mergedRoutes, returnForecasts, audits);
      const totalActivePernoite = mergedRoutes.filter(r => {
        const isClosed = r.status === 'fechado' || isRouteClosed(r.routeMap, r.routeDate);
        return !isClosed && isRoutePernoiteActive(r, postMergePernoiteKeys);
      }).length;

      // Automatically assign circular Blitz de Refugo (2x) only to non-pernoite routes of the active date
      const isRouteOnImportDate = (r: ImportedRoute) => {
        const rd = normalizeDateKey(r.routeDate);
        return rd === routeImportDate || (!rd && Boolean(r.importedAt && r.importedAt.startsWith(routeImportDate)));
      };
      const activeDateRoutes = mergedRoutes.filter(isRouteOnImportDate);
      const currentBlitz = activeDateRoutes.filter(r => r.isBlitz && !isRoutePernoiteActive(r, postMergePernoiteKeys));
      const drawnBlitzMaps = selectCircularBlitzRoutes(activeDateRoutes, returnForecasts, currentBlitz, audits);

      mergedRoutes = mergedRoutes.map(r => {
        if (isRoutePernoiteActive(r, postMergePernoiteKeys)) {
          if (r.isBlitz) {
            return { ...r, isBlitz: false, updatedAt: nowISO };
          }
          return r;
        }
        if (isRouteOnImportDate(r)) {
          const nextBlitz = drawnBlitzMaps.includes(r.routeMap);
          if (Boolean(r.isBlitz) !== nextBlitz) {
            return { ...r, isBlitz: nextBlitz, updatedAt: nowISO };
          }
        }
        return r;
      });

      if (onSaveImportedRoutes) {
        onSaveImportedRoutes(mergedRoutes);
      }

      // Sync forecast driver names without altering tripStatus (pernoitam preserved)
      if (onSaveForecasts && returnForecasts.length > 0) {
        const updatedForecasts = returnForecasts.map(f => {
          const matchedRoute = mergedRoutes.find(r => normalizeMapCode(r.routeMap).toUpperCase() === normalizeMapCode(f.routeMap).toUpperCase());
          if (matchedRoute) {
            const dObj = currentDrivers.find(d => d.id === matchedRoute.driverId);
            return dObj ? { ...f, driverName: dObj.name } : f;
          }
          return f;
        });
        onSaveForecasts(updatedForecasts);
      }

      const dateLabel = new Date(routeImportDate + 'T00:00:00').toLocaleDateString('pt-BR');
      const summaryParts = [
        `Sucesso! Relatório processado para ${dateLabel}:`,
        `• ${addedCount} novo(s) mapa(s) somado(s)`,
        `• ${updatedCount} mapa(s) já existente(s) atualizado(s)`
      ];
      if (totalActivePernoite > 0) {
        summaryParts.push(`• ${totalActivePernoite} mapa(s) em PERNOITE preservado(s) e somado(s) na tela${pernoitePreservedCount > 0 ? ` (${pernoitePreservedCount} mantido(s) intacto(s) no cruzamento)` : ''}`);
      }
      alert(summaryParts.join('\n'));
    };
    reader.readAsText(file);
  };

  const handleForceRecalculateBlitz = () => {
    const routesForActiveDate = importedRoutes.filter(r =>
      r.routeDate === routeImportDate ||
      (!r.routeDate && r.importedAt && r.importedAt.startsWith(routeImportDate))
    );
    if (routesForActiveDate.length === 0) {
      alert(`Nenhum mapa importado para a data ${routeImportDate}. Importe os mapas via arquivo 03.11.49.02 primeiro.`);
      return;
    }

    const pernoiteKeys = buildActivePernoiteKeys(routesForActiveDate, returnForecasts, audits);
    const nonPernoiteRoutes = routesForActiveDate.filter(r => !isRoutePernoiteActive(r, pernoiteKeys));
    if (nonPernoiteRoutes.length === 0) {
      alert('Todos os veículos importados para esta data estão marcados como PERNOITE. Desmarque o pernoite de algum veículo para realizar o sorteio da Blitz.');
      return;
    }

    // Preserve any non-pernoite Blitz that has ALREADY been executed in audit/conferência
    const executedBlitzRoutes = nonPernoiteRoutes.filter(r => {
      if (!r.isBlitz) return false;
      const rNorm = normalizeMapCode(r.routeMap).toUpperCase();
      return audits.some(a => {
        const aNorm = normalizeMapCode(a.routeMap).toUpperCase();
        const sameMap = aNorm === rNorm || (a.unifiedMaps || []).some(um => normalizeMapCode(um).toUpperCase() === rNorm);
        if (!sameMap) return false;
        return a.blitzBoxesChecked !== undefined || r.status === 'em_analise' || r.status === 'fechado';
      });
    });

    const targetCount = Math.min(2, nonPernoiteRoutes.length);
    const blitzMaps = selectCircularBlitzRoutes(
      routesForActiveDate,
      returnForecasts,
      executedBlitzRoutes,
      audits,
      targetCount
    );
    const nowIso = new Date().toISOString();
    const changedRoutes: ImportedRoute[] = [];
    const updated = importedRoutes.map(r => {
      const isThisDate = r.routeDate === routeImportDate || (!r.routeDate && r.importedAt && r.importedAt.startsWith(routeImportDate));
      if (isThisDate) {
        const shouldBeBlitz = blitzMaps.includes(r.routeMap);
        if (Boolean(r.isBlitz) !== shouldBeBlitz) {
          const nextR: ImportedRoute = { ...r, isBlitz: shouldBeBlitz, updatedAt: nowIso };
          changedRoutes.push(nextR);
          return nextR;
        }
      }
      return r;
    });

    if (onSaveImportedRoutes) {
      onSaveImportedRoutes(updated);
    }
    if (isClientFirebaseActive() && changedRoutes.length > 0) {
      saveTargetedBatchToFirestore(
        changedRoutes.map(item => ({ colName: 'importedRoutes', item })),
        5000
      ).catch(() => {});
    }

    const blitzDetails = routesForActiveDate
      .filter(r => blitzMaps.includes(r.routeMap))
      .map(r => `• Mapa: ${r.routeMap} - Placa: ${r.plate || 'S/P'}`)
      .join('\n');

    alert(`⚡ Sorteio Circular de Blitz de Refugo Realizado!\n\nVeículos sorteados sem pernoite (${blitzMaps.length} de ${targetCount}):\n${blitzDetails || 'Nenhum'}`);
  };

  const handleManualMapSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualMap.trim()) {
      alert("Por favor, insira o número do mapa.");
      return;
    }
    if (!manualPlate.trim()) {
      alert("Por favor, insira a placa do veículo.");
      return;
    }
    if (!manualDate) {
      alert("Por favor, insira a data do mapa.");
      return;
    }

    const mapClean = manualMap.trim().replace(/^0+/, '');
    const plateClean = manualPlate.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

    // Check if map already exists
    const mapExists = importedRoutes.some(r => r.routeMap.toUpperCase() === mapClean.toUpperCase() && r.routeDate === manualDate);
    if (mapExists) {
      alert(`O mapa ${mapClean} já está cadastrado para a data ${new Date(manualDate + 'T00:00:00').toLocaleDateString('pt-BR')}.`);
      return;
    }

    const initialRouteItems = (products || []).map(prod => ({
      productCode: prod.code,
      productDescription: prod.description,
      qty: 0,
      unit: 'UN' as const
    }));

    const nowISO = new Date().toISOString();
    const newRoute: ImportedRoute = {
      id: `imp_manual_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      routeMap: mapClean,
      plate: plateClean,
      driverId: manualDriverId || '',
      routeDate: manualDate,
      status: 'pendente' as const,
      importedAt: nowISO,
      updatedAt: nowISO,
      itemsCount: initialRouteItems.length,
      items: initialRouteItems
    };

    if (onSaveImportedRoutes) {
      onSaveImportedRoutes([...importedRoutes, newRoute]);
    }

    alert(`Sucesso! Mapa ${mapClean} inserido manualmente.`);
    setManualMap('');
    setManualPlate('');
    setManualDriverId('');
  };

  const handleDriverImport = (file: File) => {
    // Legacy support, deprecated since we import maps, plates and drivers simultaneously.
    alert("Para importar os motoristas, por favor use o campo unificado de Importação de Rotas.");
  };

  const handleImportRoutesClick = () => {
    const userDate = prompt("Qual a data da rota? (Atenção para fins de semana)", routeImportDate);
    if (!userDate) return;

    // Create 3 new imported routes for that date
    const suffix = Math.floor(Math.random() * 900 + 100);
    const newRoutes: ImportedRoute[] = [
      {
        id: `imp_${Date.now()}_1`,
        routeMap: `MAPA-ROTA-${suffix}A`,
        plate: 'BRA2E19',
        driverId: 'drv_1',
        routeDate: userDate,
        status: 'pendente',
        importedAt: new Date().toISOString(),
        itemsCount: 8,
        items: [
          { productCode: 'P01', productDescription: 'Spaten 350ml', qty: 24, unit: 'UN' },
          { productCode: 'P02', productDescription: 'Corona Extra 330ml', qty: 12, unit: 'UN' },
          { productCode: 'P03', productDescription: 'Stella Artois 330ml', qty: 48, unit: 'UN' }
        ]
      },
      {
        id: `imp_${Date.now()}_2`,
        routeMap: `MAPA-ROTA-${suffix}B`,
        plate: 'AMB9X42',
        driverId: 'drv_2',
        routeDate: userDate,
        status: 'pendente',
        importedAt: new Date().toISOString(),
        itemsCount: 12,
        items: [
          { productCode: 'P04', productDescription: 'Budweiser 330ml', qty: 36, unit: 'UN' },
          { productCode: 'P05', productDescription: 'Becks LN 275ml', qty: 24, unit: 'UN' }
        ]
      },
      {
        id: `imp_${Date.now()}_3`,
        routeMap: `MAPA-ROTA-${suffix}C`,
        plate: 'LOG4K88',
        driverId: 'drv_3',
        routeDate: userDate,
        status: 'pendente',
        importedAt: new Date().toISOString(),
        itemsCount: 6,
        items: [
          { productCode: 'P06', productDescription: 'Spaten Lata 350ml', qty: 120, unit: 'UN' },
          { productCode: 'P07', productDescription: 'Budweiser Lata 350ml', qty: 72, unit: 'UN' }
        ]
      }
    ];

    if (onSaveImportedRoutes) {
      onSaveImportedRoutes([...importedRoutes, ...newRoutes]);
      alert(`Sucesso! 3 novos mapas de rota foram importados para a data ${new Date(userDate + 'T00:00:00').toLocaleDateString('pt-BR')}.`);
    }
  };
  
  // History search / filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ok' | 'divergentes' | 'reabertos'>('all');

  // Pending for fiscal verification (active conferences awaiting reconciliation)
  const pendingAudits = audits.filter(a => {
    // If reopening was requested and pending approval, do not show in reconciliation queue yet
    if (a.reopeningRequested) return false;

    // Must be in conferido_fisico or recontagem_finalizada to be conciliated
    if (a.status !== 'conferido_fisico' && a.status !== 'recontagem_finalizada') return false;

    // If PDF was downloaded or surplus status is BAIXADO (unless explicitly reopened and returned for reconciliation)
    if (!a.reopened && (a.pdfDownloaded || a.surplusFlowStatus === 'BAIXADO')) return false;

    // Exclude if another non-reopened audit session for the same map and date is ALREADY finalized
    const normA = normalizeMapCode(a.routeMap).toUpperCase();
    const aDate = String(a.routeDate || a.arrivalDate || a.endTime || a.startTime || '').slice(0, 10);
    if (!a.reopened) {
      const hasAlreadyFinished = audits.some(other => {
        if (other.id === a.id) return false;
        const isFinished = (other.status === 'finalizado_ok' || other.status === 'finalizado_divergente' || (other as any).pdfDownloaded === true || (other as any).surplusFlowStatus === 'BAIXADO') && !other.reopeningRequested && !other.reopened;
        if (!isFinished) return false;

        const normOther = normalizeMapCode(other.routeMap).toUpperCase();
        const otherDate = String(other.routeDate || other.arrivalDate || other.endTime || other.startTime || '').slice(0, 10);
        if (!aDate || !otherDate || aDate !== otherDate) return false;
        const sameMap = normOther === normA || (other.unifiedMaps && other.unifiedMaps.some(m => normalizeMapCode(m).toUpperCase() === normA));
        return sameMap;
      });

      if (hasAlreadyFinished) return false;

      // Also exclude if the corresponding importedRoute(s) for this map/date are already marked fechado (unless explicitly reopened)
      const targetMaps = (a.unifiedMaps && a.unifiedMaps.length > 0)
        ? a.unifiedMaps.map(m => normalizeMapCode(m).toUpperCase())
        : (a.routeMap ? a.routeMap.split('+').map(m => normalizeMapCode(m).toUpperCase()) : [normA]);
      const matchedRoutes = (importedRoutes || []).filter(r => {
        const rNorm = normalizeMapCode(r.routeMap).toUpperCase();
        const sameMap = rNorm === normA || targetMaps.includes(rNorm);
        if (!sameMap) return false;
        const rDate = String(r.routeDate || '').slice(0, 10);
        if (rDate && aDate && rDate !== aDate) return false;
        return true;
      });
      if (matchedRoutes.length > 0 && matchedRoutes.every(r => r.status === 'fechado')) {
        return false;
      }
    }

    return true;
  });

  // History audits (finished audits or reopened sessions)
  const historyAudits = audits.filter(a => 
    a.status === 'finalizado_ok' || 
    a.status === 'finalizado_divergente' ||
    a.reopened === true ||
    a.reopeningRequested === true ||
    a.history?.some(h => h.action.includes('Reabertura Aprovada') || h.action.includes('Reaberto') || h.action.includes('Mapa Reaberto') || h.action.includes('Solicitação de Reabertura'))
  );

  // Unacknowledged baixas for financeiro (Aguardando Fechamento Promax)
  const unacknowledgedBaixas = audits.filter(a => 
    (a.status === 'finalizado_ok' || a.status === 'finalizado_divergente') && 
    a.financeiroCiente !== true
  );

  // Resolve effective operational day for the monitoring board
  const toLocalDateStr = (val?: string): string => {
    if (!val) return '';
    const trimmed = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const d = new Date(trimmed);
    if (isNaN(d.getTime())) return trimmed.slice(0, 10);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const getRouteBoardDate = (r: ImportedRoute): string => {
    const rd = String(r.routeDate || '').trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(rd)) return rd;
    return toLocalDateStr(r.importedAt);
  };

  const getAuditBoardDate = (a: AuditSession): string => {
    const ad = String(a.routeDate || a.arrivalDate || '').trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(ad)) return ad;
    return toLocalDateStr(a.endTime || a.startTime);
  };

  const effectiveMonitorDate = React.useMemo(() => {
    if (monitorDateManuallyPicked) return monitorDate;
    const today = getTodayYYYYMMDD();
    const hasTodayRoutes = (importedRoutes || []).some(r => getRouteBoardDate(r) === today);
    if (hasTodayRoutes) return today;

    // Fallback to the latest routeDate that has pending/active routes (e.g. morning return of prior day)
    let latestActiveDate = '';
    (importedRoutes || []).forEach(r => {
      if (r.status === 'fechado') return;
      const d = getRouteBoardDate(r);
      if (d && d > latestActiveDate) latestActiveDate = d;
    });
    if (latestActiveDate) return latestActiveDate;

    // Fallback to latest route date overall or today
    let latestAnyDate = '';
    (importedRoutes || []).forEach(r => {
      const d = getRouteBoardDate(r);
      if (d && d > latestAnyDate) latestAnyDate = d;
    });
    return latestAnyDate || today;
  }, [importedRoutes, monitorDate, monitorDateManuallyPicked]);

  // Compute the previous calendar day (YYYY-MM-DD) relative to effectiveMonitorDate (e.g. 2026-12-28 for 2026-12-29)
  const previousMonitorDate = React.useMemo(() => {
    if (!effectiveMonitorDate || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveMonitorDate)) return '';
    const [y, m, d] = effectiveMonitorDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() - 1);
    const py = dt.getFullYear();
    const pm = String(dt.getMonth() + 1).padStart(2, '0');
    const pd = String(dt.getDate()).padStart(2, '0');
    return `${py}-${pm}-${pd}`;
  }, [effectiveMonitorDate]);

  // Scoped pernoite keys strictly from the selected day and previous day (prevents old routes with reused truck plates from being flagged as pernoite)
  const activeBoardPernoiteKeys = React.useMemo(() => {
    const recentRoutes = (importedRoutes || []).filter(r => {
      const d = getRouteBoardDate(r);
      return d === effectiveMonitorDate || (previousMonitorDate && d === previousMonitorDate);
    });
    const recentAudits = (audits || []).filter(a => {
      const d = getAuditBoardDate(a);
      return d === effectiveMonitorDate || (previousMonitorDate && d === previousMonitorDate);
    });
    const recentForecasts = (returnForecasts || []).filter(f => {
      const fd = String((f as any).routeDate || (f as any).expectedDate || (f as any).date || '').trim().slice(0, 10);
      if (!fd) return true;
      return fd === effectiveMonitorDate || (previousMonitorDate && fd === previousMonitorDate);
    });
    return buildActivePernoiteKeys(recentRoutes, recentForecasts, recentAudits);
  }, [importedRoutes, returnForecasts, audits, effectiveMonitorDate, previousMonitorDate]);

  const isBoardRoutePernoite = (r: ImportedRoute): boolean => {
    if (!r) return false;
    if (r.isPernoite === true) return true;
    const normMap = r.routeMap ? normalizeMapCode(r.routeMap).toUpperCase() : '';
    if (normMap && activeBoardPernoiteKeys.maps.has(normMap)) return true;
    const rd = getRouteBoardDate(r);
    const isRecent = rd === effectiveMonitorDate || (Boolean(previousMonitorDate) && rd === previousMonitorDate);
    if (isRecent) {
      const plateUp = (r.plate || '').trim().toUpperCase();
      if (plateUp && activeBoardPernoiteKeys.plates.has(plateUp)) return true;
    }
    return false;
  };

  const boardRoutes = React.useMemo(() => {
    if (!monitorOnlySelectedDay) return importedRoutes || [];
    return (importedRoutes || []).filter(r => {
      const rd = getRouteBoardDate(r);
      if (rd === effectiveMonitorDate) return true;
      // Only include open pernoite maps from the immediately preceding day (e.g. 28/12 when today is 29/12)
      if (!previousMonitorDate || rd !== previousMonitorDate) return false;
      const isClosed = r.status === 'fechado' || isRouteClosed(r.routeMap, r.routeDate);
      return !isClosed && isBoardRoutePernoite(r);
    });
  }, [importedRoutes, audits, activeBoardPernoiteKeys, monitorOnlySelectedDay, effectiveMonitorDate, previousMonitorDate]);

  const isBoardAuditPernoite = (a: AuditSession): boolean => {
    if (!a) return false;
    if (a.isPernoite === true) return true;
    const normMap = normalizeMapCode(a.routeMap || '').toUpperCase();
    if (normMap && activeBoardPernoiteKeys.maps.has(normMap)) return true;
    const ad = getAuditBoardDate(a);
    const isRecent = ad === effectiveMonitorDate || (Boolean(previousMonitorDate) && ad === previousMonitorDate);
    if (isRecent) {
      const plateUp = (a.plate || '').trim().toUpperCase();
      if (plateUp && activeBoardPernoiteKeys.plates.has(plateUp)) return true;
    }
    return false;
  };

  const boardPendingAudits = React.useMemo(() => {
    const sortReopenedFirst = (list: AuditSession[]) =>
      [...list].sort((a, b) => {
        if (Boolean(a.reopened) !== Boolean(b.reopened)) return a.reopened ? -1 : 1;
        return 0;
      });
    if (!monitorOnlySelectedDay) return sortReopenedFirst(pendingAudits);
    return sortReopenedFirst(
      pendingAudits.filter(a => {
        // Reopened maps MUST always appear in Conferência Fiscal regardless of original route date
        if (a.reopened === true) return true;
        const ad = getAuditBoardDate(a);
        if (ad === effectiveMonitorDate) return true;
        // Keep open pernoite physical conferences from the previous day waiting for fiscal reconciliation
        if (previousMonitorDate && ad === previousMonitorDate && isBoardAuditPernoite(a)) {
          return true;
        }
        return false;
      })
    );
  }, [pendingAudits, activeBoardPernoiteKeys, monitorOnlySelectedDay, effectiveMonitorDate, previousMonitorDate]);

  const boardReconciledAudits = React.useMemo(() => {
    const finished = audits.filter(a => (a.status === 'finalizado_ok' || a.status === 'finalizado_divergente') && !a.reopeningRequested);
    if (!monitorOnlySelectedDay) return finished;
    return finished.filter(a => getAuditBoardDate(a) === effectiveMonitorDate);
  }, [audits, monitorOnlySelectedDay, effectiveMonitorDate]);

  const hiddenPreviousDayCount = React.useMemo(() => {
    if (!monitorOnlySelectedDay) return 0;
    return (importedRoutes || []).filter(r => {
      if (r.status === 'fechado' || isRouteClosed(r.routeMap, r.routeDate)) return false;
      const rd = getRouteBoardDate(r);
      if (rd === effectiveMonitorDate) return false;
      if (previousMonitorDate && rd === previousMonitorDate && isBoardRoutePernoite(r)) return false;
      return true;
    }).length;
  }, [importedRoutes, audits, activeBoardPernoiteKeys, monitorOnlySelectedDay, effectiveMonitorDate, previousMonitorDate]);

  const isBoardAwaitingConciliation = (mapCode: string, routeDate?: string) => {
    const normR = normalizeMapCode(mapCode).toUpperCase();
    const upperR = mapCode.trim().toUpperCase();
    const rDateNorm = String(routeDate || '').slice(0, 10);
    return pendingAudits.some(a => {
      if (rDateNorm) {
        const aDate = getAuditBoardDate(a);
        if (aDate && aDate !== rDateNorm) return false;
      }
      const normA = normalizeMapCode(a.routeMap).toUpperCase();
      const upperA = a.routeMap.trim().toUpperCase();
      return normA === normR || upperA === upperR || (a.unifiedMaps && a.unifiedMaps.some(m => normalizeMapCode(m).toUpperCase() === normR || m.trim().toUpperCase() === upperR));
    });
  };

  // Memoized process metrics for "Monitoramento Integrado de Processos"
  const processProgressMetrics = React.useMemo(() => {
    const workingRoutes = boardRoutes.filter(r => {
      if (r.status === 'fechado' || isRouteClosed(r.routeMap, r.routeDate)) return false;
      if (isBoardAwaitingConciliation(r.routeMap, r.routeDate)) return false;
      return true;
    });

    const standaloneActiveAudits = audits.filter(a => {
      if (a.status !== 'em_aberto' && a.status !== 'reconferencia') return false;
      if (!a.reopened && (a.pdfDownloaded || a.surplusFlowStatus === 'BAIXADO')) return false;
      if (monitorOnlySelectedDay) {
        const ad = getAuditBoardDate(a);
        const isToday = ad === effectiveMonitorDate;
        const isPrevDayPernoite = Boolean(previousMonitorDate && ad === previousMonitorDate && isBoardAuditPernoite(a));
        if (!a.reopened && !isToday && !isPrevDayPernoite) return false;
      }
      const aNorm = normalizeMapCode(a.routeMap).toUpperCase();
      const isDirectlyInWorking = workingRoutes.some(r => normalizeMapCode(r.routeMap).toUpperCase() === aNorm);
      return !isDirectlyInWorking;
    });

    const totalWorking = workingRoutes.filter(r => r.status === 'conferindo' || r.status === 'reconferir' || r.status === 'em_analise').length + standaloneActiveAudits.length;
    const totalPending = workingRoutes.filter(r => r.status === 'pendente' || !r.status).length;
    const totalWaiting = boardPendingAudits.length;
    const totalReconciled = boardReconciledAudits.length;

    const totalCalculated = totalWorking + totalPending + totalWaiting + totalReconciled;
    const pendingPct = totalCalculated > 0 ? (totalPending / totalCalculated) * 100 : 0;
    const workingPct = totalCalculated > 0 ? (totalWorking / totalCalculated) * 100 : 0;
    const waitingPct = totalCalculated > 0 ? (totalWaiting / totalCalculated) * 100 : 0;
    const reconciledPct = totalCalculated > 0 ? (totalReconciled / totalCalculated) * 100 : 0;

    return {
      totalWorking,
      totalPending,
      totalWaiting,
      totalReconciled,
      totalCalculated,
      pendingPct,
      workingPct,
      waitingPct,
      reconciledPct
    };
  }, [boardRoutes, audits, boardPendingAudits, boardReconciledAudits, monitorOnlySelectedDay, effectiveMonitorDate]);

  const getDriverName = (id?: string, auditMap?: string) => {
    if (!id) return '';
    if (id === 'temporario') return 'Temporário';
    const foundDriver = drivers.find(d => d.id === id);
    if (foundDriver && foundDriver.name) return foundDriver.name;
    // Check if importedRoutes has a driver name for this map or driverId
    if (auditMap || /^\d+$/.test(id.trim())) {
      const cleanMap = auditMap ? normalizeMapCode(auditMap).toUpperCase() : '';
      const foundRoute = (importedRoutes || []).find(r => 
        (cleanMap && normalizeMapCode(r.routeMap).toUpperCase() === cleanMap) ||
        r.driverId === id
      );
      if (foundRoute && foundRoute.driverName && !/^\d+$/.test(foundRoute.driverName.trim())) {
        return foundRoute.driverName;
      }
    }
    return id;
  };
  const getHelperName = (id?: string) => !id ? 'Sem ajudante' : (drivers.find(d => d.id === id)?.name || id);

  const getDaysOnRoute = (audit: AuditSession) => {
    const allMaps = [audit.routeMap, ...(audit.unifiedMaps || [])];
    let earliestRouteDate: string | null = null;

    allMaps.forEach(mapStr => {
      const matchingRoute = importedRoutes.find(r => r.routeMap.toUpperCase() === mapStr.trim().toUpperCase());
      if (matchingRoute && matchingRoute.routeDate) {
        if (!earliestRouteDate || matchingRoute.routeDate < earliestRouteDate) {
          earliestRouteDate = matchingRoute.routeDate;
        }
      }
    });

    if (!earliestRouteDate || !audit.arrivalDate) return null;

    try {
      const startDate = new Date(earliestRouteDate + 'T00:00:00');
      const endDate = new Date(audit.arrivalDate + 'T00:00:00');
      const diffTime = endDate.getTime() - startDate.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      return diffDays >= 0 ? diffDays : 0;
    } catch (e) {
      return null;
    }
  };

  interface ExportRecord {
    map: string;
    plate: string;
    driverName: string;
    arrivalDate: string;
    type: 'PA' | 'AG';
    itemCode?: string;
    itemDescription: string;
    unit: string;
    deviationType: 'SOBRA' | 'FALTA';
    fiscalQty: number;
    physicalQty: number;
    divergence: number;
    unitPrice: number;
    totalValue: number;
    prazoStatus?: string;
    isWithin30Days?: boolean;
    daysElapsed?: number;
    surplusFlowStatus?: string;
    clientCodeNB?: string;
    deliveryDate?: string;
    destination?: string;
    valeEmitido?: string;
    status: string;
    auditId?: string;
  }

  const getUnresolvedDiscrepancyRecords = (): ExportRecord[] => {
    const isMaster = sobrasViewMode === 'master';
    const normFilterDate = filterDate ? normalizeToYYYYMMDD(filterDate) : '';
    const normFilterStartDate = filterStartDate ? normalizeToYYYYMMDD(filterStartDate) : '';
    const normFilterEndDate = filterEndDate ? normalizeToYYYYMMDD(filterEndDate) : '';

    const records: ExportRecord[] = [];

    (audits || []).forEach(audit => {
      if (!audit) return;

      const rawDate = audit.arrivalDate || audit.routeDate || (audit.startTime ? audit.startTime.split('T')[0] : '') || audit.deliveryDate;
      const auditDateNorm = normalizeToYYYYMMDD(rawDate);
      const deliveryDateNorm = normalizeToYYYYMMDD(audit.deliveryDate);

      // 1. Calendarized Date Filters
      if (normFilterDate) {
        const matchesDate = auditDateNorm === normFilterDate || deliveryDateNorm === normFilterDate;
        if (!matchesDate) return;
      }
      if (normFilterStartDate) {
        if (!auditDateNorm || auditDateNorm < normFilterStartDate) return;
      }
      if (normFilterEndDate) {
        if (!auditDateNorm || auditDateNorm > normFilterEndDate) return;
      }

      // 2. Text Search Filter (Audit level)
      const driverName = getDriverName(audit.driverId, audit.routeMap);
      if (filterNB.trim()) {
        const query = filterNB.trim().toLowerCase();
        const hasMatchedNB = (audit.clientCodeNB || '').toLowerCase().includes(query) ||
          (audit.routeMap || '').toLowerCase().includes(query) ||
          (audit.plate || '').toLowerCase().includes(query) ||
          driverName.toLowerCase().includes(query) ||
          (audit.items || []).some(i => (i.productCode || '').toLowerCase().includes(query) || (i.productDescription || '').toLowerCase().includes(query)) ||
          (audit.assets || []).some(a => (a.assetId || '').toLowerCase().includes(query) || (a.assetName || '').toLowerCase().includes(query));
        if (!hasMatchedNB) return;
      }

      const arrivalDateObj = new Date((auditDateNorm || getTodayYYYYMMDD()) + 'T00:00:00');
      const daysElapsed = Math.floor((new Date().getTime() - arrivalDateObj.getTime()) / (1000 * 60 * 60 * 24));
      const isWithin30Days = daysElapsed <= 30;
      const prazoStatus = audit.surplusFlowStatus === 'ENVIADO' 
        ? 'ENVIADO' 
        : isWithin30Days 
          ? `ENVIO NO PRAZO (${daysElapsed}d)` 
          : `FORA DO PRAZO (${daysElapsed}d)`;

      const associatedVale = (vales || []).find(v => v.auditId === audit.id);
      const valeEmitido = associatedVale 
        ? `SIM (${associatedVale.colaboradorRole === 'CONFERENTE' ? 'Conferente' : 'Motorista'}: R$ ${associatedVale.valor.toFixed(2)})`
        : audit.deficitActionStatus === 'baixado_direto' ? 'Baixado Direto' : 'Pendente de Regularização';

      const clientNB = audit.clientCodeNB || '-';
      const alinhadaData = audit.deliveryDate ? formatDateBR(audit.deliveryDate) : '-';
      const destinoOp = audit.surplusActionStatus === 'baixado_direto' ? 'Estoque' : 'Cliente';
      const flowStatus = audit.surplusFlowStatus === 'ENVIADO' 
        ? 'ENVIADO' 
        : (audit.gestorAlignedDeliveryDate 
          ? 'DATA ALINHADA' 
          : (audit.surplusFlowStatus === 'ENCAMINHADO' ? 'AGUARDANDO GESTOR' : 'PENDENTE'));

      // Process PA items
      if (subTabDivergencias === 'pa' || subTabDivergencias === 'all') {
        (audit.items || []).forEach(item => {
          const phys = item.rePhysicalQty !== undefined ? item.rePhysicalQty : item.physicalQty;
          const fisc = item.fiscalQty !== undefined ? item.fiscalQty : (item.expectedQty ?? 0);
          const comodato = item.comodatoQty ?? 0;
          const recolha = item.recolhaQty ?? 0;
          const fiscExpected = fisc - comodato + recolha;
          const diff = phys - fiscExpected;

          if (diff === 0) return;

          const isSobra = diff > 0;
          const isFalta = diff < 0;

          // Strict Deviation Filter Check
          if (filterType === 'sobra' && !isSobra) return;
          if (filterType === 'falta' && !isFalta) return;

          // Operational Mode resolution check
          if (!isMaster) {
            if (isSobra && (
              audit.surplusFlowStatus === 'ENVIADO' || 
              audit.surplusFlowStatus === 'BAIXADO' || 
              audit.surplusActionStatus === 'baixado_direto' ||
              audit.surplusActionStatus === 'enviado_cliente'
            )) {
              return;
            }
            if (isFalta && audit.deficitActionStatus === 'baixado_direto') {
              return;
            }
          }

          const prodInfo = products.find(p => p.code === item.productCode);
          const unit = (item as any).unit || prodInfo?.unit || 'CX';
          const unitPrice = getSkuClosedPrice(item.productCode, item.cost || 45.0);
          const totalValue = Math.abs(diff) * unitPrice;

          records.push({
            map: audit.routeMap,
            plate: audit.plate,
            driverName,
            arrivalDate: auditDateNorm || audit.arrivalDate,
            type: 'PA',
            itemCode: item.productCode || '',
            itemDescription: item.productDescription || `SKU ${item.productCode}`,
            unit,
            deviationType: isSobra ? 'SOBRA' : 'FALTA',
            fiscalQty: fiscExpected,
            physicalQty: phys,
            divergence: diff,
            unitPrice,
            totalValue,
            prazoStatus,
            isWithin30Days,
            daysElapsed,
            surplusFlowStatus: flowStatus,
            clientCodeNB: clientNB,
            deliveryDate: alinhadaData,
            destination: destinoOp,
            valeEmitido,
            status: isSobra 
              ? (audit.surplusFlowStatus === 'ENVIADO' ? 'Enviado ao Cliente' : 'Sobra Pendente')
              : (associatedVale ? 'Vale Emitido' : 'Falta Pendente'),
            auditId: audit.id
          });
        });
      }

      // Process AG assets
      if (subTabDivergencias === 'ag' || subTabDivergencias === 'all') {
        (audit.assets || []).forEach(asset => {
          if (isExemptAsset(asset.assetId, asset.assetName)) return;

          const phys = asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty;
          const fisc = asset.fiscalQty ?? 0;
          const comodato = asset.comodatoQty ?? 0;
          const recolha = asset.recolhaQty ?? 0;
          const fiscExpected = fisc - comodato + recolha;
          const diff = phys - fiscExpected;

          if (diff === 0) return;

          const isSobra = diff > 0;
          const isFalta = diff < 0;

          // Strict Deviation Filter Check
          if (filterType === 'sobra' && !isSobra) return;
          if (filterType === 'falta' && !isFalta) return;

          // Operational Mode resolution check
          if (!isMaster) {
            if (isSobra && (
              audit.surplusFlowStatus === 'ENVIADO' || 
              audit.surplusFlowStatus === 'BAIXADO' || 
              audit.surplusActionStatus === 'baixado_direto' ||
              audit.surplusActionStatus === 'enviado_cliente'
            )) {
              return;
            }
            if (isFalta && audit.deficitActionStatus === 'baixado_direto') {
              return;
            }
          }

          const unit = (asset as any).unit || 'UN';
          const unitPrice = getAssetUnitCost(asset.assetId, asset.assetName, asset.cost);
          const totalValue = Math.abs(diff) * unitPrice;
          const assetCode = getAssetCode(asset.assetId, asset.assetName);
          const assetName = asset.assetName || getAssetCanonicalName(assetCode) || 'Ativo de Giro';

          records.push({
            map: audit.routeMap,
            plate: audit.plate,
            driverName,
            arrivalDate: auditDateNorm || audit.arrivalDate,
            type: 'AG',
            itemCode: assetCode,
            itemDescription: assetName,
            unit,
            deviationType: isSobra ? 'SOBRA' : 'FALTA',
            fiscalQty: fiscExpected,
            physicalQty: phys,
            divergence: diff,
            unitPrice,
            totalValue,
            prazoStatus,
            isWithin30Days,
            daysElapsed,
            surplusFlowStatus: flowStatus,
            clientCodeNB: clientNB,
            deliveryDate: alinhadaData,
            destination: destinoOp,
            valeEmitido,
            status: isSobra 
              ? (audit.surplusFlowStatus === 'ENVIADO' ? 'Enviado ao Cliente' : 'Sobra Pendente')
              : (associatedVale ? 'Vale Emitido' : 'Falta Pendente'),
            auditId: audit.id
          });
        });
      }
    });

    // Always sort from most recent at top to oldest at bottom
    records.sort((a, b) => {
      const dateA = a.arrivalDate || '';
      const dateB = b.arrivalDate || '';
      if (dateA !== dateB) {
        return dateB.localeCompare(dateA);
      }
      return (b.map || '').localeCompare(a.map || '', undefined, { numeric: true });
    });

    return records;
  };

  interface GroupedSummary {
    itemCode: string;
    itemDescription: string;
    type: 'PA' | 'AG';
    fiscalQtySum: number;
    physicalQtySum: number;
    divergenceSum: number;
  }

  const exportToExcel = () => {
    const records = getUnresolvedDiscrepancyRecords();
    if (records.length === 0) {
      alert("Nenhum item com sobras ou faltas pendentes encontrado para exportação.");
      return;
    }

    // Prepare grouped summary data (tabela dinâmica de itens)
    const groupedMap: { [key: string]: GroupedSummary } = {};
    let totalSobrasQtd = 0;
    let totalFaltasQtd = 0;

    records.forEach(r => {
      const key = `${r.type}_${r.itemCode || ''}_${r.itemDescription}`;
      if (!groupedMap[key]) {
        groupedMap[key] = {
          itemCode: r.itemCode || '',
          itemDescription: r.itemDescription,
          type: r.type,
          fiscalQtySum: 0,
          physicalQtySum: 0,
          divergenceSum: 0
        };
      }
      groupedMap[key].fiscalQtySum += r.fiscalQty;
      groupedMap[key].physicalQtySum += r.physicalQty;
      groupedMap[key].divergenceSum += r.divergence;

      if (r.deviationType === 'SOBRA') {
        totalSobrasQtd += Math.abs(r.divergence);
      } else {
        totalFaltasQtd += Math.abs(r.divergence);
      }
    });
    const summaryRows = Object.values(groupedMap);

    const now = new Date();
    const currentDateStr = now.toLocaleDateString('pt-BR') + ' às ' + now.toLocaleTimeString('pt-BR');
    const filterDesc = subTabDivergencias === 'all' ? 'Geral (PA e AG)' : subTabDivergencias === 'pa' ? 'Produtos (PA)' : 'Ativos (AG)';

    // Build rows matching exact platform table model and colors
    let rowsHtml = '';
    records.forEach((r, idx) => {
      const isSobra = r.deviationType === 'SOBRA';
      const rowBg = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
      const formattedDate = r.arrivalDate ? formatDateBR(r.arrivalDate) : '-';

      const devBadgeBg = isSobra ? '#dcfce7' : '#fee2e2';
      const devBadgeColor = isSobra ? '#15803d' : '#b91c1c';
      const devBadgeBorder = isSobra ? '#86efac' : '#fca5a5';
      const devSignal = isSobra ? '+' : '';

      const prazoBg = r.isWithin30Days ? '#d1fae5' : '#fee2e2';
      const prazoColor = r.isWithin30Days ? '#065f46' : '#991b1b';
      const prazoBorder = r.isWithin30Days ? '#6ee7b7' : '#f87171';

      rowsHtml += `
        <tr style="background-color: ${rowBg}; height: 28px;">
          <td style="border: 1px solid #cbd5e1; text-align: center; font-family: Consolas, monospace; font-weight: bold; background-color: #f1f5f9;">${r.map}</td>
          <td style="border: 1px solid #cbd5e1; text-align: center; font-family: Consolas, monospace; font-weight: bold;">${r.plate}</td>
          <td style="border: 1px solid #cbd5e1; text-align: left; font-weight: 500;">${r.driverName}</td>
          <td style="border: 1px solid #cbd5e1; text-align: center;">${formattedDate}</td>
          <td style="border: 1px solid #cbd5e1; text-align: center; font-weight: bold; color: ${r.type === 'PA' ? '#1e40af' : '#7c3aed'};">${r.type}</td>
          <td style="border: 1px solid #cbd5e1; text-align: center; font-family: Consolas, monospace; font-weight: bold;">${r.itemCode || '-'}</td>
          <td style="border: 1px solid #cbd5e1; text-align: left; font-weight: 600;">${r.itemDescription}</td>
          <td style="border: 1px solid ${devBadgeBorder}; background-color: ${devBadgeBg}; color: ${devBadgeColor}; text-align: center; font-weight: 900; font-size: 10pt;">
            ${r.deviationType}
          </td>
          <td style="border: 1px solid #cbd5e1; text-align: center; font-family: Consolas, monospace; color: #475569;">${r.fiscalQty}</td>
          <td style="border: 1px solid #cbd5e1; text-align: center; font-family: Consolas, monospace; color: #475569;">${r.physicalQty}</td>
          <td style="border: 1px solid ${devBadgeBorder}; background-color: ${devBadgeBg}; color: ${devBadgeColor}; text-align: center; font-weight: 900; font-family: Consolas, monospace; font-size: 10.5pt;">
            ${devSignal}${r.divergence}
          </td>
          <td style="border: 1px solid ${prazoBorder}; background-color: ${prazoBg}; color: ${prazoColor}; text-align: center; font-weight: bold; font-size: 8.5pt;">
            ${r.prazoStatus || '-'}
          </td>
          <td style="border: 1px solid #cbd5e1; text-align: center; font-weight: bold; font-size: 8.5pt; color: #1e293b;">
            ${r.surplusFlowStatus || '-'}
          </td>
          <td style="border: 1px solid #cbd5e1; text-align: center; font-family: Consolas, monospace;">${r.clientCodeNB || '-'}</td>
          <td style="border: 1px solid #cbd5e1; text-align: center;">${r.deliveryDate || '-'}</td>
          <td style="border: 1px solid #cbd5e1; text-align: left; font-size: 9pt;">${r.destination || '-'}</td>
          <td style="border: 1px solid #cbd5e1; text-align: left; font-size: 8.5pt; font-weight: 500;">${r.valeEmitido || '-'}</td>
        </tr>
      `;
    });

    // Build consolidated summary rows HTML
    let summaryRowsHtml = '';
    summaryRows.forEach((sr, idx) => {
      const isSobra = sr.divergenceSum > 0;
      const rowBg = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
      const badgeBg = isSobra ? '#dcfce7' : '#fee2e2';
      const badgeColor = isSobra ? '#15803d' : '#b91c1c';
      const signal = isSobra ? '+' : '';

      summaryRowsHtml += `
        <tr style="background-color: ${rowBg}; height: 26px;">
          <td style="border: 1px solid #cbd5e1; text-align: center; font-family: Consolas, monospace; font-weight: bold;">${sr.itemCode || '-'}</td>
          <td style="border: 1px solid #cbd5e1; text-align: left; font-weight: 600;">${sr.itemDescription}</td>
          <td style="border: 1px solid #cbd5e1; text-align: center; font-weight: bold; color: ${sr.type === 'PA' ? '#1e40af' : '#7c3aed'};">${sr.type}</td>
          <td style="border: 1px solid #cbd5e1; text-align: center; font-family: Consolas, monospace;">${sr.fiscalQtySum}</td>
          <td style="border: 1px solid #cbd5e1; text-align: center; font-family: Consolas, monospace;">${sr.physicalQtySum}</td>
          <td style="border: 1px solid #cbd5e1; background-color: ${badgeBg}; color: ${badgeColor}; text-align: center; font-weight: 900; font-family: Consolas, monospace; font-size: 10.5pt;">
            ${signal}${sr.divergenceSum}
          </td>
          <td style="border: 1px solid #cbd5e1; background-color: ${badgeBg}; color: ${badgeColor}; text-align: center; font-weight: bold; font-size: 9pt;">
            ${isSobra ? 'SOBRA CONSOLIDADA' : 'FALTA CONSOLIDADA'}
          </td>
        </tr>
      `;
    });

    const excelHtml = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
        <head>
          <meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
          <!--[if gte mso 9]>
          <xml>
            <x:ExcelWorkbook>
              <x:ExcelWorksheets>
                <x:ExcelWorksheet>
                  <x:Name>Acompanhamento de Divergências</x:Name>
                  <x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
                </x:ExcelWorksheet>
              </x:ExcelWorksheets>
            </x:ExcelWorkbook>
          </xml>
          <![endif]-->
          <style>
            table { border-collapse: collapse; width: 100%; font-family: Calibri, 'Segoe UI', Arial, sans-serif; font-size: 9.5pt; }
            th { background-color: #f59e0b; color: #0f172a; font-weight: bold; border: 1px solid #d97706; padding: 8px 6px; text-align: center; text-transform: uppercase; font-size: 9pt; }
            td { padding: 6px 8px; vertical-align: middle; }
          </style>
        </head>
        <body>
          <table>
            <!-- Title Header identical to Platform -->
            <tr>
              <th colspan="17" style="background-color: #0f172a; color: #f59e0b; font-size: 13pt; font-weight: 900; text-align: center; height: 38px; border: 1px solid #0f172a;">
                PAU BRASIL DISTRIBUIDORA AMBEV • PAINEL DE ACOMPANHAMENTO DE SOBRAS E FALTAS
              </th>
            </tr>
            <tr>
              <td colspan="17" style="background-color: #1e293b; color: #e2e8f0; font-size: 8.5pt; text-align: center; height: 24px; border: 1px solid #1e293b;">
                Exportação Gerada em: <b>${currentDateStr}</b> | Usuário: <b>${currentUser.name}</b> | Visão: <b>${filterDesc}</b> | Modo: <b>${sobrasViewMode === 'operacional' ? 'Painel Operacional' : 'Visão Master'}</b> | Total de Ocorrências: <b>${records.length}</b>
              </td>
            </tr>
            <tr style="height: 10px;"><td colspan="17" style="border: none;"></td></tr>

            <!-- Table Columns matching Platform View Exactly -->
            <tr>
              <th style="width: 85px;">MAPA</th>
              <th style="width: 90px;">PLACA</th>
              <th style="width: 190px; text-align: left;">MOTORISTA</th>
              <th style="width: 95px;">DATA CHEGADA</th>
              <th style="width: 55px;">TIPO</th>
              <th style="width: 85px;">CÓDIGO SKU</th>
              <th style="width: 250px; text-align: left;">PRODUTO / ATIVO</th>
              <th style="width: 85px;">DESVIO</th>
              <th style="width: 80px;">SALDO FISCAL</th>
              <th style="width: 80px;">SALDO FÍSICO</th>
              <th style="width: 90px;">DIVERGÊNCIA</th>
              <th style="width: 140px;">PRAZO (30 DIAS)</th>
              <th style="width: 120px;">FLUXO DPO</th>
              <th style="width: 95px;">CLIENTE (NB)</th>
              <th style="width: 95px;">DATA ALINHADA</th>
              <th style="width: 130px; text-align: left;">DESTINO</th>
              <th style="width: 160px; text-align: left;">VALE / REGULARIZAÇÃO</th>
            </tr>

            <!-- Data Rows -->
            ${rowsHtml}

            <!-- Summary / Footer Row -->
            <tr style="background-color: #f1f5f9; height: 32px; font-weight: bold; border-top: 2px solid #0f172a;">
              <td colspan="7" style="border: 1px solid #94a3b8; text-align: right; font-weight: 900; padding-right: 12px; font-size: 10pt;">
                TOTAIS CONSOLIDADOS:
              </td>
              <td style="border: 1px solid #94a3b8; text-align: center; font-size: 8pt; color: #475569;">
                ${records.length} itens
              </td>
              <td colspan="2" style="border: 1px solid #94a3b8; text-align: right; font-weight: bold; font-size: 8.5pt;">
                Total Sobras: <span style="color: #15803d; font-weight: 900;">+${totalSobrasQtd}</span> | Faltas: <span style="color: #b91c1c; font-weight: 900;">-${totalFaltasQtd}</span>
              </td>
              <td style="border: 1px solid #94a3b8; text-align: center; font-weight: 900; font-family: Consolas, monospace; background-color: #fef3c7; color: #b45309; font-size: 11pt;">
                ${totalSobrasQtd - totalFaltasQtd > 0 ? '+' : ''}${totalSobrasQtd - totalFaltasQtd}
              </td>
              <td colspan="6" style="border: 1px solid #94a3b8; text-align: left; font-size: 8.5pt; color: #64748b;">
                Saldo Líquido da Operação
              </td>
            </tr>

            <!-- Separator -->
            <tr style="height: 25px;"><td colspan="17" style="border: none;"></td></tr>

            <!-- Secondary Dynamic Pivot Table: Consolidado por Item -->
            <tr>
              <th colspan="7" style="background-color: #1e293b; color: #f59e0b; font-size: 11pt; font-weight: bold; text-align: center; height: 30px; border: 1px solid #1e293b;">
                RESUMO CONSOLIDADO POR ITEM (TABELA DINÂMICA DE PRODUTOS E ATIVOS)
              </th>
            </tr>
            <tr>
              <th style="width: 85px;">CÓDIGO SKU</th>
              <th style="width: 250px; text-align: left;">DESCRIÇÃO DO ITEM</th>
              <th style="width: 55px;">TIPO</th>
              <th style="width: 90px;">SOMA FISCAL</th>
              <th style="width: 90px;">SOMA FÍSICO</th>
              <th style="width: 100px;">DIVERGÊNCIA LÍQUIDA</th>
              <th style="width: 150px;">STATUS CONSOLIDADO</th>
            </tr>
            ${summaryRowsHtml}
          </table>
        </body>
      </html>
    `;

    const blob = new Blob(["\uFEFF" + excelHtml], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    
    const dateFileStr = new Date().toISOString().split('T')[0];
    const filename = `acompanhamento_sobras_e_faltas_${filterDesc.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${dateFileStr}.xls`;
    
    link.setAttribute("href", url);
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const exportToPDF = () => {
    const records = getUnresolvedDiscrepancyRecords();
    if (records.length === 0) {
      alert("Nenhum item com sobras ou faltas pendentes encontrado para exportação.");
      return;
    }

    // 1. Group records by MAPA
    interface MapDiscrepancyGroup {
      map: string;
      plate: string;
      driverName: string;
      arrivalDate: string;
      auditId?: string;
      associatedVale?: Vale;
      faltas: ExportRecord[];
      sobras: ExportRecord[];
      totalFaltasQty: number;
      totalFaltasVal: number;
      totalSobrasQty: number;
      totalSobrasVal: number;
      saldoVal: number;
    }

    const mapGroupsMap = new Map<string, MapDiscrepancyGroup>();

    records.forEach(r => {
      const cleanMap = r.map ? normalizeMapCode(r.map).toUpperCase() : 'AVULSO';
      const key = cleanMap || 'AVULSO';
      
      if (!mapGroupsMap.has(key)) {
        const matchingAudit = (audits || []).find(a => normalizeMapCode(a.routeMap).toUpperCase() === key);
        const associatedVale = (vales || []).find(v => v.auditId === r.auditId || (v.routeMap && normalizeMapCode(v.routeMap).toUpperCase() === key));
        
        let driverName = r.driverName || '';
        if (!driverName || /^\d+$/.test(driverName.trim())) {
          driverName = getDriverName(matchingAudit?.driverId, cleanMap);
        }

        mapGroupsMap.set(key, {
          map: cleanMap,
          plate: r.plate || matchingAudit?.plate || 'Não informada',
          driverName: driverName || 'Motorista',
          arrivalDate: r.arrivalDate || matchingAudit?.arrivalDate || '',
          auditId: r.auditId || matchingAudit?.id,
          associatedVale,
          faltas: [],
          sobras: [],
          totalFaltasQty: 0,
          totalFaltasVal: 0,
          totalSobrasQty: 0,
          totalSobrasVal: 0,
          saldoVal: 0
        });
      }

      const group = mapGroupsMap.get(key)!;
      if (r.deviationType === 'FALTA') {
        group.faltas.push(r);
        group.totalFaltasQty += Math.abs(r.divergence);
        group.totalFaltasVal += (r.totalValue || 0);
      } else {
        group.sobras.push(r);
        group.totalSobrasQty += r.divergence;
        group.totalSobrasVal += (r.totalValue || 0);
      }
      group.saldoVal = group.totalSobrasVal - group.totalFaltasVal;
    });

    const mapGroups = Array.from(mapGroupsMap.values());

    // Sort by Date descending, then Map ascending
    mapGroups.sort((a, b) => {
      const dateA = a.arrivalDate || '';
      const dateB = b.arrivalDate || '';
      if (dateA !== dateB) return dateB.localeCompare(dateA);
      return a.map.localeCompare(b.map, undefined, { numeric: true });
    });

    // Metrics across all maps
    let totalGeralFaltasQty = 0;
    let totalGeralFaltasVal = 0;
    let totalGeralSobrasQty = 0;
    let totalGeralSobrasVal = 0;
    let totalPAFaltasVal = 0;
    let totalAGFaltasVal = 0;
    let totalPASobrasVal = 0;
    let totalAGSobrasVal = 0;

    mapGroups.forEach(g => {
      totalGeralFaltasQty += g.totalFaltasQty;
      totalGeralFaltasVal += g.totalFaltasVal;
      totalGeralSobrasQty += g.totalSobrasQty;
      totalGeralSobrasVal += g.totalSobrasVal;

      g.faltas.forEach(f => {
        if (f.type === 'PA') totalPAFaltasVal += (f.totalValue || 0);
        else totalAGFaltasVal += (f.totalValue || 0);
      });
      g.sobras.forEach(s => {
        if (s.type === 'PA') totalPASobrasVal += (s.totalValue || 0);
        else totalAGSobrasVal += (s.totalValue || 0);
      });
    });

    const saldoLiquidoGeral = totalGeralSobrasVal - totalGeralFaltasVal;

    // Filter labels
    let periodoLabel = 'Todas as Datas Registradas';
    if (filterDate) {
      periodoLabel = `Data: ${formatDateBR(filterDate)}`;
    } else if (filterStartDate && filterEndDate) {
      periodoLabel = `Período: ${formatDateBR(filterStartDate)} até ${formatDateBR(filterEndDate)}`;
    } else if (filterStartDate) {
      periodoLabel = `A partir de: ${formatDateBR(filterStartDate)}`;
    } else if (filterEndDate) {
      periodoLabel = `Até: ${formatDateBR(filterEndDate)}`;
    }

    const scopeLabel = subTabDivergencias === 'all'
      ? 'PRODUTOS ACABADOS (P.A.) & ATIVOS DE GIRO (A.G.)'
      : subTabDivergencias === 'pa'
      ? 'PRODUTOS ACABADOS (P.A.)'
      : 'ATIVOS DE GIRO (A.G.)';

    const desvioFilterLabel = filterType === 'all' 
      ? 'SOBRAS E FALTAS' 
      : filterType === 'sobra' 
      ? 'APENAS SOBRAS' 
      : 'APENAS FALTAS';

    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    let currentY = 12;
    let pageNum = 1;

    const drawHeader = (pageNumber: number) => {
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text("PAU BRASIL DISTRIBUIDORA LTDA", 10, currentY);

      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text("Gestão Logística de Retorno • Unidade Guarabira/PB • CD 04", 10, currentY + 4);

      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(180, 83, 9);
      doc.text(`RELATÓRIO CONSOLIDADO DE SOBRAS & FALTAS POR MAPA E MOTORISTA • ${desvioFilterLabel} • ${periodoLabel.toUpperCase()}`, 10, currentY + 9);

      // Right header
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      const nowFormatted = new Date().toLocaleString('pt-BR');
      doc.text(`Emissão: ${nowFormatted} | Pág. ${pageNumber}`, 287, currentY, { align: 'right' });
      doc.text(`Operador: ${currentUser.name || 'Fiscal'} | Escopo: ${scopeLabel}`, 287, currentY + 4, { align: 'right' });

      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.6);
      doc.line(10, currentY + 11, 287, currentY + 11);

      currentY += 15;
    };

    drawHeader(1);

    // KPI Summary Scorecards (Page 1)
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(10, currentY, 52, 14, 1.5, 1.5, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(10, currentY, 52, 14, 1.5, 1.5, 'S');
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("MAPAS ANALISADOS", 13, currentY + 4);
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(`${mapGroups.length} mapas auditados`, 13, currentY + 10);

    // Card 2: Faltas
    doc.setFillColor(254, 242, 242);
    doc.roundedRect(66, currentY, 52, 14, 1.5, 1.5, 'F');
    doc.setDrawColor(248, 113, 113);
    doc.roundedRect(66, currentY, 52, 14, 1.5, 1.5, 'S');
    doc.setFontSize(7);
    doc.setTextColor(185, 28, 28);
    doc.text("FALTAS IDENTIFICADAS (-)", 69, currentY + 4);
    doc.setFontSize(9);
    doc.text(`-${totalGeralFaltasQty} vol. | R$ ${totalGeralFaltasVal.toFixed(2)}`, 69, currentY + 10);

    // Card 3: Sobras
    doc.setFillColor(240, 253, 244);
    doc.roundedRect(122, currentY, 52, 14, 1.5, 1.5, 'F');
    doc.setDrawColor(134, 239, 172);
    doc.roundedRect(122, currentY, 52, 14, 1.5, 1.5, 'S');
    doc.setFontSize(7);
    doc.setTextColor(21, 128, 61);
    doc.text("SOBRAS IDENTIFICADAS (+)", 125, currentY + 4);
    doc.setFontSize(9);
    doc.text(`+${totalGeralSobrasQty} vol. | R$ ${totalGeralSobrasVal.toFixed(2)}`, 125, currentY + 10);

    // Card 4: Saldo Líquido Operacional
    const isPositivo = saldoLiquidoGeral >= 0;
    doc.setFillColor(isPositivo ? 254 : 255, isPositivo ? 243 : 241, isPositivo ? 199 : 242);
    doc.roundedRect(178, currentY, 52, 14, 1.5, 1.5, 'F');
    doc.setDrawColor(isPositivo ? 251 : 248, isPositivo ? 191 : 113, isPositivo ? 36 : 113);
    doc.roundedRect(178, currentY, 52, 14, 1.5, 1.5, 'S');
    doc.setFontSize(7);
    doc.setTextColor(isPositivo ? 146 : 185, isPositivo ? 64 : 28, isPositivo ? 14 : 28);
    doc.text("SALDO LÍQUIDO OPERACIONAL", 181, currentY + 4);
    doc.setFontSize(9.5);
    doc.text(`R$ ${saldoLiquidoGeral.toFixed(2)}`, 181, currentY + 10);

    // Card 5: Total Itens Divergentes
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(234, currentY, 53, 14, 1.5, 1.5, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(234, currentY, 53, 14, 1.5, 1.5, 'S');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text("OCORRÊNCIAS REGISTRADAS", 237, currentY + 4);
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(`${records.length} itens divergentes`, 237, currentY + 10);

    currentY += 17;

    // Visual Charts / Proportion bars
    const sumFaltasSobras = (totalGeralFaltasVal + totalGeralSobrasVal) || 1;
    const faltasPct = ((totalGeralFaltasVal / sumFaltasSobras) * 100);
    const sobrasPct = ((totalGeralSobrasVal / sumFaltasSobras) * 100);

    // Chart Box 1: Sobras vs Faltas
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(10, currentY, 135, 16, 1.5, 1.5, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(10, currentY, 135, 16, 1.5, 1.5, 'S');

    doc.setFont("Helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(30, 41, 59);
    doc.text("PROPORÇÃO FINANCEIRA (SOBRAS vs FALTAS)", 14, currentY + 3.8);

    const barX = 14;
    const barY = currentY + 5.5;
    const barW = 127;
    const barH = 4.2;

    doc.setFillColor(226, 232, 240);
    doc.roundedRect(barX, barY, barW, barH, 1, 1, 'F');

    const sobrasBarW = (barW * sobrasPct) / 100;
    if (sobrasBarW > 0) {
      doc.setFillColor(16, 185, 129);
      doc.roundedRect(barX, barY, sobrasBarW, barH, 1, 1, 'F');
    }
    const faltasBarW = (barW * faltasPct) / 100;
    if (faltasBarW > 0) {
      doc.setFillColor(239, 68, 68);
      doc.roundedRect(barX + sobrasBarW, barY, faltasBarW, barH, 1, 1, 'F');
    }

    doc.setFontSize(6.5);
    doc.setFillColor(16, 185, 129);
    doc.rect(14, currentY + 11.5, 2.5, 2.5, 'F');
    doc.setFont("Helvetica", "bold");
    doc.setTextColor(4, 120, 87);
    doc.text(`Sobras: R$ ${totalGeralSobrasVal.toFixed(2)} (${sobrasPct.toFixed(1)}%)`, 18, currentY + 13.5);

    doc.setFillColor(239, 68, 68);
    doc.rect(75, currentY + 11.5, 2.5, 2.5, 'F');
    doc.setTextColor(185, 28, 28);
    doc.text(`Faltas: R$ ${totalGeralFaltasVal.toFixed(2)} (${faltasPct.toFixed(1)}%)`, 79, currentY + 13.5);

    // Chart Box 2: PA vs AG Desvios
    const sumPaAg = (totalPAFaltasVal + totalAGFaltasVal + totalPASobrasVal + totalAGSobrasVal) || 1;
    const totalPAAll = totalPAFaltasVal + totalPASobrasVal;
    const totalAGAll = totalAGFaltasVal + totalAGSobrasVal;
    const paPct = ((totalPAAll / sumPaAg) * 100);
    const agPct = ((totalAGAll / sumPaAg) * 100);

    doc.setFillColor(248, 250, 252);
    doc.roundedRect(150, currentY, 137, 16, 1.5, 1.5, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(150, currentY, 137, 16, 1.5, 1.5, 'S');

    doc.setFont("Helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(30, 41, 59);
    doc.text("SEGREGADO POR CATEGORIA (P.A. BEBIDAS vs A.G. ATIVOS)", 154, currentY + 3.8);

    const sBarX = 154;
    const sBarY = currentY + 5.5;
    const sBarW = 129;

    doc.setFillColor(226, 232, 240);
    doc.roundedRect(sBarX, sBarY, sBarW, barH, 1, 1, 'F');

    const paW = (sBarW * paPct) / 100;
    if (paW > 0) {
      doc.setFillColor(37, 99, 235);
      doc.roundedRect(sBarX, sBarY, paW, barH, 1, 1, 'F');
    }
    const agW = (sBarW * agPct) / 100;
    if (agW > 0) {
      doc.setFillColor(147, 51, 234);
      doc.roundedRect(sBarX + paW, sBarY, agW, barH, 1, 1, 'F');
    }

    doc.setFontSize(6.5);
    doc.setFillColor(37, 99, 235);
    doc.rect(154, currentY + 11.5, 2.5, 2.5, 'F');
    doc.setFont("Helvetica", "bold");
    doc.setTextColor(30, 64, 175);
    doc.text(`P.A.: R$ ${totalPAAll.toFixed(2)} (${paPct.toFixed(1)}%)`, 158, currentY + 13.5);

    doc.setFillColor(147, 51, 234);
    doc.rect(215, currentY + 11.5, 2.5, 2.5, 'F');
    doc.setTextColor(126, 34, 206);
    doc.text(`A.G.: R$ ${totalAGAll.toFixed(2)} (${agPct.toFixed(1)}%)`, 219, currentY + 13.5);

    currentY += 19;

    // Helper to draw Faltas Table Header
    const drawFaltasTableHeader = () => {
      doc.setFillColor(254, 242, 242);
      doc.rect(10, currentY, 277, 6, 'F');
      doc.setDrawColor(252, 165, 165);
      doc.line(10, currentY, 277, currentY);
      doc.line(10, currentY + 6, 277, currentY + 6);

      doc.setFont("Helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(185, 28, 28);

      doc.text("CÓDIGO", 12, currentY + 4.2);
      doc.text("DESCRIÇÃO DO PRODUTO / ATIVO COM FALTA", 34, currentY + 4.2);
      doc.text("TIPO", 155, currentY + 4.2);
      doc.text("QTD FISCAL", 174, currentY + 4.2, { align: 'right' });
      doc.text("QTD FÍSICA", 198, currentY + 4.2, { align: 'right' });
      doc.text("DIFERENÇA (FALTA)", 230, currentY + 4.2, { align: 'right' });
      doc.text("VALOR TOTAL (R$)", 284, currentY + 4.2, { align: 'right' });

      currentY += 6;
    };

    // Helper to draw Sobras Table Header
    const drawSobrasTableHeader = () => {
      doc.setFillColor(240, 253, 244);
      doc.rect(10, currentY, 277, 6, 'F');
      doc.setDrawColor(187, 247, 208);
      doc.line(10, currentY, 277, currentY);
      doc.line(10, currentY + 6, 277, currentY + 6);

      doc.setFont("Helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(21, 128, 61);

      doc.text("CÓDIGO", 12, currentY + 4.2);
      doc.text("DESCRIÇÃO DO ITEM SOBRANTE NO VEÍCULO", 34, currentY + 4.2);
      doc.text("TIPO", 155, currentY + 4.2);
      doc.text("QTD FISCAL", 174, currentY + 4.2, { align: 'right' });
      doc.text("QTD FÍSICA", 198, currentY + 4.2, { align: 'right' });
      doc.text("DIFERENÇA (SOBRA)", 230, currentY + 4.2, { align: 'right' });
      doc.text("VALOR ESTIMADO (R$)", 284, currentY + 4.2, { align: 'right' });

      currentY += 6;
    };

    // Render Map by Map
    mapGroups.forEach((group) => {
      const dateFormatted = group.arrivalDate ? formatDateBR(group.arrivalDate) : 'Data Não Informada';

      // Estimate height needed for map header + table
      if (currentY + 32 > 190) {
        doc.addPage();
        currentY = 12;
        pageNum++;
        drawHeader(pageNum);
      }

      // Map Container Header Card
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(10, currentY, 277, 8.5, 1, 1, 'F');
      doc.setDrawColor(148, 163, 184);
      doc.roundedRect(10, currentY, 277, 8.5, 1, 1, 'S');

      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(`MAPA: ${group.map}   |   PLACA: ${group.plate}   |   DATA: ${dateFormatted}   |   MOTORISTA RESPONSÁVEL: ${group.driverName.toUpperCase()}`, 13, currentY + 4);

      // Financial balance summary line
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(6.8);
      doc.setTextColor(71, 85, 105);
      const valeInfoStr = group.associatedVale ? `Vale Emitido: #${group.associatedVale.id.slice(-6)} (R$ ${Number(group.associatedVale.valor).toFixed(2)})` : 'Sem vale gerado';
      doc.text(`Faltas: -${group.totalFaltasQty} vol. (R$ ${group.totalFaltasVal.toFixed(2)})   |   Sobras: +${group.totalSobrasQty} vol. (R$ ${group.totalSobrasVal.toFixed(2)})   |   Saldo Líquido do Mapa: R$ ${group.saldoVal.toFixed(2)}   |   ${valeInfoStr}`, 13, currentY + 7.2);

      currentY += 9.5;

      // Section 1: FALTAS DO MAPA
      if (filterType !== 'sobra') {
        doc.setFillColor(254, 242, 242);
        doc.rect(10, currentY, 277, 4.8, 'F');
        doc.setTextColor(185, 28, 28);
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(7);
        doc.text(`FALTAS REGISTRADAS NO VEÍCULO (${group.faltas.length} itens • R$ ${group.totalFaltasVal.toFixed(2)}):`, 12, currentY + 3.4);
        currentY += 4.8;

        if (group.faltas.length > 0) {
          drawFaltasTableHeader();

          group.faltas.forEach(f => {
            if (currentY + 5.5 > 190) {
              doc.addPage();
              currentY = 12;
              pageNum++;
              drawHeader(pageNum);
              drawFaltasTableHeader();
            }

            doc.setFont("Courier", "bold");
            doc.setFontSize(7);
            doc.setTextColor(15, 23, 42);
            doc.text(String(f.itemCode), 12, currentY + 3.8);

            doc.setFont("Helvetica", "normal");
            doc.setFontSize(7);
            doc.setTextColor(30, 41, 59);
            const descClamped = f.itemDescription.length > 60 ? f.itemDescription.substring(0, 60) + '...' : f.itemDescription;
            doc.text(descClamped, 34, currentY + 3.8);

            doc.setFont("Helvetica", "bold");
            doc.setFontSize(6.5);
            doc.text(f.type, 155, currentY + 3.8);

            doc.setFont("Helvetica", "normal");
            doc.setFontSize(7);
            doc.text(`${f.fiscalQty} ${f.unit}`, 174, currentY + 3.8, { align: 'right' });
            doc.text(`${f.physicalQty} ${f.unit}`, 198, currentY + 3.8, { align: 'right' });

            doc.setFont("Helvetica", "bold");
            doc.setTextColor(220, 38, 38);
            doc.text(`${f.divergence} ${f.unit}`, 230, currentY + 3.8, { align: 'right' });

            doc.setFont("Courier", "bold");
            doc.setTextColor(185, 28, 28);
            doc.setFontSize(7.5);
            doc.text(`R$ ${(f.totalValue || 0).toFixed(2)}`, 284, currentY + 3.8, { align: 'right' });

            doc.setDrawColor(241, 245, 249);
            doc.line(10, currentY + 5.2, 287, currentY + 5.2);
            currentY += 5.2;
          });

          // Subtotal Faltas
          doc.setFillColor(248, 250, 252);
          doc.rect(10, currentY, 277, 5.5, 'F');
          doc.setDrawColor(226, 232, 240);
          doc.line(10, currentY + 5.5, 287, currentY + 5.5);

          doc.setFont("Helvetica", "bold");
          doc.setFontSize(7);
          doc.setTextColor(15, 23, 42);
          doc.text(`SUBTOTAL FALTAS MAPA ${group.map}:`, 12, currentY + 3.8);

          doc.setTextColor(220, 38, 38);
          doc.text(`-${group.totalFaltasQty} vol.`, 230, currentY + 3.8, { align: 'right' });

          doc.setFont("Courier", "bold");
          doc.setFontSize(8);
          doc.text(`R$ ${group.totalFaltasVal.toFixed(2)}`, 284, currentY + 3.8, { align: 'right' });
          currentY += 6.5;
        } else {
          doc.setFont("Helvetica", "italic");
          doc.setFontSize(7);
          doc.setTextColor(148, 163, 184);
          doc.text("✓ Nenhuma falta registrada na conferência física deste mapa.", 12, currentY + 4);
          currentY += 6;
        }
      }

      // Section 2: SOBRAS DO MAPA
      if (filterType !== 'falta') {
        if (currentY + 18 > 190) {
          doc.addPage();
          currentY = 12;
          pageNum++;
          drawHeader(pageNum);
        }

        doc.setFillColor(236, 253, 245);
        doc.rect(10, currentY, 277, 4.8, 'F');
        doc.setTextColor(6, 95, 70);
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(7);
        doc.text(`SOBRAS REGISTRADAS NO VEÍCULO (${group.sobras.length} itens • R$ ${group.totalSobrasVal.toFixed(2)}):`, 12, currentY + 3.4);
        currentY += 4.8;

        if (group.sobras.length > 0) {
          drawSobrasTableHeader();

          group.sobras.forEach(s => {
            if (currentY + 5.5 > 190) {
              doc.addPage();
              currentY = 12;
              pageNum++;
              drawHeader(pageNum);
              drawSobrasTableHeader();
            }

            doc.setFont("Courier", "bold");
            doc.setFontSize(7);
            doc.setTextColor(15, 23, 42);
            doc.text(String(s.itemCode), 12, currentY + 3.8);

            doc.setFont("Helvetica", "normal");
            doc.setFontSize(7);
            doc.setTextColor(30, 41, 59);
            const descClamped = s.itemDescription.length > 60 ? s.itemDescription.substring(0, 60) + '...' : s.itemDescription;
            doc.text(descClamped, 34, currentY + 3.8);

            doc.setFont("Helvetica", "bold");
            doc.setFontSize(6.5);
            doc.text(s.type, 155, currentY + 3.8);

            doc.setFont("Helvetica", "normal");
            doc.setFontSize(7);
            doc.text(`${s.fiscalQty} ${s.unit}`, 174, currentY + 3.8, { align: 'right' });
            doc.text(`${s.physicalQty} ${s.unit}`, 198, currentY + 3.8, { align: 'right' });

            doc.setFont("Helvetica", "bold");
            doc.setTextColor(5, 150, 105);
            doc.text(`+${s.divergence} ${s.unit}`, 230, currentY + 3.8, { align: 'right' });

            doc.setFont("Courier", "bold");
            doc.setTextColor(4, 120, 87);
            doc.setFontSize(7.5);
            doc.text(`R$ ${(s.totalValue || 0).toFixed(2)}`, 284, currentY + 3.8, { align: 'right' });

            doc.setDrawColor(241, 245, 249);
            doc.line(10, currentY + 5.2, 287, currentY + 5.2);
            currentY += 5.2;
          });

          // Subtotal Sobras
          doc.setFillColor(240, 253, 244);
          doc.rect(10, currentY, 277, 5.5, 'F');
          doc.setDrawColor(187, 247, 208);
          doc.line(10, currentY + 5.5, 287, currentY + 5.5);

          doc.setFont("Helvetica", "bold");
          doc.setFontSize(7);
          doc.setTextColor(6, 95, 70);
          doc.text(`SUBTOTAL SOBRAS MAPA ${group.map}:`, 12, currentY + 3.8);

          doc.text(`+${group.totalSobrasQty} vol.`, 230, currentY + 3.8, { align: 'right' });

          doc.setFont("Courier", "bold");
          doc.setFontSize(8);
          doc.text(`R$ ${group.totalSobrasVal.toFixed(2)}`, 284, currentY + 3.8, { align: 'right' });
          currentY += 7.5;
        } else {
          doc.setFont("Helvetica", "italic");
          doc.setFontSize(7);
          doc.setTextColor(148, 163, 184);
          doc.text("✓ Nenhuma sobra registrada na conferência física deste mapa.", 12, currentY + 4);
          currentY += 6;
        }
      }

      currentY += 4;
    });

    // Grand Totals Summary Row across all maps
    if (currentY + 16 > 185) {
      doc.addPage();
      currentY = 12;
      pageNum++;
      drawHeader(pageNum);
    }

    doc.setFillColor(241, 245, 249);
    doc.rect(10, currentY, 277, 9, 'F');
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.5);
    doc.rect(10, currentY, 277, 9, 'S');

    doc.setFont("Helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(`TOTAIS GERAIS CONSOLIDADOS (${mapGroups.length} MAPAS AUDITADOS):`, 12, currentY + 5.5);

    doc.setFont("Courier", "bold");
    doc.setTextColor(185, 28, 28);
    doc.text(`Faltas: R$ ${totalGeralFaltasVal.toFixed(2)} (-${totalGeralFaltasQty} vol.)`, 98, currentY + 5.5);

    doc.setTextColor(4, 120, 87);
    doc.text(`Sobras: R$ ${totalGeralSobrasVal.toFixed(2)} (+${totalGeralSobrasQty} vol.)`, 160, currentY + 5.5);

    doc.setFontSize(9);
    doc.setTextColor(isPositivo ? 146 : 185, isPositivo ? 64 : 28, isPositivo ? 14 : 28);
    doc.text(`Saldo: R$ ${saldoLiquidoGeral.toFixed(2)}`, 284, currentY + 5.5, { align: 'right' });

    currentY += 15;

    // Signatures Section
    if (currentY + 25 > 195) {
      doc.addPage();
      currentY = 15;
    }

    const sigY = currentY + 12;

    // Sig 1
    doc.setDrawColor(71, 85, 105);
    doc.line(20, sigY, 90, sigY);
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(currentUser.name || 'Fiscal de Logística', 55, sigY + 4, { align: 'center' });
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("Fiscal de Logística (Emissão / Aferição)", 55, sigY + 7.5, { align: 'center' });

    // Sig 2
    doc.line(113, sigY, 183, sigY);
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text("Elisson Minervino", 148, sigY + 4, { align: 'center' });
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("Gestão de Logística (Aprovação)", 148, sigY + 7.5, { align: 'center' });

    // Sig 3
    doc.line(206, sigY, 276, sigY);
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text("Conferência de Retorno / CD", 241, sigY + 4, { align: 'center' });
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("Validação Física / DPO", 241, sigY + 7.5, { align: 'center' });

    const filterDesc = subTabDivergencias === 'all' ? 'geral' : subTabDivergencias === 'pa' ? 'pa' : 'ag';
    const dateStr = new Date().toISOString().split('T')[0];
    doc.save(`relatorio_sobras_e_faltas_por_mapa_${filterDesc}_${dateStr}.pdf`);
  };

  // Reopening handlers for Auxiliar de Logística, Gestor and Financeiro
  const handleExecuteReopening = (auditId: string, customJustification?: string) => {
    const targetAudit = audits.find(a => a.id === auditId);
    if (!targetAudit) return;

    if (currentUser.role !== 'auxiliar_logistica' && currentUser.role !== 'financeiro' && currentUser.role !== 'gestor') {
      alert("Você não tem permissão para reabrir mapas.");
      return;
    }

    const note = (customJustification || reopeningJustificationText).trim() || targetAudit.reopeningJustification || 'Reabertura de mapa solicitada para conciliação fiscal';

    requestConfirm(
      "🔓 Confirmar Reabertura do Mapa?",
      `Tem certeza que deseja reabrir o mapa ${targetAudit.routeMap}? Ele retornará imediatamente para a coluna "Aguardando Conciliação" para conferência e conciliação fiscal.`,
      async () => {
        const now = new Date().toISOString();
        const userRoleTitle = currentUser.role === 'auxiliar_logistica' 
          ? 'Auxiliar de Logística' 
          : currentUser.role === 'gestor' 
            ? 'Gestor' 
            : 'Financeiro';

        let updatedTargetAudit: AuditSession | null = null;
        const updatedAudits = audits.map(audit => {
          if (audit.id === auditId) {
            const updatedHistory = [
              ...(audit.history || []),
              {
                timestamp: now,
                action: `Mapa Reaberto por ${currentUser.name} (${userRoleTitle})`,
                user: currentUser.name,
                details: `Motivo da Reabertura: ${note}`
              }
            ];
              updatedTargetAudit = {
              ...audit,
              status: 'conferido_fisico' as const,
              reopeningRequested: false,
              reopeningRequestDate: undefined,
              reopeningRequestUser: undefined,
              reopened: true,
              reopenedAt: now,
              reopenedBy: currentUser.name,
              reopeningJustification: note,
              pdfDownloaded: false,
              surplusFlowStatus: undefined,
              surplusActionStatus: undefined,
              deficitActionStatus: undefined,
              financeiroCiente: false,
              closedAt: undefined,
              baixaConcluida: false,
              history: updatedHistory,
              updatedAt: now,
              lastUpdatedBy: currentUser.name
            };
            return updatedTargetAudit;
          }
          return audit;
        });

        let updatedAlerts = [...fiscalAlerts];
        const newAlert: FiscalAlert = {
          id: 'al_reopen_done_' + Date.now(),
          routeMap: targetAudit.routeMap,
          plate: targetAudit.plate,
          status: 'conferido_fisico',
          timestamp: now,
          read: false,
          title: `🔓 Mapa ${targetAudit.routeMap} Reaberto`,
          message: `O mapa ${targetAudit.routeMap} foi reaberto por ${currentUser.name} (${userRoleTitle}) e retornou para "Aguardando Conciliação".`,
          targetRole: 'auxiliar_logistica'
        };
        updatedAlerts = [newAlert, ...updatedAlerts];

        const matchedUpdatedRoutes: ImportedRoute[] = [];
        let nextRoutes = importedRoutes;
        if (onSaveImportedRoutes && importedRoutes) {
          const targetNorm = normalizeMapCode(targetAudit.routeMap).toUpperCase();
          const targetUpper = targetAudit.routeMap.trim().toUpperCase();
          const targetDateNorm = getAuditBoardDate(targetAudit);
          nextRoutes = importedRoutes.map(r => {
            const rNorm = normalizeMapCode(r.routeMap).toUpperCase();
            const rUpper = r.routeMap.trim().toUpperCase();
            const isMapMatched = rNorm === targetNorm || rUpper === targetUpper ||
              (targetAudit.unifiedMaps && targetAudit.unifiedMaps.some(m => normalizeMapCode(m).toUpperCase() === rNorm || m.trim().toUpperCase() === rUpper));
            if (!isMapMatched) return r;
            const rDateNorm = getRouteBoardDate(r);
            if (targetDateNorm && rDateNorm && rDateNorm !== targetDateNorm) return r;
            const updatedRoute: ImportedRoute = { ...r, status: 'em_analise' as const, updatedAt: now };
            matchedUpdatedRoutes.push(updatedRoute);
            return updatedRoute;
          });
        }

        // Apply state & lock local write timestamps immediately before Firestore async flush
        onSaveAudits(updatedAudits);
        if (onSaveImportedRoutes && importedRoutes) {
          onSaveImportedRoutes(nextRoutes);
        }
        if (onSaveAlerts) {
          onSaveAlerts(updatedAlerts);
        }

        if (isClientFirebaseActive() && updatedTargetAudit) {
          const batchOps: Array<{ colName: string; item: any }> = [
            { colName: 'audits', item: updatedTargetAudit },
            { colName: 'fiscalAlerts', item: newAlert }
          ];
          matchedUpdatedRoutes.forEach(r => batchOps.push({ colName: 'importedRoutes', item: r }));
          await saveTargetedBatchToFirestore(batchOps, 6000);
        }

        setSelectedHistoryAudit(null);
        if (onTabChange) {
          onTabChange('reconciliacao');
        }
        setReopeningJustificationText('');
        alert(`O mapa ${targetAudit.routeMap} foi reaberto com sucesso e já está no topo de "Aguardando Conciliação"!`);
      }
    );
  };

  const handleRequestReopening = (auditId: string) => {
    if (!reopeningJustificationText.trim()) {
      alert("Por favor, preencha a justificativa para solicitar a reabertura.");
      return;
    }

    const updatedAudits = audits.map(audit => {
      if (audit.id === auditId) {
        const updatedHistory = [
          ...(audit.history || []),
          {
            timestamp: new Date().toISOString(),
            action: `Solicitou Reabertura do Mapa`,
            user: currentUser.name,
            details: `Justificativa: ${reopeningJustificationText.trim()}`
          }
        ];
        return {
          ...audit,
          reopeningRequested: true,
          reopeningJustification: reopeningJustificationText.trim(),
          reopeningRequestDate: new Date().toISOString(),
          reopeningRequestUser: currentUser.name,
          history: updatedHistory,
          updatedAt: new Date().toISOString(),
          lastUpdatedBy: currentUser.name
        };
      }
      return audit;
    });

    let updatedAlerts = [...fiscalAlerts];
    const targetAudit = audits.find(a => a.id === auditId);
    if (targetAudit) {
      const newAlert: FiscalAlert = {
        id: 'al_reopen_' + Date.now(),
        routeMap: targetAudit.routeMap,
        plate: targetAudit.plate,
        status: 'outros',
        timestamp: new Date().toISOString(),
        read: false,
        title: `🔓 Solicitação de Reabertura`,
        message: `${currentUser.name} solicitou a reabertura do mapa ${targetAudit.routeMap}. Justificativa: ${reopeningJustificationText.trim()}`,
        targetRole: 'financeiro'
      };
      updatedAlerts = [newAlert, ...updatedAlerts];
    }

    onSaveAudits(updatedAudits);
    if (onSaveAlerts) {
      onSaveAlerts(updatedAlerts);
    }

    const currentSelected = updatedAudits.find(a => a.id === auditId);
    if (currentSelected) {
      setSelectedHistoryAudit(currentSelected);
    }

    setReopeningJustificationText('');
    alert("Solicitação de reabertura registrada com sucesso!");
  };

  const handleApproveReopening = (auditId: string) => {
    const targetAudit = audits.find(a => a.id === auditId);
    if (!targetAudit) return;

    if (currentUser.role !== 'auxiliar_logistica' && currentUser.role !== 'financeiro' && currentUser.role !== 'gestor') {
      alert("Você não tem permissão para reabrir mapas.");
      return;
    }

    handleExecuteReopening(auditId, targetAudit.reopeningJustification);
  };

  const handleRejectReopening = (auditId: string) => {
    const targetAudit = audits.find(a => a.id === auditId);
    if (!targetAudit) return;

    if (currentUser.role !== 'auxiliar_logistica' && currentUser.role !== 'financeiro' && currentUser.role !== 'gestor') {
      alert("Você não tem permissão para recusar reaberturas.");
      return;
    }

    requestConfirm(
      "❌ Recusar Reabertura?",
      `Deseja recusar o pedido de reabertura do mapa ${targetAudit.routeMap}?`,
      () => {
        const userRoleTitle = currentUser.role === 'auxiliar_logistica' 
          ? 'Auxiliar de Logística' 
          : currentUser.role === 'gestor' 
            ? 'Gestor' 
            : 'Financeiro';

        const updatedAudits = audits.map(audit => {
          if (audit.id === auditId) {
            const updatedHistory = [
              ...(audit.history || []),
              {
                timestamp: new Date().toISOString(),
                action: `Reabertura Recusada por ${currentUser.name} (${userRoleTitle})`,
                user: currentUser.name,
                details: `Recusado`
              }
            ];
            return {
              ...audit,
              reopeningRequested: false,
              history: updatedHistory,
              updatedAt: new Date().toISOString(),
              lastUpdatedBy: currentUser.name
            };
          }
          return audit;
        });

        onSaveAudits(updatedAudits);

        const currentSelected = updatedAudits.find(a => a.id === auditId);
        if (currentSelected) {
          setSelectedHistoryAudit(currentSelected);
        }

        alert(`A solicitação de reabertura do mapa ${targetAudit.routeMap} foi recusada.`);
      }
    );
  };

  const handleAcknowledgePromax = (auditId: string) => {
    const targetAudit = audits.find(a => a.id === auditId);
    if (!targetAudit) return;

    const updatedAudits = audits.map(audit => {
      if (audit.id === auditId) {
        const updatedHistory = [
          ...(audit.history || []),
          {
            timestamp: new Date().toISOString(),
            action: `Ciente Fechamento Promax`,
            user: currentUser.name,
            details: `Financeiro marcou o mapa ${audit.routeMap} como ciente do fechamento no Promax.`
          }
        ];
        return {
          ...audit,
          financeiroCiente: true,
          history: updatedHistory,
          updatedAt: new Date().toISOString(),
          lastUpdatedBy: currentUser.name
        };
      }
      return audit;
    });

    onSaveAudits(updatedAudits);
    
    if (selectedHistoryAudit && selectedHistoryAudit.id === auditId) {
      const updatedSelected = updatedAudits.find(a => a.id === auditId);
      if (updatedSelected) {
        setSelectedHistoryAudit(updatedSelected);
      }
    }

    alert(`Sucesso! Mapa ${targetAudit.routeMap} marcado como ciente de fechamento no Promax.`);
  };

  const getPhotoBase64 = async (photoUrl: string): Promise<string | null> => {
    if (!photoUrl) return null;
    if (photoUrl.startsWith('data:')) {
      return photoUrl;
    }
    const controller = new AbortController();
    const timeoutPromise = new Promise<null>((resolve) => {
      setTimeout(() => {
        controller.abort();
        resolve(null);
      }, 3500);
    });

    const workPromise = (async (): Promise<string | null> => {
      try {
        const res = await fetch(photoUrl, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP error ${res.status}`);
        const blob = await res.blob();
        return await new Promise<string | null>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        });
      } catch (err) {
        console.warn(`Error converting URL to base64: ${photoUrl}`, err);
        return null;
      }
    })();

    return Promise.race([workPromise, timeoutPromise]);
  };

  const downloadSingleAuditPDF = async (audit: AuditSession, returnDoc: boolean = false): Promise<any> => {
    try {
      // Load photos from ImageDB with strict 1s timeout to prevent hanging
      const photos = await Promise.race([
        ImageDB.getPhotosByAudit(audit.id),
        new Promise<PhotoRecord[]>((resolve) => setTimeout(() => resolve([]), 1000))
      ]).catch(() => [] as PhotoRecord[]);
      
      const rawArrival = String(audit.arrivalDate || new Date().toISOString().split('T')[0]).trim();
      const formattedDate = rawArrival.includes('-') && rawArrival.split('-').length === 3
        ? (() => { const [year, month, day] = rawArrival.split('-'); return `${day}-${month}-${year}`; })()
        : rawArrival.replace(/\//g, '-');
      
      // Naming convention: 11111 - OXO0542 - 05-07-2026.pdf (sanitize any slashes from unified/custom names)
      const safeMapName = String(audit.routeMap || 'MAPA').replace(/[\/\\:*?"<>|]/g, '_');
      const safePlateName = String(audit.plate || 'SEM_PLACA').replace(/[\/\\:*?"<>|]/g, '_');
      const filename = `${safeMapName} - ${safePlateName} - ${formattedDate}.pdf`;
      
      const doc = new jsPDF();
      
      let currentY = 15;
      const checkPageBreak = (neededHeight: number) => {
        if (currentY + neededHeight > 275) {
          doc.addPage();
          currentY = 15;
          return true;
        }
        return false;
      };

      // 1. BRANDED HEADER
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42); // slate-900
      doc.text("PAU BRASIL DISTRIBUIDORA DE BEBIDAS LTDA", 14, currentY);
      currentY += 5;
      
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139); // slate-500
      doc.text("Guarabira / PB - CEP: 58200-000 | Fone: (83) 3271-1000", 14, currentY);
      currentY += 4;
      doc.text("CONTROLE DE ACURACIDADE - PACOTE PREJUÍZO (LOGÍSTICA)", 14, currentY);
      currentY += 4;
      
      // Line divider
      doc.setDrawColor(203, 213, 225); // slate-300
      doc.setLineWidth(0.5);
      doc.line(14, currentY, 196, currentY);
      currentY += 8;
      
      // Title
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(`RELATÓRIO OPERACIONAL DE RETORNO DE ROTA`, 14, currentY);
      currentY += 6;
      
      // Metadata Box
      doc.setDrawColor(226, 232, 240); // slate-200
      doc.setFillColor(248, 250, 252); // slate-50
      doc.rect(14, currentY, 182, 34, "FD");
      
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      
      // Metadata lines inside the box
      doc.text(`Mapa de Rota:`, 18, currentY + 6);
      doc.text(`Placa do Carro:`, 18, currentY + 12);
      doc.text(`Motorista:`, 18, currentY + 18);
      doc.text(`Ajudante:`, 18, currentY + 24);
      doc.text(`Período Auditoria:`, 18, currentY + 30);
      
      doc.setFont("Helvetica", "bold");
      doc.setTextColor(15, 23, 42);
      doc.text(`${audit.routeMap}`, 48, currentY + 6);
      doc.text(`${audit.plate}`, 48, currentY + 12);
      doc.text(`${getDriverName(audit.driverId)}`, 48, currentY + 18);
      doc.text(`${getHelperName(audit.helperId)}`, 48, currentY + 24);
      
      const formatTime = (t?: string) => t ? new Date(t).toLocaleTimeString('pt-BR') : 'N/A';
      doc.text(`${formatTime(audit.startTime)} até ${formatTime(audit.endTime)} (${getDurationText(audit.startTime, audit.endTime)})`, 48, currentY + 30);
      
      doc.setFont("Helvetica", "normal");
      doc.setTextColor(100, 116, 139);
      doc.text(`Data Chegada:`, 110, currentY + 6);
      doc.text(`Status Fechamento:`, 110, currentY + 12);
      doc.text(`Conferente Físico:`, 110, currentY + 18);
      doc.text(`Auxiliar Fiscal:`, 110, currentY + 24);
      doc.text(`Divergência Total:`, 110, currentY + 30);
      
      doc.setFont("Helvetica", "bold");
      doc.text(`${formattedDate}`, 142, currentY + 6);
      
      const isOk = audit.status === 'finalizado_ok';
      doc.setTextColor(isOk ? 16 : 220, isOk ? 124 : 38, isOk ? 65 : 38); // green-600 or red-600
      doc.text(isOk ? "100% OK" : "CONCILIADO DIVERGENTE", 142, currentY + 12);
      
      doc.setTextColor(15, 23, 42);
      doc.text(`${audit.conferenteId || 'N/A'}`, 142, currentY + 18);
      doc.text(`${audit.auxiliarId || 'N/A'}`, 142, currentY + 24);
      
      // Calculate stats for diff
      let missingQty = 0;
      let surplusQty = 0;
      let missingVal = 0;
      let surplusVal = 0;
      
      (audit.items || []).forEach(item => {
        if (!item) return;
        const p = Number(item.rePhysicalQty !== undefined ? item.rePhysicalQty : (item.physicalQty ?? 0)) || 0;
        const f = Number(item.fiscalQty ?? 0) || 0;
        const comodato = Number(item.comodatoQty ?? 0) || 0;
        const recolha = Number(item.recolhaQty ?? 0) || 0;
        const diff = (p + comodato - recolha) - f;
        if (diff < 0) {
          missingQty += Math.abs(diff);
          missingVal += Math.abs(diff) * getSkuClosedPrice(item.productCode, 45.0);
        } else if (diff > 0) {
          surplusQty += diff;
          surplusVal += diff * getSkuClosedPrice(item.productCode, 45.0);
        }
      });

      // Do NOT count exempt assets (only Chapatex and Pallet) as financial discrepancy for closing status, but keep in statistics
      (audit.assets || []).forEach(asset => {
        if (!asset) return;
        const isExempt = isExemptAsset(asset.assetId, asset.assetName);
        const p = Number(asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : (asset.physicalQty ?? 0)) || 0;
        const f = Number(asset.fiscalQty ?? 0) || 0;
        const comodato = Number(asset.comodatoQty ?? 0) || 0;
        const recolha = Number(asset.recolhaQty ?? 0) || 0;
        const diff = (p + comodato - recolha) - f;
        const unitCost = getAssetUnitCost(asset.assetId, asset.assetName, asset.cost);
        if (diff < 0) {
          if (!isExempt) {
            missingQty += Math.abs(diff);
            missingVal += Math.abs(diff) * unitCost;
          }
        } else if (diff > 0) {
          if (!isExempt) {
            surplusQty += diff;
            surplusVal += diff * unitCost;
          }
        }
      });
      
      doc.setTextColor(isOk ? 16 : 220, isOk ? 124 : 38, isOk ? 65 : 38);
      doc.text(isOk ? "Sem Divergências" : `Faltas: ${missingQty} | Sobras: ${surplusQty}`, 142, currentY + 30);
      
      currentY += 44;
      
      // 2. CONCILIAÇÃO DE PRODUTOS ACABADOS (PA)
      if (audit.items && audit.items.length > 0) {
        checkPageBreak(30);
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(9.5);
        doc.setTextColor(15, 23, 42);
        doc.text("1. FECHAMENTO DE PRODUTOS ACABADOS (PA)", 14, currentY);
        currentY += 5;
        
        // Header
        doc.setFillColor(241, 245, 249);
        doc.rect(14, currentY, 182, 6, "F");
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text("Código", 16, currentY + 4.5);
        doc.text("Descrição do Produto", 32, currentY + 4.5);
        doc.text("Físico", 125, currentY + 4.5);
        doc.text("Fiscal", 145, currentY + 4.5);
        doc.text("Diferença", 168, currentY + 4.5);
        currentY += 6;
        
        doc.setFont("Helvetica", "normal");
        doc.setTextColor(51, 65, 85);
        (audit.items || []).forEach(item => {
          if (!item) return;
          checkPageBreak(8);
          const physicalVal = Number(item.rePhysicalQty !== undefined ? item.rePhysicalQty : (item.physicalQty ?? 0)) || 0;
          const fiscalVal = Number(item.fiscalQty ?? 0) || 0;
          const comodato = Number(item.comodatoQty ?? 0) || 0;
          const recolha = Number(item.recolhaQty ?? 0) || 0;
          const diff = (physicalVal + comodato - recolha) - fiscalVal;
          const diffText = diff > 0 ? `+${diff}` : `${diff}`;
          
          doc.setFontSize(7.5);
          doc.text(`${item.productCode || 'N/A'}`, 16, currentY + 4.5);
          doc.text(`${String(item.productDescription || '').substring(0, 48)}`, 32, currentY + 4.5);
          doc.text(`${physicalVal} SKU`, 125, currentY + 4.5);
          doc.text(`${fiscalVal} SKU`, 145, currentY + 4.5);
          
          if (diff !== 0) {
            doc.setFont("Helvetica", "bold");
            doc.setTextColor(diff < 0 ? 220 : 217, diff < 0 ? 38 : 119, diff < 0 ? 38 : 6);
          }
          doc.text(`${diffText} SKU`, 168, currentY + 4.5);
          doc.setFont("Helvetica", "normal");
          doc.setTextColor(51, 65, 85);
          
          doc.setDrawColor(241, 245, 249);
          doc.line(14, currentY + 6, 196, currentY + 6);
          currentY += 6;
        });
        currentY += 6;
      }
      
      // 3. CONCILIAÇÃO DE ATIVOS DE GIRO (AG)
      if (audit.assets && audit.assets.length > 0) {
        checkPageBreak(30);
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(9.5);
        doc.setTextColor(15, 23, 42);
        doc.text("2. FECHAMENTO DE ATIVOS DE GIRO (AG)", 14, currentY);
        currentY += 5;
        
        // Header
        doc.setFillColor(241, 245, 249);
        doc.rect(14, currentY, 182, 6, "F");
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text("Código Ativo", 16, currentY + 4.5);
        doc.text("Descrição do Ativo", 36, currentY + 4.5);
        doc.text("Físico", 125, currentY + 4.5);
        doc.text("Fiscal", 145, currentY + 4.5);
        doc.text("Diferença", 168, currentY + 4.5);
        currentY += 6;
        
        doc.setFont("Helvetica", "normal");
        doc.setTextColor(51, 65, 85);
        (audit.assets || []).forEach(asset => {
          if (!asset) return;
          checkPageBreak(8);
          const code = getAssetCode(asset.assetId, asset.assetName);
          const isExempt = isExemptAsset(asset.assetId, asset.assetName);
          const physicalVal = Number(asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : (asset.physicalQty ?? 0)) || 0;
          const fiscalVal = Number(asset.fiscalQty ?? 0) || 0;
          const comodato = Number(asset.comodatoQty ?? 0) || 0;
          const recolha = Number(asset.recolhaQty ?? 0) || 0;
          const diff = (physicalVal + comodato - recolha) - fiscalVal;
          let diffText = diff > 0 ? `+${diff}` : `${diff}`;
          
          if (isExempt) {
            diffText += " (Isento)";
          }
          
          doc.setFontSize(7.5);
          doc.text(`${code || 'N/A'}`, 16, currentY + 4.5);
          doc.text(`${String(asset.assetName || getAssetCanonicalName(code) || 'Ativo')}`, 36, currentY + 4.5);
          doc.text(`${physicalVal} cx/un`, 125, currentY + 4.5);
          doc.text(`${fiscalVal} cx/un`, 145, currentY + 4.5);
          
          if (diff !== 0) {
            doc.setFont("Helvetica", "bold");
            if (isExempt) {
              doc.setTextColor(71, 85, 105);
            } else {
              doc.setTextColor(diff < 0 ? 220 : 217, diff < 0 ? 38 : 119, diff < 0 ? 38 : 6);
            }
          }
          doc.text(`${diffText}`, 168, currentY + 4.5);
          doc.setFont("Helvetica", "normal");
          doc.setTextColor(51, 65, 85);
          
          doc.setDrawColor(241, 245, 249);
          doc.line(14, currentY + 6, 196, currentY + 6);
          currentY += 6;
        });
        currentY += 6;
      }
      
      // 4. CONTROLE DE REFUGO / AVARIAS
      if (audit.refugos && audit.refugos.length > 0) {
        checkPageBreak(30);
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(9.5);
        doc.setTextColor(15, 23, 42);
        doc.text("3. BLITZ DE REFUGO & AVARIAS DE ATIVOS DE GIRO", 14, currentY);
        currentY += 5;
        
        // Header
        doc.setFillColor(241, 245, 249);
        doc.rect(14, currentY, 182, 6, "F");
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text("Ativo Danificado", 16, currentY + 4.5);
        doc.text("Motivo do Descarte / Blitz", 75, currentY + 4.5);
        doc.text("Qtd Descartada", 160, currentY + 4.5);
        currentY += 6;
        
        doc.setFont("Helvetica", "normal");
        doc.setTextColor(51, 65, 85);
        (audit.refugos || []).forEach(ref => {
          if (!ref) return;
          checkPageBreak(8);
          doc.setFontSize(7.5);
          doc.text(`${String(ref.assetName || 'Ativo').substring(0, 35)}`, 16, currentY + 4.5);
          doc.text(`${String(ref.reason || 'Avaria').substring(0, 48)}`, 75, currentY + 4.5);
          doc.text(`${Number(ref.qty) || 0} un`, 160, currentY + 4.5);
          
          doc.setDrawColor(241, 245, 249);
          doc.line(14, currentY + 6, 196, currentY + 6);
          currentY += 6;
        });
        currentY += 6;
      }
      
      // 5. HISTÓRICO DE AUDITORIA COMPLETO
      if (audit.history && audit.history.length > 0) {
        checkPageBreak(35);
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(9.5);
        doc.setTextColor(15, 23, 42);
        doc.text("4. HISTÓRICO COMPLETO DA AUDITORIA (LOG DE EVENTOS)", 14, currentY);
        currentY += 5;
        
        // Header
        doc.setFillColor(241, 245, 249);
        doc.rect(14, currentY, 182, 6, "F");
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text("Horário / Data", 16, currentY + 4.5);
        doc.text("Responsável", 50, currentY + 4.5);
        doc.text("Ação Operacional Executada", 85, currentY + 4.5);
        currentY += 6;
        
        doc.setFont("Helvetica", "normal");
        doc.setTextColor(51, 65, 85);
        (audit.history || []).forEach(hist => {
          if (!hist) return;
          const timeText = hist.timestamp ? new Date(hist.timestamp).toLocaleString('pt-BR') : 'N/A';
          const details = hist.details ? `: ${hist.details}` : "";
          const actionText = `${hist.action || 'Evento'}${details}` || 'Evento';
          
          const splitAction = doc.splitTextToSize(actionText, 105);
          const heightNeeded = (Math.max(1, splitAction.length) * 4) + 4;
          
          checkPageBreak(heightNeeded);
          
          doc.setFontSize(7.2);
          doc.text(`${timeText}`, 16, currentY + 4.5);
          doc.text(`${String(hist.user || 'Sistema').substring(0, 22)}`, 50, currentY + 4.5);
          if (splitAction.length > 0) {
            doc.text(splitAction, 85, currentY + 4.5);
          }
          
          currentY += heightNeeded;
          doc.setDrawColor(241, 245, 249);
          doc.line(14, currentY, 196, currentY);
        });
        currentY += 6;
      }
      
      // Local Rede info and signatures
      checkPageBreak(45);
      
      doc.setFillColor(248, 250, 252); // slate-50
      doc.rect(14, currentY, 182, 14, "F");
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text("DIRETÓRIO DA REDE INTERNA PARA ARQUIVAMENTO DEFINITIVO:", 16, currentY + 5);
      doc.setFont("Helvetica", "normal");
      doc.text("P:\\Guarabira\\2026\\04.LOGISTICA\\ARMAZÉM\\3.0 ACURACIDADE\\3.1 PACOTE PREJUIZO\\FALTAS EM ROTA\\RETORNO DE ROTA", 16, currentY + 10);
      currentY += 22;
      
      doc.setDrawColor(203, 213, 225);
      doc.line(14, currentY, 65, currentY);
      doc.line(78, currentY, 129, currentY);
      doc.line(142, currentY, 193, currentY);
      
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text("CONFERENTE OPERACIONAL", 14, currentY + 4);
      doc.text("FISCAL DE RETORNO", 78, currentY + 4);
      doc.text("COORDENADOR / GESTOR", 142, currentY + 4);
      currentY += 12;
      
      // 6. PHOTO EVIDENCE PAGES (Using highly-polished 2-column grid layout requested by user)
      if (photos && photos.length > 0) {
        const resolvedPhotos = await Promise.all(
          photos.map(p => getPhotoBase64(p.photoUrl).catch(() => null))
        );

        doc.addPage();
        currentY = 15;
        
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(11);
        doc.setTextColor(15, 23, 42);
        doc.text("5. EVIDÊNCIAS FOTOGRÁFICAS OPERACIONAIS", 14, currentY);
        currentY += 10;
        
        const colWidth = 86;
        const colHeight = 65;
        const spaceBetweenX = 10;
        const spaceBetweenY = 18;
        
        for (let i = 0; i < photos.length; i++) {
          const photo = photos[i];
          const colIndex = i % 2;
          const rowIndex = Math.floor(i / 2) % 3;
          
          if (i > 0 && colIndex === 0 && rowIndex === 0) {
            doc.addPage();
            currentY = 15;
            doc.setFont("Helvetica", "bold");
            doc.setFontSize(11);
            doc.setTextColor(15, 23, 42);
            doc.text("5. EVIDÊNCIAS FOTOGRÁFICAS OPERACIONAIS (CONT.)", 14, currentY);
            currentY += 10;
          }
          
          const xPos = 14 + colIndex * (colWidth + spaceBetweenX);
          const yPos = currentY + rowIndex * (colHeight + spaceBetweenY);
          
          doc.setDrawColor(226, 232, 240);
          doc.setFillColor(255, 255, 255);
          doc.rect(xPos, yPos, colWidth, colHeight + 12, "FD");
          
          doc.setFont("Helvetica", "bold");
          doc.setFontSize(7.5);
          doc.setTextColor(51, 65, 85);
          const labelText = `Foto ${i + 1}: ${(photo.itemName || '').substring(0, 24)}`;
          doc.text(labelText, xPos + 3, yPos + 5);
          
          doc.setFont("Helvetica", "normal");
          doc.setFontSize(6.5);
          doc.setTextColor(100, 116, 139);
          const sublabelText = `Ref/ID: ${photo.itemCode || 'N/A'} | ${(photo.type || '').toUpperCase()}`;
          doc.text(sublabelText, xPos + 3, yPos + 9);
          
          try {
            const imgBase64 = resolvedPhotos[i];
            if (imgBase64) {
              doc.addImage(imgBase64, 'JPEG', xPos + 3, yPos + 11, colWidth - 6, colHeight - 11);
            } else {
              throw new Error("No image data");
            }
          } catch (imgErr) {
            console.error("Erro ao inserir imagem no PDF:", imgErr);
            doc.setFillColor(241, 245, 249);
            doc.rect(xPos + 3, yPos + 11, colWidth - 6, colHeight - 11, "F");
            doc.setFont("Helvetica", "bold");
            doc.setFontSize(7);
            doc.setTextColor(239, 68, 68);
            doc.text("[Imagem não disponível]", xPos + colWidth/2 - 15, yPos + colHeight/2 + 5);
          }
          
          doc.setFont("Helvetica", "normal");
          doc.setFontSize(6);
          doc.setTextColor(148, 163, 184);
          const photoTime = photo.timestamp ? new Date(photo.timestamp).toLocaleString('pt-BR') : 'N/A';
          const timestampText = `Por ${photo.conferenteId || 'N/A'} em ${photoTime}`;
          doc.text(timestampText, xPos + 3, yPos + colHeight + 9);
        }
      }

      if (returnDoc) {
        const base64Data = doc.output('datauristring').split(',')[1];
        return { success: true, doc, filename, base64: base64Data };
      }

      // Mark audit as PDF downloaded and finalize process cycle for this map
      const normAuditMap = normalizeMapCode(audit.routeMap).toUpperCase();
      const isDivergent = audit.items && audit.items.some(i => i.physicalQty !== undefined && i.fiscalQty !== undefined && i.physicalQty !== i.fiscalQty);
      const updatedAudit: AuditSession = {
        ...audit,
        pdfDownloaded: true,
        status: (audit.status === 'finalizado_ok' || audit.status === 'finalizado_divergente')
          ? audit.status
          : (isDivergent ? 'finalizado_divergente' : 'finalizado_ok')
      };

      let nextRoutes = importedRoutes;
      if (importedRoutes && importedRoutes.length > 0) {
        nextRoutes = importedRoutes.map(r => {
          const normR = normalizeMapCode(r.routeMap).toUpperCase();
          const isMatch = normR === normAuditMap || 
            (audit.unifiedMaps && audit.unifiedMaps.some(m => normalizeMapCode(m).toUpperCase() === normR));
          if (isMatch) {
            return { ...r, status: 'fechado' as const };
          }
          return r;
        });
        if (onSaveImportedRoutes) {
          onSaveImportedRoutes(nextRoutes);
        }
      }

      const nextAudits = audits.map(a => a.id === audit.id ? updatedAudit : a);
      if (!audits.some(a => a.id === audit.id)) {
        nextAudits.push(updatedAudit);
      }
      onSaveAudits(nextAudits);

      if (isClientFirebaseActive()) {
        saveDirectlyToFirestore({
          audits: nextAudits,
          importedRoutes: nextRoutes
        }).catch(() => {});
      }
      
      // Standard robust download supported in all browsers and iframe contexts
      doc.save(filename);
      return true;
    } catch (e: any) {
      console.error("Erro ao gerar PDF da auditoria unica:", e);
      alert("Erro ao gerar o PDF da auditoria: " + e.message);
      return false;
    }
  };

  const handleDownloadDailyProduction = async (targetDate: string) => {
    setExportingDailyProduction(true);
    try {
      // Find all audits of that date (both ok and divergent final status)
      const auditsOfDate = audits.filter(a => 
        a.arrivalDate === targetDate && 
        (a.status === 'finalizado_ok' || a.status === 'finalizado_divergente')
      );
      
      if (auditsOfDate.length === 0) {
        alert(`Nenhum mapa de retorno de rota finalizado foi encontrado para a data ${new Date(targetDate + 'T00:00:00').toLocaleDateString('pt-BR')}.`);
        setExportingDailyProduction(false);
        return;
      }

      let successCount = 0;
      for (const audit of auditsOfDate) {
        try {
          await downloadSingleAuditPDF(audit);
          successCount++;
        } catch (singleAuditErr) {
          console.error(`Erro ao exportar mapa ${audit.routeMap}:`, singleAuditErr);
        }
      }
      
      alert(`Exportação concluída! Foram gerados e baixados ${successCount} arquivo(s) de produtividade diária em seu computador.\n\nPor favor, salve os arquivos na pasta da rede correspondente:\nP:\\Guarabira\\2026\\04.LOGISTICA\\ARMAZÉM\\3.0 ACURACIDADE\\3.1 PACOTE PREJUIZO\\FALTAS EM ROTA\\RETORNO DE ROTA`);
    } catch (err) {
      console.error("Erro no processo de exportação diária:", err);
      alert("Ocorreu um erro ao gerar os PDFs da produção diária.");
    } finally {
      setExportingDailyProduction(false);
    }
  };

  // Helper to calculate audit duration
  const getDurationText = (start?: string, end?: string) => {
    if (!start || !end) return 'N/A';
    const diffMs = new Date(end).getTime() - new Date(start).getTime();
    const mins = Math.floor(diffMs / 60000);
    const secs = Math.floor((diffMs % 60000) / 1000);
    return `${mins}m ${secs}s`;
  };

  // Live reconciliation item helpers
  const handleUpdateFiscalQty = (productCode: string, val: number | undefined) => {
    if (!activeSession) return;
    const updatedItems = activeSession.items.map(item => {
      if (item.productCode === productCode) {
        return { ...item, fiscalQty: val };
      }
      return item;
    });
    setActiveSession({ ...activeSession, items: updatedItems });
  };

  const handleUpdateItemPhysicalQtyByFiscal = (productCode: string, val: number) => {
    if (!activeSession) return;
    const sanitized = Math.max(0, Number.isFinite(val) ? Math.floor(val) : 0);
    const updatedItems = activeSession.items.map(item => {
      if (item.productCode !== productCode) return item;
      const origPhysical = item.conferentePhysicalQty !== undefined
        ? item.conferentePhysicalQty
        : (Number(item.physicalQty) || 0);
      const origRePhysical = item.fiscalEditedPhysical
        ? item.conferenteRePhysicalQty
        : item.rePhysicalQty;
      return {
        ...item,
        conferentePhysicalQty: origPhysical,
        conferenteRePhysicalQty: origRePhysical,
        fiscalEditedPhysical: true,
        physicalQty: item.rePhysicalQty !== undefined ? item.physicalQty : sanitized,
        rePhysicalQty: item.rePhysicalQty !== undefined ? sanitized : undefined
      };
    });
    setActiveSession({ ...activeSession, items: updatedItems });
  };

  const recFilteredProducts = recProductSearch.trim() === ''
    ? []
    : products.filter(p => 
        p && 
        (((p.code || '').toLowerCase().includes(recProductSearch.toLowerCase())) || 
         ((p.description || '').toLowerCase().includes(recProductSearch.toLowerCase())))
      ).slice(0, 10);

  const handleSelectRecProduct = (prod: Product) => {
    setRecSelectedProductCode(prod.code);
    setRecProductSearch(`[${prod.code}] ${prod.description}`);
    
    // Look up default fiscal qty from the imported route map(s)
    if (activeSession) {
      const sessionMapNorm = normalizeMapCode(activeSession.routeMap).toUpperCase();
      const memberMaps = (activeSession.unifiedMaps && activeSession.unifiedMaps.length > 0)
        ? activeSession.unifiedMaps.map(m => normalizeMapCode(m).toUpperCase())
        : (activeSession.routeMap ? activeSession.routeMap.split('+').map(m => normalizeMapCode(m).toUpperCase()) : []);

      const matchingRoutes = (importedRoutes || []).filter(r => {
        const rNorm = normalizeMapCode(r.routeMap).toUpperCase();
        return rNorm === sessionMapNorm || memberMaps.includes(rNorm);
      });

      let sumFiscal = 0;
      matchingRoutes.forEach(r => {
        const item = r.items?.find(it => it.productCode === prod.code);
        if (item) sumFiscal += Number(item.qty || 0);
      });

      setRecProductFiscalQtyToAdd(sumFiscal);
    }
    setRecProductQtyToAdd(0); // Physical qty default 0
  };

  const handleManualAddProductToReconciliation = () => {
    if (!activeSession) return;
    if (!recSelectedProductCode) {
      alert('Por favor, selecione um produto.');
      return;
    }
    const fiscalQty = Number(recProductFiscalQtyToAdd) || 0;

    const prod = products.find(p => p.code === recSelectedProductCode);
    if (!prod) return;

    const existingItems = activeSession.items || [];
    const existingIndex = existingItems.findIndex(i => i.productCode === recSelectedProductCode);
    let updatedItems = [...existingItems];

    if (existingIndex > -1) {
      const currentItem = updatedItems[existingIndex];
      updatedItems[existingIndex] = {
        ...currentItem,
        physicalQty: Number(currentItem.physicalQty ?? 0) || 0,
        fiscalQty: fiscalQty
      };
    } else {
      const newItem: AuditItem = {
        productCode: prod.code,
        productDescription: prod.description || 'Produto',
        cost: Number(prod.cost) || 0,
        physicalQty: 0,
        rePhysicalQty: undefined,
        fiscalQty: fiscalQty
      };
      updatedItems.push(newItem);
    }

    const now = new Date().toISOString();
    const updatedSession: AuditSession = {
      ...activeSession,
      items: updatedItems,
      updatedAt: now,
      lastUpdatedBy: currentUser.name
    };
    setLoadedSessionTime(now);
    setActiveSession(updatedSession);

    // Save update to database so other views stay in sync
    const updatedAudits = audits.some(a => a.id === activeSession.id)
      ? audits.map(a => a.id === activeSession.id ? updatedSession : a)
      : [updatedSession, ...audits];
    onSaveAudits(updatedAudits);

    // Reset form states
    setRecProductSearch('');
    setRecSelectedProductCode('');
    setRecProductQtyToAdd('');
    setRecProductFiscalQtyToAdd('');
    alert('Produto inserido com sucesso na conciliação! Se for necessária uma nova conferência física, ela aparecerá para o conferente realizar.');
  };

  const handleUpdateAssetFiscalQty = (assetId: string, val: number | undefined) => {
    if (!activeSession) return;
    const normalizedAssets = ensureNormalizedSessionAssets(activeSession.assets, activeAssets);
    const targetCode = getAssetCode(assetId, '');
    const bottleTargetCode = targetCode === '863059' ? '198214' : targetCode === '188005' ? '188006' : '';
    const multiplier = targetCode === '863059' ? 23 : targetCode === '188005' ? 12 : 1;

    const updatedAssets = normalizedAssets.map(asset => {
      const otherCode = getAssetCode(asset.assetId, asset.assetName);
      if (asset.assetId === assetId || (targetCode && otherCode === targetCode)) {
        return { ...asset, fiscalQty: val };
      }
      if (bottleTargetCode && otherCode === bottleTargetCode) {
        return { ...asset, fiscalQty: val !== undefined ? val * multiplier : undefined };
      }
      return asset;
    });
    setActiveSession({ ...activeSession, assets: updatedAssets });
  };

  const handleUpdateAssetPhysicalQtyByFiscal = (assetId: string, val: number) => {
    if (!activeSession) return;
    const sanitized = Math.max(0, Number.isFinite(val) ? Math.floor(val) : 0);
    const normalizedAssets = ensureNormalizedSessionAssets(activeSession.assets, activeAssets);
    const targetCode = getAssetCode(assetId, '');
    const bottleTargetCode = targetCode === '863059' ? '198214' : targetCode === '188005' ? '188006' : '';
    const multiplier = targetCode === '863059' ? 23 : targetCode === '188005' ? 12 : 1;

    const updatedAssets = normalizedAssets.map(asset => {
      const otherCode = getAssetCode(asset.assetId, asset.assetName);
      const applyPhysicalSnapshotEdit = (newPhysical: number) => {
        const origPhysical = asset.conferentePhysicalQty !== undefined
          ? asset.conferentePhysicalQty
          : (Number(asset.physicalQty) || 0);
        const origRePhysical = asset.fiscalEditedPhysical
          ? asset.conferenteRePhysicalQty
          : asset.rePhysicalQty;
        return {
          ...asset,
          conferentePhysicalQty: origPhysical,
          conferenteRePhysicalQty: origRePhysical,
          fiscalEditedPhysical: true,
          physicalQty: asset.rePhysicalQty !== undefined ? asset.physicalQty : newPhysical,
          rePhysicalQty: asset.rePhysicalQty !== undefined ? newPhysical : undefined
        };
      };

      if (asset.assetId === assetId || (targetCode && otherCode === targetCode)) {
        return applyPhysicalSnapshotEdit(sanitized);
      }
      if (bottleTargetCode && otherCode === bottleTargetCode) {
        return applyPhysicalSnapshotEdit(sanitized * multiplier);
      }
      return asset;
    });
    setActiveSession({ ...activeSession, assets: updatedAssets });
  };

  const handleUpdateAssetComodatoQty = (assetId: string, val: number) => {
    if (!activeSession) return;
    
    const updatedAssets = activeSession.assets.map(asset => {
      if (asset.assetId === assetId) {
        return { ...asset, comodatoQty: val };
      }
      return asset;
    });
    setActiveSession({ ...activeSession, assets: updatedAssets });
  };

  const handleUpdateAssetRecolhaQty = (assetId: string, val: number) => {
    if (!activeSession) return;
    
    const updatedAssets = activeSession.assets.map(asset => {
      if (asset.assetId === assetId) {
        return { ...asset, recolhaQty: val };
      }
      return asset;
    });
    setActiveSession({ ...activeSession, assets: updatedAssets });
  };

  const handleUpdateItemComodatoQty = (productCode: string, val: number) => {
    if (!activeSession) return;
    const updatedItems = activeSession.items.map(item => {
      if (item.productCode === productCode) {
        return { ...item, comodatoQty: val };
      }
      return item;
    });
    setActiveSession({ ...activeSession, items: updatedItems });
  };

  const handleUpdateItemRecolhaQty = (productCode: string, val: number) => {
    if (!activeSession) return;
    const updatedItems = activeSession.items.map(item => {
      if (item.productCode === productCode) {
        return { ...item, recolhaQty: val };
      }
      return item;
    });
    setActiveSession({ ...activeSession, items: updatedItems });
  };

  // Action: Request physical recount (Reconferência)
  const handleRequestReconferencia = async () => {
    if (!activeSession || isFinalizing) return;
    if (!reconciliationNotes.trim()) {
      alert('Por favor, informe no campo de observações o motivo da reconferência (quais produtos apresentaram divergência).');
      return;
    }

    setIsFinalizing(true);
    try {
      const now = new Date().toISOString();

      // Preserve first physical count quantities on items and assets so conferente doesn't get zerado items
      const updatedItems = (activeSession.items || []).map(item => ({
        ...item,
        rePhysicalQty: item.rePhysicalQty !== undefined ? item.rePhysicalQty : item.physicalQty
      }));

      const updatedAssets = (activeSession.assets || []).map(asset => ({
        ...asset,
        rePhysicalQty: asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty
      }));

      const prevRecountFromHistory = (activeSession.history || []).filter(h => {
        const act = String(h?.action || '').toLowerCase();
        return act.includes('reconferência solicitada') || act.includes('reconferencia solicitada') || act.includes('recontagem solicitada');
      }).length;
      const nextRecountCount = Math.max(Number(activeSession.recountCount) || 0, prevRecountFromHistory) + 1;

      const updatedSession: AuditSession = {
        ...activeSession,
        items: updatedItems,
        assets: updatedAssets,
        status: 'reconferencia',
        reconciliationNotes: reconciliationNotes.trim(),
        recountCount: nextRecountCount,
        recountRequestedAt: now,
        updatedAt: now,
        lastUpdatedBy: currentUser.name,
        history: [
          ...(activeSession.history || []),
          {
            timestamp: now,
            action: 'Reconferência Solicitada',
            user: currentUser.name,
            details: reconciliationNotes.trim()
          }
        ]
      };

      const updatedAudits = audits.some(a => a.id === activeSession.id)
        ? audits.map(a => a.id === activeSession.id ? updatedSession : a)
        : [updatedSession, ...audits];

      // Trigger alert for the Conferente that a recount has been requested
      let newAlert: FiscalAlert | null = null;
      let updatedAlerts = fiscalAlerts;
      if (onSaveAlerts && fiscalAlerts) {
        newAlert = {
          id: 'al_' + Date.now(),
          routeMap: activeSession.routeMap,
          plate: activeSession.plate,
          status: 'recontagem_solicitada' as const,
          timestamp: now,
          read: false,
          title: `Reconferência Solicitada (#${nextRecountCount})`,
          message: `O auxiliar de logística ${currentUser.name} solicitou recontagem para o mapa ${activeSession.routeMap} (${activeSession.plate}). Motivo: ${reconciliationNotes.trim()}`,
          targetRole: 'conferente'
        };
        updatedAlerts = [newAlert, ...fiscalAlerts];
      }

      // Also set corresponding imported route's status to 'reconferir' with normalized map & date matching
      const matchedUpdatedRoutes: ImportedRoute[] = [];
      let updatedRoutes = importedRoutes;
      if (onSaveImportedRoutes && importedRoutes) {
        const activeDate = String(activeSession.routeDate || activeSession.arrivalDate || activeSession.endTime || activeSession.startTime || '').slice(0, 10);
        const normActive = normalizeMapCode(activeSession.routeMap).toUpperCase();
        const targetMaps = (activeSession.unifiedMaps && activeSession.unifiedMaps.length > 0)
          ? activeSession.unifiedMaps.map(m => normalizeMapCode(m).toUpperCase())
          : activeSession.routeMap.split('+').map(m => normalizeMapCode(m).toUpperCase());

        updatedRoutes = importedRoutes.map(r => {
          const rNorm = normalizeMapCode(r.routeMap).toUpperCase();
          const isMatchedMap = rNorm === normActive || targetMaps.includes(rNorm) || r.routeMap.toUpperCase() === activeSession.routeMap.toUpperCase();
          const rDate = String(r.routeDate || '').slice(0, 10);
          const sameDate = !rDate || !activeDate || rDate === activeDate;
          if (isMatchedMap && sameDate) {
            const updatedRoute: ImportedRoute = { ...r, status: 'reconferir' as const, updatedAt: now };
            matchedUpdatedRoutes.push(updatedRoute);
            return updatedRoute;
          }
          return r;
        });
      }

      let serverOk = false;
      let firestoreOk = false;

      if (onSubmitAuditBundle) {
        const bundleRes = await onSubmitAuditBundle({
          audits: updatedAudits,
          alerts: newAlert ? updatedAlerts : undefined,
          importedRoutes: importedRoutes ? updatedRoutes : undefined,
          targetAudit: updatedSession,
          targetRoutes: matchedUpdatedRoutes,
          newAlert
        });
        serverOk = bundleRes.serverOk;
        firestoreOk = bundleRes.firestoreOk;
      } else {
        if (isClientFirebaseActive()) {
          const batchOps: Array<{ colName: string; item: any }> = [
            { colName: 'audits', item: updatedSession }
          ];
          if (newAlert) {
            batchOps.push({ colName: 'fiscalAlerts', item: newAlert });
          }
          matchedUpdatedRoutes.forEach(r => batchOps.push({ colName: 'importedRoutes', item: r }));
          const syncRes = await saveTargetedBatchToFirestore(batchOps, 6000);
          firestoreOk = Boolean(syncRes?.syncedToServer);
          serverOk = firestoreOk;
        }
        onSaveAudits(updatedAudits);
        if (onSaveAlerts && newAlert) {
          onSaveAlerts(updatedAlerts);
        }
        if (onSaveImportedRoutes && importedRoutes) {
          onSaveImportedRoutes(updatedRoutes);
        }
      }

      setIsFinalizing(false);

      if (serverOk || firestoreOk) {
        alert(`Reconferência #${nextRecountCount} enviada com sucesso! O mapa ${activeSession.routeMap} foi travado em recontagem para o conferente com as quantidades originais preservadas e permanecerá lá mesmo após atualizar a tela.`);
      } else {
        alert(`Reconferência #${nextRecountCount} registrada localmente na fila automática! Assim que o sinal estabilizar, ela será gravada no servidor e aparecerá automaticamente para o conferente.`);
      }
      setActiveSession(null);
      setReconciliationNotes('');
    } finally {
      setIsFinalizing(false);
    }
  };

  // Action: Finalize and log audit return (Dar Baixa)
  const handleFinalizeReconciliation = () => {
    if (!activeSession || isFinalizing) return;

    const sessionMapNorm = normalizeMapCode(activeSession.routeMap).toUpperCase();
    const sessionMemberMaps = (activeSession.unifiedMaps && activeSession.unifiedMaps.length > 0)
      ? activeSession.unifiedMaps.map(m => normalizeMapCode(m).toUpperCase())
      : activeSession.routeMap.split('+').map(m => normalizeMapCode(m).toUpperCase());

    const matchedRoutesForSession = importedRoutes.filter(r => {
      const rNorm = normalizeMapCode(r.routeMap).toUpperCase();
      return rNorm === sessionMapNorm || sessionMemberMaps.includes(rNorm) || r.routeMap.toUpperCase() === activeSession.routeMap.toUpperCase();
    });
    const sessionIsPernoite = Boolean(activeSession.isPernoite || matchedRoutesForSession.some(r => r.isPernoite));
    const sessionIsBlitz = Boolean(!sessionIsPernoite && (activeSession.isBlitz || matchedRoutesForSession.some(r => r.isBlitz)));
    const sessionRefugoTotal = (activeSession.refugos || []).reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
    const blitzProcessDone = activeSession.blitzBoxesChecked !== undefined && sessionRefugoTotal > 0;

    if (sessionIsBlitz && !blitzProcessDone) {
      alert(
        `BLOQUEIO DE BLITZ OBRIGATÓRIA:\n\nO mapa ${activeSession.routeMap} (${activeSession.plate}) está sorteado na Blitz de Refugo e NÃO concluiu o processo obrigatório de Blitz (${activeSession.blitzBoxesChecked === undefined ? 'Caixas vistoriadas não informadas' : 'Nenhum refugo apontado'}).\n\nClique em "Solicitar Reconferência Física" para o conferente executar a Blitz completa antes de concluir a baixa (ou caso o veículo tenha pernoitado, marque como Pernoite e sorteie um substituto).`
      );
      return;
    }

    // Check if monitoramento reported a discrepancy (normalized & unified map match)
    const matchedRouteWithObs = importedRoutes.find(r => {
      if (!r.discrepancyObservation) return false;
      const rNorm = normalizeMapCode(r.routeMap).toUpperCase();
      return rNorm === sessionMapNorm || sessionMemberMaps.includes(rNorm) || r.routeMap.toUpperCase() === activeSession.routeMap.toUpperCase();
    });

    const executeFinalization = async () => {
      setIsFinalizing(true);
      try {
        // Check if there are differences
        let hasDiscrepancy = false;
        
        // Verify products
        const itemsWithUpdatedFiscal = (activeSession.items || []).map(item => {
          const physical = Number(item.rePhysicalQty !== undefined ? item.rePhysicalQty : (item.physicalQty ?? 0)) || 0;
          const fiscal = Number(item.fiscalQty ?? 0) || 0;
          const comodato = Number(item.comodatoQty ?? 0) || 0;
          const recolha = Number(item.recolhaQty ?? 0) || 0;
          const diff = physical - fiscal + comodato - recolha;
          if (diff !== 0) hasDiscrepancy = true;
          return { ...item, physicalQty: Number(item.physicalQty ?? 0) || 0, fiscalQty: fiscal, comodatoQty: comodato, recolhaQty: recolha };
        });

        // Verify assets
        const assetsWithUpdatedFiscal = (activeSession.assets || []).map(asset => {
          const physical = Number(asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : (asset.physicalQty ?? 0)) || 0;
          const fiscal = Number(asset.fiscalQty ?? 0) || 0;
          const comodato = Number(asset.comodatoQty ?? 0) || 0;
          const recolha = Number(asset.recolhaQty ?? 0) || 0;
          const diff = physical - fiscal + comodato - recolha;
          
          // Only exempt assets (Chapatex and Pallet) are excluded from discrepancy status
          const isExempt = isExemptAsset(asset.assetId, asset.assetName);
          if (diff !== 0 && !isExempt) hasDiscrepancy = true;
          return { ...asset, physicalQty: Number(asset.physicalQty ?? 0) || 0, fiscalQty: fiscal, comodatoQty: comodato, recolhaQty: recolha };
        });

        const finalStatus: 'finalizado_ok' | 'finalizado_divergente' = hasDiscrepancy ? 'finalizado_divergente' : 'finalizado_ok';
        const now = new Date().toISOString();

        const updatedSession: AuditSession = {
          ...activeSession,
          isBlitz: sessionIsBlitz || (activeSession.blitzBoxesChecked !== undefined),
          blitzAvariasFound: (sessionIsBlitz || activeSession.blitzBoxesChecked !== undefined)
            ? Math.max(Number(activeSession.blitzAvariasFound) || 0, sessionRefugoTotal)
            : activeSession.blitzAvariasFound,
          items: itemsWithUpdatedFiscal,
          assets: assetsWithUpdatedFiscal,
          status: finalStatus,
          auxiliarId: currentUser.id,
          reconciliationNotes: reconciliationNotes.trim() || undefined,
          financeiroCiente: false, // Força a notificação no painel do Financeiro
          pdfDownloaded: true,
          closedAt: now,
          baixaConcluida: true,
          reopened: false,
          reopenedAt: undefined,
          reopeningRequested: false,
          reopeningRequestDate: undefined,
          reopeningRequestUser: undefined,
          reopeningJustification: undefined,
          surplusFlowStatus: activeSession.reopened ? undefined : activeSession.surplusFlowStatus,
          surplusActionStatus: activeSession.reopened ? undefined : activeSession.surplusActionStatus,
          deficitActionStatus: activeSession.reopened ? undefined : activeSession.deficitActionStatus,
          updatedAt: now,
          lastUpdatedBy: currentUser.name,
          history: [
            ...(activeSession.history || []),
            {
              timestamp: now,
              action: finalStatus === 'finalizado_ok' ? 'Baixa Concluída - OK' : 'Baixa Concluída com Divergências',
              user: currentUser.name,
              details: `${reconciliationNotes.trim() || 'Aferição concluída'}${
                itemsWithUpdatedFiscal.some(i => i.fiscalEditedPhysical) || assetsWithUpdatedFiscal.some(a => a.fiscalEditedPhysical)
                  ? ' • Físico ajustado pelo Fiscal (sem impacto na acuracidade do conferente)'
                  : ''
              }`
            }
          ]
        };

        // 1. GERAR O PDF EM SEGUNDO PLANO (EM MEMÓRIA)
        const pdfRes = await downloadSingleAuditPDF(updatedSession, true);
        if (!pdfRes || !pdfRes.success || !pdfRes.doc) {
          alert("Erro ao gerar o relatório PDF em memória. A baixa foi cancelada.");
          setIsFinalizing(false);
          return;
        }

        const { filename, doc } = pdfRes;

        // Prepare payload data
        const activeDate = String(activeSession.routeDate || activeSession.arrivalDate || activeSession.endTime || activeSession.startTime || '').slice(0, 10);
        const normActive = normalizeMapCode(activeSession.routeMap).toUpperCase();
        const targetMemberMaps = (activeSession.unifiedMaps && activeSession.unifiedMaps.length > 0)
          ? activeSession.unifiedMaps.map(m => normalizeMapCode(m).toUpperCase())
          : activeSession.routeMap.split('+').map(m => normalizeMapCode(m).toUpperCase());

        const closedDuplicateAudits: AuditSession[] = [];
        let foundActiveInAudits = false;
        const updatedAudits = audits.map(a => {
          if (a.id === activeSession.id) {
            foundActiveInAudits = true;
            return updatedSession;
          }
          const normA = normalizeMapCode(a.routeMap).toUpperCase();
          const sameMap = normA === normActive || a.routeMap.trim().toUpperCase() === activeSession.routeMap.trim().toUpperCase() ||
            targetMemberMaps.includes(normA) ||
            (a.unifiedMaps && a.unifiedMaps.some(m => targetMemberMaps.includes(normalizeMapCode(m).toUpperCase())));
          const aDate = String(a.routeDate || a.arrivalDate || a.endTime || a.startTime || '').slice(0, 10);
          const sameDate = !activeDate || !aDate || activeDate === aDate;

          if (sameMap && sameDate && (a.status === 'conferido_fisico' || a.status === 'recontagem_finalizada' || a.status === 'em_aberto' || a.status === 'reconferencia')) {
            const closedDup: AuditSession = {
              ...a,
              status: finalStatus,
              pdfDownloaded: true,
              closedAt: now,
              baixaConcluida: true,
              reopened: false,
              reopenedAt: undefined,
              reopeningRequested: false,
              reopeningRequestDate: undefined,
              reopeningRequestUser: undefined,
              updatedAt: now,
              lastUpdatedBy: currentUser.name
            };
            closedDuplicateAudits.push(closedDup);
            return closedDup;
          }
          return a;
        });
        if (!foundActiveInAudits) {
          updatedAudits.unshift(updatedSession);
        }
        
        const matchedUpdatedRoutes: ImportedRoute[] = [];
        let updatedRoutes = importedRoutes;
        if (onSaveImportedRoutes && importedRoutes) {
          updatedRoutes = importedRoutes.map(r => {
            const normR = normalizeMapCode(r.routeMap).toUpperCase();
            const sameMap = normR === normActive || r.routeMap.trim().toUpperCase() === activeSession.routeMap.trim().toUpperCase() ||
              targetMemberMaps.includes(normR);
            const isWorkingRoute = r.status === 'em_analise' || r.status === 'conferindo' || r.status === 'reconferir';
            const sameDate = !r.routeDate || !activeDate || r.routeDate === activeDate || r.routeDate === activeSession.arrivalDate || isWorkingRoute;
            if (sameMap && sameDate) {
              const closedRoute: ImportedRoute = { ...r, status: 'fechado' as const, updatedAt: now };
              matchedUpdatedRoutes.push(closedRoute);
              return closedRoute;
            }
            return r;
          });
        }

        let newAlert: FiscalAlert | null = null;
        let updatedAlerts = fiscalAlerts;
        if (onSaveAlerts && fiscalAlerts) {
          newAlert = {
            id: 'al_' + Date.now(),
            routeMap: activeSession.routeMap,
            plate: activeSession.plate,
            status: finalStatus,
            timestamp: now,
            read: false,
            title: finalStatus === 'finalizado_ok' ? 'Mapa Baixado (Saldo OK)' : 'Mapa Baixado com Divergências',
            message: `O mapa ${activeSession.routeMap} (${activeSession.plate}) foi finalizado e baixado por ${currentUser.name}.`,
            targetRole: 'todos'
          };
          updatedAlerts = [newAlert, ...fiscalAlerts];
        }

        // Atualiza imediatamente os estados locais e trava as chaves de escrita antes das requisições remotas
        onSaveAudits(updatedAudits);
        if (onSaveImportedRoutes) onSaveImportedRoutes(updatedRoutes);
        if (onSaveAlerts) onSaveAlerts(updatedAlerts);

        // 2. DISPARAR A SAGA DE BAIXA NO FIRESTORE (ATÔMICO) E NO BACKEND
        let result: any = { success: false, durableBackup: { cloudStorage: false, firestore: false } };
        if (isClientFirebaseActive()) {
          try {
            const batchOps: Array<{ colName: string; item: any }> = [
              { colName: 'audits', item: updatedSession }
            ];
            closedDuplicateAudits.forEach(dup => batchOps.push({ colName: 'audits', item: dup }));
            matchedUpdatedRoutes.forEach(r => batchOps.push({ colName: 'importedRoutes', item: r }));
            if (newAlert) {
              batchOps.push({ colName: 'fiscalAlerts', item: newAlert });
            }
            const fsSyncRes = await saveTargetedBatchToFirestore(batchOps, 7000);
            if (fsSyncRes.syncedToServer) {
              result.success = true;
              result.durableBackup.firestore = true;
            }
          } catch (fsErr) {
            console.warn("[Baixa Saga] Aviso ao sincronizar baixa com Firestore:", fsErr);
          }
        }

        const controller = new AbortController();
        const apiTimeout = setTimeout(() => controller.abort(), result.durableBackup.firestore ? 2500 : 4000);
        try {
          const response = await fetch('/api/concluir-baixa', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              auditId: activeSession.id,
              filename: filename,
              updatedAuditSession: updatedSession,
              updatedImportedRoutes: result.durableBackup.firestore ? undefined : updatedRoutes,
              updatedAlerts: result.durableBackup.firestore ? undefined : updatedAlerts,
              user: currentUser ? { id: currentUser.id, name: currentUser.name, role: currentUser.role } : null
            })
          });

          if (response.ok) {
            const serverResult = await response.json();
            if (serverResult && serverResult.success) {
              if (!isClientFirebaseActive()) {
                result.success = true;
              }
              if (serverResult.filePath) {
                result.filePath = serverResult.filePath;
              }
            }
          }
        } catch (srvErr) {
          console.warn("[Baixa Saga] Aviso ao gravar baixa no servidor de retaguarda:", srvErr);
        } finally {
          clearTimeout(apiTimeout);
        }

        console.log("[Baixa Saga] Sucesso na execução da saga de baixa:", result);

        // 3. CICLO DE VIDA DAS FOTOS: Excluídas sem travar o fechamento caso alguma rede esteja lenta
        console.log("[Baixa Saga] Excluindo fotos de evidência locais e do servidor para este mapa...");
        Promise.race([
          ImageDB.clearPhotosByAudit(activeSession.id),
          new Promise<void>((resolve) => setTimeout(resolve, 1500))
        ]).catch((photoClearErr) => {
          console.error("Erro ao excluir fotos de evidência:", photoClearErr);
        });

        // 4. EFETUAR DOWNLOAD DE CONVENIÊNCIA NO NAVEGADOR DO USUÁRIO
        try {
          doc.save(filename);
        } catch (downErr) {
          console.warn("Erro ao iniciar download de backup no navegador:", downErr);
        }

        const isSavedOnServer = result.success === true || !!result.filePath;
        
        let alertMessage = "";
        if (!isSavedOnServer) {
          alertMessage = `Atenção: Houve um atraso na confirmação da nuvem. O PDF foi baixado no seu computador e o fechamento continuará sincronizando em segundo plano.`;
        } else {
          alertMessage = finalStatus === 'finalizado_ok' 
            ? 'Retorno baixado com sucesso! Mapa fechado em definitivo e relatório PDF salvo.' 
            : 'Retorno baixado com divergências registradas. Mapa fechado em definitivo e relatório PDF salvo.';
        }

        setActiveSession(null);
        setLoadedSessionTime(undefined);
        setReconciliationNotes('');
        setIsFinalizing(false);
        alert(alertMessage);

      } catch (sagaErr: any) {
        console.error("[Baixa Saga] Falha crítica na execução:", sagaErr);
        setIsFinalizing(false);
        alert(`FALHA CRÍTICA NA BAIXA:\n\n${sagaErr.message || sagaErr}\n\nA operação foi cancelada e o mapa continua pendente de fechamento.`);
      } finally {
        setIsFinalizing(false);
      }
    };

    if (matchedRouteWithObs && matchedRouteWithObs.discrepancyObservation) {
      requestConfirm(
        "⚠️ Divergência do Monitoramento",
        `ATENÇÃO: O Monitoramento reportou a seguinte divergência de ativos de giro ou P.A para esta rota:\n\n"${matchedRouteWithObs.discrepancyObservation}"\n\nDeseja fechar o mapa mesmo assim? Certifique-se de que a divergência foi tratada.`,
        executeFinalization
      );
    } else {
      executeFinalization();
    }
  };

  // Filtering history lists
  const filteredHistory = historyAudits.filter(a => {
    const q = (searchTerm || '').trim().toLowerCase();
    const matchesSearch = !q ||
      (a.routeMap || '').toLowerCase().includes(q) ||
      normalizeMapCode(a.routeMap || '').toLowerCase().includes(q) ||
      (a.plate || '').toLowerCase().includes(q) ||
      (getDriverName(a.driverId) || '').toLowerCase().includes(q) ||
      (a.tempDriverName || '').toLowerCase().includes(q) ||
      (a.tempHelperName || '').toLowerCase().includes(q) ||
      (getHelperName(a.helperId) || '').toLowerCase().includes(q) ||
      (a.unifiedMaps && a.unifiedMaps.some(m => (m || '').toLowerCase().includes(q) || normalizeMapCode(m || '').toLowerCase().includes(q)));
    
    // Check date bounds if configured (with fallback to routeDate, endTime, or startTime)
    const auditDate = a.arrivalDate || a.routeDate || (a.endTime ? a.endTime.split('T')[0] : '') || (a.startTime ? a.startTime.split('T')[0] : '');
    let matchesDate = true;
    if (historyStartDate && auditDate) {
      matchesDate = matchesDate && (auditDate >= historyStartDate);
    }
    if (historyEndDate && auditDate) {
      matchesDate = matchesDate && (auditDate <= historyEndDate);
    }

    const matchesStatus = 
      statusFilter === 'all' ||
      (statusFilter === 'ok' && a.status === 'finalizado_ok') ||
      (statusFilter === 'divergentes' && a.status === 'finalizado_divergente') ||
      (statusFilter === 'reabertos' && (
        a.reopened === true ||
        a.reopeningRequested === true ||
        a.history?.some(h => 
          h.action.includes('Reabertura Aprovada') || 
          h.action.includes('Reaberto') ||
          h.action.includes('Mapa Reaberto') ||
          h.action.includes('Solicitação de Reabertura')
        )
      ));

    return matchesSearch && matchesDate && matchesStatus;
  });

  // Calculate stats for selected active session
  const getDiscrepancyTotals = (session: AuditSession) => {
    let missingCost = 0;
    let surplusCost = 0;
    let missingCount = 0;
    let surplusCount = 0;

    session.items.forEach(item => {
      const physical = item.rePhysicalQty !== undefined ? item.rePhysicalQty : item.physicalQty;
      const fiscal = item.fiscalQty ?? 0;
      const comodato = item.comodatoQty ?? 0;
      const recolha = item.recolhaQty ?? 0;
      const diff = physical - fiscal + comodato - recolha;
      if (diff < 0) {
        missingCount += Math.abs(diff);
        missingCost += Math.abs(diff) * item.cost;
      } else if (diff > 0) {
        surplusCount += diff;
        surplusCost += diff * item.cost;
      }
    });

    session.assets.forEach(asset => {
      const isExempt = isExemptAsset(asset.assetId, asset.assetName);
      if (isExempt) return;

      const physical = asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty;
      const fiscal = asset.fiscalQty ?? 0;
      const comodato = asset.comodatoQty ?? 0;
      const recolha = asset.recolhaQty ?? 0;
      const diff = physical - fiscal + comodato - recolha;
      const unitCost = getAssetUnitCost(asset.assetId, asset.assetName, asset.cost);
      if (diff < 0) {
        missingCount += Math.abs(diff);
        missingCost += Math.abs(diff) * unitCost;
      } else if (diff > 0) {
        surplusCount += diff;
        surplusCost += diff * unitCost;
      }
    });

    return { missingCost, surplusCost, missingCount, surplusCount };
  };

  // Download single audit as Excel spreadsheet
  const downloadSingleAuditExcel = (audit: AuditSession) => {
    try {
      const arrivalDateStr = audit.arrivalDate || new Date().toISOString().split('T')[0];
      const [year, month, day] = arrivalDateStr.split('-');
      const formattedDate = `${day}-${month}-${year}`;
      const filename = `Mapa_${audit.routeMap}_${audit.plate}_${formattedDate}.xlsx`;

      const wb = XLSX.utils.book_new();

      const disc = getDiscrepancyTotals(audit);
      const isOk = audit.status === 'finalizado_ok';
      const daysOnRoute = getDaysOnRoute(audit);

      // Sheet 1: Resumo do Mapa
      const summaryData: (string | number)[][] = [
        ['PAU BRASIL DISTRIBUIDORA DE BEBIDAS LTDA'],
        ['RELATÓRIO DE AUDITORIA E CONCILIAÇÃO DE RETORNO DE ROTA'],
        [''],
        ['CAMPO', 'VALOR'],
        ['Mapa de Rota', audit.routeMap],
        ['Placa do Veículo', audit.plate],
        ['Motorista', getDriverName(audit.driverId)],
        ['Ajudante', getHelperName(audit.helperId)],
        ['Data de Chegada', formattedDate],
        ['Tempo em Rota (dias)', daysOnRoute !== null ? `${daysOnRoute} dia(s)` : 'N/A'],
        ['Início Auditoria', audit.startTime ? new Date(audit.startTime).toLocaleString('pt-BR') : 'N/A'],
        ['Término Auditoria', audit.endTime ? new Date(audit.endTime).toLocaleString('pt-BR') : 'N/A'],
        ['Duração da Auditoria', getDurationText(audit.startTime, audit.endTime)],
        ['Status Fiscal', isOk ? '100% OK' : 'CONCILIADO DIVERGENTE'],
        ['Conferente Físico', audit.conferenteId || 'N/A'],
        ['Auxiliar Fiscal', audit.auxiliarId || 'N/A'],
        ['Total Itens Faltantes (Qtd)', disc.missingCount],
        ['Total Itens Sobrando (Qtd)', disc.surplusCount],
        ['Custo Prejuízo Faltas (R$)', disc.missingCost],
        ['Valor Sobras (R$)', disc.surplusCost],
        ['Observações Operacionais', audit.reconciliationNotes || audit.correctiveActionNotes || 'Sem observações']
      ];
      const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
      XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumo_Geral');

      // Sheet 2: Produtos Acabados (PA)
      if (audit.items && audit.items.length > 0) {
        const paRows: (string | number)[][] = [
          ['Código SKU', 'Descrição do Produto', 'Contagem Física', 'Saldo Fiscal', 'Comodato', 'Recolha', 'Diferença', 'Status', 'Preço Unitário (R$)', 'Impacto Financeiro (R$)']
        ];
        audit.items.forEach(item => {
          const phys = item.rePhysicalQty !== undefined ? item.rePhysicalQty : item.physicalQty;
          const fisc = item.fiscalQty ?? 0;
          const comodato = item.comodatoQty ?? 0;
          const recolha = item.recolhaQty ?? 0;
          const diff = (phys + comodato - recolha) - fisc;
          const unitPrice = getSkuClosedPrice(item.productCode, item.cost || 45.0);
          const impact = diff * unitPrice;
          paRows.push([
            item.productCode,
            item.productDescription || '',
            phys,
            fisc,
            comodato,
            recolha,
            diff,
            diff === 0 ? 'OK' : (diff < 0 ? 'FALTA' : 'SOBRA'),
            unitPrice,
            impact
          ]);
        });
        const wsPA = XLSX.utils.aoa_to_sheet(paRows);
        XLSX.utils.book_append_sheet(wb, wsPA, 'Produtos_PA');
      }

      // Sheet 3: Ativos de Giro (AG)
      if (audit.assets && audit.assets.length > 0) {
        const agRows: (string | number)[][] = [
          ['Código Ativo', 'Descrição do Ativo', 'Contagem Física', 'Saldo Fiscal', 'Comodato', 'Recolha', 'Diferença', 'Status']
        ];
        audit.assets.forEach(asset => {
          const code = getAssetCode(asset.assetId, asset.assetName);
          const isExempt = isExemptAsset(asset.assetId, asset.assetName);
          const phys = asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty;
          const fisc = asset.fiscalQty ?? 0;
          const comodato = asset.comodatoQty ?? 0;
          const recolha = asset.recolhaQty ?? 0;
          const diff = (phys + comodato - recolha) - fisc;
          agRows.push([
            code,
            asset.assetName || getAssetCanonicalName(code),
            phys,
            fisc,
            comodato,
            recolha,
            diff,
            isExempt ? 'ISENTO' : (diff === 0 ? 'OK' : (diff < 0 ? 'FALTA' : 'SOBRA'))
          ]);
        });
        const wsAG = XLSX.utils.aoa_to_sheet(agRows);
        XLSX.utils.book_append_sheet(wb, wsAG, 'Ativos_AG');
      }

      // Sheet 4: Avarias / Refugos
      if (audit.refugos && audit.refugos.length > 0) {
        const refRows: (string | number)[][] = [
          ['Ativo Danificado', 'Motivo do Descarte / Blitz', 'Quantidade']
        ];
        audit.refugos.forEach(ref => {
          refRows.push([ref.assetName, ref.reason, ref.qty]);
        });
        const wsRef = XLSX.utils.aoa_to_sheet(refRows);
        XLSX.utils.book_append_sheet(wb, wsRef, 'Avarias_Refugos');
      }

      // Sheet 5: Linha do Tempo / Log de Auditoria
      if (audit.history && audit.history.length > 0) {
        const histRows: (string | number)[][] = [
          ['Data/Hora', 'Responsável', 'Ação Realizada', 'Detalhes']
        ];
        audit.history.forEach(h => {
          histRows.push([
            new Date(h.timestamp).toLocaleString('pt-BR'),
            h.user,
            h.action,
            h.details || ''
          ]);
        });
        const wsHist = XLSX.utils.aoa_to_sheet(histRows);
        XLSX.utils.book_append_sheet(wb, wsHist, 'Linha_do_Tempo');
      }

      XLSX.writeFile(wb, filename);
    } catch (err: any) {
      console.error("Erro ao gerar Excel do mapa individual:", err);
      alert("Erro ao gerar a planilha Excel do mapa: " + err.message);
    }
  };

  // Download all history audits in a complete multi-sheet Excel file
  const downloadAllHistoryExcel = (auditsToExport: AuditSession[]) => {
    setIsExportingHistoryExcel(true);
    try {
      if (auditsToExport.length === 0) {
        alert("Nenhum mapa finalizado encontrado no histórico para exportar.");
        setIsExportingHistoryExcel(false);
        return;
      }

      const todayStr = new Date().toISOString().split('T')[0];
      const filename = `Historico_Completo_Mapas_${todayStr}.xlsx`;
      const wb = XLSX.utils.book_new();

      // Sheet 1: Todos os Mapas (Resumo Consolidado)
      const mapsHeaders = [
        'Mapa de Rota', 'Placa', 'Motorista', 'Ajudante', 'Data Chegada', 'Data Cadastro Rota',
        'Dias em Rota', 'Início Auditoria', 'Término Auditoria', 'Duração', 'Status Fiscal',
        'Conferente', 'Auxiliar Fiscal', 'Qtd Faltas (PA+AG)', 'Qtd Sobras (PA+AG)',
        'Custo Faltas (R$)', 'Valor Sobras (R$)', 'Reaberto?', 'Observações'
      ];
      const mapsData: any[][] = [mapsHeaders];

      // Sheet 2: Todos os Itens PA de todos os mapas
      const paHeaders = [
        'Mapa', 'Placa', 'Motorista', 'Data Chegada', 'Código SKU', 'Descrição do Produto',
        'Qtd Física', 'Qtd Fiscal', 'Diferença', 'Status', 'Preço Unitário (R$)', 'Impacto Financeiro (R$)'
      ];
      const paData: any[][] = [paHeaders];

      // Sheet 3: Todos os Ativos AG de todos os mapas
      const agHeaders = [
        'Mapa', 'Placa', 'Motorista', 'Data Chegada', 'Código Ativo', 'Descrição Ativo',
        'Qtd Física', 'Qtd Fiscal', 'Diferença', 'Status'
      ];
      const agData: any[][] = [agHeaders];

      // Sheet 4: Avarias / Refugos
      const avariasHeaders = [
        'Mapa', 'Placa', 'Motorista', 'Data Chegada', 'Ativo Danificado', 'Motivo Descarte', 'Quantidade'
      ];
      const avariasData: any[][] = [avariasHeaders];

      // Sheet 5: Histórico de Eventos
      const eventsHeaders = [
        'Mapa', 'Placa', 'Data/Hora', 'Responsável', 'Ação', 'Detalhes'
      ];
      const eventsData: any[][] = [eventsHeaders];

      auditsToExport.forEach(audit => {
        const disc = getDiscrepancyTotals(audit);
        const isOk = audit.status === 'finalizado_ok';
        const daysOnRoute = getDaysOnRoute(audit);
        const matchingRoute = importedRoutes.find(r => r.routeMap.toUpperCase() === audit.routeMap.trim().toUpperCase());
        const cadastroDate = matchingRoute?.routeDate || 'N/A';
        const reopenInfo = getReopeningInfo(audit);

        mapsData.push([
          audit.routeMap,
          audit.plate,
          getDriverName(audit.driverId),
          getHelperName(audit.helperId),
          audit.arrivalDate,
          cadastroDate,
          daysOnRoute !== null ? daysOnRoute : 'N/A',
          audit.startTime ? new Date(audit.startTime).toLocaleString('pt-BR') : 'N/A',
          audit.endTime ? new Date(audit.endTime).toLocaleString('pt-BR') : 'N/A',
          getDurationText(audit.startTime, audit.endTime),
          isOk ? '100% OK' : 'DIVERGENTE',
          audit.conferenteId || 'N/A',
          audit.auxiliarId || 'N/A',
          disc.missingCount,
          disc.surplusCount,
          disc.missingCost,
          disc.surplusCost,
          reopenInfo.isReopened ? 'SIM' : 'NÃO',
          audit.reconciliationNotes || audit.correctiveActionNotes || ''
        ]);

        audit.items?.forEach(item => {
          const phys = item.rePhysicalQty !== undefined ? item.rePhysicalQty : item.physicalQty;
          const fisc = item.fiscalQty ?? 0;
          const comodato = item.comodatoQty ?? 0;
          const recolha = item.recolhaQty ?? 0;
          const diff = (phys + comodato - recolha) - fisc;
          const unitPrice = getSkuClosedPrice(item.productCode, item.cost || 45.0);
          paData.push([
            audit.routeMap,
            audit.plate,
            getDriverName(audit.driverId),
            audit.arrivalDate,
            item.productCode,
            item.productDescription || '',
            phys,
            fisc,
            diff,
            diff === 0 ? 'OK' : (diff < 0 ? 'FALTA' : 'SOBRA'),
            unitPrice,
            diff * unitPrice
          ]);
        });

        audit.assets?.forEach(asset => {
          const code = getAssetCode(asset.assetId, asset.assetName);
          const isExempt = isExemptAsset(asset.assetId, asset.assetName);
          const phys = asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty;
          const fisc = asset.fiscalQty ?? 0;
          const comodato = asset.comodatoQty ?? 0;
          const recolha = asset.recolhaQty ?? 0;
          const diff = (phys + comodato - recolha) - fisc;
          agData.push([
            audit.routeMap,
            audit.plate,
            getDriverName(audit.driverId),
            audit.arrivalDate,
            code,
            asset.assetName || getAssetCanonicalName(code),
            phys,
            fisc,
            diff,
            isExempt ? 'ISENTO' : (diff === 0 ? 'OK' : (diff < 0 ? 'FALTA' : 'SOBRA'))
          ]);
        });

        audit.refugos?.forEach(ref => {
          avariasData.push([
            audit.routeMap,
            audit.plate,
            getDriverName(audit.driverId),
            audit.arrivalDate,
            ref.assetName,
            ref.reason,
            ref.qty
          ]);
        });

        audit.history?.forEach(h => {
          eventsData.push([
            audit.routeMap,
            audit.plate,
            new Date(h.timestamp).toLocaleString('pt-BR'),
            h.user,
            h.action,
            h.details || ''
          ]);
        });
      });

      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(mapsData), 'Todos_Mapas');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(paData), 'Itens_PA_Geral');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(agData), 'Ativos_AG_Geral');
      if (avariasData.length > 1) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(avariasData), 'Avarias_Refugos');
      }
      if (eventsData.length > 1) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(eventsData), 'Linha_do_Tempo');
      }

      XLSX.writeFile(wb, filename);
    } catch (err: any) {
      console.error("Erro ao exportar histórico completo em Excel:", err);
      alert("Erro ao gerar o arquivo Excel do histórico: " + err.message);
    } finally {
      setIsExportingHistoryExcel(false);
    }
  };

  // Download executive consolidated history report in PDF
  const downloadHistoryConsolidatedPDF = (auditsToExport: AuditSession[]) => {
    setIsExportingHistoryPDF(true);
    try {
      if (auditsToExport.length === 0) {
        alert("Nenhum mapa finalizado encontrado no histórico para exportar.");
        setIsExportingHistoryPDF(false);
        return;
      }

      const doc = new jsPDF();
      let currentY = 15;

      const checkPageBreak = (neededHeight: number) => {
        if (currentY + neededHeight > 275) {
          doc.addPage();
          currentY = 15;
          return true;
        }
        return false;
      };

      // Header
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text("PAU BRASIL DISTRIBUIDORA DE BEBIDAS LTDA", 14, currentY);
      currentY += 5;

      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text("Guarabira / PB - CEP: 58200-000 | Fone: (83) 3271-1000", 14, currentY);
      currentY += 4;
      doc.text("CONTROLE DE ACURACIDADE - PACOTE PREJUÍZO (LOGÍSTICA)", 14, currentY);
      currentY += 4;

      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.5);
      doc.line(14, currentY, 196, currentY);
      currentY += 8;

      // Title
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text("RELATÓRIO CONSOLIDADO DO HISTÓRICO DE AUDITORIAS DE RETORNO", 14, currentY);
      currentY += 6;

      // Summary Dashboard in PDF
      const totalMaps = auditsToExport.length;
      const okMaps = auditsToExport.filter(a => a.status === 'finalizado_ok').length;
      const divMaps = auditsToExport.filter(a => a.status === 'finalizado_divergente').length;

      let missingQtyTotal = 0;
      let surplusQtyTotal = 0;
      let lossValueTotal = 0;
      let surplusValueTotal = 0;

      auditsToExport.forEach(audit => {
        const disc = getDiscrepancyTotals(audit);
        missingQtyTotal += disc.missingCount;
        surplusQtyTotal += disc.surplusCount;
        lossValueTotal += disc.missingCost;
        surplusValueTotal += disc.surplusCost;
      });

      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.rect(14, currentY, 182, 22, "FD");

      doc.setFont("Helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Total de Mapas:`, 18, currentY + 6);
      doc.text(`Mapas 100% OK:`, 65, currentY + 6);
      doc.text(`Mapas Divergentes:`, 115, currentY + 6);
      doc.text(`Data de Emissão:`, 160, currentY + 6);

      doc.text(`Faltas Totais:`, 18, currentY + 16);
      doc.text(`Prejuízo Faltas:`, 65, currentY + 16);
      doc.text(`Sobras Totais:`, 115, currentY + 16);
      doc.text(`Valor Sobras:`, 160, currentY + 16);

      doc.setFont("Helvetica", "bold");
      doc.setTextColor(15, 23, 42);
      doc.text(`${totalMaps} mapas`, 18, currentY + 10);
      doc.setTextColor(16, 124, 65);
      doc.text(`${okMaps} mapas`, 65, currentY + 10);
      doc.setTextColor(220, 38, 38);
      doc.text(`${divMaps} mapas`, 115, currentY + 10);
      doc.setTextColor(15, 23, 42);
      doc.text(`${new Date().toLocaleDateString('pt-BR')}`, 160, currentY + 10);

      doc.setTextColor(220, 38, 38);
      doc.text(`${missingQtyTotal} itens`, 18, currentY + 20);
      doc.text(`R$ ${lossValueTotal.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`, 65, currentY + 20);
      doc.setTextColor(217, 119, 6);
      doc.text(`${surplusQtyTotal} itens`, 115, currentY + 20);
      doc.text(`R$ ${surplusValueTotal.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`, 160, currentY + 20);

      currentY += 28;

      // Table Header
      doc.setFillColor(30, 41, 59);
      doc.rect(14, currentY, 182, 6.5, "F");
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);
      doc.text("Mapa", 16, currentY + 4.5);
      doc.text("Placa", 36, currentY + 4.5);
      doc.text("Motorista", 56, currentY + 4.5);
      doc.text("Chegada", 108, currentY + 4.5);
      doc.text("Duração", 126, currentY + 4.5);
      doc.text("Status", 146, currentY + 4.5);
      doc.text("Faltas/Sobras", 170, currentY + 4.5);
      currentY += 6.5;

      doc.setFont("Helvetica", "normal");
      doc.setTextColor(51, 65, 85);

      auditsToExport.forEach(audit => {
        checkPageBreak(7.5);
        const disc = getDiscrepancyTotals(audit);
        const isOk = audit.status === 'finalizado_ok';
        const formattedArrival = audit.arrivalDate ? new Date(audit.arrivalDate + 'T00:00:00').toLocaleDateString('pt-BR') : 'N/A';
        const driver = getDriverName(audit.driverId).substring(0, 24);

        doc.setFontSize(7);
        doc.text(`${audit.routeMap}`, 16, currentY + 4.5);
        doc.text(`${audit.plate}`, 36, currentY + 4.5);
        doc.text(`${driver}`, 56, currentY + 4.5);
        doc.text(`${formattedArrival}`, 108, currentY + 4.5);
        doc.text(`${getDurationText(audit.startTime, audit.endTime)}`, 126, currentY + 4.5);

        doc.setFont("Helvetica", "bold");
        if (isOk) {
          doc.setTextColor(16, 124, 65);
          doc.text("100% OK", 146, currentY + 4.5);
        } else {
          doc.setTextColor(220, 38, 38);
          doc.text("DIVERGENTE", 146, currentY + 4.5);
        }

        doc.setFont("Helvetica", "normal");
        doc.setTextColor(51, 65, 85);
        if (isOk) {
          doc.text("-", 170, currentY + 4.5);
        } else {
          doc.text(`F:${disc.missingCount} | S:${disc.surplusCount}`, 170, currentY + 4.5);
        }

        doc.setDrawColor(241, 245, 249);
        doc.line(14, currentY + 6, 196, currentY + 6);
        currentY += 6;
      });

      // Signatures
      checkPageBreak(35);
      currentY += 10;
      doc.setDrawColor(203, 213, 225);
      doc.line(14, currentY, 65, currentY);
      doc.line(78, currentY, 129, currentY);
      doc.line(142, currentY, 193, currentY);

      doc.setFont("Helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text("CONFERENTE RESPONSÁVEL", 14, currentY + 4);
      doc.text("FISCAL DE RETORNO", 78, currentY + 4);
      doc.text("COORDENADOR LOGÍSTICA", 142, currentY + 4);

      const todayStr = new Date().toISOString().split('T')[0];
      doc.save(`Relatorio_Consolidado_Historico_${todayStr}.pdf`);
    } catch (err: any) {
      console.error("Erro ao gerar PDF consolidado do histórico:", err);
      alert("Erro ao gerar o PDF consolidado do histórico: " + err.message);
    } finally {
      setIsExportingHistoryPDF(false);
    }
  };

  // Download all individual PDFs packaged in a single ZIP file
  const downloadBatchHistoryPDFs = async (auditsToExport: AuditSession[]) => {
    if (auditsToExport.length === 0) {
      alert("Nenhum mapa finalizado encontrado no histórico para exportação.");
      return;
    }
    
    setIsBatchDownloadingHistory(true);
    let success = 0;
    try {
      const zip = new JSZip();
      const folderName = `Auditorias_PDFs_${auditsToExport.length}_Mapas`;
      const zipFolder = zip.folder(folderName) || zip;

      for (let i = 0; i < auditsToExport.length; i++) {
        const audit = auditsToExport[i];
        setBatchDownloadProgress({ current: i + 1, total: auditsToExport.length, map: audit.routeMap });
        try {
          const res: any = await downloadSingleAuditPDF(audit, true);
          if (res && res.success && res.doc) {
            const pdfBlob = res.doc.output('blob');
            zipFolder.file(res.filename, pdfBlob);
            success++;
          }
        } catch (e) {
          console.error(`Erro ao gerar PDF do mapa ${audit.routeMap}:`, e);
        }
      }

      if (success === 0) {
        alert("Não foi possível gerar os arquivos PDF dos mapas.");
        return;
      }

      setBatchDownloadProgress({ current: auditsToExport.length, total: auditsToExport.length, map: 'Compactando arquivo ZIP...' });
      const content = await zip.generateAsync({ type: 'blob' });

      const todayStr = new Date().toISOString().split('T')[0];
      const zipFilename = `Auditorias_PDFs_${auditsToExport.length}_Mapas_${todayStr}.zip`;

      const link = document.createElement('a');
      link.href = URL.createObjectURL(content);
      link.download = zipFilename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(link.href);

      alert(`Download de todos os ${success} PDFs concluído com sucesso em arquivo ZIP único!\n\nArquivo: ${zipFilename}\n\nBasta extrair no diretório da rede:\nP:\\Guarabira\\2026\\04.LOGISTICA\\ARMAZÉM\\3.0 ACURACIDADE\\3.1 PACOTE PREJUIZO\\FALTAS EM ROTA\\RETORNO DE ROTA`);
    } catch (err: any) {
      console.error("Erro durante a geração do pacote ZIP de PDFs:", err);
      alert("Ocorreu um erro ao gerar o arquivo ZIP: " + err.message);
    } finally {
      setIsBatchDownloadingHistory(false);
      setBatchDownloadProgress(null);
    }
  };

  // Download single audit as JSON format
  const downloadSingleAuditJSON = async (audit: AuditSession) => {
    try {
      // Fetch associated photos from ImageDB
      const photos = await ImageDB.getPhotosByAudit(audit.id);

      const arrivalDateStr = audit.arrivalDate || new Date().toISOString().split('T')[0];
      const [year, month, day] = arrivalDateStr.split('-');
      const formattedDate = `${day}-${month}-${year}`;
      const filename = `Mapa_${audit.routeMap}_${audit.plate}_${formattedDate}.json`;

      const disc = getDiscrepancyTotals(audit);
      const isOk = audit.status === 'finalizado_ok';
      const daysOnRoute = getDaysOnRoute(audit);
      const matchingRoute = importedRoutes.find(r => r.routeMap.toUpperCase() === audit.routeMap.trim().toUpperCase());
      const reopenInfo = getReopeningInfo(audit);

      const auditPayload = {
        id: audit.id,
        routeMap: audit.routeMap,
        unifiedMaps: audit.unifiedMaps || [],
        plate: audit.plate,
        driverId: audit.driverId,
        driverName: getDriverName(audit.driverId),
        helperId: audit.helperId || null,
        helperName: getHelperName(audit.helperId),
        arrivalDate: audit.arrivalDate,
        routeDate: matchingRoute?.routeDate || null,
        daysOnRoute: daysOnRoute,
        startTime: audit.startTime,
        endTime: audit.endTime,
        duration: getDurationText(audit.startTime, audit.endTime),
        status: audit.status,
        statusDescription: isOk ? '100% OK' : 'DIVERGENTE',
        conferenteId: audit.conferenteId || null,
        auxiliarId: audit.auxiliarId || null,
        reopened: reopenInfo.isReopened,
        reopenedAt: reopenInfo.reopenedAt || null,
        observations: audit.reconciliationNotes || audit.correctiveActionNotes || null,
        totals: {
          missingItemsCount: disc.missingCount,
          surplusItemsCount: disc.surplusCount,
          missingCostBRL: disc.missingCost,
          surplusValueBRL: disc.surplusCost,
          photosCount: photos.length
        },
        itemsPA: (audit.items || []).map(item => {
          const phys = item.rePhysicalQty !== undefined ? item.rePhysicalQty : item.physicalQty;
          const fisc = item.fiscalQty ?? 0;
          const comodato = item.comodatoQty ?? 0;
          const recolha = item.recolhaQty ?? 0;
          const diff = (phys + comodato - recolha) - fisc;
          const unitPrice = getSkuClosedPrice(item.productCode, item.cost || 45.0);
          return {
            productCode: item.productCode,
            productDescription: item.productDescription || '',
            physicalQty: phys,
            fiscalQty: fisc,
            comodatoQty: comodato,
            recolhaQty: recolha,
            difference: diff,
            status: diff === 0 ? 'OK' : (diff < 0 ? 'FALTA' : 'SOBRA'),
            unitPriceBRL: unitPrice,
            financialImpactBRL: diff * unitPrice
          };
        }),
        assetsAG: (audit.assets || []).map(asset => {
          const code = getAssetCode(asset.assetId, asset.assetName);
          const isExempt = isExemptAsset(asset.assetId, asset.assetName);
          const phys = asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty;
          const fisc = asset.fiscalQty ?? 0;
          const comodato = asset.comodatoQty ?? 0;
          const recolha = asset.recolhaQty ?? 0;
          const diff = (phys + comodato - recolha) - fisc;
          const unitPrice = getAssetUnitCost(asset.assetId, asset.assetName, asset.cost);
          return {
            assetCode: code,
            assetName: asset.assetName || getAssetCanonicalName(code),
            physicalQty: phys,
            fiscalQty: fisc,
            comodatoQty: comodato,
            recolhaQty: recolha,
            difference: diff,
            status: isExempt ? 'ISENTO' : (diff === 0 ? 'OK' : (diff < 0 ? 'FALTA' : 'SOBRA')),
            unitPriceBRL: isExempt ? 0 : unitPrice,
            financialImpactBRL: isExempt ? 0 : diff * unitPrice
          };
        }),
        refugosAvarias: (audit.refugos || []).map(ref => ({
          assetName: ref.assetName,
          reason: ref.reason,
          quantity: ref.qty
        })),
        photos: photos.map(p => ({
          id: p.id,
          itemCode: p.itemCode,
          itemName: p.itemName,
          type: p.type,
          timestamp: p.timestamp,
          conferenteId: p.conferenteId,
          photoUrl: p.photoUrl
        })),
        historyTimeline: (audit.history || []).map(h => ({
          timestamp: h.timestamp,
          user: h.user,
          action: h.action,
          details: h.details || ''
        }))
      };

      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(auditPayload, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute("href", dataStr);
      downloadAnchor.setAttribute("download", filename);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
    } catch (err: any) {
      console.error("Erro ao gerar JSON do mapa individual:", err);
      alert("Erro ao gerar o arquivo JSON do mapa: " + err.message);
    }
  };

  // Download all history audits as a JSON file
  const downloadAllHistoryJSON = async (auditsToExport: AuditSession[]) => {
    setIsExportingHistoryJSON(true);
    try {
      if (auditsToExport.length === 0) {
        alert("Nenhum mapa finalizado encontrado no histórico para exportar.");
        setIsExportingHistoryJSON(false);
        return;
      }

      const todayStr = new Date().toISOString().split('T')[0];
      const filename = `Historico_Completo_Mapas_${todayStr}.json`;

      const formattedAudits = await Promise.all(auditsToExport.map(async (audit) => {
        const photos = await ImageDB.getPhotosByAudit(audit.id);
        const disc = getDiscrepancyTotals(audit);
        const isOk = audit.status === 'finalizado_ok';
        const daysOnRoute = getDaysOnRoute(audit);
        const matchingRoute = importedRoutes.find(r => r.routeMap.toUpperCase() === audit.routeMap.trim().toUpperCase());
        const reopenInfo = getReopeningInfo(audit);

        return {
          id: audit.id,
          routeMap: audit.routeMap,
          unifiedMaps: audit.unifiedMaps || [],
          plate: audit.plate,
          driverId: audit.driverId,
          driverName: getDriverName(audit.driverId),
          helperId: audit.helperId || null,
          helperName: getHelperName(audit.helperId),
          arrivalDate: audit.arrivalDate,
          routeDate: matchingRoute?.routeDate || null,
          daysOnRoute: daysOnRoute,
          startTime: audit.startTime,
          endTime: audit.endTime,
          duration: getDurationText(audit.startTime, audit.endTime),
          status: audit.status,
          statusDescription: isOk ? '100% OK' : 'DIVERGENTE',
          conferenteId: audit.conferenteId || null,
          auxiliarId: audit.auxiliarId || null,
          reopened: reopenInfo.isReopened,
          reopenedAt: reopenInfo.reopenedAt || null,
          observations: audit.reconciliationNotes || audit.correctiveActionNotes || null,
          totals: {
            missingItemsCount: disc.missingCount,
            surplusItemsCount: disc.surplusCount,
            missingCostBRL: disc.missingCost,
            surplusValueBRL: disc.surplusCost,
            photosCount: photos.length
          },
          itemsPA: (audit.items || []).map(item => {
            const phys = item.rePhysicalQty !== undefined ? item.rePhysicalQty : item.physicalQty;
            const fisc = item.fiscalQty ?? 0;
            const comodato = item.comodatoQty ?? 0;
            const recolha = item.recolhaQty ?? 0;
            const diff = (phys + comodato - recolha) - fisc;
            const unitPrice = getSkuClosedPrice(item.productCode, item.cost || 45.0);
            return {
              productCode: item.productCode,
              productDescription: item.productDescription || '',
              physicalQty: phys,
              fiscalQty: fisc,
              comodatoQty: comodato,
              recolhaQty: recolha,
              difference: diff,
              status: diff === 0 ? 'OK' : (diff < 0 ? 'FALTA' : 'SOBRA'),
              unitPriceBRL: unitPrice,
              financialImpactBRL: diff * unitPrice
            };
          }),
          assetsAG: (audit.assets || []).map(asset => {
            const code = getAssetCode(asset.assetId, asset.assetName);
            const isExempt = isExemptAsset(asset.assetId, asset.assetName);
            const phys = asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty;
            const fisc = asset.fiscalQty ?? 0;
            const comodato = asset.comodatoQty ?? 0;
            const recolha = asset.recolhaQty ?? 0;
            const diff = (phys + comodato - recolha) - fisc;
            const unitPrice = getAssetUnitCost(asset.assetId, asset.assetName, asset.cost);
            return {
              assetCode: code,
              assetName: asset.assetName || getAssetCanonicalName(code),
              physicalQty: phys,
              fiscalQty: fisc,
              comodatoQty: comodato,
              recolhaQty: recolha,
              difference: diff,
              status: isExempt ? 'ISENTO' : (diff === 0 ? 'OK' : (diff < 0 ? 'FALTA' : 'SOBRA')),
              unitPriceBRL: isExempt ? 0 : unitPrice,
              financialImpactBRL: isExempt ? 0 : diff * unitPrice
            };
          }),
          refugosAvarias: (audit.refugos || []).map(ref => ({
            assetName: ref.assetName,
            reason: ref.reason,
            quantity: ref.qty
          })),
          photos: photos.map(p => ({
            id: p.id,
            itemCode: p.itemCode,
            itemName: p.itemName,
            type: p.type,
            timestamp: p.timestamp,
            conferenteId: p.conferenteId,
            photoUrl: p.photoUrl
          })),
          historyTimeline: (audit.history || []).map(h => ({
            timestamp: h.timestamp,
            user: h.user,
            action: h.action,
            details: h.details || ''
          }))
        };
      }));

      const exportPayload = {
        metadata: {
          company: "PAU BRASIL DISTRIBUIDORA DE BEBIDAS LTDA",
          title: "Histórico Consolidado de Auditorias de Retorno de Rota",
          exportDate: new Date().toISOString(),
          totalAudits: auditsToExport.length,
          generatedBy: currentUser.name,
          userRole: currentUser.role
        },
        audits: formattedAudits
      };

      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(exportPayload, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute("href", dataStr);
      downloadAnchor.setAttribute("download", filename);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
    } catch (err: any) {
      console.error("Erro ao exportar histórico completo em JSON:", err);
      alert("Erro ao gerar o arquivo JSON do histórico: " + err.message);
    } finally {
      setIsExportingHistoryJSON(false);
    }
  };

  const handleOpenBackupModal = async () => {
    setLoadingBackupPhotos(true);
    try {
      const photos = await ImageDB.getAllPhotos();
      setBackupPhotos(photos || []);
    } catch (e) {
      console.error("Error loading photos for backup:", e);
    } finally {
      setLoadingBackupPhotos(false);
      setShowBackupModal(true);
    }
  };

  return (
    <div className="w-full px-2 sm:px-6 lg:px-8 py-4 sm:py-8" id="fiscal_view">
      <div className={canScoreEmpilhadores && showEmpilhadorSideGuide ? 'xl:flex xl:items-start xl:gap-5' : ''}>
        <div className="flex-1 min-w-0">
      {/* ALERTA DE MAPAS BAIXADOS PARA O FINANCEIRO (FECHAMENTO NO PROMAX) */}
      {currentUser.role === 'financeiro' && unacknowledgedBaixas.length > 0 && (
        <div className="mb-6 bg-gradient-to-r from-indigo-50 to-blue-50 border-2 border-indigo-200 rounded-2xl p-5 shadow-lg animate-fade-in">
          <div className="flex items-start space-x-4">
            <div className="bg-indigo-600 text-white p-3 rounded-xl shadow-md shrink-0">
              <ShieldAlert className="h-6 w-6 animate-pulse" />
            </div>
            <div className="flex-1 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h3 className="font-sans font-black text-sm sm:text-base text-indigo-900 uppercase tracking-tight flex items-center gap-1.5">
                    🚨 Mapas Aguardando Fechamento no Promax
                  </h3>
                  <p className="text-xs text-indigo-700 font-medium">
                    As colaboradoras realizaram a baixa fiscal dos mapas abaixo. É necessário efetuar o fechamento definitivo correspondente no sistema <strong>Promax</strong>.
                  </p>
                </div>
                <span className="bg-indigo-200/80 text-indigo-800 text-[10px] font-black px-2.5 py-1 rounded-full uppercase font-mono shadow-3xs border border-indigo-300 animate-pulse shrink-0">
                  {unacknowledgedBaixas.length} Pendente{unacknowledgedBaixas.length > 1 ? 's' : ''}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 pt-2">
                {unacknowledgedBaixas.map((audit) => {
                  const isOk = audit.status === 'finalizado_ok';
                  const fechamentoLog = audit.history?.find(h => h.action.includes('Baixa Concluída')) || audit.history?.[audit.history.length - 1];
                  const fechamentoTime = fechamentoLog ? new Date(fechamentoLog.timestamp).toLocaleString('pt-BR') : 'N/A';
                  
                  return (
                    <div key={audit.id} className="bg-white border border-indigo-150 rounded-xl p-3.5 shadow-2xs flex flex-col justify-between space-y-3 hover:border-indigo-300 transition-all">
                      <div className="space-y-1.5">
                        <div className="flex justify-between items-center">
                          <span className="font-sans font-black text-sm text-slate-800">{audit.routeMap}</span>
                          <span className={`text-[8px] font-black uppercase px-2 py-0.5 rounded-full ${
                            isOk ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                          }`}>
                            {isOk ? 'Saldo OK' : 'Divergente'}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono space-y-0.5 leading-relaxed">
                          <div>🚗 <strong>Placa:</strong> {audit.plate}</div>
                          <div>👤 <strong>Motorista:</strong> {getDriverName(audit.driverId)}</div>
                          <div>🕒 <strong>Baixado em:</strong> {fechamentoTime}</div>
                          <div>👩‍💻 <strong>Por:</strong> {fechamentoLog?.user || 'Colaboradora'}</div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleAcknowledgePromax(audit.id)}
                        className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 active:scale-98 text-white font-sans font-black text-xs rounded-xl transition-all shadow-md cursor-pointer flex items-center justify-center space-x-1 border border-indigo-500"
                      >
                        <Check className="h-4 w-4" />
                        <span>Marcar como Ciente / Fechado no Promax</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Upper Navigation Header */}
      <div className="bg-slate-800 rounded-2xl p-6 mb-8 text-white shadow-xl border border-slate-700 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <span className="bg-amber-500 text-slate-950 font-mono text-xxs font-bold uppercase tracking-widest px-2.5 py-1 rounded-full">
            Painel Fiscal (Reconciliação & Baixas)
          </span>
          <h1 className="text-3xl font-sans font-bold tracking-tight text-white mt-3">
            Confronto de Saldo Físico vs Fiscal
          </h1>
          <p className="text-slate-300 mt-1 text-sm max-w-2xl">
            Verifique as aferições do Conferente Física, compare com o Saldo Fiscal de Retorno e aprove os retornos de rota. Lance reconferências caso encontre divergências inexplicáveis.
          </p>
        </div>
        
        <div className="flex items-center space-x-2.5 shrink-0 relative flex-wrap gap-y-2">
          {canScoreEmpilhadores && (
            <button
              type="button"
              onClick={() => setShowEmpilhadorSideGuide(prev => !prev)}
              className={`p-2.5 rounded-xl border transition-all duration-200 flex items-center space-x-2 cursor-pointer ${
                showEmpilhadorSideGuide
                  ? 'bg-amber-500 text-slate-950 border-amber-400 font-black shadow-md'
                  : 'bg-slate-700 hover:bg-slate-600 text-amber-300 border-slate-600 font-bold'
              }`}
              title="Abrir/Ocultar Guia Lateral de Pontuação dos Empilhadores"
            >
              <Award className="h-4 w-4 shrink-0" />
              <span className="font-sans text-xs">
                {showEmpilhadorSideGuide ? 'Guia Empilhadores (Ativa)' : 'Pontuar Empilhadores'}
              </span>
            </button>
          )}
          {/* NOTIFICATION BUBBLE FROM MONITORAMENTO */}
          {(() => {
            const pernoiteForecasts = returnForecasts.filter(f => isForecastActivePernoite(f, audits, importedRoutes));
            const emRotaWithEta = returnForecasts.filter(f => f.tripStatus !== 'pernoitam' && f.eta && f.status !== 'no_patio');
            const totalNotifications = pernoiteForecasts.length + emRotaWithEta.length;

            return (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowMonitorAlerts(!showMonitorAlerts)}
                  className={`relative p-2.5 rounded-xl border transition-all duration-300 flex items-center space-x-2 cursor-pointer ${
                    totalNotifications > 0 
                      ? 'bg-amber-500/15 border-amber-500/40 hover:bg-amber-500/25 text-amber-400 animate-pulse-slow' 
                      : 'bg-slate-700 border-slate-600 hover:bg-slate-650 text-slate-400'
                  }`}
                  title="Alertas de Rastreamento (Pernoites e Previsões)"
                >
                  <Clock className="h-4.5 w-4.5" />
                  <span className="font-sans font-bold text-xs text-white">Pernoites & Chegadas</span>
                  {totalNotifications > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 bg-red-600 text-white font-mono text-[9px] font-extrabold h-4.5 w-4.5 rounded-full flex items-center justify-center animate-bounce shadow-md border border-slate-800">
                      {totalNotifications}
                    </span>
                  )}
                </button>

                {showMonitorAlerts && (
                  <div className="absolute right-0 top-12 mt-2 w-80 md:w-96 bg-white border border-slate-200 text-slate-900 rounded-2xl shadow-2xl p-4 z-50 animate-fade-in space-y-4 font-sans">
                    <div className="flex justify-between items-center pb-2 border-b border-slate-100">
                      <span className="font-sans font-black text-xs text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                        <Clock className="h-4 w-4 text-amber-500" />
                        Alertas do Rastreamento
                      </span>
                      <button 
                        type="button"
                        onClick={() => setShowMonitorAlerts(false)}
                        className="text-slate-400 hover:text-slate-600 font-bold text-xs px-2 py-0.5 rounded hover:bg-slate-100 transition-all cursor-pointer"
                      >
                        Fechar
                      </button>
                    </div>

                    {/* SECTION 1: PERNOITE */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center text-[10px] font-extrabold text-amber-600 uppercase tracking-wider">
                        <span>🌙 IRÃO PERNOITAR ({pernoiteForecasts.length})</span>
                      </div>
                      {pernoiteForecasts.length === 0 ? (
                        <p className="text-[11px] text-slate-400 italic">Nenhum veículo em pernoite cadastrado.</p>
                      ) : (
                        <div className="space-y-1.5 max-h-[140px] overflow-y-auto pr-1">
                          {pernoiteForecasts.map((f) => (
                            <div key={f.id} className="bg-amber-50/70 p-2 rounded-lg border border-amber-200 space-y-1 text-xxs">
                              <div className="flex justify-between items-center">
                                <span className="font-extrabold text-slate-950 font-mono">MAPA {f.routeMap}</span>
                                <span className="bg-amber-100 text-amber-800 font-black text-[8px] uppercase px-1.5 py-0.2 rounded font-mono">🌙 Pernoitar</span>
                              </div>
                              <div className="text-slate-600 font-sans">
                                <div><strong>Placa:</strong> {f.plate} | <strong>Motorista:</strong> {f.driverName}</div>
                                <div><strong>Previsão de Retorno:</strong> {f.eta}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* SECTION 2: ETA PREVISOES */}
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <div className="flex justify-between items-center text-[10px] font-extrabold text-indigo-600 uppercase tracking-wider">
                        <span>⏰ PREVISÕES DE CHEGADA ({emRotaWithEta.length})</span>
                      </div>
                      {emRotaWithEta.length === 0 ? (
                        <p className="text-[11px] text-slate-400 italic">Nenhuma nova previsão de chegada.</p>
                      ) : (
                        <div className="space-y-1.5 max-h-[140px] overflow-y-auto pr-1">
                          {emRotaWithEta.map((f) => (
                            <div key={f.id} className="bg-indigo-50/40 p-2 rounded-lg border border-indigo-150 space-y-1 text-xxs">
                              <div className="flex justify-between items-center">
                                <span className="font-extrabold text-slate-950 font-mono">MAPA {f.routeMap}</span>
                                <span className="bg-indigo-100 text-indigo-800 font-bold text-[8px] uppercase px-1.5 py-0.2 rounded font-mono">⏰ Em Rota</span>
                              </div>
                              <div className="text-slate-600 font-sans">
                                <div><strong>Placa:</strong> {f.plate} | <strong>Motorista:</strong> {f.driverName}</div>
                                <div className="text-indigo-900 font-bold"><strong>Previsão ETA:</strong> {f.eta}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {activeSession && (
            <button
              onClick={() => {
                setActiveSession(null);
                setReconciliationNotes('');
              }}
              className="bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold px-4 py-2.5 rounded-lg border border-slate-600 transition"
            >
              Voltar para Listagem
            </button>
          )}
        </div>
      </div>

      {!activeSession ? (
        <div className="space-y-8">
          
          {/* Section: Sincronizador de Liberação Diária (Spreadsheet Route Import) */}
          {activeTab === 'sincronizador' && (currentUser.role === 'gestor' || currentUser.role === 'auxiliar_logistica') && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-6">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center pb-4 border-b border-slate-100 gap-4">
              <div className="flex items-center space-x-3">
                <div className="bg-emerald-100 text-emerald-800 p-2.5 rounded-xl">
                  <FileSpreadsheet className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="font-sans font-bold text-lg text-slate-900 uppercase">Sincronizador & Importador de Rotas</h2>
                  <p className="text-xs text-slate-400 mt-0.5">Importe a planilha diária para prever as rotas e placas de amanhã.</p>
                  <div className="mt-2 inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-800 px-2.5 py-1 rounded-md border border-emerald-150 text-[11px] font-semibold">
                    <span>Rotina do Promax para exportar rotas:</span>
                    <strong className="text-emerald-900 font-mono bg-white px-1.5 py-0.2 rounded border border-emerald-200">03.11.49.02</strong>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                <div className="flex items-center space-x-2 bg-slate-50 border border-slate-200 rounded-lg p-1.5 px-3">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Data da Rota:</span>
                  <input
                    type="date"
                    value={routeImportDate}
                    onChange={(e) => setRouteImportDate(e.target.value)}
                    className="text-xs bg-transparent border-none text-slate-900 focus:outline-none font-semibold font-mono cursor-pointer"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setRouteImportDate(getTodayLocalDateStr())}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs ${
                    routeImportDate === getTodayLocalDateStr()
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300'
                  }`}
                  title="Voltar para a data de hoje"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  <span>Hoje</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const activeDateRoutes = (importedRoutes || []).filter(r => r.routeDate === routeImportDate);
                    if (activeDateRoutes.length === 0) {
                      alert('Nenhum mapa importado para esta data.');
                      return;
                    }
                    requestConfirm(
                      "⚠️ Apagar Mapas do Dia?",
                      `Tem certeza que deseja apagar TODOS os ${activeDateRoutes.length} mapas importados, descarregamentos e auditorias para a data ${new Date(routeImportDate + 'T00:00:00').toLocaleDateString('pt-BR')}?`,
                      () => {
                        const mapsNormToDelete = new Set(
                          activeDateRoutes.map(r => normalizeMapCode(r.routeMap).toUpperCase())
                        );
                        const mapsUpperToDelete = new Set(
                          activeDateRoutes.map(r => (r.routeMap || '').toUpperCase().trim())
                        );
                        const platesToDelete = new Set(
                          activeDateRoutes.map(r => (r.plate || '').toUpperCase().trim()).filter(Boolean)
                        );

                        // Also include any audits or carregamentos for this date
                        (audits || []).forEach(a => {
                          if (a.arrivalDate === routeImportDate) {
                            if (a.routeMap) {
                              mapsNormToDelete.add(normalizeMapCode(a.routeMap).toUpperCase());
                              mapsUpperToDelete.add(a.routeMap.toUpperCase().trim());
                            }
                            if (a.plate) platesToDelete.add(a.plate.toUpperCase().trim());
                          }
                        });

                        (carregamentos || []).forEach(c => {
                          if (c.routeDate === routeImportDate || c.createdAt?.startsWith(routeImportDate)) {
                            if (c.routeMap) {
                              mapsNormToDelete.add(normalizeMapCode(c.routeMap).toUpperCase());
                              mapsUpperToDelete.add(c.routeMap.toUpperCase().trim());
                            }
                            if (c.plate) platesToDelete.add(c.plate.toUpperCase().trim());
                          }
                        });

                        // 1. Update imported routes with explicit deletion IDs/keys (never erase pernoite maps from other dates)
                        const shouldDeleteRoute = (r: ImportedRoute) => {
                          const rDate = String(r.routeDate || '').slice(0, 10);
                          if (rDate && rDate !== routeImportDate) return false;
                          const rMapNorm = normalizeMapCode(r.routeMap).toUpperCase();
                          const rMapUpper = (r.routeMap || '').toUpperCase().trim();
                          return rDate === routeImportDate || (!rDate && (mapsNormToDelete.has(rMapNorm) || mapsUpperToDelete.has(rMapUpper)));
                        };
                        const deletedRoutesList = (importedRoutes || []).filter(shouldDeleteRoute);
                        const deletedRouteDocIds = deletedRoutesList.map(r => getDocIdForCollection('importedRoutes', r));
                        const deletedRouteRawIds = deletedRoutesList.map(r => r.id).filter(Boolean);
                        const deletedRouteKeys = deletedRoutesList.map(r => `${normalizeMapCode(r.routeMap).toUpperCase()}_${String(r.routeDate || '').slice(0, 10)}`);
                        const updatedRoutes = (importedRoutes || []).filter(r => !shouldDeleteRoute(r));
                        if (onSaveImportedRoutes) {
                          onSaveImportedRoutes(updatedRoutes);
                        }

                        // 2. Update audits (scoped to the selected date so prior-day pernoite audits remain intact)
                        let updatedAudits = audits || [];
                        let deletedAuditIds: string[] = [];
                        if (onSaveAudits && audits) {
                          const shouldDeleteAudit = (a: AuditSession) => {
                            const aDate = String(a.routeDate || a.arrivalDate || '').slice(0, 10);
                            if (aDate && aDate !== routeImportDate) return false;
                            const aMapNorm = normalizeMapCode(a.routeMap).toUpperCase();
                            const aMapUpper = (a.routeMap || '').toUpperCase().trim();
                            const aPlateUpper = (a.plate || '').toUpperCase().trim();
                            const isDateMatch = aDate === routeImportDate;
                            const isMapMatch = mapsNormToDelete.has(aMapNorm) || mapsUpperToDelete.has(aMapUpper);
                            const isPlateMatch = aPlateUpper && platesToDelete.has(aPlateUpper);
                            return Boolean(isDateMatch || isMapMatch || isPlateMatch);
                          };
                          deletedAuditIds = audits.filter(shouldDeleteAudit).map(a => getDocIdForCollection('audits', a));
                          updatedAudits = audits.filter(a => !shouldDeleteAudit(a));
                          onSaveAudits(updatedAudits);
                        }

                        // 3. Update carregamentos
                        let updatedCarreg = carregamentos || [];
                        let deletedCarregIds: string[] = [];
                        if (onSaveCarregamentos && carregamentos) {
                          const shouldDeleteCarreg = (c: CarregamentoProcess) => {
                            const cMapNorm = normalizeMapCode(c.routeMap).toUpperCase();
                            const cMapUpper = (c.routeMap || '').toUpperCase().trim();
                            const cPlateUpper = (c.plate || '').toUpperCase().trim();
                            const isDateMatch = c.routeDate === routeImportDate || c.createdAt?.startsWith(routeImportDate);
                            const isMapMatch = mapsNormToDelete.has(cMapNorm) || mapsUpperToDelete.has(cMapUpper);
                            const isPlateMatch = cPlateUpper && platesToDelete.has(cPlateUpper);
                            return Boolean(isDateMatch || isMapMatch || isPlateMatch);
                          };
                          deletedCarregIds = carregamentos.filter(shouldDeleteCarreg).map(c => getDocIdForCollection('carregamentoProcesses', c));
                          updatedCarreg = carregamentos.filter(c => !shouldDeleteCarreg(c));
                          onSaveCarregamentos(updatedCarreg);
                        }

                        // 4. Update vales
                        let updatedVales = vales || [];
                        let deletedValeIds: string[] = [];
                        if (onSaveVales && vales) {
                          const shouldDeleteVale = (v: Vale) => {
                            const vMapNorm = normalizeMapCode(v.routeMap).toUpperCase();
                            const vMapUpper = (v.routeMap || '').toUpperCase().trim();
                            return mapsNormToDelete.has(vMapNorm) || mapsUpperToDelete.has(vMapUpper);
                          };
                          deletedValeIds = vales.filter(shouldDeleteVale).map(v => getDocIdForCollection('vales', v));
                          updatedVales = vales.filter(v => !shouldDeleteVale(v));
                          onSaveVales(updatedVales);
                        }

                        // 5. Update fiscalAlerts
                        let updatedAlerts = fiscalAlerts || [];
                        let deletedAlertIds: string[] = [];
                        if (onSaveAlerts && fiscalAlerts) {
                          const shouldDeleteAlert = (al: FiscalAlert) => {
                            const alMapNorm = normalizeMapCode(al.routeMap).toUpperCase();
                            const alMapUpper = (al.routeMap || '').toUpperCase().trim();
                            return mapsNormToDelete.has(alMapNorm) || mapsUpperToDelete.has(alMapUpper);
                          };
                          deletedAlertIds = fiscalAlerts.filter(shouldDeleteAlert).map(al => getDocIdForCollection('fiscalAlerts', al));
                          updatedAlerts = fiscalAlerts.filter(al => !shouldDeleteAlert(al));
                          onSaveAlerts(updatedAlerts);
                        }

                        // 6. Explicit targeted deletes in Firestore & server DB (safe for concurrent devices)
                        if (isClientFirebaseActive()) {
                          deleteDocsFromFirestore('importedRoutes', [...deletedRouteDocIds, ...deletedRouteRawIds]).catch(() => {});
                          if (deletedAuditIds.length > 0) deleteDocsFromFirestore('audits', deletedAuditIds).catch(() => {});
                          if (deletedCarregIds.length > 0) deleteDocsFromFirestore('carregamentoProcesses', deletedCarregIds).catch(() => {});
                          if (deletedValeIds.length > 0) deleteDocsFromFirestore('vales', deletedValeIds).catch(() => {});
                          if (deletedAlertIds.length > 0) deleteDocsFromFirestore('fiscalAlerts', deletedAlertIds).catch(() => {});
                        }
                        fetch('/api/db/delete-routes', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ routeIds: [...deletedRouteRawIds, ...deletedRouteDocIds], routeKeys: deletedRouteKeys })
                        }).catch(() => {});

                        alert(`Todos os mapas, descarregamentos e auditorias da data selecionada foram excluídos.`);
                      }
                    );
                  }}
                  className="px-3 py-2 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-[10px] font-bold uppercase rounded-lg transition shadow-sm flex items-center space-x-1 cursor-pointer"
                  title="Apagar todos os mapas importados para esta data"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Limpar Mapas do Dia</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenBackupModal}
                  disabled={loadingBackupPhotos}
                  className="px-3 py-2 bg-indigo-600 hover:bg-indigo-750 text-white text-[10px] font-bold uppercase rounded-lg transition shadow-sm flex items-center space-x-1 cursor-pointer hover:shadow-md"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>{loadingBackupPhotos ? 'Carregando...' : 'Exportar PDF de Backup'}</span>
                </button>

                {onResetPlatformData && (
                  <button
                    type="button"
                    onClick={() => {
                      setResetPassword('');
                      setResetError('');
                      setResetConfirmText('');
                      setShowResetModal(true);
                    }}
                    className="px-3 py-2 bg-red-600 hover:bg-red-750 text-white text-[10px] font-bold uppercase rounded-lg transition shadow-sm flex items-center space-x-1 cursor-pointer hover:shadow-md"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Resetar Plataforma</span>
                  </button>
                )}
              </div>
            </div>

            {/* Drag & Drop Upload Zone */}
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-amber-50/40 p-4 rounded-xl border border-amber-200/50">
                <div className="space-y-1">
                  <span className="text-xs font-bold text-amber-800 flex items-center gap-1.5 uppercase font-mono">
                    <span className="h-2 w-2 bg-amber-500 rounded-full animate-pulse"></span>
                    Configuração de Sincronização (Mesclagem Ativa)
                  </span>
                  <p className="text-[11px] text-slate-600 leading-relaxed max-w-xl">
                    Os mapas são importados quase que diariamente. Ativando o <strong>Modo de Mesclagem</strong>, todas as informações de mapas anteriores que ainda estão em aberto permanecem na plataforma até o fechamento e baixa total.
                  </p>
                </div>
                <div className="flex items-center space-x-2 bg-white px-3 py-1.5 rounded-lg shadow-3xs border border-slate-200 shrink-0">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Modo Mesclar:</span>
                  <button
                    type="button"
                    onClick={() => setIsMergeMode(!isMergeMode)}
                    className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      isMergeMode ? 'bg-emerald-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                        isMergeMode ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                  <span className={`text-[10px] font-extrabold uppercase font-mono ${isMergeMode ? 'text-emerald-700' : 'text-slate-400'}`}>
                    {isMergeMode ? 'Ativado' : 'Inativo'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 w-full">
                {/* Unified Route File Import */}
                <div className="lg:col-span-7 flex flex-col h-full">
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragOver(true);
                    }}
                    onDragLeave={() => setIsDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragOver(false);
                      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                        handleFileImport(e.dataTransfer.files[0], isMergeMode);
                      }
                    }}
                    className={`border-2 border-dashed rounded-xl p-6 text-center transition-all cursor-pointer flex flex-col items-center justify-center space-y-4 flex-grow ${
                      isDragOver
                        ? 'border-emerald-500 bg-emerald-50/40'
                        : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50 hover:border-slate-300'
                    }`}
                    onClick={() => document.getElementById('route-file-input')?.click()}
                    id="unified-route-import-dropzone"
                  >
                    <input
                      id="route-file-input"
                      type="file"
                      accept=".csv,.txt"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          handleFileImport(e.target.files[0], isMergeMode);
                        }
                      }}
                      className="hidden"
                    />

                    <div className={`p-3 rounded-full ${isDragOver ? 'bg-emerald-100 text-emerald-800 animate-bounce' : 'bg-slate-100 text-slate-500'}`}>
                      <FileSpreadsheet className="h-8 w-8" />
                    </div>

                    <div className="max-w-md">
                      <p className="text-sm font-bold text-slate-800">
                        Arraste e solte a planilha aqui ou <span className="text-emerald-600 underline">procure nos arquivos</span>
                      </p>
                      <p className="text-[11px] text-slate-400 mt-1">
                        Suporta arquivos delimitados por ponto e vírgula (.csv, .txt).
                      </p>
                    </div>

                    <div className="bg-emerald-50/60 border border-emerald-150 rounded-lg p-3 w-full text-left text-[11px] text-emerald-850 space-y-1">
                      <span className="font-sans font-bold text-emerald-900 block uppercase tracking-wider text-[9px] flex items-center gap-1">
                        <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                        Rotina Promax Necessária:
                      </span>
                      <p className="leading-relaxed text-slate-600 font-sans text-[10px]">
                        Acesse no Promax a rotina de exportação <strong className="text-emerald-950 font-mono bg-white px-1.5 py-0.2 rounded border border-emerald-250 font-extrabold text-[10px]">03.11.49.02</strong> (Controle de Mapas). O arquivo de texto (.csv ou .txt) deve conter Mapas, Veículos e Motoristas.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Manual Insertion Form */}
                <div className="lg:col-span-5 bg-slate-50/50 rounded-xl border border-slate-200 p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center space-x-2 pb-2.5 mb-3.5 border-b border-slate-200">
                      <PlusCircle className="h-5 w-5 text-indigo-600" />
                      <h3 className="font-sans font-bold text-xs text-slate-900 uppercase tracking-wider">Inserir Mapa Manualmente</h3>
                    </div>

                    <form onSubmit={handleManualMapSubmit} className="space-y-3">
                      <div className="space-y-1">
                        <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block">Número do Mapa</label>
                        <input
                          type="text"
                          value={manualMap}
                          onChange={(e) => setManualMap(e.target.value)}
                          placeholder="Ex: 54321"
                          className="w-full bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-900 font-medium focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 placeholder-slate-400 font-mono"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block">Placa do Veículo</label>
                        <input
                          type="text"
                          value={manualPlate}
                          onChange={(e) => setManualPlate(e.target.value)}
                          placeholder="Ex: ABC1D23"
                          className="w-full bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-900 font-medium focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 placeholder-slate-400 font-mono"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block">Data do Mapa</label>
                        <input
                          type="date"
                          value={manualDate}
                          onChange={(e) => setManualDate(e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-900 font-semibold focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 font-mono"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block">Motorista (Opcional)</label>
                        <select
                          value={manualDriverId}
                          onChange={(e) => setManualDriverId(e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 font-medium focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                        >
                          <option value="">-- Não Selecionado --</option>
                          {drivers.map(d => (
                            <option key={d.id} value={d.id}>
                              {d.id} - {d.name} ({d.role})
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        type="submit"
                        className="w-full mt-2 py-2 px-4 bg-indigo-600 hover:bg-indigo-750 text-white font-bold text-xxs uppercase rounded-lg shadow-sm transition hover:shadow-md cursor-pointer flex items-center justify-center space-x-1.5"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Cadastrar Mapa Manual</span>
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            </div>

            {/* Live Progress Metrics */}
            {(() => {
              const selectedRoutes = importedRoutes.filter(r => {
                const isToday = r.routeDate === routeImportDate;
                const isOpen = r.status !== 'fechado' && !isRouteClosed(r.routeMap, r.routeDate);
                return isToday || isOpen;
              });
              const total = selectedRoutes.length;
              const closed = selectedRoutes.filter(r => r.status === 'fechado' || isRouteClosed(r.routeMap, r.routeDate)).length;
              const open = total - closed;
              const pct = total > 0 ? (closed / total) * 100 : 0;

              return (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-100">
                      <span className="text-[10px] text-slate-400 font-bold uppercase block">Mapas na Data</span>
                      <span className="text-xl font-sans font-bold text-slate-900 mt-1 block font-mono">{total} mapas</span>
                    </div>

                    <div className="bg-amber-50/45 p-3.5 rounded-lg border border-amber-100">
                      <span className="text-[10px] text-amber-500 font-bold uppercase block">Pendente / Conferindo</span>
                      <span className="text-xl font-sans font-bold text-amber-700 mt-1 block font-mono">{open} mapas</span>
                    </div>

                    <div className="bg-emerald-50/45 p-3.5 rounded-lg border border-emerald-100">
                      <span className="text-[10px] text-emerald-500 font-bold uppercase block">Liberado & Fechado</span>
                      <span className="text-xl font-sans font-bold text-emerald-700 mt-1 block font-mono">{closed} mapas</span>
                    </div>
                  </div>

                  {total > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xxs font-mono font-bold text-slate-400 uppercase">
                        <span>Progresso de Fechamento de Cargas</span>
                        <span>{pct.toFixed(0)}% Fechado</span>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden border border-slate-200">
                        <div className="bg-emerald-500 h-2 transition-all duration-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )}

                  {/* Circular Blitz Banner & Quick Draw Trigger */}
                  {(() => {
                    const pernoiteKeysToday = buildActivePernoiteKeys(selectedRoutes, returnForecasts, audits);
                    const nonPernoiteRoutesToday = selectedRoutes.filter(r => !isRoutePernoiteActive(r, pernoiteKeysToday));
                    const blitzesToday = selectedRoutes.filter(r => r.isBlitz && !isRoutePernoiteActive(r, pernoiteKeysToday));
                    const needsSubstitute = blitzesToday.length < Math.min(2, nonPernoiteRoutesToday.length);

                    return (
                      <div className="bg-gradient-to-r from-red-50 via-amber-50 to-orange-50 border border-red-200/80 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-xs">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="bg-red-600 text-white px-1.5 py-0.5 rounded text-[10px] font-black">⚡ BLITZ</span>
                            <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
                              Veículos Sorteados para Blitz de Refugo ({blitzesToday.length} / {Math.min(2, nonPernoiteRoutesToday.length)} sem pernoite)
                            </h4>
                          </div>
                          {blitzesToday.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {blitzesToday.map(b => {
                                const bNorm = normalizeMapCode(b.routeMap).toUpperCase();
                                const hasExecuted = audits.some(a => {
                                  const aNorm = normalizeMapCode(a.routeMap).toUpperCase();
                                  const sameMap = aNorm === bNorm || (a.unifiedMaps || []).some(um => normalizeMapCode(um).toUpperCase() === bNorm);
                                  if (!sameMap) return false;
                                  return a.blitzBoxesChecked !== undefined && ((a.refugos || []).reduce((s, ref) => s + (Number(ref.qty) || 0), 0) > 0);
                                });
                                return (
                                  <span key={b.id} className={`bg-white border font-extrabold text-[11px] px-2.5 py-1 rounded-lg shadow-xs flex items-center space-x-1.5 font-mono ${hasExecuted ? 'border-emerald-400 text-emerald-900' : 'border-red-300 text-red-900'}`}>
                                    <span>Mapa {b.routeMap}</span>
                                    <span className="text-slate-300 font-normal">|</span>
                                    <span className="text-slate-700">Placa: {b.plate}</span>
                                    <span className={`text-[9px] px-1.5 py-0.5 rounded font-sans uppercase ${hasExecuted ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                                      {hasExecuted ? '✓ Executada' : '⏳ Pendente'}
                                    </span>
                                  </span>
                                );
                              })}
                            </div>
                          ) : (
                            <p className="text-[11px] text-slate-600 font-medium">
                              {total > 0
                                ? "Nenhuma blitz ativa no momento (ou veículos sorteados entraram em Pernoite). Clique ao lado para sortear veículos sem pernoite ou marque '+ Blitz' manualmente nos cards abaixo."
                                : "Importe os mapas do dia via rotina 03.11.49.02 para sortear as blitzes."}
                            </p>
                          )}
                          {needsSubstitute && total > 0 && blitzesToday.length > 0 && (
                            <p className="text-[11px] text-amber-800 font-bold pt-0.5">
                              ⚠️ Faltam veículos na Blitz (pernoite removido ou abaixo de 2). Clique em "Sortear Substituto" ou marque "+ Blitz" em outro veículo sem pernoite.
                            </p>
                          )}
                        </div>

                        {total > 0 && (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={handleDrawSubstituteBlitz}
                              disabled={nonPernoiteRoutesToday.length === 0}
                              className={`font-extrabold text-xs px-3.5 py-2 rounded-lg shadow-sm transition flex items-center justify-center space-x-1.5 uppercase tracking-wider ${
                                nonPernoiteRoutesToday.length === 0
                                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                  : needsSubstitute
                                    ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 cursor-pointer ring-2 ring-amber-300'
                                    : 'bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer'
                              }`}
                              title="Mantém as blitzes válidas atuais e sorteia outro veículo sem pernoite para completar ou adicionar"
                            >
                              <Zap className="h-3.5 w-3.5" />
                              <span>{needsSubstitute ? 'Sortear Substituto (Blitz)' : '+ Sortear Veículo Blitz'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={handleForceRecalculateBlitz}
                              className="bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs px-3.5 py-2 rounded-lg shadow-sm transition flex items-center justify-center space-x-1.5 cursor-pointer uppercase tracking-wider"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              <span>Redistribuir Blitz Hoje (2x)</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* List of imported route cards for Auxiliar */}
                  {selectedRoutes.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {selectedRoutes.map(route => {
                        const isClosed = route.status === 'fechado';
                        const isConferindo = route.status === 'conferindo';
                        const pernoiteKeysCard = buildActivePernoiteKeys(selectedRoutes, returnForecasts, audits);
                        const routePernoite = isRoutePernoiteActive(route, pernoiteKeysCard);

                        return (
                          <div key={route.id} className={`p-3.5 rounded-xl border flex flex-col justify-between space-y-2.5 transition-all ${
                            routePernoite
                              ? 'bg-purple-50/50 border-purple-300 ring-1 ring-purple-200'
                              : isClosed
                                ? 'bg-emerald-50/5 border-emerald-200/60'
                                : isConferindo
                                  ? 'bg-amber-50/10 border-amber-300'
                                  : 'bg-white border-slate-200 hover:border-slate-300'
                          }`}>
                            <div className="flex justify-between items-start gap-2">
                              <div className="space-y-1 min-w-0">
                                <div className="flex items-center space-x-2">
                                  <span className="font-extrabold text-sm text-slate-900 block">{route.routeMap}</span>
                                  {routePernoite && (
                                    <span className="bg-purple-100 text-purple-800 text-[8px] font-extrabold px-1.5 py-0.5 rounded border border-purple-300 flex items-center space-x-0.5">
                                      <Moon className="h-2.5 w-2.5 text-purple-600 fill-purple-600" />
                                      <span>PERNOITE</span>
                                    </span>
                                  )}
                                </div>
                                <div className="space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-mono text-[10px] text-slate-400">Placa: {route.plate}</span>
                                    {route.isBlitz && !routePernoite && (
                                      <span className="bg-red-100 text-red-700 text-[8px] font-extrabold px-1.5 py-0.5 rounded border border-red-200 uppercase tracking-wider animate-pulse">
                                        ⚡ Blitz de Refugo
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] text-slate-600 font-medium">
                                    Motorista: <strong className="text-slate-800">{getDriverName(route.driverId) || 'Não Selecionado'}</strong>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] text-slate-500 font-mono pt-1">
                                    <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded border border-slate-200/60 font-semibold">
                                      Data Rota: {route.routeDate ? new Date(route.routeDate + 'T00:00:00').toLocaleDateString('pt-BR') : 'N/A'}
                                    </span>
                                    {route.importedAt && (
                                      <span className="text-slate-400">
                                        Imp: {new Date(route.importedAt).toLocaleDateString('pt-BR')}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={routePernoite}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleRouteBlitz(route);
                                  }}
                                  className={`text-[9px] font-bold px-2 py-1 rounded transition-all flex items-center space-x-1 border ${
                                    routePernoite
                                      ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                      : route.isBlitz
                                        ? 'bg-red-600 hover:bg-red-700 text-white border-red-700 shadow-xs cursor-pointer'
                                        : 'bg-white hover:bg-red-50 text-slate-600 hover:text-red-700 border-slate-200 hover:border-red-300 cursor-pointer'
                                  }`}
                                  title={
                                    routePernoite
                                      ? 'Veículo em Pernoite não pode ser marcado na Blitz'
                                      : route.isBlitz
                                        ? 'Remover marcação de Blitz deste veículo'
                                        : 'Marcar manualmente este veículo para Blitz de Refugo'
                                  }
                                >
                                  <Zap className={`h-3 w-3 ${route.isBlitz && !routePernoite ? 'text-white fill-white' : 'text-amber-500'}`} />
                                  <span>{routePernoite ? 'Sem Blitz' : route.isBlitz ? 'Blitz Ativa' : '+ Blitz'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleTogglePernoite({ routeMap: route.routeMap, plate: route.plate, isPernoite: routePernoite });
                                  }}
                                  className={`text-[9px] font-bold px-2 py-1 rounded transition-all flex items-center space-x-1 cursor-pointer border ${
                                    routePernoite
                                      ? 'bg-purple-600 hover:bg-purple-700 text-white border-purple-700 shadow-xs'
                                      : 'bg-white hover:bg-purple-50 text-slate-600 hover:text-purple-700 border-slate-200 hover:border-purple-300'
                                  }`}
                                  title={routePernoite ? "Desmarcar pernoite (veículo volta para o indicador normal)" : "Marcar veículo como Pernoite"}
                                >
                                  <Moon className={`h-3 w-3 ${routePernoite ? 'text-white fill-white' : 'text-slate-400'}`} />
                                  <span>{routePernoite ? 'Pernoite' : '+ Pernoite'}</span>
                                </button>
                                <span className={`text-[8px] font-extrabold uppercase px-2 py-0.5 rounded ${
                                  isClosed
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : isConferindo
                                      ? 'bg-amber-100 text-amber-800 animate-pulse'
                                      : 'bg-slate-100 text-slate-600'
                                }`}>
                                  {isClosed ? 'Fechado' : isConferindo ? 'Conferindo' : 'Pendente'}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    requestConfirm(
                                      "❌ Excluir Mapa?",
                                      `Tem certeza que deseja excluir permanentemente o mapa ${route.routeMap} (${route.plate}) e todos os seus registros de descarregamento e auditoria?`,
                                      () => {
                                        handleDeleteRouteComplete(route);
                                        alert(`Mapa ${route.routeMap} excluído com sucesso.`);
                                      }
                                    );
                                  }}
                                  className="text-slate-400 hover:text-red-600 transition-colors p-1 rounded hover:bg-slate-100 cursor-pointer"
                                  title="Excluir este mapa"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Driver Selection Dropdown */}
                            <div className="text-xxs text-slate-500 bg-slate-50/50 p-2 rounded-lg border border-slate-100 space-y-1">
                              <span className="font-bold text-slate-500 uppercase tracking-wider block text-[8px]">Selecione o Motorista:</span>
                              <select
                                value={route.driverId || ''}
                                onChange={(e) => {
                                  const selectedId = e.target.value;
                                  const updated = importedRoutes.map(r => {
                                    if (r.id === route.id) {
                                      return { ...r, driverId: selectedId, updatedAt: new Date().toISOString() };
                                    }
                                    return r;
                                  });
                                  if (onSaveImportedRoutes) {
                                    onSaveImportedRoutes(updated);
                                  }

                                  // Update forecast driver name too
                                  const dObj = drivers.find(d => d.id === selectedId);
                                  const dName = selectedId === 'temporario' ? 'Temporário' : (dObj ? dObj.name : '');
                                  if (dName) {
                                    const updatedForecasts = returnForecasts.map(f => {
                                      if (f.routeMap.toUpperCase() === route.routeMap.toUpperCase()) {
                                        return { ...f, driverName: dName };
                                      }
                                      return f;
                                    });
                                    if (onSaveForecasts) {
                                      onSaveForecasts(updatedForecasts);
                                    }
                                  }
                                }}
                                className="w-full text-xxs bg-white border border-slate-200 rounded px-1.5 py-1 focus:outline-none focus:ring-1 focus:ring-amber-500 font-medium text-slate-800"
                                disabled={isClosed}
                              >
                                <option value="">-- Selecione o Motorista --</option>
                                <option value="temporario">Temporário</option>
                                {drivers.map(d => (
                                  <option key={d.id} value={d.id}>
                                    {d.name}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {route.discrepancyObservation && (
                              <div className="bg-red-50 border border-red-200 text-red-950 text-xxs p-2 rounded-lg font-sans space-y-1">
                                <span className="font-extrabold text-[9px] text-red-700 uppercase block">⚠️ ALERTA DO MONITORAMENTO:</span>
                                <p className="italic leading-relaxed">"{route.discrepancyObservation}"</p>
                              </div>
                            )}

                            {!isClosed && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (route.isBlitz && !routePernoite) {
                                    const rNorm = normalizeMapCode(route.routeMap).toUpperCase();
                                    const hasExecutedBlitz = audits.some(a => {
                                      const aNorm = normalizeMapCode(a.routeMap).toUpperCase();
                                      const sameMap = aNorm === rNorm || (a.unifiedMaps || []).some(um => normalizeMapCode(um).toUpperCase() === rNorm);
                                      if (!sameMap) return false;
                                      const totalRef = (a.refugos || []).reduce((s, ref) => s + (Number(ref.qty) || 0), 0);
                                      return a.blitzBoxesChecked !== undefined && totalRef > 0;
                                    });
                                    if (!hasExecutedBlitz) {
                                      alert(
                                        `BLOQUEIO DE BLITZ OBRIGATÓRIA:\n\nO mapa ${route.routeMap} (${route.plate}) está sorteado para a Blitz de Refugo e o processo físico de Blitz ainda NÃO foi realizado.\n\nNão é permitido dar baixa direta sem executar a Blitz. Caso o veículo tenha pernoitado, clique em "+ Pernoite" e sorteie ou marque outro veículo sem pernoite.`
                                      );
                                      return;
                                    }
                                  }

                                  const confirmMsg = route.discrepancyObservation
                                    ? `ATENÇÃO CRÍTICA: O Monitoramento reportou uma divergência para este mapa:\n\n"${route.discrepancyObservation}"\n\nTem certeza absoluta de que deseja dar BAIXA DIRETA e FECHAR o mapa ${route.routeMap} mesmo assim?`
                                    : `Você tem certeza de que deseja realizar a BAIXA DIRETA no mapa ${route.routeMap}?\n\nEsta ação encerrará o mapa imediatamente no sistema sem exigir conferência de pátio ou auditoria física. Confirma?`;

                                  const confirmTitle = route.discrepancyObservation
                                    ? "⚠️ Alerta de Divergência Pendente"
                                    : "❓ Confirmar Baixa Direta?";

                                  requestConfirm(
                                    confirmTitle,
                                    confirmMsg,
                                    () => {
                                      const updated = importedRoutes.map(r => r.id === route.id ? { ...r, status: 'fechado' as const, updatedAt: new Date().toISOString() } : r);
                                      if (onSaveImportedRoutes) {
                                        onSaveImportedRoutes(updated);
                                        alert(`Mapa ${route.routeMap} baixado diretamente com sucesso.`);
                                      }
                                    }
                                  );
                                }}
                                className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold text-[9px] py-1.5 rounded uppercase cursor-pointer"
                              >
                                Dar Baixa Direta
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xxs text-slate-400 italic font-medium py-3 text-center border border-dashed border-slate-100 rounded">
                      Nenhuma rota importada para esta data. Altere a data acima ou clique em "Importar Planilha" para simular.
                    </p>
                  )}
                </div>
              );
            })()}

            {/* Section: Importador de Índices de Refugo & Avaria Retroativo */}
            <div className="bg-white rounded-xl border-2 border-amber-500/40 shadow-sm p-6 space-y-5" id="sincronizador_import_refugo_retroativo">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center pb-4 border-b border-slate-100 gap-4">
                <div className="flex items-center space-x-3">
                  <div className="bg-amber-100 text-amber-900 p-2.5 rounded-xl border border-amber-300 shrink-0">
                    <AlertTriangle className="h-6 w-6 text-amber-600" />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <h3 className="font-sans font-bold text-base text-slate-900 uppercase tracking-tight">
                        Importador de Índices de Refugo Retroativo
                      </h3>
                      <span className="bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full">
                        Excel / CSV / JSON
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Importe dados históricos de refugos e avarias de planilhas (aba <strong className="text-slate-700 font-bold">Import_Refugo_Rota</strong>) ou arquivos JSON para alimentar os relatórios do sistema.
                    </p>
                  </div>
                </div>
              </div>

              {/* Protection & Processing Rules Badges */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-3 flex items-start space-x-2.5">
                  <ShieldCheck className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-xs font-bold text-amber-900 block">Proteção de Conferência Real</span>
                    <span className="text-[10px] text-amber-800/80 leading-tight block mt-0.5">
                      Mapas com conferência física real realizada no pátio NÃO são sobrescritos.
                    </span>
                  </div>
                </div>

                <div className="bg-blue-50/60 border border-blue-200/80 rounded-xl p-3 flex items-start space-x-2.5">
                  <UserPlus className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-xs font-bold text-blue-900 block">Cadastro Automático de Condutores</span>
                    <span className="text-[10px] text-blue-800/80 leading-tight block mt-0.5">
                      Motoristas não cadastrados (ex: G50, G30) são salvos automaticamente.
                    </span>
                  </div>
                </div>

                <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-xl p-3 flex items-start space-x-2.5">
                  <FileCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-xs font-bold text-emerald-900 block">Identificação Média Histórica</span>
                    <span className="text-[10px] text-emerald-800/80 leading-tight block mt-0.5">
                      Auditorias importadas recebem <code className="font-mono bg-emerald-100 px-1 py-0.5 rounded">isEstimated: true</code>.
                    </span>
                  </div>
                </div>
              </div>

              {/* Import Trigger Action Buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <input
                  type="file"
                  ref={retroRefugoFileInputRef}
                  onChange={handleRetroRefugoFileChange}
                  accept=".xlsx,.xls,.csv,.json"
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={handleImportPreloadedRetroJson}
                  disabled={isProcessingRetro || isSavingRetro}
                  className="bg-amber-500 hover:bg-amber-600 active:scale-98 text-slate-950 font-black text-xs px-5 py-3 rounded-xl flex items-center space-x-2 shadow-md shadow-amber-500/20 transition cursor-pointer"
                >
                  {isProcessingRetro ? (
                    <RefreshCw className="h-4 w-4 animate-spin text-slate-950" />
                  ) : (
                    <Sparkles className="h-4 w-4 text-slate-950" />
                  )}
                  <span>1. Carregar Dataset Oficial de Refugos Retroativos</span>
                </button>

                <button
                  type="button"
                  onClick={() => retroRefugoFileInputRef.current?.click()}
                  disabled={isProcessingRetro || isSavingRetro}
                  className="bg-slate-900 hover:bg-slate-800 active:scale-98 text-white font-bold text-xs px-5 py-3 rounded-xl flex items-center space-x-2 border border-slate-900 shadow-xs transition cursor-pointer"
                >
                  <FileSpreadsheet className="h-4 w-4 text-amber-400" />
                  <span>2. Selecionar Planilha Excel (.xlsx, .csv) ou Arquivo JSON</span>
                </button>
              </div>

              {/* Dataset Analysis Preview Panel */}
              {retroImportResult && (
                <div className="bg-slate-900 text-white rounded-xl p-5 space-y-4 border border-slate-800 animate-fade-in shadow-inner">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <div className="flex items-center space-x-2">
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                      <h5 className="font-bold text-sm text-white">Análise Prévia do Dataset de Refugos</h5>
                    </div>
                    <span className="text-xxs font-mono bg-emerald-950 text-emerald-400 border border-emerald-800 px-2.5 py-0.5 rounded-full font-bold">
                      Pronto para Gravação
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                    <div className="bg-slate-800/80 p-3 rounded-lg border border-slate-700">
                      <span className="text-[10px] font-bold text-slate-400 block uppercase">Total Mapas no Arquivo</span>
                      <span className="text-lg font-mono font-black text-white mt-0.5 block">{retroImportResult.totalMapsProcessed}</span>
                    </div>
                    <div className="bg-slate-800/80 p-3 rounded-lg border border-slate-700">
                      <span className="text-[10px] font-bold text-emerald-400 block uppercase">Auditorias a Gravar</span>
                      <span className="text-lg font-mono font-black text-emerald-400 mt-0.5 block">{retroImportResult.auditsToSave.length}</span>
                    </div>
                    <div className="bg-slate-800/80 p-3 rounded-lg border border-slate-700">
                      <span className="text-[10px] font-bold text-amber-400 block uppercase">Ignoradas (Conferência Real)</span>
                      <span className="text-lg font-mono font-black text-amber-400 mt-0.5 block">{retroImportResult.skippedAuditsCount}</span>
                    </div>
                    <div className="bg-slate-800/80 p-3 rounded-lg border border-slate-700">
                      <span className="text-[10px] font-bold text-blue-400 block uppercase">Novos Motoristas</span>
                      <span className="text-lg font-mono font-black text-blue-400 mt-0.5 block">{retroImportResult.unregisteredDriversCount}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <button
                      type="button"
                      onClick={() => setRetroImportResult(null)}
                      className="text-xs text-slate-400 hover:text-white underline font-medium cursor-pointer"
                    >
                      Cancelar Análise
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmSaveRetroAudits}
                      disabled={isSavingRetro}
                      className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-black text-xs px-6 py-3 rounded-xl flex items-center space-x-2 shadow-md shadow-emerald-500/20 transition cursor-pointer"
                    >
                      {isSavingRetro ? (
                        <RefreshCw className="h-4 w-4 animate-spin text-slate-950" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 text-slate-950" />
                      )}
                      <span>CONFIRMAR E SINK COM A PLATAFORMA</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
          )}
          
          {/* Section: Real-time Progress Charts & Three-Column Process Tracker */}
          {activeTab === 'reconciliacao' && (
            <div className="space-y-6">
            
            {/* Seção de Alertas e Solicitações de Reabertura de Mapas */}
            {(() => {
              const requestedAudits = audits.filter(a => a.reopeningRequested === true);
              if (requestedAudits.length === 0) return null;

              return (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-4 shadow-xs animate-fade-in">
                  <div className="flex items-center justify-between pb-2 border-b border-amber-200">
                    <div className="flex items-center space-x-2">
                      <span className="text-lg">🔓</span>
                      <div>
                        <h4 className="font-sans font-extrabold text-xs sm:text-sm text-amber-900 uppercase">
                          Solicitações de Reabertura de Mapas ({requestedAudits.length})
                        </h4>
                        <p className="text-[10px] text-amber-700 font-mono">
                          As solicitações listadas abaixo podem ser reabertas pelo Auxiliar de Logística, Gestor ou Financeiro
                        </p>
                      </div>
                    </div>
                    <span className="bg-amber-200/60 text-amber-800 text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider animate-pulse">
                      Pendente de Reabertura
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {requestedAudits.map((audit) => (
                      <div key={audit.id} className="bg-white border border-amber-200/80 rounded-lg p-3.5 space-y-2.5 shadow-2xs">
                        <div className="flex justify-between items-start">
                          <div>
                            <span className="font-bold text-slate-900 block text-xs sm:text-sm">{audit.routeMap}</span>
                            <span className="font-mono text-[9px] text-slate-400 block">Placa: {audit.plate} | Motorista: {getDriverName(audit.driverId)}</span>
                          </div>
                          <span className="text-[9px] font-mono font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
                            {audit.reopeningRequestDate ? new Date(audit.reopeningRequestDate).toLocaleDateString('pt-BR') : ''}
                          </span>
                        </div>

                        <div className="text-xs bg-amber-50/40 p-2.5 rounded border border-amber-100 italic text-slate-700">
                          <strong className="text-[10px] uppercase text-amber-800 block not-italic font-sans mb-1">
                            Justificativa de {audit.reopeningRequestUser || 'Solicitante'}:
                          </strong>
                          "{audit.reopeningJustification}"
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <button
                            onClick={() => setSelectedHistoryAudit(audit)}
                            className="text-[10px] text-slate-500 hover:text-slate-800 font-bold uppercase underline cursor-pointer font-sans"
                          >
                            Ver Detalhes do Mapa
                          </button>

                          {(currentUser.role === 'auxiliar_logistica' || currentUser.role === 'financeiro' || currentUser.role === 'gestor') && (
                            <div className="flex items-center space-x-2">
                              <button
                                onClick={() => handleApproveReopening(audit.id)}
                                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold rounded-lg transition shadow-2xs cursor-pointer flex items-center space-x-1 font-sans"
                              >
                                <span>Aprovar e Reabrir</span>
                              </button>
                              <button
                                onClick={() => handleRejectReopening(audit.id)}
                                className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold rounded-lg transition cursor-pointer font-sans"
                              >
                                <span>Recusar</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Process Progress Chart */}
            {(() => {
              const {
                totalWorking,
                totalPending,
                totalWaiting,
                totalReconciled,
                pendingPct,
                workingPct,
                waitingPct,
                reconciledPct
              } = processProgressMetrics;

              return (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
                  <div className="flex flex-wrap justify-between items-center gap-2 pb-2 border-b border-slate-100">
                    <div className="flex items-center space-x-2 flex-wrap">
                      <h3 className="font-sans font-bold text-slate-900 text-sm uppercase flex items-center space-x-2">
                        <SlidersHorizontal className="h-5 w-5 text-indigo-600 animate-spin-slow" />
                        <span>Monitoramento Integrado de Processos</span>
                      </h3>
                      {monitorOnlySelectedDay && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-mono">
                          Dia: {effectiveMonitorDate ? effectiveMonitorDate.split('-').reverse().join('/') : '--'}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="date"
                        value={effectiveMonitorDate}
                        onChange={(e) => {
                          if (e.target.value) {
                            setMonitorDate(e.target.value);
                            setMonitorDateManuallyPicked(true);
                            setMonitorOnlySelectedDay(true);
                          }
                        }}
                        className="text-[10px] font-mono font-bold px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 cursor-pointer"
                        title="Filtrar registros pela data da rota"
                      />
                      <button
                        type="button"
                        onClick={() => setMonitorOnlySelectedDay(prev => !prev)}
                        className={`text-[10px] font-bold px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                          monitorOnlySelectedDay
                            ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                        title={monitorOnlySelectedDay ? 'Mostrar mapas de todos os dias' : 'Filtrar apenas mapas do dia selecionado'}
                      >
                        {monitorOnlySelectedDay
                          ? (hiddenPreviousDayCount > 0 ? `Só do Dia (Ver +${hiddenPreviousDayCount} antigos)` : 'Só do Dia')
                          : 'Todos os Dias'}
                      </button>
                      {onRefreshMaps && (
                        <button
                          type="button"
                          onClick={handleRefreshQueue}
                          disabled={isRefreshingMaps}
                          className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 flex items-center space-x-1 transition cursor-pointer disabled:opacity-60"
                          title="Buscar mapas e conferências mais recentes agora"
                        >
                          <RefreshCw className={`h-3 w-3 ${isRefreshingMaps ? 'animate-spin' : ''}`} />
                          <span>{isRefreshingMaps ? 'Atualizando...' : 'Atualizar Fila'}</span>
                        </button>
                      )}
                      <span className="text-xxs font-mono text-slate-400 font-bold uppercase hidden sm:inline">Tempo Real</span>
                    </div>
                  </div>

                  <div className="space-y-4">
                    {/* Progress Bar Chart */}
                    <div className="h-7 rounded-xl overflow-hidden flex border border-slate-100 shadow-3xs bg-slate-150">
                      {pendingPct > 0 && (
                        <div 
                          className="bg-red-500 h-full flex items-center justify-center text-white text-[10px] font-bold font-mono transition-all"
                          style={{ width: `${pendingPct}%` }}
                          title={`Pendente: ${totalPending}`}
                        >
                          {pendingPct > 12 && `PENDENTE (${totalPending})`}
                        </div>
                      )}
                      {workingPct > 0 && (
                        <div 
                          className="bg-amber-500 h-full flex items-center justify-center text-slate-950 text-[10px] font-bold font-mono transition-all animate-pulse"
                          style={{ width: `${workingPct}%` }}
                          title={`Conferindo: ${totalWorking}`}
                        >
                          {workingPct > 12 && `CONFERINDO (${totalWorking})`}
                        </div>
                      )}
                      {waitingPct > 0 && (
                        <div 
                          className="bg-indigo-500 h-full flex items-center justify-center text-white text-[10px] font-bold font-mono transition-all"
                          style={{ width: `${waitingPct}%` }}
                          title={`Aguardando Conciliação: ${totalWaiting}`}
                        >
                          {waitingPct > 12 && `CONCILIAR (${totalWaiting})`}
                        </div>
                      )}
                      {reconciledPct > 0 && (
                        <div 
                          className="bg-emerald-600 h-full flex items-center justify-center text-white text-[10px] font-bold font-mono transition-all"
                          style={{ width: `${reconciledPct}%` }}
                          title={`Baixados: ${totalReconciled}`}
                        >
                          {reconciledPct > 12 && `BAIXADOS (${totalReconciled})`}
                        </div>
                      )}
                    </div>

                    {/* Legend Grid */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
                      <div className="p-2.5 bg-red-50/50 rounded-xl border border-red-100">
                        <span className="text-[9px] text-slate-400 font-bold uppercase block font-mono">1. Pendente</span>
                        <span className="text-base font-extrabold font-sans text-red-600 block mt-0.5">{totalPending}</span>
                      </div>
                      <div className="p-2.5 bg-amber-50/50 rounded-xl border border-amber-100">
                        <span className="text-[9px] text-slate-400 font-bold uppercase block font-mono">2. Conferindo</span>
                        <span className="text-base font-extrabold font-sans text-amber-600 block mt-0.5">{totalWorking}</span>
                      </div>
                      <div className="p-2.5 bg-indigo-50/50 rounded-xl border border-indigo-100">
                        <span className="text-[9px] text-slate-400 font-bold uppercase block font-mono">3. Conciliar</span>
                        <span className="text-base font-extrabold font-sans text-indigo-600 block mt-0.5">{totalWaiting}</span>
                      </div>
                      <div className="p-2.5 bg-emerald-50/50 rounded-xl border border-emerald-100">
                        <span className="text-[9px] text-slate-400 font-bold uppercase block font-mono">4. Baixados</span>
                        <span className="text-base font-extrabold font-sans text-emerald-600 block mt-0.5">{totalReconciled}</span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Three-Column Board */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* Column 1: Sendo Trabalhados / Em Aberto (scoped to selected day) */}
              {(() => {
                // Only show maps from the selected day when monitorOnlySelectedDay is active
                const statusOrder: Record<string, number> = {
                  conferindo: 0,
                  reconferir: 1,
                  em_analise: 2,
                  pendente: 3
                };
                const workingRoutes = boardRoutes
                  .filter(r => {
                    if (r.status === 'fechado' || isRouteClosed(r.routeMap, r.routeDate)) return false;
                    if (isBoardAwaitingConciliation(r.routeMap, r.routeDate)) return false;
                    return true;
                  })
                  .sort((a, b) => (statusOrder[a.status || 'pendente'] ?? 4) - (statusOrder[b.status || 'pendente'] ?? 4));

                const standaloneActiveAudits = audits.filter(a => {
                  if (a.status !== 'em_aberto' && a.status !== 'reconferencia') return false;
                  if (!a.reopened && (a.pdfDownloaded || a.surplusFlowStatus === 'BAIXADO')) return false;
                  if (monitorOnlySelectedDay) {
                    const ad = getAuditBoardDate(a);
                    const isToday = ad === effectiveMonitorDate;
                    const isPrevDayPernoite = Boolean(previousMonitorDate && ad === previousMonitorDate && isBoardAuditPernoite(a));
                    if (!a.reopened && !isToday && !isPrevDayPernoite) return false;
                  }
                  const aNorm = normalizeMapCode(a.routeMap).toUpperCase();
                  const isDirectlyInWorking = workingRoutes.some(r => normalizeMapCode(r.routeMap).toUpperCase() === aNorm);
                  return !isDirectlyInWorking;
                });
                const totalWorkingCount = workingRoutes.length + standaloneActiveAudits.length;

                return (
                  <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-5 space-y-4">
                    <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                      <h3 className="font-sans font-bold text-slate-900 text-sm uppercase flex items-center space-x-1.5">
                        <Clock className="h-4.5 w-4.5 text-amber-500" />
                        <span>Sendo Trabalhados</span>
                      </h3>
                      <span className="bg-amber-100 text-amber-800 text-xxs font-extrabold px-2 py-0.5 rounded-full font-mono">
                        {totalWorkingCount} mapas
                      </span>
                    </div>

                    <div className="space-y-3 max-h-[450px] overflow-y-auto pr-1">
                      {totalWorkingCount === 0 ? (
                        <div className="text-center py-8 text-xxs italic text-slate-400 bg-slate-50 border border-dashed rounded-lg">
                          Nenhum mapa sendo trabalhado.
                        </div>
                      ) : (
                        <>
                          {workingRoutes.map(route => {
                            const isPendente = route.status === 'pendente' || !route.status;
                            const isConferindo = route.status === 'conferindo';
                            const isEmAnalise = route.status === 'em_analise';
                            const isReconferir = route.status === 'reconferir';
                            const isWorkPernoite = isBoardRoutePernoite(route);

                            let badgeColor = "bg-red-100 text-red-800 border-red-200";
                            let statusText = "Pendente";
                            if (isConferindo) {
                              badgeColor = "bg-amber-100 text-amber-800 border-amber-200 animate-pulse";
                              statusText = "Conferindo";
                            } else if (isEmAnalise) {
                              badgeColor = "bg-rose-100 text-rose-800 border-rose-300";
                              statusText = "Aguardando Auditoria";
                            } else if (isReconferir) {
                              badgeColor = "bg-purple-100 text-purple-800 border-purple-200 animate-pulse";
                              statusText = "Pedida Recontagem";
                            }

                            return (
                              <div key={route.id} className={`p-3 rounded-xl border space-y-2 text-xxs transition-all ${
                                isWorkPernoite
                                  ? 'bg-purple-50/70 border-purple-300 ring-1 ring-purple-200'
                                  : 'bg-slate-50/60 border-slate-200'
                              }`}>
                                <div className="flex justify-between items-start gap-2">
                                  <div>
                                    <div className="flex items-center space-x-2 flex-wrap">
                                      <span className="font-extrabold text-slate-900 font-sans block text-sm">{route.routeMap}</span>
                                      {route.isBlitz && !isWorkPernoite && (
                                        <span className="bg-red-600 text-white text-[8px] font-extrabold px-1.5 py-0.5 rounded uppercase">
                                          ⚡ BLITZ
                                        </span>
                                      )}
                                      {isWorkPernoite && (
                                        <span className="bg-purple-100 text-purple-800 text-[8px] font-extrabold px-1.5 py-0.5 rounded border border-purple-300 flex items-center space-x-0.5">
                                          <Moon className="h-2.5 w-2.5 text-purple-600 fill-purple-600" />
                                          <span>PERNOITE</span>
                                        </span>
                                      )}
                                    </div>
                                    <div className="space-y-0.5">
                                      <span className="font-mono text-[9px] text-slate-400 block">Placa: {route.plate}</span>
                                      <span className="text-[9px] text-slate-500 font-mono block">Data Rota: {route.routeDate ? new Date(route.routeDate + 'T00:00:00').toLocaleDateString('pt-BR') : 'N/A'}</span>
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center justify-end gap-1">
                                    <span className={`text-[8px] font-bold uppercase px-1.5 py-0.5 rounded border ${badgeColor}`}>
                                      {statusText}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={isWorkPernoite}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleToggleRouteBlitz(route);
                                      }}
                                      className={`text-[9px] font-bold px-2 py-0.5 rounded transition-all flex items-center space-x-1 border ${
                                        isWorkPernoite
                                          ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                          : route.isBlitz
                                            ? 'bg-red-600 hover:bg-red-700 text-white border-red-700 shadow-xs cursor-pointer'
                                            : 'bg-white hover:bg-red-50 text-slate-600 hover:text-red-700 border-slate-200 hover:border-red-300 cursor-pointer'
                                      }`}
                                      title={isWorkPernoite ? 'Veículo em pernoite não pode receber Blitz' : route.isBlitz ? 'Remover Blitz deste veículo' : 'Marcar este veículo na Blitz'}
                                    >
                                      <Zap className={`h-3 w-3 ${route.isBlitz && !isWorkPernoite ? 'text-white fill-white' : 'text-amber-500'}`} />
                                      <span>{isWorkPernoite ? 'Sem Blitz' : route.isBlitz ? 'Blitz' : '+ Blitz'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleTogglePernoite({ routeMap: route.routeMap, plate: route.plate, isPernoite: isWorkPernoite });
                                      }}
                                      className={`text-[9px] font-bold px-2 py-0.5 rounded transition-all flex items-center space-x-1 cursor-pointer border ${
                                        isWorkPernoite
                                          ? 'bg-purple-600 hover:bg-purple-700 text-white border-purple-700 shadow-xs'
                                          : 'bg-white hover:bg-purple-50 text-slate-600 hover:text-purple-700 border-slate-200 hover:border-purple-300'
                                      }`}
                                      title={isWorkPernoite ? "Desmarcar pernoite (veículo volta para o indicador normal)" : "Marcar veículo como Pernoite"}
                                    >
                                      <Moon className={`h-3 w-3 ${isWorkPernoite ? 'text-white fill-white' : 'text-slate-400'}`} />
                                      <span>{isWorkPernoite ? 'Pernoite' : '+ Pernoite'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        requestConfirm(
                                          "❌ Excluir Mapa?",
                                          `Tem certeza que deseja excluir permanentemente o mapa ${route.routeMap} (${route.plate}) e todos os seus registros de descarregamento e auditoria?`,
                                          () => {
                                            handleDeleteRouteComplete(route);
                                            alert(`Mapa ${route.routeMap} excluído com sucesso.`);
                                          }
                                        );
                                      }}
                                      className="text-slate-400 hover:text-red-600 transition-colors p-0.5 rounded hover:bg-slate-100 cursor-pointer"
                                      title="Excluir este mapa"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                                <div className="text-slate-500 space-y-0.5 pt-1 border-t border-slate-100">
                                  <div><strong>Motorista:</strong> {getDriverName(route.driverId)}</div>
                                  <div className="text-[9px]">Importado: {new Date(route.importedAt).toLocaleTimeString('pt-BR')}</div>
                                  {isEmAnalise && (
                                    <div className="mt-1 p-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[9px] font-semibold">
                                      Status alterado para envio, mas a aferição física ainda não chegou nesta tela. Peça para atualizar ou reenviar pelo conferente.
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}

                          {standaloneActiveAudits.map(activeAudit => {
                            const isReconferir = activeAudit.status === 'reconferencia';
                            const badgeColor = isReconferir ? "bg-purple-100 text-purple-800 border-purple-200 animate-pulse" : "bg-amber-100 text-amber-800 border-amber-200 animate-pulse";
                            const statusText = isReconferir ? "Pedida Recontagem" : "Conferindo";
                            const isUnified = (activeAudit.unifiedMaps && activeAudit.unifiedMaps.length > 1) || activeAudit.routeMap.includes('+');

                            return (
                              <div key={activeAudit.id} className="p-3 rounded-xl border border-amber-200 bg-amber-50/40 space-y-2 text-xxs transition-all">
                                <div className="flex justify-between items-start">
                                  <div>
                                    <div className="flex items-center space-x-1.5 flex-wrap">
                                      <span className="font-extrabold text-slate-900 font-sans block text-sm">{activeAudit.routeMap}</span>
                                      {isUnified && (
                                        <span className="bg-amber-100 text-amber-800 text-[8px] font-black px-1.5 py-0.5 rounded border border-amber-300">
                                          UNIFICADO
                                        </span>
                                      )}
                                    </div>
                                    <div className="space-y-0.5 mt-0.5">
                                      <span className="font-mono text-[9px] text-slate-500 block">Placa: {activeAudit.plate}</span>
                                      {activeAudit.arrivalDate && (
                                        <span className="text-[9px] text-slate-500 font-mono block">Data: {new Date(activeAudit.arrivalDate + 'T00:00:00').toLocaleDateString('pt-BR')}</span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex items-center space-x-1">
                                    <span className={`text-[8px] font-bold uppercase px-1.5 py-0.5 rounded border ${badgeColor}`}>
                                      {statusText}
                                    </span>
                                  </div>
                                </div>
                                <div className="text-slate-500 space-y-0.5 pt-1 border-t border-slate-100">
                                  <div><strong>Motorista:</strong> {getDriverName(activeAudit.driverId) || activeAudit.tempDriverName || 'N/A'}</div>
                                  <div className="text-[9px]"><strong>Conferente:</strong> {activeAudit.checkerName || (activeAudit.conferenteId ? (DEFAULT_USERS.find(u => u.id === activeAudit.conferenteId)?.name || activeAudit.conferenteId) : 'Em atividade')}</div>
                                </div>
                              </div>
                            );
                          })}
                        </>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Column 2: Aguardando Reconciliação (Pendentes) */}
              <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-5 space-y-4">
                <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                  <h3 className="font-sans font-bold text-slate-900 text-sm uppercase flex items-center space-x-1.5">
                    <ShieldAlert className="h-4.5 w-4.5 text-indigo-600 animate-pulse" />
                    <span>Aguardando Conciliação</span>
                  </h3>
                  <div className="flex items-center space-x-2">
                    {onRefreshMaps && (
                      <button
                        type="button"
                        onClick={handleRefreshQueue}
                        disabled={isRefreshingMaps}
                        className="p-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 cursor-pointer disabled:opacity-60"
                        title="Atualizar fila de conciliação"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingMaps ? 'animate-spin' : ''}`} />
                      </button>
                    )}
                    <span className="bg-indigo-100 text-indigo-800 text-xxs font-extrabold px-2 py-0.5 rounded-full font-mono">
                      {boardPendingAudits.length} rotas
                    </span>
                  </div>
                </div>

                <div className="space-y-3 max-h-[450px] overflow-y-auto pr-1">
                  {boardPendingAudits.length === 0 ? (
                    <div className="text-center py-8 text-xxs italic text-slate-400 bg-slate-50 border border-dashed rounded-lg">
                      {monitorOnlySelectedDay
                        ? 'Nenhuma conferência física deste dia aguardando conciliação.'
                        : 'Nenhuma conferência física aguardando conciliação.'}
                    </div>
                  ) : (
                    boardPendingAudits.map((audit) => {
                      const wasReaudited = (audit.history || []).some(h => h.action.includes('Reconferência'));
                      return (
                        <div key={audit.id} className={`p-3 rounded-xl border hover:border-indigo-300 transition-all space-y-2.5 text-xxs flex flex-col justify-between ${
                          audit.reopened
                            ? 'bg-amber-50/70 border-amber-400 ring-1 ring-amber-300'
                            : audit.isPernoite
                              ? 'bg-purple-50/50 border-purple-300 ring-1 ring-purple-200'
                              : 'bg-slate-50/60 border-slate-200'
                        }`}>
                          <div className="space-y-1.5">
                            <div className="flex justify-between items-start">
                              <div>
                                <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                                  <span className="font-extrabold text-slate-900 font-sans block text-sm">{audit.routeMap}</span>
                                  {audit.reopened && (
                                    <span className="bg-amber-200 text-amber-900 text-[8px] font-black px-1.5 py-0.5 rounded border border-amber-400 uppercase tracking-wider">
                                      🔓 Reaberto
                                    </span>
                                  )}
                                  {audit.isPernoite && (
                                    <span className="bg-purple-100 text-purple-800 text-[8px] font-extrabold px-1.5 py-0.5 rounded border border-purple-300 flex items-center space-x-0.5">
                                      <Moon className="h-2.5 w-2.5 text-purple-600 fill-purple-600" />
                                      <span>PERNOITE</span>
                                    </span>
                                  )}
                                </div>
                                <span className="font-mono text-[9px] text-slate-400 block">Placa: {audit.plate}</span>
                                {getAuditBoardDate(audit) && (
                                  <span className="font-mono text-[9px] text-slate-500 block">
                                    Data Rota: {getAuditBoardDate(audit).split('-').reverse().join('/')}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-col items-end gap-1">
                                <div className="flex items-center space-x-1">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleTogglePernoite({ routeMap: audit.routeMap, plate: audit.plate, isPernoite: audit.isPernoite });
                                    }}
                                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded transition-all flex items-center space-x-1 cursor-pointer border ${
                                      audit.isPernoite
                                        ? 'bg-purple-600 hover:bg-purple-700 text-white border-purple-700'
                                        : 'bg-white hover:bg-purple-50 text-slate-600 hover:text-purple-700 border-slate-200 hover:border-purple-300'
                                    }`}
                                    title={audit.isPernoite ? "Desmarcar pernoite (veículo volta para o indicador normal)" : "Marcar veículo como Pernoite"}
                                  >
                                    <Moon className={`h-2.5 w-2.5 ${audit.isPernoite ? 'text-white fill-white' : 'text-slate-400'}`} />
                                    <span>{audit.isPernoite ? 'Pernoite' : '+ Pernoite'}</span>
                                  </button>
                                  <span className={`text-[8px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                                    audit.reopened
                                      ? 'bg-amber-100 text-amber-900 border-amber-300'
                                      : wasReaudited 
                                        ? 'bg-purple-100 text-purple-800 border-purple-200' 
                                        : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                  }`}>
                                    {audit.reopened ? 'Ajuste Fiscal' : wasReaudited ? '♻️ Reconferido' : 'Conferido'}
                                  </span>
                                </div>
                                {(() => {
                                  const dateToUse = audit.startTime ? new Date(audit.startTime) : (audit.arrivalDate ? new Date(audit.arrivalDate) : null);
                                  if (!dateToUse) return null;
                                  const diffDays = (Date.now() - dateToUse.getTime()) / (1000 * 60 * 60 * 24);
                                  if (diffDays > 2) {
                                    return (
                                      <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded border bg-rose-100 text-rose-800 border-rose-300 animate-pulse flex items-center space-x-1">
                                        <AlertTriangle className="h-2 w-2 text-rose-600 shrink-0" />
                                        <span>ATRASADO &gt; 48H</span>
                                      </span>
                                    );
                                  }
                                  return null;
                                })()}
                              </div>
                            </div>

                            <div className="text-slate-500 space-y-0.5 pt-1 border-t border-slate-100">
                              <div><strong>Motorista:</strong> {getDriverName(audit.driverId)}</div>
                              <div><strong>Duração:</strong> {getDurationText(audit.startTime, audit.endTime)}</div>
                            </div>
                          </div>

                          <button
                            onClick={() => {
                              // Initialize fiscal quantities to empty (undefined) by default until manually entered
                              const normalizedAuditAssets = ensureNormalizedSessionAssets(audit.assets, activeAssets);
                              const initializedSession = {
                                ...audit,
                                items: audit.items.map(i => {
                                  // Remain empty/undefined unless already set
                                  const fQty = i.fiscalQty !== undefined ? i.fiscalQty : undefined;
                                  return { ...i, fiscalQty: fQty };
                                }),
                                assets: normalizedAuditAssets.map(a => ({
                                  ...a,
                                  fiscalQty: a.fiscalQty !== undefined ? a.fiscalQty : undefined
                                })),
                                exchanges: audit.exchanges && audit.exchanges.length > 0 ? audit.exchanges : (() => {
                                  const memberMaps = (audit.unifiedMaps && audit.unifiedMaps.length > 0)
                                    ? audit.unifiedMaps.map(m => normalizeMapCode(m).toUpperCase())
                                    : (audit.routeMap ? audit.routeMap.split('+').map(m => normalizeMapCode(m).toUpperCase()) : []);
                                  
                                  if (memberMaps.length > 1) {
                                    const combinedExchangesMap: { [key: string]: AuditExchangeItem } = {};
                                    memberMaps.forEach(mapCode => {
                                      const r = importedRoutes.find(route => normalizeMapCode(route.routeMap).toUpperCase() === mapCode);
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
                                    return Object.values(combinedExchangesMap);
                                  } else {
                                    const matchingRoute = importedRoutes.find(r => normalizeMapCode(r.routeMap).toUpperCase() === normalizeMapCode(audit.routeMap).toUpperCase());
                                    return (matchingRoute && matchingRoute.exchanges && matchingRoute.exchanges.length > 0)
                                      ? matchingRoute.exchanges
                                      : [];
                                  }
                                })(),
                              };
                              
                              let combinedNotes = initializedSession.reconciliationNotes || '';
                              if (!combinedNotes) {
                                const mapsToSearch = (initializedSession.unifiedMaps && initializedSession.unifiedMaps.length > 0)
                                  ? initializedSession.unifiedMaps.map(m => normalizeMapCode(m).toUpperCase())
                                  : (initializedSession.routeMap ? initializedSession.routeMap.split('+').map(m => normalizeMapCode(m).toUpperCase()) : []);
                                
                                const obsList: string[] = [];
                                mapsToSearch.forEach(m => {
                                  const r = importedRoutes.find(route => normalizeMapCode(route.routeMap).toUpperCase() === m);
                                  if (r) {
                                    if (r.routeObservations && r.routeObservations.length > 0) {
                                      r.routeObservations.forEach(o => {
                                        obsList.push(`[${o.author}]: ${o.text}`);
                                      });
                                    } else if (r.discrepancyObservation) {
                                      obsList.push(`[Monitoramento/Obs]: ${r.discrepancyObservation}`);
                                    }
                                  }
                                });
                                combinedNotes = obsList.join('\n');
                              }
                              setReconciliationNotes(combinedNotes);
                              setLoadedSessionTime(initializedSession.updatedAt);
                              setActiveSession(initializedSession);
                            }}
                            className="w-full bg-slate-900 hover:bg-slate-800 text-white font-semibold py-1.5 px-2.5 rounded-lg flex items-center justify-center space-x-1 shadow-2xs transition-all cursor-pointer"
                          >
                            <span>Conciliar</span>
                            <ArrowRight className="h-3 w-3 text-amber-500" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Column 3: Dados Baixa Hoje (Reconciliados / Fechados) */}
              <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-5 space-y-4">
                <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                  <h3 className="font-sans font-bold text-slate-900 text-sm uppercase flex items-center space-x-1.5">
                    <CheckSquare className="h-4.5 w-4.5 text-emerald-600" />
                    <span>Dados Baixa Hoje</span>
                  </h3>
                  <span className="bg-emerald-100 text-emerald-800 text-xxs font-extrabold px-2 py-0.5 rounded-full font-mono">
                    {boardReconciledAudits.length} rotas
                  </span>
                </div>

                <div className="space-y-3 max-h-[450px] overflow-y-auto pr-1">
                  {(() => {
                    const reconciledToday = boardReconciledAudits;
                    if (reconciledToday.length === 0) {
                      return (
                        <div className="text-center py-8 text-xxs italic text-slate-400 bg-slate-50 border border-dashed rounded-lg">
                          Nenhuma rota baixada {monitorOnlySelectedDay ? 'neste dia' : 'registrada'}.
                        </div>
                      );
                    }

                    return reconciledToday.map((audit) => {
                      const isOk = audit.status === 'finalizado_ok';
                      const discrepancyStats = getDiscrepancyTotals(audit);
                      return (
                        <div key={audit.id} className="p-3 bg-slate-50/60 rounded-xl border border-slate-200 space-y-2 text-xxs">
                          <div className="flex justify-between items-start">
                            <div>
                              <span className="font-extrabold text-slate-900 font-sans block text-sm">{audit.routeMap}</span>
                              <span className="font-mono text-[9px] text-slate-400">Placa: {audit.plate}</span>
                            </div>
                            <span className={`text-[8px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                              isOk 
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200' 
                                : 'bg-red-100 text-red-800 border-red-200'
                            }`}>
                              {isOk ? '100% OK' : 'Divergente'}
                            </span>
                          </div>

                          <div className="text-slate-500 space-y-0.5 pt-1 border-t border-slate-100">
                            <div><strong>Motorista:</strong> {getDriverName(audit.driverId)}</div>
                            {!isOk && (
                              <div className="font-bold text-red-600 text-[9px]">
                                {discrepancyStats.missingCount > 0 && `Faltas: ${discrepancyStats.missingCount} | `}
                                {discrepancyStats.surplusCount > 0 && `Sobras: ${discrepancyStats.surplusCount}`}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>

            </div>
          </div>
          )}

          {/* Section: Today's History */}
          {activeTab === 'historico' && (
            <div className="space-y-8 animate-fade-in" id="tab_historico">
              
              {/* 1. DASHBOARD COM STATUS E QUANTIDADES */}
              <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white p-6 rounded-xl shadow-md border border-slate-750">
                <h3 className="font-sans font-bold text-xs text-amber-500 uppercase tracking-widest mb-4">
                  Dashboard de Status & Quantidades do Histórico
                </h3>
                
                {(() => {
                  const totalMaps = filteredHistory.length;
                  const okMaps = filteredHistory.filter(a => a.status === 'finalizado_ok').length;
                  const divMaps = filteredHistory.filter(a => a.status === 'finalizado_divergente').length;

                  let missingQtyTotal = 0;
                  let surplusQtyTotal = 0;
                  let lossValueTotal = 0;
                  let surplusValueTotal = 0;

                  filteredHistory.forEach(audit => {
                    const disc = getDiscrepancyTotals(audit);
                    missingQtyTotal += disc.missingCount;
                    surplusQtyTotal += disc.surplusCount;
                    lossValueTotal += disc.missingCost;
                    surplusValueTotal += disc.surplusCost;
                  });

                  return (
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                      <div className="bg-slate-800/80 p-3 rounded-lg border border-slate-700/60 text-center">
                        <span className="text-[10px] text-slate-400 font-mono uppercase block">Total Baixas</span>
                        <span className="text-xl font-bold text-white block mt-1">{totalMaps} mapas</span>
                      </div>

                      <div className="bg-emerald-950/40 p-3 rounded-lg border border-emerald-900/40 text-center">
                        <span className="text-[10px] text-emerald-400 font-mono uppercase block">Status 100% OK</span>
                        <span className="text-xl font-bold text-emerald-300 block mt-1">{okMaps} mapas</span>
                      </div>

                      <div className="bg-red-950/40 p-3 rounded-lg border border-red-900/40 text-center">
                        <span className="text-[10px] text-red-400 font-mono uppercase block">Com Divergência</span>
                        <span className="text-xl font-bold text-red-300 block mt-1">{divMaps} mapas</span>
                      </div>

                      <div className="bg-slate-800/80 p-3 rounded-lg border border-slate-700/60 text-center">
                        <span className="text-[10px] text-slate-400 font-mono uppercase block">Total Faltas (Qtd)</span>
                        <span className="text-xl font-bold text-red-400 block mt-1">{missingQtyTotal} itens</span>
                        <span className="text-[9px] text-red-500 block">-R$ {(Number(lossValueTotal) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}</span>
                      </div>

                      <div className="bg-slate-800/80 p-3 rounded-lg border border-slate-700/60 text-center">
                        <span className="text-[10px] text-slate-400 font-mono uppercase block">Total Sobras (Qtd)</span>
                        <span className="text-xl font-bold text-amber-400 block mt-1">{surplusQtyTotal} itens</span>
                        <span className="text-[9px] text-amber-500 block">+R$ {(Number(surplusValueTotal) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}</span>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* CENTRAL DE EXPORTAÇÃO & DOWNLOAD DO HISTÓRICO */}
              <div className="bg-gradient-to-br from-slate-900 via-slate-850 to-slate-900 text-white rounded-xl border border-slate-700/80 p-5 sm:p-6 space-y-4 shadow-lg">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-750 pb-4">
                  <div className="flex items-center space-x-3">
                    <div className="p-2 bg-amber-500 text-slate-950 rounded-lg shadow-sm">
                      <Download className="h-5 w-5" />
                    </div>
                    <div>
                      <h4 className="font-sans font-bold text-sm sm:text-base text-white uppercase tracking-tight">
                        Central de Download & Exportação do Histórico
                      </h4>
                      <p className="text-xs text-slate-300">
                        Baixe todos os mapas finalizados em formato <strong className="text-emerald-400">Excel (.xlsx)</strong>, <strong className="text-indigo-400">JSON (.json)</strong>, gere o <strong className="text-sky-400">Relatório Consolidado (PDF)</strong> ou baixe todos os <strong className="text-amber-400">PDFs em um único arquivo (.zip)</strong>.
                      </p>
                    </div>
                  </div>
                  <span className="bg-slate-800 text-amber-400 border border-slate-700 px-3 py-1 rounded-full text-xs font-mono font-bold whitespace-nowrap">
                    {filteredHistory.length} mapa(s) selecionado(s)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                  {/* Botão 1: Baixar Tudo em Excel */}
                  <button
                    type="button"
                    disabled={filteredHistory.length === 0 || isExportingHistoryExcel}
                    onClick={() => downloadAllHistoryExcel(filteredHistory)}
                    className="flex items-center justify-center space-x-2 py-3 px-4 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer border border-emerald-500/50 hover:shadow-emerald-500/20"
                  >
                    <FileSpreadsheet className="h-4 w-4 shrink-0 text-white" />
                    <span>{isExportingHistoryExcel ? "Gerando Planilha..." : "Baixar Tudo em Excel (.xlsx)"}</span>
                  </button>

                  {/* Botão 2: Baixar Relatório Geral Consolidado em PDF */}
                  <button
                    type="button"
                    disabled={filteredHistory.length === 0 || isExportingHistoryPDF}
                    onClick={() => downloadHistoryConsolidatedPDF(filteredHistory)}
                    className="flex items-center justify-center space-x-2 py-3 px-4 bg-sky-600 hover:bg-sky-500 active:bg-sky-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer border border-sky-500/50 hover:shadow-sky-500/20"
                  >
                    <FileText className="h-4 w-4 shrink-0 text-white" />
                    <span>{isExportingHistoryPDF ? "Gerando PDF Geral..." : "Baixar Relatório Geral (PDF)"}</span>
                  </button>

                  {/* Botão 3: Baixar Todos os PDFs em Pacote Único ZIP */}
                  <button
                    type="button"
                    disabled={filteredHistory.length === 0 || isBatchDownloadingHistory}
                    onClick={() => downloadBatchHistoryPDFs(filteredHistory)}
                    className="flex items-center justify-center space-x-2 py-3 px-4 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-extrabold text-xs rounded-xl shadow-md transition-all cursor-pointer border border-amber-400 hover:shadow-amber-500/20"
                  >
                    <Archive className="h-4 w-4 shrink-0 text-slate-950" />
                    <span>{isBatchDownloadingHistory ? `Gerando ZIP (${batchDownloadProgress?.current || 0}/${batchDownloadProgress?.total || 0})...` : `Baixar Todos os ${filteredHistory.length} PDFs (.zip)`}</span>
                  </button>

                  {/* Botão 4: Baixar Tudo em JSON */}
                  <button
                    type="button"
                    disabled={filteredHistory.length === 0 || isExportingHistoryJSON}
                    onClick={() => downloadAllHistoryJSON(filteredHistory)}
                    className="flex items-center justify-center space-x-2 py-3 px-4 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer border border-indigo-500/50 hover:shadow-indigo-500/20"
                  >
                    <FileJson className="h-4 w-4 shrink-0 text-white" />
                    <span>{isExportingHistoryJSON ? "Gerando JSON..." : "Baixar Tudo em JSON (.json)"}</span>
                  </button>
                </div>

                {/* Batch Progress Bar if active */}
                {isBatchDownloadingHistory && batchDownloadProgress && (
                  <div className="bg-slate-800/90 border border-amber-500/40 rounded-lg p-3 space-y-2 animate-pulse">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="text-amber-400 font-bold">
                        Gerando PDF {batchDownloadProgress.current} de {batchDownloadProgress.total} (Mapa: {batchDownloadProgress.map})...
                      </span>
                      <span className="text-slate-300">
                        {Math.round((batchDownloadProgress.current / batchDownloadProgress.total) * 100)}%
                      </span>
                    </div>
                    <div className="w-full bg-slate-700 h-2 rounded-full overflow-hidden">
                      <div 
                        className="bg-amber-400 h-full transition-all duration-300"
                        style={{ width: `${(batchDownloadProgress.current / batchDownloadProgress.total) * 100}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* DIRETÓRIO LOCAL DE ARQUIVAMENTO - EXIBIÇÃO EM CIMA DO FILTRO */}
              <div className="bg-slate-50 rounded-xl border border-slate-200/80 p-5 space-y-3 shadow-sm">
                <div className="flex items-center space-x-2.5">
                  <Folder className="h-5 w-5 text-amber-500 shrink-0" />
                  <div>
                    <h4 className="font-sans font-bold text-sm text-slate-900 uppercase">Caminho da Rede para Salvar os PDFs de Conciliação</h4>
                    <p className="text-[10px] text-slate-500 font-medium">
                      O arquivo gerado automaticamente ao dar baixa no mapa de retorno deve ser mantido e organizado no diretório abaixo no servidor de arquivos (P:) para fins de auditoria e controle de acuracidade:
                    </p>
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-inner">
                  <div className="font-mono text-xs text-slate-800 break-all select-all font-bold">
                    P:\Guarabira\2026\04.LOGISTICA\ARMAZÉM\3.0 ACURACIDADE\3.1 PACOTE PREJUIZO\FALTAS EM ROTA\RETORNO DE ROTA
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText("P:\\Guarabira\\2026\\04.LOGISTICA\\ARMAZÉM\\3.0 ACURACIDADE\\3.1 PACOTE PREJUIZO\\FALTAS EM ROTA\\RETORNO DE ROTA");
                      alert("Caminho copiado para a área de transferência!");
                    }}
                    className="shrink-0 flex items-center space-x-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-150 text-slate-700 font-semibold text-[10px] rounded-md transition cursor-pointer border border-slate-200"
                  >
                    <Copy className="h-3.5 w-3.5 text-slate-500" />
                    <span>Copiar Caminho</span>
                  </button>
                </div>
              </div>

              {/* 2. FILTROS DE PESQUISA */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
                <span className="text-xxs font-mono font-bold text-slate-400 uppercase block mb-3">
                  Filtros Avançados de Busca
                </span>
                
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {/* Date Start */}
                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-500 font-semibold uppercase">De (Data de Chegada):</label>
                    <input
                      type="date"
                      value={historyStartDate}
                      onChange={(e) => setHistoryStartDate(e.target.value)}
                      className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg p-2 focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                  </div>

                  {/* Date End */}
                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-500 font-semibold uppercase">Até (Data de Chegada):</label>
                    <input
                      type="date"
                      value={historyEndDate}
                      onChange={(e) => setHistoryEndDate(e.target.value)}
                      className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg p-2 focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                  </div>

                  {/* Search bar */}
                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-500 font-semibold uppercase">Buscar Mapa/Placa/Motorista:</label>
                    <div className="relative">
                      <input
                        type="text"
                        placeholder="Ex: MAPA-ROTA-142..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg p-2 pl-8 focus:outline-none focus:ring-1 focus:ring-amber-500"
                      />
                      <Search className="absolute left-2.5 top-3 h-3.5 w-3.5 text-slate-400" />
                    </div>
                  </div>

                  {/* Status switcher */}
                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-500 font-semibold uppercase">Status da Conciliação:</label>
                    <div className="grid grid-cols-2 bg-slate-100 p-1.5 rounded-xl border border-slate-200 gap-1.5 items-center">
                      <button
                        type="button"
                        onClick={() => setStatusFilter('all')}
                        className={`text-center py-1.5 px-1.5 text-[11px] sm:text-xs rounded-lg font-bold transition-all cursor-pointer ${
                          statusFilter === 'all' ? 'bg-white text-indigo-950 shadow-sm border border-slate-200/50 font-extrabold' : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        Todos
                      </button>
                      <button
                        type="button"
                        onClick={() => setStatusFilter('ok')}
                        className={`text-center py-1.5 px-1.5 text-[11px] sm:text-xs rounded-lg font-bold transition-all cursor-pointer ${
                          statusFilter === 'ok' ? 'bg-white text-emerald-950 shadow-sm border border-slate-200/50 font-extrabold' : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        OK
                      </button>
                      <button
                        type="button"
                        onClick={() => setStatusFilter('divergentes')}
                        className={`text-center py-1.5 px-1.5 text-[11px] sm:text-xs rounded-lg font-bold transition-all cursor-pointer ${
                          statusFilter === 'divergentes' ? 'bg-white text-rose-950 shadow-sm border border-slate-200/50 font-extrabold' : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        Divergentes
                      </button>
                      <button
                        type="button"
                        onClick={() => setStatusFilter('reabertos')}
                        className={`text-center py-1.5 px-1.5 text-[11px] sm:text-xs rounded-lg font-bold transition-all cursor-pointer ${
                          statusFilter === 'reabertos' ? 'bg-white text-amber-950 shadow-sm border border-slate-200/50 font-extrabold' : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        Reabertos
                      </button>
                    </div>
                  </div>
                </div>

                {(historyStartDate || historyEndDate || searchTerm || statusFilter !== 'all') && (
                  <div className="flex justify-end mt-3">
                    <button
                      onClick={() => {
                        setHistoryStartDate('');
                        setHistoryEndDate('');
                        setSearchTerm('');
                        setStatusFilter('all');
                      }}
                      className="text-xxs font-bold text-red-600 hover:text-red-700 flex items-center space-x-1 cursor-pointer"
                    >
                      <XCircle className="h-3 w-3" />
                      <span>Limpar Filtros</span>
                    </button>
                  </div>
                )}
              </div>

              {/* 3. GRID DE CARTÕES DE MAPAS BAIXADOS */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
                <div className="pb-3 border-b border-slate-100 mb-6 flex justify-between items-center">
                  <h2 className="font-sans font-bold text-sm text-slate-900 uppercase">
                    Registros Baixados ({filteredHistory.length})
                  </h2>
                  <span className="text-xxs text-slate-400">Clique em qualquer mapa para visualizar todo o detalhamento</span>
                </div>

                {filteredHistory.length === 0 ? (
                  <div className="text-center py-12 bg-slate-50 rounded-lg border border-dashed border-slate-200 text-slate-400 text-xs">
                    Nenhum mapa baixado coincide com os filtros aplicados.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredHistory.map((audit) => {
                      const stats = getDiscrepancyTotals(audit);
                      const isOk = audit.status === 'finalizado_ok';
                      const reopenInfo = getReopeningInfo(audit);
                      return (
                        <div 
                          key={audit.id} 
                          onClick={() => setSelectedHistoryAudit(audit)}
                          className="p-4 rounded-xl border border-slate-200 bg-slate-50/40 hover:bg-white hover:border-amber-400 hover:shadow-sm cursor-pointer transition-all space-y-3 flex flex-col justify-between"
                        >
                          <div className="flex justify-between items-start border-b border-slate-100 pb-2">
                            <div className="flex items-center space-x-2">
                              <div className={`p-1.5 rounded-lg ${isOk ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                                <FileSpreadsheet className="h-4 w-4" />
                              </div>
                              <div>
                                <span className="font-bold text-slate-900 block text-xs sm:text-sm">{audit.routeMap}</span>
                                <span className="font-mono text-[9px] text-slate-400">Placa: {audit.plate}</span>
                              </div>
                            </div>
                            <span className={`text-[8px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                              isOk 
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                                : 'bg-red-50 text-red-700 border-red-200'
                            }`}>
                              {isOk ? '100% OK' : 'Divergente'}
                            </span>
                          </div>

                          <div className="text-xxs text-slate-500 space-y-1">
                            <div><strong>Motorista:</strong> {getDriverName(audit.driverId)}</div>
                            {(() => {
                              const matchingRoute = importedRoutes.find(r => r.routeMap.toUpperCase() === audit.routeMap.trim().toUpperCase());
                              const cadastroDate = matchingRoute?.routeDate 
                                ? new Date(matchingRoute.routeDate + 'T00:00:00').toLocaleDateString('pt-BR')
                                : null;
                              const daysOnRoute = getDaysOnRoute(audit);
                              return (
                                <>
                                  {cadastroDate && (
                                    <div><strong>Data Cadastro:</strong> {cadastroDate}</div>
                                  )}
                                  <div><strong>Data Chegada:</strong> {new Date(audit.arrivalDate + 'T00:00:00').toLocaleDateString('pt-BR')}</div>
                                  {daysOnRoute !== null && (
                                    <div className="flex items-center space-x-1.5 py-0.5">
                                      <span className="bg-amber-100 text-amber-800 text-[10px] font-extrabold px-1.5 py-0.5 rounded-md border border-amber-200 inline-flex items-center">
                                        ⏱️ {daysOnRoute} {daysOnRoute === 1 ? 'dia' : 'dias'} em rota
                                      </span>
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                            <div><strong>Tempo de Auditoria:</strong> {getDurationText(audit.startTime, audit.endTime)}</div>
                            
                            {!isOk && (
                              <div className="bg-red-50 text-red-700 border border-red-100 p-1.5 rounded font-semibold mt-2 text-[9px] flex justify-between items-center">
                                <span>Faltas: {stats.missingCount} | Sobras: {stats.surplusCount}</span>
                                <span>Impacto: R$ {(Number((stats.missingCost || 0) + (stats.surplusCost || 0)) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}</span>
                              </div>
                            )}
                            {isOk && (
                              <div className="bg-emerald-50 text-emerald-700 border border-emerald-100 p-1.5 rounded font-semibold mt-2 text-[9px] text-center">
                                Conformidade Fiscal Aprovada (OK)
                              </div>
                            )}

                            {reopenInfo.isReopened && (
                              <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-2 mt-2 space-y-1 text-[10px]">
                                <div className="text-amber-800 font-extrabold flex items-center space-x-1 uppercase text-[9px] tracking-wider font-sans">
                                  <span>🔓 Mapa Reaberto</span>
                                </div>
                                {reopenInfo.justification && (
                                  <div className="text-slate-600 italic leading-relaxed text-xxs">
                                    "<strong>Motivo:</strong> {reopenInfo.justification}"
                                  </div>
                                )}
                                <div className="grid grid-cols-1 gap-0.5 text-slate-500 font-mono text-[8px] border-t border-amber-200/50 pt-1 mt-1 leading-snug">
                                  {reopenInfo.requestedAt && (
                                    <div>• <strong>Solicitado:</strong> {new Date(reopenInfo.requestedAt).toLocaleString('pt-BR')} {reopenInfo.requestedBy ? `por ${reopenInfo.requestedBy}` : ''}</div>
                                  )}
                                  {reopenInfo.reopenedAt && (
                                    <div>• <strong>Reaberto:</strong> {new Date(reopenInfo.reopenedAt).toLocaleString('pt-BR')} {reopenInfo.reopenedBy ? `por ${reopenInfo.reopenedBy}` : ''}</div>
                                  )}
                                  {reopenInfo.closedAgainAt ? (
                                    <div className="text-emerald-700 font-bold">• <strong>Fechado Novamente:</strong> {new Date(reopenInfo.closedAgainAt).toLocaleString('pt-BR')} {reopenInfo.closedAgainBy ? `por ${reopenInfo.closedAgainBy}` : ''}</div>
                                  ) : (
                                    <div className="text-rose-600 font-bold">• <strong>Fechado Novamente:</strong> Pendente</div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => downloadSingleAuditPDF(audit)}
                              className="flex-1 flex items-center justify-center space-x-1 py-1.5 px-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 rounded-lg text-[10px] font-bold transition-all border border-slate-200 cursor-pointer"
                              title="Baixar Relatório PDF Oficial deste Mapa"
                            >
                              <FileText className="h-3 w-3 text-red-600 shrink-0" />
                              <span>PDF</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadSingleAuditExcel(audit)}
                              className="flex-1 flex items-center justify-center space-x-1 py-1.5 px-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg text-[10px] font-bold transition-all border border-emerald-200 cursor-pointer"
                              title="Baixar Planilha Excel (.xlsx) deste Mapa"
                            >
                              <FileSpreadsheet className="h-3 w-3 text-emerald-600 shrink-0" />
                              <span>Excel</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadSingleAuditJSON(audit)}
                              className="flex-1 flex items-center justify-center space-x-1 py-1.5 px-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-[10px] font-bold transition-all border border-indigo-200 cursor-pointer"
                              title="Baixar Arquivo JSON (.json) deste Mapa"
                            >
                              <FileJson className="h-3 w-3 text-indigo-600 shrink-0" />
                              <span>JSON</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedHistoryAudit(audit)}
                              className="flex items-center justify-center px-2 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-lg text-[10px] font-bold transition-all border border-amber-200 cursor-pointer"
                              title="Visualizar Detalhes Completos da Auditoria"
                            >
                              <Eye className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

            </div>
          )}

          {/* Section: Sobras & Faltas PA/AG (Divergências) */}
          {activeTab === 'divergencias' && (
            <div className="space-y-6 animate-fade-in" id="tab_divergencias">
              {/* Header & Main Controls */}
              <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
                <div className="flex flex-col lg:flex-row justify-between lg:items-center gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2 text-slate-900">
                      <Shield className="h-6 w-6 text-amber-500 animate-pulse" />
                      <h2 className="font-sans font-bold text-lg uppercase">Controle de Sobras & Faltas (P.A. e A.G.)</h2>
                    </div>
                    <p className="text-xs text-slate-500">
                      Gestão completa, conciliação e auditoria financeira de divergências físicas de Produtos Acabados (PA) e Ativos de Giro (AG).
                    </p>
                  </div>

                  {/* Export Options */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={exportToExcel}
                      className="flex items-center justify-center space-x-1.5 px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-xs uppercase rounded-xl border border-emerald-200 transition-all shadow-xs cursor-pointer"
                      title="Exportar Visão Resumida Editável em Excel"
                    >
                      <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                      <span>Exportar Excel</span>
                    </button>
                    <button
                      type="button"
                      onClick={exportToPDF}
                      className="flex items-center justify-center space-x-1.5 px-3.5 py-2 bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs uppercase rounded-xl border border-red-200 transition-all shadow-xs cursor-pointer"
                      title="Exportar Relatório PDF"
                    >
                      <FileText className="h-4 w-4 text-red-600" />
                      <span>Exportar PDF</span>
                    </button>
                  </div>
                </div>

                {/* Executive Summary KPI Scorecards */}
                {(() => {
                  const records = getUnresolvedDiscrepancyRecords();
                  const totalCount = records.length;
                  const sobrasRecords = records.filter(r => r.deviationType === 'SOBRA');
                  const faltasRecords = records.filter(r => r.deviationType === 'FALTA');
                  
                  const totalSobrasQtd = sobrasRecords.reduce((s, r) => s + r.divergence, 0);
                  const totalSobrasVal = sobrasRecords.reduce((s, r) => s + (r.totalValue || 0), 0);
                  
                  const totalFaltasQtd = faltasRecords.reduce((s, r) => s + Math.abs(r.divergence), 0);
                  const totalFaltasVal = faltasRecords.reduce((s, r) => s + (r.totalValue || 0), 0);

                  const saldoLiquidoVal = totalSobrasVal - totalFaltasVal;

                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                      <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl flex items-center justify-between">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">Total Ocorrências</span>
                          <span className="text-xl font-black text-slate-900 font-mono">{totalCount}</span>
                          <span className="text-[10px] text-slate-400 block">itens divergentes na seleção</span>
                        </div>
                        <div className="p-2.5 bg-slate-200/60 rounded-lg text-slate-700">
                          <Layers className="h-5 w-5" />
                        </div>
                      </div>

                      <div className="bg-emerald-50/60 border border-emerald-200 p-3.5 rounded-xl flex items-center justify-between">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 block">Sobras Identificadas (+)</span>
                          <div className="flex items-baseline space-x-1.5">
                            <span className="text-xl font-black text-emerald-700 font-mono">+{totalSobrasQtd}</span>
                            <span className="text-xs font-bold text-emerald-800 font-mono">R$ {totalSobrasVal.toFixed(2)}</span>
                          </div>
                          <span className="text-[10px] text-emerald-600 block">{sobrasRecords.length} registros de sobras</span>
                        </div>
                        <div className="p-2.5 bg-emerald-100 rounded-lg text-emerald-700">
                          <ArrowUpCircle className="h-5 w-5" />
                        </div>
                      </div>

                      <div className="bg-red-50/60 border border-red-200 p-3.5 rounded-xl flex items-center justify-between">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-red-800 block">Faltas Identificadas (-)</span>
                          <div className="flex items-baseline space-x-1.5">
                            <span className="text-xl font-black text-red-700 font-mono">-{totalFaltasQtd}</span>
                            <span className="text-xs font-bold text-red-800 font-mono">R$ {totalFaltasVal.toFixed(2)}</span>
                          </div>
                          <span className="text-[10px] text-red-600 block">{faltasRecords.length} registros de faltas</span>
                        </div>
                        <div className="p-2.5 bg-red-100 rounded-lg text-red-700">
                          <ArrowDownCircle className="h-5 w-5" />
                        </div>
                      </div>

                      <div className={`p-3.5 rounded-xl border flex items-center justify-between ${
                        saldoLiquidoVal >= 0 ? 'bg-amber-50/60 border-amber-200' : 'bg-rose-50/60 border-rose-200'
                      }`}>
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">Saldo Líquido Operacional</span>
                          <span className={`text-xl font-black font-mono ${saldoLiquidoVal >= 0 ? 'text-amber-900' : 'text-rose-700'}`}>
                            R$ {saldoLiquidoVal.toFixed(2)}
                          </span>
                          <span className="text-[10px] text-slate-500 block">Diferença Sobras vs Faltas</span>
                        </div>
                        <div className={`p-2.5 rounded-lg ${saldoLiquidoVal >= 0 ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'}`}>
                          <Sparkles className="h-5 w-5" />
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Interactive Filter Control Toolbar */}
                <div className="space-y-3 pt-2">
                  {/* Top Bar: Dimension Filters (Desvio, Categoria, Formato) */}
                  <div className="bg-slate-100 p-3 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
                      
                      {/* 1. Deviation Filter (Desvio: Sobras vs Faltas) */}
                      <div className="lg:col-span-5 flex items-center space-x-1.5 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
                        <span className="text-[10px] font-black uppercase text-slate-500 pl-2 pr-1 font-sans tracking-wide">
                          Desvio:
                        </span>
                        <button
                          type="button"
                          onClick={() => setFilterType('all')}
                          className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-black uppercase transition cursor-pointer text-center ${
                            filterType === 'all'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                          }`}
                        >
                          Todos
                        </button>
                        <button
                          type="button"
                          onClick={() => setFilterType('falta')}
                          className={`flex-1 flex items-center justify-center space-x-1 py-1.5 px-2.5 rounded-lg text-xs font-black uppercase transition cursor-pointer ${
                            filterType === 'falta'
                              ? 'bg-red-600 text-white shadow-sm ring-2 ring-red-300'
                              : 'text-red-700 bg-red-50 hover:bg-red-100 hover:text-red-900 border border-red-200'
                          }`}
                        >
                          <ArrowDownCircle className="h-4 w-4 shrink-0" />
                          <span>Só Faltas (-)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setFilterType('sobra')}
                          className={`flex-1 flex items-center justify-center space-x-1 py-1.5 px-2.5 rounded-lg text-xs font-black uppercase transition cursor-pointer ${
                            filterType === 'sobra'
                              ? 'bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-300'
                              : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 hover:text-emerald-900 border border-emerald-200'
                          }`}
                        >
                          <ArrowUpCircle className="h-4 w-4 shrink-0" />
                          <span>Só Sobras (+)</span>
                        </button>
                      </div>

                      {/* 2. Category Filter (Categoria: PA vs AG) */}
                      <div className="lg:col-span-4 flex items-center space-x-1.5 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
                        <span className="text-[10px] font-black uppercase text-slate-500 pl-2 pr-1 font-sans tracking-wide">
                          Categoria:
                        </span>
                        <button
                          type="button"
                          onClick={() => setSubTabDivergencias('all')}
                          className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-black uppercase transition cursor-pointer text-center ${
                            subTabDivergencias === 'all'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                          }`}
                        >
                          Todos
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubTabDivergencias('pa')}
                          className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-black uppercase transition cursor-pointer text-center ${
                            subTabDivergencias === 'pa'
                              ? 'bg-amber-600 text-white shadow-sm ring-2 ring-amber-300'
                              : 'text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200'
                          }`}
                        >
                          📦 Só P.A.
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubTabDivergencias('ag')}
                          className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-black uppercase transition cursor-pointer text-center ${
                            subTabDivergencias === 'ag'
                              ? 'bg-blue-600 text-white shadow-sm ring-2 ring-blue-300'
                              : 'text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200'
                          }`}
                        >
                          🔄 Só A.G.
                        </button>
                      </div>

                      {/* 3. View Format Switcher (Formato) */}
                      <div className="lg:col-span-3 flex items-center space-x-1.5 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
                        <span className="text-[10px] font-black uppercase text-slate-500 pl-2 pr-1 font-sans tracking-wide">
                          Formato:
                        </span>
                        <button
                          type="button"
                          onClick={() => setDivergenciasDisplayFormat('tabela')}
                          className={`flex-1 flex items-center justify-center space-x-1 py-1.5 px-2 rounded-lg text-xs font-black uppercase transition cursor-pointer ${
                            divergenciasDisplayFormat === 'tabela'
                              ? 'bg-amber-500 text-slate-950 shadow-xs font-black'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                          }`}
                        >
                          <Table className="h-3.5 w-3.5" />
                          <span>Tabela</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDivergenciasDisplayFormat('cartoes')}
                          className={`flex-1 flex items-center justify-center space-x-1 py-1.5 px-2 rounded-lg text-xs font-black uppercase transition cursor-pointer ${
                            divergenciasDisplayFormat === 'cartoes'
                              ? 'bg-amber-500 text-slate-950 shadow-xs font-black'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                          }`}
                        >
                          <LayoutGrid className="h-3.5 w-3.5" />
                          <span>Cartões</span>
                        </button>
                      </div>

                    </div>

                    {/* Search & Dates Row */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end pt-1 border-t border-slate-200/60">
                      {/* Search */}
                      <div className="md:col-span-4 space-y-1">
                        <label className="block text-[10px] font-bold text-slate-500 uppercase font-sans">
                          Buscar Mapa, Placa, Item, NB ou Colaborador
                        </label>
                        <div className="relative">
                          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                          <input
                            type="text"
                            placeholder="Digite código, mapa, motorista..."
                            value={filterNB}
                            onChange={(e) => setFilterNB(e.target.value)}
                            className="w-full text-xs pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 transition font-mono"
                          />
                        </div>
                      </div>

                      {/* Single Unified Calendar Picker */}
                      <div className="md:col-span-6 space-y-1">
                        <UnifiedCalendarPicker
                          label="Filtro Calendariado de Data (Dia Único com 2 cliques ou Período)"
                          startDate={filterStartDate || filterDate}
                          endDate={filterEndDate || filterDate}
                          onChange={(start, end) => {
                            if (start === end) {
                              setFilterDate(start);
                              setFilterStartDate('');
                              setFilterEndDate('');
                            } else {
                              setFilterDate('');
                              setFilterStartDate(start);
                              setFilterEndDate(end);
                            }
                          }}
                          variant="amber"
                        />
                      </div>

                      {/* Clear Button */}
                      <div className="md:col-span-2 flex flex-col justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setFilterNB('');
                            setFilterDate('');
                            setFilterStartDate('');
                            setFilterEndDate('');
                            setFilterType('all');
                            setSubTabDivergencias('all');
                          }}
                          disabled={!filterNB && !filterDate && !filterStartDate && !filterEndDate && filterType === 'all' && subTabDivergencias === 'all'}
                          className="w-full py-2 bg-slate-200 hover:bg-slate-300 disabled:opacity-40 text-slate-800 text-[10px] font-black uppercase rounded-lg transition cursor-pointer text-center"
                          title="Limpar todos os filtros aplicados"
                        >
                          Limpar Filtros
                        </button>
                      </div>
                    </div>

                    {/* Quick Calendar Presets Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/50 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-extrabold text-slate-500 uppercase font-sans flex items-center space-x-1 mr-1">
                          <Calendar className="h-3.5 w-3.5 text-amber-500" />
                          <span>Atalhos Rápidos:</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const today = getTodayYYYYMMDD();
                            setFilterDate(today);
                            setFilterStartDate('');
                            setFilterEndDate('');
                          }}
                          className={`px-2.5 py-1 rounded-md text-[10px] font-extrabold transition cursor-pointer border ${
                            filterDate === getTodayYYYYMMDD()
                              ? 'bg-amber-500 text-slate-950 border-amber-600 shadow-2xs'
                              : 'bg-white hover:bg-amber-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          📅 Hoje
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFilterStartDate(getLastNDaysYYYYMMDD(7));
                            setFilterEndDate(getTodayYYYYMMDD());
                            setFilterDate('');
                          }}
                          className={`px-2.5 py-1 rounded-md text-[10px] font-extrabold transition cursor-pointer border ${
                            filterStartDate === getLastNDaysYYYYMMDD(7) && filterEndDate === getTodayYYYYMMDD()
                              ? 'bg-amber-500 text-slate-950 border-amber-600 shadow-2xs'
                              : 'bg-white hover:bg-amber-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          🗓️ Últimos 7 Dias
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFilterStartDate(getMonthStartYYYYMMDD());
                            setFilterEndDate(getTodayYYYYMMDD());
                            setFilterDate('');
                          }}
                          className={`px-2.5 py-1 rounded-md text-[10px] font-extrabold transition cursor-pointer border ${
                            filterStartDate === getMonthStartYYYYMMDD() && filterEndDate === getTodayYYYYMMDD()
                              ? 'bg-amber-500 text-slate-950 border-amber-600 shadow-2xs'
                              : 'bg-white hover:bg-amber-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          📊 Este Mês
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFilterDate('');
                            setFilterStartDate('');
                            setFilterEndDate('');
                          }}
                          className={`px-2.5 py-1 rounded-md text-[10px] font-extrabold transition cursor-pointer border ${
                            !filterDate && !filterStartDate && !filterEndDate
                              ? 'bg-slate-800 text-white border-slate-900 shadow-2xs'
                              : 'bg-white hover:bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          🌐 Todas as Datas
                        </button>
                      </div>

                      {/* Active Filter Badges Notification */}
                      {(filterType !== 'all' || subTabDivergencias !== 'all' || filterDate || filterStartDate || filterEndDate || filterNB) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {filterType === 'falta' && (
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-red-100 text-red-800 border border-red-200 flex items-center space-x-1">
                              <span>🔴 Só Faltas (-)</span>
                              <button type="button" onClick={() => setFilterType('all')} className="ml-1 text-red-600 hover:text-red-950 font-bold">×</button>
                            </span>
                          )}
                          {filterType === 'sobra' && (
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center space-x-1">
                              <span>🟢 Só Sobras (+)</span>
                              <button type="button" onClick={() => setFilterType('all')} className="ml-1 text-emerald-600 hover:text-emerald-950 font-bold">×</button>
                            </span>
                          )}
                          {subTabDivergencias === 'pa' && (
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 flex items-center space-x-1">
                              <span>📦 Só P.A.</span>
                              <button type="button" onClick={() => setSubTabDivergencias('all')} className="ml-1 text-amber-700 hover:text-amber-950 font-bold">×</button>
                            </span>
                          )}
                          {subTabDivergencias === 'ag' && (
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-blue-100 text-blue-900 border border-blue-200 flex items-center space-x-1">
                              <span>🔄 Só A.G.</span>
                              <button type="button" onClick={() => setSubTabDivergencias('all')} className="ml-1 text-blue-700 hover:text-blue-950 font-bold">×</button>
                            </span>
                          )}
                          {(filterDate || filterStartDate || filterEndDate) && (
                            <span className="text-[10px] font-mono text-slate-800 bg-slate-200 px-2 py-0.5 rounded-full font-bold border border-slate-300 flex items-center space-x-1">
                              <span>
                                {filterDate 
                                  ? `Data: ${formatDateBR(filterDate)}` 
                                  : `Período: ${filterStartDate ? formatDateBR(filterStartDate) : 'Início'} a ${filterEndDate ? formatDateBR(filterEndDate) : 'Hoje'}`}
                              </span>
                              <button type="button" onClick={() => { setFilterDate(''); setFilterStartDate(''); setFilterEndDate(''); }} className="ml-1 text-slate-700 hover:text-slate-950 font-bold">×</button>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* SELETOR DE MODALIDADE: PAINEL OPERACIONAL VS VISÃO MASTER */}
              <div className="flex bg-white rounded-2xl p-2 border border-slate-200 shadow-sm gap-2">
                <button
                  type="button"
                  onClick={() => setSobrasViewMode('operacional')}
                  className={`flex-1 py-2.5 px-4 font-sans font-extrabold text-xs tracking-tight rounded-xl transition-all flex items-center justify-center space-x-2 cursor-pointer ${
                    sobrasViewMode === 'operacional'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Shield className="h-4 w-4" />
                  <span>Painel Operacional (Sobras e Faltas Pendentes)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSobrasViewMode('master')}
                  className={`flex-1 py-2.5 px-4 font-sans font-extrabold text-xs tracking-tight rounded-xl transition-all flex items-center justify-center space-x-2 cursor-pointer ${
                    sobrasViewMode === 'master'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <FileCheck className="h-4 w-4 text-slate-950" />
                  <span className="flex items-center space-x-2">
                    <span>Sobras & Faltas (Visão Master Histórica)</span>
                    <span className="text-[10px] bg-red-100 text-red-900 px-2 py-0.5 rounded-full font-sans font-extrabold border border-red-200">
                      Analista Master / Baixa Definitiva
                    </span>
                  </span>
                </button>
              </div>

              {/* DIRETÓRIO LOCAL DE ARQUIVAMENTO */}
              <div className="bg-slate-50 rounded-xl border border-slate-200/80 p-4 space-y-2 shadow-sm">
                <div className="flex items-center space-x-2.5">
                  <Folder className="h-4 w-4 text-amber-500 shrink-0" />
                  <div>
                    <h4 className="font-sans font-bold text-xs text-slate-900 uppercase">Caminho da Rede para Salvar os PDFs de Conciliação</h4>
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 shadow-inner">
                  <div className="font-mono text-xs text-slate-800 break-all select-all font-bold">
                    P:\Guarabira\2026\04.LOGISTICA\ARMAZÉM\3.0 ACURACIDADE\3.1 PACOTE PREJUIZO\FALTAS EM ROTA\RETORNO DE ROTA
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText("P:\\Guarabira\\2026\\04.LOGISTICA\\ARMAZÉM\\3.0 ACURACIDADE\\3.1 PACOTE PREJUIZO\\FALTAS EM ROTA\\RETORNO DE ROTA");
                      alert("Caminho copiado para a área de transferência!");
                    }}
                    className="shrink-0 flex items-center space-x-1.5 px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[10px] rounded-md transition cursor-pointer border border-slate-200"
                  >
                    <Copy className="h-3 w-3 text-slate-500" />
                    <span>Copiar Caminho</span>
                  </button>
                </div>
              </div>

              {/* VIEW RENDER: TABELA DETALHADA VS CARTÕES */}
              {divergenciasDisplayFormat === 'tabela' ? (
                /* HIGH-DENSITY TABULAR DATA GRID VIEW */
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden animate-fade-in">
                  <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <Table className="h-4 w-4 text-amber-600" />
                        <h3 className="font-sans font-black text-xs text-slate-900 uppercase tracking-wider">
                          Visão em Tabela de Sobras e Faltas (Item por Item)
                        </h3>
                      </div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5 font-medium">
                        <span>Filtro Ativo:</span>
                        <span className={`px-2 py-0.5 rounded font-black text-[10px] uppercase ${
                          filterType === 'falta' ? 'bg-red-100 text-red-800 border border-red-300' :
                          filterType === 'sobra' ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' :
                          'bg-slate-200 text-slate-800'
                        }`}>
                          {filterType === 'falta' ? '🔴 Só Faltas (-)' : filterType === 'sobra' ? '🟢 Só Sobras (+)' : 'Todos os Desvios'}
                        </span>
                        <span>•</span>
                        <span className={`px-2 py-0.5 rounded font-black text-[10px] uppercase ${
                          subTabDivergencias === 'pa' ? 'bg-amber-100 text-amber-900 border border-amber-300' :
                          subTabDivergencias === 'ag' ? 'bg-blue-100 text-blue-900 border border-blue-300' :
                          'bg-slate-200 text-slate-800'
                        }`}>
                          {subTabDivergencias === 'pa' ? '📦 Produtos Acabados (P.A.)' : subTabDivergencias === 'ag' ? '🔄 Ativos de Giro (A.G.)' : 'Todos (PA + AG)'}
                        </span>
                        {(filterDate || filterStartDate || filterEndDate) && (
                          <>
                            <span>•</span>
                            <span className="bg-slate-200 text-slate-800 border border-slate-300 px-2 py-0.5 rounded font-mono font-bold text-[10px]">
                              {filterDate ? `Data: ${formatDateBR(filterDate)}` : `Período: ${filterStartDate ? formatDateBR(filterStartDate) : 'Início'} a ${filterEndDate ? formatDateBR(filterEndDate) : 'Hoje'}`}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center space-x-2 shrink-0">
                      <span className="text-xs font-mono font-black text-slate-700 bg-white px-3 py-1.5 rounded-lg border border-slate-300 shadow-2xs">
                        {getUnresolvedDiscrepancyRecords().length} registros encontrados
                      </span>
                    </div>
                  </div>

                  {getUnresolvedDiscrepancyRecords().length === 0 ? (
                    <div className="p-12 text-center text-slate-400 text-xs space-y-2">
                      <p className="font-semibold text-slate-500">Nenhum registro de divergência encontrado com os filtros selecionados.</p>
                      <p className="text-[11px] text-slate-400">
                        {filterType === 'falta' && 'Não foram identificadas faltas pendentes para o período e categoria selecionados.'}
                        {filterType === 'sobra' && 'Não foram identificadas sobras pendentes para o período e categoria selecionados.'}
                        {filterType === 'all' && 'Nenhum item pendente com os parâmetros informados.'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-6">
                      {(() => {
                        const records = getUnresolvedDiscrepancyRecords();
                        // Group records by Map
                        const mapGroups = new Map<string, {
                          map: string;
                          plate: string;
                          driverName: string;
                          arrivalDate: string;
                          matchingAudit: AuditSession | undefined;
                          faltas: typeof records;
                          sobras: typeof records;
                          totalFaltasVal: number;
                          totalFaltasQty: number;
                          totalSobrasVal: number;
                          totalSobrasQty: number;
                          saldoVal: number;
                        }>();

                        records.forEach(r => {
                          const key = r.map ? normalizeMapCode(r.map).toUpperCase() : 'AVULSO';
                          if (!mapGroups.has(key)) {
                            const matchAudit = audits.find(a => normalizeMapCode(a.routeMap).toUpperCase() === key);
                            let dName = r.driverName;
                            if (!dName || /^\d+$/.test(dName.trim())) {
                              dName = getDriverName(matchAudit?.driverId, key);
                            }
                            mapGroups.set(key, {
                              map: key,
                              plate: r.plate || matchAudit?.plate || '---',
                              driverName: dName || 'Motorista',
                              arrivalDate: r.arrivalDate || matchAudit?.arrivalDate || '',
                              matchingAudit: matchAudit,
                              faltas: [],
                              sobras: [],
                              totalFaltasVal: 0,
                              totalFaltasQty: 0,
                              totalSobrasVal: 0,
                              totalSobrasQty: 0,
                              saldoVal: 0
                            });
                          }

                          const grp = mapGroups.get(key)!;
                          if (r.deviationType === 'FALTA') {
                            grp.faltas.push(r);
                            grp.totalFaltasQty += Math.abs(r.divergence);
                            grp.totalFaltasVal += (r.totalValue || 0);
                          } else {
                            grp.sobras.push(r);
                            grp.totalSobrasQty += r.divergence;
                            grp.totalSobrasVal += (r.totalValue || 0);
                          }
                          grp.saldoVal = grp.totalSobrasVal - grp.totalFaltasVal;
                        });

                        const sortedGroups = Array.from(mapGroups.values()).sort((a, b) => {
                          const dateA = a.arrivalDate || '';
                          const dateB = b.arrivalDate || '';
                          if (dateA !== dateB) return dateB.localeCompare(dateA);
                          return a.map.localeCompare(b.map, undefined, { numeric: true });
                        });

                        return sortedGroups.map((group) => {
                          const isPositivo = group.saldoVal >= 0;
                          return (
                            <div key={group.map} className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden transition hover:border-slate-300">
                              {/* Map Card Header with Driver prominently visible */}
                              <div className="bg-slate-50/90 px-4 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center space-x-3">
                                  <span className="font-mono font-black text-sm text-slate-900 bg-white px-2.5 py-1 rounded-lg border border-slate-300 shadow-2xs">
                                    Mapa {group.map}
                                  </span>
                                  <span className="font-mono text-xs text-slate-500 bg-slate-200/60 px-2 py-0.5 rounded">
                                    {group.plate}
                                  </span>
                                  <span className="text-xs text-slate-500 font-mono">
                                    📅 {group.arrivalDate ? formatDateBR(group.arrivalDate) : '---'}
                                  </span>
                                </div>

                                <div className="text-xs text-slate-700 font-sans">
                                  Motorista Responsável: <strong className="text-slate-900 font-bold uppercase">{group.driverName}</strong>
                                </div>

                                <div className="flex items-center space-x-2">
                                  {group.totalFaltasQty > 0 && (
                                    <span className="text-[11px] font-black font-mono px-2 py-0.5 rounded-lg bg-red-100 text-red-800 border border-red-200">
                                      Faltas: -{group.totalFaltasQty} vol. (R$ {group.totalFaltasVal.toFixed(2)})
                                    </span>
                                  )}
                                  {group.totalSobrasQty > 0 && (
                                    <span className="text-[11px] font-black font-mono px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-200">
                                      Sobras: +{group.totalSobrasQty} vol. (R$ {group.totalSobrasVal.toFixed(2)})
                                    </span>
                                  )}
                                  <span className={`text-[11px] font-black font-mono px-2 py-0.5 rounded-lg border ${
                                    isPositivo ? 'bg-amber-50 text-amber-900 border-amber-200' : 'bg-rose-50 text-rose-800 border-rose-200'
                                  }`}>
                                    Saldo: R$ {group.saldoVal.toFixed(2)}
                                  </span>
                                  {group.matchingAudit && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const target = group.matchingAudit!;
                                        setReconciliationNotes(target.reconciliationNotes || '');
                                        setLoadedSessionTime(target.updatedAt);
                                        setActiveSession(target);
                                      }}
                                      className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white font-bold text-[10px] uppercase rounded-lg transition shadow-xs cursor-pointer ml-1"
                                    >
                                      Abrir Mapa
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div className="p-4 space-y-4">
                                {/* TABELA DE FALTAS DO MAPA */}
                                {filterType !== 'sobra' && (
                                  <div className="space-y-1.5">
                                    <div className="flex items-center justify-between px-1">
                                      <h5 className="text-[11px] font-black uppercase text-red-700 tracking-wider flex items-center space-x-1.5">
                                        <ArrowDownCircle className="h-4 w-4 text-red-600" />
                                        <span>Faltas no Veículo ({group.faltas.length} itens • R$ {group.totalFaltasVal.toFixed(2)})</span>
                                      </h5>
                                    </div>
                                    {group.faltas.length === 0 ? (
                                      <div className="text-xxs text-slate-400 italic bg-slate-50 px-3 py-2 rounded-lg border border-slate-100">
                                        ✓ Nenhuma falta identificada na conferência física deste mapa.
                                      </div>
                                    ) : (
                                      <div className="overflow-x-auto rounded-xl border border-red-200">
                                        <table className="w-full text-left text-xs border-collapse bg-white">
                                          <thead>
                                            <tr className="bg-red-50/80 text-[10px] font-extrabold uppercase text-red-800 border-b border-red-200">
                                              <th className="p-2.5">Código</th>
                                              <th className="p-2.5">Descrição do Item com Falta</th>
                                              <th className="p-2.5 text-center">Tipo</th>
                                              <th className="p-2.5 text-center">Unid.</th>
                                              <th className="p-2.5 text-center">Fiscal / Físico</th>
                                              <th className="p-2.5 text-right">Diferença (Falta)</th>
                                              <th className="p-2.5 text-right">Valor Total (R$)</th>
                                              <th className="p-2.5 text-center">Status</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-red-50 font-sans">
                                            {group.faltas.map((rec, idx) => (
                                              <tr key={`f_${group.map}_${rec.itemCode}_${idx}`} className="hover:bg-red-50/30 transition">
                                                <td className="p-2.5 font-mono font-bold text-slate-700 whitespace-nowrap">{rec.itemCode}</td>
                                                <td className="p-2.5 font-medium text-slate-800 max-w-[260px] truncate" title={rec.itemDescription}>{rec.itemDescription}</td>
                                                <td className="p-2.5 text-center whitespace-nowrap">
                                                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-black font-mono ${rec.type === 'PA' ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-blue-100 text-blue-900 border border-blue-300'}`}>
                                                    {rec.type}
                                                  </span>
                                                </td>
                                                <td className="p-2.5 text-center font-mono text-slate-500 font-bold uppercase">{rec.unit}</td>
                                                <td className="p-2.5 text-center font-mono text-slate-600 whitespace-nowrap">{rec.fiscalQty} / <strong className="text-slate-900">{rec.physicalQty}</strong></td>
                                                <td className="p-2.5 text-right font-mono font-black text-red-700 whitespace-nowrap">{rec.divergence} {rec.unit}</td>
                                                <td className="p-2.5 text-right font-mono font-bold text-red-800 whitespace-nowrap">R$ {(rec.totalValue || 0).toFixed(2)}</td>
                                                <td className="p-2.5 text-center whitespace-nowrap">
                                                  <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-red-100 text-red-800">
                                                    {rec.status}
                                                  </span>
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                          <tfoot>
                                            <tr className="bg-red-50/50 font-bold text-xs border-t border-red-200">
                                              <td colSpan={5} className="p-2 text-red-900 uppercase text-[10px]">Subtotal Faltas:</td>
                                              <td className="p-2 text-right font-mono text-red-700">-{group.totalFaltasQty} vol.</td>
                                              <td className="p-2 text-right font-mono text-red-800">R$ {group.totalFaltasVal.toFixed(2)}</td>
                                              <td></td>
                                            </tr>
                                          </tfoot>
                                        </table>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {/* TABELA DE SOBRAS DO MAPA */}
                                {filterType !== 'falta' && (
                                  <div className="space-y-1.5">
                                    <div className="flex items-center justify-between px-1">
                                      <h5 className="text-[11px] font-black uppercase text-emerald-700 tracking-wider flex items-center space-x-1.5">
                                        <ArrowUpCircle className="h-4 w-4 text-emerald-600" />
                                        <span>Sobras no Veículo ({group.sobras.length} itens • R$ {group.totalSobrasVal.toFixed(2)})</span>
                                      </h5>
                                    </div>
                                    {group.sobras.length === 0 ? (
                                      <div className="text-xxs text-slate-400 italic bg-slate-50 px-3 py-2 rounded-lg border border-slate-100">
                                        ✓ Nenhuma sobra identificada na conferência física deste mapa.
                                      </div>
                                    ) : (
                                      <div className="overflow-x-auto rounded-xl border border-emerald-200">
                                        <table className="w-full text-left text-xs border-collapse bg-white">
                                          <thead>
                                            <tr className="bg-emerald-50/80 text-[10px] font-extrabold uppercase text-emerald-800 border-b border-emerald-200">
                                              <th className="p-2.5">Código</th>
                                              <th className="p-2.5">Descrição do Item Sobrante</th>
                                              <th className="p-2.5 text-center">Tipo</th>
                                              <th className="p-2.5 text-center">Unid.</th>
                                              <th className="p-2.5 text-center">Fiscal / Físico</th>
                                              <th className="p-2.5 text-right">Diferença (Sobra)</th>
                                              <th className="p-2.5 text-right">Valor Estimado (R$)</th>
                                              <th className="p-2.5 text-center">Status</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-emerald-50 font-sans">
                                            {group.sobras.map((rec, idx) => (
                                              <tr key={`s_${group.map}_${rec.itemCode}_${idx}`} className="hover:bg-emerald-50/30 transition">
                                                <td className="p-2.5 font-mono font-bold text-slate-700 whitespace-nowrap">{rec.itemCode}</td>
                                                <td className="p-2.5 font-medium text-slate-800 max-w-[260px] truncate" title={rec.itemDescription}>{rec.itemDescription}</td>
                                                <td className="p-2.5 text-center whitespace-nowrap">
                                                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-black font-mono ${rec.type === 'PA' ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-blue-100 text-blue-900 border border-blue-300'}`}>
                                                    {rec.type}
                                                  </span>
                                                </td>
                                                <td className="p-2.5 text-center font-mono text-slate-500 font-bold uppercase">{rec.unit}</td>
                                                <td className="p-2.5 text-center font-mono text-slate-600 whitespace-nowrap">{rec.fiscalQty} / <strong className="text-slate-900">{rec.physicalQty}</strong></td>
                                                <td className="p-2.5 text-right font-mono font-black text-emerald-700 whitespace-nowrap">+{rec.divergence} {rec.unit}</td>
                                                <td className="p-2.5 text-right font-mono font-bold text-emerald-800 whitespace-nowrap">R$ {(rec.totalValue || 0).toFixed(2)}</td>
                                                <td className="p-2.5 text-center whitespace-nowrap">
                                                  <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-emerald-100 text-emerald-800">
                                                    {rec.status}
                                                  </span>
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                          <tfoot>
                                            <tr className="bg-emerald-50/50 font-bold text-xs border-t border-emerald-200">
                                              <td colSpan={5} className="p-2 text-emerald-900 uppercase text-[10px]">Subtotal Sobras:</td>
                                              <td className="p-2 text-right font-mono text-emerald-700">+{group.totalSobrasQty} vol.</td>
                                              <td className="p-2 text-right font-mono text-emerald-800">R$ {group.totalSobrasVal.toFixed(2)}</td>
                                              <td></td>
                                            </tr>
                                          </tfoot>
                                        </table>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  )}
                </div>
              ) : (
                /* CARDS BY MAP VIEW */
                <div className="grid grid-cols-1 gap-6">
                  {(() => {
                    const discrepantAudits = (audits || []).filter(audit => {
                      if (!audit) return false;
                      const hasProductDiff = (audit.items || []).some(item => {
                        const phys = item.rePhysicalQty !== undefined ? item.rePhysicalQty : item.physicalQty;
                        const fisc = item.fiscalQty ?? 0;
                        const comodato = item.comodatoQty ?? 0;
                        const recolha = item.recolhaQty ?? 0;
                        return (phys + comodato - recolha) !== fisc;
                      });
                      const hasAssetDiff = (audit.assets || []).some(asset => {
                        if (isExemptAsset(asset.assetId, asset.assetName)) return false;

                        const phys = asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty;
                        const fisc = asset.fiscalQty ?? 0;
                        const comodato = asset.comodatoQty ?? 0;
                        const recolha = asset.recolhaQty ?? 0;
                        return (phys + comodato - recolha) !== fisc;
                      });

                      const hasProductSurplus = (audit.items || []).some(i => {
                        const phys = i.rePhysicalQty !== undefined ? i.rePhysicalQty : i.physicalQty;
                        const fisc = i.fiscalQty ?? 0;
                        const comodato = i.comodatoQty ?? 0;
                        const recolha = i.recolhaQty ?? 0;
                        return (phys + comodato - recolha) > fisc;
                      });
                      const hasAssetSurplus = (audit.assets || []).some(a => {
                        if (isExemptAsset(a.assetId, a.assetName)) return false;

                        const phys = a.rePhysicalQty !== undefined ? a.rePhysicalQty : a.physicalQty;
                        const fisc = a.fiscalQty ?? 0;
                        const comodato = a.comodatoQty ?? 0;
                        const recolha = a.recolhaQty ?? 0;
                        return (phys - fisc + comodato - recolha) > 0;
                      });
                      const hasSurplus = hasProductSurplus || hasAssetSurplus;

                      const hasProductDeficit = (audit.items || []).some(i => {
                        const phys = i.rePhysicalQty !== undefined ? i.rePhysicalQty : i.physicalQty;
                        const fisc = i.fiscalQty ?? 0;
                        const comodato = i.comodatoQty ?? 0;
                        const recolha = i.recolhaQty ?? 0;
                        return (phys + comodato - recolha) < fisc;
                      });
                      const hasAssetDeficit = (audit.assets || []).some(a => {
                        if (isExemptAsset(a.assetId, a.assetName)) return false;

                        const phys = a.rePhysicalQty !== undefined ? a.rePhysicalQty : a.physicalQty;
                        const fisc = a.fiscalQty ?? 0;
                        const comodato = a.comodatoQty ?? 0;
                        const recolha = a.recolhaQty ?? 0;
                        return (phys - fisc + comodato - recolha) < 0;
                      });
                      const hasDeficit = hasProductDeficit || hasAssetDeficit;

                      const unresolvedSurplus = hasSurplus && !(
                        audit.surplusFlowStatus === 'ENVIADO' || 
                        audit.surplusFlowStatus === 'BAIXADO' || 
                        audit.surplusActionStatus === 'baixado_direto' ||
                        audit.surplusActionStatus === 'enviado_cliente'
                      );

                      const unresolvedDeficit = hasDeficit && !(
                        audit.deficitActionStatus === 'baixado_direto' ||
                        (vales || []).some(v => v.auditId === audit.id)
                      );

                      if (sobrasViewMode === 'operacional') {
                        if (!unresolvedSurplus && !unresolvedDeficit) return false;
                      } else {
                        if (!hasProductDiff && !hasAssetDiff) return false;
                      }
                      
                      if (subTabDivergencias === 'pa') return hasProductDiff;
                      if (subTabDivergencias === 'ag') return hasAssetDiff;
                      return hasProductDiff || hasAssetDiff;
                    });

                    // Apply filter controls
                    const filteredAudits = discrepantAudits.filter(audit => {
                      if (filterNB.trim()) {
                        const nbQuery = filterNB.trim().toLowerCase();
                        const driverName = getDriverName(audit.driverId, audit.routeMap).toLowerCase();
                        const hasMatched = (audit.clientCodeNB || '').toLowerCase().includes(nbQuery) ||
                          (audit.routeMap || '').toLowerCase().includes(nbQuery) ||
                          (audit.plate || '').toLowerCase().includes(nbQuery) ||
                          driverName.includes(nbQuery);
                        if (!hasMatched) return false;
                      }

                      const rawAuditDate = audit.arrivalDate || audit.routeDate || (audit.startTime ? audit.startTime.split('T')[0] : '') || audit.deliveryDate;
                      const normAuditDate = normalizeToYYYYMMDD(rawAuditDate);
                      const normDeliveryDate = normalizeToYYYYMMDD(audit.deliveryDate);
                      const normFilterDate = filterDate ? normalizeToYYYYMMDD(filterDate) : '';
                      const normFilterStartDate = filterStartDate ? normalizeToYYYYMMDD(filterStartDate) : '';
                      const normFilterEndDate = filterEndDate ? normalizeToYYYYMMDD(filterEndDate) : '';

                      if (normFilterDate) {
                        if (normAuditDate !== normFilterDate && normDeliveryDate !== normFilterDate) return false;
                      }
                      if (normFilterStartDate && (!normAuditDate || normAuditDate < normFilterStartDate)) return false;
                      if (normFilterEndDate && (!normAuditDate || normAuditDate > normFilterEndDate)) return false;

                      if (filterType !== 'all') {
                        const checkItems = subTabDivergencias === 'pa' || subTabDivergencias === 'all';
                        const checkAssets = subTabDivergencias === 'ag' || subTabDivergencias === 'all';

                        const hasSurplus = (checkItems && (audit.items || []).some(i => {
                          const phys = i.rePhysicalQty !== undefined ? i.rePhysicalQty : i.physicalQty;
                          const fisc = i.fiscalQty ?? 0;
                          const comodato = i.comodatoQty ?? 0;
                          const recolha = i.recolhaQty ?? 0;
                          return (phys - fisc + comodato - recolha) > 0;
                        })) || (checkAssets && (audit.assets || []).some(a => {
                          if (isExemptAsset(a.assetId, a.assetName)) return false;
                          const phys = a.rePhysicalQty !== undefined ? a.rePhysicalQty : a.physicalQty;
                          const fisc = a.fiscalQty ?? 0;
                          const comodato = a.comodatoQty ?? 0;
                          const recolha = a.recolhaQty ?? 0;
                          return (phys - fisc + comodato - recolha) > 0;
                        }));

                        const hasDeficit = (checkItems && (audit.items || []).some(i => {
                          const phys = i.rePhysicalQty !== undefined ? i.rePhysicalQty : i.physicalQty;
                          const fisc = i.fiscalQty ?? 0;
                          const comodato = i.comodatoQty ?? 0;
                          const recolha = i.recolhaQty ?? 0;
                          return (phys - fisc + comodato - recolha) < 0;
                        })) || (checkAssets && (audit.assets || []).some(a => {
                          if (isExemptAsset(a.assetId, a.assetName)) return false;
                          const phys = a.rePhysicalQty !== undefined ? a.rePhysicalQty : a.physicalQty;
                          const fisc = a.fiscalQty ?? 0;
                          const comodato = a.comodatoQty ?? 0;
                          const recolha = a.recolhaQty ?? 0;
                          return (phys - fisc + comodato - recolha) < 0;
                        }));

                        if (filterType === 'sobra' && !hasSurplus) return false;
                        if (filterType === 'falta' && !hasDeficit) return false;
                      }

                      return true;
                    });

                    if (filteredAudits.length === 0) {
                      return (
                        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-400 text-xs">
                          {discrepantAudits.length === 0 
                            ? "Nenhum mapa com sobras ou faltas registrado até o momento."
                            : "Nenhum resultado corresponde aos filtros aplicados."}
                        </div>
                      );
                    }

                    filteredAudits.sort((a, b) => {
                      const dateA = a.arrivalDate || '';
                      const dateB = b.arrivalDate || '';
                      if (dateA !== dateB) return dateB.localeCompare(dateA);
                      return (b.routeMap || '').localeCompare(a.routeMap || '', undefined, { numeric: true });
                    });

                    return filteredAudits.map(audit => {
                      const arrivalDateObj = new Date(audit.arrivalDate + 'T00:00:00');
                      const daysElapsed = Math.floor((new Date().getTime() - arrivalDateObj.getTime()) / (1000 * 60 * 60 * 24));
                      const isWithin30Days = daysElapsed <= 30;

                      const surpluses = [
                        ...audit.items.filter(i => {
                          const phys = i.rePhysicalQty !== undefined ? i.rePhysicalQty : i.physicalQty;
                          const fisc = i.fiscalQty ?? 0;
                          const comodato = i.comodatoQty ?? 0;
                          const recolha = i.recolhaQty ?? 0;
                          return (phys - fisc + comodato - recolha) > 0;
                        }).map(i => {
                          const phys = i.rePhysicalQty !== undefined ? i.rePhysicalQty : i.physicalQty;
                          const fisc = i.fiscalQty ?? 0;
                          const comodato = i.comodatoQty ?? 0;
                          const recolha = i.recolhaQty ?? 0;
                          return {
                            code: i.productCode,
                            description: i.productDescription,
                            qty: phys - fisc + comodato - recolha,
                            unit: 'cx',
                            type: 'PA'
                          };
                        }),
                        ...audit.assets.filter(a => {
                          if (isExemptAsset(a.assetId, a.assetName)) return false;
                          const phys = a.rePhysicalQty !== undefined ? a.rePhysicalQty : a.physicalQty;
                          const fisc = a.fiscalQty ?? 0;
                          const comodato = a.comodatoQty ?? 0;
                          const recolha = a.recolhaQty ?? 0;
                          return (phys - fisc + comodato - recolha) > 0;
                        }).map(a => {
                          const phys = a.rePhysicalQty !== undefined ? a.rePhysicalQty : a.physicalQty;
                          const fisc = a.fiscalQty ?? 0;
                          const comodato = a.comodatoQty ?? 0;
                          const recolha = a.recolhaQty ?? 0;
                          const code = getAssetCode(a.assetId, a.assetName);
                          return {
                            code,
                            description: a.assetName || getAssetCanonicalName(code),
                            qty: phys - fisc + comodato - recolha,
                            unit: 'un',
                            type: 'AG'
                          };
                        })
                      ].filter(s => {
                        if (filterType === 'falta') return false;
                        if (subTabDivergencias === 'pa') return s.type === 'PA';
                        if (subTabDivergencias === 'ag') return s.type === 'AG';
                        return true;
                      });

                      const deficits = [
                        ...audit.items.filter(i => {
                          const phys = i.rePhysicalQty !== undefined ? i.rePhysicalQty : i.physicalQty;
                          const fisc = i.fiscalQty ?? 0;
                          const comodato = i.comodatoQty ?? 0;
                          const recolha = i.recolhaQty ?? 0;
                          return (phys - fisc + comodato - recolha) < 0;
                        }).map(i => {
                          const phys = i.rePhysicalQty !== undefined ? i.rePhysicalQty : i.physicalQty;
                          const fisc = i.fiscalQty ?? 0;
                          const comodato = i.comodatoQty ?? 0;
                          const recolha = i.recolhaQty ?? 0;
                          return {
                            code: i.productCode,
                            description: i.productDescription,
                            qty: Math.abs(phys - fisc + comodato - recolha),
                            unit: 'cx',
                            type: 'PA'
                          };
                        }),
                        ...audit.assets.filter(a => {
                          if (isExemptAsset(a.assetId, a.assetName)) return false;
                          const phys = a.rePhysicalQty !== undefined ? a.rePhysicalQty : a.physicalQty;
                          const fisc = a.fiscalQty ?? 0;
                          const comodato = a.comodatoQty ?? 0;
                          const recolha = a.recolhaQty ?? 0;
                          return (phys - fisc + comodato - recolha) < 0;
                        }).map(a => {
                          const phys = a.rePhysicalQty !== undefined ? a.rePhysicalQty : a.physicalQty;
                          const fisc = a.fiscalQty ?? 0;
                          const comodato = a.comodatoQty ?? 0;
                          const recolha = a.recolhaQty ?? 0;
                          const code = getAssetCode(a.assetId, a.assetName);
                          return {
                            code,
                            description: a.assetName || getAssetCanonicalName(code),
                            qty: Math.abs(phys - fisc + comodato - recolha),
                            unit: 'un',
                            type: 'AG'
                          };
                        })
                      ].filter(d => {
                        if (filterType === 'sobra') return false;
                        if (subTabDivergencias === 'pa') return d.type === 'PA';
                        if (subTabDivergencias === 'ag') return d.type === 'AG';
                        return true;
                      });

                      if (surpluses.length === 0 && deficits.length === 0) return null;

                      const currentObsType = cardObsTypes[audit.id] || (surpluses.length > 0 && deficits.length > 0 ? 'todos' : surpluses.length > 0 ? 'sobra' : deficits.length > 0 ? 'falta' : 'todos');

                      return (
                        <div key={audit.id} className="bg-white rounded-xl border border-slate-200 shadow-xs p-6 space-y-4 hover:border-slate-300 transition">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                            <div>
                              <div className="flex items-center space-x-2">
                                <span className="font-sans font-black text-sm text-slate-900 bg-slate-100 px-2 py-0.5 rounded font-mono">Mapa {audit.routeMap}</span>
                                <span className="font-mono text-xs text-slate-500">{audit.plate}</span>
                                <span className="text-xxs text-slate-400 font-mono">Data: {new Date(audit.arrivalDate + 'T00:00:00').toLocaleDateString('pt-BR')}</span>
                              </div>
                              <div className="text-xxs text-slate-500 mt-1">
                                Motorista: <strong className="text-slate-800">{getDriverName(audit.driverId, audit.routeMap)}</strong>
                              </div>
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                              {audit.surplusFlowStatus === 'ENVIADO' ? (
                                <span className="text-[10px] bg-emerald-600 text-white font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                                  ENVIADO
                                </span>
                              ) : isWithin30Days ? (
                                <span className="text-[10px] bg-emerald-100 text-emerald-800 font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                                  ENVIO NO PRAZO
                                </span>
                              ) : (
                                <span className="text-[10px] bg-red-100 text-red-800 font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                                  FORA DO PRAZO ({daysElapsed} dias)
                                </span>
                              )}

                              {audit.surplusFlowStatus === 'ENCAMINHADO' && !audit.gestorAlignedDeliveryDate && (
                                <span className="text-[10px] bg-amber-100 text-amber-900 font-black px-2.5 py-0.5 rounded-full animate-pulse uppercase tracking-wider">
                                  AGUARDANDO GESTOR
                                </span>
                              )}
                              {audit.gestorAlignedDeliveryDate && audit.surplusFlowStatus !== 'ENVIADO' && (
                                <span className="text-[10px] bg-blue-100 text-blue-900 font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                                  DATA ALINHADA PELO GESTOR
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Surpluses & Deficits Lists */}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {/* Sobras */}
                            <div className="bg-amber-50/30 border border-amber-100 rounded-xl p-4 space-y-2">
                              <h4 className="text-xs font-black text-amber-900 uppercase flex items-center space-x-1.5">
                                <span className="h-1.5 w-1.5 bg-amber-500 rounded-full" />
                                <span>Sobra Detectada</span>
                              </h4>
                              {surpluses.length === 0 ? (
                                <p className="text-slate-400 italic text-[11px]">Nenhuma sobra identificada.</p>
                              ) : (
                                <div className="space-y-1">
                                  {surpluses.map((s, idx) => (
                                    <div key={idx} className="flex justify-between items-center text-xs text-amber-950 font-medium">
                                      <div className="flex items-center space-x-1.5">
                                        <span className="text-[9px] bg-amber-200 text-amber-900 font-black px-1 rounded font-mono">{s.type}</span>
                                        <span>
                                          {s.code && <span className="font-mono text-amber-900 font-bold mr-1">[{s.code}]</span>}
                                          {s.description}
                                        </span>
                                      </div>
                                      <span className="font-mono font-bold">+{s.qty} {s.unit}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                              {audit.reconciliationNotes && (
                                <div className="mt-2.5 p-2 bg-amber-100/40 border border-amber-200 rounded-lg text-xxs text-amber-950">
                                  <div className="flex items-center space-x-1.5 mb-1.5 border-b border-amber-200/50 pb-1">
                                    {surpluses.length > 0 && deficits.length > 0 ? (
                                      <>
                                        <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                                        <span className="font-bold uppercase tracking-wider font-sans text-[9px] text-indigo-900">
                                          Observação de Ambas Ocorrências (Todos)
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <ArrowUpCircle className="h-3.5 w-3.5 text-amber-600" />
                                        <span className="font-bold uppercase tracking-wider font-sans text-[9px] text-amber-900">
                                          Observação de Sobras
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  <p className="font-medium whitespace-pre-wrap">{audit.reconciliationNotes}</p>
                                </div>
                              )}
                            </div>

                            {/* Faltas */}
                            <div className="bg-red-50/20 border border-red-100 rounded-xl p-4 space-y-2">
                              <h4 className="text-xs font-black text-red-950 uppercase flex items-center space-x-1.5">
                                <span className="h-1.5 w-1.5 bg-red-500 rounded-full" />
                                <span>Falta Detectada</span>
                              </h4>
                              {deficits.length === 0 ? (
                                <p className="text-slate-400 italic text-[11px]">Nenhuma falta identificada.</p>
                              ) : (
                                <div className="space-y-1">
                                  {deficits.map((d, idx) => (
                                    <div key={idx} className="flex justify-between items-center text-xs text-red-950 font-medium">
                                      <div className="flex items-center space-x-1.5">
                                        <span className="text-[9px] bg-red-200 text-red-900 font-black px-1 rounded font-mono">{d.type}</span>
                                        <span>
                                          {d.code && <span className="font-mono text-red-900 font-bold mr-1">[{d.code}]</span>}
                                          {d.description}
                                        </span>
                                      </div>
                                      <span className="font-mono font-bold">-{d.qty} {d.unit}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                              {audit.reconciliationNotes && (
                                <div className="mt-2.5 p-2 bg-red-100/30 border border-red-200 rounded-lg text-xxs text-red-950">
                                  <div className="flex items-center space-x-1.5 mb-1.5 border-b border-red-200/40 pb-1">
                                    {surpluses.length > 0 && deficits.length > 0 ? (
                                      <>
                                        <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                                        <span className="font-bold uppercase tracking-wider font-sans text-[9px] text-indigo-900">
                                          Observação de Ambas Ocorrências (Todos)
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <ArrowDownCircle className="h-3.5 w-3.5 text-red-600" />
                                        <span className="font-bold uppercase tracking-wider font-sans text-[9px] text-red-900">
                                          Observação de Faltas
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  <p className="font-medium whitespace-pre-wrap">{audit.reconciliationNotes}</p>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Action Forms */}
                          <div className="bg-slate-50 rounded-xl p-4 border border-slate-150 space-y-3">
                            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block font-mono">
                              Fluxo de Roteamento e Registro Operacional
                            </span>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1 font-sans">NB (Código Cliente)</label>
                                <input
                                  type="text"
                                  placeholder="NB do Cliente..."
                                  disabled={currentUser.role !== 'monitoramento' && currentUser.role !== 'gestor'}
                                  defaultValue={audit.clientCodeNB || ''}
                                  id={`nb_input_${audit.id}`}
                                  className="w-full text-xs p-2 bg-white border border-slate-200 rounded-lg disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none font-mono"
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1 font-sans">Data de Entrega</label>
                                <input
                                  type="date"
                                  disabled={currentUser.role !== 'monitoramento' && currentUser.role !== 'gestor'}
                                  defaultValue={audit.deliveryDate || ''}
                                  id={`date_input_${audit.id}`}
                                  className="w-full text-xs p-2 bg-white border border-slate-200 rounded-lg disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none"
                                />
                              </div>

                              <div className="flex gap-2">
                                {(currentUser.role === 'monitoramento' || currentUser.role === 'gestor') && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nbVal = (document.getElementById(`nb_input_${audit.id}`) as HTMLInputElement)?.value || '';
                                        const dateVal = (document.getElementById(`date_input_${audit.id}`) as HTMLInputElement)?.value || '';
                                        if (!nbVal || !dateVal) {
                                          alert('Por favor, informe o código NB do cliente e a data de entrega.');
                                          return;
                                        }
                                        const isGestor = currentUser.role === 'gestor';
                                        const commentVal = (document.getElementById(`action_comment_${audit.id}`) as HTMLTextAreaElement)?.value || '';
                                        const updated = audits.map(a => {
                                          if (a.id === audit.id) {
                                            return {
                                              ...a,
                                              clientCodeNB: nbVal,
                                              deliveryDate: dateVal,
                                              surplusFlowStatus: 'ENCAMINHADO' as const,
                                              gestorAlignedDeliveryDate: isGestor ? true : false,
                                              reconciliationNotes: commentVal || a.reconciliationNotes,
                                              history: [
                                                ...a.history,
                                                {
                                                  timestamp: new Date().toISOString(),
                                                  action: isGestor ? 'Sobra Alinhada e Registrada pelo Gestor' : 'Previsão de Entrega da Sobra Informada',
                                                  user: currentUser.name,
                                                  details: isGestor 
                                                    ? `NB: ${nbVal} | Data de Entrega: ${dateVal}. Alinhamento automático efetuado pelo Gestor.`
                                                    : `NB: ${nbVal} | Data de Entrega: ${dateVal}. Encaminhado ao gestor para alinhamento.`
                                                }
                                              ]
                                            };
                                          }
                                          return a;
                                        });
                                        onSaveAudits(updated);
                                        if (isGestor) {
                                          alert('Dados salvos e data de entrega alinhada pelo Gestor!');
                                        } else {
                                          alert('Dados salvos! Uma notificação foi enviada ao gestor para alinhamento da data.');
                                        }
                                      }}
                                      className="flex-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs py-2 px-3 rounded-lg transition cursor-pointer shadow-xs text-center font-sans"
                                    >
                                      {currentUser.role === 'gestor' ? 'Salvar e Alinhar' : 'Salvar e Encaminhar'}
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        const commentVal = (document.getElementById(`action_comment_${audit.id}`) as HTMLTextAreaElement)?.value || '';
                                        requestConfirm(
                                          '❓ Confirmar Baixa Direta',
                                          'Tem certeza que deseja realizar a Baixa Direta desta ocorrência (sobra/falta)?\n\nEsta ação arquiva a ocorrência diretamente sem exigir mais alinhamentos ou vales financeiros.',
                                          () => {
                                            const updated = audits.map(a => {
                                              if (a.id === audit.id) {
                                                const isSobra = surpluses.length > 0;
                                                return {
                                                  ...a,
                                                  surplusFlowStatus: 'BAIXADO' as const,
                                                  surplusActionStatus: 'baixado_direto' as const,
                                                  deficitActionStatus: 'baixado_direto' as const,
                                                  reconciliationNotes: commentVal || a.reconciliationNotes,
                                                  correctiveActionNotes: commentVal 
                                                    ? `Baixa direta efetuada com observações: ${commentVal}`
                                                    : (isSobra 
                                                        ? 'Baixa direta efetuada pelo painel operacional (sobra).'
                                                        : 'Baixa direta efetuada pelo painel operacional (falta).'),
                                                  history: [
                                                    ...a.history,
                                                    {
                                                      timestamp: new Date().toISOString(),
                                                      action: isSobra ? 'Baixa Direta de Sobras Realizada' : 'Baixa Direta de Faltas Realizada',
                                                      user: currentUser.name,
                                                      details: commentVal 
                                                        ? `Baixa direta efetuada pelo Gestor/Monitoramento. Observação: ${commentVal}`
                                                        : (isSobra 
                                                            ? 'Baixa direta efetuada pelo Gestor/Monitoramento no painel operacional (Sobra).'
                                                            : 'Baixa direta efetuada pelo Gestor/Monitoramento no painel operacional (Falta).')
                                                    }
                                                  ]
                                                };
                                              }
                                              return a;
                                            });
                                            onSaveAudits(updated);
                                            alert('Baixa direta realizada com sucesso!');
                                          }
                                        );
                                      }}
                                      className="flex-1 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs py-2 px-3 rounded-lg transition cursor-pointer shadow-xs text-center flex items-center justify-center space-x-1.5 font-sans"
                                    >
                                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                                      <span>Baixa Direta</span>
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              )}
            </div>
          )}

          {/* Section: Gestão de Vales (Vales View) */}
          {activeTab === 'vales_view' && (
            <div className="space-y-6 animate-fade-in" id="tab_vales_view">
              {/* TOP HEADER & ACTION BANNER */}
              <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                <div className="flex flex-col lg:flex-row justify-between lg:items-center gap-4 border-b border-slate-100 pb-4">
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2 text-slate-900">
                      <FileText className="h-6 w-6 text-red-600 animate-pulse" />
                      <h2 className="font-sans font-black text-xl uppercase tracking-tight text-slate-900">
                        Controle & Emissão de Vales de Desvio
                      </h2>
                    </div>
                    <p className="text-xs text-slate-500">
                      Registro, auditoria contábil, rateio entre colaboradores e emissão de termos de responsabilidade com demonstrativo completo de P.A. e A.G.
                    </p>
                  </div>

                  {/* PROMINENT TOP PDF BUTTONS (SEPARATED PA, AG AND GENERAL CONSOLIDATED) */}
                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <button
                      type="button"
                      onClick={() => exportValesSummaryPDF(filteredVales, 'TODOS')}
                      className="bg-red-700 hover:bg-red-800 active:bg-red-900 text-white font-black text-xs sm:text-sm px-3.5 py-2 rounded-xl transition shadow-md hover:shadow-lg flex items-center gap-2 cursor-pointer border border-red-800"
                      title="Exportar Relatório Analítico Consolidado de Vales em PDF com demonstrativo completo de P.A. e A.G."
                    >
                      <FileText className="h-4 w-4" />
                      <span>Relatório Geral (P.A. & A.G.)</span>
                      <span className="bg-red-900/80 text-white text-[10px] font-mono font-bold px-2 py-0.5 rounded-full">
                        {filteredVales.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => exportValesSummaryPDF(filteredVales, 'PA')}
                      className="bg-blue-700 hover:bg-blue-800 active:bg-blue-900 text-white font-black text-xs sm:text-sm px-3.5 py-2 rounded-xl transition shadow-md hover:shadow-lg flex items-center gap-2 cursor-pointer border border-blue-800"
                      title="Exportar Relatório Exclusivo de Faltas de Produtos Acabados (P.A. - Bebidas) em PDF"
                    >
                      <FileText className="h-4 w-4" />
                      <span>Relatório Só P.A.</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => exportValesSummaryPDF(filteredVales, 'AG')}
                      className="bg-purple-700 hover:bg-purple-800 active:bg-purple-900 text-white font-black text-xs sm:text-sm px-3.5 py-2 rounded-xl transition shadow-md hover:shadow-lg flex items-center gap-2 cursor-pointer border border-purple-800"
                      title="Exportar Relatório Exclusivo de Faltas de Ativos de Giro (A.G. - Vasilhames/Caixas) em PDF"
                    >
                      <FileText className="h-4 w-4" />
                      <span>Relatório Só A.G.</span>
                    </button>
                  </div>
                </div>

                {/* DATE FILTER CONTROLS & SHORTCUTS */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/90 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/70 pb-2">
                    <div className="flex items-center space-x-2 text-slate-800">
                      <Calendar className="h-4 w-4 text-amber-500" />
                      <span className="font-sans font-bold text-xs uppercase tracking-wide">
                        Filtro de Datas dos Vales (Dia Específico ou Período)
                      </span>
                    </div>

                    {(valesFilterDate || valesFilterStartDate || valesFilterEndDate) && (
                      <button
                        type="button"
                        onClick={() => {
                          setValesFilterDate('');
                          setValesFilterStartDate('');
                          setValesFilterEndDate('');
                        }}
                        className="text-[10px] font-bold text-red-600 hover:text-red-800 bg-red-50 hover:bg-red-100 px-2 py-0.5 rounded border border-red-200 transition cursor-pointer flex items-center space-x-1"
                      >
                        <X className="h-3 w-3" />
                        <span>Limpar Filtro de Datas</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    {/* Single Unified Calendar Picker */}
                    <div className="md:col-span-10 space-y-1">
                      <UnifiedCalendarPicker
                        label="Filtro Calendariado dos Vales (Dia Único com 2 cliques ou Período entre Datas)"
                        startDate={valesFilterStartDate || valesFilterDate}
                        endDate={valesFilterEndDate || valesFilterDate}
                        onChange={(start, end) => {
                          if (start === end) {
                            setValesFilterDate(start);
                            setValesFilterStartDate('');
                            setValesFilterEndDate('');
                          } else {
                            setValesFilterDate('');
                            setValesFilterStartDate(start);
                            setValesFilterEndDate(end);
                          }
                        }}
                        variant="amber"
                      />
                    </div>

                    {/* Clear Button */}
                    <div className="md:col-span-2 flex flex-col justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setValesFilterDate('');
                          setValesFilterStartDate('');
                          setValesFilterEndDate('');
                          setValeSearchTerm('');
                          setValeFilterCategory('todos');
                        }}
                        disabled={!valesFilterDate && !valesFilterStartDate && !valesFilterEndDate && !valeSearchTerm && valeFilterCategory === 'todos'}
                        className="w-full py-2 bg-slate-200 hover:bg-slate-300 disabled:opacity-40 text-slate-800 text-[10px] font-black uppercase rounded-lg transition cursor-pointer text-center"
                      >
                        Limpar Tudo
                      </button>
                    </div>
                  </div>

                  {/* Quick Preset Buttons */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/60 text-xs">
                    <span className="text-[10px] font-extrabold text-slate-500 uppercase font-sans flex items-center space-x-1 mr-1">
                      <Calendar className="h-3 w-3 text-amber-500" />
                      <span>Atalhos Rápidos:</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const today = getTodayYYYYMMDD();
                        setValesFilterDate(today);
                        setValesFilterStartDate('');
                        setValesFilterEndDate('');
                      }}
                      className={`px-2.5 py-1 rounded-md text-[10px] font-extrabold transition cursor-pointer border ${
                        valesFilterDate === getTodayYYYYMMDD()
                          ? 'bg-amber-500 text-slate-950 border-amber-600 shadow-2xs'
                          : 'bg-white hover:bg-amber-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      📅 Hoje
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const yesterday = getLastNDaysYYYYMMDD(1);
                        setValesFilterDate(yesterday);
                        setValesFilterStartDate('');
                        setValesFilterEndDate('');
                      }}
                      className={`px-2.5 py-1 rounded-md text-[10px] font-extrabold transition cursor-pointer border ${
                        valesFilterDate === getLastNDaysYYYYMMDD(1)
                          ? 'bg-amber-500 text-slate-950 border-amber-600 shadow-2xs'
                          : 'bg-white hover:bg-amber-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      🗓️ Ontem
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setValesFilterStartDate(getLastNDaysYYYYMMDD(7));
                        setValesFilterEndDate(getTodayYYYYMMDD());
                        setValesFilterDate('');
                      }}
                      className={`px-2.5 py-1 rounded-md text-[10px] font-extrabold transition cursor-pointer border ${
                        valesFilterStartDate === getLastNDaysYYYYMMDD(7) && valesFilterEndDate === getTodayYYYYMMDD()
                          ? 'bg-amber-500 text-slate-950 border-amber-600 shadow-2xs'
                          : 'bg-white hover:bg-amber-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      🗓️ Últimos 7 Dias
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setValesFilterStartDate(getMonthStartYYYYMMDD());
                        setValesFilterEndDate(getTodayYYYYMMDD());
                        setValesFilterDate('');
                      }}
                      className={`px-2.5 py-1 rounded-md text-[10px] font-extrabold transition cursor-pointer border ${
                        valesFilterStartDate === getMonthStartYYYYMMDD() && valesFilterEndDate === getTodayYYYYMMDD()
                          ? 'bg-amber-500 text-slate-950 border-amber-600 shadow-2xs'
                          : 'bg-white hover:bg-amber-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      📊 Este Mês
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setValesFilterDate('');
                        setValesFilterStartDate('');
                        setValesFilterEndDate('');
                      }}
                      className={`px-2.5 py-1 rounded-md text-[10px] font-extrabold transition cursor-pointer border ${
                        !valesFilterDate && !valesFilterStartDate && !valesFilterEndDate
                          ? 'bg-slate-800 text-white border-slate-900 shadow-2xs'
                          : 'bg-white hover:bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      🌐 Todas as Datas
                    </button>
                  </div>
                </div>

                {/* METRICS SUMMARY STRIP */}
                {(() => {
                  let totalValesValue = 0;
                  let totalPaCost = 0;
                  let totalAgCost = 0;
                  let pendentes = 0;
                  let assinados = 0;
                  let compensados = 0;

                  filteredVales.forEach(v => {
                    const shortages = getValeAuditShortages(v);
                    totalValesValue += Number(v.valor) || 0;
                    totalPaCost += shortages.paTotalCost;
                    totalAgCost += shortages.agTotalCost;
                    if (v.status === 'PENDENTE_ASSINATURA') pendentes++;
                    else if (v.status === 'ASSINADO') assinados++;
                    else if (v.status === 'COMPENSADO') compensados++;
                  });

                  return (
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 pt-1">
                      <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                        <span className="text-[9px] font-bold uppercase text-slate-500 block">Vales Selecionados</span>
                        <span className="text-base font-black font-mono text-slate-900">{filteredVales.length}</span>
                        <span className="text-[9px] text-slate-400 block font-medium">de {vales.length} vales totais</span>
                      </div>
                      <div className="bg-red-50/70 p-2.5 rounded-xl border border-red-200">
                        <span className="text-[9px] font-bold uppercase text-red-800 block">Valor Total a Descontar</span>
                        <span className="text-base font-black font-mono text-red-700">R$ {totalValesValue.toFixed(2)}</span>
                        <span className="text-[9px] text-red-600 block font-medium">Soma total dos vales</span>
                      </div>
                      <div className="bg-blue-50/70 p-2.5 rounded-xl border border-blue-200">
                        <span className="text-[9px] font-bold uppercase text-blue-800 block">Faltas P.A. (Subtotal)</span>
                        <span className="text-base font-black font-mono text-blue-700">R$ {totalPaCost.toFixed(2)}</span>
                        <span className="text-[9px] text-blue-600 block font-medium">Produtos acabados</span>
                      </div>
                      <div className="bg-purple-50/70 p-2.5 rounded-xl border border-purple-200">
                        <span className="text-[9px] font-bold uppercase text-purple-800 block">Faltas A.G. (Subtotal)</span>
                        <span className="text-base font-black font-mono text-purple-700">R$ {totalAgCost.toFixed(2)}</span>
                        <span className="text-[9px] text-purple-600 block font-medium">Vasilhames / caixas</span>
                      </div>
                      <div className="bg-amber-50/70 p-2.5 rounded-xl border border-amber-200">
                        <span className="text-[9px] font-bold uppercase text-amber-800 block">Pendentes de Assinatura</span>
                        <span className="text-base font-black font-mono text-amber-700">{pendentes}</span>
                        <span className="text-[9px] text-amber-600 block font-medium">Aguardando colab.</span>
                      </div>
                      <div className="bg-emerald-50/70 p-2.5 rounded-xl border border-emerald-200">
                        <span className="text-[9px] font-bold uppercase text-emerald-800 block">Assinados / Compensados</span>
                        <span className="text-base font-black font-mono text-emerald-700">{assinados + compensados}</span>
                        <span className="text-[9px] text-emerald-600 block font-medium">{assinados} assin. / {compensados} comp.</span>
                      </div>
                    </div>
                  );
                })()}

              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 w-full min-w-0">
                {/* Form to Issue Vale (Left) */}
                <div className="lg:col-span-5 xl:col-span-4 bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xs h-fit min-w-0">
                  <h3 className="font-sans font-bold text-sm text-slate-900 border-b border-slate-100 pb-2 flex items-center space-x-1.5 font-bold">
                    <Plus className="h-4 w-4 text-amber-500" />
                    <span>Emitir Novo Vale de Desconto</span>
                  </h3>

                  <div className="space-y-3">
                    {/* Seleção ou Inserção Manual de Mapa com Falta */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="block text-[10px] font-bold text-slate-500 uppercase font-sans">
                          Mapa / Rota Relacionado
                        </label>
                        <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[10px]">
                          <button
                            type="button"
                            onClick={() => setValeMapMode('lista')}
                            className={`px-2 py-0.5 font-bold rounded-md transition ${
                              valeMapMode === 'lista'
                                ? 'bg-white text-amber-700 shadow-xs'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            📋 Lista de Faltas ({mapsWithShortagesList.filter(m => !m.alreadyHasVale).length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setValeMapMode('manual')}
                            className={`px-2 py-0.5 font-bold rounded-md transition ${
                              valeMapMode === 'manual'
                                ? 'bg-white text-blue-700 shadow-xs'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            ✍️ Inserir Manual
                          </button>
                        </div>
                      </div>

                      {valeMapMode === 'lista' ? (
                        <div className="space-y-1">
                          <select
                            value={valeRouteMap}
                            onChange={(e) => {
                              const selectedMap = e.target.value;
                              setValeRouteMap(selectedMap);
                              if (!selectedMap) {
                                setValeColaboradorId('');
                                setValeValeValor('');
                                setValeDescricao('');
                                setValeAssociatedInfo(null);
                                return;
                              }
                              inspectAndAssociateMap(selectedMap, true);
                            }}
                            className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 transition font-mono"
                          >
                            <option value="">Selecione um mapa com divergência de falta...</option>
                            {mapsWithShortagesList.length === 0 && (
                              <option value="" disabled>Nenhum mapa com faltas registrado no momento</option>
                            )}
                            {mapsWithShortagesList.filter(m => !m.alreadyHasVale).length > 0 && (
                              <optgroup label={`Mapas com Faltas Pendentes de Vale (${mapsWithShortagesList.filter(m => !m.alreadyHasVale).length})`}>
                                {mapsWithShortagesList.filter(m => !m.alreadyHasVale).map(m => (
                                  <option key={`pend_${m.routeMap}`} value={m.routeMap}>
                                    Mapa {m.routeMap} • {m.driverName} • Placa {m.plate} • R$ {m.totalShortageValue.toFixed(2)} ({m.missingCount} divergência{m.missingCount > 1 ? 's' : ''})
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            {mapsWithShortagesList.filter(m => m.alreadyHasVale).length > 0 && (
                              <optgroup label={`Mapas com Vale Já Emitido (${mapsWithShortagesList.filter(m => m.alreadyHasVale).length})`}>
                                {mapsWithShortagesList.filter(m => m.alreadyHasVale).map(m => (
                                  <option key={`emit_${m.routeMap}`} value={m.routeMap}>
                                    [JÁ EMITIDO] Mapa {m.routeMap} • {m.driverName} • R$ {m.totalShortageValue.toFixed(2)}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </select>
                          <p className="text-[10px] text-slate-400">
                            A lista carrega automaticamente todos os mapas com faltas registradas nas conferências físicas.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={valeRouteMap}
                              onChange={(e) => {
                                const val = e.target.value;
                                setValeRouteMap(val);
                                inspectAndAssociateMap(val, true);
                              }}
                              placeholder="Digite o número do mapa (ex: 108, 1029, ROTA-04)..."
                              className="flex-1 text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 transition font-mono uppercase font-bold"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!valeRouteMap.trim()) {
                                  alert('Informe o número ou código do mapa para buscar.');
                                  return;
                                }
                                inspectAndAssociateMap(valeRouteMap, true);
                              }}
                              className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg transition shadow-xs flex items-center gap-1 shrink-0"
                            >
                              <Search className="h-3.5 w-3.5" />
                              <span>Buscar Falta</span>
                            </button>
                          </div>
                          <p className="text-[10px] text-slate-400">
                            O colaborador pode colocar o mapa manualmente. O sistema identifica e associa a falta automaticamente caso exista histórico no sistema.
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Card de Associação Automática da Falta do Mapa */}
                    {valeAssociatedInfo && (
                      <div className={`p-3 rounded-xl border text-xs transition-all ${
                        valeAssociatedInfo.hasShortage
                          ? 'bg-amber-50/70 border-amber-300 text-amber-950 shadow-xs'
                          : valeAssociatedInfo.found
                            ? 'bg-blue-50/70 border-blue-200 text-blue-950'
                            : 'bg-slate-50 border-slate-200 text-slate-800'
                      }`}>
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-black/5">
                          <div className="flex items-center gap-1.5">
                            {valeAssociatedInfo.hasShortage ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                            ) : valeAssociatedInfo.found ? (
                              <Info className="h-4 w-4 text-blue-600 shrink-0" />
                            ) : (
                              <AlertCircle className="h-4 w-4 text-slate-400 shrink-0" />
                            )}
                            <span className="font-bold text-[11px] uppercase tracking-wide">
                              {valeAssociatedInfo.hasShortage
                                ? `✓ Falta Associada Automaticamente: Mapa ${valeAssociatedInfo.map}`
                                : valeAssociatedInfo.found
                                  ? `Mapa ${valeAssociatedInfo.map} Localizado (Sem Faltas)`
                                  : `Mapa ${valeAssociatedInfo.map} Inserido Manualmente`}
                            </span>
                          </div>

                          {valeAssociatedInfo.alreadyHasVale && (
                            <span className="bg-red-100 text-red-800 text-[9px] font-black px-1.5 py-0.5 rounded border border-red-200">
                              Vale já emitido
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2 mt-2 font-mono text-[10px]">
                          <div>
                            <span className="text-slate-500 font-sans block text-[9px] uppercase font-bold">Motorista Vinculado</span>
                            <span className="font-bold truncate block">{valeAssociatedInfo.driverName || 'Não identificado'}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 font-sans block text-[9px] uppercase font-bold">Placa do Veículo</span>
                            <span className="font-bold truncate block">{valeAssociatedInfo.plate || '---'}</span>
                          </div>
                          {valeAssociatedInfo.hasShortage && (
                            <div className="col-span-2 bg-white/90 p-2.5 rounded-lg border border-amber-200/80 mt-1 space-y-2">
                              <div className="flex items-center justify-between border-b border-amber-100 pb-1">
                                <span className="font-sans text-[10px] uppercase font-bold text-amber-900">
                                  Resumo Geral de Faltas ({valeAssociatedInfo.items?.length || 0} desvios)
                                </span>
                                <span className="font-mono font-black text-xs text-red-600">
                                  Total: R$ {valeAssociatedInfo.totalValue?.toFixed(2)}
                                </span>
                              </div>

                              {/* Faltas de Produtos Acabados (P.A.) */}
                              {valeAssociatedInfo.paItems && valeAssociatedInfo.paItems.length > 0 && (
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[9px] font-bold uppercase text-blue-900 bg-blue-50/80 px-1.5 py-0.5 rounded border border-blue-200">
                                    <span>📦 Produtos Acabados (P.A.)</span>
                                    <span>Subtotal: R$ {(valeAssociatedInfo.paTotal || 0).toFixed(2)}</span>
                                  </div>
                                  <div className="space-y-0.5 max-h-20 overflow-y-auto pr-1">
                                    {valeAssociatedInfo.paItems.map((it, idx) => (
                                      <div key={idx} className="flex justify-between items-center text-[9.5px] text-slate-700 bg-blue-50/30 px-1.5 py-0.5 rounded">
                                        <span className="truncate max-w-[200px] font-medium">{it.qty}cx {it.name}</span>
                                        <span className="font-bold shrink-0 text-slate-900 font-mono">R$ {it.totalCost.toFixed(2)}</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* Faltas de Ativos de Giro (A.G.) */}
                              {valeAssociatedInfo.agItems && valeAssociatedInfo.agItems.length > 0 && (
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[9px] font-bold uppercase text-purple-900 bg-purple-50/80 px-1.5 py-0.5 rounded border border-purple-200">
                                    <span>🔄 Ativos de Giro / Vasilhames (A.G.)</span>
                                    <span>Subtotal: R$ {(valeAssociatedInfo.agTotal || 0).toFixed(2)}</span>
                                  </div>
                                  <div className="space-y-0.5 max-h-20 overflow-y-auto pr-1">
                                    {valeAssociatedInfo.agItems.map((it, idx) => (
                                      <div key={idx} className="flex justify-between items-center text-[9.5px] text-slate-700 bg-purple-50/30 px-1.5 py-0.5 rounded">
                                        <span className="truncate max-w-[200px] font-medium">{it.qty}x {it.name}</span>
                                        <span className="font-bold shrink-0 text-slate-900 font-mono">R$ {it.totalCost.toFixed(2)}</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {valeAssociatedInfo.hasShortage && (
                          <button
                            type="button"
                            onClick={() => {
                              if (valeAssociatedInfo.driverId) setValeColaboradorId(valeAssociatedInfo.driverId);
                              if (valeAssociatedInfo.totalValue) setValeValeValor(valeAssociatedInfo.totalValue.toFixed(2));
                              if (valeAssociatedInfo.description) setValeDescricao(valeAssociatedInfo.description);
                            }}
                            className="mt-2 w-full text-center py-1 bg-amber-600/10 hover:bg-amber-600/20 text-amber-900 rounded font-bold text-[10px] border border-amber-300 transition cursor-pointer"
                          >
                            ↻ Reaplicar Valores e Descrição da Falta no Formulário
                          </button>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold text-slate-500 uppercase font-sans">Valor do Desconto (R$) *</label>
                        <div className="relative">
                          <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">R$</span>
                          <input
                            type="number"
                            step="0.01"
                            placeholder="0,00"
                            value={valeValeValor}
                            onChange={(e) => handleEmissionValorChange(e.target.value)}
                            className="w-full text-xs pl-8 pr-2 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 transition font-mono font-bold text-slate-900"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold text-slate-500 uppercase font-sans">Qtd. Volumes / Itens</label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          placeholder="Ex: 3"
                          value={valeQuantidade}
                          onChange={(e) => setValeQuantidade(e.target.value)}
                          className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 transition font-mono"
                        />
                      </div>
                    </div>

                    {/* Seção: Equipe Envolvida no Desvio & Rateio Automático */}
                    <div className="space-y-2.5 pt-2.5 border-t border-slate-200">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                        <div>
                          <label className="text-[10px] font-bold text-slate-800 uppercase font-sans flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5 text-amber-600" />
                            <span>Quantidade de Colaboradores Envolvidos:</span>
                          </label>
                          <p className="text-[9px] text-slate-500">
                            Quantas pessoas compartilham o desvio. Os campos e o rateio do valor abrem automaticamente.
                          </p>
                        </div>

                        {/* Botoes rápidos de quantidade */}
                        <div className="flex items-center gap-1 flex-wrap">
                          {[1, 2, 3, 4, 5, 6].map((num) => {
                            const isSelected = valeQuantidadeColaboradores === num;
                            return (
                              <button
                                key={num}
                                type="button"
                                onClick={() => handleSetEmissionNumColaboradores(num)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-0.5 ${
                                  isSelected
                                    ? 'bg-amber-600 text-white shadow-xs ring-2 ring-amber-400 font-black'
                                    : 'bg-slate-100 border border-slate-300 text-slate-700 hover:bg-slate-200'
                                }`}
                              >
                                <span>{num} {num === 1 ? 'Pessoa' : 'Pessoas'}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Banner Informativo de Rateio do Valor em Tempo Real */}
                      {Number(valeValeValor) > 0 && (() => {
                        const totalVal = Number(valeValeValor);
                        const shares = calculateRateioShares(totalVal, valeQuantidadeColaboradores);
                        const percent = (100 / valeQuantidadeColaboradores).toFixed(1);
                        return (
                          <div className="bg-amber-100/70 border border-amber-300 rounded-lg p-2 flex flex-wrap items-center justify-between gap-1 text-xxs text-amber-950 font-sans">
                            <div className="flex items-center gap-1.5">
                              <Calculator className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                              <div>
                                <span className="font-bold">Rateio Automático: </span>
                                <span className="font-mono font-black text-amber-900">
                                  R$ {totalVal.toFixed(2)}
                                </span>
                                <span className="text-slate-600"> ÷ </span>
                                <span className="font-bold">
                                  {valeQuantidadeColaboradores} {valeQuantidadeColaboradores === 1 ? 'colaborador' : 'colaboradores'}
                                </span>
                                <span className="text-slate-600"> = </span>
                                <span className="font-mono font-black text-emerald-800 bg-emerald-100 px-1 py-0.2 rounded border border-emerald-300">
                                  R$ {shares[0].toFixed(2)}
                                </span>
                                <span className="text-[9.5px] text-slate-600 ml-1">
                                  ({percent}% para cada)
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleSetEmissionNumColaboradores(valeQuantidadeColaboradores)}
                              className="text-[9px] bg-amber-200/80 hover:bg-amber-300 text-amber-900 px-1.5 py-0.5 rounded border border-amber-400 font-bold cursor-pointer transition shadow-3xs"
                              title="Recalcular divisão igualitária"
                            >
                              ↻ Recalcular Divisão
                            </button>
                          </div>
                        );
                      })()}

                      {/* Slots de Colaboradores: Abertos exatamente conforme a quantidade selecionada */}
                      <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                        {/* 1º Colaborador (Responsável Principal) */}
                        {(() => {
                          const totalVal = Number(valeValeValor) || 0;
                          const shares = calculateRateioShares(totalVal, valeQuantidadeColaboradores);
                          const colab1Cota = valeColaboradorValor !== undefined ? valeColaboradorValor : shares[0];
                          return (
                            <div className="p-2.5 rounded-lg border-2 border-amber-300 bg-white text-xxs transition-all shadow-3xs space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-[9.5px] uppercase tracking-wide flex items-center gap-1 text-slate-800">
                                  <span>👤 1º Colaborador (Responsável Principal)</span>
                                  <span className="bg-amber-100 text-amber-900 text-[8px] font-bold px-1 rounded">Principal</span>
                                </span>
                                <span className="text-emerald-800 text-[9px] font-mono font-bold bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-300">
                                  Cota: R$ {colab1Cota.toFixed(2)}
                                </span>
                              </div>

                              <div className="space-y-1">
                                <label className="block text-[8px] font-bold text-slate-500 uppercase">Buscar Cadastrado</label>
                                <select
                                  value={valeColaboradorId}
                                  onChange={(e) => {
                                    const selectedId = e.target.value;
                                    setValeColaboradorId(selectedId);
                                    if (!selectedId) return;
                                    const d = drivers.find(drv => drv.id === selectedId);
                                    if (d) {
                                      setValeColaboradorName(d.name);
                                      setValeColaboradorRole(d.role === 'AJUDANTE' ? 'AJUDANTE' : 'MOTORISTA');
                                    } else {
                                      const u = (users || DEFAULT_USERS).find(usr => usr.id === selectedId);
                                      if (u) {
                                        setValeColaboradorName(u.name);
                                        setValeColaboradorRole(u.role === 'conferente' ? 'CONFERENTE' : 'AUXILIAR');
                                      }
                                    }
                                  }}
                                  className="w-full text-xxs p-1.5 bg-slate-50 border border-slate-200 rounded font-medium"
                                >
                                  <option value="">Selecione da lista cadastrada...</option>
                                  <optgroup label="Motoristas">
                                    {drivers.filter(d => d.role === 'MOTORISTA').map(d => (
                                      <option key={d.id} value={d.id}>{d.name} (Motorista)</option>
                                    ))}
                                  </optgroup>
                                  <optgroup label="Ajudantes Cadastrados">
                                    {drivers.filter(d => d.role === 'AJUDANTE').map(d => (
                                      <option key={d.id} value={d.id}>{d.name} (Ajudante)</option>
                                    ))}
                                  </optgroup>
                                  <optgroup label="Equipe Operacional">
                                    {(users || DEFAULT_USERS).map(u => (
                                      <option key={u.id} value={u.id}>{u.name} ({u.role.toUpperCase()})</option>
                                    ))}
                                  </optgroup>
                                </select>

                                <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 pt-0.5">
                                  <div className="sm:col-span-5">
                                    <label className="block text-[8px] font-bold text-slate-500 uppercase">Nome *</label>
                                    <input
                                      type="text"
                                      placeholder="Nome do colaborador principal..."
                                      value={valeColaboradorName}
                                      onChange={(e) => setValeColaboradorName(e.target.value)}
                                      className="w-full text-xxs p-1 bg-white border border-slate-300 rounded font-bold text-slate-900"
                                    />
                                  </div>
                                  <div className="sm:col-span-4">
                                    <label className="block text-[8px] font-bold text-slate-500 uppercase">Cargo / Função *</label>
                                    <select
                                      value={valeColaboradorRole}
                                      onChange={(e) => setValeColaboradorRole(e.target.value)}
                                      className="w-full text-xxs p-1 bg-white border border-slate-300 rounded font-bold text-slate-900"
                                    >
                                      <option value="MOTORISTA">🚚 Motorista</option>
                                      <option value="AJUDANTE">📦 Ajudante</option>
                                      <option value="CONFERENTE">📋 Conferente</option>
                                      <option value="AUXILIAR">⚙️ Auxiliar</option>
                                      <option value="OUTRO">Outro</option>
                                    </select>
                                  </div>
                                  <div className="sm:col-span-3">
                                    <label className="block text-[8px] font-bold text-slate-500 uppercase">Cota (R$)</label>
                                    <input
                                      type="number"
                                      step="0.01"
                                      value={colab1Cota}
                                      onChange={(e) => setValeColaboradorValor(e.target.value === '' ? undefined : Number(e.target.value))}
                                      className="w-full text-xxs p-1 bg-white border border-slate-300 rounded font-mono font-bold text-emerald-800"
                                    />
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                        {/* Colaboradores Adicionais (2º, 3º, etc. exatamente conforme a quantidade selecionada) */}
                        {valeColaboradoresAdicionais.map((helper, idx) => {
                          const helperNumber = idx + 2;
                          const totalVal = Number(valeValeValor) || 0;
                          const shares = calculateRateioShares(totalVal, valeQuantidadeColaboradores);
                          const currentCota = helper.valor !== undefined ? helper.valor : shares[idx + 1];
                          return (
                            <div 
                              key={helper.id || idx}
                              className="p-2.5 rounded-lg border border-amber-300 bg-amber-50/60 text-xxs transition-all shadow-3xs space-y-1.5 animate-fade-in"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-[9.5px] uppercase tracking-wide flex items-center gap-1 text-slate-800">
                                  <span>👤 {helperNumber}º Colaborador (Co-responsável)</span>
                                  <span className="bg-amber-200/80 text-amber-900 text-[8px] font-bold px-1 rounded">Rateio Ativo</span>
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-emerald-800 text-[9px] font-mono font-bold bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-300">
                                    Cota: R$ {currentCota.toFixed(2)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleClearEmissionHelper(idx)}
                                    className="text-red-500 hover:text-red-700 font-bold hover:underline cursor-pointer flex items-center gap-0.5 text-[8.5px]"
                                    title={`Remover ${helperNumber}º Colaborador`}
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    <span>Remover</span>
                                  </button>
                                </div>
                              </div>

                              <div className="space-y-1">
                                <label className="block text-[8px] font-bold text-slate-500 uppercase">Buscar Cadastrado</label>
                                <select
                                  value={helper?.id && drivers.some(d => d.id === helper.id) ? helper.id : ''}
                                  onChange={(e) => {
                                    const selectedId = e.target.value;
                                    if (!selectedId) return;
                                    const d = drivers.find(drv => drv.id === selectedId);
                                    if (d) {
                                      handleUpdateEmissionHelper(idx, {
                                        id: d.id,
                                        name: d.name,
                                        role: d.role === 'MOTORISTA' ? 'MOTORISTA' : 'AJUDANTE'
                                      });
                                    } else {
                                      const u = (users || DEFAULT_USERS).find(usr => usr.id === selectedId);
                                      if (u) {
                                        handleUpdateEmissionHelper(idx, {
                                          id: u.id,
                                          name: u.name,
                                          role: u.role === 'conferente' ? 'CONFERENTE' : 'AUXILIAR'
                                        });
                                      }
                                    }
                                  }}
                                  className="w-full text-xxs p-1.5 bg-white border border-slate-200 rounded font-medium"
                                >
                                  <option value="">Selecione da lista cadastrada...</option>
                                  <optgroup label="Ajudantes Cadastrados">
                                    {drivers.filter(d => d.role === 'AJUDANTE').map(d => (
                                      <option key={d.id} value={d.id}>{d.name} (Ajudante)</option>
                                    ))}
                                  </optgroup>
                                  <optgroup label="Motoristas">
                                    {drivers.filter(d => d.role === 'MOTORISTA').map(d => (
                                      <option key={d.id} value={d.id}>{d.name} (Motorista)</option>
                                    ))}
                                  </optgroup>
                                  <optgroup label="Equipe Operacional">
                                    {(users || DEFAULT_USERS).map(u => (
                                      <option key={u.id} value={u.id}>{u.name} ({u.role.toUpperCase()})</option>
                                    ))}
                                  </optgroup>
                                </select>

                                <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 pt-0.5">
                                  <div className="sm:col-span-5">
                                    <label className="block text-[8px] font-bold text-slate-500 uppercase">Nome *</label>
                                    <input
                                      type="text"
                                      placeholder={`Nome do ${helperNumber}º colaborador...`}
                                      value={helper?.name || ''}
                                      onChange={(e) => handleUpdateEmissionHelper(idx, { name: e.target.value })}
                                      className="w-full text-xxs p-1 bg-white border border-slate-300 rounded font-bold text-slate-900"
                                    />
                                  </div>
                                  <div className="sm:col-span-4">
                                    <label className="block text-[8px] font-bold text-slate-500 uppercase">Cargo / Função *</label>
                                    <select
                                      value={helper?.role || 'AJUDANTE'}
                                      onChange={(e) => handleUpdateEmissionHelper(idx, { role: e.target.value })}
                                      className="w-full text-xxs p-1 bg-white border border-slate-300 rounded font-bold text-slate-900"
                                    >
                                      <option value="AJUDANTE">📦 Ajudante</option>
                                      <option value="MOTORISTA">🚚 Motorista</option>
                                      <option value="CONFERENTE">📋 Conferente</option>
                                      <option value="AUXILIAR">⚙️ Auxiliar</option>
                                      <option value="OUTRO">Outro</option>
                                    </select>
                                  </div>
                                  <div className="sm:col-span-3">
                                    <label className="block text-[8px] font-bold text-slate-500 uppercase">Cota (R$)</label>
                                    <input
                                      type="number"
                                      step="0.01"
                                      value={currentCota}
                                      onChange={(e) => handleUpdateEmissionHelper(idx, { valor: e.target.value === '' ? undefined : Number(e.target.value) })}
                                      className="w-full text-xxs p-1 bg-white border border-slate-300 rounded font-mono font-bold text-emerald-800"
                                    />
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-slate-500 uppercase font-sans">Motivo / Descrição da Falta</label>
                      <input
                        type="text"
                        placeholder="Ex: Falta de 2 caixas de Spaten 350ml"
                        value={valeDescricao}
                        onChange={(e) => setValeDescricao(e.target.value)}
                        className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 transition"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-slate-500 uppercase font-sans">Observações Gerais</label>
                      <textarea
                        rows={2}
                        placeholder="Insira detalhes sobre as circunstâncias da falta ou processo de aferição..."
                        value={valeObservacao}
                        onChange={(e) => setValeObservacao(e.target.value)}
                        className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 transition leading-normal"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        let colabName = (valeColaboradorName || '').trim();
                        let colabRole = valeColaboradorRole || 'MOTORISTA';

                        if (!colabName) {
                          if (!valeColaboradorId) {
                            alert('Erro: Informe o nome do 1º colaborador responsável.');
                            return;
                          }
                          const foundDriver = drivers.find(d => d.id === valeColaboradorId);
                          if (foundDriver) {
                            colabName = foundDriver.name;
                          } else {
                            const foundSysUser = (users || DEFAULT_USERS).find(u => u.id === valeColaboradorId);
                            if (foundSysUser) {
                              colabName = foundSysUser.name;
                              colabRole = foundSysUser.role === 'conferente' ? 'CONFERENTE' : 'AUXILIAR';
                            } else {
                              colabName = 'Colaborador Responsável';
                            }
                          }
                        }

                        if (!valeValeValor || Number(valeValeValor) <= 0) {
                          alert('Erro: Insira um valor válido maior que zero.');
                          return;
                        }
                        if (!valeDescricao.trim()) {
                          alert('Erro: Insira o motivo/descrição do desvio.');
                          return;
                        }

                        const validColabs = valeColaboradoresAdicionais
                          .filter(c => c && c.name && c.name.trim().length > 0)
                          .map(c => ({
                            id: c.id || 'colab_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
                            name: c.name.trim(),
                            role: c.role || 'AJUDANTE',
                            valor: c.valor && Number(c.valor) > 0 ? Number(c.valor) : undefined,
                            cpf: c.cpf
                          }));

                        const totalVal = Number(valeValeValor);
                        const totalColabs = 1 + validColabs.length;
                        const shares = calculateRateioShares(totalVal, totalColabs);

                        const colab1FinalValor = valeColaboradorValor !== undefined && valeColaboradorValor > 0
                          ? valeColaboradorValor
                          : shares[0];

                        const finalAdicionais = validColabs.map((c, i) => ({
                          ...c,
                          valor: c.valor !== undefined && c.valor > 0 ? c.valor : shares[i + 1]
                        }));

                        const matchedAuditForNew = (audits || []).find(a => 
                          (valeAssociatedInfo?.auditId && a.id === valeAssociatedInfo.auditId) ||
                          (valeRouteMap && (a.routeMap || '').trim().toUpperCase() === valeRouteMap.trim().toUpperCase())
                        );

                        const novo: Vale = {
                          id: 'val_' + Date.now(),
                          auditId: valeAssociatedInfo?.auditId || matchedAuditForNew?.id,
                          routeMap: valeRouteMap || 'AVULSO',
                          colaboradorId: valeColaboradorId || 'colab_principal',
                          colaboradorName: colabName,
                          colaboradorRole: colabRole,
                          colaboradorValor: colab1FinalValor,
                          valor: totalVal,
                          quantidade: valeQuantidade ? Number(valeQuantidade) : undefined,
                          colaboradoresAdicionais: finalAdicionais.length > 0 ? finalAdicionais : undefined,
                          descricao: valeDescricao.trim(),
                          dataGeracao: new Date().toISOString().split('T')[0],
                          status: 'PENDENTE_ASSINATURA' as const,
                          observacao: valeObservacao.trim() || 'Sem observações adicionais.'
                        };

                        onSaveVales([...vales, novo]);
                        setViewingVale(novo);
                        
                        // Limpar form
                        setValeColaboradorId('');
                        setValeColaboradorName('');
                        setValeColaboradorRole('MOTORISTA');
                        setValeColaboradorValor(undefined);
                        setValeQuantidadeColaboradores(1);
                        setValeRouteMap('');
                        setValeValeValor('');
                        setValeQuantidade('');
                        setValeDescricao('');
                        setValeObservacao('');
                        setValeColaboradoresAdicionais([]);
                        setValeAssociatedInfo(null);
                      }}
                      className="w-full bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs py-2.5 rounded-lg transition shadow-xs cursor-pointer text-center uppercase"
                    >
                      Registrar e Emitir Vale
                    </button>
                  </div>
                </div>

                {/* List of generated vales (Right) */}
                <div className="lg:col-span-7 xl:col-span-8 space-y-6 min-w-0">
                  {/* Mapas com Falta Identificada na Auditoria Aguardando Emissão */}
                  {mapsWithShortagesList.filter(m => !m.alreadyHasVale).length > 0 && (
                    <div className="bg-amber-50/60 rounded-xl border border-amber-200 p-4 space-y-3 shadow-xs">
                      <div className="flex items-center justify-between border-b border-amber-200/60 pb-2">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="h-4 w-4 text-amber-600" />
                          <h4 className="font-sans font-bold text-xs text-amber-950 uppercase tracking-wide">
                            Mapas com Falta Identificada ({mapsWithShortagesList.filter(m => !m.alreadyHasVale).length} Pendente{mapsWithShortagesList.filter(m => !m.alreadyHasVale).length > 1 ? 's' : ''})
                          </h4>
                        </div>
                        <span className="text-[10px] font-bold text-amber-700 font-mono">
                          Informações carregadas automaticamente
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto pr-1">
                        {mapsWithShortagesList.filter(m => !m.alreadyHasVale).map((m) => (
                          <div
                            key={`card_${m.routeMap}`}
                            className="bg-white p-3 rounded-lg border border-amber-200/80 shadow-2xs hover:border-amber-400 transition flex flex-col justify-between gap-2"
                          >
                            <div>
                              <div className="flex items-center justify-between">
                                <span className="font-mono font-bold text-xs text-slate-900">
                                  Mapa {m.routeMap}
                                </span>
                                <span className="text-[10px] font-extrabold text-amber-800 font-mono">
                                  R$ {m.totalShortageValue.toFixed(2)}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-700 font-medium truncate mt-0.5">
                                {m.driverName} • Placa {m.plate}
                              </p>
                              
                              {/* Separação explícita de P.A. e A.G. nos mapas com falta */}
                              <div className="flex items-center gap-1.5 mt-1 flex-wrap font-mono text-[9px]">
                                {m.paValue > 0 && (
                                  <span className="bg-blue-50 text-blue-800 border border-blue-200 px-1.5 py-0.5 rounded font-bold">
                                    📦 P.A.: R$ {m.paValue.toFixed(2)} ({m.paCount} cx)
                                  </span>
                                )}
                                {m.agValue > 0 && (
                                  <span className="bg-purple-50 text-purple-800 border border-purple-200 px-1.5 py-0.5 rounded font-bold">
                                    🔄 A.G.: R$ {m.agValue.toFixed(2)} ({m.agCount} un)
                                  </span>
                                )}
                              </div>

                              <p className="text-[10px] text-slate-500 line-clamp-1 mt-1">
                                {m.description}
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setValeMapMode('lista');
                                setValeRouteMap(m.routeMap);
                                inspectAndAssociateMap(m.routeMap, true);
                              }}
                              className="w-full text-center py-1.5 px-2 bg-amber-600 hover:bg-amber-700 text-white rounded font-bold text-[10px] transition shadow-2xs flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Plus className="h-3 w-3" />
                              <span>Emitir Vale Deste Mapa</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-xs min-w-0">
                    <div className="border-b border-slate-100 pb-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center space-x-2">
                          <FileText className="h-4 w-4 text-slate-700" />
                          <h3 className="font-sans font-black text-sm text-slate-900 uppercase tracking-wide">
                            Histórico Geral de Vales Emitidos
                          </h3>
                        </div>
                        <p className="text-xxs text-slate-500 mt-0.5">
                          Gestão de autorizações de desconto por faltas de P.A. (Produtos Acabados) e A.G. (Ativos de Giro / Vasilhames).
                        </p>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {/* Botões de Exportação Segregada de Vales */}
                        <button
                          type="button"
                          onClick={() => exportValesSummaryPDF(filteredVales, 'TODOS')}
                          className="bg-red-700 hover:bg-red-800 text-white font-extrabold text-xs px-3 py-1.5 rounded-lg transition shadow-xs flex items-center gap-1.5 cursor-pointer shrink-0"
                          title="Exportar Relatório Consolidado (P.A. & A.G.)"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>PDF Geral</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => exportValesSummaryPDF(filteredVales, 'PA')}
                          className="bg-blue-700 hover:bg-blue-800 text-white font-extrabold text-xs px-3 py-1.5 rounded-lg transition shadow-xs flex items-center gap-1.5 cursor-pointer shrink-0"
                          title="Exportar Relatório Somente P.A."
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>PDF P.A.</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => exportValesSummaryPDF(filteredVales, 'AG')}
                          className="bg-purple-700 hover:bg-purple-800 text-white font-extrabold text-xs px-3 py-1.5 rounded-lg transition shadow-xs flex items-center gap-1.5 cursor-pointer shrink-0"
                          title="Exportar Relatório Somente A.G."
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>PDF A.G.</span>
                        </button>

                        <span className="text-xxs bg-slate-100 text-slate-700 font-mono px-2.5 py-1.5 rounded-lg font-black border border-slate-200 shrink-0">
                          Total: {filteredVales.length} {filteredVales.length === 1 ? 'Vale' : 'Vales'}
                        </span>
                      </div>
                    </div>

                    {/* Barra de Filtros e Busca de Vales */}
                    <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
                      <div className="relative flex-1">
                        <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={valeSearchTerm}
                          onChange={(e) => setValeSearchTerm(e.target.value)}
                          placeholder="Buscar por colaborador, número do mapa ou descrição..."
                          className="w-full text-xs pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 font-sans"
                        />
                        {valeSearchTerm && (
                          <button
                            type="button"
                            onClick={() => setValeSearchTerm('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>

                      {/* Botões de Filtro Rápido de Categorias P.A. / A.G. */}
                      <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
                        <button
                          type="button"
                          onClick={() => setValeFilterCategory('todos')}
                          className={`text-[10px] font-bold px-2.5 py-1.5 rounded-lg transition whitespace-nowrap cursor-pointer ${
                            valeFilterCategory === 'todos'
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          Todos ({vales.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setValeFilterCategory('pa')}
                          className={`text-[10px] font-bold px-2.5 py-1.5 rounded-lg transition whitespace-nowrap cursor-pointer ${
                            valeFilterCategory === 'pa'
                              ? 'bg-blue-600 text-white'
                              : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200'
                          }`}
                        >
                          Só P.A.
                        </button>
                        <button
                          type="button"
                          onClick={() => setValeFilterCategory('ag')}
                          className={`text-[10px] font-bold px-2.5 py-1.5 rounded-lg transition whitespace-nowrap cursor-pointer ${
                            valeFilterCategory === 'ag'
                              ? 'bg-purple-600 text-white'
                              : 'bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200'
                          }`}
                        >
                          Só A.G.
                        </button>
                        <button
                          type="button"
                          onClick={() => setValeFilterCategory('ambos')}
                          className={`text-[10px] font-bold px-2.5 py-1.5 rounded-lg transition whitespace-nowrap cursor-pointer ${
                            valeFilterCategory === 'ambos'
                              ? 'bg-amber-600 text-white'
                              : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
                          }`}
                        >
                          P.A. + A.G.
                        </button>
                        <button
                          type="button"
                          onClick={() => setValeFilterCategory('pendente')}
                          className={`text-[10px] font-bold px-2.5 py-1.5 rounded-lg transition whitespace-nowrap cursor-pointer ${
                            valeFilterCategory === 'pendente'
                              ? 'bg-red-600 text-white'
                              : 'bg-red-50 text-red-700 hover:bg-red-100 border border-red-200'
                          }`}
                        >
                          Pendentes
                        </button>
                      </div>
                    </div>

                  {(() => {
                    const filtered = filteredVales;

                    if (filtered.length === 0) {
                      return (
                        <div className="text-center py-16 text-slate-400 text-xs italic bg-slate-50/50 rounded-lg border border-dashed border-slate-200">
                          Nenhum vale encontrado para os filtros selecionados.
                        </div>
                      );
                    }

                    return (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-slate-150 text-[10px] text-slate-400 font-bold uppercase tracking-wider font-sans bg-slate-50/55">
                              <th className="py-2.5 px-3">Responsável</th>
                              <th className="py-2.5 px-3">Composição Faltas (P.A. / A.G.)</th>
                              <th className="py-2.5 px-3">Mapa</th>
                              <th className="py-2.5 px-3 text-right">Valor Total</th>
                              <th className="py-2.5 px-3 text-center">Status</th>
                              <th className="py-2.5 px-3 text-center">Ações</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                            {filtered.map((vale) => {
                              const shortages = getValeAuditShortages(vale);
                              return (
                                <tr key={vale.id} className="hover:bg-slate-50/50 transition">
                                  <td className="py-3 px-3 font-medium">
                                    <span className="block font-bold text-slate-900">{vale.colaboradorName}</span>
                                    <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                      <span className="text-[9px] text-slate-400 font-mono block uppercase">{vale.colaboradorRole}</span>
                                      {vale.colaboradoresAdicionais && vale.colaboradoresAdicionais.length > 0 && (
                                        <span className="bg-amber-100 text-amber-800 text-[8.5px] font-bold px-1.5 py-0.2 rounded border border-amber-200" title={vale.colaboradoresAdicionais.map(c => `${c.name} (${c.role})`).join(', ')}>
                                          +{vale.colaboradoresAdicionais.length} co-responsável{vale.colaboradoresAdicionais.length > 1 ? 'is' : ''}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-3 px-3">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-slate-800 font-medium line-clamp-1">{vale.descricao}</span>
                                    </div>

                                    {/* Badges distintivas informando faltas de P.A. e A.G. na linha */}
                                    <div className="flex items-center gap-1.5 mt-1 flex-wrap font-mono text-[9px]">
                                      {shortages.paTotalCost > 0 && (
                                        <span className="bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.2 rounded font-bold" title={`Faltas de P.A.: ${shortages.paTotalDiff} caixas`}>
                                          📦 P.A.: R$ {shortages.paTotalCost.toFixed(2)}
                                        </span>
                                      )}
                                      {shortages.agTotalCost > 0 && (
                                        <span className="bg-purple-50 text-purple-700 border border-purple-200 px-1.5 py-0.2 rounded font-bold" title={`Faltas de A.G.: ${shortages.agTotalDiff} unidades`}>
                                          🔄 A.G.: R$ {shortages.agTotalCost.toFixed(2)}
                                        </span>
                                      )}
                                      {shortages.paTotalCost === 0 && shortages.agTotalCost === 0 && vale.quantidade !== undefined && vale.quantidade > 0 && (
                                        <span className="bg-slate-100 text-slate-700 text-[8.5px] font-bold px-1.5 py-0.2 rounded border border-slate-200">
                                          {vale.quantidade} vol.
                                        </span>
                                      )}
                                    </div>

                                    <span className="text-[10px] text-slate-400 block mt-0.5">Emitido: {new Date(vale.dataGeracao + 'T00:00:00').toLocaleDateString('pt-BR')}</span>
                                  </td>
                                  <td className="py-3 px-3 font-mono text-[10px]">
                                    {vale.routeMap !== 'AVULSO' ? `Mapa ${vale.routeMap}` : 'AVULSO'}
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">
                                    R$ {(Number(vale.valor) || 0).toFixed(2)}
                                  </td>
                                  <td className="py-3 px-3 text-center">
                                    <span className={`inline-block px-2 py-0.5 text-[9px] font-black uppercase rounded-full ${
                                      vale.status === 'COMPENSADO'
                                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                        : vale.status === 'ASSINADO'
                                          ? 'bg-blue-100 text-blue-800 border border-blue-200'
                                          : 'bg-amber-100 text-amber-800 border border-amber-200 animate-pulse'
                                    }`}>
                                      {vale.status === 'PENDENTE_ASSINATURA' ? 'Pendente Assinatura' : vale.status === 'ASSINADO' ? 'Termo Assinado' : 'Compensado Fin.'}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3">
                                    <div className="flex justify-center items-center gap-1.5">
                                      {/* Botão de Visualizar Termo */}
                                      <button
                                        type="button"
                                        onClick={() => setViewingVale(vale)}
                                        className="p-1 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer transition"
                                        title="Visualizar Termo de Autorização de Desconto"
                                      >
                                        <Eye className="h-3.5 w-3.5" />
                                      </button>

                                      {/* Botão de Imprimir Termo Individual */}
                                      <button
                                        type="button"
                                        onClick={() => handlePrintVale(vale)}
                                        className="p-1 text-amber-700 hover:text-amber-950 bg-amber-50 hover:bg-amber-100 rounded cursor-pointer transition"
                                        title="Imprimir / Salvar PDF deste Vale (A4 Timbrado)"
                                      >
                                        <Printer className="h-3.5 w-3.5" />
                                      </button>

                                      {/* Botão de Editar Vale */}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const count = 1 + (vale.colaboradoresAdicionais?.length || 0);
                                          const shares = calculateRateioShares(Number(vale.valor) || 0, count);
                                          setEditingVale({
                                            ...vale,
                                            colaboradorValor: vale.colaboradorValor !== undefined ? vale.colaboradorValor : shares[0],
                                            colaboradoresAdicionais: (vale.colaboradoresAdicionais || []).map((c, i) => ({
                                              ...c,
                                              valor: c.valor !== undefined ? c.valor : shares[i + 1]
                                            }))
                                          });
                                        }}
                                        className="p-1 text-amber-600 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 rounded cursor-pointer transition"
                                        title="Editar Vale (Alterar quantidade, valor, colaboradores ou descrição)"
                                      >
                                        <Edit3 className="h-3.5 w-3.5" />
                                      </button>

                                      {vale.status === 'PENDENTE_ASSINATURA' && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setUploadingValeId(vale.id);
                                          }}
                                          className="px-1.5 py-0.5 bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-[9px] rounded transition uppercase cursor-pointer"
                                          title="Importar vale assinado manualmente (PDF ou JPG)"
                                        >
                                          Assinar
                                        </button>
                                      )}

                                      {/* O gestor pode compensar qualquer vale ativo (pendente ou assinado) ao faturar no fim do mês */}
                                      {(vale.status === 'ASSINADO' || (vale.status === 'PENDENTE_ASSINATURA' && currentUser.role === 'gestor')) && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            requestConfirm(
                                              'Confirmar Compensação',
                                              `Tem certeza de que deseja faturar e marcar este vale no valor de R$ ${(Number(vale.valor) || 0).toFixed(2)} para ${vale.colaboradorName} como COMPENSADO?`,
                                              () => {
                                                const updated = vales.map(v => v.id === vale.id ? { ...v, status: 'COMPENSADO' as const } : v);
                                                onSaveVales?.(updated);
                                              }
                                            );
                                          }}
                                          className="px-1.5 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[9px] rounded transition uppercase cursor-pointer"
                                          title="Marcar como Compensado no Financeiro"
                                        >
                                          Compensar
                                        </button>
                                      )}

                                      {/* Botão de download do PDF assinado */}
                                      {(vale.status === 'ASSINADO' || vale.status === 'COMPENSADO') && vale.signedPdfUrl && (
                                        <a
                                          href={vale.signedPdfUrl}
                                          download={vale.signedPdfName || `vale_assinado_${vale.id}.pdf`}
                                          className="p-1 text-emerald-600 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 rounded cursor-pointer transition flex items-center justify-center"
                                          title={`Baixar PDF Assinado: ${vale.signedPdfName || 'PDF'}`}
                                        >
                                          <FileText className="h-3.5 w-3.5" />
                                        </a>
                                      )}

                                      {/* Deletar Vale */}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          requestConfirm(
                                            'Excluir Vale',
                                            `Deseja realmente excluir este vale no valor de R$ ${(Number(vale.valor) || 0).toFixed(2)} para ${vale.colaboradorName}?`,
                                            () => {
                                              const updated = vales.filter(v => v.id !== vale.id);
                                              onSaveVales(updated);
                                            }
                                          );
                                        }}
                                        className="p-1 text-red-600 hover:text-red-950 hover:bg-red-50 rounded cursor-pointer transition"
                                        title="Excluir Vale"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>

              {/* Modal de Importação de PDF Assinado */}
              {uploadingValeId && (() => {
                const valeToUpload = vales.find(v => v.id === uploadingValeId);
                if (!valeToUpload) return null;

                return (
                  <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
                    <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
                      <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                        <h4 className="font-sans font-black text-sm text-slate-900 uppercase tracking-wide">Importar Vale Assinado (PDF/Imagem)</h4>
                        <button
                          type="button"
                          onClick={() => setUploadingValeId(null)}
                          className="text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          <XCircle className="h-5 w-5" />
                        </button>
                      </div>

                      <div className="space-y-3">
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xxs space-y-1.5 text-slate-700">
                          <div><strong>Colaborador:</strong> {valeToUpload.colaboradorName}</div>
                          <div><strong>Valor:</strong> R$ {valeToUpload.valor.toFixed(2)}</div>
                          <div><strong>Descrição:</strong> {valeToUpload.descricao}</div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-[10px] font-bold text-slate-500 uppercase">Selecionar Arquivo PDF ou Imagem Escaneada</label>
                          <div className="border-2 border-dashed border-slate-250 hover:border-amber-500 rounded-xl p-6 text-center cursor-pointer bg-slate-50 transition relative">
                            <input
                              type="file"
                              accept="application/pdf,image/*"
                              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;

                                const reader = new FileReader();
                                reader.onload = () => {
                                  const dataUrl = reader.result as string;
                                  // Update the vale status to ASSINADO and save the file data
                                  const updated = vales.map(v => 
                                    v.id === valeToUpload.id 
                                      ? { ...v, status: 'ASSINADO' as const, signedPdfUrl: dataUrl, signedPdfName: file.name } 
                                      : v
                                  );
                                  onSaveVales(updated);
                                  setUploadingValeId(null);
                                  alert('Vale assinado com sucesso! O arquivo PDF foi anexado.');
                                };
                                reader.readAsDataURL(file);
                              }}
                            />
                            <div className="space-y-2 text-slate-600">
                              <Plus className="h-8 w-8 text-slate-400 mx-auto" />
                              <div className="text-xxs font-semibold">
                                <span className="text-amber-600 font-bold underline">Clique para selecionar</span> ou arraste o arquivo aqui
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono">Suporta PDF, PNG, JPG (Max 15MB)</div>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex justify-end space-x-2">
                        <button
                          type="button"
                          onClick={() => setUploadingValeId(null)}
                          className="bg-slate-200 hover:bg-slate-300 text-slate-700 font-extrabold text-xs py-2 px-4 rounded-lg cursor-pointer transition"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* PDF Recibo Timbrado Termo de Vale Modal */}
              {viewingVale && (() => {
                const cleanViewingMap = normalizeMapCode(viewingVale.routeMap).toUpperCase();
                const associatedAudit = audits.find(a => (viewingVale.auditId && a.id === viewingVale.auditId) || normalizeMapCode(a.routeMap).toUpperCase() === cleanViewingMap || (a.unifiedMaps && a.unifiedMaps.some(m => normalizeMapCode(m).toUpperCase() === cleanViewingMap)));
                const vehiclePlate = associatedAudit?.plate || 'Não cadastrada';
                const arrivalDateFormatted = associatedAudit?.arrivalDate 
                  ? new Date(associatedAudit.arrivalDate + 'T00:00:00').toLocaleDateString('pt-BR') 
                  : new Date(viewingVale.dataGeracao + 'T00:00:00').toLocaleDateString('pt-BR');
                const helperName = associatedAudit?.helperId ? getHelperName(associatedAudit.helperId) : 'N/A';
                const usersList = DEFAULT_USERS;
                const foundUser = usersList.find(u => u.id === associatedAudit?.conferenteId || u.username === associatedAudit?.conferenteId);
                const conferenteName = foundUser 
                  ? foundUser.name 
                  : (associatedAudit?.conferenteId 
                      ? (associatedAudit.conferenteId === 'conferente_01' ? 'João Conferente' : associatedAudit.conferenteId === 'conferente_02' ? 'Pedro Ajudante' : associatedAudit.conferenteId) 
                      : 'N/A');

                // Calculate detailed shortages/deficits separated by P.A. and A.G.
                const {
                  paShortages,
                  agShortages,
                  paTotalCost,
                  agTotalCost,
                  paTotalDiff,
                  agTotalDiff,
                  grandTotalCost,
                  grandTotalDiff,
                  hasPA,
                  hasAG
                } = getValeAuditShortages(viewingVale);

                const finalModalValeValue = Math.max(Number(viewingVale.valor) || 0, grandTotalCost);

                return (
                  <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
                    <div className="bg-white rounded-2xl shadow-2xl border border-slate-250 max-w-4xl w-full max-h-[95vh] overflow-y-auto flex flex-col">
                      <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-950 text-white">
                        <span className="font-sans font-bold text-xs uppercase tracking-wider flex items-center space-x-2">
                          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                          <span>Recibo Termo de Autorização de Desconto (Modelo Oficial Ampliado)</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setViewingVale(null)}
                          className="text-slate-400 hover:text-white cursor-pointer"
                        >
                          <XCircle className="h-5 w-5" />
                        </button>
                      </div>

                      {/* Printable Receipt Sheet */}
                      <div className="p-6 md:p-8 space-y-5 flex-1 text-slate-800 bg-white" id="print-area">
                        {/* Logo & Timbre */}
                        <div className="flex flex-col sm:flex-row justify-between items-start border-b-2 border-slate-900 pb-3 gap-3">
                          <div>
                            <span className="font-sans font-black text-xl text-slate-900 uppercase tracking-tight block">PAU BRASIL DISTRIBUIDORA LTDA</span>
                            <span className="text-xs text-slate-500 block uppercase font-mono tracking-wider mt-0.5">Logística de Retorno & Aferição Física • Unidade Guarabira/PB</span>
                            <span className="text-xs text-amber-700 block font-bold uppercase mt-1">Termo Oficial de Autorização de Desconto em Folha</span>
                          </div>
                          <div className="bg-slate-50 px-4 py-2 rounded-lg border border-slate-200 text-right shrink-0">
                            <span className="text-[10px] text-slate-400 block uppercase font-bold tracking-wider">VALE FINANCEIRO Nº</span>
                            <span className="font-mono text-lg font-black text-red-600 block">{viewingVale.id}</span>
                            <span className="text-[10px] text-slate-500 font-mono block">Emissão: {new Date(viewingVale.dataGeracao + 'T00:00:00').toLocaleDateString('pt-BR')}</span>
                          </div>
                        </div>

                        {/* Title Banner */}
                        <div className="text-center py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-lg">
                          <h4 className="font-sans font-black text-sm uppercase tracking-wider text-slate-900">AUTORIZAÇÃO DE DESCONTO EM FOLHA DE PAGAMENTO</h4>
                          <span className="text-xxs font-mono text-slate-500 font-semibold block mt-0.5">Fundamentação Legal: Artigo 462, § 1º da CLT</span>
                        </div>

                        {/* Main Statement */}
                        <p className="text-xs sm:text-sm leading-relaxed text-justify bg-amber-50/60 p-4 rounded-xl border border-amber-200 text-slate-900">
                          Eu, <strong>{viewingVale.colaboradorName}</strong>, registrado sob o papel de <strong>{viewingVale.colaboradorRole}</strong>
                          {viewingVale.colaboradoresAdicionais && viewingVale.colaboradoresAdicionais.length > 0 && (
                            <span> em conjunto com o(s) colaborador(es) co-responsável(is) {(viewingVale.colaboradoresAdicionais || []).map((c, i) => (
                              <strong key={i}> {c.name} ({c.role}{c.valor ? ` - R$ ${(Number(c.valor) || 0).toFixed(2)}` : ''})</strong>
                            ))}</span>
                          )}, autorizo(amos) expressamente a empresa <strong>PAU BRASIL DISTRIBUIDORA LTDA</strong> a descontar em folha de pagamento a importância líquida de <strong>R$ {finalModalValeValue.toFixed(2)}</strong> ({finalModalValeValue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}), referente aos desvios físicos ou avarias constatados no retorno do <strong>{viewingVale.routeMap !== 'AVULSO' ? `Mapa de Carga nº ${viewingVale.routeMap}` : 'Mapa de Carga Avulso'}</strong>.
                        </p>

                        {grandTotalCost > Number(viewingVale.valor) && (
                          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs flex flex-col sm:flex-row items-center justify-between gap-2 text-amber-900">
                            <div className="flex items-center space-x-2">
                              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                              <span>
                                <strong>Divergências Físicas de Inventário Integradas:</strong> Faltas de P.A. e A.G. apuradas na conferência totalizam <strong>R$ {grandTotalCost.toFixed(2)}</strong>.
                              </span>
                            </div>
                            {onSaveVales && (
                              <button
                                type="button"
                                onClick={() => {
                                  const totalColabs = 1 + (viewingVale.colaboradoresAdicionais?.length || 0);
                                  const shares = calculateRateioShares(grandTotalCost, totalColabs);
                                  const updated: Vale = {
                                    ...viewingVale,
                                    valor: grandTotalCost,
                                    colaboradorValor: shares[0],
                                    colaboradoresAdicionais: viewingVale.colaboradoresAdicionais?.map((c, idx) => ({
                                      ...c,
                                      valor: shares[idx + 1]
                                    }))
                                  };
                                  const nextVales = vales.map(v => v.id === updated.id ? updated : v);
                                  onSaveVales(nextVales);
                                  setViewingVale(updated);
                                  alert(`Vale atualizado com sucesso! Novo valor apurado: R$ ${grandTotalCost.toFixed(2)}.`);
                                }}
                                className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] uppercase px-3 py-1.5 rounded-lg transition shrink-0 cursor-pointer shadow-xs"
                              >
                                Sincronizar Valor no Vale
                              </button>
                            )}
                          </div>
                        )}

                        {/* Informações sobre a Rota e Equipe (Colaboradores Envolvidos) */}
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-y-3 gap-x-6 text-xs sm:text-sm">
                          <div className="space-y-1.5">
                            <span className="text-slate-500 text-[10px] font-bold uppercase tracking-wider block border-b border-slate-200 pb-1">Informações da Rota / Transporte</span>
                            <div><strong>Mapa de Carga:</strong> <span className="font-mono bg-white border border-slate-200 px-1.5 py-0.5 rounded font-bold ml-1">{viewingVale.routeMap}</span></div>
                            <div><strong>Placa do Veículo:</strong> <span className="font-mono bg-white border border-slate-200 px-1.5 py-0.5 rounded font-bold uppercase ml-1">{vehiclePlate}</span></div>
                            <div><strong>Data da Viagem:</strong> <span className="text-slate-700 ml-1">{arrivalDateFormatted}</span></div>
                            <div><strong>Volumes / Quantidade:</strong> <span className="font-bold text-slate-900 ml-1">{viewingVale.quantidade !== undefined ? `${viewingVale.quantidade} volumes/itens` : (grandTotalDiff > 0 ? `${grandTotalDiff} volumes/itens (${paTotalDiff} cx P.A. + ${agTotalDiff} un A.G.)` : 'Conforme laudo')}</span></div>
                          </div>
                          <div className="space-y-1.5">
                            <span className="text-slate-500 text-[10px] font-bold uppercase tracking-wider block border-b border-slate-200 pb-1">Colaboradores da Operação & Aferição</span>
                            <div><strong>Responsável Principal:</strong> <span className="font-semibold text-slate-900 ml-1">{viewingVale.colaboradorName} ({viewingVale.colaboradorRole}{viewingVale.colaboradorValor ? ` - Cota: R$ ${(Number(viewingVale.colaboradorValor) || 0).toFixed(2)}` : ''})</span></div>
                            {viewingVale.colaboradoresAdicionais && viewingVale.colaboradoresAdicionais.length > 0 ? (
                              <div><strong>Co-responsáveis:</strong> <span className="text-slate-700 ml-1">{viewingVale.colaboradoresAdicionais.map(c => `${c.name} (${c.role}${c.valor ? ` - Cota: R$ ${(Number(c.valor) || 0).toFixed(2)}` : ''})`).join(', ')}</span></div>
                            ) : (
                              <div><strong>Ajudante de Rota:</strong> <span className="text-slate-700 ml-1">{helperName}</span></div>
                            )}
                            <div><strong>Conferente de Pátio:</strong> <span className="text-slate-700 ml-1">{conferenteName}</span></div>
                            <div><strong>Fiscal de Logística:</strong> <span className="font-semibold text-slate-900 ml-1">{currentUser.name}</span></div>
                          </div>
                        </div>

                        {/* Demonstrativo das Faltas - SEPARADO EM P.A. E A.G. */}
                        <div className="space-y-4">
                          {hasPA || hasAG ? (
                            <>
                              {/* 1. TABELA DE PRODUTOS ACABADOS (P.A.) */}
                              <div className="border border-blue-200 rounded-xl overflow-hidden shadow-2xs">
                                <div className="bg-blue-50/90 px-3.5 py-2 border-b border-blue-200 flex items-center justify-between">
                                  <span className="font-bold text-xs uppercase tracking-wider text-blue-900 flex items-center gap-1.5">
                                    <span>📦 1. Demonstrativo de Produtos Acabados (P.A.) em Falta</span>
                                  </span>
                                  <span className="font-mono font-bold text-xs text-blue-900">
                                    Subtotal P.A.: R$ {paTotalCost.toFixed(2)} (-{paTotalDiff} cx)
                                  </span>
                                </div>
                                {paShortages.length > 0 ? (
                                  <table className="w-full text-left border-collapse text-xs">
                                    <thead className="bg-slate-50 text-slate-700 font-bold uppercase text-[10px] border-b border-slate-200">
                                      <tr>
                                        <th className="py-2 px-3">Cód.</th>
                                        <th className="py-2 px-3">Descrição do Produto</th>
                                        <th className="py-2 px-3 text-center">Faturado</th>
                                        <th className="py-2 px-3 text-center">Conferido</th>
                                        <th className="py-2 px-3 text-center text-amber-600">Comodato</th>
                                        <th className="py-2 px-3 text-center text-red-600">Falta</th>
                                        <th className="py-2 px-3 text-right">Unit.</th>
                                        <th className="py-2 px-3 text-right">Subtotal</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 text-slate-800">
                                      {paShortages.map(item => (
                                        <tr key={item.code} className="hover:bg-slate-50">
                                          <td className="py-2 px-3 font-mono font-bold text-blue-900">{item.code}</td>
                                          <td className="py-2 px-3 font-medium truncate max-w-[200px]">{item.name}</td>
                                          <td className="py-2 px-3 text-center font-mono">{item.expected}</td>
                                          <td className="py-2 px-3 text-center font-mono">{item.found}</td>
                                          <td className="py-2 px-3 text-center font-mono font-bold text-amber-600">{item.comodato > 0 ? item.comodato : '-'}</td>
                                          <td className="py-2 px-3 text-center font-mono text-red-600 font-bold">-{item.diff} cx</td>
                                          <td className="py-2 px-3 text-right font-mono">R$ {item.cost.toFixed(2)}</td>
                                          <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">R$ {item.totalCost.toFixed(2)}</td>
                                        </tr>
                                      ))}
                                      <tr className="bg-blue-50/60 font-bold text-blue-950 text-xs border-t border-blue-200">
                                        <td colSpan={5} className="py-2 px-3 text-right uppercase text-[10px]">Subtotal Faltas Produtos Acabados (P.A.):</td>
                                        <td className="py-2 px-3 text-center font-mono text-red-600 font-black">-{paTotalDiff} cx</td>
                                        <td colSpan={2} className="py-2 px-3 text-right font-mono font-black text-blue-900 text-sm">R$ {paTotalCost.toFixed(2)}</td>
                                      </tr>
                                    </tbody>
                                  </table>
                                ) : (
                                  <div className="p-3 text-center text-slate-400 text-xs italic bg-white">
                                    Nenhuma falta de Produto Acabado (P.A.) apurada neste mapa.
                                  </div>
                                )}
                              </div>

                              {/* 2. TABELA DE ATIVOS DE GIRO (A.G.) / VASILHAMES */}
                              <div className="border border-purple-200 rounded-xl overflow-hidden shadow-2xs">
                                <div className="bg-purple-50/90 px-3.5 py-2 border-b border-purple-200 flex items-center justify-between">
                                  <span className="font-bold text-xs uppercase tracking-wider text-purple-900 flex items-center gap-1.5">
                                    <span>🔄 2. Demonstrativo de Ativos de Giro (A.G.) / Vasilhames em Falta</span>
                                  </span>
                                  <span className="font-mono font-bold text-xs text-purple-900">
                                    Subtotal A.G.: R$ {agTotalCost.toFixed(2)} (-${agTotalDiff} un)
                                  </span>
                                </div>
                                {agShortages.length > 0 ? (
                                  <table className="w-full text-left border-collapse text-xs">
                                    <thead className="bg-slate-50 text-slate-700 font-bold uppercase text-[10px] border-b border-slate-200">
                                      <tr>
                                        <th className="py-2 px-3">Cód.</th>
                                        <th className="py-2 px-3">Descrição do Ativo / Vasilhame</th>
                                        <th className="py-2 px-3 text-center">Faturado</th>
                                        <th className="py-2 px-3 text-center">Conferido</th>
                                        <th className="py-2 px-3 text-center text-amber-600">Comodato</th>
                                        <th className="py-2 px-3 text-center text-red-600">Falta</th>
                                        <th className="py-2 px-3 text-right">Unit.</th>
                                        <th className="py-2 px-3 text-right">Subtotal</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 text-slate-800">
                                      {agShortages.map(item => (
                                        <tr key={item.code} className="hover:bg-slate-50">
                                          <td className="py-2 px-3 font-mono font-bold text-purple-900">{item.code}</td>
                                          <td className="py-2 px-3 font-medium truncate max-w-[200px]">{item.name}</td>
                                          <td className="py-2 px-3 text-center font-mono">{item.expected}</td>
                                          <td className="py-2 px-3 text-center font-mono">{item.found}</td>
                                          <td className="py-2 px-3 text-center font-mono font-bold text-amber-600">{item.comodato > 0 ? item.comodato : '-'}</td>
                                          <td className="py-2 px-3 text-center font-mono text-red-600 font-bold">-{item.diff} un</td>
                                          <td className="py-2 px-3 text-right font-mono">R$ {item.cost.toFixed(2)}</td>
                                          <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">R$ {item.totalCost.toFixed(2)}</td>
                                        </tr>
                                      ))}
                                      <tr className="bg-purple-50/60 font-bold text-purple-950 text-xs border-t border-purple-200">
                                        <td colSpan={5} className="py-2 px-3 text-right uppercase text-[10px]">Subtotal Faltas Ativos de Giro (A.G.):</td>
                                        <td className="py-2 px-3 text-center font-mono text-red-600 font-black">-{agTotalDiff} un</td>
                                        <td colSpan={2} className="py-2 px-3 text-right font-mono font-black text-purple-900 text-sm">R$ {agTotalCost.toFixed(2)}</td>
                                      </tr>
                                    </tbody>
                                  </table>
                                ) : (
                                  <div className="p-3 text-center text-slate-400 text-xs italic bg-white">
                                    Nenhuma falta de Ativo de Giro (A.G.) apurada neste mapa.
                                  </div>
                                )}
                              </div>

                              {/* QUADRO CONSOLIDADO DO MESMO VALE */}
                              <div className="bg-slate-900 text-white p-3.5 rounded-xl flex flex-col sm:flex-row items-center justify-between gap-3 shadow-md">
                                <div>
                                  <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider block">
                                    Demonstrativo Consolidado de Desconto (Art. 462 CLT):
                                  </span>
                                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                                    <span className="bg-blue-900/60 text-blue-200 border border-blue-700/80 text-[10px] font-mono px-2 py-0.5 rounded font-bold">
                                      📦 P.A.: R$ {paTotalCost.toFixed(2)} (-{paTotalDiff} cx)
                                    </span>
                                    <span className="bg-purple-900/60 text-purple-200 border border-purple-700/80 text-[10px] font-mono px-2 py-0.5 rounded font-bold">
                                      🔄 A.G.: R$ {agTotalCost.toFixed(2)} (-{agTotalDiff} un)
                                    </span>
                                  </div>
                                </div>
                                <div className="text-right">
                                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Total Líquido Autorizado</span>
                                  <span className="font-mono text-xl font-black text-amber-400">R$ {finalModalValeValue.toFixed(2)}</span>
                                </div>
                              </div>
                            </>
                          ) : (
                            <div className="border border-slate-200 rounded-xl p-4 text-xs sm:text-sm text-slate-700 space-y-1.5 bg-slate-50 leading-relaxed">
                              <div><strong>Detalhamento dos Itens / Avarias:</strong> <span className="font-semibold text-slate-900 ml-1">{viewingVale.descricao}</span></div>
                              <div className="text-xs text-slate-500 font-mono">Valor Total de Desconto: <strong className="text-slate-900">R$ {(Number(viewingVale.valor) || 0).toFixed(2)}</strong></div>
                            </div>
                          )}
                        </div>

                        {viewingVale.observacao && (
                          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs italic text-slate-600 font-sans">
                            <strong>Observações e Notas:</strong> {viewingVale.observacao}
                          </div>
                        )}

                        <p className="text-[10px] text-slate-500 leading-relaxed text-justify font-sans">
                          O desconto acima autorizado decorre de procedimento de aferição física no retorno de rota e expressa a concordância do colaborador com a reposição do prejuízo constatado, em estrita conformidade com o Artigo 462, § 1º da CLT e com as normas regulamentares internas de guarda e responsabilidade patrimonial da Pau Brasil Distribuidora Ltda.
                        </p>

                        {/* Signatures */}
                        {(() => {
                          const additional = viewingVale.colaboradoresAdicionais || [];
                          const totalCount = 1 + additional.length;
                          const calculatedShares = calculateRateioShares(Number(viewingVale.valor) || 0, totalCount);
                          const principalShare = viewingVale.colaboradorValor !== undefined && viewingVale.colaboradorValor > 0 
                            ? viewingVale.colaboradorValor 
                            : calculatedShares[0];

                          return (
                            <div className={`grid ${additional.length > 0 ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4' : 'grid-cols-3'} gap-6 pt-6 text-center text-xs`}>
                              <div className="space-y-1.5 flex flex-col items-center">
                                <div className="border-b-2 border-slate-400 w-11/12 mt-6" />
                                <span className="font-bold text-slate-900 block truncate max-w-full">{viewingVale.colaboradorName}</span>
                                <span className="text-[9.5px] text-slate-500 block uppercase font-mono">{viewingVale.colaboradorRole} (Principal)</span>
                                <div className="mt-1 bg-emerald-50 text-emerald-800 border border-emerald-300 rounded px-2.5 py-1 text-[11px] font-mono font-black shadow-3xs">
                                  Valor Rateado: R$ {principalShare.toFixed(2)}
                                </div>
                              </div>
                              {additional.map((c, i) => {
                                const helperShare = c.valor !== undefined && c.valor > 0 ? c.valor : (calculatedShares[i + 1] ?? 0);
                                return (
                                  <div key={i} className="space-y-1.5 flex flex-col items-center">
                                    <div className="border-b-2 border-slate-400 w-11/12 mt-6" />
                                    <span className="font-bold text-slate-900 block truncate max-w-full">{c.name}</span>
                                    <span className="text-[9.5px] text-slate-500 block uppercase font-mono">
                                      {c.role} {additional.length > 1 ? `(${i + 1}º Ajudante)` : ''}
                                    </span>
                                    <div className="mt-1 bg-emerald-50 text-emerald-800 border border-emerald-300 rounded px-2.5 py-1 text-[11px] font-mono font-black shadow-3xs">
                                      Valor Rateado: R$ {helperShare.toFixed(2)}
                                    </div>
                                  </div>
                                );
                              })}
                              <div className="space-y-1.5 flex flex-col items-center">
                                <div className="border-b-2 border-slate-400 w-11/12 mt-6" />
                                <span className="font-bold text-slate-900 block truncate max-w-full">{currentUser.name}</span>
                                <span className="text-[9.5px] text-slate-500 block uppercase font-mono font-bold">Fiscal de Logística</span>
                                <div className="mt-1 bg-slate-100 text-slate-600 border border-slate-200 rounded px-2 py-0.5 text-[10px] font-sans font-medium">
                                  Emissor / Aferição
                                </div>
                              </div>
                              <div className="space-y-1.5 flex flex-col items-center">
                                <div className="border-b-2 border-slate-400 w-11/12 mt-6" />
                                <span className="font-bold text-slate-900 block truncate max-w-full">Elisson Minervino</span>
                                <span className="text-[9.5px] text-slate-500 block uppercase font-mono font-bold">Gestor de Logística</span>
                                <div className="mt-1 bg-slate-100 text-slate-600 border border-slate-200 rounded px-2 py-0.5 text-[10px] font-sans font-medium">
                                  Autorização Gerencial
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                      </div>

                      {/* Modal Footer buttons */}
                      <div className="p-3.5 border-t border-slate-100 bg-slate-50 flex flex-wrap justify-between items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const count = 1 + (viewingVale.colaboradoresAdicionais?.length || 0);
                            const shares = calculateRateioShares(Number(viewingVale.valor) || 0, count);
                            setEditingVale({
                              ...viewingVale,
                              colaboradorValor: viewingVale.colaboradorValor !== undefined ? viewingVale.colaboradorValor : shares[0],
                              colaboradoresAdicionais: (viewingVale.colaboradoresAdicionais || []).map((c, i) => ({
                                ...c,
                                valor: c.valor !== undefined ? c.valor : shares[i + 1]
                              }))
                            });
                          }}
                          className="bg-amber-100 hover:bg-amber-200 text-amber-950 font-bold text-xs py-2 px-3.5 rounded-lg cursor-pointer transition shadow-xs flex items-center gap-1.5"
                        >
                          <Edit3 className="h-3.5 w-3.5 text-amber-700" />
                          <span>Editar Este Vale</span>
                        </button>

                        <div className="flex items-center space-x-2">
                          <button
                            type="button"
                            onClick={() => handlePrintVale(viewingVale)}
                            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs py-2 px-4 rounded-lg cursor-pointer transition shadow-xs font-bold flex items-center gap-1.5"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span>Imprimir / Salvar PDF (1 Página)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewingVale(null)}
                            className="bg-slate-200 hover:bg-slate-300 text-slate-700 font-extrabold text-xs py-2 px-4 rounded-lg cursor-pointer transition"
                          >
                            Fechar
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Modal de Edição de Vale Emitido */}
              {editingVale && (
                <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
                  <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-4">
                    <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                      <div className="flex items-center space-x-2">
                        <Edit3 className="h-5 w-5 text-amber-600" />
                        <div>
                          <h4 className="font-sans font-black text-sm text-slate-900 uppercase tracking-wide">
                            Editar Vale de Desconto #{editingVale.id}
                          </h4>
                          <p className="text-[10px] text-slate-400">
                            Modifique quantidades, valores, informações de mapa ou adicione colaboradores co-responsáveis.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingVale(null)}
                        className="text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <XCircle className="h-5 w-5" />
                      </button>
                    </div>

                    <div className="space-y-4 text-xs">
                      {/* Linha 1: Status, Rota/Mapa e Data */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <div className="space-y-1">
                          <label className="block text-[10px] font-bold text-slate-600 uppercase">Status do Vale</label>
                          <select
                            value={editingVale.status}
                            onChange={(e) => setEditingVale({ ...editingVale, status: e.target.value as any })}
                            className="w-full text-xs p-2 bg-white border border-slate-200 rounded-lg font-bold"
                          >
                            <option value="PENDENTE_ASSINATURA">Pendente Assinatura</option>
                            <option value="ASSINADO">Termo Assinado</option>
                            <option value="COMPENSADO">Compensado Financeiro</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[10px] font-bold text-slate-600 uppercase">Mapa / Rota</label>
                          <input
                            type="text"
                            value={editingVale.routeMap || ''}
                            onChange={(e) => setEditingVale({ ...editingVale, routeMap: e.target.value.toUpperCase() })}
                            placeholder="Ex: 108, ROTA-04"
                            className="w-full text-xs p-2 bg-white border border-slate-200 rounded-lg font-mono uppercase font-bold"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[10px] font-bold text-slate-600 uppercase">Data de Emissão</label>
                          <input
                            type="date"
                            value={editingVale.dataGeracao}
                            onChange={(e) => setEditingVale({ ...editingVale, dataGeracao: e.target.value })}
                            className="w-full text-xs p-2 bg-white border border-slate-200 rounded-lg font-mono"
                          />
                        </div>
                      </div>

                      {/* Linha 2: Quantidade e Valor */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-amber-50/50 p-3 rounded-xl border border-amber-200">
                        <div className="space-y-1">
                          <label className="block text-[10px] font-bold text-amber-900 uppercase">
                            Valor Total do Desconto (R$) *
                          </label>
                          <div className="relative">
                            <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">R$</span>
                            <input
                              type="number"
                              step="0.01"
                              value={editingVale.valor}
                              onChange={(e) => handleEditingValorChange(Number(e.target.value))}
                              className="w-full text-xs pl-8 pr-3 py-2 bg-white border border-amber-300 rounded-lg font-mono font-bold text-slate-900"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[10px] font-bold text-amber-900 uppercase">
                            Quantidade de Volumes / Itens em Falta
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            placeholder="Ex: 3 volumes"
                            value={editingVale.quantidade ?? ''}
                            onChange={(e) => setEditingVale({ ...editingVale, quantidade: e.target.value ? Number(e.target.value) : undefined })}
                            className="w-full text-xs p-2 bg-white border border-amber-300 rounded-lg font-mono font-bold text-slate-900"
                          />
                        </div>
                      </div>

                      {/* Seção: Equipe Envolvida no Vale & Rateio Automático */}
                      <div className="space-y-2.5 pt-2.5 border-t border-slate-200">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                          <div>
                            <label className="text-[10px] font-bold text-slate-800 uppercase font-sans flex items-center gap-1.5">
                              <Users className="h-3.5 w-3.5 text-amber-600" />
                              <span>Quantidade de Colaboradores Envolvidos:</span>
                            </label>
                            <p className="text-[9px] text-slate-500">
                              Quantas pessoas compartilham o desvio. Os campos e o rateio do valor abrem automaticamente.
                            </p>
                          </div>

                          {/* Botoes rápidos de quantidade */}
                          <div className="flex items-center gap-1 flex-wrap">
                            {[1, 2, 3, 4, 5, 6].map((num) => {
                              const currentCount = 1 + (editingVale.colaboradoresAdicionais || []).length;
                              const isSelected = currentCount === num;
                              return (
                                <button
                                  key={num}
                                  type="button"
                                  onClick={() => handleSetEditingNumColaboradores(num)}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-0.5 ${
                                    isSelected
                                      ? 'bg-amber-600 text-white shadow-xs ring-2 ring-amber-400 font-black'
                                      : 'bg-slate-100 border border-slate-300 text-slate-700 hover:bg-slate-200'
                                  }`}
                                >
                                  <span>{num} {num === 1 ? 'Pessoa' : 'Pessoas'}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Banner Informativo de Rateio do Valor em Tempo Real */}
                        {Number(editingVale.valor) > 0 && (() => {
                          const totalVal = Number(editingVale.valor);
                          const currentCount = 1 + (editingVale.colaboradoresAdicionais || []).length;
                          const shares = calculateRateioShares(totalVal, currentCount);
                          const percent = (100 / currentCount).toFixed(1);
                          return (
                            <div className="bg-amber-100/70 border border-amber-300 rounded-lg p-2 flex flex-wrap items-center justify-between gap-1 text-xxs text-amber-950 font-sans">
                              <div className="flex items-center gap-1.5">
                                <Calculator className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                                <div>
                                  <span className="font-bold">Rateio Automático: </span>
                                  <span className="font-mono font-black text-amber-900">
                                    R$ {totalVal.toFixed(2)}
                                  </span>
                                  <span className="text-slate-600"> ÷ </span>
                                  <span className="font-bold">
                                    {currentCount} {currentCount === 1 ? 'colaborador' : 'colaboradores'}
                                  </span>
                                  <span className="text-slate-600"> = </span>
                                  <span className="font-mono font-black text-emerald-800 bg-emerald-100 px-1 py-0.2 rounded border border-emerald-300">
                                    R$ {shares[0].toFixed(2)}
                                  </span>
                                  <span className="text-[9.5px] text-slate-600 ml-1">
                                    ({percent}% para cada)
                                  </span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleSetEditingNumColaboradores(currentCount)}
                                className="text-[9px] bg-amber-200/80 hover:bg-amber-300 text-amber-900 px-1.5 py-0.5 rounded border border-amber-400 font-bold cursor-pointer transition shadow-3xs"
                                title="Recalcular divisão igualitária"
                              >
                                ↻ Recalcular Divisão
                              </button>
                            </div>
                          );
                        })()}

                        {/* Slots de Colaboradores: Abertos exatamente conforme a quantidade selecionada */}
                        <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                          {/* 1º Colaborador (Responsável Principal) */}
                          {(() => {
                            const totalVal = Number(editingVale.valor) || 0;
                            const currentCount = 1 + (editingVale.colaboradoresAdicionais || []).length;
                            const shares = calculateRateioShares(totalVal, currentCount);
                            const colab1Cota = editingVale.colaboradorValor !== undefined ? editingVale.colaboradorValor : shares[0];
                            return (
                              <div className="p-2.5 rounded-lg border-2 border-amber-300 bg-white text-xxs transition-all shadow-3xs space-y-1.5">
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-[9.5px] uppercase tracking-wide flex items-center gap-1 text-slate-800">
                                    <span>👤 1º Colaborador (Responsável Principal)</span>
                                    <span className="bg-amber-100 text-amber-900 text-[8px] font-bold px-1 rounded">Principal</span>
                                  </span>
                                  <span className="text-emerald-800 text-[9px] font-mono font-bold bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-300">
                                    Cota: R$ {colab1Cota.toFixed(2)}
                                  </span>
                                </div>

                                <div className="space-y-1">
                                  <label className="block text-[8px] font-bold text-slate-500 uppercase">Buscar Cadastrado</label>
                                  <select
                                    value={editingVale.colaboradorId && (drivers.some(d => d.id === editingVale.colaboradorId) || (users || DEFAULT_USERS).some(u => u.id === editingVale.colaboradorId)) ? editingVale.colaboradorId : ''}
                                    onChange={(e) => {
                                      const id = e.target.value;
                                      if (!id) return;
                                      const d = drivers.find(drv => drv.id === id);
                                      if (d) {
                                        setEditingVale({
                                          ...editingVale,
                                          colaboradorId: d.id,
                                          colaboradorName: d.name,
                                          colaboradorRole: d.role === 'AJUDANTE' ? 'AJUDANTE' : 'MOTORISTA'
                                        });
                                      } else {
                                        const u = (users || DEFAULT_USERS).find(usr => usr.id === id);
                                        if (u) {
                                          setEditingVale({
                                            ...editingVale,
                                            colaboradorId: u.id,
                                            colaboradorName: u.name,
                                            colaboradorRole: u.role === 'conferente' ? 'CONFERENTE' : 'AUXILIAR'
                                          });
                                        }
                                      }
                                    }}
                                    className="w-full text-xxs p-1.5 bg-slate-50 border border-slate-200 rounded font-medium"
                                  >
                                    <option value="">Selecione da lista cadastrada...</option>
                                    <optgroup label="Motoristas">
                                      {drivers.filter(d => d.role === 'MOTORISTA').map(d => (
                                        <option key={d.id} value={d.id}>{d.name} (Motorista)</option>
                                      ))}
                                    </optgroup>
                                    <optgroup label="Ajudantes Cadastrados">
                                      {drivers.filter(d => d.role === 'AJUDANTE').map(d => (
                                        <option key={d.id} value={d.id}>{d.name} (Ajudante)</option>
                                      ))}
                                    </optgroup>
                                    <optgroup label="Equipe Operacional">
                                      {(users || DEFAULT_USERS).map(u => (
                                        <option key={u.id} value={u.id}>{u.name} ({u.role.toUpperCase()})</option>
                                      ))}
                                    </optgroup>
                                  </select>

                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 pt-0.5">
                                    <div className="sm:col-span-5">
                                      <label className="block text-[8px] font-bold text-slate-500 uppercase">Nome *</label>
                                      <input
                                        type="text"
                                        placeholder="Nome do colaborador principal..."
                                        value={editingVale.colaboradorName}
                                        onChange={(e) => setEditingVale({ ...editingVale, colaboradorName: e.target.value })}
                                        className="w-full text-xxs p-1 bg-white border border-slate-300 rounded font-bold text-slate-900"
                                      />
                                    </div>
                                    <div className="sm:col-span-4">
                                      <label className="block text-[8px] font-bold text-slate-500 uppercase">Cargo / Função *</label>
                                      <select
                                        value={editingVale.colaboradorRole}
                                        onChange={(e) => setEditingVale({ ...editingVale, colaboradorRole: e.target.value })}
                                        className="w-full text-xxs p-1 bg-white border border-slate-300 rounded font-bold text-slate-900"
                                      >
                                        <option value="MOTORISTA">🚚 Motorista</option>
                                        <option value="AJUDANTE">📦 Ajudante</option>
                                        <option value="CONFERENTE">📋 Conferente</option>
                                        <option value="AUXILIAR">⚙️ Auxiliar</option>
                                        <option value="OUTRO">Outro</option>
                                      </select>
                                    </div>
                                    <div className="sm:col-span-3">
                                      <label className="block text-[8px] font-bold text-slate-500 uppercase">Cota (R$)</label>
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={colab1Cota}
                                        onChange={(e) => setEditingVale({ ...editingVale, colaboradorValor: e.target.value === '' ? undefined : Number(e.target.value) })}
                                        className="w-full text-xxs p-1 bg-white border border-slate-300 rounded font-mono font-bold text-emerald-800"
                                      />
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })()}

                          {/* Colaboradores Adicionais (2º, 3º, etc. exatamente conforme a quantidade selecionada) */}
                          {(editingVale.colaboradoresAdicionais || []).map((helper, idx) => {
                            const helperNumber = idx + 2;
                            const totalVal = Number(editingVale.valor) || 0;
                            const currentCount = 1 + (editingVale.colaboradoresAdicionais || []).length;
                            const shares = calculateRateioShares(totalVal, currentCount);
                            const currentCota = helper.valor !== undefined ? helper.valor : shares[idx + 1];
                            return (
                              <div
                                key={helper.id || idx}
                                className="p-2.5 rounded-lg border border-amber-300 bg-amber-50/60 text-xxs transition-all shadow-3xs space-y-1.5 animate-fade-in"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-[9.5px] uppercase tracking-wide flex items-center gap-1 text-slate-800">
                                    <span>👤 {helperNumber}º Colaborador (Co-responsável)</span>
                                    <span className="bg-amber-200/80 text-amber-900 text-[8px] font-bold px-1 rounded">Rateio Ativo</span>
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-emerald-800 text-[9px] font-mono font-bold bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-300">
                                      Cota: R$ {currentCota.toFixed(2)}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleClearEditingHelper(idx)}
                                      className="text-red-500 hover:text-red-700 font-bold hover:underline cursor-pointer flex items-center gap-0.5 text-[8.5px]"
                                      title={`Remover ${helperNumber}º Colaborador`}
                                    >
                                      <Trash2 className="h-3 w-3" />
                                      <span>Remover</span>
                                    </button>
                                  </div>
                                </div>

                                <div className="space-y-1">
                                  <label className="block text-[8px] font-bold text-slate-500 uppercase">Buscar Cadastrado</label>
                                  <select
                                    value={helper?.id && drivers.some(d => d.id === helper.id) ? helper.id : ''}
                                    onChange={(e) => {
                                      const selectedId = e.target.value;
                                      if (!selectedId) return;
                                      const d = drivers.find(drv => drv.id === selectedId);
                                      if (d) {
                                        handleUpdateEditingHelper(idx, {
                                          id: d.id,
                                          name: d.name,
                                          role: d.role === 'MOTORISTA' ? 'MOTORISTA' : 'AJUDANTE'
                                        });
                                      } else {
                                        const u = (users || DEFAULT_USERS).find(usr => usr.id === selectedId);
                                        if (u) {
                                          handleUpdateEditingHelper(idx, {
                                            id: u.id,
                                            name: u.name,
                                            role: u.role === 'conferente' ? 'CONFERENTE' : 'AUXILIAR'
                                          });
                                        }
                                      }
                                    }}
                                    className="w-full text-xxs p-1.5 bg-white border border-slate-200 rounded font-medium"
                                  >
                                    <option value="">Selecione da lista cadastrada...</option>
                                    <optgroup label="Ajudantes Cadastrados">
                                      {drivers.filter(d => d.role === 'AJUDANTE').map(d => (
                                        <option key={d.id} value={d.id}>{d.name} (Ajudante)</option>
                                      ))}
                                    </optgroup>
                                    <optgroup label="Motoristas">
                                      {drivers.filter(d => d.role === 'MOTORISTA').map(d => (
                                        <option key={d.id} value={d.id}>{d.name} (Motorista)</option>
                                      ))}
                                    </optgroup>
                                    <optgroup label="Equipe Operacional">
                                      {(users || DEFAULT_USERS).map(u => (
                                        <option key={u.id} value={u.id}>{u.name} ({u.role.toUpperCase()})</option>
                                      ))}
                                    </optgroup>
                                  </select>

                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 pt-0.5">
                                    <div className="sm:col-span-5">
                                      <label className="block text-[8px] font-bold text-slate-500 uppercase">Nome *</label>
                                      <input
                                        type="text"
                                        placeholder={`Nome do ${helperNumber}º colaborador...`}
                                        value={helper?.name || ''}
                                        onChange={(e) => handleUpdateEditingHelper(idx, { name: e.target.value })}
                                        className="w-full text-xxs p-1 bg-white border border-slate-300 rounded font-bold text-slate-900"
                                      />
                                    </div>
                                    <div className="sm:col-span-4">
                                      <label className="block text-[8px] font-bold text-slate-500 uppercase">Cargo / Função *</label>
                                      <select
                                        value={helper?.role || 'AJUDANTE'}
                                        onChange={(e) => handleUpdateEditingHelper(idx, { role: e.target.value })}
                                        className="w-full text-xxs p-1 bg-white border border-slate-300 rounded font-bold text-slate-900"
                                      >
                                        <option value="AJUDANTE">📦 Ajudante</option>
                                        <option value="MOTORISTA">🚚 Motorista</option>
                                        <option value="CONFERENTE">📋 Conferente</option>
                                        <option value="AUXILIAR">⚙️ Auxiliar</option>
                                        <option value="OUTRO">Outro</option>
                                      </select>
                                    </div>
                                    <div className="sm:col-span-3">
                                      <label className="block text-[8px] font-bold text-slate-500 uppercase">Cota (R$)</label>
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={currentCota}
                                        onChange={(e) => handleUpdateEditingHelper(idx, { valor: e.target.value === '' ? undefined : Number(e.target.value) })}
                                        className="w-full text-xxs p-1 bg-white border border-slate-300 rounded font-mono font-bold text-emerald-800"
                                      />
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Linha 5: Descrição e Observação */}
                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold text-slate-600 uppercase">Motivo / Descrição da Falta *</label>
                        <input
                          type="text"
                          value={editingVale.descricao}
                          onChange={(e) => setEditingVale({ ...editingVale, descricao: e.target.value })}
                          className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold text-slate-600 uppercase">Observações Gerais</label>
                        <textarea
                          rows={2}
                          value={editingVale.observacao || ''}
                          onChange={(e) => setEditingVale({ ...editingVale, observacao: e.target.value })}
                          className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-lg leading-normal"
                        />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex justify-end space-x-2">
                      <button
                        type="button"
                        onClick={() => setEditingVale(null)}
                        className="bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs py-2 px-4 rounded-lg cursor-pointer transition"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!editingVale.colaboradorName.trim()) {
                            alert('Erro: O nome do colaborador principal não pode ficar vazio.');
                            return;
                          }
                          if (!editingVale.valor || editingVale.valor <= 0) {
                            alert('Erro: O valor do vale deve ser maior que zero.');
                            return;
                          }
                          if (!editingVale.descricao.trim()) {
                            alert('Erro: A descrição da falta não pode ficar vazia.');
                            return;
                          }

                          const validColabs = (editingVale.colaboradoresAdicionais || [])
                            .filter(c => c && c.name && c.name.trim().length > 0)
                            .map(c => ({
                              id: c.id || 'colab_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
                              name: c.name.trim(),
                              role: c.role || 'AJUDANTE',
                              valor: c.valor && Number(c.valor) > 0 ? Number(c.valor) : undefined,
                              cpf: c.cpf
                            }));

                          const totalColabs = 1 + validColabs.length;
                          const totalVal = Number(editingVale.valor) || 0;
                          const shares = calculateRateioShares(totalVal, totalColabs);

                          const colab1FinalValor = editingVale.colaboradorValor !== undefined && editingVale.colaboradorValor > 0
                            ? editingVale.colaboradorValor
                            : shares[0];

                          const finalAdicionais = validColabs.map((c, i) => ({
                            ...c,
                            valor: c.valor !== undefined && c.valor > 0 ? c.valor : shares[i + 1]
                          }));

                          const sanitizedVale: Vale = {
                            ...editingVale,
                            colaboradorValor: colab1FinalValor,
                            colaboradoresAdicionais: finalAdicionais.length > 0 ? finalAdicionais : undefined
                          };

                          const updated = vales.map(v => v.id === sanitizedVale.id ? sanitizedVale : v);
                          onSaveVales(updated);

                          if (viewingVale && viewingVale.id === sanitizedVale.id) {
                            setViewingVale(sanitizedVale);
                          }

                          setEditingVale(null);
                          alert('Vale de desconto atualizado com sucesso!');
                        }}
                        className="bg-amber-600 hover:bg-amber-700 text-white font-black text-xs py-2 px-5 rounded-lg cursor-pointer transition shadow-xs uppercase"
                      >
                        Salvar Alterações do Vale
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Section: Local de Evidências & Salvar Produção Diária */}
          {activeTab === 'pasta_evidencias' && (
            <div className="space-y-6 animate-fade-in" id="tab_pasta_evidencias">
              
              {/* Branded Header */}
              <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center space-x-2 text-slate-900">
                  <Folder className="h-6 w-6 text-amber-500" />
                  <h2 className="font-sans font-bold text-lg uppercase">Central de Arquivamento & Produção Diária</h2>
                </div>
                <p className="text-xs text-slate-500">
                  Gestão de arquivos físicos de auditoria, exportação de relatórios diários em PDF consolidando dados e evidências fotográficas, e orientações de diretório de rede.
                </p>
              </div>

              {/* Directory display container */}
              <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
                <h3 className="font-sans font-bold text-sm text-slate-900 border-b border-slate-100 pb-2 flex items-center space-x-2">
                  <Folder className="h-4 w-4 text-slate-400" />
                  <span>Diretório da Rede Local para Arquivamento</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Todos os arquivos de produtividade gerados abaixo contendo os relatórios operacionais e as fotos de evidência devem ser copiados e armazenados nesta pasta do servidor da distribuidora (P:):
                </p>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="font-mono text-xs text-slate-800 break-all select-all font-bold">
                    P:\Guarabira\2026\04.LOGISTICA\ARMAZÉM\3.0 ACURACIDADE\3.1 PACOTE PREJUIZO\FALTAS EM ROTA\RETORNO DE ROTA
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText("P:\\Guarabira\\2026\\04.LOGISTICA\\ARMAZÉM\\3.0 ACURACIDADE\\3.1 PACOTE PREJUIZO\\FALTAS EM ROTA\\RETORNO DE ROTA");
                      alert("Caminho copiado para a área de transferência!");
                    }}
                    className="shrink-0 flex items-center space-x-1 px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xxs rounded-lg transition cursor-pointer"
                  >
                    <Copy className="h-3 w-3" />
                    <span>Copiar Caminho</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* PDF Production Generation (Left) */}
                <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-6 space-y-5 shadow-xs">
                  <div className="space-y-1">
                    <h3 className="font-sans font-bold text-sm text-slate-900 flex items-center space-x-2">
                      <FileText className="h-4 w-4 text-amber-500" />
                      <span>Salvar Produção Diária (Gerar PDFs Individuais por Mapa)</span>
                    </h3>
                    <p className="text-xxs text-slate-400">
                      Escolha uma data e clique para gerar PDFs com relatórios de conciliação, logs de histórico e fotos de evidências de todos os mapas finalizados no dia selecionado.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row items-end gap-4 p-4 bg-slate-50 border border-slate-150 rounded-xl">
                    <div className="space-y-1 w-full sm:w-auto">
                      <label className="block text-[10px] font-bold text-slate-500 uppercase">Data da Produção</label>
                      <input
                        type="date"
                        value={dailyProductionDate}
                        onChange={(e) => setDailyProductionDate(e.target.value)}
                        className="w-full sm:w-48 text-xs p-2.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 transition font-mono font-bold"
                      />
                    </div>
                    
                    <button
                      type="button"
                      disabled={exportingDailyProduction}
                      onClick={() => handleDownloadDailyProduction(dailyProductionDate)}
                      className="w-full sm:w-auto bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs py-3 px-6 rounded-lg transition uppercase flex items-center justify-center space-x-2 cursor-pointer shadow-sm disabled:opacity-50"
                    >
                      {exportingDailyProduction ? (
                        <>
                          <RefreshCw className="h-4 w-4 animate-spin" />
                          <span>Gerando PDFs...</span>
                        </>
                      ) : (
                        <>
                          <FileText className="h-4 w-4" />
                          <span>Salvar Produção Diária</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="p-4 bg-amber-50/60 border border-amber-200/80 rounded-xl space-y-2 text-xxs text-slate-700 leading-relaxed">
                    <div className="flex items-center space-x-1.5 font-bold text-amber-900">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                      <span>COMO UTILIZAR A EXPORTAÇÃO DIÁRIA:</span>
                    </div>
                    <ol className="list-decimal pl-4 space-y-1 font-medium">
                      <li>Selecione a data correspondente ao fechamento das rotas (ex: <strong className="font-mono">2026-07-05</strong>).</li>
                      <li>Clique em <strong className="text-amber-950">"Salvar Produção Diária"</strong> para rodar o script local de agregação de evidências.</li>
                      <li>A plataforma localizará todas as auditorias finalizadas naquela data, recuperará do IndexedDB/API as fotos, e gerará arquivos no padrão <strong className="font-mono">11111 - PLACA - DATA.pdf</strong>.</li>
                      <li>Copie os arquivos prontos e transfira para o diretório de rede mapeado acima.</li>
                    </ol>
                  </div>
                </div>

                {/* Firebase Storage Alert (Right Panel) */}
                <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xs h-fit">
                  <div className="flex items-center space-x-2">
                    <ShieldAlert className="h-5 w-5 text-red-500" />
                    <h3 className="font-sans font-bold text-sm text-slate-900 uppercase">Alertas & Manutenção</h3>
                  </div>
                  
                  {/* Simulated Alert based on showMemoryWarning state */}
                  {showMemoryWarning && (
                    <div className="bg-red-50 border-2 border-red-300 rounded-xl p-4 space-y-3 animate-pulse">
                      <div className="flex items-start space-x-2.5">
                        <AlertTriangle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <span className="block text-xxs font-black text-red-800 uppercase font-sans tracking-wide">
                            AVISO DE CAPACIDADE DO BANCO
                          </span>
                          <span className="block text-xxs font-black text-slate-900 leading-normal uppercase text-red-700">
                            SALVAR PRODUTIVIDADE
                          </span>
                        </div>
                      </div>
                      <p className="text-xxs text-slate-700 leading-relaxed font-medium">
                        Atenção <strong>Auxiliar de Armazém / Logística</strong>: O armazenamento de evidências fotográficas no Firebase/IndexedDB atingiu <strong className="text-red-700 font-bold">94% da capacidade</strong>. Existe risco iminente de perda de dados.
                      </p>
                      <div className="pt-1 flex space-x-2">
                        <button
                          type="button"
                          onClick={() => handleDownloadDailyProduction(dailyProductionDate)}
                          className="flex-1 bg-red-600 hover:bg-red-700 text-white font-black text-[10px] py-1.5 rounded-lg text-center uppercase transition cursor-pointer"
                        >
                          Salvar Agora
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowMemoryWarning(false)}
                          className="bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-[10px] py-1.5 px-3 rounded-lg transition cursor-pointer"
                        >
                          Dispensar
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xxs text-slate-600 leading-normal">
                    <div className="font-bold text-slate-800 flex items-center space-x-1.5">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      <span>Status do Servidor:</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xxs pt-1">
                      <div>Imagens Salvas:</div>
                      <div className="font-mono font-bold text-right text-slate-900">
                        {audits.reduce((sum, a) => sum + (a.refugos?.length || 0), 12)} fotos
                      </div>
                      <div>Uso de Disco:</div>
                      <div className={`font-mono font-bold text-right ${showMemoryWarning ? 'text-red-650' : 'text-slate-800'}`}>
                        {showMemoryWarning ? '94.2% (Crítico)' : '35.4% (Normal)'}
                      </div>
                    </div>
                    {!showMemoryWarning && (
                      <button
                        type="button"
                        onClick={() => setShowMemoryWarning(true)}
                        className="mt-2 w-full border border-slate-300 hover:border-slate-400 text-slate-600 font-bold py-1 px-2 rounded text-[9px] uppercase transition cursor-pointer text-center"
                      >
                        Simular Alerta de Armazenamento
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Pasta Compartilhada Explorer */}
              <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xs mt-6">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      <FolderOpen className="h-5 w-5 text-amber-600" />
                      <h3 className="font-sans font-bold text-sm text-slate-900 uppercase">
                        Pasta Compartilhada de Rede (Mapas Arquivados)
                      </h3>
                    </div>
                    <p className="text-xxs text-slate-500">
                      Diretório físico mapeado do servidor central para arquivamento dos relatórios PDF de conciliação.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={fetchSharedPdfs}
                    disabled={loadingSharedPdfs}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 font-bold text-xxs uppercase rounded-lg flex items-center space-x-1.5 transition cursor-pointer"
                  >
                    <RefreshCw className={`h-3 w-3 ${loadingSharedPdfs ? 'animate-spin' : ''}`} />
                    <span>Atualizar Lista</span>
                  </button>
                </div>

                {loadingSharedPdfs ? (
                  <div className="py-8 text-center text-xs text-slate-500 font-medium">
                    Carregando arquivos da rede...
                  </div>
                ) : sharedPdfs.length === 0 ? (
                  <div className="py-12 border-2 border-dashed border-slate-200 rounded-xl text-center text-xs text-slate-400 font-medium">
                    Nenhum arquivo PDF de conciliação foi encontrado na pasta de rede ainda.
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 text-slate-700 text-xxs uppercase font-bold border-b border-slate-200">
                          <th className="py-2 px-3">Nome do Arquivo</th>
                          <th className="py-2 px-3">Diretório (Ano/Mês)</th>
                          <th className="py-2 px-3">Tamanho</th>
                          <th className="py-2 px-3">Gravado Em</th>
                          <th className="py-2 px-3 text-right">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono text-[11px] text-slate-600">
                        {sharedPdfs.map((file, idx) => {
                          const sizeKb = (file.size / 1024).toFixed(1);
                          const mtimeStr = new Date(file.mtime).toLocaleString('pt-BR');
                          const dirName = file.path.substring(0, file.path.lastIndexOf('/')) || 'Raiz';
                          return (
                            <tr key={idx} className="hover:bg-slate-50 transition-colors">
                              <td className="py-2 px-3 font-bold text-slate-800 flex items-center space-x-1.5">
                                <FileText className="h-3.5 w-3.5 text-red-500 shrink-0" />
                                <span>{file.name}</span>
                              </td>
                              <td className="py-2 px-3">{dirName}</td>
                              <td className="py-2 px-3">{sizeKb} KB</td>
                              <td className="py-2 px-3">{mtimeStr}</td>
                              <td className="py-2 px-3 text-right">
                                <a
                                  href={file.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center space-x-1 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold rounded-md text-[10px] uppercase transition"
                                >
                                  <Download className="h-3 w-3" />
                                  <span>Ver / Baixar</span>
                                </a>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

        </div>
      ) : (
        /* WORKSPACE MODE: ACTIVE RECONCILIATION FOR SELECTED SESSION */
        <div className="space-y-6" id="workspace_fiscal_panel">
          
          {(() => {
            const currentInAudits = audits.find(a => a.id === activeSession.id);
            const hasConflict = currentInAudits &&
                                currentInAudits.updatedAt &&
                                loadedSessionTime &&
                                currentInAudits.updatedAt !== loadedSessionTime &&
                                currentInAudits.lastUpdatedBy !== currentUser.name;

            if (hasConflict) {
              return (
                <div className="bg-amber-500/15 border-l-4 border-amber-500 rounded-xl p-4 text-slate-900 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 shadow-md animate-fade-in animate-pulse-slow" id="concurrency_conflict_banner_fiscal">
                  <div className="flex items-start space-x-3">
                    <AlertTriangle className="h-5 w-5 text-amber-600 mt-0.5 shrink-0 animate-bounce" />
                    <div>
                      <strong className="text-amber-900 block font-bold text-xs uppercase tracking-wide">⚠️ Atenção: Conflito de Edição de Rede</strong>
                      <p className="text-xxs text-slate-700 mt-0.5 font-sans leading-relaxed">
                        Este mapa de rota foi atualizado por <strong>{currentInAudits.lastUpdatedBy || 'outro usuário'}</strong> às <strong>{new Date(currentInAudits.updatedAt!).toLocaleTimeString()}</strong>. Para evitar que suas alterações locais de conciliação apaguem as dele, clique em "Sincronizar com a Rede" para carregar os dados mais recentes.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      // Construct a merged version with currentInAudits, preserving local values if possible
                      const mergedItems = currentInAudits.items.map(item => {
                        const localItem = activeSession.items.find(i => i.productCode === item.productCode);
                        return {
                          ...item,
                          ...(localItem?.fiscalEditedPhysical ? {
                            physicalQty: localItem.physicalQty,
                            rePhysicalQty: localItem.rePhysicalQty,
                            conferentePhysicalQty: localItem.conferentePhysicalQty,
                            conferenteRePhysicalQty: localItem.conferenteRePhysicalQty,
                            fiscalEditedPhysical: true
                          } : {}),
                          fiscalQty: localItem && localItem.fiscalQty !== undefined ? localItem.fiscalQty : item.fiscalQty,
                          comodatoQty: localItem && localItem.comodatoQty !== undefined ? localItem.comodatoQty : item.comodatoQty,
                          recolhaQty: localItem && localItem.recolhaQty !== undefined ? localItem.recolhaQty : item.recolhaQty
                        };
                      });

                      const mergedAssets = ensureNormalizedSessionAssets(currentInAudits.assets, activeAssets).map(asset => {
                        const normCode = getAssetCode(asset.assetId, asset.assetName);
                        const localAsset = activeSession.assets.find(a =>
                          a.assetId === asset.assetId || getAssetCode(a.assetId, a.assetName) === normCode
                        );
                        return {
                          ...asset,
                          ...(localAsset?.fiscalEditedPhysical ? {
                            physicalQty: localAsset.physicalQty,
                            rePhysicalQty: localAsset.rePhysicalQty,
                            conferentePhysicalQty: localAsset.conferentePhysicalQty,
                            conferenteRePhysicalQty: localAsset.conferenteRePhysicalQty,
                            fiscalEditedPhysical: true
                          } : {}),
                          fiscalQty: localAsset && localAsset.fiscalQty !== undefined ? localAsset.fiscalQty : asset.fiscalQty,
                          comodatoQty: localAsset && localAsset.comodatoQty !== undefined ? localAsset.comodatoQty : asset.comodatoQty,
                          recolhaQty: localAsset && localAsset.recolhaQty !== undefined ? localAsset.recolhaQty : asset.recolhaQty
                        };
                      });

                      const mergedSession: AuditSession = {
                        ...currentInAudits,
                        items: mergedItems,
                        assets: mergedAssets
                      };

                      setActiveSession(mergedSession);
                      setLoadedSessionTime(currentInAudits.updatedAt);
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

          {/* Active Session Info */}
          <div className="bg-slate-900 text-white p-6 rounded-xl border border-slate-800 flex flex-col md:flex-row justify-between items-start md:items-center shadow-lg gap-4">
            <div className="space-y-1">
              <span className="text-xs text-amber-500 font-mono tracking-widest uppercase font-bold">
                ÁREA DE CONCILIAÇÃO FISCAL ATIVA
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-2xl font-sans font-bold tracking-tight">
                  {activeSession.routeMap}
                </h2>
                <span className="bg-slate-800 text-slate-300 font-mono text-xs px-2.5 py-0.5 rounded border border-slate-700">
                  {activeSession.plate} {activeSession.exchangePlate ? `🔄 ${activeSession.exchangePlate}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const nextP = !activeSession.isPernoite;
                    handleTogglePernoite({ routeMap: activeSession.routeMap, plate: activeSession.plate, isPernoite: activeSession.isPernoite });
                    setActiveSession(prev => prev ? ({ ...prev, isPernoite: nextP, isBlitz: nextP ? false : prev.isBlitz }) : null);
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center space-x-1.5 border cursor-pointer ${
                    activeSession.isPernoite
                      ? 'bg-purple-600 hover:bg-purple-700 text-white border-purple-500 shadow-sm'
                      : 'bg-slate-800 hover:bg-purple-900/40 text-slate-300 hover:text-purple-200 border-slate-700 hover:border-purple-500'
                  }`}
                  title={activeSession.isPernoite ? "Desmarcar pernoite (veículo volta para o indicador normal)" : "Marcar este veículo como pernoite"}
                >
                  <Moon className={`h-3.5 w-3.5 ${activeSession.isPernoite ? 'text-white fill-white' : 'text-slate-400'}`} />
                  <span>{activeSession.isPernoite ? '🌙 Pernoite Ativo' : '🌙 Marcar Pernoite'}</span>
                </button>
              </div>
              <div className="text-xs text-slate-400 mt-1 flex flex-wrap gap-x-4">
                <span><strong>Motorista:</strong> {getDriverName(activeSession.driverId)}</span>
                <span>•</span>
                <span><strong>Ajudante:</strong> {getHelperName(activeSession.helperId)}</span>
                <span>•</span>
                <span><strong>KM Chegada:</strong> {activeSession.arrivalKm}</span>
              </div>
            </div>

            <div className="bg-slate-800 px-4 py-2.5 rounded border border-slate-750 text-right">
              <span className="text-xxs text-slate-400 block uppercase">Tempo de Auditoria Física</span>
              <span className="font-mono text-sm font-bold text-amber-400">
                {getDurationText(activeSession.startTime, activeSession.endTime)}
              </span>
            </div>
          </div>

          {/* BLITZ COMPLIANCE BANNER IF ACTIVE BLITZ WAS NOT EXECUTED YET */}
          {(() => {
            const normAct = normalizeMapCode(activeSession.routeMap).toUpperCase();
            const memMaps = (activeSession.unifiedMaps && activeSession.unifiedMaps.length > 0)
              ? activeSession.unifiedMaps.map(m => normalizeMapCode(m).toUpperCase())
              : activeSession.routeMap.split('+').map(m => normalizeMapCode(m).toUpperCase());
            const matchedBlitzRoute = importedRoutes.find(r =>
              r.isBlitz && !r.isPernoite && (normalizeMapCode(r.routeMap).toUpperCase() === normAct || memMaps.includes(normalizeMapCode(r.routeMap).toUpperCase()))
            );
            const isSessionBlitz = Boolean(!activeSession.isPernoite && (activeSession.isBlitz || matchedBlitzRoute));
            const totalRef = (activeSession.refugos || []).reduce((s, r) => s + (Number(r.qty) || 0), 0);
            const blitzDone = activeSession.blitzBoxesChecked !== undefined && totalRef > 0;
            if (isSessionBlitz && !blitzDone) {
              return (
                <div className="bg-rose-50 border-2 border-rose-400 rounded-xl p-4 flex items-start space-x-3 text-rose-950 shadow-sm">
                  <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs">
                    <strong className="uppercase block font-black text-rose-800">
                      ⚡ BLITZ DE REFUGO PENDENTE DE EXECUÇÃO NESTE MAPA
                    </strong>
                    <p>
                      Este veículo foi sorteado para Blitz de Refugo, mas o processo completo de Blitz ({activeSession.blitzBoxesChecked === undefined ? 'caixas vistoriadas não confirmadas' : 'refugos não apontados'}) ainda não foi concluído pelo conferente. A baixa fiscal fica bloqueada até a realização da Blitz via Reconferência Física (ou marcação como Pernoite).
                    </p>
                  </div>
                </div>
              );
            }
            return null;
          })()}

          {/* WARNING BANNER ABOUT MONITORAMENTO DISCREPANCY OBSERVATION */}
          {(() => {
            const observations: { map: string; obs: string }[] = [];
            if (activeSession.unifiedMaps && activeSession.unifiedMaps.length > 0) {
              activeSession.unifiedMaps.forEach(mapCode => {
                const r = importedRoutes.find(x => x.routeMap.toUpperCase() === mapCode.toUpperCase());
                if (r && r.discrepancyObservation) {
                  observations.push({ map: r.routeMap, obs: r.discrepancyObservation });
                }
              });
            } else {
              const r = importedRoutes.find(x => x.routeMap.toUpperCase() === activeSession.routeMap.toUpperCase());
              if (r && r.discrepancyObservation) {
                observations.push({ map: r.routeMap, obs: r.discrepancyObservation });
              }
            }

            if (observations.length > 0) {
              return (
                <div className="bg-red-50 border-2 border-red-300 rounded-xl p-5 flex items-start space-x-3 text-red-950 animate-pulse shadow-md w-full">
                  <AlertTriangle className="h-6 w-6 text-red-600 shrink-0 mt-0.5" />
                  <div className="space-y-1 w-full">
                    <h4 className="font-sans font-black text-xs uppercase tracking-wide text-red-800 flex items-center space-x-1.5">
                      <span>⚠️ ALERTA DO MONITORAMENTO (GUIA DE OBSERVAÇÃO)</span>
                    </h4>
                    <p className="text-xs font-semibold">
                      O setor de Monitoramento mapeou e reportou divergências para as rotas unificadas:
                    </p>
                    <div className="space-y-1.5 mt-1.5">
                      {observations.map((item, idx) => {
                        const r = importedRoutes.find(x => x.routeMap.toUpperCase() === item.map.toUpperCase());
                        const routeObs = r?.routeObservations;
                        return (
                          <div key={idx} className="bg-white/95 p-3 rounded-xl border border-red-200 text-slate-800 space-y-2">
                            <div className="font-sans font-bold text-xs text-red-900 border-b border-red-100 pb-1 flex justify-between">
                              <span>Mapa {item.map}</span>
                            </div>
                            {routeObs && routeObs.length > 0 ? (
                              <div className="space-y-1.5">
                                {routeObs.map((o) => {
                                  const t = o.type || 'todos';
                                  return (
                                    <div key={o.id} className="bg-slate-50 p-2 rounded-lg border border-slate-150 flex items-start space-x-2 text-xxs">
                                      <div className="shrink-0 mt-0.5">
                                        {t === 'sobra' && <ArrowUpCircle className="h-4 w-4 text-emerald-600" />}
                                        {t === 'falta' && <ArrowDownCircle className="h-4 w-4 text-rose-600" />}
                                        {t === 'todos' && <AlertCircle className="h-4 w-4 text-slate-500" />}
                                      </div>
                                      <div className="space-y-0.5 flex-1">
                                        <div className="flex items-center space-x-1.5 font-sans font-extrabold text-[9px] text-slate-600 uppercase">
                                          <span>{o.author}</span>
                                          <span>•</span>
                                          <span>{o.timestamp}</span>
                                          {t === 'sobra' && <span className="text-[8px] px-1 bg-emerald-100 text-emerald-800 rounded font-bold">SOBRA</span>}
                                          {t === 'falta' && <span className="text-[8px] px-1 bg-rose-100 text-rose-800 rounded font-bold">FALTA</span>}
                                          {t === 'todos' && <span className="text-[8px] px-1 bg-slate-150 text-slate-700 rounded font-bold">GERAL</span>}
                                        </div>
                                        <p className="text-xxs font-medium font-sans text-slate-800 whitespace-pre-wrap leading-relaxed">{o.text}</p>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="font-mono text-xs font-bold text-red-900 leading-normal pl-1">
                                "{item.obs}"
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-[10px] text-red-700 font-extrabold uppercase mt-1">
                      ATENÇÃO AUXILIAR DE LOGÍSTICA: Verifique se essas divergências de saldo foram tratadas antes de concluir e dar baixa!
                    </p>
                  </div>
                </div>
              );
            }
            return null;
          })()}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 w-full min-w-0">
            
            {/* Reconciliation Forms: Finished Products (PA) & Active Assets (AG) */}
            <div className="lg:col-span-7 xl:col-span-8 space-y-6 min-w-0">
              
              {/* Finished Products Reconciliation */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
                <h3 className="font-sans font-bold text-base text-slate-900 border-b border-slate-100 pb-3 mb-4 flex items-center space-x-2">
                  <span className="bg-emerald-500 text-white text-xxs font-bold uppercase px-2 py-0.5 rounded-full">PA</span>
                  <span>Produtos Acabados - Conferência Cega vs Saldo Fiscal</span>
                </h3>

                {/* Formulário de Inserção Manual de Item de Saldo Fiscal */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 mb-6 space-y-3" id="manual_rec_item_form">
                  <span className="text-xxs font-extrabold text-[#0f35a9] uppercase tracking-wider block">Inserir Item Manualmente na Conciliação</span>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <div className="md:col-span-8 relative">
                      <label className="block text-xxs font-semibold text-slate-600 mb-1">Pesquisar por Código ou Descrição</label>
                      <div className="relative">
                        <input
                          type="text"
                          placeholder="Digite o código ou nome do produto..."
                          value={recProductSearch}
                          onChange={(e) => {
                            setRecProductSearch(e.target.value);
                            setRecSelectedProductCode('');
                          }}
                          className="w-full text-xs bg-white border border-slate-200 rounded-lg p-2.5 pl-8 focus:outline-none focus:ring-1 focus:ring-amber-500 text-slate-950"
                        />
                        <Search className="absolute left-2.5 top-3.5 h-3.5 w-3.5 text-slate-400" />
                      </div>

                      {/* Autocomplete dropdown */}
                      {recProductSearch && !recSelectedProductCode && (
                        <div className="absolute z-20 left-0 right-0 bg-white border border-slate-200 rounded-b-lg shadow-lg max-h-48 overflow-y-auto mt-1">
                          {recFilteredProducts.length === 0 ? (
                            <div className="p-3 text-xxs text-slate-400 text-center">Nenhum produto encontrado</div>
                          ) : (
                            recFilteredProducts.map(p => (
                              <button
                                type="button"
                                key={p.code}
                                onClick={() => handleSelectRecProduct(p)}
                                className="w-full text-left px-3 py-2 text-xxs hover:bg-slate-50 border-b border-slate-100 flex justify-between items-center cursor-pointer text-slate-800 font-medium"
                              >
                                <span>{p.description}</span>
                                <span className="font-mono text-slate-400 font-bold bg-slate-100 px-1.5 py-0.5 rounded text-[10px]">{p.code}</span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xxs font-semibold text-slate-600 mb-1">Saldo Fiscal</label>
                      <input
                        type="number"
                        min="0"
                        placeholder="0"
                        value={recProductFiscalQtyToAdd}
                        onChange={(e) => setRecProductFiscalQtyToAdd(e.target.value === '' ? '' : Number(e.target.value))}
                        className="w-full text-xs bg-white border border-slate-200 rounded-lg p-2.5 text-center font-bold focus:outline-none focus:ring-1 focus:ring-amber-500 text-slate-950"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <button
                        type="button"
                        onClick={handleManualAddProductToReconciliation}
                        className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-2.5 px-3 rounded-lg flex items-center justify-center space-x-1 text-xs cursor-pointer shadow-sm transition"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Adicionar</span>
                      </button>
                    </div>
                  </div>
                </div>

                {(() => {
                  const visibleItems = activeSession.items.filter(item => {
                    const physical = item.rePhysicalQty !== undefined ? item.rePhysicalQty : item.physicalQty;
                    const hasPhysicalEntry = (physical > 0) || (item.rePhysicalQty !== undefined) || Boolean(item.fiscalEditedPhysical) || (item.conferentePhysicalQty ?? 0) > 0;
                    const hasFiscalEntry = (item.fiscalQty ?? 0) > 0;
                    return hasPhysicalEntry || hasFiscalEntry;
                  });

                  if (visibleItems.length === 0) {
                    return (
                      <div className="text-center py-8 bg-slate-50 rounded-lg text-slate-400 text-xs">
                        Nenhum produto acabado lançado pelo conferente ou cadastrado no fiscal.
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-4">
                      {[...visibleItems].sort((a, b) => {
                        const numA = Number(a.productCode);
                        const numB = Number(b.productCode);
                        if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
                        return a.productCode.localeCompare(b.productCode);
                      }).map((item) => {
                      const physical = item.rePhysicalQty !== undefined ? item.rePhysicalQty : item.physicalQty;
                      const fiscal = item.fiscalQty ?? 0;
                      const comodato = item.comodatoQty ?? 0;
                      const recolha = item.recolhaQty ?? 0;
                      const diff = (physical + comodato - recolha) - fiscal;

                      let diffColor = 'text-emerald-800 bg-emerald-50 border-emerald-200';
                      let diffLabel = 'OK';
                      if (diff > 0) {
                        diffColor = 'text-amber-800 bg-amber-50 border-amber-200';
                        diffLabel = `+${diff} (Sobra)`;
                      } else if (diff < 0) {
                        diffColor = 'text-red-800 bg-red-50 border-red-200';
                        diffLabel = `${diff} (Falta)`;
                      }

                      const prodInfo = products.find(p => p.code === item.productCode);
                      const costValue = Number(prodInfo ? prodInfo.cost : item.cost) || 0;
                      const hectoValue = Number(prodInfo ? prodInfo.hectoFactor : 0.01) || 0.01;

                      return (
                        <div key={item.productCode} className="p-4 rounded-lg border border-slate-150 bg-slate-50/50 grid grid-cols-1 sm:grid-cols-12 sm:items-center gap-4 hover:bg-slate-50 transition">
                          <div className="space-y-1 sm:col-span-4">
                            <div>
                              <span className="font-mono text-xxs text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded font-bold mr-1.5">{item.productCode}</span>
                              <span className="font-sans font-semibold text-slate-800 text-xs">{item.productDescription}</span>
                            </div>
                            
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              <span className="text-[10px] text-slate-500 bg-slate-100/80 border border-slate-200/60 px-1.5 py-0.5 rounded-md font-mono flex items-center">
                                Custo: R$ {(costValue || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                              </span>
                              <span className="text-[10px] text-slate-500 bg-slate-100/80 border border-slate-200/60 px-1.5 py-0.5 rounded-md font-mono flex items-center">
                                Hecto: {(hectoValue || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4 })} HL
                              </span>
                              {diff !== 0 && (
                                <span className="text-[10px] font-bold text-red-600 bg-red-50 border border-red-150 px-1.5 py-0.5 rounded-md font-mono flex items-center">
                                  Custo Desvio: R$ {(Number(Math.abs(diff * costValue)) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                </span>
                              )}
                              {diff !== 0 && (
                                <span className="text-[10px] font-bold text-amber-600 bg-amber-50 border border-amber-150 px-1.5 py-0.5 rounded-md font-mono flex items-center">
                                  Vol. Desvio: {(Number(Math.abs(diff) * hectoValue) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4 })} HL
                                </span>
                              )}
                            </div>

                            {item.rePhysicalQty !== undefined && (
                              <div className="text-xxs text-slate-400 pt-1">
                                Contagem original: <span className="line-through">{item.physicalQty}</span> • Recontado: <span className="font-semibold text-purple-600">{item.rePhysicalQty}</span>
                              </div>
                            )}

                            {/* Evidence Photos for this product */}
                            {activeSessionPhotos.filter(p => p.itemCode === item.productCode || p.itemCode === item.productDescription).length > 0 && (
                              <div className="mt-2 space-y-1 bg-white p-2 rounded-lg border border-slate-200">
                                <span className="text-[9px] font-bold text-slate-500 uppercase block tracking-wider font-mono">Fotos do Conferente:</span>
                                <div className="flex flex-wrap gap-1.5 mt-1">
                                  {activeSessionPhotos.filter(p => p.itemCode === item.productCode || p.itemCode === item.productDescription).map(p => (
                                    <div 
                                      key={p.id} 
                                      className="relative group bg-slate-100 rounded border border-slate-200 overflow-hidden w-12 h-12 flex-shrink-0 cursor-pointer" 
                                      onClick={() => setSelectedPhotoForPreview(p)}
                                    >
                                      <img src={p.photoUrl} alt={p.itemName} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                      <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[7px] text-white">Ver</div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="grid grid-cols-5 gap-2 sm:col-span-8 items-center text-center">
                            {/* Physical Editable Input (Fiscal adjustment without affecting Conferente accuracy) */}
                            <div className="flex flex-col items-center">
                              <span className="text-xxs font-bold text-slate-400 block uppercase mb-1">FÍSICO</span>
                              <input
                                type="number"
                                min="0"
                                value={physical}
                                onFocus={(e) => e.currentTarget.select()}
                                onChange={(e) => {
                                  const parsed = e.target.value === '' ? 0 : parseInt(e.target.value, 10);
                                  handleUpdateItemPhysicalQtyByFiscal(item.productCode, isNaN(parsed) ? 0 : parsed);
                                }}
                                title="Editar aferição física (não impacta a acuracidade do conferente)"
                                className={`w-16 text-xs text-center font-bold rounded p-1 focus:outline-none focus:ring-1 focus:ring-indigo-500 mx-auto block border ${
                                  item.fiscalEditedPhysical
                                    ? 'bg-indigo-50 border-indigo-400 text-indigo-900'
                                    : 'bg-slate-100 border-slate-300 text-slate-900 hover:bg-white'
                                }`}
                              />
                              {item.fiscalEditedPhysical && (
                                <span className="text-[9px] font-bold text-indigo-700 mt-0.5 leading-tight whitespace-nowrap">
                                  Ajuste Fiscal ({item.conferenteRePhysicalQty ?? item.conferentePhysicalQty ?? 0})
                                </span>
                              )}
                            </div>

                            {/* Fiscal Input */}
                            <div className="flex flex-col items-center">
                              <span className="text-xxs font-bold text-slate-500 block uppercase mb-1">SALDO FISCAL *</span>
                              <input
                                type="number"
                                min="0"
                                value={item.fiscalQty ?? ''}
                                onChange={(e) => {
                                  const val = e.target.value === '' ? undefined : parseInt(e.target.value, 10);
                                  handleUpdateFiscalQty(item.productCode, val);
                                }}
                                className="w-16 text-xs text-center font-bold bg-white border border-slate-300 rounded p-1 focus:outline-none focus:ring-1 focus:ring-amber-500 mx-auto block"
                              />
                            </div>

                            {/* Comodato Input */}
                            <div className="flex flex-col items-center">
                              <span className="text-xxs font-bold text-amber-600 block uppercase mb-1">COMODATO</span>
                              <input
                                type="number"
                                min="0"
                                value={item.comodatoQty ?? ''}
                                placeholder="0"
                                onChange={(e) => handleUpdateItemComodatoQty(item.productCode, Number(e.target.value) || 0)}
                                className="w-16 text-xs text-center font-bold bg-white border border-amber-300 rounded p-1 focus:outline-none focus:ring-1 focus:ring-amber-500 mx-auto block"
                              />
                            </div>

                            {/* Recolha Input */}
                            <div className="flex flex-col items-center">
                              <span className="text-xxs font-bold text-blue-600 block uppercase mb-1">RECOLHA</span>
                              <input
                                type="number"
                                min="0"
                                value={item.recolhaQty ?? ''}
                                placeholder="0"
                                onChange={(e) => handleUpdateItemRecolhaQty(item.productCode, Number(e.target.value) || 0)}
                                className="w-16 text-xs text-center font-bold bg-white border border-blue-300 rounded p-1 focus:outline-none focus:ring-1 focus:ring-amber-500 mx-auto block"
                              />
                            </div>

                            {/* Discrepancy Display */}
                            <div className="flex flex-col items-center">
                              <span className="text-xxs font-bold text-slate-400 block uppercase mb-1">DIVERG.</span>
                              <span className={`font-mono text-xs font-bold px-2 py-0.5 rounded border block leading-normal w-full max-w-[110px] text-center ${diffColor}`}>
                                {diffLabel}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
              </div>

              {/* Active Circulation Assets Reconciliation */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
                <h3 className="font-sans font-bold text-base text-slate-900 border-b border-slate-100 pb-3 mb-4 flex items-center space-x-2">
                  <span className="bg-amber-500 text-slate-950 text-xxs font-bold uppercase px-2 py-0.5 rounded-full">AG</span>
                  <span>Ativos de Giro (Garrafeiras, Garrafas, Paletes)</span>
                </h3>

                <div className="space-y-4">
                  {(() => {
                    const sortedAssets = [...activeSession.assets].sort((a, b) => {
                      const codeA = getAssetCode(a.assetId, a.assetName);
                      const codeB = getAssetCode(b.assetId, b.assetName);
                      const numA = Number(codeA);
                      const numB = Number(codeB);
                      const isNumA = !isNaN(numA);
                      const isNumB = !isNaN(numB);
                      if (isNumA && isNumB) return numA - numB;
                      if (isNumA) return -1;
                      if (isNumB) return 1;
                      return codeA.localeCompare(codeB);
                    });
                    return sortedAssets.map((asset) => {
                      const physical = asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty;
                      const fiscal = asset.fiscalQty ?? 0;
                      const comodato = asset.comodatoQty ?? 0;
                      const recolha = asset.recolhaQty ?? 0;
                      const diff = (physical + comodato - recolha) - fiscal;

                      let diffColor = 'text-emerald-800 bg-emerald-50 border-emerald-200';
                      let diffLabel = 'OK';
                      if (diff > 0) {
                        diffColor = 'text-amber-800 bg-amber-50 border-amber-200';
                        diffLabel = `+${diff} (Sobra)`;
                      } else if (diff < 0) {
                        diffColor = 'text-red-800 bg-red-50 border-red-200';
                        diffLabel = `${diff} (Falta)`;
                      }

                      const mappedCode = getAssetCode(asset.assetId, asset.assetName);
                      const canonicalName = getAssetCanonicalName(mappedCode) || asset.assetName;

                      return (
                        <div key={asset.assetId} className="p-4 rounded-lg border border-slate-150 bg-slate-50/50 grid grid-cols-1 sm:grid-cols-12 sm:items-center gap-4 hover:bg-slate-50 transition">
                          <div className="space-y-1 sm:col-span-4">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {mappedCode && (
                                <span className="font-mono text-xxs text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 font-bold">{mappedCode}</span>
                              )}
                              <span className="font-sans font-semibold text-slate-800 text-xs">{canonicalName}</span>
                            </div>

                            <div className="flex flex-wrap gap-1.5 pt-1">
                              <span className="text-[10px] text-slate-500 bg-slate-100/80 border border-slate-200/60 px-1.5 py-0.5 rounded-md font-mono flex items-center">
                                Custo: R$ {(Number(asset.cost) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                              </span>
                              {diff !== 0 && (
                                <span className="text-[10px] font-bold text-red-600 bg-red-50 border border-red-150 px-1.5 py-0.5 rounded-md font-mono flex items-center">
                                  Custo Desvio: R$ {(Number(Math.abs(diff * (Number(asset.cost) || 0))) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                </span>
                              )}
                            </div>

                            {asset.rePhysicalQty !== undefined && (
                              <div className="text-xxs text-slate-400 pt-1">
                                Contagem original: <span className="line-through">{asset.physicalQty}</span> • Recontado: <span className="font-semibold text-purple-600">{asset.rePhysicalQty}</span>
                              </div>
                            )}

                            {/* Evidence Photos for this asset */}
                            {activeSessionPhotos.filter(p => p.itemCode === asset.assetId || p.itemCode === asset.assetName).length > 0 && (
                              <div className="mt-2 space-y-1 bg-white p-2 rounded-lg border border-slate-200">
                                <span className="text-[9px] font-bold text-slate-500 uppercase block tracking-wider font-mono">Fotos do Conferente:</span>
                                <div className="flex flex-wrap gap-1.5 mt-1">
                                  {activeSessionPhotos.filter(p => p.itemCode === asset.assetId || p.itemCode === asset.assetName).map(p => (
                                    <div 
                                      key={p.id} 
                                      className="relative group bg-slate-100 rounded border border-slate-200 overflow-hidden w-12 h-12 flex-shrink-0 cursor-pointer" 
                                      onClick={() => setSelectedPhotoForPreview(p)}
                                    >
                                      <img src={p.photoUrl} alt={p.itemName} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                      <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[7px] text-white">Ver</div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="grid grid-cols-5 gap-2 sm:col-span-8 items-center text-center">
                            {/* Physical Editable Input (Fiscal adjustment without affecting Conferente accuracy) */}
                            <div className="flex flex-col items-center">
                              <span className="text-xxs font-bold text-slate-400 block uppercase mb-1">FÍSICO</span>
                              <input
                                type="number"
                                min="0"
                                value={physical}
                                onFocus={(e) => e.currentTarget.select()}
                                onChange={(e) => {
                                  const parsed = e.target.value === '' ? 0 : parseInt(e.target.value, 10);
                                  handleUpdateAssetPhysicalQtyByFiscal(asset.assetId, isNaN(parsed) ? 0 : parsed);
                                }}
                                title="Editar aferição física (não impacta a acuracidade do conferente)"
                                className={`w-16 text-xs text-center font-bold rounded p-1 focus:outline-none focus:ring-1 focus:ring-indigo-500 mx-auto block border ${
                                  asset.fiscalEditedPhysical
                                    ? 'bg-indigo-50 border-indigo-400 text-indigo-900'
                                    : 'bg-slate-100 border-slate-300 text-slate-900 hover:bg-white'
                                }`}
                              />
                              {asset.fiscalEditedPhysical && (
                                <span className="text-[9px] font-bold text-indigo-700 mt-0.5 leading-tight whitespace-nowrap">
                                  Ajuste Fiscal ({asset.conferenteRePhysicalQty ?? asset.conferentePhysicalQty ?? 0})
                                </span>
                              )}
                              {(() => {
                                if (mappedCode !== '198214' && mappedCode !== '188006') return null;
                                if (physical > 0) return null;
                                const crateCode = mappedCode === '198214' ? '863059' : '188005';
                                const factor = mappedCode === '198214' ? 23 : 12;
                                const crateAsset = activeSession.assets.find(a => getAssetCode(a.assetId, a.assetName) === crateCode);
                                const cratePhysical = crateAsset ? (crateAsset.rePhysicalQty !== undefined ? crateAsset.rePhysicalQty : crateAsset.physicalQty) : 0;
                                if (cratePhysical <= 0) return null;
                                return (
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateAssetPhysicalQtyByFiscal(asset.assetId, cratePhysical * factor)}
                                    className="mt-0.5 text-[9px] font-extrabold text-amber-700 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded px-1.5 py-0.5 cursor-pointer whitespace-nowrap"
                                  >
                                    Auto x{factor} ({cratePhysical * factor})
                                  </button>
                                );
                              })()}
                            </div>

                            {/* Fiscal Input */}
                            <div className="flex flex-col items-center">
                              <span className="text-xxs font-bold text-slate-500 block uppercase mb-1">SALDO FISCAL</span>
                              <input
                                type="number"
                                min="0"
                                value={asset.fiscalQty ?? ''}
                                onChange={(e) => {
                                  const val = e.target.value === '' ? undefined : parseInt(e.target.value, 10);
                                  handleUpdateAssetFiscalQty(asset.assetId, val);
                                }}
                                className="w-16 text-xs text-center font-bold bg-white border border-slate-300 rounded p-1 focus:outline-none focus:ring-1 focus:ring-amber-500 mx-auto block"
                              />
                            </div>

                            {/* Comodato Input */}
                            <div className="flex flex-col items-center">
                              <span className="text-xxs font-bold text-amber-600 block uppercase mb-1">COMODATO</span>
                              <input
                                type="number"
                                min="0"
                                value={asset.comodatoQty ?? ''}
                                placeholder="0"
                                onChange={(e) => handleUpdateAssetComodatoQty(asset.assetId, Number(e.target.value) || 0)}
                                className="w-16 text-xs text-center font-bold bg-white border border-amber-300 rounded p-1 focus:outline-none focus:ring-1 focus:ring-amber-500 mx-auto block"
                              />
                            </div>

                            {/* Recolha Input */}
                            <div className="flex flex-col items-center">
                              <span className="text-xxs font-bold text-blue-600 block uppercase mb-1">RECOLHA</span>
                              <input
                                type="number"
                                min="0"
                                value={asset.recolhaQty ?? ''}
                                placeholder="0"
                                onChange={(e) => handleUpdateAssetRecolhaQty(asset.assetId, Number(e.target.value) || 0)}
                                className="w-16 text-xs text-center font-bold bg-white border border-blue-300 rounded p-1 focus:outline-none focus:ring-1 focus:ring-amber-500 mx-auto block"
                              />
                            </div>

                            {/* Discrepancy Display */}
                            <div className="flex flex-col items-center">
                              <span className="text-xxs font-bold text-slate-400 block uppercase mb-1">DIVERG.</span>
                              <span className={`font-mono text-xs font-bold px-2 py-0.5 rounded border block leading-normal w-full max-w-[110px] text-center ${diffColor}`}>
                                {diffLabel}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                  });
                })()}
                </div>
              </div>

              {/* Refugos dos Ativos de Giro Card */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
                <h3 className="font-sans font-bold text-base text-slate-900 border-b border-slate-100 pb-3 mb-4 flex items-center space-x-2">
                  <span className="bg-red-500 text-white text-xxs font-bold uppercase px-2 py-0.5 rounded-full">REFUGO</span>
                  <span>Refugos dos Ativos de Giro (Avariados em Rota)</span>
                </h3>

                {!activeSession.refugos || activeSession.refugos.length === 0 ? (
                  <div className="text-center py-8 bg-slate-50 rounded-lg text-slate-400 text-xs">
                    Nenhum item de refugo lançado pelo conferente.
                  </div>
                ) : (
                  <div className="space-y-4">
                    <p className="text-xs text-slate-500">
                      O conferente registrou os seguintes refugos/avarias. Faça a aferição dos itens por imagem utilizando a foto em tempo real abaixo:
                    </p>
                    <div className="border border-slate-100 rounded-lg overflow-x-auto shadow-xs">
                      <table className="min-w-full divide-y divide-slate-100 text-left">
                        <thead className="bg-slate-50">
                          <tr>
                            <th className="px-4 py-2 font-sans font-bold text-xxs text-slate-500 uppercase tracking-wider">Ativo</th>
                            <th className="px-4 py-2 font-sans font-bold text-xxs text-slate-500 uppercase tracking-wider text-center">Quantidade</th>
                            <th className="px-4 py-2 font-sans font-bold text-xxs text-slate-500 uppercase tracking-wider">Motivo da Avaria</th>
                            <th className="px-4 py-2 font-sans font-bold text-xxs text-slate-500 uppercase tracking-wider text-center">Foto (Tempo Real)</th>
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-slate-100">
                          {activeSession.refugos.map((refugo) => (
                            <tr key={refugo.id} className="hover:bg-slate-50 transition-colors">
                              <td className="px-4 py-2.5">
                                <span className="font-sans font-semibold text-slate-800 text-xs block">{refugo.assetName}</span>
                                <span className="font-mono text-[10px] text-slate-400">ID: {refugo.assetId}</span>
                              </td>
                              <td className="px-4 py-2.5 text-center font-mono text-xs font-bold text-red-600 bg-red-50/20">
                                {refugo.qty}
                              </td>
                              <td className="px-4 py-2.5 text-xs font-medium text-slate-700">
                                <span className="inline-block bg-orange-50 text-orange-700 text-[10px] font-bold px-2 py-0.5 rounded border border-orange-200">
                                  {refugo.reason}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 text-center">
                                {(() => {
                                  const displayPhotoUrl = refugo.photoId
                                    ? activeSessionPhotos.find(p => p.id === refugo.photoId)?.photoUrl
                                    : (refugo.photoUrl || activeSessionPhotos.find(p => p.itemCode === refugo.id || p.itemCode === refugo.assetId)?.photoUrl);
                                  return displayPhotoUrl ? (
                                    <div 
                                      className="relative inline-block w-12 h-12 rounded border border-slate-200 overflow-hidden bg-slate-100 shadow-3xs cursor-pointer group"
                                      onClick={() => setSelectedPhotoForPreview({
                                        id: refugo.id,
                                        auditId: activeSession.id,
                                        itemCode: refugo.assetId,
                                        itemName: `Refugo: ${refugo.assetName} (${refugo.reason})`,
                                        photoUrl: displayPhotoUrl,
                                        conferenteId: activeSession.conferenteId,
                                        driverId: activeSession.driverId,
                                        driverName: '',
                                        timestamp: new Date().toISOString(),
                                        type: 'refugo'
                                      })}
                                    >
                                      <img src={displayPhotoUrl} alt="Refugo" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                      <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[8px] text-white">
                                        Ver
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="text-[10px] text-slate-400 italic">Sem foto</span>
                                  );
                                })()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* Trocas e Reposições de PA Card */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
                <h3 className="font-sans font-bold text-base text-slate-900 border-b border-slate-100 pb-3 mb-4 flex items-center space-x-2">
                  <span className="bg-purple-600 text-white text-xxs font-bold uppercase px-2 py-0.5 rounded-full">TROCA</span>
                  <span>Trocas de PA</span>
                </h3>

                {!activeSession.exchanges || activeSession.exchanges.filter(e => e.type === 'TROCA').length === 0 ? (
                  <div className="text-center py-8 bg-slate-50 rounded-lg text-slate-400 text-xs">
                    Nenhuma troca registrada para esta rota.
                  </div>
                ) : (
                  <div className="space-y-4">
                    <p className="text-xs text-slate-500">
                      Itens de troca (avariados que retornaram na rota) registrados pelo conferente:
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="md:col-span-2 border border-slate-100 rounded-lg overflow-x-auto shadow-xs bg-white">
                        <table className="min-w-full divide-y divide-slate-100 text-left">
                          <thead className="bg-slate-50">
                            <tr>
                              <th className="px-4 py-2 font-sans font-bold text-xxs text-slate-500 uppercase tracking-wider">PA Produto</th>
                              <th className="px-4 py-2 font-sans font-bold text-xxs text-slate-500 uppercase tracking-wider text-center w-24">Qtd</th>
                            </tr>
                          </thead>
                          <tbody className="bg-white divide-y divide-slate-100">
                            {activeSession.exchanges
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
                                  </tr>
                                );
                              })}
                          </tbody>
                        </table>
                      </div>

                      <div className="border border-purple-100 rounded-xl bg-purple-50/20 p-4 space-y-2 flex flex-col justify-between">
                        <div>
                          <span className="text-[10px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full uppercase tracking-wider">Evidência Fotográfica</span>
                          <h5 className="font-sans font-bold text-slate-800 text-xs mt-2">Trocas Reunidas</h5>
                          <p className="text-[10px] text-slate-500 mt-1">Foto única com todos os itens de troca agrupados juntos.</p>
                        </div>

                        {(() => {
                          // Try unified photo first, fallback to any troca_reposicao photo
                          const exPhoto = activeSessionPhotos.find(p => p.itemCode === 'TROCAS_REUNIDAS' && p.type === 'troca_reposicao') ||
                                          activeSessionPhotos.find(p => p.type === 'troca_reposicao');
                          return exPhoto ? (
                            <div className="mt-2 text-center">
                              <div 
                                className="relative inline-block w-full h-32 rounded-lg border border-purple-200 overflow-hidden bg-slate-100 shadow-sm cursor-pointer group mx-auto"
                                onClick={() => setSelectedPhotoForPreview(exPhoto)}
                                title="Clique para ampliar"
                              >
                                <img src={exPhoto.photoUrl} alt="Trocas Reunidas" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-[10px] text-white">
                                  <span>Visualizar Foto</span>
                                  <span className="text-[8px] opacity-75 mt-0.5">(Clique para ampliar)</span>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="border border-dashed border-purple-200 rounded-lg p-4 text-center text-slate-400 text-xs bg-white/50">
                              Sem foto de evidência
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  </div>
                )}
              </div>

            </div>

            {/* RIGHT SIDEBAR: Actions & Impact Summary */}
            <div className="lg:col-span-5 xl:col-span-4 space-y-6 min-w-0">
              
              {/* Financial Balance Summary */}
              <div className="bg-slate-900 text-white rounded-xl shadow-md border border-slate-800 p-6">
                <h4 className="font-sans font-bold text-sm text-slate-200 border-b border-slate-800 pb-3 mb-4">
                  Resumo de Divergências
                </h4>

                {(() => {
                  const stats = getDiscrepancyTotals(activeSession);
                  const totalDiff = stats.missingCount + stats.surplusCount;
                  
                  return (
                    <div className="space-y-4">
                      {totalDiff === 0 ? (
                        <div className="bg-emerald-950/40 text-emerald-400 p-4 rounded-lg border border-emerald-800/50 text-center">
                          <ShieldCheck className="h-8 w-8 mx-auto mb-2" />
                          <p className="text-sm font-semibold">Tudo em Perfeita Ordem!</p>
                          <p className="text-xxs text-slate-400 mt-1">Nenhuma divergência de saldo físico vs fiscal.</p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {stats.missingCount > 0 && (
                            <div className="flex justify-between items-center text-xs">
                              <span className="text-slate-400">Total Faltas (Perdas):</span>
                              <span className="text-red-400 font-bold font-mono">
                                {stats.missingCount} itens
                              </span>
                            </div>
                          )}

                          {stats.surplusCount > 0 && (
                            <div className="flex justify-between items-center text-xs">
                              <span className="text-slate-400">Total Sobras (Sobrantes):</span>
                              <span className="text-amber-400 font-bold font-mono">
                                {stats.surplusCount} itens
                              </span>
                            </div>
                          )}

                          <div className="border-t border-slate-800 pt-3 mt-1 space-y-1">
                            {stats.missingCost > 0 && (
                              <div className="flex justify-between items-center text-sm font-semibold">
                                <span className="text-slate-400">Impacto (Prejuízo):</span>
                                <span className="text-red-400 font-mono">
                                  -R$ {(Number(stats.missingCost) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                </span>
                              </div>
                            )}

                            {stats.surplusCost > 0 && (
                              <div className="flex justify-between items-center text-sm font-semibold">
                                <span className="text-slate-400">Sobrantes (Ajuste):</span>
                                <span className="text-amber-400 font-mono">
                                  +R$ {(Number(stats.surplusCost) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* ALL EVIDENCE PHOTOS BLOCK */}
              <div className="bg-slate-900 text-white rounded-xl shadow-md border border-slate-800 p-6 space-y-4">
                <div className="border-b border-slate-800 pb-3 flex justify-between items-center">
                  <h4 className="font-sans font-bold text-sm text-slate-200">
                    Todas as Provas do Mapa
                  </h4>
                  <span className="text-[10px] bg-[#0f35a9] text-sky-200 px-2 py-0.5 rounded-full font-mono font-bold font-sans">
                    {activeSessionPhotos.length} fotos
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-2 max-h-[160px] overflow-y-auto pr-1">
                  {activeSessionPhotos.map((photo) => (
                    <div
                      key={photo.id}
                      onClick={() => setSelectedPhotoForPreview(photo)}
                      className="relative group aspect-square bg-slate-800 border border-slate-700 rounded overflow-hidden cursor-pointer hover:border-amber-500 transition-all shadow-2xs"
                      title={`${photo.itemName || 'Sem descrição'}`}
                    >
                      <img src={photo.photoUrl} alt={photo.itemName} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[8px] text-white font-sans text-center px-1">
                        Ver Prova
                      </div>
                    </div>
                  ))}
                  {activeSessionPhotos.length === 0 && (
                    <div className="col-span-4 text-center py-6 text-[10px] text-slate-500 italic">
                      Nenhuma foto vinculada a este mapa ainda.
                    </div>
                  )}
                </div>
              </div>

              {/* Action Operations */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 space-y-4">
                <h4 className="font-sans font-bold text-sm text-slate-800">
                  Operações e Observações
                </h4>

                <div>
                  <label className="block text-xxs font-bold text-slate-500 uppercase mb-1">
                    Parecer de Conciliação / Notas *
                  </label>
                  <textarea
                    rows={4}
                    placeholder="Descreva observações ou razões para divergências/reconferência..."
                    value={reconciliationNotes}
                    onChange={(e) => setReconciliationNotes(e.target.value)}
                    className="w-full text-xs bg-slate-50 border border-slate-200 rounded p-2 focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>

                <div className="space-y-2 pt-2">
                  <button
                    type="button"
                    disabled={isFinalizing}
                    onClick={handleFinalizeReconciliation}
                    className={`w-full text-white font-bold py-3 px-4 rounded-lg text-xs shadow-xs transition flex items-center justify-center space-x-2 ${
                      isFinalizing 
                        ? 'bg-slate-400 cursor-not-allowed' 
                        : 'bg-emerald-600 hover:bg-emerald-700 hover:shadow-md cursor-pointer'
                    }`}
                  >
                    {isFinalizing ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        <span>Processando Baixa & Gerando PDF...</span>
                      </>
                    ) : (
                      <>
                        <CheckSquare className="h-4 w-4" />
                        <span>Concluir e Dar Baixa</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isFinalizing}
                    onClick={handleRequestReconferencia}
                    className={`w-full text-red-700 font-bold py-2.5 px-4 rounded-lg text-xs border border-red-200 transition flex items-center justify-center space-x-2 ${
                      isFinalizing 
                        ? 'bg-slate-100/50 text-slate-400 border-slate-200 cursor-not-allowed' 
                        : 'bg-red-50 hover:bg-red-100 cursor-pointer'
                    }`}
                  >
                    <RefreshCw className="h-3.5 w-3.5 animate-spin-slow" />
                    <span>Solicitar Reconferência Física</span>
                  </button>
                </div>
              </div>

            </div>

          </div>
        </div>
      )}

      {/* Botão Flutuante da Calculadora de Garrafas */}
      <div className="fixed bottom-24 right-6 z-40 font-sans" id="bottle_calculator_fab_wrapper">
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

          <div className="space-y-3.5">
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Informe as garrafeiras para calcular automaticamente em garrafas (600ml Âmbar/Verde x24, 1L x12, 300ml x23).
            </p>

            {/* Garrafeira 600ml Âmbar */}
            <div className="space-y-1">
              <label className="text-[9px] font-bold text-slate-400 uppercase block font-sans">Garrafeira 600ML Âmbar (x24)</label>
              <div className="flex items-center space-x-2">
                <input
                  type="number"
                  min="0"
                  placeholder="Qtd"
                  value={calc600Ambar}
                  onChange={(e) => setCalc600Ambar(e.target.value === '' ? '' : Number(e.target.value))}
                  className="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500 w-full font-mono font-bold"
                />
                <span className="text-xs text-slate-400 font-bold shrink-0">➔</span>
                <div className="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs text-amber-400 font-mono font-extrabold w-28 text-center shrink-0">
                  {calc600Ambar !== '' ? calc600Ambar * 24 : 0} <span className="text-[9px] text-slate-400 uppercase font-sans font-bold">gf</span>
                </div>
              </div>
            </div>

            {/* Garrafeira 600ml Verde */}
            <div className="space-y-1">
              <label className="text-[9px] font-bold text-slate-400 uppercase block font-sans">Garrafeira 600ML Verde (x24)</label>
              <div className="flex items-center space-x-2">
                <input
                  type="number"
                  min="0"
                  placeholder="Qtd"
                  value={calc600Verde}
                  onChange={(e) => setCalc600Verde(e.target.value === '' ? '' : Number(e.target.value))}
                  className="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 w-full font-mono font-bold"
                />
                <span className="text-xs text-slate-400 font-bold shrink-0">➔</span>
                <div className="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs text-emerald-400 font-mono font-extrabold w-28 text-center shrink-0">
                  {calc600Verde !== '' ? calc600Verde * 24 : 0} <span className="text-[9px] text-slate-400 uppercase font-sans font-bold">gf</span>
                </div>
              </div>
            </div>

            {/* Garrafeira 1L */}
            <div className="space-y-1">
              <label className="text-[9px] font-bold text-slate-400 uppercase block font-sans">Garrafeira 1 Litro (x12)</label>
              <div className="flex items-center space-x-2">
                <input
                  type="number"
                  min="0"
                  placeholder="Qtd"
                  value={calc1L}
                  onChange={(e) => setCalc1L(e.target.value === '' ? '' : Number(e.target.value))}
                  className="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500 w-full font-mono font-bold"
                />
                <span className="text-xs text-slate-400 font-bold shrink-0">➔</span>
                <div className="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs text-amber-400 font-mono font-extrabold w-28 text-center shrink-0">
                  {calc1L !== '' ? calc1L * 12 : 0} <span className="text-[9px] text-slate-400 uppercase font-sans font-bold">gf</span>
                </div>
              </div>
            </div>

            {/* Garrafeira 300ml */}
            <div className="space-y-1">
              <label className="text-[9px] font-bold text-slate-400 uppercase block font-sans">Garrafeira 300ML (x23)</label>
              <div className="flex items-center space-x-2">
                <input
                  type="number"
                  min="0"
                  placeholder="Qtd"
                  value={calc300}
                  onChange={(e) => setCalc300(e.target.value === '' ? '' : Number(e.target.value))}
                  className="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500 w-full font-mono font-bold"
                />
                <span className="text-xs text-slate-400 font-bold shrink-0">➔</span>
                <div className="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs text-amber-400 font-mono font-extrabold w-28 text-center shrink-0">
                  {calc300 !== '' ? calc300 * 23 : 0} <span className="text-[9px] text-slate-400 uppercase font-sans font-bold">gf</span>
                </div>
              </div>
            </div>

            {/* Apply & Reset Buttons */}
            <div className="pt-2 space-y-2">
              {activeSession ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const has600Ambar = calc600Ambar !== '';
                      const has600Verde = calc600Verde !== '';
                      const ambarCrates = has600Ambar ? Math.max(0, Math.round(Number(calc600Ambar) || 0)) : 0;
                      const verdeCrates = has600Verde ? Math.max(0, Math.round(Number(calc600Verde) || 0)) : 0;

                      const updatedAssets = ensureNormalizedSessionAssets(activeSession.assets, activeAssets).map(asset => {
                        const code = getAssetCode(asset.assetId, asset.assetName);
                        let updatedFiscal = asset.fiscalQty;

                        if (has600Ambar || has600Verde) {
                          if (code === '899599') updatedFiscal = ambarCrates + verdeCrates;
                          else if (code === '27983' && has600Ambar) updatedFiscal = ambarCrates * 24;
                          else if (code === '786238' && has600Verde) updatedFiscal = verdeCrates * 24;
                        }
                        if (calc1L !== '') {
                          if (code === '188005') updatedFiscal = Number(calc1L);
                          else if (code === '188006') updatedFiscal = Number(calc1L) * 12;
                        }
                        if (calc300 !== '') {
                          if (code === '863059') updatedFiscal = Number(calc300);
                          else if (code === '198214') updatedFiscal = Number(calc300) * 23;
                        }

                        return { ...asset, fiscalQty: updatedFiscal };
                      });
                      setActiveSession({ ...activeSession, assets: updatedAssets });
                      alert('Quantidades aplicadas com sucesso no Saldo Fiscal!');
                    }}
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 py-1.5 px-2 rounded-lg text-[10px] font-bold uppercase transition cursor-pointer"
                  >
                    Aplicar Saldo Fiscal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const has600Ambar = calc600Ambar !== '';
                      const has600Verde = calc600Verde !== '';
                      const ambarCrates = has600Ambar ? Math.max(0, Math.round(Number(calc600Ambar) || 0)) : 0;
                      const verdeCrates = has600Verde ? Math.max(0, Math.round(Number(calc600Verde) || 0)) : 0;

                      const updatedAssets = ensureNormalizedSessionAssets(activeSession.assets, activeAssets).map(asset => {
                        const code = getAssetCode(asset.assetId, asset.assetName);
                        let newPhys: number | null = null;
                        if (has600Ambar || has600Verde) {
                          if (code === '899599') newPhys = ambarCrates + verdeCrates;
                          else if (code === '27983' && has600Ambar) newPhys = ambarCrates * 24;
                          else if (code === '786238' && has600Verde) newPhys = verdeCrates * 24;
                        }
                        if (calc1L !== '') {
                          if (code === '188005') newPhys = Math.max(0, Math.round(Number(calc1L) || 0));
                          else if (code === '188006') newPhys = Math.max(0, Math.round(Number(calc1L) || 0) * 12);
                        }
                        if (calc300 !== '') {
                          if (code === '863059') newPhys = Math.max(0, Math.round(Number(calc300) || 0));
                          else if (code === '198214') newPhys = Math.max(0, Math.round(Number(calc300) || 0) * 23);
                        }
                        if (newPhys === null) return asset;
                        const origPhysical = asset.conferentePhysicalQty !== undefined
                          ? asset.conferentePhysicalQty
                          : (Number(asset.physicalQty) || 0);
                        const origRePhysical = asset.fiscalEditedPhysical
                          ? asset.conferenteRePhysicalQty
                          : asset.rePhysicalQty;
                        return {
                          ...asset,
                          conferentePhysicalQty: origPhysical,
                          conferenteRePhysicalQty: origRePhysical,
                          fiscalEditedPhysical: true,
                          physicalQty: asset.rePhysicalQty !== undefined ? asset.physicalQty : newPhys,
                          rePhysicalQty: asset.rePhysicalQty !== undefined ? newPhys : undefined
                        };
                      });
                      setActiveSession({ ...activeSession, assets: updatedAssets });
                      alert('Quantidades aplicadas no Físico (sem impactar a acuracidade do conferente)!');
                    }}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white py-1.5 px-2 rounded-lg text-[10px] font-bold uppercase transition cursor-pointer"
                  >
                    Aplicar Físico
                  </button>
                </div>
              ) : (
                <div className="w-full text-center text-[10px] text-slate-500 py-1 font-sans">
                  Abra uma rota para aplicar na conciliação
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setCalc600Ambar('');
                  setCalc600Verde('');
                  setCalc1L('');
                  setCalc300('');
                }}
                className="w-full bg-slate-800 hover:bg-slate-750 text-slate-300 py-1.5 rounded-lg text-[10px] font-bold uppercase transition cursor-pointer"
              >
                Limpar Campos
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo Preview Modal with Premium Zoom Controls */}
      {selectedPhotoForPreview && (
        <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-center p-4 bg-black/95 backdrop-blur-md animate-fade-in">
          <div className="absolute top-4 right-4 flex items-center space-x-3 z-50">
            {/* Zoom controls */}
            <div className="bg-slate-900/90 border border-slate-700 rounded-lg p-1 flex items-center space-x-1 shadow-lg text-white">
              <button
                type="button"
                onClick={() => setSelectedPhotoScale(s => Math.max(s - 0.25, 0.5))}
                className="p-1.5 hover:bg-slate-800 rounded font-bold text-sm h-8 w-8 flex items-center justify-center cursor-pointer transition"
                title="Zoom Out"
              >
                -
              </button>
              <span className="px-2 font-mono text-xs font-bold w-12 text-center">{Math.round(selectedPhotoScale * 100)}%</span>
              <button
                type="button"
                onClick={() => setSelectedPhotoScale(s => Math.min(s + 0.25, 4))}
                className="p-1.5 hover:bg-slate-800 rounded font-bold text-sm h-8 w-8 flex items-center justify-center cursor-pointer transition"
                title="Zoom In"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => setSelectedPhotoScale(1)}
                className="px-2 py-1 hover:bg-slate-800 rounded font-bold text-xs cursor-pointer transition"
                title="Reset Zoom"
              >
                1x
              </button>
            </div>
            <button
              type="button"
              onClick={() => { setSelectedPhotoForPreview(null); setSelectedPhotoScale(1); }}
              className="bg-red-600 hover:bg-red-700 text-white rounded-lg px-3 py-1.5 text-xs font-bold uppercase transition cursor-pointer font-sans"
            >
              Fechar [X]
            </button>
          </div>

          {/* Zoomable Container */}
          <div className="w-full h-full flex items-center justify-center overflow-auto p-4 cursor-zoom-in">
            <div 
              className="transition-transform duration-100 ease-out flex items-center justify-center"
              style={{ transform: `scale(${selectedPhotoScale})` }}
            >
              <img
                src={selectedPhotoForPreview.photoUrl}
                alt={selectedPhotoForPreview.itemName}
                className="max-h-[85vh] max-w-[90vw] object-contain rounded-lg shadow-2xl border border-slate-800 bg-slate-950"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>

          {/* Bottom Metabar */}
          <div className="absolute bottom-4 left-4 right-4 bg-slate-950/85 border border-slate-800 text-white p-3.5 rounded-xl max-w-2xl mx-auto flex flex-col space-y-1.5 text-center font-sans">
            <div className="font-bold text-xs uppercase tracking-wider">{selectedPhotoForPreview.itemName || 'Evidência de Retorno'}</div>
            <div className="text-[10px] text-slate-400 font-mono">
              Código / Ativo: <span className="bg-slate-800 px-1.5 py-0.5 rounded font-bold text-white border border-slate-700">{selectedPhotoForPreview.itemCode}</span> 
              <span className="mx-2">|</span> 
              Categoria: <span className="uppercase text-slate-300">
                {selectedPhotoForPreview.type === 'produto' ? 'PA' : 
                 selectedPhotoForPreview.type === 'refugo' ? 'Refugo/Avaria' : 
                 selectedPhotoForPreview.type === 'troca_reposicao' ? 'Troca/Reposição' : 'AG'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Custom Confirmation Modal */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in" id="custom_confirm_modal_fiscal">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center space-x-3 text-amber-600">
              <div className="p-2 bg-amber-50 rounded-lg">
                <AlertCircle className="h-5 w-5 text-amber-600 animate-bounce" />
              </div>
              <h3 className="font-sans font-bold text-slate-950 text-sm">{confirmModal.title}</h3>
            </div>
            
            <p className="text-xs text-slate-600 leading-relaxed">
              {confirmModal.message}
            </p>
            
            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  confirmCallbackRef.current = null;
                  setConfirmModal(prev => ({ ...prev, isOpen: false }));
                }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xxs font-bold rounded-lg transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const cb = confirmCallbackRef.current;
                  confirmCallbackRef.current = null;
                  setConfirmModal({ isOpen: false, title: '', message: '' });
                  if (cb) cb();
                }}
                className="px-4 py-2 bg-[#0f35a9] hover:bg-[#0c2a86] text-white text-xxs font-bold rounded-lg transition shadow-3xs"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Reset Platform Modal (Avoids native prompt blocks in iframe) */}
      {showResetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs animate-fade-in" id="custom_reset_platform_modal">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-center space-x-3 text-red-600">
              <div className="p-2 bg-red-50 rounded-lg">
                <Trash2 className="h-5 w-5 text-red-600" />
              </div>
              <div>
                <h3 className="font-sans font-bold text-slate-950 text-sm uppercase tracking-wide">Zerar Todos os Dados</h3>
                <p className="text-[10px] text-slate-400 font-medium">Ação de Segurança de Alta Categoria</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Esta ação irá deletar permanentemente todos os mapas importados, históricos de conferência, previsões de chegada, alertas e fotos registradas de sobras e avarias. <strong>Esta ação não pode ser desfeita.</strong>
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Senha Master de Segurança:</label>
                <input
                  type="password"
                  placeholder="Digite a senha master (ex: !Bud0102)"
                  value={resetPassword}
                  onChange={(e) => {
                    setResetPassword(e.target.value);
                    setResetError('');
                  }}
                  className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-red-500 font-mono"
                />
              </div>

              {resetError && (
                <div className="text-[10px] text-red-600 font-bold bg-red-50 p-2 rounded border border-red-100 flex items-center gap-1">
                  <AlertCircle className="h-3 w-3 shrink-0" />
                  <span>{resetError}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xxs font-bold rounded-lg transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (resetPassword !== '!Bud0102') {
                    setResetError("Senha de segurança incorreta! Acesso não autorizado.");
                    return;
                  }
                  
                  // Run actual reset
                  onResetPlatformData(true);
                  setShowResetModal(false);
                  
                  // Show custom toast alert or custom dialog, here we use our alert framework or state
                  alert("Todos os dados operacionais foram reiniciados com sucesso!");
                }}
                className="px-4 py-2 bg-red-600 hover:bg-red-750 text-white text-xxs font-bold rounded-lg transition shadow-3xs hover:shadow-sm"
              >
                Autorizar e Zerar Banco
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Backup PDF Modal */}
      {showBackupModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4 no-print" id="backup_pdf_modal">
          <div className="bg-white rounded-2xl max-w-5xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200">
            {/* Header */}
            <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <h3 className="font-sans font-extrabold text-slate-900 text-lg uppercase tracking-tight">Exportação de Relatório & Backup de Histórico</h3>
                <p className="text-xs text-slate-500 mt-0.5">Filtre os dados por mês para exportar o arquivo em PDF com todas as evidências fotográficas antes do reset.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowBackupModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition"
              >
                <XCircle className="h-6 w-6" />
              </button>
            </div>

            {/* Filters bar */}
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-4 items-center">
              <div className="flex items-center space-x-2">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Período (Mês):</span>
                <select
                  value={backupMonthFilter}
                  onChange={(e) => setBackupMonthFilter(e.target.value)}
                  className="text-xs p-1.5 bg-white border border-slate-200 rounded-md font-sans focus:outline-none"
                >
                  <option value="all">Todos os meses</option>
                  <option value="0">Janeiro</option>
                  <option value="1">Fevereiro</option>
                  <option value="2">Março</option>
                  <option value="3">Abril</option>
                  <option value="4">Maio</option>
                  <option value="5">Junho</option>
                  <option value="6">Julho</option>
                  <option value="7">Agosto</option>
                  <option value="8">Setembro</option>
                  <option value="9">Outubro</option>
                  <option value="10">Novembro</option>
                  <option value="11">Dezembro</option>
                </select>
              </div>

              <div className="flex items-center space-x-2">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Status:</span>
                <select
                  value={backupStatusFilter}
                  onChange={(e) => setBackupStatusFilter(e.target.value)}
                  className="text-xs p-1.5 bg-white border border-slate-200 rounded-md font-sans focus:outline-none"
                >
                  <option value="all">Todos os status</option>
                  <option value="ok">100% OK</option>
                  <option value="divergente">Divergentes</option>
                </select>
              </div>

              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-750 text-white text-xs font-bold uppercase rounded-lg transition shadow-sm flex items-center space-x-1.5 cursor-pointer"
                >
                  <FileText className="h-4 w-4" />
                  <span>Gerar PDF / Imprimir</span>
                </button>
              </div>
            </div>

            {/* Scrollable Preview Area */}
            <div className="flex-1 overflow-y-auto p-6 bg-slate-100" id="backup_preview_area">
              <p className="text-xxs text-slate-400 font-mono uppercase mb-3 text-center">Pré-visualização do Relatório Oficial (Estilo de Impressão A4)</p>

              {/* REPORT CONTAINER FOR PRINT */}
              <div id="backup-print-report" className="bg-white p-8 md:p-12 shadow-md max-w-4xl mx-auto space-y-12 text-slate-900 border border-slate-200">
                
                {/* CSS Injected specifically for print layout overrides */}
                <style>{`
                  @media print {
                    body * {
                      visibility: hidden;
                    }
                    #backup-print-report, #backup-print-report * {
                      visibility: visible;
                    }
                    #backup-print-report {
                      position: absolute;
                      left: 0;
                      top: 0;
                      width: 100%;
                      box-shadow: none !important;
                      border: none !important;
                      padding: 0 !important;
                      margin: 0 !important;
                    }
                    .no-print {
                      display: none !important;
                    }
                    .page-break {
                      page-break-before: always;
                      break-inside: avoid;
                    }
                    .break-inside-avoid {
                      break-inside: avoid;
                    }
                  }
                `}</style>

                {/* COVER PAGE */}
                <div className="border-4 border-slate-900 p-8 space-y-10 flex flex-col justify-between min-h-[650px]">
                  <div className="text-center space-y-4">
                    <span className="text-xs font-mono uppercase tracking-widest text-slate-500 block">Pau Brasil Distribuidora de Bebidas Ltda</span>
                    <h1 className="text-3xl font-sans font-extrabold tracking-tight text-slate-900 uppercase">Relatório Consolidado de Fechamento de Mapas</h1>
                    <div className="h-1 w-24 bg-red-600 mx-auto"></div>
                    <p className="text-xs text-slate-500 font-sans max-w-md mx-auto">
                      Backup oficial de auditoria, conciliação de ativos de giro, controles de refugo e evidências fotográficas.
                    </p>
                  </div>

                  {/* Summary Stats Table */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-4">
                    <h4 className="text-xs font-bold font-mono uppercase tracking-wider text-slate-700 text-center border-b border-slate-200 pb-2">Metadados e Estatísticas do Período</h4>
                    <div className="grid grid-cols-2 gap-4 text-xs">
                      <div>
                        <span className="text-slate-400 block uppercase font-mono text-[9px]">Filtro de Período</span>
                        <strong className="text-slate-800 text-sm">
                          {backupMonthFilter === 'all' ? 'Todos os meses' : [
                            'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
                            'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
                          ][parseInt(backupMonthFilter)]}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block uppercase font-mono text-[9px]">Status de Baixa</span>
                        <strong className="text-slate-800 text-sm">
                          {backupStatusFilter === 'all' ? 'Todos os status' : backupStatusFilter === 'ok' ? '100% OK' : 'Apenas Divergentes'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block uppercase font-mono text-[9px]">Total de Mapas Finalizados</span>
                        <strong className="text-slate-900 text-base font-mono">
                          {audits.filter(audit => {
                            const isCompleted = audit.status === 'finalizado_ok' || audit.status === 'finalizado_divergente';
                            if (!isCompleted) return false;
                            if (backupMonthFilter !== 'all') {
                              const dateObj = new Date(audit.arrivalDate || audit.endTime || Date.now());
                              if (dateObj.getMonth().toString() !== backupMonthFilter) return false;
                            }
                            if (backupStatusFilter !== 'all') {
                              if (backupStatusFilter === 'ok' && audit.status !== 'finalizado_ok') return false;
                              if (backupStatusFilter === 'divergente' && audit.status !== 'finalizado_divergente') return false;
                            }
                            return true;
                          }).length} mapas
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block uppercase font-mono text-[9px]">Saldo OK / Divergente</span>
                        <strong className="text-slate-900 text-base font-mono">
                          {audits.filter(audit => {
                            const isCompleted = audit.status === 'finalizado_ok' || audit.status === 'finalizado_divergente';
                            if (!isCompleted) return false;
                            if (backupMonthFilter !== 'all') {
                              const dateObj = new Date(audit.arrivalDate || audit.endTime || Date.now());
                              if (dateObj.getMonth().toString() !== backupMonthFilter) return false;
                            }
                            return audit.status === 'finalizado_ok';
                          }).length} OK / {audits.filter(audit => {
                            const isCompleted = audit.status === 'finalizado_ok' || audit.status === 'finalizado_divergente';
                            if (!isCompleted) return false;
                            if (backupMonthFilter !== 'all') {
                              const dateObj = new Date(audit.arrivalDate || audit.endTime || Date.now());
                              if (dateObj.getMonth().toString() !== backupMonthFilter) return false;
                            }
                            return audit.status === 'finalizado_divergente';
                          }).length} DIV
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block uppercase font-mono text-[9px]">Apurado em</span>
                        <strong className="text-slate-700 font-mono">{new Date().toLocaleString('pt-BR')}</strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block uppercase font-mono text-[9px]">Responsável</span>
                        <strong className="text-slate-700">{currentUser.name} ({currentUser.role.toUpperCase()})</strong>
                      </div>
                    </div>
                  </div>

                  {/* Certificate Footer */}
                  <div className="space-y-6 pt-6 border-t border-slate-200 text-center">
                    <p className="text-[10px] text-slate-500 italic">
                      Este documento certifica a exportação completa de todo o banco de dados antes da rotina de limpeza e manutenção programada da plataforma. As assinaturas abaixo conferem autenticidade ao processo de acerto.
                    </p>
                    <div className="grid grid-cols-3 gap-4 pt-4">
                      <div className="space-y-1">
                        <div className="border-t border-slate-300 pt-1.5 text-[9px] font-bold text-slate-600 uppercase">Conferente / Auxiliar</div>
                      </div>
                      <div className="space-y-1">
                        <div className="border-t border-slate-300 pt-1.5 text-[9px] font-bold text-slate-600 uppercase">Fiscal de Retorno</div>
                      </div>
                      <div className="space-y-1">
                        <div className="border-t border-slate-300 pt-1.5 text-[9px] font-bold text-slate-600 uppercase">Gestor de Logística</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* INDIVIDUAL MAP DETAILS */}
                {audits.filter(audit => {
                  const isCompleted = audit.status === 'finalizado_ok' || audit.status === 'finalizado_divergente';
                  if (!isCompleted) return false;

                  if (backupMonthFilter !== 'all') {
                    const dateObj = new Date(audit.arrivalDate || audit.endTime || Date.now());
                    if (dateObj.getMonth().toString() !== backupMonthFilter) {
                      return false;
                    }
                  }

                  if (backupStatusFilter !== 'all') {
                    if (backupStatusFilter === 'ok' && audit.status !== 'finalizado_ok') return false;
                    if (backupStatusFilter === 'divergente' && audit.status !== 'finalizado_divergente') return false;
                  }

                  return true;
                }).map((audit, index) => {
                  const auditPhotos = backupPhotos.filter(p => p.auditId === audit.id);
                  const isOk = audit.status === 'finalizado_ok';
                  
                  const fmtDate = (iso?: string) => {
                    if (!iso) return 'N/A';
                    try {
                      const d = new Date(iso);
                      return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
                    } catch {
                      return iso;
                    }
                  };

                  return (
                    <div key={audit.id} className="page-break space-y-6 border-t-2 border-slate-300 pt-8">
                      {/* Map Header Block */}
                      <div className="flex justify-between items-start bg-slate-50 p-4 border border-slate-200 rounded-xl">
                        <div>
                          <span className="text-[10px] bg-slate-200 text-slate-800 font-bold px-2 py-0.5 rounded font-mono">REGISTRO #{index + 1}</span>
                          <h2 className="font-sans font-extrabold text-xl tracking-tight text-slate-900 mt-1 uppercase">Mapa de Rota: {audit.routeMap}</h2>
                          <p className="text-xxs font-mono text-slate-500 mt-0.5">ID Único: {audit.id} • Placa: {audit.plate}</p>
                        </div>
                        <div className="text-right">
                          <span className={`inline-block text-[10px] font-bold uppercase px-3 py-1 rounded-full ${isOk ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-red-100 text-red-800 border border-red-200'}`}>
                            {isOk ? '● 100% OK' : '● DIVERGENTE'}
                          </span>
                          <span className="block text-[10px] text-slate-500 mt-1">Status da Baixa</span>
                        </div>
                      </div>

                      {/* Map info grid */}
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs border-b border-slate-100 pb-4">
                        <div>
                          <span className="text-slate-400 block uppercase font-mono text-[8px]">Condutor (Motorista)</span>
                          <strong className="text-slate-800">{drivers.find(d => d.id === audit.driverId)?.name || audit.driverId}</strong>
                        </div>
                        <div>
                          <span className="text-slate-400 block uppercase font-mono text-[8px]">Ajudante</span>
                          <strong className="text-slate-800">{audit.helperId ? (drivers.find(d => d.id === audit.helperId)?.name || audit.helperId) : 'N/A'}</strong>
                        </div>
                        <div>
                          <span className="text-slate-400 block uppercase font-mono text-[8px]">Data de Entrada</span>
                          <strong className="text-slate-800 font-mono">{fmtDate(audit.arrivalDate)}</strong>
                        </div>
                        <div>
                          <span className="text-slate-400 block uppercase font-mono text-[8px]">Data da Baixa</span>
                          <strong className="text-slate-800 font-mono">{fmtDate(audit.endTime)}</strong>
                        </div>
                      </div>

                      {/* Reconciliation Notes */}
                      {audit.reconciliationNotes && (
                        <div className="bg-amber-50 p-3 rounded-lg border border-amber-150 text-xs text-slate-800">
                          <span className="font-bold text-amber-900 block font-mono text-[10px] uppercase">Observações da Conciliação Fiscal:</span>
                          <p className="mt-0.5">{audit.reconciliationNotes}</p>
                        </div>
                      )}

                      {/* Product discrepancies table */}
                      <div className="space-y-2 break-inside-avoid">
                        <span className="text-[10px] font-bold text-slate-600 uppercase font-mono block font-sans">Detalhamento de Produtos (PAs)</span>
                        <div className="overflow-x-auto border border-slate-200 rounded-lg">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="bg-slate-50 text-slate-500 font-mono text-[9px] uppercase border-b border-slate-200">
                                <th className="p-2">Código</th>
                                <th className="p-2">Produto</th>
                                <th className="p-2 text-right">Físico</th>
                                <th className="p-2 text-right">Fiscal</th>
                                <th className="p-2 text-right">Comodato</th>
                                <th className="p-2 text-right">Recolha</th>
                                <th className="p-2 text-right">Divergência</th>
                              </tr>
                            </thead>
                            <tbody>
                              {audit.items.map(item => {
                                const physical = item.rePhysicalQty !== undefined ? item.rePhysicalQty : item.physicalQty;
                                const fiscal = item.fiscalQty ?? 0;
                                const comodato = item.comodatoQty ?? 0;
                                const recolha = item.recolhaQty ?? 0;
                                const diff = (physical + comodato - recolha) - fiscal;
                                
                                return (
                                  <tr key={item.productCode} className="border-b border-slate-100 last:border-0">
                                    <td className="p-2 font-mono text-[10px] text-slate-500">{item.productCode}</td>
                                    <td className="p-2 font-medium text-slate-800">{products.find(p => p.code === item.productCode)?.description || item.productCode}</td>
                                    <td className="p-2 text-right font-mono">{physical}</td>
                                    <td className="p-2 text-right font-mono">{fiscal}</td>
                                    <td className="p-2 text-right font-mono">{comodato || '-'}</td>
                                    <td className="p-2 text-right font-mono">{recolha || '-'}</td>
                                    <td className={`p-2 text-right font-mono font-bold ${diff === 0 ? 'text-slate-400' : diff > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                                      {diff === 0 ? '-' : diff > 0 ? `+${diff}` : diff}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Asset discrepancies table */}
                      <div className="space-y-2 break-inside-avoid">
                        <span className="text-[10px] font-bold text-slate-600 uppercase font-mono block font-sans">Conciliação de Ativos de Giro</span>
                        <div className="overflow-x-auto border border-slate-200 rounded-lg">
                          <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="bg-slate-50 text-slate-500 font-mono text-[9px] uppercase border-b border-slate-200">
                              <th className="p-2">Ativo</th>
                              <th className="p-2 text-right">Físico</th>
                              <th className="p-2 text-right">Fiscal</th>
                              <th className="p-2 text-right">Comodato</th>
                              <th className="p-2 text-right">Recolha</th>
                              <th className="p-2 text-right">Saldo Final</th>
                            </tr>
                          </thead>
                          <tbody>
                            {audit.assets.map(asset => {
                              const physical = asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty;
                              const fiscal = asset.fiscalQty ?? 0;
                              const comodato = asset.comodatoQty ?? 0;
                              const recolha = asset.recolhaQty ?? 0;
                              const diff = physical - fiscal + comodato - recolha;

                              const isExempt = isExemptAsset(asset.assetId, asset.assetName);

                              return (
                                <tr key={asset.assetId} className="border-b border-slate-100 last:border-0">
                                  <td className="p-2">
                                    <div className="font-medium text-slate-800 uppercase text-[11px]">{asset.assetName || getAssetCanonicalName(getAssetCode(asset.assetId, asset.assetName))}</div>
                                    <div className="font-mono text-[9px] text-slate-400">{getAssetCode(asset.assetId, asset.assetName)}</div>
                                  </td>
                                  <td className="p-2 text-right font-mono">{physical}</td>
                                  <td className="p-2 text-right font-mono">{fiscal}</td>
                                  <td className="p-2 text-right font-mono">{comodato}</td>
                                  <td className="p-2 text-right font-mono">{recolha}</td>
                                  <td className={`p-2 text-right font-mono font-bold ${diff === 0 ? 'text-slate-400' : diff > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                                    {diff === 0 ? 'OK' : diff > 0 ? `Sobra +${diff}` : `Falta ${diff}`}
                                    {isExempt && diff !== 0 && (
                                      <span className="block text-[8px] text-indigo-500 font-sans uppercase font-normal">* Isento (Chapatex/Pallet)</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                        </div>
                      </div>

                      {/* Blitz and Refugos Block */}
                      {(audit.blitzBoxesChecked !== undefined || (audit.refugos && audit.refugos.length > 0)) && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 break-inside-avoid">
                          {/* Blitz info */}
                          {audit.blitzBoxesChecked !== undefined && (
                            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-2">
                              <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider font-mono block">⚡ Resultados da Blitz de Refugo</span>
                              <div className="text-xs space-y-1 font-sans">
                                <div>Status: <strong>Realizada com Sucesso</strong></div>
                                <div>Caixas vistoriadas: <strong className="font-mono">{audit.blitzBoxesChecked} cx</strong></div>
                                <div>Avarias / Refugos encontrados: <strong className="font-mono text-red-600">{audit.blitzAvariasFound || 0} un</strong></div>
                              </div>
                            </div>
                          )}

                          {/* Refugos list */}
                          {audit.refugos && audit.refugos.length > 0 && (
                            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-2">
                              <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider font-mono block">📋 Motivos de Refugos Registrados</span>
                              <div className="text-xs space-y-1 max-h-[120px] overflow-y-auto font-sans">
                                {audit.refugos.map((ref, idx) => (
                                  <div key={idx} className="flex justify-between border-b border-slate-100 last:border-0 pb-1 pt-1">
                                    <span className="text-slate-700">{ref.assetName} - <span className="font-bold uppercase text-[9px] text-slate-500">{ref.reason}</span></span>
                                    <strong className="font-mono text-red-600">{ref.qty} un</strong>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Photo evidence render */}
                      {auditPhotos.length > 0 ? (
                        <div className="space-y-3 break-inside-avoid">
                          <span className="text-[10px] font-bold text-slate-600 uppercase font-mono block">Evidências Fotográficas do Mapa ({auditPhotos.length})</span>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                            {auditPhotos.map((photo) => (
                              <div key={photo.id} className="border border-slate-200 rounded-xl p-2 bg-white flex flex-col justify-between space-y-2">
                                <div className="aspect-square bg-slate-100 rounded-lg overflow-hidden relative border border-slate-100">
                                  <img src={photo.photoUrl} alt="Evidência" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                </div>
                                <div className="text-[9px] leading-tight space-y-0.5 font-sans">
                                  <div className="font-bold text-slate-800 truncate">{photo.itemName}</div>
                                  <div className="text-slate-500 truncate">Categoria: {photo.type.toUpperCase()}</div>
                                  <div className="text-slate-400 font-mono text-[8px]">{fmtDate(photo.timestamp)}</div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2 break-inside-avoid border border-slate-200 rounded-xl p-4 bg-slate-50">
                          <span className="text-[10px] font-bold text-slate-500 uppercase font-mono block">Evidências Fotográficas (PA / AG / Refugos):</span>
                          <div className="flex items-start space-x-2.5">
                            <div className="p-1.5 bg-amber-500/10 text-amber-600 rounded-lg shrink-0 mt-0.5">
                              <Folder className="h-4 w-4" />
                            </div>
                            <div className="space-y-1">
                              <span className="text-xs font-bold text-slate-700 uppercase block font-sans">
                                Fotos Arquivadas no PDF Oficial
                              </span>
                              <p className="text-xxs text-slate-500 font-medium">
                                Para otimizar o banco de dados da plataforma, as evidências fotográficas foram limpas e estão consolidadas diretamente no PDF de controle gerado no momento do fechamento. O relatório contendo as fotos está salvo no diretório de rede compartilhado:
                              </p>
                              <div className="bg-white border border-slate-200 rounded-lg p-2 flex items-center justify-between gap-2.5 mt-1">
                                <span className="font-mono text-[9px] text-slate-600 select-all font-semibold">
                                  P:\Guarabira\2026\04.LOGISTICA\ARMAZÉM\3.0 ACURACIDADE\3.1 PACOTE PREJUIZO\FALTAS EM ROTA\RETORNO DE ROTA
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {audits.filter(audit => {
                  const isCompleted = audit.status === 'finalizado_ok' || audit.status === 'finalizado_divergente';
                  if (!isCompleted) return false;

                  if (backupMonthFilter !== 'all') {
                    const dateObj = new Date(audit.arrivalDate || audit.endTime || Date.now());
                    if (dateObj.getMonth().toString() !== backupMonthFilter) {
                      return false;
                    }
                  }

                  if (backupStatusFilter !== 'all') {
                    if (backupStatusFilter === 'ok' && audit.status !== 'finalizado_ok') return false;
                    if (backupStatusFilter === 'divergente' && audit.status !== 'finalizado_divergente') return false;
                  }

                  return true;
                }).length === 0 && (
                  <div className="text-center py-20 text-slate-400 italic border border-dashed border-slate-200 rounded-2xl">
                    Nenhum registro de mapa encontrado para os filtros selecionados.
                  </div>
                )}

              </div>
            </div>

            {/* Footer */}
            <div className="p-6 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                Total de mapas selecionados: <strong className="text-slate-900 font-mono">
                  {audits.filter(audit => {
                    const isCompleted = audit.status === 'finalizado_ok' || audit.status === 'finalizado_divergente';
                    if (!isCompleted) return false;

                    if (backupMonthFilter !== 'all') {
                      const dateObj = new Date(audit.arrivalDate || audit.endTime || Date.now());
                      if (dateObj.getMonth().toString() !== backupMonthFilter) {
                        return false;
                      }
                    }

                    if (backupStatusFilter !== 'all') {
                      if (backupStatusFilter === 'ok' && audit.status !== 'finalizado_ok') return false;
                      if (backupStatusFilter === 'divergente' && audit.status !== 'finalizado_divergente') return false;
                    }

                    return true;
                  }).length}
                </strong>
              </span>
              <div className="flex space-x-2">
                <button
                  type="button"
                  onClick={() => setShowBackupModal(false)}
                  className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold uppercase rounded-lg transition"
                >
                  Fechar Visualização
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-750 text-white text-xs font-bold uppercase rounded-lg transition shadow-sm flex items-center space-x-1 cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Imprimir / Salvar PDF</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. MODAL DIALOG COMPACTO PARA DETALHES DO PROCESSO */}
      {selectedHistoryAudit && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-3xl w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            
            {/* Header */}
            <div className="bg-slate-900 text-white p-5 flex flex-wrap justify-between items-center gap-3">
              <div className="flex items-center space-x-2.5">
                <div className="bg-amber-500 text-slate-950 p-1.5 rounded">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="font-sans font-extrabold text-sm sm:text-base leading-tight">
                    Detalhamento do Mapa {selectedHistoryAudit.routeMap}
                  </h4>
                  <p className="text-[10px] text-slate-400 font-mono">
                    Placa: {selectedHistoryAudit.plate} • Chegada: {new Date(selectedHistoryAudit.arrivalDate + 'T00:00:00').toLocaleDateString('pt-BR')}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadSingleAuditPDF(selectedHistoryAudit)}
                  className="flex items-center space-x-1.5 bg-red-600 hover:bg-red-500 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition shadow-sm cursor-pointer border border-red-500"
                  title="Baixar Relatório PDF Oficial deste Mapa"
                >
                  <FileText className="h-3.5 w-3.5 text-white" />
                  <span>Baixar PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadSingleAuditExcel(selectedHistoryAudit)}
                  className="flex items-center space-x-1.5 bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition shadow-sm cursor-pointer border border-emerald-500"
                  title="Baixar Planilha Excel deste Mapa"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-white" />
                  <span>Baixar Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadSingleAuditJSON(selectedHistoryAudit)}
                  className="flex items-center space-x-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition shadow-sm cursor-pointer border border-indigo-500"
                  title="Baixar Arquivo JSON deste Mapa"
                >
                  <FileJson className="h-3.5 w-3.5 text-white" />
                  <span>Baixar JSON</span>
                </button>
                <button 
                  onClick={() => setSelectedHistoryAudit(null)}
                  className="bg-slate-800 hover:bg-slate-700 text-white p-1 px-2.5 rounded-lg transition text-xs font-bold font-mono border border-slate-700 cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>

            {/* Content */}
            <div className="p-6 overflow-y-auto space-y-6">
              
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <span className="text-[9px] text-slate-400 font-bold block uppercase">Motorista</span>
                  <span className="text-xs font-semibold text-slate-800 block truncate">{getDriverName(selectedHistoryAudit.driverId)}</span>
                </div>
                <div>
                  <span className="text-[9px] text-slate-400 font-bold block uppercase">Ajudante</span>
                  <span className="text-xs font-semibold text-slate-800 block truncate">{getHelperName(selectedHistoryAudit.helperId)}</span>
                </div>
                <div>
                  <span className="text-[9px] text-slate-400 font-bold block uppercase">Duração</span>
                  <span className="text-xs font-semibold text-slate-800 block font-mono">{getDurationText(selectedHistoryAudit.startTime, selectedHistoryAudit.endTime)}</span>
                </div>
                <div>
                  <span className="text-[9px] text-slate-400 font-bold block uppercase">Tempo em Rota</span>
                  {(() => {
                    const daysOnRoute = getDaysOnRoute(selectedHistoryAudit);
                    return (
                      <span className="text-xs font-bold text-amber-700 block font-sans">
                        {daysOnRoute !== null ? `${daysOnRoute} ${daysOnRoute === 1 ? 'dia' : 'dias'}` : 'N/A'}
                      </span>
                    );
                  })()}
                </div>
                <div>
                  <span className="text-[9px] text-slate-400 font-bold block uppercase">Status Fiscal</span>
                  <span className={`text-[9px] font-bold uppercase block ${selectedHistoryAudit.status === 'finalizado_ok' ? 'text-emerald-600' : 'text-red-600'}`}>
                    {selectedHistoryAudit.status === 'finalizado_ok' ? '● 100% OK' : '● Divergente'}
                  </span>
                </div>
              </div>

              {/* Products */}
              {selectedHistoryAudit.items && selectedHistoryAudit.items.filter(item => item.physicalQty > 0 || (item.rePhysicalQty !== undefined && item.rePhysicalQty > 0)).length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-bold text-slate-800 uppercase block font-sans">
                    Produtos Acabados (PA)
                  </span>
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-100 text-slate-500 font-bold border-b border-slate-200 font-mono text-[10px]">
                        <tr>
                          <th className="p-2.5">Código / Item</th>
                          <th className="p-2.5 text-center">Contagem Física</th>
                          <th className="p-2.5 text-center">Saldo Fiscal</th>
                          <th className="p-2.5 text-center">Comodato</th>
                          <th className="p-2.5 text-center">Recolha</th>
                          <th className="p-2.5 text-right">Divergência</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700">
                        {selectedHistoryAudit.items
                          .filter(item => item.physicalQty > 0 || (item.rePhysicalQty !== undefined && item.rePhysicalQty > 0))
                          .map(item => {
                          const phys = item.rePhysicalQty !== undefined ? item.rePhysicalQty : item.physicalQty;
                          const fisc = item.fiscalQty ?? 0;
                          const comodato = item.comodatoQty ?? 0;
                          const recolha = item.recolhaQty ?? 0;
                          const diff = (phys + comodato - recolha) - fisc;
                          return (
                            <tr key={item.productCode} className="hover:bg-slate-50/50">
                              <td className="p-2.5 font-medium">
                                <span className="font-mono text-[10px] bg-slate-100 p-0.5 px-1 rounded mr-1.5">{item.productCode}</span>
                                {item.productDescription}
                              </td>
                              <td className="p-2.5 text-center font-mono">{phys}</td>
                              <td className="p-2.5 text-center font-mono">{fisc}</td>
                              <td className="p-2.5 text-center font-mono">{comodato || '-'}</td>
                              <td className="p-2.5 text-center font-mono">{recolha || '-'}</td>
                              <td className={`p-2.5 text-right font-bold font-mono ${
                                diff === 0 ? 'text-emerald-600' : diff > 0 ? 'text-amber-600' : 'text-red-600'
                              }`}>
                                {diff === 0 ? 'OK' : diff > 0 ? `+${diff}` : `${diff}`}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Assets */}
              {selectedHistoryAudit.assets && selectedHistoryAudit.assets.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-bold text-slate-800 uppercase block font-sans">
                    Ativos de Giro (AG)
                  </span>
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-100 text-slate-500 font-bold border-b border-slate-200 font-mono text-[10px]">
                        <tr>
                          <th className="p-2.5">Ativo</th>
                          <th className="p-2.5 text-center">Contagem Física</th>
                          <th className="p-2.5 text-center">Saldo Fiscal</th>
                          <th className="p-2.5 text-center">Comodato</th>
                          <th className="p-2.5 text-center">Recolha</th>
                          <th className="p-2.5 text-right">Divergência</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700">
                        {selectedHistoryAudit.assets.map(asset => {
                          const phys = asset.rePhysicalQty !== undefined ? asset.rePhysicalQty : asset.physicalQty;
                          const fisc = asset.fiscalQty ?? 0;
                          const comodato = asset.comodatoQty ?? 0;
                          const recolha = asset.recolhaQty ?? 0;
                          const diff = phys - fisc + comodato - recolha;
                          return (
                            <tr key={asset.assetId} className="hover:bg-slate-50/50">
                              <td className="p-2.5 font-medium">{asset.assetName || asset.assetId}</td>
                              <td className="p-2.5 text-center font-mono">{phys}</td>
                              <td className="p-2.5 text-center font-mono">{fisc}</td>
                              <td className="p-2.5 text-center font-mono text-slate-500">{comodato || '-'}</td>
                              <td className="p-2.5 text-center font-mono text-slate-500">{recolha || '-'}</td>
                              <td className={`p-2.5 text-right font-bold font-mono ${
                                diff === 0 ? 'text-emerald-600' : diff > 0 ? 'text-amber-600' : 'text-red-600'
                              }`}>
                                {diff === 0 ? 'OK' : diff > 0 ? `+${diff}` : `${diff}`}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Photo Evidences - Archived in network folder PDF */}
              <div className="border-t border-slate-150 pt-4 space-y-2">
                <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider font-mono">Evidências Fotográficas (PA / AG / Refugos):</div>
                <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-start space-x-2.5">
                    <div className="p-1.5 bg-amber-500/15 text-amber-600 rounded-lg shrink-0 mt-0.5">
                      <Folder className="h-4 w-4" />
                    </div>
                    <div className="space-y-1">
                      <span className="text-xs font-bold text-amber-800 uppercase block font-sans">
                        Fotos Arquivadas no PDF do Mapa
                      </span>
                      <p className="text-xxs text-slate-600 font-medium">
                        As imagens originais foram removidas do armazenamento local da plataforma para prevenir lentidão e corrupção de dados. O arquivo PDF oficial baixado já contém todas as evidências fotográficas anexadas e pode ser localizado no diretório compartilhado de rede correspondente:
                      </p>
                    </div>
                  </div>
                  
                  <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 shadow-xs">
                    <span className="font-mono text-[10px] text-slate-700 break-all select-all font-semibold leading-relaxed">
                      P:\Guarabira\2026\04.LOGISTICA\ARMAZÉM\3.0 ACURACIDADE\3.1 PACOTE PREJUIZO\FALTAS EM ROTA\RETORNO DE ROTA
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText("P:\\Guarabira\\2026\\04.LOGISTICA\\ARMAZÉM\\3.0 ACURACIDADE\\3.1 PACOTE PREJUIZO\\FALTAS EM ROTA\\RETORNO DE ROTA");
                        alert("Caminho da rede copiado para a área de transferência!");
                      }}
                      className="shrink-0 flex items-center space-x-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[9px] rounded transition-all cursor-pointer border border-slate-200/80 uppercase font-mono"
                    >
                      <Copy className="h-3 w-3 text-slate-500" />
                      <span>Copiar Caminho</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Notes */}
              {selectedHistoryAudit.reconciliationNotes && (
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
                  <strong className="block text-slate-700 uppercase mb-1">Parecer de Conciliação / Notas:</strong>
                  <p className="text-slate-600 italic">"{selectedHistoryAudit.reconciliationNotes}"</p>
                </div>
              )}

              {/* Seção de Reabertura de Mapa (Solicitação / Ações) */}
              <div className="border-t border-slate-150 pt-4 space-y-3">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block font-mono">
                  Controle de Reabertura de Mapa:
                </span>

                {(() => {
                  const mReopenInfo = getReopeningInfo(selectedHistoryAudit);
                  if (!mReopenInfo.isReopened) return null;
                  return (
                    <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-4 space-y-2.5">
                      <span className="text-xs font-black text-amber-900 uppercase block font-sans">
                        🔄 Histórico Detalhado de Reabertura
                      </span>
                      {mReopenInfo.justification && (
                        <div className="text-xs text-slate-700 bg-white border border-amber-100 p-3 rounded-lg italic">
                          <strong>Justificativa registrada:</strong> "{mReopenInfo.justification}"
                        </div>
                      )}
                      <div className="grid grid-cols-1 gap-2 text-xxs text-slate-600 font-mono leading-relaxed bg-amber-100/30 p-2.5 rounded-lg border border-amber-200/40">
                        {mReopenInfo.requestedAt && (
                          <div className="flex items-center space-x-2">
                            <span className="text-amber-600 font-bold">1. Solicitado em:</span>
                            <span className="font-semibold text-slate-800">{new Date(mReopenInfo.requestedAt).toLocaleString('pt-BR')} {mReopenInfo.requestedBy ? `por ${mReopenInfo.requestedBy}` : ''}</span>
                          </div>
                        )}
                        {mReopenInfo.reopenedAt && (
                          <div className="flex items-center space-x-2">
                            <span className="text-amber-600 font-bold">2. Reaberto em:</span>
                            <span className="font-semibold text-slate-800">{new Date(mReopenInfo.reopenedAt).toLocaleString('pt-BR')} {mReopenInfo.reopenedBy ? `por ${mReopenInfo.reopenedBy}` : ''}</span>
                          </div>
                        )}
                        {mReopenInfo.closedAgainAt ? (
                          <div className="flex items-center space-x-2 bg-emerald-100/50 p-1.5 rounded border border-emerald-200/50">
                            <span className="text-emerald-700 font-bold">3. Fechado Novamente:</span>
                            <span className="font-bold text-emerald-800">{new Date(mReopenInfo.closedAgainAt).toLocaleString('pt-BR')} {mReopenInfo.closedAgainBy ? `por ${mReopenInfo.closedAgainBy}` : ''}</span>
                          </div>
                        ) : (
                          <div className="flex items-center space-x-2 bg-rose-100/50 p-1.5 rounded border border-rose-200/50">
                            <span className="text-rose-700 font-bold">3. Fechado Novamente:</span>
                            <span className="font-bold text-rose-800">Ainda pendente de conclusão</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {selectedHistoryAudit.reopeningRequested ? (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3">
                    <div className="flex items-start space-x-2">
                      <span className="text-lg">🔓</span>
                      <div className="space-y-1">
                        <span className="text-xs font-bold text-amber-800 uppercase block">
                          Solicitação de Reabertura Pendente
                        </span>
                        <p className="text-xxs text-slate-500 font-mono">
                          Solicitado por: <strong>{selectedHistoryAudit.reopeningRequestUser || 'Auxiliar'}</strong> em {selectedHistoryAudit.reopeningRequestDate ? new Date(selectedHistoryAudit.reopeningRequestDate).toLocaleString('pt-BR') : ''}
                        </p>
                        <p className="text-xs text-slate-700 italic bg-white p-2.5 rounded-lg border border-amber-100 mt-1">
                          "{selectedHistoryAudit.reopeningJustification}"
                        </p>
                      </div>
                    </div>

                    {/* Se o usuário atual for Auxiliar de Logística, Financeiro ou Gestor, ele pode aprovar ou recusar */}
                    {(currentUser.role === 'auxiliar_logistica' || currentUser.role === 'financeiro' || currentUser.role === 'gestor') && (
                      <div className="flex items-center space-x-2 pt-1">
                        <button
                          onClick={() => handleApproveReopening(selectedHistoryAudit.id)}
                          className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold rounded-lg transition-all shadow-xs cursor-pointer flex items-center space-x-1"
                        >
                          <span>Aprovar e Reabrir para Conciliação</span>
                        </button>
                        <button
                          onClick={() => handleRejectReopening(selectedHistoryAudit.id)}
                          className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold rounded-lg transition-all shadow-xs cursor-pointer"
                        >
                          <span>Recusar</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Auxiliar de logística, Gestor ou Financeiro pode reabrir diretamente */}
                    {(currentUser.role === 'auxiliar_logistica' || currentUser.role === 'gestor' || currentUser.role === 'financeiro') && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <label className="text-[10px] text-slate-700 font-bold uppercase block">
                            Observação / Motivo da Reabertura:
                          </label>
                          <span className="text-[9px] text-amber-700 font-mono font-bold bg-amber-100 px-2 py-0.5 rounded">
                            Permissão: {currentUser.role === 'auxiliar_logistica' ? 'Auxiliar de Logística' : currentUser.role}
                          </span>
                        </div>
                        <textarea
                          placeholder="Digite aqui a observação/motivo detalhado pelo qual este mapa está sendo reaberto para conciliação..."
                          value={reopeningJustificationText}
                          onChange={(e) => setReopeningJustificationText(e.target.value)}
                          className="w-full text-xs bg-white border border-slate-200 rounded-lg p-2.5 h-16 focus:outline-none focus:ring-1 focus:ring-amber-500"
                        />
                        <div className="flex justify-end items-center space-x-2">
                          <button
                            onClick={() => handleExecuteReopening(selectedHistoryAudit.id, reopeningJustificationText)}
                            className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-lg transition-all shadow-xs cursor-pointer flex items-center space-x-1.5"
                          >
                            <span className="text-sm">🔓</span>
                            <span>Reabrir Mapa para Conciliação</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Consolidated Unified Timeline */}
              <div className="space-y-3 border-t border-slate-100 pt-5">
                <span className="text-[11px] font-extrabold text-slate-800 uppercase tracking-wider block font-sans">
                  📑 Registro de Atividades e Histórico Unificado
                </span>
                <p className="text-[10px] text-slate-500 font-medium leading-relaxed pb-1">
                  Todos os apontamentos, observações da fiscalia/monitoramento, solicitações de reconferência, alinhamento de sobras e justificativas de atraso estão consolidados na linha do tempo abaixo:
                </p>

                <div className="relative pl-5 border-l-2 border-slate-200 space-y-4 pt-1 ml-2">
                  {(() => {
                    const timeline = getUnifiedTimeline(selectedHistoryAudit, importedRoutes);
                    if (timeline.length === 0) {
                      return (
                        <div className="text-xxs italic text-slate-400">
                          Nenhum evento registrado para este mapa.
                        </div>
                      );
                    }

                    return timeline.map((ev, idx) => {
                      // Determine styling and icon based on type and content
                      let bgColor = 'bg-slate-50/70 border-slate-200 text-slate-700';
                      let iconText = '📝';
                      let labelText = ev.action;

                      if (ev.type === 'reopening') {
                        bgColor = 'bg-amber-50/80 border-amber-200 text-amber-900';
                        iconText = '🔓';
                      } else if (ev.type === 'delay') {
                        bgColor = 'bg-rose-50/80 border-rose-200 text-rose-900 font-bold';
                        iconText = '⏰';
                      } else if (ev.type === 'alignment') {
                        bgColor = 'bg-indigo-50/80 border-indigo-200 text-indigo-900';
                        iconText = '🤝';
                      } else if (ev.type === 'observation') {
                        bgColor = 'bg-sky-50/80 border-sky-200 text-sky-950';
                        iconText = '💬';
                      } else if (ev.action.includes('Concluída') || ev.action.includes('Sucesso') || ev.action.includes('OK') || ev.action.includes('Fechado')) {
                        bgColor = 'bg-emerald-50/80 border-emerald-200 text-emerald-900 font-semibold';
                        iconText = '✅';
                      } else if (ev.action.includes('Reconferência') || ev.action.includes('Recontagem')) {
                        bgColor = 'bg-blue-50/80 border-blue-200 text-blue-900 font-semibold';
                        iconText = '🔍';
                      }

                      return (
                        <div key={ev.id} className="relative group">
                          {/* Dot/Icon on the left border */}
                          <div className={`absolute -left-[27px] top-1.5 h-4 w-4 rounded-full border-2 flex items-center justify-center text-[9px] shadow-3xs ${
                            ev.type === 'delay' ? 'bg-rose-600 border-rose-700 text-white animate-pulse' :
                            ev.type === 'reopening' ? 'bg-amber-500 border-amber-600 text-white' :
                            ev.type === 'alignment' ? 'bg-indigo-600 border-indigo-700 text-white' :
                            ev.type === 'observation' ? 'bg-sky-500 border-sky-600 text-white' :
                            'bg-slate-400 border-slate-500 text-white'
                          }`}>
                            <span className="text-[9px] leading-none">{iconText}</span>
                          </div>

                          <div className={`p-3.5 rounded-xl border ${bgColor} shadow-3xs transition-all duration-200 hover:shadow-2xs`}>
                            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                              <span className="text-xxs font-black uppercase tracking-wide font-sans">{labelText}</span>
                              <span className="text-[9px] text-slate-400 font-mono font-medium">
                                📅 {new Date(ev.timestamp).toLocaleDateString('pt-BR')} às {new Date(ev.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>

                            <div className="text-xxs font-semibold text-slate-600 mb-1 flex items-center gap-1">
                              <span>👤 Realizado por:</span> 
                              <span className="text-slate-800 font-bold">{ev.user}</span>
                            </div>

                            {ev.details && (
                              <div className="text-xxs text-slate-700 font-semibold bg-white/80 border border-slate-100 p-2.5 rounded-lg mt-1.5 leading-relaxed break-words font-mono">
                                {ev.details}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>

            </div>

            <div className="bg-slate-50 p-4 border-t border-slate-200 flex flex-wrap justify-between items-center gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button 
                  type="button"
                  onClick={() => downloadSingleAuditPDF(selectedHistoryAudit)}
                  className="flex items-center space-x-1.5 bg-red-600 hover:bg-red-700 text-white font-bold text-xs py-2 px-3.5 rounded-lg transition shadow-xs cursor-pointer"
                >
                  <FileText className="h-4 w-4" />
                  <span>Baixar Relatório PDF (com Fotos)</span>
                </button>
                <button 
                  type="button"
                  onClick={() => downloadSingleAuditExcel(selectedHistoryAudit)}
                  className="flex items-center space-x-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs py-2 px-3.5 rounded-lg transition shadow-xs cursor-pointer"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  <span>Baixar Planilha Excel (.xlsx)</span>
                </button>
                <button 
                  type="button"
                  onClick={() => downloadSingleAuditJSON(selectedHistoryAudit)}
                  className="flex items-center space-x-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs py-2 px-3.5 rounded-lg transition shadow-xs cursor-pointer"
                >
                  <FileJson className="h-4 w-4" />
                  <span>Baixar JSON (.json)</span>
                </button>
              </div>
              <button 
                onClick={() => setSelectedHistoryAudit(null)}
                className="bg-slate-900 hover:bg-slate-850 text-white font-bold text-xs py-2 px-5 rounded-lg transition cursor-pointer"
              >
                Fechar
              </button>
            </div>

          </div>
        </div>
      )}

      {/* POPUP DE CONFIRMAÇÃO DE SOBRA PARA AUXILIAR DE ARMAZÉM (1 DIA ANTES DA DATA DE ENTREGA) */}
      {pendingSurplusesForAuxiliary.length > 0 && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-amber-300 max-w-2xl w-full overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="bg-slate-900 text-white p-5 border-b border-amber-500/40 flex justify-between items-start">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 bg-amber-500/20 text-amber-400 rounded-xl border border-amber-500/30 shrink-0">
                  <PackageCheck className="h-6 w-6 animate-pulse" />
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="bg-amber-500 text-slate-950 text-[10px] font-black uppercase px-2 py-0.5 rounded font-mono">
                      Aviso do Armazém
                    </span>
                    <span className="text-xs text-amber-300 font-semibold font-mono">
                      1 dia antes da entrega
                    </span>
                  </div>
                  <h3 className="font-sans font-extrabold text-base text-white uppercase tracking-tight mt-0.5">
                    Confirmação de Envio de Sobra ({pendingSurplusesForAuxiliary.length})
                  </h3>
                  <p className="text-xs text-slate-300 mt-1">
                    O Monitoramento/Gestão alinhou o código NB e a data de entrega. Confirme o lançamento do envio ou reprove informando o motivo.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDismissedPopupAuditIds(prev => [...prev, ...pendingSurplusesForAuxiliary.map(a => a.id)]);
                }}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition cursor-pointer"
                title="Fechar por enquanto"
              >
                <XCircle className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Content / Cards */}
            <div className="p-6 overflow-y-auto space-y-6 bg-slate-50/50 grow">
              {pendingSurplusesForAuxiliary.map(audit => {
                const driverName = drivers.find(d => d.id === audit.driverId)?.name || audit.driverId;
                const surplusProds = audit.items.filter(i => {
                  const phys = i.rePhysicalQty !== undefined ? i.rePhysicalQty : i.physicalQty;
                  const fisc = i.fiscalQty ?? 0;
                  const comodato = i.comodatoQty ?? 0;
                  const recolha = i.recolhaQty ?? 0;
                  return (phys + comodato - recolha) > fisc;
                });
                const surplusAssets = audit.assets.filter(a => {
                  if (isExemptAsset(a.assetId, a.assetName)) return false;

                  const phys = a.rePhysicalQty !== undefined ? a.rePhysicalQty : a.physicalQty;
                  const fisc = a.fiscalQty ?? 0;
                  const comodato = a.comodatoQty ?? 0;
                  const recolha = a.recolhaQty ?? 0;
                  return (phys + comodato - recolha) > fisc;
                });

                const isReprovingThis = reprovingAuditId === audit.id;

                return (
                  <div key={audit.id} className="bg-white rounded-xl border border-amber-200 p-5 shadow-sm space-y-4">
                    <div className="flex flex-wrap justify-between items-start gap-2 border-b border-slate-100 pb-3">
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="font-extrabold text-sm text-slate-900 font-sans">Mapa {audit.routeMap}</span>
                          <span className="font-mono text-xs text-slate-600 bg-slate-100 px-2 py-0.5 rounded font-bold">{audit.plate}</span>
                        </div>
                        <div className="text-xs text-slate-500 mt-1 font-sans">
                          <strong>Motorista:</strong> {driverName}
                        </div>
                      </div>

                      <div className="text-right space-y-0.5">
                        <div className="text-xs font-mono font-extrabold text-slate-900 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg inline-block">
                          NB Cliente: {audit.clientCodeNB}
                        </div>
                        <div className="text-[11px] text-emerald-800 font-bold font-sans block">
                          Entrega Prevista: {audit.deliveryDate ? new Date(audit.deliveryDate + 'T00:00:00').toLocaleDateString('pt-BR') : 'N/A'}
                        </div>
                      </div>
                    </div>

                    {/* Surplus items detail */}
                    <div className="bg-amber-50/40 border border-amber-100/80 rounded-lg p-3 space-y-2">
                      <div className="text-[10px] font-bold text-amber-900 uppercase tracking-wider font-sans">
                        Itens em Sobra Alinhados para Envio:
                      </div>
                      <div className="space-y-1">
                        {surplusProds.map(p => {
                          const phys = p.rePhysicalQty !== undefined ? p.rePhysicalQty : p.physicalQty;
                          const fisc = p.fiscalQty ?? 0;
                          const comodato = p.comodatoQty ?? 0;
                          const recolha = p.recolhaQty ?? 0;
                          const diff = (phys + comodato - recolha) - fisc;
                          return (
                            <div key={p.productCode} className="flex justify-between text-xs text-slate-800 font-medium">
                              <span>
                                {p.productCode && <span className="font-mono text-amber-900 font-bold mr-1">[{p.productCode}]</span>}
                                {p.productDescription}
                              </span>
                              <span className="font-mono font-bold text-emerald-700">+{diff} cx (P.A.)</span>
                            </div>
                          );
                        })}
                        {surplusAssets.map(a => {
                          const phys = a.rePhysicalQty !== undefined ? a.rePhysicalQty : a.physicalQty;
                          const fisc = a.fiscalQty ?? 0;
                          const comodato = a.comodatoQty ?? 0;
                          const recolha = a.recolhaQty ?? 0;
                          const diff = (phys + comodato - recolha) - fisc;
                          return (
                            <div key={a.assetId} className="flex justify-between text-xs text-slate-800 font-medium">
                              <span>
                                {a.assetId && <span className="font-mono text-blue-900 font-bold mr-1">[{a.assetId}]</span>}
                                {a.assetName}
                              </span>
                              <span className="font-mono font-bold text-emerald-700">+{diff} un (A.G.)</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Reproval observation area if reproving */}
                    {isReprovingThis && (
                      <div className="bg-red-50 p-3 rounded-lg border border-red-200 space-y-2 animate-fade-in">
                        <label className="block text-xs font-bold text-red-900 font-sans">
                          Motivo da Reprova do Envio (Obrigatório):
                        </label>
                        <textarea
                          rows={2}
                          placeholder="Informe a observação detalhando o motivo da reprova..."
                          value={reprovalObservation}
                          onChange={e => setReprovalObservation(e.target.value)}
                          className="w-full text-xs p-2 bg-white border border-red-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-red-500 font-sans"
                        />
                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setReprovingAuditId(null);
                              setReprovalObservation('');
                            }}
                            className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold rounded-lg transition cursor-pointer font-sans"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!reprovalObservation.trim()) {
                                alert('É obrigatório preencher a observação em caso de reprova!');
                                return;
                              }
                              const updated = audits.map(a => {
                                if (a.id === audit.id) {
                                  return {
                                    ...a,
                                    surplusFlowStatus: 'REPROVADO' as const,
                                    reconciliationNotes: `Reprovado pela Auxiliar de Armazém: ${reprovalObservation.trim()}`,
                                    history: [
                                      ...a.history,
                                      {
                                        timestamp: new Date().toISOString(),
                                        action: 'Envio de Sobra Reprovado pela Auxiliar de Armazém',
                                        user: currentUser.name,
                                        details: `Motivo da Reprova: ${reprovalObservation.trim()}`
                                      }
                                    ]
                                  };
                                }
                                return a;
                              });
                              onSaveAudits(updated);
                              setReprovingAuditId(null);
                              setReprovalObservation('');
                              alert('Envio reprovado e observação registrada no histórico com sucesso!');
                            }}
                            className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-lg transition cursor-pointer font-sans"
                          >
                            Confirmar Reprova
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Action buttons if not currently open for reproval input */}
                    {!isReprovingThis && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            const updated = audits.map(a => {
                              if (a.id === audit.id) {
                                return {
                                  ...a,
                                  surplusFlowStatus: 'ENVIADO' as const,
                                  surplusActionStatus: 'enviado_cliente' as const,
                                  history: [
                                    ...a.history,
                                    {
                                      timestamp: new Date().toISOString(),
                                      action: 'Sobra Lançada pela Auxiliar de Armazém',
                                      user: currentUser.name,
                                      details: `Sobra confirmada e lançada pela Auxiliar de Armazém. NB: ${audit.clientCodeNB} | Data Entrega: ${audit.deliveryDate}. Removido da tela operacional e disponível na Visão Master.`
                                    }
                                  ]
                                };
                              }
                              return a;
                            });
                            onSaveAudits(updated);
                            alert(`Sobra do Mapa ${audit.routeMap} lançada com sucesso!\n\nO item foi removido da tela operacional de Sobras e Faltas e agora está visível apenas na Visão Master.`);
                          }}
                          className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs py-2.5 px-4 rounded-xl shadow-xs transition flex items-center justify-center space-x-2 cursor-pointer font-sans uppercase tracking-tight"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>Lançar Envio (Confirmar)</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setReprovingAuditId(audit.id);
                            setReprovalObservation('');
                          }}
                          className="bg-red-100 hover:bg-red-200 text-red-900 font-extrabold text-xs py-2.5 px-4 rounded-xl border border-red-200 transition flex items-center justify-center space-x-2 cursor-pointer font-sans uppercase tracking-tight"
                        >
                          <XCircle className="h-4 w-4 text-red-600" />
                          <span>Reprovar Envio</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

        </div>
        {canScoreEmpilhadores && showEmpilhadorSideGuide && (
          <aside className="mt-6 xl:mt-0 xl:w-[360px] shrink-0 xl:sticky xl:top-20 z-20">
            <AssistenteEmpilhadorSideGuide
              currentUser={currentUser}
              users={users}
              carregamentos={carregamentos}
              importedRoutes={importedRoutes}
              audits={audits}
              fiveSEntries={fiveSEntries}
              safetyReports={safetyReports}
              zeroBreakDeclarations={zeroBreakDeclarations}
              onSaveLigaData={onSaveLigaData}
              variant="sidebar"
              onCloseMobile={() => setShowEmpilhadorSideGuide(false)}
            />
          </aside>
        )}
      </div>
    </div>
  );
}
