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
import { rebuildArcadeSite } from './arcade-builder.mjs';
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
const [REPO_OWNER, REPO_NAME] = GITHUB_REPO.split('/');
const ARCADE_BASE_URL = (
  process.env.ARCADE_BASE_URL || `https://${REPO_OWNER}.github.io/${REPO_NAME}`
).replace(/\/$/, '');
const STEPS_PER_RUN = Math.max(1, Math.min(8, Number(process.env.STEPS_PER_RUN || 2)));

function nowIso() {
  return new Date().toISOString();
}

function loadState() {
  return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
}

function saveState(state) {
  state.updatedAt = nowIso();
  state.lastHeartbeatAt = state.updatedAt;
  fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + '\n');
}

function recalcDeptScores(state) {
  for (const dept of ['game', 'utility']) {
    const items = (state.projects || []).filter((p) => p.department === dept && (p.status === 'shipped' || p.status === 'dropped'));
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

function makeStudioPatch(state, providerName) {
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
    llmProviderActive: providerName || state.llmProviderActive,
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

async function runSingleStep(state, llm, remoteCtx, pendingDirectives) {
  const ackDirectives = [];
  const events = [];

  // Check if Chairman requested force_reject on an in-progress draft
  const forceRejectDir = pendingDirectives.find((d) => d.type === 'force_reject');
  if (forceRejectDir && state.activeDraft) {
    state.activeDraft.qaFeedback = `[이사회 의장 직권 반려]: ${forceRejectDir.instruction}`;
    state.activeDraft.stage = 'REWORKING';
    state.currentStage = 'REWORKING';
    ackDirectives.push({ id: forceRejectDir.id, status: 'applied', responseNote: '현재 진행 프로젝트를 강제 재작업 단계로 반려했습니다.' });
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
    // remove consumed directive from local queue
    const idx = pendingDirectives.indexOf(forceRejectDir);
    if (idx !== -1) pendingDirectives.splice(idx, 1);
  }

  // STAGE 1: IDLE -> IDEATION & DESIGN
  if (!state.activeDraft || state.currentStage === 'IDLE_READY') {
    const agendaDir = pendingDirectives.find((d) => d.type === 'new_agenda');
    const forceRunDir = pendingDirectives.find((d) => d.type === 'force_run');
    const department = pickNextDepartment(state, agendaDir);
    const catalog = [
      ...(state.projects || []),
      ...((remoteCtx && remoteCtx.recentProjects) || []),
    ];

    console.log(`[ZeroWon Engine] Stage IDEATING (${department})...`);
    const { spec, provider } = await runIdeationAndDesign(llm, {
      department,
      recentProjects: catalog,
      chairmanAgenda: agendaDir?.instruction || '',
    });

    // Guarantee unique slug
    let uniqueSlug = spec.slug;
    const existingSlugs = new Set(catalog.map((p) => p.slug));
    if (existingSlugs.has(uniqueSlug)) {
      uniqueSlug = `${uniqueSlug}-${Date.now().toString().slice(-4)}`;
    }
    spec.slug = uniqueSlug;

    state.cycleCount = (state.cycleCount || 0) + 1;
    state.lastDepartment = department;
    state.status = 'running';
    state.currentStage = 'CODING';
    state.activeAgent = '리드개발 민수';
    state.llmProviderActive = provider;
    state.activeDraft = {
      ...spec,
      department,
      status: 'coding',
      stageIndex: 2,
      attempt: 1,
      maxAttempts: 3,
      qaScore: 0,
      qaSummary: '1차 개발 진행 중',
      qaChecks: {},
      rejectionHistory: [],
      qaFeedback: '',
      createdAt: nowIso(),
      llmUsed: provider,
    };

    setAgentStatus(state, 'pm-jihoon', `"${spec.title}" 기획 승인 및 배정 완료`);
    setAgentStatus(state, 'cd-sora', `Anti-Slop 통과 컨셉 확정 (${spec.title})`);
    setAgentStatus(state, 'dev-minsu', `"${spec.title}" 모바일 터치 1차 구현 대기`);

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

    events.push(
      {
        projectId: spec.slug,
        projectTitle: spec.title,
        department,
        agentId: 'pm-jihoon',
        agentName: 'PM 지훈',
        agentRole: '총괄 PM',
        eventType: 'ideation',
        severity: 'info',
        message: `[사이클 #${state.cycleCount}] 신규 프로젝트 "${spec.title}" 착수 (${department === 'game' ? '게임 팀' : '유틸 팀'})`,
        detail: `${spec.pmNote} / ${spec.cdNote}`,
        score: 0,
      }
    );

    saveState(state);
    await pushStudioSync({
      studioPatch: makeStudioPatch(state, provider),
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
    const { html, provider } = await runLeadDevCoding(llm, {
      department: draft.department,
      spec: draft,
      attempt: draft.attempt,
      previousHtml,
      qaFeedback: draft.qaFeedback,
    });

    const draftAppDir = path.join(DRAFT_DIR, draft.slug);
    fs.mkdirSync(draftAppDir, { recursive: true });
    fs.writeFileSync(path.join(draftAppDir, 'index.html'), html);

    draft.status = 'qa_testing';
    draft.stageIndex = 3;
    draft.llmUsed = provider;
    state.currentStage = 'QA_TESTING';
    state.activeAgent = '까칠한 QA 테라';
    state.llmProviderActive = provider;
    setAgentStatus(state, 'dev-minsu', `"${draft.title}" ${draft.attempt}차 빌드 제출 완료`);
    setAgentStatus(state, 'qa-tera', `"${draft.title}" 390×844 실구동 검수 대기`);

    events.push({
      projectId: draft.slug,
      projectTitle: draft.title,
      department: draft.department,
      agentId: 'dev-minsu',
      agentName: '리드개발 민수',
      agentRole: '풀스택·게임 개발자',
      eventType: 'coding',
      severity: 'info',
      message: `[${draft.attempt}차 빌드 제출] "${draft.title}" 단일 모바일 웹앱 구현 완료 (${Math.round(Buffer.byteLength(html) / 1024)}KB)`,
      detail: draft.attempt > 1 ? 'QA 반려 지적 사항을 반영해 재작성했습니다. 재검수 요청합니다.' : '터치 퍼스트 레이아웃과 WebAudio 합성 로직 구현 완료.',
      score: 0,
    });

    saveState(state);
    await pushStudioSync({
      studioPatch: makeStudioPatch(state, provider),
      project: draft,
      events,
      ackDirectives,
    });
    return { continued: true, finishedProject: false };
  }

  // STAGE 3: QA_TESTING -> Real Playwright Mobile QA + QA 테라 100-pt grading -> SHIP or REJECT or 3-STRIKE DROP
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

    console.log(`[ZeroWon Engine] Running Playwright Mobile QA on ${draft.slug} (attempt ${draft.attempt}/3)...`);
    const playwrightReport = await runMobilePlaywrightQa({ appDir: draftAppDir, screenshotPath });

    const qaResult = await runQaReview(llm, {
      department: draft.department,
      spec: draft,
      html,
      playwrightReport,
      attempt: draft.attempt,
    });

    draft.qaScore = qaResult.score;
    draft.qaSummary = qaResult.summary;
    draft.qaChecks = qaResult.qaChecks;
    draft.llmUsed = qaResult.provider;
    state.llmProviderActive = qaResult.provider;

    // CASE A: QA PASS (>= 80) -> SHIP TO ARCADE + TELEGRAM!
    if (qaResult.passed) {
      console.log(`[ZeroWon Engine] QA PASSED (${qaResult.score}/100)! Shipping ${draft.slug}...`);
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

      setAgentStatus(state, 'qa-tera', `"${shippedProject.title}" ${qaResult.score}점 출시 승인`);
      setAgentStatus(state, 'mkt-yuna', `"${shippedProject.title}" 아케이드 등재 및 브리핑 완료`);

      // Rebuild static GitHub Pages arcade
      rebuildArcadeSite();

      // Multi-channel official brand promotion (Telegram + Bluesky + Mastodon + Dev.to)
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

      events.push(
        {
          projectId: shippedProject.slug,
          projectTitle: shippedProject.title,
          department: shippedProject.department,
          agentId: 'qa-tera',
          agentName: '까칠한 QA 테라',
          agentRole: '품질보증·레드팀',
          eventType: 'qa_pass',
          severity: 'success',
          message: `[출시 승인 · ${qaResult.score}점] "${shippedProject.title}" ${draft.attempt}차 실구동 검수 통과!`,
          detail: qaResult.summary,
          score: qaResult.score,
        },
        {
          projectId: shippedProject.slug,
          projectTitle: shippedProject.title,
          department: shippedProject.department,
          agentId: 'mkt-yuna',
          agentName: '마케터 유나',
          agentRole: '그로스 마케터',
          eventType: 'shipped',
          severity: 'success',
          message: `[정식 출시] ${mkt.headline}${channelNote}`,
          detail: mkt.marketingCopy,
          score: qaResult.score,
        }
      );

      // Periodic Weekly/Milestone HR Review every 5 completed projects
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
          createdAt: nowIso(),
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
        });
      }

      fs.rmSync(draftAppDir, { recursive: true, force: true });
      saveState(state);
      await pushStudioSync({
        studioPatch: makeStudioPatch(state, qaResult.provider),
        project: shippedProject,
        events,
        report,
        ackDirectives,
      });
      return { continued: false, finishedProject: true };
    }

    // CASE B: QA REJECT (< 80)
    state.totalRejections = (state.totalRejections || 0) + 1;
    const rejEntry = {
      attempt: draft.attempt,
      score: qaResult.score,
      critique: qaResult.critique || qaResult.summary,
      reviewer: '까칠한 QA 테라',
      at: nowIso(),
    };
    draft.rejectionHistory = [...(draft.rejectionHistory || []), rejEntry];
    draft.qaFeedback = `${qaResult.summary}\n수정 명령: ${qaResult.critique}`;

    // Subcase B1: Still has rework attempts left (attempt < 3)
    if (draft.attempt < 3) {
      console.log(`[ZeroWon Engine] QA REJECTED (${qaResult.score}/100, attempt ${draft.attempt}/3) -> Rework!`);
      draft.attempt += 1;
      draft.status = 'reworking';
      draft.stageIndex = 4;
      state.currentStage = 'REWORKING';
      state.activeAgent = '리드개발 민수';
      setAgentStatus(state, 'qa-tera', `"${draft.title}" ${qaResult.score}점 반려 (${draft.attempt - 1}차)`);
      setAgentStatus(state, 'dev-minsu', `"${draft.title}" 반려 지적사항 긴급 리팩토링 착수`);

      events.push({
        projectId: draft.slug,
        projectTitle: draft.title,
        department: draft.department,
        agentId: 'qa-tera',
        agentName: '까칠한 QA 테라',
        agentRole: '품질보증·레드팀',
        eventType: 'qa_reject',
        severity: 'warn',
        message: `[${draft.attempt - 1}차 반려 · ${qaResult.score}점] "${draft.title}" 기준(80점) 미달 — 재수정 명령`,
        detail: qaResult.critique,
        score: qaResult.score,
      });

      saveState(state);
      await pushStudioSync({
        studioPatch: makeStudioPatch(state, qaResult.provider),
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
    setAgentStatus(state, 'qa-tera', `"${droppedProject.title}" 3회 반려로 공식 폐기 집행`);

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
      createdAt: nowIso(),
    };

    const [tgDropSent, pmPromoRes] = await Promise.all([
      notifyTelegramDrop({
        project: droppedProject,
        postMortem: pmReport,
      }),
      promotePostMortem({
        project: droppedProject,
        postMortem: pmReport,
      }),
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
    });

    fs.rmSync(draftAppDir, { recursive: true, force: true });
    saveState(state);
    await pushStudioSync({
      studioPatch: makeStudioPatch(state, qaResult.provider),
      project: droppedProject,
      events,
      report: reportDoc,
      ackDirectives,
    });
    return { continued: false, finishedProject: true };
  }

  return { continued: false, finishedProject: false };
}

async function main() {
  const state = loadState();
  const llm = createLlmRouter();

  // Pull live status + Chairman directives from Cloud Run / Firestore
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
    console.log('[ZeroWon Engine] No free LLM API keys configured yet. Entering waiting_for_keys gracefully.');
    state.status = 'waiting_for_keys';
    state.llmProviderActive = '무료 API 키 연결 대기중 (GitHub Secrets 설정 필요)';
    saveState(state);
    await pushStudioSync({
      studioPatch: makeStudioPatch(state, state.llmProviderActive),
    });
    return;
  }

  try {
    state.status = 'running';
    for (let i = 0; i < STEPS_PER_RUN; i++) {
      const outcome = await runSingleStep(state, llm, remoteCtx, pendingDirectives);
      if (!outcome.continued || outcome.finishedProject) break;
    }
    console.log('[ZeroWon Engine] Relay run completed cleanly.');
  } catch (err) {
    if (err instanceof NoApiKeyError) {
      state.status = 'waiting_for_keys';
      saveState(state);
      await pushStudioSync({ studioPatch: makeStudioPatch(state, '무료 API 키 대기중') });
      return;
    }
    if (err instanceof AllProvidersRateLimitedError) {
      console.warn('[ZeroWon Engine] All free LLM providers rate-limited; entering graceful cooldown.');
      state.status = 'cooldown';
      state.llmProviderActive = '무료 한도 쿨다운 (다음 20분 릴레이 자동 재개)';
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
            message: '무료 AI API 일시 한도 도달 — 안전 쿨다운 모드 진입 (다음 20분 릴레이 자동 재개)',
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
          message: `작업 릴레이 중 예외 발생 — 다음 릴레이에서 자동 복구 시도`,
          detail: String(err?.message || err).slice(0, 500),
          score: 0,
        },
      ],
    });
    process.exitCode = 1;
  }
}

main();
