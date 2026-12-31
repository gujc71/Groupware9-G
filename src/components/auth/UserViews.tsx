import React, { useEffect, useState } from 'react';
import { Bell, Check, Mail, MessageSquare, Search, User as UserIcon } from 'lucide-react';
import { api } from '../../api';
import type { PublicUser } from '../../types';
import { useFeedback } from '../ui/FeedbackContext';
import { Avatar, EmptyState, SectionCard } from '../ui/Primitives';

export function MyInfoView({
  user,
  userConfig,
  initialTab = 'info',
  onUserUpdate,
  onConfigUpdate,
}: {
  user: PublicUser;
  userConfig: Record<string, string>;
  initialTab?: string;
  onUserUpdate: (u: PublicUser) => void;
  onConfigUpdate: (cfg: Record<string, string>) => void;
}) {
  const { notify } = useFeedback();
  const [tab, setTab] = useState(initialTab);
  const [form, setForm] = useState({
    userNm: user.userNm,
    phone: user.phone || '',
    telNo: user.telNo || '',
    workEmail: user.workEmail || '',
    photo: user.photo || '',
  });
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPw: '' });
  const [cfg, setCfg] = useState<Record<string, string>>(userConfig);
  const [mailAcc, setMailAcc] = useState({
    emiImap: 'imap.gmail.com',
    emiImapPort: '993',
    emiSmtp: 'smtp.gmail.com',
    emiSmtpPort: '465',
    emiUser: '',
    emiPw: '',
    emiSign: '',
    clearOnLogout: false,
  });

  useEffect(() => {
    api<{ account: Record<string, unknown> | null }>('/api/mail/account')
      .then((res) => {
        if (res.account) {
          setMailAcc((prev) => ({
            ...prev,
            emiImap: String(res.account!.emiImap || ''),
            emiImapPort: String(res.account!.emiImapPort || '993'),
            emiSmtp: String(res.account!.emiSmtp || ''),
            emiSmtpPort: String(res.account!.emiSmtpPort || '465'),
            emiUser: String(res.account!.emiUser || ''),
            emiSign: String(res.account!.emiSign || ''),
            clearOnLogout: Boolean(res.account!.clearOnLogout),
          }));
        }
      })
      .catch(() => {});
  }, []);

  const saveInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api<{ user: PublicUser }>('/api/my/info', { body: form });
      onUserUpdate(res.user);
      notify('내 정보가 저장되었습니다.', 'success');
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwForm.newPassword !== pwForm.confirmPw) {
      notify('새 비밀번호 확인이 일치하지 않습니다.', 'error');
      return;
    }
    try {
      const res = await api<{ user: PublicUser }>('/api/auth/password', {
        body: { currentPassword: pwForm.currentPassword, newPassword: pwForm.newPassword },
      });
      onUserUpdate(res.user);
      setPwForm({ currentPassword: '', newPassword: '', confirmPw: '' });
      notify('비밀번호가 변경되었습니다. 다른 기기의 로그인이 해제되었습니다.', 'success');
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const saveConfig = async (patch: Record<string, string>) => {
    const next = { ...cfg, ...patch };
    setCfg(next);
    try {
      const res = await api<{ userConfig: Record<string, string> }>('/api/my/config', { body: { config: next } });
      onConfigUpdate(res.userConfig);
      notify('개인 설정이 저장되었습니다.', 'success');
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const saveMailAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/mail/account', { body: mailAcc });
      setMailAcc((p) => ({ ...p, emiPw: '' }));
      notify('메일 계정 설정이 암호화되어 저장되었습니다.', 'success');
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const applyMailPreset = (preset: string) => {
    if (preset === 'gmail') setMailAcc((p) => ({ ...p, emiImap: 'imap.gmail.com', emiImapPort: '993', emiSmtp: 'smtp.gmail.com', emiSmtpPort: '465' }));
    if (preset === 'naverworks') setMailAcc((p) => ({ ...p, emiImap: 'imap.worksmobile.com', emiImapPort: '993', emiSmtp: 'smtp.worksmobile.com', emiSmtpPort: '465' }));
    if (preset === 'naver') setMailAcc((p) => ({ ...p, emiImap: 'imap.naver.com', emiImapPort: '993', emiSmtp: 'smtp.naver.com', emiSmtpPort: '465' }));
  };

  const tabs = [
    ['info', '기본 정보'],
    ['security', '보안'],
    ['alert', '알림'],
    ['view', '화면·일정'],
    ['mail', '메일 계정'],
  ];

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex flex-wrap gap-1 border-b border-[var(--gw-line)]">
        {tabs.map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tab === k ? 'border-[var(--gw-primary)] gw-text-primary' : 'border-transparent text-[var(--gw-muted)] hover:text-[var(--gw-text)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'info' && (
        <SectionCard title="기본 정보">
          <form onSubmit={saveInfo} className="space-y-4 max-w-xl">
            <div className="flex items-center gap-4">
              <Avatar name={form.userNm} photo={form.photo} size={56} />
              <div className="text-xs text-[var(--gw-muted)]">
                <p className="font-medium text-sm text-[var(--gw-text)]">{user.userId}</p>
                <p>{user.deptNm} · {user.posNm}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">이름</label>
                <input value={form.userNm} onChange={(e) => setForm({ ...form, userNm: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">개인 연락처 (비공개)</label>
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">업무 전화 (공개)</label>
                <input value={form.telNo} onChange={(e) => setForm({ ...form, telNo: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">업무 메일 (공개)</label>
                <input value={form.workEmail} onChange={(e) => setForm({ ...form, workEmail: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface" />
              </div>
            </div>
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-[4px] gw-btn-primary">저장</button>
          </form>
        </SectionCard>
      )}

      {tab === 'security' && (
        <SectionCard title="비밀번호 변경">
          <form onSubmit={savePassword} className="space-y-3 max-w-md">
            <div>
              <label className="block text-xs font-medium mb-1">현재 비밀번호</label>
              <input type="password" value={pwForm.currentPassword} onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">새 비밀번호 (영문+숫자 8자 이상)</label>
              <input type="password" value={pwForm.newPassword} onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">새 비밀번호 확인</label>
              <input type="password" value={pwForm.confirmPw} onChange={(e) => setPwForm({ ...pwForm, confirmPw: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface" />
            </div>
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-[4px] gw-btn-primary">비밀번호 변경</button>
          </form>
        </SectionCard>
      )}

      {tab === 'alert' && (
        <SectionCard title="알림 설정">
          <div className="space-y-4 max-w-xl text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[
                ['sign', '전자결재'], ['board', '게시판'], ['mail', '메일'],
                ['schedule', '일정'], ['project', '프로젝트'], ['attend', '근태'], ['messenger', '메신저'],
              ].map(([key, label]) => {
                const muted = (cfg.mute || '').split(',').filter(Boolean);
                const enabled = !muted.includes(key);
                return (
                  <label key={key} className="flex items-center gap-2 p-2.5 border rounded-[4px] cursor-pointer gw-soft">
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={() => {
                        const next = enabled ? [...muted, key] : muted.filter((x) => x !== key);
                        setCfg({ ...cfg, mute: next.join(',') });
                      }}
                    />
                    <span>{label}</span>
                  </label>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={cfg.preview !== 'N'} onChange={(e) => setCfg({ ...cfg, preview: e.target.checked ? 'Y' : 'N' })} />
                <span>알림 내용 표시</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={cfg.sound === 'Y'} onChange={(e) => setCfg({ ...cfg, sound: e.target.checked ? 'Y' : 'N' })} />
                <span>알림 소리</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={cfg.offwork !== 'N'} onChange={(e) => setCfg({ ...cfg, offwork: e.target.checked ? 'Y' : 'N' })} />
                <span>근무 시간 외 알림</span>
              </label>
            </div>
            <button type="button" onClick={() => saveConfig(cfg)} className="px-4 py-2 text-sm font-medium rounded-[4px] gw-btn-primary">저장</button>
          </div>
        </SectionCard>
      )}

      {tab === 'view' && (
        <SectionCard title="화면·일정 기본 설정">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
            <div>
              <label className="block text-xs font-medium mb-1">첫 화면</label>
              <select value={cfg.home || ''} onChange={(e) => setCfg({ ...cfg, home: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface">
                <option value="">대시보드</option>
                <option value="signApprovalList">결재 할 문서</option>
                <option value="receiveMailList">메일함</option>
                <option value="scheduleList">일정관리</option>
                <option value="boardList">게시판</option>
                <option value="myTaskList">내 업무</option>
                <option value="attendList">내 근태</option>
                <option value="messenger">메신저</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">목록 줄 수</label>
              <select value={cfg.rows || '10'} onChange={(e) => setCfg({ ...cfg, rows: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface">
                {['10', '20', '30', '50'].map((n) => (
                  <option key={n} value={n}>{n}줄</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">언어</label>
              <select value={cfg.lang || 'ko'} onChange={(e) => setCfg({ ...cfg, lang: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface">
                <option value="ko">한국어</option>
                <option value="en">English</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">일정 기본 보기</label>
              <select value={cfg.view || 'month'} onChange={(e) => setCfg({ ...cfg, view: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface">
                <option value="month">월간</option>
                <option value="week">주간</option>
                <option value="day">일간</option>
              </select>
            </div>
          </div>
          <button type="button" onClick={() => saveConfig(cfg)} className="mt-4 px-4 py-2 text-sm font-medium rounded-[4px] gw-btn-primary">저장</button>
        </SectionCard>
      )}

      {tab === 'mail' && (
        <SectionCard title="메일 계정 연결 (IMAP / SMTP)">
          <form onSubmit={saveMailAccount} className="space-y-3 max-w-xl">
            <div className="flex flex-wrap gap-2">
              {[['gmail', 'Gmail / Google Workspace'], ['naverworks', '네이버웍스'], ['naver', '네이버']].map(([k, label]) => (
                <button key={k} type="button" onClick={() => applyMailPreset(k)} className="px-3 py-1 text-xs border rounded-[4px] gw-soft hover:opacity-90">
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-xs font-medium mb-1">IMAP 서버</label>
                <input value={mailAcc.emiImap} onChange={(e) => setMailAcc({ ...mailAcc, emiImap: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">포트</label>
                <select value={mailAcc.emiImapPort} onChange={(e) => setMailAcc({ ...mailAcc, emiImapPort: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface">
                  <option value="993">993 (SSL)</option>
                  <option value="143">143 (STARTTLS)</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium mb-1">SMTP 서버</label>
                <input value={mailAcc.emiSmtp} onChange={(e) => setMailAcc({ ...mailAcc, emiSmtp: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">포트</label>
                <select value={mailAcc.emiSmtpPort} onChange={(e) => setMailAcc({ ...mailAcc, emiSmtpPort: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface">
                  <option value="465">465 (SSL)</option>
                  <option value="587">587 (STARTTLS)</option>
                  <option value="25">25 (STARTTLS)</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">메일 계정 (이메일)</label>
                <input value={mailAcc.emiUser} onChange={(e) => setMailAcc({ ...mailAcc, emiUser: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">비밀번호 (변경 시 입력, 암호화 저장)</label>
                <input type="password" value={mailAcc.emiPw} onChange={(e) => setMailAcc({ ...mailAcc, emiPw: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">메일 서명</label>
              <textarea rows={3} value={mailAcc.emiSign} onChange={(e) => setMailAcc({ ...mailAcc, emiSign: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface" />
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={mailAcc.clearOnLogout} onChange={(e) => setMailAcc({ ...mailAcc, clearOnLogout: e.target.checked })} />
              <span>로그아웃 시 이 브라우저에 저장한 메일 캐시 삭제</span>
            </label>
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-[4px] gw-btn-primary">계정 저장</button>
          </form>
        </SectionCard>
      )}
    </div>
  );
}

export function MemberSearchView({
  onStartChat,
  onComposeMail,
}: {
  onStartChat: (userNo: number) => void;
  onComposeMail: (email: string) => void;
}) {
  const [q, setQ] = useState('');
  const [users, setUsers] = useState<PublicUser[]>([]);

  const load = (query = q) => {
    api<{ users: PublicUser[] }>(`/api/members/search?q=${encodeURIComponent(query)}`)
      .then((res) => setUsers(res.users))
      .catch(() => {});
  };

  useEffect(() => {
    load('');
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 max-w-md">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--gw-muted)]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
            placeholder="이름, 부서, 전화번호 검색"
            className="w-full pl-9 pr-3 py-2 text-sm border rounded-[4px] gw-surface"
          />
        </div>
        <button type="button" onClick={() => load()} className="px-4 py-2 text-sm rounded-[4px] gw-btn-primary font-medium whitespace-nowrap">
          검색
        </button>
      </div>

      <div className="gw-surface border rounded-[4px] overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[var(--gw-line)] gw-soft text-[12px] text-[var(--gw-muted)] text-left">
              <th className="py-2.5 px-4 font-medium w-16">번호</th>
              <th className="py-2.5 px-4 font-medium">이름</th>
              <th className="py-2.5 px-4 font-medium">부서 (겸직)</th>
              <th className="py-2.5 px-4 font-medium">직위</th>
              <th className="py-2.5 px-4 font-medium">업무 전화</th>
              <th className="py-2.5 px-4 font-medium">업무 메일</th>
            </tr>
          </thead>
          <tbody>
            {users.length === 0 ? (
              <tr><td colSpan={6}><EmptyState text="조회된 직원이 없습니다." /></td></tr>
            ) : (
              users.map((u, idx) => (
                <tr key={u.userNo} className="border-b last:border-b-0 hover:bg-[var(--gw-soft)]/70" style={{ height: 'var(--gw-list-height)' }}>
                  <td className="px-4 py-2 tabular-nums text-[var(--gw-muted)]">{idx + 1}</td>
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-2">
                      <Avatar name={u.userNm} photo={u.photo} size={28} />
                      <span className="font-medium">{u.userNm}</span>
                      <button type="button" onClick={() => onStartChat(u.userNo)} title="1:1 대화" className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700/70 gw-text-primary">
                        <MessageSquare className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                  <td className="px-4 py-2">
                    {u.deptNm}
                    {u.concurrent && u.concurrent.length > 0 && (
                      <span className="text-xs text-[var(--gw-muted)] ml-1.5">
                        ({u.concurrent.map((c) => c.deptNm).join(', ')})
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2">{u.posNm}</td>
                  <td className="px-4 py-2 font-mono text-xs">{u.telNo ? <a href={`tel:${u.telNo}`} className="hover:underline">{u.telNo}</a> : '-'}</td>
                  <td className="px-4 py-2 text-xs">
                    {u.workEmail ? (
                      <button type="button" onClick={() => onComposeMail(u.workEmail!)} className="inline-flex items-center gap-1 gw-text-primary hover:underline">
                        <Mail className="w-3.5 h-3.5" />
                        {u.workEmail}
                      </button>
                    ) : '-'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AlertListView({ onOpenUrl, onRefreshBadges }: { onOpenUrl: (url: string) => void; onRefreshBadges: () => void }) {
  const [alerts, setAlerts] = useState<Array<{ alNo: number; alType: string; alTitle: string; alUrl: string; insertDate: string; readDate?: string }>>([]);

  const load = () => {
    api<{ alerts: typeof alerts }>('/api/alerts').then((r) => setAlerts(r.alerts)).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const readAll = async () => {
    await api('/api/alerts/read-all', { method: 'POST' });
    load();
    onRefreshBadges();
  };

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex items-center justify-between">
        <p className="text-xs text-[var(--gw-muted)]">최근 알림 {alerts.length}건</p>
        <button type="button" onClick={readAll} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border rounded-[4px] gw-surface hover:bg-[var(--gw-soft)]">
          <Check className="w-3.5 h-3.5" />
          모두 읽음
        </button>
      </div>
      <div className="gw-surface border rounded-[4px] divide-y divide-[var(--gw-row-line)]">
        {alerts.length === 0 ? (
          <EmptyState text="알림이 없습니다." />
        ) : (
          alerts.map((a) => (
            <button
              key={a.alNo}
              type="button"
              onClick={async () => {
                await api(`/api/alerts/${a.alNo}/read`, { method: 'POST' });
                onRefreshBadges();
                onOpenUrl(a.alUrl);
                load();
              }}
              className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--gw-soft)]/70 transition-colors ${!a.readDate ? 'font-medium' : 'opacity-70'}`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Bell className={`w-4 h-4 shrink-0 ${!a.readDate ? 'gw-text-primary' : 'text-[var(--gw-muted)]'}`} />
                <div className="min-w-0">
                  <div className="text-sm truncate">{a.alTitle}</div>
                  <div className="text-xs text-[var(--gw-muted)]">{a.alType} · {a.insertDate.slice(0, 16)}</div>
                </div>
              </div>
              {!a.readDate && <span className="text-[11px] gw-text-primary shrink-0">읽지 않음</span>}
            </button>
          ))
        )}
      </div>
    </div>
  );
}
