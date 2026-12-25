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
- Welcome, Daily login and AFK rewards are not popups. They show one at a time in the `#hubNote` strip under the tabs (`hubNotes()` in the bug-fix module), so the hub stays usable. Add a new hub prompt there instead of opening `modal()` when the hub opens.
- `toastPlace()` decides where toasts go: bottom of the screen in the hub, under the HUD in a mission on a narrow screen, top while paused or while a window is open. Toasts must not cover the hub header, the pause menu or the phone fight buttons.
- Auto-sell duplicates is off unless the player switched it on (`S.autoSell===true`). Never sell a player's items without that.
- Two AFK sectors: AFK Zone (Lv 500, `afk:1`) and AFK Overdrive (Lv 1500, `afk:2`, module "AFK SECTORS"). There is one offline camp; `S.afk.tier===2` means it runs in AFK Overdrive. Rewards per sector are in `AFKT`. The module's own strings are translated in its `AFKK`/`AFKI18` tables, same line-per-key rule as `I18K`/`I18T`.
- The Drone Workshop's orbital drones (`G.drs`) are drawn as ringed orbs. The Mini Drone picture belongs to the companion only, so the two are not mistaken for one companion shown twice.
- Main data tables: `SECTORS`, `POWERS` (elements), `DIFFS` (difficulty modes), `WEP`, `CPS` (companions), `SKINS`, `COS` (cosmetics), `PREM` (Premium Shop catalog).

## Saves

- The save is in `localStorage` under `battlego_save_v1`. Old saves must keep loading.
- `merge()` keeps only keys it knows. A new top-level save key must be added to `XKEYS`, and the module that adds it wraps `merge()` to fill in defaults.
- Save codes (System tab) are the compressed save. Old and new code formats both import.
- The guided tutorial teaches moving to another device: its first step says where to load a code, and after the first fight it walks through Export, Copy, keeping the code safe, and Import (the SAVE LESSON module, just before BOOT). The System tab's "How to move to another device" button runs only that lesson. The title screen has a "Load save code" button for a fresh device. The import window shows what the code holds before it replaces anything.
- The guided tutorial ends by having the new player open Change difficulty on the Deploy tab and pick Easy; it finishes only once Easy is selected (TUTORIAL END module, just before BOOT). Players who already finished the guide are never moved, and a replay from the System tab skips these steps.
- Normal unlocks by winning a mission on Tutorial difficulty or on Easy (`S.dclr.easy`). An Easy win does not set `tutDone`, so the Tutorial graduation coins and title stay tied to the Tutorial difficulty.
- While the language screen is open, the tutorial guide card is hidden so it cannot cover the screen's buttons.
- Parental Controls are stored apart from the save, under `battlego_parent_v1`, so resetting progress does not remove the parent PIN.
- The chosen language is stored apart from the save, under `battlego_lang_v1`, so it is not in save codes and survives a progress reset.

## Languages

- The language module (just before BOOT) translates the page text after it is drawn. `I18K` is the list of English source strings, one per line. Each language in `I18T` is a block with exactly one line per `I18K` line, in the same order, keeping `{0}`/`{1}` placeholders. `I18P` holds patterns for text with numbers or names in it (`WAVE 3 / 10`, `Lv 12`).
- English is the source text and the fallback: anything not in `I18K` stays in English. Adding a string to `I18K` means adding a line to every language block at the same position.
- Lore, item, sector and enemy names, item descriptions and text drawn on the game canvas are not translated.
- Arabic, Hebrew and Persian switch the page to right-to-left. The mission HUD and touch controls are kept left-to-right so the joystick and buttons stay where players expect them.

## Premium Shop and payments

- `PAYCFG.provider` is `null`, which is demo mode: nobody is charged and nothing is delivered. Do not fake a payment or hand out premium items without a real, verified payment.
- The comment above `PAYCFG` describes the server a real payment provider needs. The game only delivers on a receipt signed by that server.
- Every real-money purchase goes through the parent PIN. That must stay.

## Checking changes

- Changes so far were checked with Playwright driving Chrome at 1366x860 and 390x820, watching for page errors.
- The first time the game opens (no `battlego_lang_v1` stored), a language screen covers the title. Close it (`[data-act=langClose]`) or pick a language before clicking anything else, or set `battlego_lang_v1` to `en` before loading.
- After pressing "Enter battle" on a new game there is a loading screen (`s-load`); tapping it after about half a second skips it.
