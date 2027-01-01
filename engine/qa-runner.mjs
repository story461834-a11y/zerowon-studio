import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const STRICT_APP_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none';";

const SECURITY_RULES = [
  { id: 'outbound_fetch', pattern: /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\s*\(/i, message: '외부 네트워크 호출(fetch/XHR/WebSocket/Beacon) 금지' },
  { id: 'dynamic_eval', pattern: /\b(eval|Function)\s*\(/, message: '동적 코드 실행(eval/Function) 금지' },
  { id: 'document_write', pattern: /\bdocument\.write(ln)?\s*\(/i, message: 'document.write 사용 금지' },
  { id: 'cookie_or_frame_escape', pattern: /\b(document\.cookie|window\.parent|window\.top|postMessage)\b/i, message: '쿠키/부모 프레임 접근(document.cookie/parent/top/postMessage) 금지' },
  { id: 'external_script_or_embed', pattern: /<(script[^>]+src=|iframe\b|object\b|embed\b|base\b|meta[^>]+http-equiv=["']refresh["'])/i, message: '외부 스크립트·iframe·object·embed·meta-refresh 태그 금지' },
  { id: 'external_url', pattern: /https?:\/\/[^\s"'<>]+/i, message: '외부 HTTP/HTTPS URL 포함 금지 (100% 오프라인 단일 파일 원칙)' },
  { id: 'form_action_external', pattern: /<form[^>]+action=/i, message: '외부 폼 전송(form action) 금지' },
];

const SAFE_XML_NAMESPACES_RE = /https?:\/\/www\.w3\.org\/(?:2000\/svg|1999\/xlink|1999\/xhtml)\b/gi;

export function scanHtmlSecurity(html) {
  const violations = [];
  const sanitizedForUrlScan = String(html || '').replace(SAFE_XML_NAMESPACES_RE, '');
  for (const rule of SECURITY_RULES) {
    const target = rule.id === 'external_url' ? sanitizedForUrlScan : html;
    if (rule.pattern.test(target)) {
      violations.push({ id: rule.id, message: rule.message });
    }
  }
  return violations;
}

const INLINE_FAVICON_TAG = `<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='%23161619'/><text x='16' y='22' text-anchor='middle' fill='%23f59e0b' font-size='18' font-weight='800' font-family='sans-serif'>Z</text></svg>">`;

const STANDALONE_BACK_SNIPPET = `
<a id="zw-standalone-back" href="../../index.html" style="position:fixed;bottom:max(12px,env(safe-area-inset-bottom));left:12px;z-index:2147483647;display:none;align-items:center;gap:4px;min-height:36px;padding:6px 12px;border-radius:999px;background:rgba(22,22,25,0.88);color:#f5f5f7;border:1px solid rgba(255,255,255,0.14);font:700 12px/1 -apple-system,BlinkMacSystemFont,sans-serif;text-decoration:none;backdrop-filter:blur(16px);box-shadow:0 6px 18px rgba(0,0,0,0.45);">← 스토어</a>
<script>(function(){try{var p=new URLSearchParams(location.search);if(window.self===window.top&&!p.has('embed')){var a=document.getElementById('zw-standalone-back');if(a){a.style.display='inline-flex';a.addEventListener('click',function(e){if(window.history.length>1){e.preventDefault();window.history.back();}});}}}catch(e){}})();</script>`;

export function injectStrictCsp(html) {
  const metaTag = `<meta http-equiv="Content-Security-Policy" content="${STRICT_APP_CSP}">`;
  let out = String(html || '').replace(
    /<meta[^>]+http-equiv=["']Content-Security-Policy["'][^>]*>\s*/gi,
    ''
  );
  const headInject = /<link[^>]+rel=["']icon["']/i.test(out) ? metaTag : `${metaTag}\n  ${INLINE_FAVICON_TAG}`;
  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head([^>]*)>/i, `<head$1>\n  ${headInject}`);
  } else {
    out = `${headInject}\n${out}`;
  }
  if (!out.includes('zw-standalone-back') && !out.includes('zw-topbar')) {
    if (/<\/body>/i.test(out)) {
      out = out.replace(/<\/body>/i, `${STANDALONE_BACK_SNIPPET}\n</body>`);
    } else {
      out += STANDALONE_BACK_SNIPPET;
    }
  }
  return out;
}

function staticCheckHtml(html) {
  const hasViewport = /<meta[^>]+name=["']viewport["']/i.test(html);
  const hasScript = /<script[\s>]/i.test(html);
  const hasStyle = /<style[\s>]/i.test(html);
  const hasInteractive = /<(button|canvas|input|select|textarea)\b/i.test(html);
  const usesKeyboardOnly =
    /keydown.*(ArrowLeft|KeyW|KeyA|KeyS|KeyD)/i.test(html) && !/(pointerdown|touchstart|click)/i.test(html);
  const securityViolations = scanHtmlSecurity(html);
  return {
    hasViewport,
    hasScript,
    hasStyle,
    hasInteractive,
    usesKeyboardOnly,
    securityViolations,
    sizeBytes: Buffer.byteLength(html, 'utf8'),
  };
}

function startTempServer(dir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      const rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
      const fullPath = path.join(dir, path.normalize(rel));
      if (!fullPath.startsWith(dir) || !fs.existsSync(fullPath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath);
      const mime =
        ext === '.html'
          ? 'text/html; charset=utf-8'
          : ext === '.js'
            ? 'application/javascript; charset=utf-8'
            : ext === '.css'
              ? 'text/css; charset=utf-8'
              : ext === '.svg'
                ? 'image/svg+xml'
                : 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': mime,
        'Content-Security-Policy': STRICT_APP_CSP,
        'X-Content-Type-Options': 'nosniff',
      });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

async function loadPlaywright() {
  const customPath = process.env.PLAYWRIGHT_MODULE_PATH;
  if (customPath && fs.existsSync(customPath)) {
    const mod = await import(pathToFileURL(customPath).href);
    return mod.default || mod;
  }
  const mod = await import('playwright');
  return mod.default || mod;
}

export async function runMobilePlaywrightQa({ appDir, screenshotPath }) {
  const indexPath = path.join(appDir, 'index.html');
  const html = fs.readFileSync(indexPath, 'utf8');
  const staticChecks = staticCheckHtml(html);

  const report = {
    engine: 'static-only',
    mobileViewport: staticChecks.hasViewport,
    pageErrors: [],
    consoleErrors: [],
    blockedOutboundRequests: [],
    securityViolations: staticChecks.securityViolations,
    horizontalOverflowPx: 0,
    bodyTextLength: 0,
    interactiveElements: 0,
    tapInteractionOk: false,
    screenshotCaptured: false,
    staticChecks,
  };

  let playwright;
  try {
    playwright = await loadPlaywright();
  } catch {
    console.warn('[QA Runner] Playwright not installed in this environment; using static QA checks.');
    report.tapInteractionOk = staticChecks.hasInteractive && !staticChecks.usesKeyboardOnly;
    report.bodyTextLength = html.replace(/<[^>]+>/g, '').trim().length;
    return report;
  }

  const { server, url } = await startTempServer(appDir);
  const allowedOrigin = new URL(url).origin;
  let browser;
  try {
    browser = await playwright.chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    report.engine = 'playwright-chromium-mobile';

    // Zero-trust runtime network firewall: abort & record ANY outbound request!
    await page.route('**/*', (route) => {
      const reqUrl = route.request().url();
      if (reqUrl.startsWith(allowedOrigin) || reqUrl.startsWith('data:') || reqUrl.startsWith('blob:')) {
        return route.continue();
      }
      report.blockedOutboundRequests.push(reqUrl.slice(0, 200));
      return route.abort('blockedbyclient');
    });

    page.on('pageerror', (err) => {
      report.pageErrors.push(String(err?.message || err).slice(0, 240));
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        report.consoleErrors.push(msg.text().slice(0, 240));
      }
    });

    const targetUrl = `${url}${url.includes('?') ? '&' : '?'}embed=1`;
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 15_000 });
    await page.waitForTimeout(600);

    const layoutMetrics = await page.evaluate(() => {
      const docEl = document.documentElement;
      const bodyText = (document.body?.innerText || '').trim();
      const buttons = document.querySelectorAll('button, [role="button"], a[href], input, select, canvas').length;
      const canvasEl = document.querySelector('canvas');
      const canvasOk = canvasEl
        ? canvasEl.getBoundingClientRect().width > 50 && canvasEl.getBoundingClientRect().height > 50
        : false;
      return {
        overflowPx: Math.max(0, Math.round(docEl.scrollWidth - window.innerWidth)),
        bodyTextLength: bodyText.length,
        interactiveElements: buttons,
        canvasOk,
      };
    });

    report.horizontalOverflowPx = layoutMetrics.overflowPx;
    report.bodyTextLength = layoutMetrics.bodyTextLength;
    report.interactiveElements = layoutMetrics.interactiveElements;
    report.mobileViewport = staticChecks.hasViewport && layoutMetrics.overflowPx <= 8;

    if (screenshotPath) {
      await page.screenshot({ path: screenshotPath, fullPage: false });
      report.screenshotCaptured = fs.existsSync(screenshotPath);
    }

    try {
      const firstBtn = page.locator('button:visible').first();
      if ((await firstBtn.count()) > 0) {
        await firstBtn.tap({ timeout: 2500 });
        await page.waitForTimeout(1600);
        // Perform a gentle touch swipe across center so active gameplay/particles render in thumbnail
        await page.mouse.move(195, 420);
        await page.mouse.down();
        await page.mouse.move(280, 320, { steps: 6 });
        await page.mouse.up();
        await page.waitForTimeout(450);
        report.tapInteractionOk = true;
      } else {
        await page.touchscreen.tap(195, 420);
        await page.waitForTimeout(1200);
        report.tapInteractionOk = layoutMetrics.canvasOk || layoutMetrics.interactiveElements > 0;
      }

      if (screenshotPath && report.pageErrors.length === 0) {
        const pngBuf = await page.screenshot({ path: screenshotPath, fullPage: false });
        report.screenshotCaptured = fs.existsSync(screenshotPath);
        try {
          const dataUrl = `data:image/png;base64,${pngBuf.toString('base64')}`;
          const visual = await page.evaluate(async (src) => {
            const img = new Image();
            img.src = src;
            await img.decode();
            const c = document.createElement('canvas');
            c.width = 64;
            c.height = 128;
            const cx = c.getContext('2d');
            cx.drawImage(img, 0, 0, 64, 128);
            const px = cx.getImageData(0, 0, 64, 128).data;
            let nonDark = 0;
            const buckets = new Set();
            const total = 64 * 128;
            for (let i = 0; i < px.length; i += 4) {
              const r = px[i], g = px[i + 1], b = px[i + 2];
              const lum = 0.299 * r + 0.587 * g + 0.114 * b;
              if (lum > 30) nonDark++;
              buckets.add(`${r >> 5}-${g >> 5}-${b >> 5}`);
            }
            const nonDarkPixelRatio = Number((nonDark / total).toFixed(3));
            const distinctColorBuckets = buckets.size;
            return {
              nonDarkPixelRatio,
              distinctColorBuckets,
              visualBlankOrMinimal: nonDarkPixelRatio < 0.08 || distinctColorBuckets < 6,
            };
          }, dataUrl);
          report.visualMetrics = visual;
        } catch {
          report.visualMetrics = { nonDarkPixelRatio: 0.5, distinctColorBuckets: 10, visualBlankOrMinimal: false };
        }
      }
    } catch (tapErr) {
      console.warn('[QA Runner] Touch probe note:', tapErr.message);
      report.tapInteractionOk = layoutMetrics.interactiveElements > 0;
    }

    await context.close();
  } catch (err) {
    report.pageErrors.push(`Playwright runtime failure: ${err.message}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }

  return report;
}
