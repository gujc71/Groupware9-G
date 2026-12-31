import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BookmarkCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  FilePlus,
  Paperclip,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { api } from '../../api';
import {
  SIGN_STATUS,
  formatBytes,
  type DeptItem,
  type PublicUser,
  type RouteKey,
  type SignFieldDef,
} from '../../types';
import { useFeedback } from '../ui/FeedbackContext';
import { EmptyState, LayerModal, Pagination, SectionCard, StatusTag } from '../ui/Primitives';
import { RichEditor, SafeHtml } from '../ui/RichEditor';
import { UserAutocomplete, UserMultiPickerModal } from '../ui/Pickers';

interface SignDocType {
  dtNo: number;
  dtTitle: string;
  dtContents: string;
  dtKind: 'G' | 'V' | 'E' | 'R';
  dtPathLock: 'Y' | 'N';
  dtArbPos: string;
  dtDeptOpen: 'Y' | 'N';
  dtFields: SignFieldDef[];
}

interface SignDocSummary {
  docNo: number;
  docNum: string;
  docTitle: string;
  docStatus: string;
  docStep: number;
  docTypeNm: string;
  dtKind: string;
  draftNm: string;
  deptNm: string;
  amount: number;
  version: number;
  fileCount: number;
  insertDate: string;
  finishDate: string;
  isMyTurn: boolean;
  receiveStatus: string;
}

interface SignDocDetail {
  docNo: number;
  docNum?: string;
  docTitle: string;
  docContents: string;
  docStatus: string;
  docStep: number;
  dtNo: number;
  docTypeNm: string;
  dtKind: string;
  userNo: number;
  draftNm: string;
  deptNo: number;
  deptNm: string;
  amount: number;
  version: number;
  insertDate: string;
  draftDate?: string;
  finishDate?: string;
  docFields: SignFieldDef[];
  docValues: Record<string, unknown>;
  files: Array<{ fileNo: number; fileName: string; fileSize: number; storedData?: string }>;
  signs: Array<{
    ssNo: number;
    ssStep: number;
    ssType: '0' | '1' | '2' | '4' | '5';
    ssResult: '0' | '1' | '2' | '3' | '4';
    ssComment?: string;
    signDate?: string;
    userNo: number;
    signerNm: string;
    signerDept: string;
    signUserNm?: string;
  }>;
  refs: Array<{ userNo: number; userNm: string; deptNm: string; srType: '3' | '5'; readDate?: string }>;
  receives: Array<{ deptNo: number; deptNm: string; rcStatus: '0' | '1' | '2' | '3' | '4'; userNm?: string; rcComment?: string; rcDate?: string }>;
  history: Array<{ shNo: number; shUserNm: string; shAction: string; shComment?: string; insertDate: string }>;
}

const SS_TYPE_LABEL: Record<string, string> = { '0': '기안', '1': '결재(검토)', '2': '결재', '4': '합의(병렬)', '5': '전결' };
const SS_RES_LABEL: Record<string, { label: string; color: string }> = {
  '0': { label: '대기', color: '#64748b' },
  '1': { label: '승인', color: '#16a34a' },
  '2': { label: '반려', color: '#dc2626' },
  '3': { label: '전결', color: '#2563eb' },
  '4': { label: '생략', color: '#94a3b8' },
};
const RC_STATUS_LABEL: Record<string, string> = { '0': '대기', '1': '미접수', '2': '접수', '3': '완료', '4': '반송' };

export function SignView({
  mode,
  currentUser,
  users,
  depts,
  openDocNo,
  preferredKind,
  onClearOpen,
  onNavigate,
  onRefreshBadges,
  onShareMessenger,
}: {
  mode: RouteKey;
  currentUser: PublicUser;
  users: PublicUser[];
  depts: DeptItem[];
  openDocNo?: number | null;
  preferredKind?: string;
  onClearOpen?: () => void;
  onNavigate: (r: RouteKey) => void;
  onRefreshBadges?: () => void;
  onShareMessenger?: (title: string, url: string) => void;
}) {
  const { notify } = useFeedback();
  const [docTypes, setDocTypes] = useState<SignDocType[]>([]);
  const [draftType, setDraftType] = useState<SignDocType | null>(null);
  const [editingDoc, setEditingDoc] = useState<SignDocDetail | null>(null);
  const [readingDocNo, setReadingDocNo] = useState<number | null>(null);

  useEffect(() => {
    api<{ docTypes: SignDocType[] }>('/api/sign/doctypes')
      .then((res) => {
        setDocTypes(res.docTypes);
        if (preferredKind && mode === 'signDraftTypeSelect') {
          const found = res.docTypes.find((t) => t.dtKind === preferredKind);
          if (found) setDraftType(found);
        }
      })
      .catch((e) => notify(e instanceof Error ? e.message : '양식을 불러오지 못했습니다.', 'error'));
  }, [notify, preferredKind, mode]);

  useEffect(() => {
    if (openDocNo) {
      setReadingDocNo(openDocNo);
      onClearOpen?.();
    }
  }, [openDocNo, onClearOpen]);

  const tabMap: Record<string, string> = {
    signDraftList: 'draft',
    signApprovalList: 'approval',
    signReferenceList: 'reference',
    signReceiveList: 'receive',
    signDeptList: 'dept',
    adminSignDocList: 'admin',
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-[18px] font-semibold">전자결재</h1>
          <p className="text-xs text-[var(--gw-muted)] mt-0.5">기안 · 결재 · 합의 · 대결 · 수신 처리</p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('signDraftTypeSelect')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] text-sm font-medium gw-btn-primary"
        >
          <FilePlus className="w-4 h-4" /> 새 기안 작성
        </button>
      </div>

      {mode === 'signDraftTypeSelect' && (
        <SectionCard title="결재 양식 선택">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {docTypes.map((dt) => (
              <button
                key={dt.dtNo}
                type="button"
                onClick={() => {
                  setEditingDoc(null);
                  setDraftType(dt);
                }}
                className="p-4 rounded-[4px] border gw-surface hover:border-[var(--gw-primary)] text-left transition-colors"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="font-semibold text-sm">{dt.dtTitle}</span>
                  <StatusTag
                    label={dt.dtKind === 'V' ? '휴가' : dt.dtKind === 'E' ? '지출' : dt.dtKind === 'R' ? '보고' : '일반'}
                    color={dt.dtKind === 'V' ? '#7e57c2' : dt.dtKind === 'E' ? '#d97706' : '#2563eb'}
                  />
                </div>
                <div className="text-xs text-[var(--gw-muted)]">
                  입력 항목 {dt.dtFields.length}개 · {dt.dtPathLock === 'Y' ? '결재선 고정' : '자유 결재선'}
                </div>
              </button>
            ))}
          </div>
        </SectionCard>
      )}

      {mode === 'signAbsenceList' && <AbsencePanel currentUser={currentUser} users={users} />}

      {tabMap[mode] && (
        <SignListPanel
          tab={tabMap[mode]}
          docTypes={docTypes}
          onOpenDoc={setReadingDocNo}
          onRefreshBadges={onRefreshBadges}
        />
      )}

      {(draftType || editingDoc) && (
        <SignDraftLayer
          docType={draftType || docTypes.find((t) => t.dtNo === editingDoc?.dtNo) || docTypes[0]}
          initialDoc={editingDoc}
          users={users}
          depts={depts}
          onClose={() => {
            setDraftType(null);
            setEditingDoc(null);
          }}
          onSaved={(docNo) => {
            setDraftType(null);
            setEditingDoc(null);
            setReadingDocNo(docNo);
            onRefreshBadges?.();
          }}
        />
      )}

      {readingDocNo && (
        <SignReadLayer
          docNo={readingDocNo}
          onClose={() => setReadingDocNo(null)}
          onEdit={(doc) => {
            setReadingDocNo(null);
            setEditingDoc(doc);
          }}
          onRedraft={(doc) => {
            setReadingDocNo(null);
            setEditingDoc({ ...doc, docNo: 0, docStatus: '0', docTitle: `[재기안] ${doc.docTitle}`.slice(0, 50) });
          }}
          onChanged={() => onRefreshBadges?.()}
          onShareMessenger={onShareMessenger}
        />
      )}
    </div>
  );
}

