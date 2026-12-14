// src/lib/program/requests.ts
//
// Help requests from program participants: a helper / worker, funding /
// investment help, or anything else (other help or a suggestion for us).
// Shared by the client form, the APIs and the admin tab.

export type RequestType = 'helper' | 'funding' | 'other';
export const REQUEST_TYPES: RequestType[] = ['helper', 'funding', 'other'];
/** The /business-support tab where each request type lives (for links in emails). */
export const REQUEST_TAB: Record<RequestType, string> = { helper: 'helpers', funding: 'investment', other: 'ask' };
export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';

export const REQUEST_TYPE_LABEL: Record<RequestType, string> = {
  helper: 'Helper / worker',
  funding: 'Funding / investment',
  other: 'Other help / suggestion',
};

export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
  pending: 'Pending review',
  approved: 'Approved',
  rejected: 'Not approved',
  withdrawn: 'Withdrawn',
};

/* ─── Helper / worker ─────────────────────────────────────────── */
export const HELPER_KINDS = [
  { value: 'helper', label: 'Helper', hint: 'Short-term or one-off help with a task or project' },
  { value: 'worker', label: 'Worker', hint: 'Someone to join your team on an ongoing basis' },
] as const;
export const COMMITMENTS = ['One-off task', 'Part-time', 'Full-time', 'Freelance / per project', 'Internship'] as const;
export const WORK_MODES = ['Remote', 'On-site', 'Hybrid'] as const;
export const UNPAID = 'Volunteer / unpaid';
export const WAGE_PERIODS = ['per hour', 'per day', 'per week', 'per month', 'per project', UNPAID] as const;
export const CURRENCIES = ['IDR', 'USD', 'SGD', 'MYR', 'EUR', 'AUD'] as const;

export interface HelperDetails {
  kind?: 'helper' | 'worker';
  role_title?: string;
  help_needed?: string;
  skills?: string;
  commitment?: string;
  work_mode?: string;
  location?: string;
  headcount?: string;
  wage_min?: string;
  wage_max?: string;
  wage_currency?: string;
  wage_period?: string;
  start_date?: string;
  notes?: string;
}

/* ─── Funding / investment ────────────────────────────────────── */
export const FUNDING_TYPES = [
  'Equity investment',
  'Loan / debt',
  'Grant',
  'Revenue-based financing',
  'Not sure yet — need advice',
] as const;

export interface FundingDetails {
  funding_type?: string;
  amount?: string;
  currency?: string;
  use_of_funds?: string;
  traction?: string;
  equity_offered?: string;
  raised_before?: string;
  pitch_deck_url?: string;
  timeline?: string;
  notes?: string;
}

/* ─── Anything else: other help, or a suggestion for the program ─ */
export const OTHER_KINDS = [
  { value: 'help', label: 'I need help with something', hint: 'Any problem in your business. If we can’t do it ourselves, we’ll find someone who can.' },
  { value: 'suggestion', label: 'I have a suggestion', hint: 'Support you wish we offered, something to improve, an idea for the program.' },
] as const;
export const OTHER_TOPICS = [
  'Marketing & social media',
  'Sales & finding customers',
  'Website or online store',
  'Branding & design',
  'Hiring & managing people',
  'SOPs & operations',
  'Finance, tax & bookkeeping',
  'Legal, permits & licences',
  'AI & digital tools',
  'Suppliers & partners',
  '1:1 mentoring / consultation',
  'Something else',
] as const;
export const URGENCIES = ['Whenever you can', 'Within a week', 'Within a few days', 'Urgent'] as const;
export const CONTACT_METHODS = ['Email', 'WhatsApp', 'Discord', 'Video call'] as const;

export interface OtherDetails {
  kind?: 'help' | 'suggestion';
  topic?: string;
  subject?: string;
  message?: string;
  tried?: string;
  urgency?: string;
  contact_method?: string;
  notes?: string;
}

export type RequestDetails = HelperDetails | FundingDetails | OtherDetails;

