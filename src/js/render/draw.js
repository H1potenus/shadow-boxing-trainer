// Shared Canvas drawing helpers.

export function hexToRgb(hex) {
  const m = /^rgba?\(([^)]+)\)/.exec(hex);
  if (m) return m[1].split(',').slice(0, 3).map((v) => Math.round(parseFloat(v)));
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** amount > 0 lightens, < 0 darkens (-1..1) */
export function shade(hex, amount) {
  const [r, g, b] = hexToRgb(hex);
  const f = (c) => Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

/** Mixes two colors (k=0 → a, k=1 → b) */
export function mix(a, b, k) {
  const A = hexToRgb(a), B = hexToRgb(b);
  const f = (i) => Math.round(A[i] + (B[i] - A[i]) * k);
  return `rgb(${f(0)},${f(1)},${f(2)})`;
}

/** Punch glow: the skeleton turns slightly yellow (glow 0..1). */
export const GLOW_COLOR = '#ffd84a';
export function glowPalette(P, glow, amount = 0.13) {
  if (!(glow > 0)) return P;
  const t = (c) => mix(c, GLOW_COLOR, amount * glow);
  return { ...P, body: t(P.body), skin: t(P.skin), skinSide: t(P.skinSide), torso: t(P.torso), shoe: t(P.shoe) };
}

export function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/**
 * Limb of varying thickness (capsule/trapezoid). Light comes from the top left.
 * @param {CanvasRenderingContext2D} ctx
 */
export function limb(ctx, x1, y1, r1, x2, y2, r2, color, opts = {}) {
  const dx = x2 - x1, dy = y2 - y1;
  const d = Math.hypot(dx, dy);
  let nx = 0, ny = -1;
  if (d > 1e-3) { nx = -dy / d; ny = dx / d; }
  // the normal should face the light (top left)
  if (nx + ny > 0) { nx = -nx; ny = -ny; }
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const rm = Math.max(r1, r2);
  const g = ctx.createLinearGradient(mx + nx * rm, my + ny * rm, mx - nx * rm, my - ny * rm);
  g.addColorStop(0, shade(color, 0.28));
  g.addColorStop(0.45, color);
  g.addColorStop(1, shade(color, -0.35));
  ctx.fillStyle = g;
  ctx.beginPath();
  if (d > 1e-3) {
    // outer tangents of the two circles ~ perpendicular offsets (good enough for small differences)
    const a = Math.atan2(dy, dx);
    ctx.arc(x1, y1, r1, a + Math.PI / 2, a - Math.PI / 2, false);
    ctx.arc(x2, y2, r2, a - Math.PI / 2, a + Math.PI / 2, false);
    ctx.closePath();
  } else {
    ctx.arc(x1, y1, Math.max(r1, r2), 0, Math.PI * 2);
  }
  ctx.fill();
  if (opts.outline) {
    ctx.lineWidth = opts.outlineWidth || 1.5;
    ctx.strokeStyle = opts.outline;
    ctx.stroke();
  }
}

export function ball(ctx, x, y, r, color, opts = {}) {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, shade(color, 0.35));
  g.addColorStop(0.55, color);
  g.addColorStop(1, shade(color, -0.4));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  if (opts.outline) {
    ctx.lineWidth = opts.outlineWidth || 1.5;
    ctx.strokeStyle = opts.outline;
    ctx.stroke();
  }
}

/** Fits the canvas to its CSS size and devicePixelRatio; drawing uses CSS pixels. */
export function fitCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(canvas.clientWidth));
  const h = Math.max(1, Math.round(canvas.clientHeight));
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

/** Colors by punch side. */
export function sideColors(palette) {
  return { lead: palette.lead, rear: palette.rear, def: palette.def };
}
