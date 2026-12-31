import { Router } from 'express';
import {
  addAudit,
  clearDemoDataInternal,
  db,
  generateDemoDataInternal,
  getDefaultConfig,
  getDeptName,
  getPosName,
  getSubDeptIds,
  nextId,
  resetAllDataKeepAdmin,
  revokeUserSessions,
  saveDb,
} from '../store.ts';
import { generateTempPassword, hashPassword, validatePasswordPolicy } from '../crypto.ts';
import { addDays, calcBaseAnnualLeave, calcWorkMinutes, isOffDay, nowIso, todayStr } from '../dates.ts';
import { disconnectUserSockets } from '../ws.ts';
import { type AuthedRequest, getClientIp, requireAdminOrPerm, requireAuth, toPublicUser } from './common.ts';

export const adminRouter = Router();
adminRouter.use('/api/admin', requireAuth);

// --- Department Management (A or O) ---
adminRouter.get('/api/admin/depts', requireAdminOrPerm('O'), (_req, res) => {
  const depts = db.depts
    .filter((d) => d.deleteFlag !== 'Y')
    .sort((a, b) => a.sortNo - b.sortNo)
    .map((d) => ({
      ...d,
      managerNm: db.users.find((u) => u.userNo === d.managerNo)?.userNm || '',
      memberCount: db.users.filter((u) => u.deleteFlag !== 'Y' && u.deptNo === d.deptNo).length,
    }));
  res.json({ depts });
});

adminRouter.post('/api/admin/depts', requireAdminOrPerm('O'), (req: AuthedRequest, res) => {
  const deptNo = Number(req.body?.deptNo || 0);
  const deptNm = String(req.body?.deptNm || '').trim().slice(0, 20);
  const deptCd = String(req.body?.deptCd || '').trim().slice(0, 20);
  const parentNo = req.body?.parentNo ? Number(req.body.parentNo) : null;
  const managerNo = req.body?.managerNo ? Number(req.body.managerNo) : null;
  const sortNo = Number(req.body?.sortNo || 0);
  const useFlag: 'Y' | 'N' = req.body?.useFlag === 'N' ? 'N' : 'Y';

  if (!deptNm) {
    res.status(400).json({ message: '부서명을 입력해주세요.' });
    return;
  }
  if (deptCd && !/^[A-Za-z0-9_-]+$/.test(deptCd)) {
    res.status(400).json({ message: '부서 코드는 영문, 숫자, 하이픈(-), 밑줄(_)만 가능합니다.' });
    return;
  }
  if (deptCd && db.depts.some((d) => d.deleteFlag !== 'Y' && d.deptNo !== deptNo && d.deptCd.toLowerCase() === deptCd.toLowerCase())) {
    res.status(400).json({ message: '이미 사용 중인 부서 코드입니다.' });
    return;
  }

  if (deptNo) {
    const existing = db.depts.find((d) => d.deptNo === deptNo);
    if (!existing) {
      res.status(404).json({ message: '부서를 찾을 수 없습니다.' });
      return;
    }
    Object.assign(existing, { deptNm, deptCd, parentNo, managerNo, sortNo, useFlag });
    addAudit(req.currentUser!.userNo, req.currentUser!.userNm, '관리', `부서 수정: ${deptNm}`, getClientIp(req));
    saveDb();
    res.json({ dept: existing });
    return;
  }
  const created = { deptNo: nextId('dept'), deptNm, deptCd, parentNo, managerNo, sortNo, useFlag, deleteFlag: 'N' as const };
  db.depts.push(created);
  addAudit(req.currentUser!.userNo, req.currentUser!.userNm, '관리', `부서 추가: ${deptNm}`, getClientIp(req));
  saveDb();
  res.json({ dept: created });
});

adminRouter.delete('/api/admin/depts/:deptNo', requireAdminOrPerm('O'), (req: AuthedRequest, res) => {
  const deptNo = Number(req.params.deptNo);
  const d = db.depts.find((x) => x.deptNo === deptNo && x.deleteFlag !== 'Y');
  if (!d) {
    res.status(404).json({ message: '부서를 찾을 수 없습니다.' });
    return;
  }
  if (db.depts.some((x) => x.deleteFlag !== 'Y' && x.parentNo === deptNo)) {
    res.status(400).json({ message: '하위 부서가 있어 삭제할 수 없습니다.' });
    return;
  }
  if (db.users.some((u) => u.deleteFlag !== 'Y' && u.deptNo === deptNo)) {
    res.status(400).json({ message: '소속 직원이 있어 삭제할 수 없습니다.' });
    return;
  }
  d.deleteFlag = 'Y';
  addAudit(req.currentUser!.userNo, req.currentUser!.userNm, '관리', `부서 삭제: ${d.deptNm}`, getClientIp(req));
  saveDb();
  res.json({ ok: true });
});

