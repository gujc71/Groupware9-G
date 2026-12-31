export interface ComCode {
  classNo: number;
  codeCd: string;
  codeNm: string;
}

export interface ComDept {
  deptNo: number;
  deptNm: string;
  parentNo: number | null;
  deleteFlag: 'Y' | 'N';
  deptCd: string;
  managerNo: number | null;
  sortNo: number;
  useFlag: 'Y' | 'N';
}

export interface ComUser {
  userNo: number;
  userId: string;
  userNm: string;
  userPw: string;
  userRole: 'A' | 'M' | 'U';
  photo?: string;
  deptNo: number;
  deleteFlag: 'Y' | 'N';
  userPos: string;
  userStatus: 'A' | 'P' | 'I';
  phone?: string;
  telNo?: string;
  workEmail?: string;
  hireDate?: string;
  pwChange: 'Y' | 'N';
  pwDate: string;
  loginFail: number;
  lockDate?: string;
  otpSecret?: string; // encrypted
  otpLast: number;
  adminPerm: string; // combination of B, O, S, T, R
  icalKey?: string;
  isDemo?: boolean;
}

export interface ComUserDept {
  userNo: number;
  deptNo: number;
  userPos: string;
}

export interface ComUserHist {
  uhNo: number;
  userNo: number;
  uhType: string;
  uhBefore: string;
  uhAfter: string;
  adminNo: number;
  adminNm: string;
  insertDate: string;
}

export interface ComAlert {
  alNo: number;
  userNo: number;
  alType: string;
  alTitle: string;
  alUrl: string;
  fromNo?: number;
  fromNm?: string;
  insertDate: string;
  readDate?: string;
}

export interface ComAudit {
  auNo: number;
  userNo?: number;
  userNm: string;
  auType: string;
  auContents: string;
  auIp: string;
  insertDate: string;
}

export interface TblBoardGroup {
  bgNo: number;
  bgName: string;
  bgParent: number | null;
  bgDeleteFlag: 'Y' | 'N';
  bgUsed: 'Y' | 'N';
  bgReply: 'Y' | 'N';
  bgReadOnly: 'Y' | 'N';
  bgNotice: 'Y' | 'N';
  bgDept: 'N' | 'Y' | 'S';
  bgDate: string;
  demoFlag: 'Y' | 'N';
  authDepts?: number[];
  authUsers?: number[];
}

export interface FileItem {
  fileNo: number;
  fileName: string;
  mimeType: string;
  fileSize: number;
  storedData?: string; // data URL or base64 for small demo/upload files
  realName: string;
  uploaderNo?: number;
}

export interface TblBoard {
  brdNo: number;
  bgNo: number;
  brdTitle: string;
  userNo: number;
  userNm: string;
  deptNo: number;
  deptNm: string;
  brdMemo: string;
  brdDate: string;
  brdNotice: 'Y' | 'N';
  noticeStart?: string;
  noticeEnd?: string;
  brdMust: 'N' | 'Y' | 'S';
  brdTemp: 'Y' | 'N';
  openDate?: string;
  brdLike: number;
  brdDeleteFlag: 'Y' | 'N';
  lastDate: string;
  files: FileItem[];
}

export interface TblBoardReply {
  reNo: number;
  brdNo: number;
  userNo: number;
  userNm: string;
  reMemo: string;
  reParent: number;
  reDepth: number;
  reOrder: number;
  reDate: string;
  lastDate?: string;
  reDeleteFlag: 'Y' | 'N';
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
  refs?: string[]; // field IDs or tableId.colId
  columns?: Array<{
    id: string;
    label: string;
    type: 'text' | 'number' | 'amount' | 'date' | 'select' | 'calc';
    options?: string[];
    refs?: string[];
  }>;
}

export interface SgnAutoLine {
  alNo: number;
  dtNo: number;
  alSeq: number;
  alTarget: 'D' | 'P' | 'T' | 'U';
  userNo?: number;
  ssType: '1' | '2' | '3' | '4' | '5';
  minAmount?: number;
  maxPos?: string;
}

export interface SgnDocType {
  dtNo: number;
  dtTitle: string;
  dtContents: string;
  deleteFlag: 'Y' | 'N';
  dtKind: 'G' | 'V' | 'E' | 'R';
  dtPathLock: 'Y' | 'N';
  dtArbPos: string;
  dtDeptOpen: 'Y' | 'N';
  dtFields: SignFieldDef[];
}

