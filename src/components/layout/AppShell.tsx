import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  Building2,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Contact,
  Database,
  FileCheck,
  FileSpreadsheet,
  FolderKanban,
  Home,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Palette,
  Search,
  Settings,
  Shield,
  User,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import {
  hasPerm,
  isMenuOn,
  type BoardGroupItem,
  type NavBadges,
  type PublicUser,
  type RouteKey,
  type SiteConfig,
} from '../../types';
import { tr } from '../../i18n';
import { Avatar } from '../ui/Primitives';

interface NavGroup {
  key: string;
  label: string;
  menuFlag?: string;
  icon: React.ComponentType<{ className?: string }>;
  visible?: (u: PublicUser) => boolean;
  children?: Array<{
    route: RouteKey;
    label: string;
    badgeKey?: keyof NavBadges;
    visible?: (u: PublicUser) => boolean;
  }>;
  route?: RouteKey;
}

const NAV_GROUPS: NavGroup[] = [
  {
    key: 'board',
    label: '게시판',
    menuFlag: 'board',
    icon: LayoutDashboard,
    children: [
      { route: 'boardList', label: '전체 게시글' },
    ],
  },
  {
    key: 'sign',
    label: '전자결재',
    menuFlag: 'sign',
    icon: FileCheck,
    children: [
      { route: 'signDraftTypeSelect', label: '기안 작성' },
      { route: 'signApprovalList', label: '결재 문서함', badgeKey: 'sign' },
      { route: 'signDraftList', label: '기안 문서함' },
      { route: 'signReferenceList', label: '참조 · 공람함' },
      { route: 'signReceiveList', label: '수신 문서함' },
      { route: 'signDeptList', label: '부서 문서함' },
      { route: 'signAbsenceList', label: '부재 · 대결 설정' },
      { route: 'adminSignDocList', label: '전체 문서 관리', visible: (u) => u.userRole === 'A' },
    ],
  },
  { key: 'schedule', label: '일정관리', menuFlag: 'schedule', icon: Calendar, route: 'scheduleList' },
  { key: 'reserve', label: '자원 예약', menuFlag: 'reserve', icon: Building2, route: 'reserveList' },
  {
    key: 'attend',
    label: '근태·휴가',
    menuFlag: 'attend',
    icon: Clock,
    children: [
      { route: 'attendList', label: '내 근태 현황' },
      { route: 'leaveList', label: '연차 · 휴가 현황' },
      { route: 'attendTeamList', label: '부서 근태 현황', visible: (u) => u.userRole === 'M' || hasPerm(u, 'T') },
    ],
  },
  {
    key: 'project',
    label: '프로젝트',
    menuFlag: 'project',
    icon: FolderKanban,
    children: [
      { route: 'projectList', label: '프로젝트 목록' },
      { route: 'myTaskList', label: '내 업무' },
      { route: 'projectTemplateList', label: '템플릿' },
    ],
  },
  { key: 'messenger', label: '메신저', menuFlag: 'messenger', icon: MessageSquare, route: 'messenger' },
  { key: 'mail', label: '메일', menuFlag: 'mail', icon: Mail, route: 'receiveMailList' },
  { key: 'contact', label: '주소록', menuFlag: 'contact', icon: Contact, route: 'contactList' },
  {
    key: 'admin',
    label: '관리자',
    icon: Settings,
    visible: (u) => u.userRole === 'A' || Boolean(u.adminPerm),
    children: [
      { route: 'adminStatList', label: '운영 통계', visible: (u) => u.userRole === 'A' },
      { route: 'adminStatSignList', label: '결재 통계', visible: (u) => u.userRole === 'A' },
      { route: 'adminStatAttendList', label: '근태 통계', visible: (u) => hasPerm(u, 'T') },
      { route: 'adminStatReserveList', label: '자원 통계', visible: (u) => hasPerm(u, 'R') },
      { route: 'adminStatSecurityList', label: '보안 통계', visible: (u) => u.userRole === 'A' },
      { route: 'adminDeptTree', label: '부서 관리', visible: (u) => hasPerm(u, 'O') },
      { route: 'adminUser', label: '사용자 관리', visible: (u) => hasPerm(u, 'O') },
      { route: 'adminBoardGroupList', label: '게시판 관리', visible: (u) => hasPerm(u, 'B') },
      { route: 'adminSignDocTypeList', label: '결재 양식 관리', visible: (u) => hasPerm(u, 'S') },
      { route: 'adminLeaveList', label: '연차 · 근무시간', visible: (u) => hasPerm(u, 'T') },
      { route: 'adminResourceList', label: '자원 관리', visible: (u) => hasPerm(u, 'R') },
      { route: 'adminHolidayList', label: '공휴일 관리', visible: (u) => hasPerm(u, 'R') },
      { route: 'adminAuditList', label: '감사 로그', visible: (u) => u.userRole === 'A' },
      { route: 'adminMessenger', label: '메신저 관리', visible: (u) => u.userRole === 'A' },
      { route: 'adminSecurity', label: '보안 설정', visible: (u) => u.userRole === 'A' },
      { route: 'adminUi', label: '화면 설정', visible: (u) => u.userRole === 'A' },
      { route: 'adminDemo', label: '시연 데이터', visible: (u) => u.userRole === 'A' },
    ],
  },
];

