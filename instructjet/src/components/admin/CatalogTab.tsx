// src/components/admin/CatalogTab.tsx
'use client';

import { useCallback, useEffect, useState } from 'react';
import { BUSINESS_CATEGORIES, CATALOG_STATUSES, CATALOG_TYPES } from '@/lib/program/config';
import { api, Badge, btn, FieldRow, fmtDate, inputCls, Modal, safeHref, type Toast } from './ui';

interface Item {
  id?: string;
  type: string;
  title: string;
  description: string | null;
  url: string;
  category: string;
  tags: string[];
  location: string | null;
  is_online: boolean;
  event_date: string | null;
  platform: string | null;
  provider: string | null;
  is_free: boolean;
  certification: string | null;
  registration_deadline?: string | null;
  source_url?: string | null;
  quality_score?: number | null;
  verified_at?: string | null;
  verification_notes?: string | null;
  source?: string;
  is_active: boolean;
  status: string;
  status_reason?: string | null;
  status_changed_at?: string | null;
  last_seen_at?: string;
  created_at?: string;
}

const STATUS_TONE: Record<string, 'green' | 'gray' | 'red' | 'blue' | 'amber'> = {
  fresh: 'green',
  needs_check: 'amber',
  expired: 'gray',
  hidden: 'red',
};
const statusLabel = (v: string) => CATALOG_STATUSES.find((s) => s.value === v)?.label || v;

const EMPTY: Item = {
  type: 'networking_event',
  title: '',
  description: '',
  url: '',
  category: 'general',
  tags: [],
  location: '',
  is_online: false,
  event_date: '',
  platform: '',
  provider: '',
  is_free: true,
  certification: '',
  is_active: true,
  status: 'fresh',
};

const typeLabel = (v: string) => CATALOG_TYPES.find((t) => t.value === v)?.label || v;
const categoryLabel = (v: string) => (v === 'general' ? 'General' : BUSINESS_CATEGORIES.find((c) => c.value === v)?.label || v);

