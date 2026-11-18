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

- The imported Satoshi Wallet UI (`src/app/App.tsx`) is kept byte-for-byte from the Replit source except import paths; it is rendered once in `__root.tsx` inside `<ClientOnly>` because it reads localStorage during render. Why: the user asked that their app not be changed.
- `src/lib/router-compat.tsx` provides wouter's `Link`/`Route`/`Switch`/`useLocation` on top of TanStack Router; page route files only supply `head()` and render null. Why: keeps App.tsx unchanged while TanStack Router stays the only router.
- Bitcoin data is proxied through server routes under `src/routes/api/bitcoin/*` (helpers in `src/lib/bitcoin-proxy.ts`), keeping the original Express paths. Why: the browser code calls these exact URLs.
- `tsconfig.json` disables `noImplicitOverride` and `noUncheckedIndexedAccess` to match the original project's compiler settings. Why: the imported code was written against those settings.
