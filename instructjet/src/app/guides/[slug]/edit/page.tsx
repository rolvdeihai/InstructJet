import { notFound, redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { getUserFromSession } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { normalizeImageMode, normalizeVideoMode } from '@/lib/review-pricing';
import EditGuideForm from '@/components/EditGuideForm';
import Navbar from '@/components/Navbar';

interface EditGuidePageProps {
  params: Promise<{ slug: string }>;
}

export default async function EditGuidePage({ params }: EditGuidePageProps) {
  const { slug } = await params;
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get('instructjet_session')?.value;
  const user = await getUserFromSession(sessionToken);
  if (!user) redirect('/login');

  const { data: guide, error } = await supabaseAdmin
    .from('guides')
    .select('id, title, content, total_token_budget, token_budget_remaining, user_id, is_public, password_hash, team_profile, video_review_mode, image_review_mode')
    .eq('slug', slug)
    .single();

  if (error || !guide) {
    console.error('Error fetching guide:', error);
    notFound();
  }

  if (guide.user_id !== user.id) {
    redirect('/guides');
  }

  return (
    <main className="bg-gray-50">
      <Navbar />
      <EditGuideForm
        userId={user.id}
        guideId={guide.id}
        initialTitle={guide.title}
        initialContent={guide.content}
        initialTokenBudget={guide.total_token_budget || 0}
        initialIsPublic={guide.is_public ?? true}
        initialHasPassword={!!guide.password_hash}
        teamProfile={guide.team_profile}
        initialVideoReviewMode={normalizeVideoMode(guide.video_review_mode)}
        initialImageReviewMode={normalizeImageMode(guide.image_review_mode)}
      />
    </main>
  );
}
