import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { deflateSync } from "node:zlib";
import {
  assertSafeName,
  buildStatic,
  containedPath,
  containedSubpath,
  imageSize,
  openBrowserCommand,
  parseArgs,
  PathError,
  renderIndex,
  type RunningServer,
  adjustPreviewCsp,
  injectIntoHtml,
  isSupportedNode,
  nextRoundNumber,
  parseRequestHead,
  rewriteUpgradeHead,
  startServer,
  UsageError,
  validateLoopbackUrl,
  VERSION,
} from "../src/cli.mjs";
import { captureWithElements, clampFrame, extractDomElements, mapDomElement } from "../adapters/playwright-elements.mjs";
import { buildMarkdown, getTags, KIND_LABELS } from "../public/format.js";

const SCRIPT = join(import.meta.dir, "../src/cli.mjs");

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

beforeAll(async () => {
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
  server = await startServer({ dir, out, title: "Test Fixer", port: 0, open: false, buildStatic: null, lang: "en", langExplicit: false });
});

afterAll(async () => {
  await server?.stop();
  rmSync(root, { recursive: true, force: true });
});

function post(path: string, body: unknown, token: string | null = server.token, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", ...extra };
  if (token !== null) headers["x-ui-fixer-token"] = token;
  return fetch(new URL(path, server.url), { method: "POST", headers, body: JSON.stringify(body) });
}

/** fetch() normalizes `..`, so traversal attempts go through a raw socket request. */
async function rawRequest(port: number, path: string): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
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
          resolve(data);
        },
        error(_socket, error) {
          reject(error);
        },
      },
    });
  });
}

