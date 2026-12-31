import { Router } from 'express';
import {
  db,
  getDeptName,
  getPosName,
  nextId,
  pushAlert,
  saveDb,
  withLock,
} from '../store.ts';
import type { SgnDoc, SgnDocRef, SgnReceive, SgnSign, SignFieldDef } from '../types.ts';
import { countWorkingDays, nowIso, todayStr } from '../dates.ts';
import { type AuthedRequest, requireAdminOrPerm, requireAuth, requireMenu } from './common.ts';

export const signRouter = Router();
signRouter.use('/api/sign', requireAuth, requireMenu('sign'));

function getActiveDeputiesFor(userNo: number): number[] {
  const today = todayStr();
  return db.signAbsences
    .filter((a) => a.deputyNo === userNo && a.startDate <= today && a.endDate >= today)
    .map((a) => a.userNo);
}

function canViewSignDoc(user: NonNullable<AuthedRequest['currentUser']>, doc: SgnDoc): boolean {
  if (doc.deleteFlag === 'Y') return user.userRole === 'A';
  if (user.userRole === 'A') return true;
  if (doc.userNo === user.userNo) return true;
  if (doc.docStatus === '0') return false;
  if (doc.signs.some((s) => s.userNo === user.userNo)) return true;
  const deputyFor = getActiveDeputiesFor(user.userNo);
  if (doc.signs.some((s) => s.ssStep === doc.docStep && s.ssResult === '0' && deputyFor.includes(s.userNo))) return true;
  if (doc.refs.some((r) => r.userNo === user.userNo && (r.srType === '3' || doc.docStatus === '4'))) return true;
  if (doc.docStatus === '4' && doc.receives.some((r) => r.deptNo === user.deptNo)) return true;
  if (doc.docStatus === '4' && doc.dtDeptOpen === 'Y' && doc.deptNo === user.deptNo) return true;
  return false;
}

function evaluateDynamicValues(fields: SignFieldDef[], rawValues: Record<string, unknown>): {
  values: Record<string, unknown>;
  amount: number;
  startDate?: string;
  endDate?: string;
  leaveKind?: string;
} {
  const values: Record<string, unknown> = {};
  const numericMap: Record<string, number> = {};

  for (const f of fields) {
    if (f.condId && f.condVal && String(rawValues[f.condId] ?? '') !== f.condVal) {
      continue; // hidden conditional field excluded
    }
    if (f.type === 'table' && f.columns) {
      const rows = Array.isArray(rawValues[f.id]) ? (rawValues[f.id] as Array<Record<string, unknown>>) : [];
      const cleanedRows = rows.slice(0, 100).map((row) => {
        const out: Record<string, unknown> = {};
        for (const col of f.columns!) {
          if (col.type === 'calc' && col.refs && col.refs.length > 0) {
            let prod = 1;
            for (const ref of col.refs) {
              prod *= Number(row[ref] || 0);
            }
            out[col.id] = Math.round(prod * 100) / 100;
          } else {
            out[col.id] = row[col.id] ?? '';
          }
        }
        return out;
      });
      values[f.id] = cleanedRows;
      for (const col of f.columns) {
        if (col.type === 'number' || col.type === 'amount' || col.type === 'calc') {
          numericMap[`${f.id}.${col.id}`] = cleanedRows.reduce((s, r) => s + Number(r[col.id] || 0), 0);
        }
      }
    } else if (f.type === 'calc') {
      const refs = f.refs || [];
      let val = f.formula === 'mul' && refs.length > 0 ? 1 : 0;
      for (const ref of refs) {
        const n = ref.includes('.') ? (numericMap[ref] || 0) : Number(rawValues[ref] || 0);
        val = f.formula === 'mul' ? val * n : val + n;
      }
      values[f.id] = Math.round(val);
      numericMap[f.id] = Math.round(val);
    } else {
      const v = rawValues[f.id];
      values[f.id] = v ?? '';
      if (f.type === 'number' || f.type === 'amount') {
        numericMap[f.id] = Number(v || 0);
      }
    }
  }

  let amount = 0;
  let startDate: string | undefined;
  let endDate: string | undefined;
  const leaveKind = typeof values['leaveType'] === 'string' ? values['leaveType'] : undefined;

  for (const f of fields) {
    if (f.role === 'amount') {
      amount = Number(values[f.id] || 0);
    }
    if (f.role === 'vacation') {
      const pv = values[f.id] as { start?: string; end?: string } | undefined;
      if (pv && pv.start) {
        startDate = pv.start;
        endDate = pv.end || pv.start;
      }
    }
  }

  return { values, amount, startDate, endDate, leaveKind };
}

