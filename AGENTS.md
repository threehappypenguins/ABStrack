# Repository instructions for AI coding agents

## No deprecated APIs, env vars, or platform patterns

**Do not add or keep deprecated Supabase, framework, or library APIs anywhere in this repo** — not in app code, Edge Functions, tests, comments that teach the wrong pattern, or “optional” fallbacks for “compatibility.” If official docs mark something as **legacy** or **deprecated**, **do not use it** unless Sarah explicitly asks for a documented, time-boxed exception.

**Supabase client (Data API) keys — publishable only:** Browser, SSR, and Expo clients must use **`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`** / **`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`** (`sb_publishable_…`) via `getSupabasePublishableKey()` / app env helpers. **Do not** read, document, or fall back to **`NEXT_PUBLIC_SUPABASE_ANON_KEY`**, **`EXPO_PUBLIC_SUPABASE_ANON_KEY`**, or other **legacy JWT anon** env vars — this project does not support them. (JWT claim `role` values like `anon` in **Postgres RLS / Auth** are unrelated; those are platform role names, not env keys.)

**Default to current documentation, not training data.** Before implementing Supabase (or any fast-moving stack), use the **MCP servers** this workspace provides — for example **Supabase** (`search_docs`, etc.) and **Context7** — so behavior matches **today’s** platform, not an outdated mental model.

## Product default: patients and caretakers are mobile-primary

The **Expo app** (`apps/mobile`) is the **primary** surface for **patients and caretakers**. **User web** (`apps/web`) is supplementary. The **practitioner** app is web-only. For auth redirects, invites, and onboarding, default to mobile unless the task explicitly targets web. See **[docs/PRD.md](docs/PRD.md)** and the caretaker checklist in **[docs/SUPABASE_CLOUD_DEVELOPER.md](docs/SUPABASE_CLOUD_DEVELOPER.md)**.

### Example: Supabase secret keys vs legacy `service_role` JWT

Supabase moved to **publishable** (`sb_publishable_…`) and **secret** (`sb_secret_…`) API keys. The old **JWT-based `service_role` key and `SUPABASE_SERVICE_ROLE_KEY`** are **legacy**. Edge Functions should use the injected **`SUPABASE_SECRET_KEYS`** JSON (typically the **`default`** entry) with `createClient`, **not** `SUPABASE_SERVICE_ROLE_KEY`. Shipping or suggesting the legacy env var in new work is the kind of mistake this section is meant to prevent.

