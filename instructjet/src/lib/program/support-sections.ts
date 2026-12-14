// src/lib/program/support-sections.ts
//
// Sections of /business-support (the member area of the Business Support
// Program). Shared by the page and the app sidebar, which lists them as links
// to /business-support?tab=<id>. Client-safe.

export const SUPPORT_SECTIONS = [
  { id: 'start', label: 'Start here' },
  { id: 'profile', label: 'Business profile' },
  { id: 'helpers', label: 'Find helpers' },
  { id: 'investment', label: 'Get investment' },
  { id: 'ask', label: 'Ask us anything' },
  { id: 'emails', label: 'Emails & community' },
  { id: 'capstone', label: 'Capstone' },
] as const;

export type SupportSection = (typeof SUPPORT_SECTIONS)[number]['id'];

export const SUPPORT_PATH = '/business-support';

// Tab ids used in links sent before the page was reorganised
const ALIASES: Record<string, SupportSection> = { requests: 'helpers', community: 'emails', funding: 'investment', other: 'ask' };

export function resolveSection(v: string | null | undefined): SupportSection {
  if (!v) return 'start';
  if (ALIASES[v]) return ALIASES[v];
  return SUPPORT_SECTIONS.some((s) => s.id === v) ? (v as SupportSection) : 'start';
}

export const sectionHref = (id: SupportSection) => (id === 'start' ? SUPPORT_PATH : `${SUPPORT_PATH}?tab=${id}`);
