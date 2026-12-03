# UI Fixer

![UI Fixer Studio](docs/studio-preview.png)

[日本語版 README](README.ja.md)

UI Fixer is a local visual feedback studio for screenshot-based fixes in AI coding
workflows. Mark up a screen, describe each change, then export structured instructions,
coordinates, annotated images, and focused crops for Claude Code, Codex, Antigravity,
Cursor, OpenCode Go, or another coding agent.

## Quick start

UI Fixer requires [Bun](https://bun.sh/) (`>= 1.1.0`; it uses Bun APIs directly rather than Node.js and installs zero external npm dependencies). Run it directly from GitHub:

```sh
bunx github:ximanuki/ui-fixer ./screenshots
```

Or clone the repository and try the bundled sample dashboard right away:

```sh
git clone https://github.com/ximanuki/ui-fixer.git
cd ui-fixer
bun run src/cli.ts ./examples/demo
```

Specify `--lang en` or `--lang ja` to set the initial interface language:

```sh
bun run src/cli.ts --dir ./screenshots --lang en
bun run src/cli.ts ./screenshots --lang ja
```

UI Fixer runs on **macOS, Windows, and Linux** with automatic modifier labels (`Cmd` on
macOS, `Ctrl` on Windows and Linux), and works with both trackpads and standard mice. It
serves strictly on `127.0.0.1` for security and opens a browser when run in an interactive
terminal. Add `--no-open` to disable auto-opening, or `--out ./report` to choose where
session data and exports are saved.

To review on a separate phone or tablet (without exposing the local server on your network),
build a portable, self-contained HTML file:

```sh
bun run src/cli.ts --dir ./screenshots --build-static report.html
```

The HTML file works locally without a server. Static exports stay in browser storage
until downloaded.

## Smartphone and tablet support

The studio adapts to **both portrait and landscape orientations** on phones and tablets
across iOS, iPadOS, and Android, automatically refitting the canvas on rotation and
compacting controls on short landscape viewports. Phones use a compact top bar, a pinned
bottom tool dock, and slide-up Screens and Notes sheets. Tablets use a full-width stage
with slide-over Screens and Notes drawers (and compact side-by-side panels in wider tablet
landscape). Touch gestures support two-finger pinch-zoom and pan; select the Hand/Pan tool
or press `H` to pan with one finger or pointer. The layouts are especially useful for
reviewing a `--build-static` single-file HTML export directly on a mobile device.

## Features

- Add screenshot annotations by snapping to semantic elements, placing pins, or drawing
  rectangles and exact 1:1 squares.
- Add intent tags and natural-language instructions to each annotation.
- Pan, zoom, move, resize, undo, redo, and filter annotations by screen.
- Export Markdown and JSON instructions alongside an annotated PNG and per-annotation
  crop images.
- Use the interface in English or Japanese. The language choice is saved in browser
  storage; `--lang` sets the initial language for that launch.
- Run locally with zero external npm dependencies and no telemetry or network calls.

## Trackpad and keyboard

| Action | Shortcut |
| --- | --- |
| Pan with a trackpad / mouse wheel | Two-finger swipe or scroll (`Shift+scroll` for horizontal) |
| Zoom | Pinch, `Cmd+scroll` (macOS), or `Ctrl+scroll` (Windows / Linux) |
| Smart selection | `V` |
| Element and pin tool | `P` |
| Rectangle tool | `R` |
| Square 1:1 tool | `S` |
| Hand / Pan tool | `H` |
| Lock a rectangle to a square | Hold `Shift` while dragging |
| Pan with a mouse or trackpad | Hold `Space` and drag; middle-button drag also works |
| Save the annotation popover | `Cmd+Enter` or `Ctrl+Enter` |
| Undo / redo | `Cmd+Z` / `Cmd+Shift+Z` or `Ctrl+Z` / `Ctrl+Y` |
| Paste a screenshot | `Cmd+V` or `Ctrl+V` |
| Fit / actual-size zoom | `0` / `1` |

## Element snapping

When a matching `.elements.json` file sits beside a screenshot, UI Fixer can snap to its
element rectangles and include semantic details in the fix prompt. The
[Playwright helper](adapters/playwright-elements.mjs) can capture a page and generate the
companion file:

```js
import { captureWithElements } from "./adapters/playwright-elements.mjs";

await captureWithElements(page, "dashboard.png", { fullPage: true });
```

See the [version 1 schema and authoring guide](adapters/ELEMENTS_SCHEMA.md) for the open
format and examples for web, macOS, iOS, Flutter, and Figma.

## Example fix prompt

```md
# UI Fixer Instructions
Target: Product Dashboard
Created: 2026-12-04T10:00:00.000Z
Annotations: 1 across 1 screen(s)
Coordinates: top-left image pixels [x, y, w, h] and % [x, y, w, h]

## dashboard.png (1440 × 900 px)

### #1 Element — button "Save changes"
- Bounds: [1180, 24, 132, 40] px / [81.94%, 2.67%, 9.17%, 4.44%]
- Element: role=button / label=Save changes / identifier=save-button
- Intent: Layout / Spacing
- Note:
  > Align the action with the right edge of the page title.
```

## Security and privacy

- The local server binds exclusively to `127.0.0.1`.
- Each run uses a random CSRF token in the `X-UI-Fixer-Token` header.
- Requests are checked against allowed `Host` and `Origin` values.
- File reads and writes use path containment checks that reject traversal and escaping
  symlinks, including dangling symlinks on write paths.
- Uploaded images are limited to 20 MB.
- The application has no external npm dependencies, telemetry, or network calls.

## License

MIT. See [LICENSE](LICENSE).
