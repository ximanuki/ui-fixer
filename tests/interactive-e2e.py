#!/usr/bin/env python3
"""Headless Chrome coverage for interactive HTML, live proxy, static HTML, and responsive UI.

Runs src/cli.mjs under Node (default) and Bun. The Studio and the preview frame live on two
loopback origins, so every check that touches the prototype goes through Playwright's frame API
(never `contentDocument` from the Studio page), and the 2-origin boundary itself is probed from
inside the preview frame.

Environment:
  UI_FIXER_E2E_RUNTIME   node (default) or bun: runtime for the full suite
  UI_FIXER_CHROME        Chrome executable (defaults to the macOS Google Chrome path)
"""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

try:
    from playwright.sync_api import sync_playwright
except ModuleNotFoundError:
    # `python3` may be a newer interpreter without Playwright; re-run with one that has it.
    if os.environ.get("UI_FIXER_E2E_REEXEC") != "1":
        for candidate in (os.environ.get("UI_FIXER_E2E_PYTHON"), "python3.14", "python3.13", "python3.12", "python3.11", "/usr/bin/python3"):
            path = shutil.which(candidate) if candidate else None
            if not path or os.path.realpath(path) == os.path.realpath(sys.executable):
                continue
            if subprocess.run([path, "-c", "import playwright.sync_api"], capture_output=True).returncode == 0:
                print(f"playwright is not importable by {sys.executable}; re-running with {path}", flush=True)
                os.environ["UI_FIXER_E2E_REEXEC"] = "1"
                os.execv(path, [path, os.path.abspath(__file__), *sys.argv[1:]])
    raise


ROOT = Path(__file__).resolve().parents[1]
CLI = "src/cli.mjs"
RUNTIME = os.environ.get("UI_FIXER_E2E_RUNTIME", "node")
CHROME = os.environ.get(
    "UI_FIXER_CHROME",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
)


