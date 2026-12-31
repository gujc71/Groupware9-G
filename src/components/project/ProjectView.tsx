import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  Clock,
  Flag,
  FolderKanban,
  GanttChartSquare,
  Link2,
  MessageSquare,
  Plus,
  Share2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../api';
import { PROJECT_STATUS, TASK_STATUS, type DeptItem, type PublicUser } from '../../types';
import { useFeedback } from '../ui/FeedbackContext';
import { Avatar, EmptyState, LayerModal, SectionCard, StatusTag } from '../ui/Primitives';
import { UserMultiPickerModal } from '../ui/Pickers';

interface ProjectSummary {
  prNo: number;
  prTitle: string;
  prContents: string;
  prStatus: '1' | '2' | '3' | '4';
  startDate?: string;
  endDate?: string;
  userNo: number;
  userNm: string;
  members: number[];
  memberCount: number;
  doneCount: number;
  totalCount: number;
  updateDate: string;
}

interface TaskItem {
  ptNo: number;
  prNo: number;
  ptTitle: string;
  ptContents: string;
  ptStatus: '1' | '2' | '3' | '4';
  ptPriority: '1' | '2' | '3';
  startDate?: string;
  dueDate?: string;
  managerNo?: number | null;
  managerNm?: string;
  parentNo?: number | null;
  pmNo?: number | null;
  planHour?: number | null;
  spentHour?: number;
  replyCount?: number;
  prevNos: number[];
}

interface MilestoneItem {
  pmNo: number;
  prNo: number;
  pmTitle: string;
  pmDate: string;
  pmDone: 'Y' | 'N';
}

interface TimeLog {
  ttNo: number;
  ptNo: number;
  userNo: number;
  userNm: string;
  ttDate: string;
  ttHour: number;
  ttMemo: string;
}

interface TemplateItem {
  plNo: number;
  plTitle: string;
  taskCnt: number;
  shareYn: 'Y' | 'N';
  userNo: number;
  userNm: string;
  insertDate: string;
}

const PRIO_META: Record<string, { label: string; color: string }> = {
  '1': { label: '낮음', color: '#64748b' },
  '2': { label: '보통', color: '#2563eb' },
  '3': { label: '높음', color: '#dc2626' },
};

export function ProjectView({
  mode,
  currentUser,
  users,
  depts,
  openPrNo,
  openPtNo,
  onClearOpen,
  onOpenProjectChat,
  onShareMessenger,
}: {
  mode: 'projectList' | 'myTaskList' | 'projectTemplateList';
  currentUser: PublicUser;
  users: PublicUser[];
  depts: DeptItem[];
  openPrNo?: number | null;
  openPtNo?: number | null;
  onClearOpen?: () => void;
  onOpenProjectChat?: (prNo: number) => void;
  onShareMessenger?: (title: string, url: string) => void;
}) {
  const [selectedPrNo, setSelectedPrNo] = useState<number | null>(null);
  const [selectedPtNo, setSelectedPtNo] = useState<number | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (openPrNo) {
      setSelectedPrNo(openPrNo);
      onClearOpen?.();
    }
    if (openPtNo) {
      setSelectedPtNo(openPtNo);
      onClearOpen?.();
    }
  }, [openPrNo, openPtNo, onClearOpen]);

  useEffect(() => {
    setSelectedPrNo(null);
  }, [mode]);

  return (
    <div className="space-y-4">
      {selectedPrNo ? (
        <ProjectDetailLayer
          prNo={selectedPrNo}
          refreshTick={refreshTick}
          users={users}
          depts={depts}
          onClose={() => setSelectedPrNo(null)}
          onOpenTask={setSelectedPtNo}
          onOpenProjectChat={onOpenProjectChat}
          onShareMessenger={onShareMessenger}
        />
      ) : (
        <>
          {mode === 'projectList' && (
            <ProjectListPanel
              currentUser={currentUser}
              users={users}
              depts={depts}
              onOpenProject={setSelectedPrNo}
            />
          )}
          {mode === 'myTaskList' && (
            <MyTaskPanel refreshTick={refreshTick} onOpenTask={setSelectedPtNo} onOpenProject={setSelectedPrNo} />
          )}
          {mode === 'projectTemplateList' && <TemplatePanel currentUser={currentUser} />}
        </>
      )}

      {selectedPtNo && (
        <TaskDetailLayer
          ptNo={selectedPtNo}
          currentUser={currentUser}
          onClose={() => setSelectedPtNo(null)}
          onChanged={() => setRefreshTick((t) => t + 1)}
          onShareMessenger={onShareMessenger}
        />
      )}
    </div>
  );
}

