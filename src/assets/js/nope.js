// nope.js — the 404 page's "Nope": the letters turn into dashed outlines
// around the mouse (like reactbits' Tech Text). On phones the dashed spot
// drifts across the word by itself, and follows your finger while you touch.
//
// Things you can change:
//   SIZE   how big the dashed spot is (in the word's own units; the word is about 600 wide)
//   EASE   how quickly the spot follows (higher = snappier)
(function () {
  var svg = document.querySelector("[data-nope]");
  if (!svg) return;
  var SIZE = 170;
  var EASE = 9;

  var grads = [document.getElementById("nope-in"), document.getElementById("nope-out")];
  var touch = window.matchMedia("(hover: none)").matches;
  var still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Fit the viewBox snugly around the word once the font is ready.
  function fit() {
    try {
      var b = svg.querySelector(".nf__solid").getBBox();
      var pad = 6;
      svg.setAttribute("viewBox", [b.x - pad, b.y - pad, b.width + pad * 2, b.height + pad * 2].join(" "));
    } catch (e) {}
  }
  fit();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);

  var pos = { x: 300, y: -80 };
  var aim = null; // where the pointer is, in the word's units (null = nowhere)
  var r = 0;
  var fingerUntil = 0;

  function toWord(x, y) {
    var m = svg.getScreenCTM();
    if (!m) return null;
    var p = svg.createSVGPoint();
    p.x = x;
    p.y = y;
    return p.matrixTransform(m.inverse());
  }

  window.addEventListener("pointermove", function (e) {
    aim = toWord(e.clientX, e.clientY);
    if (e.pointerType !== "mouse") fingerUntil = performance.now() + 1500;
  }, { passive: true });
  window.addEventListener("pointerdown", function (e) {
    aim = toWord(e.clientX, e.clientY);
    if (e.pointerType !== "mouse") fingerUntil = performance.now() + 1500;
  }, { passive: true });
  document.documentElement.addEventListener("mouseleave", function () {
    aim = null;
  });

  var last = performance.now();
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    var vb = svg.viewBox.baseVal;
    var target = aim;
    var want = 0;

    if (touch && !still && now > fingerUntil) {
      // Drift slowly back and forth across the word.
      var t = now / 1000;
      target = { x: vb.x + vb.width * (0.5 + 0.45 * Math.sin(t * 0.55)), y: vb.y + vb.height * (0.5 + 0.3 * Math.sin(t * 1.3)) };
    }
    if (target) {
      // Only show the spot while the pointer is reasonably near the word.
      var dx = Math.max(vb.x - target.x, 0, target.x - (vb.x + vb.width));
      var dy = Math.max(vb.y - target.y, 0, target.y - (vb.y + vb.height));
      want = Math.hypot(dx, dy) < SIZE * 1.2 ? SIZE : 0;
      var k = Math.min(1, dt * EASE);
      pos.x += (target.x - pos.x) * k;
      pos.y += (target.y - pos.y) * k;
    }
    r += (want - r) * Math.min(1, dt * 6);

    for (var i = 0; i < 2; i++) {
      grads[i].setAttribute("cx", pos.x.toFixed(1));
      grads[i].setAttribute("cy", pos.y.toFixed(1));
      grads[i].setAttribute("r", Math.max(0.01, r).toFixed(1));
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
