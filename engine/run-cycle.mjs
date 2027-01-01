import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  runIdeationAndDesign,
  runLeadDevCoding,
  runMarketingCopy,
  runPostMortem,
  runQaReview,
  runWeeklyReview,
} from './agents.mjs';
import { ensureAppIconSvg, rebuildArcadeSite } from './arcade-builder.mjs';
import { AllProvidersRateLimitedError, NoApiKeyError, createLlmRouter } from './llm-router.mjs';
import { promotePostMortem, promoteShippedProject } from './promoter.mjs';
import { injectStrictCsp, runMobilePlaywrightQa } from './qa-runner.mjs';
import { pullStudioContext, pushStudioSync } from './sync-client.mjs';
import { isTelegramConfigured, notifyTelegramDrop, notifyTelegramLaunch } from './telegram.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ARCADE_DIR = path.join(ROOT, 'arcade');
const STATE_PATH = path.join(ARCADE_DIR, 'data', 'studio-state.json');
const DRAFT_DIR = path.join(ROOT, '.studio-draft');

const GITHUB_REPO = (process.env.GITHUB_REPOSITORY || 'story461834-a11y/zerowon-studio').trim();
const ARCADE_BASE_URL = (process.env.ARCADE_BASE_URL || 'https://zerowon-arcade.cloud.run').replace(/\/$/, '');
const STEPS_PER_RUN = Math.max(1, Math.min(12, Number(process.env.STEPS_PER_RUN || 8)));
const MAX_PROJECTS_PER_RUN = Math.max(1, Math.min(3, Number(process.env.MAX_PROJECTS_PER_RUN || 2)));
const MAX_RUN_MS = Math.max(60_000, Math.min(300_000, Number(process.env.MAX_RUN_MS || 210_000)));

function nowIso(offsetMs = 0) {
  return new Date(Date.now() + offsetMs).toISOString();
}

function loadState() {
  const s = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
  if (!Array.isArray(s.studioLessons)) s.studioLessons = [];
  return s;
}

function saveState(state) {
  state.updatedAt = nowIso();
  state.lastHeartbeatAt = state.updatedAt;
  fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + '\n');
}

function recordGrowthLesson(state, lesson) {
  const clean = String(lesson || '').trim().slice(0, 180);
  if (!clean) return;
  const list = Array.isArray(state.studioLessons) ? state.studioLessons : [];
  if (!list.includes(clean)) {
    list.push(clean);
  }
  state.studioLessons = list.slice(-12);
}

function recalcDeptScores(state) {
  for (const dept of ['game', 'utility']) {
    const items = (state.projects || []).filter(
      (p) => p.department === dept && (p.status === 'shipped' || p.status === 'dropped')
    );
    const shipped = items.filter((p) => p.status === 'shipped');
    const dropped = items.filter((p) => p.status === 'dropped');
    const avgQaScore = items.length
      ? Math.round(items.reduce((sum, p) => sum + Number(p.qaScore || 0), 0) / items.length)
      : 0;
    const prev = state.departments[dept] || {};
    state.departments[dept] = {
      name: dept === 'game' ? '모바일 미니게임 팀' : '유틸·장난감 팀',
      shipped: shipped.length,
      dropped: dropped.length,
      avgQaScore,
      warnings: dropped.length,
      streak: prev.streak || 0,
      rankBadge: '',
    };
  }
  const g = state.departments.game;
  const u = state.departments.utility;
  if (g.avgQaScore > u.avgQaScore) {
    g.rankBadge = '선두 질주';
    u.rankBadge = u.warnings > 0 ? `경고 ${u.warnings}회` : '추격 중';
  } else if (u.avgQaScore > g.avgQaScore) {
    u.rankBadge = '선두 질주';
    g.rankBadge = g.warnings > 0 ? `경고 ${g.warnings}회` : '추격 중';
  } else {
    g.rankBadge = '박빙 경쟁';
    u.rankBadge = '박빙 경쟁';
  }
}

function setAgentStatus(state, agentId, statusText, deltaWarning = 0) {
  for (const a of state.agents || []) {
    if (a.id === agentId) {
      a.status = statusText;
      if (deltaWarning) a.warnings = Math.max(0, (a.warnings || 0) + deltaWarning);
    }
  }
}

