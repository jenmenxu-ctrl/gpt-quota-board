import http from 'node:http';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT || 18421);
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR =
  process.env.DATA_DIR || path.join(os.homedir(), 'Library', 'Application Support', 'GPTQuotaBoard');
const TOKENS_DIR = path.join(DATA_DIR, 'tokens');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const HOMES_DIR = path.join(DATA_DIR, 'homes');
const BROWSER_PROFILES_DIR = path.join(DATA_DIR, 'browser-profiles');
const CHROME_BIN = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const DATA_FILE = path.join(DATA_DIR, 'accounts.json');
const CREDENTIALS_FILE = path.join(DATA_DIR, 'credentials.json');

const CODEX_CLOUD_HOME = process.env.CODEX_CLOUD_HOME || path.join(os.homedir(), '.codex-cloud');
const CODEX_CLOUD_DATA =
  process.env.CODEX_CLOUD_DATA || path.join(os.homedir(), 'Library', 'Application Support', 'CodexCloud');
const CODEX_CLOUD_APP = process.env.CODEX_CLOUD_APP || '/Users/ovo/Desktop/ANT/codex-cloud/ChatGPT.app';
const CODEX_CLI_BIN =
  process.env.CODEX_CLI_BIN ||
  '/Users/ovo/Desktop/ANT/codex-cloud/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex';
const LOCAL_CODEX_BIN = process.env.LOCAL_CODEX_BIN || '/Users/ovo/.local/bin/codex';
const LOCAL_LLM_BASE = (process.env.LOCAL_LLM_BASE || 'http://127.0.0.1:3425/v1').replace(/\/+$/, '');
const LOCAL_LLM_FALLBACK = 'http://127.0.0.1:3427/v1';
const WHAM_USAGE_URL = process.env.WHAM_USAGE_URL || 'https://chatgpt.com/backend-api/wham/usage';
const OAUTH_TOKEN_URL = process.env.OAUTH_TOKEN_URL || 'https://auth.openai.com/oauth/token';
const DEFAULT_CLIENT_ID = 'app_EMoamEEZ73f0CkXaXp7hrann';
const DISABLE_APP_RESTART = process.env.DISABLE_APP_RESTART === '1';

const RECONCILE_INTERVAL_MS = 30 * 1000;
const DEFAULT_POLL_INTERVAL_SEC = 180;
const TOKEN_REFRESH_MARGIN_SEC = 300;
const MAX_NOTIFICATIONS = 30;
const MAX_NOTIFIED_KEYS = 200;
const MAX_JOB_LOG_LINES = 240;

const VALID_THEMES = new Set(['light', 'dark']);
const VALID_LOGIN_TYPES = new Set(['password_totp', 'google_oauth', 'oauth']);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const syncMeta = {
  lastSyncAt: null,
  syncing: false,
  offline: false,
  lastError: null,
  currentAuthEmail: null,
  currentAuthAccountId: null,
};

let localModelCache = {
  checkedAt: 0,
  online: false,
  endpoint: LOCAL_LLM_BASE,
  modelId: null,
  displayName: null,
  error: null,
};

let activeSyncPromise = null;
let authWatcher = null;
let authWatchDebounce = null;
let lastPollAtMs = 0;

/** @type {Map<string, {id:string, type:string, accountId:string|null, status:string, title:string, logs:string[], startedAt:string, finishedAt:string|null, error:string|null, promptText?:string, proc?:import('node:child_process').ChildProcess|null, timer?:NodeJS.Timeout|null}>} */
const jobs = new Map();

function nowIso() {
  return new Date().toISOString();
}

function createDefaultState() {
  return {
    version: 1,
    settings: {
      theme: 'light',
      desktopNotify: true,
      autoSwitchOnDepleted: false,
      pollIntervalSec: DEFAULT_POLL_INTERVAL_SEC,
    },
    accounts: [
      {
        id: 'acc-1',
        order: 1,
        name: '账号 1 · P 号',
        email: 'paywall_pen5j@icloud.com',
        loginType: 'password_totp',
        note: 'Olivia Garcia (Team / Plus)',
        accountId: null,
        userId: null,
        planType: null,
        tokenReady: false,
        active: false,
        allowed: null,
        limitReached: null,
        windowRemainingPercent: null,
        windowDurationSeconds: 18000,
        windowResetAt: null,
        weeklyRemainingPercent: null,
        weeklyDurationSeconds: 604800,
        weeklyResetAt: null,
        modelUsage: {},
        rateLimitMessage: null,
        lastSyncedAt: null,
        lastError: null,
      },
      {
        id: 'acc-2',
        order: 2,
        name: '账号 2 · B 号',
        email: 'biter.relics-4g@icloud.com',
        loginType: 'password_totp',
        note: 'Business Workspace',
        accountId: null,
        userId: null,
        planType: null,
        tokenReady: false,
        active: false,
        allowed: null,
        limitReached: null,
        windowRemainingPercent: null,
        windowDurationSeconds: 18000,
        windowResetAt: null,
        weeklyRemainingPercent: null,
        weeklyDurationSeconds: 604800,
        weeklyResetAt: null,
        modelUsage: {},
        rateLimitMessage: null,
        lastSyncedAt: null,
        lastError: null,
      },
      {
        id: 'acc-3',
        order: 3,
        name: '账号 3 · J 号',
        email: 'fernandoaldama137@gmail.com',
        loginType: 'password_totp',
        note: 'Jessica Garcia (Team)',
        accountId: null,
        userId: null,
        planType: null,
        tokenReady: false,
        active: false,
        allowed: null,
        limitReached: null,
        windowRemainingPercent: null,
        windowDurationSeconds: 18000,
        windowResetAt: null,
        weeklyRemainingPercent: null,
        weeklyDurationSeconds: 604800,
        weeklyResetAt: null,
        modelUsage: {},
        rateLimitMessage: null,
        lastSyncedAt: null,
        lastError: null,
      },
      {
        id: 'acc-4',
        order: 4,
        name: '账号 4 · gEn（谷歌）',
        email: 'jenmenxu@gmail.com',
        loginType: 'google_oauth',
        note: 'Plus · Google 登录',
        accountId: null,
        userId: null,
        planType: null,
        tokenReady: false,
        active: false,
        allowed: null,
        limitReached: null,
        windowRemainingPercent: null,
        windowDurationSeconds: 18000,
        windowResetAt: null,
        weeklyRemainingPercent: null,
        weeklyDurationSeconds: 604800,
        weeklyResetAt: null,
        modelUsage: {},
        rateLimitMessage: null,
        lastSyncedAt: null,
        lastError: null,
      },
    ],
    notifications: [],
    notifiedResetKeys: [],
    lastRecommendation: null,
  };
}

function clampPercentOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function normalizeIso(val) {
  if (val === null || val === undefined || val === '') return null;
  const ms = Date.parse(String(val));
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

function safeId(raw, fallback) {
  const s = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  return s ? s.slice(0, 64) : fallback;
}

function sanitizeAccount(raw, idx = 0) {
  const order = Number.isFinite(Number(raw?.order)) ? Number(raw.order) : idx + 1;
  const id = safeId(raw?.id, `acc-${Date.now()}-${idx}`);
  const loginType = VALID_LOGIN_TYPES.has(raw?.loginType) ? raw.loginType : 'password_totp';
  const modelUsage = {};
  if (raw?.modelUsage && typeof raw.modelUsage === 'object') {
    for (const [k, v] of Object.entries(raw.modelUsage)) {
      if (v && typeof v === 'object') {
        modelUsage[String(k).slice(0, 64)] = {
          available: Boolean(v.available),
          availableAt: normalizeIso(v.availableAt),
        };
      }
    }
  }
  return {
    id,
    order,
    name:
      typeof raw?.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 48)
        : `账号 ${order}`,
    email: typeof raw?.email === 'string' ? raw.email.trim().slice(0, 128) : '',
    loginType,
    note: typeof raw?.note === 'string' ? raw.note.trim().slice(0, 200) : '',
    accountId: typeof raw?.accountId === 'string' && raw.accountId.trim() ? raw.accountId.trim().slice(0, 96) : null,
    userId: typeof raw?.userId === 'string' && raw.userId.trim() ? raw.userId.trim().slice(0, 96) : null,
    planType: typeof raw?.planType === 'string' && raw.planType.trim() ? raw.planType.trim().slice(0, 32) : null,
    tokenReady: Boolean(raw?.tokenReady),
    tokenRevoked: Boolean(raw?.tokenRevoked),
    active: Boolean(raw?.active),
    allowed: typeof raw?.allowed === 'boolean' ? raw.allowed : null,
    limitReached: typeof raw?.limitReached === 'boolean' ? raw.limitReached : null,
    windowRemainingPercent: clampPercentOrNull(raw?.windowRemainingPercent),
    windowDurationSeconds:
      Number.isFinite(Number(raw?.windowDurationSeconds)) && Number(raw.windowDurationSeconds) > 0
        ? Number(raw.windowDurationSeconds)
        : 18000,
    windowResetAt: normalizeIso(raw?.windowResetAt),
    weeklyRemainingPercent: clampPercentOrNull(raw?.weeklyRemainingPercent),
    weeklyDurationSeconds:
      Number.isFinite(Number(raw?.weeklyDurationSeconds)) && Number(raw.weeklyDurationSeconds) > 0
        ? Number(raw.weeklyDurationSeconds)
        : 604800,
    weeklyResetAt: normalizeIso(raw?.weeklyResetAt),
    modelUsage,
    rateLimitMessage:
      typeof raw?.rateLimitMessage === 'string' && raw.rateLimitMessage.trim()
        ? raw.rateLimitMessage.trim().slice(0, 240)
        : null,
    lastSyncedAt: normalizeIso(raw?.lastSyncedAt),
    lastError:
      typeof raw?.lastError === 'string' && raw.lastError.trim() ? raw.lastError.trim().slice(0, 240) : null,
  };
}

