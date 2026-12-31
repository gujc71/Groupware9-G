import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Copy,
  Link2,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../../api';
import { SCHEDULE_TYPES, type DeptItem, type PublicUser } from '../../types';
import { useFeedback } from '../ui/FeedbackContext';
import { LayerModal, SectionCard, StatusTag } from '../ui/Primitives';
import { UserMultiPickerModal } from '../ui/Pickers';

interface ScheduleEvent {
  ssNo: number;
  ssTitle: string;
  ssType: string;
  ssStartDate: string;
  ssStartHour: string;
  ssStartMinute: string;
  ssEndDate: string;
  ssEndHour: string;
  ssEndMinute: string;
  ssRepeatType: '1' | '2' | '3' | '4' | '5';
  ssRepeatOption?: string;
  ssRepeatEnd?: string;
  ssContents: string;
  ssIsOpen: 'Y' | 'D' | 'N';
  ssAllDay: 'Y' | 'N';
  ssPlace?: string;
  ssAlarm?: number | null;
  userNo: number;
  userNm: string;
  deptNo: number;
  resourceNo?: number | null;
  attendees: Array<{ userNo: number; userNm: string; saStatus: '0' | '1' | '2' }>;
  occDate: string;
  occEndDate: string;
  myStatus?: string;
  canEdit?: boolean;
}

interface HolidayItem {
  shNo: number;
  shTitle: string;
  shMonth: number;
  shDate: number;
  shColor: 'RED' | 'GREEN';
  shYear?: number;
}

interface ResourceItem {
  rsNo: number;
  rsName: string;
  rsType: string;
  rsPlace: string;
  useFlag: 'Y' | 'N';
}

const DOW_LABELS = ['일', '월', '화', '수', '목', '금', '토'];
const SCOPE_LABELS: Record<string, string> = { Y: '전사 공개', D: '부서 공개', N: '개인 일정' };

