import { Router } from 'express';
import {
  db,
  getDeptName,
  nextId,
  pushAlert,
  saveDb,
  withLock,
} from '../store.ts';
import type { PrjProject, PrjTask } from '../types.ts';
import { addDays, nowIso, todayStr } from '../dates.ts';
import { type AuthedRequest, requireAuth, requireMenu } from './common.ts';

export const projectRouter = Router();
projectRouter.use('/api/projects', requireAuth, requireMenu('project'));

function canAccessProject(user: NonNullable<AuthedRequest['currentUser']>, p: PrjProject): boolean {
  if (p.deleteFlag === 'Y') return false;
  return user.userRole === 'A' || p.members.includes(user.userNo);
}

function hasCycle(prNo: number, ptNo: number, newPrevNo: number): boolean {
  // Check if following prevNos from newPrevNo reaches ptNo
  const taskMap = new Map<number, PrjTask>();
  for (const t of db.tasks) {
    if (t.prNo === prNo && t.deleteFlag === 'N') taskMap.set(t.ptNo, t);
  }
  const visited = new Set<number>();
  const stack = [newPrevNo];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === ptNo) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const task = taskMap.get(cur);
    if (task) {
      for (const prev of task.prevNos) stack.push(prev);
    }
  }
  return false;
}

function syncProjectChatRoom(project: PrjProject) {
  const room = db.msgRooms.find((r) => r.srcType === 'P' && r.srcNo === project.prNo);
  if (!room) return;
  room.mrTitle = project.prTitle;
  const memberSet = new Set(project.members);
  // Keep members aligned
  db.msgMembers = db.msgMembers.filter((m) => m.mrNo !== room.mrNo || memberSet.has(m.userNo));
  for (const uNo of memberSet) {
    if (!db.msgMembers.some((m) => m.mrNo === room.mrNo && m.userNo === uNo)) {
      db.msgMembers.push({ mrNo: room.mrNo, userNo: uNo, readNo: 0, joinNo: 0, mmRole: uNo === project.userNo ? 'M' : 'N', alertYn: 'Y', pinYn: 'N' });
    }
  }
}

projectRouter.get('/api/projects', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const status = String(req.query.status || '');
  const includeAll = req.query.all === 'Y' && user.userRole === 'A';
  const q = String(req.query.q || '').trim().toLowerCase();

  let list = db.projects.filter((p) => {
    if (p.deleteFlag === 'Y') return false;
    if (!includeAll && !p.members.includes(user.userNo)) return false;
    if (status && p.prStatus !== status) return false;
    if (q && !p.prTitle.toLowerCase().includes(q)) return false;
    return true;
  });
  list.sort((a, b) => b.updateDate.localeCompare(a.updateDate));

  res.json({
    projects: list.map((p) => {
      const pTasks = db.tasks.filter((t) => t.prNo === p.prNo && t.deleteFlag === 'N');
      return {
        ...p,
        memberCount: p.members.length,
        doneCount: pTasks.filter((t) => t.ptStatus === '4').length,
        totalCount: pTasks.length,
      };
    }),
  });
});

projectRouter.get('/api/projects/my-tasks', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const mine = req.query.mine === 'created' ? 'created' : 'assigned';
  const includeDone = req.query.includeDone === 'Y';
  const q = String(req.query.q || '').trim().toLowerCase();

  const tasks = db.tasks
    .filter((t) => {
      if (t.deleteFlag === 'Y') return false;
      const p = db.projects.find((x) => x.prNo === t.prNo && x.deleteFlag === 'N');
      if (!p) return false;
      if (mine === 'assigned' && t.managerNo !== user.userNo) return false;
      if (mine === 'created' && t.userNo !== user.userNo) return false;
      if (!includeDone && t.ptStatus === '4') return false;
      if (q && !t.ptTitle.toLowerCase().includes(q) && !p.prTitle.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))
    .map((t) => ({
      ...t,
      projectTitle: db.projects.find((p) => p.prNo === t.prNo)?.prTitle || '',
      managerNm: db.users.find((u) => u.userNo === t.managerNo)?.userNm || '',
    }));

  res.json({ tasks });
});