function resolveAutoLine(dtNo: number, drafterNo: number, amount: number): Array<{ userNo: number; userNm: string; deptNm: string; posNm: string; userPos: string; ssType: '1' | '2' | '3' | '4' | '5' }> {
  const drafter = db.users.find((u) => u.userNo === drafterNo);
  if (!drafter) return [];
  const rules = db.signAutoLines.filter((r) => r.dtNo === dtNo).sort((a, b) => a.alSeq - b.alSeq);
  const out: Array<{ userNo: number; userNm: string; deptNm: string; posNm: string; userPos: string; ssType: '1' | '2' | '3' | '4' | '5' }> = [];
  const seen = new Set<number>([drafterNo]);

  const findDeptManager = (deptNo: number): number | null => {
    const d = db.depts.find((x) => x.deptNo === deptNo);
    return d?.managerNo || null;
  };

  for (const rule of rules) {
    if (rule.minAmount && amount < rule.minAmount) continue;
    if (rule.maxPos && drafter.userPos > rule.maxPos) continue;
    let targetUserNo: number | null = null;
    if (rule.alTarget === 'U' && rule.userNo) {
      targetUserNo = rule.userNo;
    } else if (rule.alTarget === 'D') {
      targetUserNo = findDeptManager(drafter.deptNo);
    } else if (rule.alTarget === 'P') {
      let cur = db.depts.find((d) => d.deptNo === drafter.deptNo)?.parentNo || null;
      while (cur) {
        const mgr = findDeptManager(cur);
        if (mgr) {
          targetUserNo = mgr;
          break;
        }
        cur = db.depts.find((d) => d.deptNo === cur)?.parentNo || null;
      }
    } else if (rule.alTarget === 'T') {
      let cur = db.depts.find((d) => d.deptNo === drafter.deptNo);
      while (cur && cur.parentNo) {
        const parent = db.depts.find((d) => d.deptNo === cur!.parentNo);
        if (!parent || !parent.parentNo) break;
        cur = parent;
      }
      if (cur) targetUserNo = cur.managerNo || null;
    }
    if (!targetUserNo || seen.has(targetUserNo)) continue;
    const targetUser = db.users.find((u) => u.userNo === targetUserNo && u.deleteFlag !== 'Y' && u.userStatus === 'A');
    if (!targetUser) continue;
    seen.add(targetUserNo);
    out.push({
      userNo: targetUser.userNo,
      userNm: targetUser.userNm,
      deptNm: getDeptName(targetUser.deptNo),
      posNm: getPosName(targetUser.userPos),
      userPos: targetUser.userPos,
      ssType: rule.ssType,
    });
  }
  return out;
}

function completeDocument(doc: SgnDoc, now: string) {
  doc.docStatus = '4';
  doc.docStep = 99;
  doc.finishDate = now;
  const dept = db.depts.find((d) => d.deptNo === doc.deptNo);
  const deptCode = dept?.deptCd || dept?.deptNm || 'HQ';
  const year = now.slice(0, 4);
  const seqKey = `${deptCode}-${year}`;
  const nextSeq = (db.signNumbers[seqKey] || 0) + 1;
  db.signNumbers[seqKey] = nextSeq;
  doc.docNum = `${seqKey}-${String(nextSeq).padStart(4, '0')}`;

  // Side effect 1: Vacation document -> create schedule & deduct leave
  if (doc.dtKind === 'V' && doc.startDate) {
    const endDate = doc.endDate || doc.startDate;
    const leaveKind = String(doc.docValues?.['leaveType'] || '연차');
    const ssNo = nextId('schedule');
    const drafter = db.users.find((u) => u.userNo === doc.userNo);
    db.schedules.push({
      ssNo,
      ssTitle: `${leaveKind}: ${doc.draftNm}`,
      ssType: '6',
      ssStartDate: doc.startDate,
      ssStartHour: '09',
      ssStartMinute: '00',
      ssEndDate: endDate,
      ssEndHour: '18',
      ssEndMinute: '00',
      ssRepeatType: '1',
      ssIsOpen: 'D',
      ssAllDay: 'Y',
      ssContents: `전자결재(${doc.docNum})에 의해 자동 등록된 휴가 일정입니다.`,
      userNo: doc.userNo,
      userNm: doc.draftNm,
      deptNo: doc.deptNo,
      deleteFlag: 'N',
      insertDate: now,
      updateDate: now,
      attendees: [],
      exceptions: [],
      docNo: doc.docNo,
    });
    doc.ssNo = ssNo;

    // Leave deduction (연차/반차 deduct; 병가/경조/공가 record 0)
    if (leaveKind === '연차' || leaveKind === '오전 반차' || leaveKind === '오후 반차') {
      const days = leaveKind === '연차' ? countWorkingDays(doc.startDate, endDate, db.holidays) : 0.5;
      db.atdLeaves.push({
        alNo: nextId('leave'),
        userNo: doc.userNo,
        alYear: Number(doc.startDate.slice(0, 4)),
        alType: 'U',
        alDays: -days,
        leaveKind,
        startDate: doc.startDate,
        endDate,
        docNo: doc.docNo,
        alReason: `${doc.docTitle} (${doc.docNum})`,
        insertDate: now,
      });
    }
    if (drafter) {
      pushAlert(drafter.userNo, '근태', `휴가 일정과 연차가 반영되었습니다: ${doc.docTitle}`, `signDocRead:${doc.docNo}`, drafter.userNo, drafter.userNm);
    }
  }

  // Side effect 2: Activate receive departments
  for (const rc of doc.receives) {
    rc.rcStatus = '1';
    const d = db.depts.find((x) => x.deptNo === rc.deptNo);
    if (d?.managerNo) {
      pushAlert(d.managerNo, '결재', `수신 문서 도착: ${doc.docTitle}`, `signDocRead:${doc.docNo}`, doc.userNo, doc.draftNm);
    }
  }

  // Side effect 3: Notify shared (공람) & drafter
  for (const ref of doc.refs) {
    if (ref.srType === '5') {
      pushAlert(ref.userNo, '결재', `공람 문서: ${doc.docTitle}`, `signDocRead:${doc.docNo}`, doc.userNo, doc.draftNm);
    }
  }
  pushAlert(doc.userNo, '결재', `결재 완료: ${doc.docTitle}`, `signDocRead:${doc.docNo}`, doc.userNo, doc.draftNm);
}

signRouter.get('/api/sign/doctypes', (_req, res) => {
  const types = db.signDocTypes.filter((t) => t.deleteFlag !== 'Y');
  res.json({ docTypes: types });
});