export interface SgnSign {
  ssNo: number;
  docNo: number;
  ssStep: number;
  ssType: '0' | '1' | '2' | '3' | '4' | '5'; // 0기안 1합의 2결재 3참조 4병렬합의 5공람
  ssResult: '0' | '1' | '2' | '3' | '4'; // 0대기 1승인 2반려 3전결 4생략
  ssComment?: string;
  receiveDate?: string;
  signDate?: string;
  userNo: number;
  userPos: string;
  signerNm: string;
  signerDept: string;
  signUserNo?: number;
  signUserNm?: string;
  remindDate?: string;
}

export interface SgnDocRef {
  docNo: number;
  userNo: number;
  userNm: string;
  deptNm: string;
  srType: '3' | '5'; // 3참조 5공람
  readDate?: string;
}

export interface SgnReceive {
  docNo: number;
  deptNo: number;
  deptNm: string;
  rcStatus: '0' | '1' | '2' | '3' | '4'; // 0완료전 1접수대기 2접수 3처리완료 4반송
  userNo?: number;
  userNm?: string;
  rcComment?: string;
  rcDate?: string;
}

export interface SgnHistory {
  shNo: number;
  docNo: number;
  userNo: number;
  shUserNm: string;
  shAction: string;
  shComment?: string;
  insertDate: string;
}

export interface SgnDoc {
  docNo: number;
  docNum?: string;
  docTitle: string;
  docContents: string;
  deleteFlag: 'Y' | 'N';
  docStatus: '0' | '1' | '2' | '3' | '4'; // 0임시 1대기 2심사중 3반려 4완료
  docStep: number;
  dtNo: number;
  docTypeNm: string;
  dtKind: 'G' | 'V' | 'E' | 'R';
  dtArbPos?: string;
  dtDeptOpen?: 'Y' | 'N';
  userNo: number;
  draftNm: string;
  deptNo: number;
  deptNm: string;
  docSignPath: string;
  startDate?: string;
  endDate?: string;
  amount: number;
  orgDocNo?: number;
  ssNo?: number; // linked vacation schedule ID
  version: number; // incremented on each submit
  insertDate: string;
  updateDate: string;
  draftDate?: string;
  finishDate?: string;
  docFields: SignFieldDef[];
  docValues: Record<string, unknown>;
  files: FileItem[];
  signs: SgnSign[];
  refs: SgnDocRef[];
  receives: SgnReceive[];
  history: SgnHistory[];
}

export interface SgnPath {
  spNo: number;
  spTitle: string;
  userNo: number;
  spSignPath: string;
  insertDate: string;
}

export interface SgnAbsence {
  saNo: number;
  userNo: number;
  userNm: string;
  deputyNo: number;
  deputyNm: string;
  startDate: string;
  endDate: string;
  reason?: string;
  insertDate: string;
}

export interface SchHoliday {
  shNo: number;
  shTitle: string;
  shMonth: number;
  shDate: number;
  shColor: 'RED' | 'GREEN';
  deleteFlag: 'Y' | 'N';
  shYear?: number;
}

export interface SchAttendee {
  userNo: number;
  userNm: string;
  saStatus: '0' | '1' | '2'; // 0미응답 1수락 2거절
  replyDate?: string;
}

export interface SchSchedule {
  ssNo: number;
  ssTitle: string;
  ssType: string; // '1'..'9'
  ssStartDate: string;
  ssStartHour: string;
  ssStartMinute: string;
  ssEndDate: string;
  ssEndHour: string;
  ssEndMinute: string;
  ssRepeatType: '1' | '2' | '3' | '4' | '5'; // 1없음 2매주 3매월 4매일 5매년
  ssRepeatOption?: string;
  ssRepeatEnd?: string;
  ssContents?: string;
  ssIsOpen: 'Y' | 'D' | 'N';
  ssAllDay: 'Y' | 'N';
  ssPlace?: string;
  ssAlarm?: number | null;
  userNo: number;
  userNm: string;
  deptNo: number;
  deleteFlag: 'Y' | 'N';
  insertDate: string;
  updateDate: string;
  attendees: SchAttendee[];
  exceptions: string[]; // excluded dates YYYY-MM-DD
  resourceNo?: number | null;
  alarmSentDates?: string[];
  docNo?: number; // linked approval doc
}

export interface RscResource {
  rsNo: number;
  rsType: '1' | '2' | '3'; // 1회의실 2차량 3장비
  rsName: string;
  rsPlace?: string;
  rsCapacity?: number;
  rsNote?: string;
  useFlag: 'Y' | 'N';
  deleteFlag: 'Y' | 'N';
  demoFlag: 'Y' | 'N';
}

