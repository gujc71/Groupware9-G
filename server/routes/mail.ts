import { Router } from 'express';
import type { NextFunction, Response } from 'express';
import { db, nextId, pushAlert, saveDb } from '../store.ts';
import { encryptValue, isSafeMailHost } from '../crypto.ts';
import { todayStr } from '../dates.ts';
import { type AuthedRequest, requireAuth, requireMenu } from './common.ts';

export const mailRouter = Router();
mailRouter.use('/api/mail', requireAuth, requireMenu('mail'));

const DEFAULT_FOLDERS = ['INBOX', 'SENT', 'DRAFTS', 'SPAM', 'TRASH'];

function requireMailAccount(req: AuthedRequest, res: Response, next: NextFunction) {
  const userNo = req.currentUser!.userNo;
  const acc = db.mailAccounts.find((a) => a.userNo === userNo);
  if (!acc) {
    res.status(400).json({
      message: '등록된 IMAP/SMTP 메일 계정이 없습니다. 개인 설정에서 계정을 먼저 등록해주세요.',
      accountRequired: true,
    });
    return;
  }
  next();
}

mailRouter.get('/api/mail/account', (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const acc = db.mailAccounts.find((a) => a.userNo === userNo);
  if (!acc) {
    res.json({ account: null });
    return;
  }
  res.json({
    account: {
      emiNo: acc.emiNo,
      emiImap: acc.emiImap,
      emiImapPort: acc.emiImapPort,
      emiSmtp: acc.emiSmtp,
      emiSmtpPort: acc.emiSmtpPort,
      emiUser: acc.emiUser,
      emiSign: acc.emiSign,
      emiError: acc.emiError,
      entryDate: acc.entryDate,
      hasPassword: Boolean(acc.emiPw),
      clearOnLogout: Boolean(acc.clearOnLogout),
    },
  });
});

mailRouter.post('/api/mail/account', (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const emiImap = String(req.body?.emiImap || '').trim();
  const emiImapPort = String(req.body?.emiImapPort || '993');
  const emiSmtp = String(req.body?.emiSmtp || '').trim();
  const emiSmtpPort = String(req.body?.emiSmtpPort || '465');
  const emiUser = String(req.body?.emiUser || '').trim();
  const emiPw = String(req.body?.emiPw || '');
  const emiSign = String(req.body?.emiSign || '').slice(0, 1000);
  const clearOnLogout = Boolean(req.body?.clearOnLogout);

  if (!isSafeMailHost(emiImap) || !isSafeMailHost(emiSmtp)) {
    res.status(400).json({ message: '유효하지 않거나 허용되지 않는 메일 서버 주소입니다.' });
    return;
  }
  if (!['993', '143'].includes(emiImapPort)) {
    res.status(400).json({ message: 'IMAP 포트는 993(SSL) 또는 143(STARTTLS)만 허용됩니다.' });
    return;
  }
  if (!['465', '587', '25'].includes(emiSmtpPort)) {
    res.status(400).json({ message: 'SMTP 포트는 465(SSL), 587, 25만 허용됩니다.' });
    return;
  }
  if (!emiUser) {
    res.status(400).json({ message: '메일 계정을 입력해주세요.' });
    return;
  }

  let acc = db.mailAccounts.find((a) => a.userNo === userNo);
  if (acc) {
    const serverChanged = acc.emiImap !== emiImap || acc.emiUser !== emiUser;
    if (serverChanged && !emiPw) {
      res.status(400).json({ message: '서버나 계정을 변경할 때는 비밀번호를 다시 입력해야 합니다.' });
      return;
    }
    acc.emiImap = emiImap;
    acc.emiImapPort = emiImapPort;
    acc.emiSmtp = emiSmtp;
    acc.emiSmtpPort = emiSmtpPort;
    acc.emiUser = emiUser;
    acc.emiSign = emiSign;
    acc.clearOnLogout = clearOnLogout;
    if (emiPw) acc.emiPw = encryptValue(emiPw);
    acc.emiError = 'N';
  } else {
    if (!emiPw) {
      res.status(400).json({ message: '메일 계정 비밀번호(또는 앱 비밀번호)를 입력해주세요.' });
      return;
    }
    acc = {
      emiNo: nextId('mailAcc'),
      userNo,
      emiImap,
      emiImapPort,
      emiSmtp,
      emiSmtpPort,
      emiUser,
      emiPw: encryptValue(emiPw),
      emiSign,
      emiError: 'N',
      entryDate: todayStr(),
      clearOnLogout,
    };
    db.mailAccounts.push(acc);
  }
  saveDb();
  res.json({ ok: true });
});

