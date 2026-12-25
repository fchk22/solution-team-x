'use client';

import { useMemo, useState } from 'react';

export type Article = {
  id: string;
  source: string;
  url: string;
  image_url: string | null;
  league: string;
  team: string;
  tags: string[];
  title_en: string;
  summary_en: string | null;
  title_zh_hk: string;
  summary_zh_hk: string | null;
  title_zh_cn: string;
  summary_zh_cn: string | null;
  published_at: string;
};

type Lang = 'en' | 'zh_hk' | 'zh_cn';

const LABELS: Record<
  Lang,
  {
    allTeams: string;
    readMore: string;
    empty: string;
    count: (n: number) => string;
    lastUpdated: (formatted: string) => string;
  }
> = {
  en: {
    allTeams: 'All Teams',
    readMore: 'Read original →',
    empty: 'No articles match this filter.',
    count: (n) => `${n} articles`,
    lastUpdated: (formatted) => `Last updated at ${formatted} HKT`,
  },
  zh_hk: {
    allTeams: '全部球隊',
    readMore: '閱讀原文 →',
    empty: '暫時未有符合篩選條件嘅文章。',
    count: (n) => `共 ${n} 篇文章`,
    lastUpdated: (formatted) => `最後更新於 ${formatted} HKT`,
  },
  zh_cn: {
    allTeams: '全部球队',
    readMore: '阅读原文 →',
    empty: '暂时没有符合筛选条件的文章。',
    count: (n) => `共 ${n} 篇文章`,
    lastUpdated: (formatted) => `最后更新于 ${formatted} HKT`,
  },
};

function formatHKT(iso: string, lang: Lang): string {
  const locale = lang === 'en' ? 'en-HK' : lang === 'zh_hk' ? 'zh-HK' : 'zh-CN';
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Hong_Kong',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

function ArticleImage({ src, alt }: { src: string; alt: string }) {
  const [hidden, setHidden] = useState(false);

  if (hidden) return null;

  return (
    <div className="aspect-video w-full overflow-hidden bg-zinc-100 dark:bg-zinc-800">
      <img
        src={src}
        alt={alt}
        className="h-full w-full object-contain"
        loading="lazy"
        onLoad={(e) => {
          if (e.currentTarget.naturalWidth < 500) {
            setHidden(true);
          }
        }}
        onError={() => setHidden(true)}
      />
    </div>
  );
}

export default function NewsFeed({
  articles,
  lastUpdatedAt,
}: {
  articles: Article[];
  lastUpdatedAt?: string | null;
}) {
  const [lang, setLang] = useState<Lang>('zh_hk');
  const [selectedTeam, setSelectedTeam] = useState<string>('ALL');

  const teams = useMemo(() => {
    const set = new Set<string>();
    articles.forEach((a) => {
      if (a.team) set.add(a.team);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [articles]);

  const filtered = useMemo(() => {
    if (selectedTeam === 'ALL') return articles;
    return articles.filter((a) => a.team === selectedTeam || a.tags?.includes(selectedTeam));
  }, [articles, selectedTeam]);

  const t = LABELS[lang];
  const effectiveUpdatedAt = lastUpdatedAt ?? articles[0]?.published_at ?? null;

  return (
    <div className="space-y-6">
      {/* Sticky top controls */}
      <div className="sticky top-0 z-10 -mx-4 border-b border-zinc-200 bg-white/90 px-4 py-3 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* Language Switcher */}
            <div className="inline-flex rounded-lg border border-zinc-200 p-0.5 dark:border-zinc-800">
              {(
                [
                  ['en', 'EN'],
                  ['zh_hk', '繁'],
                  ['zh_cn', '簡'],
                ] as [Lang, string][]
              ).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`rounded-md px-3 py-1 text-sm font-medium transition ${
                    lang === code
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {effectiveUpdatedAt && (
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                {t.lastUpdated(formatHKT(effectiveUpdatedAt, lang))}
              </span>
            )}
          </div>

          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            {t.count(filtered.length)}
          </span>
        </div>

        {/* Team Filter Pills */}
        {teams.length > 0 && (
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedTeam('ALL')}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                selectedTeam === 'ALL'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
              }`}
            >
              {t.allTeams}
            </button>
            {teams.map((team) => (
              <button
                key={team}
                type="button"
                onClick={() => setSelectedTeam(team)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                  selectedTeam === team
                    ? 'bg-emerald-600 text-white'
                    : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                }`}
              >
                {team}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Article Grid */}
      {filtered.length === 0 ? (
        <p className="py-12 text-center text-sm text-zinc-500">{t.empty}</p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((article) => {
            const title =
              lang === 'en'
                ? article.title_en
                : lang === 'zh_hk'
                  ? article.title_zh_hk
                  : article.title_zh_cn;
            const summary =
              lang === 'en'
                ? article.summary_en
                : lang === 'zh_hk'
                  ? article.summary_zh_hk
                  : article.summary_zh_cn;

            return (
              <article
                key={article.id}
                className="flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm transition hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900"
              >
                {article.image_url && (
                  <ArticleImage src={article.image_url} alt={title} />
                )}
                <div className="flex flex-1 flex-col p-4">
                  <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                    <span className="rounded bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {article.team}
                    </span>
                    <time className="text-zinc-500 dark:text-zinc-400">
                      {formatHKT(article.published_at, lang)} HKT
                    </time>
                  </div>

                  <h2 className="mb-2 line-clamp-2 text-base font-semibold leading-snug text-zinc-900 dark:text-zinc-100">
                    {title}
                  </h2>

                  {summary && (
                    <p className="mb-4 line-clamp-3 flex-1 text-sm text-zinc-600 dark:text-zinc-400">
                      {summary}
                    </p>
                  )}

                  <div className="mt-auto flex items-center justify-between pt-2 text-xs">
                    <span className="text-zinc-400">{article.league}</span>
                    <a
                      href={article.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      {t.readMore}
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}