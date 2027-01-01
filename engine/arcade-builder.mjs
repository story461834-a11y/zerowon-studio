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
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const BESPOKE_ICONS = {
  'neon-pulse-tap': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
    <defs><linearGradient id="g" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#0F172A"/><stop offset="100%" stop-color="#1E3A8A"/></linearGradient></defs>
    <rect width="120" height="120" rx="28" fill="url(#g)"/>
    <circle cx="60" cy="60" r="40" stroke="#38BDF8" stroke-opacity="0.32" stroke-width="5"/>
    <circle cx="60" cy="60" r="27" stroke="#FBBF24" stroke-width="7"/>
    <circle cx="60" cy="60" r="12" fill="#FFFFFF"/>
  </svg>`,
  'hologram-kiosk-60': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
    <defs><linearGradient id="g" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#0C1E2E"/><stop offset="100%" stop-color="#0E7490"/></linearGradient></defs>
    <rect width="120" height="120" rx="28" fill="url(#g)"/>
    <path d="M60 22L90 36V62C90 80 76 93 60 99C44 93 30 80 30 62V36L60 22Z" fill="#22D3EE" fill-opacity="0.22" stroke="#67E8F9" stroke-width="5" stroke-linejoin="round"/>
    <circle cx="60" cy="59" r="12" fill="#FDE68A"/>
    <circle cx="60" cy="59" r="20" stroke="#FFFFFF" stroke-opacity="0.65" stroke-width="2.5" stroke-dasharray="6 5"/>
  </svg>`,
  'vinyl-loop-shift': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
    <defs><linearGradient id="g" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#1E1B18"/><stop offset="100%" stop-color="#78350F"/></linearGradient></defs>
    <rect width="120" height="120" rx="28" fill="url(#g)"/>
    <circle cx="60" cy="60" r="38" fill="#121215" stroke="#F59E0B" stroke-width="3.5"/>
    <circle cx="60" cy="60" r="28" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="2"/>
    <circle cx="60" cy="60" r="19" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="2"/>
    <circle cx="60" cy="60" r="12" fill="#F59E0B"/>
    <circle cx="60" cy="60" r="4" fill="#121215"/>
  </svg>`,
  'spectrum-swipe-60': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
    <defs><linearGradient id="g" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#14292B"/><stop offset="100%" stop-color="#0F766E"/></linearGradient></defs>
    <rect width="120" height="120" rx="28" fill="url(#g)"/>
    <path d="M32 78L52 46L70 68L88 38" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.85"/>
    <circle cx="32" cy="78" r="10" fill="#FB7185"/>
    <circle cx="52" cy="46" r="11" fill="#FBBF24"/>
    <circle cx="70" cy="68" r="10" fill="#34D399"/>
    <circle cx="88" cy="38" r="11" fill="#38BDF8"/>
  </svg>`,
  'mosaic-morse-stamp-studio': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
    <defs><linearGradient id="g" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#162032"/><stop offset="100%" stop-color="#1D4ED8"/></linearGradient></defs>
    <rect width="120" height="120" rx="28" fill="url(#g)"/>
    <rect x="26" y="28" width="18" height="18" rx="5" fill="#60A5FA"/>
    <rect x="51" y="28" width="43" height="18" rx="5" fill="#FFFFFF"/>
    <rect x="26" y="53" width="43" height="18" rx="5" fill="#34D399"/>
    <rect x="76" y="53" width="18" height="18" rx="5" fill="#FBBF24"/>
    <rect x="26" y="78" width="18" height="18" rx="5" fill="#FFFFFF" fill-opacity="0.85"/>
    <rect x="51" y="78" width="18" height="18" rx="5" fill="#FFFFFF" fill-opacity="0.5"/>
    <rect x="76" y="78" width="18" height="18" rx="5" fill="#38BDF8"/>
  </svg>`,
  'zen-synth-focus': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
    <defs><linearGradient id="g" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#0D2821"/><stop offset="100%" stop-color="#047857"/></linearGradient></defs>
    <rect width="120" height="120" rx="28" fill="url(#g)"/>
    <path d="M22 64C34 44 46 44 58 64C70 84 82 84 98 56" stroke="#A7F3D0" stroke-width="7" stroke-linecap="round"/>
    <path d="M22 76C36 60 48 60 62 76C74 90 86 88 98 70" stroke="#FFFFFF" stroke-opacity="0.5" stroke-width="4" stroke-linecap="round"/>
    <circle cx="84" cy="36" r="9" fill="#FDE68A"/>
  </svg>`,
  'touch-rhythm-sketch-01': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
    <defs><linearGradient id="g" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#271A1C"/><stop offset="100%" stop-color="#BE123C"/></linearGradient></defs>
    <rect width="120" height="120" rx="28" fill="url(#g)"/>
    <path d="M26 84C36 40 58 34 62 62C66 86 86 78 94 36" stroke="#FDE68A" stroke-width="8" stroke-linecap="round"/>
    <circle cx="94" cy="36" r="8" fill="#FFFFFF"/>
  </svg>`,
  'lumina-wave-draw-01': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
    <defs><linearGradient id="g" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#1A2234"/><stop offset="100%" stop-color="#0284C7"/></linearGradient></defs>
    <rect width="120" height="120" rx="28" fill="url(#g)"/>
    <circle cx="60" cy="60" r="34" stroke="#7DD3FC" stroke-width="4" stroke-opacity="0.45"/>
    <circle cx="60" cy="60" r="22" stroke="#BAE6FD" stroke-width="5"/>
    <circle cx="60" cy="60" r="9" fill="#FFFFFF"/>
  </svg>`,
};

