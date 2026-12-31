import { Router } from 'express';
import {
  addAudit,
  db,
  getDeptName,
  getPosName,
  getSubDeptIds,
  hasAdminPerm,
  nextId,
  pushAlert,
  saveDb,
} from '../store.ts';
import {
  calcBaseAnnualLeave,
  calcWorkMinutes,
  extractHHMM,
  getHolidayForDate,
  getMondayStr,
  isOffDay,
  nowIso,
  todayStr,
} from '../dates.ts';
import { type AuthedRequest, getClientIp, requireAdminOrPerm, requireAuth, requireMenu } from './common.ts';

export const attendRouter = Router();

function getWorkConfig() {
  return {
    start: db.config['work.start'] || '09:00',
    end: db.config['work.end'] || '18:00',
    breakMin: Number(db.config['work.break'] || 60),
  };
}

function getLeaveForDate(userNo: number, dateStr: string) {
  return db.atdLeaves.find(
    (l) => l.userNo === userNo && l.alType === 'U' && l.startDate && l.endDate && dateStr >= l.startDate && dateStr <= l.endDate
  );
}

// Clock In / Clock Out
attendRouter.post('/api/attend/clock', requireAuth, requireMenu('attend'), (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const type = req.body?.type === 'end' ? 'end' : 'start';
  const today = todayStr();
  const now = nowIso();
  const ip = getClientIp(req);

  let rec = db.atdWorks.find((w) => w.userNo === user.userNo && w.awDate === today);
  if (type === 'start') {
    if (rec?.startTime) {
      res.status(400).json({ message: '오늘 이미 출근 기록이 있습니다.' });
      return;
    }
    if (!rec) {
      rec = { userNo: user.userNo, awDate: today, startTime: now, startIp: ip };
      db.atdWorks.push(rec);
    } else {
      rec.startTime = now;
      rec.startIp = ip;
    }
  } else {
    if (!rec) {
      rec = { userNo: user.userNo, awDate: today, endTime: now, endIp: ip };
      db.atdWorks.push(rec);
    } else {
      rec.endTime = now;
      rec.endIp = ip;
    }
  }
  saveDb();
  res.json({ record: rec, serverTime: now });
});

