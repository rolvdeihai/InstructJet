'use client';

// Business Support program landing page: an animated preview of the member
// area (/business-support). It mimics the real app sidebar and sections
// (Start here, Find helpers, Get investment, Ask us anything, Emails &
// community, Capstone) so visitors see what they get after joining.
// Example data is illustrative. English and Indonesian.

import { useState } from 'react';
import {
  AcademicCapIcon,
  BanknotesIcon,
  BuildingStorefrontIcon,
  ChatBubbleLeftRightIcon,
  DocumentTextIcon,
  EnvelopeIcon,
  FlagIcon,
  PhotoIcon,
  PlusCircleIcon,
  ShoppingCartIcon,
  Squares2X2Icon,
  UserGroupIcon,
} from '@heroicons/react/24/outline';
import type { LeadershipLocale } from '@/lib/leadership-copy';
import { typed, useAutoCarousel, useInView, usePrefersReducedMotion, useSceneSteps } from '@/components/landing/useSceneTimeline';

type SceneId = 'start' | 'helpers' | 'investment' | 'ask' | 'emails' | 'capstone';
const SCENE_ORDER: SceneId[] = ['start', 'ask', 'helpers', 'investment', 'emails', 'capstone'];
const DURATIONS = [8000, 9500, 9500, 8500, 8000, 8000];
const STEP_MS = 550;