// --- User Management (A or O) ---
adminRouter.get('/api/admin/users', requireAdminOrPerm('O'), (req, res) => {
  const deptNo = Number(req.query.deptNo || 0);
  const statusOrder: Record<string, number> = { P: 0, A: 1, I: 2 };
  const list = db.users
    .filter((u) => {
      if (u.deleteFlag === 'Y') return false;
      if (!deptNo) return true;
      return u.deptNo === deptNo || db.userDepts.some((ud) => ud.userNo === u.userNo && ud.deptNo === deptNo);
    })
    .sort((a, b) => (statusOrder[a.userStatus] ?? 9) - (statusOrder[b.userStatus] ?? 9) || a.userNm.localeCompare(b.userNm, 'ko'))
    .map((u) => ({
      ...toPublicUser(u, true),
      isConcurrentInDept: deptNo ? u.deptNo !== deptNo : false,
    }));
  res.json({ users: list });
});

adminRouter.get('/api/admin/users/check-id', requireAdminOrPerm('O'), (req, res) => {
  const userId = String(req.query.userId || '').trim();
  const exists = db.users.some((u) => u.userId.toLowerCase() === userId.toLowerCase());
  res.json({ available: Boolean(userId) && !exists });
});

adminRouter.get('/api/admin/users/:userNo/history', requireAdminOrPerm('O'), (req, res) => {
  const userNo = Number(req.params.userNo);
  res.json({ history: db.userHist.filter((h) => h.userNo === userNo).sort((a, b) => b.insertDate.localeCompare(a.insertDate)) });
});

