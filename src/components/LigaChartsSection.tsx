import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  TrendingUp,
  Target,
  CheckCircle2,
  Clock,
  Shield,
  Calendar
} from 'lucide-react';
import {
  AnnualMonthSummary,
  ConferenteDailyMetrics,
  EmpilhadorDailyMetrics
} from '../utils/ligaAnalytics';

type DailyMetricUnion = ConferenteDailyMetrics | EmpilhadorDailyMetrics;

interface LigaChartsSectionProps {
  roleMode: 'conferente' | 'empilhador';
  selectedMonth: string;
  selectedMonthLabel: string;
  selectedYear: number;
  selectedDateStr: string;
  onSelectDate: (dateStr: string) => void;
  onSelectMonth: (monthKey: string) => void;
  monthlyHistoryChronological: DailyMetricUnion[];
  annualMonths: AnnualMonthSummary[];
  viewScope: 'mensal' | 'anual';
  onChangeViewScope: (scope: 'mensal' | 'anual') => void;
}

export default function LigaChartsSection({
  roleMode,
  selectedMonth,
  selectedMonthLabel,
  selectedYear,
  selectedDateStr,
  onSelectDate,
  onSelectMonth,
  monthlyHistoryChronological,
  annualMonths,
  viewScope,
  onChangeViewScope
}: LigaChartsSectionProps) {
  const [hoveredDay, setHoveredDay] = useState<DailyMetricUnion | null>(null);
  const [hoveredMonth, setHoveredMonth] = useState<AnnualMonthSummary | null>(null);

  const isEmpilhador = roleMode === 'empilhador';

  // Monthly pillar summary across operational days
  const pillarStats = useMemo(() => {
    const activeDays = monthlyHistoryChronological.filter(d => d.hasOperationalActivity);
    const totalActive = activeDays.length;

    let p1 = 0;
    let p2 = 0;
    let p3 = 0;
    let p4 = 0;

    activeDays.forEach(d => {
      if (d.userRole === 'empilhador') {
        if (d.efdPassed) p1++;
        if (d.zeroBreaksPassed) p2++;
        if (d.fiveSPassed) p3++;
        if (d.safetyPassed) p4++;
      } else {
        if (d.avgTimePassed) p1++;
        if (d.accuracyPassed) p2++;
        if (d.blitzPassed) p3++;
      }
    });

    const pct = (count: number) => (totalActive > 0 ? Math.round((count / totalActive) * 100) : 0);

    return {
      totalActive,
      items: isEmpilhador
        ? [
            {
              key: 'p1',
              label: 'EFD Não-Pernoite ≤ 22:00 (2 pts)',
              count: p1,
              rate: pct(p1),
              barClass: 'bg-blue-600'
            },
            {
              key: 'p2',
              label: 'Quebra por Movimentação (1 pt)',
              count: p2,
              rate: pct(p2),
              barClass: 'bg-emerald-600'
            },
            {
              key: 'p3',
              label: '5S Empilhadeira (1 pt)',
              count: p3,
              rate: pct(p3),
              barClass: 'bg-cyan-600'
            },
            {
              key: 'p4',
              label: 'Relato de Anomalia (1 pt)',
              count: p4,
              rate: pct(p4),
              barClass: 'bg-indigo-600'
            }
          ]
        : [
            {
              key: 'p1',
              label: 'Tempo Médio ≤ 15 min (2 pts)',
              count: p1,
              rate: pct(p1),
              barClass: 'bg-blue-600'
            },
            {
              key: 'p2',
              label: 'Acuracidade ≥ 95% (2 pts)',
              count: p2,
              rate: pct(p2),
              barClass: 'bg-emerald-600'
            },
            {
              key: 'p3',
              label: 'Aderência à Blitz (1 pt)',
              count: p3,
              rate: pct(p3),
              barClass: 'bg-amber-500'
            }
          ]
    };
  }, [monthlyHistoryChronological, isEmpilhador]);

  // Conferente operational days for Accuracy and Avg Time trend charts
  const conferenteTrendDays = useMemo(() => {
    if (isEmpilhador) return [];
    return monthlyHistoryChronological.filter(
      (d): d is ConferenteDailyMetrics =>
        d.userRole === 'conferente' && d.hasOperationalActivity && d.submittedAuditsCount > 0
    );
  }, [monthlyHistoryChronological, isEmpilhador]);

  // Annual summary totals
  const annualTotals = useMemo(() => {
    let totalPoints = 0;
    let totalMax = 0;
    let operationalDays = 0;
    let fullDays = 0;
    annualMonths.forEach(m => {
      totalPoints += m.accumulatedPoints;
      totalMax += m.maxPossiblePoints;
      operationalDays += m.operationalDays;
      fullDays += m.daysWithFullGoal;
    });
    const adherence = totalMax > 0 ? ((totalPoints / totalMax) * 100).toFixed(1) : '0.0';
    return { totalPoints, totalMax, operationalDays, fullDays, adherence };
  }, [annualMonths]);

  // SVG dimensions for Daily Points Chart
  const dailySvgW = 680;
  const dailySvgH = 190;
  const dailyPadL = 32;
  const dailyPadR = 14;
  const dailyPadT = 18;
  const dailyPadB = 28;
  const dailyPlotW = dailySvgW - dailyPadL - dailyPadR;
  const dailyPlotH = dailySvgH - dailyPadT - dailyPadB;

  const dayCount = Math.max(monthlyHistoryChronological.length, 1);
  const slotW = dailyPlotW / dayCount;
  const barW = Math.max(6, Math.min(18, slotW * 0.68));

  // SVG Trend polyline helper
  const buildPolyline = (
    points: { x: number; y: number }[]
  ): string => points.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <div id="liga_charts_section" className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-5">
      {/* Header + Scope Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div>
          <h2 className="text-sm md:text-base font-black uppercase tracking-wider text-slate-900 flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-blue-600" />
            <span>Gráficos & Analytics de Atingimento DPO</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {viewScope === 'mensal'
              ? `Análise diária de pontos, metas e tendência operacional em ${selectedMonthLabel} (clique em uma barra para auditar o dia)`
              : `Comparativo completo dos 12 meses de ${selectedYear} (Jan a Dez) — clique em um mês para detalhar`}
          </p>
        </div>

        <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => onChangeViewScope('mensal')}
            className={`px-3 py-1.5 text-xs font-extrabold rounded-lg transition cursor-pointer ${
              viewScope === 'mensal'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Visão Mensal ({selectedMonthLabel})
          </button>
          <button
            type="button"
            onClick={() => onChangeViewScope('anual')}
            className={`px-3 py-1.5 text-xs font-extrabold rounded-lg transition cursor-pointer ${
              viewScope === 'anual'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Visão Anual ({selectedYear} • 12 Meses)
          </button>
        </div>
      </div>

      {viewScope === 'mensal' ? (
        <div className="space-y-5">
          {/* Row 1: Daily Points Bar Chart + Monthly 3-Pillar Attainment */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Daily Bar Chart (7 cols) */}
            <div className="lg:col-span-7 border border-slate-200 rounded-xl p-4 bg-slate-50/50">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                    <TrendingUp className="h-3.5 w-3.5 text-blue-600" />
                    <span>Pontuação Diária no Mês (0 a 5 Pontos)</span>
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {hoveredDay
                      ? `${new Date(hoveredDay.date + 'T12:00:00').toLocaleDateString('pt-BR')} • ${hoveredDay.totalPoints}/5 pts (${
                          hoveredDay.hasOperationalActivity ? 'Dia Operacional' : 'Sem Atividade'
                        })`
                      : 'Passe o mouse ou clique em um dia para abrir o acompanhamento detalhado'}
                  </p>
                </div>

                <div className="flex items-center gap-3 text-[10px] font-bold text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" /> 5 pts
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" /> 3–4 pts
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-rose-500" /> 1–2 pts
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-slate-300" /> Sem ativ.
                  </span>
                </div>
              </div>

              {monthlyHistoryChronological.length === 0 ? (
                <div className="h-44 flex items-center justify-center text-xs font-semibold text-slate-400">
                  Sem datas encerradas neste mês para exibir gráfico diário.
                </div>
              ) : (
                <div className="w-full overflow-x-auto">
                  <svg
                    viewBox={`0 0 ${dailySvgW} ${dailySvgH}`}
                    className="w-full min-w-[440px] h-48 select-none"
                    role="img"
                    aria-label="Gráfico de pontuação diária na Liga DPO"
                  >
                    {/* Y-Axis gridlines (0..5) */}
                    {[0, 1, 2, 3, 4, 5].map(val => {
                      const y = dailyPadT + dailyPlotH - (val / 5) * dailyPlotH;
                      return (
                        <g key={val}>
                          <line
                            x1={dailyPadL}
                            y1={y}
                            x2={dailySvgW - dailyPadR}
                            y2={y}
                            stroke={val === 5 ? '#10b981' : '#e2e8f0'}
                            strokeWidth={val === 5 ? 1.2 : 1}
                            strokeDasharray={val === 5 ? '4 3' : undefined}
                          />
                          <text
                            x={dailyPadL - 8}
                            y={y + 3.5}
                            textAnchor="end"
                            className="fill-slate-400 text-[10px] font-bold tabular-nums"
                          >
                            {val}
                          </text>
                        </g>
                      );
                    })}

                    {/* Daily Bars */}
                    {monthlyHistoryChronological.map((day, idx) => {
                      const dayNum = day.date.slice(8, 10);
                      const cx = dailyPadL + idx * slotW + slotW / 2;
                      const x = cx - barW / 2;
                      const h = day.hasOperationalActivity
                        ? Math.max((day.totalPoints / 5) * dailyPlotH, 4)
                        : 4;
                      const y = dailyPadT + dailyPlotH - h;
                      const isSelected = day.date === selectedDateStr;

                      let fill = '#cbd5e1';
                      if (day.hasOperationalActivity) {
                        if (day.totalPoints === 5) fill = '#059669';
                        else if (day.totalPoints >= 3) fill = '#d97706';
                        else if (day.totalPoints >= 1) fill = '#e11d48';
                        else fill = '#94a3b8';
                      }

                      const showXLabel =
                        dayCount <= 16 || idx === 0 || idx === dayCount - 1 || idx % 2 === 0;

                      return (
                        <g
                          key={day.date}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredDay(day)}
                          onMouseLeave={() => setHoveredDay(null)}
                          onClick={() => onSelectDate(day.date)}
                        >
                          {isSelected && (
                            <rect
                              x={cx - slotW / 2 + 1}
                              y={dailyPadT - 4}
                              width={Math.max(slotW - 2, barW + 4)}
                              height={dailyPlotH + 8}
                              rx={4}
                              fill="#dbeafe"
                              opacity={0.75}
                            />
                          )}
                          <rect
                            x={x}
                            y={y}
                            width={barW}
                            height={h}
                            rx={3}
                            fill={fill}
                            stroke={isSelected ? '#1d4ed8' : 'none'}
                            strokeWidth={isSelected ? 1.5 : 0}
                          />
                          {showXLabel && (
                            <text
                              x={cx}
                              y={dailySvgH - 8}
                              textAnchor="middle"
                              className={`text-[9.5px] font-bold tabular-nums ${
                                isSelected ? 'fill-blue-700' : 'fill-slate-500'
                              }`}
                            >
                              {dayNum}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}
            </div>

            {/* 3-Pillar Conquest Rate (5 cols) */}
            <div className="lg:col-span-5 border border-slate-200 rounded-xl p-4 bg-white flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                    <Target className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Atingimento por Pilar no Mês</span>
                  </h3>
                  <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                    Base: {pillarStats.totalActive} dia(s) oper.
                  </span>
                </div>

                <div className="space-y-4 mt-2">
                  {pillarStats.items.map(item => (
                    <div key={item.key} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-800">{item.label}</span>
                        <span className="font-black text-slate-900 tabular-nums">
                          {item.rate}%{' '}
                          <span className="text-[11px] font-semibold text-slate-500">
                            ({item.count}/{pillarStats.totalActive})
                          </span>
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200/70">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${item.barClass}`}
                          style={{ width: `${item.rate}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>
                  {isEmpilhador ? 'Regra DPO: 4 metas (máx. 5 pts/dia)' : 'Regra DPO: 3 metas (máx. 5 pts/dia)'}
                </span>
                <span className="font-extrabold text-slate-700">
                  {isEmpilhador ? 'Inclui 5S Empilhadeira' : 'Sem 5S'}
                </span>
              </div>
            </div>
          </div>

          {/* Row 2: Role-specific detailed charts */}
          {!isEmpilhador && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Accuracy Trend Chart vs 95% */}
              <div className="border border-slate-200 rounded-xl p-4 bg-white">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Tendência de Acuracidade (%) vs Meta 95%</span>
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      First-Pass Accuracy nos dias com conferência enviada
                    </p>
                  </div>
                  <span className="text-[11px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded tabular-nums">
                    Meta ≥ 95%
                  </span>
                </div>

                {conferenteTrendDays.length === 0 ? (
                  <div className="h-36 flex items-center justify-center text-xs font-semibold text-slate-400">
                    Nenhuma conferência enviada neste mês para traçar acuracidade.
                  </div>
                ) : (
                  (() => {
                    const w = 360;
                    const h = 140;
                    const pL = 34;
                    const pR = 14;
                    const pT = 14;
                    const pB = 24;
                    const pw = w - pL - pR;
                    const ph = h - pT - pB;
                    const minVal = Math.min(80, ...conferenteTrendDays.map(d => d.accuracyRate));
                    const maxVal = 100;
                    const span = Math.max(maxVal - minVal, 10);
                    const yFor = (v: number) => pT + ph - ((v - minVal) / span) * ph;
                    const targetY = yFor(95);

                    const pts = conferenteTrendDays.map((d, idx) => ({
                      x:
                        conferenteTrendDays.length === 1
                          ? pL + pw / 2
                          : pL + (idx / (conferenteTrendDays.length - 1)) * pw,
                      y: yFor(d.accuracyRate),
                      day: d
                    }));

                    return (
                      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-36 select-none">
                        {[minVal, Math.round((minVal + 100) / 2), 95, 100].map((v, i) => {
                          const y = yFor(v);
                          return (
                            <g key={`${v}_${i}`}>
                              <line
                                x1={pL}
                                y1={y}
                                x2={w - pR}
                                y2={y}
                                stroke={v === 95 ? '#059669' : '#e2e8f0'}
                                strokeWidth={v === 95 ? 1.2 : 1}
                                strokeDasharray={v === 95 ? '4 3' : undefined}
                              />
                              <text
                                x={pL - 6}
                                y={y + 3}
                                textAnchor="end"
                                className={`text-[9px] font-bold tabular-nums ${
                                  v === 95 ? 'fill-emerald-700' : 'fill-slate-400'
                                }`}
                              >
                                {v}%
                              </text>
                            </g>
                          );
                        })}

                        <line
                          x1={pL}
                          y1={targetY}
                          x2={w - pR}
                          y2={targetY}
                          stroke="#059669"
                          strokeWidth={1.2}
                          strokeDasharray="4 3"
                        />

                        {pts.length > 1 && (
                          <polyline
                            fill="none"
                            stroke="#0284c7"
                            strokeWidth={2.2}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            points={buildPolyline(pts)}
                          />
                        )}

                        {pts.map(pt => {
                          const passed = pt.day.accuracyRate >= 95;
                          const isSel = pt.day.date === selectedDateStr;
                          return (
                            <g
                              key={pt.day.date}
                              className="cursor-pointer"
                              onClick={() => onSelectDate(pt.day.date)}
                            >
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={isSel ? 5 : 3.8}
                                fill={passed ? '#059669' : '#e11d48'}
                                stroke="#ffffff"
                                strokeWidth={1.5}
                              />
                              <text
                                x={pt.x}
                                y={h - 6}
                                textAnchor="middle"
                                className="fill-slate-500 text-[8.5px] font-bold tabular-nums"
                              >
                                {pt.day.date.slice(8, 10)}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    );
                  })()
                )}
              </div>

              {/* Average Time Trend Chart vs 15 min */}
              <div className="border border-slate-200 rounded-xl p-4 bg-white">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-blue-600" />
                      <span>Tempo Médio Diário (min) vs Meta ≤ 15m</span>
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Cronômetro médio de conferência física por veículo
                    </p>
                  </div>
                  <span className="text-[11px] font-black text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded tabular-nums">
                    Meta ≤ 15m
                  </span>
                </div>

                {conferenteTrendDays.filter(d => d.timedAuditsCount > 0 && d.avgDurationMinutes > 0).length === 0 ? (
                  <div className="h-36 flex items-center justify-center text-xs font-semibold text-slate-400">
                    Nenhuma conferência cronometrada neste mês para traçar tempo médio.
                  </div>
                ) : (
                  (() => {
                    const timedDays = conferenteTrendDays.filter(
                      d => d.timedAuditsCount > 0 && d.avgDurationMinutes > 0
                    );
                    const w = 360;
                    const h = 140;
                    const pL = 34;
                    const pR = 14;
                    const pT = 14;
                    const pB = 24;
                    const pw = w - pL - pR;
                    const ph = h - pT - pB;
                    const maxVal = Math.max(20, ...timedDays.map(d => Math.ceil(d.avgDurationMinutes + 2)));
                    const yFor = (v: number) => pT + ph - (v / maxVal) * ph;
                    const targetY = yFor(15);

                    const pts = timedDays.map((d, idx) => ({
                      x: timedDays.length === 1 ? pL + pw / 2 : pL + (idx / (timedDays.length - 1)) * pw,
                      y: yFor(d.avgDurationMinutes),
                      day: d
                    }));

                    return (
                      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-36 select-none">
                        {[0, 15, maxVal].map((v, i) => {
                          const y = yFor(v);
                          return (
                            <g key={`${v}_${i}`}>
                              <line
                                x1={pL}
                                y1={y}
                                x2={w - pR}
                                y2={y}
                                stroke={v === 15 ? '#2563eb' : '#e2e8f0'}
                                strokeWidth={v === 15 ? 1.2 : 1}
                                strokeDasharray={v === 15 ? '4 3' : undefined}
                              />
                              <text
                                x={pL - 6}
                                y={y + 3}
                                textAnchor="end"
                                className={`text-[9px] font-bold tabular-nums ${
                                  v === 15 ? 'fill-blue-700' : 'fill-slate-400'
                                }`}
                              >
                                {v}m
                              </text>
                            </g>
                          );
                        })}

                        <line
                          x1={pL}
                          y1={targetY}
                          x2={w - pR}
                          y2={targetY}
                          stroke="#2563eb"
                          strokeWidth={1.2}
                          strokeDasharray="4 3"
                        />

                        {pts.length > 1 && (
                          <polyline
                            fill="none"
                            stroke="#4f46e5"
                            strokeWidth={2.2}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            points={buildPolyline(pts)}
                          />
                        )}

                        {pts.map(pt => {
                          const passed = pt.day.avgDurationMinutes <= 15;
                          const isSel = pt.day.date === selectedDateStr;
                          return (
                            <g
                              key={pt.day.date}
                              className="cursor-pointer"
                              onClick={() => onSelectDate(pt.day.date)}
                            >
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={isSel ? 5 : 3.8}
                                fill={passed ? '#059669' : '#e11d48'}
                                stroke="#ffffff"
                                strokeWidth={1.5}
                              />
                              <text
                                x={pt.x}
                                y={h - 6}
                                textAnchor="middle"
                                className="fill-slate-500 text-[8.5px] font-bold tabular-nums"
                              >
                                {pt.day.date.slice(8, 10)}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    );
                  })()
                )}
              </div>
            </div>
          )}

          {isEmpilhador && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(() => {
                const empDays = monthlyHistoryChronological.filter(
                  (d): d is EmpilhadorDailyMetrics => d.userRole === 'empilhador'
                );
                const totalVehicles = empDays.reduce((s, d) => s + d.vehiclesCount, 0);
                const lateVehicles = empDays.reduce((s, d) => s + d.lateVehiclesCount, 0);
                const totalReports = empDays.reduce((s, d) => s + d.safetyReportsCountToday, 0);
                return (
                  <>
                    <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70">
                      <div className="text-[10px] font-extrabold uppercase text-slate-500">Veículos Descarregados no Mês</div>
                      <div className="text-xl font-black text-slate-900 mt-0.5 tabular-nums">{totalVehicles}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        {lateVehicles === 0 ? '100% dentro do prazo ≤ 22h' : `${lateVehicles} após 22:00`}
                      </div>
                    </div>
                    <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70">
                      <div className="text-[10px] font-extrabold uppercase text-slate-500">Quebra por Movimentação</div>
                      <div className="text-xl font-black text-emerald-700 mt-0.5 tabular-nums">
                        {pillarStats.items[1]?.count || 0} <span className="text-xs text-slate-500">/ {pillarStats.totalActive} dias</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">{pillarStats.items[1]?.rate || 0}% de conformidade</div>
                    </div>
                    <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70">
                      <div className="text-[10px] font-extrabold uppercase text-slate-500">5S Empilhadeira</div>
                      <div className="text-xl font-black text-cyan-700 mt-0.5 tabular-nums">
                        {pillarStats.items[2]?.count || 0} <span className="text-xs text-slate-500">/ {pillarStats.totalActive} dias</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">{pillarStats.items[2]?.rate || 0}% pontuado</div>
                    </div>
                    <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70">
                      <div className="text-[10px] font-extrabold uppercase text-slate-500 flex items-center gap-1">
                        <Shield className="h-3 w-3 text-indigo-600" />
                        <span>Relatos de Anomalia no Mês</span>
                      </div>
                      <div className="text-xl font-black text-indigo-700 mt-0.5 tabular-nums">{totalReports}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        {pillarStats.items[3]?.count || 0} dia(s) pontuado(s)
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </div>
      ) : (
        /* ANNUAL 12-MONTH VIEW */
        <div className="space-y-5">
          {/* Annual KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div className="text-[10px] font-extrabold uppercase text-slate-500">Pontos no Ano ({selectedYear})</div>
              <div className="text-lg md:text-2xl font-black text-blue-700 mt-0.5 tabular-nums">
                {annualTotals.totalPoints} <span className="text-xs text-slate-400">/ {annualTotals.totalMax}</span>
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div className="text-[10px] font-extrabold uppercase text-slate-500">Aderência Anual DPO</div>
              <div className="text-lg md:text-2xl font-black text-indigo-700 mt-0.5 tabular-nums">{annualTotals.adherence}%</div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div className="text-[10px] font-extrabold uppercase text-slate-500">Dias com Meta 100%</div>
              <div className="text-lg md:text-2xl font-black text-emerald-700 mt-0.5 tabular-nums">{annualTotals.fullDays} dias</div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div className="text-[10px] font-extrabold uppercase text-slate-500">Dias Operacionais ({selectedYear})</div>
              <div className="text-lg md:text-2xl font-black text-slate-800 mt-0.5 tabular-nums">{annualTotals.operationalDays} dias</div>
            </div>
          </div>

          {/* 12-Month Comparison Bar Chart (Jan..Dez) */}
          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-blue-600" />
                  <span>Aderência DPO Anual — Todos os 12 Meses ({selectedYear})</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  {hoveredMonth
                    ? `${hoveredMonth.label}: ${hoveredMonth.accumulatedPoints}/${hoveredMonth.maxPossiblePoints} pts (${hoveredMonth.adherenceRate}%) • ${hoveredMonth.operationalDays} dia(s) oper.`
                    : 'Clique em qualquer mês para carregar o detalhamento diário'}
                </p>
              </div>
              <span className="text-[11px] font-bold text-slate-500">Jan a Dez ({selectedYear})</span>
            </div>

            {(() => {
              const w = 720;
              const h = 210;
              const pL = 38;
              const pR = 16;
              const pT = 22;
              const pB = 30;
              const pw = w - pL - pR;
              const ph = h - pT - pB;
              const mSlot = pw / 12;
              const mBar = Math.min(34, mSlot * 0.6);

              return (
                <div className="w-full overflow-x-auto">
                  <svg viewBox={`0 0 ${w} ${h}`} className="w-full min-w-[520px] h-52 select-none">
                    {[0, 25, 50, 75, 100].map(pct => {
                      const y = pT + ph - (pct / 100) * ph;
                      return (
                        <g key={pct}>
                          <line
                            x1={pL}
                            y1={y}
                            x2={w - pR}
                            y2={y}
                            stroke={pct === 95 ? '#10b981' : '#e2e8f0'}
                            strokeWidth={1}
                          />
                          <text
                            x={pL - 6}
                            y={y + 3}
                            textAnchor="end"
                            className="fill-slate-400 text-[9.5px] font-bold tabular-nums"
                          >
                            {pct}%
                          </text>
                        </g>
                      );
                    })}

                    {annualMonths.map((m, idx) => {
                      const cx = pL + idx * mSlot + mSlot / 2;
                      const x = cx - mBar / 2;
                      const barH = m.operationalDays > 0 ? Math.max((m.adherenceRate / 100) * ph, 4) : 4;
                      const y = pT + ph - barH;
                      const isSel = m.monthKey === selectedMonth;

                      let fill = '#e2e8f0';
                      if (!m.isFutureMonth && m.operationalDays > 0) {
                        if (m.adherenceRate >= 90) fill = '#059669';
                        else if (m.adherenceRate >= 70) fill = '#2563eb';
                        else if (m.adherenceRate >= 40) fill = '#d97706';
                        else fill = '#e11d48';
                      }

                      return (
                        <g
                          key={m.monthKey}
                          className={m.isFutureMonth ? 'opacity-50' : 'cursor-pointer'}
                          onMouseEnter={() => setHoveredMonth(m)}
                          onMouseLeave={() => setHoveredMonth(null)}
                          onClick={() => {
                            if (!m.isFutureMonth) {
                              onSelectMonth(m.monthKey);
                              onChangeViewScope('mensal');
                            }
                          }}
                        >
                          {isSel && (
                            <rect
                              x={cx - mSlot / 2 + 2}
                              y={pT - 4}
                              width={mSlot - 4}
                              height={ph + 8}
                              rx={6}
                              fill="#eff6ff"
                              stroke="#93c5fd"
                              strokeWidth={1}
                            />
                          )}
                          <rect x={x} y={y} width={mBar} height={barH} rx={4} fill={fill} />
                          {m.operationalDays > 0 && (
                            <text
                              x={cx}
                              y={y - 5}
                              textAnchor="middle"
                              className="fill-slate-700 text-[9px] font-extrabold tabular-nums"
                            >
                              {Math.round(m.adherenceRate)}%
                            </text>
                          )}
                          <text
                            x={cx}
                            y={h - 9}
                            textAnchor="middle"
                            className={`text-[10px] font-bold ${
                              isSel ? 'fill-blue-700' : 'fill-slate-600'
                            }`}
                          >
                            {m.shortLabel}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              );
            })()}
          </div>

          {/* 12-Month Consolidated Summary Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[11px] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Mês</th>
                  <th className="py-2.5 px-3 text-center">Dias Oper.</th>
                  <th className="py-2.5 px-3 text-center">Dias 100%</th>
                  <th className="py-2.5 px-3 text-center">Pontos / Máx</th>
                  <th className="py-2.5 px-3 text-center">Aderência</th>
                  {!isEmpilhador ? (
                    <>
                      <th className="py-2.5 px-3 text-center">Tempo Médio</th>
                      <th className="py-2.5 px-3 text-center">Acuracidade</th>
                      <th className="py-2.5 px-3 text-center">Blitz OK</th>
                    </>
                  ) : (
                    <>
                      <th className="py-2.5 px-3 text-center">Veículos</th>
                      <th className="py-2.5 px-3 text-center">EFD OK</th>
                      <th className="py-2.5 px-3 text-center">5S Emp.</th>
                      <th className="py-2.5 px-3 text-center">Anomalias</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {annualMonths.map(m => {
                  const isSel = m.monthKey === selectedMonth;
                  return (
                    <tr
                      key={m.monthKey}
                      onClick={() => {
                        if (!m.isFutureMonth) {
                          onSelectMonth(m.monthKey);
                          onChangeViewScope('mensal');
                        }
                      }}
                      className={`transition tabular-nums ${
                        m.isFutureMonth
                          ? 'bg-slate-50/60 text-slate-400'
                          : isSel
                            ? 'bg-blue-50/70 font-bold cursor-pointer'
                            : 'hover:bg-slate-50 cursor-pointer'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-extrabold text-slate-900">
                        {m.label}
                        {m.isFutureMonth && (
                          <span className="ml-2 text-[10px] font-semibold text-slate-400">Futuro</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">{m.operationalDays}</td>
                      <td className="py-2.5 px-3 text-center font-bold text-emerald-700">{m.daysWithFullGoal}</td>
                      <td className="py-2.5 px-3 text-center font-bold">
                        {m.accumulatedPoints} / {m.maxPossiblePoints}
                      </td>
                      <td className="py-2.5 px-3 text-center font-black">
                        <span
                          className={
                            m.operationalDays === 0
                              ? 'text-slate-400'
                              : m.adherenceRate >= 90
                                ? 'text-emerald-700'
                                : m.adherenceRate >= 70
                                  ? 'text-blue-700'
                                  : 'text-amber-700'
                          }
                        >
                          {m.adherenceRate.toFixed(1)}%
                        </span>
                      </td>
                      {!isEmpilhador ? (
                        <>
                          <td className="py-2.5 px-3 text-center">
                            {m.avgDurationMinutes !== null ? `${m.avgDurationMinutes}m` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {m.avgAccuracy !== null ? `${m.avgAccuracy}%` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {m.operationalDays > 0 ? `${m.pillar3PassedDays}/${m.operationalDays}` : '—'}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="py-2.5 px-3 text-center">{m.vehiclesCount}</td>
                          <td className="py-2.5 px-3 text-center">
                            {m.operationalDays > 0 ? `${m.pillar1PassedDays}/${m.operationalDays}` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {m.operationalDays > 0 ? `${m.pillar3PassedDays}/${m.operationalDays}` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {m.operationalDays > 0 ? `${m.pillar4PassedDays ?? 0}/${m.operationalDays}` : '—'}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
