# Studiojeker — Metanet / Plesk static deployment

Version 1.0

---

## Why static?

The current Metanet hosting plan for Studiojeker does **not** provide a Node.js
runtime. The marketing website is therefore built as a **fully static Next.js
export** and served by Apache/Plesk like any classic HTML site.

There is **no** `next start`, no server-side API routes, and no middleware at
runtime on Metanet.

---

## Local build

From the repository root (Node.js is only required on the **build machine**,
e.g. your laptop or CI — not on Metanet):

```bash
npm install
npm run build
```

(`npm run export` is an alias for the same static build.)

### Output

Next.js writes the static site to:

```text
/out
```

(absolute path when building from the repo root: `<repo>/out`)

The `out/` folder contains HTML, CSS, JS, images, fonts, and `.htaccess`.

---

## What to upload to Plesk

Deploy **only the contents of `/out`** into the domain document root, e.g.:

- Staging: `staging2026.studiojeker.ch` → `httpdocs/` (or the subdomain folder)
- Production: later, same process for `www.studiojeker.ch`

**Do not** upload:

- the GitHub repository root
- `node_modules/`
- `.next/`
- source files (`app/`, `components/`, `lib/`, …)

Only the **files inside** `out/` belong in the public web root.

Example (conceptually):

```text
out/index.html          →  httpdocs/index.html
out/about/index.html    →  httpdocs/about/index.html
out/en/work/index.html  →  httpdocs/en/work/index.html
out/.htaccess           →  httpdocs/.htaccess
out/_next/...           →  httpdocs/_next/...
out/images/...          →  httpdocs/images/...
out/api/contact.php     →  httpdocs/api/contact.php
out/api/homepage.php    →  httpdocs/api/homepage.php
out/api/contact-page.php →  httpdocs/api/contact-page.php
```

---

## Recommended workflow

### Code / design changes

1. Edit the site in Cursor (design stays locked unless intentionally changed).
2. Commit and open a PR; merge to `main`.
3. Push/merge to `main` **automatically** runs **Deploy staging (Metanet)**.
4. Smoke-test `https://staging2026.studiojeker.ch/` (and EN routes).
5. When approved, repeat for production in a **separate, explicit** step — never automatic.

### CMS content changes (Sanity)

1. Edit Homepage in Sanity Studio → **Publish**.
2. **Seconds later (no redeploy):** the staging homepage client calls same-origin
   `/api/homepage.php`, which reads the pinned Homepage singleton from Sanity’s
   **live API** (`useCdn: false` equivalent — `*.api.sanity.io`, not `apicdn`).
   Published hero/copy/media updates appear without waiting for GitHub Actions.
3. **Minutes later (background):** Sanity webhook still fires `repository_dispatch`
   so the static HTML export is rebuilt and redeployed (SEO/OG + first paint).
4. No manual GitHub/Cursor deploy is required for a normal CMS edit.

Why both paths exist: Metanet serves a **static export** (`output: "export"`).
Next.js ISR / `revalidate` cannot run on Apache-only hosting. The PHP proxy is
the Metanet-compatible path for near-instant CMS updates; the webhook keeps
the baked HTML aligned.

Manual fallback remains available via Actions → **Deploy staging (Metanet)** → Run workflow.

---

## GitHub Actions — staging deploy

Workflow file: `.github/workflows/deploy-staging.yml`

### Triggers

| Trigger | When | Confirmation |
|---------|------|--------------|
| `push` to `main` | Code merged/pushed to main | Implicit (staging only) |
| `workflow_dispatch` | Manual run from Actions UI | Must type `staging2026` |
| `repository_dispatch` type `sanity-homepage-published` | Sanity Homepage publish webhook | Implicit (staging only) |

Does **not** run on pull requests or schedule. Does **not** deploy production.

### What it does

- Builds with Node.js **22 LTS** → `npm ci` → `npm run build`
- Sets `NEXT_PUBLIC_SITE_URL=https://staging2026.studiojeker.ch`
- Pins public Sanity identifiers for the build (`tgx6e6jg` / `production` / `2025-01-01`)
- Fails if `out/` (or `out/index.html` / `out/api/contact.php` / `out/api/homepage.php` / `out/api/contact-page.php`) is missing
- Uploads **only the contents of `out/`** to the staging FTP account via **lftp**
  (explicit FTPS on port 21, passive mode, `ssl:verify-certificate true`)