adminRouter.post('/api/admin/users', requireAdminOrPerm('O'), (req: AuthedRequest, res) => {
  const actor = req.currentUser!;
  const isFullAdmin = actor.userRole === 'A';
  const userNo = Number(req.body?.userNo || 0);
  const userId = String(req.body?.userId || '').trim().slice(0, 20);
  const userNm = String(req.body?.userNm || '').trim().slice(0, 20);
  const deptNo = Number(req.body?.deptNo || 1);
  const userPos = String(req.body?.userPos || '01');
  const userStatus = (['A', 'P', 'I'].includes(req.body?.userStatus) ? req.body.userStatus : 'A') as 'A' | 'P' | 'I';
  const userRole = (['A', 'M', 'U'].includes(req.body?.userRole) ? req.body.userRole : 'U') as 'A' | 'M' | 'U';
  const adminPerm = String(req.body?.adminPerm || '').replace(/[^BOSTR]/g, '');
  const telNo = String(req.body?.telNo || '').slice(0, 30);
  const workEmail = String(req.body?.workEmail || '').slice(0, 100);
  const phone = String(req.body?.phone || '').slice(0, 30);
  const hireDate = req.body?.hireDate ? String(req.body.hireDate) : undefined;
  const concurrent: Array<{ deptNo: number; userPos: string }> = Array.isArray(req.body?.concurrent) ? req.body.concurrent : [];
  const password = String(req.body?.password || '');

  if (!userNm) {
    res.status(400).json({ message: '이름을 입력해주세요.' });
    return;
  }

  const now = nowIso();
  if (userNo) {
    const existing = db.users.find((u) => u.userNo === userNo && u.deleteFlag !== 'Y');
    if (!existing) {
      res.status(404).json({ message: '사용자를 찾을 수 없습니다.' });
      return;
    }
    if (!isFullAdmin && existing.userNo !== actor.userNo && (existing.userRole === 'A' || existing.adminPerm)) {
      res.status(403).json({ message: '관리자 또는 관리 권한이 있는 계정은 수정할 수 없습니다.' });
      return;
    }
    if (existing.userNo === actor.userNo && (userRole !== existing.userRole || userStatus !== existing.userStatus)) {
      res.status(400).json({ message: '본인의 역할과 상태는 변경할 수 없습니다.' });
      return;
    }
    if (!isFullAdmin && (userRole === 'A' || (adminPerm && adminPerm !== existing.adminPerm))) {
      res.status(403).json({ message: '관리자 역할 및 관리 권한은 관리자만 부여할 수 있습니다.' });
      return;
    }

    const log = (type: string, before: string, after: string) => {
      if (before !== after) {
        db.userHist.push({ uhNo: nextId('userHist'), userNo, uhType: type, uhBefore: before, uhAfter: after, adminNo: actor.userNo, adminNm: actor.userNm, insertDate: now });
      }
    };
    log('이름', existing.userNm, userNm);
    log('부서', getDeptName(existing.deptNo), getDeptName(deptNo));
    log('직위', getPosName(existing.userPos), getPosName(userPos));
    log('역할', existing.userRole, userRole);
    log('상태', existing.userStatus, userStatus);

    existing.userNm = userNm;
    existing.deptNo = deptNo;
    existing.userPos = userPos;
    existing.userStatus = userStatus;
    existing.userRole = userRole;
    if (isFullAdmin) existing.adminPerm = adminPerm;
    existing.telNo = telNo;
    existing.workEmail = workEmail;
    existing.phone = phone;
    existing.hireDate = hireDate;

    db.userDepts = db.userDepts.filter((ud) => ud.userNo !== userNo);
    const seenD = new Set<number>([deptNo]);
    for (const c of concurrent) {
      const cDept = Number(c.deptNo);
      if (cDept && !seenD.has(cDept)) {
        seenD.add(cDept);
        db.userDepts.push({ userNo, deptNo: cDept, userPos: String(c.userPos || userPos) });
      }
    }
    if (userStatus !== 'A') {
      revokeUserSessions(userNo);
      disconnectUserSockets(userNo);
    }
    addAudit(actor.userNo, actor.userNm, '관리', `사용자 수정: ${existing.userId} (${userNm})`, getClientIp(req));
    saveDb();
    res.json({ user: toPublicUser(existing, true) });
    return;
  }

  if (!userId || !/^[A-Za-z0-9._@-]{2,20}$/.test(userId)) {
    res.status(400).json({ message: '아이디는 영문자, 숫자, ._@- 2~20자로 입력해주세요.' });
    return;
  }
  if (db.users.some((u) => u.userId.toLowerCase() === userId.toLowerCase())) {
    res.status(400).json({ message: '이미 존재하는 아이디입니다.' });
    return;
  }
  const pwErr = validatePasswordPolicy(password, userId);
  if (pwErr) {
    res.status(400).json({ message: pwErr });
    return;
  }
  if (!isFullAdmin && (userRole === 'A' || adminPerm)) {
    res.status(403).json({ message: '관리자 역할 및 관리 권한은 관리자만 부여할 수 있습니다.' });
    return;
  }

  const newUserNo = nextId('user');
  const created = {
    userNo: newUserNo,
    userId,
    userNm,
    userPw: hashPassword(password),
    userRole,
    deptNo,
    deleteFlag: 'N' as const,
    userPos,
    userStatus,
    telNo,
    workEmail,
    phone,
    hireDate,
    pwChange: 'Y' as const,
    pwDate: now,
    loginFail: 0,
    otpLast: 0,
    adminPerm: isFullAdmin ? adminPerm : '',
  };
  db.users.push(created);
  db.userHist.push({ uhNo: nextId('userHist'), userNo: newUserNo, uhType: '입사', uhBefore: '', uhAfter: getDeptName(deptNo), adminNo: actor.userNo, adminNm: actor.userNm, insertDate: now });
  addAudit(actor.userNo, actor.userNm, '관리', `사용자 등록: ${userId} (${userNm})`, getClientIp(req));
  saveDb();
  res.json({ user: toPublicUser(created, true) });
});