function generateProceduralSquircleIcon(slug, dept) {
  const palettes = [
    ['#1E3A8A', '#38BDF8'],
    ['#065F46', '#34D399'],
    ['#92400E', '#FBBF24'],
    ['#115E59', '#2DD4BF'],
    ['#9F1239', '#FB7185'],
    ['#1E293B', '#64748B'],
  ];
  let hash = 0;
  for (const ch of String(slug || 'app')) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const [c1, c2] = palettes[hash % palettes.length];
  const glyph =
    dept === 'game'
      ? `<circle cx="60" cy="60" r="28" stroke="#FFFFFF" stroke-opacity="0.88" stroke-width="7"/><circle cx="60" cy="60" r="10" fill="#FDE68A"/>`
      : `<rect x="30" y="54" width="14" height="36" rx="7" fill="#FFFFFF" fill-opacity="0.72"/><rect x="53" y="34" width="14" height="56" rx="7" fill="#FFFFFF"/><rect x="76" y="46" width="14" height="44" rx="7" fill="#FDE68A"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none"><defs><linearGradient id="g" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="120" height="120" rx="28" fill="url(#g)"/>${glyph}</svg>`;
}

export function ensureAppIconSvg(slug, department) {
  const appDir = path.join(ARCADE_DIR, 'apps', slug);
  if (!fs.existsSync(appDir)) return '';
  const iconPath = path.join(appDir, 'icon.svg');
  if (BESPOKE_ICONS[slug]) {
    fs.writeFileSync(iconPath, BESPOKE_ICONS[slug].trim() + '\n');
  } else if (!fs.existsSync(iconPath)) {
    fs.writeFileSync(iconPath, generateProceduralSquircleIcon(slug, department) + '\n');
  }
  return `apps/${slug}/icon.svg`;
}

