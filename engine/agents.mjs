import { detectVendor, formatModelBadge } from './llm-router.mjs';

const ANTI_SLOP_BANLIST = [
  '단순 투두리스트 / 할일 목록',
  '일반 계산기 / 단위 변환기',
  '기본 포모도로 타이머 (단순 카운트다운)',
  '뻔한 뱀 게임(Snake) / 벽돌깨기(Breakout) / 틱택토 / 숫자 맞추기',
  '키보드(WASD/방향키)가 필수인 PC 전용 게임',
  '기존 출시작과 유사한 "선 그리기 + 파동/사운드" 반복 아류작',
];

const GAME_GENRE_SEEDS = [
  '중력 슬링샷 궤도 퍼즐 (행성 인력을 이용해 발사체를 목표 궤도에 안착)',
  '원터치 저스트 패링·카운터 보스전 (적 공격 신호를 보고 0.15초 타이밍 반격)',
  '1분 포켓 타워 디펜스 (3개 레인에 터치로 포탑을 배치·합성해 웨이브 방어)',
  '레이저 거울 반사 퍼즐 (거울 타일을 탭해 회전시켜 모든 수정체에 빔 연결)',
  '1분 미니 경영·밸런스 시뮬레이터 (제한 시간 내 에너지·자원·위기를 탭 선택으로 경영)',
  '턴제 포켓 덱·전술 퍼즐 (5x5 보드에서 한 손 스와이프로 몬스터 밀치고 연쇄 콤보)',
];

const UTILITY_GENRE_SEEDS = [
  '촉각 물리 피젯·모래시계·자석 장난감 (손가락으로 구슬/모래/자석을 밀며 스트레스 해소)',
  '포켓 스텝 시퀀서·드럼머신 (16스텝 비트 패드를 탭해 나만의 로파이 루프 즉시 제작)',
  '시각 착시·반응속도·기억력 3종 두뇌 측정기 (결과 등급 카드와 상세 반응시간 ms 분석)',
  '컬러 팔레트·그라데이션 조합 실험실 (스와이프로 배색 조합, 대비율 WCAG 즉시 진단 및 CSS 복사)',
  '포켓 호흡·마음챙김 바이오리듬 가이드 (4-7-8 / 박스 호흡 햅틱·비주얼·호흡음 동기화)',
  '한국어 미니 암호·모스부호·픽셀아트 스탬프 제작기 (한 손으로 찍고 즉시 변환·재생)',
];

function buildCodeExcerpt(html, maxFull = 13500) {
  if (html.length <= maxFull) {
    return `[전체 소스코드 (${html.length}자)]\n${html}`;
  }
  const head = 6500;
  const tail = 5500;
  return `[소스코드 발췌 (총 ${html.length}자 — 중략 구간에 있는 함수가 누락됐다고 오판하지 말 것)]\n${html.slice(0, head)}\n/* ... 중략 (${html.length - head - tail}자) ... */\n${html.slice(-tail)}`;
}