function ProjectListPanel({
  currentUser,
  users,
  depts,
  onOpenProject,
}: {
  currentUser: PublicUser;
  users: PublicUser[];
  depts: DeptItem[];
  onOpenProject: (prNo: number) => void;
}) {
  const { notify } = useFeedback();
  const [status, setStatus] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [q, setQ] = useState('');
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [editing, setEditing] = useState<Partial<ProjectSummary> | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ status, all: showAll ? 'Y' : 'N', q });
      const res = await api<{ projects: ProjectSummary[] }>(`/api/projects?${qs}`);
      setProjects(res.projects);
    } catch (e) {
      notify(e instanceof Error ? e.message : '프로젝트를 불러오지 못했습니다.', 'error');
    }
  }, [status, showAll, q, notify]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-semibold">프로젝트</h1>
          <p className="text-xs text-[var(--gw-muted)] mt-0.5">칸반 보드 · 간트 차트 · 마일스톤 · 투입 시간</p>
        </div>
        <button
          type="button"
          onClick={() => setEditing({ prTitle: '', prContents: '', prStatus: '1', members: [currentUser.userNo] })}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] text-sm font-medium gw-btn-primary"
        >
          <Plus className="w-4 h-4" /> 새 프로젝트
        </button>
      </div>

      <SectionCard>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b">
          <div className="flex flex-wrap items-center gap-1.5">
            {([['', '전체'], ['1', '기획'], ['2', '진행 중'], ['3', '보류'], ['4', '완료']] as const).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatus(k)}
                className={`px-3 py-1.5 rounded-[4px] text-xs font-medium ${status === k ? 'gw-btn-primary' : 'gw-soft'}`}
              >
                {label}
              </button>
            ))}
            {currentUser.userRole === 'A' && (
              <label className="ml-2 inline-flex items-center gap-1.5 text-xs text-[var(--gw-muted)]">
                <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
                전체 프로젝트 보기
              </label>
            )}
          </div>
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="프로젝트명 검색"
            className="px-3 py-1.5 text-xs border rounded-[4px] gw-surface w-56"
          />
        </div>

        {projects.length === 0 ? (
          <EmptyState text="참여 중인 프로젝트가 없습니다." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {projects.map((p) => {
              const st = PROJECT_STATUS[p.prStatus] || PROJECT_STATUS['1'];
              const pct = p.totalCount ? Math.round((p.doneCount / p.totalCount) * 100) : 0;
              return (
                <div
                  key={p.prNo}
                  onClick={() => onOpenProject(p.prNo)}
                  className="p-4 rounded-[4px] border gw-surface hover:border-[var(--gw-primary)] cursor-pointer transition-colors flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-sm line-clamp-1">{p.prTitle}</h3>
                    <StatusTag label={st.label} color={st.color} />
                  </div>
                  <p className="text-xs text-[var(--gw-muted)] line-clamp-2 min-h-[32px]">
                    {p.prContents || '설명이 없습니다.'}
                  </p>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--gw-muted)]">진척률</span>
                      <span className="font-semibold tabular-nums">{p.doneCount}/{p.totalCount} ({pct}%)</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: 'var(--gw-primary)' }} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[var(--gw-muted)] pt-2 border-t tabular-nums">
                    <span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5" /> {p.memberCount}명</span>
                    <span>{p.startDate || '?'} ~ {p.endDate || '?'}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      {editing && (
        <ProjectFormModal
          initial={editing}
          users={users}
          depts={depts}
          onClose={() => setEditing(null)}
          onSaved={(prNo) => {
            setEditing(null);
            load();
            onOpenProject(prNo);
          }}
        />
      )}
    </div>
  );
}

