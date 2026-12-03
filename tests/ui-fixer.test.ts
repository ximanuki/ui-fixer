import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { deflateSync } from "node:zlib";
import {
  assertSafeName,
  containedPath,
  imageSize,
  openBrowserCommand,
  parseArgs,
  PathError,
  renderIndex,
  type RunningServer,
  startServer,
  UsageError,
  VERSION,
} from "../src/cli.ts";
import { captureWithElements, clampFrame, extractDomElements, mapDomElement } from "../adapters/playwright-elements.mjs";
import { buildMarkdown, getTags, KIND_LABELS } from "../public/format.js";

const SCRIPT = join(import.meta.dir, "../src/cli.ts");

// ---------------------------------------------------------------- fixtures

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 0);
  return Buffer.concat([head, data, crc]);
}

/** A solid-color RGB PNG. */
function makePng(width: number, height: number, rgb: [number, number, number] = [20, 24, 23]): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) row.set(rgb, 1 + x * 3);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", new Uint8Array()),
  ]);
}

const pngDataUrl = (w: number, h: number) => `data:image/png;base64,${makePng(w, h).toString("base64")}`;

let root: string;
let dir: string;
let out: string;
let outside: string;
let server: RunningServer;
let linkCreated = false;

function trySymlinkFile(target: string, link: string): boolean {
  try {
    symlinkSync(target, link, "file");
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (process.platform === "win32" && (code === "EPERM" || code === "EACCES")) {
      return false;
    }
    throw error;
  }
}

beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "ui-fixer-test-")));
  dir = join(root, "shots");
  out = join(root, "session");
  outside = join(root, "outside");
  mkdirSync(dir);
  mkdirSync(outside);
  writeFileSync(join(dir, "01_main.png"), makePng(120, 80));
  writeFileSync(
    join(dir, "01_main.elements.json"),
    JSON.stringify({
      version: 1,
      image: "01_main.png",
      scale: 2,
      width: 120,
      height: 80,
      elements: [
        { id: "e1", role: "AXButton", label: "Send", identifier: "send", frame: [10, 20, 30, 12] },
        { id: "e2", role: "AXStaticText", frame: "broken" },
      ],
    }),
  );
  writeFileSync(join(dir, "02_plain.png"), makePng(64, 48));
  writeFileSync(join(dir, "notes.txt"), "not an image");
  writeFileSync(join(outside, "secret.png"), makePng(10, 10));
  linkCreated = trySymlinkFile(join(outside, "secret.png"), join(dir, "03_link.png"));
  // A previous session, to check that reloads restore it.
  mkdirSync(out, { recursive: true });
  writeFileSync(
    join(out, "feedback.json"),
    JSON.stringify({
      version: 1,
      createdAt: "2026-01-01T00:00:00.000Z",
      annotations: [{ id: "a1", n: 1, screenId: "dir:02_plain.png", kind: "pin", rect: [5, 6, 0, 0], comment: "old" }],
    }),
  );
  server = startServer({ dir, out, title: "Test Fixer", port: 0, open: false, buildStatic: null, lang: "en", langExplicit: false });
});

afterAll(() => {
  server?.stop();
  rmSync(root, { recursive: true, force: true });
});

function post(path: string, body: unknown, token: string | null = server.token, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", ...extra };
  if (token !== null) headers["x-ui-fixer-token"] = token;
  return fetch(new URL(path, server.url), { method: "POST", headers, body: JSON.stringify(body) });
}

/** fetch() normalizes `..`, so traversal attempts go through a raw socket request. */
async function rawGet(path: string): Promise<number> {
  const { port } = server;
  return await new Promise<number>((resolve, reject) => {
    let data = "";
    Bun.connect({
      hostname: "127.0.0.1",
      port,
      socket: {
        open(socket) {
          socket.write(`GET ${path} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`);
        },
        data(_socket, chunk) {
          data += chunk.toString();
        },
        close() {
          const match = /^HTTP\/1\.1 (\d{3})/.exec(data);
          match ? resolve(Number(match[1])) : reject(new Error(`no status in ${data.slice(0, 80)}`));
        },
        error(_socket, error) {
          reject(error);
        },
      },
    });
  });
}