signRouter.get('/api/sign/auto-path', (req: AuthedRequest, res) => {
  const dtNo = Number(req.query.dtNo || 0);
  const amount = Number(req.query.amount || 0);
  const line = resolveAutoLine(dtNo, req.currentUser!.userNo, amount);
  res.json({ line });
});

signRouter.get('/api/sign/docs', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const tab = String(req.query.tab || 'draft'); // draft | approval | reference | receive | dept | admin
  const status = String(req.query.status || '');
  const dtNo = Number(req.query.dtNo || 0);
  const q = String(req.query.q || '').trim().toLowerCase();
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.max(1, Math.min(100, Number(req.query.pageSize || db.userConfigs[user.userNo]?.rows || 10)));
  const deputyFor = getActiveDeputiesFor(user.userNo);

  let list = db.signDocs.filter((d) => {
    if (tab === 'admin') {
      return user.userRole === 'A';
    }
    if (d.deleteFlag === 'Y') return false;
    if (tab === 'draft') return d.userNo === user.userNo;
    if (tab === 'approval') {
      if (d.docStatus === '0') return false;
      const isMyTurn = d.signs.some(
        (s) => s.ssStep === d.docStep && s.ssResult === '0' && (s.userNo === user.userNo || (deputyFor.includes(s.userNo) && d.userNo !== user.userNo))
      );
      const isMySigner = d.signs.some((s) => s.ssStep > 0 && (s.userNo === user.userNo || s.signUserNo === user.userNo));
      return isMyTurn || isMySigner;
    }
    if (tab === 'reference') {
      return d.docStatus !== '0' && d.refs.some((r) => r.userNo === user.userNo && (r.srType === '3' || d.docStatus === '4'));
    }
    if (tab === 'receive') {
      return d.docStatus === '4' && d.receives.some((r) => r.deptNo === user.deptNo);
    }
    if (tab === 'dept') {
      return d.docStatus === '4' && d.dtDeptOpen === 'Y' && d.deptNo === user.deptNo;
    }
    return false;
  });

  if (status) {
    if (status === 'pending' && tab === 'approval') {
      list = list.filter((d) =>
        (d.docStatus === '1' || d.docStatus === '2') &&
        d.signs.some((s) => s.ssStep === d.docStep && s.ssResult === '0' && (s.userNo === user.userNo || (deputyFor.includes(s.userNo) && d.userNo !== user.userNo)))
      );
    } else if (status === 'ongoing') {
      list = list.filter((d) => d.docStatus === '1' || d.docStatus === '2');
    } else {
      list = list.filter((d) => d.docStatus === status);
    }
  }
  if (dtNo) list = list.filter((d) => d.dtNo === dtNo);
  if (q) {
    list = list.filter(
      (d) =>
        d.docTitle.toLowerCase().includes(q) ||
        (d.docNum || '').toLowerCase().includes(q) ||
        d.draftNm.toLowerCase().includes(q) ||
        d.docContents.toLowerCase().includes(q)
    );
  }

  list.sort((a, b) => b.updateDate.localeCompare(a.updateDate));
  const total = list.length;
  const items = list.slice((page - 1) * pageSize, page * pageSize).map((d) => ({
    docNo: d.docNo,
    docNum: d.docNum || '',
    docTitle: d.docTitle,
    docStatus: d.docStatus,
    docStep: d.docStep,
    docTypeNm: d.docTypeNm,
    dtKind: d.dtKind,
    draftNm: d.draftNm,
    deptNm: d.deptNm,
    amount: d.amount,
    version: d.version,
    fileCount: d.files.length,
    insertDate: (d.draftDate || d.insertDate).slice(0, 10),
    finishDate: d.finishDate ? d.finishDate.slice(0, 10) : '',
    isMyTurn:
      (d.docStatus === '1' || d.docStatus === '2') &&
      d.signs.some((s) => s.ssStep === d.docStep && s.ssResult === '0' && (s.userNo === user.userNo || (deputyFor.includes(s.userNo) && d.userNo !== user.userNo))),
    receiveStatus: d.receives.find((r) => r.deptNo === user.deptNo)?.rcStatus || '',
  }));

  res.json({ total, page, pageSize, items });
});

signRouter.get('/api/sign/docs/:docNo', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const docNo = Number(req.params.docNo);
  const doc = db.signDocs.find((d) => d.docNo === docNo);
  if (!doc || !canViewSignDoc(user, doc)) {
    res.status(403).json({ message: '문서를 조회할 권한이 없습니다.' });
    return;
  }

  // Record read timestamp for reference/shared viewers
  const ref = doc.refs.find((r) => r.userNo === user.userNo);
  if (ref && !ref.readDate) {
    ref.readDate = nowIso();
    saveDb();
  }

  const deputyFor = getActiveDeputiesFor(user.userNo);
  const mySign = doc.signs.find(
    (s) => s.ssStep === doc.docStep && s.ssResult === '0' && (s.userNo === user.userNo || (deputyFor.includes(s.userNo) && doc.userNo !== user.userNo))
  );
  const canApprove = Boolean((doc.docStatus === '1' || doc.docStatus === '2') && mySign);
  const isDeputy = Boolean(mySign && mySign.userNo !== user.userNo);
  const hasRemainingSigners = doc.signs.some((s) => s.ssStep > doc.docStep && s.ssResult === '0');
  const canArbitrary = Boolean(
    canApprove &&
      !isDeputy &&
      mySign?.ssType === '2' &&
      doc.dtArbPos &&
      user.userPos >= doc.dtArbPos &&
      hasRemainingSigners
  );
  const canWithdraw = Boolean(doc.userNo === user.userNo && doc.docStatus === '1');
  const canDelete = Boolean((doc.userNo === user.userNo && (doc.docStatus === '0' || doc.docStatus === '1')) || (user.userRole === 'A' && doc.deleteFlag !== 'Y'));

  res.json({
    doc,
    permissions: {
      canApprove,
      canArbitrary,
      isDeputy,
      canWithdraw,
      canDelete,
      canEdit: doc.userNo === user.userNo && doc.docStatus === '0',
      canRedraft: doc.userNo === user.userNo && (doc.docStatus === '3' || doc.docStatus === '4'),
      canRemind: doc.userNo === user.userNo && (doc.docStatus === '1' || doc.docStatus === '2'),
      canReceive: doc.docStatus === '4' && doc.receives.some((r) => r.deptNo === user.deptNo),
      canChangeLine: user.userRole === 'A' && (doc.docStatus === '1' || doc.docStatus === '2'),
    },
  });
});

