// src/lib/program/scrape.ts
//
// Weekly catalog refresh for the Business Support Program.
//
//   1. Search   Tavily (LangSearch as fallback). Queries are pointed at sites
//               that host real, single opportunities (Eventbrite, Luma, Meetup,
//               F6S, HubSpot Academy, Google Skillshop, ...) instead of blogs.
//   2. Verify   Every candidate page is fetched: dead links (404/410, redirect
//               to the homepage) are dropped, schema.org Event/Course data is
//               read (real start date, status, location, price), and the
//               register / apply / join links on the page are collected.
//               Listing pages are expanded into the events they list.
//               Telegram / Discord invites are checked against the platform.
//   3. Curate   DeepSeek sees the verified facts (not just a snippet), picks the
//               registration link from the links that exist on the page and
//               scores quality 1-5. Without DeepSeek a strict heuristic keeps
//               only items with structured data or a verified invite.
//   4. Validate Code re-checks the LLM: the link must be one we saw, events need
//               a future date (structured data wins over the LLM), cancelled /
//               ended / past-deadline items are dropped, quality < 3 dropped.
//   5. Store    Upsert by registration URL. Search results we already hold
//               as fresh (and checked this week) skip steps 2-4 and only count
//               as "seen again". Items in needs_check / expired come back to
//               fresh when found again with a date that is still valid.
//   6. Status   fresh → expired when the event/deadline passes or the link is
//               confirmed dead; fresh → needs_check when nothing confirmed it
//               within its type's freshness window (FreshDays). Being found
//               by search or passing a live re-check confirms an item.
//               Low-quality / off-topic candidates are never stored at all.
import { jsonrepair } from 'jsonrepair';
import { supabaseAdmin } from '@/lib/supabase-admin';
import {
  BUSINESS_CATEGORIES,
  CATEGORY_VALUES,
  freshDaysFor,
  mergeFreshDays,
  statusFields,
  type CatalogType,
  type ProgramProfile,
} from './config';
import { getProgramSettings, mapLimit } from './server';

// ─── Tunables ──────────────────────────────────────────────────────────────
const SEARCH_TIMEOUT_MS = 20_000;
const PAGE_TIMEOUT_MS = 8_000;
const RESULTS_PER_QUERY = 10;
const MAX_QUERIES_PER_TYPE = 16;
const MAX_PAGES_PER_TYPE = 24; // pages fetched for verification per type (per part)
const MAX_INVITES_PER_TYPE = 20;
const LISTING_EXPAND_MAX = 5; // events taken from one listing page
const LLM_BATCH = 8;
const MIN_QUALITY = 3;
const RECHECK_AFTER_DAYS = 6;
const RECHECK_MAX = 15;
const RECHECK_IF_ELAPSED_UNDER_MS = 35_000; // the Apps Script gives up after ~60 s

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// Sites where one URL = one concrete event/program with a way to register
const EVENT_SITES = ['eventbrite.com', 'eventbrite.co.uk', 'eventbrite.com.au', 'eventbrite.sg', 'lu.ma', 'luma.com', 'meetup.com', 'allevents.in', 'humanitix.com', 'tickettailor.com', 'airmeet.com'];
const INVESTOR_SITES = ['f6s.com', 'gust.com', ...EVENT_SITES];
// Course sites where the course AND its certificate are free (Coursera / edX
// are included, the LLM rejects courses whose certificate is paid)
const COURSE_SITES = [
  'academy.hubspot.com', 'skillshop.withgoogle.com', 'grow.google', 'learn.microsoft.com',
  'open.edu', 'saylor.org', 'simplilearn.com', 'mygreatlearning.com', 'semrush.com', 'netacad.com',
  'cognitiveclass.ai', 'coursera.org', 'edx.org',
  'skillsbuild.org', 'skillbuilder.aws', 'cloudskillsboost.google', 'trailhead.salesforce.com',
  'kaggle.com', 'freecodecamp.org',
];

const EVENT_PAGE_RE =
  /(eventbrite\.[a-z.]+\/e\/|meetup\.com\/[^/]+\/events\/\d+|(?:lu\.ma|luma\.com)\/(?!discover|signin|create|home|calendar|explore)[\w-]+\/?$|allevents\.in\/[^/]+\/[^/]+\/\d+|humanitix\.com\/[\w-]+|tickettailor\.com\/events\/|f6s\.com\/[^/]+\/apply)/i;
const LISTING_URL_RE = /(eventbrite\.[a-z.]+\/(d|b)\/|meetup\.com\/find|(?:lu\.ma|luma\.com)\/(discover|explore)|allevents\.in\/[^/]+\/(business|networking|startups?)\b)/i;
const LISTICLE_RE = /\b(top|best)[-\s]\d+\b|\b\d+[-\s](best|top|free|must)\b|\/(blog|news|articles?|press|stories|magazine|insights|guides?)\//i;
const SKIP_HOST_RE = /(facebook\.com\/login|pinterest\.|tiktok\.com|instagram\.com\/accounts|youtube\.com|reddit\.com|quora\.com)/i;
const INVITE_RE = /https?:\/\/(?:t\.me\/(?:joinchat\/|\+)?[\w+-]+|discord\.gg\/[\w-]+|discord\.com\/invite\/[\w-]+|chat\.whatsapp\.com\/[\w-]+)/gi;
const ACTION_TEXT_RE =
  /\b(register|registration|rsvp|get tickets?|tickets?|book (now|a seat|your)|reserve|apply|application|sign ?up|enrol+|enrol+ment|join (now|free|event|us|the|group|server|community|for free)|attend|start (learning|course|for free|now)|get started|claim (your )?spot)\b/i;
const ACTION_HREF_RE =
  /(forms\.gle|docs\.google\.com\/forms|typeform\.com|tally\.so|airtable\.com\/(app|shr)|jotform|eventbrite\.[a-z.]+\/e\/|(?:lu\.ma|luma\.com)\/|meetup\.com\/[^/]+\/events\/|f6s\.com\/.+\/apply|zoom\.us\/(webinar|meeting)\/register|airmeet\.com\/e\/|t\.me\/|discord\.gg\/|discord\.com\/invite|chat\.whatsapp\.com)/i;
const IS_INVITE_RE = new RegExp(INVITE_RE.source, 'i'); // non-global: safe for .test()
const CLOSED_RE =
  /(sales (have )?ended|registration (is |has )?(now )?closed|registrations? (have|has) closed|this event has (ended|passed)|event (has )?ended|applications? (are |is )?(now )?closed|no longer accepting|event (was |has been )?cancel+ed|invite (link )?(is )?(invalid|expired|revoked))/i;
const TRACKING_PARAMS = /^(utm_\w+|aff|affiliate|ref|ref_src|fbclid|gclid|mc_cid|mc_eid|_ga|igshid|si)$/i;

// ─── Types ─────────────────────────────────────────────────────────────────
interface RawResult {
  title: string;
  url: string;
  content: string;
  near?: string; // city/country the query was for; unset = in-person events are useless
}

interface SearchTask {
  type: CatalogType;
  query: string;
  domains?: string[]; // restrict to these sites (Tavily include_domains)
  fresh?: boolean; // only pages published in the last month (news-like queries)
  near?: string; // participants' city/country this query targets
}

interface Link {
  url: string;
  label: string;
}

interface LdInfo {
  kind: 'event' | 'course';
  name: string | null;
  url: string | null;
  startDate: string | null;
  endDate: string | null;
  status: string | null; // EventCancelled, EventPostponed, ...
  online: boolean | null;
  location: string | null;
  price: number | null;
  currency: string | null;
  offerUrl: string | null;
  soldOut: boolean;
  organizer: string | null;
  description: string | null;
}

