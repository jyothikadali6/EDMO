import type { CampaignAsset } from './types';

const promisePatterns = [
  /\b(?:guarantee(?:d|s)?|promise(?:d|s)?|assure[sd]?|ensure[sd]?)\b.{0,60}\b(admission|acceptance|enrollment|job|career|salary|outcome|promotion|success|employment|placement)\b/i,
  /\b(admission|acceptance|enrollment|job|career|salary|outcome|promotion|success|employment|placement)\b.{0,60}\b(?:guarantee(?:d|s)?|promise(?:d|s)?|assure[sd]?|ensure[sd]?)\b/i,
  /\byou(?:'ll| will) be (?:admitted|accepted|enrolled|hired)\b/i,
  /\bguaranteed (?:to )?(?:get|land|secure|earn|become)\b/i,
  /\b(?:you(?:'ll| will)|graduates? will|students? will)\b.{0,60}\b(?:get hired|land (?:a|your) job|earn \$|make \$|secure (?:a|your) job|become a|work as)\b/i,
  /\b(?:will|can) earn \$[\d,]+\b/i,
  /\b(?:100\s*%|all|every)\s+(?:of\s+)?(?:our\s+)?(?:graduates?|students?)\s+(?:will\s+)?(?:get|land|secure|find)\s+(?:a\s+)?(?:job|career|employment)\b/i,
  /\b(?:100\s*%|guaranteed|assured)\s+(?:job|career|employment)\s+placement\b/i,
  /\b(?:earn|salary|income)\s+(?:up to\s+)?\$\s?[\d,]+\b/i,
];

export interface CheckResult {
  valid: boolean;
  issues: string[];
}

export function validateAsset(asset: CampaignAsset): CheckResult {
  const issues: string[] = [];
  const textValues = Object.entries(asset.content)
    .filter(([, value]) => typeof value === 'string')
    .map(([key, value]) => ({ key, value: value as string }));

  for (const { key, value } of textValues) {
    if (promisePatterns.some((pattern) => pattern.test(value))) {
      issues.push(`“${key}” promises admission or an outcome. Use factual, non-guaranteed language.`);
    }
  }

  if (asset.kind === 'ad' && asset.channel === 'Google Search') {
    const headline = String(asset.content.headline ?? '');
    const description = String(asset.content.description ?? '');
    if (headline.length > 30) issues.push(`Google Search headline is ${headline.length}/30 characters.`);
    if (description.length > 90) issues.push(`Google Search description is ${description.length}/90 characters.`);
  }

  if (asset.kind === 'form' && asset.content.emailConsent !== true) {
    issues.push('The registration form must include an email-consent field.');
  }

  return { valid: issues.length === 0, issues };
}