projectRouter.get('/api/projects/templates', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const templates = db.templates.filter((t) => t.shareYn === 'Y' || t.userNo === user.userNo || user.userRole === 'A');
  res.json({ templates });
});

projectRouter.post('/api/projects/templates', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const prNo = Number(req.body?.prNo || 0);
  const plTitle = String(req.body?.plTitle || '').trim().slice(0, 100);
  const shareYn: 'Y' | 'N' = req.body?.shareYn === 'Y' ? 'Y' : 'N';
  const p = db.projects.find((x) => x.prNo === prNo && x.deleteFlag === 'N');
  if (!p || !canAccessProject(user, p)) {
    res.status(403).json({ message: '권한이 없습니다.' });
    return;
  }
  if (!plTitle) {
    res.status(400).json({ message: '템플릿 이름을 입력해주세요.' });
    return;
  }
  const baseDateStr = p.startDate || todayStr();
  const baseMs = new Date(`${baseDateStr}T00:00:00`).getTime();
  const offset = (ds?: string) => (ds ? Math.round((new Date(`${ds}T00:00:00`).getTime() - baseMs) / 86400000) : null);

  const ms = db.milestones.filter((m) => m.prNo === prNo);
  const ts = db.tasks.filter((t) => t.prNo === prNo && t.deleteFlag === 'N');
  const created = {
    plNo: nextId('template'),
    plTitle,
    plData: {
      contents: p.prContents,
      durationDays: p.endDate ? offset(p.endDate) || 30 : 30,
      milestones: ms.map((m) => ({ tempId: `m${m.pmNo}`, title: m.pmTitle, offsetDays: offset(m.pmDate) || 0 })),
      tasks: ts.map((t) => ({
        tempId: `t${t.ptNo}`,
        title: t.ptTitle,
        contents: t.ptContents,
        priority: t.ptPriority,
        startOffset: offset(t.startDate),
        dueOffset: offset(t.dueDate),
        planHour: t.planHour,
        parentTempId: t.parentNo ? `t${t.parentNo}` : null,
        milestoneTempId: t.pmNo ? `m${t.pmNo}` : null,
        prevTempIds: t.prevNos.map((pn) => `t${pn}`),
      })),
    },
    taskCnt: ts.length,
    shareYn,
    userNo: user.userNo,
    userNm: user.userNm,
    insertDate: nowIso(),
  };
  db.templates.push(created);
  saveDb();
  res.json({ template: created });
});

projectRouter.delete('/api/projects/templates/:plNo', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const idx = db.templates.findIndex((t) => t.plNo === Number(req.params.plNo));
  if (idx === -1) {
    res.status(404).json({ message: '템플릿을 찾을 수 없습니다.' });
    return;
  }
  if (db.templates[idx].userNo !== user.userNo && user.userRole !== 'A') {
    res.status(403).json({ message: '삭제 권한이 없습니다.' });
    return;
  }
  db.templates.splice(idx, 1);
  saveDb();
  res.json({ ok: true });
});