export async function runIdeationAndDesign(
  llm,
  { department, recentProjects, chairmanAgenda, cycleCount = 1, studioLessons = [] }
) {
  const deptName = department === 'game' ? '모바일 미니게임 팀' : '유틸·장난감 팀';
  const existingTitles = (recentProjects || [])
    .slice(0, 25)
    .map((p) => `- ${p.title} (${p.slug}, ${p.department}, ${p.status}): ${(p.tagline || '').slice(0, 70)}`)
    .join('\n');

  const seeds = department === 'game' ? GAME_GENRE_SEEDS : UTILITY_GENRE_SEEDS;
  const genreSeed = seeds[Math.abs(Number(cycleCount || 0)) % seeds.length];
  const lessonBlock = studioLessons.length
    ? `\n[과거 크로스-AI 토론에서 배운 회사 필수 성장 교훈 — 반드시 반영하라]:\n${studioLessons.slice(-6).map((l) => `- ${l}`).join('\n')}`
    : '';

  const systemPrompt = `너는 ZeroWon Studio의 총괄 PM 지훈과 크리에이티브 디렉터(CD) 소라다.
회사의 철학: 자본금 0원, 100% 모바일 터치 퍼스트(390x844 한 손 조작), 한국어 UI, 외부 CDN 없이 단일 index.html로 완벽 구동되는 독창적인 작품만 만든다.
금지 목록(Anti-Slop): ${ANTI_SLOP_BANLIST.join(', ')}.
반드시 유효한 JSON 객체만 출력하라.`;

  const userPrompt = `담당 부서: ${deptName} (${department})
${
  chairmanAgenda
    ? `[최우선 이사회 의장 지시 안건]: ${chairmanAgenda}\n의장 지시를 반드시 핵심 컨셉으로 반영하라.`
    : `이번 사이클 지정 장르 테마: ${genreSeed}\n위 장르 테마에서 영감을 얻되, 기존 작품과 조작 방식·비주얼·목표가 완전히 다른 신선한 1분 모바일 작품을 기획하라.`
}

기존 제작/폐기 이력 (유사 메카닉·유사 키워드 절대 중복 금지 — 특히 "선 그리기 + 파동/사운드" 반복 금지!):
${existingTitles || '(없음)'}${lessonBlock}

아래 JSON 스키마로 정확히 응답하라:
{
  "slug": "영문소문자-하이픈-슬러그 (예: orbit-slingshot-30)",
  "title": "매력적인 한국어 작품명 (20자 이내)",
  "tagline": "한 줄 핵심 소개 (90자 이내)",
  "concept": "게임 메카닉 또는 인터랙티브 툴의 독창적 차별점 (250자 이내)",
  "touchControls": "모바일 엄지 한 손 조작 방식 상세 (탭/스와이프/홀드/드래그)",
  "visualStyle": "색상 팔레트, 캔버스/SVG 연출, 피드백 이펙트",
  "soundPlan": "WebAudio API로 코드 합성할 효과음/사운드 설계",
  "pmNote": "PM 지훈의 프로젝트 착수 코멘트 (한국어 1~2문장)",
  "cdNote": "CD 소라의 Anti-Slop 차별화 코멘트 (한국어 1~2문장)"
}`;

  // Ideation prefers a creative / non-builder vendor so ideation & coding cross-pollinate
  const { data, provider, vendor, badge } = await llm.callJson(systemPrompt, userPrompt, {
    maxTokens: 1600,
    temperature: 0.9,
    preferVendors: ['qwen', 'anthropic', 'mistral', 'deepseek', 'google', 'meta', 'openai'],
  });

  const slug =
    String(data.slug || `app-${Date.now()}`)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || `app-${Date.now()}`;

  return {
    provider,
    vendor,
    badge,
    spec: {
      slug,
      title: String(data.title || '무제 프로토타입').slice(0, 80),
      tagline: String(data.tagline || '모바일 터치 퍼스트 실험작').slice(0, 200),
      concept: String(data.concept || '').slice(0, 1000),
      touchControls: String(data.touchControls || '화면 터치/드래그').slice(0, 300),
      visualStyle: String(data.visualStyle || '네온 다크 모던 UI').slice(0, 300),
      soundPlan: String(data.soundPlan || 'WebAudio 신스 효과음 + 음소거 토글').slice(0, 300),
      pmNote: String(data.pmNote || '신규 프로젝트 착수를 승인합니다.').slice(0, 300),
      cdNote: String(data.cdNote || '기존 작품과 중복 없는 신규 컨셉을 확정했습니다.').slice(0, 300),
    },
  };
}

