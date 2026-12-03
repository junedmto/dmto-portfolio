// personal.js — the Personal Projects row on the About page.
// Sets the height of the small tiles (3:4 portrait), and when the mouse is
// over one, opens it upwards: its bottom edge stays where it is, and the
// other tiles are squeezed sideways to make room.
(function () {
  initShort();
  initFitText();
  var section = document.querySelector(".pp");
  var row = document.querySelector("[data-pp-row]");
  var tiles = document.querySelectorAll("[data-pp-tile]");
  if (!section || !row || !tiles.length) return;
  if (!window.matchMedia("(hover: hover) and (min-width: 701px)").matches) return;

  var ratio = 4 / 3; // height / width of a tile

  // Height of the small tiles: what one tile would be if they all shared the
  // row equally (but never wider than the maximum tile width).
  function measure() {
    var cs = getComputedStyle(section);
    var gap = parseFloat(cs.getPropertyValue("--pp-gap")) * parseFloat(getComputedStyle(document.documentElement).fontSize) || 6;
    var max = parseFloat(cs.getPropertyValue("--pp-max-tile")) * parseFloat(getComputedStyle(document.documentElement).fontSize) || 192;
    var n = tiles.length;
    var w = Math.min(max, (row.clientWidth - gap * (n - 1)) / n);
    row.style.setProperty("--pp-h", Math.round(w * ratio) + "px");
    row.style.setProperty("--pp-w", Math.floor(w) + "px");
    section.classList.add("pp--js");
  }

  function open(tile) {
    var h = row.getBoundingClientRect().height;
    var nav = document.querySelector(".site-nav");
    var top = (nav ? nav.getBoundingClientRect().bottom : 56) + 12;
    var bottom = row.getBoundingClientRect().bottom;
    // As large as 30% of the window width, but never above the header.
    var bigH = Math.min(Math.min(window.innerWidth * 0.3, 460) * ratio, bottom - top);
    bigH = Math.max(bigH, h);
    tile.style.setProperty("--pp-big-h", Math.round(bigH) + "px");
    tile.style.setProperty("--pp-big-w", Math.round(bigH / ratio) + "px");
    tile.classList.add("is-big");
  }

  function close(tile) {
    tile.classList.remove("is-big");
  }

  measure();
  window.addEventListener("resize", measure);
  window.addEventListener("load", measure);

  tiles.forEach(function (tile) {
    tile.addEventListener("mouseenter", function () { open(tile); });
    tile.addEventListener("mouseleave", function () { close(tile); });
    tile.addEventListener("focus", function () { open(tile); });
    tile.addEventListener("blur", function () { close(tile); });
  });
})();

// The sound button of the YouTube Short ("About me" section).
function initShort() {
  var frame = document.querySelector("[data-short-frame]");
  var button = document.querySelector("[data-short-sound]");
  if (!frame || !button) return;
  var on = false;
  function send(func, args) {
    if (frame.contentWindow) {
      frame.contentWindow.postMessage(JSON.stringify({ event: "command", func: func, args: args || [] }), "*");
    }
  }
  function listen() {
    if (frame.contentWindow) {
      frame.contentWindow.postMessage(JSON.stringify({ event: "listening", id: "short" }), "*");
    }
  }
  frame.addEventListener("load", listen);
  listen();
  button.hidden = false;
  button.addEventListener("click", function () {
    on = !on;
    if (on) {
      send("unMute");
      send("setVolume", [100]);
      send("playVideo");
    } else {
      send("mute");
    }
    button.classList.toggle("is-on", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
    button.setAttribute("aria-label", on ? "Turn sound off" : "Turn sound on");
  });
}

// Sizes a block of text so that it is about as tall as a picture beside it,
// minus a few lines of free space at the bottom. It picks the biggest font
// size that fits and re-checks whenever the window changes size.
//   text, ref   the text block and the element it is matched to
//   freeLines   lines left empty at the bottom
//   minPx/maxPx limits for the font size
function fitTextToHeight(text, ref, freeLines, minPx, maxPx) {
  function fit() {
    var t = text.getBoundingClientRect();
    var r = ref.getBoundingClientRect();
    // Stacked (not side by side), or the picture has not loaded yet: leave
    // the size to the stylesheet.
    if (Math.abs(t.top - r.top) > 8 || r.height < 50) {
      text.style.fontSize = "";
      return;
    }
    var lo = minPx, hi = maxPx;
    for (var i = 0; i < 12; i++) {
      var mid = (lo + hi) / 2;
      text.style.fontSize = mid + "px";
      var line = parseFloat(getComputedStyle(text).lineHeight) || mid * 1.2;
      if (text.offsetHeight + freeLines * line <= r.height) lo = mid; else hi = mid;
    }
    text.style.fontSize = lo.toFixed(1) + "px";
  }
  fit();
  window.addEventListener("resize", fit);
  window.addEventListener("load", fit);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  ref.querySelectorAll("img").forEach(function (img) {
    if (!img.complete) img.addEventListener("load", fit);
  });
}

// The large "About me" text: matched to the Short next to it, leaving about
// two lines free at the bottom.
function initFitText() {
  var text = document.querySelector(".me__text");
  var short = document.querySelector(".me__short");
  if (text && short) fitTextToHeight(text, short, 2, 14, 110);

  // The first text of the About page (the bio): matched to the portrait on
  // its right, leaving one line free.
  var bio = document.querySelector(".about__bio");
  var photo = document.querySelector(".about__photo");
  if (bio && photo) fitTextToHeight(bio, photo, 1, 17, 60);
}
