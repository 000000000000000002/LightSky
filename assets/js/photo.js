/* 光遇 · 我们的照片 —— 照片墙与灯箱（FLIP 共享元素，无依赖） */
(function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* 低端机降级：减少星空数量与装饰动画，功能不减 */
  const lite = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
               (navigator.deviceMemory && navigator.deviceMemory <= 4);
  if (lite) document.documentElement.classList.add('is-lite');

  /* 图片顺序与文案：base 对应 assets/img/{base}-800 / {base}-1600 的 webp + jpg */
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

  /* ---------------- 照片墙 ---------------- */
  const wall = $('#wall');

  function renderWall() {
    wall.innerHTML = PHOTOS.map((p, i) =>
      '<button class="card" type="button" data-index="' + i + '" aria-label="查看第 ' + (i + 1) + ' 张：' + p.t + '">' +
        '<picture>' +
          '<source srcset="assets/img/' + p.base + '-960.webp" type="image/webp">' +
          '<img src="assets/img/' + p.base + '-960.jpg" alt="光遇截图：' + p.t + '" width="960" height="600" ' +
               'loading="' + (i < 4 ? 'eager' : 'lazy') + '" decoding="async">' +
        '</picture>' +
        '<span class="card__cap">' +
          '<span class="card__no">' + String(i + 1).padStart(2, '0') + '</span>' +
          '<span class="card__t">' + p.t + '</span>' +
        '</span>' +
      '</button>'
    ).join('');
  }

  function revealCards() {
    const cards = Array.prototype.slice.call(wall.querySelectorAll('.card'));
    if (reduce || !('IntersectionObserver' in window)) {
      cards.forEach(c => c.classList.add('is-in'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const card = entry.target;
        card.style.transitionDelay = (Number(card.dataset.index) % 4) * 70 + 'ms';
        card.classList.add('is-in');
        io.unobserve(card);
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.08 });
    cards.forEach(c => io.observe(c));
  }

  /* ---------------- 灯箱 ---------------- */
  const lb = $('#lb');
  const stage = $('#lbStage');
  const img = $('#lbImg');
  const webp = $('#lbWebp');
  const cap = $('.lb__cap');
  const count = $('#lbCount');
  const title = $('#lbTitle');
  const desc = $('#lbDesc');

  let idx = 0;
  let isOpen = false;
  let busy = false;      /* 打开 / 切换 / 关闭动画期间锁住输入 */
  let lastFocus = null;
  let drag = null;
  let moved = false;

  function url(base, size, ext) {
    return 'assets/img/' + base + '-' + size + '.' + ext;
  }

  function applyPhoto(i) {
    idx = (i + PHOTOS.length) % PHOTOS.length;
    const p = PHOTOS[idx];
    webp.srcset = url(p.base, 2400, 'webp');
    img.src = url(p.base, 2400, 'jpg');
    img.alt = '光遇截图：' + p.t;
    count.textContent = (idx + 1) + ' / ' + PHOTOS.length;
    title.textContent = p.t;
    desc.textContent = p.d;
  }

  /* 图片解码完成后再动，避免首帧空白 */
  function decodeCurrent() {
    if (img.decode) {
      return img.decode().catch(function () {});
    }
    return new Promise(function (resolve) {
      if (img.complete && img.naturalWidth) resolve();
      else img.onload = resolve;
    });
  }

  function preloadOne(i) {
    const p = PHOTOS[(i + PHOTOS.length) % PHOTOS.length];
    return new Promise(function (resolve) {
      const im = new Image();
      im.onload = im.onerror = function () { resolve(); };
      im.src = url(p.base, 2400, 'webp');
      if (im.decode) im.decode().then(resolve).catch(function () {});
    });
  }

  function preload(i) {
    preloadOne(i);
  }

  /* 只动 transform / opacity；结束后 cancel 还原 */
  function anim(el, frames, opts) {
    if (reduce || !el.animate) return Promise.resolve();
    const a = el.animate(frames, opts);
    return a.finished.catch(function () {}).then(function () { a.cancel(); });
  }

  function centerDelta(from, to) {
    return {
      dx: (from.left + from.width / 2) - (to.left + to.width / 2),
      dy: (from.top + from.height / 2) - (to.top + to.height / 2),
      scale: from.width / to.width
    };
  }

  async function openLb(i, originImg) {
    if (isOpen) return;
    const thumb = originImg || wall.querySelector('.card[data-index="' + i + '"] img');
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
      img.style.opacity = '0';
      await decodeCurrent();
      const to = img.getBoundingClientRect();
      const d = centerDelta(from, to);
      await anim(img, [
        { transform: 'translate(' + d.dx + 'px,' + d.dy + 'px) scale(' + d.scale + ')', opacity: 0.92 },
        { transform: 'translate(0px,0px) scale(1)', opacity: 1 }
      ], { duration: 430, easing: 'cubic-bezier(.2,.75,.2,1)' });
      img.style.opacity = '1';
    } else {
      img.style.opacity = '1';
    }

    busy = false;
    $('#lbClose').focus({ preventScroll: true });
    preload(idx + 1);
    preload(idx - 1);
  }

  async function closeLb() {
    if (!isOpen || busy) return;
    busy = true;
    lb.classList.add('is-closing');

    const thumb = wall.querySelector('.card[data-index="' + idx + '"] img');
    if (!reduce && thumb) {
      const to = thumb.getBoundingClientRect();
      const from = img.getBoundingClientRect();
      if (from.width) {
        const d = centerDelta(to, from);
        await anim(img, [
          { transform: 'translate(0px,0px) scale(1)', opacity: 1 },
          { transform: 'translate(' + d.dx + 'px,' + d.dy + 'px) scale(' + d.scale + ')', opacity: 0.9 }
        ], { duration: 340, easing: 'cubic-bezier(.4,0,.2,1)' });
      }
    }

    img.style.opacity = '0';
    img.style.transform = '';
    lb.classList.remove('is-open');
    lb.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    document.body.classList.remove('is-lb');
    isOpen = false;
    busy = false;

    window.setTimeout(function () {
      lb.classList.remove('is-closing');
      img.style.opacity = '';
    }, 360);

    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  /* 切换：当前图视差位移 + 轻微缩放淡出，下一张从反方向进入 */
  async function go(step) {
    if (!isOpen || busy) return;
    busy = true;
    const dir = step > 0 ? 1 : -1;
    const target = (idx + step + PHOTOS.length) % PHOTOS.length;

    cap.classList.add('is-out');
    await preloadOne(target);

    if (!reduce) {
      await anim(img, [
        { transform: 'translate(0px,0px) scale(1)', opacity: 1 },
        { transform: 'translate(' + (-24 * dir) + 'px,0px) scale(.972)', opacity: 0 }
      ], { duration: 170, easing: 'ease-in' });
    }

    applyPhoto(target);
    await decodeCurrent();

    if (!reduce) {
      await anim(img, [
        { transform: 'translate(' + (30 * dir) + 'px,0px) scale(1.018)', opacity: 0 },
        { transform: 'translate(0px,0px) scale(1)', opacity: 1 }
      ], { duration: 250, easing: 'cubic-bezier(.2,.75,.2,1)' });
    }
    img.style.opacity = '1';

    cap.classList.remove('is-out');
    preload(idx + 1);
    preload(idx - 1);
    busy = false;
  }

  /* 手势：左右切换，下滑关闭 */
  stage.addEventListener('pointerdown', function (e) {
    if (!isOpen || busy || e.target.closest('button')) return;
    drag = { x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
    moved = false;
    img.style.transition = 'none';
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
      img.style.transform = 'translateX(' + drag.dx * 0.55 + 'px) scale(' + (1 - Math.min(Math.abs(drag.dx) / 3000, 0.03)) + ')';
      img.style.opacity = String(1 - Math.min(Math.abs(drag.dx) / 620, 0.4));
    } else if (drag.dy > 0) {
      img.style.transform = 'translateY(' + drag.dy * 0.55 + 'px) scale(' + (1 - Math.min(drag.dy / 4000, 0.02)) + ')';
      img.style.opacity = String(1 - Math.min(drag.dy / 620, 0.4));
    }
  });

  function endDrag() {
    if (!drag) return;
    const dx = drag.dx;
    const dy = drag.dy;
    drag = null;
    img.style.transition = reduce ? 'none' : 'transform .24s cubic-bezier(.2,.7,.2,1),opacity .24s ease';
    img.style.transform = '';
    img.style.opacity = '';
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) {
      go(dx < 0 ? 1 : -1);
    } else if (dy > 96) {
      closeLb();
    } else if (Math.abs(dx) < 6 && Math.abs(dy) < 6) {
      moved = false;
    }
  }
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  stage.addEventListener('click', function (e) {
    if (moved) { moved = false; return; }
    if (e.target === stage) closeLb();
  });

  $('#lbPrev').addEventListener('click', function () { go(-1); });
  $('#lbNext').addEventListener('click', function () { go(1); });
  $('#lbClose').addEventListener('click', closeLb);
  $('.lb__backdrop').addEventListener('click', closeLb);

  wall.addEventListener('click', function (e) {
    const card = e.target.closest('.card');
    if (card) openLb(Number(card.dataset.index), card.querySelector('img'));
  });

  document.addEventListener('keydown', function (e) {
    if (!isOpen) return;
    if (e.key === 'Escape') { closeLb(); return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
  });

  /* ---------------- 星空 ---------------- */
  function initStars() {
    const canvas = $('#stars');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let w = 0;
    let h = 0;
    let stars = [];

    function draw(ts) {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < stars.length; i++) {
        const st = stars[i];
        const a = reduce ? 0.5 : 0.22 + 0.58 * (0.5 + 0.5 * Math.sin(ts * 0.001 * st.s + st.p));
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,246,232,' + a.toFixed(3) + ')';
        ctx.fill();
      }
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const total = Math.min(lite ? 90 : 150, Math.max(46, Math.round(w * h / (lite ? 26000 : 15000))));
      stars = Array.from({ length: total }, function () {
        return {
          x: Math.random() * w,
          y: Math.random() * h * 0.94,
          r: Math.random() * 1.2 + 0.35,
          p: Math.random() * Math.PI * 2,
          s: 0.5 + Math.random() * 1.1
        };
      });
      draw(0);
    }

    resize();
    window.addEventListener('resize', resize);
    if (!reduce) {
      (function loop(ts) {
        draw(ts);
        window.requestAnimationFrame(loop);
      })(0);
    }
  }

  /* ---------------- 小猫 ---------------- */
  (function initCat() {
    const cat = $('#cat');
    if (!cat) return;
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
        h.style.setProperty('--hx', Math.round(Math.random() * 52 - 26) + 'px');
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
        setTimeout(function () { cat.classList.remove('is-jump'); }, 660);
      }
      say(taps === 1 ? MSGS[0] : MSGS[Math.min(taps, MSGS.length - 1)] + ' ×' + taps);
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

    /* 滚动时轻微视差（只动 transform） */
    let scrollRaf = null;
    function onScroll() {
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(function () {
        scrollRaf = null;
        if (!reduce) {
          const py = Math.max(-8, Math.min(6, -window.scrollY * 0.02));
          cat.style.setProperty('--py', py.toFixed(2) + 'px');
        }
      });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    scheduleSleep();

    window.__cat = {
      tap: tap,
      state: function () {
        return {
          taps: taps,
          sleeping: sleeping,
          pet: cat.classList.contains('is-pet')
        };
      }
    };
  })();

  /* 供自动化测试与调试使用 */
  window.__photoWall = {
    open: openLb,
    next: function () { return go(1); },
    prev: function () { return go(-1); },
    close: closeLb,
    state: function () { return { idx: idx, isOpen: isOpen, busy: busy }; }
  };

  renderWall();
  revealCards();
  initStars();
})();