interface PageCheck {
  status: number;
  finalUrl: string;
  ok: boolean; // fetched and parsed
  dead: boolean; // 404/410/DNS failure/redirected to homepage: drop
  blocked: boolean; // 403/429/timeout: exists maybe, could not verify
  title: string | null;
  description: string | null;
  text: string;
  ld: LdInfo[]; // all Event/Course nodes on the page
  links: Link[];
  invites: { url: string; context: string }[]; // invite links + the text just before them
  closed: string | null;
}

interface InviteCheck {
  status: 'valid' | 'invalid' | 'unknown';
  name: string | null;
  members: number | null;
  description: string | null;
}

interface Candidate {
  type: CatalogType;
  url: string; // the opportunity page (or invite link)
  sourceUrl: string; // search result it came from
  searchTitle: string;
  snippet: string;
  page: PageCheck | null;
  ld: LdInfo | null;
  links: Link[];
  invite: InviteCheck | null;
  verified: 'fetched' | 'listed' | 'invite' | 'unverified';
  near?: string;
}

interface CleanItem {
  type: CatalogType;
  title: string;
  description: string;
  url: string;
  source_url: string | null;
  category: string;
  tags: string[];
  location: string | null;
  is_online: boolean;
  event_date: string | null;
  registration_deadline: string | null;
  platform: string | null;
  provider: string | null;
  is_free: boolean;
  certification: string | null;
  quality_score: number;
  verification_notes: string;
}

// ─── Small helpers ─────────────────────────────────────────────────────────
const isEventType = (t: CatalogType) => t === 'networking_event' || t === 'investor_event';
const todayIso = () => new Date().toISOString().slice(0, 10);
const isoDate = (v: unknown) => {
  const m = typeof v === 'string' ? v.match(/^(\d{4}-\d{2}-\d{2})/) : null;
  return m ? m[1] : null;
};

function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** Strips tracking parameters and fragments so the same link dedupes. */
function normalizeUrl(url: string) {
  try {
    const u = new URL(url);
    u.hash = '';
    [...u.searchParams.keys()].forEach((k) => TRACKING_PARAMS.test(k) && u.searchParams.delete(k));
    return u.toString();
  } catch {
    return url;
  }
}

function platformFor(url: string): string | null {
  const h = host(url);
  if (h === 't.me' || h.endsWith('telegram.org')) return 'telegram';
  if (h.includes('discord')) return 'discord';
  if (h.includes('whatsapp')) return 'whatsapp';
  if (h.includes('coursera')) return 'coursera';
  if (h.includes('edx.org')) return 'edx';
  if (h.includes('eventbrite')) return 'eventbrite';
  if (h.includes('meetup.com')) return 'meetup';
  if (h.includes('lu.ma') || h === 'luma.com') return 'luma';
  if (h.includes('linkedin')) return 'linkedin';
  if (h.includes('f6s.com')) return 'f6s';
  return h || null;
}

function decodeEntities(s: string) {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));
}

const stripTags = (html: string) => decodeEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

