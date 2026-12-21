import React, { useMemo, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ShieldAlert,
  Sparkles,
  Truck,
  X,
  XCircle
} from 'lucide-react';
import {
  AuditSession,
  CarregamentoProcess,
  FiveSEntry,
  ImportedRoute,
  SafetyReport,
  User,
  ZeroBreakDeclaration
} from '../types';
import { DEFAULT_USERS } from '../data';
import {
  buildEmpilhadorAnalyticsIndex,
  calculateEmpilhadorDailyMetrics,
  doesUserRecordMatch,
  getLocalDateStr
} from '../utils/ligaAnalytics';
import {
  deleteDocFromFirestore,
  isClientFirebaseActive,
  saveDocToFirestore
} from '../clientFirebase';

interface AssistenteEmpilhadorSideGuideProps {
  currentUser: User;
  users?: User[];
  carregamentos: CarregamentoProcess[];
  importedRoutes: ImportedRoute[];
  audits?: AuditSession[];
  fiveSEntries: FiveSEntry[];
  safetyReports: SafetyReport[];
  zeroBreakDeclarations: ZeroBreakDeclaration[];
  onSaveLigaData?: (data: {
    fiveSEntries?: FiveSEntry[];
    safetyReports?: SafetyReport[];
    zeroBreakDeclarations?: ZeroBreakDeclaration[];
  }) => void;
  variant?: 'sidebar' | 'inline';
  onCloseMobile?: () => void;
  initialDateStr?: string;
}