adminRouter.post('/api/admin/users/:userNo/reset-password', requireAdminOrPerm('O'), (req: AuthedRequest, res) => {
  const actor = req.currentUser!;
  const target = db.users.find((u) => u.userNo === Number(req.params.userNo) && u.deleteFlag !== 'Y');
  if (!target) {
    res.status(404).json({ message: '사용자를 찾을 수 없습니다.' });
    return;
  }
  if (actor.userRole !== 'A' && (target.userRole === 'A' || target.adminPerm)) {
    res.status(403).json({ message: '권한이 없습니다.' });
    return;
  }
  const tempPassword = generateTempPassword(12);
  target.userPw = hashPassword(tempPassword);
  target.pwChange = 'Y';
  target.pwDate = nowIso();
  target.loginFail = 0;
  target.lockDate = undefined;
  revokeUserSessions(target.userNo);
  disconnectUserSockets(target.userNo);
  addAudit(actor.userNo, actor.userNm, '관리', `비밀번호 초기화: ${target.userId}`, getClientIp(req));
  saveDb();
  res.json({ tempPassword });
});

adminRouter.post('/api/admin/users/:userNo/reset-otp', requireAdminOrPerm('O'), (req: AuthedRequest, res) => {
  const target = db.users.find((u) => u.userNo === Number(req.params.userNo) && u.deleteFlag !== 'Y');
  if (target) {
    target.otpSecret = undefined;
    target.otpLast = 0;
    addAudit(req.currentUser!.userNo, req.currentUser!.userNm, '관리', `2단계 인증 초기화: ${target.userId}`, getClientIp(req));
    saveDb();
  }
  res.json({ ok: true });
});

adminRouter.post('/api/admin/users/:userNo/approve', requireAdminOrPerm('O'), (req: AuthedRequest, res) => {
  const target = db.users.find((u) => u.userNo === Number(req.params.userNo) && u.deleteFlag !== 'Y');
  if (target && target.userStatus === 'P') {
    target.userStatus = 'A';
    addAudit(req.currentUser!.userNo, req.currentUser!.userNm, '관리', `가입 승인: ${target.userId}`, getClientIp(req));
    saveDb();
  }
  res.json({ ok: true });
});

adminRouter.delete('/api/admin/users/:userNo', requireAdminOrPerm('O'), (req: AuthedRequest, res) => {
  const actor = req.currentUser!;
  const target = db.users.find((u) => u.userNo === Number(req.params.userNo) && u.deleteFlag !== 'Y');
  if (!target) {
    res.status(404).json({ message: '사용자를 찾을 수 없습니다.' });
    return;
  }
  if (target.userNo === actor.userNo) {
    res.status(400).json({ message: '본인 계정은 삭제할 수 없습니다.' });
    return;
  }
  if (actor.userRole !== 'A' && (target.userRole === 'A' || target.adminPerm)) {
    res.status(403).json({ message: '권한이 없습니다.' });
    return;
  }
  target.deleteFlag = 'Y';
  revokeUserSessions(target.userNo);
  disconnectUserSockets(target.userNo);
  addAudit(actor.userNo, actor.userNm, '관리', `사용자 삭제: ${target.userId}`, getClientIp(req));
  saveDb();
  res.json({ ok: true });
});

// --- Board Group Management (A or B) ---
adminRouter.get('/api/admin/board-groups', requireAdminOrPerm('B'), (_req, res) => {
  res.json({ groups: db.boardGroups.filter((g) => g.bgDeleteFlag !== 'Y') });
});

