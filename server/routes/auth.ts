import { Router } from 'express';
import {
  addAudit,
  createSession,
  db,
  deleteSession,
  getDeptName,
  getPosName,
  getValidSession,
  nextId,
  revokeUserSessions,
  saveDb,
  saveSessions,
} from '../store.ts';
import {
  decryptValue,
  encryptValue,
  generateTotpSecret,
  hashPassword,
  validatePasswordPolicy,
  verifyPassword,
  verifyTotp,
} from '../crypto.ts';
import { calcWorkMinutes, extractHHMM, getHolidayForDate, isOffDay, nowIso, todayStr } from '../dates.ts';
import { disconnectUserSockets } from '../ws.ts';
import {
  type AuthedRequest,
  clearSessionCookie,
  extractAuth,
  getClientIp,
  getPendingApprovalCount,
  getUnreadMailCount,
  getUnreadMessageCount,
  isValidCsrfRequest,
  requireAuth,
  setSessionCookie,
  toPublicUser,
} from './common.ts';

export const authRouter = Router();

// Public UI & site branding config
authRouter.get('/api/site/config', (_req, res) => {
  res.json({
    config: {
      'ui.name': db.config['ui.name'] || 'Groupware9-G',
      'ui.login': db.config['ui.login'] || '',
      'ui.color': db.config['ui.color'] || '#337ab7',
      'ui.menuTheme': db.config['ui.menuTheme'] || 'light',
      'ui.font': db.config['ui.font'] || 'M',
      'ui.list': db.config['ui.list'] || 'M',
      'ui.menu': db.config['ui.menu'] || 'board,sign,schedule,reserve,attend,project,messenger,mail,contact',
      'ui.home': db.config['ui.home'] || 'week,attend,summary,sign,schedule,project,board,notice,timeline',
      'login.otp': db.config['login.otp'] || 'N',
    },
    hasDemoUsers: db.users.some((u) => u.deleteFlag !== 'Y' && (u.isDemo || u.userId.startsWith('demo_emp_'))),
    siteImages: {
      hasLogo: Boolean(db.siteImages.logo),
      hasFavicon: Boolean(db.siteImages.favicon),
      updatedAt: db.siteImages.updatedAt || '',
    },
  });
});

authRouter.get('/api/site/image/:kind', (req, res) => {
  const kind = req.params.kind === 'favicon' ? 'favicon' : 'logo';
  const dataUrl = db.siteImages[kind];
  if (!dataUrl || !dataUrl.startsWith('data:image/')) {
    res.status(404).end();
    return;
  }
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) {
    res.status(404).end();
    return;
  }
  res.setHeader('Content-Type', match[1]);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(Buffer.from(match[2], 'base64'));
});

