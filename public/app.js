const els = {
  themeColorMeta: document.getElementById('themeColorMeta'),
  themeLightBtn: document.getElementById('themeLightBtn'),
  themeDarkBtn: document.getElementById('themeDarkBtn'),
  localModelPill: document.getElementById('localModelPill'),
  localModelDot: document.getElementById('localModelDot'),
  localModelText: document.getElementById('localModelText'),
  localModelPanelDesc: document.getElementById('localModelPanelDesc'),
  syncDot: document.getElementById('syncDot'),
  syncText: document.getElementById('syncText'),
  notifyBtn: document.getElementById('notifyBtn'),
  notifyBadgeDot: document.getElementById('notifyBadgeDot'),
  heroSub: document.getElementById('heroSub'),
  captureBtn: document.getElementById('captureBtn'),
  refreshAllBtn: document.getElementById('refreshAllBtn'),
  refreshAllText: document.getElementById('refreshAllText'),
  smartSwitchBtn: document.getElementById('smartSwitchBtn'),
  smartSwitchText: document.getElementById('smartSwitchText'),
  accountsGrid: document.getElementById('accountsGrid'),
  addAccountBtn: document.getElementById('addAccountBtn'),
  recommendBtn: document.getElementById('recommendBtn'),
  stopJobBtn: document.getElementById('stopJobBtn'),
  recMeta: document.getElementById('recMeta'),
  recReason: document.getElementById('recReason'),
  jobBox: document.getElementById('jobBox'),
  jobTitle: document.getElementById('jobTitle'),
  jobStatusBadge: document.getElementById('jobStatusBadge'),
  jobLog: document.getElementById('jobLog'),
  jobPromptRow: document.getElementById('jobPromptRow'),
  copyPromptBtn: document.getElementById('copyPromptBtn'),
  desktopNotifyToggle: document.getElementById('desktopNotifyToggle'),
  autoSwitchToggle: document.getElementById('autoSwitchToggle'),
  testNotifyBtn: document.getElementById('testNotifyBtn'),
  notifList: document.getElementById('notifList'),
  editSheet: document.getElementById('editSheet'),
  editSheetTitle: document.getElementById('editSheetTitle'),
  editCloseBtn: document.getElementById('editCloseBtn'),
  editCancelBtn: document.getElementById('editCancelBtn'),
  editDeleteBtn: document.getElementById('editDeleteBtn'),
  editForm: document.getElementById('editForm'),
  editNameInput: document.getElementById('editNameInput'),
  editLoginTypeInput: document.getElementById('editLoginTypeInput'),
  editEmailInput: document.getElementById('editEmailInput'),
  editNoteInput: document.getElementById('editNoteInput'),
  editPasswordInput: document.getElementById('editPasswordInput'),
  editTotpInput: document.getElementById('editTotpInput'),
  togglePwdBtn: document.getElementById('togglePwdBtn'),
  totpSheet: document.getElementById('totpSheet'),
  totpAccountDesc: document.getElementById('totpAccountDesc'),
  totpCode: document.getElementById('totpCode'),
  totpBar: document.getElementById('totpBar'),
  totpCountdown: document.getElementById('totpCountdown'),
  totpCloseBtn: document.getElementById('totpCloseBtn'),
  totpCloseFooterBtn: document.getElementById('totpCloseFooterBtn'),
  totpCopyBtn: document.getElementById('totpCopyBtn'),
  toastStack: document.getElementById('toastStack'),
};

let appState = null;
let editingAccountId = null;
let activeJobId = null;
let activeJobPrompt = '';
let jobPollTimer = null;
let totpTimer = null;
let totpAccountId = null;
let currentTotpCode = '';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toast(msg, isError = false) {
  const el = document.createElement('div');
  el.className = `toast${isError ? ' is-error' : ''}`;
  el.textContent = msg;
  els.toastStack.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return data;
}

function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '即将恢复';
  const totalSec = Math.floor(ms / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (d > 0) return `${d}天${h}小时${m}分`;
  if (h > 0) return `${h}小时${String(m).padStart(2, '0')}分${String(s).padStart(2, '0')}秒`;
  return `${m}分${String(s).padStart(2, '0')}秒`;
}

