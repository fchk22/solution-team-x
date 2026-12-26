import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';

type ArticleRow = {
  id: string;
  title_en: string | null;
  title_zh_hk: string | null;
  summary_en: string | null;
  team: string | null;
  url: string | null;
  published_at: string | null;
};

type PostedRow = {
  article_id: string;
  status: string | null;
  posted_at: string | null;
};

async function IgPackContent() {
  const cookieStore = await cookies();
  const adminSecret = process.env.ADMIN_SECRET;
  const isAdmin =
    Boolean(adminSecret) && cookieStore.get('solx_admin')?.value === adminSecret;

  if (!isAdmin) {
    notFound();
  }

  const supabase = await createClient();

  const { data: articlesData } = await supabase
    .from('articles')
    .select('id, title_en, title_zh_hk, summary_en, team, url, published_at')
    .eq('league', 'Premier League')
    .order('published_at', { ascending: false })
    .limit(12);

  const articles = (articlesData ?? []) as ArticleRow[];

  const articleIds = articles.map((a) => a.id);
  const postedMap = new Map<string, PostedRow>();

  if (articleIds.length > 0) {
    const { data: postedData } = await supabase
      .from('ig_daily_posts')
      .select('article_id, status, posted_at')
      .in('article_id', articleIds);

    for (const row of (postedData ?? []) as PostedRow[]) {
      postedMap.set(row.article_id, row);
    }
  }

  const slides = articles.slice(0, 6);
  const captionLines = slides.map((a, idx) => {
    const headline = a.title_zh_hk || a.title_en || 'Premier League Update';
    const club = a.team && a.team !== 'General' ? ` [${a.team}]` : '';
    return `${idx + 1}. ${headline}${club}`;
  });

  const captionText = [
    '⚽ @football.solx Daily Premier League Carousel',
    '',
    ...captionLines,
    '',
    '#PremierLeague #EPL #FootballNews #FootballSolx',
  ].join('\n');

  return (
    <>
      <section className="mb-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {slides.map((article, idx) => {
          const posted = postedMap.get(article.id);
          const cardUrl = `/api/og/card?articleId=${encodeURIComponent(article.id)}&slide=${idx + 1}`;

          return (
            <article
              key={article.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm"
            >
              <div className="aspect-[4/5] w-full bg-zinc-100">
                <img
                  src={cardUrl}
                  alt={article.title_en || `Slide ${idx + 1}`}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs text-zinc-500">
                    <span>Slide {idx + 1} / {slides.length}</span>
                    <span>
                      {posted?.status === 'posted' ? 'Posted' : 'Draft'}
                    </span>
                  </div>
                  <h2 className="line-clamp-2 text-sm font-semibold text-zinc-900">
                    {article.title_zh_hk || article.title_en}
                  </h2>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <a
                    href={cardUrl}
                    download={`solx-slide-${idx + 1}.png`}
                    className="rounded-md border border-zinc-300 px-2.5 py-1 font-medium text-zinc-700 hover:bg-zinc-100"
                  >
                    Download PNG
                  </a>
                  {article.url && (
                    <a
                      href={article.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-zinc-500 underline hover:text-zinc-800"
                    >
                      Source
                    </a>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </section>

      <section className="rounded-2xl border border-zinc-200 bg-white p-5">
        <h2 className="mb-2 text-sm font-semibold text-zinc-900">
          Caption Draft
        </h2>
        <pre className="whitespace-pre-wrap rounded-xl bg-zinc-50 p-4 text-xs text-zinc-800">
          {captionText}
        </pre>
      </section>
    </>
  );
}

export default function IgPackPage() {
  return (
    <main className="min-h-screen bg-zinc-50 text-zinc-900">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
              IG Pack (@football.solx)
            </h1>
            <p className="text-sm text-zinc-600">
              1080×1350 carousel cards, caption draft, and posting status.
            </p>
          </div>
          <Link
            href="/"
            className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
          >
            Back to Feed
          </Link>
        </header>

        <Suspense
          fallback={
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-[4/5] animate-pulse rounded-2xl border border-zinc-200 bg-white"
                />
              ))}
            </div>
          }
        >
          <IgPackContent />
        </Suspense>
      </div>
    </main>
  );
}
