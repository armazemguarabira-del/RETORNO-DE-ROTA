import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Box,
  Calendar,
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Filter,
  Percent,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
  ZoomIn
} from 'lucide-react';
import {
  AuditSession,
  BlitzRefugoEntry,
  Driver,
  ImportedRoute,
  ReturnForecast,
  normalizeMapCode
} from '../types';
import { ImageDB, PhotoRecord } from '../imageDb';
import {
  CollaboratorRankingSortMode,
  computeAuditAssetShortages,
  computeRefugoAnalytics,
  GlobalPersonRefugoItem,
  isOfficiallyRegisteredDriver,
  RefugoOriginFilter,
  VehicleRankingSortMode,
  VehicleRefugoRankItem
} from '../utils/refugoAnalytics';

export type RefugosSubTab =
  | 'visao_geral'
  | 'ranking_colaboradores'
  | 'ranking_veiculos'
  | 'blitz_tracking'
  | 'evidencias_historico'
  | 'refugo_por_mapa';

interface RefugosAvariasDashboardProps {
  audits: AuditSession[];
  drivers: Driver[];
  importedRoutes: ImportedRoute[];
  blitzEntries?: BlitzRefugoEntry[];
  returnForecasts?: ReturnForecast[];
  activeSubTab?: RefugosSubTab;
  onSubTabChange?: (tab: RefugosSubTab) => void;
  onSelectPhoto: (photo: { photoUrl: string; title: string; subtitle: string; category: string }) => void;
}

function formatBrDate(dateStr?: string): string {
  if (!dateStr) return 'Não informada';
  const clean = dateStr.trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const [y, m, d] = clean.split('-');
    return `${d}/${m}/${y}`;
  }
  return dateStr;
}

