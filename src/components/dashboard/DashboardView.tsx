import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  FileSignature,
  FolderKanban,
  Megaphone,
  Send,
} from 'lucide-react';
import { api } from '../../api';
import {
  PROJECT_STATUS,
  SCHEDULE_TYPES,
  SIGN_STATUS,
  type RouteKey,
  type SiteConfig,
  isMenuOn,
} from '../../types';
import { useFeedback } from '../ui/FeedbackContext';
import { EmptyState, SectionCard } from '../ui/Primitives';

interface DashboardData {
  serverTime: string;
  weekDays: Array<{
    date: string;
    day: number;
    dow: number;
    holiday?: string;
    schedules: Array<{ ssNo: number; title: string; type: string }>;
  }>;
  attendance: {
    awDate: string;
    startTime: string;
    endTime: string;
    workedMin: number;
    isLate: boolean;
    leaveKind: string;
  };
  summary: {
    pendingSignCount: number;
    myOngoingDrafts: number;
    todaySharedSch: number;
    activeProjects: number;
  };
  recentSigns: Array<{
    docNo: number;
    docTitle: string;
    docStatus: string;
    docTypeNm: string;
    draftNm: string;
    date: string;
  }>;
  upcomingSchedules: Array<{
    ssNo: number;
    ssTitle: string;
    ssType: string;
    ssStartDate: string;
    ssStartHour: string;
    ssStartMinute: string;
    ssAllDay: string;
  }>;
  myProjects: Array<{
    prNo: number;
    prTitle: string;
    prStatus: string;
    doneCount: number;
    totalCount: number;
    endDate: string;
  }>;
  recentPosts: Array<{
    brdNo: number;
    bgNo: number;
    bgName: string;
    brdTitle: string;
    userNm: string;
    brdDate: string;
    brdNotice: string;
    brdMust: string;
    replyCount: number;
  }>;
  notices: Array<{
    brdNo: number;
    brdTitle: string;
    userNm: string;
    brdDate: string;
  }>;
}

const DOW_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

