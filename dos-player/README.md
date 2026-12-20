# مشغّل DOS للهاتف — DOS player for phones

A web page that runs **your own copy** of a DOS game, unchanged, inside DOSBox in the browser,
with touch controls laid out for Prince of Persia (DOS). It contains **no game files**: you add them
from your device. The game's pictures, levels, sound and physics are the original program's,
because it is the original program that runs.

## Run it

It is plain static files, with no build step. Serve the folder over HTTP (opening `index.html` as a file does not work, because the emulator runs in a Web Worker):

```bash
cd dos-player
python3 -m http.server 8080      # then open http://localhost:8080
```

To use it on a phone, put the folder on any static host with **HTTPS**, for example GitHub Pages, Netlify (drag and drop the folder) or Cloudflare Pages, and open the address on the phone.

## Add the game files

1. On a computer, put the whole folder of your DOS copy of the game into one ZIP file. For Prince of Persia it holds `PRINCE.EXE` plus its `.DAT` files.
2. Copy the ZIP to the phone (Files app, Google Drive, a cable…).
3. On the page, tap **«اختر ملف ZIP للعبة»** and choose it. You can also pick all the loose files at once.
4. `PRINCE.EXE` is chosen automatically. For another game, the page lists the `.EXE`/`.COM`/`.BAT` files for you to choose.

**Or keep the game next to the page:** put the ZIP at `game/game.zip`. The page then shows «تشغيل اللعبة الموجودة مع المشغّل» and starts it directly. The `game/` folder is in `.gitignore`, so the game files are never committed. Put it on a host only if you may share the files.

The files stay in the browser's storage (IndexedDB) on that device only, so you add them once. «حذف ملفات اللعبة» removes them.

## Controls (Prince of Persia, DOS)

Each touch button holds the real key down for as long as your finger stays on it.

| Touch | Key sent | In the game |
|---|---|---|
| D-pad ◀ ▶ | ← → | turn / run; in a fight, advance or retreat |
| D-pad ▲, or the ▲ button | ↑ | jump up, climb; in a fight, block |
| D-pad ◤ ◥ | ↑ with ← or → | jump forward (▲ while running = running jump) |
| D-pad ▼, or the ▼ button | ↓ | crouch, climb down; in a fight, put the sword away |
| D-pad ◣ ◢ | ↓ with ← or → | crouching hop |
| Shift | Shift | pick up; hold while falling to grab a ledge; with a direction, careful step; in a fight, strike / draw the sword |
| ⌨ sheet | Esc, Space, Enter, Ctrl+A, Ctrl+G, Ctrl+L, Ctrl+R, Ctrl+S, Y, N, 1, 2 | pause, time left, restart level, save, load (at the intro), back to intro, game sound |

Sources for the key list: the game's own controls as documented by the SDLPoP project (a port rebuilt from the DOS program), whose README lists which keys exist in the original game.

On a PC the keyboard goes straight to the game. **P** pauses the emulator and **M** mutes it.

Several fingers work at once, for example direction plus Shift. A finger can slide around the D-pad without lifting. Lifting, a cancelled touch, leaving the page or rotating the phone releases every key.

## Saving

- **In the game:** Prince of Persia saves with **Ctrl+G** from level 3 on, and you load the save with **Ctrl+L** on the intro screen. The game writes its own save file (`PRINCE.SAV`).
- **On the device:** the page copies every file the game created or changed into browser storage. It does this every 15 seconds, on pause, and when you leave the page. On the next start those files are put back, so the game's own save survives closing the page.
- There is **no** "save anywhere" button: the emulator's state is not saved, only the game's files.

## Speed

Prince of Persia keeps its own pace with the PC's hardware timer, and DOSBox emulates that timer in real time. A fast phone therefore does not make the game faster. The emulated CPU is fixed at 3000 cycles, the same as DOSBox's default for this kind of game, and does not use "max". If a slow phone stutters, Settings offers 6000 or 12000 (applied on restart).

## Picture

The game is drawn at its own resolution, scaled with sharp pixels, and kept at **4:3** like the monitors it was made for. The other option is square pixels. It is never stretched. The touch controls sit in the side columns, beside the picture.

## Tested / not tested

Tested in headless Chromium (Playwright) with a small DOS test program written for this project (`test-program/keytest.asm`), since no game files were available here:
- the emulator starts and runs the program from a ZIP sub-folder
- touch: D-pad diagonal plus Shift at the same time, finger sliding, lifting, touch cancel
- the exact scan codes received by DOS (↑ 48h, ← 4Bh, → 4Dh, the Shift and Ctrl flags, Ctrl+G)
- a file written by the program survives a page reload
- pause on leaving the page, resume, mute, the rotate message in portrait
- layout at 844×390, 667×375 and 1366×860, with no control over the picture

Also tested with the owner's DOS copy of Prince of Persia (1990), placed in `game/game.zip` locally and not committed:
- `PRINCE.EXE` starts in the emulator: intro and title at 320×200, and the first level opens after Shift
- holding → on the touch D-pad makes the prince run, no page errors

**Not tested:** a full play-through, a real iPhone/Safari or Android/Chrome device, and audible sound. Please try your copy on your phone.

## Licenses

`emu/` is the js-dos "emulators" package (DOSBox), GPL-2.0, unmodified. See `emu/SOURCE.txt`. The page itself (`index.html`, `app.js`, `style.css`) was written for this project.
