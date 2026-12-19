import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ArrowDownToLine, ArrowRight, Bot, CalendarDays, Check, CheckCircle2, ChevronDown, CircleAlert, ClipboardCheck, Clock3, Download, ExternalLink, FileText, Globe2, LayoutDashboard, LockKeyhole, Megaphone, MessageSquare, RefreshCw, ShieldCheck, Sparkles, Target, Users, WalletCards, X } from 'lucide-react';
import { validateAsset } from '../server/checks';
import { apiUrl } from './api';
import ChatPanel from './ChatPanel';
import './activity.css';
import type { AuditEntry, Brief, CampaignAsset, CampaignState, Recommendation, Role } from '../server/types';

type ApiReply = { state: CampaignState; audit: AuditEntry[]; error?: string; checks?: { valid: boolean; issues: string[] } };
const initialBrief: Brief = {
  eventType: 'Webinar', program: 'Online MBA', title: 'The future of business starts here',
  date: '2027-01-14', time: '5:30 PM ET', audience: 'Working professionals exploring graduate business programs',
  registrationGoal: 180, paidBudget: 8000,
};
const blankState: CampaignState = { brief: null, recommendations: [], planApproved: false, assets: [], launched: false, liveAt: null };

function money(value: number) { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value); }
function dateLabel(value: string) {
  if (!value) return 'Pick a date';
  return new Date(`${value}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function App() {
  const [role, setRole] = useState<Role>('marketing');
  const [user, setUser] = useState('Aarav Sharma');
  const [state, setState] = useState<CampaignState>(blankState);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [brief, setBrief] = useState<Brief>(initialBrief);
  const [localRecs, setLocalRecs] = useState<Recommendation[]>([]);
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [showLaunch, setShowLaunch] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [dirtyAssets, setDirtyAssets] = useState<Record<string, Record<string, string | boolean>>>({});
  const [activeView, setActiveView] = useState<'planner' | 'activity'>('planner');
  const [auditFilter, setAuditFilter] = useState<'all' | 'approvals' | 'edits' | 'launches'>('all');

  const request = useCallback(async (url: string, method = 'GET', body?: unknown): Promise<ApiReply> => {
    const response = await fetch(apiUrl(url), {
      method,
      headers: { 'Content-Type': 'application/json', 'x-user-role': role, 'x-user-name': user },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await response.json() as ApiReply;
    if (!response.ok) throw new Error(data.error || 'Something went wrong.');
    return data;
  }, [role, user]);

  const sync = useCallback((reply: ApiReply) => {
    setState(reply.state);
    setAudit(reply.audit ?? []);
    if (reply.state.brief) setBrief(reply.state.brief);
    setLocalRecs(reply.state.recommendations);
    setStep(reply.state.launched ? 3 : reply.state.planApproved ? 2 : reply.state.brief ? 1 : 0);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try { sync(await request('/state')); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load campaign.'); }
    finally { setLoading(false); }
  }, [request, sync]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(''), 2800); return () => window.clearTimeout(timer); }, [toast]);

  const run = async (action: () => Promise<ApiReply>, success?: string) => {
    setBusy(true); setError('');
    try { sync(await action()); if (success) setToast(success); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Action failed.'); }
    finally { setBusy(false); }
  };

  const selected = localRecs.filter((item) => item.selected);
  const selectedSpend = selected.reduce((sum, item) => sum + item.budget, 0);
  const estimated = selected.reduce((sum, item) => sum + item.estimatedRegistrations, 0);
  const allocatedPct = brief.paidBudget ? Math.min(100, Math.round(selectedSpend / brief.paidBudget * 100)) : 0;
  const steps = ['Brief', 'Channel plan', 'Creative studio', 'Launch'];
  const isLocked = role === 'admissions';

  const submitBrief = (event: React.FormEvent) => {
    event.preventDefault();
    void run(() => request('/brief', 'POST', brief), 'Brief saved. Review your channel mix.');
  };
  const approvePlan = async () => {
    setBusy(true); setError('');
    try {
      await request('/recommendations', 'PUT', localRecs.map(({ id, selected: isSelected, budget }) => ({ id, selected: isSelected, budget })));
      sync(await request('/approve-plan', 'POST'));
      setToast('Plan approved. Your creative is ready to review.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not approve plan.'); }
    finally { setBusy(false); }
  };

  const updateAssetContent = async (asset: CampaignAsset) => {
    const content = dirtyAssets[asset.id] ?? asset.content;
    await run(async () => {
      const reply = await request(`/assets/${asset.id}`, 'PUT', { content });
      setDirtyAssets((current) => { const next = { ...current }; delete next[asset.id]; return next; });
      return reply;
    }, 'Changes saved. Review checks before approval.');
  };

  const downloadHandoff = () => {
    if (!state.brief) return;
    const bundle = {
      institution: 'Connected University',
      exportedAt: new Date().toISOString(),
      campaign: {
        brief: state.brief,
        channels: state.recommendations.filter((item) => item.selected),
        assets: state.assets,
        planApproved: state.planApproved,
        launched: state.launched,
        liveAt: state.liveAt,
      },
      audit,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = state.brief.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'campaign';
    link.href = url;
    link.download = `${slug}-handoff.json`;
    link.click();
    URL.revokeObjectURL(url);
    setToast('Campaign handoff downloaded.');
  };

  const visibleAudit = audit.filter((entry) => {
    if (auditFilter === 'approvals') return entry.action.includes('approved');
    if (auditFilter === 'edits') return entry.action.includes('edited') || entry.action.includes('saved') || entry.action.includes('regenerated');
    if (auditFilter === 'launches') return entry.action.includes('launched');
    return true;
  });

  const draftAssets = useMemo(() => state.assets.map((asset) => ({ ...asset, content: dirtyAssets[asset.id] ?? asset.content })), [state.assets, dirtyAssets]);

  if (loading) return <div className="loading-screen"><div className="brand-mark">e</div><span>Opening your campaign studio…</span></div>;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup"><div className="brand-mark">e</div><div><strong>edmo<span>360</span></strong><small>GROWTH STUDIO</small></div></div>
        <div className="workspace-label">WORKSPACE</div>
        <button className="workspace-switch"><div className="school-avatar">C</div><span><b>Connected University</b><small>Marketing team</small></span><ChevronDown size={16} /></button>
        <div className="nav-label">YOUR WORKSPACE</div>
        <button className={`nav-item ${activeView === 'planner' ? 'active' : ''}`} onClick={() => setActiveView('planner')}><LayoutDashboard size={18} />Campaign planner</button>
        <button className={`nav-item ${activeView === 'activity' ? 'active' : ''}`} onClick={() => setActiveView('activity')}><Activity size={18} />Activity log</button>
        <div className="sidebar-bottom">
          <div className="help-card"><div className="help-icon"><Sparkles size={16} /></div><strong>Good campaigns start with a clear goal.</strong><p>Set your audience, then let your plan do the heavy lifting.</p><a onClick={() => setToast('Tip: start with an achievable registration goal.')}>Planning tips <ArrowRight size={13} /></a></div>
          <div className="sidebar-user"><div className="avatar">{user.split(' ').map((part) => part[0]).join('').slice(0, 2)}</div><div><b>{user}</b><small>{role === 'marketing' ? 'Marketing manager' : 'Admissions advisor'}</small></div><button aria-label="User settings"><ChevronDown size={16} /></button></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar"><div className="breadcrumbs">Workspace <span>/</span> <b>Campaign planner</b></div><div className="topbar-right"><span className="saved-indicator"><span /> All changes saved</span><div className="role-menu"><Users size={15} /><select aria-label="Demo user role" value={role} onChange={(event) => { const nextRole = event.target.value as Role; setRole(nextRole); setUser(nextRole === 'marketing' ? 'Aarav Sharma' : 'Priya Iyer'); }}><option value="marketing">Marketing · Aarav Sharma</option><option value="admissions">Admissions · Priya Iyer</option></select></div><button className="avatar top-avatar" title="Switch Marketing demo user" disabled={role !== 'marketing'} onClick={() => { setUser(user === 'Aarav Sharma' ? 'Rohan Mehta' : 'Aarav Sharma'); }}>{user.split(' ').map((part) => part[0]).join('')}</button></div></header>

        {isLocked ? <section className="access-denied"><div className="lock-bubble"><LockKeyhole size={25} /></div><span className="eyebrow">ROLE ACCESS</span><h1>This workspace is for Marketing.</h1><p>Admissions advisors can’t create, approve, or launch campaigns. Switch to a Marketing demo user to continue.</p><button className="primary-button" onClick={() => setRole('marketing')}>Switch to Marketing <ArrowRight size={16} /></button><small>Access is enforced on the API, not just this screen.</small></section> : <>
          <div hidden={activeView !== 'activity'}>
            <div className="page-heading"><div><div className="eyebrow">CONNECTED UNIVERSITY · AUDIT TRAIL</div><h1>Campaign activity</h1><p>Review who changed or approved campaign work, and when.</p></div><button className="secondary-button" disabled={!state.brief} onClick={downloadHandoff}><Download size={15} /> Export handoff</button></div>
            <div className="activity-toolbar"><div className="activity-count"><Activity size={16} /><span><b>{audit.length}</b> recorded actions</span></div><div className="filter-tabs" role="group" aria-label="Filter audit activity">{(['all', 'approvals', 'edits', 'launches'] as const).map((filter) => <button key={filter} className={auditFilter === filter ? 'selected' : ''} onClick={() => setAuditFilter(filter)}>{filter[0].toUpperCase() + filter.slice(1)}</button>)}</div></div>
            {visibleAudit.length ? <div className="activity-list">{visibleAudit.map((entry) => <article className="activity-entry" key={entry.id}><div className={`activity-entry-icon ${entry.action.includes('approved') ? 'audit-approval' : entry.action.includes('launch') ? 'audit-launch' : 'audit-edit'}`}>{entry.action.includes('approved') ? <CheckCircle2 size={16} /> : entry.action.includes('launch') ? <Megaphone size={16} /> : <FileText size={16} />}</div><div className="activity-entry-copy"><strong>{entry.action.replaceAll('_', ' ')}</strong><span>{entry.target}</span></div><div className="activity-entry-user"><b>{entry.user}</b><small>{entry.role === 'marketing' ? 'Marketing' : 'Admissions'}</small></div><time>{new Date(entry.timestamp).toLocaleString()}</time></article>)}</div> : <div className="activity-empty"><Activity size={22} /><b>No {auditFilter === 'all' ? '' : `${auditFilter} `}activity yet</b><span>Brief edits, approvals, and launches will appear here.</span></div>}
          </div>
          <div hidden={activeView !== 'planner'}>
          <div className="page-heading"><div><div className="eyebrow">CAMPAIGN WORKSPACE <span className="live-dot" /> CONNECTED UNIVERSITY</div><h1>{state.brief?.title || 'Plan a campaign that connects.'}</h1><p>Turn your event brief into a thoughtful, launch-ready campaign.</p></div><button className="quiet-button" onClick={() => void load()}><RefreshCw size={15} /> Refresh</button></div>

          <nav className="stepper" aria-label="Campaign progress">{steps.map((label, index) => <button key={label} className={`step ${index === step ? 'current' : ''} ${index < step ? 'complete' : ''}`} onClick={() => { if (index <= step) setStep(index); }} disabled={index > step}><span className="step-icon">{index < step ? <Check size={14} /> : index + 1}</span><span>{label}</span>{index < steps.length - 1 && <i />}</button>)}</nav>

          {error && <div className="alert error-alert"><CircleAlert size={18} /><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss"><X size={16} /></button></div>}
          {state.launched && <div className="alert launch-banner"><div className="launch-icon"><Check size={17} /></div><span><b>You’re live.</b> {state.assets.length} approved assets launched on {new Date(state.liveAt!).toLocaleString()}.</span><button className="text-button" onClick={() => setStep(3)}>View live assets <ArrowRight size={14} /></button></div>}

          {step === 0 && <section className="brief-layout">
            <div className="brief-card panel"><div className="panel-heading"><div><div className="eyebrow">STEP 01 · YOUR EVENT</div><h2>Start with the brief</h2><p>Give us the details. We’ll shape a channel plan around your goal.</p></div><div className="panel-icon"><FileText size={19} /></div></div>
              <form onSubmit={submitBrief} className="brief-form">
                <div className="form-row"><label>Event type<select value={brief.eventType} onChange={(event) => setBrief({ ...brief, eventType: event.target.value })}><option>Webinar</option><option>Open house</option><option>Information session</option><option>Campus tour</option><option>Application workshop</option></select></label><label>Program<input required value={brief.program} onChange={(event) => setBrief({ ...brief, program: event.target.value })} placeholder="e.g. Online MBA" /></label></div>
                <label>Event title<input required maxLength={140} value={brief.title} onChange={(event) => setBrief({ ...brief, title: event.target.value })} placeholder="Give your event a name" /></label>
                <div className="form-row"><label>Event date<input type="date" required value={brief.date} onChange={(event) => setBrief({ ...brief, date: event.target.value })} /></label><label>Start time<input required value={brief.time} onChange={(event) => setBrief({ ...brief, time: event.target.value })} placeholder="5:30 PM ET" /></label></div>
                <label>Who do you want to reach?<textarea required rows={2} value={brief.audience} onChange={(event) => setBrief({ ...brief, audience: event.target.value })} placeholder="Describe your ideal attendees" /></label>
                <div className="form-row"><label>Registration goal<div className="input-affix"><Target size={15} /><input type="number" min="1" value={brief.registrationGoal} onChange={(event) => setBrief({ ...brief, registrationGoal: Number(event.target.value) })} /></div></label><label>Paid media budget<div className="input-affix"><span>$</span><input type="number" min="0" step="100" value={brief.paidBudget} onChange={(event) => setBrief({ ...brief, paidBudget: Number(event.target.value) })} /></div></label></div>
                <div className="form-footer"><span><ShieldCheck size={15} /> Fictional data only · example.edu</span><button className="primary-button" disabled={busy}>{busy ? 'Building your plan…' : state.brief ? 'Update brief & plan' : 'Build my channel plan'} <ArrowRight size={16} /></button></div>
              </form>
            </div>
            <aside className="brief-aside"><div className="aside-art"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="art-center"><Megaphone size={27} /></div><span className="art-chip chip-one"><Users size={14} /> Right-fit audience</span><span className="art-chip chip-two"><Target size={14} /> Goal-aligned</span><span className="art-chip chip-three"><Sparkles size={14} /> Ready to grow</span></div><h3>One clear brief.<br /><em>More thoughtful reach.</em></h3><p>Your plan will balance intent, audience fit, and your registration goal—then bring every asset together in one place.</p><div className="aside-note"><LockKeyhole size={15} /><span>Nothing goes live without your approval.</span></div></aside>
          </section>}

          {step === 1 && state.brief && <section className="plan-section"><div className="section-title-row"><div><div className="eyebrow">STEP 02 · RECOMMENDED MIX</div><h2>A channel mix built around your goal</h2><p>Choose the channels that feel right. Budgets stay within your total paid spend.</p></div><button className="secondary-button" onClick={() => setStep(0)}><FileText size={15} /> Edit brief</button></div>
            <div className="brief-summary"><div><CalendarDays size={16} /><span>{state.brief.eventType} · {dateLabel(state.brief.date)} at {state.brief.time}</span></div><div><Target size={16} /><span>Goal: <b>{state.brief.registrationGoal} registrations</b></span></div><div><WalletCards size={16} /><span>Paid budget: <b>{money(state.brief.paidBudget)}</b></span></div></div>
            <div className="plan-grid"><div className="recommendation-list">{localRecs.map((item) => <article key={item.id} className={`recommendation-card ${item.selected ? 'is-selected' : ''}`}><button className={`custom-check ${item.selected ? 'checked' : ''}`} aria-label={`${item.selected ? 'Deselect' : 'Select'} ${item.channel}`} onClick={() => setLocalRecs((items) => items.map((rec) => rec.id === item.id ? { ...rec, selected: !rec.selected } : rec))}>{item.selected && <Check size={13} />}</button><div className={`channel-mark channel-${item.id}`}>{channelIcon(item.id)}</div><div className="recommendation-main"><div className="recommendation-title"><h3>{item.channel}</h3>{item.budget === 0 && <span className="organic-tag">ORGANIC</span>}</div><p>{item.audience}</p><div className="reason"><Sparkles size={13} /><span>{item.reason}</span></div></div><div className="recommendation-metrics"><label>Budget<div className="budget-input"><span>$</span><input aria-label={`${item.channel} budget`} type="number" min="0" step="100" value={item.budget} onChange={(event) => setLocalRecs((items) => items.map((rec) => rec.id === item.id ? { ...rec, budget: Number(event.target.value), estimatedRegistrations: Math.floor(Number(event.target.value) / rec.costPerRegistration) } : rec))} /></div></label><span className="reg-estimate"><b>~{item.estimatedRegistrations}</b> regs <small>· {money(item.costPerRegistration)} / reg</small></span></div></article>)}</div>
              <aside className="plan-summary"><div className="summary-top"><span className="eyebrow">YOUR PROJECTED PLAN</span><div className="summary-ring" style={{ '--progress': `${Math.min(100, Math.round(estimated / state.brief.registrationGoal * 100))}%` } as React.CSSProperties}><div><b>{estimated}</b><small>est. regs</small></div></div><p>of <b>{state.brief.registrationGoal}</b> goal registrations</p><div className="goal-track"><span style={{ width: `${Math.min(100, Math.round(estimated / state.brief.registrationGoal * 100))}%` }} /></div><span className="goal-caption">{Math.max(0, state.brief.registrationGoal - estimated)} more to goal</span></div><div className="summary-divider" /><div className="spend-line"><span>Selected channels</span><b>{selected.length}</b></div><div className="spend-line"><span>Selected spend</span><b>{money(selectedSpend)}</b></div><div className="spend-line"><span>Paid budget</span><span>{money(state.brief.paidBudget)}</span></div><div className="budget-track"><span style={{ width: `${allocatedPct}%` }} /></div><div className={`budget-status ${selectedSpend > state.brief.paidBudget ? 'over-budget' : ''}`}><span />{selectedSpend > state.brief.paidBudget ? 'Over budget — adjust channel spend' : `${money(Math.max(0, state.brief.paidBudget - selectedSpend))} remaining`}</div><button className="primary-button full-button" disabled={busy || selected.length === 0 || selectedSpend > state.brief.paidBudget} onClick={() => void approvePlan()}>{busy ? 'Approving plan…' : 'Approve plan & create drafts'} <ArrowRight size={16} /></button><small className="approval-note"><LockKeyhole size={13} /> You’ll review every asset before launch.</small></aside>
            </div>
          </section>}

          {step === 2 && <section className="creative-section"><div className="section-title-row"><div><div className="eyebrow">STEP 03 · CREATIVE STUDIO</div><h2>Review every word before it goes out.</h2><p>Edit, regenerate, and approve each campaign asset individually.</p></div><div className="approval-counter"><div className="counter-ring"><Check size={16} /></div><span><b>{state.assets.filter((asset) => asset.status === 'approved').length} of {state.assets.length}</b><small>assets approved</small></span></div></div><div className="checks-banner"><ShieldCheck size={18} /><div><b>Built-in checks are on.</b><span>We check character limits, outcome promises, and email consent before approval.</span></div><span className="checks-on">ACTIVE</span></div><div className="asset-grid">{draftAssets.map((asset) => {
              const checks = validateAsset(asset);
              const isDirty = Boolean(dirtyAssets[asset.id]);
              return <article className={`asset-card ${asset.status === 'approved' && !isDirty ? 'asset-approved' : ''}`} key={asset.id}><div className="asset-card-head"><div className="asset-kind-icon">{asset.kind === 'ad' ? <Megaphone size={17} /> : asset.kind === 'form' ? <ClipboardCheck size={17} /> : <Globe2 size={17} />}</div><div className="asset-head-copy"><span className="eyebrow">{asset.kind === 'ad' ? asset.channel.toUpperCase() : asset.channel.toUpperCase()}</span><h3>{asset.title}</h3></div><span className={`status-pill ${asset.status === 'approved' && !isDirty ? 'approved' : 'in-review'}`}>{asset.status === 'approved' && !isDirty ? <><CheckCircle2 size={13} /> Approved</> : <><Clock3 size={13} /> In review</>}</span></div><div className="asset-fields">{Object.entries(asset.content).map(([key, value]) => typeof value === 'boolean' ? <label className="consent-toggle" key={key}><input type="checkbox" checked={Boolean(value)} onChange={(event) => setDirtyAssets((current) => ({ ...current, [asset.id]: { ...(current[asset.id] ?? asset.content), [key]: event.target.checked } }))} /><span className="switch" /><span><b>Email consent included</b><small>Required for registration forms</small></span></label> : <label key={key}><span className="field-label">{fieldLabel(key)}{asset.kind === 'ad' && asset.channel === 'Google Search' && (key === 'headline' || key === 'description') && <small className={(key === 'headline' ? String(value).length > 30 : String(value).length > 90) ? 'char-count over-limit' : 'char-count'}>{String(value).length}/{key === 'headline' ? 30 : 90}</small>}</span>{key === 'body' || key === 'consentLabel' || key === 'fields' || key === 'description' ? <textarea rows={key === 'body' ? 3 : 2} value={String(value)} onChange={(event) => setDirtyAssets((current) => ({ ...current, [asset.id]: { ...current[asset.id] ?? asset.content, [key]: event.target.value } }))} /> : <input value={String(value)} onChange={(event) => setDirtyAssets((current) => ({ ...current, [asset.id]: { ...current[asset.id] ?? asset.content, [key]: event.target.value } }))} />}</label>)}</div>{!checks.valid && <div className="check-issues">{checks.issues.map((issue) => <div key={issue}><CircleAlert size={14} />{issue}</div>)}</div>}<div className="asset-actions"><button className="quiet-button" disabled={busy || state.launched} onClick={() => void run(() => request(`/assets/${asset.id}/regenerate`, 'POST'), 'A fresh draft is ready.') }><RefreshCw size={14} /> Regenerate</button>{isDirty && <button className="secondary-button save-asset" disabled={busy} onClick={() => void updateAssetContent(asset)}>Save edits</button>}<button className={`approve-asset ${asset.status === 'approved' && !isDirty ? 'approved-button' : ''}`} disabled={busy || state.launched || !checks.valid || (asset.status === 'approved' && !isDirty)} onClick={() => void run(() => request(`/assets/${asset.id}/approve`, 'POST'), 'Asset approved.')}>{asset.status === 'approved' && !isDirty ? <><Check size={14} /> Approved</> : <>Approve asset <ArrowRight size={14} /></>}</button></div></article>;
            })}</div><div className="creative-bottom"><span><ShieldCheck size={15} /> Nothing is published until every asset is approved.</span><button className="primary-button" disabled={busy || state.assets.length === 0 || state.assets.some((asset) => asset.status !== 'approved')} onClick={() => setShowLaunch(true)}>Review launch <ArrowRight size={16} /></button></div></section>}

          {step === 3 && <section className="launch-section"><div className="launch-success"><div className="success-check"><Check size={25} /></div><span className="eyebrow">CAMPAIGN LIVE</span><h2>{state.brief?.title}</h2><p>Launched {state.liveAt ? new Date(state.liveAt).toLocaleString() : ''} · {state.assets.length} assets approved and live</p><button className="secondary-button" onClick={downloadHandoff}><Download size={15} /> Download campaign handoff</button></div><div className="live-grid">{state.assets.map((asset) => <article className="live-asset" key={asset.id}><div className="live-asset-icon"><CheckCircle2 size={17} /></div><div><span className="eyebrow">{asset.kind === 'ad' ? asset.channel : asset.kind === 'landing' ? 'LANDING PAGE' : 'REGISTRATION FORM'}</span><h3>{asset.title}</h3><p>{String(asset.content.headline ?? asset.content.body ?? asset.content.fields ?? '')}</p></div><ExternalLink size={16} /></article>)}</div><div className="audit-card"><div className="audit-heading"><div><div className="eyebrow">ACCOUNTABILITY</div><h3>Campaign activity</h3></div><button className="text-button" onClick={() => setActiveView('activity')}>View full log <ArrowRight size={14} /></button></div>{audit.slice(0, 8).map((entry) => <div className="audit-row" key={entry.id}><div className="audit-dot" /><span><b>{entry.user}</b> {entry.action.replaceAll('_', ' ')} <i>· {entry.target}</i></span><time>{new Date(entry.timestamp).toLocaleString()}</time></div>)}</div></section>}

          <footer className="app-footer"><span>EDMO 360 <b>·</b> Connected University</span><span>AI-assisted. Human-approved. <ShieldCheck size={14} /></span></footer>
          </div>
        </>}
      </main>
          {!isLocked && <>
            {!chatOpen && <button className="chat-launcher" onClick={() => setChatOpen(true)}><MessageSquare size={17} /><span><b>Plan with chat</b><small>Describe an event to get started</small></span><Bot size={18} /></button>}
            <ChatPanel role={role} user={user} open={chatOpen} onClose={() => setChatOpen(false)} onSync={sync} currentState={state} />
          </>}
      {showLaunch && <div className="modal-backdrop" role="presentation" onClick={() => setShowLaunch(false)}><div className="launch-modal" role="dialog" aria-modal="true" aria-labelledby="launch-title" onClick={(event) => event.stopPropagation()}><button className="modal-close" onClick={() => setShowLaunch(false)} aria-label="Close"><X size={18} /></button><div className="modal-icon"><Megaphone size={23} /></div><span className="eyebrow">FINAL CHECK</span><h2 id="launch-title">Ready to go live?</h2><p>You’re about to launch <b>{state.assets.length} approved assets</b> for <b>{state.brief?.title}</b>. This is a simulated launch for your review.</p><div className="modal-list">{state.assets.map((asset) => <div key={asset.id}><CheckCircle2 size={15} /><span>{asset.kind === 'ad' ? asset.channel : asset.title}</span><small>Approved</small></div>)}</div><div className="modal-actions"><button className="secondary-button" onClick={() => setShowLaunch(false)}>Not yet</button><button className="primary-button" disabled={busy} onClick={() => { setShowLaunch(false); void run(() => request('/launch', 'POST'), 'Campaign launched successfully.'); }}>Confirm launch <ArrowDownToLine size={16} /></button></div><small className="modal-footnote"><ShieldCheck size={13} /> Every asset passed the required checks.</small></div></div>}
      {toast && <div className="toast"><CheckCircle2 size={17} />{toast}</div>}
    </div>
  );
}

function fieldLabel(key: string) { return ({ headline: 'Headline', description: 'Description', callToAction: 'Call to action', body: 'Page copy', consentLabel: 'Consent wording', fields: 'Form fields' } as Record<string, string>)[key] ?? key.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase()); }
function channelIcon(id: string) {
  const icon = id === 'google' ? <span className="google-g">G</span> : id === 'linkedin' ? <span className="linkedin-in">in</span> : id === 'email' ? <span className="email-icon">✉</span> : id === 'organic' ? <Globe2 size={18} /> : id === 'retargeting' ? <Target size={18} /> : <span className="meta-loop">∞</span>;
  return icon;
}
