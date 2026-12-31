import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BellOff,
  Bookmark,
  Clock,
  ExternalLink,
  LogOut,
  Paperclip,
  Pin,
  Plus,
  Reply,
  Search,
  Send,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../api';
import { PRESENCE_META, formatBytes, type DeptItem, type PublicUser } from '../../types';
import { useFeedback } from '../ui/FeedbackContext';
import { Avatar, EmptyState, LayerModal } from '../ui/Primitives';
import { UserMultiPickerModal } from '../ui/Pickers';

interface RoomInfo {
  mrNo: number;
  mrType: '1' | '2' | '3';
  mrTitle: string;
  displayTitle: string;
  peerUserNo: number;
  srcType?: 'D' | 'P';
  srcNo?: number;
  inviteYn: 'Y' | 'N';
  noticeNo?: number | null;
  memberCount: number;
  myRole: 'M' | 'N';
  alertYn: 'Y' | 'M' | 'N';
  pinYn: 'Y' | 'N';
  readNo: number;
  lastMessage: { mmNo: number; mmType: string; text: string; insertDate: string } | null;
  unreadCount: number;
  hasMention: boolean;
}

interface ChatMsg {
  mmNo: number;
  mrNo: number;
  userNo: number;
  userNm: string;
  mmContents: string;
  insertDate: string;
  mmType: 'T' | 'F' | 'C' | 'S';
  file?: { fileNo: number; fileName: string; mimeType: string; fileSize: number; storedData?: string };
  deleteFlag: 'Y' | 'N';
  editDate?: string;
  replyNo?: number | null;
  mmUrl?: string;
  mentions: number[];
  reactions: Array<{ userNo: number; emoji: string }>;
  unreadBy?: number;
  bookmarked?: boolean;
}

const EMOJIS: Record<string, string> = { '1': '👍', '2': '❤️', '3': '😂', '4': '😮', '5': '🙏', '6': '✅' };

