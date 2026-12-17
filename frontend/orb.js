// Animated voice orb. Reacts to REAL audio levels (mic when the customer speaks, AI audio when the bot speaks).
// phase: 'connecting' | 'listening' | 'user' | 'thinking' | 'speaking'
(function () {
  const { createElement: h, useRef, useEffect } = React;

  const PALETTE = {
    connecting: [[120, 100, 255], [90, 160, 255], [180, 120, 255]],
    listening:  [[110, 90, 255], [70, 150, 255], [170, 110, 255]],
    user:       [[255, 110, 190], [255, 150, 90], [190, 90, 255]],
    thinking:   [[150, 130, 255], [120, 190, 255], [210, 160, 255]],
    speaking:   [[80, 220, 255], [140, 110, 255], [255, 130, 230]],
  };
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

  function Orb({ phase, getLevels, size, speed = 1 }) {
    const ref = useRef(null), live = useRef({ phase, getLevels });
    live.current = { phase, getLevels };

    useEffect(() => {
      const cv = ref.current, ctx = cv.getContext('2d');
      const dpr = Math.min(2, window.devicePixelRatio || 1), S = size;
      cv.width = S * dpr; cv.height = S * dpr; ctx.scale(dpr, dpr);
      let raf, t = 0, lvl = 0, spin = 0, ripples = [], lastRip = 0;
      let col = PALETTE.connecting.map(c => c.slice());
      const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

      const frame = (now) => {
        const { phase: ph, getLevels: gl } = live.current;
        const L = gl ? gl() : { mic: 0, ai: 0 };
        const target = ph === 'speaking' ? L.ai : ph === 'user' ? L.mic : ph === 'listening' ? L.mic * 0.5 : 0;
        lvl += (Math.min(1, target) * 0.8 - lvl) * (0.08 * Math.min(1, speed + 0.2));   // heavy smoothing: no twitching on noisy levels
        t += (reduce ? 0.004 : (ph === 'thinking' ? 0.035 : 0.018)) * speed;
        spin += (ph === 'thinking' ? 0.05 : 0.004) * speed;
        const pal = PALETTE[ph] || PALETTE.listening;
        col = col.map((c, i) => mix(c, pal[i], 0.06));

        const cx = S / 2, cy = S / 2;
        const breathe = 1 + Math.sin(t * 0.9) * 0.025;
        const R = S * 0.215 * breathe * (1 + lvl * 0.12);
        ctx.clearRect(0, 0, S, S);

        // soft glow
        const g = ctx.createRadialGradient(cx, cy, R * 0.4, cx, cy, S * 0.5);
        g.addColorStop(0, `rgba(${col[0].map(Math.round)},${0.38 + lvl * 0.3})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);

        // ripples on voice peaks
        if ((ph === 'speaking' || ph === 'user') && lvl > 0.22 && now - lastRip > 900 && !reduce) { ripples.push({ r: R, a: 0.5 }); lastRip = now; }
        ripples = ripples.filter(p => p.a > 0.02);
        ripples.forEach(p => {
          p.r += 1.6; p.a *= 0.965;
          ctx.beginPath(); ctx.arc(cx, cy, p.r, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${col[1].map(Math.round)},${p.a})`; ctx.lineWidth = 2; ctx.stroke();
        });

        // three morphing blobs, additive
        ctx.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 3; k++) {
          const c = col[k], N = 72, amp = 0.05 + lvl * 0.3 + (ph === 'thinking' ? 0.02 : 0);
          ctx.beginPath();
          for (let i = 0; i <= N; i++) {
            const th = (i / N) * Math.PI * 2;
            const r = R * (1 + amp * Math.sin(3 * th + t * (1.1 + k * 0.4) + k * 2)
              + amp * 0.7 * Math.sin(5 * th - t * (1.6 + k * 0.3) + k)
              + amp * 0.5 * Math.sin(2 * th + t * 2.4 + k * 4));
            const x = cx + Math.cos(th + spin * (k % 2 ? -1 : 1)) * r, y = cy + Math.sin(th + spin * (k % 2 ? -1 : 1)) * r;
            i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
          }
          ctx.closePath();
          const gr = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.1, cx, cy, R * 1.25);
          gr.addColorStop(0, `rgba(${c.map(Math.round)},0.36)`); gr.addColorStop(1, `rgba(${c.map(Math.round)},0.05)`);
          ctx.fillStyle = gr; ctx.fill();
        }

        // thinking: orbiting dots
        if (ph === 'thinking' || ph === 'connecting') {
          ctx.globalCompositeOperation = 'source-over';
          for (let i = 0; i < 3; i++) {
            const a = spin * 2 + i * 2.094, rr = R * 1.55;
            ctx.beginPath(); ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 4.5, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fill();
          }
        }
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      return () => cancelAnimationFrame(raf);
    }, [size]);

    return h('canvas', { ref, style: { width: size, height: size, display: 'block' }, 'aria-hidden': true });
  }

  // Calm, pure-CSS orb for every non-call screen: slow breathing core, soft expanding rings, gentle sheen. Opacity and scale only.
  function CssOrb({ size = 120 }) {
    return h('div', { className: 'corb', style: { '--s': size + 'px' }, 'aria-hidden': true },
      h('i', { className: 'corb-halo' }), h('i', { className: 'corb-ring' }), h('i', { className: 'corb-ring r2' }),
      h('i', { className: 'corb-core' }), h('i', { className: 'corb-sheen' }));
  }
  // Breathing orb for the tooltip and the Claims page: two soft circles, one slow breath (scale + opacity only).
  function BreathOrb({ size = 120 }) {
    return h('div', { className: 'bo', style: { '--s': size + 'px' }, 'aria-hidden': true }, h('i', { className: 'bo-a' }), h('i', { className: 'bo-b' }));
  }
  window.CIC_BreathOrb = BreathOrb;
  window.CIC_CssOrb = CssOrb;
  window.CIC_Orb = Orb;
})();