function formatResetClock(iso) {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const now = new Date();
  const isToday = dt.toDateString() === now.toDateString();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const isTomorrow = dt.toDateString() === tomorrow.toDateString();
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  if (isToday) return `今天 ${hh}:${mm}`;
  if (isTomorrow) return `明天 ${hh}:${mm}`;
  return `${dt.getMonth() + 1}/${dt.getDate()} ${hh}:${mm}`;
}

function formatRelativeTime(iso) {
  if (!iso) return '未同步';
  const diff = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diff < 10) return '刚刚';
  if (diff < 60) return `${diff} 秒前`;
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
  return formatResetClock(iso);
}

function pctTone(pct, limited = false) {
  if (pct === null || pct === undefined) return 'is-muted';
  if (limited || pct <= 5) return 'is-red';
  if (pct <= 25) return 'is-warn';
  return 'is-ok';
}

function planLabel(plan) {
  if (!plan) return '';
  const low = String(plan).toLowerCase();
  if (low === 'self_serve_business_prolite') return 'PROLITE';
  if (low.includes('prolite')) return 'PROLITE';
  if (low.includes('business')) return 'BUSINESS';
  return String(plan).toUpperCase().slice(0, 12);
}

function loginTypeLabel(type) {
  if (type === 'google_oauth') return 'Google 登录';
  if (type === 'oauth') return 'OAuth 登录';
  return '密码 + 2FA';
}

function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.documentElement.classList.toggle('dark-theme-active', isDark);
  els.themeColorMeta.setAttribute('content', isDark ? '#000000' : '#fbfbfd');
  els.themeLightBtn.classList.toggle('is-active', !isDark);
  els.themeDarkBtn.classList.toggle('is-active', isDark);
}

function renderTopBar(state) {
  applyTheme(state.settings.theme);

  const lm = state.localModelStatus || {};
  els.localModelDot.className = `dot ${lm.online ? 'is-green' : 'is-orange'}`;
  els.localModelText.textContent = lm.online ? '千问 4 在线' : '本地模型离线';
  els.localModelPanelDesc.textContent = lm.online
    ? `已连接 ${lm.displayName || lm.modelId}（${lm.endpoint}）`
    : '当前未检测到本地千问 4，仍可 1 秒热切或用内置规则推荐';

  const sm = state.syncMeta || {};
  if (sm.syncing) {
    els.syncDot.className = 'dot is-blue';
    els.syncText.textContent = '正在同步…';
  } else if (sm.offline) {
    els.syncDot.className = 'dot is-orange';
    els.syncText.textContent = '离线/重试中';
  } else {
    els.syncDot.className = 'dot is-green';
    els.syncText.textContent = `已同步 · ${formatRelativeTime(sm.lastSyncAt)}`;
  }

  els.notifyBadgeDot.classList.toggle('is-off', !state.settings.desktopNotify);
  els.desktopNotifyToggle.checked = Boolean(state.settings.desktopNotify);
  els.autoSwitchToggle.checked = Boolean(state.settings.autoSwitchOnDepleted);
}

function renderHeroSummary(state) {
  const accounts = state.accounts || [];
  const active = accounts.find((a) => a.active);
  const readyUsable = accounts.filter(
    (a) =>
      a.tokenReady &&
      a.limitReached !== true &&
      (a.windowRemainingPercent === null || a.windowRemainingPercent > 0)
  );
  const cooling = accounts
    .filter((a) => a.windowResetAt && Date.parse(a.windowResetAt) > Date.now() && (a.limitReached || a.windowRemainingPercent === 0))
    .sort((a, b) => Date.parse(a.windowResetAt) - Date.parse(b.windowResetAt));

  const parts = [];
  if (active) {
    const winTxt = active.windowRemainingPercent !== null ? `5h 剩 ${active.windowRemainingPercent}%` : '待同步';
    parts.push(`当前使用：${active.name}${active.email ? `（${active.email}）` : ''} · ${winTxt}`);
  } else {
    parts.push('尚未检测到当前登录账号');
  }
  parts.push(`立即可用 ${readyUsable.length} 个`);
  if (cooling.length > 0) {
    const ms = Date.parse(cooling[0].windowResetAt) - Date.now();
    parts.push(`最快恢复：${cooling[0].name} ${formatDuration(ms)}后（${formatResetClock(cooling[0].windowResetAt)}）`);
  }
  els.heroSub.textContent = parts.join(' ｜ ');
}

