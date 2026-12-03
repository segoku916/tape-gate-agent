<!-- SPDX-License-Identifier: MIT -->
# TapeGate — FULL PRE-SUBMISSION AUDIT

**Run:** Thu 3 Dec 2026, ~09:26–09:40 WIB (02:26–02:40 UTC), against LIVE
X Layer mainnet state (RPC `https://xlayerrpc.okx.com`), the live DeWEB
gateway, the live GitHub repo, and the official event page
(https://web3.okx.com/xlayer/build-x-series, crawled 3 Dec 02:25 UTC).
Nothing was submitted; no account was logged into.

## VERDICT: PROBLEMS FOUND — 6 items (0 on-chain blockers)

Everything on-chain, the DeWEB site, and the demo video verify **exactly**
as claimed. The problems are presentational/procedural: a stale public
repo, one outdated package paragraph, and a submission form whose exact
fields could not be inspected anonymously. All are fixable well before
the 7 Dec 23:59 UTC deadline. Details in §8.

---

## 1. On-chain claims in submission-package.md — ✅ ALL VERIFIED LIVE

Re-read directly from chain during this audit (not from the logs):

| Claim | Live read | Result |
|---|---|---|
| Factory `isCPU(processor)` | `true` | ✅ |
| Factory `deployFee()` / `bem()` | 10,000,000 (0.1 BEM) / `0x60e62Efa…3952` | ✅ |
| `circuitInfo(1)`, `(2)`, `(3)` | (32, 1, 0, 208) each | ✅ |
| `circuitInfo(4)` | (3, 1, 0, 4) | ✅ |
| `nextId()` | 4 | ✅ |
| `transistorsContract()` | `0x169F50e4…f1A3` | ✅ |
| Transistors `minted()` / wallet NAND balance | 700 / **72** (628 burned = 208×3 + 4 ✓) | ✅ |
| Guardian `circuits()` | (processor, 1, 2, 3, 4, set = true) | ✅ |
| Guardian `capsOf(agent wallet)` | (20, 200 bps, 100, set = true) — the Day-3 demo caps | ✅ |
| Guardian `owner()` / `tapeoutFactory()` / `swapRouter()` | agent wallet / `0x1f09…0761` / `0x4f0C…9bcA` | ✅ |
| Guardian `spentToday(wallet)` | 15 (the Day-3 compliant fill, same UTC day) | ✅ |
| Balances | OKB 0.093263133659557364 · USDT0 41.973541 · BEM 0.14880725 | ✅ = publish-log final state |

The 5 example/provenance tx hashes from the package, receipt-verified:

| Tx | Block | Status | Claim |
|---|---|---|---|
| `0xaa30aa24…caf9` (createCPU) | 77483302 | **1** | ✅ |
| `0x9dc347b9…6f4d` (Guardian deploy) | 77483521 | **1** | ✅ |
| `0x66cf0a07…4c4` (PASS 15 USDT0 → WOKB) | 77493646 | **1** | ✅ |
| `0xf988069d…6cd6` (REJECTED oversize) | 77493692 | **0 (failed)** | ✅ exactly as claimed |
| `0x7fa3de3b…8df` (sell-back) | 77493732 | **1** | ✅ |

## 2. DeWEB gateway + dashboard — ✅ VERIFIED

- Gateway `https://1-0xB57A16b229594393D6aed95FD3279442c470De8d.tapekit.org/`
  → **HTTP 200** during this audit.
- `opener.isOpened(processor, 1)` = true; `SiteRegistry.isOpenedContainer(container)` = true.
- `SiteRegistry.fileInfo(container, "index.html")` = 15,303 bytes,
  `text/html; charset=utf-8`, SHA-256 `fdea6d85…a233ad`.
- `SiteRegistry.read(container, "index.html")` read back 15,303 bytes,
  **byte-identical** to the local `deweb/index.html` (SHA-256 re-computed
  off the read-back: `fdea6d85…a233ad`).
- `dashboard/index.html` and `deweb/index.html` are byte-identical (cmp).
- The dashboard's live reads (circuitInfo 1–4, circuits(), capsOf,
  spentOnDay, balances) were performed directly against the chain in §1
  and return exactly the logged values (caps 20 / 200 bps / 100,
  spentToday 15, shapes 32/1/0/208 ×3 + 3/1/0/4).

## 3. GitHub repo — ⚠️ PUBLIC AND REAL, BUT STALE (see Problem 1)

- https://github.com/segoku916/tape-gate-agent — **Public**, MIT, created
  2 Dec 2026, 40 commits, HEAD `01f81e8`.
- Contains the claimed code: `circuits/` (TAP-02 netlist generator +
  simulator), `contracts/` (TapeGateGuardian; test files contain **18**
  unit-test functions and **5** fork-test functions — counted as text;
  the suites were not re-executed in this audit, BUILDLOG records
  18/18 and 5/5 passing), `agent/`, `docs/EVAL-ABI.md`.
