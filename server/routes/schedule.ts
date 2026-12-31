import { Router } from 'express';
import {
  db,
  nextId,
  pushAlert,
  saveDb,
  withLock,
} from '../store.ts';
import type { SchSchedule } from '../types.ts';
import { addDays, nowIso, parseDate, todayStr } from '../dates.ts';
import { randomToken } from '../crypto.ts';
import { type AuthedRequest, requireAdminOrPerm, requireAuth, requireMenu } from './common.ts';

export const scheduleRouter = Router();

function expandOccurrences(s: SchSchedule, fromDate: string, toDate: string): Array<{ date: string; endDate: string }> {
  if (s.ssRepeatType === '1') {
    if (s.ssEndDate < fromDate || s.ssStartDate > toDate) return [];
    if (s.exceptions.includes(s.ssStartDate)) return [];
    return [{ date: s.ssStartDate, endDate: s.ssEndDate }];
  }
  const results: Array<{ date: string; endDate: string }> = [];
  const durationDays = Math.max(0, Math.round((parseDate(s.ssEndDate).getTime() - parseDate(s.ssStartDate).getTime()) / 86400000));
  const repeatEnd = s.ssRepeatEnd && s.ssRepeatEnd < toDate ? s.ssRepeatEnd : toDate;
  const maxIter = 2000;
  let iter = 0;

  let cur = s.ssStartDate;
  const weekDays = s.ssRepeatOption ? s.ssRepeatOption.split(',').map(Number) : [parseDate(s.ssStartDate).getDay()];
  const monthDay = Number(s.ssRepeatOption || parseDate(s.ssStartDate).getDate());

  while (cur <= repeatEnd && iter < maxIter) {
    iter++;
    let match = false;
    const dt = parseDate(cur);
    if (s.ssRepeatType === '4') match = true;
    else if (s.ssRepeatType === '2') match = weekDays.includes(dt.getDay());
    else if (s.ssRepeatType === '3') {
      const lastDay = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
      match = dt.getDate() === Math.min(monthDay, lastDay);
    } else if (s.ssRepeatType === '5') {
      const orig = parseDate(s.ssStartDate);
      match = dt.getMonth() === orig.getMonth() && dt.getDate() === orig.getDate();
    }

    if (match && !s.exceptions.includes(cur)) {
      const occEnd = addDays(cur, durationDays);
      if (occEnd >= fromDate && cur <= toDate) {
        results.push({ date: cur, endDate: occEnd });
      }
    }
    cur = addDays(cur, 1);
  }
  return results;
}

function canViewSchedule(user: NonNullable<AuthedRequest['currentUser']>, s: SchSchedule): boolean {
  if (s.deleteFlag === 'Y') return false;
  if (s.attendees.some((a) => a.userNo === user.userNo && a.saStatus === '2')) return false; // declined
  if (user.userRole === 'A') return true;
  if (s.userNo === user.userNo) return true;
  if (s.attendees.some((a) => a.userNo === user.userNo)) return true;
  if (s.ssIsOpen === 'Y') return true;
  if (s.ssIsOpen === 'D' && s.deptNo === user.deptNo) return true;
  return false;
}

