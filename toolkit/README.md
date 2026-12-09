# Website Delivery Toolkit

This toolkit extends the existing Astro template; it is not a CMS, deployment
service or second business database. All visible content remains in `src/config/`.
Use Node 24, `npm ci`, and `npx playwright install chromium`. A system Chromium can
be selected with `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. No command deploys, changes
DNS, creates provider accounts, submits an inquiry or transfers ownership.

## Commands and results

| Command                                                                                        | Behavior                                                                                                         |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `npm run delivery:init -- --out ../new-client --input ../public-input.json --dry-run`          | Validate public input and destination without writing anything                                                   |
| `npm run delivery:init -- --out ../new-client --input ../public-input.json`                    | Create a separate sanitized project; destination must not exist                                                  |
| `npm run delivery:check -- --profile demo`                                                     | Reuse validation, build into `.delivery/build`, check routes/assets/discovery, links, keyboard, overflow and axe |
| `npm run delivery:check -- --profile preview --package starter`                                | Preview/noindex checks for a chosen package; does not edit package configuration                                 |
| `npm run delivery:check -- --profile release`                                                  | Strict client configuration plus generated-build/browser checks                                                  |
| `npm run delivery:performance`                                                                 | Build and measure Home/Contact with three simulated mobile Lighthouse runs each                                  |
| `npm run delivery:performance -- --path / --runs 3`                                            | Measure one local route; choose 1–5 runs                                                                         |
| `npm run delivery:secrets:install`                                                             | Download Gitleaks 8.24.3 from its official release, verify SHA-256 checksums and extract only the binary         |
| `npm run delivery:secrets`                                                                     | Redacted working-tree, full reachable-history and available build-artifact scans                                 |
| `npm run delivery:verify-live -- --url https://your-approved-domain.example --profile preview` | Explicit read-only HTTP/HTTPS verification against local public configuration                                    |
| `npm run delivery:handover`                                                                    | Generate `.delivery/handover/CLIENT_GUIDE.md` from an allowlist of public fields                                 |
| `npm run test:toolkit`                                                                         | Toolkit safety, initialization/build and verification fixtures                                                   |

Commands exit 1 for errors and 0 after completed automated checks. Reports explicitly
retain warnings and manual tasks: a zero exit is not legal approval, an accessibility
certification, proof of inbox delivery or permission to publish. Browser/CLI failures
fail closed; missing scanners are never called a clean scan. Arbitrary exception and
child-process output is suppressed because it may contain configuration values.
Run the normal build/check commands in a trusted local terminal for detailed diagnosis.

Reports go to ignored `.delivery/reports/`; this folder is never deployed. Reports
contain issue codes/remedies, measured statistics and, for secrets, file/rule/line
locations rather than matched values. Do not put private data into report fields,
filenames or CLI arguments. Avoid sharing logs/traces with customer information.
A failed configuration check does not build or contact a live website.

## One source of public client information

The toolkit loader uses the existing Vite-based loading approach, including Astro
image imports. It reads only supported public environment variables. It never reads
external account-ownership records. The normal `validate` command uses the same
loader and preserves its demo/strict interface.

- `business.ts`, `pageContent.ts`, `serviceContent.ts`, `contactContent.ts`,
  `gallery.ts`, `siteContent.ts`, `pageMetadata.ts`: existing public content.
- `website.ts`: existing package selection plus `website.contact` (`form` by
  default; `direct` omits the form and uses phone/email links). This is the one
  setting for optional form rendering and release requirements.
- `privacy.ts`: actual client-approved practices; a generator cannot approve legal
  text or infer retention periods.
- `structuredData.ts`: optional public schema policy. Organization is the default.
  LocalBusiness requires an explicitly approved public address; never infer a home
  address. No ratings, prices, credentials or machine-readable hours are invented.
- `toolkit/delivery.config.mjs`: tool-only viewports, accessibility coverage,
  privacy requirement and performance budget. It contains no client account data.

Demo/preview profiles allow intentional placeholders as warnings but reject indexing
permission. Release mode enforces existing launch requirements and source approvals.
Intentional release noindex remains possible and is reported. A direct-contact
project can omit public form identifiers, but partial/invalid identifiers remain an
error. The demo form remains the default and the existing design is preserved.
For a client using direct contact, finish its public descriptions and contact copy;
selecting a mode does not invent marketing, booking or privacy claims.