function renderAccountCard(acc, recommendedId) {
  const isRec = recommendedId && acc.id === recommendedId && !acc.active;
  const winPct = acc.windowRemainingPercent;
  const wkPct = acc.weeklyRemainingPercent;
  const winTone = pctTone(winPct, acc.limitReached === true);
  const wkTone = pctTone(wkPct, wkPct === 0);

  let statusChip = `<span class="chip">待入库</span>`;
  if (acc.active && !acc.tokenRevoked) statusChip = `<span class="chip chip-active">当前使用</span>`;
  else if (acc.tokenRevoked) statusChip = `<span class="chip chip-warn">需重登</span>`;
  else if (acc.tokenReady && acc.limitReached) statusChip = `<span class="chip chip-limited">冷却中</span>`;
  else if (acc.tokenReady && winPct !== null && winPct > 0) statusChip = `<span class="chip chip-ok">可用</span>`;
  else if (acc.tokenReady) statusChip = `<span class="chip chip-warn">已入库</span>`;

  const planChip = acc.planType ? `<span class="chip chip-plan">${esc(planLabel(acc.planType))}</span>` : '';
  const loginChip = `<span class="chip">${esc(loginTypeLabel(acc.loginType))}</span>`;
  const isWeeklyOnly = (acc.windowDurationSeconds || 18000) >= 86400 && (wkPct === null || wkPct === undefined);
  const winLabel = isWeeklyOnly ? '本周 7 天剩余' : '5 小时窗口剩余';

  const winResetMs = acc.windowResetAt ? Date.parse(acc.windowResetAt) - Date.now() : null;
  const wkResetMs = acc.weeklyResetAt ? Date.parse(acc.weeklyResetAt) - Date.now() : null;

  let winResetHtml = '<span>暂未捕捉令牌</span><span>登录一次即可自动同步</span>';
  if (acc.tokenReady) {
    if (acc.windowResetAt && winResetMs > 0) {
      winResetHtml = `<span class="meter-reset-strong mono" data-reset-iso="${esc(acc.windowResetAt)}">${esc(formatDuration(winResetMs))}后恢复</span><span>${esc(formatResetClock(acc.windowResetAt))} 重置</span>`;
    } else if (acc.lastSyncedAt) {
      winResetHtml = `<span class="meter-reset-strong">额度充足</span><span>${esc(formatRelativeTime(acc.lastSyncedAt))}更新</span>`;
    } else {
      winResetHtml = `<span>等待首次同步</span><span>点击右上角刷新</span>`;
    }
  }

  let wkResetHtml = '<span>本周剩余待同步</span><span>7 天滚动周期</span>';
  if (acc.tokenReady) {
    if (acc.weeklyResetAt && wkResetMs > 0) {
      wkResetHtml = `<span class="meter-reset-strong mono" data-reset-iso="${esc(acc.weeklyResetAt)}">${esc(formatDuration(wkResetMs))}后重置</span><span>${esc(formatResetClock(acc.weeklyResetAt))}</span>`;
    } else if (acc.lastSyncedAt) {
      wkResetHtml = `<span class="meter-reset-strong">本周正常</span><span>7 天滚动周期</span>`;
    }
  }

  // Model limitation banner
  let bannerHtml = '';
  const restrictedModels = Object.entries(acc.modelUsage || {}).filter(([, info]) => info && !info.available);
  if (acc.lastError) {
    bannerHtml = `<div class="card-banner is-err">同步异常：${esc(acc.lastError)}</div>`;
  } else if (restrictedModels.length > 0) {
    const [mName, info] = restrictedModels[0];
    const atTxt = info.availableAt ? ` · ${formatResetClock(info.availableAt)} 恢复` : '';
    bannerHtml = `<div class="card-banner is-warn">${esc(mName)} 暂不可用${esc(atTxt)}</div>`;
  } else if (!acc.tokenReady) {
    bannerHtml = `<div class="card-banner">${
      acc.loginType === 'google_oauth'
        ? '尚未入库：点击「谷歌登录入库」，在浏览器用 Google 登录一次即可永久免重登监控。'
        : '尚未入库：点击「OAuth 登录入库」或「本地模型登录」，入库后即可 1 秒热切。'
    }</div>`;
  } else if (acc.note) {
    bannerHtml = `<div class="card-banner">${esc(acc.note)}</div>`;
  }

  let primaryActions = '';
  if (acc.tokenReady && !acc.tokenRevoked && acc.active) {
    primaryActions = `<span class="pill-btn pill-active-state">已激活</span>`;
  } else if (acc.tokenReady && !acc.tokenRevoked) {
    primaryActions = `<button type="button" class="pill-btn pill-blue" data-action="switch" data-id="${esc(acc.id)}">一键切换</button>`;
  } else if (acc.loginType === 'google_oauth') {
    primaryActions = `<button type="button" class="pill-btn pill-blue" data-action="oauth" data-id="${esc(acc.id)}">谷歌登录入库</button>`;
  } else if (acc.hasPassword) {
    primaryActions = `
      <button type="button" class="pill-btn pill-blue" data-action="auto-login" data-id="${esc(acc.id)}">一键自动登录</button>
      <button type="button" class="pill-btn pill-soft" data-action="oauth" data-id="${esc(acc.id)}">手动 OAuth</button>
    `;
  } else {
    primaryActions = `
      <button type="button" class="pill-btn pill-blue" data-action="oauth" data-id="${esc(acc.id)}">OAuth 登录入库</button>
      <button type="button" class="pill-btn pill-soft" data-action="agent-login" data-id="${esc(acc.id)}">本地模型登录</button>
    `;
  }

  const totpBtn = acc.hasTotpSecret
    ? `<button type="button" class="pill-btn pill-soft" data-action="totp" data-id="${esc(acc.id)}">2FA</button>`
    : '';

  return `
    <article class="account-card${acc.active ? ' is-active' : ''}${isRec ? ' is-recommended' : ''}" data-account-id="${esc(acc.id)}">
      <div class="card-top">
        <div>
          <div class="card-title-row">
            <h3 class="card-name">${esc(acc.name)}</h3>
            ${isRec ? '<span class="chip chip-ok">推荐切换</span>' : ''}
          </div>
          <div class="card-email">${esc(acc.email || '未绑定邮箱（谷歌登录后自动识别）')}</div>
        </div>
        <div class="card-chips">
          ${statusChip}
          ${planChip}
          ${loginChip}
        </div>
      </div>

      <div class="meters-wrap">
        <div class="meter-box">
          <div class="meter-head">
            <span class="meter-label">${esc(winLabel)}</span>
            <span class="meter-pct mono ${winTone}">${winPct !== null ? `${winPct}%` : '--'}</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${winTone}" style="width:${winPct !== null ? winPct : 0}%"></div>
          </div>
          <div class="meter-reset">${winResetHtml}</div>
        </div>

        <div class="meter-box">
          <div class="meter-head">
            <span class="meter-label">${isWeeklyOnly ? '5 小时窗口' : '本周 7 天剩余'}</span>
            <span class="meter-pct mono ${isWeeklyOnly ? 'is-ok' : wkTone}">${isWeeklyOnly ? '无限制' : wkPct !== null ? `${wkPct}%` : '--'}</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${isWeeklyOnly ? 'is-ok' : wkTone}" style="width:${isWeeklyOnly ? 100 : wkPct !== null ? wkPct : 0}%"></div>
          </div>
          <div class="meter-reset">${isWeeklyOnly ? '<span class="meter-reset-strong">不设 5 小时上限</span><span>按 7 天总额度计算</span>' : wkResetHtml}</div>
        </div>
      </div>

      ${bannerHtml}

      <div class="card-foot">
        <div class="card-foot-left">${primaryActions}</div>
        <div class="card-foot-right">
          ${totpBtn}
          <button type="button" class="pill-btn pill-soft" data-action="edit" data-id="${esc(acc.id)}">编辑</button>
        </div>
      </div>
    </article>
  `;
}