projectRouter.post('/api/projects', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const prNo = Number(req.body?.prNo || 0);
  const prTitle = String(req.body?.prTitle || '').trim().slice(0, 100);
  const prContents = String(req.body?.prContents || '').slice(0, 5000);
  const prStatus = (['1', '2', '3', '4'].includes(req.body?.prStatus) ? req.body.prStatus : '1') as PrjProject['prStatus'];
  const startDate = req.body?.startDate ? String(req.body.startDate) : undefined;
  const endDate = req.body?.endDate ? String(req.body.endDate) : undefined;
  const membersInput: number[] = Array.isArray(req.body?.members) ? req.body.members.map(Number) : [];
  const templateNo = Number(req.body?.plNo || 0);

  if (!prTitle) {
    res.status(400).json({ message: '프로젝트명을 입력해주세요.' });
    return;
  }
  if (startDate && endDate && endDate < startDate) {
    res.status(400).json({ message: '종료일이 시작일보다 빠를 수 없습니다.' });
    return;
  }

  const now = nowIso();
  if (prNo) {
    const existing = db.projects.find((p) => p.prNo === prNo && p.deleteFlag === 'N');
    if (!existing || (existing.userNo !== user.userNo && user.userRole !== 'A')) {
      res.status(403).json({ message: '수정 권한이 없습니다.' });
      return;
    }
    const members = Array.from(new Set([existing.userNo, ...membersInput])).slice(0, 20);
    existing.prTitle = prTitle;
    existing.prContents = prContents;
    existing.prStatus = prStatus;
    existing.startDate = startDate;
    existing.endDate = endDate;
    existing.members = members;
    existing.updateDate = now;
    // Clear manager on tasks whose assignee was removed
    for (const t of db.tasks) {
      if (t.prNo === prNo && t.managerNo && !members.includes(t.managerNo)) {
        t.managerNo = null;
      }
    }
    syncProjectChatRoom(existing);
    saveDb();
    res.json({ project: existing });
    return;
  }

  const newPrNo = nextId('project');
  const members = Array.from(new Set([user.userNo, ...membersInput])).slice(0, 20);
  const tpl = templateNo ? db.templates.find((t) => t.plNo === templateNo) : undefined;
  const project: PrjProject = {
    prNo: newPrNo,
    prTitle,
    prContents: prContents || tpl?.plData.contents || '',
    prStatus,
    startDate,
    endDate: endDate || (tpl?.plData.durationDays ? addDays(startDate || todayStr(), tpl.plData.durationDays) : undefined),
    userNo: user.userNo,
    userNm: user.userNm,
    members,
    insertDate: now,
    updateDate: now,
    deleteFlag: 'N',
  };
  db.projects.push(project);

  // Spawn tasks & milestones from template if selected
  if (tpl) {
    const base = startDate || todayStr();
    const mMap = new Map<string, number>();
    for (const m of tpl.plData.milestones) {
      const pmNo = nextId('milestone');
      mMap.set(m.tempId, pmNo);
      db.milestones.push({ pmNo, prNo: newPrNo, pmTitle: m.title, pmDate: addDays(base, m.offsetDays), pmDone: 'N' });
    }
    const tMap = new Map<string, number>();
    for (const t of tpl.plData.tasks) {
      const ptNo = nextId('task');
      tMap.set(t.tempId, ptNo);
      db.tasks.push({
        ptNo, prNo: newPrNo, ptTitle: t.title, ptContents: t.contents, ptStatus: '1', ptPriority: t.priority,
        startDate: t.startOffset !== null && t.startOffset !== undefined ? addDays(base, t.startOffset) : undefined,
        dueDate: t.dueOffset !== null && t.dueOffset !== undefined ? addDays(base, t.dueOffset) : undefined,
        planHour: t.planHour, userNo: user.userNo, userNm: user.userNm,
        pmNo: t.milestoneTempId ? mMap.get(t.milestoneTempId) || null : null,
        insertDate: now, updateDate: now, deleteFlag: 'N', prevNos: [], files: [],
      });
    }
    for (const t of tpl.plData.tasks) {
      const newTask = db.tasks.find((x) => x.ptNo === tMap.get(t.tempId));
      if (!newTask) continue;
      if (t.parentTempId && tMap.has(t.parentTempId)) newTask.parentNo = tMap.get(t.parentTempId)!;
      newTask.prevNos = t.prevTempIds.map((pid) => tMap.get(pid)).filter((x): x is number => Boolean(x));
    }
  }

  saveDb();
  res.json({ project });
});