export function AppShell({
  user,
  siteConfig,
  route,
  badges,
  lang,
  demoUsers,
  boardGroups,
  selectedBoardBgNo,
  onSelectBoardBg,
  onToggleLang,
  onNavigate,
  onSwitchDemo,
  onToggleFloatingChat,
  onLogout,
  children,
}: {
  user: PublicUser;
  siteConfig: SiteConfig;
  route: RouteKey;
  badges: NavBadges;
  lang: 'ko' | 'en';
  demoUsers: Array<{ userNo: number; userId: string; userNm: string; deptNm: string; posNm: string }>;
  boardGroups: BoardGroupItem[];
  selectedBoardBgNo: number;
  onSelectBoardBg: (bgNo: number) => void;
  onToggleLang: () => void;
  onNavigate: (r: RouteKey) => void;
  onSwitchDemo: (userId: string) => void;
  onToggleFloatingChat: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    board: false,
    sign: false,
    attend: false,
    project: false,
    admin: false,
  });
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const visibleGroups = NAV_GROUPS.filter((g) => {
    if (g.menuFlag && !isMenuOn(siteConfig, g.menuFlag)) return false;
    if (g.visible && !g.visible(user)) return false;
    return true;
  });

  const navigateAndClose = (r: RouteKey) => {
    onNavigate(r);
    setSidebarOpen(false);
  };

  // Build flat depth-annotated hierarchy for board groups
  const orderedBoardTree = React.useMemo(() => {
    const ids = new Set(boardGroups.map((g) => g.bgNo));
    const result: Array<BoardGroupItem & { depth: number }> = [];
    const visited = new Set<number>();
    const walk = (parentId: number | null, depth: number) => {
      for (const g of boardGroups) {
        const gParent = g.bgParent && ids.has(g.bgParent) ? g.bgParent : null;
        if (gParent === parentId && !visited.has(g.bgNo)) {
          visited.add(g.bgNo);
          result.push({ ...g, depth });
          walk(g.bgNo, Math.min(depth + 1, 4));
        }
      }
    };
    walk(null, 0);
    // Include any orphaned entries safely
    for (const g of boardGroups) {
      if (!visited.has(g.bgNo)) result.push({ ...g, depth: 0 });
    }
    return result;
  }, [boardGroups]);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--gw-page)] text-[var(--gw-text)]">
      {/* Top Bar — classic SB Admin 2 / Groupware 9 header */}
      <header
        className="h-[50px] sticky top-0 z-50 border-b flex items-center justify-between gap-2 px-3 sm:px-4 print:hidden"
        style={{ backgroundColor: 'var(--gw-nav)', borderColor: 'var(--gw-nav-line)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="lg:hidden p-1.5 rounded hover:bg-black/5 dark:hover:bg-white/10"
            aria-label="메뉴"
          >
            {sidebarOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => navigateAndClose('index')}
            className="flex items-center gap-2 text-[17px] tracking-tight truncate hover:opacity-85"
          >
            <span
              className="w-6 h-6 rounded-[4px] flex items-center justify-center text-white text-[11px] font-bold shrink-0"
              style={{ backgroundColor: 'var(--gw-primary)' }}
            >
              G9
            </span>
            <span className="truncate font-normal text-[var(--gw-muted)] underline underline-offset-4 decoration-[var(--gw-muted)]/60">
              {siteConfig['ui.name'] || 'Groupware 9'}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1 sm:gap-3 shrink-0 text-[13px]">
          {demoUsers.length > 0 && (
            <div className="relative hidden md:block">
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen((v) => !v);
                  setUserMenuOpen(false);
                }}
                className="inline-flex items-center gap-1.5 px-1.5 py-1 gw-text-primary hover:underline whitespace-nowrap"
                title="계정 변경"
              >
                <UserCog className="w-4 h-4" />
                <span>계정 변경</span>
              </button>
              {accountMenuOpen && (
                <div
                  onMouseLeave={() => setAccountMenuOpen(false)}
                  className="absolute right-0 mt-1 w-56 gw-surface border rounded-[4px] shadow-md py-1 z-50 max-h-80 overflow-y-auto"
                >
                  <div className="px-3 py-1.5 text-[11px] text-[var(--gw-muted)] border-b border-[var(--gw-line)]">
                    현재: {user.userNm} ({user.userId})
                  </div>
                  {demoUsers
                    .filter((d) => d.userId !== user.userId)
                    .map((d) => (
                      <button
                        key={d.userId}
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onSwitchDemo(d.userId);
                        }}
                        className="w-full text-left px-3 py-1.5 text-xs hover:bg-[var(--gw-soft)] flex items-center justify-between gap-2"
                      >
                        <span className="font-medium truncate">{d.userNm}</span>
                        <span className="text-[11px] text-[var(--gw-muted)] truncate">{d.deptNm}</span>
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => navigateAndClose('memberSearch')}
            className="inline-flex items-center gap-1.5 px-1.5 py-1 gw-text-primary hover:underline whitespace-nowrap"
            title="사용자조회"
          >
            <Users className="w-4 h-4" />
            <span className="hidden sm:inline">사용자조회</span>
          </button>

          {isMenuOn(siteConfig, 'messenger') && (
            <button
              type="button"
              onClick={onToggleFloatingChat}
              className="relative inline-flex items-center p-1.5 gw-text-primary hover:opacity-75"
              title="메신저"
            >
              <MessageSquare className="w-4 h-4" />
              {badges.messenger > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#d9534f] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {badges.messenger > 99 ? '99+' : badges.messenger}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => navigateAndClose('alertList')}
            className="relative inline-flex items-center gap-0.5 p-1.5 gw-text-primary hover:opacity-75"
            title="알림"
          >
            <Bell className="w-4 h-4 fill-current" />
            <ChevronDown className="w-3 h-3" />
            {badges.alert > 0 && (
              <span className="absolute -top-0.5 right-0 min-w-[15px] h-[15px] px-1 rounded-full bg-[#d9534f] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                {badges.alert > 99 ? '99+' : badges.alert}
              </span>
            )}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setUserMenuOpen((v) => !v);
                setAccountMenuOpen(false);
              }}
              className="inline-flex items-center gap-0.5 p-1.5 gw-text-primary hover:opacity-75"
              title={user.userNm}
            >
              <User className="w-4 h-4 fill-current" />
              <ChevronDown className="w-3 h-3" />
            </button>
            {userMenuOpen && (
              <div
                onMouseLeave={() => setUserMenuOpen(false)}
                className="absolute right-0 mt-1 w-48 gw-surface border rounded-[4px] shadow-md py-1 z-50 text-xs"
              >
                <div className="px-3 py-2 border-b border-[var(--gw-line)]">
                  <div className="font-semibold">{user.userNm} · {user.posNm}</div>
                  <div className="text-[11px] text-[var(--gw-muted)]">{user.deptNm}</div>
                </div>
                <button
                  type="button"
                  onClick={() => { setUserMenuOpen(false); navigateAndClose('myInfoForm'); }}
                  className="w-full text-left px-3 py-2 hover:bg-[var(--gw-soft)]"
                >
                  내 정보 및 설정
                </button>
                <button
                  type="button"
                  onClick={() => { setUserMenuOpen(false); onLogout(); }}
                  className="w-full flex items-center gap-2 text-left px-3 py-2 text-[#d9534f] hover:bg-red-50 dark:hover:bg-red-950/30 border-t border-[var(--gw-line)]"
                >
                  <LogOut className="w-3.5 h-3.5" /> 로그아웃
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Sidebar Overlay for Mobile */}
        {sidebarOpen && (
          <div className="fixed inset-0 bg-slate-900/40 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />
        )}

        {/* Sidebar — classic SB Admin 2 flat divided list */}
        <aside
          className={`fixed lg:sticky top-[50px] left-0 z-40 h-[calc(100vh-50px)] w-[220px] shrink-0 border-r overflow-y-auto transition-transform print:hidden ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
          style={{ backgroundColor: 'var(--gw-nav)', borderColor: 'var(--gw-nav-line)' }}
        >
          <nav className="text-[13px] divide-y divide-[var(--gw-nav-line)] border-b border-[var(--gw-nav-line)]">
            {visibleGroups.map((g) => {
              const Icon = g.icon;
              if (g.route) {
                const active = route === g.route;
                const badgeVal = g.route === 'messenger' ? badges.messenger : g.route === 'receiveMailList' ? badges.mail : 0;
                return (
                  <button
                    key={g.key}
                    type="button"
                    onClick={() => navigateAndClose(g.route!)}
                    className={`w-full flex items-center justify-between gap-2 px-4 py-2.5 transition-colors text-left ${
                      active
                        ? 'bg-[#eeeeee] dark:bg-slate-800 font-semibold gw-text-primary'
                        : 'gw-text-primary hover:bg-[#eeeeee]/80 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{tr(g.label, lang)}</span>
                    </span>
                    {badgeVal > 0 && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#d9534f] text-white tabular-nums">
                        {badgeVal}
                      </span>
                    )}
                  </button>
                );
              }
              const children = (g.children || []).filter((c) => !c.visible || c.visible(user));
              if (children.length === 0) return null;
              const isOpen = expanded[g.key] || children.some((c) => c.route === route);
              return (
                <div key={g.key}>
                  <button
                    type="button"
                    onClick={() => setExpanded((prev) => ({ ...prev, [g.key]: !prev[g.key] }))}
                    className="w-full flex items-center justify-between gap-2 px-4 py-2.5 gw-text-primary hover:bg-[#eeeeee]/80 dark:hover:bg-slate-800/70 transition-colors text-left"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{tr(g.label, lang)}</span>
                    </span>
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[var(--gw-muted)]" />
                    ) : (
                      <ChevronLeft className="w-3.5 h-3.5 shrink-0 text-[var(--gw-muted)]" />
                    )}
                  </button>
                  {isOpen && g.key === 'board' && (
                    <div className="bg-white/60 dark:bg-slate-900/30 border-t border-[var(--gw-nav-line)] divide-y divide-[var(--gw-nav-line)]/50">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectBoardBg(0);
                          navigateAndClose('boardList');
                        }}
                        className={`w-full flex items-center justify-between pl-9 pr-4 py-2 text-[12.5px] transition-colors text-left ${
                          route === 'boardList' && selectedBoardBgNo === 0
                            ? 'bg-[#eeeeee] dark:bg-slate-800 font-semibold gw-text-primary'
                            : 'gw-text-primary hover:bg-[#eeeeee]/70 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <span className="truncate">{tr('전체 게시글', lang)}</span>
                      </button>
                      {orderedBoardTree.map((bg) => {
                        const active = route === 'boardList' && selectedBoardBgNo === bg.bgNo;
                        return (
                          <button
                            key={bg.bgNo}
                            type="button"
                            onClick={() => {
                              onSelectBoardBg(bg.bgNo);
                              navigateAndClose('boardList');
                            }}
                            style={{ paddingLeft: `${36 + bg.depth * 14}px` }}
                            className={`w-full flex items-center gap-1.5 pr-4 py-2 text-[12.5px] transition-colors text-left ${
                              active
                                ? 'bg-[#eeeeee] dark:bg-slate-800 font-semibold gw-text-primary'
                                : 'gw-text-primary hover:bg-[#eeeeee]/70 dark:hover:bg-slate-800/60'
                            }`}
                          >
                            {bg.depth > 0 && <span className="opacity-50 text-[11px] shrink-0">└</span>}
                            <span className="truncate">{bg.bgName}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {isOpen && g.key !== 'board' && (
                    <div className="bg-white/60 dark:bg-slate-900/30 border-t border-[var(--gw-nav-line)] divide-y divide-[var(--gw-nav-line)]/50">
                      {children.map((c) => {
                        const active = route === c.route;
                        const bVal = c.badgeKey ? badges[c.badgeKey] : 0;
                        return (
                          <button
                            key={c.route}
                            type="button"
                            onClick={() => navigateAndClose(c.route)}
                            className={`w-full flex items-center justify-between pl-9 pr-4 py-2 text-[12.5px] transition-colors text-left ${
                              active
                                ? 'bg-[#eeeeee] dark:bg-slate-800 font-semibold gw-text-primary'
                                : 'gw-text-primary hover:bg-[#eeeeee]/70 dark:hover:bg-slate-800/60'
                            }`}
                          >
                            <span className="truncate">{tr(c.label, lang)}</span>
                            {bVal > 0 && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#d9534f] text-white tabular-nums">
                                {bVal}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          <div className="sr-only">
            <Home /><Search /><Shield /><BarChart3 /><FileSpreadsheet /><Database /><Palette />
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 bg-[var(--gw-page)]">
          {children}
        </main>
      </div>
    </div>
  );
}
