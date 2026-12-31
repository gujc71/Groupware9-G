import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../../api';
import type { DeptItem, PublicUser, SignFieldDef, SiteConfig } from '../../types';
import { useFeedback } from '../ui/FeedbackContext';
import { EmptyState, LayerModal, Pagination, SectionCard, StatusTag } from '../ui/Primitives';

// --- 1. Approval Doc Type Designer ---
export function AdminSignDocTypeView() {
  const { notify, confirm } = useFeedback();
  const [types, setTypes] = useState<Array<{
    dtNo: number; dtTitle: string; dtContents: string; dtKind: string; dtPathLock: 'Y' | 'N'; dtArbPos: string; dtDeptOpen: 'Y' | 'N'; dtFields: SignFieldDef[];
  }>>([]);
  const [editing, setEditing] = useState<Partial<(typeof types)[number]> | null>(null);

  const load = useCallback(async () => {
    const res = await api<{ docTypes: typeof types }>('/api/sign/doctypes');
    setTypes(res.docTypes);
  }, []);

  useEffect(() => { load(); }, [load]);

  const addField = () => {
    if (!editing) return;
    const fields = editing.dtFields || [];
    setEditing({
      ...editing,
      dtFields: [...fields, { id: `f_${Date.now().toString(36)}`, label: '새 항목', type: 'text', width: 'F', required: false }],
    });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/admin/sign/doctypes', { body: editing });
      notify('결재 양식을 저장했습니다.', 'success');
      setEditing(null);
      load();
    } catch (err) {
      notify(err instanceof Error ? err.message : '저장 실패', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[18px] font-semibold">결재 양식 관리</h1>
          <p className="text-xs text-[var(--gw-muted)] mt-0.5">동적 입력 필드 설계 및 전결 · 결재선 고정 설정</p>
        </div>
        <button type="button" onClick={() => setEditing({ dtTitle: '', dtContents: '', dtPathLock: 'N', dtArbPos: '', dtDeptOpen: 'N', dtFields: [] })} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] text-sm font-medium gw-btn-primary">
          <Plus className="w-4 h-4" /> 새 양식
        </button>
      </div>
      <SectionCard>
        <div className="divide-y divide-[var(--gw-row-line)]">
          {types.map((t) => (
            <div key={t.dtNo} className="flex items-center justify-between py-3 text-sm">
              <div>
                <div className="font-semibold">{t.dtTitle}</div>
                <div className="text-xs text-[var(--gw-muted)]">항목 {t.dtFields.length}개 · {t.dtPathLock === 'Y' ? '결재선 고정' : '자유 결재선'} · {t.dtDeptOpen === 'Y' ? '부서 공개' : '비공개'}</div>
              </div>
              <div className="space-x-1.5">
                <button type="button" onClick={() => setEditing({ ...t, dtFields: [...t.dtFields] })} className="px-2.5 py-1 text-xs border rounded-[4px] gw-soft">편집</button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!(await confirm(`'${t.dtTitle}' 양식을 삭제하시겠습니까?`))) return;
                    await api(`/api/admin/sign/doctypes/${t.dtNo}`, { method: 'DELETE' });
                    load();
                  }}
                  className="px-2.5 py-1 text-xs border rounded-[4px] text-[#b94a48] border-[#ebccd1]"
                >
                  삭제
                </button>
              </div>
            </div>
          ))}
        </div>
      </SectionCard>
      {editing && (
        <LayerModal title={editing.dtNo ? '결재 양식 편집' : '새 결재 양식'} onClose={() => setEditing(null)} maxWidth={780}>
          <form onSubmit={save} className="space-y-4 text-sm">
            <label className="block">
              <span className="text-xs text-[var(--gw-muted)]">양식명 *</span>
              <input type="text" required value={editing.dtTitle || ''} onChange={(e) => setEditing({ ...editing, dtTitle: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" />
            </label>
            <div className="flex flex-wrap gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={editing.dtPathLock === 'Y'} onChange={(e) => setEditing({ ...editing, dtPathLock: e.target.checked ? 'Y' : 'N' })} /> 결재선 고정</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={editing.dtDeptOpen === 'Y'} onChange={(e) => setEditing({ ...editing, dtDeptOpen: e.target.checked ? 'Y' : 'N' })} /> 완료 후 부서 공개</label>
            </div>
            <div className="space-y-2 border-t pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">입력 항목 ({editing.dtFields?.length || 0})</span>
                <button type="button" onClick={addField} className="text-xs gw-text-primary hover:underline">+ 항목 추가</button>
              </div>
              {(editing.dtFields || []).map((f, idx) => (
                <div key={f.id} className="grid grid-cols-12 gap-2 items-center p-2 rounded-[4px] gw-soft">
                  <input
                    type="text"
                    value={f.label}
                    onChange={(e) => {
                      const next = [...(editing.dtFields || [])];
                      next[idx] = { ...f, label: e.target.value };
                      setEditing({ ...editing, dtFields: next });
                    }}
                    className="col-span-4 px-2 py-1 text-xs border rounded gw-surface"
                  />
                  <select
                    value={f.type}
                    onChange={(e) => {
                      const next = [...(editing.dtFields || [])];
                      next[idx] = { ...f, type: e.target.value as SignFieldDef['type'] };
                      setEditing({ ...editing, dtFields: next });
                    }}
                    className="col-span-3 px-2 py-1 text-xs border rounded gw-surface"
                  >
                    {['text', 'textarea', 'number', 'amount', 'date', 'period', 'select', 'radio', 'checkbox', 'user', 'dept', 'note'].map((tp) => (
                      <option key={tp} value={tp}>{tp}</option>
                    ))}
                  </select>
                  <select
                    value={f.width}
                    onChange={(e) => {
                      const next = [...(editing.dtFields || [])];
                      next[idx] = { ...f, width: e.target.value as 'F' | 'H' };
                      setEditing({ ...editing, dtFields: next });
                    }}
                    className="col-span-2 px-2 py-1 text-xs border rounded gw-surface"
                  >
                    <option value="F">전체폭</option>
                    <option value="H">반폭</option>
                  </select>
                  <label className="col-span-2 text-xs inline-flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={Boolean(f.required)}
                      onChange={(e) => {
                        const next = [...(editing.dtFields || [])];
                        next[idx] = { ...f, required: e.target.checked };
                        setEditing({ ...editing, dtFields: next });
                      }}
                    /> 필수
                  </label>
                  <button
                    type="button"
                    onClick={() => setEditing({ ...editing, dtFields: (editing.dtFields || []).filter((_, i) => i !== idx) })}
                    className="col-span-1 text-red-500 flex justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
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

// --- 2. Leave & Work Hour Config Admin ---
export function AdminLeaveView({ depts }: { depts: DeptItem[] }) {
  const { notify } = useFeedback();
  const [year, setYear] = useState(new Date().getFullYear());
  const [deptNo, setDeptNo] = useState(0);
  const [workConfig, setWorkConfig] = useState({ start: '09:00', end: '18:00', breakMin: 60 });
  const [list, setList] = useState<Array<{ userNo: number; userNm: string; deptNm: string; posNm: string; base: number; adjust: number; used: number; remain: number }>>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [adjDays, setAdjDays] = useState('1');
  const [adjReason, setAdjReason] = useState('');

  const load = useCallback(async () => {
    const res = await api<{ workConfig: typeof workConfig; list: typeof list }>(`/api/admin/leaves?year=${year}&deptNo=${deptNo}`);
    setWorkConfig(res.workConfig);
    setList(res.list);
    setSelected([]);
  }, [year, deptNo]);

  useEffect(() => { load(); }, [load]);

  const saveWorkConfig = async () => {
    await api('/api/admin/attend/config', { body: workConfig });
    notify('근무시간 설정을 저장했습니다.', 'success');
  };

  const adjustLeave = async () => {
    if (!selected.length || !adjReason.trim()) {
      notify('대상 직원과 사유를 입력해주세요.', 'error');
      return;
    }
    try {
      await api('/api/admin/leaves/adjust', {
        body: { userNos: selected, alYear: year, alDays: Number(adjDays), alReason: adjReason.trim() },
      });
      notify('연차를 조정했습니다.', 'success');
      setAdjReason('');
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : '조정 실패', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <h1 className="text-[18px] font-semibold">연차 · 근무시간 관리</h1>
      <SectionCard title="전사 근무시간 설정">
        <div className="flex flex-wrap items-end gap-3 text-sm">
          <label className="block"><span className="text-xs text-[var(--gw-muted)]">출근 기준</span><input type="time" value={workConfig.start} onChange={(e) => setWorkConfig({ ...workConfig, start: e.target.value })} className="mt-1 block px-3 py-1.5 border rounded-[4px] gw-surface" /></label>
          <label className="block"><span className="text-xs text-[var(--gw-muted)]">퇴근 기준</span><input type="time" value={workConfig.end} onChange={(e) => setWorkConfig({ ...workConfig, end: e.target.value })} className="mt-1 block px-3 py-1.5 border rounded-[4px] gw-surface" /></label>
          <label className="block"><span className="text-xs text-[var(--gw-muted)]">휴게시간(분)</span><input type="number" value={workConfig.breakMin} onChange={(e) => setWorkConfig({ ...workConfig, breakMin: Number(e.target.value) })} className="mt-1 block w-28 px-3 py-1.5 border rounded-[4px] gw-surface" /></label>
          <button type="button" onClick={saveWorkConfig} className="px-4 py-2 rounded-[4px] text-sm font-medium gw-btn-primary">저장</button>
        </div>
      </SectionCard>
      <SectionCard title="직원별 연차 일괄 조정">
        <div className="flex flex-wrap items-center gap-2 pb-3 mb-3 border-b text-xs">
          <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-24 px-2 py-1.5 border rounded gw-surface tabular-nums" />
          <select value={deptNo} onChange={(e) => setDeptNo(Number(e.target.value))} className="px-2.5 py-1.5 border rounded gw-surface">
            <option value={0}>전체 부서</option>
            {depts.map((d) => <option key={d.deptNo} value={d.deptNo}>{d.deptNm}</option>)}
          </select>
          <input type="number" step="0.5" value={adjDays} onChange={(e) => setAdjDays(e.target.value)} placeholder="일수" className="w-20 px-2 py-1.5 border rounded gw-surface tabular-nums" />
          <input type="text" value={adjReason} onChange={(e) => setAdjReason(e.target.value)} placeholder="조정 사유 (예: 포상 휴가)" className="flex-1 min-w-[160px] px-2.5 py-1.5 border rounded gw-surface" />
          <button type="button" onClick={adjustLeave} className="px-3 py-1.5 rounded gw-btn-primary font-medium">선택 직원 조정 ({selected.length})</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--gw-line)] gw-soft text-[12px] text-[var(--gw-muted)] text-left">
                <th className="py-2 px-2 w-8"><input type="checkbox" checked={selected.length === list.length && list.length > 0} onChange={(e) => setSelected(e.target.checked ? list.map((x) => x.userNo) : [])} /></th>
                <th className="py-2 px-3">직원</th>
                <th className="py-2 px-3">부서</th>
                <th className="py-2 px-3">기본</th>
                <th className="py-2 px-3">조정</th>
                <th className="py-2 px-3">사용</th>
                <th className="py-2 px-3">잔여</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gw-row-line)]">
              {list.map((u) => (
                <tr key={u.userNo}>
                  <td className="py-2 px-2"><input type="checkbox" checked={selected.includes(u.userNo)} onChange={(e) => setSelected((prev) => (e.target.checked ? [...prev, u.userNo] : prev.filter((x) => x !== u.userNo)))} /></td>
                  <td className="py-2 px-3 font-medium">{u.userNm}</td>
                  <td className="py-2 px-3 text-xs text-[var(--gw-muted)]">{u.deptNm}</td>
                  <td className="py-2 px-3 tabular-nums">{u.base}</td>
                  <td className="py-2 px-3 tabular-nums">{u.adjust}</td>
                  <td className="py-2 px-3 tabular-nums">{u.used}</td>
                  <td className="py-2 px-3 tabular-nums font-semibold gw-text-primary">{u.remain}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}

// --- 3. Resource Admin ---
export function AdminResourceView() {
  const { notify, confirm } = useFeedback();
  const [resources, setResources] = useState<Array<{ rsNo: number; rsType: '1' | '2' | '3'; rsName: string; rsPlace: string; rsCapacity: number; rsNote: string; useFlag: 'Y' | 'N' }>>([]);
  const [editing, setEditing] = useState<Partial<(typeof resources)[number]> | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ resources: typeof resources }>('/api/resources');
    setResources(r.resources);
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/admin/resources', { body: editing });
    notify('자원을 저장했습니다.', 'success');
    setEditing(null);
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-[18px] font-semibold">자원 관리</h1>
        <button type="button" onClick={() => setEditing({ rsType: '1', rsName: '', rsPlace: '', rsCapacity: 8, useFlag: 'Y' })} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] text-sm font-medium gw-btn-primary">
          <Plus className="w-4 h-4" /> 자원 추가
        </button>
      </div>
      <SectionCard>
        <div className="divide-y text-sm">
          {resources.map((r) => (
            <div key={r.rsNo} className="flex items-center justify-between py-3">
              <div>
                <div className="font-medium">{r.rsName} <StatusTag label={r.rsType === '1' ? '회의실' : r.rsType === '2' ? '차량' : '장비'} color="#2563eb" /></div>
                <div className="text-xs text-[var(--gw-muted)]">{r.rsPlace} · {r.rsCapacity}인 · {r.useFlag === 'Y' ? '사용 가능' : '중지'}</div>
              </div>
              <div className="space-x-1.5">
                <button type="button" onClick={() => setEditing(r)} className="px-2.5 py-1 text-xs border rounded-[4px] gw-soft">수정</button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!(await confirm('삭제하시겠습니까?'))) return;
                    await api(`/api/admin/resources/${r.rsNo}`, { method: 'DELETE' });
                    load();
                  }}
                  className="px-2.5 py-1 text-xs border rounded-[4px] text-[#b94a48] border-[#ebccd1]"
                >
                  삭제
                </button>
              </div>
            </div>
          ))}
        </div>
      </SectionCard>
      {editing && (
        <LayerModal title="자원 등록 · 수정" onClose={() => setEditing(null)} maxWidth={460}>
          <form onSubmit={save} className="space-y-3 text-sm">
            <label className="block"><span className="text-xs text-[var(--gw-muted)]">이름 *</span><input type="text" required value={editing.rsName || ''} onChange={(e) => setEditing({ ...editing, rsName: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="text-xs text-[var(--gw-muted)]">종류</span><select value={editing.rsType || '1'} onChange={(e) => setEditing({ ...editing, rsType: e.target.value as '1' | '2' | '3' })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"><option value="1">회의실</option><option value="2">법인차량</option><option value="3">장비</option></select></label>
              <label className="block"><span className="text-xs text-[var(--gw-muted)]">정원</span><input type="number" value={editing.rsCapacity ?? 0} onChange={(e) => setEditing({ ...editing, rsCapacity: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" /></label>
            </div>
            <label className="block"><span className="text-xs text-[var(--gw-muted)]">위치</span><input type="text" value={editing.rsPlace || ''} onChange={(e) => setEditing({ ...editing, rsPlace: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" /></label>
            <label className="block"><span className="text-xs text-[var(--gw-muted)]">사용 여부</span><select value={editing.useFlag || 'Y'} onChange={(e) => setEditing({ ...editing, useFlag: e.target.value as 'Y' | 'N' })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"><option value="Y">사용</option><option value="N">중지</option></select></label>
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

// --- 4. Holiday Admin ---
export function AdminHolidayView() {
  const { notify, confirm } = useFeedback();
  const [year, setYear] = useState(new Date().getFullYear());
  const [holidays, setHolidays] = useState<Array<{ shNo: number; shTitle: string; shMonth: number; shDate: number; shColor: 'RED' | 'GREEN'; shYear?: number }>>([]);
  const [form, setForm] = useState({ shTitle: '', shMonth: 1, shDate: 1, shColor: 'RED' as 'RED' | 'GREEN', every: 'N' });

  const load = useCallback(async () => {
    const r = await api<{ holidays: typeof holidays }>(`/api/holidays?year=${year}`);
    setHolidays(r.holidays);
  }, [year]);

  useEffect(() => { load(); }, [load]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/admin/holidays', { body: { ...form, shYear: year } });
    setForm({ shTitle: '', shMonth: 1, shDate: 1, shColor: 'RED', every: 'N' });
    notify('공휴일을 등록했습니다.', 'success');
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-[18px] font-semibold">공휴일 관리</h1>
        <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-24 px-3 py-1.5 text-sm border rounded-[4px] gw-surface tabular-nums" />
      </div>
      <SectionCard title="공휴일 추가">
        <form onSubmit={add} className="flex flex-wrap items-center gap-2 text-sm">
          <input type="text" required value={form.shTitle} onChange={(e) => setForm({ ...form, shTitle: e.target.value })} placeholder="공휴일 이름" className="px-3 py-1.5 border rounded-[4px] gw-surface" />
          <input type="number" min={1} max={12} value={form.shMonth} onChange={(e) => setForm({ ...form, shMonth: Number(e.target.value) })} className="w-16 px-2 py-1.5 border rounded-[4px] gw-surface" />월
          <input type="number" min={1} max={31} value={form.shDate} onChange={(e) => setForm({ ...form, shDate: Number(e.target.value) })} className="w-16 px-2 py-1.5 border rounded-[4px] gw-surface" />일
          <label className="inline-flex items-center gap-1 text-xs"><input type="checkbox" checked={form.every === 'Y'} onChange={(e) => setForm({ ...form, every: e.target.checked ? 'Y' : 'N' })} /> 매년 반복</label>
          <button type="submit" className="px-4 py-1.5 rounded-[4px] gw-btn-primary text-sm font-medium">추가</button>
        </form>
      </SectionCard>
      <SectionCard title={`${year}년 공휴일 목록 (${holidays.length}건)`}>
        <div className="divide-y text-sm">
          {holidays.map((h) => (
            <div key={h.shNo} className="flex items-center justify-between py-2">
              <div className="flex items-center gap-2">
                <span className="tabular-nums font-semibold text-red-600">{String(h.shMonth).padStart(2, '0')}-{String(h.shDate).padStart(2, '0')}</span>
                <span>{h.shTitle}</span>
                {!h.shYear && <span className="text-[11px] text-[var(--gw-muted)]">(매년)</span>}
              </div>
              <button
                type="button"
                onClick={async () => {
                  if (!(await confirm('삭제하시겠습니까?'))) return;
                  await api(`/api/admin/holidays/${h.shNo}`, { method: 'DELETE' });
                  load();
                }}
                className="text-red-500 text-xs"
              >
                삭제
              </button>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}

// --- 5. Audit Log ---
export function AdminAuditView() {
  const [auType, setAuType] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ total: number; items: Array<{ auNo: number; userNm: string; auType: string; auContents: string; auIp: string; insertDate: string }> }>({ total: 0, items: [] });

  useEffect(() => {
    const qs = new URLSearchParams({ auType, q, page: String(page), from: '2020-01-01', to: '2099-12-31' });
    api<typeof data>(`/api/admin/audits?${qs}`).then(setData).catch(() => {});
  }, [auType, q, page]);

  return (
    <div className="space-y-4">
      <h1 className="text-[18px] font-semibold">감사 로그</h1>
      <SectionCard>
        <div className="flex flex-wrap gap-2 pb-3 mb-3 border-b">
          <select value={auType} onChange={(e) => { setAuType(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs border rounded-[4px] gw-surface">
            <option value="">전체 유형</option>
            {['로그인', '로그인 실패', '관리', '다운로드', '메시지 열람'].map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <input type="text" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="사용자, 내용, IP 검색" className="px-3 py-1.5 text-xs border rounded-[4px] gw-surface w-64" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b text-[var(--gw-muted)] text-left">
                <th className="py-2 px-3">일시</th>
                <th className="py-2 px-3">유형</th>
                <th className="py-2 px-3">사용자</th>
                <th className="py-2 px-3">내용</th>
                <th className="py-2 px-3">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gw-row-line)]">
              {data.items.map((a) => (
                <tr key={a.auNo}>
                  <td className="py-2 px-3 tabular-nums whitespace-nowrap">{a.insertDate}</td>
                  <td className="py-2 px-3 whitespace-nowrap"><StatusTag label={a.auType} color={a.auType === '로그인 실패' ? '#dc2626' : '#2563eb'} /></td>
                  <td className="py-2 px-3 font-medium whitespace-nowrap">{a.userNm}</td>
                  <td className="py-2 px-3">{a.auContents}</td>
                  <td className="py-2 px-3 font-mono text-[var(--gw-muted)]">{a.auIp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination total={data.total} page={page} pageSize={30} onChange={setPage} />
      </SectionCard>
    </div>
  );
}

// --- 6. Messenger Admin & Two-Admin Audit ---
export function AdminMessengerView({ users }: { users: PublicUser[] }) {
  const { notify } = useFeedback();
  const [config, setConfig] = useState({ retentionDays: 0, recallDays: 30, keepHours: 0, maxMembers: 100, blockedExt: '' });
  const [requests, setRequests] = useState<Array<{ rqNo: number; userNm: string; targetNm: string; fromDate: string; toDate: string; rqReason: string; rqStatus: string; approverNm?: string }>>([]);
  const [reqForm, setReqForm] = useState({ targetNo: 0, fromDate: new Date().toISOString().slice(0, 10), toDate: new Date().toISOString().slice(0, 10), rqKeyword: '', rqReason: '' });
  const [viewedMsgs, setViewedMsgs] = useState<Array<{ mmNo: number; userNm: string; mmContents: string; insertDate: string }> | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ config: typeof config; requests: typeof requests }>('/api/admin/messenger');
    setConfig(r.config);
    setRequests(r.requests);
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-4">
      <h1 className="text-[18px] font-semibold">메신저 관리</h1>
      <SectionCard title="운영 및 파일 보안 설정">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
          <label className="block"><span className="text-xs text-[var(--gw-muted)]">보존 기간(일, 0=무제한)</span><input type="number" value={config.retentionDays} onChange={(e) => setConfig({ ...config, retentionDays: Number(e.target.value) })} className="mt-1 w-full px-3 py-1.5 border rounded-[4px] gw-surface" /></label>
          <label className="block"><span className="text-xs text-[var(--gw-muted)]">회수 보관(일)</span><input type="number" value={config.recallDays} onChange={(e) => setConfig({ ...config, recallDays: Number(e.target.value) })} className="mt-1 w-full px-3 py-1.5 border rounded-[4px] gw-surface" /></label>
          <label className="block"><span className="text-xs text-[var(--gw-muted)]">대화방 최대 인원</span><input type="number" value={config.maxMembers} onChange={(e) => setConfig({ ...config, maxMembers: Number(e.target.value) })} className="mt-1 w-full px-3 py-1.5 border rounded-[4px] gw-surface" /></label>
          <label className="block"><span className="text-xs text-[var(--gw-muted)]">차단 확장자</span><input type="text" value={config.blockedExt} onChange={(e) => setConfig({ ...config, blockedExt: e.target.value })} className="mt-1 w-full px-3 py-1.5 border rounded-[4px] gw-surface font-mono text-xs" /></label>
        </div>
        <div className="flex justify-end mt-3">
          <button type="button" onClick={async () => { await api('/api/admin/messenger/config', { body: config }); notify('저장했습니다.', 'success'); }} className="px-4 py-1.5 rounded-[4px] text-sm font-medium gw-btn-primary">설정 저장</button>
        </div>
      </SectionCard>
      <SectionCard title="감사 열람 신청 (2인 관리자 승인제)">
        <div className="flex flex-wrap gap-2 pb-3 mb-3 border-b text-xs">
          <select value={reqForm.targetNo} onChange={(e) => setReqForm({ ...reqForm, targetNo: Number(e.target.value) })} className="px-2.5 py-1.5 border rounded gw-surface">
            <option value={0}>대상 직원 선택...</option>
            {users.map((u) => <option key={u.userNo} value={u.userNo}>{u.userNm}</option>)}
          </select>
          <input type="date" value={reqForm.fromDate} onChange={(e) => setReqForm({ ...reqForm, fromDate: e.target.value })} className="px-2 py-1.5 border rounded gw-surface" />
          <input type="date" value={reqForm.toDate} onChange={(e) => setReqForm({ ...reqForm, toDate: e.target.value })} className="px-2 py-1.5 border rounded gw-surface" />
          <input type="text" value={reqForm.rqReason} onChange={(e) => setReqForm({ ...reqForm, rqReason: e.target.value })} placeholder="열람 사유 (5자 이상)" className="flex-1 min-w-[160px] px-2.5 py-1.5 border rounded gw-surface" />
          <button
            type="button"
            onClick={async () => {
              try {
                await api('/api/admin/messenger/requests', { body: reqForm });
                notify('열람 신청이 등록되었습니다.', 'success');
                setReqForm({ ...reqForm, rqReason: '' });
                load();
              } catch (e) { notify(e instanceof Error ? e.message : '신청 실패', 'error'); }
            }}
            className="px-3 py-1.5 rounded gw-btn-primary font-medium"
          >
            신청
          </button>
        </div>
        {requests.length === 0 ? <EmptyState text="열람 신청 내역이 없습니다." /> : (
          <div className="divide-y text-xs">
            {requests.map((r) => (
              <div key={r.rqNo} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <b>#{r.rqNo}</b> 신청자 {r.userNm} → 대상 {r.targetNm} ({r.fromDate}~{r.toDate}) · {r.rqReason}
                  <span className="ml-2"><StatusTag label={r.rqStatus === 'A' ? '승인' : r.rqStatus === 'R' ? '반려' : '대기'} color={r.rqStatus === 'A' ? '#16a34a' : r.rqStatus === 'R' ? '#dc2626' : '#d97706'} /></span>
                </div>
                <div className="space-x-1">
                  {r.rqStatus === 'W' && (
                    <>
                      <button type="button" onClick={async () => { try { await api(`/api/admin/messenger/requests/${r.rqNo}/approve`, { body: { decision: 'A' } }); load(); } catch (e) { notify(e instanceof Error ? e.message : '승인 불가', 'error'); } }} className="px-2 py-1 rounded border gw-soft">승인</button>
                      <button type="button" onClick={async () => { try { await api(`/api/admin/messenger/requests/${r.rqNo}/approve`, { body: { decision: 'R' } }); load(); } catch (e) { notify(e instanceof Error ? e.message : '반려 불가', 'error'); } }} className="px-2 py-1 rounded border text-red-600">반려</button>
                    </>
                  )}
                  {r.rqStatus === 'A' && (
                    <button type="button" onClick={async () => { try { const m = await api<{ messages: NonNullable<typeof viewedMsgs> }>(`/api/admin/messenger/requests/${r.rqNo}/messages`); setViewedMsgs(m.messages); } catch (e) { notify(e instanceof Error ? e.message : '열람 불가', 'error'); } }} className="px-2 py-1 rounded gw-btn-primary">메시지 열람</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
      {viewedMsgs && (
        <LayerModal title="열람 결과 (감사 로그 기록됨)" onClose={() => setViewedMsgs(null)} maxWidth={680}>
          {viewedMsgs.length === 0 ? <EmptyState text="조건에 맞는 메시지가 없습니다." /> : (
            <div className="divide-y text-xs">
              {viewedMsgs.map((m) => (
                <div key={m.mmNo} className="py-2">
                  <div className="font-semibold">{m.userNm} · <span className="text-[var(--gw-muted)] tabular-nums">{m.insertDate}</span></div>
                  <div className="mt-0.5">{m.mmContents}</div>
                </div>
              ))}
            </div>
          )}
        </LayerModal>
      )}
    </div>
  );
}

// --- 7. Security Settings ---
export function AdminSecurityView({ siteConfig, onConfigUpdated }: { siteConfig: SiteConfig; onConfigUpdated: (c: SiteConfig) => void }) {
  const { notify } = useFeedback();
  const [otp, setOtp] = useState<'Y' | 'N'>(siteConfig['login.otp'] === 'Y' ? 'Y' : 'N');

  const save = async () => {
    await api('/api/admin/security', { body: { otp } });
    onConfigUpdated({ ...siteConfig, 'login.otp': otp });
    notify('보안 설정을 저장했습니다.', 'success');
  };

  return (
    <div className="space-y-4">
      <h1 className="text-[18px] font-semibold">보안 설정</h1>
      <SectionCard title="전역 2단계 인증 (TOTP)">
        <div className="space-y-3 text-sm">
          <p className="text-xs text-[var(--gw-muted)]">
            활성화하면 개인 설정에서 OTP를 등록한 계정은 로그인 시 6자리 인증 코드를 추가로 입력해야 합니다.
          </p>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={otp === 'Y'} onChange={(e) => setOtp(e.target.checked ? 'Y' : 'N')} />
            2단계 인증 기능 사용
          </label>
          <div>
            <button type="button" onClick={save} className="px-4 py-2 rounded-[4px] text-sm font-medium gw-btn-primary">저장</button>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}

// --- 8. UI Settings ---
export function AdminUiView({ siteConfig, onConfigUpdated }: { siteConfig: SiteConfig; onConfigUpdated: (c: SiteConfig) => void }) {
  const { notify, confirm } = useFeedback();
  const [form, setForm] = useState({ ...siteConfig });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await api<{ config: SiteConfig }>('/api/admin/ui', { body: form });
    onConfigUpdated(r.config);
    notify('화면 설정을 저장하고 즉시 적용했습니다.', 'success');
  };

  const reset = async () => {
    if (!(await confirm('화면 설정을 기본값으로 되돌리시겠습니까?'))) return;
    const r = await api<{ config: SiteConfig }>('/api/admin/ui/reset', { method: 'POST' });
    setForm(r.config);
    onConfigUpdated(r.config);
    notify('기본값으로 복원했습니다.', 'success');
  };

  return (
    <div className="space-y-4">
      <h1 className="text-[18px] font-semibold">화면 · 테마 설정</h1>
      <SectionCard>
        <form onSubmit={save} className="space-y-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block"><span className="text-xs text-[var(--gw-muted)]">사이트 이름</span><input type="text" value={form['ui.name']} onChange={(e) => setForm({ ...form, 'ui.name': e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" /></label>
            <label className="block"><span className="text-xs text-[var(--gw-muted)]">대표 색상</span><div className="flex gap-2 mt-1"><input type="color" value={form['ui.color'] || '#2563eb'} onChange={(e) => setForm({ ...form, 'ui.color': e.target.value })} className="h-10 w-14 border rounded" /><input type="text" value={form['ui.color']} onChange={(e) => setForm({ ...form, 'ui.color': e.target.value })} className="flex-1 px-3 py-2 border rounded-[4px] gw-surface font-mono" /></div></label>
            <label className="block"><span className="text-xs text-[var(--gw-muted)]">테마 모드</span><select value={form['ui.menuTheme']} onChange={(e) => setForm({ ...form, 'ui.menuTheme': e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"><option value="light">라이트 모드</option><option value="dark">다크 모드</option></select></label>
            <label className="block"><span className="text-xs text-[var(--gw-muted)]">글자 크기</span><select value={form['ui.font']} onChange={(e) => setForm({ ...form, 'ui.font': e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"><option value="S">작게 (13px)</option><option value="M">보통 (14px)</option><option value="L">크게 (15px)</option></select></label>
            <label className="block"><span className="text-xs text-[var(--gw-muted)]">목록 행 높이</span><select value={form['ui.list']} onChange={(e) => setForm({ ...form, 'ui.list': e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"><option value="S">조밀</option><option value="M">보통</option><option value="L">여유</option></select></label>
            <label className="block"><span className="text-xs text-[var(--gw-muted)]">로그인 화면 안내 문구</span><input type="text" value={form['ui.login']} onChange={(e) => setForm({ ...form, 'ui.login': e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" /></label>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t">
            <button type="button" onClick={reset} className="px-4 py-2 rounded-[4px] border gw-soft">기본값 복원</button>
            <button type="submit" className="px-5 py-2 rounded-[4px] font-medium gw-btn-primary">적용 및 저장</button>
          </div>
        </form>
      </SectionCard>
    </div>
  );
}

// --- 9. Demo Data Manager ---
export function AdminDemoView({ onChanged }: { onChanged?: () => void }) {
  const { notify, confirm } = useFeedback();

  const run = async (url: string, msg: string, okText: string) => {
    if (!(await confirm(msg))) return;
    await api(url, { method: 'POST' });
    notify(okText, 'success');
    onChanged?.();
  };

  return (
    <div className="space-y-4">
      <h1 className="text-[18px] font-semibold">시연 데이터 관리</h1>
      <SectionCard title="데모 환경 초기화 및 생성">
        <div className="space-y-3 text-sm">
          <p className="text-xs text-[var(--gw-muted)] leading-relaxed">
            시연기술 부서 5개, 직원 20명(demo_emp_01~20), 전자결재·일정·근태·프로젝트·게시판·메신저·메일 샘플 데이터를 한 번에 생성하거나 삭제할 수 있습니다.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => run('/api/admin/demo/generate', '시연용 데모 데이터를 생성하시겠습니까?', '데모 데이터를 생성했습니다.')} className="px-4 py-2 rounded-[4px] font-medium gw-btn-primary">
              데모 데이터 생성
            </button>
            <button type="button" onClick={() => run('/api/admin/demo/delete', '데모 데이터만 삭제하시겠습니까?', '데모 데이터를 삭제했습니다.')} className="px-4 py-2 rounded-[4px] border border-amber-300 text-amber-700">
              데모 데이터 삭제
            </button>
            <button type="button" onClick={() => run('/api/admin/demo/reset-all', '관리자 계정을 제외한 모든 데이터를 초기화하시겠습니까? 이 작업은 되돌릴 수 없습니다.', '모든 데이터를 초기화했습니다.')} className="px-4 py-2 rounded-[4px] border border-red-300 text-red-600">
              전체 초기화 (관리자 유지)
            </button>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
