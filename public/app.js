/* UI Fixer: browser app. Plain JS, no dependencies. */
(function () {
  "use strict";

  var CONFIG = window.__UI_FIXER__ || { mode: "static", title: "UI Fixer", screens: [] };
  var TOKEN = CONFIG.token || null; try { delete CONFIG.token; } catch (e) {}
  var cfgScript = document.getElementById("ui-fixer-config");
  if (cfgScript && cfgScript.parentNode) cfgScript.parentNode.removeChild(cfgScript);
  var Format = window.UIFixerFormat;
  var STATIC = CONFIG.mode === "static";
  var IS_MAC = /Mac|iPhone|iPad|iPod/i.test(
    (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || navigator.userAgent || ""
  );
  var MOD_EN = IS_MAC ? "Cmd" : "Ctrl";
  var MOD_JA = IS_MAC ? "⌘" : "Ctrl+";
  var REDO_EN = IS_MAC ? "Cmd+Shift+Z" : "Ctrl+Shift+Z";
  var REDO_JA = IS_MAC ? "⌘⇧Z" : "Ctrl+Shift+Z";
  var KBD_PASTE = IS_MAC ? "⌘V" : "Ctrl+V";
  var KBD_SAVE = IS_MAC ? "⌘↵" : "Ctrl+↵";
  var ZOOM_SCROLL_EN = MOD_EN + "+scroll";
  var ZOOM_SCROLL_JA = IS_MAC ? "⌘+スクロール" : "Ctrl+スクロール";
  var DRAG_THRESHOLD = 6;
  var SVG_NS = "http://www.w3.org/2000/svg";
  var COLORS = { element: "#A4DAC6", pin: "#F87171", rect: "#F87171", square: "#FCD34D" };
  var INKS = { element: "#0D1110", pin: "#1B0D0D", rect: "#1B0D0D", square: "#241C02" };
  var STRINGS = {
    en: {
      tools: "Tools", history: "History", zoom: "Zoom", language: "Language", screens: "Screens",
      notes: "Notes", close: "Close", annotations: "Annotations", toolSmart: "Smart", toolPin: "Element & Pin", toolRect: "Rectangle",
      toolSquare: "Square 1:1", toolSmartTitle: "Smart (V): click to snap to an element or place a pin; drag to mark a rectangle; Shift locks a square",
      toolPinTitle: "Element & Pin (P)", toolRectTitle: "Rectangle (R)", toolSquareTitle: "Square 1:1 (S)",
      toolPan: "Pan", toolPanTitle: "Pan (H): drag to move the canvas", dockPin: "Pin", dockRect: "Rect", dockExport: "Export",
      undoTitle: "Undo (" + MOD_EN + "+Z)", redoTitle: "Redo (" + REDO_EN + ")", zoomOutTitle: "Zoom out (-)",
      zoomInTitle: "Zoom in (+)", zoomFitTitle: "Fit (0)", zoom100Title: "Actual size (1)",
      fit: "Fit", dropImages: "Drop images", pasteToAdd: "to paste",
      dropzoneTitle: "Drop images, paste with " + MOD_EN + "+V, or click to choose", emptyTitle: "No images loaded.",
      emptyHint: "Drop images into the left panel or paste with", toolHintSmart: "Click to snap to an element or place a pin; drag to mark a rectangle (Shift locks square) · 2-finger swipe / Space+drag to pan · pinch / " + ZOOM_SCROLL_EN + " to zoom",
      toolHintPin: "Click to snap an annotation to an element, or place a pin if no element is found",
      toolHintRect: "Drag to mark a rectangle; hold Shift to lock a square",
      toolHintSquare: "Drag to mark a 1:1 square", toolHintPan: "Drag to pan · H",
      touchHintSmart: "Tap to snap to an element or place a pin; drag to mark · two-finger pinch to zoom and pan",
      touchHintPin: "Tap to snap to an element or place a pin",
      touchHintRect: "Drag to mark a rectangle",
      touchHintSquare: "Drag to mark a 1:1 square",
      touchHintPan: "Drag to pan · use two fingers to zoom and pan",
      element: "Element", pin: "Pin", rectangle: "Rectangle", square: "Square",
      commentPlaceholder: "Describe the UI change you want...", delete: "Delete", cancel: "Cancel",
      save: "Save", thisScreen: "This screen", allScreens: "All screens",
      exportInstructions: "Export & Copy Fix Prompt", fixInstructions: "Fix Instructions",
      closeTitle: "Close (Esc)", copyClipboard: "Copy to clipboard", added: "Added",
      emptyAnnotationsAll: "No annotations yet.", emptyAnnotationsScreen: "No annotations on this screen yet. Click or drag on the image to add one.",
      edit: "Edit", deleteTitle: "Delete", noName: "(unnamed)", noComment: "No note",
      imageLoadError: "Unable to load image", imageTypeError: "Only PNG, JPEG, and WebP images can be added",
      tooLarge: " exceeds 20 MB", addedToast: " added", addFailed: "Could not add image: ",
      imageReadError: "Unable to read image", noAnnotations: "There are no annotations yet",
      exporting: "Exporting images...", cropCount: " crop(s): ", copyFailed: "Select and copy from the text field",
      copiedInstructions: "Fix instructions copied", copyInstructionsFallback: "Select and copy from the text field",
      savedTo: "Saved to: ", savedInBrowser: "Saved in this browser. Use the buttons below to download the files.",
      exportFailed: "Could not export: ", saved: "Saved", browserSaved: "Saved in this browser",
      bakedPng: "Annotated PNG", cropPng: "Crop PNG", copied: "Copied",
      copyFailedShort: "Could not copy. Select the text and press " + MOD_EN + "+C to copy",
      browserDraft: "Browser draft", savedSession: "Saved session", modeServer: "Server",
      modeStatic: "Static", restoredFrom: "Restored ", restoredCount: " annotation(s) from ",
      loadFailed: "Could not load screens: ", uploadInvalid: "Could not add file: ",
      hintPan: "2-finger swipe / Space+drag to pan", hintZoom: "pinch / " + ZOOM_SCROLL_EN + " to zoom",
      interact: "Interact", annotate: "Annotate", viewport: "Viewport", route: "Route", reload: "Reload",
      speed: "Speed", freeze: "Freeze", resume: "Resume",
      presetDesktop: "Desktop 1440×900", presetTablet: "Tablet 820×1180", presetMobile: "Mobile 390×844",
    },
    ja: {
      tools: "ツール", history: "履歴", zoom: "ズーム", language: "言語", screens: "画面",
      notes: "注釈", close: "閉じる", annotations: "注釈一覧", toolSmart: "スマート", toolPin: "要素・ピン", toolRect: "矩形枠",
      toolSquare: "正方形 1:1", toolSmartTitle: "スマート (V)：クリックで要素に吸着またはピン、ドラッグで矩形、Shift で正方形",
      toolPinTitle: "要素・ピン (P)", toolRectTitle: "矩形枠 (R)", toolSquareTitle: "正方形 1:1 (S)",
      toolPan: "移動", toolPanTitle: "移動 (H)：ドラッグでキャンバスを移動", dockPin: "ピン", dockRect: "矩形", dockExport: "出力",
      undoTitle: "元に戻す (" + MOD_JA + "Z)", redoTitle: "やり直す (" + REDO_JA + ")", zoomOutTitle: "縮小 (-)",
      zoomInTitle: "拡大 (+)", zoomFitTitle: "画面に合わせる (0)", zoom100Title: "等倍 (1)",
      fit: "フィット", dropImages: "画像をドロップ", pasteToAdd: "で貼り付け",
      dropzoneTitle: "画像をドロップ、" + KBD_PASTE + " で貼り付け、またはクリックで選択", emptyTitle: "画像がありません。",
      emptyHint: "左の枠へドロップするか", toolHintSmart: "クリックで要素に吸着またはピンを配置／ドラッグで矩形（Shift で正方形）／2本指スワイプ・Space+ドラッグでパン／ピンチ・" + ZOOM_SCROLL_JA + "でズーム",
      toolHintPin: "クリックで要素に吸着した注釈を追加。要素がなければピンを配置",
      toolHintRect: "ドラッグで矩形を指定（Shift で正方形）",
      toolHintSquare: "ドラッグで 1:1 の正方形を指定", toolHintPan: "ドラッグで移動 · H",
      touchHintSmart: "タップで要素に吸着またはピンを配置、ドラッグで範囲指定 · 2本指でズームと移動",
      touchHintPin: "タップで要素に吸着、要素がなければピンを配置",
      touchHintRect: "ドラッグで矩形を指定",
      touchHintSquare: "ドラッグで 1:1 の正方形を指定",
      touchHintPan: "ドラッグで移動 · 2本指でズームと移動",
      element: "要素", pin: "ピン", rectangle: "矩形", square: "正方形",
      commentPlaceholder: "変更したい内容を入力してください", delete: "削除", cancel: "キャンセル",
      save: "保存", thisScreen: "この画面", allScreens: "全画面",
      exportInstructions: "修正指示を保存・コピー", fixInstructions: "修正指示",
      closeTitle: "閉じる (Esc)", copyClipboard: "クリップボードへコピー", added: "追加",
      emptyAnnotationsAll: "まだ注釈がありません。", emptyAnnotationsScreen: "この画面にはまだ注釈がありません。画像をクリックするかドラッグして追加します。",
      edit: "編集", deleteTitle: "削除", noName: "(名前なし)", noComment: "コメント未入力",
      imageLoadError: "画像を読み込めません", imageTypeError: "PNG / JPEG / WebP の画像だけ追加できます",
      tooLarge: " は 20 MB を超えています", addedToast: " を追加しました", addFailed: "追加できませんでした: ",
      imageReadError: "画像を読み込めません", noAnnotations: "まだ注釈がありません",
      exporting: "画像を書き出しています…", cropCount: " 件のクロップ: ", copyFailed: "下の欄から選択してコピーしてください",
      copiedInstructions: "修正指示をコピーしました", copyInstructionsFallback: "下の欄から選択してコピーしてください",
      savedTo: "保存先: ", savedInBrowser: "ブラウザに自動保存しました。ファイルは下のボタンから保存できます。",
      exportFailed: "書き出せませんでした: ", saved: "保存しました", browserSaved: "ブラウザに保存しました",
      bakedPng: "焼き込み PNG", cropPng: "クロップ PNG", copied: "コピーしました",
      copyFailedShort: "コピーできませんでした。選択して " + MOD_JA + "C でコピーしてください",
      browserDraft: "ブラウザの下書き", savedSession: "保存済みセッション", modeServer: "ローカル",
      modeStatic: "静的HTML", restoredFrom: "から ", restoredCount: " 件の注釈を復元しました",
      loadFailed: "画面を読み込めませんでした: ", uploadInvalid: "追加できませんでした: ",
      hintPan: "2本指スワイプ・Space+ドラッグでパン", hintZoom: "ピンチ・" + ZOOM_SCROLL_JA + "でズーム",
      interact: "操作", annotate: "注釈", viewport: "画面サイズ", route: "ルート", reload: "再読み込み",
      speed: "速度", freeze: "一時停止", resume: "再開",
      presetDesktop: "デスクトップ 1440×900", presetTablet: "タブレット 820×1180", presetMobile: "モバイル 390×844",
    },
  };
  var TAG_TRANSLATIONS = {
    "Layout / Spacing": "位置・余白", "Size": "サイズ", "Color / Style": "色・質感",
    "Copy / Text": "文言変更", "Visual Asset": "画像・素材", "Remove": "削除",
    "Motion / Timing": "動き・モーション",
  };
  var TOOL_HINTS = {};
  var activeStrings = STRINGS.en;

  function t(key) {
    return activeStrings[key] || STRINGS.en[key] || key;
  }

  function translatedTag(tag, lang) {
    var en = Object.keys(TAG_TRANSLATIONS).find(function (key) {
      return key === tag || TAG_TRANSLATIONS[key] === tag;
    });
    if (!en) return tag;
    return lang === "ja" ? TAG_TRANSLATIONS[en] : en;
  }

  function toolHintsFor(lang) {
    var strings = STRINGS[lang];
    return {
      smart: strings.toolHintSmart,
      pin: strings.toolHintPin,
      rect: strings.toolHintRect,
      square: strings.toolHintSquare,
      pan: strings.toolHintPan,
    };
  }

  function hintForTool(tool) {
    var strings = STRINGS[state.lang];
    if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) {
      return strings["touchHint" + tool.charAt(0).toUpperCase() + tool.slice(1)] || TOOL_HINTS[tool] || "";
    }
    return TOOL_HINTS[tool] || "";
  }
  var ICONS = {
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19l1-4 9.5-9.5 3 3L9 18z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };

  // ------------------------------------------------------------------ state

  var state = {
    screens: [],
    currentId: null,
    annotations: [],
    selectedId: null,
    tool: "smart",
    filter: "screen",
    zoom: 1,
    panX: 0,
    panY: 0,
    undo: [],
    redo: [],
    popover: null, // { id, isNew }
    hoverElement: null,
    space: false,
    seq: 1,
    lang: "en",
    liveMode: "interact",
    motionSpeed: 1,
    motionPaused: false,
  };
  var gesture = null;
  var activeTouches = new Map();
  var pinchEndedCooldown = false;
  var openDrawer = null;
  var layoutBreakpoint = null;
  var isLandscape = window.innerWidth > window.innerHeight;
  var imageCache = {};
  var activeToastRenderer = null;
  var statusMessage = null;
  var motionSyncRaf = 0;
  var lastInnerScrollAt = 0;

  var $ = function (id) {
    return document.getElementById(id);
  };
  var el = {
    title: $("title"),
    modeBadge: $("modeBadge"),
    thumbs: $("thumbs"),
    screenCount: $("screenCount"),
    dropzone: $("dropzone"),
    fileInput: $("fileInput"),
    stage: $("stage"),
    viewport: $("viewport"),
    world: $("world"),
    shot: $("shot"),
    liveFrame: $("liveFrame"),
    liveBar: $("liveBar"),
    liveReload: $("liveReload"),
    routeInput: $("routeInput"),
    viewportPreset: $("viewportPreset"),
    motionSpeed: $("motionSpeed"),
    motionFreeze: $("motionFreeze"),
    overlay: $("overlay"),
    hoverTag: $("hoverTag"),
    dims: $("dims"),
    hint: $("hint"),
    empty: $("empty"),
    popover: $("popover"),
    popBadge: $("popBadge"),
    popKind: $("popKind"),
    popMeta: $("popMeta"),
    popMotion: $("popMotion"),
    popTags: $("popTags"),
    popText: $("popText"),
    popDelete: $("popDelete"),
    popCancel: $("popCancel"),
    cards: $("cards"),
    annCount: $("annCount"),
    exportBtn: $("exportBtn"),
    status: $("status"),
    undoBtn: $("undoBtn"),
    redoBtn: $("redoBtn"),
    zoomLabel: $("zoomLabel"),
    modal: $("modal"),
    modalTitle: $("modalTitle"),
    modalSub: $("modalSub"),
    modalText: $("modalText"),
    modalFiles: $("modalFiles"),
    modalActions: $("modalActions"),
    modalCopy: $("modalCopy"),
    modalClose: $("modalClose"),
    toast: $("toast"),
    langToggle: document.querySelector(".lang-toggle"),
    drawerScrim: $("drawerScrim"),
  };

  // ------------------------------------------------------------------ helpers

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function normalizeWheelDelta(e) {
    var dx = e.deltaX;
    var dy = e.deltaY;
    if (e.deltaMode === 1) {
      dx *= 16;
      dy *= 16;
    } else if (e.deltaMode === 2) {
      var vh = el.viewport.clientHeight || 600;
      dx *= vh;
      dy *= vh;
    }
    return { dx: dx, dy: dy };
  }

  function panCanvasByWheel(dx, dy, shiftKey) {
    if (dx === 0 && shiftKey) {
      dx = dy;
      dy = 0;
    }
    state.panX -= dx;
    state.panY -= dy;
    state.hoverElement = null;
    el.hoverTag.hidden = true;
    applyTransform();
  }

  function canScrollInDirection(target, root, dx, dy) {
    var current = target && target.nodeType === 1 ? target : root;
    var result = { x: false, y: false, hasOverflowX: false, hasOverflowY: false };
    while (current) {
      if (current.nodeType === 1) {
        var doc = current.ownerDocument;
        var isDocumentRoot =
          current === root || (doc && (current === doc.documentElement || current === doc.body));
        var style = window.getComputedStyle(current);
        var overflowX = style.overflowX;
        var overflowY = style.overflowY;
        var canOverflowX = isDocumentRoot
          ? overflowX === "auto" || overflowX === "scroll" || overflowX === "visible"
          : overflowX === "auto" || overflowX === "scroll" || overflowX === "overlay";
        var canOverflowY = isDocumentRoot
          ? overflowY === "auto" || overflowY === "scroll" || overflowY === "visible"
          : overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay";
        var hasOverflowX = canOverflowX && current.scrollWidth > current.clientWidth + 1;
        var hasOverflowY = canOverflowY && current.scrollHeight > current.clientHeight + 1;
        result.hasOverflowX = result.hasOverflowX || hasOverflowX;
        result.hasOverflowY = result.hasOverflowY || hasOverflowY;
        if (
          hasOverflowX &&
          ((dx < 0 && current.scrollLeft > 0) ||
            (dx > 0 && current.scrollLeft + current.clientWidth < current.scrollWidth - 1))
        ) {
          result.x = true;
        }
        if (
          hasOverflowY &&
          ((dy < 0 && current.scrollTop > 0) ||
            (dy > 0 && current.scrollTop + current.clientHeight < current.scrollHeight - 1))
        ) {
          result.y = true;
        }
        if (current === root) break;
        var parent = current.assignedSlot || current.parentElement || current.parentNode;
        if (parent && parent.nodeType === 11 && parent.host) parent = parent.host;
        current = parent;
      } else if (current === root) {
        break;
      } else {
        current = current.host || current.parentNode;
      }
    }
    return result;
  }

  function shouldLetPrototypeScroll(target, root, dx, dy) {
    var scroll = canScrollInDirection(target, root, dx, dy);
    var vertical = Math.abs(dy) >= Math.abs(dx);
    if ((vertical && scroll.y) || (!vertical && scroll.x)) {
      lastInnerScrollAt = performance.now();
      return true;
    }
    if (
      performance.now() - lastInnerScrollAt < 220 &&
      ((vertical && scroll.hasOverflowY) || (!vertical && scroll.hasOverflowX))
    ) {
      return true;
    }
    return false;
  }

  function setLocalizedText(element, text) {
    if (!element) return;
    (element.querySelector(".i18n-label") || element).textContent = text;
  }

  function setStableLabel(element, enText, jaText, initialText) {
    if (!element) return;
    var stable = element.querySelector(".i18n-stable");
    if (stable) {
      setLocalizedText(stable, initialText);
      return;
    }
    stable = node("span", "i18n-stable");
    stable.setAttribute("data-en", enText);
    stable.setAttribute("data-ja", jaText);
    var label = node("span", "i18n-label", initialText);
    stable.appendChild(label);
    element.textContent = "";
    element.appendChild(stable);
  }

  function stabilizeCompoundButton(button, variants) {
    if (!button || button.classList.contains("has-stable-btn")) return;
    var content = node("span", "btn-content");
    while (button.firstChild) content.appendChild(button.firstChild);
    button.appendChild(content);
    variants.forEach(function (variant) {
      var sizer = node("span", "btn-sizer");
      sizer.setAttribute("aria-hidden", "true");
      if (variant.icon) sizer.appendChild(node("span", "sizer-icon"));
      var text = node("span", "sizer-text");
      text.setAttribute("data-text", variant.text);
      sizer.appendChild(text);
      if (variant.kbd) {
        var kbd = node("kbd", "sizer-kbd");
        kbd.setAttribute("data-text", variant.kbd);
        sizer.appendChild(kbd);
      }
      if (variant.count) {
        var count = node("span", "count sizer-count");
        count.setAttribute("data-text", variant.count);
        sizer.appendChild(count);
      }
      button.appendChild(sizer);
    });
    button.classList.add("has-stable-btn");
  }

  function initStableI18nWidths() {
    document.querySelectorAll(".topbar .tool").forEach(function (button) {
      var label = button.querySelector("[data-i18n]");
      var key = label && label.getAttribute("data-i18n");
      if (!key) return;
      var kbd = button.querySelector("kbd");
      stabilizeCompoundButton(button, [
        { icon: true, text: STRINGS.en[key] || label.textContent, kbd: kbd ? kbd.textContent : "" },
        { icon: true, text: STRINGS.ja[key] || label.textContent, kbd: kbd ? kbd.textContent : "" },
      ]);
    });
    document.querySelectorAll(".live-mode-button").forEach(function (button) {
      var label = button.querySelector("[data-i18n]");
      var key = label && label.getAttribute("data-i18n");
      if (!key) return;
      var kbd = button.querySelector("kbd");
      stabilizeCompoundButton(button, [
        { text: STRINGS.en[key] || label.textContent, kbd: kbd ? kbd.textContent : "" },
        { text: STRINGS.ja[key] || label.textContent, kbd: kbd ? kbd.textContent : "" },
      ]);
    });
    if (el.motionFreeze) {
      stabilizeCompoundButton(el.motionFreeze, [
        { text: STRINGS.en.resume, kbd: "F" },
        { text: STRINGS.ja.freeze, kbd: "F" },
      ]);
    }
    document.querySelectorAll(".drawer-toggle").forEach(function (button) {
      var label = button.querySelector("[data-i18n]");
      var key = label && label.getAttribute("data-i18n");
      if (!key) return;
      stabilizeCompoundButton(button, [
        { text: STRINGS.en[key] || label.textContent, count: "99" },
        { text: STRINGS.ja[key] || label.textContent, count: "99" },
      ]);
    });

    ["#zoomFit", "#liveReload", ".panel .seg button", ".live-control > span", ".filmstrip .pane-head > span"].forEach(function (selector) {
      document.querySelectorAll(selector).forEach(function (element) {
        if (!element.hasAttribute("data-i18n")) return;
        var key = element.getAttribute("data-i18n");
        setStableLabel(element, STRINGS.en[key] || element.textContent, STRINGS.ja[key] || element.textContent, STRINGS.en[key] || element.textContent);
      });
    });
    setStableLabel(
      el.modeBadge,
      STATIC ? STRINGS.en.modeStatic : STRINGS.en.modeServer,
      STATIC ? STRINGS.ja.modeStatic : STRINGS.ja.modeServer,
      STATIC ? STRINGS.en.modeStatic : STRINGS.en.modeServer
    );
  }

  function currentScreen() {
    for (var i = 0; i < state.screens.length; i++) if (state.screens[i].id === state.currentId) return state.screens[i];
    return null;
  }

  function screenById(id) {
    for (var i = 0; i < state.screens.length; i++) if (state.screens[i].id === id) return state.screens[i];
    return null;
  }

  function annotationById(id) {
    for (var i = 0; i < state.annotations.length; i++) if (state.annotations[i].id === id) return state.annotations[i];
    return null;
  }

  function newId() {
    var id;
    do {
      id = "a" + state.seq++;
    } while (annotationById(id));
    return id;
  }

  function renumber() {
    state.annotations.forEach(function (a, i) {
      a.n = i + 1;
    });
  }

  function node(tag, className, text) {
    var n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }

  function svg(tag, attrs, parent) {
    var n = document.createElementNS(SVG_NS, tag);
    for (var key in attrs) if (attrs[key] != null) n.setAttribute(key, String(attrs[key]));
    if (parent) parent.appendChild(n);
    return n;
  }

  var toastTimer = 0;
  function toast(message, isError, renderer) {
    activeToastRenderer = renderer || null;
    el.toast.textContent = message;
    el.toast.classList.toggle("error", !!isError);
    el.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.toast.classList.remove("show");
      activeToastRenderer = null;
    }, 2600);
  }

  function setStatus(key, value) {
    statusMessage = key ? { key: key, value: value } : null;
    if (!statusMessage) {
      el.status.textContent = "";
      return;
    }
    if (key === "exporting" || key === "savedInBrowser") {
      el.status.textContent = t(key);
    } else if (key === "savedTo" || key === "exportFailed") {
      el.status.textContent = t(key) + (value || "");
    } else if (key === "restored") {
      el.status.textContent =
        state.lang === "ja"
          ? t(value.source) + "から " + value.count + " 件の注釈を復元しました"
          : "Restored " + value.count + " annotation(s) from " + t(value.source);
    }
  }

  function storageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function storageSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch (e) {
      return false;
    }
  }

  function kindLabel(kind) {
    return Format.KIND_LABELS[state.lang][kind] || kind;
  }

  function renderPopoverTags() {
    if (!state.popover) return;
    el.popTags.textContent = "";
    Format.getTags(state.lang).forEach(function (tag) {
      var selected = state.popover.tags.some(function (value) {
        return translatedTag(value, state.lang) === tag;
      });
      var b = node("button", "tag" + (selected ? " on" : ""), tag);
      b.type = "button";
      b.addEventListener("click", function () {
        var index = state.popover.tags.findIndex(function (value) {
          return translatedTag(value, state.lang) === tag;
        });
        if (index >= 0) state.popover.tags.splice(index, 1);
        else state.popover.tags.push(tag);
        b.classList.toggle("on", index < 0);
      });
      el.popTags.appendChild(b);
    });
  }

  function applyLanguage(lang, persist) {
    state.lang = lang === "ja" ? "ja" : "en";
    activeStrings = STRINGS[state.lang];
    TOOL_HINTS = toolHintsFor(state.lang);
    document.documentElement.lang = state.lang;
    document.querySelectorAll("[data-i18n]").forEach(function (element) {
      setLocalizedText(element, t(element.getAttribute("data-i18n")));
    });
    document.querySelectorAll("[data-i18n-title]").forEach(function (element) {
      element.title = t(element.getAttribute("data-i18n-title"));
    });
    document.querySelectorAll("[data-i18n-aria-label]").forEach(function (element) {
      element.setAttribute("aria-label", t(element.getAttribute("data-i18n-aria-label")));
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach(function (element) {
      element.setAttribute("placeholder", t(element.getAttribute("data-i18n-placeholder")));
    });
    document.querySelectorAll("[data-kbd]").forEach(function (element) {
      var kind = element.getAttribute("data-kbd");
      element.textContent = kind === "paste" ? KBD_PASTE : kind === "save" ? KBD_SAVE : element.textContent;
    });
    setLocalizedText(el.modeBadge, STATIC ? t("modeStatic") : t("modeServer"));
    if (el.langToggle) {
      el.langToggle.querySelectorAll("[data-lang]").forEach(function (button) {
        var active = button.getAttribute("data-lang") === state.lang;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
      });
    }
    state.annotations.forEach(function (annotation) {
      annotation.tags = (annotation.tags || []).map(function (tag) {
        return translatedTag(tag, state.lang);
      });
    });
    if (state.popover) {
      state.popover.tags = state.popover.tags.map(function (tag) {
        return translatedTag(tag, state.lang);
      });
      var current = annotationById(state.popover.id);
      if (current) el.popKind.textContent = kindLabel(current.kind);
      renderPopoverTags();
    }
    el.modalTitle.textContent = t("fixInstructions");
    el.modalCopy.textContent = t("copyClipboard");
    if (el.viewportPreset) {
      el.viewportPreset.options[0].textContent = t("presetDesktop");
      el.viewportPreset.options[1].textContent = t("presetTablet");
      el.viewportPreset.options[2].textContent = t("presetMobile");
    }
    if (activeToastRenderer && el.toast.classList.contains("show")) el.toast.textContent = activeToastRenderer();
    document.querySelectorAll(".dl[data-download-key]").forEach(function (button) {
      button.lastChild.textContent = t(button.getAttribute("data-download-key"));
    });
    renderTools();
    renderMotionControls();
    renderAll();
    if (statusMessage) setStatus(statusMessage.key, statusMessage.value);
    if (persist) storageSet("ui-fixer:lang", state.lang);
  }

  function api(path, body) {
    var init = { headers: {} };
    if (body !== undefined) {
      init.method = "POST";
      init.headers["content-type"] = "application/json";
      init.headers["x-ui-fixer-token"] = TOKEN;
      init.body = JSON.stringify(body);
    }
    return fetch((CONFIG.apiBase || "") + path, init).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) throw new Error(data && data.error ? data.error : "HTTP " + res.status);
        return data;
      });
    });
  }

  function elementsOf(screen) {
    if (!screen || !screen.elements || !screen.elements.elements) return [];
    if (screen._elements) return screen._elements;
    var doc = screen.elements;
    var sx = doc.width ? screen.width / doc.width : 1;
    var sy = doc.height ? screen.height / doc.height : 1;
    var limit = screen.width * screen.height * 0.9;
    screen._elements = doc.elements
      .map(function (e) {
        var f = e.frame;
        return {
          role: e.role,
          subrole: e.subrole,
          label: e.label || e.value,
          title: e.title,
          identifier: e.identifier,
          rect: [Math.round(f[0] * sx), Math.round(f[1] * sy), Math.round(f[2] * sx), Math.round(f[3] * sy)],
        };
      })
      .filter(function (e) {
        return e.rect[2] > 0 && e.rect[3] > 0 && e.rect[2] * e.rect[3] < limit;
      })
      .sort(function (a, b) {
        return a.rect[2] * a.rect[3] - b.rect[2] * b.rect[3];
      });
    return screen._elements;
  }

  function liveSelector(elm, doc) {
    if (elm.getAttribute("data-testid")) {
      var testId = elm.getAttribute("data-testid").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      return '[data-testid="' + testId + '"]';
    }
    if (elm.id) return "#" + (window.CSS && CSS.escape ? CSS.escape(elm.id) : elm.id.replace(/([^a-zA-Z0-9_-])/g, "\\$1"));
    var parts = [];
    var current = elm;
    while (current && current.nodeType === 1 && parts.length < 4) {
      var part = current.tagName.toLowerCase();
      var classes = Array.prototype.filter.call(current.classList || [], function (name) {
        return /^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(name);
      }).slice(0, 2);
      if (classes.length) part += "." + classes.join(".");
      var siblings = current.parentElement ? Array.prototype.filter.call(current.parentElement.children, function (child) {
        return child.tagName === current.tagName;
      }) : [];
      if (siblings.length > 1) part += ":nth-of-type(" + (siblings.indexOf(current) + 1) + ")";
      parts.unshift(part);
      var selector = parts.join(" > ");
      try {
        if (doc.querySelectorAll(selector).length === 1) return selector;
      } catch (e) {}
      current = current.parentElement;
    }
    return parts.join(" > ");
  }

  function extractMotionInfo(target, doc) {
    var details = [];
    var animations = [];
    var cssDurationMs = function (value) {
      var amount = parseFloat(value);
      if (!Number.isFinite(amount)) return "";
      return Math.round(amount * (/ms\s*$/i.test(value) ? 1 : 1000)) + "ms";
    };
    try {
      if (target && target.getAnimations) animations = target.getAnimations();
      var ancestor = target && target.parentElement;
      var depth = 0;
      while (!animations.length && ancestor && ancestor.nodeType === 1 && depth < 3) {
        animations = ancestor.getAnimations ? ancestor.getAnimations() : [];
        ancestor = ancestor.parentElement;
        depth++;
      }
    } catch (e) {
      animations = [];
    }
    animations.slice(0, 3).forEach(function (anim) {
      try {
        var timing = anim.effect && anim.effect.getTiming ? anim.effect.getTiming() : {};
        var duration = Number(timing.duration);
        var easing = timing.easing;
        if (anim.animationName && (!easing || easing === "linear") && anim.effect && anim.effect.getKeyframes) {
          var keyframes = anim.effect.getKeyframes();
          if (keyframes && keyframes.length > 0 && keyframes[0].easing) {
            easing = keyframes[0].easing;
          }
        }
        var name = anim.animationName || anim.transitionProperty || "animation";
        var part = name;
        if (Number.isFinite(duration)) part += " " + Math.round(duration) + "ms";
        if (easing) part += " " + easing;
        if (anim.playState) part += " " + anim.playState;
        var currentTime = typeof anim.currentTime === "number" ? anim.currentTime : NaN;
        if (Number.isFinite(duration) && duration > 0 && Number.isFinite(currentTime)) {
          part += " " + Math.round((currentTime / duration) * 100) + "%";
        }
        details.push(part);
      } catch (e) {}
    });
    if (!details.length && target && doc && doc.defaultView) {
      try {
        var style = doc.defaultView.getComputedStyle(target);
        var transitionDuration = style.transitionDuration;
        var animationName = style.animationName;
        if (transitionDuration && transitionDuration.split(",").some(function (value) { return parseFloat(value) > 0; })) {
          var transitionMs = cssDurationMs(transitionDuration.split(",")[0].trim());
          details.push(
            (style.transitionProperty || "transition").split(",")[0].trim() + " " +
            transitionMs + " " +
            (style.transitionTimingFunction || "ease")
          );
        }
        if (animationName && animationName !== "none") {
          var animationMs = cssDurationMs((style.animationDuration || "").split(",")[0].trim());
          details.push(
            animationName.split(",")[0].trim() + " " + animationMs + " " +
            (style.animationTimingFunction || "ease")
          );
        }
      } catch (e) {}
    }
    if (state.motionSpeed !== 1) details.push("speed=" + state.motionSpeed + "x");
    if (state.motionPaused) details.push("frozen");
    return details.join(" · ").trim().slice(0, 500);
  }

  function liveElementAt(screen, ix, iy) {
    if (!screen || (screen.kind !== "html" && screen.kind !== "url")) return null;
    try {
      var doc = el.liveFrame.contentDocument;
      if (!doc) return null;
      var target = doc.elementFromPoint(ix, iy);
      if (!target) return null;
      var semantic = "button,a[href],input,textarea,select,[role],[data-testid],h1,h2,h3,h4,h5,h6,label,img,nav,header,section,article";
      var chosen = null;
      var current = target;
      while (current && current !== doc.documentElement) {
        if (current.matches && current.matches(semantic)) {
          chosen = current;
          break;
        }
        current = current.parentElement;
      }
      if (!chosen) {
        current = target;
        while (current && current !== doc.documentElement) {
          var bounds = current.getBoundingClientRect();
          if (bounds.width > 0 && bounds.height > 0 && bounds.width * bounds.height < screen.width * screen.height * 0.9) {
            chosen = current;
            break;
          }
          current = current.parentElement;
        }
      }
      if (!chosen) chosen = target;
      var motion = extractMotionInfo(chosen, doc);
      var r = chosen.getBoundingClientRect();
      var x = clamp(r.left, 0, screen.width);
      var y = clamp(r.top, 0, screen.height);
      var right = clamp(r.right, 0, screen.width);
      var bottom = clamp(r.bottom, 0, screen.height);
      var tag = chosen.tagName.toLowerCase();
      var role = chosen.getAttribute("role") || (tag === "a" ? "link" : tag === "button" ? "button" : tag);
      var label = chosen.getAttribute("aria-label") || chosen.getAttribute("alt") || (chosen.innerText || chosen.textContent || "").trim().replace(/\s+/g, " ").slice(0, 200);
      var route = screen.kind === "url" ? liveRoute() : "";
      return {
        role: role,
        tag: tag,
        label: label,
        title: chosen.getAttribute("title") || "",
        identifier: chosen.getAttribute("data-testid") || chosen.id || "",
        selector: liveSelector(chosen, doc),
        rect: [
          Math.round(x),
          Math.round(y),
          Math.round(Math.max(0, right - x)),
          Math.round(Math.max(0, bottom - y)),
        ],
        route: route,
        viewport: screen.width + "x" + screen.height,
        motion: motion,
      };
    } catch (e) {
      return null;
    }
  }

  function elementAt(screen, x, y) {
    if (screen && (screen.kind === "html" || screen.kind === "url")) return liveElementAt(screen, x, y);
    var list = elementsOf(screen);
    for (var i = 0; i < list.length; i++) {
      var r = list[i].rect;
      if (x >= r[0] && y >= r[1] && x <= r[0] + r[2] && y <= r[1] + r[3]) return list[i];
    }
    return null;
  }

  function elementMeta(e) {
    if (!e) return null;
    var meta = {};
    ["role", "subrole", "tag", "label", "title", "identifier", "selector"].forEach(function (k) {
      if (e[k]) meta[k] = String(e[k]);
    });
    return meta;
  }

  function shortRole(role) {
    return role ? String(role).replace(/^AX/, "") : "element";
  }

  function pctText(a, screen) {
    var p = Format.pctRect(a.rect, screen.width, screen.height);
    if (a.kind === "pin") return "(" + a.rect[0] + ", " + a.rect[1] + ") px · " + p[0] + "%, " + p[1] + "%";
    return "[" + a.rect.join(", ") + "] px · " + p.map(function (v) {
      return v + "%";
    }).join(", ");
  }

  // ------------------------------------------------------------------ history & persistence

  function snapshot() {
    return JSON.stringify(state.annotations);
  }

  function pushHistory() {
    state.undo.push(snapshot());
    if (state.undo.length > 200) state.undo.shift();
    state.redo = [];
  }

  function restore(json) {
    state.annotations = JSON.parse(json);
    if (state.selectedId && !annotationById(state.selectedId)) state.selectedId = null;
    renumber();
  }

  function undo() {
    if (!state.undo.length) return;
    closePopover(false);
    state.redo.push(snapshot());
    restore(state.undo.pop());
    changed();
  }

  function redo() {
    if (!state.redo.length) return;
    closePopover(false);
    state.undo.push(snapshot());
    restore(state.redo.pop());
    changed();
  }

  function draftKey() {
    return (CONFIG.storageKey || "ui-fixer") + ":draft";
  }

  var saveTimer = 0;
  function scheduleDraftSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      storageSet(draftKey(), JSON.stringify({ savedAt: new Date().toISOString(), annotations: state.annotations }));
    }, 250);
  }

  function changed() {
    renumber();
    scheduleDraftSave();
    renderAll();
  }

  // ------------------------------------------------------------------ view transform

  function viewportSize() {
    return { w: el.viewport.clientWidth, h: el.viewport.clientHeight };
  }

  function applyTransform() {
    el.world.style.transform = "translate(" + state.panX + "px," + state.panY + "px) scale(" + state.zoom + ")";
    el.world.classList.toggle("pixelated", state.zoom >= 2);
    el.zoomLabel.textContent = Math.round(state.zoom * 100) + "%";
    renderOverlay();
    positionPopover();
  }

  function fit() {
    var s = currentScreen();
    if (!s) return;
    var v = viewportSize();
    var pad = Math.min(48, Math.max(12, Math.round(Math.min(v.w, v.h) * 0.06)));
    state.zoom = clamp(Math.min((v.w - pad * 2) / s.width, (v.h - pad * 2) / s.height), 0.05, 2);
    state.panX = Math.round((v.w - s.width * state.zoom) / 2);
    state.panY = Math.round((v.h - s.height * state.zoom) / 2);
    applyTransform();
  }

  function zoomTo(z, cx, cy) {
    var v = viewportSize();
    if (cx == null) cx = v.w / 2;
    if (cy == null) cy = v.h / 2;
    var nz = clamp(z, 0.05, 8);
    var ix = (cx - state.panX) / state.zoom;
    var iy = (cy - state.panY) / state.zoom;
    state.zoom = nz;
    state.panX = cx - ix * nz;
    state.panY = cy - iy * nz;
    applyTransform();
  }

  function toImage(clientX, clientY) {
    var r = el.viewport.getBoundingClientRect();
    return { x: (clientX - r.left - state.panX) / state.zoom, y: (clientY - r.top - state.panY) / state.zoom };
  }

  function toView(x, y) {
    return { x: x * state.zoom + state.panX, y: y * state.zoom + state.panY };
  }

  function centerOn(a) {
    var v = viewportSize();
    var cx = a.rect[0] + a.rect[2] / 2;
    var cy = a.rect[1] + a.rect[3] / 2;
    state.panX = v.w / 2 - cx * state.zoom;
    state.panY = v.h / 2 - cy * state.zoom;
    applyTransform();
  }

  // ------------------------------------------------------------------ rendering

  function renderAll() {
    renderThumbs();
    renderStage();
    renderCards();
    el.undoBtn.disabled = !state.undo.length;
    el.redoBtn.disabled = !state.redo.length;
  }

  function countFor(screenId) {
    var n = 0;
    state.annotations.forEach(function (a) {
      if (a.screenId === screenId) n++;
    });
    return n;
  }

  function renderThumbs() {
    el.screenCount.textContent = String(state.screens.length);
    $("mobileScreenCount").textContent = String(state.screens.length);
    el.thumbs.textContent = "";
    state.screens.forEach(function (s) {
      var b = node("button", "thumb" + (s.id === state.currentId ? " active" : ""));
      b.type = "button";
      b.title = s.name + " (" + s.width + " × " + s.height + ")";
      if (s.kind === "image" || !s.kind) {
        var img = node("img");
        img.src = s.url;
        img.alt = "";
        img.loading = "lazy";
        img.draggable = false;
        b.appendChild(img);
      } else {
        b.appendChild(node("div", "thumb-live", s.kind === "url" ? "LIVE" : "HTML"));
      }
      b.appendChild(node("span", "thumb-name", s.name));
      if (s.source !== "dir") b.appendChild(node("span", "thumb-source", t("added")));
      var n = countFor(s.id);
      if (n) b.appendChild(node("span", "thumb-count", String(n)));
      b.addEventListener("click", function () {
        selectScreen(s.id);
        closeDrawers();
      });
      el.thumbs.appendChild(b);
    });
  }

  var shownScreenId = null;
  function liveRoute() {
    try {
      var loc = el.liveFrame.contentWindow.location;
      return loc.pathname + loc.search + loc.hash;
    } catch (e) {
      return "";
    }
  }

  function isLiveScreen(screen) {
    return !!screen && (screen.kind === "html" || screen.kind === "url");
  }

  function renderMotionControls() {
    if (el.motionSpeed) el.motionSpeed.value = String(state.motionSpeed);
    if (el.motionFreeze) {
      el.motionFreeze.classList.toggle("frozen", state.motionPaused);
      el.motionFreeze.setAttribute("aria-pressed", String(state.motionPaused));
      var label = el.motionFreeze.querySelector("[data-i18n]");
      if (label) {
        var key = state.motionPaused ? "resume" : "freeze";
        label.setAttribute("data-i18n", key);
        setLocalizedText(label, t(key));
      }
    }
    el.stage.classList.toggle("frozen", state.motionPaused && isLiveScreen(currentScreen()));
  }

  function stopMotionSync() {
    if (motionSyncRaf) cancelAnimationFrame(motionSyncRaf);
    motionSyncRaf = 0;
  }

  function syncMotionLoop() {
    var shouldSync = isLiveScreen(currentScreen()) && (state.motionSpeed !== 1 || state.motionPaused);
    if (!shouldSync) {
      stopMotionSync();
      return;
    }
    if (motionSyncRaf) return;
    var tick = function () {
      motionSyncRaf = 0;
      if (!isLiveScreen(currentScreen()) || (state.motionSpeed === 1 && !state.motionPaused)) return;
      applyMotionControl();
      motionSyncRaf = requestAnimationFrame(tick);
    };
    motionSyncRaf = requestAnimationFrame(tick);
  }

  function applyMotionControl() {
    try {
      var doc = el.liveFrame && el.liveFrame.contentDocument;
      if (!doc || !doc.getAnimations) return;
      doc.getAnimations().forEach(function (anim) {
        try {
          if (anim.playbackRate !== state.motionSpeed) {
            try {
              anim.playbackRate = state.motionSpeed;
            } catch (e) {
              if (anim.updatePlaybackRate) anim.updatePlaybackRate(state.motionSpeed);
            }
          }
          if (state.motionPaused) {
            if (anim.playState === "running") {
              anim.pause();
              anim.__uiFixerPaused = true;
            }
          } else if (anim.__uiFixerPaused && anim.playState === "paused") {
            anim.play();
            delete anim.__uiFixerPaused;
          }
        } catch (e) {}
      });
    } catch (e) {}
  }

  function toggleMotionFreeze() {
    if (!isLiveScreen(currentScreen())) return;
    state.motionPaused = !state.motionPaused;
    state.liveMode = state.motionPaused ? "annotate" : "interact";
    applyMotionControl();
    renderMotionControls();
    renderTools();
    renderOverlay();
    syncMotionLoop();
  }

  function resetMotionFreeze() {
    if (!state.motionPaused) return;
    state.motionPaused = false;
    state.liveMode = "interact";
    applyMotionControl();
    renderMotionControls();
    renderTools();
    syncMotionLoop();
  }

  function syncLiveControls(screen) {
    if (!screen || (screen.kind !== "html" && screen.kind !== "url")) return;
    el.routeInput.readOnly = screen.kind === "html";
    el.routeInput.value = screen.kind === "url" ? (liveRoute() || screen.url || "/") : screen.name;
    el.routeInput.setAttribute("aria-label", screen.kind === "url" ? t("route") : screen.name);
    el.viewportPreset.value = screen.width + "x" + screen.height;
  }

  function renderStage() {
    var s = currentScreen();
    el.empty.hidden = !!s;
    el.viewport.hidden = !s;
    var live = !!s && (s.kind === "html" || s.kind === "url");
    el.liveBar.hidden = !live;
    el.stage.classList.toggle("has-live", live);
    renderMotionControls();
    el.viewport.classList.toggle("live-interact", live && state.liveMode === "interact");
    el.viewport.classList.toggle("live-annotate", live && state.liveMode === "annotate");
    el.overlay.style.pointerEvents = live && state.liveMode === "interact" ? "none" : "";
    if (!s) {
      el.hint.textContent = "";
      return;
    }
    if (shownScreenId !== s.id) {
      shownScreenId = s.id;
      el.shot.width = s.width;
      el.shot.height = s.height;
      el.shot.hidden = live;
      el.liveFrame.hidden = !live;
      el.liveFrame.style.width = s.width + "px";
      el.liveFrame.style.height = s.height + "px";
      if (s.kind === "html") {
        if (s.html != null) {
          el.liveFrame.removeAttribute("src");
          el.liveFrame.srcdoc = s.html;
        } else {
          el.liveFrame.removeAttribute("srcdoc");
          el.liveFrame.src = s.url;
        }
      } else if (s.kind === "url") {
        el.liveFrame.removeAttribute("srcdoc");
        el.liveFrame.src = s.url;
      } else {
        el.shot.src = s.url;
        el.liveFrame.removeAttribute("srcdoc");
        el.liveFrame.src = "about:blank";
      }
      syncLiveControls(s);
      fit();
    }
    syncMotionLoop();
    el.hint.textContent = hintForTool(state.tool);
    renderOverlay();
  }

  el.liveFrame.addEventListener("load", function () {
    var screen = currentScreen();
    if (screen && screen.kind === "url") {
      screen.url = liveRoute() || screen.url;
      syncLiveControls(screen);
    }
    try {
      var doc = el.liveFrame.contentDocument;
      if (doc && !doc.__uiFixerControlsBound) {
        doc.__uiFixerControlsBound = true;
        doc.addEventListener("keydown", function (event) {
          if (event.metaKey || event.ctrlKey || event.altKey || (event.target && event.target.isContentEditable)) return;
          if (event.target && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
          if ((event.key === "f" || event.key === "F") && !state.popover && el.modal.hidden) {
            toggleMotionFreeze();
            return;
          }
          if (event.key.toLowerCase() === "i" || event.key.toLowerCase() === "a") {
            state.liveMode = event.key.toLowerCase() === "i" ? "interact" : "annotate";
            renderTools();
          }
        });
        doc.addEventListener("wheel", function (event) {
          if (event.ctrlKey || event.metaKey) {
            event.preventDefault();
            var frameRect = el.liveFrame.getBoundingClientRect();
            var viewportRect = el.viewport.getBoundingClientRect();
            var amount = clamp(event.deltaY, -100, 100);
            var factor = Math.exp(-amount * (event.ctrlKey ? 0.01 : 0.004));
            zoomTo(state.zoom * factor, frameRect.left - viewportRect.left + event.clientX * state.zoom, frameRect.top - viewportRect.top + event.clientY * state.zoom);
            return;
          }
          var delta = normalizeWheelDelta(event);
          if (state.space || state.tool === "pan") {
            event.preventDefault();
            panCanvasByWheel(delta.dx, delta.dy, event.shiftKey);
            return;
          }
          var root = doc.scrollingElement || doc.documentElement || doc.body;
          if (shouldLetPrototypeScroll(event.target, root, delta.dx, delta.dy)) return;
          event.preventDefault();
          panCanvasByWheel(delta.dx, delta.dy, event.shiftKey);
        }, { passive: false });
      }
      if (doc && !doc.__uiFixerMotionBound) {
        doc.__uiFixerMotionBound = true;
        ["transitionrun", "transitionstart", "animationstart"].forEach(function (eventName) {
          doc.addEventListener(eventName, applyMotionControl, true);
        });
      }
      applyMotionControl();
      syncMotionLoop();
    } catch (e) {}
  });

  el.motionSpeed.addEventListener("change", function () {
    var speed = Number(el.motionSpeed.value);
    if (![1, 0.5, 0.25, 0.1].includes(speed)) return;
    state.motionSpeed = speed;
    applyMotionControl();
    syncMotionLoop();
  });
  el.motionFreeze.addEventListener("click", toggleMotionFreeze);
  document.querySelectorAll("[data-live-mode]").forEach(function (button) {
    button.addEventListener("click", function () {
      state.liveMode = button.getAttribute("data-live-mode");
      renderTools();
      renderOverlay();
    });
  });
  el.viewportPreset.addEventListener("change", function () {
    var screen = currentScreen();
    var dimensions = /^(\d+)x(\d+)$/.exec(el.viewportPreset.value);
    if (!screen || !dimensions) return;
    screen.width = Number(dimensions[1]);
    screen.height = Number(dimensions[2]);
    el.liveFrame.style.width = screen.width + "px";
    el.liveFrame.style.height = screen.height + "px";
    fit();
    renderAll();
  });
  function navigateLiveRoute() {
    var screen = currentScreen();
    if (!screen || screen.kind !== "url") return;
    var raw = el.routeInput.value.trim();
    if (raw.startsWith("//") || raw.startsWith("/\\")) return;
    try {
      var parsed = /^https?:\/\//i.test(raw) ? new URL(raw) : new URL(raw.charAt(0) === "/" ? raw : "/" + raw, window.location.origin);
      if (parsed.pathname.startsWith("//") || parsed.pathname.startsWith("/\\")) return;
      resetMotionFreeze();
      el.liveFrame.src = parsed.pathname + parsed.search + parsed.hash;
    } catch (e) {
      return;
    }
  }
  el.routeInput.addEventListener("keydown", function (event) {
    if (event.key === "Enter") {
      event.preventDefault();
      navigateLiveRoute();
    }
  });
  el.liveReload.addEventListener("click", function () {
    resetMotionFreeze();
    try {
      el.liveFrame.contentWindow.location.reload();
    } catch (e) {
      var screen = currentScreen();
      if (screen) el.liveFrame.src = screen.url;
    }
  });

  function renderOverlay() {
    var s = currentScreen();
    var o = el.overlay;
    while (o.firstChild) o.removeChild(o.firstChild);
    if (!s) return;

    // Hover highlight of an element.
    if (state.hoverElement && !gesture) {
      var r = state.hoverElement.rect;
      var p = toView(r[0], r[1]);
      svg("rect", {
        x: p.x, y: p.y, width: r[2] * state.zoom, height: r[3] * state.zoom, rx: 3,
        fill: "rgba(164,218,198,0.10)", stroke: "#A4DAC6", "stroke-width": 1.5, "stroke-dasharray": "5 3",
      }, o);
    }

    state.annotations.forEach(function (a) {
      if (a.screenId !== s.id) return;
      drawAnnotation(o, a, a.id === state.selectedId);
    });

    // Drag preview.
    if (gesture && gesture.type === "create" && gesture.moved && gesture.preview) {
      var pr = gesture.preview;
      var q = toView(pr.rect[0], pr.rect[1]);
      var color = COLORS[pr.kind];
      svg("rect", {
        x: q.x, y: q.y, width: pr.rect[2] * state.zoom, height: pr.rect[3] * state.zoom,
        fill: pr.kind === "square" ? "rgba(252,211,77,0.10)" : "rgba(248,113,113,0.10)",
        stroke: color, "stroke-width": 2, "stroke-dasharray": "6 4",
      }, o);
    }
  }

  function drawAnnotation(o, a, selected) {
    var color = COLORS[a.kind];
    var g = svg("g", { class: "ann", "data-ann": a.id }, o);
    if (a.kind === "pin") {
      var c = toView(a.rect[0], a.rect[1]);
      svg("path", {
        d: "M" + c.x + " " + c.y + " l-9 -14 a11 11 0 1 1 18 0 z",
        fill: color, stroke: selected ? "#E4EBE8" : "#0D1110", "stroke-width": selected ? 2 : 1.2,
      }, g);
      var t = svg("text", { x: c.x, y: c.y - 19, "text-anchor": "middle", "dominant-baseline": "central", fill: INKS.pin }, g);
      t.textContent = String(a.n);
      return;
    }
    var p = toView(a.rect[0], a.rect[1]);
    var w = Math.max(1, a.rect[2] * state.zoom);
    var h = Math.max(1, a.rect[3] * state.zoom);
    // A transparent band makes the outline easy to grab.
    svg("rect", { x: p.x, y: p.y, width: w, height: h, fill: hexA(color, selected ? 0.16 : 0.08), stroke: "none" }, g);
    svg("rect", { x: p.x, y: p.y, width: w, height: h, fill: "none", stroke: "transparent", "stroke-width": 10 }, g);
    svg("rect", {
      x: p.x, y: p.y, width: w, height: h, rx: a.kind === "element" ? 3 : 1,
      fill: "none", stroke: color, "stroke-width": selected ? 2.5 : 2,
    }, g);
    var label = String(a.n);
    var bw = 12 + label.length * 7;
    var bx = p.x - 1;
    // Above the box; below it when the box touches the top edge, so the number never covers the target.
    var by = p.y - 22;
    var topEdge = toView(0, 0).y;
    if (by < topEdge) by = p.y + h + 2;
    svg("rect", { x: bx, y: by, width: bw, height: 20, rx: 10, fill: color }, g);
    var t2 = svg("text", { x: bx + bw / 2, y: by + 10.5, "text-anchor": "middle", "dominant-baseline": "central", fill: INKS[a.kind] }, g);
    t2.textContent = label;
    if (selected) {
      [["nw", p.x, p.y], ["ne", p.x + w, p.y], ["sw", p.x, p.y + h], ["se", p.x + w, p.y + h]].forEach(function (hd) {
        svg("rect", {
          class: "handle-hit " + hd[0], "data-handle": hd[0], "data-ann": a.id,
          x: hd[1] - 14, y: hd[2] - 14, width: 28, height: 28, rx: 14,
          fill: "transparent", stroke: "none",
        }, o);
        svg("rect", {
          class: "handle " + hd[0], "data-handle": hd[0], "data-ann": a.id,
          x: hd[1] - 5, y: hd[2] - 5, width: 10, height: 10, rx: 2,
          fill: "#0D1110", stroke: color, "stroke-width": 2,
        }, o);
      });
    }
  }

  function hexA(hex, alpha) {
    var n = parseInt(hex.slice(1), 16);
    return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + alpha + ")";
  }

  function renderCards() {
    var s = currentScreen();
    var list = state.annotations.filter(function (a) {
      return state.filter === "all" || (s && a.screenId === s.id);
    });
    el.annCount.textContent = String(list.length);
    $("mobileAnnCount").textContent = String(list.length);
    document.querySelectorAll(".seg button").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-filter") === state.filter);
      b.setAttribute("aria-selected", String(b.getAttribute("data-filter") === state.filter));
    });
    el.cards.textContent = "";
    if (!list.length) {
      el.cards.appendChild(
        node(
          "div",
          "cards-empty",
          state.filter === "all" ? t("emptyAnnotationsAll") : t("emptyAnnotationsScreen")
        )
      );
    }
    list.forEach(function (a) {
      var screen = screenById(a.screenId);
      var card = node("div", "card" + (a.id === state.selectedId ? " selected" : ""));
      var head = node("div", "card-head");
      head.appendChild(node("span", "badge k-" + a.kind, "#" + a.n));
      head.appendChild(node("span", "card-kind", kindLabel(a.kind)));
      if (state.filter === "all" && screen) head.appendChild(node("span", "card-screen", screen.name));
      var actions = node("span", "card-actions");
      var edit = node("button", "icon-btn");
      edit.type = "button";
      edit.title = t("edit");
      edit.innerHTML = ICONS.edit;
      edit.addEventListener("click", function (e) {
        e.stopPropagation();
        focusAnnotation(a.id, true);
      });
      var del = node("button", "icon-btn danger");
      del.type = "button";
      del.title = t("deleteTitle");
      del.innerHTML = ICONS.trash;
      del.addEventListener("click", function (e) {
        e.stopPropagation();
        removeAnnotation(a.id);
      });
      actions.appendChild(edit);
      actions.appendChild(del);
      head.appendChild(actions);
      card.appendChild(head);
      if (screen) card.appendChild(node("div", "card-coords", pctText(a, screen)));
      if (a.element) {
        var row = node("div", "card-element");
        row.appendChild(node("span", "role-badge", shortRole(a.element.role)));
        row.appendChild(node("span", null, Format.elementName(a.element) || t("noName")));
        card.appendChild(row);
      }
      if (a.motion) card.appendChild(node("div", "card-motion", a.motion));
      if (a.tags && a.tags.length) {
        var tags = node("div", "card-tags");
        a.tags.forEach(function (t) {
          tags.appendChild(node("span", null, t));
        });
        card.appendChild(tags);
      }
      card.appendChild(node("div", "card-comment" + (a.comment ? "" : " missing"), a.comment || t("noComment")));
      card.addEventListener("click", function () {
        focusAnnotation(a.id, false);
      });
      card.addEventListener("dblclick", function () {
        focusAnnotation(a.id, true);
      });
      el.cards.appendChild(card);
    });
  }

  function renderTools() {
    document.querySelectorAll(".tool").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-tool") === state.tool);
    });
    var live = currentScreen() && (currentScreen().kind === "html" || currentScreen().kind === "url");
    el.viewport.className = "viewport tool-" + state.tool + (state.space ? " space" : "") +
      (live ? " live-" + state.liveMode : "");
    document.querySelectorAll("[data-live-mode]").forEach(function (button) {
      button.classList.toggle("active", button.getAttribute("data-live-mode") === state.liveMode);
    });
    el.hint.textContent = currentScreen() ? hintForTool(state.tool) : "";
  }

  // ------------------------------------------------------------------ actions

  function selectScreen(id) {
    if (id === state.currentId) return;
    closePopover(true);
    if (state.motionPaused) {
      state.motionPaused = false;
      applyMotionControl();
    }
    state.currentId = id;
    state.liveMode = "interact";
    state.selectedId = null;
    state.hoverElement = null;
    syncMotionLoop();
    renderAll();
  }

  function setTool(tool) {
    state.tool = tool;
    var screen = currentScreen();
    if (screen && (screen.kind === "html" || screen.kind === "url") && tool !== "pan") state.liveMode = "annotate";
    state.hoverElement = null;
    renderTools();
    renderOverlay();
  }

  function closeDrawers() {
    document.body.classList.remove("drawer-screens-open", "drawer-notes-open");
    document.querySelectorAll("[data-drawer-open]").forEach(function (button) {
      button.setAttribute("aria-expanded", "false");
    });
    el.drawerScrim.hidden = true;
    openDrawer = null;
  }

  function toggleDrawer(name) {
    if (openDrawer === name) {
      closeDrawers();
      return;
    }
    if (state.popover) closePopover(true);
    closeDrawers();
    openDrawer = name;
    document.body.classList.add(name === "screens" ? "drawer-screens-open" : "drawer-notes-open");
    el.drawerScrim.hidden = false;
    document.querySelector('[data-drawer-open="' + name + '"]').setAttribute("aria-expanded", "true");
  }

  function focusAnnotation(id, edit) {
    var a = annotationById(id);
    if (!a) return;
    closeDrawers();
    if (a.screenId !== state.currentId) {
      closePopover(true);
      state.currentId = a.screenId;
      renderAll();
    }
    state.selectedId = id;
    centerOn(a);
    renderAll();
    if (edit) openPopover(id, false);
  }

  function removeAnnotation(id) {
    if (!annotationById(id)) return;
    if (state.popover && state.popover.id === id) closePopover(false);
    pushHistory();
    state.annotations = state.annotations.filter(function (a) {
      return a.id !== id;
    });
    if (state.selectedId === id) state.selectedId = null;
    changed();
  }

  function addAnnotation(a) {
    pushHistory();
    a.id = newId();
    a.tags = a.tags || [];
    a.comment = a.comment || "";
    a.motion = typeof a.motion === "string" ? a.motion.trim().slice(0, 500) : "";
    if (a.motion && !a.tags.some(function (tag) { return translatedTag(tag, "en") === "Motion / Timing"; })) {
      a.tags.push(translatedTag("Motion / Timing", state.lang));
    }
    var screen = screenById(a.screenId);
    if (screen && (screen.kind === "html" || screen.kind === "url")) {
      a.route = screen.kind === "url" ? liveRoute() : undefined;
      a.viewport = screen.width + "x" + screen.height;
    }
    state.annotations.push(a);
    state.selectedId = a.id;
    changed();
    openPopover(a.id, true);
  }

  // ------------------------------------------------------------------ popover

  function openPopover(id, isNew) {
    var a = annotationById(id);
    if (!a) return;
    state.popover = { id: id, isNew: isNew, tags: (a.tags || []).slice() };
    el.popBadge.textContent = "#" + a.n;
    el.popBadge.className = "badge k-" + a.kind;
    el.popKind.textContent = kindLabel(a.kind);
    var meta = "";
    if (a.element) meta = shortRole(a.element.role) + " " + (Format.elementName(a.element) || "");
    else if (a.kind === "pin") meta = "(" + a.rect[0] + ", " + a.rect[1] + ")";
    else meta = a.rect[2] + " × " + a.rect[3] + " px";
    el.popMeta.textContent = meta;
    el.popMeta.title = meta;
    el.popMotion.textContent = a.motion || "";
    el.popMotion.hidden = !a.motion;
    renderPopoverTags();
    el.popText.value = a.comment || "";
    el.popover.hidden = false;
    positionPopover();
    setTimeout(function () {
      el.popText.focus();
    }, 0);
  }

  function positionPopover() {
    if (!state.popover) return;
    var a = annotationById(state.popover.id);
    if (!a) return;
    var stageW = el.stage.clientWidth;
    var stageH = el.stage.clientHeight;
    var pw = el.popover.offsetWidth || 320;
    var ph = el.popover.offsetHeight || 220;
    var vOff = el.viewport.offsetTop || 0;
    var tl = toView(a.rect[0], a.rect[1]);
    var br = toView(a.rect[0] + a.rect[2], a.rect[1] + a.rect[3]);
    if (a.kind === "pin") {
      tl = { x: tl.x - 12, y: tl.y - 32 };
      br = { x: br.x + 12, y: br.y };
    }
    tl.y += vOff;
    br.y += vOff;
    var gap = 14;
    var x = br.x + gap;
    if (x + pw > stageW - 8) x = tl.x - gap - pw;
    if (x < 8) x = clamp(br.x - pw, 8, stageW - pw - 8);
    var minY = vOff + 8;
    var y = clamp(tl.y, minY, Math.max(minY, stageH - ph - 8));
    el.popover.style.left = Math.round(x) + "px";
    el.popover.style.top = Math.round(y) + "px";
  }

  function savePopover() {
    if (!state.popover) return;
    var a = annotationById(state.popover.id);
    if (a) {
      var comment = el.popText.value.trim();
      var tags = state.popover.tags.slice();
      var same = comment === (a.comment || "") && JSON.stringify(tags) === JSON.stringify(a.tags || []);
      if (!same) {
        if (!state.popover.isNew) pushHistory();
        a.comment = comment;
        a.tags = tags;
      }
    }
    state.popover = null;
    el.popover.hidden = true;
    changed();
  }

  /** keep=true saves what was typed (used when the user moves on), false discards. */
  function closePopover(keep) {
    if (!state.popover) return;
    if (keep) return savePopover();
    var p = state.popover;
    state.popover = null;
    el.popover.hidden = true;
    if (p.isNew) {
      // Cancelling a fresh annotation removes it, and its history entry with it.
      state.annotations = state.annotations.filter(function (a) {
        return a.id !== p.id;
      });
      state.undo.pop();
      if (state.selectedId === p.id) state.selectedId = null;
      changed();
    }
  }

  // ------------------------------------------------------------------ pointer

  function rectFrom(a, b, square, screen) {
    var dx = b.x - a.x;
    var dy = b.y - a.y;
    if (square) {
      var side = Math.max(Math.abs(dx), Math.abs(dy));
      dx = (dx < 0 ? -1 : 1) * side;
      dy = (dy < 0 ? -1 : 1) * side;
    }
    var x0 = Math.min(a.x, a.x + dx);
    var y0 = Math.min(a.y, a.y + dy);
    var w = Math.abs(dx);
    var h = Math.abs(dy);
    // Clamp inside the image; a square shrinks evenly so it stays 1:1.
    var cx0 = clamp(x0, 0, screen.width);
    var cy0 = clamp(y0, 0, screen.height);
    var cx1 = clamp(x0 + w, 0, screen.width);
    var cy1 = clamp(y0 + h, 0, screen.height);
    if (square) {
      var s = Math.min(cx1 - cx0, cy1 - cy0);
      if (dx < 0) cx0 = cx1 - s;
      else cx1 = cx0 + s;
      if (dy < 0) cy0 = cy1 - s;
      else cy1 = cy0 + s;
    }
    return [Math.round(cx0), Math.round(cy0), Math.round(cx1 - cx0), Math.round(cy1 - cy0)];
  }

  function showDims(clientX, clientY, rect, square) {
    var r = el.stage.getBoundingClientRect();
    el.dims.textContent = "";
    el.dims.appendChild(document.createTextNode(rect[2] + " × " + rect[3] + " px"));
    if (square) el.dims.appendChild(node("span", "ratio", "1:1"));
    el.dims.hidden = false;
    el.dims.style.left = Math.round(clientX - r.left + 14) + "px";
    el.dims.style.top = Math.round(clientY - r.top + 16) + "px";
  }

  function updateHover(e) {
    var s = currentScreen();
    if (e.pointerType === "touch") {
      if (state.hoverElement) {
        state.hoverElement = null;
        renderOverlay();
      }
      el.hoverTag.hidden = true;
      return;
    }
    if (!s || gesture || state.space || (state.tool !== "smart" && state.tool !== "pin")) {
      if (state.hoverElement) {
        state.hoverElement = null;
        el.hoverTag.hidden = true;
        renderOverlay();
      }
      return;
    }
    var over = e.target && e.target.closest && e.target.closest("[data-ann]");
    var p = toImage(e.clientX, e.clientY);
    var inside = p.x >= 0 && p.y >= 0 && p.x <= s.width && p.y <= s.height;
    var found = !over && inside ? elementAt(s, p.x, p.y) : null;
    if (found !== state.hoverElement) {
      state.hoverElement = found;
      renderOverlay();
    }
    if (found) {
      el.hoverTag.textContent = "";
      el.hoverTag.appendChild(node("span", "role-badge", shortRole(found.role)));
      el.hoverTag.appendChild(node("span", "hover-label", Format.elementName(found) || found.rect[2] + " × " + found.rect[3]));
      var tl = toView(found.rect[0], found.rect[1]);
      el.hoverTag.hidden = false;
      var vOff = el.viewport.offsetTop || 0;
      var top = tl.y + vOff - 28;
      if (top < vOff + 4) top = toView(0, found.rect[1] + found.rect[3]).y + vOff + 6;
      el.hoverTag.style.left = Math.round(clamp(tl.x, 4, el.stage.clientWidth - 200)) + "px";
      el.hoverTag.style.top = Math.round(top) + "px";
    } else {
      el.hoverTag.hidden = true;
    }
  }

  function touchPair(ids) {
    var first = activeTouches.get(ids[0]);
    var second = activeTouches.get(ids[1]);
    if (!first || !second) return null;
    var dx = second.x - first.x;
    var dy = second.y - first.y;
    return {
      midpoint: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
      distance: Math.sqrt(dx * dx + dy * dy),
    };
  }

  function beginPinch() {
    var ids = Array.from(activeTouches.keys()).slice(0, 2);
    var pair = touchPair(ids);
    if (!pair) return;
    if (gesture && (gesture.type === "create" || gesture.type === "move" || gesture.type === "resize")) {
      if (gesture.type === "move" || gesture.type === "resize") {
        var annotation = annotationById(gesture.id);
        if (annotation) annotation.rect = gesture.orig.slice();
        if (gesture.moved) state.undo.pop();
      }
      gesture = null;
      el.dims.hidden = true;
      renderAll();
    }
    if (state.popover) closePopover(true);
    pinchEndedCooldown = false;
    gesture = {
      type: "pinch",
      ids: ids,
      midpoint: pair.midpoint,
      distance: Math.max(1, pair.distance),
      zoom: state.zoom,
      panX: state.panX,
      panY: state.panY,
    };
    el.viewport.classList.add("panning");
    state.hoverElement = null;
    el.hoverTag.hidden = true;
    renderOverlay();
  }

  function movePinch() {
    if (!gesture || gesture.type !== "pinch") return;
    var pair = touchPair(gesture.ids);
    if (!pair) return;
    var bounds = el.viewport.getBoundingClientRect();
    var startX = gesture.midpoint.x - bounds.left;
    var startY = gesture.midpoint.y - bounds.top;
    var currentX = pair.midpoint.x - bounds.left;
    var currentY = pair.midpoint.y - bounds.top;
    var imageX = (startX - gesture.panX) / gesture.zoom;
    var imageY = (startY - gesture.panY) / gesture.zoom;
    var zoom = clamp(gesture.zoom * (pair.distance / gesture.distance), 0.05, 8);
    state.zoom = zoom;
    state.panX = currentX - imageX * zoom;
    state.panY = currentY - imageY * zoom;
    applyTransform();
  }

  el.viewport.addEventListener("pointerdown", function (e) {
    var s = currentScreen();
    if (!s || e.button === 2) return;
    if (e.pointerType === "touch") {
      activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (state.popover) closePopover(true);
    try {
      el.viewport.setPointerCapture(e.pointerId);
    } catch (err) {
      /* pointer capture may be unavailable */
    }
    if (e.pointerType === "touch" && pinchEndedCooldown) return;
    if (e.pointerType === "touch" && activeTouches.size === 2) {
      beginPinch();
      return;
    }
    if (e.pointerType === "touch" && activeTouches.size > 2) return;
    var start = { x: e.clientX, y: e.clientY };
    if (state.space || e.button === 1 || state.tool === "pan") {
      gesture = { type: "pan", start: start, panX: state.panX, panY: state.panY };
      el.viewport.classList.add("panning");
      return;
    }
    var handle = e.target.closest && e.target.closest("[data-handle]");
    var annEl = e.target.closest && e.target.closest("[data-ann]");
    if (handle) {
      var ha = annotationById(handle.getAttribute("data-ann"));
      if (ha) {
        gesture = { type: "resize", start: start, id: ha.id, handle: handle.getAttribute("data-handle"), orig: ha.rect.slice(), moved: false };
        return;
      }
    }
    if (annEl) {
      var a = annotationById(annEl.getAttribute("data-ann"));
      if (a) {
        state.selectedId = a.id;
        gesture = { type: "move", start: start, id: a.id, orig: a.rect.slice(), moved: false };
        renderOverlay();
        renderCards();
        return;
      }
    }
    var p = toImage(e.clientX, e.clientY);
    gesture = {
      type: "create",
      start: start,
      rawOrigin: p,
      origin: { x: clamp(p.x, 0, s.width), y: clamp(p.y, 0, s.height) },
      moved: false,
    };
    state.selectedId = null;
    el.hoverTag.hidden = true;
  });

  el.viewport.addEventListener("pointermove", function (e) {
    if (e.pointerType === "touch" && activeTouches.has(e.pointerId)) {
      activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (gesture && gesture.type === "pinch") {
        movePinch();
        return;
      }
      if (pinchEndedCooldown) return;
    }
    if (!gesture) return updateHover(e);
    var s = currentScreen();
    var dx = e.clientX - gesture.start.x;
    var dy = e.clientY - gesture.start.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (gesture.type === "pan") {
      state.panX = gesture.panX + dx;
      state.panY = gesture.panY + dy;
      applyTransform();
      return;
    }
    if (gesture.type === "create") {
      if (!gesture.moved && dist < DRAG_THRESHOLD) return;
      if (state.tool === "pin") return;
      gesture.moved = true;
      var square = state.tool === "square" || e.shiftKey;
      var p = toImage(e.clientX, e.clientY);
      var rect = rectFrom(gesture.origin, p, square, s);
      gesture.preview = { kind: square ? "square" : "rect", rect: rect };
      showDims(e.clientX, e.clientY, rect, square);
      renderOverlay();
      return;
    }
    var a = annotationById(gesture.id);
    if (!a) return;
    if (!gesture.moved && dist < 3) return;
    if (!gesture.moved) {
      gesture.moved = true;
      pushHistory();
    }
    var ix = dx / state.zoom;
    var iy = dy / state.zoom;
    var o = gesture.orig;
    if (gesture.type === "move") {
      a.rect = [
        Math.round(clamp(o[0] + ix, 0, s.width - o[2])),
        Math.round(clamp(o[1] + iy, 0, s.height - o[3])),
        o[2],
        o[3],
      ];
    } else {
      var h = gesture.handle;
      var anchor = { x: h.indexOf("w") >= 0 ? o[0] + o[2] : o[0], y: h.indexOf("n") >= 0 ? o[1] + o[3] : o[1] };
      var corner = {
        x: (h.indexOf("w") >= 0 ? o[0] : o[0] + o[2]) + ix,
        y: (h.indexOf("n") >= 0 ? o[1] : o[1] + o[3]) + iy,
      };
      var sq = a.kind === "square" || e.shiftKey;
      var r = rectFrom(anchor, corner, sq, s);
      if (r[2] >= 2 && r[3] >= 2) a.rect = r;
      showDims(e.clientX, e.clientY, a.rect, sq);
    }
    renderOverlay();
    positionPopover();
  });

  function endGesture(e) {
    var wasTouch = e.pointerType === "touch";
    if (wasTouch) {
      activeTouches.delete(e.pointerId);
      if (gesture && gesture.type === "pinch") {
        gesture = null;
        if (activeTouches.size === 0) pinchEndedCooldown = false;
        else pinchEndedCooldown = true;
        el.viewport.classList.remove("panning");
        try {
          el.viewport.releasePointerCapture(e.pointerId);
        } catch (err) {
          /* already released */
        }
        renderOverlay();
        return;
      }
      if (pinchEndedCooldown) {
        if (activeTouches.size === 0) pinchEndedCooldown = false;
        try {
          el.viewport.releasePointerCapture(e.pointerId);
        } catch (err) {
          /* already released */
        }
        return;
      }
    }
    if (!gesture) return;
    var g = gesture;
    gesture = null;
    el.dims.hidden = true;
    el.viewport.classList.remove("panning");
    try {
      el.viewport.releasePointerCapture(e.pointerId);
    } catch (err) {
      /* already released */
    }
    if (e.type === "pointercancel") {
      if ((g.type === "move" || g.type === "resize") && g.moved) {
        var annotation = annotationById(g.id);
        if (annotation) annotation.rect = g.orig.slice();
        state.undo.pop();
      }
      renderAll();
      return;
    }
    var s = currentScreen();
    if (!s) return;
    if (g.type === "pan" || g.type === "pinch") return;
    if (g.type === "move" || g.type === "resize") {
      if (g.moved) changed();
      else openPopover(g.id, false);
      return;
    }
    if (g.moved && g.preview && (state.tool === "smart" || state.tool === "rect" || state.tool === "square")) {
      var end = toImage(e.clientX, e.clientY);
      var left = Math.min(g.rawOrigin.x, end.x);
      var top = Math.min(g.rawOrigin.y, end.y);
      var right = Math.max(g.rawOrigin.x, end.x);
      var bottom = Math.max(g.rawOrigin.y, end.y);
      if (right < 0 || bottom < 0 || left > s.width || top > s.height) {
        renderAll();
        return;
      }
      if (g.preview.rect[2] < 2 || g.preview.rect[3] < 2) return renderOverlay();
      addAnnotation({ screenId: s.id, kind: g.preview.kind, rect: g.preview.rect, element: null });
      return;
    }
    if (!g.moved && (state.tool === "smart" || state.tool === "pin")) {
      if (g.rawOrigin.x < 0 || g.rawOrigin.y < 0 || g.rawOrigin.x > s.width || g.rawOrigin.y > s.height) {
        state.selectedId = null;
        state.hoverElement = null;
        renderAll();
        return;
      }
      var o = g.origin;
      var found = elementAt(s, o.x, o.y);
      state.hoverElement = null;
      el.hoverTag.hidden = true;
      if (found) {
        addAnnotation({ screenId: s.id, kind: "element", rect: found.rect.slice(), element: elementMeta(found), motion: found.motion || "" });
      } else {
        addAnnotation({ screenId: s.id, kind: "pin", rect: [Math.round(o.x), Math.round(o.y), 0, 0], element: null });
      }
      return;
    }
    renderAll();
  }

  el.viewport.addEventListener("pointerup", endGesture);
  el.viewport.addEventListener("pointercancel", endGesture);
  el.viewport.addEventListener("pointerleave", function () {
    if (!gesture && state.hoverElement) {
      state.hoverElement = null;
      el.hoverTag.hidden = true;
      renderOverlay();
    }
  });

  el.viewport.addEventListener(
    "wheel",
    function (e) {
      var screen = currentScreen();
      if (!screen) return;
      var delta = normalizeWheelDelta(e);
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        var r = el.viewport.getBoundingClientRect();
        var clamped = clamp(delta.dy, -100, 100);
        var factor = Math.exp(-clamped * (e.ctrlKey ? 0.01 : 0.004));
        zoomTo(state.zoom * factor, e.clientX - r.left, e.clientY - r.top);
        return;
      }
      var liveInteractive = (screen.kind === "html" || screen.kind === "url") && state.liveMode === "interact";
      if (
        !liveInteractive ||
        state.space ||
        state.tool === "pan" ||
        !(el.liveFrame && (e.target === el.liveFrame || el.liveFrame.contains(e.target)))
      ) {
        e.preventDefault();
        panCanvasByWheel(delta.dx, delta.dy, e.shiftKey);
        return;
      }
      var wheelTarget = (e.composedPath && e.composedPath()[0]) || e.target;
      var doc = el.liveFrame.contentDocument;
      var root = (doc && (doc.scrollingElement || doc.documentElement)) || el.liveFrame;
      if (shouldLetPrototypeScroll(wheelTarget, root, delta.dx, delta.dy)) return;
      e.preventDefault();
      panCanvasByWheel(delta.dx, delta.dy, e.shiftKey);
    },
    { passive: false }
  );

  var safariPinch = null;
  el.viewport.addEventListener(
    "gesturestart",
    function (e) {
      if (!currentScreen()) return;
      e.preventDefault();
      var r = el.viewport.getBoundingClientRect();
      safariPinch = {
        zoom: state.zoom,
        cx: e.clientX != null ? e.clientX - r.left : r.width / 2,
        cy: e.clientY != null ? e.clientY - r.top : r.height / 2,
      };
    },
    { passive: false }
  );
  el.viewport.addEventListener(
    "gesturechange",
    function (e) {
      if (!currentScreen() || !safariPinch) return;
      e.preventDefault();
      var r = el.viewport.getBoundingClientRect();
      var cx = e.clientX != null ? e.clientX - r.left : safariPinch.cx;
      var cy = e.clientY != null ? e.clientY - r.top : safariPinch.cy;
      zoomTo(safariPinch.zoom * e.scale, cx, cy);
    },
    { passive: false }
  );
  el.viewport.addEventListener(
    "gestureend",
    function (e) {
      if (!safariPinch) return;
      e.preventDefault();
      safariPinch = null;
    },
    { passive: false }
  );

  window.addEventListener("resize", function () {
    var nextBreakpoint = window.innerWidth <= 720 ? "phone" : window.innerWidth <= 1024 ? "tablet" : "desktop";
    var nextLandscape = window.innerWidth > window.innerHeight;
    if (layoutBreakpoint !== nextBreakpoint || isLandscape !== nextLandscape) {
      layoutBreakpoint = nextBreakpoint;
      isLandscape = nextLandscape;
      if (nextBreakpoint === "desktop") closeDrawers();
      fit();
    }
    renderOverlay();
    positionPopover();
  });
  layoutBreakpoint = window.innerWidth <= 720 ? "phone" : window.innerWidth <= 1024 ? "tablet" : "desktop";
  window.addEventListener("orientationchange", function () {
    layoutBreakpoint = window.innerWidth <= 720 ? "phone" : window.innerWidth <= 1024 ? "tablet" : "desktop";
    isLandscape = window.innerWidth > window.innerHeight;
    if (layoutBreakpoint === "desktop") closeDrawers();
    fit();
    renderOverlay();
    positionPopover();
  });

  // ------------------------------------------------------------------ keyboard

  function isTyping(target) {
    return target && (/^(TEXTAREA|INPUT|SELECT)$/.test(target.tagName) || target.isContentEditable);
  }

  document.addEventListener("keydown", function (e) {
    var mod = e.metaKey || e.ctrlKey;
    if (!el.modal.hidden) {
      if (e.key === "Escape") closeModal();
      return;
    }
    if (openDrawer && e.key === "Escape") {
      e.preventDefault();
      closeDrawers();
      return;
    }
    if (state.popover && e.key === "Enter" && mod) {
      e.preventDefault();
      savePopover();
      return;
    }
    if (state.popover && e.key === "Escape") {
      e.preventDefault();
      closePopover(false);
      return;
    }
    if ((e.key === "f" || e.key === "F") && !e.metaKey && !e.ctrlKey && !e.altKey &&
        !state.popover && el.modal.hidden && isLiveScreen(currentScreen()) && !isTyping(e.target)) {
      e.preventDefault();
      toggleMotionFreeze();
      return;
    }
    if (isTyping(e.target)) return;
    if (mod && (e.key === "z" || e.key === "Z")) {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && (e.key === "y" || e.key === "Y")) {
      e.preventDefault();
      redo();
      return;
    }
    if (mod) return;
    switch (e.key) {
      case "v":
      case "V":
        setTool("smart");
        break;
      case "i":
      case "I":
        if (currentScreen() && (currentScreen().kind === "html" || currentScreen().kind === "url")) {
          state.liveMode = "interact";
          renderTools();
        }
        break;
      case "a":
      case "A":
        if (currentScreen() && (currentScreen().kind === "html" || currentScreen().kind === "url")) {
          state.liveMode = "annotate";
          renderTools();
        }
        break;
      case "p":
      case "P":
        setTool("pin");
        break;
      case "r":
      case "R":
        setTool("rect");
        break;
      case "s":
      case "S":
        setTool("square");
        break;
      case "h":
      case "H":
        setTool("pan");
        break;
      case " ":
        e.preventDefault();
        if (!state.space) {
          state.space = true;
          state.hoverElement = null;
          el.hoverTag.hidden = true;
          renderTools();
          renderOverlay();
        }
        break;
      case "+":
      case "=":
        zoomTo(state.zoom * 1.25);
        break;
      case "-":
      case "_":
        zoomTo(state.zoom / 1.25);
        break;
      case "0":
        fit();
        break;
      case "1":
        zoomTo(1);
        break;
      case "Delete":
      case "Backspace":
        if (state.selectedId) {
          e.preventDefault();
          removeAnnotation(state.selectedId);
        }
        break;
      case "Enter":
        if (state.selectedId) {
          e.preventDefault();
          openPopover(state.selectedId, false);
        }
        break;
      case "Escape":
        if (state.popover) closePopover(false);
        else if (state.selectedId) {
          state.selectedId = null;
          renderAll();
        }
        break;
      case "ArrowDown":
      case "ArrowUp": {
        var i = state.screens.findIndex(function (s) {
          return s.id === state.currentId;
        });
        var next = state.screens[i + (e.key === "ArrowDown" ? 1 : -1)];
        if (next) {
          e.preventDefault();
          selectScreen(next.id);
        }
        break;
      }
    }
  });

  document.addEventListener("keyup", function (e) {
    if (e.key === " " && state.space) {
      state.space = false;
      renderTools();
    }
  });

  window.addEventListener("blur", function () {
    if (state.space) {
      state.space = false;
      renderTools();
    }
  });

  // ------------------------------------------------------------------ popover & toolbar wiring

  el.popover.addEventListener("submit", function (e) {
    e.preventDefault();
    savePopover();
  });
  el.popCancel.addEventListener("click", function () {
    closePopover(false);
  });
  el.popDelete.addEventListener("click", function () {
    if (!state.popover) return;
    var p = state.popover;
    if (p.isNew) return closePopover(false);
    state.popover = null;
    el.popover.hidden = true;
    removeAnnotation(p.id);
  });
  el.popover.addEventListener("pointerdown", function (e) {
    e.stopPropagation();
  });

  document.querySelectorAll(".tool").forEach(function (b) {
    b.addEventListener("click", function () {
      setTool(b.getAttribute("data-tool"));
    });
  });
  document.querySelectorAll("[data-drawer-open]").forEach(function (button) {
    button.addEventListener("click", function () {
      toggleDrawer(button.getAttribute("data-drawer-open"));
    });
  });
  document.querySelectorAll("[data-drawer-close]").forEach(function (button) {
    button.addEventListener("click", closeDrawers);
  });
  el.drawerScrim.addEventListener("click", closeDrawers);
  document.querySelectorAll('[data-action="fit"]').forEach(function (button) {
    button.addEventListener("click", fit);
  });
  document.querySelector('[data-action="export"]').addEventListener("click", function () {
    el.exportBtn.click();
  });
  if (el.langToggle) {
    el.langToggle.querySelectorAll("[data-lang]").forEach(function (button) {
      button.addEventListener("click", function () {
        applyLanguage(button.getAttribute("data-lang"), true);
      });
    });
  }
  document.querySelectorAll(".seg button").forEach(function (b) {
    b.addEventListener("click", function () {
      state.filter = b.getAttribute("data-filter");
      storageSet((CONFIG.storageKey || "ui-fixer") + ":filter", state.filter);
      renderCards();
    });
  });
  el.undoBtn.addEventListener("click", undo);
  el.redoBtn.addEventListener("click", redo);
  $("zoomIn").addEventListener("click", function () {
    zoomTo(state.zoom * 1.25);
  });
  $("zoomOut").addEventListener("click", function () {
    zoomTo(state.zoom / 1.25);
  });
  $("zoomFit").addEventListener("click", fit);
  $("zoom100").addEventListener("click", function () {
    zoomTo(1);
  });

  // ------------------------------------------------------------------ adding images

  function readAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        resolve(String(reader.result));
      };
      reader.onerror = function () {
        reject(reader.error);
      };
      reader.readAsDataURL(file);
    });
  }

  function imageDims(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        resolve({ width: img.naturalWidth, height: img.naturalHeight });
      };
      img.onerror = function () {
        reject(new Error(t("imageLoadError")));
      };
      img.src = url;
    });
  }

  function addFiles(files) {
    var list = Array.prototype.filter.call(files || [], function (f) {
      return /^image\/(png|jpeg|webp)$/.test(f.type);
    });
    if (!list.length) {
      if (files && files.length) toast(t("imageTypeError"), true, function () { return t("imageTypeError"); });
      return;
    }
    var chain = Promise.resolve();
    list.forEach(function (file) {
      chain = chain.then(function () {
        if (file.size > 20 * 1024 * 1024) throw new Error(file.name + t("tooLarge"));
        return readAsDataUrl(file).then(function (dataUrl) {
          if (STATIC) {
            return imageDims(dataUrl).then(function (d) {
              var name = file.name || "pasted.png";
              var screen = {
                id: "local:" + Date.now().toString(36) + "-" + name,
                source: "local",
                name: name,
                stem: name.replace(/\.[^.]+$/, ""),
                url: dataUrl,
                width: d.width,
                height: d.height,
                elements: null,
              };
              state.screens.push(screen);
              return screen;
            });
          }
          return api("/api/upload", { name: file.name || "pasted.png", dataUrl: dataUrl }).then(function (res) {
            state.screens.push(res.screen);
            return res.screen;
          });
        }).then(function (screen) {
          closePopover(true);
          state.currentId = screen.id;
          state.selectedId = null;
          renderAll();
          toast(screen.name + t("addedToast"), false, function () { return screen.name + t("addedToast"); });
        });
      });
    });
    chain.catch(function (err) {
      toast(t("addFailed") + err.message, true, function () { return t("addFailed") + err.message; });
    });
  }

  el.fileInput.addEventListener("change", function () {
    addFiles(el.fileInput.files);
    el.fileInput.value = "";
  });

  var dragDepth = 0;
  window.addEventListener("dragenter", function (e) {
    if (!e.dataTransfer || Array.prototype.indexOf.call(e.dataTransfer.types, "Files") < 0) return;
    e.preventDefault();
    dragDepth++;
    document.body.classList.add("dragging-file");
  });
  window.addEventListener("dragleave", function () {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) document.body.classList.remove("dragging-file");
  });
  window.addEventListener("dragover", function (e) {
    e.preventDefault();
  });
  window.addEventListener("drop", function (e) {
    e.preventDefault();
    dragDepth = 0;
    document.body.classList.remove("dragging-file");
    if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  });
  document.addEventListener("paste", function (e) {
    if (isTyping(e.target)) return;
    var items = (e.clipboardData && e.clipboardData.items) || [];
    var files = [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].kind === "file") {
        var f = items[i].getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length) {
      e.preventDefault();
      addFiles(files);
    }
  });

  // ------------------------------------------------------------------ export

  function loadImage(screen) {
    if (imageCache[screen.id]) return imageCache[screen.id];
    imageCache[screen.id] = new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        resolve(img);
      };
      img.onerror = function () {
        reject(new Error(screen.name + " " + t("imageReadError")));
      };
      img.src = screen.url;
    });
    return imageCache[screen.id];
  }

  function bake(screen, img, annotations) {
    var canvas = document.createElement("canvas");
    canvas.width = screen.width;
    canvas.height = screen.height;
    var ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, screen.width, screen.height);
    var unit = Math.max(1.5, Math.min(screen.width, screen.height) / 520);
    annotations.forEach(function (a) {
      var color = COLORS[a.kind];
      ctx.save();
      if (a.kind === "pin") {
        var x = a.rect[0];
        var y = a.rect[1];
        var r = 11 * unit;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - r * 0.82, y - r * 1.27);
        ctx.arc(x, y - r * 1.9, r, Math.PI * 0.79, Math.PI * 0.21);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = unit;
        ctx.strokeStyle = "#0D1110";
        ctx.stroke();
        label(ctx, String(a.n), x, y - r * 1.9, unit, INKS[a.kind], null);
      } else {
        ctx.fillStyle = hexA(color, 0.1);
        ctx.fillRect(a.rect[0], a.rect[1], a.rect[2], a.rect[3]);
        ctx.lineWidth = 2 * unit;
        ctx.strokeStyle = "#0D1110";
        ctx.strokeRect(a.rect[0], a.rect[1], a.rect[2], a.rect[3]);
        ctx.lineWidth = 1.4 * unit;
        ctx.strokeStyle = color;
        ctx.strokeRect(a.rect[0], a.rect[1], a.rect[2], a.rect[3]);
        var bh = 20 * unit;
        var by = a.rect[1] - bh - 2 * unit;
        if (by < 0) by = a.rect[1] + a.rect[3] + 2 * unit;
        if (by + bh > screen.height) by = a.rect[1] + 2 * unit;
        label(ctx, String(a.n), a.rect[0], by, unit, INKS[a.kind], color);
      }
      ctx.restore();
    });
    return canvas;
  }

  /** With a background color, (x, y) is the top-left of a pill; without, the center of the text. */
  function label(ctx, text, x, y, unit, ink, bg) {
    ctx.font = "600 " + Math.round(12 * unit) + "px ui-monospace, Menlo, monospace";
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    if (bg) {
      var h = 20 * unit;
      var w = Math.max(h, ctx.measureText(text).width + 12 * unit);
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, h / 2);
      else ctx.rect(x, y, w, h);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.fillStyle = ink;
      ctx.fillText(text, x + w / 2, y + h / 2 + unit * 0.5);
    } else {
      ctx.fillStyle = ink;
      ctx.fillText(text, x, y + unit * 0.5);
    }
  }

  function crop(canvas, screen, a) {
    var pad = Math.round(Math.max(24, Math.min(screen.width, screen.height) * 0.03));
    var x0;
    var y0;
    var x1;
    var y1;
    if (a.kind === "pin") {
      var half = Math.round(Math.max(120, Math.min(screen.width, screen.height) * 0.12));
      x0 = a.rect[0] - half;
      y0 = a.rect[1] - half;
      x1 = a.rect[0] + half;
      y1 = a.rect[1] + half;
    } else {
      // Room for the number badge, which sits above the box or, at the top edge, below it.
      var badge = Math.round(26 * Math.max(1.5, Math.min(screen.width, screen.height) / 520));
      x0 = a.rect[0] - pad;
      y0 = a.rect[1] - pad - badge;
      x1 = a.rect[0] + a.rect[2] + pad;
      y1 = a.rect[1] + a.rect[3] + pad + badge;
    }
    x0 = clamp(Math.round(x0), 0, screen.width - 1);
    y0 = clamp(Math.round(y0), 0, screen.height - 1);
    x1 = clamp(Math.round(x1), x0 + 1, screen.width);
    y1 = clamp(Math.round(y1), y0 + 1, screen.height);
    var out = document.createElement("canvas");
    out.width = x1 - x0;
    out.height = y1 - y0;
    out.getContext("2d").drawImage(canvas, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out.toDataURL("image/png");
  }

  function renderImages() {
    var images = {};
    var crops = {};
    var used = state.screens.filter(function (s) {
      return countFor(s.id) > 0;
    });
    var chain = Promise.resolve();
    used.filter(function (screen) { return screen.kind !== "html" && screen.kind !== "url"; }).forEach(function (screen) {
      chain = chain.then(function () {
        return loadImage(screen).then(function (img) {
          var list = state.annotations.filter(function (a) {
            return a.screenId === screen.id;
          });
          var canvas = bake(screen, img, list);
          images[screen.id] = canvas.toDataURL("image/png");
          list.forEach(function (a) {
            crops[a.id] = crop(canvas, screen, a);
          });
        });
      });
    });
    return chain.then(function () {
      return { images: images, crops: crops, used: used };
    });
  }

  function exportAnnotations() {
    return state.annotations
      .filter(function (a) {
        return screenById(a.screenId);
      })
      .map(function (a) {
        return {
          id: a.id,
          n: a.n,
          screenId: a.screenId,
          kind: a.kind,
          rect: a.rect,
          element: a.element || null,
          tags: a.tags || [],
          comment: a.comment || "",
          route: a.route,
          viewport: a.viewport,
          motion: a.motion || "",
        };
      });
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(
        function () {
          return true;
        },
        function () {
          return legacyCopy();
        }
      );
    }
    return Promise.resolve(legacyCopy());
  }

  function legacyCopy() {
    try {
      el.modalText.focus();
      el.modalText.select();
      var ok = document.execCommand("copy");
      if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) el.modalText.blur();
      return ok;
    } catch (e) {
      return false;
    }
  }

  function safeStem(text) {
    return String(text).replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "screen";
  }

  function download(name, href) {
    var a = document.createElement("a");
    a.href = href;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (String(href).indexOf("blob:") === 0) {
      setTimeout(function () {
        URL.revokeObjectURL(href);
      }, 1000);
    }
  }

  function textHref(text, type) {
    return URL.createObjectURL(new Blob([text], { type: type }));
  }

  function runExport() {
    if (state.popover) savePopover();
    var annotations = exportAnnotations();
    if (!annotations.length) {
      toast(t("noAnnotations"), true, function () { return t("noAnnotations"); });
      return;
    }
    closeDrawers();
    el.exportBtn.disabled = true;
    setStatus("exporting");
    renderImages()
      .then(function (rendered) {
        if (!STATIC) {
          return api("/api/export", { annotations: annotations, images: rendered.images, crops: rendered.crops, lang: state.lang }).then(function (res) {
            var files = [res.files.markdown, res.files.json];
            Object.keys(res.files.annotated || {}).forEach(function (k) {
              files.push(res.files.annotated[k]);
            });
            if (Object.keys(res.files.crops || {}).length) {
              files.push(Object.keys(res.files.crops).length + t("cropCount") + dirOf(firstValue(res.files.crops)));
            }
            return { markdown: res.markdown, files: files, savedTo: dirOf(res.files.markdown), rendered: rendered };
          });
        }
        var createdAt = new Date().toISOString();
        var paths = { annotated: {}, crops: {} };
        rendered.used.forEach(function (s) {
          if (rendered.images[s.id]) paths.annotated[s.id] = "ui-fixer_" + safeStem(s.stem) + "_annotated.png";
        });
        annotations.forEach(function (a) {
          if (rendered.crops[a.id]) paths.crops[a.id] = "ui-fixer_crop_" + safeStem(a.id) + ".png";
        });
        var screens = rendered.used.map(function (s) {
          return { id: s.id, name: s.name, width: s.width, height: s.height, source: s.source, kind: s.kind || "image" };
        });
        var markdown = Format.buildMarkdown({ title: CONFIG.title, createdAt: createdAt, screens: screens, annotations: annotations, paths: paths, lang: state.lang });
        var feedback = { version: 1, title: CONFIG.title, createdAt: createdAt, lang: state.lang, screens: screens, annotations: annotations, paths: paths };
        storageSet((CONFIG.storageKey || "ui-fixer") + ":feedback", JSON.stringify({ feedback: feedback, markdown: markdown }));
        return { markdown: markdown, feedback: feedback, paths: paths, rendered: rendered, files: [] };
      })
      .then(function (result) {
        showModal(result);
        return copyText(result.markdown).then(function (ok) {
          var copied = ok;
          toast(
            copied ? t("copiedInstructions") : t("copyInstructionsFallback"),
            !copied,
            function () { return copied ? t("copiedInstructions") : t("copyInstructionsFallback"); },
          );
          setStatus(result.savedTo ? "savedTo" : "savedInBrowser", result.savedTo);
        });
      })
      .catch(function (err) {
        setStatus(null);
        toast(t("exportFailed") + err.message, true, function () { return t("exportFailed") + err.message; });
      })
      .then(function () {
        el.exportBtn.disabled = false;
      });
  }

  function firstValue(map) {
    var keys = Object.keys(map || {});
    return keys.length ? map[keys[0]] : "";
  }

  function dirOf(path) {
    var text = String(path || "");
    var i = Math.max(text.lastIndexOf("/"), text.lastIndexOf("\\"));
    return i > 0 ? text.slice(0, i) : text;
  }

  function showModal(result) {
    el.modalText.value = result.markdown;
    el.modalSub.textContent = result.savedTo ? t("saved") : t("browserSaved");
    el.modalFiles.textContent = "";
    (result.files || []).forEach(function (f) {
      el.modalFiles.appendChild(node("li", null, f));
    });
    Array.prototype.slice.call(el.modalActions.querySelectorAll(".dl")).forEach(function (n) {
      n.remove();
    });
    if (STATIC) {
      var addButton = function (textKey, onClick) {
        var b = node("button", "text-btn dl");
        b.type = "button";
        b.innerHTML = ICONS.download;
        b.setAttribute("data-download-key", textKey);
        b.appendChild(document.createTextNode(t(textKey)));
        b.addEventListener("click", onClick);
        el.modalActions.insertBefore(b, el.modalCopy);
      };
      addButton("feedback.md", function () {
        download("feedback.md", textHref(result.markdown, "text/markdown"));
      });
      addButton("feedback.json", function () {
        download("feedback.json", textHref(JSON.stringify(result.feedback, null, 2), "application/json"));
      });
      if (Object.keys(result.rendered.images).length) {
        addButton("bakedPng", function () {
          Object.keys(result.rendered.images).forEach(function (id, i) {
            setTimeout(function () {
              download(result.paths.annotated[id], result.rendered.images[id]);
            }, i * 250);
          });
        });
      }
      if (Object.keys(result.rendered.crops).length) {
        addButton("cropPng", function () {
          Object.keys(result.rendered.crops).forEach(function (id, i) {
            setTimeout(function () {
              download(result.paths.crops[id], result.rendered.crops[id]);
            }, i * 250);
          });
        });
      }
    }
    el.modal.hidden = false;
    if (!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches)) {
      setTimeout(function () {
        el.modalText.focus();
        el.modalText.select();
      }, 0);
    }
  }

  function closeModal() {
    el.modal.hidden = true;
  }

  el.exportBtn.addEventListener("click", runExport);
  el.modalClose.addEventListener("click", closeModal);
  el.modal.addEventListener("click", function (e) {
    if (e.target === el.modal) closeModal();
  });
  el.modalCopy.addEventListener("click", function () {
    copyText(el.modalText.value).then(function (ok) {
      var copied = ok;
      toast(copied ? t("copied") : t("copyFailedShort"), !copied, function () {
        return copied ? t("copied") : t("copyFailedShort");
      });
    });
  });

  // ------------------------------------------------------------------ boot

  function loadAnnotations(session) {
    var draft = null;
    try {
      draft = JSON.parse(storageGet(draftKey()) || "null");
    } catch (e) {
      draft = null;
    }
    var fromSession = session && Array.isArray(session.annotations) ? session.annotations : null;
    var useDraft = draft && Array.isArray(draft.annotations) && (!fromSession || (draft.savedAt || "") > (session.createdAt || ""));
    var list = useDraft ? draft.annotations : fromSession || [];
    state.annotations = list
      .filter(function (a) {
        return a && screenById(a.screenId) && Array.isArray(a.rect) && a.rect.length === 4 && Format.KIND_LABEL[a.kind];
      })
      .map(function (a) {
        return {
          id: String(a.id || ""),
          screenId: a.screenId,
          kind: a.kind,
          rect: a.rect.map(Number),
          element: a.element || null,
          tags: Array.isArray(a.tags) ? a.tags.slice() : [],
          comment: a.comment || "",
          route: typeof a.route === "string" ? a.route : undefined,
          viewport: typeof a.viewport === "string" ? a.viewport : undefined,
        };
      });
    state.annotations.forEach(function (a) {
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(a.id)) a.id = "";
    });
    state.annotations.forEach(function (a) {
      if (!a.id) a.id = newId();
      var m = /^a(\d+)$/.exec(a.id);
      if (m) state.seq = Math.max(state.seq, Number(m[1]) + 1);
    });
    renumber();
    return state.annotations.length ? (useDraft ? "browserDraft" : "savedSession") : null;
  }

  function boot(screens, session) {
    state.screens = screens;
    state.currentId = screens.length ? screens[0].id : null;
    initStableI18nWidths();
    var savedLanguage = storageGet("ui-fixer:lang");
    var initialLanguage = CONFIG.langExplicit ? CONFIG.lang : savedLanguage === "ja" ? "ja" : "en";
    var restored = loadAnnotations(session);
    applyLanguage(initialLanguage, false);
    var savedFilter = storageGet((CONFIG.storageKey || "ui-fixer") + ":filter");
    if (savedFilter === "all" || savedFilter === "screen") state.filter = savedFilter;
    el.title.textContent = CONFIG.title || "UI Fixer";
    document.title = CONFIG.title || "UI Fixer";
    renderTools();
    renderAll();
    if (restored) setStatus("restored", { source: restored, count: state.annotations.length });
  }

  if (STATIC) {
    boot(CONFIG.screens || [], null);
  } else {
    api("/api/screens")
      .then(function (data) {
        boot(data.screens || [], data.session);
      })
      .catch(function (err) {
        boot([], null);
        toast(t("loadFailed") + err.message, true, function () { return t("loadFailed") + err.message; });
      });
  }
})();
