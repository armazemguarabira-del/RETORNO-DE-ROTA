import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Trophy,
  Target,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Shield,
  Camera,
  Sparkles,
  Calendar,
  Award,
  Check,
  X,
  Plus,
  Filter,
  RotateCcw,
  Sparkle,
  Image as ImageIcon,
  Truck,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  RefreshCw
} from 'lucide-react';
import {
  User,
  Driver,
  AuditSession,
  ImportedRoute,
  CarregamentoProcess,
  Empilhador,
  FiveSEntry,
  SafetyReport,
  BlitzRefugoEntry,
  ZeroBreakDeclaration
} from '../types';
import {
  buildEmpilhadorAnalyticsIndex,
  calculateAnnualLigaOverview,
  calculateConferenteDailyMetrics,
  calculateEmpilhadorDailyMetrics,
  doesAuditBelongToConferente,
  doesBlitzEntryBelongToUser,
  findUserActivityOverview,
  getAuditWorkDate,
  getConferenteDayDiagnostics,
  getEmpilhadorDayDiagnostics,
  getLastNonPernoiteVehicleGoalSummary,
  getLocalDateStr,
  getRouteOperationalDate,
  isBlitzTargetCoveredByAuditOrEntry,
  resolveDailyBlitzTargetVehicles
} from '../utils/ligaAnalytics';
import LigaChartsSection from './LigaChartsSection';
import AssistenteEmpilhadorSideGuide from './AssistenteEmpilhadorSideGuide';

interface LigaViewProps {
  currentUser: User;
  users: User[];
  drivers?: Driver[];
  audits: AuditSession[];
  importedRoutes: ImportedRoute[];
  carregamentos: CarregamentoProcess[];
  empilhadores: Empilhador[];
  onNavigateTab?: (tab: string) => void;
  onForceSync?: () => Promise<void>;
  fiveSEntries?: FiveSEntry[];
  safetyReports?: SafetyReport[];
  blitzEntries?: BlitzRefugoEntry[];
  zeroBreakDeclarations?: ZeroBreakDeclaration[];
  onSaveLigaData?: (data: {
    fiveSEntries?: FiveSEntry[];
    safetyReports?: SafetyReport[];
    blitzEntries?: BlitzRefugoEntry[];
    zeroBreakDeclarations?: ZeroBreakDeclaration[];
  }) => void;
}

