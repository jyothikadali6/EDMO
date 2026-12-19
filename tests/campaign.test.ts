import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { createApp } from '../server/app';
import { parseBriefMessage } from '../server/chat';
import { TemplateGenerator } from '../server/generator';
import { CampaignStore } from '../server/store';
import type { CampaignAsset } from '../server/types';

const store = new CampaignStore(':memory:');
const frontendOrigin = 'https://planner.example';
const server: Server = createServer(createApp(store, new TemplateGenerator(), frontendOrigin));
let baseUrl = '';
const headers: Record<string, string> = { 'content-type': 'application/json', 'x-user-role': 'marketing', 'x-user-name': 'Aarav Sharma' };
const testBrief = {
  eventType: 'Webinar', program: 'Online MBA', title: 'MBA program webinar', date: '2027-01-14', time: '5:30 PM ET',
  audience: 'Working professionals exploring graduate programs', registrationGoal: 100, paidBudget: 8000,
};

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address && typeof address !== 'string') baseUrl = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  store.close();
});

async function call(url: string, method = 'GET', body?: unknown, auth = headers) {
  const response = await fetch(`${baseUrl}/api${url}`, {
    method, headers: auth,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, data: await response.json() as Record<string, any> };
}
async function createBrief() { return call('/brief', 'POST', testBrief); }
async function makePlan() {
  await createBrief();
  return call('/approve-plan', 'POST');
}

const asset = (overrides: Partial<CampaignAsset> = {}): CampaignAsset => ({
  id: 'check-asset', kind: 'ad', channel: 'Meta', title: 'Sample ad', status: 'draft',
  content: { headline: 'Join our webinar', description: 'Explore a program with our team.' }, ...overrides,
});

describe('campaign content checks', () => {
  it('parses the example natural-language event brief', () => {
    const brief = parseBriefMessage('Plan a webinar for the Online MBA on Jan 14 with $4,000', new Date('2026-12-18T12:00:00'));
    expect(brief.eventType).toBe('Webinar');
    expect(brief.program).toBe('Online MBA');
    expect(brief.date).toBe('2027-01-14');
    expect(brief.paidBudget).toBe(4000);
  });

  it('parses explicit audience, title, time, and registration goal', () => {
    const brief = parseBriefMessage('Plan an open house for the Data Science MS on Mar 9, 2027 at 6:00 PM ET with $2,500, 80 registrations audience: career changers title: Data Science Open House');
    expect(brief.eventType).toBe('Open House');
    expect(brief.program).toBe('Data Science MS');
    expect(brief.title).toBe('Data Science Open House');
    expect(brief.registrationGoal).toBe(80);
    expect(brief.audience).toBe('career changers');
  });

  it('rejects invalid natural-language dates and out-of-range budgets', () => {
    expect(() => parseBriefMessage('Plan webinar for MBA on Feb 30 with $4,000')).toThrow(/date/i);
    expect(() => parseBriefMessage('Plan webinar for MBA with $2,000,000')).toThrow(/budget/i);
  });

  it('rejects a Google Search headline over 30 characters', async () => {
    const result = await import('../server/checks').then(({ validateAsset }) => validateAsset(asset({ channel: 'Google Search', content: { headline: 'This headline is definitely too long', description: 'Join us for an event.' } })));
    expect(result.valid).toBe(false);
    expect(result.issues[0]).toContain('headline');
  });

  it('rejects a Google Search description over 90 characters', async () => {
    const { validateAsset } = await import('../server/checks');
    const result = validateAsset(asset({ channel: 'Google Search', content: { headline: 'Learn with us', description: 'x'.repeat(91) } }));
    expect(result.valid).toBe(false);
    expect(result.issues[0]).toContain('description');
  });

  it('blocks copy promising admission or career outcomes', async () => {
    const { validateAsset } = await import('../server/checks');
    const result = validateAsset(asset({ content: { headline: 'Guaranteed admission to your future', description: 'Join our webinar.' } }));
    expect(result.valid).toBe(false);
    expect(result.issues.join(' ')).toMatch(/promises admission or an outcome/i);
  });

  it('blocks direct job-placement and salary promises', async () => {
    const { validateAsset } = await import('../server/checks');
    const placement = validateAsset(asset({ content: { headline: '100% job placement for every graduate' } }));
    const salary = validateAsset(asset({ content: { headline: 'Earn up to $120,000 after graduation' } }));
    expect(placement.valid).toBe(false);
    expect(salary.valid).toBe(false);
  });

  it('requires explicit email consent on registration forms', async () => {
    const { validateAsset } = await import('../server/checks');
    const result = validateAsset(asset({ kind: 'form', content: { headline: 'Register', emailConsent: false } }));
    expect(result.valid).toBe(false);
    expect(result.issues[0]).toContain('email-consent');
  });

  it('accepts safe copy and a consented form', async () => {
    const { validateAsset } = await import('../server/checks');
    expect(validateAsset(asset()).valid).toBe(true);
    expect(validateAsset(asset({ kind: 'form', content: { headline: 'Register', emailConsent: true } })).valid).toBe(true);
  });
});

describe('API authorization and approval gates', () => {
  it('allows browser API requests from the configured frontend origin', async () => {
    const response = await fetch(`${baseUrl}/api/state`, {
      method: 'OPTIONS',
      headers: {
        origin: frontendOrigin,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type,x-user-role,x-user-name',
      },
    });

    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe(frontendOrigin);
    expect(response.headers.get('access-control-allow-headers')).toContain('x-user-role');
  });

  it('requires an authenticated demo role', async () => {
    const result = await call('/state', 'GET', undefined, { 'content-type': 'application/json' });
    expect(result.status).toBe(401);
  });

  it('denies Admissions users at the API boundary', async () => {
    const result = await call('/state', 'GET', undefined, { ...headers, 'x-user-role': 'admissions' });
    expect(result.status).toBe(403);
  });

  it('does not allow plan approval before a brief exists', async () => {
    store.saveState({ brief: null, recommendations: [], planApproved: false, assets: [], launched: false, liveAt: null });
    const result = await call('/approve-plan', 'POST');
    expect(result.status).toBe(409);
  });

  it('rejects malformed event dates at the API boundary', async () => {
    const result = await call('/brief', 'POST', { ...testBrief, date: '2027-02-30' });
    expect(result.status).toBe(400);
    expect(result.data.error).toContain('valid event date');
  });

  it('rejects selected channel budgets above the approved budget', async () => {
    await createBrief();
    const state = store.getState();
    const updates = state.recommendations.map((item) => ({ id: item.id, selected: item.id === 'meta', budget: item.id === 'meta' ? 8001 : item.budget }));
    const result = await call('/recommendations', 'PUT', updates);
    expect(result.status).toBe(400);
    expect(result.data.error).toContain('exceed the paid budget');
  });

  it('records channel-plan edits with actor and timestamp', async () => {
    await createBrief();
    const state = store.getState();
    const updates = state.recommendations.map((item) => ({ id: item.id, selected: item.selected, budget: item.id === 'meta' ? item.budget - 100 : item.budget }));
    const result = await call('/recommendations', 'PUT', updates);
    expect(result.status).toBe(200);
    const edit = (result.data.audit as { user: string; role: string; action: string; timestamp: string }[]).find((entry) => entry.action === 'plan_edited');
    expect(edit?.user).toBe('Aarav Sharma');
    expect(edit?.role).toBe('marketing');
    expect(Number.isNaN(Date.parse(edit?.timestamp ?? ''))).toBe(false);
  });

  it('prevents launch until the plan and all assets are approved', async () => {
    await createBrief();
    expect((await call('/launch', 'POST')).status).toBe(409);
    const plan = await call('/approve-plan', 'POST');
    expect(plan.status).toBe(200);
    expect((await call('/launch', 'POST')).data.error).toContain('every campaign asset');
  });

  it('blocks approval of unsafe assets through the API', async () => {
    await makePlan();
    const state = store.getState();
    const target = state.assets.find((item) => item.kind === 'ad')!;
    await call(`/assets/${target.id}`, 'PUT', { content: { ...target.content, description: 'Guaranteed admission when you attend.' } });
    const result = await call(`/assets/${target.id}/approve`, 'POST');
    expect(result.status).toBe(422);
    const edit = (await call('/state')).data.audit as { action: string; user: string; timestamp: string }[];
    expect(edit.some((entry) => entry.action === 'asset_edited' && entry.user === 'Aarav Sharma' && Date.parse(entry.timestamp) > 0)).toBe(true);
  });

  it('launches only after every valid asset is approved and records an audit event', async () => {
    const plan = await makePlan();
    expect(plan.status).toBe(200);
    const state = plan.data.state as { assets: CampaignAsset[] };
    for (const item of state.assets) {
      const approved = await call(`/assets/${item.id}/approve`, 'POST');
      expect(approved.status).toBe(200);
    }
    const launch = await call('/launch', 'POST');
    expect(launch.status).toBe(200);
    expect(launch.data.state.launched).toBe(true);
    expect((launch.data.audit as { action: string }[]).some((entry) => entry.action === 'campaign_launched')).toBe(true);
    const actions = (launch.data.audit as { action: string }[]).map((entry) => entry.action);
    expect(actions).toContain('brief_saved');
    expect(actions).toContain('plan_approved');
    expect(actions).toContain('asset_approved');
  });
});
