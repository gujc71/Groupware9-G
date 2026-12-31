import React, { useCallback, useEffect, useState } from 'react';
import { Mail, Pencil, Phone, Plus, Search, Trash2 } from 'lucide-react';
import { api } from '../../api';
import type { PublicUser } from '../../types';
import { useFeedback } from '../ui/FeedbackContext';
import { EmptyState, Fab, LayerModal, Pagination, SectionCard, StatusTag } from '../ui/Primitives';

interface ContactItem {
  acNo: number;
  userNo: number;
  userNm: string;
  deptNo: number;
  acShare: 'Y' | 'D' | 'N';
  acName: string;
  acCompany: string;
  acDept: string;
  acMobile: string;
  acPhone: string;
  acEmail: string;
  acAddress: string;
  acTags: string;
  acMemo: string;
  updateDate: string;
  canEdit: boolean;
}

const SHARE_LABEL: Record<string, { label: string; color: string }> = {
  Y: { label: '전사 공유', color: '#2563eb' },
  D: { label: '부서 공유', color: '#0f766e' },
  N: { label: '개인', color: '#64748b' },
};

export function ContactView({
  onComposeMail,
}: {
  currentUser: PublicUser;
  onComposeMail?: (toEmail: string) => void;
}) {
  const { notify, confirm } = useFeedback();
  const [share, setShare] = useState<'ALL' | 'Y' | 'D' | 'N'>('ALL');
  const [tag, setTag] = useState('');
  const [q, setQ] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [allTags, setAllTags] = useState<string[]>([]);
  const [items, setItems] = useState<ContactItem[]>([]);
  const [loading, setLoading] = useState(false);

  const [reading, setReading] = useState<ContactItem | null>(null);
  const [editing, setEditing] = useState<Partial<ContactItem> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        share,
        tag,
        q,
        page: String(page),
        pageSize: '20',
      });
      const res = await api<{ total: number; allTags: string[]; items: ContactItem[] }>(`/api/contacts?${qs}`);
      setTotal(res.total);
      setAllTags(res.allTags);
      setItems(res.items);
    } catch (e) {
      notify(e instanceof Error ? e.message : '주소록을 불러오지 못했습니다.', 'error');
    } finally {
      setLoading(false);
    }
  }, [share, tag, q, page, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleDelete = async (c: ContactItem) => {
    const ok = await confirm(`'${c.acName}' 연락처를 삭제하시겠습니까?`);
    if (!ok) return;
    try {
      await api(`/api/contacts/${c.acNo}`, { method: 'DELETE' });
      notify('연락처가 삭제되었습니다.', 'success');
      setReading(null);
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : '삭제 실패', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-semibold">주소록</h1>
          <p className="text-xs text-[var(--gw-muted)] mt-0.5">전사·부서·개인 연락처 및 거래처 관리</p>
        </div>
        <button
          type="button"
          onClick={() => setEditing({ acShare: 'Y', acName: '', acCompany: '', acDept: '', acMobile: '', acPhone: '', acEmail: '', acAddress: '', acTags: '', acMemo: '' })}
          className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] text-sm font-medium gw-btn-primary whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" /> 연락처 등록
        </button>
      </div>

      <SectionCard>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-1 border-b md:border-b-0 overflow-x-auto pb-1 md:pb-0">
            {([
              ['ALL', '전체'],
              ['Y', '전사 공유'],
              ['D', '부서 공유'],
              ['N', '개인'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setShare(key);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-[4px] text-sm font-medium whitespace-nowrap transition-colors ${
                  share === key ? 'gw-btn-primary' : 'hover:bg-[var(--gw-soft)] text-[var(--gw-muted)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setQ(searchInput);
              setPage(1);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--gw-muted)]" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="이름, 회사, 이메일, 전화번호"
                className="w-full pl-9 pr-3 py-1.5 text-sm border rounded-[4px] gw-surface"
              />
            </div>
            <button type="submit" className="px-3 py-1.5 text-sm border rounded-[4px] gw-soft hover:opacity-85 whitespace-nowrap">
              검색
            </button>
          </form>
        </div>

        {allTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 mb-4 pb-3 border-b">
            <span className="text-xs text-[var(--gw-muted)] mr-1">태그</span>
            <button
              type="button"
              onClick={() => {
                setTag('');
                setPage(1);
              }}
              className={`px-2 py-0.5 rounded text-xs border transition-colors ${
                !tag ? 'gw-btn-primary border-transparent' : 'gw-soft text-[var(--gw-muted)]'
              }`}
            >
              전체
            </button>
            {allTags.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTag(tag === t ? '' : t);
                  setPage(1);
                }}
                className={`px-2 py-0.5 rounded text-xs border transition-colors ${
                  tag === t ? 'gw-btn-primary border-transparent' : 'gw-surface hover:bg-[var(--gw-soft)]'
                }`}
              >
                #{t}
              </button>
            ))}
          </div>
        )}

        {loading && items.length === 0 ? (
          <div className="py-12 text-center text-sm text-[var(--gw-muted)]">불러오는 중...</div>
        ) : items.length === 0 ? (
          <EmptyState text="표시할 연락처가 없습니다." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] border-collapse">
              <thead>
                <tr className="border-b border-[var(--gw-line)] gw-soft text-[12px] text-[var(--gw-muted)] text-left">
                  <th className="py-2.5 px-3 font-medium">이름</th>
                  <th className="py-2.5 px-3 font-medium">회사 · 부서</th>
                  <th className="py-2.5 px-3 font-medium">휴대전화</th>
                  <th className="py-2.5 px-3 font-medium">이메일</th>
                  <th className="py-2.5 px-3 font-medium">구분</th>
                  <th className="py-2.5 px-3 font-medium">태그</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--gw-row-line)]">
                {items.map((c) => {
                  const meta = SHARE_LABEL[c.acShare] || SHARE_LABEL.N;
                  return (
                    <tr
                      key={c.acNo}
                      onClick={() => setReading(c)}
                      className="cursor-pointer hover:bg-[var(--gw-soft)]/70 transition-colors"
                    >
                      <td className="py-2.5 px-3 font-medium whitespace-nowrap">{c.acName}</td>
                      <td className="py-2.5 px-3 text-[var(--gw-muted)] whitespace-nowrap">
                        {[c.acCompany, c.acDept].filter(Boolean).join(' · ') || '-'}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">{c.acMobile || c.acPhone || '-'}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">{c.acEmail || '-'}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <StatusTag label={meta.label} color={meta.color} />
                      </td>
                      <td className="py-2.5 px-3 text-xs text-[var(--gw-muted)] truncate max-w-[180px]">
                        {c.acTags ? c.acTags.split(',').map((t) => `#${t}`).join(' ') : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <Pagination total={total} page={page} pageSize={20} onChange={setPage} />
      </SectionCard>

      <div className="sm:hidden">
        <Fab
          label="연락처 등록"
          onClick={() => setEditing({ acShare: 'Y', acName: '', acCompany: '', acDept: '', acMobile: '', acPhone: '', acEmail: '', acAddress: '', acTags: '', acMemo: '' })}
        />
      </div>

      {reading && (
        <LayerModal
          title={reading.acName}
          onClose={() => setReading(null)}
          maxWidth={600}
          headerActions={
            reading.canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(reading);
                    setReading(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border rounded-[4px] gw-soft"
                >
                  <Pencil className="w-3.5 h-3.5" /> 수정
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(reading)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border rounded-[4px] text-[#b94a48] border-[#ebccd1] dark:border-red-900"
                >
                  <Trash2 className="w-3.5 h-3.5" /> 삭제
                </button>
              </>
            )
          }
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusTag label={SHARE_LABEL[reading.acShare]?.label || '개인'} color={SHARE_LABEL[reading.acShare]?.color || '#64748b'} />
              <span className="text-xs text-[var(--gw-muted)]">
                등록자 {reading.userNm} · 최종 수정 {reading.updateDate.slice(0, 10)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="p-3 rounded-[4px] gw-soft">
                <div className="text-xs text-[var(--gw-muted)] mb-1">회사 / 부서</div>
                <div className="font-medium">{[reading.acCompany, reading.acDept].filter(Boolean).join(' · ') || '-'}</div>
              </div>
              <div className="p-3 rounded-[4px] gw-soft">
                <div className="text-xs text-[var(--gw-muted)] mb-1">휴대전화 / 유선</div>
                <div className="flex flex-col gap-0.5 tabular-nums">
                  {reading.acMobile ? (
                    <a href={`tel:${reading.acMobile}`} className="gw-text-primary hover:underline inline-flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5" /> {reading.acMobile}
                    </a>
                  ) : (
                    <span>-</span>
                  )}
                  {reading.acPhone && <span className="text-xs text-[var(--gw-muted)]">{reading.acPhone}</span>}
                </div>
              </div>
              <div className="p-3 rounded-[4px] gw-soft sm:col-span-2">
                <div className="text-xs text-[var(--gw-muted)] mb-1">이메일</div>
                <div className="flex items-center justify-between gap-2">
                  <span>{reading.acEmail || '-'}</span>
                  {reading.acEmail && onComposeMail && (
                    <button
                      type="button"
                      onClick={() => {
                        onComposeMail(`${reading.acName} <${reading.acEmail}>`);
                        setReading(null);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-[4px] gw-btn-primary"
                    >
                      <Mail className="w-3.5 h-3.5" /> 메일 쓰기
                    </button>
                  )}
                </div>
              </div>
              {reading.acAddress && (
                <div className="p-3 rounded-[4px] gw-soft sm:col-span-2">
                  <div className="text-xs text-[var(--gw-muted)] mb-1">주소</div>
                  <div>{reading.acAddress}</div>
                </div>
              )}
              {reading.acTags && (
                <div className="p-3 rounded-[4px] gw-soft sm:col-span-2">
                  <div className="text-xs text-[var(--gw-muted)] mb-1">태그</div>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {reading.acTags.split(',').map((t) => (
                      <span key={t} className="px-2 py-0.5 rounded border gw-surface">#{t}</span>
                    ))}
                  </div>
                </div>
              )}
              {reading.acMemo && (
                <div className="p-3 rounded-[4px] gw-soft sm:col-span-2">
                  <div className="text-xs text-[var(--gw-muted)] mb-1">메모</div>
                  <div className="whitespace-pre-wrap">{reading.acMemo}</div>
                </div>
              )}
            </div>
          </div>
        </LayerModal>
      )}

      {editing && (
        <ContactFormModal
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function ContactFormModal({
  initial,
  onClose,
  onSaved,
}: {
  initial: Partial<ContactItem>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { notify } = useFeedback();
  const [form, setForm] = useState({
    acNo: initial.acNo || 0,
    acName: initial.acName || '',
    acShare: (initial.acShare || 'Y') as 'Y' | 'D' | 'N',
    acCompany: initial.acCompany || '',
    acDept: initial.acDept || '',
    acMobile: initial.acMobile || '',
    acPhone: initial.acPhone || '',
    acEmail: initial.acEmail || '',
    acAddress: initial.acAddress || '',
    acTags: initial.acTags || '',
    acMemo: initial.acMemo || '',
  });
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.acName.trim()) {
      notify('이름을 입력해주세요.', 'error');
      return;
    }
    setSaving(true);
    try {
      await api('/api/contacts', { body: form });
      notify(form.acNo ? '연락처를 수정했습니다.' : '연락처를 등록했습니다.', 'success');
      onSaved();
    } catch (err) {
      notify(err instanceof Error ? err.message : '저장 실패', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <LayerModal title={form.acNo ? '연락처 수정' : '연락처 등록'} onClose={onClose} maxWidth={620}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">이름 *</span>
            <input
              type="text"
              required
              value={form.acName}
              onChange={(e) => setForm({ ...form, acName: e.target.value })}
              className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"
            />
          </label>
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">공유 범위</span>
            <select
              value={form.acShare}
              onChange={(e) => setForm({ ...form, acShare: e.target.value as 'Y' | 'D' | 'N' })}
              className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"
            >
              <option value="Y">전사 공유</option>
              <option value="D">부서 공유</option>
              <option value="N">개인</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">회사</span>
            <input
              type="text"
              value={form.acCompany}
              onChange={(e) => setForm({ ...form, acCompany: e.target.value })}
              className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"
            />
          </label>
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">부서 / 직함</span>
            <input
              type="text"
              value={form.acDept}
              onChange={(e) => setForm({ ...form, acDept: e.target.value })}
              className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"
            />
          </label>
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">휴대전화</span>
            <input
              type="text"
              value={form.acMobile}
              onChange={(e) => setForm({ ...form, acMobile: e.target.value })}
              placeholder="010-0000-0000"
              className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"
            />
          </label>
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">유선전화</span>
            <input
              type="text"
              value={form.acPhone}
              onChange={(e) => setForm({ ...form, acPhone: e.target.value })}
              placeholder="02-0000-0000"
              className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"
            />
          </label>
        </div>
        <label className="block">
          <span className="text-xs text-[var(--gw-muted)]">이메일</span>
          <input
            type="email"
            value={form.acEmail}
            onChange={(e) => setForm({ ...form, acEmail: e.target.value })}
            className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"
          />
        </label>
        <label className="block">
          <span className="text-xs text-[var(--gw-muted)]">주소</span>
          <input
            type="text"
            value={form.acAddress}
            onChange={(e) => setForm({ ...form, acAddress: e.target.value })}
            className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"
          />
        </label>
        <label className="block">
          <span className="text-xs text-[var(--gw-muted)]">태그 (쉼표로 구분)</span>
          <input
            type="text"
            value={form.acTags}
            onChange={(e) => setForm({ ...form, acTags: e.target.value })}
            placeholder="거래처, VIP, 보안"
            className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"
          />
        </label>
        <label className="block">
          <span className="text-xs text-[var(--gw-muted)]">메모</span>
          <textarea
            rows={3}
            value={form.acMemo}
            onChange={(e) => setForm({ ...form, acMemo: e.target.value })}
            className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface resize-none"
          />
        </label>
        <div className="flex justify-end gap-2 pt-3 border-t">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-[4px] border gw-soft">취소</button>
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-[4px] font-medium gw-btn-primary disabled:opacity-50">
            {saving ? '저장 중...' : '저장'}
          </button>
        </div>
      </form>
    </LayerModal>
  );
}