function detectCategory(text: string) {
  const t = text.toLowerCase();
  let best = 'general';
  let bestHits = 0;
  for (const c of BUSINESS_CATEGORIES) {
    const hits = c.keywords.filter((k) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')}\\b`).test(t)).length;
    if (hits > bestHits) {
      best = c.value;
      bestHits = hits;
    }
  }
  return bestHits >= 2 ? best : 'general';
}

async function fetchJson(url: string, init: RequestInit, timeoutMs = SEARCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(data).slice(0, 200)}`);
    return data;
  } finally {
    clearTimeout(t);
  }
}

// ─── Search providers ──────────────────────────────────────────────────────
async function tavily(task: SearchTask, max = RESULTS_PER_QUERY): Promise<RawResult[]> {
  const key = process.env.TAVILY_PROGRAM_API_KEY;
  if (!key) throw new Error('TAVILY_PROGRAM_API_KEY not set');
  const data = await fetchJson('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      query: task.query,
      max_results: max,
      search_depth: 'basic',
      topic: 'general',
      ...(task.fresh ? { time_range: 'month' } : {}),
      ...(task.domains?.length ? { include_domains: task.domains } : {}),
    }),
  });
  return (data.results || []).map((r: any) => ({ title: r.title || '', url: r.url || '', content: r.content || '' }));
}

async function langSearch(task: SearchTask, count = RESULTS_PER_QUERY): Promise<RawResult[]> {
  const key = process.env.LANGSEARCH_API_KEY;
  if (!key) throw new Error('LANGSEARCH_API_KEY not set');
  // No domain filter in LangSearch: bias the query towards the first site instead
  const query = task.domains?.length ? `${task.query} ${task.domains[0]}` : task.query;
  const data = await fetchJson('https://api.langsearch.com/v1/web-search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ query, freshness: task.fresh ? 'oneMonth' : 'noLimit', summary: true, count }),
  });
  const results: RawResult[] = (data.data?.webPages?.value || []).map((r: any) => ({
    title: r.name || '',
    url: r.url || '',
    content: r.summary || r.snippet || '',
  }));
  return task.domains?.length ? results.filter((r) => task.domains!.some((d) => host(r.url).endsWith(d))) : results;
}

/** PROGRAM_SEARCH_PROVIDER=langsearch flips the order. */
async function search(task: SearchTask): Promise<{ results: RawResult[]; provider: string }> {
  const order = process.env.PROGRAM_SEARCH_PROVIDER === 'langsearch' ? [langSearch, tavily] : [tavily, langSearch];
  const errors: string[] = [];
  for (const fn of order) {
    try {
      return { results: await fn(task), provider: fn === tavily ? 'tavily' : 'langsearch' };
    } catch (e) {
      errors.push(`${fn === tavily ? 'tavily' : 'langsearch'}: ${(e as Error).message}`);
    }
  }
  throw new Error(errors.join(' | '));
}

// ─── Queries, tailored to who is in the program ────────────────────────────
function topValues(values: (string | undefined)[], n: number) {
  const counts = new Map<string, number>();
  values.forEach((v) => {
    const k = v?.trim();
    if (k) counts.set(k, (counts.get(k) || 0) + 1);
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
}

export function buildQueries(profiles: ProgramProfile[], extra: string[] = []): SearchTask[] {
  const now = new Date();
  const monthYear = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const year = now.getFullYear();

  const categories = topValues(profiles.map((p) => p.business_category), 3)
    .filter((c) => c !== 'other')
    .map((c) => BUSINESS_CATEGORIES.find((b) => b.value === c)?.label || c);
  const locations = topValues(profiles.map((p) => p.city || p.country), 2);

  const tasks: SearchTask[] = [
    // Networking: single event pages on ticketing platforms
    { type: 'networking_event', query: `virtual networking event entrepreneurs founders ${monthYear}`, domains: EVENT_SITES },
    { type: 'networking_event', query: `online networking event small business owners ${monthYear} ${next}`, domains: EVENT_SITES },
    { type: 'networking_event', query: `online business networking for startup founders ${next}`, domains: EVENT_SITES },
    { type: 'networking_event', query: `women entrepreneurs virtual networking event ${monthYear}`, domains: EVENT_SITES },
    // Investor: application pages (F6S/Gust) + pitch nights on event platforms + open web
    { type: 'investor_event', query: `startup pitch competition ${year} applications open`, domains: INVESTOR_SITES },
    { type: 'investor_event', query: `online pitch event founders meet investors ${monthYear}`, domains: EVENT_SITES },
    { type: 'investor_event', query: `SME startup accelerator demo day apply now deadline ${year}`, fresh: true },
    { type: 'investor_event', query: `angel investors pitch night startups register ${monthYear}`, domains: EVENT_SITES },
    { type: 'investor_event', query: `accelerator program for small businesses applications open ${year}`, domains: ['f6s.com', 'gust.com'] },
    { type: 'investor_event', query: `small business grant competition apply deadline ${year}`, fresh: true },
    // Courses: course pages where course + certificate are free
    { type: 'course', query: 'free leadership and management course with free certificate', domains: COURSE_SITES },
    { type: 'course', query: 'free digital marketing certification course', domains: COURSE_SITES },
    { type: 'course', query: 'free project management agile course certificate of completion', domains: COURSE_SITES },
    { type: 'course', query: 'free sales and customer service training with certificate', domains: COURSE_SITES },
    { type: 'course', query: 'free business finance and accounting basics course certificate', domains: COURSE_SITES },
    { type: 'course', query: 'free AI for business course with free certificate or badge', domains: COURSE_SITES },
    { type: 'course', query: 'free e-commerce and online store course with certificate', domains: COURSE_SITES },
    { type: 'course', query: 'free data analytics for business beginners badge course', domains: COURSE_SITES },
    // Communities: invite links are extracted from the pages and checked live
    { type: 'community', query: 'entrepreneur community Telegram group invite link t.me' },
    { type: 'community', query: 'small business owners founders Discord server invite discord.gg' },
    { type: 'community', query: 'WhatsApp community for entrepreneurs join link chat.whatsapp.com' },
    { type: 'community', query: 'startup founders Telegram chat join t.me list' },
    { type: 'community', query: 'Discord servers for entrepreneurs and startup founders discord.gg' },
  ];
  for (const loc of locations) {
    tasks.push({ type: 'networking_event', query: `business networking event ${loc} ${monthYear}`, domains: EVENT_SITES, near: loc });
    tasks.push({ type: 'networking_event', query: `${loc} entrepreneurs networking meetup register ${monthYear}`, fresh: true, near: loc });
    tasks.push({ type: 'investor_event', query: `${loc} startup pitch competition investors ${year} apply`, fresh: true, near: loc });
    tasks.push({ type: 'community', query: `${loc} entrepreneurs business owners Telegram WhatsApp group join` });
  }
  for (const cat of categories) {
    tasks.push({ type: 'course', query: `free ${cat} business course with certificate`, domains: COURSE_SITES });
    tasks.push({ type: 'community', query: `${cat} business owners community Telegram Discord WhatsApp join` });
  }
  for (const q of extra) {
    const [maybeType, ...rest] = q.split(':');
    const type = (['networking_event', 'investor_event', 'course', 'community', 'other'] as string[]).includes(maybeType.trim())
      ? (maybeType.trim() as CatalogType)
      : 'other';
    // Admin queries go first within their type so the per-type cap never drops them
    tasks.unshift({ type, query: type === 'other' ? q : rest.join(':').trim() });
  }
  const perType = new Map<CatalogType, number>();
  return tasks.filter((t) => {
    const n = (perType.get(t.type) || 0) + 1;
    perType.set(t.type, n);
    return n <= MAX_QUERIES_PER_TYPE;
  });
}

// ─── Page verification ─────────────────────────────────────────────────────
async function getHtml(url: string, timeoutMs = PAGE_TIMEOUT_MS) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.8' },
    });
    const contentType = res.headers.get('content-type') || '';
    const html = res.ok && /html|xml/i.test(contentType) ? (await res.text()).slice(0, 1_500_000) : '';
    return { status: res.status, finalUrl: res.url || url, html, contentType };
  } finally {
    clearTimeout(t);
  }
}

function metaContent(html: string, key: string) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const attrs: Record<string, string> = {};
    for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? '';
    if ((attrs.property || attrs.name || '').toLowerCase() === key) return decodeEntities(attrs.content || '').trim() || null;
  }
  return null;
}

function ldText(v: any): string | null {
  if (!v) return null;
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return ldText(v[0]);
  return v.name || null;
}

function ldLocation(loc: any): { text: string | null; online: boolean } {
  const list = Array.isArray(loc) ? loc : loc ? [loc] : [];
  let online = false;
  const parts: string[] = [];
  for (const l of list) {
    if (typeof l === 'string') parts.push(l);
    else if (/VirtualLocation/i.test(String(l?.['@type']))) online = true;
    else if (l) {
      const a = l.address;
      const addr = typeof a === 'string' ? a : a ? [a.addressLocality, a.addressRegion, ldText(a.addressCountry)].filter(Boolean).join(', ') : '';
      parts.push([l.name, addr].filter(Boolean).join(' — '));
    }
  }
  return { text: parts.filter(Boolean).join('; ').slice(0, 160) || null, online };
}

function toLd(node: any, kind: 'event' | 'course'): LdInfo {
  const offers = Array.isArray(node.offers) ? node.offers : node.offers ? [node.offers] : [];
  const prices = offers.map((o: any) => Number(o?.price ?? o?.lowPrice)).filter((n: number) => Number.isFinite(n));
  const loc = ldLocation(node.location);
  const mode = String(node.eventAttendanceMode || '');
  return {
    kind,
    name: ldText(node.name),
    url: typeof node.url === 'string' ? node.url : null,
    startDate: isoDate(node.startDate),
    endDate: isoDate(node.endDate),
    status: node.eventStatus ? String(node.eventStatus).split('/').pop() || null : null,
    online: /Online|Mixed/i.test(mode) ? true : /Offline/i.test(mode) ? false : loc.online || null,
    location: loc.text,
    price: prices.length ? Math.min(...prices) : null,
    currency: offers[0]?.priceCurrency || null,
    offerUrl: typeof offers[0]?.url === 'string' ? offers[0].url : null,
    soldOut: offers.length > 0 && offers.every((o: any) => /SoldOut|Discontinued/i.test(String(o?.availability || ''))),
    organizer: ldText(node.organizer) || ldText(node.provider),
    description: typeof node.description === 'string' ? stripTags(node.description).slice(0, 400) : null,
  };
}

function parseLd(html: string): LdInfo[] {
  const out: LdInfo[] = [];
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    const types = ([] as string[]).concat(n['@type'] || []).map(String);
    if (types.some((t) => /Event$|^Hackathon$/i.test(t))) out.push(toLd(n, 'event'));
    else if (types.some((t) => /^Course$/i.test(t))) out.push(toLd(n, 'course'));
    walk(n['@graph']);
    if (types.includes('ItemList')) walk((n.itemListElement || []).map((e: any) => e?.item || e));
  };
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      walk(JSON.parse(jsonrepair(m[1].trim())));
    } catch {
      /* broken JSON-LD: ignore */
    }
  }
  return out;
}

function parseLinks(html: string, base: string): Link[] {
  const out = new Map<string, Link>();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = decodeEntities(m[1]);
    if (/^(mailto|tel|javascript):/i.test(href)) continue;
    let abs: string;
    try {
      abs = new URL(href, base).toString();
    } catch {
      continue;
    }
    if (/\/(login|signin|log-in|sign-in|help|support|faq|user|l)\//i.test(abs) || /\/(login|signin)\b/i.test(abs)) continue;
    const label = stripTags(m[2]).slice(0, 60);
    if (/sell tickets|create (an )?event|host (an )?event|organi[sz]er|find (your|my) tickets/i.test(label)) continue;
    // Same-site links only count when they say register/apply/...; otherwise they are site navigation
    const sameSite = host(abs) === host(base);
    if (ACTION_TEXT_RE.test(label) || (!sameSite && ACTION_HREF_RE.test(abs))) {
      const key = normalizeUrl(abs);
      if (!out.has(key) && key !== normalizeUrl(base)) out.set(key, { url: key, label: label || host(abs) });
    }
    if (out.size >= 10) break;
  }
  return [...out.values()];
}

/** Invite links on a page, each with the text right before it (usually the group's name/description). */
function inviteContexts(html: string) {
  const out = new Map<string, string>();
  for (const m of html.matchAll(INVITE_RE)) {
    const url = normalizeUrl(m[0]);
    if (out.has(url)) continue;
    const before = html.slice(Math.max(0, (m.index || 0) - 800), (m.index || 0) + 120);
    out.set(url, stripTags(before.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')).slice(-350));
    if (out.size >= 12) break;
  }
  return [...out.entries()].map(([url, context]) => ({ url, context }));
}

const EMPTY_PAGE = { ok: false, dead: false, blocked: false, title: null, description: null, text: '', ld: [], links: [], invites: [], closed: null };

async function checkPage(url: string): Promise<PageCheck> {
  try {
    const { status, finalUrl, html } = await getHtml(url);
    if (status === 404 || status === 410) return { ...EMPTY_PAGE, status, finalUrl, dead: true };
    if (status >= 400) return { ...EMPTY_PAGE, status, finalUrl, blocked: true };
    // Removed events often redirect to the site's homepage
    const from = new URL(url);
    const to = new URL(finalUrl);
    if (from.pathname.length > 1 && to.pathname.replace(/\/$/, '') === '' && from.hostname === to.hostname) {
      return { ...EMPTY_PAGE, status, finalUrl, dead: true };
    }
    if (!html) return { ...EMPTY_PAGE, status, finalUrl, ok: true };
    const body = html.match(/<main\b[\s\S]*?<\/main>/i)?.[0] || html;
    const text = stripTags(body.replace(/<(script|style|noscript|svg|nav|footer|header)\b[\s\S]*?<\/\1>/gi, ' '));
    return {
      status,
      finalUrl,
      ok: true,
      dead: false,
      blocked: false,
      title: metaContent(html, 'og:title') || stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '') || null,
      description: metaContent(html, 'og:description') || metaContent(html, 'description'),
      text: text.slice(0, 6000),
      ld: parseLd(html),
      links: parseLinks(html, finalUrl),
      invites: inviteContexts(html),
      closed: text.slice(0, 6000).match(CLOSED_RE)?.[0] || null,
    };
  } catch (e) {
    const code = (e as any)?.cause?.code;
    const dead = code === 'ENOTFOUND' || code === 'ECONNREFUSED' || code === 'ERR_INVALID_URL';
    return { ...EMPTY_PAGE, status: 0, finalUrl: url, dead, blocked: !dead };
  }
}

/** Checks a Telegram / Discord / WhatsApp invite against the platform. */
async function checkInvite(url: string): Promise<InviteCheck> {
  const unknown: InviteCheck = { status: 'unknown', name: null, members: null, description: null };
  const h = host(url);
  try {
    if (h.includes('discord')) {
      const code = new URL(url).pathname.split('/').filter(Boolean).pop();
      if (!code) return { ...unknown, status: 'invalid' };
      try {
        const d = await fetchJson(`https://discord.com/api/v10/invites/${code}?with_counts=true`, { headers: { 'User-Agent': UA } }, PAGE_TIMEOUT_MS);
        return {
          status: 'valid',
          name: d.guild?.name || null,
          members: d.approximate_member_count ?? null,
          description: d.guild?.description || null,
        };
      } catch (e) {
        return /^404/.test((e as Error).message) ? { ...unknown, status: 'invalid' } : unknown;
      }
    }
    if (h === 't.me') {
      const { status, html } = await getHtml(url);
      if (status === 404) return { ...unknown, status: 'invalid' };
      const name = stripTags(html.match(/class="tgme_page_title"[^>]*>([\s\S]*?)<\/div>/i)?.[1] || '');
      if (!name) return { ...unknown, status: 'invalid' }; // t.me shows a generic page for dead links
      const extra = stripTags(html.match(/class="tgme_page_extra"[^>]*>([\s\S]*?)<\/div>/i)?.[1] || '');
      const members = Number(extra.match(/([\d\s,.]+)\s*(members|subscribers)/i)?.[1].replace(/[\s,.]/g, ''));
      const description = stripTags(html.match(/class="tgme_page_description[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] || '') || null;
      return { status: 'valid', name, members: Number.isFinite(members) ? members : null, description };
    }
    if (h.includes('whatsapp')) {
      // Valid invites show the group name as og:title; revoked/fake ones show an empty title
      const { status, html } = await getHtml(url);
      if (status === 404) return { ...unknown, status: 'invalid' };
      if (!html) return unknown;
      const name = metaContent(html, 'og:title');
      return name ? { ...unknown, status: 'valid', name } : { ...unknown, status: 'invalid' };
    }
  } catch {
    /* network error: unknown */
  }
  return unknown;
}

