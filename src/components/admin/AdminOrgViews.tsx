import React, { useCallback, useEffect, useState } from 'react';
import { History, KeyRound, Plus, ShieldOff, Trash2 } from 'lucide-react';
import { api } from '../../api';
import { POS_OPTIONS, type DeptItem, type PublicUser } from '../../types';
import { useFeedback } from '../ui/FeedbackContext';
import { EmptyState, LayerModal, SectionCard, StatusTag } from '../ui/Primitives';

// --- Department Tree Admin ---
export function AdminDeptView({
  users,
  onChanged,
}: {
  users: PublicUser[];
  onChanged?: () => void;
}) {
  const { notify, confirm } = useFeedback();
  const [depts, setDepts] = useState<DeptItem[]>([]);
  const [editing, setEditing] = useState<Partial<DeptItem> | null>(null);

  const load = useCallback(async () => {
    const res = await api<{ depts: DeptItem[] }>('/api/admin/depts');
    setDepts(res.depts);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      await api('/api/admin/depts', { body: editing });
      notify('부서 정보를 저장했습니다.', 'success');
      setEditing(null);
      load();
      onChanged?.();
    } catch (err) {
      notify(err instanceof Error ? err.message : '저장 실패', 'error');
    }
  };

  const remove = async (d: DeptItem) => {
    if (!(await confirm(`'${d.deptNm}' 부서를 삭제하시겠습니까?`))) return;
    try {
      await api(`/api/admin/depts/${d.deptNo}`, { method: 'DELETE' });
      notify('삭제했습니다.', 'success');
      load();
      onChanged?.();
    } catch (err) {
      notify(err instanceof Error ? err.message : '삭제 실패', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-semibold">부서 관리</h1>
          <p className="text-xs text-[var(--gw-muted)] mt-0.5">조직도 계층, 부서 코드 및 부서장 지정</p>
        </div>
        <button
          type="button"
          onClick={() => setEditing({ deptNm: '', deptCd: '', parentNo: depts[0]?.deptNo || null, managerNo: null, sortNo: 0, useFlag: 'Y' })}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] text-sm font-medium gw-btn-primary"
        >
          <Plus className="w-4 h-4" /> 부서 추가
        </button>
      </div>

      <SectionCard>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--gw-line)] gw-soft text-[12px] text-[var(--gw-muted)] text-left">
                <th className="py-2 px-3">부서명</th>
                <th className="py-2 px-3">코드</th>
                <th className="py-2 px-3">상위 부서</th>
                <th className="py-2 px-3">부서장</th>
                <th className="py-2 px-3">인원</th>
                <th className="py-2 px-3">상태</th>
                <th className="py-2 px-3 text-right">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gw-row-line)]">
              {depts.map((d) => (
                <tr key={d.deptNo}>
                  <td className="py-2.5 px-3 font-medium">{d.deptNm}</td>
                  <td className="py-2.5 px-3 font-mono text-xs">{d.deptCd || '-'}</td>
                  <td className="py-2.5 px-3 text-[var(--gw-muted)]">{depts.find((x) => x.deptNo === d.parentNo)?.deptNm || '최상위'}</td>
                  <td className="py-2.5 px-3">{d.managerNm || '-'}</td>
                  <td className="py-2.5 px-3 tabular-nums">{d.memberCount ?? 0}명</td>
                  <td className="py-2.5 px-3">
                    <StatusTag label={d.useFlag === 'Y' ? '사용' : '중지'} color={d.useFlag === 'Y' ? '#16a34a' : '#64748b'} />
                  </td>
                  <td className="py-2.5 px-3 text-right space-x-1.5">
                    <button type="button" onClick={() => setEditing(d)} className="px-2.5 py-1 text-xs border rounded-[4px] gw-soft">수정</button>
                    <button type="button" onClick={() => remove(d)} className="px-2.5 py-1 text-xs border rounded-[4px] text-[#b94a48] border-[#ebccd1]">삭제</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {editing && (
        <LayerModal title={editing.deptNo ? '부서 수정' : '부서 추가'} onClose={() => setEditing(null)} maxWidth={480}>
          <form onSubmit={save} className="space-y-3 text-sm">
            <label className="block">
              <span className="text-xs text-[var(--gw-muted)]">부서명 *</span>
              <input type="text" required value={editing.deptNm || ''} onChange={(e) => setEditing({ ...editing, deptNm: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" />
            </label>
            <label className="block">
              <span className="text-xs text-[var(--gw-muted)]">부서 코드 (결재 문서번호용)</span>
              <input type="text" value={editing.deptCd || ''} onChange={(e) => setEditing({ ...editing, deptCd: e.target.value })} placeholder="예: DEV" className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface font-mono" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-[var(--gw-muted)]">상위 부서</span>
                <select value={editing.parentNo || 0} onChange={(e) => setEditing({ ...editing, parentNo: Number(e.target.value) || null })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
                  <option value={0}>없음 (최상위)</option>
                  {depts.filter((d) => d.deptNo !== editing.deptNo).map((d) => <option key={d.deptNo} value={d.deptNo}>{d.deptNm}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-[var(--gw-muted)]">부서장</span>
                <select value={editing.managerNo || 0} onChange={(e) => setEditing({ ...editing, managerNo: Number(e.target.value) || null })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
                  <option value={0}>미지정</option>
                  {users.map((u) => <option key={u.userNo} value={u.userNo}>{u.userNm} ({u.deptNm})</option>)}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-[var(--gw-muted)]">정렬 순서</span>
                <input type="number" value={editing.sortNo ?? 0} onChange={(e) => setEditing({ ...editing, sortNo: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" />
              </label>
              <label className="block">
                <span className="text-xs text-[var(--gw-muted)]">사용 여부</span>
                <select value={editing.useFlag || 'Y'} onChange={(e) => setEditing({ ...editing, useFlag: e.target.value as 'Y' | 'N' })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
                  <option value="Y">사용</option>
                  <option value="N">중지</option>
                </select>
              </label>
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

// --- User Admin ---
export function AdminUserView({
  depts,
  currentUser,
  onChanged,
}: {
  depts: DeptItem[];
  currentUser: PublicUser;
  onChanged?: () => void;
}) {
  const { notify, confirm } = useFeedback();
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [deptFilter, setDeptFilter] = useState(0);
  const [editing, setEditing] = useState<(Partial<PublicUser> & { password?: string }) | null>(null);
  const [histModal, setHistModal] = useState<{ userNm: string; items: Array<{ uhNo: number; uhType: string; uhBefore: string; uhAfter: string; adminNm: string; insertDate: string }> } | null>(null);
  const [tempPwBox, setTempPwBox] = useState<{ userId: string; tempPassword: string } | null>(null);

  const load = useCallback(async () => {
    const res = await api<{ users: PublicUser[] }>(`/api/admin/users?deptNo=${deptFilter}`);
    setUsers(res.users);
  }, [deptFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const saveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      await api('/api/admin/users', { body: editing });
      notify('사용자 정보를 저장했습니다.', 'success');
      setEditing(null);
      load();
      onChanged?.();
    } catch (err) {
      notify(err instanceof Error ? err.message : '저장 실패', 'error');
    }
  };

  const togglePerm = (code: string) => {
    if (!editing) return;
    const cur = editing.adminPerm || '';
    const next = cur.includes(code) ? cur.replace(code, '') : cur + code;
    setEditing({ ...editing, adminPerm: next });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-semibold">사용자 관리</h1>
          <p className="text-xs text-[var(--gw-muted)] mt-0.5">계정 등록 · 권한 부여 · 비밀번호/OTP 초기화 · 변경 이력</p>
        </div>
        <div className="flex items-center gap-2">
          <select value={deptFilter} onChange={(e) => setDeptFilter(Number(e.target.value))} className="px-3 py-1.5 text-sm border rounded-[4px] gw-surface">
            <option value={0}>전체 부서</option>
            {depts.map((d) => <option key={d.deptNo} value={d.deptNo}>{d.deptNm}</option>)}
          </select>
          <button
            type="button"
            onClick={() => setEditing({ userId: '', userNm: '', deptNo: depts[0]?.deptNo || 1, userPos: '01', userRole: 'U', userStatus: 'A', adminPerm: '', password: '' })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] text-sm font-medium gw-btn-primary"
          >
            <Plus className="w-4 h-4" /> 사용자 등록
          </button>
        </div>
      </div>

      <SectionCard>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--gw-line)] gw-soft text-[12px] text-[var(--gw-muted)] text-left">
                <th className="py-2 px-3">이름 (아이디)</th>
                <th className="py-2 px-3">부서 · 직위</th>
                <th className="py-2 px-3">역할 · 권한</th>
                <th className="py-2 px-3">상태</th>
                <th className="py-2 px-3">보안</th>
                <th className="py-2 px-3 text-right">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gw-row-line)]">
              {users.map((u) => (
                <tr key={u.userNo}>
                  <td className="py-2.5 px-3">
                    <div className="font-medium">{u.userNm}</div>
                    <div className="text-xs text-[var(--gw-muted)] font-mono">{u.userId}</div>
                  </td>
                  <td className="py-2.5 px-3 text-xs">
                    {u.deptNm} · {u.posNm}
                    {u.isConcurrentInDept && <span className="ml-1 text-[10px] text-amber-600">(겸직)</span>}
                  </td>
                  <td className="py-2.5 px-3 text-xs">
                    {u.userRole === 'A' ? '관리자' : u.userRole === 'M' ? '부서장' : '일반'}
                    {u.adminPerm && <span className="ml-1 font-mono text-[11px] gw-text-primary">[{u.adminPerm}]</span>}
                  </td>
                  <td className="py-2.5 px-3">
                    <StatusTag
                      label={u.userStatus === 'A' ? '재직' : u.userStatus === 'P' ? '승인 대기' : '중지'}
                      color={u.userStatus === 'A' ? '#16a34a' : u.userStatus === 'P' ? '#d97706' : '#64748b'}
                    />
                  </td>
                  <td className="py-2.5 px-3 text-xs text-[var(--gw-muted)]">
                    {u.hasOtp ? '2FA' : '-'}{u.isLocked ? ' · 잠김' : ''}
                  </td>
                  <td className="py-2.5 px-3 text-right space-x-1 whitespace-nowrap">
                    {u.userStatus === 'P' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api(`/api/admin/users/${u.userNo}/approve`, { method: 'POST' });
                          notify('승인했습니다.', 'success');
                          load();
                        }}
                        className="px-2 py-1 text-xs rounded gw-btn-primary"
                      >
                        승인
                      </button>
                    )}
                    <button type="button" onClick={() => setEditing({ ...u })} className="px-2 py-1 text-xs border rounded gw-soft">수정</button>
                    <button
                      type="button"
                      title="비밀번호 초기화"
                      onClick={async () => {
                        if (!(await confirm(`${u.userNm}님의 비밀번호를 임시 비밀번호로 초기화하시겠습니까?`))) return;
                        const r = await api<{ tempPassword: string }>(`/api/admin/users/${u.userNo}/reset-password`, { method: 'POST' });
                        setTempPwBox({ userId: u.userId, tempPassword: r.tempPassword });
                      }}
                      className="p-1.5 border rounded gw-soft"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                    </button>
                    {u.hasOtp && (
                      <button
                        type="button"
                        title="OTP 초기화"
                        onClick={async () => {
                          if (!(await confirm(`${u.userNm}님의 2단계 인증을 초기화하시겠습니까?`))) return;
                          await api(`/api/admin/users/${u.userNo}/reset-otp`, { method: 'POST' });
                          notify('초기화했습니다.', 'success');
                          load();
                        }}
                        className="p-1.5 border rounded gw-soft"
                      >
                        <ShieldOff className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      title="변경 이력"
                      onClick={async () => {
                        const r = await api<{ history: NonNullable<typeof histModal>['items'] }>(`/api/admin/users/${u.userNo}/history`);
                        setHistModal({ userNm: u.userNm, items: r.history });
                      }}
                      className="p-1.5 border rounded gw-soft"
                    >
                      <History className="w-3.5 h-3.5" />
                    </button>
                    {u.userNo !== currentUser.userNo && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!(await confirm(`${u.userNm} 계정을 삭제하시겠습니까?`))) return;
                          await api(`/api/admin/users/${u.userNo}`, { method: 'DELETE' });
                          notify('삭제했습니다.', 'success');
                          load();
                          onChanged?.();
                        }}
                        className="p-1.5 border rounded text-red-500 border-red-200"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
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
        <LayerModal title={editing.userNo ? '사용자 수정' : '사용자 등록'} onClose={() => setEditing(null)} maxWidth={560}>
          <form onSubmit={saveUser} className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-[var(--gw-muted)]">아이디 *</span>
                <input type="text" required disabled={Boolean(editing.userNo)} value={editing.userId || ''} onChange={(e) => setEditing({ ...editing, userId: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface disabled:opacity-60" />
              </label>
              <label className="block">
                <span className="text-xs text-[var(--gw-muted)]">이름 *</span>
                <input type="text" required value={editing.userNm || ''} onChange={(e) => setEditing({ ...editing, userNm: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" />
              </label>
            </div>
            {!editing.userNo && (
              <label className="block">
                <span className="text-xs text-[var(--gw-muted)]">초기 비밀번호 * (8자 이상 영문+숫자)</span>
                <input type="password" required value={editing.password || ''} onChange={(e) => setEditing({ ...editing, password: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" />
              </label>
            )}
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-[var(--gw-muted)]">부서</span>
                <select value={editing.deptNo || 1} onChange={(e) => setEditing({ ...editing, deptNo: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
                  {depts.map((d) => <option key={d.deptNo} value={d.deptNo}>{d.deptNm}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-[var(--gw-muted)]">직위</span>
                <select value={editing.userPos || '01'} onChange={(e) => setEditing({ ...editing, userPos: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
                  {POS_OPTIONS.map(([code, nm]) => <option key={code} value={code}>{nm}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-[var(--gw-muted)]">역할</span>
                <select value={editing.userRole || 'U'} onChange={(e) => setEditing({ ...editing, userRole: e.target.value as 'A' | 'M' | 'U' })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
                  <option value="U">일반</option>
                  <option value="M">부서장</option>
                  {currentUser.userRole === 'A' && <option value="A">관리자</option>}
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-[var(--gw-muted)]">상태</span>
                <select value={editing.userStatus || 'A'} onChange={(e) => setEditing({ ...editing, userStatus: e.target.value as 'A' | 'P' | 'I' })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
                  <option value="A">재직</option>
                  <option value="P">승인 대기</option>
                  <option value="I">중지</option>
                </select>
              </label>
            </div>
            {currentUser.userRole === 'A' && editing.userRole !== 'A' && (
              <div>
                <span className="text-xs text-[var(--gw-muted)] block mb-1">부분 관리 권한</span>
                <div className="flex flex-wrap gap-3 text-xs">
                  {([['B', '게시판'], ['O', '조직/사용자'], ['S', '결재양식'], ['T', '근태/연차'], ['R', '자원/공휴일']] as const).map(([c, lbl]) => (
                    <label key={c} className="inline-flex items-center gap-1">
                      <input type="checkbox" checked={(editing.adminPerm || '').includes(c)} onChange={() => togglePerm(c)} /> {lbl} ({c})
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-[var(--gw-muted)]">이메일</span>
                <input type="email" value={editing.workEmail || ''} onChange={(e) => setEditing({ ...editing, workEmail: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" />
              </label>
              <label className="block">
                <span className="text-xs text-[var(--gw-muted)]">입사일</span>
                <input type="date" value={editing.hireDate || ''} onChange={(e) => setEditing({ ...editing, hireDate: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-1.5 rounded-[4px] border gw-soft">취소</button>
              <button type="submit" className="px-4 py-1.5 rounded-[4px] font-medium gw-btn-primary">저장</button>
            </div>
          </form>
        </LayerModal>
      )}

      {tempPwBox && (
        <LayerModal title="임시 비밀번호 발급됨" onClose={() => setTempPwBox(null)} maxWidth={420}>
          <div className="space-y-3 text-sm">
            <p className="text-xs text-[var(--gw-muted)]">
              <b>{tempPwBox.userId}</b> 계정의 임시 비밀번호입니다. 이 창을 닫으면 다시 표시되지 않습니다.
            </p>
            <div className="p-3 rounded-[4px] gw-soft font-mono text-center text-lg font-bold tracking-wider select-all">
              {tempPwBox.tempPassword}
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={() => setTempPwBox(null)} className="px-4 py-1.5 rounded-[4px] gw-btn-primary text-sm">확인</button>
            </div>
          </div>
        </LayerModal>
      )}

      {histModal && (
        <LayerModal title={`${histModal.userNm} · 변경 이력`} onClose={() => setHistModal(null)} maxWidth={560}>
          {histModal.items.length === 0 ? <EmptyState text="변경 이력이 없습니다." /> : (
            <div className="divide-y text-xs">
              {histModal.items.map((h) => (
                <div key={h.uhNo} className="py-2 flex items-center justify-between gap-2">
                  <div><b>{h.uhType}</b>: {h.uhBefore || '-'} → {h.uhAfter || '-'} <span className="text-[var(--gw-muted)]">({h.adminNm})</span></div>
                  <span className="text-[var(--gw-muted)] tabular-nums">{h.insertDate.slice(0, 16)}</span>
                </div>
              ))}
            </div>
          )}
        </LayerModal>
      )}
    </div>
  );
}

// --- Board Group Admin ---
export function AdminBoardGroupView({ onChanged }: { onChanged?: () => void } = {}) {
  const { notify, confirm } = useFeedback();
  const [groups, setGroups] = useState<Array<{
    bgNo: number; bgName: string; bgParent?: number | null; bgUsed: 'Y' | 'N'; bgReadOnly: 'Y' | 'N'; bgReply: 'Y' | 'N'; bgNotice: 'Y' | 'N'; bgDept: 'N' | 'Y' | 'S';
  }>>([]);
  const [editing, setEditing] = useState<Partial<(typeof groups)[number]> | null>(null);

  const load = useCallback(async () => {
    const res = await api<{ groups: typeof groups }>('/api/admin/board-groups');
    setGroups(res.groups);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/admin/board-groups', { body: editing });
      notify('게시판 설정을 저장했습니다.', 'success');
      setEditing(null);
      load();
      onChanged?.();
    } catch (err) {
      notify(err instanceof Error ? err.message : '저장 실패', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-semibold">게시판 관리</h1>
          <p className="text-xs text-[var(--gw-muted)] mt-0.5">게시판 그룹, 공개 범위 및 쓰기 정책</p>
        </div>
        <button
          type="button"
          onClick={() => setEditing({ bgName: '', bgParent: null, bgUsed: 'Y', bgReadOnly: 'N', bgReply: 'Y', bgNotice: 'Y', bgDept: 'N' })}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] text-sm font-medium gw-btn-primary"
        >
          <Plus className="w-4 h-4" /> 게시판 추가
        </button>
      </div>
      <SectionCard>
        <table className="w-full text-[13px] border-collapse">
          <thead>
            <tr className="border-b border-[var(--gw-line)] gw-soft text-[12px] text-[var(--gw-muted)] text-left">
              <th className="py-2 px-3">이름</th>
              <th className="py-2 px-3">범위</th>
              <th className="py-2 px-3">옵션</th>
              <th className="py-2 px-3">상태</th>
              <th className="py-2 px-3 text-right">관리</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--gw-row-line)]">
            {groups.map((g) => (
              <tr key={g.bgNo}>
                <td className="py-2.5 px-3 font-medium">{g.bgName}</td>
                <td className="py-2.5 px-3 text-xs">{g.bgDept === 'Y' ? '부서' : g.bgDept === 'S' ? '지정' : '전사'}</td>
                <td className="py-2.5 px-3 text-xs text-[var(--gw-muted)]">
                  {[g.bgNotice === 'Y' && '공지', g.bgReply === 'Y' && '댓글', g.bgReadOnly === 'Y' && '읽기전용'].filter(Boolean).join(' · ')}
                </td>
                <td className="py-2.5 px-3">
                  <StatusTag label={g.bgUsed === 'Y' ? '사용' : '중지'} color={g.bgUsed === 'Y' ? '#16a34a' : '#64748b'} />
                </td>
                <td className="py-2.5 px-3 text-right space-x-1.5">
                  <button type="button" onClick={() => setEditing(g)} className="px-2.5 py-1 text-xs border rounded-[4px] gw-soft">수정</button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!(await confirm(`'${g.bgName}' 게시판을 삭제하시겠습니까?`))) return;
                      await api(`/api/admin/board-groups/${g.bgNo}`, { method: 'DELETE' });
                      load();
                      onChanged?.();
                    }}
                    className="px-2.5 py-1 text-xs border rounded-[4px] text-[#b94a48] border-[#ebccd1]"
                  >
                    삭제
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </SectionCard>
      {editing && (
        <LayerModal title={editing.bgNo ? '게시판 수정' : '게시판 추가'} onClose={() => setEditing(null)} maxWidth={460}>
          <form onSubmit={save} className="space-y-3 text-sm">
            <label className="block">
              <span className="text-xs text-[var(--gw-muted)]">게시판명 *</span>
              <input type="text" required value={editing.bgName || ''} onChange={(e) => setEditing({ ...editing, bgName: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" />
            </label>
            <label className="block">
              <span className="text-xs text-[var(--gw-muted)]">상위 게시판</span>
              <select
                value={editing.bgParent || 0}
                onChange={(e) => setEditing({ ...editing, bgParent: Number(e.target.value) || null })}
                className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"
              >
                <option value={0}>없음 (최상위)</option>
                {groups.filter((g) => g.bgNo !== editing.bgNo).map((g) => (
                  <option key={g.bgNo} value={g.bgNo}>{g.bgName}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-[var(--gw-muted)]">조회 범위</span>
              <select value={editing.bgDept || 'N'} onChange={(e) => setEditing({ ...editing, bgDept: e.target.value as 'N' | 'Y' | 'S' })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
                <option value="N">전사 공개</option>
                <option value="Y">부서별 분리</option>
              </select>
            </label>
            <div className="flex flex-wrap gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={editing.bgUsed === 'Y'} onChange={(e) => setEditing({ ...editing, bgUsed: e.target.checked ? 'Y' : 'N' })} /> 사용</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={editing.bgNotice === 'Y'} onChange={(e) => setEditing({ ...editing, bgNotice: e.target.checked ? 'Y' : 'N' })} /> 공지 허용</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={editing.bgReply === 'Y'} onChange={(e) => setEditing({ ...editing, bgReply: e.target.checked ? 'Y' : 'N' })} /> 댓글 허용</label>
              <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={editing.bgReadOnly === 'Y'} onChange={(e) => setEditing({ ...editing, bgReadOnly: e.target.checked ? 'Y' : 'N' })} /> 읽기전용(관리자만 작성)</label>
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
