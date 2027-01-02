<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/PufferBlow/spines/main/assets/logo/pufferblow-mono/svg/pufferblow-mono-white.svg">
  <img src="https://raw.githubusercontent.com/PufferBlow/spines/main/assets/logo/pufferblow-mono/svg/pufferblow-mono-black.svg" width="96" alt="Pufferblow logo">
</picture>

# Pufferblow client

The desktop and web app for [Pufferblow](https://github.com/PufferBlow/pufferblow), a community server you run yourself.

</div>

![A channel in the client: voice channels and text channels on the left, a conversation in the middle, members grouped by role on the right.](docs/screenshots/chat.webp)

Pufferblow is in beta and there is no installer to download yet, so for now you [run the client from source](#run-it).

## What it looks like

These are screenshots of the real app on a test server. Only the people are made up.

**People choose their own look:** a fish, colours, a frame, a banner and a font for their name.

<p>
  <img src="docs/screenshots/card-inez.webp" width="32%" alt="Inez's profile card, in pink and violet.">
  <img src="docs/screenshots/card-maya.webp" width="32%" alt="Maya's profile card, in brass, with the Server Owner role.">
  <img src="docs/screenshots/card-theo.webp" width="32%" alt="Theo's profile card, in blue, with the Harbour watch role.">
</p>

**So does the server.** Its owner sets the colours, banner and icon, and makes roles with their own badges.

<p>
  <img src="docs/screenshots/appearance.webp" width="49%" alt="The Appearance screen: colours, banner patterns and a live preview.">
  <img src="docs/screenshots/roles.webp" width="49%" alt="The Roles screen: a list of roles, each with a badge.">
</p>

**Calls and direct messages between two people are end-to-end encrypted, and the web app fits a phone.** That covers files too, and people on two different servers. Channels and voice channels are not end-to-end encrypted.

<p>
  <img src="docs/screenshots/call.webp" width="49%" alt="A call between two people, marked end-to-end encrypted, above their messages.">
  <img src="docs/screenshots/phone.webp" width="28%" alt="A channel at phone size.">
</p>

**Voice stays with you in a game.** In a voice channel, the desktop app shows who is there and who is talking on top of your game. Shortcuts mute you, deafen you or open the overlay's buttons. Change them, or turn the overlay off, in **Settings → Desktop app**. Games in exclusive full screen cover the overlay, so use borderless or windowed mode; the shortcuts work either way.

### Not there yet

- Video, screen sharing and push-to-talk
- Choosing a microphone or speaker in the app (it uses the system default)
- Group direct messages
- Android and iOS apps

The [server roadmap](https://github.com/PufferBlow/pufferblow/blob/main/docs/roadmap.md) covers what the server can and can't do.

## Run it

You need [Node.js](https://nodejs.org/) 24.15 or later (22.22.2 or later in the 22 series also works) and a Pufferblow server to sign in to. To set one up, follow the [install guide](https://github.com/PufferBlow/pufferblow/blob/main/docs/user/install.md).

The client uses [spines](https://github.com/PufferBlow/spines), Pufferblow's design system, from the folder next to it. Clone both side by side:

```bash
git clone https://github.com/PufferBlow/spines.git
git clone https://github.com/PufferBlow/client.git

cd spines && npm ci
cd ../client && npm ci
```

Then start one of them:

```bash
npm run dev            # in the browser, at http://localhost:5173
npm run dev:desktop    # as a desktop app
```

Sign in with your handle, which is your name and your server's address: `ada@chat.example.com`, or `ada@localhost:7575` for a server on your own computer.

If the browser can't reach the server, add the client's address to `cors_origins` in the server's `config.toml`.

### Logs

The desktop app keeps a log of what it did and what went wrong: starting, signing in, failed requests, the live connection, calls and crashes. Open it from **Settings → Desktop app → Logs** or the tray icon's menu. On Windows it is in `%APPDATA%\pufferblow-client\logs`. **Detailed logs**, on the same screen, also records every request and live update.

`npm run dev:desktop` always logs in detail and prints the same lines in the terminal. In a browser, the log is in the developer tools' console; run `localStorage.pb_log_level = "debug"` there and reload to see everything.

Messages, passwords, recovery codes and sign-in tokens are left out. When you add a log line, use `createLogger` (`src/lib/logger.ts`) or `createMainLogger` (`electron/log.ts`), which both mask private data, and still don't pass them what someone wrote.

## Build it

**Web.** `npm run build` writes a static site to `dist/`. Serve it from any web host that:

- sends unknown paths to `index.html`, because the app does its own routing
- uses HTTPS, because browsers only allow the microphone on secure pages
- is listed in the server's `cors_origins`

**Desktop.** `npm run dist` writes an installer for the system you run it on to `release/`:

| System | Files |
|---|---|
| Windows | `.exe` installer (x64) |
| macOS | `.dmg` and `.zip` (Intel and Apple silicon) |
| Linux | `.AppImage` and `.deb` (x64) |

Pushing a tag such as `v1.2.0` runs the [release workflow](.github/workflows/release.yml), which builds all three and publishes them as a GitHub release. Installed apps update themselves from there. Builds are unsigned unless the signing secrets listed in that file are set, and macOS can't update an unsigned app.

## Work on it

| Command | What it does |
|---|---|
| `npm test` | Runs the unit and component tests |
| `npm run typecheck` | Checks types |
| `npm run lint` | Runs ESLint, with no warnings allowed |
| `npm run e2e:voice` | Tries real calls in a real browser. It needs [some setup](e2e/voice/README.md). |

The app is React, TypeScript and Tailwind CSS, built with Vite. Electron wraps it for the desktop.

```
src/
  pages/        one file or folder per screen
  components/   the pieces screens are made of
  features/     state, requests and hooks, by area (messages, calls, voice, ...)
  services/     talking to the server, accounts and sign-in
  lib/          small helpers
  overlay/      the voice overlay shown over a game, a page of its own
electron/       the desktop window, voice overlay, tray, updates, links and stored sessions
e2e/            checks that run against a real server
```

Colours, text styles, artwork and shared components live in spines. Change them there, not here.

Before starting on something big, please [open an issue](https://github.com/PufferBlow/client/issues) so we can talk it through. Pull requests go to `main`.

## The rest of Pufferblow

| Repository | What it is |
|---|---|
| [pufferblow](https://github.com/PufferBlow/pufferblow) | The server |
| [media-sfu](https://github.com/PufferBlow/media-sfu) | Carries voice between people in a channel |
| [pypufferblow](https://github.com/PufferBlow/pypufferblow) | Python SDK for writing bots |
| [spines](https://github.com/PufferBlow/spines) | The design system |
| [website](https://github.com/PufferBlow/website) | [pufferblow.space](https://pufferblow.space) |

## License

[GNU General Public License v3.0](https://www.gnu.org/licenses/gpl-3.0.html)