function SignListPanel({
  tab,
  docTypes,
  onOpenDoc,
  onRefreshBadges,
}: {
  tab: string;
  docTypes: SignDocType[];
  onOpenDoc: (docNo: number) => void;
  onRefreshBadges?: () => void;
}) {
  const { notify, confirm } = useFeedback();
  const [status, setStatus] = useState(tab === 'approval' ? 'pending' : '');
  const [dtNo, setDtNo] = useState(0);
  const [q, setQ] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<SignDocSummary[]>([]);
  const [checked, setChecked] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ tab, status, dtNo: String(dtNo), q, page: String(page), pageSize: '15' });
      const res = await api<{ total: number; items: SignDocSummary[] }>(`/api/sign/docs?${qs}`);
      setTotal(res.total);
      setItems(res.items);
      setChecked([]);
    } catch (e) {
      notify(e instanceof Error ? e.message : '문서 목록을 불러오지 못했습니다.', 'error');
    }
  }, [tab, status, dtNo, q, page, notify]);

  useEffect(() => {
    setStatus(tab === 'approval' ? 'pending' : '');
    setPage(1);
  }, [tab]);

  useEffect(() => {
    load();
  }, [load]);

  const batchApprove = async () => {
    if (!checked.length) return;
    if (!(await confirm(`선택한 ${checked.length}건을 일괄 승인하시겠습니까?`))) return;
    try {
      const res = await api<{ message: string }>('/api/sign/batch-approve', { body: { docs: checked } });
      notify(res.message, 'success');
      load();
      onRefreshBadges?.();
    } catch (e) {
      notify(e instanceof Error ? e.message : '일괄 승인 실패', 'error');
    }
  };

  const tabTitles: Record<string, string> = {
    draft: '기안 문서함',
    approval: '결재 문서함',
    reference: '참조 · 공람함',
    receive: '수신 문서함',
    dept: '부서 문서함',
    admin: '전체 결재 문서 관리',
  };

  return (
    <SectionCard title={tabTitles[tab] || '결재 문서함'}>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-3 mb-3 border-b">
        <div className="flex flex-wrap items-center gap-2">
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="px-2.5 py-1.5 text-xs border rounded-[4px] gw-surface">
            <option value="">전체 상태</option>
            {tab === 'approval' && <option value="pending">내 결재 대기</option>}
            <option value="ongoing">진행 중</option>
            <option value="4">결재 완료</option>
            <option value="3">반려</option>
            {tab === 'draft' && <option value="0">임시저장</option>}
          </select>
          <select value={dtNo} onChange={(e) => { setDtNo(Number(e.target.value)); setPage(1); }} className="px-2.5 py-1.5 text-xs border rounded-[4px] gw-surface">
            <option value={0}>전체 양식</option>
            {docTypes.map((t) => <option key={t.dtNo} value={t.dtNo}>{t.dtTitle}</option>)}
          </select>
          {tab === 'approval' && checked.length > 0 && (
            <button type="button" onClick={batchApprove} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded-[4px] gw-btn-primary font-medium">
              <Check className="w-3.5 h-3.5" /> 일괄 승인 ({checked.length})
            </button>
          )}
        </div>

        <form onSubmit={(e) => { e.preventDefault(); setQ(searchInput); setPage(1); }} className="flex items-center gap-1.5">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--gw-muted)]" />
            <input type="text" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="제목, 문서번호, 기안자" className="w-full pl-8 pr-3 py-1.5 text-xs border rounded-[4px] gw-surface" />
          </div>
          <button type="submit" className="px-2.5 py-1.5 text-xs border rounded-[4px] gw-soft">검색</button>
        </form>
      </div>

      {items.length === 0 ? (
        <EmptyState text="표시할 문서가 없습니다." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--gw-line)] gw-soft text-[12px] text-[var(--gw-muted)] text-left">
                {tab === 'approval' && <th className="py-2 px-2 w-8" />}
                <th className="py-2 px-3 font-medium">상태</th>
                <th className="py-2 px-3 font-medium">양식</th>
                <th className="py-2 px-3 font-medium">제목</th>
                <th className="py-2 px-3 font-medium">기안자 · 부서</th>
                <th className="py-2 px-3 font-medium">금액</th>
                <th className="py-2 px-3 font-medium">기안일</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gw-row-line)]">
              {items.map((d) => {
                const st = SIGN_STATUS[d.docStatus] || SIGN_STATUS['0'];
                const token = `${d.docNo}:${d.version}`;
                return (
                  <tr key={d.docNo} onClick={() => onOpenDoc(d.docNo)} className="cursor-pointer hover:bg-[var(--gw-soft)]/70">
                    {tab === 'approval' && (
                      <td className="py-2 px-2" onClick={(e) => e.stopPropagation()}>
                        {d.isMyTurn && (
                          <input
                            type="checkbox"
                            checked={checked.includes(token)}
                            onChange={(e) => setChecked((prev) => (e.target.checked ? [...prev, token] : prev.filter((x) => x !== token)))}
                          />
                        )}
                      </td>
                    )}
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <StatusTag label={tab === 'receive' && d.receiveStatus ? RC_STATUS_LABEL[d.receiveStatus] : st.label} color={st.color} />
                    </td>
                    <td className="py-2.5 px-3 text-xs text-[var(--gw-muted)] whitespace-nowrap">{d.docTypeNm}</td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium truncate max-w-[320px]">{d.docTitle}</span>
                        {d.fileCount > 0 && <Paperclip className="w-3.5 h-3.5 text-[var(--gw-muted)] shrink-0" />}
                      </div>
                      {d.docNum && <div className="text-[11px] text-[var(--gw-muted)] tabular-nums">{d.docNum}</div>}
                    </td>
                    <td className="py-2.5 px-3 text-xs whitespace-nowrap">{d.draftNm} · {d.deptNm}</td>
                    <td className="py-2.5 px-3 text-xs tabular-nums whitespace-nowrap">{d.amount ? `${d.amount.toLocaleString()}원` : '-'}</td>
                    <td className="py-2.5 px-3 text-xs text-[var(--gw-muted)] tabular-nums whitespace-nowrap">{d.insertDate}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination total={total} page={page} pageSize={15} onChange={setPage} />
    </SectionCard>
  );
}

function SignDraftLayer({
  docType,
  initialDoc,
  users,
  depts,
  onClose,
  onSaved,
}: {
  docType: SignDocType;
  initialDoc: SignDocDetail | null;
  users: PublicUser[];
  depts: DeptItem[];
  onClose: () => void;
  onSaved: (docNo: number) => void;
}) {
  const { notify, prompt } = useFeedback();
  const [docTitle, setDocTitle] = useState(initialDoc?.docTitle || '');
  const [docContents, setDocContents] = useState(initialDoc?.docContents || docType.dtContents || '');
  const [values, setValues] = useState<Record<string, unknown>>(initialDoc?.docValues || {});
  const [signers, setSigners] = useState<Array<{ userNo: number; userNm: string; deptNm: string; ssType: '1' | '2' | '4' }>>(
    initialDoc
      ? initialDoc.signs.filter((s) => s.ssStep > 0).map((s) => ({ userNo: s.userNo, userNm: s.signerNm, deptNm: s.signerDept, ssType: s.ssType === '1' || s.ssType === '4' ? s.ssType : '2' }))
      : []
  );
  const [refs, setRefs] = useState<Array<{ userNo: number; userNm: string; srType: '3' | '5' }>>(
    initialDoc ? initialDoc.refs.map((r) => ({ userNo: r.userNo, userNm: r.userNm, srType: r.srType })) : []
  );
  const [receives, setReceives] = useState<number[]>(initialDoc ? initialDoc.receives.map((r) => r.deptNo) : []);
  const [files, setFiles] = useState<Array<{ fileName: string; mimeType: string; fileSize: number; storedData: string }>>([]);
  const [savedPaths, setSavedPaths] = useState<Array<{ spNo: number; spTitle: string; spSignPath: string }>>([]);
  const [showPaths, setShowPaths] = useState(false);
  const [showSignerPicker, setShowSignerPicker] = useState(false);

  const calcAmount = () => {
    const amtField = docType.dtFields.find((f) => f.role === 'amount');
    if (!amtField) return 0;
    if (amtField.type === 'calc') {
      return (amtField.refs || []).reduce((acc, ref) => {
        if (ref.includes('.')) {
          const [tId, cId] = ref.split('.');
          const rows = (values[tId] as Array<Record<string, unknown>>) || [];
          return acc + rows.reduce((s, r) => s + Number(r[cId] || 0), 0);
        }
        return acc + Number(values[ref] || 0);
      }, 0);
    }
    return Number(values[amtField.id] || 0);
  };

  // Load auto approval path when creating a new doc
  useEffect(() => {
    if (initialDoc) return;
    api<{ line: Array<{ userNo: number; userNm: string; deptNm: string; ssType: '1' | '2' | '4' }> }>(
      `/api/sign/auto-path?dtNo=${docType.dtNo}&amount=${calcAmount()}`
    )
      .then((res) => {
        if (res.line.length > 0 && signers.length === 0) setSigners(res.line);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docType.dtNo]);

  useEffect(() => {
    api<{ paths: typeof savedPaths }>('/api/sign/paths').then((r) => setSavedPaths(r.paths)).catch(() => {});
  }, []);

  const saveCurrentPath = async () => {
    if (signers.length === 0) {
      notify('먼저 결재자를 1명 이상 지정해주세요.', 'info');
      return;
    }
    const title = await prompt('저장할 결재선 이름을 입력하세요', '', '예: 기본 결재선');
    if (!title?.trim()) return;
    const spSignPath = signers.map((s) => `${s.userNo}:${s.ssType}`).join(',');
    await api('/api/sign/paths', { body: { spTitle: title.trim(), spSignPath } });
    const r = await api<{ paths: typeof savedPaths }>('/api/sign/paths');
    setSavedPaths(r.paths);
    notify('결재선을 저장했습니다.', 'success');
  };

  const applyPath = (spSignPath: string) => {
    const next = spSignPath
      .split(',')
      .map((p) => {
        const [uNo, st] = p.split(':');
        const u = users.find((x) => x.userNo === Number(uNo));
        return u ? { userNo: u.userNo, userNm: u.userNm, deptNm: u.deptNm, ssType: (st === '1' || st === '4' ? st : '2') as '1' | '2' | '4' } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    setSigners(next);
    setShowPaths(false);
  };

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    for (const file of Array.from(e.target.files || []).slice(0, 5)) {
      if (file.size > 2 * 1024 * 1024) {
        notify(`${file.name}: 2MB 이하만 첨부 가능합니다.`, 'error');
        continue;
      }
      const dataUrl = await new Promise<string>((resolve) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ''));
        r.readAsDataURL(file);
      });
      setFiles((prev) => [...prev, { fileName: file.name, mimeType: file.type, fileSize: file.size, storedData: dataUrl }]);
    }
    e.target.value = '';
  };

  const submit = async (doSubmit: boolean) => {
    try {
      const res = await api<{ docNo: number }>('/api/sign/docs', {
        body: {
          docNo: initialDoc?.docNo || 0,
          dtNo: docType.dtNo,
          submit: doSubmit,
          docTitle,
          docContents,
          docValues: values,
          signers: signers.map((s) => ({ userNo: s.userNo, ssType: s.ssType })),
          refs: refs.map((r) => ({ userNo: r.userNo, srType: r.srType })),
          receives,
          files,
        },
      });
      notify(doSubmit ? '문서를 상신했습니다.' : '임시 저장했습니다.', 'success');
      onSaved(res.docNo);
    } catch (e) {
      notify(e instanceof Error ? e.message : '저장 실패', 'error');
    }
  };

  return (
    <LayerModal title={`${docType.dtTitle} 작성`} onClose={onClose} maxWidth={1040}>
      <div className="space-y-5 text-sm">
        <label className="block">
          <span className="text-xs text-[var(--gw-muted)]">제목 * (최대 50자)</span>
          <input
            type="text"
            maxLength={50}
            value={docTitle}
            onChange={(e) => setDocTitle(e.target.value)}
            placeholder="결재 문서 제목을 입력하세요"
            className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface font-medium"
          />
        </label>

        {/* Signer line */}
        <div className="p-3.5 rounded-[4px] border gw-soft space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold">결재선 지정 ({signers.length}명)</span>
              {docType.dtPathLock === 'Y' && (
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200">
                  고정 결재선 양식
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {docType.dtPathLock !== 'Y' && (
                <button
                  type="button"
                  onClick={() => setShowSignerPicker(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-[4px] gw-btn-primary"
                >
                  <UserPlus className="w-3.5 h-3.5" /> 결재자 추가
                </button>
              )}
              <button type="button" onClick={() => setShowPaths(true)} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border rounded-[4px] gw-surface">
                <BookmarkCheck className="w-3.5 h-3.5" /> 저장된 결재선
              </button>
              <button type="button" onClick={saveCurrentPath} className="px-2.5 py-1 text-xs border rounded-[4px] gw-surface">
                현재 결재선 저장
              </button>
            </div>
          </div>
          {docType.dtPathLock !== 'Y' && (
            <UserAutocomplete
              users={users}
              placeholder="결재자 이름·부서 검색 또는 클릭하여 선택..."
              onSelect={(u) => {
                if (!signers.some((s) => s.userNo === u.userNo)) {
                  setSigners((prev) => [...prev, { userNo: u.userNo, userNm: u.userNm, deptNm: u.deptNm, ssType: '2' }]);
                }
              }}
            />
          )}
          {signers.length === 0 ? (
            <div className="px-3 py-3 rounded-[4px] border border-dashed text-xs text-[var(--gw-muted)] text-center bg-white/60 dark:bg-slate-900/30">
              {docType.dtPathLock === 'Y'
                ? '지정된 고정 결재선이 없습니다. 관리자에게 문의하세요.'
                : '결재자가 지정되지 않았습니다. 위 \'결재자 추가\' 버튼 또는 검색창에서 결재선을 등록하세요.'}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {signers.map((s, idx) => (
                <div key={s.userNo} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] border gw-surface text-xs">
                  <span className="text-[var(--gw-muted)] tabular-nums font-semibold">{idx + 1}.</span>
                  <span className="font-medium">{s.userNm}</span>
                  <span className="text-[var(--gw-muted)]">({s.deptNm})</span>
                  <select
                    value={s.ssType}
                    disabled={docType.dtPathLock === 'Y'}
                    onChange={(e) => setSigners(signers.map((x, i) => (i === idx ? { ...x, ssType: e.target.value as '1' | '2' | '4' } : x)))}
                    className="px-1.5 py-0.5 border rounded gw-soft text-[11px]"
                  >
                    <option value="2">결재</option>
                    <option value="1">검토</option>
                    <option value="4">합의(병렬)</option>
                  </select>
                  {docType.dtPathLock !== 'Y' && (
                    <div className="inline-flex items-center">
                      <button
                        type="button"
                        disabled={idx === 0}
                        title="앞으로 이동"
                        onClick={() => {
                          const next = [...signers];
                          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                          setSigners(next);
                        }}
                        className="p-0.5 disabled:opacity-30 hover:text-[var(--gw-primary)]"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === signers.length - 1}
                        title="뒤로 이동"
                        onClick={() => {
                          const next = [...signers];
                          [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                          setSigners(next);
                        }}
                        className="p-0.5 disabled:opacity-30 hover:text-[var(--gw-primary)]"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" title="제거" onClick={() => setSigners(signers.filter((_, i) => i !== idx))} className="p-0.5 ml-0.5 hover:text-red-500">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Dynamic form fields */}
        {docType.dtFields.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-[4px] border gw-surface">
            {docType.dtFields.map((f) => (
              <DynamicFieldInput
                key={f.id}
                field={f}
                values={values}
                setValues={setValues}
                users={users}
                depts={depts}
              />
            ))}
          </div>
        )}

        {/* Body editor */}
        <div>
          <span className="text-xs text-[var(--gw-muted)] block mb-1">본문 내용</span>
          <RichEditor value={docContents} onChange={setDocContents} minHeight={200} />
        </div>

        {/* Refs & Receive Depts */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3 rounded-[4px] border gw-soft space-y-2">
            <span className="text-xs font-semibold flex items-center gap-1"><UserPlus className="w-3.5 h-3.5" /> 참조 · 공람</span>
            <UserAutocomplete
              users={users}
              placeholder="참조자 검색..."
              onSelect={(u) => {
                if (!refs.some((r) => r.userNo === u.userNo)) setRefs((prev) => [...prev, { userNo: u.userNo, userNm: u.userNm, srType: '3' }]);
              }}
            />
            <div className="flex flex-wrap gap-1.5">
              {refs.map((r, idx) => (
                <span key={r.userNo} className="inline-flex items-center gap-1 px-2 py-1 rounded border gw-surface text-xs">
                  {r.userNm}
                  <select
                    value={r.srType}
                    onChange={(e) => setRefs(refs.map((x, i) => (i === idx ? { ...x, srType: e.target.value as '3' | '5' } : x)))}
                    className="text-[11px] bg-transparent outline-none"
                  >
                    <option value="3">참조</option>
                    <option value="5">공람</option>
                  </select>
                  <button type="button" onClick={() => setRefs(refs.filter((_, i) => i !== idx))}><X className="w-3 h-3" /></button>
                </span>
              ))}
            </div>
          </div>
          <div className="p-3 rounded-[4px] border gw-soft space-y-2">
            <span className="text-xs font-semibold block">수신 부서</span>
            <select
              defaultValue=""
              onChange={(e) => {
                const dn = Number(e.target.value);
                if (dn && !receives.includes(dn)) setReceives([...receives, dn]);
                e.target.value = '';
              }}
              className="w-full px-2.5 py-1.5 text-xs border rounded-[4px] gw-surface"
            >
              <option value="">수신 부서 추가...</option>
              {depts.map((d) => <option key={d.deptNo} value={d.deptNo}>{d.deptNm}</option>)}
            </select>
            <div className="flex flex-wrap gap-1.5">
              {receives.map((dn) => (
                <span key={dn} className="inline-flex items-center gap-1 px-2 py-1 rounded border gw-surface text-xs">
                  {depts.find((d) => d.deptNo === dn)?.deptNm || dn}
                  <button type="button" onClick={() => setReceives(receives.filter((x) => x !== dn))}><X className="w-3 h-3" /></button>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Attachments */}
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] border gw-soft text-xs cursor-pointer">
            <Paperclip className="w-3.5 h-3.5" /> 파일 첨부
            <input type="file" multiple className="hidden" onChange={handleFiles} />
          </label>
          {files.map((f, idx) => (
            <span key={idx} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--gw-soft)] text-xs">
              {f.fileName} ({formatBytes(f.fileSize)})
              <button type="button" onClick={() => setFiles(files.filter((_, i) => i !== idx))}><X className="w-3 h-3" /></button>
            </span>
          ))}
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-[4px] border gw-soft">취소</button>
          <button type="button" onClick={() => submit(false)} className="px-4 py-2 rounded-[4px] border gw-surface">임시저장</button>
          <button type="button" onClick={() => submit(true)} className="px-5 py-2 rounded-[4px] font-medium gw-btn-primary">결재 상신</button>
        </div>
      </div>

      {showPaths && (
        <LayerModal title="저장된 결재선" onClose={() => setShowPaths(false)} maxWidth={460}>
          {savedPaths.length === 0 ? (
            <EmptyState text="저장된 결재선이 없습니다." />
          ) : (
            <div className="divide-y divide-[var(--gw-row-line)]">
              {savedPaths.map((p) => (
                <div key={p.spNo} className="flex items-center justify-between py-2.5 text-sm">
                  <button type="button" onClick={() => applyPath(p.spSignPath)} className="font-medium gw-text-primary hover:underline text-left">
                    {p.spTitle}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api(`/api/sign/paths/${p.spNo}`, { method: 'DELETE' });
                      setSavedPaths(savedPaths.filter((x) => x.spNo !== p.spNo));
                    }}
                    className="p-1 text-red-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </LayerModal>
      )}
      {showSignerPicker && (
        <UserMultiPickerModal
          title="결재자 선택"
          depts={depts}
          users={users}
          initialSelected={signers.map((s) => s.userNo)}
          onClose={() => setShowSignerPicker(false)}
          onConfirm={(selectedNos) => {
            const existingMap = new Map(signers.map((s) => [s.userNo, s]));
            const next = selectedNos
              .map((uNo) => {
                const prev = existingMap.get(uNo);
                if (prev) return prev;
                const u = users.find((x) => x.userNo === uNo);
                return u ? { userNo: u.userNo, userNm: u.userNm, deptNm: u.deptNm, ssType: '2' as const } : null;
              })
              .filter((x): x is NonNullable<typeof x> => Boolean(x));
            setSigners(next);
            setShowSignerPicker(false);
          }}
        />
      )}
    </LayerModal>
  );
}

function DynamicFieldInput({
  field,
  values,
  setValues,
  users,
  depts,
}: {
  field: SignFieldDef;
  values: Record<string, unknown>;
  setValues: React.Dispatch<React.SetStateAction<Record<string, unknown>>>;
  users: PublicUser[];
  depts: DeptItem[];
}) {
  if (field.condId && field.condVal && String(values[field.condId] ?? '') !== field.condVal) {
    return null;
  }
  const colSpan = field.width === 'F' || field.type === 'table' || field.type === 'textarea' || field.type === 'note' ? 'sm:col-span-2' : '';
  const val = values[field.id];
  const set = (v: unknown) => setValues((prev) => ({ ...prev, [field.id]: v }));

  if (field.type === 'note') {
    return <div className={`${colSpan} text-xs text-[var(--gw-muted)] p-2.5 rounded-[4px] gw-soft`}>{field.label}{field.help ? ` — ${field.help}` : ''}</div>;
  }

  if (field.type === 'calc') {
    const refs = field.refs || [];
    let total = field.formula === 'mul' && refs.length > 0 ? 1 : 0;
    for (const ref of refs) {
      let n = 0;
      if (ref.includes('.')) {
        const [tId, cId] = ref.split('.');
        const rows = (values[tId] as Array<Record<string, unknown>>) || [];
        n = rows.reduce((s, r) => s + Number(r[cId] || 0), 0);
      } else {
        n = Number(values[ref] || 0);
      }
      total = field.formula === 'mul' ? total * n : total + n;
    }
    return (
      <div className={colSpan}>
        <span className="text-xs text-[var(--gw-muted)]">{field.label}</span>
        <div className="mt-1 px-3 py-2 border rounded-[4px] gw-soft font-semibold tabular-nums">{Math.round(total).toLocaleString()}</div>
      </div>
    );
  }

  if (field.type === 'table' && field.columns) {
    const rows = (Array.isArray(val) ? val : [{}]) as Array<Record<string, unknown>>;
    const updateCell = (rIdx: number, colId: string, cellVal: unknown) => {
      const next = rows.map((row, idx) => (idx === rIdx ? { ...row, [colId]: cellVal } : row));
      set(next);
    };
    return (
      <div className={`${colSpan} space-y-2`}>
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[var(--gw-muted)]">{field.label}{field.required ? ' *' : ''}</span>
          <button type="button" onClick={() => set([...rows, {}])} className="inline-flex items-center gap-1 text-xs gw-text-primary hover:underline">
            <Plus className="w-3 h-3" /> 행 추가
          </button>
        </div>
        <div className="overflow-x-auto border rounded-[4px]">
          <table className="w-full text-xs border-collapse">
            <thead className="gw-soft">
              <tr>
                {field.columns.map((c) => <th key={c.id} className="p-2 border text-left font-medium">{c.label}</th>)}
                <th className="p-2 border w-10" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {field.columns!.map((c) => {
                    if (c.type === 'calc') {
                      const v = (c.refs || []).reduce((p, ref) => p * Number(row[ref] || 0), 1);
                      return <td key={c.id} className="p-1.5 border text-right tabular-nums gw-soft font-medium">{Math.round(v).toLocaleString()}</td>;
                    }
                    return (
                      <td key={c.id} className="p-1 border">
                        {c.type === 'select' ? (
                          <select value={String(row[c.id] ?? '')} onChange={(e) => updateCell(rIdx, c.id, e.target.value)} className="w-full px-1.5 py-1 bg-transparent outline-none">
                            <option value="">선택</option>
                            {(c.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                          </select>
                        ) : (
                          <input
                            type={c.type === 'number' || c.type === 'amount' ? 'number' : c.type === 'date' ? 'date' : 'text'}
                            value={String(row[c.id] ?? '')}
                            onChange={(e) => updateCell(rIdx, c.id, e.target.value)}
                            className="w-full px-1.5 py-1 bg-transparent outline-none tabular-nums"
                          />
                        )}
                      </td>
                    );
                  })}
                  <td className="p-1 border text-center">
                    <button type="button" onClick={() => set(rows.filter((_, i) => i !== rIdx))} className="text-red-500 p-0.5"><X className="w-3.5 h-3.5" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <label className={`block ${colSpan}`}>
      <span className="text-xs text-[var(--gw-muted)]">{field.label}{field.required ? ' *' : ''}</span>
      {field.type === 'textarea' ? (
        <textarea rows={3} value={String(val ?? '')} onChange={(e) => set(e.target.value)} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface resize-none" />
      ) : field.type === 'period' ? (
        <div className="mt-1 flex items-center gap-2">
          <input type="date" value={String((val as { start?: string })?.start || '')} onChange={(e) => set({ ...(val as object), start: e.target.value })} className="flex-1 px-2.5 py-1.5 border rounded-[4px] gw-surface" />
          <span className="text-[var(--gw-muted)]">~</span>
          <input type="date" value={String((val as { end?: string })?.end || '')} onChange={(e) => set({ ...(val as object), end: e.target.value })} className="flex-1 px-2.5 py-1.5 border rounded-[4px] gw-surface" />
        </div>
      ) : field.type === 'select' ? (
        <select value={String(val ?? '')} onChange={(e) => set(e.target.value)} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
          <option value="">선택</option>
          {(field.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : field.type === 'radio' ? (
        <div className="mt-1.5 flex flex-wrap gap-3">
          {(field.options || []).map((o) => (
            <label key={o} className="inline-flex items-center gap-1.5 text-sm">
              <input type="radio" name={field.id} checked={val === o} onChange={() => set(o)} /> {o}
            </label>
          ))}
        </div>
      ) : field.type === 'checkbox' ? (
        <div className="mt-1.5 flex items-center gap-2">
          <input type="checkbox" checked={Boolean(val)} onChange={(e) => set(e.target.checked)} />
          <span className="text-xs text-[var(--gw-muted)]">{field.help || '예'}</span>
        </div>
      ) : field.type === 'user' ? (
        <select value={String(val ?? '')} onChange={(e) => set(e.target.value)} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
          <option value="">직원 선택</option>
          {users.map((u) => <option key={u.userNo} value={u.userNm}>{u.userNm} ({u.deptNm})</option>)}
        </select>
      ) : field.type === 'dept' ? (
        <select value={String(val ?? '')} onChange={(e) => set(e.target.value)} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
          <option value="">부서 선택</option>
          {depts.map((d) => <option key={d.deptNo} value={d.deptNm}>{d.deptNm}</option>)}
        </select>
      ) : (
        <input
          type={field.type === 'number' || field.type === 'amount' ? 'number' : field.type === 'date' ? 'date' : 'text'}
          value={String(val ?? '')}
          onChange={(e) => set(e.target.value)}
          className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface tabular-nums"
        />
      )}
    </label>
  );
}

function SignReadLayer({
  docNo,
  onClose,
  onEdit,
  onRedraft,
  onChanged,
  onShareMessenger,
}: {
  docNo: number;
  onClose: () => void;
  onEdit: (doc: SignDocDetail) => void;
  onRedraft: (doc: SignDocDetail) => void;
  onChanged: () => void;
  onShareMessenger?: (title: string, url: string) => void;
}) {
  const { notify, confirm, prompt } = useFeedback();
  const [data, setData] = useState<{
    doc: SignDocDetail;
    permissions: Record<string, boolean>;
  } | null>(null);
  const [comment, setComment] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api<NonNullable<typeof data>>(`/api/sign/docs/${docNo}`);
      setData(res);
    } catch (e) {
      notify(e instanceof Error ? e.message : '문서를 불러오지 못했습니다.', 'error');
      onClose();
    }
  }, [docNo, notify, onClose]);

  useEffect(() => {
    load();
  }, [load]);

  if (!data) return null;
  const { doc, permissions } = data;
  const st = SIGN_STATUS[doc.docStatus] || SIGN_STATUS['0'];

  const act = async (action: 'approve' | 'arbitrary' | 'reject' | 'hold') => {
    let reason = comment.trim();
    if ((action === 'reject' || action === 'hold') && !reason) {
      const entered = await prompt(action === 'reject' ? '반려 사유를 입력하세요' : '보류 사유를 입력하세요');
      if (!entered?.trim()) return;
      reason = entered.trim();
    }
    try {
      await api(`/api/sign/docs/${doc.docNo}/approve`, { body: { action, comment: reason, version: doc.version } });
      notify('처리되었습니다.', 'success');
      setComment('');
      load();
      onChanged();
    } catch (e) {
      notify(e instanceof Error ? e.message : '처리 실패', 'error');
    }
  };

  const handleReceive = async (rcStatus: '2' | '3' | '4') => {
    let rcComment = '';
    if (rcStatus === '4') {
      const entered = await prompt('반송 사유를 입력하세요');
      if (!entered?.trim()) return;
      rcComment = entered.trim();
    }
    await api(`/api/sign/docs/${doc.docNo}/receive`, { body: { rcStatus, rcComment } });
    notify('수신 처리했습니다.', 'success');
    load();
  };

  const handleDelete = async () => {
    let reason = '';
    if (doc.docStatus !== '0' && doc.docStatus !== '1') {
      const entered = await prompt('관리자 삭제 사유를 입력하세요');
      if (!entered?.trim()) return;
      reason = entered.trim();
    } else {
      if (!(await confirm('문서를 삭제하시겠습니까?'))) return;
    }
    await api(`/api/sign/docs/${doc.docNo}`, { method: 'DELETE', body: { reason } });
    notify('삭제되었습니다.', 'success');
    onChanged();
    onClose();
  };

  const addComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comment.trim()) return;
    await api(`/api/sign/docs/${doc.docNo}/comment`, { body: { comment: comment.trim() } });
    setComment('');
    load();
  };

  return (
    <LayerModal
      title={doc.docTitle}
      onClose={onClose}
      maxWidth={1020}
      headerActions={
        <div className="flex items-center gap-1.5 print:hidden">
          {onShareMessenger && (
            <button type="button" onClick={() => onShareMessenger(`[결재] ${doc.docTitle}`, `signDocRead:${doc.docNo}`)} className="p-1.5 border rounded-[4px] gw-soft" title="메신저 공유">
              <Share2 className="w-4 h-4" />
            </button>
          )}
          <button type="button" onClick={() => window.print()} className="p-1.5 border rounded-[4px] gw-soft" title="인쇄">
            <Printer className="w-4 h-4" />
          </button>
        </div>
      }
    >
      <div className="space-y-5 text-sm">
        {/* Header & Approval stamp table */}
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b pb-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusTag label={st.label} color={st.color} />
              <span className="text-xs text-[var(--gw-muted)]">{doc.docTypeNm}</span>
              {doc.docNum && <span className="text-xs font-mono text-[var(--gw-muted)]">{doc.docNum}</span>}
            </div>
            <h2 className="text-lg font-bold">{doc.docTitle}</h2>
            <div className="text-xs text-[var(--gw-muted)]">
              기안자: {doc.draftNm} ({doc.deptNm}) · 기안일: {(doc.draftDate || doc.insertDate).slice(0, 16)}
              {doc.finishDate ? ` · 완료일: ${doc.finishDate.slice(0, 16)}` : ''}
            </div>
          </div>

          <div className="flex overflow-x-auto border rounded-[4px] shrink-0">
            {doc.signs.map((s) => {
              const resMeta = SS_RES_LABEL[s.ssResult] || SS_RES_LABEL['0'];
              return (
                <div key={s.ssNo} className="w-24 border-r last:border-r-0 text-center text-xs flex flex-col">
                  <div className="py-1 px-1 gw-soft border-b font-medium truncate">{SS_TYPE_LABEL[s.ssType] || '결재'}</div>
                  <div className="py-2.5 px-1 flex-1 flex flex-col items-center justify-center gap-0.5">
                    <span className="font-semibold">{s.signerNm}</span>
                    <span className="font-bold text-[11px]" style={{ color: resMeta.color }}>{resMeta.label}</span>
                    {s.signUserNm && s.signUserNm !== s.signerNm && <span className="text-[10px] text-[var(--gw-muted)]">대결:{s.signUserNm}</span>}
                  </div>
                  <div className="py-1 px-1 border-t text-[10px] text-[var(--gw-muted)] tabular-nums">
                    {s.signDate ? s.signDate.slice(5, 10) : '-'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Dynamic field values */}
        {doc.docFields.length > 0 && (
          <div className="border rounded-[4px] overflow-hidden">
            <table className="w-full text-[13px] border-collapse">
              <tbody>
                {doc.docFields.filter((f) => f.type !== 'note').map((f) => {
                  const v = doc.docValues[f.id];
                  if (v === undefined || v === '') return null;
                  return (
                    <tr key={f.id} className="border-b last:border-b-0">
                      <th className="w-36 px-3 py-2 text-left text-xs font-medium gw-soft border-r">{f.label}</th>
                      <td className="px-3 py-2">
                        {f.type === 'period' && typeof v === 'object' ? (
                          <span className="tabular-nums">{(v as { start?: string; end?: string }).start} ~ {(v as { start?: string; end?: string }).end}</span>
                        ) : f.type === 'table' && Array.isArray(v) && f.columns ? (
                          <table className="w-full text-xs border-collapse border">
                            <thead className="gw-soft">
                              <tr>{f.columns.map((c) => <th key={c.id} className="p-1.5 border text-left">{c.label}</th>)}</tr>
                            </thead>
                            <tbody>
                              {v.map((row: Record<string, unknown>, idx: number) => (
                                <tr key={idx}>
                                  {f.columns!.map((c) => (
                                    <td key={c.id} className="p-1.5 border tabular-nums">
                                      {c.type === 'amount' || c.type === 'calc' ? Number(row[c.id] || 0).toLocaleString() : String(row[c.id] ?? '')}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        ) : f.type === 'amount' || f.type === 'calc' ? (
                          <span className="font-semibold tabular-nums">{Number(v).toLocaleString()}원</span>
                        ) : (
                          String(v)
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Body */}
        <div className="min-h-[120px] p-4 rounded-[4px] border gw-surface">
          <SafeHtml html={doc.docContents} />
        </div>

        {/* Files */}
        {doc.files.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {doc.files.map((f) => (
              <a key={f.fileNo} href={f.storedData || '#'} download={f.fileName} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] border gw-soft text-xs">
                <Paperclip className="w-3.5 h-3.5" /> {f.fileName} ({formatBytes(f.fileSize)})
              </a>
            ))}
          </div>
        )}

        {/* Refs & Receives */}
        {(doc.refs.length > 0 || doc.receives.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {doc.refs.length > 0 && (
              <div className="p-3 rounded-[4px] border gw-soft">
                <div className="font-semibold mb-1.5">참조 · 공람</div>
                <div className="flex flex-wrap gap-1.5">
                  {doc.refs.map((r) => (
                    <span key={r.userNo} className="px-2 py-0.5 rounded border gw-surface">
                      {r.userNm} ({r.srType === '5' ? '공람' : '참조'} · {r.readDate ? `열람 ${r.readDate.slice(5, 16)}` : '미열람'})
                    </span>
                  ))}
                </div>
              </div>
            )}
            {doc.receives.length > 0 && (
              <div className="p-3 rounded-[4px] border gw-soft">
                <div className="font-semibold mb-1.5">수신 부서</div>
                <div className="space-y-1">
                  {doc.receives.map((rc) => (
                    <div key={rc.deptNo} className="flex items-center justify-between gap-2">
                      <span>{rc.deptNm}</span>
                      <span>{RC_STATUS_LABEL[rc.rcStatus]}{rc.userNm ? ` (${rc.userNm})` : ''}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Action bar */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t print:hidden">
          {permissions.canApprove && (
            <>
              <button type="button" onClick={() => act('approve')} className="px-4 py-2 rounded-[4px] text-sm font-medium gw-btn-primary">
                {permissions.isDeputy ? '대결 승인' : '승인'}
              </button>
              {permissions.canArbitrary && (
                <button type="button" onClick={() => act('arbitrary')} className="px-4 py-2 rounded-[4px] text-sm font-medium bg-[#31708f] text-white">
                  전결
                </button>
              )}
              <button type="button" onClick={() => act('hold')} className="px-3.5 py-2 rounded-[4px] text-sm border border-amber-300 text-amber-700">보류</button>
              <button type="button" onClick={() => act('reject')} className="px-3.5 py-2 rounded-[4px] text-sm border border-red-300 text-red-600">반려</button>
            </>
          )}
          {permissions.canReceive && (
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => handleReceive('2')} className="px-3 py-1.5 text-xs rounded-[4px] border gw-surface">수신 접수</button>
              <button type="button" onClick={() => handleReceive('3')} className="px-3 py-1.5 text-xs rounded-[4px] gw-btn-primary">처리 완료</button>
              <button type="button" onClick={() => handleReceive('4')} className="px-3 py-1.5 text-xs rounded-[4px] border border-red-300 text-red-600">반송</button>
            </div>
          )}
          {permissions.canEdit && (
            <button type="button" onClick={() => onEdit(doc)} className="px-3.5 py-2 rounded-[4px] text-sm border gw-surface">수정</button>
          )}
          {permissions.canRedraft && (
            <button type="button" onClick={() => onRedraft(doc)} className="inline-flex items-center gap-1 px-3.5 py-2 rounded-[4px] text-sm border gw-surface">
              <RotateCcw className="w-3.5 h-3.5" /> 재기안
            </button>
          )}
          {permissions.canWithdraw && (
            <button
              type="button"
              onClick={async () => {
                if (!(await confirm('상신을 회수하여 임시저장 상태로 되돌리시겠습니까?'))) return;
                await api(`/api/sign/docs/${doc.docNo}/cancel`, { method: 'POST' });
                load();
                onChanged();
              }}
              className="px-3.5 py-2 rounded-[4px] text-sm border gw-surface"
            >
              회수
            </button>
          )}
          {permissions.canRemind && (
            <button
              type="button"
              onClick={async () => {
                const res = await api<{ message: string }>(`/api/sign/docs/${doc.docNo}/remind`, { method: 'POST' });
                notify(res.message, 'success');
              }}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-[4px] text-sm border gw-surface"
            >
              <Bell className="w-3.5 h-3.5" /> 재촉
            </button>
          )}
          {permissions.canDelete && (
            <button type="button" onClick={handleDelete} className="ml-auto inline-flex items-center gap-1 px-3.5 py-2 rounded-[4px] text-sm border border-[#ebccd1] text-[#b94a48]">
              <Trash2 className="w-3.5 h-3.5" /> 삭제
            </button>
          )}
        </div>

        {/* History & Comments */}
        <div className="space-y-2 border-t pt-4">
          <div className="text-xs font-semibold text-[var(--gw-muted)]">결재 이력 및 의견 ({doc.history.length})</div>
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {doc.history.map((h) => (
              <div key={h.shNo} className="flex items-start justify-between gap-2 p-2.5 rounded-[4px] gw-soft text-xs">
                <div>
                  <span className="font-semibold">{h.shUserNm}</span>
                  <span className="mx-1.5 gw-text-primary font-medium">{h.shAction}</span>
                  {h.shComment && <span className="text-[var(--gw-text)]">{h.shComment}</span>}
                </div>
                <span className="text-[var(--gw-muted)] tabular-nums shrink-0">{h.insertDate.slice(5, 16)}</span>
              </div>
            ))}
          </div>
          {doc.docStatus !== '0' && (
            <form onSubmit={addComment} className="flex gap-2 pt-2 print:hidden">
              <input
                type="text"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="의견 또는 결재 메모를 입력하세요"
                className="flex-1 px-3 py-2 text-sm border rounded-[4px] gw-surface"
              />
              <button type="submit" className="px-4 py-2 text-sm rounded-[4px] border gw-soft font-medium">의견 등록</button>
            </form>
          )}
        </div>
      </div>
    </LayerModal>
  );
}

function AbsencePanel({ users }: { currentUser: PublicUser; users: PublicUser[] }) {
  const { notify, confirm } = useFeedback();
  const [myAbsences, setMyAbsences] = useState<Array<{ saNo: number; deputyNm: string; startDate: string; endDate: string; reason: string }>>([]);
  const [deputyForMe, setDeputyForMe] = useState<Array<{ saNo: number; userNm: string; startDate: string; endDate: string; reason: string }>>([]);
  const [deputyNo, setDeputyNo] = useState(0);
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    const res = await api<{ myAbsences: typeof myAbsences; deputyForMe: typeof deputyForMe }>('/api/sign/absences');
    setMyAbsences(res.myAbsences);
    setDeputyForMe(res.deputyForMe);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/sign/absences', { body: { deputyNo, startDate, endDate, reason } });
      notify('부재/대결 설정을 저장했습니다.', 'success');
      setReason('');
      load();
    } catch (err) {
      notify(err instanceof Error ? err.message : '등록 실패', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <SectionCard title="부재 / 대결자 등록">
        <form onSubmit={add} className="space-y-3 text-sm">
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">대결자 선택 *</span>
            <select required value={deputyNo} onChange={(e) => setDeputyNo(Number(e.target.value))} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
              <option value={0}>선택하세요</option>
              {users.map((u) => <option key={u.userNo} value={u.userNo}>{u.userNm} ({u.deptNm} · {u.posNm})</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-[var(--gw-muted)]">시작일</span>
              <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" />
            </label>
            <label className="block">
              <span className="text-xs text-[var(--gw-muted)]">종료일</span>
              <input type="date" required value={endDate} onChange={(e) => setEndDate(e.target.value)} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" />
            </label>
          </div>
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">사유</span>
            <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 여름 휴가, 해외 출장" className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" />
          </label>
          <button type="submit" className="w-full py-2 rounded-[4px] font-medium gw-btn-primary">등록</button>
        </form>
      </SectionCard>

      <div className="space-y-4">
        <SectionCard title="내가 지정한 대결">
          {myAbsences.length === 0 ? <EmptyState text="등록된 부재 설정이 없습니다." /> : (
            <div className="divide-y text-sm">
              {myAbsences.map((a) => (
                <div key={a.saNo} className="flex items-center justify-between py-2.5">
                  <div>
                    <div className="font-medium">대결자: {a.deputyNm}</div>
                    <div className="text-xs text-[var(--gw-muted)] tabular-nums">{a.startDate} ~ {a.endDate} · {a.reason || '사유 없음'}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!(await confirm('삭제하시겠습니까?'))) return;
                      await api(`/api/sign/absences/${a.saNo}`, { method: 'DELETE' });
                      load();
                    }}
                    className="p-1.5 text-red-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
        <SectionCard title="나에게 위임된 대결">
          {deputyForMe.length === 0 ? <EmptyState text="위임받은 대결이 없습니다." /> : (
            <div className="divide-y text-sm">
              {deputyForMe.map((a) => (
                <div key={a.saNo} className="py-2.5">
                  <div className="font-medium">원 결재자: {a.userNm}</div>
                  <div className="text-xs text-[var(--gw-muted)] tabular-nums">{a.startDate} ~ {a.endDate} · {a.reason || '사유 없음'}</div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
