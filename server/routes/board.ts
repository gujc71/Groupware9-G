import { Router } from 'express';
import {
  canViewBoardGroup,
  canViewBoardPost,
  db,
  getDeptName,
  nextId,
  pushAlert,
  saveDb,
} from '../store.ts';
import { nowIso, todayStr } from '../dates.ts';
import type { TblBoardReply } from '../types.ts';
import { type AuthedRequest, requireAuth, requireMenu } from './common.ts';

function sortRepliesAsTree(replies: TblBoardReply[]): TblBoardReply[] {
  const byId = new Map<number, TblBoardReply>();
  for (const r of replies) byId.set(r.reNo, r);

  const byParent = new Map<number, TblBoardReply[]>();
  const roots: TblBoardReply[] = [];

  for (const r of replies) {
    const isChild = r.reParent && r.reParent !== r.reNo && byId.has(r.reParent);
    if (isChild) {
      const list = byParent.get(r.reParent) || [];
      list.push(r);
      byParent.set(r.reParent, list);
    } else {
      roots.push(r);
    }
  }

  const cmp = (a: TblBoardReply, b: TblBoardReply) => {
    const d = a.reDate.localeCompare(b.reDate);
    if (d !== 0) return d;
    return a.reNo - b.reNo;
  };

  roots.sort(cmp);
  for (const list of byParent.values()) list.sort(cmp);

  const result: TblBoardReply[] = [];
  const visited = new Set<number>();
  const visit = (node: TblBoardReply, depth: number) => {
    if (visited.has(node.reNo)) return;
    visited.add(node.reNo);
    result.push({ ...node, reDepth: Math.min(5, depth) });
    const children = byParent.get(node.reNo) || [];
    for (const child of children) {
      visit(child, depth + 1);
    }
  };
  for (const root of roots) visit(root, 0);
  return result;
}

export const boardRouter = Router();
boardRouter.use('/api/board', requireAuth, requireMenu('board'));

boardRouter.get('/api/board/groups', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const groups = db.boardGroups.filter((g) => canViewBoardGroup(user, g));
  res.json({
    groups: groups.map((g) => ({
      ...g,
      canWrite: g.bgReadOnly !== 'Y' || user.userRole === 'A' || user.userRole === 'M',
    })),
  });
});

boardRouter.get('/api/board/posts', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const bgNo = Number(req.query.bgNo || 0);
  const mode = String(req.query.mode || 'normal'); // normal | temp | reserve | user
  const targetUserNo = Number(req.query.userNo || 0);
  const q = String(req.query.q || '').trim().toLowerCase();
  const scope = String(req.query.scope || 'title,memo,user');
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.max(1, Math.min(100, Number(req.query.pageSize || db.userConfigs[user.userNo]?.rows || 10)));
  const now = nowIso();
  const today = todayStr();

  let list = db.boards.filter((b) => {
    if (b.brdDeleteFlag === 'Y') return false;
    const bg = db.boardGroups.find((g) => g.bgNo === b.bgNo);
    if (!bg) return false;
    if (mode === 'temp') return b.brdTemp === 'Y' && b.userNo === user.userNo;
    if (mode === 'reserve') return b.brdTemp === 'N' && Boolean(b.openDate && b.openDate > now) && b.userNo === user.userNo;
    if (b.brdTemp === 'Y') return false;
    if (b.openDate && b.openDate > now && b.userNo !== user.userNo) return false;
    if (bgNo && b.bgNo !== bgNo) return false;
    if (mode === 'user' && targetUserNo && b.userNo !== targetUserNo) return false;
    return canViewBoardPost(user, b.deptNo, bg, b.userNo, b.brdTemp, b.openDate);
  });

  if (q) {
    const scopes = new Set(scope.split(','));
    list = list.filter((b) => {
      if (scopes.has('title') && b.brdTitle.toLowerCase().includes(q)) return true;
      if (scopes.has('memo') && b.brdMemo.toLowerCase().includes(q)) return true;
      if (scopes.has('user') && b.userNm.toLowerCase().includes(q)) return true;
      return false;
    });
  }

  list.sort((a, b) => b.brdDate.localeCompare(a.brdDate));

  const formatRow = (b: typeof list[number]) => ({
    brdNo: b.brdNo,
    bgNo: b.bgNo,
    bgName: db.boardGroups.find((g) => g.bgNo === b.bgNo)?.bgName || '',
    brdTitle: b.brdTitle,
    userNo: b.userNo,
    userNm: b.userNm,
    deptNm: b.deptNm,
    brdDate: b.brdDate,
    openDate: b.openDate,
    lastDate: b.lastDate,
    brdNotice: b.brdNotice,
    brdMust: b.brdMust,
    brdTemp: b.brdTemp,
    brdLike: b.brdLike,
    readCount: db.boardReads.filter((r) => r.brdNo === b.brdNo).length,
    isRead: db.boardReads.some((r) => r.brdNo === b.brdNo && r.userNo === user.userNo),
    replyCount: db.boardReplies.filter((r) => r.brdNo === b.brdNo && r.reDeleteFlag === 'N').length,
    fileCount: b.files.length,
  });

  // Top 3 active notices on normal list
  const notices =
    mode === 'normal'
      ? list
          .filter((b) => {
            if (b.brdNotice !== 'Y') return false;
            if (b.noticeStart && b.noticeStart > today) return false;
            if (b.noticeEnd && b.noticeEnd < today) return false;
            return true;
          })
          .slice(0, 3)
          .map(formatRow)
      : [];

  const total = list.length;
  const start = (page - 1) * pageSize;
  const items = list.slice(start, start + pageSize).map(formatRow);

  res.json({ total, page, pageSize, notices, items });
});

