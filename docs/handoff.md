# Start here: contributor and agent handoff

Updated: 2026-12-18. Purpose: continuation without the original chat or original agent.

## First ten minutes

1. Read root [AGENTS.md](../AGENTS.md) and [README.md](../README.md).
2. Read [decisions](decisions.md), [native plan](native-app-plan.md) and [roadmap](../roadmap.md), in that order.
3. Check `git status --short` and recent `git log`. Preserve uncommitted work; do not rewrite shared history.
4. Inspect the actual code relevant to the selected task. A roadmap entry is not a runtime diagnosis.
5. Follow [CONTRIBUTING.md](../CONTRIBUTING.md); choose one ready task and update its state before implementation.

**Next action:** ask the owner to authorize native implementation and confirm whether it shares the website's features/services. Do not scaffold, redesign the website, reset address claims or submit to a store just because the plan exists.

## Verified repository baseline

At this documentation handoff, repository inspection found the web app and tests below, and no native `expo/` or `mobile/` app in the inspected file inventory. This is a code baseline, not a live deployment audit.

| Area | Where to look | Notes |
| --- | --- | --- |
| Existing wallet UI | `src/app/App.tsx`, `src/styles.css` | Preserve original web markup/classes. Creation currently has a phrase-saved checkbox; native Copy-plus-warning is planned, not applied here. |
| Browser rendering | `src/routes/__root.tsx` | App rendered once inside ClientOnly; nested route Outlet retained. |
| Navigation | `src/lib/router-compat.tsx`, `src/routes/*.tsx` | Compatibility layer above TanStack Router. |
| Keys, vault, signing | `src/lib/wallet-keys.ts` | BIP39/BIP32, PBKDF2/AES-GCM, local signing; native compatibility must be validated. |
| Address claim client | `src/lib/address-claims.ts` | Calls `claim_wallet_address`; refused claim uses invalid-key wording. |
| Bitcoin service | `src/routes/api/bitcoin/*`, `src/lib/bitcoin-proxy.ts`, `src/lib/bitcoin.ts` | Prices, history, UTXOs, fees, blocks and broadcast paths. |
| Price/block details | `src/app/PriceChart.tsx`, `src/app/LatestBlocks.tsx` | Existing web detail views. |
| Phone shortcut assets | `public/pwa-*.png`, `public/apple-touch-icon.png`, `public/manifest.webmanifest` | Installed-web-app artwork is not proof of a native app. |
| Regression coverage | `src/test/*.test.ts*`, `vitest.config.ts` | Keys/signing, claims, locks, routing, display unit. |
| Cloud schema history | `drizzle/migrations/`, generated integration types | History only; actual deployed rows/policies/function state require a live authorized query. Never hand-edit generated history/types. |
| Build setup | `package.json`, `vite.config.ts` | React/TanStack Start/Vite; Bun package management; existing scripts are authoritative. |

## Services and deployment boundaries

- Owner-reported web production URL: https://satoshi-wallet-app.vercel.app. Not checked live in this documentation task.
- Lovable preview and Vercel production are different hosts. Browser wallet storage is tied to origin/device; it does not migrate automatically.
- Lovable Cloud stores the shared one-time claim rule. Keys and vaults are not stored there. Never include Cloud secrets or service credentials in a handoff.
- Git changes and deployment are different states. A commit here does not prove GitHub received it, Vercel deployed it or the store approved it. Check the relevant UI before claiming delivery.
- [DEPLOY-VERCEL.md](../DEPLOY-VERCEL.md) is historical deployment guidance. Its “no database” / “no environment variables needed” statements predate Cloud claims and must not be relied on for a new environment. Inspect current integration configuration without printing secrets.

## Claim state warning

A previous owner-requested reset is recorded in Git history/old roadmap; neither that record nor a passing mocked test proves whether the two addresses are claimed now. Do not query private rows unnecessarily. If a future approved access task requires it, check actual state through authorized Cloud tools before acting.

Never use a real owner-address import as a smoke test: it consumes the one-time opportunity. Routine tests must use mocks/disposable fixtures. Never clear a claim without the owner's explicit reset authorization.

## What to update before handing off

Update the roadmap task state, evidence and next action; update the plan/decisions only when requirements or scope changed. Include a compact handoff in the commit/PR:

```text
Task ID:
Result and files changed:
Checks run and results:
Not checked:
Open blocker and who/what resolves it:
Next exact action:
Owner decisions changed (if any):
```

Do not paste private chat, recovery phrases, PINs, real transaction signing material or secrets. Capture durable decisions, not a transcript. If chat contradicts these docs, ask the owner and record the confirmed correction.