export function MessengerView({
  mode,
  currentUser,
  users,
  depts,
  lastWsEvent,
  initialRoomId,
  onClearInitialRoom,
  onCloseFloating,
  onOpenShareLink,
  onRefreshBadges,
}: {
  mode: 'full' | 'floating';
  currentUser: PublicUser;
  users: PublicUser[];
  depts: DeptItem[];
  lastWsEvent: Record<string, unknown> | null;
  initialRoomId?: number | null;
  onClearInitialRoom?: () => void;
  onCloseFloating?: () => void;
  onOpenShareLink?: (url: string) => void;
  onRefreshBadges?: () => void;
}) {
  const { notify, confirm, prompt } = useFeedback();
  const [rooms, setRooms] = useState<RoomInfo[]>([]);
  const [statuses, setStatuses] = useState<Record<number, string>>({});
  const [activeMrNo, setActiveMrNo] = useState<number | null>(null);
  const [activeRoom, setActiveRoom] = useState<RoomInfo | null>(null);
  const [members, setMembers] = useState<Array<{ userNo: number; userNm: string; deptNm: string; mmRole: string; readNo: number }>>([]);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [notice, setNotice] = useState<{ mmNo: number; text: string; userNm: string } | null>(null);
  const [roomQuery, setRoomQuery] = useState('');
  const [input, setInput] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMsg | null>(null);
  const [showNewRoom, setShowNewRoom] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [showDrawer, setShowDrawer] = useState<'members' | 'search' | 'bookmarks' | 'reserves' | null>(null);
  const [drawerQuery, setDrawerQuery] = useState('');
  const [drawerResults, setDrawerResults] = useState<ChatMsg[]>([]);
  const [bookmarks, setBookmarks] = useState<Array<ChatMsg & { roomTitle: string }>>([]);
  const [reserves, setReserves] = useState<Array<{ rvNo: number; mrNo: number; rvContents: string; sendDate: string; rvStatus: string }>>([]);
  const endRef = useRef<HTMLDivElement>(null);

  const loadRooms = useCallback(async () => {
    try {
      const res = await api<{ rooms: RoomInfo[]; statuses: Record<number, string> }>(
        `/api/messenger/rooms?q=${encodeURIComponent(roomQuery)}`
      );
      setRooms(res.rooms);
      setStatuses((prev) => ({ ...prev, ...res.statuses }));
    } catch {
      // ignore
    }
  }, [roomQuery]);

  const loadMessages = useCallback(async (mrNo: number) => {
    try {
      const res = await api<{
        room: RoomInfo;
        members: typeof members;
        statuses: Record<number, string>;
        messages: ChatMsg[];
        notice: typeof notice;
      }>(`/api/messenger/rooms/${mrNo}/messages`);
      setActiveRoom(res.room);
      setMembers(res.members);
      setStatuses((prev) => ({ ...prev, ...res.statuses }));
      setMessages(res.messages);
      setNotice(res.notice);
      const last = res.messages[res.messages.length - 1];
      if (last && last.mmNo > (res.room?.readNo || 0)) {
        await api(`/api/messenger/rooms/${mrNo}/read`, { body: { mmNo: last.mmNo } });
        onRefreshBadges?.();
      }
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'auto' }), 50);
    } catch (e) {
      notify(e instanceof Error ? e.message : '대화방을 불러오지 못했습니다.', 'error');
    }
  }, [notify, onRefreshBadges]);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  useEffect(() => {
    if (initialRoomId) {
      setActiveMrNo(initialRoomId);
      loadMessages(initialRoomId);
      onClearInitialRoom?.();
    }
  }, [initialRoomId, loadMessages, onClearInitialRoom]);

  // Handle real-time WebSocket pushes
  useEffect(() => {
    if (!lastWsEvent) return;
    const push = String(lastWsEvent.push || '');
    const evMrNo = Number(lastWsEvent.mrNo || 0);
    if (push === 'message') {
      loadRooms();
      if (evMrNo === activeMrNo && lastWsEvent.message) {
        const msg = lastWsEvent.message as ChatMsg;
        setMessages((prev) => (prev.some((m) => m.mmNo === msg.mmNo) ? prev : [...prev, msg]));
        api(`/api/messenger/rooms/${evMrNo}/read`, { body: { mmNo: msg.mmNo } }).catch(() => {});
        setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);
      }
    } else if (push === 'read' && evMrNo === activeMrNo) {
      const uid = Number(lastWsEvent.userNo);
      const rNo = Number(lastWsEvent.readNo);
      setMembers((prev) => prev.map((m) => (m.userNo === uid ? { ...m, readNo: Math.max(m.readNo, rNo) } : m)));
    } else if (push === 'edit' && evMrNo === activeMrNo) {
      setMessages((prev) =>
        prev.map((m) => (m.mmNo === Number(lastWsEvent.mmNo) ? { ...m, mmContents: String(lastWsEvent.mmContents), editDate: String(lastWsEvent.editDate) } : m))
      );
    } else if (push === 'recall' && evMrNo === activeMrNo) {
      setMessages((prev) => prev.map((m) => (m.mmNo === Number(lastWsEvent.mmNo) ? { ...m, deleteFlag: 'Y' } : m)));
    } else if (push === 'react' && evMrNo === activeMrNo) {
      setMessages((prev) =>
        prev.map((m) => (m.mmNo === Number(lastWsEvent.mmNo) ? { ...m, reactions: lastWsEvent.reactions as ChatMsg['reactions'] } : m))
      );
    } else if (push === 'invite') {
      loadRooms();
    } else if (push === 'status') {
      setStatuses((prev) => ({ ...prev, [Number(lastWsEvent.userNo)]: String(lastWsEvent.status) }));
    }
  }, [lastWsEvent, activeMrNo, loadRooms]);

  const sendMessage = async () => {
    if (!activeMrNo || !input.trim()) return;
    const text = input.trim();
    setInput('');
    const replyNo = replyTo?.mmNo || null;
    setReplyTo(null);
    try {
      await api(`/api/messenger/rooms/${activeMrNo}/messages`, {
        body: { mmType: 'T', mmContents: text, replyNo, clientId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` },
      });
    } catch (e) {
      notify(e instanceof Error ? e.message : '전송 실패', 'error');
    }
  };

  const uploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!activeMrNo || !e.target.files?.[0]) return;
    const file = e.target.files[0];
    if (file.size > 2 * 1024 * 1024) {
      notify('파일은 2MB 이하만 전송할 수 있습니다.', 'error');
      return;
    }
    const dataUrl = await new Promise<string>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.readAsDataURL(file);
    });
    try {
      await api(`/api/messenger/rooms/${activeMrNo}/messages`, {
        body: { mmType: 'F', mmContents: file.name, file: { fileName: file.name, mimeType: file.type, fileSize: file.size, storedData: dataUrl } },
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : '파일 전송 실패', 'error');
    }
    e.target.value = '';
  };

  const openRoom = (mrNo: number) => {
    setActiveMrNo(mrNo);
    setShowDrawer(null);
    loadMessages(mrNo);
  };

  const openDeptRoom = async () => {
    const res = await api<{ room: RoomInfo }>('/api/messenger/source-room', { body: { srcType: 'D', srcNo: currentUser.deptNo } });
    loadRooms();
    openRoom(res.room.mrNo);
  };

  const openSelfRoom = async () => {
    const res = await api<{ room: RoomInfo }>('/api/messenger/rooms', { body: { memberNos: [] } });
    loadRooms();
    openRoom(res.room.mrNo);
  };

  const togglePin = async () => {
    if (!activeRoom) return;
    const res = await api<{ room: RoomInfo }>(`/api/messenger/rooms/${activeRoom.mrNo}/settings`, {
      body: { pinYn: activeRoom.pinYn === 'Y' ? 'N' : 'Y' },
    });
    setActiveRoom(res.room);
    loadRooms();
  };

  const toggleMute = async () => {
    if (!activeRoom) return;
    const next = activeRoom.alertYn === 'Y' ? 'N' : 'Y';
    const res = await api<{ room: RoomInfo }>(`/api/messenger/rooms/${activeRoom.mrNo}/settings`, {
      body: { alertYn: next },
    });
    setActiveRoom(res.room);
    notify(next === 'Y' ? '알림을 켰습니다.' : '알림을 껐습니다.', 'info');
  };

  const openScheduleMsg = async () => {
    if (!activeMrNo) return;
    const text = await prompt('예약 발송할 메시지 내용을 입력하세요');
    if (!text?.trim()) return;
    const dt = new Date(Date.now() + 3600000);
    const defTime = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
    const sendDate = await prompt('발송 시각 (YYYY-MM-DD HH:MM)', defTime);
    if (!sendDate?.trim()) return;
    try {
      await api('/api/messenger/reserves', { body: { mrNo: activeMrNo, rvContents: text.trim(), sendDate: sendDate.trim() } });
      notify('예약 메시지를 등록했습니다.', 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : '등록 실패', 'error');
    }
  };

  const openDrawer = async (kind: 'members' | 'search' | 'bookmarks' | 'reserves') => {
    setShowDrawer(showDrawer === kind ? null : kind);
    if (kind === 'bookmarks') {
      const r = await api<{ items: typeof bookmarks }>('/api/messenger/bookmarks');
      setBookmarks(r.items);
    }
    if (kind === 'reserves') {
      const r = await api<{ reserves: typeof reserves }>('/api/messenger/reserves');
      setReserves(r.reserves);
    }
  };

  const isFloating = mode === 'floating';

  return (
    <div
      className={
        isFloating
          ? 'fixed bottom-4 right-4 z-[1040] w-[calc(100vw-2rem)] sm:w-[420px] h-[600px] max-h-[calc(100vh-5rem)] gw-surface border rounded-[4px] shadow-2xl flex flex-col overflow-hidden gw-layer-enter'
          : 'gw-surface border rounded-[4px] overflow-hidden flex h-[calc(100vh-7.5rem)] min-h-[540px]'
      }
    >
      {isFloating && (
        <div className="flex items-center justify-between px-4 py-2.5 border-b gw-soft shrink-0">
          <span className="font-semibold text-sm">
            {activeRoom ? activeRoom.displayTitle : '사내 메신저'}
          </span>
          <div className="flex items-center gap-1">
            {activeRoom && (
              <button type="button" onClick={() => setActiveMrNo(null)} className="px-2 py-1 text-xs rounded hover:bg-slate-200 dark:hover:bg-slate-700">
                목록
              </button>
            )}
            <button type="button" onClick={onCloseFloating} className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-1 min-h-0 min-w-0 overflow-hidden">
        {/* Room list */}
        <div className={`${isFloating ? (activeMrNo ? 'hidden' : 'w-full') : 'w-full md:w-72 shrink-0 border-r'} flex flex-col min-h-0 min-w-0 ${!isFloating && activeMrNo ? 'hidden md:flex' : ''}`}>
          <div className="p-3 border-b space-y-2">
            <div className="flex items-center justify-between gap-2">
              {!isFloating && <span className="font-semibold text-sm">메신저</span>}
              <div className="flex items-center gap-1 ml-auto">
                <button type="button" onClick={() => setShowNewRoom(true)} className="p-1.5 rounded-[4px] border gw-soft" title="새 대화">
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={openDeptRoom} className="px-2 py-1 rounded-[4px] border gw-soft text-[11px]" title="부서 대화방">
                  부서방
                </button>
                <button type="button" onClick={openSelfRoom} className="px-2 py-1 rounded-[4px] border gw-soft text-[11px]" title="나와의 대화">
                  메모
                </button>
                <button type="button" onClick={() => openDrawer('bookmarks')} className="p-1.5 rounded-[4px] border gw-soft" title="북마크">
                  <Bookmark className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--gw-muted)]" />
              <input
                type="text"
                value={roomQuery}
                onChange={(e) => setRoomQuery(e.target.value)}
                placeholder="대화방 검색"
                className="w-full pl-8 pr-3 py-1.5 text-xs border rounded-[4px] gw-soft"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y">
            {rooms.length === 0 ? (
              <EmptyState text="대화방이 없습니다." />
            ) : (
              rooms.map((r) => {
                const statusKey = r.peerUserNo ? statuses[r.peerUserNo] || 'offline' : undefined;
                const pColor = statusKey ? PRESENCE_META[statusKey]?.color : undefined;
                const active = activeMrNo === r.mrNo;
                return (
                  <button
                    key={r.mrNo}
                    type="button"
                    onClick={() => openRoom(r.mrNo)}
                    className={`w-full flex items-center gap-2.5 p-3 text-left transition-colors ${active ? 'bg-[var(--gw-primary)]/10' : 'hover:bg-[var(--gw-soft)]/70'}`}
                  >
                    <Avatar name={r.displayTitle} size={36} presenceColor={r.mrType === '1' ? pColor : undefined} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-sm truncate flex items-center gap-1">
                          {r.pinYn === 'Y' && <Pin className="w-3 h-3 text-[var(--gw-primary)] shrink-0" />}
                          {r.displayTitle}
                          {r.mrType === '2' && <span className="text-[11px] text-[var(--gw-muted)] font-normal">{r.memberCount}</span>}
                        </span>
                        <span className="text-[10px] text-[var(--gw-muted)] tabular-nums shrink-0">
                          {r.lastMessage ? r.lastMessage.insertDate.slice(11, 16) : ''}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1 mt-0.5">
                        <span className="text-xs text-[var(--gw-muted)] truncate">
                          {r.lastMessage?.text || '대화를 시작해보세요'}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {r.hasMention && <span className="text-[10px] font-bold text-amber-600">@</span>}
                          {r.unreadCount > 0 && (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                              {r.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Active Chat Thread */}
        <div className={`${!activeMrNo && isFloating ? 'hidden' : 'flex-1 flex flex-col min-w-0 min-h-0 w-full overflow-hidden'} ${!isFloating && !activeMrNo ? 'hidden md:flex' : ''}`}>
          {!activeRoom ? (
            <div className="flex-1 flex items-center justify-center text-sm text-[var(--gw-muted)]">
              왼쪽에서 대화방을 선택하거나 새 대화를 시작하세요.
            </div>
          ) : (
            <>
              {!isFloating && (
                <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b gw-soft shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <button type="button" onClick={() => setActiveMrNo(null)} className="md:hidden px-2 py-1 text-xs border rounded">목록</button>
                    <span className="font-semibold text-sm truncate">{activeRoom.displayTitle}</span>
                    {activeRoom.mrType === '2' && <span className="text-xs text-[var(--gw-muted)]">{activeRoom.memberCount}명</span>}
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={togglePin} className={`p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 ${activeRoom.pinYn === 'Y' ? 'text-[var(--gw-primary)]' : ''}`} title="상단 고정">
                      <Pin className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={toggleMute} className={`p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 ${activeRoom.alertYn === 'N' ? 'text-red-500' : ''}`} title="알림 설정">
                      <BellOff className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => openDrawer('search')} className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700" title="검색">
                      <Search className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => openDrawer('members')} className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700" title="참여자">
                      <Users className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => openDrawer('reserves')} className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700" title="예약 메시지">
                      <Clock className="w-4 h-4" />
                    </button>
                    {activeRoom.mrType === '2' && !activeRoom.srcType && (
                      <>
                        <button type="button" onClick={() => setShowInvite(true)} className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700" title="초대">
                          <UserPlus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!(await confirm('대화방을 나가시겠습니까?'))) return;
                            await api(`/api/messenger/rooms/${activeRoom.mrNo}/leave`, { method: 'POST' });
                            setActiveMrNo(null);
                            setActiveRoom(null);
                            loadRooms();
                          }}
                          className="p-1.5 rounded hover:bg-red-100 text-red-500"
                          title="나가기"
                        >
                          <LogOut className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {notice && (
                <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/30 border-b text-xs flex items-center justify-between gap-2 shrink-0">
                  <span className="truncate"><b>공지:</b> {notice.text}</span>
                </div>
              )}

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.map((m) => {
                  if (m.mmType === 'S') {
                    return (
                      <div key={m.mmNo} className="text-center text-[11px] text-[var(--gw-muted)] py-1">
                        {m.mmContents}
                      </div>
                    );
                  }
                  const mine = m.userNo === currentUser.userNo;
                  const unreadCount = members.filter((mem) => mem.userNo !== m.userNo && mem.readNo < m.mmNo).length;
                  const replied = m.replyNo ? messages.find((x) => x.mmNo === m.replyNo) : null;
                  const reactionCounts = Object.entries(
                    m.reactions.reduce<Record<string, number>>((acc, r) => {
                      acc[r.emoji] = (acc[r.emoji] || 0) + 1;
                      return acc;
                    }, {})
                  );

                  return (
                    <div key={m.mmNo} className={`group flex gap-2 ${mine ? 'justify-end' : 'justify-start'}`}>
                      {!mine && <Avatar name={m.userNm} size={30} />}
                      <div className={`max-w-[75%] flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                        {!mine && <span className="text-[11px] text-[var(--gw-muted)] mb-0.5">{m.userNm}</span>}
                        <div className={`flex items-end gap-1.5 ${mine ? 'flex-row-reverse' : 'flex-row'}`}>
                          <div
                            className={`px-3 py-2 rounded-2xl text-sm break-words ${
                              m.deleteFlag === 'Y'
                                ? 'gw-soft italic text-[var(--gw-muted)] text-xs'
                                : mine
                                ? 'gw-btn-primary rounded-tr-sm'
                                : 'gw-soft rounded-tl-sm'
                            }`}
                          >
                            {m.deleteFlag === 'Y' ? (
                              '회수한 메시지입니다.'
                            ) : (
                              <>
                                {replied && (
                                  <div className="mb-1 pb-1 border-b border-current/20 text-[11px] opacity-80 truncate max-w-[240px]">
                                    ↩ {replied.userNm}: {replied.mmContents}
                                  </div>
                                )}
                                {m.mmType === 'F' && m.file ? (
                                  <a href={m.file.storedData || '#'} download={m.file.fileName} className="inline-flex items-center gap-1.5 underline">
                                    <Paperclip className="w-3.5 h-3.5" /> {m.file.fileName} ({formatBytes(m.file.fileSize)})
                                  </a>
                                ) : m.mmType === 'C' && m.mmUrl ? (
                                  <button
                                    type="button"
                                    onClick={() => onOpenShareLink?.(m.mmUrl!)}
                                    className="inline-flex items-center gap-1.5 font-medium underline text-left"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5 shrink-0" /> {m.mmContents}
                                  </button>
                                ) : (
                                  <span className="whitespace-pre-wrap">{m.mmContents}</span>
                                )}
                                {m.editDate && <span className="ml-1 text-[10px] opacity-70">(수정됨)</span>}
                              </>
                            )}
                          </div>
                          <div className="text-[10px] text-[var(--gw-muted)] flex flex-col items-end shrink-0 tabular-nums">
                            {unreadCount > 0 && m.deleteFlag !== 'Y' && <span className="text-amber-600 font-semibold">{unreadCount}</span>}
                            <span>{m.insertDate.slice(11, 16)}</span>
                          </div>
                        </div>

                        {/* Reactions */}
                        {reactionCounts.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {reactionCounts.map(([ek, cnt]) => (
                              <button
                                key={ek}
                                type="button"
                                onClick={async () => {
                                  await api(`/api/messenger/messages/${m.mmNo}/react`, { body: { emoji: ek } });
                                }}
                                className="px-1.5 py-0.5 rounded-full border gw-surface text-[11px] tabular-nums"
                              >
                                {EMOJIS[ek] || '👍'} {cnt}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Quick hover actions */}
                        {m.deleteFlag !== 'Y' && (
                          <div className="hidden group-hover:flex items-center gap-1 mt-1 text-[10px] text-[var(--gw-muted)]">
                            {(['1', '2', '6'] as const).map((ek) => (
                              <button
                                key={ek}
                                type="button"
                                onClick={() => api(`/api/messenger/messages/${m.mmNo}/react`, { body: { emoji: ek } })}
                                className="hover:scale-125 transition-transform"
                              >
                                {EMOJIS[ek]}
                              </button>
                            ))}
                            <button type="button" onClick={() => setReplyTo(m)} className="px-1 hover:text-[var(--gw-text)]">
                              <Reply className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const r = await api<{ bookmarked: boolean }>(`/api/messenger/messages/${m.mmNo}/bookmark`, { method: 'POST' });
                                notify(r.bookmarked ? '북마크에 추가했습니다.' : '북마크를 해제했습니다.', 'info');
                              }}
                              className="px-1 hover:text-[var(--gw-text)]"
                            >
                              <Bookmark className="w-3 h-3" />
                            </button>
                            {mine && (
                              <>
                                {m.mmType === 'T' && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const next = await prompt('메시지 수정', m.mmContents);
                                      if (next?.trim()) {
                                        await api(`/api/messenger/messages/${m.mmNo}/edit`, { body: { mmContents: next.trim() } });
                                      }
                                    }}
                                    className="px-1 hover:text-[var(--gw-text)]"
                                  >
                                    수정
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!(await confirm('메시지를 회수하시겠습니까?'))) return;
                                    await api(`/api/messenger/messages/${m.mmNo}`, { method: 'DELETE' });
                                  }}
                                  className="px-1 hover:text-red-500"
                                >
                                  회수
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>

              {/* Input bar */}
              <div className="p-3 border-t gw-surface shrink-0 space-y-1.5">
                {replyTo && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded gw-soft text-xs">
                    <span className="truncate">↩ <b>{replyTo.userNm}</b>: {replyTo.mmContents}</span>
                    <button type="button" onClick={() => setReplyTo(null)}><X className="w-3.5 h-3.5" /></button>
                  </div>
                )}
                <div className="flex items-center gap-1.5 min-w-0">
                  <label className="p-2 rounded-[4px] border gw-soft cursor-pointer shrink-0" title="파일 전송">
                    <Paperclip className="w-4 h-4" />
                    <input type="file" className="hidden" onChange={uploadFile} />
                  </label>
                  <button type="button" onClick={openScheduleMsg} className="p-2 rounded-[4px] border gw-soft shrink-0" title="예약 발송">
                    <Clock className="w-4 h-4" />
                  </button>
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        sendMessage();
                      }
                    }}
                    placeholder="메시지 입력... (@이름 멘션)"
                    className="flex-1 min-w-0 px-3 py-2 text-sm border rounded-[4px] gw-surface"
                  />
                  <button type="button" onClick={sendMessage} className="p-2 rounded-[4px] gw-btn-primary shrink-0" aria-label="전송">
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right Drawer */}
        {showDrawer && !isFloating && (
          <div className="w-64 border-l flex flex-col shrink-0 gw-surface">
            <div className="flex items-center justify-between px-3 py-2.5 border-b gw-soft text-xs font-semibold">
              <span>
                {showDrawer === 'members' ? `참여자 (${members.length})` :
                 showDrawer === 'search' ? '대화 검색' :
                 showDrawer === 'bookmarks' ? '북마크' : '예약 메시지'}
              </span>
              <button type="button" onClick={() => setShowDrawer(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 text-xs space-y-2">
              {showDrawer === 'members' && members.map((mem) => (
                <div key={mem.userNo} className="flex items-center gap-2 py-1">
                  <Avatar name={mem.userNm} size={26} presenceColor={PRESENCE_META[statuses[mem.userNo] || 'offline']?.color} />
                  <div className="min-w-0">
                    <div className="font-medium truncate">{mem.userNm} {mem.mmRole === 'M' && <span className="text-[10px] gw-text-primary">(방장)</span>}</div>
                    <div className="text-[10px] text-[var(--gw-muted)]">{mem.deptNm}</div>
                  </div>
                </div>
              ))}
              {showDrawer === 'search' && (
                <>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const r = await api<{ messages: ChatMsg[] }>(`/api/messenger/search?mrNo=${activeMrNo || 0}&q=${encodeURIComponent(drawerQuery)}`);
                      setDrawerResults(r.messages);
                    }}
                    className="flex gap-1"
                  >
                    <input type="text" value={drawerQuery} onChange={(e) => setDrawerQuery(e.target.value)} placeholder="키워드" className="flex-1 px-2 py-1 border rounded gw-soft" />
                    <button type="submit" className="px-2 py-1 rounded gw-btn-primary">검색</button>
                  </form>
                  {drawerResults.map((m) => (
                    <div key={m.mmNo} className="p-2 rounded border gw-soft">
                      <div className="font-medium">{m.userNm} · {m.insertDate.slice(5, 16)}</div>
                      <div className="mt-0.5 break-words">{m.mmContents}</div>
                    </div>
                  ))}
                </>
              )}
              {showDrawer === 'bookmarks' && bookmarks.map((b) => (
                <div key={b.mmNo} className="p-2 rounded border gw-soft space-y-1">
                  <div className="font-medium">{b.roomTitle} · {b.userNm}</div>
                  <div className="break-words">{b.mmContents}</div>
                </div>
              ))}
              {showDrawer === 'reserves' && reserves.map((rv) => (
                <div key={rv.rvNo} className="p-2 rounded border gw-soft flex items-start justify-between gap-2">
                  <div>
                    <div className="tabular-nums text-[var(--gw-muted)]">{rv.sendDate.slice(0, 16)}</div>
                    <div className="mt-0.5">{rv.rvContents}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api(`/api/messenger/reserves/${rv.rvNo}`, { method: 'DELETE' });
                      setReserves(reserves.filter((x) => x.rvNo !== rv.rvNo));
                    }}
                    className="text-red-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {showNewRoom && (
        <NewRoomModal
          depts={depts}
          users={users.filter((u) => u.userNo !== currentUser.userNo)}
          onClose={() => setShowNewRoom(false)}
          onCreated={(room) => {
            setShowNewRoom(false);
            loadRooms();
            openRoom(room.mrNo);
          }}
        />
      )}

      {showInvite && activeRoom && (
        <UserMultiPickerModal
          title="대화방 초대"
          depts={depts}
          users={users.filter((u) => !members.some((m) => m.userNo === u.userNo))}
          onClose={() => setShowInvite(false)}
          onConfirm={async (nos) => {
            await api(`/api/messenger/rooms/${activeRoom.mrNo}/invite`, { body: { userNos: nos } });
            setShowInvite(false);
            loadMessages(activeRoom.mrNo);
          }}
        />
      )}
    </div>
  );
}

