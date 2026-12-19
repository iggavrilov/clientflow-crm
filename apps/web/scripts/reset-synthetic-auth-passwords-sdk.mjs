import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

const PROJECT_REF = 'eoqmuzqqjwxdnhyewaba';
const PROJECT_URL = `https://${PROJECT_REF}.supabase.co`;
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(SCRIPT_DIR, '..');
const REPO_ROOT = path.resolve(APP_DIR, '..', '..');
const ENV_PATH = path.join(APP_DIR, '.env.test.local');

const ACCOUNTS = [
  {
    label: 'synthetic admin A',
    email: 'qa-admin@archiveflow.example',
    id: 'dd05cf2c-8a7f-443b-b4be-41a363201924',
    emailEnv: 'SUPABASE_TEST_ADMIN_EMAIL',
    passwordEnv: 'SUPABASE_TEST_ADMIN_PASSWORD',
  },
  {
    label: 'synthetic admin B',
    email: 'qa-admin-b@archiveflow.example',
    id: '1f294dc3-5db0-4480-8049-92548d8b505f',
    emailEnv: 'SUPABASE_TEST_SECOND_ADMIN_EMAIL',
    idEnv: 'SUPABASE_TEST_SECOND_ADMIN_USER_ID',
    passwordEnv: 'SUPABASE_TEST_SECOND_ADMIN_PASSWORD',
  },
  {
    label: 'synthetic non-admin',
    email: 'qa-user@archiveflow.example',
    id: '80ea34ab-6874-4d28-a98c-fc272cc91853',
    emailEnv: 'SUPABASE_TEST_NONADMIN_EMAIL',
    idEnv: 'SUPABASE_TEST_NONADMIN_USER_ID',
    passwordEnv: 'SUPABASE_TEST_NONADMIN_PASSWORD',
  },
];

function parseEnvFile(contents) {
  const env = new Map();
  for (const originalLine of contents.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = originalLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    if (env.has(match[1])) throw new Error('Duplicate local environment variable name.');
    let value = match[2];
    if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
      value = value.slice(1, -1);
    }
    env.set(match[1], value);
  }
  return env;
}

function readLocalConfig() {
  const env = parseEnvFile(readFileSync(ENV_PATH, 'utf8'));
  const get = (name) => {
    const value = env.get(name);
    if (!value) throw new Error(`Required local field is blank: ${name}`);
    return value;
  };
  const url = new URL(get('SUPABASE_TEST_URL'));
  if (url.protocol !== 'https:' || url.hostname !== `${PROJECT_REF}.supabase.co` || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Local Supabase URL does not match the approved project ref.');
  }
  try {
    execFileSync('git', ['-C', REPO_ROOT, 'check-ignore', '--quiet', '--', 'apps/web/.env.test.local'], { stdio: 'ignore' });
  } catch {
    throw new Error('Local test environment file is not excluded by Git.');
  }
  const publishableKey = get('SUPABASE_TEST_PUBLISHABLE_KEY');
  if (!publishableKey.startsWith('sb_publishable_')) throw new Error('Local publishable key format is invalid.');

  const passwords = new Map();
  for (const account of ACCOUNTS) {
    if (get(account.emailEnv) !== account.email) throw new Error(`Local email does not match the allowlist for ${account.label}.`);
    if (account.idEnv && get(account.idEnv) !== account.id) throw new Error(`Local UUID does not match the allowlist for ${account.label}.`);
    const password = get(account.passwordEnv);
    if (password.length < 32) throw new Error(`Local password does not meet the minimum length for ${account.label}.`);
    passwords.set(account.id, password);
  }
  if (new Set(passwords.values()).size !== ACCOUNTS.length) throw new Error('The three local passwords must be unique.');

  return { env, passwords, publishableKey };
}

function categoryForStatus(status) {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 408) return 'request_timeout';
  if (status === 429) return 'rate_limited';
  if (status >= 500) return 'upstream_server_error';
  return 'http_error';
}