boardRouter.get('/api/board/posts/:brdNo', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const brdNo = Number(req.params.brdNo);
  const post = db.boards.find((b) => b.brdNo === brdNo && b.brdDeleteFlag === 'N');
  if (!post) {
    res.status(404).json({ message: '게시글을 찾을 수 없습니다.' });
    return;
  }
  const bg = db.boardGroups.find((g) => g.bgNo === post.bgNo);
  if (!bg || !canViewBoardPost(user, post.deptNo, bg, post.userNo, post.brdTemp, post.openDate)) {
    res.status(403).json({ message: '조회 권한이 없습니다.' });
    return;
  }

  // Record read
  if (post.brdTemp === 'N' && !db.boardReads.some((r) => r.brdNo === brdNo && r.userNo === user.userNo)) {
    db.boardReads.push({ brdNo, userNo: user.userNo, readDate: nowIso() });
    saveDb();
  }
  // Mark related board alerts read
  const alertUrl = `boardRead:${brdNo}`;
  for (const a of db.alerts) {
    if (a.userNo === user.userNo && a.alUrl === alertUrl && !a.readDate) {
      a.readDate = nowIso();
    }
  }

  const replies = sortRepliesAsTree(
    db.boardReplies.filter((r) => r.brdNo === brdNo && r.reDeleteFlag === 'N')
  );

  res.json({
    post: {
      ...post,
      bgName: bg.bgName,
      bgReply: bg.bgReply,
      bgNotice: bg.bgNotice,
      readCount: db.boardReads.filter((r) => r.brdNo === brdNo).length,
      liked: db.boardLikes.some((l) => l.brdNo === brdNo && l.userNo === user.userNo),
      isReserved: Boolean(post.openDate && post.openDate > nowIso()),
      canEdit: post.userNo === user.userNo,
      canSeeReaders: post.brdMust !== 'N' && (post.userNo === user.userNo || user.userRole === 'A'),
    },
    replies,
  });
});