function renderRecommendation(state) {
  const rec = state.lastRecommendation;
  if (!rec) {
    els.recMeta.textContent = '点击「评估推荐」或「智能换到有额度账号」查看调度建议';
    els.recReason.textContent = '';
    return;
  }
  const src = rec.usedLocalModel ? `由本机 ${rec.modelName || '千问 4'} 评估` : `由${rec.modelName || '内置规则引擎'}评估`;
  els.recMeta.textContent = `${src} · ${formatRelativeTime(rec.createdAt)}`;
  els.recReason.textContent = rec.reason || '';
}

function renderNotifications(state) {
  const list = state.notifications || [];
  if (list.length === 0) {
    els.notifList.innerHTML = `<div class="notif-empty">暂无提醒记录。额度到期或恢复时会自动推送到 macOS 通知中心。</div>`;
    return;
  }
  els.notifList.innerHTML = list
    .slice(0, 8)
    .map(
      (n) => `
      <div class="notif-item">
        <div class="notif-top">
          <span>${esc(n.title)}</span>
          <span class="mono">${esc(formatResetClock(n.createdAt))}</span>
        </div>
        <div>${esc(n.message)}</div>
      </div>
    `
    )
    .join('');
}

function renderJobPanel(job) {
  if (!job) {
    els.jobBox.hidden = true;
    els.stopJobBtn.hidden = true;
    return;
  }
  els.jobBox.hidden = false;
  els.jobTitle.textContent = job.title;
  els.jobStatusBadge.textContent = job.status === 'running' ? '执行中' : job.status === 'succeeded' ? '已完成' : job.status === 'stopped' ? '已停止' : '未完成';
  els.jobLog.textContent = (job.logs || []).join('\n');
  els.jobLog.scrollTop = els.jobLog.scrollHeight;
  els.stopJobBtn.hidden = job.status !== 'running';
  activeJobPrompt = job.promptText || '';
  els.jobPromptRow.hidden = !activeJobPrompt;
}