// Public iCalendar feed authenticated by secret key
scheduleRouter.get('/api/schedule/feed', (req, res) => {
  const key = String(req.query.key || '');
  if (!key || key.length < 16) {
    res.status(404).end();
    return;
  }
  const user = db.users.find((u) => u.deleteFlag !== 'Y' && u.userStatus === 'A' && u.icalKey === key);
  if (!user) {
    res.status(404).end();
    return;
  }
  const from = addDays(todayStr(), -180);
  const to = addDays(todayStr(), 365);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Groupware9-G//Calendar//KO',
    'CALSCALE:GREGORIAN',
  ];
  for (const s of db.schedules) {
    if (!canViewSchedule(user, s)) continue;
    for (const occ of expandOccurrences(s, from, to)) {
      const ds = occ.date.replace(/-/g, '');
      const de = occ.endDate.replace(/-/g, '');
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:gw9-${s.ssNo}-${ds}@groupware9.local`);
      lines.push(`SUMMARY:${s.ssTitle.replace(/\n/g, ' ')}`);
      if (s.ssAllDay === 'Y') {
        lines.push(`DTSTART;VALUE=DATE:${ds}`);
        lines.push(`DTEND;VALUE=DATE:${addDays(occ.endDate, 1).replace(/-/g, '')}`);
      } else {
        lines.push(`DTSTART:${ds}T${s.ssStartHour}${s.ssStartMinute}00`);
        lines.push(`DTEND:${de}T${s.ssEndHour}${s.ssEndMinute}00`);
      }
      if (s.ssPlace) lines.push(`LOCATION:${s.ssPlace.replace(/\n/g, ' ')}`);
      lines.push('END:VEVENT');
    }
  }
  lines.push('END:VCALENDAR');
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.send(lines.join('\r\n'));
});

// Holidays
scheduleRouter.get('/api/holidays', requireAuth, (req, res) => {
  const year = Number(req.query.year || 0);
  const list = db.holidays.filter((h) => h.deleteFlag !== 'Y' && (!year || !h.shYear || h.shYear === year));
  list.sort((a, b) => a.shMonth - b.shMonth || a.shDate - b.shDate);
  res.json({ holidays: list });
});

scheduleRouter.post('/api/admin/holidays', requireAuth, requireAdminOrPerm('R'), (req, res) => {
  const shNo = Number(req.body?.shNo || 0);
  const shTitle = String(req.body?.shTitle || '').trim().slice(0, 30);
  const shMonth = Number(req.body?.shMonth || 0);
  const shDate = Number(req.body?.shDate || 0);
  const shColor: 'RED' | 'GREEN' = req.body?.shColor === 'GREEN' ? 'GREEN' : 'RED';
  const every = req.body?.every === 'Y';
  const shYear = every ? undefined : Number(req.body?.shYear || new Date().getFullYear());

  if (!shTitle || shMonth < 1 || shMonth > 12 || shDate < 1 || shDate > 31) {
    res.status(400).json({ message: '올바른 공휴일 정보를 입력해주세요.' });
    return;
  }

  if (shNo) {
    const existing = db.holidays.find((h) => h.shNo === shNo);
    if (existing) {
      existing.shTitle = shTitle;
      existing.shMonth = shMonth;
      existing.shDate = shDate;
      existing.shColor = shColor;
      existing.shYear = shYear;
      saveDb();
      res.json({ holiday: existing });
      return;
    }
  }
  const created = { shNo: nextId('holiday'), shTitle, shMonth, shDate, shColor, deleteFlag: 'N' as const, shYear };
  db.holidays.push(created);
  saveDb();
  res.json({ holiday: created });
});

scheduleRouter.delete('/api/admin/holidays/:shNo', requireAuth, requireAdminOrPerm('R'), (req, res) => {
  const h = db.holidays.find((x) => x.shNo === Number(req.params.shNo));
  if (h) {
    h.deleteFlag = 'Y';
    saveDb();
  }
  res.json({ ok: true });
});

// Schedules
scheduleRouter.get('/api/schedules', requireAuth, requireMenu('schedule'), (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const from = String(req.query.from || addDays(todayStr(), -40));
  const to = String(req.query.to || addDays(todayStr(), 45));
  const scope = String(req.query.scope || 'ALL'); // ALL | Y | D | N

  const events = [];
  for (const s of db.schedules) {
    if (!canViewSchedule(user, s)) continue;
    if (scope !== 'ALL' && s.ssIsOpen !== scope) continue;
    const occs = expandOccurrences(s, from, to);
    const myAtt = s.attendees.find((a) => a.userNo === user.userNo);
    for (const occ of occs) {
      events.push({
        ...s,
        occDate: occ.date,
        occEndDate: occ.endDate,
        myStatus: myAtt?.saStatus || '',
        canEdit: s.userNo === user.userNo || user.userRole === 'A',
      });
    }
  }
  res.json({ events });
});

scheduleRouter.post('/api/schedules', requireAuth, requireMenu('schedule'), async (req: AuthedRequest, res) => {
  await withLock('schedule', () => {
    const user = req.currentUser!;
    const ssNo = Number(req.body?.ssNo || 0);
    const oneOnly = req.body?.oneOnly === true;
    const occDate = String(req.body?.occDate || '');
    const ssTitle = String(req.body?.ssTitle || '').trim().slice(0, 50);
    const ssType = String(req.body?.ssType || '1');
    const ssStartDate = String(req.body?.ssStartDate || todayStr());
    const ssEndDate = String(req.body?.ssEndDate || ssStartDate);
    const ssStartHour = String(req.body?.ssStartHour || '09').padStart(2, '0');
    const ssStartMinute = String(req.body?.ssStartMinute || '00').padStart(2, '0');
    const ssEndHour = String(req.body?.ssEndHour || '10').padStart(2, '0');
    const ssEndMinute = String(req.body?.ssEndMinute || '00').padStart(2, '0');
    const ssAllDay: 'Y' | 'N' = req.body?.ssAllDay === 'Y' ? 'Y' : 'N';
    const ssRepeatType = (['1', '2', '3', '4', '5'].includes(req.body?.ssRepeatType) ? req.body.ssRepeatType : '1') as SchSchedule['ssRepeatType'];
    const ssRepeatOption = req.body?.ssRepeatOption ? String(req.body.ssRepeatOption) : undefined;
    const ssRepeatEnd = req.body?.ssRepeatEnd ? String(req.body.ssRepeatEnd) : undefined;
    const ssIsOpen = (['Y', 'D', 'N'].includes(req.body?.ssIsOpen) ? req.body.ssIsOpen : 'Y') as 'Y' | 'D' | 'N';
    const ssPlace = String(req.body?.ssPlace || '').slice(0, 100);
    const ssContents = String(req.body?.ssContents || '').slice(0, 2000);
    const ssAlarm = req.body?.ssAlarm !== undefined && req.body?.ssAlarm !== null && req.body?.ssAlarm !== '' ? Number(req.body.ssAlarm) : null;
    const attendeeNos: number[] = Array.isArray(req.body?.attendees) ? req.body.attendees.map(Number).slice(0, 100) : [];
    const resourceNo = req.body?.resourceNo ? Number(req.body.resourceNo) : null;

    if (!ssTitle) {
      res.status(400).json({ message: '일정명을 입력해주세요.' });
      return;
    }
    if (ssEndDate < ssStartDate) {
      res.status(400).json({ message: '종료일이 시작일보다 빠를 수 없습니다.' });
      return;
    }
    if (ssRepeatType !== '1' && !ssRepeatEnd) {
      res.status(400).json({ message: '반복 종료일을 입력해주세요.' });
      return;
    }

    // Check resource availability if resource selected
    const rvStart = `${ssStartDate} ${ssAllDay === 'Y' ? '09:00' : `${ssStartHour}:${ssStartMinute}`}`;
    const rvEnd = `${ssEndDate} ${ssAllDay === 'Y' ? '18:00' : `${ssEndHour}:${ssEndMinute}`}`;
    if (resourceNo) {
      const resource = db.resources.find((r) => r.rsNo === resourceNo && r.deleteFlag !== 'Y' && r.useFlag === 'Y');
      if (!resource) {
        res.status(400).json({ message: '예약 가능한 자원이 아닙니다.' });
        return;
      }
      const conflict = db.reserves.find(
        (r) => r.rsNo === resourceNo && r.ssNo !== ssNo && rvStart < r.rvEnd && rvEnd > r.rvStart
      );
      if (conflict) {
        res.status(400).json({ message: `선택한 자원은 이미 예약되어 있습니다 (${conflict.userNm}, ${conflict.rvStart}~${conflict.rvEnd}).` });
        return;
      }
    }

    const now = nowIso();
    const attendees = attendeeNos
      .filter((n) => n !== user.userNo)
      .map((n) => {
        const u = db.users.find((x) => x.userNo === n && x.deleteFlag !== 'Y');
        return u ? { userNo: u.userNo, userNm: u.userNm, saStatus: '0' as const } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    // Single occurrence exception edit
    if (ssNo && oneOnly && occDate) {
      const orig = db.schedules.find((s) => s.ssNo === ssNo && s.deleteFlag === 'N');
      if (!orig || (orig.userNo !== user.userNo && user.userRole !== 'A')) {
        res.status(403).json({ message: '수정 권한이 없습니다.' });
        return;
      }
      if (!orig.exceptions.includes(occDate)) orig.exceptions.push(occDate);
      const newNo = nextId('schedule');
      db.schedules.push({
        ssNo: newNo, ssTitle, ssType, ssStartDate, ssStartHour, ssStartMinute, ssEndDate, ssEndHour, ssEndMinute,
        ssRepeatType: '1', ssContents, ssIsOpen, ssAllDay, ssPlace, ssAlarm,
        userNo: user.userNo, userNm: user.userNm, deptNo: user.deptNo,
        deleteFlag: 'N', insertDate: now, updateDate: now, attendees, exceptions: [], resourceNo,
      });
      saveDb();
      res.json({ ssNo: newNo });
      return;
    }

    if (ssNo) {
      const existing = db.schedules.find((s) => s.ssNo === ssNo && s.deleteFlag === 'N');
      if (!existing || (existing.userNo !== user.userNo && user.userRole !== 'A')) {
        res.status(403).json({ message: '수정 권한이 없습니다.' });
        return;
      }
      const timeChanged =
        existing.ssStartDate !== ssStartDate || existing.ssStartHour !== ssStartHour || existing.ssEndHour !== ssEndHour;
      existing.ssTitle = ssTitle;
      existing.ssType = ssType;
      existing.ssStartDate = ssStartDate;
      existing.ssStartHour = ssStartHour;
      existing.ssStartMinute = ssStartMinute;
      existing.ssEndDate = ssEndDate;
      existing.ssEndHour = ssEndHour;
      existing.ssEndMinute = ssEndMinute;
      existing.ssRepeatType = ssRepeatType;
      existing.ssRepeatOption = ssRepeatOption;
      existing.ssRepeatEnd = ssRepeatEnd;
      existing.ssContents = ssContents;
      existing.ssIsOpen = ssIsOpen;
      existing.ssAllDay = ssAllDay;
      existing.ssPlace = ssPlace;
      existing.ssAlarm = ssAlarm;
      existing.updateDate = now;
      existing.resourceNo = resourceNo;
      existing.attendees = attendees.map((a) => {
        const old = existing.attendees.find((x) => x.userNo === a.userNo);
        return old && !timeChanged ? old : a;
      });

      // Sync linked resource reservation
      db.reserves = db.reserves.filter((r) => r.ssNo !== ssNo);
      if (resourceNo) {
        const resource = db.resources.find((r) => r.rsNo === resourceNo)!;
        db.reserves.push({
          rvNo: nextId('reserve'), rsNo: resourceNo, rsName: resource.rsName,
          userNo: user.userNo, userNm: user.userNm, ssNo, rvStart, rvEnd, rvPurpose: ssTitle, insertDate: now,
        });
      }
      if (timeChanged) {
        for (const a of existing.attendees) {
          pushAlert(a.userNo, '일정', `일정 변경: ${ssTitle}`, `scheduleRead:${ssNo}`, user.userNo, user.userNm);
        }
      }
      saveDb();
      res.json({ ssNo });
      return;
    }

    const newSsNo = nextId('schedule');
    db.schedules.push({
      ssNo: newSsNo, ssTitle, ssType, ssStartDate, ssStartHour, ssStartMinute, ssEndDate, ssEndHour, ssEndMinute,
      ssRepeatType, ssRepeatOption, ssRepeatEnd, ssContents, ssIsOpen, ssAllDay, ssPlace, ssAlarm,
      userNo: user.userNo, userNm: user.userNm, deptNo: user.deptNo,
      deleteFlag: 'N', insertDate: now, updateDate: now, attendees, exceptions: [], resourceNo,
    });
    if (resourceNo) {
      const resource = db.resources.find((r) => r.rsNo === resourceNo)!;
      db.reserves.push({
        rvNo: nextId('reserve'), rsNo: resourceNo, rsName: resource.rsName,
        userNo: user.userNo, userNm: user.userNm, ssNo: newSsNo, rvStart, rvEnd, rvPurpose: ssTitle, insertDate: now,
      });
    }
    for (const a of attendees) {
      pushAlert(a.userNo, '일정', `일정 초대: ${ssTitle}`, `scheduleRead:${newSsNo}`, user.userNo, user.userNm);
    }
    saveDb();
    res.json({ ssNo: newSsNo });
  });
});

scheduleRouter.post('/api/schedules/:ssNo/reply', requireAuth, requireMenu('schedule'), (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const s = db.schedules.find((x) => x.ssNo === Number(req.params.ssNo) && x.deleteFlag === 'N');
  if (!s) {
    res.status(404).json({ message: '일정을 찾을 수 없습니다.' });
    return;
  }
  const att = s.attendees.find((a) => a.userNo === user.userNo);
  if (!att) {
    res.status(403).json({ message: '초대받은 일정이 아닙니다.' });
    return;
  }
  const st: '1' | '2' = req.body?.saStatus === '2' ? '2' : '1';
  att.saStatus = st;
  att.replyDate = nowIso();
  pushAlert(s.userNo, '일정', `${user.userNm}님이 '${s.ssTitle}' 일정을 ${st === '1' ? '수락' : '거절'}했습니다.`, `scheduleRead:${s.ssNo}`, user.userNo, user.userNm);
  saveDb();
  res.json({ ok: true });
});

scheduleRouter.delete('/api/schedules/:ssNo', requireAuth, requireMenu('schedule'), (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const s = db.schedules.find((x) => x.ssNo === Number(req.params.ssNo) && x.deleteFlag === 'N');
  if (!s || (s.userNo !== user.userNo && user.userRole !== 'A')) {
    res.status(403).json({ message: '삭제 권한이 없습니다.' });
    return;
  }
  const occDate = String(req.query.occDate || '');
  if (occDate && s.ssRepeatType !== '1') {
    if (!s.exceptions.includes(occDate)) s.exceptions.push(occDate);
  } else {
    s.deleteFlag = 'Y';
    db.reserves = db.reserves.filter((r) => r.ssNo !== s.ssNo);
  }
  saveDb();
  res.json({ ok: true });
});

scheduleRouter.get('/api/schedule/busy', requireAuth, (req, res) => {
  const date = String(req.query.date || todayStr());
  const userNos = String(req.query.userNos || '').split(',').map(Number).filter(Boolean);
  const resourceNo = Number(req.query.resourceNo || 0);
  const busyUsers: Record<number, Array<{ start: string; end: string }>> = {};
  for (const uNo of userNos) {
    busyUsers[uNo] = db.schedules
      .filter((s) => s.deleteFlag === 'N' && s.ssAllDay !== 'Y' && date >= s.ssStartDate && date <= s.ssEndDate && (s.userNo === uNo || s.attendees.some((a) => a.userNo === uNo && a.saStatus !== '2')))
      .map((s) => ({ start: `${s.ssStartHour}:${s.ssStartMinute}`, end: `${s.ssEndHour}:${s.ssEndMinute}` }));
  }
  const busyResource = resourceNo
    ? db.reserves
        .filter((r) => r.rsNo === resourceNo && r.rvStart.slice(0, 10) <= date && r.rvEnd.slice(0, 10) >= date)
        .map((r) => ({ start: r.rvStart.slice(11, 16), end: r.rvEnd.slice(11, 16) }))
    : [];
  res.json({ busyUsers, busyResource });
});

scheduleRouter.post('/api/schedule/ical', requireAuth, (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  if (req.body?.use === 'Y') {
    user.icalKey = randomToken(24);
  } else {
    user.icalKey = undefined;
  }
  saveDb();
  res.json({ icalKey: user.icalKey || '' });
});

scheduleRouter.get('/api/schedule/ical', requireAuth, (req: AuthedRequest, res) => {
  res.json({ icalKey: req.currentUser!.icalKey || '' });
});

// Resources & Reservations
scheduleRouter.get('/api/resources', requireAuth, (_req, res) => {
  res.json({ resources: db.resources.filter((r) => r.deleteFlag !== 'Y') });
});

scheduleRouter.post('/api/admin/resources', requireAuth, requireAdminOrPerm('R'), (req, res) => {
  const rsNo = Number(req.body?.rsNo || 0);
  const rsName = String(req.body?.rsName || '').trim().slice(0, 50);
  const rsType: '1' | '2' | '3' = ['1', '2', '3'].includes(req.body?.rsType) ? req.body.rsType : '1';
  const rsPlace = String(req.body?.rsPlace || '').slice(0, 100);
  const rsCapacity = Number(req.body?.rsCapacity || 0);
  const rsNote = String(req.body?.rsNote || '').slice(0, 500);
  const useFlag: 'Y' | 'N' = req.body?.useFlag === 'N' ? 'N' : 'Y';
  if (!rsName) {
    res.status(400).json({ message: '자원 이름을 입력해주세요.' });
    return;
  }
  if (rsNo) {
    const existing = db.resources.find((r) => r.rsNo === rsNo);
    if (existing) {
      Object.assign(existing, { rsName, rsType, rsPlace, rsCapacity, rsNote, useFlag });
      saveDb();
      res.json({ resource: existing });
      return;
    }
  }
  const created = { rsNo: nextId('resource'), rsType, rsName, rsPlace, rsCapacity, rsNote, useFlag, deleteFlag: 'N' as const, demoFlag: 'N' as const };
  db.resources.push(created);
  saveDb();
  res.json({ resource: created });
});

scheduleRouter.delete('/api/admin/resources/:rsNo', requireAuth, requireAdminOrPerm('R'), (req, res) => {
  const r = db.resources.find((x) => x.rsNo === Number(req.params.rsNo));
  if (r) {
    r.deleteFlag = 'Y';
    saveDb();
  }
  res.json({ ok: true });
});

scheduleRouter.get('/api/reserves', requireAuth, requireMenu('reserve'), (req: AuthedRequest, res) => {
  const date = String(req.query.date || todayStr());
  const rsType = String(req.query.rsType || '');
  const resources = db.resources.filter((r) => r.deleteFlag !== 'Y' && (!rsType || r.rsType === rsType));
  const dayReserves = db.reserves.filter((r) => r.rvStart.slice(0, 10) <= date && r.rvEnd.slice(0, 10) >= date);
  const myReserves = db.reserves
    .filter((r) => r.userNo === req.currentUser!.userNo)
    .sort((a, b) => b.rvStart.localeCompare(a.rvStart))
    .slice(0, 30);
  res.json({ resources, dayReserves, myReserves });
});

scheduleRouter.post('/api/reserves', requireAuth, requireMenu('reserve'), async (req: AuthedRequest, res) => {
  await withLock(`reserve:${req.body?.rsNo}`, () => {
    const user = req.currentUser!;
    const rvNo = Number(req.body?.rvNo || 0);
    const rsNo = Number(req.body?.rsNo || 0);
    const rvStart = String(req.body?.rvStart || '').replace('T', ' ').slice(0, 16);
    const rvEnd = String(req.body?.rvEnd || '').replace('T', ' ').slice(0, 16);
    const rvPurpose = String(req.body?.rvPurpose || '').trim().slice(0, 100);

    if (!rsNo || !rvStart || !rvEnd || !rvPurpose) {
      res.status(400).json({ message: '자원과 예약 시간, 용도를 입력해주세요.' });
      return;
    }
    if (rvEnd <= rvStart) {
      res.status(400).json({ message: '종료 시간이 시작 시간보다 빠르거나 같을 수 없습니다.' });
      return;
    }
    const diffMs = new Date(rvEnd.replace(' ', 'T')).getTime() - new Date(rvStart.replace(' ', 'T')).getTime();
    if (diffMs > 31 * 86400000) {
      res.status(400).json({ message: '한 번에 최대 31일까지 예약할 수 있습니다.' });
      return;
    }

    const resource = db.resources.find((r) => r.rsNo === rsNo && r.deleteFlag !== 'Y' && r.useFlag === 'Y');
    if (!resource) {
      res.status(400).json({ message: '예약 가능한 자원이 아닙니다.' });
      return;
    }

    const conflict = db.reserves.find((r) => r.rsNo === rsNo && r.rvNo !== rvNo && rvStart < r.rvEnd && rvEnd > r.rvStart);
    if (conflict) {
      res.status(400).json({ message: `${conflict.userNm}님이 이미 예약했습니다 (${conflict.rvStart} ~ ${conflict.rvEnd}).` });
      return;
    }

    if (rvNo) {
      const existing = db.reserves.find((r) => r.rvNo === rvNo);
      if (!existing || (existing.userNo !== user.userNo && user.userRole !== 'A' && !user.adminPerm.includes('R'))) {
        res.status(403).json({ message: '수정 권한이 없습니다.' });
        return;
      }
      existing.rsNo = rsNo;
      existing.rsName = resource.rsName;
      existing.rvStart = rvStart;
      existing.rvEnd = rvEnd;
      existing.rvPurpose = rvPurpose;
      saveDb();
      res.json({ reserve: existing });
      return;
    }

    const created = {
      rvNo: nextId('reserve'),
      rsNo,
      rsName: resource.rsName,
      userNo: user.userNo,
      userNm: user.userNm,
      rvStart,
      rvEnd,
      rvPurpose,
      insertDate: nowIso(),
    };
    db.reserves.push(created);
    saveDb();
    res.json({ reserve: created });
  });
});

scheduleRouter.delete('/api/reserves/:rvNo', requireAuth, requireMenu('reserve'), (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const idx = db.reserves.findIndex((r) => r.rvNo === Number(req.params.rvNo));
  if (idx === -1) {
    res.status(404).json({ message: '예약을 찾을 수 없습니다.' });
    return;
  }
  const target = db.reserves[idx];
  if (target.userNo !== user.userNo && user.userRole !== 'A' && !user.adminPerm.includes('R')) {
    res.status(403).json({ message: '취소 권한이 없습니다.' });
    return;
  }
  db.reserves.splice(idx, 1);
  saveDb();
  res.json({ ok: true });
});