boardRouter.post('/api/board/posts', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const brdNo = Number(req.body?.brdNo || 0);
  const bgNo = Number(req.body?.bgNo || 0);
  const brdTitle = String(req.body?.brdTitle || '').trim();
  const brdMemo = String(req.body?.brdMemo || '');
  const brdTemp: 'Y' | 'N' = req.body?.brdTemp === 'Y' ? 'Y' : 'N';
  const reqNotice = req.body?.brdNotice === 'Y';
  const noticeStart = req.body?.noticeStart ? String(req.body.noticeStart) : undefined;
  const noticeEnd = req.body?.noticeEnd ? String(req.body.noticeEnd) : undefined;
  const reqMust = req.body?.brdMust === 'Y';
  const openDateRaw = req.body?.openDate ? String(req.body.openDate).replace('T', ' ') : undefined;
  const openDate = openDateRaw && openDateRaw.length === 16 ? `${openDateRaw}:00` : openDateRaw;
  const files = Array.isArray(req.body?.files) ? req.body.files : [];

  if (!brdTitle || brdTitle.length > 250) {
    res.status(400).json({ message: '제목은 1~250자로 입력해주세요.' });
    return;
  }
  if (noticeStart && noticeEnd && noticeEnd < noticeStart) {
    res.status(400).json({ message: '공지 종료일이 시작일보다 빠를 수 없습니다.' });
    return;
  }

  const canPrivileged = user.userRole === 'A' || user.userRole === 'M';
  const now = nowIso();

  if (brdNo) {
    const existing = db.boards.find((b) => b.brdNo === brdNo && b.brdDeleteFlag === 'N');
    if (!existing) {
      res.status(404).json({ message: '게시글을 찾을 수 없습니다.' });
      return;
    }
    if (existing.userNo !== user.userNo) {
      res.status(403).json({ message: '작성자만 수정할 수 있습니다.' });
      return;
    }
    const targetBgNo = existing.brdTemp === 'Y' && bgNo ? bgNo : existing.bgNo;
    const bg = db.boardGroups.find((g) => g.bgNo === targetBgNo && g.bgDeleteFlag === 'N');
    if (!bg) {
      res.status(400).json({ message: '유효하지 않은 게시판입니다.' });
      return;
    }
    existing.bgNo = targetBgNo;
    existing.brdTitle = brdTitle;
    existing.brdMemo = brdMemo;
    existing.brdTemp = existing.brdTemp === 'N' ? 'N' : brdTemp;
    existing.brdNotice = canPrivileged && bg.bgNotice === 'Y' && reqNotice ? 'Y' : 'N';
    existing.noticeStart = existing.brdNotice === 'Y' ? noticeStart : undefined;
    existing.noticeEnd = existing.brdNotice === 'Y' ? noticeEnd : undefined;
    if (canPrivileged && reqMust && existing.brdMust === 'N') existing.brdMust = 'Y';
    if (!reqMust && existing.brdMust !== 'S') existing.brdMust = 'N';
    if (existing.brdTemp === 'N' && openDate && openDate > now) {
      existing.openDate = openDate;
      existing.brdDate = openDate;
    } else if (existing.brdTemp === 'N' && existing.openDate && (!openDate || openDate <= now)) {
      existing.openDate = undefined;
      existing.brdDate = now;
    }
    existing.lastDate = now;
    if (req.body?.files !== undefined) {
      existing.files = files.slice(0, 10).map((f: Record<string, unknown>) => ({
        fileNo: Number(f.fileNo || nextId('file')),
        fileName: String(f.fileName || 'file').slice(0, 100),
        mimeType: String(f.mimeType || 'application/octet-stream'),
        fileSize: Number(f.fileSize || 0),
        storedData: typeof f.storedData === 'string' ? f.storedData.slice(0, 3_000_000) : undefined,
        realName: String(f.realName || nextId('file')),
      }));
    }
    saveDb();
    res.json({ brdNo: existing.brdNo });
    return;
  }

  const bg = db.boardGroups.find((g) => g.bgNo === bgNo && g.bgDeleteFlag === 'N' && g.bgUsed === 'Y');
  if (!bg) {
    res.status(400).json({ message: '게시판을 선택해주세요.' });
    return;
  }
  if (bg.bgReadOnly === 'Y' && !canPrivileged) {
    res.status(403).json({ message: '이 게시판에는 부서장과 관리자만 글을 쓸 수 있습니다.' });
    return;
  }

  const newBrdNo = nextId('board');
  const postDate = openDate && openDate > now ? openDate : now;
  const created = {
    brdNo: newBrdNo,
    bgNo,
    brdTitle,
    userNo: user.userNo,
    userNm: user.userNm,
    deptNo: user.deptNo,
    deptNm: getDeptName(user.deptNo),
    brdMemo,
    brdDate: postDate,
    brdNotice: canPrivileged && bg.bgNotice === 'Y' && reqNotice ? ('Y' as const) : ('N' as const),
    noticeStart: canPrivileged && bg.bgNotice === 'Y' && reqNotice ? noticeStart : undefined,
    noticeEnd: canPrivileged && bg.bgNotice === 'Y' && reqNotice ? noticeEnd : undefined,
    brdMust: canPrivileged && reqMust ? ('Y' as const) : ('N' as const),
    brdTemp,
    openDate: openDate && openDate > now ? openDate : undefined,
    brdLike: 0,
    brdDeleteFlag: 'N' as const,
    lastDate: now,
    files: files.slice(0, 10).map((f: Record<string, unknown>) => ({
      fileNo: nextId('file'),
      fileName: String(f.fileName || 'file').slice(0, 100),
      mimeType: String(f.mimeType || 'application/octet-stream'),
      fileSize: Number(f.fileSize || 0),
      storedData: typeof f.storedData === 'string' ? f.storedData.slice(0, 3_000_000) : undefined,
      realName: String(nextId('file')),
    })),
  };
  db.boards.push(created);

  // Immediately notify must-read targets if not temp/scheduled
  if (created.brdMust === 'Y' && created.brdTemp === 'N' && !created.openDate) {
    notifyMustRead(created.brdNo);
  }
  saveDb();
  res.json({ brdNo: newBrdNo });
});