projectRouter.get('/api/projects/:prNo', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const prNo = Number(req.params.prNo);
  const project = db.projects.find((p) => p.prNo === prNo && p.deleteFlag === 'N');
  if (!project || !canAccessProject(user, project)) {
    res.status(403).json({ message: '프로젝트 조회 권한이 없습니다.' });
    return;
  }

  const members = project.members
    .map((uNo) => db.users.find((u) => u.userNo === uNo))
    .filter((u): u is NonNullable<typeof u> => Boolean(u))
    .map((u) => ({ userNo: u.userNo, userNm: u.userNm, deptNm: getDeptName(u.deptNo) }));

  const milestones = db.milestones.filter((m) => m.prNo === prNo).sort((a, b) => a.pmDate.localeCompare(b.pmDate));
  const tasks = db.tasks
    .filter((t) => t.prNo === prNo && t.deleteFlag === 'N')
    .map((t) => ({
      ...t,
      managerNm: db.users.find((u) => u.userNo === t.managerNo)?.userNm || '',
      replyCount: db.taskReplies.filter((r) => r.ptNo === t.ptNo && r.trType === 'R').length,
      spentHour: db.taskTimes.filter((tm) => tm.ptNo === t.ptNo).reduce((s, tm) => s + tm.ttHour, 0),
    }));

  const timeLogs = db.taskTimes.filter((tm) => tasks.some((t) => t.ptNo === tm.ptNo));

  res.json({
    project,
    members,
    milestones,
    tasks,
    timeLogs,
    canManage: project.userNo === user.userNo || user.userRole === 'A',
  });
});

projectRouter.delete('/api/projects/:prNo', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const p = db.projects.find((x) => x.prNo === Number(req.params.prNo) && x.deleteFlag === 'N');
  if (!p || (p.userNo !== user.userNo && user.userRole !== 'A')) {
    res.status(403).json({ message: '삭제 권한이 없습니다.' });
    return;
  }
  p.deleteFlag = 'Y';
  saveDb();
  res.json({ ok: true });
});

// Tasks
projectRouter.get('/api/projects/tasks/:ptNo', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const task = db.tasks.find((t) => t.ptNo === Number(req.params.ptNo) && t.deleteFlag === 'N');
  if (!task) {
    res.status(404).json({ message: '업무를 찾을 수 없습니다.' });
    return;
  }
  const project = db.projects.find((p) => p.prNo === task.prNo && p.deleteFlag === 'N');
  if (!project || !canAccessProject(user, project)) {
    res.status(403).json({ message: '권한이 없습니다.' });
    return;
  }
  const subtasks = db.tasks.filter((t) => t.parentNo === task.ptNo && t.deleteFlag === 'N');
  const successors = db.tasks.filter((t) => t.prNo === task.prNo && t.deleteFlag === 'N' && t.prevNos.includes(task.ptNo));
  const replies = db.taskReplies.filter((r) => r.ptNo === task.ptNo).sort((a, b) => a.insertDate.localeCompare(b.insertDate));
  const times = db.taskTimes.filter((tm) => tm.ptNo === task.ptNo).sort((a, b) => b.ttDate.localeCompare(a.ttDate));
  const projectTasks = db.tasks.filter((t) => t.prNo === task.prNo && t.deleteFlag === 'N').map((t) => ({ ptNo: t.ptNo, ptTitle: t.ptTitle, ptStatus: t.ptStatus, parentNo: t.parentNo }));
  const members = project.members.map((uNo) => ({ userNo: uNo, userNm: db.users.find((u) => u.userNo === uNo)?.userNm || '' }));
  const milestones = db.milestones.filter((m) => m.prNo === task.prNo);

  res.json({ task, project: { prNo: project.prNo, prTitle: project.prTitle }, subtasks, successors, replies, times, projectTasks, members, milestones });
});