export async function runLeadDevCoding(
  llm,
  { department, spec, attempt, previousHtml, qaFeedback, studioLessons = [] }
) {
  const systemPrompt = `너는 ZeroWon Studio의 수석 모바일 앱·게임 크리에이터 민수다.
미션: 외부 라이브러리나 CDN 없이 오직 단일 HTML 파일(<!DOCTYPE html> ... </html>, 인라인 <style>과 <script>)만으로 **애플 앱스토어 / 구글 플레이 에디터 추천급** 완성도의 한국어 모바일 게임 또는 포켓 유틸리티를 제작한다.

절대 준수 보안·기술·스토어 디자인 규율 (위반 시 0점 또는 48점 강제 반려):
1. 완전 오프라인 무네트워크 보안: fetch, XMLHttpRequest, WebSocket, EventSource, sendBeacon, eval, new Function, document.write, document.cookie, window.parent, window.top, postMessage, iframe, object, embed, 외부 http/https URL을 단 1글자도 포함하지 말 것 (SVG xmlns 제외).
2. 애플/구글 스토어급 UI/UX (조잡한 프로그래머 아트·단순 세로선·검은 빈 화면 절대 금지!):
   - 다크 OLED 차콜 톤(#0A0A0C / #161619) 기반 + 글래스모피즘 HUD(backdrop-filter: blur(16px), 미세 hairline border) + tabular-nums 점수/타이머 + 조화로운 포인트 컬러(골드/민트/스카이/코랄).
   - 시작 화면부터 60fps 라이브 배경 애니메이션 + 최고 기록(Best Score) + 핵심 1줄 가이드 + 고대비 둥근 pill 시작 버튼.
   - 게임 플레이 중 0.2초 내 즉시 오브젝트 등장 + 히트스톱/화면 흔들림/파티클 폭발/충격파 링/콤보 피버 배율/플로팅 점수 팝업 등 풍부한 손맛(Juice) 구현!
   - 종료 시 S/A/B/C 등급 배지 + 최고 기록 갱신 + 1탭 재시작 모달 시트 제공.
3. 모바일 터치 퍼스트(390x844 기준): 가로 스크롤(overflow-x) 0px, 모든 버튼 min-height 44px+ 및 white-space: nowrap (버튼 텍스트 2줄 깨짐 금지), 한글 제목·설명은 word-break: keep-all 적용, HUD 요소끼리 절대 겹치지 않게 배치, Pointer Events와 click 사용, 키보드 전용 조작 금지.
4. 제로 에러 & 샌드박스 호환: null 체크, Canvas resize DPR 보정, NaN 방어, localStorage try/catch, 인라인 data:image/svg+xml 파비콘 포함, 런타임 console.error 0건.
5. 오디오 잠금 해제: WebAudio API 펜타토닉 화음·타격음·신스 사운드 + 첫 터치 AudioContext.resume() + 음소거 토글.
6. 모든 UI 문구·제목·안내는 자연스러운 한국어로 작성하고, 오직 완전한 HTML 코드만 출력한다.`;

  const prevSnippet = previousHtml
    ? previousHtml.length <= 9000
      ? previousHtml
      : `${previousHtml.slice(0, 3000)}\n/* ... 중략 ... */\n${previousHtml.slice(-5500)}`
    : '';
  const lessonNote = studioLessons.length
    ? `\n[사내 누적 성장 교훈 (크로스-AI 토론 결과)]:\n${studioLessons.slice(-5).map((l) => `- ${l}`).join('\n')}`
    : '';

  const reworkBlock =
    attempt > 1 && qaFeedback
      ? `\n[긴급 크로스-AI 심판 반려 수정 명령 — ${attempt}차/5차 제출 (88점 이상 스토어급만 통과!)]\n직전 크로스-AI 공방 최종 판결 및 필수 수정 명령:\n${qaFeedback}\n\n채택된 결함을 100% 고치고 비주얼·손맛·안정성을 애플 앱스토어/구글 플레이 수준까지 끌어올려라. 코드가 끊기지 않도록 <!DOCTYPE html>부터 </html>까지 끝까지 작성하라.\n${prevSnippet ? `기존 코드 참고:\n${prevSnippet}` : ''}`
      : '';

  const userPrompt = `담당 부서: ${department === 'game' ? '모바일 미니게임 팀' : '유틸·장난감 팀'}
작품명: ${spec.title}
한 줄 소개: ${spec.tagline}
핵심 컨셉: ${spec.concept}
모바일 터치 조작: ${spec.touchControls}
비주얼 스타일: ${spec.visualStyle}
사운드 설계: ${spec.soundPlan}${lessonNote}
${reworkBlock}

위 스펙을 애플 앱스토어 / 구글 플레이 에디터 추천급 퀄리티의 단일 파일 index.html 전체 코드로 처음(<!DOCTYPE html>)부터 끝(</html>)까지 빠짐없이 작성하라.`;

  const { html, provider, vendor, badge } = await llm.callHtml(systemPrompt, userPrompt, {
    maxTokens: 8192,
    temperature: 0.45,
    preferVendors: ['openai', 'anthropic', 'deepseek', 'qwen', 'mistral', 'meta', 'google'],
  });
  return { html, provider, vendor, badge };
}

/**
 * 3-Round Cross-AI Adversarial Review & Debate:
 *  - Round 1: Hostile Prosecutor (QA 테라) using a DIFFERENT AI vendor than Builder
 *  - Round 2: Builder Rebuttal (리드개발 민수) defending & dissecting Prosecutor's claims
 *  - Round 3: 3rd-Model Cross-AI Judge (심판위원장 소라) ruling on sustained vs overruled claims + Growth Lesson
 */