export function notifyMustRead(brdNo: number): number {
  const post = db.boards.find((b) => b.brdNo === brdNo && b.brdDeleteFlag === 'N');
  if (!post) return 0;
  const bg = db.boardGroups.find((g) => g.bgNo === post.bgNo);
  if (!bg) return 0;
  let count = 0;
  for (const u of db.users) {
    if (u.deleteFlag === 'Y' || u.userStatus !== 'A' || u.userNo === post.userNo) continue;
    if (!canViewBoardPost(u, post.deptNo, bg, post.userNo, 'N')) continue;
    if (db.boardReads.some((r) => r.brdNo === brdNo && r.userNo === u.userNo)) continue;
    pushAlert(u.userNo, '공지', `[필독] ${post.brdTitle}`, `boardRead:${brdNo}`, post.userNo, post.userNm);
    count++;
  }
  post.brdMust = 'S';
  saveDb();
  return count;
}

boardRouter.delete('/api/board/posts/:brdNo', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const brdNo = Number(req.params.brdNo);
  const post = db.boards.find((b) => b.brdNo === brdNo && b.brdDeleteFlag === 'N');
  if (!post) {
    res.status(404).json({ message: '게시글을 찾을 수 없습니다.' });
    return;
  }
  if (post.userNo !== user.userNo) {
    res.status(403).json({ message: '작성자만 삭제할 수 있습니다.' });
    return;
  }
  post.brdDeleteFlag = 'Y';
  saveDb();
  res.json({ ok: true });
});

boardRouter.post('/api/board/posts/:brdNo/like', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const brdNo = Number(req.params.brdNo);
  const post = db.boards.find((b) => b.brdNo === brdNo && b.brdDeleteFlag === 'N');
  if (!post) {
    res.status(404).json({ message: '게시글을 찾을 수 없습니다.' });
    return;
  }
  if (db.boardLikes.some((l) => l.brdNo === brdNo && l.userNo === user.userNo)) {
    res.json({ brdLike: post.brdLike, liked: true });
    return;
  }
  db.boardLikes.push({ brdNo, userNo: user.userNo });
  post.brdLike += 1;
  saveDb();
  res.json({ brdLike: post.brdLike, liked: true });
});

boardRouter.get('/api/board/posts/:brdNo/readers', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const brdNo = Number(req.params.brdNo);
  const post = db.boards.find((b) => b.brdNo === brdNo && b.brdDeleteFlag === 'N');
  if (!post) {
    res.status(404).json({ message: '게시글을 찾을 수 없습니다.' });
    return;
  }
  if (post.userNo !== user.userNo && user.userRole !== 'A') {
    res.status(403).json({ message: '확인 현황은 작성자와 관리자만 볼 수 있습니다.' });
    return;
  }
  const bg = db.boardGroups.find((g) => g.bgNo === post.bgNo)!;
  const targets = db.users.filter(
    (u) => u.deleteFlag !== 'Y' && u.userStatus === 'A' && u.userNo !== post.userNo && canViewBoardPost(u, post.deptNo, bg, post.userNo, 'N')
  );
  const readList = [];
  const unreadList = [];
  for (const t of targets) {
    const rd = db.boardReads.find((r) => r.brdNo === brdNo && r.userNo === t.userNo);
    if (rd) {
      readList.push({ userNo: t.userNo, userNm: t.userNm, deptNm: getDeptName(t.deptNo), readDate: rd.readDate });
    } else {
      unreadList.push({ userNo: t.userNo, userNm: t.userNm, deptNm: getDeptName(t.deptNo) });
    }
  }
  res.json({ readList, unreadList });
});