mailRouter.delete('/api/mail/account', (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  db.mailAccounts = db.mailAccounts.filter((a) => a.userNo !== userNo);
  saveDb();
  res.json({ ok: true });
});

mailRouter.use(['/api/mail/folders', '/api/mail/messages', '/api/mail/move', '/api/mail/delete', '/api/mail/send'], requireMailAccount);

mailRouter.get('/api/mail/folders', (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const custom = db.mailFolders[userNo] || [];
  const allNames = ['INBOX', ...custom, 'SENT', 'DRAFTS', 'SPAM', 'TRASH'];
  const folders = allNames.map((name) => ({
    name,
    isDefault: DEFAULT_FOLDERS.includes(name),
    unread: db.mailMessages.filter((m) => m.userNo === userNo && m.folder === name && !m.seen).length,
    total: db.mailMessages.filter((m) => m.userNo === userNo && m.folder === name).length,
  }));
  res.json({ folders });
});

mailRouter.post('/api/mail/folders', (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const name = String(req.body?.name || '').trim().slice(0, 50);
  const oldName = String(req.body?.oldName || '').trim();
  if (!name || /[%*"\\]/.test(name)) {
    res.status(400).json({ message: '사용할 수 없는 문자가 포함된 메일함 이름입니다.' });
    return;
  }
  const custom = db.mailFolders[userNo] || [];
  if (oldName) {
    if (DEFAULT_FOLDERS.includes(oldName)) {
      res.status(400).json({ message: '기본 메일함 이름은 바꿀 수 없습니다.' });
      return;
    }
    const idx = custom.indexOf(oldName);
    if (idx !== -1) {
      custom[idx] = name;
      for (const m of db.mailMessages) {
        if (m.userNo === userNo && m.folder === oldName) m.folder = name;
      }
    }
  } else if (!custom.includes(name) && !DEFAULT_FOLDERS.includes(name)) {
    custom.push(name);
  }
  db.mailFolders[userNo] = custom;
  saveDb();
  res.json({ ok: true });
});

mailRouter.delete('/api/mail/folders/:name', (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const name = decodeURIComponent(req.params.name);
  if (DEFAULT_FOLDERS.includes(name)) {
    res.status(400).json({ message: '기본 메일함은 삭제할 수 없습니다.' });
    return;
  }
  const hasMails = db.mailMessages.some((m) => m.userNo === userNo && m.folder === name);
  if (hasMails) {
    res.status(400).json({ message: '메일이 들어 있는 메일함은 삭제할 수 없습니다.' });
    return;
  }
  db.mailFolders[userNo] = (db.mailFolders[userNo] || []).filter((f) => f !== name);
  saveDb();
  res.json({ ok: true });
});

mailRouter.get('/api/mail/messages', (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const folder = String(req.query.folder || 'INBOX');
  const filter = String(req.query.filter || 'all'); // all | seen | unseen | attach | flagged
  const q = String(req.query.q || '').trim().toLowerCase();

  let list = db.mailMessages.filter((m) => m.userNo === userNo && (folder === 'ALL' || m.folder === folder));
  if (filter === 'seen') list = list.filter((m) => m.seen);
  if (filter === 'unseen') list = list.filter((m) => !m.seen);
  if (filter === 'attach') list = list.filter((m) => m.attachments.length > 0);
  if (filter === 'flagged') list = list.filter((m) => m.flagged);
  if (q) {
    list = list.filter(
      (m) =>
        m.subject.toLowerCase().includes(q) ||
        m.from.toLowerCase().includes(q) ||
        m.to.join(' ').toLowerCase().includes(q) ||
        m.bodyHtml.toLowerCase().includes(q)
    );
  }
  list.sort((a, b) => b.date.localeCompare(a.date));
  res.json({ messages: list });
});

mailRouter.post('/api/mail/messages/:uid/flag', (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const msg = db.mailMessages.find((m) => m.userNo === userNo && m.uid === Number(req.params.uid));
  if (msg) {
    if (req.body?.flag === 'seen') msg.seen = Boolean(req.body.value);
    if (req.body?.flag === 'flagged') msg.flagged = Boolean(req.body.value);
    saveDb();
  }
  res.json({ ok: true });
});

mailRouter.post('/api/mail/move', (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const uids: number[] = Array.isArray(req.body?.uids) ? req.body.uids.map(Number) : [];
  const targetFolder = String(req.body?.folder || 'INBOX');
  for (const m of db.mailMessages) {
    if (m.userNo === userNo && uids.includes(m.uid)) m.folder = targetFolder;
  }
  saveDb();
  res.json({ ok: true });
});

mailRouter.post('/api/mail/delete', (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const uids: number[] = Array.isArray(req.body?.uids) ? req.body.uids.map(Number) : [];
  const permanent = Boolean(req.body?.permanent);
  if (permanent) {
    db.mailMessages = db.mailMessages.filter((m) => !(m.userNo === userNo && uids.includes(m.uid)));
  } else {
    for (const m of db.mailMessages) {
      if (m.userNo === userNo && uids.includes(m.uid)) {
        if (m.folder === 'TRASH') {
          m.folder = '__DELETE__';
        } else {
          m.folder = 'TRASH';
        }
      }
    }
    db.mailMessages = db.mailMessages.filter((m) => m.folder !== '__DELETE__');
  }
  saveDb();
  res.json({ ok: true });
});

mailRouter.post('/api/mail/send', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const acc = db.mailAccounts.find((a) => a.userNo === user.userNo);
  if (!acc) {
    res.status(400).json({ message: '연결된 메일 계정이 없습니다. 개인 설정에서 계정을 먼저 등록해주세요.' });
    return;
  }
  const to: string[] = Array.isArray(req.body?.to) ? req.body.to.filter(Boolean) : [];
  const cc: string[] = Array.isArray(req.body?.cc) ? req.body.cc.filter(Boolean) : [];
  const bcc: string[] = Array.isArray(req.body?.bcc) ? req.body.bcc.filter(Boolean) : [];
  const subject = String(req.body?.subject || '').trim().slice(0, 150);
  const bodyHtml = String(req.body?.bodyHtml || '');
  const isDraft = Boolean(req.body?.isDraft);
  const attachments = Array.isArray(req.body?.attachments) ? req.body.attachments : [];

  if (!isDraft && (to.length === 0 || !subject)) {
    res.status(400).json({ message: '받는 사람과 제목을 입력해주세요.' });
    return;
  }

  const nowIsoStr = new Date().toISOString();
  const sentMsg = {
    uid: nextId('mailUid'),
    userNo: user.userNo,
    folder: isDraft ? 'DRAFTS' : 'SENT',
    subject: subject || '(제목 없음)',
    from: `${user.userNm} <${acc.emiUser}>`,
    to,
    cc,
    bcc,
    date: nowIsoStr,
    size: bodyHtml.length + 1024,
    bodyHtml,
    seen: true,
    flagged: false,
    attachments: attachments.slice(0, 10).map((f: Record<string, unknown>) => ({
      fileNo: nextId('file'),
      fileName: String(f.fileName || 'file').slice(0, 100),
      mimeType: String(f.mimeType || 'application/octet-stream'),
      fileSize: Number(f.fileSize || 0),
      storedData: typeof f.storedData === 'string' ? f.storedData.slice(0, 3_000_000) : undefined,
      realName: String(nextId('file')),
    })),
  };
  db.mailMessages.push(sentMsg);

  // Deliver internally to matching groupware mail accounts
  if (!isDraft) {
    for (const addr of [...to, ...cc, ...bcc]) {
      const emailMatch = addr.match(/<([^>]+)>/)?.[1] || addr.trim();
      const targetAcc = db.mailAccounts.find((a) => a.emiUser.toLowerCase() === emailMatch.toLowerCase());
      if (targetAcc && targetAcc.userNo !== user.userNo) {
        db.mailMessages.push({
          ...sentMsg,
          uid: nextId('mailUid'),
          userNo: targetAcc.userNo,
          folder: 'INBOX',
          seen: false,
        });
        pushAlert(targetAcc.userNo, '메일', `새 메일: ${subject}`, 'receiveMailList', user.userNo, user.userNm);
      }
    }
  }
  saveDb();
  res.json({ ok: true, uid: sentMsg.uid });
});