- Includes hidden files from `out/`, especially **`out/.htaccess`** (verified before upload)
- Does **not** delete remote files (`mirror -R` without `--delete`); preserves host-only
  `api/contact.config.php` via `--exclude-glob`
- Does **not** upload source, `.git`, `node_modules`, docs, env files, or workflows
- Does **not** deploy to production / `studiojeker.ch`

### Safety confirmation (manual runs only)

When starting the workflow **manually** you must type exactly:

```text
staging2026
```

in the `confirm_target` input. Any other value aborts the job.

Push-to-main and Sanity webhook triggers skip this prompt and always target staging.

### Required GitHub Actions secrets (Metanet FTP)

Repository → **Settings → Secrets and variables → Actions**. Create:

| Secret | Purpose |
|--------|---------|
| `METANET_FTP_SERVER` | FTP hostname from Plesk (e.g. `ftp.…` or the Metanet FTP server) |
| `METANET_FTP_USERNAME` | Staging FTP user (jailed to `/staging2026.studiojeker.ch`) |
| `METANET_FTP_PASSWORD` | Staging FTP password |

Never commit FTP credentials. Never reuse production FTP credentials here.

### How to run manually

1. Open **Actions** → **Deploy staging (Metanet)**.
2. Click **Run workflow**.
3. Choose the branch to build from (usually `main`).
4. Set `confirm_target` to `staging2026`.
5. Run and wait for a green job.
6. Smoke-test `https://staging2026.studiojeker.ch/` (including `/api/contact.php` GET → 405 and `/api/homepage.php` GET → JSON `ok: true`).
7. Confirm `.htaccess` is present at the staging FTP/document root (Plesk File Manager → show hidden files).

---

## Sanity publish → staging (webhook)

Sanity content is baked into the static export at **build time** (`output: "export"`).
A publish therefore should trigger a rebuild + FTP deploy. This uses the **same**
workflow as code deploys via GitHub `repository_dispatch`.

**Also:** same-origin PHP live proxies (`/api/homepage.php`, `/api/abo-page.php`,
`/api/contact-page.php`, `/api/work-page.php`, `/api/service-page.php`) refresh
published CMS content in the browser within seconds — even before the webhook
deploy finishes. Hard-refresh staging after publish if the first paint looks stale.

### Architecture

```text
Sanity Studio Publish
  → (seconds) Browser GET /api/*-page.php → Sanity live API → client merge
  → (minutes) Sanity webhook → GitHub repository_dispatch
  → Deploy staging (Metanet) workflow
  → npm run build (fetches Sanity production, useCdn: false)
  → FTPS upload of out/ → staging2026.studiojeker.ch
```

### Stale-deploy guard (required)

The workflow **refuses FTPS** when the run’s commit is behind `origin/main`.
This blocks old workflow re-runs from overwriting a newer staging tree.

Do **not** re-run ancient “Deploy staging” jobs from the Actions history.
Use **workflow_dispatch** on current `main`, or push/merge to `main`.

### Manual setup required (not automated in this repo)

Do **not** put GitHub tokens in the Next.js app, Studio client code, or git.

#### A) Create a GitHub token for the webhook caller

1. GitHub → **Settings → Developer settings → Personal access tokens**.
2. Prefer a **fine-grained** token limited to `mjeker99-collab/studiojeker-website`:
   - Repository permissions: **Contents: Read and write** (required for `repository_dispatch`)
   - No admin, no secrets write, no other repositories
3. Or a classic PAT with the `repo` scope (broader — less preferred).
4. Store the token only in the Sanity webhook Authorization header (Sanity project UI).
   Rotate if leaked. Never commit it.

#### B) Create Sanity webhooks

