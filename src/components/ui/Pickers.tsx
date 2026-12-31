import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { DeptItem, PublicUser } from '../../types';
import { Avatar, LayerModal } from './Primitives';

export function UserAutocomplete({
  users,
  placeholder = '직원 이름 검색...',
  onSelect,
  className = '',
}: {
  users: PublicUser[];
  placeholder?: string;
  onSelect: (u: PublicUser) => void;
  className?: string;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users.slice(0, 30);
    return users
      .filter((u) => u.userNm.toLowerCase().includes(q) || u.deptNm.toLowerCase().includes(q) || u.userId.toLowerCase().includes(q))
      .slice(0, 30);
  }, [query, users]);

  return (
    <div className={`relative ${className}`}>
      <input
        type="text"
        value={query}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        placeholder={placeholder}
        className="w-full px-3 py-1.5 text-sm border rounded-[4px] gw-surface gw-ring-primary"
      />
      {open && matches.length > 0 && (
        <div className="absolute left-0 right-0 mt-1 max-h-60 overflow-y-auto gw-surface border rounded-[4px] shadow-lg z-50">
          {matches.map((u) => (
            <button
              key={u.userNo}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onSelect(u);
                setQuery('');
                setOpen(false);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-left text-sm hover:bg-[var(--gw-soft)]"
            >
              <Avatar name={u.userNm} size={24} />
              <span className="font-medium">{u.userNm}</span>
              <span className="text-xs text-[var(--gw-muted)]">{u.deptNm} · {u.posNm}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function UserMultiPickerModal({
  title = '직원 선택',
  depts,
  users,
  initialSelected = [],
  onConfirm,
  onClose,
}: {
  title?: string;
  depts: DeptItem[];
  users: PublicUser[];
  initialSelected?: number[];
  onConfirm: (selectedNos: number[]) => void;
  onClose: () => void;
}) {
  const [selectedDept, setSelectedDept] = useState<number>(0);
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<number[]>(initialSelected);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return users.filter((u) => {
      if (query) {
        return u.userNm.toLowerCase().includes(query) || u.deptNm.toLowerCase().includes(query);
      }
      if (selectedDept) return u.deptNo === selectedDept;
      return true;
    });
  }, [users, selectedDept, q]);

  const add = (uNo: number) => {
    if (!selected.includes(uNo)) setSelected((prev) => [...prev, uNo]);
  };
  const remove = (uNo: number) => setSelected((prev) => prev.filter((x) => x !== uNo));

  return (
    <LayerModal title={title} onClose={onClose} maxWidth={860}>
      <div className="mb-3 relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--gw-muted)]" />
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="이름 또는 부서 검색"
          className="w-full pl-9 pr-3 py-2 text-sm border rounded-[4px] gw-surface"
        />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 min-h-[340px]">
        <div className="border rounded-[4px] overflow-y-auto max-h-[360px] p-2 gw-soft">
          <button
            type="button"
            onClick={() => setSelectedDept(0)}
            className={`w-full text-left px-2.5 py-1.5 rounded text-sm mb-0.5 ${selectedDept === 0 ? 'gw-btn-primary' : 'hover:bg-slate-200/60 dark:hover:bg-slate-700/60'}`}
          >
            전체 부서
          </button>
          {depts.map((d) => (
            <button
              key={d.deptNo}
              type="button"
              onClick={() => setSelectedDept(d.deptNo)}
              className={`w-full text-left px-2.5 py-1.5 rounded text-sm mb-0.5 ${selectedDept === d.deptNo ? 'gw-btn-primary' : 'hover:bg-slate-200/60 dark:hover:bg-slate-700/60'}`}
            >
              {d.deptNm}
            </button>
          ))}
        </div>
        <div className="border rounded-[4px] overflow-y-auto max-h-[360px] p-2">
          <div className="flex items-center justify-between px-2 pb-2 mb-1 border-b">
            <span className="text-xs font-medium text-[var(--gw-muted)]">직원 목록 ({filtered.length})</span>
            <button
              type="button"
              onClick={() => setSelected((prev) => Array.from(new Set([...prev, ...filtered.map((u) => u.userNo)])))}
              className="text-xs gw-text-primary hover:underline"
            >
              전체 추가
            </button>
          </div>
          {filtered.map((u) => (
            <button
              key={u.userNo}
              type="button"
              onClick={() => add(u.userNo)}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded text-sm hover:bg-[var(--gw-soft)] text-left"
            >
              <Avatar name={u.userNm} size={24} />
              <span className="font-medium truncate">{u.userNm}</span>
              <span className="text-xs text-[var(--gw-muted)] ml-auto shrink-0">{u.posNm}</span>
            </button>
          ))}
        </div>
        <div className="border rounded-[4px] overflow-y-auto max-h-[360px] p-2">
          <div className="text-xs font-medium text-[var(--gw-muted)] px-2 pb-2 mb-1 border-b">
            선택된 직원 ({selected.length})
          </div>
          {selected.map((uNo) => {
            const u = users.find((x) => x.userNo === uNo);
            if (!u) return null;
            return (
              <div key={uNo} className="flex items-center justify-between gap-2 px-2 py-1.5 rounded text-sm gw-soft mb-1">
                <span className="truncate">{u.userNm} · {u.deptNm}</span>
                <button type="button" onClick={() => remove(uNo)} className="opacity-60 hover:opacity-100">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex justify-end gap-2 mt-4">
        <button type="button" onClick={onClose} className="px-4 py-1.5 text-sm border rounded-[4px] gw-soft">취소</button>
        <button type="button" onClick={() => onConfirm(selected)} className="px-4 py-1.5 text-sm rounded-[4px] gw-btn-primary font-medium">확인</button>
      </div>
    </LayerModal>
  );
}
