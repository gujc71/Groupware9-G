import { Router } from 'express';
import {
  addAudit,
  db,
  getDeptName,
  nextId,
  saveDb,
} from '../store.ts';
import type { MsgMessage } from '../types.ts';
import { nowIso } from '../dates.ts';
import { computeUserStatuses, sendToUsers } from '../ws.ts';
import { type AuthedRequest, getClientIp, requireAdminOrPerm, requireAuth, requireMenu } from './common.ts';

export const messengerRouter = Router();

function getRoomDisplayInfo(roomId: number, viewerNo: number) {
  const room = db.msgRooms.find((r) => r.mrNo === roomId);
  if (!room) return null;
  const members = db.msgMembers.filter((m) => m.mrNo === roomId);
  const myMem = members.find((m) => m.userNo === viewerNo);
  if (!myMem) return null;

  let displayTitle = room.mrTitle || '그룹 대화';
  let peerUserNo = 0;
  if (room.mrType === '3') {
    displayTitle = '나와의 대화';
    peerUserNo = viewerNo;
  } else if (room.mrType === '1') {
    const peer = members.find((m) => m.userNo !== viewerNo);
    const peerUser = peer ? db.users.find((u) => u.userNo === peer.userNo) : undefined;
    displayTitle = peerUser ? `${peerUser.userNm}` : '알 수 없음';
    peerUserNo = peer?.userNo || 0;
  }

  const visibleMsgs = db.msgMessages.filter((m) => m.mrNo === roomId && m.mmNo > myMem.joinNo);
  const lastMsg = visibleMsgs[visibleMsgs.length - 1];
  const unreadCount = visibleMsgs.filter(
    (m) => m.mmNo > myMem.readNo && m.userNo !== viewerNo && m.mmType !== 'S' && m.deleteFlag !== 'Y'
  ).length;
  const hasMention = visibleMsgs.some(
    (m) => m.mmNo > myMem.readNo && m.deleteFlag !== 'Y' && m.mentions.includes(viewerNo)
  );

  return {
    mrNo: room.mrNo,
    mrType: room.mrType,
    mrTitle: room.mrTitle,
    displayTitle,
    peerUserNo,
    srcType: room.srcType,
    srcNo: room.srcNo,
    inviteYn: room.inviteYn,
    noticeNo: room.noticeNo,
    memberCount: members.length,
    myRole: myMem.mmRole,
    alertYn: myMem.alertYn,
    pinYn: myMem.pinYn,
    readNo: myMem.readNo,
    lastMessage: lastMsg
      ? {
          mmNo: lastMsg.mmNo,
          mmType: lastMsg.mmType,
          text:
            lastMsg.deleteFlag === 'Y'
              ? '회수한 메시지입니다.'
              : lastMsg.mmType === 'F'
              ? '[파일]'
              : lastMsg.mmType === 'C'
              ? '[공유]'
              : lastMsg.mmContents.slice(0, 50),
          insertDate: lastMsg.insertDate,
        }
      : null,
    unreadCount,
    hasMention,
  };
}

function addSystemMessage(mrNo: number, text: string) {
  const msg: MsgMessage = {
    mmNo: nextId('msg'),
    mrNo,
    userNo: 0,
    userNm: '시스템',
    mmContents: text,
    insertDate: nowIso(),
    mmType: 'S',
    deleteFlag: 'N',
    purgeYn: 'N',
    fwdFlag: 'N',
    mentions: [],
    reactions: [],
  };
  db.msgMessages.push(msg);
  const memberNos = db.msgMembers.filter((m) => m.mrNo === mrNo).map((m) => m.userNo);
  sendToUsers(memberNos, { push: 'message', mrNo, message: msg });
}

messengerRouter.get('/api/messenger/rooms', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const q = String(req.query.q || '').trim().toLowerCase();

  let rooms = db.msgMembers
    .filter((m) => m.userNo === userNo)
    .map((m) => {
      const info = getRoomDisplayInfo(m.mrNo, userNo);
      if (!info) return null;
      if (m.hideNo && (!info.lastMessage || info.lastMessage.mmNo <= m.hideNo)) return null;
      return info;
    })
    .filter((r): r is NonNullable<typeof r> => Boolean(r));

  if (q) {
    rooms = rooms.filter((r) => r.displayTitle.toLowerCase().includes(q));
  }

  rooms.sort((a, b) => {
    if (a.pinYn !== b.pinYn) return a.pinYn === 'Y' ? -1 : 1;
    const da = a.lastMessage?.insertDate || '';
    const dbDate = b.lastMessage?.insertDate || '';
    return dbDate.localeCompare(da);
  });

  const peerNos = rooms.map((r) => r.peerUserNo).filter(Boolean);
  res.json({ rooms, statuses: computeUserStatuses(peerNos) });
});