## Safe initialization

Input is a **one-time public seed**, not a second configuration file loaded by the
website. Store it outside the source tree and do not supply operational records.
Supported fields are `package`, `contact`, selected `business` fields (name,
description, email, phone, serviceAreas, hours, branding tagline/colors), and
`metadata` entries (home/services/about/gallery/contact/notFound title/description).
Unknown fields, including passwords or owner records, are rejected.

```json
{
  "package": "starter",
  "contact": "direct",
  "business": {
    "name": "Cedar Grove Services",
    "description": "An example public description to replace with approved copy.",
    "email": "office@example.com",
    "phone": { "display": "+1 202 555 0200", "href": "tel:+12025550200" },
    "branding": { "tagline": "A clear example to customize." }
  }
}
```

The initializer uses TypeScript's existing parser to edit configuration values,
updates package/lockfile names together and creates a fresh safe `.env.local`.
It preserves demo mode, blocks indexing, resets privacy approval, and blanks form
identifiers. Complete the remaining copy/assets using CLIENT_SETUP.md; initialization
is not a complete rebrand or launch approval. Defaults remain fictional until replaced.

Copying uses an allowlist. Git history/remotes, source environment files, installed
dependencies, build/report output, private directories and common credential files
are excluded; symlinks are rejected. The destination must be new and outside the
source project. No install, Git initialization or network operation is performed.
The source project is not changed. Run `npm ci` inside the new project afterward.
Use the source directory of this reusable template, not a working client checkout
containing private records or confidential files. No heuristic can recognize every
possible secret pasted into a supposedly public document.

## Private operational information

Keep account ownership, billing responsibilities, renewal dates, recovery status
and support agreements **outside the website repository** in restricted client
records. They are not inputs to Astro, initialization or handover generation.
No passwords, private API keys, recovery codes or private customer messages belong
in any project documentation—even ignored files or a private Git repository.
Use provider secret settings or an appropriate password manager for credentials.

Generated client guides list tasks and variable names, never actual identifiers,
credentials or private operational records. Inspect a generated guide before sharing.
Static hosting deploys only `dist/`, but a public repository also exposes tracked
source and documentation; exclusion from `dist` is not sufficient privacy protection.

## Build, SEO and structured data

Existing Astro hooks and the page registry still control enabled pages, canonical
metadata, sitemap and robots.txt. The toolkit checks the resulting output and
local links/assets, including cross-page fragments and responsive image references.
It checks genuine HTTP 404 behavior on its isolated static QA server. Disabled
package pages must be absent; 404 is not included in the sitemap.

JSON-LD is emitted only for non-demo content with an origin and enabled schema.
It reuses approved public identity/contact/service-area facts, escapes script-closing
characters and is omitted from noindex-only auxiliary/error pages. Schema syntax
is not a guarantee of rich-result eligibility or rankings.

A public `delivery-release.json` is emitted only when `DELIVERY_RELEASE_ID` or
Cloudflare's `CF_PAGES_COMMIT_SHA` contains a valid Git-style hex identifier. It
contains that identifier only, no repository name, account IDs or environment data.
The toolkit's isolated build sets it from the local Git commit only when the working
tree is clean; otherwise it omits build identity rather than labeling uncommitted
code as that commit.
Normal local builds without an identifier omit it; deployment integration is unchanged.

## Browser and accessibility coverage

All enabled routes are checked at 320, 375, 390, 430, 768 and 1440px. Axe WCAG
A/AA checks run at 375 and 1440px; serious/critical violations fail, other violations
warn. Keyboard checks cover menu opening, link focus, Escape and focus return.
The existing form, enlarged-text and package tests remain in `npm run verify`.
Local toolkit browser checks block external requests and all non-GET/HEAD requests;
they do not submit real forms or load social embeds. External checks are opt-in with `delivery:check -- --profile demo --external-links`: up
to 32 unique public HTTPS URLs, two concurrent HEAD requests, eight-second timeouts
and bounded redirects. Queries/fragments and private/credential URLs are not sent.
HTTP 404/410 fails; login walls, blocked HEAD, rate limits and network uncertainty
require manual review rather than being called broken links. No screen-reader or legal certification is automated.

## Lighthouse

