# Satoshi Wallet roadmap

Updated: 2026-12-18. Task states live here; the [plan](docs/native-app-plan.md) holds scope and [decisions](docs/decisions.md) hold requirements.

## State system

PLANNED = not yet authorized/ready; READY = authorized and dependencies met; IN PROGRESS = actively assigned; BLOCKED = cannot continue, with a specific dependency; VERIFY = written, checks incomplete; DONE = acceptance criteria and checks recorded; DEFERRED = optional, do not start without approval.

Keep one assignee per active task (human name or agent/session). Replace stale next-action notes when work resumes. Never confuse a source-code commit with a production deployment or store release.

## Current request: portable project documentation

| ID | State | Assignee | Outcome / evidence |
| --- | --- | --- | --- |
| DOC-01 | DONE | Lovable | Native plan and exact Copy-plus-warning requirement saved; no confirmation/quiz. Local document links checked successfully. |
| DOC-02 | DONE | Lovable | Staged roadmap, decisions, contributor workflow and handoff saved. Seven documents passed local-link checks; `git diff --check` passed; 33 existing web tests passed. |

No app code, address claim or store submission is included in this request.

Verification: `bun run test -- --maxWorkers=2` passed (5 files, 33 tests); fresh platform build log reported `build OK`. Local Markdown links resolved and diff whitespace check passed. No production URL, native device, current Cloud claim state, GitHub sync or Vercel deployment was checked. GitHub delivery must be confirmed in Project settings → Git after this commit syncs.

## Native journey

No native implementation has started. Start only after the owner approves the next phase.

| ID | Stage / state | Depends on | Acceptance gate / next action |
| --- | --- | --- | --- |
| N01 | Scope — BLOCKED | Owner | Ask whether native shares website features/services or is independent; obtain authorization to implement. Record the answer. |
| N02 | Screen design — PLANNED | N01 | Approve card-free Overview, Wallets, History, Send, Receive, Settings and code/creation flows. Copy plus warning only; no backup confirmation or later reveal. |
| N03 | Native foundation — PLANNED | N02 | Scaffold supported Expo app beside website; document actual paths/commands; app opens in Quick view/device; website unchanged. |
| N04 | Device vault & lock — PLANNED | N03 | Validate native crypto/randomness and secure storage; four-digit code lifecycle; local keys/signing boundary; wrong-code and background/idle tests; document uninstall/update behavior and security limitations. |
| N05 | Create/import & navigation — PLANNED | N04 | Valid phrase/key import and new 12-word creation; explicit clipboard Copy plus warning; Continue has no backup gate; no later reveal; encrypted persistence and address-only signing refusal tested. |
| N06 | Wallet information — PLANNED | N05 | Balance/history/price/block services with loading/error/empty states; detail views, receipts/statements and BTC/sats/USD display; historical USD rule preserved. |
| N07 | Sending — PLANNED | N06 | Recipient/fee/review/Send max and local signing tested with disposable testnet keys; no accidental broadcast or mainnet funds in routine checks. |
| N08 | Claims & migration — PLANNED | N05 | Shared one-time claim rule and generic invalid-key message tested with mocks/authorized disposable fixtures. Explain separate device storage; any owner-address reset requires new approval and carefully agreed installation timing. |
| N09 | Android private release — PLANNED | N07, N08 | Verify current supported build/distribution path; real-phone checks including install/update/lock/clipboard/network/signing; private artifact actually produced and tested; owner approves testing. |
| N10 | Google Play preparation — PLANNED | N09 | Check current wallet policies/account eligibility; collect owner developer account, signing ownership, privacy/legal details, regions and store assets; test release requirements satisfied. |
| N11 | Google Play release — PLANNED | N10 | Owner approves submission; record submitted version and actual review outcome. DONE only once availability is verified, not when uploaded. |
| N12 | iPhone evaluation/release — DEFERRED | Android validation, owner | Separate iOS crypto/storage/device checks, Apple account/policy review and submission approval; do not assume Android build transfers. |

For each task started, add an evidence block below using the template. Do not invent future native paths, successful tests, APK links, dates or store approval.

## Evidence template for active/completed native tasks

```text
Task ID / state / assignee:
Commit or PR:
Acceptance criteria met:
Check commands/device and results:
Not checked:
Blocker and resolver:
Next exact action:
```

## Existing web baseline — retained, not re-certified here

Repository code/tests and historical commits contain:
- In-app create/import from phrases and keys; encrypted local vaults; device signing/broadcast; no UniSat.
- Four-digit code-first flow, legacy password-vault migration and background/idle lock.
- Silent permitted-address imports, shared one-time claims and generic invalid-key warning on refused claims.
- History/receipts/statements with historical USD valuation; Send max.
- BTC/sats/USD Overview display, price chart and tappable balance/latest-block details.
- Original in-app colors/marks; uploaded logo and larger B confined to phone shortcut/system-opening artwork.

Last address-reset work is historical (see commits `76367bc`, `dd4c337`). Current claim rows are **not checked** by this handoff. Do not treat the past reset as a new import entitlement.

## Optional backlog — owner approval required

| Idea | State |
| --- | --- |
| Scan recipient QR | DEFERRED |
| Contacts/address book | DEFERRED |
| Receive QR with requested amount | DEFERRED |
| Naira / other currencies | DEFERRED |
| Price alerts | DEFERRED |
| Fee bump for stuck transactions | DEFERRED |

Backup confirmation/reminder until a phrase is confirmed is not in the native backlog: the owner explicitly rejected that flow. No later key-reveal process is planned.
