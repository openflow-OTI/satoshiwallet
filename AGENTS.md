<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- The Satoshi Wallet UI lives in `src/app/App.tsx` (originally from Replit) and is rendered once in `__root.tsx` inside `<ClientOnly>` because it reads localStorage during render. Keep its markup/classes; change only what the user asks. Why: the user wants the original UI preserved.
- Keys are handled only in the browser by `src/lib/wallet-keys.ts` (BIP39/BIP32 + @scure/btc-signer); secrets are stored per wallet as a password-encrypted vault (PBKDF2 + AES-GCM) and only signed transaction hex reaches the server. Why: private keys must never leave the device.
- Public-address imports are allowed only for addresses in `ALLOWED_ADDRESS_IMPORTS` (wallet-keys.ts); others are refused. Why: the owner wants view-only access for his own two wallets only. They use a distinct address secret in the encrypted vault and are rejected by signing; importing the matching key upgrades the existing entry. Why: preserve password verification without pretending a public address grants spending authority.
- `src/lib/router-compat.tsx` provides wouter's `Link`/`Route`/`Switch`/`useLocation` on top of TanStack Router; page route files only supply `head()` and render null. Why: keeps App.tsx unchanged while TanStack Router stays the only router.
- Bitcoin data is proxied through server routes under `src/routes/api/bitcoin/*` (helpers in `src/lib/bitcoin-proxy.ts`), keeping the original Express paths. Why: the browser code calls these exact URLs.
- `tsconfig.json` disables `noImplicitOverride` and `noUncheckedIndexedAccess` to match the original project's compiler settings. Why: the imported code was written against those settings.
- The 4-digit code replaces the wallet password: it is the vault key (PBKDF2 + AES-GCM) and is hashed in `satoshi-app-pin`; the code screen shows on every open. Wallets saved with an old password are re-encrypted once on the create-code screen (flag `satoshi-vault-pin`). The code cannot be reset; auto-lock after 5 minutes and immediately when the page is hidden (minimized); the number pad auto-unlocks. Why: user wants only the code, always first.
- Transaction USD values use the BTC price at the transaction's block time (`/api/bitcoin/historical-price`, cached per txid in localStorage `satoshi-tx-prices`); pending transactions use the live price. Why: history values must not move with the market.
- The USD display-unit option changes only the main Overview balance to the selected wallet's live fiat value; other Bitcoin amounts and historical USD calculations remain unchanged. Why: keep a dashboard presentation preference separate from transaction valuation and sending.
- Address-only imports are claimed once via the `claim_wallet_address` database function (Lovable Cloud, called from `src/lib/address-claims.ts` with a random per-device token in localStorage `satoshi-device-token`); after the first import nobody, not even the claiming device, can import them again. Why: the owner wants those two wallets usable only by him.

## Continuity documentation

- Before work, read `docs/handoff.md`, `docs/decisions.md`, `docs/native-app-plan.md` and `roadmap.md`; follow `CONTRIBUTING.md`. Update task states/evidence and any changed requirements in the same commit as the related work. Why: contributors must continue safely without the original agent or chat.
