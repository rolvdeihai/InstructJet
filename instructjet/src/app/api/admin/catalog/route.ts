// app/api/admin/catalog/route.ts
//
// GET    ?type=&status=&source=&q=   list catalog items (+ counts per status)
// POST   item                        add an item
// PATCH  { id, ...fields }           edit / change status
//        { id, renew: true }         reviewed by the admin: fresh again, window restarts
// DELETE ?id=                        delete
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { dbError, requireAdmin } from '@/lib/admin';
import { CATALOG_STATUS_VALUES, CATALOG_TYPE_VALUES, CATEGORY_VALUES, statusFields, type CatalogStatus } from '@/lib/program/config';

function clean(body: any, partial: boolean) {
  const out: Record<string, unknown> = {};
  const errors: string[] = [];
  const str = (k: string, max: number) => {
    if (body[k] === undefined) return;
    out[k] = body[k] === null || body[k] === '' ? null : String(body[k]).trim().slice(0, max);
  };

  if (body.type !== undefined || !partial) {
    if (!CATALOG_TYPE_VALUES.includes(body.type)) errors.push('Invalid type');
    else out.type = body.type;
  }
  if (body.title !== undefined || !partial) {
    if (!body.title?.trim()) errors.push('Title is required');
    else out.title = String(body.title).trim().slice(0, 200);
  }
  if (body.url !== undefined || !partial) {
    try {
      const u = new URL(String(body.url).trim());
      if (!['http:', 'https:'].includes(u.protocol)) throw new Error();
      out.url = u.toString();
    } catch {
      errors.push('A valid URL is required');
    }
  }
  if (body.category !== undefined) {
    out.category = body.category === 'general' || CATEGORY_VALUES.includes(body.category) ? body.category : 'general';
  }
  str('description', 1000);
  str('location', 120);
  str('platform', 40);
  str('provider', 120);
  str('certification', 160);
  if (body.registration_deadline !== undefined) {
    out.registration_deadline =
      body.registration_deadline && /^\d{4}-\d{2}-\d{2}$/.test(body.registration_deadline) ? body.registration_deadline : null;
  }
  if (body.event_date !== undefined) {
    out.event_date = body.event_date && /^\d{4}-\d{2}-\d{2}$/.test(body.event_date) ? body.event_date : null;
  }
  if (body.tags !== undefined) {
    const tags = Array.isArray(body.tags) ? body.tags : String(body.tags || '').split(',');
    out.tags = tags.map((t: unknown) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 12);
  }
  for (const b of ['is_online', 'is_free'] as const) if (typeof body[b] === 'boolean') out[b] = body[b];
  // Status drives is_active. The old boolean still works: true = fresh, false = hidden.
  let status: CatalogStatus | undefined;
  if (body.status !== undefined) {
    if (!CATALOG_STATUS_VALUES.includes(body.status)) errors.push('Invalid status');
    else status = body.status;
  } else if (typeof body.is_active === 'boolean') status = body.is_active ? 'fresh' : 'hidden';
  if (body.renew === true) status = 'fresh';
  return { out, errors, status };
}

const STATUS_REASON: Record<CatalogStatus, string> = {
  fresh: 'renewed by admin',
  needs_check: 'marked for review by admin',
  expired: 'marked expired by admin',
  hidden: 'hidden by admin',
};

export async function GET(req: NextRequest) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;

  const sp = req.nextUrl.searchParams;
  let query = supabaseAdmin.from('program_catalog').select('*').limit(500);
  if (sp.get('type')) query = query.eq('type', sp.get('type')!);
  if (sp.get('source')) query = query.eq('source', sp.get('source')!);
  const status = sp.get('status');
  if (status && CATALOG_STATUS_VALUES.includes(status)) query = query.eq('status', status);
  if (sp.get('active') === 'true') query = query.eq('is_active', true);
  if (sp.get('active') === 'false') query = query.eq('is_active', false);
  const q = sp.get('q')?.trim().replace(/[%,()]/g, ' ');
  if (q) query = query.or(`title.ilike.%${q}%,description.ilike.%${q}%,provider.ilike.%${q}%`);
  // The review queue shows what waited longest first
  if (status === 'needs_check') query = query.order('status_changed_at', { ascending: true, nullsFirst: true });
  query = query.order('created_at', { ascending: false });

  const [{ data, error }, countRes] = await Promise.all([
    query,
    Promise.all(
      CATALOG_STATUS_VALUES.map((s) =>
        supabaseAdmin.from('program_catalog').select('id', { count: 'exact', head: true }).eq('status', s).then((r) => [s, r.count || 0] as const)
      )
    ),
  ]);
  if (error) return dbError(error);
  return NextResponse.json({ items: data || [], counts: Object.fromEntries(countRes) });
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;

  const body = await req.json().catch(() => ({}));
  const { out, errors, status } = clean(body, false);
  if (errors.length) return NextResponse.json({ error: errors.join(', ') }, { status: 400 });

  const s = status || 'fresh';
  const { data, error } = await supabaseAdmin
    .from('program_catalog')
    .insert({ ...out, source: 'manual', ...statusFields(s, s === 'fresh' ? 'added by admin' : STATUS_REASON[s]) })
    .select('*')
    .single();
  if (error) {
    if (error.code === '23505') return NextResponse.json({ error: 'An item with this URL already exists' }, { status: 409 });
    return dbError(error);
  }
  return NextResponse.json({ item: data });
}

export async function PATCH(req: NextRequest) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;

  const body = await req.json().catch(() => ({}));
  if (!body.id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });
  const { out, errors, status } = clean(body, true);
  if (errors.length) return NextResponse.json({ error: errors.join(', ') }, { status: 400 });

  const nowIso = new Date().toISOString();
  let statusUpdate: Record<string, unknown> = {};
  if (status) {
    const { data: row } = await supabaseAdmin.from('program_catalog').select('status').eq('id', body.id).maybeSingle();
    if (!row) return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    // Renew (or switching back to fresh) means the admin checked it: the window restarts
    if (body.renew === true || (status === 'fresh' && row.status !== 'fresh')) {
      statusUpdate = { ...statusFields('fresh', `${STATUS_REASON.fresh} ${nowIso.slice(0, 10)}`, nowIso), last_seen_at: nowIso, verified_at: nowIso };
    } else if (status !== row.status) {
      statusUpdate = statusFields(status, STATUS_REASON[status], nowIso);
    }
  }

  const { error } = await supabaseAdmin
    .from('program_catalog')
    .update({ ...out, ...statusUpdate, updated_at: nowIso })
    .eq('id', body.id);
  if (error) return dbError(error);
  return NextResponse.json({ success: true });
}

export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;

  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });
  const { error } = await supabaseAdmin.from('program_catalog').delete().eq('id', id);
  if (error) return dbError(error);
  return NextResponse.json({ success: true });
}
