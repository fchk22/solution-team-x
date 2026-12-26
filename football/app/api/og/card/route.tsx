import { ImageResponse } from 'next/og';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const cookieStore = await cookies();
  const adminSecret = process.env.ADMIN_SECRET;
  const isAdmin =
    Boolean(adminSecret) && cookieStore.get('solx_admin')?.value === adminSecret;

  if (!isAdmin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const articleId = searchParams.get('articleId');
  const slide = searchParams.get('slide') || '1';

  if (!articleId) {
    return NextResponse.json({ error: 'Missing articleId' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from('articles')
    .select('title_en, title_zh_hk, summary_en, team, source')
    .eq('id', articleId)
    .maybeSingle();

  const team = data?.team && data.team !== 'General' ? data.team : 'Premier League';
  const headline = data?.title_zh_hk || data?.title_en || 'Premier League Update';
  const subline = data?.summary_en || data?.source || '@football.solx';

  return new ImageResponse(
    (
      <div
        style={{
          width: '1080px',
          height: '1350px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '72px',
          background: 'linear-gradient(160deg, #09090b 0%, #18181b 55%, #14532d 100%)',
          color: '#fafafa',
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '28px',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: '#a1a1aa',
          }}
        >
          <span>@football.solx</span>
          <span>Slide {slide}</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignSelf: 'flex-start',
              padding: '10px 22px',
              borderRadius: '999px',
              backgroundColor: 'rgba(34, 197, 94, 0.18)',
              border: '1px solid rgba(74, 222, 128, 0.45)',
              color: '#86efac',
              fontSize: '26px',
              fontWeight: 600,
            }}
          >
            {team}
          </div>

          <div
            style={{
              fontSize: '64px',
              fontWeight: 700,
              lineHeight: 1.15,
              letterSpacing: '-0.02em',
            }}
          >
            {headline}
          </div>

          <div
            style={{
              fontSize: '30px',
              lineHeight: 1.45,
              color: '#d4d4d8',
            }}
          >
            {subline.slice(0, 220)}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid rgba(255, 255, 255, 0.16)',
            paddingTop: '28px',
            fontSize: '24px',
            color: '#a1a1aa',
          }}
        >
          <span>Premier League Daily Pack</span>
          <span>1080 × 1350</span>
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 1350,
    }
  );
}