const COPY = {
  en: {
    hint: 'Example member area. Hover to pause, or click a section.',
    nav: {
      dashboard: 'Dashboard', creator: 'Creator tools', create: 'Create Guide', guides: 'My Guides', submissions: 'Work Submissions', sell: 'Sell a Guide',
      program: 'Business Support', start: 'Start here', profile: 'Business profile', helpers: 'Find helpers', investment: 'Get investment', ask: 'Ask us anything', emails: 'Emails & community', capstone: 'Capstone',
    },
    captions: {
      start: { title: 'A clear first week', body: 'Four steps to get going: your business profile, our emails, the Discord community, and your first request.' },
      ask: { title: 'Ask for anything', body: 'Marketing, a website, permits, an SOP, a 1:1 call. Write it like a message; we reply by email and get it done.' },
      helpers: { title: 'Helpers, found for you', body: 'Pick a role or describe it. We find volunteers, interns or trained job seekers, and you choose who joins.' },
      investment: { title: 'A real path to funding', body: 'Tell us how much and what for. We match investor events, grants and loans, and give honest feedback on your pitch.' },
      emails: { title: 'Picks in your inbox every week', body: 'Events, lessons and promotion from other members, matched to your business profile.' },
      capstone: { title: 'Finish with proof', body: 'After 3 months, show what changed in your business, get your certificate and claim Claude Cowork.' },
    },
    start: {
      heroTitle: 'We work for your business.',
      heroBody: 'People, money, customers, a website, a permit, a second opinion: whatever you need, ask.',
      heroCta: 'Ask us for anything →',
      getting: 'Getting started',
      done: (n: number) => `${n} of 4 done`,
      steps: ['Tell us about your business', 'Find our emails (check Spam!)', 'Join the Discord community', 'Ask us for your first thing'],
    },
    ask: {
      topic: 'SOPs & operations',
      subject: 'Write an SOP for opening and closing the shop',
      message: 'Two staff open at 7am. They often forget the cash count and the fridge temperature log.',
      send: 'Send request',
      sent: 'Request sent',
      status: { pending: 'In progress', approved: 'Done' },
      reply: 'Reply from the InstructJet team',
      replyBody: 'Your opening & closing SOP is ready as an InstructJet guide, with a checklist your staff submit each morning. Link inside ↗',
    },
    helpers: {
      templates: ['Social media admin', 'Bookkeeper', 'Sales assistant'],
      role: 'Social media admin',
      detail: 'Post 3–4×/week on Instagram & TikTok · Part-time · Remote',
      request: 'Request a helper',
      found: 'We found 3 candidates',
      candidates: [
        { name: 'Dewi', note: 'Marketing student · Canva, Reels', tag: 'Volunteer' },
        { name: 'Arif', note: '2 years managing a café account', tag: 'Paid, part-time' },
        { name: 'Nadia', note: 'Trained in our job-seeker program', tag: 'Intern' },
      ],
      choose: 'Choose',
      chosen: 'Interview booked ✓',
    },
    investment: {
      types: ['Grant', 'Loan / debt', 'Equity', 'Not sure yet'],
      amount: 'Amount: $15,000 · for a second outlet',
      request: 'Request funding',
      matched: 'Matched for you',
      matches: [
        { title: 'Investor meetup: F&B founders', meta: 'Online · next Thursday' },
        { title: 'Small business growth grant', meta: 'Deadline in 3 weeks · we help you apply' },
        { title: 'Pitch review with a mentor', meta: '30-minute 1:1 call' },
      ],
    },
    emails: {
      inbox: 'Inbox',
      mails: [
        { from: 'InstructJet Business Support', subject: 'This week’s picks: 3 events near you', time: 'Mon' },
        { from: 'InstructJet Business Support', subject: 'Lesson: delegating without micromanaging', time: 'Wed' },
        { from: 'Community', subject: '2 members shared your new menu with their customers', time: 'Thu' },
        { from: 'InstructJet Business Support', subject: 'Your helper request: 3 candidates found', time: 'Fri' },
      ],
    },
    capstone: {
      months: ['Month 1', 'Month 2', 'Month 3'],
      milestones: ['Profile, SOPs and first helper', 'Events, promotion and funding steps', 'Capstone: what changed in your business'],
      cert: 'Business Support Program certificate',
      certName: 'Awarded to: Rina’s Bakery',
      claude: 'Claude Cowork claimed ✓',
    },
  },
  id: {
    hint: 'Contoh area member. Arahkan kursor untuk berhenti, atau klik salah satu bagian.',
    nav: {
      dashboard: 'Dasbor', creator: 'Alat kreator', create: 'Buat Panduan', guides: 'Panduan Saya', submissions: 'Kiriman Kerja', sell: 'Jual Panduan',
      program: 'Business Support', start: 'Mulai di sini', profile: 'Profil bisnis', helpers: 'Cari tenaga bantu', investment: 'Dapatkan investasi', ask: 'Tanya apa saja', emails: 'Email & komunitas', capstone: 'Capstone',
    },
    captions: {
      start: { title: 'Minggu pertama yang jelas', body: 'Empat langkah untuk mulai: profil bisnis, email dari kami, komunitas Discord, dan permintaan pertama Anda.' },
      ask: { title: 'Minta apa saja', body: 'Pemasaran, website, perizinan, SOP, sesi 1:1. Tulis seperti pesan biasa; kami balas lewat email dan kerjakan.' },
      helpers: { title: 'Tenaga bantu, kami carikan', body: 'Pilih peran atau jelaskan kebutuhan Anda. Kami carikan relawan, magang atau pencari kerja terlatih, Anda yang memilih.' },
      investment: { title: 'Jalan nyata menuju pendanaan', body: 'Sebutkan berapa dan untuk apa. Kami cocokkan dengan acara investor, hibah dan pinjaman, plus masukan jujur untuk pitch Anda.' },
      emails: { title: 'Rekomendasi tiap minggu di inbox', body: 'Acara, materi belajar dan promosi dari member lain, sesuai profil bisnis Anda.' },
      capstone: { title: 'Selesai dengan bukti', body: 'Setelah 3 bulan, tunjukkan perubahan di bisnis Anda, dapatkan sertifikat dan klaim Claude Cowork.' },
    },
    start: {
      heroTitle: 'Kami bekerja untuk bisnis Anda.',
      heroBody: 'Orang, modal, pelanggan, website, izin, pendapat kedua: apa pun kebutuhan Anda, tanyakan saja.',
      heroCta: 'Minta apa saja →',
      getting: 'Langkah awal',
      done: (n: number) => `${n} dari 4 selesai`,
      steps: ['Ceritakan tentang bisnis Anda', 'Temukan email kami (cek Spam!)', 'Gabung komunitas Discord', 'Ajukan permintaan pertama'],
    },
    ask: {
      topic: 'SOP & operasional',
      subject: 'Buatkan SOP buka dan tutup toko',
      message: 'Dua staf buka jam 7 pagi. Mereka sering lupa hitung kas dan catat suhu kulkas.',
      send: 'Kirim permintaan',
      sent: 'Permintaan terkirim',
      status: { pending: 'Sedang dikerjakan', approved: 'Selesai' },
      reply: 'Balasan dari tim InstructJet',
      replyBody: 'SOP buka & tutup toko Anda sudah jadi sebagai panduan InstructJet, lengkap dengan checklist yang dikirim staf tiap pagi. Tautan di dalam ↗',
    },
    helpers: {
      templates: ['Admin media sosial', 'Pembukuan', 'Asisten penjualan'],
      role: 'Admin media sosial',
      detail: 'Posting 3–4×/minggu di Instagram & TikTok · Paruh waktu · Remote',
      request: 'Ajukan tenaga bantu',
      found: 'Kami menemukan 3 kandidat',
      candidates: [
        { name: 'Dewi', note: 'Mahasiswi pemasaran · Canva, Reels', tag: 'Relawan' },
        { name: 'Arif', note: '2 tahun kelola akun kafe', tag: 'Dibayar, paruh waktu' },
        { name: 'Nadia', note: 'Lulusan program pencari kerja kami', tag: 'Magang' },
      ],
      choose: 'Pilih',
      chosen: 'Jadwal wawancara ✓',
    },
    investment: {
      types: ['Hibah', 'Pinjaman', 'Ekuitas', 'Belum tahu'],
      amount: 'Jumlah: Rp 250 juta · untuk cabang kedua',
      request: 'Ajukan pendanaan',
      matched: 'Cocok untuk Anda',
      matches: [
        { title: 'Temu investor: founder F&B', meta: 'Online · Kamis depan' },
        { title: 'Hibah pengembangan UMKM', meta: 'Tenggat 3 minggu lagi · kami bantu daftar' },
        { title: 'Review pitch dengan mentor', meta: 'Sesi 1:1, 30 menit' },
      ],
    },
    emails: {
      inbox: 'Kotak masuk',
      mails: [
        { from: 'InstructJet Business Support', subject: 'Rekomendasi minggu ini: 3 acara di dekat Anda', time: 'Sen' },
        { from: 'InstructJet Business Support', subject: 'Materi: mendelegasikan tanpa micromanage', time: 'Rab' },
        { from: 'Komunitas', subject: '2 member membagikan menu baru Anda ke pelanggan mereka', time: 'Kam' },
        { from: 'InstructJet Business Support', subject: 'Permintaan tenaga bantu: 3 kandidat ditemukan', time: 'Jum' },
      ],
    },
    capstone: {
      months: ['Bulan 1', 'Bulan 2', 'Bulan 3'],
      milestones: ['Profil, SOP dan tenaga bantu pertama', 'Acara, promosi dan langkah pendanaan', 'Capstone: apa yang berubah di bisnis Anda'],
      cert: 'Sertifikat Business Support Program',
      certName: 'Diberikan kepada: Toko Roti Rina',
      claude: 'Claude Cowork diklaim ✓',
    },
  },
} as const;

