---
name: external-user-api
description: "Reference pattern for a Glyvio plugin that exposes an API consumed by a fully separate, non-Glyvio-authenticated application — an Angular/React/Flutter/mobile portal, a public-facing site, anything outside the internal Glyvio app shell. Covers the ExternalUser auth model (invite links, password login, token expiration, attempt limit and password reset via externalUserService), the read/write/report routing convention, multi-tenant scoping, security patterns for external-facing controllers, the framework-agnostic frontend integration contract, and the workspace docs structure (shared REQUIREMENTS.md + per-project AGENTS.md). Does NOT prescribe how ExternalUser maps to a business identity (person, supplier, employee, ...) — that's project-specific and must be asked, never assumed. Does NOT cover report/dashboard *content* design (Plotly, KPI layout) — see the report-building skill/agent for that."
---
<!-- Generated from src/skills/external-user-api/SKILL.md by tools/generate.py. Edit the source, not this file. -->
# Skill: External User API (plugin + separate app)

Reference pattern for the shape "a Glyvio plugin exposes an API; a fully separate application — any frontend framework, even mobile — consumes it as the only client that matters." Built and validated across a real project (Angular portal + Glyvio plugin), covering auth, multi-tenant scoping, controller security, the frontend contract, and the docs structure that kept a two-repo project coherent across many sessions.

This is a **pattern reference**, not a code generator — apply the parts that fit, adapt the parts that are project-specific (flagged explicitly below), and always prefer an existing narrower skill (`create-controller`, `create-custom-page`, `modify-manifest`, `glyvio-custom-page-agent`, etc.) for the actual artifact once the pattern below has told you what to build.

---

## ⚠️ Ask first, never assume: how does `ExternalUser` map to a business identity?

`glyvio_entity.ExternalUser` is just an authenticated identity — it proves *someone outside Glyvio* is calling, nothing more. How that identity resolves to an actual business record (a person, a company/client, a supplier, an employee, an account) is **entirely project-specific** and must be **asked**, not assumed or copied from a prior project:

- In the reference project this was `external_user.person_id → person → client_person → client` (many-to-many — one person could reach more than one client).
- A different project might link `ExternalUser` directly to a `Supplier`, to an `Employee`, 1:1 instead of N:N, or through an entirely different chain.

**Before writing any resolution service, ask the operator**: what does this external user represent, and what's the exact chain (if any) from `ExternalUser` to the record(s) they're allowed to see? Only once that's answered does the rest of this pattern (multi-scope support, `{scope}Id?` params, the `external_{scope}_list` controller) apply — see "Multi-tenant / multi-scope resolution" below, which is written generically in terms of "scope" precisely so it doesn't presume person/client.

---

## 🔑 Auth model (platform-native, don't reimplement)

