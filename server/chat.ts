import type { Brief } from './types';

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8,
  sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};

export function parseBriefMessage(message: string, now = new Date()): Brief {
  const text = message.trim();
  if (text.length < 8 || text.length > 1000) throw new Error('Describe the event in a little more detail (8–1,000 characters).');

  const eventMatch = text.match(/\b(webinar|open house|information session|info session|campus tour|application workshop)\b/i);
  const eventType = eventMatch?.[1]?.replace(/\b\w/g, (letter) => letter.toUpperCase()) ?? 'Webinar';
  const programMatch = text.match(/\b(?:for|about)\s+(?:the\s+)?(.+?)(?=\s+(?:on|with|for|to)\b|\s*[,.;]|$)/i);
  const program = programMatch?.[1]?.trim() || 'Online MBA';

  const dateMatch = text.match(/\b(?:on\s+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:,?\s+(20\d{2}))?\b/i);
  let date: string;
  if (dateMatch) {
    const month = MONTHS[dateMatch[1].toLowerCase()];
    const day = Number(dateMatch[2]);
    if (day < 1 || day > 31) throw new Error('That event date does not look valid.');
    const year = dateMatch[3] ? Number(dateMatch[3]) : (month < now.getMonth() || (month === now.getMonth() && day < now.getDate()) ? now.getFullYear() + 1 : now.getFullYear());
    const candidate = new Date(year, month, day);
    if (candidate.getMonth() !== month || candidate.getDate() !== day) throw new Error('That event date does not look valid.');
    date = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  } else {
    const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 14);
    date = `${candidate.getFullYear()}-${String(candidate.getMonth() + 1).padStart(2, '0')}-${String(candidate.getDate()).padStart(2, '0')}`;
  }

  const budgetMatch = text.match(/\$\s*([\d,]+(?:\.\d{1,2})?)/);
  const paidBudget = budgetMatch ? Number(budgetMatch[1].replaceAll(',', '')) : 4000;
  if (!Number.isFinite(paidBudget) || paidBudget < 0 || paidBudget > 1_000_000) throw new Error('Keep the paid budget between $0 and $1,000,000.');

  const goalMatch = text.match(/\b([\d,]+)\s*(?:registrations?|attendees|signups?)\b/i);
  const registrationGoal = goalMatch ? Number(goalMatch[1].replaceAll(',', '')) : 150;
  if (!Number.isInteger(registrationGoal) || registrationGoal < 1 || registrationGoal > 100_000) throw new Error('Keep the registration goal between 1 and 100,000.');

  const timeMatch = text.match(/\b(?:at\s+)?(\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)(?:\s*(?:ET|CT|MT|PT))?)\b/i);
  const time = timeMatch?.[1]?.replace(/\s+/g, ' ').toUpperCase() ?? '5:30 PM ET';
  const explicitTitle = text.match(/\btitle\s*[:=]\s*["“]?(.+?)["”]?(?=\s+(?:on|with)\b|$)/i)?.[1]?.trim();
  const title = explicitTitle || `${program} ${eventType}`;
  const audienceMatch = text.match(/\baudience\s*[:=]\s*(.+?)(?=\s+(?:with\s+\$|title\s*[:=])|$)/i);
  const audience = audienceMatch?.[1]?.trim() || `Prospective students exploring ${program}`;

  return { eventType, program, title, date, time, audience, registrationGoal, paidBudget };
}