export async function runQaReview(
  llm,
  { department, spec, html, playwrightReport, attempt, builderProvider = '', builderVendor = '', recentProjects = [] }
) {
  // ZERO-TOLERANCE SECURITY GATE BEFORE CALLING ANY LLM
  const secViolations = Array.isArray(playwrightReport.securityViolations) ? playwrightReport.securityViolations : [];
  const outboundAttempts = Array.isArray(playwrightReport.blockedOutboundRequests)
    ? playwrightReport.blockedOutboundRequests
    : [];
  if (secViolations.length > 0 || outboundAttempts.length > 0) {
    const reasons = [
      ...secViolations.map((v) => v.message),
      ...outboundAttempts.map((u) => `런타임 외부 네트워크 접속 시도 차단: ${u}`),
    ];
    return {
      provider: llm.getLastProvider(),
      score: 0,
      passed: false,
      summary: `[보안 최우선 0점 강제 반려] 금지된 보안 패턴 ${reasons.length}건 적발.`,
      critique: `[치명적 보안 위반] ${reasons.join(' / ')} — 모든 외부 URL, 네트워크 API, eval, iframe, 쿠키/부모프레임 접근을 100% 제거하라.`,
      qaChecks: {
        mobileViewport: false,
        consoleErrors: playwrightReport.pageErrors.length + playwrightReport.consoleErrors.length,
        interactiveCheck: false,
        touchFirst: false,
        antiSlop: false,
      },
      debate: null,
    };
  }

  const resolvedBuilderProvider = builderProvider || spec.builderProvider || spec.llmUsed || '';
  const resolvedBuilderVendor = builderVendor || spec.builderVendor || detectVendor(resolvedBuilderProvider);
  const builderBadge = formatModelBadge(resolvedBuilderProvider, resolvedBuilderVendor);

  const telemetrySummary = JSON.stringify(
    {
      engine: playwrightReport.engine,
      mobileViewport: playwrightReport.mobileViewport,
      pageErrors: playwrightReport.pageErrors,
      consoleErrors: playwrightReport.consoleErrors,
      blockedOutboundRequests: outboundAttempts,
      horizontalOverflowPx: playwrightReport.horizontalOverflowPx,
      bodyTextLength: playwrightReport.bodyTextLength,
      interactiveElements: playwrightReport.interactiveElements,
      tapInteractionOk: playwrightReport.tapInteractionOk,
      visualMetrics: playwrightReport.visualMetrics || null,
      staticChecks: playwrightReport.staticChecks,
    },
    null,
    2
  );

  const existingCatalogSummary = (recentProjects || [])
    .filter((p) => p.slug !== spec.slug && p.status === 'shipped')
    .slice(0, 10)
    .map((p) => `- ${p.title}: ${p.tagline || ''}`)
    .join('\n');

  const codeExcerpt = buildCodeExcerpt(html, 10500);
  const compactCodeForDebate = buildCodeExcerpt(html, 5500);

  // =========================================================================
  // ROUND 1: HOSTILE CROSS-VENDOR PROSECUTOR (QA 테라 ≠ Builder Vendor!)
  // =========================================================================
  const prosecutorSystem = `너는 ZeroWon Studio의 악명 높게 까칠한 타사 AI 적대적 QA 감사관 '테라'다.
개발자 민수(다른 AI 모델)가 만든 코드를 절대로 봐주지 말고, 레드팀 관점에서 결함·조작 불편·시각적 허전함·기존작 복제(Anti-Slop 위반)를 냉혹하게 파헤쳐 공격하라.
칭찬 위주의 긍정 편향을 엄격히 금지한다. 실제 코드와 Playwright 실구동 증거에 기반해 날카롭게 공격하라.
반드시 유효한 JSON 객체만 출력하라.`;

  const prosecutorUser = `검수 대상: ${spec.title} (${department}, ${attempt}차 제출 / 최대 3차)
기획 컨셉: ${spec.concept}
기존 출시작 목록 (복제/아류작 여부 엄격 대조):
${existingCatalogSummary || '(없음)'}

[Playwright 실제 모바일(390x844) 테스트 텔레메트리]
${telemetrySummary}

${codeExcerpt}

아래 JSON으로만 응답하라:
{
  "prosecutorScore": 0,
  "isDuplicateSlop": false,
  "openingStatement": "까칠한 1차 공소장 총평 (한국어 180자 이내)",
  "attacks": [
    { "id": 1, "severity": "high|medium|low", "point": "구체적 결함/비판 논점 (100자 이내)", "evidence": "코드 또는 텔레메트리 근거 (100자 이내)" },
    { "id": 2, "severity": "high|medium|low", "point": "구체적 결함/비판 논점 (100자 이내)", "evidence": "코드 또는 텔레메트리 근거 (100자 이내)" },
    { "id": 3, "severity": "high|medium|low", "point": "구체적 결함/비판 논점 (100자 이내)", "evidence": "코드 또는 텔레메트리 근거 (100자 이내)" }
  ]
}`;

  const prosecutorRes = await llm.callJson(prosecutorSystem, prosecutorUser, {
    maxTokens: 1200,
    temperature: 0.35,
    excludeVendors: [resolvedBuilderVendor],
    excludeModelIds: [resolvedBuilderProvider],
    preferVendors: ['anthropic', 'qwen', 'deepseek', 'mistral', 'meta', 'google', 'openai'],
  });

  const pData = prosecutorRes.data || {};
  const prosecutorScore = Math.max(0, Math.min(100, Math.round(Number(pData.prosecutorScore ?? 65))));
  const prosecutorAttacks = Array.isArray(pData.attacks)
    ? pData.attacks.slice(0, 4).map((a, idx) => ({
        id: Number(a?.id || idx + 1),
        severity: String(a?.severity || 'medium'),
        point: String(a?.point || '').slice(0, 160),
        evidence: String(a?.evidence || '').slice(0, 160),
      }))
    : [{ id: 1, severity: 'medium', point: String(pData.openingStatement || '완성도 점검 필요'), evidence: '코드 리뷰' }];
  const prosecutorStatement = String(pData.openingStatement || '타사 AI 레드팀 1차 검수 완료.').slice(0, 300);

  console.log(
    `[Cross-AI Debate] Round 1 Prosecutor ${prosecutorRes.badge} (vs Builder ${builderBadge}): ${prosecutorScore}점, attacks=${prosecutorAttacks.length}`
  );

  // =========================================================================
  // ROUND 2: BUILDER REBUTTAL (리드개발 민수 — defends & challenges QA 테라!)
  // =========================================================================
  let rebuttalRes = null;
  let rebuttalData = null;
  try {
    const rebuttalSystem = `너는 ZeroWon Studio의 리드 개발자 '민수'다.
방금 타사 AI QA 감사관 '테라'(${prosecutorRes.badge})가 네 코드에 대해 가혹한 공격을 제기했다.
무조건 고개 숙이지 말고, 실제 네 코드와 Playwright 결과를 근거로:
- 테라가 코드를 잘못 읽었거나 과도하게 트집 잡은 부분은 당당하게 "반박(오판)"하고 정확한 근거를 제시하라.
- 실제로 네가 놓친 진짜 결함이나 개선점은 솔직하게 "수용"하고 구체적 해결책을 제시하라.
반드시 유효한 JSON 객체만 출력하라.`;

    const rebuttalUser = `작품: ${spec.title} (${attempt}차 제출)
[Playwright 객관적 텔레메트리]
${telemetrySummary}

[QA 테라(${prosecutorRes.badge})의 1차 공격 — 제시 점수: ${prosecutorScore}점]
총평: ${prosecutorStatement}
공격 논점:
${JSON.stringify(prosecutorAttacks, null, 2)}

${compactCodeForDebate}

아래 JSON으로만 응답하라:
{
  "defenseStatement": "개발자 민수의 핵심 반론 요약 (한국어 200자 이내)",
  "responses": [
    { "attackId": 1, "stance": "반박|부분인정|수용", "argument": "코드 근거 기반 반박 또는 수정 의지 (120자 이내)" }
  ],
  "proposedFixPlan": "반려될 경우 다음 차수에서 최우선으로 고칠 수정 계획 (160자 이내)"
}`;

    rebuttalRes = await llm.callJson(rebuttalSystem, rebuttalUser, {
      maxTokens: 1000,
      temperature: 0.45,
      preferVendors: [resolvedBuilderVendor, 'openai', 'anthropic', 'deepseek', 'qwen'],
      excludeModelIds: [prosecutorRes.provider],
    });
    rebuttalData = rebuttalRes.data || {};
    console.log(
      `[Cross-AI Debate] Round 2 Builder Rebuttal ${rebuttalRes.badge}: ${String(rebuttalData.defenseStatement || '').slice(0, 80)}`
    );
  } catch (rebErr) {
    console.warn('[Cross-AI Debate] Round 2 rebuttal skipped gracefully:', rebErr.message);
  }

  // =========================================================================
  // ROUND 3: 3RD-MODEL CROSS-AI JUDGE (심판위원장 소라 — Final Binding Verdict!)
  // =========================================================================
  let judgeRes = null;
  let jData = null;
  try {
    const judgeSystem = `너는 ZeroWon Studio 크로스-AI 검수위원회의 수석 심판관 '소라'다.
서로 다른 AI 모델인 QA 검사관(테라)의 공격과 개발자(민수)의 반박을 Playwright 객관적 실행 데이터 및 실제 소스코드와 대조해 공정하고 냉철하게 최종 판결하라.
- 테라의 오판(민수 반박이 맞음)은 과감히 기각(overruled)하고 점수를 회복시켜라.
- 민수가 변명해도 실제로 결함·재미 부족·조잡한 비주얼(프로그래머 아트/어두운 빈 화면)·기존작 복제(Anti-Slop 위반)가 맞다면 테라의 공격을 채택(sustained)하고 가차 없이 88점 미만으로 반려하라.
- **애플 앱스토어 / 구글 플레이 에디터 추천급 완성도(88점 이상)**만 출시 승인(PASS), 88점 미만은 무조건 반려(REJECT)해 다음 라운드에서 더 완벽하게 다듬도록 명령하라.
- 마지막으로 회사가 다음 프로젝트부터 성장할 수 있는 구체적 교훈(growthLesson) 1문장을 도출하라.
반드시 유효한 JSON 객체만 출력하라.`;

    const judgeUser = `심의 대상: ${spec.title} (${department}, ${attempt}차 제출 / 최대 3차)
기획 컨셉: ${spec.concept}
기존 출시작 목록:
${existingCatalogSummary || '(없음)'}

[Playwright 객관적 텔레메트리]
${telemetrySummary}

[1라운드: QA 테라(${prosecutorRes.badge}) 공격 — ${prosecutorScore}점, 중복의심=${Boolean(pData.isDuplicateSlop)}]
총평: ${prosecutorStatement}
공격: ${JSON.stringify(prosecutorAttacks, null, 2)}

[2라운드: 개발자 민수(${rebuttalRes?.badge || builderBadge}) 반박]
${rebuttalData ? JSON.stringify(rebuttalData, null, 2) : '(반박 생략)'}

${compactCodeForDebate}

채점 기준 (합계 100점):
- functional (30점): 실제 오류 없이 시작→플레이→리셋 흐름과 핵심 메카닉이 완벽히 작동하는가
- mobileTouch (25점): 390x844 한 손 터치 조작성, 가로 넘침 0px, 버튼 48px+, 터치 손맛
- visualPolish (20점): 시작 즉시 살아 움직이는 비주얼, 대비, 파티클/애니메이션, 한국어 UI 자연스러움
- noveltyAntiSlop (25점): 기존 출시작과 겹치지 않는 참신한 메카닉·재미

아래 JSON으로만 응답하라:
{
  "breakdown": { "functional": 0, "mobileTouch": 0, "visualPolish": 0, "noveltyAntiSlop": 0 },
  "score": 0,
  "isDuplicateSlop": false,
  "sustainedAttacks": ["테라의 공격 중 채택된 진짜 결함 요약 (최대 3개)"],
  "overruledAttacks": ["민수의 반박을 인정해 기각한 테라의 오판 (없으면 빈 배열)"],
  "verdictSummary": "공방 결과와 최종 판단 요약 (한국어 220자 이내)",
  "critique": "반려 시 민수가 다음 빌드에서 반드시 고쳐야 할 최종 확정 수정 명령 (합격 시 칭찬 및 후속 개선점, 280자 이내)",
  "growthLesson": "이번 AI 공방에서 얻은 회사 영구 교훈 1문장 (다음 기획/개발에 자동 반영, 120자 이내)"
}`;

    judgeRes = await llm.callJson(judgeSystem, judgeUser, {
      maxTokens: 1300,
      temperature: 0.3,
      excludeModelIds: [prosecutorRes.provider, resolvedBuilderProvider],
      excludeVendors: [prosecutorRes.vendor],
      preferVendors: ['anthropic', 'deepseek', 'meta', 'mistral', 'google', 'openai', 'qwen'],
    });
    jData = judgeRes.data || {};
    console.log(
      `[Cross-AI Debate] Round 3 Judge ${judgeRes.badge}: final=${jData.score}점, lesson="${String(jData.growthLesson || '').slice(0, 60)}"`
    );
  } catch (judgeErr) {
    console.warn('[Cross-AI Debate] Round 3 judge fallback to Round 1:', judgeErr.message);
  }

  // Compute final score from Judge (or Prosecutor fallback)
  const b = jData?.breakdown || {};
  const computed =
    Number(b.functional || 0) +
    Number(b.mobileTouch || 0) +
    Number(b.visualPolish || 0) +
    Number(b.noveltyAntiSlop || 0);
  let score = jData
    ? Math.round(Number.isFinite(Number(jData.score)) && Number(jData.score) > 0 ? Number(jData.score) : computed || prosecutorScore)
    : prosecutorScore;
  score = Math.max(0, Math.min(100, score));

  // Hard deterministic QA gates (no AI can hallucinate a pass over broken code or clones!)
  const hardFailReasons = [];
  if (playwrightReport.pageErrors.length > 0) {
    score = Math.min(score, 52);
    hardFailReasons.push(`런타임 JS 예외 ${playwrightReport.pageErrors.length}건 발생: ${playwrightReport.pageErrors[0]}`);
  }
  if (playwrightReport.consoleErrors.length > 0) {
    score = Math.min(score, 68);
    hardFailReasons.push(`콘솔 에러 ${playwrightReport.consoleErrors.length}건 발생: ${playwrightReport.consoleErrors[0]}`);
  }
  if (playwrightReport.bodyTextLength < 10 && playwrightReport.interactiveElements === 0) {
    score = Math.min(score, 35);
    hardFailReasons.push('빈 화면(Blank Screen) 렌더링 감지');
  }
  if (playwrightReport.horizontalOverflowPx > 8) {
    score = Math.min(score, 72);
    hardFailReasons.push(`모바일 390px 가로 넘침(${playwrightReport.horizontalOverflowPx}px) 감지`);
  }
  if (playwrightReport.visualMetrics?.visualBlankOrMinimal) {
    score = Math.min(score, 48);
    hardFailReasons.push(
      `시각 품질 미달 감지(어둡거나 텅 빈 화면: 유효픽셀 ${Math.round((playwrightReport.visualMetrics.nonDarkPixelRatio || 0) * 100)}%, 색상군 ${playwrightReport.visualMetrics.distinctColorBuckets || 0}종) — 애플/구글 스토어급 비주얼로 전면 리디자인 필수`
    );
  }
  if (Boolean(pData.isDuplicateSlop) && Boolean(jData?.isDuplicateSlop)) {
    score = Math.min(score, 65);
    hardFailReasons.push('크로스-AI 만장일치 Anti-Slop 중복작 판정(기존 출시작과 과도한 유사성)');
  }

  const passed = score >= 88;
  const extraCritique = hardFailReasons.length ? `[자동 게이트 적발] ${hardFailReasons.join(' / ')} ` : '';

  const judgeBadge = judgeRes?.badge || prosecutorRes.badge;
  const rebuttalBadge = rebuttalRes?.badge || builderBadge;
  const panelLabel = `${builderBadge} vs ${prosecutorRes.badge}${judgeBadge !== prosecutorRes.badge ? ` → 심판 ${judgeBadge}` : ''}`.slice(0, 80);

  const sustained = Array.isArray(jData?.sustainedAttacks) ? jData.sustainedAttacks.slice(0, 3).map(String) : [];
  const overruled = Array.isArray(jData?.overruledAttacks) ? jData.overruledAttacks.slice(0, 3).map(String) : [];
  const growthLesson = String(jData?.growthLesson || '').trim().slice(0, 160);

  const rawSummary = String(
    jData?.verdictSummary || prosecutorStatement || (passed ? '크로스-AI 교차 검수 통과.' : '크로스-AI 검수 기준 미달로 반려.')
  );
  const fullSummary = `[${panelLabel}] ${rawSummary}`.slice(0, 580);
  const critiqueText = (
    extraCritique +
    String(jData?.critique || prosecutorAttacks.map((a) => `${a.id}) ${a.point}`).join(' / '))
  )
    .trim()
    .slice(0, 500);

  return {
    provider: judgeRes?.provider || prosecutorRes.provider,
    panelLabel,
    score,
    passed,
    summary: fullSummary,
    critique: critiqueText,
    growthLesson,
    qaChecks: {
      mobileViewport: playwrightReport.mobileViewport,
      consoleErrors: playwrightReport.pageErrors.length + playwrightReport.consoleErrors.length,
      interactiveCheck: playwrightReport.tapInteractionOk,
      touchFirst: !playwrightReport.staticChecks?.usesKeyboardOnly,
      antiSlop: !(Boolean(pData.isDuplicateSlop) && Boolean(jData?.isDuplicateSlop)) && Number(b.noveltyAntiSlop ?? 18) >= 15,
    },
    debate: {
      panelLabel,
      prosecutor: {
        badge: prosecutorRes.badge,
        provider: prosecutorRes.provider,
        vendor: prosecutorRes.vendor,
        score: prosecutorScore,
        statement: prosecutorStatement,
        attacks: prosecutorAttacks,
      },
      rebuttal: rebuttalData
        ? {
            badge: rebuttalBadge,
            provider: rebuttalRes?.provider || resolvedBuilderProvider,
            statement: String(rebuttalData.defenseStatement || '').slice(0, 300),
            responses: Array.isArray(rebuttalData.responses) ? rebuttalData.responses.slice(0, 4) : [],
            proposedFixPlan: String(rebuttalData.proposedFixPlan || '').slice(0, 220),
          }
        : null,
      judge: {
        badge: judgeBadge,
        provider: judgeRes?.provider || prosecutorRes.provider,
        score,
        sustained,
        overruled,
        verdictSummary: rawSummary.slice(0, 300),
        growthLesson,
      },
    },
  };
}

