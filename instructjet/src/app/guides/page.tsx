'use client';

import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import ToolsLayout from '@/components/ToolsLayout';
import {
  DocumentTextIcon,
  ShoppingBagIcon,
  EyeIcon,
  TrashIcon,
  PlusIcon,
  LinkIcon,
  CheckIcon,
  MagnifyingGlassIcon,
  PencilSquareIcon,
  ChartBarIcon,
  LockClosedIcon,
  GlobeAltIcon,
  CurrencyDollarIcon,
  XMarkIcon,
  InboxIcon,
} from '@heroicons/react/24/outline';

type Guide = { id: string; title: string; slug: string; is_public: boolean; created_at: string; views: number | null };
type Listing = {
  id: string;
  guide_id: string;
  guide_title: string;
  description: string | null;
  category: string | null;
  price: number;
  active_until: string;
  views: number;
};

type Visibility = 'all' | 'public' | 'private';
type GuideSort = 'newest' | 'oldest' | 'views' | 'title';
type ListingStatus = 'all' | 'active' | 'expired';
type ListingSort = 'newest' | 'price_high' | 'price_low' | 'views';

const isActiveListing = (l: Listing) => new Date(l.active_until) > new Date();
const formatDate = (d: string) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/* ─── Small UI pieces ──────────────────────────────────────────── */
function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; count?: number }[];
}) {
  return (
    <div className="inline-flex rounded-lg bg-gray-100 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition ${
            value === o.value ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          {o.label}
          {o.count !== undefined && <span className="ml-1.5 text-xs text-gray-400">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative w-full sm:max-w-xs">
      <MagnifyingGlassIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-8 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
      />
      {value && (
        <button onClick={() => onChange('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:text-gray-600" aria-label="Clear search">
          <XMarkIcon className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

function SortSelect<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className="rounded-lg border border-gray-300 bg-white py-2 pl-3 pr-8 text-sm text-gray-700 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
      aria-label="Sort"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function IconAction({ title, onClick, href, children, danger = false }: { title: string; onClick?: () => void; href?: string; children: React.ReactNode; danger?: boolean }) {
  const cls = `rounded-lg p-2 transition ${danger ? 'text-gray-400 hover:bg-red-50 hover:text-red-600' : 'text-gray-400 hover:bg-gray-100 hover:text-gray-700'}`;
  return href ? (
    <Link href={href} title={title} aria-label={title} className={cls}>
      {children}
    </Link>
  ) : (
    <button onClick={onClick} title={title} aria-label={title} className={cls}>
      {children}
    </button>
  );
}

function EmptyState({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-16 text-center">
      <InboxIcon className="mx-auto h-10 w-10 text-gray-300" />
      <p className="mt-3 font-medium text-gray-700">{title}</p>
      <p className="mt-1 text-sm text-gray-400">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/* ─── Privacy dialog ───────────────────────────────────────────── */
function PrivacyDialog({ guide, onClose, onSaved }: { guide: Guide; onClose: () => void; onSaved: () => Promise<void> }) {
  const [isPublic, setIsPublic] = useState(guide.is_public);
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    if (!isPublic && !password) {
      setError('Enter a password so people you share it with can open it.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/guide/update-privacy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guideId: guide.id, isPublic, password: isPublic ? undefined : password }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to update privacy');
      }
      await onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  const option = (value: boolean, Icon: typeof GlobeAltIcon, label: string, hint: string) => (
    <button
      type="button"
      onClick={() => setIsPublic(value)}
      className={`flex w-full items-start gap-3 rounded-xl border p-4 text-left transition ${
        isPublic === value ? 'border-primary-500 bg-primary-50/60 ring-1 ring-primary-500' : 'border-gray-200 hover:border-gray-300'
      }`}
    >
      <Icon className={`mt-0.5 h-5 w-5 ${isPublic === value ? 'text-primary-600' : 'text-gray-400'}`} />
      <span>
        <span className="block text-sm font-medium text-gray-900">{label}</span>
        <span className="block text-xs text-gray-500">{hint}</span>
      </span>
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b border-gray-100 p-5">
          <div>
            <h2 className="font-semibold text-gray-900">Privacy</h2>
            <p className="mt-0.5 line-clamp-1 text-sm text-gray-500">{guide.title}</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-gray-400 hover:bg-gray-100" aria-label="Close">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-3 p-5">
          {option(true, GlobeAltIcon, 'Public', 'Anyone with the link can open it.')}
          {option(false, LockClosedIcon, 'Private', 'People need a password. Private guides can be sold.')}
          {!isPublic && (
            <input
              type="text"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={guide.is_public ? 'Set a password' : 'New password'}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
            />
          )}
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-gray-100 p-4">
          <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100">
            Cancel
          </button>
          <button onClick={save} disabled={saving} className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50">
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Page ─────────────────────────────────────────────────────── */
export default function GuidesPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [guides, setGuides] = useState<Guide[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'guides' | 'listings'>('guides');
  const [privacyGuide, setPrivacyGuide] = useState<Guide | null>(null);
  const [copiedGuideId, setCopiedGuideId] = useState<string | null>(null);

  // filters
  const [query, setQuery] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('all');
  const [guideSort, setGuideSort] = useState<GuideSort>('newest');
  const [listingStatus, setListingStatus] = useState<ListingStatus>('all');
  const [listingSort, setListingSort] = useState<ListingSort>('newest');
  const [category, setCategory] = useState('all');

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
    } else if (user) {
      Promise.all([fetchGuides(), fetchListings()]).finally(() => setLoading(false));
    }
  }, [user, authLoading, router]);

  const fetchGuides = async () => {
    try {
      const res = await fetch('/api/user/guides');
      if (res.ok) setGuides((await res.json()).guides || []);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchListings = async () => {
    try {
      const res = await fetch('/api/user/listings');
      if (res.ok) setListings((await res.json()).listings || []);
    } catch (err) {
      console.error(err);
    }
  };

  const removeListing = async (listingId: string) => {
    if (!confirm('Remove this listing? It will no longer appear in Explore.')) return;
    try {
      const res = await fetch('/api/listing/deactivate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listingId }),
      });
      if (res.ok) {
        setListings((ls) => ls.filter((l) => l.id !== listingId));
      } else {
        const err = await res.json().catch(() => ({}));
        alert(err.error || 'Failed to remove listing');
      }
    } catch {
      alert('Error removing listing');
    }
  };

  const copyGuideLink = async (slug: string, guideId: string) => {
    const url = `${window.location.origin}/guides/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedGuideId(guideId);
      setTimeout(() => setCopiedGuideId(null), 2000);
    } catch {
      prompt('Copy this link to share:', url);
    }
  };

  const q = query.trim().toLowerCase();

  const filteredGuides = useMemo(() => {
    const list = guides.filter(
      (g) =>
        (visibility === 'all' || (visibility === 'public') === g.is_public) &&
        (!q || g.title.toLowerCase().includes(q))
    );
    const sorters: Record<GuideSort, (a: Guide, b: Guide) => number> = {
      newest: (a, b) => +new Date(b.created_at) - +new Date(a.created_at),
      oldest: (a, b) => +new Date(a.created_at) - +new Date(b.created_at),
      views: (a, b) => (b.views || 0) - (a.views || 0),
      title: (a, b) => a.title.localeCompare(b.title),
    };
    return list.sort(sorters[guideSort]);
  }, [guides, visibility, q, guideSort]);

  const categories = useMemo(
    () => Array.from(new Set(listings.map((l) => l.category?.trim()).filter(Boolean) as string[])).sort(),
    [listings]
  );

  const filteredListings = useMemo(() => {
    const list = listings.filter(
      (l) =>
        (listingStatus === 'all' || (listingStatus === 'active') === isActiveListing(l)) &&
        (category === 'all' || l.category?.trim() === category) &&
        (!q || [l.guide_title, l.description, l.category].some((s) => s?.toLowerCase().includes(q)))
    );
    const sorters: Record<ListingSort, ((a: Listing, b: Listing) => number) | null> = {
      newest: null, // API already returns newest first
      price_high: (a, b) => b.price - a.price,
      price_low: (a, b) => a.price - b.price,
      views: (a, b) => b.views - a.views,
    };
    const sorter = sorters[listingSort];
    return sorter ? list.sort(sorter) : list;
  }, [listings, listingStatus, category, q, listingSort]);

  const stats = useMemo(
    () => ({
      guides: guides.length,
      public: guides.filter((g) => g.is_public).length,
      private: guides.filter((g) => !g.is_public).length,
      views: guides.reduce((sum, g) => sum + (g.views || 0), 0),
      activeListings: listings.filter(isActiveListing).length,
    }),
    [guides, listings]
  );

  const filtersActive =
    !!q || (activeTab === 'guides' ? visibility !== 'all' : listingStatus !== 'all' || category !== 'all');
  const resetFilters = () => {
    setQuery('');
    setVisibility('all');
    setListingStatus('all');
    setCategory('all');
  };

  if (!authLoading && !user) return null;

  return (
    <main className="min-h-screen bg-gray-50">
      <Navbar />
      <ToolsLayout>
        <div className="mx-auto w-full max-w-6xl flex-1 px-4 pb-12 pt-8 sm:px-6">
          {/* Header */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">My Guides</h1>
              <p className="mt-1 text-gray-500">Manage, share and sell the guides you’ve created.</p>
            </div>
            <Link
              href={activeTab === 'guides' ? '/create' : '/sell'}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-primary-700"
            >
              <PlusIcon className="h-4 w-4" />
              {activeTab === 'guides' ? 'New guide' : 'New listing'}
            </Link>
          </div>

          {/* Stats */}
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Guides', value: stats.guides },
              { label: 'Public / Private', value: `${stats.public} / ${stats.private}` },
              { label: 'Total views', value: stats.views.toLocaleString() },
              { label: 'Active listings', value: stats.activeListings },
            ].map((s) => (
              <div key={s.label} className="rounded-xl border border-gray-200 bg-white px-4 py-3">
                <p className="text-xs text-gray-500">{s.label}</p>
                <p className="mt-0.5 text-xl font-semibold text-gray-900">{loading ? '–' : s.value}</p>
              </div>
            ))}
          </div>

          {/* Tabs */}
          <div className="mt-8 flex gap-6 border-b border-gray-200">
            {[
              { key: 'guides' as const, label: 'Guides', icon: DocumentTextIcon, count: guides.length },
              { key: 'listings' as const, label: 'Listings', icon: ShoppingBagIcon, count: listings.length },
            ].map((t) => (
              <button
                key={t.key}
                onClick={() => setActiveTab(t.key)}
                className={`-mb-px flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition ${
                  activeTab === t.key ? 'border-primary-600 text-primary-700' : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                <t.icon className="h-4 w-4" />
                {t.label}
                <span className={`rounded-full px-2 py-0.5 text-xs ${activeTab === t.key ? 'bg-primary-50 text-primary-700' : 'bg-gray-100 text-gray-500'}`}>
                  {t.count}
                </span>
              </button>
            ))}
          </div>

          {/* Toolbar */}
          <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center">
            <SearchBox
              value={query}
              onChange={setQuery}
              placeholder={activeTab === 'guides' ? 'Search guides…' : 'Search title, description, category…'}
            />
            <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
              {activeTab === 'guides' ? (
                <>
                  <Segmented
                    value={visibility}
                    onChange={setVisibility}
                    options={[
                      { value: 'all', label: 'All', count: stats.guides },
                      { value: 'public', label: 'Public', count: stats.public },
                      { value: 'private', label: 'Private', count: stats.private },
                    ]}
                  />
                  <SortSelect
                    value={guideSort}
                    onChange={setGuideSort}
                    options={[
                      { value: 'newest', label: 'Newest first' },
                      { value: 'oldest', label: 'Oldest first' },
                      { value: 'views', label: 'Most viewed' },
                      { value: 'title', label: 'Title A–Z' },
                    ]}
                  />
                </>
              ) : (
                <>
                  <Segmented
                    value={listingStatus}
                    onChange={setListingStatus}
                    options={[
                      { value: 'all', label: 'All' },
                      { value: 'active', label: 'Active' },
                      { value: 'expired', label: 'Expired' },
                    ]}
                  />
                  {categories.length > 0 && (
                    <SortSelect
                      value={category}
                      onChange={setCategory}
                      options={[{ value: 'all', label: 'All categories' }, ...categories.map((c) => ({ value: c, label: c }))]}
                    />
                  )}
                  <SortSelect
                    value={listingSort}
                    onChange={setListingSort}
                    options={[
                      { value: 'newest', label: 'Newest first' },
                      { value: 'price_high', label: 'Price: high to low' },
                      { value: 'price_low', label: 'Price: low to high' },
                      { value: 'views', label: 'Most viewed' },
                    ]}
                  />
                </>
              )}
            </div>
          </div>

          {/* Content */}
          <div className="mt-5">
            {loading ? (
              <div className="space-y-2">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-20 animate-pulse rounded-xl border border-gray-200 bg-white" />
                ))}
              </div>
            ) : activeTab === 'guides' ? (
              filteredGuides.length === 0 ? (
                guides.length === 0 ? (
                  <EmptyState
                    title="No guides yet"
                    body="Turn your instructions into a guide your team can follow."
                    action={
                      <Link href="/create" className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700">
                        <PlusIcon className="h-4 w-4" /> Create your first guide
                      </Link>
                    }
                  />
                ) : (
                  <EmptyState
                    title="No guides match your filters"
                    body="Try a different search or filter."
                    action={<button onClick={resetFilters} className="text-sm font-medium text-primary-600 hover:underline">Clear filters</button>}
                  />
                )
              ) : (
                <>
                  {filtersActive && (
                    <p className="mb-3 text-sm text-gray-500">
                      Showing {filteredGuides.length} of {guides.length} ·{' '}
                      <button onClick={resetFilters} className="font-medium text-primary-600 hover:underline">Clear filters</button>
                    </p>
                  )}
                  <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
                    {filteredGuides.map((guide) => (
                      <li key={guide.id} className="group flex flex-col gap-3 px-4 py-4 transition hover:bg-gray-50 sm:flex-row sm:items-center sm:px-5">
                        <Link href={`/guides/${guide.slug}`} className="flex min-w-0 flex-1 items-center gap-4">
                          <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-50 sm:flex">
                            <DocumentTextIcon className="h-5 w-5 text-primary-600" />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-gray-900 group-hover:text-primary-700">{guide.title}</span>
                            <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${
                                  guide.is_public ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600'
                                }`}
                              >
                                {guide.is_public ? <GlobeAltIcon className="h-3 w-3" /> : <LockClosedIcon className="h-3 w-3" />}
                                {guide.is_public ? 'Public' : 'Private'}
                              </span>
                              <span className="flex items-center gap-1">
                                <EyeIcon className="h-3.5 w-3.5" /> {(guide.views || 0).toLocaleString()} views
                              </span>
                              <span>Created {formatDate(guide.created_at)}</span>
                            </span>
                          </span>
                        </Link>
                        <div className="flex items-center gap-0.5 sm:shrink-0">
                          <IconAction title="Edit" href={`/guides/${guide.slug}/edit`}>
                            <PencilSquareIcon className="h-5 w-5" />
                          </IconAction>
                          <IconAction title="Insights" href={`/insights/${guide.id}`}>
                            <ChartBarIcon className="h-5 w-5" />
                          </IconAction>
                          <IconAction title={copiedGuideId === guide.id ? 'Copied!' : 'Copy share link'} onClick={() => copyGuideLink(guide.slug, guide.id)}>
                            {copiedGuideId === guide.id ? <CheckIcon className="h-5 w-5 text-emerald-600" /> : <LinkIcon className="h-5 w-5" />}
                          </IconAction>
                          <IconAction title="Privacy" onClick={() => setPrivacyGuide(guide)}>
                            {guide.is_public ? <GlobeAltIcon className="h-5 w-5" /> : <LockClosedIcon className="h-5 w-5" />}
                          </IconAction>
                          {!guide.is_public && (
                            <Link
                              href={`/sell?guide=${guide.id}`}
                              className="ml-1 inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-100"
                            >
                              <CurrencyDollarIcon className="h-4 w-4" /> Sell
                            </Link>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )
            ) : filteredListings.length === 0 ? (
              listings.length === 0 ? (
                <EmptyState
                  title="No listings yet"
                  body="List a private guide for sale in Explore."
                  action={
                    <Link href="/sell" className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700">
                      <PlusIcon className="h-4 w-4" /> Create a listing
                    </Link>
                  }
                />
              ) : (
                <EmptyState
                  title="No listings match your filters"
                  body="Try a different search or filter."
                  action={<button onClick={resetFilters} className="text-sm font-medium text-primary-600 hover:underline">Clear filters</button>}
                />
              )
            ) : (
              <>
                {filtersActive && (
                  <p className="mb-3 text-sm text-gray-500">
                    Showing {filteredListings.length} of {listings.length} ·{' '}
                    <button onClick={resetFilters} className="font-medium text-primary-600 hover:underline">Clear filters</button>
                  </p>
                )}
                <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
                  {filteredListings.map((listing) => {
                    const active = isActiveListing(listing);
                    return (
                      <li key={listing.id} className="group flex flex-col gap-3 px-4 py-4 transition hover:bg-gray-50 sm:flex-row sm:items-center sm:px-5">
                        <Link href={`/listing/${listing.id}`} className="flex min-w-0 flex-1 items-center gap-4">
                          <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 sm:flex">
                            <ShoppingBagIcon className="h-5 w-5 text-amber-600" />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-gray-900 group-hover:text-primary-700">{listing.guide_title}</span>
                            <span className="block truncate text-sm text-gray-500">{listing.description || 'No description'}</span>
                            <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                              <span className={`rounded-full px-2 py-0.5 font-medium ${active ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                                {active ? 'Active' : 'Expired'}
                              </span>
                              {listing.category && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-gray-600">{listing.category}</span>}
                              <span className="flex items-center gap-1">
                                <EyeIcon className="h-3.5 w-3.5" /> {listing.views.toLocaleString()} views
                              </span>
                              <span>{active ? 'Until' : 'Ended'} {formatDate(listing.active_until)}</span>
                            </span>
                          </span>
                        </Link>
                        <div className="flex items-center gap-3 sm:shrink-0">
                          <span className="text-lg font-semibold text-gray-900">${Number(listing.price).toFixed(2)}</span>
                          <IconAction title="Remove listing" onClick={() => removeListing(listing.id)} danger>
                            <TrashIcon className="h-5 w-5" />
                          </IconAction>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        </div>
        <Footer />
      </ToolsLayout>

      {privacyGuide && <PrivacyDialog guide={privacyGuide} onClose={() => setPrivacyGuide(null)} onSaved={fetchGuides} />}
    </main>
  );
}