signRouter.post('/api/sign/docs', async (req: AuthedRequest, res) => {
  await withLock('signDoc', () => {
    const user = req.currentUser!;
    const docNo = Number(req.body?.docNo || 0);
    const dtNo = Number(req.body?.dtNo || 0);
    const action = req.body?.submit ? 'submit' : 'temp';
    const docTitle = String(req.body?.docTitle || '').trim();
    const docContents = String(req.body?.docContents || '');
    const rawValues = (req.body?.docValues || {}) as Record<string, unknown>;
    const signersInput = Array.isArray(req.body?.signers) ? req.body.signers : [];
    const refsInput = Array.isArray(req.body?.refs) ? req.body.refs : [];
    const receivesInput = Array.isArray(req.body?.receives) ? req.body.receives : [];
    const filesInput = Array.isArray(req.body?.files) ? req.body.files : [];

    if (!docTitle || docTitle.length > 50) {
      res.status(400).json({ message: '제목은 1~50자로 입력해주세요.' });
      return;
    }

    const dt = db.signDocTypes.find((t) => t.dtNo === dtNo && t.deleteFlag !== 'Y');
    if (!dt) {
      res.status(400).json({ message: '유효하지 않은 결재 양식입니다.' });
      return;
    }

    const evaluated = evaluateDynamicValues(dt.dtFields, rawValues);
    const now = nowIso();

    if (action === 'submit') {
      // Required field check
      for (const f of dt.dtFields) {
        if (f.condId && f.condVal && String(evaluated.values[f.condId] ?? '') !== f.condVal) continue;
        if (!f.required) continue;
        const val = evaluated.values[f.id];
        if (f.type === 'period') {
          const pv = val as { start?: string; end?: string } | undefined;
          if (!pv?.start || !pv?.end) {
            res.status(400).json({ message: `${f.label}을(를) 입력해주세요.` });
            return;
          }
        } else if (f.type === 'table') {
          if (!Array.isArray(val) || val.length === 0) {
            res.status(400).json({ message: `${f.label} 항목을 1줄 이상 입력해주세요.` });
            return;
          }
        } else if (val === undefined || val === null || String(val).trim() === '') {
          res.status(400).json({ message: `${f.label}을(를) 입력해주세요.` });
          return;
        }
      }
      if (signersInput.length === 0) {
        res.status(400).json({ message: '결재선을 1명 이상 지정해주세요.' });
        return;
      }
    }

    // Build signs array with parallel consensus grouping (consecutive ssType='4' share same step)
    const targetDocNo = docNo || nextId('signDoc');
    const signs: SgnSign[] = [
      {
        ssNo: nextId('sign'),
        docNo: targetDocNo,
        ssStep: 0,
        ssType: '0',
        ssResult: '1',
        receiveDate: now,
        signDate: now,
        userNo: user.userNo,
        userPos: user.userPos,
        signerNm: user.userNm,
        signerDept: getDeptName(user.deptNo),
      },
    ];

    let step = 0;
    let prevWasParallel = false;
    const seenSigners = new Set<number>([user.userNo]);
    for (const s of signersInput.slice(0, 10)) {
      const sUserNo = Number(s.userNo);
      const sType: '1' | '2' | '4' = s.ssType === '1' || s.ssType === '4' ? s.ssType : '2';
      const u = db.users.find((x) => x.userNo === sUserNo && x.deleteFlag !== 'Y' && x.userStatus === 'A');
      if (!u || seenSigners.has(sUserNo)) continue;
      seenSigners.add(sUserNo);
      if (sType === '4' && prevWasParallel) {
        // share step
      } else {
        step += 1;
      }
      prevWasParallel = sType === '4';
      signs.push({
        ssNo: nextId('sign'),
        docNo: targetDocNo,
        ssStep: step,
        ssType: sType,
        ssResult: '0',
        receiveDate: action === 'submit' && step === 1 ? now : undefined,
        userNo: u.userNo,
        userPos: u.userPos,
        signerNm: u.userNm,
        signerDept: getDeptName(u.deptNo),
      });
    }

    const refs: SgnDocRef[] = [];
    for (const r of refsInput.slice(0, 10)) {
      const u = db.users.find((x) => x.userNo === Number(r.userNo) && x.deleteFlag !== 'Y');
      if (!u || refs.some((x) => x.userNo === u.userNo)) continue;
      refs.push({
        docNo: targetDocNo,
        userNo: u.userNo,
        userNm: u.userNm,
        deptNm: getDeptName(u.deptNo),
        srType: r.srType === '5' ? '5' : '3',
      });
    }

    const receives: SgnReceive[] = [];
    for (const deptNo of receivesInput.slice(0, 10)) {
      const d = db.depts.find((x) => x.deptNo === Number(deptNo) && x.deleteFlag !== 'Y');
      if (!d || receives.some((x) => x.deptNo === d.deptNo)) continue;
      receives.push({ docNo: targetDocNo, deptNo: d.deptNo, deptNm: d.deptNm, rcStatus: '0' });
    }

    const existing = docNo ? db.signDocs.find((d) => d.docNo === docNo) : undefined;
    if (existing) {
      if (existing.userNo !== user.userNo || existing.docStatus !== '0') {
        res.status(403).json({ message: '임시저장 상태의 본인 문서만 수정할 수 있습니다.' });
        return;
      }
      existing.docTitle = docTitle;
      existing.docContents = docContents;
      existing.docValues = evaluated.values;
      existing.docFields = dt.dtFields;
      existing.amount = evaluated.amount;
      existing.startDate = evaluated.startDate;
      existing.endDate = evaluated.endDate;
      existing.signs = signs;
      existing.refs = refs;
      existing.receives = receives;
      existing.updateDate = now;
      if (action === 'submit') {
        existing.docStatus = '1';
        existing.docStep = 1;
        existing.draftDate = now;
        existing.version += 1;
        existing.history.push({ shNo: nextId('signHist'), docNo: existing.docNo, userNo: user.userNo, shUserNm: user.userNm, shAction: '상신', insertDate: now });
        for (const s of signs.filter((x) => x.ssStep === 1)) {
          pushAlert(s.userNo, '결재', `결재 요청: ${existing.docTitle}`, `signDocRead:${existing.docNo}`, user.userNo, user.userNm);
        }
        for (const r of refs.filter((x) => x.srType === '3')) {
          pushAlert(r.userNo, '결재', `참조 문서: ${existing.docTitle}`, `signDocRead:${existing.docNo}`, user.userNo, user.userNm);
        }
      }
      saveDb();
      res.json({ docNo: existing.docNo });
      return;
    }

    const newDoc: SgnDoc = {
      docNo: targetDocNo,
      docTitle,
      docContents,
      deleteFlag: 'N',
      docStatus: action === 'submit' ? '1' : '0',
      docStep: 1,
      dtNo: dt.dtNo,
      docTypeNm: dt.dtTitle,
      dtKind: dt.dtKind,
      dtArbPos: dt.dtArbPos,
      dtDeptOpen: dt.dtDeptOpen,
      userNo: user.userNo,
      draftNm: user.userNm,
      deptNo: user.deptNo,
      deptNm: getDeptName(user.deptNo),
      docSignPath: '',
      startDate: evaluated.startDate,
      endDate: evaluated.endDate,
      amount: evaluated.amount,
      orgDocNo: req.body?.orgDocNo ? Number(req.body.orgDocNo) : undefined,
      version: 1,
      insertDate: now,
      updateDate: now,
      draftDate: action === 'submit' ? now : undefined,
      docFields: dt.dtFields,
      docValues: evaluated.values,
      files: filesInput.slice(0, 10).map((f: Record<string, unknown>) => ({
        fileNo: nextId('file'),
        fileName: String(f.fileName || 'file').slice(0, 100),
        mimeType: String(f.mimeType || 'application/octet-stream'),
        fileSize: Number(f.fileSize || 0),
        storedData: typeof f.storedData === 'string' ? f.storedData.slice(0, 3_000_000) : undefined,
        realName: String(nextId('file')),
      })),
      signs,
      refs,
      receives,
      history: [{ shNo: nextId('signHist'), docNo: targetDocNo, userNo: user.userNo, shUserNm: user.userNm, shAction: action === 'submit' ? '상신' : '임시저장', insertDate: now }],
    };
    db.signDocs.push(newDoc);
    if (action === 'submit') {
      for (const s of signs.filter((x) => x.ssStep === 1)) {
        pushAlert(s.userNo, '결재', `결재 요청: ${newDoc.docTitle}`, `signDocRead:${newDoc.docNo}`, user.userNo, user.userNm);
      }
      for (const r of refs.filter((x) => x.srType === '3')) {
        pushAlert(r.userNo, '결재', `참조 문서: ${newDoc.docTitle}`, `signDocRead:${newDoc.docNo}`, user.userNo, user.userNm);
      }
    }
    saveDb();
    res.json({ docNo: targetDocNo });
  });
});