messengerRouter.post('/api/messenger/rooms', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const memberNos: number[] = Array.from(new Set([user.userNo, ...(Array.isArray(req.body?.memberNos) ? req.body.memberNos.map(Number) : [])]));
  const mrTitle = String(req.body?.mrTitle || '').trim().slice(0, 100);
  const maxMembers = Number(db.config['msg.maxMembers'] || 100);

  if (memberNos.length === 1) {
    // Self chat
    let selfRoom = db.msgRooms.find((r) => r.mrType === '3' && r.userNo === user.userNo);
    if (!selfRoom) {
      const mrNo = nextId('msgRoom');
      selfRoom = { mrNo, mrType: '3', mrTitle: '나와의 대화', userNo: user.userNo, insertDate: nowIso(), inviteYn: 'N' };
      db.msgRooms.push(selfRoom);
      db.msgMembers.push({ mrNo, userNo: user.userNo, readNo: 0, joinNo: 0, mmRole: 'M', alertYn: 'N', pinYn: 'N' });
      saveDb();
    }
    res.json({ room: getRoomDisplayInfo(selfRoom.mrNo, user.userNo) });
    return;
  }

  if (memberNos.length === 2) {
    // 1:1 room (deduplicate)
    const other = memberNos.find((n) => n !== user.userNo)!;
    const existing = db.msgRooms.find(
      (r) =>
        r.mrType === '1' &&
        db.msgMembers.some((m) => m.mrNo === r.mrNo && m.userNo === user.userNo) &&
        db.msgMembers.some((m) => m.mrNo === r.mrNo && m.userNo === other)
    );
    if (existing) {
      const myMem = db.msgMembers.find((m) => m.mrNo === existing.mrNo && m.userNo === user.userNo);
      if (myMem) myMem.hideNo = null;
      saveDb();
      res.json({ room: getRoomDisplayInfo(existing.mrNo, user.userNo) });
      return;
    }
    const mrNo = nextId('msgRoom');
    db.msgRooms.push({ mrNo, mrType: '1', mrTitle: '', userNo: user.userNo, insertDate: nowIso(), inviteYn: 'N' });
    for (const uNo of memberNos) {
      db.msgMembers.push({ mrNo, userNo: uNo, readNo: 0, joinNo: 0, mmRole: 'N', alertYn: 'Y', pinYn: 'N' });
    }
    saveDb();
    sendToUsers(memberNos, { push: 'invite', mrNo });
    res.json({ room: getRoomDisplayInfo(mrNo, user.userNo) });
    return;
  }

  if (memberNos.length > maxMembers) {
    res.status(400).json({ message: `그룹 대화방 인원은 최대 ${maxMembers}명까지 가능합니다.` });
    return;
  }
  const mrNo = nextId('msgRoom');
  db.msgRooms.push({ mrNo, mrType: '2', mrTitle: mrTitle || '그룹 대화', userNo: user.userNo, insertDate: nowIso(), inviteYn: 'Y' });
  for (const uNo of memberNos) {
    db.msgMembers.push({ mrNo, userNo: uNo, readNo: 0, joinNo: 0, mmRole: uNo === user.userNo ? 'M' : 'N', alertYn: 'Y', pinYn: 'N' });
  }
  addSystemMessage(mrNo, `${user.userNm}님이 대화방을 만들었습니다.`);
  saveDb();
  sendToUsers(memberNos, { push: 'invite', mrNo });
  res.json({ room: getRoomDisplayInfo(mrNo, user.userNo) });
});