authRouter.post('/api/auth/login', (req, res) => {
  const userId = String(req.body?.userId || '').trim();
  const password = String(req.body?.password || '');
  const ip = getClientIp(req);

  if (!userId || !password) {
    res.status(400).json({ message: '아이디와 비밀번호를 입력해주세요.' });
    return;
  }

  // IP rate limit (50 fails / 10 min)
  const ipRec = db.ipFails[ip];
  if (ipRec && Date.now() - ipRec.lastAt < 10 * 60 * 1000 && ipRec.count >= 50) {
    res.status(429).json({ message: '로그인 시도가 너무 많습니다. 10분 후 다시 시도해 주세요.' });
    return;
  }

  const user = db.users.find((u) => u.userId === userId && u.deleteFlag !== 'Y');
  if (!user) {
    db.ipFails[ip] = {
      count: ipRec && Date.now() - ipRec.lastAt < 10 * 60 * 1000 ? ipRec.count + 1 : 1,
      lastAt: Date.now(),
    };
    addAudit(undefined, userId, '로그인 실패', '존재하지 않는 아이디', ip);
    res.status(401).json({ message: '아이디 또는 비밀번호가 올바르지 않습니다.' });
    return;
  }

  // Check account lockout (5 fails within 10 min)
  if (user.loginFail >= 5 && user.lockDate) {
    const elapsed = Date.now() - new Date(user.lockDate.replace(' ', 'T')).getTime();
    if (elapsed < 10 * 60 * 1000) {
      res.status(423).json({ message: '비밀번호 5회 오류로 계정이 잠겼습니다. 10분 후 다시 시도해 주세요.' });
      return;
    } else {
      user.loginFail = 0;
      user.lockDate = undefined;
    }
  }

  // Account status check
  if (user.userStatus === 'P') {
    res.status(403).json({ message: '관리자 승인 대기 중인 계정입니다.', accountStatus: 'P' });
    return;
  }
  if (user.userStatus === 'I') {
    res.status(403).json({ message: '비활성화된 계정입니다. 관리자에게 문의해 주세요.', accountStatus: 'I' });
    return;
  }

  // Increment fail count BEFORE verify to prevent concurrent brute force
  user.loginFail += 1;
  if (user.loginFail >= 5) {
    user.lockDate = nowIso();
  }

  const valid = verifyPassword(password, user.userPw);
  if (!valid) {
    db.ipFails[ip] = {
      count: ipRec && Date.now() - ipRec.lastAt < 10 * 60 * 1000 ? ipRec.count + 1 : 1,
      lastAt: Date.now(),
    };
    addAudit(user.userNo, user.userNm, '로그인 실패', `비밀번호 불일치 (${user.loginFail}/5)`, ip);
    saveDb();
    res.status(401).json({ message: '아이디 또는 비밀번호가 올바르지 않습니다.' });
    return;
  }

  // Reset fail count on success
  user.loginFail = 0;
  user.lockDate = undefined;

  const needOtp = db.config['login.otp'] === 'Y';
  const session = createSession(user, ip, !needOtp);
  if (!needOtp) {
    db.loginLogs.unshift({ lNo: nextId('loginLog'), userNo: user.userNo, userNm: user.userNm, lType: 'in', lDate: nowIso() });
    addAudit(user.userNo, user.userNm, '로그인', '로그인 성공', ip);
  }
  saveDb();

  if (needOtp) {
    let setupSecret: string | undefined;
    if (!user.otpSecret) {
      setupSecret = generateTotpSecret();
      // Temporarily store in session until verified
      (session as { pendingOtpSecret?: string }).pendingOtpSecret = setupSecret;
    }
    res.json({
      token: session.rawToken,
      needOtp: true,
      otpEnrolled: Boolean(user.otpSecret),
      setupSecret,
      otpAuthUri: setupSecret
        ? `otpauth://totp/Groupware9-G:${encodeURIComponent(user.userId)}?secret=${setupSecret}&issuer=Groupware9-G`
        : undefined,
    });
    return;
  }

  setSessionCookie(res, session.rawToken);
  res.json({
    token: session.rawToken,
    user: toPublicUser(user, true),
    userConfig: db.userConfigs[user.userNo] || {},
    needPasswordChange: user.pwChange === 'Y',
  });
});

authRouter.post('/api/auth/otp', (req, res) => {
  const auth = extractAuth(req);
  if (auth.source === 'cookie' && !isValidCsrfRequest(req)) {
    res.status(403).json({ message: '잘못된 요청 출처입니다.' });
    return;
  }
  const session = getValidSession(auth.token);
  if (!session) {
    res.status(401).json({ message: '인증 세션이 만료되었습니다. 다시 로그인해 주세요.' });
    return;
  }
  const code = String(req.body?.code || '').trim();
  const user = db.users.find((u) => u.userNo === session.userNo);
  if (!user) {
    res.status(401).json({ message: '사용자를 찾을 수 없습니다.' });
    return;
  }

  const pendingSecret = (session as { pendingOtpSecret?: string }).pendingOtpSecret;
  const secret = user.otpSecret ? decryptValue(user.otpSecret) : pendingSecret || '';
  if (!secret) {
    res.status(400).json({ message: '2단계 인증 설정 정보가 없습니다.' });
    return;
  }

  const verified = verifyTotp(secret, code, user.otpLast);
  if (!verified.valid) {
    addAudit(user.userNo, user.userNm, '2단계 인증', '인증번호 불일치', getClientIp(req));
    res.status(400).json({ message: '인증번호가 올바르지 않습니다. 다시 확인해 주세요.' });
    return;
  }

  if (!user.otpSecret && pendingSecret) {
    user.otpSecret = encryptValue(pendingSecret);
    delete (session as { pendingOtpSecret?: string }).pendingOtpSecret;
  }
  user.otpLast = verified.step;
  session.otpVerified = true;
  session.lastActive = Date.now();
  saveSessions(true);
  db.loginLogs.unshift({ lNo: nextId('loginLog'), userNo: user.userNo, userNm: user.userNm, lType: 'in', lDate: nowIso() });
  addAudit(user.userNo, user.userNm, '2단계 인증', '인증 성공', getClientIp(req));
  saveDb();

  setSessionCookie(res, auth.token);
  res.json({
    token: auth.token,
    user: toPublicUser(user, true),
    userConfig: db.userConfigs[user.userNo] || {},
    needPasswordChange: user.pwChange === 'Y',
  });
});

