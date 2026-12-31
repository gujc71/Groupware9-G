import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CalendarClock,
  Car,
  ChevronLeft,
  ChevronRight,
  Laptop,
  Plus,
  Trash2,
} from 'lucide-react';
import { api } from '../../api';
import { hasPerm, type PublicUser } from '../../types';
import { useFeedback } from '../ui/FeedbackContext';
import { EmptyState, LayerModal, SectionCard } from '../ui/Primitives';

interface ResourceItem {
  rsNo: number;
  rsType: '1' | '2' | '3';
  rsName: string;
  rsPlace: string;
  rsCapacity: number;
  rsNote: string;
  useFlag: 'Y' | 'N';
}

interface ReserveItem {
  rvNo: number;
  rsNo: number;
  rsName: string;
  userNo: number;
  userNm: string;
  rvStart: string;
  rvEnd: string;
  rvPurpose: string;
}

const HOURS = Array.from({ length: 16 }, (_, i) => i + 7); // 07..22
const DOW_LABELS = ['일', '월', '화', '수', '목', '금', '토'];
const TYPE_META: Record<string, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  '1': { label: '회의실', icon: Building2 },
  '2': { label: '법인차량', icon: Car },
  '3': { label: '장비', icon: Laptop },
};

function fmtDate(dt: Date): string {
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function fmtDateTitle(dateStr: string): string {
  const dt = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return `${dt.getFullYear()}년 ${dt.getMonth() + 1}월 ${dt.getDate()}일 (${DOW_LABELS[dt.getDay()]})`;
}

export function ReserveView({ currentUser }: { currentUser: PublicUser }) {
  const { notify, confirm } = useFeedback();
  const [date, setDate] = useState(() => fmtDate(new Date()));
  const [rsType, setRsType] = useState('');
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [dayReserves, setDayReserves] = useState<ReserveItem[]>([]);
  const [myReserves, setMyReserves] = useState<ReserveItem[]>([]);
  const [formInit, setFormInit] = useState<{ rvNo?: number; rsNo: number; start: string; end: string; purpose: string } | null>(null);

  const todayStr = fmtDate(new Date());
  const isToday = date === todayStr;
  const currentHour = new Date().getHours();

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ date, rsType });
      const res = await api<{ resources: ResourceItem[]; dayReserves: ReserveItem[]; myReserves: ReserveItem[] }>(`/api/reserves?${qs}`);
      setResources(res.resources);
      setDayReserves(res.dayReserves);
      setMyReserves(res.myReserves);
    } catch (e) {
      notify(e instanceof Error ? e.message : '자원 예약 정보를 불러오지 못했습니다.', 'error');
    }
  }, [date, rsType, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const shiftDate = (delta: number) => {
    const dt = new Date(`${date}T00:00:00`);
    dt.setDate(dt.getDate() + delta);
    setDate(fmtDate(dt));
  };

  const cancelReserve = async (rv: ReserveItem) => {
    if (!(await confirm(`'${rv.rsName}' 예약을 취소하시겠습니까?`))) return;
    try {
      await api(`/api/reserves/${rv.rvNo}`, { method: 'DELETE' });
      notify('예약을 취소했습니다.', 'success');
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : '취소 실패', 'error');
    }
  };

  const canManage = (rv: ReserveItem) => rv.userNo === currentUser.userNo || hasPerm(currentUser, 'R');

  const getSlotBooking = (rsNo: number, hour: number) => {
    const slotStart = `${date} ${String(hour).padStart(2, '0')}:00`;
    const slotEnd = `${date} ${String(hour + 1).padStart(2, '0')}:00`;
    return dayReserves.find((r) => r.rsNo === rsNo && slotStart < r.rvEnd && slotEnd > r.rvStart);
  };

  // Build spanned cells per resource row while preserving exact fixed column widths
  const buildRowCells = (rs: ResourceItem) => {
    const cells: Array<{
      key: string;
      hour: number;
      span: number;
      booking?: ReserveItem;
    }> = [];
    let i = 0;
    while (i < HOURS.length) {
      const h = HOURS[i];
      const booking = getSlotBooking(rs.rsNo, h);
      if (!booking) {
        cells.push({ key: `e-${h}`, hour: h, span: 1 });
        i += 1;
      } else {
        let span = 1;
        while (i + span < HOURS.length) {
          const next = getSlotBooking(rs.rsNo, HOURS[i + span]);
          if (next && next.rvNo === booking.rvNo) span += 1;
          else break;
        }
        cells.push({ key: `b-${booking.rvNo}-${h}`, hour: h, span, booking });
        i += span;
      }
    }
    return cells;
  };

  const openEdit = (rv: ReserveItem) => {
    setFormInit({
      rvNo: rv.rvNo,
      rsNo: rv.rsNo,
      start: rv.rvStart.replace(' ', 'T'),
      end: rv.rvEnd.replace(' ', 'T'),
      purpose: rv.rvPurpose,
    });
  };

  return (
    <div className="space-y-5">
      {/* Page Title */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftDate(-1)}
            className="p-1 gw-text-primary hover:opacity-70"
            aria-label="이전 날짜"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h1 className="text-[22px] font-normal tracking-tight text-[var(--gw-text)] tabular-nums">
            {fmtDateTitle(date)}
          </h1>
          <button
            type="button"
            onClick={() => shiftDate(1)}
            className="p-1 gw-text-primary hover:opacity-70"
            aria-label="다음 날짜"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setDate(todayStr)}
            className="ml-1 px-2.5 py-1 text-xs border border-[var(--gw-line)] rounded-[3px] gw-surface hover:bg-[var(--gw-soft)]"
          >
            오늘
          </button>
        </div>

        <button
          type="button"
          disabled={resources.filter((r) => r.useFlag === 'Y').length === 0}
          onClick={() => {
            const firstActive = resources.find((r) => r.useFlag === 'Y') || resources[0];
            setFormInit({ rsNo: firstActive?.rsNo || 0, start: `${date}T10:00`, end: `${date}T11:00`, purpose: '' });
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[3px] text-[13px] font-medium gw-btn-primary disabled:opacity-50"
        >
          <Plus className="w-4 h-4" /> 새 예약
        </button>
      </div>

      {/* Main Timeline Panel */}
      <SectionCard
        title="자원 예약 타임라인"
        icon={<CalendarClock className="w-3.5 h-3.5" />}
        noPadding
        actions={
          <div className="hidden sm:flex items-center gap-3 text-[11.5px] text-[var(--gw-muted)]">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-[2px] border-l-[3px] border-[#337ab7] bg-[#e8f2fb] border border-[#b8d4ee]" />
              내 예약
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-[2px] border-l-[3px] border-[#6b7280] bg-[#eef0f3] border border-[#d1d5db]" />
              타인 예약
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-white border border-[var(--gw-line)]" />
              예약 가능
            </span>
          </div>
        }
      >
        {/* Filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[var(--gw-line)] bg-[var(--gw-surface)]">
          <div className="flex items-center gap-1">
            {([
              ['', '전체 자원'],
              ['1', '회의실'],
              ['2', '법인차량'],
              ['3', '장비'],
            ] as const).map(([val, label]) => (
              <button
                key={val || 'all'}
                type="button"
                onClick={() => setRsType(val)}
                className={`px-2.5 py-1 text-[12px] rounded-[3px] border transition-colors ${
                  rsType === val
                    ? 'gw-btn-primary border-[var(--gw-primary)] font-medium'
                    : 'border-[var(--gw-line)] gw-surface text-[var(--gw-text)] hover:bg-[var(--gw-soft)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-[12px]">
            <span className="text-[var(--gw-muted)]">날짜 선택</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="px-2 py-1 text-[12px] border border-[var(--gw-line)] rounded-[3px] gw-surface tabular-nums"
            />
          </div>
        </div>

        {resources.length === 0 ? (
          <EmptyState text="등록된 예약 가능 자원이 없습니다." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1096px] table-fixed text-[12px] border-collapse">
              <colgroup>
                <col style={{ width: 200 }} />
                {HOURS.map((h) => (
                  <col key={h} style={{ width: 56 }} />
                ))}
              </colgroup>
              <thead>
                <tr className="gw-soft border-b border-[var(--gw-line)]">
                  <th className="py-2 px-3 border-r border-[var(--gw-line)] text-left font-medium text-[var(--gw-text)]">
                    자원 정보
                  </th>
                  {HOURS.map((h) => {
                    const isNow = isToday && currentHour === h;
                    return (
                      <th
                        key={h}
                        className={`py-2 px-0.5 border-r last:border-r-0 border-[var(--gw-line)] text-center tabular-nums font-medium ${
                          isNow
                            ? 'bg-[#e74c3c] text-white'
                            : 'text-[var(--gw-muted)]'
                        }`}
                      >
                        {String(h).padStart(2, '0')}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--gw-row-line)]">
                {resources.map((rs) => {
                  const meta = TYPE_META[rs.rsType] || TYPE_META['1'];
                  const Icon = meta.icon;
                  const disabled = rs.useFlag !== 'Y';
                  const rowCells = buildRowCells(rs);
                  const countForDay = dayReserves.filter((r) => r.rsNo === rs.rsNo).length;
                  return (
                    <tr key={rs.rsNo} className="group/row">
                      <td className="px-3 py-2.5 border-r border-[var(--gw-line)] bg-[var(--gw-nav)]/60 dark:bg-slate-900/30 overflow-hidden">
                        <div className="flex items-start gap-2 min-w-0">
                          <span className="mt-0.5 w-6 h-6 rounded-[3px] gw-soft border border-[var(--gw-line)] flex items-center justify-center shrink-0 gw-text-primary">
                            <Icon className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-semibold text-[13px] truncate text-[var(--gw-text)]">{rs.rsName}</span>
                              {disabled && (
                                <span className="text-[10px] px-1 py-0.5 rounded-[2px] bg-[#d9534f] text-white shrink-0">중지</span>
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--gw-muted)] truncate mt-0.5">
                              {meta.label} · {rs.rsPlace || '-'}{rs.rsCapacity ? ` · ${rs.rsCapacity}인` : ''}
                              {countForDay > 0 && (
                                <span className="ml-1 gw-text-primary font-medium tabular-nums">({countForDay})</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {rowCells.map((cell) => {
                        if (cell.booking) {
                          const b = cell.booking;
                          const isMine = b.userNo === currentUser.userNo;
                          const editable = canManage(b);
                          const timeRange = `${b.rvStart.slice(11, 16)}~${b.rvEnd.slice(11, 16)}`;
                          return (
                            <td
                              key={cell.key}
                              colSpan={cell.span}
                              onClick={() => {
                                if (editable) openEdit(b);
                              }}
                              title={`${b.rvPurpose}\n예약자: ${b.userNm}\n시간: ${timeRange}${editable ? '\n(클릭하여 수정)' : ''}`}
                              className={`p-1 border-r last:border-r-0 border-[var(--gw-line)] h-[58px] align-middle overflow-hidden ${
                                editable ? 'cursor-pointer' : 'cursor-default'
                              }`}
                            >
                              <div
                                className={`h-full w-full rounded-[3px] px-2 py-1 flex flex-col justify-center overflow-hidden border border-l-[3px] transition-colors ${
                                  isMine
                                    ? 'bg-[#e8f2fb] dark:bg-sky-950/50 border-[#b8d4ee] dark:border-sky-700 border-l-[#337ab7] text-[#1f4f7a] dark:text-sky-100 hover:bg-[#d8eafa] dark:hover:bg-sky-900/60'
                                    : 'bg-[#f0f2f5] dark:bg-slate-800/80 border-[#d4d8dd] dark:border-slate-600 border-l-[#6b7280] text-[#374151] dark:text-slate-200 hover:bg-[#e5e8ec] dark:hover:bg-slate-700/80'
                                }`}
                              >
                                <div className="text-[11.5px] font-semibold truncate leading-tight">
                                  {cell.span === 1 ? b.userNm : b.rvPurpose || b.userNm}
                                </div>
                                <div className="text-[10px] opacity-80 truncate tabular-nums leading-tight mt-0.5">
                                  {cell.span === 1 ? b.rvStart.slice(11, 16) : `${b.userNm} · ${timeRange}`}
                                </div>
                              </div>
                            </td>
                          );
                        }

                        const isNow = isToday && currentHour === cell.hour;
                        return (
                          <td
                            key={cell.key}
                            onClick={() => {
                              if (!disabled) {
                                setFormInit({
                                  rsNo: rs.rsNo,
                                  start: `${date}T${String(cell.hour).padStart(2, '0')}:00`,
                                  end: `${date}T${String(Math.min(23, cell.hour + 1)).padStart(2, '0')}:00`,
                                  purpose: '',
                                });
                              }
                            }}
                            title={disabled ? '사용 중지된 자원' : `${rs.rsName} ${String(cell.hour).padStart(2, '0')}:00~${String(cell.hour + 1).padStart(2, '0')}:00 예약`}
                            className={`group/slot p-0 border-r last:border-r-0 border-[var(--gw-line)] h-[58px] text-center align-middle transition-colors ${
                              disabled
                                ? 'bg-[var(--gw-soft)]/80 cursor-not-allowed'
                                : isNow
                                ? 'bg-[#fdf2f2]/60 dark:bg-red-950/15 hover:bg-[#e8f2fb]/70 dark:hover:bg-sky-950/30 cursor-pointer'
                                : 'gw-surface hover:bg-[#e8f2fb]/70 dark:hover:bg-sky-950/30 cursor-pointer'
                            }`}
                          >
                            {!disabled && (
                              <span className="opacity-0 group-hover/slot:opacity-100 inline-flex items-center justify-center w-6 h-6 rounded-[3px] gw-text-primary transition-opacity">
                                <Plus className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* My Reservations Table */}
      <SectionCard
        title={`내 예약 내역 (${myReserves.length}건)`}
        icon={<Building2 className="w-3.5 h-3.5" />}
        noPadding
      >
        {myReserves.length === 0 ? (
          <EmptyState text="등록된 예약이 없습니다." />
        ) : (
          <div className="overflow-x-auto px-3.5 py-2">
            <table className="w-full text-[13px] border-collapse">
              <thead>
                <tr className="border-b border-[var(--gw-line)] text-[12px] text-[var(--gw-muted)]">
                  <th className="py-2 px-2 text-left font-medium w-40">자원</th>
                  <th className="py-2 px-2 text-left font-medium">사용 목적</th>
                  <th className="py-2 px-2 text-center font-medium w-56">예약 일시</th>
                  <th className="py-2 px-2 text-right font-medium w-28">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--gw-row-line)]">
                {myReserves.map((rv) => (
                  <tr key={rv.rvNo} className="hover:bg-[var(--gw-soft)]/50">
                    <td className="py-2 px-2 font-medium whitespace-nowrap">
                      <span className="inline-block px-2 py-0.5 rounded-[3px] text-[11.5px] bg-[#e8f2fb] dark:bg-sky-950/50 text-[#337ab7] dark:text-sky-200 border border-[#b8d4ee] dark:border-sky-800">
                        {rv.rsName}
                      </span>
                    </td>
                    <td className="py-2 px-2">
                      <button
                        type="button"
                        onClick={() => openEdit(rv)}
                        className="gw-text-primary hover:underline text-left font-medium"
                      >
                        {rv.rvPurpose}
                      </button>
                    </td>
                    <td className="py-2 px-2 text-center text-[12.5px] text-[var(--gw-muted)] tabular-nums whitespace-nowrap">
                      {rv.rvStart} ~ {rv.rvEnd.slice(11, 16)}
                    </td>
                    <td className="py-2 px-2 text-right whitespace-nowrap space-x-1">
                      <button
                        type="button"
                        onClick={() => openEdit(rv)}
                        className="px-2 py-1 text-[11.5px] border border-[var(--gw-line)] rounded-[3px] gw-surface hover:bg-[var(--gw-soft)]"
                      >
                        수정
                      </button>
                      <button
                        type="button"
                        onClick={() => cancelReserve(rv)}
                        className="inline-flex items-center gap-0.5 px-2 py-1 text-[11.5px] border rounded-[3px] text-[#d9534f] border-red-200 dark:border-red-900 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="w-3 h-3" /> 취소
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {formInit && (
        <ReserveFormModal
          resources={resources.filter((r) => r.useFlag === 'Y')}
          initial={formInit}
          onClose={() => setFormInit(null)}
          onSaved={() => {
            setFormInit(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function ReserveFormModal({
  resources,
  initial,
  onClose,
  onSaved,
}: {
  resources: ResourceItem[];
  initial: { rvNo?: number; rsNo: number; start: string; end: string; purpose: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const { notify } = useFeedback();
  const [form, setForm] = useState(initial);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/reserves', {
        body: {
          rvNo: form.rvNo || 0,
          rsNo: form.rsNo,
          rvStart: form.start,
          rvEnd: form.end,
          rvPurpose: form.purpose,
        },
      });
      notify(form.rvNo ? '예약을 수정했습니다.' : '예약이 완료되었습니다.', 'success');
      onSaved();
    } catch (err) {
      notify(err instanceof Error ? err.message : '예약 실패', 'error');
    }
  };

  return (
    <LayerModal title={form.rvNo ? '예약 수정' : '자원 예약 등록'} onClose={onClose} maxWidth={480}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        <label className="block">
          <span className="text-xs text-[var(--gw-muted)]">자원 선택</span>
          <select value={form.rsNo} onChange={(e) => setForm({ ...form, rsNo: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 border border-[var(--gw-line)] rounded-[3px] gw-surface">
            {resources.map((r) => <option key={r.rsNo} value={r.rsNo}>{r.rsName} ({TYPE_META[r.rsType]?.label || '자원'})</option>)}
          </select>
        </label>
        <label className="block">
          <span className="text-xs text-[var(--gw-muted)]">시작 시각</span>
          <input type="datetime-local" required value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} className="mt-1 w-full px-3 py-2 border border-[var(--gw-line)] rounded-[3px] gw-surface" />
        </label>
        <label className="block">
          <span className="text-xs text-[var(--gw-muted)]">종료 시각</span>
          <input type="datetime-local" required value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} className="mt-1 w-full px-3 py-2 border border-[var(--gw-line)] rounded-[3px] gw-surface" />
        </label>
        <label className="block">
          <span className="text-xs text-[var(--gw-muted)]">사용 목적 *</span>
          <input type="text" required value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} placeholder="예: 주간 제품 리뷰 회의" className="mt-1 w-full px-3 py-2 border border-[var(--gw-line)] rounded-[3px] gw-surface" />
        </label>
        <div className="flex justify-end gap-2 pt-3 border-t border-[var(--gw-line)]">
          <button type="button" onClick={onClose} className="px-4 py-1.5 rounded-[3px] border border-[var(--gw-line)] gw-soft">취소</button>
          <button type="submit" className="px-4 py-1.5 rounded-[3px] font-medium gw-btn-primary">예약 저장</button>
        </div>
      </form>
    </LayerModal>
  );
}