projectRouter.post('/api/projects/:prNo/tasks', async (req: AuthedRequest, res) => {
  await withLock(`project:${req.params.prNo}`, () => {
    const user = req.currentUser!;
    const prNo = Number(req.params.prNo);
    const project = db.projects.find((p) => p.prNo === prNo && p.deleteFlag === 'N');
    if (!project || !canAccessProject(user, project)) {
      res.status(403).json({ message: '권한이 없습니다.' });
      return;
    }

    const ptNo = Number(req.body?.ptNo || 0);
    const ptTitle = String(req.body?.ptTitle || '').trim().slice(0, 100);
    const ptContents = String(req.body?.ptContents || '').slice(0, 5000);
    const ptStatus = (['1', '2', '3', '4'].includes(req.body?.ptStatus) ? req.body.ptStatus : '1') as PrjTask['ptStatus'];
    const ptPriority = (['1', '2', '3'].includes(req.body?.ptPriority) ? req.body.ptPriority : '2') as PrjTask['ptPriority'];
    const startDate = req.body?.startDate ? String(req.body.startDate) : undefined;
    const dueDate = req.body?.dueDate ? String(req.body.dueDate) : undefined;
    const managerNo = req.body?.managerNo ? Number(req.body.managerNo) : null;
    const parentNo = req.body?.parentNo ? Number(req.body.parentNo) : null;
    const pmNo = req.body?.pmNo ? Number(req.body.pmNo) : null;
    const planHour = req.body?.planHour !== undefined && req.body?.planHour !== null && req.body?.planHour !== '' ? Number(req.body.planHour) : null;

    if (!ptTitle) {
      res.status(400).json({ message: '업무명을 입력해주세요.' });
      return;
    }
    if (startDate && dueDate && dueDate < startDate) {
      res.status(400).json({ message: '마감일이 시작일보다 빠를 수 없습니다.' });
      return;
    }

    const now = nowIso();
    if (ptNo) {
      const existing = db.tasks.find((t) => t.ptNo === ptNo && t.prNo === prNo && t.deleteFlag === 'N');
      if (!existing) {
        res.status(404).json({ message: '업무를 찾을 수 없습니다.' });
        return;
      }
      if (parentNo) {
        const hasSubs = db.tasks.some((t) => t.parentNo === ptNo && t.deleteFlag === 'N');
        if (hasSubs) {
          res.status(400).json({ message: '하위 업무가 있는 업무는 다른 업무의 하위로 넣을 수 없습니다.' });
          return;
        }
      }

      const logChange = (label: string, oldVal: string, newVal: string) => {
        if (oldVal !== newVal) {
          db.taskReplies.push({
            trNo: nextId('taskReply'), ptNo, userNo: user.userNo, userNm: user.userNm,
            trType: 'L', trContents: `${label}: ${oldVal || '없음'} → ${newVal || '없음'}`, insertDate: now,
          });
        }
      };

      const statusLabels: Record<string, string> = { '1': '할 일', '2': '진행 중', '3': '검토', '4': '완료' };
      const prioLabels: Record<string, string> = { '1': '낮음', '2': '보통', '3': '높음' };
      const oldMgr = db.users.find((u) => u.userNo === existing.managerNo)?.userNm || '';
      const newMgr = db.users.find((u) => u.userNo === managerNo)?.userNm || '';

      logChange('업무명', existing.ptTitle, ptTitle);
      logChange('단계', statusLabels[existing.ptStatus], statusLabels[ptStatus]);
      logChange('우선순위', prioLabels[existing.ptPriority], prioLabels[ptPriority]);
      logChange('담당자', oldMgr, newMgr);
      logChange('시작일', existing.startDate || '', startDate || '');
      logChange('마감일', existing.dueDate || '', dueDate || '');
      if ((existing.ptContents || '') !== ptContents) {
        db.taskReplies.push({ trNo: nextId('taskReply'), ptNo, userNo: user.userNo, userNm: user.userNm, trType: 'L', trContents: '설명을 수정했습니다.', insertDate: now });
      }

      const becameDone = existing.ptStatus !== '4' && ptStatus === '4';
      const mgrChanged = existing.managerNo !== managerNo && managerNo && managerNo !== user.userNo;

      Object.assign(existing, { ptTitle, ptContents, ptStatus, ptPriority, startDate, dueDate, managerNo, parentNo, pmNo, planHour, updateDate: now });
      project.updateDate = now;

      if (mgrChanged) {
        pushAlert(managerNo!, '업무', `담당 업무로 지정되었습니다: ${ptTitle}`, `taskRead:${ptNo}`, user.userNo, user.userNm);
      }
      if (becameDone) {
        if (existing.userNo !== user.userNo) {
          pushAlert(existing.userNo, '업무', `업무가 완료되었습니다: ${ptTitle}`, `taskRead:${ptNo}`, user.userNo, user.userNm);
        }
        // Notify successors if all predecessors are now done
        for (const succ of db.tasks.filter((t) => t.prNo === prNo && t.deleteFlag === 'N' && t.prevNos.includes(ptNo))) {
          const allDone = succ.prevNos.every((pid) => db.tasks.find((x) => x.ptNo === pid)?.ptStatus === '4');
          if (allDone && succ.managerNo && succ.managerNo !== user.userNo) {
            pushAlert(succ.managerNo, '업무', `선행 업무가 끝나서 시작할 수 있습니다: ${succ.ptTitle}`, `taskRead:${succ.ptNo}`, user.userNo, user.userNm);
          }
        }
      }
      saveDb();
      res.json({ task: existing });
      return;
    }

    const newPtNo = nextId('task');
    const created: PrjTask = {
      ptNo: newPtNo, prNo, ptTitle, ptContents, ptStatus, ptPriority, startDate, dueDate, managerNo,
      userNo: user.userNo, userNm: user.userNm, parentNo, pmNo, planHour,
      insertDate: now, updateDate: now, deleteFlag: 'N', prevNos: [], files: [],
    };
    db.tasks.push(created);
    db.taskReplies.push({ trNo: nextId('taskReply'), ptNo: newPtNo, userNo: user.userNo, userNm: user.userNm, trType: 'L', trContents: '업무를 등록했습니다.', insertDate: now });
    project.updateDate = now;
    if (managerNo && managerNo !== user.userNo) {
      pushAlert(managerNo, '업무', `담당 업무로 지정되었습니다: ${ptTitle}`, `taskRead:${newPtNo}`, user.userNo, user.userNm);
    }
    saveDb();
    res.json({ task: created });
  });
});

