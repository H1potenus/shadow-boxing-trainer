<p align="center">
  <img src="build/icon.png" width="96" alt="Shadow Boxing Trainer icon">
</p>

<h1 align="center">Shadow Boxing Trainer</h1>

<p align="center">
  A desktop shadow-boxing coach for Windows: a 10-round program, a real boxing bell,<br>
  spoken combination calls and a 3D skeleton that shows every punch from two angles.
</p>

<p align="center">
  <a href="https://github.com/H1potenus/shadow-boxing-trainer/releases/latest"><img src="https://img.shields.io/github/v/release/H1potenus/shadow-boxing-trainer?label=download&style=for-the-badge" alt="Download"></a>
  <img src="https://img.shields.io/badge/platform-Windows-0078D6?style=for-the-badge" alt="Windows">
  <img src="https://img.shields.io/badge/license-MIT-green?style=for-the-badge" alt="MIT">
</p>

![Left hook, first person and side view](docs/screenshots/05-left-hook-peak.png)

## ⬇ Download

Go to [**Releases**](https://github.com/H1potenus/shadow-boxing-trainer/releases/latest) and pick one:

| File | What it is |
|---|---|
| `ShadowBoxingTrainer-1.0.0-Portable.exe` | No installation. Double-click and train. |
| `ShadowBoxingTrainer-1.0.0-Setup.exe` | Installer: lets you choose a folder and adds a desktop shortcut. |

> The .exe files aren't code-signed, so Windows SmartScreen may say *"Windows protected your PC"*.
> Click **More info → Run anyway**.

Works offline. No account, no internet, no data collection. Your settings are saved only on your PC,
in `%APPDATA%\Shadow Boxing Trainer\settings.json`.

## Features

- **10-round program** (3 min rounds, 1 min rest by default; all adjustable).
  - Rounds 1–7 are themed sets of 4 combinations: straight punches, hooks, uppercuts,
    body & head, slip & counter, roll & pull back, footwork. Each round comes with a technique tip.
  - Rounds 8–10 are **mixed rounds**: random combinations from a growing pool, with shorter and shorter pauses.
    Easy / Normal / Hard difficulty.
- **Two synchronized views** of one 3D skeleton: **first person** (your gloves coming from the bottom of the
  screen, a heavy bag in front of you) and a **side view** with elbow-angle labels and a top-down hip/shoulder indicator.
- **Real boxing sounds**, synthesized live: round bell, "clack clack" for the last 10 seconds, countdown beeps.
- **Voice commands** ("one, two, slip right") through the Windows speech voices.
- **Orthodox and southpaw** stance, dark and light theme, always-on-top window, full screen (F11).
- Lead hand is **red**, rear hand is **blue**, defense and footwork are **amber**, both in the chips and in the animation.

## Screenshots

| Home | Left uppercut |
|---|---|
| ![Home](docs/screenshots/00-home.png) | ![Uppercut](docs/screenshots/08-left-uppercut-peak.png) |

| Roll (head draws a U) | Pivot |
|---|---|
| ![Roll](docs/screenshots/13-roll-right-dip.png) | ![Pivot](docs/screenshots/17-pivot.png) |

| Settings | Round program |
|---|---|
| ![Settings](docs/screenshots/21-settings.png) | ![Program](docs/screenshots/22-program.png) |

| Light theme | Workout summary |
|---|---|
| ![Light theme](docs/screenshots/20-light-theme-hook.png) | ![Summary](docs/screenshots/24-summary.png) |

## Shortcuts

| Key | Action |
|---|---|
| **Space** | Start / pause |
| **F11** | Full screen |
| **Esc** | Close the drawer |
| **F12** | Developer tools (only with `npm run dev`) |

## Combination codes

| Code | Move | Code | Move |
|---|---|---|---|
| `1` | Jab | `SL` / `SR` | Slip left / right |
| `2` | Cross | `RL` / `RR` | Roll left / right |
| `3` | Lead hook | `PB` | Pull back |
| `4` | Rear hook | `IN` / `OUT` | Step in / step out |
| `5` | Lead uppercut | `PV` | Pivot |
| `6` | Rear uppercut | `1b`, `2b`, `3b`… | Same punch to the body |

## Running from source

Requires [Node.js](https://nodejs.org/) 20+.

```powershell
git clone https://github.com/H1potenus/shadow-boxing-trainer.git
cd shadow-boxing-trainer
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Opens the app in development mode (F12: developer tools) |
| `npm test` | Unit tests (timer, program, mixed picker, IK, biomechanics, coach) |
| `npm run dist` | Builds the **portable exe** and the **installer** into `dist/` |
| `npm run capture` | Saves screenshots of the key poses to `docs/screenshots/` |
| `npm run web` | Serves the UI in a browser at http://localhost:5178 (needs Python) |

## How it works

**Electron + plain HTML/CSS/JS (ES modules) + Canvas 2D**, packaged with **electron-builder**. No bundler and no
build step: `src/` runs as is. The pure-logic modules don't touch the DOM, so they're tested with Node's
built-in test runner (`node --test`) without extra dependencies.

- **One 3D skeleton, two cameras.** Poses are computed in 3D (x = right, y = up, z = toward the opponent).
  The first-person view uses a perspective camera, the side view an orthographic camera looking slightly from the
  front and above, so the two views always agree.
- **Arms and legs are solved with 2-bone IK.** Glove targets come from keyframes; the elbow bends toward the
  keyframe's *pole* direction (down for straight punches, sideways and at shoulder height for hooks, down and
  back for uppercuts).
- **Moves are pure data.** Each move in `src/data/boxing/moves.json` is a list of key poses
  (`guard → in-between → target → guard`). There's no move-specific code.
  `retrace` makes the hand return along the same path, `derive` + `add` builds body shots from head shots,
  `travel` shifts the stance for steps, and `mirrorCode` swaps direction-dependent moves for southpaw.
- **Biomechanics rules are tested** in `test/pose.test.js`: straight punches extend the elbow past 165°,
  hooks keep the elbow at 75–110° and at shoulder height, uppercuts dip to the same side first,
  the non-punching hand stays in guard on every frame, and the rear heel pivots on the cross.
- **Real-time timing.** Everything advances with the real `dt`, so pausing freezes the animation too.
  The timer keeps running (and the bell keeps ringing) when the window is minimized.

### Project layout

```
electron/main.cjs        main process: window, app:// protocol, settings file, power-save blocker, F11, --capture
electron/preload.cjs     narrow bridge to the renderer (load/save settings, always on top, keep screen awake)
src/index.html           screens: home, training, drawers, summary
src/css/app.css          dark / light theme
src/js/main.js           app shell, settings, keyboard, main loop, debug/screenshot API
src/js/core/             PURE LOGIC (no DOM, unit tested): timer, coach, program, ik, pose, animator, ...
src/js/render/           fpv.js (first person), side.js (side view), draw.js (capsules/shading)
src/js/ui/               training.js (training screen), settings-panel.js (form from a schema)
src/js/modules/          registry.js (Boxing is active; Kickboxing / Jump rope / Warm-up are "coming soon")
src/data/boxing/         moves.json (poses), combos.json (library), program.json (tutorial rounds)
test/                    unit tests
```

### Adding a module

1. Put `moves.json`, `combos.json` and `program.json` under `src/data/<module>/` (same format as Boxing).
2. Register it in `src/js/modules/registry.js` with `enabled: true` and a `dataPath`.

The timer, coach, program builder, skeleton and both views are shared.

## License

[MIT](LICENSE)
