import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { ROLL_NUMBER } from './src/core/config.ts';
import {
  addMember,
  auditCredits,
  bookSlot,
  cancelBooking,
  completeSession,
  createOffer,
  rateSession,
} from './src/core/rules.ts';
import {
  loadServerState,
  mutateServerState,
  resetServerState,
} from './src/server/store.ts';
import { runAll } from './src/tests/scenarios.ts';

async function startServer(): Promise<void> {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '1mb' }));

  // Ensure initial state exists on boot
  loadServerState();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'SkillSwap', rollNumber: ROLL_NUMBER });
  });

  app.get('/api/state', (_req, res) => {
    const { state, reseededNotice } = loadServerState();
    const audit = auditCredits(state);
    res.json({ ok: true, state, audit, reseededNotice });
  });

  const sendOutcome = <T>(
    req: express.Request,
    res: express.Response,
    outcome: ReturnType<typeof mutateServerState<T>>,
    successStatus = 200,
  ): void => {
    if (outcome.ok) {
      res.status(successStatus).json(outcome);
      return;
    }
    const { state } = loadServerState();
    const status = req.get('x-skillswap-client') === 'ui' ? 200 : 400;
    res.status(status).json({ ...outcome, state });
  };

  app.post('/api/bookings', (req, res) => {
    const { learnerId, offerId, slotId } = req.body ?? {};
    const outcome = mutateServerState((state, now) =>
      bookSlot(state, { learnerId, offerId, slotId }, now),
    );
    sendOutcome(req, res, outcome, 201);
  });

  app.post('/api/bookings/:id/cancel', (req, res) => {
    const bookingId = req.params.id;
    const { actorId } = req.body ?? {};
    const outcome = mutateServerState((state, now) =>
      cancelBooking(state, { bookingId, actorId }, now),
    );
    sendOutcome(req, res, outcome, 200);
  });

  app.post('/api/bookings/:id/complete', (req, res) => {
    const bookingId = req.params.id;
    const { actorId } = req.body ?? {};
    const outcome = mutateServerState((state, now) =>
      completeSession(state, { bookingId, actorId }, now),
    );
    sendOutcome(req, res, outcome, 200);
  });

  app.post('/api/bookings/:id/rate', (req, res) => {
    const bookingId = req.params.id;
    const { actorId, rating } = req.body ?? {};
    const outcome = mutateServerState((state, now) =>
      rateSession(state, { bookingId, actorId, rating: Number(rating) }, now),
    );
    sendOutcome(req, res, outcome, 200);
  });

  app.post('/api/offers', (req, res) => {
    const { mentorId, title, category, level, durationMin, cost, slotStarts } = req.body ?? {};
    const outcome = mutateServerState((state, now) =>
      createOffer(
        state,
        {
          mentorId,
          title,
          category,
          level,
          durationMin: Number(durationMin),
          cost: typeof cost === 'number' ? cost : Number(cost),
          slotStarts: Array.isArray(slotStarts) ? slotStarts : [],
        },
        now,
      ),
    );
    sendOutcome(req, res, outcome, 201);
  });

  app.post('/api/members', (req, res) => {
    const { name } = req.body ?? {};
    const outcome = mutateServerState((state, now) => addMember(state, { name }, now));
    sendOutcome(req, res, outcome, 201);
  });

  app.post('/api/reset', (_req, res) => {
    const state = resetServerState();
    const audit = auditCredits(state);
    res.json({ ok: true, state, audit });
  });

  app.get('/api/tests', (_req, res) => {
    const results = runAll(Date.now());
    const passed = results.filter((r) => r.pass).length;
    res.json({
      ok: passed === results.length,
      total: results.length,
      passed,
      results,
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`SkillSwap server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SkillSwap server:', err);
  process.exit(1);
});
