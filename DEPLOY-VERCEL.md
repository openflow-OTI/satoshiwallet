# Moving Satoshi Wallet to Vercel

This app is a TanStack Start project, so it needs a host that runs server code — a plain
static host will serve the pages but the wallet data will fail. Vercel does run it, and this
project is already set up for it: `nitro` is installed and the build picks the Vercel target
by itself. No code changes are needed.

## What was checked here

- `vite build` with Vercel's own environment variables produces `.vercel/output` with the
  `vercel` preset, a `__server` function on the `nodejs22.x` runtime, static assets first, and
  a catch-all rule sending every other path (including `/api/...`) to the server function.
- The same build run as a plain Node server answered every wallet endpoint correctly:
  `/api/healthz`, `/api/bitcoin/prices`, block height, recommended fees, address stats,
  unspent outputs, transaction history, the `POST /api/bitcoin/{network}/tx` validation,
  the `/send` page, and a 404 for unknown paths.
- No secrets are involved. The app has no database and no logins, so there is nothing to copy
  into Vercel's Environment Variables. Private keys and recovery phrases never leave the
  phone: they are stored in the browser only, so moving hosts does not expose them.

## Route A — GitHub (recommended, rebuilds on every change)

1. In Lovable: **Project settings → Git → GitHub**, connect a GitHub account. Lovable creates a
   new private repository and syncs both ways.
2. On Vercel: **Add New → Project → Import** that repository, then **Deploy**.
3. Vercel detects TanStack Start / Nitro on its own. Do not set an output directory.

How the sync behaves once it is connected:

- Lovable works on one branch at a time — the synced branch (usually `main`). Every change made
  here is committed and pushed to that branch, and Vercel starts a new build for each push.
- Commits on any other branch never reach Lovable or Vercel until they are merged into the
  synced branch.
- The repository is created private, so it is not public code. Nothing in it is secret: the app
  has no database, no logins and no API keys, so there is nothing to add to Vercel's
  Environment Variables.
- If the repository is ever renamed on GitHub, the sync keeps running. If it is deleted, the
  sync stops.

## Route B — upload the folder (works from a phone, no GitHub)

1. Take the `satoshi-wallet-vercel.zip` copy from the project's Files.
2. On Vercel: **Add New → Project**, then use the folder upload / **Deploy** from the
   dashboard, or run `vercel` in the unzipped folder from a terminal.
3. Vercel reads `bun.lock` and installs with Bun. If install fails, delete `bun.lock` and
   `bunfig.toml` from the copy and let it use npm instead.

## Settings to confirm on Vercel

| Setting | Value |
| --- | --- |
| Framework Preset | TanStack Start (or Nitro). If Vercel picked "Vite" or "Other", change it. |
| Build Command | `npm run build` (the default) |
| Output Directory | empty — leave it alone |
| Node.js Version | 22.x |
| Environment Variables | none needed |

If every page 404s after a green build, the preset is wrong: Vercel is serving a static
`index.html` instead of the server function. Switch the preset back to TanStack Start and
redeploy.

## After deploying

Open the Vercel URL and check these:

1. The home page shows a balance and a USD value.
2. **History** loads transactions, and **View receipt** and **Statement** open.
3. **Send** fills an address, shows a fee, and the review screen appears (you do not have to
   broadcast anything to check this).
4. **Receive** shows the address and its QR code.
5. Close the tab and reopen it: the PIN pad appears and unlocks automatically.

## Address (domain) rules on Vercel

- Chosen production address: `https://satoshi-wallet-app.vercel.app` (renamed from
  `satoshiwallet-sigma.vercel.app`). Wallets live in browser storage tied to the address, so the
  new address starts empty and each wallet must be imported again with its recovery phrase.

- A Vercel-provided address has exactly one part before `vercel.app`, taken from the project
  name: `<project-name>.vercel.app`. Two-part names such as `satoshi.wallet.vercel.app` are not
  served — they answer 404. Checked on 2026-11-30 with `curl`: `satoshi.wallet.vercel.app` and a
  random `randomxyz9.wallet.vercel.app` both returned 404, while `satoshiwallet-sigma.vercel.app`
  returned the app. Vercel's own rename box says the same thing: `"<scope>" does not have access
  to "*.wallet.vercel.app" domains` — the parent part belongs to Vercel, not to the account.
- Clean names are already taken by other people: `satoshi-wallet.vercel.app` and
  `satoshiwallet.vercel.app` both serve different sites. Check any name you want before renaming:
  `curl -s -o /dev/null -w '%{http_code}\n' https://<name>.vercel.app/` — `404` means it is free.
- To rename: Vercel → project → **Settings → Domains**, edit the `*.vercel.app` address (or
  **Settings → General → Project name**). Nothing in this app's code needs changing: the manifest
  and the offline script use relative paths, and no file stores the site's own address.
- Renaming changes the browser storage the wallets live in, so the new address starts empty.
  Import each wallet again with its recovery phrase, and re-install any home-screen shortcut.
- A domain you buy (e.g. `satoshiwallet.xyz`) is the only address that is truly yours: add it
  under **Settings → Domains** and set it as primary.

## Domain and the old site

- The Lovable **Publish** button only updates `satoshiwallet.lovable.app`. It never touches a
  Vercel deployment, and a Vercel deploy never updates the Lovable site.
- To move the address: in Vercel, **Project → Settings → Domains**, add your domain, then set
  the DNS records Vercel shows you. A domain connected in Lovable keeps pointing at Lovable
  until you move the DNS.
- To finish the move: unpublish in Lovable (or leave it as a backup copy). Vercel becomes the
  only place the wallet is served from.

## Things to keep in mind

- Wallets live in the phone's own browser storage, tied to the address bar. Opening the app at
  a Vercel URL does **not** show the wallets you added at the Lovable URL. Import each wallet
  again with its recovery phrase or private key before sending anything, and keep the written
  copies safe.
- The recovery-phrase and password rules are unchanged: the password encrypts the key on the
  device, and a forgotten password cannot be reset.
- Vercel's Hobby plan is enough for this app; it makes a handful of small requests per page
  load to public Bitcoin data sources.