// Demo account listing (available on login screen when demo users exist)
authRouter.get('/api/auth/demo-users', (_req, res) => {
  const list = db.users
    .filter((u) => u.deleteFlag !== 'Y' && u.userStatus === 'A' && (u.isDemo || u.userId.startsWith('demo_emp_')))
    .map((u) => ({
      userNo: u.userNo,
      userId: u.userId,
      userNm: u.userNm,
      deptNm: getDeptName(u.deptNo),
      posNm: getPosName(u.userPos),
      userRole: u.userRole,
      adminPerm: u.adminPerm,
    }));
  res.json({ users: list });
});

authRouter.post('/api/auth/demo-switch', (req, res) => {
  const targetUserNo = Number(req.body?.userNo || 0);
  const targetUserId = String(req.body?.userId || '').trim();
  const target = db.users.find(
    (u) =>
      u.deleteFlag !== 'Y' &&
      u.userStatus === 'A' &&
      (u.isDemo || u.userId.startsWith('demo_emp_')) &&
      ((targetUserNo && u.userNo === targetUserNo) || (targetUserId && u.userId === targetUserId))
  );
  if (!target) {
    res.status(404).json({ message: '데모 계정을 찾을 수 없습니다.' });
    return;
  }

  // Verify caller is either unauthenticated (choosing demo from login screen), admin, or already demo
  const curAuth = extractAuth(req);
  if (curAuth.source === 'cookie' && !isValidCsrfRequest(req)) {
    res.status(403).json({ message: '잘못된 요청 출처입니다.' });
    return;
  }
  const curSession = getValidSession(curAuth.token);
  if (curSession) {
    const curUser = db.users.find((u) => u.userNo === curSession.userNo);
    if (curUser && curUser.userRole !== 'A' && !curUser.isDemo && !curUser.userId.startsWith('demo_emp_')) {
      res.status(403).json({ message: '데모 계정 전환 권한이 없습니다.' });
      return;
    }
    deleteSession(curAuth.token);
  }

  const session = createSession(target, getClientIp(req), true);
  db.loginLogs.unshift({ lNo: nextId('loginLog'), userNo: target.userNo, userNm: target.userNm, lType: 'in', lDate: nowIso() });
  addAudit(target.userNo, target.userNm, '로그인', '데모 계정 전환', getClientIp(req));
  saveDb();

  setSessionCookie(res, session.rawToken);
  res.json({
    token: session.rawToken,
    user: toPublicUser(target, true),
    userConfig: db.userConfigs[target.userNo] || {},
    needPasswordChange: false,
  });
});

