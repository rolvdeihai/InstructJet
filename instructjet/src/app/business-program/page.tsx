// app/business-program/page.tsx
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Fraunces, Inter } from 'next/font/google';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import LeadershipLanding from '@/components/LeadershipLanding';
import type { LeadershipLocale } from '@/lib/leadership-copy';
import { getProgramCheckout } from '@/lib/program/checkout';

const display = Fraunces({ subsets: ['latin'], variable: '--font-display' });
const body = Inter({ subsets: ['latin'], variable: '--font-body' });

type PageProps = { searchParams: Promise<{ lang?: string | string[] }> };

// Only Indonesian visitors may switch languages (?lang=); everyone else always
// gets the English page. No country header means local dev, so allow switching.
async function canSwitchLocale() {
  const country = (await headers()).get('x-vercel-ip-country');
  return !country || country === 'ID';
}

async function resolveLocale(searchParams: PageProps['searchParams']): Promise<LeadershipLocale> {
  if (!(await canSwitchLocale())) return 'en';
  const { lang } = await searchParams;
  if (lang === 'id' || lang === 'en') return lang;
  const country = (await headers()).get('x-vercel-ip-country');
  return country === 'ID' ? 'id' : 'en';
}

const METADATA: Record<LeadershipLocale, { title: string; description: string; ogTitle: string; ogDescription: string }> = {
  en: {
    title: 'Business Support Program – Grow Your Business With People Behind You',
    description:
      'InstructJet business support: we find volunteers and paid workers for you, send events matched to your business, help you reach investors or crowdfund, and connect you to a mutual promotion community, plus a basic website, clearer SOPs, Claude Cowork and InstructJet Premium. We learn together along the way. Only $10/week.',
    ogTitle: 'Business Support Program – InstructJet',
    ogDescription:
      'Volunteers and paid workers, events, investor help, community promotion and a website for your business, for $10/week.',
  },
  id: {
    title: 'Business Support Program – Dukungan Bisnis untuk UMKM yang Ingin Tumbuh',
    description:
      'Dukungan bisnis InstructJet: kami carikan relawan dan pekerja berbayar, acara yang cocok untuk bisnis Anda, bantuan investor dan crowdfunding, komunitas saling promosi, dan website dasar, ditambah SOP yang lebih rapi, Claude Cowork, dan InstructJet Premium. Sambil jalan, kita belajar bareng. Hanya Rp150.000.',
    ogTitle: 'Business Support Program – InstructJet',
    ogDescription:
      'Relawan dan pekerja berbayar, acara, bantuan investor, promosi komunitas, dan website untuk bisnis Anda selama 3 bulan, seharga Rp150.000.',
  },
};

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const m = METADATA[await resolveLocale(searchParams)];
  return {
    title: m.title,
    description: m.description,
    alternates: {
      canonical: 'https://instructjet.com/business-program',
      languages: {
        en: 'https://instructjet.com/business-program?lang=en',
        id: 'https://instructjet.com/business-program?lang=id',
      },
    },
    openGraph: {
      title: m.ogTitle,
      description: m.ogDescription,
      url: 'https://instructjet.com/business-program',
    },
  };
}

export default async function LeadershipPage({ searchParams }: PageProps) {
  const locale = await resolveLocale(searchParams);
  const checkout = locale === 'en' ? await getProgramCheckout() : null;
  const canSwitch = await canSwitchLocale();
  return (
    <div className={`${display.variable} ${body.variable} font-(family-name:--font-body)`}>
      <Navbar />
      <LeadershipLanding key={locale} locale={locale} checkout={checkout} canSwitch={canSwitch} />
      <Footer />
    </div>
  );
}
