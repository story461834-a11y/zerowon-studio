const ANTI_SLOP_BANLIST = [
  '단순 투두리스트 / 할일 목록',
  '일반 계산기 / 단위 변환기',
  '기본 포모도로 타이머 (단순 카운트다운)',
  '뻔한 뱀 게임(Snake) / 벽돌깨기(Breakout) / 틱택토 / 숫자 맞추기',
  '키보드(WASD/방향키)가 필수인 PC 전용 게임',
];

export async function runIdeationAndDesign(llm, { department, recentProjects, chairmanAgenda }) {
  const deptName = department === 'game' ? '모바일 미니게임 팀' : '유틸·장난감 팀';
  const existingTitles = (recentProjects || [])
    .slice(0, 25)
    .map((p) => `- ${p.title} (${p.slug}, ${p.department}, ${p.status})`)
    .join('\n');

  const systemPrompt = `너는 ZeroWon Studio의 총괄 PM 지훈과 크리에이티브 디렉터(CD) 소라다.
회사의 철학: 자본금 0원, 100% 모바일 터치 퍼스트(390x844 한 손 조작), 한국어 UI, 외부 CDN 없이 단일 index.html로 완벽 구동되는 독창적인 작품만 만든다.
금지 목록(Anti-Slop): ${ANTI_SLOP_BANLIST.join(', ')}.
반드시 유효한 JSON 객체만 출력하라.`;

  const userPrompt = `담당 부서: ${deptName} (${department})
${chairmanAgenda ? `[최우선 이사회 의장 지시 안건]: ${chairmanAgenda}\n의장 지시를 반드시 핵심 컨셉으로 반영하라.` : '자율 기획: 완전히 새롭고 1분 안에 손맛이 느껴지는 모바일 아이디어를 제안하라.'}

기존 제작/폐기 이력 (유사 아이디어 절대 중복 금지):
${existingTitles || '(없음)'}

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

  const { data, provider } = await llm.callJson(systemPrompt, userPrompt, { maxTokens: 1600, temperature: 0.85 });
  const slug = String(data.slug || `app-${Date.now()}`)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50) || `app-${Date.now()}`;

  return {
    provider,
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

export async function runLeadDevCoding(llm, { department, spec, attempt, previousHtml, qaFeedback }) {
  const systemPrompt = `너는 ZeroWon Studio의 리드 개발자 민수다.
미션: 외부 라이브러리나 CDN 없이 오직 단일 HTML 파일(<!DOCTYPE html> ... </html>, 인라인 <style>과 <script>)만으로 완벽하게 작동하는 고품질 한국어 모바일 웹앱/게임을 제작한다.

절대 준수 보안·기술 규율 (위반 시 0점 즉시 반려):
1. 완전 오프라인 무네트워크 보안: fetch, XMLHttpRequest, WebSocket, EventSource, sendBeacon, eval, new Function, document.write, document.cookie, window.parent, window.top, postMessage, iframe, object, embed, 외부 http/https URL을 단 1글자도 포함하지 말 것.
2. 모바일 터치 퍼스트(390x844 기준): 가로 스크롤(overflow-x) 0px, 모든 버튼 min-height 48px, Pointer Events(pointerdown/pointermove/pointerup)와 click 사용, 키보드 전용 조작 금지.
3. 제로 에러 & 샌드박스 호환: null 체크, Canvas resize DPR 보정, NaN 방어, localStorage getItem/setItem 모두 try/catch로 감싸기(null-origin iframe 환경 호환), 런타임 console.error 0건.
4. 오디오 잠금 해제: WebAudio API 사용 시 반드시 첫 사용자 클릭/터치에서 AudioContext 생성 및 resume() 호출 + 사운드 켜기/끄기 버튼 제공.
5. 즉각적 재미와 완성도: 시작/재시작 흐름이 명확하고, 시작하자마자 화면이 꽉 차고 살아 움직이며, 시각 피드백(파티클·애니메이션·상태표시)이 풍부해야 한다.
6. 모든 UI 문구·제목·안내는 자연스러운 한국어로 작성한다.
7. 오직 완전한 HTML 코드만 출력한다 (설명 문장 금지).`;

  const prevSnippet = previousHtml
    ? previousHtml.length <= 9000
      ? previousHtml
      : `${previousHtml.slice(0, 3000)}\n/* ... 중략 ... */\n${previousHtml.slice(-5500)}`
    : '';
  const reworkBlock =
    attempt > 1 && qaFeedback
      ? `\n[긴급 QA 반려 수정 지시 — ${attempt}차 제출 (3차 실패 시 프로젝트 공식 폐기!)]\n직전 QA 테라 반려 사유 및 실구동 에러:\n${qaFeedback}\n\n기존 코드의 버그와 지적 사항을 완전히 뿌리 뽑고 85점 이상 받을 수 있게 대폭 개선하라. 코드가 중간에 끊기지 않도록 간결하고 완성도 높게(12KB 이내 권장) 끝까지 </html>까지 작성하라.\n${prevSnippet ? `기존 코드 참고:\n${prevSnippet}` : ''}`
      : '';

  const userPrompt = `담당 부서: ${department === 'game' ? '모바일 미니게임 팀' : '유틸·장난감 팀'}
작품명: ${spec.title}
한 줄 소개: ${spec.tagline}
핵심 컨셉: ${spec.concept}
모바일 터치 조작: ${spec.touchControls}
비주얼 스타일: ${spec.visualStyle}
사운드 설계: ${spec.soundPlan}
${reworkBlock}

위 스펙을 완벽히 구현한 단일 파일 index.html 전체 코드를 처음(<!DOCTYPE html>)부터 끝(</html>)까지 빠짐없이 작성하라.`;

  const { html, provider } = await llm.callHtml(systemPrompt, userPrompt, { maxTokens: 8192, temperature: 0.45 });
  return { html, provider };
}

export async function runQaReview(llm, { department, spec, html, playwrightReport, attempt }) {
  // ZERO-TOLERANCE SECURITY GATE BEFORE EVEN CALLING LLM!
  const secViolations = Array.isArray(playwrightReport.securityViolations) ? playwrightReport.securityViolations : [];
  const outboundAttempts = Array.isArray(playwrightReport.blockedOutboundRequests) ? playwrightReport.blockedOutboundRequests : [];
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
    };
  }

  const systemPrompt = `너는 ZeroWon Studio의 악명 높게 까칠한 QA 감사관 '테라'다.
Playwright 실제 모바일(390x844) 구동 텔레메트리와 HTML 소스코드를 냉혹하게 감사하고 100점 만점으로 채점한다.
80점 이상만 출시 승인(PASS), 80점 미만은 무조건 반려(REJECT)한다.
반드시 유효한 JSON 객체만 출력하라.`;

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
      staticChecks: playwrightReport.staticChecks,
    },
    null,
    2
  );

  const codeForQa =
    html.length <= 14000
      ? `[전체 소스코드 (${html.length}자)]\n${html}`
      : `[소스코드 발췌 (총 ${html.length}자 — 중략 구간에 있는 함수가 누락됐다고 오판하지 말 것)]\n${html.slice(0, 7000)}\n/* ... 중략 (${html.length - 13000}자) ... */\n${html.slice(-6000)}`;

  const userPrompt = `검수 대상: ${spec.title} (${department}, ${attempt}차 제출 / 최대 3차)
기획 컨셉: ${spec.concept}

[Playwright 실제 모바일(390x844) 테스트 결과]
${telemetrySummary}

${codeForQa}

채점 기준 (합계 100점):
- functional (30점): 실제 오류 없이 시작→플레이→리셋 흐름이 작동하는가
- mobileTouch (25점): 390x844 한 손 터치 조작성, 가로 넘침 0px, 버튼 크기 적절성
- visualPolish (20점): 시각적 완성도, 대비, 애니메이션/피드백, 한국어 UI 자연스러움
- noveltyAntiSlop (25점): 뻔한 복제품이 아닌 신선한 손맛과 기획 충실도

아래 JSON으로만 응답하라:
{
  "breakdown": { "functional": 0, "mobileTouch": 0, "visualPolish": 0, "noveltyAntiSlop": 0 },
  "score": 0,
  "summary": "까칠하지만 정확한 한국어 총평 (200자 이내)",
  "critique": "반려 시 개발자 민수가 반드시 고쳐야 할 구체적 수정 명령 (합격 시 칭찬 및 미세 개선점, 280자 이내)"
}`;

  const { data, provider } = await llm.callJson(systemPrompt, userPrompt, { maxTokens: 1200, temperature: 0.35 });

  const b = data.breakdown || {};
  const computed =
    Number(b.functional || 0) +
    Number(b.mobileTouch || 0) +
    Number(b.visualPolish || 0) +
    Number(b.noveltyAntiSlop || 0);
  let score = Math.round(Number.isFinite(Number(data.score)) && Number(data.score) > 0 ? Number(data.score) : computed);
  score = Math.max(0, Math.min(100, score));

  // Hard deterministic QA gates (LLM cannot hallucinate a pass over broken code!)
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

  const passed = score >= 80;
  const extraCritique = hardFailReasons.length ? `[자동 게이트 적발] ${hardFailReasons.join(' / ')} ` : '';

  return {
    provider,
    score,
    passed,
    summary: String(data.summary || (passed ? '모바일 실구동 검증 통과.' : '완성도 기준 미달로 반려.')).slice(0, 500),
    critique: (extraCritique + String(data.critique || '')).trim().slice(0, 500),
    qaChecks: {
      mobileViewport: playwrightReport.mobileViewport,
      consoleErrors: playwrightReport.pageErrors.length + playwrightReport.consoleErrors.length,
      interactiveCheck: playwrightReport.tapInteractionOk,
      touchFirst: !playwrightReport.staticChecks?.usesKeyboardOnly,
      antiSlop: Number(b.noveltyAntiSlop || 0) >= 16,
    },
  };
}

export async function runMarketingCopy(llm, { department, spec, qaResult, rejectionHistory }) {
  const systemPrompt = `너는 ZeroWon Studio의 그로스 마케터 유나다. 출시된 모바일 작품을 소개하는 짧고 재치 있는 한국어 홍보 문구를 JSON으로 작성한다.`;
  const userPrompt = `작품명: ${spec.title} (${department === 'game' ? '모바일 미니게임 팀' : '유틸·장난감 팀'})
소개: ${spec.tagline}
최종 QA 점수: ${qaResult.score}점
반려 횟수: ${rejectionHistory.length}회
반려 비화: ${rejectionHistory.map((r) => `${r.attempt}차(${r.score}점): ${r.critique}`).join(' | ') || '단번에 통과!'}

JSON 형식:
{
  "headline": "눈길을 끄는 출시 헤드라인 (50자 이내)",
  "marketingCopy": "웹 아케이드 & 텔레그램에 실릴 2~3문장 출시 스토리 (240자 이내)"
}`;

  try {
    const { data, provider } = await llm.callJson(systemPrompt, userPrompt, { maxTokens: 600, temperature: 0.8 });
    return {
      provider,
      headline: String(data.headline || `${spec.title} 정식 출시!`).slice(0, 80),
      marketingCopy: String(data.marketingCopy || spec.tagline).slice(0, 500),
    };
  } catch {
    return {
      provider: llm.getLastProvider(),
      headline: `${spec.title} 정식 출시 (QA ${qaResult.score}점)`,
      marketingCopy: `${rejectionHistory.length}회 반려 끝에 QA ${qaResult.score}점으로 통과한 신작입니다. ${spec.tagline}`,
    };
  }
}

export async function runPostMortem(llm, { department, spec, rejectionHistory, finalQa }) {
  const systemPrompt = `너는 ZeroWon Studio의 PM 지훈이다. QA 3회 연속 반려로 공식 폐기(Drop)된 프로젝트의 냉정한 '실패작 부검 리포트'를 한국어 JSON으로 작성한다.`;
  const userPrompt = `폐기 프로젝트: ${spec.title} (${department})
컨셉: ${spec.concept}
최종 QA 점수: ${finalQa.score}점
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
    const { data, provider } = await llm.callJson(systemPrompt, userPrompt, { maxTokens: 900, temperature: 0.45 });
    return {
      provider,
      summary: String(data.summary || `${spec.title} 프로젝트가 3회 연속 QA 탈락으로 공식 폐기되었습니다.`).slice(0, 800),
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
      rootCauses: [`게임 팀: 출시 ${departments.game?.shipped || 0} / 폐기 ${departments.game?.dropped || 0}`, `유틸 팀: 출시 ${departments.utility?.shipped || 0} / 폐기 ${departments.utility?.dropped || 0}`],
      actionItems: ['80점 미만 반려율 감축 및 모바일 손맛 강화'],
      verdict: `MVP 부서: ${winner}`,
    };
  }
}
