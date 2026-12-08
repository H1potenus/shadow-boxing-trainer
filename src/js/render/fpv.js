// First-person (FPV) view: the camera is at eye level, the arms come in from the bottom of the screen.
import { v3, sub, add, scale, rotX, rotY, rotZ, lerp, norm } from '../core/vec.js';
import { limb, shade, rgba, mix, GLOW_COLOR } from './draw.js';

const NEAR = 0.05;
const BAG = { x: 0.03, z: 0.88, r: 0.19, top: 1.92, bottom: 0.76, anchorY: 2.7 };

export function bagCenterline(bag, travel) {
  // the bag stays at the same distance from the athlete (backs off like an opponent); it swings around its anchor
  const anchor = v3(BAG.x, BAG.anchorY, BAG.z + travel);
  const swing = (p) => {
    let q = sub(p, anchor);
    q = rotX(q, -bag.az * 0.5);
    q = rotZ(q, -bag.ax * 0.5);
    return add(anchor, q);
  };
  return {
    anchor,
    top: swing(v3(BAG.x, BAG.top, BAG.z + travel)),
    bottom: swing(v3(BAG.x, BAG.bottom, BAG.z + travel)),
    r: BAG.r,
    swing,
  };
}

export function makeFpvCamera(sk, w, h) {
  const pos = add(sk.eye, v3(0, 0.03, -0.3)); // a bit back and up so the forearms and gloves are in frame
  const yaw = sk.cam.yaw;
  const roll = sk.cam.roll;
  const pitch = 0.07 + sk.cam.pitch; // looking slightly down
  const f = Math.min(h * 0.82, w * 0.9);
  const cx = w / 2, cy = h * 0.42;
  const toCam = (p) => {
    let q = sub(p, pos);
    q = rotY(q, -yaw);
    q = rotZ(q, -roll);
    q = rotX(q, -pitch);
    return q;
  };
  const proj = (q) => ({ x: cx + (q.x / q.z) * f, y: cy - (q.y / q.z) * f, s: f / q.z, z: q.z });
  return { pos, toCam, proj, f, cx, cy, yaw, roll, pitch };
}

function clipSeg(a, b) {
  if (a.z < NEAR && b.z < NEAR) return null;
  if (a.z < NEAR) a = lerp(a, b, (NEAR - a.z) / (b.z - a.z));
  if (b.z < NEAR) b = lerp(b, a, (NEAR - b.z) / (a.z - b.z));
  return [a, b];
}

/**
 * @param ctx
 * @param {number} w
 * @param {number} h
 * @param sk  output of computeSkeleton
 * @param scene {palette, active:{side,type}|null, hits, bag, travel, mirrored, label}
 */