adminRouter.post('/api/admin/board-groups', requireAdminOrPerm('B'), (req: AuthedRequest, res) => {
  const bgNo = Number(req.body?.bgNo || 0);
  const bgName = String(req.body?.bgName || '').trim().slice(0, 50);
  const bgParent = req.body?.bgParent ? Number(req.body.bgParent) : null;
  const bgUsed: 'Y' | 'N' = req.body?.bgUsed === 'N' ? 'N' : 'Y';
  const bgReadOnly: 'Y' | 'N' = req.body?.bgReadOnly === 'Y' ? 'Y' : 'N';
  const bgReply: 'Y' | 'N' = req.body?.bgReply === 'N' ? 'N' : 'Y';
  const bgNotice: 'Y' | 'N' = req.body?.bgNotice === 'N' ? 'N' : 'Y';
  const bgDept: 'N' | 'Y' | 'S' = ['N', 'Y', 'S'].includes(req.body?.bgDept) ? req.body.bgDept : 'N';
  const authDepts: number[] = Array.isArray(req.body?.authDepts) ? req.body.authDepts.map(Number) : [];
  const authUsers: number[] = Array.isArray(req.body?.authUsers) ? req.body.authUsers.map(Number) : [];

  if (!bgName) {
    res.status(400).json({ message: '게시판 이름을 입력해주세요.' });
    return;
  }
  if (bgDept === 'S' && authDepts.length === 0 && authUsers.length === 0) {
    res.status(400).json({ message: '지정 조회 권한에서는 부서나 사용자를 1개 이상 선택해야 합니다.' });
    return;
  }
  if (bgNo) {
    const existing = db.boardGroups.find((g) => g.bgNo === bgNo);
    if (existing) {
      Object.assign(existing, { bgName, bgParent, bgUsed, bgReadOnly, bgReply, bgNotice, bgDept, authDepts, authUsers });
      addAudit(req.currentUser!.userNo, req.currentUser!.userNm, '관리', `게시판 수정: ${bgName}`, getClientIp(req));
      saveDb();
      res.json({ group: existing });
      return;
    }
  }
  const created = {
    bgNo: nextId('boardGroup'), bgName, bgParent, bgDeleteFlag: 'N' as const, bgUsed, bgReply, bgReadOnly, bgNotice, bgDept,
    bgDate: nowIso(), demoFlag: 'N' as const, authDepts, authUsers,
  };
  db.boardGroups.push(created);
  addAudit(req.currentUser!.userNo, req.currentUser!.userNm, '관리', `게시판 추가: ${bgName}`, getClientIp(req));
  saveDb();
  res.json({ group: created });
});

adminRouter.delete('/api/admin/board-groups/:bgNo', requireAdminOrPerm('B'), (req: AuthedRequest, res) => {
  const bgNo = Number(req.params.bgNo);
  if (db.boardGroups.some((g) => g.bgDeleteFlag !== 'Y' && g.bgParent === bgNo)) {
    res.status(400).json({ message: '하위 게시판이 있어 삭제할 수 없습니다.' });
    return;
  }
  const g = db.boardGroups.find((x) => x.bgNo === bgNo);
  if (g) {
    g.bgDeleteFlag = 'Y';
    addAudit(req.currentUser!.userNo, req.currentUser!.userNm, '관리', `게시판 삭제: ${g.bgName}`, getClientIp(req));
    saveDb();
  }
  res.json({ ok: true });
});

// --- UI Settings (A) ---
adminRouter.post('/api/admin/ui', requireAdminOrPerm(), (req: AuthedRequest, res) => {
  const body = req.body || {};
  const allowed = ['ui.name', 'ui.login', 'ui.color', 'ui.menuTheme', 'ui.font', 'ui.list', 'ui.menu', 'ui.home'];
  for (const k of allowed) {
    if (body[k] !== undefined) {
      db.config[k] = String(body[k]).slice(0, 300);
    }
  }
  if (typeof body.logo === 'string' && (!body.logo || body.logo.startsWith('data:image/'))) {
    db.siteImages.logo = body.logo || undefined;
    db.siteImages.updatedAt = nowIso();
  }
  if (typeof body.favicon === 'string' && (!body.favicon || body.favicon.startsWith('data:image/'))) {
    db.siteImages.favicon = body.favicon || undefined;
    db.siteImages.updatedAt = nowIso();
  }
  addAudit(req.currentUser!.userNo, req.currentUser!.userNm, '관리', '화면 설정 변경', getClientIp(req));
  saveDb();
  res.json({ config: db.config });
});

adminRouter.post('/api/admin/ui/reset', requireAdminOrPerm(), (req: AuthedRequest, res) => {
  const defaults = getDefaultConfig();
  for (const k of Object.keys(defaults)) {
    if (k.startsWith('ui.')) db.config[k] = defaults[k];
  }
  db.siteImages = {};
  addAudit(req.currentUser!.userNo, req.currentUser!.userNm, '관리', '화면 설정 기본값 복원', getClientIp(req));
  saveDb();
  res.json({ config: db.config });
});

// --- Security Settings (A) ---
adminRouter.post('/api/admin/security', requireAdminOrPerm(), (req: AuthedRequest, res) => {
  const otp = req.body?.otp === 'Y' ? 'Y' : 'N';
  db.config['login.otp'] = otp;
  addAudit(req.currentUser!.userNo, req.currentUser!.userNm, '관리', `2단계 인증 전역 설정: ${otp}`, getClientIp(req));
  saveDb();
  res.json({ otp });
});