projectRouter.post('/api/projects/tasks/:ptNo/move', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const task = db.tasks.find((t) => t.ptNo === Number(req.params.ptNo) && t.deleteFlag === 'N');
  if (!task) {
    res.status(404).json({ message: '업무를 찾을 수 없습니다.' });
    return;
  }
  const project = db.projects.find((p) => p.prNo === task.prNo && p.deleteFlag === 'N');
  if (!project || !canAccessProject(user, project)) {
    res.status(403).json({ message: '권한이 없습니다.' });
    return;
  }
  const ptStatus = (['1', '2', '3', '4'].includes(req.body?.ptStatus) ? req.body.ptStatus : task.ptStatus) as PrjTask['ptStatus'];
  const statusLabels: Record<string, string> = { '1': '할 일', '2': '진행 중', '3': '검토', '4': '완료' };
  if (task.ptStatus !== ptStatus) {
    db.taskReplies.push({
      trNo: nextId('taskReply'), ptNo: task.ptNo, userNo: user.userNo, userNm: user.userNm,
      trType: 'L', trContents: `단계: ${statusLabels[task.ptStatus]} → ${statusLabels[ptStatus]}`, insertDate: nowIso(),
    });
    task.ptStatus = ptStatus;
    task.updateDate = nowIso();
    project.updateDate = nowIso();
    saveDb();
  }
  res.json({ task });
});

