import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/server';

export const maxDuration = 60;

const FEEDS = [
  {
    source: 'sky_sports',
    url: 'https://www.skysports.com/rss/12040',
  },
  {
    source: 'espn',
    url: 'https://www.espn.com/espn/rss/soccer/news',
  },
  {
    source: 'the_sun',
    url: 'https://www.thesun.co.uk/sport/football/premierleague/feed/',
  },
  {
    source: 'mirror',
    url: 'https://www.mirror.co.uk/sport/football/news/?service=rss',
  },
];

const MAX_PER_FEED = 12;
const MAX_TOTAL_ENRICH = 10;
const MAX_IMAGE_REFRESH = 4;
const CONCURRENCY = 4;
const TIME_BUDGET_MS = 45_000;

const EnrichedSchema = z.object({
  is_premier_league: z.boolean().catch(false),
  league: z
    .string()
    .nullable()
    .optional()
    .transform((v) => (v && v.trim().length > 0 ? v.trim() : 'Premier League')),
  team: z
    .string()
    .nullable()
    .optional()
    .transform((v) => (v && v.trim().length > 0 ? v.trim() : 'General')),
  tags: z
    .array(z.string())
    .nullable()
    .optional()
    .transform((v) => (v ?? []).map((t) => t.trim()).filter(Boolean)),
  title_zh_hk: z.string().nullable().optional(),
  summary_zh_hk: z.string().nullable().optional(),
  title_zh_cn: z.string().nullable().optional(),
  summary_zh_cn: z.string().nullable().optional(),
});

type RawItem = {
  source: string;
  external_id: string;
  url: string;
  image_url: string | null;
  title_en: string;
  summary_en: string;
  published_at: string;
};

function getFetchedSlotHKT(): string {
  const now = new Date();
  const hkt = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const yyyy = hkt.getUTCFullYear();
  const mm = String(hkt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(hkt.getUTCDate()).padStart(2, '0');
  const hour = hkt.getUTCHours();
  const slot = hour < 10 ? '0600' : hour < 16 ? '1200' : '1800';
  return `${yyyy}-${mm}-${dd}-${slot}`;
}

function decodeXml(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, '')
    .trim();
}

function isLikelyLowResUrl(url: string): boolean {
  const lower = url.toLowerCase();
  if (
    lower.includes('placeholder') ||
    lower.includes('sprite') ||
    lower.includes('logo') ||
    lower.includes('/icon') ||
    lower.includes('avatar')
  ) {
    return true;
  }
  const dimMatch = lower.match(/(?:width|w|h|size)[=_/-](\d{2,4})/i);
  if (dimMatch && Number(dimMatch[1]) < 500) {
    return true;
  }
  return false;
}

function normalizeImageUrl(url: string | null, baseUrl?: string): string | null {
  if (!url) return null;
  let cleaned = url.replace(/&amp;/g, '&').trim();

  if (baseUrl && !cleaned.startsWith('http')) {
    try {
      cleaned = new URL(cleaned, baseUrl).toString();
    } catch {
      return null;
    }
  }
  if (!cleaned.startsWith('http')) return null;

  if (cleaned.includes('i2-prod.mirror.co.uk') || cleaned.includes('i3-prod.mirror.co.uk')) {
    cleaned = cleaned.replace(/\/s\d+x\d+\//i, '/s1200x675/');
  }

  try {
    const u = new URL(cleaned);
    const w = Number(u.searchParams.get('w') || u.searchParams.get('width') || 0);
    if (w > 0 && w < 600) {
      u.searchParams.delete('w');
      u.searchParams.delete('width');
      u.searchParams.delete('h');
      u.searchParams.delete('height');
      cleaned = u.toString();
    }
  } catch {
    // Keep cleaned string
  }

  return isLikelyLowResUrl(cleaned) ? null : cleaned;
}

async function fetchOgImage(articleUrl: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const res = await fetch(articleUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!res.ok) return null;

    const html = await res.text();
    const matches = [
      html.match(/<meta[^>]+property=["']og:image:secure_url["'][^>]+content=["']([^"']+)["']/i)?.[1],
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1],
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)?.[1],
      html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i)?.[1],
    ];

    for (const m of matches) {
      const normalized = normalizeImageUrl(m ?? null, articleUrl);
      if (normalized) return normalized;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function parseRss(xml: string, source: string): RawItem[] {
  const items: RawItem[] = [];
  const itemMatches = xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi);

  for (const match of itemMatches) {
    const block = match[1];
    const title = decodeXml(block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '');
    const link =
      decodeXml(block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] ?? '') ||
      decodeXml(block.match(/<link[^>]+href=["']([^"']+)["']/i)?.[1] ?? '');
    const guid = decodeXml(block.match(/<guid[^>]*>([\s\S]*?)<\/guid>/i)?.[1] ?? link);
    const description = decodeXml(
      block.match(/<description[^>]*>([\s\S]*?)<\/description>/i)?.[1] ?? ''
    );
    const pubDate = block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1];

    const candidates = [
      block.match(/<media:content[^>]*url=["']([^"']+)["']/i)?.[1],
      block.match(/<enclosure[^>]*url=["']([^"']+)["']/i)?.[1],
      block.match(/<media:thumbnail[^>]*url=["']([^"']+)["']/i)?.[1],
    ];

    let chosenImage: string | null = null;
    for (const cand of candidates) {
      const normalized = normalizeImageUrl(cand ?? null, link);
      if (normalized) {
        chosenImage = normalized;
        break;
      }
    }

    if (!title || !link) continue;

    items.push({
      source,
      external_id: guid || link,
      url: link,
      image_url: chosenImage,
      title_en: title,
      summary_en: description,
      published_at: pubDate ? new Date(pubDate).toISOString() : new Date().toISOString(),
    });
  }

  return items.slice(0, MAX_PER_FEED);
}