function makeSafeFetch(baseUrl, apiKeys, fetchImpl = globalThis.fetch) {
  const origin = new URL(baseUrl).origin;
  const validBearerValues = new Set([...apiKeys].map((key) => `Bearer ${key}`));
  let lastRequest = null;
  let strippedKeyBearerCount = 0;

  const safeFetch = async (input, init = {}) => {
    const requestUrl = new URL(typeof input === 'string' || input instanceof URL ? input.toString() : input.url);
    if (requestUrl.origin !== origin) throw new Error('Blocked a request outside the approved Supabase project origin.');
    const method = String(init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
    const authorization = headers.get('authorization');
    if (authorization && validBearerValues.has(authorization)) {
      headers.delete('authorization');
      strippedKeyBearerCount += 1;
    }

    try {
      const response = await fetchImpl(input, { ...init, method, headers });
      if (!response.ok) {
        lastRequest = { status: response.status, method, path: requestUrl.pathname, category: categoryForStatus(response.status) };
      } else {
        lastRequest = { status: response.status, method, path: requestUrl.pathname, category: 'ok' };
      }
      return response;
    } catch {
      lastRequest = { status: null, method, path: requestUrl.pathname, category: 'network_error' };
      throw new TypeError('Supabase request failed.');
    }
  };

  return {
    fetch: safeFetch,
    getLastRequest: () => lastRequest,
    getStrippedKeyBearerCount: () => strippedKeyBearerCount,
  };
}

function reportSafeRequest(request, fallbackPath) {
  const status = request?.status ?? 'unavailable';
  const method = request?.method ?? 'GET';
  const endpoint = request?.path ?? fallbackPath;
  const category = request?.category ?? 'request_error';
  console.error(`HTTP ${status} ${method} ${endpoint} [${category}]`);
}

function stableSnapshot(user) {
  const stable = {
    id: user.id,
    email: user.email,
    phone: user.phone ?? null,
    role: user.role ?? null,
    aud: user.aud ?? null,
    app_metadata: user.app_metadata ?? null,
    user_metadata: user.user_metadata ?? null,
    identities: user.identities ?? null,
    email_confirmed_at: user.email_confirmed_at ?? null,
    phone_confirmed_at: user.phone_confirmed_at ?? null,
    is_anonymous: user.is_anonymous ?? null,
  };
  const sortDeep = (value) => {
    if (Array.isArray(value)) return value.map(sortDeep);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortDeep(value[key])]));
    }
    return value;
  };
  return JSON.stringify(sortDeep(stable));
}

function makeClient(url, key, extraKeys = [], fetchImpl = globalThis.fetch) {
  const transport = makeSafeFetch(url, [key, ...extraKeys], fetchImpl);
  const client = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { fetch: transport.fetch },
  });
  return { client, transport };
}

async function getAuthAccount(adminClient, transport, account) {
  const { data, error } = await adminClient.auth.admin.getUserById(account.id);
  if (error || !data?.user) {
    reportSafeRequest(transport.getLastRequest(), `/auth/v1/admin/users/{synthetic-id}`);
    return null;
  }
  const user = data.user;
  if (user.id !== account.id || user.email !== account.email) {
    console.error(`FAIL: ${account.label} returned an unexpected identity; no account values were printed.`);
    return null;
  }

  return { user, snapshot: stableSnapshot(user) };
}

async function verifyAccess(adminClient, transport, secretKey) {
  let passed = true;
  let healthResponse;
  try {
    healthResponse = await transport.fetch(`${PROJECT_URL}/auth/v1/health`, {
      method: 'GET',
      headers: { apikey: secretKey, accept: 'application/json' },
    });
    if (healthResponse.ok) console.log('PASS: API-key health probe.');
    else {
      passed = false;
      reportSafeRequest(transport.getLastRequest(), '/auth/v1/health');
    }
    await healthResponse.body?.cancel();
  } catch {
    passed = false;
    reportSafeRequest(transport.getLastRequest(), '/auth/v1/health');
  }

  const snapshots = new Map();
  for (const account of ACCOUNTS) {
    const result = await getAuthAccount(adminClient, transport, account);
    if (!result) {
      passed = false;
      continue;
    }
    snapshots.set(account.id, result);
    console.log(`PASS: ${account.label} Auth identity verified by UUID and email.`);
  }

  if (transport.getStrippedKeyBearerCount() > 0) {
    console.log('PASS: SDK secret-key Bearer fallback was removed; the API key was sent via apikey only.');
  }
  return { passed, snapshots };
}

