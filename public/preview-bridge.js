/*
 * UI Fixer preview bridge. Plain JS, no dependencies.
 *
 * Runs inside the preview frame: served from PreviewPort as /__ui-fixer-bridge__.js (live --html /
 * --url pages), or inlined into a --build-static srcdoc with data-static-mode="1". The Studio never
 * touches this document directly; everything goes through postMessage:
 *   - incoming messages are accepted only from window.parent AND from the pinned Studio origin
 *     (http://127.0.0.1:<studioPort> or http://localhost:<studioPort>);
 *   - replies are posted only to that Studio origin.
 * The bridge reports element snaps (selector, bounds, tag, role, label, identifier, motion),
 * route changes, F / I / A shortcuts and wheel gestures, and applies WAAPI speed / freeze.
 */
(function () {
  "use strict";

  if (window.__uiFixerBridgeLoaded) return;
  window.__uiFixerBridgeLoaded = true;
  if (!window.parent || window.parent === window) return;

  var CHANNEL_IN = "ui-fixer-studio";
  var CHANNEL_OUT = "ui-fixer-bridge";
  var script = document.currentScript;
  var STATIC = !!(script && script.getAttribute("data-static-mode") === "1");
  var declared = (script && script.getAttribute("data-studio-origin")) || "";
  var allowedOrigins = [];
  var studioOrigin = null;

  if (STATIC) {
    // Opaque srcdoc sandbox: the Studio is whatever page embeds us (file:// or http).
    allowedOrigins = [declared || "null", "null"];
  } else {
    var match = /^http:\/\/(127\.0\.0\.1|localhost):(\d{1,5})$/.exec(declared);
    if (!match) return;
    allowedOrigins = ["http://127.0.0.1:" + match[2], "http://localhost:" + match[2]];
  }

  var state = {
    speed: 1,
    paused: false,
    mode: "interact",
    pan: false,
    raf: 0,
    lastInnerScrollAt: 0,
    route: "",
  };

  function post(message) {
    message.channel = CHANNEL_OUT;
    if (STATIC) {
      // The sandboxed srcdoc has an opaque origin and cannot name the parent origin reliably.
      window.parent.postMessage(message, "*");
      return;
    }
    // Nothing is sent until the Studio has said hello from window.parent with an allowed origin;
    // from then on every message is pinned to exactly that origin.
    if (!studioOrigin) return;
    window.parent.postMessage(message, studioOrigin);
  }

  function currentRoute() {
    try {
      return location.pathname + location.search + location.hash;
    } catch (e) {
      return "";
    }
  }

  function reportRoute() {
    var route = currentRoute();
    if (route === state.route) return;
    state.route = route;
    post({ type: "route", route: route });
  }

  // ------------------------------------------------------------------ element snap

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function cssEscape(value) {
    if (window.CSS && CSS.escape) return CSS.escape(value);
    return String(value).replace(/([^a-zA-Z0-9_-])/g, "\\$1");
  }

  function liveSelector(elm) {
    if (elm.getAttribute("data-testid")) {
      var testId = elm.getAttribute("data-testid").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      return '[data-testid="' + testId + '"]';
    }
    if (elm.id) return "#" + cssEscape(elm.id);
    var parts = [];
    var current = elm;
    while (current && current.nodeType === 1 && parts.length < 4) {
      var part = current.tagName.toLowerCase();
      var classes = Array.prototype.filter.call(current.classList || [], function (name) {
        return /^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(name);
      }).slice(0, 2);
      if (classes.length) part += "." + classes.join(".");
      var parent = current.parentElement;
      var tagName = current.tagName;
      var siblings = parent ? Array.prototype.filter.call(parent.children, function (child) {
        return child.tagName === tagName;
      }) : [];
      if (siblings.length > 1) part += ":nth-of-type(" + (siblings.indexOf(current) + 1) + ")";
      parts.unshift(part);
      var selector = parts.join(" > ");
      try {
        if (document.querySelectorAll(selector).length === 1) return selector;
      } catch (e) {}
      current = current.parentElement;
    }
    return parts.join(" > ");
  }

  function cssDurationMs(value) {
    var amount = parseFloat(value);
    if (!isFinite(amount)) return "";
    return Math.round(amount * (/ms\s*$/i.test(value) ? 1 : 1000)) + "ms";
  }

  /** Timing summary for the element: WAAPI first, then computed CSS transition / animation. */
  function extractMotionInfo(target) {
    var details = [];
    var animations = [];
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
          if (keyframes && keyframes.length > 0 && keyframes[0].easing) easing = keyframes[0].easing;
        }
        var part = anim.animationName || anim.transitionProperty || "animation";
        if (isFinite(duration)) part += " " + Math.round(duration) + "ms";
        if (easing) part += " " + easing;
        if (anim.playState) part += " " + anim.playState;
        var currentTime = typeof anim.currentTime === "number" ? anim.currentTime : NaN;
        if (isFinite(duration) && duration > 0 && isFinite(currentTime)) {
          part += " " + Math.round((currentTime / duration) * 100) + "%";
        }
        details.push(part);
      } catch (e) {}
    });
    if (!details.length && target) {
      try {
        var style = window.getComputedStyle(target);
        var transitionDuration = style.transitionDuration;
        var animationName = style.animationName;
        if (transitionDuration && transitionDuration.split(",").some(function (value) { return parseFloat(value) > 0; })) {
          details.push(
            (style.transitionProperty || "transition").split(",")[0].trim() + " " +
            cssDurationMs(transitionDuration.split(",")[0].trim()) + " " +
            (style.transitionTimingFunction || "ease")
          );
        }
        if (animationName && animationName !== "none") {
          details.push(
            animationName.split(",")[0].trim() + " " +
            cssDurationMs((style.animationDuration || "").split(",")[0].trim()) + " " +
            (style.animationTimingFunction || "ease")
          );
        }
      } catch (e) {}
    }
    if (state.speed !== 1) details.push("speed=" + state.speed + "x");
    if (state.paused) details.push("frozen");
    return details.join(" · ").trim().slice(0, 500);
  }

  function elementAt(x, y) {
    var width = window.innerWidth || document.documentElement.clientWidth;
    var height = window.innerHeight || document.documentElement.clientHeight;
    var target = document.elementFromPoint(x, y);
    if (!target) return null;
    var semantic = "button,a[href],input,textarea,select,[role],[data-testid],h1,h2,h3,h4,h5,h6,label,img,nav,header,section,article";
    var chosen = null;
    var current = target;
    while (current && current !== document.documentElement) {
      if (current.matches && current.matches(semantic)) {
        chosen = current;
        break;
      }
      current = current.parentElement;
    }
    if (!chosen) {
      current = target;
      while (current && current !== document.documentElement) {
        var bounds = current.getBoundingClientRect();
        if (bounds.width > 0 && bounds.height > 0 && bounds.width * bounds.height < width * height * 0.9) {
          chosen = current;
          break;
        }
        current = current.parentElement;
      }
    }
    if (!chosen) chosen = target;
    var r = chosen.getBoundingClientRect();
    var left = clamp(r.left, 0, width);
    var top = clamp(r.top, 0, height);
    var right = clamp(r.right, 0, width);
    var bottom = clamp(r.bottom, 0, height);
    var tag = chosen.tagName.toLowerCase();
    var role = chosen.getAttribute("role") || (tag === "a" ? "link" : tag === "button" ? "button" : tag);
    var label = chosen.getAttribute("aria-label") || chosen.getAttribute("alt") ||
      (chosen.innerText || chosen.textContent || "").trim().replace(/\s+/g, " ").slice(0, 200);
    return {
      role: role,
      tag: tag,
      label: label,
      title: chosen.getAttribute("title") || "",
      identifier: chosen.getAttribute("data-testid") || chosen.id || "",
      selector: liveSelector(chosen),
      rect: [Math.round(left), Math.round(top), Math.round(Math.max(0, right - left)), Math.round(Math.max(0, bottom - top))],
      route: currentRoute(),
      motion: extractMotionInfo(chosen),
    };
  }

  // ------------------------------------------------------------------ motion (WAAPI)

  function applyMotion() {
    try {
      if (!document.getAnimations) return;
      document.getAnimations().forEach(function (anim) {
        try {
          if (anim.playbackRate !== state.speed) {
            try {
              anim.playbackRate = state.speed;
            } catch (e) {
              if (anim.updatePlaybackRate) anim.updatePlaybackRate(state.speed);
            }
          }
          if (state.paused) {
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

  function syncMotionLoop() {
    var active = state.speed !== 1 || state.paused;
    if (!active) {
      if (state.raf) cancelAnimationFrame(state.raf);
      state.raf = 0;
      return;
    }
    if (state.raf) return;
    var tick = function () {
      state.raf = 0;
      if (state.speed === 1 && !state.paused) return;
      applyMotion();
      state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
  }

  ["transitionrun", "transitionstart", "animationstart"].forEach(function (name) {
    document.addEventListener(name, applyMotion, true);
  });

  // ------------------------------------------------------------------ wheel & keys

  function normalizeWheelDelta(e) {
    var dx = e.deltaX;
    var dy = e.deltaY;
    if (e.deltaMode === 1) {
      dx *= 16;
      dy *= 16;
    } else if (e.deltaMode === 2) {
      var vh = window.innerHeight || 600;
      dx *= vh;
      dy *= vh;
    }
    return { dx: dx, dy: dy };
  }

  function canScrollInDirection(target, root, dx, dy) {
    var current = target && target.nodeType === 1 ? target : root;
    var result = { x: false, y: false, hasOverflowX: false, hasOverflowY: false };
    while (current) {
      if (current.nodeType === 1) {
        var isDocumentRoot = current === root || current === document.documentElement || current === document.body;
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
        if (hasOverflowX && ((dx < 0 && current.scrollLeft > 0) || (dx > 0 && current.scrollLeft + current.clientWidth < current.scrollWidth - 1))) {
          result.x = true;
        }
        if (hasOverflowY && ((dy < 0 && current.scrollTop > 0) || (dy > 0 && current.scrollTop + current.clientHeight < current.scrollHeight - 1))) {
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

  function shouldLetPrototypeScroll(target, dx, dy) {
    var root = document.scrollingElement || document.documentElement || document.body;
    var scroll = canScrollInDirection(target, root, dx, dy);
    var vertical = Math.abs(dy) >= Math.abs(dx);
    var now = window.performance ? performance.now() : Date.now();
    if ((vertical && scroll.y) || (!vertical && scroll.x)) {
      state.lastInnerScrollAt = now;
      return true;
    }
    return now - state.lastInnerScrollAt < 220 && ((vertical && scroll.hasOverflowY) || (!vertical && scroll.hasOverflowX));
  }

  document.addEventListener("wheel", function (event) {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      post({ type: "wheel", action: "zoom", deltaY: event.deltaY, ctrlKey: event.ctrlKey, clientX: event.clientX, clientY: event.clientY });
      return;
    }
    var delta = normalizeWheelDelta(event);
    if (!state.pan && shouldLetPrototypeScroll(event.target, delta.dx, delta.dy)) return;
    event.preventDefault();
    post({ type: "wheel", action: "pan", dx: delta.dx, dy: delta.dy, shiftKey: event.shiftKey });
  }, { capture: true, passive: false });

  document.addEventListener("keydown", function (event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    var target = event.target;
    if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    var key = String(event.key || "").toLowerCase();
    if (key === "f" || key === "i" || key === "a") post({ type: "key", key: key });
  }, true);

  // ------------------------------------------------------------------ routes

  ["pushState", "replaceState"].forEach(function (name) {
    var original = history[name];
    if (typeof original !== "function") return;
    history[name] = function () {
      var result = original.apply(this, arguments);
      try {
        reportRoute();
      } catch (e) {}
      return result;
    };
  });
  window.addEventListener("popstate", reportRoute);
  window.addEventListener("hashchange", reportRoute);

  // ------------------------------------------------------------------ messages from the Studio

  window.addEventListener("message", function (event) {
    if (event.source !== window.parent) return;
    if (allowedOrigins.indexOf(event.origin) < 0) return;
    if (!STATIC) {
      if (studioOrigin && event.origin !== studioOrigin) return;
    }
    var data = event.data;
    if (!data || typeof data !== "object" || data.channel !== CHANNEL_IN) return;
    if (!STATIC && !studioOrigin) studioOrigin = event.origin;
    switch (data.type) {
      case "hello":
        state.route = currentRoute();
        post({ type: "ready", route: state.route, title: String(document.title || "").slice(0, 200) });
        break;
      case "hitTest": {
        var element = null;
        try {
          element = elementAt(Number(data.x), Number(data.y));
        } catch (e) {
          element = null;
        }
        post({ type: "hit", id: data.id, element: element });
        break;
      }
      case "motion": {
        var speed = Number(data.speed);
        state.speed = [1, 0.5, 0.25, 0.1].indexOf(speed) >= 0 ? speed : 1;
        state.paused = !!data.paused;
        applyMotion();
        syncMotionLoop();
        break;
      }
      case "mode":
        state.mode = data.mode === "annotate" ? "annotate" : "interact";
        state.pan = !!data.pan;
        break;
      case "reload":
        try {
          location.reload();
        } catch (e) {}
        break;
      default:
        break;
    }
  });

})();