projectRouter.delete('/api/projects/tasks/:ptNo', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const task = db.tasks.find((t) => t.ptNo === Number(req.params.ptNo) && t.deleteFlag === 'N');
  if (!task) {
    res.status(404).json({ message: '업무를 찾을 수 없습니다.' });
    return;
  }
  const project = db.projects.find((p) => p.prNo === task.prNo && p.deleteFlag === 'N');
  if (!project || !canAccessProject(user, project)) {
    res.status(403).json({ message: '권한이 없습니다.' });
    return;
  }
  task.deleteFlag = 'Y';
  // Unlink subtasks and predecessor references
  for (const t of db.tasks) {
    if (t.parentNo === task.ptNo) t.parentNo = null;
    t.prevNos = t.prevNos.filter((id) => id !== task.ptNo);
  }
  saveDb();
  res.json({ ok: true });
});

projectRouter.post('/api/projects/tasks/:ptNo/links', async (req: AuthedRequest, res) => {
  await withLock('taskLinks', () => {
    const task = db.tasks.find((t) => t.ptNo === Number(req.params.ptNo) && t.deleteFlag === 'N');
    const prevNo = Number(req.body?.prevNo || 0);
    if (!task || !prevNo || task.ptNo === prevNo) {
      res.status(400).json({ message: '올바른 선행 업무를 선택해주세요.' });
      return;
    }
    const prevTask = db.tasks.find((t) => t.ptNo === prevNo && t.prNo === task.prNo && t.deleteFlag === 'N');
    if (!prevTask) {
      res.status(404).json({ message: '같은 프로젝트의 업무만 연결할 수 있습니다.' });
      return;
    }
    if (task.parentNo === prevNo || prevTask.parentNo === task.ptNo) {
      res.status(400).json({ message: '상위·하위 관계인 업무는 선행 업무로 연결할 수 없습니다.' });
      return;
    }
    if (hasCycle(task.prNo, task.ptNo, prevNo)) {
      res.status(400).json({ message: '서로 기다리게 되므로 연결할 수 없습니다.' });
      return;
    }
    if (!task.prevNos.includes(prevNo)) {
      task.prevNos.push(prevNo);
      db.taskReplies.push({
        trNo: nextId('taskReply'), ptNo: task.ptNo, userNo: req.currentUser!.userNo, userNm: req.currentUser!.userNm,
        trType: 'L', trContents: `선행 업무 추가: ${prevTask.ptTitle}`, insertDate: nowIso(),
      });
      saveDb();
    }
    res.json({ prevNos: task.prevNos });
  });
});

projectRouter.delete('/api/projects/tasks/:ptNo/links/:prevNo', (req: AuthedRequest, res) => {
  const task = db.tasks.find((t) => t.ptNo === Number(req.params.ptNo) && t.deleteFlag === 'N');
  if (task) {
    task.prevNos = task.prevNos.filter((id) => id !== Number(req.params.prevNo));
    saveDb();
  }
  res.json({ ok: true });
});

projectRouter.post('/api/projects/tasks/:ptNo/replies', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const task = db.tasks.find((t) => t.ptNo === Number(req.params.ptNo) && t.deleteFlag === 'N');
  const text = String(req.body?.trContents || '').trim().slice(0, 1000);
  if (!task || !text) {
    res.status(400).json({ message: '댓글 내용을 입력해주세요.' });
    return;
  }
  const reply = { trNo: nextId('taskReply'), ptNo: task.ptNo, userNo: user.userNo, userNm: user.userNm, trType: 'R' as const, trContents: text, insertDate: nowIso() };
  db.taskReplies.push(reply);
  if (task.managerNo && task.managerNo !== user.userNo) {
    pushAlert(task.managerNo, '업무', `${user.userNm}님의 댓글: ${task.ptTitle}`, `taskRead:${task.ptNo}`, user.userNo, user.userNm);
  }
  saveDb();
  res.json({ reply });
});

