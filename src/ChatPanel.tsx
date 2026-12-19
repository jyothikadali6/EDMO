import { useRef, useState } from 'react';
import { ArrowRight, Bot, Check, CheckCircle2, CircleAlert, CornerDownLeft, LockKeyhole, MessageSquareText, Sparkles, X } from 'lucide-react';
import type { AuditEntry, Brief, CampaignAsset, CampaignState, Role } from '../server/types';
import { apiUrl } from './api';
import './chat.css';

type Reply = { state: CampaignState; audit: AuditEntry[]; error?: string };
type ChatLine = { id: number; role: 'assistant' | 'user'; text: string; kind?: 'brief' | 'plan' | 'asset' | 'launch'; assetId?: string; done?: boolean };

interface Props {
  role: Role;
  user: string;
  open: boolean;
  onClose: () => void;
  onSync: (reply: Reply) => void;
  currentState: CampaignState;
}

const sample = 'Plan a webinar for the Online MBA on Jan 14 with $4,000';

export default function ChatPanel({ role, user, open, onClose, onSync, currentState }: Props) {
  const [lines, setLines] = useState<ChatLine[]>([
    { id: 1, role: 'assistant', text: 'Tell me what you’re planning. I’ll turn it into a brief, then ask you to confirm each approval and the launch.' },
  ]);
  const [text, setText] = useState('');
  const [pendingBrief, setPendingBrief] = useState<Brief | null>(null);
  const [launchPending, setLaunchPending] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const nextId = useRef(2);

  const request = async (url: string, method = 'GET', body?: unknown) => {
    const response = await fetch(apiUrl(url), {
      method,
      headers: { 'Content-Type': 'application/json', 'x-user-role': role, 'x-user-name': user },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await response.json() as Reply & { brief?: Brief };
    if (!response.ok) throw new Error(data.error || 'Could not complete that step.');
    return data;
  };

  const say = (roleName: ChatLine['role'], message: string, extra: Partial<ChatLine> = {}) => {
    setLines((items) => [...items, { id: nextId.current++, role: roleName, text: message, ...extra }]);
  };

  const submit = async (value = text) => {
    const message = value.trim();
    if (!message || working) return;
    setText(''); setError(''); setWorking(true);
    say('user', message);
    try {
      const response = await request('/chat/parse', 'POST', { message });
      if (!response.brief) throw new Error('I could not create a brief from that message.');
      setPendingBrief(response.brief);
      say('assistant', 'Here’s what I understood. Check the details, then confirm to save the brief and build its channel plan.', { kind: 'brief' });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'I could not understand that brief.');
      say('assistant', 'I couldn’t parse that yet. Try an event type, program, date, and budget—for example, “Plan a webinar for the Online MBA on Jan 14 with $4,000.”');
    } finally { setWorking(false); }
  };

  const confirmBrief = async () => {
    if (!pendingBrief || working) return;
    setWorking(true); setError('');
    try {
      const reply = await request('/brief', 'POST', pendingBrief);
      onSync(reply);
      setPendingBrief(null);
      say('assistant', `Brief saved. I’ve prepared ${reply.state.recommendations.filter((item) => item.selected).length} suggested channels with a projected ${reply.state.recommendations.filter((item) => item.selected).reduce((sum, item) => sum + item.estimatedRegistrations, 0)} registrations. Confirm the recommended plan when you’re ready.`);
      say('assistant', 'Approve the recommended channel plan?', { kind: 'plan' });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Brief could not be saved.'); }
    finally { setWorking(false); }
  };

  const confirmPlan = async () => {
    if (working) return;
    setWorking(true); setError('');
    try {
      const snapshot = await request('/state');
      if (!snapshot.state.brief) throw new Error('Create and confirm a brief first.');
      const changes = snapshot.state.recommendations.map(({ id, selected, budget }) => ({ id, selected, budget }));
      await request('/recommendations', 'PUT', changes);
      const reply = await request('/approve-plan', 'POST');
      onSync(reply);
      setLines((items) => items.map((item) => item.kind === 'plan' ? { ...item, done: true } : item));
      say('assistant', `Plan approved. Your ${reply.state.assets.length} assets are ready. Each approval below requires its own confirmation.`);
      reply.state.assets.forEach((asset) => say('assistant', `Confirm approval for ${asset.kind === 'ad' ? asset.channel : asset.title}?`, { kind: 'asset', assetId: asset.id }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Plan approval failed.'); }
    finally { setWorking(false); }
  };

  const confirmAsset = async (assetId: string) => {
    if (working) return;
    setWorking(true); setError('');
    try {
      const reply = await request(`/assets/${assetId}/approve`, 'POST');
      onSync(reply);
      setLines((items) => items.map((item) => item.assetId === assetId ? { ...item, done: true } : item));
      const pending = reply.state.assets.filter((asset) => asset.status !== 'approved');
      say('assistant', pending.length ? `${reply.state.assets.find((asset) => asset.id === assetId)?.title} approved. ${pending.length} asset${pending.length === 1 ? '' : 's'} left to approve.` : 'Every asset is approved. Review the launch summary, then confirm launch when you’re ready.');
      if (!pending.length) say('assistant', `Launch ${reply.state.brief?.title ?? 'this campaign'} now? This is a simulated launch.`, { kind: 'launch' });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Asset approval failed.'); }
    finally { setWorking(false); }
  };

  const requestLaunch = () => {
    setLaunchPending(true);
    setLines((items) => items.map((item) => item.kind === 'launch' ? { ...item, done: true } : item));
    say('assistant', `Final confirmation: launch ${currentState.assets.length} approved assets for “${currentState.brief?.title}”?`, { kind: 'launch' });
  };

  const confirmLaunch = async () => {
    if (working) return;
    setWorking(true); setError('');
    try {
      const reply = await request('/launch', 'POST');
      onSync(reply);
      setLines((items) => items.map((item) => item.kind === 'launch' ? { ...item, done: true } : item));
      setLaunchPending(false);
      say('assistant', `Campaign launched. ${reply.state.assets.length} approved assets are now listed in the live campaign view.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Launch failed.'); }
    finally { setWorking(false); }
  };

  const actionFor = (line: ChatLine) => {
    if (line.done) return <span className="chat-done"><CheckCircle2 size={13} /> Confirmed</span>;
    if (line.kind === 'brief') return <div className="chat-brief-preview"><div><span>EVENT</span><b>{pendingBrief?.eventType}</b></div><div><span>PROGRAM</span><b>{pendingBrief?.program}</b></div><div><span>DATE & TIME</span><b>{pendingBrief ? `${pendingBrief.date} · ${pendingBrief.time}` : ''}</b></div><div><span>BUDGET · GOAL</span><b>{pendingBrief ? `$${pendingBrief.paidBudget.toLocaleString()} · ${pendingBrief.registrationGoal} regs` : ''}</b></div><button disabled={working || !pendingBrief} onClick={() => void confirmBrief()}>Confirm brief & create plan <ArrowRight size={14} /></button></div>;
    if (line.kind === 'plan') return <button className="chat-confirm" disabled={working || !currentState.brief || currentState.planApproved} onClick={() => void confirmPlan()}><Check size={14} /> Confirm plan approval</button>;
    if (line.kind === 'asset') {
      const asset = currentState.assets.find((item: CampaignAsset) => item.id === line.assetId);
      if (!asset) return null;
      return <button className="chat-confirm" disabled={working || asset.status === 'approved' || currentState.launched} onClick={() => line.assetId && void confirmAsset(line.assetId)}><Check size={14} /> Confirm approval · {asset.kind === 'ad' ? asset.channel : asset.title}</button>;
    }
    if (line.kind === 'launch') return <button className="chat-confirm chat-launch-confirm" disabled={working || !currentState.assets.length || currentState.assets.some((asset) => asset.status !== 'approved') || currentState.launched} onClick={requestLaunch}><LockKeyhole size={14} /> Review & confirm launch</button>;
    return null;
  };

  if (!open) return null;
  return <section className="chat-panel" aria-label="Campaign planning assistant"><header className="chat-header"><div className="chat-bot-icon"><Bot size={19} /></div><div><b>Campaign copilot</b><small><span /> Ready when you are</small></div><button onClick={onClose} aria-label="Close chat"><X size={17} /></button></header><div className="chat-context"><Sparkles size={14} /><span>Connected University · Safe, human-approved planning</span></div><div className="chat-messages">{lines.map((line) => <div key={line.id} className={`chat-message ${line.role === 'user' ? 'chat-user' : 'chat-assistant'}`}><div className="chat-bubble">{line.text}{line.kind === 'launch' && !line.done && launchPending ? <div className="chat-final-confirm"><div><b>All assets approved</b><span>Simulation only · no external platforms are contacted</span></div><button disabled={working} onClick={() => void confirmLaunch()}>Confirm launch <ArrowRight size={13} /></button><button className="chat-cancel" disabled={working} onClick={() => setLaunchPending(false)}>Not yet</button></div> : actionFor(line)}</div></div>)}{working && <div className="chat-typing"><span /><span /><span /></div>}</div>{error && <div className="chat-error"><CircleAlert size={14} />{error}</div>}<div className="chat-suggestions"><button onClick={() => void submit(sample)} disabled={working}><Sparkles size={12} /> Try an example</button></div><form className="chat-compose" onSubmit={(event) => { event.preventDefault(); void submit(); }}><textarea value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void submit(); } }} placeholder="Describe your event…" rows={2} maxLength={1000} /><button disabled={working || !text.trim()} aria-label="Send message"><CornerDownLeft size={16} /></button><small><MessageSquareText size={11} /> Enter to send · Shift + Enter for a new line</small></form></section>;
}
