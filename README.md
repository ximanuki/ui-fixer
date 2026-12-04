<div align="center">

<img src="docs/hero-ogp.png" alt="UI Fixer — Mark live UI, freeze motion, ship structured prompts to AI agents" width="100%" />

# UI Fixer

**Local visual feedback studio for screenshots, live HTML / localhost apps, and mid-flight UI motion.**<br />
Mark exact DOM elements, freeze CSS transitions at the broken frame, and export structured Markdown, JSON, annotated PNGs, and focused crops for Claude Code, Codex, Antigravity, Cursor, and OpenCode Go.

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-2A7B67?style=flat-square&labelColor=0D1110" alt="MIT License" /></a>
  <a href="https://bun.sh/"><img src="https://img.shields.io/badge/Runtime-Bun_%3E%3D_1.1-2A7B67?style=flat-square&labelColor=0D1110" alt="Runtime: Bun >= 1.1" /></a>
  <img src="https://img.shields.io/badge/Dependencies-0-2A7B67?style=flat-square&labelColor=0D1110" alt="Zero external dependencies" />
  <img src="https://img.shields.io/badge/Bind-127.0.0.1_only-2A7B67?style=flat-square&labelColor=0D1110" alt="Bind: 127.0.0.1 only" />
  <img src="https://img.shields.io/badge/Platform-macOS_%2F_Windows_%2F_Linux-2A7B67?style=flat-square&labelColor=0D1110" alt="Platform: macOS, Windows, Linux" />
  <a href="README.ja.md"><img src="https://img.shields.io/badge/UI-EN_%2F_JA-2A7B67?style=flat-square&labelColor=0D1110" alt="UI: EN / JA" /></a>
</p>

<p>
  <strong>English</strong> | <a href="README.ja.md">日本語</a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="#quick-start">Quick Start</a>
  &middot;
  <a href="#live-html-localhost-proxy-and-motion-review">Live &amp; Motion Review</a>
  &middot;
  <a href="#element-snapping">Element Schema</a>
  &middot;
  <a href="#security-and-privacy">Security</a>
</p>

</div>

---

## See it in action

<p align="center">
  <img src="docs/motion-demo.gif" alt="UI Fixer demo: 3 screenshot annotation tools, live HTML interaction, 0.25x slow-motion freeze with cubic-bezier extraction, and multi-screen export" width="100%" />
</p>

<p align="center">
  <em>3 screenshot annotation tools (<code>V</code> Smart, <code>P</code> Element/Pin, <code>R</code> Area — hold <code>Shift</code> for 1:1 square) &rarr; live HTML interaction &amp; pan &rarr; <code>0.25x</code> slow-motion + <code>F</code> freeze capturing <code>cubic-bezier(0.34, 1.56, 0.64, 1)</code> &rarr; multi-screen Markdown/JSON export.</em>
</p>

## How it works

<p align="center">
  <img src="docs/workflow-3steps.png" alt="3-step workflow: 01 Interact and Slow-Mo, 02 Freeze and Mark, 03 Export Prompt" width="100%" />
</p>

## Why structured visual feedback?

| Plain text prompt | UI Fixer export |
| --- | --- |
| *"Move the save button to line up with the title."* | Exact bounds `[1180, 24, 132, 40] px` (`81.94%, 2.67%`), `role=button / identifier=save-button`, intent `Layout / Spacing`, plus crop PNG. |
| *"The modal bounce feels too springy halfway through."* | Live DOM selector `[data-testid="deployment-modal"]`, `modalSpring 460ms cubic-bezier(0.34, 1.56, 0.64, 1) paused 25% · speed=0.25x · frozen`, intent `Motion / Timing`. |
| Agents guess selectors and re-run multiple blind edits. | Single-pass handoff: Markdown, structured `instructions.json`, annotated PNGs, and focused annotation crops ready to paste or read from disk. |

## Core capabilities

<p align="center">
  <img src="docs/features-bento.png" alt="UI Fixer capabilities: 3 Screenshot Tools, Live HTML and localhost Proxy, Motion Review and Easing Capture, EN/JA 0.0px and Mobile Ready" width="100%" />
</p>