messengerRouter.post('/api/messenger/source-room', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const srcType: 'D' | 'P' = req.body?.srcType === 'P' ? 'P' : 'D';
  const srcNo = Number(req.body?.srcNo || (srcType === 'D' ? user.deptNo : 0));
  if (!srcNo) {
    res.status(400).json({ message: '대상을 찾을 수 없습니다.' });
    return;
  }

  let room = db.msgRooms.find((r) => r.srcType === srcType && r.srcNo === srcNo);
  let memberNos: number[] = [];
  let title = '';
  if (srcType === 'D') {
    const dept = db.depts.find((d) => d.deptNo === srcNo);
    title = dept?.deptNm || '부서 대화방';
    memberNos = db.users
      .filter((u) => u.deleteFlag !== 'Y' && u.userStatus === 'A' && (u.deptNo === srcNo || db.userDepts.some((ud) => ud.userNo === u.userNo && ud.deptNo === srcNo)))
      .map((u) => u.userNo);
  } else {
    const prj = db.projects.find((p) => p.prNo === srcNo && p.deleteFlag === 'N');
    if (!prj) {
      res.status(404).json({ message: '프로젝트를 찾을 수 없습니다.' });
      return;
    }
    title = prj.prTitle;
    memberNos = prj.members;
  }
  if (!memberNos.includes(user.userNo)) memberNos.push(user.userNo);

  if (!room) {
    const mrNo = nextId('msgRoom');
    room = { mrNo, mrType: '2', mrTitle: title, userNo: user.userNo, insertDate: nowIso(), srcType, srcNo, inviteYn: 'N' };
    db.msgRooms.push(room);
    for (const uNo of memberNos) {
      db.msgMembers.push({ mrNo, userNo: uNo, readNo: 0, joinNo: 0, mmRole: uNo === user.userNo ? 'M' : 'N', alertYn: 'Y', pinYn: 'N' });
    }
  } else {
    room.mrTitle = title;
    for (const uNo of memberNos) {
      if (!db.msgMembers.some((m) => m.mrNo === room!.mrNo && m.userNo === uNo)) {
        db.msgMembers.push({ mrNo: room.mrNo, userNo: uNo, readNo: 0, joinNo: 0, mmRole: 'N', alertYn: 'Y', pinYn: 'N' });
      }
    }
  }
  saveDb();
  res.json({ room: getRoomDisplayInfo(room.mrNo, user.userNo) });
});

messengerRouter.get('/api/messenger/rooms/:mrNo/messages', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const mrNo = Number(req.params.mrNo);
  const myMem = db.msgMembers.find((m) => m.mrNo === mrNo && m.userNo === userNo);
  if (!myMem) {
    res.status(403).json({ message: '대화방 참여자가 아닙니다.' });
    return;
  }
  const room = db.msgRooms.find((r) => r.mrNo === mrNo)!;
  const members = db.msgMembers
    .filter((m) => m.mrNo === mrNo)
    .map((m) => {
      const u = db.users.find((x) => x.userNo === m.userNo);
      return {
        userNo: m.userNo,
        userNm: u?.userNm || '퇴사자',
        deptNm: u ? getDeptName(u.deptNo) : '',
        mmRole: m.mmRole,
        readNo: m.readNo,
        active: Boolean(u && u.deleteFlag !== 'Y' && u.userStatus === 'A'),
      };
    });

  const msgs = db.msgMessages
    .filter((m) => m.mrNo === mrNo && m.mmNo > myMem.joinNo)
    .slice(-150)
    .map((m) => ({
      ...m,
      unreadBy: members.filter((mem) => mem.userNo !== m.userNo && mem.readNo < m.mmNo).length,
      bookmarked: db.msgBookmarks.some((b) => b.userNo === userNo && b.mmNo === m.mmNo),
    }));

  const noticeMsg = room.noticeNo ? db.msgMessages.find((m) => m.mmNo === room.noticeNo && m.deleteFlag !== 'Y') : null;
  const statuses = computeUserStatuses(members.map((m) => m.userNo));

  res.json({
    room: getRoomDisplayInfo(mrNo, userNo),
    members,
    statuses,
    messages: msgs,
    notice: noticeMsg ? { mmNo: noticeMsg.mmNo, text: noticeMsg.mmContents, userNm: noticeMsg.userNm } : null,
  });
});