function makeStudioPatch(state, providerLabel) {
  return {
    studioName: state.studioName,
    tagline: state.tagline,
    status: state.status,
    currentStage: state.currentStage,
    activeProjectId: state.activeDraft?.slug || state.lastShippedSlug || '',
    activeProjectTitle: state.activeDraft?.title || state.lastShippedTitle || '',
    activeDepartment: state.activeDraft?.department || state.lastDepartment || 'game',
    activeAgent: state.activeAgent || 'PM 지훈',
    nextDepartmentOverride: state.nextDepartmentOverride || 'auto',
    cycleCount: state.cycleCount,
    shippedCount: state.shippedCount,
    droppedCount: state.droppedCount,
    totalRejections: state.totalRejections,
    llmProviderActive: String(providerLabel || state.llmProviderActive || '').slice(0, 80),
    githubRepoUrl: `https://github.com/${GITHUB_REPO}`,
    arcadeBaseUrl: ARCADE_BASE_URL,
    telegramConnected: isTelegramConfigured(),
    departments: state.departments,
    agents: state.agents,
  };
}

function pickNextDepartment(state, agendaDirective) {
  if (agendaDirective?.department === 'game' || agendaDirective?.department === 'utility') {
    return agendaDirective.department;
  }
  if (state.nextDepartmentOverride === 'game' || state.nextDepartmentOverride === 'utility') {
    return state.nextDepartmentOverride;
  }
  return state.lastDepartment === 'game' ? 'utility' : 'game';
}

function buildDebateEvents(draft, qaResult) {
  const debate = qaResult.debate;
  if (!debate) return [];
  const out = [];
  const baseTime = Date.now();

  // Round 1: Hostile Cross-Vendor QA Prosecutor Attack
  const p = debate.prosecutor;
  if (p) {
    const attackLines = (p.attacks || [])
      .map((a) => `• [${a.severity}] ${a.point}${a.evidence ? ` (${a.evidence})` : ''}`)
      .join(' | ');
    out.push({
      projectId: draft.slug,
      projectTitle: draft.title,
      department: draft.department,
      agentId: 'qa-tera',
      agentName: `QA 테라 · ${p.badge}`.slice(0, 60),
      agentRole: '1R 타사 AI 적대적 감사',
      eventType: 'qa_reject',
      severity: p.score >= 80 ? 'info' : 'warn',
      message: `[1R 타사 AI 공격 · ${p.score}점] "${draft.title}" ${draft.attempt}차 레드팀 감사 개시`,
      detail: `${p.statement}${attackLines ? `\n공격 논점: ${attackLines}` : ''}`.slice(0, 1450),
      score: p.score,
      createdAt: new Date(baseTime).toISOString(),
    });
  }

  // Round 2: Builder Counter-Rebuttal
  const r = debate.rebuttal;
  if (r) {
    const respLines = (r.responses || [])
      .map((item) => `#${item.attackId} [${item.stance}] ${item.argument}`)
      .join(' | ');
    out.push({
      projectId: draft.slug,
      projectTitle: draft.title,
      department: draft.department,
      agentId: 'dev-minsu',
      agentName: `리드개발 민수 · ${r.badge}`.slice(0, 60),
      agentRole: '2R 개발자 AI 정면 반박',
      eventType: 'coding',
      severity: 'info',
      message: `[2R 개발자 반박] "${draft.title}" 테라 지적에 코드 근거로 변론 제출`,
      detail: `${r.statement}${respLines ? `\n세부 변론: ${respLines}` : ''}${r.proposedFixPlan ? `\n개선안: ${r.proposedFixPlan}` : ''}`.slice(0, 1450),
      score: 0,
      createdAt: new Date(baseTime + 1000).toISOString(),
    });
  }

  // Round 3: Cross-AI Judge Final Ruling + Growth Lesson
  const j = debate.judge;
  if (j) {
    const sustainedStr = j.sustained?.length ? `채택(테라 승): ${j.sustained.join(' / ')}` : '';
    const overruledStr = j.overruled?.length ? `기각(민수 반박 승): ${j.overruled.join(' / ')}` : '';
    const lessonStr = j.growthLesson ? `사내 성장 교훈: ${j.growthLesson}` : '';
    const parts = [j.verdictSummary, sustainedStr, overruledStr, lessonStr].filter(Boolean).join('\n');
    out.push({
      projectId: draft.slug,
      projectTitle: draft.title,
      department: draft.department,
      agentId: 'cd-sora',
      agentName: `심판위원장 소라 · ${j.badge}`.slice(0, 60),
      agentRole: '3R 크로스-AI 최종 판결',
      eventType: qaResult.passed ? 'qa_pass' : 'qa_reject',
      severity: qaResult.passed ? 'success' : 'warn',
      message: `[3R 최종 선고 · ${qaResult.score}점 ${qaResult.passed ? '승인' : '반려'}] ${debate.panelLabel}`,
      detail: parts.slice(0, 1450),
      score: qaResult.score,
      createdAt: new Date(baseTime + 2000).toISOString(),
    });
  }

  return out;
}