// Monthly personal attendance
attendRouter.get('/api/attend/month', requireAuth, requireMenu('attend'), (req: AuthedRequest, res) => {
  const viewer = req.currentUser!;
  const month = String(req.query.month || todayStr().slice(0, 7)); // YYYY-MM
  const targetUserNo = Number(req.query.userNo || viewer.userNo);

  if (targetUserNo !== viewer.userNo) {
    const target = db.users.find((u) => u.userNo === targetUserNo);
    const allowedSubDepts = viewer.userRole === 'M' ? getSubDeptIds(viewer.deptNo) : [];
    const canView =
      hasAdminPerm(viewer, 'T') || (viewer.userRole === 'M' && target && allowedSubDepts.includes(target.deptNo));
    if (!canView) {
      res.status(403).json({ message: '조회 권한이 없습니다.' });
      return;
    }
  }

  const targetUser = db.users.find((u) => u.userNo === targetUserNo);
  const { start, end, breakMin } = getWorkConfig();
  const [y, m] = month.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const today = todayStr();
  const nowHHMM = nowIso().slice(11, 16);

  // Build weekly cumulative totals
  const weekTotals: Record<string, number> = {};
  for (const w of db.atdWorks) {
    if (w.userNo !== targetUserNo) continue;
    const wk = getMondayStr(w.awDate);
    weekTotals[wk] = (weekTotals[wk] || 0) + calcWorkMinutes(w.startTime, w.endTime, breakMin);
  }

  const rows = [];
  let workDays = 0;
  let totalMin = 0;
  let lateCount = 0;
  let earlyCount = 0;
  let missingCount = 0;

  for (let d = 1; d <= lastDay; d++) {
    const ds = `${month}-${String(d).padStart(2, '0')}`;
    const hol = getHolidayForDate(ds, db.holidays);
    const off = isOffDay(ds, db.holidays);
    const rec = db.atdWorks.find((w) => w.userNo === targetUserNo && w.awDate === ds);
    const lv = getLeaveForDate(targetUserNo, ds);
    const workedMin = calcWorkMinutes(rec?.startTime, rec?.endTime, breakMin);
    const stHHMM = extractHHMM(rec?.startTime);
    const enHHMM = extractHHMM(rec?.endTime);

    const statuses: string[] = [];
    if (lv) statuses.push(lv.leaveKind || '휴가');

    const fullLeave = lv && (!lv.leaveKind || lv.leaveKind === '연차' || lv.leaveKind === '병가' || lv.leaveKind === '경조' || lv.leaveKind === '공가');
    if (rec?.startTime) {
      workDays++;
      totalMin += workedMin;
      if (!off && !fullLeave && lv?.leaveKind !== '오전 반차' && stHHMM > start) {
        statuses.push('지각');
        lateCount++;
      }
      if (rec.endTime && !off && !fullLeave && lv?.leaveKind !== '오후 반차') {
        const overnight = rec.endTime.slice(0, 10) > ds;
        if (!overnight && enHHMM < end) {
          statuses.push('조퇴');
          earlyCount++;
        }
      }
    } else if (!off && !lv && (ds < today || (ds === today && nowHHMM > start))) {
      statuses.push('기록 없음');
      missingCount++;
    }

    rows.push({
      date: ds,
      dow: new Date(`${ds}T00:00:00`).getDay(),
      holiday: hol?.shTitle || '',
      isOff: off,
      startTime: rec?.startTime || '',
      endTime: rec?.endTime || '',
      workedMin,
      weekMin: weekTotals[getMondayStr(ds)] || 0,
      statuses,
      memo: rec?.awMemo || '',
      editNm: rec?.editNm || '',
    });
  }

  res.json({
    user: targetUser ? { userNo: targetUser.userNo, userNm: targetUser.userNm, deptNm: getDeptName(targetUser.deptNo) } : null,
    month,
    config: { start, end, breakMin },
    summary: { workDays, totalMin, lateCount, earlyCount, missingCount },
    rows,
  });
});

// Team attendance
attendRouter.get('/api/attend/team', requireAuth, requireMenu('attend'), (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const isFullAdmin = hasAdminPerm(user, 'T');
  if (!isFullAdmin && user.userRole !== 'M') {
    res.status(403).json({ message: '부서장과 관리자만 조회할 수 있습니다.' });
    return;
  }
  const date = String(req.query.date || todayStr());
  const filterDept = Number(req.query.deptNo || 0);
  const { start, end, breakMin } = getWorkConfig();

  const allowedDepts = isFullAdmin ? (filterDept ? getSubDeptIds(filterDept) : null) : getSubDeptIds(user.deptNo);
  const members = db.users.filter(
    (u) => u.deleteFlag !== 'Y' && u.userStatus === 'A' && (!allowedDepts || allowedDepts.includes(u.deptNo))
  );

  const off = isOffDay(date, db.holidays);
  let workingCount = 0;
  let leaveCount = 0;
  let lateCount = 0;
  let missingCount = 0;

  const rows = members.map((m) => {
    const rec = db.atdWorks.find((w) => w.userNo === m.userNo && w.awDate === date);
    const lv = getLeaveForDate(m.userNo, date);
    const stHHMM = extractHHMM(rec?.startTime);
    const enHHMM = extractHHMM(rec?.endTime);
    let state = '미출근';
    if (lv) {
      state = lv.leaveKind || '휴가';
      leaveCount++;
    }
    if (rec?.startTime) {
      workingCount++;
      if (!off && lv?.leaveKind !== '오전 반차' && stHHMM > start) {
        state = '지각';
        lateCount++;
      } else if (!rec.endTime) {
        state = '근무 중';
      } else if (!off && lv?.leaveKind !== '오후 반차' && enHHMM < end && rec.endTime.slice(0, 10) === date) {
        state = '조퇴';
      } else {
        state = '퇴근';
      }
    } else if (!off && !lv && date <= todayStr()) {
      state = '기록 없음';
      missingCount++;
    }
    return {
      userNo: m.userNo,
      userNm: m.userNm,
      deptNm: getDeptName(m.deptNo),
      posNm: getPosName(m.userPos),
      startTime: rec?.startTime || '',
      endTime: rec?.endTime || '',
      startIp: rec?.startIp || '',
      endIp: rec?.endIp || '',
      workedMin: calcWorkMinutes(rec?.startTime, rec?.endTime, breakMin),
      state,
      memo: rec?.awMemo || '',
      canEdit: isFullAdmin || m.userNo !== user.userNo,
    };
  });

  res.json({
    date,
    summary: { total: members.length, workingCount, leaveCount, lateCount, missingCount },
    rows,
  });
});