messengerRouter.post('/api/messenger/rooms/:mrNo/messages', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const mrNo = Number(req.params.mrNo);
  const myMem = db.msgMembers.find((m) => m.mrNo === mrNo && m.userNo === user.userNo);
  if (!myMem) {
    res.status(403).json({ message: '대화방 참여자가 아닙니다.' });
    return;
  }

  const clientId = req.body?.clientId ? String(req.body.clientId).slice(0, 40) : undefined;
  if (clientId) {
    const dup = db.msgMessages.find((m) => m.userNo === user.userNo && m.clientId === clientId);
    if (dup) {
      res.json({ message: dup });
      return;
    }
  }

  const mmType: 'T' | 'F' | 'C' = req.body?.mmType === 'F' ? 'F' : req.body?.mmType === 'C' ? 'C' : 'T';
  const mmContents = String(req.body?.mmContents || '').trim().slice(0, 2000);
  const file = req.body?.file;
  const mmUrl = req.body?.mmUrl ? String(req.body.mmUrl).slice(0, 200) : undefined;
  const replyNo = req.body?.replyNo ? Number(req.body.replyNo) : null;

  if (mmType === 'T' && !mmContents) {
    res.status(400).json({ message: '메시지를 입력해주세요.' });
    return;
  }

  // Block dangerous file extensions
  if (mmType === 'F' && file?.fileName) {
    const blocked = (db.config['msg.blockedExt'] || 'exe,com,bat,cmd,js,msi,jar,iso,apk')
      .split(',')
      .map((x) => x.trim().toLowerCase());
    const ext = String(file.fileName).split('.').pop()?.toLowerCase() || '';
    if (blocked.includes(ext)) {
      res.status(400).json({ message: `보낼 수 없는 파일 형식입니다 (.${ext}).` });
      return;
    }
  }

  // Detect @mentions
  const roomMembers = db.msgMembers.filter((m) => m.mrNo === mrNo);
  const mentions: number[] = [];
  if (mmContents.includes('@전체')) {
    for (const rm of roomMembers) {
      if (rm.userNo !== user.userNo) mentions.push(rm.userNo);
    }
  } else {
    for (const rm of roomMembers) {
      if (rm.userNo === user.userNo) continue;
      const u = db.users.find((x) => x.userNo === rm.userNo);
      if (u && mmContents.includes(`@${u.userNm}`)) {
        mentions.push(u.userNo);
      }
    }
  }

  const msg: MsgMessage = {
    mmNo: nextId('msg'),
    mrNo,
    userNo: user.userNo,
    userNm: user.userNm,
    mmContents: mmContents || (file?.fileName ? file.fileName : ''),
    insertDate: nowIso(),
    mmType,
    file: file
      ? {
          fileNo: nextId('file'),
          fileName: String(file.fileName).slice(0, 100),
          mimeType: String(file.mimeType || 'application/octet-stream'),
          fileSize: Number(file.fileSize || 0),
          storedData: typeof file.storedData === 'string' ? file.storedData.slice(0, 3_000_000) : undefined,
          realName: String(nextId('file')),
        }
      : undefined,
    deleteFlag: 'N',
    purgeYn: 'N',
    replyNo,
    fwdFlag: req.body?.fwdFlag === 'Y' ? 'Y' : 'N',
    clientId,
    mmUrl,
    mentions,
    reactions: [],
  };
  db.msgMessages.push(msg);
  myMem.readNo = msg.mmNo;
  saveDb();

  const recipientNos = roomMembers.map((m) => m.userNo);
  sendToUsers(recipientNos, { push: 'message', mrNo, message: { ...msg, unreadBy: recipientNos.length - 1 } });
  res.json({ message: msg });
});

messengerRouter.post('/api/messenger/rooms/:mrNo/read', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const mrNo = Number(req.params.mrNo);
  const mmNo = Number(req.body?.mmNo || 0);
  const myMem = db.msgMembers.find((m) => m.mrNo === mrNo && m.userNo === userNo);
  if (myMem && mmNo > myMem.readNo) {
    myMem.readNo = mmNo;
    saveDb();
    const memberNos = db.msgMembers.filter((m) => m.mrNo === mrNo).map((m) => m.userNo);
    sendToUsers(memberNos, { push: 'read', mrNo, userNo, readNo: mmNo });
  }
  res.json({ ok: true });
});

