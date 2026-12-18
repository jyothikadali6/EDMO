export type Role = 'marketing' | 'admissions';

export interface Brief {
  eventType: string;
  program: string;
  title: string;
  date: string;
  time: string;
  audience: string;
  registrationGoal: number;
  paidBudget: number;
}

export interface Recommendation {
  id: string;
  channel: string;
  audience: string;
  reason: string;
  budget: number;
  costPerRegistration: number;
  estimatedRegistrations: number;
  selected: boolean;
}

export interface CampaignAsset {
  id: string;
  kind: 'ad' | 'landing' | 'form';
  channel: string;
  title: string;
  content: Record<string, string | boolean>;
  status: 'draft' | 'approved';
}

export interface CampaignState {
  brief: Brief | null;
  recommendations: Recommendation[];
  planApproved: boolean;
  assets: CampaignAsset[];
  launched: boolean;
  liveAt: string | null;
}

export interface AuditEntry {
  id: number;
  user: string;
  role: Role;
  action: string;
  target: string;
  timestamp: string;
}