// ---------------------------------------------------------------- tests

describe("arguments", () => {
  test("defaults", () => {
    const options = parseArgs(["--dir", "/tmp/shots"]);
    expect(options.dir).toBe(resolve("/tmp/shots"));
    expect(options.out).toBe(join(resolve("/tmp/shots"), ".ui-fixer-session"));
    expect(options.title).toBe("UI Fixer");
    expect(options.port).toBe(0);
    expect(options.open).toBeNull();
    expect(options.buildStatic).toBeNull();
    expect(options.lang).toBe("en");
    expect(options.langExplicit).toBe(false);
  });

  test("all flags", () => {
    const options = parseArgs(["--dir", "a", "--out", "/tmp/o", "--title", "Fixer", "--port", "4100", "--no-open", "--build-static", "/tmp/x.html"]);
    expect(options.out).toBe(resolve("/tmp/o"));
    expect(options.title).toBe("Fixer");
    expect(options.port).toBe(4100);
    expect(options.open).toBe(false);
    expect(options.buildStatic).toBe(resolve("/tmp/x.html"));
    expect(parseArgs(["./shots"]).dir).toBe(join(process.cwd(), "shots"));
    expect(parseArgs(["--dir", "a", "--lang", "ja"]).lang).toBe("ja");
    expect(parseArgs(["--lang", "en", "a"]).langExplicit).toBe(true);
  });

  test("rejects bad input", () => {
    expect(() => parseArgs([])).toThrow(UsageError);
    expect(() => parseArgs(["--dir"])).toThrow(UsageError);
    expect(() => parseArgs(["--dir", "a", "--port", "70000"])).toThrow(UsageError);
    expect(() => parseArgs(["--dir", "a", "--bogus"])).toThrow(UsageError);
    expect(() => parseArgs(["a", "b"])).toThrow(UsageError);
    expect(() => parseArgs(["a", "--dir", "b"])).toThrow(UsageError);
    expect(() => parseArgs(["--dir", "a", "--lang", "fr"])).toThrow(UsageError);
    expect(parseArgs(["--version"]).version).toBe(true);
    expect(parseArgs(["-v"]).version).toBe(true);
    expect(VERSION).toBe("0.1.0");
  });
});

describe("bilingual formatter", () => {
  const screens = [{ id: "dir:home.png", name: "home.png", width: 100, height: 50 }];
  const annotations = [
    { id: "a1", n: 1, screenId: "dir:home.png", kind: "element", rect: [10, 5, 20, 10], element: { role: "button", label: "Save" }, tags: ["Layout / Spacing"], comment: "Align the edge" },
  ];

  test("defaults to English and supports Japanese labels", () => {
    const english = buildMarkdown({ title: "Dashboard", createdAt: "2026-01-01", screens, annotations });
    expect(english).toContain("# UI Fixer Instructions");
    expect(english).toContain("Target: Dashboard");
    expect(english).toContain("Annotations: 1 across 1 screen(s)");
    expect(english).toContain("Coordinates: top-left image pixels [x, y, w, h] and % [x, y, w, h]");
    expect(english).toContain('### #1 Element — button "Save"');
    expect(english).toContain("- Bounds: [10, 5, 20, 10] px");
    expect(english).toContain("- Intent: Layout / Spacing");
    expect(english).toContain("- Note:\n  > Align the edge");
    expect(english).not.toContain("  > (no note)");

    const japanese = buildMarkdown({ lang: "ja", title: "Dashboard", screens, annotations: [{ ...annotations[0], comment: "" }] });
    expect(japanese).toContain("【UI Fixer 修正指示】");
    expect(japanese).toContain("対象: Dashboard");
    expect(japanese).toContain("### #1 要素 — button「Save」");
    expect(japanese).toContain("- 座標: [10, 5, 20, 10] px");
    expect(japanese).toContain("- 要素: role=button / label=Save");
    expect(japanese).toContain("- 意図: Layout / Spacing");
    expect(japanese).toContain("- コメント:\n  > （コメントなし）");
  });

  test("exposes the requested intent tags and bilingual kinds", () => {
    expect(getTags("en")).toEqual(["Layout / Spacing", "Size", "Color / Style", "Copy / Text", "Visual Asset", "Remove"]);
    expect(getTags("ja")).toEqual(["位置・余白", "サイズ", "色・質感", "文言変更", "画像・素材", "削除"]);
    expect(KIND_LABELS.en).toEqual({ element: "Element", pin: "Pin", rect: "Rectangle", square: "Square" });
    expect(KIND_LABELS.ja).toEqual({ element: "要素", pin: "ピン", rect: "矩形", square: "正方形" });
  });
});