messengerRouter.post('/api/messenger/messages/:mmNo/edit', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const msg = db.msgMessages.find((m) => m.mmNo === Number(req.params.mmNo) && m.deleteFlag === 'N');
  if (!msg || msg.userNo !== user.userNo || msg.mmType !== 'T') {
    res.status(403).json({ message: '수정할 수 없는 메시지입니다.' });
    return;
  }
  if (Date.now() - new Date(msg.insertDate.replace(' ', 'T')).getTime() > 24 * 3600 * 1000) {
    res.status(400).json({ message: '24시간이 지난 메시지는 수정할 수 없습니다.' });
    return;
  }
  const text = String(req.body?.mmContents || '').trim().slice(0, 2000);
  if (!text) {
    res.status(400).json({ message: '내용을 입력해주세요.' });
    return;
  }
  msg.editHistory = msg.editHistory || [];
  msg.editHistory.push({ contents: msg.mmContents, editDate: nowIso() });
  msg.mmContents = text;
  msg.editDate = nowIso();
  saveDb();
  const memberNos = db.msgMembers.filter((m) => m.mrNo === msg.mrNo).map((m) => m.userNo);
  sendToUsers(memberNos, { push: 'edit', mrNo: msg.mrNo, mmNo: msg.mmNo, mmContents: text, editDate: msg.editDate });
  res.json({ ok: true });
});

messengerRouter.delete('/api/messenger/messages/:mmNo', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const msg = db.msgMessages.find((m) => m.mmNo === Number(req.params.mmNo) && m.deleteFlag === 'N');
  if (!msg || msg.userNo !== user.userNo) {
    res.status(403).json({ message: '회수할 수 없는 메시지입니다.' });
    return;
  }
  if (Date.now() - new Date(msg.insertDate.replace(' ', 'T')).getTime() > 24 * 3600 * 1000) {
    res.status(400).json({ message: '24시간이 지난 메시지는 회수할 수 없습니다.' });
    return;
  }
  msg.deleteFlag = 'Y';
  msg.deleteDate = nowIso();
  msg.mentions = [];
  msg.reactions = [];
  db.msgBookmarks = db.msgBookmarks.filter((b) => b.mmNo !== msg.mmNo);
  const room = db.msgRooms.find((r) => r.mrNo === msg.mrNo);
  if (room && room.noticeNo === msg.mmNo) room.noticeNo = null;
  saveDb();
  const memberNos = db.msgMembers.filter((m) => m.mrNo === msg.mrNo).map((m) => m.userNo);
  sendToUsers(memberNos, { push: 'recall', mrNo: msg.mrNo, mmNo: msg.mmNo });
  res.json({ ok: true });
});

messengerRouter.post('/api/messenger/messages/:mmNo/react', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const emoji = String(req.body?.emoji || '1');
  const msg = db.msgMessages.find((m) => m.mmNo === Number(req.params.mmNo) && m.deleteFlag === 'N');
  if (!msg) {
    res.status(404).json({ message: '메시지를 찾을 수 없습니다.' });
    return;
  }
  const idx = msg.reactions.findIndex((r) => r.userNo === userNo && r.emoji === emoji);
  if (idx !== -1) msg.reactions.splice(idx, 1);
  else msg.reactions.push({ userNo, emoji });
  saveDb();
  const memberNos = db.msgMembers.filter((m) => m.mrNo === msg.mrNo).map((m) => m.userNo);
  sendToUsers(memberNos, { push: 'react', mrNo: msg.mrNo, mmNo: msg.mmNo, reactions: msg.reactions });
  res.json({ reactions: msg.reactions });
});

messengerRouter.post('/api/messenger/messages/:mmNo/bookmark', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const mmNo = Number(req.params.mmNo);
  const idx = db.msgBookmarks.findIndex((b) => b.userNo === userNo && b.mmNo === mmNo);
  let bookmarked = false;
  if (idx !== -1) db.msgBookmarks.splice(idx, 1);
  else {
    db.msgBookmarks.push({ userNo, mmNo, insertDate: nowIso() });
    bookmarked = true;
  }
  saveDb();
  res.json({ bookmarked });
});

messengerRouter.get('/api/messenger/bookmarks', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const items = db.msgBookmarks
    .filter((b) => b.userNo === userNo)
    .map((b) => {
      const m = db.msgMessages.find((x) => x.mmNo === b.mmNo && x.deleteFlag !== 'Y');
      if (!m) return null;
      const room = getRoomDisplayInfo(m.mrNo, userNo);
      return { ...m, roomTitle: room?.displayTitle || '' };
    })
    .filter(Boolean);
  res.json({ items });
});

