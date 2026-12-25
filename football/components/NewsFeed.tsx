'use client';

import { useMemo, useState } from 'react';
import { normalizeBullets, normalizePlayerNames } from '@/lib/players';

export type Lang = 'en' | 'zh_hk' | 'zh_cn';

export type Article = {
  id: string;
  source: string;
  url: string;
  image_url: string | null;
  league: string | null;
  team: string | null;
  tags: string[] | null;
  title_en: string;
  summary_en: string | null;
  title_zh_hk: string | null;
  summary_zh_hk: string | null;
  title_zh_cn: string | null;
  summary_zh_cn: string | null;
  bullets_en?: string[] | null;
  bullets_zh_hk?: string[] | null;
  bullets_zh_cn?: string[] | null;
  enrichment_status?: string | null;
  published_at: string;
  fetched_slot: string | null;
};

const UI_COPY: Record<
  Lang,
  {
    disclaimer: string;
    allTeams: string;
    articleCount: (n: number) => string;
    updatedAt: string;
    readOriginal: string;
    empty: string;
  }
> = {
  en: {
    disclaimer:
      'AI-generated 5-point summaries and bilingual player labels are provided for quick reading and may contain inaccuracies. Always verify details with the original source.',
    allTeams: 'All Teams',
    articleCount: (n) => `${n} ${n === 1 ? 'article' : 'articles'}`,
    updatedAt: 'Last updated',
    readOriginal: 'Read original →',
    empty: 'No Premier League articles match this filter.',
  },
  zh_hk: {
    disclaimer:
      '此頁 5 點摘要及中英球員標註由 AI 自動整理，僅供快速參考，或有出入；請以原文為準。',
    allTeams: '全部球隊',
    articleCount: (n) => `共 ${n} 篇文章`,
    updatedAt: '最後更新於',
    readOriginal: '閱讀原文 →',
    empty: '目前沒有符合此篩選條件的英超新聞。',
  },
  zh_cn: {
    disclaimer:
      '本页 5 点摘要及中英球员标注由 AI 自动整理，仅供参考，可能存在偏差；请以原文为准。',
    allTeams: '全部球队',
    articleCount: (n) => `共 ${n} 篇文章`,
    updatedAt: '最后更新于',
    readOriginal: '阅读原文 →',
    empty: '当前没有符合此筛选条件的英超新闻。',
  },
};

function formatSlotHKT(slot: string | null, lang: Lang): string | null {
  if (!slot) return null;
  const match = slot.match(/^(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})$/);
  if (!match) return slot;
  const [, , mm, dd, hh, min] = match;
  if (lang === 'en') return `${Number(mm)}/${Number(dd)} ${hh}:${min} HKT`;
  if (lang === 'zh_cn') return `${Number(mm)}月${Number(dd)}日 ${hh}:${min} HKT`;
  return `${Number(mm)}月${Number(dd)}日 ${hh}:${min} HKT`;
}

function getTitle(article: Article, lang: Lang): string {
  if (lang === 'zh_hk') {
    return normalizePlayerNames(article.title_zh_hk || article.title_en);
  }
  if (lang === 'zh_cn') {
    return normalizePlayerNames(article.title_zh_cn || article.title_en);
  }
  return article.title_en;
}

function getBullets(article: Article, lang: Lang): string[] {
  const raw =
    lang === 'zh_hk'
      ? article.bullets_zh_hk
      : lang === 'zh_cn'
        ? article.bullets_zh_cn
        : article.bullets_en;

  const normalized = normalizeBullets(raw, lang);
  if (normalized.length > 0) return normalized;

  const fallback =
    lang === 'zh_hk'
      ? article.summary_zh_hk || article.summary_en
      : lang === 'zh_cn'
        ? article.summary_zh_cn || article.summary_en
        : article.summary_en;

  return fallback ? [normalizePlayerNames(fallback)] : [];
}

export default function NewsFeed({ articles }: { articles: Article[] }) {
  const [lang, setLang] = useState<Lang>('zh_hk');
  const [selectedTeam, setSelectedTeam] = useState<string>('ALL');

  const copy = UI_COPY[lang];

  const teams = useMemo(() => {
    const set = new Set<string>();
    for (const a of articles) {
      if (a.team && a.team !== 'General') {
        set.add(a.team);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [articles]);

  const filtered = useMemo(() => {
    if (selectedTeam === 'ALL') return articles;
    return articles.filter((a) => a.team === selectedTeam);
  }, [articles, selectedTeam]);

  const latestSlot = useMemo(() => {
    for (const a of articles) {
      if (a.fetched_slot) return a.fetched_slot;
    }
    return null;
  }, [articles]);

  const formattedSlot = formatSlotHKT(latestSlot, lang);

  return (
    <div className="space-y-6">
      <div
        role="note"
        className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
      >
        {copy.disclaimer}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5">
            {(
              [
                ['en', 'EN'],
                ['zh_hk', '繁'],
                ['zh_cn', '簡'],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`rounded-md px-3 py-1 text-sm font-medium transition ${
                  lang === code
                    ? 'bg-zinc-900 text-white'
                    : 'text-zinc-700 hover:text-zinc-950'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {formattedSlot && (
            <span className="text-sm text-zinc-500">
              {copy.updatedAt} {formattedSlot}
            </span>
          )}
        </div>

        <span className="text-sm text-zinc-500">{copy.articleCount(filtered.length)}</span>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedTeam('ALL')}
          className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
            selectedTeam === 'ALL'
              ? 'bg-emerald-700 text-white'
              : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100'
          }`}
        >
          {copy.allTeams}
        </button>
        {teams.map((team) => (
          <button
            key={team}
            type="button"
            onClick={() => setSelectedTeam(team)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
              selectedTeam === team
                ? 'bg-emerald-700 text-white'
                : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100'
            }`}
          >
            {team}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center text-zinc-500">
          {copy.empty}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {filtered.map((article) => {
            const title = getTitle(article, lang);
            const bullets = getBullets(article, lang);

            return (
              <article
                key={article.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm"
              >
                {article.image_url && (
                  <div className="aspect-video w-full overflow-hidden bg-zinc-100">
                    <img
                      src={article.image_url}
                      alt={article.title_en}
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2 text-xs text-zinc-500">
                      <span className="font-medium text-emerald-700">
                        {article.team || 'General'}
                      </span>
                      <span>{article.source}</span>
                    </div>

                    <h2 className="mb-3 text-lg font-semibold leading-snug text-zinc-950">
                      {title}
                    </h2>

                    <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-zinc-700">
                      {bullets.map((bullet, idx) => (
                        <li key={idx}>{bullet}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3 text-xs text-zinc-500">
                    <span>{article.league || 'Premier League'}</span>
                    <a
                      href={article.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-emerald-700 hover:underline"
                    >
                      {copy.readOriginal}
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
