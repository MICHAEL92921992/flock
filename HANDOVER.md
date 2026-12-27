# FLOCK — handover

A two-player browser game for Michael and Feby: two pigeons on a roof, one of them
is a person. One player opens a room and shares a code, the other joins from their
own phone. No install, no accounts, no paid services.

- **Live:** https://michael92921992.github.io/flock/
- **Repo:** https://github.com/MICHAEL92921992/flock — branch **main**, public
- **Served by:** GitHub Pages from `main`, root `/index.html`
- **Owner's GitHub account:** MICHAEL92921992 (signed in in the cloud browser, config-h)

Read this note, then the source files at the repo root are the whole game. You do not need anything that was
in the previous agent's sandbox.

---

## 1. Files

| File | What it is |
|---|---|
| `index.html` | **Built page.** The only file Pages serves. Never hand-edit it — regenerate it. |
| `build.py` | Inlines the sources into `index.html`. Python 3 stdlib only, no dependencies. |
| `shell.html` | Markup: menu, customiser, join, lobby, end screen, HUD. References `style.css` and the js files beside it, so the repo root can also be opened directly for a quick look. |
| `style.css` | All styling. Phone-first, safe-area aware. |
| `net.js` | Room transport over MQTT-over-WSS (see §4). |
| `world.js` | Roof layout, collision helpers, and the `Sound` object. **Every sound is synthesised** with oscillators and noise buffers; there are no audio files. |
| `game.js` | Rules: rounds, weapons, suspicion meter, bullets, flock AI, and `handleMsg` — the network message handler. |
| `render.js` | The 2D canvas renderer (fallback if WebGL fails). |
| `render3d.js` | Three.js layer: pigeon model, roof, sky, lighting, effects, the tell beacon. Presentation only; it reads the same `G` state. |
| `replay.js` | The end-of-round replay: the round as the other player watched it. Reads `G.rec`, draws on its own canvas. |
| `main.js` | UI wiring: screens, input (multi-touch), customiser, sharing, lobby state, flight button, replay button. |

State object is `G` (see the top of `game.js`). Rendering never changes game state.

## 2. Build

```bash
python3 build.py        # writes ./index.html, prints the byte count
```

The build output must be committed for the change to go live. Current size at
handover: **166,730 bytes** on disk (28 Dec 2026, the suspicion/flight/replay
update).

## 2b. The four systems added on 28 Dec 2026

**Suspicion (`game.js` → `updateMe`).** One number per bird, 0–100, driven by what
a person does that a pigeon does not: gun up (+30/s), walking a straight line at
speed (+16/s), standing still (+22/s), firing (+45/s for the 2 s tell), flying
(+30/s). Pecking is −30/s, ordinary slow wandering −9/s. It is the same number on
both screens: at **70** the other player gets a real signal (a pulsing `!` badge
over the bird in 3D, a ring in 2D, a blip on the minimap), at **100** the roof
calls it and the opponent gets your exact position (`ev: 'spotted'`, a red pin for
2.6 s). While flying, suspicion pins at 100 and the beacon stays on.

**The tell (`WEAPONS[].tell = 2.0`).** Every shot lights the shooter for two
seconds: `tellT` drives the sunglasses, a hot halo in both renderers, and the
opponent's minimap blip (`G.gunTell`, 2 s). The HUD meter switches to "lit up"
and says why.

**Flight (`toggleFlight` / `endFlight`, `world.js` constants).** `FLY_CHARGES = 3`
per **match** (reset in `connectRoom`, the practice start, and the new match in
`nextBtn`), `FLY_TIME = 10` s per charge, `FLY_SPEED = 232`, and `moveAir` flies
over props while staying on the roof. The gun works in the air and every shot
still reveals. Charges are spent on take-off, even if you land early. Landing
inside a prop relocates the bird with `openSpot`.

**Replay (`replay.js` + `recordTick`).** `recordTick` keeps 20 samples/s of both
birds, the flock at 3/s and the events (`shot`, `spook`, `fly`). The end screen's
**how they saw it** plays the ~20 s around your highest-suspicion moment from the
opponent's camera, slowing down at the moment itself, with the same tell drawn on
your bird. It needs `G.rec`, so it only exists for the round just played.

## 3. Deploy

GitHub Pages rebuilds automatically from `main`. Two routes:

**a. git push**, if you have a credential for the repo.

**b. Upload the file** — the reliable route for a 166 KB file, and the one that
worked on 28 Dec: open `https://github.com/MICHAEL92921992/flock/upload/main`,
`upload-file` into the *Choose your files* input with the built `index.html`
(keep its name), add any other changed files the same way (the widget accumulates
them), then **Commit changes**. No paste, no doubling, exact bytes.

**c. The GitHub web editor** — works, but a 166 KB paste is slow and can time out
mid-fill. If you use it:

