/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { api, openMessengerSocket, setAuthToken, setUnauthorizedHandler } from './api';
import type { BoardGroupItem, DeptItem, NavBadges, PublicUser, RouteKey, SiteConfig } from './types';
import { FeedbackProvider, useFeedback } from './components/ui/FeedbackContext';
import { LayerModal } from './components/ui/Primitives';
import { LoginView, PasswordChangeView } from './components/auth/LoginView';
import { AlertListView, MemberSearchView, MyInfoView } from './components/auth/UserViews';
import { DashboardView } from './components/dashboard/DashboardView';
import { BoardView } from './components/board/BoardView';
import { ContactView } from './components/contact/ContactView';
import { MailView } from './components/mail/MailView';
import { SignView } from './components/sign/SignView';
import { ScheduleView } from './components/schedule/ScheduleView';
import { ReserveView } from './components/schedule/ReserveView';
import { AttendView } from './components/attend/AttendView';
import { ProjectView } from './components/project/ProjectView';
import { MessengerView } from './components/messenger/MessengerView';
import { AdminStatsView } from './components/admin/AdminStatsView';
import { AdminBoardGroupView, AdminDeptView, AdminUserView } from './components/admin/AdminOrgViews';
import {
  AdminAuditView,
  AdminDemoView,
  AdminHolidayView,
  AdminLeaveView,
  AdminMessengerView,
  AdminResourceView,
  AdminSecurityView,
  AdminSignDocTypeView,
  AdminUiView,
} from './components/admin/AdminConfigViews';
import { AppShell } from './components/layout/AppShell';

const DEFAULT_SITE: SiteConfig = {
  'ui.name': 'Groupware9-G',
  'ui.login': '사내 통합 협업 포털에 오신 것을 환영합니다.',
  'ui.color': '#2563eb',
  'ui.menuTheme': 'light',
  'ui.font': 'M',
  'ui.list': 'M',
  'ui.menu': '',
  'ui.home': '',
  'login.otp': 'N',
};

const VALID_ROUTES = new Set<RouteKey>([
  'index', 'memberSearch', 'myInfoForm', 'alertList',
  'boardList', 'boardTempList', 'boardReserveList', 'userPostList',
  'signDraftTypeSelect', 'signDraftList', 'signApprovalList', 'signReferenceList',
  'signReceiveList', 'signDeptList', 'signAbsenceList', 'adminSignDocList',
  'scheduleList', 'reserveList', 'attendList', 'leaveList', 'attendTeamList',
  'projectList', 'myTaskList', 'projectTemplateList',
  'messenger', 'receiveMailList', 'contactList',
  'adminStatList', 'adminStatSignList', 'adminStatAttendList', 'adminStatReserveList', 'adminStatSecurityList',
  'adminBoardGroupList', 'adminDeptTree', 'adminUser', 'adminSignDocTypeList',
  'adminLeaveList', 'adminResourceList', 'adminHolidayList', 'adminAuditList',
  'adminMessenger', 'adminSecurity', 'adminUi', 'adminDemo',
]);