async function rawGet(path: string): Promise<number> {
  const data = await rawRequest(server.port, path);
  const match = /^HTTP\/1\.1 (\d{3})/.exec(data);
  if (!match) throw new Error(`no status in ${data.slice(0, 80)}`);
  return Number(match[1]);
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

  test("parses HTML, URL, and viewport inputs", () => {
    expect(parseArgs(["--dir", "/tmp/shots"]).dir).toBe(resolve("/tmp/shots"));
    expect(parseArgs(["--html", "./page.html"]).html).toBe(resolve("./page.html"));
    expect(parseArgs(["./prototype.HTM"]).html).toBe(resolve("./prototype.HTM"));
    expect(parseArgs(["./prototype.html"]).out).toBe(join(process.cwd(), ".ui-fixer-session"));
    expect(parseArgs(["HTTP://localhost:3000/app"]).url).toBe("http://localhost:3000/app");
    expect(parseArgs(["--url", "http://[::1]:3000", "--viewport", "820x1180"]).viewport).toEqual({ width: 820, height: 1180 });
    expect(parseArgs(["--viewport", "240x4096", "--url", "http://127.0.0.1"]).viewport).toEqual({ width: 240, height: 4096 });
    for (const viewport of ["239x900", "1440x4097", "a×b", "800X"]) {
      expect(() => parseArgs(["--url", "http://localhost", "--viewport", viewport])).toThrow(UsageError);
    }
    expect(() => parseArgs(["--dir", "a", "b"])).toThrow(UsageError);
    expect(() => parseArgs(["--html", "a.html", "./b.html"])).toThrow(UsageError);
    expect(() => parseArgs(["--url", "http://localhost", "http://localhost:3000"])).toThrow(UsageError);
    expect(() => parseArgs(["--url", "http://localhost", "--build-static", "out.html"])).toThrow(UsageError);
    expect(() => parseArgs(["http://localhost:3000", "--build-static", "out.html"])).toThrow(UsageError);
    expect(parseArgs(["--url", "http://localhost:3000"]).out).toBe(join(process.cwd(), ".ui-fixer-session"));
  });

  test("validates loopback URLs strictly", () => {
    expect(validateLoopbackUrl("http://localhost:3000/a").hostname).toBe("localhost");
    expect(validateLoopbackUrl("https://127.0.0.1:8080").hostname).toBe("127.0.0.1");
    expect(validateLoopbackUrl("http://[::1]:3000").hostname).toBe("[::1]");
    for (const target of [
      "http://0.0.0.0",
      "http://127.0.0.2",
      "http://169.254.169.254",
      "http://192.168.1.1",
      "http://localhost.evil.com",
      "https://user:pass@localhost",
      "file://localhost/page",
      "https://example.com",
    ]) {
      expect(() => validateLoopbackUrl(target)).toThrow(UsageError);
    }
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
    expect(VERSION).toBe("0.2.0");
    expect(parseArgs(["--dir", "a", "--preview-port", "4101"]).previewPort).toBe(4101);
    expect(() => parseArgs(["--dir", "a", "--port", "4100", "--preview-port", "4100"])).toThrow(UsageError);
    expect(() => parseArgs(["--dir", "a", "--preview-port", "x"])).toThrow(UsageError);
  });

  test("invalid source paths exit cleanly with status 2", async () => {
    for (const args of [
      ["--dir", join(root, "missing-directory")],
      ["--html", root],
    ]) {
      const proc = Bun.spawn([process.execPath, "run", SCRIPT, ...args], { stdout: "pipe", stderr: "pipe" });
      expect(await proc.exited).toBe(2);
      expect(await new Response(proc.stderr).text()).toContain(args[0]);
    }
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
    expect(getTags("en")).toEqual(["Layout / Spacing", "Size", "Color / Style", "Copy / Text", "Visual Asset", "Remove", "Motion / Timing"]);
    expect(getTags("ja")).toEqual(["位置・余白", "サイズ", "色・質感", "文言変更", "画像・素材", "削除", "動き・モーション"]);
    expect(KIND_LABELS.en).toEqual({ element: "Element", pin: "Pin", rect: "Area", square: "Square" });
    expect(KIND_LABELS.ja).toEqual({ element: "要素", pin: "ピン", rect: "範囲選択", square: "正方形" });
  });

  test("formats interactive screen kind and live selector metadata", () => {
    const markdown = buildMarkdown({
      title: "Prototype",
      lang: "en",
      screens: [{ id: "html:demo", name: "demo.html", width: 820, height: 1180, kind: "html" }],
      annotations: [{
        id: "live1",
        n: 1,
        screenId: "html:demo",
        kind: "element",
        rect: [4, 8, 120, 32],
        element: { role: "button", tag: "button", label: "Save", selector: "button.save" },
        route: "/page2?tab=overview",
        viewport: "820x1180",
      }],
    });
    expect(markdown).toContain("## demo.html — Interactive HTML");
    expect(markdown).toContain("- Element: role=button / tag=button / label=Save");
    expect(markdown).toContain("- Selector: `button.save`");
    expect(markdown).toContain("- Route: /page2?tab=overview");
    expect(markdown).toContain("- Viewport: 820x1180");
    const japanese = buildMarkdown({
      lang: "ja",
      screens: [{ id: "url:live", name: "localhost", width: 390, height: 844, kind: "url" }],
      annotations: [{ id: "a1", n: 1, screenId: "url:live", kind: "pin", rect: [1, 2, 0, 0], route: "/home", viewport: "390x844" }],
    });
    expect(japanese).toContain("localhost — ライブ URL");
    expect(japanese).toContain("- ルート: /home");
    expect(japanese).toContain("- ビューポート: 390x844");
  });

  test("formats motion timing metadata in both languages", () => {
    const annotation = {
      id: "motion1",
      n: 1,
      screenId: "html:demo",
      kind: "element",
      rect: [4, 8, 120, 32],
      motion: "transform 380ms cubic-bezier(0.34, 1.45, 0.64, 1) running 42% · speed=0.25x · frozen",
      tags: ["Motion / Timing"],
      comment: "",
    };
    const screens = [{ id: "html:demo", name: "demo.html", width: 820, height: 1180, kind: "html" }];
    expect(buildMarkdown({ screens, annotations: [annotation] })).toContain("- Motion: transform 380ms");
    const japanese = buildMarkdown({
      lang: "ja",
      screens,
      annotations: [{ ...annotation, tags: ["動き・モーション"] }],
    });
    expect(japanese).toContain("- モーション: transform 380ms");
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

describe("repository hygiene", () => {
  test("tracked and untracked text deliverables contain no emoji", () => {
    const repository = resolve(import.meta.dir, "..");
    const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
      cwd: repository,
    })
      .toString("utf8")
      .split("\0")
      .filter(Boolean);
    for (const file of files) {
      const bytes = readFileSync(join(repository, file));
      if (bytes.includes(0) || !Buffer.from(bytes.toString("utf8"), "utf8").equals(bytes)) continue;
      expect(bytes.toString("utf8"), `${file} contains an emoji`).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  test("package dependencies remain empty and CLI remains executable", () => {
    const repository = resolve(import.meta.dir, "..");
    const packageJson = JSON.parse(readFileSync(join(repository, "package.json"), "utf8"));
    expect(packageJson.dependencies).toEqual({});
    expect(existsSync(join(repository, "src/cli.ts"))).toBe(false);
    expect(packageJson.type).toBe("module");
    expect(packageJson.version).toBe("0.2.0");
    expect(packageJson.bin["ui-fixer"]).toBe("./src/cli.mjs");
    expect(packageJson.engines).toEqual({ node: ">=22.18.0", bun: ">=1.1.0" });
    expect(Object.keys(packageJson.exports)).toEqual(expect.arrayContaining([".", "./format", "./adapters/playwright-elements"]));
    expect(readFileSync(SCRIPT, "utf8").replace(/\r\n/g, "\n").startsWith("#!/usr/bin/env node\n// @ts-check\n")).toBe(true);
    const indexEntry = execFileSync("git", ["ls-files", "-s", "src/cli.mjs"], { cwd: repository }).toString("utf8");
    expect(indexEntry.startsWith("100755 ")).toBe(true);
    if (process.platform !== "win32") {
      expect(statSync(SCRIPT).mode & 0o777).toBe(0o755);
    }
  });
});

describe("tool consolidation and terminology", () => {
  const repository = resolve(import.meta.dir, "..");
  const publicFiles = ["public/index.html", "public/app.js", "public/format.js", "public/style.css"];

  test("standalone Square tool button and S shortcut are removed", () => {
    const html = readFileSync(join(repository, "public/index.html"), "utf8");
    expect(html).not.toContain('data-tool="square"');
    const tools = [...html.matchAll(/data-tool="([a-z]+)"/g)].map((match) => match[1]);
    expect(new Set(tools)).toEqual(new Set(["smart", "pin", "rect", "pan"]));
    const app = readFileSync(join(repository, "public/app.js"), "utf8");
    expect(app).not.toContain('setTool("square")');
    expect(app).toContain("var square = e.shiftKey;");
    expect(app).toContain('a.kind === "square" || e.shiftKey');
  });

  test("retired Japanese terms are absent from public/ and README.ja.md", () => {
    for (const file of [...publicFiles, "README.ja.md"]) {
      const text = readFileSync(join(repository, file), "utf8");
      for (const term of ["吸着", "空中停止", "矩形"]) {
        expect(text.includes(term), `${file} still contains ${term}`).toBe(false);
      }
    }
  });

  test("legacy square annotations still export with Square labels", () => {
    const base = { title: "Legacy", screens: [{ id: "s", name: "s.png", width: 100, height: 100 }] };
    const annotations = [{ id: "a1", n: 1, screenId: "s", kind: "square", rect: [0, 0, 20, 20], tags: [], comment: "" }];
    expect(buildMarkdown({ ...base, lang: "en", annotations })).toContain("### #1 Square");
    expect(buildMarkdown({ ...base, lang: "ja", annotations })).toContain("### #1 正方形");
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

  test("contains nested paths and rejects traversal or escaping symlinks", () => {
    mkdirSync(join(dir, "assets"));
    writeFileSync(join(dir, "assets", "site.css"), "body{}");
    expect(containedSubpath(dir, "assets/site.css", true)).toBe(join(dir, "assets", "site.css"));
    for (const invalid of ["", "/etc/passwd", "../secret", "assets//site.css", "assets\\site.css", "assets/\0x"]) {
      expect(() => containedSubpath(dir, invalid, true)).toThrow();
    }
    if (linkCreated) {
      expect(() => containedSubpath(dir, "03_link.png", true)).toThrow("escapes");
    }
    const dangling = join(dir, "dangling-local.txt");
    if (trySymlinkFile(join(outside, "missing-local.txt"), dangling)) {
      try {
        expect(() => containedSubpath(dir, "dangling-local.txt", false)).toThrow("escapes");
      } finally {
        rmSync(dangling);
      }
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
    expect(res.headers.get("content-security-policy")).toContain("frame-src 'self' blob:");
    const html = await res.text();
    expect(html).toContain("window.__UI_FIXER__");
    expect(html).toContain('<script id="ui-fixer-config" nonce="');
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
        route: "/settings?tab=profile",
        viewport: "820x1180",
        motion: "opacity 180ms ease running 50% · speed=0.25x · frozen",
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
    expect(md).toContain("- ルート: /settings?tab=profile");
    expect(md).toContain("- ビューポート: 820x1180");
    expect(md).toContain("- モーション: opacity 180ms ease running 50% · speed=0.25x · frozen");
    expect(md).toContain("  > 右へ 8px\n  > 余白を揃える");
    expect(md).toContain("### #2 正方形");
    expect(md).toContain("### #3 ピン");
    expect(md).toContain("(32, 24) px / (50%, 50%)");
    expect(md).toContain("### #4 範囲選択");
    expect(md).toContain(`焼き込み画像: ${join(out, "annotated", "01_main_annotated.png")}`);
    expect(md).toContain(`クロップ: ${join(out, "crops", "a1.png")}`);

    const json = JSON.parse(readFileSync(join(out, "feedback.json"), "utf8"));
    expect(json.annotations).toHaveLength(4);
    expect(json.annotations[0].element.label).toBe("Send");
    expect(json.annotations[0].route).toBe("/settings?tab=profile");
    expect(json.annotations[0].viewport).toBe("820x1180");
    expect(json.annotations[0].motion).toBe("opacity 180ms ease running 50% · speed=0.25x · frozen");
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

  test("serves local HTML pages and contained relative assets on PreviewPort only", async () => {
    const htmlDir = join(root, "html-prototype");
    mkdirSync(join(htmlDir, "assets"), { recursive: true });
    mkdirSync(join(htmlDir, "looks.html"));
    writeFileSync(join(htmlDir, "index.html"), '<!doctype html><html><head><title>P</title></head><body><link rel="stylesheet" href="assets/site.css"><button>Save</button></body></html>');
    writeFileSync(join(htmlDir, "assets", "site.css"), "button{color:green}");
    const localServer = await startServer({
      ...parseArgs(["--dir", htmlDir, "--out", join(root, "html-prototype-session"), "--no-open"]),
      port: 0,
    });
    try {
      const listing = await (await fetch(new URL("/api/screens", localServer.url))).json();
      const screen = listing.screens.find((item: { kind: string }) => item.kind === "html");
      expect(screen.name).toBe("index.html");
      expect(screen.width).toBe(1440);
      expect(screen.url).toBe("/__ui-fixer__/local/index.html");
      // Studio never serves preview content.
      expect((await fetch(new URL(screen.url, localServer.url))).status).toBe(404);
      expect((await fetch(new URL("/local/index.html", localServer.url))).status).toBe(404);
      const page = await fetch(localServer.previewOrigin + screen.url);
      expect(page.status).toBe(200);
      const pageHtml = await page.text();
      expect(pageHtml).toContain("Save");
      expect(pageHtml).toContain(`<head><script src="/__ui-fixer-bridge__.js" data-studio-origin="${localServer.studioOrigin}"></script><title>`);
      expect(pageHtml).not.toContain(localServer.token);
      expect(page.headers.get("x-frame-options")).toBeNull();
      expect(page.headers.get("content-security-policy")).toBe(`frame-ancestors ${localServer.studioOrigin} http://localhost:${localServer.port}`);
      expect((await fetch(localServer.previewOrigin + "/local/index.html")).status).toBe(200);
      const css = await fetch(localServer.previewOrigin + "/__ui-fixer__/local/assets/site.css");
      expect(css.status).toBe(200);
      expect(css.headers.get("content-type")).toContain("text/css");
      expect(await css.text()).toContain("color:green");
      expect((await fetch(localServer.previewOrigin + "/__ui-fixer__/local/looks.html")).status).toBe(400);
      expect((await fetch(localServer.previewOrigin + "/__ui-fixer__/local/%2e%2e/secret.txt")).status).toBeGreaterThanOrEqual(400);
    } finally {
      await localServer.stop();
    }
  });

  test("serves an explicit HTML file outside --dir and its relative assets", async () => {
    const externalRoot = join(root, "external-prototype");
    mkdirSync(join(externalRoot, "assets"), { recursive: true });
    writeFileSync(join(externalRoot, "external.html"), '<link rel="stylesheet" href="assets/external.css"><button>External</button>');
    writeFileSync(join(externalRoot, "assets", "external.css"), "button{color:purple}");
    const localServer = await startServer({
      ...parseArgs(["--dir", dir, "--html", join(externalRoot, "external.html"), "--out", join(root, "combined-session")]),
      port: 0,
    });
    try {
      const listing = await (await fetch(new URL("/api/screens", localServer.url))).json();
      const screen = listing.screens.find((item: { id: string }) => item.id === "html:external.html");
      expect(screen).toBeDefined();
      const page = await fetch(localServer.previewOrigin + screen.url);
      const text = await page.text();
      expect(text).toContain("External");
      expect(text.startsWith('<script src="/__ui-fixer-bridge__.js"')).toBe(true);
      const css = await fetch(localServer.previewOrigin + "/__ui-fixer__/local/assets/external.css");
      expect(css.status).toBe(200);
      expect(await css.text()).toContain("color:purple");
    } finally {
      await localServer.stop();
    }
  });

  test("proxies loopback requests on PreviewPort, rewrites origin, injects the bridge, and blocks external redirects", async () => {
    let receivedOrigin: string | null = null;
    let receivedToken: string | null = null;
    const upstream = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === "/api/ping") {
          receivedOrigin = request.headers.get("origin");
          receivedToken = request.headers.get("x-ui-fixer-token");
          return Response.json({ method: request.method, body: await request.text() });
        }
        if (path === "/redirect") return new Response(null, { status: 302, headers: { location: "https://example.com/escape" } });
        if (path === "/redirect-protocol-relative") {
          return new Response(null, {
            status: 302,
            headers: { location: `http://127.0.0.1:${upstream.port}//evil.example/foo` },
          });
        }
        if (path === "/redirect-local") return new Response(null, { status: 302, headers: { location: `http://127.0.0.1:${upstream.port}/page2?x=1` } });
        if (path === "/page2") return new Response("<!doctype html><html><head><title>Two</title></head><body><h1>Page 2</h1></body></html>", {
          headers: {
            "content-type": "text/html",
            "x-frame-options": "DENY",
            "content-security-policy": "default-src 'self'; frame-ancestors 'none'; script-src 'self'",
          },
        });
        if (path === "/strict") return new Response("<html><head></head><body>strict</body></html>", {
          headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": "script-src 'nonce-abc123' 'strict-dynamic'" },
        });
        return new Response("upstream");
      },
    });
    const proxy = await startServer({
      ...parseArgs([`--url`, `http://127.0.0.1:${upstream.port}`, "--out", join(root, "proxy-session"), "--no-open"]),
      port: 0,
    });
    try {
      expect(proxy.url).toBe(`http://127.0.0.1:${proxy.port}/`);
      expect(proxy.previewPort).not.toBe(proxy.port);
      const preview = proxy.previewOrigin;
      // Studio does not proxy anything.
      expect((await fetch(new URL("/page2", proxy.url))).status).toBe(404);
      expect((await fetch(new URL("/page2", preview), { headers: { host: "elsewhere.example" } })).status).toBe(403);
      const page = await fetch(new URL("/page2", preview));
      const pageHtml = await page.text();
      expect(pageHtml).toContain("Page 2");
      expect(pageHtml).toContain(`<head><script src="/__ui-fixer-bridge__.js" data-studio-origin="${proxy.studioOrigin}"></script><title>Two`);
      expect(pageHtml).not.toContain(proxy.token);
      expect(page.headers.get("x-frame-options")).toBeNull();
      expect(page.headers.get("content-security-policy")).toBe(`default-src 'self'; script-src 'self'; frame-ancestors ${proxy.studioOrigin} http://localhost:${proxy.port}`);
      const strict = await fetch(new URL("/strict", preview));
      expect(await strict.text()).toContain('data-studio-origin="' + proxy.studioOrigin + '" nonce="abc123"></script>');
      const localRedirect = await fetch(new URL("/redirect-local", preview), { redirect: "manual" });
      expect(localRedirect.status).toBe(302);
      expect(localRedirect.headers.get("location")).toBe("/page2?x=1");
      const postResult = await fetch(new URL("/api/ping", preview), {
        method: "POST",
        headers: {
          origin: preview,
          "x-ui-fixer-token": "never-forward",
          "content-type": "text/plain",
        },
        body: "payload",
      });
      expect(await postResult.json()).toEqual({ method: "POST", body: "payload" });
      expect(receivedOrigin).toBe(`http://127.0.0.1:${upstream.port}`);
      expect(receivedToken).toBeNull();
      const blocked = await fetch(new URL("/redirect", preview), { redirect: "manual" });
      expect(blocked.status).toBe(403);
      expect(await blocked.json()).toEqual({ error: "upstream redirect outside loopback target blocked" });
      const blockedProtocolRelative = await fetch(new URL("/redirect-protocol-relative", preview), { redirect: "manual" });
      expect(blockedProtocolRelative.status).toBe(403);
      expect(await blockedProtocolRelative.json()).toEqual({ error: "upstream redirect outside loopback target blocked" });
      let victimHit = false;
      const victim = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch() {
          victimHit = true;
          return new Response("VICTIM_SECRET");
        },
      });
      try {
        const raw = await rawRequest(proxy.previewPort, `//127.0.0.1:${victim.port}/ssrf-hit`);
        const status = Number(/^HTTP\/1\.1 (\d{3})/.exec(raw)?.[1] || 0);
        expect(status).toBeGreaterThanOrEqual(400);
        expect(victimHit).toBe(false);
      } finally {
        victim.stop(true);
      }
      const deadUpstream = await startServer({
        ...parseArgs(["--url", "http://127.0.0.1:1", "--out", join(root, "dead-session"), "--no-open"]),
        port: 0,
      });
      try {
        expect((await fetch(new URL("/never", deadUpstream.previewOrigin))).status).toBe(502);
      } finally {
        await deadUpstream.stop();
      }
    } finally {
      await proxy.stop();
      upstream.stop(true);
    }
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
  test("embeds a single HTML prototype without leaking its local path", () => {
    const prototypeDir = join(root, "static-prototype");
    mkdirSync(prototypeDir);
    const source = join(prototypeDir, "prototype.html");
    writeFileSync(source, "<!doctype html><button>Open</button>");
    const target = join(root, "prototype-static.html");
    const result = buildStatic(parseArgs(["--html", source, "--build-static", target, "--viewport", "820x1180"]));
    const html = readFileSync(target, "utf8");
    const configMarker = '<script id="ui-fixer-config">window.__UI_FIXER__ = ';
    const configStart = html.indexOf(configMarker) + configMarker.length;
    const config = JSON.parse(html.slice(configStart, html.indexOf(";</script>", configStart)));
    expect(result.screens).toBe(1);
    expect(config.screens[0]).toMatchObject({ kind: "html", html: "<!doctype html><button>Open</button>", url: "", width: 820 });
    expect(html).not.toContain(prototypeDir);
    expect(() => parseArgs(["--url", "http://localhost:3000", "--build-static", target])).toThrow(UsageError);
  });

  test("builds the self-contained motion prototype without path leaks or emoji", () => {
    const repository = resolve(import.meta.dir, "..");
    const source = join(repository, "examples", "demo", "02_motion_prototype.html");
    const target = join(root, "motion-prototype-static.html");
    const result = buildStatic(parseArgs(["--html", source, "--build-static", target]));
    const html = readFileSync(target, "utf8");
    expect(result.bytes).toBeLessThan(250 * 1024);
    expect(html).not.toContain(source);
    expect(html).not.toMatch(/\p{Extended_Pictographic}/u);
    const marker = '<script id="ui-fixer-config">window.__UI_FIXER__ = ';
    const start = html.indexOf(marker) + marker.length;
    const config = JSON.parse(html.slice(start, html.indexOf(";</script>", start)));
    expect(config.screens[0].html).toContain("data-testid=\"live-status\"");
    expect(config.screens[0].html).toContain("Motion Spec");
    expect(config.screens[0].html).toContain("cubic-bezier(0.34, 1.56, 0.64, 1)");
  });

  test("embeds HTML files found in a directory alongside image data URLs", () => {
    const sourceDir = join(root, "static-dir");
    mkdirSync(sourceDir);
    writeFileSync(join(sourceDir, "01_page.htm"), "<!doctype html><h1>Directory prototype</h1>");
    writeFileSync(join(sourceDir, "02_shot.png"), makePng(8, 8));
    const target = join(root, "static-dir.html");
    buildStatic(parseArgs(["--dir", sourceDir, "--build-static", target]));
    const html = readFileSync(target, "utf8");
    const marker = '<script id="ui-fixer-config">window.__UI_FIXER__ = ';
    const start = html.indexOf(marker) + marker.length;
    const config = JSON.parse(html.slice(start, html.indexOf(";</script>", start)));
    expect(config.screens.map((screen: { kind: string }) => screen.kind)).toEqual(["image", "html"]);
    expect(config.screens[0].url).toStartWith("data:image/png;base64,");
    expect(config.screens[1]).toMatchObject({ name: "01_page.htm", html: "<!doctype html><h1>Directory prototype</h1>" });
    expect(html).not.toContain(sourceDir);
  });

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

    expectSafeRenderedHtml(liveHtml, '<script id="ui-fixer-config" nonce="test-nonce">window.__UI_FIXER__ = ', config);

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
        staticHtml.indexOf('<script id="ui-fixer-config">window.__UI_FIXER__ = ') + '<script id="ui-fixer-config">window.__UI_FIXER__ = '.length,
        staticHtml.indexOf(";</script>", staticHtml.indexOf('<script id="ui-fixer-config">window.__UI_FIXER__ = ')),
      ),
    );
    expect(staticConfig.title).toBe(title);
    expect(staticConfig.screens[0].elements.elements[0]).toMatchObject({ label, value });
    expectSafeRenderedHtml(staticHtml, '<script id="ui-fixer-config">window.__UI_FIXER__ = ', staticConfig);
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
    const emptyServer = await startServer({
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
      await emptyServer.stop();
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
      expect(output.trim()).toBe("ui-fixer 0.2.0");
    }
  });
});

describe("static assets", () => {
  test("include the responsive viewport, pan tool, tablet fit, favicon, and mobile drawer controls", () => {
    const html = readFileSync(join(import.meta.dir, "../public/index.html"), "utf8").replace(/\r\n/g, "\n");
    const css = readFileSync(join(import.meta.dir, "../public/style.css"), "utf8").replace(/\r\n/g, "\n");
    const app = readFileSync(join(import.meta.dir, "../public/app.js"), "utf8").replace(/\r\n/g, "\n");
    const bridge = readFileSync(join(import.meta.dir, "../public/preview-bridge.js"), "utf8").replace(/\r\n/g, "\n");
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
    expect(css.indexOf(".i18n-stable {")).toBeLessThan(css.indexOf("@media"));
    expect(css).toContain(".tool.has-stable-btn");
    expect(css).toContain(".live-mode-button.has-stable-btn");
    expect(css).toContain(".live-freeze-btn.has-stable-btn");
    expect(css).toContain(".drawer-toggle.has-stable-btn");
    expect(css).toContain(".btn-content,\n.btn-sizer {");
    expect(css).toContain("content: attr(data-text);");
    expect(css).toContain(".tool [data-i18n],\n  .tool .btn-sizer");
    expect(css).not.toContain(".tool span {\n    display: none;");
    expect(css).toContain(".i18n-stable > .i18n-label {\n  display: block;\n  line-height: 1;");
    expect(css).toContain(".mode-badge {\n  display: inline-flex;");
    expect(css).toContain(".thumb .thumb-count {\n  position: absolute;");
    expect(css).toContain("grid-template-columns: 1fr 1fr");
    expect(css).toContain(".viewport-control select {\n  width: 164px;");
    expect(css).toContain("width: 142px");
    expect(css).toContain(".motion-control select {\n  width: 70px;");
    expect(css).toContain("grid-template-columns: repeat(6, minmax(0, 1fr));");
    expect(css).toContain(".dock-tool span,\n  .dock-tool.tool [data-i18n] {\n    display: block;");
    expect(css).toContain(".popover-kind {\n  white-space: nowrap;\n  flex: none;");
    for (const helper of ["normalizeWheelDelta", "panCanvasByWheel", "setStableLabel", "stabilizeCompoundButton", "setLocalizedText", "initStableI18nWidths"]) {
      expect(app).toContain(`function ${helper}(`);
    }
    // Wheel-vs-scroll decisions now run inside the preview origin (the Studio cannot read that DOM).
    for (const helper of ["normalizeWheelDelta", "canScrollInDirection", "shouldLetPrototypeScroll", "extractMotionInfo", "liveSelector"]) {
      expect(bridge).toContain(`function ${helper}(`);
    }
    expect(app).toContain('initStableI18nWidths();');
    expect(bridge).toContain('document.addEventListener("wheel", function (event)');
    expect(css).toContain("@media (max-height: 500px)");
    expect(css).toContain("@media (max-width: 720px) and (max-height: 500px)");
    if (process.platform !== "win32") {
      expect((statSync(SCRIPT).mode & 0o111) !== 0).toBe(true);
    }
  });

  test("parse cleanly as browser/adapter JavaScript with Bun.Transpiler", () => {
    const transpiler = new Bun.Transpiler({ loader: "js" });
    for (const rel of ["../public/app.js", "../public/format.js", "../public/preview-bridge.js", "../adapters/playwright-elements.mjs"]) {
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

// ---------------------------------------------------------------- v0.2.0: dual runtime & 2-origin split

/** Minimal raw WebSocket client over node:net so the test controls every handshake header. */
async function wsHandshake(
  port: number,
  path: string,
  headers: Record<string, string>,
  send?: string,
): Promise<{ head: string; frames: string[] }> {
  const { connect } = await import("node:net");
  return await new Promise((resolve, reject) => {
    const socket = connect(port, "127.0.0.1");
    let buffer = Buffer.alloc(0);
    let head = "";
    const frames: string[] = [];
    let sent = false;
    const finish = () => {
      socket.destroy();
      resolve({ head, frames });
    };
    const timer = setTimeout(finish, 3000);
    socket.on("connect", () => {
      const hostLine = "Host" in headers ? [] : [`Host: 127.0.0.1:${port}`];
      const lines = [`GET ${path} HTTP/1.1`, ...hostLine, "Upgrade: websocket", "Connection: Upgrade", "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==", "Sec-WebSocket-Version: 13"];
      for (const [key, value] of Object.entries(headers)) lines.push(`${key}: ${value}`);
      socket.write(`${lines.join("\r\n")}\r\n\r\n`);
    });
    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      if (!head) {
        const end = buffer.indexOf("\r\n\r\n");
        if (end < 0) return;
        head = buffer.subarray(0, end).toString("latin1");
        buffer = buffer.subarray(end + 4);
        if (!head.startsWith("HTTP/1.1 101")) {
          clearTimeout(timer);
          return finish();
        }
      }
      while (buffer.length >= 2) {
        const length = buffer[1] & 0x7f;
        if (length >= 126 || buffer.length < 2 + length) break;
        frames.push(buffer.subarray(2, 2 + length).toString("utf8"));
        buffer = buffer.subarray(2 + length);
      }
      if (send && !sent && frames.length >= 1) {
        sent = true;
        const payload = Buffer.from(send);
        const mask = Buffer.from([1, 2, 3, 4]);
        const masked = Buffer.from(payload.map((byte, index) => byte ^ mask[index % 4]));
        socket.write(Buffer.concat([Buffer.from([0x81, 0x80 | payload.length]), mask, masked]));
      }
      if ((!send && frames.length >= 1) || (send && frames.length >= 2)) {
        clearTimeout(timer);
        finish();
      }
    });
    socket.on("error", (error) => {
      clearTimeout(timer);
      if (head) finish();
      else reject(error);
    });
    socket.on("close", () => {
      clearTimeout(timer);
      resolve({ head, frames });
    });
  });
}

describe("runtime", () => {
  test("Node version guard accepts >= 22.18.0 only", () => {
    expect(isSupportedNode("22.18.0")).toBe(true);
    expect(isSupportedNode("v24.1.0")).toBe(true);
    expect(isSupportedNode("26.0.0")).toBe(true);
    expect(isSupportedNode("22.17.9")).toBe(false);
    expect(isSupportedNode("20.19.0")).toBe(false);
  });

  test("CLI runs on Bun without warnings and the source has no Bun-only APIs", async () => {
    const proc = Bun.spawn([process.execPath, SCRIPT, "--version"], { stdout: "pipe", stderr: "pipe" });
    expect(await proc.exited).toBe(0);
    expect((await new Response(proc.stdout).text()).trim()).toBe("ui-fixer 0.2.0");
    expect((await new Response(proc.stderr).text()).trim()).toBe("");
    const source = readFileSync(SCRIPT, "utf8");
    for (const banned of ["Bun.", "import.meta.dir)", "import.meta.dir,", "require(\"../public/format.js\") as"]) {
      expect(source.includes(banned), banned).toBe(false);
    }
    expect(source).toContain("createRequire(import.meta.url)");
    expect(source).toContain("process.argv.slice(2)");
    expect(source).toContain('from "node:http"');
  });
});

describe("2-origin security boundary", () => {
  test("Studio and Preview listen on distinct loopback ports", () => {
    expect(server.studioOrigin).toBe(`http://127.0.0.1:${server.port}`);
    expect(server.previewOrigin).toBe(`http://127.0.0.1:${server.previewPort}`);
    expect(server.previewPort).toBeGreaterThan(0);
    expect(server.previewPort).not.toBe(server.port);
  });

  test("Studio GET / pins previewOrigin in CONFIG and CSP", async () => {
    const res = await fetch(server.url);
    const csp = res.headers.get("content-security-policy") ?? "";
    expect(csp).toContain(`frame-src 'self' blob: ${server.previewOrigin}`);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("cross-origin-resource-policy")).toBe("same-origin");
    const html = await res.text();
    expect(html).toContain(`"previewOrigin":"${server.previewOrigin}"`);
    const viaLocalhost = await (await fetch(server.url, { headers: { host: `localhost:${server.port}` } })).text();
    expect(viaLocalhost).toContain(`"previewOrigin":"http://localhost:${server.previewPort}"`);
  });

  test("Studio does not expose preview routes and Preview never exposes Studio routes or the token", async () => {
    for (const path of ["/__ui-fixer-bridge__.js", "/__ui-fixer__/local/x.html", "/local/x.html", "/some/app/route"]) {
      expect((await fetch(new URL(path, server.url))).status, path).toBe(404);
    }
    for (const path of ["/", "/index.html", "/app.js", "/format.js", "/style.css", "/api/screens", "/api/image/dir/01_main.png"]) {
      const res = await fetch(server.previewOrigin + path);
      expect(res.status, path).toBe(404);
      expect(await res.text()).not.toContain(server.token);
    }
    for (const path of ["/api/export", "/api/upload"]) {
      const res = await fetch(server.previewOrigin + path, {
        method: "POST",
        headers: { "content-type": "application/json", "x-ui-fixer-token": server.token },
        body: JSON.stringify({ annotations: [] }),
      });
      expect(res.status, path).toBe(404);
      expect(await res.text()).not.toContain(server.token);
    }
    const bridge = await fetch(server.previewOrigin + "/__ui-fixer-bridge__.js");
    expect(bridge.status).toBe(200);
    expect(bridge.headers.get("content-type")).toContain("text/javascript");
    expect(await bridge.text()).not.toContain(server.token);
    // Preview enforces its own Host allowlist (the Studio port is not a valid Host there).
    expect((await fetch(server.previewOrigin + "/__ui-fixer-bridge__.js", { headers: { host: `127.0.0.1:${server.port}` } })).status).toBe(403);
    expect((await fetch(server.previewOrigin + "/__ui-fixer-bridge__.js", { headers: { host: `localhost:${server.previewPort}` } })).status).toBe(200);
  });

  test("Studio POST rejects the preview Origin and Sec-Fetch-Site cross-site / same-site", async () => {
    const body = { name: "x.png", dataUrl: pngDataUrl(4, 4) };
    expect((await post("/api/upload", body, server.token, { origin: server.previewOrigin })).status).toBe(403);
    expect((await post("/api/export", { annotations: [] }, server.token, { origin: server.previewOrigin })).status).toBe(403);
    for (const site of ["cross-site", "same-site", "none"]) {
      expect((await post("/api/upload", body, server.token, { "sec-fetch-site": site, origin: server.studioOrigin })).status, site).toBe(403);
    }
    const ok = await post("/api/upload", body, server.token, { "sec-fetch-site": "same-origin", origin: server.studioOrigin });
    expect(ok.status).toBe(200);
    const viaLocalhost = await post("/api/upload", body, server.token, { "sec-fetch-site": "same-origin", origin: `http://localhost:${server.port}` });
    expect(viaLocalhost.status).toBe(200);
  });

  test("Studio refuses cross-origin subresource reads but allows top-level navigation", async () => {
    const read = await fetch(new URL("/api/screens", server.url), { headers: { "sec-fetch-site": "same-site", "sec-fetch-mode": "cors" } });
    expect(read.status).toBe(403);
    const page = await fetch(server.url, { headers: { "sec-fetch-site": "same-site", "sec-fetch-mode": "no-cors" } });
    expect(page.status).toBe(403);
    // Even refusals carry CORP same-origin, so a no-cors load from the preview port gets no opaque body.
    for (const response of [read, page]) {
      expect(response.headers.get("cross-origin-resource-policy")).toBe("same-origin");
      expect(response.headers.get("x-frame-options")).toBe("DENY");
    }
    const navigate = await fetch(server.url, { headers: { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate" } });
    expect(navigate.status).toBe(200);
  });

  test("request bodies over 256 MiB are refused with HTTP 413", async () => {
    const raw = await new Promise<string>((resolve, reject) => {
      let data = "";
      Bun.connect({
        hostname: "127.0.0.1",
        port: server.port,
        socket: {
          open(socket) {
            socket.write(`POST /api/export HTTP/1.1\r\nHost: 127.0.0.1:${server.port}\r\nContent-Type: application/json\r\nContent-Length: ${300 * 1024 * 1024}\r\nX-UI-Fixer-Token: ${server.token}\r\n\r\n{}`);
          },
          data(_socket, chunk) {
            data += chunk.toString();
            if (data.includes("\r\n\r\n")) _socket.end();
          },
          close() {
            resolve(data);
          },
          error(_socket, error) {
            reject(error);
          },
        },
      });
    });
    expect(raw.startsWith("HTTP/1.1 413")).toBe(true);
  });

  test("postMessage handlers check both origin and source", () => {
    const app = readFileSync(join(import.meta.dir, "../public/app.js"), "utf8").replace(/\r\n/g, "\n");
    const bridge = readFileSync(join(import.meta.dir, "../public/preview-bridge.js"), "utf8").replace(/\r\n/g, "\n");
    expect(app).not.toContain("contentDocument");
    expect(app).not.toContain("contentWindow.location");
    expect(app).toContain("if (!frame || event.source !== frame) return;");
    expect(app).toContain('if (event.origin !== "null") return;');
    expect(app).toContain("event.origin !== PREVIEW_ORIGIN");
    expect(app).toContain('var SANDBOX_STATIC = "allow-scripts";');
    expect(app).toContain('var SANDBOX_LIVE = "allow-scripts allow-same-origin allow-forms allow-popups";');
    expect(bridge).toContain("if (event.source !== window.parent) return;");
    expect(bridge).toContain("if (allowedOrigins.indexOf(event.origin) < 0) return;");
    expect(bridge).toContain("window.parent.postMessage(message, studioOrigin);");
    // "*" is used only for the opaque --build-static srcdoc; live previews always pin studioOrigin.
    expect(bridge.match(/postMessage\(message, "\*"\)/g)).toHaveLength(1);
    expect(bridge).toContain('if (STATIC) {\n      // The sandboxed srcdoc has an opaque origin and cannot name the parent origin reliably.\n      window.parent.postMessage(message, "*");');
    const html = readFileSync(join(import.meta.dir, "../public/index.html"), "utf8").replace(/\r\n/g, "\n");
    expect(html).toContain('<iframe id="liveFrame" class="live-frame" sandbox="allow-scripts" hidden></iframe>');
  });

  test("CSP and HTML helpers", () => {
    const origins = ["http://127.0.0.1:1", "http://localhost:1"];
    expect(adjustPreviewCsp(null, origins)).toEqual({ csp: "frame-ancestors http://127.0.0.1:1 http://localhost:1", nonce: null });
    expect(adjustPreviewCsp("script-src 'none'; frame-ancestors 'none'", origins).csp).toBe("script-src 'self'; frame-ancestors http://127.0.0.1:1 http://localhost:1");
    expect(adjustPreviewCsp("default-src https://cdn.example", origins).csp).toBe("default-src https://cdn.example 'self'; frame-ancestors http://127.0.0.1:1 http://localhost:1");
    expect(adjustPreviewCsp("script-src 'nonce-xyz'", origins).nonce).toBe("xyz");
    const dynamic = adjustPreviewCsp("script-src 'strict-dynamic' https:", origins);
    expect(dynamic.nonce).toBeTruthy();
    expect(dynamic.csp).toContain(`'nonce-${dynamic.nonce}'`);
    expect(injectIntoHtml("<!DOCTYPE html><html lang=en><head data-x='1'><title>a</title>", "<X>")).toBe("<!DOCTYPE html><html lang=en><head data-x='1'><X><title>a</title>");
    expect(injectIntoHtml("<!doctype html><p>a", "<X>")).toBe("<!doctype html><X><p>a");
    expect(injectIntoHtml("<p>$& $' $`</p>", "<X>")).toBe("<X><p>$& $' $`</p>");
  });
});

describe("WebSocket HMR relay", () => {
  test("parses and rewrites upgrade heads", () => {
    const head = parseRequestHead("GET /hmr?t=1 HTTP/1.1\r\nHost: 127.0.0.1:9\r\nOrigin: http://127.0.0.1:9\r\nX-UI-Fixer-Token: t\r\nSec-WebSocket-Protocol: vite-hmr");
    expect(head?.target).toBe("/hmr?t=1");
    const rewritten = rewriteUpgradeHead(head!, new URL("http://localhost:5173"), ["http://127.0.0.1:9", "http://localhost:9"]);
    expect(rewritten).toBe("GET /hmr?t=1 HTTP/1.1\r\nHost: localhost:5173\r\nOrigin: http://localhost:5173\r\nSec-WebSocket-Protocol: vite-hmr\r\n\r\n");
    // Only a preview origin is rewritten; a foreign Origin is never laundered into the upstream origin.
    const foreign = parseRequestHead("GET /hmr HTTP/1.1\r\nHost: 127.0.0.1:9\r\nOrigin: https://evil.example");
    expect(rewriteUpgradeHead(foreign!, new URL("http://localhost:5173"), ["http://127.0.0.1:9", "http://localhost:9"])).toContain("\r\nOrigin: https://evil.example\r\n");
    expect(rewriteUpgradeHead(head!, new URL("http://localhost:5173"))).toContain("\r\nOrigin: http://127.0.0.1:9\r\n");
    expect(parseRequestHead("garbage")).toBeNull();
    expect(parseRequestHead("GET / HTTP/1.1\r\nbad header")).toBeNull();
    // Bare LF, bare CR, NUL and obs-fold are malformed heads.
    expect(parseRequestHead("GET / HTTP/1.1\r\nHost: a\nX-Evil: 1")).toBeNull();
    expect(parseRequestHead("GET / HTTP/1.1\r\nHost: a\rX-Evil: 1")).toBeNull();
    expect(parseRequestHead("GET / HTTP/1.1\r\nHost: a\0b")).toBeNull();
    expect(parseRequestHead("GET / HTTP/1.1\r\nX-A: 1\r\n Host: evil")).toBeNull();
    expect(parseRequestHead("GET / HTTP/1.1\r\nHost : a")).toBeNull();
    expect(parseRequestHead("GET / HTTP/1.1\r\nX-Tab: a\tb")?.headers).toEqual([["X-Tab", "a\tb"]]);
  });

  test("refuses foreign or duplicate Origins and malformed heads without dialing the upstream", async () => {
    const upstream = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(request, bunServer) {
        const data = { path: new URL(request.url).pathname + new URL(request.url).search, origin: request.headers.get("origin"), protocol: request.headers.get("sec-websocket-protocol") };
        const protocol = request.headers.get("sec-websocket-protocol");
        const upgraded = protocol
          ? bunServer.upgrade(request, { data, headers: { "Sec-WebSocket-Protocol": protocol.split(",")[0].trim() } })
          : bunServer.upgrade(request, { data });
        return upgraded ? undefined : new Response("plain");
      },
      websocket: {
        open(ws) {
          ws.send(JSON.stringify(ws.data));
        },
        message() {},
      },
    });
    // A counting TCP pass-through in front of the upstream: every dial the relay makes is visible.
    const { createServer: createTcpServer, connect: tcpConnect } = await import("node:net");
    let dials = 0;
    const tcpSockets = new Set<import("node:net").Socket>();
    const counter = createTcpServer((socket) => {
      dials++;
      const inner = tcpConnect(upstream.port, "127.0.0.1");
      for (const s of [socket, inner]) {
        tcpSockets.add(s);
        s.on("close", () => tcpSockets.delete(s));
        s.on("error", () => s.destroy());
      }
      socket.pipe(inner).pipe(socket);
    });
    await new Promise<void>((resolve) => counter.listen(0, "127.0.0.1", resolve));
    const counterPort = (counter.address() as import("node:net").AddressInfo).port;
    const relay = await startServer({
      ...parseArgs(["--url", `http://localhost:${counterPort}/`, "--out", join(root, "ws-origin-session"), "--no-open"]),
      port: 0,
    });
    const p = relay.previewPort;
    try {
      const refused: Array<[string, Record<string, string>, string]> = [
        ["foreign origin", { Origin: "https://evil.example" }, "403"],
        ["foreign loopback port (Studio)", { Origin: `http://127.0.0.1:${relay.port}` }, "403"],
        ["foreign loopback port (other)", { Origin: `http://localhost:${counterPort}` }, "403"],
        ["opaque origin", { Origin: "null" }, "403"],
        ["duplicate origin", { Origin: relay.previewOrigin, "X-Pad": `1\r\nOrigin: https://evil.example` }, "400"],
        ["duplicate identical origin", { Origin: relay.previewOrigin, "X-Pad": `1\r\nOrigin: ${relay.previewOrigin}` }, "400"],
        ["bare LF", { Origin: relay.previewOrigin, "X-Pad": "a\nOrigin: https://evil.example" }, "400"],
        ["bare CR", { Origin: relay.previewOrigin, "X-Pad": "a\rOrigin: https://evil.example" }, "400"],
        ["NUL", { Origin: relay.previewOrigin, "X-Pad": "a\0b" }, "400"],
        ["obs-fold", { Origin: relay.previewOrigin, "X-Pad": `1\r\n Host: 127.0.0.1:${p}` }, "400"],
      ];
      for (const [label, headers, status] of refused) {
        const result = await wsHandshake(p, "/_next/webpack-hmr?x=1", headers);
        expect(`${label}: ${result.head.split("\r\n")[0]}`).toBe(`${label}: HTTP/1.1 ${status} ${status === "403" ? "Forbidden" : "Bad Request"}`);
        expect(result.frames).toEqual([]);
      }
      expect(dials).toBe(0);

      // Both preview origins still upgrade, keep query and protocol, and are rewritten to the upstream origin.
      for (const origin of [`http://127.0.0.1:${p}`, `http://localhost:${p}`]) {
        const ok = await wsHandshake(p, "/?token=abc&x=1", { Origin: origin, "Sec-WebSocket-Protocol": "vite-hmr" });
        expect(ok.head.startsWith("HTTP/1.1 101")).toBe(true);
        expect(ok.head.toLowerCase()).toContain("sec-websocket-protocol: vite-hmr");
        expect(JSON.parse(ok.frames[0])).toEqual({ path: "/?token=abc&x=1", origin: `http://localhost:${counterPort}`, protocol: "vite-hmr" });
      }
      expect(dials).toBe(2);
    } finally {
      await relay.stop();
      for (const s of tcpSockets) s.destroy();
      counter.close();
      upstream.stop(true);
    }
  });

  test("relays Vite / Next.js HMR upgrades to the loopback upstream only", async () => {
    const upstream = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(request, bunServer) {
        const url = new URL(request.url);
        const data = {
          path: url.pathname + url.search,
          host: request.headers.get("host"),
          origin: request.headers.get("origin"),
          protocol: request.headers.get("sec-websocket-protocol"),
          token: request.headers.get("x-ui-fixer-token"),
        };
        const protocol = request.headers.get("sec-websocket-protocol");
        const upgraded = protocol
          ? bunServer.upgrade(request, { data, headers: { "Sec-WebSocket-Protocol": protocol.split(",")[0].trim() } })
          : bunServer.upgrade(request, { data });
        if (upgraded) return undefined;
        return new Response("plain");
      },
      websocket: {
        open(ws) {
          ws.send(JSON.stringify(ws.data));
        },
        message(ws, message) {
          ws.send(`echo:${message}`);
        },
      },
    });
    const relay = await startServer({
      ...parseArgs(["--url", `http://localhost:${upstream.port}/app`, "--out", join(root, "ws-session"), "--no-open"]),
      port: 0,
    });
    try {
      const vite = await wsHandshake(
        relay.previewPort,
        "/?token=abc&x=1",
        { Origin: relay.previewOrigin, "Sec-WebSocket-Protocol": "vite-hmr", "X-UI-Fixer-Token": relay.token },
        "ping",
      );
      expect(vite.head.startsWith("HTTP/1.1 101")).toBe(true);
      expect(vite.head.toLowerCase()).toContain("sec-websocket-protocol: vite-hmr");
      const seen = JSON.parse(vite.frames[0]);
      expect(seen).toEqual({
        path: "/?token=abc&x=1",
        host: `localhost:${upstream.port}`,
        origin: `http://localhost:${upstream.port}`,
        protocol: "vite-hmr",
        token: null,
      });
      expect(vite.frames[1]).toBe("echo:ping");

      const next = await wsHandshake(relay.previewPort, "/_next/webpack-hmr?id=1", { Origin: relay.previewOrigin });
      expect(JSON.parse(next.frames[0]).path).toBe("/_next/webpack-hmr?id=1");

      // A real WebSocket client end to end.
      const socket = new WebSocket(`ws://127.0.0.1:${relay.previewPort}/_next/hmr`, ["vite-hmr"]);
      const messages: string[] = [];
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("no websocket echo")), 3000);
        socket.onmessage = (event) => {
          messages.push(String(event.data));
          if (messages.length === 1) socket.send("hello");
          else {
            clearTimeout(timer);
            resolve();
          }
        };
        socket.onerror = () => reject(new Error("websocket error"));
      });
      expect(socket.protocol).toBe("vite-hmr");
      expect(JSON.parse(messages[0]).path).toBe("/_next/hmr");
      expect(messages[1]).toBe("echo:hello");
      socket.close();

      const badHost = await wsHandshake(relay.previewPort, "/", { Host: "evil.example" });
      expect(badHost.head.startsWith("HTTP/1.1 403")).toBe(true);
      const doubleHost = await wsHandshake(relay.previewPort, "/", { "X-Pad": `1\r\nHost: 127.0.0.1:${relay.previewPort}` });
      expect(doubleHost.head.startsWith("HTTP/1.1 400")).toBe(true);
      const protocolRelative = await wsHandshake(relay.previewPort, "//evil.example/hmr", {});
      expect(protocolRelative.head.startsWith("HTTP/1.1 400")).toBe(true);
      // The Studio port never relays upgrades.
      const studio = await wsHandshake(relay.port, "/", {});
      expect(studio.head.startsWith("HTTP/1.1 101")).toBe(false);
      // Without --url there is nothing to relay to.
      const none = await wsHandshake(server.previewPort, "/", {});
      expect(none.head.startsWith("HTTP/1.1 404")).toBe(true);
    } finally {
      await relay.stop();
      upstream.stop(true);
    }
  });

  test("non-loopback upstreams are rejected before any server starts", async () => {
    for (const target of ["http://10.0.0.1:5173", "http://example.com", "ws://localhost:5173"]) {
      expect(() => parseArgs(["--url", target])).toThrow(UsageError);
      await expect(startServer({ url: target, out: join(root, "never") })).rejects.toThrow(UsageError);
    }
  });
});