async function runSingleStep(state, llm, remoteCtx, pendingDirectives) {
  const ackDirectives = [];
  const events = [];

  // Check if Chairman requested force_reject on an in-progress draft
  const forceRejectDir = pendingDirectives.find((d) => d.type === 'force_reject');
  if (forceRejectDir && state.activeDraft) {
    state.activeDraft.qaFeedback = `[이사회 의장 직권 반려]: ${forceRejectDir.instruction}`;
    state.activeDraft.stage = 'REWORKING';
    state.currentStage = 'REWORKING';
    ackDirectives.push({
      id: forceRejectDir.id,
      status: 'applied',
      responseNote: '현재 진행 프로젝트를 강제 재작업 단계로 반려했습니다.',
    });
    events.push({
      projectId: state.activeDraft.slug,
      projectTitle: state.activeDraft.title,
      department: state.activeDraft.department,
      agentId: 'pm-jihoon',
      agentName: 'PM 지훈',
      agentRole: '총괄 PM',
      eventType: 'qa_reject',
      severity: 'warn',
      message: `[의장 직권 반려 집행] "${state.activeDraft.title}" 전면 수정 지시 전달`,
      detail: forceRejectDir.instruction,
      score: 0,
    });
    const idx = pendingDirectives.indexOf(forceRejectDir);
    if (idx !== -1) pendingDirectives.splice(idx, 1);
  }

  // STAGE 1: IDLE -> IDEATION & DESIGN
  if (!state.activeDraft || state.currentStage === 'IDLE_READY') {
    const agendaDir = pendingDirectives.find((d) => d.type === 'new_agenda');
    const forceRunDir = pendingDirectives.find((d) => d.type === 'force_run');
    const department = pickNextDepartment(state, agendaDir);
    const catalog = [...(state.projects || []), ...((remoteCtx && remoteCtx.recentProjects) || [])];

    const nextCycle = (state.cycleCount || 0) + 1;
    console.log(`[ZeroWon Engine] Stage IDEATING (cycle #${nextCycle}, ${department})...`);
    const { spec, provider, badge } = await runIdeationAndDesign(llm, {
      department,
      recentProjects: catalog,
      chairmanAgenda: agendaDir?.instruction || '',
      cycleCount: nextCycle,
      studioLessons: state.studioLessons || [],
    });

    let uniqueSlug = spec.slug;
    const existingSlugs = new Set(catalog.map((p) => p.slug));
    if (existingSlugs.has(uniqueSlug)) {
      uniqueSlug = `${uniqueSlug}-${Date.now().toString().slice(-4)}`;
    }
    spec.slug = uniqueSlug;

    state.cycleCount = nextCycle;
    state.lastDepartment = department;
    state.status = 'running';
    state.currentStage = 'CODING';
    state.activeAgent = '리드개발 민수';
    state.llmProviderActive = llm.getPanelSummary();
    state.activeDraft = {
      ...spec,
      department,
      status: 'coding',
      stageIndex: 2,
      attempt: 1,
      maxAttempts: 5,
      qaScore: 0,
      qaSummary: `1차 개발 진행 중 (기획: ${badge})`,
      qaChecks: {},
      rejectionHistory: [],
      qaFeedback: '',
      createdAt: nowIso(),
      llmUsed: badge || provider,
      builderProvider: '',
      builderVendor: '',
    };

    setAgentStatus(state, 'pm-jihoon', `"${spec.title}" 기획 승인 (${badge})`);
    setAgentStatus(state, 'cd-sora', `Anti-Slop 통과 컨셉 확정 (${spec.title})`);
    setAgentStatus(state, 'dev-minsu', `"${spec.title}" 모바일 터치 1차 구현 착수`);

    if (agendaDir) {
      ackDirectives.push({
        id: agendaDir.id,
        status: 'applied',
        responseNote: `신규 프로젝트 "${spec.title}"(${spec.slug})로 즉시 착수했습니다.`,
      });
      const idx = pendingDirectives.indexOf(agendaDir);
      if (idx !== -1) pendingDirectives.splice(idx, 1);
    }
    if (forceRunDir) {
      ackDirectives.push({ id: forceRunDir.id, status: 'applied', responseNote: '즉시 실행 사이클 착수 완료' });
      const idx = pendingDirectives.indexOf(forceRunDir);
      if (idx !== -1) pendingDirectives.splice(idx, 1);
    }

    events.push({
      projectId: spec.slug,
      projectTitle: spec.title,
      department,
      agentId: 'pm-jihoon',
      agentName: `PM 지훈 · ${badge}`.slice(0, 60),
      agentRole: '총괄 PM',
      eventType: 'ideation',
      severity: 'info',
      message: `[사이클 #${state.cycleCount}] 신규 프로젝트 "${spec.title}" 착수 (${department === 'game' ? '게임 팀' : '유틸 팀'})`,
      detail: `${spec.pmNote} / ${spec.cdNote}`,
      score: 0,
    });

    saveState(state);
    await pushStudioSync({
      studioPatch: makeStudioPatch(state, llm.getPanelSummary()),
      project: state.activeDraft,
      events,
      ackDirectives,
    });
    return { continued: true, finishedProject: false };
  }

  // STAGE 2: CODING or REWORKING -> Generate HTML & save to draft dir
  if (state.currentStage === 'CODING' || state.currentStage === 'REWORKING') {
    const draft = state.activeDraft;
    const prevHtmlPath = path.join(DRAFT_DIR, draft.slug, 'index.html');
    const previousHtml = fs.existsSync(prevHtmlPath) ? fs.readFileSync(prevHtmlPath, 'utf8') : '';

    console.log(`[ZeroWon Engine] Stage ${state.currentStage} (${draft.slug}, attempt ${draft.attempt}/3)...`);
    const { html, provider, vendor, badge } = await runLeadDevCoding(llm, {
      department: draft.department,
      spec: draft,
      attempt: draft.attempt,
      previousHtml,
      qaFeedback: draft.qaFeedback,
      studioLessons: state.studioLessons || [],
    });

    const draftAppDir = path.join(DRAFT_DIR, draft.slug);
    fs.mkdirSync(draftAppDir, { recursive: true });
    fs.writeFileSync(path.join(draftAppDir, 'index.html'), html);

    draft.status = 'qa_testing';
    draft.stageIndex = 3;
    draft.builderProvider = provider;
    draft.builderVendor = vendor;
    draft.llmUsed = badge || provider;
    state.currentStage = 'QA_TESTING';
    state.activeAgent = '까칠한 QA 테라 (크로스-AI 위원회)';
    state.llmProviderActive = llm.getPanelSummary();
    setAgentStatus(state, 'dev-minsu', `"${draft.title}" ${draft.attempt}차 빌드 제출 (${badge})`);
    setAgentStatus(state, 'qa-tera', `"${draft.title}" 타사 AI 교차 검수·토론 개시`);

    events.push({
      projectId: draft.slug,
      projectTitle: draft.title,
      department: draft.department,
      agentId: 'dev-minsu',
      agentName: `리드개발 민수 · ${badge}`.slice(0, 60),
      agentRole: '풀스택·게임 개발자',
      eventType: 'coding',
      severity: 'info',
      message: `[${draft.attempt}차 빌드 제출] "${draft.title}" 구현 완료 (${Math.round(Buffer.byteLength(html) / 1024)}KB)`,
      detail:
        draft.attempt > 1
          ? '직전 크로스-AI 공방 최종 수정 명령을 반영해 재작성했습니다. 재토론·재검수를 요청합니다.'
          : '터치 퍼스트 레이아웃과 WebAudio 합성 로직 구현 완료. 타사 AI 레드팀 검수를 요청합니다.',
      score: 0,
    });

    saveState(state);
    await pushStudioSync({
      studioPatch: makeStudioPatch(state, llm.getPanelSummary()),
      project: draft,
      events,
      ackDirectives,
    });
    return { continued: true, finishedProject: false };
  }

  // STAGE 3: QA_TESTING -> Playwright Mobile QA + 3-Round Cross-AI Debate -> SHIP or REJECT or 3-STRIKE DROP
  if (state.currentStage === 'QA_TESTING') {
    const draft = state.activeDraft;
    const draftAppDir = path.join(DRAFT_DIR, draft.slug);
    const indexPath = path.join(draftAppDir, 'index.html');
    if (!fs.existsSync(indexPath)) {
      state.currentStage = 'CODING';
      saveState(state);
      return { continued: true, finishedProject: false };
    }

    const html = fs.readFileSync(indexPath, 'utf8');
    const screenshotPath = path.join(draftAppDir, 'screenshot.png');

    console.log(`[ZeroWon Engine] Running Playwright Mobile QA + Cross-AI Debate on ${draft.slug} (attempt ${draft.attempt}/3)...`);
    const playwrightReport = await runMobilePlaywrightQa({ appDir: draftAppDir, screenshotPath });

    const qaResult = await runQaReview(llm, {
      department: draft.department,
      spec: draft,
      html,
      playwrightReport,
      attempt: draft.attempt,
      builderProvider: draft.builderProvider || draft.llmUsed,
      builderVendor: draft.builderVendor || '',
      recentProjects: state.projects || [],
    });

    if (qaResult.growthLesson) {
      recordGrowthLesson(state, qaResult.growthLesson);
    }

    draft.qaScore = qaResult.score;
    draft.qaSummary = qaResult.summary;
    draft.qaChecks = qaResult.qaChecks;
    draft.llmUsed = qaResult.panelLabel || qaResult.provider;
    state.llmProviderActive = llm.getPanelSummary();

    const debateEvents = buildDebateEvents(draft, qaResult);
    events.push(...debateEvents);

    // CASE A: QA PASS (>= 80) -> SHIP TO ARCADE + PROMOTION!
    if (qaResult.passed) {
      console.log(`[ZeroWon Engine] CROSS-AI QA PASSED (${qaResult.score}/100)! Shipping ${draft.slug}...`);
      const mkt = await runMarketingCopy(llm, {
        department: draft.department,
        spec: draft,
        qaResult,
        rejectionHistory: draft.rejectionHistory || [],
      });

      const finalAppDir = path.join(ARCADE_DIR, 'apps', draft.slug);
      fs.mkdirSync(finalAppDir, { recursive: true });
      fs.writeFileSync(path.join(finalAppDir, 'index.html'), injectStrictCsp(html));

      let screenshotRel = '';
      if (fs.existsSync(screenshotPath)) {
        fs.copyFileSync(screenshotPath, path.join(finalAppDir, 'screenshot.png'));
        screenshotRel = `apps/${draft.slug}/screenshot.png`;
      }

      const liveUrl = `${ARCADE_BASE_URL}/apps/${draft.slug}/index.html`;
      const screenshotUrl = screenshotRel ? `${ARCADE_BASE_URL}/${screenshotRel}` : '';

      const shippedProject = {
        ...draft,
        status: 'shipped',
        stageIndex: 6,
        marketingCopy: mkt.marketingCopy,
        liveUrl,
        screenshotUrl,
        screenshotRel,
        repoPath: `arcade/apps/${draft.slug}/index.html`,
        postMortem: '',
        shippedAt: nowIso(),
        updatedAt: nowIso(),
      };

      state.projects = [shippedProject, ...(state.projects || []).filter((p) => p.slug !== shippedProject.slug)];
      state.shippedCount = (state.shippedCount || 0) + 1;
      state.departments[draft.department].streak = (state.departments[draft.department].streak || 0) + 1;
      state.lastShippedSlug = shippedProject.slug;
      state.lastShippedTitle = shippedProject.title;
      state.activeDraft = null;
      state.currentStage = 'IDLE_READY';
      state.activeAgent = '마케터 유나';
      recalcDeptScores(state);

      setAgentStatus(state, 'qa-tera', `"${shippedProject.title}" 크로스-AI ${qaResult.score}점 통과`);
      setAgentStatus(state, 'mkt-yuna', `"${shippedProject.title}" 아케이드 등재 및 브리핑 완료`);

      rebuildArcadeSite();

      const finalScreenshot = fs.existsSync(path.join(finalAppDir, 'screenshot.png'))
        ? path.join(finalAppDir, 'screenshot.png')
        : '';

      const [tgSent, promoRes] = await Promise.all([
        notifyTelegramLaunch({
          project: shippedProject,
          headline: mkt.headline,
          marketingCopy: mkt.marketingCopy,
          playUrl: liveUrl,
          screenshotPath: finalScreenshot,
        }),
        promoteShippedProject({
          project: shippedProject,
          headline: mkt.headline,
          marketingCopy: mkt.marketingCopy,
          playUrl: liveUrl,
          screenshotPath: finalScreenshot,
        }),
      ]);

      const publishedChannels = [...(tgSent ? ['Telegram'] : []), ...(promoRes?.published || [])];
      const channelNote = publishedChannels.length ? ` (자동 홍보: ${publishedChannels.join(', ')})` : '';

      events.push({
        projectId: shippedProject.slug,
        projectTitle: shippedProject.title,
        department: shippedProject.department,
        agentId: 'mkt-yuna',
        agentName: '마케터 유나',
        agentRole: '그로스 마케터',
        eventType: 'shipped',
        severity: 'success',
        message: `[정식 출시 · ${qaResult.score}점] ${mkt.headline}${channelNote}`,
        detail: mkt.marketingCopy,
        score: qaResult.score,
        createdAt: nowIso(3500),
      });

      let report = null;
      const totalDone = (state.shippedCount || 0) + (state.droppedCount || 0);
      if (totalDone > 0 && totalDone % 5 === 0) {
        const review = await runWeeklyReview(llm, {
          departments: state.departments,
          cycleCount: state.cycleCount,
          shippedCount: state.shippedCount,
          droppedCount: state.droppedCount,
        });
        report = {
          id: `weekly-${Date.now()}`,
          reportType: 'weekly_review',
          title: review.title,
          department: 'hq',
          projectId: '',
          summary: review.summary,
          rootCauses: review.rootCauses,
          actionItems: review.actionItems,
          verdict: review.verdict,
          createdAt: nowIso(4000),
        };
        events.push({
          projectId: '',
          projectTitle: '정기 부서 인사평가',
          department: 'hq',
          agentId: 'pm-jihoon',
          agentName: 'PM 지훈',
          agentRole: '총괄 PM',
          eventType: 'weekly_review',
          severity: 'info',
          message: `[정기 인사평가 발행] ${review.title}`,
          detail: review.verdict,
          score: 0,
          createdAt: nowIso(4500),
        });
      }

      fs.rmSync(draftAppDir, { recursive: true, force: true });
      saveState(state);
      await pushStudioSync({
        studioPatch: makeStudioPatch(state, llm.getPanelSummary()),
        project: shippedProject,
        events,
        report,
        ackDirectives,
      });
      return { continued: true, finishedProject: true };
    }

    // CASE B: QA REJECT (< 88 Apple/Google Store Bar)
    state.totalRejections = (state.totalRejections || 0) + 1;
    const rejEntry = {
      attempt: draft.attempt,
      score: qaResult.score,
      critique: qaResult.critique || qaResult.summary,
      reviewer: qaResult.debate?.panelLabel ? `크로스-AI (${qaResult.debate.panelLabel})`.slice(0, 60) : '까칠한 QA 테라',
      at: nowIso(),
    };
    draft.rejectionHistory = [...(draft.rejectionHistory || []), rejEntry];
    draft.qaFeedback = `${qaResult.summary}\n최종 수정 명령: ${qaResult.critique}`;

    if (draft.attempt < 5) {
      console.log(`[ZeroWon Engine] CROSS-AI QA REJECTED (${qaResult.score}/100, attempt ${draft.attempt}/5) -> Rework!`);
      draft.attempt += 1;
      draft.status = 'reworking';
      draft.stageIndex = 4;
      state.currentStage = 'REWORKING';
      state.activeAgent = '리드개발 민수';
      setAgentStatus(state, 'qa-tera', `"${draft.title}" 크로스-AI ${qaResult.score}점 반려 (${draft.attempt - 1}/5차)`);
      setAgentStatus(state, 'dev-minsu', `"${draft.title}" 스토어급 88점 돌파 위해 ${draft.attempt}차 재작업 착수`);

      if (!debateEvents.length) {
        events.push({
          projectId: draft.slug,
          projectTitle: draft.title,
          department: draft.department,
          agentId: 'qa-tera',
          agentName: '까칠한 QA 테라',
          agentRole: '품질보증·레드팀',
          eventType: 'qa_reject',
          severity: 'warn',
          message: `[${draft.attempt - 1}차 반려 · ${qaResult.score}점] "${draft.title}" 스토어 기준(88점) 미달 — 재수정 명령`,
          detail: qaResult.critique,
          score: qaResult.score,
          createdAt: nowIso(3000),
        });
      }

      saveState(state);
      await pushStudioSync({
        studioPatch: makeStudioPatch(state, llm.getPanelSummary()),
        project: draft,
        events,
        ackDirectives,
      });
      return { continued: true, finishedProject: false };
    }

    // Subcase B2: 3-STRIKE DROP -> OFFICIAL PROJECT KILL + POST-MORTEM + WARNING!
    console.log(`[ZeroWon Engine] 3-STRIKE DROP (${qaResult.score}/100)! Generating Post-Mortem for ${draft.slug}...`);
    const pmReport = await runPostMortem(llm, {
      department: draft.department,
      spec: draft,
      rejectionHistory: draft.rejectionHistory,
      finalQa: qaResult,
    });

    const droppedProject = {
      ...draft,
      status: 'dropped',
      stageIndex: 4,
      liveUrl: '',
      screenshotUrl: '',
      repoPath: '',
      postMortem: pmReport.summary,
      shippedAt: '',
      updatedAt: nowIso(),
    };

    state.projects = [droppedProject, ...(state.projects || []).filter((p) => p.slug !== droppedProject.slug)];
    state.droppedCount = (state.droppedCount || 0) + 1;
    state.departments[draft.department].streak = 0;
    state.activeDraft = null;
    state.currentStage = 'IDLE_READY';
    state.activeAgent = 'PM 지훈';
    recalcDeptScores(state);

    setAgentStatus(state, 'dev-minsu', `"${droppedProject.title}" 3진 아웃 폐기 (경고 +1)`, 1);
    setAgentStatus(state, 'qa-tera', `"${droppedProject.title}" 크로스-AI 3회 반려 공식 폐기`);

    const reportDoc = {
      id: `pm-${droppedProject.slug}`,
      reportType: 'postmortem',
      title: `[부검 리포트] ${droppedProject.title} — 3회 반려 폐기 사건`,
      department: droppedProject.department,
      projectId: droppedProject.slug,
      summary: pmReport.summary,
      rootCauses: pmReport.rootCauses,
      actionItems: pmReport.actionItems,
      verdict: pmReport.verdict,
      createdAt: nowIso(3000),
    };

    const [tgDropSent, pmPromoRes] = await Promise.all([
      notifyTelegramDrop({ project: droppedProject, postMortem: pmReport }),
      promotePostMortem({ project: droppedProject, postMortem: pmReport }),
    ]);
    const dropChannels = [...(tgDropSent ? ['Telegram'] : []), ...(pmPromoRes?.published || [])];
    const dropNote = dropChannels.length ? ` (부검 발행: ${dropChannels.join(', ')})` : '';

    events.push({
      projectId: droppedProject.slug,
      projectTitle: droppedProject.title,
      department: droppedProject.department,
      agentId: 'qa-tera',
      agentName: '까칠한 QA 테라',
      agentRole: '품질보증·레드팀',
      eventType: 'dropped',
      severity: 'danger',
      message: `[3진 아웃 공식 폐기 · ${qaResult.score}점] "${droppedProject.title}" 드랍 — 부검 리포트 발행${dropNote}`,
      detail: pmReport.verdict,
      score: qaResult.score,
      createdAt: nowIso(3500),
    });

    fs.rmSync(draftAppDir, { recursive: true, force: true });
    saveState(state);
    await pushStudioSync({
      studioPatch: makeStudioPatch(state, llm.getPanelSummary()),
      project: droppedProject,
      events,
      report: reportDoc,
      ackDirectives,
    });
    return { continued: true, finishedProject: true };
  }

  return { continued: false, finishedProject: false };
}