messengerRouter.post('/api/messenger/rooms/:mrNo/settings', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const mrNo = Number(req.params.mrNo);
  const myMem = db.msgMembers.find((m) => m.mrNo === mrNo && m.userNo === userNo);
  const room = db.msgRooms.find((r) => r.mrNo === mrNo);
  if (!myMem || !room) {
    res.status(404).json({ message: '대화방을 찾을 수 없습니다.' });
    return;
  }
  if (req.body?.pinYn === 'Y' || req.body?.pinYn === 'N') myMem.pinYn = req.body.pinYn;
  if (['Y', 'M', 'N'].includes(req.body?.alertYn)) myMem.alertYn = req.body.alertYn;
  if (req.body?.hide === 'Y') {
    const last = db.msgMessages.filter((m) => m.mrNo === mrNo).pop();
    myMem.hideNo = last?.mmNo || 0;
  }
  if (req.body?.mrTitle && room.mrType === '2' && !room.srcType && myMem.mmRole === 'M') {
    room.mrTitle = String(req.body.mrTitle).slice(0, 100);
    addSystemMessage(mrNo, `${req.currentUser!.userNm}님이 방 이름을 '${room.mrTitle}'(으)로 변경했습니다.`);
  }
  if (req.body?.noticeNo !== undefined) {
    const canNotice = room.mrType !== '2' || room.srcType || myMem.mmRole === 'M';
    if (canNotice) {
      room.noticeNo = req.body.noticeNo ? Number(req.body.noticeNo) : null;
    }
  }
  if (req.body?.inviteYn === 'Y' || req.body?.inviteYn === 'N') {
    if (myMem.mmRole === 'M' && !room.srcType) room.inviteYn = req.body.inviteYn;
  }
  saveDb();
  res.json({ room: getRoomDisplayInfo(mrNo, userNo) });
});

messengerRouter.post('/api/messenger/rooms/:mrNo/invite', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const mrNo = Number(req.params.mrNo);
  const room = db.msgRooms.find((r) => r.mrNo === mrNo && r.mrType === '2' && !r.srcType);
  const myMem = db.msgMembers.find((m) => m.mrNo === mrNo && m.userNo === user.userNo);
  if (!room || !myMem || (myMem.mmRole !== 'M' && room.inviteYn !== 'Y')) {
    res.status(403).json({ message: '초대 권한이 없습니다.' });
    return;
  }
  const userNos: number[] = Array.isArray(req.body?.userNos) ? req.body.userNos.map(Number) : [];
  const lastNo = db.msgMessages.filter((m) => m.mrNo === mrNo).pop()?.mmNo || 0;
  const addedNames: string[] = [];
  for (const uNo of userNos) {
    if (db.msgMembers.some((m) => m.mrNo === mrNo && m.userNo === uNo)) continue;
    const u = db.users.find((x) => x.userNo === uNo && x.deleteFlag !== 'Y' && x.userStatus === 'A');
    if (!u) continue;
    db.msgMembers.push({ mrNo, userNo: uNo, readNo: lastNo, joinNo: lastNo, mmRole: 'N', alertYn: 'Y', pinYn: 'N' });
    addedNames.push(u.userNm);
  }
  if (addedNames.length > 0) {
    addSystemMessage(mrNo, `${user.userNm}님이 ${addedNames.join(', ')}님을 초대했습니다.`);
    sendToUsers(userNos, { push: 'invite', mrNo });
  }
  saveDb();
  res.json({ ok: true });
});

messengerRouter.post('/api/messenger/rooms/:mrNo/leave', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const mrNo = Number(req.params.mrNo);
  const room = db.msgRooms.find((r) => r.mrNo === mrNo);
  if (!room || room.mrType !== '2' || room.srcType) {
    res.status(400).json({ message: '나갈 수 없는 대화방입니다.' });
    return;
  }
  const myMem = db.msgMembers.find((m) => m.mrNo === mrNo && m.userNo === user.userNo);
  if (!myMem) {
    res.status(404).json({ message: '참여자가 아닙니다.' });
    return;
  }
  db.msgMembers = db.msgMembers.filter((m) => !(m.mrNo === mrNo && m.userNo === user.userNo));
  if (myMem.mmRole === 'M') {
    const nextManager = db.msgMembers.find((m) => m.mrNo === mrNo);
    if (nextManager) nextManager.mmRole = 'M';
  }
  addSystemMessage(mrNo, `${user.userNm}님이 나갔습니다.`);
  saveDb();
  res.json({ ok: true });
});