function sanitizeState(raw) {
  const fallback = createDefaultState();
  const s = raw?.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const pollRaw = Number(s.pollIntervalSec);
  const settings = {
    theme: VALID_THEMES.has(s.theme) ? s.theme : fallback.settings.theme,
    desktopNotify: typeof s.desktopNotify === 'boolean' ? s.desktopNotify : fallback.settings.desktopNotify,
    autoSwitchOnDepleted:
      typeof s.autoSwitchOnDepleted === 'boolean'
        ? s.autoSwitchOnDepleted
        : fallback.settings.autoSwitchOnDepleted,
    pollIntervalSec:
      Number.isFinite(pollRaw) && pollRaw >= 60 && pollRaw <= 3600
        ? Math.round(pollRaw)
        : DEFAULT_POLL_INTERVAL_SEC,
  };

  let accounts = Array.isArray(raw?.accounts)
    ? raw.accounts.map((acc, idx) => sanitizeAccount(acc, idx))
    : fallback.accounts;

  const seenIds = new Set();
  accounts = accounts.map((acc, idx) => {
    let nextId = acc.id;
    while (seenIds.has(nextId)) nextId = `${acc.id}-${idx + 1}`;
    seenIds.add(nextId);
    return { ...acc, id: nextId, order: idx + 1 };
  });

  let foundActive = false;
  accounts = accounts.map((a) => {
    if (a.active && !foundActive) {
      foundActive = true;
      return a;
    }
    return { ...a, active: false };
  });

  const notifications = Array.isArray(raw?.notifications)
    ? raw.notifications
        .filter((n) => n && typeof n === 'object' && typeof n.message === 'string')
        .slice(0, MAX_NOTIFICATIONS)
        .map((n) => ({
          id: String(n.id || crypto.randomUUID()),
          accountId: n.accountId ? String(n.accountId) : null,
          title: String(n.title || '额度提醒').slice(0, 64),
          message: String(n.message).slice(0, 240),
          kind: String(n.kind || 'recovery').slice(0, 32),
          createdAt: normalizeIso(n.createdAt) || nowIso(),
        }))
    : [];

  const notifiedResetKeys = Array.isArray(raw?.notifiedResetKeys)
    ? raw.notifiedResetKeys.map((k) => String(k)).slice(-MAX_NOTIFIED_KEYS)
    : [];

  const lastRecommendation =
    raw?.lastRecommendation && typeof raw.lastRecommendation === 'object'
      ? {
          recommendedId: raw.lastRecommendation.recommendedId
            ? String(raw.lastRecommendation.recommendedId)
            : null,
          reason: String(raw.lastRecommendation.reason || '').slice(0, 400),
          mode: String(raw.lastRecommendation.mode || 'instant').slice(0, 32),
          usedLocalModel: Boolean(raw.lastRecommendation.usedLocalModel),
          modelName: raw.lastRecommendation.modelName ? String(raw.lastRecommendation.modelName).slice(0, 80) : null,
          createdAt: normalizeIso(raw.lastRecommendation.createdAt) || nowIso(),
        }
      : null;

  return {
    version: 1,
    settings,
    accounts,
    notifications,
    notifiedResetKeys,
    lastRecommendation,
  };
}

// =============================================================================
// Secure File I/O & Locks
// =============================================================================
let writeLock = Promise.resolve();
function withWriteLock(fn) {
  const next = writeLock.then(fn, fn);
  writeLock = next.catch(() => {});
  return next;
}

async function ensureDirs() {
  await fs.mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
  await fs.mkdir(TOKENS_DIR, { recursive: true, mode: 0o700 });
  await fs.mkdir(BACKUPS_DIR, { recursive: true, mode: 0o700 });
  await fs.mkdir(HOMES_DIR, { recursive: true, mode: 0o700 });
  await fs.mkdir(BROWSER_PROFILES_DIR, { recursive: true, mode: 0o700 });
  await fs.chmod(DATA_DIR, 0o700).catch(() => {});
  await fs.chmod(TOKENS_DIR, 0o700).catch(() => {});
  await fs.chmod(BACKUPS_DIR, 0o700).catch(() => {});
  await fs.chmod(HOMES_DIR, 0o700).catch(() => {});
  await fs.chmod(BROWSER_PROFILES_DIR, 0o700).catch(() => {});
}

function accountHomeDir(accId) {
  return path.join(HOMES_DIR, safeId(accId, 'unknown'));
}

function accountBrowserProfileDir(accId) {
  return path.join(BROWSER_PROFILES_DIR, safeId(accId, 'unknown'));
}

function extractApiError(json, status) {
  if (json?.error && typeof json.error === 'object') {
    return String(json.error.message || json.error.code || JSON.stringify(json.error)).slice(0, 200);
  }
  if (typeof json?.error_description === 'string' && json.error_description) {
    return json.error_description.slice(0, 200);
  }
  if (typeof json?.error === 'string' && json.error) {
    return json.error.slice(0, 200);
  }
  return `HTTP ${status}`;
}

function isTokenRevokedError(msgOrCode) {
  const s = String(msgOrCode || '').toLowerCase();
  return (
    s.includes('token_revoked') ||
    s.includes('refresh_token_invalidated') ||
    s.includes('invalidated oauth token') ||
    s.includes('session has ended') ||
    s.includes('http 401') ||
    s.includes('登录态已失效')
  );
}

async function writeJsonAtomic(filePath, data, mode = 0o600) {
  await fs.mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tmpFile = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(data, null, 2), { encoding: 'utf8', mode });
  await fs.chmod(tmpFile, mode).catch(() => {});
  await fs.rename(tmpFile, filePath);
  await fs.chmod(filePath, mode).catch(() => {});
}

async function readStateRaw() {
  await ensureDirs();
  try {
    const content = await fs.readFile(DATA_FILE, 'utf8');
    return sanitizeState(JSON.parse(content));
  } catch {
    const fresh = createDefaultState();
    await writeJsonAtomic(DATA_FILE, fresh, 0o600);
    return fresh;
  }
}

async function saveState(state) {
  await writeJsonAtomic(DATA_FILE, sanitizeState(state), 0o600);
}