authRouter.post('/api/auth/logout', (req, res) => {
  const auth = extractAuth(req);
  if (auth.source === 'cookie' && !isValidCsrfRequest(req)) {
    res.status(403).json({ message: '잘못된 요청 출처입니다.' });
    return;
  }
  const session = deleteSession(auth.token);
  if (session) {
    const user = db.users.find((u) => u.userNo === session.userNo);
    if (user) {
      db.loginLogs.unshift({ lNo: nextId('loginLog'), userNo: user.userNo, userNm: user.userNm, lType: 'out', lDate: nowIso() });
      addAudit(user.userNo, user.userNm, '로그아웃', '로그아웃', getClientIp(req));
      saveDb();
    }
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

authRouter.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  res.json({
    user: toPublicUser(user, true),
    userConfig: db.userConfigs[user.userNo] || {},
    needPasswordChange: user.pwChange === 'Y',
    badges: {
      sign: getPendingApprovalCount(user.userNo),
      messenger: getUnreadMessageCount(user.userNo),
      mail: getUnreadMailCount(user.userNo),
      alert: db.alerts.filter((a) => a.userNo === user.userNo && !a.readDate).length,
    },
  });
});

authRouter.post('/api/auth/password', requireAuth, (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const currentPw = String(req.body?.currentPassword || '');
  const newPw = String(req.body?.newPassword || '');
  const forceChange = user.pwChange === 'Y';

  if (!forceChange && !verifyPassword(currentPw, user.userPw)) {
    res.status(400).json({ message: '현재 비밀번호가 일치하지 않습니다.' });
    return;
  }

  const err = validatePasswordPolicy(newPw, user.userId);
  if (err) {
    res.status(400).json({ message: err });
    return;
  }

  user.userPw = hashPassword(newPw);
  user.pwChange = 'N';
  user.pwDate = nowIso();
  // Keep current session, revoke all other sessions and sockets
  if (req.sessionInfo) {
    req.sessionInfo.pwDate = user.pwDate;
    revokeUserSessions(user.userNo, req.sessionInfo.token);
    saveSessions(true);
    disconnectUserSockets(user.userNo, req.sessionInfo.token);
  }
  addAudit(user.userNo, user.userNm, '비밀번호 변경', '본인 비밀번호 변경', getClientIp(req));
  saveDb();
  res.json({ ok: true, user: toPublicUser(user, true) });
});

authRouter.post('/api/my/info', requireAuth, (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const userNm = String(req.body?.userNm || '').trim();
  if (!userNm || userNm.length > 20) {
    res.status(400).json({ message: '이름은 1~20자로 입력해주세요.' });
    return;
  }
  user.userNm = userNm;
  user.phone = String(req.body?.phone || '').slice(0, 30);
  user.telNo = String(req.body?.telNo || '').slice(0, 30);
  user.workEmail = String(req.body?.workEmail || '').slice(0, 100);
  if (typeof req.body?.photo === 'string') {
    if (!req.body.photo || req.body.photo.startsWith('data:image/')) {
      user.photo = req.body.photo.slice(0, 150000);
    }
  }
  saveDb();
  res.json({ user: toPublicUser(user, true) });
});

authRouter.post('/api/my/config', requireAuth, (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const incoming = req.body?.config || {};
  const allowedKeys = new Set([
    'rows', 'home', 'lang', 'view', 'scope', 'alarm', 'status',
    'dndfrom', 'dndto', 'offwork', 'preview', 'sound', 'mute',
  ]);
  const cur = db.userConfigs[user.userNo] || {};
  for (const [k, v] of Object.entries(incoming)) {
    if (!allowedKeys.has(k)) continue;
    const str = String(v ?? '').trim();
    if (!str) delete cur[k];
    else cur[k] = str.slice(0, 100);
  }
  db.userConfigs[user.userNo] = cur;
  saveDb();
  res.json({ userConfig: cur });
});

// Employee search & autocomplete list (loaded once client-side)
authRouter.get('/api/users/names', requireAuth, (_req, res) => {
  const list = db.users
    .filter((u) => u.deleteFlag !== 'Y' && u.userStatus === 'A')
    .map((u) => ({
      userNo: u.userNo,
      userId: u.userId,
      userNm: u.userNm,
      deptNo: u.deptNo,
      deptNm: getDeptName(u.deptNo),
      userPos: u.userPos,
      posNm: getPosName(u.userPos),
      workEmail: u.workEmail || '',
      telNo: u.telNo || '',
      photo: u.photo || '',
    }));
  res.json({ users: list });
});

authRouter.get('/api/depts/tree', requireAuth, (_req, res) => {
  const depts = db.depts
    .filter((d) => d.deleteFlag !== 'Y' && d.useFlag === 'Y')
    .sort((a, b) => a.sortNo - b.sortNo);
  res.json({ depts });
});

authRouter.get('/api/members/search', requireAuth, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const deptNo = Number(req.query.deptNo || 0);
  let list = db.users.filter((u) => u.deleteFlag !== 'Y' && u.userStatus === 'A');
  if (deptNo) {
    list = list.filter((u) => u.deptNo === deptNo || db.userDepts.some((ud) => ud.userNo === u.userNo && ud.deptNo === deptNo));
  }
  if (q) {
    list = list.filter((u) => {
      const deptNm = getDeptName(u.deptNo).toLowerCase();
      return (
        u.userNm.toLowerCase().includes(q) ||
        u.userId.toLowerCase().includes(q) ||
        deptNm.includes(q) ||
        (u.telNo || '').toLowerCase().includes(q) ||
        (u.workEmail || '').toLowerCase().includes(q)
      );
    });
  }
  res.json({ users: list.map((u) => toPublicUser(u, false)) });
});

