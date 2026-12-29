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

## Sister sectors

- Each endless sector has a 10-wave sister sector at the same required level, shown right after it on Deploy (SISTER SECTORS module): Rift Breach (Lv 15, beside Infinity Rift), Sunrise Shift (Lv 500, beside AFK Zone), Diamond Reserve (Lv 1200, beside Golden Vault), Eclipse Sanctum (Lv 1500, beside AFK Overdrive), Null Breach (Lv 3,000, beside Null Expanse). The endless sectors are unchanged.
- They are pushed after every older sector (indices in `SISI`), so sector numbers in saves stay valid. New sectors must always be appended at the end of `SECTORS`, never inserted.
- Each has one twist in `tw`: `rift` (telegraphed rift cracks under the player, plus warp portals), `rush` (player +20% speed, enemies +25%), `laser` (security lasers that sweep the map and also hurt enemies), `dark` (the player only sees around them; enemies in the dark show as glowing eyes). Rewards use the normal 10-wave rules. No new save key.
- Strings: `SISK`/`SISI18`, same line-per-key rule as `I18K`/`I18T`.

## Raid levels

- Every raid gets harder each time it is beaten (RAID LEVELS module, just before the last module). Two things are raids: the Boss Raid sector and the RAID WARLORD of the "BOSS RAID INCOMING" event inside normal missions. World Bosses are not raids. Each raid has its own level.
- Save key `raidLv`: `{b:{m,s},w:{m,s}}`, `b` = Boss Raid, `w` = Warlord, `m` = newest level reached, `s` = an easier level the player picked (0 = newest). Beating the newest level adds one. Losing, leaving or beating an easier level never changes `m`. Existing players start at level 1.
- Level 1 adds no extra raid-level health, damage or enemies. The bosses still follow the chosen difficulty mode, so raid level 1 matches the old raid only on Normal. Raid-level scaling is applied once, on top of difficulty.
- Boss Raid: boss health +15% per level (compounding up to level 50, then a fixed amount per level), boss damage +10% of level 1 per level, one extra enemy per boss every 2 levels (up to 10). New behavior at levels 3, 5, 8, 12, 16 and 20 is listed in `RLT`. The Warlord follows a much gentler curve because he appears uninvited in normal missions; keep it that way.
- `rlHit()` stops the raid level from pushing a boss's damage above 25% of the player's max HP (15% for other enemies). Added attacks are shown on the ground at least 1.2 s before they land.
- Rewards (boss coins and XP, and the raid's coin bonus) grow 4% per level and stop at x2 from level 26. Chests do not grow.
- The picker is on the Deploy and Rewards raid cards, and on the Events tab for the Warlord. Strings: `RLKEYS`/`RLI18`, same line-per-key rule as `I18K`/`I18T`.
- The pause button and the EMO button stay 46 px on every screen, including a 360-wide phone and phone landscape (RAID PAUSE AND FIRST-WAVE DIFFICULTY module). Long boss names wrap; coins and other top-bar text shorten instead of shrinking those buttons. The same module stores the chosen difficulty before the first wave, so the first Boss Raid boss follows the mode like the later raid bosses. Team missions still have no difficulty.

## Nemesis difficulty

- Three tiers at the end of `DIFFS`, after Impossible III (NEMESIS module, after SISTER SECTORS): Nemesis I (`id:'nemesis'`, the id of the first Nemesis release), Nemesis II (`nemesis2`) and Nemesis III (`nemesis3`). Nemesis I opens only after at least one win on every one of the ten older difficulties, Tutorial and Easy included. Nemesis II opens with a win on Nemesis I, and Nemesis III with a win on Nemesis II. Once open, a tier stays in `S.dunl` and never locks again. Nemesis II and III are never part of Nemesis I's condition or its "N of 10 won" checklist.
- `nmWon()` decides what counts as won: the win counts (`S.dclr`), the best difficulty per sector (`S.dsec`), and, for Normal only, a cleared older sector with no `S.dsec` entry (won before difficulty modes existed). `S.tutDone` is not proof of a Tutorial win, because old saves got it from their level. Endless sectors and team missions never count as a win. A win on a tier also proves the tiers below it.
- Twist, set per tier in `NMT`: echoes repeat the player's own path (2.6 s behind, a second one 5.2 s behind from wave 6, or from boss 3 in the Boss Raid) and hurt on contact. They are harmless between waves and for 4 seconds after the power special. Bosses fire the Nemesis Pulse: everything outside one marked circle is hit after a 2.8 s warning. Nemesis II adds a third echo from wave 4 that repeats the path in jumps, and its safe circle shrinks during the warning. Nemesis III adds a fourth echo from wave 5 that walks the path backwards for 2.4 s at a time, harmless for its first 0.6 s, and its safe circle also moves. Every new echo is announced on screen.
- Every tier must stay beatable: `NMCAP` stops any single hit, raid levels included, from taking more than 45% of max HP.
- Team missions and the AFK sectors have no difficulty (`G.df` is null), so nothing in the module runs there.
- Save key: `nemSeen` (highest tier whose "New difficulty unlocked" hub notice was closed: 1, 2 or 3; the first release stored 1). Strings: `NMK`/`NMI18`, same line-per-key rule as `I18K`/`I18T`.

## Multiplayer Sector

- The MULTIPLAYER SECTOR module (just before the SISTER SECTORS module) lets 2 to 4 friends play one 10-wave mission as a team. Its Deploy card opens a room window: one player creates a room and gets a 6-character code, the others type it, the host starts. Required level is 1.
- It is free and needs no account or key. Devices connect directly (WebRTC). The handshake goes through the free public services in `MPNET` (PeerJS cloud server, two public MQTT brokers, Google and Cloudflare STUN), encrypted with a key made from the room code. Fallbacks: game traffic through a broker at a lower rate, then "long code" copy-and-paste invites that need no service. Do not add a paid or sign-up service.
- Child safety, must stay: private rooms by code only, no public list or matchmaking, no free-text chat (only the existing emotes). Parental Controls has an "Online multiplayer" switch behind the PIN (`PC.mp` in `battlego_parent_v1`); when off, no room can be created or joined.
- Emotes are the only way players talk in a room, so the emote bar must stay tappable: `.emobar{pointer-events:auto}` in the module's style. The HUD around it lets taps through to the arena, and before that rule the emote buttons only answered the number keys.
- The host runs enemies and waves. Guests show them as puppets made by their own `spawnEnemy`/`spawnBoss`. Each device pays its own XP, coins and drops through the normal `kill()` and `endMission()`. No message carries coins, items or purchases, and none may be added.
- Everything from a peer is untrusted: numbers go through `mpN`, names through `mpName` (written only with `textContent` or on the canvas), looks through `mpLookIn`, enemy types through `MPT`. Nothing received goes into the save. Guards limit how fast a host can send waves, bosses, kills and a win.
- The engine hooks do nothing unless `mpLive()` is true, so solo missions run the old code. A team mission has no pause (the pause button opens a "Team menu"), no difficulty mode, no random events and no slow motion. In the 10-wave mission a player at 0 HP is "down" and returns after 10 seconds while a teammate is alive, and if the host leaves, each guest finishes alone. Leaving never removes what was earned.
- Infinite mode: a host-only on/off button in the room lobby (`MP.inf`, off by default, sent to guests with the roster, latched as `G.mpInf` when the mission starts). Waves never end, with a boss every 5 waves. The run ends when a player dies or when players leave: 1 leaver in a team that started with 2, 2 leavers in a team that started with 3 or 4. "Dies" means down for 15 seconds (real time, not game time, so slow devices get the same chance) without a teammate standing next to them (a wave clear also brings them back); the normal 10-wave mission keeps its automatic 10-second return. A lost connection counts as leaving. There is no host migration, so a host who leaves or disconnects ends the run for everyone. The results window gives the reason (`G.mpWhy`).
- Infinite rewards follow the solo endless rules on each device, and the enemy level is never above Infinity Rift's at the same wave. Keep it that way: team Infinite must not pay more than the solo infinite sectors.
- PvP mode: a second host-only on/off button in the room lobby (`MP.pvp`, off by default, sent with the roster as `v`, latched as `G.mpPvp`). PvP and Infinite mode cannot both be on; switching one on switches the other off. With PvP on, the 2 to 4 players fight each other in the PvP Arena (a walled square with 5 pillars) instead of waves: every player for themselves, first to 5 knockouts wins, or the most knockouts after 3 minutes; a knocked-out player returns after 3 seconds. The team missions are unchanged.
- PvP fairness, must stay: every player gets the same standard kit (`MPVST` and the `MPV...` constants: 100 health, the same speed, blaster, burst and dash). Level, upgrades, weapons, robotic hands, companions, drones, transformations, repair kits, boosters and anything bought give nothing in PvP; element, skins and cosmetics are looks only. Do not let any save value change PvP strength.
- PvP trust: each device decides the damage its own player takes (`mpvTake`/`mpvHurt`), only from a fixed-damage hit by an attacker that is near enough and no faster than the standard blaster and burst can fire. The host counts knockouts from what the knocked-out player's device reports. A guest never shows more knockouts for itself than hits it landed.
- PvP rewards, keep them small: coins only, `25 x (1 + level / 20)` per finished match, doubled for the only winner of a full match, and only for the first 5 matches of a day (`MPVPAY`). No XP, no items, no sector clear, and a match the player leaves pays nothing. If the host leaves or the connection drops, the match ends for everyone with the standings so far.
- `MPV` is the multiplayer protocol version. Pages with different versions refuse each other with a "reload the game page" message. Raise it whenever the messages or the mission rules change.
- Save key: `mp` (`{n,w,pn,pw,pd,pc}`: team missions played and won, PvP matches played and won, and the day and count of paid PvP matches), in `XKEYS`, cleaned by the module's `merge()` wrapper. Infinite mode and PvP add no other save key. Strings: `MPK`/`MPI18`, same line-per-key rule as `I18K`/`I18T`.
- Checking it needs two browser windows (two Playwright contexts) and internet access.

## Coin bundles

- The Shop tab lists every bundle, paid with in-game coins. The older bundles stay as they were: Starter Pack 9,900, Cyber Samurai 40,000, Inferno Dragon 60,000, Frost Monarch 60,000, Void 75,000, Heavenly 75,000, Cosmic Infinity 150,000. Each of those is bought once and still uses the old purchase.
- The COIN BUNDLES module (before the LEVEL 4,000 module, which is now the last module before BOOT) adds eight coin packs: Million Pack 1,000,000, Five Million Pack 5,000,000, Ten Million Pack 10,000,000, Fifty Million Pack 50,000,000, Hundred Million Pack 100,000,000, 250 Million Pack 250,000,000, 500 Million Pack 500,000,000, Billion Pack 1,000,000,000. Each pack is bought once. The card lists every reward. Higher prices give more supplies per coin.
- Pack contents are Gold and Heavenly chests, Companion Cores, workshop materials, Repair Kits, XP Boosters, Coin Magnets and Event Tokens. Chests drop gear for the player's current level, so the packs stay useful at any level. Heavenly Chests, cores and rare materials stay modest so later play still matters. Ten Million, Hundred Million and Billion also grant a title.
- Buying a coin pack asks for confirmation, refuses clearly without enough coins, and ignores a second tap. The purchase is stored in `S.bundles`, so a reload and both save-code formats keep it. No new save key. No Premium Shop item, `PAYCFG` change, or parent PIN change.
- Strings: `CBK`/`CBI18`, same line-per-key rule as `I18K`/`I18T`.
- The COIN PACK BUNDLES module (before the LEVEL 4,000 module) turns two of those packs into full bundles and leaves the other six packs unchanged. The Ten Million Pack stays 10,000,000 coins and adds the Ember Warden skin, Ember Pike, Ember Coil, Ember Aura, Ember Attacks, Ember Elimination, Ember Lord transformation, Ember Salute emote, Ember Spider legs, Ember companion skin and the Ten Million title, plus its old supplies. The Hundred Million Pack stays 100,000,000 coins and adds the Aureate Sovereign skin, Hundredfold Lance, Aureole Ring, Aureate Wings, Aureate Halo, Aureate Aura, Aureate Elimination, Aureate Form, Aureate Bow emote, Aureate Spider legs, Aureate companion skin and the Hundred Million title, plus its old supplies. Each card lists every item. Both are still bought once.
- A player who already bought either pack keeps the supplies from that purchase and receives the new bundle items on the next load, with no second charge. Strings: `PBK`/`PBI18`, same line-per-key rule as `I18K`/`I18T`.

## Level 4,000 and sectors to 4,000

- Max level is 4,000 (LEVEL 4,000 module, the last module before BOOT). The original `MAXL` stays 2,000; this module wraps `merge()`, XP, the Levels tab, AFK claims, the difficulty window and the multiplayer level clamp so a save, a save code and a teammate can be above 2,000. Old saves keep loading. Leftover XP on a save below 2,000 stays as it was. A player already at 2,000 keeps everything and leftover XP there is spent at once so they can climb again.
- The XP curve below 2,000 is unchanged. Above 2,000 the same `need()` formula continues. Player HP and damage keep the existing +10% of base per level. Milestones from 2,100 to 4,000, the title APEX OF INFINITY and the Horizon skin are in this module. No new save key.
- New sectors are appended, never inserted: Aurora Gate 2,200, Iron Cathedral 2,400, Plasma Marsh 2,600, Frost Nebula 2,800, Null Expanse 3,000 (endless), Null Breach 3,000 (10-wave sister, rift twist), Obsidian Court 3,200, Storm Archive 3,400, Void Orchard 3,600, Star Cemetery 3,800, Apex Horizon 4,000. Existing sectors are unchanged.
- Strings: `LV4K`/`LV4I18`, same line-per-key rule as `I18K`/`I18T`. Sector names stay in English.
- Those 11 sectors have a bigger play area (BIGGER MAPS module): 3,600 by 3,600 instead of 1,800 by 1,800. `WORLD` is a `let` so the module can set it when a mission starts and put it back at 1,800 in the hub. Older sectors, team missions and PvP stay 1,800. Enemies still spawn just off the screen, including when the player is against a wall, so they do not appear on the far edge. After a wave finishes spawning, a leftover enemy far from the player hurries in so the wave can finish. Hidden rooms and secret treasures spread with the larger map. No new save key.

## Sectors every 50 levels

- Every multiple of 50 from 2,000 to 4,000 has at least one sector (SECTORS EVERY 50 module, the last module before BOOT). Level 2,000 had none, so Beyond Gate was added there. Existing sectors keep their names, levels, endless or sister pairs, and rewards.
- 31 new 10-wave sectors are appended at the end of `SECTORS`, never inserted: Beyond Gate 2,000, Amber Relay 2,050, Cobalt Foundry 2,100, Glass Tundra 2,150, Copper Spire 2,250, Tide Engine 2,300, Ember Archive 2,350, Quartz Hollow 2,450, Solar Kiln 2,500, Night Harbor 2,550, Ion Prairie 2,650, Ivory Causeway 2,700, Pulse Reef 2,750, Mirror Dunes 2,850, Static Chapel 2,900, Gravity Well 2,950, Echo Foundry 3,050, Crimson Observatory 3,100, Hollow Market 3,150, Sapphire Trench 3,250, Lantern Waste 3,300, Iron Bloom 3,350, Quiet Forge 3,450, Violet Relay 3,500, Ash Meridian 3,550, Prism Causeway 3,650, Thunder Fen 3,700, Pale Archive 3,750, Horizon Dock 3,850, Last Light 3,900, Final Meridian 3,950.
- Each has its own name, colors, decorations, enemies, boss, hidden room, exclusive weapon, companion skin and relic. Threat (`tr`) and relic cost sit between the existing sectors on either side. They use the bigger 3,600 map. The Deploy list has jump buttons by level so the longer list stays usable on a phone. The jump bar has a solid hub background so cards do not show through it. On a phone the buttons stay in one row and scroll sideways. After a jump, the target card sits fully below the bar. No new save key.
- Strings: `S50K`/`S50I18`, same line-per-key rule as `I18K`/`I18T`. Sector names stay in English.

## Premium Shop and payments

- `PAYCFG.provider` is `null`, which is demo mode: nobody is charged and nothing is delivered. Do not fake a payment or hand out premium items without a real, verified payment.
- The comment above `PAYCFG` describes the server a real payment provider needs. The game only delivers on a receipt signed by that server.
- Every real-money purchase goes through the parent PIN. That must stay.

## Checking changes

- Changes so far were checked with Playwright driving Chrome at 1366x860 and 390x820, watching for page errors.
- The first time the game opens (no `battlego_lang_v1` stored), a language screen covers the title. Close it (`[data-act=langClose]`) or pick a language before clicking anything else, or set `battlego_lang_v1` to `en` before loading.
- After pressing "Enter battle" on a new game there is a loading screen (`s-load`); tapping it after about half a second skips it.
