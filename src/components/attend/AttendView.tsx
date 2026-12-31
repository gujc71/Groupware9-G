import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock, Edit3, FilePlus } from 'lucide-react';
import { api } from '../../api';
import { hasPerm, type DeptItem, type PublicUser, type RouteKey } from '../../types';
import { useFeedback } from '../ui/FeedbackContext';
import { EmptyState, LayerModal, SectionCard, StatusTag } from '../ui/Primitives';

const DOW_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

function fmtMin(min: number): string {
  if (!min) return '-';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h}시간 ${String(m).padStart(2, '0')}분`;
}

function statusColor(st: string): string {
  if (st === '지각' || st === '기록 없음') return '#dc2626';
  if (st === '조퇴') return '#d97706';
  if (st.includes('연차') || st.includes('반차') || st.includes('휴가') || st === '병가' || st === '공가' || st === '경조') return '#7e57c2';
  if (st === '근무 중' || st === '퇴근') return '#16a34a';
  return '#64748b';
}

export function AttendView({
  mode,
  currentUser,
  depts,
  onNavigate,
}: {
  mode: 'attendList' | 'leaveList' | 'attendTeamList';
  currentUser: PublicUser;
  depts: DeptItem[];
  onNavigate: (r: RouteKey, payload?: Record<string, unknown>) => void;
}) {
  if (mode === 'leaveList') {
    return <LeavePanel currentUser={currentUser} onNavigate={onNavigate} />;
  }
  if (mode === 'attendTeamList') {
    return <TeamAttendPanel currentUser={currentUser} depts={depts} />;
  }
  return <MyAttendPanel />;
}

function MyAttendPanel() {
  const { notify } = useFeedback();
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [data, setData] = useState<{
    config: { start: string; end: string; breakMin: number };
    summary: { workDays: number; totalMin: number; lateCount: number; earlyCount: number; missingCount: number };
    rows: Array<{
      date: string;
      dow: number;
      holiday: string;
      isOff: boolean;
      startTime: string;
      endTime: string;
      workedMin: number;
      weekMin: number;
      statuses: string[];
      memo: string;
      editNm: string;
    }>;
  } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api<NonNullable<typeof data>>(`/api/attend/month?month=${month}`);
      setData(res);
    } catch (e) {
      notify(e instanceof Error ? e.message : '근태 정보를 불러오지 못했습니다.', 'error');
    }
  }, [month, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const shiftMonth = (delta: number) => {
    const [y, m] = month.split('-').map(Number);
    const dt = new Date(y, m - 1 + delta, 1);
    setMonth(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
  };

  const clockAction = async (type: 'start' | 'end') => {
    try {
      await api('/api/attend/clock', { body: { type } });
      notify(type === 'start' ? '출근이 기록되었습니다.' : '퇴근이 기록되었습니다.', 'success');
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : '기록 실패', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-semibold">내 근태 현황</h1>
          <p className="text-xs text-[var(--gw-muted)] mt-0.5">
            기준 근무시간 {data?.config.start || '09:00'} ~ {data?.config.end || '18:00'} (휴게 {data?.config.breakMin ?? 60}분 공제)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => clockAction('start')} className="px-3.5 py-2 rounded-[4px] text-sm font-medium gw-btn-primary">
            출근
          </button>
          <button type="button" onClick={() => clockAction('end')} className="px-3.5 py-2 rounded-[4px] text-sm font-medium border gw-surface hover:bg-[var(--gw-soft)]">
            퇴근
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard label="출근일수" value={`${data?.summary.workDays ?? 0}일`} />
        <KpiCard label="총 근무시간" value={fmtMin(data?.summary.totalMin ?? 0)} />
        <KpiCard label="지각" value={`${data?.summary.lateCount ?? 0}회`} accent={data?.summary.lateCount ? '#dc2626' : undefined} />
        <KpiCard label="조퇴" value={`${data?.summary.earlyCount ?? 0}회`} accent={data?.summary.earlyCount ? '#d97706' : undefined} />
        <KpiCard label="기록 누락" value={`${data?.summary.missingCount ?? 0}건`} accent={data?.summary.missingCount ? '#dc2626' : undefined} />
      </div>

      <SectionCard
        title={`${month.replace('-', '년 ')}월 근태 기록`}
        actions={
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => shiftMonth(-1)} className="p-1.5 border rounded-[4px] gw-soft"><ChevronLeft className="w-4 h-4" /></button>
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="px-2 py-1 text-xs border rounded-[4px] gw-surface tabular-nums"
            />
            <button type="button" onClick={() => shiftMonth(1)} className="p-1.5 border rounded-[4px] gw-soft"><ChevronRight className="w-4 h-4" /></button>
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--gw-line)] gw-soft text-[12px] text-[var(--gw-muted)] text-left">
                <th className="py-2 px-3 font-medium">날짜</th>
                <th className="py-2 px-3 font-medium">출근</th>
                <th className="py-2 px-3 font-medium">퇴근</th>
                <th className="py-2 px-3 font-medium">근무시간</th>
                <th className="py-2 px-3 font-medium">주 누적</th>
                <th className="py-2 px-3 font-medium">상태</th>
                <th className="py-2 px-3 font-medium">비고</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gw-row-line)]">
              {data?.rows.map((r) => {
                const over52 = r.weekMin > 52 * 60;
                return (
                  <tr key={r.date} className={r.isOff ? 'bg-slate-50/70 dark:bg-slate-800/30' : ''}>
                    <td className="py-2 px-3 tabular-nums whitespace-nowrap">
                      <span className={r.dow === 0 || r.holiday ? 'text-red-600 font-medium' : r.dow === 6 ? 'text-blue-600' : ''}>
                        {r.date} ({DOW_LABELS[r.dow]})
                      </span>
                      {r.holiday && <span className="ml-2 text-xs text-red-500">{r.holiday}</span>}
                    </td>
                    <td className="py-2 px-3 tabular-nums">{r.startTime ? r.startTime.slice(11, 16) : '-'}</td>
                    <td className="py-2 px-3 tabular-nums">{r.endTime ? r.endTime.slice(11, 16) : '-'}</td>
                    <td className="py-2 px-3 tabular-nums">{fmtMin(r.workedMin)}</td>
                    <td className={`py-2 px-3 tabular-nums ${over52 ? 'text-red-600 font-semibold' : 'text-[var(--gw-muted)]'}`}>
                      {r.dow === 0 || r.date.endsWith('-01') || r.weekMin > 0 ? fmtMin(r.weekMin) : '-'}
                    </td>
                    <td className="py-2 px-3">
                      <div className="flex flex-wrap gap-1">
                        {r.statuses.map((s) => <StatusTag key={s} label={s} color={statusColor(s)} />)}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-xs text-[var(--gw-muted)]">
                      {r.memo}{r.editNm ? ` (정정: ${r.editNm})` : ''}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}

function LeavePanel({
  onNavigate,
}: {
  currentUser: PublicUser;
  onNavigate: (r: RouteKey, payload?: Record<string, unknown>) => void;
}) {
  const { notify } = useFeedback();
  const [year, setYear] = useState(new Date().getFullYear());
  const [data, setData] = useState<{
    user: { userNm: string; deptNm: string; hireDate: string };
    summary: { base: number; adjust: number; used: number; remain: number };
    items: Array<{ alNo: number; alType: 'G' | 'U'; alDays: number; leaveKind?: string; startDate?: string; endDate?: string; alReason: string; insertDate: string }>;
  } | null>(null);

  useEffect(() => {
    api<NonNullable<typeof data>>(`/api/leave?year=${year}`)
      .then(setData)
      .catch((e) => notify(e instanceof Error ? e.message : '연차 정보를 불러오지 못했습니다.', 'error'));
  }, [year, notify]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-semibold">연차 · 휴가 현황</h1>
          <p className="text-xs text-[var(--gw-muted)] mt-0.5">
            입사일 {data?.user.hireDate || '미등록'} 기준 회계연도 산정
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setYear((y) => y - 1)} className="p-1.5 border rounded-[4px] gw-soft"><ChevronLeft className="w-4 h-4" /></button>
            <span className="px-2 text-sm font-semibold tabular-nums">{year}년</span>
            <button type="button" onClick={() => setYear((y) => y + 1)} className="p-1.5 border rounded-[4px] gw-soft"><ChevronRight className="w-4 h-4" /></button>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('signDraftTypeSelect', { preferredKind: 'V' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[4px] text-sm font-medium gw-btn-primary"
          >
            <FilePlus className="w-4 h-4" /> 휴가 신청
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="기본 발생" value={`${data?.summary.base ?? 0}일`} />
        <KpiCard label="관리자 조정" value={`${(data?.summary.adjust ?? 0) >= 0 ? '+' : ''}${data?.summary.adjust ?? 0}일`} />
        <KpiCard label="사용 일수" value={`${data?.summary.used ?? 0}일`} />
        <KpiCard label="잔여 연차" value={`${data?.summary.remain ?? 0}일`} accent="var(--gw-primary)" />
      </div>

      <SectionCard title="연차 발생 · 사용 내역">
        {!data || data.items.length === 0 ? (
          <EmptyState text={`${year}년 연차 내역이 없습니다.`} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] border-collapse">
              <thead>
                <tr className="border-b border-[var(--gw-line)] gw-soft text-[12px] text-[var(--gw-muted)] text-left">
                  <th className="py-2 px-3 font-medium">구분</th>
                  <th className="py-2 px-3 font-medium">기간</th>
                  <th className="py-2 px-3 font-medium">일수</th>
                  <th className="py-2 px-3 font-medium">사유</th>
                  <th className="py-2 px-3 font-medium">등록일</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--gw-row-line)]">
                {data.items.map((item) => (
                  <tr key={item.alNo}>
                    <td className="py-2.5 px-3">
                      <StatusTag
                        label={item.alType === 'G' ? '조정' : item.leaveKind || '사용'}
                        color={item.alType === 'G' ? '#16a34a' : '#7e57c2'}
                      />
                    </td>
                    <td className="py-2.5 px-3 tabular-nums">
                      {item.startDate ? (item.startDate === item.endDate ? item.startDate : `${item.startDate} ~ ${item.endDate}`) : '-'}
                    </td>
                    <td className={`py-2.5 px-3 font-semibold tabular-nums ${item.alDays > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                      {item.alDays > 0 ? `+${item.alDays}` : item.alDays}일
                    </td>
                    <td className="py-2.5 px-3">{item.alReason}</td>
                    <td className="py-2.5 px-3 text-xs text-[var(--gw-muted)] tabular-nums">{item.insertDate.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}

function TeamAttendPanel({ currentUser, depts }: { currentUser: PublicUser; depts: DeptItem[] }) {
  const { notify } = useFeedback();
  const isFullAdmin = hasPerm(currentUser, 'T');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [deptNo, setDeptNo] = useState(0);
  const [data, setData] = useState<{
    summary: { total: number; workingCount: number; leaveCount: number; lateCount: number; missingCount: number };
    rows: Array<{
      userNo: number;
      userNm: string;
      deptNm: string;
      posNm: string;
      startTime: string;
      endTime: string;
      workedMin: number;
      state: string;
      memo: string;
      canEdit: boolean;
    }>;
  } | null>(null);
  const [editing, setEditing] = useState<{ userNo: number; userNm: string; startTime: string; endTime: string; reason: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ date, deptNo: String(deptNo) });
      const res = await api<NonNullable<typeof data>>(`/api/attend/team?${qs}`);
      setData(res);
    } catch (e) {
      notify(e instanceof Error ? e.message : '부서 근태를 불러오지 못했습니다.', 'error');
    }
  }, [date, deptNo, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.reason.trim()) {
      notify('정정 사유를 입력해주세요.', 'error');
      return;
    }
    try {
      await api('/api/attend/edit', {
        body: { userNo: editing.userNo, awDate: date, startTime: editing.startTime, endTime: editing.endTime, reason: editing.reason },
      });
      notify('근태를 정정했습니다.', 'success');
      setEditing(null);
      load();
    } catch (err) {
      notify(err instanceof Error ? err.message : '정정 실패', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-semibold">부서 근태 현황</h1>
          <p className="text-xs text-[var(--gw-muted)] mt-0.5">부서원 출퇴근 현황 조회 및 근태 정정</p>
        </div>
        <div className="flex items-center gap-2">
          {isFullAdmin && (
            <select value={deptNo} onChange={(e) => setDeptNo(Number(e.target.value))} className="px-3 py-1.5 text-sm border rounded-[4px] gw-surface">
              <option value={0}>전체 부서</option>
              {depts.map((d) => <option key={d.deptNo} value={d.deptNo}>{d.deptNm}</option>)}
            </select>
          )}
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-3 py-1.5 text-sm border rounded-[4px] gw-surface tabular-nums"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard label="대상 인원" value={`${data?.summary.total ?? 0}명`} />
        <KpiCard label="출근" value={`${data?.summary.workingCount ?? 0}명`} />
        <KpiCard label="휴가" value={`${data?.summary.leaveCount ?? 0}명`} />
        <KpiCard label="지각" value={`${data?.summary.lateCount ?? 0}명`} accent={data?.summary.lateCount ? '#dc2626' : undefined} />
        <KpiCard label="기록 없음" value={`${data?.summary.missingCount ?? 0}명`} accent={data?.summary.missingCount ? '#dc2626' : undefined} />
      </div>

      <SectionCard>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--gw-line)] gw-soft text-[12px] text-[var(--gw-muted)] text-left">
                <th className="py-2 px-3 font-medium">직원</th>
                <th className="py-2 px-3 font-medium">부서 · 직위</th>
                <th className="py-2 px-3 font-medium">출근</th>
                <th className="py-2 px-3 font-medium">퇴근</th>
                <th className="py-2 px-3 font-medium">근무시간</th>
                <th className="py-2 px-3 font-medium">상태</th>
                <th className="py-2 px-3 font-medium">비고</th>
                <th className="py-2 px-3 font-medium text-right">정정</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gw-row-line)]">
              {data?.rows.map((r) => (
                <tr key={r.userNo}>
                  <td className="py-2.5 px-3 font-medium whitespace-nowrap">{r.userNm}</td>
                  <td className="py-2.5 px-3 text-[var(--gw-muted)] whitespace-nowrap">{r.deptNm} · {r.posNm}</td>
                  <td className="py-2.5 px-3 tabular-nums">{r.startTime ? r.startTime.slice(11, 16) : '-'}</td>
                  <td className="py-2.5 px-3 tabular-nums">{r.endTime ? r.endTime.slice(11, 16) : '-'}</td>
                  <td className="py-2.5 px-3 tabular-nums">{fmtMin(r.workedMin)}</td>
                  <td className="py-2.5 px-3"><StatusTag label={r.state} color={statusColor(r.state)} /></td>
                  <td className="py-2.5 px-3 text-xs text-[var(--gw-muted)]">{r.memo || '-'}</td>
                  <td className="py-2.5 px-3 text-right">
                    {r.canEdit && (
                      <button
                        type="button"
                        onClick={() => setEditing({
                          userNo: r.userNo,
                          userNm: r.userNm,
                          startTime: r.startTime ? r.startTime.slice(11, 16) : '09:00',
                          endTime: r.endTime ? r.endTime.slice(11, 16) : '18:00',
                          reason: '',
                        })}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs border rounded-[4px] gw-soft hover:opacity-85"
                      >
                        <Edit3 className="w-3 h-3" /> 정정
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {editing && (
        <LayerModal title={`근태 정정 · ${editing.userNm} (${date})`} onClose={() => setEditing(null)} maxWidth={440}>
          <form onSubmit={submitEdit} className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-[var(--gw-muted)] inline-flex items-center gap-1"><Clock className="w-3 h-3" /> 출근 시각</span>
                <input
                  type="time"
                  value={editing.startTime}
                  onChange={(e) => setEditing({ ...editing, startTime: e.target.value })}
                  className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"
                />
              </label>
              <label className="block">
                <span className="text-xs text-[var(--gw-muted)] inline-flex items-center gap-1"><Calendar className="w-3 h-3" /> 퇴근 시각</span>
                <input
                  type="time"
                  value={editing.endTime}
                  onChange={(e) => setEditing({ ...editing, endTime: e.target.value })}
                  className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"
                />
              </label>
            </div>
            <label className="block">
              <span className="text-xs text-[var(--gw-muted)]">정정 사유 *</span>
              <input
                type="text"
                required
                value={editing.reason}
                onChange={(e) => setEditing({ ...editing, reason: e.target.value })}
                placeholder="예: 외근 후 출근 태깅 누락"
                className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"
              />
            </label>
            <div className="flex justify-end gap-2 pt-3 border-t">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-1.5 rounded-[4px] border gw-soft">취소</button>
              <button type="submit" className="px-4 py-1.5 rounded-[4px] font-medium gw-btn-primary">저장</button>
            </div>
          </form>
        </LayerModal>
      )}
    </div>
  );
}

function KpiCard({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="gw-surface border rounded-[4px] p-4">
      <div className="text-xs text-[var(--gw-muted)]">{label}</div>
      <div className="text-xl font-bold mt-1 tabular-nums" style={accent ? { color: accent } : undefined}>{value}</div>
    </div>
  );
}
