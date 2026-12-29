import fs from 'node:fs';

function escapeTelegramHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function isTelegramConfigured() {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
}

export async function notifyTelegramLaunch({ project, headline, marketingCopy, playUrl, dashboardUrl, screenshotPath }) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.log('[Telegram] Skipped (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID not set).');
    return false;
  }

  const deptTag = project.department === 'game' ? '🎮 모바일 미니게임 팀' : '🛠️ 유틸·장난감 팀';
  const rejections = Array.isArray(project.rejectionHistory) ? project.rejectionHistory.length : 0;

  const caption = [
    `<b>🚀 [ZeroWon Studio 신작 출시]</b>`,
    `<b>${escapeTelegramHtml(project.title)}</b>`,
    `${deptTag} · <b>QA ${project.qaScore}점 통과</b> (${rejections}회 반려 극복)`,
    '',
    `<i>${escapeTelegramHtml(headline || project.tagline)}</i>`,
    escapeTelegramHtml(marketingCopy || project.tagline),
    '',
    playUrl ? `▶️ <a href="${escapeTelegramHtml(playUrl)}">모바일에서 바로 플레이</a>` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 1000);

  try {
    if (screenshotPath && fs.existsSync(screenshotPath) && screenshotPath.endsWith('.png')) {
      const form = new FormData();
      form.append('chat_id', chatId);
      form.append('caption', caption);
      form.append('parse_mode', 'HTML');
      const bytes = fs.readFileSync(screenshotPath);
      form.append('photo', new Blob([bytes], { type: 'image/png' }), `${project.slug}.png`);

      const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(30_000),
      });
      if (res.ok) return true;
      console.warn('[Telegram] sendPhoto failed, falling back to sendMessage:', res.status);
    }

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: caption,
        parse_mode: 'HTML',
        disable_web_page_preview: false,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    return res.ok;
  } catch (err) {
    console.warn('[Telegram] Notification failed:', err.message);
    return false;
  }
}

export async function notifyTelegramDrop({ project, postMortem }) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;

  const deptTag = project.department === 'game' ? '🎮 모바일 미니게임 팀' : '🛠️ 유틸·장난감 팀';
  const text = [
    `<b>🪦 [ZeroWon Studio 3진 아웃 폐기 속보]</b>`,
    `<b>${escapeTelegramHtml(project.title)}</b> (${deptTag})`,
    `최종 QA <b>${project.qaScore}점</b> — 3회 연속 반려로 프로젝트 공식 드랍!`,
    '',
    escapeTelegramHtml(postMortem.summary),
    `📌 판정: <b>${escapeTelegramHtml(postMortem.verdict)}</b>`,
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 1000);

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
      signal: AbortSignal.timeout(20_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