export interface RscReserve {
  rvNo: number;
  rsNo: number;
  rsName: string;
  userNo: number;
  userNm: string;
  ssNo?: number | null;
  rvStart: string; // YYYY-MM-DD HH:mm
  rvEnd: string;
  rvPurpose: string;
  insertDate: string;
}

export interface AtdWork {
  userNo: number;
  awDate: string;
  startTime?: string;
  endTime?: string;
  startIp?: string;
  endIp?: string;
  awMemo?: string;
  editNo?: number;
  editNm?: string;
  editDate?: string;
}

export interface AtdLeave {
  alNo: number;
  userNo: number;
  alYear: number;
  alType: 'G' | 'U';
  alDays: number; // + for grant/adjust, - for used
  leaveKind?: string;
  startDate?: string;
  endDate?: string;
  docNo?: number;
  alReason: string;
  adminNo?: number;
  adminNm?: string;
  insertDate: string;
}

export interface PrjProject {
  prNo: number;
  prTitle: string;
  prContents?: string;
  prStatus: '1' | '2' | '3' | '4'; // 1기획 2진행중 3보류 4완료
  startDate?: string;
  endDate?: string;
  userNo: number;
  userNm: string;
  members: number[];
  insertDate: string;
  updateDate: string;
  deleteFlag: 'Y' | 'N';
}

export interface PrjMilestone {
  pmNo: number;
  prNo: number;
  pmTitle: string;
  pmDate: string;
  pmDone: 'Y' | 'N';
}

export interface PrjTask {
  ptNo: number;
  prNo: number;
  ptTitle: string;
  ptContents?: string;
  ptStatus: '1' | '2' | '3' | '4'; // 1할일 2진행중 3검토 4완료
  ptPriority: '1' | '2' | '3'; // 1낮음 2보통 3높음
  startDate?: string;
  dueDate?: string;
  managerNo?: number | null;
  userNo: number;
  userNm: string;
  parentNo?: number | null;
  pmNo?: number | null;
  planHour?: number | null;
  dueAlert?: string;
  insertDate: string;
  updateDate: string;
  deleteFlag: 'Y' | 'N';
  prevNos: number[]; // predecessor task IDs
  files: FileItem[];
}

export interface PrjTaskReply {
  trNo: number;
  ptNo: number;
  userNo: number;
  userNm: string;
  trType: 'R' | 'L'; // R댓글 L변경이력
  trContents: string;
  insertDate: string;
}

export interface PrjTaskTime {
  ttNo: number;
  ptNo: number;
  userNo: number;
  userNm: string;
  ttDate: string;
  ttHour: number;
  ttMemo?: string;
  insertDate: string;
}

export interface PrjTemplate {
  plNo: number;
  plTitle: string;
  plData: {
    contents?: string;
    durationDays?: number;
    milestones: Array<{ tempId: string; title: string; offsetDays: number }>;
    tasks: Array<{
      tempId: string;
      title: string;
      contents?: string;
      priority: '1' | '2' | '3';
      startOffset?: number | null;
      dueOffset?: number | null;
      planHour?: number | null;
      parentTempId?: string | null;
      milestoneTempId?: string | null;
      prevTempIds: string[];
    }>;
  };
  taskCnt: number;
  shareYn: 'Y' | 'N';
  userNo: number;
  userNm: string;
  insertDate: string;
}

export interface MsgRoom {
  mrNo: number;
  mrType: '1' | '2' | '3'; // 1=1:1, 2=group, 3=self
  mrTitle: string;
  userNo: number;
  insertDate: string;
  noticeNo?: number | null;
  srcType?: 'D' | 'P' | null;
  srcNo?: number | null;
  inviteYn: 'Y' | 'N';
}

export interface MsgMember {
  mrNo: number;
  userNo: number;
  readNo: number;
  joinNo: number;
  mmRole: 'M' | 'N';
  alertYn: 'Y' | 'M' | 'N';
  pinYn: 'Y' | 'N';
  hideNo?: number | null;
}