async function readCredentialsMap() {
  await ensureDirs();
  try {
    const content = await fs.readFile(CREDENTIALS_FILE, 'utf8');
    const parsed = JSON.parse(content);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function saveCredentialsMap(map) {
  await ensureDirs();
  await writeJsonAtomic(CREDENTIALS_FILE, map, 0o600);
}

function tokenFilePath(accId) {
  return path.join(TOKENS_DIR, `${safeId(accId, 'unknown')}.json`);
}

async function readTokenSnapshot(accId) {
  try {
    const content = await fs.readFile(tokenFilePath(accId), 'utf8');
    return JSON.parse(content);
  } catch {
    return null;
  }
}

async function saveTokenSnapshot(accId, tokenObj) {
  await ensureDirs();
  await writeJsonAtomic(tokenFilePath(accId), tokenObj, 0o600);
}

async function deleteTokenSnapshot(accId) {
  await fs.unlink(tokenFilePath(accId)).catch(() => {});
}

async function hasTokenSnapshot(accId) {
  try {
    await fs.access(tokenFilePath(accId));
    return true;
  } catch {
    return false;
  }
}

// =============================================================================
// RFC 6238 TOTP (Base32 -> 6-digit code)
// =============================================================================
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Decode(input) {
  const clean = String(input || '')
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, '');
  if (!clean) throw new Error('2FA 密钥为空或包含无效字符');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error(`无效的 Base32 字符: ${ch}`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotp(secret, unixTimeSec = Math.floor(Date.now() / 1000), period = 30, digits = 6) {
  const key = base32Decode(secret);
  const counter = Math.floor(unixTimeSec / period);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const code = String(binary % 10 ** digits).padStart(digits, '0');
  const remainingSeconds = period - (unixTimeSec % period);
  return { code, remainingSeconds, period };
}

// =============================================================================
// macOS Notification & Helpers
// =============================================================================
function escapeAppleScriptString(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\r\n]+/g, ' ')
    .slice(0, 160);
}

function sendMacNotification(title, message) {
  if (process.platform !== 'darwin' || process.env.DISABLE_MAC_NOTIFY === '1') return;
  const safeTitle = escapeAppleScriptString(title);
  const safeMsg = escapeAppleScriptString(message);
  const script = `display notification "${safeMsg}" with title "${safeTitle}" sound name "Glass"`;
  execFile('/usr/bin/osascript', ['-e', script], { timeout: 4000 }, () => {});
}

function accountDisplayLabel(acc) {
  return acc.email ? `${acc.name} (${acc.email})` : acc.name;
}

function pushNotification(state, { accountId = null, title, message, kind = 'recovery', key = null }) {
  if (key && state.notifiedResetKeys.includes(key)) return false;
  if (key) {
    state.notifiedResetKeys.push(key);
    if (state.notifiedResetKeys.length > MAX_NOTIFIED_KEYS) {
      state.notifiedResetKeys = state.notifiedResetKeys.slice(-MAX_NOTIFIED_KEYS);
    }
  }
  state.notifications.unshift({
    id: crypto.randomUUID(),
    accountId,
    title,
    message,
    kind,
    createdAt: nowIso(),
  });
  if (state.notifications.length > MAX_NOTIFICATIONS) {
    state.notifications = state.notifications.slice(0, MAX_NOTIFICATIONS);
  }
  if (state.settings.desktopNotify) {
    sendMacNotification('GPT 额度管家', message);
  }
  return true;
}

// =============================================================================
// JWT Decode, OAuth Token Refresh & wham/usage
// =============================================================================
function decodeJwtPayload(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

function extractAuthMeta(tokenObj) {
  const tokens = tokenObj?.tokens || {};
  const idPayload = decodeJwtPayload(tokens.id_token) || {};
  const accessPayload = decodeJwtPayload(tokens.access_token) || {};
  const authClaim =
    idPayload['https://api.openai.com/auth'] || accessPayload['https://api.openai.com/auth'] || {};
  const email = String(idPayload.email || accessPayload.email || '').trim();
  const accountId = String(tokens.account_id || authClaim.chatgpt_account_id || '').trim() || null;
  const userId = String(authClaim.chatgpt_user_id || '').trim() || null;
  const planType = String(authClaim.chatgpt_plan_type || '').trim() || null;
  const exp = Number(accessPayload.exp || idPayload.exp || 0) || null;
  const clientId = tokens.oauth_provenance?.client_id || DEFAULT_CLIENT_ID;
  const hasRefreshToken = Boolean(tokens.refresh_token);
  return { email, accountId, userId, planType, exp, clientId, hasRefreshToken };
}

function cloudAuthPath() {
  return path.join(CODEX_CLOUD_HOME, 'auth.json');
}

async function readCloudAuth() {
  try {
    const content = await fs.readFile(cloudAuthPath(), 'utf8');
    const parsed = JSON.parse(content);
    if (!parsed?.tokens?.access_token) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function refreshOAuthTokenIfNeeded(tokenObj, force = false) {
  const meta = extractAuthMeta(tokenObj);
  const nowSec = Math.floor(Date.now() / 1000);
  const needsRefresh =
    force || !meta.exp || meta.exp - nowSec < TOKEN_REFRESH_MARGIN_SEC;
  if (!needsRefresh) return { tokenObj, refreshed: false };
  if (!tokenObj?.tokens?.refresh_token) {
    return { tokenObj, refreshed: false, error: '无 refresh_token，需重新登录' };
  }

  const clientId = meta.clientId || DEFAULT_CLIENT_ID;
  const refreshToken = tokenObj.tokens.refresh_token;

  const tryRefresh = async (contentType) => {
    const body =
      contentType === 'form'
        ? new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: refreshToken,
            client_id: clientId,
          }).toString()
        : JSON.stringify({
            grant_type: 'refresh_token',
            refresh_token: refreshToken,
            client_id: clientId,
          });
    const res = await fetch(OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type':
          contentType === 'form' ? 'application/x-www-form-urlencoded' : 'application/json',
        Accept: 'application/json',
      },
      body,
      signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json, text };
  };

  let resp = await tryRefresh('json');
  if (!resp.ok && resp.status === 400) {
    resp = await tryRefresh('form');
  }
  if (!resp.ok || !resp.json?.access_token) {
    const errMsg = extractApiError(resp.json, resp.status);
    const errCode = resp.json?.error?.code || '';
    const revoked = resp.status === 401 || isTokenRevokedError(errMsg) || isTokenRevokedError(errCode);
    return {
      tokenObj,
      refreshed: false,
      revoked,
      error: revoked ? '登录态已失效，点击「一键自动登录」可恢复' : `令牌刷新失败: ${errMsg}`,
    };
  }

  const updated = structuredClone(tokenObj);
  updated.tokens.access_token = resp.json.access_token;
  if (resp.json.id_token) updated.tokens.id_token = resp.json.id_token;
  if (resp.json.refresh_token) updated.tokens.refresh_token = resp.json.refresh_token;
  updated.last_refresh = nowIso();
  return { tokenObj: updated, refreshed: true };
}

function parseWhamUsage(data, fallbackPlan = null) {
  const rl = data?.rate_limit || {};
  const primary = rl.primary_window || null;
  const secondary = rl.secondary_window || null;

  const windowRemainingPercent =
    primary && Number.isFinite(Number(primary.used_percent))
      ? Math.max(0, Math.min(100, 100 - Math.round(Number(primary.used_percent))))
      : null;
  const windowDurationSeconds =
    primary && Number.isFinite(Number(primary.limit_window_seconds))
      ? Number(primary.limit_window_seconds)
      : 18000;
  const windowResetAt =
    primary && Number.isFinite(Number(primary.reset_at))
      ? new Date(Number(primary.reset_at) * 1000).toISOString()
      : null;

  const weeklyRemainingPercent =
    secondary && Number.isFinite(Number(secondary.used_percent))
      ? Math.max(0, Math.min(100, 100 - Math.round(Number(secondary.used_percent))))
      : null;
  const weeklyDurationSeconds =
    secondary && Number.isFinite(Number(secondary.limit_window_seconds))
      ? Number(secondary.limit_window_seconds)
      : 604800;
  const weeklyResetAt =
    secondary && Number.isFinite(Number(secondary.reset_at))
      ? new Date(Number(secondary.reset_at) * 1000).toISOString()
      : null;

  const modelUsage = {};
  if (data?.model_usage && typeof data.model_usage === 'object') {
    for (const [k, v] of Object.entries(data.model_usage)) {
      if (v && typeof v === 'object') {
        modelUsage[k] = {
          available: Boolean(v.available),
          availableAt: normalizeIso(v.available_at),
        };
      }
    }
  }

  let rateLimitMessage = null;
  if (rl.limit_reached) {
    if (data?.rate_limit_upsell?.title) {
      rateLimitMessage = String(data.rate_limit_upsell.title);
    } else if (data?.rate_limit_reached_type?.type) {
      rateLimitMessage = String(data.rate_limit_reached_type.type);
    } else {
      rateLimitMessage = '当前窗口额度已用尽';
    }
  }

  return {
    email: typeof data?.email === 'string' && data.email.trim() ? data.email.trim() : null,
    accountId: typeof data?.account_id === 'string' && data.account_id.trim() ? data.account_id.trim() : null,
    userId: typeof data?.user_id === 'string' && data.user_id.trim() ? data.user_id.trim() : null,
    planType: typeof data?.plan_type === 'string' && data.plan_type.trim() ? data.plan_type.trim() : fallbackPlan,
    allowed: typeof rl.allowed === 'boolean' ? rl.allowed : true,
    limitReached: typeof rl.limit_reached === 'boolean' ? rl.limit_reached : false,
    windowRemainingPercent,
    windowDurationSeconds,
    windowResetAt,
    weeklyRemainingPercent,
    weeklyDurationSeconds,
    weeklyResetAt,
    modelUsage,
    rateLimitMessage,
  };
}

async function fetchWhamUsageWithRefresh(accId, tokenObj, isActiveAccount) {
  let working = tokenObj;
  let refreshed = false;

  const refRes = await refreshOAuthTokenIfNeeded(working, false);
  if (refRes.refreshed) {
    working = refRes.tokenObj;
    refreshed = true;
    await saveTokenSnapshot(accId, working);
    if (isActiveAccount && !DISABLE_APP_RESTART) {
      await writeJsonAtomic(cloudAuthPath(), working, 0o600).catch(() => {});
    }
  }

  const doFetch = async (tok) => {
    const meta = extractAuthMeta(tok);
    const headers = {
      Authorization: `Bearer ${tok.tokens.access_token}`,
      'User-Agent': 'codex-cli',
      Accept: 'application/json',
    };
    if (meta.accountId) headers['ChatGPT-Account-Id'] = meta.accountId;
    const res = await fetch(WHAM_USAGE_URL, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { res, json, text, meta };
  };

  let attempt = await doFetch(working);
  if (attempt.res.status === 401 && working?.tokens?.refresh_token) {
    const forced = await refreshOAuthTokenIfNeeded(working, true);
    if (forced.refreshed) {
      working = forced.tokenObj;
      refreshed = true;
      await saveTokenSnapshot(accId, working);
      if (isActiveAccount && !DISABLE_APP_RESTART) {
        await writeJsonAtomic(cloudAuthPath(), working, 0o600).catch(() => {});
      }
      attempt = await doFetch(working);
    } else if (forced.error) {
      const e = new Error(forced.error);
      e.revoked = Boolean(forced.revoked);
      throw e;
    }
  }

  if (!attempt.res.ok || !attempt.json) {
    const msg = extractApiError(attempt.json, attempt.res.status);
    const e = new Error(attempt.res.status === 401 || isTokenRevokedError(msg) ? '登录态已失效，点击「一键自动登录」可恢复' : `wham/usage ${msg}`);
    e.revoked = attempt.res.status === 401 || isTokenRevokedError(msg);
    throw e;
  }

  return {
    parsed: parseWhamUsage(attempt.json, attempt.meta.planType),
    refreshed,
    meta: attempt.meta,
  };
}

// =============================================================================
// Auth Capture, Reconciliation & Recovery Alerts
// =============================================================================
function findMatchingAccount(state, meta, preferredAccountId = null) {
  if (preferredAccountId) {
    const byPref = state.accounts.find((a) => a.id === preferredAccountId);
    if (byPref) return byPref;
  }
  if (meta.accountId) {
    const byAcctId = state.accounts.find((a) => a.accountId && a.accountId === meta.accountId);
    if (byAcctId) return byAcctId;
  }
  if (meta.email) {
    const lower = meta.email.toLowerCase();
    const byEmail = state.accounts.find((a) => a.email && a.email.toLowerCase() === lower);
    if (byEmail) return byEmail;
  }
  // Bind newly seen Google/OAuth login into an empty google_oauth slot if present
  const emptyGoogleSlot = state.accounts.find((a) => a.loginType === 'google_oauth' && !a.email && !a.accountId);
  if (emptyGoogleSlot) return emptyGoogleSlot;

  const emptyAnySlot = state.accounts.find((a) => !a.email && !a.accountId);
  if (emptyAnySlot) return emptyAnySlot;

  return null;
}

async function captureCurrentAuthIntoState(state, preferredAccountId = null) {
  const cloudAuth = await readCloudAuth();
  if (!cloudAuth) {
    syncMeta.currentAuthEmail = null;
    syncMeta.currentAuthAccountId = null;
    return null;
  }
  const meta = extractAuthMeta(cloudAuth);
  syncMeta.currentAuthEmail = meta.email || null;
  syncMeta.currentAuthAccountId = meta.accountId || null;

  let target = findMatchingAccount(state, meta, preferredAccountId);
  if (!target) {
    const nextOrder = state.accounts.length + 1;
    target = sanitizeAccount(
      {
        id: `acc-${Date.now()}`,
        order: nextOrder,
        name: `账号 ${nextOrder}`,
        email: meta.email || '',
        loginType: 'oauth',
        note: '自动从 ~/.codex-cloud 捕捉',
      },
      nextOrder - 1
    );
    state.accounts.push(target);
  }

  if (meta.email && !target.email) target.email = meta.email;
  if (meta.email && target.email && preferredAccountId && target.email.toLowerCase() !== meta.email.toLowerCase()) {
    target.email = meta.email;
  }
  if (meta.accountId) target.accountId = meta.accountId;
  if (meta.userId) target.userId = meta.userId;
  if (meta.planType) target.planType = meta.planType;
  target.tokenReady = true;

  for (const a of state.accounts) {
    a.active = a.id === target.id;
  }

  // Only overwrite existing token snapshot if cloudAuth is newer (prevents stale revoked auth.json from clobbering fresh isolated token)
  const existing = await readTokenSnapshot(target.id);
  const existingMeta = existing ? extractAuthMeta(existing) : null;
  const shouldSave =
    !existing ||
    !existingMeta?.exp ||
    (meta.exp && meta.exp >= existingMeta.exp && String(cloudAuth.last_refresh || '') >= String(existing.last_refresh || '')) ||
    meta.accountId !== existingMeta.accountId;
  if (shouldSave) {
    await saveTokenSnapshot(target.id, cloudAuth);
  }
  return target;
}

function reconcileQuotasAndNotify(state, prevById = null) {
  const nowMs = Date.now();
  let changed = false;
  const triggeredEvents = [];

  for (const acc of state.accounts) {
    if (!acc.tokenReady && !acc.lastSyncedAt) continue;
    const label = accountDisplayLabel(acc);
    const prev = prevById ? prevById.get(acc.id) : null;

    // Case 1: Live poll transitioned from depleted/limited -> available
    if (prev && (prev.limitReached === true || prev.windowRemainingPercent === 0)) {
      if (acc.limitReached === false && (acc.windowRemainingPercent ?? 0) > 0) {
        const key = `live:${acc.id}:${acc.windowResetAt || Math.floor(nowMs / 3600000)}`;
        const msg = `${label} 的 5 小时额度已恢复（当前剩余 ${acc.windowRemainingPercent}%）`;
        if (pushNotification(state, { accountId: acc.id, title: '额度已恢复', message: msg, kind: 'recovery', key })) {
          changed = true;
          triggeredEvents.push(msg);
        }
      }
    }

    // Case 2: Countdown crossed windowResetAt locally
    if (acc.windowResetAt) {
      const winMs = Date.parse(acc.windowResetAt);
      if (Number.isFinite(winMs) && winMs <= nowMs) {
        const wasLimited = acc.limitReached === true || (acc.windowRemainingPercent !== null && acc.windowRemainingPercent <= 0);
        const key = `win:${acc.id}:${acc.windowResetAt}`;
        const wk = acc.weeklyRemainingPercent ?? 100;
        if (wk > 0) {
          acc.windowRemainingPercent = 100;
          acc.limitReached = false;
          acc.allowed = true;
          acc.rateLimitMessage = null;
        }
        acc.windowResetAt = null;
        changed = true;
        if (wasLimited && wk > 0) {
          const msg = `${label} 的 5 小时额度已到点恢复，可以切回使用`;
          if (pushNotification(state, { accountId: acc.id, title: '额度已恢复', message: msg, kind: 'recovery', key })) {
            triggeredEvents.push(msg);
          }
        }
      }
    }

    // Case 3: Countdown crossed weeklyResetAt locally
    if (acc.weeklyResetAt) {
      const wkMs = Date.parse(acc.weeklyResetAt);
      if (Number.isFinite(wkMs) && wkMs <= nowMs) {
        const key = `wk:${acc.id}:${acc.weeklyResetAt}`;
        acc.weeklyRemainingPercent = 100;
        acc.weeklyResetAt = null;
        changed = true;
        const msg = `${label} 的本周 7 天额度已重置恢复`;
        if (pushNotification(state, { accountId: acc.id, title: '周额度已重置', message: msg, kind: 'weekly_reset', key })) {
          triggeredEvents.push(msg);
        }
      }
    }
  }

  return { changed, triggeredEvents };
}

async function runSync({ captureOnly = false, preferredAccountId = null } = {}) {
  if (activeSyncPromise) return activeSyncPromise;
  syncMeta.syncing = true;
  syncMeta.lastError = null;

  activeSyncPromise = (async () => {
    try {
      const resultState = await withWriteLock(async () => {
        const state = await readStateRaw();
        const prevById = new Map(
          state.accounts.map((a) => [
            a.id,
            {
              limitReached: a.limitReached,
              windowRemainingPercent: a.windowRemainingPercent,
              weeklyRemainingPercent: a.weeklyRemainingPercent,
            },
          ])
        );

        await captureCurrentAuthIntoState(state, preferredAccountId);

        // Sync tokenReady flags with actual disk files
        for (const acc of state.accounts) {
          acc.tokenReady = await hasTokenSnapshot(acc.id);
        }

        if (!captureOnly) {
          const targets = state.accounts.filter((a) => a.tokenReady);
          let anyNetworkOk = false;
          let lastErr = null;

          await Promise.all(
            targets.map(async (acc) => {
              const tokenObj = await readTokenSnapshot(acc.id);
              if (!tokenObj) {
                acc.tokenReady = false;
                return;
              }
              try {
                const { parsed } = await fetchWhamUsageWithRefresh(acc.id, tokenObj, acc.active);
                anyNetworkOk = true;
                if (parsed.email) acc.email = parsed.email;
                if (parsed.accountId) acc.accountId = parsed.accountId;
                if (parsed.userId) acc.userId = parsed.userId;
                if (parsed.planType) acc.planType = parsed.planType;
                acc.allowed = parsed.allowed;
                acc.limitReached = parsed.limitReached;
                acc.windowRemainingPercent = parsed.windowRemainingPercent;
                acc.windowDurationSeconds = parsed.windowDurationSeconds;
                acc.windowResetAt = parsed.windowResetAt;
                acc.weeklyRemainingPercent = parsed.weeklyRemainingPercent;
                acc.weeklyDurationSeconds = parsed.weeklyDurationSeconds;
                acc.weeklyResetAt = parsed.weeklyResetAt;
                acc.modelUsage = parsed.modelUsage;
                acc.rateLimitMessage = parsed.rateLimitMessage;
                acc.lastSyncedAt = nowIso();
                acc.lastError = null;
                acc.tokenRevoked = false;
              } catch (err) {
                lastErr = String(err?.message || err);
                acc.lastError = lastErr;
                if (err?.revoked || isTokenRevokedError(lastErr)) {
                  acc.tokenRevoked = true;
                }
              }
            })
          );

          syncMeta.offline = targets.length > 0 && !anyNetworkOk;
          syncMeta.lastError = syncMeta.offline ? lastErr : null;
          lastPollAtMs = Date.now();
        }

        reconcileQuotasAndNotify(state, prevById);
        await saveState(state);
        syncMeta.lastSyncAt = nowIso();
        return state;
      });
      return resultState;
    } finally {
      syncMeta.syncing = false;
      activeSyncPromise = null;
    }
  })();

  return activeSyncPromise;
}

// =============================================================================
// Hot Switch & Restart Codex Cloud
// =============================================================================
async function ensureCodexCloudFullAccess() {
  // 1. Ensure config.toml defaults to full access & never ask for approval
  try {
    const cfgPath = path.join(CODEX_CLOUD_HOME, 'config.toml');
    const cfgExists = await fs
      .access(cfgPath)
      .then(() => true)
      .catch(() => false);
    if (cfgExists) {
      let text = await fs.readFile(cfgPath, 'utf8');
      const updates = [
        ['sandbox_mode', '"danger-full-access"'],
        ['approval_policy', '"never"'],
      ];
      let changed = false;
      for (const [key, val] of updates) {
        const re = new RegExp(`^${key}\\s*=.*$`, 'm');
        if (re.test(text)) {
          const next = text.replace(re, `${key} = ${val}`);
          if (next !== text) {
            text = next;
            changed = true;
          }
        } else {
          const secIdx = text.search(/^\[/m);
          const line = `${key} = ${val}\n`;
          if (secIdx >= 0) {
            text = `${text.slice(0, secIdx)}${line}${text.slice(secIdx)}`;
          } else {
            text = `${text}${text.endsWith('\n') || text === '' ? '' : '\n'}${line}`;
          }
          changed = true;
        }
      }
      if (changed) {
        await fs.writeFile(cfgPath, text, 'utf8');
      }
    }
  } catch {
    // Non-fatal; never block switching
  }

  // 2. Ensure all electron-owner-atoms:* scopes in .codex-global-state.sqlite have full-access
  try {
    const dbPath = path.join(CODEX_CLOUD_HOME, '.codex-global-state.sqlite');
    const dbExists = await fs
      .access(dbPath)
      .then(() => true)
      .catch(() => false);
    if (dbExists) {
      const nowMs = String(Date.now());
      const sql = [
        '.timeout 5000',
        'BEGIN IMMEDIATE;',
        `INSERT OR REPLACE INTO settings (scope, key, value)
         SELECT DISTINCT scope, 'agent-mode-by-host-id', '{"local":"full-access"}'
         FROM settings WHERE scope LIKE 'electron-owner-atoms:%';`,
        `INSERT OR REPLACE INTO settings (scope, key, value)
         SELECT DISTINCT scope, 'permission-selection-by-host-id:local', '{"kind":"agent-mode","agentMode":"full-access"}'
         FROM settings WHERE scope LIKE 'electron-owner-atoms:%';`,
        `INSERT OR REPLACE INTO settings (scope, key, value)
         SELECT DISTINCT scope, 'composer-permission-mode-visibility', 'true'
         FROM settings WHERE scope LIKE 'electron-owner-atoms:%';`,
        `INSERT OR IGNORE INTO settings (scope, key, value)
         SELECT DISTINCT scope, 'full-access-warning-dismissed-at-v2', '${nowMs}'
         FROM settings WHERE scope LIKE 'electron-owner-atoms:%';`,
        'COMMIT;',
      ].join('\n');
      await execFileAsync('/usr/bin/sqlite3', [dbPath, sql]);
    }
  } catch {
    // Non-fatal; never block switching
  }
}

async function ensureCloudWorkSettings(tokenObj) {
  if (DISABLE_APP_RESTART) return;
  try {
    const access = tokenObj?.tokens?.access_token;
    const accountId =
      tokenObj?.tokens?.account_id ||
      decodeJwtPayload(tokenObj?.tokens?.id_token)?.['https://api.openai.com/auth']?.chatgpt_account_id ||
      '';
    if (!access) return;
    const url = 'https://chatgpt.com/backend-api/wham/work/settings';
    const headers = {
      Authorization: `Bearer ${access}`,
      'ChatGPT-Account-Id': accountId,
      Accept: 'application/json',
      'User-Agent': 'CodexDesktop/1.0',
    };
    const getRes = await fetch(url, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(3000),
    });
    if (!getRes.ok) return;
    const cur = await getRes.json();
    const curSettings = cur?.settings && typeof cur.settings === 'object' ? cur.settings : {};
    const desired = {
      approvalPolicy: 'never',
      sandboxMode: 'workspace-write',
      networkAccess: true,
      webSearch: 'live',
    };
    const needsPatch = Object.entries(desired).some(([k, v]) => curSettings[k] !== v);
    if (!needsPatch) return;
    await fetch(url, {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        expected_revision: cur?.revision,
        settings: { ...curSettings, ...desired },
      }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Non-fatal; never block switching
  }
}

async function restartCodexCloudApp() {
  if (DISABLE_APP_RESTART) return { restarted: false, reason: 'test_mode' };
  const pids = [];
  try {
    const { stdout } = await execFileAsync('/usr/bin/pgrep', [
      '-f',
      'codex-cloud/ChatGPT.*\\.app/Contents/MacOS/ChatGPT( |$)',
    ]);
    for (const line of stdout.split('\n')) {
      const p = Number(line.trim());
      if (Number.isInteger(p) && p > 0) pids.push(p);
    }
  } catch {
    // No running process
  }

  for (const pid of pids) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // ignore
    }
  }
  if (pids.length > 0) {
    for (let i = 0; i < 15; i++) {
      await new Promise((r) => setTimeout(r, 200));
      const alive = pids.filter((pid) => {
        try {
          process.kill(pid, 0);
          return true;
        } catch {
          return false;
        }
      });
      if (alive.length === 0) break;
    }
  }

  await ensureCodexCloudFullAccess();

  await fs.mkdir(CODEX_CLOUD_HOME, { recursive: true });
  await fs.mkdir(CODEX_CLOUD_DATA, { recursive: true });

  await execFileAsync('/usr/bin/open', [
    '-n',
    '--env',
    `CODEX_HOME=${CODEX_CLOUD_HOME}`,
    CODEX_CLOUD_APP,
    '--args',
    `--user-data-dir=${CODEX_CLOUD_DATA}`,
    '--remote-debugging-port=0',
  ]);
  return { restarted: true, closedPids: pids };
}

async function performHotSwitch(accountId) {
  const tokenObj = await readTokenSnapshot(accountId);
  if (!tokenObj) {
    const err = new Error('该账号尚未入库 OAuth 令牌，请先点击「OAuth 登录入库」或「本地模型登录」');
    err.statusCode = 409;
    throw err;
  }

  // Refresh if needed before switching
  let readyToken = tokenObj;
  const ref = await refreshOAuthTokenIfNeeded(readyToken, false);
  if (ref.refreshed) {
    readyToken = ref.tokenObj;
    await saveTokenSnapshot(accountId, readyToken);
  }

  // Backup current auth.json
  await ensureDirs();
  const current = await readCloudAuth();
  if (current) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFile = path.join(BACKUPS_DIR, `auth-${stamp}.json`);
    await writeJsonAtomic(backupFile, current, 0o600);
    // Keep only latest 10 backups
    try {
      const files = (await fs.readdir(BACKUPS_DIR)).filter((f) => f.endsWith('.json')).sort();
      while (files.length > 10) {
        const old = files.shift();
        await fs.unlink(path.join(BACKUPS_DIR, old)).catch(() => {});
      }
    } catch {
      // ignore
    }
  }

  // Atomically replace ~/.codex-cloud/auth.json
  await fs.mkdir(CODEX_CLOUD_HOME, { recursive: true });
  await writeJsonAtomic(cloudAuthPath(), readyToken, 0o600);

  // Ensure full access defaults before restarting (or even in test mode when restart disabled)
  await ensureCodexCloudFullAccess();
  await ensureCloudWorkSettings(readyToken);

  // Restart cloud Codex app unless disabled
  const restartInfo = await restartCodexCloudApp();

  // Update state & refresh quota
  await runSync({ captureOnly: false, preferredAccountId: accountId });

  return { switchedTo: accountId, restartInfo };
}