messengerRouter.get('/api/messenger/search', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const q = String(req.query.q || '').trim().toLowerCase();
  const mrNo = Number(req.query.mrNo || 0);
  const type = String(req.query.type || ''); // '' | F | link
  const myRooms = new Set(db.msgMembers.filter((m) => m.userNo === userNo).map((m) => m.mrNo));

  const results = db.msgMessages
    .filter((m) => {
      if (m.deleteFlag === 'Y' || m.mmType === 'S') return false;
      if (!myRooms.has(m.mrNo)) return false;
      if (mrNo && m.mrNo !== mrNo) return false;
      if (type === 'F' && m.mmType !== 'F') return false;
      if (type === 'link' && !/https?:\/\//.test(m.mmContents) && m.mmType !== 'C') return false;
      if (q && !m.mmContents.toLowerCase().includes(q) && !(m.file?.fileName || '').toLowerCase().includes(q)) return false;
      return true;
    })
    .slice(-50)
    .reverse();

  res.json({ messages: results });
});

messengerRouter.get('/api/messenger/reserves', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  res.json({ reserves: db.msgReserves.filter((r) => r.userNo === req.currentUser!.userNo) });
});

messengerRouter.post('/api/messenger/reserves', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const mrNo = Number(req.body?.mrNo || 0);
  const rvContents = String(req.body?.rvContents || '').trim().slice(0, 2000);
  const sendDate = String(req.body?.sendDate || '').replace('T', ' ');
  if (!mrNo || !rvContents || !sendDate) {
    res.status(400).json({ message: '대화방, 내용, 발송 시각을 입력해주세요.' });
    return;
  }
  const myCount = db.msgReserves.filter((r) => r.userNo === user.userNo && r.rvStatus === 'W').length;
  if (myCount >= 20) {
    res.status(400).json({ message: '예약 메시지는 최대 20건까지 등록할 수 있습니다.' });
    return;
  }
  const created = {
    rvNo: nextId('msgReserve'),
    mrNo,
    userNo: user.userNo,
    rvContents,
    sendDate: sendDate.length === 16 ? `${sendDate}:00` : sendDate,
    rvStatus: 'W' as const,
  };
  db.msgReserves.push(created);
  saveDb();
  res.json({ reserve: created });
});

messengerRouter.delete('/api/messenger/reserves/:rvNo', requireAuth, requireMenu('messenger'), (req: AuthedRequest, res) => {
  db.msgReserves = db.msgReserves.filter((r) => !(r.rvNo === Number(req.params.rvNo) && r.userNo === req.currentUser!.userNo));
  saveDb();
  res.json({ ok: true });
});

// Admin: Messenger Settings & Two-Admin Audit Request Workflow
messengerRouter.get('/api/admin/messenger', requireAuth, requireAdminOrPerm(), (_req, res) => {
  res.json({
    config: {
      retentionDays: Number(db.config['msg.retentionDays'] || 0),
      recallDays: Number(db.config['msg.recallDays'] || 30),
      keepHours: Number(db.config['msg.keepHours'] || 0),
      maxMembers: Number(db.config['msg.maxMembers'] || 100),
      blockedExt: db.config['msg.blockedExt'] || '',
    },
    requests: db.msgAuditReqs.sort((a, b) => b.insertDate.localeCompare(a.insertDate)),
  });
});

messengerRouter.post('/api/admin/messenger/config', requireAuth, requireAdminOrPerm(), (req: AuthedRequest, res) => {
  db.config['msg.retentionDays'] = String(Math.max(0, Math.min(3650, Number(req.body?.retentionDays || 0))));
  db.config['msg.recallDays'] = String(Math.max(0, Math.min(3650, Number(req.body?.recallDays || 30))));
  db.config['msg.keepHours'] = String(Math.max(0, Math.min(12, Number(req.body?.keepHours || 0))));
  db.config['msg.maxMembers'] = String(Math.max(2, Math.min(300, Number(req.body?.maxMembers || 100))));
  db.config['msg.blockedExt'] = String(req.body?.blockedExt || '').slice(0, 200);
  addAudit(req.currentUser!.userNo, req.currentUser!.userNm, '관리', '메신저 운영 설정 변경', getClientIp(req));
  saveDb();
  res.json({ ok: true });
});

