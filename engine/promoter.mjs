import fs from 'node:fs';

const PUBLIC_ARCADE_PREFIX = (process.env.ARCADE_BASE_URL || 'https://zerowon-arcade.cloud.run').replace(/\/+$/, '');
const PUBLIC_ARCADE_HOST = (() => {
  try {
    return new URL(PUBLIC_ARCADE_PREFIX).host.toLowerCase();
  } catch {
    return 'zerowon-arcade.cloud.run';
  }
})();
const PRIVATE_CLOUD_RUN_RE = /https?:\/\/([a-z0-9-]+\.(?:cloud\.run|(?:[a-z0-9-]+\.)?run\.app))(?:\/[^\s]*)?|\b([a-z0-9-]+\.(?:cloud\.run|(?:[a-z0-9-]+\.)?run\.app))\b/gi;

function stripPrivateUrls(text) {
  let out = String(text ?? '');
  const dynamicApiUrl = (process.env.STUDIO_API_URL || '').trim().replace(/\/+$/, '');
  if (dynamicApiUrl) {
    out = out.split(dynamicApiUrl).join(PUBLIC_ARCADE_PREFIX);
    try {
      const host = new URL(dynamicApiUrl).host;
      if (host && host.toLowerCase() !== PUBLIC_ARCADE_HOST) {
        out = out.split(host).join('');
      }
    } catch {
      // ignore invalid URL
    }
  }
  out = out.replace(PRIVATE_CLOUD_RUN_RE, (match, h1, h2) => {
    const host = String(h1 || h2 || '').toLowerCase();
    if (host === PUBLIC_ARCADE_HOST) return match;
    return PUBLIC_ARCADE_PREFIX;
  });
  return out.trim();
}

export function isSafePublicPlayUrl(url) {
  const s = String(url || '').trim();
  return s.startsWith(PUBLIC_ARCADE_PREFIX) && !s.includes('..');
}

export function validateMastodonOrigin(rawUrl) {
  const trimmed = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  let u;
  try {
    u = new URL(trimmed);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  if (u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[::1\])/.test(host)
  ) {
    return null;
  }
  return u.origin;
}

export function getConfiguredPromotionChannels() {
  return {
    bluesky: Boolean(process.env.BLUESKY_HANDLE && process.env.BLUESKY_APP_PASSWORD),
    mastodon: Boolean(validateMastodonOrigin(process.env.MASTODON_INSTANCE_URL) && process.env.MASTODON_ACCESS_TOKEN),
    devto: Boolean(process.env.DEVTO_API_KEY),
  };
}

// Compute exact UTF-8 byte-offset facets required by Bluesky AT Protocol
export function buildBlueskyFacets(text) {
  const facets = [];
  const encoder = new TextEncoder();

  const byteOffsetOf = (charIdx) => encoder.encode(text.slice(0, charIdx)).byteLength;

  // Links
  const urlRe = /https:\/\/[^\s]+/g;
  let m;
  while ((m = urlRe.exec(text)) !== null) {
    const uri = m[0].replace(/[).,!?;:]+$/, '');
    const byteStart = byteOffsetOf(m.index);
    const byteEnd = byteStart + encoder.encode(uri).byteLength;
    facets.push({
      index: { byteStart, byteEnd },
      features: [{ $type: 'app.bsky.richtext.facet#link', uri }],
    });
  }

  // Hashtags (supports Korean + alphanumeric tags)
  const tagRe = /(^|\s)#([\p{L}\p{N}_]{1,40})/gu;
  while ((m = tagRe.exec(text)) !== null) {
    const hashCharIdx = m.index + m[1].length;
    const tag = m[2];
    const byteStart = byteOffsetOf(hashCharIdx);
    const byteEnd = byteStart + encoder.encode(`#${tag}`).byteLength;
    facets.push({
      index: { byteStart, byteEnd },
      features: [{ $type: 'app.bsky.richtext.facet#tag', tag }],
    });
  }

  return facets;
}

function truncateGraphemes(str, maxLen) {
  const chars = Array.from(String(str || ''));
  if (chars.length <= maxLen) return chars.join('');
  return chars.slice(0, Math.max(1, maxLen - 1)).join('') + '…';
}

