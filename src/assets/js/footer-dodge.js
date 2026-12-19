// footer-dodge.js — the "Desk" easter egg in the footer (computers only).
//
// The link looks like all the others, but when the mouse comes near it drifts
// away (never far), then glides back with a tiny bounce once the mouse leaves.
// After a few tries it gives in and stays put so it can be clicked; move the
// mouse well away and it starts dodging again. Modelled on the "Dodge Field"
// component from reactbits.dev (same settings, names and defaults).
//
// Things you can change:
//   RADIUS    how close the mouse gets (to the link's home) before it reacts, in pixels
//   REACH     the furthest it ever moves from home, in pixels
//   FALLOFF   how sharply the push grows as the mouse gets closer (higher = gentler far away)
//   FLEE_MS   how fast it moves away (milliseconds, smaller = snappier)
//   RETURN_MS how long it takes to glide home
//   BOUNCE    overshoot when it arrives home (0 = none, 0.1 = a tiny bounce)
//   PATIENCE  how many times it dodges before it gives in
//   LABELS    what the link says on its 1st, 2nd... dodge; once it gives in it goes back to its normal text
//   LABEL_DELAY_MS how long it must have been dodging before the words appear
//   FORGIVE_MS how long (ms) the mouse must stay away before it starts dodging again
(function () {
  var link = document.querySelector("[data-dodge]");
  var footer = document.querySelector(".site-footer");
  if (!link || !footer) return;
  if (!window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 701px)").matches) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var RADIUS = 120;
  var REACH = 65;
  var FALLOFF = 2;
  var FLEE_MS = 130;
  var RETURN_MS = 620;
  var BOUNCE = 0.1;
  var PATIENCE = 2;
  var LABELS = ["Too slow!", "Almost"];
  var LABEL_DELAY_MS = 1000;
  var FORGIVE_MS = 2500; // how long the mouse must stay away before it dodges again

  // Spring settings worked out from the durations above.
  var wFlee = 4.6 / (FLEE_MS / 1000); // critically damped: settles in about FLEE_MS
  var zRet = -Math.log(Math.max(BOUNCE, 0.001)) / Math.sqrt(Math.PI * Math.PI + Math.pow(Math.log(Math.max(BOUNCE, 0.001)), 2));
  if (BOUNCE <= 0) zRet = 1;
  var wRet = 4 / (zRet * (RETURN_MS / 1000));

  var original = link.textContent.trim();
  link.setAttribute("aria-label", original); // screen readers always hear the real name
  function say(text) {
    if (link.textContent !== text) link.textContent = text;
  }

  var pos = { x: 0, y: 0 }; // where the link is, relative to its home
  var vel = { x: 0, y: 0 };
  var pointer = null; // last mouse position in the window
  var inside = false; // is the mouse inside the field?
  var dodges = 0;
  var gaveIn = false;
  var outSince = 0;
  var labelAt = 0; // when the pending label should appear (0 = none)
  var pendingLabel = null;
  var raf = 0;
  var last = 0;
  var visible = false;

  function wake() {
    if (visible && !raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }

  document.addEventListener(
    "pointermove",
    function (e) {
      if (e.pointerType !== "mouse") return;
      pointer = { x: e.clientX, y: e.clientY };
      wake();
    },
    { passive: true }
  );
  document.documentElement.addEventListener("mouseleave", function () {
    pointer = null;
    wake();
  });

  // Only run while the footer is on screen.
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      wake();
    }).observe(footer);
  } else {
    visible = true;
  }

  function frame(now) {
    raf = 0;
    if (!visible) return;
    var dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;

    // Where home is (the link's box minus how far it has moved).
    var r = link.getBoundingClientRect();
    var hl = r.left - pos.x;
    var ht = r.top - pos.y;
    var hcx = hl + r.width / 2;
    var hcy = ht + r.height / 2;

    var dx = pointer ? pointer.x - hcx : Infinity;
    var dy = pointer ? pointer.y - hcy : Infinity;
    var dist = pointer ? Math.hypot(dx, dy) : Infinity;

    // Count a dodge each time the mouse walks into the field (with a little
    // margin on the way out, so jitter at the edge does not count twice).
    if (!inside && dist < RADIUS) {
      inside = true;
      outSince = 0;
      dodges++;
      if (dodges > PATIENCE) gaveIn = true;
      if (gaveIn) {
        labelAt = 0;
        say(original);
      } else {
        // Words only appear once it has been running for a moment.
        pendingLabel = LABELS[dodges - 1] || original;
        labelAt = now + LABEL_DELAY_MS;
      }
    } else if (inside && dist > RADIUS * 1.25) {
      inside = false;
      outSince = now;
    }
    if (labelAt && now >= labelAt) {
      if (inside && !gaveIn) say(pendingLabel);
      labelAt = 0;
    }
    // Mouse gone for a while: forgive, and start dodging again.
    if (!inside && outSince && now - outSince > FORGIVE_MS && dist > RADIUS * 1.25) {
      dodges = 0;
      gaveIn = false;
      outSince = 0;
      labelAt = 0;
      say(original);
    }

    // Where it wants to be: straight away from the mouse, further the closer
    // the mouse is.
    var tx = 0;
    var ty = 0;
    if (inside && !gaveIn && dist < RADIUS) {
      var f = Math.pow(1 - dist / RADIUS, FALLOFF);
      var ux = dist > 1 ? -dx / dist : 0;
      var uy = dist > 1 ? -dy / dist : -1;
      tx = ux * REACH * f;
      ty = uy * REACH * f;
    }

    // Stay inside the footer.
    var fr = footer.getBoundingClientRect();
    var minX = fr.left + 8 - hl;
    var maxX = fr.right - 8 - (hl + r.width);
    var minY = fr.top + 8 - ht;
    var maxY = fr.bottom - 8 - (ht + r.height);
    tx = Math.min(maxX, Math.max(minX, tx));
    ty = Math.min(maxY, Math.max(minY, ty));

    // A spring toward the target: snappy when running away, a soft glide
    // (with a hint of bounce) when going home.
    var fleeing = Math.hypot(tx, ty) > Math.hypot(pos.x, pos.y) + 0.5;
    var w = fleeing ? wFlee : wRet;
    var z = fleeing ? 1 : zRet;
    var steps = Math.ceil(dt / (1 / 240));
    var h = dt / steps;
    for (var i = 0; i < steps; i++) {
      vel.x += (-w * w * (pos.x - tx) - 2 * z * w * vel.x) * h;
      vel.y += (-w * w * (pos.y - ty) - 2 * z * w * vel.y) * h;
      pos.x += vel.x * h;
      pos.y += vel.y * h;
    }

    link.style.transform = "translate(" + pos.x.toFixed(2) + "px," + pos.y.toFixed(2) + "px)";

    var moving = Math.abs(pos.x) + Math.abs(pos.y) > 0.05 || Math.abs(vel.x) + Math.abs(vel.y) > 0.05;
    if (moving || inside || outSince || labelAt || dist < RADIUS * 3) {
      raf = requestAnimationFrame(frame);
    } else {
      link.style.transform = "";
      pos.x = pos.y = vel.x = vel.y = 0;
    }
  }
})();