function renderAll(state) {
  appState = state;
  renderTopBar(state);
  renderHeroSummary(state);
  const recId = state.settings.autoSwitchOnDepleted || state.lastRecommendation ? state.lastRecommendation?.recommendedId : null;
  els.accountsGrid.innerHTML = (state.accounts || []).map((a) => renderAccountCard(a, recId)).join('');
  renderRecommendation(state);
  renderNotifications(state);

  const running = (state.activeJobs || []).find((j) => j.status === 'running');
  const latest = running || (state.activeJobs || [])[0] || null;
  if (latest) {
    renderJobPanel(latest);
    if (latest.status === 'running' && activeJobId !== latest.id) {
      startPollingJob(latest.id);
    }
  }
}

function startPollingJob(jobId) {
  activeJobId = jobId;
  if (jobPollTimer) clearInterval(jobPollTimer);
  jobPollTimer = setInterval(async () => {
    try {
      const job = await api(`/api/jobs/${encodeURIComponent(jobId)}`);
      renderJobPanel(job);
      if (job.status !== 'running') {
        clearInterval(jobPollTimer);
        jobPollTimer = null;
        activeJobId = null;
        await loadState();
        if (job.status === 'succeeded') toast('登录入库成功，已同步最新额度');
      }
    } catch {
      clearInterval(jobPollTimer);
      jobPollTimer = null;
    }
  }, 1500);
}

async function loadState() {
  const state = await api('/api/state');
  renderAll(state);
}