export default function AssistenteEmpilhadorSideGuide({
  currentUser,
  users = [],
  carregamentos = [],
  importedRoutes = [],
  audits = [],
  fiveSEntries = [],
  safetyReports = [],
  zeroBreakDeclarations = [],
  onSaveLigaData,
  variant = 'sidebar',
  onCloseMobile,
  initialDateStr
}: AssistenteEmpilhadorSideGuideProps) {
  const todayStr = useMemo(() => getLocalDateStr(), []);
  const [evalDate, setEvalDate] = useState<string>(initialDateStr || todayStr);
  const [lastFeedback, setLastFeedback] = useState<string>('');

  const empilhadorUsers = useMemo(() => {
    const pool = (users && users.length > 0 ? users : DEFAULT_USERS).filter(
      u => u.role === 'empilhador'
    );
    return pool.length > 0 ? pool : DEFAULT_USERS.filter(u => u.role === 'empilhador');
  }, [users]);

  const analyticsIndex = useMemo(
    () =>
      buildEmpilhadorAnalyticsIndex({
        carregamentos,
        importedRoutes,
        audits,
        zeroBreakDeclarations,
        fiveSEntries,
        safetyReports,
        allUsers: users
      }),
    [carregamentos, importedRoutes, audits, zeroBreakDeclarations, fiveSEntries, safetyReports, users]
  );

  const empilhadoresSummary = useMemo(() => {
    return empilhadorUsers.map(empUser => ({
      user: empUser,
      metrics: calculateEmpilhadorDailyMetrics(
        evalDate,
        empUser,
        carregamentos,
        importedRoutes,
        zeroBreakDeclarations,
        safetyReports,
        users,
        fiveSEntries,
        audits,
        analyticsIndex
      )
    }));
  }, [
    empilhadorUsers,
    evalDate,
    carregamentos,
    importedRoutes,
    zeroBreakDeclarations,
    safetyReports,
    users,
    fiveSEntries,
    audits,
    analyticsIndex
  ]);

  const showToast = (msg: string) => {
    setLastFeedback(msg);
    setTimeout(() => {
      setLastFeedback(prev => (prev === msg ? '' : prev));
    }, 3500);
  };

  const handleSetQuebra = (empUser: User, pontuou: boolean) => {
    const nowIso = new Date().toISOString();
    const docId = `brk_eval_${empUser.id}_${evalDate}`;
    const newDecl: ZeroBreakDeclaration = {
      id: docId,
      date: evalDate,
      userId: empUser.id,
      userName: empUser.name,
      hasBreak: !pontuou,
      justification: pontuou
        ? 'Sem quebras por movimentação (Avaliado pela Assistente)'
        : 'Quebra por movimentação registrada pela Assistente',
      source: 'assistente',
      evaluatedBy: currentUser.name,
      declaredAt: nowIso,
      updatedAt: nowIso
    };

    const removedIds: string[] = [];
    const remaining = (zeroBreakDeclarations || []).filter(z => {
      const sameDayUser =
        z.date === evalDate &&
        doesUserRecordMatch({ userId: z.userId, userName: z.userName }, empUser, users);
      if (sameDayUser && z.id && z.id !== docId) {
        removedIds.push(z.id);
      }
      return !sameDayUser && z.id !== docId;
    });

    const nextList = [newDecl, ...remaining];
    if (onSaveLigaData) {
      onSaveLigaData({ zeroBreakDeclarations: nextList });
    }
    if (isClientFirebaseActive()) {
      removedIds.forEach(oldId => deleteDocFromFirestore('zeroBreakDeclarations', oldId));
      saveDocToFirestore('zeroBreakDeclarations', newDecl);
    }

    showToast(
      `${empUser.name.split(' ')[0]}: Quebra por Movimentação marcada como ${
        pontuou ? 'Pontuou (+1 pt)' : 'Não Pontuou (0 pts)'
      }.`
    );
  };

  const handleSetFiveS = (empUser: User, pontuou: boolean) => {
    const nowIso = new Date().toISOString();
    const docId = `5s_eval_${empUser.id}_${evalDate}`;
    const newEntry: FiveSEntry = {
      id: docId,
      userId: empUser.id,
      userName: empUser.name,
      userRole: 'empilhador',
      date: evalDate,
      photoUrl: '',
      passed: pontuou,
      source: 'assistente',
      evaluatedBy: currentUser.name,
      notes: pontuou
        ? '5S Empilhadeira aprovado pela Assistente de Armazém'
        : '5S Empilhadeira não pontuado pela Assistente de Armazém',
      createdAt: nowIso,
      updatedAt: nowIso
    };

    const removedIds: string[] = [];
    const remaining = (fiveSEntries || []).filter(f => {
      const sameDayUser =
        f.date === evalDate &&
        doesUserRecordMatch({ userId: f.userId, userName: f.userName }, empUser, users);
      if (sameDayUser && f.id && f.id !== docId) {
        removedIds.push(f.id);
      }
      return !sameDayUser && f.id !== docId;
    });

    const nextList = [newEntry, ...remaining];
    if (onSaveLigaData) {
      onSaveLigaData({ fiveSEntries: nextList });
    }
    if (isClientFirebaseActive()) {
      removedIds.forEach(oldId => deleteDocFromFirestore('fiveSEntries', oldId));
      saveDocToFirestore('fiveSEntries', newEntry);
    }

    showToast(
      `${empUser.name.split(' ')[0]}: 5S Empilhadeira marcado como ${
        pontuou ? 'Pontuou (+1 pt)' : 'Não Pontuou (0 pts)'
      }.`
    );
  };

  const handleSetAnomalia = (empUser: User, pontuou: boolean) => {
    const now = new Date();
    const nowIso = now.toISOString();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const docId = `anom_eval_${empUser.id}_${evalDate}`;
    const newReport: SafetyReport = {
      id: docId,
      userId: empUser.id,
      userName: empUser.name,
      date: evalDate,
      time: hhmm,
      photoUrl: '',
      description: pontuou
        ? 'Relato de Anomalia pontuado pela Assistente de Armazém'
        : 'Relato de Anomalia não pontuado pela Assistente de Armazém',
      category: 'ANOMALIA',
      status: 'ANALISADO',
      passed: pontuou,
      source: 'assistente',
      evaluatedBy: currentUser.name,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    const removedIds: string[] = [];
    const remaining = (safetyReports || []).filter(s => {
      const sameDayAssist =
        s.date === evalDate &&
        doesUserRecordMatch({ userId: s.userId, userName: s.userName }, empUser, users) &&
        (s.source === 'assistente' || s.id === docId || !pontuou);
      if (sameDayAssist && s.id && s.id !== docId) {
        removedIds.push(s.id);
      }
      return !sameDayAssist && s.id !== docId;
    });

    const nextList = [newReport, ...remaining];
    if (onSaveLigaData) {
      onSaveLigaData({ safetyReports: nextList });
    }
    if (isClientFirebaseActive()) {
      removedIds.forEach(oldId => deleteDocFromFirestore('safetyReports', oldId));
      saveDocToFirestore('safetyReports', newReport);
    }

    showToast(
      `${empUser.name.split(' ')[0]}: Relato de Anomalia marcado como ${
        pontuou ? 'Pontuou (+1 pt)' : 'Não Pontuou (0 pts)'
      }.`
    );
  };

  const handleScoreAllThree = (empUser: User) => {
    const now = new Date();
    const nowIso = now.toISOString();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const brkId = `brk_eval_${empUser.id}_${evalDate}`;
    const fiveSId = `5s_eval_${empUser.id}_${evalDate}`;
    const anomId = `anom_eval_${empUser.id}_${evalDate}`;

    const newBreak: ZeroBreakDeclaration = {
      id: brkId,
      date: evalDate,
      userId: empUser.id,
      userName: empUser.name,
      hasBreak: false,
      justification: 'Sem quebras por movimentação (Avaliado pela Assistente)',
      source: 'assistente',
      evaluatedBy: currentUser.name,
      declaredAt: nowIso,
      updatedAt: nowIso
    };

    const newFiveS: FiveSEntry = {
      id: fiveSId,
      userId: empUser.id,
      userName: empUser.name,
      userRole: 'empilhador',
      date: evalDate,
      photoUrl: '',
      passed: true,
      source: 'assistente',
      evaluatedBy: currentUser.name,
      notes: '5S Empilhadeira aprovado pela Assistente de Armazém',
      createdAt: nowIso,
      updatedAt: nowIso
    };

    const newAnom: SafetyReport = {
      id: anomId,
      userId: empUser.id,
      userName: empUser.name,
      date: evalDate,
      time: hhmm,
      photoUrl: '',
      description: 'Relato de Anomalia pontuado pela Assistente de Armazém',
      category: 'ANOMALIA',
      status: 'ANALISADO',
      passed: true,
      source: 'assistente',
      evaluatedBy: currentUser.name,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    const remBreaks = (zeroBreakDeclarations || []).filter(
      z => !(z.date === evalDate && doesUserRecordMatch({ userId: z.userId, userName: z.userName }, empUser, users)) && z.id !== brkId
    );
    const remFiveS = (fiveSEntries || []).filter(
      f => !(f.date === evalDate && doesUserRecordMatch({ userId: f.userId, userName: f.userName }, empUser, users)) && f.id !== fiveSId
    );
    const remSafety = (safetyReports || []).filter(
      s => !(s.date === evalDate && doesUserRecordMatch({ userId: s.userId, userName: s.userName }, empUser, users) && s.source === 'assistente') && s.id !== anomId
    );

    if (onSaveLigaData) {
      onSaveLigaData({
        zeroBreakDeclarations: [newBreak, ...remBreaks],
        fiveSEntries: [newFiveS, ...remFiveS],
        safetyReports: [newAnom, ...remSafety]
      });
    }

    if (isClientFirebaseActive()) {
      saveDocToFirestore('zeroBreakDeclarations', newBreak);
      saveDocToFirestore('fiveSEntries', newFiveS);
      saveDocToFirestore('safetyReports', newAnom);
    }

    showToast(`${empUser.name.split(' ')[0]}: 3 metas pontuadas (+3 pts) e enviadas ao painel!`);
  };

  const efdHeadline = empilhadoresSummary[0]?.metrics;

  return (
    <div
      id="assistente_empilhador_side_guide"
      className={`bg-white border-2 border-amber-300/80 rounded-2xl shadow-lg overflow-hidden ${
        variant === 'inline' ? 'w-full' : 'w-full'
      }`}
    >
      {/* Header */}
      <div className="bg-slate-900 text-white px-4 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="bg-amber-500 text-slate-950 text-[10px] font-black uppercase px-2 py-0.5 rounded-full flex items-center gap-1">
              <ClipboardCheck className="h-3 w-3" />
              <span>Assistente Armazém</span>
            </span>
            <span className="text-[10px] font-bold text-emerald-400">Sinc. Ao Vivo</span>
          </div>
          <h3 className="text-sm font-black tracking-tight mt-1 truncate">
            Guia de Pontuação • Empilhadores
          </h3>
          <p className="text-[11px] text-slate-400 truncate">
            Quebra Mov., 5S Empilhadeira e Relato de Anomalia
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <input
            type="date"
            value={evalDate}
            max={todayStr}
            onChange={(e) => {
              if (e.target.value && e.target.value <= todayStr) {
                setEvalDate(e.target.value);
              }
            }}
            className="bg-slate-800 border border-slate-700 text-white text-[11px] font-bold rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-amber-500 tabular-nums"
          />
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 xl:hidden cursor-pointer"
              title="Fechar guia"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Live EFD Non-Pernoite Summary Strip */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 font-bold text-slate-700">
          <Truck className="h-3.5 w-3.5 text-blue-600 shrink-0" />
          <span>EFD Não-Pernoite (≤ 22h):</span>
        </div>
        {efdHeadline && efdHeadline.nonPernoiteTotalCount > 0 ? (
          <span
            className={`text-[11px] font-black px-2 py-0.5 rounded-full tabular-nums ${
              efdHeadline.efdPassed
                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                : efdHeadline.lateVehiclesCount > 0
                  ? 'bg-rose-100 text-rose-800 border border-rose-200'
                  : 'bg-amber-100 text-amber-800 border border-amber-200'
            }`}
          >
            {efdHeadline.nonPernoiteUnloadedCount}/{efdHeadline.nonPernoiteTotalCount} desc.
            {efdHeadline.efdPassed
              ? ' • +2 pts OK'
              : efdHeadline.lateVehiclesCount > 0
                ? ` • ${efdHeadline.lateVehiclesCount} > 22h`
                : ' • Pendente'}
          </span>
        ) : (
          <span className="text-[11px] font-semibold text-slate-400">Sem rotas não-pernoite</span>
        )}
      </div>

      {/* Toast Feedback */}
      {lastFeedback && (
        <div className="px-4 py-2 bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1.5 animate-fade-in">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{lastFeedback}</span>
        </div>
      )}

      {/* Empilhadores Evaluation Cards */}
      <div
        className={`p-3.5 ${
          variant === 'inline'
            ? 'grid grid-cols-1 md:grid-cols-3 gap-3.5'
            : 'space-y-3 max-h-[calc(100vh-240px)] overflow-y-auto'
        }`}
      >
        {empilhadoresSummary.map(({ user: empUser, metrics }) => {
          const allThreeScored =
            metrics.zeroBreaksStatus === 'pontuou' &&
            metrics.fiveSStatus === 'pontuou' &&
            metrics.anomaliaStatus === 'pontuou';

          return (
            <div
              key={empUser.id}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5"
            >
              {/* Operator Header */}
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-200/80">
                <div className="min-w-0">
                  <div className="text-xs font-black text-slate-900 truncate">{empUser.name}</div>
                  <div className="text-[10px] font-mono font-bold text-slate-500">
                    Login: {empUser.username}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`text-[11px] font-black px-2 py-0.5 rounded-full tabular-nums ${
                      metrics.allGoalsMet
                        ? 'bg-emerald-600 text-white'
                        : metrics.totalPoints > 0
                          ? 'bg-amber-100 text-amber-900 border border-amber-300'
                          : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {metrics.totalPoints}/5 pts
                  </span>
                </div>
              </div>

              {/* 1. Quebra por Movimentação (1 pt) */}
              <div className="bg-white rounded-lg border border-slate-200 p-2 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-extrabold text-slate-800">Quebra por Movimentação</span>
                  <span className="font-mono font-bold text-slate-500">
                    {metrics.zeroBreaksPoints}/1 pt
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSetQuebra(empUser, true)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-black border transition flex items-center justify-center gap-1 cursor-pointer ${
                      metrics.zeroBreaksStatus === 'pontuou'
                        ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700'
                    }`}
                  >
                    <Check className="h-3 w-3" />
                    <span>Pontuou</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetQuebra(empUser, false)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition flex items-center justify-center gap-1 cursor-pointer ${
                      metrics.zeroBreaksStatus === 'nao_pontuou'
                        ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-rose-50 hover:text-rose-700'
                    }`}
                  >
                    <XCircle className="h-3 w-3" />
                    <span>Não Pontuou</span>
                  </button>
                </div>
              </div>

              {/* 2. 5S Empilhadeira (1 pt) */}
              <div className="bg-white rounded-lg border border-slate-200 p-2 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-extrabold text-slate-800 flex items-center gap-1">
                    <Sparkles className="h-3 w-3 text-amber-500" />
                    <span>5S Empilhadeira</span>
                  </span>
                  <span className="font-mono font-bold text-slate-500">
                    {metrics.fiveSPoints}/1 pt
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSetFiveS(empUser, true)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-black border transition flex items-center justify-center gap-1 cursor-pointer ${
                      metrics.fiveSStatus === 'pontuou'
                        ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700'
                    }`}
                  >
                    <Check className="h-3 w-3" />
                    <span>Pontuou</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetFiveS(empUser, false)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition flex items-center justify-center gap-1 cursor-pointer ${
                      metrics.fiveSStatus === 'nao_pontuou'
                        ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-rose-50 hover:text-rose-700'
                    }`}
                  >
                    <XCircle className="h-3 w-3" />
                    <span>Não Pontuou</span>
                  </button>
                </div>
              </div>

              {/* 3. Relato de Anomalia (1 pt) */}
              <div className="bg-white rounded-lg border border-slate-200 p-2 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-extrabold text-slate-800 flex items-center gap-1">
                    <ShieldAlert className="h-3 w-3 text-indigo-600" />
                    <span>Relato de Anomalia</span>
                  </span>
                  <span className="font-mono font-bold text-slate-500">
                    {metrics.safetyPoints}/1 pt
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSetAnomalia(empUser, true)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-black border transition flex items-center justify-center gap-1 cursor-pointer ${
                      metrics.anomaliaStatus === 'pontuou'
                        ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700'
                    }`}
                  >
                    <Check className="h-3 w-3" />
                    <span>Pontuou</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetAnomalia(empUser, false)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition flex items-center justify-center gap-1 cursor-pointer ${
                      metrics.anomaliaStatus === 'nao_pontuou'
                        ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-rose-50 hover:text-rose-700'
                    }`}
                  >
                    <XCircle className="h-3 w-3" />
                    <span>Não Pontuou</span>
                  </button>
                </div>
              </div>

              {/* Quick All-3 button */}
              {!allThreeScored && (
                <button
                  type="button"
                  onClick={() => handleScoreAllThree(empUser)}
                  className="w-full py-1.5 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-amber-300 text-[11px] font-black transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Award className="h-3.5 w-3.5" />
                  <span>Pontuar os 3 Critérios (+3 pts)</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