type Copy = (typeof COPY)[LeadershipLocale];

const SECTION_ICONS = {
  start: FlagIcon, profile: BuildingStorefrontIcon, helpers: UserGroupIcon, investment: BanknotesIcon,
  ask: ChatBubbleLeftRightIcon, emails: EnvelopeIcon, capstone: AcademicCapIcon,
};

export default function MemberAreaPreview({ locale }: { locale: LeadershipLocale }) {
  const t = COPY[locale];
  const reduced = usePrefersReducedMotion();
  const [ref, inView] = useInView<HTMLDivElement>();
  const [hovered, setHovered] = useState(false);
  const { index, setIndex, progress } = useAutoCarousel(DURATIONS, hovered || !inView || reduced);
  const step = useSceneSteps(index, STEP_MS, 16, inView, reduced);
  const active = SCENE_ORDER[index];
  const caption = t.captions[active];

  return (
    <div ref={ref} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-300/50">
        {/* Browser bar */}
        <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
          <span className="h-3 w-3 rounded-full bg-red-300" />
          <span className="h-3 w-3 rounded-full bg-amber-300" />
          <span className="h-3 w-3 rounded-full bg-green-300" />
          <span className="ml-3 truncate rounded-md bg-white px-3 py-0.5 text-xs text-slate-500 ring-1 ring-slate-200">
            instructjet.com/business-support{active === 'start' ? '' : `?tab=${active}`}
          </span>
        </div>

        <div className="flex h-[460px]">
          {/* Sidebar (same structure as the real app sidebar) */}
          <aside className="hidden w-56 shrink-0 border-r border-slate-100 bg-white p-3 text-sm md:block">
            <SideItem icon={Squares2X2Icon} label={t.nav.dashboard} />
            <p className="mt-3 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{t.nav.creator}</p>
            <SideItem icon={PlusCircleIcon} label={t.nav.create} />
            <SideItem icon={DocumentTextIcon} label={t.nav.guides} />
            <SideItem icon={PhotoIcon} label={t.nav.submissions} />
            <SideItem icon={ShoppingCartIcon} label={t.nav.sell} />
            <p className="mt-3 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-amber-600">{t.nav.program}</p>
            {(['start', 'profile', 'helpers', 'investment', 'ask', 'emails', 'capstone'] as const).map((id) => {
              const sceneIndex = SCENE_ORDER.indexOf(id as SceneId);
              return (
                <SideItem
                  key={id}
                  icon={SECTION_ICONS[id]}
                  label={t.nav[id]}
                  active={id === active}
                  progress={id === active && !reduced ? progress : undefined}
                  onClick={sceneIndex >= 0 ? () => setIndex(sceneIndex) : undefined}
                />
              );
            })}
          </aside>

          {/* Section */}
          <div className="min-w-0 flex-1 overflow-hidden bg-slate-50/60 p-4 sm:p-5">
            <div key={active} className="h-full animate-[fadeIn_0.4s_ease-out]">
              {active === 'start' && <StartScene t={t} step={step} />}
              {active === 'ask' && <AskScene t={t} step={step} />}
              {active === 'helpers' && <HelpersScene t={t} step={step} />}
              {active === 'investment' && <InvestmentScene t={t} step={step} />}
              {active === 'emails' && <EmailsScene t={t} step={step} />}
              {active === 'capstone' && <CapstoneScene t={t} step={step} />}
            </div>
          </div>
        </div>
      </div>

      {/* Caption + phone switcher */}
      <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-xl font-semibold text-slate-900">{caption.title}</h3>
          <p className="mt-1 max-w-2xl text-slate-600">{caption.body}</p>
          <p className="mt-2 text-xs text-slate-400">{t.hint}</p>
        </div>
        <div className="flex flex-wrap gap-1.5 md:hidden">
          {SCENE_ORDER.map((id, i) => (
            <button
              key={id}
              onClick={() => setIndex(i)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${i === index ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}
            >
              {t.nav[id]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Pieces ──────────────────────────────────────────────────────────────

function SideItem({
  icon: Icon, label, active = false, progress, onClick,
}: { icon: typeof FlagIcon; label: string; active?: boolean; progress?: number; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`relative flex w-full items-center gap-3 overflow-hidden rounded-lg px-2.5 py-1.5 text-left font-medium transition ${
        active ? 'bg-primary-50 text-primary-700' : 'text-slate-600'
      } ${onClick && !active ? 'hover:bg-slate-100' : ''} ${!onClick ? 'cursor-default' : ''}`}
    >
      <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-primary-600' : 'text-slate-400'}`} />
      <span className="truncate text-[13px]">{label}</span>
      {progress !== undefined && <span className="absolute bottom-0 left-0 h-0.5 bg-primary-400" style={{ width: `${progress * 100}%` }} />}
    </button>
  );
}

function Show({ when, children, className = '' }: { when: boolean; children: React.ReactNode; className?: string }) {
  return (
    <div className={`transition-all duration-500 ${when ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0'} ${className}`}>
      {children}
    </div>
  );
}

const card = 'rounded-xl border border-slate-200 bg-white p-4 shadow-sm';

function StartScene({ t, step }: { t: Copy; step: number }) {
  const done = Math.min(4, Math.max(0, Math.floor((step - 3) / 2)));
  return (
    <div className="space-y-3">
      <div className="rounded-xl bg-slate-950 p-4 text-white">
        <p className="text-lg font-bold">{t.start.heroTitle}</p>
        <p className="mt-1 text-xs text-slate-300">{t.start.heroBody}</p>
        <span className="mt-3 inline-block rounded-full bg-amber-300 px-4 py-1.5 text-xs font-semibold text-slate-950">{t.start.heroCta}</span>
      </div>
      <div className={card}>
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-slate-900">{t.start.getting}</p>
          <p className="text-xs text-slate-500">{t.start.done(done)}</p>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-primary-600 transition-all duration-500" style={{ width: `${(done / 4) * 100}%` }} />
        </div>
        <ol className="mt-3 space-y-2">
          {t.start.steps.map((s, i) => (
            <li key={s} className="flex items-center gap-3 rounded-lg border border-slate-100 px-3 py-2">
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold transition ${i < done ? 'bg-green-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                {i < done ? '✓' : i + 1}
              </span>
              <span className={`text-sm transition ${i < done ? 'text-slate-400 line-through' : 'text-slate-800'}`}>{s}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function AskScene({ t, step }: { t: Copy; step: number }) {
  const sent = step >= 9;
  const done = step >= 12;
  return (
    <div className="space-y-3">
      <div className={card}>
        <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700">{t.ask.topic}</span>
        <p className="mt-3 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-900">{typed(t.ask.subject, step, 1, 14) || ' '}</p>
        <p className="mt-2 min-h-[3.5rem] rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600">{typed(t.ask.message, step, 4, 24)}</p>
        <div className="mt-3 flex justify-end">
          <span className={`rounded-full px-4 py-1.5 text-xs font-semibold text-white transition ${sent ? 'bg-green-600' : 'bg-slate-900'}`}>
            {sent ? `${t.ask.sent} ✓` : t.ask.send}
          </span>
        </div>
      </div>
      <Show when={sent} className={card}>
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-slate-900">{t.ask.subject}</p>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${done ? 'bg-green-100 text-green-800' : 'bg-blue-100 text-blue-800'}`}>
            {done ? t.ask.status.approved : t.ask.status.pending}
          </span>
        </div>
      </Show>
      <Show when={step >= 13} className="rounded-xl border-l-4 border-amber-400 bg-amber-50 p-4">
        <p className="text-xs font-semibold text-amber-800">📧 {t.ask.reply}</p>
        <p className="mt-1 text-sm text-slate-700">{t.ask.replyBody}</p>
      </Show>
    </div>
  );
}

function HelpersScene({ t, step }: { t: Copy; step: number }) {
  const requested = step >= 5;
  return (
    <div className="space-y-3">
      <div className={card}>
        <div className="flex flex-wrap gap-2">
          {t.helpers.templates.map((tpl, i) => (
            <span key={tpl} className={`rounded-full px-3 py-1 text-xs font-medium transition ${i === 0 && step >= 2 ? 'bg-primary-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
              {tpl}
            </span>
          ))}
        </div>
        <Show when={step >= 3} className="mt-3">
          <p className="text-sm font-semibold text-slate-900">{t.helpers.role}</p>
          <p className="text-xs text-slate-500">{t.helpers.detail}</p>
        </Show>
        <div className="mt-3 flex justify-end">
          <span className={`rounded-full px-4 py-1.5 text-xs font-semibold text-white transition ${requested ? 'bg-green-600' : 'bg-slate-900'}`}>
            {requested ? '✓' : t.helpers.request}
          </span>
        </div>
      </div>
      <Show when={step >= 7}>
        <p className="mb-2 text-sm font-semibold text-slate-900">🎉 {t.helpers.found}</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {t.helpers.candidates.map((c, i) => (
            <div key={c.name} className={`${card} p-3 transition-all duration-500 ${step >= 8 + i ? 'opacity-100' : 'opacity-0'} ${i === 1 && step >= 13 ? 'ring-2 ring-green-400' : ''}`}>
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-sm font-bold text-slate-600">{c.name[0]}</span>
                <p className="text-sm font-semibold text-slate-900">{c.name}</p>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">{c.note}</p>
              <div className="mt-2 flex items-center justify-between">
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">{c.tag}</span>
                <span className="text-[11px] font-semibold text-primary-700">{i === 1 && step >= 13 ? t.helpers.chosen : t.helpers.choose}</span>
              </div>
            </div>
          ))}
        </div>
      </Show>
    </div>
  );
}

function InvestmentScene({ t, step }: { t: Copy; step: number }) {
  return (
    <div className="space-y-3">
      <div className={card}>
        <div className="flex flex-wrap gap-2">
          {t.investment.types.map((type, i) => (
            <span key={type} className={`rounded-full px-3 py-1 text-xs font-medium transition ${i === 0 && step >= 2 ? 'bg-primary-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
              {type}
            </span>
          ))}
        </div>
        <Show when={step >= 3} className="mt-3 text-sm text-slate-700">{t.investment.amount}</Show>
        <div className="mt-3 flex justify-end">
          <span className={`rounded-full px-4 py-1.5 text-xs font-semibold text-white transition ${step >= 5 ? 'bg-green-600' : 'bg-slate-900'}`}>
            {step >= 5 ? '✓' : t.investment.request}
          </span>
        </div>
      </div>
      <Show when={step >= 7} className={card}>
        <p className="text-sm font-semibold text-slate-900">💸 {t.investment.matched}</p>
        <ul className="mt-2 space-y-2">
          {t.investment.matches.map((m, i) => (
            <li key={m.title} className={`flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 transition-opacity duration-500 ${step >= 8 + i * 2 ? 'opacity-100' : 'opacity-0'}`}>
              <div>
                <p className="text-sm font-medium text-slate-900">{m.title}</p>
                <p className="text-xs text-slate-500">{m.meta}</p>
              </div>
              <span className="text-primary-600">→</span>
            </li>
          ))}
        </ul>
      </Show>
    </div>
  );
}

function EmailsScene({ t, step }: { t: Copy; step: number }) {
  return (
    <div className={`${card} h-full`}>
      <p className="text-sm font-semibold text-slate-900">📥 {t.emails.inbox}</p>
      <ul className="mt-3 divide-y divide-slate-100">
        {t.emails.mails.map((m, i) => {
          const visible = step >= 1 + i * 3;
          const unread = step < 3 + i * 3;
          return (
            <li key={m.subject} className={`flex items-start gap-3 py-3 transition-all duration-500 ${visible ? 'translate-x-0 opacity-100' : '-translate-x-3 opacity-0'}`}>
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${unread ? 'bg-primary-500' : 'bg-transparent'}`} />
              <div className="min-w-0 flex-1">
                <p className="text-xs text-slate-500">{m.from}</p>
                <p className={`truncate text-sm ${unread ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>{m.subject}</p>
              </div>
              <span className="text-xs text-slate-400">{m.time}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function CapstoneScene({ t, step }: { t: Copy; step: number }) {
  const month = Math.min(3, Math.floor(step / 3));
  return (
    <div className="space-y-3">
      <div className={card}>
        <div className="grid grid-cols-3 gap-2">
          {t.capstone.months.map((m, i) => (
            <div key={m} className={`rounded-lg p-2.5 transition ${i < month ? 'bg-green-50 ring-1 ring-green-200' : 'bg-slate-50'}`}>
              <p className="text-xs font-semibold text-slate-900">{i < month ? '✓ ' : ''}{m}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">{t.capstone.milestones[i]}</p>
            </div>
          ))}
        </div>
      </div>
      <Show when={step >= 10} className="rounded-xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 to-white p-5 text-center">
        <p className="text-3xl">🎓</p>
        <p className="mt-1 font-semibold text-slate-900">{t.capstone.cert}</p>
        <p className="text-xs text-slate-500">{t.capstone.certName}</p>
        <Show when={step >= 12} className="mt-3 inline-block rounded-full bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white">
          {t.capstone.claude}
        </Show>
      </Show>
    </div>
  );
}