// Alerts
authRouter.get('/api/alerts', requireAuth, (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  const recent = req.query.recent === 'Y';
  const myAlerts = db.alerts.filter((a) => a.userNo === userNo);
  if (recent) {
    const byType = new Map<string, typeof myAlerts>();
    for (const a of myAlerts) {
      const arr = byType.get(a.alType) || [];
      if (arr.length < 5) arr.push(a);
      byType.set(a.alType, arr);
    }
    res.json({ alerts: Array.from(byType.values()).flat().sort((a, b) => b.insertDate.localeCompare(a.insertDate)).slice(0, 15) });
    return;
  }
  res.json({ alerts: myAlerts.slice(0, 200) });
});

authRouter.post('/api/alerts/:alNo/read', requireAuth, (req: AuthedRequest, res) => {
  const alNo = Number(req.params.alNo);
  const a = db.alerts.find((x) => x.alNo === alNo && x.userNo === req.currentUser!.userNo);
  if (a && !a.readDate) {
    a.readDate = nowIso();
    saveDb();
  }
  res.json({ ok: true });
});

authRouter.post('/api/alerts/read-all', requireAuth, (req: AuthedRequest, res) => {
  const now = nowIso();
  for (const a of db.alerts) {
    if (a.userNo === req.currentUser!.userNo && !a.readDate) {
      a.readDate = now;
    }
  }
  saveDb();
  res.json({ ok: true });
});