function processApproval(doc: SgnDoc, user: NonNullable<AuthedRequest['currentUser']>, action: 'approve' | 'arbitrary' | 'reject' | 'hold', comment: string): string | null {
  if (doc.deleteFlag === 'Y' || (doc.docStatus !== '1' && doc.docStatus !== '2')) {
    return '결재할 수 있는 상태가 아닙니다.';
  }
  const deputyFor = getActiveDeputiesFor(user.userNo);
  const mySign = doc.signs.find(
    (s) => s.ssStep === doc.docStep && s.ssResult === '0' && (s.userNo === user.userNo || (deputyFor.includes(s.userNo) && doc.userNo !== user.userNo))
  );
  if (!mySign) return '결재 차례가 아닙니다.';

  const isDeputy = mySign.userNo !== user.userNo;
  const now = nowIso();

  if (action === 'hold') {
    if (!comment) return '보류 사유를 입력해주세요.';
    doc.history.push({ shNo: nextId('signHist'), docNo: doc.docNo, userNo: user.userNo, shUserNm: user.userNm, shAction: '보류', shComment: comment, insertDate: now });
    pushAlert(doc.userNo, '결재', `결재 보류: ${doc.docTitle}`, `signDocRead:${doc.docNo}`, user.userNo, user.userNm);
    return null;
  }

  if (action === 'reject') {
    if (!comment) return '반려 사유를 입력해주세요.';
    mySign.ssResult = '2';
    mySign.ssComment = comment;
    mySign.signDate = now;
    mySign.signUserNo = user.userNo;
    mySign.signUserNm = user.userNm;
    doc.docStatus = '3';
    doc.updateDate = now;
    doc.history.push({ shNo: nextId('signHist'), docNo: doc.docNo, userNo: user.userNo, shUserNm: user.userNm, shAction: isDeputy ? '반려(대결)' : '반려', shComment: comment, insertDate: now });
    pushAlert(doc.userNo, '결재', `결재 반려: ${doc.docTitle}`, `signDocRead:${doc.docNo}`, user.userNo, user.userNm);
    return null;
  }

  if (action === 'arbitrary') {
    if (isDeputy || mySign.ssType !== '2' || !doc.dtArbPos || user.userPos < doc.dtArbPos) {
      return '전결 권한이 없습니다.';
    }
    mySign.ssResult = '3';
    mySign.ssComment = comment;
    mySign.signDate = now;
    mySign.signUserNo = user.userNo;
    mySign.signUserNm = user.userNm;
    for (const s of doc.signs) {
      if (s.ssStep > doc.docStep && s.ssResult === '0') {
        s.ssResult = '4'; // skipped
      }
    }
    doc.history.push({ shNo: nextId('signHist'), docNo: doc.docNo, userNo: user.userNo, shUserNm: user.userNm, shAction: '전결', shComment: comment, insertDate: now });
    completeDocument(doc, now);
    doc.updateDate = now;
    return null;
  }

  // Approve
  mySign.ssResult = '1';
  mySign.ssComment = comment;
  mySign.signDate = now;
  mySign.signUserNo = user.userNo;
  mySign.signUserNm = user.userNm;
  doc.history.push({ shNo: nextId('signHist'), docNo: doc.docNo, userNo: user.userNo, shUserNm: user.userNm, shAction: isDeputy ? '승인(대결)' : '승인', shComment: comment, insertDate: now });
  doc.docStatus = '2';

  // Check if current parallel step still has pending signers
  const stillPendingInStep = doc.signs.some((s) => s.ssStep === doc.docStep && s.ssResult === '0');
  if (!stillPendingInStep) {
    const nextSteps = doc.signs.filter((s) => s.ssStep > doc.docStep && s.ssResult === '0').map((s) => s.ssStep);
    if (nextSteps.length === 0) {
      completeDocument(doc, now);
    } else {
      const nextStep = Math.min(...nextSteps);
      doc.docStep = nextStep;
      for (const ns of doc.signs.filter((s) => s.ssStep === nextStep)) {
        ns.receiveDate = now;
        pushAlert(ns.userNo, '결재', `결재 요청: ${doc.docTitle}`, `signDocRead:${doc.docNo}`, user.userNo, user.userNm);
      }
    }
  }
  doc.updateDate = now;
  return null;
}