export function DashboardView({
  siteConfig,
  onNavigate,
  onOpenBoard,
  onOpenSign,
  onOpenProject,
  onOpenSchedule,
}: {
  siteConfig: SiteConfig;
  onNavigate: (r: RouteKey) => void;
  onOpenBoard: (brdNo: number) => void;
  onOpenSign: (docNo: number) => void;
  onOpenProject: (prNo: number) => void;
  onOpenSchedule?: (ssNo: number) => void;
}) {
  const { notify, confirm } = useFeedback();
  const [data, setData] = useState<DashboardData | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const [clockText, setClockText] = useState('');

  const load = (offset = weekOffset) => {
    api<DashboardData>(`/api/dashboard?weekOffset=${offset}`)
      .then((res) => {
        setData(res);
        setClockText(res.serverTime.slice(11, 19));
      })
      .catch(() => {});
  };

  useEffect(() => {
    load(weekOffset);
  }, [weekOffset]);

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      setClockText(now.toTimeString().slice(0, 8));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleClock = async (type: 'start' | 'end') => {
    if (type === 'end' && data?.attendance.endTime) {
      const ok = await confirm('이미 퇴근 기록이 있습니다. 현재 시각으로 갱신하시겠습니까?');
      if (!ok) return;
    }
    try {
      await api('/api/attend/clock', { body: { type } });
      notify(type === 'start' ? '출근 기록이 등록되었습니다.' : '퇴근 기록이 등록되었습니다.', 'success');
      load();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  if (!data) {
    return (
      <div className="space-y-4">
        <div className="h-9 w-48 gw-soft rounded animate-pulse" />
        <div className="grid grid-cols-7 gap-2">
          {[1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div key={i} className="h-44 gw-soft border rounded-[4px] animate-pulse" />
          ))}
        </div>
        <div className="h-14 gw-soft border rounded-[4px] animate-pulse" />
      </div>
    );
  }

  // Compute exact week-of-month label (e.g. "12월 5째주")
  const firstDay = data.weekDays[0]?.date || '';
  const firstDayDate = new Date(`${firstDay}T00:00:00`);
  const monthNum = firstDayDate.getMonth() + 1;
  const monthStartDow = new Date(firstDayDate.getFullYear(), firstDayDate.getMonth(), 1).getDay();
  const displayWeek = Number.isNaN(monthNum) ? 1 : Math.ceil((firstDayDate.getDate() + monthStartDow) / 7);

  const formatDayHeader = (dateStr: string, dow: number) => {
    const m = Number(dateStr.slice(5, 7));
    const d = Number(dateStr.slice(8, 10));
    return `${m}월 ${d}일 (${DOW_LABELS[dow]})`;
  };

  const a = data.attendance;

  return (
    <div className="space-y-5">
      {/* Row 1: Weekly Calendar Heading */}
      {isMenuOn(siteConfig, 'schedule') && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setWeekOffset((v) => v - 1)}
              className="p-1 gw-text-primary hover:opacity-70"
              aria-label="이전 주"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <h1 className="text-[26px] font-normal tracking-tight text-[var(--gw-text)] leading-none tabular-nums">
              {monthNum}월 {displayWeek}째주
            </h1>
            <button
              type="button"
              onClick={() => setWeekOffset((v) => v + 1)}
              className="p-1 gw-text-primary hover:opacity-70"
              aria-label="다음 주"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
            {weekOffset !== 0 && (
              <button
                type="button"
                onClick={() => setWeekOffset(0)}
                className="ml-2 px-2 py-0.5 text-xs border rounded-[3px] gw-surface gw-text-primary hover:bg-[var(--gw-soft)]"
              >
                오늘
              </button>
            )}
          </div>

          {/* Row 2: 7-Column Weekly Calendar Grid */}
          <div className="overflow-x-auto pb-1">
            <div className="grid grid-cols-7 gap-1.5 min-w-[760px]">
              {data.weekDays.map((wd) => {
                const isToday = wd.date === a.awDate;
                return (
                  <div
                    key={wd.date}
                    className={`rounded-[4px] overflow-hidden gw-surface flex flex-col min-h-[175px] border ${
                      isToday ? 'border-[#e74c3c]' : 'border-[var(--gw-line)]'
                    }`}
                  >
                    <div
                      className={`px-2 py-1.5 text-center text-[12px] font-medium border-b ${
                        isToday
                          ? 'bg-[#e74c3c] text-white border-[#e74c3c]'
                          : 'gw-soft text-[var(--gw-text)] border-[var(--gw-line)]'
                      }`}
                    >
                      {formatDayHeader(wd.date, wd.dow)}
                    </div>
                    <div className="p-2.5 flex-1 space-y-1 text-[12.5px]">
                      {wd.holiday && (
                        <div className="text-[#e74c3c] font-normal leading-snug">
                          {wd.holiday}
                        </div>
                      )}
                      {wd.schedules.map((s) => (
                        <button
                          key={s.ssNo}
                          type="button"
                          onClick={() => (onOpenSchedule ? onOpenSchedule(s.ssNo) : onNavigate('scheduleList'))}
                          className="block w-full text-left gw-text-primary hover:underline truncate leading-snug"
                          title={s.title}
                        >
                          {s.title}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Row 3: Compact Full-Width Attendance Bar */}
      {isMenuOn(siteConfig, 'attend') && (
        <div className="gw-surface border rounded-[4px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-[13px]">
            <span className="text-[19px] font-bold tracking-tight tabular-nums text-[var(--gw-text)]">
              {clockText || '--:--:--'}
            </span>
            <span className="text-[var(--gw-muted)] tabular-nums">
              출근 <span className="text-[var(--gw-text)]">{a.startTime ? a.startTime.slice(11, 16) : '--:--'}</span>
            </span>
            <span className="text-[var(--gw-muted)] tabular-nums">
              퇴근 <span className="text-[var(--gw-text)]">{a.endTime ? a.endTime.slice(11, 16) : '--:--'}</span>
            </span>
            {a.leaveKind && <span className="text-xs text-[#c2185b] font-medium">{a.leaveKind}</span>}
            {a.isLate && <span className="text-xs text-[#d9534f] font-medium">지각</span>}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={Boolean(a.startTime)}
              onClick={() => handleClock('start')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[3px] text-[12.5px] font-medium gw-btn-primary disabled:opacity-45"
            >
              <Check className="w-3.5 h-3.5" /> 출근
            </button>
            <button
              type="button"
              onClick={() => handleClock('end')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[3px] text-[12.5px] font-medium border border-[var(--gw-primary)] gw-text-primary gw-surface hover:bg-[var(--gw-soft)]"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" /> 퇴근
            </button>
            <button
              type="button"
              onClick={() => onNavigate('attendList')}
              className="px-3 py-1.5 rounded-[3px] text-[12.5px] font-medium border border-[var(--gw-line)] text-[var(--gw-text)] gw-surface hover:bg-[var(--gw-soft)]"
            >
              내 근태
            </button>
          </div>
        </div>
      )}

      {/* Row 4: 4 Centered KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: '내 결재 대기', value: data.summary.pendingSignCount, route: 'signApprovalList' as RouteKey },
          { label: '진행 중인 내 기안', value: data.summary.myOngoingDrafts, route: 'signDraftList' as RouteKey },
          { label: '오늘 공유 일정', value: data.summary.todaySharedSch, route: 'scheduleList' as RouteKey },
          { label: '진행 중 프로젝트', value: data.summary.activeProjects, route: 'projectList' as RouteKey },
        ].map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => onNavigate(kpi.route)}
            className="gw-surface border rounded-[4px] py-4 px-3 text-center hover:border-[var(--gw-primary)] transition-colors"
          >
            <div className="text-[12.5px] text-[var(--gw-muted)]">{kpi.label}</div>
            <div className="text-[22px] font-bold tabular-nums text-[var(--gw-text)] mt-1 leading-tight">
              {kpi.value}
            </div>
          </button>
        ))}
      </div>

      {/* Row 5: Middle 3-Column Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {isMenuOn(siteConfig, 'sign') && (
          <SectionCard
            className="lg:col-span-4"
            title="최근 전자결재"
            icon={<FileSignature className="w-3.5 h-3.5 text-[var(--gw-text)]" />}
            noPadding
          >
            {data.recentSigns.length === 0 ? (
              <EmptyState text="결재 문서가 없습니다." />
            ) : (
              <div className="px-3.5 py-1 overflow-x-auto">
                <table className="w-full text-[13px] border-collapse">
                  <tbody className="divide-y divide-[var(--gw-row-line)]">
                    {data.recentSigns.slice(0, 6).map((d) => (
                      <tr key={d.docNo}>
                        <td className="py-2 pr-2 min-w-0 max-w-[180px]">
                          <button
                            type="button"
                            onClick={() => onOpenSign(d.docNo)}
                            className="gw-text-primary hover:underline truncate block w-full text-left"
                            title={d.docTitle}
                          >
                            {d.docTitle}
                          </button>
                        </td>
                        <td className="py-2 px-2 text-center whitespace-nowrap text-[var(--gw-text)] text-[12.5px]">
                          {d.draftNm}
                        </td>
                        <td className="py-2 pl-2 text-center whitespace-nowrap text-[var(--gw-text)] text-[12.5px]">
                          {SIGN_STATUS[d.docStatus]?.label || d.docStatus}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        )}

        {isMenuOn(siteConfig, 'schedule') && (
          <SectionCard
            className="lg:col-span-4"
            title="다가오는 일정"
            icon={<Calendar className="w-3.5 h-3.5 text-[var(--gw-text)]" />}
            noPadding
          >
            {data.upcomingSchedules.length === 0 ? (
              <EmptyState text="예정된 일정이 없습니다." />
            ) : (
              <div className="px-3.5 py-1 overflow-x-auto">
                <table className="w-full text-[13px] border-collapse">
                  <tbody className="divide-y divide-[var(--gw-row-line)]">
                    {data.upcomingSchedules.slice(0, 5).map((s) => (
                      <tr key={s.ssNo}>
                        <td className="py-2 pr-2 min-w-0 max-w-[180px]">
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="text-[var(--gw-muted)] text-[12px] shrink-0">
                              [{SCHEDULE_TYPES[s.ssType]?.label || '일정'}]
                            </span>
                            <button
                              type="button"
                              onClick={() => (onOpenSchedule ? onOpenSchedule(s.ssNo) : onNavigate('scheduleList'))}
                              className="gw-text-primary hover:underline truncate text-left"
                              title={s.ssTitle}
                            >
                              {s.ssTitle}
                            </button>
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right whitespace-nowrap text-[12.5px] tabular-nums text-[var(--gw-text)]">
                          {s.ssStartDate}
                        </td>
                        <td className="py-2 pl-2 text-right whitespace-nowrap text-[12.5px] tabular-nums text-[var(--gw-text)]">
                          {s.ssAllDay === 'Y' ? '종일' : `${s.ssStartHour}:${s.ssStartMinute}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        )}

        {isMenuOn(siteConfig, 'project') && (
          <SectionCard
            className="lg:col-span-4"
            title="참여 프로젝트"
            icon={<FolderKanban className="w-3.5 h-3.5 text-[var(--gw-text)]" />}
            noPadding
          >
            {data.myProjects.length === 0 ? (
              <EmptyState text="참여 중인 프로젝트가 없습니다." />
            ) : (
              <div className="px-3.5 py-1 overflow-x-auto">
                <table className="w-full text-[13px] border-collapse">
                  <tbody className="divide-y divide-[var(--gw-row-line)]">
                    {data.myProjects.slice(0, 6).map((p) => (
                      <tr key={p.prNo}>
                        <td className="py-2 pr-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => onOpenProject(p.prNo)}
                            className="gw-text-primary hover:underline truncate block max-w-[160px] text-left"
                            title={p.prTitle}
                          >
                            {p.prTitle}
                          </button>
                        </td>
                        <td className="py-2 px-2 text-center whitespace-nowrap text-[12.5px] tabular-nums text-[var(--gw-text)]">
                          {p.doneCount} / {p.totalCount}
                        </td>
                        <td className="py-2 pl-2 text-right whitespace-nowrap">
                          <span
                            className="inline-block px-2 py-0.5 rounded-[3px] text-[11px] font-medium text-white"
                            style={{ backgroundColor: PROJECT_STATUS[p.prStatus]?.color || 'var(--gw-primary)' }}
                          >
                            {PROJECT_STATUS[p.prStatus]?.label || ''}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        )}
      </div>

      {/* Row 6: Bottom 2-Column Panels (Recent News + 공지사항) */}
      {isMenuOn(siteConfig, 'board') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <SectionCard
            className="lg:col-span-9"
            title="Recent News"
            icon={<Send className="w-3.5 h-3.5 text-[var(--gw-text)]" />}
            actions={
              <button
                type="button"
                onClick={() => onNavigate('boardList')}
                className="text-[12.5px] gw-text-primary hover:underline"
              >
                more
              </button>
            }
            noPadding
          >
            <div className="px-3.5 py-2 overflow-x-auto">
              <table className="w-full text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-[var(--gw-line)] text-[12.5px] text-[var(--gw-text)]">
                    <th className="py-2 px-2 text-center font-medium">제목</th>
                    <th className="py-2 px-2 text-center font-medium w-24">등록자</th>
                    <th className="py-2 px-2 text-center font-medium w-28">등록일</th>
                    <th className="py-2 px-2 text-center font-medium w-28">위치</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--gw-row-line)]">
                  {data.recentPosts.slice(0, 10).map((b) => (
                    <tr key={b.brdNo} className="hover:bg-[var(--gw-soft)]/50">
                      <td className="py-2 px-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenBoard(b.brdNo)}
                          className="gw-text-primary hover:underline truncate block max-w-[480px] text-left"
                        >
                          {b.brdTitle}
                        </button>
                      </td>
                      <td className="py-2 px-2 text-center whitespace-nowrap text-[12.5px]">{b.userNm}</td>
                      <td className="py-2 px-2 text-center whitespace-nowrap text-[12.5px] tabular-nums">{b.brdDate}</td>
                      <td className="py-2 px-2 text-center whitespace-nowrap text-[12.5px]">{b.bgName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <SectionCard
            className="lg:col-span-3"
            title="공지사항"
            icon={<Megaphone className="w-3.5 h-3.5 text-[var(--gw-text)]" />}
            noPadding
          >
            {data.notices.length === 0 ? (
              <EmptyState text="등록된 공지사항이 없습니다." />
            ) : (
              <div className="px-3.5 py-1 divide-y divide-[var(--gw-row-line)]">
                {data.notices.map((n) => (
                  <button
                    key={n.brdNo}
                    type="button"
                    onClick={() => onOpenBoard(n.brdNo)}
                    className="w-full py-2 text-left gw-text-primary hover:underline text-[13px] truncate block"
                    title={n.brdTitle}
                  >
                    {n.brdTitle}
                  </button>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      )}
    </div>
  );
}
