// Side view: an orthodox athlete in profile (left shoulder close to the camera, facing left).
// The camera looks slightly from the front (PHI) and above (ELEV) so hip/shoulder rotation is readable.
import { v3, add, sub, scale, rotX, rotY, rotZ, norm, DEG } from '../core/vec.js';
import { limb, ball, shade, rgba, glowPalette, GLOW_COLOR } from './draw.js';
import { bagCenterline } from './fpv.js';
import { RIG } from '../core/pose.js';

const PHI = 30 * DEG;
const ELEV = 24 * DEG;
const R_VEC = v3(-Math.sin(PHI), 0, -Math.cos(PHI)); // screen right
const F_VEC = v3(Math.cos(PHI), 0, -Math.sin(PHI)); // direction away from the camera

export function sideProject(p) {
  const sx = p.x * R_VEC.x + p.z * R_VEC.z;
  const depth = p.x * F_VEC.x + p.z * F_VEC.z;
  const up = p.y * Math.cos(ELEV) + depth * Math.sin(ELEV);
  return { sx, up, depth };
}

/**
 * @param scene {palette, active, hits, bag, travel, mirrored, pose}
 */
export function drawSide(ctx, w, h, sk, scene) {
  const glow = scene.glow || 0;
  const P = glowPalette(scene.palette, glow);
  ctx.save();
  if (scene.mirrored) { ctx.translate(w, 0); ctx.scale(-1, 1); }

  const S = Math.min(w / 1.75, h / 1.95); // close-up: the athlete fills most of the frame
  // center of the scene: between athlete and bag
  const c = sideProject(v3(0.05, 0, 0.12));
  const ox = w / 2 - c.sx * S;
  const oy = h * 0.95;
  const pr = (p) => {
    const q = sideProject(p);
    return { x: ox + q.sx * S, y: oy - q.up * S, d: q.depth };
  };

  // background
  ctx.fillStyle = P.wall;
  ctx.fillRect(0, 0, w, h);
  // floor
  const g0 = pr(v3(-3, 0, -3)), g1 = pr(v3(-3, 0, 4)), g2 = pr(v3(3, 0, 4)), g3 = pr(v3(3, 0, -3));
  ctx.fillStyle = P.floorNear;
  ctx.beginPath(); ctx.moveTo(g0.x, g0.y); ctx.lineTo(g1.x, g1.y); ctx.lineTo(g2.x, g2.y); ctx.lineTo(g3.x, g3.y); ctx.closePath(); ctx.fill();
  // floor lines (every 25 cm) — steps are read against these
  ctx.lineWidth = 1;
  for (let z = -2; z <= 3.01; z += 0.25) {
    const a = pr(v3(-0.6, 0, z)), b = pr(v3(0.6, 0, z));
    ctx.strokeStyle = Math.abs(z - Math.round(z)) < 0.01 ? P.horizon : P.grid;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }

  // bag
  drawSideBag(ctx, pr, S, scene);

  // shadow
  const sh = pr(v3(sk.root.x, 0, (sk.lToe.z + sk.rHeel.z) / 2));
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(sh.x, sh.y, 0.42 * S, 0.07 * S, 0, 0, Math.PI * 2); ctx.fill();

  // --- body parts: sort by depth (far first) ---
  const prims = [];
  const active = scene.active;
  const isArmActive = (role) => active && active.side === role;
  const defActive = active && active.side === 'def';
  const footActive = defActive && active.type === 'footwork';
  const bodyActive = defActive && active.type !== 'footwork';

  const leg = (hip, knee, ankle, heel, toe, far) => {
    const base = far ? shade(P.body, -0.32) : P.body;
    const shoe = far ? shade(P.shoe, -0.3) : P.shoe;
    prims.push({ d: depthOf([hip, knee]), draw: () => seg(hip, knee, 0.088, 0.066, base) });
    prims.push({ d: depthOf([knee, ankle]), draw: () => seg(knee, ankle, 0.064, 0.044, base) });
    prims.push({ d: depthOf([knee]) - 0.001, draw: () => joint(knee, 0.058, shade(base, -0.2)) });
    prims.push({
      d: depthOf([heel, toe]) - 0.002,
      draw: () => {
        const outline = footActive ? P.def : null;
        seg(heel, toe, 0.042, 0.034, shoe, outline);
        seg(ankle, add(heel, scale(sub(toe, heel), 0.3)), 0.04, 0.042, shoe, outline);
      },
    });
  };
  const arm = (sh, el, ha, far, role) => {
    const base = far ? shade(P.skinSide, -0.3) : P.skinSide;
    const glove = role === 'lead' ? P.lead : P.rear;
    const gcol = far ? shade(glove, -0.3) : glove;
    const act = isArmActive(role);
    prims.push({ d: depthOf([sh, el]), draw: () => seg(sh, el, 0.062, 0.05, base) });
    prims.push({ d: depthOf([el, ha]) - 0.0005, draw: () => seg(el, ha, 0.048, 0.04, base) });
    prims.push({
      d: depthOf([el]) - 0.001,
      draw: () => {
        joint(el, 0.04, shade(base, -0.25));
        if (act) ring(el, 0.05, P.highlight);
      },
    });
    prims.push({
      d: depthOf([ha]) - 0.002,
      draw: () => {
        const p = pr(ha);
        if (act) { ctx.save(); ctx.shadowColor = glove; ctx.shadowBlur = 22; }
        ball(ctx, p.x, p.y, 0.078 * S, gcol);
        if (act) ctx.restore();
        // wrist band
        const dir = norm(sub(ha, el));
        const wpt = pr(sub(ha, scale(dir, 0.06)));
        ctx.strokeStyle = P.cuff;
        ctx.lineWidth = Math.max(2, 0.03 * S);
        ctx.beginPath(); ctx.moveTo(wpt.x, wpt.y); ctx.lineTo(wpt.x + (p.x - wpt.x) * 0.2, wpt.y + (p.y - wpt.y) * 0.2); ctx.stroke();
      },
    });
  };
  const depthOf = (pts) => pts.reduce((s, p) => s + sideProject(p).depth, 0) / pts.length;
  const seg = (a, b, ra, rb, col, outline) => {
    const pa = pr(a), pb = pr(b);
    limb(ctx, pa.x, pa.y, ra * S, pb.x, pb.y, rb * S, col, outline ? { outline, outlineWidth: 2.5 } : {});
  };
  const joint = (p, r, col) => {
    const q = pr(p);
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(q.x, q.y, r * S, 0, Math.PI * 2); ctx.fill();
  };
  const ring = (p, r, col) => {
    const q = pr(p);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(q.x, q.y, r * S, 0, Math.PI * 2); ctx.stroke();
  };

  // legs: the left (front) leg is close to the camera; the right leg is far
  leg(sk.lHip, sk.lKnee, sk.lAnkle, sk.lHeel, sk.lToe, false);
  leg(sk.rHip, sk.rKnee, sk.rAnkle, sk.rHeel, sk.rToe, true);
  arm(sk.lSh, sk.lEl, sk.lHand, false, 'lead');
  arm(sk.rSh, sk.rEl, sk.rHand, true, 'rear');

  // torso: shoulders + hip quad; the chest front line shows rotation
  const torsoDepth = depthOf([sk.lSh, sk.rSh, sk.lHip, sk.rHip]);
  prims.push({
    d: torsoDepth,
    draw: () => {
      const hipW = (a, b, k) => add(a, scale(sub(a, b), k));
      const lH = hipW(sk.lHip, sk.rHip, 0.35), rH = hipW(sk.rHip, sk.lHip, 0.35);
      const pts = [sk.lSh, sk.rSh, rH, lH].map(pr);
      const g = ctx.createLinearGradient(pts[0].x, pts[0].y, pts[1].x, pts[1].y);
      g.addColorStop(0, shade(P.torso, 0.15));
      g.addColorStop(1, shade(P.torso, -0.35));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.lineWidth = 0.09 * S;
      ctx.strokeStyle = g;
      ctx.stroke();
      ctx.fill();
      if (bodyActive) {
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = P.def;
        ctx.stroke();
      }
      // shorts / belt: hip line (hip rotation)
      const pl = pr(lH), prr = pr(rH);
      const sl = pr(add(lH, v3(0, -0.2, 0))), sr = pr(add(rH, v3(0, -0.2, 0)));
      ctx.fillStyle = P.shorts;
      ctx.beginPath(); ctx.moveTo(pl.x, pl.y); ctx.lineTo(prr.x, prr.y); ctx.lineTo(sr.x, sr.y); ctx.lineTo(sl.x, sl.y); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = P.belt;
      ctx.lineWidth = Math.max(2, 0.03 * S);
      ctx.beginPath(); ctx.moveTo(pl.x, pl.y); ctx.lineTo(prr.x, prr.y); ctx.stroke();
      // shoulder line
      ctx.strokeStyle = shade(P.torso, 0.35);
      ctx.lineWidth = Math.max(1.5, 0.018 * S);
      const a = pr(sk.lSh), b = pr(sk.rSh);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      // chest front line (sternum): shifts against the silhouette when the torso turns
      const chestYaw = scene.pose ? (scene.pose.hipYaw + scene.pose.twist) * DEG : 0;
      const fwd = rotY(v3(0, 0, 0.11), chestYaw);
      const top = add(sk.chest, add(fwd, v3(0, -0.04, 0)));
      const bot = add(sk.root, add(scale(fwd, 0.9), v3(0, 0.12, 0)));
      const t1 = pr(top), t2 = pr(bot);
      ctx.strokeStyle = rgba('#ffffff', 0.25);
      ctx.lineWidth = Math.max(1, 0.012 * S);
      ctx.beginPath(); ctx.moveTo(t1.x, t1.y); ctx.lineTo(t2.x, t2.y); ctx.stroke();
    },
  });
  // neck + head
  prims.push({
    d: depthOf([sk.head]) - 0.05,
    draw: () => {
      const neckBase = add(sk.chest, v3(0, 0.02, 0));
      seg(neckBase, sk.head, 0.05, 0.045, P.skinSide);
      const hp = pr(sk.head);
      ball(ctx, hp.x, hp.y, RIG.headR * S, P.skinSide, bodyActive ? { outline: P.def, outlineWidth: 2.5 } : {});
      // face direction: chin/nose mark (faces the opponent)
      const face = pr(add(sk.head, v3(0, -0.01, RIG.headR * 0.95)));
      const eye = pr(add(sk.head, v3(-0.045, 0.02, 0.08)));
      ctx.fillStyle = shade(P.skinSide, -0.35);
      ctx.beginPath(); ctx.arc(face.x, face.y, 0.022 * S, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1b1f27';
      ctx.beginPath(); ctx.arc(eye.x, eye.y, 0.013 * S, 0, Math.PI * 2); ctx.fill();
      // hair/bandana
      ctx.fillStyle = P.hair;
      ctx.beginPath(); ctx.arc(hp.x, hp.y, RIG.headR * S, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
    },
  });

  prims.sort((a, b) => b.d - a.d);
  ctx.save();
  if (glow > 0) {
    // very faint yellow halo at the moment of a punch
    ctx.shadowColor = rgba(GLOW_COLOR, 0.32 * glow);
    ctx.shadowBlur = 10 * glow;
  }
  for (const p of prims) p.draw();
  ctx.restore();

  // during an active punch: shoulder-height guide + elbow angle (real 3D angle)
  let elbowLabel = null;
  if (active && (active.side === 'lead' || active.side === 'rear') && active.type === 'punch') {
    const left = active.hand === 'l';
    const shP = pr(left ? sk.lSh : sk.rSh), elP = pr(left ? sk.lEl : sk.rEl);
    const col = active.side === 'lead' ? P.lead : P.rear;
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = rgba(col, 0.7);
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(shP.x + 0.12 * S, shP.y); ctx.lineTo(shP.x - 0.75 * S, shP.y); ctx.stroke();
    ctx.restore();
    const ang = left ? sk.angles.lElbow : sk.angles.rElbow;
    elbowLabel = { x: elP.x, y: elP.y - 0.1 * S, text: `${Math.round(ang)}°`, col };
  }

  // isabet efektleri
  for (const hit of scene.hits) {
    const p = pr(hit.pos);
    const k = hit.age / 0.45;
    const col = hit.hand === 'l' ? P.lead : P.rear;
    ctx.strokeStyle = rgba(col, 1 - k);
    ctx.lineWidth = Math.max(1, 4 * (1 - k));
    ctx.beginPath(); ctx.arc(p.x, p.y, (0.04 + 0.14 * k) * S, 0, Math.PI * 2); ctx.stroke();
  }

  ctx.restore();

  if (elbowLabel) {
    const x = scene.mirrored ? w - elbowLabel.x : elbowLabel.x;
    ctx.save();
    ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    const tw = ctx.measureText(elbowLabel.text).width + 10;
    ctx.fillStyle = rgba('#000000', 0.55);
    ctx.beginPath(); ctx.roundRect(x - tw / 2, elbowLabel.y - 13, tw, 19, 6); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(elbowLabel.text, x, elbowLabel.y + 1);
    ctx.restore();
  }

  // top-down indicator (corner independent of mirroring, mirrored internally)
  drawTopInset(ctx, w, h, scene, sk);
}

function drawSideBag(ctx, pr, S, scene) {
  const P = scene.palette;
  const bag = bagCenterline(scene.bag, scene.travel);
  const a = pr(bag.anchor), t = pr(bag.top), b = pr(bag.bottom);
  ctx.strokeStyle = P.chain;
  ctx.lineWidth = Math.max(1, 0.012 * S);
  ctx.beginPath(); ctx.moveTo(a.x, a.y - 2000); ctx.lineTo(t.x, t.y); ctx.stroke();
  const r = bag.r * S;
  const ang = Math.atan2(b.y - t.y, b.x - t.x);
  const nx = -Math.sin(ang), ny = Math.cos(ang);
  const g = ctx.createLinearGradient(t.x + nx * r, t.y + ny * r, t.x - nx * r, t.y - ny * r);
  g.addColorStop(0, shade(P.bag, 0.2));
  g.addColorStop(0.55, P.bag);
  g.addColorStop(1, shade(P.bag, -0.45));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(t.x + nx * r, t.y + ny * r);
  ctx.lineTo(b.x + nx * r, b.y + ny * r);
  ctx.arc(b.x, b.y, r, ang + Math.PI / 2, ang - Math.PI / 2, true);
  ctx.lineTo(t.x - nx * r, t.y - ny * r);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  const f = pr(v3(bag.bottom.x, 0, bag.bottom.z));
  ctx.beginPath(); ctx.ellipse(f.x, f.y, r * 1.2, r * 0.25, 0, 0, Math.PI * 2); ctx.fill();
}

function drawTopInset(ctx, w, h, scene, sk) {
  const P = scene.palette;
  const pose = scene.pose;
  if (!pose) return;
  const R = Math.max(22, Math.min(46, Math.min(w, h) * 0.075));
  const cx = w - R - 12, cy = R + 12;
  ctx.save();
  ctx.fillStyle = rgba(P.panelInk, 0.06);
  ctx.strokeStyle = rgba(P.panelInk, 0.25);
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // top-down: up = forward (opponent). Mirrored for southpaw.
  const m = scene.mirrored ? -1 : 1;
  const line = (yawDeg, len, col, width) => {
    const a = yawDeg * DEG;
    const dx = Math.cos(a) * len * m, dy = Math.sin(a) * len; // x-axis line: (cos, -sin) => screen y is down +
    ctx.strokeStyle = col;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx - dx, cy - dy); ctx.lineTo(cx + dx, cy + dy); ctx.stroke();
  };
  const piv = pose.pivot;
  line(pose.hipYaw + piv, R * 0.62, P.belt, 5);
  line(pose.hipYaw + pose.twist + piv, R * 0.85, shade(P.torso, 0.45), 3);
  // forward arrow
  ctx.fillStyle = rgba(P.panelInk, 0.5);
  ctx.beginPath(); ctx.moveTo(cx, cy - R + 3); ctx.lineTo(cx - 5, cy - R + 11); ctx.lineTo(cx + 5, cy - R + 11); ctx.closePath(); ctx.fill();
  ctx.font = '10px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = rgba(P.panelInk, 0.6);
  ctx.fillText('top view', cx, cy + R + 12);
  ctx.restore();
  void sk; void rotX; void rotZ;
}