// ─── Candidate building ────────────────────────────────────────────────────
function prefilter(type: CatalogType, r: RawResult) {
  if (!r.url || SKIP_HOST_RE.test(r.url) || /\.pdf($|\?)/i.test(r.url)) return false;
  // Articles are the *source* of community invites; for everything else we want the opportunity page itself
  if (type === 'community') return true;
  return !LISTICLE_RE.test(r.url) && !LISTICLE_RE.test(r.title);
}

async function buildCandidates(type: CatalogType, results: RawResult[]): Promise<{ candidates: Candidate[]; dropped: number }> {
  let dropped = 0;
  const pool = results.filter((r) => prefilter(type, r) || (dropped++, false)).slice(0, MAX_PAGES_PER_TYPE);
  const pages = await mapLimit(pool, 8, async (r) => ({ r, page: await checkPage(r.url) }));
  const today = todayIso();
  const candidates: Candidate[] = [];

  if (type === 'community') {
    // Collect invite links from result URLs, snippets and the fetched pages
    const invites = new Map<string, { r: RawResult; context: string }>();
    for (const { r, page } of pages) {
      const found = [
        ...(IS_INVITE_RE.test(r.url) ? [{ url: r.url, context: r.content }] : []),
        ...page.invites,
        ...(r.content.match(INVITE_RE) || []).map((url) => ({ url, context: r.content })),
      ];
      found.forEach((f) => {
        const u = normalizeUrl(f.url);
        if (!invites.has(u)) invites.set(u, { r, context: f.context });
      });
    }
    const list = [...invites.entries()].slice(0, MAX_INVITES_PER_TYPE);
    const checked = await mapLimit(list, 6, async ([url, ctx]) => ({ url, ctx, invite: await checkInvite(url) }));
    for (const { url, ctx, invite } of checked) {
      if (invite.status === 'invalid') {
        dropped++;
        continue;
      }
      candidates.push({
        type,
        url,
        sourceUrl: ctx.r.url,
        searchTitle: `listed on: ${ctx.r.title}`,
        snippet: ctx.context, // text next to the link on the page it was found on
        page: null,
        ld: null,
        links: [],
        invite,
        verified: invite.status === 'valid' ? 'invite' : 'unverified',
      });
    }
    return { candidates, dropped };
  }

  for (const { r, page } of pages) {
    if (page.dead) {
      dropped++;
      continue;
    }
    const kind = type === 'course' ? 'course' : 'event';
    const nodes = page.ld.filter((n) => n.kind === kind);
    const pageKey = normalizeUrl(page.finalUrl);
    const self = nodes.find((n) => !n.url || normalizeUrl(new URL(n.url, page.finalUrl).toString()) === pageKey);
    const isListing = LISTING_URL_RE.test(page.finalUrl) || (nodes.length > 1 && !self);

    if (isListing) {
      // Turn a listing page into its individual events (from its structured data)
      const items = nodes.filter((n) => n.url && (!isEventType(type) || (n.startDate && n.startDate >= today))).slice(0, LISTING_EXPAND_MAX);
      if (!items.length) dropped++;
      for (const n of items) {
        let itemUrl: string;
        try {
          itemUrl = normalizeUrl(new URL(n.url!, page.finalUrl).toString());
        } catch {
          continue;
        }
        candidates.push({
          type,
          url: itemUrl,
          sourceUrl: page.finalUrl,
          near: r.near,
          searchTitle: n.name || r.title,
          snippet: n.description || '',
          page: null,
          ld: n,
          links: [],
          invite: null,
          verified: 'listed',
        });
      }
      continue;
    }

    candidates.push({
      type,
      url: normalizeUrl(page.finalUrl || r.url),
      sourceUrl: r.url,
      near: r.near,
      searchTitle: r.title,
      snippet: r.content,
      page,
      ld: self || nodes[0] || null,
      links: page.links,
      invite: null,
      verified: page.ok ? 'fetched' : 'unverified',
    });
  }
  return { candidates, dropped };
}

