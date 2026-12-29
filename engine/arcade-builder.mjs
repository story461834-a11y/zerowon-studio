import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ARCADE_DIR = path.join(ROOT, 'arcade');
const STATE_PATH = path.join(ARCADE_DIR, 'data', 'studio-state.json');

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function rebuildArcadeSite({ dashboardUrl = '' } = {}) {
  if (!fs.existsSync(STATE_PATH)) {
    throw new Error(`Studio state file not found: ${STATE_PATH}`);
  }
  const state = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
  const shipped = (state.projects || []).filter((p) => p.status === 'shipped');
  const dropped = (state.projects || []).filter((p) => p.status === 'dropped');

  fs.writeFileSync(
    path.join(ARCADE_DIR, 'catalog.json'),
    JSON.stringify(
      {
        studioName: state.studioName,
        updatedAt: new Date().toISOString(),
        shippedCount: shipped.length,
        droppedCount: dropped.length,
        departments: state.departments,
        projects: shipped,
      },
      null,
      2
    ) + '\n'
  );

  const cardsHtml = shipped
    .map((p) => {
      const thumbRel = p.screenshotRel || `apps/${p.slug}/preview.svg`;
      const appRel = `apps/${p.slug}/index.html`;
      const deptText = p.department === 'game' ? '모바일 미니게임 팀' : '유틸·장난감 팀';
      const deptCls = p.department === 'game' ? 'badge-game' : 'badge-util';
      const rejCount = Array.isArray(p.rejectionHistory) ? p.rejectionHistory.length : 0;
      return `
      <article class="card">
        <a href="${esc(appRel)}" class="thumb-link">
          <img src="${esc(thumbRel)}" alt="${esc(p.title)} 모바일 미리보기" loading="lazy">
        </a>
        <div class="body">
          <div class="badges">
            <span class="badge ${deptCls}">${deptText}</span>
            <span class="badge badge-qa">QA ${Number(p.qaScore || 0)}점</span>
            <span class="badge">${rejCount}회 반려 극복</span>
          </div>
          <h2>${esc(p.title)}</h2>
          <p>${esc(p.tagline || p.concept || '')}</p>
          <a href="${esc(appRel)}" class="play-btn">모바일에서 바로 플레이</a>
        </div>
      </article>`;
    })
    .join('\n');

  const basePagesUrl = (process.env.ARCADE_BASE_URL || 'https://zerowon-arcade.cloud.run').replace(/\/+$/, '');
  const html = `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="dark light">
  <meta name="description" content="자본금 0원 24시간 자율 AI 앱·게임 공방 ZeroWon Studio에서 QA 80점을 돌파한 무료 모바일 웹게임과 인터랙티브 툴 아케이드">
  <meta property="og:type" content="website">
  <meta property="og:title" content="ZeroWon Studio — 24시간 AI 모바일 아케이드">
  <meta property="og:description" content="로그인 없이 바로 플레이! AI 에이전트 5인이 24시간 기획·개발·까칠한 QA 반려를 거쳐 출시한 모바일 신작 모음.">
  <meta property="og:url" content="${basePagesUrl}/">
  <title>ZeroWon Studio — 24시간 AI 모바일 아케이드</title>
  <style>
    :root { color-scheme: dark light; }
    * { box-sizing: border-box; }
    body {
      margin: 0; background: #0a0f1a; color: #f1f5f9;
      font-family: -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', system-ui, sans-serif;
      line-height: 1.5;
    }
    .wrap { max-width: 960px; margin: 0 auto; padding: 20px 16px 48px; }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 20px; }
    h1 { margin: 0; font-size: 1.5rem; font-weight: 900; letter-spacing: -0.02em; }
    .sub { margin: 4px 0 0; color: #94a3b8; font-size: 0.9rem; }
    .hq-btn {
      display: inline-flex; align-items: center; min-height: 44px; padding: 0 16px;
      border-radius: 999px; background: #0284c7; color: #fff; text-decoration: none; font-weight: 800; font-size: 0.88rem;
    }
    .stats {
      display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 20px;
    }
    .stat { background: #121a2b; border: 1px solid #253352; border-radius: 14px; padding: 12px; text-align: center; }
    .stat span { display: block; font-size: 0.75rem; color: #94a3b8; }
    .stat strong { font-size: 1.4rem; font-weight: 900; }
    .grid { display: grid; grid-template-columns: 1fr; gap: 14px; }
    @media (min-width: 660px) { .grid { grid-template-columns: repeat(2, 1fr); } }
    .card { background: #121a2b; border: 1px solid #253352; border-radius: 18px; overflow: hidden; display: flex; flex-direction: column; }
    .thumb-link { display: block; aspect-ratio: 16 / 9; background: #182338; overflow: hidden; }
    .thumb-link img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .body { padding: 14px; display: flex; flex-direction: column; gap: 8px; flex: 1; }
    .badges { display: flex; flex-wrap: wrap; gap: 6px; }
    .badge { font-size: 0.74rem; font-weight: 800; padding: 3px 9px; border-radius: 999px; background: #1a2640; color: #cbd5e1; }
    .badge-game { color: #c084fc; }
    .badge-util { color: #38bdf8; }
    .badge-qa { color: #34d399; }
    h2 { margin: 0; font-size: 1.1rem; font-weight: 800; }
    p { margin: 0; font-size: 0.86rem; color: #94a3b8; }
    .play-btn {
      margin-top: auto; display: inline-flex; align-items: center; justify-content: center;
      min-height: 48px; border-radius: 12px; background: linear-gradient(135deg, #0284c7, #6366f1);
      color: #fff; text-decoration: none; font-weight: 800; font-size: 0.92rem;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>ZeroWon Studio 아케이드</h1>
        <p class="sub">자본금 0원 · 24시간 자율 AI 공방에서 까칠한 QA 80점을 돌파한 모바일 신작들</p>
      </div>
    </header>

    <div class="stats">
      <div class="stat"><span>정식 출시</span><strong>${shipped.length}</strong></div>
      <div class="stat"><span>공식 폐기</span><strong>${dropped.length}</strong></div>
      <div class="stat"><span>가동 사이클</span><strong>${Number(state.cycleCount || 0)}</strong></div>
    </div>

    <main class="grid">
      ${cardsHtml || '<p>첫 번째 자율 출시작을 제작 중입니다!</p>'}
    </main>
  </div>
</body>
</html>
`;

  fs.writeFileSync(path.join(ARCADE_DIR, 'index.html'), html);
  fs.writeFileSync(
    path.join(ARCADE_DIR, 'robots.txt'),
    `User-agent: *\nAllow: /\nSitemap: ${basePagesUrl}/sitemap.xml\n`
  );
  const sitemapUrls = [
    `${basePagesUrl}/`,
    ...shipped.map((p) => `${basePagesUrl}/apps/${encodeURIComponent(p.slug)}/index.html`),
  ];
  fs.writeFileSync(
    path.join(ARCADE_DIR, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapUrls
      .map((u) => `  <url><loc>${esc(u)}</loc></url>`)
      .join('\n')}\n</urlset>\n`
  );
  return { shippedCount: shipped.length, droppedCount: dropped.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const res = rebuildArcadeSite({ dashboardUrl: process.env.STUDIO_API_URL || '' });
  console.log('[Arcade Builder] Rebuilt arcade/index.html:', res);
}
