# Native Satoshi Wallet plan

Status: planning only; no native app has been created. Updated: 2026-12-18.
Owner: Dan Shila. Execution status belongs in [the roadmap](../roadmap.md).

## Goal and boundary

Create a polished Android-first phone app alongside the existing Satoshi Wallet website, with a possible iPhone release later. Preserve the website's existing look and behavior. This document records direction, not permission to start implementation or submit to a store.

The website itself is not an APK or an App Store app. The intended native version uses Expo in Lovable; confirm current platform build/distribution guidance before starting. Do not replace the web project or assume browser storage is available to the phone app.

## Owner-approved requirements

- A card-free phone layout: open space, clear typography and line-separated lists, not boxed dashboard cards.
- Keep the Satoshi identity: dark background, readable white text and original green accents; no blue experiment.
- Large readable balances, Bitcoin amounts, USD values, labels and controls.
- Uploaded green Bitcoin logo only on the installed phone icon and system opening screen. Keep the larger B, with its circle/frame unchanged. Do not add an extra in-app splash or replace existing in-app/browser-tab marks.
- At wallet creation show the 12-word phrase, an explicit Copy action that copies it to the clipboard, and a warning to write it down in order and keep it safe.
- **No backup confirmation, checkbox, word quiz, proof of copying or backup-verification step.** Continuing must not depend on any of these. Copying is available, not compulsory.
- No later saved-key/phrase reveal screen or recovery section. Importing a previously saved phrase/key remains separate from revealing a stored one.
- Retain the four-digit code-first experience, automatic unlock after the correct code, locking when minimized/backgrounded and after five minutes of inactivity. Do not introduce a separate wallet password or a code reset.
- Keep secrets on the device and sign there; only signed transaction hex goes to the service. A public address never grants spending authority.
- Keep the two-address one-time import restriction, and the same invalid-key warning for an already-claimed address. Never reopen either address automatically.

Suggested warning (draft copy, not owner-supplied wording): “Write these 12 words down in order and keep them somewhere safe. Anyone with them can spend your bitcoin. If you lose them and this device, your wallet cannot be recovered.”

Hiding the phrase later does not remove the encrypted key needed for signing. Clipboard copying exposes the phrase to the device clipboard; it must not silently sync to a service, appear in analytics/logs or enter the repository.

## Recommended screen direction — still to be approved in detail

| Screen | Direction |
| --- | --- |
| Overview | Wallet name, large unboxed balance, Send and Receive actions; price, on-chain balance and latest block as full-width rows with thin separators and arrows. |
| Wallets | Simple list; clear selected-wallet indicator; create/import actions; no card per wallet. |
| History | Line-separated transactions with amounts, dates and statuses; receipt and statement access. |
| Send | Recipient and amount entry, fee selection and Send max; clear review before broadcasting. |
| Receive | Address, QR and deliberate Copy action. |
| Settings | Display unit BTC/sats/USD, lock and relevant device preferences; no later key-reveal option. |
| Navigation | Comfortable fixed bottom navigation; restrained transitions; respect system safe areas and text scaling. |

## Build order

1. Resolve how the phone app relates to the website's features and services. Map all retained behavior and identify native-specific boundaries.
2. Approve screen layouts and flows without altering the website.
3. Scaffold the native app using the supported Lovable workflow; record its actual directory and package commands.
4. Prove native random generation, encrypted secure storage, lock lifecycle and local signing with test-only wallets before building real-money flows.
5. Implement creation/import and basic navigation; creation is Copy plus warning only.
6. Connect balance/history/price/block data, then receipts, statements, display units and transaction review/send. Preserve historical USD valuation and fee behavior.
7. Verify the one-time address claim flow without consuming or clearing the owner's real claims during routine testing.
8. Test on a real Android phone; produce a private test release through the supported distribution path.
9. Only after owner approval, prepare Google Play release. Consider iPhone separately after Android validation.

See [roadmap](../roadmap.md) for gates, dependencies, evidence and blocked work.

## Technical design to validate before implementation

- Native storage is not browser localStorage. Choose and document a secure native vault, cryptography compatibility and installation/update behavior; do not copy the browser storage mechanism blindly.
- The existing four-digit code has a small guessing space. Assess offline attack resistance and device-keystore protection without silently changing the owner's code experience. Do not describe this wallet as audited or safe for production funds without an actual security review.
- Keep transaction signing and phrase derivation device-only. Never send plaintext keys/phrases/code to Vercel, Lovable Cloud, crash reporting, AI or analytics.
- Inventory existing web Bitcoin endpoints and select a real service base URL. Secrets must not be embedded in the mobile bundle.
- Address claims use shared persistent Lovable Cloud state. Do not fork a new list that accidentally grants another import; inspect actual state when authorized access work starts.
- Browser wallets do not transfer automatically to a native installation. Key-based wallets need saved-key import; reopening the two address imports requires a separate explicit owner-approved reset.
- No private test should broadcast a mainnet transaction or consume a real owner claim without explicit approval. Use disposable test keys and testnet where suitable.

## Release gates and unresolved inputs

Before building: owner approval to start, and confirmation of shared website features/services versus an independent phone app.
Before private release: real-device test results, signing/build ownership, current platform guidance and owner-approved address-reset timing if needed.
Before stores: developer accounts, verified current store rules for cryptocurrency wallets, legal/privacy disclosures, release metadata, supported regions, signing credentials and owner submission approval.

An APK is an Android installation artifact; Play submission normally uses an Android App Bundle, and iPhone requires its own build and review. The exact supported Lovable distribution path, account fees, testing requirements and store eligibility must be checked at release time. Do not promise approval or a downloadable APK until a release has actually been produced and checked.

## Not included

No redesign of the website, hardcoded phrases, online key backup, later key reveal, confirmation-based backup flow, public claim reset, new wallet login account system, extra features from the optional backlog or store submission without approval.
