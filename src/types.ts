export type RouteKey =
  | 'index'
  | 'memberSearch'
  | 'myInfoForm'
  | 'alertList'
  | 'boardList'
  | 'boardTempList'
  | 'boardReserveList'
  | 'userPostList'
  | 'signDraftTypeSelect'
  | 'signDraftList'
  | 'signApprovalList'
  | 'signReferenceList'
  | 'signReceiveList'
  | 'signDeptList'
  | 'signAbsenceList'
  | 'adminSignDocList'
  | 'scheduleList'
  | 'reserveList'
  | 'attendList'
  | 'leaveList'
  | 'attendTeamList'
  | 'projectList'
  | 'myTaskList'
  | 'projectTemplateList'
  | 'messenger'
  | 'receiveMailList'
  | 'contactList'
  | 'adminStatList'
  | 'adminStatSignList'
  | 'adminStatAttendList'
  | 'adminStatReserveList'
  | 'adminStatSecurityList'
  | 'adminBoardGroupList'
  | 'adminDeptTree'
  | 'adminUser'
  | 'adminSignDocTypeList'
  | 'adminLeaveList'
  | 'adminResourceList'
  | 'adminHolidayList'
  | 'adminAuditList'
  | 'adminMessenger'
  | 'adminSecurity'
  | 'adminUi'
  | 'adminDemo';

export interface PublicUser {
  userNo: number;
  userId: string;
  userNm: string;
  userRole: 'A' | 'M' | 'U';
  photo?: string;
  deptNo: number;
  deptNm: string;
  deptIds?: number[];
  userPos: string;
  posNm: string;
  userStatus: 'A' | 'P' | 'I';
  telNo?: string;
  workEmail?: string;
  phone?: string;
  hireDate?: string;
  pwChange: 'Y' | 'N';
  adminPerm: string;
  hasOtp: boolean;
  isLocked?: boolean;
  isDemo?: boolean;
  isConcurrentInDept?: boolean;
  concurrent?: Array<{ deptNo: number; deptNm: string; userPos: string; posNm: string }>;
}

export interface DeptItem {
  deptNo: number;
  deptNm: string;
  parentNo: number | null;
  deptCd: string;
  managerNo: number | null;
  managerNm?: string;
  memberCount?: number;
  sortNo: number;
  useFlag: 'Y' | 'N';
}

export interface BoardGroupItem {
  bgNo: number;
  bgName: string;
  bgParent: number | null;
  bgReply: 'Y' | 'N';
  bgReadOnly: 'Y' | 'N';
  bgNotice: 'Y' | 'N';
  bgDept: 'N' | 'Y' | 'S';
  canWrite: boolean;
}

export interface SiteConfig {
  'ui.name': string;
  'ui.login': string;
  'ui.color': string;
  'ui.menuTheme': 'light' | 'dark' | string;
  'ui.font': 'S' | 'M' | 'L' | string;
  'ui.list': 'S' | 'M' | 'L' | string;
  'ui.menu': string;
  'ui.home': string;
  'login.otp': string;
}

export interface NavBadges {
  sign: number;
  messenger: number;
  mail: number;
  alert: number;
}

export interface SignFieldDef {
  id: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'amount' | 'date' | 'period' | 'select' | 'radio' | 'checkbox' | 'user' | 'dept' | 'table' | 'calc' | 'note';
  width: 'F' | 'H';
  help?: string;
  required?: boolean;
  role?: '' | 'amount' | 'vacation';
  options?: string[];
  condId?: string;
  condVal?: string;
  formula?: 'sum' | 'mul';
  refs?: string[];
  columns?: Array<{
    id: string;
    label: string;
    type: 'text' | 'number' | 'amount' | 'date' | 'select' | 'calc';
    options?: string[];
    refs?: string[];
  }>;
}

export const SCHEDULE_TYPES: Record<string, { label: string; color: string }> = {
  '1': { label: '업무', color: '#337ab7' },
  '2': { label: '회의', color: '#7e57c2' },
  '3': { label: '외근', color: '#00838f' },
  '4': { label: '출장', color: '#c2570c' },
  '5': { label: '교육', color: '#2e7d32' },
  '6': { label: '휴가', color: '#c2185b' },
  '7': { label: '기타', color: '#616161' },
  '8': { label: '마감', color: '#c9302c' },
  '9': { label: '워크숍', color: '#8a6d00' },
};

export const SIGN_STATUS: Record<string, { label: string; color: string }> = {
  '0': { label: '임시저장', color: '#64748b' },
  '1': { label: '대기중', color: '#2563eb' },
  '2': { label: '심사중', color: '#d97706' },
  '3': { label: '반려', color: '#dc2626' },
  '4': { label: '결재 완료', color: '#16a34a' },
};

export const PROJECT_STATUS: Record<string, { label: string; color: string }> = {
  '1': { label: '기획', color: '#0284c7' },
  '2': { label: '진행 중', color: '#2563eb' },
  '3': { label: '보류', color: '#d97706' },
  '4': { label: '완료', color: '#16a34a' },
};

export const TASK_STATUS: Record<string, { label: string; color: string }> = {
  '1': { label: '할 일', color: '#64748b' },
  '2': { label: '진행 중', color: '#337ab7' },
  '3': { label: '검토', color: '#8a6d00' },
  '4': { label: '완료', color: '#2e7d32' },
};

export const POS_OPTIONS = [
  ['01', '선임'], ['02', '주임'], ['03', '대리'], ['04', '과장'], ['05', '차장'],
  ['06', '부장'], ['07', '이사'], ['08', '상무'], ['09', '전무'], ['10', '부사장'],
  ['11', '사장'], ['12', '부회장'], ['13', '회장'],
] as const;

export const PRESENCE_META: Record<string, { label: string; color: string }> = {
  online: { label: '접속 중', color: '#2e7d32' },
  away: { label: '자리 비움', color: '#d9940b' },
  meeting: { label: '일정 중', color: '#d9940b' },
  busy: { label: '방해 금지', color: '#c9302c' },
  leave: { label: '휴가', color: '#6f5bb5' },
  offline: { label: '오프라인', color: '#94a3b8' },
};

export function hasPerm(user: PublicUser | null, perm?: 'B' | 'O' | 'S' | 'T' | 'R'): boolean {
  if (!user) return false;
  if (user.userRole === 'A') return true;
  if (!perm) return false;
  return (user.adminPerm || '').includes(perm);
}

export function isMenuOn(config: SiteConfig | null, key: string): boolean {
  const raw = config?.['ui.menu'] || '';
  if (!raw) return true;
  const parts = raw.split(',').map((s) => s.trim());
  for (const p of parts) {
    if (p === `-${key}`) return false;
    if (p === key) return true;
  }
  return true;
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatRelativeTime(iso: string): string {
  if (!iso) return '';
  const dt = new Date(iso.replace(' ', 'T')).getTime();
  const diff = Math.floor((Date.now() - dt) / 1000);
  if (diff < 60) return '방금';
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`;
  const days = Math.floor(diff / 86400);
  if (days === 1) return '어제';
  if (days < 7) return `${days}일 전`;
  return iso.slice(0, 10);
}