Lighthouse uses the installed Playwright Chromium with a temporary local debugging
port. Reports record browser/Node/Lighthouse versions, simulated mobile conditions,
run count, median performance score, LCP, CLS and TBT. These are laboratory results,
not real-user field measurements. The default three runs reduce single-run noise.
Network-connected third-party scripts in a client build may be requested by
Lighthouse; use approved test provider settings. No inquiry is filled or submitted.

The score budget is initially null, so successful measurements warn rather than
inventing a baseline or promising a score. Review reports under consistent conditions,
then explicitly approve `performance.minimumScore`. Lighthouse crashes are errors,
not low or fabricated scores. CI performance runs are manual to limit time and noise.

## Secrets and dependency checks

The OSS Gitleaks CLI is pinned independently of npm; no license-gated marketplace
integration or provider API token is needed. The installer needs HTTPS access to the
official GitHub release/CDN, Node 24 proxy support and `tar` (including a compatible
Windows tar). It verifies the published checksum before extracting/executing the
binary. Review release provenance and checksums when updating the pinned version.
If installation is unavailable, install that verified version yourself and set
`GITLEAKS_BINARY` to its executable path. Do not disable verification to bypass errors.

Scanning captures tool output privately, uses full redaction, publishes only
sanitized locations, and deletes temporary raw reports. The source configuration
excludes dependencies and generated files, not all tests. Available `dist` and
`.delivery/build` artifacts are separately scanned with default rules and no source
artifact exclusions. History scanning requires a full checkout (`fetch-depth: 0`).
Missing history/tooling or unreadable reports fails rather than claiming coverage.
A precise false-positive exception requires review and rationale; never ignore all
source or rewrite history/rotate credentials automatically. Only locally reachable
history is covered, not deleted remote refs, provider consoles or other clones.

CI also runs `npm audit --audit-level=high`; lower severities remain visible for
review. Advisory results change over time and do not guarantee complete security.

## Live verification and release workflow

Only run live checks against an approved **public HTTPS root origin**, without
credentials, query parameters or a path. Configure SITE_URL, indexing intent and
local approved public content to match that deployment. The verifier checks enabled
pages, metadata, canonicals, local assets, mixed content, real 404 behavior, robots,
sitemap, HTTP-to-HTTPS redirection, and an optional expected public release identifier.
It does not follow arbitrary redirects, authenticate to accounts, bypass TLS,
submit forms or prove email delivery. Redirecting apex/www hosts should be verified
separately using the final canonical hostname. Network failures are not passes.

```sh
npm run verify
npm run test:toolkit
npm run delivery:check -- --profile release
npm run delivery:secrets
npm run delivery:handover
```

After an independently approved deployment:

```sh
npm run delivery:verify-live -- --url https://your-approved-domain.example --profile release --release-id abcdef0123456789abcdef0123456789abcdef0123
```

That domain and identifier are placeholders, not an actual deployment. Do not put
private values in arguments. Confirm owner approval, media permissions, real devices,
provider hostname/CAPTCHA configuration, actual inbox/reply-to delivery and backups
manually. This toolkit never approves a release, merges a PR or deploys automatically.

## GitHub Actions

Existing verification is retained. Additional jobs run toolkit fixtures, quality
checks for both packages, redacted secret/history/artifact checks and dependency
advisories. Actions are pinned to reviewed commits; permissions are read-only and
checkout credentials are not persisted. Fork PR jobs receive no production secrets.
Only sanitized reports and public client guides are uploaded, retained for seven days.

Workflow dispatch can run Lighthouse or read-only deployment verification. URLs and
identifiers are passed through quoted environment variables, not interpolated as
shell code. Live checks are restricted to the trusted main branch and never deploy.
Client releases still need the normal approval process. Branch protection/required
checks and any GitHub Environment approvals must be configured separately by the
owner; this implementation does not change account settings or Cloudflare integration.

## Optional external link checks

Use `npm run delivery:check -- --profile demo --external-links` only when network
checks of the configured public destinations are approved. The checker uses up to
32 unique HTTPS URLs, two concurrent HEAD requests, eight-second timeouts and
bounded redirects. It sends no cookies/authentication or inquiry data. URLs with
queries/fragments are left for manual review. HTTP 404/410 is an error; login walls,
blocked HEAD, rate limits and uncertain network results require manual review.
Configure Node's proxy support if required by your environment.