/** Readable label/value pairs, for the admin view and emails. */
export function describeRequest(type: RequestType, d: Record<string, string | undefined>): { label: string; value: string }[] {
  const rows: [string, string | undefined][] =
    type === 'other'
      ? [
          ['Kind', d.kind === 'suggestion' ? 'Suggestion' : 'Help request'],
          ['Topic', d.topic],
          ['Subject', d.subject],
          [d.kind === 'suggestion' ? 'Suggestion' : 'What they need', d.message],
          ['Already tried', d.tried],
          ['Urgency', d.urgency],
          ['Preferred contact', d.contact_method],
          ['Other notes', d.notes],
        ]
      : type === 'helper'
      ? [
          ['Looking for', d.kind === 'worker' ? 'Worker' : 'Helper'],
          ['Role', d.role_title],
          ['What they need help with', d.help_needed],
          ['Skills needed', d.skills],
          ['Commitment', d.commitment],
          ['Work mode', d.work_mode],
          ['Location', d.location],
          ['How many people', d.headcount],
          ['Wage offered', formatWage(d)],
          ['Start date', d.start_date],
          ['Other notes', d.notes],
        ]
      : [
          ['Funding type', d.funding_type],
          ['Amount', d.amount ? `${d.currency || ''} ${d.amount}`.trim() : undefined],
          ['Use of funds', d.use_of_funds],
          ['Traction', d.traction],
          ['Equity offered', d.equity_offered],
          ['Raised before', d.raised_before],
          ['Pitch deck', d.pitch_deck_url],
          ['Timeline', d.timeline],
          ['Other notes', d.notes],
        ];
  return rows.filter(([, v]) => v && v.trim()).map(([label, value]) => ({ label, value: value as string }));
}

export function formatWage(d: Record<string, string | undefined>) {
  if (d.wage_period === UNPAID) return UNPAID;
  if (!d.wage_min && !d.wage_max) return undefined;
  const range = d.wage_min && d.wage_max && d.wage_min !== d.wage_max ? `${d.wage_min} – ${d.wage_max}` : d.wage_min || d.wage_max;
  return [d.wage_currency, range, d.wage_period].filter(Boolean).join(' ');
}

export function requestTitle(type: RequestType, d: Record<string, string | undefined>) {
  if (type === 'other') return `${d.kind === 'suggestion' ? 'Suggestion' : 'Help'}: ${d.subject || d.topic || 'untitled'}`;
  if (type === 'helper') return `${d.kind === 'worker' ? 'Worker' : 'Helper'}: ${d.role_title || 'untitled'}`;
  return `Funding: ${d.funding_type || 'request'}${d.amount ? ` · ${d.currency || ''} ${d.amount}`.replace(/\s+/g, ' ') : ''}`;
}

export type Decision = 'approved' | 'rejected';
export type DecisionMessages = Record<RequestType, Record<Decision, string>>;

/** Built-in default messages. Admins can override them in Admin → Help requests → Default messages. */
export const DEFAULT_DECISION_MESSAGE: DecisionMessages = {
  helper: {
    approved:
      'Good news: we have approved your request for help. Our team will start looking for suitable candidates from the InstructJet community and our network, and we will contact you within the next few days with next steps. Please keep an eye on your email and Discord.',
    rejected:
      'Thank you for your request. Unfortunately we are not able to support this request right now. This is often because the role or wage is outside what our network can currently provide. You are welcome to adjust the details and submit a new request at any time.',
  },
  funding: {
    approved:
      'Good news: we have approved your funding request. Our team will review your business in more detail and introduce you to relevant investors, lenders or grant programs. We will contact you within the next few days to schedule a call, so please have your latest numbers and pitch deck ready.',
    rejected:
      'Thank you for your funding request. After reviewing it, we are not able to move forward with investor introductions at this stage. Keep building traction and using the program resources, and feel free to submit a new request when your business has progressed.',
  },
  other: {
    approved:
      'Thank you for telling us. We are on it: our team will work on this for you and get back to you within the next few days with what we found or what happens next. If anything changes in the meantime, just reply to this email.',
    rejected:
      'Thank you for telling us. We are not able to take this on in the way you described right now, but we read every message and it shapes what we build next. Please keep sending us anything you need: a different angle on the same problem is very welcome.',
  },
};

/** Built-in defaults with the admin's saved overrides (blank overrides are ignored). */
export function mergeDecisionMessages(saved: unknown): DecisionMessages {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, Record<string, unknown> | undefined>;
  const pick = (t: RequestType, d: Decision) => {
    const v = s[t]?.[d];
    return typeof v === 'string' && v.trim() ? v : DEFAULT_DECISION_MESSAGE[t][d];
  };
  return {
    helper: { approved: pick('helper', 'approved'), rejected: pick('helper', 'rejected') },
    funding: { approved: pick('funding', 'approved'), rejected: pick('funding', 'rejected') },
    other: { approved: pick('other', 'approved'), rejected: pick('other', 'rejected') },
  };
}