export function drawFPV(ctx, w, h, sk, scene) {
  const P = scene.palette;
  ctx.save();
  if (scene.mirrored) { ctx.translate(w, 0); ctx.scale(-1, 1); }
  const cam = makeFpvCamera(sk, w, h);

  // --- background: wall + floor (the horizon tilts/shifts with the camera) ---
  ctx.fillStyle = P.wall;
  ctx.fillRect(-w, -h, w * 3, h * 3);
  // floor polygon: below the horizon
  const hzL = cam.proj(cam.toCam(v3(cam.pos.x - 200, 0, cam.pos.z + 120)));
  const hzR = cam.proj(cam.toCam(v3(cam.pos.x + 200, 0, cam.pos.z + 120)));
  ctx.save();
  ctx.beginPath();
  const ext = 4000;
  const ang = Math.atan2(hzR.y - hzL.y, hzR.x - hzL.x);
  const ox = Math.cos(ang) * ext, oy = Math.sin(ang) * ext;
  const nx = -Math.sin(ang) * ext, ny = Math.cos(ang) * ext;
  ctx.moveTo(hzL.x - ox, hzL.y - oy);
  ctx.lineTo(hzR.x + ox, hzR.y + oy);
  ctx.lineTo(hzR.x + ox + nx, hzR.y + oy + ny);
  ctx.lineTo(hzL.x - ox + nx, hzL.y - oy + ny);
  ctx.closePath();
  const fg = ctx.createLinearGradient(0, hzL.y, 0, h);
  fg.addColorStop(0, P.floorFar);
  fg.addColorStop(1, P.floorNear);
  ctx.fillStyle = fg;
  ctx.fill();
  ctx.restore();

  // floor grid (shifts when stepping)
  ctx.strokeStyle = P.grid;
  ctx.lineWidth = 1;
  const t0 = Math.floor((scene.travel - 1) / 0.5) * 0.5;
  for (let z = t0; z < scene.travel + 9; z += 0.5) {
    const a = cam.toCam(v3(-3, 0, z)), b = cam.toCam(v3(3, 0, z));
    const c = clipSeg(a, b);
    if (!c) continue;
    const p1 = cam.proj(c[0]), p2 = cam.proj(c[1]);
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
  }
  for (let x = -3; x <= 3; x += 0.6) {
    const c = clipSeg(cam.toCam(v3(x, 0, scene.travel - 1)), cam.toCam(v3(x, 0, scene.travel + 10)));
    if (!c) continue;
    const p1 = cam.proj(c[0]), p2 = cam.proj(c[1]);
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
  }
  // horizon line
  ctx.strokeStyle = P.horizon;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(hzL.x - ox, hzL.y - oy); ctx.lineTo(hzR.x + ox, hzR.y + oy); ctx.stroke();

  // --- heavy bag ---
  drawBag(ctx, cam, scene);

  // --- hit effects ---
  for (const hit of scene.hits) {
    const q = cam.toCam(hit.pos);
    if (q.z < NEAR) continue;
    const p = cam.proj(q);
    const k = hit.age / 0.45;
    const col = hit.hand === 'l' ? P.lead : P.rear;
    const r = (0.04 + 0.16 * k) * p.s;
    ctx.strokeStyle = rgba(col, 1 - k);
    ctx.lineWidth = Math.max(1, 0.025 * p.s * (1 - k));
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = rgba('#ffffff', 0.9 * (1 - k));
    ctx.lineWidth = Math.max(1, 0.01 * p.s);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      const r1 = r * 0.7, r2 = r * 1.15;
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1);
      ctx.lineTo(p.x + Math.cos(a) * r2, p.y + Math.sin(a) * r2);
      ctx.stroke();
    }
  }

  // --- arms: the arm whose glove is farther away is drawn first ---
  const arms = [
    { side: 'l', sh: sk.lSh, el: sk.lEl, ha: sk.lHand, color: P.lead, role: 'lead' },
    { side: 'r', sh: sk.rSh, el: sk.rEl, ha: sk.rHand, color: P.rear, role: 'rear' },
  ].map((a) => ({ ...a, depth: cam.toCam(a.ha).z }));
  arms.sort((a, b) => b.depth - a.depth);
  for (const arm of arms) drawArm(ctx, cam, arm, scene);

  // third-color edge highlight during defense/footwork
  if (scene.active && scene.active.side === 'def') {
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    g.addColorStop(0, rgba(P.def, 0));
    g.addColorStop(1, rgba(P.def, 0.35));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function drawBag(ctx, cam, scene) {
  const P = scene.palette;
  const bag = bagCenterline(scene.bag, scene.travel);
  const qa = cam.toCam(bag.anchor), qt = cam.toCam(bag.top), qb = cam.toCam(bag.bottom);
  if (qt.z < NEAR || qb.z < NEAR) return;
  const pa = cam.proj(qa.z > NEAR ? qa : qt), pt = cam.proj(qt), pb = cam.proj(qb);
  // chain
  ctx.strokeStyle = P.chain;
  ctx.lineWidth = Math.max(1, 0.012 * pt.s);
  ctx.beginPath(); ctx.moveTo(pa.x, pa.y - 400); ctx.lineTo(pt.x, pt.y); ctx.stroke();
  // shadow
  const fl = cam.toCam(v3(bag.bottom.x, 0.001, bag.bottom.z));
  if (fl.z > NEAR) {
    const pf = cam.proj(fl);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(pf.x, pf.y, bag.r * 1.3 * pf.s, bag.r * 0.35 * pf.s, 0, 0, Math.PI * 2); ctx.fill();
  }
  // body (cylinder silhouette)
  const rt = bag.r * pt.s, rb = bag.r * pb.s;
  const a = Math.atan2(pb.y - pt.y, pb.x - pt.x);
  const rx = Math.cos(a - Math.PI / 2), ry = Math.sin(a - Math.PI / 2); // perpendicular to the axis (right on screen)
  const g = ctx.createLinearGradient(pt.x - rt, pt.y, pt.x + rt, pt.y);
  g.addColorStop(0, shade(P.bag, 0.25));
  g.addColorStop(0.5, P.bag);
  g.addColorStop(1, shade(P.bag, -0.45));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(pt.x + rx * rt, pt.y + ry * rt);
  ctx.lineTo(pb.x + rx * rb, pb.y + ry * rb);
  ctx.ellipse(pb.x, pb.y, rb, rb * 0.28, a - Math.PI / 2, 0, Math.PI, false);
  ctx.lineTo(pt.x - rx * rt, pt.y - ry * rt);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = shade(P.bag, 0.15);
  ctx.beginPath(); ctx.ellipse(pt.x, pt.y, rt, rt * 0.28, a - Math.PI / 2, 0, Math.PI * 2); ctx.fill();
  // bands and target zones (head / body height)
  const along = (y) => {
    const u = (BAG.top - y) / (BAG.top - BAG.bottom);
    return { x: pt.x + (pb.x - pt.x) * u, y: pt.y + (pb.y - pt.y) * u, r: rt + (rb - rt) * u };
  };
  ctx.strokeStyle = shade(P.bag, -0.5);
  ctx.lineWidth = Math.max(1, 0.012 * pt.s);
  for (const y of [1.78, 0.9]) {
    const c = along(y);
    ctx.beginPath(); ctx.ellipse(c.x, c.y, c.r, c.r * 0.28, a - Math.PI / 2, 0, Math.PI, false); ctx.stroke();
  }
  ctx.strokeStyle = rgba('#ffffff', 0.22);
  ctx.lineWidth = Math.max(1, 0.008 * pt.s);
  for (const y of [1.6, 1.22]) {
    const c = along(y);
    ctx.beginPath(); ctx.arc(c.x, c.y, c.r * 0.33, 0, Math.PI * 2); ctx.stroke();
  }
}

function drawArm(ctx, cam, arm, scene) {
  const P = scene.palette;
  const isActive = scene.active && scene.active.side === arm.role;
  const s = cam.toCam(arm.sh), e = cam.toCam(arm.el), hnd = cam.toCam(arm.ha);
  const skin = scene.glow > 0 ? mix(P.skin, GLOW_COLOR, 0.1 * scene.glow) : P.skin;
  // upper arm
  const up = clipSeg(s, e);
  if (up) {
    const a = cam.proj(up[0]), b = cam.proj(up[1]);
    limb(ctx, a.x, a.y, Math.min(0.058 * a.s, 400), b.x, b.y, 0.047 * b.s, skin);
  }
  // forearm (up to the wrist band)
  const fdir = norm(sub(arm.ha, arm.el));
  const wrist = sub(arm.ha, scale(fdir, 0.07));
  const fw = clipSeg(e, cam.toCam(wrist));
  if (fw) {
    const a = cam.proj(fw[0]), b = cam.proj(fw[1]);
    limb(ctx, a.x, a.y, 0.046 * a.s, b.x, b.y, 0.036 * b.s, shade(skin, -0.05));
  }
  // elbow joint (if visible)
  if (e.z > NEAR) {
    const pe = cam.proj(e);
    ctx.fillStyle = shade(skin, -0.25);
    ctx.beginPath(); ctx.arc(pe.x, pe.y, 0.03 * pe.s, 0, Math.PI * 2); ctx.fill();
  }
  if (hnd.z < NEAR) return;
  // glove: ellipse stretched along the forearm + wrist band + thumb
  const ph = cam.proj(hnd);
  const pw = cam.proj(cam.toCam(wrist).z > NEAR ? cam.toCam(wrist) : hnd);
  const ang = Math.atan2(ph.y - pw.y, ph.x - pw.x);
  const screenLen = Math.hypot(ph.x - pw.x, ph.y - pw.y);
  const rAcross = 0.066 * ph.s;
  const rAlong = Math.max(rAcross * 0.92, Math.min(rAcross * 1.25, rAcross * 0.85 + screenLen * 0.25));
  const col = arm.color;
  if (isActive) {
    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 30;
  }
  const g = ctx.createRadialGradient(ph.x - rAcross * 0.35, ph.y - rAcross * 0.45, rAcross * 0.1, ph.x, ph.y, rAlong * 1.05);
  g.addColorStop(0, shade(col, 0.4));
  g.addColorStop(0.5, col);
  g.addColorStop(1, shade(col, -0.45));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(ph.x, ph.y, rAlong, rAcross, ang, 0, Math.PI * 2);
  ctx.fill();
  if (isActive) ctx.restore();
  // wrist band
  ctx.strokeStyle = P.cuff;
  ctx.lineWidth = Math.max(2, 0.03 * pw.s);
  ctx.beginPath();
  const cxw = ph.x - Math.cos(ang) * rAlong * 0.8, cyw = ph.y - Math.sin(ang) * rAlong * 0.8;
  ctx.moveTo(cxw - Math.sin(ang) * rAcross * 0.75, cyw + Math.cos(ang) * rAcross * 0.75);
  ctx.lineTo(cxw + Math.sin(ang) * rAcross * 0.75, cyw - Math.cos(ang) * rAcross * 0.75);
  ctx.stroke();
  // thumb (on the inside)
  const inward = arm.side === 'l' ? 1 : -1;
  ctx.fillStyle = shade(col, -0.15);
  ctx.beginPath();
  ctx.ellipse(
    ph.x + Math.cos(ang) * rAlong * 0.05 - Math.sin(ang) * rAcross * 0.7 * inward,
    ph.y + Math.sin(ang) * rAlong * 0.05 + Math.cos(ang) * rAcross * 0.7 * inward,
    rAlong * 0.42, rAcross * 0.3, ang, 0, Math.PI * 2,
  );
  ctx.fill();
  // shine
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.ellipse(ph.x - rAcross * 0.25, ph.y - rAcross * 0.35, rAcross * 0.35, rAcross * 0.18, ang - 0.5, 0, Math.PI * 2);
  ctx.fill();
}
