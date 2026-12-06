/**
 * Beyond the brief: login (docs/ASSUMPTIONS.md #13). Logging in and out, the session cookie,
 * one answer for every failed login, and the CSRF and CORS defenses.
 *
 * Run with `pnpm test:api` (the compose database must be up: `pnpm db:up`).
 */
import assert from 'node:assert/strict';
import { scryptSync } from 'node:crypto';
import { test } from 'node:test';
import { hashPassword } from '../../db/password.ts';
import {
  addMember,
  createOrg,
  createProject,
  createSession,
  createUser,
  setupApi,
  writeCounts,
  type Project,
} from './helpers.ts';

const PASSWORD = 'correct horse battery staple';
let ada: string, bob: string, badHash: string, project: Project;

const api = setupApi(async (pool) => {
  ada = await createUser(pool, 'Ada', 'Ada@Example.test');
  bob = await createUser(pool, 'Bob', 'bob@example.test');
  await createUser(pool, 'No password', 'nopass@example.test');
  badHash = await createUser(pool, 'Bad hash', 'badhash@example.test');
  for (const id of [ada, bob]) {
    await pool.query('update users set password_hash = $1 where id = $2', [await hashPassword(PASSWORD), id]);
  }
  const org = await createOrg(pool);
  await addMember(pool, org, ada, 'member');
  project = await createProject(pool, org, ada);
});

const jsonPost = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  api.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

const login = (email: string, password: string, headers?: Record<string, string>) =>
  jsonPost('/auth/login', { email, password }, headers);

/** The session cookie a response sets: its value and its attributes. */
function sessionCookieOf(response: Response) {
  const header = response.headers.get('set-cookie');
  assert.ok(header, 'no Set-Cookie header');
  const [pair, ...attributes] = header.split(';').map((part) => part.trim());
  const [name, token] = pair.split('=');
  assert.equal(name, 'taskboard_session');
  return { token, attributes };
}

async function viewerWith(token: string) {
  const response = await jsonPost('/graphql', { query: '{ viewer { id } }' }, { cookie: `taskboard_session=${token}` });
  return { status: response.status, viewerId: (await response.json()).data?.viewer.id };
}

/** Whether the sessions table has the session this token names (hashed by Postgres, not the app). */
async function sessionExists(token: string) {
  const { rows } = await api.pool.query<{ n: number }>(
    `select count(*)::int as n from sessions where id = encode(sha256(convert_to($1, 'UTF8')), 'hex')`,
    [token],
  );
  return rows[0].n === 1;
}

const sessionCount = async () =>
  (await api.pool.query<{ n: number }>('select count(*)::int as n from sessions')).rows[0].n;

test('login sets an httpOnly, SameSite=Strict session cookie that the API accepts', async () => {
  const response = await login('ada@example.test', PASSWORD);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('cache-control'), 'no-store');

  const { token, attributes } = sessionCookieOf(response);
  assert.match(token, /^[\w-]{43}$/, '32 random bytes, base64url');
  // No Secure outside production: Safari refuses it on http://localhost.
  assert.deepEqual(attributes.sort(), ['HttpOnly', 'Max-Age=604800', 'Path=/', 'SameSite=Strict']);

  // The database has the token's SHA-256, never the token, and the session ends in 7 days.
  const { rows } = await api.pool.query<{ userId: string; seconds: number }>(
    `select user_id as "userId", extract(epoch from expires_at - now())::int as seconds
     from sessions where id = encode(sha256(convert_to($1, 'UTF8')), 'hex')`,
    [token],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].userId, ada);
  assert.ok(Math.abs(rows[0].seconds - 7 * 24 * 3600) < 60, `expires in ${rows[0].seconds}s`);
  const raw = await api.pool.query('select 1 from sessions where id = $1', [token]);
  assert.equal(raw.rows.length, 0);

  assert.deepEqual(await viewerWith(token), { status: 200, viewerId: ada });
});

test('the email matches whatever its case, and ignores surrounding spaces', async () => {
  const response = await login('  ADA@example.TEST ', PASSWORD);
  assert.equal(response.status, 204);
  assert.deepEqual(await viewerWith(sessionCookieOf(response).token), { status: 200, viewerId: ada });
});

test('a wrong password, an unknown email and a user without a password get the same answer', async () => {
  const before = await sessionCount();
  const answers = [];
  for (const [email, password] of [
    ['ada@example.test', 'wrong password'],
    ['nobody@example.test', PASSWORD],
    ['nopass@example.test', PASSWORD],
  ]) {
    const response = await login(email, password);
    answers.push({
      status: response.status,
      cookie: response.headers.get('set-cookie'),
      contentType: response.headers.get('content-type'),
      body: await response.text(),
    });
  }
  assert.deepEqual(answers[0], {
    status: 401,
    cookie: null,
    contentType: 'application/json',
    body: '{"error":"Wrong email or password."}',
  });
  assert.deepEqual(answers[1], answers[0], 'unknown email');
  assert.deepEqual(answers[2], answers[0], 'user without a password');
  assert.equal(await sessionCount(), before);
});

test('a stored hash whose key is not 32 bytes matches no password', async () => {
  const password = 'any password at all';
  const salt = Buffer.from('salt');
  // These keys decode to 0 bytes, and 0 derived bytes equal 0 stored bytes for any password.
  // The 1-byte key is what this password derives, but 1 password in 256 would derive it too.
  const oneByteKey = scryptSync(password, salt, 1, { N: 1024, r: 8, p: 1 }).toString('base64');
  for (const key of ['=', 'A', '!!!!', oneByteKey]) {
    const stored = `scrypt$1024$8$1$${salt.toString('base64')}$${key}`;
    await api.pool.query('update users set password_hash = $1 where id = $2', [stored, badHash]);
    const response = await login('badhash@example.test', password);
    assert.equal(response.status, 401, `key ${JSON.stringify(key)}`);
    assert.equal(response.headers.get('set-cookie'), null, `key ${JSON.stringify(key)}`);
  }
});

