  /* ---------------- Motion: one small spring and projection helper (Kiln.motion) ----------------
     Everything the person moves (a drag, a fling, a drop, a sheet, a pane) runs on this. Units: pixels, seconds, pixels per second.
       var s = Kiln.motion.spring({ value: 0 });      // damping 1 (critical), response 0.35 s
       s.to(120);                                      // re-target: the live value and velocity carry through
       Kiln.motion.run(function (dt) { s.step(dt); el.style.transform = 'translateX(' + s.value + 'px)'; return !s.settled(); });
     spring(o)            { value, target, velocity, damping, response }: damping is a fraction of critical (1 = none overshoots, 0.8 after a flick or a throw),
                          response is the time to cover most of the way, in seconds (0.3-0.4). Returns a spring: value, velocity, target and
                            to(target, o?)  re-target from where it is; o may change { damping, response } (a throw lowers damping)
                            set(value)      jump to value, stopped (the thumb grabbed it)
                            push(v)         add velocity (px/s)
                            step(dt)        advance dt seconds (exact, so any frame rate gives the same path); true while still moving
                            settled(eps)    within eps (0.05 px) of the target and slower than eps px/s
     point(o)             { x, y, ...} a spring for each axis: .x and .y are springs of their own (so X and Y can differ), plus
                          to(x, y, o?), set(x, y), step(dt), settled(), and velocity() = [vx, vy]
     project(v, d = .998) where a thing moving at v px/s ends if it slides to a stop: (v / 1000) · d / (1 - d), in px
     snap(value, v, targets, d = .998)   the target nearest the projected endpoint of value moving at v
     rubberband(over, dimension, c = .55)   how far past an edge a thing drawn out by `over` px shows: 0 at the edge, never more than dimension
     band(value, lo, hi, dimension, c)      value, held between lo and hi, rubber-banding past them
     tracker(windowMs = 100)   release velocity: .push(t ms, x, y), .velocity(now ms) = [vx, vy] px/s (0 once it has been still for 60 ms), .reset()
     run(fn)              calls fn(dt seconds) each frame (dt at most .05) until it returns false; returns cancel(). */
  var Motion = (function () {
    function spring(o) {
      o = o || {};
      var s = {
        value: o.value || 0, target: o.target != null ? o.target : o.value || 0, velocity: o.velocity || 0,
        damping: o.damping != null ? o.damping : 1, response: o.response || 0.35,
        to: function (target, p) {
          s.target = target;
          if (p) { if (p.damping != null) s.damping = p.damping; if (p.response != null) s.response = p.response; }
          return s;
        },
        set: function (value) { s.value = s.target = value; s.velocity = 0; return s; },
        push: function (v) { s.velocity += v; return s; },
        step: function (dt) {
          if (!(dt > 0)) return !s.settled();
          var w = 2 * Math.PI / s.response, z = Math.min(1, Math.max(0.05, s.damping)), a = s.value - s.target, v = s.velocity, e = Math.exp(-z * w * dt);
          if (z === 1) {
            var b = v + w * a;
            s.value = s.target + (a + b * dt) * e;
            s.velocity = (b - w * (a + b * dt)) * e;
          } else {
            var wd = w * Math.sqrt(1 - z * z), c = (v + z * w * a) / wd, cs = Math.cos(wd * dt), sn = Math.sin(wd * dt);
            s.value = s.target + e * (a * cs + c * sn);
            s.velocity = e * (v * cs - (a * wd + c * z * w) * sn);
          }
          if (s.settled()) { s.value = s.target; s.velocity = 0; return false; }
          return true;
        },
        settled: function (eps) { eps = eps || 0.05; return Math.abs(s.value - s.target) < eps && Math.abs(s.velocity) < eps; }
      };
      return s;
    }
    function point(o) {
      o = o || {};
      var p = {
        x: spring({ value: o.x, target: o.tx, velocity: o.vx, damping: o.damping, response: o.response }),
        y: spring({ value: o.y, target: o.ty, velocity: o.vy, damping: o.damping, response: o.response }),
        to: function (x, y, q) { p.x.to(x, q); p.y.to(y, q); return p; },
        set: function (x, y) { p.x.set(x); p.y.set(y); return p; },
        step: function (dt) { var a = p.x.step(dt), b = p.y.step(dt); return a || b; },
        settled: function (eps) { return p.x.settled(eps) && p.y.settled(eps); },
        velocity: function () { return [p.x.velocity, p.y.velocity]; }
      };
      return p;
    }
    function project(v, d) { d = d || 0.998; return (v / 1000) * d / (1 - d); }
    function snap(value, v, targets, d) {
      var end = value + project(v, d), best = targets[0], gap = Infinity;
      for (var i = 0; i < targets.length; i++) { var g = Math.abs(targets[i] - end); if (g < gap) { gap = g; best = targets[i]; } }
      return best;
    }
    function rubberband(over, dimension, c) {
      c = c || 0.55;
      var k = Math.abs(over) * c / dimension;
      return (over < 0 ? -1 : 1) * (1 - 1 / (k + 1)) * dimension;
    }
    function band(value, lo, hi, dimension, c) {
      return value < lo ? lo + rubberband(value - lo, dimension, c) : value > hi ? hi + rubberband(value - hi, dimension, c) : value;
    }
    function tracker(windowMs) {
      var w = windowMs || 100, pts = [];
      return {
        push: function (t, x, y) { pts.push({ t: t, x: x, y: y }); while (pts.length > 2 && t - pts[0].t > w) pts.shift(); },
        velocity: function (now) {
          var n = pts.length;
          if (n < 2 || now - pts[n - 1].t > 60) return [0, 0];       // held still before the release: it is let go at rest
          var a = pts[0], b = pts[n - 1], dt = b.t - a.t;
          return dt > 0 ? [(b.x - a.x) / dt * 1000, (b.y - a.y) / dt * 1000] : [0, 0];
        },
        reset: function () { pts = []; }
      };
    }
    function run(fn) {
      var id = 0, last = 0, dead = false;
      function frame(now) {
        if (dead) return;
        var dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
        last = now;
        if (fn(dt) === false) return;
        id = requestAnimationFrame(frame);
      }
      id = requestAnimationFrame(frame);
      return function () { dead = true; cancelAnimationFrame(id); };
    }
    return { spring: spring, point: point, project: project, snap: snap, rubberband: rubberband, band: band, tracker: tracker, run: run };
  })();
