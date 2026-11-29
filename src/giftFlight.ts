/**
 * "Out of the pile" flight for the pinch reveal card.
 * The card starts at the screen position of a real gift in the tree, arcs up
 * toward the viewer with a little spin, overshoots and settles in its usual
 * centred spot. Only transform/opacity are touched per frame, plus a small
 * 2D sparkle trail, so it stays cheap on phones.
 */

export type FlightStart = { x: number; y: number; size: number };

const DURATION = 860;

type Spark = { x: number; y: number; vx: number; vy: number; life: number; size: number; hue: number };

export function createGiftFlight(reveal: HTMLElement, card: HTMLElement) {
  const frame = card.querySelector<HTMLElement | SVGElement>('.frame-svg');
  const trail = document.createElement('canvas');
  trail.className = 'reveal-trail';
  reveal.insertBefore(trail, card);
  const ctx = trail.getContext('2d');
  const sparks: Spark[] = [];
  let raf = 0;
  let flying = false;
  let trailRaf = 0;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  function sizeTrail() {
    const ratio = Math.min(1.5, window.devicePixelRatio || 1);
    const w = Math.round(window.innerWidth * ratio);
    const h = Math.round(window.innerHeight * ratio);
    if (trail.width !== w || trail.height !== h) {
      trail.width = w;
      trail.height = h;
    }
    ctx?.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function clearInline() {
    card.style.transition = '';
    card.style.transform = '';
    card.style.opacity = '';
    card.style.filter = '';
    if (frame) frame.style.opacity = '';
    card.classList.remove('bare');
  }

  function cancel() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    flying = false;
    clearInline();
  }

  function drawTrail() {
    if (!ctx) return;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.life -= 1 / 30;
      if (s.life <= 0) {
        sparks.splice(i, 1);
        continue;
      }
      s.x += s.vx;
      s.y += s.vy;
      s.vy += 0.06;
      const a = Math.min(1, s.life * 1.6);
      ctx.fillStyle = `hsla(${s.hue}, 95%, 72%, ${a * 0.85})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size * (0.4 + s.life * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    if (sparks.length || flying) trailRaf = requestAnimationFrame(drawTrail);
    else {
      trailRaf = 0;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  }

  function emit(x: number, y: number, strength: number) {
    const count = Math.max(1, Math.round(3 * strength));
    for (let i = 0; i < count && sparks.length < 90; i++) {
      sparks.push({
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 1.4,
        vy: (Math.random() - 0.5) * 1.4,
        life: 0.55 + Math.random() * 0.45,
        size: 1.4 + Math.random() * 2.6,
        hue: 38 + Math.random() * 18,
      });
    }
  }

  /** Fly the (already shown) card from `start` to its resting place. */
  function launch(start: FlightStart | null) {
    cancel();
    if (!start || reduced.matches) return;
    const rect = card.getBoundingClientRect();
    // getBoundingClientRect includes the CSS start transform; use layout size.
    const cardW = card.offsetWidth || rect.width;
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    // The window is ~67% of the card and the box art ~70% of the window.
    const s0 = Math.min(0.3, Math.max(0.05, (start.size * 1.2) / (cardW * 0.67 * 0.7)));
    const dx0 = start.x - cx;
    const dy0 = start.y - cy;
    // Control point: lifted above both ends and pushed outward, so it arcs.
    const side = dx0 === 0 ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(dx0);
    const c1x = dx0 * 0.45 + side * window.innerWidth * 0.08;
    const c1y = Math.min(dy0, 0) - window.innerHeight * 0.26;
    const spin0 = side * (22 + Math.random() * 14);
    const t0 = performance.now();
    flying = true;
    sizeTrail();
    card.style.transition = 'none';
    card.style.filter = 'none';
    // Leave the pile as a bare present/photo; the frame and backdrop grow in mid-air.
    card.classList.add('bare');

    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / DURATION);
      // Position: ease-out along a quadratic Bezier, landing by ~82%.
      const p = 1 - Math.pow(1 - Math.min(1, t / 0.82), 3);
      const u = 1 - p;
      const x = u * u * dx0 + 2 * u * p * c1x;
      const y = u * u * dy0 + 2 * u * p * c1y;
      // Scale: small gift -> past full size (toward the viewer) -> settle at 1.
      let scale: number;
      if (t < 0.78) scale = s0 + (1.1 - s0) * (1 - Math.pow(1 - t / 0.78, 2.2));
      else scale = 1.1 - 0.1 * Math.sin(((t - 0.78) / 0.22) * Math.PI * 0.5);
      // Spin unwinds with a tiny wobble at the end.
      const spin = spin0 * Math.pow(1 - p, 1.6) + Math.sin(t * Math.PI * 3) * (1 - t) * 3;
      card.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(4)}) rotate(${spin.toFixed(2)}deg)`;
      card.style.opacity = String(Math.min(1, 0.8 + t * 4));
      if (frame) frame.style.opacity = String(Math.max(0, Math.min(1, (t - 0.35) / 0.4)));
      if (t > 0.42) card.classList.remove('bare');
      if (t < 0.85) emit(cx + x, cy + y, 1 - t);
      if (!trailRaf) trailRaf = requestAnimationFrame(drawTrail);
      if (t < 1) raf = requestAnimationFrame(step);
      else {
        raf = 0;
        flying = false;
        clearInline();
      }
    };
    // Pin the first frame immediately so the card never flashes in the centre.
    step(t0);
  }

  return { launch, cancel, get flying() { return flying; } };
}