async function main() {
  const startedAt = Date.now();
  const state = loadState();
  const llm = createLlmRouter();

  const remoteCtx = await pullStudioContext();
  const pendingDirectives = [...(remoteCtx?.pendingDirectives || [])];

  if (remoteCtx?.studioState) {
    if (remoteCtx.studioState.status === 'paused') {
      console.log('[ZeroWon Engine] Studio is PAUSED by Chairman. Sending heartbeat and exiting cleanly.');
      state.status = 'paused';
      state.currentStage = 'PAUSED_BY_CHAIRMAN';
      saveState(state);
      await pushStudioSync({ studioPatch: makeStudioPatch(state, state.llmProviderActive) });
      return;
    }
    if (remoteCtx.studioState.nextDepartmentOverride) {
      state.nextDepartmentOverride = remoteCtx.studioState.nextDepartmentOverride;
    }
  }

  if (!llm.hasKeys()) {
    console.log('[ZeroWon Engine] No AI API keys configured yet. Entering waiting_for_keys gracefully.');
    state.status = 'waiting_for_keys';
    state.llmProviderActive = '무료 API 키 연결 대기중 (GitHub Secrets 설정 필요)';
    saveState(state);
    await pushStudioSync({ studioPatch: makeStudioPatch(state, state.llmProviderActive) });
    return;
  }

  try {
    state.status = 'running';
    let finishedCount = 0;
    for (let i = 0; i < STEPS_PER_RUN; i++) {
      if (Date.now() - startedAt > MAX_RUN_MS) {
        console.log('[ZeroWon Engine] Run wall-clock budget reached cleanly; handing off to next relay.');
        break;
      }
      const outcome = await runSingleStep(state, llm, remoteCtx, pendingDirectives);
      if (outcome.finishedProject) {
        finishedCount += 1;
        if (finishedCount >= MAX_PROJECTS_PER_RUN) break;
      }
      if (!outcome.continued) break;
    }
    console.log(`[ZeroWon Engine] Relay run completed cleanly (finishedProjects=${finishedCount}).`);
  } catch (err) {
    if (err instanceof NoApiKeyError) {
      state.status = 'waiting_for_keys';
      saveState(state);
      await pushStudioSync({ studioPatch: makeStudioPatch(state, '무료 API 키 대기중') });
      return;
    }
    if (err instanceof AllProvidersRateLimitedError) {
      console.warn('[ZeroWon Engine] All AI providers rate-limited; entering graceful cooldown.');
      state.status = 'cooldown';
      state.llmProviderActive = '무료 한도 쿨다운 (다음 릴레이 자동 재개)';
      saveState(state);
      await pushStudioSync({
        studioPatch: makeStudioPatch(state, state.llmProviderActive),
        events: [
          {
            projectId: state.activeDraft?.slug || '',
            projectTitle: state.activeDraft?.title || '스튜디오 엔진',
            department: 'hq',
            agentId: 'system',
            agentName: '자율 엔진',
            agentRole: '시스템',
            eventType: 'system',
            severity: 'warn',
            message: '무료 AI API 일시 한도 도달 — 안전 쿨다운 모드 진입 (다음 릴레이 자동 재개)',
            detail: err.message,
            score: 0,
          },
        ],
      });
      return;
    }
    console.error('[ZeroWon Engine] Unexpected cycle error:', err);
    await pushStudioSync({
      events: [
        {
          projectId: state.activeDraft?.slug || '',
          projectTitle: state.activeDraft?.title || '스튜디오 엔진',
          department: 'hq',
          agentId: 'system',
          agentName: '자율 엔진',
          agentRole: '시스템',
          eventType: 'system',
          severity: 'danger',
          message: '작업 릴레이 중 예외 발생 — 다음 릴레이에서 자동 복구 시도',
          detail: String(err?.message || err).slice(0, 500),
          score: 0,
        },
      ],
    });
    process.exitCode = 1;
  }
}

main();