- **But:** the live README is still the Day-1 version (details in
  Problem 1), and the repo root has **no** `dashboard/`, `deweb/`,
  day logs, demo video, or submission package.

## 4. Demo video — ✅ VERIFIED

- `demo-video.mp4`: ffprobe → h264, **1920×1080**, **102.53 s** (≤ 180 s
  recommended cap; package's "1:43" is accurate).
- Full decode pass (`ffmpeg -f null`) completed with **zero errors**.
- Frames inspected at 30 s / 55 s / 75 s / 95 s: every on-screen hash
  (shown truncated, e.g. `0x66cf0a07…4c4`, `0xf988069d…6cd6`,
  `0xaa30aa24…7caf9`, `0x9dc347b9…6f4d`, `0x7b963e5c…e7a0`,
  `0xcd352af0…fb2e`) and every address (processor, Guardian, agent
  wallet) matches the verified on-chain records, including blocks
  77493646 / 77493692 and the `TapeGateRejected(1)` rejection card.

## 5. Submission mechanics — ⚠️ PARTIALLY VERIFIED (see Problem 3)

Established from the official page and its HTML:

- The submission channel is a **Google Form** — the official event
  page's own HTML links to `https://forms.gle/EoDNbxQ65dev1wFd9`.
  Three independent listings (opengrants.io, devgrantsdaily, hack123)
  corroborate "submit through the Google Form".
- **No OKX / OKX Web3 account requirement** appears anywhere on the
  event page, in the terms, or in any listing. The account needed is a
  **Google account** (the form refuses anonymous viewing — an
  unauthenticated fetch returns 401, i.e. sign-in is required even to
  view it, which usually means a file-upload question or a
  sign-in-restricted form).
- Deadline as displayed on the page: **"Submit through the submission
  form before December 7, 2026, at 23:59 UTC"** — and the terms still
  label it **provisional** (see Problem 6).
- **Could NOT be verified** (form not anonymously viewable; this audit
  was barred from logging in): the exact field list; whether a video
  link is a dedicated mandatory field and which hosts are accepted;
  whether a project logo/image upload is required; character limits.
- Prepared package block sizes, for limit-checking on submission day:
  one-liner 217 chars · product description 2,082 · target users 706 ·
  revenue model 436 · why users pay/stay 420 · TapeOut usage 1,783 ·
  built-during-event 1,058. The terms' four required description
  elements (product / target users + reach / revenue model / why users
  pay and stay) map 1:1 onto prepared blocks.

## 6. Eligibility sanity (terms clauses 3 / 6 / 7 / 8 / 11) — ✅ NO BLOCKER

- **Clause 3 (eligibility):** participants 18+; "Restricted Persons"
  under the X Layer Terms of Service are ineligible — that class covers
  sanctioned jurisdictions/persons; **Indonesia is not one**. The
  organizer "may verify eligibility and require winners to complete
  identity checks" — feasible (Variou has completed Persona KYC for
  another platform).
- **Clause 8 (compliance):** organizer may request verification
  information and suspend/refuse payment where legally required —
  standard, nothing Indonesia-specific.
- **Clause 11 (taxes):** prize amounts are pre-tax; taxes and any
  legally required deductions are the participant's — standard.
- **Clause 6 (prizes):** paid **in stages** against milestones agreed
  with each winning team after the event — not a lump sum (already
  known to Variou).
- **Clause 7 (recipient wallet):** must be self-custodial — the
  package's receiving wallet `0x2e69A524…0385` (the dedicated project
  wallet) satisfies this.
- **Watch item (not a blocker):** shortlisted teams attend an **offline
  Demo Day**; if TapeGate is shortlisted, travel may be involved. The
  terms do not state a remote option.

## 7. Package completeness — field mapping

| Form need (per event page + terms) | Prepared text | Status |
|---|---|---|
| Project name | "TapeGate Agent" | ✅ |
| One-liner | ready (217 chars) | ✅ |
| Product/service description | ready (2,082 chars) | ✅ |
| Target users + how to reach them | ready (706 chars) | ✅ |
| Revenue model | ready (436 chars) | ✅ |
| Why users pay / stay | ready (420 chars) | ✅ |
| TapeOut usage + processor address + circuit IDs | ready (1,783 chars) | ✅ (fix Problem 2 wording) |
| What was built during the event | ready (1,058 chars) | ✅ (fix Problem 4 dates) |
| Access link (apps/tools rule) | DeWEB gateway URL | ✅ live |
| Repository link | github.com/segoku916/tape-gate-agent | ⚠️ live but stale (Problem 1) |
| Demo video link | **[VIDEO LINK] — the only unfilled field** | ❌ needs Variou (YouTube upload) |
| Receiving wallet | `0x2e69A524…0385` | ✅ |
| Project logo / image | **unknown whether the form requires one; no logo asset exists** | ❌ unverified (Problem 3) |
| YouTube title + description | ready in package | ✅ |