export default function CatalogTab({ toast }: { toast: Toast }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [type, setType] = useState('');
  const [status, setStatus] = useState('fresh');
  const [source, setSource] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Item | null>(null);

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (type) params.set('type', type);
      if (status) params.set('status', status);
      if (source) params.set('source', source);
      if (search) params.set('q', search);
      const d = await api<{ items: Item[]; counts: Record<string, number> }>(`/api/admin/catalog?${params}`);
      setItems(d.items);
      setCounts(d.counts || {});
    } catch (e) {
      toast('error', (e as Error).message);
    }
  }, [type, status, source, search, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const patch = async (item: Item, fields: Partial<Item> & { renew?: boolean }, label: string) => {
    try {
      await api('/api/admin/catalog', { method: 'PATCH', json: { id: item.id, ...fields } });
      toast('success', label);
      load();
    } catch (e) {
      toast('error', (e as Error).message);
    }
  };

  const remove = async (item: Item) => {
    if (!window.confirm(`Delete “${item.title}”? A scraped item may be found again next week; hide it instead to keep it out for good.`)) return;
    try {
      await api(`/api/admin/catalog?id=${item.id}`, { method: 'DELETE' });
      toast('success', 'Deleted');
      load();
    } catch (e) {
      toast('error', (e as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1 border-b border-gray-200">
        {[...CATALOG_STATUSES, { value: '', label: 'All' }].map((s) => (
          <button
            key={s.value || 'all'}
            onClick={() => setStatus(s.value)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${status === s.value ? 'border-primary-600 text-primary-700' : 'border-transparent text-gray-500 hover:text-gray-800'}`}
          >
            {s.label}
            {s.value && (
              <span className={`ml-1.5 rounded-full px-1.5 text-xs ${s.value === 'needs_check' && counts[s.value] ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-600'}`}>
                {counts[s.value] ?? 0}
              </span>
            )}
          </button>
        ))}
      </div>
      {status === 'needs_check' && (
        <p className="text-sm text-gray-500">
          Not sent to anyone. These were not confirmed within their freshness window, or their link looked broken. Open the link,
          then <b>Renew</b> to send it again for another window, <b>Hide</b> to keep it out, or edit its details. Items the weekly
          search finds again come back to Fresh on their own.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(q.trim());
          }}
        >
          <input className={`${inputCls} max-w-xs`} placeholder="Search title, description, provider" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        <select className={`${inputCls} w-auto`} value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          {CATALOG_TYPES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
        <select className={`${inputCls} w-auto`} value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">Manual & scraped</option>
          <option value="manual">Manual</option>
          <option value="scraped">Scraped</option>
        </select>
        <button className={`${btn.primary} ml-auto`} onClick={() => setEditing({ ...EMPTY })}>+ Add item</button>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-xs uppercase text-gray-500">
            <tr>
              <th className="px-4 py-3">Item</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">When / where</th>
              <th className="px-4 py-3">Source</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {items === null && (
              <tr><td colSpan={6} className="px-4 py-6 text-gray-500">Loading…</td></tr>
            )}
            {items?.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-6 text-gray-500">No items. Add one or run the scrape from the Overview tab.</td></tr>
            )}
            {items?.map((i) => (
              <tr key={i.id} className={i.status === 'fresh' || i.status === 'needs_check' ? '' : 'opacity-60'}>
                <td className="max-w-md px-4 py-3">
                  <a href={safeHref(i.url)} target="_blank" rel="noopener noreferrer" className="font-medium text-gray-900 hover:text-primary-600">
                    {i.title}
                  </a>
                  {i.description && <p className="mt-0.5 line-clamp-2 text-xs text-gray-500">{i.description}</p>}
                  {i.tags?.length > 0 && <p className="mt-1 text-xs text-gray-400">{i.tags.join(' · ')}</p>}
                  {i.verification_notes && <p className="mt-1 text-xs text-gray-400" title={i.verified_at ? `Checked ${fmtDate(i.verified_at)}` : undefined}>✓ {i.verification_notes}</p>}
                  {i.source_url && (
                    <a href={safeHref(i.source_url)} target="_blank" rel="noopener noreferrer" className="mt-0.5 block text-xs text-gray-400 underline hover:text-gray-600">
                      found on {i.source_url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60)}
                    </a>
                  )}
                </td>
                <td className="px-4 py-3 text-gray-700">
                  {typeLabel(i.type)}
                  {i.platform && <div className="text-xs text-gray-400">{i.platform}</div>}
                </td>
                <td className="px-4 py-3 text-gray-700">{categoryLabel(i.category)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-gray-600">
                  {i.event_date ? fmtDate(i.event_date) : '—'}
                  {i.registration_deadline && <div className="text-xs text-amber-600">apply by {fmtDate(i.registration_deadline)}</div>}
                  <div className="text-xs text-gray-400">{i.is_online ? 'Online' : i.location || ''}</div>
                </td>
                <td className="px-4 py-3">
                  <Badge tone={i.source === 'manual' ? 'blue' : 'gray'}>{i.source}</Badge>
                  {i.quality_score != null && <div className="mt-1"><Badge tone={i.quality_score >= 4 ? 'green' : 'gray'}>quality {i.quality_score}/5</Badge></div>}
                  <div className="mt-1"><Badge tone={STATUS_TONE[i.status] || 'gray'}>{statusLabel(i.status)}</Badge></div>
                  {i.status !== 'fresh' && i.status_reason && (
                    <div className="mt-0.5 max-w-[12rem] text-xs text-gray-500" title={i.status_changed_at ? `Since ${fmtDate(i.status_changed_at)}` : undefined}>
                      {i.status_reason}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {i.status !== 'fresh' && (
                      <button className={btn.small} title="Checked it: send it again and restart its freshness window" onClick={() => patch(i, { renew: true }, 'Renewed: fresh again')}>
                        Renew
                      </button>
                    )}
                    <button className={btn.small} onClick={() => setEditing(i)}>Edit</button>
                    {i.status !== 'hidden' && (
                      <button className={btn.small} title="Never send it and never revive it automatically" onClick={() => patch(i, { status: 'hidden' }, 'Hidden')}>
                        Hide
                      </button>
                    )}
                    <button className={btn.small} onClick={() => remove(i)}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <ItemModal
          item={editing}
          toast={toast}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function ItemModal({ item, toast, onClose, onSaved }: { item: Item; toast: Toast; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Item>({ ...item });
  const [tags, setTags] = useState((item.tags || []).join(', '));
  const [saving, setSaving] = useState(false);
  const set = (k: keyof Item) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const save = async () => {
    setSaving(true);
    try {
      const {
        id, source: _s, last_seen_at: _l, created_at: _c, source_url: _su, quality_score: _q, verified_at: _v, verification_notes: _n,
        is_active: _a, status_reason: _sr, status_changed_at: _sc, ...rest
      } = f;
      await api('/api/admin/catalog', { method: id ? 'PATCH' : 'POST', json: { ...(id ? { id } : {}), ...rest, tags } });
      toast('success', id ? 'Item updated' : 'Item added');
      onSaved();
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={item.id ? 'Edit catalog item' : 'Add catalog item'} onClose={onClose}>
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldRow label="Type">
          <select className={inputCls} value={f.type} onChange={set('type')}>
            {CATALOG_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </FieldRow>
        <FieldRow label="Business category" hint="“General” matches everyone">
          <select className={inputCls} value={f.category} onChange={set('category')}>
            <option value="general">General</option>
            {BUSINESS_CATEGORIES.filter((c) => c.value !== 'other').map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </FieldRow>
        <div className="sm:col-span-2">
          <FieldRow label="Title">
            <input className={inputCls} value={f.title} onChange={set('title')} />
          </FieldRow>
        </div>
        <div className="sm:col-span-2">
          <FieldRow label="URL" hint="For communities, the direct Telegram / Discord / WhatsApp invite link">
            <input className={inputCls} value={f.url} onChange={set('url')} placeholder="https://" />
          </FieldRow>
        </div>
        <div className="sm:col-span-2">
          <FieldRow label="Description">
            <textarea className={inputCls} rows={3} value={f.description || ''} onChange={set('description')} />
          </FieldRow>
        </div>
        <div className="sm:col-span-2">
          <FieldRow label="Tags (comma separated)" hint="Keywords used to match participant profiles">
            <input className={inputCls} value={tags} onChange={(e) => setTags(e.target.value)} />
          </FieldRow>
        </div>
        <FieldRow label="Event date">
          <input type="date" className={inputCls} value={f.event_date || ''} onChange={set('event_date')} />
        </FieldRow>
        <FieldRow label="Location" hint="City, country (leave empty if online)">
          <input className={inputCls} value={f.location || ''} onChange={set('location')} />
        </FieldRow>
        <FieldRow label="Provider / organizer">
          <input className={inputCls} value={f.provider || ''} onChange={set('provider')} />
        </FieldRow>
        <FieldRow label="Platform">
          <input className={inputCls} value={f.platform || ''} onChange={set('platform')} placeholder="coursera, discord, eventbrite…" />
        </FieldRow>
        <FieldRow label="Certificate (courses)">
          <input className={inputCls} value={f.certification || ''} onChange={set('certification')} />
        </FieldRow>
        <div className="flex flex-col justify-end gap-2 text-sm text-gray-700">
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.is_online} onChange={(e) => setF({ ...f, is_online: e.target.checked })} /> Online</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.is_free} onChange={(e) => setF({ ...f, is_free: e.target.checked })} /> Free</label>
        </div>
        <FieldRow label="Status" hint="Only Fresh items are sent. Switching to Fresh restarts its freshness window.">
          <select className={inputCls} value={f.status} onChange={set('status')}>
            {CATALOG_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </FieldRow>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <button className={btn.secondary} onClick={onClose}>Cancel</button>
        <button className={btn.primary} onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  );
}
