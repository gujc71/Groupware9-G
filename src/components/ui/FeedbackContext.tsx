import React, { createContext, useCallback, useContext, useState } from 'react';
import { X } from 'lucide-react';

interface ToastItem {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface DialogState {
  kind: 'confirm' | 'prompt';
  message: string;
  defaultValue?: string;
  placeholder?: string;
  resolve: (value: boolean | string | null) => void;
}

interface FeedbackCtx {
  notify: (message: string, tone?: 'info' | 'success' | 'error') => void;
  confirm: (message: string) => Promise<boolean>;
  prompt: (message: string, defaultValue?: string, placeholder?: string) => Promise<string | null>;
}

const FeedbackContext = createContext<FeedbackCtx | null>(null);

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [promptValue, setPromptValue] = useState('');

  const notify = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, tone }]);
    const duration = Math.min(15000, Math.max(4000, message.length * 100));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
  }, []);

  const confirm = useCallback((message: string) => {
    return new Promise<boolean>((resolve) => {
      setDialog({ kind: 'confirm', message, resolve: (v) => resolve(Boolean(v)) });
    });
  }, []);

  const prompt = useCallback((message: string, defaultValue = '', placeholder = '') => {
    setPromptValue(defaultValue);
    return new Promise<string | null>((resolve) => {
      setDialog({ kind: 'prompt', message, defaultValue, placeholder, resolve: (v) => resolve(v === null || typeof v === 'boolean' ? null : v) });
    });
  }, []);

  const closeDialog = (result: boolean | string | null) => {
    if (dialog) {
      const fn = dialog.resolve;
      setDialog(null);
      fn(result);
    }
  };

  return (
    <FeedbackContext.Provider value={{ notify, confirm, prompt }}>
      {children}

      {/* Top-center stacked toast container */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[1200] flex flex-col gap-2 w-full max-w-[520px] px-4 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-start justify-between gap-3 px-4 py-3 rounded-[4px] border shadow-lg text-sm gw-layer-enter ${
              t.tone === 'error'
                ? 'bg-red-50 dark:bg-red-950/90 border-red-200 dark:border-red-800 text-red-900 dark:text-red-100'
                : t.tone === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/90 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
                : 'gw-surface text-[var(--gw-text)]'
            }`}
          >
            <span className="leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="opacity-60 hover:opacity-100 p-0.5 shrink-0"
              aria-label="닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      {/* Confirm / Prompt modal dialog */}
      {dialog && (
        <div className="fixed inset-0 z-[1300] flex items-center justify-center bg-slate-900/45 p-4">
          <div className="gw-surface border rounded-[4px] shadow-xl w-full max-w-[420px] p-5 gw-layer-enter">
            <p className="text-sm font-medium whitespace-pre-wrap leading-relaxed mb-4">{dialog.message}</p>
            {dialog.kind === 'prompt' && (
              <input
                autoFocus
                type="text"
                value={promptValue}
                onChange={(e) => setPromptValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') closeDialog(promptValue);
                }}
                placeholder={dialog.placeholder || '내용을 입력하세요'}
                className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface mb-4 gw-ring-primary"
              />
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => closeDialog(dialog.kind === 'prompt' ? null : false)}
                className="px-4 py-1.5 text-sm rounded-[4px] border gw-soft hover:opacity-90 whitespace-nowrap shrink-0"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => closeDialog(dialog.kind === 'prompt' ? promptValue : true)}
                className="px-4 py-1.5 text-sm rounded-[4px] font-medium gw-btn-primary whitespace-nowrap shrink-0"
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error('useFeedback must be used within FeedbackProvider');
  return ctx;
}