// ─── Curation (DeepSeek) ───────────────────────────────────────────────────
const TYPE_RULES: Record<CatalogType, string> = {
  networking_event: `NETWORKING EVENTS for entrepreneurs / business owners.
- Must be ONE specific event with its own page (not a list of events, not a blog/news article, not a venue or organiser homepage).
- Must have a concrete date on or after today (from STRUCTURED DATA or explicitly in PAGE TEXT). No date or a past date → reject.
- Must have a way to register / RSVP / buy a ticket: registration_url is that link.`,
  investor_event: `EVENTS/PROGRAMS WHERE INVESTORS LOOK FOR STARTUPS/SMEs: pitch competitions, demo days, investor matchmaking, accelerators with investor access.
- Must be ONE specific event or program with its own page (not news coverage, not a list).
- Must be upcoming or have applications open: a future event date or a future application deadline. If the page says applications are closed → reject.
- registration_url is the application / registration link.`,
  course: `FREE ONLINE COURSES WITH A FREE, SHAREABLE CERTIFICATE.
- Must be ONE specific course page (not "top 10 courses" lists, not a catalogue homepage).
- The course AND the certificate must be free. If only auditing is free and the certificate costs money (typical on Coursera/edX), reject.
- certification is the name of the certificate/badge. registration_url is the course page or its enrol link.`,
  community: `FREE-TO-JOIN COMMUNITIES for entrepreneurs / business owners on Telegram, Discord or WhatsApp.
- The candidate URL is the invite link itself; INVITE shows what the platform reports.
- Must be clearly for entrepreneurs/business owners. Reject crypto/forex/trading signals, MLM, "get rich", adult, giveaway or job-scam groups, and groups whose topic is unclear.
- registration_url is the invite link.`,
  other: `USEFUL FREE OPPORTUNITIES for small business owners (grants, programs, free tools/trainings).
- Must be one specific, current opportunity with a page where the owner can apply or sign up.`,
};

function candidateBlock(c: Candidate, i: number) {
  const lines = [`#${i}`, `CANDIDATE URL: ${c.url}`];
  if (c.sourceUrl !== c.url) lines.push(`FOUND ON: ${c.sourceUrl}`);
  lines.push(`SEARCH TITLE: ${c.searchTitle}`);
  const status =
    c.verified === 'fetched' ? `page loaded (HTTP ${c.page?.status})`
      : c.verified === 'listed' ? 'listed on a platform listing page (not opened)'
        : c.verified === 'invite' ? 'invite checked with the platform: valid'
          : 'could NOT be verified (site blocked or timed out)';
  lines.push(`VERIFICATION: ${status}`);
  if (c.page?.title) lines.push(`PAGE TITLE: ${c.page.title}`);
  if (c.ld) {
    const l = c.ld;
    const facts = [
      l.name && `name "${l.name}"`,
      l.startDate && `start ${l.startDate}`,
      l.endDate && `end ${l.endDate}`,
      l.status && `status ${l.status}`,
      l.online != null && (l.online ? 'online' : 'in person'),
      l.location && `location ${l.location}`,
      l.price != null && `price ${l.price}${l.currency ? ' ' + l.currency : ''}`,
      l.soldOut && 'SOLD OUT',
      l.organizer && `organizer ${l.organizer}`,
    ].filter(Boolean);
    lines.push(`STRUCTURED DATA (${l.kind}): ${facts.join(', ')}`);
  }
  if (c.invite) {
    lines.push(`INVITE: ${c.invite.status}${c.invite.name ? `, name "${c.invite.name}"` : ''}${c.invite.members != null ? `, ${c.invite.members} members` : ''}${c.invite.description ? `, about: ${c.invite.description.slice(0, 200)}` : ''}`);
  }
  if (c.links.length) lines.push(`ACTION LINKS ON PAGE:\n${c.links.map((l) => `  - [${l.label}] ${l.url}`).join('\n')}`);
  if (c.page?.closed) lines.push(`CLOSED SIGNAL ON PAGE: "${c.page.closed}"`);
  const desc = c.page?.description || c.ld?.description;
  if (desc) lines.push(`META DESCRIPTION: ${desc.slice(0, 300)}`);
  const pageText = c.page?.text || '';
  if (pageText) lines.push(`PAGE TEXT: ${pageText.slice(0, c.type === 'community' ? 500 : 1100)}`);
  // JavaScript-rendered pages (HubSpot, Luma, ...) give little text: add the search snippet
  if (pageText.length < 400 && c.snippet) lines.push(`SEARCH SNIPPET: ${c.snippet.slice(0, 700)}`);
  return lines.join('\n');
}

interface LlmItem {
  candidate: number;
  title: string;
  description: string;
  registration_url: string;
  category?: string;
  tags?: string[];
  location?: string | null;
  is_online?: boolean;
  event_date?: string | null;
  registration_deadline?: string | null;
  platform?: string | null;
  provider?: string | null;
  is_free?: boolean;
  certification?: string | null;
  quality: number;
  quality_reason?: string;
  audience?: string;
}