describe("cross-platform", () => {
  test("selects the OS browser launcher command", () => {
    const url = "http://127.0.0.1:4100/";
    expect(openBrowserCommand("darwin", url)).toEqual(["open", url]);
    expect(openBrowserCommand("linux", url)).toEqual(["xdg-open", url]);
    expect(openBrowserCommand("win32", url)).toEqual(["cmd", "/c", "start", "", url]);
    expect(openBrowserCommand("freebsd" as NodeJS.Platform, url)).toBeNull();
  });
});

describe("path containment", () => {
  test("rejects traversal and absolute names", () => {
    for (const name of ["..", "../x.png", "a/b.png", "a\\b.png", "C:foo.png", "foo.png:stream", "/etc/passwd", ".hidden.png", "x\0.png", ""]) {
      expect(() => assertSafeName(name)).toThrow();
    }
    expect(assertSafeName("01_main.png")).toBe("01_main.png");
  });

  test("rejects symlinks that leave the directory", () => {
    if (linkCreated) expect(() => containedPath(dir, "03_link.png", true)).toThrow("escapes");
    expect(containedPath(dir, "01_main.png", true)).toEndWith("01_main.png");
  });

  test("rejects dangling symlinks when resolving a write path", () => {
    const targetLink = join(out, "dangling.json");
    if (!trySymlinkFile(join(outside, "missing.png"), targetLink)) return;
    try {
      let thrown: unknown;
      try {
        containedPath(out, "dangling.json", false);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(PathError);
      expect((thrown as PathError).status).toBe(403);
    } finally {
      rmSync(targetLink);
    }
  });
});

describe("image sizes", () => {
  test("png, jpeg and webp headers", () => {
    expect(imageSize(makePng(321, 123))).toEqual({ width: 321, height: 123 });
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x2c, 0x02, 0x58, 0x03]);
    expect(imageSize(jpeg)).toEqual({ width: 600, height: 300 });
    const webp = new Uint8Array(30);
    webp.set(Buffer.from("RIFF"), 0);
    webp.set(Buffer.from("WEBPVP8X"), 8);
    webp.set([0x3f, 0x01, 0x00, 0xc7, 0x00, 0x00], 24); // 320 x 200
    expect(imageSize(webp)).toEqual({ width: 320, height: 200 });
    expect(imageSize(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe("server", () => {
  test("binds to 127.0.0.1 only", () => {
    expect(server.url).toStartWith("http://127.0.0.1:");
    expect(server.port).toBeGreaterThan(0);
  });

  test("GET / injects the config and token", async () => {
    const res = await fetch(server.url);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toContain("default-src 'self'");
    const html = await res.text();
    expect(html).toContain("window.__UI_FIXER__");
    expect(html).toContain(server.token);
    expect(html).toContain('"storageKey":"ui-fixer:session:');
    expect(html).not.toContain(out);
    expect(html).toContain("<title>Test Fixer</title>");
    expect(html).toContain('src="app.js"');
    const faviconRes = await fetch(new URL("/favicon.ico", server.url));
    expect(faviconRes.status).toBe(204);
    for (const asset of ["app.js", "style.css", "format.js"]) {
      const assetRes = await fetch(new URL(asset, server.url));
      expect(assetRes.status).toBe(200);
    }
  });

  test("rejects foreign Host headers", async () => {
    const res = await fetch(new URL("/api/screens", server.url), { headers: { host: "evil.example" } });
    expect(res.status).toBe(403);
  });

  test("GET /api/screens pairs images with elements and restores the session", async () => {
    const res = await fetch(new URL("/api/screens", server.url));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.title).toBe("Test Fixer");
    const names = data.screens.map((s: { name: string }) => s.name);
    expect(names).toEqual(["01_main.png", "02_plain.png"]);
    const main = data.screens[0];
    expect(main.id).toBe("dir:01_main.png");
    expect(main.width).toBe(120);
    expect(main.height).toBe(80);
    expect(main.elements.elements).toHaveLength(1);
    expect(main.elements.elements[0]).toMatchObject({ role: "AXButton", label: "Send", frame: [10, 20, 30, 12] });
    expect(data.screens[1].elements).toBeNull();
    expect(data.session.annotations[0].comment).toBe("old");
  });

  test("GET /api/image serves images and refuses traversal", async () => {
    const ok = await fetch(new URL("/api/image/dir/01_main.png", server.url));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await ok.arrayBuffer()).length).toBe(makePng(120, 80).length);

    expect((await fetch(new URL("/api/image/etc/01_main.png", server.url))).status).toBe(400);
    expect((await fetch(new URL("/api/image/dir/notes.txt", server.url))).status).toBe(400);
    expect((await fetch(new URL("/api/image/dir/missing.png", server.url))).status).toBe(404);
    if (linkCreated) expect((await fetch(new URL("/api/image/dir/03_link.png", server.url))).status).toBe(403);
    expect((await fetch(new URL("/api/image/dir/..%2Foutside%2Fsecret.png", server.url))).status).toBe(400);
    expect((await fetch(new URL("/api/image/dir/%2Fetc%2Fhosts.png", server.url))).status).toBe(400);
    expect((await fetch(new URL("/api/image/dir/..%2F..%2Fsession%2Ffeedback.json", server.url))).status).toBe(400);
    expect(await rawGet("/api/image/dir/../../outside/secret.png")).toBeGreaterThanOrEqual(400);
    expect(await rawGet("/api/image/upload/..%2f..%2fshots%2f01_main.png")).toBe(400);
  });

  test("POST requires the CSRF token", async () => {
    const body = { name: "x.png", dataUrl: pngDataUrl(4, 4) };
    expect((await post("/api/upload", body, null)).status).toBe(403);
    expect((await post("/api/upload", body, "wrong")).status).toBe(403);
    expect((await post("/api/export", { annotations: [] }, null)).status).toBe(403);
    expect((await post("/api/upload", body, server.token, { origin: "http://evil.example" })).status).toBe(403);
  });

  test("POST /api/upload stores the image and returns a screen", async () => {
    const res = await post("/api/upload", { name: "../../evil name.png", dataUrl: pngDataUrl(40, 30) });
    expect(res.status).toBe(200);
    const { screen } = await res.json();
    expect(screen.source).toBe("upload");
    expect(screen.width).toBe(40);
    expect(screen.height).toBe(30);
    expect(screen.name).not.toContain("/");
    expect(screen.name).not.toContain("..");
    expect(existsSync(join(out, "uploads", screen.name))).toBe(true);
    const image = await fetch(new URL(screen.url, server.url));
    expect(image.status).toBe(200);

    const listed = await (await fetch(new URL("/api/screens", server.url))).json();
    expect(listed.screens.some((s: { id: string }) => s.id === screen.id)).toBe(true);

    expect((await post("/api/upload", { name: "x.png", dataUrl: "data:text/html;base64,PGgxPg==" })).status).toBe(400);
    expect((await post("/api/upload", { name: "x.png", dataUrl: `data:image/png;base64,${Buffer.from("not a png").toString("base64")}` })).status).toBe(400);
    const tooBig = `data:image/png;base64,${"A".repeat(Math.ceil((21 * 1024 * 1024 * 4) / 3))}`;
    expect((await post("/api/upload", { name: "big.png", dataUrl: tooBig })).status).toBe(400);
  });

  test("POST /api/export writes feedback.json, feedback.md, annotated PNGs and crops", async () => {
    const annotations = [
      {
        id: "a1",
        n: 1,
        screenId: "dir:01_main.png",
        kind: "element",
        rect: [10, 20, 30, 12],
        element: { role: "AXButton", label: "Send", identifier: "send" },
      tags: ["位置・余白"],
        comment: "右へ 8px\n余白を揃える",
      },
      { id: "a2", n: 2, screenId: "dir:01_main.png", kind: "square", rect: [60, 10, 40, 40], tags: [], comment: "" },
      { id: "a3", n: 3, screenId: "dir:02_plain.png", kind: "pin", rect: [32, 24, 0, 0], tags: ["削除"], comment: "消す" },
      { id: "a4", n: 4, screenId: "dir:02_plain.png", kind: "rect", rect: [0, 0, 16, 8], tags: [], comment: "色" },
    ];
    const res = await post("/api/export", {
      lang: "ja",
      annotations,
      images: { "dir:01_main.png": pngDataUrl(120, 80), "dir:02_plain.png": pngDataUrl(64, 48), "dir:../../x": pngDataUrl(2, 2) },
      crops: { a1: pngDataUrl(50, 30), a3: pngDataUrl(20, 20), "../../escape": pngDataUrl(2, 2) },
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.files.json).toBe(join(out, "feedback.json"));
    expect(data.files.markdown).toBe(join(out, "feedback.md"));

    const md = readFileSync(join(out, "feedback.md"), "utf8");
    expect(md).toBe(data.markdown);
    expect(md).toStartWith("【UI Fixer 修正指示】");
    expect(md).toContain("## 01_main.png (120 × 80 px)");
    expect(md).toContain("### #1 要素 — AXButton「Send」");
    expect(md).toContain("[10, 20, 30, 12] px / [8.33%, 25%, 25%, 15%]");
    expect(md).toContain("- 要素: role=AXButton / label=Send / identifier=send");
    expect(md).toContain("- 意図: 位置・余白");
    expect(md).toContain("  > 右へ 8px\n  > 余白を揃える");
    expect(md).toContain("### #2 正方形");
    expect(md).toContain("### #3 ピン");
    expect(md).toContain("(32, 24) px / (50%, 50%)");
    expect(md).toContain("### #4 矩形");
    expect(md).toContain(`焼き込み画像: ${join(out, "annotated", "01_main_annotated.png")}`);
    expect(md).toContain(`クロップ: ${join(out, "crops", "a1.png")}`);

    const json = JSON.parse(readFileSync(join(out, "feedback.json"), "utf8"));
    expect(json.annotations).toHaveLength(4);
    expect(json.annotations[0].element.label).toBe("Send");
    expect(json.lang).toBe("ja");

    for (const file of ["annotated/01_main_annotated.png", "annotated/02_plain_annotated.png", "crops/a1.png", "crops/a3.png"]) {
      const path = join(out, file);
      expect(existsSync(path)).toBe(true);
      expect(statSync(path).size).toBeGreaterThan(0);
      expect(imageSize(readFileSync(path))).not.toBeNull();
    }
    // Unknown screens and annotation ids are ignored, never written outside.
    expect(existsSync(join(out, "crops", "escape.png"))).toBe(false);
    expect(existsSync(join(root, "escape.png"))).toBe(false);

    // The next load restores what was exported.
    const listed = await (await fetch(new URL("/api/screens", server.url))).json();
    expect(listed.session.annotations).toHaveLength(4);
  });

  test("POST /api/export validates its input", async () => {
    expect((await post("/api/export", { annotations: "nope" })).status).toBe(400);
    expect((await post("/api/export", { annotations: [{ screenId: "x", kind: "bogus", rect: [0, 0, 1, 1] }] })).status).toBe(400);
    expect((await post("/api/export", { annotations: [{ screenId: "x", kind: "rect", rect: [0, 0, "1", 1] }] })).status).toBe(400);
    const badJson = await fetch(new URL("/api/export", server.url), {
      method: "POST",
      headers: { "x-ui-fixer-token": server.token, "content-type": "application/json" },
      body: "{",
    });
    expect(badJson.status).toBe(400);
    expect((await post("/api/export", { annotations: [], lang: "fr" })).status).toBe(400);
  });

  test("POST /api/export defaults to the configured English language", async () => {
    const result = await post("/api/export", {
      annotations: [{ id: "en1", n: 1, screenId: "dir:01_main.png", kind: "pin", rect: [4, 6, 0, 0], comment: "" }],
    });
    expect(result.status).toBe(200);
    const data = await result.json();
    expect(data.markdown).toContain("# UI Fixer Instructions");
    expect(data.markdown).toContain("### #1 Pin");
    expect(data.markdown).toContain("  > (no note)");
    expect(JSON.parse(readFileSync(join(out, "feedback.json"), "utf8")).lang).toBe("en");
  });
});

describe("Playwright elements adapter", () => {
  test("clamps bounds and maps CSS pixels to screenshot pixels", () => {
    expect(clampFrame([-10, 5, 40, 30], 100, 50)).toEqual([0, 5, 30, 30]);
    expect(clampFrame([110, 0, 10, 10], 100, 50)).toBeNull();
    expect(clampFrame([0, 0, Number.NaN, 1], 100, 50)).toBeNull();
    expect(
      mapDomElement(
        { id: "save", role: "button", label: "Save", rect: [-5, 3, 20, 10] },
        { width: 200, height: 100, cssWidth: 100, cssHeight: 50 },
      ),
    ).toEqual({ id: "save", role: "button", label: "Save", frame: [0, 6, 30, 20] });
    expect(mapDomElement({ role: "button", label: "Tiny", rect: [1, 1, 0.5, 4] }, { width: 100, height: 50 })).toBeNull();
    expect(mapDomElement({ role: "button", rect: [1, 1, 8, 8] }, { width: 100, height: 50 })).toBeNull();
  });

  test("extracts visible elements and writes a version 1 companion document", async () => {
    const element = { id: "save", role: "button", label: "Save", rect: [10, 8, 40, 20], visible: true };
    const page = {
      async screenshot({ path }: { path: string }) {
        const image = Buffer.alloc(24);
        image.set([0x89, 0x50, 0x4e, 0x47], 0);
        image.writeUInt32BE(200, 16);
        image.writeUInt32BE(100, 20);
        writeFileSync(path, image);
        return image;
      },
      async evaluate(_callback: unknown, argument: unknown) {
        if (typeof argument === "boolean") {
          return { cssWidth: 100, cssHeight: 50, deviceScaleFactor: 2 };
        }
        return {
          cssWidth: 100,
          cssHeight: 50,
          deviceScaleFactor: 2,
          elements: [element, { ...element, id: "hidden", visible: false }],
        };
      },
    };
    const path = join(root, "adapter-shot.png");
    const captured = await captureWithElements(page as never, path, { fullPage: true });
    expect(captured.elementsPath).toBe(join(root, "adapter-shot.elements.json"));
    const json = JSON.parse(readFileSync(captured.elementsPath, "utf8"));
    expect(json).toMatchObject({
      version: 1,
      image: "adapter-shot.png",
      width: 200,
      height: 100,
      scale: 2,
      elements: [{ id: "save", role: "button", label: "Save", frame: [20, 16, 80, 40] }],
    });
    const extracted = await extractDomElements(
      {
        async evaluate() {
          return { cssWidth: 100, cssHeight: 50, deviceScaleFactor: 2, elements: [element] };
        },
      } as never,
      { width: 200, height: 100 },
    );
    expect(extracted.elements[0].frame).toEqual([20, 16, 80, 40]);
  });
});

describe("--build-static", () => {
  test("preserves replacement patterns in title and elements in live and static HTML", async () => {
    const patterns = ["$'", "$`", "$&", "$$"].join("|");
    const title = `Fixer ${patterns}`;
    const escapedTitle = title.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
    const label = `Label ${patterns}`;
    const value = `Value ${patterns}`;
    const config = {
      mode: "server",
      title,
      token: "test-token",
      screens: [{ elements: { elements: [{ label, value, frame: [1, 2, 3, 4] }] } }],
    };
    const liveHtml = renderIndex(config, "test-nonce", false);

    function expectSafeRenderedHtml(html: string, marker: string, expectedConfig: Record<string, unknown>) {
      expect(html.match(/<title>/g)).toHaveLength(1);
      expect(html).toContain(`<title>${escapedTitle}</title>`);
      expect(html.match(/<script\b/g)).toHaveLength(3);
      expect(html.match(/<\/script>/g)).toHaveLength(3);
      expect(html.match(/<\/body>/g)).toHaveLength(1);
      expect(html.match(/<\/html>/g)).toHaveLength(1);
      const start = html.indexOf(marker);
      expect(start).toBeGreaterThanOrEqual(0);
      const valueStart = start + marker.length;
      const end = html.indexOf(";</script>", valueStart);
      expect(end).toBeGreaterThan(valueStart);
      expect(JSON.parse(html.slice(valueStart, end))).toEqual(expectedConfig);
    }

    expectSafeRenderedHtml(liveHtml, '<script nonce="test-nonce">window.__UI_FIXER__ = ', config);

    const staticDir = join(root, "patterns");
    mkdirSync(staticDir);
    writeFileSync(join(staticDir, "01_patterns.png"), makePng(8, 8));
    writeFileSync(
      join(staticDir, "01_patterns.elements.json"),
      JSON.stringify({
        version: 1,
        elements: [{ label, value, frame: [1, 2, 3, 4] }],
      }),
    );
    const target = join(root, "patterns.html");
    const proc = Bun.spawn(
      [process.execPath, "run", SCRIPT, "--dir", staticDir, "--title", title, "--build-static", target],
      { stdout: "pipe", stderr: "pipe" },
    );
    expect(await proc.exited).toBe(0);
    const staticHtml = readFileSync(target, "utf8");
    const staticConfig = JSON.parse(
      staticHtml.slice(
        staticHtml.indexOf('<script>window.__UI_FIXER__ = ') + '<script>window.__UI_FIXER__ = '.length,
        staticHtml.indexOf(";</script>", staticHtml.indexOf('<script>window.__UI_FIXER__ = ')),
      ),
    );
    expect(staticConfig.title).toBe(title);
    expect(staticConfig.screens[0].elements.elements[0]).toMatchObject({ label, value });
    expectSafeRenderedHtml(staticHtml, "<script>window.__UI_FIXER__ = ", staticConfig);
  });

  test("writes a self-contained HTML file", async () => {
    const target = join(root, "static", "fixer.html");
    const proc = Bun.spawn([process.execPath, "run", SCRIPT, "--dir", dir, "--title", "Static <Fixer>", "--build-static", target], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const code = await proc.exited;
    expect(code).toBe(0);
    const html = readFileSync(target, "utf8");
    expect(html).toContain('"mode":"static"');
    expect(html).toContain("data:image/png;base64,");
    expect(html).toContain("01_main.elements.json".replace(".elements.json", "")); // stem
    expect(html).toContain('"label":"Send"');
    expect(html).toContain("<title>Static &#60;Fixer&#62;</title>");
    expect(html).not.toContain('src="app.js"');
    expect(html).not.toContain('href="style.css"');
    expect(html).toContain("UIFixerFormat");
    expect(html).toContain("--accent");
    // The symlinked file outside --dir is not embedded.
    if (linkCreated) expect(html).not.toContain(makePng(10, 10).toString("base64"));
    // Config JSON cannot close the script element or leak local directory paths.
    expect(html).not.toContain("Static <Fixer>");
    expect(html).not.toContain(dir);
    expect(html).toContain('"storageKey":"ui-fixer:static:');
  });

  test("handles an empty screenshots directory cleanly", async () => {
    const emptyDir = join(root, "empty-shots");
    const emptyOut = join(root, "empty-session");
    mkdirSync(emptyDir, { recursive: true });
    const emptyServer = startServer({
      dir: emptyDir,
      out: emptyOut,
      title: "Empty",
      port: 0,
      open: false,
      buildStatic: null,
      lang: "en",
      langExplicit: false,
    });
    try {
      const res = await fetch(new URL("/api/screens", emptyServer.url));
      expect(res.status).toBe(200);
      expect((await res.json()).screens).toEqual([]);
    } finally {
      emptyServer.stop();
    }
    const target = join(root, "empty-static.html");
    const proc = Bun.spawn([process.execPath, "run", SCRIPT, "--dir", emptyDir, "--build-static", target], {
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(await proc.exited).toBe(0);
    expect(readFileSync(target, "utf8")).toContain('"screens":[]');
  });

  test("exits non-zero without --dir", async () => {
    const proc = Bun.spawn([process.execPath, "run", SCRIPT, "--build-static", join(root, "x.html")], { stdout: "pipe", stderr: "pipe" });
    expect(await proc.exited).toBe(2);
  });
});

describe("version flags", () => {
  test("prints the package version and exits successfully", async () => {
    for (const flag of ["--version", "-v"]) {
      const proc = Bun.spawn([process.execPath, "run", SCRIPT, flag], { stdout: "pipe", stderr: "pipe" });
      const output = await new Response(proc.stdout).text();
      expect(await proc.exited).toBe(0);
      expect(output.trim()).toBe("ui-fixer 0.1.0");
    }
  });
});

describe("static assets", () => {
  test("include the responsive viewport, pan tool, tablet fit, favicon, and mobile drawer controls", () => {
    const html = readFileSync(join(import.meta.dir, "../public/index.html"), "utf8");
    const css = readFileSync(join(import.meta.dir, "../public/style.css"), "utf8");
    expect(html).toContain('name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"');
    expect(html).toContain('rel="icon"');
    expect(html).toContain('id="tabletFit"');
    expect(html).toContain('data-tool="pan"');
    expect(html).toContain('data-drawer-open="screens"');
    expect(html).toContain('data-drawer-open="notes"');
    expect(css).toContain("height: 100dvh");
    expect(css).toContain("@media (min-width: 721px) and (max-width: 1024px)");
    expect(css).toContain("@media (max-width: 720px)");
    for (const edge of ["top", "bottom", "left", "right"]) {
      expect(css).toContain(`env(safe-area-inset-${edge})`);
    }
    expect(css).toContain("#popText");
    expect(css).toContain(".modal textarea");
    expect(css).toContain("font-size: 16px");
    expect(css).toContain("@media (pointer: coarse), (max-width: 720px)");
    expect(css).toContain(".popover kbd");
    expect(css).toContain(".icon-btn.drawer-close");
    expect(css).toContain(".icon-btn.tablet-fit");
    expect(css).toContain("@media (max-height: 500px)");
    expect(css).toContain("@media (max-width: 720px) and (max-height: 500px)");
    if (process.platform !== "win32") {
      expect((statSync(SCRIPT).mode & 0o111) !== 0).toBe(true);
    }
  });

  test("parse cleanly as browser/adapter JavaScript with Bun.Transpiler", () => {
    const transpiler = new Bun.Transpiler({ loader: "js" });
    for (const rel of ["../public/app.js", "../public/format.js", "../adapters/playwright-elements.mjs"]) {
      const code = readFileSync(join(import.meta.dir, rel), "utf8");
      expect(() => transpiler.transformSync(code)).not.toThrow();
    }
    expect(() => transpiler.transformSync("function broken( {")).toThrow();
  });

  test("contain no emoji", () => {
    const emoji = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u{1F3FB}-\u{1F3FF}\uFE0F]/u;
    const trackedFiles = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
      .split("\0")
      .filter(Boolean)
      .filter((file) => /\.(?:md|html|css|js|ts|mjs|json|ya?ml|toml|txt|sh|svg|xml|lock)$/i.test(file) || /(?:^|\/)(?:LICENSE|Makefile|\.gitignore|\.npmignore|\.editorconfig)$/.test(file));
    for (const file of trackedFiles) {
      const text = readFileSync(resolve(import.meta.dir, "..", file), "utf8");
      expect(emoji.test(text)).toBe(false);
    }
  });
});