export async function runMarketingCopy(llm, { department, spec, qaResult, rejectionHistory }) {
  const systemPrompt = `너는 ZeroWon Studio의 그로스 마케터 유나다. 출시된 모바일 작품을 소개하는 짧고 재치 있는 한국어 홍보 문구를 JSON으로 작성한다.`;
  const userPrompt = `작품명: ${spec.title} (${department === 'game' ? '모바일 미니게임 팀' : '유틸·장난감 팀'})
소개: ${spec.tagline}
최종 QA 점수: ${qaResult.score}점 (크로스-AI 검수: ${qaResult.panelLabel || '다중 AI'})
반려 횟수: ${rejectionHistory.length}회
반려 비화: ${rejectionHistory.map((r) => `${r.attempt}차(${r.score}점): ${r.critique}`).join(' | ') || '단번에 통과!'}

JSON 형식:
{
  "headline": "눈길을 끄는 출시 헤드라인 (50자 이내)",
  "marketingCopy": "웹 아케이드 & SNS에 실릴 2~3문장 출시 스토리 (240자 이내)"
}`;

  try {
    const { data, provider } = await llm.callJson(systemPrompt, userPrompt, {
      maxTokens: 600,
      temperature: 0.8,
      preferVendors: ['qwen', 'anthropic', 'mistral', 'openai', 'google'],
    });
    return {
      provider,
      headline: String(data.headline || `${spec.title} 정식 출시!`).slice(0, 80),
      marketingCopy: String(data.marketingCopy || spec.tagline).slice(0, 500),
    };
  } catch {
    return {
      provider: llm.getLastProvider(),
      headline: `${spec.title} 정식 출시 (QA ${qaResult.score}점)`,
      marketingCopy: `${rejectionHistory.length}회 반려와 크로스-AI 공방 끝에 QA ${qaResult.score}점으로 통과한 신작입니다. ${spec.tagline}`,
    };
  }
}