class FixtureHandler(BaseHTTPRequestHandler):
    def log_message(self, _format, *_args):
        pass

    def _send(self, status, body=b"", content_type="text/html; charset=utf-8", headers=None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        security = {
            "X-Frame-Options": "DENY",
            "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'; script-src 'self'",
        }
        if path == "/app.css":
            return self._send(200, b"body{font-family:sans-serif}button{padding:18px}", "text/css", security)
        if path == "/app.js":
            script = b"fetch('/api/ping',{method:'POST',headers:{'content-type':'text/plain'},body:'ping'}).then(r=>r.text()).then(t=>document.querySelector('#api-result').textContent=t)"
            return self._send(200, script, "text/javascript", security)
        if path == "/redirect":
            return self._send(302, headers={"Location": "https://example.com/escape"})
        if path == "/favicon.ico":
            return self._send(204)
        title = "Live page two" if path == "/page2" else "Live root"
        body = (
            "<!doctype html><html><head><link rel='stylesheet' href='/app.css'>"
            "<script src='/app.js'></script></head><body>"
            f"<h1>{title}</h1><button id='save-target' data-testid='save-target'>Save live change</button>"
            "<div id='api-result'>waiting</div></body></html>"
        ).encode()
        return self._send(200, body, headers=security)

    def do_POST(self):
        size = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(size).decode()
        origin = self.headers.get("Origin", "")
        self._send(200, f"POST:{body};ORIGIN:{origin}".encode(), "text/plain")


def start_upstream():
    server = ThreadingHTTPServer(("127.0.0.1", 0), FixtureHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server


def start_studio(args, runtime=None):
    output = tempfile.TemporaryDirectory(prefix="ui-fixer-e2e-")
    process = subprocess.Popen(
        [runtime or RUNTIME, CLI, *args, "--out", output.name, "--no-open"],
        cwd=ROOT,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    line = process.stdout.readline().strip()
    match = re.search(r"(http://127\.0\.0\.1:\d+/)", line)
    if not match or output.name not in line:
        stderr = process.stderr.read()
        process.terminate()
        output.cleanup()
        raise AssertionError(f"UI Fixer did not start: {line} {stderr}")
    return process, match.group(1), output


def stop_studio(process, output):
    process.terminate()
    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=5)
    output.cleanup()


def attach_error_checks(page):
    errors = []
    page.on("pageerror", lambda error: errors.append(f"page: {error}"))
    page.on("console", lambda message: errors.append(f"console: {message.text} ({message.location.get('url', '')})") if message.type == "error" else None)
    page.on("response", lambda response: print(f"HTTP {response.status} {response.url}") if response.status >= 400 else None)
    return errors


def live_frame(page):
    """The preview frame (a different origin from the Studio): driven through Playwright only."""
    frame = page.locator("#liveFrame").element_handle().content_frame()
    assert frame is not None, "preview frame is not attached"
    return frame


def wait_bridge(page):
    """Waits for the origin-pinned postMessage handshake between Studio and preview bridge."""
    page.locator("#liveFrame").wait_for(state="visible")
    page.wait_for_selector('#liveFrame[data-bridge="ready"]', state="attached")
    frame = live_frame(page)
    frame.wait_for_load_state("load")
    return frame


def frame_center(frame, selector):
    frame.wait_for_selector(selector, state="attached")
    return frame.evaluate(
        """selector => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return {x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top};
        }""",
        selector,
    )


def frame_to_page(page, point):
    return page.evaluate(
        """p => {
          const frame = document.querySelector('#liveFrame');
          const fr = frame.getBoundingClientRect();
          return {
            x: fr.left + p.x * fr.width / frame.clientWidth,
            y: fr.top + p.y * fr.height / frame.clientHeight
          };
        }""",
        point,
    )


def frame_click(page, selector):
    """Clicks inside the preview by mapping frame coordinates through the scaled world transform.

    Playwright's own frame_locator().click() ignores the zoom transform for the opaque-origin
    (sandbox="allow-scripts") srcdoc frame of the static build, so it would miss the target there.
    """
    coords = frame_to_page(page, frame_center(live_frame(page), selector))
    page.mouse.click(coords["x"], coords["y"])


def click_live_element(page, selector):
    frame = wait_bridge(page)
    annotate = page.locator('[data-live-mode="annotate"]')
    annotate.wait_for(state="visible")
    if "active" not in (annotate.get_attribute("class") or ""):
        annotate.click()
    page.wait_for_function("() => document.querySelector('[data-live-mode=\"annotate\"]').classList.contains('active')")
    coords = frame_to_page(page, frame_center(frame, selector))
    page.mouse.move(coords["x"] - 1, coords["y"] - 1)
    page.mouse.move(coords["x"], coords["y"])
    page.wait_for_function("() => !document.querySelector('#hoverTag').hidden")
    page.mouse.click(coords["x"], coords["y"])
    page.locator("#popSave").wait_for(state="visible")
    page.locator("#popSave").click()


def export_markdown(page):
    page.locator("#exportBtn").click()
    page.locator("#modal").wait_for(state="visible")
    return page.locator("#modalText").input_value()


def click_image_element(page):
    point = page.evaluate("""async () => {
      const data = await fetch('/api/screens').then(response => response.json());
      const screen = data.screens.find(item => item.name === '01_dashboard.png');
      const f = screen.elements.elements[0].frame;
      const image = document.querySelector('#shot');
      const r = image.getBoundingClientRect();
      return {
        x: r.left + (f[0] + f[2] / 2) * r.width / image.naturalWidth,
        y: r.top + (f[1] + f[3] / 2) * r.height / image.naturalHeight
      };
    }""")
    page.mouse.click(point["x"], point["y"])
    page.locator("#popSave").wait_for(state="visible")
    page.locator("#popText").fill("Preserve screenshot export coverage")
    page.locator("#popSave").click()


def assert_live_annotation_alignment(page, selector):
    target = frame_center(live_frame(page), selector)
    measurement = page.evaluate("""target => {
      const frame = document.querySelector('#liveFrame');
      const frameRect = frame.getBoundingClientRect();
      const targetLeft = frameRect.left + target.left * frameRect.width / frame.clientWidth;
      const targetTop = frameRect.top + target.top * frameRect.height / frame.clientHeight;
      const groups = document.querySelectorAll('#overlay g.ann[data-ann]');
      const group = groups[groups.length - 1];
      const annRect = group.querySelector('rect').getBoundingClientRect();
      return {
        leftDiff: Math.abs(annRect.left - targetLeft),
        topDiff: Math.abs(annRect.top - targetTop)
      };
    }""", target)
    assert measurement["leftDiff"] <= 2, measurement
    assert measurement["topDiff"] <= 2, measurement


def world_position(page):
    return page.locator("#world").evaluate("""element => {
      const matrix = new DOMMatrixReadOnly(getComputedStyle(element).transform);
      return {x: matrix.m41, y: matrix.m42};
    }""")


def run_wheel_pan_e2e(browser):
    proc, url, output = start_studio(["--html", "examples/demo/01_dashboard.html"])
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = attach_error_checks(page)
    try:
        page.goto(url, wait_until="load")
        wait_bridge(page)
        viewport = page.locator("#viewport").bounding_box()
        frame = page.locator("#liveFrame").bounding_box()
        margin_x = viewport["x"] + 5
        margin_y = viewport["y"] + viewport["height"] / 2
        assert not (
            frame["x"] <= margin_x <= frame["x"] + frame["width"]
            and frame["y"] <= margin_y <= frame["y"] + frame["height"]
        ), (viewport, frame, margin_x, margin_y)
        before = world_position(page)
        page.mouse.move(margin_x, margin_y)
        page.mouse.wheel(36, 54)
        page.wait_for_function(
            "(before) => { const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#world')).transform); return Math.abs(m.m41 - before.x) > .5 && Math.abs(m.m42 - before.y) > .5; }",
            arg=before,
        )
        print("W1 PASS: Interact-mode horizontal and vertical wheel pan on viewport margin")

        page.locator("#viewportPreset").select_option("1440x900")
        page.wait_for_timeout(80)
        doc_metrics = live_frame(page).evaluate("""() => {
          const root = document.scrollingElement;
          return {x: root.scrollWidth - root.clientWidth, y: root.scrollHeight - root.clientHeight};
        }""")
        assert doc_metrics["x"] <= 1 and doc_metrics["y"] <= 1, doc_metrics
        frame = page.locator("#liveFrame").bounding_box()
        before = world_position(page)
        page.mouse.move(frame["x"] + frame["width"] / 2, frame["y"] + frame["height"] / 2)
        page.mouse.wheel(0, 70)
        page.wait_for_function(
            "(before) => { const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#world')).transform); return Math.abs(m.m42 - before.y) > .5; }",
            arg=before,
        )
        print("W2 PASS: wheel over non-scrollable Desktop prototype pans the world")

        page.locator("#viewportPreset").select_option("390x844")
        live_frame(page).wait_for_function("""() => {
          const root = document.scrollingElement;
          return root && root.scrollHeight > root.clientHeight + 1;
        }""")
        before = world_position(page)
        inner_before = live_frame(page).evaluate("() => document.scrollingElement.scrollTop")
        frame = page.locator("#liveFrame").bounding_box()
        page.mouse.move(frame["x"] + frame["width"] / 2, frame["y"] + frame["height"] / 2)
        page.mouse.wheel(0, 90)
        live_frame(page).wait_for_function(
            "(before) => document.scrollingElement.scrollTop > before",
            arg=inner_before,
        )
        unchanged = world_position(page)
        assert abs(unchanged["x"] - before["x"]) < 0.5 and abs(unchanged["y"] - before["y"]) < 0.5, (before, unchanged)

        # This demo overflows horizontally at phone width; constrain that axis to test canvas panning.
        live_frame(page).evaluate("""() => {
          document.documentElement.style.overflowX = 'hidden';
          document.body.style.overflowX = 'hidden';
        }""")
        before = world_position(page)
        page.mouse.wheel(70, 0)
        page.wait_for_function(
            "(before) => { const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#world')).transform); return Math.abs(m.m41 - before.x) > .5; }",
            arg=before,
        )
        print("W3 PASS: Mobile vertical wheel scrolls the prototype while horizontal wheel pans the world")

        viewport = page.locator("#viewport").bounding_box()
        margin_x = viewport["x"] + 5
        margin_y = viewport["y"] + viewport["height"] / 2
        before = world_position(page)
        page.mouse.move(margin_x, margin_y)
        page.mouse.wheel(0, 48)
        page.wait_for_function(
            "(before) => { const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#world')).transform); return Math.abs(m.m42 - before.y) > .5; }",
            arg=before,
        )
        assert not errors, errors
        print("W4 PASS: viewport margin continues to pan with a scrollable Mobile prototype; 0 browser errors")
    finally:
        page.close()
        stop_studio(proc, output)


def assert_motion_control_flow(page):
    wait_bridge(page)
    frame = page.frame_locator("#liveFrame")
    running_at = """rate => document.getAnimations().some(animation => animation.playState === 'running' && animation.playbackRate === rate)"""
    page.locator("#motionSpeed").select_option("0.25")
    live_frame(page).wait_for_function(running_at, arg=0.25)
    page.locator("#motionSpeed").select_option("0.1")
    live_frame(page).wait_for_function(running_at, arg=0.1)
    page.locator("#motionSpeed").select_option("0.25")
    live_frame(page).wait_for_function(running_at, arg=0.25)
    frame_click(page, "[data-testid='tab-deployments']")
    live_frame(page).wait_for_function("() => document.querySelector('[data-testid=tab-deployments]').getAttribute('aria-selected') === 'true'")
    page.wait_for_timeout(80)
    # Focus is inside the preview: the bridge relays F to the Studio over postMessage.
    page.keyboard.press("f")
    page.wait_for_function("""() => {
      const button = document.querySelector('#motionFreeze');
      return button.getAttribute('aria-pressed') === 'true' &&
        document.querySelector('.viewport').classList.contains('live-annotate');
    }""")
    live_frame(page).wait_for_function("""() => document.getAnimations().some(animation => animation.__uiFixerPaused && animation.playState === 'paused')""")
    assert page.locator("#motionFreeze").inner_text().startswith("Resume")
    page.locator("#motionFreeze").click()
    page.wait_for_function("""() => {
      const button = document.querySelector('#motionFreeze');
      return button.getAttribute('aria-pressed') === 'false' &&
        document.querySelector('.viewport').classList.contains('live-interact');
    }""")
    live_frame(page).wait_for_function(running_at, arg=0.25)
    live_frame_locator = page.frame_locator("#liveFrame")
    frame_click(page, '[data-testid="new-deployment"]')
    live_frame(page).wait_for_function("() => !document.getElementById('modal-backdrop').hidden")
    page.wait_for_timeout(80)
    page.keyboard.press("f")
    page.wait_for_function("""() => {
      const button = document.querySelector('#motionFreeze');
      return button.getAttribute('aria-pressed') === 'true' &&
        document.querySelector('.viewport').classList.contains('live-annotate');
    }""")
    live_frame(page).wait_for_function("""() => document.getAnimations().some(animation => animation.animationName === 'modalSpring' && animation.playState === 'paused')""")
    assert live_frame_locator.locator('[data-testid="project-name"]').input_value() == "frontend-web"
    page.locator("#motionFreeze").click()
    page.wait_for_function("""() => document.querySelector('#motionFreeze').getAttribute('aria-pressed') === 'false'""")
    # The modal scales in at 0.25x: click its close button only once it has settled.
    live_frame(page).wait_for_function("""() => !document.getAnimations().some(animation => animation.animationName === 'modalSpring' && animation.playState !== 'finished')""")
    frame_click(page, '[data-testid="close-modal"]')
    live_frame_locator.locator('[data-testid="modal-backdrop"]').wait_for(state="hidden")


def create_motion_annotation(page):
    page.locator("#motionFreeze").wait_for(state="visible")
    page.locator("#motionSpeed").select_option("0.25")
    frame_click(page, "[data-testid='tab-overview']")
    frame = live_frame(page)
    frame.evaluate("""() => {
      const target = document.querySelector('[data-testid="metric-active"]');
      target.style.animation = 'cardRise 1400ms cubic-bezier(0.22, 1, 0.36, 1) infinite';
    }""")
    frame.wait_for_function("""() => {
      const target = document.querySelector('[data-testid="metric-active"]');
      return target.getAnimations().some(animation => animation.playState === 'running' && animation.animationName === 'cardRise');
    }""")
    page.keyboard.press("f")
    page.wait_for_function("""() => document.querySelector('#motionFreeze').getAttribute('aria-pressed') === 'true'""")
    click_live_element(page, '[data-testid="metric-active"]')
    assert page.locator(".card-motion").count() == 1
    card_motion = page.locator(".card-motion").inner_text()
    assert "cardRise" in card_motion and "1400ms" in card_motion and "speed=0.25x" in card_motion and "frozen" in card_motion, card_motion
    assert "cubic-bezier(0.22, 1, 0.36, 1)" in card_motion, card_motion
    assert "linear" not in card_motion, card_motion


def run_motion_review_e2e(browser):
    # R2 and R3: motion controls and timing metadata on the live prototype.
    proc, url, output = start_studio(["--html", "examples/demo/02_motion_prototype.html"])
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = attach_error_checks(page)
    try:
        page.goto(url, wait_until="load")
        page.locator("#liveFrame").wait_for(state="visible")
        assert_motion_control_flow(page)
        print("R2 PASS: 0.25x playback, F freeze to annotate, Resume to interact")

        page.locator("#liveFrame").wait_for(state="visible")
        create_motion_annotation(page)
        english = export_markdown(page)
        assert "- Motion:" in english
        assert "Motion / Timing" in english
        assert "cubic-bezier(0.22, 1, 0.36, 1)" in english
        page.locator("#modalClose").click()
        page.locator('[data-lang="ja"]').click()
        japanese = export_markdown(page)
        assert "- モーション:" in japanese
        assert "動き・モーション" in japanese
        assert page.locator("#motionFreeze").inner_text().startswith("再開")
        feedback = json.loads((Path(output.name) / "feedback.json").read_text(encoding="utf-8"))
        assert feedback["annotations"][0]["motion"]
        assert len(feedback["annotations"][0]["motion"]) <= 500
        # English then Japanese export: two numbered rounds, root mirrors the latest.
        assert feedback["round"] == 2, feedback["round"]
        assert all((Path(output.name) / "rounds" / name / "feedback.json").is_file() for name in ("round-001", "round-002"))
        page.locator("#modalClose").click()
        page.locator("#motionFreeze").click()
        assert page.locator("#motionFreeze").inner_text().startswith("一時停止")
        assert page.locator("#motionFreeze").get_attribute("aria-pressed") == "false"
        assert not errors, errors
        print("R3 PASS: DOM selector, motion timing/easing, bilingual intent and export metadata")
    finally:
        page.close()
        stop_studio(proc, output)

    # R4: standalone file:// build retains the complete motion review workflow.
    static_dir = tempfile.TemporaryDirectory(prefix="ui-fixer-motion-static-")
    static_path = Path(static_dir.name) / "motion-prototype.html"
    subprocess.run(
        [RUNTIME, CLI, "--html", "examples/demo/02_motion_prototype.html", "--build-static", str(static_path)],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
    )
    static_html = static_path.read_text(encoding="utf-8")
    assert len(static_html.encode("utf-8")) < 250 * 1024
    assert str(ROOT) not in static_html
    assert '<iframe id="liveFrame" class="live-frame" sandbox="allow-scripts" hidden>' in static_html
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = attach_error_checks(page)
    try:
        page.goto(static_path.as_uri(), wait_until="load")
        wait_bridge(page)
        assert page.locator("#liveFrame").get_attribute("sandbox") == "allow-scripts"
        assert live_frame(page).evaluate("() => origin") == "null"
        assert_motion_control_flow(page)
        create_motion_annotation(page)
        markdown = export_markdown(page)
        assert "- Motion:" in markdown
        assert "- Selector:" in markdown
        assert not errors, errors
        print("R4 PASS: file:// static prototype, slow motion, freeze, DOM snap and export; 0 browser errors")
    finally:
        page.close()
        static_dir.cleanup()


def run_optical_polish_e2e(browser):
    proc, url, output = start_studio(["--html", "examples/demo/01_dashboard.html"])
    page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
    errors = attach_error_checks(page)
    try:
        page.goto(url, wait_until="load")
        frame = wait_bridge(page)

        page.keyboard.press("a")
        page.wait_for_function("""() => {
          const button = document.querySelector('[data-live-mode="annotate"]');
          return button && button.classList.contains('active');
        }""")
        coords = frame_to_page(page, frame_center(frame, ".primary-button"))
        page.mouse.move(coords["x"] - 1, coords["y"] - 1)
        page.mouse.move(coords["x"], coords["y"])
        page.wait_for_function("() => !document.querySelector('#hoverTag').hidden")
        page.mouse.click(coords["x"], coords["y"])
        page.locator("#popSave").wait_for(state="visible")
        page.locator(".popover .tag").first.wait_for(state="visible")

        screenshot_dir = os.environ.get("UI_FIXER_OPTICAL_SCREENSHOT_DIR")
        for language in ("en", "ja"):
            page.locator(f'[data-lang="{language}"]').click()
            page.wait_for_timeout(50)
            targets = page.evaluate("""() => [
              document.querySelector('#modeBadge'),
              ...document.querySelectorAll('.topbar .tool'),
              document.querySelector('#zoomFit'),
              ...document.querySelectorAll('.live-mode-button'),
              document.querySelector('#motionFreeze'),
              document.querySelector('#liveReload'),
              ...document.querySelectorAll('.panel .seg button'),
              ...document.querySelectorAll('.lang-option'),
              document.querySelector('#screenCount'),
              document.querySelector('#exportBtn'),
              document.querySelector('.popover .tag')
            ].filter(element => element && element.getClientRects().length).map(element => {
              const label = element.matches('[data-i18n]') ? element : element.querySelector('[data-i18n]');
              const root = label || element;
              const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
              let textNode = null;
              while (walker.nextNode()) {
                if (walker.currentNode.nodeValue.trim()) {
                  textNode = walker.currentNode;
                  break;
                }
              }
              if (!textNode) return {selector: element.id || element.className, missingText: true};
              const range = document.createRange();
              range.setStart(textNode, 0);
              range.setEnd(textNode, textNode.nodeValue.length);
              const textRect = range.getBoundingClientRect();
              const boxRect = element.getBoundingClientRect();
              const svg = element.querySelector('svg');
              const kbd = element.querySelector('kbd');
              const center = rect => (rect.top + rect.bottom) / 2;
              return {
                selector: element.id || element.getAttribute('data-live-mode') || element.className,
                text: textNode.nodeValue,
                delta: center(textRect) - center(boxRect),
                svgDelta: svg ? center(svg.getBoundingClientRect()) - center(boxRect) : null,
                kbdDelta: kbd ? center(kbd.getBoundingClientRect()) - center(boxRect) : null
              };
            })""")
            assert targets, (language, "no optical targets found")
            optical_failures = []
            for target in targets:
                if target.get("missingText") or abs(target["delta"]) > 0.6:
                    optical_failures.append(target)
                if target["svgDelta"] is not None and abs(target["svgDelta"]) > 0.5:
                    optical_failures.append(target)
                if target["kbdDelta"] is not None and abs(target["kbdDelta"]) > 0.5:
                    optical_failures.append(target)
            assert not optical_failures, (language, optical_failures)

            spacing = page.evaluate("""() => {
              const rangeRect = element => {
                const label = element.querySelector('[data-i18n]');
                const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
                while (walker.nextNode()) {
                  if (walker.currentNode.nodeValue.trim()) {
                    const range = document.createRange();
                    range.setStart(walker.currentNode, 0);
                    range.setEnd(walker.currentNode, walker.currentNode.nodeValue.length);
                    return range.getBoundingClientRect();
                  }
                }
                return null;
              };
              return [
                ...Array.from(document.querySelectorAll('.topbar .tool'), button => {
                  const svg = button.querySelector('svg');
                  const label = rangeRect(button);
                  const kbd = button.querySelector('kbd');
                  return {kind: 'tool', icon: svg.getBoundingClientRect(), label, kbd: kbd.getBoundingClientRect()};
                }),
                ...Array.from(document.querySelectorAll('.live-mode-button'), button => {
                  const label = rangeRect(button);
                  const kbd = button.querySelector('kbd');
                  return {kind: 'live-mode', label, kbd: kbd.getBoundingClientRect()};
                }),
                (() => {
                  const button = document.querySelector('#motionFreeze');
                  const label = rangeRect(button);
                  const kbd = button.querySelector('kbd');
                  return {kind: 'freeze', label, kbd: kbd.getBoundingClientRect()};
                })()
              ];
            }""")
            # 4 tools (Smart/Pin/Area/Pan since Square folded into Area) + Interact/Annotate + Freeze.
            expected_controls = page.evaluate("document.querySelectorAll('.topbar .tool, .live-mode-button').length + 1")
            assert expected_controls == 7 and len(spacing) == expected_controls, (language, expected_controls, len(spacing))
            for measurement in spacing:
                label = measurement["label"]
                kbd = measurement["kbd"]
                gap_to_kbd = kbd["x"] - (label["x"] + label["width"])
                if measurement["kind"] == "tool":
                    gap_to_text = label["x"] - (measurement["icon"]["x"] + measurement["icon"]["width"])
                    assert 5 <= gap_to_text <= 7, (language, measurement["kind"], gap_to_text)
                    assert 5 <= gap_to_kbd <= 7, (language, measurement["kind"], gap_to_kbd)
                elif measurement["kind"] == "live-mode":
                    assert 4 <= gap_to_kbd <= 6, (language, measurement["kind"], gap_to_kbd)
                else:
                    assert 5 <= gap_to_kbd <= 7, (language, measurement["kind"], gap_to_kbd)

            compound_buttons = page.evaluate("""() => [
              ...document.querySelectorAll('.topbar .tool'),
              ...document.querySelectorAll('.live-mode-button'),
              document.querySelector('#motionFreeze'),
              ...document.querySelectorAll('.drawer-toggle')
            ].map(button => ({
              text: button.textContent,
              innerText: button.innerText,
              label: button.querySelector('[data-i18n]').textContent,
              sizers: Array.from(button.querySelectorAll('.btn-sizer'), sizer => ({
                text: sizer.textContent,
                hidden: sizer.getAttribute('aria-hidden')
              }))
            }))""")
            for button in compound_buttons:
                assert button["text"].count(button["label"]) == 1, (language, button)
                assert button["innerText"].count(button["label"]) == 1, (language, button)
                assert len(button["sizers"]) == 2, (language, button)
                assert all(sizer == {"text": "", "hidden": "true"} for sizer in button["sizers"]), (language, button)

            freeze_before = page.locator("#motionFreeze").bounding_box()
            page.locator("#motionFreeze").click()
            page.wait_for_function("() => document.querySelector('#motionFreeze').getAttribute('aria-pressed') === 'true'")
            resume_alignment = page.evaluate("""() => {
              const button = document.querySelector('#motionFreeze');
              const label = button.querySelector('[data-i18n]');
              const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
              walker.nextNode();
              const range = document.createRange();
              range.setStart(walker.currentNode, 0);
              range.setEnd(walker.currentNode, walker.currentNode.nodeValue.length);
              const text = range.getBoundingClientRect();
              const box = button.getBoundingClientRect();
              const kbd = button.querySelector('kbd').getBoundingClientRect();
              return {
                text: walker.currentNode.nodeValue,
                delta: (text.top + text.bottom - box.top - box.bottom) / 2,
                gapToKbd: kbd.left - text.right,
                content: button.textContent,
                innerText: button.innerText
              };
            }""")
            assert abs(resume_alignment["delta"]) <= 0.6, (language, resume_alignment)
            assert 5 <= resume_alignment["gapToKbd"] <= 7, (language, resume_alignment)
            expected_resume = "Resume" if language == "en" else "再開"
            assert resume_alignment["text"].startswith(expected_resume), (language, resume_alignment)
            assert resume_alignment["content"].count(expected_resume) == 1, (language, resume_alignment)
            assert resume_alignment["innerText"].count(expected_resume) == 1, (language, resume_alignment)
            freeze_after = page.locator("#motionFreeze").bounding_box()
            assert abs(freeze_before["width"] - freeze_after["width"]) <= 1, (language, freeze_before, freeze_after)
            page.locator("#motionFreeze").click()
            page.wait_for_function("() => document.querySelector('#motionFreeze').getAttribute('aria-pressed') === 'false'")
            freeze_text = "Freeze" if language == "en" else "一時停止"
            freeze_purity = page.locator("#motionFreeze").evaluate(
                """button => ({
                  content: button.textContent,
                  innerText: button.innerText,
                  label: button.querySelector('[data-i18n]').textContent
                })"""
            )
            assert freeze_purity["label"].startswith(freeze_text), (language, freeze_purity)
            assert freeze_purity["content"].count(freeze_text) == 1, (language, freeze_purity)
            assert freeze_purity["innerText"].count(freeze_text) == 1, (language, freeze_purity)

            if screenshot_dir:
                clip_height = page.evaluate("""() => {
                  const top = document.querySelector('.topbar').getBoundingClientRect();
                  const live = document.querySelector('.live-bar').getBoundingClientRect();
                  return Math.ceil(Math.max(top.bottom, live.bottom));
                }""")
                page.screenshot(
                    path=os.path.join(screenshot_dir, f"ui-fixer-optical-worker-{language}.png"),
                    clip={"x": 0, "y": 0, "width": 1440, "height": clip_height},
                    animations="disabled",
                )

        page.set_viewport_size({"width": 1100, "height": 760})
        page.wait_for_timeout(60)
        icon_widths = page.locator(".topbar .tool svg").evaluate_all(
            "elements => elements.map(element => element.getBoundingClientRect().width)"
        )
        assert len(icon_widths) == 4 and all(width >= 14 for width in icon_widths), icon_widths  # Smart/Pin/Area/Pan
        assert not errors, errors
        print("O1 PASS: EN/JA optical centering, whole-button spacing, text purity, and 1100px icon visibility")
    finally:
        page.close()
        stop_studio(proc, output)


def card_numbers(page):
    return page.locator("#cards .card .badge").all_inner_texts()


def run_persistence_e2e(browser):
    """Numbers never shift, reload restores motion/selector/route/viewport, exports are numbered rounds."""
    proc, url, output = start_studio(["--html", "examples/demo/02_motion_prototype.html"])
    out_dir = Path(output.name)
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = attach_error_checks(page)
    try:
        page.goto(url, wait_until="load")
        wait_bridge(page)
        page.locator("#viewportPreset").select_option("820x1180")
        create_motion_annotation(page)
        page.locator("#motionFreeze").click()
        page.wait_for_function("() => document.querySelector('#motionFreeze').getAttribute('aria-pressed') === 'false'")
        click_live_element(page, '[data-testid="new-deployment"]')
        click_live_element(page, '[data-testid="tab-overview"]')
        assert card_numbers(page) == ["#1", "#2", "#3"], card_numbers(page)
        export_markdown(page)
        page.locator("#modalClose").click()
        assert (out_dir / "rounds" / "round-001" / "feedback.json").is_file()

        page.locator("#cards .card").nth(1).locator(".icon-btn.danger").click()
        assert card_numbers(page) == ["#1", "#3"], card_numbers(page)
        page.reload(wait_until="load")
        wait_bridge(page)
        assert card_numbers(page) == ["#1", "#3"], card_numbers(page)
        restored = page.locator("#cards .card").first.inner_text()
        assert "cardRise" in restored and "1400ms" in restored, restored
        click_live_element(page, '[data-testid="new-deployment"]')
        assert card_numbers(page) == ["#1", "#3", "#4"], card_numbers(page)
        markdown = export_markdown(page)
        assert "Round: 2" in markdown, markdown[:400]
        assert "- Selector:" in markdown and "- Motion:" in markdown and "- Viewport: 820x1180" in markdown, markdown
        assert "#2" not in [line.split(" ", 2)[1] for line in markdown.splitlines() if line.startswith("### ")]
        feedback = json.loads((out_dir / "feedback.json").read_text(encoding="utf-8"))
        assert feedback["round"] == 2 and feedback["nextN"] == 5, (feedback["round"], feedback["nextN"])
        assert [a["n"] for a in feedback["annotations"]] == [1, 3, 4]
        assert all(a.get("selector") for a in feedback["annotations"])
        assert feedback["annotations"][0]["motion"] and feedback["annotations"][0]["viewport"] == "820x1180"
        rounds = sorted(p.name for p in (out_dir / "rounds").iterdir())
        assert rounds == ["round-001", "round-002"], rounds
        first = json.loads((out_dir / "rounds" / "round-001" / "feedback.json").read_text(encoding="utf-8"))
        assert first["round"] == 1 and [a["n"] for a in first["annotations"]] == [1, 2, 3]
        page.locator("#modalClose").click()

        # A fresh browser (no localStorage draft) restores from the exported session.
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        fresh = context.new_page()
        fresh_errors = attach_error_checks(fresh)
        try:
            fresh.goto(url, wait_until="load")
            wait_bridge(fresh)
            fresh.wait_for_function("() => document.querySelectorAll('#cards .card').length === 3")
            assert card_numbers(fresh) == ["#1", "#3", "#4"], card_numbers(fresh)
            assert "cardRise" in fresh.locator("#cards .card").first.inner_text()
            click_live_element(fresh, '[data-testid="inspect-drawer"]')
            assert card_numbers(fresh)[-1] == "#5", card_numbers(fresh)
            assert not fresh_errors, fresh_errors
        finally:
            context.close()
        assert not errors, errors
        print("R7 PASS: immutable numbering across delete/reload, motion+selector+viewport restore, rounds/round-001..002; 0 browser errors")
    finally:
        page.close()
        stop_studio(proc, output)


def run_bun_smoke_e2e(browser):
    """The same CLI under Bun: 2-origin handshake, cross-origin snap and export."""
    if not shutil.which("bun"):
        print("SKIP Bun smoke: bun is not installed")
        return
    proc, url, output = start_studio(["--html", "examples/demo/01_dashboard.html"], runtime="bun")
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = attach_error_checks(page)
    try:
        page.goto(url, wait_until="load")
        frame = wait_bridge(page)
        assert frame.evaluate("() => origin") == page.evaluate("window.__UI_FIXER__.previewOrigin")
        click_live_element(page, ".primary-button")
        markdown = export_markdown(page)
        assert "- Selector:" in markdown and "Round: 1" in markdown
        assert not errors, errors
        print("R8 PASS: Bun runtime 2-origin snap and round export; 0 browser errors")
    finally:
        page.close()
        stop_studio(proc, output)


def run_e2e():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, executable_path=CHROME)

        # R3: local HTML prototype and live DOM annotation.
        proc, url, output = start_studio(["--html", "examples/demo/01_dashboard.html"])
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        errors = attach_error_checks(page)
        try:
            page.goto(url, wait_until="load")
            frame = wait_bridge(page)
            assert page.locator('[data-live-mode="interact"]').get_attribute("class").find("active") >= 0
            assert page.evaluate("window.__UI_FIXER__.token") is None
            config = page.evaluate("({studio: window.__UI_FIXER__.studioOrigin, preview: window.__UI_FIXER__.previewOrigin})")
            assert config["studio"] == url.rstrip("/"), config
            assert config["preview"] != config["studio"] and config["preview"].startswith("http://127.0.0.1:"), config
            assert frame.evaluate("() => origin") == config["preview"]
            assert page.locator("#liveFrame").get_attribute("sandbox") == "allow-scripts allow-same-origin allow-forms allow-popups"
            # The preview is another origin: it cannot read the Studio DOM, the token, or Studio responses.
            probe = frame.evaluate("""async studio => {
              const result = {};
              try { result.parentDocument = String(window.parent.document.documentElement.innerHTML.length); }
              catch (error) { result.parentDocument = error.name; }
              try { result.parentConfig = String(window.parent.__UI_FIXER__); }
              catch (error) { result.parentConfig = error.name; }
              try { await fetch(studio + '/'); result.corsFetch = 'readable'; }
              catch (error) { result.corsFetch = error.name; }
              try { await fetch(studio + '/', {mode: 'no-cors'}); result.noCorsFetch = 'opaque-response'; }
              catch (error) { result.noCorsFetch = error.name; }
              try { await fetch(studio + '/api/screens'); result.screens = 'readable'; }
              catch (error) { result.screens = error.name; }
              const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
              for (const path of ['/api/upload', '/api/export']) {
                try {
                  await fetch(studio + path, {method: 'POST', mode: 'no-cors', headers: {'content-type': 'text/plain'},
                    body: JSON.stringify({name: 'x.png', dataUrl: png, annotations: []})});
                } catch (error) {}
              }
              result.tokenInPreview = /[0-9a-f]{32}/.test(document.documentElement.outerHTML);
              return result;
            }""", config["studio"])
            assert probe["parentDocument"] == "SecurityError", probe
            assert probe["parentConfig"] == "SecurityError", probe
            assert probe["corsFetch"] == "TypeError", probe
            assert probe["noCorsFetch"] == "TypeError", probe
            assert probe["screens"] == "TypeError", probe
            assert probe["tokenInPreview"] is False, probe
            out_dir = Path(output.name)
            uploads = out_dir / "uploads"
            assert not uploads.exists() or not any(uploads.iterdir()), list(uploads.iterdir())
            assert not (out_dir / "feedback.json").exists() and not (out_dir / "rounds").exists()
            for path in ("/", "/api/screens"):
                try:
                    request = urllib.request.Request(config["studio"] + path, headers={"Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "cors"})
                    urllib.request.urlopen(request)
                    raise AssertionError(f"cross-site GET {path} should be refused")
                except urllib.error.HTTPError as error:
                    assert error.code == 403, (path, error.code)
            # The probe deliberately triggered CORS/CORP/403 console errors; anything after must be clean.
            page.wait_for_timeout(100)
            errors.clear()
            frame.evaluate("""() => {
              const button = document.querySelector('.primary-button');
              button.addEventListener('click', () => button.setAttribute('data-e2e-clicked', 'yes'));
            }""")
            page.frame_locator("#liveFrame").locator(".primary-button").click()
            assert page.frame_locator("#liveFrame").locator(".primary-button").get_attribute("data-e2e-clicked") == "yes"
            # Focus is inside the preview, so A/I reach the Studio through the bridge.
            page.keyboard.press("a")
            page.wait_for_function("() => document.querySelector('[data-live-mode=\"annotate\"]').classList.contains('active')")
            page.keyboard.press("i")
            page.wait_for_function("() => document.querySelector('[data-live-mode=\"interact\"]').classList.contains('active')")
            click_live_element(page, ".primary-button")
            markdown = export_markdown(page)
            assert "- Selector:" in markdown and "button" in markdown
            assert not errors, errors
            print("R3 PASS: 2-origin boundary (no parent DOM/token/fetch/POST from preview), local HTML, interact/annotate, cross-origin snap export; 0 browser errors")
        finally:
            page.close()
            stop_studio(proc, output)

        run_motion_review_e2e(browser)
        run_wheel_pan_e2e(browser)
        run_optical_polish_e2e(browser)
        run_persistence_e2e(browser)
        if RUNTIME != "bun":
            run_bun_smoke_e2e(browser)

        # R4: loopback proxy, same-origin POST, route navigation, and redirect block.
        upstream = start_upstream()
        proc, url, output = start_studio(["--url", f"http://127.0.0.1:{upstream.server_port}"])
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        errors = attach_error_checks(page)
        try:
            page.goto(url, wait_until="load")
            wait_bridge(page)
            preview_origin = page.evaluate("window.__UI_FIXER__.previewOrigin")
            frame = page.frame_locator("#liveFrame")
            frame.locator("#api-result").get_by_text(re.compile("POST:ping;ORIGIN:http://127.0.0.1:")).wait_for()
            assert page.locator("#liveFrame").evaluate("(f) => new URL(f.src).origin") == preview_origin
            assert page.locator("#liveFrame").evaluate("(f) => new URL(f.src).pathname") == "/"
            # The X-Frame-Options/frame-ancestors of the upstream are replaced, and the bridge is injected.
            with urllib.request.urlopen(preview_origin + "/") as response:
                assert response.headers.get("X-Frame-Options") is None
                csp = response.headers.get("Content-Security-Policy") or ""
                assert "frame-ancestors 'none'" not in csp and url.rstrip("/") in csp, csp
                assert b"__ui-fixer-bridge__.js" in response.read()
            # SPA navigation inside the preview is reported back over postMessage.
            live_frame(page).evaluate("() => history.pushState({}, '', '/spa-route?tab=1')")
            page.wait_for_function("() => document.querySelector('#routeInput').value === '/spa-route?tab=1'")
            page.locator("#routeInput").fill("/page2")
            page.locator("#routeInput").press("Enter")
            frame.get_by_role("heading", name="Live page two").wait_for()
            page.wait_for_function("() => document.querySelector('#routeInput').value === '/page2'")
            for unsafe_route in ("//evil.example/foo", "/\\evil.example/foo"):
                page.locator("#routeInput").fill(unsafe_route)
                page.locator("#routeInput").press("Enter")
                page.wait_for_timeout(40)
                route_origin = page.locator("#liveFrame").evaluate("(f) => new URL(f.src).origin")
                route_path = page.locator("#liveFrame").evaluate("(f) => new URL(f.src).pathname")
                assert route_origin == preview_origin and route_path == "/page2", (route_origin, route_path)
            page.locator("#routeInput").fill("/page2")
            page.locator("#routeInput").press("Enter")
            page.wait_for_function("() => document.querySelector('#routeInput').value === '/page2'")
            try:
                urllib.request.urlopen(preview_origin + "/redirect")
                raise AssertionError("external redirect should have been rejected")
            except urllib.error.HTTPError as error:
                assert error.code == 403
                assert b"upstream redirect outside loopback target blocked" in error.read()
            click_live_element(page, "#save-target")
            markdown = export_markdown(page)
            assert "- Route: /page2" in markdown
            assert "- Selector:" in markdown
            assert not errors, errors
            print("R4 PASS: preview-origin proxy assets/POST/route, pushState sync, XFO/CSP rewrite, external redirect blocked, route+selector export; 0 browser errors")
        finally:
            page.close()
            stop_studio(proc, output)
            upstream.shutdown()
            upstream.server_close()

        # R5 and R6: static srcdoc, file://, responsive EN/JA, and PNG compatibility.
        static_path = ROOT / "tests" / "prototype-static.html"
        subprocess.run(
            [RUNTIME, CLI, "--html", "examples/demo/01_dashboard.html", "--build-static", str(static_path)],
            cwd=ROOT,
            check=True,
            capture_output=True,
            text=True,
        )
        assert str(ROOT) not in static_path.read_text(encoding="utf-8")
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        errors = attach_error_checks(page)
        try:
            page.goto(static_path.as_uri(), wait_until="load")
            wait_bridge(page)
            assert page.locator("#liveFrame").get_attribute("sandbox") == "allow-scripts"
            click_live_element(page, ".primary-button")
            markdown = export_markdown(page)
            assert "- Selector:" in markdown
            assert not errors, errors
            print("R5 PASS: file:// static HTML srcdoc, annotation and export; 0 browser errors")
            page.locator("#modalClose").click()
            assert_live_annotation_alignment(page, ".primary-button")

            alignments = [
                (820, 1180, "820x1180", ".date-button"),
                (390, 844, "390x844", "h1"),
            ]
            for width, height, preset, selector in alignments:
                page.set_viewport_size({"width": width, "height": height})
                page.locator("#viewportPreset").select_option(preset)
                page.wait_for_timeout(100)
                click_live_element(page, selector)
                assert_live_annotation_alignment(page, selector)
            print("R6 PASS: overlay annotations align to live target within 2px at Desktop, Tablet, and Phone")

            dimensions = [(1440, 900), (1280, 800), (1040, 760), (820, 1180), (390, 844), (375, 667)]
            stable_selectors = [
                ".brand",
                ".toolbar:not(.compact)",
                ".toolbar.compact:not(.zoom)",
                ".toolbar.zoom",
                ".lang-toggle",
                ".drawer-toggle",
                ".live-bar",
                ".live-mode",
                ".viewport-control",
                ".motion-control",
                "#motionFreeze",
                ".route-control",
                ".route-control > span",
                "#routeInput",
                "#liveReload",
                ".viewport",
                ".panel .seg",
            ]
            for width, height in dimensions:
                page.set_viewport_size({"width": width, "height": height})
                page.wait_for_timeout(260)
                page.locator('[data-lang="en"]').click()
                page.wait_for_timeout(50)
                english = page.evaluate("""selectors => ({
                  boxes: selectors.flatMap(selector => Array.from(document.querySelectorAll(selector), element => {
                    const r = element.getBoundingClientRect();
                    return {selector, x: r.x, y: r.y, width: r.width, height: r.height};
                  })),
                  overflow: document.documentElement.scrollWidth - window.innerWidth,
                  top: [document.querySelector('.topbar').scrollWidth, document.querySelector('.topbar').clientWidth],
                  live: [
                    document.querySelector('.live-bar').scrollWidth,
                    document.querySelector('.live-bar').clientWidth,
                    document.querySelector('.live-bar').scrollHeight,
                    document.querySelector('.live-bar').clientHeight
                  ]
                })""", stable_selectors)
                page.locator('[data-lang="ja"]').click()
                page.wait_for_timeout(50)
                japanese = page.evaluate("""selectors => ({
                  boxes: selectors.flatMap(selector => Array.from(document.querySelectorAll(selector), element => {
                    const r = element.getBoundingClientRect();
                    return {selector, x: r.x, y: r.y, width: r.width, height: r.height};
                  })),
                  overflow: document.documentElement.scrollWidth - window.innerWidth,
                  top: [document.querySelector('.topbar').scrollWidth, document.querySelector('.topbar').clientWidth],
                  live: [
                    document.querySelector('.live-bar').scrollWidth,
                    document.querySelector('.live-bar').clientWidth,
                    document.querySelector('.live-bar').scrollHeight,
                    document.querySelector('.live-bar').clientHeight
                  ]
                })""", stable_selectors)
                assert len(english["boxes"]) == len(japanese["boxes"]), (width, height, english, japanese)
                for en_box, ja_box in zip(english["boxes"], japanese["boxes"]):
                    for dimension in ("x", "y", "width", "height"):
                        assert abs(en_box[dimension] - ja_box[dimension]) <= 1, (width, height, en_box, ja_box)
                for language, sizes in (("en", english), ("ja", japanese)):
                    assert sizes["overflow"] <= 0, (language, width, height, sizes)
                    assert sizes["top"][0] <= sizes["top"][1], (language, width, height, sizes)
                    assert sizes["live"][0] <= sizes["live"][1], (language, width, height, sizes)
                    assert sizes["live"][2] <= sizes["live"][3], (language, width, height, sizes)

            page.set_viewport_size({"width": 1440, "height": 900})
            for language, expected_freeze, expected_resume in (
                ("en", "Freeze", "Resume"),
                ("ja", "一時停止", "再開"),
            ):
                page.locator(f'[data-lang="{language}"]').click()
                for expected_label in (expected_resume, expected_freeze):
                    before = page.evaluate("""() => ["#motionFreeze", ".route-control", "#liveReload"].map(selector => {
                      const r = document.querySelector(selector).getBoundingClientRect();
                      return {x: r.x, y: r.y, width: r.width, height: r.height};
                    })""")
                    page.locator("#motionFreeze").click()
                    page.wait_for_function(
                        "expected => document.querySelector('#motionFreeze').innerText.startsWith(expected)",
                        arg=expected_label,
                    )
                    after = page.evaluate("""() => ["#motionFreeze", ".route-control", "#liveReload"].map(selector => {
                      const r = document.querySelector(selector).getBoundingClientRect();
                      return {x: r.x, y: r.y, width: r.width, height: r.height};
                    })""")
                    for before_box, after_box in zip(before, after):
                        for dimension in ("x", "y", "width", "height"):
                            assert abs(before_box[dimension] - after_box[dimension]) <= 1, (language, expected_label, before_box, after_box)
                assert page.locator("#motionFreeze").inner_text().startswith(expected_freeze)
            assert not errors, errors
            print("R6 PASS: EN/JA control bounds, Freeze/Resume bounds, no horizontal overflow across all six viewports; 0 browser errors")
            page.close()

            proc, url, output = start_studio(["--dir", "examples/demo"])
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            errors = attach_error_checks(page)
            try:
                page.goto(url, wait_until="load")
                page.locator("#shot").wait_for(state="visible")
                page.wait_for_function("() => document.querySelector('#shot').naturalWidth > 0")
                assert page.locator("#liveBar").is_hidden()
                click_image_element(page)
                markdown = export_markdown(page)
                assert "Annotated image:" in markdown
                assert "- Crop:" in markdown
                assert not errors, errors
                print("R6 PASS: existing PNG + elements.json snapping, PNG baking, and crop export")
            finally:
                page.close()
                stop_studio(proc, output)
        finally:
            if not page.is_closed():
                page.close()
            if static_path.exists():
                static_path.unlink()
        browser.close()


if __name__ == "__main__":
    run_e2e()
