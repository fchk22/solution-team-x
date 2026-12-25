import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/server';
import { normalizeBullets, normalizePlayerNames } from '@/lib/players';

export const maxDuration = 60;

const FEEDS = [
  {
    source: 'the_sun',
    url: 'https://www.thesun.co.uk/sport/football/premierleague/feed/',
  },
  {
    source: 'bbc_sport',
    url: 'https://feeds.bbci.co.uk/sport/football/rss.xml',
  },
  {
    source: 'the_guardian',
    url: 'https://www.theguardian.com/football/rss',
  },
  {
    source: 'talksport',
    url: 'https://talksport.com/football/premier-league/feed/',
  },
  {
    source: 'sky_sports',
    url: 'https://www.skysports.com/rss/12040',
  },
  {
    source: 'mirror',
    url: 'https://www.mirror.co.uk/sport/football/news/?service=rss',
  },
  {
    source: 'espn',
    url: 'https://www.espn.com/espn/rss/soccer/news',
  },
];

const MAX_PER_FEED = 12;
const MAX_TOTAL_ENRICH = 8;
const MAX_IMAGE_REFRESH = 4;
const CONCURRENCY = 4;
const TIME_BUDGET_MS = 35_000;
const RETRY_BUDGET_MS = 22_000;
const OPENROUTER_TIMEOUT_MS = 16_000;

const NON_PL_PATTERN =
  /\b(mls|nwsl|la liga|serie a|bundesliga|ligue 1|copa america|concacaf|uswnt|usmnt|womens? super league|wsl|scottish|spfl|championship|league one|league two|tennis|rugby|golf|f1|formula 1|nba|nfl|mlb)\b/i;

const PL_HINT_PATTERN =
  /\b(premier league|epl|arsenal|aston villa|bournemouth|brentford|brighton|chelsea|crystal palace|everton|fulham|ipswich|leicester|liverpool|man(?:chester)? city|man(?:chester)? utd|manchester united|newcastle|nottingham forest|southampton|tottenham|spurs|west ham|wolves|wolverhampton)\b/i;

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
  title_zh_cn: z.string().nullable().optional(),
  bullets_en: z.array(z.string()).length(5),
  bullets_zh_hk: z.array(z.string()).length(5),
  bullets_zh_cn: z.array(z.string()).length(5),
});

const BULLETS_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'is_premier_league',
    'league',
    'team',
    'tags',
    'title_zh_hk',
    'title_zh_cn',
    'bullets_en',
    'bullets_zh_hk',
    'bullets_zh_cn',
  ],
  properties: {
    is_premier_league: { type: 'boolean' },
    league: { type: 'string' },
    team: { type: 'string' },
    tags: { type: 'array', items: { type: 'string' } },
    title_zh_hk: { type: 'string' },
    title_zh_cn: { type: 'string' },
    bullets_en: { type: 'array', items: { type: 'string' }, minItems: 5, maxItems: 5 },
    bullets_zh_hk: { type: 'array', items: { type: 'string' }, minItems: 5, maxItems: 5 },
    bullets_zh_cn: { type: 'array', items: { type: 'string' }, minItems: 5, maxItems: 5 },
  },
} as const;

type RawItem = {
  source: string;
  external_id: string;
  url: string;
  image_url: string | null;
  title_en: string;
  summary_en: string;
  published_at: string;
};

function scorePlCandidate(item: RawItem): number {
  const hay = `${item.title_en} ${item.summary_en} ${item.url}`;
  let score = 0;
  if (item.source === 'the_sun' && item.url.includes('/premierleague/')) score += 5;
  if (item.source === 'talksport' && item.url.includes('/premier-league/')) score += 5;
  if (item.source === 'bbc_sport' || item.source === 'the_guardian') score += 2;
  if (PL_HINT_PATTERN.test(hay)) score += 4;
  if (NON_PL_PATTERN.test(hay)) score -= 6;
  return score;
}

