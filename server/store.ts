import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  ComCode,
  ComDept,
  ComUser,
  DatabaseSchema,
  LoginSession,
  SgnDocType,
  TblBoardGroup,
} from './types.ts';
import { hashPassword, randomToken } from './crypto.ts';
import { addDays, getDefaultHolidays, nowIso, todayStr } from './dates.ts';
import { sendToUsers } from './ws.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'groupware9.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

const locks = new Map<string, Promise<void>>();
export async function withLock<T>(key: string, fn: () => Promise<T> | T): Promise<T> {
  const prev = locks.get(key) || Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((res) => {
    release = res;
  });
  locks.set(key, prev.then(() => next));
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(key) === next) {
      locks.delete(key);
    }
  }
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export const sessions = new Map<string, LoginSession>();

let sessionsSaveTimer: ReturnType<typeof setTimeout> | null = null;
function persistSessions() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const obj: Record<string, LoginSession> = {};
    for (const [key, s] of sessions.entries()) {
      obj[key] = s;
    }
    const tmp = `${SESSIONS_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(obj), 'utf8');
    fs.renameSync(tmp, SESSIONS_FILE);
  } catch (err) {
    console.error('Failed to persist sessions:', err);
  }
}

export function saveSessions(immediate = false) {
  if (immediate) {
    if (sessionsSaveTimer) {
      clearTimeout(sessionsSaveTimer);
      sessionsSaveTimer = null;
    }
    persistSessions();
    return;
  }
  if (!sessionsSaveTimer) {
    sessionsSaveTimer = setTimeout(() => {
      sessionsSaveTimer = null;
      persistSessions();
    }, 500);
  }
}

function loadSessions() {
  try {
    if (!fs.existsSync(SESSIONS_FILE)) return;
    const raw = fs.readFileSync(SESSIONS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, LoginSession>;
    if (!parsed || typeof parsed !== 'object') return;
    const now = Date.now();
    for (const [key, s] of Object.entries(parsed)) {
      if (!s || typeof s.userNo !== 'number' || typeof s.lastActive !== 'number') continue;
      // Drop obviously stale sessions (older than 30 days)
      if (now - s.lastActive > 30 * 24 * 3600 * 1000) continue;
      sessions.set(key, { ...s, token: key });
    }
  } catch {
    // Start with empty session map if corrupted
  }
}

loadSessions();

export function createSession(user: ComUser, ip: string, otpVerified = true): LoginSession & { rawToken: string } {
  const rawToken = randomToken(32);
  const sessionKey = hashSessionToken(rawToken);
  const session: LoginSession = {
    token: sessionKey,
    userNo: user.userNo,
    userId: user.userId,
    createdAt: Date.now(),
    lastActive: Date.now(),
    pwDate: user.pwDate,
    otpVerified,
    ip,
  };
  sessions.set(sessionKey, session);
  saveSessions(true);
  return { ...session, rawToken };
}

export function getValidSession(rawToken: string): LoginSession | undefined {
  if (!rawToken) return undefined;
  const sessionKey = hashSessionToken(rawToken);
  const s = sessions.get(sessionKey);
  if (!s) return undefined;
  const user = db.users.find((u) => u.userNo === s.userNo && u.deleteFlag !== 'Y');
  if (!user || user.userStatus !== 'A') {
    sessions.delete(sessionKey);
    saveSessions();
    return undefined;
  }
  if (user.pwDate !== s.pwDate) {
    sessions.delete(sessionKey);
    saveSessions();
    return undefined;
  }
  const keepHours = Number(db.config['msg.keepHours'] || 0);
  const maxIdleMs = Math.max(30 * 60 * 1000, keepHours * 3600 * 1000);
  if (Date.now() - s.lastActive > maxIdleMs) {
    sessions.delete(sessionKey);
    saveSessions();
    return undefined;
  }
  return s;
}

export function deleteSession(rawToken: string): LoginSession | undefined {
  if (!rawToken) return undefined;
  const sessionKey = hashSessionToken(rawToken);
  const existing = sessions.get(sessionKey);
  if (existing) {
    sessions.delete(sessionKey);
    saveSessions(true);
  }
  return existing;
}

export function revokeUserSessions(userNo: number, exceptSessionKey?: string) {
  let changed = false;
  for (const [key, s] of sessions.entries()) {
    if (s.userNo === userNo && (!exceptSessionKey || key !== exceptSessionKey)) {
      sessions.delete(key);
      changed = true;
    }
  }
  if (changed) saveSessions(true);
}

export function nextId(key: string): number {
  const val = (db.counters[key] || 0) + 1;
  db.counters[key] = val;
  return val;
}

function getDefaultCodes(): ComCode[] {
  return [
    { classNo: 1, codeCd: 'A', codeNm: '관리자' },
    { classNo: 1, codeCd: 'U', codeNm: '사용자' },
    { classNo: 1, codeCd: 'M', codeNm: '부서장' },
    { classNo: 2, codeCd: '0', codeNm: '임시저장' },
    { classNo: 2, codeCd: '1', codeNm: '대기중' },
    { classNo: 2, codeCd: '2', codeNm: '심사중' },
    { classNo: 2, codeCd: '3', codeNm: '반려' },
    { classNo: 2, codeCd: '4', codeNm: '결재 완료' },
    { classNo: 3, codeCd: '01', codeNm: '선임' },
    { classNo: 3, codeCd: '02', codeNm: '주임' },
    { classNo: 3, codeCd: '03', codeNm: '대리' },
    { classNo: 3, codeCd: '04', codeNm: '과장' },
    { classNo: 3, codeCd: '05', codeNm: '차장' },
    { classNo: 3, codeCd: '06', codeNm: '부장' },
    { classNo: 3, codeCd: '07', codeNm: '이사' },
    { classNo: 3, codeCd: '08', codeNm: '상무' },
    { classNo: 3, codeCd: '09', codeNm: '전무' },
    { classNo: 3, codeCd: '10', codeNm: '부사장' },
    { classNo: 3, codeCd: '11', codeNm: '사장' },
    { classNo: 3, codeCd: '12', codeNm: '부회장' },
    { classNo: 3, codeCd: '13', codeNm: '회장' },
    { classNo: 4, codeCd: '1', codeNm: '업무' },
    { classNo: 4, codeCd: '2', codeNm: '회의' },
    { classNo: 4, codeCd: '3', codeNm: '외근' },
    { classNo: 4, codeCd: '4', codeNm: '출장' },
    { classNo: 4, codeCd: '5', codeNm: '교육' },
    { classNo: 4, codeCd: '6', codeNm: '휴가' },
    { classNo: 4, codeCd: '7', codeNm: '기타' },
    { classNo: 4, codeCd: '8', codeNm: '마감' },
    { classNo: 4, codeCd: '9', codeNm: '워크숍' },
    { classNo: 5, codeCd: '1', codeNm: '반복없음' },
    { classNo: 5, codeCd: '2', codeNm: '주단위' },
    { classNo: 5, codeCd: '3', codeNm: '월단위' },
    { classNo: 5, codeCd: '4', codeNm: '일단위' },
    { classNo: 5, codeCd: '5', codeNm: '년단위' },
    { classNo: 6, codeCd: 'Y', codeNm: '회사' },
    { classNo: 6, codeCd: 'D', codeNm: '부서' },
    { classNo: 6, codeCd: 'N', codeNm: '개인' },
  ];
}

function getDefaultDepts(): ComDept[] {
  return [
    { deptNo: 1, deptNm: '주식회사', parentNo: null, deleteFlag: 'N', deptCd: 'HQ', managerNo: null, sortNo: 1, useFlag: 'Y' },
    { deptNo: 2, deptNm: '기획실', parentNo: 1, deleteFlag: 'N', deptCd: 'PLAN', managerNo: null, sortNo: 10, useFlag: 'Y' },
    { deptNo: 3, deptNm: '경리팀', parentNo: 1, deleteFlag: 'N', deptCd: 'ACC', managerNo: null, sortNo: 20, useFlag: 'Y' },
    { deptNo: 4, deptNm: '개발본부', parentNo: 1, deleteFlag: 'N', deptCd: 'DEV', managerNo: null, sortNo: 30, useFlag: 'Y' },
    { deptNo: 5, deptNm: '개발 1팀', parentNo: 4, deleteFlag: 'N', deptCd: 'DEV1', managerNo: null, sortNo: 31, useFlag: 'Y' },
    { deptNo: 6, deptNm: '개발 2팀', parentNo: 4, deleteFlag: 'N', deptCd: 'DEV2', managerNo: null, sortNo: 32, useFlag: 'Y' },
    { deptNo: 7, deptNm: '디자인팀', parentNo: 1, deleteFlag: 'N', deptCd: 'DES', managerNo: null, sortNo: 40, useFlag: 'Y' },
  ];
}

function getDefaultBoardGroups(): TblBoardGroup[] {
  const now = nowIso();
  return [
    { bgNo: 1, bgName: '공지사항', bgParent: null, bgDeleteFlag: 'N', bgUsed: 'Y', bgReply: 'N', bgReadOnly: 'Y', bgNotice: 'Y', bgDept: 'N', bgDate: now, demoFlag: 'N' },
    { bgNo: 2, bgName: '일반게시판', bgParent: null, bgDeleteFlag: 'N', bgUsed: 'Y', bgReply: 'Y', bgReadOnly: 'N', bgNotice: 'Y', bgDept: 'N', bgDate: now, demoFlag: 'N' },
    { bgNo: 3, bgName: '부서게시판', bgParent: null, bgDeleteFlag: 'N', bgUsed: 'Y', bgReply: 'Y', bgReadOnly: 'N', bgNotice: 'N', bgDept: 'Y', bgDate: now, demoFlag: 'N' },
    { bgNo: 4, bgName: '자료실', bgParent: null, bgDeleteFlag: 'N', bgUsed: 'Y', bgReply: 'Y', bgReadOnly: 'N', bgNotice: 'Y', bgDept: 'N', bgDate: now, demoFlag: 'N' },
  ];
}

function getDefaultSignDocTypes(): SgnDocType[] {
  return [
    {
      dtNo: 1,
      dtTitle: '일반기안서',
      dtContents: '<p>아래와 같이 기안하오니 검토 후 재가하여 주시기 바랍니다.</p><p>1. 목적:<br>2. 내용:<br>3. 기대효과:</p>',
      deleteFlag: 'N',
      dtKind: 'G',
      dtPathLock: 'N',
      dtArbPos: '06',
      dtDeptOpen: 'Y',
      dtFields: [
        { id: 'docCategory', label: '문서 구분', type: 'select', width: 'H', required: true, options: ['업무협조', '정책수립', '구매요청', '기타'] },
        { id: 'effectiveDate', label: '시행일', type: 'date', width: 'H', required: false },
        { id: 'summary', label: '요약', type: 'textarea', width: 'F', required: false, help: '핵심 내용을 간략히 기재하세요.' },
      ],
    },
    {
      dtNo: 2,
      dtTitle: '휴가신청서',
      dtContents: '<p>상기와 같이 휴가를 신청합니다. 부재 중 업무 인수인계를 완료하였습니다.</p>',
      deleteFlag: 'N',
      dtKind: 'V',
      dtPathLock: 'N',
      dtArbPos: '06',
      dtDeptOpen: 'N',
      dtFields: [
        { id: 'leaveType', label: '휴가 종류', type: 'select', width: 'H', required: true, options: ['연차', '오전 반차', '오후 반차', '병가', '경조', '공가'] },
        { id: 'vacPeriod', label: '휴가 기간', type: 'period', width: 'H', required: true, role: 'vacation' },
        { id: 'emergencyTel', label: '비상 연락처', type: 'text', width: 'H', required: false },
        { id: 'handoverUser', label: '업무 대행자', type: 'user', width: 'H', required: false },
        { id: 'reason', label: '사유', type: 'textarea', width: 'F', required: true },
      ],
    },
    {
      dtNo: 3,
      dtTitle: '지출결의서',
      dtContents: '<p>증빙 영수증을 첨부하여 아래와 같이 지출을 결의합니다.</p>',
      deleteFlag: 'N',
      dtKind: 'E',
      dtPathLock: 'N',
      dtArbPos: '07',
      dtDeptOpen: 'N',
      dtFields: [
        { id: 'expenseType', label: '계정과목', type: 'select', width: 'H', required: true, options: ['여비교통비', '복리후생비', '소모품비', '접대비', '교육훈련비', '외주용역비'] },
        { id: 'payDate', label: '지출 예정일', type: 'date', width: 'H', required: true },
        {
          id: 'items',
          label: '지출 내역',
          type: 'table',
          width: 'F',
          required: true,
          columns: [
            { id: 'desc', label: '항목', type: 'text' },
            { id: 'qty', label: '수량', type: 'number' },
            { id: 'price', label: '단가', type: 'amount' },
            { id: 'sub', label: '금액', type: 'calc', refs: ['qty', 'price'] },
          ],
        },
        { id: 'totalAmount', label: '총 청구 금액', type: 'calc', width: 'H', role: 'amount', formula: 'sum', refs: ['items.sub'] },
        { id: 'note', label: '비고', type: 'note', width: 'F', help: '세금계산서 또는 법인카드 영수증을 첨부하세요.' },
      ],
    },
    {
      dtNo: 4,
      dtTitle: '업무보고서',
      dtContents: '<p>금주 진행 사항 및 차주 계획을 보고드립니다.</p>',
      deleteFlag: 'N',
      dtKind: 'R',
      dtPathLock: 'N',
      dtArbPos: '05',
      dtDeptOpen: 'Y',
      dtFields: [
        { id: 'reportPeriod', label: '보고 기간', type: 'period', width: 'H', required: true },
        { id: 'reportType', label: '보고 유형', type: 'radio', width: 'H', required: true, options: ['주간보고', '월간보고', '수시보고'] },
        { id: 'doneWork', label: '완료 사항', type: 'textarea', width: 'F', required: true },
        { id: 'nextPlan', label: '차주 계획', type: 'textarea', width: 'F', required: true },
      ],
    },
  ];
}

export function getDefaultConfig(): Record<string, string> {
  return {
    'work.start': '09:00',
    'work.end': '18:00',
    'work.break': '60',
    'ui.name': 'Groupware9-G',
    'ui.login': '사내 협업과 전자결재, 근태, 프로젝트, 메신저를 하나의 워크스페이스에서.',
    'ui.color': '#337ab7',
    'ui.menuTheme': 'light',
    'ui.font': 'M',
    'ui.list': 'M',
    'ui.menu': 'board,sign,schedule,reserve,attend,project,messenger,mail,contact',
    'ui.home': 'week,attend,summary,sign,schedule,project,board,notice,timeline',
    'login.otp': 'N',
    'msg.retentionDays': '0',
    'msg.recallDays': '30',
    'msg.keepHours': '0',
    'msg.maxMembers': '100',
    'msg.blockedExt': 'exe,com,bat,cmd,js,vbs,msi,jar,iso,apk,sh',
  };
}

function createInitialDb(): DatabaseSchema {
  const now = nowIso();
  const initialAdmin: ComUser = {
    userNo: 1,
    userId: 'admin',
    userNm: '시스템 관리자',
    userPw: hashPassword('admin'),
    userRole: 'A',
    deptNo: 1,
    deleteFlag: 'N',
    userPos: '07',
    userStatus: 'A',
    telNo: '02-555-0100',
    workEmail: 'admin@groupware9.local',
    hireDate: '2020-01-01',
    pwChange: 'Y',
    pwDate: now,
    loginFail: 0,
    otpLast: 0,
    adminPerm: 'BOSTR',
  };

  return {
    codes: getDefaultCodes(),
    config: getDefaultConfig(),
    depts: getDefaultDepts(),
    users: [initialAdmin],
    userDepts: [],
    userConfigs: {},
    userHist: [],
    alerts: [],
    audits: [],
    loginLogs: [],
    boardGroups: getDefaultBoardGroups(),
    boards: [],
    boardLikes: [],
    boardReads: [],
    boardReplies: [],
    signDocTypes: getDefaultSignDocTypes(),
    signAutoLines: [],
    signDocs: [],
    signNumbers: {},
    signPaths: [],
    signAbsences: [],
    holidays: getDefaultHolidays(),
    schedules: [],
    resources: [
      { rsNo: 1, rsType: '1', rsName: '대회의실 A (12층)', rsPlace: '본관 12층', rsCapacity: 16, rsNote: '화상회의 장비 및 대형 모니터 완비', useFlag: 'Y', deleteFlag: 'N', demoFlag: 'N' },
      { rsNo: 2, rsType: '1', rsName: '소회의실 B (10층)', rsPlace: '본관 10층', rsCapacity: 6, rsNote: '화이트보드, HDMI 케이블 구비', useFlag: 'Y', deleteFlag: 'N', demoFlag: 'N' },
    ],
    reserves: [],
    atdWorks: [],
    atdLeaves: [],
    projects: [],
    milestones: [],
    tasks: [],
    taskReplies: [],
    taskTimes: [],
    templates: [],
    msgRooms: [],
    msgMembers: [],
    msgMessages: [],
    msgBookmarks: [],
    msgReserves: [],
    msgAuditReqs: [],
    mailAccounts: [],
    mailFolders: {},
    mailMessages: [],
    contacts: [],
    siteImages: {},
    ipFails: {},
    counters: {
      dept: 7,
      user: 1,
      boardGroup: 4,
      signDocType: 4,
      resource: 2,
      holiday: 200,
    },
  };
}

export let db: DatabaseSchema = loadDb();

function loadDb(): DatabaseSchema {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseSchema;
      if (parsed && Array.isArray(parsed.users) && parsed.users.length > 0) {
        // Remove previously seeded fake demo mail account/messages (mail requires a real IMAP/SMTP registration)
        const fakeAcc = (parsed.mailAccounts || []).find(
          (a) => a.userNo === 1 && a.emiImap === 'imap.groupware9.local' && a.emiSmtp === 'smtp.groupware9.local' && a.emiUser === 'admin@groupware9.local' && !a.emiPw
        );
        if (fakeAcc) {
          parsed.mailAccounts = parsed.mailAccounts.filter((a) => a !== fakeAcc);
          const demoSubjects = new Set([
            '2027년 1분기 클라우드 인프라 견적서 송부',
            '[보안] 정기 취약점 점검 결과 보고서',
            '계약서 검토 완료 안내 (스튜디오모던)',
            'Re: 그룹웨어 전환 일정 협의',
            '[안내] 사내 이메일 보안 정책 업데이트',
          ]);
          parsed.mailMessages = (parsed.mailMessages || []).filter(
            (m) => !(m.userNo === 1 && demoSubjects.has(m.subject))
          );
          if (parsed.mailFolders && Array.isArray(parsed.mailFolders[1])) {
            const cleaned = parsed.mailFolders[1].filter((f) => f !== '프로젝트' && f !== '중요문서');
            if (cleaned.length > 0) parsed.mailFolders[1] = cleaned;
            else delete parsed.mailFolders[1];
          }
          persistDb(parsed);
        }
        return parsed;
      }
    }
  } catch {
    // Fallback to initial seed
  }
  const initial = createInitialDb();
  // Seed demo data automatically on first launch so every module is rich and ready to explore
  generateDemoDataInternal(initial);
  persistDb(initial);
  return initial;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
export function saveDb(immediate = false) {
  if (immediate) {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    persistDb(db);
    return;
  }
  if (!saveTimer) {
    saveTimer = setTimeout(() => {
      saveTimer = null;
      persistDb(db);
    }, 150);
  }
}

function persistDb(target: DatabaseSchema) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(target), 'utf8');
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    console.error('Failed to persist database:', err);
  }
}

export function addAudit(userNo: number | undefined, userNm: string, auType: string, auContents: string, auIp = '127.0.0.1') {
  const auNo = nextId('audit');
  db.audits.unshift({
    auNo,
    userNo,
    userNm,
    auType,
    auContents: auContents.slice(0, 500),
    auIp,
    insertDate: nowIso(),
  });
  if (db.audits.length > 5000) {
    db.audits.length = 5000;
  }
  saveDb();
}

export function pushAlert(userNo: number, alType: string, alTitle: string, alUrl: string, fromNo?: number, fromNm?: string) {
  const alNo = nextId('alert');
  const alert = {
    alNo,
    userNo,
    alType,
    alTitle: alTitle.slice(0, 200),
    alUrl: alUrl.slice(0, 200),
    fromNo,
    fromNm,
    insertDate: nowIso(),
  };
  db.alerts.unshift(alert);
  saveDb();
  sendToUsers([userNo], { push: 'alert', alert });
}

export function getUserDeptIds(userNo: number): number[] {
  const u = db.users.find((x) => x.userNo === userNo);
  if (!u) return [];
  const ids = new Set<number>([u.deptNo]);
  for (const ud of db.userDepts) {
    if (ud.userNo === userNo) ids.add(ud.deptNo);
  }
  return Array.from(ids);
}

export function getSubDeptIds(deptNo: number): number[] {
  const res = new Set<number>([deptNo]);
  let added = true;
  while (added) {
    added = false;
    for (const d of db.depts) {
      if (d.deleteFlag !== 'Y' && d.parentNo !== null && res.has(d.parentNo) && !res.has(d.deptNo)) {
        res.add(d.deptNo);
        added = true;
      }
    }
  }
  return Array.from(res);
}

export function getDeptName(deptNo: number): string {
  return db.depts.find((d) => d.deptNo === deptNo)?.deptNm || '';
}

export function getPosName(posCd: string): string {
  return db.codes.find((c) => c.classNo === 3 && c.codeCd === posCd)?.codeNm || posCd;
}

export function hasAdminPerm(user: ComUser, perm?: 'B' | 'O' | 'S' | 'T' | 'R'): boolean {
  if (user.userRole === 'A') return true;
  if (!perm) return false;
  return (user.adminPerm || '').includes(perm);
}

export function isMenuEnabled(menuKey: string): boolean {
  const cfg = db.config['ui.menu'] || '';
  if (!cfg) return true;
  const tokens = cfg.split(',').map((t) => t.trim());
  for (const t of tokens) {
    if (t === `-${menuKey}`) return false;
    if (t === menuKey) return true;
  }
  return true;
}

export function canViewBoardGroup(user: ComUser, bg: TblBoardGroup): boolean {
  if (bg.bgDeleteFlag === 'Y' || bg.bgUsed !== 'Y') return false;
  if (user.userRole === 'A') return true;
  if (bg.bgDept === 'N' || bg.bgDept === 'Y') return true; // For 'Y', post-level filtering handles dept
  if (bg.bgDept === 'S') {
    if ((bg.authUsers || []).includes(user.userNo)) return true;
    const myDepts = getUserDeptIds(user.userNo);
    for (const targetDept of bg.authDepts || []) {
      const sub = getSubDeptIds(targetDept);
      if (myDepts.some((md) => sub.includes(md))) return true;
    }
    return false;
  }
  return true;
}

export function canViewBoardPost(user: ComUser, postDeptNo: number, bg: TblBoardGroup, authorNo: number, brdTemp: 'Y' | 'N', openDate?: string): boolean {
  if (brdTemp === 'Y') return user.userNo === authorNo;
  if (openDate && openDate > nowIso() && user.userNo !== authorNo) return false;
  if (user.userRole === 'A') return true;
  if (!canViewBoardGroup(user, bg)) return false;
  if (bg.bgDept === 'Y') {
    const myDepts = getUserDeptIds(user.userNo);
    return myDepts.includes(postDeptNo);
  }
  return true;
}

export function clearDemoDataInternal(target: DatabaseSchema) {
  const demoUserNos = new Set(target.users.filter((u) => u.isDemo || u.userId.startsWith('demo_emp_')).map((u) => u.userNo));
  const demoDeptNos = new Set(target.depts.filter((d) => d.deptCd.startsWith('DEMO_')).map((d) => d.deptNo));
  const demoBgNos = new Set(target.boardGroups.filter((g) => g.demoFlag === 'Y').map((g) => g.bgNo));
  const demoRsNos = new Set(target.resources.filter((r) => r.demoFlag === 'Y').map((r) => r.rsNo));

  target.users = target.users.filter((u) => !demoUserNos.has(u.userNo));
  target.userDepts = target.userDepts.filter((ud) => !demoUserNos.has(ud.userNo) && !demoDeptNos.has(ud.deptNo));
  target.depts = target.depts.filter((d) => !demoDeptNos.has(d.deptNo));
  target.boardGroups = target.boardGroups.filter((g) => !demoBgNos.has(g.bgNo));
  target.boards = target.boards.filter((b) => !demoUserNos.has(b.userNo) && !demoBgNos.has(b.bgNo));
  target.boardReplies = target.boardReplies.filter((r) => !demoUserNos.has(r.userNo));
  target.boardReads = target.boardReads.filter((r) => !demoUserNos.has(r.userNo));
  target.boardLikes = target.boardLikes.filter((l) => !demoUserNos.has(l.userNo));
  target.signDocs = target.signDocs.filter((d) => !demoUserNos.has(d.userNo));
  target.signAbsences = target.signAbsences.filter((a) => !demoUserNos.has(a.userNo));
  target.signPaths = target.signPaths.filter((p) => !demoUserNos.has(p.userNo));
  target.schedules = target.schedules.filter((s) => !demoUserNos.has(s.userNo));
  target.reserves = target.reserves.filter((r) => !demoUserNos.has(r.userNo) && !demoRsNos.has(r.rsNo));
  target.resources = target.resources.filter((r) => !demoRsNos.has(r.rsNo));
  target.atdWorks = target.atdWorks.filter((w) => !demoUserNos.has(w.userNo));
  target.atdLeaves = target.atdLeaves.filter((l) => !demoUserNos.has(l.userNo));

  const demoProjNos = new Set(target.projects.filter((p) => demoUserNos.has(p.userNo)).map((p) => p.prNo));
  target.projects = target.projects.filter((p) => !demoProjNos.has(p.prNo));
  target.milestones = target.milestones.filter((m) => !demoProjNos.has(m.prNo));
  const demoTaskNos = new Set(target.tasks.filter((t) => demoProjNos.has(t.prNo)).map((t) => t.ptNo));
  target.tasks = target.tasks.filter((t) => !demoTaskNos.has(t.ptNo));
  target.taskReplies = target.taskReplies.filter((r) => !demoTaskNos.has(r.ptNo));
  target.taskTimes = target.taskTimes.filter((t) => !demoTaskNos.has(t.ptNo));
  target.templates = target.templates.filter((t) => !demoUserNos.has(t.userNo));

  const demoRoomNos = new Set(target.msgRooms.filter((r) => demoUserNos.has(r.userNo)).map((r) => r.mrNo));
  target.msgRooms = target.msgRooms.filter((r) => !demoRoomNos.has(r.mrNo));
  target.msgMembers = target.msgMembers.filter((m) => !demoRoomNos.has(m.mrNo) && !demoUserNos.has(m.userNo));
  target.msgMessages = target.msgMessages.filter((m) => !demoRoomNos.has(m.mrNo));
  target.msgBookmarks = target.msgBookmarks.filter((b) => !demoUserNos.has(b.userNo));
  target.msgReserves = target.msgReserves.filter((r) => !demoUserNos.has(r.userNo));
  target.contacts = target.contacts.filter((c) => !demoUserNos.has(c.userNo));
  target.mailMessages = target.mailMessages.filter((m) => !demoUserNos.has(m.userNo));
  target.mailAccounts = target.mailAccounts.filter((a) => !demoUserNos.has(a.userNo));
  target.alerts = target.alerts.filter((a) => !demoUserNos.has(a.userNo));
  for (const uNo of demoUserNos) {
    delete target.userConfigs[uNo];
    delete target.mailFolders[uNo];
  }
}

export function generateDemoDataInternal(target: DatabaseSchema) {
  clearDemoDataInternal(target);
  const bump = (k: string) => {
    const v = (target.counters[k] || 0) + 1;
    target.counters[k] = v;
    return v;
  };
  const now = nowIso();
  const today = todayStr();

  // 1. 5 Demo Departments under "시연기술"
  const rootId = bump('dept');
  const dPlan = bump('dept');
  const dDev = bump('dept');
  const dDes = bump('dept');
  const dSales = bump('dept');

  target.depts.push(
    { deptNo: rootId, deptNm: '시연기술', parentNo: 1, deleteFlag: 'N', deptCd: 'DEMO_ROOT', managerNo: null, sortNo: 100, useFlag: 'Y' },
    { deptNo: dPlan, deptNm: '전략기획팀', parentNo: rootId, deleteFlag: 'N', deptCd: 'DEMO_PLAN', managerNo: null, sortNo: 101, useFlag: 'Y' },
    { deptNo: dDev, deptNm: '플랫폼개발팀', parentNo: rootId, deleteFlag: 'N', deptCd: 'DEMO_DEV', managerNo: null, sortNo: 102, useFlag: 'Y' },
    { deptNo: dDes, deptNm: '프로덕트디자인팀', parentNo: rootId, deleteFlag: 'N', deptCd: 'DEMO_DES', managerNo: null, sortNo: 103, useFlag: 'Y' },
    { deptNo: dSales, deptNm: '사업운영팀', parentNo: rootId, deleteFlag: 'N', deptCd: 'DEMO_SAL', managerNo: null, sortNo: 104, useFlag: 'Y' },
  );

  // 2. 20 Demo Employees (demo_emp_01 ~ demo_emp_20)
  const demoPeople: Array<[string, string, number, string, 'A' | 'M' | 'U', string, string]> = [
    ['김도현', '08', rootId, '2018-03-02', 'M', 'BOSTR', '010-2001-0001'],
    ['이서연', '06', dPlan, '2019-07-01', 'M', 'B', '010-2001-0002'],
    ['박민준', '06', dDev, '2019-01-02', 'M', 'S', '010-2001-0003'],
    ['최지우', '06', dDes, '2020-04-15', 'M', '', '010-2001-0004'],
    ['정우진', '06', dSales, '2020-08-01', 'M', 'TR', '010-2001-0005'],
    ['강하은', '05', dPlan, '2021-02-01', 'U', 'O', '010-2001-0006'],
    ['조윤서', '04', dDev, '2021-05-10', 'U', '', '010-2001-0007'],
    ['윤지호', '04', dDev, '2021-11-01', 'U', '', '010-2001-0008'],
    ['장수아', '03', dDes, '2022-03-01', 'U', '', '010-2001-0009'],
    ['임시우', '03', dSales, '2022-07-01', 'U', '', '010-2001-0010'],
    ['한예진', '03', dPlan, '2023-01-02', 'U', '', '010-2001-0011'],
    ['오준혁', '02', dDev, '2023-06-01', 'U', '', '010-2001-0012'],
    ['서채원', '02', dDev, '2023-09-04', 'U', '', '010-2001-0013'],
    ['신태양', '02', dDes, '2024-02-01', 'U', '', '010-2001-0014'],
    ['권다은', '02', dSales, '2024-05-01', 'U', '', '010-2001-0015'],
    ['황현우', '01', dPlan, '2025-01-06', 'U', '', '010-2001-0016'],
    ['송지민', '01', dDev, '2025-07-01', 'U', '', '010-2001-0017'],
    ['안민서', '01', dDes, '2025-09-01', 'U', '', '010-2001-0018'],
    ['유건우', '01', dSales, '2026-01-05', 'U', '', '010-2001-0019'],
    ['홍서아', '01', dDev, '2026-03-02', 'U', '', '010-2001-0020'],
  ];

  const demoUsers: ComUser[] = demoPeople.map(([name, pos, deptNo, hireDate, role, adminPerm, phone], idx) => {
    const idNum = String(idx + 1).padStart(2, '0');
    const userId = `demo_emp_${idNum}`;
    const userNo = bump('user');
    const user: ComUser = {
      userNo,
      userId,
      userNm: name,
      userPw: hashPassword(userId),
      userRole: role,
      deptNo,
      deleteFlag: 'N',
      userPos: pos,
      userStatus: 'A',
      phone,
      telNo: `02-555-10${idNum}`,
      workEmail: `${userId}@demo.groupware9.local`,
      hireDate,
      pwChange: 'N',
      pwDate: now,
      loginFail: 0,
      otpLast: 0,
      adminPerm,
      isDemo: true,
    };
    target.users.push(user);
    return user;
  });

  // Assign dept managers
  target.depts.find((d) => d.deptNo === rootId)!.managerNo = demoUsers[0].userNo;
  target.depts.find((d) => d.deptNo === dPlan)!.managerNo = demoUsers[1].userNo;
  target.depts.find((d) => d.deptNo === dDev)!.managerNo = demoUsers[2].userNo;
  target.depts.find((d) => d.deptNo === dDes)!.managerNo = demoUsers[3].userNo;
  target.depts.find((d) => d.deptNo === dSales)!.managerNo = demoUsers[4].userNo;

  // Concurrent appointments
  target.userDepts.push(
    { userNo: demoUsers[2].userNo, deptNo: dPlan, userPos: '05' },
    { userNo: demoUsers[6].userNo, deptNo: dDes, userPos: '03' }
  );

  // 3. Auto approval lines for demo org
  target.signAutoLines = [
    { alNo: bump('autoLine'), dtNo: 1, alSeq: 1, alTarget: 'D', ssType: '2' },
    { alNo: bump('autoLine'), dtNo: 2, alSeq: 1, alTarget: 'D', ssType: '2' },
    { alNo: bump('autoLine'), dtNo: 3, alSeq: 1, alTarget: 'D', ssType: '2' },
    { alNo: bump('autoLine'), dtNo: 3, alSeq: 2, alTarget: 'P', ssType: '2', minAmount: 500000 },
  ];

  // 4. Demo Resources (4 items) & Reservations
  const demoResources = [
    { rsNo: bump('resource'), rsType: '1' as const, rsName: '시연 대회의실', rsPlace: '시연관 5층', rsCapacity: 20, rsNote: '빔프로젝터, 마이크 2대', useFlag: 'Y' as const, deleteFlag: 'N' as const, demoFlag: 'Y' as const },
    { rsNo: bump('resource'), rsType: '1' as const, rsName: '포커스룸 3호', rsPlace: '시연관 4층', rsCapacity: 4, rsNote: '집중 미팅 및 인터뷰용', useFlag: 'Y' as const, deleteFlag: 'N' as const, demoFlag: 'Y' as const },
    { rsNo: bump('resource'), rsType: '2' as const, rsName: '법인차량 (아이오닉6)', rsPlace: '지하 2층 B4', rsCapacity: 5, rsNote: '운행일지 작성 필수', useFlag: 'Y' as const, deleteFlag: 'N' as const, demoFlag: 'Y' as const },
    { rsNo: bump('resource'), rsType: '3' as const, rsName: '노트북 대여 1호 (MacBook)', rsPlace: '총무팀', rsCapacity: 1, rsNote: '출장 및 외부 발표용', useFlag: 'Y' as const, deleteFlag: 'N' as const, demoFlag: 'Y' as const },
  ];
  target.resources.push(...demoResources);

  target.reserves.push(
    {
      rvNo: bump('reserve'), rsNo: demoResources[0].rsNo, rsName: demoResources[0].rsName,
      userNo: demoUsers[2].userNo, userNm: demoUsers[2].userNm,
      rvStart: `${today} 10:00`, rvEnd: `${today} 11:30`, rvPurpose: '주간 스프린트 리뷰', insertDate: now,
    },
    {
      rvNo: bump('reserve'), rsNo: demoResources[1].rsNo, rsName: demoResources[1].rsName,
      userNo: demoUsers[3].userNo, userNm: demoUsers[3].userNm,
      rvStart: `${today} 14:00`, rvEnd: `${today} 15:00`, rvPurpose: '디자인 시스템 QA 협의', insertDate: now,
    },
    {
      rvNo: bump('reserve'), rsNo: demoResources[2].rsNo, rsName: demoResources[2].rsName,
      userNo: demoUsers[4].userNo, userNm: demoUsers[4].userNm,
      rvStart: `${addDays(today, 1)} 09:00`, rvEnd: `${addDays(today, 1)} 17:00`, rvPurpose: '고객사 방문 미팅', insertDate: now,
    }
  );

  // 5. Attendance (past 14 workdays + today for demo staff)
  for (let dOffset = 14; dOffset >= 0; dOffset--) {
    const dt = addDays(today, -dOffset);
    const dow = new Date(`${dt}T00:00:00`).getDay();
    if (dow === 0 || dow === 6) continue;
    for (let i = 0; i < 12; i++) {
      const u = demoUsers[i];
      if (dOffset === 0 && i >= 9) continue; // some not checked in yet today
      const lateMin = i === 7 && dOffset % 4 === 0 ? 18 : 0;
      const startH = lateMin > 0 ? '09' : '08';
      const startM = lateMin > 0 ? String(lateMin).padStart(2, '0') : String(40 + (i % 19)).padStart(2, '0');
      const endH = String(18 + (i % 3 === 0 ? 1 : 0)).padStart(2, '0');
      const endM = String((i * 7) % 50).padStart(2, '0');
      target.atdWorks.push({
        userNo: u.userNo,
        awDate: dt,
        startTime: `${dt} ${startH}:${startM}:00`,
        endTime: dOffset === 0 ? undefined : `${dt} ${endH}:${endM}:00`,
        startIp: `10.0.1.${10 + i}`,
        endIp: dOffset === 0 ? undefined : `10.0.1.${10 + i}`,
      });
    }
  }

  // Leave adjustments/usage
  const year = Number(today.slice(0, 4));
  target.atdLeaves.push(
    { alNo: bump('leave'), userNo: demoUsers[6].userNo, alYear: year, alType: 'U', alDays: -1, leaveKind: '연차', startDate: addDays(today, -5), endDate: addDays(today, -5), alReason: '개인 휴식', insertDate: now },
    { alNo: bump('leave'), userNo: demoUsers[2].userNo, alYear: year, alType: 'G', alDays: 2, alReason: '프로젝트 포상 휴가', adminNo: 1, adminNm: '시스템 관리자', insertDate: now },
    { alNo: bump('leave'), userNo: demoUsers[8].userNo, alYear: year, alType: 'U', alDays: -0.5, leaveKind: '오전 반차', startDate: today, endDate: today, alReason: '병원 진료', insertDate: now }
  );

  // 6. Demo Board Group & 13 Posts + 5 Comments
  const demoBg = bump('boardGroup');
  target.boardGroups.push({
    bgNo: demoBg, bgName: '시연기술 라운지', bgParent: null, bgDeleteFlag: 'N', bgUsed: 'Y', bgReply: 'Y', bgReadOnly: 'N', bgNotice: 'Y', bgDept: 'N', bgDate: now, demoFlag: 'Y',
  });

  const postSeeds: Array<[number, string, string, 'Y' | 'N', 'N' | 'Y' | 'S', number]> = [
    [1, '[전사 공지] 2027년 상반기 보안 점검 및 비밀번호 변경 안내', '<p>안녕하세요. 정보보안팀입니다.</p><p>사내 보안 규정 준수를 위해 모든 임직원께서는 <strong>영문+숫자 8자 이상</strong>으로 비밀번호를 정기 변경해 주시기 바랍니다.</p>', 'Y', 'S', -1],
    [1, '[공지] Groupware9-G 신규 그룹웨어 오픈 및 이용 가이드', '<p>Groupware9-G가 정식 오픈되었습니다. 전자결재, 일정, 자원 예약, 프로젝트 보드, 메신저, 메일을 한 곳에서 이용하실 수 있습니다.</p>', 'Y', 'N', -3],
    [1, '사내 연차 촉진 및 반차 신청 절차 안내', '<p>전자결재의 <strong>휴가신청서</strong> 양식을 통해 결재가 완료되면 일정과 연차가 자동 반영됩니다.</p>', 'N', 'N', -6],
    [2, '이번 주 금요일 전사 타운홀 미팅 안건 공유', '<p>상반기 제품 로드맵 및 팀별 주요 목표를 공유하는 자리를 마련했습니다. 자유롭게 질문을 댓글로 남겨주세요.</p>', 'N', 'N', -2],
    [2, '사내 카페테리아 원두 교체 투표 결과', '<p>다크 로스팅 블렌딩이 62%로 1위를 차지했습니다. 다음 주 월요일부터 제공됩니다.</p>', 'N', 'N', -4],
    [2, '개발본부 기술 세미나: TypeScript 아키텍처 모범 사례', '<p>다음 주 수요일 오후 4시 대회의실 A에서 진행됩니다. 관심 있는 분들의 많은 참석 바랍니다.</p>', 'N', 'N', -5],
    [demoBg, '시연기술 신규 입사자 웰컴 키트 안내', '<p>신규 합류하신 분들께는 팀 배정과 함께 장비 및 웰컴 키트가 지급됩니다.</p>', 'N', 'N', -1],
    [demoBg, 'Q1 디자인 시스템 컬러 토큰 가이드 정리', '<p>명암비 4.5:1 이상을 충족하는 라이트/다크 이중 테마 가이드를 공유합니다.</p>', 'N', 'N', -2],
    [demoBg, '법인차량 운행일지 작성 기준 안내', '<p>자원 예약 후 운행 종료 시 주행거리와 충전 상태를 비고란에 기재해 주세요.</p>', 'N', 'N', -3],
    [demoBg, '원격근무 시 메신저 상태 설정 에티켓', '<p>자리 비움 및 집중 업무 시간에는 방해 금지 상태를 적극 활용해 주세요.</p>', 'N', 'N', -4],
    [4, '[자료] 2027년 회사 표준 PPT 템플릿 v3', '<p>대외 발표 및 제안서 작성 시 최신 표준 템플릿을 활용해 주시기 바랍니다.</p>', 'N', 'N', -2],
    [4, '[자료] 정보보안 서약서 및 개인정보 처리방침', '<p>신규 거래처 계약 시 첨부할 표준 보안 서약서 양식입니다.</p>', 'N', 'N', -7],
    [3, '부서 주간 업무 공유 (전략기획팀)', '<p>이번 주 경영계획 회의 자료 초안 검토 일정입니다.</p>', 'N', 'N', -1],
  ];

  const createdBoards: number[] = [];
  postSeeds.forEach(([bgNo, title, memo, notice, must, dayOffset], idx) => {
    const author = demoUsers[idx % 6];
    const brdNo = bump('board');
    createdBoards.push(brdNo);
    const dt = `${addDays(today, dayOffset)} ${String(9 + (idx % 8)).padStart(2, '0')}:20:00`;
    target.boards.push({
      brdNo, bgNo, brdTitle: title, userNo: author.userNo, userNm: author.userNm,
      deptNo: author.deptNo, deptNm: target.depts.find((d) => d.deptNo === author.deptNo)?.deptNm || '',
      brdMemo: memo, brdDate: dt, brdNotice: notice,
      noticeStart: notice === 'Y' ? addDays(today, -7) : undefined,
      noticeEnd: notice === 'Y' ? addDays(today, 30) : undefined,
      brdMust: must, brdTemp: 'N', brdLike: idx % 5, brdDeleteFlag: 'N', lastDate: dt, files: [],
    });
  });

  // 5 Comments
  const replySeeds: Array<[number, number, string]> = [
    [createdBoards[0], 2, '안내 확인했습니다. 오늘 중으로 변경하겠습니다.'],
    [createdBoards[1], 3, '다크 모드와 메신저 연동이 정말 편리하네요!'],
    [createdBoards[3], 6, '신규 프로젝트 인력 계획도 함께 다뤄주시면 좋겠습니다.'],
    [createdBoards[5], 7, '세미나 참석 신청합니다!'],
    [createdBoards[7], 8, '라이트/다크 변수 정리가 깔끔해서 적용이 쉬웠습니다.'],
  ];
  replySeeds.forEach(([brdNo, uIdx, text]) => {
    const reNo = bump('boardReply');
    target.boardReplies.push({
      reNo, brdNo, userNo: demoUsers[uIdx].userNo, userNm: demoUsers[uIdx].userNm,
      reMemo: text, reParent: reNo, reDepth: 0, reOrder: 1, reDate: now, reDeleteFlag: 'N',
    });
  });

  // 7. 10 Electronic Approval Documents
  const makeSignDoc = (
    dtNo: number,
    title: string,
    status: '0' | '1' | '2' | '3' | '4',
    drafter: ComUser,
    approver1: ComUser,
    approver2: ComUser | null,
    dayOffset: number,
    amount = 0,
    values: Record<string, unknown> = {},
    contents = '<p>관련 내용을 검토하여 승인 요청드립니다.</p>'
  ) => {
    const docNo = bump('signDoc');
    const dt = target.signDocTypes.find((t) => t.dtNo === dtNo)!;
    const deptNm = target.depts.find((d) => d.deptNo === drafter.deptNo)?.deptNm || '';
    const dateStr = `${addDays(today, dayOffset)} 10:15:00`;
    const isFinished = status === '4';
    const docNum = isFinished ? `${target.depts.find((d) => d.deptNo === drafter.deptNo)?.deptCd || 'HQ'}-${today.slice(0, 4)}-${String(docNo).padStart(4, '0')}` : undefined;

    const signs = [
      {
        ssNo: bump('sign'), docNo, ssStep: 0, ssType: '0' as const, ssResult: '1' as const,
        receiveDate: dateStr, signDate: dateStr, userNo: drafter.userNo, userPos: drafter.userPos, signerNm: drafter.userNm, signerDept: deptNm,
      },
      {
        ssNo: bump('sign'), docNo, ssStep: 1, ssType: '2' as const,
        ssResult: status === '4' || status === '2' ? '1' as const : status === '3' ? '2' as const : '0' as const,
        receiveDate: status === '0' ? undefined : dateStr,
        signDate: status === '4' || status === '2' || status === '3' ? dateStr : undefined,
        ssComment: status === '3' ? '예산 증빙 자료를 보완 후 재기안 바랍니다.' : status === '4' ? '승인합니다.' : undefined,
        userNo: approver1.userNo, userPos: approver1.userPos, signerNm: approver1.userNm,
        signerDept: target.depts.find((d) => d.deptNo === approver1.deptNo)?.deptNm || '',
      },
    ];
    if (approver2) {
      signs.push({
        ssNo: bump('sign'), docNo, ssStep: 2, ssType: '2' as const,
        ssResult: status === '4' ? '1' as const : '0' as const,
        receiveDate: status === '2' || status === '4' ? dateStr : undefined,
        signDate: status === '4' ? dateStr : undefined,
        ssComment: status === '4' ? '최종 승인합니다.' : undefined,
        userNo: approver2.userNo, userPos: approver2.userPos, signerNm: approver2.userNm,
        signerDept: target.depts.find((d) => d.deptNo === approver2.deptNo)?.deptNm || '',
      });
    }

    target.signDocs.push({
      docNo, docNum, docTitle: title, docContents: contents, deleteFlag: 'N',
      docStatus: status, docStep: status === '2' ? 2 : status === '1' ? 1 : status === '4' ? 99 : 1,
      dtNo, docTypeNm: dt.dtTitle, dtKind: dt.dtKind, dtArbPos: dt.dtArbPos, dtDeptOpen: dt.dtDeptOpen,
      userNo: drafter.userNo, draftNm: drafter.userNm, deptNo: drafter.deptNo, deptNm,
      docSignPath: '', amount, version: 1, insertDate: dateStr, updateDate: dateStr,
      draftDate: status === '0' ? undefined : dateStr,
      finishDate: isFinished ? dateStr : undefined,
      docFields: dt.dtFields, docValues: values, files: [],
      signs,
      refs: [{ docNo, userNo: demoUsers[5].userNo, userNm: demoUsers[5].userNm, deptNm: '전략기획팀', srType: '3' }],
      receives: dtNo === 1 ? [{ docNo, deptNo: dSales, deptNm: '사업운영팀', rcStatus: isFinished ? '1' : '0' }] : [],
      history: [{ shNo: bump('signHist'), docNo, userNo: drafter.userNo, shUserNm: drafter.userNm, shAction: status === '0' ? '임시저장' : '상신', insertDate: dateStr }],
    });
  };

  makeSignDoc(1, '2027년 상반기 클라우드 인프라 증설 품의', '2', demoUsers[6], demoUsers[2], demoUsers[0], -2, 0, { docCategory: '업무협조', effectiveDate: addDays(today, 7), summary: '트래픽 증가 대비 오토스케일링 노드 증설' });
  makeSignDoc(3, '개발본부 테스트 디바이스 구매 결의', '1', demoUsers[7], demoUsers[2], demoUsers[0], -1, 1450000, { expenseType: '소모품비', payDate: addDays(today, 5), totalAmount: 1450000, items: [{ desc: '테스트 태블릿 2대', qty: 2, price: 725000, sub: 1450000 }] });
  makeSignDoc(2, '연차 휴가 신청 (강하은)', '4', demoUsers[5], demoUsers[1], null, -4, 0, { leaveType: '연차', vacPeriod: { start: addDays(today, 10), end: addDays(today, 11) }, reason: '가족 여행' });
  makeSignDoc(4, '플랫폼개발팀 12월 4주차 주간 업무보고', '4', demoUsers[2], demoUsers[0], null, -5, 0, { reportPeriod: { start: addDays(today, -7), end: addDays(today, -1) }, reportType: '주간보고', doneWork: '인증 모듈 고도화', nextPlan: '부하 테스트 진행' });
  makeSignDoc(3, '고객사 워크숍 다과비 지출결의', '3', demoUsers[9], demoUsers[4], null, -3, 380000, { expenseType: '복리후생비', payDate: today, totalAmount: 380000 });
  makeSignDoc(1, '보안 인증서 갱신 및 적용 요청', '4', demoUsers[6], demoUsers[2], demoUsers[0], -10, 0, { docCategory: '정책수립', summary: 'TLS 와일드카드 인증서 갱신' });
  makeSignDoc(1, '디자인 라이선스 연간 갱신 기안', '1', demoUsers[8], demoUsers[3], demoUsers[0], -1, 0, { docCategory: '구매요청', summary: 'Figma 및 폰트 라이선스 갱신' });
  makeSignDoc(2, '오후 반차 신청 (윤지호)', '1', demoUsers[7], demoUsers[2], null, 0, 0, { leaveType: '오후 반차', vacPeriod: { start: addDays(today, 2), end: addDays(today, 2) }, reason: '개인 용무' });
  makeSignDoc(4, '전략기획팀 월간 KPI 보고서', '0', demoUsers[5], demoUsers[1], null, 0, 0, { reportType: '월간보고', doneWork: '초안 작성 중', nextPlan: '부서장 검토 예정' });
  makeSignDoc(3, '팀 워크숍 숙박 예약 비용 결의', '4', demoUsers[4], demoUsers[0], null, -8, 1200000, { expenseType: '교육훈련비', totalAmount: 1200000 });

  // 8. Schedules (Rich mix across the current month)
  const schSeeds: Array<[string, string, number, string, string, 'Y' | 'D' | 'N', 'Y' | 'N', number]> = [
    ['전사 주간 경영회의', '2', 0, '10:00', '11:30', 'Y', 'N', 0],
    ['플랫폼 스프린트 플래닝', '2', 1, '14:00', '15:30', 'D', 'N', 2],
    ['클라이언트 보안 리뷰', '1', 2, '11:00', '12:00', 'D', 'N', 6],
    ['고객사 A사 현장 미팅', '3', 3, '13:30', '16:00', 'Y', 'N', 4],
    ['부산 지사 기술 지원 출장', '4', 4, '09:00', '18:00', 'Y', 'Y', 7],
    ['신입사원 보안 교육', '5', -1, '15:00', '17:00', 'Y', 'N', 5],
    ['UI/UX 디자인 워크숍', '9', 5, '09:30', '17:00', 'Y', 'N', 3],
    ['1분기 로드맵 마감', '8', 6, '18:00', '18:30', 'Y', 'N', 1],
    ['사내 개발자 밋업', '2', -2, '16:00', '17:30', 'Y', 'N', 2],
    ['장애 모의훈련', '1', -4, '10:00', '11:00', 'D', 'N', 6],
    ['연차 휴가 (서채원)', '6', 0, '09:00', '18:00', 'D', 'Y', 12],
    ['거래처 정기 점검', '3', 7, '14:00', '16:00', 'D', 'N', 9],
  ];
  schSeeds.forEach(([title, type, offset, st, en, open, allday, uIdx]) => {
    const dt = addDays(today, offset);
    const owner = demoUsers[uIdx];
    const [sh, sm] = st.split(':');
    const [eh, em] = en.split(':');
    target.schedules.push({
      ssNo: bump('schedule'), ssTitle: title, ssType: type,
      ssStartDate: dt, ssStartHour: sh, ssStartMinute: sm,
      ssEndDate: dt, ssEndHour: eh, ssEndMinute: em,
      ssRepeatType: '1', ssIsOpen: open, ssAllDay: allday,
      ssPlace: type === '2' ? '대회의실 A' : type === '3' ? '강남역 오피스' : undefined,
      ssAlarm: 10, userNo: owner.userNo, userNm: owner.userNm, deptNo: owner.deptNo,
      deleteFlag: 'N', insertDate: now, updateDate: now,
      attendees: [
        { userNo: demoUsers[0].userNo, userNm: demoUsers[0].userNm, saStatus: '1' },
        { userNo: demoUsers[2].userNo, userNm: demoUsers[2].userNm, saStatus: offset >= 0 ? '0' : '1' },
      ],
      exceptions: [],
    });
  });

  // 9. 2 Projects & 14 Tasks & 1 Template
  const p1 = bump('project');
  const p2 = bump('project');
  target.projects.push(
    {
      prNo: p1, prTitle: 'Groupware9-G 전사 전환 구축', prContents: '전자결재, 근태, 메신저 통합 및 기존 데이터 마이그레이션 프로젝트',
      prStatus: '2', startDate: addDays(today, -20), endDate: addDays(today, 35),
      userNo: demoUsers[2].userNo, userNm: demoUsers[2].userNm,
      members: [1, demoUsers[0].userNo, demoUsers[1].userNo, demoUsers[2].userNo, demoUsers[3].userNo, demoUsers[6].userNo, demoUsers[7].userNo, demoUsers[8].userNo],
      insertDate: now, updateDate: now, deleteFlag: 'N',
    },
    {
      prNo: p2, prTitle: '2027 브랜드 리뉴얼 및 웹사이트 개편', prContents: '디자인 시스템 개편 및 반응형 브랜드 홈페이지 론칭',
      prStatus: '1', startDate: addDays(today, -5), endDate: addDays(today, 55),
      userNo: demoUsers[3].userNo, userNm: demoUsers[3].userNm,
      members: [1, demoUsers[3].userNo, demoUsers[4].userNo, demoUsers[8].userNo, demoUsers[13].userNo],
      insertDate: now, updateDate: now, deleteFlag: 'N',
    }
  );

  const m1 = bump('milestone');
  const m2 = bump('milestone');
  target.milestones.push(
    { pmNo: m1, prNo: p1, pmTitle: '베타 오픈 완료', pmDate: addDays(today, 5), pmDone: 'N' },
    { pmNo: m2, prNo: p1, pmTitle: '전사 정식 오픈', pmDate: addDays(today, 30), pmDone: 'N' }
  );

  const tIds: number[] = [];
  const taskSeeds: Array<[number, string, '1' | '2' | '3' | '4', '1' | '2' | '3', number, number, number | null, number, number | null]> = [
    [p1, '요구사항 정의서 확정', '4', '3', -20, -14, 16, 1, null],
    [p1, 'DB 스키마 및 권한 설계', '4', '3', -15, -8, 24, 2, null],
    [p1, '전자결재 양식 엔진 개발', '3', '3', -10, 2, 32, 6, m1],
    [p1, '메신저 WebSocket 실시간 연동', '2', '3', -6, 6, 28, 7, m1],
    [p1, 'UI 다크 모드 토큰 검수', '2', '2', -4, 4, 12, 8, m1],
    [p1, '부하 및 보안 취약점 테스트', '1', '3', 7, 16, 20, 6, m2],
    [p1, '사용자 교육 매뉴얼 작성', '1', '2', 10, 22, 16, 1, m2],
    [p1, '데이터 최종 이관 리허설', '1', '3', 20, 28, 12, 7, m2],
    [p1, '하위: 결재선 자동 규칙 검증', '2', '2', -4, 1, 8, 6, m1],
    [p2, '경쟁사 브랜드 리서치', '4', '2', -5, 0, 12, 3, null],
    [p2, '디자인 시스템 컬러/타이포 정의', '2', '3', -1, 10, 20, 8, null],
    [p2, '메인 랜딩 와이어프레임', '2', '2', 3, 14, 16, 13, null],
    [p2, '카피라이팅 및 국영문 번역', '1', '1', 12, 26, 12, 4, null],
    [p2, '반응형 QA 및 런칭 체크', '1', '3', 40, 52, 18, 3, null],
  ];
  taskSeeds.forEach(([prNo, title, status, prio, sOff, dOff, planH, uIdx, pmNo], idx) => {
    const ptNo = bump('task');
    tIds.push(ptNo);
    const parentNo = idx === 8 ? tIds[2] : null;
    const prevNos = idx === 1 ? [tIds[0]] : idx === 2 ? [tIds[1]] : idx === 5 ? [tIds[2], tIds[3]] : [];
    target.tasks.push({
      ptNo, prNo, ptTitle: title, ptContents: `${title}에 대한 상세 작업 항목입니다.`,
      ptStatus: status, ptPriority: prio, startDate: addDays(today, sOff), dueDate: addDays(today, dOff),
      managerNo: demoUsers[uIdx].userNo, userNo: demoUsers[2].userNo, userNm: demoUsers[2].userNm,
      parentNo, pmNo, planHour: planH, insertDate: now, updateDate: now, deleteFlag: 'N', prevNos, files: [],
    });
  });
  target.taskTimes.push(
    { ttNo: bump('taskTime'), ptNo: tIds[0], userNo: demoUsers[1].userNo, userNm: demoUsers[1].userNm, ttDate: addDays(today, -15), ttHour: 6.5, ttMemo: '이해관계자 인터뷰 정리', insertDate: now },
    { ttNo: bump('taskTime'), ptNo: tIds[2], userNo: demoUsers[6].userNo, userNm: demoUsers[6].userNm, ttDate: addDays(today, -2), ttHour: 8, ttMemo: '동적 계산 필드 구현', insertDate: now }
  );
  target.templates.push({
    plNo: bump('template'), plTitle: '표준 SW 구축 프로젝트 템플릿',
    plData: {
      contents: '착수 → 설계 → 개발 → 검증 → 오픈 표준 공정',
      durationDays: 60,
      milestones: [{ tempId: 'm1', title: '설계 승인', offsetDays: 14 }, { tempId: 'm2', title: '정식 오픈', offsetDays: 60 }],
      tasks: [
        { tempId: 't1', title: '착수 보고 및 요구사항 정의', priority: '3', startOffset: 0, dueOffset: 7, planHour: 16, prevTempIds: [] },
        { tempId: 't2', title: '아키텍처 및 DB 설계', priority: '3', startOffset: 7, dueOffset: 14, planHour: 24, milestoneTempId: 'm1', prevTempIds: ['t1'] },
        { tempId: 't3', title: '핵심 기능 구현', priority: '3', startOffset: 15, dueOffset: 45, planHour: 80, prevTempIds: ['t2'] },
        { tempId: 't4', title: '통합 테스트 및 오픈', priority: '3', startOffset: 46, dueOffset: 60, planHour: 24, milestoneTempId: 'm2', prevTempIds: ['t3'] },
      ],
    },
    taskCnt: 4, shareYn: 'Y', userNo: demoUsers[2].userNo, userNm: demoUsers[2].userNm, insertDate: now,
  });

  // 10. 4 Messenger Rooms
  const addRoom = (mrType: '1' | '2' | '3', title: string, memberUsers: number[], srcType: 'D' | 'P' | null = null, srcNo: number | null = null) => {
    const mrNo = bump('msgRoom');
    target.msgRooms.push({ mrNo, mrType, mrTitle: title, userNo: memberUsers[0], insertDate: now, srcType, srcNo, inviteYn: 'Y' });
    memberUsers.forEach((uNo, i) => {
      target.msgMembers.push({ mrNo, userNo: uNo, readNo: 0, joinNo: 0, mmRole: i === 0 ? 'M' : 'N', alertYn: 'Y', pinYn: mrType === '2' ? 'Y' : 'N' });
    });
    return mrNo;
  };
  const r1 = addRoom('2', 'Groupware9-G 전사 전환 TFT', [1, demoUsers[0].userNo, demoUsers[1].userNo, demoUsers[2].userNo, demoUsers[3].userNo, demoUsers[6].userNo], 'P', p1);
  const r2 = addRoom('2', '플랫폼개발팀', [demoUsers[2].userNo, demoUsers[6].userNo, demoUsers[7].userNo, 1], 'D', dDev);
  const r3 = addRoom('1', '', [1, demoUsers[2].userNo]);
  const r4 = addRoom('1', '', [1, demoUsers[1].userNo]);

  const addMsg = (mrNo: number, u: ComUser, text: string, minsAgo: number) => {
    const mmNo = bump('msg');
    const dt = new Date(Date.now() - minsAgo * 60000);
    target.msgMessages.push({
      mmNo, mrNo, userNo: u.userNo, userNm: u.userNm, mmContents: text,
      insertDate: nowIso(dt), mmType: 'T', deleteFlag: 'N', purgeYn: 'N', fwdFlag: 'N', mentions: [], reactions: [],
    });
    return mmNo;
  };
  addMsg(r1, demoUsers[2], '안녕하세요! 이번 주 베타 오픈 전 최종 체크리스트 공유드립니다.', 120);
  const mNotice = addMsg(r1, demoUsers[6], '전자결재 양식 디자이너와 자동 결재선 연동 테스트 모두 통과했습니다.', 80);
  target.msgRooms.find((r) => r.mrNo === r1)!.noticeNo = mNotice;
  addMsg(r1, demoUsers[3], '다크 모드 대비도 전 화면 검수 완료했습니다. 수고 많으셨어요!', 35);
  addMsg(r2, demoUsers[6], '@박민준 부장님, PR 리뷰 부탁드립니다.', 90);
  addMsg(r2, demoUsers[7], '금일 오후 4시 코드 리뷰 참여하겠습니다.', 45);
  addMsg(r3, demoUsers[2], '관리자님, 테스트용 결재 문서 1건 상신드렸습니다.', 25);
  addMsg(r4, demoUsers[1], '전사 공지사항 확인 부탁드립니다.', 15);

  // 11. 8 External Contacts
  const contactSeeds: Array<[string, string, string, string, string, string, string, 'Y' | 'D' | 'N']> = [
    ['김정수', '한국클라우드(주)', '영업본부 / 이사', '010-3321-4401', '02-6000-1101', 'js.kim@kcloud.example', '파트너,인프라', 'Y'],
    ['박선영', '에이펙스법무법인', '기업자문 / 변호사', '010-8842-1092', '02-520-3300', 'sypark@apexlaw.example', '법무,계약', 'Y'],
    ['이재훈', '넥스트회계법인', '세무조정 / 회계사', '010-4450-8721', '02-390-8812', 'jhlee@nextcpa.example', '세무,회계', 'D'],
    ['최민지', '스튜디오모던', '크리에이티브 / 실장', '010-2910-5543', '02-772-9910', 'mj@studiomodern.example', '디자인,외주', 'Y'],
    ['정태호', '글로벌물류센터', '운영팀 / 팀장', '010-7712-3044', '031-410-2200', 'th.jung@glogistics.example', '물류,거래처', 'Y'],
    ['한지연', '스마트보안랩', '보안컨설팅 / 수석', '010-6634-9182', '02-540-7710', 'jyhan@smartsec.example', '보안,점검', 'Y'],
    ['오성민', '데이터브릿지', '기술지원 / 책임', '010-5190-6273', '02-810-4490', 'smoh@databridge.example', '파트너,기술지원', 'D'],
    ['서유진', '퍼시픽오피스', '기업임대 / 매니저', '010-9102-1122', '02-555-8080', 'yjseo@pacificoffice.example', '시설,총무', 'N'],
  ];
  contactSeeds.forEach(([name, comp, dept, mob, tel, email, tags, share], idx) => {
    const owner = demoUsers[idx % 4];
    target.contacts.push({
      acNo: bump('contact'), userNo: owner.userNo, userNm: owner.userNm, deptNo: owner.deptNo,
      acShare: share, acName: name, acCompany: comp, acDept: dept, acMobile: mob, acPhone: tel,
      acEmail: email, acAddress: '서울시 강남구 테헤란로 123', acTags: tags,
      acMemo: `${comp} 담당자`, updateDate: now, deleteFlag: 'N',
    });
  });

  // 12. Mail has no demo data; users must register their own IMAP/SMTP account.

  // 13. Initial Sample Alerts for admin
  target.alerts.push(
    { alNo: bump('alert'), userNo: 1, alType: '결재', alTitle: '결재 대기: 개발본부 테스트 디바이스 구매 결의', alUrl: 'signApprovalList', fromNo: demoUsers[7].userNo, fromNm: demoUsers[7].userNm, insertDate: now },
    { alNo: bump('alert'), userNo: 1, alType: '공지', alTitle: '[필독] 2027년 상반기 보안 점검 및 비밀번호 변경 안내', alUrl: `boardRead:${createdBoards[0]}`, fromNo: demoUsers[0].userNo, fromNm: demoUsers[0].userNm, insertDate: now },
    { alNo: bump('alert'), userNo: 1, alType: '업무', alTitle: 'Groupware9-G 전사 전환 구축 프로젝트에 참여했습니다.', alUrl: `projectRead:${p1}`, fromNo: demoUsers[2].userNo, fromNm: demoUsers[2].userNm, insertDate: now }
  );
}

export function resetAllDataKeepAdmin(adminUserNo: number) {
  const currentAdmin = db.users.find((u) => u.userNo === adminUserNo);
  const adminDept = db.depts.find((d) => d.deptNo === currentAdmin?.deptNo);
  const savedConfig = { ...db.config };
  const savedAudits = [...db.audits];
  const savedImages = { ...db.siteImages };

  const fresh = createInitialDb();
  fresh.config = savedConfig;
  fresh.audits = savedAudits;
  fresh.siteImages = savedImages;
  if (currentAdmin) {
    fresh.users = [currentAdmin];
    if (adminDept && !fresh.depts.some((d) => d.deptNo === adminDept.deptNo)) {
      fresh.depts.push(adminDept);
    }
    fresh.counters.user = Math.max(fresh.counters.user || 1, currentAdmin.userNo);
  }
  db = fresh;
  saveDb(true);
}
