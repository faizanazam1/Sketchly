# Sketchly

**Grab a link, start drawing, and pull your friends in.**

Sketchly is a whiteboard that lives in your browser and is made for drawing with other people. Everyone on a Board sees the same canvas, the same shapes and each other's cursors, updating as you go. If your Wi-Fi gives up halfway through a sketch, keep going: Sketchly holds on to your work and catches everyone up once you're back.

**Open Sketchly:** https://sketchly-live.pages.dev

## Getting started

Here's the whole flow, start to finish:

1. Press **Create Board** on the home page. A blank canvas opens.
2. A box shows your **Owner link**. Bookmark it before you close the box, because it's your only key to the Board's settings.
3. Type the name you want others to see beside your cursor.
4. Invite people with **Copy Edit link** (they can draw) or **Copy View link** (they can only watch).
5. Choose a tool from the bar at the bottom of the screen and start sketching.

### One Board, three links

| | Edit link | View link | Owner link |
|---|:---:|:---:|:---:|
| See the Board live | ✓ | ✓ | ✓ |
| Draw and change things | ✓ | | ✓ |
| Lock, replace links, set expiry, delete | | | ✓ |

The secret part of each link sits after the `#`. Browsers never send that part to the server, so it never appears in a server log. Treat the links like keys, though: anyone you hand one to can use it.

## Drawing

### Your toolbox

Each tool has a single-key shortcut, so you can switch without reaching for the mouse.

- **Select** `V`: click a shape, or drag a box around several. Pull the handles to resize.
- **Rectangle** `R` and **Ellipse** `O`.
- **More shapes**: diamond `D`, triangle `G`, hexagon `H`, star `K`, cloud `C` and heart `E` live in a small menu on the toolbar.
- **Freehand** `P`: sketch with a mouse, finger or stylus.
- **Text** `T` and **Sticky note** `S`.
- **Arrow** `A`: attach either end to a shape and it stays attached when the shape moves. **Line** `L` gives you a plain line.

Select something and a style panel appears: stroke and fill colour, line thickness, font size, sticky colour, and buttons to move it to the front or the back.

### Handy keys and gestures

| To... | Do this |
|---|---|
| Undo | `Ctrl+Z` |
| Redo | `Ctrl+Y` or `Ctrl+Shift+Z` |
| Delete | `Delete`, or the bin on the toolbar |
| Zoom | `Ctrl` + scroll, or pinch on a trackpad or touchscreen |
| Move around | Scroll, hold `Space` and drag, drag with the middle button, or use two fingers |

Undo is personal. `Ctrl+Z` only reverses things *you* did, so it's safe to press even while someone else is busy drawing.

## Drawing with others

Once people join through your link, the Board starts to feel like a shared room:

- **You can see each other.** Every cursor carries its owner's name, and you can tell what others have selected.
- **You see work in progress.** A friend's stroke appears while they're still drawing it, and a shape they're dragging moves on your screen too.
- **You know who's there.** The header lists everyone currently on the Board. You can rename yourself from there.
- **You can tidy up without stepping on toes.** **Clear board** removes only the shapes you drew in this browser. The Owner also gets the option to wipe the whole Board. Changed your mind? `Ctrl+Z` puts it all back.

## When the connection drops

Sketchly saves a copy of every Board you open in your browser. If you go offline, a banner tells you so, and you can carry on drawing. You can even reload the page while offline and the Board is still there.

When you reconnect, your changes and everyone else's are combined, and every screen ends up showing the same Board.

Occasionally your offline edits can't be accepted, for example because the Owner locked the Board, swapped out your link, or the Board ran out of space. In that case Sketchly explains what happened and offers **Download my version** as a PNG or SVG before it lets those edits go, so you always get a chance to keep your work.

## Saving a picture

The export menu turns the whole Board, or only what you've selected, into a **PNG** (at normal or double size) or an **SVG**. You can choose light or dark colours for the file and decide whether it has a background.

## Being the Owner

Open the Board with your Owner link and the Owner menu appears. It lets you:

- **lock** the Board so it becomes read-only, then **unlock** it whenever you like;
- **replace** the Edit or View link if it's been shared too widely (the old one simply stops working);
- give a link an **expiry date** of 1, 7 or 30 days, or let it last forever;
- **delete** the Board permanently.

Since there are no accounts, nobody can reset a lost Owner link, not even me. Keep that bookmark somewhere safe.

The button in the corner cycles between light mode, dark mode and following your system's setting.

## The Conflict lab

If you want to see the syncing under stress, open the **Conflict lab** from the home page (or go to `/lab`). It shows several simulated people next to each other. Each one has its own copy of a Board and its own toolbar, and they're all connected through a fake network that you get to sabotage. You can slow messages down, drop them, send them twice, scramble their order or cut someone off.

Draw in one panel and watch the change reach the others. Then let them make random edits, press **Settle**, and check that all the copies match. The lab runs entirely in your browser, so it's also a nice way to pass the time while the real server wakes up.

## Good to know

Sketchly works on desktop, tablet and phone, with a mouse, a finger or a pen. Boards are saved, so you can close the tab, come back next week and find everything where you left it. A few limits apply:

- **Small groups.** Up to **10 people** can edit a Board at the same time.
- **A size cap.** A Board can grow to **40 MB**. Once it's full it becomes read-only for everyone.
- **Sleepy server.** After about 15 quiet minutes the free server goes to sleep, and the next visitor waits roughly half a minute while it wakes. Boards you've opened before load from your browser in the meantime.
- **No recovery.** Lost links stay lost. A link that leaks keeps working until the Owner replaces it.

## Hosting your own copy

The live site is the quickest way to try Sketchly. If you'd rather run it on your own machine, or want to dig into the code, read on.

**The quick way, with Docker** (you'll need Docker with Compose):

```sh
docker compose up --build
```

Once it's up, visit http://localhost:5173. The database, server and website all start together.

**The manual way.** You'll need Postgres 16, Node 22 and [uv](https://docs.astral.sh/uv/), which also takes care of installing Python. The server expects a database at `postgresql://postgres:postgres@localhost:5432/sketchly` unless you point `DATABASE_URL` somewhere else.

Start the server in one terminal:

```sh
cd backend
uv sync
uv run alembic upgrade head
uv run sketchly
```

And the website in another:

```sh
cd frontend
npm ci
npm run dev
```

Then visit http://localhost:5173.

**Running the tests:**

| Where | Command | What it checks |
|---|---|---|
| `backend/` | `uv run pytest` | The server (needs Postgres) |
| `frontend/` | `npm test` | The Board model, the simulated network and the generated sync tests |
| `frontend/` | `npm run test:server` | Real clients talking to a real server and a throwaway database |
| `frontend/` | `npm run e2e` | Full browser tests with Playwright (run `npx playwright install chromium` the first time) |

## Made with

React, TypeScript, Vite, Yjs and a home-made Canvas 2D renderer in the browser, and Python, FastAPI, pycrdt and Postgres on the server.
