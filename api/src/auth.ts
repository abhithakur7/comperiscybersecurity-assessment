/**
 * Login, beyond the brief (docs/ASSUMPTIONS.md #13): email and password, sessions stored in
 * the database, and the session's token in an httpOnly cookie.
 *
 * - POST /auth/login with JSON { email, password }: 204 and a new session cookie, or 401
 *   with the same body whether the email or the password was wrong.
 * - POST /auth/logout: deletes the session and clears the cookie; 204, logged in or not.
 *
 * Both take only application/json. A page on another origin can't send that without a CORS
 * preflight, and the API grants none (cors: false in app.ts), so another site can't log a
 * browser in or out. They are HTTP routes rather than GraphQL mutations, so GraphQL keeps
 * refusing every request without a session before any resolver runs (context.ts).
 */
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, lte, or, sql } from 'drizzle-orm';
import type { Plugin } from 'graphql-yoga';
import { hashPassword, verifyPassword } from '../../db/password.ts';
import { sessions, users } from '../../db/schema.ts';
import type { Db } from './app.ts';

/**
 * Named for the app: a browser sends a host's cookies to every port on it, so a plain `session`
 * set by another app on localhost would overwrite this one.
 */
export const SESSION_COOKIE = 'taskboard_session';
/** A session ends this long after login; using it doesn't extend it. */
const SESSION_DAYS = 7;

/** A session's id in the database: the SHA-256 of its token, so stored ids can't be used as cookies. */
export const sessionId = (token: string) => createHash('sha256').update(token).digest('hex');

/** The session token from the request's Cookie header, if there is one. */
export function readSessionToken(request: Request): string | undefined {
  for (const pair of request.headers.get('cookie')?.split(';') ?? []) {
    const eq = pair.indexOf('=');
    if (eq !== -1 && pair.slice(0, eq).trim() === SESSION_COOKIE) return pair.slice(eq + 1).trim() || undefined;
  }
  return undefined;
}

function sessionCookie(token: string, maxAgeSeconds: number): string {
  const attributes = [
    `${SESSION_COOKIE}=${token}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
  ];
  // Safari refuses Secure cookies on http://localhost, where the board runs in development.
  if (process.env.NODE_ENV === 'production') attributes.push('Secure');
  return attributes.join('; ');
}

const WRONG_LOGIN = 'Wrong email or password.';

/**
 * An unknown email (or a user without a password) is checked against this hash of a random
 * password, so the answer takes as long as for a wrong password and timing doesn't reveal
 * which emails have accounts. Started when the app is built (useAuthRoutes), so even the first
 * login doesn't wait for it.
 */
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword(randomBytes(32).toString('base64url')));

async function login(db: Db, request: Request): Promise<Response> {
  const body = await request.json().catch(() => undefined);
  const email = typeof body?.email === 'string' ? body.email.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!email || !password) return json(400, { error: 'Send a JSON body with an email and a password.' });

  // Case-insensitive, on the users_email_lower_key index.
  const [user] = await db
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(sql`lower(${users.email}) = lower(${email})`);
  const matches = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash()));
  if (!user?.passwordHash || !matches) return json(401, { error: WRONG_LOGIN });

  // Always a new token, never one the browser sent. The browser's previous session, if it had
  // one, and the user's expired sessions go.
  const previous = readSessionToken(request);
  await db
    .delete(sessions)
    .where(
      or(
        previous ? eq(sessions.id, sessionId(previous)) : undefined,
        and(eq(sessions.userId, user.id), lte(sessions.expiresAt, sql`now()`)),
      ),
    );
  const token = randomBytes(32).toString('base64url');
  await db.insert(sessions).values({
    id: sessionId(token),
    userId: user.id,
    expiresAt: sql`now() + make_interval(days => ${SESSION_DAYS})`,
  });
  return noContent(sessionCookie(token, SESSION_DAYS * 24 * 60 * 60));
}

async function logout(db: Db, request: Request): Promise<Response> {
  const token = readSessionToken(request);
  if (token) await db.delete(sessions).where(eq(sessions.id, sessionId(token)));
  return noContent(sessionCookie('', 0));
}

const routes: Record<string, (db: Db, request: Request) => Promise<Response>> = {
  '/auth/login': login,
  '/auth/logout': logout,
};

/** Serves the /auth routes inside the Yoga app, so the tests reach them with yoga.fetch() too. */
export function useAuthRoutes(db: Db): Plugin {
  void getDummyHash();
  return {
    async onRequest({ url, request, endResponse }) {
      const route = routes[url.pathname];
      if (!route) return;
      if (request.method !== 'POST') {
        return endResponse(json(405, { error: 'Use POST.' }, { allow: 'POST' }));
      }
      // Parsed as Yoga parses it (graphql-yoga request-parser/utils.js).
      const mediaType = request.headers.get('content-type')?.split(',')[0]?.split(';')[0]?.trim().toLowerCase();
      if (mediaType !== 'application/json') {
        return endResponse(json(415, { error: 'Send application/json.' }));
      }
      try {
        endResponse(await route(db, request));
      } catch (error) {
        // An error thrown from onRequest would crash node:http, so answer it here, without details.
        console.error(error);
        endResponse(json(500, { error: 'Unexpected error.' }));
      }
    },
  };
}

function json(status: number, body: object, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } });
}

function noContent(setCookie: string): Response {
  return new Response(null, { status: 204, headers: { 'set-cookie': setCookie, 'cache-control': 'no-store' } });
}
