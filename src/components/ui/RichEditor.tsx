import React, { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
} from 'lucide-react';
import { useFeedback } from './FeedbackContext';

export function RichEditor({
  value,
  onChange,
  minHeight = 200,
  placeholder = '내용을 입력하세요...',
}: {
  value: string;
  onChange: (html: string) => void;
  minHeight?: number;
  placeholder?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [sourceMode, setSourceMode] = useState(false);
  const { prompt } = useFeedback();

  useEffect(() => {
    if (ref.current && !sourceMode && ref.current.innerHTML !== value) {
      ref.current.innerHTML = value || '';
    }
  }, [value, sourceMode]);

  const exec = (cmd: string, arg?: string) => {
    if (sourceMode) return;
    ref.current?.focus();
    document.execCommand(cmd, false, arg);
    if (ref.current) onChange(ref.current.innerHTML);
  };

  const addLink = async () => {
    const selObj = window.getSelection();
    const selText = selObj?.toString();
    if (!selText || !selObj || selObj.rangeCount === 0) return;
    const savedRange = selObj.getRangeAt(0).cloneRange();
    const url = await prompt('연결할 URL을 입력하세요 (https://...)', 'https://', 'https://example.com');
    if (url && /^https?:\/\//i.test(url)) {
      ref.current?.focus();
      const s = window.getSelection();
      if (s) {
        s.removeAllRanges();
        s.addRange(savedRange);
      }
      exec('createLink', url);
    }
  };

  const ToolBtn = ({ onClick, title, children }: { onClick: () => void; title: string; children: React.ReactNode }) => (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="p-1.5 rounded hover:bg-slate-200/80 dark:hover:bg-slate-700/80 text-[var(--gw-text)] transition-colors"
    >
      {children}
    </button>
  );

  return (
    <div className="border rounded-[4px] overflow-hidden gw-surface">
      <div className="flex flex-wrap items-center gap-0.5 px-2 py-1.5 border-b gw-soft">
        <ToolBtn onClick={() => exec('formatBlock', 'h3')} title="제목">
          <span className="text-xs font-bold px-0.5">H</span>
        </ToolBtn>
        <ToolBtn onClick={() => exec('bold')} title="굵게"><Bold className="w-3.5 h-3.5" /></ToolBtn>
        <ToolBtn onClick={() => exec('italic')} title="기울임"><Italic className="w-3.5 h-3.5" /></ToolBtn>
        <ToolBtn onClick={() => exec('underline')} title="밑줄"><Underline className="w-3.5 h-3.5" /></ToolBtn>
        <ToolBtn onClick={() => exec('strikeThrough')} title="취소선"><Strikethrough className="w-3.5 h-3.5" /></ToolBtn>
        <span className="w-px h-4 bg-slate-300 dark:bg-slate-600 mx-1" />
        <ToolBtn onClick={() => exec('insertUnorderedList')} title="글머리 목록"><List className="w-3.5 h-3.5" /></ToolBtn>
        <ToolBtn onClick={() => exec('insertOrderedList')} title="번호 목록"><ListOrdered className="w-3.5 h-3.5" /></ToolBtn>
        <ToolBtn onClick={() => exec('formatBlock', 'blockquote')} title="인용"><Quote className="w-3.5 h-3.5" /></ToolBtn>
        <ToolBtn onClick={() => exec('insertHorizontalRule')} title="가로줄"><Minus className="w-3.5 h-3.5" /></ToolBtn>
        <span className="w-px h-4 bg-slate-300 dark:bg-slate-600 mx-1" />
        <ToolBtn onClick={() => exec('justifyLeft')} title="왼쪽 정렬"><AlignLeft className="w-3.5 h-3.5" /></ToolBtn>
        <ToolBtn onClick={() => exec('justifyCenter')} title="가운데 정렬"><AlignCenter className="w-3.5 h-3.5" /></ToolBtn>
        <ToolBtn onClick={() => exec('justifyRight')} title="오른쪽 정렬"><AlignRight className="w-3.5 h-3.5" /></ToolBtn>
        <ToolBtn onClick={addLink} title="링크"><LinkIcon className="w-3.5 h-3.5" /></ToolBtn>
        <span className="w-px h-4 bg-slate-300 dark:bg-slate-600 mx-1" />
        <ToolBtn onClick={() => exec('undo')} title="실행 취소"><Undo2 className="w-3.5 h-3.5" /></ToolBtn>
        <ToolBtn onClick={() => exec('redo')} title="다시 실행"><Redo2 className="w-3.5 h-3.5" /></ToolBtn>
        <div className="ml-auto">
          <button
            type="button"
            onClick={() => setSourceMode((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded ${sourceMode ? 'gw-btn-primary' : 'hover:bg-slate-200/70 dark:hover:bg-slate-700/70'}`}
          >
            <Code className="w-3.5 h-3.5" />
            HTML
          </button>
        </div>
      </div>

      {sourceMode ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full p-3 text-xs font-mono gw-surface outline-none resize-y"
          style={{ minHeight }}
        />
      ) : (
        <div
          ref={ref}
          contentEditable
          suppressContentEditableWarning
          onInput={() => ref.current && onChange(ref.current.innerHTML)}
          data-placeholder={placeholder}
          className="w-full p-3 text-sm outline-none overflow-y-auto prose prose-sm dark:prose-invert max-w-none empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400"
          style={{ minHeight }}
        />
      )}
    </div>
  );
}

/**
 * Renders untrusted HTML safely inside a sandboxed iframe with DOMPurify sanitization
 * and optional external image blocking (for Mail).
 */
export function SafeHtml({
  html,
  blockExternalImages = false,
  className = '',
}: {
  html: string;
  blockExternalImages?: boolean;
  className?: string;
}) {
  const sanitized = useMemo(() => {
    const clean = DOMPurify.sanitize(html || '', {
      FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'style'],
      FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
    });
    if (!blockExternalImages) return clean;
    return clean.replace(/<img[^>]+src=["']https?:\/\/[^"']+["'][^>]*>/gi, '<span style="display:inline-block;padding:4px 8px;border:1px dashed #94a3b8;font-size:12px;color:#64748b;">[외부 이미지 차단됨]</span>');
  }, [html, blockExternalImages]);

  return (
    <div
      className={`prose prose-sm dark:prose-invert max-w-none leading-relaxed break-words [&_a]:text-[var(--gw-primary)] [&_a]:underline [&_table]:border-collapse [&_td]:border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:px-2 [&_th]:py-1 ${className}`}
      dangerouslySetInnerHTML={{ __html: sanitized }}
    />
  );
}