export function rebuildArcadeSite() {
  if (!fs.existsSync(STATE_PATH)) {
    throw new Error(`Studio state file not found: ${STATE_PATH}`);
  }
  const state = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
  const basePagesUrl = (process.env.ARCADE_BASE_URL || 'https://zerowon-arcade.cloud.run').replace(/\/+$/, '');

  const shipped = (state.projects || [])
    .filter((p) => p.status === 'shipped')
    .map((p) => {
      const iconRel = ensureAppIconSvg(p.slug, p.department);
      const screenshotPath = path.join(ARCADE_DIR, 'apps', p.slug, 'screenshot.png');
      const screenshotRel = fs.existsSync(screenshotPath)
        ? `apps/${p.slug}/screenshot.png`
        : p.screenshotRel || `apps/${p.slug}/preview.svg`;
      return {
        ...p,
        iconRel,
        iconUrl: iconRel ? `${basePagesUrl}/${iconRel}` : '',
        screenshotRel,
        screenshotUrl: `${basePagesUrl}/${screenshotRel}`,
        liveUrl: `${basePagesUrl}/apps/${p.slug}/index.html`,
      };
    });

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

  // Pick top featured apps by QA score & recency
  const featuredList = [...shipped].sort((a, b) => Number(b.qaScore || 0) - Number(a.qaScore || 0)).slice(0, 4);
  const heroTones = ['tone-warm', 'tone-slate', 'tone-forest', 'tone-amber'];

  const heroSlidesHtml = featuredList
    .map((p, idx) => {
      const tone = heroTones[idx % heroTones.length];
      const appRel = `apps/${p.slug}/index.html`;
      const iconRel = p.iconRel || `apps/${p.slug}/icon.svg`;
      const thumbRel = p.screenshotRel || `apps/${p.slug}/preview.svg`;
      const kicker = p.department === 'game' ? '에디터 추천 게임' : '에디터 추천 유틸';
      return `
      <article class="hero-slide ${tone}" role="group" aria-roledescription="slide" aria-label="${idx + 1} / ${featuredList.length}">
        <div class="hero-copy">
          <div class="hero-kicker">
            <span class="kicker-badge" aria-hidden="true">★</span>
            <span>${kicker}</span>
          </div>
          <h2 class="hero-title">${esc(p.title)}</h2>
          <p class="hero-desc">${esc(p.tagline || p.concept || '')}</p>
          <div class="hero-cta-row">
            <img src="${esc(iconRel)}" alt="" class="hero-mini-icon" width="42" height="42" loading="eager">
            <a href="${esc(appRel)}" class="pill-btn pill-btn-light" data-open-app="${esc(appRel)}" data-app-title="${esc(p.title)}">시작</a>
          </div>
        </div>
        <div class="hero-device" aria-hidden="true">
          <img src="${esc(thumbRel)}" alt="" loading="${idx === 0 ? 'eager' : 'lazy'}">
        </div>
      </article>`;
    })
    .join('\n');

  const recentIconsHtml = shipped
    .slice(0, 8)
    .map((p) => {
      const appRel = `apps/${p.slug}/index.html`;
      const iconRel = p.iconRel || `apps/${p.slug}/icon.svg`;
      return `
      <a href="${esc(appRel)}" class="recent-item" data-open-app="${esc(appRel)}" data-app-title="${esc(p.title)}">
        <img src="${esc(iconRel)}" alt="" class="recent-icon" width="58" height="58" loading="lazy">
        <span class="recent-name">${esc(p.title)}</span>
      </a>`;
    })
    .join('\n');

  const discoverCardsHtml = [...shipped]
    .sort((a, b) => Number(b.qaScore || 0) - Number(a.qaScore || 0))
    .slice(0, 6)
    .map((p, idx) => {
      const appRel = `apps/${p.slug}/index.html`;
      const iconRel = p.iconRel || `apps/${p.slug}/icon.svg`;
      const thumbRel = p.screenshotRel || `apps/${p.slug}/preview.svg`;
      return `
      <article class="discover-card" role="group" aria-roledescription="slide" aria-label="${idx + 1} / ${Math.min(6, shipped.length)}">
        <a href="${esc(appRel)}" class="discover-preview" data-open-app="${esc(appRel)}" data-app-title="${esc(p.title)}">
          <img src="${esc(thumbRel)}" alt="${esc(p.title)} 모바일 미리보기" loading="lazy">
          <span class="discover-qa-chip">QA ${Number(p.qaScore || 0)}점</span>
        </a>
        <div class="discover-footer">
          <img src="${esc(iconRel)}" alt="" class="row-icon row-icon-sm" width="46" height="46" loading="lazy">
          <div class="row-text">
            <h3 class="row-title">${esc(p.title)}</h3>
            <p class="row-sub">${esc(p.tagline || '')}</p>
          </div>
          <a href="${esc(appRel)}" class="pill-btn" data-open-app="${esc(appRel)}" data-app-title="${esc(p.title)}">시작</a>
        </div>
      </article>`;
    })
    .join('\n');

  const makeListRow = (p) => {
    const appRel = `apps/${p.slug}/index.html`;
    const iconRel = p.iconRel || `apps/${p.slug}/icon.svg`;
    const deptText = p.department === 'game' ? '게임' : '유틸';
    const searchBlob = `${p.title} ${p.tagline || ''} ${p.concept || ''} ${deptText}`.toLowerCase();
    return `
      <li class="app-row" data-dept="${esc(p.department)}" data-search="${esc(searchBlob)}">
        <img src="${esc(iconRel)}" alt="" class="row-icon" width="56" height="56" loading="lazy">
        <div class="row-text">
          <h3 class="row-title">${esc(p.title)}</h3>
          <p class="row-sub">${esc(p.tagline || '')}</p>
        </div>
        <a href="${esc(appRel)}" class="pill-btn" data-open-app="${esc(appRel)}" data-app-title="${esc(p.title)}">시작</a>
      </li>`;
  };

  const allRowsHtml = shipped.map(makeListRow).join('\n');
  const gameRowsHtml = shipped.filter((p) => p.department === 'game').map(makeListRow).join('\n');
  const utilRowsHtml = shipped.filter((p) => p.department === 'utility').map(makeListRow).join('\n');

  const html = `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <meta name="color-scheme" content="dark">
  <meta name="theme-color" content="#0A0A0C">
  <meta name="description" content="로그인 없이 바로 플레이! 크로스-AI 교차 검수를 통과한 무료 모바일 미니게임·유틸리티 스토어 ZeroWon Studio">
  <meta property="og:type" content="website">
  <meta property="og:title" content="ZeroWon 미니앱 스토어 — 무료 모바일 게임 · 유틸">
  <meta property="og:description" content="설치·로그인 없이 1초 만에 바로 실행되는 AI 공방 검증 미니게임 & 포켓 유틸리티">
  <meta property="og:url" content="${basePagesUrl}/">
  <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='%23161619'/><text x='16' y='22' text-anchor='middle' fill='%23f59e0b' font-size='18' font-weight='800' font-family='sans-serif'>Z</text></svg>">
  <title>ZeroWon 미니앱 스토어</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0a0a0c;
      --surface: #161619;
      --surface-2: #1f1f24;
      --surface-3: #2c2c32;
      --hairline: rgba(255, 255, 255, 0.08);
      --hairline-strong: rgba(255, 255, 255, 0.14);
      --text: #f5f5f7;
      --text-2: #98989f;
      --text-3: #68686f;
    }
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0; padding: 0; min-height: 100%;
      background: var(--bg); color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Pretendard', system-ui, sans-serif;
      line-height: 1.45; -webkit-font-smoothing: antialiased;
      -webkit-tap-highlight-color: transparent; overflow-x: clip;
    }
    .visually-hidden {
      position: absolute !important; width: 1px !important; height: 1px !important;
      margin: -1px !important; overflow: hidden !important; clip-path: inset(50%) !important; white-space: nowrap !important;
    }
    :where(a, button, input):focus-visible { outline: 2px solid #ffffff; outline-offset: 2px; }

    /* Sticky Glass Header */
    .store-header {
      position: sticky; top: 0; z-index: 40;
      background: rgba(10, 10, 12, 0.8);
      backdrop-filter: blur(22px) saturate(180%);
      -webkit-backdrop-filter: blur(22px) saturate(180%);
      border-bottom: 1px solid var(--hairline);
      padding-top: env(safe-area-inset-top);
    }
    .header-inner {
      max-width: 720px; margin: 0 auto; height: 54px; padding: 0 16px;
      display: grid; grid-template-columns: 1fr auto 1fr; align-items: center;
    }
    .header-badge {
      justify-self: start; display: inline-flex; align-items: center; gap: 6px;
      padding: 5px 10px; border-radius: 999px; font-size: 0.72rem; font-weight: 700;
      background: var(--surface); border: 1px solid var(--hairline); color: var(--text-2);
    }
    .live-dot { width: 6px; height: 6px; border-radius: 50%; background: #30d158; }
    .header-title {
      margin: 0; font-size: 1.04rem; font-weight: 700; letter-spacing: -0.025em; text-align: center;
    }
    .header-count {
      justify-self: end; font-size: 0.76rem; font-weight: 700; color: var(--text-2);
      font-variant-numeric: tabular-nums;
    }

    main {
      max-width: 720px; margin: 0 auto;
      padding: 14px 16px calc(112px + env(safe-area-inset-bottom));
    }
    .tab-view { display: flex; flex-direction: column; gap: 22px; }
    .tab-view[hidden] { display: none !important; }

    /* Top Quality Lab Banner (Reference photo-3) */
    .lab-banner {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      background: var(--surface); border: 1px solid var(--hairline);
      border-radius: 20px; padding: 16px 18px;
    }
    .lab-eyebrow { display: block; font-size: 0.74rem; font-weight: 600; color: var(--text-2); margin-bottom: 4px; }
    .lab-title { margin: 0; font-size: 0.98rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.38; word-break: keep-all; }

    /* Featured Editorial Carousel (Reference photo-3) */
    .carousel-track {
      display: flex; gap: 12px; margin: 0 -16px; padding: 0 16px 4px;
      overflow-x: auto; scroll-snap-type: x mandatory; overscroll-behavior-x: contain;
      scrollbar-width: none; touch-action: manipulation;
    }
    .carousel-track::-webkit-scrollbar { display: none; }
    @media (prefers-reduced-motion: no-preference) {
      .carousel-track { scroll-behavior: smooth; }
    }
    .hero-slide {
      flex: 0 0 88%; min-width: 0; max-width: 440px; scroll-snap-align: center;
      border-radius: 24px; padding: 20px 18px;
      border: 1px solid rgba(255, 255, 255, 0.08);
      display: grid; grid-template-columns: 1.08fr 0.92fr; gap: 12px; align-items: center;
      min-height: 224px; overflow: hidden;
    }
    .tone-warm { background: linear-gradient(155deg, #322c23 0%, #221f19 100%); }
    .tone-slate { background: linear-gradient(155deg, #1d2635 0%, #141a24 100%); }
    .tone-forest { background: linear-gradient(155deg, #192b24 0%, #121e1a 100%); }
    .tone-amber { background: linear-gradient(155deg, #2e241b 0%, #1d1713 100%); }

    .hero-copy { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
    .hero-kicker {
      display: inline-flex; align-items: center; gap: 6px;
      font-size: 0.76rem; font-weight: 700; color: rgba(255, 255, 255, 0.78);
    }
    .kicker-badge {
      width: 20px; height: 20px; border-radius: 7px; background: #30d158; color: #0a0a0c;
      display: inline-grid; place-items: center; font-size: 0.7rem; font-weight: 900;
    }
    .hero-title {
      margin: 0; font-size: 1.28rem; font-weight: 800; letter-spacing: -0.03em; line-height: 1.24; color: #fff;
      word-break: keep-all;
    }
    .hero-desc {
      margin: 0; font-size: 0.79rem; color: rgba(245, 245, 247, 0.74); line-height: 1.44;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
      word-break: keep-all;
    }
    .hero-cta-row { display: flex; align-items: center; gap: 10px; margin-top: 6px; }
    .hero-mini-icon { border-radius: 11px; border: 1px solid rgba(255, 255, 255, 0.14); flex-shrink: 0; }
    .hero-device {
      height: 200px; border-radius: 18px; overflow: hidden;
      background: #0d0e12; border: 2px solid rgba(255, 255, 255, 0.14);
      box-shadow: 0 12px 26px rgba(0, 0, 0, 0.48);
    }
    .hero-device img { width: 100%; height: 100%; object-fit: cover; object-position: top center; display: block; }

    /* Recent Horizontal Squircle Strip (Reference photo-3) */
    .sec-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
    .sec-head h2 { margin: 0; font-size: 1.22rem; font-weight: 800; letter-spacing: -0.03em; }
    .sec-head-sm h2 { font-size: 0.92rem; font-weight: 700; color: var(--text-2); }
    .sec-link { font-size: 0.82rem; color: var(--text-2); font-weight: 600; text-decoration: none; }

    .recent-strip {
      display: flex; gap: 14px; margin: 0 -16px; padding: 2px 16px;
      overflow-x: auto; scroll-snap-type: x mandatory; overscroll-behavior-x: contain; scrollbar-width: none;
    }
    .recent-strip::-webkit-scrollbar { display: none; }
    .recent-item {
      flex: 0 0 66px; scroll-snap-align: start;
      display: flex; flex-direction: column; align-items: center; gap: 6px;
      text-decoration: none; color: var(--text-2);
    }
    .recent-icon { border-radius: 15px; border: 1px solid var(--hairline); display: block; }
    .recent-name {
      font-size: 0.72rem; font-weight: 600; text-align: center;
      width: 66px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }

    /* Discover Tall Preview Carousel (Reference photo-2 & photo-3) */
    .discover-card {
      flex: 0 0 78%; min-width: 0; width: 78%; max-width: 304px; scroll-snap-align: start;
      display: flex; flex-direction: column; gap: 12px;
    }
    .discover-preview {
      position: relative; display: block; height: 296px; border-radius: 22px; overflow: hidden;
      background: var(--surface); border: 1px solid var(--hairline); text-decoration: none;
    }
    .discover-preview img { width: 100%; height: 100%; object-fit: cover; object-position: top center; display: block; }
    .discover-qa-chip {
      position: absolute; top: 12px; right: 12px;
      padding: 4px 10px; border-radius: 999px; font-size: 0.72rem; font-weight: 800;
      background: rgba(10, 10, 12, 0.76); backdrop-filter: blur(10px);
      color: #86efac; border: 1px solid rgba(255, 255, 255, 0.14);
    }
    .discover-footer { display: flex; align-items: center; gap: 10px; padding: 0 2px; min-width: 0; width: 100%; }

    /* Native App Store List Rows (Reference photo-1 & photo-2) */
    .app-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
    .app-row {
      display: flex; align-items: center; gap: 14px; padding: 11px 0;
      border-bottom: 1px solid var(--hairline);
    }
    .app-row:last-child { border-bottom: 0; }
    .row-icon { border-radius: 14px; border: 1px solid var(--hairline); flex-shrink: 0; display: block; }
    .row-icon-sm { border-radius: 12px; }
    .row-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
    .row-title {
      margin: 0; font-size: 0.98rem; font-weight: 700; letter-spacing: -0.02em; color: var(--text);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .row-sub {
      margin: 0; font-size: 0.8rem; color: var(--text-2);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .pill-btn {
      appearance: none; display: inline-flex; align-items: center; justify-content: center;
      min-height: 36px; min-width: 62px; padding: 0 16px; border-radius: 999px;
      background: var(--surface-3); color: #ffffff; text-decoration: none;
      font-size: 0.84rem; font-weight: 700; white-space: nowrap; flex-shrink: 0;
      border: 0; cursor: pointer; touch-action: manipulation;
      transition: background 140ms ease-out, scale 140ms ease-out;
    }
    .pill-btn:hover { background: #3b3b44; }
    .pill-btn:active { scale: 0.95; }
    .pill-btn-light { background: rgba(255, 255, 255, 0.16); color: #ffffff; backdrop-filter: blur(8px); }

    /* Search Panel */
    .search-box {
      width: 100%; min-height: 46px; padding: 0 16px; border-radius: 14px;
      background: var(--surface); border: 1px solid var(--hairline-strong);
      color: var(--text); font: inherit; font-size: 0.95rem;
    }
    .search-tags { display: flex; flex-wrap: wrap; gap: 8px; }
    .tag-btn {
      min-height: 34px; padding: 0 13px; border-radius: 999px;
      background: var(--surface); border: 1px solid var(--hairline);
      color: var(--text-2); font-size: 0.8rem; font-weight: 700; cursor: pointer;
    }

    /* Floating iOS 26 Liquid Glass Bottom Dock (Reference photo-2 & photo-3) */
    .dock-wrap {
      position: fixed; left: 0; right: 0; bottom: max(14px, env(safe-area-inset-bottom));
      z-index: 60; display: flex; justify-content: center; padding: 0 16px; pointer-events: none;
    }
    .dock {
      pointer-events: auto; width: min(368px, 100%); padding: 6px; border-radius: 999px;
      background: rgba(26, 26, 30, 0.82);
      backdrop-filter: blur(28px) saturate(190%); -webkit-backdrop-filter: blur(28px) saturate(190%);
      border: 1px solid rgba(255, 255, 255, 0.13);
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.14);
      display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px;
    }
    .dock-btn {
      appearance: none; border: 0; background: transparent; color: var(--text-2);
      border-radius: 999px; min-height: 50px; padding: 6px 4px;
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
      font-size: 0.68rem; font-weight: 700; cursor: pointer; touch-action: manipulation;
      transition: background 150ms ease-out, color 150ms ease-out, scale 140ms ease-out;
    }
    .dock-btn:active { scale: 0.94; }
    .dock-btn[aria-selected="true"] { color: #ffffff; background: rgba(255, 255, 255, 0.14); }

    /* Native Full-Screen App Player Sheet */
    dialog.player-dialog {
      width: 100vw; max-width: 100vw; height: 100dvh; max-height: 100dvh;
      margin: 0; padding: 0; border: 0; background: #0a0a0c; color: #fff; overflow: hidden;
    }
    dialog.player-dialog[open] { display: flex; flex-direction: column; }
    dialog.player-dialog:modal { overscroll-behavior: contain; }
    dialog.player-dialog::backdrop { background: rgba(0, 0, 0, 0.85); overflow: hidden; overscroll-behavior: contain; }
    .player-bar {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: max(10px, env(safe-area-inset-top)) 14px 10px;
      background: rgba(18, 18, 22, 0.92); border-bottom: 1px solid var(--hairline);
    }
    .player-title {
      margin: 0; font-size: 0.94rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .player-frame { flex: 1; width: 100%; border: 0; background: #0a0a0c; }
    .empty-msg { padding: 36px 16px; text-align: center; color: var(--text-2); font-size: 0.88rem; }
  </style>
</head>
<body>
  <header class="store-header">
    <div class="header-inner">
      <span class="header-badge"><span class="live-dot" aria-hidden="true"></span>24/7 AI 공방</span>
      <h1 class="header-title">미니앱 스토어</h1>
      <span class="header-count">${shipped.length}개 무료</span>
    </div>
  </header>

  <main>
    <!-- TAB 1: FEATURED / RECOMMENDED -->
    <section id="view-featured" class="tab-view" role="tabpanel" aria-labelledby="nav-featured">
      <article class="lab-banner">
        <div>
          <span class="lab-eyebrow">ZERO-WON QUALITY LAB</span>
          <h2 class="lab-title">크로스-AI 교차 검수 통과작만 등재 · 설치 없이 1초 실행</h2>
        </div>
        <svg viewBox="0 0 72 72" width="54" height="54" fill="none" aria-hidden="true">
          <circle cx="48" cy="22" r="14" fill="#F59E0B"/>
          <path d="M48 16L49.9 19.9L54.2 20.5L51.1 23.5L51.8 27.8L48 25.8L44.2 27.8L44.9 23.5L41.8 20.5L46.1 19.9L48 16Z" fill="#FFFBEB"/>
          <g transform="rotate(-10 34 48)">
            <rect x="8" y="34" width="48" height="28" rx="8" fill="#3B82F6"/>
            <path d="M18 45H38M18 52H31" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-opacity="0.88"/>
          </g>
        </svg>
      </article>

      <section aria-roledescription="carousel" aria-label="에디터 추천 작품">
        <div class="carousel-track" tabindex="0" role="group" aria-label="추천 슬라이드">
          ${heroSlidesHtml}
        </div>
      </section>

      <section>
        <div class="sec-head sec-head-sm"><h2>최근 출시</h2></div>
        <div class="recent-strip">${recentIconsHtml}</div>
      </section>

      <section aria-roledescription="carousel" aria-label="새로운 발견">
        <div class="sec-head">
          <h2>새로운 발견 ›</h2>
        </div>
        <div class="carousel-track" tabindex="0" role="group" aria-label="새로운 발견 카드">
          ${discoverCardsHtml}
        </div>
      </section>

      <section>
        <div class="sec-head">
          <h2>신규 미니앱 ›</h2>
        </div>
        <ul class="app-list">${allRowsHtml}</ul>
      </section>
    </section>

    <!-- TAB 2: GAMES -->
    <section id="view-games" class="tab-view" role="tabpanel" aria-labelledby="nav-games" hidden>
      <div class="sec-head"><h2>모바일 미니게임</h2><span class="sec-link">터치 퍼스트</span></div>
      <ul class="app-list">${gameRowsHtml || '<li class="empty-msg">출시된 게임이 곧 추가됩니다.</li>'}</ul>
    </section>

    <!-- TAB 3: UTILITIES -->
    <section id="view-utils" class="tab-view" role="tabpanel" aria-labelledby="nav-utils" hidden>
      <div class="sec-head"><h2>유틸 · 포켓 툴</h2><span class="sec-link">오프라인 즉시 실행</span></div>
      <ul class="app-list">${utilRowsHtml || '<li class="empty-msg">출시된 유틸이 곧 추가됩니다.</li>'}</ul>
    </section>

    <!-- TAB 4: SEARCH -->
    <section id="view-search" class="tab-view" role="tabpanel" aria-labelledby="nav-search" hidden>
      <div class="sec-head"><h2>미니앱 검색</h2></div>
      <input type="search" id="store-search-input" class="search-box" placeholder="게임, 리듬, 신스, 퍼즐 등 키워드 검색..." aria-label="미니앱 검색">
      <div class="search-tags">
        <button type="button" class="tag-btn" data-q="게임">게임</button>
        <button type="button" class="tag-btn" data-q="리듬">리듬</button>
        <button type="button" class="tag-btn" data-q="신스">신스</button>
        <button type="button" class="tag-btn" data-q="퍼즐">퍼즐</button>
        <button type="button" class="tag-btn" data-q="유틸">유틸</button>
      </div>
      <ul class="app-list" id="search-results-list">${allRowsHtml}</ul>
      <p id="search-empty" class="empty-msg" hidden>검색어와 일치하는 미니앱이 없습니다.</p>
    </section>
  </main>

  <!-- Floating iOS 26 Liquid Glass Bottom Navigation Capsule -->
  <nav class="dock-wrap" aria-label="스토어 하단 메뉴">
    <div class="dock" role="tablist" aria-label="스토어 탭">
      <button type="button" role="tab" id="nav-featured" class="dock-btn" aria-selected="true" data-view="view-featured">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 10.5L12 3l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/><path d="M9.5 20v-5.5h5V20"/>
        </svg>
        <span>추천</span>
      </button>
      <button type="button" role="tab" id="nav-games" class="dock-btn" aria-selected="false" data-view="view-games">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="6" width="18" height="12" rx="4"/><path d="M8 10v4M6 12h4"/><circle cx="15.5" cy="11" r="0.9" fill="currentColor"/><circle cx="17.5" cy="13" r="0.9" fill="currentColor"/>
        </svg>
        <span>게임</span>
      </button>
      <button type="button" role="tab" id="nav-utils" class="dock-btn" aria-selected="false" data-view="view-utils">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>
        </svg>
        <span>카테고리</span>
      </button>
      <button type="button" role="tab" id="nav-search" class="dock-btn" aria-selected="false" data-view="view-search">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/>
        </svg>
        <span>검색</span>
      </button>
    </div>
  </nav>

  <!-- Native Full-Screen Modal App Player -->
  <dialog id="app-player-dialog" class="player-dialog" closedby="any" aria-labelledby="player-title">
    <div class="player-bar">
      <button type="button" id="player-close-btn" class="pill-btn">← 스토어</button>
      <h1 id="player-title" class="player-title">미니앱 실행</h1>
      <button type="button" id="player-share-btn" class="pill-btn">공유</button>
    </div>
    <iframe id="player-frame" class="player-frame" title="미니앱 실행 창" sandbox="allow-scripts allow-pointer-lock" referrerpolicy="no-referrer"></iframe>
  </dialog>

  <script>
    (() => {
      const tabs = Array.from(document.querySelectorAll('.dock-btn[role="tab"]'));
      const views = Array.from(document.querySelectorAll('.tab-view[role="tabpanel"]'));
      const searchInput = document.getElementById('store-search-input');
      const searchList = document.getElementById('search-results-list');
      const searchEmpty = document.getElementById('search-empty');
      const dlg = document.getElementById('app-player-dialog');
      const dlgTitle = document.getElementById('player-title');
      const dlgFrame = document.getElementById('player-frame');
      const closeBtn = document.getElementById('player-close-btn');
      const shareBtn = document.getElementById('player-share-btn');
      let currentShareUrl = window.location.href;

      function switchTab(target) {
        tabs.forEach((t) => {
          const active = t === target;
          t.setAttribute('aria-selected', String(active));
          t.tabIndex = active ? 0 : -1;
        });
        views.forEach((v) => { v.hidden = v.id !== target.dataset.view; });
        window.scrollTo({ top: 0, behavior: 'instant' });
        if (target.dataset.view === 'view-search') searchInput?.focus();
      }
      tabs.forEach((t) => t.addEventListener('click', () => switchTab(t)));

      function filterSearch(q) {
        const term = String(q || '').trim().toLowerCase();
        let shown = 0;
        for (const li of searchList.querySelectorAll('.app-row')) {
          const ok = !term || (li.dataset.search || '').includes(term);
          li.hidden = !ok;
          if (ok) shown++;
        }
        searchEmpty.hidden = shown > 0;
      }
      searchInput?.addEventListener('input', (e) => filterSearch(e.target.value));
      document.querySelectorAll('.tag-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          searchInput.value = btn.dataset.q || '';
          filterSearch(searchInput.value);
        });
      });

      document.addEventListener('click', (e) => {
        const link = e.target.closest('a[data-open-app]');
        if (!link || e.metaKey || e.ctrlKey || e.shiftKey) return;
        const appPath = link.getAttribute('data-open-app') || '';
        if (!appPath.startsWith('apps/') || appPath.includes('..')) return;
        e.preventDefault();
        dlgTitle.textContent = link.getAttribute('data-app-title') || '미니앱';
        dlgFrame.src = appPath + (appPath.includes('?') ? '&' : '?') + 'embed=1';
        currentShareUrl = new URL(appPath, window.location.href).toString();
        dlg.showModal();
      });

      closeBtn.addEventListener('click', () => dlg.close());
      dlg.addEventListener('close', () => { dlgFrame.src = 'about:blank'; });
      shareBtn.addEventListener('click', async () => {
        try {
          if (navigator.share) await navigator.share({ title: dlgTitle.textContent, url: currentShareUrl });
          else if (navigator.clipboard) {
            await navigator.clipboard.writeText(currentShareUrl);
            shareBtn.textContent = '복사됨';
            setTimeout(() => { shareBtn.textContent = '공유'; }, 1400);
          }
        } catch {}
      });
    })();
  </script>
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
  const res = rebuildArcadeSite();
  console.log('[Arcade Builder] Rebuilt Apple-Store-grade arcade/index.html:', res);
}