- **Current docs:** [Edge Function secrets / env vars](https://supabase.com/docs/guides/functions/secrets), [Understanding API keys](https://supabase.com/docs/guides/getting-started/api-keys)
- **Why keys changed (discussion):** https://github.com/orgs/supabase/discussions/29260

If you almost reached for `SUPABASE_SERVICE_ROLE_KEY`, legacy JWT **anon** or **service_role** key env vars, or any other **deprecated** Supabase Data API surface: **stop**, open MCP or those links, and implement the **non-deprecated** path (`sb_publishable_…` / `sb_secret_…`, Edge **`SUPABASE_SECRET_KEYS`**, etc.).

## Never run Git or hosted-Supabase commands on Sarah’s behalf

**Do not** run **`git commit`**, **`git push`**, **`git merge`**, or any other **Git** command that updates history or remotes. **Do not** run **`pnpm dlx supabase db push --remote`**, **`supabase migration repair --remote`**, **`supabase functions deploy`**, **`supabase secrets set`**, or any command that **applies migrations**, **deploys**, or **mutates migration history or config** on a **hosted** project (Supabase Cloud or the self-hosted production stack). **Do not** perform **releases**, **tags**, or **PR merges** for her.

Sarah alone decides when anything hits a hosted environment, when history is rewritten, and when work is published. **Instruct her** to run the exact commands from **[docs/SUPABASE_CLOUD_DEVELOPER.md](docs/SUPABASE_CLOUD_DEVELOPER.md)** (or Git docs) when something must happen in **her** terminal or on **GitHub**—do not execute those steps yourself unless she **explicitly** asks you to run a **specific** command in chat.

**Local-only Supabase commands are allowed** (they only touch the Docker stack on her laptop): bare **`pnpm dlx supabase db push`**, **`db reset`**, **`gen types typescript --schema public`** (no `--remote`) to a temp file for comparison, **`supabase status`**, and reading local container logs. Still do not overwrite **`database.types.ts`** by hand, and tell her when a restart of her local stack is needed.

## Supabase: local Docker for development, Actions for hosted environments

**Day-to-day development runs against the local Docker stack** (`pnpm dlx supabase start` + `pnpm powersync:start`; see **[docs/DEV_SETUP.md §4](docs/DEV_SETUP.md#4-local-docker-supabase-and-powersync)**). App env files point at `http://127.0.0.1:54321`. Local Auth mirrors Cloud (email confirmation **on**; mail in Mailpit at `http://127.0.0.1:54324`); local Edge Functions are served by the stack or **`pnpm dlx supabase functions serve`**.

**Hosted environments are updated by GitHub Actions on merge**, not by hand: merge to **`dev`** → Supabase Cloud (`db push --remote`, `functions deploy`, PowerSync Cloud sync config); merge to **`main`** → self-hosted production. Details: **[docs/SUPABASE_CLOUD_DEVELOPER.md](docs/SUPABASE_CLOUD_DEVELOPER.md)**.

- On CLI v3, **bare** `db push`, `db reset`, `gen types`, and `functions serve` target the **local** stack. **`--remote`** (and **`functions deploy`**, which is remote-only) target the **linked hosted** project.
- **`database.types.ts` is not auto-committed** by any bot.

### Correct flow for migrations and database.types.ts (agents: follow this)

1. **Change `supabase/migrations/*.sql` only.** Do **not** edit **`packages/supabase/src/lib/database.types.ts`** to “match” new tables/columns or to fix TypeScript before generation—that file is **only** the output of **`supabase gen types`** (see step 3).
2. **Apply the migration to the local stack** (`pnpm dlx supabase db push`, or `db reset` for a clean replay) and iterate. During review (Copilot, humans) revise the **same migration file(s)**; **do not create a new migration file during review iterations** unless Sarah explicitly asks. If a local DB already applied an older draft of the file, use `db reset` locally—hosted environments are untouched until merge.
3. **Regenerate types from the local stack** (bare `gen types`, no `--remote`) once the SQL is settled, then run Prettier (commands below). **Sarah commits** the migration(s) + regenerated **`database.types.ts`** together.
4. **On merge**, Actions apply the migration to the hosted environment and **verify** (not commit) that the committed types match. **No manual `--remote` step is required.**

**Never hand-edit `database.types.ts`:** no adding columns, no deleting `Insert`/`Update` keys, no comments inside the `Database` type. CI diffs it to **`gen types`** against a CI Docker stack built from the migrations; manual edits cause failures and confusion. For stricter write shapes, use **`@abstrack/types`** and wrappers such as **`packages/supabase/src/lib/health-markers-db-write-types.ts`**.

If app code needs new DB fields before types are regenerated, use those wrappers or narrow types in **non-generated** files—**not** a patched `database.types.ts`.

### When to tell Sarah to run commands (migrations / types)

When schema work is settled, tell her to run **from the repo root** (local stack running):

```bash
pnpm dlx supabase db push
pnpm dlx supabase gen types typescript --schema public > packages/supabase/src/lib/database.types.ts
pnpm exec prettier --write packages/supabase/src/lib/database.types.ts
```

(`database.types.ts` uses **`prettier.database-types.json`** via `.prettierrc.cjs` — see **SUPABASE_CLOUD_DEVELOPER.md**.)

**Do not** tell her to run **`--remote`** commands as part of the normal flow. Only mention **`db push --remote`** / **`gen types --remote`** when she explicitly wants a hosted environment updated before merge (for example an emergency fix).

## Tell Sarah when she must run something (general)

If a step needs **her** terminal, **dashboard**, or **GitHub** settings, say so explicitly—do not imply it already ran.

## Signed-in manual testing

Agents do **not** have ABStrack account credentials and cannot complete sign-in. Skip browser and other manual testing for any flow that requires an authenticated session (user web, practitioner web, or mobile). Verify those changes with unit tests, lint, and other automated checks, then ask Sarah to smoke-test the signed-in path. Manual checks of **signed-out / public** pages are fine when the change actually affects those pages.

## Before changing automation

Do **not** change `.github/workflows/*` deployment, permissions, or secrets without **asking Sarah first**.

## Naming and structure

Do **not** add **`week_`** (or other week-number-style prefixes) to **code, identifiers, or file/folder paths**. Use **feature- or domain-based** names instead (for example `page-states`, not `week4`).

## Practitioner episode timelines (`loadPractitionerPatientObservationReadModel`)

Episode-bound symptom / marker / food history for the practitioner patient detail page loads **per episode** via **`listEpisodeSymptomsForEpisode`**, **`listEpisodeHealthMarkersForEpisode`**, and **`listFoodDiaryEntriesForEpisode`**, each with **`limit: EPISODE_TIMELINE_SOURCE_LIMIT + 1`** (newest first). That applies the cap **in Postgres through PostgREST `LIMIT`** without an extra migration.

**Do not** flag this as “must use batched `.in('episode_id', …)` + RPC/window SQL” in review: episodes are short-lived and row counts per episode are expected to be modest; **avoid regressing** to a single `.select('*').in('episode_id', …)` across many episodes **with no per-episode limit** (that would ship unbounded rows for a hot episode). If product assumptions change materially, propose changes **with Sarah’s migration workflow**—do not invent schema changes silently.

## Mobile PowerSync: “not writing to the database” / offline broken

If Sarah reports that the **mobile app** is not persisting episodes (or symptoms/markers) to **Supabase**, that **offline** start fails, or data exists only on-device while **web** works:

0. **Local development:** first confirm the local stack is up (`pnpm dlx supabase start`, `pnpm powersync:start`), `EXPO_PUBLIC_POWERSYNC_URL` points at local PowerSync (`http://127.0.0.1:8080`, or a LAN IP / `adb reverse` for a device), and `pnpm powersync:start` was re-run after any `db reset` (see **[docs/DEV_SETUP.md §4](docs/DEV_SETUP.md#4-local-docker-supabase-and-powersync)**).
1. **Do not** jump to code changes first. For **hosted/Cloud** builds, PowerSync **free-tier** projects can be **disabled** after inactivity; after **re-enable**, **`EXPO_PUBLIC_POWERSYNC_URL`** often changes and **Client Auth** (JWKS, JWT Audience, or legacy **Use Supabase Auth**) may need to be reconfigured in the PowerSync Dashboard.
2. Point her to **[docs/SUPABASE_CLOUD_DEVELOPER.md → PowerSync Cloud project disabled or re-enabled](docs/SUPABASE_CLOUD_DEVELOPER.md#powersync-cloud-project-disabled-or-re-enabled-free-tier)** and have her verify Dashboard + `apps/mobile/.env` + one **online first sync** before debugging app logic.
3. Confirm the same **Supabase project** is used for `EXPO_PUBLIC_SUPABASE_URL` / publishable key and for PowerSync’s Postgres + JWT validation.
4. Optional: `EXPO_PUBLIC_POWERSYNC_DEBUG=true` and Metro `[PowerSyncReplicaDiag:…]` logs (`apps/mobile/src/lib/powersync/powersync-replica-diagnostics.ts`).

## MCP servers (documentation and APIs)

This workspace has **MCP servers** (for example Context7 for library and framework docs, Nx, Supabase, Next.js devtools, and the in-editor browser). **Use them** to pull **current** documentation and API details instead of relying only on training data. That helps avoid **deprecated** patterns, outdated APIs, and wrong version-specific behavior.

**Hard rule:** follow **[No deprecated APIs, env vars, or platform patterns](#no-deprecated-apis-env-vars-or-platform-patterns)** above. MCP is not optional polish — it is how you verify you are not wiring **legacy** Supabase (or other) APIs because they “look familiar” from training cutoffs. When in doubt, **query MCP first**, then implement.

## Accessibility & screen readers

ABStrack is **accessibility-first** (see **[docs/PRD.md](docs/PRD.md)**). Treat **screen reader**, **keyboard**, and **large-target** support as **default requirements** for interactive UI—not a polish pass at the end.

- **Conventions:** Follow **[docs/A11Y.md](docs/A11Y.md)** for live announcements, forms, dialogs, and charts.
- **User & practitioner web:** Root layouts mount `LiveAnnouncerProvider` (via `LiveAnnouncerRoot`). In client components, use **`useAnnounce()`** from **`@abstrack/ui/a11y-web`** (or the same exports from `@abstrack/ui` where the full package is already used) for transient status (polite vs assertive per `docs/A11Y.md`). Prefer **`@abstrack/ui/a11y-web`** in Next.js when you only need announcements, to avoid pulling the React Native–based UI barrel into server/client graphs unnecessarily.
- **Mobile:** Use **`announce()`** from `@abstrack/ui/native` for short spoken feedback; use **`accessibilityLabel`**, **`accessibilityRole`**, **`accessibilityState`**, and **`accessibilityLiveRegion`** (Android) as appropriate for persistent UI.
- **Semantics:** Prefer native HTML semantics and labels; use ARIA only when semantics are missing or insufficient. Do not rely on **color alone** for meaning.
- **Dynamic feedback:** Ensure important changes are available to assistive tech (live regions / `announce`), not only visually.
- **Charts:** Avoid visual-only insights; provide a **text summary** or structured alternative for chart data where the PRD calls for charts.
- **Verification:** When changing UI, keep **eslint** / **axe** checks green where they apply; call out **manual** screen reader smoke tests for new critical flows when automation cannot cover them.

## Documentation (Typedoc / JSDoc)

**Typedoc** is used for API documentation. Maintain it as you work:

- Every **exported** function, **public** component, **hook**, and **exported** type should have a **JSDoc** comment.
- Each comment should describe **purpose**, **parameters** (`@param` where applicable), and **return value** (`@returns` where applicable), following existing project conventions.
