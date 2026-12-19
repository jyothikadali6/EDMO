import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import path from 'node:path';
import { z } from 'zod';
import { validateAsset } from './checks';
import { parseBriefMessage } from './chat';
import { createRecommendations, configuredGenerator, type TextGenerator } from './generator';
import { CampaignStore, emptyState } from './store';
import type { Role } from './types';

const briefSchema = z.object({
  eventType: z.string().trim().min(2).max(80),
  program: z.string().trim().min(2).max(120),
  title: z.string().trim().min(3).max(140),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, 'Enter a valid event date.'),
  time: z.string().trim().min(1).max(80),
  audience: z.string().trim().min(3).max(240),
  registrationGoal: z.number().int().positive().max(100000),
  paidBudget: z.number().min(0).max(1000000),
});

interface ActorRequest extends Request {
  actor?: { role: Role; name: string };
}

export function createApp(
  store: CampaignStore,
  generator: TextGenerator = configuredGenerator(),
  frontendOrigins = process.env.FRONTEND_ORIGINS ?? '',
) {
  const app = express();
  const allowedOrigins = frontendOrigins.split(',').map((origin) => origin.trim()).filter(Boolean);
  if (allowedOrigins.length) {
    app.use(cors({
      origin: allowedOrigins,
      methods: ['GET', 'POST', 'PUT'],
      allowedHeaders: ['Content-Type', 'x-user-role', 'x-user-name'],
    }));
  }
  app.use(express.json({ limit: '100kb' }));

  app.use('/api', (req: ActorRequest, res: Response, next: NextFunction) => {
    if (req.path === '/health') return next();
    const role = req.header('x-user-role');
    if (role !== 'marketing' && role !== 'admissions') {
      return res.status(401).json({ error: 'Choose a signed-in demo user to continue.' });
    }
    if (role === 'admissions') return res.status(403).json({ error: 'Admissions advisors do not have access to Campaign Planner.' });
    req.actor = { role, name: (req.header('x-user-name') || 'Marketing user').slice(0, 80) };
    return next();
  });

  const actor = (req: ActorRequest) => req.actor!;
  const fail = (res: Response, message: string, status = 400) => res.status(status).json({ error: message });

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/state', (_req: ActorRequest, res) => res.json({ state: store.getState(), audit: store.getAudit() }));

  app.post('/api/chat/parse', (req: ActorRequest, res) => {
    const message = z.string().trim().min(8).max(1000).safeParse(req.body?.message);
    if (!message.success) return fail(res, 'Describe the event in a little more detail (8–1,000 characters).');
    try {
      return res.json({ brief: parseBriefMessage(message.data) });
    } catch (error) {
      return fail(res, error instanceof Error ? error.message : 'Could not understand that event brief.');
    }
  });

  app.post('/api/brief', (req: ActorRequest, res) => {
    const parsed = briefSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, parsed.error.issues[0]?.message ?? 'Brief is invalid.');
    const brief = parsed.data;
    const state = {
      ...emptyState(),
      brief,
      recommendations: createRecommendations(brief),
    };
    store.saveState(state);
    const user = actor(req);
    store.addAudit(user.name, user.role, 'brief_saved', brief.title);
    return res.json({ state, audit: store.getAudit() });
  });

  app.put('/api/recommendations', (req: ActorRequest, res) => {
    const state = store.getState();
    if (!state.brief) return fail(res, 'Create a brief before editing recommendations.', 409);
    if (state.planApproved) return fail(res, 'The approved plan is locked.', 409);
    const changes = z.array(z.object({ id: z.string(), selected: z.boolean(), budget: z.number().min(0).max(1000000) })).safeParse(req.body);
    if (!changes.success) return fail(res, 'Recommendation updates are invalid.');
    if (changes.data.some((change) => !state.recommendations.some((item) => item.id === change.id))) return fail(res, 'Unknown recommendation.');
    state.recommendations = state.recommendations.map((item) => {
      const change = changes.data.find((entry) => entry.id === item.id);
      if (!change) return item;
      return { ...item, selected: change.selected, budget: change.budget, estimatedRegistrations: Math.floor(change.budget / item.costPerRegistration) };
    });
    const selected = state.recommendations.filter((item) => item.selected);
    if (selected.reduce((sum, item) => sum + item.budget, 0) > state.brief.paidBudget) return fail(res, 'Selected channel budgets exceed the paid budget.');
    store.saveState(state);
    const user = actor(req);
    store.addAudit(user.name, user.role, 'plan_edited', state.brief.title);
    return res.json({ state, audit: store.getAudit() });
  });

  app.post('/api/approve-plan', async (req: ActorRequest, res) => {
    const state = store.getState();
    if (!state.brief) return fail(res, 'Create a brief before approving a plan.', 409);
    if (state.planApproved) return fail(res, 'The plan has already been approved.', 409);
    const selected = state.recommendations.filter((item) => item.selected);
    if (!selected.length) return fail(res, 'Select at least one campaign channel.');
    if (selected.reduce((sum, item) => sum + item.budget, 0) > state.brief.paidBudget) return fail(res, 'Selected channel budgets exceed the paid budget.');
    try {
      const generated = await generator.generate(state.brief, selected);
      const assetSchema = z.object({
        id: z.string().min(1).max(100),
        kind: z.enum(['ad', 'landing', 'form']),
        channel: z.string().min(1).max(80),
        title: z.string().min(1).max(160),
        content: z.record(z.string(), z.union([z.string().max(5000), z.boolean()])),
      });
      const parsedAssets = z.array(assetSchema).safeParse(generated);
      if (!parsedAssets.success) return fail(res, 'The text generator returned invalid assets.', 502);
      const assets = parsedAssets.data;
      const ids = new Set(assets.map((asset) => asset.id));
      const channels = new Set(assets.filter((asset) => asset.kind === 'ad').map((asset) => asset.channel));
      if (ids.size !== assets.length || assets.filter((asset) => asset.kind === 'landing').length !== 1 || assets.filter((asset) => asset.kind === 'form').length !== 1 || selected.some((option) => !channels.has(option.channel)) || channels.size !== selected.length) {
        return fail(res, 'The text generator returned an incomplete campaign asset set.', 502);
      }
      state.assets = assets.map((asset) => ({ ...asset, status: 'draft' as const }));
      state.planApproved = true;
      store.saveState(state);
      const user = actor(req);
      store.addAudit(user.name, user.role, 'plan_approved', state.brief.title);
      return res.json({ state, audit: store.getAudit() });
    } catch (error) {
      return fail(res, error instanceof Error ? error.message : 'Asset generation failed.', 502);
    }
  });

  app.put('/api/assets/:id', (req: ActorRequest, res) => {
    const state = store.getState();
    if (!state.planApproved) return fail(res, 'Approve the plan before editing assets.', 409);
    if (state.launched) return fail(res, 'Launched assets are locked.', 409);
    const asset = state.assets.find((item) => item.id === req.params.id);
    if (!asset) return fail(res, 'Asset not found.', 404);
    const content = z.record(z.string(), z.union([z.string().max(5000), z.boolean()])).safeParse(req.body.content);
    if (!content.success) return fail(res, 'Asset content is invalid.');
    asset.content = content.data;
    asset.status = 'draft';
    store.saveState(state);
    const user = actor(req);
    store.addAudit(user.name, user.role, 'asset_edited', asset.title);
    return res.json({ state, audit: store.getAudit(), checks: validateAsset(asset) });
  });

  app.post('/api/assets/:id/regenerate', async (req: ActorRequest, res) => {
    const state = store.getState();
    if (!state.planApproved) return fail(res, 'Approve the plan before regenerating assets.', 409);
    if (state.launched) return fail(res, 'Launched assets are locked.', 409);
    const asset = state.assets.find((item) => item.id === req.params.id);
    if (!asset) return fail(res, 'Asset not found.', 404);
    try {
      const regenerated = await generator.generate(state.brief!, state.recommendations.filter((item) => item.selected));
      const replacement = regenerated.find((item) => item.id === asset.id);
      if (!replacement) return fail(res, 'The generator did not return this asset.', 502);
      Object.assign(asset, replacement, { status: 'draft' as const });
      store.saveState(state);
      const user = actor(req);
      store.addAudit(user.name, user.role, 'asset_regenerated', asset.title);
      return res.json({ state, audit: store.getAudit(), checks: validateAsset(asset) });
    } catch (error) {
      return fail(res, error instanceof Error ? error.message : 'Asset generation failed.', 502);
    }
  });

  app.post('/api/assets/:id/approve', (req: ActorRequest, res) => {
    const state = store.getState();
    if (!state.planApproved) return fail(res, 'Approve the plan before approving assets.', 409);
    if (state.launched) return fail(res, 'Launched assets are locked.', 409);
    const asset = state.assets.find((item) => item.id === req.params.id);
    if (!asset) return fail(res, 'Asset not found.', 404);
    const checks = validateAsset(asset);
    if (!checks.valid) return res.status(422).json({ error: 'This asset needs changes before approval.', checks });
    asset.status = 'approved';
    store.saveState(state);
    const user = actor(req);
    store.addAudit(user.name, user.role, 'asset_approved', asset.title);
    return res.json({ state, audit: store.getAudit(), checks });
  });

  app.post('/api/launch', (req: ActorRequest, res) => {
    const state = store.getState();
    if (!state.planApproved) return fail(res, 'Approve the plan before launch.', 409);
    if (!state.assets.length || state.assets.some((asset) => asset.status !== 'approved')) return fail(res, 'Approve every campaign asset before launch.', 409);
    const invalid = state.assets.filter((asset) => !validateAsset(asset).valid);
    if (invalid.length) return res.status(422).json({ error: 'One or more assets failed the launch checks.' });
    if (state.launched) return fail(res, 'This campaign has already launched.', 409);
    state.launched = true;
    state.liveAt = new Date().toISOString();
    store.saveState(state);
    const user = actor(req);
    store.addAudit(user.name, user.role, 'campaign_launched', state.brief?.title ?? 'Campaign');
    return res.json({ state, audit: store.getAudit() });
  });

  const dist = path.resolve(process.cwd(), 'dist');
  app.use(express.static(dist));
  app.get('*path', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    return res.sendFile(path.join(dist, 'index.html'), (error) => error && next(error));
  });

  return app;
}
