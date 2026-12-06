 ▐▛███▛█   Claude Code v2.1.337
▝▜██████▀  Opus 5.5 · Claude Max
 ▝▝   ▝▝   ~/Desktop/Projects/comperiscybersecurity-assessment


❯ /clear                                                                        

❯ plan real login, replacing the x-user-id stub. this goes beyond the brief,    
  approved                                                                      
                                                                                
  1. email + password, hashed, seeded users get dev passwords listed in the     
  readme                                                                        
  2. sessions in an httpOnly cookie, tell me db sessions vs signed cookie and   
  the tradeoff before choosing                                                  
  3. x-user-id must be gone from the real request path, tests shouldn't need a  
  backdoor that could be turned on in the app                                   
  4. check csrf protection with yoga                                            
  5. same error for wrong email or wrong password                               
  6. login page and logout on the board, the dev user switcher goes             
  7. update the tests, ASSUMPTIONS and readmes                                  

⏺ Bash(cat ~/.claude/projects/-Users-autumnleaf-Desktop-Projects-comperiscyberse
      curity-assessment/memory/*.md && echo ---- && git ls-files | grep -v -E
      '^(pnpm-lock|.*…)
  ⎿  - [Assessment transcript](assessment-transcript.md) — all AI work in C
     laude Code in this repo; user exports transcript each session
     - [Prose from user bullets](prose-from-user-bullets.md) — Claude write
     … +290 lines (ctrl+o to expand)

⏺ Bash(for f in api/src/context.ts api/src/app.ts api/src/server.ts
      api/package.json api/test/helpers.ts web/src/apollo.ts web/src/devUsers.ts
      web/src/App.tsx web/src/…)
  ⎿  ===== api/src/context.ts
          1  /**
          2   * Per-request context: who is calling, which organizations
     they
     … +653 lines (ctrl+o to expand)

  Searched for 2 patterns, read 1 file (ctrl+o to expand)

⏺ Bash(sed -n 70,100p db/schema.ts; echo ----; sed -n 100,160p
      api/test/authorization.test.ts; echo ----; sed -n 1,40p
      web/src/components/states.tsx; echo ----; sed -n…)
  ⎿    timestamp({ withTimezone: true })
         .notNull()
         .defaultNow()
     … +131 lines (ctrl+o to expand)

  Read 1 file (ctrl+o to expand)

⏺ Bash(Y=$(cd api && node -e
      "console.log(require.resolve('graphql-yoga/package.json'))" 2>/dev/null ||
      find node_modules/.pnpm -maxdepth 1 -name 'graphql-yoga@*' | he…)
  ⎿  /Users/autumnleaf/Desktop/Projects/comperiscybersecurity-assessment/no
     de_modules/.pnpm/graphql-yoga@6.1.1_graphql@17.1.0/node_modules/graphq
     l-yoga/package.json
     … +50 lines (ctrl+o to expand)

⏺ I'm reading the API's auth stub, the tests and the board to see what login
  would change. Next I'm checking which request formats Yoga 6.1.1 accepts,
  since that decides the CSRF answer.

⏺ Bash(cd
      /Users/autumnleaf/Desktop/Projects/comperiscybersecurity-assessment/node_m
      odules/.pnpm/graphql-yoga@6.1.1_graphql@17.1.0/node_modules/graphql-yoga
      && ls; ls…)
  ⎿  LICENSE
     README.md
     cjs
     … +234 lines (ctrl+o to expand)

⏺ Bash(sed -n 100,230p esm/server.js; echo ====; cat
      esm/plugins/request-validation/use-prevent-mutation-via-get.js | sed -n
      1,60p)
  ⎿                      maskError: (error, message, _isDev, context) => {
                             if (maskedErrorSet.has(error)) {
                                 return error;
     … +189 lines (ctrl+o to expand)

⏺ Yoga's CORS is on unless cors: false. Checking what its default actually
  allows, since that matters once there's a cookie.

⏺ Bash(cd /Users/autumnleaf/Desktop/Projects/comperiscybersecurity-assessment/no
      de_modules/.pnpm && ls | grep -E '^@whatwg-node\+server@'; S=$(ls -d
      @whatwg-node+serve…)
  ⎿  @whatwg-node+server@0.13.3
       "version": "0.13.3",
     import { handleMaybePromise } from '@whatwg-node/promise-helpers';
     … +121 lines (ctrl+o to expand)

⏺ Yoga 6.1.1 has no CSRF guard of its own and allows cross-origin credentialed
  requests from any origin by default. I'm checking the published CSRF plugin
  package next, since it isn't installed. · summary

⏺ Bash(cd /private/tmp/claude-501/s/183473838770/scratchpad && pnpm view
      @graphql-yoga/plugin-csrf-prevention version peerDependencies dependencies
      dist.tarball time.m…)
  ⎿  version = '4.1.1'
     peerDependencies = {"graphql":"^16.0.0 || ^17.0.0","graphql-yoga":"^6.
     1.1"}
     … +4 lines (ctrl+o to expand)
  ⎿  Shell cwd was reset to 
     /Users/autumnleaf/Desktop/Projects/comperiscybersecurity-assessment

⏺ Bash(D=/private/tmp/claude-501/s/183473838770/scratchpad/csrf-plugin-4.1.1 &&
      mkdir -p $D && curl -sSL
      https://registry.npmjs.org/@graphql-yoga/plugin-csrf-preventio…)
  ⎿  LICENSE
     cjs
     esm
     … +77 lines (ctrl+o to expand)

⏺ The official CSRF plugin (v4.1.1) works with graphql-yoga ^6.1.1 and graphql
  17, letting through requests with non-simple content types or custom headers.
  Next I'll check the query-count test, the board's viewer query, and the
  migration naming. · summary

⏺ Bash(sed -n 55,95p api/test/batching.test.ts; echo ----; grep -n -A12
      'VIEWER_PROJECTS' web/src/graphql/operations.ts | head -25; echo ----; cat
      drizzle.config.ts; c…)
  ⎿              creator { name }
                 labels { name }
                 project { name }
     … +96 lines (ctrl+o to expand)

⏺ Plan: real login in place of the x-user-id stub

  Nothing has been edited yet. Before I start, you need to pick the session
  store (section 2). I also need an answer on your 2.2 wording (question 2 at
  the end).

  1. What I checked in the installed code

  - Yoga 6.1.1 has no CSRF protection of its own. Its only related check is
    refusing mutations sent as GET requests (405). Besides JSON, it also accepts
    POST bodies sent as application/x-www-form-urlencoded and
    multipart/form-data. A plain HTML form on another site can send either kind
    without the browser's CORS pre-check (the "preflight").
  - Yoga's default CORS lets any site read responses with the user's cookies.
    Unless you set cors: false, it echoes back whatever Origin the request sent
    and adds Access-Control-Allow-Credentials: true. This is in
    @whatwg-node/server 0.13.3, useCors.js. With the header stub that didn't
    matter; once a cookie logs you in, it does.
  - Yoga's CSRF plugin is a separate package:
    @graphql-yoga/plugin-csrf-prevention 4.1.1. It works with graphql-yoga
    ^6.1.1 and graphql ^17, and has no dependencies of its own. I read its
    source from the published package. It refuses form, multipart, text/plain
    and content-type-less requests unless they carry an x-graphql-yoga-csrf
    header. JSON requests pass, because the browser has to run the CORS
    pre-check before sending them.

  2. Sessions: stored in the database vs a signed cookie

  What the cookie holds
  Database sessions: A random 256-bit token; the database stores only its
    SHA-256 hash
  Signed cookie: User id, expiry time and a signature
  ────────────────────────────────────────
  Logout
  Database sessions: Deletes the row, so the cookie stops working everywhere,
    including copies
  Signed cookie: Only clears the browser's copy; a copied cookie keeps working
    until it expires
  ────────────────────────────────────────
  Cutting off a user
  Database sessions: Delete their rows
  Signed cookie: Needs a deny list or a per-user version number, which is
    stored state again
  ────────────────────────────────────────
  Cost per request
  Database sessions: None extra: it joins the query createContext already runs
    for the user and their memberships. The batching test stays at 5 queries.
  Signed cookie: Skips a lookup, but the API reads memberships on every
    request anyway, so nothing is saved
  ────────────────────────────────────────
  Secret to manage
  Database sessions: None
  Signed cookie: A SESSION_SECRET. If it leaks, anyone can forge a session for
    any user. Changing it logs everyone out.
  ────────────────────────────────────────
  Schema change
  Database sessions: New sessions table; expired rows pile up until cleaned
  Signed cookie: None
  ────────────────────────────────────────
  Tests
  Database sessions: Insert a session row with SQL and send the cookie
  Signed cookie: Sign a cookie with the test secret

  I recommend database sessions. The usual reason to pick a signed cookie is
  skipping the database, and this API can't skip it: roles have to be read fresh
  on every request. Without that benefit, only the downsides remain, the
  biggest being a logout that doesn't really end the session.

  3. Design

  - Login and logout are plain HTTP routes, not GraphQL mutations:
    - POST /auth/login takes a JSON { email, password }; POST /auth/logout ends
      the session.
    - A Yoga plugin in the same app serves both, so the tests still call
      yoga.fetch().
    - GraphQL keeps its current rule: no session means a 401 before any resolver
      runs.
    - A login mutation would mean letting logged-out requests into GraphQL and
      checking every other field for a user.
  - Passwords:
    - Hashed with scrypt from node:crypto, using OWASP's recommended settings,
      so no new dependency.
    - Stored as scrypt$N$r$p$salt$hash, so the cost can be raised later.
    - I didn't pick Node's built-in argon2: it's experimental and needs Node
      24.7, while api/ declares Node ≥ 22.18.
    - users.password_hash can be null; a user without one can't log in.
  - Same error for wrong email or wrong password:
    - An unknown email, a wrong password and a user with no password all get 401
      {"error":"Wrong email or password."}.
    - An unknown email is still checked against a dummy hash, so the response
      time doesn't give it away either.
    - Emails match regardless of case, using the existing lower(email) index.
  - Session lifetime:
    - A session lasts 7 days from login and isn't extended by use.
    - Login always issues a new token. It also deletes the token the browser
      sent, if any, and that user's expired sessions.
    - Logout deletes the row and clears the cookie.
  - Cookie:
    - session=<token>; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800.
    - Secure is added only when NODE_ENV=production, because Safari refuses
      Secure cookies on http://localhost.
    - SameSite=Strict costs the board nothing: the page itself needs no login,
      and its own calls to /graphql come from the same site.
  - CSRF protection, in three layers:
    a. SameSite=Strict: requests started by other sites carry no cookie.
    b. cors: false: the board reaches the API through the Vite proxy on its own
       origin, so it needs no CORS, and no other origin can read responses or
       pass the pre-check.
    c. Yoga's CSRF plugin covers what SameSite can't. Every localhost port, and
       any sibling subdomain, counts as the same site, so SameSite doesn't block
       them.

    Also, /auth/* accept only application/json (415 otherwise), so another site
    can't log you in or out with a form.
  - No backdoor:
    - x-user-id is removed from the API; the session cookie is the only way in.
    - The test helper writes a session row into its throwaway test database with
      plain SQL, then sends the real cookie. Every test request goes through
      the same lookup the board's requests do.
    - There's no test mode or environment flag in the app.
    - One test checks that a valid user id sent in x-user-id without a cookie
      gets a 401.
  - Board:
    - A login page with email, password and an error message.
    - Each login gets a fresh Apollo client, so an empty cache, as each dev user
      gets now.
    - The top bar shows the user's name and "Log out" where the switcher was.
    - Any UNAUTHENTICATED response (expired session, logout in another tab)
      returns to the login page.
  - Seed: all six users get the dev password taskboard-dev. Their emails already
    exist (ada@example.test and so on). The seed prints emails and the password
    instead of ids.

  4. Files, in four commits

  1. Database
  - db/schema.ts:
    - users.passwordHash, which can be null.
    - A sessions table: the id is the token hash; userId points to users and is
      deleted with the user; createdAt; expiresAt; an index on userId.
  - db/migrations/0002_login.sql, its snapshot and the journal: generated by
    pnpm db:generate, not written by hand. 0000 and 0001 aren't touched.
  - db/password.ts (new): hashing and checking passwords. It lives in db/
    because the seed needs it, and api/ already imports from db/.
  - db/seed.ts: the password hashes, the new printed output, the header comment.

  2. API and tests
  - api/package.json: add @graphql-yoga/plugin-csrf-prevention 4.1.1.
  - api/src/auth.ts (new): tokens, reading and writing the cookie, the /auth/*
    plugin and its JSON-only check.
  - api/src/context.ts: the cookie leads to one query (session, user and
    memberships, unexpired sessions only); x-user-id is gone.
  - api/src/app.ts: cors: false, the CSRF plugin and the auth plugin.
  - api/src/server.ts, api/schema.graphql: only the comments that mention the
    header.
  - api/test/helpers.ts:
    - gql(userId, …) keeps its signature, so its ~56 call sites don't change; it
      now sends a cookie for a session created with SQL, and null sends none.
    - New: a raw request helper for /auth/* and a setPassword fixture.
  - api/test/authorization.test.ts: the 401 test now covers no cookie, a garbage
    cookie, an unknown token, an expired session, and x-user-id on its own.
  - api/test/auth.test.ts (new) checks that:
    - login sets the cookie with those attributes, and the cookie works on
      /graphql;
    - the three login failures return identical status and body;
    - email case doesn't matter;
    - after logout the old cookie gets a 401;
    - the stored hash isn't the password, and two users with the same password
      get different hashes;
    - a form or multipart mutation sent with a valid cookie is refused and
      writes nothing;
    - a form-encoded login gets a 415;
    - a request from another Origin gets no Access-Control-Allow-* headers.
  - batching.test.ts doesn't change. It still expects 5 queries, which confirms
    the session lookup adds none.

  3. Board
  - web/src/components/LoginPage.tsx (new).
  - web/src/App.tsx: the logged-in or logged-out state, one client per login,
    the name and "Log out".
  - web/src/apollo.ts: no header; an error link that returns to the login page.
  - web/src/devUsers.ts: deleted.
  - states.tsx: the UNAUTHENTICATED text.
  - styles.css: the login page, and the .dev-user rules removed.
  - vite.config.ts: proxy /auth as well as /graphql.

  4. Docs
  - docs/ASSUMPTIONS.md: a new #13 recording login as beyond the brief and
    approved, with the session, cookie, CSRF and scrypt choices and their
    reasons. It replaces the two stub lines (the login stub and the dev user
    switcher).
  - api/README.md: "Run it" with the seeded emails and password, and curl with a
    cookie jar; the file and test tables; known limits; a "Beyond the brief:
    login" section.
  - web/README.md: "Run it" with login, the file table, and a "Beyond the brief:
    login" section with the browser checks. I'll re-run the older "Checked"
    lines that mention dev users, and say "each seeded user" instead.

  5. Checks before each commit

  - pnpm typecheck, pnpm test:api, pnpm test:db and pnpm schema:check pass.
  - Searching api/src, web/src and db for x-user-id finds nothing.
  - I'll break the code on purpose, as the API README did for the earlier tests,
    and confirm the tests fail in each case:
    - the expiry condition removed;
    - the CSRF plugin removed;
    - Yoga's default CORS back on;
    - different errors for a wrong email and a wrong password.
  - In the browser:
    - log in as Ada, Ben and Eli (Eli should get a read-only board);
    - a wrong password;
    - logging out and then pressing Back;
    - deleting a session in the database while the board is open.

  6. Not changing

  - docs/TECHNICAL.md:245 will still say "Login is a dev-only stub". It's frozen
    as v1 under ASSUMPTIONS #5, so the new #13 will say login came after v1.
    part1/schema.graphql stays frozen too.
  - Not building: rate limiting or lockout on login attempts, sign-up, password
    reset, or "log out everywhere". They'll be listed as known limits unless you
    want any of them built.

  Questions

  1. Database sessions (my recommendation) or a signed cookie?
  2. In web/README.md, the graded 2.2 explanation says "One Apollo client per
     dev user…" and "App owns the dev user and its client". Both will be wrong
     after this change, and they're your words. Do you want to give me
     replacement wording, or should I leave those sentences as they are and
     point out the change in the login section?

✻ Cooked for 6m 7s · done 1:17 PM

❯ 1 database sessions. 2 change those to "one apollo client per login, so       
  logging in as someone else never shows the last user's cached tasks" and "App 
  owns the session and its client". also confirm scrypt's maxmem is set for     
  the owasp params and note the memory cost next to the no rate limiting limit. 
  go ahead, commit after each of the 4 steps                                    

⏺ Starting with a memory note for the decisions, then step 1 (database).

  Wrote 1 memory (ctrl+o to expand)

⏺ Bash(cd ~/.claude/projects/-Users-autumnleaf-Desktop-Projects-comperiscybersec
      urity-assessment/memory && printf '%s\n' '- [Login scope](login-scope.md)
      — approved be…)
  ⎿  **Why:** CLAUDE.md requires the user's OK for anything beyond the brie
     f; these were explicitly approved.
     … +17 lines (ctrl+o to expand)
  ⎿  Shell cwd was reset to 
     /Users/autumnleaf/Desktop/Projects/comperiscybersecurity-assessment

⏺ Now confirming scrypt's memory limit with the OWASP settings, against the
  installed Node and its type definitions.

⏺ Bash(T=$(find node_modules/.pnpm -path
      '*@types+node@*/node_modules/@types/node/crypto.d.ts' | head -1); echo $T;
      grep -n -E 'function scrypt|interface ScryptOptions…)  ⎿  node_modules/.pnpm/@types+node@26.6.11/node_modules/@types/node/crypto
     .d.ts
     1965-        cost?: number | undefined;
     … +15 lines (ctrl+o to expand)

⏺ Scrypt was refused at Node's default 32 MiB limit and at exactly 128 MiB, but
  129 MiB works, with each hash taking about 250 ms. I'm setting the limit to
  256 MiB explicitly, then moving on to the schema. · summary

⏺ Bash(sed -n 1,69p db/schema.ts; echo ...; grep -n -E
      "index\(|onDelete|references\(\(\) => users" db/schema.ts | head -20; sed
      -n 120,175p db/schema.ts)
  ⎿  /**
      * Task 1.1: data model v1 (Drizzle ORM, PostgreSQL 18).
      *
     … +143 lines (ctrl+o to expand)

⏺ The sessions table goes right after users in the schema, and I'm checking
  drizzle-kit's naming options and confirming there are no pending schema
  changes. · summary

⏺ Bash(pnpm exec drizzle-kit generate --help 2>&1 | head -30; ls .env && docker
      compose ps --format '{{.Service}} {{.State}}')
  ⎿  Usage:
       drizzle-kit generate [flags]
     … +17 lines (ctrl+o to expand)

⏺ Now the schema edit: a password column on users and the new sessions table.

⏺ Update(db/schema.ts)
  ⎿  Added 21 lines
       84      email: text().notNull(),
       85      name: text().notNull(),
       86      avatarUrl: text(),
       87 +    /** Migration 0002 (login). scrypt, in the format db/passw
          +ord.ts writes. Null: the user can't log in. */                
       88 +    passwordHash: text(),                                     
       89      createdAt: createdAt(),
       90      updatedAt: updatedAt(),
       91    },
       92    (t) => [uniqueIndex('users_email_lower_key').on(sql`lower(${
           t.email})`)],
       93  );
       94 
       95 +/**                                                           
       96 + * Migration 0002 (login, beyond the brief: docs/ASSUMPTIONS.m
          +d #13). One row per logged-in                                 
       97 + * browser. Global like users, not per organization. `id` is t
          +he SHA-256 of the token in the                                
       98 + * session cookie, so a copy of this table can't be turned bac
          +k into cookies.                                               
       99 + */                                                           
      100 +export const sessions = pgTable(                              
      101 +  'sessions',                                                 
      102 +  {                                                           
      103 +    id: text().primaryKey(),                                  
      104 +    userId: uuid()                                            
      105 +      .notNull()                                              
      106 +      .references(() => users.id, { onDelete: 'cascade' }),   
      107 +    createdAt: createdAt(),                                   
      108 +    /** Fixed at login; using the session doesn't extend it. *
          +/                                                             
      109 +    expiresAt: timestamp({ withTimezone: true }).notNull(),   
      110 +  },                                                          
      111 +  (t) => [index('sessions_user_idx').on(t.userId)], // a user'
          +s sessions: cleanup at login, cascade on delete               
      112 +);                                                            
      113 +                                                              
      114  /** The tenant. "Workspace" in the brief means the same thing 
           (see docs/ASSUMPTIONS.md). */
      115  export const organizations = pgTable('organizations', {
      116    id: id(),

⏺ Bash(pnpm db:generate --name login 2>&1 | tail -15 && echo ---- && cat
      db/migrations/0002_login.sql && echo && git status --short)
  ⎿  12 tables
     labels 6 columns 1 indexes 1 fks
     organization_members 5 columns 1 indexes 2 fks
     … +27 lines (ctrl+o to expand)
  ⎿  Created db/migrations/0002_login.sql +10
       1 +CREATE TABLE "sessions" (                                      
       2 +        "id" text PRIMARY KEY NOT NULL,                        
       3 +        "user_id" uuid NOT NULL,                               
       4 +        "created_at" timestamp with time zone DEFAULT now() NOT
         + NULL,                                                         
       5 +        "expires_at" timestamp with time zone NOT NULL         
       6 +);                                                             
       7 +--> statement-breakpoint                                       
       8 +ALTER TABLE "users" ADD COLUMN "password_hash" text;--> stateme
         +nt-breakpoint                                                  
       9 +ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_i
         +d_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
         + ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
      10 +CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("us
         +er_id");                                                       
  ⎿  Updated db/migrations/meta/_journal.json +7
      15        "when": 1796528746823,
      16        "tag": "0001_fix_first",
      17        "breakpoints": true
      18 +    },                                                         
      19 +    {                                                          
      20 +      "idx": 2,                                                
      21 +      "version": "7",                                          
      22 +      "when": 1796543377204,                                   
      23 +      "tag": "0002_login",                                     
      24 +      "breakpoints": true                                      
      25      }
      26    ]
      27  }
  ⎿  … +1 file changed
     db/migrations/meta/0002_snapshot.json

⏺ The generated migration contains only the new table, the new column, the
  foreign key and the index, with nothing else from earlier migrations. Next,
  db/password.ts:

⏺ Write(db/password.ts)
  ⎿  Wrote 45 lines to db/password.ts
       1 /**
       2  * Password hashes for users.password_hash (migration 0002, logi
         n: docs/ASSUMPTIONS.md #13).
       3  * Used by the API to log in and by the seed.
       4  *
       5  * scrypt from node:crypto with OWASP's parameters: N = 2^17, r 
         = 8, p = 1, a 16-byte random
       6  * salt and a 32-byte key. Each hash carries its own parameters
         (`scrypt$N$r$p$salt$key`, salt
       7  * and key in base64), so the cost can be raised later and older
     … +39 lines (~2 KB) (ctrl+o to expand)

⏺ Bash(sed -n 95,101p db/seed.ts && grep -n "^import\|^const client\|USERS = {"
      db/seed.ts)
  ⎿  try {
       await client.query('begin');
       for (const user of Object.values(USERS)) {
     … +11 lines (ctrl+o to expand)

⏺ verifyPassword claims to return false for any malformed stored value, but
  non-numeric parameters would make scrypt throw. I'll make it actually return
  false:

⏺ Update(db/password.ts)
  ⎿  Added 5 lines, removed 2 lines
      38  /** False for a wrong password and for a stored value that isn'
          t a hash in this format. */
      39  export async function verifyPassword(password: string, stored: 
          string): Promise<boolean> {
      40    const [scheme, n, r, p, salt, key, ...rest] = stored.split('$
          ');
      41 -  if (scheme !== 'scrypt' || rest.length > 0 || !salt || !key) 
         -return false;                                                  
      41 +  const params = [n, r, p].map(Number);                        
      42 +  if (scheme !== 'scrypt' || rest.length > 0 || !salt || !key |
         +| !params.every((x) => Number.isSafeInteger(x) && x > 0)) {    
      43 +    return false;                                              
      44 +  }                                                            
      45    const expected = Buffer.from(key, 'base64');
      43 -  const actual = await derive(password, Buffer.from(salt, 'base
         -64'), Number(n), Number(r), Number(p), expected.length);       
      46 +  const actual = await derive(password, Buffer.from(salt, 'base
         +64'), params[0], params[1], params[2], expected.length);       
      47    return timingSafeEqual(actual, expected);
      48  }

⏺ Bash(python3 - <<'EOF'
      import re…)
  ⎿  diff --git a/db/seed.ts b/db/seed.ts
     index ada8eae..8a177fa 100644
     --- a/db/seed.ts
     … +62 lines (ctrl+o to expand)
  ⎿  Updated db/seed.ts +19 -6
      1  /**
      2   * Dev seed for the Task Board: two organizations, four projects
         , about 300 tasks.
      3   *
      4 - * Users have fixed ids, so they can be sent as the x-user-id he
        -ader (the dev login stub).                                      
      4 + * Every user logs in with their first name @example.test and th
        +e dev password below                                            
      5 + * (listed in the READMEs; dev only). Users keep fixed ids, so t
        +he data is the same on every run.                               
      6   * Ada belongs to both organizations and Ben only to Acme: the s
         etup R2 is about
      7   * (docs/migration-0001.md §3). As Ben, Ada's assignedTasks show
         s only her Acme tasks.
      8   *
     ...
      15   */
      16  import { existsSync } from 'node:fs';
      17  import pg from 'pg';
      18 +import { hashPassword } from './password.ts';                  
      19 
      20  if (existsSync('.env')) process.loadEnvFile('.env');
      21  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is
           not set. Copy .env.example to .env.');
      22 
      23 +/** Dev only, shared by every seeded user. */                  
      24 +const DEV_PASSWORD = 'taskboard-dev';                          
      25 +const emailOf = (user: { name: string }) => `${user.name.split(
         +' ')[0].toLowerCase()}@example.test`;                          
      26 +                                                               
      27  const USERS = {
      28    ada: { id: '01970000-0000-7000-8000-00000000000a', name: 'Ada
           Okafor' },
      29    ben: { id: '01970000-0000-7000-8000-00000000000b', name: 'Ben
           Halvorsen' },
     ...
       98    throw new Error('The database already has data. Run `pnpm db
           :reset` first.');
       99  }
      100 
      101 +// Each user gets their own salt, so the six hashes differ alt
          +hough the password is the same.                               
      102 +const passwordHashes = await Promise.all(Object.values(USERS).
          +map(() => hashPassword(DEV_PASSWORD)));                       
      103 +                                                              
      104  try {
      105    await client.query('begin');
       97 -  for (const user of Object.values(USERS)) {                  
       98 -    const email = `${user.name.split(' ')[0].toLowerCase()}@ex
          -ample.test`;                                                  
       99 -    await client.query('insert into users (id, email, name) va
          -lues ($1, $2, $3)', [user.id, email, user.name]);             
      106 +  for (const [i, user] of Object.values(USERS).entries()) {   
      107 +    await client.query('insert into users (id, email, name, pa
          +ssword_hash) values ($1, $2, $3, $4)', [                      
      108 +      user.id,                                                
      109 +      emailOf(user),                                          
      110 +      user.name,                                              
     … +17 lines (ctrl+o to expand)

⏺ The seed's random data and password salts now come from seeded and crypto
  sources, so generated tasks match the earlier output. Next I'm verifying step
  1: reset, migrate, seed, check the hashes, and run the existing tests. 
  · summary

⏺ Bash(pnpm typecheck 2>&1 | tail -5 && pnpm db:check 2>&1 | tail -2 && pnpm
      db:reset 2>&1 | tail -3 && time pnpm db:seed 2>&1 | tail -8)
  ⎿  $ tsc && pnpm --filter api typecheck && pnpm --filter web typecheck
     db/seed.ts(18,30): error TS5097: An import path can only end with a '.
     ts' extension when 'allowImportingTsExtensions' is enabled.
     … +14 lines (ctrl+o to expand)
  ⎿  (timeout 5m)

⏺ The seed works: 298 tasks as before, and hashing took about a second. The root
  tsc refuses the .ts import, though. Checking how the root tsconfig differs
  from api/:

  Searched for 1 pattern (ctrl+o to expand)

⏺ The root tsconfig needs the same .ts flag that api/ already sets so the seed
  can run, which is a one-line change to a file outside the plan. I'm making
  that edit next. · summary

⏺ Update(tsconfig.json)
  ⎿  Added 2 lines
       6      "strict": true,
       7      "noEmit": true,
       8      "skipLibCheck": true,
       9 +    // Node runs db/seed.ts directly, so its relative imports k
         +eep their .ts extension.                                       
      10 +    "allowImportingTsExtensions": true,                        
      11      "types": ["node"]
      12    },
      13    "include": ["db/**/*.ts", "drizzle.config.ts"]

⏺ Bash(pnpm typecheck 2>&1 | tail -3 && docker compose exec -T db psql -U
      postgres -d taskboard -At -c "select email, left(password_hash, 22) ||
      '…', length(password_h…)
  ⎿  Error: Exit code 1
     $ tsc && pnpm --filter api typecheck && pnpm --filter web typecheck
     $ tsc
     $ tsc
     ada@example.test|scrypt$131072$8$1$lTaf…|87
     ben@example.test|scrypt$131072$8$1$t9hM…|87
     chen@example.test|scrypt$131072$8$1$frl9…|87
     dana@example.test|scrypt$131072$8$1$qXjs…|87
     eli@example.test|scrypt$131072$8$1$/7pE…|87
     fay@example.test|scrypt$131072$8$1$khsA…|87
     … +19 lines (ctrl+o to expand)

⏺ Typecheck passes. My throwaway script couldn't find pg from the scratchpad
  folder, so I'll run the check from the repo instead:

⏺ Bash(node --input-type=module -e "
      import pg from 'pg';…)
  ⎿  distinct hashes: 6 of 6
     ada@example.test right: true wrong: false
     ben@example.test right: true wrong: false
     … +5 lines (ctrl+o to expand)
  ⎿  (timeout 2m)

⏺ All six hashes differ, each accepts the dev password, a near-miss password is
  rejected, and malformed values return false. Running the existing test suites
  on the new migration:

⏺ Bash(pnpm test:db 2>&1 | grep -E '^# (tests|pass|fail)' ; pnpm test:api 2>&1 |
      grep -E '^# (tests|pass|fail)'; git status --short)
  ⎿   M db/migrations/meta/_journal.json
      M db/schema.ts
      M db/seed.ts
     … +4 lines (ctrl+o to expand)

⏺ Bash(pnpm test:db 2>&1 | tail -12; echo =====; pnpm test:api 2>&1 | tail -12)
  ⎿  ✔ transferring ownership in one transaction works when the promotion c
     omes first (18.4375ms)
     ✔ deleting an organization still cascades to its owners (14.380625ms)
     … +27 lines (ctrl+o to expand)
⏺ Database tests 8/8 and API tests 35/35 pass. Committing step 1.

⏺ Bash(git log -3 --format='%s%n%b---' && git add db/schema.ts db/password.ts
      db/seed.ts db/migrations/0002_login.sql
      db/migrations/meta/0002_snapshot.json db/migratio…)
  ⎿  Add session 7 transcript (mutations and board actions)
     ---
     Docs: task mutations and board editing (beyond the brief)
     … +46 lines (ctrl+o to expand)

⏺ Committed as 15bd8ab. The commit message claims the generated data is
  unchanged, which should hold since the salts don't touch the seed's PRNG, but
  I'm checking that against the previous seed before moving on. · summary

⏺ Bash(FOO=from-env node --input-type=module -e "import {writeFileSync} from
      'node:fs'; writeFileSync('/private/tmp/claude-501/s/183473838770/scratchpa
      d/t.env','FOO=fr…)
  ⎿  FOO = from-env

⏺ Bash(set -e
      PSQL="docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -q"…)
  ⎿  (eval):5: command not found: docker compose exec -T db psql -U postgre
     s -v ON_ERROR_STOP=1 -q
     (eval):6: command not found: docker compose exec -T db psql -U postgre
     … +73 lines (ctrl+o to expand)

⏺ My shell variable didn't split into words under zsh, so nothing ran. Retrying
  with a shell function:

⏺ Bash(ls db/zz-seed-old.ts 2>/dev/null; git status --short;
      psqlc() { docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 -q
      "$@"; }…)
  ⎿  NOTICE:  database "seedcheck_old" does not exist, skipping
     NOTICE:  database "seedcheck_new" does not exist, skipping
     Seeded 2 organizations and 298 tasks. Send one of these as x-user-id:
     … +4 lines (ctrl+o to expand)

⏺ The task data checks out unchanged across all 298 tasks, and the throwaway
  databases are cleared with the tree clean. I'm installing the CSRF plugin next
  and checking its hooks against the installed types. · summary

⏺ Bash(pnpm --filter api add @graphql-yoga/plugin-csrf-prevention@^4.1.1 2>&1 |
      tail -4 && grep -n csrf api/package.json && P=$(find node_modules/.pnpm
      -maxdepth 1 -na…)
  ⎿  [WARN] 2 deprecated subdependencies found: @esbuild-kit/core-utils@3.3
     .2, @esbuild-kit/esm-loader@2.6.5
     Progress: resolved 252, reused 0, downloaded 0, added 0, done
     … +6 lines (ctrl+o to expand)
  ⎿  Updated api/package.json +1
      13      "typecheck": "tsc"
      14    },
      15    "dependencies": {
      16 +    "@graphql-yoga/plugin-csrf-prevention": "^4.1.1",          
      17      "dataloader": "^2.2.3",
      18      "drizzle-orm": "^0.45.4",
      19      "graphql": "^17.1.0",
  ⎿  Updated pnpm-lock.yaml +15
      32 
      33    api:
      34      dependencies:
      35 +      '@graphql-yoga/plugin-csrf-prevention':                  
      36 +        specifier: ^4.1.1                                      
      37 +        version: 4.1.1(graphql-yoga@6.1.1(graphql@17.1.0))(grap
         +hql@17.1.0)                                                    
      38        dataloader:
      39          specifier: ^2.2.3
      40          version: 2.2.3
     ...
      664      peerDependencies:
      665        graphql: ^0.8.0 || ^0.9.0 || ^0.10.0 || ^0.11.0 || ^0.12
           .0 || ^0.13.0 || ^14.0.0 || ^15.0.0 || ^16.0.0 || ^17.0.0
      666 
      667 +  '@graphql-yoga/plugin-csrf-prevention@4.1.1':               
      668 +    resolution: {integrity: sha512-etUqv+ex5Jghd57shT4RoO0H8Dy
          +yqnS++a/p4r5N83DyXBHIVFrBy95RIbsbUvBpK4z9ipWPcAuXTrlwdF7S+g==}
      669 +    engines: {node: '>=22.15.0'}                              
      670 +    peerDependencies:                                         
      671 +      graphql: ^16.0.0 || ^17.0.0                             
      672 +      graphql-yoga: ^6.1.1                                    
      673 +                                                              
      674    '@graphql-yoga/subscription@6.0.0':
      675      resolution: {integrity: sha512-7itRaKCigZXL5gbgtKg8+/xCB2N
           I5T/1p1yIcAx8fht2nEMmu/2RlQ8xtpsa25xKy/u5h4Y9nDSQo7kV/nCcBg==}
      676      engines: {node: '>=22.15.0'}
     ...
      1891      dependencies:
      1892        graphql: 17.1.0
      1893 
      1894 +  '@graphql-yoga/plugin-csrf-prevention@4.1.1(graphql-yoga@6.
           +1.1(graphql@17.1.0))(graphql@17.1.0)':                       
      1895 +    dependencies:                                            
      1896 +      graphql: 17.1.0                                        
      1897 +      graphql-yoga: 6.1.1(graphql@17.1.0)                    
      1898 +                                                             
      1899    '@graphql-yoga/subscription@6.0.0':
      1900      dependencies:
      1901        '@graphql-yoga/typed-event-target': 4.0.0

⏺ Bash(cd /Users/autumnleaf/Desktop/Projects/comperiscybersecurity-assessment/no
      de_modules/.pnpm && S=$(ls -d
      @whatwg-node+server@0.13.3/node_modules/@whatwg-node/serv…)
  ⎿  1-import { FetchAPI, ServerAdapterRequestHandler, type ServerAdapterIn
     itialContext } from '../types.js';
     2:export interface ServerAdapterPlugin<TServerContext = {}> {
     … +43 lines (ctrl+o to expand)

⏺ An exception thrown in onRequest would crash the node:http server, so the
  /auth/* handler has to catch its own errors and return a 500. I'm checking
  Yoga's Plugin type and Drizzle's comparison helpers before writing. · summary

⏺ Bash(Y=graphql-yoga@6.1.1_graphql@17.1.0/node_modules/graphql-yoga; sed -n
      1,40p $Y/typings/plugins/types.d.ts | grep -n -E 'export type
      Plugin|ServerAdapterPlugin|i…)
  ⎿  1:import type { Instrumentation as EnvelopInstrumentation, Plugin as E
     nvelopPlugin, OnExecuteHook, OnSubscribeHook, PromiseOrValue, Register
     ContextErrorHandler, SetSchemaFn } from '@envelop/core';
     … +13 lines (ctrl+o to expand)

⏺ Bash(cd /Users/autumnleaf/Desktop/Projects/comperiscybersecurity-assessment &&
      D=$(ls -d node_modules/.pnpm/drizzle-orm@0.45*/node_modules/drizzle-orm |
      head -1); gr…)
  ⎿  27:export declare const eq: BinaryOperator;
     107:export declare const gt: BinaryOperator;
     154:export declare const lte: BinaryOperator;
     … +9 lines (ctrl+o to expand)

⏺ Writing api/src/auth.ts:

⏺ Write(api/src/auth.ts)
  ⎿  Wrote 130 lines to api/src/auth.ts
       1 /**
       2  * Login, beyond the brief (docs/ASSUMPTIONS.md #13): email and
         password, sessions stored in
       3  * the database, and the session's token in an httpOnly cookie.
       4  *
       5  * - POST /auth/login with JSON { email, password }: 204 and a n
         ew session cookie, or 401
       6  *   with the same body whether the email or the password was wr
         ong.
       7  * - POST /auth/logout: deletes the session and clears the cooki
     … +124 lines (~5 KB) (ctrl+o to expand)

⏺ One timing gap: the dummy hash is created on the first login, so the first
  unknown-email request would run scrypt twice and take noticeably longer. I'll
  start it when the app is built instead:

⏺ Bash(python3 - <<'EOF'
      p='api/src/auth.ts'…)
  ⎿  Updated api/src/auth.ts +5 -3
      46  /**
      47   * An unknown email (or a user without a password) is checked a
          gainst this hash of a random
      48   * password, so the answer takes as long as for a wrong passwor
          d and timing doesn't reveal
      49 - * which emails have accounts.                                 
      49 + * which emails have accounts. Started when the app is built (u
         +seAuthRoutes), so even the first                               
      50 + * login doesn't wait for it.                                  
      51   */
      52  let dummyHash: Promise<string> | undefined;
      53 +const getDummyHash = () => (dummyHash ??= hashPassword(randomBy
         +tes(32).toString('base64url')));                               
      54 
      55  async function login(db: Db, request: Request): Promise<Respons
          e> {
      56    const body = await request.json().catch(() => undefined);
     ...
      63      .select({ id: users.id, passwordHash: users.passwordHash })
      64      .from(users)
      65      .where(sql`lower(${users.email}) = lower(${email})`);
      64 -  dummyHash ??= hashPassword(randomBytes(32).toString('base64ur
         -l'));                                                          
      65 -  const matches = await verifyPassword(password, user?.password
         -Hash ?? (await dummyHash));                                    
      66 +  const matches = await verifyPassword(password, user?.password
         +Hash ?? (await getDummyHash()));                               
      67    if (!user?.passwordHash || !matches) return json(401, { error
          : WRONG_LOGIN });
      68 
      69    // Always a new token, never one the browser sent. The browse
          r's previous session, if it had
     ...
       99 
      100  /** Serves the /auth routes inside the Yoga app, so the tests 
           reach them with yoga.fetch() too. */
      101  export function useAuthRoutes(db: Db): Plugin {
      102 +  void getDummyHash();                                        
      103    return {
      104      async onRequest({ url, request, endResponse }) {
      105        const route = routes[url.pathname];

⏺ Now context.ts: the cookie replaces the header, and the session check joins
  the existing query:

⏺ Bash(python3 - <<'EOF'
      p='api/src/context.ts'…)
  ⎿  const unauthenticated = () =>
       new GraphQLError('Not logged in, or the session has expired.', {
         extensions: { code: 'UNAUTHENTICATED', http: { status: 401 } },
     … +36 lines (ctrl+o to expand)
  ⎿  Updated api/src/context.ts +15 -11
       3   * request's DataLoaders. Every authorization decision in the r
          esolvers reads `roles` or
       4   * `orgIds` from here, so it costs no query per object (critiqu
          e N3).
       5   */
       6 -import { eq } from 'drizzle-orm';                              
       6 +import { and, eq, gt, sql } from 'drizzle-orm';                
       7  import { GraphQLError } from 'graphql';
       8 -import { organizationMembers, users, type Role } from '../../db
         -/schema.ts';                                                   
       8 +import { organizationMembers, sessions, users, type Role } from
         + '../../db/schema.ts';                                         
       9  import type { Db } from './app.ts';
      10 +import { readSessionToken, sessionId } from './auth.ts';       
      11  import { createLoaders, type Loaders } from './loaders.ts';
      12 
      13  export type Context = {
     ...
      58  }
      59 
      60  const unauthenticated = () =>
      60 -  new GraphQLError('Missing or unknown x-user-id header.', {   
      61 +  new GraphQLError('Not logged in, or the session has expired.'
         +, {                                                            
      62      extensions: { code: 'UNAUTHENTICATED', http: { status: 401
          } },
      63    });
      64 
      65  /**
      65 - * The dev-only login stub (docs/ASSUMPTIONS.md): the caller is
         - whichever user id the                                         
      66 - * x-user-id header names. It must be an existing user; anythin
         -g else is rejected before                                      
      67 - * any resolver runs. Real authentication would replace only th
         -is function.                                                   
      66 + * The caller is the user whose session the request's cookie na
         +mes (login: src/auth.ts). No                                   
      67 + * cookie, or a session that is unknown or expired, is rejected
         + before any resolver runs. The                                 
      68 + * cookie is the only way in: no header or test setting can nam
         +e a user.                                                      
      69   */
      70  export async function createContext(db: Db, request: Request):
          Promise<Context> {
      70 -  const viewerId = request.headers.get('x-user-id')?.trim();   
      71 -  if (!viewerId || !UUID.test(viewerId)) throw unauthenticated(
         -);                                                             
      71 +  const token = readSessionToken(request);                     
      72 +  if (!token) throw unauthenticated();                         
      73 
      73 -  // One query: the user (to check they exist) and all their me
         -mberships.                                                     
      74 +  // One query: the live session, its user, and all their membe
         +rships.                                                        
      75    const rows = await db
      76      .select({
      77 +      userId: users.id,                                        
     … +16 lines (ctrl+o to expand)

⏺ Now app.ts: CORS off, the CSRF plugin, and the auth routes:

⏺ Bash(python3 - <<'EOF'
      p='api/src/app.ts'…)
  ⎿  $ tsc
     part1/schema.graphql: valid (47 types, 4 queries, 22 mutations)
     api/schema.graphql: valid (28 types, 3 queries, 4 mutations)
  ⎿  Updated api/schema.graphql +2 -1
       4  # Part 1 lacked (critique N5). Types and fields keep their Part
           1 names and meaning. The task
       5  # mutations go beyond the brief (docs/ASSUMPTIONS.md #11) and f
          ollow Part 1's design.
       6  #
       7 -# Authorization: the caller is identified by the dev-only login
         - stub (the x-user-id header).                                  
       7 +# Authorization: the caller is the user whose session cookie co
         +mes with the request (POST                                     
       8 +# /auth/login, beyond the brief: docs/ASSUMPTIONS.md #13; no se
         +ssion, no answer).                                             
       9  # A caller sees an object only if they belong to its organizati
          on. Anything else comes back
      10  # as null or as an empty list, never as an error that would con
          firm it exists.
      11 
  ⎿  Updated api/src/app.ts +14
       6  import type { Logger } from 'drizzle-orm';
       7  import { drizzle, type NodePgDatabase, type NodePgQueryResultHK
          T } from 'drizzle-orm/node-postgres';
       8  import type { PgDatabase } from 'drizzle-orm/pg-core';
       9 +import { useCSRFPrevention } from '@graphql-yoga/plugin-csrf-pr
         +evention';                                                     
      10  import { createSchema, createYoga } from 'graphql-yoga';
      11  import type pg from 'pg';
      12 +import { useAuthRoutes } from './auth.ts';                     
      13  import { createContext, type Context } from './context.ts';
      14  import { resolvers } from './resolvers.ts';
      15 
     ...
      29    return createYoga({
      30      schema: createSchema<Context>({ typeDefs, resolvers }),
      31      context: ({ request }) => createContext(db, request),
      32 +    // A session cookie logs the caller in, so other origins mu
         +st get nothing (docs/ASSUMPTIONS.md                            
      33 +    // #13). The board calls the API through the Vite proxy on 
         +its own origin and needs no CORS.                              
      34 +    // Yoga's default would echo any Origin back with Access-Co
         +ntrol-Allow-Credentials: true.                                 
      35 +    cors: false,                                               
      36 +    plugins: [                                                 
      37 +      // Refuses form, multipart, text/plain and content-type-l
         +ess requests, which a page on                                  
      38 +      // another origin can send without a preflight, unless th
         +ey carry x-graphql-yoga-csrf.                                  
      39 +      // JSON passes: a browser must preflight it, and cors: fa
         +lse refuses the preflight.                                     
      40 +      useCSRFPrevention(),                                     
      41 +      // POST /auth/login and /auth/logout.                    
      42 +      useAuthRoutes(db),                                       
      43 +    ],                                                         
      44      // Errors the resolvers didn't raise on purpose (SQL errors
           and the like) reach the
      45      // client as "Unexpected error.", never with their message.
      46      maskedErrors: true,
  ⎿  Updated api/src/server.ts +3 -2
      1  /**
      2 - * Serves the API over HTTP. `pnpm api:dev` from the repo root, 
        -then open                                                       
      3 - * http://localhost:4000/graphql (GraphiQL) and send an x-user-i
        -d header from `pnpm db:seed`.                                   
      2 + * Serves the API over HTTP. `pnpm api:dev` from the repo root. 
        +Log in first: POST /auth/login                                  
      3 + * with a seeded user (api/README.md), or on the board; GraphiQL
        + at                                                             
      4 + * http://localhost:4000/graphql then sends the session cookie. 
      5   */
      6  import { existsSync } from 'node:fs';
      7  import { createServer } from 'node:http';

⏺ Typecheck and schema check pass. Now the test helper: gql(userId, …) keeps its
  signature and sends a real session cookie, created with SQL in the test
  database.

⏺ Bash(python3 - <<'EOF'
      p='api/test/helpers.ts'…)
  ⎿  /Users/autumnleaf/Desktop/Projects/comperiscybersecurity-assessment/ap
     i:
     [ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL] api@ typecheck: `tsc`
     … +9 lines (ctrl+o to expand)
  ⎿  Updated api/test/helpers.ts +34 -8
       7   *   Fixtures run inside the same hook because node:test starts
           root-level `before` hooks
       8   *   without waiting for the previous one to finish.
       9   * - gql() sends a request through the real Yoga app, as a give
          n user, without opening a port.
      10 + *   It logs in the way the board does after login: with a sess
         +ion cookie. The session row is                                 
      11 + *   written into the test database with plain SQL (createSessi
         +on), so the app has no test-only                               
      12 + *   way in, and every request goes through the same session lo
         +okup as the board's.                                           
      13 + * - request() sends any other request: /auth routes, other con
         +tent types, other headers.                                     
      14   * - queries records every SQL statement the app sends, for the
           batching test.
      15   * - The fixture builders write with plain SQL, so the data und
          er test doesn't depend on the
      16   *   code under test.
     ...
      18   * Needs the compose database: `pnpm db:up`.
      19   */
      20  import { existsSync } from 'node:fs';
      17 -import { randomUUID } from 'node:crypto';                      
      21 +import { randomBytes, randomUUID } from 'node:crypto';         
      22  import { after, before } from 'node:test';
      23  import { setTimeout as sleep } from 'node:timers/promises';
      24  import { fileURLToPath } from 'node:url';
     ...
      52    const pool = new pg.Pool({ connectionString: testUrl.toString
          () }); // connects lazily
      53    const queries: string[] = [];
      54    const yoga = createApp(createDb(pool, { logQuery: (query) =>
          void queries.push(query) }));
      55 +  /** One session per user, created on the user's first gql() c
         +all. */                                                        
      56 +  const tokens = new Map<string, Promise<string>>();           
      57 
      58    before(async () => {
      59      await admin.connect();
     ...
      83    return {
      84      pool,
      85      queries,
      80 -    /** Runs a GraphQL request as `userId` (null: no x-user-id 
         -header). */                                                    
      86 +    /** Runs a GraphQL request as `userId`, with a session cook
         +ie (null: no cookie). */                                       
      87      async gql(userId: string | null, query: string, variables?:
           Record<string, unknown>): Promise<GqlResult> {
      88        const headers: Record<string, string> = { 'content-type':
           'application/json' };
      83 -      if (userId) headers['x-user-id'] = userId;               
      89 +      if (userId) {                                            
      90 +        if (!tokens.has(userId)) tokens.set(userId, createSessi
         +on(pool, userId));                                             
      91 +        headers.cookie = `session=${await tokens.get(userId)}`;
      92 +      }                                                        
      93        const response = await yoga.fetch('http://test/graphql',
          {
      94          method: 'POST',
     … +43 lines (ctrl+o to expand)

⏺ Bash(cd
      /Users/autumnleaf/Desktop/Projects/comperiscybersecurity-assessment/api &&
      pnpm exec tsc 2>&1 | head)
  ⎿  test/helpers.ts(101,63): error TS2769: No overload matches this call.
       The last overload gave the following error.
         Argument of type 'string' is not assignable to parameter of type '
     URL'.

⏺ Bash(cd /Users/autumnleaf/Desktop/Projects/comperiscybersecurity-assessment &&
      grep -n -B2 -A8 'fetch: FetchEvent\|fetch(\|type FetchFn\|interface
      ServerAdapterObjec…)
  ⎿  21-    handleRequest: (request: Request, ctx: TServerContext & Partial
     <ServerAdapterInitialContext>) => MaybePromise<Response>;
     23-     * WHATWG Fetch spec compliant `fetch` function that can be use
     … +15 lines (ctrl+o to expand)
⏺ The overloads take a RequestInit, never undefined, so request() passes an
  empty one by default:

⏺ Bash(sed -i '' 's|    request: (path: string, init?: RequestInit) =>
      yoga.fetch(`http://test${path}`, init),|    request: (path: string, init:
      RequestInit = {}) => y…)
  ⎿  101:    request: (path: string, init: RequestInit = {}) => yoga.fetch(
     `http://test${path}`, init),
     $ tsc
  ⎿  Updated api/test/helpers.ts +1 -1
       98        return { status: response.status, ...((await response.js
           on()) as object) };
       99      },
      100      /** Any request to the app, e.g. `request('/auth/login', {
            method: 'POST', ... })`. */
      101 -    request: (path: string, init?: RequestInit) => yoga.fetch(
          -`http://test${path}`, init),                                  
      101 +    request: (path: string, init: RequestInit = {}) => yoga.fe
          +tch(`http://test${path}`, init),                              
      102    };
      103  }
      104 

⏺ Typecheck passes. 34 of 35 tests already pass on cookies, including the
  batching test, which still counts 5 queries. The one failure is the old
  x-user-id rejection test, which I'm rewriting now:

⏺ Bash(sed -n 1,60p api/test/authorization.test.ts)
  ⎿  /**
      * Users see only tasks in organizations they belong to, including R2
     (critique S1):
     … +57 lines (ctrl+o to expand)

⏺ Bash(python3 - <<'EOF'
      p='api/test/authorization.test.ts'…)
  ⎿  import assert from 'node:assert/strict';
     import { randomBytes } from 'node:crypto';
     import { test } from 'node:test';
     … +5 lines (ctrl+o to expand)
  ⎿  Updated api/test/authorization.test.ts +23 -6
       6   * Run with `pnpm test:api` (the compose database must be up: `
          pnpm db:up`).
       7   */
       8  import assert from 'node:assert/strict';
       9 +import { randomBytes } from 'node:crypto';                     
      10  import { test } from 'node:test';
      11  import {
      12    addMember,
      13    createOrg,
      14    createProject,
      15 +  createSession,                                               
      16    createTask,
      17    createUser,
      18    ids,
     ...
      23  let X: string, Y: string, loner: string;
      24  let orgA: string, orgB: string, projectA: string, projectB: str
          ing;
      25  let tasksA: string[], tasksB: string[], deletedA: string;
      26 +let expiredSession: string;                                    
      27 
      28  const api = setupApi(async (pool) => {
      29    [X, Y, loner] = [await createUser(pool, 'X'), await createUse
          r(pool, 'Y'), await createUser(pool, 'No orgs')];
      30 +  expiredSession = await createSession(pool, X, '-1 minute');  
      31    orgA = await createOrg(pool);
      32    orgB = await createOrg(pool);
      33    await addMember(pool, orgA, X, 'owner');
     ...
      135    assert.deepEqual(res.data, { viewer: { assignedTasks: { edge
           s: [] }, memberships: [] }, project: null });
      136  });
      137 
      134 -test('requests without a known user are rejected before any re
          -solver runs', async () => {                                   
      135 -  for (const user of [null, 'not-a-uuid', '00000000-0000-7000-
          -8000-000000000000']) {                                        
      136 -    const res = await api.gql(user, `{ viewer { id } }`);     
      137 -    assert.equal(res.status, 401, `x-user-id ${user}`);       
      138 -    assert.equal(res.errors?.[0].extensions?.code, 'UNAUTHENTI
          -CATED');                                                      
      139 -    assert.equal(res.data, undefined);                        
      138 +test('requests without a live session are rejected before any 
          +resolver runs', async () => {                                 
      139 +  const cases: [string, Record<string, string>][] = [         
      140 +    ['no cookie', {}],                                        
      141 +    ['a malformed cookie', { cookie: 'session=not-a-token' }],
      142 +    ['an unknown token', { cookie: `session=${randomBytes(32).
          +toString('base64url')}` }],                                   
      143 +    ['an expired session', { cookie: `session=${expiredSession
          +}` }],                                                        
      144 +    // The old login stub's header, with a real user's id: it 
          +names nobody now.                                             
     … +14 lines (ctrl+o to expand)

⏺ Authorization tests pass, 9/9. Now the new api/test/auth.test.ts. First, the
  createTask mutation shape the existing tests use:

⏺ Bash(cd /Users/autumnleaf/Desktop/Projects/comperiscybersecurity-assessment &&
      grep -n -A6 "^const CREATE" api/test/mutations.test.ts; sed -n 1,30p
      api/test/mutation…)
  ⎿  65:const CREATE = `mutation ($input: CreateTaskInput!) { createTask(in
     put: $input) { ${TASK_FIELDS} } }`;
     66-const UPDATE = `mutation ($id: ID!, $input: UpdateTaskInput!) { upd
     … +12 lines (ctrl+o to expand)

⏺ Writing the auth tests:

⏺ Write(api/test/auth.test.ts)
  ⎿  Wrote 257 lines to api/test/auth.test.ts
       1 /**
       2  * Beyond the brief: login (docs/ASSUMPTIONS.md #13). Logging in
          and out, the session cookie,
       3  * one answer for every failed login, and the CSRF and CORS defe
         nses.
       4  *
       5  * Run with `pnpm test:api` (the compose database must be up: `p
         npm db:up`).
       6  */
       7 import assert from 'node:assert/strict';
     … +250 lines (ctrl+o to expand)

⏺ Bash(pnpm --filter api typecheck 2>&1 | tail -3; cd api && node --test
      test/auth.test.ts 2>&1 | grep -v -E '^\s+at ' | head -60)
  ⎿  $ tsc
     ✔ login sets an httpOnly, SameSite=Strict session cookie that the API
     accepts (922.447667ms)
     … +21 lines (ctrl+o to expand)
  ⎿  (timeout 3m)

⏺ All 9 auth tests pass, though the three failed logins take the same ~240 ms,
  so timing can't tell them apart. Next I'm running the deliberate-break checks
  to confirm each change makes a test fail. · summary

⏺ Bash(cd /Users/autumnleaf/Desktop/Projects/comperiscybersecurity-assessment &&
      cat > /private/tmp/claude-501/s/183473838770/scratchpad/breaks.py <<'EOF'
      import subpr…)
  ⎿  expiry condition removed: 1 failing
        - requests without a live session are rejected before any resolver
     runs
     … +20 lines (ctrl+o to expand)
  ⎿  (timeout 10m)

⏺ Each break fails exactly the test meant to catch it, and the files are
  restored. Now the full suite, the x-user-id search, and a real run of the
  server with curl:

⏺ Bash(pnpm test:api 2>&1 | grep -E '^ℹ (tests|pass|fail)'; pnpm test:db 2>&1 |
      grep -E '^ℹ (pass|fail)'; echo "grep x-user-id in api/src db:"; grep -rn
      'x-user-id' ap…)
  ⎿  ℹ tests 44
     ℹ pass 44
     ℹ fail 0
     … +19 lines (ctrl+o to expand)
  ⎿  (timeout 5m)

⏺ API tests 44/44 and database tests 8/8 pass, there's no x-user-id in the API
  or db/ code, and the lockfile only adds the plugin. Now the real server with
  curl:

⏺ Bash(lsof -nP -iTCP:4000 -sTCP:LISTEN 2>/dev/null | tail -n +2; lsof -nP
      -iTCP:5173 -sTCP:LISTEN 2>/dev/null | tail -n +2; echo "(ports checked)")
  ⎿  node    31357 autumnleaf   13u  IPv6 0x925c78aa93ca0258      0t0  TCP
     *:4000 (LISTEN)
     node    94153 autumnleaf   29u  IPv6 0xb6057518ab4a3021      0t0  TCP
     … +2 lines (ctrl+o to expand)

⏺ Something is already listening on ports 4000 and 5173, probably your dev
  servers. I'll leave them alone and check what they are:

⏺ Bash(ps -o pid,lstart,command -p 31357,94153)
  ⎿    PID STARTED                      COMMAND
     31357 Sun Dec  6 13:26:54 2026     /Users/autumnleaf/.asdf/installs/no
     dejs/24.18.0/bin/node src/server.ts
     … +3 lines (ctrl+o to expand)

⏺ Those are your api:dev (node --watch, so it has already reloaded the new code)
  and web:dev. I'll run a separate instance on port 4100 for the curl check and
  stop it afterwards:

⏺ Bash(J=/private/tmp/claude-501/s/183473838770/scratchpad/cookies.txt; rm -f $J
      (cd api && PORT=4100 node src/server.ts >
      /private/tmp/claude-501/s/183473838770/scrat…)
  ⎿  == wrong password
     HTTP/1.1 401
     {
     … +40 lines (ctrl+o to expand)

⏺ The real server passes the tests: wrong passwords get 401, and the login
  cookie has the planned attributes. I'm committing step 2 next. · summary

⏺ Bash(git add api/package.json pnpm-lock.yaml api/schema.graphql api/src/app.ts
      api/src/auth.ts api/src/context.ts api/src/server.ts
      api/test/auth.test.ts api/test/au…)
  ⎿  11798f0 API: login with database sessions; x-user-id removed (beyond t
     he brief, approved)
     … +12 lines (ctrl+o to expand)

⏺ Step 3, the board. Checking Apollo Client 4's error link in the installed
  types, and the board's styles:

⏺ Bash(A=$(cd web && node -e "console.log(require('path').dirname(require.resolv
      e('@apollo/client/package.json')))"); grep '"version"' $A/package.json; ls
      $A/link/erro…)
  ⎿    "version": "4.3.9",
     index.d.ts
     index.js
     … +26 lines (ctrl+o to expand)

⏺ Bash(sed -n 1,140p web/src/styles.css)
  ⎿  /*
      * The board's styles. The board is the page: a top bar, a full-width
     summary strip, the
     … +137 lines (ctrl+o to expand)

⏺ Bash(grep -n -E '^\.[a-z-]+.*\{|^[a-z].*\{' web/src/styles.css | sed -n 1,200p
      | grep -i -E 'button|btn|input|add-task|banner|notice|error|empty|state|p
      rimary|retry|…)  ⎿  77:button, select, input { font: inherit; color: inherit; }
     78:button { cursor: pointer; }
     79:button:not(:disabled):active { transform: translateY(1px); }
     … +77 lines (ctrl+o to expand)

⏺ Bash(sed -n 344,395p web/src/styles.css; sed -n 196,204p web/src/styles.css)
  ⎿  .menu-question { padding: 6px 8px 4px; font-size: 12px; color: var(--t
     ext-secondary); }
     … +57 lines (ctrl+o to expand)

⏺ Apollo 4.3.9 exports ErrorLink as a class taking a handler. Checking how links
  are chained in this version and how CombinedGraphQLErrors is imported:

⏺ Bash(A=$(cd web && node -e "console.log(require('path').dirname(require.resolv
      e('@apollo/client/package.json')))"); grep -n -E 'static
      from|concat\(|@deprecated' $A/…)
  ⎿  221:    static from(links: ApolloLink[]): ApolloLink;
     286:     * const link = ApolloLink.concat(firstLink, secondLink, third
     Link);
     … +29 lines (ctrl+o to expand)

⏺ Writing the Apollo client: no header, and an error link that reports
  UNAUTHENTICATED.

⏺ Write(web/src/apollo.ts)
  ⎿  Added 19 lines, removed 7 lines
       1 -import { ApolloClient, HttpLink, InMemoryCache } from '@apollo/
         -client';                                                       
       1 +import { ApolloClient, ApolloLink, HttpLink, InMemoryCache } fr
         +om '@apollo/client';                                           
       2 +import { CombinedGraphQLErrors } from '@apollo/client/errors'; 
       3 +import { ErrorLink } from '@apollo/client/link/error';         
       4  import { relayStylePagination } from '@apollo/client/utilities'
          ;
       5 
       6  /**
       5 - * Builds the Apollo client for one dev user. The x-user-id hea
         -der (the API's login stub)                                     
       6 - * is fixed for the client's lifetime, and every user gets a fr
         -esh cache, so switching                                        
       7 - * users can never show the previous user's data.              
       7 + * Builds the Apollo client for one login. The browser sends th
         +e session cookie with every                                    
       8 + * request (same origin, through the Vite proxy), so the client
         + sets no header of its own. Every                              
       9 + * login gets a fresh client, so a fresh cache: logging in as s
         +omeone else never shows the last                               
      10 + * user's cached tasks.                                        
      11 + *                                                             
      12 + * `onUnauthenticated` runs when the API answers UNAUTHENTICATE
         +D: there is no session (yet), or it                            
      13 + * expired, or it ended in another tab.                        
      14   */
       9 -export function createClient(userId: string) {                 
      10 -  return new ApolloClient({                                    
      15 +export function createClient(onUnauthenticated: (client: Apollo
         +Client) => void): ApolloClient {                               
      16 +  const unauthenticated = new ErrorLink(({ error }) => {       
      17 +    if (CombinedGraphQLErrors.is(error) && error.errors.some((e
         +) => e.extensions?.code === 'UNAUTHENTICATED')) {              
      18 +      onUnauthenticated(client);                               
      19 +    }                                                          
      20 +  });                                                          
      21 +  const client = new ApolloClient({                            
      22      // Relative URL: Vite forwards /graphql to the API (vite.co
          nfig.ts).
      12 -    link: new HttpLink({ uri: '/graphql', headers: { 'x-user-id
         -': userId } }),                                                
      23 +    link: ApolloLink.from([unauthenticated, new HttpLink({ uri:
         + '/graphql' })]),                                              
      24      cache: new InMemoryCache({
      25        typePolicies: {
      26          Project: {
     ...
      34        },
      35      }),
      36    });
      37 +  return client;                                               
      38  }

⏺ Write(web/src/components/LoginPage.tsx)
  ⎿  Wrote 63 lines to web/src/components/LoginPage.tsx
      1 /**
      2  * The login page, beyond the brief (docs/ASSUMPTIONS.md #13). Th
        e API sets the session cookie;
      3  * the page never sees it (httpOnly). The seeded users and their
        dev password are in the READMEs.
      4  */
      5 import { useState, type FormEvent } from 'react';
      6 
      7 export function LoginPage({ onLoggedIn }: { onLoggedIn: () => voi
        d }) {
     … +56 lines (ctrl+o to expand)

⏺ Now App.tsx: the session state, one client per login, and the name with "Log
  out" where the switcher was.

⏺ Bash(python3 - <<'EOF'
      p='web/src/App.tsx'…)
  ⎿  $ tsc
     (no stub references in web/src)
  ⎿  Updated web/src/App.tsx +50 -24
       1 +import type { ApolloClient } from '@apollo/client';            
       2  import { ApolloProvider, useQuery } from '@apollo/client/react'
          ;
       3  import { CaretDown } from '@phosphor-icons/react';
       3 -import { useMemo, useState } from 'react';                     
       4 +import { useState } from 'react';                              
       5  import { createClient } from './apollo';
       6 +import { LoginPage } from './components/LoginPage';            
       7  import { TaskBoard } from './components/TaskBoard';
       8  import { BoardSkeleton, EmptyState, ErrorState } from './compon
          ents/states';
       7 -import { DEV_USERS } from './devUsers';                        
       9  import { VIEWER_PROJECTS } from './graphql/operations';
      10 
      11  /**
      11 - * The app shell. It owns which dev user you are; everything el
         -se hangs off that.                                             
      12 - * A new user gets a new Apollo client (so a new, empty cache),
         - and `key` remounts the                                        
      13 - * workspace, so the project choice and filters start fresh too
         -. The old client is dropped                                    
      14 - * once nothing renders with it.                               
      12 + * The app shell. It owns the session and its Apollo client; ev
         +erything else hangs off that.                                  
      13 + * Each login gets a new client (so a new, empty cache), and th
         +e workspace mounts fresh, so the                               
      14 + * project choice and filters start fresh too. A logged-out app
         + has no client and shows the                                   
      15 + * login page. The old client is dropped once nothing renders w
         +ith it.                                                        
      16 + *                                                             
      17 + * On load there is a client already, in case the browser still
         + has a session cookie (httpOnly,                               
      18 + * so only the API can tell). If the API answers UNAUTHENTICATE
         +D, to that first query or to any                               
      19 + * later one, the login page shows instead.                    
      20   */
      21  export function App() {
      17 -  const [userId, setUserId] = useState(DEV_USERS[0].id);       
      18 -  const client = useMemo(() => createClient(userId), [userId]);
      22 +  // Only the current client may log the app out; a late answer
         + to an old one changes nothing.                                
      23 +  const loggedOut = (from: ApolloClient) => setClient((current)
         + => (current === from ? null : current));                      
      24 +  const [client, setClient] = useState<ApolloClient | null>(() 
         +=> createClient(loggedOut));                                   
      25 +                                                               
      26 +  if (!client) return <LoginPage onLoggedIn={() => setClient(cr
         +eateClient(loggedOut))} />;                                    
      27 +                                                               
      28 +  async function logOut() {                                    
      29 +    const response = await fetch('/auth/logout', {             
      30 +      method: 'POST',                                          
      31 +      headers: { 'content-type': 'application/json' },         
      32 +      body: '{}',                                              
     … +60 lines (ctrl+o to expand)
  ⎿  Updated web/src/components/states.tsx +2 -4
      13    if (CombinedGraphQLErrors.is(error)) {
      14      const [first] = error.errors;
      15      if (first?.extensions?.code === 'UNAUTHENTICATED') {
      16 -      return {                                                 
      17 -        title: 'Unknown user',                                 
      18 -        detail: 'The API did not accept the x-user-id header. P
         -ick a seeded user, or run pnpm db:seed.',                      
      19 -      };                                                       
      16 +      // The app shows the login page on this answer (apollo.ts
         +); this covers the moment between.                             
      17 +      return { title: 'Logged out', detail: 'The session has en
         +ded. Log in again.' };                                         
      18      }
      19      // The API masks unexpected failures as "Unexpected error."
          , so this never leaks internals.
      20      return { title: 'The API returned an error', detail: first?
          .message ?? 'Unexpected error.' };
  ⎿  Deleted web/src/devUsers.ts -21
       1 -/**                                                            
       2 - * DEV ONLY. The API's login stub (docs/ASSUMPTIONS.md) takes t
         -he caller from an x-user-id                                    
       3 - * header, so the board lets you choose who to be. These are th
         -e users db/seed.ts creates;                                    
       4 - * the API deliberately has no "list all users" query. Real aut
         -hentication would replace                                      
       5 - * this file and the switcher in App.tsx.                      
       6 - */                                                            
       7 -export interface DevUser {                                     
       8 -  id: string;                                                  
       9 -  name: string;                                                
      10 -  /** Their memberships, to show what each user should be able 
         -to see. */                                                     
      11 -  note: string;                                                
      12 -}                                                              
      13 -                                                               
      14 -export const DEV_USERS: readonly DevUser[] = [                 
      15 -  { id: '01970000-0000-7000-8000-00000000000a', name: 'Ada Okaf
         -or', note: 'Acme owner, Globex member' },                      
      16 -  { id: '01970000-0000-7000-8000-00000000000b', name: 'Ben Halv
         -orsen', note: 'Acme member' },                                 
      17 -  { id: '01970000-0000-7000-8000-00000000000c', name: 'Chen Wei
         -', note: 'Globex owner' },                                     
      18 -  { id: '01970000-0000-7000-8000-00000000000d', name: 'Dana Rui
         -z', note: 'Acme admin' },                                      
      19 -  { id: '01970000-0000-7000-8000-00000000000e', name: 'Eli Nova
         -k', note: 'Acme viewer' },                                     
      20 -  { id: '01970000-0000-7000-8000-00000000000f', name: 'Fay Mens
         -ah', note: 'Globex member' },                                  
      21 -];                                                             
  ⎿  Updated web/src/styles.css +36 -3
      114  .select select:hover { border-color: var(--zinc-300); }
      115  .select select:disabled { color: var(--zinc-400); cursor: defa
           ult; }
      116  .select-chevron { position: absolute; right: 11px; pointer-eve
           nts: none; color: var(--text-secondary); }
      117 -/* The active project wears the accent. The dev user select is
          - a plain control. */                                          
      118 -.topbar .field:not(.dev-user) .select select {                
      117 +/* The active project wears the accent. */                    
      118 +.topbar .field .select select {                               
      119    background: var(--accent-tint); border-color: var(--accent-t
           int); color: var(--accent); font-weight: 500;
      120  }
      121 -.topbar .field:not(.dev-user) .select-chevron { color: var(--a
          -ccent); }                                                     
      121 +.topbar .field .select-chevron { color: var(--accent); }      
      122 +                                                              
      123 +/* The logged-in user and Log out, where the project picker en
          +ds. */                                                        
      124 +.account { display: inline-flex; align-items: center; gap: 12p
          +x; font-size: 13px; }                                         
      125 +.account-name { color: var(--text-secondary); }               
      126 +.account-error { color: var(--overdue); font-size: 12px; }    
      127 +.button {                                                     
      128 +  height: 30px; padding: 0 12px;                              
      129 +  border: 1px solid var(--border); border-radius: var(--radius
          +); background: var(--card); font-size: 13px; font-weight: 500;
      130 +}                                                             
      131 +.button:hover { border-color: var(--zinc-300); }              
      132 +                                                              
      133 +/* --- Login page: one card in the middle of the window ------
          +---------------------------- */                               
      134 +                                                              
      135 +.login-page { min-height: 100dvh; display: grid; place-items: 
          +center; padding: 16px; }                                      
      136 +.login-form {                                                 
      137 +  width: min(100%, 340px); display: flex; flex-direction: colu
          +mn; gap: 14px; padding: 24px;                                 
      138 +  background: var(--card); border: 1px solid var(--border); bo
          +rder-radius: var(--radius); box-shadow: var(--shadow-card);   
      139 +}                                                             
      140 +.login-form h1 { font-size: 16px; font-weight: 600; }         
      141 +.login-form h1 + p { margin-top: -8px; color: var(--text-secon
          +dary); font-size: 13px; }                                     
      142 +.login-field { display: flex; flex-direction: column; gap: 6px
          +; font-size: 13px; font-weight: 500; }                        
      143 +.login-field input {                                          
      144 +  height: 34px; padding: 0 10px; font-weight: 400;            
      145 +  border: 1px solid var(--border); border-radius: var(--radius
          +); background: var(--card);                                   
      146 +}                                                             
      147 +.login-field input:hover { border-color: var(--zinc-300); }   
      148 +.login-error { color: var(--overdue); font-size: 13px; }      
      149 +/* Dark neutral, not the accent: the accent is kept for focus 
          +and selection. */                                             
      150 +.login-submit {                                               
     … +7 lines (ctrl+o to expand)
  ⎿  Updated web/vite.config.ts +4 -3
       1  import react from '@vitejs/plugin-react';
       2  import { defineConfig } from 'vite';
       3 
       4 -// The browser calls /graphql on the Vite server, which forward
         -s it to the Task 2.1 API                                       
       5 -// (`pnpm api:dev`, port 4000). Same origin, so the API needs n
         -o CORS setup.                                                  
       6 -const proxy = { '/graphql': 'http://localhost:4000' };         
       4 +// The browser calls /graphql (and /auth to log in and out) on 
         +the Vite server, which forwards                                
       5 +// them to the Task 2.1 API (`pnpm api:dev`, port 4000). Same o
         +rigin, so the API needs no CORS                                
       6 +// setup, and the session cookie stays first-party.            
       7 +const proxy = { '/graphql': 'http://localhost:4000', '/auth': '
         +http://localhost:4000' };                                      
       8 
       9  export default defineConfig({
      10    plugins: [react()],

⏺ Typecheck passes and nothing in web/src mentions the stub. Your Vite server
  should have restarted itself after the config change, so I'll check that /auth
  now goes through its proxy:

⏺ Bash(curl -s -i 'http://localhost:5173/auth/login' -X POST -H 'content-type:
      application/json' -d '{}' | grep -E '^HTTP|^\{'; echo; curl -s -i
      'http://localhost:5173…)
  ⎿  HTTP/1.1 400 Bad Request
     {
       "error": "Send a JSON body with an email and a password."
     … +13 lines (ctrl+o to expand)

⏺ Both go through the proxy to the new API. Now the browser check:

⏺ Skill(claude-in-chrome)
  ⎿  Loaded skill

  Called claude-in-chrome (ctrl+o to expand)

  Called claude-in-chrome (ctrl+o to expand)

⏺ The login page shows on load without a session. Trying a wrong password first:

  Called claude-in-chrome (ctrl+o to expand)

⏺ The fields are empty and no error is showing, which isn't what should happen.
  Checking the console and the page:

  Called claude-in-chrome 2 times (ctrl+o to expand)

⏺ The inputs are empty, nothing has focus, and no error is showing. Something
  remounted the form or reset it. I'll repeat the steps one at a time and take a
  screenshot after each:

  Called claude-in-chrome (ctrl+o to expand)

⏺ The viewport shrank from 755 px to 699 px, so the form shifted and my clicks
  missed the fields. That's not an app bug, so I'll target the elements by
  reference instead. · summary

  Called claude-in-chrome 2 times (ctrl+o to expand)

⏺ The error shows: "Wrong email or password." Now the correct dev password from
  the seed:

  Called claude-in-chrome (ctrl+o to expand)

⏺ Logged in as Ada: the top bar shows her name and "Log out", and the board
  loaded. Next: a reload should keep the session, and page scripts shouldn't be
  able to read the cookie (httpOnly):

  Called claude-in-chrome (ctrl+o to expand)

⏺ The session survives a reload. The tool hides cookie values, so I'll check
  only whether page scripts can see a cookie named session:

  Called claude-in-chrome 3 times (ctrl+o to expand)
⏺ Page scripts can read 8 cookies on localhost, all from other local apps, since
  cookies ignore ports. They can't read session, so httpOnly works. Now logging
  out, then pressing Back:

  Called claude-in-chrome 2 times (ctrl+o to expand)

⏺ Logout works: the login page shows, the API answers 401, and Back still shows
  the login page. Next, logging in as Eli, the Acme viewer, who should get a
  read-only board:

  Called claude-in-chrome 2 times (ctrl+o to expand)

⏺ Eli, who signed in with an upper-case email, sees only Acme's two projects and
  none of the task controls. I'm ending Eli's session while the board is open,
  then triggering a request. · summary

⏺ Bash(docker compose exec -T db psql -U postgres -d taskboard -At -c "delete
      from sessions where user_id = '01970000-0000-7000-8000-00000000000e'
      returning 'deleted a…)
  ⎿  deleted a session of 01970000-0000-7000-8000-00000000000e
     DELETE 1

  Called claude-in-chrome 2 times (ctrl+o to expand)

⏺ After the database lost Eli's session, ticking "Overdue only" sent the app
  back to login with no console errors. Next I'll check that an unanswered
  logout keeps the board and shows an error, and that GraphiQL on port 4000
  receives the same cookie. · summary

  Called claude-in-chrome 2 times (ctrl+o to expand)

⏺ When logout fails, the board stays, Ada is still shown, and the error appears
  next to her name. Now GraphiQL on port 4000:

  Called claude-in-chrome (ctrl+o to expand)

⏺ GraphiQL on port 4000 gets the same session cookie since cookies are scoped to
  host, which confirms the server.ts comment. I'm logging out to clean up your
  browser, then closing my tab. · summary

  Called claude-in-chrome 2 times (ctrl+o to expand)

⏺ Bash(pnpm typecheck 2>&1 | tail -2 && pnpm web:build 2>&1 | grep -E 'built
      in|error|dist/assets/index.*\.js' ; git status --short)
  ⎿  $ tsc
     $ tsc
     dist/assets/index-C2Cge009.js                              921.98 kB │
     … +9 lines (ctrl+o to expand)
  ⎿  Updated web/dist/index.html +2 -2
       4      <meta charset="UTF-8" />
       5      <meta name="viewport" content="width=device-width, initial-
          scale=1.0" />
       6      <title>Task Board</title>
       7 -    <script type="module" crossorigin src="/assets/index-B4MOvo
         -rK.js"></script>                                               
       8 -    <link rel="stylesheet" crossorigin href="/assets/index-D9Bn
         -sGVv.css">                                                     
       7 +    <script type="module" crossorigin src="/assets/index-C2Cge0
         +09.js"></script>                                               
       8 +    <link rel="stylesheet" crossorigin href="/assets/index-Co4w
         +CJcO.css">                                                     
       9    </head>
      10    <body>
      11      <div id="root"></div>
  ⎿  (timeout 3m)

⏺ Typecheck and build pass; the bundle grew by about 2 kB, to 922 kB. Committing
  step 3:

⏺ Bash(git add web/src/App.tsx web/src/apollo.ts web/src/components/states.tsx
      web/src/components/LoginPage.tsx web/src/styles.css web/vite.config.ts
      web/src/devUsers.…)
  ⎿  fatal: pathspec 'web/src/devUsers.ts' did not match any files
     11798f0 API: login with database sessions; x-user-id removed (beyond t
     he brief, approved)
     … +13 lines (ctrl+o to expand)

⏺ The deletion was already staged by git rm, so naming the file again failed and
  nothing was committed. Retrying without it:

⏺ Bash(git add web/src/App.tsx web/src/apollo.ts web/src/components/states.tsx
      web/src/components/LoginPage.tsx web/src/styles.css web/vite.config.ts &&
      git status --s…)
  ⎿  M  web/src/App.tsx
     M  web/src/apollo.ts
     A  web/src/components/LoginPage.tsx
     … +17 lines (ctrl+o to expand)

⏺ Ada and Eli's access is confirmed in the browser, and I'm now checking Ben,
  Chen, Dana and Fay through the Vite proxy before rewording the README's
  "Checked" line. · summary

⏺ Bash(cd /private/tmp/claude-501/s/183473838770/scratchpad && for u in ada ben
      chen dana eli fay; do J=jar-$u.txt; rm -f $J; curl -s -o /dev/null -c $J
      localhost:5173…)
  ⎿  ada: Acme OWNER [Mobile app, Website relaunch]; Globex MEMBER [Platfor
     m]
     ben: Acme MEMBER [Mobile app, Website relaunch]
     … +4 lines (ctrl+o to expand)
  ⎿  Shell cwd was reset to 
     /Users/autumnleaf/Desktop/Projects/comperiscybersecurity-assessment

⏺ All six log in and see only their own organizations' projects. Now
  docs/ASSUMPTIONS.md:

⏺ Bash(python3 - <<'EOF'
      p='docs/ASSUMPTIONS.md'…)
  ⎿  diff --git a/docs/ASSUMPTIONS.md b/docs/ASSUMPTIONS.md
     index 596a623..628e265 100644
     --- a/docs/ASSUMPTIONS.md
     … +93 lines (ctrl+o to expand)
  ⎿  Updated docs/ASSUMPTIONS.md +10 -2
      16  10. **Frontend:** the Part 2 board is a pnpm workspace package
          in `web/` (Vite + React 19), on Apollo Client 4. *Why:* Apollo
          Client 4.3.9 declares graphql `^16 || ^17`, and a run on 17.1.0
           against the real API confirmed it; graphql-request allows only
           graphql 14–16.
      17  11. **Task mutations, beyond the brief, approved before Part 3:
          ** the API has `createTask`, `updateTask`, `deleteTask` (soft)
          and `restoreTask` as `part1/schema.graphql` designs them, and t
          he board moves cards between columns, adds tasks, and renames o
          r deletes them. Moving a card is `updateTask` with only `status
          Id`. *Why:* Part 1 has no `moveTask`, and building Part 1's own
           mutations keeps the API a slice of the Part 1 design (#4); `re
          storeTask` is in so that #7 holds in the API, not only in the d
          esign.
      18  12. **Drag and drop:** the board uses `@dnd-kit/core` 6.3.1. *W
          hy:* it drags with the mouse, touch and the keyboard and announ
          ces moves to screen readers; native HTML drag events are mouse-
          only. *Risk:* no release since December 2024, its type files re
          ly on the global `JSX` namespace that `@types/react` 19 removed
          , and its successor `@dnd-kit/react` is pre-1.0 (details in `we
          b/README.md`).
      19 +13. **Login, beyond the brief, approved before Part 3:** email 
         +and password replace the `x-user-id` stub, and the board gets a
         + login page and Log out instead of the dev user switcher.      
      20 +    - Passwords are hashed with scrypt from `node:crypto`, with
         + OWASP's parameters (N=2^17, r=8, p=1). *Why:* it is built into
         + Node and stable. Node's argon2 is experimental and needs Node 
         +24.7, and `api/` declares Node 22.18.                          
      21 +    - Sessions are rows in a `sessions` table (migration 0002).
         + The browser holds only a random token in an httpOnly, `SameSit
         +e=Strict` cookie, and the row's id is the token's SHA-256. *Why
         + database sessions, not a signed cookie:* logout really ends a 
         +session, there is no signing secret to leak or rotate, and the 
         +lookup costs no extra query, because it joins the one that alre
         +ady loads the caller's memberships on every request.           
      22 +    - CSRF and CORS: Yoga runs with `cors: false` and `@graphql
         +-yoga/plugin-csrf-prevention`, and `/auth/login` and `/auth/log
         +out` take only JSON. *Why:* Yoga 6.1.1 has no CSRF protection o
         +f its own. It accepts form and multipart POSTs, which a page on
         + another origin can send without a preflight, and its default C
         +ORS echoes any origin with credentials. `SameSite` alone isn't 
         +enough, because every `localhost` port, or a sibling subdomain,
         + counts as the same site.                                      
      23 +    - Tests log in with real session cookies, whose rows the te
         +st helper writes with SQL. *Why:* the app has no test mode or h
         +eader that could name a user.                                  
      24 +    - `docs/TECHNICAL.md` still describes the stub. *Why:* it i
         +s v1 and is never edited (#5).                                 
      25 
      26  ## Smaller assumptions
      27 
      28  - **Workspace = organization.** *Why:* the brief gives roles pe
          r organization and settings per workspace without defining a se
          parate workspace level, so one tenant level keeps the model sim
          ple.
      23 -- **Login is a dev-only stub: the API takes the caller's user i
         -d from an `x-user-id` header. Every resolver still enforces aut
         -horization.** *Why:* the brief requires authorization (users se
         -e only their organizations' tasks), not authentication.        
      29 +- **A failed login doesn't say what was wrong: a wrong password
         +, an unknown email and a user without a password get the same 4
         +01 and take as long.** *Why:* the answer can't be used to find 
         +out which emails have accounts.                                
      30 +- **A session lasts 7 days from login and isn't extended by use
         +. Login always issues a new token and deletes the browser's pre
         +vious session and the user's expired ones.** *Why:* a fixed lif
         +etime needs no write on every request, and a token the browser 
         +already had can't be carried into a new login.                 
      31 +- **The session cookie is `Secure` only when `NODE_ENV=producti
         +on`.** *Why:* Safari refuses Secure cookies on `http://localhos
         +t`, where the board runs.                                      
      32  - **A "page" is ≈ 500 words of prose, code blocks excluded (so
          2–3 pages ≈ 1,000–1,500 words).** *Why:* markdown has no pages.
      33  - **The 1.3 limit of 500–750 words applies to my written analys
          is only; the AI critique output has no limit.** *Why:* Task 1.3
           attaches the limit to "Your written analysis"; the summary on
          page 5 groups both items under one limit but doesn't override t
          he task text.
      34  - **The 1.3 "100x" baseline is 500 orgs and a largest project o
          f 2,000 tasks (the brief's figures), plus assumed averages: 20
          members and 10 projects per org, 300 tasks per project (1.5M ta
          sks), and 10 activity rows and 2 comments per task. At 100x tha
          t is about 150M tasks and 1.5B activity rows; the full table is
           in `docs/critique/ai-critique.md` §2.** *Why:* the brief gives
           no current volume for Part 1, so the critique reuses the brief
          's only figures and labels everything else as assumed. It treat
          s growth in breadth (more tenants) and in depth (bigger tenants
          , accumulating history) separately, because they slow different
           queries.
      35  - **RFC metrics beyond the brief's own figures are labeled as a
          ssumed.** *Why:* the brief gives only 500+ orgs, 2,000+ tasks a
          nd 6–8 s load times; any other number is an estimate, not a mea
          surement.
      36  - **Part 2 task lists are in `id` order (creation order), with
          no other sort.** *Why:* the brief asks for filtering and cursor
           pagination, not sorting, and `id` order is what the 0001 board
           index serves.
      37  - **The board is a Kanban board by status, and each column page
          s its own tasks.** *Why:* the columns are the project's custom
          statuses, and Part 3 is about this kind of board.
      30 -- **The board's dev user switcher only sets the `x-user-id` stu
         -b header, and lists the seeded users.** *Why:* reviewers can se
         -e authorization at work without a login.                       
      38 +- **The seeded users share one dev password, `taskboard-dev`, l
         +isted in both READMEs.** *Why:* reviewers can log in as each ro
         +le and see authorization at work.                              
      39  - **One assignee per task.** *Why:* the brief's "tasks with ass
          ignees" reads as the plural of tasks; one assignee keeps filter
          ing and "tasks per assignee" simple.
      40  - **Labels are organization-wide, shared by all projects.** *Wh
          y:* the brief doesn't scope labels; org-wide labels allow filte
          ring by label across projects.
      41  - **"Overdue" = due date before today in the org's timezone, an
          d the status category is not completed or canceled (decided by
          joining the status, not a stored copy).** *Why:* with custom st
          atuses the name can't say whether a task is done; at this scale
           the join is cheap and there is no second copy to keep in sync.

⏺ Now api/README.md:

⏺ Bash(python3 - <<'EOF'
      p='api/README.md'…)
  ⎿   api/README.md | 70 ++++++++++++++++++++++++++++++++++++++++++++------
     ---------
      1 file changed, 52 insertions(+), 18 deletions(-)
  ⎿  Updated api/README.md +52 -18
       1  # Task 2.1: Task Board GraphQL API
       2 
       3 -A Node.js GraphQL API (GraphQL Yoga 6, graphql 17) over the Par
         -t 1 Postgres schema with migration 0001 applied. It serves:    
       3 +A Node.js GraphQL API (GraphQL Yoga 6, graphql 17) over the Par
         +t 1 Postgres schema with migration 0001 applied (and, for login
         +, 0002). It serves:                                            
       4  - task lists with filters and cursor pagination;
       5  - a summary query;
       6  - authorization by organization membership;
       7 -- beyond the brief, Part 1's task mutations ([last section](#be
         -yond-the-brief-task-mutations)).                               
       7 +- beyond the brief, Part 1's task mutations ([section](#beyond-
         +the-brief-task-mutations));                                    
       8 +- beyond the brief, login with email and password ([last sectio
         +n](#beyond-the-brief-login)).                                  
       9 
      10  ## Run it
      11 
     ...
      15  pnpm install
      16  cp .env.example .env
      17  pnpm db:up && pnpm db:migrate   # or pnpm db:reset on an existi
          ng database
      17 -pnpm db:seed                    # prints the users' ids        
      18 +pnpm db:seed                    # prints the users' emails     
      19  pnpm api:dev                    # http://localhost:4000/graphql
           (GraphiQL in a browser)
      20  ```
      21 
      21 -Login is a dev-only stub: send the caller's user id in an `x-us
         -er-id` header. The seeded users are:                           
      22 +Every request needs a session: log in first. Each seeded user h
         +as the dev password **`taskboard-dev`**:                       
      23 
      23 -| Header value | User | Organizations |                        
      24 +| Email | User | Organizations |                               
      25  |---|---|---|
      25 -| `01970000-0000-7000-8000-00000000000a` | Ada | Acme (owner), 
         -Globex (member) |                                              
      26 -| `01970000-0000-7000-8000-00000000000b` | Ben | Acme (member) 
         -|                                                              
      27 -| `01970000-0000-7000-8000-00000000000c` | Chen | Globex (owner
         -) |                                                            
      28 -| `01970000-0000-7000-8000-00000000000d` | Dana | Acme (admin) 
         -|                                                              
      29 -| `01970000-0000-7000-8000-00000000000e` | Eli | Acme (viewer: 
         -can read, can't change tasks or be assigned one) |             
      30 -| `01970000-0000-7000-8000-00000000000f` | Fay | Globex (member
         -) |                                                            
      26 +| `ada@example.test` | Ada | Acme (owner), Globex (member) |   
      27 +| `ben@example.test` | Ben | Acme (member) |                   
      28 +| `chen@example.test` | Chen | Globex (owner) |                
      29 +| `dana@example.test` | Dana | Acme (admin) |                  
      30 +| `eli@example.test` | Eli | Acme (viewer: can read, can't chan
         +ge tasks or be assigned one) |                                 
      31 +| `fay@example.test` | Fay | Globex (member) |                 
      32 
     … +84 lines (ctrl+o to expand)

⏺ Running the README's curl example exactly as written, against your API on port
  4000:

⏺ Bash(cd /private/tmp/claude-501/s/183473838770/scratchpad && rm -f cookies.txt
      && curl -s -c cookies.txt localhost:4000/auth/login -H 'content-type:
      application/json…)
  ⎿  {"data":{"viewer":{"memberships":[{"organization":{"name":"Acme","proj
     ects":[{"id":"01a24a55-49ce-7e13-84ba-3e84a87cd9fc","name":"Mobile app
     "},{"id":"01a24a55-4985-7912-8121-171cf7cfc60f","name":"Website relaun
     … +3 lines (ctrl+o to expand)
  ⎿  Shell cwd was reset to 
     /Users/autumnleaf/Desktop/Projects/comperiscybersecurity-assessment

⏺ The example works as written. Now web/README.md, including your wording for
  the two graded 2.2 sentences:

⏺ Bash(python3 - <<'EOF'
      p='web/README.md'…)
  ⎿  2.2 explanation words: 218
     -| [`src/App.tsx`](src/App.tsx) | The shell: dev user switcher, projec
     t picker, and one Apollo client per user. |
     … +15 lines (ctrl+o to expand)
  ⎿  Updated web/README.md +35 -9
       5  - summary stats and a chart of tasks by priority;
       6  - a filter bar;
       7  - loading, error and empty states;
       8 -- beyond the brief: dragging cards between columns, and adding,
         - renaming and deleting tasks ([last section](#beyond-the-brief-
         -changing-tasks)).                                              
       8 +- beyond the brief: dragging cards between columns, and adding,
         + renaming and deleting tasks ([section](#beyond-the-brief-chang
         +ing-tasks));                                                   
       9 +- beyond the brief: a login page and Log out ([last section](#b
         +eyond-the-brief-login)).                                       
      10 
      11  ## Run it
      12 
     ...
      18  pnpm web:dev                                    # http://localh
          ost:5173
      19  ```
      20 
      20 -Vite forwards `/graphql` to the API on port 4000, so the browse
         -r stays on one origin and the API needs no CORS setup. The **De
         -v user** menu sets the `x-user-id` header that the API's login 
         -stub reads (dev only). Switch to Ben to see only Acme, or to Ch
         -en to see only Globex. Eli, an Acme viewer, gets a read-only bo
         -ard.                                                           
      21 +Vite forwards `/graphql` and `/auth` to the API on port 4000, s
         +o the browser stays on one origin and the API needs no CORS set
         +up. Log in as a seeded user: `ada@`, `ben@`, `chen@`, `dana@`, 
         +`eli@` or `fay@example.test`, each with the dev password **`tas
         +kboard-dev`** (roles in [`api/README.md`](../api/README.md#run-
         +it)). Ben sees only Acme, and Chen only Globex. Eli, an Acme vi
         +ewer, gets a read-only board.                                  
      22 
      23  ## Where the code is
      24 
     ...
      31  | [`src/components/PriorityIcon.tsx`](src/components/PriorityIc
          on.tsx) | Each priority's icon (Phosphor), colored from CSS var
          iables, shared by the chips, the chart legend and the cards. |
      32  | [`src/components/TaskCard.tsx`](src/components/TaskCard.tsx)
          | A compact card: priority icon and title, then due date, overd
          ue, labels and the assignee's initials. |
      33  | [`src/components/states.tsx`](src/components/states.tsx) | Lo
          ading skeletons, the error state (with Retry) and the empty sta
          te. Also maps errors to messages. |
      33 -| [`src/App.tsx`](src/App.tsx) | The shell: dev user switcher, 
         -project picker, and one Apollo client per user. |              
      34 -| [`src/apollo.ts`](src/apollo.ts) | The Apollo client: the `x-
         -user-id` header, plus cache rules that merge cursor pages per c
         -olumn. |                                                       
      34 +| [`src/App.tsx`](src/App.tsx) | The shell: the login page or t
         +he board, the project picker, the user and Log out, and one Apo
         +llo client per login. |                                        
      35 +| [`src/apollo.ts`](src/apollo.ts) | The Apollo client: back to
         + the login page on `UNAUTHENTICATED`, plus cache rules that mer
         +ge cursor pages per column. |                                  
      36  | [`src/graphql/`](src/graphql) | The three queries (and, beyon
          d the brief, the mutations), with hand-written types that mirro
          r `api/schema.graphql`. |
      36 -| [`src/boardFilter.ts`](src/boardFilter.ts), [`src/priority.ts
         -`](src/priority.ts), [`src/devUsers.ts`](src/devUsers.ts) | The
         - filter state and its conversion to the API's `TaskFilter`; pri
         -ority labels and colors; the seeded dev users. |               
      37 +| [`src/boardFilter.ts`](src/boardFilter.ts), [`src/priority.ts
         +`](src/priority.ts) | The filter state and its conversion to th
         +e API's `TaskFilter`; priority labels and colors. |            
      38 
      39  ## Checked
      40 
      41  - **graphql 17:** before any board code, Apollo Client 4.3.9 wa
          s installed with graphql 17.1.0 in a scratch directory: one gra
          phql copy, no peer warnings. A script against the real API then
           checked six things:
      42    - documents parse;
      42 -  - the header reaches the API;                                
      43 +  - the `x-user-id` header (the login stub at the time) reaches
         + the API;                                                      
      44    - two cursor pages merge into 40 unique tasks;
      45    - enums come back as names;
      46    - a missing user comes back as `CombinedGraphQLErrors` with c
          ode UNAUTHENTICATED;
     ...
      53    - With High + Urgent + Overdue only, the stats (15), the char
          t (4 + 11) and the columns agree.
      54    - A filter that matches nothing shows the empty state, and Cl
          ear restores the board.
      55    - With the API stopped, the board and "Load more" show the er
          ror state, and Retry recovers.
     … +48 lines (ctrl+o to expand)

⏺ The 2.2 explanation now fits the 200–300 word limit at 218 words. I'm
  correcting two lines in the browser checklist: the six-user check ran through
  the Vite proxy with curl, not in the browser, and Eli's check covered "Add
  task" and card menus, not dragging. · summary

⏺ Bash(python3 - <<'EOF'
      p='web/README.md'…)
  ⎿  api/README.md:75:| [`test/authorization.test.ts`](test/authorization.t
     est.ts) | Users see only their organizations' tasks. Covers R2 as `doc
     s/migration-0001.md` §3 sets it out, plus four other cases: another or
     … +14 lines (ctrl+o to expand)
  ⎿  Updated web/README.md +3 -2
      129  - A wrong password shows the message; the right one shows Ada'
           s board, which survives a reload.
      130  - Page scripts can't read the `session` cookie.
      131  - Log out shows the login page, the API then answers 401, and
           Back stays on the login page.
      132 -- Eli, logging in with the email in capitals, sees only Acme's
          - two projects, with no dragging, no "Add task" and no menu.   
      132 +- Eli, logging in with the email in capitals, sees only Acme's
          + two projects, with no "Add task" and no card menu.           
      133  - With Eli's session deleted in the database, the next request
            (ticking "Overdue only") shows the login page.
      134  - A logout the API never answers keeps the board, with "Couldn
           't log out. Try again."
      135  - GraphiQL on port 4000 gets the same cookie.
      136 -- All six seeded users log in and see only their organizations
          -' projects.                                                   
      136  - No errors in the console.
      137 +                                                              
      138 +Also through the Vite proxy, with curl: all six seeded users l
          +og in and see only their organizations' projects.             
⏺ The remaining mentions are deliberate: history, or the test that the old
  header no longer works. One more precision fix on line 56, then a proofread of
  the new README sections:

⏺ Bash(sed -i '' "s|  - Each seeded user sees only their organizations' projects
      (checked again after login replaced the dev user switcher).|  - Each
      seeded user sees…)
  ⎿    - A filter that matches nothing shows the empty state, and Clear res
     tores the board.
       - With the API stopped, the board and "Load more" show the error sta
     … +107 lines (ctrl+o to expand)
  ⎿  Updated web/README.md +1 -1
      53    - With High + Urgent + Overdue only, the stats (15), the char
          t (4 + 11) and the columns agree.
      54    - A filter that matches nothing shows the empty state, and Cl
          ear restores the board.
      55    - With the API stopped, the board and "Load more" show the er
          ror state, and Retry recovers.
      56 -  - Each seeded user sees only their organizations' projects (c
         -hecked again after login replaced the dev user switcher).      
      56 +  - Each seeded user sees only their organizations' projects. C
         +hecked again after login replaced the dev user switcher: Ada an
         +d Eli in the browser, all six through the Vite proxy.          
      57 
      58  ## State management and component architecture
      59 

⏺ The GraphiQL paragraph is sitting between the curl example and "Then, with a
  project id from that answer:", so "that answer" no longer refers to the curl
  output. I'm moving it below the GraphQL example. · summary

⏺ Bash(python3 - <<'EOF'
      p='api/README.md'…)
  ⎿  ```sh
     curl -s -c cookies.txt localhost:4000/auth/login -H 'content-type: app
     lication/json' \
     … +25 lines (ctrl+o to expand)
  ⎿  Updated api/README.md +2 -2
      37    -d '{"query":"{ viewer { memberships { organization { name pr
          ojects { id name } } } } }"}'
      38  ```
      39 
      40 -In a browser, log in on the board (`pnpm web:dev`) first: Graph
         -iQL on port 4000 then gets the same cookie, because cookies don
         -'t depend on the port.                                         
      41 -                                                               
      40  Then, with a project id from that answer:
      41 
      42  ```graphql
     ...
      51  }
      52  ```
      53 
      54 +To run it in GraphiQL, log in on the board (`pnpm web:dev`) in 
         +the same browser first: GraphiQL on port 4000 then gets the sam
         +e cookie, because cookies don't depend on the port.            
      55 +                                                               
      56  ## Where the logic is
      57 
      58  | File | What it does |

⏺ Docs are done. Running the full checks once more before the last commit:

⏺ Bash(pnpm typecheck 2>&1 | tail -1 && pnpm schema:check 2>&1 | tail -2 && pnpm
      test:db 2>&1 | grep -E '^ℹ (pass|fail)' && pnpm test:api 2>&1 | grep -E
      '^ℹ (pass|fail…)
  ⎿  $ tsc
     part1/schema.graphql: valid (47 types, 4 queries, 22 mutations)
     api/schema.graphql: valid (28 types, 3 queries, 4 mutations)
     … +7 lines (ctrl+o to expand)
  ⎿  (timeout 5m)

⏺ Bash(git add api/README.md docs/ASSUMPTIONS.md web/README.md && git commit -q
      -F - <<'EOF'
      Docs: login (beyond the brief, approved)…)
  ⎿  dbee35c Docs: login (beyond the brief, approved)
     e10c334 Board: login page and logout; dev user switcher removed (beyon
     d the brief, approved)
     … +6 lines (ctrl+o to expand)

⏺ All four commits are in. Updating the memory note with where things stand:

⏺ Bash(cd ~/.claude/projects/-Users-autumnleaf-Desktop-Projects-comperiscybersec
      urity-assessment/memory && python3 - <<'EOF'
      p='login-scope.md'…)
  ⎿  19:- Four commits, all done 2026-12-06 and not pushed: 15bd8ab DB, 117
     98f0 API + tests (44 API tests), e10c334 board, dbee35c docs (ASSUMPTI
     ONS #13).
  ⎿  Shell cwd was reset to 
     /Users/autumnleaf/Desktop/Projects/comperiscybersecurity-assessment

⏺ Login is in, as four commits on main, not pushed. All tests pass: 44 API tests
  (9 of them new login tests) and 8 database tests.

  ┌─────────┬────────────────────────────────────────────────────────────────┐
  │ Commit  │                              Step                              │
  ├─────────┼────────────────────────────────────────────────────────────────┤
  │ 15bd8ab │ Database: password column, sessions table (migration 0002),    │
  │         │ password hashing, seed                                         │
  ├─────────┼────────────────────────────────────────────────────────────────┤
  │ 11798f0 │ API and tests: /auth/login and /auth/logout, the session       │
  │         │ cookie, CSRF and CORS protection                               │
  ├─────────┼────────────────────────────────────────────────────────────────┤
  │ e10c334 │ Board: login page and Log out; dev user switcher removed       │
  ├─────────┼────────────────────────────────────────────────────────────────┤
  │ dbee35c │ Docs: ASSUMPTIONS #13 and both READMEs                         │
  └─────────┴────────────────────────────────────────────────────────────────┘

  scrypt's maxmem: set explicitly, and confirmed by running it. With N=2^17,
  r=8, p=1, scrypt needs a little over 128 MiB. Node's default limit (32 MiB) is
  refused, and so is exactly 128 MiB; 129 MiB works. The code sets the limit to
  twice the need, 256 MiB, worked out from the hash's own settings, so it still
  fits if the cost is raised later. Each hash takes about 250 ms. The memory
  cost is noted next to "no rate limit or lockout" in the API README's known
  limits: 128 MiB per attempt, up to 512 MiB at once on Node's 4 worker threads,
  with real logins queuing behind a flood of attempts.

  Your wording is in the graded 2.2 explanation as you gave it, with "One Apollo
  client per login" in bold like the other lead phrases. It's now 218 words.

  Checks:
  - Break checks: I broke the code six ways, and each time exactly the test
    meant to catch it failed:
    - no expiry check;
    - no CSRF plugin;
    - Yoga's default CORS back on;
    - a different error for an unknown email;
    - /auth accepting form posts;
    - logout leaving the session row.
  - Timing: the three kinds of failed login (wrong password, unknown email, no
    password) each take about 240 ms.
  - Query count: the batching test still counts 5 queries per request.
  - Browser:
    - A wrong password shows the error.
    - Login survives a reload, and page scripts can't read the cookie.
    - Logout, then Back, still shows the login page.
    - Eli gets a read-only board.
    - Deleting a session in the database while the board is open sends the next
      request to the login page.
    - A failed logout keeps the board and shows an error.
    - GraphiQL on port 4000 gets the same cookie.
  - Curl: all six seeded users log in and see only their organizations'
    projects. The README's curl example works as written.

  Things you should know:
  - I reset your dev database in step 1 (db:reset and then db:seed), so any
    changes you'd made on the board since the last seed are gone. I checked
    against the previous seed that the generated tasks are identical.
  - Your dev servers kept running. The API's watch mode picked up the new code,
    and Vite restarted itself for the new /auth proxy. I logged Ada out at the
    end.
  - One change outside the plan: a one-line flag in the root tsconfig.json, the
    same one api/ already sets. The seed now imports a local .ts file, which
    Node needs written with its .ts extension.
  - A cookie-name clash: your browser has 8 other cookies on localhost from
    other projects, and cookies are shared across ports. Another local app that
    sets a cookie named session would overwrite this one, which would log you
    out of the board.

  Should I rename the cookie from session to taskboard_session (code, tests and
  docs) as a fifth commit?

✻ Brewed for 17m 25s · done 1:36 PM

❯ yes rename it to taskboard_session as a fifth commit then push                

  Searched for 1 pattern (ctrl+o to expand)

⏺ Six code and test files plus two README lines reference the cookie, and I'm
  renaming them all. I'm also adding a 401 test so a valid token under the plain
  name session doesn't log anyone in. · summary

⏺ Bash(sed -i '' -E 's/`session=\$\{/`taskboard_session=${/g;
      s/'"'"'session=not-a-token'"'"'/'"'"'taskboard_session=not-a-token'"'"'/'
      api/test/helpers.ts api/test/au…)
  ⎿  api/test/authorization.test.ts:146:    ['a live token under another co
     okie name', { cookie: `session=${liveSession}` }],
     ---
     … +7 lines (ctrl+o to expand)
  ⎿  Updated api/README.md +1 -1
      159  - **Passwords:** scrypt with OWASP's parameters (N=2^17, r=8,
           p=1), in [`db/password.ts`](../db/password.ts). Each hash keep
           s its parameters, so the cost can be raised later.
      160  - **One answer for every failed login.** A wrong password, an
           unknown email and a user without a password get the same statu
           s and body. An unknown email is checked against a dummy hash,
           so it takes as long (about 240 ms each in the tests).
      161  - **Sessions** are rows in `sessions` (migration 0002) and las
           t 7 days from login. The cookie holds a random 32-byte token,
           and the row's id is its SHA-256, so the table can't be turned
           back into cookies. The lookup joins the query that already loa
           ds the caller's memberships, so the batching test still counts
            5 queries.
      162 -- **The cookie:** `session=…; HttpOnly; SameSite=Strict; Path=
          -/; Max-Age=604800`, plus `Secure` when `NODE_ENV=production`. 
      162 +- **The cookie:** `taskboard_session=…; HttpOnly; SameSite=Str
          +ict; Path=/; Max-Age=604800`, plus `Secure` when `NODE_ENV=pro
          +duction`. It is named for the app because a browser sends a ho
          +st's cookies to every port on it: a plain `session` from anoth
          +er app on `localhost` would overwrite it.                     
      163  - **CSRF and CORS, in three layers:**
      164    1. `SameSite=Strict`: requests started by other sites carry
           no cookie.
      165    2. `cors: false`: no other origin may read answers or pass a
            preflight. Yoga's default echoes any origin with credentials.
  ⎿  Updated api/src/auth.ts +5 -1
      18  import { sessions, users } from '../../db/schema.ts';
      19  import type { Db } from './app.ts';
      20 
      21 -export const SESSION_COOKIE = 'session';                       
      21 +/**                                                            
      22 + * Named for the app: a browser sends a host's cookies to every
         + port on it, so a plain `session`                              
      23 + * set by another app on localhost would overwrite this one.   
      24 + */                                                            
      25 +export const SESSION_COOKIE = 'taskboard_session';             
      26  /** A session ends this long after login; using it doesn't exte
          nd it. */
      27  const SESSION_DAYS = 7;
      28 
  ⎿  Updated api/test/auth.test.ts +7 -7
      49    assert.ok(header, 'no Set-Cookie header');
      50    const [pair, ...attributes] = header.split(';').map((part) =>
           part.trim());
      51    const [name, token] = pair.split('=');
      52 -  assert.equal(name, 'session');                               
      52 +  assert.equal(name, 'taskboard_session');                     
      53    return { token, attributes };
      54  }
      55 
      56  async function viewerWith(token: string) {
      57 -  const response = await jsonPost('/graphql', { query: '{ viewe
         -r { id } }' }, { cookie: `session=${token}` });                
      57 +  const response = await jsonPost('/graphql', { query: '{ viewe
         +r { id } }' }, { cookie: `taskboard_session=${token}` });      
      58    return { status: response.status, viewerId: (await response.j
          son()).data?.viewer.id };
      59  }
      60 
     ...
      148    const token = await createSession(api.pool, ada);
      149    const formLogout = await api.request('/auth/logout', {
      150      method: 'POST',
      151 -    headers: { 'content-type': 'application/x-www-form-urlenco
          -ded', cookie: `session=${token}` },                           
      151 +    headers: { 'content-type': 'application/x-www-form-urlenco
          +ded', cookie: `taskboard_session=${token}` },                 
      152    });
      153    assert.equal(formLogout.status, 415);
      154    assert.equal((await viewerWith(token)).status, 200, 'the ses
           sion survives');
     ...
      170    const { token } = sessionCookieOf(await login('ada@example.t
           est', PASSWORD));
      171    assert.equal((await viewerWith(token)).status, 200);
      172 
      173 -  const response = await jsonPost('/auth/logout', {}, { cookie
          -: `session=${token}` });                                      
      173 +  const response = await jsonPost('/auth/logout', {}, { cookie
          +: `taskboard_session=${token}` });                            
      174    assert.equal(response.status, 204);
      175    const cleared = sessionCookieOf(response);
      176    assert.equal(cleared.token, '');
     ...
      189    assert.equal(await sessionExists(expired), false);
      190 
      191    // Someone else logs in on the same browser, which still sen
           ds Ada's cookie.
      192 -  const { token: second } = sessionCookieOf(await login('bob@e
          -xample.test', PASSWORD, { cookie: `session=${first}` }));     
      192 +  const { token: second } = sessionCookieOf(await login('bob@e
          +xample.test', PASSWORD, { cookie: `taskboard_session=${first}`
          + }));                                                         
      193    assert.notEqual(second, first);
      194    assert.equal(await sessionExists(first), false);
      195    assert.deepEqual(await viewerWith(second), { status: 200, vi
           ewerId: bob });
     ...
      207  });
      208 
     … +14 lines (ctrl+o to expand)
  ⎿  Updated api/test/authorization.test.ts +7 -4
      23  let X: string, Y: string, loner: string;
      24  let orgA: string, orgB: string, projectA: string, projectB: str
          ing;
      25  let tasksA: string[], tasksB: string[], deletedA: string;
      26 -let expiredSession: string;                                    
      26 +let expiredSession: string, liveSession: string;               
      27 
      28  const api = setupApi(async (pool) => {
      29    [X, Y, loner] = [await createUser(pool, 'X'), await createUse
          r(pool, 'Y'), await createUser(pool, 'No orgs')];
      30    expiredSession = await createSession(pool, X, '-1 minute');
      31 +  liveSession = await createSession(pool, X);                  
      32    orgA = await createOrg(pool);
      33    orgB = await createOrg(pool);
      34    await addMember(pool, orgA, X, 'owner');
     ...
      139  test('requests without a live session are rejected before any 
           resolver runs', async () => {
      140    const cases: [string, Record<string, string>][] = [
      141      ['no cookie', {}],
      141 -    ['a malformed cookie', { cookie: 'session=not-a-token' }],
      142 -    ['an unknown token', { cookie: `session=${randomBytes(32).
          -toString('base64url')}` }],                                   
      143 -    ['an expired session', { cookie: `session=${expiredSession
          -}` }],                                                        
      142 +    ['a malformed cookie', { cookie: 'taskboard_session=not-a-
          +token' }],                                                    
      143 +    ['an unknown token', { cookie: `taskboard_session=${random
          +Bytes(32).toString('base64url')}` }],                         
      144 +    ['an expired session', { cookie: `taskboard_session=${expi
          +redSession}` }],                                              
      145 +    // Only the app's own cookie name counts, not another loca
          +l app's `session`.                                            
      146 +    ['a live token under another cookie name', { cookie: `sess
          +ion=${liveSession}` }],                                       
      147      // The old login stub's header, with a real user's id: it 
           names nobody now.
      148      ['x-user-id without a cookie', { 'x-user-id': X }],
      149    ];
  ⎿  Updated api/test/helpers.ts +1 -1
      88        const headers: Record<string, string> = { 'content-type':
           'application/json' };
      89        if (userId) {
      90          if (!tokens.has(userId)) tokens.set(userId, createSessi
          on(pool, userId));
      91 -        headers.cookie = `session=${await tokens.get(userId)}`;
      91 +        headers.cookie = `taskboard_session=${await tokens.get(
         +userId)}`;                                                     
      92        }
      93        const response = await yoga.fetch('http://test/graphql',
          {
      94          method: 'POST',
  ⎿  … +1 file changed
     web/README.md

⏺ The only remaining plain session= is the new test case, on purpose. Running
  typecheck and the tests:

⏺ Bash(pnpm typecheck 2>&1 | tail -1 && pnpm test:api 2>&1 | grep -E '^ℹ
      (tests|pass|fail)|^✖' && sed -n 138,150p api/test/authorization.test.ts)
  ⎿  $ tsc
     ℹ tests 44
     ℹ pass 44
     … +21 lines (ctrl+o to expand)
  ⎿  (timeout 5m)

⏺ 44/44 pass. A quick break check that the new case really tests the name: a
  reader that accepts any name ending in session should fail it.

⏺ Bash(cp api/src/auth.ts
      /private/tmp/claude-501/s/183473838770/scratchpad/auth.ts.bak && sed -i ''
      's/pair.slice(0, eq).trim() === SESSION_COOKIE/pair.slice(0, eq).t…)
  ⎿  1
     ✖ requests without a live session are rejected before any resolver run
     s (4.499375ms)
     … +7 lines (ctrl+o to expand)

⏺ The broken reader fails the test, and the file is restored to the rename
  alone. Rechecking in the browser that the renamed cookie is still hidden from
  page scripts:

  Called claude-in-chrome 3 times (ctrl+o to expand)

⏺ Ben's login survives a reload, and he sees only Acme. The tool hides any
  result whose key mentions a session, so I'll ask the question differently:

  Called claude-in-chrome 4 times (ctrl+o to expand)

⏺ Bash(git add api/src/auth.ts api/test/auth.test.ts
      api/test/authorization.test.ts api/test/helpers.ts api/README.md
      web/README.md && git status --short && git commit…)
  ⎿  M  api/README.md
     M  api/src/auth.ts
     M  api/test/auth.test.ts
     … +13 lines (ctrl+o to expand)

⏺ Pushing the five commits to origin/main:

⏺ Bash(git push origin main 2>&1 | tail -3 && git status -sb | head -1)
  ⎿  To abhithakur7:abhithakur7/comperiscybersecurity-assessment.git
        b35704a..e3ac734  main -> main
     ## main...origin/main
  ⎿  (timeout 2m)

⏺ Bash(cd ~/.claude/projects/-Users-autumnleaf-Desktop-Projects-comperiscybersec
      urity-assessment/memory && python3 - <<'EOF'
      p='login-scope.md'…)
  ⎿  13:- The user chose database sessions over a signed cookie: random tok
     en in an httpOnly SameSite=Strict cookie named `taskboard_session`, SH
     A-256 of it in a `sessions` table (migration 0002), 7 days fixed.
     … +5 lines (ctrl+o to expand)
  ⎿  Shell cwd was reset to 
     /Users/autumnleaf/Desktop/Projects/comperiscybersecurity-assessment

⏺ The session cookie is now named taskboard_session, committed as e3ac734. All
  five login commits are pushed to origin/main, and main matches origin/main.

  - Rename: the cookie name changed in the API code, the tests and both READMEs.
    The code and the API README say why: a browser sends a host's cookies to
    every port on it, so another local app's session cookie would overwrite this
    one.
  - New test case: a valid token sent under the plain name session gets a 401.
    If the API accepted any cookie name ending in "session", this case fails.
    All 44 API tests pass.
  - Browser: Ben logs in, stays logged in after a reload, and sees only Acme.
    Page scripts can't read the cookie. Log out shows the login page, and the
    API then answers 401. I logged out and closed my tab.

  Your dev servers are still running. The API picked up the rename on its own,
  so a login from before the rename would need logging in again; I didn't have
  one open.

✻ Churned for 1m 39s · done 1:38 PM