signRouter.post('/api/sign/docs/:docNo/approve', async (req: AuthedRequest, res) => {
  await withLock(`sign:${req.params.docNo}`, () => {
    const doc = db.signDocs.find((d) => d.docNo === Number(req.params.docNo));
    if (!doc) {
      res.status(404).json({ message: '문서를 찾을 수 없습니다.' });
      return;
    }
    const action = (req.body?.action || 'approve') as 'approve' | 'arbitrary' | 'reject' | 'hold';
    const comment = String(req.body?.comment || '').trim().slice(0, 1000);
    const version = Number(req.body?.version || doc.version);
    if (version !== doc.version) {
      res.status(409).json({ message: '문서가 변경되었습니다. 새로고침 후 다시 시도해주세요.' });
      return;
    }
    const err = processApproval(doc, req.currentUser!, action, comment);
    if (err) {
      res.status(400).json({ message: err });
      return;
    }
    saveDb();
    res.json({ ok: true, docStatus: doc.docStatus });
  });
});

signRouter.post('/api/sign/batch-approve', async (req: AuthedRequest, res) => {
  await withLock('signBatch', () => {
    const items: string[] = Array.isArray(req.body?.docs) ? req.body.docs : [];
    let okCount = 0;
    let skipCount = 0;
    for (const token of items) {
      const [docNoStr, verStr] = String(token).split(':');
      const doc = db.signDocs.find((d) => d.docNo === Number(docNoStr));
      if (!doc || doc.version !== Number(verStr)) {
        skipCount++;
        continue;
      }
      const err = processApproval(doc, req.currentUser!, 'approve', '');
      if (err) skipCount++;
      else okCount++;
    }
    saveDb();
    res.json({ okCount, skipCount, message: `${okCount}건 승인 완료${skipCount > 0 ? `, ${skipCount}건 제외` : ''}` });
  });
});

signRouter.post('/api/sign/docs/:docNo/cancel', async (req: AuthedRequest, res) => {
  await withLock(`sign:${req.params.docNo}`, () => {
    const doc = db.signDocs.find((d) => d.docNo === Number(req.params.docNo) && d.deleteFlag === 'N');
    if (!doc || doc.userNo !== req.currentUser!.userNo) {
      res.status(403).json({ message: '기안자만 회수할 수 있습니다.' });
      return;
    }
    if (doc.docStatus !== '1') {
      res.status(400).json({ message: '결재가 시작되기 전 문서만 회수할 수 있습니다.' });
      return;
    }
    doc.docStatus = '0';
    doc.version += 1;
    doc.history.push({ shNo: nextId('signHist'), docNo: doc.docNo, userNo: req.currentUser!.userNo, shUserNm: req.currentUser!.userNm, shAction: '회수', insertDate: nowIso() });
    saveDb();
    res.json({ ok: true });
  });
});

