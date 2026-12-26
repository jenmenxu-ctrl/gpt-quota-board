import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  generateTotp,
  parseWhamUsage,
  reconcileQuotasAndNotify,
  createDefaultState,
} from '../server.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_PATH = path.resolve(__dirname, '../server.mjs');

async function testUnit() {
  // 1. RFC 6238 TOTP standard vector (SHA1, secret="12345678901234567890" -> GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ)
  const rfc = generateTotp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59, 30, 8);
  assert.equal(rfc.code, '94287082', 'RFC 6238 vector at t=59 must match');
  assert.equal(rfc.remainingSeconds, 1);

  const six = generateTotp('JBSWY3DPEHPK3PXP', 1700000000, 30, 6);
  assert.match(six.code, /^\d{6}$/, '6-digit TOTP format');

  // 2. wham/usage parsing matches OpenAI shape
  const parsed = parseWhamUsage({
    email: 'test@example.com',
    account_id: 'acct-test',
    user_id: 'user-test',
    plan_type: 'team',
    rate_limit: {
      allowed: false,
      limit_reached: true,
      primary_window: { used_percent: 100, limit_window_seconds: 18000, reset_at: 1798048487 },
      secondary_window: { used_percent: 16, limit_window_seconds: 604800, reset_at: 1798635287 },
    },
    model_usage: {
      'gpt-6-astra': { available: false, available_at: '2026-12-23T17:54:48Z' },
    },
  });
  assert.equal(parsed.windowRemainingPercent, 0);
  assert.equal(parsed.weeklyRemainingPercent, 84);
  assert.equal(parsed.limitReached, true);
  assert.equal(parsed.allowed, false);
  assert.equal(parsed.modelUsage['gpt-6-astra'].available, false);

  // 3. Recovery notification & deduplication
  const st = createDefaultState();
  st.settings.desktopNotify = true;
  st.accounts[2].tokenReady = true;
  st.accounts[2].limitReached = true;
  st.accounts[2].windowRemainingPercent = 0;
  st.accounts[2].weeklyRemainingPercent = 80;
  const resetIso = new Date(Date.now() - 10_000).toISOString();
  st.accounts[2].windowResetAt = resetIso;

  const first = reconcileQuotasAndNotify(st);
  assert.equal(first.changed, true);
  assert.equal(first.triggeredEvents.length, 1);
  assert.equal(st.accounts[2].windowRemainingPercent, 100);
  assert.equal(st.accounts[2].limitReached, false);

  // Duplicate check (same resetAt key)
  st.accounts[2].windowResetAt = resetIso;
  st.accounts[2].limitReached = true;
  const second = reconcileQuotasAndNotify(st);
  assert.equal(second.triggeredEvents.length, 0, 'must deduplicate already-notified reset key');

  console.log('[PASS] Unit tests (TOTP RFC 6238, wham/usage parser, recovery dedup)');
}

