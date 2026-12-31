import React from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Plus, X } from 'lucide-react';

const AVATAR_COLORS = [
  '#337ab7', '#0f766e', '#4f46e5', '#b45309', '#be185d', '#475569', '#2e7d32', '#0369a1',
];

export function Avatar({
  name,
  photo,
  size = 34,
  presenceColor,
}: {
  name: string;
  photo?: string;
  size?: number;
  presenceColor?: string;
}) {
  const initial = (name || '?').trim().slice(0, 1);
  const hash = Array.from(name || '').reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const bg = AVATAR_COLORS[hash % AVATAR_COLORS.length];

  return (
    <span
      className="relative inline-flex items-center justify-center rounded-full shrink-0 font-semibold text-white select-none overflow-visible"
      style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.42)), backgroundColor: photo ? 'transparent' : bg }}
    >
      {photo ? (
        <img src={photo} alt={name} className="w-full h-full rounded-full object-cover" referrerPolicy="no-referrer" />
      ) : (
        initial
      )}
      {presenceColor && (
        <span
          className="absolute bottom-0 right-0 rounded-full border-2 border-white dark:border-slate-800"
          style={{ width: Math.max(9, Math.round(size * 0.28)), height: Math.max(9, Math.round(size * 0.28)), backgroundColor: presenceColor }}
        />
      )}
    </span>
  );
}

/**
 * In-app elevated Layer modal per Groupware9 spec (02-공통-UI.md section 3):
 * - Backdrop click & ESC do NOT accidentally close
 * - Max width 1280px, full screen on mobile <= 767px
 */
export function LayerModal({
  title,
  onClose,
  children,
  maxWidth = 1080,
  headerActions,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: number;
  headerActions?: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-[1050] flex items-center justify-center bg-slate-900/45 md:p-4">
      <div
        className="gw-surface md:border md:border-[var(--gw-line)] md:rounded-[4px] shadow-xl w-full h-full md:h-auto md:max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden gw-layer-enter"
        style={{ maxWidth }}
      >
        <div className="flex items-center justify-between gap-4 px-4 py-2.5 border-b border-[var(--gw-line)] gw-soft shrink-0">
          <h2 className="text-[14px] font-semibold truncate text-[var(--gw-text)]">{title}</h2>
          <div className="flex items-center gap-2 shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-[3px] text-[var(--gw-muted)] hover:text-[var(--gw-text)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              aria-label="닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 md:p-5">{children}</div>
      </div>
    </div>
  );
}

export function Pagination({
  total,
  page,
  pageSize,
  onChange,
}: {
  total: number;
  page: number;
  pageSize: number;
  onChange: (p: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = Math.max(1, Math.min(page - 4, totalPages - 8));
  const end = Math.min(totalPages, start + 8);
  const pages: number[] = [];
  for (let i = start; i <= end; i++) pages.push(i);

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 text-xs text-[var(--gw-muted)]">
      <span className="tabular-nums">전체 {total.toLocaleString()}건</span>
      <div className="inline-flex items-center">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onChange(1)}
          className="px-2 h-7 rounded-l-[3px] border border-[var(--gw-line)] gw-surface disabled:opacity-40 hover:bg-[var(--gw-soft)]"
          aria-label="처음"
        >
          <ChevronsLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
          className="px-2 h-7 border-y border-r border-[var(--gw-line)] gw-surface disabled:opacity-40 hover:bg-[var(--gw-soft)]"
          aria-label="이전"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
        {pages.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onChange(p)}
            className={`min-w-[28px] h-7 px-2 border-y border-r tabular-nums font-medium transition-colors ${
              p === page
                ? 'gw-btn-primary border-[var(--gw-primary)]'
                : 'gw-surface border-[var(--gw-line)] text-[var(--gw-primary)] hover:bg-[var(--gw-soft)]'
            }`}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onChange(page + 1)}
          className="px-2 h-7 border-y border-r border-[var(--gw-line)] gw-surface disabled:opacity-40 hover:bg-[var(--gw-soft)]"
          aria-label="다음"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onChange(totalPages)}
          className="px-2 h-7 rounded-r-[3px] border-y border-r border-[var(--gw-line)] gw-surface disabled:opacity-40 hover:bg-[var(--gw-soft)]"
          aria-label="끝"
        >
          <ChevronsRight className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="hidden sm:block w-20" />
    </div>
  );
}

const CALM_TAG_MAP: Record<string, string> = {
  '#dc2626': '#b94a48',
  '#ef4444': '#b94a48',
  '#16a34a': '#3c763d',
  '#22c55e': '#3c763d',
  '#2563eb': '#337ab7',
  '#3b82f6': '#337ab7',
  '#d97706': '#8a6d3b',
  '#f59e0b': '#8a6d3b',
  '#64748b': '#666666',
  '#475569': '#555555',
  '#7c3aed': '#5a4e8c',
  '#0891b2': '#31708f',
  '#0284c7': '#31708f',
};

export function StatusTag({ label, color }: { label: string; color: string }) {
  const toned = CALM_TAG_MAP[color.toLowerCase()] || color;
  return (
    <span
      className="inline-flex items-center px-1.5 py-0.5 rounded-[3px] text-[11px] font-medium whitespace-nowrap shrink-0 border"
      style={{
        backgroundColor: `${toned}14`,
        borderColor: `${toned}38`,
        color: toned,
      }}
    >
      {label}
    </span>
  );
}

export function Fab({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="fixed bottom-6 right-6 z-40 w-14 h-14 rounded-full gw-btn-primary shadow-lg flex items-center justify-center hover:scale-105 active:scale-95 transition-transform"
    >
      <Plus className="w-6 h-6" />
    </button>
  );
}

export function EmptyState({ text, action }: { text: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 text-center text-sm text-[var(--gw-muted)] gap-3">
      <p>{text}</p>
      {action}
    </div>
  );
}

export function SectionCard({
  title,
  icon,
  actions,
  children,
  className = '',
  noPadding = false,
}: {
  title?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  noPadding?: boolean;
}) {
  return (
    <div className={`gw-surface border rounded-[4px] overflow-hidden ${className}`}>
      {title && (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-[var(--gw-line)] gw-soft">
          <h3 className="text-[13px] font-medium truncate flex items-center gap-1.5 text-[var(--gw-text)]">
            {icon}
            <span className="truncate">{title}</span>
          </h3>
          {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </div>
      )}
      <div className={noPadding ? '' : 'p-3.5'}>{children}</div>
    </div>
  );
}
