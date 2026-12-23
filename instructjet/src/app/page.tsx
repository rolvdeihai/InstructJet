'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useAuth } from '@/contexts/AuthContext';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import FlowSimulation from '@/components/landing/FlowSimulation';
import LeaderQuiz from '@/components/landing/LeaderQuiz';
import CostAnchor from '@/components/landing/CostAnchor';
import ExploreEarnSimulation from '@/components/landing/ExploreEarnSimulation';
import { ChallengeTimeLeft, CountdownBlocks, openChallengePopup } from '@/components/landing/ChallengeCountdown';

const GALLUP_SOURCE = 'https://ground.news/article/in-the-rapidly-shifting-world-of-work-many-employees-are-unclear-whats-expected-of-them';

const PAINS = [
  {
    icon: '🧠',
    pain: 'Your instructions live in your head',
    painBody: 'Every task works only when you explain it yourself. New hires shadow you for weeks, and quality depends on who is on shift.',
    fix: 'Describe the task once; the AI writes a step-by-step SOP with a flowchart and asks what you forgot.',
    outcome: 'New hires do it right from day one',
  },
  {
    icon: '🔁',
    pain: 'The same questions, all day',
    painBody: '“Where is…?” “What if…?” Each one is small, but together they eat your focus and your evenings.',
    fix: 'Your team asks the guide instead. The AI answers from your SOP, around the clock, without needing you.',
    outcome: 'Your time back, without leaving people stuck',
  },
  {
    icon: '🕳️',
    pain: 'Mistakes show up at the very end',
    painBody: 'You only see the result when it is too late to fix cheaply, so you end up redoing the work yourself.',
    fix: 'Workers submit photos, documents or a video; the AI scores it against the SOP and points to the exact step that went wrong.',
    outcome: 'Problems caught early, consistent quality',
  },
  {
    icon: '🔇',
    pain: 'Nobody tells you what is unclear',
    painBody: 'People guess rather than admit they are confused. The same mistake repeats, and no one knows which step causes it.',
    fix: 'Questions and submissions become team insights, and the AI proposes SOP edits you approve with one click.',
    outcome: 'Instructions that get clearer every week',
  },
];