boardRouter.post('/api/board/posts/:brdNo/readers/remind', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const brdNo = Number(req.params.brdNo);
  const post = db.boards.find((b) => b.brdNo === brdNo && b.brdDeleteFlag === 'N');
  if (!post || (post.userNo !== user.userNo && user.userRole !== 'A')) {
    res.status(403).json({ message: '권한이 없습니다.' });
    return;
  }
  const count = notifyMustRead(brdNo);
  res.json({ count, message: `${count}명에게 알렸습니다.` });
});

boardRouter.post('/api/board/posts/:brdNo/replies', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const brdNo = Number(req.params.brdNo);
  const post = db.boards.find((b) => b.brdNo === brdNo && b.brdDeleteFlag === 'N');
  if (!post) {
    res.status(404).json({ message: '게시글을 찾을 수 없습니다.' });
    return;
  }
  const reMemo = String(req.body?.reMemo || '').trim();
  if (!reMemo || reMemo.length > 500) {
    res.status(400).json({ message: '댓글은 1~500자로 입력해주세요.' });
    return;
  }
  const reNoEdit = Number(req.body?.reNo || 0);
  if (reNoEdit) {
    const existing = db.boardReplies.find((r) => r.reNo === reNoEdit && r.reDeleteFlag === 'N');
    if (!existing || existing.userNo !== user.userNo) {
      res.status(403).json({ message: '본인 댓글만 수정할 수 있습니다.' });
      return;
    }
    existing.reMemo = reMemo;
    existing.lastDate = nowIso();
    saveDb();
    res.json({ reply: existing });
    return;
  }

  const parentNo = Number(req.body?.reParent || 0);
  const existingReplies = db.boardReplies.filter((r) => r.brdNo === brdNo && r.reDeleteFlag === 'N');
  let depth = 0;
  const newReNo = nextId('boardReply');

  if (parentNo) {
    const parent = existingReplies.find((r) => r.reNo === parentNo);
    if (parent) {
      depth = Math.min(5, parent.reDepth + 1);
    }
  }

  const reply: TblBoardReply = {
    reNo: newReNo,
    brdNo,
    userNo: user.userNo,
    userNm: user.userNm,
    reMemo,
    reParent: parentNo && existingReplies.some((r) => r.reNo === parentNo) ? parentNo : newReNo,
    reDepth: depth,
    reOrder: 0,
    reDate: nowIso(),
    reDeleteFlag: 'N' as const,
  };
  db.boardReplies.push(reply);

  // Re-normalize reOrder contiguously in true parent-before-child tree order
  const ordered = sortRepliesAsTree([...existingReplies, reply]);
  ordered.forEach((item, idx) => {
    const target = db.boardReplies.find((r) => r.reNo === item.reNo);
    if (target) {
      target.reOrder = idx + 1;
      target.reDepth = item.reDepth;
    }
  });

  // Notify post author & other commenters
  const notifySet = new Set<number>([post.userNo, ...existingReplies.map((r) => r.userNo)]);
  notifySet.delete(user.userNo);
  for (const targetNo of notifySet) {
    pushAlert(targetNo, '공지', `${user.userNm}님의 댓글: ${post.brdTitle}`, `boardRead:${brdNo}`, user.userNo, user.userNm);
  }
  saveDb();
  res.json({ reply });
});

boardRouter.delete('/api/board/replies/:reNo', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const reNo = Number(req.params.reNo);
  const reply = db.boardReplies.find((r) => r.reNo === reNo && r.reDeleteFlag === 'N');
  if (!reply) {
    res.status(404).json({ message: '댓글을 찾을 수 없습니다.' });
    return;
  }
  if (reply.userNo !== user.userNo) {
    res.status(403).json({ message: '본인 댓글만 삭제할 수 있습니다.' });
    return;
  }
  const hasChild = db.boardReplies.some((r) => r.brdNo === reply.brdNo && r.reDeleteFlag === 'N' && r.reParent === reNo && r.reNo !== reNo);
  if (hasChild) {
    res.status(400).json({ message: '답글이 달린 댓글은 삭제할 수 없습니다.' });
    return;
  }
  reply.reDeleteFlag = 'Y';
  saveDb();
  res.json({ ok: true });
});
