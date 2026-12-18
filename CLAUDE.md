# BATTLE GO

A single-file HTML game (`index.html`): a cyborg arena shooter with a hub of tabs and wave-based missions. It runs on phones and PCs. There is no build step and no dependency: open `index.html` in a browser.

## Rules from the owner

- Upgrade the game that exists. Never start a new one.
- Do not delete, replace, reset or break existing features.
- Keep every player's saved progress working (levels, inventory, purchases, skins, companions).
- Everything added must actually work, not only look right.
- Keep it responsive on mobile and PC.
- Test before finishing, on a desktop and a phone-sized screen.
- The owner is not a developer and plays on a phone and a PC. Explain changes in plain language.

## How the file is laid out

- One `<style>` block, then the screens (`s-title`, `s-power`, `s-load`, `s-hub`, `s-game`), then one `<script>` whose whole body sits inside a block `{ ... }`, so nothing is a global.
- Core state: `S` (the save), `G` (the current mission), `ACT` (click actions). Buttons carry `data-act` and `data-arg`; one delegated click handler calls `ACT[act](arg)`.
- Features were added as modules placed just before the `/* ================= BOOT ================= */` marker. A module wraps an earlier function (`{const _f=f; f=function(){ ... _f() ... }}`) instead of rewriting it. Keep doing that.
- Hub tabs are functions (`tDeploy`, `tShop`, `tPremium`, ...) listed in the map inside `renderHub`.
- Main data tables: `SECTORS`, `POWERS` (elements), `DIFFS` (difficulty modes), `WEP`, `CPS` (companions), `SKINS`, `COS` (cosmetics), `PREM` (Premium Shop catalog).

## Saves

- The save is in `localStorage` under `battlego_save_v1`. Old saves must keep loading.
- `merge()` keeps only keys it knows. A new top-level save key must be added to `XKEYS`, and the module that adds it wraps `merge()` to fill in defaults.
- Save codes (System tab) are the compressed save. Old and new code formats both import.
- Parental Controls are stored apart from the save, under `battlego_parent_v1`, so resetting progress does not remove the parent PIN.

## Premium Shop and payments

- `PAYCFG.provider` is `null`, which is demo mode: nobody is charged and nothing is delivered. Do not fake a payment or hand out premium items without a real, verified payment.
- The comment above `PAYCFG` describes the server a real payment provider needs. The game only delivers on a receipt signed by that server.
- Every real-money purchase goes through the parent PIN. That must stay.

## Checking changes

- Changes so far were checked with Playwright driving Chrome at 1366x860 and 390x820, watching for page errors.
- After pressing "Enter battle" on a new game there is a loading screen (`s-load`); tapping it after about half a second skips it.
