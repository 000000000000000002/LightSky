/* 光遇 · 我们的照片 —— 星海 / 3D 画廊 / 极光 / 小猫（纯静态，无依赖） */
(function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const params = new URLSearchParams(location.search);
  const perf = params.get('perf');            /* 3d | 2d | off */

  const isTouch = window.matchMedia('(pointer: coarse)').matches ||
                  (('ontouchstart' in window) && Math.min(window.innerWidth, window.innerHeight) < 900);
  const weak = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
               (navigator.deviceMemory && navigator.deviceMemory <= 4);
  const root = document.documentElement;
  if (weak) root.classList.add('is-lite');
  if (isTouch) root.classList.add('is-touch');

  /* ---------------- 数据 ---------------- */
  const PHOTOS = [
    { base: 'p1', t: '云野的星台', d: '并肩站着，谁也没说话。' },
    { base: 'p2', t: '风起的时候', d: '围巾被吹向同一个方向。' },
    { base: 'p3', t: '转过身就看见你', d: '一转身，正好对上视线。' },
    { base: 'p4', t: '一起等天色变暗', d: '蓝得很慢，我们也不急。' },
    { base: 'p5', t: '黑衣旅人', d: '那天他难得正经站好。' },
    { base: 'p6', t: '展开翅膀的那一秒', d: '蓝色翅膀刚好接住剩下的光。' },
    { base: 'p7', t: '光落成一条河', d: '夜里的光点，一路铺到山脚。' },
    { base: 'p8', t: '山巅的星环', d: '抬头的时候，星正好排成一圈。' }
  ];

  const CHAPTERS = [
    { no: '01', t: '起风的地方', s: '云野的星台还亮着，我们并肩站了一会儿，谁也没先开口。', items: [0, 1, 2] },
    { no: '02', t: '天色变暗之前', s: '蓝得很慢，围巾被吹向同一个方向，我们也不急着走。', items: [3, 4] },
    { no: '03', t: '光落成一条河', s: '夜里的光点一路铺到山脚，抬头时星正好排成一圈。', items: [5, 6, 7] }
  ];

  const DEPTHS = [1.0, 0.78, 1.26, 0.88, 1.14, 0.82, 1.3, 0.94];

  const img = (base, size, ext) => 'assets/img/' + base + '-' + size + '.' + ext;

  /* ---------------- 渲染 ---------------- */
  function render() {
    const stage = $('#scene');
    let html = '';
    let k = 0;
    CHAPTERS.forEach(function (ch, ci) {
      html += '<section class="chapter" id="ch' + (ci + 1) + '" data-ch="' + ci + '">' +
        '<header class="chapter__hd">' +
          '<span class="chapter__no">' + ch.no + ' / 03</span>' +
          '<h2 class="chapter__t">' + ch.t + '</h2>' +
          '<p class="chapter__s">' + ch.s + '</p>' +
        '</header>' +
        '<div class="wall">';
      ch.items.forEach(function (i) {
        const p = PHOTOS[i];
        html += '<button class="card" type="button" data-index="' + i + '" data-depth="' + DEPTHS[k % DEPTHS.length] + '" ' +
            'aria-label="查看第 ' + (i + 1) + ' 张：' + p.t + '">' +
          '<span class="card__3d">' +
            '<picture>' +
              '<source srcset="' + img(p.base, 960, 'webp') + '" type="image/webp">' +
              '<img src="' + img(p.base, 960, 'jpg') + '" alt="光遇截图：' + p.t + '" width="960" height="600" ' +
                   'loading="eager" decoding="async">' +
            '</picture>' +
            '<span class="card__cap">' +
              '<span class="card__idx">' + String(i + 1).padStart(2, '0') + '</span>' +
              '<span class="card__t">' + p.t + '</span>' +
            '</span>' +
          '</span>' +
        '</button>';
        k++;
      });
      html += '</div></section>';
    });
    stage.innerHTML = html;
  }

  /* 首屏标题逐字浮现 */
  function buildTitle() {
    const h = $('#heroTitle');
    if (!h || reduce) return;
    const text = h.textContent.trim();
    h.setAttribute('aria-label', text);
    h.textContent = '';
    const frag = document.createDocumentFragment();
    Array.prototype.forEach.call(text, function (ch, i) {
      const s = document.createElement('span');
      s.className = 'ch' + (ch === '·' ? ' ch--dot' : '');
      s.textContent = ch;
      s.style.setProperty('--i', String(i));
      s.setAttribute('aria-hidden', 'true');
      frag.appendChild(s);
    });
    h.appendChild(frag);
  }

  /* ---------------- 星海 ---------------- */
  function createSky() {
    const cv = $('#sky');
    if (!cv) return { step() {}, degrade() {}, count() { return 0; }, fresh() {} };
    const ctx = cv.getContext('2d', { alpha: true });

    let W = 0, H = 0, DPR = 1;
    let stars = [], meteors = [], sprites = [], far = null, near = null;
    let mx = 0, my = 0, tmx = 0, tmy = 0;
    let scrollSmooth = 0;
    let level = 0;
    let nextMeteor = 2200;

    function makeSprite(rgb) {
      const s = 48;
      const c = document.createElement('canvas');
      c.width = c.height = s;
      const g = c.getContext('2d');
      const rg = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      rg.addColorStop(0, 'rgba(' + rgb + ',1)');
      rg.addColorStop(0.16, 'rgba(' + rgb + ',.88)');
      rg.addColorStop(0.42, 'rgba(' + rgb + ',.24)');
      rg.addColorStop(1, 'rgba(' + rgb + ',0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, s, s);
      return c;
    }

    function nebula(blobs) {
      const n = 560;
      const c = document.createElement('canvas');
      c.width = c.height = n;
      const g = c.getContext('2d');
      blobs.forEach(function (b) {
        const rg = g.createRadialGradient(b.x * n, b.y * n, 0, b.x * n, b.y * n, b.r * n);
        rg.addColorStop(0, 'rgba(' + b.c + ',' + b.a + ')');
        rg.addColorStop(0.36, 'rgba(' + b.c + ',' + (b.a * 0.54) + ')');
        rg.addColorStop(0.7, 'rgba(' + b.c + ',' + (b.a * 0.18) + ')');
        rg.addColorStop(1, 'rgba(' + b.c + ',0)');
        g.fillStyle = rg;
        g.fillRect(0, 0, n, n);
      });
      return c;
    }

    function build() {
      sprites = [
        makeSprite('255,246,232'),
        makeSprite('255,206,150'),
        makeSprite('255,178,206'),
        makeSprite('206,186,255')
      ];
      far = nebula([
        { x: 0.34, y: 0.22, r: 0.36, c: '255,176,110', a: 0.52 },
        { x: 0.74, y: 0.16, r: 0.30, c: '255,138,176', a: 0.44 },
        { x: 0.54, y: 0.56, r: 0.42, c: '160,130,255', a: 0.30 },
        { x: 0.88, y: 0.48, r: 0.26, c: '255,190,120', a: 0.30 }
      ]);
      near = nebula([
        { x: 0.18, y: 0.70, r: 0.26, c: '196,140,255', a: 0.20 },
        { x: 0.66, y: 0.42, r: 0.22, c: '255,152,180', a: 0.18 },
        { x: 0.44, y: 0.10, r: 0.20, c: '255,190,130', a: 0.16 }
      ]);
    }

    function buildStars() {
      const area = W * H;
      const base = clamp(Math.round(area / 2400), 220, 480);
      const n = Math.round(base * ((isTouch || weak) ? 0.5 : 1) * (level ? 0.5 : 1));
      stars = [];
      for (let i = 0; i < n; i++) {
        const roll = Math.random();
        const inBand = i < n * 0.34;
        const t = Math.random();
        stars.push({
          x: inBand ? t : Math.random(),
          y: inBand ? (0.1 + t * 0.52 + (Math.random() - 0.5) * 0.17) : Math.random(),
          z: 0.3 + Math.random() * 0.7,
          r: 0.55 + Math.random() * 1.75,
          a: 0.32 + Math.random() * 0.6,
          p: Math.random() * Math.PI * 2,
          s: 0.3 + Math.random() * 0.95,
          k: roll < 0.62 ? 0 : (roll < 0.84 ? 1 : (roll < 0.94 ? 2 : 3))
        });
      }
    }

    function spawnMeteor() {
      const ang = Math.PI * 0.16 + Math.random() * 0.16;
      const sp = 8 + Math.random() * 6;
      meteors.push({
        x: W * (0.06 + Math.random() * 0.72),
        y: H * (0.02 + Math.random() * 0.42),
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        sp: sp,
        len: 90 + Math.random() * 110,
        life: 1
      });
    }

    function draw(ts, dt) {
      ctx.clearRect(0, 0, W, H);
      const drift = Math.min(scrollSmooth * 0.04, H * 0.22);

      if (far) {
        ctx.globalAlpha = 0.82;
        ctx.drawImage(far, -W * 0.18 + mx * 26, -H * 0.22 + my * 16 - drift * 0.5, W * 1.36, H * 1.36);
        ctx.globalAlpha = 0.46;
        ctx.drawImage(near, -W * 0.30 - mx * 18, -H * 0.34 - my * 12 - drift, W * 1.60, H * 1.60);
        ctx.globalAlpha = 1;
      }

      const t = ts * 0.001;
      for (let i = 0; i < stars.length; i++) {
        const st = stars[i];
        const px = st.x * W + mx * 34 * st.z;
        let py = st.y * H - Math.min(scrollSmooth * 0.16, H * 0.6) * st.z + my * 24 * st.z;
        py = ((py % (H + 80)) + H + 80) % (H + 80) - 40;
        const tw = reduce ? 0.85 : 0.55 + 0.45 * Math.sin(t * st.s * 2 + st.p);
        ctx.globalAlpha = clamp(tw * st.a, 0, 1);
        const s = st.r * 5.4;
        ctx.drawImage(sprites[st.k], px - s / 2, py - s / 2, s, s);
      }
      ctx.globalAlpha = 1;

      if (!reduce) {
        if (dropMeteors) {
          if (ts > nextMeteor) {
            spawnMeteor();
            nextMeteor = ts + 3400 + Math.random() * 5600;
          }
          for (let i = meteors.length - 1; i >= 0; i--) {
            const m = meteors[i];
            m.x += m.vx * dt; m.y += m.vy * dt; m.life -= 0.0065 * dt;
            if (m.life <= 0 || m.x > W + 240 || m.y > H + 240) { meteors.splice(i, 1); continue; }
            const nx = m.vx / m.sp, ny = m.vy / m.sp;
            const tx = m.x - nx * m.len, ty = m.y - ny * m.len;
            const g = ctx.createLinearGradient(m.x, m.y, tx, ty);
            g.addColorStop(0, 'rgba(255,246,228,' + (0.95 * m.life).toFixed(3) + ')');
            g.addColorStop(0.2, 'rgba(255,208,152,' + (0.5 * m.life).toFixed(3) + ')');
            g.addColorStop(1, 'rgba(255,170,196,0)');
            ctx.strokeStyle = g;
            ctx.lineWidth = 1.9;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(m.x, m.y);
            ctx.lineTo(tx, ty);
            ctx.stroke();
          }
        }
      }
    }

    let dropMeteors = !weak;

    function resize() {
      DPR = Math.min(window.devicePixelRatio || 1, (isTouch || weak) ? 1.75 : 2);
      W = window.innerWidth;
      H = window.innerHeight;
      cv.width = Math.round(W * DPR);
      cv.height = Math.round(H * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      if (!far) build();
      buildStars();
      draw(performance.now(), 0);
    }

    window.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      tmx = clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1);
      tmy = clamp((e.clientY / window.innerHeight) * 2 - 1, -1, 1);
    }, { passive: true });
    document.addEventListener('mouseleave', function () { tmx = 0; tmy = 0; });

    resize();
    window.addEventListener('resize', resize);

    return {
      step: function (ts, dt) {
        if (reduce) return;
        mx += (tmx - mx) * 0.05 * dt;
        my += (tmy - my) * 0.05 * dt;
        scrollSmooth += (window.scrollY - scrollSmooth) * 0.08 * dt;
        draw(ts, dt);
      },
      degrade: function () {
        if (level) return;
        level = 1;
        meteors = [];
        buildStars();
        draw(performance.now(), 0);
      },
      fresh: function () { buildStars(); draw(performance.now(), 0); },
      count: function () { return stars.length; }
    };
  }

  /* ---------------- 3D 场景 ---------------- */
  function createScene() {
    const stage = $('#scene');
    let cards = [];
    let mx = 0, my = 0, tmx = 0, tmy = 0;
    let gx = 0, gy = 0, tgx = 0, tgy = 0;
    let mode = '3d';

    function collect() {
      cards = $$('.card', stage).map(function (el) {
        return {
          el: el,
          inner: el.querySelector('.card__3d'),
          depth: parseFloat(el.dataset.depth) || 1,
          top: 0, h: 0, last: ''
        };
      });
      measure();
    }

    /* 用布局偏移取位置，避免每帧读取 getBoundingClientRect */
    function measure() {
      cards.forEach(function (c) {
        let el = c.el, x = 0, y = 0;
        while (el && el !== document.body) {
          x += el.offsetLeft;
          y += el.offsetTop;
          el = el.offsetParent;
        }
        c.top = y;
        c.h = c.el.offsetHeight || 1;
      });
    }

    function step(dt) {
      if (reduce || !cards.length) return;
      mx += (tmx - mx) * 0.06 * dt;
      my += (tmy - my) * 0.06 * dt;
      gx += (tgx - gx) * 0.08 * dt;
      gy += (tgy - gy) * 0.08 * dt;
      const y = window.scrollY;
      const vh = window.innerHeight || 1;
      const ix = mx + gx;
      const iy = my + gy;

      for (let i = 0; i < cards.length; i++) {
        const c = cards[i];
        const rel = clamp(((c.top + c.h * 0.5) - y - vh * 0.5) / (vh * 0.92), -1.3, 1.3);
        const d = c.depth;
        let tf;
        if (mode === '2d') {
          tf = 'translate3d(0,' + (-rel * 18 * d).toFixed(1) + 'px,0)';
        } else {
          const z = (70 - Math.min(Math.abs(rel), 1.3) * 175) * d;
          const rx = (-rel * 5.4 - iy * 5.5) * d;
          const ry = ix * 8.5 * d;
          const tx = ix * 13 * d;
          const ty = iy * 9 * d;
          const sc = 1 - Math.min(Math.abs(rel), 1.35) * 0.028;
          tf = 'perspective(1300px) translate3d(' + tx.toFixed(2) + 'px,' + ty.toFixed(2) + 'px,' + z.toFixed(1) +
               'px) rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg) scale(' + sc.toFixed(3) + ')';
        }
        if (c.last !== tf) {
          c.inner.style.transform = tf;
          c.last = tf;
        }
      }
    }

    window.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      tmx = clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1);
      tmy = clamp((e.clientY / window.innerHeight) * 2 - 1, -1, 1);
    }, { passive: true });
    document.addEventListener('mouseleave', function () { tmx = 0; tmy = 0; });

    window.addEventListener('resize', measure);
    window.addEventListener('load', measure);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);

    return {
      collect: collect,
      measure: measure,
      step: step,
      degrade: function () {
        if (mode === '2d') return;
        mode = '2d';
        root.classList.add('is-2d');
        cards.forEach(function (c) { c.last = ''; });
      },
      mode: function () { return mode; },
      tilt: function (x, y) { tgx = clamp(x, -1, 1); tgy = clamp(y, -1, 1); }
    };
  }

  /* ---------------- 灯箱 ---------------- */
  function createLightbox() {
    const lb = $('#lb');
    const stage = $('#lbStage');
    const big = $('#lbImg');
    const webp = $('#lbWebp');
    const cap = $('.lb__cap');
    const count = $('#lbCount');
    const title = $('#lbTitle');
    const desc = $('#lbDesc');
    const scroller = $('#scene');

    let idx = 0;
    let isOpen = false;
    let busy = false;
    let lastFocus = null;
    let drag = null;
    let moved = false;

    function applyPhoto(i) {
      idx = (i + PHOTOS.length) % PHOTOS.length;
      const p = PHOTOS[idx];
      webp.srcset = img(p.base, 2400, 'webp');
      big.src = img(p.base, 2400, 'jpg');
      big.alt = '光遇截图：' + p.t;
      count.textContent = (idx + 1) + ' / ' + PHOTOS.length;
      title.textContent = p.t;
      desc.textContent = p.d;
    }

    function decodeCurrent() {
      if (big.decode) return big.decode().catch(function () {});
      return new Promise(function (resolve) {
        if (big.complete && big.naturalWidth) resolve();
        else big.onload = resolve;
      });
    }

    function preloadOne(i) {
      const p = PHOTOS[(i + PHOTOS.length) % PHOTOS.length];
      return new Promise(function (resolve) {
        const im = new Image();
        im.onload = im.onerror = function () { resolve(); };
        im.src = img(p.base, 2400, 'webp');
        if (im.decode) im.decode().then(resolve).catch(function () {});
      });
    }

    function anim(el, frames, opts) {
      if (reduce || !el.animate) return Promise.resolve();
      const a = el.animate(frames, opts);
      return a.finished.catch(function () {}).then(function () { a.cancel(); });
    }

    function delta(from, to) {
      return {
        dx: (from.left + from.width / 2) - (to.left + to.width / 2),
        dy: (from.top + from.height / 2) - (to.top + to.height / 2),
        scale: from.width / to.width
      };
    }

    async function open(i, originImg) {
      if (isOpen) return;
      const thumb = originImg || scroller.querySelector('.card[data-index="' + i + '"] img');
      const from = thumb ? thumb.getBoundingClientRect() : null;

      lastFocus = document.activeElement;
      applyPhoto(i);
      isOpen = true;
      busy = true;

      lb.classList.add('is-open');
      lb.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      document.body.classList.add('is-lb');

      if (!reduce && from && from.width) {
        big.style.opacity = '0';
        await decodeCurrent();
        const to = big.getBoundingClientRect();
        const d = delta(from, to);
        await anim(big, [
          { transform: 'translate(' + d.dx + 'px,' + d.dy + 'px) scale(' + d.scale + ')', opacity: 0.92 },
          { transform: 'translate(0px,0px) scale(1)', opacity: 1 }
        ], { duration: 440, easing: 'cubic-bezier(.2,.75,.2,1)' });
        big.style.opacity = '1';
      } else {
        big.style.opacity = '1';
      }

      busy = false;
      $('#lbClose').focus({ preventScroll: true });
      preloadOne(idx + 1);
      preloadOne(idx - 1);
    }

    async function close() {
      if (!isOpen || busy) return;
      busy = true;
      lb.classList.add('is-closing');

      const thumb = scroller.querySelector('.card[data-index="' + idx + '"] img');
      if (!reduce && thumb) {
        const to = thumb.getBoundingClientRect();
        const from = big.getBoundingClientRect();
        if (from.width) {
          const d = delta(to, from);
          await anim(big, [
            { transform: 'translate(0px,0px) scale(1)', opacity: 1 },
            { transform: 'translate(' + d.dx + 'px,' + d.dy + 'px) scale(' + d.scale + ')', opacity: 0.9 }
          ], { duration: 350, easing: 'cubic-bezier(.4,0,.2,1)' });
        }
      }

      big.style.opacity = '0';
      big.style.transform = '';
      lb.classList.remove('is-open');
      lb.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
      document.body.classList.remove('is-lb');
      isOpen = false;
      busy = false;

      window.setTimeout(function () {
        lb.classList.remove('is-closing');
        big.style.opacity = '';
      }, 380);

      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    }

    async function go(step) {
      if (!isOpen || busy) return;
      busy = true;
      const dir = step > 0 ? 1 : -1;
      const target = (idx + step + PHOTOS.length) % PHOTOS.length;

      cap.classList.add('is-out');
      await preloadOne(target);

      if (!reduce) {
        await anim(big, [
          { transform: 'translate(0px,0px) scale(1)', opacity: 1 },
          { transform: 'translate(' + (-26 * dir) + 'px,0px) scale(.968)', opacity: 0 }
        ], { duration: 180, easing: 'ease-in' });
      }

      applyPhoto(target);
      await decodeCurrent();

      if (!reduce) {
        await anim(big, [
          { transform: 'translate(' + (32 * dir) + 'px,0px) scale(1.02)', opacity: 0 },
          { transform: 'translate(0px,0px) scale(1)', opacity: 1 }
        ], { duration: 260, easing: 'cubic-bezier(.2,.75,.2,1)' });
      }
      big.style.opacity = '1';

      cap.classList.remove('is-out');
      preloadOne(idx + 1);
      preloadOne(idx - 1);
      busy = false;
    }

    stage.addEventListener('pointerdown', function (e) {
      if (!isOpen || busy || e.target.closest('button')) return;
      drag = { x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
      moved = false;
      big.style.transition = 'none';
      if (stage.setPointerCapture) {
        try { stage.setPointerCapture(e.pointerId); } catch (err) {}
      }
    });

    stage.addEventListener('pointermove', function (e) {
      if (!drag) return;
      drag.dx = e.clientX - drag.x;
      drag.dy = e.clientY - drag.y;
      if (Math.abs(drag.dx) > 8 || Math.abs(drag.dy) > 8) moved = true;
      if (Math.abs(drag.dx) > Math.abs(drag.dy)) {
        big.style.transform = 'translateX(' + (drag.dx * 0.55) + 'px) scale(' + (1 - Math.min(Math.abs(drag.dx) / 3000, 0.03)) + ')';
        big.style.opacity = String(1 - Math.min(Math.abs(drag.dx) / 620, 0.4));
      } else if (drag.dy > 0) {
        big.style.transform = 'translateY(' + (drag.dy * 0.55) + 'px) scale(' + (1 - Math.min(drag.dy / 4000, 0.02)) + ')';
        big.style.opacity = String(1 - Math.min(drag.dy / 620, 0.4));
      }
    });

    function endDrag() {
      if (!drag) return;
      const dx = drag.dx;
      const dy = drag.dy;
      drag = null;
      big.style.transition = reduce ? 'none' : 'transform .24s cubic-bezier(.2,.7,.2,1),opacity .24s ease';
      big.style.transform = '';
      big.style.opacity = '';
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) {
        go(dx < 0 ? 1 : -1);
      } else if (dy > 96) {
        close();
      } else if (Math.abs(dx) < 6 && Math.abs(dy) < 6) {
        moved = false;
      }
    }
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);

    stage.addEventListener('click', function (e) {
      if (moved) { moved = false; return; }
      if (e.target === stage) close();
    });

    $('#lbPrev').addEventListener('click', function () { go(-1); });
    $('#lbNext').addEventListener('click', function () { go(1); });
    $('#lbClose').addEventListener('click', close);
    $('.lb__backdrop').addEventListener('click', close);

    scroller.addEventListener('click', function (e) {
      const card = e.target.closest('.card');
      if (card) open(Number(card.dataset.index), card.querySelector('img'));
    });

    document.addEventListener('keydown', function (e) {
      if (!isOpen) return;
      if (e.key === 'Escape') { close(); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    });

    return {
      open: open,
      close: close,
      next: function () { return go(1); },
      prev: function () { return go(-1); },
      state: function () { return { idx: idx, isOpen: isOpen, busy: busy }; }
    };
  }

  /* ---------------- 小猫 ---------------- */
  function createCat() {
    const cat = $('#cat');
    if (!cat) return { tap() {}, state() { return {}; } };
    const bubble = $('#catBubble');
    const heartsBox = $('#catHearts');
    const MSGS = ['喵~', '喵呜！', '咕噜咕噜', '再摸一下嘛', '今天也要一起飞'];
    let taps = 0;
    let tapTimer = null;
    let speakTimer = null;
    let longTimer = null;
    let pressing = false;
    let petted = false;
    let sleeping = false;
    let sleepTimer = null;
    let activeTimer = null;

    function scheduleSleep() {
      clearTimeout(sleepTimer);
      sleepTimer = setTimeout(function () {
        if (cat.classList.contains('is-pet')) return;
        sleeping = true;
        cat.classList.add('is-sleep');
      }, 20000);
    }

    function wake() {
      if (sleeping) { sleeping = false; cat.classList.remove('is-sleep'); }
      scheduleSleep();
    }

    function say(text, ms) {
      bubble.textContent = text;
      cat.classList.add('is-talking');
      clearTimeout(speakTimer);
      speakTimer = setTimeout(function () { cat.classList.remove('is-talking'); }, ms || 1600);
    }

    function popHearts(n) {
      if (reduce) return;
      for (let i = 0; i < n; i++) {
        const h = document.createElement('i');
        h.textContent = '♥';
        h.style.setProperty('--hx', Math.round(Math.random() * 54 - 27) + 'px');
        h.style.setProperty('--hd', (0.9 + Math.random() * 0.5).toFixed(2) + 's');
        h.style.left = 'calc(50% + ' + Math.round(Math.random() * 16 - 8) + 'px)';
        heartsBox.appendChild(h);
        setTimeout(function () { h.remove(); }, 1500);
      }
    }

    function setActive() {
      cat.classList.add('is-active');
      clearTimeout(activeTimer);
      activeTimer = setTimeout(function () { cat.classList.remove('is-active'); }, 1500);
    }

    function tap() {
      wake();
      setActive();
      taps++;
      clearTimeout(tapTimer);
      tapTimer = setTimeout(function () { taps = 0; }, 1600);
      if (!reduce) {
        cat.classList.remove('is-jump');
        void cat.offsetWidth;
        cat.classList.add('is-jump');
        setTimeout(function () { cat.classList.remove('is-jump'); }, 700);
      }
      if (taps === 1) say(MSGS[0]);
      else if (taps === 2) say(MSGS[1]);
      else if (taps === 3) say(MSGS[2] + '…');
      else if (taps === 4) say(MSGS[3]);
      else say(MSGS[4] + ' ×' + taps);
      popHearts(Math.min(1 + taps, 4));
    }

    cat.addEventListener('click', function () {
      if (petted) { petted = false; return; }
      tap();
    });

    cat.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(); }
    });

    cat.addEventListener('pointerdown', function (e) {
      pressing = true;
      if (cat.setPointerCapture) { try { cat.setPointerCapture(e.pointerId); } catch (err) {} }
      clearTimeout(longTimer);
      longTimer = setTimeout(function () {
        if (!pressing) return;
        petted = true;
        wake();
        setActive();
        cat.classList.add('is-pet');
        say('呼噜呼噜…', 2200);
        popHearts(3);
      }, 520);
    });

    function endPress() {
      pressing = false;
      clearTimeout(longTimer);
      if (cat.classList.contains('is-pet')) {
        setTimeout(function () { cat.classList.remove('is-pet'); }, 420);
      }
    }
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) {
      cat.addEventListener(t, endPress);
    });

    let scrollRaf = null;
    function onScroll() {
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(function () {
        scrollRaf = null;
        if (!reduce) {
          const py = Math.max(-9, Math.min(7, -window.scrollY * 0.02));
          cat.style.setProperty('--py', py.toFixed(2) + 'px');
        }
      });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    scheduleSleep();

    return {
      tap: tap,
      state: function () {
        return { taps: taps, sleeping: sleeping, pet: cat.classList.contains('is-pet') };
      }
    };
  }

  /* ---------------- 组装 ---------------- */
  render();
  buildTitle();

  const sky = createSky();
  const scene = createScene();
  scene.collect();

  const lb = createLightbox();
  const cat = createCat();

  /* 章节进场与导航高亮 */
  function reveal() {
    const targets = $$('.chapter, .card');
    if (reduce || !('IntersectionObserver' in window)) {
      targets.forEach(function (el) { el.classList.add('is-in'); });
      return;
    }
    let pendingMeasure = null;
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        const el = en.target;
        if (el.classList.contains('card')) {
          el.style.transitionDelay = ((Number(el.dataset.index) || 0) % 3) * 60 + 'ms';
        }
        el.classList.add('is-in');
        io.unobserve(el);
        if (!pendingMeasure) {
          pendingMeasure = requestAnimationFrame(function () {
            pendingMeasure = null;
            scene.measure();
          });
        }
      });
    }, { rootMargin: '0px 0px 8% 0px', threshold: 0.01 });
    targets.forEach(function (el) { io.observe(el); });
  }

  function railWatch() {
    const dots = $$('.rail__dot');
    const chapters = $$('.chapter');
    if (!dots.length || !chapters.length || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        const i = chapters.indexOf(en.target);
        dots.forEach(function (d, k) { d.classList.toggle('is-on', k === i); });
      });
    }, { rootMargin: '-45% 0px -45% 0px', threshold: 0 });
    chapters.forEach(function (c) { io.observe(c); });
  }

  function startBtn() {
    const btn = $('#startBtn');
    if (!btn) return;
    btn.addEventListener('click', function () {
      const first = $('#ch1');
      if (first) first.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    });
  }

  /* 陀螺仪（可选）：仅触屏设备展示 */
  function gyro() {
    const btn = $('#gyroBtn');
    if (!btn || !('DeviceOrientationEvent' in window) || !isTouch) return;
    btn.hidden = false;
    let on = false;

    function onOrient(e) {
      if (e.gamma == null) return;
      scene.tilt(e.gamma / 40, (e.beta - 42) / 40);
    }

    btn.addEventListener('click', async function () {
      if (on) {
        window.removeEventListener('deviceorientation', onOrient);
        scene.tilt(0, 0);
        on = false;
        btn.textContent = '陀螺仪 关';
        btn.setAttribute('aria-pressed', 'false');
        btn.classList.remove('is-on');
        return;
      }
      try {
        if (typeof DeviceOrientationEvent.requestPermission === 'function') {
          const res = await DeviceOrientationEvent.requestPermission();
          if (res !== 'granted') { btn.textContent = '陀螺仪不可用'; return; }
        }
        window.addEventListener('deviceorientation', onOrient);
        on = true;
        btn.textContent = '陀螺仪 开';
        btn.setAttribute('aria-pressed', 'true');
        btn.classList.add('is-on');
      } catch (err) {
        btn.textContent = '陀螺仪不可用';
      }
    });
  }

  reveal();
  railWatch();
  startBtn();
  gyro();

  if (perf === '2d') scene.degrade();

  /* 单一主循环：星海 + 3D 画廊；掉帧自动降级 2D */
  let autoPerf = perf !== 'off' && perf !== '2d';
  let lastTs = 0, fpsStart = 0, fpsFrames = 0, slow = 0;

  function loop(ts) {
    requestAnimationFrame(loop);
    const dt = clamp((ts - (lastTs || ts)) / 16.667, 0.2, 3) || 1;
    lastTs = ts;
    scene.step(dt);
    sky.step(ts, dt);

    if (!autoPerf) return;
    fpsFrames++;
    if (!fpsStart) fpsStart = ts;
    if (ts - fpsStart > 1000) {
      const fps = fpsFrames * 1000 / (ts - fpsStart);
      fpsStart = ts;
      fpsFrames = 0;
      if (ts > 3200) {
        if (fps < 34) slow++; else slow = 0;
        if (slow >= 2) {
          scene.degrade();
          autoPerf = false;
        }
      }
    }
  }

  if (reduce) {
    scene.measure();
    sky.step(performance.now(), 0);
  } else {
    requestAnimationFrame(loop);
  }

  window.addEventListener('load', function () { scene.measure(); });
  window.addEventListener('resize', function () { scene.measure(); });

  /* 调试与自动化接口 */
  window.__cat = cat;
  window.__photoWall = lb;
  window.__scene = {
    mode: scene.mode,
    degrade: scene.degrade,
    measure: scene.measure,
    tilt: scene.tilt,
    stars: function () { return sky.count(); }
  };
})();
