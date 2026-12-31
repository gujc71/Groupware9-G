import React, { useEffect, useState } from 'react';
import { Eye, Heart, Megaphone, Paperclip, Search, Share2, Trash2, Users } from 'lucide-react';
import { api } from '../../api';
import type { PublicUser } from '../../types';
import { formatBytes } from '../../types';
import { useFeedback } from '../ui/FeedbackContext';
import { Avatar, EmptyState, Fab, LayerModal, Pagination, StatusTag } from '../ui/Primitives';
import { RichEditor, SafeHtml } from '../ui/RichEditor';

interface BoardGroup {
  bgNo: number;
  bgName: string;
  bgReply: 'Y' | 'N';
  bgReadOnly: 'Y' | 'N';
  bgNotice: 'Y' | 'N';
  bgDept: 'N' | 'Y' | 'S';
  canWrite: boolean;
}

interface PostRow {
  brdNo: number;
  bgNo: number;
  bgName: string;
  brdTitle: string;
  userNo: number;
  userNm: string;
  brdDate: string;
  openDate?: string;
  brdNotice: 'Y' | 'N';
  brdMust: 'N' | 'Y' | 'S';
  readCount: number;
  isRead: boolean;
  replyCount: number;
  fileCount: number;
}

export function BoardView({
  user,
  selectedBgNo,
  mode = 'normal',
  filterUserNo,
  openPostNo,
  onSelectBg,
  onModeChange,
  onOpenPostChange,
  onShare,
}: {
  user: PublicUser;
  selectedBgNo: number;
  mode?: 'normal' | 'temp' | 'reserve' | 'user';
  filterUserNo?: number;
  openPostNo?: number | null;
  onSelectBg: (bgNo: number) => void;
  onModeChange: (m: 'normal' | 'temp' | 'reserve' | 'user', uNo?: number) => void;
  onOpenPostChange: (brdNo: number | null) => void;
  onShare: (title: string, url: string) => void;
}) {
  const { notify, confirm } = useFeedback();
  const [groups, setGroups] = useState<BoardGroup[]>([]);
  const [notices, setNotices] = useState<PostRow[]>([]);
  const [items, setItems] = useState<PostRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [editingPost, setEditingPost] = useState<number | 'new' | null>(null);
  const [readersModal, setReadersModal] = useState<{ brdNo: number; readList: Array<{ userNm: string; deptNm: string; readDate: string }>; unreadList: Array<{ userNm: string; deptNm: string }> } | null>(null);

  const loadGroups = () => {
    api<{ groups: BoardGroup[] }>('/api/board/groups').then((r) => setGroups(r.groups)).catch(() => {});
  };

  const loadPosts = (p = page) => {
    const params = new URLSearchParams({
      bgNo: String(selectedBgNo || 0),
      mode,
      userNo: String(filterUserNo || 0),
      q,
      page: String(p),
    });
    api<{ total: number; page: number; notices: PostRow[]; items: PostRow[] }>(`/api/board/posts?${params}`)
      .then((res) => {
        setTotal(res.total);
        setNotices(res.notices);
        setItems(res.items);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadGroups();
  }, []);

  useEffect(() => {
    setPage(1);
    loadPosts(1);
  }, [selectedBgNo, mode, filterUserNo]);

  const activeGroup = groups.find((g) => g.bgNo === selectedBgNo);
  const canWrite = selectedBgNo ? Boolean(activeGroup?.canWrite) : groups.some((g) => g.canWrite);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[var(--gw-line)]">
        <div>
          <h1 className="text-[18px] font-semibold text-[var(--gw-text)]">
            {mode === 'user' ? '작성자별 게시글' : activeGroup ? activeGroup.bgName : '전체 게시글'}
          </h1>
          <p className="text-xs text-[var(--gw-muted)] mt-0.5">
            {activeGroup
              ? `${activeGroup.bgDept === 'Y' ? '부서별 게시판' : '전사 게시판'}${activeGroup.bgReadOnly === 'Y' ? ' · 읽기전용(관리자 작성)' : ''}`
              : '왼쪽 게시판 메뉴에서 하위 게시판을 선택할 수 있습니다.'}
          </p>
        </div>
        {mode === 'user' && (
          <button type="button" onClick={() => onModeChange('normal')} className="px-3 py-1.5 text-xs border border-[var(--gw-line)] rounded-[3px] gw-soft hover:opacity-90">
            전체 목록으로
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 max-w-md">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--gw-muted)]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadPosts(1)}
            placeholder="제목, 내용, 작성자 검색"
            className="w-full pl-8 pr-3 py-1.5 text-[13px] border rounded-[3px] gw-surface"
          />
        </div>
        <button type="button" onClick={() => loadPosts(1)} className="px-3.5 py-1.5 text-[13px] rounded-[3px] gw-btn-primary font-medium whitespace-nowrap">검색</button>
      </div>

      <div className="gw-surface border border-[var(--gw-line)] rounded-[4px] overflow-hidden">
        <div className="hidden md:grid grid-cols-[60px_1fr_100px_100px_60px_60px_100px] items-center px-3.5 py-2 border-b border-[var(--gw-line)] gw-soft text-[12px] font-medium text-[var(--gw-muted)]">
          <span className="text-center">번호</span>
          <span>제목</span>
          <span className="text-center">작성자</span>
          <span className="text-center">일자</span>
          <span className="text-center">조회</span>
          <span className="text-center">첨부</span>
          <span className="text-center">게시판</span>
        </div>

        <div className="divide-y divide-[var(--gw-row-line)]">
          {notices.map((n) => (
            <button
              key={`n-${n.brdNo}`}
              type="button"
              onClick={() => onOpenPostChange(n.brdNo)}
              className="w-full grid grid-cols-1 md:grid-cols-[60px_1fr_100px_100px_60px_60px_100px] items-center px-3.5 py-2 bg-[var(--gw-soft)]/50 hover:bg-[var(--gw-soft)] text-left transition-colors"
              style={{ minHeight: 'var(--gw-list-height)' }}
            >
              <span className="hidden md:flex justify-center"><Megaphone className="w-3.5 h-3.5 text-[#b94a48]" /></span>
              <span className="flex items-center gap-1.5 min-w-0 font-medium text-[13px]">
                <span className="md:hidden"><Megaphone className="w-3.5 h-3.5 text-[#b94a48]" /></span>
                {n.brdMust !== 'N' && <StatusTag label="필독" color={n.isRead ? '#64748b' : '#b94a48'} />}
                <span className="truncate gw-text-primary hover:underline">{n.brdTitle}</span>
                {n.replyCount > 0 && <span className="text-xs text-[var(--gw-muted)] shrink-0">({n.replyCount})</span>}
              </span>
              <span className="hidden md:block text-center text-[12.5px] truncate">{n.userNm}</span>
              <span className="hidden md:block text-center text-[12px] tabular-nums text-[var(--gw-muted)]">{n.brdDate.slice(0, 10)}</span>
              <span className="hidden md:block text-center text-[12px] tabular-nums text-[var(--gw-muted)]">{n.readCount}</span>
              <span className="hidden md:flex justify-center">{n.fileCount > 0 && <Paperclip className="w-3.5 h-3.5 text-[var(--gw-muted)]" />}</span>
              <span className="hidden md:block text-center text-[12px] text-[var(--gw-muted)] truncate">{n.bgName}</span>
            </button>
          ))}

          {items.length === 0 ? (
            <EmptyState text="게시글이 없습니다." />
          ) : (
            items.map((b, i) => (
              <button
                key={b.brdNo}
                type="button"
                onClick={() => onOpenPostChange(b.brdNo)}
                className="w-full grid grid-cols-1 md:grid-cols-[60px_1fr_100px_100px_60px_60px_100px] items-center px-3.5 py-2 hover:bg-[var(--gw-soft)]/70 text-left transition-colors"
                style={{ minHeight: 'var(--gw-list-height)' }}
              >
                <span className="hidden md:block text-center text-[12px] tabular-nums text-[var(--gw-muted)]">{total - (page - 1) * 10 - i}</span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[13px]">
                    {b.brdMust !== 'N' && <StatusTag label="필독" color={b.isRead ? '#64748b' : '#b94a48'} />}
                    <span className="truncate gw-text-primary hover:underline">{b.brdTitle}</span>
                    {b.replyCount > 0 && <span className="text-xs text-[var(--gw-muted)] tabular-nums shrink-0">({b.replyCount})</span>}
                  </div>
                  <div className="md:hidden text-xs text-[var(--gw-muted)] mt-0.5">{b.userNm} · {b.brdDate.slice(0, 10)} · {b.bgName}</div>
                </div>
                <span
                  className="hidden md:block text-center text-[12.5px] truncate hover:underline"
                  onClick={(e) => {
                    e.stopPropagation();
                    onModeChange('user', b.userNo);
                  }}
                >
                  {b.userNm}
                </span>
                <span className="hidden md:block text-center text-[12px] tabular-nums text-[var(--gw-muted)]">{b.brdDate.slice(0, 10)}</span>
                <span className="hidden md:block text-center text-[12px] tabular-nums text-[var(--gw-muted)]">{b.readCount}</span>
                <span className="hidden md:flex justify-center">{b.fileCount > 0 && <Paperclip className="w-3.5 h-3.5 text-[var(--gw-muted)]" />}</span>
                <span className="hidden md:block text-center text-[12px] text-[var(--gw-muted)] truncate">{b.bgName}</span>
              </button>
            ))
          )}
        </div>
      </div>

      <Pagination total={total} page={page} pageSize={10} onChange={(p) => { setPage(p); loadPosts(p); }} />

      {canWrite && <Fab label="글쓰기" onClick={() => setEditingPost('new')} />}

      {openPostNo && (
        <BoardReadLayer
          brdNo={openPostNo}
          user={user}
          onClose={() => { onOpenPostChange(null); loadPosts(page); }}
          onEdit={() => { setEditingPost(openPostNo); onOpenPostChange(null); }}
          onShare={onShare}
          onOpenReaders={async () => {
            try {
              const r = await api<{ readList: Array<{ userNm: string; deptNm: string; readDate: string }>; unreadList: Array<{ userNm: string; deptNm: string }> }>(`/api/board/posts/${openPostNo}/readers`);
              setReadersModal({ brdNo: openPostNo, ...r });
            } catch (err) {
              notify((err as Error).message, 'error');
            }
          }}
        />
      )}

      {editingPost !== null && (
        <BoardFormLayer
          user={user}
          groups={groups.filter((g) => g.canWrite)}
          brdNo={editingPost === 'new' ? 0 : editingPost}
          defaultBgNo={selectedBgNo || groups.find((g) => g.canWrite)?.bgNo || 0}
          onClose={() => setEditingPost(null)}
          onSaved={() => { setEditingPost(null); loadPosts(page); }}
        />
      )}

      {readersModal && (
        <LayerModal title="필독 확인 현황" onClose={() => setReadersModal(null)} maxWidth={640}>
          <div className="flex justify-end mb-3">
            <button
              type="button"
              onClick={async () => {
                const res = await api<{ message: string }>(`/api/board/posts/${readersModal.brdNo}/readers/remind`, { method: 'POST' });
                notify(res.message, 'success');
              }}
              className="px-3 py-1.5 text-xs rounded-[4px] gw-btn-primary"
            >
              미확인자에게 다시 알리기
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <h4 className="font-semibold text-xs text-red-600 mb-2">읽지 않음 ({readersModal.unreadList.length}명)</h4>
              <div className="space-y-1 max-h-72 overflow-y-auto border rounded-[4px] p-2">
                {readersModal.unreadList.map((u, i) => (
                  <div key={i} className="text-xs py-1 px-2 rounded gw-soft">{u.userNm} · {u.deptNm}</div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="font-semibold text-xs text-emerald-600 mb-2">읽음 ({readersModal.readList.length}명)</h4>
              <div className="space-y-1 max-h-72 overflow-y-auto border rounded-[4px] p-2">
                {readersModal.readList.map((u, i) => (
                  <div key={i} className="flex justify-between text-xs py-1 px-2 rounded gw-soft">
                    <span>{u.userNm} · {u.deptNm}</span>
                    <span className="text-[var(--gw-muted)] tabular-nums">{u.readDate.slice(5, 16)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </LayerModal>
      )}
    </div>
  );
}

function BoardReadLayer({
  brdNo,
  user,
  onClose,
  onEdit,
  onShare,
  onOpenReaders,
}: {
  brdNo: number;
  user: PublicUser;
  onClose: () => void;
  onEdit: () => void;
  onShare: (title: string, url: string) => void;
  onOpenReaders: () => void;
}) {
  const { notify, confirm } = useFeedback();
  const [post, setPost] = useState<Record<string, unknown> | null>(null);
  const [replies, setReplies] = useState<Array<{ reNo: number; userNo: number; userNm: string; reMemo: string; reDepth: number; reDate: string }>>([]);
  const [replyText, setReplyText] = useState('');
  const [replyTarget, setReplyTarget] = useState<number>(0);

  const load = () => {
    api<{ post: Record<string, unknown>; replies: typeof replies }>(`/api/board/posts/${brdNo}`)
      .then((res) => {
        setPost(res.post);
        setReplies(res.replies);
      })
      .catch((err) => notify(err.message, 'error'));
  };

  useEffect(() => {
    load();
  }, [brdNo]);

  if (!post) return <LayerModal title="게시글" onClose={onClose}><EmptyState text="불러오는 중..." /></LayerModal>;

  const files = (post.files as Array<{ fileNo: number; fileName: string; fileSize: number; storedData?: string }>) || [];

  return (
    <LayerModal title={String(post.bgName || '게시글')} onClose={onClose} maxWidth={920}>
      <div className="space-y-4">
        <div className="border-b pb-3">
          <div className="flex items-center gap-2">
            {post.brdMust !== 'N' && <StatusTag label="필독" color="#dc2626" />}
            {post.brdNotice === 'Y' && <StatusTag label="공지" color="#2563eb" />}
            <h2 className="text-lg font-bold">{String(post.brdTitle)}</h2>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--gw-muted)] mt-2">
            <span>{String(post.userNm)} ({String(post.deptNm)}) · {String(post.brdDate).slice(0, 16)}</span>
            <span className="flex items-center gap-3 tabular-nums">
              <span className="inline-flex items-center gap-1"><Eye className="w-3.5 h-3.5" />{String(post.readCount)}</span>
              <span className="inline-flex items-center gap-1"><Heart className="w-3.5 h-3.5" />{String(post.brdLike)}</span>
            </span>
          </div>
        </div>

        <div className="min-h-[160px] py-2">
          <SafeHtml html={String(post.brdMemo || '')} />
        </div>

        {files.length > 0 && (
          <div className="border rounded-[4px] p-3 gw-soft space-y-1.5">
            <div className="text-xs font-medium text-[var(--gw-muted)]">첨부파일 ({files.length})</div>
            {files.map((f) => (
              <div key={f.fileNo} className="flex items-center justify-between text-xs">
                <a
                  href={f.storedData || '#'}
                  download={f.fileName}
                  className="inline-flex items-center gap-1.5 gw-text-primary hover:underline"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  {f.fileName}
                </a>
                <span className="text-[var(--gw-muted)] tabular-nums">{formatBytes(f.fileSize)}</span>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t">
          <div>
            {!post.liked && (
              <button
                type="button"
                onClick={async () => {
                  const res = await api<{ brdLike: number }>(`/api/board/posts/${brdNo}/like`, { method: 'POST' });
                  setPost({ ...post, brdLike: res.brdLike, liked: true });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border rounded-[4px] gw-surface hover:bg-[var(--gw-soft)]"
              >
                <Heart className="w-3.5 h-3.5 text-rose-500" />
                좋아요
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {Boolean(post.canSeeReaders) && (
              <button type="button" onClick={onOpenReaders} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border rounded-[4px] gw-surface">
                <Users className="w-3.5 h-3.5" /> 확인 현황
              </button>
            )}
            <button type="button" onClick={() => onShare(String(post.brdTitle), `boardRead:${brdNo}`)} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border rounded-[4px] gw-surface">
              <Share2 className="w-3.5 h-3.5" /> 공유
            </button>
            {Boolean(post.canEdit) && (
              <>
                <button type="button" onClick={onEdit} className="px-3 py-1.5 text-xs border rounded-[4px] gw-surface">수정</button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!(await confirm('게시글을 삭제하시겠습니까?'))) return;
                    await api(`/api/board/posts/${brdNo}`, { method: 'DELETE' });
                    notify('삭제되었습니다.', 'success');
                    onClose();
                  }}
                  className="px-3 py-1.5 text-xs rounded-[4px] border border-[#ebccd1] text-[#b94a48] hover:bg-red-50 dark:hover:bg-red-950/50"
                >
                  삭제
                </button>
              </>
            )}
            <button type="button" onClick={onClose} className="px-3 py-1.5 text-xs border rounded-[4px] gw-soft">닫기</button>
          </div>
        </div>

        {post.bgReply === 'Y' && (
          <div className="pt-4 border-t space-y-3">
            <h4 className="text-sm font-semibold">댓글 ({replies.length})</h4>
            <div className="space-y-2">
              {replies.map((r) => (
                <div key={r.reNo} className="p-2.5 rounded-[4px] border gw-soft" style={{ marginLeft: r.reDepth * 20 }}>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <Avatar name={r.userNm} size={22} />
                      <span className="font-semibold">{r.userNm}</span>
                      <span className="text-[var(--gw-muted)] tabular-nums">{r.reDate.slice(0, 16)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setReplyTarget(r.reNo)} className="gw-text-primary hover:underline">답글</button>
                      {r.userNo === user.userNo && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (!(await confirm('댓글을 삭제하시겠습니까?'))) return;
                            try {
                              await api(`/api/board/replies/${r.reNo}`, { method: 'DELETE' });
                              load();
                            } catch (err) {
                              notify((err as Error).message, 'error');
                            }
                          }}
                          className="text-red-500 hover:underline"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-sm mt-1 whitespace-pre-wrap">{r.reMemo}</p>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              {replyTarget > 0 && (
                <div className="text-xs text-[var(--gw-muted)] flex items-center gap-2">
                  <span>답글 작성 중</span>
                  <button type="button" onClick={() => setReplyTarget(0)} className="gw-text-primary hover:underline">취소</button>
                </div>
              )}
              <div className="flex gap-2">
                <textarea
                  rows={2}
                  maxLength={500}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="댓글을 입력하세요 (최대 500자)"
                  className="flex-1 px-3 py-2 text-sm border rounded-[4px] gw-surface"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!replyText.trim()) return;
                    await api(`/api/board/posts/${brdNo}/replies`, { body: { reMemo: replyText, reParent: replyTarget } });
                    setReplyText('');
                    setReplyTarget(0);
                    load();
                  }}
                  className="px-4 py-2 text-sm font-medium rounded-[4px] gw-btn-primary shrink-0"
                >
                  등록
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </LayerModal>
  );
}

function BoardFormLayer({
  user,
  groups,
  brdNo,
  defaultBgNo,
  onClose,
  onSaved,
}: {
  user: PublicUser;
  groups: BoardGroup[];
  brdNo: number;
  defaultBgNo: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { notify } = useFeedback();
  const [bgNo, setBgNo] = useState(defaultBgNo);
  const [brdTitle, setBrdTitle] = useState('');
  const [brdMemo, setBrdMemo] = useState('');
  const [brdNotice, setBrdNotice] = useState(false);
  const [noticeStart, setNoticeStart] = useState('');
  const [noticeEnd, setNoticeEnd] = useState('');
  const [brdMust, setBrdMust] = useState(false);
  const [files, setFiles] = useState<Array<{ fileName: string; fileSize: number; mimeType: string; storedData: string }>>([]);

  useEffect(() => {
    if (brdNo) {
      api<{ post: Record<string, unknown> }>(`/api/board/posts/${brdNo}`).then(({ post }) => {
        setBgNo(Number(post.bgNo));
        setBrdTitle(String(post.brdTitle || ''));
        setBrdMemo(String(post.brdMemo || ''));
        setBrdNotice(post.brdNotice === 'Y');
        setNoticeStart(String(post.noticeStart || ''));
        setNoticeEnd(String(post.noticeEnd || ''));
        setBrdMust(post.brdMust !== 'N');
      });
    }
  }, [brdNo]);

  const canPrivileged = user.userRole === 'A' || user.userRole === 'M';
  const curGroup = groups.find((g) => g.bgNo === bgNo);

  const submit = async () => {
    try {
      await api('/api/board/posts', {
        body: {
          brdNo, bgNo, brdTitle, brdMemo,
          brdTemp: 'N',
          brdNotice: brdNotice ? 'Y' : 'N',
          noticeStart, noticeEnd,
          brdMust: brdMust ? 'Y' : 'N',
          files,
        },
      });
      notify('게시글이 저장되었습니다.', 'success');
      onSaved();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    for (const f of fileList) {
      const reader = new FileReader();
      reader.onload = () => {
        setFiles((prev) => [...prev, { fileName: f.name, fileSize: f.size, mimeType: f.type, storedData: String(reader.result || '') }]);
      };
      reader.readAsDataURL(f);
    }
  };

  return (
    <LayerModal title={brdNo ? '게시글 수정' : '새 게시글 작성'} onClose={onClose} maxWidth={960}>
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1">게시판</label>
            <select value={bgNo} onChange={(e) => setBgNo(Number(e.target.value))} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface">
              {groups.map((g) => <option key={g.bgNo} value={g.bgNo}>{g.bgName}</option>)}
            </select>
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium mb-1">제목</label>
            <input value={brdTitle} onChange={(e) => setBrdTitle(e.target.value)} maxLength={250} placeholder="제목을 입력하세요" className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          {canPrivileged && curGroup?.bgNotice === 'Y' && (
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={brdNotice} onChange={(e) => setBrdNotice(e.target.checked)} />
              <span>공지</span>
            </label>
          )}
          {brdNotice && (
            <div className="flex items-center gap-1.5">
              <input type="date" value={noticeStart} onChange={(e) => setNoticeStart(e.target.value)} className="px-2 py-1 border rounded gw-surface" />
              <span>~</span>
              <input type="date" value={noticeEnd} onChange={(e) => setNoticeEnd(e.target.value)} className="px-2 py-1 border rounded gw-surface" />
            </div>
          )}
          {canPrivileged && (
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={brdMust} onChange={(e) => setBrdMust(e.target.checked)} />
              <span>필독</span>
            </label>
          )}
        </div>

        <RichEditor value={brdMemo} onChange={setBrdMemo} minHeight={240} />

        <div className="space-y-1.5">
          <label className="block text-xs font-medium">첨부파일</label>
          <input type="file" multiple onChange={handleFile} className="text-xs" />
          {files.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-1">
              {files.map((f, i) => (
                <span key={i} className="inline-flex items-center gap-1.5 px-2 py-1 text-xs rounded border gw-soft">
                  {f.fileName}
                  <button type="button" onClick={() => setFiles((p) => p.filter((_, idx) => idx !== i))}>×</button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t">
          <button type="button" onClick={submit} className="px-4 py-2 text-sm font-medium rounded-[4px] gw-btn-primary">저장</button>
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm border rounded-[4px] gw-soft">취소</button>
        </div>
      </div>
    </LayerModal>
  );
}