async function deepseekCurate(type: CatalogType, batch: Candidate[]): Promise<LlmItem[] | null> {
  const key = process.env.DEEPSEEK_KEY;
  if (!key || batch.length === 0) return null;
  const today = todayIso();
  const categories = JSON.stringify([...CATEGORY_VALUES.filter((c) => c !== 'other'), 'general']);

  const system = `You are the quality gate for a catalog that is emailed to paying small-business owners. A wrong date, a dead link or a vague item damages our credibility, so when in doubt, REJECT.
Today is ${today}. You are curating:
${TYPE_RULES[type]}

Every candidate was fetched and verified by code; use ONLY the facts given (STRUCTURED DATA beats PAGE TEXT beats SEARCH TITLE). Never invent dates, prices, locations or links.

registration_url MUST be copied exactly from that candidate's CANDIDATE URL or ACTION LINKS. Prefer the specific register/apply/ticket/enrol/join link; use CANDIDATE URL when the page itself is where people register (e.g. an Eventbrite/Luma/Meetup event page, an F6S apply page, a course page). Ignore login, share, social media and unrelated links.

Reject: past or cancelled events, closed registrations/applications, sold-out events, news/blog/listicle pages, organiser homepages, paid-only offers, anything not clearly for entrepreneurs/business owners, duplicates of another candidate.

Quality score (only output items scoring 3+):
5 = official page, exact date/time, location or online link info, clear free/paid info, direct registration link
4 = clearly legitimate and current, one minor detail missing
3 = legitimate and current, but details are thin
1-2 = vague, doubtful, or unverifiable → do not output

Write the description yourself: 1-2 factual sentences — what it is, who it is for, and the key detail (date & city/online for events, provider & certificate for courses, focus & size for communities). No hype, no emojis.

Respond with JSON only:
{"items":[{"candidate":number,"title":string (clean name, no site suffix),"description":string,"registration_url":string,"category":one of ${categories},"tags":string[] (3-6 lowercase keywords),"location":string|null ("City, Country"; null if online-only),"is_online":boolean,"event_date":"YYYY-MM-DD"|null,"registration_deadline":"YYYY-MM-DD"|null,"platform":string|null,"provider":string|null (organiser/issuer),"is_free":boolean,"certification":string|null,"audience":"business_owners"|"mixed"|"other" (business_owners = founders/SME owners/entrepreneurs are the main audience; mixed = they are one of several audiences; other = developers, students, job seekers, hobbyists, consumers),"quality":3|4|5,"quality_reason":string (short: why it is trustworthy)}]}
Output {"items":[]} if nothing qualifies.`;

  try {
    const data = await fetchJson('https://api.deepseek.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: 'deepseek-chat',
        temperature: 0,
        max_tokens: 3000,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: batch.map((c, i) => candidateBlock(c, i + 1)).join('\n\n---\n\n') },
        ],
      }),
    }, 45_000);
    let text: string = data.choices?.[0]?.message?.content || '';
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenced) text = fenced[1];
    const parsed = JSON.parse(jsonrepair(text));
    return Array.isArray(parsed.items) ? parsed.items : [];
  } catch (e) {
    console.error('[program/scrape] DeepSeek curation failed, using heuristics:', (e as Error).message);
    return null;
  }
}

/** Without the LLM, keep only what code alone can vouch for. */
function heuristicCurate(type: CatalogType, batch: Candidate[]): LlmItem[] {
  const today = todayIso();
  const out: LlmItem[] = [];
  batch.forEach((c, idx) => {
    const text = `${c.searchTitle} ${c.page?.description || ''} ${c.snippet}`;
    const base = {
      candidate: idx + 1,
      title: (c.ld?.name || c.invite?.name || c.page?.title || c.searchTitle).slice(0, 200),
      description: (c.ld?.description || c.invite?.description || c.page?.description || c.snippet).replace(/\s+/g, ' ').slice(0, 300),
      category: detectCategory(text),
    };
    if (isEventType(type)) {
      const hasDate = !!c.ld?.startDate && c.ld.startDate >= today;
      const reg = c.links.find((l) => ACTION_TEXT_RE.test(l.label))?.url || (EVENT_PAGE_RE.test(c.url) ? c.url : null);
      if (!hasDate || !reg || c.page?.closed) return;
      out.push({ ...base, registration_url: reg, quality: c.verified === 'fetched' && c.ld?.location ? 4 : 3, quality_reason: 'structured event data with a future date' });
    } else if (type === 'course') {
      if (c.verified !== 'fetched' || !COURSE_SITES.some((d) => host(c.url).endsWith(d)) || /coursera|edx/.test(host(c.url))) return;
      if (!/certif|badge/i.test(`${text} ${c.page?.text || ''}`)) return;
      out.push({ ...base, registration_url: c.url, certification: 'Certificate', quality: 3, quality_reason: 'course page on a free-certificate provider' });
    } else if (type === 'community') {
      if (c.invite?.status !== 'valid') return;
      out.push({ ...base, registration_url: c.url, quality: 3, quality_reason: 'invite verified with the platform' });
    }
  });
  return out;
}

