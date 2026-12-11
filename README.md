# Auth API — FlyRank Backend AI Engineering, BE-03

A small Express API that does real authentication: sign up, log in, log out, one public route and one route that only opens for a valid bearer token. Passwords are hashed with bcrypt, the server issues signed JWTs, and a single reusable middleware guards the protected routes. Sessions are tracked in Postgres so logging out actually kills the token instead of just forgetting it on the client.

Built for week 4 assignment **BE-03 — Auth: Login & protect** in the FlyRank AI Internship, Backend AI Engineering track.

## Why the identity provider is my own Postgres and not Supabase

The brief uses Supabase Auth as the identity provider. This build keeps the same five endpoints, the same JWT flow and the same status codes, but issues and verifies the tokens itself, with users and sessions in Postgres. Two reasons: the FlyRank Q&A answers that you may use any resources at your disposal for these assignments, and this way the whole flow runs and is testable from a single `docker`-free environment with no third-party account or keys. Everything the brief asks you to demonstrate — hashing, issuing a JWT, parsing the `Bearer` header, verifying the token, revoking it on logout — is visible in this repo instead of hidden inside an SDK.

## Setup

```bash
cp .env.example .env      # then edit DATABASE_URL and JWT_SECRET
npm install
npm start                 # http://localhost:3000
```

`npm start` loads `.env` through `node --env-file-if-exists=.env`, so nothing secret lives in the code. `.env` is git-ignored; `.env.example` is committed with placeholder values.

| Variable | What it is |
| --- | --- |
| `DATABASE_URL` | Postgres connection string, e.g. `postgres://postgres:dev@localhost:5432/auth` |
| `JWT_SECRET` | the string used to sign tokens. Use a long random value; changing it invalidates every issued token |
| `PORT` | port for the API (default 3000) |

On startup the app creates the `users` and `sessions` tables if they are missing, so a fresh database needs no manual SQL.

## Endpoints

| Method | Path | Auth | What it does | Success | Errors |
| --- | --- | --- | --- | --- | --- |
| GET | `/` | no | Lists the endpoints | 200 | — |
| GET | `/health` | no | Checks the database | 200 | 503 when Postgres is unreachable |
| GET | `/public/info` | no | Public payload, no token needed | 200 | — |
| POST | `/auth/signup` | no | Creates an account from `{ email, password }` | 201 | 400 missing/invalid input, 400 email already used |
| POST | `/auth/login` | no | Returns `access_token` (JWT), `token_type`, `expires_in`, `user` | 200 | 400 missing input, 401 `Invalid login credentials` |
| GET | `/protected/profile` | Bearer | The logged-in user | 200 | 401 missing, invalid, expired or revoked token |
| POST | `/auth/logout` | Bearer | Revokes the session behind the token | 204 | 401 missing, invalid, expired or revoked token |

Errors are JSON: `{ "error": "..." }`.

## The flow, with real responses

```
$ curl -i -X POST http://localhost:3000/auth/signup -H "Content-Type: application/json" \
    -d '{"email":"omar@example.com","password":"correct-horse-battery"}'
HTTP/1.1 201 Created
{"user":{"id":1,"email":"omar@example.com","created_at":"2026-12-11T19:15:30.825Z"}}

$ curl -s -X POST http://localhost:3000/auth/login -H "Content-Type: application/json" \
    -d '{"email":"omar@example.com","password":"correct-horse-battery"}'
{"access_token":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...","token_type":"Bearer","expires_in":3600,"user":{"id":1,"email":"omar@example.com"}}

$ curl -i http://localhost:3000/protected/profile -H "Authorization: Bearer $TOKEN"
HTTP/1.1 200 OK
{"user":{"id":1,"email":"omar@example.com","created_at":"..."},"note":"You are seeing this because your bearer token checked out."}

$ curl -i http://localhost:3000/protected/profile -H "Authorization: Bearer $TOKEN_WITH_ONE_CHARACTER_CHANGED"
HTTP/1.1 401 Unauthorized
{"error":"Invalid or expired token"}

$ curl -i -X POST http://localhost:3000/auth/logout -H "Authorization: Bearer $TOKEN"
HTTP/1.1 204 No Content

$ curl -i http://localhost:3000/protected/profile -H "Authorization: Bearer $TOKEN"
HTTP/1.1 401 Unauthorized
{"error":"Invalid or expired token"}
```

That last pair is the point of the `sessions` table: the token is still cryptographically valid after logout, but its `jti` is marked revoked, so the guard refuses it.

## How the guard works

`auth.js` exports one middleware, `requireAuth`. It splits the `Authorization` header on the space, insists on the `Bearer` scheme, verifies the signature and expiry with `jsonwebtoken`, checks the `jti` against the `sessions` table, loads the user, and only then calls `next()`. Routes that need a logged-in user just list it: `app.get('/protected/profile', requireAuth, handler)`. A missing header gets 401 `Missing bearer token`; anything that fails verification gets 401 `Invalid or expired token`, so a probe cannot tell a wrong secret from an expired one.

## Swagger UI

`/docs` serves the OpenAPI description in `openapi.json`, which declares a `bearerAuth` security scheme of type `http` / `scheme: bearer`. Click **Authorize** in Swagger, paste the token from `/auth/login`, and `/protected/profile` and `/auth/logout` can be called straight from the browser; the padlock icon marks both. (`/public/info` stays unlocked.)

## How it was built

| Stage | Commit | What changed |
| --- | --- | --- |
| 0 | `Stage 0: server and database client` | Express app, Postgres pool, `users` and `sessions` tables created on boot, `.env.example`, `.gitignore` |
| 1 | `Stage 1: signup and login routes` | bcrypt hashing, `POST /auth/signup` (201/400), `POST /auth/login` (200/400/401) issuing a JWT |
| 2 | `Stage 2: public route and protected route` | `GET /public/info` open, `GET /protected/profile` wired behind the guard |
| 3 | `Stage 3: token verification in the guard` | `requireAuth` verifies signature and expiry, checks the session is live, returns 401 otherwise |
| 4 | `Stage 4: logout revokes the session` | `POST /auth/logout` marks the `jti` revoked and returns 204 |
| 5 | `Stage 5: Swagger UI with bearer auth` | `openapi.json` with the `bearerAuth` scheme, served at `/docs` |
| 6 | `Stage 6: README` | this file |

Not built: the optional Stage 7 "AI rematch" — there is no `ai-version/` here.

## Verified

Every row of the table above was run against a real PostgreSQL server: 201 on signup, 400 on a duplicate email and on missing fields, 401 on a wrong password, 200 on login, 200 on `/public/info` with no token, 401 with no token and with one character changed, 200 with a good token, 204 on logout, and 401 on the same token after logout. `/docs` returns 200.

Built with AI assistance for the code and these notes; every checkpoint was run before its commit.