- **3 screenshot annotation tools + semantic auto-select**: `V` Smart auto-selects semantic elements, `P` Element/Pin places element notes or pins, and `R` Area marks any region — hold `Shift` while dragging in `V` or `R` to lock an exact `1:1` square. Tag intent (`Layout / Spacing`, `Motion / Timing`, and more), edit or resize anytime with undo/redo, and export annotated PNGs alongside per-annotation crop images.
- **Interactive HTML and live `localhost` proxy**: Open local HTML prototypes right beside static screenshots, or proxy a running dev server (`--url http://localhost:3000`) at `/__ui-fixer__/`. Switch cleanly between **Interact (`I`)** and **Annotate (`A`)**, resize with Desktop / Tablet / Mobile presets, navigate via the Route field, and capture live DOM CSS selectors automatically.
- **Mid-flight UI motion review**: Slow CSS transitions and animations down (`1x` to `0.1x`) and freeze playback (`F`) at the exact problematic frame. Snapping an element automatically extracts active transition/animation name, duration, `cubic-bezier(...)` easing curve, and pause progress into the popover, annotation card, and Markdown/JSON export.
- **Portable single-file HTML & mobile/tablet support**: Generate a standalone offline HTML bundle (`--build-static report.html`) for iOS, iPadOS, and Android phones or tablets without exposing a local server on your network. Portrait and landscape orientations auto-refit the canvas, adapt toolbars/bottom docks/drawers, and support two-finger pinch-zoom plus Hand/Pan (`H`).
- **Zero-dependency bilingual studio**: Written directly for Bun with **zero external npm dependencies**, zero telemetry, and zero external network calls. Switch between English and Japanese (`--lang en` / `--lang ja`, saved in browser storage) with `0.0px` layout shift and automatic `Cmd` / `Ctrl` shortcut labels for macOS, Windows, and Linux.

## Quick start