function readInitialRoute(): RouteKey {
  const raw = window.location.hash.replace(/^#/, '') as RouteKey;
  if (raw && VALID_ROUTES.has(raw) && raw !== 'boardTempList' && raw !== 'boardReserveList') {
    return raw;
  }
  return 'index';
}

function GroupwareApp() {
  const { notify } = useFeedback();
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE);
  const [hasLogo, setHasLogo] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [userConfig, setUserConfig] = useState<Record<string, string>>({});
  const [needPasswordChange, setNeedPasswordChange] = useState(false);
  const [badges, setBadges] = useState<NavBadges>({ sign: 0, messenger: 0, mail: 0, alert: 0 });
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [depts, setDepts] = useState<DeptItem[]>([]);
  const [boardGroups, setBoardGroups] = useState<BoardGroupItem[]>([]);
  const [demoUsers, setDemoUsers] = useState<Array<{ userNo: number; userId: string; userNm: string; deptNm: string; posNm: string }>>([]);
  const [lang, setLang] = useState<'ko' | 'en'>('ko');
  const [route, setRoute] = useState<RouteKey>(readInitialRoute);

  // Deep-link states
  const [boardBgNo, setBoardBgNo] = useState(0);
  const [boardMode, setBoardMode] = useState<'normal' | 'user'>('normal');
  const [boardFilterUserNo, setBoardFilterUserNo] = useState<number | undefined>(undefined);
  const [openBoardNo, setOpenBoardNo] = useState<number | null>(null);
  const [openSignNo, setOpenSignNo] = useState<number | null>(null);
  const [signPreferredKind, setSignPreferredKind] = useState<string | undefined>(undefined);
  const [openSchNo, setOpenSchNo] = useState<number | null>(null);
  const [openPrNo, setOpenPrNo] = useState<number | null>(null);
  const [openPtNo, setOpenPtNo] = useState<number | null>(null);
  const [composeMailTo, setComposeMailTo] = useState<string | undefined>(undefined);
  const [myInfoTab, setMyInfoTab] = useState<string>('info');

  // Real-time Messenger & Floating Chat
  const [lastWsEvent, setLastWsEvent] = useState<Record<string, unknown> | null>(null);
  const [floatingChatOpen, setFloatingChatOpen] = useState(false);
  const [openRoomId, setOpenRoomId] = useState<number | null>(null);
  const [shareModal, setShareModal] = useState<{ title: string; url: string } | null>(null);
  const [shareRooms, setShareRooms] = useState<Array<{ mrNo: number; displayTitle: string }>>([]);

  // Apply siteConfig theme & CSS variables immediately
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', siteConfig['ui.menuTheme'] === 'dark');
    if (siteConfig['ui.color']) root.style.setProperty('--gw-primary', siteConfig['ui.color']);
    const fontMap: Record<string, string> = { S: '12.5px', M: '13.5px', L: '15px' };
    root.style.setProperty('--gw-font-size', fontMap[siteConfig['ui.font']] || '13.5px');
    const listMap: Record<string, string> = { S: '32px', M: '38px', L: '46px' };
    root.style.setProperty('--gw-list-height', listMap[siteConfig['ui.list']] || '38px');
    document.title = siteConfig['ui.name'] || 'Groupware9-G';
  }, [siteConfig]);

  // Initial public config fetch & session restoration from HttpOnly cookie
  useEffect(() => {
    api<{ config: SiteConfig; hasLogo?: boolean }>('/api/site/config', { skipAuthRedirect: true })
      .then((res) => {
        if (res.config) setSiteConfig((prev) => ({ ...prev, ...res.config }));
        if (res.hasLogo) setHasLogo(true);
      })
      .catch(() => {});
    api<{ users: typeof demoUsers }>('/api/auth/demo-users', { skipAuthRedirect: true })
      .then((res) => setDemoUsers(res.users || []))
      .catch(() => {});
    api<{
      user: PublicUser;
      userConfig: Record<string, string>;
      needPasswordChange: boolean;
      badges: NavBadges;
    }>('/api/auth/me', { skipAuthRedirect: true })
      .then((res) => {
        if (res.user) {
          setUser(res.user);
          setUserConfig(res.userConfig || {});
          setNeedPasswordChange(Boolean(res.needPasswordChange));
          if (res.badges) setBadges(res.badges);
        }
      })
      .catch(() => {
        // Not logged in
      })
      .finally(() => {
        setAuthChecked(true);
      });
    setUnauthorizedHandler(() => {
      setAuthToken('');
      setUser(null);
      setNeedPasswordChange(false);
      setFloatingChatOpen(false);
    });
  }, []);

  // Sync active route with URL hash so F5 stays on the current page
  useEffect(() => {
    if (!user) return;
    const nextUrl = route === 'index'
      ? `${window.location.pathname}${window.location.search}`
      : `${window.location.pathname}${window.location.search}#${route}`;
    window.history.replaceState(null, '', nextUrl);
  }, [route, user]);

  const refreshBoardGroups = useCallback(async () => {
    try {
      const bRes = await api<{ groups: BoardGroupItem[] }>('/api/board/groups');
      setBoardGroups(bRes.groups || []);
    } catch {
      // ignore
    }
  }, []);

  const refreshDirectory = useCallback(async () => {
    try {
      const [uRes, dRes] = await Promise.all([
        api<{ users: PublicUser[] }>('/api/members/search?q='),
        api<{ depts: DeptItem[] }>('/api/depts/tree'),
      ]);
      setUsers(uRes.users || []);
      setDepts(dRes.depts || []);
    } catch {
      // ignore
    }
    refreshBoardGroups();
  }, [refreshBoardGroups]);

  const refreshBadges = useCallback(async () => {
    try {
      const res = await api<{ badges: NavBadges }>('/api/auth/me');
      if (res.badges) setBadges(res.badges);
    } catch {
      // ignore
    }
  }, []);

  // Open WebSocket & hydrate directory whenever logged in
  useEffect(() => {
    if (!user || needPasswordChange) return;
    refreshDirectory();
    refreshBadges();
    const closeWs = openMessengerSocket((payload) => {
      setLastWsEvent(payload);
      if (payload.push === 'message' || payload.push === 'alert') {
        refreshBadges();
      }
    });
    return () => {
      closeWs();
    };
  }, [user?.userNo, needPasswordChange, refreshDirectory, refreshBadges]);

  const handleLoginSuccess = (payload: {
    token: string;
    user: PublicUser;
    userConfig: Record<string, string>;
    needPasswordChange: boolean;
  }) => {
    setAuthToken(payload.token);
    setUser(payload.user);
    setUserConfig(payload.userConfig || {});
    setNeedPasswordChange(payload.needPasswordChange);
    setRoute('index');
  };

  const handleLogout = async () => {
    try {
      await api('/api/auth/logout', { method: 'POST', skipAuthRedirect: true });
    } catch {
      // ignore
    }
    setAuthToken('');
    setUser(null);
    setNeedPasswordChange(false);
    setFloatingChatOpen(false);
    setRoute('index');
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  };

  const handleSwitchDemo = async (userId: string) => {
    try {
      const res = await api<{ token: string; user: PublicUser; userConfig: Record<string, string>; needPasswordChange: boolean }>(
        '/api/auth/demo-switch',
        { body: { userId } }
      );
      handleLoginSuccess(res);
      notify(`${res.user.userNm}(${res.user.userId}) 계정으로 전환했습니다.`, 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : '계정 전환 실패', 'error');
    }
  };

  const openDeepLink = (url: string) => {
    if (!url) return;
    const [kind, idStr] = url.split(':');
    const id = Number(idStr || 0);
    if (kind === 'boardRead' && id) {
      setBoardMode('normal');
      setOpenBoardNo(id);
      setRoute('boardList');
    } else if (kind === 'signDocRead' && id) {
      setOpenSignNo(id);
      setRoute('signApprovalList');
    } else if (kind === 'scheduleRead' && id) {
      setOpenSchNo(id);
      setRoute('scheduleList');
    } else if (kind === 'projectRead' && id) {
      setOpenPrNo(id);
      setRoute('projectList');
    } else if (kind === 'taskRead' && id) {
      setOpenPtNo(id);
      setRoute('projectList');
    } else if (kind === 'receiveMailList') {
      setRoute('receiveMailList');
    } else if (kind === 'attendList') {
      setRoute('attendList');
    } else if (kind === 'leaveList') {
      setRoute('leaveList');
    }
  };

  const navigate = (r: RouteKey, payload?: Record<string, unknown>) => {
    if (r === 'boardTempList' || r === 'boardReserveList') {
      setBoardMode('normal');
      setRoute('boardList');
      return;
    }
    if (r === 'boardList') setBoardMode('normal');
    if (r === 'signDraftTypeSelect' && typeof payload?.preferredKind === 'string') {
      setSignPreferredKind(payload.preferredKind);
    } else {
      setSignPreferredKind(undefined);
    }
    setRoute(r);
  };

  const startDirectChat = async (targetUserNo: number) => {
    try {
      const res = await api<{ room: { mrNo: number } }>('/api/messenger/rooms', { body: { memberNos: [targetUserNo] } });
      setOpenRoomId(res.room.mrNo);
      setFloatingChatOpen(true);
    } catch (e) {
      notify(e instanceof Error ? e.message : '대화방 생성 실패', 'error');
    }
  };

  const openProjectChat = async (prNo: number) => {
    try {
      const res = await api<{ room: { mrNo: number } }>('/api/messenger/source-room', { body: { srcType: 'P', srcNo: prNo } });
      setOpenRoomId(res.room.mrNo);
      setFloatingChatOpen(true);
    } catch (e) {
      notify(e instanceof Error ? e.message : '대화방 열기 실패', 'error');
    }
  };

  const openShareModal = async (title: string, url: string) => {
    setShareModal({ title, url });
    try {
      const res = await api<{ rooms: Array<{ mrNo: number; displayTitle: string }> }>('/api/messenger/rooms');
      setShareRooms(res.rooms);
    } catch {
      setShareRooms([]);
    }
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--gw-page)] text-[var(--gw-muted)] text-xs">
        불러오는 중...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        siteConfig={siteConfig}
        hasLogo={hasLogo}
        onLoginSuccess={handleLoginSuccess}
      />
    );
  }

  if (needPasswordChange) {
    return (
      <PasswordChangeView
        user={user}
        onDone={(updated) => {
          setUser(updated);
          setNeedPasswordChange(false);
        }}
        onLogout={handleLogout}
      />
    );
  }

  const renderView = () => {
    switch (route) {
      case 'index':
        return (
          <DashboardView
            siteConfig={siteConfig}
            onNavigate={navigate}
            onOpenBoard={(brdNo) => { setBoardMode('normal'); setOpenBoardNo(brdNo); setRoute('boardList'); }}
            onOpenSign={(docNo) => { setOpenSignNo(docNo); setRoute('signApprovalList'); }}
            onOpenProject={(prNo) => { setOpenPrNo(prNo); setRoute('projectList'); }}
            onOpenSchedule={(ssNo) => { setOpenSchNo(ssNo); setRoute('scheduleList'); }}
          />
        );
      case 'memberSearch':
        return (
          <MemberSearchView
            onStartChat={startDirectChat}
            onComposeMail={(email) => { setComposeMailTo(email); setRoute('receiveMailList'); }}
          />
        );
      case 'myInfoForm':
        return (
          <MyInfoView
            user={user}
            userConfig={userConfig}
            initialTab={myInfoTab}
            onUserUpdate={setUser}
            onConfigUpdate={setUserConfig}
          />
        );
      case 'alertList':
        return <AlertListView onOpenUrl={openDeepLink} onRefreshBadges={refreshBadges} />;
      case 'boardList':
      case 'boardTempList':
      case 'boardReserveList':
      case 'userPostList':
        return (
          <BoardView
            user={user}
            selectedBgNo={boardBgNo}
            mode={boardMode}
            filterUserNo={boardFilterUserNo}
            openPostNo={openBoardNo}
            onSelectBg={setBoardBgNo}
            onModeChange={(m, uNo) => {
              setBoardMode(m === 'user' ? 'user' : 'normal');
              setBoardFilterUserNo(uNo);
            }}
            onOpenPostChange={setOpenBoardNo}
            onShare={openShareModal}
          />
        );
      case 'contactList':
        return (
          <ContactView
            currentUser={user}
            onComposeMail={(toEmail) => { setComposeMailTo(toEmail); setRoute('receiveMailList'); }}
          />
        );
      case 'receiveMailList':
        return (
          <MailView
            currentUser={user}
            depts={depts}
            initialComposeTo={composeMailTo}
            onClearComposeTo={() => setComposeMailTo(undefined)}
            onNavigateSettings={() => { setMyInfoTab('mail'); setRoute('myInfoForm'); }}
            onRefreshBadges={refreshBadges}
          />
        );
      case 'signDraftTypeSelect':
      case 'signDraftList':
      case 'signApprovalList':
      case 'signReferenceList':
      case 'signReceiveList':
      case 'signDeptList':
      case 'signAbsenceList':
      case 'adminSignDocList':
        return (
          <SignView
            mode={route}
            currentUser={user}
            users={users}
            depts={depts}
            openDocNo={openSignNo}
            preferredKind={signPreferredKind}
            onClearOpen={() => setOpenSignNo(null)}
            onNavigate={navigate}
            onRefreshBadges={refreshBadges}
            onShareMessenger={openShareModal}
          />
        );
      case 'scheduleList':
        return (
          <ScheduleView
            currentUser={user}
            users={users}
            depts={depts}
            openSsNo={openSchNo}
            onClearOpen={() => setOpenSchNo(null)}
          />
        );
      case 'reserveList':
        return <ReserveView currentUser={user} />;
      case 'attendList':
      case 'leaveList':
      case 'attendTeamList':
        return <AttendView mode={route} currentUser={user} depts={depts} onNavigate={navigate} />;
      case 'projectList':
      case 'myTaskList':
      case 'projectTemplateList':
        return (
          <ProjectView
            mode={route}
            currentUser={user}
            users={users}
            depts={depts}
            openPrNo={openPrNo}
            openPtNo={openPtNo}
            onClearOpen={() => { setOpenPrNo(null); setOpenPtNo(null); }}
            onOpenProjectChat={openProjectChat}
            onShareMessenger={openShareModal}
          />
        );
      case 'messenger':
        return (
          <MessengerView
            mode="full"
            currentUser={user}
            users={users}
            depts={depts}
            lastWsEvent={lastWsEvent}
            initialRoomId={openRoomId}
            onClearInitialRoom={() => setOpenRoomId(null)}
            onOpenShareLink={openDeepLink}
            onRefreshBadges={refreshBadges}
          />
        );
      case 'adminStatList':
      case 'adminStatSignList':
      case 'adminStatAttendList':
      case 'adminStatReserveList':
      case 'adminStatSecurityList':
        return <AdminStatsView mode={route} />;
      case 'adminDeptTree':
        return <AdminDeptView users={users} onChanged={refreshDirectory} />;
      case 'adminUser':
        return <AdminUserView depts={depts} currentUser={user} onChanged={refreshDirectory} />;
      case 'adminBoardGroupList':
        return <AdminBoardGroupView onChanged={refreshBoardGroups} />;
      case 'adminSignDocTypeList':
        return <AdminSignDocTypeView />;
      case 'adminLeaveList':
        return <AdminLeaveView depts={depts} />;
      case 'adminResourceList':
        return <AdminResourceView />;
      case 'adminHolidayList':
        return <AdminHolidayView />;
      case 'adminAuditList':
        return <AdminAuditView />;
      case 'adminMessenger':
        return <AdminMessengerView users={users} />;
      case 'adminSecurity':
        return <AdminSecurityView siteConfig={siteConfig} onConfigUpdated={setSiteConfig} />;
      case 'adminUi':
        return <AdminUiView siteConfig={siteConfig} onConfigUpdated={setSiteConfig} />;
      case 'adminDemo':
        return <AdminDemoView onChanged={refreshDirectory} />;
      default:
        return <DashboardView siteConfig={siteConfig} onNavigate={navigate} onOpenBoard={() => {}} onOpenSign={() => {}} onOpenProject={() => {}} />;
    }
  };

  return (
    <AppShell
      user={user}
      siteConfig={siteConfig}
      route={route}
      badges={badges}
      lang={lang}
      demoUsers={demoUsers}
      boardGroups={boardGroups}
      selectedBoardBgNo={boardBgNo}
      onSelectBoardBg={(bgNo) => {
        setBoardBgNo(bgNo);
        setBoardMode('normal');
      }}
      onToggleLang={() => setLang((l) => (l === 'ko' ? 'en' : 'ko'))}
      onNavigate={navigate}
      onSwitchDemo={handleSwitchDemo}
      onToggleFloatingChat={() => setFloatingChatOpen((v) => !v)}
      onLogout={handleLogout}
    >
      {renderView()}

      {floatingChatOpen && route !== 'messenger' && (
        <MessengerView
          mode="floating"
          currentUser={user}
          users={users}
          depts={depts}
          lastWsEvent={lastWsEvent}
          initialRoomId={openRoomId}
          onClearInitialRoom={() => setOpenRoomId(null)}
          onCloseFloating={() => setFloatingChatOpen(false)}
          onOpenShareLink={(url) => { setFloatingChatOpen(false); openDeepLink(url); }}
          onRefreshBadges={refreshBadges}
        />
      )}

      {shareModal && (
        <LayerModal title="메신저로 공유" onClose={() => setShareModal(null)} maxWidth={420}>
          <div className="space-y-3 text-sm">
            <div className="p-2.5 rounded-lg gw-soft text-xs font-medium">{shareModal.title}</div>
            <div className="max-h-64 overflow-y-auto divide-y border rounded-lg">
              {shareRooms.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--gw-muted)]">참여 중인 대화방이 없습니다.</div>
              ) : (
                shareRooms.map((r) => (
                  <button
                    key={r.mrNo}
                    type="button"
                    onClick={async () => {
                      await api(`/api/messenger/rooms/${r.mrNo}/messages`, {
                        body: { mmType: 'C', mmContents: shareModal.title, mmUrl: shareModal.url },
                      });
                      notify(`'${r.displayTitle}'에 공유했습니다.`, 'success');
                      setShareModal(null);
                    }}
                    className="w-full text-left px-3 py-2.5 hover:bg-[var(--gw-soft)] text-sm"
                  >
                    {r.displayTitle}
                  </button>
                ))
              )}
            </div>
          </div>
        </LayerModal>
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <FeedbackProvider>
      <GroupwareApp />
    </FeedbackProvider>
  );
}