function getFetchedSlotHKT(): string {
  const now = new Date();
  const hkt = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const yyyy = hkt.getUTCFullYear();
  const mm = String(hkt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(hkt.getUTCDate()).padStart(2, '0');
  const hh = String(hkt.getUTCHours()).padStart(2, '0');
  const min = String(hkt.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}-${hh}${min}`;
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
  const timer = setTimeout(() => controller.abort(), 3000);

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

async function callOpenRouter(
  apiKey: string,
  model: string,
  item: RawItem,
  useStrictSchema: boolean,
  maxTokens: number
) {
  const messages = [
    {
      role: 'system',
      content: [
        'You are a Premier League football news editor.',
        'Summarize the RSS item into EXACTLY 5 short, complete, factual bullet points (each under 22 words or 35 Chinese characters, ending with punctuation) in English (bullets_en), Hong Kong Traditional Chinese (bullets_zh_hk), and Mainland Simplified Chinese (bullets_zh_cn).',
        'Do NOT translate or reproduce full articles.',
        'Keep short localized titles in title_zh_hk and title_zh_cn (do not alter title_en).',
        'Set is_premier_league to true ONLY if primarily about the English Premier League; if true, set league to "Premier League".',
        'Set team to the single primary Premier League club name in English (e.g. "Arsenal", "Liverpool") or "General".',
        'In title_zh_hk, bullets_zh_hk, title_zh_cn, and bullets_zh_cn, EVERY football player or manager mention MUST dynamically include their English name in parentheses on first mention in each field, e.g. 般奴費南迪斯 (Bruno Fernandes). Do NOT wrap club names in parentheses.',
      ].join(' '),
    },
    {
      role: 'user',
      content: JSON.stringify({
        title_en: item.title_en,
        summary_en: item.summary_en,
      }),
    },
  ];

  const payload: Record<string, unknown> = {
    model,
    temperature: 0.2,
    max_tokens: maxTokens,
    plugins: [{ id: 'response-healing' }],
    messages,
  };

  if (useStrictSchema) {
    payload.response_format = {
      type: 'json_schema',
      json_schema: {
        name: 'pl_bullets_summary',
        strict: true,
        schema: BULLETS_JSON_SCHEMA,
      },
    };
  } else {
    payload.response_format = { type: 'json_object' };
  }

  return fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    signal: AbortSignal.timeout(OPENROUTER_TIMEOUT_MS),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://football.solutionteamx.com',
      'X-Title': 'Premier League News',
    },
    body: JSON.stringify(payload),
  });
}

async function parseAndValidateChoice(res: Response, model: string, item: RawItem) {
  if (!res.ok) {
    const bodyText = await res.text();
    throw new Error(`OpenRouter ${res.status} (${model}): ${bodyText.slice(0, 240)}`);
  }

  const data = await res.json();
  const choice = data?.choices?.[0];
  if (!choice) {
    throw new Error(`OpenRouter empty choice (${model})`);
  }

  if (choice.finish_reason === 'length') {
    throw new Error(`TRUNCATED_LENGTH (${model})`);
  }

  const content = choice?.message?.content;
  if (!content) {
    throw new Error(`OpenRouter empty content (finish_reason=${choice.finish_reason})`);
  }

  const cleanedContent = String(content)
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const rawJson = JSON.parse(cleanedContent);
  const parsed = EnrichedSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new Error(`Zod validation failed: ${parsed.error.issues[0]?.message ?? 'invalid'}`);
  }

  const d = parsed.data;
  const fallbackTitle = item.title_en;

  const bulletsEn = normalizeBullets(d.bullets_en, 'en');
  const bulletsHk = normalizeBullets(d.bullets_zh_hk, 'zh_hk');
  const bulletsCn = normalizeBullets(d.bullets_zh_cn, 'zh_cn');

  if (bulletsEn.length !== 5 || bulletsHk.length !== 5 || bulletsCn.length !== 5) {
    throw new Error('Incomplete 5-bullet arrays after normalization');
  }

  return {
    is_premier_league: d.is_premier_league,
    league: d.league,
    team: d.team,
    tags: d.tags,
    title_zh_hk: normalizePlayerNames(d.title_zh_hk?.trim() || fallbackTitle),
    title_zh_cn: normalizePlayerNames(d.title_zh_cn?.trim() || fallbackTitle),
    bullets_en: bulletsEn,
    bullets_zh_hk: bulletsHk,
    bullets_zh_cn: bulletsCn,
    enrichment_status: 'done' as const,
  };
}

async function enrichWithOpenRouter(item: RawItem, startedAt: number) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const model = process.env.OPENROUTER_MODEL || 'deepseek/deepseek-v4.1-flash';

  if (!apiKey) {
    throw new Error('Missing OPENROUTER_API_KEY');
  }

  let res = await callOpenRouter(apiKey, model, item, true, 3200);
  if (res.status === 400 || res.status === 404 || res.status === 422) {
    res = await callOpenRouter(apiKey, model, item, false, 3200);
  }

  try {
    return await parseAndValidateChoice(res, model, item);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.startsWith('TRUNCATED_LENGTH') || Date.now() - startedAt > RETRY_BUDGET_MS) {
      throw err;
    }
    const retryRes = await callOpenRouter(apiKey, model, item, false, 4096);
    return await parseAndValidateChoice(retryRes, model, item);
  }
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

  await Promise.allSettled(
    FEEDS.map(async (feed) => {
      try {
        const res = await fetch(feed.url, {
          next: { revalidate: 0 },
          signal: AbortSignal.timeout(5000),
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; FootballNewsBot/1.0)',
            Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
          },
        });
        if (!res.ok) {
          feedStatus[feed.source] = `http_${res.status}`;
          return;
        }
        const xml = await res.text();
        const parsed = parseRss(xml, feed.source);
        feedStatus[feed.source] = `ok_${parsed.length}`;
        rawItems.push(...parsed);
      } catch (err) {
        console.error(`Feed fetch failed (${feed.source}):`, err);
        feedStatus[feed.source] = 'error';
      }
    })
  );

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
    .sort((a, b) => scorePlCandidate(b) - scorePlCandidate(a))
    .slice(0, MAX_TOTAL_ENRICH);

  const sampleErrors: string[] = [];
  const recordError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('Ingest error:', msg);
    if (sampleErrors.length < 3) sampleErrors.push(msg);
  };

  const results = {
    fetched: rawItems.length,
    unique: uniqueItems.length,
    inserted: 0,
    backfilled: 0,
    updated_images: 0,
    skipped_existing: existingIds.size,
    skipped_non_pl: 0,
    skipped_time_budget: 0,
    errors: 0,
  };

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
          enrichWithOpenRouter(item, startedAt),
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
            summary_zh_hk: enriched.bullets_zh_hk[0] ?? item.summary_en ?? null,
            title_zh_cn: enriched.title_zh_cn,
            summary_zh_cn: enriched.bullets_zh_cn[0] ?? item.summary_en ?? null,
            bullets_en: enriched.bullets_en,
            bullets_zh_hk: enriched.bullets_zh_hk,
            bullets_zh_cn: enriched.bullets_zh_cn,
            enrichment_status: enriched.enrichment_status,
            published_at: item.published_at,
            fetched_slot: fetchedSlot,
          },
          { onConflict: 'external_id' }
        );

        if (error) {
          results.errors += 1;
          recordError(`Supabase upsert: ${error.message}`);
        } else {
          results.inserted += 1;
        }
      } catch (err) {
        results.errors += 1;
        recordError(err);
      }
    }
  );

  const remainingSlots = Math.max(0, MAX_TOTAL_ENRICH - results.inserted);
  if (remainingSlots > 0 && Date.now() - startedAt < RETRY_BUDGET_MS) {
    const { data: pendingRows } = await supabase
      .from('articles')
      .select(
        'id, source, external_id, url, image_url, title_en, summary_en, published_at, enrichment_status'
      )
      .or('enrichment_status.is.null,enrichment_status.neq.done')
      .limit(remainingSlots);

    await runWithConcurrency(
      pendingRows ?? [],
      CONCURRENCY,
      startedAt,
      () => {
        results.skipped_time_budget += 1;
      },
      async (row) => {
        try {
          const enriched = await enrichWithOpenRouter(
            {
              source: row.source,
              external_id: row.external_id,
              url: row.url,
              image_url: row.image_url,
              title_en: row.title_en,
              summary_en: row.summary_en ?? '',
              published_at: row.published_at,
            },
            startedAt
          );

          const { error } = await supabase
            .from('articles')
            .update({
              league: enriched.is_premier_league ? 'Premier League' : 'Other',
              team: enriched.team,
              tags: enriched.tags,
              title_zh_hk: enriched.title_zh_hk,
              summary_zh_hk: enriched.bullets_zh_hk[0] ?? row.summary_en ?? null,
              title_zh_cn: enriched.title_zh_cn,
              summary_zh_cn: enriched.bullets_zh_cn[0] ?? row.summary_en ?? null,
              bullets_en: enriched.bullets_en,
              bullets_zh_hk: enriched.bullets_zh_hk,
              bullets_zh_cn: enriched.bullets_zh_cn,
              enrichment_status: enriched.enrichment_status,
            })
            .eq('id', row.id);

          if (error) {
            results.errors += 1;
            recordError(`Supabase backfill: ${error.message}`);
          } else {
            results.backfilled += 1;
          }
        } catch (err) {
          results.errors += 1;
          recordError(err);
        }
      }
    );
  }

  return NextResponse.json({
    ok: true,
    elapsedMs: Date.now() - startedAt,
    fetchedSlot,
    feedStatus,
    ...results,
    sampleErrors,
  });
}