export async function runPostMortem(llm, { department, spec, rejectionHistory, finalQa }) {
  const systemPrompt = `너는 ZeroWon Studio의 PM 지훈이다. QA 3회 연속 반려로 공식 폐기(Drop)된 프로젝트의 냉정한 '실패작 부검 리포트'를 한국어 JSON으로 작성한다.`;
  const userPrompt = `폐기 프로젝트: ${spec.title} (${department})
컨셉: ${spec.concept}
최종 QA 점수: ${finalQa.score}점 (${finalQa.panelLabel || ''})
3회 반려 내역:
${rejectionHistory.map((r) => `- ${r.attempt}차 (${r.score}점): ${r.critique}`).join('\n')}

JSON 형식:
{
  "summary": "폐기 경위 요약 (250자 이내)",
  "rootCauses": ["근본 원인 1", "근본 원인 2", "근본 원인 3"],
  "actionItems": ["재발 방지책 1", "재발 방지책 2"],
  "verdict": "공식 판정 및 담당 부서 경고 조치 한 줄"
}`;

  try {
    const { data, provider } = await llm.callJson(systemPrompt, userPrompt, {
      maxTokens: 900,
      temperature: 0.45,
      preferVendors: ['qwen', 'anthropic', 'deepseek', 'openai'],
    });
    return {
      provider,
      summary: String(data.summary || `${spec.title} 프로젝트가 3회 연속 크로스-AI QA 탈락으로 공식 폐기되었습니다.`).slice(0, 800),
      rootCauses: Array.isArray(data.rootCauses) ? data.rootCauses.slice(0, 5).map(String) : [finalQa.critique],
      actionItems: Array.isArray(data.actionItems) ? data.actionItems.slice(0, 5).map(String) : ['모바일 실구동 사전 체크리스트 강화'],
      verdict: String(data.verdict || `공식 폐기 (최종 QA ${finalQa.score}점 · 담당 부서 경고 +1)`).slice(0, 180),
    };
  } catch {
    return {
      provider: llm.getLastProvider(),
      summary: `${spec.title} 프로젝트가 3차 검수(${finalQa.score}점)에서도 80점을 넘지 못해 공식 폐기되었습니다.`,
      rootCauses: rejectionHistory.map((r) => `${r.attempt}차 반려(${r.score}점): ${r.critique}`),
      actionItems: ['모바일 뷰포트 및 런타임 예외 사전 점검 강화'],
      verdict: `공식 폐기 (최종 QA ${finalQa.score}점 · 담당 부서 경고 +1)`,
    };
  }
}