attendRouter.post('/api/attend/edit', requireAuth, requireMenu('attend'), (req: AuthedRequest, res) => {
  const actor = req.currentUser!;
  const isFullAdmin = hasAdminPerm(actor, 'T');
  if (!isFullAdmin && actor.userRole !== 'M') {
    res.status(403).json({ message: '정정 권한이 없습니다.' });
    return;
  }
  const targetUserNo = Number(req.body?.userNo || 0);
  const awDate = String(req.body?.awDate || '');
  const startHHMM = String(req.body?.startTime || '').trim();
  const endHHMM = String(req.body?.endTime || '').trim();
  const reason = String(req.body?.reason || '').trim().slice(0, 200);

  if (!targetUserNo || !awDate || !reason) {
    res.status(400).json({ message: '대상, 날짜, 정정 사유를 모두 입력해주세요.' });
    return;
  }
  if (awDate > todayStr()) {
    res.status(400).json({ message: '미래 날짜는 정정할 수 없습니다.' });
    return;
  }
  if (!isFullAdmin && targetUserNo === actor.userNo) {
    res.status(403).json({ message: '부서장은 본인 근태를 정정할 수 없습니다.' });
    return;
  }

  let rec = db.atdWorks.find((w) => w.userNo === targetUserNo && w.awDate === awDate);
  if (!rec) {
    rec = { userNo: targetUserNo, awDate };
    db.atdWorks.push(rec);
  }
  if (startHHMM) rec.startTime = `${awDate} ${startHHMM}:00`;
  if (endHHMM) {
    const endDate = startHHMM && endHHMM < startHHMM ? new Date(new Date(`${awDate}T00:00:00`).getTime() + 86400000).toISOString().slice(0, 10) : awDate;
    rec.endTime = `${endDate} ${endHHMM}:00`;
  }
  rec.awMemo = reason;
  rec.editNo = actor.userNo;
  rec.editNm = actor.userNm;
  rec.editDate = nowIso();

  addAudit(actor.userNo, actor.userNm, '관리', `근태 정정 (대상:${targetUserNo}, ${awDate}, ${reason})`, getClientIp(req));
  pushAlert(targetUserNo, '근태', `근태가 정정되었습니다 (${awDate}): ${reason}`, 'attendList', actor.userNo, actor.userNm);
  saveDb();
  res.json({ record: rec });
});

// Leave status
attendRouter.get('/api/leave', requireAuth, requireMenu('attend'), (req: AuthedRequest, res) => {
  const viewer = req.currentUser!;
  const year = Number(req.query.year || new Date().getFullYear());
  const targetUserNo = Number(req.query.userNo || viewer.userNo);
  const targetUser = db.users.find((u) => u.userNo === targetUserNo);
  if (!targetUser) {
    res.status(404).json({ message: '사용자를 찾을 수 없습니다.' });
    return;
  }
  if (targetUserNo !== viewer.userNo) {
    const canView =
      hasAdminPerm(viewer, 'T') || (viewer.userRole === 'M' && getSubDeptIds(viewer.deptNo).includes(targetUser.deptNo));
    if (!canView) {
      res.status(403).json({ message: '조회 권한이 없습니다.' });
      return;
    }
  }
  const base = calcBaseAnnualLeave(targetUser.hireDate, year);
  const items = db.atdLeaves.filter((l) => l.userNo === targetUserNo && l.alYear === year).sort((a, b) => b.insertDate.localeCompare(a.insertDate));
  const adjust = items.filter((l) => l.alType === 'G').reduce((s, l) => s + l.alDays, 0);
  const used = items.filter((l) => l.alType === 'U').reduce((s, l) => s + Math.abs(l.alDays), 0);

  res.json({
    year,
    user: { userNo: targetUser.userNo, userNm: targetUser.userNm, deptNm: getDeptName(targetUser.deptNo), hireDate: targetUser.hireDate || '' },
    summary: { base, adjust, used, remain: Math.round((base + adjust - used) * 10) / 10 },
    items,
  });
});