test('login and logout take only a POST with a JSON body', async () => {
  // A form on another site can send these content types without a CORS preflight, so it could
  // log a browser into the attacker's account, or out of its own.
  const form = await api.request('/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ email: 'ada@example.test', password: PASSWORD }).toString(),
  });
  assert.equal(form.status, 415);
  assert.equal(form.headers.get('set-cookie'), null);
  const text = await api.request('/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: JSON.stringify({ email: 'ada@example.test', password: PASSWORD }),
  });
  assert.equal(text.status, 415);

  const token = await createSession(api.pool, ada);
  const formLogout = await api.request('/auth/logout', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: `taskboard_session=${token}` },
  });
  assert.equal(formLogout.status, 415);
  assert.equal((await viewerWith(token)).status, 200, 'the session survives');

  const get = await api.request('/auth/login');
  assert.equal(get.status, 405);
  assert.equal(get.headers.get('allow'), 'POST');

  assert.equal((await jsonPost('/auth/login', { email: 'ada@example.test' })).status, 400);
  const badJson = await api.request('/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"email":',
  });
  assert.equal(badJson.status, 400);
});

test('logout deletes the session and clears the cookie', async () => {
  const { token } = sessionCookieOf(await login('ada@example.test', PASSWORD));
  assert.equal((await viewerWith(token)).status, 200);

  const response = await jsonPost('/auth/logout', {}, { cookie: `taskboard_session=${token}` });
  assert.equal(response.status, 204);
  const cleared = sessionCookieOf(response);
  assert.equal(cleared.token, '');
  assert.ok(cleared.attributes.includes('Max-Age=0'));

  // The row is gone, so a copy of the cookie is dead too.
  assert.equal(await sessionExists(token), false);
  assert.equal((await viewerWith(token)).status, 401);

  assert.equal((await jsonPost('/auth/logout', {})).status, 204, 'logging out without a session');
});

test('login replaces the browser’s previous session and drops the user’s expired ones', async () => {
  const expired = await createSession(api.pool, ada, '-1 minute');
  const { token: first } = sessionCookieOf(await login('ada@example.test', PASSWORD));
  assert.equal(await sessionExists(expired), false);

  // Someone else logs in on the same browser, which still sends Ada's cookie.
  const { token: second } = sessionCookieOf(
    await login('bob@example.test', PASSWORD, { cookie: `taskboard_session=${first}` }),
  );
  assert.notEqual(second, first);
  assert.equal(await sessionExists(first), false);
  assert.deepEqual(await viewerWith(second), { status: 200, viewerId: bob });
});

test('passwords are stored as salted scrypt hashes', async () => {
  const { rows } = await api.pool.query<{ hash: string }>(
    'select password_hash as hash from users where id = any($1)',
    [[ada, bob]],
  );
  const [a, b] = rows.map((row) => row.hash);
  assert.match(a, /^scrypt\$131072\$8\$1\$/);
  assert.notEqual(a, b, 'the same password, each with its own salt');
  assert.ok(!a.includes(PASSWORD) && !b.includes(PASSWORD));
});

test('CSRF: a mutation sent as a form, multipart or text/plain is refused, even with a live session', async () => {
  const cookie = `taskboard_session=${await createSession(api.pool, ada)}`;
  const mutation = `mutation { createTask(input: { projectId: "${project.id}", title: "Forged" }) { id } }`;
  const multipart = new FormData();
  multipart.set('operations', JSON.stringify({ query: mutation }));
  const before = await writeCounts(api.pool);

  const attempts: [string, RequestInit][] = [
    [
      'form',
      {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ query: mutation }).toString(),
      },
    ],
    ['multipart', { method: 'POST', headers: { cookie }, body: multipart }],
    [
      'text/plain',
      {
        method: 'POST',
        headers: { cookie, 'content-type': 'text/plain' },
        body: JSON.stringify({ query: mutation }),
      },
    ],
  ];
  for (const [name, init] of attempts) {
    const response = await api.request('/graphql', init);
    assert.equal(response.status, 403, name);
  }
  assert.deepEqual(await writeCounts(api.pool), before);

  // The same mutation and cookie as JSON go through: it was the content type that was refused.
  const json = await jsonPost('/graphql', { query: mutation }, { cookie });
  assert.equal(json.status, 200);
  assert.equal((await writeCounts(api.pool)).tasks, before.tasks + 1);
});

test('CORS: no other origin is allowed to read answers or pass a preflight', async () => {
  const cookie = `taskboard_session=${await createSession(api.pool, ada)}`;
  const response = await jsonPost(
    '/graphql',
    { query: '{ viewer { id } }' },
    { cookie, origin: 'https://evil.example' },
  );
  assert.equal(response.headers.get('access-control-allow-origin'), null);
  assert.equal(response.headers.get('access-control-allow-credentials'), null);

  const preflight = await api.request('/graphql', {
    method: 'OPTIONS',
    headers: {
      origin: 'https://evil.example',
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type',
    },
  });
  assert.equal(preflight.headers.get('access-control-allow-origin'), null);
  assert.equal(preflight.headers.get('access-control-allow-headers'), null);
});