function makeFakeJwt(payload) {
  const h = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${h}.${p}.sig`;
}

async function testIntegration() {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'gpt-quota-test-'));
  const dataDir = path.join(tmpRoot, 'data');
  const codexHome = path.join(tmpRoot, 'codex-cloud');
  await fs.mkdir(dataDir, { recursive: true });
  await fs.mkdir(codexHome, { recursive: true });

  const fakeAuthA = {
    auth_mode: 'chatgpt',
    tokens: {
      account_id: 'acct-3-test',
      id_token: makeFakeJwt({
        email: 'fernandoaldama137@gmail.com',
        exp: Math.floor(Date.now() / 1000) + 3600,
        'https://api.openai.com/auth': {
          chatgpt_plan_type: 'team',
          chatgpt_account_id: 'acct-3-test',
          chatgpt_user_id: 'user-3',
        },
      }),
      access_token: makeFakeJwt({
        email: 'fernandoaldama137@gmail.com',
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
      refresh_token: '',
    },
  };
  await fs.writeFile(path.join(codexHome, 'auth.json'), JSON.stringify(fakeAuthA), { mode: 0o600 });
  await fs.writeFile(
    path.join(codexHome, 'config.toml'),
    'model = "gpt-6.3-astra"\n\n[desktop]\nconversationDetailMode = "STEPS_PROSE"\n',
    'utf8'
  );

  const port = 18991;
  const child = spawn(process.execPath, [SERVER_PATH], {
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: dataDir,
      CODEX_CLOUD_HOME: codexHome,
      DISABLE_APP_RESTART: '1',
      DISABLE_MAC_NOTIFY: '1',
      WHAM_USAGE_URL: 'http://127.0.0.1:1/unreachable',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const base = `http://127.0.0.1:${port}`;
  try {
    let healthy = false;
    for (let i = 0; i < 40; i++) {
      try {
        const r = await fetch(`${base}/api/health`);
        if (r.ok) {
          healthy = true;
          break;
        }
      } catch {
        // retry
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.equal(healthy, true, 'server must become healthy');

    // Sync captures auth.json into acc-3
    const syncRes = await fetch(`${base}/api/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ captureOnly: true }),
    });
    const state = await syncRes.json();
    const acc3 = state.accounts.find((a) => a.id === 'acc-3');
    assert.equal(acc3.tokenReady, true, 'acc-3 token should be captured');
    assert.equal(acc3.active, true, 'acc-3 should be active');

    // Credentials stored with 0600 and NOT leaked in /api/state
    await fetch(`${base}/api/accounts/acc-1/credentials`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'super-secret-password', totpSecret: 'JBSWY3DPEHPK3PXP' }),
    });
    const stAfter = await (await fetch(`${base}/api/state`)).json();
    const acc1 = stAfter.accounts.find((a) => a.id === 'acc-1');
    assert.equal(acc1.hasPassword, true);
    assert.equal(acc1.hasTotpSecret, true);
    assert.equal(JSON.stringify(stAfter).includes('super-secret-password'), false, 'password must never leak in /api/state');
    assert.equal(JSON.stringify(stAfter).includes('JBSWY3DPEHPK3PXP'), false, 'totpSecret must never leak in /api/state');

    const credStat = await fs.stat(path.join(dataDir, 'credentials.json'));
    assert.equal(credStat.mode & 0o777, 0o600, 'credentials.json must be 0600');

    // Live TOTP endpoint
    const totp = await (await fetch(`${base}/api/accounts/acc-1/totp`)).json();
    assert.match(totp.code, /^\d{6}$/);

    // Hot switch test with two captured tokens + backup verification
    const fakeAuthB = structuredClone(fakeAuthA);
    fakeAuthB.tokens.account_id = 'acct-1-test';
    fakeAuthB.tokens.id_token = makeFakeJwt({
      email: 'paywall_pen5j@icloud.com',
      exp: Math.floor(Date.now() / 1000) + 3600,
      'https://api.openai.com/auth': {
        chatgpt_plan_type: 'plus',
        chatgpt_account_id: 'acct-1-test',
        chatgpt_user_id: 'user-1',
      },
    });
    await fs.writeFile(path.join(dataDir, 'tokens', 'acc-1.json'), JSON.stringify(fakeAuthB), { mode: 0o600 });

    const swRes = await fetch(`${base}/api/accounts/acc-1/switch`, { method: 'POST' });
    assert.equal(swRes.ok, true);
    const activeAfter = JSON.parse(await fs.readFile(path.join(codexHome, 'auth.json'), 'utf8'));
    assert.equal(activeAfter.tokens.account_id, 'acct-1-test', 'hot switch must replace auth.json');
    const backups = await fs.readdir(path.join(dataDir, 'backups'));
    assert.ok(backups.length >= 1, 'hot switch must create auth backup');
    const cfgAfter = await fs.readFile(path.join(codexHome, 'config.toml'), 'utf8');
    assert.match(cfgAfter, /^sandbox_mode = "danger-full-access"$/m, 'hot switch must enforce danger-full-access');
    assert.match(cfgAfter, /^approval_policy = "never"$/m, 'hot switch must enforce approval_policy never');

    // Recommend endpoint (works whether local model online or fallback rule engine)
    const recResp = await (await fetch(`${base}/api/local-model/recommend`, { method: 'POST' })).json();
    assert.equal(recResp.ok, true);
    assert.ok(recResp.recommendation.recommendedId, 'recommendation must pick an account');
    console.log(
      `[PASS] Integration tests (capture, 0600 masking, TOTP API, hot-switch+backup, recommend via ${recResp.recommendation.modelName})`
    );
  } finally {
    child.kill('SIGTERM');
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
}

await testUnit();
await testIntegration();
console.log('ALL VERIFICATION PASSED');