// ─── Validation: never trust the LLM blindly ───────────────────────────────
function finalize(c: Candidate, i: LlmItem): { item?: CleanItem; reason?: string } {
  const today = todayIso();
  const allowed = new Map<string, string>();
  [c.url, c.sourceUrl, c.ld?.offerUrl, ...c.links.map((l) => l.url)].forEach((u) => u && allowed.set(normalizeUrl(u), u));
  const proposed = typeof i.registration_url === 'string' ? normalizeUrl(i.registration_url) : '';
  let url = allowed.has(proposed) ? proposed : normalizeUrl(c.url);
  // An event page that is not a ticketing page, has no event data and no register/apply link
  // on it gives the owner no way to sign up
  if (isEventType(c.type) && url === normalizeUrl(c.url) && !EVENT_PAGE_RE.test(url) && !c.ld && c.links.length === 0) {
    return { reason: 'no registration link' };
  }
  if (!/^https?:\/\//i.test(url) || SKIP_HOST_RE.test(url)) return { reason: 'bad url' };
  if (c.type === 'community') url = normalizeUrl(c.url);

  const eventDate = c.ld?.startDate || isoDate(i.event_date);
  const deadline = isoDate(i.registration_deadline);
  if (c.ld?.status && /Cancel|Postpon/i.test(c.ld.status)) return { reason: `status ${c.ld.status}` };
  if (c.ld?.endDate && c.ld.endDate < today) return { reason: 'ended' };
  if (c.ld?.soldOut) return { reason: 'sold out' };
  if (deadline && deadline < today) return { reason: 'deadline passed' };
  if (isEventType(c.type)) {
    // Today's events are gone before the digest reaches anyone
    if (eventDate && eventDate <= today) return { reason: 'past or today' };
    if (!eventDate && !(c.type === 'investor_event' && deadline)) return { reason: 'no date' };
  }

  let quality = Math.max(1, Math.min(5, Math.round(Number(i.quality) || 0)));
  if (c.verified === 'unverified') quality = Math.min(quality, 3);
  if (c.verified === 'listed') quality = Math.min(quality, 4);
  if (c.page?.closed) quality = Math.min(quality, 2);
  if (i.audience === 'other') return { reason: 'not for business owners' };
  if (i.audience === 'mixed') quality = Math.min(quality, 3);
  if (quality < MIN_QUALITY) return { reason: `quality ${quality}` };

  const notes = [
    c.verified === 'fetched' ? `page HTTP ${c.page?.status}` : c.verified === 'listed' ? 'from platform listing' : c.verified === 'invite' ? `invite valid${c.invite?.members != null ? ` (${c.invite.members} members)` : ''}` : 'not verifiable (site blocked)',
    c.ld ? `structured ${c.ld.kind} data` : null,
    url !== normalizeUrl(c.url) ? 'register link from page' : null,
    i.quality_reason ? String(i.quality_reason).slice(0, 160) : null,
  ].filter(Boolean);

  const online = c.ld?.online ?? (typeof i.is_online === 'boolean' ? i.is_online : c.type === 'course' || c.type === 'community');
  if (isEventType(c.type) && !online) {
    // In-person events are only useful in a city where participants are
    if (!c.near) return { reason: 'in person, no participants there' };
    const where = `${c.ld?.location || ''} ${i.location || ''}`.toLowerCase();
    if (where.trim() && !where.includes(c.near.toLowerCase())) return { reason: 'in person, other city' };
  }
  return {
    item: {
      type: c.type,
      title: String(i.title || c.searchTitle).slice(0, 200),
      description: String(i.description || '').slice(0, 500),
      url,
      source_url: c.sourceUrl !== url ? c.sourceUrl : null,
      category: i.category && CATEGORY_VALUES.includes(i.category) ? i.category : 'general',
      tags: Array.isArray(i.tags) ? i.tags.map((t) => String(t).toLowerCase().slice(0, 40)).slice(0, 8) : [],
      location: online && !c.ld?.location ? null : (c.ld?.location || (i.location ? String(i.location).slice(0, 120) : null)),
      is_online: !!online,
      event_date: eventDate,
      registration_deadline: deadline,
      platform: i.platform ? String(i.platform).toLowerCase().slice(0, 40) : platformFor(url),
      provider: (c.ld?.organizer || (i.provider ? String(i.provider) : host(url))).slice(0, 120),
      is_free: c.ld?.price != null ? c.ld.price === 0 : i.is_free !== false,
      certification: i.certification ? String(i.certification).slice(0, 160) : null,
      quality_score: quality,
      verification_notes: notes.join(' · '),
    },
  };
}

// ─── Re-check items already in the catalog ─────────────────────────────────
/**
 * Opens fresh items not checked for a few days:
 *   alive               → confirmed: its freshness window starts again
 *   event ended/cancelled, registration closed (events) → expired
 *   link/invite dead    → expired (scraped) or needs_check (manual: the admin decides)
 *   "closed" text on a course/community page → needs_check (weak signal)
 *   blocked/unknown     → only a note; the freshness window keeps running
 */
async function recheckExisting(type: CatalogType | undefined, skipUrls: Set<string>) {
  const cutoff = new Date(Date.now() - RECHECK_AFTER_DAYS * 86_400_000).toISOString();
  let q = supabaseAdmin
    .from('program_catalog')
    .select('id, url, type, source')
    .eq('status', 'fresh')
    .or(`verified_at.is.null,verified_at.lt."${cutoff}"`)
    .order('verified_at', { ascending: true, nullsFirst: true })
    .limit(RECHECK_MAX);
  if (type) q = q.eq('type', type);
  const { data } = await q;
  const rows = (data || []).filter((r) => !skipUrls.has(r.url));
  const nowIso = new Date().toISOString();
  const today = todayIso();
  const counts = { rechecked: rows.length, confirmed: 0, expired: 0, toReview: 0 };
  await mapLimit(rows, 6, async (r) => {
    let outcome: 'alive' | 'over' | 'dead' | 'review' | 'unknown' = 'unknown';
    let reason = '';
    if (r.type === 'community' || IS_INVITE_RE.test(r.url)) {
      const inv = await checkInvite(r.url);
      if (inv.status === 'invalid') [outcome, reason] = ['dead', 'invite no longer valid'];
      else if (inv.status === 'valid') [outcome, reason] = ['alive', `invite valid${inv.members != null ? ` (${inv.members} members)` : ''}`];
      else reason = 'invite not checkable';
    } else {
      const p = await checkPage(r.url);
      const ld = p.ld[0];
      if (p.dead) [outcome, reason] = ['dead', `link dead (HTTP ${p.status || 'error'})`];
      else if (ld?.endDate && ld.endDate < today) [outcome, reason] = ['over', 'event ended'];
      else if (ld?.status && /Cancel/i.test(ld.status)) [outcome, reason] = ['over', 'event cancelled'];
      else if (p.closed) [outcome, reason] = [isEventType(r.type) ? 'over' : 'review', `page says "${p.closed}"`];
      else if (p.blocked) reason = 'site blocked check';
      else if (p.ok) [outcome, reason] = ['alive', `link ok (HTTP ${p.status})`];
    }
    const note = { verified_at: nowIso, verification_notes: `re-check ${today}: ${reason}` };
    let update: Record<string, unknown> = note;
    if (outcome === 'alive') {
      counts.confirmed++;
      update = { ...note, last_seen_at: nowIso };
    } else if (outcome === 'over' || (outcome === 'dead' && r.source === 'scraped')) {
      counts.expired++;
      update = { ...note, ...statusFields('expired', reason, nowIso) };
    } else if (outcome === 'dead' || outcome === 'review') {
      counts.toReview++;
      update = { ...note, ...statusFields('needs_check', reason, nowIso) };
    }
    await supabaseAdmin.from('program_catalog').update(update).eq('id', r.id);
  });
  return counts;
}

/**
 * Date expiry and freshness windows, across the whole catalog:
 *   event date passed / deadline passed (no event date) → expired
 *   scraped item not confirmed within its window        → needs_check
 * Manual items have no freshness window: the admin vouches for them.
 */
async function applyLifecycle(settingsFreshDays: unknown) {
  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);
  const live = ['fresh', 'needs_check'];
  const { data: past } = await supabaseAdmin
    .from('program_catalog')
    .update(statusFields('expired', 'event date passed', nowIso))
    .lt('event_date', today)
    .in('status', live)
    .select('id');
  const { data: closed } = await supabaseAdmin
    .from('program_catalog')
    .update(statusFields('expired', 'registration deadline passed', nowIso))
    .lt('registration_deadline', today)
    .is('event_date', null)
    .in('status', live)
    .select('id');

  const days = mergeFreshDays(settingsFreshDays);
  const { data: fresh } = await supabaseAdmin
    .from('program_catalog')
    .select('id, type, url, last_seen_at')
    .eq('status', 'fresh')
    .eq('source', 'scraped')
    .limit(5000);
  const staleByWindow = new Map<number, string[]>();
  for (const r of fresh || []) {
    const window = freshDaysFor(r.type, r.url, days);
    if (Date.parse(r.last_seen_at) < Date.now() - window * 86_400_000) {
      staleByWindow.set(window, [...(staleByWindow.get(window) || []), r.id]);
    }
  }
  let toReview = 0;
  for (const [window, ids] of staleByWindow) {
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      await supabaseAdmin
        .from('program_catalog')
        .update(statusFields('needs_check', `not confirmed for ${window} days (not found by search or re-checked)`, nowIso))
        .in('id', chunk);
      toReview += chunk.length;
    }
  }
  return { expired: (past?.length || 0) + (closed?.length || 0), toReview };
}

// ─── Main entry ────────────────────────────────────────────────────────────
/**
 * `onlyType` scrapes a single catalog type. The Apps Script calls once per
 * type because UrlFetchApp gives up after ~60 seconds. `part` splits a type's
 * queries further (part 1 of 2 runs queries 0, 2, 4, ...), so each call gets
 * the full page-verification budget for half the queries.
 */