function ProjectFormModal({
  initial,
  users,
  depts,
  onClose,
  onSaved,
}: {
  initial: Partial<ProjectSummary>;
  users: PublicUser[];
  depts: DeptItem[];
  onClose: () => void;
  onSaved: (prNo: number) => void;
}) {
  const { notify } = useFeedback();
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [form, setForm] = useState({
    prNo: initial.prNo || 0,
    prTitle: initial.prTitle || '',
    prContents: initial.prContents || '',
    prStatus: (initial.prStatus || '1') as '1' | '2' | '3' | '4',
    startDate: initial.startDate || new Date().toISOString().slice(0, 10),
    endDate: initial.endDate || '',
    members: initial.members || [],
    plNo: 0,
  });
  const [showPicker, setShowPicker] = useState(false);

  useEffect(() => {
    if (!form.prNo) {
      api<{ templates: TemplateItem[] }>('/api/projects/templates').then((r) => setTemplates(r.templates)).catch(() => {});
    }
  }, [form.prNo]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api<{ project: { prNo: number } }>('/api/projects', { body: form });
      notify(form.prNo ? '프로젝트를 수정했습니다.' : '프로젝트를 생성했습니다.', 'success');
      onSaved(res.project.prNo);
    } catch (err) {
      notify(err instanceof Error ? err.message : '저장 실패', 'error');
    }
  };

  return (
    <LayerModal title={form.prNo ? '프로젝트 수정' : '새 프로젝트 생성'} onClose={onClose} maxWidth={600}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        {!form.prNo && templates.length > 0 && (
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">템플릿으로 시작 (선택)</span>
            <select value={form.plNo} onChange={(e) => setForm({ ...form, plNo: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
              <option value={0}>빈 프로젝트로 시작</option>
              {templates.map((t) => <option key={t.plNo} value={t.plNo}>{t.plTitle} (업무 {t.taskCnt}건)</option>)}
            </select>
          </label>
        )}
        <label className="block">
          <span className="text-xs text-[var(--gw-muted)]">프로젝트명 *</span>
          <input type="text" required value={form.prTitle} onChange={(e) => setForm({ ...form, prTitle: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" />
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">상태</span>
            <select value={form.prStatus} onChange={(e) => setForm({ ...form, prStatus: e.target.value as '1' | '2' | '3' | '4' })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface">
              {Object.entries(PROJECT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">시작일</span>
            <input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" />
          </label>
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">종료일</span>
            <input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface" />
          </label>
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-[var(--gw-muted)]">참여자 ({form.members.length}명)</span>
            <button type="button" onClick={() => setShowPicker(true)} className="text-xs gw-text-primary hover:underline">+ 참여자 선택</button>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {form.members.map((uNo) => {
              const u = users.find((x) => x.userNo === uNo);
              return u ? <span key={uNo} className="px-2 py-0.5 rounded border gw-soft">{u.userNm}</span> : null;
            })}
          </div>
        </div>
        <label className="block">
          <span className="text-xs text-[var(--gw-muted)]">설명</span>
          <textarea rows={3} value={form.prContents} onChange={(e) => setForm({ ...form, prContents: e.target.value })} className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface resize-none" />
        </label>
        <div className="flex justify-end gap-2 pt-3 border-t">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-[4px] border gw-soft">취소</button>
          <button type="submit" className="px-4 py-2 rounded-[4px] font-medium gw-btn-primary">저장</button>
        </div>
      </form>
      {showPicker && (
        <UserMultiPickerModal
          title="프로젝트 참여자 선택"
          depts={depts}
          users={users}
          initialSelected={form.members}
          onClose={() => setShowPicker(false)}
          onConfirm={(nos) => {
            setForm({ ...form, members: nos });
            setShowPicker(false);
          }}
        />
      )}
    </LayerModal>
  );
}

function ProjectDetailLayer({
  prNo,
  refreshTick = 0,
  users,
  depts,
  onClose,
  onOpenTask,
  onOpenProjectChat,
  onShareMessenger,
}: {
  prNo: number;
  refreshTick?: number;
  users: PublicUser[];
  depts: DeptItem[];
  onClose: () => void;
  onOpenTask: (ptNo: number) => void;
  onOpenProjectChat?: (prNo: number) => void;
  onShareMessenger?: (title: string, url: string) => void;
}) {
  const { notify, confirm, prompt } = useFeedback();
  const [tab, setTab] = useState<'board' | 'gantt' | 'milestones' | 'time'>('board');
  const [data, setData] = useState<{
    project: ProjectSummary;
    members: Array<{ userNo: number; userNm: string; deptNm: string }>;
    milestones: MilestoneItem[];
    tasks: TaskItem[];
    timeLogs: TimeLog[];
    canManage: boolean;
  } | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [showCreateTask, setShowCreateTask] = useState(false);
  const [draggedPtNo, setDraggedPtNo] = useState<number | null>(null);
  const [editingPrj, setEditingPrj] = useState(false);
  const [msTitle, setMsTitle] = useState('');
  const [msDate, setMsDate] = useState('');
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  const load = useCallback(async () => {
    try {
      const res = await api<NonNullable<typeof data>>(`/api/projects/${prNo}`);
      setData(res);
    } catch (e) {
      notify(e instanceof Error ? e.message : '프로젝트 정보를 불러오지 못했습니다.', 'error');
      onCloseRef.current();
    }
  }, [prNo, notify]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  if (!data) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[var(--gw-line)] rounded-[3px] gw-soft hover:opacity-85"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> 목록으로
        </button>
        <div className="gw-surface border border-[var(--gw-line)] rounded-[4px] py-16 text-center text-xs text-[var(--gw-muted)]">
          프로젝트 정보를 불러오는 중...
        </div>
      </div>
    );
  }
  const { project, members, milestones, tasks, timeLogs, canManage } = data;

  const createTask = async (ptStatus: '1' | '2' | '3' | '4' = '1') => {
    if (!newTaskTitle.trim()) {
      setShowCreateTask(true);
      return;
    }
    try {
      await api(`/api/projects/${prNo}/tasks`, {
        body: { ptTitle: newTaskTitle.trim(), ptStatus, ptPriority: '2' },
      });
      setNewTaskTitle('');
      notify('업무를 추가했습니다.', 'success');
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : '업무 등록 실패', 'error');
    }
  };

  const moveTask = async (ptNo: number, ptStatus: '1' | '2' | '3' | '4') => {
    const task = tasks.find((t) => t.ptNo === ptNo);
    if (!task || task.ptStatus === ptStatus) return;
    if (ptStatus !== '1' && task.prevNos.length > 0) {
      const unfinished = task.prevNos.filter((pid) => tasks.find((x) => x.ptNo === pid)?.ptStatus !== '4');
      if (unfinished.length > 0) {
        const proceed = await confirm('완료되지 않은 선행 업무가 있습니다. 그래도 단계를 이동하시겠습니까?');
        if (!proceed) return;
      }
    }
    try {
      await api(`/api/projects/tasks/${ptNo}/move`, { body: { ptStatus } });
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : '단계 이동 실패', 'error');
    }
  };

  const saveTemplate = async () => {
    const title = await prompt('저장할 템플릿 이름을 입력하세요', `${project.prTitle} 템플릿`);
    if (!title?.trim()) return;
    try {
      await api('/api/projects/templates', { body: { prNo, plTitle: title.trim(), shareYn: 'Y' } });
      notify('템플릿으로 저장했습니다.', 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : '템플릿 저장 실패', 'error');
    }
  };

  const addMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msTitle.trim() || !msDate) return;
    try {
      await api(`/api/projects/${prNo}/milestones`, { body: { pmTitle: msTitle.trim(), pmDate: msDate } });
      setMsTitle('');
      setMsDate('');
      notify('마일스톤을 추가했습니다.', 'success');
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : '마일스톤 등록 실패', 'error');
    }
  };

  const prStatusMeta = PROJECT_STATUS[project.prStatus] || PROJECT_STATUS['1'];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2.5 border-b border-[var(--gw-line)]">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[var(--gw-line)] rounded-[3px] gw-soft hover:opacity-85 shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> 목록으로
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-[18px] font-semibold text-[var(--gw-text)] truncate">{project.prTitle}</h1>
              <StatusTag label={prStatusMeta.label} color={prStatusMeta.color} />
            </div>
            <p className="text-xs text-[var(--gw-muted)] mt-0.5 tabular-nums">
              {project.startDate || '?'} ~ {project.endDate || '?'} · 참여 {members.length}명
              {project.prContents ? ` · ${project.prContents}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          {onOpenProjectChat && (
            <button type="button" onClick={() => onOpenProjectChat(prNo)} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[var(--gw-line)] rounded-[3px] gw-soft hover:opacity-85">
              <MessageSquare className="w-3.5 h-3.5" /> 프로젝트 대화방
            </button>
          )}
          {onShareMessenger && (
            <button type="button" onClick={() => onShareMessenger(`[프로젝트] ${project.prTitle}`, `projectRead:${prNo}`)} className="p-1.5 border border-[var(--gw-line)] rounded-[3px] gw-soft hover:opacity-85" title="메신저 공유">
              <Share2 className="w-3.5 h-3.5" />
            </button>
          )}
          {canManage && (
            <>
              <button type="button" onClick={saveTemplate} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[var(--gw-line)] rounded-[3px] gw-soft hover:opacity-85">
                <Bookmark className="w-3.5 h-3.5" /> 템플릿 저장
              </button>
              <button type="button" onClick={() => setEditingPrj(true)} className="px-2.5 py-1.5 text-xs border border-[var(--gw-line)] rounded-[3px] gw-soft hover:opacity-85">설정</button>
            </>
          )}
        </div>
      </div>

      <SectionCard>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--gw-line)]">
          <div className="flex flex-wrap items-center gap-1">
            {([
              ['board', '칸반 보드', FolderKanban],
              ['gantt', '간트 차트', GanttChartSquare],
              ['milestones', `마일스톤 (${milestones.length})`, Flag],
              ['time', '투입 시간', Clock],
            ] as const).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] text-xs font-medium ${tab === key ? 'gw-btn-primary' : 'gw-soft'}`}
              >
                <Icon className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              createTask('1');
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="새 업무 빠른 등록..."
              className="px-3 py-1.5 text-xs border rounded-[4px] gw-surface w-48 sm:w-64"
            />
            <button type="submit" className="px-3 py-1.5 text-xs rounded-[4px] gw-btn-primary font-medium">추가</button>
          </form>
        </div>

        {/* Kanban Board */}
        {tab === 'board' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {(['1', '2', '3', '4'] as const).map((colKey) => {
              const meta = TASK_STATUS[colKey];
              const colTasks = tasks.filter((t) => t.ptStatus === colKey);
              return (
                <div
                  key={colKey}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (draggedPtNo) {
                      moveTask(draggedPtNo, colKey);
                      setDraggedPtNo(null);
                    }
                  }}
                  className="rounded-[4px] border gw-soft p-2.5 min-h-[360px] flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between px-1 pb-1.5 border-b">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: meta.color }} />
                      {meta.label}
                    </span>
                    <span className="text-xs text-[var(--gw-muted)] tabular-nums">{colTasks.length}</span>
                  </div>
                  <div className="space-y-2 flex-1">
                    {colTasks.map((t) => {
                      const overdue = t.dueDate && t.ptStatus !== '4' && t.dueDate < new Date().toISOString().slice(0, 10);
                      const prMeta = PRIO_META[t.ptPriority] || PRIO_META['2'];
                      return (
                        <div
                          key={t.ptNo}
                          draggable
                          onDragStart={() => setDraggedPtNo(t.ptNo)}
                          onClick={() => onOpenTask(t.ptNo)}
                          className="p-3 rounded-[4px] border gw-surface shadow-xs cursor-pointer hover:border-[var(--gw-primary)] transition-colors space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-sm font-medium leading-snug">{t.ptTitle}</span>
                            <StatusTag label={prMeta.label} color={prMeta.color} />
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-[var(--gw-muted)] tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              {t.managerNm ? <><Avatar name={t.managerNm} size={18} /> {t.managerNm}</> : '미지정'}
                            </span>
                            <span className={overdue ? 'text-red-600 font-semibold' : ''}>{t.dueDate ? t.dueDate.slice(5) : ''}</span>
                          </div>
                          {(t.prevNos.length > 0 || (t.replyCount ?? 0) > 0) && (
                            <div className="flex items-center gap-2 text-[10px] text-[var(--gw-muted)]">
                              {t.prevNos.length > 0 && <span className="inline-flex items-center gap-0.5"><Link2 className="w-3 h-3" /> 선행 {t.prevNos.length}</span>}
                              {(t.replyCount ?? 0) > 0 && <span>댓글 {t.replyCount}</span>}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Gantt Chart */}
        {tab === 'gantt' && <GanttChart tasks={tasks} milestones={milestones} onOpenTask={onOpenTask} />}

        {/* Milestones */}
        {tab === 'milestones' && (
          <div className="space-y-4">
            {canManage && (
              <form onSubmit={addMilestone} className="flex flex-wrap items-center gap-2 p-3 rounded-[4px] border gw-soft">
                <input type="text" required value={msTitle} onChange={(e) => setMsTitle(e.target.value)} placeholder="마일스톤 이름" className="flex-1 min-w-[180px] px-3 py-1.5 text-sm border rounded-[4px] gw-surface" />
                <input type="date" required value={msDate} onChange={(e) => setMsDate(e.target.value)} className="px-3 py-1.5 text-sm border rounded-[4px] gw-surface" />
                <button type="submit" className="px-4 py-1.5 text-sm rounded-[4px] gw-btn-primary font-medium">추가</button>
              </form>
            )}
            {milestones.length === 0 ? <EmptyState text="등록된 마일스톤이 없습니다." /> : (
              <div className="divide-y border rounded-[4px]">
                {milestones.map((m) => (
                  <div key={m.pmNo} className="flex items-center justify-between gap-3 p-3.5 text-sm">
                    <div className="flex items-center gap-2.5">
                      <Flag className={`w-4 h-4 ${m.pmDone === 'Y' ? 'text-emerald-600' : 'text-amber-500'}`} />
                      <span className={`font-medium ${m.pmDone === 'Y' ? 'line-through text-[var(--gw-muted)]' : ''}`}>{m.pmTitle}</span>
                      <span className="text-xs text-[var(--gw-muted)] tabular-nums">{m.pmDate}</span>
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await api(`/api/projects/${prNo}/milestones`, { body: { ...m, pmDone: m.pmDone === 'Y' ? 'N' : 'Y' } });
                            load();
                          }}
                          className="px-2.5 py-1 text-xs border rounded-[4px] gw-soft"
                        >
                          {m.pmDone === 'Y' ? '완료 취소' : '완료 표시'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await api(`/api/projects/milestones/${m.pmNo}`, { method: 'DELETE' });
                            load();
                          }}
                          className="p-1 text-red-500"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Time Logs Summary */}
        {tab === 'time' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {members.map((m) => {
                const sum = timeLogs.filter((t) => t.userNo === m.userNo).reduce((s, t) => s + t.ttHour, 0);
                return (
                  <div key={m.userNo} className="p-3 rounded-[4px] border gw-soft">
                    <div className="text-xs text-[var(--gw-muted)]">{m.userNm}</div>
                    <div className="text-lg font-bold tabular-nums mt-0.5">{sum.toFixed(1)}h</div>
                  </div>
                );
              })}
            </div>
            <div className="overflow-x-auto border rounded-[4px]">
              <table className="w-full text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-[var(--gw-line)] gw-soft text-[12px] text-[var(--gw-muted)] text-left">
                    <th className="py-2 px-3 font-medium">날짜</th>
                    <th className="py-2 px-3 font-medium">업무</th>
                    <th className="py-2 px-3 font-medium">작업자</th>
                    <th className="py-2 px-3 font-medium">시간</th>
                    <th className="py-2 px-3 font-medium">메모</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--gw-row-line)]">
                  {timeLogs.length === 0 ? (
                    <tr><td colSpan={5} className="py-8 text-center text-xs text-[var(--gw-muted)]">기록된 투입 시간이 없습니다.</td></tr>
                  ) : timeLogs.map((tl) => (
                    <tr key={tl.ttNo}>
                      <td className="py-2 px-3 tabular-nums">{tl.ttDate}</td>
                      <td className="py-2 px-3 font-medium">{tasks.find((t) => t.ptNo === tl.ptNo)?.ptTitle || '-'}</td>
                      <td className="py-2 px-3">{tl.userNm}</td>
                      <td className="py-2 px-3 tabular-nums font-semibold">{tl.ttHour}h</td>
                      <td className="py-2 px-3 text-xs text-[var(--gw-muted)]">{tl.ttMemo || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {editingPrj && (
        <ProjectFormModal
          initial={project}
          users={users}
          depts={depts}
          onClose={() => setEditingPrj(false)}
          onSaved={() => {
            setEditingPrj(false);
            load();
          }}
        />
      )}

      {showCreateTask && (
        <TaskCreateModal
          prNo={prNo}
          members={members}
          milestones={milestones}
          initialTitle={newTaskTitle}
          onClose={() => setShowCreateTask(false)}
          onSaved={() => {
            setShowCreateTask(false);
            setNewTaskTitle('');
            load();
          }}
        />
      )}
      </SectionCard>
    </div>
  );
}

function TaskCreateModal({
  prNo,
  members,
  milestones,
  initialTitle,
  onClose,
  onSaved,
}: {
  prNo: number;
  members: Array<{ userNo: number; userNm: string; deptNm: string }>;
  milestones: MilestoneItem[];
  initialTitle?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { notify } = useFeedback();
  const [form, setForm] = useState({
    ptTitle: initialTitle || '',
    ptStatus: '1' as '1' | '2' | '3' | '4',
    ptPriority: '2' as '1' | '2' | '3',
    managerNo: members[0]?.userNo || 0,
    pmNo: 0,
    startDate: new Date().toISOString().slice(0, 10),
    dueDate: '',
    ptContents: '',
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.ptTitle.trim()) {
      notify('업무명을 입력해주세요.', 'error');
      return;
    }
    try {
      await api(`/api/projects/${prNo}/tasks`, {
        body: {
          ...form,
          ptTitle: form.ptTitle.trim(),
          managerNo: form.managerNo || null,
          pmNo: form.pmNo || null,
          startDate: form.startDate || undefined,
          dueDate: form.dueDate || undefined,
        },
      });
      notify('업무를 추가했습니다.', 'success');
      onSaved();
    } catch (err) {
      notify(err instanceof Error ? err.message : '업무 등록 실패', 'error');
    }
  };

  return (
    <LayerModal title="새 업무 추가" onClose={onClose} maxWidth={560}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        <label className="block">
          <span className="text-xs text-[var(--gw-muted)]">업무명 *</span>
          <input
            type="text"
            required
            autoFocus
            value={form.ptTitle}
            onChange={(e) => setForm({ ...form, ptTitle: e.target.value })}
            placeholder="업무 제목을 입력하세요"
            className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface"
          />
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">단계</span>
            <select value={form.ptStatus} onChange={(e) => setForm({ ...form, ptStatus: e.target.value as '1' | '2' | '3' | '4' })} className="mt-1 w-full px-2 py-1.5 text-xs border rounded-[4px] gw-surface">
              {Object.entries(TASK_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">우선순위</span>
            <select value={form.ptPriority} onChange={(e) => setForm({ ...form, ptPriority: e.target.value as '1' | '2' | '3' })} className="mt-1 w-full px-2 py-1.5 text-xs border rounded-[4px] gw-surface">
              {Object.entries(PRIO_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">담당자</span>
            <select value={form.managerNo} onChange={(e) => setForm({ ...form, managerNo: Number(e.target.value) })} className="mt-1 w-full px-2 py-1.5 text-xs border rounded-[4px] gw-surface">
              <option value={0}>미지정</option>
              {members.map((m) => <option key={m.userNo} value={m.userNo}>{m.userNm}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">마일스톤</span>
            <select value={form.pmNo} onChange={(e) => setForm({ ...form, pmNo: Number(e.target.value) })} className="mt-1 w-full px-2 py-1.5 text-xs border rounded-[4px] gw-surface">
              <option value={0}>없음</option>
              {milestones.map((m) => <option key={m.pmNo} value={m.pmNo}>{m.pmTitle}</option>)}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">시작일</span>
            <input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="mt-1 w-full px-3 py-1.5 text-xs border rounded-[4px] gw-surface" />
          </label>
          <label className="block">
            <span className="text-xs text-[var(--gw-muted)]">마감일</span>
            <input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="mt-1 w-full px-3 py-1.5 text-xs border rounded-[4px] gw-surface" />
          </label>
        </div>
        <label className="block">
          <span className="text-xs text-[var(--gw-muted)]">설명</span>
          <textarea rows={3} value={form.ptContents} onChange={(e) => setForm({ ...form, ptContents: e.target.value })} placeholder="업무 상세 내용을 입력하세요" className="mt-1 w-full px-3 py-2 border rounded-[4px] gw-surface resize-none" />
        </label>
        <div className="flex justify-end gap-2 pt-3 border-t">
          <button type="button" onClick={onClose} className="px-4 py-1.5 rounded-[4px] border gw-soft">취소</button>
          <button type="submit" className="px-4 py-1.5 rounded-[4px] font-medium gw-btn-primary">등록</button>
        </div>
      </form>
    </LayerModal>
  );
}

function GanttChart({
  tasks,
  milestones,
  onOpenTask,
}: {
  tasks: TaskItem[];
  milestones: MilestoneItem[];
  onOpenTask: (ptNo: number) => void;
}) {
  const { minDate, totalDays, orderedTasks } = useMemo(() => {
    const dated = tasks.filter((t) => t.startDate || t.dueDate);
    const today = new Date().toISOString().slice(0, 10);
    const allDates = [
      today,
      ...dated.flatMap((t) => [t.startDate || t.dueDate!, t.dueDate || t.startDate!]),
      ...milestones.map((m) => m.pmDate),
    ].sort();
    const min = new Date(`${allDates[0]}T00:00:00`);
    min.setDate(min.getDate() - 3);
    const max = new Date(`${allDates[allDates.length - 1]}T00:00:00`);
    max.setDate(max.getDate() + 5);
    const span = Math.max(14, Math.ceil((max.getTime() - min.getTime()) / 86400000));

    const roots = tasks.filter((t) => !t.parentNo);
    const ordered: Array<TaskItem & { depth: number }> = [];
    for (const r of roots) {
      ordered.push({ ...r, depth: 0 });
      for (const c of tasks.filter((x) => x.parentNo === r.ptNo)) {
        ordered.push({ ...c, depth: 1 });
      }
    }
    return { minDate: min, totalDays: span, orderedTasks: ordered };
  }, [tasks, milestones]);

  const dayToPct = (ds: string) => {
    const dt = new Date(`${ds}T00:00:00`);
    return ((dt.getTime() - minDate.getTime()) / (totalDays * 86400000)) * 100;
  };
  const today = new Date().toISOString().slice(0, 10);
  const todayPct = dayToPct(today);

  if (orderedTasks.length === 0) return <EmptyState text="표시할 업무가 없습니다." />;

  return (
    <div className="border rounded-[4px] overflow-x-auto">
      <div className="min-w-[780px]">
        <div className="flex border-b gw-soft text-xs font-medium text-[var(--gw-muted)]">
          <div className="w-60 shrink-0 px-3 py-2 border-r">업무명</div>
          <div className="flex-1 relative py-2 px-3 flex justify-between tabular-nums">
            <span>{minDate.toISOString().slice(5, 10)}</span>
            <span>총 {totalDays}일</span>
            <span>{new Date(minDate.getTime() + totalDays * 86400000).toISOString().slice(5, 10)}</span>
          </div>
        </div>
        <div className="relative">
          {/* Today line */}
          {todayPct >= 0 && todayPct <= 100 && (
            <div className="absolute top-0 bottom-0 left-60 right-0 pointer-events-none z-10">
              <div className="absolute top-0 bottom-0 w-px bg-red-500/80" style={{ left: `${todayPct}%` }} />
            </div>
          )}

          {/* Milestones header row */}
          {milestones.length > 0 && (
            <div className="flex border-b text-xs items-center h-8 bg-amber-50/40 dark:bg-amber-950/20">
              <div className="w-60 shrink-0 px-3 border-r text-amber-700 dark:text-amber-300 font-medium">마일스톤</div>
              <div className="flex-1 relative h-full">
                {milestones.map((m) => (
                  <div
                    key={m.pmNo}
                    title={`${m.pmTitle} (${m.pmDate})`}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rotate-45 bg-amber-500 border border-white"
                    style={{ left: `${dayToPct(m.pmDate)}%` }}
                  />
                ))}
              </div>
            </div>
          )}

          {orderedTasks.map((t) => {
            const start = t.startDate || t.dueDate;
            const end = t.dueDate || t.startDate;
            const overdue = end && t.ptStatus !== '4' && end < today;
            const st = TASK_STATUS[t.ptStatus] || TASK_STATUS['1'];
            return (
              <div key={t.ptNo} onClick={() => onOpenTask(t.ptNo)} className="flex border-b last:border-b-0 items-center h-10 hover:bg-[var(--gw-soft)]/70 cursor-pointer text-xs">
                <div className="w-60 shrink-0 px-3 border-r truncate" style={{ paddingLeft: 12 + t.depth * 18 }}>
                  <span className={t.depth === 0 ? 'font-medium' : 'text-[var(--gw-muted)]'}>{t.ptTitle}</span>
                </div>
                <div className="flex-1 relative h-full">
                  {start && end && (
                    <div
                      className="absolute top-1/2 -translate-y-1/2 h-5 rounded text-white text-[10px] px-1.5 flex items-center truncate"
                      style={{
                        left: `${Math.max(0, dayToPct(start))}%`,
                        width: `${Math.max(2, dayToPct(end) - dayToPct(start) + (100 / totalDays))}%`,
                        backgroundColor: overdue ? '#dc2626' : st.color,
                      }}
                    >
                      {t.managerNm || ''}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function TaskDetailLayer({
  ptNo,
  currentUser,
  onClose,
  onChanged,
  onShareMessenger,
}: {
  ptNo: number;
  currentUser: PublicUser;
  onClose: () => void;
  onChanged?: () => void;
  onShareMessenger?: (title: string, url: string) => void;
}) {
  const { notify, confirm } = useFeedback();
  const [data, setData] = useState<{
    task: TaskItem;
    project: { prNo: number; prTitle: string };
    subtasks: TaskItem[];
    successors: TaskItem[];
    replies: Array<{ trNo: number; userNm: string; trType: 'R' | 'L'; trContents: string; insertDate: string }>;
    times: TimeLog[];
    projectTasks: Array<{ ptNo: number; ptTitle: string; ptStatus: string; parentNo?: number | null }>;
    members: Array<{ userNo: number; userNm: string }>;
    milestones: MilestoneItem[];
  } | null>(null);
  const [form, setForm] = useState<Partial<TaskItem>>({});
  const [replyText, setReplyText] = useState('');
  const [newPrevNo, setNewPrevNo] = useState(0);
  const [timeDate, setTimeDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [timeHour, setTimeHour] = useState('1');
  const [timeMemo, setTimeMemo] = useState('');

  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;
  const deletedRef = React.useRef(false);

  const load = useCallback(async () => {
    if (deletedRef.current) return;
    try {
      const res = await api<NonNullable<typeof data>>(`/api/projects/tasks/${ptNo}`);
      if (deletedRef.current) return;
      setData(res);
      setForm(res.task);
    } catch (e) {
      if (deletedRef.current) return;
      notify(e instanceof Error ? e.message : '업무 정보를 불러오지 못했습니다.', 'error');
      onCloseRef.current();
    }
  }, [ptNo, notify]);

  useEffect(() => {
    deletedRef.current = false;
    load();
  }, [load]);

  if (!data) return null;

  const saveTask = async () => {
    try {
      await api(`/api/projects/${data.project.prNo}/tasks`, { body: form });
      notify('업무를 저장했습니다.', 'success');
      load();
      onChanged?.();
    } catch (e) {
      notify(e instanceof Error ? e.message : '저장 실패', 'error');
    }
  };

  const addPrev = async () => {
    if (!newPrevNo) return;
    try {
      await api(`/api/projects/tasks/${ptNo}/links`, { body: { prevNo: newPrevNo } });
      setNewPrevNo(0);
      load();
      onChanged?.();
    } catch (e) {
      notify(e instanceof Error ? e.message : '연결 실패', 'error');
    }
  };

  const addTime = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api(`/api/projects/tasks/${ptNo}/times`, {
        body: { ttDate: timeDate, ttHour: Number(timeHour), ttMemo: timeMemo },
      });
      setTimeMemo('');
      load();
      onChanged?.();
    } catch (err) {
      notify(err instanceof Error ? err.message : '시간 기록 실패', 'error');
    }
  };

  return (
    <LayerModal
      title={`${data.project.prTitle} · 업무 상세`}
      onClose={onClose}
      maxWidth={920}
      headerActions={
        <div className="flex items-center gap-1.5">
          {onShareMessenger && (
            <button type="button" onClick={() => onShareMessenger(`[업무] ${data.task.ptTitle}`, `taskRead:${ptNo}`)} className="p-1.5 border rounded-[4px] gw-soft">
              <Share2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={async () => {
              if (!(await confirm('이 업무를 삭제하시겠습니까?'))) return;
              try {
                await api(`/api/projects/tasks/${ptNo}`, { method: 'DELETE' });
                deletedRef.current = true;
                notify('업무를 삭제했습니다.', 'success');
                onClose();
                onChanged?.();
              } catch (err) {
                notify(err instanceof Error ? err.message : '삭제 실패', 'error');
              }
            }}
            className="p-1.5 border rounded-[4px] text-[#b94a48] border-[#ebccd1]"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      }
    >
      <div className="space-y-5 text-sm">
        <div className="space-y-3">
          <input
            type="text"
            value={form.ptTitle || ''}
            onChange={(e) => setForm({ ...form, ptTitle: e.target.value })}
            className="w-full px-3 py-2 text-base font-bold border rounded-[4px] gw-surface"
          />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="block">
              <span className="text-xs text-[var(--gw-muted)]">단계</span>
              <select value={form.ptStatus || '1'} onChange={(e) => setForm({ ...form, ptStatus: e.target.value as '1' | '2' | '3' | '4' })} className="mt-1 w-full px-2.5 py-1.5 border rounded-[4px] gw-surface text-xs">
                {Object.entries(TASK_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-[var(--gw-muted)]">우선순위</span>
              <select value={form.ptPriority || '2'} onChange={(e) => setForm({ ...form, ptPriority: e.target.value as '1' | '2' | '3' })} className="mt-1 w-full px-2.5 py-1.5 border rounded-[4px] gw-surface text-xs">
                {Object.entries(PRIO_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-[var(--gw-muted)]">담당자</span>
              <select value={form.managerNo || 0} onChange={(e) => setForm({ ...form, managerNo: Number(e.target.value) || null })} className="mt-1 w-full px-2.5 py-1.5 border rounded-[4px] gw-surface text-xs">
                <option value={0}>미지정</option>
                {data.members.map((m) => <option key={m.userNo} value={m.userNo}>{m.userNm}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-[var(--gw-muted)]">마일스톤</span>
              <select value={form.pmNo || 0} onChange={(e) => setForm({ ...form, pmNo: Number(e.target.value) || null })} className="mt-1 w-full px-2.5 py-1.5 border rounded-[4px] gw-surface text-xs">
                <option value={0}>없음</option>
                {data.milestones.map((m) => <option key={m.pmNo} value={m.pmNo}>{m.pmTitle}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-[var(--gw-muted)]">시작일</span>
              <input type="date" value={form.startDate || ''} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="mt-1 w-full px-2.5 py-1.5 border rounded-[4px] gw-surface text-xs" />
            </label>
            <label className="block">
              <span className="text-xs text-[var(--gw-muted)]">마감일</span>
              <input type="date" value={form.dueDate || ''} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="mt-1 w-full px-2.5 py-1.5 border rounded-[4px] gw-surface text-xs" />
            </label>
            <label className="block">
              <span className="text-xs text-[var(--gw-muted)]">예상 시간(h)</span>
              <input type="number" step="0.5" value={form.planHour ?? ''} onChange={(e) => setForm({ ...form, planHour: e.target.value ? Number(e.target.value) : null })} className="mt-1 w-full px-2.5 py-1.5 border rounded-[4px] gw-surface text-xs tabular-nums" />
            </label>
            <label className="block">
              <span className="text-xs text-[var(--gw-muted)]">상위 업무</span>
              <select value={form.parentNo || 0} onChange={(e) => setForm({ ...form, parentNo: Number(e.target.value) || null })} className="mt-1 w-full px-2.5 py-1.5 border rounded-[4px] gw-surface text-xs">
                <option value={0}>없음 (최상위)</option>
                {data.projectTasks.filter((t) => t.ptNo !== ptNo && !t.parentNo).map((t) => <option key={t.ptNo} value={t.ptNo}>{t.ptTitle}</option>)}
              </select>
            </label>
          </div>
          <textarea rows={3} value={form.ptContents || ''} onChange={(e) => setForm({ ...form, ptContents: e.target.value })} placeholder="업무 설명을 입력하세요" className="w-full px-3 py-2 border rounded-[4px] gw-surface resize-none" />
          <div className="flex justify-end">
            <button type="button" onClick={saveTask} className="px-4 py-1.5 rounded-[4px] text-xs font-medium gw-btn-primary">변경사항 저장</button>
          </div>
        </div>

        {/* Predecessor links */}
        <div className="p-3.5 rounded-[4px] border gw-soft space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold">선행 업무 연결 ({data.task.prevNos.length})</span>
            <div className="flex items-center gap-1.5">
              <select value={newPrevNo} onChange={(e) => setNewPrevNo(Number(e.target.value))} className="px-2 py-1 text-xs border rounded-[4px] gw-surface">
                <option value={0}>선행 업무 선택...</option>
                {data.projectTasks.filter((t) => t.ptNo !== ptNo && !data.task.prevNos.includes(t.ptNo)).map((t) => <option key={t.ptNo} value={t.ptNo}>{t.ptTitle}</option>)}
              </select>
              <button type="button" onClick={addPrev} className="px-2.5 py-1 text-xs rounded-[4px] gw-btn-primary">연결</button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {data.task.prevNos.map((pid) => {
              const p = data.projectTasks.find((t) => t.ptNo === pid);
              return (
                <span key={pid} className="inline-flex items-center gap-1 px-2 py-1 rounded border gw-surface">
                  {p?.ptTitle || `#${pid}`}
                  <button
                    type="button"
                    onClick={async () => {
                      await api(`/api/projects/tasks/${ptNo}/links/${pid}`, { method: 'DELETE' });
                      load();
                      onChanged?.();
                    }}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              );
            })}
          </div>
        </div>

        {/* Time Logs */}
        <div className="p-3.5 rounded-[4px] border gw-soft space-y-2">
          <div className="text-xs font-semibold">투입 시간 기록</div>
          <form onSubmit={addTime} className="flex flex-wrap items-center gap-2">
            <input type="date" value={timeDate} onChange={(e) => setTimeDate(e.target.value)} className="px-2.5 py-1 text-xs border rounded-[4px] gw-surface" />
            <input type="number" step="0.25" min="0.25" max="24" value={timeHour} onChange={(e) => setTimeHour(e.target.value)} className="w-20 px-2.5 py-1 text-xs border rounded-[4px] gw-surface tabular-nums" />
            <input type="text" value={timeMemo} onChange={(e) => setTimeMemo(e.target.value)} placeholder="작업 메모" className="flex-1 min-w-[140px] px-2.5 py-1 text-xs border rounded-[4px] gw-surface" />
            <button type="submit" className="px-3 py-1 text-xs rounded-[4px] gw-btn-primary font-medium">기록</button>
          </form>
          <div className="space-y-1 text-xs">
            {data.times.map((tm) => (
              <div key={tm.ttNo} className="flex items-center justify-between py-1 border-b last:border-b-0">
                <span><span className="tabular-nums">{tm.ttDate}</span> · {tm.userNm} · <b>{tm.ttHour}h</b> {tm.ttMemo}</span>
                {tm.userNo === currentUser.userNo && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api(`/api/projects/times/${tm.ttNo}`, { method: 'DELETE' });
                      load();
                      onChanged?.();
                    }}
                    className="text-red-500"
                  >
                    삭제
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Comments & History */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-[var(--gw-muted)]">댓글 및 변경 이력</div>
          <div className="space-y-1.5 max-h-52 overflow-y-auto">
            {data.replies.map((r) => (
              <div key={r.trNo} className={`p-2.5 rounded-[4px] text-xs ${r.trType === 'R' ? 'border gw-surface' : 'gw-soft text-[var(--gw-muted)]'}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{r.userNm}</span>
                  <span className="tabular-nums">{r.insertDate.slice(5, 16)}</span>
                </div>
                <div className="mt-0.5 whitespace-pre-wrap">{r.trContents}</div>
              </div>
            ))}
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!replyText.trim()) return;
              await api(`/api/projects/tasks/${ptNo}/replies`, { body: { trContents: replyText.trim() } });
              setReplyText('');
              load();
            }}
            className="flex gap-2"
          >
            <input type="text" value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="댓글을 입력하세요..." className="flex-1 px-3 py-1.5 text-sm border rounded-[4px] gw-surface" />
            <button type="submit" className="px-4 py-1.5 text-sm rounded-[4px] border gw-soft font-medium">등록</button>
          </form>
        </div>
      </div>
    </LayerModal>
  );
}

function MyTaskPanel({
  refreshTick = 0,
  onOpenTask,
  onOpenProject,
}: {
  refreshTick?: number;
  onOpenTask: (ptNo: number) => void;
  onOpenProject: (prNo: number) => void;
}) {
  const [mine, setMine] = useState<'assigned' | 'created'>('assigned');
  const [includeDone, setIncludeDone] = useState(false);
  const [tasks, setTasks] = useState<Array<TaskItem & { projectTitle: string }>>([]);

  useEffect(() => {
    api<{ tasks: Array<TaskItem & { projectTitle: string }> }>(
      `/api/projects/my-tasks?mine=${mine}&includeDone=${includeDone ? 'Y' : 'N'}`
    )
      .then((r) => setTasks(r.tasks))
      .catch(() => {});
  }, [mine, includeDone, refreshTick]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[18px] font-semibold">내 업무</h1>
        <p className="text-xs text-[var(--gw-muted)] mt-0.5">모든 프로젝트에서 나에게 배정되거나 내가 등록한 업무</p>
      </div>
      <SectionCard>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b">
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => setMine('assigned')} className={`px-3 py-1.5 rounded-[4px] text-xs font-medium ${mine === 'assigned' ? 'gw-btn-primary' : 'gw-soft'}`}>담당 업무</button>
            <button type="button" onClick={() => setMine('created')} className={`px-3 py-1.5 rounded-[4px] text-xs font-medium ${mine === 'created' ? 'gw-btn-primary' : 'gw-soft'}`}>등록한 업무</button>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--gw-muted)]">
            <input type="checkbox" checked={includeDone} onChange={(e) => setIncludeDone(e.target.checked)} /> 완료 포함
          </label>
        </div>
        {tasks.length === 0 ? <EmptyState text="표시할 업무가 없습니다." /> : (
          <div className="divide-y divide-[var(--gw-row-line)]">
            {tasks.map((t) => {
              const st = TASK_STATUS[t.ptStatus] || TASK_STATUS['1'];
              return (
                <div key={t.ptNo} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm hover:bg-[var(--gw-soft)]/70 px-2 rounded cursor-pointer" onClick={() => onOpenTask(t.ptNo)}>
                  <div className="flex items-center gap-2 min-w-0">
                    <StatusTag label={st.label} color={st.color} />
                    <span className="font-medium truncate">{t.ptTitle}</span>
                    <button type="button" onClick={(e) => { e.stopPropagation(); onOpenProject(t.prNo); }} className="text-xs gw-text-primary hover:underline shrink-0">
                      {t.projectTitle}
                    </button>
                  </div>
                  <span className="text-xs text-[var(--gw-muted)] tabular-nums">{t.dueDate || '기한 없음'}</span>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>
    </div>
  );
}

function TemplatePanel({ currentUser }: { currentUser: PublicUser }) {
  const { notify, confirm } = useFeedback();
  const [templates, setTemplates] = useState<TemplateItem[]>([]);

  const load = useCallback(() => {
    api<{ templates: TemplateItem[] }>('/api/projects/templates').then((r) => setTemplates(r.templates)).catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[18px] font-semibold">프로젝트 템플릿</h1>
        <p className="text-xs text-[var(--gw-muted)] mt-0.5">반복되는 프로젝트 구조를 상대 일자 기준으로 재사용합니다</p>
      </div>
      <SectionCard>
        {templates.length === 0 ? <EmptyState text="등록된 템플릿이 없습니다." /> : (
          <div className="divide-y divide-[var(--gw-row-line)]">
            {templates.map((t) => (
              <div key={t.plNo} className="flex items-center justify-between py-3 text-sm">
                <div>
                  <div className="font-semibold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 gw-text-primary" />
                    {t.plTitle}
                    <StatusTag label={t.shareYn === 'Y' ? '공유' : '개인'} color={t.shareYn === 'Y' ? '#16a34a' : '#64748b'} />
                  </div>
                  <div className="text-xs text-[var(--gw-muted)] mt-0.5">업무 {t.taskCnt}건 · 생성자 {t.userNm} · {t.insertDate.slice(0, 10)}</div>
                </div>
                {(t.userNo === currentUser.userNo || currentUser.userRole === 'A') && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!(await confirm('템플릿을 삭제하시겠습니까?'))) return;
                      await api(`/api/projects/templates/${t.plNo}`, { method: 'DELETE' });
                      notify('삭제했습니다.', 'success');
                      load();
                    }}
                    className="p-1.5 text-red-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