async function selfTest() {
  const dummyKey = 'sb_secret_local_self_test_not_a_credential';
  const account = ACCOUNTS[0];
  let capturedHeaders;
  let capturedPath = null;
  let capturedMethod = null;
  const fakeFetch = async (input, init = {}) => {
    capturedHeaders = new Headers(init.headers);
    capturedPath = new URL(typeof input === 'string' || input instanceof URL ? input.toString() : input.url).pathname;
    capturedMethod = String(init.method || 'GET').toUpperCase();
    return new Response(JSON.stringify({
      id: account.id,
      email: account.email,
      aud: 'authenticated',
      role: 'authenticated',
      app_metadata: {},
      user_metadata: {},
      identities: [],
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      is_anonymous: false,
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const { client, transport } = makeClient(PROJECT_URL, dummyKey, [], fakeFetch);
  const { data, error } = await client.auth.admin.getUserById(account.id);
  const checks = {
    sdkAdminCallSucceeded: error === null && data?.user?.id === account.id,
    apikeyHeaderPresent: capturedHeaders?.get('apikey') === dummyKey,
    secretBearerHeaderRemoved: capturedHeaders?.get('authorization') === null,
    expectedHeaderNormalizationCount: transport.getStrippedKeyBearerCount() === 1,
  };
  for (const [name, passed] of Object.entries(checks)) console.log(`${passed ? 'PASS' : 'FAIL'}: ${name}`);
  if (error) console.log(`SDK self-test HTTP status: ${Number.isInteger(error.status) ? error.status : 'unavailable'}`);
  console.log(`SDK self-test request: ${capturedMethod || 'unknown'} ${capturedPath || '/unknown'}; header names: ${capturedHeaders ? [...capturedHeaders.keys()].sort().join(',') : 'none'}`);
  assert.ok(Object.values(checks).every(Boolean));
  console.log('PASS: SDK self-test confirmed getUserById uses apikey without a secret-key Bearer header.');

  const requests = [];
  const allAccountsFetch = async (input, init = {}) => {
    const requestUrl = new URL(typeof input === 'string' || input instanceof URL ? input.toString() : input.url);
    const method = String(init.method || 'GET').toUpperCase();
    requests.push(`${method} ${requestUrl.pathname}`);
    if (requestUrl.pathname === '/auth/v1/health') {
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    }
    const id = requestUrl.pathname.split('/').at(-1);
    const matchingAccount = ACCOUNTS.find((candidate) => candidate.id === id);
    if (!matchingAccount) return new Response('{}', { status: 404 });
    return new Response(JSON.stringify({
      id: matchingAccount.id,
      email: matchingAccount.email,
      aud: 'authenticated',
      role: 'authenticated',
      app_metadata: {},
      user_metadata: {},
      identities: [],
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      is_anonymous: false,
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const { client: allAccountsClient, transport: allAccountsTransport } = makeClient(PROJECT_URL, dummyKey, [], allAccountsFetch);
  const verification = await verifyAccess(allAccountsClient, allAccountsTransport, dummyKey);
  const authOnlyChecks = {
    allThreeAuthIdentitiesVerified: verification.passed && verification.snapshots.size === ACCOUNTS.length,
    noPostgrestProfileRequestMade: !requests.some((request) => request.includes('/rest/v1/profiles')),
    allAdminLookupsUsedReadOnlyGet: requests.filter((request) => request.includes('/auth/v1/admin/users/')).every((request) => request.startsWith('GET ')),
  };
  for (const [name, passed] of Object.entries(authOnlyChecks)) console.log(`${passed ? 'PASS' : 'FAIL'}: ${name}`);
  assert.ok(Object.values(authOnlyChecks).every(Boolean));
}

function readMaskedSecretKey() {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    throw new Error('Run this script in an interactive terminal so the secret-key prompt can hide input.');
  }
  process.stdout.write('Enter the archiveflow-dev sb_secret_ API key (input hidden): ');
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise((resolve, reject) => {
    let value = '';
    const finish = (error) => {
      process.stdin.removeListener('data', onData);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk) => {
      const text = chunk.toString('utf8');
      for (const character of text) {
        if (character === '\u0003') return finish(new Error('Input cancelled.'));
        if (character === '\r' || character === '\n') return finish(null);
        if (character === '\u007f' || character === '\b') value = value.slice(0, -1);
        else if (character >= '!' && character <= '~') value += character;
      }
    };
    process.stdin.on('data', onData);
  });
}

async function main() {
  const mode = process.argv[2];
  if (mode === '--self-test') return selfTest();
  if (mode !== '--preflight-only' && mode !== '--verify-access-only' && mode !== '--apply-passwords') {
    console.log('Usage: node scripts/reset-synthetic-auth-passwords-sdk.mjs --preflight-only');
    console.log('Usage: node scripts/reset-synthetic-auth-passwords-sdk.mjs --verify-access-only');
    console.log('       node scripts/reset-synthetic-auth-passwords-sdk.mjs --apply-passwords');
    console.log('       node scripts/reset-synthetic-auth-passwords-sdk.mjs --self-test');
    process.exitCode = 2;
    return;
  }

  const config = readLocalConfig();
  if (mode === '--preflight-only') {
    console.log('PASS: local project ref, synthetic allowlist, passwords, and Git ignore checks.');
    console.log('PREFLIGHT ONLY PASS: no key prompt, network request, or remote mutation.');
    config.passwords.clear();
    config.env.clear();
    return;
  }

  const { passwords, publishableKey } = config;
  const secretKey = await readMaskedSecretKey();
  if (!/^sb_secret_[A-Za-z0-9_-]{20,}$/.test(secretKey)) {
    throw new Error('Secret API key format is invalid; key value was not displayed.');
  }

  const { client: adminClient, transport } = makeClient(PROJECT_URL, secretKey, [publishableKey]);
  const verification = await verifyAccess(adminClient, transport, secretKey);
  if (!verification.passed || verification.snapshots.size !== ACCOUNTS.length) {
    throw new Error('Read-only account verification failed; no password updates were attempted.');
  }

  if (mode === '--verify-access-only') {
    console.log('READ-ONLY PASS: project key and all three synthetic Auth identities verified; no data was changed.');
    console.log('CRM profile roles must be checked separately with the read-only SQL query provided in the instructions.');
    return;
  }

  let updated = 0;
  for (const account of ACCOUNTS) {
    const { error } = await adminClient.auth.admin.updateUserById(account.id, { password: passwords.get(account.id) });
    if (error) {
      reportSafeRequest(transport.getLastRequest(), `/auth/v1/admin/users/{synthetic-id}`);
      throw new Error('Password update failed; some earlier synthetic accounts may already have been updated.');
    }
    updated += 1;
  }

  for (const account of ACCOUNTS) {
    const verified = await getAuthAccount(adminClient, transport, account);
    const before = verification.snapshots.get(account.id);
    if (!verified || verified.snapshot !== before.snapshot) {
      throw new Error('Post-update Auth identity or metadata verification failed.');
    }
  }

  const { client: authClient } = makeClient(PROJECT_URL, publishableKey, [secretKey]);
  for (const account of ACCOUNTS) {
    let session = null;
    try {
      const signIn = await authClient.auth.signInWithPassword({ email: account.email, password: passwords.get(account.id) });
      session = signIn.data.session;
      if (signIn.error || signIn.data.user?.id !== account.id || !session?.access_token) {
        reportSafeRequest(transport.getLastRequest(), '/auth/v1/token');
        throw new Error('Password authentication failed for a synthetic account.');
      }
      const { error: signOutError } = await authClient.auth.signOut({ scope: 'local' });
      if (signOutError) {
        reportSafeRequest(transport.getLastRequest(), '/auth/v1/logout');
        throw new Error('Temporary synthetic session could not be revoked.');
      }
      console.log(`PASS: ${account.label} password authentication verified; temporary session revoked.`);
    } finally {
      session = null;
    }
  }

  console.log(`PASS: ${updated} approved synthetic passwords updated; Auth UUIDs, email addresses, and metadata preserved.`);
  console.log('NEXT: verify the three CRM profile roles in Supabase SQL Editor using the supplied read-only query.');
}

main().catch((error) => {
  const safeMessage = new Set([
    'Read-only account verification failed; no password updates were attempted.',
    'Password update failed; some earlier synthetic accounts may already have been updated.',
    'Post-update metadata or CRM role verification failed.',
    'Password authentication failed for a synthetic account.',
    'Temporary synthetic session could not be revoked.',
    'Secret API key format is invalid; key value was not displayed.',
    'Run this script in an interactive terminal so the secret-key prompt can hide input.',
    'Input cancelled.',
    'Duplicate local environment variable name.',
    'Local Supabase URL does not match the approved project ref.',
    'Local publishable key format is invalid.',
    'The three local passwords must be unique.',
  ]);
  if (safeMessage.has(error.message) || error.message.startsWith('Required local field') || error.message.startsWith('Local email') || error.message.startsWith('Local UUID') || error.message.startsWith('Local password')) {
    console.error(`FAIL: ${error.message}`);
  } else {
    console.error('FAIL: SDK workflow stopped. No secret, password, token, MFA value, or raw response body was printed.');
  }
  process.exitCode = 1;
});