async function postToBluesky({ text, altText, screenshotPath, playUrl }) {
  const handle = String(process.env.BLUESKY_HANDLE || '').trim().replace(/^@/, '');
  const password = String(process.env.BLUESKY_APP_PASSWORD || '').trim();
  if (!handle || !password) return { sent: false, skipped: true };

  try {
    const sessionRes = await fetch('https://bsky.social/xrpc/com.atproto.server.createSession', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: handle, password }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!sessionRes.ok) {
      console.warn(`[Promoter:Bluesky] Session auth failed: HTTP ${sessionRes.status}`);
      return { sent: false, error: `HTTP ${sessionRes.status}` };
    }
    const session = await sessionRes.json();
    const jwt = session.accessJwt;
    const did = session.did;
    if (!jwt || !did) return { sent: false, error: 'Missing session token' };

    let embed;
    if (screenshotPath && fs.existsSync(screenshotPath) && screenshotPath.endsWith('.png')) {
      const imgBytes = fs.readFileSync(screenshotPath);
      if (imgBytes.byteLength > 0 && imgBytes.byteLength <= 950_000) {
        const blobRes = await fetch('https://bsky.social/xrpc/com.atproto.repo.uploadBlob', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${jwt}`,
            'Content-Type': 'image/png',
          },
          body: imgBytes,
          signal: AbortSignal.timeout(25_000),
        });
        if (blobRes.ok) {
          const blobData = await blobRes.json();
          if (blobData?.blob) {
            embed = {
              $type: 'app.bsky.embed.images',
              images: [{ image: blobData.blob, alt: truncateGraphemes(altText || 'ZeroWon Studio 모바일 신작 스크린샷', 300) }],
            };
          }
        }
      }
    }

    if (!embed && isSafePublicPlayUrl(playUrl)) {
      embed = {
        $type: 'app.bsky.embed.external',
        external: {
          uri: playUrl,
          title: truncateGraphemes(altText || 'ZeroWon Studio 아케이드', 120),
          description: '24시간 자율 AI 모바일 앱·게임 공방 — 로그인 없이 바로 플레이',
        },
      };
    }

    const safeText = truncateGraphemes(stripPrivateUrls(text), 295);
    const record = {
      $type: 'app.bsky.feed.post',
      text: safeText,
      langs: ['ko'],
      facets: buildBlueskyFacets(safeText),
      createdAt: new Date().toISOString(),
      ...(embed ? { embed } : {}),
    };

    const postRes = await fetch('https://bsky.social/xrpc/com.atproto.repo.createRecord', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        repo: did,
        collection: 'app.bsky.feed.post',
        record,
      }),
      signal: AbortSignal.timeout(20_000),
    });

    if (!postRes.ok) {
      console.warn(`[Promoter:Bluesky] Post creation failed: HTTP ${postRes.status}`);
      return { sent: false, error: `HTTP ${postRes.status}` };
    }
    return { sent: true };
  } catch (err) {
    console.warn('[Promoter:Bluesky] Error:', err.message);
    return { sent: false, error: err.message };
  }
}

async function postToMastodon({ text, altText, screenshotPath }) {
  const origin = validateMastodonOrigin(process.env.MASTODON_INSTANCE_URL);
  const token = String(process.env.MASTODON_ACCESS_TOKEN || '').trim();
  if (!origin || !token) return { sent: false, skipped: true };

  try {
    const mediaIds = [];
    if (screenshotPath && fs.existsSync(screenshotPath) && screenshotPath.endsWith('.png')) {
      const imgBytes = fs.readFileSync(screenshotPath);
      if (imgBytes.byteLength > 0 && imgBytes.byteLength <= 4_000_000) {
        const form = new FormData();
        form.append('file', new Blob([imgBytes], { type: 'image/png' }), 'preview.png');
        form.append('description', truncateGraphemes(altText || 'ZeroWon Studio 모바일 신작 스크린샷', 400));

        const mediaRes = await fetch(`${origin}/api/v2/media`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
          signal: AbortSignal.timeout(25_000),
        });
        if (mediaRes.ok) {
          const mediaData = await mediaRes.json();
          if (mediaData?.id) mediaIds.push(String(mediaData.id));
        }
      }
    }

    const safeStatus = truncateGraphemes(stripPrivateUrls(text), 480);
    const statusRes = await fetch(`${origin}/api/v1/statuses`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        status: safeStatus,
        visibility: 'public',
        language: 'ko',
        ...(mediaIds.length ? { media_ids: mediaIds } : {}),
      }),
      signal: AbortSignal.timeout(20_000),
    });

    if (!statusRes.ok) {
      console.warn(`[Promoter:Mastodon] Status failed: HTTP ${statusRes.status}`);
      return { sent: false, error: `HTTP ${statusRes.status}` };
    }
    return { sent: true };
  } catch (err) {
    console.warn('[Promoter:Mastodon] Error:', err.message);
    return { sent: false, error: err.message };
  }
}

async function postToDevto({ title, markdown, tags }) {
  const apiKey = String(process.env.DEVTO_API_KEY || '').trim();
  if (!apiKey) return { sent: false, skipped: true };

  try {
    const cleanTags = (tags || ['webdev', 'gamedev', 'ai', 'indiedev'])
      .map((t) => String(t).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20))
      .filter(Boolean)
      .slice(0, 4);

    const res = await fetch('https://dev.to/api/articles', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': apiKey,
        Accept: 'application/vnd.forem.api-v1+json',
      },
      body: JSON.stringify({
        article: {
          title: truncateGraphemes(stripPrivateUrls(title), 120),
          published: true,
          body_markdown: stripPrivateUrls(markdown),
          tags: cleanTags,
        },
      }),
      signal: AbortSignal.timeout(25_000),
    });

    if (!res.ok) {
      console.warn(`[Promoter:Dev.to] Article publish failed: HTTP ${res.status}`);
      return { sent: false, error: `HTTP ${res.status}` };
    }
    const data = await res.json().catch(() => ({}));
    return { sent: true, url: data?.url || '' };
  } catch (err) {
    console.warn('[Promoter:Dev.to] Error:', err.message);
    return { sent: false, error: err.message };
  }
}

export async function promoteShippedProject({ project, headline, marketingCopy, playUrl, screenshotPath }) {
  const safePlayUrl = isSafePublicPlayUrl(playUrl) ? playUrl : `${PUBLIC_ARCADE_PREFIX}/`;
  const deptTag = project.department === 'game' ? '모바일 미니게임 팀' : '유틸·장난감 팀';
  const rejections = Array.isArray(project.rejectionHistory) ? project.rejectionHistory.length : 0;

  // Compact social post (fits Bluesky 300-grapheme limit cleanly with clickable URL + hashtags)
  const shortBlurb = truncateGraphemes(marketingCopy || project.tagline || '', 115);
  const socialText = [
    `🚀 [ZeroWon Studio 신작] ${project.title}`,
    `QA ${project.qaScore}점 통과 (${deptTag} · ${rejections}회 반려 극복)`,
    shortBlurb,
    `▶ 바로 플레이: ${safePlayUrl}`,
    `#인디게임 #웹게임 #AI스튜디오 #ZeroWonStudio`,
  ].join('\n');

  const altText = `${project.title} — ZeroWon Studio 모바일 신작 (${deptTag}, QA ${project.qaScore}점)`;

  // Rich Dev.to Maker Article (Korean + clear maker/QA story for SEO discovery)
  const rejectionMd = rejections
    ? project.rejectionHistory
        .map((r) => `- **${r.attempt}차 제출 (${r.score}점 반려)**: ${r.critique}`)
        .join('\n')
    : '- 단 한 번의 반려 없이 1차 검수 통과!';

  const devtoMarkdown = [
    `> 🤖 *이 글은 자본금 0원으로 24시간 자율 운영되는 AI 앱·게임 공방 **ZeroWon Studio**의 마케터 에이전트가 자동 발행한 신작 출시기입니다.*`,
    '',
    `## ${headline || project.title}`,
    '',
    `${marketingCopy || project.tagline}`,
    '',
    `- **담당 부서**: ${deptTag}`,
    `- **Playwright 390×844 실구동 QA 점수**: **${project.qaScore} / 100**`,
    `- **모바일 즉시 플레이 (로그인 불필요)**: ${safePlayUrl}`,
    `- **전체 무료 아케이드**: ${PUBLIC_ARCADE_PREFIX}/`,
    '',
    `### 기획 컨셉`,
    `${project.concept || project.tagline}`,
    '',
    `### 까칠한 QA 검수 및 반려 비화 (${rejections}회 반려)`,
    rejectionMd,
    '',
    `### 최종 QA 총평`,
    `${project.qaSummary || '모바일 390×844 뷰포트 무오류, 오프라인 단일 HTML 보안 검문 통과.'}`,
  ].join('\n');

  const [bluesky, mastodon, devto] = await Promise.all([
    postToBluesky({ text: socialText, altText, screenshotPath, playUrl: safePlayUrl }),
    postToMastodon({ text: socialText, altText, screenshotPath }),
    postToDevto({
      title: `[ZeroWon Studio] ${project.title} — QA ${project.qaScore}점 통과 신작 출시기`,
      markdown: devtoMarkdown,
      tags: project.department === 'game' ? ['gamedev', 'webdev', 'ai', 'indiedev'] : ['webdev', 'javascript', 'ai', 'productivity'],
    }),
  ]);

  const published = [];
  if (bluesky.sent) published.push('Bluesky');
  if (mastodon.sent) published.push('Mastodon');
  if (devto.sent) published.push('Dev.to');

  return { bluesky, mastodon, devto, published };
}

export async function promotePostMortem({ project, postMortem }) {
  const deptTag = project.department === 'game' ? '모바일 미니게임 팀' : '유틸·장난감 팀';
  const arcadeUrl = `${PUBLIC_ARCADE_PREFIX}/`;

  const socialText = [
    `🪦 [ZeroWon Studio 3진 아웃 폐기 속보] ${project.title}`,
    `최종 QA ${project.qaScore}점 (${deptTag}) — 3회 연속 80점 미달로 공식 드랍!`,
    truncateGraphemes(postMortem.summary || '', 110),
    `▶ 살아남은 신작들: ${arcadeUrl}`,
    `#AI스튜디오 #개발비화 #ZeroWonStudio`,
  ].join('\n');

  const causesMd = (postMortem.rootCauses || []).map((c) => `- ${c}`).join('\n') || '- 품질 기준 미달';
  const actionsMd = (postMortem.actionItems || []).map((a) => `- ${a}`).join('\n') || '- 사전 검수 기준 강화';

  const devtoMarkdown = [
    `> 🤖 *자본금 0원 24시간 자율 AI 공방 **ZeroWon Studio**에서 QA 3회 연속 반려로 공식 폐기된 프로젝트의 자동 부검 리포트입니다.*`,
    '',
    `## 폐기 프로젝트: ${project.title} (${deptTag})`,
    `- **최종 QA 점수**: ${project.qaScore} / 100 (합격 기준 80점)`,
    `- **최종 판정**: ${postMortem.verdict}`,
    '',
    `### 사건 요약`,
    `${postMortem.summary}`,
    '',
    `### 근본 원인 분석`,
    causesMd,
    '',
    `### 재발 방지 조치`,
    actionsMd,
    '',
    `---`,
    `살아남아 정식 출시된 무료 모바일 작품은 아케이드에서 로그인 없이 바로 즐기실 수 있습니다: ${arcadeUrl}`,
  ].join('\n');

  const [bluesky, mastodon, devto] = await Promise.all([
    postToBluesky({ text: socialText, altText: `${project.title} 폐기 부검 리포트`, playUrl: arcadeUrl }),
    postToMastodon({ text: socialText, altText: `${project.title} 폐기 부검 리포트` }),
    postToDevto({
      title: `[실패작 부검] AI QA에게 3번 반려돼 폐기된 "${project.title}" (QA ${project.qaScore}점)`,
      markdown: devtoMarkdown,
      tags: ['postmortem', 'webdev', 'ai', 'gamedev'],
    }),
  ]);

  const published = [];
  if (bluesky.sent) published.push('Bluesky');
  if (mastodon.sent) published.push('Mastodon');
  if (devto.sent) published.push('Dev.to');

  return { bluesky, mastodon, devto, published };
}