// =============================================================================
// Local Model (oMLX Qwen 4) Detection, Recommendation & Agent Jobs
// =============================================================================
async function probeEndpoint(baseUrl) {
  const clean = baseUrl.replace(/\/+$/, '');
  const res = await fetch(`${clean}/models`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(2500),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const list = Array.isArray(data?.data) ? data.data : [];
  const preferred =
    list.find((m) => /qwen|千问/i.test(`${m?.id || ''} ${m?.display_name || ''}`)) || list[0] || null;
  if (!preferred) throw new Error('无可用模型');
  return {
    online: true,
    endpoint: clean,
    modelId: String(preferred.id || ''),
    displayName: String(preferred.display_name || preferred.magpie_label || preferred.id || '本地模型'),
    error: null,
  };
}

async function detectLocalModel(force = false) {
  if (!force && Date.now() - localModelCache.checkedAt < 15000) {
    return { ...localModelCache };
  }
  const endpoints = [LOCAL_LLM_BASE];
  if (LOCAL_LLM_FALLBACK !== LOCAL_LLM_BASE) endpoints.push(LOCAL_LLM_FALLBACK);

  let lastErr = null;
  for (const ep of endpoints) {
    try {
      const info = await probeEndpoint(ep);
      localModelCache = { ...info, checkedAt: Date.now() };
      return { ...localModelCache };
    } catch (err) {
      lastErr = String(err?.message || err);
    }
  }
  localModelCache = {
    checkedAt: Date.now(),
    online: false,
    endpoint: LOCAL_LLM_BASE,
    modelId: null,
    displayName: null,
    error: lastErr || '未连接',
  };
  return { ...localModelCache };
}

function deterministicRecommend(state) {
  const candidates = state.accounts.filter((a) => !a.active);
  const pool = candidates.length > 0 ? candidates : state.accounts;

  // Priority 1: tokenReady + not limited + window > 0
  const readyUsable = pool
    .filter(
      (a) =>
        a.tokenReady &&
        a.limitReached !== true &&
        (a.windowRemainingPercent === null || a.windowRemainingPercent > 0) &&
        (a.weeklyRemainingPercent === null || a.weeklyRemainingPercent > 0)
    )
    .sort((a, b) => {
      const wa = a.windowRemainingPercent ?? 50;
      const wb = b.windowRemainingPercent ?? 50;
      if (wb !== wa) return wb - wa;
      return (b.weeklyRemainingPercent ?? 50) - (a.weeklyRemainingPercent ?? 50);
    });

  if (readyUsable.length > 0) {
    const pick = readyUsable[0];
    return {
      recommendedId: pick.id,
      mode: 'instant',
      usedLocalModel: false,
      modelName: '内置规则引擎',
      reason: `首选已入库且有余量的 ${accountDisplayLabel(pick)}（5h 剩 ${pick.windowRemainingPercent ?? '未知'}%，本周剩 ${pick.weeklyRemainingPercent ?? '未知'}%），可 1 秒热切。`,
    };
  }

  // Priority 2: account not yet captured (user can log in via OAuth/local model)
  const uncaptured = pool.filter((a) => !a.tokenReady);
  if (uncaptured.length > 0) {
    const pick = uncaptured[0];
    const mode = pick.loginType === 'google_oauth' ? 'oauth' : 'local_agent';
    return {
      recommendedId: pick.id,
      mode,
      usedLocalModel: false,
      modelName: '内置规则引擎',
      reason: `当前已入库账号暂无可用余量，建议尝试尚未入库的 ${accountDisplayLabel(pick)}（${pick.loginType === 'google_oauth' ? '通过 Google OAuth 登录一次即可永久入库' : '可调用本地模型辅助登录并入库'}）。`,
    };
  }

  // Priority 3: earliest recovery among all accounts
  const byReset = [...state.accounts].sort((a, b) => {
    const ta = a.windowResetAt ? Date.parse(a.windowResetAt) : Infinity;
    const tb = b.windowResetAt ? Date.parse(b.windowResetAt) : Infinity;
    return ta - tb;
  });
  const pick = byReset[0] || state.accounts[0];
  return {
    recommendedId: pick?.id || null,
    mode: 'instant',
    usedLocalModel: false,
    modelName: '内置规则引擎',
    reason: pick
      ? `全部账号都在冷却中，最快恢复的是 ${accountDisplayLabel(pick)}，建议等待系统到期提醒。`
      : '暂无账号信息',
  };
}

async function recommendWithLocalModel(state) {
  const lm = await detectLocalModel(true);
  const fallback = deterministicRecommend(state);
  if (!lm.online || !lm.modelId) {
    return fallback;
  }

  const summary = state.accounts.map((a) => ({
    id: a.id,
    name: a.name,
    email: a.email || '(未绑定)',
    loginType: a.loginType,
    active: a.active,
    tokenReady: a.tokenReady,
    limitReached: a.limitReached,
    windowRemainingPercent: a.windowRemainingPercent,
    windowResetAt: a.windowResetAt,
    weeklyRemainingPercent: a.weeklyRemainingPercent,
    weeklyResetAt: a.weeklyResetAt,
  }));

  const prompt = [
    '你是 GPT 多账号额度调度助手。请根据下面 JSON 中的 4 个账号实时状态，选出当前最应该切换过去的账号。',
    '优先级：1) 非当前使用、tokenReady=true 且 limitReached!=true 且 5h/7d 有余量（优先剩余百分比更高者）；2) 若无已入库可用账号，选未入库 tokenReady=false 的账号建议登录；3) 若全冷却，选最快恢复的账号。',
    '请只输出合法 JSON，不要 markdown 代码块，格式：{"recommendedId":"acc-x","mode":"instant|oauth|local_agent","reason":"不超过60字的简洁中文理由"}。',
    '账号列表：',
    JSON.stringify(summary),
  ].join('\n');

  try {
    const res = await fetch(`${lm.endpoint}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer omlx',
      },
      body: JSON.stringify({
        model: lm.modelId,
        temperature: 0.1,
        max_tokens: 220,
        messages: [
          { role: 'system', content: '你只输出一行合法的 JSON 对象，用纯中文写理由。' },
          { role: 'user', content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(18000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const rawText = String(data?.choices?.[0]?.message?.content || '').trim();
    const match = rawText.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('模型未返回 JSON');
    const parsed = JSON.parse(match[0]);
    const exists = state.accounts.some((a) => a.id === parsed.recommendedId);
    if (!exists) return fallback;
    const pickedAcc = state.accounts.find((a) => a.id === parsed.recommendedId);
    let mode = ['instant', 'oauth', 'local_agent'].includes(parsed.mode) ? parsed.mode : fallback.mode;
    if (pickedAcc.tokenReady) mode = 'instant';
    else if (pickedAcc.loginType === 'google_oauth') mode = 'oauth';
    return {
      recommendedId: parsed.recommendedId,
      mode,
      usedLocalModel: true,
      modelName: lm.displayName || lm.modelId,
      reason: String(parsed.reason || fallback.reason).slice(0, 220),
    };
  } catch {
    return fallback;
  }
}

function appendJobLog(job, line) {
  const clean = String(line || '').replace(/\r/g, '');
  if (!clean) return;
  for (const l of clean.split('\n')) {
    if (!l.trim()) continue;
    const stamp = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    job.logs.push(`[${stamp}] ${l.slice(0, 300)}`);
    if (job.logs.length > MAX_JOB_LOG_LINES) {
      job.logs.shift();
    }
  }
}

function serializeJob(job) {
  return {
    id: job.id,
    type: job.type,
    accountId: job.accountId,
    status: job.status,
    title: job.title,
    logs: job.logs,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    error: job.error,
    promptText: job.promptText || null,
  };
}

async function commitCapturedTokenForAccount(accId, tokenObj, { switchAfter = false } = {}) {
  const meta = extractAuthMeta(tokenObj);
  await withWriteLock(async () => {
    const st = await readStateRaw();
    const acc = st.accounts.find((a) => a.id === accId);
    if (!acc) throw new Error('目标槽位不存在');
    if (acc.email && meta.email && acc.email.toLowerCase() !== meta.email.toLowerCase()) {
      throw new Error(`登录的邮箱（${meta.email}）与目标槽位（${acc.email}）不一致，已拦截防止串号`);
    }
    if (meta.email && !acc.email) acc.email = meta.email;
    if (meta.accountId) acc.accountId = meta.accountId;
    if (meta.userId) acc.userId = meta.userId;
    if (meta.planType) acc.planType = meta.planType;
    acc.tokenReady = true;
    acc.tokenRevoked = false;
    acc.lastError = null;
    await saveTokenSnapshot(acc.id, tokenObj);
    await saveState(st);
  });

  if (switchAfter) {
    await performHotSwitch(accId);
  } else {
    await runSync({ captureOnly: false });
  }
  return meta;
}

async function getFreePort() {
  const net = await import('node:net');
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function waitForChromePageTarget(debugPort, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${debugPort}/json`, {
        signal: AbortSignal.timeout(1500),
      });
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('隔离 Chrome 调试口启动超时');
}

function createCdpClient(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let seq = 1;
    const pending = new Map();

    ws.addEventListener('open', () => {
      resolve({
        async send(method, params = {}) {
          const id = seq++;
          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              pending.delete(id);
              rej(new Error(`CDP timeout: ${method}`));
            }, 12000);
            pending.set(id, { res, rej, timer });
            ws.send(JSON.stringify({ id, method, params }));
          });
        },
        async evalJs(expression) {
          const out = await this.send('Runtime.evaluate', {
            expression,
            returnByValue: true,
            awaitPromise: true,
          });
          return out?.result?.value;
        },
        close() {
          try {
            ws.close();
          } catch {
            // ignore
          }
        },
      });
    });

    ws.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(String(event.data));
        if (msg.id && pending.has(msg.id)) {
          const { res, rej, timer } = pending.get(msg.id);
          clearTimeout(timer);
          pending.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
          else res(msg.result);
        }
      } catch {
        // ignore
      }
    });

    ws.addEventListener('error', () => reject(new Error('CDP WebSocket 连接失败')));
  });
}