messengerRouter.post('/api/admin/messenger/requests', requireAuth, requireAdminOrPerm(), (req: AuthedRequest, res) => {
  const actor = req.currentUser!;
  const targetNo = Number(req.body?.targetNo || 0);
  const fromDate = String(req.body?.fromDate || '');
  const toDate = String(req.body?.toDate || '');
  const rqKeyword = String(req.body?.rqKeyword || '').slice(0, 50);
  const rqReason = String(req.body?.rqReason || '').trim().slice(0, 500);
  const target = db.users.find((u) => u.userNo === targetNo);
  if (!target || !fromDate || !toDate || rqReason.length < 5) {
    res.status(400).json({ message: '대상, 기간, 사유(5자 이상)를 입력해주세요.' });
    return;
  }
  const reqItem = {
    rqNo: nextId('msgAuditReq'),
    userNo: actor.userNo,
    userNm: actor.userNm,
    targetNo: target.userNo,
    targetNm: target.userNm,
    fromDate,
    toDate,
    rqKeyword,
    rqReason,
    rqStatus: 'W' as const,
    insertDate: nowIso(),
  };
  db.msgAuditReqs.unshift(reqItem);
  addAudit(actor.userNo, actor.userNm, '관리', `메시지 열람 신청 (대상: ${target.userNm})`, getClientIp(req));
  saveDb();
  res.json({ request: reqItem });
});

messengerRouter.post('/api/admin/messenger/requests/:rqNo/approve', requireAuth, requireAdminOrPerm(), (req: AuthedRequest, res) => {
  const actor = req.currentUser!;
  const rq = db.msgAuditReqs.find((r) => r.rqNo === Number(req.params.rqNo));
  if (!rq || rq.rqStatus !== 'W') {
    res.status(400).json({ message: '승인 대기 중인 신청이 아닙니다.' });
    return;
  }
  if (rq.userNo === actor.userNo || rq.targetNo === actor.userNo) {
    res.status(403).json({ message: '신청자나 대상자가 아닌 다른 관리자만 승인/반려할 수 있습니다.' });
    return;
  }
  const decision: 'A' | 'R' = req.body?.decision === 'R' ? 'R' : 'A';
  rq.rqStatus = decision;
  rq.approverNo = actor.userNo;
  rq.approverNm = actor.userNm;
  rq.approveDate = nowIso();
  addAudit(actor.userNo, actor.userNm, '관리', `메시지 열람 ${decision === 'A' ? '승인' : '반려'} (#${rq.rqNo})`, getClientIp(req));
  saveDb();
  res.json({ request: rq });
});

messengerRouter.get('/api/admin/messenger/requests/:rqNo/messages', requireAuth, requireAdminOrPerm(), (req: AuthedRequest, res) => {
  const actor = req.currentUser!;
  const rq = db.msgAuditReqs.find((r) => r.rqNo === Number(req.params.rqNo));
  if (!rq || rq.rqStatus !== 'A' || rq.userNo !== actor.userNo) {
    res.status(403).json({ message: '승인된 신청자 본인만 열람할 수 있습니다.' });
    return;
  }
  if (rq.approveDate && Date.now() - new Date(rq.approveDate.replace(' ', 'T')).getTime() > 7 * 86400000) {
    res.status(403).json({ message: '열람 가능 기간(7일)이 만료되었습니다.' });
    return;
  }
  const list = db.msgMessages.filter((m) => {
    if (m.userNo !== rq.targetNo) return false;
    const dt = m.insertDate.slice(0, 10);
    if (dt < rq.fromDate || dt > rq.toDate) return false;
    if (rq.rqKeyword && !m.mmContents.includes(rq.rqKeyword)) return false;
    return true;
  });
  addAudit(actor.userNo, actor.userNm, '메시지 열람', `신청 #${rq.rqNo} (${rq.targetNm}, ${list.length}건)`, getClientIp(req));
  saveDb();
  res.json({ messages: list.slice(0, 50) });
});