function getDurationLabel(start?: string, end?: string): string {
  if (!start || !end) return '-';
  const diffMs = new Date(end).getTime() - new Date(start).getTime();
  if (isNaN(diffMs) || diffMs < 0) return '-';
  const totalSec = Math.floor(diffMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}m ${secs}s`;
}

function toIsoDateOffset(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().split('T')[0];
}

function RefugoAuditPhotosGrid({
  audit,
  driverName,
  onSelectPhoto
}: {
  audit: AuditSession;
  driverName: string;
  onSelectPhoto: (photo: { photoUrl: string; title: string; subtitle: string; category: string }) => void;
}) {
  const [dbPhotos, setDbPhotos] = useState<PhotoRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadPhotos = React.useCallback(
    (forceCloud: boolean = false) => {
      if (forceCloud) setRefreshing(true);
      ImageDB.getPhotosByAudit(audit.id, forceCloud)
        .then(res => {
          setDbPhotos(res || []);
          setLoading(false);
          setRefreshing(false);
        })
        .catch(() => {
          setLoading(false);
          setRefreshing(false);
        });
    },
    [audit.id]
  );

  useEffect(() => {
    loadPhotos(false);
    const handler = () => loadPhotos(false);
    window.addEventListener('logiroute_photos_updated', handler);
    return () => window.removeEventListener('logiroute_photos_updated', handler);
  }, [loadPhotos]);

  const resolvedPhotos = useMemo(() => {
    const list: Array<{ key: string; url: string; title: string; subtitle: string }> = [];
    const usedIds = new Set<string>();

    (audit.refugos || []).forEach((ref, idx) => {
      const matchedDb = ref.photoId ? dbPhotos.find(p => p.id === ref.photoId) : undefined;
      const url = ref.photoUrl || matchedDb?.photoUrl || '';
      if (matchedDb) usedIds.add(matchedDb.id);
      if (url) {
        list.push({
          key: ref.id || `ref_${idx}`,
          url,
          title: ref.assetName || 'Ativo de Giro',
          subtitle: `${ref.reason || 'Refugo'} - ${ref.qty} un`
        });
      }
    });

    dbPhotos
      .filter(p => p.type === 'refugo' && !usedIds.has(p.id) && p.photoUrl)
      .forEach((p, idx) => {
        list.push({
          key: p.id || `db_${idx}`,
          url: p.photoUrl,
          title: p.itemName || 'Refugo',
          subtitle: 'Evidência fotográfica de Blitz/Refugo'
        });
      });

    return list;
  }, [audit.refugos, dbPhotos]);

  return (
    <div className="space-y-2 pt-2.5 border-t border-slate-100/80">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider flex items-center gap-1">
          <Camera className="h-3 w-3 text-slate-400" />
          <span>Evidências do Refugo ({resolvedPhotos.length})</span>
        </span>
        <button
          type="button"
          onClick={() => loadPhotos(true)}
          disabled={refreshing}
          className="text-[9px] font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer"
        >
          <RefreshCw className={`h-2.5 w-2.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Buscando...' : 'Atualizar fotos'}</span>
        </button>
      </div>

      {loading && resolvedPhotos.length === 0 ? (
        <div className="text-[10px] text-slate-400 animate-pulse py-2 text-center bg-slate-100/50 rounded-lg">
          Carregando fotos da nuvem...
        </div>
      ) : resolvedPhotos.length === 0 ? (
        <div className="text-[10px] text-slate-400 italic py-2 text-center bg-slate-100/50 rounded-lg border border-dashed border-slate-200">
          Nenhuma foto anexada para este mapa.
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {resolvedPhotos.map(photo => (
            <div
              key={photo.key}
              onClick={() =>
                onSelectPhoto({
                  photoUrl: photo.url,
                  title: photo.title,
                  subtitle: photo.subtitle,
                  category: `Mapa: ${audit.routeMap} • Condutor: ${driverName}`
                })
              }
              className="group relative h-16 bg-slate-950 rounded-lg overflow-hidden border border-slate-200 cursor-pointer hover:border-red-400 hover:scale-[1.03] transition-all"
            >
              <img
                src={photo.url}
                alt={photo.title}
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-110"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <ZoomIn className="h-4 w-4 text-white" />
              </div>
              <div className="absolute bottom-0 inset-x-0 bg-slate-900/85 text-[7px] text-white font-sans text-center py-0.5 uppercase truncate px-1">
                {photo.title}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function RefugosAvariasDashboard({
  audits,
  drivers,
  importedRoutes,
  blitzEntries = [],
  returnForecasts = [],
  activeSubTab,
  onSubTabChange,
  onSelectPhoto
}: RefugosAvariasDashboardProps) {
  const [internalSubTab, setInternalSubTab] = useState<RefugosSubTab>('visao_geral');
  const currentSubTab = activeSubTab ?? internalSubTab;
  const setSubTab = (tab: RefugosSubTab) => {
    setInternalSubTab(tab);
    onSubTabChange?.(tab);
  };

  // Filters
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [originFilter, setOriginFilter] = useState<RefugoOriginFilter>('todos');
  const [searchQuery, setSearchQuery] = useState('');

  // Vehicle ranking controls
  const [vehicleSortMode, setVehicleSortMode] = useState<VehicleRankingSortMode>('maior_indice');
  const [expandedVehiclePlates, setExpandedVehiclePlates] = useState<Record<string, boolean>>({});
  const [teamFilterCriticalOnly, setTeamFilterCriticalOnly] = useState<boolean>(true);
  const [onlyMeasuredVehicles, setOnlyMeasuredVehicles] = useState<boolean>(false);

  // Collaborator ranking controls
  const [collabRoleFilter, setCollabRoleFilter] = useState<'ambos' | 'MOTORISTA' | 'AJUDANTE'>('ambos');
  const [collabSortMode, setCollabSortMode] = useState<CollaboratorRankingSortMode>('maior_indice');
  const [onlyMeasuredCollabs, setOnlyMeasuredCollabs] = useState<boolean>(false);
  const [expandedCollabKeys, setExpandedCollabKeys] = useState<Record<string, boolean>>({});

  const summary = useMemo(
    () =>
      computeRefugoAnalytics({
        audits,
        drivers,
        importedRoutes,
        blitzEntries,
        returnForecasts,
        filter: {
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          origin: originFilter,
          search: searchQuery
        }
      }),
    [audits, drivers, importedRoutes, blitzEntries, returnForecasts, startDate, endDate, originFilter, searchQuery]
  );

  // Lookup maps for quick display in Histórico
  const routeByMap = useMemo(() => {
    const m = new Map<string, ImportedRoute>();
    (importedRoutes || []).forEach(r => {
      if (!r?.routeMap) return;
      m.set(r.routeMap.trim().toUpperCase(), r);
      m.set(normalizeMapCode(r.routeMap).toUpperCase(), r);
    });
    return m;
  }, [importedRoutes]);

  const sortedVehicles: VehicleRefugoRankItem[] = useMemo(() => {
    const base = onlyMeasuredVehicles
      ? summary.vehicleRanking.filter(v => v.measuredVolume > 0)
      : summary.vehicleRanking;

    return [...base].sort((a, b) => {
      if (vehicleSortMode === 'maior_indice') {
        const aRate = a.refugoRatePct ?? -1;
        const bRate = b.refugoRatePct ?? -1;
        if (bRate !== aRate) return bRate - aRate;
        return b.totalRefugoQty - a.totalRefugoQty;
      }
      if (vehicleSortMode === 'maior_participacao') {
        if (b.shareOfTotalPct !== a.shareOfTotalPct) return b.shareOfTotalPct - a.shareOfTotalPct;
        return b.totalRefugoQty - a.totalRefugoQty;
      }
      return b.totalRefugoQty - a.totalRefugoQty;
    });
  }, [summary.vehicleRanking, vehicleSortMode, onlyMeasuredVehicles]);

  const displayedDrivers = useMemo(() => {
    const base = teamFilterCriticalOnly && summary.criticalVehiclePlates.size > 0
      ? summary.driverRanking.filter(d => d.involvedInCriticalVehicles)
      : summary.driverRanking;
    return [...base].sort((a, b) => {
      if (teamFilterCriticalOnly) {
        if (b.criticalRefugoQty !== a.criticalRefugoQty) return b.criticalRefugoQty - a.criticalRefugoQty;
      }
      return b.totalRefugoQty - a.totalRefugoQty;
    });
  }, [summary.driverRanking, summary.criticalVehiclePlates, teamFilterCriticalOnly]);

  const displayedHelpers = useMemo(() => {
    const base = teamFilterCriticalOnly && summary.criticalVehiclePlates.size > 0
      ? summary.helperRanking.filter(h => h.involvedInCriticalVehicles)
      : summary.helperRanking;
    return [...base].sort((a, b) => {
      if (teamFilterCriticalOnly) {
        if (b.criticalRefugoQty !== a.criticalRefugoQty) return b.criticalRefugoQty - a.criticalRefugoQty;
      }
      return b.totalRefugoQty - a.totalRefugoQty;
    });
  }, [summary.helperRanking, summary.criticalVehiclePlates, teamFilterCriticalOnly]);

  const sortCollaborators = React.useCallback(
    (list: GlobalPersonRefugoItem[]): GlobalPersonRefugoItem[] => {
      const base = onlyMeasuredCollabs ? list.filter(p => p.measuredVolume > 0) : list;
      return [...base].sort((a, b) => {
        if (collabSortMode === 'maior_indice') {
          const aRate = a.refugoRatePct ?? -1;
          const bRate = b.refugoRatePct ?? -1;
          if (bRate !== aRate) return bRate - aRate;
          return b.totalRefugoQty - a.totalRefugoQty;
        }
        if (collabSortMode === 'maior_participacao') {
          if (b.shareOfTotalPct !== a.shareOfTotalPct) return b.shareOfTotalPct - a.shareOfTotalPct;
          return b.totalRefugoQty - a.totalRefugoQty;
        }
        if (collabSortMode === 'maior_incidencia') {
          if (b.tripsWithRefugo !== a.tripsWithRefugo) return b.tripsWithRefugo - a.tripsWithRefugo;
          return b.totalRefugoQty - a.totalRefugoQty;
        }
        return b.totalRefugoQty - a.totalRefugoQty;
      });
    },
    [collabSortMode, onlyMeasuredCollabs]
  );

  const sortedCollabDrivers = useMemo(
    () => sortCollaborators(summary.driverRanking),
    [summary.driverRanking, sortCollaborators]
  );

  const sortedCollabHelpers = useMemo(
    () => sortCollaborators(summary.helperRanking),
    [summary.helperRanking, sortCollaborators]
  );

  const blitzRecordsList = useMemo(() => {
    const all: Array<{
      id: string;
      date: string;
      plate: string;
      routeMap: string;
      driverName: string;
      helperName: string;
      refugoQty: number;
      measuredVolume: number;
      motivesSummary: string;
      source: 'audit' | 'liga_blitz';
      boxesChecked: number;
    }> = [];

    summary.vehicleRanking.forEach(v => {
      v.records
        .filter(r => r.isBlitz && r.isBlitzExecuted !== false)
        .forEach(r => {
          const auditMatch = audits.find(a => a.id === r.id);
          all.push({
            ...r,
            boxesChecked: auditMatch?.blitzBoxesChecked || 0
          });
        });
    });

    return all.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [summary.vehicleRanking, audits]);

  const handleApplyQuickDate = (preset: 'today' | '7d' | '30d' | 'all') => {
    const today = toIsoDateOffset(0);
    if (preset === 'today') {
      setStartDate(today);
      setEndDate(today);
    } else if (preset === '7d') {
      setStartDate(toIsoDateOffset(6));
      setEndDate(today);
    } else if (preset === '30d') {
      setStartDate(toIsoDateOffset(29));
      setEndDate(today);
    } else {
      setStartDate('');
      setEndDate('');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Posicao',
      'Placa',
      'Criticidade',
      'Indice_Refugo_Total_Pct',
      'Participacao_Total_Pct',
      'Refugos_Apontados_Un',
      'Faltas_Ativos_Giro_Un',
      'Total_Refugo_Com_Faltas_Un',
      'Volume_AG_Auditado_Un',
      'Viagens_Com_Refugo',
      'Total_Viagens',
      'Motivo_Principal',
      'Motoristas_Envolvidos',
      'Ajudantes_Envolvidos'
    ];

    const rows = sortedVehicles.map((v, idx) => {
      const rateStr = v.refugoRatePct !== null ? v.refugoRatePct.toFixed(2).replace('.', ',') + '%' : 'Sem Vol. AG';
      const shareStr = v.shareOfTotalPct.toFixed(2).replace('.', ',') + '%';
      const drvs = v.driversInvolved.map(d => `${d.name} (${d.refugoQty} un${d.refugoRatePct !== null ? ` - ${d.refugoRatePct.toFixed(2).replace('.', ',')}%` : ''})`).join(' | ');
      const hlps = v.helpersInvolved.map(h => `${h.name} (${h.refugoQty} un${h.refugoRatePct !== null ? ` - ${h.refugoRatePct.toFixed(2).replace('.', ',')}%` : ''})`).join(' | ') || 'Sem Ajudante Informado';
      const crit = summary.criticalVehiclePlates.has(v.plate) ? 'CRITICO' : 'NORMAL';
      return [
        String(idx + 1),
        v.plate,
        crit,
        rateStr,
        shareStr,
        String(v.pointedRefugoQty),
        String(v.assetShortageQty),
        String(v.totalRefugoQty),
        String(v.measuredVolume),
        String(v.tripsWithRefugo),
        String(v.totalTrips),
        v.topMotive,
        `"${drvs.replace(/"/g, '""')}"`,
        `"${hlps.replace(/"/g, '""')}"`
      ].join(';');
    });

    const csv = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ranking_refugo_veiculos_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportCollaboratorsCsv = () => {
    const headers = [
      'Posicao_Na_Funcao',
      'Funcao',
      'Nome',
      'Matricula_ID',
      'Indice_Refugo_Pct',
      'Participacao_Total_Pct',
      'Refugos_Apontados_Un',
      'Faltas_Ativos_Giro_Un',
      'Total_Refugo_Com_Faltas_Un',
      'Volume_AG_Auditado_Un',
      'Viagens_Com_Refugo',
      'Total_Viagens',
      'Incidencia_Pct',
      'Principal_Motivo',
      'Placas_Operadas'
    ];

    const selectedLists: GlobalPersonRefugoItem[] = [
      ...(collabRoleFilter !== 'AJUDANTE' ? sortedCollabDrivers : []),
      ...(collabRoleFilter !== 'MOTORISTA' ? sortedCollabHelpers : [])
    ];

    let driverPos = 0;
    let helperPos = 0;

    const rows = selectedLists.map(p => {
      const pos = p.role === 'MOTORISTA' ? ++driverPos : ++helperPos;
      const rateStr = p.refugoRatePct !== null ? p.refugoRatePct.toFixed(2).replace('.', ',') + '%' : 'Sem Vol. AG';
      const shareStr = p.shareOfTotalPct.toFixed(2).replace('.', ',') + '%';
      const incStr = p.incidenceRatePct.toFixed(1).replace('.', ',') + '%';
      const platesStr = p.platesList
        .map(pl => `${pl.plate} (${pl.refugoQty} un${pl.refugoRatePct !== null ? ` - ${pl.refugoRatePct.toFixed(2).replace('.', ',')}%` : ''})`)
        .join(' | ');

      return [
        String(pos),
        p.role,
        `"${p.name.replace(/"/g, '""')}"`,
        p.id,
        rateStr,
        shareStr,
        String(p.pointedRefugoQty),
        String(p.assetShortageQty),
        String(p.totalRefugoQty),
        String(p.measuredVolume),
        String(p.tripsWithRefugo),
        String(p.totalTrips),
        incStr,
        `"${p.topReason.replace(/"/g, '""')}"`,
        `"${platesStr.replace(/"/g, '""')}"`
      ].join(';');
    });

    const csv = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ranking_refugo_colaboradores_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6" id="gestor_refugos_dashboard">
      {/* HERO / KPI SUMMARY */}
      <div className="bg-slate-900 text-white rounded-2xl p-5 sm:p-6 shadow-lg border border-slate-800 space-y-5">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div>
            <span className="text-amber-400 font-mono text-xxs uppercase tracking-widest block font-bold">
              Logística Reversa & Qualidade de Ativos
            </span>
            <h2 className="font-sans font-extrabold text-xl sm:text-2xl tracking-tight mt-1">
              Painel Integrado de Refugos, Faltas de A.G. & Blitz
            </h2>
            <p className="text-slate-400 text-xs mt-1">
              Indicador atualizado incluindo apontamentos físicos, Blitz de Refugo, Liga DPO e faltas de ativos de giro por veículo, motorista e ajudante.
            </p>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={sortedVehicles.length === 0}
            className="bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-sans font-extrabold text-xs px-4 py-2.5 rounded-xl flex items-center gap-2 transition shadow-sm cursor-pointer shrink-0"
          >
            <Download className="h-4 w-4" />
            <span>Exportar Ranking CSV</span>
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-slate-800/90 p-4 rounded-xl border border-slate-700">
            <span className="text-[10px] text-slate-400 font-mono uppercase block font-bold">Total Refugo + Faltas A.G.</span>
            <span className="text-2xl sm:text-3xl font-sans font-extrabold text-red-400 block mt-1">
              {summary.totalRefugos.toLocaleString('pt-BR')} <span className="text-xs text-slate-400 font-normal">un</span>
            </span>
            <div className="text-[10px] text-slate-400 mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 font-mono">
              <span>Apontados: <strong className="text-slate-200">{summary.pointedRefugos}</strong></span>
              <span>• Faltas A.G.: <strong className="text-rose-300">{summary.assetShortageRefugos}</strong></span>
              <span>• Blitz: <strong className="text-indigo-300">{summary.blitzRefugos}</strong></span>
            </div>
          </div>

          <div className="bg-slate-800/90 p-4 rounded-xl border border-amber-500/30">
            <span className="text-[10px] text-amber-400 font-mono uppercase block font-bold">Índice de Refugo Geral (Média Conf.)</span>
            <span className="text-2xl sm:text-3xl font-sans font-extrabold text-amber-400 block mt-1">
              {summary.globalRefugoIndexPct.toFixed(2)}%
            </span>
            <div className="text-[10px] text-slate-400 mt-1.5 font-mono space-y-0.5">
              <div>
                Média de <strong className="text-slate-200">{summary.eligibleMeasuredCount}</strong> conf. (Blitz ou c/ Refugo/Falta)
              </div>
              <div>
                {summary.measuredRefugos.toLocaleString('pt-BR')} un / {summary.totalMeasuredVolume.toLocaleString('pt-BR')} un A.G. ({summary.globalWeightedIndexPct.toFixed(2)}% pond.)
              </div>
              <div className="text-slate-500">
                Sem faltas A.G.: {summary.globalPointedOnlyIndexPct.toFixed(2)}%
                {summary.blitzRgbVolume > 0 && (
                  <> • Blitz RGB: <strong className="text-amber-300">{summary.blitzRgbIndexPct.toFixed(2)}%</strong></>
                )}
              </div>
            </div>
          </div>

          <div className="bg-slate-800/90 p-4 rounded-xl border border-indigo-500/30">
            <span className="text-[10px] text-indigo-300 font-mono uppercase block font-bold">Blitz de Refugo (Cumprimento)</span>
            <span className="text-2xl sm:text-3xl font-sans font-extrabold text-indigo-300 block mt-1">
              {summary.blitzCount}{' '}
              <span className="text-xs text-slate-400 font-normal">
                {summary.blitzDrawnCount > 0 ? `/ ${summary.blitzDrawnCount} sorteadas` : 'realizadas'}
              </span>
            </span>
            <div className="text-[10px] text-slate-400 mt-1.5 font-mono">
              Vistoriadas: <strong className="text-indigo-200">{summary.blitzBoxesChecked} cx</strong> • Avarias: <strong className="text-red-300">{summary.blitzAvariasFound} un</strong>
            </div>
          </div>

          <div className="bg-slate-800/90 p-4 rounded-xl border border-slate-700">
            <span className="text-[10px] text-emerald-300 font-mono uppercase block font-bold">Frota & Equipes Afetadas</span>
            <span className="text-2xl sm:text-3xl font-sans font-extrabold text-white block mt-1">
              {summary.vehiclesWithRefugoCount} <span className="text-xs text-slate-400 font-normal">veículos</span>
            </span>
            <div className="text-[10px] text-slate-400 mt-1.5 font-mono">
              Motoristas: <strong className="text-slate-200">{summary.driversWithRefugoCount}</strong> • Ajudantes: <strong className="text-slate-200">{summary.helpersWithRefugoCount}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* FILTER BAR */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1 mr-1">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              <span>Período:</span>
            </span>
            <button
              type="button"
              onClick={() => handleApplyQuickDate('today')}
              className="px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => handleApplyQuickDate('7d')}
              className="px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              7 dias
            </button>
            <button
              type="button"
              onClick={() => handleApplyQuickDate('30d')}
              className="px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              30 dias
            </button>
            <button
              type="button"
              onClick={() => handleApplyQuickDate('all')}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                !startDate && !endDate
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              Tudo
            </button>

            <div className="flex items-center gap-1.5 ml-1">
              <input
                type="date"
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-mono text-slate-800 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-amber-400"
                title="Data Inicial"
              />
              <span className="text-slate-400 text-xs">até</span>
              <input
                type="date"
                value={endDate}
                onChange={e => setEndDate(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-mono text-slate-800 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-amber-400"
                title="Data Final"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <Filter className="h-3.5 w-3.5 text-slate-400" />
              <select
                value={originFilter}
                onChange={e => setOriginFilter(e.target.value as RefugoOriginFilter)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-amber-400"
              >
                <option value="todos">Origem: Todas</option>
                <option value="real">Conferência Real</option>
                <option value="faltas">Com Faltas de Ativos de Giro</option>
                <option value="blitz">Somente Blitz de Refugo</option>
                <option value="estimado">Retroativo / Estimado</option>
              </select>
            </div>

            <div className="relative flex-1 min-w-[210px]">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Buscar placa, mapa, motorista ou ajudante..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-800 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            {(startDate || endDate || originFilter !== 'todos' || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                  setOriginFilter('todos');
                  setSearchQuery('');
                }}
                className="text-xs font-bold text-red-600 hover:text-red-800 px-2 py-1 cursor-pointer"
              >
                Limpar
              </button>
            )}
          </div>
        </div>
      </div>

      {/* SUB-TABS (GUIAS) */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setSubTab('visao_geral')}
          className={`px-4 py-2 rounded-xl font-sans font-bold text-xs flex items-center gap-2 transition cursor-pointer ${
            currentSubTab === 'visao_geral'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <TrendingUp className="h-4 w-4" />
          <span>Visão Geral & Motivos</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('ranking_colaboradores')}
          id="btn_guia_ranking_colaboradores_refugo"
          className={`px-4 py-2 rounded-xl font-sans font-bold text-xs flex items-center gap-2 transition cursor-pointer ${
            currentSubTab === 'ranking_colaboradores'
              ? 'bg-red-600 text-white shadow-sm'
              : 'bg-white border border-red-200 text-red-700 hover:bg-red-50'
          }`}
        >
          <Users className="h-4 w-4" />
          <span>Ranking por Colaboradores</span>
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono font-extrabold ${
              currentSubTab === 'ranking_colaboradores' ? 'bg-red-800 text-white' : 'bg-red-100 text-red-800'
            }`}
          >
            {summary.driversWithRefugoCount + summary.helpersWithRefugoCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('ranking_veiculos')}
          id="btn_guia_ranking_veiculos_refugo"
          className={`px-4 py-2 rounded-xl font-sans font-bold text-xs flex items-center gap-2 transition cursor-pointer ${
            currentSubTab === 'ranking_veiculos'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Truck className="h-4 w-4" />
          <span>Ranking de Veículos (% Refugo) & Equipes</span>
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono font-extrabold ${
              currentSubTab === 'ranking_veiculos' ? 'bg-slate-700 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            {summary.vehiclesWithRefugoCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('blitz_tracking')}
          className={`px-4 py-2 rounded-xl font-sans font-bold text-xs flex items-center gap-2 transition cursor-pointer ${
            currentSubTab === 'blitz_tracking'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <ShieldAlert className="h-4 w-4" />
          <span>Acompanhamento de Blitz</span>
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono font-extrabold ${
              currentSubTab === 'blitz_tracking' ? 'bg-indigo-800 text-white' : 'bg-indigo-100 text-indigo-800'
            }`}
          >
            {summary.blitzCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('evidencias_historico')}
          className={`px-4 py-2 rounded-xl font-sans font-bold text-xs flex items-center gap-2 transition cursor-pointer ${
            currentSubTab === 'evidencias_historico'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Camera className="h-4 w-4" />
          <span>Evidências & Mapas</span>
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono font-extrabold ${
              currentSubTab === 'evidencias_historico' ? 'bg-slate-700 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            {summary.filteredAuditsWithRefugos.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('refugo_por_mapa')}
          className={`px-4 py-2 rounded-xl font-sans font-bold text-xs flex items-center gap-2 transition cursor-pointer ${
            currentSubTab === 'refugo_por_mapa'
              ? 'bg-amber-600 text-white shadow-sm'
              : 'bg-white border border-amber-200 text-amber-700 hover:bg-amber-50'
          }`}
        >
          <FileSpreadsheet className="h-4 w-4" />
          <span>Refugo por Mapa & Colaboradores</span>
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono font-extrabold ${
              currentSubTab === 'refugo_por_mapa' ? 'bg-amber-800 text-white' : 'bg-amber-100 text-amber-800'
            }`}
          >
            {summary.mapRanking.length}
          </span>
        </button>
      </div>

      {/* TAB 1: VISÃO GERAL & MOTIVOS */}
      {currentSubTab === 'visao_geral' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Árvore de Motivos */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5">
              <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
                <div>
                  <h3 className="font-sans font-bold text-slate-900 text-sm uppercase">Árvore de Motivos de Avaria</h3>
                  <p className="text-xxs text-slate-400 mt-0.5">Participação real de cada ofensa no volume total refugado.</p>
                </div>
                <span className="text-[10px] bg-red-50 text-red-700 font-mono px-2.5 py-0.5 rounded-md font-bold">
                  {summary.totalRefugos} un
                </span>
              </div>

              <div className="space-y-3.5">
                {summary.motiveRanking.map((item, idx) => {
                  let barColor = 'bg-red-500';
                  if (item.motive.includes('BICADA')) barColor = 'bg-amber-500';
                  else if (item.motive.includes('SUJIDADE')) barColor = 'bg-blue-500';
                  else if (item.motive.includes('SEGUNDA')) barColor = 'bg-purple-500';
                  else if (item.motive.includes('BLITZ')) barColor = 'bg-indigo-500';

                  return (
                    <div key={item.motive} className="space-y-1.5">
                      <div className="flex justify-between items-center text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-slate-400 font-mono text-xxs">#{idx + 1}</span>
                          <span className="font-bold text-slate-800 uppercase tracking-tight text-xs truncate">
                            {item.motive}
                          </span>
                        </div>
                        <div className="font-mono text-xs text-slate-600 shrink-0">
                          <strong className="text-slate-900">{item.qty} un</strong> ({item.percentage.toFixed(1)}%)
                        </div>
                      </div>
                      <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${barColor} rounded-full transition-all duration-500`}
                          style={{ width: `${Math.max(2, item.percentage)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                {summary.motiveRanking.length === 0 && (
                  <div className="text-center py-12 text-xs text-slate-400 italic">
                    Nenhum motivo registrado para os filtros selecionados.
                  </div>
                )}
              </div>
            </div>

            {/* Ranking por Ativo de Giro */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5">
              <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
                <div>
                  <h3 className="font-sans font-bold text-slate-900 text-sm uppercase">Ranking por Ativo de Giro</h3>
                  <p className="text-xxs text-slate-400 mt-0.5">Garrafas e garrafeiras com maior incidência de descarte.</p>
                </div>
                <Box className="h-4 w-4 text-indigo-600" />
              </div>

              <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                {summary.assetRanking.map((asset, idx) => {
                  const topMotive = Object.entries(asset.reasons).sort((a, b) => b[1] - a[1])[0];
                  return (
                    <div
                      key={asset.assetId}
                      className="p-3 border border-slate-100 rounded-xl hover:bg-slate-50 transition flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="bg-slate-100 text-slate-700 font-bold text-xxs px-2 py-0.5 rounded font-mono">
                            #{idx + 1}
                          </span>
                          <span className="font-sans font-bold text-slate-900 text-xs truncate">{asset.assetName}</span>
                        </div>
                        <span className="block text-[10px] text-slate-500 font-mono">Código: {asset.assetId}</span>
                        {topMotive && topMotive[1] > 0 && (
                          <span className="text-[10px] bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded inline-block font-semibold uppercase">
                            Principal: {topMotive[0]} ({topMotive[1]} un)
                          </span>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <strong className="text-slate-900 font-mono text-sm block">{asset.totalQty} un</strong>
                        <span className="text-[11px] font-bold text-indigo-600 font-mono block">
                          {asset.percentage.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  );
                })}
                {summary.assetRanking.length === 0 && (
                  <div className="text-center py-12 text-xs text-slate-400 italic">
                    Nenhum registro detalhado por ativo de giro para os filtros selecionados.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Resumo Rápido: Top 5 Veículos Críticos + Botão para Guia Completa */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-sans font-bold text-slate-900 text-sm uppercase flex items-center gap-2">
                  <Truck className="h-4 w-4 text-red-600" />
                  <span>Top Veículos com Maior % de Refugo & Equipes</span>
                </h3>
                <p className="text-xxs text-slate-400 mt-0.5">
                  Prévia das placas com maior índice percentual de avaria e seus respectivos motoristas e ajudantes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('ranking_veiculos')}
                className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <Percent className="h-3.5 w-3.5" />
                <span>Abrir Ranking Completo de Veículos & Equipes</span>
              </button>
            </div>

            {sortedVehicles.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-400 italic">
                Nenhum veículo com refugo registrado neste recorte.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {sortedVehicles.slice(0, 6).map((v, idx) => {
                  const isCrit = summary.criticalVehiclePlates.has(v.plate);
                  return (
                    <div
                      key={v.plate}
                      className={`p-4 rounded-xl border ${
                        isCrit ? 'border-red-200 bg-red-50/30' : 'border-slate-200 bg-slate-50/40'
                      } space-y-2.5`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-extrabold text-slate-500">#{idx + 1}</span>
                          <span className="bg-slate-900 text-white font-mono text-xs font-extrabold px-2.5 py-0.5 rounded">
                            {v.plate}
                          </span>
                          {isCrit && (
                            <span className="text-[9px] font-extrabold bg-red-600 text-white px-1.5 py-0.5 rounded uppercase">
                              Crítico
                            </span>
                          )}
                        </div>
                        <div className="text-right">
                          <span className="font-mono font-extrabold text-base text-red-600 block">
                            {v.refugoRatePct !== null ? `${v.refugoRatePct.toFixed(2)}%` : `${v.shareOfTotalPct.toFixed(1)}% part.`}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500">{v.totalRefugoQty} un refugadas</span>
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-600 space-y-1 border-t border-slate-200/70 pt-2">
                        <div className="truncate">
                          <strong className="text-slate-700">Motorista(s):</strong>{' '}
                          {v.driversInvolved.map(d => d.name).join(', ') || 'Não informado'}
                        </div>
                        <div className="truncate">
                          <strong className="text-slate-700">Ajudante(s):</strong>{' '}
                          {v.helpersInvolved.length > 0 ? v.helpersInvolved.map(h => h.name).join(', ') : 'Sem ajudante informado'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Resumo Rápido: Top Motoristas e Ajudantes com Maior Refugo */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-sans font-bold text-slate-900 text-sm uppercase flex items-center gap-2">
                  <Users className="h-4 w-4 text-indigo-600" />
                  <span>Top Colaboradores com Maior Refugo (Motoristas & Ajudantes)</span>
                </h3>
                <p className="text-xxs text-slate-400 mt-0.5">
                  Prévia dos profissionais com maior índice percentual e volume de refugo (incluindo faltas de A.G.).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('ranking_colaboradores')}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <Award className="h-3.5 w-3.5" />
                <span>Abrir Ranking por Colaboradores</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-50/60 border border-slate-200/80 rounded-xl p-4 space-y-2.5">
                <span className="text-[11px] font-bold uppercase text-red-700 flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>Top Motoristas ({summary.driverRanking.length})</span>
                </span>
                {summary.driverRanking.slice(0, 4).map((drv, idx) => (
                  <div key={drv.key} className="bg-white p-2.5 rounded-lg border border-slate-200 flex items-center justify-between text-xs">
                    <div className="min-w-0 pr-2">
                      <span className="font-mono text-[10px] font-bold text-slate-400 mr-1.5">#{idx + 1}</span>
                      <span className="font-bold text-slate-800 truncate">{drv.name}</span>
                      <span className="block text-[10px] text-slate-400 font-mono truncate">
                        {drv.platesList.map(p => p.plate).join(', ')}
                      </span>
                    </div>
                    <div className="text-right font-mono shrink-0">
                      <strong className="text-red-600 block">
                        {drv.refugoRatePct !== null ? `${drv.refugoRatePct.toFixed(2)}%` : `${drv.shareOfTotalPct.toFixed(1)}% part.`}
                      </strong>
                      <span className="text-[10px] text-slate-500">{drv.totalRefugoQty} un</span>
                    </div>
                  </div>
                ))}
                {summary.driverRanking.length === 0 && (
                  <p className="text-xs text-slate-400 italic py-4 text-center">Nenhum motorista com refugo.</p>
                )}
              </div>

              <div className="bg-slate-50/60 border border-slate-200/80 rounded-xl p-4 space-y-2.5">
                <span className="text-[11px] font-bold uppercase text-indigo-700 flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" />
                  <span>Top Ajudantes ({summary.helperRanking.length})</span>
                </span>
                {summary.helperRanking.slice(0, 4).map((hlp, idx) => (
                  <div key={hlp.key} className="bg-white p-2.5 rounded-lg border border-slate-200 flex items-center justify-between text-xs">
                    <div className="min-w-0 pr-2">
                      <span className="font-mono text-[10px] font-bold text-slate-400 mr-1.5">#{idx + 1}</span>
                      <span className="font-bold text-slate-800 truncate">{hlp.name}</span>
                      <span className="block text-[10px] text-slate-400 font-mono truncate">
                        {hlp.platesList.map(p => p.plate).join(', ')}
                      </span>
                    </div>
                    <div className="text-right font-mono shrink-0">
                      <strong className="text-indigo-700 block">
                        {hlp.refugoRatePct !== null ? `${hlp.refugoRatePct.toFixed(2)}%` : `${hlp.shareOfTotalPct.toFixed(1)}% part.`}
                      </strong>
                      <span className="text-[10px] text-slate-500">{hlp.totalRefugoQty} un</span>
                    </div>
                  </div>
                ))}
                {summary.helperRanking.length === 0 && (
                  <p className="text-xs text-slate-400 italic py-4 text-center">Nenhum ajudante com refugo.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: RANKING POR COLABORADORES (MOTORISTAS & AJUDANTES) */}
      {currentSubTab === 'ranking_colaboradores' && (
        <div className="space-y-6" id="guia_ranking_colaboradores_refugo">
          {/* Controls bar */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="font-sans font-bold text-slate-900 text-sm sm:text-base uppercase flex items-center gap-2">
                  <Users className="h-4.5 w-4.5 text-red-600" />
                  <span>Ranking por Colaboradores — Motoristas e Ajudantes</span>
                </h3>
                <p className="text-xxs text-slate-500 mt-0.5">
                  Índice calculado por colaborador: <strong className="font-mono">((Refugos Apontados + Faltas de A.G.) / Volume de A.G. Auditado) × 100</strong>. Inclui conferência física, Blitz e Liga DPO.
                </p>
              </div>

              <button
                type="button"
                onClick={handleExportCollaboratorsCsv}
                disabled={sortedCollabDrivers.length === 0 && sortedCollabHelpers.length === 0}
                className="bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-sans font-bold text-xs px-3.5 py-2 rounded-xl flex items-center gap-2 transition cursor-pointer shrink-0 self-start lg:self-auto"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Exportar CSV Colaboradores</span>
              </button>
            </div>

            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-2 border-t border-slate-100">
              {/* Role Filter */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setCollabRoleFilter('ambos')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      collabRoleFilter === 'ambos' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Motoristas & Ajudantes ({sortedCollabDrivers.length + sortedCollabHelpers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCollabRoleFilter('MOTORISTA')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      collabRoleFilter === 'MOTORISTA' ? 'bg-red-600 text-white shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Motoristas ({sortedCollabDrivers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCollabRoleFilter('AJUDANTE')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      collabRoleFilter === 'AJUDANTE' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Ajudantes ({sortedCollabHelpers.length})
                  </button>
                </div>

                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyMeasuredCollabs}
                    onChange={e => setOnlyMeasuredCollabs(e.target.checked)}
                    className="rounded text-red-600 focus:ring-red-500"
                  />
                  <span>Apenas com vol. A.G. medido</span>
                </label>
              </div>

              {/* Sort Mode */}
              <div className="flex flex-wrap items-center bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setCollabSortMode('maior_indice')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    collabSortMode === 'maior_indice' ? 'bg-white text-red-700 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Maior % Refugo
                </button>
                <button
                  type="button"
                  onClick={() => setCollabSortMode('maior_volume')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    collabSortMode === 'maior_volume' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Maior Volume (un)
                </button>
                <button
                  type="button"
                  onClick={() => setCollabSortMode('maior_participacao')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    collabSortMode === 'maior_participacao' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Maior % Participação
                </button>
                <button
                  type="button"
                  onClick={() => setCollabSortMode('maior_incidencia')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    collabSortMode === 'maior_incidencia' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Mais Viagens c/ Refugo
                </button>
              </div>
            </div>
          </div>

          {/* Summary Podium Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-red-200 p-4 shadow-xs flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-extrabold uppercase text-red-700 bg-red-50 px-2 py-0.5 rounded">
                  #1 Motorista Ofensor
                </span>
                <UserCheck className="h-4 w-4 text-red-600" />
              </div>
              {sortedCollabDrivers[0] ? (
                <>
                  <div>
                    <strong className="font-sans text-sm font-extrabold text-slate-900 block truncate">
                      {sortedCollabDrivers[0].name}
                    </strong>
                    <span className="text-[11px] font-mono text-slate-500">
                      Matrícula: {sortedCollabDrivers[0].id} • {sortedCollabDrivers[0].tripsWithRefugo}/{sortedCollabDrivers[0].totalTrips} viagens
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between pt-2 border-t border-slate-100 font-mono">
                    <strong className="text-lg font-extrabold text-red-600">
                      {sortedCollabDrivers[0].refugoRatePct !== null
                        ? `${sortedCollabDrivers[0].refugoRatePct.toFixed(2)}%`
                        : `${sortedCollabDrivers[0].shareOfTotalPct.toFixed(1)}% part.`}
                    </strong>
                    <span className="text-xs font-bold text-slate-700">
                      {sortedCollabDrivers[0].totalRefugoQty} un ({sortedCollabDrivers[0].pointedRefugoQty}ap + {sortedCollabDrivers[0].assetShortageQty}flt)
                    </span>
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-400 italic py-3">Sem motorista com refugo neste filtro.</p>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-indigo-200 p-4 shadow-xs flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-extrabold uppercase text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                  #1 Ajudante Ofensor
                </span>
                <Users className="h-4 w-4 text-indigo-600" />
              </div>
              {sortedCollabHelpers[0] ? (
                <>
                  <div>
                    <strong className="font-sans text-sm font-extrabold text-slate-900 block truncate">
                      {sortedCollabHelpers[0].name}
                    </strong>
                    <span className="text-[11px] font-mono text-slate-500">
                      ID: {sortedCollabHelpers[0].id} • {sortedCollabHelpers[0].tripsWithRefugo}/{sortedCollabHelpers[0].totalTrips} viagens
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between pt-2 border-t border-slate-100 font-mono">
                    <strong className="text-lg font-extrabold text-indigo-700">
                      {sortedCollabHelpers[0].refugoRatePct !== null
                        ? `${sortedCollabHelpers[0].refugoRatePct.toFixed(2)}%`
                        : `${sortedCollabHelpers[0].shareOfTotalPct.toFixed(1)}% part.`}
                    </strong>
                    <span className="text-xs font-bold text-slate-700">
                      {sortedCollabHelpers[0].totalRefugoQty} un ({sortedCollabHelpers[0].pointedRefugoQty}ap + {sortedCollabHelpers[0].assetShortageQty}flt)
                    </span>
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-400 italic py-3">Sem ajudante com refugo neste filtro.</p>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-extrabold uppercase text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                  Consolidado Colaboradores
                </span>
                <Award className="h-4 w-4 text-amber-500" />
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="bg-red-50/60 border border-red-100 p-2 rounded-xl">
                  <span className="text-[9px] font-mono uppercase text-red-700 block font-bold">Motoristas</span>
                  <strong className="font-mono text-lg font-extrabold text-slate-900">{sortedCollabDrivers.length}</strong>
                </div>
                <div className="bg-indigo-50/60 border border-indigo-100 p-2 rounded-xl">
                  <span className="text-[9px] font-mono uppercase text-indigo-700 block font-bold">Ajudantes</span>
                  <strong className="font-mono text-lg font-extrabold text-slate-900">{sortedCollabHelpers.length}</strong>
                </div>
              </div>
              <div className="text-[11px] font-mono text-slate-500 pt-1 border-t border-slate-100 flex justify-between">
                <span>Refugo Total Recorte:</span>
                <strong className="text-slate-900">{summary.totalRefugos.toLocaleString('pt-BR')} un</strong>
              </div>
            </div>
          </div>

          {/* Ranking Columns */}
          <div className={`grid grid-cols-1 ${collabRoleFilter === 'ambos' ? 'xl:grid-cols-2' : ''} gap-6`}>
            {collabRoleFilter !== 'AJUDANTE' && (
              <div className="space-y-3">
                <div className="bg-white rounded-2xl border border-red-200 px-4 py-3 flex items-center justify-between shadow-xs">
                  <div className="flex items-center gap-2">
                    <div className="p-2 bg-red-50 text-red-600 rounded-xl">
                      <UserCheck className="h-4 w-4" />
                    </div>
                    <div>
                      <h4 className="font-sans font-bold text-slate-900 text-xs sm:text-sm uppercase">
                        Ranking de Motoristas ({sortedCollabDrivers.length})
                      </h4>
                      <span className="text-[10px] text-slate-400">
                        Motoristas não cadastrados consolidados em índice único DIARISTA
                      </span>
                    </div>
                  </div>
                </div>

                {sortedCollabDrivers.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-400 italic">
                    Nenhum motorista com refugo encontrado para os filtros aplicados.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {sortedCollabDrivers.map((person, idx) => {
                      const expandKey = `MOT_${person.key}`;
                      const isExpanded = Boolean(expandedCollabKeys[expandKey]);
                      const barWidth =
                        person.refugoRatePct !== null
                          ? Math.min(100, Math.max(4, person.refugoRatePct * 5))
                          : Math.min(100, Math.max(4, person.shareOfTotalPct));
                      const topMotives = Object.entries(person.reasons)
                        .filter(([, q]) => q > 0)
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 3);

                      return (
                        <div
                          key={expandKey}
                          className={`bg-white rounded-2xl border transition shadow-xs overflow-hidden ${
                            idx === 0 ? 'border-red-300' : 'border-slate-200'
                          }`}
                        >
                          <div className="p-4 space-y-3">
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <div className="flex items-start gap-3 min-w-0">
                                <div
                                  className={`w-9 h-9 rounded-xl flex items-center justify-center font-mono font-extrabold text-xs shrink-0 ${
                                    idx === 0
                                      ? 'bg-red-600 text-white'
                                      : idx <= 2
                                      ? 'bg-amber-500 text-white'
                                      : 'bg-slate-900 text-white'
                                  }`}
                                >
                                  #{idx + 1}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-sans font-extrabold text-slate-900 text-sm truncate">
                                      {person.name}
                                    </span>
                                    {person.key === 'DIARISTA_UNIFICADO' && (
                                      <span className="text-[9px] font-bold uppercase bg-amber-100 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded">
                                        Índice Único (Não Cadastrados)
                                      </span>
                                    )}
                                    {person.involvedInCriticalVehicles && (
                                      <span className="text-[9px] font-bold uppercase bg-red-100 text-red-800 border border-red-200 px-1.5 py-0.5 rounded">
                                        Veículo Crítico
                                      </span>
                                    )}
                                    {person.blitzTrips > 0 && (
                                      <span className="text-[9px] font-bold uppercase bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded">
                                        {person.blitzTrips} Blitz
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[11px] font-mono text-slate-500 block mt-0.5">
                                    Matrícula: <strong>{person.id}</strong> • {person.tripsWithRefugo}/{person.totalTrips} viagens c/ refugo ({person.incidenceRatePct.toFixed(0)}%)
                                  </span>
                                </div>
                              </div>

                              <div className="grid grid-cols-3 gap-2 text-right shrink-0">
                                <div className="bg-red-50 border border-red-100 px-2.5 py-1.5 rounded-xl">
                                  <span className="text-[9px] font-mono font-bold text-red-700 uppercase block">% Refugo</span>
                                  <strong className="font-mono text-sm font-extrabold text-red-700">
                                    {person.refugoRatePct !== null ? `${person.refugoRatePct.toFixed(2)}%` : 'S/ Vol.'}
                                  </strong>
                                </div>
                                <div className="bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-xl">
                                  <span className="text-[9px] font-mono font-bold text-slate-500 uppercase block">% Total</span>
                                  <strong className="font-mono text-sm font-extrabold text-slate-800">
                                    {person.shareOfTotalPct.toFixed(1)}%
                                  </strong>
                                </div>
                                <div className="bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-xl">
                                  <span className="text-[9px] font-mono font-bold text-slate-500 uppercase block">Total</span>
                                  <strong className="font-mono text-sm font-extrabold text-slate-900">
                                    {person.totalRefugoQty} un
                                  </strong>
                                  <span className="text-[9px] font-mono text-slate-400 block">
                                    Ap:{person.pointedRefugoQty} • Flt:{person.assetShortageQty}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${idx === 0 ? 'bg-red-600' : 'bg-amber-500'}`}
                                style={{ width: `${barWidth}%` }}
                              />
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                              <div className="flex flex-wrap gap-1.5">
                                {person.platesList.map(pl => {
                                  const isCritPlate = summary.criticalVehiclePlates.has(pl.plate);
                                  return (
                                    <span
                                      key={pl.plate}
                                      className={`font-mono font-bold px-2 py-0.5 rounded border ${
                                        isCritPlate
                                          ? 'bg-red-50 text-red-800 border-red-200'
                                          : 'bg-slate-50 text-slate-700 border-slate-200'
                                      }`}
                                    >
                                      {pl.plate}: {pl.refugoQty} un{pl.refugoRatePct !== null ? ` (${pl.refugoRatePct.toFixed(2)}%)` : ''}
                                    </span>
                                  );
                                })}
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {topMotives.map(([mot, q]) => (
                                  <span key={mot} className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-semibold uppercase">
                                    {mot}: {q}
                                  </span>
                                ))}
                              </div>
                            </div>

                            <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                              <span className="text-[10px] font-mono text-slate-400">
                                Vol. A.G. Auditado: <strong className="text-slate-700">{person.measuredVolume > 0 ? `${person.measuredVolume.toLocaleString('pt-BR')} un` : 'Estimado'}</strong>
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCollabKeys(prev => ({ ...prev, [expandKey]: !prev[expandKey] }))
                                }
                                className="text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 transition cursor-pointer"
                              >
                                {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                <span>{isExpanded ? 'Ocultar mapas' : `Ver mapas e detalhes (${person.records.length})`}</span>
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="bg-slate-50 border-t border-slate-200 p-3 overflow-x-auto">
                              <table className="w-full text-left text-[11px]">
                                <thead>
                                  <tr className="text-[9px] font-mono uppercase text-slate-500 border-b border-slate-200">
                                    <th className="py-1.5 pr-2">Data</th>
                                    <th className="py-1.5 pr-2">Mapa</th>
                                    <th className="py-1.5 pr-2">Placa</th>
                                    <th className="py-1.5 pr-2">Ajudante</th>
                                    <th className="py-1.5 pr-2 text-right">Apont.</th>
                                    <th className="py-1.5 pr-2 text-right">Falta A.G.</th>
                                    <th className="py-1.5 pr-2 text-right">Total</th>
                                    <th className="py-1.5 pr-2 text-right">% Ref.</th>
                                    <th className="py-1.5">Motivos</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200/70">
                                  {person.records.map(rec => (
                                    <tr key={rec.id + rec.source} className="hover:bg-white">
                                      <td className="py-1.5 pr-2 font-mono text-slate-600 whitespace-nowrap">{formatBrDate(rec.date)}</td>
                                      <td className="py-1.5 pr-2 font-mono font-bold text-slate-900 whitespace-nowrap">
                                        {rec.routeMap}
                                        {rec.isBlitz && <span className="ml-1 text-[8px] bg-indigo-100 text-indigo-800 px-1 rounded">BLITZ</span>}
                                      </td>
                                      <td className="py-1.5 pr-2 font-mono font-bold text-slate-800">{rec.plate}</td>
                                      <td className="py-1.5 pr-2 text-slate-700">{rec.helperName}</td>
                                      <td className="py-1.5 pr-2 text-right font-mono">{rec.pointedRefugoQty}</td>
                                      <td className="py-1.5 pr-2 text-right font-mono font-bold text-rose-600">{rec.assetShortageQty || '-'}</td>
                                      <td className="py-1.5 pr-2 text-right font-mono font-bold text-red-700">{rec.refugoQty} un</td>
                                      <td className="py-1.5 pr-2 text-right font-mono font-bold">{rec.refugoRatePct !== null ? `${rec.refugoRatePct.toFixed(2)}%` : '-'}</td>
                                      <td className="py-1.5 text-slate-600">{rec.motivesSummary}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {collabRoleFilter !== 'MOTORISTA' && (
              <div className="space-y-3">
                <div className="bg-white rounded-2xl border border-indigo-200 px-4 py-3 flex items-center justify-between shadow-xs">
                  <div className="flex items-center gap-2">
                    <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
                      <Users className="h-4 w-4" />
                    </div>
                    <div>
                      <h4 className="font-sans font-bold text-slate-900 text-xs sm:text-sm uppercase">
                        Ranking de Ajudantes ({sortedCollabHelpers.length})
                      </h4>
                      <span className="text-[10px] text-slate-400">
                        Inclui atribuições diretas e viagens com motorista diarista/não cadastrado
                      </span>
                    </div>
                  </div>
                </div>

                {sortedCollabHelpers.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-400 italic">
                    Nenhum ajudante com refugo encontrado para os filtros aplicados.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {sortedCollabHelpers.map((person, idx) => {
                      const expandKey = `AJU_${person.key}`;
                      const isExpanded = Boolean(expandedCollabKeys[expandKey]);
                      const barWidth =
                        person.refugoRatePct !== null
                          ? Math.min(100, Math.max(4, person.refugoRatePct * 5))
                          : Math.min(100, Math.max(4, person.shareOfTotalPct));
                      const topMotives = Object.entries(person.reasons)
                        .filter(([, q]) => q > 0)
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 3);

                      return (
                        <div
                          key={expandKey}
                          className={`bg-white rounded-2xl border transition shadow-xs overflow-hidden ${
                            idx === 0 ? 'border-indigo-300' : 'border-slate-200'
                          }`}
                        >
                          <div className="p-4 space-y-3">
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <div className="flex items-start gap-3 min-w-0">
                                <div
                                  className={`w-9 h-9 rounded-xl flex items-center justify-center font-mono font-extrabold text-xs shrink-0 ${
                                    idx === 0
                                      ? 'bg-indigo-600 text-white'
                                      : idx <= 2
                                      ? 'bg-amber-500 text-white'
                                      : 'bg-slate-700 text-white'
                                  }`}
                                >
                                  #{idx + 1}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-sans font-extrabold text-slate-900 text-sm truncate">
                                      {person.name}
                                    </span>
                                    {person.involvedInCriticalVehicles && (
                                      <span className="text-[9px] font-bold uppercase bg-red-100 text-red-800 border border-red-200 px-1.5 py-0.5 rounded">
                                        Veículo Crítico
                                      </span>
                                    )}
                                    {person.blitzTrips > 0 && (
                                      <span className="text-[9px] font-bold uppercase bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded">
                                        {person.blitzTrips} Blitz
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[11px] font-mono text-slate-500 block mt-0.5">
                                    Matrícula/ID: <strong>{person.id}</strong> • {person.tripsWithRefugo}/{person.totalTrips} viagens c/ refugo ({person.incidenceRatePct.toFixed(0)}%)
                                  </span>
                                </div>
                              </div>

                              <div className="grid grid-cols-3 gap-2 text-right shrink-0">
                                <div className="bg-indigo-50 border border-indigo-100 px-2.5 py-1.5 rounded-xl">
                                  <span className="text-[9px] font-mono font-bold text-indigo-700 uppercase block">% Refugo</span>
                                  <strong className="font-mono text-sm font-extrabold text-indigo-700">
                                    {person.refugoRatePct !== null ? `${person.refugoRatePct.toFixed(2)}%` : 'S/ Vol.'}
                                  </strong>
                                </div>
                                <div className="bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-xl">
                                  <span className="text-[9px] font-mono font-bold text-slate-500 uppercase block">% Total</span>
                                  <strong className="font-mono text-sm font-extrabold text-slate-800">
                                    {person.shareOfTotalPct.toFixed(1)}%
                                  </strong>
                                </div>
                                <div className="bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-xl">
                                  <span className="text-[9px] font-mono font-bold text-slate-500 uppercase block">Total</span>
                                  <strong className="font-mono text-sm font-extrabold text-slate-900">
                                    {person.totalRefugoQty} un
                                  </strong>
                                  <span className="text-[9px] font-mono text-slate-400 block">
                                    Ap:{person.pointedRefugoQty} • Flt:{person.assetShortageQty}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${idx === 0 ? 'bg-indigo-600' : 'bg-amber-500'}`}
                                style={{ width: `${barWidth}%` }}
                              />
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                              <div className="flex flex-wrap gap-1.5">
                                {person.platesList.map(pl => {
                                  const isCritPlate = summary.criticalVehiclePlates.has(pl.plate);
                                  return (
                                    <span
                                      key={pl.plate}
                                      className={`font-mono font-bold px-2 py-0.5 rounded border ${
                                        isCritPlate
                                          ? 'bg-red-50 text-red-800 border-red-200'
                                          : 'bg-slate-50 text-slate-700 border-slate-200'
                                      }`}
                                    >
                                      {pl.plate}: {pl.refugoQty} un{pl.refugoRatePct !== null ? ` (${pl.refugoRatePct.toFixed(2)}%)` : ''}
                                    </span>
                                  );
                                })}
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {topMotives.map(([mot, q]) => (
                                  <span key={mot} className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-semibold uppercase">
                                    {mot}: {q}
                                  </span>
                                ))}
                              </div>
                            </div>

                            <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                              <span className="text-[10px] font-mono text-slate-400">
                                Vol. A.G. Auditado: <strong className="text-slate-700">{person.measuredVolume > 0 ? `${person.measuredVolume.toLocaleString('pt-BR')} un` : 'Estimado'}</strong>
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCollabKeys(prev => ({ ...prev, [expandKey]: !prev[expandKey] }))
                                }
                                className="text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 transition cursor-pointer"
                              >
                                {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                <span>{isExpanded ? 'Ocultar mapas' : `Ver mapas e detalhes (${person.records.length})`}</span>
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="bg-slate-50 border-t border-slate-200 p-3 overflow-x-auto">
                              <table className="w-full text-left text-[11px]">
                                <thead>
                                  <tr className="text-[9px] font-mono uppercase text-slate-500 border-b border-slate-200">
                                    <th className="py-1.5 pr-2">Data</th>
                                    <th className="py-1.5 pr-2">Mapa</th>
                                    <th className="py-1.5 pr-2">Placa</th>
                                    <th className="py-1.5 pr-2">Motorista</th>
                                    <th className="py-1.5 pr-2 text-right">Apont.</th>
                                    <th className="py-1.5 pr-2 text-right">Falta A.G.</th>
                                    <th className="py-1.5 pr-2 text-right">Total</th>
                                    <th className="py-1.5 pr-2 text-right">% Ref.</th>
                                    <th className="py-1.5">Motivos</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200/70">
                                  {person.records.map(rec => (
                                    <tr key={rec.id + rec.source} className="hover:bg-white">
                                      <td className="py-1.5 pr-2 font-mono text-slate-600 whitespace-nowrap">{formatBrDate(rec.date)}</td>
                                      <td className="py-1.5 pr-2 font-mono font-bold text-slate-900 whitespace-nowrap">
                                        {rec.routeMap}
                                        {rec.isBlitz && <span className="ml-1 text-[8px] bg-indigo-100 text-indigo-800 px-1 rounded">BLITZ</span>}
                                      </td>
                                      <td className="py-1.5 pr-2 font-mono font-bold text-slate-800">{rec.plate}</td>
                                      <td className="py-1.5 pr-2 text-slate-700">{rec.driverName}</td>
                                      <td className="py-1.5 pr-2 text-right font-mono">{rec.pointedRefugoQty}</td>
                                      <td className="py-1.5 pr-2 text-right font-mono font-bold text-rose-600">{rec.assetShortageQty || '-'}</td>
                                      <td className="py-1.5 pr-2 text-right font-mono font-bold text-indigo-700">{rec.refugoQty} un</td>
                                      <td className="py-1.5 pr-2 text-right font-mono font-bold">{rec.refugoRatePct !== null ? `${rec.refugoRatePct.toFixed(2)}%` : '-'}</td>
                                      <td className="py-1.5 text-slate-600">{rec.motivesSummary}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: RANKING DE VEÍCULOS (% REFUGO) + MOTORISTAS E AJUDANTES ENVOLVIDOS */}
      {currentSubTab === 'ranking_veiculos' && (
        <div className="space-y-6" id="guia_ranking_veiculos_refugo">
          {/* Controls bar */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="font-sans font-bold text-slate-900 text-sm uppercase flex items-center gap-2">
                <Truck className="h-4 w-4 text-red-600" />
                <span>Ranking de Veículos com Maior Percentual de Refugo</span>
              </h3>
              <p className="text-xxs text-slate-500 mt-0.5">
                Cálculo: média das conferências elegíveis (Blitz ou com refugo/falta de A.G.) usando apenas os ativos de giro daqueles veículos. Índice médio global:{' '}
                <strong className="font-mono text-red-600">{summary.globalRefugoIndexPct.toFixed(2)}%</strong>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyMeasuredVehicles}
                  onChange={e => setOnlyMeasuredVehicles(e.target.checked)}
                  className="rounded text-red-600 focus:ring-red-500"
                />
                <span>Apenas com vol. A.G. medido</span>
              </label>

              <div className="flex items-center bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setVehicleSortMode('maior_indice')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    vehicleSortMode === 'maior_indice' ? 'bg-white text-red-700 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Maior % Refugo
                </button>
                <button
                  type="button"
                  onClick={() => setVehicleSortMode('maior_participacao')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    vehicleSortMode === 'maior_participacao' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Maior % Participação
                </button>
                <button
                  type="button"
                  onClick={() => setVehicleSortMode('maior_volume')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    vehicleSortMode === 'maior_volume' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Maior Volume (un)
                </button>
              </div>
            </div>
          </div>

          {/* Vehicle Ranking List */}
          {sortedVehicles.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center text-xs text-slate-400 italic">
              Nenhum veículo com refugo ou falta de ativo encontrado para os filtros aplicados.
            </div>
          ) : (
            <div className="space-y-3">
              {sortedVehicles.map((v, idx) => {
                const isCritical = summary.criticalVehiclePlates.has(v.plate);
                const isExpanded = Boolean(expandedVehiclePlates[v.plate]);
                const barWidth =
                  v.refugoRatePct !== null
                    ? Math.min(100, Math.max(4, v.refugoRatePct * 5))
                    : Math.min(100, Math.max(4, v.shareOfTotalPct));

                return (
                  <div
                    key={v.plate}
                    className={`bg-white rounded-2xl border transition shadow-xs overflow-hidden ${
                      isCritical ? 'border-red-300' : 'border-slate-200'
                    }`}
                  >
                    <div className="p-4 sm:p-5 space-y-4">
                      {/* Top row */}
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="flex items-start sm:items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center font-mono font-extrabold text-xs shrink-0 ${
                              idx === 0
                                ? 'bg-red-600 text-white'
                                : idx <= 2
                                ? 'bg-amber-500 text-white'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            #{idx + 1}
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="bg-slate-900 text-white font-mono text-sm font-extrabold px-2.5 py-0.5 rounded-md">
                                {v.plate}
                              </span>
                              {isCritical && (
                                <span className="bg-red-100 text-red-800 border border-red-200 font-mono text-[10px] font-extrabold px-2 py-0.5 rounded uppercase">
                                  Veículo Crítico
                                </span>
                              )}
                              {v.assetShortageQty > 0 && (
                                <span className="bg-rose-100 text-rose-800 border border-rose-200 font-mono text-[10px] font-bold px-2 py-0.5 rounded uppercase">
                                  {v.assetShortageQty} Falta A.G.
                                </span>
                              )}
                              {v.blitzTrips > 0 && (
                                <span className="bg-indigo-100 text-indigo-800 font-mono text-[10px] font-bold px-2 py-0.5 rounded uppercase">
                                  {v.blitzTrips} Blitz
                                </span>
                              )}
                              <span className="text-[11px] font-mono text-slate-500">
                                {v.tripsWithRefugo}/{v.totalTrips} viagens ({v.incidenceRatePct.toFixed(0)}%)
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 mt-1">
                              Principal ofensa: <strong className="text-slate-800 uppercase">{v.topMotive}</strong>
                            </div>
                          </div>
                        </div>

                        {/* Metrics */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-left sm:text-right shrink-0">
                          <div className="bg-red-50/70 border border-red-100 px-3 py-2 rounded-xl">
                            <span className="text-[9px] font-mono font-bold text-red-700 uppercase block">% Refugo</span>
                            <strong className="font-mono text-base font-extrabold text-red-700">
                              {v.refugoRatePct !== null ? `${v.refugoRatePct.toFixed(2)}%` : 'S/ Vol. A.G.'}
                            </strong>
                          </div>
                          <div className="bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl">
                            <span className="text-[9px] font-mono font-bold text-slate-500 uppercase block">% do Total</span>
                            <strong className="font-mono text-base font-extrabold text-slate-800">
                              {v.shareOfTotalPct.toFixed(1)}%
                            </strong>
                          </div>
                          <div className="bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl">
                            <span className="text-[9px] font-mono font-bold text-slate-500 uppercase block">Total c/ Faltas</span>
                            <strong className="font-mono text-base font-extrabold text-slate-900">
                              {v.totalRefugoQty} un
                            </strong>
                            <span className="text-[9px] font-mono text-slate-400 block">
                              Ap:{v.pointedRefugoQty} • Flt:{v.assetShortageQty}
                            </span>
                          </div>
                          <div className="bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl">
                            <span className="text-[9px] font-mono font-bold text-slate-500 uppercase block">A.G. Auditado</span>
                            <strong className="font-mono text-base font-extrabold text-slate-700">
                              {v.measuredVolume > 0 ? `${v.measuredVolume.toLocaleString('pt-BR')} un` : 'Estimado'}
                            </strong>
                          </div>
                        </div>
                      </div>

                      {/* Progress bar */}
                      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${isCritical ? 'bg-red-600' : 'bg-amber-500'}`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>

                      {/* Drivers & Helpers involved on this vehicle */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                        <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-3 space-y-2">
                          <span className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1.5">
                            <UserCheck className="h-3.5 w-3.5 text-slate-600" />
                            <span>Motoristas Envolvidos neste Veículo ({v.driversInvolved.length})</span>
                          </span>
                          <div className="space-y-1.5">
                            {v.driversInvolved.map(drv => (
                              <div
                                key={drv.key}
                                className="flex items-center justify-between text-xs bg-white px-2.5 py-1.5 rounded-lg border border-slate-100"
                              >
                                <div className="min-w-0 pr-2">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="font-bold text-slate-800 block truncate">{drv.name}</span>
                                    {drv.key === 'DIARISTA_UNIFICADO' && (
                                      <span className="text-[9px] font-bold uppercase bg-amber-100 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded shrink-0">
                                        Unificado
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[10px] font-mono text-slate-400">
                                    {drv.key === 'DIARISTA_UNIFICADO' ? 'Motoristas não cadastrados' : drv.id} • Ap:{drv.pointedRefugoQty} / Flt:{drv.assetShortageQty} • {drv.tripsWithRefugo}/{drv.tripsCount} viagens
                                  </span>
                                </div>
                                <div className="text-right shrink-0 font-mono">
                                  <strong className="text-red-600 block">
                                    {drv.refugoQty} un {drv.refugoRatePct !== null ? `(${drv.refugoRatePct.toFixed(2)}%)` : ''}
                                  </strong>
                                  <span className="text-[10px] text-slate-500">
                                    {drv.shareInVehiclePct.toFixed(0)}% da placa
                                  </span>
                                </div>
                              </div>
                            ))}
                            {v.driversInvolved.length === 0 && (
                              <span className="text-[11px] text-slate-400 italic">Nenhum motorista identificado.</span>
                            )}
                          </div>
                        </div>

                        <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-3 space-y-2">
                          <span className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5 text-indigo-600" />
                            <span>Ajudantes Envolvidos neste Veículo ({v.helpersInvolved.length})</span>
                          </span>
                          <div className="space-y-1.5">
                            {v.helpersInvolved.map(hlp => (
                              <div
                                key={hlp.key}
                                className="flex items-center justify-between text-xs bg-white px-2.5 py-1.5 rounded-lg border border-slate-100"
                              >
                                <div className="min-w-0 pr-2">
                                  <span className="font-bold text-slate-800 block truncate">{hlp.name}</span>
                                  <span className="text-[10px] font-mono text-slate-400">
                                    {hlp.id} • Ap:{hlp.pointedRefugoQty} / Flt:{hlp.assetShortageQty} • {hlp.tripsWithRefugo}/{hlp.tripsCount} viagens
                                  </span>
                                </div>
                                <div className="text-right shrink-0 font-mono">
                                  <strong className="text-indigo-700 block">
                                    {hlp.refugoQty} un {hlp.refugoRatePct !== null ? `(${hlp.refugoRatePct.toFixed(2)}%)` : ''}
                                  </strong>
                                  <span className="text-[10px] text-slate-500">
                                    {hlp.shareInVehiclePct.toFixed(0)}% da placa
                                  </span>
                                </div>
                              </div>
                            ))}
                            {v.helpersInvolved.length === 0 && (
                              <span className="text-[11px] text-slate-400 italic">
                                Sem ajudante vinculado nos mapas deste veículo.
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Expandable trips breakdown */}
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedVehiclePlates(prev => ({ ...prev, [v.plate]: !prev[v.plate] }))
                          }
                          className="text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-slate-100 transition cursor-pointer"
                        >
                          {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                          <span>{isExpanded ? 'Ocultar mapas' : `Ver mapas e detalhes (${v.records.length})`}</span>
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="bg-slate-50 border-t border-slate-200 p-4 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="text-[10px] font-mono uppercase text-slate-500 border-b border-slate-200">
                              <th className="py-2 pr-3">Data</th>
                              <th className="py-2 pr-3">Mapa</th>
                              <th className="py-2 pr-3">Motorista</th>
                              <th className="py-2 pr-3">Ajudante</th>
                              <th className="py-2 pr-3 text-right">Apontado</th>
                              <th className="py-2 pr-3 text-right">Falta A.G.</th>
                              <th className="py-2 pr-3 text-right">Total</th>
                              <th className="py-2 pr-3 text-right">Vol. A.G.</th>
                              <th className="py-2 pr-3 text-right">% Refugo</th>
                              <th className="py-2">Motivos / Origem</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70">
                            {v.records.map(rec => (
                              <tr key={rec.id + rec.source} className="hover:bg-white">
                                <td className="py-2 pr-3 font-mono text-slate-600 whitespace-nowrap">
                                  {formatBrDate(rec.date)}
                                </td>
                                <td className="py-2 pr-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                                  {rec.routeMap}
                                  {rec.isBlitz && (
                                    <span className="ml-1.5 text-[9px] bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded font-bold">
                                      BLITZ
                                    </span>
                                  )}
                                  {rec.isEstimated && (
                                    <span className="ml-1.5 text-[9px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-bold">
                                      EST
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 pr-3 font-semibold text-slate-800">{rec.driverName}</td>
                                <td className="py-2 pr-3 text-slate-700">{rec.helperName}</td>
                                <td className="py-2 pr-3 text-right font-mono text-slate-700">
                                  {rec.pointedRefugoQty} un
                                </td>
                                <td className="py-2 pr-3 text-right font-mono font-bold text-rose-600">
                                  {rec.assetShortageQty > 0 ? `${rec.assetShortageQty} un` : '-'}
                                </td>
                                <td className="py-2 pr-3 text-right font-mono font-bold text-red-700">
                                  {rec.refugoQty} un
                                </td>
                                <td className="py-2 pr-3 text-right font-mono text-slate-600">
                                  {rec.measuredVolume > 0 ? `${rec.measuredVolume} un` : '-'}
                                </td>
                                <td className="py-2 pr-3 text-right font-mono font-bold text-slate-800">
                                  {rec.refugoRatePct !== null ? `${rec.refugoRatePct.toFixed(2)}%` : '-'}
                                </td>
                                <td className="py-2 text-[11px] text-slate-600">{rec.motivesSummary}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* CONSOLIDATED MOTORISTAS & AJUDANTES INVOLVED IN TOP / CRITICAL VEHICLES */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="font-sans font-bold text-slate-900 text-sm sm:text-base uppercase flex items-center gap-2">
                  <Award className="h-4.5 w-4.5 text-amber-500" />
                  <span>Motoristas e Ajudantes Envolvidos nos Veículos com Maior % de Refugo</span>
                </h3>
                <p className="text-xxs text-slate-500 mt-0.5">
                  Percentual individual de refugo (incluindo faltas de ativos de giro) por colaborador e veículos operados.
                </p>
              </div>

              <div className="flex items-center bg-slate-100 p-1 rounded-xl shrink-0">
                <button
                  type="button"
                  onClick={() => setTeamFilterCriticalOnly(true)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    teamFilterCriticalOnly ? 'bg-red-600 text-white shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Nos Veículos Críticos ({summary.criticalVehiclePlates.size})
                </button>
                <button
                  type="button"
                  onClick={() => setTeamFilterCriticalOnly(false)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    !teamFilterCriticalOnly ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Todos os Veículos
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Motoristas */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-sans font-bold text-xs uppercase text-slate-700 flex items-center gap-1.5">
                    <UserCheck className="h-4 w-4 text-red-600" />
                    <span>Motoristas ({displayedDrivers.length})</span>
                  </h4>
                  <span className="text-[10px] font-mono text-slate-400">Ordenado por % refugo / volume</span>
                </div>

                <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                  {displayedDrivers.map((drv, idx) => (
                    <div
                      key={drv.key}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40 hover:bg-white transition space-y-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="bg-slate-900 text-white font-mono text-[10px] font-bold px-2 py-0.5 rounded">
                              #{idx + 1}
                            </span>
                            <span className="font-sans font-bold text-slate-900 text-xs truncate">{drv.name}</span>
                            {drv.key === 'DIARISTA_UNIFICADO' && (
                              <span className="text-[9px] font-bold uppercase bg-amber-100 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded shrink-0">
                                Índice Único (Não Cadastrados)
                              </span>
                            )}
                          </div>
                          <span className="block text-[10px] font-mono text-slate-500 mt-1">
                            Matrícula: <strong>{drv.id}</strong> • Apont: {drv.pointedRefugoQty} / Falta A.G.: {drv.assetShortageQty} • {drv.tripsWithRefugo}/{drv.totalTrips} viagens
                          </span>
                          <span className="block text-[10px] font-mono text-slate-500">
                            Principal ofensa: <strong className="text-slate-700">{drv.topReason}</strong>
                          </span>
                        </div>

                        <div className="text-right shrink-0">
                          <strong className="font-mono text-sm text-red-600 block">
                            {drv.refugoRatePct !== null
                              ? `${drv.refugoRatePct.toFixed(2)}%`
                              : `${drv.shareOfTotalPct.toFixed(1)}% part.`}
                          </strong>
                          <span className="text-[10px] font-mono text-slate-600 font-bold block">
                            {teamFilterCriticalOnly ? drv.criticalRefugoQty : drv.totalRefugoQty} un
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {drv.platesList.map(pl => {
                          const isCritPlate = summary.criticalVehiclePlates.has(pl.plate);
                          return (
                            <span
                              key={pl.plate}
                              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                                isCritPlate
                                  ? 'bg-red-50 text-red-800 border-red-200'
                                  : 'bg-white text-slate-600 border-slate-200'
                              }`}
                            >
                              {pl.plate}: {pl.refugoQty} un
                              {pl.refugoRatePct !== null ? ` (${pl.refugoRatePct.toFixed(2)}%)` : ''}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  {displayedDrivers.length === 0 && (
                    <div className="text-center py-10 text-xs text-slate-400 italic border border-dashed border-slate-200 rounded-xl">
                      Nenhum motorista encontrado para este filtro.
                    </div>
                  )}
                </div>
              </div>

              {/* Ajudantes */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-sans font-bold text-xs uppercase text-slate-700 flex items-center gap-1.5">
                    <Users className="h-4 w-4 text-indigo-600" />
                    <span>Ajudantes ({displayedHelpers.length})</span>
                  </h4>
                  <span className="text-[10px] font-mono text-slate-400">Ordenado por % refugo / volume</span>
                </div>

                <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                  {displayedHelpers.map((hlp, idx) => (
                    <div
                      key={hlp.key}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40 hover:bg-white transition space-y-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="bg-indigo-600 text-white font-mono text-[10px] font-bold px-2 py-0.5 rounded">
                              #{idx + 1}
                            </span>
                            <span className="font-sans font-bold text-slate-900 text-xs truncate">{hlp.name}</span>
                          </div>
                          <span className="block text-[10px] font-mono text-slate-500 mt-1">
                            ID: <strong>{hlp.id}</strong> • Apont: {hlp.pointedRefugoQty} / Falta A.G.: {hlp.assetShortageQty} • {hlp.tripsWithRefugo}/{hlp.totalTrips} viagens
                          </span>
                          <span className="block text-[10px] font-mono text-slate-500">
                            Principal ofensa: <strong className="text-slate-700">{hlp.topReason}</strong>
                          </span>
                        </div>

                        <div className="text-right shrink-0">
                          <strong className="font-mono text-sm text-indigo-700 block">
                            {hlp.refugoRatePct !== null
                              ? `${hlp.refugoRatePct.toFixed(2)}%`
                              : `${hlp.shareOfTotalPct.toFixed(1)}% part.`}
                          </strong>
                          <span className="text-[10px] font-mono text-slate-600 font-bold block">
                            {teamFilterCriticalOnly ? hlp.criticalRefugoQty : hlp.totalRefugoQty} un
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {hlp.platesList.map(pl => {
                          const isCritPlate = summary.criticalVehiclePlates.has(pl.plate);
                          return (
                            <span
                              key={pl.plate}
                              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                                isCritPlate
                                  ? 'bg-red-50 text-red-800 border-red-200'
                                  : 'bg-white text-slate-600 border-slate-200'
                              }`}
                            >
                              {pl.plate}: {pl.refugoQty} un
                              {pl.refugoRatePct !== null ? ` (${pl.refugoRatePct.toFixed(2)}%)` : ''}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  {displayedHelpers.length === 0 && (
                    <div className="text-center py-10 text-xs text-slate-400 italic border border-dashed border-slate-200 rounded-xl">
                      Nenhum ajudante vinculado encontrado nos veículos críticos para os filtros selecionados.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ACOMPANHAMENTO DE BLITZ */}
      {currentSubTab === 'blitz_tracking' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5">
            <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
              <div>
                <h3 className="font-sans font-bold text-slate-900 text-sm uppercase">
                  Ranking de Blitz de Refugo por Placa
                </h3>
                <p className="text-xxs text-slate-400 mt-0.5">
                  Consolidação das Blitzes obrigatórias executadas na conferência física e registros da Liga DPO.
                </p>
              </div>
              <span className="text-[10px] bg-indigo-50 text-indigo-700 font-mono px-2.5 py-0.5 rounded-md font-bold">
                {summary.blitzCount} Blitzes
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {summary.blitzPlateRanking.map((item, idx) => (
                <div
                  key={item.plate}
                  className="p-4 border border-slate-200 rounded-xl bg-slate-50/50 hover:bg-white transition flex flex-col justify-between space-y-3"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="text-[9px] font-mono text-slate-400 font-bold block uppercase">
                        Posição #{idx + 1}
                      </span>
                      <span className="bg-indigo-600 text-white font-mono text-xs font-extrabold px-2 py-0.5 rounded mt-1 inline-block">
                        {item.plate}
                      </span>
                    </div>
                    <div className="bg-indigo-50 text-indigo-700 px-2 py-1 rounded-lg text-center">
                      <span className="text-xs font-bold font-mono block">{item.blitzCount}</span>
                      <span className="text-[8px] uppercase font-bold text-indigo-500 block">Blitzes</span>
                    </div>
                  </div>

                  <div className="border-t border-slate-200/70 pt-2 grid grid-cols-2 gap-2 text-xxs">
                    <div>
                      <span className="text-slate-400 block uppercase font-medium">Vistoriado</span>
                      <strong className="text-slate-800 font-mono">{item.boxesChecked} cx</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block uppercase font-medium">Avarias</span>
                      <strong className="text-red-600 font-mono">{item.avariasFound} un</strong>
                    </div>
                  </div>

                  <div className="bg-indigo-50/60 p-2 rounded-lg text-center text-[10px] text-indigo-800 font-medium font-mono">
                    {item.boxesChecked > 0
                      ? `${item.avariasPerBox.toFixed(2)} av/cx (${item.refugoRatePct.toFixed(2)}%)`
                      : `${item.avariasFound} avarias registradas`}
                  </div>
                </div>
              ))}
              {summary.blitzPlateRanking.length === 0 && (
                <div className="col-span-full text-center py-8 text-xs text-slate-400 italic">
                  Nenhuma Blitz de Refugo registrada para os filtros atuais.
                </div>
              )}
            </div>
          </div>

          {/* Pending Drawn Blitz Routes Compliance Alert */}
          {summary.blitzPendingRoutes.length > 0 && (
            <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
                  <div>
                    <h3 className="font-sans font-extrabold text-rose-950 text-xs sm:text-sm uppercase">
                      Veículos Sorteados na Blitz Aguardando Execução ({summary.blitzPendingRoutes.length})
                    </h3>
                    <p className="text-[11px] text-rose-800">
                      Estes mapas estão sorteados na Blitz e não estão em Pernoite — o processo obrigatório de Blitz ainda não foi concluído.
                    </p>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {summary.blitzPendingRoutes.map(pr => (
                  <div key={`${pr.routeMap}_${pr.date}`} className="bg-white border border-rose-200 rounded-xl p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-extrabold text-slate-900">Mapa {pr.routeMap}</span>
                      <span className="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">
                        {pr.status}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-600">
                      Placa: <strong>{pr.plate}</strong> • {formatBrDate(pr.date)}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      Motorista: <strong className="text-slate-700">{pr.driverName}</strong>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Detailed Blitz log table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
            <h3 className="font-sans font-bold text-slate-900 text-sm uppercase">
              Detalhamento das Blitzes Realizadas ({blitzRecordsList.length})
            </h3>
            {blitzRecordsList.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-400 italic">
                Nenhum registro de Blitz encontrado.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="text-[10px] font-mono uppercase text-slate-500 border-b border-slate-200">
                      <th className="py-2 pr-3">Data</th>
                      <th className="py-2 pr-3">Origem</th>
                      <th className="py-2 pr-3">Placa</th>
                      <th className="py-2 pr-3">Mapa</th>
                      <th className="py-2 pr-3">Motorista</th>
                      <th className="py-2 pr-3">Ajudante</th>
                      <th className="py-2 pr-3 text-right">Cx Vistoriadas</th>
                      <th className="py-2 pr-3 text-right">Avarias</th>
                      <th className="py-2">Motivos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {blitzRecordsList.map(rec => (
                      <tr key={rec.id + rec.source} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-3 font-mono text-slate-600 whitespace-nowrap">
                          {formatBrDate(rec.date)}
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                              rec.source === 'liga_blitz'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-indigo-100 text-indigo-800'
                            }`}
                          >
                            {rec.source === 'liga_blitz' ? 'Liga DPO' : 'Conferência'}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 font-mono font-bold text-slate-900">{rec.plate}</td>
                        <td className="py-2.5 pr-3 font-mono text-slate-700">{rec.routeMap}</td>
                        <td className="py-2.5 pr-3 font-semibold text-slate-800">{rec.driverName}</td>
                        <td className="py-2.5 pr-3 text-slate-600">{rec.helperName}</td>
                        <td className="py-2.5 pr-3 text-right font-mono text-slate-700">
                          {rec.boxesChecked > 0 ? `${rec.boxesChecked} cx` : '-'}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono font-bold text-red-600">
                          {rec.refugoQty} un
                        </td>
                        <td className="py-2.5 text-[11px] text-slate-600">{rec.motivesSummary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: EVIDÊNCIAS & HISTÓRICO DE MAPAS */}
      {currentSubTab === 'evidencias_historico' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5">
          <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
            <div>
              <h3 className="font-sans font-bold text-slate-900 text-sm uppercase">
                Registros de Refugos e Avarias com Evidências
              </h3>
              <p className="text-xxs text-slate-400 mt-0.5">
                Mapas conferidos com avarias apontadas e fotos recuperadas diretamente do armazenamento em nuvem.
              </p>
            </div>
            <span className="text-[10px] text-red-700 bg-red-50 border border-red-200 px-2.5 py-0.5 rounded-md font-bold font-mono">
              {summary.filteredAuditsWithRefugos.length} mapas
            </span>
          </div>

          {summary.filteredAuditsWithRefugos.length === 0 ? (
            <div className="text-center py-12 text-xs text-slate-400 italic border border-dashed border-slate-200 rounded-xl">
              Nenhum mapa com refugo registrado encontrado para os filtros aplicados.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {summary.filteredAuditsWithRefugos.map(audit => {
                const routineQty = (audit.refugos || []).reduce((s, r) => s + (Number(r.qty) || 0), 0);
                const pointedQty = Math.max(routineQty, Number(audit.blitzAvariasFound) || 0);
                const shortageInfo = computeAuditAssetShortages(audit);
                const totalQty = pointedQty + shortageInfo.shortageQty;
                const matchedRoute =
                  routeByMap.get((audit.routeMap || '').trim().toUpperCase()) ||
                  routeByMap.get(normalizeMapCode(audit.routeMap || '').toUpperCase());

                const rawDrvObj = drivers.find(d => d.id === audit.driverId);
                const drvName = (rawDrvObj && isOfficiallyRegisteredDriver(rawDrvObj))
                  ? rawDrvObj.name
                  : (() => {
                      const rawLabel = (
                        (rawDrvObj && !isOfficiallyRegisteredDriver(rawDrvObj) ? rawDrvObj.name : '') ||
                        audit.tempDriverName ||
                        matchedRoute?.driverName ||
                        ''
                      ).trim().toUpperCase();
                      return rawLabel && rawLabel !== 'DIARISTA' ? `DIARISTA (${rawLabel})` : 'DIARISTA';
                    })();

                const rawHlpObj = audit.helperId ? drivers.find(d => d.id === audit.helperId) : undefined;
                const helperName =
                  (rawHlpObj && isOfficiallyRegisteredDriver(rawHlpObj) && rawHlpObj.name) ||
                  audit.tempHelperName ||
                  matchedRoute?.helperName ||
                  'Sem Ajudante Informado';

                return (
                  <div
                    key={audit.id}
                    className="p-5 rounded-2xl border border-slate-200 bg-slate-50/40 hover:bg-white hover:border-red-300 hover:shadow-sm transition-all flex flex-col justify-between space-y-4"
                  >
                    <div className="flex justify-between items-start border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="p-2 bg-red-50 text-red-700 rounded-xl shrink-0">
                          <FileSpreadsheet className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-sans font-extrabold text-slate-900 text-sm truncate">
                              {audit.routeMap}
                            </span>
                            {(audit.isBlitz || matchedRoute?.isBlitz) && (
                              <span className="text-[8px] bg-indigo-100 text-indigo-800 border border-indigo-200 font-extrabold px-1.5 py-0.5 rounded uppercase font-mono">
                                BLITZ
                              </span>
                            )}
                            {shortageInfo.shortageQty > 0 && (
                              <span className="text-[8px] bg-rose-100 text-rose-800 border border-rose-200 font-extrabold px-1.5 py-0.5 rounded uppercase font-mono">
                                FALTA A.G.
                              </span>
                            )}
                            {audit.isEstimated && (
                              <span className="text-[8px] bg-amber-100 text-amber-900 border border-amber-300 font-extrabold px-1.5 py-0.5 rounded uppercase font-mono">
                                ESTIMADO
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-xxs text-slate-500 font-bold">
                            Placa: {audit.plate || matchedRoute?.plate || 'N/A'}
                          </span>
                        </div>
                      </div>

                      <span className="text-[10px] font-extrabold bg-red-100 text-red-800 px-2 py-0.5 rounded-md uppercase font-mono shrink-0">
                        {totalQty} un
                      </span>
                    </div>

                    <div className="text-xxs text-slate-600 space-y-1.5">
                      <div className="flex justify-between items-center bg-white p-2 rounded-lg border border-slate-100">
                        <span className="text-slate-400 uppercase font-bold text-[9px]">Motorista:</span>
                        <span className="font-bold text-slate-800 text-right truncate max-w-[170px]">{drvName}</span>
                      </div>
                      <div className="flex justify-between items-center bg-white p-2 rounded-lg border border-slate-100">
                        <span className="text-slate-400 uppercase font-bold text-[9px]">Ajudante:</span>
                        <span className="font-bold text-slate-800 text-right truncate max-w-[170px]">{helperName}</span>
                      </div>
                      <div className="flex justify-between items-center bg-white p-2 rounded-lg border border-slate-100">
                        <span className="text-slate-400 uppercase font-bold text-[9px]">Data / Tempo:</span>
                        <span className="font-mono font-bold text-slate-800 text-right">
                          {formatBrDate(audit.arrivalDate || audit.routeDate)} • {getDurationLabel(audit.startTime, audit.endTime)}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider block">
                        Itens Danificados & Faltas de A.G.
                      </span>
                      <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                        {(audit.refugos || []).map((ref, rIdx) => (
                          <div
                            key={ref.id || rIdx}
                            className="flex justify-between items-center text-xxs p-1.5 bg-slate-100/70 rounded-lg border border-slate-100"
                          >
                            <div className="space-y-0.5 truncate max-w-[180px]">
                              <span className="font-sans font-bold text-slate-700 uppercase block truncate">
                                {ref.assetName}
                              </span>
                              <span className="text-[9px] text-red-600 font-bold uppercase">{ref.reason}</span>
                            </div>
                            <span className="font-mono font-extrabold text-slate-900 bg-white border border-slate-200 px-1.5 py-0.5 rounded text-xxs shrink-0">
                              {ref.qty} un
                            </span>
                          </div>
                        ))}
                        {shortageInfo.shortageItems.map((sItem, sIdx) => (
                          <div
                            key={`shortage_${sItem.assetId}_${sIdx}`}
                            className="flex justify-between items-center text-xxs p-1.5 bg-rose-50/80 rounded-lg border border-rose-200/70"
                          >
                            <div className="space-y-0.5 truncate max-w-[180px]">
                              <span className="font-sans font-bold text-rose-900 uppercase block truncate">
                                {sItem.assetName}
                              </span>
                              <span className="text-[9px] text-rose-700 font-bold uppercase">FALTA DE ATIVO DE GIRO</span>
                            </div>
                            <span className="font-mono font-extrabold text-rose-900 bg-white border border-rose-200 px-1.5 py-0.5 rounded text-xxs shrink-0">
                              {sItem.qty} un
                            </span>
                          </div>
                        ))}
                        {(!audit.refugos || audit.refugos.length === 0) && (audit.blitzAvariasFound || 0) > 0 && (
                          <div className="text-[11px] text-indigo-700 bg-indigo-50 p-2 rounded-lg font-medium">
                            Registrado em Blitz de Refugo ({audit.blitzAvariasFound} avarias / {audit.blitzBoxesChecked || 0} cx)
                          </div>
                        )}
                      </div>
                    </div>

                    <RefugoAuditPhotosGrid audit={audit} driverName={drvName} onSelectPhoto={onSelectPhoto} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: REFUGO POR MAPA & COLABORADORES */}
      {currentSubTab === 'refugo_por_mapa' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-amber-200 shadow-xs p-6 space-y-5">
            <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
              <div>
                <h3 className="font-sans font-bold text-slate-900 text-sm uppercase">
                  Painel de Refugo por Mapa & Colaboradores
                </h3>
                <p className="text-xxs text-slate-400 mt-0.5">
                  Ativos de giro conferidos apenas nos mapas da Blitz ou com refugo/falta apontada, ranking de mapas e colaboradores.
                </p>
              </div>
              <span className="text-[10px] bg-amber-100 text-amber-900 font-mono px-2.5 py-0.5 rounded-md font-bold">
                {summary.mapRanking.length} Mapas Analisados
              </span>
            </div>

            {/* Ranking de Mapas Table */}
            <div className="space-y-3">
              <h4 className="font-sans font-bold text-slate-800 text-xs uppercase tracking-wider">Ranking de Refugo por Mapa</h4>
              {summary.mapRanking.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400 italic border border-dashed border-slate-200 rounded-xl">
                  Nenhum mapa encontrado para os filtros atuais.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="text-[10px] font-mono uppercase text-slate-500 border-b border-slate-200">
                        <th className="py-2 pr-3">#</th>
                        <th className="py-2 pr-3">Mapa</th>
                        <th className="py-2 pr-3">Data</th>
                        <th className="py-2 pr-3">Placa</th>
                        <th className="py-2 pr-3">Motorista</th>
                        <th className="py-2 pr-3">Ajudante</th>
                        <th className="py-2 pr-3 text-right">Ativos Conf.</th>
                        <th className="py-2 pr-3 text-right">Refugo Total</th>
                        <th className="py-2 pr-3 text-right">Taxa (%)</th>
                        <th className="py-2">Principal Motivo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {summary.mapRanking.map((m, idx) => (
                        <tr key={m.routeMap + m.date + idx} className="hover:bg-amber-50/40">
                          <td className="py-2.5 pr-3 font-mono text-slate-400">#{idx + 1}</td>
                          <td className="py-2.5 pr-3 font-mono font-bold text-slate-900 flex items-center gap-1.5">
                            {m.routeMap}
                            {m.isBlitz && (
                              <span className="text-[8px] bg-indigo-100 text-indigo-800 px-1 py-0.2 rounded font-mono font-bold">BLITZ</span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-slate-600">{formatBrDate(m.date)}</td>
                          <td className="py-2.5 pr-3 font-mono font-bold text-slate-800">{m.plate}</td>
                          <td className="py-2.5 pr-3 font-semibold text-slate-800">{m.driverName}</td>
                          <td className="py-2.5 pr-3 text-slate-600">{m.helperName}</td>
                          <td className="py-2.5 pr-3 text-right font-mono text-slate-700">
                            {m.totalAssetsChecked > 0 ? `${m.totalAssetsChecked.toLocaleString('pt-BR')} un` : '-'}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono font-bold text-red-600">
                            {m.totalRefugoQty} un
                            {m.assetShortageQty > 0 && (
                              <span className="block text-[9px] font-normal text-rose-700">
                                ({m.pointedRefugoQty} ap + {m.assetShortageQty} falta)
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono font-bold text-slate-800">
                            {m.refugoRatePct !== null ? `${m.refugoRatePct.toFixed(2)}%` : '-'}
                          </td>
                          <td className="py-2.5 text-[11px] text-slate-600 uppercase">{m.topMotive}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Sub-guia: Ranking por Colaboradores (Motoristas & Ajudantes) */}
            <div className="pt-6 border-t border-slate-200 space-y-4">
              <div>
                <h4 className="font-sans font-bold text-slate-900 text-xs uppercase tracking-wider">
                  Ranking de Colaboradores (Motoristas & Ajudantes) por Índice de Refugo
                </h4>
                <p className="text-xxs text-slate-400 mt-0.5">
                  Ordenado do maior para o menor índice de refugo entre todos os profissionais envolvidos.
                </p>
              </div>

              {summary.mapCollabRanking.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400 italic border border-dashed border-slate-200 rounded-xl">
                  Nenhum colaborador com refugo registrado.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {summary.mapCollabRanking.map((collab, idx) => (
                    <div
                      key={collab.key}
                      className="p-4 bg-slate-50 border border-slate-200 rounded-xl hover:bg-white transition flex flex-col justify-between space-y-3"
                    >
                      <div className="flex justify-between items-start">
                        <div>
                          <span className="text-[9px] font-mono text-slate-400 font-bold block">
                            #{idx + 1} • {collab.role}
                          </span>
                          <span className="font-sans font-extrabold text-slate-900 text-xs block mt-0.5">
                            {collab.name}
                          </span>
                        </div>
                        <span className="px-2 py-0.5 rounded font-mono text-xs font-extrabold bg-red-100 text-red-800">
                          {collab.totalRefugoQty} un
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-600 space-y-1 bg-white p-2 rounded-lg border border-slate-100">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Mapas/Viagens:</span>
                          <strong className="font-mono text-slate-800">{collab.totalTrips}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Taxa de Refugo:</span>
                          <strong className="font-mono text-red-600">
                            {collab.refugoRatePct !== null ? `${collab.refugoRatePct.toFixed(2)}%` : `${collab.shareOfTotalPct.toFixed(1)}% part.`}
                          </strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Principal Motivo:</span>
                          <strong className="text-slate-800 uppercase truncate max-w-[140px]">{collab.topReason}</strong>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
