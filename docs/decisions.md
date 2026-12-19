# Product decisions and boundaries

Updated: 2026-12-18. These are durable owner requirements, not a transcript.
Latest explicit owner decisions override earlier suggestions. Runtime implementation and current Cloud rows must be checked separately; this file is not evidence that a feature is finished.

| ID | Decision | Scope / reason |
| --- | --- | --- |
| D01 | Change only explicitly requested parts of the imported Replit website. | Website; preserve original look, copy and behavior. |
| D02 | Native phone design is card-free. | Planned phone app only; not permission to remove web cards. |
| D03 | Dark Satoshi identity, readable white text, original green accents; no blue. | Native direction; web text colors stay exactly as before. Broad green-heading restyling was also rejected. |
| D04 | Creation shows a phrase with Copy and a write-and-keep-safe warning only. | Planned phone app; no confirmation checkbox, word quiz, copy-required gate or backup verification. Supersedes earlier backup-confirmation advice. |
| D05 | No later stored-key/phrase reveal or recovery section. | Planned phone app; saved-phrase/key import remains allowed. Encrypted signing material is still needed. |
| D06 | Four-digit code is first on every open; auto-unlock with correct code; lock on background and five-minute inactivity. No separate wallet password/code reset. | Preserve existing user-facing behavior in the phone version. |
| D07 | Keys generated/imported and encrypted on the device; signing happens there. | Never hardcode, commit, upload or log real keys/phrases. No UniSat dependency. |
| D08 | Only the two addresses in `ALLOWED_ADDRESS_IMPORTS` may import by address, silently through the existing input. | Address-only entries cannot sign; never label the app “watch-only.” |
| D09 | Each permitted address can be claimed only once; removal does not reopen it, even for the same device. | An exceptional reset needs separate owner approval; never add an automatic/public reset. |
| D10 | Already-claimed address shows “This is not a valid private key or recovery phrase.” | Do not reveal claim status. Availability failures are different; do not bypass the check. |
| D11 | Confirmed transaction USD values use block-time BTC price; pending uses live price. | History, receipts and statements must not drift with current market prices. |
| D12 | USD display-unit setting changes the main Overview balance only. | Do not change sending units or historical amounts inadvertently. |
| D13 | Uploaded logo only on phone icon/system launch screen, with a slightly larger B and unchanged circle/frame. | Original in-app marks and browser tab remain; no extra in-app splash. |
| D14 | Text and amounts must be comfortably readable. | Both website and native phone app. |
| D15 | Long-press copying was disabled on the website; deliberate Copy actions remain. | Native handling must be checked separately; do not accidentally remove phrase Copy. |
| D16 | Plans, task states and handoffs live in the Git-synced repository. | Any contributor must be able to continue without chat access. |

## Rejected or superseded directions

- Blue text palette and broad green text restyling: owner wants the original website colors.
- Uploaded logo everywhere inside the website: owner wanted phone icon and system opening only.
- Hardcoding recovery phrases: unsafe; no real phrases belong in these documents or code.
- A backup-confirmation checkbox/word quiz during native creation: owner explicitly wants only copying and a warning.
- A later key-reveal/recovery screen: not wanted.
- Old 4–6 digit app-lock and separate password wording: current user-facing requirement is a four-digit code. Some lower-level legacy helpers/tests still accept 4–6; do not mistake that for permission to change the UI.

## Open decisions, not defaults to silently implement

1. Confirm the native app shares the website's features/services, or specify differences.
2. Approve detailed phone screen layouts and native implementation start.
3. Choose owner-approved timing for any exceptional reopening of the two address imports after private installation. This request does not authorize another reset.
4. Confirm store-account ownership, legal disclosures, release regions and submission timing when release work begins.

Android-first private testing followed by Google Play, then possibly iPhone, is the recommended order; no build or store submission is authorized by documentation alone.
