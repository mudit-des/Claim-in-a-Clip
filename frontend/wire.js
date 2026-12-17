// VFX / Blender-style wireframe car overlay for the video survey.
// This is a visual FRAME GUIDE (a generic hatchback mesh that rotates to the shot being asked for).
// It does NOT detect the customer's car: the label says so.
(function () {
  const { createElement: h, useRef, useEffect } = React;

  // Side profile (x forward, y up) and half-width at each profile vertex (z).
  const PROF = [[-2.1, .30], [-2.1, .85], [-1.75, .95], [-1.0, 1.42], [.55, 1.45], [1.25, .98], [2.1, .85], [2.1, .30]];
  const HW = [.85, .9, .9, .7, .7, .88, .9, .85];
  const V = [], E = [], G = {}; // vertices, edges, named groups of vertex indices
  PROF.forEach(([x, y], i) => { V.push([x, y, HW[i]]); });          // left side: 0..7
  PROF.forEach(([x, y], i) => { V.push([x, y, -HW[i]]); });         // right side: 8..15
  for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; E.push([i, j], [8 + i, 8 + j], [i, 8 + i]); }
  // mid cross-lines for mesh feel
  const mid = (a, b) => { V.push([(V[a][0] + V[b][0]) / 2, (V[a][1] + V[b][1]) / 2, (V[a][2] + V[b][2]) / 2]); return V.length - 1; };
  [[3, 4], [4, 5], [5, 6], [2, 3], [1, 2]].forEach(([a, b]) => { const l = mid(a, b), r = mid(8 + a, 8 + b); E.push([l, r]); });
  // wheels: rings on both sides
  [[1.35, .36], [-1.35, .36]].forEach(([cx, cy], wi) => [1, -1].forEach(side => {
    const base = V.length, n = 14;
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; V.push([cx + Math.cos(a) * .36, cy + Math.sin(a) * .36, side * .92]); }
    for (let k = 0; k < n; k++) E.push([base + k, base + ((k + 1) % n)]);
  }));
  G.front = [6, 7, 14, 15]; G.rear = [0, 1, 8, 9]; G.windshield = [4, 5, 12, 13]; G.rearLeft = [0, 1, 2, 8, 9];
  const SHOT = [
    { yaw: 62, hi: G.front, label: 'NUMBER PLATE ZONE' },
    { yaw: 28, hi: G.windshield, label: 'FRONT OF THE CAR' },
    { yaw: -128, hi: G.rearLeft, label: 'DAMAGE ZONE' },
    { yaw: null, hi: [], label: 'FULL VEHICLE' },
  ];

  function Wire({ shot, ok, width, height }) {
    const ref = useRef(null), live = useRef({ shot, ok });
    live.current = { shot, ok };
    useEffect(() => {
      const cv = ref.current, ctx = cv.getContext('2d'), dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = width * dpr; cv.height = height * dpr; ctx.scale(dpr, dpr);
      let raf, t = 0, yaw = 62, pitch = .38;
      const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      const proj = (p, yawR) => {
        const cy = Math.cos(yawR), sy = Math.sin(yawR);
        let x = p[0] * cy - p[2] * sy, z = p[0] * sy + p[2] * cy, y = p[1] - .75;
        const cp = Math.cos(pitch), sp = Math.sin(pitch);
        const y2 = y * cp - z * sp, z2 = y * sp + z * cp;
        const d = 8.5, base = Math.min(width * .19, height * .34), k = base * (d / (d + z2 * .55));
        return [width / 2 + x * k, height * .52 - y2 * k, z2];
      };
      const frame = () => {
        const { shot: sh, ok: good } = live.current, S = SHOT[sh] || SHOT[0];
        t += reduce ? .004 : .02;
        if (S.yaw === null) yaw += reduce ? .05 : .55; else { let d = S.yaw - (yaw % 360); d = ((d + 540) % 360) - 180; yaw += d * .06; }
        const yawR = yaw * Math.PI / 180;
        const main = good ? [120, 255, 160] : [110, 245, 255], hi = good ? [150, 255, 170] : [255, 205, 90];
        ctx.clearRect(0, 0, width, height);

        // ground grid
        ctx.lineWidth = 1;
        for (let g = -3; g <= 3; g += .5) {
          [[[g, 0, -2.4], [g, 0, 2.4]], [[-3, 0, g * .8], [3, 0, g * .8]]].forEach(([a, b]) => {
            const A = proj(a, yawR), B = proj(b, yawR);
            ctx.strokeStyle = `rgba(${main},${.10})`; ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
          });
        }
        // coverage ring (full-vehicle shot)
        if (sh === 3) {
          ctx.strokeStyle = `rgba(${main},.55)`; ctx.setLineDash([6, 8]); ctx.beginPath();
          for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2, P = proj([Math.cos(a) * 3.1, 0, Math.sin(a) * 2.2], yawR); i ? ctx.lineTo(P[0], P[1]) : ctx.moveTo(P[0], P[1]); }
          ctx.stroke(); ctx.setLineDash([]);
        }
        // bounding box
        const bb = [[-2.2, 0, -1], [2.2, 0, -1], [2.2, 0, 1], [-2.2, 0, 1], [-2.2, 1.55, -1], [2.2, 1.55, -1], [2.2, 1.55, 1], [-2.2, 1.55, 1]].map(p => proj(p, yawR));
        ctx.strokeStyle = `rgba(255,255,255,.28)`; ctx.setLineDash([3, 5]);
        [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(([a, b]) => { ctx.beginPath(); ctx.moveTo(bb[a][0], bb[a][1]); ctx.lineTo(bb[b][0], bb[b][1]); ctx.stroke(); });
        ctx.setLineDash([]);
        bb.forEach(p => { ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillRect(p[0] - 2, p[1] - 2, 4, 4); });

        // mesh edges with a sweeping scan plane
        const P = V.map(v => proj(v, yawR)), scanX = Math.sin(t * 1.4) * 2.2;
        ctx.shadowColor = `rgba(${main},.9)`; ctx.shadowBlur = 7;
        E.forEach(([a, b]) => {
          const near = Math.max(0, 1 - Math.abs((V[a][0] + V[b][0]) / 2 - scanX) / .5), isHi = S.hi.includes(a) && S.hi.includes(b);
          const col = isHi ? hi : main, depth = (P[a][2] + P[b][2]) / 2;
          ctx.strokeStyle = `rgba(${col},${Math.min(1, .38 + near * .6 + (isHi ? .35 : 0) + depth * .04)})`;
          ctx.lineWidth = isHi ? 2.4 : 1.2 + near * 1.2;
          ctx.beginPath(); ctx.moveTo(P[a][0], P[a][1]); ctx.lineTo(P[b][0], P[b][1]); ctx.stroke();
        });
        ctx.shadowBlur = 0;
        // vertex nodes
        P.forEach((p, i) => {
          const isHi = S.hi.includes(i), pulse = isHi ? 3 + Math.sin(t * 5) * 1.5 : 1.8;
          ctx.fillStyle = `rgba(${isHi ? hi : main},${isHi ? .95 : .8})`; ctx.beginPath(); ctx.arc(p[0], p[1], pulse, 0, 7); ctx.fill();
        });
        // zone label anchored to the first highlighted vertex
        if (S.hi.length) {
          const a = P[S.hi[0]]; ctx.font = '600 11px system-ui, sans-serif'; const w = ctx.measureText(S.label).width + 14;
          ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.beginPath(); ctx.roundRect(Math.min(Math.max(8, a[0] + 14), width - w - 8), Math.max(8, a[1] - 30), w, 20, 10); ctx.fill();
          ctx.fillStyle = `rgb(${hi})`; ctx.fillText(S.label, Math.min(Math.max(8, a[0] + 14), width - w - 8) + 7, Math.max(8, a[1] - 30) + 14);
        }
        ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.font = '600 10px system-ui, sans-serif'; ctx.fillText('FRAME GUIDE · NOT A DETECTION', 12, height - 10);
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      return () => cancelAnimationFrame(raf);
    }, [width, height]);
    return h('canvas', { ref, style: { width, height, display: 'block' }, 'aria-hidden': true });
  }

  window.CIC_Wire = Wire;
})();