// --- Audit Logs (A) ---
adminRouter.get('/api/admin/audits', requireAdminOrPerm(), (req, res) => {
  const from = String(req.query.from || addDays(todayStr(), -7));
  const to = String(req.query.to || todayStr());
  const auType = String(req.query.auType || '');
  const q = String(req.query.q || '').trim().toLowerCase();
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = 30;

  let list = db.audits.filter((a) => {
    const dt = a.insertDate.slice(0, 10);
    if (dt < from || dt > to) return false;
    if (auType && a.auType !== auType) return false;
    if (q && !a.userNm.toLowerCase().includes(q) && !a.auContents.toLowerCase().includes(q) && !a.auIp.toLowerCase().includes(q)) return false;
    return true;
  });
  const total = list.length;
  res.json({ total, page, pageSize, items: list.slice((page - 1) * pageSize, page * pageSize) });
});

// --- Statistics (overview / sign / attend / reserve / security) ---
adminRouter.get('/api/admin/stats', (req: AuthedRequest, res) => {
  const kind = String(req.query.kind || 'overview');
  const includeDemo = req.query.includeDemo !== 'N';
  const from = String(req.query.from || addDays(todayStr(), -90));
  const to = String(req.query.to || todayStr());
  const user = req.currentUser!;

  if (kind === 'attend' && user.userRole !== 'A' && !user.adminPerm.includes('T')) {
    res.status(403).json({ message: '권한이 없습니다.' });
    return;
  }
  if (kind === 'reserve' && user.userRole !== 'A' && !user.adminPerm.includes('R')) {
    res.status(403).json({ message: '권한이 없습니다.' });
    return;
  }
  if ((kind === 'overview' || kind === 'sign' || kind === 'security') && user.userRole !== 'A') {
    res.status(403).json({ message: '권한이 없습니다.' });
    return;
  }

  const activeUsers = db.users.filter((u) => u.deleteFlag !== 'Y' && (includeDemo || (!u.isDemo && !u.userId.startsWith('demo_emp_'))));
  const userNoSet = new Set(activeUsers.map((u) => u.userNo));
  const today = todayStr();

  if (kind === 'overview') {
    const todayWorks = db.atdWorks.filter((w) => w.awDate === today && userNoSet.has(w.userNo));
    const workStart = db.config['work.start'] || '09:00';
    const checkedIn = todayWorks.filter((w) => w.startTime).length;
    const lateToday = todayWorks.filter((w) => w.startTime && w.startTime.slice(11, 16) > workStart).length;
    const leaveToday = db.atdLeaves.filter((l) => l.alType === 'U' && userNoSet.has(l.userNo) && l.startDate && l.endDate && today >= l.startDate && today <= l.endDate).length;
    const pendingUsers = db.users.filter((u) => u.deleteFlag !== 'Y' && u.userStatus === 'P').length;
    const lockedUsers = db.users.filter(
      (u) => u.deleteFlag !== 'Y' && u.loginFail >= 5 && u.lockDate && Date.now() - new Date(u.lockDate.replace(' ', 'T')).getTime() < 10 * 60 * 1000
    ).length;
    const delayedDocs = db.signDocs.filter((d) => {
      if (d.deleteFlag === 'Y' || (d.docStatus !== '1' && d.docStatus !== '2')) return false;
      const dt = new Date((d.draftDate || d.insertDate).replace(' ', 'T')).getTime();
      return Date.now() - dt >= 3 * 86400000;
    }).length;

    const days: string[] = [];
    for (let i = 13; i >= 0; i--) days.push(addDays(today, -i));
    const series = days.map((d) => ({
      date: d.slice(5),
      logins: db.loginLogs.filter((l) => l.lType === 'in' && l.lDate.slice(0, 10) === d).length,
      signs: db.signDocs.filter((s) => (s.draftDate || s.insertDate).slice(0, 10) === d).length,
      posts: db.boards.filter((b) => b.brdDeleteFlag === 'N' && b.brdDate.slice(0, 10) === d).length,
    }));

    res.json({
      hasDemo: db.users.some((u) => u.deleteFlag !== 'Y' && (u.isDemo || u.userId.startsWith('demo_emp_'))),
      kpi: {
        totalActive: activeUsers.filter((u) => u.userStatus === 'A').length,
        checkedIn,
        lateToday,
        leaveToday,
        absentToday: Math.max(0, activeUsers.filter((u) => u.userStatus === 'A').length - checkedIn - leaveToday),
        pendingUsers,
        lockedUsers,
        delayedDocs,
      },
      series,
    });
    return;
  }

  if (kind === 'sign') {
    const docs = db.signDocs.filter((d) => d.deleteFlag === 'N' && userNoSet.has(d.userNo) && d.insertDate.slice(0, 10) >= from && d.insertDate.slice(0, 10) <= to);
    const done = docs.filter((d) => d.docStatus === '4');
    const rejected = docs.filter((d) => d.docStatus === '3');
    const ongoing = docs.filter((d) => d.docStatus === '1' || d.docStatus === '2');
    const totalExpense = done.reduce((s, d) => s + (d.amount || 0), 0);

    const byType: Record<string, number> = {};
    const byDept: Record<string, { count: number; expense: number }> = {};
    const byMonth: Record<string, { done: number; rejected: number; ongoing: number; expense: number }> = {};

    for (const d of docs) {
      byType[d.docTypeNm] = (byType[d.docTypeNm] || 0) + 1;
      byDept[d.deptNm] = byDept[d.deptNm] || { count: 0, expense: 0 };
      byDept[d.deptNm].count += 1;
      if (d.docStatus === '4') byDept[d.deptNm].expense += d.amount || 0;
      const ym = d.insertDate.slice(0, 7);
      byMonth[ym] = byMonth[ym] || { done: 0, rejected: 0, ongoing: 0, expense: 0 };
      if (d.docStatus === '4') {
        byMonth[ym].done += 1;
        byMonth[ym].expense += d.amount || 0;
      } else if (d.docStatus === '3') byMonth[ym].rejected += 1;
      else if (d.docStatus === '1' || d.docStatus === '2') byMonth[ym].ongoing += 1;
    }

    res.json({
      kpi: {
        total: docs.length,
        doneRate: docs.length ? Math.round((done.length / docs.length) * 100) : 0,
        rejectRate: docs.length ? Math.round((rejected.length / docs.length) * 100) : 0,
        ongoing: ongoing.length,
        totalExpense,
      },
      byMonth: Object.entries(byMonth).sort().map(([month, v]) => ({ month, ...v })),
      byType: Object.entries(byType).map(([name, count]) => ({ name, count })),
      byDept: Object.entries(byDept).map(([name, v]) => ({ name, ...v })),
    });
    return;
  }

  if (kind === 'attend') {
    const breakMin = Number(db.config['work.break'] || 60);
    const workStart = db.config['work.start'] || '09:00';
    const works = db.atdWorks.filter((w) => userNoSet.has(w.userNo) && w.awDate >= from && w.awDate <= to);
    const late = works.filter((w) => w.startTime && !isOffDay(w.awDate, db.holidays) && w.startTime.slice(11, 16) > workStart).length;
    const missingEnd = works.filter((w) => w.startTime && !w.endTime && w.awDate < today).length;
    const avgMin = works.filter((w) => w.endTime).length
      ? Math.round(works.filter((w) => w.endTime).reduce((s, w) => s + calcWorkMinutes(w.startTime, w.endTime, breakMin), 0) / works.filter((w) => w.endTime).length)
      : 0;
    const year = Number(today.slice(0, 4));
    const leaveRows = activeUsers.map((u) => {
      const base = calcBaseAnnualLeave(u.hireDate, year);
      const items = db.atdLeaves.filter((l) => l.userNo === u.userNo && l.alYear === year);
      const adjust = items.filter((l) => l.alType === 'G').reduce((s, l) => s + l.alDays, 0);
      const used = items.filter((l) => l.alType === 'U').reduce((s, l) => s + Math.abs(l.alDays), 0);
      return { userNm: u.userNm, deptNm: getDeptName(u.deptNo), base, adjust, used, remain: Math.round((base + adjust - used) * 10) / 10 };
    });
    const totalGrant = leaveRows.reduce((s, r) => s + r.base + r.adjust, 0);
    const totalUsed = leaveRows.reduce((s, r) => s + r.used, 0);

    res.json({
      kpi: { late, missingEnd, avgHours: Math.round((avgMin / 60) * 10) / 10, leaveUseRate: totalGrant ? Math.round((totalUsed / totalGrant) * 100) : 0 },
      leaveRows: leaveRows.sort((a, b) => b.remain - a.remain).slice(0, 30),
    });
    return;
  }

  if (kind === 'reserve') {
    const resources = db.resources.filter((r) => r.deleteFlag !== 'Y');
    const reserves = db.reserves.filter((r) => r.rvStart.slice(0, 10) >= from && r.rvStart.slice(0, 10) <= to);
    const heatmap: number[][] = Array.from({ length: 7 }, () => Array(16).fill(0)); // dow x 7..22
    for (const r of reserves) {
      const dt = new Date(r.rvStart.replace(' ', 'T'));
      const dow = dt.getDay();
      const sH = Math.max(7, dt.getHours());
      const eH = Math.min(22, new Date(r.rvEnd.replace(' ', 'T')).getHours());
      for (let h = sH; h <= eH; h++) {
        heatmap[dow][h - 7] += 1;
      }
    }
    const byResource = resources.map((rs) => ({
      rsName: rs.rsName,
      rsType: rs.rsType,
      count: reserves.filter((r) => r.rsNo === rs.rsNo).length,
      hours: Math.round(
        reserves
          .filter((r) => r.rsNo === rs.rsNo)
          .reduce((s, r) => s + (new Date(r.rvEnd.replace(' ', 'T')).getTime() - new Date(r.rvStart.replace(' ', 'T')).getTime()) / 3600000, 0) * 10
      ) / 10,
    }));
    res.json({
      kpi: { totalReserves: reserves.length, totalResources: resources.length, unusedResources: byResource.filter((x) => x.count === 0).length },
      heatmap,
      byResource,
    });
    return;
  }

  // Security stats
  const secFrom = req.query.from ? String(req.query.from) : addDays(today, -30);
  const audits = db.audits.filter((a) => a.insertDate.slice(0, 10) >= secFrom && a.insertDate.slice(0, 10) <= to);
  const adminsNoOtp = db.users.filter((u) => u.deleteFlag !== 'Y' && u.userRole === 'A' && !u.otpSecret).map((u) => ({ userId: u.userId, userNm: u.userNm }));
  const ipFails: Record<string, number> = {};
  for (const a of audits.filter((x) => x.auType === '로그인 실패')) {
    ipFails[a.auIp] = (ipFails[a.auIp] || 0) + 1;
  }
  res.json({
    kpi: {
      logins: audits.filter((a) => a.auType === '로그인').length,
      fails: audits.filter((a) => a.auType === '로그인 실패').length,
      downloads: audits.filter((a) => a.auType === '다운로드').length,
      otpCount: activeUsers.filter((u) => Boolean(u.otpSecret)).length,
      adminsNoOtpCount: adminsNoOtp.length,
    },
    adminsNoOtp,
    ipFails: Object.entries(ipFails).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([ip, count]) => ({ ip, count })),
  });
});

// --- Demo Data Management (A) ---
adminRouter.post('/api/admin/demo/generate', requireAdminOrPerm(), (req: AuthedRequest, res) => {
  generateDemoDataInternal(db);
  addAudit(req.currentUser!.userNo, req.currentUser!.userNm, '관리', '데모 데이터 생성', getClientIp(req));
  saveDb(true);
  res.json({ ok: true });
});

adminRouter.post('/api/admin/demo/delete', requireAdminOrPerm(), (req: AuthedRequest, res) => {
  clearDemoDataInternal(db);
  addAudit(req.currentUser!.userNo, req.currentUser!.userNm, '관리', '데모 데이터 삭제', getClientIp(req));
  saveDb(true);
  res.json({ ok: true });
});

adminRouter.post('/api/admin/demo/reset-all', requireAdminOrPerm(), (req: AuthedRequest, res) => {
  const actor = req.currentUser!;
  resetAllDataKeepAdmin(actor.userNo);
  addAudit(actor.userNo, actor.userNm, '관리', '모든 데이터 초기화', getClientIp(req));
  saveDb(true);
  res.json({ ok: true });
});

// Helper for dept subquery
export function unusedDeptSub(_deptNo: number) {
  return getSubDeptIds(_deptNo);
}
