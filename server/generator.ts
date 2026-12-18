import type { Brief, CampaignAsset, Recommendation } from './types';

export interface TextGenerator {
  generate(brief: Brief, recommendations: Recommendation[]): Promise<CampaignAsset[]>;
}

const channelDefaults = [
  { id: 'meta', channel: 'Meta', audience: 'Prospective students exploring flexible degrees', reason: 'Strong reach and visual storytelling for event discovery.', cpr: 42, share: 0.3 },
  { id: 'linkedin', channel: 'LinkedIn', audience: 'Working professionals and career switchers', reason: 'Precise professional targeting aligns with graduate intent.', cpr: 68, share: 0.22 },
  { id: 'google', channel: 'Google Search', audience: 'High-intent searches for online programs', reason: 'Captures students actively comparing program options.', cpr: 54, share: 0.22 },
  { id: 'retargeting', channel: 'Retargeting', audience: 'Returning visitors who viewed program pages', reason: 'Brings warm visitors back with a relevant event reminder.', cpr: 31, share: 0.12 },
  { id: 'organic', channel: 'Organic social', audience: 'Connected University followers and alumni', reason: 'Builds community reach with no paid media spend.', cpr: 18, share: 0 },
  { id: 'email', channel: 'Email', audience: 'Consented prospects in the university CRM', reason: 'A direct, timely invitation for opted-in prospective students.', cpr: 12, share: 0 },
];

export function createRecommendations(brief: Brief): Recommendation[] {
  let allocated = 0;
  return channelDefaults.map((item, index) => {
    const budget = index === 3 ? Math.max(0, brief.paidBudget - allocated) : Math.round(brief.paidBudget * item.share);
    if (item.share > 0) allocated += budget;
    return {
      id: item.id,
      channel: item.channel,
      audience: item.audience,
      reason: item.reason,
      budget,
      costPerRegistration: item.cpr,
      estimatedRegistrations: Math.floor(budget / item.cpr),
      selected: index < 4,
    };
  });
}

export class TemplateGenerator implements TextGenerator {
  async generate(brief: Brief, recommendations: Recommendation[]): Promise<CampaignAsset[]> {
    const assets: CampaignAsset[] = recommendations.filter((option) => option.selected).map((option) => {
      const safeHeadline = brief.title.length > 30 ? `${brief.eventType} at Connected U` : brief.title;
      const headline = option.channel === 'Google Search' ? safeHeadline.slice(0, 30) : brief.title;
      const description = `Explore ${brief.program} at Connected University. Join our ${brief.eventType.toLowerCase()} on ${brief.date} and get your questions answered.`.slice(0, 90);
      return {
        id: `ad-${option.id}`,
        kind: 'ad' as const,
        channel: option.channel,
        title: `${option.channel} ad copy`,
        content: { headline, description, callToAction: 'Save your spot' },
        status: 'draft' as const,
      };
    });

    assets.push({
      id: 'landing-page', kind: 'landing', channel: 'Web', title: 'Event landing page', status: 'draft',
      content: {
        headline: brief.title,
        body: `Discover how ${brief.program} at Connected University can fit your goals. Meet our team, explore the curriculum, and bring your questions to our upcoming ${brief.eventType.toLowerCase()} on ${brief.date} at ${brief.time}.`,
        callToAction: 'Register for the event',
      },
    });
    assets.push({
      id: 'registration-form', kind: 'form', channel: 'Web', title: 'Registration form', status: 'draft',
      content: {
        headline: `Register: ${brief.title}`,
        fields: 'First name, Last name, Email address',
        emailConsent: true,
        consentLabel: 'I agree to receive event updates by email. I can unsubscribe at any time.',
      },
    });
    return assets;
  }
}

export class LlmGenerator implements TextGenerator {
  constructor(private readonly apiKey: string, private readonly model = 'gpt-4o-mini') {}

  async generate(brief: Brief, recommendations: Recommendation[]): Promise<CampaignAsset[]> {
    const prompt = `Create safe, factual campaign assets as a JSON array only. Do not promise admission, jobs, salaries, or outcomes. Google Search headline <=30 characters and description <=90. Each selected channel gets an ad object with id,kind,channel,title,content(headline,description,callToAction),status='draft'. Add landing-page and registration-form objects; registration form must have emailConsent=true. Brief: ${JSON.stringify(brief)}. Selected channels: ${JSON.stringify(recommendations.filter((item) => item.selected).map((item) => item.channel))}`;
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: this.model, temperature: 0.4, messages: [{ role: 'user', content: prompt }] }),
    });
    if (!response.ok) throw new Error(`Text provider failed (${response.status}).`);
    const result = await response.json() as { choices?: { message?: { content?: string } }[] };
    const parsed: unknown = JSON.parse(result.choices?.[0]?.message?.content ?? '[]');
    if (!Array.isArray(parsed)) throw new Error('Text provider returned an invalid asset list.');
    return parsed as CampaignAsset[];
  }
}

export function configuredGenerator(): TextGenerator {
  if (process.env.TEXT_GENERATOR === 'llm' && process.env.OPENAI_API_KEY) {
    return new LlmGenerator(process.env.OPENAI_API_KEY, process.env.OPENAI_MODEL);
  }
  return new TemplateGenerator();
}