- `ExternalUser` authenticates via JWT, validated **natively by the platform** — no manual JWT parsing/verification in plugin code.
- Two equivalent ways to send it, both accepted identically by the platform:
  - Header: `Authorization: Bearer <jwt>` — used by any real HTTP client (the frontend's own API calls).
  - Query string: `?auth_token=<jwt>` — used when a link must open in a new tab with no way to attach a custom header (e.g. `<a href target="_blank">`). Confirmed: `?auth_token=malformed` fails the exact same way as a malformed `Authorization` header (`400 invalid_token`) — it's the same validation path, just a different transport.
- A controller receives the resolved `externalUser: glyvio_entity.ExternalUser` as the second argument to `handle(request, externalUser)` — never re-derive identity from the raw token yourself.
- **The token is issued by the platform, never signed by plugin code.** When the `ExternalUser` is created, fill the required `token` column with any placeholder (e.g. `uuidService.v4()`); the platform replaces it with a long-lived JWT, and reading `token` back gives the `auth_token` of an access link (`{portal URL}?auth_token={token}`). An "invite by link" flow is just: create the `ExternalUser` → read `token` back → deliver the link.
  - **Saving an existing `ExternalUser` no longer changes its token** (core 0.13.37+): updates ignore `token`. To issue a new token — with an expiration — use `externalUserService.updateExternalUserToken` (see "Password login, token expiration and password reset" below); the previous token stops working immediately.
  - To revoke all access, delete the `ExternalUser` (`deleted = true`): requests with its token are refused.
  - Treat the token as a credential: only internal routes/screens with an internal permission may show it. The only `public` route that may return a token is your own login (or password-reset) controller, right after checking the credentials.
- Controllers are framework-managed entrypoints: **never instantiate a controller manually**, inject
  one, or call another controller's `handle()` for reuse. Each route must extend
  `ExternalSimpleController` (or the applicable controller base) and be registered with
  `@Controller`. Extract shared authorization/business logic to a typed non-controller service,
  strategy, or helper; otherwise implement it in the new controller.

---

## 🔐 Password login, token expiration and password reset (core 0.13.37+)

When the portal needs its own login (instead of, or besides, invite links), use **`glyvio_core.externalUserService`** on the server. Never hash passwords, sign tokens or count attempts in plugin code — the platform does it:

| Method | What it does |
| --- | --- |
| `hashPassword(externalUserId, password): void` | Stores only a bcrypt hash of the password (replaces the previous one). Errors: `password_is_required`, `password_too_long` (over 72 bytes UTF-8), `external_user_not_found` (missing or deleted). |
| `validatePassword(externalUserId, password): boolean` | `true` only if the password matches. `false` also for a missing/deleted user, a user without password, or a **locked** user. |
| `updateExternalUserToken(externalUserId, expiresAt: Date): string` | Issues a new access JWT valid until `expiresAt` and makes it the current token (the previous one dies immediately). Errors: `invalid_expiration` (past or over 150 years), `external_user_not_found`. "No expiration" = a far date. |
| `createPasswordResetToken(externalUserId, expiresAt: Date): string` | Single-use reset token `<id>.<random>` (256 bits), valid up to **24 h**; only its SHA-256 hash is stored, and a new request replaces the previous one. |
| `resetPasswordWithToken(resetToken, newPassword): boolean` | Valid token: sets the new password, consumes the token, clears the attempts and **revokes the current access token** (call `updateExternalUserToken` to log the user in). Wrong, expired or used token: `false`. An invalid new password throws and does not consume the token. |
| `resetPasswordAttempts(externalUserId): void` | Clears the failed attempts and the lock (e.g. support unlocking a user). |

Rules the platform enforces:

- **Attempt limit:** 5 consecutive wrong passwords lock the login for 1 min; each further error after the lock expires doubles it (2, 4, 8… up to 60 min). While locked, `validatePassword` returns `false` even for the right password, and attempts don't count. The right password, a password reset or `resetPasswordAttempts` clear the counter. The counter is saved in its own transaction, so it counts even when your controller throws on a wrong password.
- **Never reset the attempts after a failed login** — that disables the limit. A generic save of `ExternalUser` can only clear `password_failed_attempts`/`password_locked_until` (any other value is ignored), and never writes `password_hash` or the reset columns.
- **Expired tokens** are refused on `external/*` routes (`401 expired_token`).
- The methods need no session (login runs without one) and **check no permission**: authorization is yours — which `ExternalUser` matches the login identifier, rate limits per IP, what to tell the user.
- `hashPassword`, `updateExternalUserToken`, `createPasswordResetToken`, `resetPasswordWithToken` and `resetPasswordAttempts` write: call them from write routes (`custom/public/sync/...` for public login/reset, `external/write` for "change my password"). `validatePassword` works on any route.

Recommended flows (the mapping from login identifier — e-mail, document… — to `externalUserId` is project-specific, see the first section):

```ts
// public login (custom/public/sync/{cid}/portal_login)
const id = findExternalUserIdByLogin(request.body.login); // project-specific; undefined when not found
if (!id || !glyvio_core.externalUserService.validatePassword(id, request.body.password)) {
  throw new glyvio_core.GlyvioError({ message: 'invalid_credentials', arguments: {} }); // same answer for every failure
}
const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
return { token: glyvio_core.externalUserService.updateExternalUserToken(id, expiresAt), expiresAt: expiresAt.toISOString() };

// public "forgot my password": always answer the same, whether the login exists or not
const id = findExternalUserIdByLogin(request.body.login);
if (id) {
  const resetToken = glyvio_core.externalUserService.createPasswordResetToken(id, new Date(Date.now() + 30 * 60 * 1000));
  sendResetLink(id, `${portalUrl}/reset?t=${encodeURIComponent(resetToken)}`); // e-mail/SMS: project-specific
}
return { ok: true }; // never return the reset token itself

// public "new password" screen
if (!glyvio_core.externalUserService.resetPasswordWithToken(request.body.resetToken, request.body.password)) {
  throw new glyvio_core.GlyvioError({ message: 'invalid_or_expired_link', arguments: {} });
}
```

Frontend: treat `401 expired_token` like any other auth failure (send the user to the login screen).

---

## 🛣️ Routing convention

```
POST {BASE_URL}/custom/external/read/{companyId}/{path}    — queries, no side effects
POST {BASE_URL}/custom/external/write/{companyId}/{path}   — mutations
GET  {BASE_URL}/custom/external/page/{companyId}/{path}?...&auth_token=<jwt>    — opened as a plain link, not called via the app's HTTP client
```

> ⚠️ **`{BASE_URL}` is the API base, which is frequently NOT the app's host.** In several
> environments the app serves only static assets while the API lives on another host (or under a
> prefix such as `/web-api`). Pointing at the app host returns the SPA's fallback HTML with HTTP
> 200 — no error, just the wrong body. Never hardcode or guess it: ask the Glyvio operator for the
> API base URL of the target environment.
>
> The private (internal, logged-in user) counterpart of the `page` route is
> `{BASE_URL}/custom/private/page/{companyId}/{path}` (open it from the app with `openCustomPage`,
> which attaches the session), and the unauthenticated one is
> `{BASE_URL}/custom/public/page/{companyId}/{path}` — the access segment and the auth parameter
> always change together.
>
> ⚠️ **Migration in progress: `report` → `page`.** This route used to be `…/report/…`; that
> segment is now reserved for the **Report Record** model (`glyvio_entity.Report`, configured in
> the app, not in code). Use `page` for anything new; the legacy `report` segment still responds
> while the migration lands.

- `read` vs `write` is a **semantic** split, not enforced by the platform — respect it consistently so the frontend's own read/write service methods stay meaningful, and so nothing that mutates data hides behind a `read` call.
- `page` is not exclusive to dashboards — it's the right prefix for **any** route meant to be opened as a direct link (new tab, no custom headers), using the `auth_token` query-string auth described above. If the "report" is an actual dashboard/visualization, this skill stops at the routing/auth wiring — hand off the content itself (KPIs, charts, layout) to the `create-custom-page` skill / `glyvio-custom-page-agent`. If it's some other kind of "open this in a new tab" resource, the `page` prefix + `auth_token` pattern still applies even though there's no dashboard involved.
- Controller shape:
  ```typescript
  @glyvio_core.Controller({
    path: 'external_thing_get',
    allowPrivateAccess: false,
    allowPublicAccess: false,
    allowExternalUserAccess: true,
  })
  export class ExternalThingGetController extends glyvio_core.ExternalSimpleController<
    ExternalThingGetRequest,
    ExternalThingGetResponse
  > {
    handle(request: glyvio_core.WebRequest<ExternalThingGetRequest>, externalUser: glyvio_entity.ExternalUser): ExternalThingGetResponse {
      // ...
    }
  }
  ```

---

## 🏢 Multi-tenant / multi-scope resolution

Once the operator has answered the "ask first" question above and there's a concrete resolution chain, most external APIs need the same shape:

1. A small service module (e.g. `external_*_access_service.ts`) with `resolve*ForExternalUser(externalUser, scopeId?)`-style functions — one place that knows the resolution chain, reused by every controller instead of re-deriving it.
2. If the external user can reach **more than one** scope (client/account/whatever the operator defined): every controller request gets an optional `{scope}Id?: string` field, defaulting to the first/only resolved scope when omitted (backward-compatible for the common single-scope case).
3. A dedicated no-body list controller (`external_{scope}_list`) returning every scope the caller can reach, so the frontend can show a picker when there's more than one and pass the chosen id back on every subsequent call.
4. If the external identity has a real display name available through the resolution chain, surface it from the same list controller (e.g. `{ personName, items }`) — saves the frontend a separate "who am I" round trip.

---

## 🔒 Controller security patterns worth reusing

- **Revalidate every foreign key the caller sends — never trust a client-supplied id.** Look it up scoped to the resolved scope/identity; if it doesn't resolve inside that scope, treat it exactly like "doesn't exist."
- **Generic errors for scope violations.** Don't distinguish "this record doesn't exist" from "it exists but isn't yours" in the error message — that distinction is itself information leakage.
- **No `AppUser` session exists for an external user** — use `glyvio_core.entityService.saveEntityWithoutPermission(entity)` / `saveListWithoutPermission([...])` (not `saveEntity`/`saveList`, which check permissions against a session that doesn't exist here).
- **NOT NULL FK to `AppUser` on content the external user "creates"** (e.g. an audit/timeline entry with a mandatory `userId`): resolve a stable system/service `AppUser` once (by name, cached) to satisfy the FK, and — if the real external identity's name should be *displayed* — add a separate nullable `authorName`-style field alongside it, populated from the resolution chain. Reads should prefer the nullable display name when present, falling back to the system user's name for content that didn't originate externally.
- **Pre-generate ids with `glyvio_core.uuidService.v4()`** before a save whenever a just-created id is needed later in the same request (e.g. to link a second entity to it) — this pattern already exists elsewhere in Glyvio server code; it's not external-API-specific but comes up constantly here because external creates often need to link a freshly-created id to another freshly-created row in the same request. `glyvio_core.entityService.saveListWithoutPermission([entityA, entityB, ...])` saves a mixed batch in one call when both need to land together (verified: batch saves of unrelated entity types in one array do work).
- **FKs are validated inside the same batch.** A mixed `saveListWithoutPermission([...])` works for unrelated entities, but a row pointing to *another row of the same batch* through a checked FK can fail with `400 invalid_value_for_field` (confirmed: `person.main_person_contact_id` → a `person_contact` saved in the same list). Save the batch without that FK, then set it afterwards (`entityService.saveInputWithoutPermission({ main_person_contact_id }, 'person', personId)`).
- **Serialize "claim a unit" writes with `glyvio_core.lockService` — it fails fast, it doesn't wait.** For reservations/stock claims, acquire one lock per unit (e.g. `` `myplugin:stock:${id}` ``), in sorted id order to avoid deadlocks, re-check availability *after* acquiring, and release in `finally`. When another request holds the lock, `acquireLock` does **not** block: the request ends with `400 {"errors":[{"reason":"cannot_acquire_lock"}]}` (confirmed: 4 simultaneous reservations of the same item → 1 success, 3 × `cannot_acquire_lock`). Document `cannot_acquire_lock` in the API contract as "retry". Open question: the lock is released in `finally`, before the transaction commits — a request landing exactly in that window could still read pre-commit state.
- **Set `userGroupId` on every new entity before saving.** There is no AppUser session to infer it from here: resolve the authorized group from the external identity's already-validated business scope, or inherit it from the owner entity for child/join records. Never accept a client-supplied group id as the authorization decision and never default it blindly to `core_admin`.

---

## 📱 Frontend integration contract (framework-agnostic — Angular, React, Flutter, native mobile alike)

None of this is Angular-specific; adapt the mechanism (interceptor, middleware, whatever the framework calls it) but keep the contract:

1. **Capture the JWT once**, typically from `?auth_token=` on first load (a link the user was sent), then persist it (localStorage / secure device storage / whatever the platform's durable-storage primitive is) so the session survives a reload — an explicit product decision, not a default; confirm persistence duration/storage choice with the operator rather than assuming "never persist" or "always persist forever."
2. **Every call is a POST with a JSON body** — including "read" ones. This is not a REST GET/PUT/DELETE convention; don't build the client assuming it is.
3. **Resolve scope once, inject it everywhere.** Call the `external_{scope}_list` endpoint once per session (cache in memory, optionally persist the chosen id), show a picker UI only when there's more than one, and inject the chosen `{scope}Id` into every subsequent request body automatically (an interceptor/middleware layer, not per-call plumbing in every service method).
4. **Map specific error shapes to UX**, don't just show a generic failure for everything:
   - `401`/`403`, or a `400` whose body reports a token-related reason → treat as "access denied" / force re-auth.
   - A `428` with an empty body → the company/environment is still initializing; retry with backoff (a few attempts, capped), not an immediate hard failure.
   - A `400` with a specific business-error `reason` → surface that reason as a user-facing message, don't lump it in with access-denied handling.
   - **Real body shapes (confirmed live):** a `throw new glyvio_core.GlyvioError({ message: 'not_found' })` reaches the client as `400 {"type":"validation","errors":[{"reason":"not_found","args":{"jsMessage":"not_found",...}}]}` — the code is in `errors[0].reason`, not in a top-level `message`. A missing token is `401`; an invalid/revoked token (or a token the platform can't resolve to an `ExternalUser`) is `403 {"type":"permission","permission":"non_informed"}`. Platform-raised errors use the same `validation` shape with their own reason (e.g. `cannot_acquire_lock`, `invalid_value_for_field`, `invalid_query`). Throwing short, stable codes as the `GlyvioError` message gives the frontend a clean `reason` to switch on.
   - Keys whose value is `null` are **omitted** from JSON responses — the client must treat "missing" and `null` as the same.
   (The exact status/reason table is project-specific — this is the *shape* to build, not literal values to copy.)

---

## 📄 Workspace docs structure

The structure that kept a two-repo (plugin + app) project coherent across many sessions, worth reusing verbatim:

```
workspace-root/
  AGENTS.md              — index only: what each project is, pointer to REQUIREMENTS.md, current phase/status
  REQUIREMENTS.md         — the ONE shared source of truth: data model, business rules, full API contract.
                            Used by BOTH sides. Any scope change lands here FIRST, before code.
                            Include a "Itens pendentes de confirmação" section for open questions that
                            must be confirmed with the project owner before implementing — never implement
                            around an open item in that section.
  <plugin-repo>/AGENTS.md — backend-specific implementation notes, gotchas, validation history.
                            Cross-references REQUIREMENTS.md; does not duplicate it.
  <app-repo>/AGENTS.md    — frontend-specific implementation notes, gotchas, validation history.
                            Cross-references REQUIREMENTS.md; does not duplicate it.
```

- **Update docs as you go, not at the end.** Every non-obvious gotcha found during implementation (a circular-DI bug, a CSS-encapsulation trap, an escaping bug, a platform quirk) belongs in the relevant `AGENTS.md` the moment it's found — that's what makes it useful to a future session instead of silently rediscovered again.
- **Verify against the real running system, not just a passing build.** Backend changes: curl against a live dev backend (see the `fork-company-script` skill for verifying unpublished server code without deploying). Frontend changes: drive the actual running app (Playwright or equivalent) against real backend responses — a green build and a passing type-check are necessary, not sufficient.

---

## ✅ Checklist for a new plugin + external-app project

- [ ] Asked the operator how `ExternalUser` maps to their business identity — not assumed, not copied from a prior project.
- [ ] Confirmed whether the external identity can reach more than one "scope" — if yes, planned the `{scope}Id?` param + `external_{scope}_list` controller from the start.
- [ ] `read`/`write`/`report` used consistently per their semantic meaning, not just habit.
- [ ] Every external controller revalidates client-supplied ids against the resolved scope; no `saveEntity`/`saveList` (permission-checked) calls inside external-user code paths.
- [ ] Every externally-created entity has an explicit, scope-authorized `userGroupId` before its permission-bypassing save.
- [ ] If external-created content needs a real display name but its FK is a NOT NULL `AppUser` reference, planned the system-user-FK + nullable-display-name-field split up front.
- [ ] Frontend auth persistence choice (and duration) confirmed with the operator, not defaulted silently.
- [ ] Workspace has one shared `REQUIREMENTS.md` + one `AGENTS.md` per repo, kept current as work lands — not just written once at the start.