// Dashboard summary endpoint
authRouter.get('/api/dashboard', requireAuth, (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const today = todayStr();
  const weekOffset = Number(req.query.weekOffset || 0);
  const baseDate = new Date(`${today}T00:00:00`);
  baseDate.setDate(baseDate.getDate() - baseDate.getDay() + weekOffset * 7); // Sunday
  const weekDays: Array<{ date: string; day: number; dow: number; holiday?: string; schedules: Array<{ ssNo: number; title: string; type: string }> }> = [];

  for (let i = 0; i < 7; i++) {
    const dt = new Date(baseDate);
    dt.setDate(baseDate.getDate() + i);
    const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    const hol = getHolidayForDate(ds, db.holidays);
    const daySch = db.schedules
      .filter((s) => {
        if (s.deleteFlag === 'Y') return false;
        const visible = s.ssIsOpen === 'Y' || s.userNo === user.userNo || (s.ssIsOpen === 'D' && s.deptNo === user.deptNo) || s.attendees.some((a) => a.userNo === user.userNo);
        if (!visible) return false;
        return ds >= s.ssStartDate && ds <= s.ssEndDate && !s.exceptions.includes(ds);
      })
      .slice(0, 3)
      .map((s) => ({ ssNo: s.ssNo, title: s.ssTitle, type: s.ssType }));
    weekDays.push({
      date: ds,
      day: dt.getDate(),
      dow: i,
      holiday: hol?.shColor === 'RED' ? hol.shTitle : undefined,
      schedules: daySch,
    });
  }

  // Attendance card info
  const todayWork = db.atdWorks.find((w) => w.userNo === user.userNo && w.awDate === today);
  const workStart = db.config['work.start'] || '09:00';
  const todayLeave = db.atdLeaves.find((l) => l.userNo === user.userNo && l.alType === 'U' && l.startDate && l.endDate && today >= l.startDate && today <= l.endDate);
  const isLate = Boolean(todayWork?.startTime && todayLeave?.leaveKind !== '오전 반차' && todayLeave?.leaveKind !== '연차' && !isOffDay(today, db.holidays) && extractHHMM(todayWork.startTime) > workStart);
  const workedMin = calcWorkMinutes(todayWork?.startTime, todayWork?.endTime, Number(db.config['work.break'] || 60));

  // Summary counts
  const pendingSignCount = getPendingApprovalCount(user.userNo);
  const myOngoingDrafts = db.signDocs.filter((d) => d.deleteFlag === 'N' && d.userNo === user.userNo && (d.docStatus === '1' || d.docStatus === '2')).length;
  const todaySharedSch = db.schedules.filter((s) => s.deleteFlag === 'N' && s.ssIsOpen !== 'N' && today >= s.ssStartDate && today <= s.ssEndDate).length;
  const activeProjects = db.projects.filter((p) => p.deleteFlag === 'N' && p.prStatus === '2' && (user.userRole === 'A' || p.members.includes(user.userNo))).length;

  // Recent approvals (6)
  const recentSigns = db.signDocs
    .filter((d) => d.deleteFlag === 'N' && (d.userNo === user.userNo || user.userRole === 'A' || d.signs.some((s) => s.userNo === user.userNo)))
    .sort((a, b) => b.updateDate.localeCompare(a.updateDate))
    .slice(0, 6)
    .map((d) => ({
      docNo: d.docNo,
      docTitle: d.docTitle,
      docStatus: d.docStatus,
      docTypeNm: d.docTypeNm,
      draftNm: d.draftNm,
      date: (d.draftDate || d.insertDate).slice(0, 10),
    }));

  // Upcoming schedules (5)
  const upcomingSchedules = db.schedules
    .filter((s) => {
      if (s.deleteFlag === 'N' && s.ssEndDate >= today) {
        return s.ssIsOpen === 'Y' || s.userNo === user.userNo || (s.ssIsOpen === 'D' && s.deptNo === user.deptNo) || s.attendees.some((a) => a.userNo === user.userNo);
      }
      return false;
    })
    .sort((a, b) => `${a.ssStartDate} ${a.ssStartHour}`.localeCompare(`${b.ssStartDate} ${b.ssStartHour}`))
    .slice(0, 5)
    .map((s) => ({
      ssNo: s.ssNo,
      ssTitle: s.ssTitle,
      ssType: s.ssType,
      ssStartDate: s.ssStartDate,
      ssStartHour: s.ssStartHour,
      ssStartMinute: s.ssStartMinute,
      ssAllDay: s.ssAllDay,
    }));

  // Active projects (3)
  const myProjects = db.projects
    .filter((p) => p.deleteFlag === 'N' && (user.userRole === 'A' || p.members.includes(user.userNo)))
    .sort((a, b) => b.updateDate.localeCompare(a.updateDate))
    .slice(0, 3)
    .map((p) => {
      const pTasks = db.tasks.filter((t) => t.prNo === p.prNo && t.deleteFlag === 'N');
      return {
        prNo: p.prNo,
        prTitle: p.prTitle,
        prStatus: p.prStatus,
        doneCount: pTasks.filter((t) => t.ptStatus === '4').length,
        totalCount: pTasks.length,
        endDate: p.endDate || '',
      };
    });

  // Visible board posts (15 recent + 5 notices)
  const visiblePosts = db.boards
    .filter((b) => {
      if (b.brdDeleteFlag === 'Y' || b.brdTemp === 'Y') return false;
      if (b.openDate && b.openDate > nowIso() && b.userNo !== user.userNo) return false;
      const bg = db.boardGroups.find((g) => g.bgNo === b.bgNo);
      if (!bg || bg.bgDeleteFlag === 'Y' || bg.bgUsed !== 'Y') return false;
      if (user.userRole !== 'A' && bg.bgDept === 'Y' && b.deptNo !== user.deptNo) return false;
      return true;
    })
    .sort((a, b) => b.brdDate.localeCompare(a.brdDate));

  const formatPost = (b: typeof visiblePosts[number]) => ({
    brdNo: b.brdNo,
    bgNo: b.bgNo,
    bgName: db.boardGroups.find((g) => g.bgNo === b.bgNo)?.bgName || '',
    brdTitle: b.brdTitle,
    userNm: b.userNm,
    brdDate: b.brdDate.slice(0, 10),
    brdNotice: b.brdNotice,
    brdMust: b.brdMust,
    replyCount: db.boardReplies.filter((r) => r.brdNo === b.brdNo && r.reDeleteFlag === 'N').length,
  });

  const timeline = db.boardReplies
    .filter((r) => r.reDeleteFlag === 'N')
    .sort((a, b) => b.reDate.localeCompare(a.reDate))
    .slice(0, 10)
    .map((r) => {
      const post = db.boards.find((b) => b.brdNo === r.brdNo);
      return {
        reNo: r.reNo,
        brdNo: r.brdNo,
        postTitle: post?.brdTitle || '',
        userNm: r.userNm,
        reMemo: r.reMemo,
        reDate: r.reDate,
      };
    });

  res.json({
    serverTime: nowIso(),
    weekDays,
    attendance: {
      awDate: today,
      startTime: todayWork?.startTime || '',
      endTime: todayWork?.endTime || '',
      workedMin,
      isLate,
      leaveKind: todayLeave?.leaveKind || (todayLeave ? '휴가' : ''),
    },
    summary: { pendingSignCount, myOngoingDrafts, todaySharedSch, activeProjects },
    recentSigns,
    upcomingSchedules,
    myProjects,
    recentPosts: visiblePosts.slice(0, 15).map(formatPost),
    notices: visiblePosts.filter((b) => b.brdNotice === 'Y').slice(0, 5).map(formatPost),
    timeline,
  });
});
