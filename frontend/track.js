// Live visual tracking overlay for the video survey (AR "lock-on" look).
// It really tracks what is in the camera frame: edge and motion energy are sampled from the live video, and a reticle
// follows the strongest region, with feature points and a motion trail. It is NOT object or damage detection, and says so.
(function () {
  const { createElement: h, useRef, useEffect } = React;

  // Where the shot should sit in the frame (fractions of the box): x, y, w, h.
  const ZONE = [   // the four video steps, in order
    { x: .2, y: .5, w: .6, h: .28, label: 'NUMBER PLATE' },
    { x: .18, y: .2, w: .64, h: .6, label: 'CHASSIS NUMBER' },
    { x: .2, y: .22, w: .6, h: .5, label: 'DAMAGE' },
    { x: .05, y: .18, w: .9, h: .6, label: 'WALK-AROUND' },
  ];
  const GW = 48, GH = 30;

  function Track({ video, shot, ok, width, height }) {
    const ref = useRef(null), live = useRef({ shot, ok });
    live.current = { shot, ok };
    useEffect(() => {
      const cv = ref.current, ctx = cv.getContext('2d'), dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = width * dpr; cv.height = height * dpr; ctx.scale(dpr, dpr);
      const sm = document.createElement('canvas'); sm.width = GW; sm.height = GH; const sx = sm.getContext('2d', { willReadFrequently: true });
      let raf, t = 0, last = 0, prev = null, still = 0, lockT = 0;
      let box = { x: .5, y: .5, w: .4, h: .3 }, tgt = { ...box }, pts = [], trail = [], hint = '';
      const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

      // Sample the live video, find edge+motion energy, and update the tracked region.
      const sample = () => {
        const v = video.current; if (!v || !v.videoWidth) return;
        // cover-fit the video into the box so the sample matches what the customer sees
        const vr = v.videoWidth / v.videoHeight, br = width / height; let sw = v.videoWidth, sh = v.videoHeight, ox = 0, oy = 0;
        if (vr > br) { sw = v.videoHeight * br; ox = (v.videoWidth - sw) / 2; } else { sh = v.videoWidth / br; oy = (v.videoHeight - sh) / 2; }
        sx.drawImage(v, ox, oy, sw, sh, 0, 0, GW, GH);
        const d = sx.getImageData(0, 0, GW, GH).data, g = new Float32Array(GW * GH);
        for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
        const wgt = new Float32Array(GW * GH); let tot = 0, mx = 0, my = 0, motion = 0;
        for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) {
          const i = y * GW + x, e = Math.abs(g[i + 1] - g[i - 1]) + Math.abs(g[i + GW] - g[i - GW]), m = prev ? Math.abs(g[i] - prev[i]) : 0;
          const cx = (x / GW - .5), cy = (y / GH - .5), centre = 1 - Math.min(.6, Math.hypot(cx, cy)); // mild centre bias
          const w = (e + m * 2) * centre; wgt[i] = w; tot += w; mx += w * x; my += w * y; motion += m;
        }
        prev = g;
        if (tot < 40) return;
        mx /= tot; my /= tot; let vx = 0, vy = 0;
        for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) { const w = wgt[y * GW + x]; vx += w * (x - mx) ** 2; vy += w * (y - my) ** 2; }
        const sdx = Math.sqrt(vx / tot) / GW, sdy = Math.sqrt(vy / tot) / GH;
        const nw = Math.min(.92, Math.max(.22, sdx * 3.4)), nh = Math.min(.8, Math.max(.16, sdy * 3.4));
        const moved = Math.hypot(mx / GW - tgt.x, my / GH - tgt.y);
        still = moved < .03 && motion / (GW * GH) < 6 ? still + 1 : 0;
        tgt = { x: mx / GW, y: my / GH, w: nw, h: nh };
        // feature points: strongest cells, spread apart
        const cells = []; for (let i = 0; i < wgt.length; i++) if (wgt[i] > tot / wgt.length * 2.4) cells.push([wgt[i], i]);
        cells.sort((a, b) => b[0] - a[0]); pts = [];
        for (const [, i] of cells) {
          const px = (i % GW) / GW, py = Math.floor(i / GW) / GH;
          if (pts.every(q => Math.hypot(q[0] - px, q[1] - py) > .07)) pts.push([px, py]);
          if (pts.length >= 14) break;
        }
      };

      const corner = (x, y, w, hh, len, col, lw) => {
        ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.beginPath();
        [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + hh, 1, -1], [x + w, y + hh, -1, -1]].forEach(([cx, cy, dx, dy]) => { ctx.moveTo(cx + dx * len, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + dy * len); });
        ctx.stroke();
      };

      const frame = (now) => {
        const { shot: sh, ok: good } = live.current, Z = ZONE[sh] || ZONE[0];
        t += reduce ? .004 : .02;
        if (now - last > 90) { last = now; try { sample(); } catch (e) {} }
        box.x += (tgt.x - box.x) * .16; box.y += (tgt.y - box.y) * .16; box.w += (tgt.w - box.w) * .12; box.h += (tgt.h - box.h) * .12;
        if (!trail.length || Math.hypot(trail[trail.length - 1][0] - box.x, trail[trail.length - 1][1] - box.y) > .006) trail.push([box.x, box.y]);
        if (trail.length > 22) trail.shift();
        const locked = still > 7; lockT += ((locked ? 1 : 0) - lockT) * .12;
        // compare tracked box to the wanted zone
        const zc = [Z.x + Z.w / 2, Z.y + Z.h / 2], off = Math.hypot(box.x - zc[0], box.y - zc[1]);
        const ratio = (box.w * box.h) / (Z.w * Z.h);
        hint = off > .2 ? 'Centre it in the frame' : ratio < .45 ? 'Move a little closer' : ratio > 2.2 ? 'Move back a little' : locked ? 'Locked, hold steady' : 'Tracking';
        const inFrame = off <= .2 && ratio >= .45 && ratio <= 2.2;
        const base = good ? [110, 255, 160] : inFrame && locked ? [120, 255, 170] : [120, 235, 255], rgb = base.join(',');

        ctx.clearRect(0, 0, width, height);
        // guide zone
        const gx = Z.x * width, gy = Z.y * height, gw = Z.w * width, gh = Z.h * height;
        ctx.setLineDash([5, 7]); ctx.lineDashOffset = -t * 40; ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 1.2; ctx.strokeRect(gx, gy, gw, gh); ctx.setLineDash([]);
        ctx.font = '600 10px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillText(Z.label, gx + 2, gy - 6);

        // motion trail
        if (trail.length > 2) { ctx.lineWidth = 2; for (let i = 1; i < trail.length; i++) { ctx.strokeStyle = `rgba(${rgb},${i / trail.length * .45})`; ctx.beginPath(); ctx.moveTo(trail[i - 1][0] * width, trail[i - 1][1] * height); ctx.lineTo(trail[i][0] * width, trail[i][1] * height); ctx.stroke(); } }
        // feature points with links to the centre
        const cx = box.x * width, cy = box.y * height;
        pts.forEach(([px, py], i) => {
          const X = px * width, Y = py * height, inside = Math.abs(px - box.x) < box.w / 2 + .05 && Math.abs(py - box.y) < box.h / 2 + .05;
          if (!inside) return;
          ctx.strokeStyle = `rgba(${rgb},.16)`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(X, Y); ctx.stroke();
          const r = 2.2 + Math.sin(t * 4 + i) * .8; ctx.fillStyle = `rgba(${rgb},.95)`; ctx.beginPath(); ctx.arc(X, Y, r, 0, 7); ctx.fill();
          ctx.strokeStyle = `rgba(${rgb},.5)`; ctx.beginPath(); ctx.arc(X, Y, r + 3.5, 0, 7); ctx.stroke();
        });
        // tracking reticle
        const bw = box.w * width, bh = box.h * height, bx = cx - bw / 2, by = cy - bh / 2, pulse = 1 + (reduce ? 0 : Math.sin(t * 6) * .012) + lockT * .0;
        ctx.save(); ctx.translate(cx, cy); ctx.scale(pulse * (1 + (1 - lockT) * .015), pulse * (1 + (1 - lockT) * .015)); ctx.translate(-cx, -cy);
        ctx.shadowColor = `rgba(${rgb},.9)`; ctx.shadowBlur = 10 + lockT * 8;
        corner(bx, by, bw, bh, Math.min(26, bw * .22), `rgb(${rgb})`, 2.4 + lockT * 1.2);
        ctx.shadowBlur = 0; ctx.strokeStyle = `rgba(${rgb},${.18 + lockT * .25})`; ctx.lineWidth = 1; ctx.strokeRect(bx, by, bw, bh);
        ctx.restore();
        // crosshair
        ctx.strokeStyle = `rgba(${rgb},.9)`; ctx.lineWidth = 1.4; ctx.beginPath();
        ctx.moveTo(cx - 9, cy); ctx.lineTo(cx - 3, cy); ctx.moveTo(cx + 3, cy); ctx.lineTo(cx + 9, cy); ctx.moveTo(cx, cy - 9); ctx.lineTo(cx, cy - 3); ctx.moveTo(cx, cy + 3); ctx.lineTo(cx, cy + 9); ctx.stroke();
        // lock-on ring
        if (lockT > .05) { ctx.strokeStyle = `rgba(${rgb},${lockT * .6})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, 16 + (1 - lockT) * 14 + (reduce ? 0 : Math.sin(t * 5) * 1.5), 0, 7); ctx.stroke(); }
        // label chip
        const txt = (good ? 'CAPTURED' : hint.toUpperCase()), tw = ctx.measureText(txt).width + 16, lx = Math.min(Math.max(6, bx), width - tw - 6), ly = Math.max(6, by - 24);
        ctx.fillStyle = 'rgba(0,0,0,.62)'; ctx.beginPath(); ctx.roundRect(lx, ly, tw, 20, 10); ctx.fill();
        ctx.fillStyle = `rgb(${rgb})`; ctx.font = '700 10px system-ui, sans-serif'; ctx.fillText(txt, lx + 8, ly + 14);
        // sweeping scan line across the tracked region
        const sy = by + ((t * .5) % 1) * bh; const g = ctx.createLinearGradient(0, sy - 12, 0, sy + 2);
        g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(1, `rgba(${rgb},.28)`); ctx.fillStyle = g; ctx.fillRect(bx, sy - 12, bw, 14);
        ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = '600 9px system-ui, sans-serif'; ctx.fillText('VISUAL TRACKING · FRAME GUIDE, NOT A DAMAGE CHECK', 10, height - 8);
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      return () => cancelAnimationFrame(raf);
    }, [width, height]);
    return h('canvas', { ref, style: { width, height, display: 'block' }, 'aria-hidden': true });
  }

  window.CIC_Track = Track;
})();