// Admin Leave Management
attendRouter.get('/api/admin/leaves', requireAuth, requireAdminOrPerm('T'), (req, res) => {
  const year = Number(req.query.year || new Date().getFullYear());
  const deptNo = Number(req.query.deptNo || 0);
  const q = String(req.query.q || '').trim().toLowerCase();
  const allowedDepts = deptNo ? getSubDeptIds(deptNo) : null;

  const list = db.users
    .filter((u) => {
      if (u.deleteFlag === 'Y' || u.userStatus !== 'A') return false;
      if (allowedDepts && !allowedDepts.includes(u.deptNo)) return false;
      if (q && !u.userNm.toLowerCase().includes(q) && !getDeptName(u.deptNo).toLowerCase().includes(q)) return false;
      return true;
    })
    .map((u) => {
      const base = calcBaseAnnualLeave(u.hireDate, year);
      const items = db.atdLeaves.filter((l) => l.userNo === u.userNo && l.alYear === year);
      const adjust = items.filter((l) => l.alType === 'G').reduce((s, l) => s + l.alDays, 0);
      const used = items.filter((l) => l.alType === 'U').reduce((s, l) => s + Math.abs(l.alDays), 0);
      return {
        userNo: u.userNo,
        userNm: u.userNm,
        deptNm: getDeptName(u.deptNo),
        posNm: getPosName(u.userPos),
        hireDate: u.hireDate || '',
        base,
        adjust,
        used,
        remain: Math.round((base + adjust - used) * 10) / 10,
      };
    });

  res.json({ year, workConfig: getWorkConfig(), list });
});

attendRouter.post('/api/admin/leaves/adjust', requireAuth, requireAdminOrPerm('T'), (req: AuthedRequest, res) => {
  const actor = req.currentUser!;
  const userNos: number[] = Array.isArray(req.body?.userNos) ? req.body.userNos.map(Number) : [];
  const alYear = Number(req.body?.alYear || new Date().getFullYear());
  const alDays = Number(req.body?.alDays || 0);
  const alReason = String(req.body?.alReason || '').trim().slice(0, 200);

  if (userNos.length === 0 || !alDays || Math.abs(alDays * 2 - Math.round(alDays * 2)) > 1e-6 || !alReason) {
    res.status(400).json({ message: '대상 직원, 0.5일 단위의 조정 일수, 사유를 입력해주세요.' });
    return;
  }

  const now = nowIso();
  for (const uNo of userNos) {
    db.atdLeaves.push({
      alNo: nextId('leave'),
      userNo: uNo,
      alYear,
      alType: 'G',
      alDays,
      alReason,
      adminNo: actor.userNo,
      adminNm: actor.userNm,
      insertDate: now,
    });
    pushAlert(uNo, '근태', `연차 ${alDays > 0 ? `+${alDays}` : alDays}일 조정: ${alReason}`, 'leaveList', actor.userNo, actor.userNm);
  }
  addAudit(actor.userNo, actor.userNm, '관리', `연차 조정 (${userNos.length}명, ${alDays}일, ${alReason})`, getClientIp(req));
  saveDb();
  res.json({ ok: true });
});

attendRouter.post('/api/admin/attend/config', requireAuth, requireAdminOrPerm('T'), (req: AuthedRequest, res) => {
  const start = String(req.body?.start || '09:00');
  const end = String(req.body?.end || '18:00');
  const breakMin = Math.max(0, Math.min(240, Number(req.body?.breakMin ?? 60)));
  db.config['work.start'] = start;
  db.config['work.end'] = end;
  db.config['work.break'] = String(breakMin);
  addAudit(req.currentUser!.userNo, req.currentUser!.userNm, '관리', `근무시간 설정 변경 (${start}~${end}, 휴게 ${breakMin}분)`, getClientIp(req));
  saveDb();
  res.json({ config: getWorkConfig() });
});