projectRouter.post('/api/projects/tasks/:ptNo/times', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const task = db.tasks.find((t) => t.ptNo === Number(req.params.ptNo) && t.deleteFlag === 'N');
  const ttDate = String(req.body?.ttDate || todayStr());
  const ttHour = Number(req.body?.ttHour || 0);
  const ttMemo = String(req.body?.ttMemo || '').slice(0, 200);
  if (!task || ttHour < 0.25 || ttHour > 24 || ttDate > todayStr()) {
    res.status(400).json({ message: '오늘 이전 날짜와 0.25~24시간 범위로 입력해주세요.' });
    return;
  }
  const dayTotal = db.taskTimes.filter((tm) => tm.userNo === user.userNo && tm.ttDate === ttDate).reduce((s, tm) => s + tm.ttHour, 0);
  if (dayTotal + ttHour > 24) {
    res.status(400).json({ message: `하루 투입 시간은 모든 프로젝트를 합쳐 24시간을 넘을 수 없습니다 (현재 ${dayTotal}시간).` });
    return;
  }
  const entry = { ttNo: nextId('taskTime'), ptNo: task.ptNo, userNo: user.userNo, userNm: user.userNm, ttDate, ttHour, ttMemo, insertDate: nowIso() };
  db.taskTimes.push(entry);
  saveDb();
  res.json({ entry });
});

projectRouter.delete('/api/projects/times/:ttNo', (req: AuthedRequest, res) => {
  const idx = db.taskTimes.findIndex((tm) => tm.ttNo === Number(req.params.ttNo) && tm.userNo === req.currentUser!.userNo);
  if (idx !== -1) {
    db.taskTimes.splice(idx, 1);
    saveDb();
  }
  res.json({ ok: true });
});

projectRouter.post('/api/projects/:prNo/milestones', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const prNo = Number(req.params.prNo);
  const p = db.projects.find((x) => x.prNo === prNo && x.deleteFlag === 'N');
  if (!p || (p.userNo !== user.userNo && user.userRole !== 'A')) {
    res.status(403).json({ message: '권한이 없습니다.' });
    return;
  }
  const pmNo = Number(req.body?.pmNo || 0);
  const pmTitle = String(req.body?.pmTitle || '').trim().slice(0, 100);
  const pmDate = String(req.body?.pmDate || '');
  const pmDone: 'Y' | 'N' = req.body?.pmDone === 'Y' ? 'Y' : 'N';
  if (!pmTitle || !pmDate) {
    res.status(400).json({ message: '마일스톤 이름과 목표일을 입력해주세요.' });
    return;
  }
  if (pmNo) {
    const existing = db.milestones.find((m) => m.pmNo === pmNo && m.prNo === prNo);
    if (existing) {
      Object.assign(existing, { pmTitle, pmDate, pmDone });
      saveDb();
      res.json({ milestone: existing });
      return;
    }
  }
  const created = { pmNo: nextId('milestone'), prNo, pmTitle, pmDate, pmDone };
  db.milestones.push(created);
  saveDb();
  res.json({ milestone: created });
});

projectRouter.delete('/api/projects/milestones/:pmNo', (req: AuthedRequest, res) => {
  const pmNo = Number(req.params.pmNo);
  const ms = db.milestones.find((m) => m.pmNo === pmNo);
  if (ms) {
    const p = db.projects.find((x) => x.prNo === ms.prNo);
    if (!p || (p.userNo !== req.currentUser!.userNo && req.currentUser!.userRole !== 'A')) {
      res.status(403).json({ message: '권한이 없습니다.' });
      return;
    }
    db.milestones = db.milestones.filter((m) => m.pmNo !== pmNo);
    for (const t of db.tasks) {
      if (t.pmNo === pmNo) t.pmNo = null;
    }
    saveDb();
  }
  res.json({ ok: true });
});