## 8. PROBLEMS FOUND (numbered, severity + fix)

1. **HIGH — The public GitHub repo contradicts the submission.**
   The live README still says "The four circuits (generated, **not yet
   taped out — Day 2**)", lists the processor as "*(Day 2 — after
   tape-out)*" and the Guardian as "*(Day 3 — after deployment)*", and
   its Status section ends at Day 1 ("Tape-out and deployment wait for
   the agent wallet to be funded"). The repo also lacks `dashboard/`,
   `deweb/`, the run logs and the video that the local working copy
   has — so the package's "(manifest in the repo, `deweb/`)" claim is
   currently false for the public repo. A judge following the
   submission's repo link sees an apparently unbuilt project.
   **Fix:** push the local working copy's current state (updated README
   with the real processor/Guardian addresses and Days 2–4 status,
   BUILDLOG, `dashboard/`, `deweb/`, day2/day3 logs,
   deweb-publish-log) to GitHub before submitting, then re-open the
   repo page and confirm the README shows the real addresses.

2. **MEDIUM — The package's DeWEB bullet describes the past as future.**
   It reads "Package built and hashed… container opening costs exactly
   0.08 OKB… and is **scheduled as the final publish step**." In fact
   the DeWEB was **published on 3 Dec** and is live and verified (§2).
   **Fix:** rewrite the bullet in past tense with the live gateway URL
   and container address as proof. (Related housekeeping:
   `deweb/PUBLISH.md` still carries its pre-publish "NOT published"
   status — annotate it so nobody acts on it later.)

3. **MEDIUM — Submission-form specifics are unverified.**
   The Google Form refuses anonymous viewing (401), so its exact
   fields, a possible mandatory logo/image upload, video-host
   restrictions, and character limits are unknown (§5). No logo asset
   exists anywhere in the project.
   **Fix:** Variou opens the form signed in with his Google account
   before submission day (target 4–6 Dec), checks it against the §7
   mapping, and reports any surprise field (esp. logo upload or a
   tight character cap) so it can be prepared in time.

4. **LOW — "Built during the event (3–7 Dec 2026)" dates are imprecise.**
   The official event window is **16 Oct – 7 Dec 2026**; the repo was
   publicly created **2 Dec** and the Day-1 work (generator, Guardian,
   tests) was done 2 Dec, with tape-out/demo on 3 Dec — all inside the
   real window, but the heading's "3–7 Dec" contradicts the repo's
   public 2 Dec creation date.
   **Fix:** change the heading to "(2–7 Dec 2026)".

5. **LOW — Telegram claims run ahead of configuration.**
   `agent/src/telegram.ts` implements alerts and commands, but no bot
   token/chat ID was ever configured (Day-1 BUILDLOG), and the live
   demo ran via scripts through the Guardian — not the Telegram-driven
   agent loop. The package's present-tense wording ("Telegram is the
   control surface", "the user gets a Telegram alert") is unproven as
   stated.
   **Fix:** either configure a bot and run one alert end-to-end before
   submitting, or soften the wording to mark Telegram control as
   implemented-but-not-part-of-the-on-chain-demo.

6. **LOW — The deadline is still labelled "provisional" on the
   official page** (crawled 3 Dec 02:25 UTC: "This deadline is
   provisional; the official event page will confirm the final date").
   **Fix/mitigation:** keep the plan to submit 7 Dec evening WIB
   (≈12:00 UTC, ~12 h inside the deadline) and re-check the event page
   on the morning of 7 Dec WIB for a final-date change.

## 9. NEEDS VARIOU PERSONALLY (minimum actions)

1. **Upload the demo video to YouTube** — file
   `tapegate/demo-video.mp4` (1:43, verified §4); title + full
   description are ready in the package. Paste the resulting URL into
   the package's **[VIDEO LINK]** slot — the only unfilled field.
   *By: before submitting (7 Dec).*
2. **Open the submission Google Form signed in** (Google account; no
   OKX account needed) and verify the field list against §7 — esp. any
   mandatory logo/image upload, video-link field/host, character caps.
   *By: 4–6 Dec, not submission day.*
3. **Sync the GitHub repo** (Problem 1) — push the updated local state
   and confirm the live README shows the real addresses.
   *By: before submitting.*
4. **Submit the form himself on 7 Dec** — target evening WIB; hard
   deadline 23:59 UTC. (This audit logged into nothing and submitted
   nothing, per instructions.)
5. *Optional:* approve configuring the Telegram bot **or** the
   Problem-5 wording softening.