// Live countdown tick every second
function tickCountdowns() {
  const nodes = document.querySelectorAll('[data-reset-iso]');
  for (const node of nodes) {
    const iso = node.getAttribute('data-reset-iso');
    if (!iso) continue;
    const ms = Date.parse(iso) - Date.now();
    if (ms > 0) {
      node.textContent = `${formatDuration(ms)}后恢复`;
    } else {
      node.textContent = '已到点，等待同步';
    }
  }
  if (appState) renderHeroSummary(appState);
}

// Edit Modal
async function openEditModal(accId) {
  const acc = appState?.accounts.find((a) => a.id === accId);
  if (!acc) return;
  editingAccountId = accId;
  els.editSheetTitle.textContent = `编辑 · ${acc.name}`;
  els.editNameInput.value = acc.name;
  els.editLoginTypeInput.value = acc.loginType || 'password_totp';
  els.editEmailInput.value = acc.email || '';
  els.editNoteInput.value = acc.note || '';
  els.editPasswordInput.type = 'password';
  els.togglePwdBtn.textContent = '显示';
  els.editPasswordInput.value = '';
  els.editTotpInput.value = '';
  els.editSheet.hidden = false;

  try {
    const cred = await api(`/api/accounts/${encodeURIComponent(accId)}/credentials`);
    els.editPasswordInput.value = cred.password || '';
    els.editTotpInput.value = cred.totpSecret || '';
  } catch {
    // ignore
  }
}

function closeEditModal() {
  editingAccountId = null;
  els.editSheet.hidden = true;
}

// TOTP Modal
async function refreshTotp() {
  if (!totpAccountId) return;
  try {
    const data = await api(`/api/accounts/${encodeURIComponent(totpAccountId)}/totp`);
    currentTotpCode = data.code;
    els.totpCode.textContent = `${data.code.slice(0, 3)} ${data.code.slice(3)}`;
    els.totpCountdown.textContent = `剩余 ${data.remainingSeconds} 秒刷新`;
    els.totpBar.style.width = `${(data.remainingSeconds / data.period) * 100}%`;
  } catch (err) {
    els.totpCode.textContent = '------';
    els.totpCountdown.textContent = err.message;
  }
}

function openTotpModal(accId) {
  const acc = appState?.accounts.find((a) => a.id === accId);
  if (!acc) return;
  totpAccountId = accId;
  els.totpAccountDesc.textContent = `${acc.name}${acc.email ? ` · ${acc.email}` : ''}`;
  els.totpSheet.hidden = false;
  refreshTotp();
  if (totpTimer) clearInterval(totpTimer);
  totpTimer = setInterval(refreshTotp, 1000);
}

function closeTotpModal() {
  totpAccountId = null;
  currentTotpCode = '';
  els.totpSheet.hidden = true;
  if (totpTimer) {
    clearInterval(totpTimer);
    totpTimer = null;
  }
}