export default function LigaView({
  currentUser,
  users,
  audits,
  importedRoutes,
  carregamentos,
  fiveSEntries: propFiveSEntries,
  safetyReports: propSafetyReports,
  blitzEntries: propBlitzEntries,
  zeroBreakDeclarations: propZeroBreakDeclarations,
  onSaveLigaData,
  onForceSync
}: LigaViewProps) {
  // Local operational date (YYYY-MM-DD) avoiding UTC midnight shifts
  const todayStr = useMemo(() => getLocalDateStr(), []);
  const currentYearNum = useMemo(() => parseInt(todayStr.substring(0, 4), 10), [todayStr]);

  // All years present in operational data (always includes current year)
  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYearNum]);
    (audits || []).forEach(a => {
      const d = getAuditWorkDate(a);
      if (d && d.length >= 4) {
        const y = parseInt(d.substring(0, 4), 10);
        if (!isNaN(y)) years.add(y);
      }
    });
    (importedRoutes || []).forEach(r => {
      const d = getRouteOperationalDate(r);
      if (d && d.length >= 4) {
        const y = parseInt(d.substring(0, 4), 10);
        if (!isNaN(y)) years.add(y);
      }
    });
    (carregamentos || []).forEach(c => {
      const d = c.createdAt || c.completedAt || '';
      if (d.length >= 4) {
        const y = parseInt(d.substring(0, 4), 10);
        if (!isNaN(y)) years.add(y);
      }
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [audits, importedRoutes, carregamentos, currentYearNum]);

  const [selectedYear, setSelectedYear] = useState<number>(() => parseInt(todayStr.substring(0, 4), 10));
  const [selectedMonth, setSelectedMonth] = useState<string>(() => todayStr.substring(0, 7));
  const [selectedDateStr, setSelectedDateStr] = useState<string>(() => todayStr);
  const [viewScope, setViewScope] = useState<'mensal' | 'anual'>('mensal');
  const [isSyncingLiga, setIsSyncingLiga] = useState(false);

  // Keep selectedYear and selectedMonth synchronized cleanly
  const handleSelectYear = (year: number) => {
    setSelectedYear(year);
    const nextMonth = year === currentYearNum ? todayStr.substring(0, 7) : `${year}-12`;
    setSelectedMonth(nextMonth);
  };

  const handleSelectMonth = (ym: string) => {
    const y = parseInt(ym.substring(0, 4), 10);
    if (!isNaN(y) && y !== selectedYear) {
      setSelectedYear(y);
    }
    setSelectedMonth(ym);
  };

  const isGestorOrAdmin =
    currentUser.role === 'gestor' ||
    currentUser.role === 'financeiro' ||
    currentUser.role === 'auxiliar_logistica';

  const [gestorRoleTabState, setGestorRoleTabState] = useState<'conferente' | 'empilhador'>(() => {
    if (currentUser.role === 'empilhador') return 'empilhador';
    return 'conferente';
  });

  // Strict role isolation
  const gestorRoleTab: 'conferente' | 'empilhador' = useMemo(() => {
    if (currentUser.role === 'conferente') return 'conferente';
    if (currentUser.role === 'empilhador') return 'empilhador';
    return gestorRoleTabState;
  }, [currentUser.role, gestorRoleTabState]);

  const roleFilteredUsers = useMemo(() => {
    return (users || []).filter(u => {
      if (gestorRoleTab === 'conferente') {
        return u.role === 'conferente' || (u.role === 'gestor' && (u.name || '').toUpperCase().includes('GLADSON'));
      }
      return u.role === 'empilhador';
    });
  }, [users, gestorRoleTab]);

  const [selectedCollaboratorId, setSelectedCollaboratorId] = useState<string>(() => currentUser.id);

  // When gestor switches between Conferentes / Empilhadores, ensure selected collaborator matches that role
  useEffect(() => {
    if (!isGestorOrAdmin) return;
    if (roleFilteredUsers.length === 0) return;
    const stillValid = roleFilteredUsers.some(u => u.id === selectedCollaboratorId);
    if (!stillValid) {
      setSelectedCollaboratorId(roleFilteredUsers[0].id);
    }
  }, [isGestorOrAdmin, roleFilteredUsers, selectedCollaboratorId]);

  const setGestorRoleTab = (tab: 'conferente' | 'empilhador') => {
    if (isGestorOrAdmin) {
      setGestorRoleTabState(tab);
    }
  };

  const activeSubjectUser = useMemo(() => {
    if (!isGestorOrAdmin) {
      return currentUser;
    }
    const found = roleFilteredUsers.find(u => u.id === selectedCollaboratorId) || users.find(u => u.id === selectedCollaboratorId);
    return found || roleFilteredUsers[0] || currentUser;
  }, [isGestorOrAdmin, currentUser, roleFilteredUsers, users, selectedCollaboratorId]);

  const isEmpilhadorRole = gestorRoleTab === 'empilhador';

  // -------------------------------------------------------------
  // PERSISTED DATA (Relatos de Segurança, Blitz, Quebras — SEM 5S)
  // -------------------------------------------------------------
  const [safetyReports, setSafetyReports] = useState<SafetyReport[]>(() => {
    if (propSafetyReports && Array.isArray(propSafetyReports) && propSafetyReports.length > 0) {
      return propSafetyReports;
    }
    try {
      const saved = localStorage.getItem('ambev_liga_safety_reports');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [blitzEntries, setBlitzEntries] = useState<BlitzRefugoEntry[]>(() => {
    if (propBlitzEntries && Array.isArray(propBlitzEntries) && propBlitzEntries.length > 0) {
      return propBlitzEntries;
    }
    try {
      const saved = localStorage.getItem('ambev_liga_blitz_entries');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [zeroBreakDeclarations, setZeroBreakDeclarations] = useState<ZeroBreakDeclaration[]>(() => {
    if (propZeroBreakDeclarations && Array.isArray(propZeroBreakDeclarations) && propZeroBreakDeclarations.length > 0) {
      return propZeroBreakDeclarations;
    }
    try {
      const saved = localStorage.getItem('ambev_liga_break_declarations');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [fiveSEntries, setFiveSEntries] = useState<FiveSEntry[]>(() => {
    if (propFiveSEntries && Array.isArray(propFiveSEntries) && propFiveSEntries.length > 0) {
      return propFiveSEntries;
    }
    try {
      const saved = localStorage.getItem('ambev_liga_5s_entries');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (propFiveSEntries && Array.isArray(propFiveSEntries)) {
      setFiveSEntries(propFiveSEntries);
    }
  }, [propFiveSEntries]);

  useEffect(() => {
    if (propSafetyReports && Array.isArray(propSafetyReports)) {
      setSafetyReports(propSafetyReports);
    }
  }, [propSafetyReports]);

  useEffect(() => {
    if (propBlitzEntries && Array.isArray(propBlitzEntries)) {
      setBlitzEntries(propBlitzEntries);
    }
  }, [propBlitzEntries]);

  useEffect(() => {
    if (propZeroBreakDeclarations && Array.isArray(propZeroBreakDeclarations)) {
      setZeroBreakDeclarations(propZeroBreakDeclarations);
    }
  }, [propZeroBreakDeclarations]);

  const handleCombinedLigaSave = (data: {
    fiveSEntries?: FiveSEntry[];
    safetyReports?: SafetyReport[];
    blitzEntries?: BlitzRefugoEntry[];
    zeroBreakDeclarations?: ZeroBreakDeclaration[];
  }) => {
    if (data.fiveSEntries !== undefined) {
      setFiveSEntries(data.fiveSEntries);
      try {
        localStorage.setItem('ambev_liga_5s_entries', JSON.stringify(data.fiveSEntries));
      } catch {}
    }
    if (data.safetyReports !== undefined) {
      setSafetyReports(data.safetyReports);
      try {
        localStorage.setItem('ambev_liga_safety_reports', JSON.stringify(data.safetyReports));
      } catch {}
    }
    if (data.blitzEntries !== undefined) {
      setBlitzEntries(data.blitzEntries);
      try {
        localStorage.setItem('ambev_liga_blitz_entries', JSON.stringify(data.blitzEntries));
      } catch {}
    }
    if (data.zeroBreakDeclarations !== undefined) {
      setZeroBreakDeclarations(data.zeroBreakDeclarations);
      try {
        localStorage.setItem('ambev_liga_break_declarations', JSON.stringify(data.zeroBreakDeclarations));
      } catch {}
    }
    if (onSaveLigaData) {
      onSaveLigaData(data);
    }
  };

  const saveSafetyReports = (newReports: SafetyReport[]) => {
    setSafetyReports(newReports);
    try {
      localStorage.setItem('ambev_liga_safety_reports', JSON.stringify(newReports));
    } catch (e) {
      console.warn('Could not save safety reports', e);
    }
    if (onSaveLigaData) {
      onSaveLigaData({ safetyReports: newReports });
    }
  };

  const saveBlitz = (newBlitz: BlitzRefugoEntry[]) => {
    setBlitzEntries(newBlitz);
    try {
      localStorage.setItem('ambev_liga_blitz_entries', JSON.stringify(newBlitz));
    } catch (e) {
      console.warn('Could not save blitz entries', e);
    }
    if (onSaveLigaData) {
      onSaveLigaData({ blitzEntries: newBlitz });
    }
  };

  const saveZeroBreaks = (newBreaks: ZeroBreakDeclaration[]) => {
    setZeroBreakDeclarations(newBreaks);
    try {
      localStorage.setItem('ambev_liga_break_declarations', JSON.stringify(newBreaks));
    } catch (e) {
      console.warn('Could not save zero break declarations', e);
    }
    if (onSaveLigaData) {
      onSaveLigaData({ zeroBreakDeclarations: newBreaks });
    }
  };

  // -------------------------------------------------------------
  // MODALS & INPUT STATES
  // -------------------------------------------------------------
  const [showSafetyModal, setShowSafetyModal] = useState(false);
  const [safetyPhoto, setSafetyPhoto] = useState<string>('');
  const [safetyDesc, setSafetyDesc] = useState('');
  const [safetyCategory, setSafetyCategory] = useState<'SEGURANCA' | 'QUALIDADE' | 'ANOMALIA'>('SEGURANCA');

  const [showBlitzModal, setShowBlitzModal] = useState(false);
  const [blitzSelectedVehicle, setBlitzSelectedVehicle] = useState<string>('');
  const [blitzItemCode] = useState('188006');
  const [blitzItemName, setBlitzItemName] = useState('GARRAFA 600ML AMBEV REFUGADA');
  const [blitzItemQty, setBlitzItemQty] = useState<number>(1);
  const [blitzItemObs, setBlitzItemObs] = useState('');
  const [blitzDriverName, setBlitzDriverName] = useState('');
  const [blitzHelperName, setBlitzHelperName] = useState('');

  // -------------------------------------------------------------
  // WEBCAM STREAMING (RELATO DE SEGURANÇA)
  // -------------------------------------------------------------
  const webcamVideoRef = useRef<HTMLVideoElement | null>(null);
  const [webcamStream, setWebcamStream] = useState<MediaStream | null>(null);
  const [showWebcamModal, setShowWebcamModal] = useState<boolean>(false);
  const [isWebcamSimulated, setIsWebcamSimulated] = useState<boolean>(false);
  const [webcamFacingMode, setWebcamFacingMode] = useState<'environment' | 'user'>('environment');
  const [webcamError, setWebcamError] = useState<string>('');
  const safetyFileInputRef = useRef<HTMLInputElement>(null);

  const startWebcam = async () => {
    setIsWebcamSimulated(false);
    setShowWebcamModal(true);
    setWebcamError('');

    try {
      if (webcamStream) {
        webcamStream.getTracks().forEach(t => t.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: webcamFacingMode,
          width: { ideal: 640 },
          height: { ideal: 480 }
        }
      });
      setWebcamStream(stream);
      setTimeout(() => {
        if (webcamVideoRef.current) {
          webcamVideoRef.current.srcObject = stream;
        }
      }, 100);
    } catch (err) {
      console.warn('Câmera web stream indisponível, ativando modo simulador/sandbox:', err);
      setIsWebcamSimulated(true);
    }
  };

  const stopWebcamStream = () => {
    if (webcamStream) {
      webcamStream.getTracks().forEach(track => track.stop());
      setWebcamStream(null);
    }
    setShowWebcamModal(false);
  };

  const switchCameraFacing = async () => {
    const nextMode = webcamFacingMode === 'environment' ? 'user' : 'environment';
    setWebcamFacingMode(nextMode);
    if (!isWebcamSimulated) {
      try {
        if (webcamStream) {
          webcamStream.getTracks().forEach(t => t.stop());
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: nextMode,
            width: { ideal: 640 },
            height: { ideal: 480 }
          }
        });
        setWebcamStream(stream);
        if (webcamVideoRef.current) {
          webcamVideoRef.current.srcObject = stream;
        }
      } catch (err) {
        console.warn('Erro ao inverter câmera', err);
      }
    }
  };

  const handleCaptureSnapshot = () => {
    const video = webcamVideoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      if (!isWebcamSimulated && video && video.videoWidth > 0) {
        ctx.drawImage(video, 0, 0, 640, 480);
      } else {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, 640, 480);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(15, 15, 610, 450);
        ctx.fillStyle = '#f59e0b';
        ctx.font = 'bold 22px sans-serif';
        ctx.fillText('RELATO DE SEGURANÇA', 35, 75);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '14px sans-serif';
        ctx.fillText(`Colaborador: ${activeSubjectUser.name}`, 35, 115);
        ctx.fillText('Função: Operador de Empilhadeira', 35, 145);
        ctx.fillText('Unidade: Pau Brasil Guarabira', 35, 175);
        ctx.fillText(`Horário: ${new Date().toLocaleTimeString('pt-BR')}`, 35, 205);
      }

      ctx.fillStyle = 'rgba(180, 83, 9, 0.92)';
      ctx.fillRect(0, 415, 640, 65);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px monospace';
      ctx.fillText('PAU BRASIL AMBEV • RELATO DE SEGURANÇA / ANOMALIA', 14, 436);
      ctx.font = '10px sans-serif';
      ctx.fillText(
        `Colaborador: ${activeSubjectUser.name} (${activeSubjectUser.username}) • Data: ${new Date().toLocaleString('pt-BR')}`,
        14,
        458
      );

      const compressedBase64 = canvas.toDataURL('image/jpeg', 0.7);
      setSafetyPhoto(compressedBase64);
      setShowSafetyModal(true);
    }

    stopWebcamStream();
  };

  useEffect(() => {
    return () => {
      if (webcamStream) {
        webcamStream.getTracks().forEach(t => t.stop());
      }
    };
  }, [webcamStream]);

  const handlePhotoCapture = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 800;
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > maxDim) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          }
        } else {
          if (height > maxDim) {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);

        if (ctx) {
          ctx.fillStyle = 'rgba(180, 83, 9, 0.90)';
          ctx.fillRect(0, height - 45, width, 45);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 11px monospace';
          ctx.fillText('PAU BRASIL AMBEV • RELATO SEGURANÇA', 10, height - 26);
          ctx.font = '10px sans-serif';
          ctx.fillText(`${activeSubjectUser.name} • ${new Date().toLocaleString('pt-BR')}`, 10, height - 10);
        }

        const compressedBase64 = canvas.toDataURL('image/jpeg', 0.7);
        setSafetyPhoto(compressedBase64);
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  // -------------------------------------------------------------
  // CALCULATION ENGINE: CONFERENTE (3 METAS / 5 PTS — SEM 5S) & EMPILHADOR (4 METAS / 5 PTS — COM 5S EMPILHADEIRA)
  // -------------------------------------------------------------
  const dailyBlitzAlertVehicles = useMemo(
    () => resolveDailyBlitzTargetVehicles(todayStr, importedRoutes),
    [importedRoutes, todayStr]
  );

  // Pre-indexed structure per date so toggling to Empilhador or 12 months executes in < 2ms
  const empilhadorIndex = useMemo(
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

  const calculateDailyMetrics = (dateStr: string, userObj: User) => {
    if (userObj.role === 'empilhador') {
      return calculateEmpilhadorDailyMetrics(
        dateStr,
        userObj,
        carregamentos,
        importedRoutes,
        zeroBreakDeclarations,
        safetyReports,
        users,
        fiveSEntries,
        audits,
        empilhadorIndex
      );
    }

    return calculateConferenteDailyMetrics(
      dateStr,
      userObj,
      audits,
      importedRoutes,
      blitzEntries,
      todayStr,
      users
    );
  };

  const todayMetrics = useMemo(
    () => calculateDailyMetrics(todayStr, activeSubjectUser),
    [todayStr, activeSubjectUser, users, audits, importedRoutes, carregamentos, zeroBreakDeclarations, fiveSEntries, safetyReports, blitzEntries, empilhadorIndex]
  );

  // Last non-pernoite vehicle goal verdict for Conferente
  const lastVehicleSummary = useMemo(
    () =>
      getLastNonPernoiteVehicleGoalSummary({
        dateStr: todayStr,
        userObj: activeSubjectUser,
        audits,
        importedRoutes,
        blitzEntries,
        allUsers: users
      }),
    [todayStr, activeSubjectUser, users, audits, importedRoutes, blitzEntries]
  );

  // Today's real submitted audits for checking Blitz target coverage visually in the card
  const userSubmittedAuditsToday = useMemo(
    () =>
      (audits || []).filter(
        a =>
          !a.isPernoite &&
          !a.isEstimated &&
          a.status !== 'em_aberto' &&
          getAuditWorkDate(a) === todayStr &&
          doesAuditBelongToConferente(a, activeSubjectUser, users)
      ),
    [audits, todayStr, activeSubjectUser, users]
  );

  const dayBlitzForUserToday = useMemo(
    () => blitzEntries.filter(b => b.date === todayStr && doesBlitzEntryBelongToUser(b, activeSubjectUser, users)),
    [blitzEntries, todayStr, activeSubjectUser, users]
  );

  // Monthly breakdown (descending for table, ascending for charts)
  const monthlyHistory = useMemo(() => {
    const [yearStr, monthStr] = selectedMonth.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);
    const daysInMonth = new Date(year, month, 0).getDate();

    const history: ReturnType<typeof calculateDailyMetrics>[] = [];
    for (let day = daysInMonth; day >= 1; day--) {
      const dateStr = `${yearStr}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (dateStr <= todayStr) {
        history.push(calculateDailyMetrics(dateStr, activeSubjectUser));
      }
    }
    return history;
  }, [selectedMonth, todayStr, activeSubjectUser, audits, importedRoutes, carregamentos, zeroBreakDeclarations, fiveSEntries, safetyReports, blitzEntries, empilhadorIndex]);

  const monthlyHistoryChronological = useMemo(
    () => [...monthlyHistory].reverse(),
    [monthlyHistory]
  );

  // Keep selectedDateStr inside selectedMonth when month changes
  useEffect(() => {
    if (selectedDateStr.substring(0, 7) === selectedMonth) return;
    if (selectedMonth === todayStr.substring(0, 7)) {
      setSelectedDateStr(todayStr);
      return;
    }
    const firstActiveDay = monthlyHistory.find(d => d.hasOperationalActivity);
    if (firstActiveDay) {
      setSelectedDateStr(firstActiveDay.date);
    } else if (monthlyHistory.length > 0) {
      setSelectedDateStr(monthlyHistory[0].date);
    } else {
      setSelectedDateStr(`${selectedMonth}-01`);
    }
  }, [selectedMonth, selectedDateStr, monthlyHistory, todayStr]);

  const monthlySummary = useMemo(() => {
    let accumulatedPoints = 0;
    let daysWithFullGoal = 0;
    let totalDaysAssessed = 0;

    monthlyHistory.forEach(day => {
      if (day.hasOperationalActivity) {
        accumulatedPoints += day.totalPoints;
        totalDaysAssessed++;
        if (day.allGoalsMet) daysWithFullGoal++;
      }
    });

    const maxPossiblePoints = totalDaysAssessed * 5;
    const adherenceRate = maxPossiblePoints > 0 ? ((accumulatedPoints / maxPossiblePoints) * 100).toFixed(1) : '0.0';

    return {
      accumulatedPoints,
      daysWithFullGoal,
      totalDaysAssessed,
      maxPossiblePoints,
      adherenceRate
    };
  }, [monthlyHistory]);

  // All 12 months overview for selectedYear (Jan..Dez)
  const annualMonths = useMemo(
    () =>
      calculateAnnualLigaOverview({
        year: selectedYear,
        userObj: activeSubjectUser,
        roleMode: gestorRoleTab,
        audits,
        importedRoutes,
        carregamentos,
        safetyReports,
        blitzEntries,
        zeroBreakDeclarations,
        fiveSEntries,
        todayStr,
        allUsers: users,
        empilhadorIndex
      }),
    [
      selectedYear,
      activeSubjectUser,
      gestorRoleTab,
      audits,
      importedRoutes,
      carregamentos,
      safetyReports,
      blitzEntries,
      zeroBreakDeclarations,
      fiveSEntries,
      todayStr,
      users,
      empilhadorIndex
    ]
  );

  const userActivityOverview = useMemo(
    () =>
      findUserActivityOverview({
        userObj: activeSubjectUser,
        roleMode: gestorRoleTab,
        audits,
        importedRoutes,
        carregamentos,
        blitzEntries,
        safetyReports,
        zeroBreakDeclarations,
        fiveSEntries,
        allUsers: users
      }),
    [activeSubjectUser, gestorRoleTab, audits, importedRoutes, carregamentos, blitzEntries, safetyReports, zeroBreakDeclarations, fiveSEntries, users]
  );

  // Detailed Daily Diagnostics ("O que está faltando") for selectedDateStr
  const selectedDayConferenteDiagnostics = useMemo(() => {
    if (isEmpilhadorRole) return null;
    return getConferenteDayDiagnostics({
      dateStr: selectedDateStr,
      userObj: activeSubjectUser,
      audits,
      importedRoutes,
      blitzEntries,
      todayStr,
      allUsers: users
    });
  }, [isEmpilhadorRole, selectedDateStr, activeSubjectUser, audits, importedRoutes, blitzEntries, todayStr, users]);

  const selectedDayEmpilhadorDiagnostics = useMemo(() => {
    if (!isEmpilhadorRole) return null;
    return getEmpilhadorDayDiagnostics({
      dateStr: selectedDateStr,
      userObj: activeSubjectUser,
      carregamentos,
      importedRoutes,
      zeroBreakDeclarations,
      safetyReports,
      fiveSEntries,
      audits,
      allUsers: users,
      index: empilhadorIndex
    });
  }, [isEmpilhadorRole, selectedDateStr, activeSubjectUser, carregamentos, importedRoutes, zeroBreakDeclarations, safetyReports, fiveSEntries, audits, users, empilhadorIndex]);

  const handleShiftSelectedDate = (deltaDays: number) => {
    const dt = new Date(`${selectedDateStr}T12:00:00`);
    dt.setDate(dt.getDate() + deltaDays);
    const nextStr = getLocalDateStr(dt);
    if (nextStr <= todayStr) {
      setSelectedDateStr(nextStr);
      const nextYm = nextStr.substring(0, 7);
      if (nextYm !== selectedMonth) {
        handleSelectMonth(nextYm);
      }
    }
  };

  // GESTOR / EMPILHADOR LEADERBOARD (sem fallbacks falsos, sem 5S, sem divisão por dias vazios)
  const gestorLeaderboard = useMemo(() => {
    const targetUsers = (users || []).filter(u => {
      if (gestorRoleTab === 'conferente') {
        return u.role === 'conferente' || (u.role === 'gestor' && (u.name || '').toUpperCase().includes('GLADSON'));
      }
      return u.role === 'empilhador';
    });

    const [yearStr, monthStr] = selectedMonth.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);
    const daysInMonth = new Date(year, month, 0).getDate();

    const list = targetUsers.map(user => {
      let userAccPoints = 0;
      let userFullDays = 0;
      let totalAssessedDays = 0;
      let totalAccurateRateSum = 0;
      let accuracyDaysCount = 0;
      let totalTimeSum = 0;
      let timedDaysCount = 0;

      for (let day = 1; day <= daysInMonth; day++) {
        const dateStr = `${yearStr}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        if (dateStr <= todayStr) {
          const m = calculateDailyMetrics(dateStr, user);
          userAccPoints += m.totalPoints;
          if (m.allGoalsMet) userFullDays++;
          if (m.hasOperationalActivity) totalAssessedDays++;
          if (m.userRole === 'conferente') {
            if (m.submittedAuditsCount > 0) {
              totalAccurateRateSum += m.accuracyRate;
              accuracyDaysCount++;
            }
            if (m.timedAuditsCount > 0 && m.avgDurationMinutes > 0) {
              totalTimeSum += m.avgDurationMinutes;
              timedDaysCount++;
            }
          }
        }
      }

      const avgAccuracy = accuracyDaysCount > 0 ? (totalAccurateRateSum / accuracyDaysCount).toFixed(1) : null;
      const avgTime = timedDaysCount > 0 ? (totalTimeSum / timedDaysCount).toFixed(1) : null;

      return {
        user,
        accumulatedPoints: userAccPoints,
        fullDays: userFullDays,
        totalAssessedDays,
        avgAccuracy,
        avgTime
      };
    });

    return list.sort((a, b) => b.accumulatedPoints - a.accumulatedPoints || b.fullDays - a.fullDays);
  }, [users, gestorRoleTab, selectedMonth, todayStr, audits, importedRoutes, carregamentos, zeroBreakDeclarations, fiveSEntries, safetyReports, blitzEntries, empilhadorIndex]);

  // Handlers
  const handleSaveSafetyReport = () => {
    if (!safetyPhoto) {
      alert('Por favor, anexe uma foto da anomalia ou relato de segurança.');
      return;
    }
    if (!safetyDesc.trim()) {
      alert('Por favor, descreva a anomalia ou situação identificada.');
      return;
    }

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const newReport: SafetyReport = {
      id: `sec_${Date.now()}`,
      userId: activeSubjectUser.id,
      userName: activeSubjectUser.name,
      date: todayStr,
      time: timeStr,
      photoUrl: safetyPhoto,
      description: safetyDesc.trim(),
      category: safetyCategory,
      status: 'REGISTRADO',
      createdAt: now.toISOString()
    };

    saveSafetyReports([newReport, ...safetyReports]);
    setShowSafetyModal(false);
    setSafetyPhoto('');
    setSafetyDesc('');
    alert('✅ Relato de Segurança/Anomalia Registrado com Sucesso! Ponto garantido na Liga DPO.');
  };

  const handleDeclareZeroBreaks = (hasBreak: boolean) => {
    const existing = zeroBreakDeclarations.filter(z => !(z.date === todayStr && z.userId === activeSubjectUser.id));
    const newDecl: ZeroBreakDeclaration = {
      id: `brk_${Date.now()}`,
      date: todayStr,
      userId: activeSubjectUser.id,
      userName: activeSubjectUser.name,
      hasBreak,
      declaredAt: new Date().toISOString()
    };
    saveZeroBreaks([newDecl, ...existing]);
    if (!hasBreak) {
      alert('✅ Declaração de Zero Quebras confirmada! 2 pontos computados na Liga.');
    } else {
      alert('⚠️ Registro de Quebra efetuado. Ocorrência enviada para auditoria da gestão.');
    }
  };

  const handleSaveBlitzInspection = () => {
    if (!blitzSelectedVehicle) {
      alert('Selecione o veículo alertado para a blitz.');
      return;
    }
    if (!blitzDriverName.trim()) {
      alert('É obrigatório informar o nome do motorista responsável pela blitz de refugo.');
      return;
    }
    if (!blitzItemQty || blitzItemQty < 1) {
      alert('Informe a quantidade de itens refugados encontrados.');
      return;
    }

    const matchedVeh = dailyBlitzAlertVehicles.find(v => v.plate === blitzSelectedVehicle);
    const newEntry: BlitzRefugoEntry = {
      id: `blitz_${Date.now()}`,
      date: todayStr,
      userId: activeSubjectUser.id,
      userName: activeSubjectUser.name,
      plate: blitzSelectedVehicle,
      routeMap: matchedVeh?.routeMap || 'MAPA-BLITZ',
      driverName: blitzDriverName.trim().toUpperCase(),
      helperName: blitzHelperName.trim().toUpperCase() || 'SEM AJUDANTE INFORMADO',
      items: [
        {
          code: blitzItemCode,
          name: blitzItemName,
          qty: blitzItemQty,
          reason: blitzItemObs || 'Garrafa refugada / fora do padrão de envasamento'
        }
      ],
      completedAt: new Date().toISOString()
    };

    saveBlitz([newEntry, ...blitzEntries]);
    setShowBlitzModal(false);
    setBlitzItemQty(1);
    setBlitzItemObs('');
    setBlitzDriverName('');
    setBlitzHelperName('');
    alert(`✅ Blitz de Refugo registrada para o veículo ${blitzSelectedVehicle} (Motorista: ${blitzDriverName.trim().toUpperCase()})!`);
  };

  const formatMonthLabel = (ym: string) => {
    const [y, m] = ym.split('-');
    const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const idx = parseInt(m, 10) - 1;
    return `${months[idx]}/${y.substring(2)}`;
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12 font-sans" id="liga_operacional_view">
      {/* ------------------------------------------------------------- */}
      {/* 1. HEADER BANNER WITH IDENTITY & USER ISOLATION BADGE */}
      {/* ------------------------------------------------------------- */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 md:p-7 shadow-xl relative overflow-hidden text-white">
        <div className="absolute top-0 right-0 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/3 w-64 h-64 bg-blue-600/10 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <span className="bg-amber-500 text-slate-950 text-xs font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider flex items-center space-x-1 shadow-sm">
                <Trophy className="h-3.5 w-3.5 fill-slate-950" />
                <span>
                  {isEmpilhadorRole ? 'GUIA DA LIGA DPO • EMPILHADOR' : 'GUIA DA LIGA DPO • CONFERENTE'}
                </span>
              </span>
              <span className="bg-blue-900/60 border border-blue-500/30 text-blue-300 text-xs font-bold px-2.5 py-0.5 rounded-full uppercase">
                Pau Brasil Guarabira
              </span>
            </div>

            <h1 className="text-xl md:text-3xl font-black tracking-tight text-white flex items-center space-x-2">
              <span>
                {isEmpilhadorRole ? 'Guia do Operador de Empilhadeira' : 'Guia do Auditor e Conferente'}
              </span>
            </h1>

            <p className="text-xs md:text-sm text-slate-400 max-w-2xl">
              {isEmpilhadorRole
                ? 'Painel do Operador: 4 Metas diárias — EFD Não-Pernoite até 22:00 (2 pts), Quebra por Movimentação (1 pt), 5S Empilhadeira (1 pt) e Relato de Anomalia (1 pt).'
                : 'Painel exclusivo do Conferente: 3 Metas diárias — Acuracidade (≥95%), Aderência à Blitz e Tempo Médio de Conferência (≤15 min) (5 Pontos).'}
            </p>
          </div>

          {/* User Profile Card & Points Counter */}
          <div className="bg-slate-800/80 border border-slate-700/80 rounded-xl p-3.5 md:p-4 flex items-center space-x-4 shrink-0 shadow-inner">
            <div className="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
              <Award className="h-6 w-6" />
            </div>
            <div>
              <div className="text-xxs uppercase tracking-wider font-extrabold text-slate-400">
                {isEmpilhadorRole ? 'Operador de Empilhadeira' : 'Auditor / Conferente'}
              </div>
              <div className="font-extrabold text-sm md:text-base text-white truncate max-w-[200px]">
                {activeSubjectUser.name}
              </div>
              <div className="flex items-center space-x-2 mt-0.5 text-xs text-amber-400 font-black">
                <span>{monthlySummary.accumulatedPoints} Pts no Mês</span>
                <span className="text-slate-500">•</span>
                <span className="text-emerald-400">{todayMetrics.totalPoints}/5 Pts Hoje</span>
              </div>
            </div>
          </div>
        </div>

        {/* Gestor Collaborator Switcher Bar */}
        {isGestorOrAdmin && (
          <div className="mt-5 pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-2">
              <span className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center space-x-1">
                <Filter className="h-3.5 w-3.5 text-amber-400" />
                <span>Visualizar Colaborador:</span>
              </span>
              <div className="flex bg-slate-800 rounded-lg p-0.5 border border-slate-700">
                <button
                  type="button"
                  onClick={() => setGestorRoleTab('conferente')}
                  className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                    gestorRoleTab === 'conferente' ? 'bg-amber-500 text-slate-950 shadow-sm' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Conferentes
                </button>
                <button
                  type="button"
                  onClick={() => setGestorRoleTab('empilhador')}
                  className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                    gestorRoleTab === 'empilhador' ? 'bg-amber-500 text-slate-950 shadow-sm' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Empilhadores
                </button>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <select
                value={activeSubjectUser.id}
                onChange={(e) => setSelectedCollaboratorId(e.target.value)}
                className="bg-slate-800 text-white text-xs font-bold border border-slate-700 rounded-lg px-3 py-1.5 focus:ring-2 focus:ring-amber-500 focus:outline-none"
              >
                {roleFilteredUsers.map(u => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.username})
                  </option>
                ))}
              </select>
              {onForceSync && (
                <button
                  type="button"
                  disabled={isSyncingLiga}
                  onClick={async () => {
                    setIsSyncingLiga(true);
                    try {
                      await onForceSync();
                    } finally {
                      setIsSyncingLiga(false);
                    }
                  }}
                  className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  title="Atualizar e reconciliar apontamentos do servidor"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isSyncingLiga ? 'animate-spin' : ''}`} />
                  <span>{isSyncingLiga ? 'Sincronizando...' : 'Sincronizar'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Synced Activity Summary Strip */}
        <div className="relative z-10 mt-4 pt-3 border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              <strong className="text-white">{userActivityOverview.totalRecordsCount}</strong> registro(s) vinculado(s) a{' '}
              <strong className="text-amber-300">{activeSubjectUser.name}</strong> ({activeSubjectUser.username})
            </span>
            <span className="text-slate-600">•</span>
            <span>
              <strong className="text-white">{userActivityOverview.activeDaysCount}</strong> dia(s) com atividade
            </span>
            {userActivityOverview.latestActivityDate && (
              <>
                <span className="text-slate-600">•</span>
                <span>
                  Último registro:{' '}
                  <strong className="text-emerald-300">
                    {new Date(`${userActivityOverview.latestActivityDate}T12:00:00`).toLocaleDateString('pt-BR')}
                  </strong>
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {monthlySummary.totalDaysAssessed === 0 && userActivityOverview.latestActivityDate && userActivityOverview.latestActivityMonth && (
              <button
                type="button"
                onClick={() => {
                  handleSelectMonth(userActivityOverview.latestActivityMonth!);
                  setSelectedDateStr(userActivityOverview.latestActivityDate!);
                }}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-3 py-1 rounded-lg text-[11px] transition cursor-pointer"
              >
                Ir para Último Dia Ativo ({new Date(`${userActivityOverview.latestActivityDate}T12:00:00`).toLocaleDateString('pt-BR')})
              </button>
            )}
            {!isGestorOrAdmin && onForceSync && (
              <button
                type="button"
                disabled={isSyncingLiga}
                onClick={async () => {
                  setIsSyncingLiga(true);
                  try {
                    await onForceSync();
                  } finally {
                    setIsSyncingLiga(false);
                  }
                }}
                className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-lg px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`h-3 w-3 ${isSyncingLiga ? 'animate-spin' : ''}`} />
                <span>{isSyncingLiga ? 'Sincronizando...' : 'Sincronizar Dados'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 2. REAL-TIME DAILY GOAL ACHIEVEMENT MESSAGE BANNER */}
      {/* ------------------------------------------------------------- */}
      <div id="liga_today_goal_alert">
        {todayMetrics.allGoalsMet ? (
          <div className="bg-gradient-to-r from-emerald-600 to-teal-700 text-white rounded-2xl p-5 shadow-lg border border-emerald-400/40 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 animate-fade-in">
            <div className="flex items-center space-x-3.5">
              <div className="w-12 h-12 rounded-full bg-white/20 flex items-center justify-center shrink-0 border border-white/30">
                <Trophy className="h-7 w-7 text-amber-300 animate-bounce" />
              </div>
              <div>
                <div className="text-xs uppercase font-extrabold tracking-widest text-emerald-100 flex items-center space-x-1.5">
                  <CheckCircle2 className="h-4 w-4 text-white" />
                  <span>
                    {isEmpilhadorRole
                      ? 'PARABÉNS! TODAS AS 4 METAS DO DIA ATINGIDAS!'
                      : 'PARABÉNS! TODAS AS 3 METAS DO DIA ATINGIDAS!'}
                  </span>
                </div>
                <div className="text-base md:text-lg font-black mt-0.5">
                  {activeSubjectUser.name}, você conquistou a pontuação máxima de 5/5 pontos na Liga DPO hoje!
                </div>
                <div className="text-xs text-emerald-100 mt-0.5">
                  {isEmpilhadorRole
                    ? 'Todas as 4 metas operacionais do dia foram executadas e validadas.'
                    : 'Todas as 3 metas operacionais do dia foram executadas com excelência auditada.'}
                </div>
              </div>
            </div>
            <div className="bg-white/10 px-4 py-2 rounded-xl text-center border border-white/20 shrink-0">
              <div className="text-2xl font-black text-white">5 / 5</div>
              <div className="text-[10px] uppercase tracking-wider font-extrabold text-emerald-100">Pontos Conquistados</div>
            </div>
          </div>
        ) : (
          <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-2xl p-5 shadow-lg border border-indigo-500/30 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-center space-x-3.5">
              <div className="w-12 h-12 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0">
                <Target className="h-6 w-6 text-amber-400" />
              </div>
              <div>
                <div className="text-xs uppercase font-extrabold tracking-wider text-amber-400 flex items-center space-x-1">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>METAS DO DIA EM ANDAMENTO • PONTUAÇÃO PARCIAL</span>
                </div>
                <div className="text-base md:text-lg font-bold text-white mt-0.5">
                  {activeSubjectUser.name}, você tem <span className="text-amber-400 font-black">{todayMetrics.totalPoints} de 5 pontos</span> acumulados hoje.
                </div>
                <div className="text-xs text-slate-300 mt-1 flex flex-wrap gap-2">
                  <span>Metas pendentes para atingir 100%:</span>
                  {isEmpilhadorRole ? (
                    <>
                      {!(todayMetrics as any).efdPassed && (
                        <span className="bg-rose-500/20 text-rose-300 px-2 py-0.5 rounded text-[11px] font-bold border border-rose-500/30">
                          EFD Não-Pernoite ≤ 22:00
                        </span>
                      )}
                      {!(todayMetrics as any).zeroBreaksPassed && (
                        <span className="bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded text-[11px] font-bold border border-amber-500/30">
                          Quebra por Movimentação
                        </span>
                      )}
                      {!(todayMetrics as any).fiveSPassed && (
                        <span className="bg-cyan-500/20 text-cyan-300 px-2 py-0.5 rounded text-[11px] font-bold border border-cyan-500/30">
                          5S Empilhadeira
                        </span>
                      )}
                      {!(todayMetrics as any).safetyPassed && (
                        <span className="bg-sky-500/20 text-sky-300 px-2 py-0.5 rounded text-[11px] font-bold border border-sky-500/30">
                          Relato de Anomalia
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      {!(todayMetrics as any).accuracyPassed && (
                        <span className="bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded text-[11px] font-bold border border-amber-500/30">
                          Acuracidade ≥ 95%
                        </span>
                      )}
                      {!(todayMetrics as any).blitzPassed && (
                        <span className="bg-sky-500/20 text-sky-300 px-2 py-0.5 rounded text-[11px] font-bold border border-sky-500/30">
                          Aderência à Blitz
                        </span>
                      )}
                      {!(todayMetrics as any).avgTimePassed && (
                        <span className="bg-rose-500/20 text-rose-300 px-2 py-0.5 rounded text-[11px] font-bold border border-rose-500/30">
                          Tempo Médio ≤ 15 min
                        </span>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="bg-slate-800/80 px-4 py-2.5 rounded-xl text-center border border-slate-700 shrink-0">
              <div className="text-2xl font-black text-amber-400">{todayMetrics.totalPoints} / 5</div>
              <div className="text-[10px] uppercase tracking-wider font-extrabold text-slate-400">Pontos Hoje</div>
            </div>
          </div>
        )}
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 2B. FECHAMENTO DO ÚLTIMO VEÍCULO NÃO PERNOITE DO DIA (CONFERENTE) */}
      {/* ------------------------------------------------------------- */}
      {!isEmpilhadorRole && lastVehicleSummary.hasNonPernoiteVehicles && (
        <div
          id="liga_last_non_pernoite_card"
          className={`rounded-2xl p-5 border-2 shadow-sm ${
            lastVehicleSummary.isLastNonPernoiteCompleted
              ? lastVehicleSummary.allGoalsMet
                ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                : 'bg-rose-50 border-rose-300 text-rose-950'
              : lastVehicleSummary.isLastNonPernoiteInProgress
                ? 'bg-amber-50 border-amber-400 text-amber-950'
                : 'bg-slate-50 border-slate-200 text-slate-900'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-3">
            <div className="flex items-start space-x-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  lastVehicleSummary.isLastNonPernoiteCompleted
                    ? lastVehicleSummary.allGoalsMet
                      ? 'bg-emerald-600 text-white'
                      : 'bg-rose-600 text-white'
                    : lastVehicleSummary.isLastNonPernoiteInProgress
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-200 text-slate-700'
                }`}
              >
                <Truck className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[11px] font-black uppercase tracking-wider">
                  {lastVehicleSummary.isLastNonPernoiteCompleted
                    ? lastVehicleSummary.allGoalsMet
                      ? '✅ Último Veículo Não Pernoite Concluído — 3 Metas Atingidas'
                      : '⚠️ Último Veículo Não Pernoite Concluído — Metas Não Atingidas'
                    : lastVehicleSummary.isLastNonPernoiteInProgress
                      ? `⚡ Último Veículo Não Pernoite em Andamento: ${lastVehicleSummary.pendingLastRoute?.routeMap} (${lastVehicleSummary.pendingLastRoute?.plate})`
                      : `Frotas Não Pernoite do Dia (${lastVehicleSummary.pendingNonPernoiteCount} pendente(s) de ${lastVehicleSummary.totalNonPernoiteCount})`}
                </div>
                <p className="text-xs mt-0.5 opacity-85">
                  {lastVehicleSummary.lastVehicle
                    ? `Último veículo não-pernoite conferido: Mapa ${lastVehicleSummary.lastVehicle.routeMap} (${lastVehicleSummary.lastVehicle.plate}) • Resultado consolidado das 3 metas (Acuracidade, Aderência à Blitz e Tempo Médio):`
                    : 'Resultado parcial das 3 metas do colaborador nos veículos não-pernoite de hoje:'}
                </p>
              </div>
            </div>
            <div className="text-xs font-black px-3 py-1.5 rounded-lg bg-white/80 border border-black/10 shrink-0 self-start md:self-center">
              {lastVehicleSummary.goalsMetCount} de {lastVehicleSummary.totalGoals} metas batidas
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {lastVehicleSummary.goals.map(goal => (
              <div
                key={goal.key}
                className={`rounded-xl p-3 border bg-white ${
                  goal.passed ? 'border-emerald-300' : 'border-rose-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-900">{goal.label}</span>
                  <span
                    className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                      goal.passed ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {goal.passed ? 'Atingida' : 'Não Atingida'}
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-700 mt-1">{goal.valueText}</div>
                <div className="text-[10px] text-slate-400 mt-0.5">{goal.targetLabel}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 2C. PAINEL DE PONTUAÇÃO RÁPIDA DA ASSISTENTE (EMPILHADORES) */}
      {/* ------------------------------------------------------------- */}
      {isGestorOrAdmin && isEmpilhadorRole && (
        <AssistenteEmpilhadorSideGuide
          currentUser={currentUser}
          users={users}
          carregamentos={carregamentos}
          importedRoutes={importedRoutes}
          audits={audits}
          fiveSEntries={fiveSEntries}
          safetyReports={safetyReports}
          zeroBreakDeclarations={zeroBreakDeclarations}
          onSaveLigaData={handleCombinedLigaSave}
          variant="inline"
          initialDateStr={selectedDateStr}
        />
      )}

      {/* ------------------------------------------------------------- */}
      {/* 3. TODAY'S GOALS GRID */}
      {/* ------------------------------------------------------------- */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm md:text-base font-black uppercase tracking-wider text-slate-800 flex items-center space-x-2">
            <Target className="h-4 w-4 text-amber-500" />
            <span>
              {isEmpilhadorRole
                ? `Detalhamento das 4 Metas de Hoje (${new Date().toLocaleDateString('pt-BR')})`
                : `Detalhamento das 3 Metas de Hoje (${new Date().toLocaleDateString('pt-BR')})`}
            </span>
          </h2>
          <span className="text-xs font-extrabold text-slate-500">
            Total Disponível: 5 Pontos Diários
          </span>
        </div>

        {isEmpilhadorRole ? (
          // ==========================================
          // METAS DO EMPILHADOR (4 METAS / 5 PONTOS)
          // ==========================================
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Meta 1: EFD Não-Pernoite (<= 22:00) - 2 Pontos */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between hover:shadow-md transition">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xxs font-black tracking-wider uppercase bg-blue-100 text-blue-800 px-2 py-0.5 rounded">
                    Meta EFD (2 Pontos)
                  </span>
                  {(todayMetrics as any).efdPassed ? (
                    <span className="text-xs font-black text-emerald-600 flex items-center space-x-0.5">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>+2 Pts</span>
                    </span>
                  ) : (
                    <span className="text-xs font-bold text-slate-400">0 Pts</span>
                  )}
                </div>
                <h3 className="text-sm font-black text-slate-900 mt-2">
                  Não-Pernoite até 22:00
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Se todos os veículos não marcados como pernoite forem descarregados até as 22:00, a meta é atingida.
                </p>
                <div className="mt-3 p-2 bg-slate-50 rounded-lg text-xs font-bold text-slate-700">
                  {(todayMetrics as any).efdPassed
                    ? `✅ ${(todayMetrics as any).nonPernoiteUnloadedCount || (todayMetrics as any).vehiclesCount} não-pernoite concluído(s) ≤ 22h`
                    : (todayMetrics as any).lateVehiclesCount > 0
                      ? `✕ ${(todayMetrics as any).lateVehiclesCount} veículo(s) após 22:00`
                      : (todayMetrics as any).nonPernoiteTotalCount > 0
                        ? `⏳ ${(todayMetrics as any).nonPernoiteUnloadedCount}/${(todayMetrics as any).nonPernoiteTotalCount} não-pernoite desc.`
                        : '⏳ Sem veículos não-pernoite descarregados'}
                </div>
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-400 flex items-center justify-between">
                <span>Critério DPO Ambev</span>
                <span className="font-extrabold text-slate-700">Meta: 100% ≤ 22h</span>
              </div>
            </div>

            {/* Meta 2: Quebra por Movimentação - 1 Ponto */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between hover:shadow-md transition">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xxs font-black tracking-wider uppercase bg-amber-100 text-amber-800 px-2 py-0.5 rounded">
                    Qualidade (1 Ponto)
                  </span>
                  {(todayMetrics as any).zeroBreaksPassed ? (
                    <span className="text-xs font-black text-emerald-600 flex items-center space-x-0.5">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>+1 Pt</span>
                    </span>
                  ) : (
                    <span className="text-xs font-bold text-slate-400">0 Pts</span>
                  )}
                </div>
                <h3 className="text-sm font-black text-slate-900 mt-2">
                  Quebra por Movimentação
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Avaliado pela Assistente de Armazém conforme ausência de avarias na movimentação.
                </p>

                <div
                  className={`mt-3 p-2.5 rounded-lg border text-xs font-black ${
                    (todayMetrics as any).zeroBreaksStatus === 'pontuou'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : (todayMetrics as any).zeroBreaksStatus === 'nao_pontuou'
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  {(todayMetrics as any).zeroBreaksStatus === 'pontuou'
                    ? '✓ Pontuou (0 Quebras • +1 pt)'
                    : (todayMetrics as any).zeroBreaksStatus === 'nao_pontuou'
                      ? '✕ Não Pontuou (Houve Quebra)'
                      : '⏳ Aguardando Assistente'}
                </div>
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-400 flex items-center justify-between">
                <span>{(todayMetrics as any).breakDecl?.evaluatedBy ? `Por: ${(todayMetrics as any).breakDecl.evaluatedBy}` : 'Apontamento Assistente'}</span>
                <span className="font-extrabold text-slate-700">Meta: 0 Avarias</span>
              </div>
            </div>

            {/* Meta 3: 5S Empilhadeira - 1 Ponto */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between hover:shadow-md transition">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xxs font-black tracking-wider uppercase bg-cyan-100 text-cyan-800 px-2 py-0.5 rounded">
                    Organização (1 Ponto)
                  </span>
                  {(todayMetrics as any).fiveSPassed ? (
                    <span className="text-xs font-black text-emerald-600 flex items-center space-x-0.5">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>+1 Pt</span>
                    </span>
                  ) : (
                    <span className="text-xs font-bold text-slate-400">0 Pts</span>
                  )}
                </div>
                <h3 className="text-sm font-black text-slate-900 mt-2">
                  5S Empilhadeira
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Avaliado pela Assistente de Armazém sobre limpeza, conservação e organização da empilhadeira.
                </p>

                <div
                  className={`mt-3 p-2.5 rounded-lg border text-xs font-black ${
                    (todayMetrics as any).fiveSStatus === 'pontuou'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : (todayMetrics as any).fiveSStatus === 'nao_pontuou'
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  {(todayMetrics as any).fiveSStatus === 'pontuou'
                    ? '✓ Pontuou (+1 pt)'
                    : (todayMetrics as any).fiveSStatus === 'nao_pontuou'
                      ? '✕ Não Pontuou (0 pts)'
                      : '⏳ Aguardando Assistente'}
                </div>
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-400 flex items-center justify-between">
                <span>{(todayMetrics as any).fiveSEntry?.evaluatedBy ? `Por: ${(todayMetrics as any).fiveSEntry.evaluatedBy}` : 'Apontamento Assistente'}</span>
                <span className="font-extrabold text-slate-700">Meta: 5S OK</span>
              </div>
            </div>

            {/* Meta 4: Relato de Anomalia - 1 Ponto */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between hover:shadow-md transition">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xxs font-black tracking-wider uppercase bg-sky-100 text-sky-800 px-2 py-0.5 rounded">
                    Segurança (1 Ponto)
                  </span>
                  {(todayMetrics as any).safetyPassed ? (
                    <span className="text-xs font-black text-emerald-600 flex items-center space-x-0.5">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>+1 Pt</span>
                    </span>
                  ) : (
                    <span className="text-xs font-bold text-slate-400">0 Pts</span>
                  )}
                </div>
                <h3 className="text-sm font-black text-slate-900 mt-2">
                  Relato de Anomalia
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Pontuado pela Assistente de Armazém ou mediante registro fotográfico de relato de anomalia.
                </p>

                <div
                  className={`mt-3 p-2.5 rounded-lg border text-xs font-black flex items-center justify-between gap-2 ${
                    (todayMetrics as any).anomaliaStatus === 'pontuou'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : (todayMetrics as any).anomaliaStatus === 'nao_pontuou'
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  <span>
                    {(todayMetrics as any).anomaliaStatus === 'pontuou'
                      ? '✓ Pontuou (+1 pt)'
                      : (todayMetrics as any).anomaliaStatus === 'nao_pontuou'
                        ? '✕ Não Pontuou (0 pts)'
                        : '⏳ Aguardando'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSafetyModal(true)}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold px-2 py-1 rounded shadow-sm flex items-center space-x-1 cursor-pointer shrink-0"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Foto</span>
                  </button>
                </div>
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-400 flex items-center justify-between">
                <span>{(todayMetrics as any).safetyReportEntry?.evaluatedBy ? `Por: ${(todayMetrics as any).safetyReportEntry.evaluatedBy}` : 'Assistente / Foto'}</span>
                <span className="font-extrabold text-slate-700">Meta: ≥ 1 Relato</span>
              </div>
            </div>
          </div>
        ) : (
          // ==========================================
          // METAS DO CONFERENTE (3 METAS / 5 PONTOS — SEM 5S)
          // ==========================================
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Meta 1: Tempo Médio de Conferência (<= 15 min) - 2 Pontos */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between hover:shadow-md transition">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xxs font-black tracking-wider uppercase bg-blue-100 text-blue-800 px-2 py-0.5 rounded flex items-center space-x-1">
                    <Clock className="h-3 w-3" />
                    <span>Produtividade (2 Pontos)</span>
                  </span>
                  {(todayMetrics as any).avgTimePassed ? (
                    <span className="text-xs font-black text-emerald-600 flex items-center space-x-0.5">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>+2 Pts</span>
                    </span>
                  ) : (
                    <span className="text-xs font-bold text-slate-400">0 Pts</span>
                  )}
                </div>
                <h3 className="text-sm font-black text-slate-900 mt-2">
                  Tempo Médio de Conferência
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Manter tempo médio de conferência física por veículo no dia de no máximo 15 minutos.
                </p>

                <div className="mt-3 p-2 bg-slate-50 rounded-lg flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-600">Tempo Médio Hoje:</span>
                  <span
                    className={`text-sm font-black ${
                      (todayMetrics as any).avgDurationMinutes > 0
                        ? (todayMetrics as any).avgDurationMinutes <= 15.0
                          ? 'text-emerald-600'
                          : 'text-rose-600'
                        : 'text-slate-500'
                    }`}
                  >
                    {(todayMetrics as any).avgDurationMinutes > 0
                      ? `${(todayMetrics as any).avgDurationMinutes} min`
                      : 'Sem conferências'}
                  </span>
                </div>
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-400 flex items-center justify-between">
                <span>Cronômetro Físico ({(todayMetrics as any).timedAuditsCount || 0} veículo(s))</span>
                <span className="font-extrabold text-slate-700">Meta: ≤ 15 min</span>
              </div>
            </div>

            {/* Meta 2: Acuracidade 1ª Contagem (>= 95%) - 2 Pontos */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between hover:shadow-md transition">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xxs font-black tracking-wider uppercase bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">
                    Acuracidade (2 Pontos)
                  </span>
                  {(todayMetrics as any).accuracyPassed ? (
                    <span className="text-xs font-black text-emerald-600 flex items-center space-x-0.5">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>+2 Pts</span>
                    </span>
                  ) : (
                    <span className="text-xs font-bold text-slate-400">0 Pts</span>
                  )}
                </div>
                <h3 className="text-sm font-black text-slate-900 mt-2">
                  Acuracidade na 1ª Contagem
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Atingir ≥ 95% de acerto entre a 1ª contagem e a reconferência física. Ajustes feitos pelo Fiscal não reduzem esta meta.
                </p>

                <div className="mt-3 p-2 bg-slate-50 rounded-lg flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-600">Taxa 1ª Contagem:</span>
                  <span
                    className={`text-sm font-black ${
                      (todayMetrics as any).submittedAuditsCount > 0
                        ? (todayMetrics as any).accuracyRate >= 95.0
                          ? 'text-emerald-600'
                          : 'text-amber-600'
                        : 'text-slate-500'
                    }`}
                  >
                    {(todayMetrics as any).submittedAuditsCount > 0
                      ? `${(todayMetrics as any).accuracyRate}%`
                      : 'Sem conferências'}
                  </span>
                </div>
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-400 flex items-center justify-between">
                <span>First-Pass Accuracy ({(todayMetrics as any).submittedAuditsCount || 0} envio(s))</span>
                <span className="font-extrabold text-slate-700">Meta: ≥ 95.0%</span>
              </div>
            </div>

            {/* Meta 3: Aderência à Blitz de Refugo - 1 Ponto */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between hover:shadow-md transition">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xxs font-black tracking-wider uppercase bg-red-100 text-red-800 px-2 py-0.5 rounded flex items-center space-x-0.5">
                    <Sparkle className="h-2.5 w-2.5" />
                    <span>Aderência à Blitz (1 Ponto)</span>
                  </span>
                  {(todayMetrics as any).blitzPassed ? (
                    <span className="text-xs font-black text-emerald-600 flex items-center space-x-0.5">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>+1 Pt</span>
                    </span>
                  ) : (
                    <span className="text-xs font-bold text-slate-400">0 Pts</span>
                  )}
                </div>
                <h3 className="text-sm font-black text-slate-900 mt-2">
                  Refugo / Anomalias (Mín. 2 Veículos)
                </h3>

                <p className="text-xs text-slate-500 mt-1">
                  Registrar refugo ou anomalia em ao menos{' '}
                  <strong>{(todayMetrics as any).requiredRefugoVehiclesCount || 2} veículos diferentes</strong> no dia
                  {dailyBlitzAlertVehicles.some(v => v.isMarkedBlitz)
                    ? ' (concluindo os sorteados na Blitz com trava de 10 min).'
                    : '.'}
                </p>

                <div className="mt-2.5 p-2.5 bg-slate-50 rounded-lg border border-slate-200/80 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-600">Veículos c/ Refugo Hoje:</span>
                  <span
                    className={`text-sm font-black tabular-nums ${
                      (todayMetrics as any).blitzPassed
                        ? 'text-emerald-600'
                        : (todayMetrics as any).refugoVehiclesCount > 0
                          ? 'text-amber-600'
                          : 'text-slate-500'
                    }`}
                  >
                    {(todayMetrics as any).refugoVehiclesCount || 0} / {(todayMetrics as any).requiredRefugoVehiclesCount || 2}
                  </span>
                </div>

                {dailyBlitzAlertVehicles.length > 0 && (
                  <div className="mt-2 space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-600">Veículos Alertados Hoje:</div>
                    <div className="flex flex-col gap-1.5">
                      {dailyBlitzAlertVehicles.map(v => {
                        const isCovered = isBlitzTargetCoveredByAuditOrEntry(
                          v,
                          dayBlitzForUserToday,
                          userSubmittedAuditsToday
                        );

                        return (
                          <div
                            key={`${v.routeMap}_${v.plate}`}
                            className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs ${
                              isCovered
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-900 font-bold'
                                : 'bg-slate-50 border-slate-200 text-slate-800'
                            }`}
                          >
                            <div className="flex items-center space-x-1.5 truncate">
                              {isCovered ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                              ) : (
                                <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                              )}
                              <span className="font-mono font-bold">{v.plate}</span>
                              <span className="text-slate-500 text-[11px]">({v.routeMap})</span>
                              {v.isMarkedBlitz && (
                                <span className="bg-red-100 text-red-700 text-[9px] font-black px-1.5 py-0.2 rounded uppercase shrink-0">
                                  Blitz 10m
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] font-bold shrink-0 ml-1">
                              {isCovered ? 'Apontado' : 'Pendente'}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          const first = dailyBlitzAlertVehicles[0];
                          setBlitzSelectedVehicle(first?.plate || '');
                          setBlitzDriverName(first?.driverName || '');
                          setBlitzHelperName(first?.helperName || '');
                          setShowBlitzModal(true);
                        }}
                        className="w-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold py-2 px-2.5 rounded-lg shadow-sm flex items-center justify-center space-x-1 cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Registrar Blitz de Refugo</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-400 flex items-center justify-between">
                <span>Inspeção Física</span>
                <span className="font-extrabold text-slate-700">
                  Meta: ≥ {(todayMetrics as any).requiredRefugoVehiclesCount || 2} Veículos / Dia
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 4. ACOMPANHAMENTO DIÁRIO DETALHADO ("O QUE ESTÁ FALTANDO") */}
      {/* ------------------------------------------------------------- */}
      {(() => {
        const activeDiag = isEmpilhadorRole ? selectedDayEmpilhadorDiagnostics : selectedDayConferenteDiagnostics;
        if (!activeDiag) return null;
        const dm = activeDiag.metrics;
        const isSelToday = selectedDateStr === todayStr;
        const formattedSelDate = new Date(`${selectedDateStr}T12:00:00`).toLocaleDateString('pt-BR');

        return (
          <div
            id="liga_daily_tracker"
            className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-sm md:text-base font-black uppercase tracking-wider text-slate-900 flex items-center gap-2">
                  <ListChecks className="h-4 w-4 text-emerald-600" />
                  <span>Acompanhamento Diário & Pendências</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Detalhamento de atingimento e pendências de {activeSubjectUser.name} em{' '}
                  <strong className="text-slate-800">{formattedSelDate}</strong>
                  {isSelToday && ' (Hoje)'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center bg-slate-100 rounded-lg border border-slate-200 p-0.5">
                  <button
                    type="button"
                    onClick={() => handleShiftSelectedDate(-1)}
                    className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md transition cursor-pointer"
                    title="Dia anterior"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <input
                    type="date"
                    value={selectedDateStr}
                    max={todayStr}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val && val <= todayStr) {
                        setSelectedDateStr(val);
                        const ym = val.substring(0, 7);
                        if (ym !== selectedMonth) handleSelectMonth(ym);
                      }
                    }}
                    className="bg-transparent text-xs font-extrabold text-slate-800 px-2 py-1 focus:outline-none tabular-nums"
                  />
                  <button
                    type="button"
                    disabled={selectedDateStr >= todayStr}
                    onClick={() => handleShiftSelectedDate(1)}
                    className={`p-1.5 rounded-md transition ${
                      selectedDateStr >= todayStr
                        ? 'text-slate-300 cursor-not-allowed'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white cursor-pointer'
                    }`}
                    title="Próximo dia"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                {!isSelToday && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDateStr(todayStr);
                      handleSelectMonth(todayStr.substring(0, 7));
                    }}
                    className="px-3 py-1.5 text-xs font-extrabold bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition cursor-pointer"
                  >
                    Ir para Hoje
                  </button>
                )}

                <div
                  className={`px-3 py-1.5 rounded-lg border text-xs font-black tabular-nums ${
                    dm.allGoalsMet
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : dm.totalPoints > 0
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  {dm.totalPoints} / 5 pts
                </div>
              </div>
            </div>

            {/* Missing items ("O que está faltando") + 3 Goal Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 rounded-xl border border-slate-200 p-4 bg-slate-50/70 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-800">
                    O que está faltando no dia
                  </span>
                  <span
                    className={`text-[10px] font-black uppercase px-2 py-0.5 rounded ${
                      dm.allGoalsMet
                        ? 'bg-emerald-100 text-emerald-800'
                        : activeDiag.pendingItems.length > 0
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {dm.allGoalsMet
                      ? '100% Concluído'
                      : `${activeDiag.pendingItems.length} pendência(s)`}
                  </span>
                </div>

                {dm.allGoalsMet ? (
                  <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      {isEmpilhadorRole
                        ? 'Todas as 4 metas do dia foram atingidas com pontuação máxima (5/5 pts). Nenhuma pendência restante!'
                        : 'Todas as 3 metas do dia foram atingidas com pontuação máxima (5/5 pts). Nenhuma pendência restante!'}
                    </span>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {activeDiag.pendingItems.map((item, idx) => (
                      <li
                        key={idx}
                        className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700 font-semibold flex items-start gap-2"
                      >
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className={`lg:col-span-7 grid grid-cols-1 ${isEmpilhadorRole ? 'sm:grid-cols-2' : 'sm:grid-cols-3'} gap-3`}>
                {activeDiag.goalBreakdown.map(g => (
                  <div
                    key={g.key}
                    className={`rounded-xl border p-3.5 flex flex-col justify-between ${
                      g.passed ? 'bg-emerald-50/40 border-emerald-200' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-extrabold text-slate-900">{g.label}</span>
                        <span
                          className={`text-[11px] font-black tabular-nums ${
                            g.passed ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {g.points}/{g.maxPoints}
                        </span>
                      </div>
                      <div className="text-base font-black text-slate-900 mt-2 tabular-nums">
                        {g.currentText}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">Meta: {g.targetText}</div>
                    </div>
                    <div
                      className={`mt-3 pt-2 border-t text-[11px] font-bold ${
                        g.passed
                          ? 'border-emerald-200/70 text-emerald-700'
                          : 'border-slate-100 text-amber-700'
                      }`}
                    >
                      {g.gapText}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Day Audited Vehicles & Blitz Status for Conferente */}
            {!isEmpilhadorRole && selectedDayConferenteDiagnostics && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
                {/* Conferências do Dia */}
                <div className="lg:col-span-8 border border-slate-200 rounded-xl overflow-hidden">
                  <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Veículos Conferidos em {formattedSelDate}
                    </span>
                    <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                      {selectedDayConferenteDiagnostics.auditsDetail.length} conferência(s)
                    </span>
                  </div>
                  {selectedDayConferenteDiagnostics.auditsDetail.length === 0 ? (
                    <div className="p-4 text-xs text-slate-400 text-center font-medium">
                      Nenhuma conferência registrada neste dia.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-white text-slate-500 font-bold uppercase text-[10px] border-b border-slate-200">
                          <tr>
                            <th className="py-2 px-3">Mapa</th>
                            <th className="py-2 px-3">Placa</th>
                            <th className="py-2 px-3 text-center">Tempo</th>
                            <th className="py-2 px-3 text-center">Acuracidade</th>
                            <th className="py-2 px-3 text-center">Blitz</th>
                            <th className="py-2 px-3 text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                          {selectedDayConferenteDiagnostics.auditsDetail.map(au => (
                            <tr key={au.id} className="hover:bg-slate-50">
                              <td className="py-2 px-3 font-extrabold text-slate-900">
                                {au.routeMap}
                                {au.isPernoite && (
                                  <span className="ml-1.5 text-[9px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">
                                    Pernoite
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono font-bold text-slate-700">{au.plate}</td>
                              <td className="py-2 px-3 text-center font-bold">
                                {au.durationMinutes !== null ? (
                                  <span className={au.durationMinutes <= 15 ? 'text-emerald-700' : 'text-rose-700'}>
                                    {au.durationMinutes} min
                                  </span>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-center font-bold">
                                <span className={au.accuracyRate >= 95 ? 'text-emerald-700' : 'text-rose-700'}>
                                  {au.accuracyRate}%
                                </span>
                              </td>
                              <td className="py-2 px-3 text-center">
                                {au.refugoQty > 0 ? (
                                  <span className="text-emerald-700 font-bold inline-flex items-center gap-1">
                                    <span>{au.refugoQty} un</span>
                                    {au.isBlitz && (
                                      <span className="text-[9px] font-black uppercase bg-red-100 text-red-700 px-1 py-0.2 rounded">
                                        Blitz
                                      </span>
                                    )}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right text-[11px] font-bold text-slate-600 uppercase">
                                {au.status.replace('_', ' ')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Veículos Alertados para Blitz no Dia */}
                <div className="lg:col-span-4 border border-slate-200 rounded-xl overflow-hidden">
                  <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-700">
                      Blitz do Dia (Mín. 2 Veíc.)
                    </span>
                    <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                      {selectedDayConferenteDiagnostics.metrics.refugoVehiclesCount}/
                      {selectedDayConferenteDiagnostics.metrics.requiredRefugoVehiclesCount}
                    </span>
                  </div>
                  <div className="p-3 space-y-2">
                    <div
                      className={`px-2.5 py-2 rounded-lg border text-xs font-bold flex items-center justify-between ${
                        selectedDayConferenteDiagnostics.metrics.blitzPassed
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-amber-50/70 border-amber-200 text-amber-900'
                      }`}
                    >
                      <span>Veículos diferentes c/ refugo</span>
                      <span className="font-mono">
                        {selectedDayConferenteDiagnostics.metrics.refugoVehiclesCount}/
                        {selectedDayConferenteDiagnostics.metrics.requiredRefugoVehiclesCount}
                      </span>
                    </div>
                    {selectedDayConferenteDiagnostics.blitzTargetsStatus.length === 0 ? (
                      <div className="text-xs text-slate-500">
                        Nenhuma rota sorteada/importada especificamente para esta data. O apontamento de refugo em ao menos 2 veículos diferentes pontua na Blitz.
                      </div>
                    ) : (
                      selectedDayConferenteDiagnostics.blitzTargetsStatus.map(tv => (
                        <div
                          key={`${tv.routeMap}_${tv.plate}`}
                          className={`flex items-center justify-between px-2.5 py-2 rounded-lg border text-xs ${
                            tv.covered
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-900 font-bold'
                              : 'bg-slate-50 border-slate-200 text-slate-700'
                          }`}
                        >
                          <div className="truncate">
                            <span className="font-mono font-bold">{tv.plate}</span>{' '}
                            <span className="text-[11px] text-slate-500">({tv.routeMap})</span>
                            {tv.isMarkedBlitz && (
                              <span className="ml-1.5 text-[9px] font-black uppercase bg-red-100 text-red-700 px-1 py-0.2 rounded">
                                Sorteado 10m
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] font-black uppercase shrink-0 ml-2">
                            {tv.covered ? 'Apontado' : 'Pendente'}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* ------------------------------------------------------------- */}
      {/* 5. GRÁFICOS DETALHADOS & VISÃO ANUAL DE 12 MESES */}
      {/* ------------------------------------------------------------- */}
      <LigaChartsSection
        roleMode={gestorRoleTab}
        selectedMonth={selectedMonth}
        selectedMonthLabel={formatMonthLabel(selectedMonth)}
        selectedYear={selectedYear}
        selectedDateStr={selectedDateStr}
        onSelectDate={(d) => setSelectedDateStr(d)}
        onSelectMonth={handleSelectMonth}
        monthlyHistoryChronological={monthlyHistoryChronological as any}
        annualMonths={annualMonths}
        viewScope={viewScope}
        onChangeViewScope={setViewScope}
      />

      {/* ------------------------------------------------------------- */}
      {/* 6. GUIA DE TODOS OS 12 MESES & RESUMO MENSAL */}
      {/* ------------------------------------------------------------- */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm md:text-base font-black uppercase tracking-wider text-slate-900 flex items-center space-x-2">
                <Calendar className="h-4 w-4 text-blue-600" />
                <span>Guia de Todos os Meses ({selectedYear}) & Histórico Diário</span>
              </h2>
              <p className="text-xs text-slate-500">
                {isGestorOrAdmin
                  ? `Histórico mensal e diário completo de ${activeSubjectUser.name}`
                  : 'Visualização completa de todos os 12 meses do ano'}
              </p>
            </div>

            {/* Year Selector */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-extrabold uppercase text-slate-500">Ano:</span>
              <div className="flex bg-slate-100 rounded-lg p-0.5 border border-slate-200">
                {availableYears.map(yr => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => handleSelectYear(yr)}
                    className={`px-3 py-1 text-xs font-extrabold rounded-md transition cursor-pointer tabular-nums ${
                      selectedYear === yr
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {yr}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* All 12 Months Grid (Jan..Dez) */}
          <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-1.5">
            {annualMonths.map(m => {
              const isSelected = selectedMonth === m.monthKey;
              return (
                <button
                  key={m.monthKey}
                  type="button"
                  disabled={m.isFutureMonth}
                  onClick={() => handleSelectMonth(m.monthKey)}
                  className={`px-2 py-2 rounded-xl border text-center transition tabular-nums ${
                    m.isFutureMonth
                      ? 'bg-slate-50 border-slate-100 text-slate-300 cursor-not-allowed'
                      : isSelected
                        ? 'bg-blue-600 border-blue-700 text-white shadow-sm cursor-pointer'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:border-slate-300 cursor-pointer'
                  }`}
                >
                  <div className="text-xs font-black">{m.shortLabel}</div>
                  <div
                    className={`text-[10px] font-bold mt-0.5 ${
                      m.isFutureMonth
                        ? 'text-slate-300'
                        : isSelected
                          ? 'text-blue-100'
                          : m.operationalDays > 0
                            ? 'text-emerald-700'
                            : 'text-slate-400'
                    }`}
                  >
                    {m.isFutureMonth
                      ? 'Futuro'
                      : m.operationalDays > 0
                        ? `${Math.round(m.adherenceRate)}%`
                        : '0d'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Monthly Performance KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div className="text-xxs uppercase font-extrabold text-slate-400">Pontos Acumulados</div>
            <div className="text-lg md:text-2xl font-black text-blue-600 mt-0.5">
              {monthlySummary.accumulatedPoints}{' '}
              <span className="text-xs text-slate-400">/ {monthlySummary.maxPossiblePoints}</span>
            </div>
            <div className="text-xxs font-bold text-slate-500 mt-0.5">Mês de {formatMonthLabel(selectedMonth)}</div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div className="text-xxs uppercase font-extrabold text-slate-400">Dias com Meta 100%</div>
            <div className="text-lg md:text-2xl font-black text-emerald-600 mt-0.5">
              {monthlySummary.daysWithFullGoal} <span className="text-xs text-slate-400">dias</span>
            </div>
            <div className="text-xxs font-bold text-slate-500 mt-0.5">5 de 5 Pontos Batidos</div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div className="text-xxs uppercase font-extrabold text-slate-400">Índice de Aderência</div>
            <div className="text-lg md:text-2xl font-black text-indigo-600 mt-0.5">
              {monthlySummary.adherenceRate}%
            </div>
            <div className="text-xxs font-bold text-slate-500 mt-0.5">Aproveitamento DPO</div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div className="text-xxs uppercase font-extrabold text-slate-400">Dias Operacionais</div>
            <div className="text-lg md:text-2xl font-black text-slate-800 mt-0.5">
              {monthlySummary.totalDaysAssessed} <span className="text-xs text-slate-400">dias</span>
            </div>
            <div className="text-xxs font-bold text-slate-500 mt-0.5">Com Atividade Registrada</div>
          </div>
        </div>

        {/* Historical Days Table (3 Metas, sem 5S — click row to inspect day above) */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[11px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-3">Data</th>
                <th className="py-3 px-3">
                  {isEmpilhadorRole ? 'Meta 1: EFD Não-Pernoite (≤ 22h)' : 'Meta 1: Tempo Médio (≤ 15 min)'}
                </th>
                <th className="py-3 px-3">
                  {isEmpilhadorRole ? 'Meta 2: Quebra Mov.' : 'Meta 2: Acuracidade (≥ 95%)'}
                </th>
                {isEmpilhadorRole && (
                  <th className="py-3 px-3">Meta 3: 5S Empilhadeira</th>
                )}
                <th className="py-3 px-3">
                  {isEmpilhadorRole ? 'Meta 4: Relato Anomalia' : 'Meta 3: Aderência à Blitz'}
                </th>
                <th className="py-3 px-3 text-center">Pontos do Dia</th>
                <th className="py-3 px-3 text-center">Status DPO</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white font-medium tabular-nums">
              {monthlyHistory.map(day => {
                const isDayToday = day.date === todayStr;
                const isDaySelected = day.date === selectedDateStr;
                return (
                  <tr
                    key={day.date}
                    onClick={() => setSelectedDateStr(day.date)}
                    className={`cursor-pointer transition ${
                      isDaySelected
                        ? 'bg-blue-50/70 font-bold'
                        : isDayToday
                          ? 'bg-amber-50/40 font-bold hover:bg-amber-50/70'
                          : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="font-extrabold text-slate-900">
                        {new Date(day.date + 'T12:00:00').toLocaleDateString('pt-BR')}
                        {isDayToday && (
                          <span className="ml-1.5 text-[9px] bg-amber-500 text-slate-950 px-1.5 py-0.2 rounded font-black uppercase">
                            Hoje
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Meta 1 */}
                    <td className="py-2.5 px-3">
                      {isEmpilhadorRole ? (
                        <div className="flex items-center space-x-1">
                          {(day as any).efdPassed ? (
                            <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[11px] font-extrabold flex items-center space-x-0.5">
                              <Check className="h-3 w-3" />
                              <span>2 pts (Pontual)</span>
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">0 pts</span>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center space-x-1">
                          {(day as any).avgTimePassed ? (
                            <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[11px] font-extrabold flex items-center space-x-0.5">
                              <Check className="h-3 w-3" />
                              <span>2 pts ({(day as any).avgDurationMinutes}m)</span>
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">
                              0 pts ({(day as any).avgDurationMinutes > 0 ? `${(day as any).avgDurationMinutes}m` : '—'})
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Meta 2 */}
                    <td className="py-2.5 px-3">
                      {isEmpilhadorRole ? (
                        <div>
                          {(day as any).zeroBreaksPassed ? (
                            <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[11px] font-extrabold inline-flex items-center space-x-0.5">
                              <Check className="h-3 w-3" />
                              <span>1 pt (Pontuou)</span>
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">
                              {(day as any).zeroBreaksStatus === 'nao_pontuou' ? '0 pts (Não pontuou)' : '0 pts'}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div>
                          {(day as any).accuracyPassed ? (
                            <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[11px] font-extrabold flex items-center space-x-0.5">
                              <Check className="h-3 w-3" />
                              <span>2 pts ({(day as any).accuracyRate}%)</span>
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">
                              0 pts ({(day as any).submittedAuditsCount > 0 ? `${(day as any).accuracyRate}%` : '—'})
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Meta 3 Empilhador: 5S Empilhadeira */}
                    {isEmpilhadorRole && (
                      <td className="py-2.5 px-3">
                        {(day as any).fiveSPassed ? (
                          <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[11px] font-extrabold inline-flex items-center space-x-0.5">
                            <Check className="h-3 w-3" />
                            <span>1 pt (Pontuou)</span>
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[11px]">
                            {(day as any).fiveSStatus === 'nao_pontuou' ? '0 pts (Não pontuou)' : '0 pts'}
                          </span>
                        )}
                      </td>
                    )}

                    {/* Meta 3 Conferente / Meta 4 Empilhador */}
                    <td className="py-2.5 px-3">
                      {isEmpilhadorRole ? (
                        <div>
                          {(day as any).safetyPassed ? (
                            <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[11px] font-extrabold inline-flex items-center space-x-0.5">
                              <Check className="h-3 w-3" />
                              <span>1 pt (Pontuou)</span>
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">
                              {(day as any).anomaliaStatus === 'nao_pontuou' ? '0 pts (Não pontuou)' : '0 pts'}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div>
                          {(day as any).blitzPassed ? (
                            <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[11px] font-extrabold inline-flex items-center space-x-0.5">
                              <Check className="h-3 w-3 shrink-0" />
                              <span>
                                1 pt ({(day as any).refugoVehiclesCount || 2} veíc.)
                              </span>
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">
                              0 pts{day.hasOperationalActivity ? ` (${(day as any).refugoVehiclesCount || 0}/${(day as any).requiredRefugoVehiclesCount || 2})` : ''}
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Points Total */}
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`font-black text-xs px-2.5 py-1 rounded-full ${
                          day.allGoalsMet
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : day.totalPoints >= 3
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {day.totalPoints} / 5
                      </span>
                    </td>

                    {/* Status */}
                    <td className="py-2.5 px-3 text-center">
                      {day.allGoalsMet ? (
                        <span className="text-[10px] font-black uppercase text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                          Meta Batida
                        </span>
                      ) : day.totalPoints > 0 ? (
                        <span className="text-[10px] font-bold uppercase text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                          Parcial
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400 uppercase">Sem Atividade</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 5. LEADERBOARD / RANKING GERAL */}
      {/* ------------------------------------------------------------- */}
      {(isGestorOrAdmin || currentUser.role === 'empilhador') && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm md:text-base font-black uppercase tracking-wider text-slate-900 flex items-center space-x-2">
                <Trophy className="h-4 w-4 text-amber-500" />
                <span>
                  {isGestorOrAdmin
                    ? `Ranking Geral da Liga Operacional DPO (${formatMonthLabel(selectedMonth)})`
                    : `Ranking de Operadores de Empilhadeira • Liga DPO (${formatMonthLabel(selectedMonth)})`}
                </span>
              </h2>
              <p className="text-xs text-slate-500">
                {isGestorOrAdmin
                  ? isEmpilhadorRole
                    ? 'Classificação dos operadores por pontuação acumulada nas 4 metas DPO.'
                    : 'Classificação dos colaboradores por pontuação acumulada nas 3 metas DPO (sem 5S).'
                  : 'Acompanhe a sua colocação e pontuação no ranking geral dos empilhadores.'}
              </p>
            </div>

            {isGestorOrAdmin && (
              <div className="flex items-center space-x-2">
                <div className="flex bg-slate-100 rounded-lg p-0.5 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setGestorRoleTab('conferente')}
                    className={`px-3 py-1 text-xs font-bold rounded-md transition cursor-pointer ${
                      gestorRoleTab === 'conferente' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Conferentes
                  </button>
                  <button
                    type="button"
                    onClick={() => setGestorRoleTab('empilhador')}
                    className={`px-3 py-1 text-xs font-bold rounded-md transition cursor-pointer ${
                      gestorRoleTab === 'empilhador' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Empilhadores
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[11px] border-b border-slate-200">
                <tr>
                  <th className="py-3 px-3 text-center w-12">Pos</th>
                  <th className="py-3 px-3">Colaborador</th>
                  <th className="py-3 px-3">Função / Login</th>
                  <th className="py-3 px-3 text-center">Dias 100%</th>
                  {gestorRoleTab === 'conferente' && (
                    <>
                      <th className="py-3 px-3 text-center">Tempo Médio</th>
                      <th className="py-3 px-3 text-center">Acuracidade 1ª</th>
                    </>
                  )}
                  <th className="py-3 px-3 text-center">Pontos no Mês</th>
                  <th className="py-3 px-3 text-center">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white font-medium">
                {gestorLeaderboard.map((item, index) => {
                  const isMe = item.user.id === currentUser.id;
                  const isSelected = isGestorOrAdmin && item.user.id === activeSubjectUser.id;

                  return (
                    <tr
                      key={item.user.id}
                      className={`transition ${
                        isMe
                          ? 'bg-emerald-50/70 font-bold'
                          : isSelected
                            ? 'bg-blue-50/50 font-bold'
                            : 'hover:bg-slate-50'
                      } ${isGestorOrAdmin ? 'cursor-pointer' : ''}`}
                      onClick={() => {
                        if (isGestorOrAdmin) {
                          setSelectedCollaboratorId(item.user.id);
                        }
                      }}
                    >
                      <td className="py-3 px-3 text-center font-black">
                        {index === 0 ? (
                          <span className="text-amber-500 font-black text-sm">🥇 1º</span>
                        ) : index === 1 ? (
                          <span className="text-slate-400 font-black text-sm">🥈 2º</span>
                        ) : index === 2 ? (
                          <span className="text-amber-700 font-black text-sm">🥉 3º</span>
                        ) : (
                          <span className="text-slate-500 font-bold">{index + 1}º</span>
                        )}
                      </td>

                      <td className="py-3 px-3 font-extrabold text-slate-900">
                        {item.user.name}
                        {isMe && (
                          <span className="ml-1.5 text-[9px] bg-emerald-600 text-white px-1.5 py-0.5 rounded uppercase font-black">
                            Você
                          </span>
                        )}
                        {isSelected && !isMe && (
                          <span className="ml-1.5 text-[9px] bg-blue-600 text-white px-1.5 py-0.5 rounded uppercase">
                            Selecionado
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-slate-500 font-mono text-xs">{item.user.username}</td>

                      <td className="py-3 px-3 text-center font-bold text-emerald-600">{item.fullDays} dias</td>

                      {gestorRoleTab === 'conferente' && (
                        <>
                          <td className="py-3 px-3 text-center font-bold text-slate-700">
                            {item.avgTime !== null ? `${item.avgTime} min` : '—'}
                          </td>
                          <td className="py-3 px-3 text-center font-bold text-slate-700">
                            {item.avgAccuracy !== null ? `${item.avgAccuracy}%` : '—'}
                          </td>
                        </>
                      )}

                      <td className="py-3 px-3 text-center">
                        <span className="bg-amber-100 text-amber-900 border border-amber-200 font-black px-2.5 py-1 rounded-full text-xs">
                          {item.accumulatedPoints} Pts
                        </span>
                      </td>

                      <td className="py-3 px-3 text-center">
                        {isGestorOrAdmin ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedCollaboratorId(item.user.id);
                            }}
                            className="text-blue-600 hover:text-blue-800 text-xs font-bold underline cursor-pointer"
                          >
                            Ver Histórico
                          </button>
                        ) : isMe ? (
                          <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded border border-emerald-200">
                            Seu Perfil
                          </span>
                        ) : (
                          <span className="text-slate-400 text-xs font-bold">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* WEBCAM LIVE STREAM MODAL (RELATO DE SEGURANÇA) */}
      {/* ------------------------------------------------------------- */}
      {showWebcamModal && (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-xs z-[99999] flex items-center justify-center p-3 sm:p-4 overflow-hidden animate-fade-in">
          <div className="bg-slate-950 p-4 sm:p-6 rounded-2xl border border-slate-800 max-w-md w-full space-y-3.5 sm:space-y-4 flex flex-col items-center shadow-2xl relative max-h-[94dvh] overflow-y-auto">
            <div className="flex items-center justify-between w-full pb-2 border-b border-slate-800">
              <div className="flex items-center space-x-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-xs font-bold text-slate-200 uppercase tracking-wider font-sans">
                  {isWebcamSimulated ? 'Simulador Digital DPO Ambev' : 'Câmera Web Ativa'}
                </span>
              </div>
              <span className="text-[10px] bg-sky-500/20 text-sky-300 px-2 py-0.5 rounded border border-sky-500/30 uppercase font-black font-mono">
                Relato de Segurança
              </span>
            </div>

            {isWebcamSimulated ? (
              <div className="w-full aspect-video bg-slate-900 rounded-xl flex flex-col items-center justify-center border border-slate-800 relative overflow-hidden group p-4 text-center">
                <Sparkles className="h-8 w-8 text-amber-400 animate-bounce mb-2" />
                <span className="text-xs font-bold text-white uppercase tracking-tight">Registro Fotográfico Ambev DPO</span>
                <span className="text-[11px] text-slate-400 mt-1">
                  {activeSubjectUser.name} • Operador de Empilhadeira
                </span>
              </div>
            ) : (
              <div className="w-full relative rounded-xl overflow-hidden border border-slate-800 aspect-video bg-slate-900 flex items-center justify-center">
                <video ref={webcamVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                <div className="absolute top-2 left-2 bg-black/60 backdrop-blur-xs text-white text-[9px] font-mono font-bold px-2 py-0.5 rounded flex items-center space-x-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                  <span>AO VIVO</span>
                </div>
              </div>
            )}

            {webcamError && (
              <p className="text-xxs font-semibold text-red-400 bg-red-500/10 p-2.5 rounded-lg w-full text-center border border-red-500/20">
                {webcamError}
              </p>
            )}

            <div className="flex space-x-2.5 w-full">
              <button
                type="button"
                onClick={handleCaptureSnapshot}
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black py-2.5 px-4 rounded-xl transition flex items-center justify-center space-x-1.5 cursor-pointer shadow-md active:scale-95"
              >
                <Camera className="h-4 w-4 text-amber-300" />
                <span>Capturar Foto</span>
              </button>
              <button
                type="button"
                onClick={stopWebcamStream}
                className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs py-2.5 px-4 rounded-xl cursor-pointer transition border border-slate-700 font-bold active:scale-95"
              >
                Cancelar
              </button>
            </div>

            <div className="flex items-center justify-between w-full pt-2 border-t border-slate-900 text-xxs">
              <button
                type="button"
                onClick={switchCameraFacing}
                className="text-slate-400 hover:text-white flex items-center space-x-1 py-1 px-2.5 rounded bg-slate-900 hover:bg-slate-850 border border-slate-800 cursor-pointer font-bold transition"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Inverter Câmera</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isWebcamSimulated) {
                    startWebcam();
                  } else {
                    if (webcamStream) {
                      webcamStream.getTracks().forEach(track => track.stop());
                      setWebcamStream(null);
                    }
                    setIsWebcamSimulated(true);
                  }
                }}
                className="text-amber-400 hover:text-amber-300 flex items-center space-x-1 py-1 px-2.5 rounded bg-slate-900 hover:bg-slate-850 border border-slate-800 cursor-pointer font-bold transition"
              >
                <Sparkles className="h-3 w-3" />
                <span>{isWebcamSimulated ? 'Câmera Real' : 'Modo Simulador'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: RELATO DE SEGURANÇA OU ANOMALIA COM FOTO */}
      {/* ------------------------------------------------------------- */}
      {showSafetyModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center">
                  <Shield className="h-4 w-4" />
                </div>
                <h3 className="font-extrabold text-base text-slate-900">
                  Relato de Segurança ou Anomalia (Qualidade)
                </h3>
              </div>
              <button type="button" onClick={() => setShowSafetyModal(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Identificou uma condição de risco, quase-acidente ou anomalia em palete/produto? Registre com foto e descrição.
            </p>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Categoria da Ocorrência</label>
              <select
                value={safetyCategory}
                onChange={(e) => setSafetyCategory(e.target.value as any)}
                className="w-full text-xs font-bold bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="SEGURANCA">Segurança (Quase-Acidente, Risco no Pátio/Doca)</option>
                <option value="QUALIDADE">Qualidade (Palete tombado, Vasilhame irregular)</option>
                <option value="ANOMALIA">Anomalia Operacional (Equipamento, Sinalização)</option>
              </select>
            </div>

            {safetyPhoto ? (
              <div className="space-y-2">
                <div className="relative rounded-xl overflow-hidden border border-slate-300 max-h-60 flex items-center justify-center bg-slate-900">
                  <img src={safetyPhoto} alt="Prévia Ocorrência" className="max-h-60 w-auto object-contain" />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xxs font-bold text-emerald-600 flex items-center space-x-1">
                    <Check className="h-3.5 w-3.5" />
                    <span>Foto do relato registrada</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => startWebcam()}
                    className="text-xs font-bold text-sky-600 hover:text-sky-800 underline cursor-pointer"
                  >
                    Tirar outra foto com Câmera Web
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div
                  onClick={() => startWebcam()}
                  className="border-2 border-dashed border-sky-300 hover:border-sky-500 rounded-xl p-6 text-center cursor-pointer bg-sky-50/50 hover:bg-sky-50 transition group"
                >
                  <Camera className="h-10 w-10 text-sky-600 mx-auto mb-2 group-hover:scale-110 transition animate-pulse" />
                  <div className="text-sm font-extrabold text-sky-900">Abrir Câmera Web (Foto do Relato)</div>
                  <div className="text-xxs text-sky-600 mt-1">Transmissão de vídeo direta no navegador</div>
                </div>

                <div className="flex items-center justify-between text-xxs text-slate-500">
                  <span>Problemas na câmera do aparelho?</span>
                  <button
                    type="button"
                    onClick={() => safetyFileInputRef.current?.click()}
                    className="text-sky-700 hover:underline font-bold flex items-center space-x-1 cursor-pointer"
                  >
                    <ImageIcon className="h-3 w-3" />
                    <span>Selecionar da Galeria</span>
                  </button>
                  <input
                    ref={safetyFileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handlePhotoCapture}
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Descrição Detalhada do Relato <span className="text-red-500">*</span>
              </label>
              <textarea
                rows={3}
                value={safetyDesc}
                onChange={(e) => setSafetyDesc(e.target.value)}
                placeholder="Descreva o que ocorreu, local exato e medidas imediatas adotadas..."
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowSafetyModal(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveSafetyReport}
                className="px-5 py-2 text-xs font-black text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-sm transition flex items-center space-x-1 cursor-pointer active:scale-95"
              >
                <Check className="h-4 w-4" />
                <span>Salvar Relato (+1 Ponto)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: REGISTRAR BLITZ DE REFUGO */}
      {/* ------------------------------------------------------------- */}
      {showBlitzModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-lg bg-red-100 text-red-700 flex items-center justify-center">
                  <Sparkles className="h-4 w-4" />
                </div>
                <h3 className="font-extrabold text-base text-slate-900">Blitz de Refugo em Veículos Alertados</h3>
              </div>
              <button type="button" onClick={() => setShowBlitzModal(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Selecione o veículo alertado e registre ao menos 1 item refugado encontrado na inspeção para pontuar na meta da Liga.
            </p>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Veículo Alertado da Blitz <span className="text-red-500">*</span>
              </label>
              <select
                value={blitzSelectedVehicle}
                onChange={(e) => {
                  const plate = e.target.value;
                  setBlitzSelectedVehicle(plate);
                  const matched = dailyBlitzAlertVehicles.find(v => v.plate === plate);
                  if (matched) {
                    setBlitzDriverName(matched.driverName || '');
                    setBlitzHelperName(matched.helperName || '');
                  }
                }}
                className="w-full text-xs font-bold bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-500"
              >
                {dailyBlitzAlertVehicles.map(v => (
                  <option key={v.plate} value={v.plate}>
                    Placa: {v.plate} ({v.routeMap})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Motorista Responsável <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={blitzDriverName}
                  onChange={(e) => setBlitzDriverName(e.target.value)}
                  placeholder="Nome do motorista"
                  className="w-full text-xs font-bold bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Ajudante (se houver)</label>
                <input
                  type="text"
                  value={blitzHelperName}
                  onChange={(e) => setBlitzHelperName(e.target.value)}
                  placeholder="Nome do ajudante"
                  className="w-full text-xs font-bold bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Item Refugado</label>
                <select
                  value={blitzItemName}
                  onChange={(e) => setBlitzItemName(e.target.value)}
                  className="w-full text-xs font-bold bg-slate-50 border border-slate-200 rounded-lg p-2 text-slate-800"
                >
                  <option value="GARRAFA 600ML AMBEV REFUGADA">Garrafa 600ml Refugada</option>
                  <option value="GARRAFA 1L LITRÃO REFUGADA">Garrafa 1L Litrão Refugada</option>
                  <option value="GARRAFA 300ML RETORNÁVEL REFUGADA">Garrafa 300ml Refugada</option>
                  <option value="GARRAFEIRA PLÁSTICA TRINCADA">Garrafeira Trincada</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Quantidade Encontrada</label>
                <input
                  type="number"
                  min={1}
                  value={blitzItemQty}
                  onChange={(e) => setBlitzItemQty(parseInt(e.target.value, 10) || 1)}
                  className="w-full text-xs font-bold bg-slate-50 border border-slate-200 rounded-lg p-2 text-slate-800"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Motivo / Condição do Refugo</label>
              <input
                type="text"
                value={blitzItemObs}
                onChange={(e) => setBlitzItemObs(e.target.value)}
                placeholder="Ex: Bocal lascado, garrafa com fundo trincado..."
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-800"
              />
            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowBlitzModal(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveBlitzInspection}
                className="px-5 py-2 text-xs font-black text-white bg-red-600 hover:bg-red-700 rounded-lg shadow-sm transition flex items-center space-x-1 cursor-pointer"
              >
                <Check className="h-4 w-4" />
                <span>Registrar Refugo (+1 Ponto)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