In [Sanity Manage](https://www.sanity.io/manage) → project **tgx6e6jg** → **API** → **Webhooks**.

Minimum (homepage) — keep or create:

| Setting | Value |
|---------|--------|
| Name | `GitHub staging deploy (homepage)` |
| Dataset | `production` |
| URL | `https://api.github.com/repos/mjeker99-collab/studiojeker-website/dispatches` |
| Method | `POST` |
| Trigger on | Create + Update |
| Filter (GROQ) | `!(_id in path("drafts.**")) && _type == "homepage"` |
| Status | Enabled |

**Projection / body:**

```groq
{
  "event_type": "sanity-homepage-published",
  "client_payload": {
    "documentType": "homepage",
    "documentId": _id,
    "rev": _rev,
    "updatedAt": _updatedAt
  }
}
```

**Required Work webhook** (same URL/headers as homepage; missing as of 2026-10-15):

Evidence: every `repository_dispatch` in Actions history is `sanity-homepage-published`.
Zero `sanity-work-published` events exist. The staging workflow already listens for
`sanity-work-published` — the gap is the Sanity Manage webhook, not the YAML.

| Setting | Value |
|---------|--------|
| Name | `GitHub staging deploy (work)` |
| Dataset | `production` |
| URL | `https://api.github.com/repos/mjeker99-collab/studiojeker-website/dispatches` |
| Filter (GROQ) | `!(_id in path("drafts.**")) && _type == "work"` |
| Projection `event_type` | `sanity-work-published` |
| Projection `documentType` | `work` |

Verify with: `node scripts/verify-sanity-cms-webhooks.mjs`

**Recommended additional webhooks** (same URL/headers, different filter + event_type):

| Name | GROQ filter `_type == …` | `event_type` | `documentType` |
|------|--------------------------|--------------|----------------|
| Content Abo | `abo` | `sanity-abo-published` | `abo` |
| About | `about` | `sanity-about-published` | `about` |
| Contact | `contact` | `sanity-contact-published` | `contact` |
| Service | `service` | `sanity-service-published` | `service` |

Optional single catch-all webhook:

| Filter | `!(_id in path("drafts.**")) && _type in ["homepage","abo","about","contact","work","service"]` |
| event_type | `sanity-cms-published` |
| documentType | `_type` |

**HTTP headers:**

```text
Accept: application/vnd.github+json
Content-Type: application/json
X-GitHub-Api-Version: 2022-11-28
Authorization: Bearer <GITHUB_TOKEN_FROM_STEP_A>
```

#### C) After the webhook exists

1. Merge the workflow that listens for the event types above.
2. In Sanity Studio, publish a harmless Homepage text change.
3. Confirm Actions → **Deploy staging (Metanet)** starts with event `repository_dispatch`.
4. After the job is green, hard-refresh staging and verify the text.
5. Confirm `GET /api/homepage.php` returns JSON `{ "ok": true, "document": … }`.

### Expected Publish → Visible delay

- **Live proxy:** usually **under a few seconds** (hard-refresh / tab focus).
- **Webhook rebuild:** typically **3–8 minutes** (queue → `npm ci` + build → FTPS).

### FTP path notes

The staging FTP account is restricted to `/staging2026.studiojeker.ch`. The workflow
uploads to the FTP **root** (login directory). That root must be the web document
root for `staging2026.studiojeker.ch`.

Host-only file `api/contact.config.php` (if you created one on the server) is
excluded from upload (`--exclude-glob api/contact.config.php`) and never removed
(`mirror -R` runs without `--delete`).

The root `.htaccess` from `out/` is included in every deploy (dotfiles are mirrored).

---

## Technical notes

| Topic | Behaviour |
|-------|-----------|
| Export mode | `output: "export"` in `next.config.ts` |
| Trailing slashes | Enabled (`trailingSlash: true`) → `about/index.html` |
| Images | `images.unoptimized: true` (no Node image optimizer) |
| Contact form | POST to same-origin `/api/contact.php` (PHP on Metanet); optional endpoint override via env |
| Homepage CMS live refresh | GET same-origin `/api/homepage.php` (PHP → Sanity live API); client merges without redeploy |
| Contact CMS live refresh | GET same-origin `/api/contact-page.php` (PHP → Sanity live API); separate from form `contact.php` |
| Content Abo CMS live refresh | GET same-origin `/api/abo-page.php` (PHP → Sanity live API); singleton `_id: abo` |
| Work CMS live refresh | GET same-origin `/api/work-page.php` |
| Service CMS live refresh | GET same-origin `/api/service-page.php` |
| Stale deploy protection | Workflow aborts if run SHA ≠ `origin/main` tip |
| Security headers / redirects | `public/.htaccess` (copied into `out/`) — not `next.config` headers/redirects |
| WordPress | Not required for the static marketing site build |

---

## Production Document Root (evidence-based)

Do **not** redirect the staging FTP workflow at production. Staging uses
`METANET_FTP_*` → `staging2026.studiojeker.ch`. Production uses
`METANET_PROD_FTP_*` → `studiojeker.ch/site2026` only.

### FTP layout (Actions run 36635984829, 2026-09-29)

```text
studiojeker.ch/
  contao4.13/   ← never touch
  wordpress/    ← sibling; never touch
  site2026/     ← production upload target
```

### What actually serves www.studiojeker.ch

Beleg (2026-10-15), ohne Pfad-Raten:

| Check | Result |
|-------|--------|
| Last production upload | `Deploy production site2026` run #36635984829 → `studiojeker.ch/site2026` |
| Remote `site2026/index.html` | 76885 bytes, Sep 29 21:52 |
| Live `https://www.studiojeker.ch/index.html` | Content-Length **76885**, Last-Modified **Tue, 29 Sep 2026 21:52:07 GMT** |
| Chunk hashes | Live `/_next/static/chunks/3794-e5ba39edb141d05c.js` present in that upload log |
| URL `/site2026/` / `/wordpress/wp-login.php` | 404 (Document Root sits *inside* the serving folder) |

Workflows **do not** change Plesk Document Root. The public match proves the live
Document Root currently points at `studiojeker.ch/site2026` (set in Plesk/Metanet
outside GitHub Actions). The production workflow refuse-uploads if the live
`index.html` byte size/content no longer matches remote `site2026/index.html`.

### Production update + rollback

Workflow: **Deploy production (Live)**
(`.github/workflows/deploy-production-site2026.yml`).

| Trigger | When | Confirmation |
|---------|------|--------------|
| `push` to `main` | Code merged/pushed to main | Implicit (live `site2026` only) |
| `workflow_dispatch` | Manual run from Actions UI | `confirm_target=site2026` and `acknowledge_public_site=www.studiojeker.ch` |

Push runs do **not** require confirm inputs. Manual runs still do.

1. Build + `out/` SEO / Work-hero guards (must pass before FTPS)
2. Fail-closed live fingerprint (remote site2026 ≡ www)
3. Remote rollback copy → `studiojeker.ch/site2026-rollback-<UTC>` before upload
4. Mirror `out/` into `site2026` (no `--delete`; preserves `api/contact.config.php`)
5. Public smoke: `/api/work-page.php` must expose `heroSection.image`

Secrets: `METANET_PROD_FTP_*` only. Staging `METANET_FTP_*` and the staging
workflow are never used. WordPress is never targeted.

Rollback: in Plesk/FTP, re-mirror `site2026-rollback-<UTC>` → `site2026`, or point
Document Root back at that rollback folder. WordPress remains untouched.

---

## Staging domain

Current deployment target: **staging2026.studiojeker.ch**

Do **not** deploy to `studiojeker.ch` / production unless explicitly instructed.

Protect staging if possible (Plesk directory protection or Cloudflare Access)
and keep staging `noindex` if search engines should ignore it.

---

## Safest next step in Plesk / GitHub

**Preferred after merge to `main`:** push/merge triggers staging deploy automatically;
or run the manual Actions workflow “Deploy staging (Metanet)” with
`confirm_target=staging2026`, then smoke-test.

**Preferred for CMS:** configure the Sanity Homepage webhook (section above), then
Publish in Studio and confirm Actions starts without a manual deploy.

**Manual upload alternative:**

1. Open the subdomain `staging2026.studiojeker.ch` in Plesk.
2. Confirm the document root folder.
3. Upload / sync **only** the contents of the local `out/` directory into that root
   (File Manager or SFTP).
4. Ensure `.htaccess` was uploaded (may be hidden in File Manager — enable
   “Show hidden files”).
5. Confirm PHP is enabled for the subdomain (Plesk default) and that
   `https://staging2026.studiojeker.ch/api/contact.php` responds to GET with
   HTTP 405 JSON (method not allowed) — proves PHP runs.
6. Visit:
   - `https://staging2026.studiojeker.ch/`
   - `https://staging2026.studiojeker.ch/work/`
   - `https://staging2026.studiojeker.ch/en/work/`
   - hard-refresh nested routes (direct reload test)
7. If CSS/JS 404: confirm `_next/` was uploaded completely.

---

## Contact form on Metanet (PHP)

Metanet/Plesk provides **PHP** even when Node.js is unavailable. The static
export therefore keeps the marketing site as HTML/CSS/JS and ships a single
PHP endpoint for form delivery:

| File | Role |
|------|------|
| `out/api/contact.php` | POST-only handler (validation, captcha check, mail) |
| `out/api/contact-guard.php` | Captcha check, random-text signal, anonymous counters (blocked from HTTP) |
| `out/api/turnstile.config.php` | Turnstile secret, written during deployment (blocked from HTTP) |
| `out/api/homepage.php` | GET Homepage singleton from Sanity live API (`Cache-Control: no-store`) |
| `out/api/contact-page.php` | GET Contact singleton from Sanity live API (`Cache-Control: no-store`) |
| `out/api/abo-page.php` | GET Content Abo singleton (`abo`) from Sanity live API (`Cache-Control: no-store`) |
| `out/api/contact.config.example.php` | Sample config — copy to `contact.config.php` on the host if you need overrides |
| `out/api/.htaccess` | Blocks HTTP access to `contact.config*.php` |

Behaviour:

- POST JSON (or form-urlencoded) to `/api/contact.php`
- Server-side validation + email checks + honeypot + header-injection stripping
- Soft per-IP rate limit
- Cloudflare Turnstile check; without a confirmed token no email is sent
- Sends mail via PHP `mail()` to `mail@studiojeker.ch` (configurable)
- No secrets in the frontend bundle
- **Not** a `mailto:` solution

### Captcha keys

1. Cloudflare dashboard → Turnstile → add a widget (mode «Managed») with the
   hostnames `www.studiojeker.ch`, `studiojeker.ch` and `staging2026.studiojeker.ch`.
2. Store the two keys as GitHub Actions secrets `TURNSTILE_SITE_KEY` and
   `TURNSTILE_SECRET_KEY`. Without them the deploy workflows stop before upload.

### Reading the spam counters

`statistik.json` lies in `kontaktformular-protokoll/` next to the document root
(Plesk file manager), or in the PHP temp directory if the host does not allow
that. It holds counts per day and language, never personal data:

| Key | Meaning |
|-----|---------|
| `sent` / `sent_marked` | Email handed over / with `[Spamverdacht]` in the subject |
| `captcha_missing` | No token, typical for direct POST requests by bots |
| `captcha_invalid` | Token wrong, expired, reused or from another host |
| `captcha_unavailable` | Cloudflare unreachable or keys wrong — check the setup |
| `random_text`, `honeypot`, `invalid_fields`, `rate_limited` | Rejected by that rule |

Tests: `node scripts/test-contact-endpoint.mjs` (needs PHP, sends no email).

### Preview with running PHP

`preview/Dockerfile` builds the site with Apache and PHP. It uses Cloudflare's
public test keys and replaces mail delivery with a log line.

Optional host config (after first upload):

```bash
# On the server, inside the document root:
cp api/contact.config.example.php api/contact.config.php
# Edit to / from addresses if needed. Preserve this file across re-uploads.
```

Optional build-time override (rarely needed):

```bash
NEXT_PUBLIC_CONTACT_FORM_ENDPOINT=/api/contact.php
```

Do not put API keys or SMTP passwords in `NEXT_PUBLIC_*` variables.

---

## Related docs

- `SECURITY.md` — application / hosting / Cloudflare / WordPress security split
- `.env.example` — environment variable templates
