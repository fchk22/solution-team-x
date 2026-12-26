import { Suspense } from 'react';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import NewsFeed, { type Article } from '@/components/NewsFeed';

const SELECT_COLUMNS = [
  'id',
  'source',
  'url',
  'image_url',
  'league',
  'team',
  'tags',
  'title_en',
  'summary_en',
  'title_zh_hk',
  'summary_zh_hk',
  'title_zh_cn',
  'summary_zh_cn',
  'bullets_en',
  'bullets_zh_hk',
  'bullets_zh_cn',
  'enrichment_status',
  'published_at',
  'fetched_slot',
].join(', ');

async function ArticlesSection() {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('articles')
    .select(SELECT_COLUMNS)
    .eq('league', 'Premier League')
    .order('published_at', { ascending: false })
    .limit(60);

  if (error) {
    console.error('Failed to load articles:', error);
  }

  const articles = (data ?? []) as unknown as Article[];
  return <NewsFeed articles={articles} />;
}

async function AdminIgPackLink() {
  const cookieStore = await cookies();
  const adminSecret = process.env.ADMIN_SECRET;
  const isAdmin =
    Boolean(adminSecret) && cookieStore.get('solx_admin')?.value === adminSecret;

  if (!isAdmin) return null;

  return (
    <Link
      href="/admin/ig-pack"
      className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
    >
      IG Pack
    </Link>
  );
}

export default function HomePage() {
  return (
    <main className="min-h-screen bg-zinc-50 text-zinc-900">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <header className="mb-6 flex items-center justify-between gap-4">
          <h1 className="text-3xl font-bold tracking-tight text-zinc-950">
            Premier League News
          </h1>
          <Suspense fallback={null}>
            <AdminIgPackLink />
          </Suspense>
        </header>

        <Suspense
          fallback={
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-80 animate-pulse rounded-2xl border border-zinc-200 bg-white"
                />
              ))}
            </div>
          }
        >
          <ArticlesSection />
        </Suspense>
      </div>
    </main>
  );
}