function NewRoomModal({
  depts,
  users,
  onClose,
  onCreated,
}: {
  depts: DeptItem[];
  users: PublicUser[];
  onClose: () => void;
  onCreated: (room: RoomInfo) => void;
}) {
  const { notify } = useFeedback();
  const [title, setTitle] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [q, setQ] = useState('');
  const [deptNo, setDeptNo] = useState(0);

  const filtered = users.filter((u) => {
    if (deptNo && u.deptNo !== deptNo) return false;
    if (q.trim()) return u.userNm.includes(q.trim()) || u.deptNm.includes(q.trim());
    return true;
  });

  const create = async () => {
    if (selected.length === 0) {
      notify('대화 상대를 1명 이상 선택해주세요.', 'error');
      return;
    }
    const res = await api<{ room: RoomInfo }>('/api/messenger/rooms', {
      body: { memberNos: selected, mrTitle: title.trim() },
    });
    onCreated(res.room);
  };

  return (
    <LayerModal title="새 대화 시작" onClose={onClose} maxWidth={560}>
      <div className="space-y-3 text-sm">
        {selected.length >= 2 && (
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="그룹 대화방 이름 (선택)" className="w-full px-3 py-2 border rounded-[4px] gw-surface" />
        )}
        <div className="flex gap-2">
          <select value={deptNo} onChange={(e) => setDeptNo(Number(e.target.value))} className="px-2.5 py-1.5 text-xs border rounded-[4px] gw-surface">
            <option value={0}>전체 부서</option>
            {depts.map((d) => <option key={d.deptNo} value={d.deptNo}>{d.deptNm}</option>)}
          </select>
          <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름 검색" className="flex-1 px-3 py-1.5 text-xs border rounded-[4px] gw-surface" />
        </div>
        <div className="max-h-64 overflow-y-auto border rounded-[4px] divide-y">
          {filtered.map((u) => {
            const checked = selected.includes(u.userNo);
            return (
              <label key={u.userNo} className="flex items-center gap-2.5 px-3 py-2 hover:bg-[var(--gw-soft)] cursor-pointer">
                <input type="checkbox" checked={checked} onChange={() => setSelected((prev) => (checked ? prev.filter((x) => x !== u.userNo) : [...prev, u.userNo]))} />
                <Avatar name={u.userNm} size={26} />
                <span className="font-medium">{u.userNm}</span>
                <span className="text-xs text-[var(--gw-muted)]">{u.deptNm} · {u.posNm}</span>
              </label>
            );
          })}
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t">
          <button type="button" onClick={onClose} className="px-4 py-1.5 rounded-[4px] border gw-soft">취소</button>
          <button type="button" onClick={create} className="px-4 py-1.5 rounded-[4px] gw-btn-primary font-medium">대화 시작 ({selected.length})</button>
        </div>
      </div>
    </LayerModal>
  );
}
