import http from 'http';
import path from 'path';
import fs from 'fs';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';

import { db, getValidSession, pushAlert, saveDb } from './server/store.ts';
import { initWebSocketServer, sendToUsers } from './server/ws.ts';
import { nowIso, todayStr } from './server/dates.ts';
import { authRouter } from './server/routes/auth.ts';
import { boardRouter, notifyMustRead } from './server/routes/board.ts';
import { signRouter } from './server/routes/sign.ts';
import { scheduleRouter } from './server/routes/schedule.ts';
import { attendRouter } from './server/routes/attend.ts';
import { projectRouter } from './server/routes/project.ts';
import { messengerRouter } from './server/routes/messenger.ts';
import { mailRouter } from './server/routes/mail.ts';
import { contactRouter } from './server/routes/contact.ts';
import { adminRouter } from './server/routes/admin.ts';

dotenv.config();

async function bootstrap() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '15mb' }));

  // Security headers baseline
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Mount API routes
  app.use(authRouter);
  app.use(boardRouter);
  app.use(signRouter);
  app.use(scheduleRouter);
  app.use(attendRouter);
  app.use(projectRouter);
  app.use(messengerRouter);
  app.use(mailRouter);
  app.use(contactRouter);
  app.use(adminRouter);

  // Unknown API route handler
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ message: '요청한 API를 찾을 수 없습니다.' });
  });

  // Create HTTP server & attach WebSocket /messengerWs
  const server = http.createServer(app);
  initWebSocketServer(server, getValidSession, () => db);

  // Background scheduled jobs (every 60s)
  setInterval(() => {
    const now = nowIso();
    const today = todayStr();

    // 1. Scheduled messenger messages
    const dueReserves = db.msgReserves.filter((r) => r.rvStatus === 'W' && r.sendDate <= now);
    for (const rv of dueReserves) {
      const sender = db.users.find((u) => u.userNo === rv.userNo);
      if (!sender) {
        rv.rvStatus = 'F';
        rv.rvError = '발송자를 찾을 수 없습니다.';
        continue;
      }
      const mmNo = (db.counters.msg || 0) + 1;
      db.counters.msg = mmNo;
      const msg = {
        mmNo,
        mrNo: rv.mrNo,
        userNo: sender.userNo,
        userNm: sender.userNm,
        mmContents: rv.rvContents,
        insertDate: now,
        mmType: 'T' as const,
        deleteFlag: 'N' as const,
        purgeYn: 'N' as const,
        fwdFlag: 'N' as const,
        mentions: [],
        reactions: [],
      };
      db.msgMessages.push(msg);
      const memberNos = db.msgMembers.filter((m) => m.mrNo === rv.mrNo).map((m) => m.userNo);
      sendToUsers(memberNos, { push: 'message', mrNo: rv.mrNo, message: msg });
      db.msgReserves = db.msgReserves.filter((x) => x.rvNo !== rv.rvNo);
      saveDb();
    }

    // 2. Must-read scheduled board posts reaching openDate
    for (const b of db.boards) {
      if (b.brdDeleteFlag === 'N' && b.brdTemp === 'N' && b.brdMust === 'Y' && (!b.openDate || b.openDate <= now)) {
        notifyMustRead(b.brdNo);
      }
    }

    // 3. Schedule reminders
    const nowMs = Date.now();
    for (const s of db.schedules) {
      if (s.deleteFlag === 'Y' || s.ssAlarm === null || s.ssAlarm === undefined) continue;
      const startIso = s.ssAllDay === 'Y' ? `${s.ssStartDate}T09:00:00` : `${s.ssStartDate}T${s.ssStartHour}:${s.ssStartMinute}:00`;
      const startMs = new Date(startIso).getTime();
      const triggerMs = startMs - s.ssAlarm * 60000;
      if (nowMs >= triggerMs && nowMs < startMs && !(s.alarmSentDates || []).includes(today)) {
        s.alarmSentDates = [...(s.alarmSentDates || []), today];
        const targets = new Set<number>([s.userNo, ...s.attendees.filter((a) => a.saStatus !== '2').map((a) => a.userNo)]);
        for (const uNo of targets) {
          pushAlert(uNo, '일정', `일정 알림: ${s.ssTitle}`, `scheduleRead:${s.ssNo}`, s.userNo, s.userNm);
        }
        saveDb();
      }
    }
  }, 60000);

  // Vite dev middleware or production static serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server, path: '/__vite_hmr' },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const PORT = Number(process.env.PORT || 3000);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Groupware9-G server running on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start Groupware9-G server:', err);
  process.exit(1);
});
