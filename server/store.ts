import Database from 'better-sqlite3';
import type { AuditEntry, CampaignState, Role } from './types';

export const emptyState = (): CampaignState => ({
  brief: null, recommendations: [], planApproved: false, assets: [], launched: false, liveAt: null,
});

export class CampaignStore {
  private readonly db: Database.Database;

  constructor(path: string) {
    this.db = new Database(path);
    this.db.pragma('journal_mode = WAL');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS campaign_state (id INTEGER PRIMARY KEY CHECK (id = 1), payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT NOT NULL, role TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, timestamp TEXT NOT NULL);
    `);
    if (!this.db.prepare('SELECT id FROM campaign_state WHERE id = 1').get()) {
      this.db.prepare('INSERT INTO campaign_state (id, payload) VALUES (1, ?)').run(JSON.stringify(emptyState()));
    }
  }

  getState(): CampaignState {
    const row = this.db.prepare('SELECT payload FROM campaign_state WHERE id = 1').get() as { payload: string };
    return JSON.parse(row.payload) as CampaignState;
  }

  saveState(state: CampaignState): void {
    this.db.prepare('UPDATE campaign_state SET payload = ? WHERE id = 1').run(JSON.stringify(state));
  }

  addAudit(user: string, role: Role, action: string, target: string): void {
    this.db.prepare('INSERT INTO audit_log (user, role, action, target, timestamp) VALUES (?, ?, ?, ?, ?)')
      .run(user, role, action, target, new Date().toISOString());
  }

  getAudit(): AuditEntry[] {
    return this.db.prepare('SELECT id, user, role, action, target, timestamp FROM audit_log ORDER BY id DESC LIMIT 100').all() as AuditEntry[];
  }

  close(): void { this.db.close(); }
}
