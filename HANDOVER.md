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
| `render3d.js` | Three.js layer: pigeon model, roof, sky, lighting, effects. Presentation only; it reads the same `G` state. |
| `main.js` | UI wiring: screens, input (multi-touch), customiser, sharing, lobby state. |

State object is `G` (see the top of `game.js`). Rendering never changes game state.

## 2. Build

```bash
python3 build.py        # writes ./index.html, prints the byte count
```

The build output must be committed for the change to go live. Current size at
handover: **135,316 bytes** on disk.

## 3. Deploy

GitHub Pages rebuilds automatically from `main`. Two routes:

**a. git push**, if you have a credential for the repo.

**b. The GitHub web editor** — what I used, because there is no token in this setup:

1. Open `https://github.com/MICHAEL92921992/flock/edit/main/index.html` in the cloud browser (`config-h` is signed in).
2. Fill the editor with an **empty value first**, re-read the page for a fresh ref, then fill it with the built `index.html`. Skipping the clear makes it *append*, which once doubled the file and broke the page.
3. Commit changes → Commit changes. A 135 KB fill takes about 20 s and the CDP session may report a reconnect; the content still lands. Confirm by checking the editor's height grew before you commit.
4. Pages takes **40–70 s**. Verify with a byte-length check against your build:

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
