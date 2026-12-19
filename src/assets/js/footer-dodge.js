// footer-dodge.js — the "Work Desk" easter egg in the footer (computers only).
//
// The link looks like all the others, but when the mouse comes near it slides
// away. After a few escapes (or once it is cornered) it relents, glides back
// home and lets itself be clicked. Move the mouse far away for a moment and it
// starts dodging again.
//
// Things you can change:
//   RADIUS    how close the mouse can get before the link moves away (pixels)
//   ESCAPES   how many times it escapes before it relents
//   FORGIVE   how long (ms) the mouse must stay away before it dodges again
(function () {
  var link = document.querySelector("[data-dodge]");
  var footer = document.querySelector(".site-footer");
  if (!link || !footer) return;
  if (!window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 701px)").matches) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var RADIUS = 120;
  var ESCAPES = 5;
  var FORGIVE = 1500;

  var pos = { x: 0, y: 0 }; // how far the link is from its home
  var pointer = null; // last mouse position in the window
  var near = false; // is the mouse inside the field right now?
  var escapes = 0;
  var cornered = 0; // frames spent pinned against an edge with the mouse on it
  var relented = false;
  var awaySince = 0;
  var raf = 0;
  var visible = false;

  document.addEventListener(
    "pointermove",
    function (e) {
      if (e.pointerType === "mouse") pointer = { x: e.clientX, y: e.clientY };
      if (visible && !raf) raf = requestAnimationFrame(frame);
    },
    { passive: true }
  );
  document.addEventListener("mouseleave", function () {
    pointer = null;
  });

  // Only run while the footer is on screen.
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      if (visible && !raf) raf = requestAnimationFrame(frame);
    }).observe(footer);
  } else {
    visible = true;
  }

  function frame() {
    raf = 0;
    if (!visible) return;

    var r = link.getBoundingClientRect();
    var home = { left: r.left - pos.x, top: r.top - pos.y, w: r.width, h: r.height };
    var cx = r.left + r.width / 2;
    var cy = r.top + r.height / 2;
    var dist = pointer ? Math.hypot(pointer.x - cx, pointer.y - cy) : Infinity;
    var homeDist = pointer
      ? Math.hypot(pointer.x - (home.left + home.w / 2), pointer.y - (home.top + home.h / 2))
      : Infinity;
    var now = performance.now();

    if (relented) {
      // glide home and stay put, until the mouse has been away for a while
      pos.x *= 0.85;
      pos.y *= 0.85;
      if (homeDist > RADIUS * 2.2) {
        if (!awaySince) awaySince = now;
        if (now - awaySince > FORGIVE) {
          relented = false;
          escapes = 0;
        }
      } else {
        awaySince = 0;
      }
    } else if (pointer && dist < RADIUS) {
      if (!near) {
        near = true;
        escapes++;
      }
      // slide directly away from the mouse, faster the closer it is
      var dx = cx - pointer.x;
      var dy = cy - pointer.y;
      var d = Math.max(dist, 1);
      var push = (RADIUS - dist) * 0.35 + 1;
      pos.x += (dx / d) * push;
      pos.y += (dy / d) * push;

      // stay inside the footer
      var fr = footer.getBoundingClientRect();
      var minX = fr.left + 8 - home.left;
      var maxX = fr.right - 8 - (home.left + home.w);
      var minY = fr.top + 8 - home.top;
      var maxY = fr.bottom - 8 - (home.top + home.h);
      var cx2 = Math.min(maxX, Math.max(minX, pos.x));
      var cy2 = Math.min(maxY, Math.max(minY, pos.y));
      var pinned = cx2 !== pos.x || cy2 !== pos.y;
      pos.x = cx2;
      pos.y = cy2;
      cornered = pinned && dist < RADIUS * 0.45 ? cornered + 1 : 0;

      if (cornered > 30 || escapes > ESCAPES) {
        relented = true;
        cornered = 0;
        near = false;
        awaySince = 0;
      }
    } else {
      near = false;
      cornered = 0;
      // the mouse is not near: drift back home
      pos.x *= 0.92;
      pos.y *= 0.92;
    }

    link.style.transform = "translate(" + pos.x.toFixed(1) + "px," + pos.y.toFixed(1) + "px)";
    var moving = Math.abs(pos.x) > 0.2 || Math.abs(pos.y) > 0.2;
    if (moving || relented || near) raf = requestAnimationFrame(frame);
  }
})();