signRouter.delete('/api/sign/docs/:docNo', async (req: AuthedRequest, res) => {
  await withLock(`sign:${req.params.docNo}`, () => {
    const user = req.currentUser!;
    const doc = db.signDocs.find((d) => d.docNo === Number(req.params.docNo) && d.deleteFlag === 'N');
    if (!doc) {
      res.status(404).json({ message: '문서를 찾을 수 없습니다.' });
      return;
    }
    const reason = String(req.body?.reason || req.query.reason || '').trim();
    const isAdmin = user.userRole === 'A';
    const isDrafterAllowed = doc.userNo === user.userNo && (doc.docStatus === '0' || doc.docStatus === '1');
    if (!isAdmin && !isDrafterAllowed) {
      res.status(403).json({ message: '삭제 권한이 없습니다.' });
      return;
    }
    if (isAdmin && !isDrafterAllowed && !reason) {
      res.status(400).json({ message: '삭제 사유를 입력해주세요.' });
      return;
    }

    doc.deleteFlag = 'Y';
    // Revert vacation schedule & leave deduction if completed vacation doc deleted
    if (doc.docStatus === '4' && doc.dtKind === 'V') {
      if (doc.ssNo) {
        const sch = db.schedules.find((s) => s.ssNo === doc.ssNo);
        if (sch) sch.deleteFlag = 'Y';
      }
      db.atdLeaves = db.atdLeaves.filter((l) => l.docNo !== doc.docNo);
    }
    doc.history.push({ shNo: nextId('signHist'), docNo: doc.docNo, userNo: user.userNo, shUserNm: user.userNm, shAction: '삭제', shComment: reason, insertDate: nowIso() });
    saveDb();
    res.json({ ok: true });
  });
});

signRouter.post('/api/sign/docs/:docNo/comment', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const doc = db.signDocs.find((d) => d.docNo === Number(req.params.docNo) && d.deleteFlag === 'N');
  if (!doc || !canViewSignDoc(user, doc) || doc.docStatus === '0') {
    res.status(403).json({ message: '의견을 작성할 수 없습니다.' });
    return;
  }
  const comment = String(req.body?.comment || '').trim().slice(0, 1000);
  if (!comment) {
    res.status(400).json({ message: '의견을 입력해주세요.' });
    return;
  }
  doc.history.push({ shNo: nextId('signHist'), docNo: doc.docNo, userNo: user.userNo, shUserNm: user.userNm, shAction: '의견', shComment: comment, insertDate: nowIso() });
  saveDb();
  res.json({ ok: true });
});

signRouter.post('/api/sign/docs/:docNo/remind', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const doc = db.signDocs.find((d) => d.docNo === Number(req.params.docNo) && d.deleteFlag === 'N');
  if (!doc || doc.userNo !== user.userNo || (doc.docStatus !== '1' && doc.docStatus !== '2')) {
    res.status(403).json({ message: '재촉 권한이 없습니다.' });
    return;
  }
  const currentSigners = doc.signs.filter((s) => s.ssStep === doc.docStep && s.ssResult === '0');
  for (const s of currentSigners) {
    s.remindDate = nowIso();
    pushAlert(s.userNo, '결재', `[재촉] 결재 요청: ${doc.docTitle}`, `signDocRead:${doc.docNo}`, user.userNo, user.userNm);
  }
  saveDb();
  res.json({ ok: true, message: '현재 결재자에게 알림을 보냈습니다.' });
});

signRouter.post('/api/sign/docs/:docNo/receive', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const doc = db.signDocs.find((d) => d.docNo === Number(req.params.docNo) && d.deleteFlag === 'N' && d.docStatus === '4');
  if (!doc) {
    res.status(404).json({ message: '문서를 찾을 수 없습니다.' });
    return;
  }
  const rc = doc.receives.find((r) => r.deptNo === user.deptNo);
  if (!rc) {
    res.status(403).json({ message: '수신 부서원만 처리할 수 있습니다.' });
    return;
  }
  const rcStatus = String(req.body?.rcStatus || '');
  const rcComment = String(req.body?.rcComment || '').trim();
  if (!['2', '3', '4'].includes(rcStatus)) {
    res.status(400).json({ message: '올바른 처리 상태를 선택해주세요.' });
    return;
  }
  if (rcStatus === '4' && !rcComment) {
    res.status(400).json({ message: '반송 사유를 입력해주세요.' });
    return;
  }
  rc.rcStatus = rcStatus as '2' | '3' | '4';
  rc.userNo = user.userNo;
  rc.userNm = user.userNm;
  rc.rcComment = rcComment;
  rc.rcDate = nowIso();
  saveDb();
  res.json({ ok: true });
});

// Absence / Deputy settings
signRouter.get('/api/sign/absences', (req: AuthedRequest, res) => {
  const userNo = req.currentUser!.userNo;
  res.json({
    myAbsences: db.signAbsences.filter((a) => a.userNo === userNo),
    deputyForMe: db.signAbsences.filter((a) => a.deputyNo === userNo),
  });
});

