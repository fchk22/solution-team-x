import { Suspense } from 'react';
import { createClient } from '@/lib/supabase/server';
import NewsFeed, { type Article } from '@/components/NewsFeed';

async function ArticlesSection() {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('articles')
    .select(
      'id, source, url, image_url, league, team, tags, title_en, summary_en, title_zh_hk, summary_zh_hk, title_zh_cn, summary_zh_cn, published_at'
    )
    .eq('league', 'Premier League')
    .order('published_at', { ascending: false })
    .limit(60);

  if (error) {
    console.error('Failed to load articles:', error);
  }

  const articles = (data ?? []) as Article[];
  const lastUpdatedAt = articles[0]?.published_at ?? null;

  return <NewsFeed articles={articles} lastUpdatedAt={lastUpdatedAt} />;
}

export default function Home() {
  return (
    <main className="min-h-screen bg-zinc-50 px-4 py-8 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="mx-auto max-w-6xl">
        <header className="mb-4">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Premier League News
          </h1>
        </header>

        <Suspense
          fallback={
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-64 animate-pulse rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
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