function fmtDate(dt: Date): string {
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function addDaysLocal(ds: string, days: number): string {
  const dt = new Date(`${ds}T00:00:00`);
  dt.setDate(dt.getDate() + days);
  return fmtDate(dt);
}

export function ScheduleView({
  currentUser,
  users,
  depts,
  openSsNo,
  onClearOpen,
}: {
  currentUser: PublicUser;
  users: PublicUser[];
  depts: DeptItem[];
  openSsNo?: number | null;
  onClearOpen?: () => void;
}) {
  const { notify, confirm } = useFeedback();
  const [viewMode, setViewMode] = useState<'month' | 'week' | 'day'>('month');
  const [cursorDate, setCursorDate] = useState(() => fmtDate(new Date()));
  const [scope, setScope] = useState<'ALL' | 'Y' | 'D' | 'N'>('ALL');
  const [events, setEvents] = useState<ScheduleEvent[]>([]);
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [resources, setResources] = useState<ResourceItem[]>([]);

  const [reading, setReading] = useState<ScheduleEvent | null>(null);
  const [editing, setEditing] = useState<{ initial: Partial<ScheduleEvent>; oneOnly?: boolean; occDate?: string } | null>(null);
  const [showIcal, setShowIcal] = useState(false);

  const range = useMemo(() => {
    const dt = new Date(`${cursorDate}T00:00:00`);
    if (viewMode === 'day') return { from: cursorDate, to: cursorDate };
    if (viewMode === 'week') {
      const start = new Date(dt);
      start.setDate(dt.getDate() - dt.getDay());
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      return { from: fmtDate(start), to: fmtDate(end) };
    }
    const first = new Date(dt.getFullYear(), dt.getMonth(), 1);
    const start = new Date(first);
    start.setDate(first.getDate() - first.getDay());
    const end = new Date(start);
    end.setDate(start.getDate() + 41);
    return { from: fmtDate(start), to: fmtDate(end) };
  }, [cursorDate, viewMode]);

  const load = useCallback(async () => {
    try {
      const year = Number(cursorDate.slice(0, 4));
      const [evRes, holRes, rsRes] = await Promise.all([
        api<{ events: ScheduleEvent[] }>(`/api/schedules?from=${range.from}&to=${range.to}&scope=${scope}`),
        api<{ holidays: HolidayItem[] }>(`/api/holidays?year=${year}`),
        api<{ resources: ResourceItem[] }>('/api/resources'),
      ]);
      setEvents(evRes.events);
      setHolidays(holRes.holidays);
      setResources(rsRes.resources.filter((r) => r.useFlag === 'Y'));
    } catch (e) {
      notify(e instanceof Error ? e.message : '일정을 불러오지 못했습니다.', 'error');
    }
  }, [cursorDate, range, scope, notify]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (openSsNo && events.length > 0) {
      const match = events.find((e) => e.ssNo === openSsNo);
      if (match) setReading(match);
      onClearOpen?.();
    }
  }, [openSsNo, events, onClearOpen]);

  const getHoliday = (ds: string) => {
    const [, mm, dd] = ds.split('-').map(Number);
    const yy = Number(ds.slice(0, 4));
    return holidays.find((h) => h.shMonth === mm && h.shDate === dd && (!h.shYear || h.shYear === yy));
  };

  const shift = (dir: number) => {
    const dt = new Date(`${cursorDate}T00:00:00`);
    if (viewMode === 'month') dt.setMonth(dt.getMonth() + dir);
    else if (viewMode === 'week') dt.setDate(dt.getDate() + dir * 7);
    else dt.setDate(dt.getDate() + dir);
    setCursorDate(fmtDate(dt));
  };

  const eventsOn = (ds: string) =>
    events.filter((e) => ds >= e.occDate && ds <= e.occEndDate).sort((a, b) => (a.ssAllDay === 'Y' ? -1 : b.ssAllDay === 'Y' ? 1 : a.ssStartHour.localeCompare(b.ssStartHour)));

  const handleDelete = async (ev: ScheduleEvent, oneOnly = false) => {
    const msg = oneOnly
      ? `'${ev.ssTitle}'의 ${ev.occDate} 일정만 삭제하시겠습니까?`
      : `'${ev.ssTitle}' 일정을 삭제하시겠습니까?`;
    if (!(await confirm(msg))) return;
    try {
      const qs = oneOnly ? `?occDate=${ev.occDate}` : '';
      await api(`/api/schedules/${ev.ssNo}${qs}`, { method: 'DELETE' });
      notify('일정이 삭제되었습니다.', 'success');
      setReading(null);
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : '삭제 실패', 'error');
    }
  };

  const handleRsvp = async (ev: ScheduleEvent, saStatus: '1' | '2') => {
    try {
      await api(`/api/schedules/${ev.ssNo}/reply`, { body: { saStatus } });
      notify(saStatus === '1' ? '참석으로 응답했습니다.' : '거절로 응답했습니다.', 'success');
      setReading(null);
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : '응답 실패', 'error');
    }
  };

  const monthDays = useMemo(() => {
    const days: string[] = [];
    let cur = range.from;
    while (cur <= range.to && days.length < 42) {
      days.push(cur);
      cur = addDaysLocal(cur, 1);
    }
    return days;
  }, [range]);

  const today = fmtDate(new Date());
  const curMonth = cursorDate.slice(0, 7);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-semibold">일정 관리</h1>
          <p className="text-xs text-[var(--gw-muted)] mt-0.5">전사 · 부서 · 개인 일정 및 참석 응답</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowIcal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[4px] text-xs border gw-soft hover:opacity-85"
          >
            <Link2 className="w-3.5 h-3.5" /> 캘린더 구독(iCal)
          </button>
          <button
            type="button"
            onClick={() => setEditing({ initial: { ssStartDate: cursorDate, ssEndDate: cursorDate, ssStartHour: '10', ssStartMinute: '00', ssEndHour: '11', ssEndMinute: '00', ssType: '1', ssIsOpen: 'Y', ssAllDay: 'N', ssRepeatType: '1' } })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] text-sm font-medium gw-btn-primary"
          >
            <Plus className="w-4 h-4" /> 일정 등록
          </button>
        </div>
      </div>

      <SectionCard>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 mb-3 border-b">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => shift(-1)} className="p-1.5 border rounded-[4px] gw-soft"><ChevronLeft className="w-4 h-4" /></button>
            <span className="text-base font-bold tabular-nums min-w-[120px] text-center">
              {viewMode === 'month' ? cursorDate.slice(0, 7).replace('-', '년 ') + '월' : cursorDate}
            </span>
            <button type="button" onClick={() => shift(1)} className="p-1.5 border rounded-[4px] gw-soft"><ChevronRight className="w-4 h-4" /></button>
            <button type="button" onClick={() => setCursorDate(today)} className="px-2.5 py-1 text-xs border rounded-[4px] gw-soft ml-1">오늘</button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select value={scope} onChange={(e) => setScope(e.target.value as 'ALL' | 'Y' | 'D' | 'N')} className="px-2.5 py-1.5 text-xs border rounded-[4px] gw-surface">
              <option value="ALL">전체 공개범위</option>
              <option value="Y">전사 공개</option>
              <option value="D">부서 공개</option>
              <option value="N">개인 일정</option>
            </select>
            <div className="inline-flex border rounded-[4px] overflow-hidden text-xs">
              {([['month', '월'], ['week', '주'], ['day', '일']] as const).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  className={`px-3 py-1.5 font-medium ${viewMode === m ? 'gw-btn-primary' : 'gw-surface hover:bg-[var(--gw-soft)]'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--gw-muted)] mb-3">
          {Object.entries(SCHEDULE_TYPES).map(([k, v]) => (
            <span key={k} className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: v.color }} />
              {v.label}
            </span>
          ))}
        </div>

        {viewMode === 'month' && (
          <div className="overflow-x-auto">
            <div className="min-w-[680px] grid grid-cols-7 border-t border-l rounded-[4px] overflow-hidden">
              {DOW_LABELS.map((d, i) => (
                <div
                  key={d}
                  className={`py-2 text-center text-xs font-semibold border-r border-b gw-soft ${i === 0 ? 'text-red-600' : i === 6 ? 'text-blue-600' : ''}`}
                >
                  {d}
                </div>
              ))}
              {monthDays.map((ds) => {
                const dow = new Date(`${ds}T00:00:00`).getDay();
                const inMonth = ds.slice(0, 7) === curMonth;
                const hol = getHoliday(ds);
                const list = eventsOn(ds);
                return (
                  <div
                    key={ds}
                    onClick={() => setEditing({ initial: { ssStartDate: ds, ssEndDate: ds, ssStartHour: '10', ssStartMinute: '00', ssEndHour: '11', ssEndMinute: '00', ssType: '1', ssIsOpen: 'Y', ssAllDay: 'N', ssRepeatType: '1' } })}
                    className={`min-h-[96px] p-1.5 border-r border-b cursor-pointer transition-colors hover:bg-[var(--gw-soft)]/60 ${!inMonth ? 'opacity-45' : ''} ${ds === today ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span
                        className={`text-xs font-semibold tabular-nums px-1.5 py-0.5 rounded-full ${
                          ds === today
                            ? 'gw-btn-primary'
                            : dow === 0 || hol?.shColor === 'RED'
                            ? 'text-red-600'
                            : dow === 6
                            ? 'text-blue-600'
                            : ''
                        }`}
                      >
                        {Number(ds.slice(8))}
                      </span>
                      {hol && <span className="text-[10px] text-red-500 truncate">{hol.shTitle}</span>}
                    </div>
                    <div className="space-y-0.5">
                      {list.slice(0, 3).map((ev) => {
                        const meta = SCHEDULE_TYPES[ev.ssType] || SCHEDULE_TYPES['1'];
                        return (
                          <button
                            key={`${ev.ssNo}-${ev.occDate}`}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setReading(ev);
                            }}
                            className="w-full text-left px-1.5 py-0.5 rounded text-[11px] truncate text-white hover:opacity-90"
                            style={{ backgroundColor: meta.color }}
                          >
                            {ev.ssAllDay === 'Y' ? '' : `${ev.ssStartHour}:${ev.ssStartMinute} `}{ev.ssTitle}
                          </button>
                        );
                      })}
                      {list.length > 3 && (
                        <div className="text-[10px] text-[var(--gw-muted)] pl-1">+{list.length - 3}건 더보기</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {(viewMode === 'week' || viewMode === 'day') && (
          <div className="space-y-2">
            {monthDays.map((ds) => {
              const dow = new Date(`${ds}T00:00:00`).getDay();
              const hol = getHoliday(ds);
              const list = eventsOn(ds);
              return (
                <div key={ds} className={`p-3 rounded-[4px] border ${ds === today ? 'border-[#e74c3c] bg-[#fdf6f5] dark:bg-red-950/20' : 'gw-surface border-[var(--gw-line)]'}`}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2 text-sm font-semibold tabular-nums">
                      <span className={dow === 0 || hol?.shColor === 'RED' ? 'text-red-600' : dow === 6 ? 'text-blue-600' : ''}>
                        {ds} ({DOW_LABELS[dow]})
                      </span>
                      {hol && <span className="text-xs text-red-500 font-normal">{hol.shTitle}</span>}
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditing({ initial: { ssStartDate: ds, ssEndDate: ds, ssStartHour: '10', ssStartMinute: '00', ssEndHour: '11', ssEndMinute: '00', ssType: '1', ssIsOpen: 'Y', ssAllDay: 'N', ssRepeatType: '1' } })}
                      className="text-xs gw-text-primary hover:underline"
                    >
                      + 등록
                    </button>
                  </div>
                  {list.length === 0 ? (
                    <div className="text-xs text-[var(--gw-muted)]">일정이 없습니다.</div>
                  ) : (
                    <div className="space-y-1.5">
                      {list.map((ev) => {
                        const meta = SCHEDULE_TYPES[ev.ssType] || SCHEDULE_TYPES['1'];
                        return (
                          <button
                            key={`${ev.ssNo}-${ev.occDate}`}
                            type="button"
                            onClick={() => setReading(ev)}
                            className="w-full flex items-center gap-3 p-2 rounded-[4px] border gw-soft hover:opacity-90 text-left text-sm"
                          >
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: meta.color }} />
                            <span className="tabular-nums text-xs text-[var(--gw-muted)] w-24 shrink-0">
                              {ev.ssAllDay === 'Y' ? '종일' : `${ev.ssStartHour}:${ev.ssStartMinute}~${ev.ssEndHour}:${ev.ssEndMinute}`}
                            </span>
                            <span className="font-medium truncate flex-1">{ev.ssTitle}</span>
                            <span className="text-xs text-[var(--gw-muted)] shrink-0">{ev.userNm}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      {reading && (
        <LayerModal
          title={reading.ssTitle}
          onClose={() => setReading(null)}
          maxWidth={600}
          headerActions={
            reading.canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditing({ initial: reading, occDate: reading.occDate });
                    setReading(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border rounded-[4px] gw-soft"
                >
                  <Pencil className="w-3.5 h-3.5" /> 수정
                </button>
                {reading.ssRepeatType !== '1' && (
                  <button
                    type="button"
                    onClick={() => handleDelete(reading, true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border rounded-[4px] text-amber-700 border-amber-300"
                  >
                    이날만 삭제
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDelete(reading, false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border rounded-[4px] text-[#b94a48] border-[#ebccd1] dark:border-red-900"
                >
                  <Trash2 className="w-3.5 h-3.5" /> 삭제
                </button>
              </>
            )
          }
        >
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <StatusTag label={SCHEDULE_TYPES[reading.ssType]?.label || '업무'} color={SCHEDULE_TYPES[reading.ssType]?.color || '#337ab7'} />
              <span className="text-xs text-[var(--gw-muted)]">{SCOPE_LABELS[reading.ssIsOpen]} · 등록자 {reading.userNm}</span>
            </div>

            <div className="p-3.5 rounded-[4px] gw-soft space-y-2">
              <div className="flex items-center gap-2 tabular-nums">
                <CalendarIcon className="w-4 h-4 text-[var(--gw-muted)]" />
                <span>
                  {reading.occDate}
                  {reading.occEndDate !== reading.occDate ? ` ~ ${reading.occEndDate}` : ''}
                  {reading.ssAllDay === 'Y' ? ' (종일)' : ` · ${reading.ssStartHour}:${reading.ssStartMinute} ~ ${reading.ssEndHour}:${reading.ssEndMinute}`}
                </span>
              </div>
              {reading.ssPlace && (
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[var(--gw-muted)]" />
                  <span>{reading.ssPlace}</span>
                </div>
              )}
              {reading.attendees.length > 0 && (
                <div className="flex items-start gap-2">
                  <Users className="w-4 h-4 text-[var(--gw-muted)] mt-0.5" />
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {reading.attendees.map((a) => (
                      <span key={a.userNo} className="px-2 py-0.5 rounded border gw-surface">
                        {a.userNm} · {a.saStatus === '1' ? '수락' : a.saStatus === '2' ? '거절' : '대기'}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {reading.ssContents && <div className="whitespace-pre-wrap leading-relaxed">{reading.ssContents}</div>}

            {reading.attendees.some((a) => a.userNo === currentUser.userNo) && (
              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <span className="text-xs text-[var(--gw-muted)] mr-auto">참석 응답</span>
                <button type="button" onClick={() => handleRsvp(reading, '2')} className="px-3 py-1.5 text-xs border rounded-[4px] text-[#b94a48] border-[#ebccd1]">
                  거절
                </button>
                <button type="button" onClick={() => handleRsvp(reading, '1')} className="px-3 py-1.5 text-xs rounded-[4px] gw-btn-primary font-medium">
                  수락
                </button>
              </div>
            )}
          </div>
        </LayerModal>
      )}

      {editing && (
        <ScheduleFormModal
          initial={editing.initial}
          occDate={editing.occDate}
          depts={depts}
          users={users}
          resources={resources}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}

      {showIcal && <IcalModal onClose={() => setShowIcal(false)} />}
    </div>
  );
}

function ScheduleFormModal({
  initial,
  occDate,
  depts,
  users,
  resources,
  onClose,
  onSaved,
}: {
  initial: Partial<ScheduleEvent>;
  occDate?: string;
  depts: DeptItem[];
  users: PublicUser[];
  resources: ResourceItem[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { notify } = useFeedback();
  const [form, setForm] = useState({
    ssNo: initial.ssNo || 0,
    ssTitle: initial.ssTitle || '',
    ssType: initial.ssType || '1',
    ssStartDate: occDate || initial.ssStartDate || fmtDate(new Date()),
    ssEndDate: initial.ssEndDate || occDate || initial.ssStartDate || fmtDate(new Date()),
    ssStartHour: initial.ssStartHour || '10',
    ssStartMinute: initial.ssStartMinute || '00',
    ssEndHour: initial.ssEndHour || '11',
    ssEndMinute: initial.ssEndMinute || '00',
    ssAllDay: (initial.ssAllDay || 'N') as 'Y' | 'N',
    ssRepeatType: (initial.ssRepeatType || '1') as '1' | '2' | '3' | '4' | '5',
    ssRepeatEnd: initial.ssRepeatEnd || '',
    ssIsOpen: (initial.ssIsOpen || 'Y') as 'Y' | 'D' | 'N',
    ssPlace: initial.ssPlace || '',
    ssContents: initial.ssContents || '',
    ssAlarm: initial.ssAlarm ?? 15,
    attendees: (initial.attendees || []).map((a) => a.userNo),
    resourceNo: initial.resourceNo || 0,
    oneOnly: false,
  });
  const [showPicker, setShowPicker] = useState(false);
  const [busyInfo, setBusyInfo] = useState<{ busyUsers: Record<number, Array<{ start: string; end: string }>>; busyResource: Array<{ start: string; end: string }> } | null>(null);

  useEffect(() => {
    if (!form.ssStartDate || (!form.attendees.length && !form.resourceNo)) {
      setBusyInfo(null);
      return;
    }
    const qs = new URLSearchParams({
      date: form.ssStartDate,
      userNos: form.attendees.join(','),
      resourceNo: String(form.resourceNo || ''),
    });
    api<NonNullable<typeof busyInfo>>(`/api/schedule/busy?${qs}`)
      .then(setBusyInfo)
      .catch(() => {});
  }, [form.ssStartDate, form.attendees, form.resourceNo]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/schedules', {
        body: { ...form, occDate, resourceNo: form.resourceNo || null },
      });
      notify(form.ssNo ? '일정을 수정했습니다.' : '일정을 등록했습니다.', 'success');
      onSaved();
    } catch (err) {
      notify(err instanceof Error ? err.message : '저장 실패', 'error');
    }
  };

  return (
    <LayerModal title={form.ssNo ? '일정 수정' : '일정 등록'} onClose={onClose} maxWidth={680}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        {form.ssNo > 0 && initial.ssRepeatType !== '1' && (
          <label className="flex items-center gap-2 p-2.5 rounded-[4px] bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs">
            <input type="checkbox" checked={form.oneOnly} onChange={(e) => setForm({ ...form, oneOnly: e.target.checked })} />
            이 날짜({occDate})의 반복 일정만 별도로 수정
          </label>
        )}
        <label className="block">
          <span className="text-xs text-[var(--gw-muted)]">일정명 *</span>
          <input type="text" required value={form.ssTitle} onChange={(e) => setForm({ ...form, ssTitle: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" />
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">구분</span>
            <select value={form.ssType} onChange={(e) => setForm({ ...form, ssType: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
              {Object.entries(SCHEDULE_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">공개 범위</span>
            <select value={form.ssIsOpen} onChange={(e) => setForm({ ...form, ssIsOpen: e.target.value as 'Y' | 'D' | 'N' })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
              <option value="Y">전사 공개</option>
              <option value="D">부서 공개</option>
              <option value="N">개인 일정</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">알림</span>
            <select value={form.ssAlarm ?? ''} onChange={(e) => setForm({ ...form, ssAlarm: e.target.value ? Number(e.target.value) : 0 })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
              <option value="">사용 안 함</option>
              <option value="10">10분 전</option>
              <option value="15">15분 전</option>
              <option value="30">30분 전</option>
              <option value="60">1시간 전</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <span className="text-xs text-[var(--gw-muted)]">시작</span>
            <div className="flex gap-1.5 mt-1">
              <input type="date" value={form.ssStartDate} onChange={(e) => setForm({ ...form, ssStartDate: e.target.value, ssEndDate: form.ssEndDate < e.target.value ? e.target.value : form.ssEndDate })} className="flex-1 px-2.5 py-1.5 border rounded-[4px] gw-surface" />
              {form.ssAllDay === 'N' && (
                <input type="time" value={`${form.ssStartHour}:${form.ssStartMinute}`} onChange={(e) => { const [h, m] = e.target.value.split(':'); setForm({ ...form, ssStartHour: h || '09', ssStartMinute: m || '00' }); }} className="w-28 px-2 py-1.5 border rounded-[4px] gw-surface" />
              )}
            </div>
          </div>
          <div>
            <span className="text-xs text-[var(--gw-muted)]">종료</span>
            <div className="flex gap-1.5 mt-1">
              <input type="date" value={form.ssEndDate} onChange={(e) => setForm({ ...form, ssEndDate: e.target.value })} className="flex-1 px-2.5 py-1.5 border rounded-[4px] gw-surface" />
              {form.ssAllDay === 'N' && (
                <input type="time" value={`${form.ssEndHour}:${form.ssEndMinute}`} onChange={(e) => { const [h, m] = e.target.value.split(':'); setForm({ ...form, ssEndHour: h || '10', ssEndMinute: m || '00' }); }} className="w-28 px-2 py-1.5 border rounded-[4px] gw-surface" />
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={form.ssAllDay === 'Y'} onChange={(e) => setForm({ ...form, ssAllDay: e.target.checked ? 'Y' : 'N' })} />
            종일 일정
          </label>
          <div className="flex items-center gap-2">
            <span className="text-[var(--gw-muted)]">반복</span>
            <select value={form.ssRepeatType} onChange={(e) => setForm({ ...form, ssRepeatType: e.target.value as '1' | '2' | '3' | '4' | '5' })} className="px-2 py-1 border rounded-[4px] gw-surface">
              <option value="1">반복 안 함</option>
              <option value="4">매일</option>
              <option value="2">매주</option>
              <option value="3">매월</option>
              <option value="5">매년</option>
            </select>
            {form.ssRepeatType !== '1' && (
              <input type="date" required value={form.ssRepeatEnd} onChange={(e) => setForm({ ...form, ssRepeatEnd: e.target.value })} className="px-2 py-1 border rounded-[4px] gw-surface" />
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">장소</span>
            <input type="text" value={form.ssPlace} onChange={(e) => setForm({ ...form, ssPlace: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" />
          </label>
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">회의실 / 자원 함께 예약</span>
            <select value={form.resourceNo} onChange={(e) => setForm({ ...form, resourceNo: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
              <option value={0}>선택 안 함</option>
              {resources.map((r) => <option key={r.rsNo} value={r.rsNo}>{r.rsName} ({r.rsPlace})</option>)}
            </select>
          </label>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-[var(--gw-muted)]">참석자 ({form.attendees.length}명)</span>
            <button type="button" onClick={() => setShowPicker(true)} className="text-xs gw-text-primary hover:underline">
              + 참석자 선택
            </button>
          </div>
          {form.attendees.length > 0 && (
            <div className="flex flex-wrap gap-1.5 text-xs">
              {form.attendees.map((uNo) => {
                const u = users.find((x) => x.userNo === uNo);
                return u ? <span key={uNo} className="px-2 py-0.5 rounded border gw-soft">{u.userNm}</span> : null;
              })}
            </div>
          )}
          {busyInfo && (busyInfo.busyResource.length > 0 || Object.values(busyInfo.busyUsers).some((a) => a.length > 0)) && (
            <div className="mt-2 p-2.5 rounded-[4px] bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs space-y-1">
              <div className="font-medium text-amber-800 dark:text-amber-200">선택일 기존 일정/예약 참고</div>
              {busyInfo.busyResource.length > 0 && (
                <div>자원 예약됨: {busyInfo.busyResource.map((b) => `${b.start}~${b.end}`).join(', ')}</div>
              )}
              {Object.entries(busyInfo.busyUsers).map(([uNo, slots]) =>
                slots.length > 0 ? (
                  <div key={uNo}>
                    {users.find((u) => u.userNo === Number(uNo))?.userNm}: {slots.map((b) => `${b.start}~${b.end}`).join(', ')}
                  </div>
                ) : null
              )}
            </div>
          )}
        </div>

        <label className="block">
          <span className="text-xs text-[var(--gw-muted)]">내용</span>
          <textarea rows={3} value={form.ssContents} onChange={(e) => setForm({ ...form, ssContents: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface resize-none" />
        </label>

        <div className="flex justify-end gap-2 pt-3 border-t">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-[4px] border gw-soft">취소</button>
          <button type="submit" className="px-4 py-2 rounded-[4px] font-medium gw-btn-primary">저장</button>
        </div>
      </form>

      {showPicker && (
        <UserMultiPickerModal
          title="참석자 선택"
          depts={depts}
          users={users}
          initialSelected={form.attendees}
          onClose={() => setShowPicker(false)}
          onConfirm={(nos) => {
            setForm({ ...form, attendees: nos });
            setShowPicker(false);
          }}
        />
      )}
    </LayerModal>
  );
}

function IcalModal({ onClose }: { onClose: () => void }) {
  const { notify } = useFeedback();
  const [icalKey, setIcalKey] = useState('');

  useEffect(() => {
    api<{ icalKey: string }>('/api/schedule/ical').then((r) => setIcalKey(r.icalKey)).catch(() => {});
  }, []);

  const toggle = async (use: 'Y' | 'N') => {
    const res = await api<{ icalKey: string }>('/api/schedule/ical', { body: { use } });
    setIcalKey(res.icalKey);
    notify(use === 'Y' ? '구독 주소가 발급되었습니다.' : '구독 주소가 해지되었습니다.', 'success');
  };

  const feedUrl = icalKey ? `${window.location.origin}/api/schedule/feed?key=${icalKey}` : '';

  return (
    <LayerModal title="캘린더 구독 (iCalendar)" onClose={onClose} maxWidth={520}>
      <div className="space-y-4 text-sm">
        <p className="text-xs text-[var(--gw-muted)] leading-relaxed">
          Google Calendar, Apple Calendar, Outlook 등에서 아래 주소로 사내 일정을 읽기 전용으로 구독할 수 있습니다.
        </p>
        {icalKey ? (
          <div className="space-y-3">
            <div className="flex gap-2">
              <input type="text" readOnly value={feedUrl} className="flex-1 px-3 py-2 text-xs font-mono border rounded-[4px] gw-soft" />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(feedUrl);
                  notify('주소를 복사했습니다.', 'success');
                }}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs rounded-[4px] gw-btn-primary"
              >
                <Copy className="w-3.5 h-3.5" /> 복사
              </button>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => toggle('Y')} className="px-3 py-1.5 text-xs border rounded-[4px] gw-soft">주소 재발급</button>
              <button type="button" onClick={() => toggle('N')} className="px-3 py-1.5 text-xs border rounded-[4px] text-[#b94a48] border-[#ebccd1]">구독 해지</button>
            </div>
          </div>
        ) : (
          <div className="flex justify-center py-4">
            <button type="button" onClick={() => toggle('Y')} className="px-4 py-2 rounded-[4px] text-sm font-medium gw-btn-primary">
              구독 주소 발급하기
            </button>
          </div>
        )}
      </div>
    </LayerModal>
  );
}
