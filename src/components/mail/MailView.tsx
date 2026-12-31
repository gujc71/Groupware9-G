import React, { useCallback, useEffect, useState } from 'react';
import {
  FileText,
  FolderPlus,
  Forward,
  Inbox,
  MailOpen,
  Paperclip,
  Pencil,
  RefreshCw,
  Reply,
  ReplyAll,
  Search,
  Send,
  Settings,
  Star,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { api } from '../../api';
import { formatBytes, formatRelativeTime, type DeptItem, type PublicUser } from '../../types';
import { useFeedback } from '../ui/FeedbackContext';
import { EmptyState, LayerModal, SectionCard } from '../ui/Primitives';
import { RichEditor, SafeHtml } from '../ui/RichEditor';

interface MailFolder {
  name: string;
  isDefault: boolean;
  unread: number;
  total: number;
}

interface MailAttachment {
  fileNo: number;
  fileName: string;
  mimeType: string;
  fileSize: number;
  storedData?: string;
}

interface MailMsg {
  uid: number;
  userNo: number;
  folder: string;
  subject: string;
  from: string;
  to: string[];
  cc: string[];
  bcc: string[];
  date: string;
  size: number;
  bodyHtml: string;
  seen: boolean;
  flagged: boolean;
  attachments: MailAttachment[];
}

interface RecipientItem {
  kind: 'user' | 'contact';
  id: string;
  name: string;
  deptNo: number;
  sub: string;
  email: string;
}

const FOLDER_LABELS: Record<string, string> = {
  INBOX: '받은편지함',
  SENT: '보낸편지함',
  DRAFTS: '임시보관함',
  SPAM: '스팸함',
  TRASH: '휴지통',
};

export function MailView({
  depts,
  initialComposeTo,
  onClearComposeTo,
  onNavigateSettings,
  onRefreshBadges,
}: {
  currentUser: PublicUser;
  depts: DeptItem[];
  initialComposeTo?: string;
  onClearComposeTo?: () => void;
  onNavigateSettings?: () => void;
  onRefreshBadges?: () => void;
}) {
  const { notify, confirm, prompt } = useFeedback();
  const [hasAccount, setHasAccount] = useState<boolean | null>(null);
  const [folders, setFolders] = useState<MailFolder[]>([]);
  const [folder, setFolder] = useState('INBOX');
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [messages, setMessages] = useState<MailMsg[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [reading, setReading] = useState<MailMsg | null>(null);
  const [composeInit, setComposeInit] = useState<{ to?: string[]; cc?: string[]; subject?: string; bodyHtml?: string } | null>(null);
  const [allowExtImages, setAllowExtImages] = useState(false);

  const loadAccountAndFolders = useCallback(async () => {
    try {
      const accRes = await api<{ account: Record<string, unknown> | null }>('/api/mail/account');
      const registered = Boolean(accRes.account);
      setHasAccount(registered);
      if (registered) {
        const folRes = await api<{ folders: MailFolder[] }>('/api/mail/folders');
        setFolders(folRes.folders);
      } else {
        setFolders([]);
        setMessages([]);
        setSelected([]);
        setReading(null);
      }
    } catch (e) {
      setHasAccount(false);
      notify(e instanceof Error ? e.message : '메일 정보를 불러오지 못했습니다.', 'error');
    }
  }, [notify]);

  const loadMessages = useCallback(async () => {
    if (!hasAccount) return;
    try {
      const qs = new URLSearchParams({ folder, filter, q });
      const res = await api<{ messages: MailMsg[] }>(`/api/mail/messages?${qs}`);
      setMessages(res.messages);
      setSelected([]);
    } catch (e) {
      notify(e instanceof Error ? e.message : '메일 목록을 불러오지 못했습니다.', 'error');
    }
  }, [hasAccount, folder, filter, q, notify]);

  useEffect(() => {
    loadAccountAndFolders();
  }, [loadAccountAndFolders]);

  useEffect(() => {
    if (hasAccount) {
      loadMessages();
    }
  }, [hasAccount, loadMessages]);

  useEffect(() => {
    if (initialComposeTo && hasAccount) {
      setComposeInit({ to: [initialComposeTo] });
      onClearComposeTo?.();
    } else if (initialComposeTo && hasAccount === false) {
      notify('메일 계정을 먼저 등록해주세요.', 'error');
      onClearComposeTo?.();
    }
  }, [initialComposeTo, hasAccount, onClearComposeTo, notify]);

  const refreshAll = async () => {
    await Promise.all([loadAccountAndFolders(), loadMessages()]);
    onRefreshBadges?.();
  };

  const toggleFlag = async (msg: MailMsg, flag: 'seen' | 'flagged', val: boolean) => {
    await api(`/api/mail/messages/${msg.uid}/flag`, { body: { flag, value: val } });
    setMessages((prev) => prev.map((m) => (m.uid === msg.uid ? { ...m, [flag]: val } : m)));
    if (reading?.uid === msg.uid) setReading({ ...reading, [flag]: val });
    loadAccountAndFolders();
    onRefreshBadges?.();
  };

  const openMessage = (msg: MailMsg) => {
    setReading(msg);
    setAllowExtImages(false);
    if (!msg.seen) {
      toggleFlag(msg, 'seen', true);
    }
  };

  const moveSelected = async (targetFolder: string) => {
    if (!selected.length) return;
    await api('/api/mail/move', { body: { uids: selected, folder: targetFolder } });
    notify(`${selected.length}건 이동했습니다.`, 'success');
    refreshAll();
  };

  const deleteSelected = async (uids: number[], permanent = false) => {
    if (!uids.length) return;
    const msg = permanent || folder === 'TRASH'
      ? `${uids.length}건의 메일을 영구 삭제하시겠습니까?`
      : `${uids.length}건의 메일을 휴지통으로 이동하시겠습니까?`;
    if (!(await confirm(msg))) return;
    await api('/api/mail/delete', { body: { uids, permanent: permanent || folder === 'TRASH' } });
    notify('삭제했습니다.', 'success');
    setReading(null);
    refreshAll();
  };

  const addFolder = async () => {
    const name = await prompt('새 메일함 이름을 입력하세요', '', '예: 중요 프로젝트');
    if (!name?.trim()) return;
    try {
      await api('/api/mail/folders', { body: { name: name.trim() } });
      notify('메일함이 생성되었습니다.', 'success');
      loadAccountAndFolders();
    } catch (e) {
      notify(e instanceof Error ? e.message : '생성 실패', 'error');
    }
  };

  const renameFolder = async (oldName: string) => {
    const name = await prompt('새 메일함 이름을 입력하세요', oldName);
    if (!name?.trim() || name.trim() === oldName) return;
    try {
      await api('/api/mail/folders', { body: { oldName, name: name.trim() } });
      if (folder === oldName) setFolder(name.trim());
      loadAccountAndFolders();
    } catch (e) {
      notify(e instanceof Error ? e.message : '이름 변경 실패', 'error');
    }
  };

  const deleteFolder = async (name: string) => {
    if (!(await confirm(`'${name}' 메일함을 삭제하시겠습니까?`))) return;
    try {
      await api(`/api/mail/folders/${encodeURIComponent(name)}`, { method: 'DELETE' });
      if (folder === name) setFolder('INBOX');
      loadAccountAndFolders();
    } catch (e) {
      notify(e instanceof Error ? e.message : '삭제 실패', 'error');
    }
  };

  const buildReply = (msg: MailMsg, mode: 'reply' | 'replyAll' | 'forward') => {
    const quote = `<br/><br/><blockquote style="border-left:2px solid #cbd5e1;padding-left:10px;color:#64748b;"><div>보낸사람: ${msg.from}</div><div>일시: ${msg.date.slice(0, 16).replace('T', ' ')}</div><div>제목: ${msg.subject}</div><br/>${msg.bodyHtml}</blockquote>`;
    if (mode === 'forward') {
      setComposeInit({ to: [], subject: `Fwd: ${msg.subject}`, bodyHtml: quote });
    } else if (mode === 'replyAll') {
      setComposeInit({ to: [msg.from], cc: msg.cc, subject: `Re: ${msg.subject}`, bodyHtml: quote });
    } else {
      setComposeInit({ to: [msg.from], subject: `Re: ${msg.subject}`, bodyHtml: quote });
    }
    setReading(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-[var(--gw-line)]">
        <div>
          <h1 className="text-[18px] font-semibold text-[var(--gw-text)]">메일</h1>
          <p className="text-xs text-[var(--gw-muted)] mt-0.5">IMAP/SMTP 연동 계정 메일함</p>
        </div>
        <div className="flex items-center gap-2">
          {onNavigateSettings && (
            <button
              type="button"
              onClick={onNavigateSettings}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] text-[13px] border border-[var(--gw-line)] gw-soft hover:opacity-85 whitespace-nowrap"
            >
              <Settings className="w-3.5 h-3.5" /> 계정 설정
            </button>
          )}
          {hasAccount && (
            <button
              type="button"
              onClick={() => setComposeInit({})}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[3px] text-[13px] font-medium gw-btn-primary whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" /> 메일 쓰기
            </button>
          )}
        </div>
      </div>

      {hasAccount === null ? (
        <div className="gw-surface border border-[var(--gw-line)] rounded-[4px] py-16 text-center text-xs text-[var(--gw-muted)]">
          메일 계정 정보를 확인하는 중...
        </div>
      ) : hasAccount === false ? (
        <SectionCard>
          <div className="py-12 px-4 flex flex-col items-center justify-center text-center gap-3">
            <div className="w-12 h-12 rounded-full gw-soft border border-[var(--gw-line)] flex items-center justify-center text-[var(--gw-muted)]">
              <Inbox className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-[15px] font-semibold text-[var(--gw-text)]">등록된 메일 계정이 없습니다</h2>
              <p className="text-[13px] text-[var(--gw-muted)] max-w-md">
                메일 기능은 개인 IMAP/SMTP 계정을 등록한 경우에만 사용할 수 있습니다.
                계정 설정에서 메일 서버 주소와 계정 정보를 등록해 주세요.
              </p>
            </div>
            {onNavigateSettings && (
              <button
                type="button"
                onClick={onNavigateSettings}
                className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] text-[13px] font-medium gw-btn-primary"
              >
                <Settings className="w-4 h-4" /> IMAP/SMTP 계정 등록하기
              </button>
            )}
          </div>
        </SectionCard>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Folders sidebar */}
        <SectionCard className="lg:col-span-3" title="메일함" actions={
          <button type="button" onClick={addFolder} className="p-1 rounded hover:bg-[var(--gw-soft)]" title="새 메일함">
            <FolderPlus className="w-4 h-4" />
          </button>
        }>
          <div className="space-y-0.5">
            {folders.map((f) => {
              const active = folder === f.name;
              return (
                <div
                  key={f.name}
                  className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-[4px] text-sm cursor-pointer transition-colors ${
                    active ? 'gw-btn-primary' : 'hover:bg-[var(--gw-soft)]'
                  }`}
                  onClick={() => setFolder(f.name)}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {f.name === 'INBOX' ? <Inbox className="w-4 h-4 shrink-0" /> :
                      f.name === 'SENT' ? <Send className="w-4 h-4 shrink-0" /> :
                      f.name === 'DRAFTS' ? <FileText className="w-4 h-4 shrink-0" /> :
                      f.name === 'TRASH' ? <Trash2 className="w-4 h-4 shrink-0" /> :
                      <MailOpen className="w-4 h-4 shrink-0" />}
                    <span className="truncate">{FOLDER_LABELS[f.name] || f.name}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {!f.isDefault && !active && (
                      <div className="hidden group-hover:flex items-center gap-0.5">
                        <button type="button" onClick={(e) => { e.stopPropagation(); renameFolder(f.name); }} className="p-0.5 opacity-60 hover:opacity-100">
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button type="button" onClick={(e) => { e.stopPropagation(); deleteFolder(f.name); }} className="p-0.5 opacity-60 hover:text-red-500">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                    {f.unread > 0 && (
                      <span className={`text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-full ${active ? 'bg-white/25 text-white' : 'bg-[var(--gw-primary)]/15 gw-text-primary'}`}>
                        {f.unread}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </SectionCard>

        {/* Message list */}
        <SectionCard className="lg:col-span-9">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 mb-3 border-b">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={refreshAll}
                className="p-1.5 border rounded-[4px] gw-soft hover:opacity-80"
                title="새로고침"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border rounded-[4px] gw-surface"
              >
                <option value="all">전체</option>
                <option value="unseen">안 읽음</option>
                <option value="seen">읽음</option>
                <option value="flagged">중요 표시</option>
                <option value="attach">첨부 있음</option>
              </select>
              {selected.length > 0 && (
                <>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        moveSelected(e.target.value);
                        e.target.value = '';
                      }
                    }}
                    className="px-2.5 py-1.5 text-xs border rounded-[4px] gw-surface"
                  >
                    <option value="">이동...</option>
                    {folders.filter((f) => f.name !== folder).map((f) => (
                      <option key={f.name} value={f.name}>{FOLDER_LABELS[f.name] || f.name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => deleteSelected(selected)}
                    className="px-2.5 py-1.5 text-xs rounded-[4px] border border-[#ebccd1] dark:border-red-900 text-[#b94a48] dark:text-red-400"
                  >
                    삭제 ({selected.length})
                  </button>
                </>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setQ(searchInput);
              }}
              className="flex items-center gap-1.5"
            >
              <div className="relative flex-1 sm:w-56">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--gw-muted)]" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="제목, 보낸사람, 본문"
                  className="w-full pl-8 pr-3 py-1.5 text-xs border rounded-[4px] gw-surface"
                />
              </div>
              <button type="submit" className="px-2.5 py-1.5 text-xs border rounded-[4px] gw-soft">검색</button>
            </form>
          </div>

          {messages.length === 0 ? (
            <EmptyState text="표시할 메일이 없습니다." />
          ) : (
            <div className="divide-y divide-[var(--gw-row-line)]">
              <div className="flex items-center gap-3 px-2 py-1.5 text-xs text-[var(--gw-muted)]">
                <input
                  type="checkbox"
                  checked={selected.length === messages.length && messages.length > 0}
                  onChange={(e) => setSelected(e.target.checked ? messages.map((m) => m.uid) : [])}
                />
                <span>{FOLDER_LABELS[folder] || folder} · {messages.length}건</span>
              </div>
              {messages.map((m) => (
                <div
                  key={m.uid}
                  className={`flex items-center gap-3 px-2 py-2.5 hover:bg-[var(--gw-soft)]/70 transition-colors cursor-pointer ${
                    !m.seen ? 'font-semibold' : ''
                  }`}
                  onClick={() => openMessage(m)}
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(m.uid)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      setSelected((prev) => (e.target.checked ? [...prev, m.uid] : prev.filter((x) => x !== m.uid)))
                    }
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFlag(m, 'flagged', !m.flagged);
                    }}
                    className="p-0.5 shrink-0"
                    aria-label="중요 표시"
                  >
                    <Star className={`w-4 h-4 ${m.flagged ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600'}`} />
                  </button>
                  <div className="w-36 sm:w-44 truncate text-sm shrink-0">
                    {folder === 'SENT' || folder === 'DRAFTS' ? m.to.join(', ') || '(받는 사람 없음)' : m.from.replace(/<.*>/, '').trim() || m.from}
                  </div>
                  <div className="flex-1 min-w-0 flex items-center gap-1.5 text-sm">
                    <span className="truncate">{m.subject}</span>
                    {m.attachments.length > 0 && <Paperclip className="w-3.5 h-3.5 text-[var(--gw-muted)] shrink-0" />}
                  </div>
                  <div className="text-xs text-[var(--gw-muted)] tabular-nums whitespace-nowrap shrink-0">
                    {formatRelativeTime(m.date)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
      )}

      {reading && (
        <LayerModal
          title={reading.subject}
          onClose={() => setReading(null)}
          maxWidth={900}
          headerActions={
            <>
              <button
                type="button"
                onClick={() => toggleFlag(reading, 'flagged', !reading.flagged)}
                className="p-1.5 border rounded-[4px] gw-soft"
                title="중요"
              >
                <Star className={`w-4 h-4 ${reading.flagged ? 'fill-amber-400 text-amber-400' : ''}`} />
              </button>
              <button type="button" onClick={() => buildReply(reading, 'reply')} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border rounded-[4px] gw-soft">
                <Reply className="w-3.5 h-3.5" /> 답장
              </button>
              <button type="button" onClick={() => buildReply(reading, 'replyAll')} className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 text-xs border rounded-[4px] gw-soft">
                <ReplyAll className="w-3.5 h-3.5" /> 전체답장
              </button>
              <button type="button" onClick={() => buildReply(reading, 'forward')} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border rounded-[4px] gw-soft">
                <Forward className="w-3.5 h-3.5" /> 전달
              </button>
              <button type="button" onClick={() => deleteSelected([reading.uid])} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border rounded-[4px] text-[#b94a48] border-[#ebccd1] dark:border-red-900">
                <Trash2 className="w-3.5 h-3.5" /> 삭제
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="p-3.5 rounded-[4px] gw-soft text-xs space-y-1">
              <div><span className="text-[var(--gw-muted)] inline-block w-16">보낸사람</span> <span className="font-medium">{reading.from}</span></div>
              <div><span className="text-[var(--gw-muted)] inline-block w-16">받는사람</span> <span>{reading.to.join(', ')}</span></div>
              {reading.cc.length > 0 && <div><span className="text-[var(--gw-muted)] inline-block w-16">참조</span> <span>{reading.cc.join(', ')}</span></div>}
              <div><span className="text-[var(--gw-muted)] inline-block w-16">일시</span> <span className="tabular-nums">{reading.date.slice(0, 19).replace('T', ' ')}</span></div>
            </div>

            {!allowExtImages && /<img[^>]+src=["']https?:\/\//i.test(reading.bodyHtml) && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-[4px] bg-slate-100 dark:bg-slate-800 text-xs">
                <span>개인정보 보호를 위해 외부 이미지가 차단되었습니다.</span>
                <button type="button" onClick={() => setAllowExtImages(true)} className="gw-text-primary font-medium hover:underline">
                  이미지 표시
                </button>
              </div>
            )}

            <div className="min-h-[160px] py-2">
              <SafeHtml html={reading.bodyHtml} blockExternalImages={!allowExtImages} />
            </div>

            {reading.attachments.length > 0 && (
              <div className="border-t pt-3">
                <div className="text-xs font-medium text-[var(--gw-muted)] mb-2">첨부파일 ({reading.attachments.length})</div>
                <div className="flex flex-wrap gap-2">
                  {reading.attachments.map((f) => (
                    <a
                      key={f.fileNo}
                      href={f.storedData || '#'}
                      download={f.fileName}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] border gw-soft text-xs hover:opacity-85"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>{f.fileName}</span>
                      <span className="text-[var(--gw-muted)]">({formatBytes(f.fileSize)})</span>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </LayerModal>
      )}

      {composeInit && (
        <MailComposeModal
          depts={depts}
          initial={composeInit}
          onClose={() => setComposeInit(null)}
          onSent={() => {
            setComposeInit(null);
            refreshAll();
          }}
        />
      )}
    </div>
  );
}

function MailComposeModal({
  depts,
  initial,
  onClose,
  onSent,
}: {
  depts: DeptItem[];
  initial: { to?: string[]; cc?: string[]; subject?: string; bodyHtml?: string };
  onClose: () => void;
  onSent: () => void;
}) {
  const { notify } = useFeedback();
  const [to, setTo] = useState<string[]>(initial.to || []);
  const [cc, setCc] = useState<string[]>(initial.cc || []);
  const [bcc, setBcc] = useState<string[]>([]);
  const [toInput, setToInput] = useState('');
  const [ccInput, setCcInput] = useState('');
  const [showBcc, setShowBcc] = useState(false);
  const [subject, setSubject] = useState(initial.subject || '');
  const [bodyHtml, setBodyHtml] = useState(initial.bodyHtml || '');
  const [files, setFiles] = useState<Array<{ fileName: string; mimeType: string; fileSize: number; storedData: string }>>([]);
  const [sending, setSending] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<'to' | 'cc' | 'bcc' | null>(null);
  const [recipients, setRecipients] = useState<{ employees: RecipientItem[]; contacts: RecipientItem[] }>({ employees: [], contacts: [] });

  useEffect(() => {
    api<{ employees: RecipientItem[]; contacts: RecipientItem[] }>('/api/contacts/recipients')
      .then(setRecipients)
      .catch(() => {});
  }, []);

  const addAddr = (list: string[], setter: React.Dispatch<React.SetStateAction<string[]>>, val: string) => {
    const clean = val.trim();
    if (clean && !list.includes(clean)) setter([...list, clean]);
  };

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []).slice(0, 5);
    for (const file of selectedFiles) {
      if (file.size > 2 * 1024 * 1024) {
        notify(`${file.name}: 2MB 이하만 첨부할 수 있습니다.`, 'error');
        continue;
      }
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.readAsDataURL(file);
      });
      setFiles((prev) => [...prev, { fileName: file.name, mimeType: file.type, fileSize: file.size, storedData: dataUrl }]);
    }
    e.target.value = '';
  };

  const send = async (isDraft: boolean) => {
    const finalTo = [...to];
    if (toInput.trim()) finalTo.push(toInput.trim());
    const finalCc = [...cc];
    if (ccInput.trim()) finalCc.push(ccInput.trim());
    if (!isDraft && (finalTo.length === 0 || !subject.trim())) {
      notify('받는 사람과 제목을 입력해주세요.', 'error');
      return;
    }
    setSending(true);
    try {
      await api('/api/mail/send', {
        body: { to: finalTo, cc: finalCc, bcc, subject, bodyHtml, isDraft, attachments: files },
      });
      notify(isDraft ? '임시 저장했습니다.' : '메일을 보냈습니다.', 'success');
      onSent();
    } catch (e) {
      notify(e instanceof Error ? e.message : '발송 실패', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <LayerModal title="메일 쓰기" onClose={onClose} maxWidth={900}>
      <div className="space-y-3 text-sm">
        <div className="space-y-2">
          <div className="flex items-start gap-2">
            <span className="w-16 pt-2 text-xs text-[var(--gw-muted)] shrink-0">받는사람</span>
            <div className="flex-1 flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 border rounded-[4px] gw-surface">
              {to.map((addr) => (
                <span key={addr} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--gw-soft)] text-xs">
                  {addr}
                  <button type="button" onClick={() => setTo(to.filter((x) => x !== addr))}><X className="w-3 h-3" /></button>
                </span>
              ))}
              <input
                type="text"
                value={toInput}
                onChange={(e) => setToInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    addAddr(to, setTo, toInput);
                    setToInput('');
                  }
                }}
                placeholder="이메일 입력 후 Enter"
                className="flex-1 min-w-[140px] bg-transparent outline-none text-sm"
              />
            </div>
            <button type="button" onClick={() => setPickerTarget('to')} className="p-2 border rounded-[4px] gw-soft" title="주소록에서 선택">
              <UserPlus className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-start gap-2">
            <span className="w-16 pt-2 text-xs text-[var(--gw-muted)] shrink-0">참조</span>
            <div className="flex-1 flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 border rounded-[4px] gw-surface">
              {cc.map((addr) => (
                <span key={addr} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--gw-soft)] text-xs">
                  {addr}
                  <button type="button" onClick={() => setCc(cc.filter((x) => x !== addr))}><X className="w-3 h-3" /></button>
                </span>
              ))}
              <input
                type="text"
                value={ccInput}
                onChange={(e) => setCcInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    addAddr(cc, setCc, ccInput);
                    setCcInput('');
                  }
                }}
                className="flex-1 min-w-[140px] bg-transparent outline-none text-sm"
              />
            </div>
            <button type="button" onClick={() => setPickerTarget('cc')} className="p-2 border rounded-[4px] gw-soft">
              <UserPlus className="w-4 h-4" />
            </button>
          </div>

          {!showBcc ? (
            <div className="pl-[72px]">
              <button type="button" onClick={() => setShowBcc(true)} className="text-xs gw-text-primary hover:underline">
                + 숨은참조 추가
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="w-16 text-xs text-[var(--gw-muted)] shrink-0">숨은참조</span>
              <div className="flex-1 flex flex-wrap gap-1.5 px-2.5 py-1.5 border rounded-[4px] gw-surface min-h-[34px]">
                {bcc.map((addr) => (
                  <span key={addr} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--gw-soft)] text-xs">
                    {addr}
                    <button type="button" onClick={() => setBcc(bcc.filter((x) => x !== addr))}><X className="w-3 h-3" /></button>
                  </span>
                ))}
              </div>
              <button type="button" onClick={() => setPickerTarget('bcc')} className="p-2 border rounded-[4px] gw-soft">
                <UserPlus className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            <span className="w-16 text-xs text-[var(--gw-muted)] shrink-0">제목</span>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="제목을 입력하세요"
              className="flex-1 px-3 py-1.5 border rounded-[4px] gw-surface"
            />
          </div>
        </div>

        <RichEditor value={bodyHtml} onChange={setBodyHtml} minHeight={260} placeholder="메일 내용을 입력하세요..." />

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
          <button type="button" disabled={sending} onClick={() => send(true)} className="px-4 py-2 rounded-[4px] border gw-surface">임시저장</button>
          <button type="button" disabled={sending} onClick={() => send(false)} className="px-4 py-2 rounded-[4px] font-medium gw-btn-primary">
            {sending ? '발송 중...' : '보내기'}
          </button>
        </div>
      </div>

      {pickerTarget && (
        <RecipientPickerModal
          depts={depts}
          employees={recipients.employees}
          contacts={recipients.contacts}
          onClose={() => setPickerTarget(null)}
          onSelect={(emails) => {
            if (pickerTarget === 'to') setTo((prev) => Array.from(new Set([...prev, ...emails])));
            if (pickerTarget === 'cc') setCc((prev) => Array.from(new Set([...prev, ...emails])));
            if (pickerTarget === 'bcc') setBcc((prev) => Array.from(new Set([...prev, ...emails])));
            setPickerTarget(null);
          }}
        />
      )}
    </LayerModal>
  );
}

function RecipientPickerModal({
  depts,
  employees,
  contacts,
  onSelect,
  onClose,
}: {
  depts: DeptItem[];
  employees: RecipientItem[];
  contacts: RecipientItem[];
  onSelect: (emails: string[]) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'emp' | 'contact'>('emp');
  const [deptNo, setDeptNo] = useState(0);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>([]);

  const list = (tab === 'emp' ? employees : contacts).filter((item) => {
    if (tab === 'emp' && deptNo && item.deptNo !== deptNo) return false;
    if (q.trim()) {
      const lq = q.trim().toLowerCase();
      return item.name.toLowerCase().includes(lq) || item.email.toLowerCase().includes(lq) || item.sub.toLowerCase().includes(lq);
    }
    return true;
  });

  const toggle = (item: RecipientItem) => {
    const val = `${item.name} <${item.email}>`;
    setPicked((prev) => (prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]));
  };

  return (
    <LayerModal title="수신자 선택" onClose={onClose} maxWidth={680}>
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setTab('emp')} className={`px-3 py-1.5 rounded-[4px] ${tab === 'emp' ? 'gw-btn-primary' : 'gw-soft'}`}>
            임직원 ({employees.length})
          </button>
          <button type="button" onClick={() => setTab('contact')} className={`px-3 py-1.5 rounded-[4px] ${tab === 'contact' ? 'gw-btn-primary' : 'gw-soft'}`}>
            주소록 ({contacts.length})
          </button>
          {tab === 'emp' && (
            <select value={deptNo} onChange={(e) => setDeptNo(Number(e.target.value))} className="px-2.5 py-1.5 border rounded-[4px] gw-surface text-xs">
              <option value={0}>전체 부서</option>
              {depts.map((d) => <option key={d.deptNo} value={d.deptNo}>{d.deptNm}</option>)}
            </select>
          )}
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="이름 또는 이메일 검색"
            className="flex-1 min-w-[140px] px-3 py-1.5 border rounded-[4px] gw-surface text-xs"
          />
        </div>
        <div className="max-h-72 overflow-y-auto border rounded-[4px] divide-y">
          {list.map((item) => {
            const val = `${item.name} <${item.email}>`;
            const checked = picked.includes(val);
            return (
              <label key={item.id} className="flex items-center gap-2.5 px-3 py-2 hover:bg-[var(--gw-soft)] cursor-pointer">
                <input type="checkbox" checked={checked} onChange={() => toggle(item)} />
                <span className="font-medium">{item.name}</span>
                <span className="text-xs text-[var(--gw-muted)]">{item.sub}</span>
                <span className="text-xs text-[var(--gw-muted)] ml-auto">{item.email}</span>
              </label>
            );
          })}
          {list.length === 0 && <div className="p-6 text-center text-xs text-[var(--gw-muted)]">검색 결과가 없습니다.</div>}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-1.5 rounded-[4px] border gw-soft">취소</button>
          <button type="button" onClick={() => onSelect(picked)} className="px-4 py-1.5 rounded-[4px] gw-btn-primary font-medium">추가 ({picked.length})</button>
        </div>
      </div>
    </LayerModal>
  );
}
