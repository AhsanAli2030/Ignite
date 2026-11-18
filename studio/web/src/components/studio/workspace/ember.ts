/**
 * The ember the character throws at a note's pin: a small spark of Studio's own, drawn over the frame (the app draws only the pin), going from the character's hand to where the
 * pin will be. It leaves up and away from the target and is pulled onto it by a spring (Kiln.motion), so it arcs and is never on rails; three fainter ones follow it a beat behind
 * on springs of their own. It lands where `to` says it is (asked every frame: the page may scroll under it), and `landed` is called as it touches, so the pin can come in at that
 * moment. It bursts there and is gone. Transform and opacity only. Reduced motion has no throw: the caller does not ask for one. Returns the way to stop it, which takes it off the page.
 */
export function throwEmber(from: [number, number], to: () => [number, number], landed: () => void): () => void {
  const M = window.Kiln?.motion;
  if (!M) { landed(); return () => {}; }   // no motion library (not loaded, or it failed): nothing is thrown, and the pin comes in
  const [tx0, ty0] = to();
  const bits = [11, 7, 6, 5].map((d, i) => {
    const e = document.createElement('i');
    e.className = i ? 's-ember' : 's-ember s-ember--head'; e.setAttribute('aria-hidden', 'true'); e.style.setProperty('--d', `${d}px`);
    document.body.append(e);
    return e;
  });
  const head = M.point({ x: from[0], y: from[1], tx: tx0, ty: ty0, damping: 1, response: .38 });
  head.x.push(Math.sign(from[0] - tx0 || 1) * 90); head.y.push(-820);   // up, and a little away from where it is going
  const tails = [.5, .62, .76].map((response) => M.point({ x: from[0], y: from[1], tx: from[0], ty: from[1], damping: 1, response }));
  const off = () => bits.forEach((e) => e.remove());
  const burst = M.spring({ value: 0, target: 0, response: .2, damping: 1 });
  let t = 0, hit = false;
  const put = (e: HTMLElement, x: number, y: number, k: number, o: number) => { e.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${k.toFixed(3)})`; e.style.opacity = String(o); };
  const cancel = M.run((dt) => {
    t += dt;
    if (!hit) {
      const [x, y] = to();
      head.to(x, y); head.step(dt);
      if (t > .12 && Math.hypot(x - head.x.value, y - head.y.value) < 7) { hit = true; burst.to(1); landed(); }
    } else burst.step(dt);
    const b = burst.value, [hx, hy] = [head.x.value, head.y.value];
    tails.forEach((p, i) => { p.to(hx, hy); p.step(dt); put(bits[i + 1], p.x.value, p.y.value, 1 - .25 * b, (.55 - .17 * i) * (1 - b)); });
    put(bits[0], hx, hy, 1 + 1.6 * b, 1 - b);
    if (hit && burst.settled()) { off(); return false; }
    if (t > 1.6) { if (!hit) { hit = true; landed(); } off(); return false; }   // it never got there (the target left): it goes, and the pin comes in
  });
  return () => { cancel(); off(); };
}