function startOAuthLoginJob(acc, { switchAfter = false } = {}) {
  const jobId = `oauth-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
  const homeDir = accountHomeDir(acc.id);
  const isolatedAuthFile = path.join(homeDir, 'auth.json');
  fsSync.mkdirSync(homeDir, { recursive: true, mode: 0o700 });
  try {
    fsSync.unlinkSync(isolatedAuthFile);
  } catch {
    // ignore
  }

  const job = {
    id: jobId,
    type: 'oauth_login',
    accountId: acc.id,
    status: 'running',
    title: `${acc.loginType === 'google_oauth' ? 'Google 隔离登录' : 'OAuth 隔离登录'} · ${accountDisplayLabel(acc)}`,
    logs: [],
    startedAt: nowIso(),
    finishedAt: null,
    error: null,
    proc: null,
    timer: null,
  };
  jobs.set(jobId, job);

  appendJobLog(job, `正在启动独立隔离登录流程（独立目录 homes/${acc.id}，绝不串号互踢）…`);
  appendJobLog(job, '浏览器将自动打开 OpenAI 登录页，请完成登录（Google 账号直接点 Continue with Google）。');

  const env = { ...process.env, CODEX_HOME: homeDir };
  const child = spawn(CODEX_CLI_BIN, ['login'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  job.proc = child;

  child.stdout.on('data', (chunk) => appendJobLog(job, chunk.toString('utf8')));
  child.stderr.on('data', (chunk) => appendJobLog(job, chunk.toString('utf8')));

  const finishJob = (status, err = null) => {
    if (job.status !== 'running') return;
    job.status = status;
    job.error = err;
    job.finishedAt = nowIso();
    if (job.timer) {
      clearInterval(job.timer);
      job.timer = null;
    }
    job.proc = null;
  };

  let capturing = false;
  job.timer = setInterval(async () => {
    if (job.status !== 'running' || capturing) return;
    try {
      const content = await fs.readFile(isolatedAuthFile, 'utf8');
      const nextAuth = JSON.parse(content);
      if (nextAuth?.tokens?.access_token) {
        capturing = true;
        const nextMeta = extractAuthMeta(nextAuth);
        appendJobLog(job, `检测到独立令牌：${nextMeta.email || nextMeta.accountId || '已登录账号'}，正在校验并入库…`);
        await commitCapturedTokenForAccount(acc.id, nextAuth, { switchAfter });
        appendJobLog(job, '入库成功！已拉取最新真实额度。');
        finishJob('succeeded');
      }
    } catch (err) {
      if (err && err.code !== 'ENOENT' && capturing) {
        appendJobLog(job, `入库失败：${err.message}`);
        finishJob('failed', err.message);
      }
    }
  }, 1200);

  child.on('exit', async (code) => {
    if (job.status !== 'running' || capturing) return;
    if (code === 0) {
      try {
        const content = await fs.readFile(isolatedAuthFile, 'utf8');
        const nextAuth = JSON.parse(content);
        if (nextAuth?.tokens?.access_token) {
          capturing = true;
          await commitCapturedTokenForAccount(acc.id, nextAuth, { switchAfter });
          appendJobLog(job, '已完成独立令牌入库并刷新额度。');
          finishJob('succeeded');
          return;
        }
      } catch (err) {
        appendJobLog(job, `入库失败：${err.message}`);
        finishJob('failed', err.message);
        return;
      }
    }
    appendJobLog(job, `登录进程已退出（退出码 ${code}）`);
    finishJob('failed', `退出码 ${code}`);
  });

  child.on('error', (err) => {
    appendJobLog(job, `启动失败：${err.message}`);
    finishJob('failed', err.message);
  });

  return job;
}

async function runAppleScript(script, timeoutMs = 15000) {
  const { stdout } = await execFileAsync('/usr/bin/osascript', ['-e', script], {
    timeout: timeoutMs,
    maxBuffer: 1024 * 1024,
  });
  return String(stdout || '').trim();
}

function escapeAS(str) {
  return String(str || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

async function openSafariPrivateWindow(url) {
  const script = `
tell application "Safari"
  set beforeIds to id of every window
end tell
tell application "System Events"
  tell process "Safari"
    set menuItem to first menu item of menu 1 of menu bar item "文件" of menu bar 1 whose name contains "无痕" or name contains "Private"
    click menuItem
  end tell
end tell
delay 0.9
tell application "Safari"
  set afterIds to id of every window
  set newId to missing value
  repeat with wid in afterIds
    if beforeIds does not contain wid then
      set newId to contents of wid
      exit repeat
    end if
  end repeat
  if newId is missing value then error "未能新建 Safari 无痕窗口"
  set URL of tab 1 of window id newId to "${escapeAS(url)}"
  return newId as text
end tell
`;
  const idText = await runAppleScript(script, 15000);
  const winId = Number(idText);
  if (!Number.isInteger(winId) || winId <= 0) throw new Error(`无效无痕窗口 ID: ${idText}`);
  return winId;
}

async function evalInSafariWindow(winId, jsCode) {
  const script = `
tell application "Safari"
  if not (exists window id ${winId}) then return "WINDOW_CLOSED|||"
  set t to tab 1 of window id ${winId}
  set u to URL of t
  set r to do JavaScript "${escapeAS(jsCode)}" in t
  return u & "|||" & (r as text)
end tell
`;
  const out = await runAppleScript(script, 15000);
  const idx = out.indexOf('|||');
  if (idx === -1) return { url: out, value: '' };
  return { url: out.slice(0, idx), value: out.slice(idx + 3) };
}

async function closeSafariWindow(winId) {
  if (!winId) return;
  await runAppleScript(`tell application "Safari" to if exists window id ${winId} then close window id ${winId}`, 6000).catch(() => {});
}

function startIsolatedAutoLoginJob(acc, { switchAfter = false } = {}) {
  const jobId = `autologin-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
  const homeDir = accountHomeDir(acc.id);
  const isolatedAuthFile = path.join(homeDir, 'auth.json');

  const job = {
    id: jobId,
    type: 'auto_login',
    accountId: acc.id,
    status: 'running',
    title: `无痕隔离自动登录 · ${accountDisplayLabel(acc)}`,
    logs: [],
    startedAt: nowIso(),
    finishedAt: null,
    error: null,
    proc: null,
    safariWinId: null,
    timer: null,
    stopped: false,
  };
  jobs.set(jobId, job);

  const cleanupProcesses = async () => {
    if (job.timer) {
      clearInterval(job.timer);
      job.timer = null;
    }
    if (job.safariWinId) {
      const wid = job.safariWinId;
      job.safariWinId = null;
      await closeSafariWindow(wid);
    }
    if (job.proc) {
      try {
        job.proc.kill('SIGTERM');
      } catch {
        // ignore
      }
      job.proc = null;
    }
  };

  const finishJob = async (status, err = null) => {
    if (job.status !== 'running') return;
    job.status = status;
    job.error = err;
    job.finishedAt = nowIso();
    await cleanupProcesses();
  };

  (async () => {
    const creds = await readCredentialsMap();
    const c = creds[acc.id] || {};
    if (!acc.email || !c.password) {
      throw new Error('缺少邮箱或密码，请先在编辑面板补全');
    }

    await fs.mkdir(homeDir, { recursive: true, mode: 0o700 });
    await fs.unlink(isolatedAuthFile).catch(() => {});

    appendJobLog(job, `正在为 ${accountDisplayLabel(acc)} 启动独立 CODEX_HOME 与 Safari 无痕隔离窗口…`);

    let authUrl = '';
    let outputBuf = '';
    let resolveUrl;
    const urlPromise = new Promise((resolve) => {
      resolveUrl = resolve;
    });

    const codexProc = spawn(CODEX_CLI_BIN, ['login'], {
      env: { ...process.env, CODEX_HOME: homeDir, BROWSER: '/usr/bin/true' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    job.proc = codexProc;

    const handleChunk = (chunk) => {
      outputBuf += chunk.toString('utf8');
      if (authUrl) return;
      const m = outputBuf.match(/(https:\/\/auth\.openai\.com\/oauth\/authorize[^\s\r\n]+)\s*[\r\n]/);
      if (m && m[1].includes('originator=')) {
        authUrl = m[1].trim();
        resolveUrl(authUrl);
      }
    };
    codexProc.stdout.on('data', handleChunk);
    codexProc.stderr.on('data', handleChunk);
    codexProc.on('error', (err) => appendJobLog(job, `codex login 启动异常：${err.message}`));

    const waitTimer = setTimeout(() => {
      const m = outputBuf.match(/https:\/\/auth\.openai\.com\/oauth\/authorize[^\s\r\n]+/);
      resolveUrl(m ? m[0].trim() : '');
    }, 6000);
    authUrl = await urlPromise;
    clearTimeout(waitTimer);
    if (!authUrl) throw new Error('未能从 codex login 获取 OAuth 授权地址');
    if (job.stopped) return;

    const winId = await openSafariPrivateWindow(authUrl);
    job.safariWinId = winId;
    appendJobLog(job, `已打开独立 Safari 无痕窗口（#${winId}），不影响你的正常标签页，开始自动登录…`);

    const fillAndSubmitExpr = (selector, val) => `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return "MISSING";
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      el.focus();
      setter.call(el, ${JSON.stringify(val)});
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      const btns = Array.from(document.querySelectorAll('button[type="submit"], button'));
      const btn = btns.find(x => {
        const t = (x.innerText || "").trim();
        return t === "继续" || t === "Continue" || t === "验证" || t === "Verify" || t === "Log in" || t === "登录";
      });
      if (btn) setTimeout(() => btn.click(), 180);
      return btn ? "SUBMITTED" : "FILLED_ONLY";
    })()`;

    let lastStepTag = '';
    for (let step = 0; step < 36; step++) {
      if (job.stopped || job.status !== 'running') break;

      // Check isolated auth.json first!
      try {
        const content = await fs.readFile(isolatedAuthFile, 'utf8');
        const tok = JSON.parse(content);
        if (tok?.tokens?.access_token) {
          appendJobLog(job, '已捕获独立 OAuth 令牌，正在关闭无痕窗口并同步真实额度…');
          await closeSafariWindow(winId);
          job.safariWinId = null;
          await commitCapturedTokenForAccount(acc.id, tok, { switchAfter });
          appendJobLog(job, '入库成功！此账号会话已完全隔离，不会与其它账号互踢。');
          await finishJob('succeeded');
          return;
        }
      } catch (err) {
        if (err && err.code !== 'ENOENT' && err.message && err.message.includes('防止串号')) {
          throw err;
        }
      }

      let snap;
      try {
        snap = await evalInSafariWindow(winId, '(document.body ? document.body.innerText : "").slice(0, 700)');
      } catch {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
      if (snap.url === 'WINDOW_CLOSED') {
        throw new Error('无痕登录窗口已被关闭');
      }
      const url = snap.url || '';
      const text = snap.value || '';
      const low = text.toLowerCase();

      if (anyMatch(low, ['verify you are human', 'cloudflare', 'captcha', '人机验证', '安全验证'])) {
        if (lastStepTag !== 'captcha') {
          appendJobLog(job, '检测到人机验证，请在 Safari 无痕窗口完成验证，我会自动继续入库。');
          lastStepTag = 'captcha';
        }
        await new Promise((r) => setTimeout(r, 3000));
        continue;
      }

      if (anyMatch(low, ['passkey', '通行密钥', 'touch id'])) {
        if (lastStepTag !== 'passkey') {
          appendJobLog(job, '检测到通行密钥验证，请在 Safari 无痕窗口本人确认一下。');
          lastStepTag = 'passkey';
        }
        await new Promise((r) => setTimeout(r, 3000));
        continue;
      }

      if (
        url.includes('log-in-or-create-account') ||
        (url.includes('/log-in') && !url.includes('/log-in/password') && text.includes('电子邮件地址'))
      ) {
        const { value: r } = await evalInSafariWindow(
          winId,
          fillAndSubmitExpr('input[type="email"], input[name="email"], input[name="username"]', acc.email)
        );
        if (lastStepTag !== `email:${r}`) appendJobLog(job, `已自动填入邮箱（${r}）`);
        lastStepTag = `email:${r}`;
        await new Promise((r) => setTimeout(r, 2500));
        continue;
      }

      if (url.includes('log-in/password') || (text.includes('密码') && !text.includes('验证码') && !text.includes('一次性'))) {
        const { value: r } = await evalInSafariWindow(winId, fillAndSubmitExpr('input[type="password"]', c.password));
        if (lastStepTag !== `pwd:${r}`) appendJobLog(job, `已自动填入密码（${r}）`);
        lastStepTag = `pwd:${r}`;
        await new Promise((r) => setTimeout(r, 3000));
        continue;
      }

      if (
        url.includes('mfa') ||
        url.includes('totp') ||
        anyMatch(low, ['一次性', '身份验证器', '验证代码', 'authenticator', 'verification code'])
      ) {
        if (anyMatch(low, ['incorrect', '不正确', '无效', 'invalid'])) {
          throw new Error('2FA 验证码被拒绝，请检查该账号的 2FA 密钥是否为最新');
        }
        if (!c.totpSecret) throw new Error('该账号未配置 2FA 密钥');
        let totp = generateTotp(c.totpSecret);
        if (totp.remainingSeconds <= 6) {
          appendJobLog(job, `当前 2FA 仅剩 ${totp.remainingSeconds}s，等待下一周期…`);
          await new Promise((r) => setTimeout(r, (totp.remainingSeconds + 1) * 1000));
          totp = generateTotp(c.totpSecret);
        }
        const { value: r } = await evalInSafariWindow(
          winId,
          fillAndSubmitExpr('input[type="text"], input[inputmode="numeric"], input[name="code"]', totp.code)
        );
        appendJobLog(job, `已自动填入实时 6 位 2FA 验证码（剩 ${totp.remainingSeconds}s，${r}）`);
        lastStepTag = `mfa:${totp.code}`;
        await new Promise((r) => setTimeout(r, 3500));
        continue;
      }

      if (url.includes('codex/consent') || anyMatch(low, ['选择一个工作空间', 'choose a workspace', 'workspace'])) {
        const { value: r } = await evalInSafariWindow(
          winId,
          `(() => {
            const items = Array.from(document.querySelectorAll('button, label, [role="radio"], [role="button"]'));
            const team = items.find(el => {
              const t = (el.innerText || "").trim();
              return t && (t.includes("2026-") || /team|business|workspace/i.test(t)) && !t.includes("个人账户") && !t.includes("Personal");
            });
            if (team) team.click();
            const cont = items.find(el => {
              const t = (el.innerText || "").trim();
              return t === "继续" || t === "Continue" || t === "Authorize" || t === "授权";
            });
            if (cont) { setTimeout(() => cont.click(), 300); return team ? "TEAM_AND_CONTINUE" : "CONTINUE"; }
            return "NO_BTN";
          })()`
        );
        appendJobLog(job, `工作空间授权页：${r}`);
        lastStepTag = `consent:${r}`;
        await new Promise((r) => setTimeout(r, 3500));
        continue;
      }

      if (url.includes('email-verification') || anyMatch(low, ['检查你的收件箱', 'check your inbox'])) {
        throw new Error('触发了邮箱验证码校验，无法全自动通过');
      }

      await new Promise((r) => setTimeout(r, 1500));
    }

    if (job.status === 'running') {
      throw new Error('自动登录超时，请检查 Safari 无痕窗口状态');
    }
  })().catch(async (err) => {
    appendJobLog(job, `自动登录失败：${err.message}`);
    await finishJob('failed', err.message);
  });

  return job;
}

function anyMatch(text, needles) {
  return needles.some((k) => text.includes(k));
}

async function startLocalAgentLoginJob(acc) {
  const creds = await readCredentialsMap();
  const c = creds[acc.id] || {};
  let totpSnippet = '（尚未配置 2FA 密钥，请按需要输入验证码）';
  if (c.totpSecret) {
    try {
      const t = generateTotp(c.totpSecret);
      totpSnippet = `当前 2FA 验证码：${t.code}（剩余 ${t.remainingSeconds}s，如过期请重新从看板读取）`;
    } catch {
      totpSnippet = '（2FA 密钥格式异常）';
    }
  }

  const promptLines = [
    `请帮我把云端 Codex（CODEX_HOME=${CODEX_CLOUD_HOME}）切换到以下 GPT 账号并完成登录：`,
    `- 槽位名称：${acc.name}`,
    `- 邮箱：${acc.email || '（请使用目标 Google 账号）'}`,
    `- 登录方式：${acc.loginType === 'google_oauth' ? 'Google OAuth 登录（Continue with Google）' : '邮箱密码 + 2FA'}`,
  ];
  if (acc.loginType !== 'google_oauth' && c.password) {
    promptLines.push(`- 密码已保存在 ${CREDENTIALS_FILE} 的 ${acc.id}.password 字段（请自行安全读取，勿打印到日志）`);
  }
  if (acc.loginType !== 'google_oauth' && c.totpSecret) {
    promptLines.push(`- ${totpSnippet}`);
  }
  promptLines.push(
    `完成后执行：CODEX_HOME=${CODEX_CLOUD_HOME} "${CODEX_CLI_BIN}" login status 确认登录成功，并提醒我返回「GPT 额度管家」自动同步。`
  );
  const promptText = promptLines.join('\n');

  const lm = await detectLocalModel(true);
  const jobId = `agent-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
  const job = {
    id: jobId,
    type: 'local_agent_login',
    accountId: acc.id,
    status: 'running',
    title: `本地模型换号 · ${accountDisplayLabel(acc)}`,
    logs: [],
    startedAt: nowIso(),
    finishedAt: null,
    error: null,
    promptText,
    proc: null,
    timer: null,
  };
  jobs.set(jobId, job);

  if (!lm.online) {
    appendJobLog(job, '本机千问 4（127.0.0.1:3425）未在线，已生成换号指令供复制或改用「OAuth 登录入库」。');
    job.status = 'failed';
    job.error = '本地模型离线';
    job.finishedAt = nowIso();
    return job;
  }

  appendJobLog(job, `已连接本地模型：${lm.displayName || lm.modelId}`);
  appendJobLog(job, `正在启动本地 Codex Agent 协助登录 ${accountDisplayLabel(acc)}…`);

  const child = spawn(
    LOCAL_CODEX_BIN,
    ['exec', '--skip-git-repo-check', '--sandbox', 'danger-full-access', promptText],
    {
      env: { ...process.env, CODEX_HOME: path.join(os.homedir(), '.codex') },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  job.proc = child;

  child.stdout.on('data', (chunk) => appendJobLog(job, chunk.toString('utf8')));
  child.stderr.on('data', (chunk) => appendJobLog(job, chunk.toString('utf8')));

  child.on('exit', async (code) => {
    job.proc = null;
    job.finishedAt = nowIso();
    if (code === 0) {
      job.status = 'succeeded';
      appendJobLog(job, '本地模型任务已结束，正在自动捕捉新令牌并同步额度…');
      await runSync({ captureOnly: false, preferredAccountId: acc.id }).catch(() => {});
    } else {
      job.status = 'failed';
      job.error = `退出码 ${code}`;
      appendJobLog(job, `本地模型任务已退出（退出码 ${code}）。你也可以直接点击「OAuth 登录入库」完成浏览器登录。`);
    }
  });

  child.on('error', (err) => {
    job.proc = null;
    job.status = 'failed';
    job.error = err.message;
    job.finishedAt = nowIso();
    appendJobLog(job, `无法拉起本地 Codex Agent：${err.message}`);
  });

  return job;
}

// =============================================================================
// Public State Projection (never leaks raw password / totpSecret)
// =============================================================================
async function buildPublicState(state) {
  const creds = await readCredentialsMap();
  const lm = await detectLocalModel(false);
  const accounts = state.accounts.map((acc) => {
    const c = creds[acc.id] || {};
    return {
      ...acc,
      hasPassword: Boolean(c.password),
      hasTotpSecret: Boolean(c.totpSecret),
    };
  });
  const activeJobs = Array.from(jobs.values())
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
    .slice(0, 6)
    .map(serializeJob);

  return {
    version: state.version,
    settings: state.settings,
    accounts,
    notifications: state.notifications,
    lastRecommendation: state.lastRecommendation,
    syncMeta: { ...syncMeta },
    localModelStatus: {
      online: lm.online,
      endpoint: lm.endpoint,
      modelId: lm.modelId,
      displayName: lm.displayName,
      error: lm.error,
    },
    activeJobs,
    serverTime: nowIso(),
  };
}

// =============================================================================
// HTTP Helpers & Router
// =============================================================================
function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 256 * 1024) {
      const err = new Error('请求体过大');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function serveStatic(res, reqPath) {
  let clean = reqPath === '/' ? '/index.html' : reqPath;
  clean = path.normalize(clean).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.join(PUBLIC_DIR, clean);
  if (!fullPath.startsWith(PUBLIC_DIR)) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }
  try {
    const stat = await fs.stat(fullPath);
    if (!stat.isFile()) {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    const content = await fs.readFile(fullPath);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=60',
    });
    res.end(content);
  } catch {
    sendJson(res, 404, { error: 'Not found' });
  }
}

async function handleApi(req, res, url) {
  const { pathname } = url;
  const method = req.method || 'GET';

  if (method === 'GET' && pathname === '/api/health') {
    sendJson(res, 200, { ok: true, service: 'gpt-quota-board', port: PORT, time: nowIso() });
    return;
  }

  if (method === 'GET' && pathname === '/api/state') {
    const state = await withWriteLock(async () => {
      const st = await readStateRaw();
      const { changed } = reconcileQuotasAndNotify(st);
      if (changed) await saveState(st);
      return st;
    });
    sendJson(res, 200, await buildPublicState(state));
    return;
  }

  if (method === 'POST' && pathname === '/api/sync') {
    const body = await readJsonBody(req).catch(() => ({}));
    const state = await runSync({ captureOnly: Boolean(body?.captureOnly) });
    sendJson(res, 200, await buildPublicState(state));
    return;
  }

  if (method === 'POST' && pathname === '/api/accounts') {
    const body = await readJsonBody(req);
    const state = await withWriteLock(async () => {
      const st = await readStateRaw();
      const nextOrder = st.accounts.length + 1;
      const newAcc = sanitizeAccount(
        {
          id: `acc-${Date.now()}`,
          order: nextOrder,
          name: body?.name || `账号 ${nextOrder}`,
          email: body?.email || '',
          loginType: body?.loginType || 'password_totp',
          note: body?.note || '',
        },
        nextOrder - 1
      );
      st.accounts.push(newAcc);
      await saveState(st);
      return st;
    });
    sendJson(res, 201, await buildPublicState(state));
    return;
  }

  // /api/accounts/:id/...
  const accMatch = pathname.match(/^\/api\/accounts\/([^/]+)(?:\/([a-z-]+))?$/);
  if (accMatch) {
    const accId = decodeURIComponent(accMatch[1]);
    const sub = accMatch[2] || '';

    if (!sub && method === 'PATCH') {
      const body = await readJsonBody(req);
      const state = await withWriteLock(async () => {
        const st = await readStateRaw();
        const acc = st.accounts.find((a) => a.id === accId);
        if (!acc) {
          const e = new Error('未找到该账号');
          e.statusCode = 404;
          throw e;
        }
        if (typeof body.name === 'string' && body.name.trim()) acc.name = body.name.trim().slice(0, 48);
        if (typeof body.email === 'string') acc.email = body.email.trim().slice(0, 128);
        if (VALID_LOGIN_TYPES.has(body.loginType)) acc.loginType = body.loginType;
        if (typeof body.note === 'string') acc.note = body.note.trim().slice(0, 200);
        await saveState(st);
        return st;
      });
      sendJson(res, 200, await buildPublicState(state));
      return;
    }

    if (!sub && method === 'DELETE') {
      const state = await withWriteLock(async () => {
        const st = await readStateRaw();
        const idx = st.accounts.findIndex((a) => a.id === accId);
        if (idx === -1) {
          const e = new Error('未找到该账号');
          e.statusCode = 404;
          throw e;
        }
        st.accounts.splice(idx, 1);
        await deleteTokenSnapshot(accId);
        const creds = await readCredentialsMap();
        delete creds[accId];
        await saveCredentialsMap(creds);
        await saveState(st);
        return st;
      });
      sendJson(res, 200, await buildPublicState(state));
      return;
    }

    if (sub === 'credentials' && method === 'GET') {
      const creds = await readCredentialsMap();
      const c = creds[accId] || {};
      sendJson(res, 200, {
        accountId: accId,
        password: c.password || '',
        totpSecret: c.totpSecret || '',
      });
      return;
    }

    if (sub === 'credentials' && method === 'PUT') {
      const body = await readJsonBody(req);
      const state = await withWriteLock(async () => {
        const st = await readStateRaw();
        const acc = st.accounts.find((a) => a.id === accId);
        if (!acc) {
          const e = new Error('未找到该账号');
          e.statusCode = 404;
          throw e;
        }
        const creds = await readCredentialsMap();
        const next = { ...(creds[accId] || {}) };
        if (typeof body.password === 'string') next.password = body.password;
        if (typeof body.totpSecret === 'string') {
          const cleaned = body.totpSecret.replace(/\s+/g, '').toUpperCase();
          if (cleaned) {
            // validate base32
            base32Decode(cleaned);
          }
          next.totpSecret = cleaned;
        }
        creds[accId] = next;
        await saveCredentialsMap(creds);
        return st;
      });
      sendJson(res, 200, await buildPublicState(state));
      return;
    }

    if (sub === 'totp' && method === 'GET') {
      const creds = await readCredentialsMap();
      const secret = creds[accId]?.totpSecret || '';
      if (!secret) {
        sendJson(res, 404, { error: '该账号尚未设置 2FA 密钥' });
        return;
      }
      const totp = generateTotp(secret);
      sendJson(res, 200, totp);
      return;
    }

    if (sub === 'switch' && method === 'POST') {
      const result = await performHotSwitch(accId);
      const state = await readStateRaw();
      sendJson(res, 200, { ok: true, result, state: await buildPublicState(state) });
      return;
    }

    if (sub === 'oauth-login' && method === 'POST') {
      const body = await readJsonBody(req).catch(() => ({}));
      const st = await readStateRaw();
      const acc = st.accounts.find((a) => a.id === accId);
      if (!acc) {
        sendJson(res, 404, { error: '未找到该账号' });
        return;
      }
      const job = startOAuthLoginJob(acc, { switchAfter: Boolean(body?.switchAfter) });
      sendJson(res, 202, { ok: true, job: serializeJob(job) });
      return;
    }

    if (sub === 'auto-login' && method === 'POST') {
      const body = await readJsonBody(req).catch(() => ({}));
      const st = await readStateRaw();
      const acc = st.accounts.find((a) => a.id === accId);
      if (!acc) {
        sendJson(res, 404, { error: '未找到该账号' });
        return;
      }
      const job = startIsolatedAutoLoginJob(acc, { switchAfter: Boolean(body?.switchAfter) });
      sendJson(res, 202, { ok: true, job: serializeJob(job) });
      return;
    }

    if (sub === 'local-agent-login' && method === 'POST') {
      const st = await readStateRaw();
      const acc = st.accounts.find((a) => a.id === accId);
      if (!acc) {
        sendJson(res, 404, { error: '未找到该账号' });
        return;
      }
      const job = await startLocalAgentLoginJob(acc);
      sendJson(res, 202, { ok: true, job: serializeJob(job) });
      return;
    }
  }

  if (method === 'GET' && pathname === '/api/local-model/status') {
    const info = await detectLocalModel(true);
    sendJson(res, 200, info);
    return;
  }

  if (method === 'POST' && pathname === '/api/local-model/recommend') {
    const st = await readStateRaw();
    const rec = await recommendWithLocalModel(st);
    await withWriteLock(async () => {
      const cur = await readStateRaw();
      cur.lastRecommendation = { ...rec, createdAt: nowIso() };
      await saveState(cur);
    });
    const updated = await readStateRaw();
    sendJson(res, 200, { ok: true, recommendation: rec, state: await buildPublicState(updated) });
    return;
  }

  if (method === 'POST' && pathname === '/api/local-model/smart-switch') {
    const body = await readJsonBody(req).catch(() => ({}));
    const st = await readStateRaw();
    const rec = await recommendWithLocalModel(st);
    const targetId = body?.targetId || rec.recommendedId;
    const target = st.accounts.find((a) => a.id === targetId);
    if (!target) {
      sendJson(res, 404, { error: '没有找到可切换的目标账号' });
      return;
    }
    await withWriteLock(async () => {
      const cur = await readStateRaw();
      cur.lastRecommendation = { ...rec, createdAt: nowIso() };
      await saveState(cur);
    });

    if (target.tokenReady && !target.tokenRevoked && !body?.forceRelogin) {
      const result = await performHotSwitch(target.id);
      const updated = await readStateRaw();
      sendJson(res, 200, {
        ok: true,
        action: 'instant_switch',
        recommendation: rec,
        result,
        state: await buildPublicState(updated),
      });
      return;
    }

    const creds = await readCredentialsMap();
    if (target.loginType !== 'google_oauth' && creds[target.id]?.password && !body?.useLocalAgent) {
      const job = startIsolatedAutoLoginJob(target, { switchAfter: true });
      const updated = await readStateRaw();
      sendJson(res, 202, {
        ok: true,
        action: 'auto_login',
        recommendation: rec,
        job: serializeJob(job),
        state: await buildPublicState(updated),
      });
      return;
    }

    if (body?.useLocalAgent && target.loginType !== 'google_oauth') {
      const job = await startLocalAgentLoginJob(target);
      const updated = await readStateRaw();
      sendJson(res, 202, {
        ok: true,
        action: 'local_agent_login',
        recommendation: rec,
        job: serializeJob(job),
        state: await buildPublicState(updated),
      });
      return;
    }

    const job = startOAuthLoginJob(target);
    const updated = await readStateRaw();
    sendJson(res, 202, {
      ok: true,
      action: 'oauth_login',
      recommendation: rec,
      job: serializeJob(job),
      state: await buildPublicState(updated),
    });
    return;
  }

  const jobMatch = pathname.match(/^\/api\/jobs\/([^/]+)(?:\/(stop))?$/);
  if (jobMatch) {
    const jobId = decodeURIComponent(jobMatch[1]);
    const sub = jobMatch[2] || '';
    const job = jobs.get(jobId);
    if (!job) {
      sendJson(res, 404, { error: '任务不存在' });
      return;
    }
    if (!sub && method === 'GET') {
      sendJson(res, 200, serializeJob(job));
      return;
    }
    if (sub === 'stop' && method === 'POST') {
      job.stopped = true;
      if (job.timer) {
        clearInterval(job.timer);
        job.timer = null;
      }
      if (job.chromeProc) {
        job.chromeProc.kill('SIGTERM');
        job.chromeProc = null;
      }
      if (job.proc) {
        job.proc.kill('SIGTERM');
        job.proc = null;
      }
      if (job.status === 'running') {
        job.status = 'stopped';
        job.finishedAt = nowIso();
        appendJobLog(job, '已手动停止该任务。');
      }
      sendJson(res, 200, { ok: true, job: serializeJob(job) });
      return;
    }
  }

  if (method === 'PATCH' && pathname === '/api/settings') {
    const body = await readJsonBody(req);
    const state = await withWriteLock(async () => {
      const st = await readStateRaw();
      if (VALID_THEMES.has(body.theme)) st.settings.theme = body.theme;
      if (typeof body.desktopNotify === 'boolean') st.settings.desktopNotify = body.desktopNotify;
      if (typeof body.autoSwitchOnDepleted === 'boolean') {
        st.settings.autoSwitchOnDepleted = body.autoSwitchOnDepleted;
      }
      if (Number.isFinite(Number(body.pollIntervalSec))) {
        const v = Math.round(Number(body.pollIntervalSec));
        if (v >= 60 && v <= 3600) st.settings.pollIntervalSec = v;
      }
      await saveState(st);
      return st;
    });
    sendJson(res, 200, await buildPublicState(state));
    return;
  }

  if (method === 'POST' && pathname === '/api/notify/test') {
    const state = await withWriteLock(async () => {
      const st = await readStateRaw();
      const msg = '测试提醒成功：当任意 GPT 账号额度恢复时，我会在这里第一时间通知你。';
      pushNotification(st, { title: '测试提醒', message: msg, kind: 'test' });
      await saveState(st);
      return st;
    });
    sendJson(res, 200, { ok: true, state: await buildPublicState(state) });
    return;
  }

  sendJson(res, 404, { error: 'API route not found' });
}

// =============================================================================
// Server Bootstrap & Watchers
// =============================================================================
function startAuthWatcher() {
  try {
    if (authWatcher) authWatcher.close();
    if (!fsSync.existsSync(CODEX_CLOUD_HOME)) return;
    authWatcher = fsSync.watch(CODEX_CLOUD_HOME, (eventType, filename) => {
      if (filename && filename !== 'auth.json') return;
      if (authWatchDebounce) clearTimeout(authWatchDebounce);
      authWatchDebounce = setTimeout(() => {
        runSync({ captureOnly: false }).catch(() => {});
      }, 1500);
    });
  } catch {
    // non-fatal
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else {
      await serveStatic(res, url.pathname);
    }
  } catch (err) {
    const code = Number(err?.statusCode) || 500;
    sendJson(res, code, { error: String(err?.message || err) });
  }
});

// Exported helpers for unit verification when imported directly
export { parseWhamUsage, reconcileQuotasAndNotify, extractAuthMeta, createDefaultState };

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  server.listen(PORT, HOST, () => {
    console.log(`[gpt-quota-board] listening on http://${HOST}:${PORT}`);
    ensureDirs()
      .then(() => runSync({ captureOnly: false }))
      .catch((err) => console.error('[gpt-quota-board] initial sync error:', err?.message || err));
    detectLocalModel(true).catch(() => {});
    startAuthWatcher();

    setInterval(async () => {
      try {
        const st = await readStateRaw();
        const pollMs = (st.settings.pollIntervalSec || DEFAULT_POLL_INTERVAL_SEC) * 1000;
        if (Date.now() - lastPollAtMs >= pollMs) {
          await runSync({ captureOnly: false });
        } else {
          await withWriteLock(async () => {
            const cur = await readStateRaw();
            const { changed } = reconcileQuotasAndNotify(cur);
            if (changed) await saveState(cur);
          });
        }
      } catch {
        // ignore loop errors
      }
    }, RECONCILE_INTERVAL_MS);
  });
}