// Event Bindings
function bindEvents() {
  els.themeLightBtn.addEventListener('click', async () => {
    const state = await api('/api/settings', { method: 'PATCH', body: JSON.stringify({ theme: 'light' }) });
    renderAll(state);
  });

  els.themeDarkBtn.addEventListener('click', async () => {
    const state = await api('/api/settings', { method: 'PATCH', body: JSON.stringify({ theme: 'dark' }) });
    renderAll(state);
  });

  els.localModelPill.addEventListener('click', async () => {
    try {
      const lm = await api('/api/local-model/status');
      await loadState();
      toast(lm.online ? `本地模型在线：${lm.displayName || lm.modelId}` : '本地模型暂未在线');
    } catch (err) {
      toast(err.message, true);
    }
  });

  els.notifyBtn.addEventListener('click', async () => {
    const next = !appState?.settings?.desktopNotify;
    const state = await api('/api/settings', { method: 'PATCH', body: JSON.stringify({ desktopNotify: next }) });
    renderAll(state);
    toast(next ? '已开启到期桌面提醒' : '已暂停到期桌面提醒');
  });

  els.desktopNotifyToggle.addEventListener('change', async () => {
    const state = await api('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ desktopNotify: els.desktopNotifyToggle.checked }),
    });
    renderAll(state);
  });

  els.autoSwitchToggle.addEventListener('change', async () => {
    const state = await api('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ autoSwitchOnDepleted: els.autoSwitchToggle.checked }),
    });
    renderAll(state);
  });

  els.captureBtn.addEventListener('click', async () => {
    els.captureBtn.disabled = true;
    try {
      const state = await api('/api/sync', { method: 'POST', body: JSON.stringify({ captureOnly: true }) });
      renderAll(state);
      toast('已捕捉当前 ~/.codex-cloud 账号令牌');
    } catch (err) {
      toast(err.message, true);
    } finally {
      els.captureBtn.disabled = false;
    }
  });

  els.refreshAllBtn.addEventListener('click', async () => {
    els.refreshAllBtn.disabled = true;
    els.refreshAllBtn.classList.add('is-spinning');
    els.refreshAllText.textContent = '刷新中…';
    try {
      const state = await api('/api/sync', { method: 'POST', body: JSON.stringify({ captureOnly: false }) });
      renderAll(state);
      toast('已刷新全部已入库账号的真实额度');
    } catch (err) {
      toast(err.message, true);
    } finally {
      els.refreshAllBtn.disabled = false;
      els.refreshAllBtn.classList.remove('is-spinning');
      els.refreshAllText.textContent = '刷新全部额度';
    }
  });

  els.recommendBtn.addEventListener('click', async () => {
    els.recommendBtn.disabled = true;
    els.recommendBtn.textContent = '评估中…';
    try {
      const resp = await api('/api/local-model/recommend', { method: 'POST' });
      renderAll(resp.state);
      toast(resp.recommendation.usedLocalModel ? '已由本地千问 4 生成推荐' : '已由内置规则生成推荐');
    } catch (err) {
      toast(err.message, true);
    } finally {
      els.recommendBtn.disabled = false;
      els.recommendBtn.textContent = '评估推荐';
    }
  });

  els.smartSwitchBtn.addEventListener('click', async () => {
    els.smartSwitchBtn.disabled = true;
    els.smartSwitchText.textContent = '正在选号并切换…';
    try {
      const resp = await api('/api/local-model/smart-switch', {
        method: 'POST',
        body: JSON.stringify({ useLocalAgent: false }),
      });
      if (resp.state) renderAll(resp.state);
      if (resp.action === 'instant_switch') {
        toast('已秒切到推荐的有额度账号并重启云端 Codex');
      } else if (resp.job) {
        renderJobPanel(resp.job);
        startPollingJob(resp.job.id);
        toast('目标账号尚未入库，已为你拉起浏览器登录入库流程');
      }
    } catch (err) {
      toast(err.message, true);
    } finally {
      els.smartSwitchBtn.disabled = false;
      els.smartSwitchText.textContent = '智能换到有额度账号';
    }
  });

  els.addAccountBtn.addEventListener('click', async () => {
    try {
      const state = await api('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({ name: `账号 ${(appState?.accounts?.length || 0) + 1}`, loginType: 'google_oauth' }),
      });
      renderAll(state);
      toast('已新增账号槽位');
    } catch (err) {
      toast(err.message, true);
    }
  });

  els.accountsGrid.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    const id = btn.getAttribute('data-id');

    if (action === 'edit') return openEditModal(id);
    if (action === 'totp') return openTotpModal(id);

    if (action === 'switch') {
      btn.disabled = true;
      btn.textContent = '切换中…';
      try {
        const resp = await api(`/api/accounts/${encodeURIComponent(id)}/switch`, { method: 'POST' });
        renderAll(resp.state);
        toast('切换成功！以后此账号均可 1 秒免重登热切');
      } catch (err) {
        toast(err.message, true);
        btn.disabled = false;
        btn.textContent = '一键切换';
      }
    }

    if (action === 'auto-login') {
      try {
        const resp = await api(`/api/accounts/${encodeURIComponent(id)}/auto-login`, { method: 'POST' });
        renderJobPanel(resp.job);
        startPollingJob(resp.job.id);
        toast('已打开独立隔离 Chrome 自动填表登录（完成后自动入库）');
      } catch (err) {
        toast(err.message, true);
      }
    }

    if (action === 'oauth') {
      try {
        const resp = await api(`/api/accounts/${encodeURIComponent(id)}/oauth-login`, { method: 'POST' });
        renderJobPanel(resp.job);
        startPollingJob(resp.job.id);
        toast('已拉起官方浏览器登录，完成后自动入库');
      } catch (err) {
        toast(err.message, true);
      }
    }

    if (action === 'agent-login') {
      try {
        const resp = await api(`/api/accounts/${encodeURIComponent(id)}/local-agent-login`, { method: 'POST' });
        renderJobPanel(resp.job);
        if (resp.job.status === 'running') startPollingJob(resp.job.id);
        toast(resp.job.status === 'running' ? '已启动本地千问 4 协助登录' : '本地模型暂未在线，已生成可复制指令');
      } catch (err) {
        toast(err.message, true);
      }
    }
  });

  els.stopJobBtn.addEventListener('click', async () => {
    if (!activeJobId) return;
    try {
      const resp = await api(`/api/jobs/${encodeURIComponent(activeJobId)}/stop`, { method: 'POST' });
      renderJobPanel(resp.job);
      toast('已停止当前任务');
    } catch (err) {
      toast(err.message, true);
    }
  });

  els.copyPromptBtn.addEventListener('click', async () => {
    if (!activeJobPrompt) return;
    await navigator.clipboard.writeText(activeJobPrompt);
    toast('已复制换号指令');
  });

  els.testNotifyBtn.addEventListener('click', async () => {
    try {
      const resp = await api('/api/notify/test', { method: 'POST' });
      renderAll(resp.state);
      toast('已发送 macOS 系统测试通知');
    } catch (err) {
      toast(err.message, true);
    }
  });

  // Edit modal events
  els.editCloseBtn.addEventListener('click', closeEditModal);
  els.editCancelBtn.addEventListener('click', closeEditModal);
  els.togglePwdBtn.addEventListener('click', () => {
    const isPwd = els.editPasswordInput.type === 'password';
    els.editPasswordInput.type = isPwd ? 'text' : 'password';
    els.togglePwdBtn.textContent = isPwd ? '隐藏' : '显示';
  });

  els.editForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!editingAccountId) return;
    try {
      await api(`/api/accounts/${encodeURIComponent(editingAccountId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: els.editNameInput.value.trim(),
          email: els.editEmailInput.value.trim(),
          loginType: els.editLoginTypeInput.value,
          note: els.editNoteInput.value.trim(),
        }),
      });
      const updated = await api(`/api/accounts/${encodeURIComponent(editingAccountId)}/credentials`, {
        method: 'PUT',
        body: JSON.stringify({
          password: els.editPasswordInput.value,
          totpSecret: els.editTotpInput.value.trim(),
        }),
      });
      renderAll(updated);
      closeEditModal();
      toast('已保存账号信息与本地凭据');
    } catch (err) {
      toast(err.message, true);
    }
  });

  els.editDeleteBtn.addEventListener('click', async () => {
    if (!editingAccountId) return;
    if (!window.confirm('确定删除这个账号槽位及其本地快照吗？')) return;
    try {
      const state = await api(`/api/accounts/${encodeURIComponent(editingAccountId)}`, { method: 'DELETE' });
      renderAll(state);
      closeEditModal();
      toast('已删除槽位');
    } catch (err) {
      toast(err.message, true);
    }
  });

  // TOTP modal events
  els.totpCloseBtn.addEventListener('click', closeTotpModal);
  els.totpCloseFooterBtn.addEventListener('click', closeTotpModal);
  els.totpCopyBtn.addEventListener('click', async () => {
    if (!currentTotpCode) return;
    await navigator.clipboard.writeText(currentTotpCode);
    toast(`已复制 2FA 验证码 ${currentTotpCode}`);
  });
}

// Init
bindEvents();
loadState().catch((err) => {
  els.heroSub.textContent = `加载失败：${err.message}`;
  toast(err.message, true);
});
setInterval(tickCountdowns, 1000);
setInterval(() => loadState().catch(() => {}), 20000);