describe("export rounds, immutable numbering and motion persistence", () => {
  test("archives sequential rounds while keeping root feedback files", async () => {
    const roundsRoot = join(root, "rounds-case");
    const roundsOut = join(roundsRoot, "out");
    mkdirSync(roundsRoot, { recursive: true });
    const exporter = await startServer({ dir, out: roundsOut, title: "Rounds", port: 0, open: false, lang: "en", langExplicit: false });
    const send = (body: unknown) =>
      fetch(new URL("/api/export", exporter.url), {
        method: "POST",
        headers: { "content-type": "application/json", "x-ui-fixer-token": exporter.token, origin: exporter.studioOrigin, "sec-fetch-site": "same-origin" },
        body: JSON.stringify(body),
      });
    try {
      const annotations = [
        {
          id: "a2",
          n: 2,
          screenId: "dir:01_main.png",
          kind: "element",
          rect: [10, 20, 30, 12],
          element: { role: "button", label: "Send", selector: "button.send" },
          motion: "transform 380ms cubic-bezier(0.34, 1.56, 0.64, 1) running 42% · speed=0.25x · frozen",
          route: "/settings",
          viewport: "820x1180",
          comment: "first",
        },
        { id: "a5", n: 5, screenId: "dir:02_plain.png", kind: "pin", rect: [3, 4, 0, 0], comment: "second" },
      ];
      const first = await send({ annotations, nextN: 7, crops: { a2: pngDataUrl(8, 8) }, images: { "dir:01_main.png": pngDataUrl(120, 80) } });
      expect(first.status).toBe(200);
      const firstData = await first.json();
      expect(firstData.round).toBe(1);
      expect(firstData.files.round.dir).toBe(join(roundsOut, "rounds", "round-001"));
      const second = await send({ annotations: annotations.slice(1), nextN: 7 });
      expect(second.status).toBe(200);
      expect((await second.json()).round).toBe(2);

      for (const file of ["feedback.json", "feedback.md", "crops/a2.png", "annotated/01_main_annotated.png"]) {
        expect(statSync(join(roundsOut, "rounds", "round-001", file)).size).toBeGreaterThan(0);
      }
      for (const file of ["feedback.json", "feedback.md"]) {
        expect(statSync(join(roundsOut, "rounds", "round-002", file)).size).toBeGreaterThan(0);
      }
      expect(existsSync(join(roundsOut, "rounds", "round-002", "crops"))).toBe(false);

      const archived = JSON.parse(readFileSync(join(roundsOut, "rounds", "round-001", "feedback.json"), "utf8"));
      expect(archived.round).toBe(1);
      expect(archived.nextN).toBe(7);
      expect(archived.annotations.map((a: { n: number }) => a.n)).toEqual([2, 5]);
      expect(archived.annotations[0].motion).toBe(annotations[0].motion);
      expect(archived.annotations[0].element.selector).toBe("button.send");
      expect(archived.paths.crops.a2).toBe(join(roundsOut, "rounds", "round-001", "crops", "a2.png"));
      const archivedMd = readFileSync(join(roundsOut, "rounds", "round-001", "feedback.md"), "utf8");
      expect(archivedMd).toContain("Round: 1");
      expect(archivedMd).toContain("### #2 Element");
      expect(archivedMd).toContain("### #5 Pin");
      expect(archivedMd).toContain("cubic-bezier(0.34, 1.56, 0.64, 1)");
      expect(archivedMd).toContain("- Selector: `button.send`");

      const latest = JSON.parse(readFileSync(join(roundsOut, "feedback.json"), "utf8"));
      expect(latest.round).toBe(2);
      expect(latest.annotations.map((a: { n: number }) => a.n)).toEqual([5]);
      expect(readFileSync(join(roundsOut, "feedback.md"), "utf8")).toContain("Round: 2");
      expect(nextRoundNumber(join(roundsOut, "rounds"))).toBe(3);

      const listed = await (await fetch(new URL("/api/screens", exporter.url))).json();
      expect(listed.round).toBe(2);
      expect(listed.session.nextN).toBe(7);
    } finally {
      await exporter.stop();
    }
  });

  test("refuses to archive rounds through a symlink that leaves --out", async () => {
    const caseRoot = join(root, "rounds-symlink");
    const caseOut = join(caseRoot, "out");
    const escape = join(caseRoot, "escape");
    mkdirSync(caseOut, { recursive: true });
    mkdirSync(escape, { recursive: true });
    try {
      symlinkSync(escape, join(caseOut, "rounds"), "dir");
    } catch {
      return; // symlinks unavailable (e.g. Windows without privileges)
    }
    const exporter = await startServer({ dir, out: caseOut, title: "Rounds", port: 0, open: false, lang: "en", langExplicit: false });
    try {
      const res = await fetch(new URL("/api/export", exporter.url), {
        method: "POST",
        headers: { "content-type": "application/json", "x-ui-fixer-token": exporter.token },
        body: JSON.stringify({ annotations: [{ id: "a1", n: 1, screenId: "dir:01_main.png", kind: "pin", rect: [1, 1, 0, 0] }] }),
      });
      expect(res.status).toBe(403);
      expect(existsSync(join(escape, "round-001"))).toBe(false);
      expect(existsSync(join(caseOut, "feedback.json"))).toBe(false);
    } finally {
      await exporter.stop();
    }
  });

  test("the Studio keeps numbers immutable and restores motion / selector / route / viewport", () => {
    const app = readFileSync(join(import.meta.dir, "../public/app.js"), "utf8");
    expect(app).not.toContain("function renumber(");
    expect(app).toContain("a.n = state.nextN++;");
    expect(app).toContain("nextN: state.nextN, annotations: state.annotations");
    // A reload inside the 250 ms draft debounce must not lose the last edit.
    expect(app).toContain('window.addEventListener("pagehide"');
    // Only the handshake may be posted before the bridge reports ready (no target-origin mismatches).
    expect(app).toContain('if (message.type !== "hello" && !state.bridgeReady) return false;');
    const load = app.slice(app.indexOf("function loadAnnotations("), app.indexOf("function boot("));
    for (const field of ["n: Number.isInteger(a.n)", "motion: typeof a.motion", "route: text(a.route", "viewport: text(a.viewport", "restored.selector = selector"]) {
      expect(load, field).toContain(field);
    }
  });

  test("Markdown carries the round when present and stays unchanged otherwise", () => {
    const screens = [{ id: "s", name: "s.png", width: 10, height: 10 }];
    const annotations = [{ id: "a1", n: 3, screenId: "s", kind: "pin", rect: [1, 1, 0, 0] }];
    expect(buildMarkdown({ screens, annotations, round: 4, createdAt: "x" })).toContain("Created: x\nRound: 4\n");
    expect(buildMarkdown({ lang: "ja", screens, annotations, round: 4, createdAt: "x" })).toContain("作成: x\nラウンド: 4\n");
    expect(buildMarkdown({ screens, annotations, createdAt: "x" })).not.toContain("Round:");
    expect(buildMarkdown({ screens, annotations, createdAt: "x" })).toContain("### #3 Pin");
  });
});