signRouter.post('/api/sign/absences', (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const deputyNo = Number(req.body?.deputyNo || 0);
  const startDate = String(req.body?.startDate || '');
  const endDate = String(req.body?.endDate || '');
  const reason = String(req.body?.reason || '').slice(0, 100);
  if (!deputyNo || deputyNo === user.userNo) {
    res.status(400).json({ message: '본인이 아닌 대결자를 선택해주세요.' });
    return;
  }
  if (!startDate || !endDate || endDate < startDate) {
    res.status(400).json({ message: '올바른 부재 기간을 입력해주세요.' });
    return;
  }
  const overlap = db.signAbsences.some(
    (a) => a.userNo === user.userNo && !(endDate < a.startDate || startDate > a.endDate)
  );
  if (overlap) {
    res.status(400).json({ message: '기존 부재 기간과 겹칩니다.' });
    return;
  }
  const deputy = db.users.find((u) => u.userNo === deputyNo && u.deleteFlag !== 'Y' && u.userStatus === 'A');
  if (!deputy) {
    res.status(400).json({ message: '유효한 대결자가 아닙니다.' });
    return;
  }
  const item = {
    saNo: nextId('absence'),
    userNo: user.userNo,
    userNm: user.userNm,
    deputyNo: deputy.userNo,
    deputyNm: deputy.userNm,
    startDate,
    endDate,
    reason,
    insertDate: nowIso(),
  };
  db.signAbsences.push(item);
  saveDb();
  res.json({ item });
});

signRouter.delete('/api/sign/absences/:saNo', (req: AuthedRequest, res) => {
  const saNo = Number(req.params.saNo);
  const idx = db.signAbsences.findIndex((a) => a.saNo === saNo && a.userNo === req.currentUser!.userNo);
  if (idx === -1) {
    res.status(404).json({ message: '항목을 찾을 수 없습니다.' });
    return;
  }
  db.signAbsences.splice(idx, 1);
  saveDb();
  res.json({ ok: true });
});

// Saved approval paths
signRouter.get('/api/sign/paths', (req: AuthedRequest, res) => {
  res.json({ paths: db.signPaths.filter((p) => p.userNo === req.currentUser!.userNo) });
});

signRouter.post('/api/sign/paths', (req: AuthedRequest, res) => {
  const spTitle = String(req.body?.spTitle || '').trim().slice(0, 30);
  const spSignPath = String(req.body?.spSignPath || '');
  if (!spTitle || !spSignPath) {
    res.status(400).json({ message: '경로명과 결재자를 입력해주세요.' });
    return;
  }
  const item = {
    spNo: nextId('signPath'),
    spTitle,
    userNo: req.currentUser!.userNo,
    spSignPath,
    insertDate: todayStr(),
  };
  db.signPaths.push(item);
  saveDb();
  res.json({ item });
});

signRouter.delete('/api/sign/paths/:spNo', (req: AuthedRequest, res) => {
  const idx = db.signPaths.findIndex((p) => p.spNo === Number(req.params.spNo) && p.userNo === req.currentUser!.userNo);
  if (idx !== -1) {
    db.signPaths.splice(idx, 1);
    saveDb();
  }
  res.json({ ok: true });
});

// Admin: Doc Type Designer CRUD
signRouter.post('/api/admin/sign/doctypes', requireAdminOrPerm('S'), (req, res) => {
  const dtNo = Number(req.body?.dtNo || 0);
  const dtTitle = String(req.body?.dtTitle || '').trim().slice(0, 30);
  const dtContents = String(req.body?.dtContents || '');
  const dtPathLock: 'Y' | 'N' = req.body?.dtPathLock === 'Y' ? 'Y' : 'N';
  const dtArbPos = String(req.body?.dtArbPos || '');
  const dtDeptOpen: 'Y' | 'N' = req.body?.dtDeptOpen === 'Y' ? 'Y' : 'N';
  const dtFields = (Array.isArray(req.body?.dtFields) ? req.body.dtFields : []) as SignFieldDef[];

  if (!dtTitle) {
    res.status(400).json({ message: '양식명을 입력해주세요.' });
    return;
  }
  let dtKind: 'G' | 'V' | 'E' | 'R' = 'G';
  if (dtFields.some((f) => f.role === 'vacation')) dtKind = 'V';
  else if (dtFields.some((f) => f.role === 'amount')) dtKind = 'E';
  else if (dtTitle.includes('보고')) dtKind = 'R';

  if (dtNo) {
    const existing = db.signDocTypes.find((t) => t.dtNo === dtNo);
    if (!existing) {
      res.status(404).json({ message: '양식을 찾을 수 없습니다.' });
      return;
    }
    existing.dtTitle = dtTitle;
    existing.dtContents = dtContents;
    existing.dtPathLock = dtPathLock;
    existing.dtArbPos = dtArbPos;
    existing.dtDeptOpen = dtDeptOpen;
    existing.dtFields = dtFields;
    existing.dtKind = dtKind;
    saveDb();
    res.json({ docType: existing });
    return;
  }

  const created = {
    dtNo: nextId('signDocType'),
    dtTitle,
    dtContents,
    deleteFlag: 'N' as const,
    dtKind,
    dtPathLock,
    dtArbPos,
    dtDeptOpen,
    dtFields,
  };
  db.signDocTypes.push(created);
  saveDb();
  res.json({ docType: created });
});

signRouter.delete('/api/admin/sign/doctypes/:dtNo', requireAdminOrPerm('S'), (req, res) => {
  const dt = db.signDocTypes.find((t) => t.dtNo === Number(req.params.dtNo));
  if (dt) {
    dt.deleteFlag = 'Y';
    saveDb();
  }
  res.json({ ok: true });
});