export interface MsgMessage {
  mmNo: number;
  mrNo: number;
  userNo: number;
  userNm: string;
  mmContents: string;
  insertDate: string;
  mmType: 'T' | 'F' | 'S' | 'C';
  file?: FileItem;
  deleteFlag: 'Y' | 'N';
  deleteDate?: string;
  purgeYn: 'Y' | 'N';
  replyNo?: number | null;
  editDate?: string;
  editHistory?: Array<{ contents: string; editDate: string }>;
  fwdFlag: 'Y' | 'N';
  clientId?: string;
  mmUrl?: string;
  mentions: number[];
  reactions: Array<{ userNo: number; emoji: string }>;
}

export interface MsgReserve {
  rvNo: number;
  mrNo: number;
  userNo: number;
  rvContents: string;
  sendDate: string;
  rvStatus: 'W' | 'P' | 'F';
  rvError?: string;
}

export interface MsgAuditReq {
  rqNo: number;
  userNo: number;
  userNm: string;
  targetNo: number;
  targetNm: string;
  fromDate: string;
  toDate: string;
  rqKeyword?: string;
  rqReason: string;
  rqStatus: 'W' | 'A' | 'R';
  approverNo?: number;
  approverNm?: string;
  approveDate?: string;
  insertDate: string;
}

export interface EmlAccount {
  emiNo: number;
  userNo: number;
  emiImap: string;
  emiImapPort: string;
  emiSmtp: string;
  emiSmtpPort: string;
  emiUser: string;
  emiPw: string; // encrypted
  emiSign: string;
  emiError: 'Y' | 'N';
  entryDate: string;
  clearOnLogout?: boolean;
}

export interface EmlMessage {
  uid: number;
  userNo: number;
  folder: string; // INBOX, SENT, DRAFTS, SPAM, TRASH, or custom
  subject: string;
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  date: string;
  size: number;
  bodyHtml: string;
  seen: boolean;
  flagged: boolean;
  hasExternalImages?: boolean;
  attachments: FileItem[];
  inReplyTo?: string;
}

export interface AdrContact {
  acNo: number;
  userNo: number;
  userNm: string;
  deptNo: number;
  acShare: 'Y' | 'D' | 'N';
  acName: string;
  acCompany?: string;
  acDept?: string;
  acMobile?: string;
  acPhone?: string;
  acEmail?: string;
  acAddress?: string;
  acTags?: string;
  acMemo?: string;
  updateDate: string;
  deleteFlag: 'Y' | 'N';
}

export interface LoginSession {
  token: string;
  userNo: number;
  userId: string;
  createdAt: number;
  lastActive: number;
  pwDate: string;
  otpVerified: boolean;
  ip: string;
}

export interface DatabaseSchema {
  codes: ComCode[];
  config: Record<string, string>;
  depts: ComDept[];
  users: ComUser[];
  userDepts: ComUserDept[];
  userConfigs: Record<number, Record<string, string>>;
  userHist: ComUserHist[];
  alerts: ComAlert[];
  audits: ComAudit[];
  loginLogs: Array<{ lNo: number; userNo: number; userNm: string; lType: 'in' | 'out'; lDate: string }>;
  boardGroups: TblBoardGroup[];
  boards: TblBoard[];
  boardLikes: Array<{ brdNo: number; userNo: number }>;
  boardReads: Array<{ brdNo: number; userNo: number; readDate: string }>;
  boardReplies: TblBoardReply[];
  signDocTypes: SgnDocType[];
  signAutoLines: SgnAutoLine[];
  signDocs: SgnDoc[];
  signNumbers: Record<string, number>;
  signPaths: SgnPath[];
  signAbsences: SgnAbsence[];
  holidays: SchHoliday[];
  schedules: SchSchedule[];
  resources: RscResource[];
  reserves: RscReserve[];
  atdWorks: AtdWork[];
  atdLeaves: AtdLeave[];
  projects: PrjProject[];
  milestones: PrjMilestone[];
  tasks: PrjTask[];
  taskReplies: PrjTaskReply[];
  taskTimes: PrjTaskTime[];
  templates: PrjTemplate[];
  msgRooms: MsgRoom[];
  msgMembers: MsgMember[];
  msgMessages: MsgMessage[];
  msgBookmarks: Array<{ userNo: number; mmNo: number; insertDate: string }>;
  msgReserves: MsgReserve[];
  msgAuditReqs: MsgAuditReq[];
  mailAccounts: EmlAccount[];
  mailFolders: Record<number, string[]>;
  mailMessages: EmlMessage[];
  contacts: AdrContact[];
  siteImages: { logo?: string; favicon?: string; updatedAt?: string };
  ipFails: Record<string, { count: number; lastAt: number }>;
  counters: Record<string, number>;
}