async function enrichWithOpenRouter(item: RawItem) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const model = process.env.OPENROUTER_MODEL || 'deepseek/deepseek-v4.1-flash';

  if (!apiKey) {
    throw new Error('Missing OPENROUTER_API_KEY');
  }

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    signal: AbortSignal.timeout(20_000),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are a Premier League football news editor. Return ONLY valid JSON with keys: is_premier_league, league, team, tags, title_zh_hk, summary_zh_hk, title_zh_cn, summary_zh_cn. ' +
            'Set is_premier_league to true ONLY if the article is primarily about the English Premier League (its clubs, players, managers, transfers, or matches). ' +
            'Set is_premier_league to false for tennis, rugby, NWSL, MLS, La Liga, Serie A, Bundesliga, or other non-Premier League sports/leagues. ' +
            'If is_premier_league is true, set league strictly to "Premier League". ' +
            'Set team to the single primary Premier League club name in English (e.g. "Arsenal", "Liverpool"), or "General" if league-wide. ' +
            'Use standard Hong Kong Traditional Chinese football terms for *_zh_hk and Mainland Simplified Chinese for *_zh_cn. ' +
            'tags must be an array of short English strings (club names, players, or topics).',
        },
        {
          role: 'user',
          content: JSON.stringify({
            title_en: item.title_en,
            summary_en: item.summary_en,
          }),
        },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`OpenRouter error ${res.status}: ${await res.text()}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('OpenRouter returned empty content');
  }

  const cleanedContent = String(content)
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const rawJson = JSON.parse(cleanedContent);
  const parsed = EnrichedSchema.safeParse(rawJson);
  if (!parsed.success) {
    console.error('Zod validation failed:', item.url, parsed.error.flatten());
    throw new Error('Invalid OpenRouter JSON schema');
  }

  const d = parsed.data;
  const fallbackTitle = item.title_en;
  const fallbackSummary = item.summary_en || null;

  return {
    is_premier_league: d.is_premier_league,
    league: d.league,
    team: d.team,
    tags: d.tags,
    title_zh_hk: d.title_zh_hk?.trim() || fallbackTitle,
    summary_zh_hk: d.summary_zh_hk?.trim() || fallbackSummary,
    title_zh_cn: d.title_zh_cn?.trim() || fallbackTitle,
    summary_zh_cn: d.summary_zh_cn?.trim() || fallbackSummary,
  };
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  startedAt: number,
  onSkippedBudget: () => void,
  worker: (item: T) => Promise<void>
) {
  let index = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      if (Date.now() - startedAt > TIME_BUDGET_MS) {
        onSkippedBudget();
        return;
      }
      const current = items[index++];
      await worker(current);
    }
  });
  await Promise.all(runners);
}

export async function GET(request: Request) {
  const startedAt = Date.now();
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get('authorization');

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = createAdminClient();
  const fetchedSlot = getFetchedSlotHKT();

  const rawItems: RawItem[] = [];
  const feedStatus: Record<string, string> = {};

  for (const feed of FEEDS) {
    if (Date.now() - startedAt > TIME_BUDGET_MS) {
      feedStatus[feed.source] = 'skipped_budget';
      continue;
    }
    try {
      const res = await fetch(feed.url, {
        next: { revalidate: 0 },
        signal: AbortSignal.timeout(8000),
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; FootballNewsBot/1.0)',
          Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
        },
      });
      if (!res.ok) {
        feedStatus[feed.source] = `http_${res.status}`;
        continue;
      }
      const xml = await res.text();
      const parsed = parseRss(xml, feed.source);
      feedStatus[feed.source] = `ok_${parsed.length}`;
      rawItems.push(...parsed);
    } catch (err) {
      console.error(`Feed fetch failed (${feed.source}):`, err);
      feedStatus[feed.source] = 'error';
    }
  }

  // Deduplicate within the same batch by external_id
  const uniqueItems = Array.from(
    new Map(rawItems.map((item) => [item.external_id, item])).values()
  );

  const existingIds = new Set<string>();
  const existingMap = new Map<string, { id: string; image_url: string | null }>();

  if (uniqueItems.length > 0) {
    const { data: existingRows } = await supabase
      .from('articles')
      .select('id, external_id, image_url')
      .in(
        'external_id',
        uniqueItems.map((i) => i.external_id)
      );

    for (const row of existingRows ?? []) {
      existingIds.add(row.external_id);
      existingMap.set(row.external_id, { id: row.id, image_url: row.image_url });
    }
  }

  const newItems = uniqueItems
    .filter((i) => !existingIds.has(i.external_id))
    .slice(0, MAX_TOTAL_ENRICH);

  const results = {
    fetched: rawItems.length,
    unique: uniqueItems.length,
    inserted: 0,
    updated_images: 0,
    skipped_existing: existingIds.size,
    skipped_non_pl: 0,
    skipped_time_budget: 0,
    errors: 0,
  };

  // Refresh images on a small set of existing articles only when time budget allows
  const existingToRefresh = uniqueItems
    .filter((i) => existingIds.has(i.external_id) && !existingMap.get(i.external_id)?.image_url)
    .slice(0, MAX_IMAGE_REFRESH);

  await runWithConcurrency(
    existingToRefresh,
    CONCURRENCY,
    startedAt,
    () => {
      results.skipped_time_budget += 1;
    },
    async (item) => {
      try {
        const ogImage = await fetchOgImage(item.url);
        const existingRow = existingMap.get(item.external_id);
        if (ogImage && existingRow && ogImage !== existingRow.image_url) {
          await supabase.from('articles').update({ image_url: ogImage }).eq('id', existingRow.id);
          results.updated_images += 1;
        }
      } catch {
        // Non-fatal
      }
    }
  );

  await runWithConcurrency(
    newItems,
    CONCURRENCY,
    startedAt,
    () => {
      results.skipped_time_budget += 1;
    },
    async (item) => {
      try {
        const [enriched, ogImage] = await Promise.all([
          enrichWithOpenRouter(item),
          fetchOgImage(item.url),
        ]);

        if (!enriched.is_premier_league) {
          results.skipped_non_pl += 1;
          return;
        }

        const imageUrl = ogImage ?? item.image_url;

        const { error } = await supabase.from('articles').upsert(
          {
            source: item.source,
            external_id: item.external_id,
            url: item.url,
            image_url: imageUrl,
            league: 'Premier League',
            team: enriched.team,
            tags: enriched.tags,
            title_en: item.title_en,
            summary_en: item.summary_en,
            title_zh_hk: enriched.title_zh_hk,
            summary_zh_hk: enriched.summary_zh_hk,
            title_zh_cn: enriched.title_zh_cn,
            summary_zh_cn: enriched.summary_zh_cn,
            published_at: item.published_at,
            fetched_slot: fetchedSlot,
          },
          { onConflict: 'external_id' }
        );

        if (error) {
          console.error('Supabase upsert error:', item.url, error);
          results.errors += 1;
        } else {
          results.inserted += 1;
        }
      } catch (err) {
        console.error('Ingest item failed:', item.external_id, err);
        results.errors += 1;
      }
    }
  );

  return NextResponse.json({
    ok: true,
    elapsedMs: Date.now() - startedAt,
    fetchedSlot,
    feedStatus,
    ...results,
  });
}