export default function Home() {
  const { user, loading: authLoading } = useAuth();
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    setIsVisible(true);
  }, []);

  const handleSubscription = async () => {
    if (!user) return;
    setCheckoutLoading(true);
    try {
      const res = await fetch('/api/paddle/create-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          priceId: process.env.NEXT_PUBLIC_PADDLE_SUBSCRIPTION_PRICE_ID,
        }),
      });
      const data = await res.json();
      if (data.checkout_url) {
        window.location.href = data.checkout_url;
      } else {
        throw new Error('No checkout URL returned');
      }
    } catch (error) {
      alert('Failed to start subscription. Please try again.');
      console.error(error);
    } finally {
      setCheckoutLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-white">
      <Navbar />

      {/* ─── HERO ─────────────────────────────────────────────────────── */}
      <section className="relative pt-32 pb-20 px-6 overflow-hidden bg-gradient-to-br from-primary-600 via-blue-700 to-primary-800">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-white rounded-full blur-3xl animate-pulse" />
          <div className="absolute bottom-0 right-1/4 w-72 h-72 bg-amber-300 rounded-full blur-3xl animate-pulse delay-1000" />
        </div>
        <div className="max-w-5xl mx-auto text-center relative z-10">
          <div className={`transition-all duration-1000 ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10'}`}>
            <button
              type="button"
              onClick={openChallengePopup}
              className="inline-flex items-center gap-2 bg-amber-300 text-gray-900 px-4 py-1.5 rounded-full text-sm font-semibold tracking-wide mb-6 hover:bg-amber-200 transition"
            >
              🏆 This week&apos;s Guide Creator Challenge closes in <ChallengeTimeLeft className="font-bold" /> →
            </button>
            <h1 className="text-5xl sm:text-6xl md:text-7xl font-extrabold leading-tight text-white mb-6">
              Stop guessing.
              <span className="block text-amber-200">Start guiding.</span>
            </h1>
            <p className="text-xl sm:text-2xl text-blue-100 max-w-3xl mx-auto mb-8">
              Turn what&apos;s in your head into clear SOPs your team can follow, check their work with AI,
              and see exactly where instructions break, so every week they get clearer.
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <Link
                href="/signup"
                className="bg-white text-primary-700 px-8 py-3 rounded-full font-bold text-lg hover:shadow-xl transition transform hover:scale-105"
              >
                🚀 Start Free Trial
              </Link>
              <Link
                href="#how-it-works"
                className="bg-white/20 backdrop-blur-sm text-white px-8 py-3 rounded-full font-bold text-lg hover:bg-white/30 transition"
              >
                See How It Works
              </Link>
              <Link
                href="#leader-challenge"
                className="border-2 border-white/60 text-white px-8 py-3 rounded-full font-bold text-lg hover:bg-white/10 transition"
              >
                🧭 Test your leadership
              </Link>
            </div>
            <p className="mt-6 text-sm text-blue-200 opacity-80">
              No credit card required · Free tier available · 7‑day premium trial
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-6 text-sm text-blue-200/80">
              <span>✨ Explore community guides</span>
              <span>💰 Sell your expertise</span>
              <span>📊 AI‑powered feedback</span>
            </div>
          </div>
        </div>
        <div className="absolute bottom-0 left-0 right-0">
          <svg viewBox="0 0 1440 120" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full">
            <path d="M0 40L60 46.7C120 53.3 240 66.7 360 66.7C480 66.7 600 53.3 720 46.7C840 40 960 40 1080 46.7C1200 53.3 1320 66.7 1380 73.3L1440 80V120H0V40Z" fill="white" />
          </svg>
        </div>
      </section>

      {/* ─── PAIN → FIX → OUTCOME ───────────────────────────────────── */}
      <section id="pain-points" className="py-20 px-6 bg-white">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-12">
            <span className="text-primary-600 font-semibold text-sm uppercase tracking-wider">The Problem</span>
            <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mt-2 mb-4">
              Your team isn&apos;t the problem. Your instructions are.
            </h2>
            <p className="text-xl text-gray-600 max-w-3xl mx-auto">
              Only <strong className="text-gray-900">46% of employees</strong> strongly agree they know what is expected of them at work.{' '}
              <a href={GALLUP_SOURCE} target="_blank" rel="noopener noreferrer" className="text-sm text-gray-400 underline hover:text-gray-600">
                Gallup, Nov 2021
              </a>
            </p>
          </div>
          <div className="space-y-4">
            {PAINS.map((p) => (
              <div key={p.pain} className="grid overflow-hidden rounded-2xl border border-gray-200 md:grid-cols-3">
                <div className="bg-red-50/70 p-6">
                  <p className="text-xs font-semibold uppercase tracking-wider text-red-500">Today</p>
                  <h3 className="mt-1 text-lg font-bold text-gray-900">{p.icon} {p.pain}</h3>
                  <p className="mt-2 text-sm text-gray-600">{p.painBody}</p>
                </div>
                <div className="bg-white p-6">
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary-600">How InstructJet fixes it</p>
                  <p className="mt-2 text-gray-700">{p.fix}</p>
                </div>
                <div className="flex items-center bg-green-50/70 p-6">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-green-600">What you get</p>
                    <p className="mt-1 text-lg font-bold text-gray-900">✓ {p.outcome}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── HOW IT WORKS: THE LOOP (animated) ───────────────────────── */}
      <section id="how-it-works" className="py-20 px-6 bg-gray-50">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-10">
            <span className="text-primary-600 font-semibold text-sm uppercase tracking-wider">How it works</span>
            <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mt-2 mb-4">
              One loop that makes communication better every week
            </h2>
            <p className="text-xl text-gray-600 max-w-3xl mx-auto">
              Create the SOP, share it, check the work, learn where people get stuck, and improve it. Watch one guide go through the loop.
            </p>
          </div>
          <FlowSimulation />
        </div>
      </section>

      {/* ─── LEADER CHALLENGE (quiz) ─────────────────────────────────── */}
      <section id="leader-challenge" className="py-20 px-6 bg-gradient-to-b from-white to-primary-50/40">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-10">
            <span className="text-primary-600 font-semibold text-sm uppercase tracking-wider">Leadership challenge</span>
            <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mt-2 mb-4">
              How clear are your instructions, really?
            </h2>
            <p className="text-xl text-gray-600">
              Most leaders think their instructions are clear. Their team often disagrees. Find out where you stand.
            </p>
          </div>
          <LeaderQuiz />
        </div>
      </section>

      {/* ─── COST ANCHOR ─────────────────────────────────────────────── */}
      <section id="cost" className="py-20 px-6 bg-white">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-12">
            <span className="text-primary-600 font-semibold text-sm uppercase tracking-wider">What clarity costs</span>
            <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mt-2 mb-4">
              Unclear instructions are the most expensive option
            </h2>
            <p className="text-xl text-gray-600 max-w-2xl mx-auto">
              Move the sliders to see what re-explaining costs you today.
            </p>
          </div>
          <CostAnchor />
        </div>
      </section>

      {/* ─── FEATURES ────────────────────────────────────────────────── */}
      <section className="py-20 px-6 bg-white">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-16">
            <span className="text-primary-600 font-semibold text-sm uppercase tracking-wider">Features</span>
            <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mt-2 mb-4">
              Built for real‑world teams
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                icon: '🤖',
                title: 'AI Guide Generation',
                desc: 'Generate comprehensive, structured guides in minutes – not hours.',
                highlight: 'Saves 80% of drafting time',
              },
              {
                icon: '💬',
                title: 'Worker Chat & AI Help',
                desc: 'Workers can ask questions and get instant AI support without interrupting you.',
                highlight: 'Reduces support tickets by 60%',
              },
              {
                icon: '📊',
                title: 'AI Scoring & Feedback',
                desc: 'Automatically evaluate submissions against your criteria – consistent and fair.',
                highlight: '70% faster review cycles',
              },
              {
                icon: '🔗',
                title: 'Shareable Links',
                desc: 'Every guide gets a unique, permanent link – perfect for emails, LMS, or Slack.',
                highlight: 'Zero friction sharing',
              },
              {
                icon: '🎯',
                title: 'Editable & Iterative',
                desc: 'Refine the guide as you learn – the AI adapts to your feedback.',
                highlight: 'Continuous improvement',
              },
              {
                icon: '💰',
                title: 'Fair Token System',
                desc: 'Pay only what you use with monthly subscriptions or one‑time token packs.',
                highlight: 'No hidden fees',
              },
            ].map((feature, idx) => (
              <div
                key={idx}
                className="group bg-gray-50 hover:bg-white rounded-2xl p-8 shadow-sm hover:shadow-xl transition-all duration-300 border border-transparent hover:border-primary-200"
              >
                <div className="text-4xl mb-4 group-hover:scale-110 transition-transform duration-300">{feature.icon}</div>
                <h3 className="text-xl font-bold text-gray-800 mb-2">{feature.title}</h3>
                <p className="text-gray-600">{feature.desc}</p>
                <div className="mt-4 text-xs font-semibold text-primary-600 bg-primary-50 inline-block px-3 py-1 rounded-full">
                  ⚡ {feature.highlight}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── STATISTICS ────────────────────────────────────────────── */}
      <section className="py-16 px-6 bg-primary-700 text-white">
        <div className="max-w-6xl mx-auto">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
            <div>
              <div className="text-4xl font-extrabold">500+</div>
              <div className="text-sm opacity-80 mt-1">Active Teams</div>
            </div>
            <div>
              <div className="text-4xl font-extrabold">2,400+</div>
              <div className="text-sm opacity-80 mt-1">Guides Created</div>
            </div>
            <div>
              <div className="text-4xl font-extrabold">94%</div>
              <div className="text-sm opacity-80 mt-1">Worker Satisfaction</div>
            </div>
            <div>
              <div className="text-4xl font-extrabold">4.9★</div>
              <div className="text-sm opacity-80 mt-1">Average Rating</div>
            </div>
          </div>
        </div>
      </section>

      {/* ─── TESTIMONIALS ───────────────────────────────────────────── */}
      <section className="py-20 px-6 bg-gray-50">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-16">
            <span className="text-primary-600 font-semibold text-sm uppercase tracking-wider">Testimonials</span>
            <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mt-2 mb-4">
              What our users say
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="bg-white rounded-2xl p-8 shadow-md hover:shadow-xl transition">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 rounded-full bg-primary-100 flex items-center justify-center text-xl font-bold text-primary-600">JD</div>
                <div>
                  <div className="font-bold text-gray-800">Jessica Diaz</div>
                  <div className="text-sm text-gray-500">Team Lead, DesignOps</div>
                </div>
              </div>
              <p className="text-gray-600 italic">“InstructJet cut our onboarding time by half. New hires now follow clear guides without constantly interrupting senior staff – a game changer.”</p>
              <div className="mt-4 text-amber-400 text-sm">★★★★★</div>
            </div>
            <div className="bg-white rounded-2xl p-8 shadow-md hover:shadow-xl transition">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 rounded-full bg-primary-100 flex items-center justify-center text-xl font-bold text-primary-600">MC</div>
                <div>
                  <div className="font-bold text-gray-800">Mark Chen</div>
                  <div className="text-sm text-gray-500">Product Manager, SaaS</div>
                </div>
              </div>
              <p className="text-gray-600 italic">“I used to spend hours clarifying requirements. Now I just generate a guide and share it. The AI feedback on worker submissions is incredible.”</p>
              <div className="mt-4 text-amber-400 text-sm">★★★★★</div>
            </div>
            <div className="bg-white rounded-2xl p-8 shadow-md hover:shadow-xl transition">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 rounded-full bg-primary-100 flex items-center justify-center text-xl font-bold text-primary-600">AT</div>
                <div>
                  <div className="font-bold text-gray-800">Aisha Thompson</div>
                  <div className="text-sm text-gray-500">Education Program Manager</div>
                </div>
              </div>
              <p className="text-gray-600 italic">“Students love the clarity of the guides. The token system means I only pay for what I use – perfect for our variable class sizes.”</p>
              <div className="mt-4 text-amber-400 text-sm">★★★★★</div>
            </div>
          </div>
        </div>
      </section>

      {/* ─── WEEKLY CHALLENGE (urgency) ──────────────────────────────── */}
      <section id="challenge" className="py-20 px-6 bg-gradient-to-r from-amber-500 to-orange-600">
        <div className="max-w-6xl mx-auto grid gap-10 md:grid-cols-2 md:items-center">
          <div className="text-white">
            <span className="inline-block rounded-full bg-white/20 px-3 py-1 text-sm font-semibold">🏆 Guide Creator Challenge</span>
            <h2 className="mt-4 text-3xl sm:text-4xl font-bold">Turn one messy task into a clear guide this week, and get rewarded.</h2>
            <p className="mt-4 text-lg text-white/90">
              Pick the task your team gets wrong most often and make it simple to follow. Finish the steps and you get a
              certificate, bonus tokens and a random bonus prize: an e-book, a webinar seat, extra tokens or a voucher.
            </p>
            <ol className="mt-4 grid gap-1 text-sm text-white/90 sm:grid-cols-2">
              <li>1. Deposit $5 (fully withdrawable)</li>
              <li>2. Create a guide with the AI</li>
              <li>3. List it for sale</li>
              <li>4. Submit it before Sunday</li>
            </ol>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={openChallengePopup}
                className="rounded-full bg-white px-7 py-3 font-bold text-orange-700 shadow-lg transition hover:scale-105"
              >
                Join this week&apos;s challenge →
              </button>
              <Link href="/create" className="rounded-full border-2 border-white/70 px-7 py-3 font-bold text-white hover:bg-white/10">
                Start a guide
              </Link>
            </div>
          </div>
          <div className="flex flex-col items-start gap-3 md:items-end">
            <p className="text-sm font-semibold uppercase tracking-wider text-white/80">This week closes in</p>
            <CountdownBlocks />
            <p className="text-sm text-white/80">This week&apos;s round closes Sunday night. One entry per week.</p>
          </div>
        </div>
      </section>

      {/* ─── BUSINESS SUPPORT PROGRAM ────────────────────────────────── */}
      <section className="py-20 px-6 bg-slate-950 text-white">
        <div className="max-w-6xl mx-auto grid gap-10 lg:grid-cols-2 lg:items-center">
          <div>
            <span className="text-amber-300 font-semibold text-sm uppercase tracking-wider">Business Support Program</span>
            <h2 className="mt-2 text-3xl sm:text-4xl font-bold">Want people behind you, not just software?</h2>
            <p className="mt-4 text-lg text-slate-300">
              For small business owners who are tired of doing everything alone. We find helpers, send you events, help you reach investors,
              and turn your messy procedures into clear SOPs, together with you.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Link href="/business-program" className="rounded-full bg-amber-300 px-7 py-3 font-bold text-slate-950 hover:bg-amber-200">
                See the program →
              </Link>
              <span className="text-sm text-slate-400">$10/week · includes InstructJet Premium</span>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { icon: '🙋', title: 'Helpers found for you', body: 'Volunteers, interns or trained job seekers. You choose who joins.' },
              { icon: '📅', title: 'Events every week', body: 'Networking, investor meetups and bazaars matched to your business.' },
              { icon: '💸', title: 'Investment help', body: 'Pitch feedback, investor events, grants and crowdfunding.' },
              { icon: '📣', title: 'Mutual promotion', body: 'Members promote each other to their own customers.' },
              { icon: '🌐', title: 'A basic website', body: 'Get found online without a design bill.' },
              { icon: '🤝', title: '1:1 help & clearer SOPs', body: 'Work through your real problems, with Claude Cowork included.' },
            ].map((f) => (
              <div key={f.title} className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
                <p className="font-semibold">{f.icon} {f.title}</p>
                <p className="mt-1 text-sm text-slate-400">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── EXPLORE & EARN (animated) ────────────────────────────────── */}
      <section id="explore-earn" className="py-20 px-6 bg-white">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-12">
            <span className="text-primary-600 font-semibold text-sm uppercase tracking-wider">Community</span>
            <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mt-2 mb-4">
              Learn from other teams&apos; SOPs, and earn from yours
            </h2>
            <p className="text-xl text-gray-600 max-w-3xl mx-auto">
              Explore free guides and tutorials written by other business owners. Already have an SOP that works?
              List it for sale and let it earn for you.
            </p>
          </div>
          <ExploreEarnSimulation />
          <div className="mt-12 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="flex items-center justify-between gap-4 rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-indigo-50 p-6">
              <div>
                <p className="text-lg font-bold text-gray-900">🔍 Explore public guides</p>
                <p className="text-sm text-gray-600">Free to read, no account needed.</p>
              </div>
              <Link href="/explore" className="shrink-0 rounded-full bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-black">
                Explore now →
              </Link>
            </div>
            <div className="flex items-center justify-between gap-4 rounded-2xl border border-amber-100 bg-gradient-to-br from-amber-50 to-orange-50 p-6">
              <div>
                <p className="text-lg font-bold text-gray-900">💰 Sell your SOPs</p>
                <p className="text-sm text-gray-600">5,000 tokens per 7-day listing. You set the price.</p>
              </div>
              <Link href="/sell" className="shrink-0 rounded-full bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700">
                Start selling →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ─── FOUNDER / JETHRO ────────────────────────────────────── */}
      <section className="py-20 px-6 bg-gray-50">
        <div className="max-w-4xl mx-auto flex flex-col md:flex-row items-center gap-12">
          <div className="flex-1">
            <div className="w-40 h-40 rounded-full bg-gradient-to-br from-primary-400 to-primary-600 flex items-center justify-center text-white text-5xl font-bold shadow-xl mx-auto md:mx-0">
              JL
            </div>
          </div>
          <div className="flex-1 text-center md:text-left">
            <span className="text-primary-600 font-semibold text-sm uppercase tracking-wider">About the Founder</span>
            <h2 className="text-3xl font-bold text-gray-800 mt-2 mb-4">Jethro Lim</h2>
            <p className="text-gray-600 leading-relaxed">
              Jethro is a software engineer and digital marketer who saw the same communication breakdowns 
              happen in every team he worked with. After countless hours spent clarifying instructions 
              and fixing misaligned work, he built <strong>InstructJet</strong> to empower managers and 
              workers with clear, AI‑generated guides. His mission: <strong>turn confusion into clarity</strong>.
            </p>
            <div className="flex gap-4 mt-6 justify-center md:justify-start">
              <Link href="/about" className="text-primary-600 hover:underline font-medium">Read Full Story →</Link>
              <a href="https://linkedin.com/in/jethrolim" target="_blank" rel="noopener" className="text-gray-500 hover:text-gray-700">LinkedIn</a>
            </div>
          </div>
        </div>
      </section>

      {/* ─── CTA ────────────────────────────────────────────────────── */}
      <section className="py-20 px-6 bg-gradient-to-r from-primary-700 to-blue-800 text-white">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-3xl sm:text-4xl font-bold mb-4">
            Ready to create your first guide?
          </h2>
          <p className="text-xl mb-8 opacity-90">
            Join thousands of managers and educators who already use InstructJet.
          </p>
          <Link
            href="/pricing"
            className="inline-block bg-white text-primary-700 px-8 py-3 rounded-full font-bold text-lg hover:shadow-xl transition transform hover:scale-105"
          >
            Start Free Trial
          </Link>
          <p className="mt-4 text-sm opacity-75">No credit card required · Free forever tier</p>
          <button type="button" onClick={openChallengePopup} className="mt-6 text-sm font-semibold text-amber-200 underline-offset-4 hover:underline">
            🏆 Join this week&apos;s Guide Creator Challenge before it closes: <ChallengeTimeLeft /> left
          </button>
        </div>
      </section>

      <Footer />
    </main>
  );
}