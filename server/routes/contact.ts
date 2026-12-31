import { Router } from 'express';
import { db, getDeptName, getUserDeptIds, nextId, saveDb } from '../store.ts';
import type { AdrContact } from '../types.ts';
import { nowIso } from '../dates.ts';
import { type AuthedRequest, requireAuth, requireMenu } from './common.ts';

export const contactRouter = Router();

function canViewContact(user: NonNullable<AuthedRequest['currentUser']>, c: AdrContact): boolean {
  if (c.deleteFlag === 'Y') return false;
  if (c.acShare === 'Y') return true;
  if (c.userNo === user.userNo) return true;
  if (c.acShare === 'D') {
    return getUserDeptIds(user.userNo).includes(c.deptNo);
  }
  return false;
}

function normalizeTags(raw: string): string {
  const parts = raw
    .split(/[,#]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return Array.from(new Set(parts)).join(',').slice(0, 200);
}

contactRouter.get('/api/contacts', requireAuth, requireMenu('contact'), (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const share = String(req.query.share || 'ALL'); // ALL | Y | D | N
  const tag = String(req.query.tag || '').trim();
  const q = String(req.query.q || '').trim().toLowerCase();
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.max(1, Math.min(100, Number(req.query.pageSize || 20)));

  let list = db.contacts.filter((c) => canViewContact(user, c));
  // Collect top 20 tags across visible contacts
  const tagCounts = new Map<string, number>();
  for (const c of list) {
    if (!c.acTags) continue;
    for (const t of c.acTags.split(',')) {
      const tt = t.trim();
      if (tt) tagCounts.set(tt, (tagCounts.get(tt) || 0) + 1);
    }
  }
  const allTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([t]) => t);

  if (share !== 'ALL') list = list.filter((c) => c.acShare === share);
  if (tag) list = list.filter((c) => (c.acTags || '').split(',').map((t) => t.trim()).includes(tag));
  if (q) {
    list = list.filter(
      (c) =>
        c.acName.toLowerCase().includes(q) ||
        (c.acCompany || '').toLowerCase().includes(q) ||
        (c.acEmail || '').toLowerCase().includes(q) ||
        (c.acMobile || '').toLowerCase().includes(q) ||
        (c.acPhone || '').toLowerCase().includes(q) ||
        (c.acTags || '').toLowerCase().includes(q)
    );
  }
  list.sort((a, b) => a.acName.localeCompare(b.acName, 'ko'));
  const total = list.length;
  const items = list.slice((page - 1) * pageSize, page * pageSize).map((c) => ({
    ...c,
    canEdit: c.userNo === user.userNo || user.userRole === 'A',
  }));
  res.json({ total, page, pageSize, allTags, items });
});

contactRouter.get('/api/contacts/recipients', requireAuth, (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const employees = db.users
    .filter((u) => u.deleteFlag !== 'Y' && u.userStatus === 'A' && u.workEmail)
    .map((u) => ({
      kind: 'user' as const,
      id: `u:${u.userNo}`,
      name: u.userNm,
      deptNo: u.deptNo,
      sub: getDeptName(u.deptNo),
      email: u.workEmail!,
    }));
  const contacts = db.contacts
    .filter((c) => canViewContact(user, c) && c.acEmail)
    .map((c) => ({
      kind: 'contact' as const,
      id: `c:${c.acNo}`,
      name: c.acName,
      deptNo: 0,
      sub: c.acCompany || c.acDept || '',
      email: c.acEmail!,
    }));
  res.json({ employees, contacts });
});

contactRouter.post('/api/contacts', requireAuth, requireMenu('contact'), (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const acNo = Number(req.body?.acNo || 0);
  const acName = String(req.body?.acName || '').trim().slice(0, 50);
  if (!acName) {
    res.status(400).json({ message: '이름을 입력해주세요.' });
    return;
  }
  const acShare: 'Y' | 'D' | 'N' = ['Y', 'D', 'N'].includes(req.body?.acShare) ? req.body.acShare : 'Y';
  const payload = {
    acName,
    acShare,
    acCompany: String(req.body?.acCompany || '').slice(0, 100),
    acDept: String(req.body?.acDept || '').slice(0, 100),
    acMobile: String(req.body?.acMobile || '').slice(0, 30),
    acPhone: String(req.body?.acPhone || '').slice(0, 30),
    acEmail: String(req.body?.acEmail || '').slice(0, 100),
    acAddress: String(req.body?.acAddress || '').slice(0, 200),
    acTags: normalizeTags(String(req.body?.acTags || '')),
    acMemo: String(req.body?.acMemo || '').slice(0, 1000),
    updateDate: nowIso(),
  };

  if (acNo) {
    const existing = db.contacts.find((c) => c.acNo === acNo && c.deleteFlag === 'N');
    if (!existing || (existing.userNo !== user.userNo && (user.userRole !== 'A' || !canViewContact(user, existing)))) {
      res.status(403).json({ message: '수정 권한이 없습니다.' });
      return;
    }
    Object.assign(existing, payload);
    saveDb();
    res.json({ contact: existing });
    return;
  }

  const created: AdrContact = {
    acNo: nextId('contact'),
    userNo: user.userNo,
    userNm: user.userNm,
    deptNo: user.deptNo,
    deleteFlag: 'N',
    ...payload,
  };
  db.contacts.push(created);
  saveDb();
  res.json({ contact: created });
});

contactRouter.delete('/api/contacts/:acNo', requireAuth, requireMenu('contact'), (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const existing = db.contacts.find((c) => c.acNo === Number(req.params.acNo) && c.deleteFlag === 'N');
  if (!existing || (existing.userNo !== user.userNo && user.userRole !== 'A')) {
    res.status(403).json({ message: '삭제 권한이 없습니다.' });
    return;
  }
  existing.deleteFlag = 'Y';
  saveDb();
  res.json({ ok: true });
});