export async function runWeeklyScrape(onlyType?: CatalogType, part?: { index: number; of: number }) {
  const startedAt = Date.now();
  const settings = await getProgramSettings();

  const { data: participants } = await supabaseAdmin
    .from('program_participants')
    .select('profile')
    .eq('status', 'active');
  const profiles = (participants || []).map((p) => (p.profile || {}) as ProgramProfile);

  const label = `${onlyType || 'all'}${part && part.of > 1 ? ` ${part.index}/${part.of}` : ''}`;
  const tasks = buildQueries(profiles, settings.extra_queries || [])
    .filter((t) => !onlyType || t.type === onlyType)
    .filter((_, i) => !part || part.of <= 1 || i % part.of === part.index - 1);
  if (tasks.length === 0) return { type: label, skipped: true, reason: 'no queries for this type/part' };

  // Known items: results we hold as fresh and checked this week only count as
  // "seen again" (no page budget spent). Hidden items and past events are skipped.
  // needs_check / dead-link items go through the full pipeline so they can come back.
  const today = todayIso();
  const recent = Date.now() - RECHECK_AFTER_DAYS * 86_400_000;
  let knownQ = supabaseAdmin
    .from('program_catalog')
    .select('id, type, url, source_url, status, event_date, verified_at')
    .limit(5000);
  if (onlyType) knownQ = knownQ.eq('type', onlyType);
  const { data: knownRows } = await knownQ;
  const known = new Map<string, NonNullable<typeof knownRows>[number]>();
  for (const k of knownRows || []) {
    known.set(normalizeUrl(k.url), k);
    // A listing page or an article with many invites must still be processed
    if (k.source_url && k.type !== 'community' && !LISTING_URL_RE.test(k.source_url)) {
      const key = normalizeUrl(k.source_url);
      if (!known.has(key)) known.set(key, k);
    }
  }
  const seenAgainIds = new Set<string>();
  let skippedKnown = 0;

  const errors: string[] = [];
  let provider = '';

  // 1. Search
  const searched = await mapLimit(tasks, 4, async (task) => {
    try {
      const r = await search(task);
      provider ||= r.provider;
      return { task, results: r.results };
    } catch (e) {
      errors.push(`"${task.query}": ${(e as Error).message}`);
      return { task, results: [] as RawResult[] };
    }
  });

  const byType = new Map<CatalogType, RawResult[]>();
  const seen = new Set<string>();
  for (const { task, results } of searched) {
    for (const r of results) {
      const key = normalizeUrl(r.url);
      if (!r.url || seen.has(key)) continue;
      seen.add(key);
      const k = known.get(key);
      if (k) {
        const pastEvent = !!k.event_date && k.event_date <= today;
        const checkedRecently = k.status === 'fresh' && !!k.verified_at && Date.parse(k.verified_at) > recent;
        if (k.status === 'hidden' || pastEvent || checkedRecently) {
          if (checkedRecently && !pastEvent) seenAgainIds.add(k.id);
          skippedKnown++;
          continue;
        }
      }
      byType.set(task.type, [...(byType.get(task.type) || []), { ...r, near: task.near }]);
    }
  }

  // 2-4. Verify, curate, validate
  const cleaned: CleanItem[] = [];
  const rejected: Record<string, number> = {};
  let candidateCount = 0;
  let llmUsed = false;
  await mapLimit([...byType.entries()], 2, async ([type, results]) => {
    const { candidates, dropped } = await buildCandidates(type, results);
    rejected['dead/listicle/invalid'] = (rejected['dead/listicle/invalid'] || 0) + dropped;
    candidateCount += candidates.length;
    const batches: Candidate[][] = [];
    for (let i = 0; i < candidates.length; i += LLM_BATCH) batches.push(candidates.slice(i, i + LLM_BATCH));
    await mapLimit(batches, 3, async (batch) => {
      const llm = await deepseekCurate(type, batch);
      if (llm) llmUsed = true;
      const picked = llm ?? heuristicCurate(type, batch);
      const accepted = new Set<number>();
      for (const i of picked) {
        const c = batch[Number(i.candidate) - 1];
        if (!c || accepted.has(Number(i.candidate))) continue;
        const { item, reason } = finalize(c, i);
        if (item) {
          accepted.add(Number(i.candidate));
          cleaned.push(item);
        } else rejected[reason!] = (rejected[reason!] || 0) + 1;
      }
      rejected['rejected by curator'] = (rejected['rejected by curator'] || 0) + batch.length - accepted.size;
    });
  });

  // 5. Upsert: new URLs are inserted, known ones are refreshed.
  //    Items the admin deactivated stay deactivated.
  const dedupe = new Map<string, CleanItem>();
  for (const c of cleaned) {
    const key = c.url;
    const prev = dedupe.get(key);
    if (!prev || c.quality_score > prev.quality_score) dedupe.set(key, c);
  }
  // Same event found through different URLs
  const byTitle = new Map<string, CleanItem>();
  for (const c of dedupe.values()) {
    const k = `${c.title.toLowerCase().replace(/[^a-z0-9]/g, '')}|${c.event_date || ''}`;
    const prev = byTitle.get(k);
    if (!prev || c.quality_score > prev.quality_score) byTitle.set(k, c);
  }
  const unique = [...byTitle.values()];
  const urls = unique.map((u) => u.url);
  type ExistingRow = { id: string; url: string; source: string; status: string; event_date: string | null; registration_deadline: string | null };
  const { data: existing } = urls.length
    ? await supabaseAdmin.from('program_catalog').select('id, url, source, status, event_date, registration_deadline').in('url', urls)
    : { data: [] as ExistingRow[] };
  const existingByUrl = new Map(((existing || []) as ExistingRow[]).map((e) => [e.url, e]));
  const nowIso = new Date().toISOString();

  const toInsert = unique
    .filter((u) => !existingByUrl.has(u.url))
    .map((u) => ({ ...u, source: 'scraped', last_seen_at: nowIso, verified_at: nowIso, ...statusFields('fresh', 'new from search', nowIso) }));
  if (toInsert.length) {
    const { error } = await supabaseAdmin.from('program_catalog').insert(toInsert);
    if (error) errors.push(`insert: ${error.message}`);
  }
  let revived = 0;
  await mapLimit(
    unique.filter((u) => existingByUrl.has(u.url)),
    5,
    async (u) => {
      const row = existingByUrl.get(u.url)!;
      // Manual items keep the admin's text; scraped ones get the fresh verified facts
      const fresh =
        row.source === 'scraped'
          ? { event_date: u.event_date, registration_deadline: u.registration_deadline, quality_score: u.quality_score, location: u.location, is_online: u.is_online }
          : {};
      // Found again and passed validation: back to fresh, unless the admin hid it
      // or (manual items keep their own dates) its dates are no longer valid
      const eventDate = row.source === 'scraped' ? u.event_date : row.event_date;
      const deadline = row.source === 'scraped' ? u.registration_deadline : row.registration_deadline;
      const datesOk = (!eventDate || eventDate > today) && (!deadline || deadline >= today);
      const revive = (row.status === 'needs_check' || row.status === 'expired') && datesOk;
      if (revive) revived++;
      await supabaseAdmin
        .from('program_catalog')
        .update({
          ...fresh,
          last_seen_at: nowIso,
          verified_at: nowIso,
          verification_notes: u.verification_notes,
          ...(revive ? statusFields('fresh', `found again by search ${today}`, nowIso) : {}),
        })
        .eq('id', row.id);
    }
  );
  // Fresh items that came up in search again (skipped above): their window restarts
  const seenAgain = [...seenAgainIds];
  for (let i = 0; i < seenAgain.length; i += 200) {
    await supabaseAdmin.from('program_catalog').update({ last_seen_at: nowIso }).in('id', seenAgain.slice(i, i + 200));
  }

  // 6. Status: past events / deadlines → expired; not confirmed in its window → needs_check
  const lifecycle = await applyLifecycle(settings.catalog_fresh_days).catch((e) => {
    errors.push(`lifecycle: ${(e as Error).message}`);
    return null;
  });

  const recheck =
    Date.now() - startedAt < RECHECK_IF_ELAPSED_UNDER_MS
      ? await recheckExisting(onlyType, new Set(urls)).catch((e) => (errors.push(`recheck: ${(e as Error).message}`), null))
      : null;

  const result = {
    type: label,
    provider: provider || 'none',
    curator: llmUsed ? 'deepseek' : 'heuristic',
    queries: tasks.length,
    rawResults: seen.size,
    skippedKnown,
    seenAgain: seenAgain.length,
    candidates: candidateCount,
    kept: unique.length,
    inserted: toInsert.length,
    refreshed: existingByUrl.size,
    revived,
    rejected,
    lifecycle,
    recheck,
    errors: errors.slice(0, 10),
    durationMs: Date.now() - startedAt,
  };
  await supabaseAdmin
    .from('program_settings')
    .update({ last_scrape_at: nowIso, last_scrape_result: result })
    .eq('id', 1);
  return result;
}