UI Fixer requires [Bun](https://bun.sh/) (`>= 1.1.0`; it uses Bun APIs directly rather than Node.js and installs zero external npm dependencies).

Run directly from GitHub on any screenshot folder:

```sh
bunx github:ximanuki/ui-fixer ./screenshots
```

Or clone and launch the bundled 3-screen sample workspace (dashboard PNG, interactive dashboard HTML, and slow-motion prototype):

```sh
git clone https://github.com/ximanuki/ui-fixer.git
cd ui-fixer
bun run src/cli.ts ./examples/demo
```

Open an HTML prototype directly or proxy a running local dev server:

```sh
bun run src/cli.ts ./prototype.html
bun run src/cli.ts --url http://localhost:3000
```

Set initial interface language, disable auto-opening a browser, change export directory, or build a portable single-file HTML pack:

```sh
bun run src/cli.ts --dir ./screenshots --lang en
bun run src/cli.ts ./screenshots --lang ja --out ./report --no-open
bun run src/cli.ts --dir ./screenshots --build-static report.html
```

- Runs on **macOS, Windows, and Linux** with automatic modifier labels (`Cmd` on macOS, `Ctrl` on Windows and Linux) and full trackpad or mouse support.
- Binds strictly to `127.0.0.1` for security and opens your browser automatically in an interactive terminal.
- `--build-static` works offline from `file://` or any device without a running server; static exports stay in browser storage until downloaded.

## Live HTML, localhost proxy, and motion review

Open local HTML files directly or include them alongside PNG/JPEG screenshots inside `--dir`. Relative assets are served strictly from that HTML file's directory or the selected `--dir`.

When proxying an active server with `--url http://localhost:3000`, the studio launches at `/__ui-fixer__/`:

- Toggle **Interact (`I`)** to click tabs, open drawers, and trigger transitions inside the app, then switch to **Annotate (`A`)** to snap live DOM elements or mark regions.
- Switch between **Desktop**, **Tablet**, and **Mobile** viewport presets and jump routes directly via the **Route** field.
- Element annotations on live screens automatically include a captured CSS selector alongside exact viewport coordinates.

### Motion review workflow

1. Adjust **Speed** from `1x` down to `0.1x` on any live HTML or `localhost` screen.
2. Press **`F`** (or click **Freeze / Resume**) to pause active and newly started CSS transitions/animations mid-flight and switch immediately to **Annotate**.
3. Click the frozen element to automatically capture transition/animation metadata (curve, duration, pause percentage, and playback speed) under the **Motion / Timing** intent tag, then press **`F`** again to resume **Interact** mode.

Try the bundled self-contained motion prototype directly in [`examples/demo/02_motion_prototype.html`](examples/demo/02_motion_prototype.html).

For security, the proxy accepts only `localhost`, `127.0.0.1`, and `::1` upstream URLs, blocks redirects to any other origin, strips `X-UI-Fixer-Token` before forwarding upstream requests, and removes the CSRF token from `window.__UI_FIXER__` immediately after initialization so preview iframe scripts cannot read it.

## Example exported prompt

```md
# UI Fixer Instructions
Target: Product Dashboard & Motion Prototype
Created: 2026-12-04T10:00:00.000Z
Annotations: 2 across 2 screen(s)
Coordinates: top-left image pixels [x, y, w, h] and % [x, y, w, h]

## 01_dashboard.png (1440 x 900 px)

### #1 Element — button "Save changes"
- Bounds: [1180, 24, 132, 40] px / [81.94%, 2.67%, 9.17%, 4.44%]
- Element: role=button / label=Save changes / identifier=save-button
- Intent: Layout / Spacing
- Note:
  > Align the action with the right edge of the page title.

## 02_motion_prototype.html (live DOM · 1440 x 900 px)

### #2 Element — [data-testid="deployment-modal"]
- Bounds: [420, 210, 520, 320] px / [29.17%, 23.33%, 36.11%, 35.56%]
- Selector: [data-testid="deployment-modal"]
- Intent: Motion / Timing
- Motion: modalSpring 460ms cubic-bezier(0.34, 1.56, 0.64, 1) · 25% · speed=0.25x · frozen
- Note:
  > Tone down the spring overshoot to cubic-bezier(0.22, 1, 0.36, 1) and cap duration at 280ms.
```

## Element snapping

When a companion `.elements.json` file sits next to a screenshot, UI Fixer snaps to element bounding boxes and includes accessibility roles, labels, and identifiers in exported prompts. Use the bundled [Playwright helper](adapters/playwright-elements.mjs) to capture screenshots with element metadata:

```js
import { captureWithElements } from "./adapters/playwright-elements.mjs";

await captureWithElements(page, "dashboard.png", { fullPage: true });
```

See the [version 1 schema and authoring guide](adapters/ELEMENTS_SCHEMA.md) for the open JSON format and integration examples covering web, macOS, iOS, Flutter, and Figma.

## Smartphone and tablet support

UI Fixer adapts across **both portrait and landscape orientations** on iOS, iPadOS, and Android phones and tablets, refitting the canvas automatically on rotation and compacting controls on short landscape viewports:

- **Phones**: Compact top bar, pinned bottom tool dock, and slide-up Screens and Notes sheets.
- **Tablets**: Full-width stage with slide-over Screens and Notes drawers (switching to compact side-by-side panels in wider tablet landscape).
- **Touch & static export**: Supports two-finger pinch-zoom and pan, single-finger/pointer panning via Hand/Pan (`H`), and offline review via `--build-static`.

## Trackpad and keyboard

UI Fixer supports trackpad gestures, pinch-zoom, single-key tool switching (`V`, `P`, `R`, `H`), motion freeze/resume (`F`), and `Cmd/Ctrl+Enter` quick-save.

<details>
<summary>View all trackpad and keyboard shortcuts</summary>

| Action | Shortcut |
| --- | --- |
| Pan with a trackpad / mouse wheel | Two-finger swipe or scroll (`Shift+scroll` for horizontal) |
| Zoom | Pinch, `Cmd+scroll` (macOS), or `Ctrl+scroll` (Windows / Linux) |
| Smart selection | `V` |
| Element and pin tool | `P` |
| Area tool | `R` |
| Hand / Pan tool | `H` |
| Freeze / resume live motion | `F` |
| Lock an area to a 1:1 square | Hold `Shift` while dragging |
| Pan with a mouse or trackpad | Hold `Space` and drag; middle-button drag also works |
| Save the annotation popover | `Cmd+Enter` or `Ctrl+Enter` |
| Undo / redo | `Cmd+Z` / `Cmd+Shift+Z` or `Ctrl+Z` / `Ctrl+Y` |
| Paste a screenshot | `Cmd+V` or `Ctrl+V` |
| Fit / actual-size zoom | `0` / `1` |

</details>

## Security and privacy

Built strictly for local review: binds only to `127.0.0.1`, validates per-run CSRF tokens, restricts live proxying to loopback targets (`localhost`, `127.0.0.1`, `::1`), blocks path traversal and escaping symlinks, and makes zero external network or telemetry calls.

<details>
<summary>Security and privacy architecture details</summary>

- The local server binds exclusively to `127.0.0.1`.
- Each run generates a random CSRF token verified via the `X-UI-Fixer-Token` header.
- Live-server proxy targets are restricted to `localhost`, `127.0.0.1`, and `::1`; redirects outside the selected loopback origin are blocked.
- The CSRF token is removed from `window.__UI_FIXER__` before the preview iframe loads, and `X-UI-Fixer-Token` is stripped from proxied requests.
- Incoming requests are validated against allowed `Host` and `Origin` values.
- File reads and writes enforce path containment checks that reject traversal and escaping symlinks, including dangling symlinks on write paths.
- Uploaded images are capped at 20 MB.
- Zero external npm dependencies, zero telemetry, and zero outbound network calls; the optional development-server proxy connects only to an explicitly selected loopback host.

</details>

## License

MIT. See [LICENSE](LICENSE).