1. Open `https://github.com/MICHAEL92921992/flock/edit/main/index.html` in the cloud browser (`config-h` is signed in).
2. Fill the editor with an **empty value first**, re-read the page for a fresh ref, then fill it with the built `index.html`. Skipping the clear makes it *append*, which once doubled the file and broke the page.
3. Commit changes → Commit changes. A 135 KB fill takes about 20 s and the CDP session may report a reconnect; the content still lands. Confirm by checking the editor's height grew before you commit.
4. Pages takes **40–70 s**. Verify with a byte-length check against your build
   (166,730 bytes for the 28 Dec build):

```bash
curl -s "https://michael92921992.github.io/flock/?v=$RANDOM" | wc -c   # expect 135316
```

A doubled file (about 270 KB) or a stale size means the deploy did not land.

## 4. Relay configuration (rooms)

`src/net.js` connects to **both** public brokers at once:

```
wss://broker.emqx.io:8084/mqtt
wss://broker.hivemq.com:8884/mqtt
```

Topic: `flockv1/<CODE>` where `<CODE>` is the 6-character room code with dashes
stripped. Every message is published on **both** relays and carries:

- `from` — a random per-session id, used to ignore your own messages
- `n` — a sequence number, used to drop the duplicate that arrives on the second relay

Do **not** re-add `wss://test.mosquitto.org:8081/mqtt`. It accepts the socket and
then never answers (`connack timeout`), which silently killed roughly half of all
rooms: the code was hashed onto one of two relays and half of them landed there.

There is no server of ours and no room state anywhere. A "room" is just a topic
two clients are subscribed to, so **the host's page must stay open**. If both
relays are down the lobby shows "network trouble — retrying…" and retries by itself.

## 5. Message protocol (`src/game.js` → `handleMsg`)

| `k` | Sent by | Meaning |
|---|---|---|
| `host` | host | "I am here" — re-sent every 1.1 s while in the lobby |
| `join` | guest | "I want in" — re-sent every 1.1 s while in the lobby |
| `start` | host | round seed + both spawns |
| `st` | both | per-frame state: position, direction, gun, suspicion, weapon, crumbs, look, peck, moving |
| `ev` | both | one-off events: `shot`, `hit`, `spook`, `crumb`, … |
| `rematch` | both | next round / play again |

The host starts the round 900 ms after receiving `join`.

## 6. What is stored on the phone

`localStorage` keys: `flock_look` (`{p,h,n,w,s}` — body, head, neck, wear, camera
sensitivity 1–10), `flock_name`, `flock_muted`.

## 7. Sharing

- Menu: **Invite a friend** → `navigator.share` where available, clipboard + toast otherwise.
- Lobby: **share the code** → shares `…/flock/?join=CODE`, which opens the join screen with the code filled in.
- End screen: **share this round** → the score plus the room link.
- `?join=CODE` is read at boot in `main.js` (bottom of file).

## 8. Known limits (be honest with him about these)

- **Frame rate on his phone is unmeasured.** The test browser renders WebGL in software, so all timing numbers are meaningless. He has never reported lag, but nobody has measured it.
- **Ray tracing and motion blur are not in it.** No phone browser has hardware ray tracing; motion blur needs a post-processing pass that is the first thing to cost frames. The game fakes contact shadows and uses a real shadow map.
- **Audio:** the context is woken on any touch, on return to the page, and before every sound. A **mute saved in `localStorage` survives a reload** and looks exactly like broken sound — the speaker button shows ✕ when muted. A first-touch unlock (silent buffer inside the gesture), a mute reset and a visible "دوس للصوت" state pill were written and tested but deliberately **not shipped**, because he had sound working and it would have changed a working path. Rebuild them if sound goes quiet again.
- **Tap to shoot** in first person needs the gun already up; the GUN button is the trigger (fires on press, keeps firing while held, lowers 3 s after the last shot).
- **Rooms are public**: anyone who guesses a 6-character code can join the topic. Fine for this use; not fine for anything private.
- **The host leaving ends the room.** The guest is told ("the room went quiet") and offered a new one, but the room cannot outlive the host's tab.
- **Pigeons are identical apart from the wardrobe**, which every bird (AI included) wears at random, so clothes are never a tell. Only a faint ring marks your own bird. Keep that invariant.

## 9. Testing recipe

Two browser contexts against the live URL:

1. Host: open the game → **Play with a code** → read `#bigCode`.
2. Guest: open `…/flock/?join=<CODE>` → **Join**.
3. Both should reach the play screen within ~2 s and see each other move.
4. Dead room: join any code nobody hosts; expect "no answer yet" at 10 s and "this room looks closed" + **start a new room** at 22 s.

For rendering checks, screenshot at 390×844 and look at the image; do not trust
DOM state alone.

Headless Chrome throttles `requestAnimationFrame` hard, so a headless test that
waits in real time sees a game that barely ticks. Drive the fixed-step loop
instead: `for (let i=0;i<n;i++) step(1/60); render();` — the same `step()` the page
runs — and render every few steps so the smoothed 3D camera keeps up.

State to assert on, in one `execute-js`: `G.me.sus`, `G.me.tellT`, `G.me.flying`,
`G.me.flyT`, `G.flightCharges`, `G.them.flying` (the other side's flag, arriving in
`st` as `f`), `G.spot`, `G.gunTell`, `G.rec.mine.length`, `RP.give`.