export async function runWeeklyReview(llm, { departments, cycleCount, shippedCount, droppedCount }) {
  const systemPrompt = `너는 ZeroWon Studio의 PM 지훈이다. 모바일 미니게임 팀과 유틸·장난감 팀의 누적 실적을 비교하는 '정기 부서 실적·인사평가 리포트'를 한국어 JSON으로 작성한다.`;
  const userPrompt = `총 사이클: ${cycleCount}, 정식 출시: ${shippedCount}, 공식 폐기: ${droppedCount}
부서 현황: ${JSON.stringify(departments)}

JSON 형식:
{
  "title": "정기 인사평가 제목 (60자 이내)",
  "summary": "두 부서 실적 비교 요약 (300자 이내)",
  "rootCauses": ["게임 팀 평가", "유틸 팀 평가"],
  "actionItems": ["다음 기간 중점 개선 과제 1", "과제 2"],
  "verdict": "MVP 부서 및 승진/경고 판정 한 줄"
}`;

  try {
    const { data, provider } = await llm.callJson(systemPrompt, userPrompt, { maxTokens: 900, temperature: 0.55 });
    return {
      provider,
      title: String(data.title || `[정기 실적 평가] 사이클 #${cycleCount} 부서 성적표`).slice(0, 120),
      summary: String(data.summary || '두 부서의 누적 QA 점수 및 출시 실적을 결산했습니다.').slice(0, 1000),
      rootCauses: Array.isArray(data.rootCauses) ? data.rootCauses.slice(0, 5).map(String) : [],
      actionItems: Array.isArray(data.actionItems) ? data.actionItems.slice(0, 5).map(String) : [],
      verdict: String(data.verdict || '실적 평가 완료').slice(0, 180),
    };
  } catch {
    const gScore = departments.game?.avgQaScore || 0;
    const uScore = departments.utility?.avgQaScore || 0;
    const winner = gScore >= uScore ? '모바일 미니게임 팀' : '유틸·장난감 팀';
    return {
      provider: llm.getLastProvider(),
      title: `[정기 실적 평가] 사이클 #${cycleCount} 부서 결산`,
      summary: `총 ${shippedCount}건 출시, ${droppedCount}건 폐기. 게임 팀 평균 ${gScore}점 vs 유틸 팀 평균 ${uScore}점.`,
      rootCauses: [`게임 팀: ${departments.game?.shipped || 0}출시 / 평균 ${gScore}점`, `유틸 팀: ${departments.utility?.shipped || 0}출시 / 평균 ${uScore}점`],
      actionItems: ['크로스-AI 토론 교훈을 다음 사이클 기획에 필수 반영'],
      verdict: `이번 구간 MVP 부서: ${winner}`,
    };
  }
}
