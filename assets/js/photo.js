/* 胶片十三格 —— 滚动驱动的胶片穿行（纯静态，无依赖）
   手法：横向胶片带 + 逐帧显影 + 景深失焦 + Canvas2D 切片液化 + 放映声 */
(function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const root = document.documentElement;
  const reduce = root.classList.contains('is-static');
  const params = new URLSearchParams(location.search);
  const perf = params.get('perf');            /* 2d | off */

  const isTouch = window.matchMedia('(pointer: coarse)').matches ||
                  (('ontouchstart' in window) && Math.min(window.innerWidth, window.innerHeight) < 900);
  const weak = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) ||
               (navigator.deviceMemory && navigator.deviceMemory <= 2);
  if (weak) root.classList.add('is-lite');
  if (isTouch) root.classList.add('is-touch');

  const PHOTOS = [
    { base: 'p1', t: '云野的星台', d: '并肩站着，谁也没说话。' },
    { base: 'p2', t: '风起的时候', d: '围巾被吹向同一个方向。' },
    { base: 'p3', t: '转过身就看见你', d: '一转身，正好对上视线。' },
    { base: 'p4', t: '一起等天色变暗', d: '蓝得很慢，我们也不急。' },
    { base: 'p5', t: '黑衣潇潇', d: '一身黑，站得比谁都飒。' },
    { base: 'p6', t: '展开翅膀的那一秒', d: '蓝色翅膀刚好接住剩下的光。' },
    { base: 'p7', t: '光落成一条河', d: '夜里的光点，一路铺到山脚。' },
    { base: 'p8', t: '山巅的星环', d: '抬头的时候，星正好排成一圈。' },
    { base: 'p9', t: '我自己和 NPC', d: '他站在原地，我陪他站了一会儿。' },
    { base: 'p10', t: '一起听音乐', d: '两个人都听呆了，忘了说话。' },
    { base: 'p11', t: '千鸟阁', d: '檐角落满光，鸟替我们守着。' },
    { base: 'p12', t: '个大大太阳', d: '方言里的大太阳，听得我直笑。' },
    { base: 'p13', t: '剩我自己', d: '她下线了，光还留在原地。' }
  ];
  const img = (base, size, ext) => 'assets/img/' + base + '-' + size + '.' + ext;

  /* ---------------- 胶片引擎 ---------------- */
  function createReel() {
    const reel = $('#reel');
    const stage = $('#stage');
    const strip = $('#strip');
    const frames = $$('.frame', strip);
    const lead = $('#lead');
    const tail = $('#tail');
    const rail = $('#rail');
    const ticks = $$('.rail__tick', rail);
    const counter = $('#counter');
    const timecode = $('#timecode');

    if (!reel || !stage || !strip || !frames.length) {
      return { start() {}, degrade() {}, mode: 'none', measure() {} };
    }

    const ctx = {
      W: 0, H: 0, fw: 0, pathA: 0, pathB: 0, reelTop: 0, maxScroll: 1,
      pos: 0, target: 0, idx: -1, shown: -1, lite: false, warpOn: !weak
    };

    frames.forEach(function (f) {
      f.__img = $('img', f);
      f.__box = $('.frame__imgwrap', f);
      f.__center = 0;
    });

    /* 液化画布：一次只挂到当前那一格上 */
    let warp = null, warpCtx = null, warpHost = null, warpW = 0, warpH = 0;
    warp = document.createElement('canvas');
    warp.className = 'frame__warp';
    warp.setAttribute('aria-hidden', 'true');
    warpCtx = warp.getContext('2d');

    /* 换格时叠一层过片烧痕 */
    const burn = document.createElement('div');
    burn.className = 'burn';
    burn.setAttribute('aria-hidden', 'true');
    stage.appendChild(burn);
    let burnTimer = null;
    const shutter = $('.shutter', stage);

    let lastW = 0, lastH = 0;
    function measure() {
      if (reduce) return;
      const W = stage.clientWidth;
      const Hraw = stage.clientHeight;
      /* 仅地址栏收放导致的高度微变：保持布局不动，避免滚动中画面跳动 */
      const barOnly = lastW > 0 && W === lastW && Math.abs(Hraw - lastH) < 140;
      ctx.W = W;
      ctx.H = barOnly ? lastH : Hraw;
      if (!barOnly) lastH = Hraw;
      lastW = W;
      /* 锁定舞台高度：地址栏收放时不再重排，避免画面上下跳 */
      if (!barOnly) stage.style.height = ctx.H + 'px';
      ctx.fw = frames[0].offsetWidth || 1;

      const leadC = lead.offsetLeft + lead.offsetWidth / 2;
      const tailC = tail.offsetLeft + tail.offsetWidth / 2;
      ctx.pathA = leadC;
      ctx.pathB = tailC;

      frames.forEach(function (f) {
        f.__center = f.offsetLeft + f.offsetWidth / 2;
      });

      const travel = Math.max(1, ctx.pathB - ctx.pathA);
      const pace = isTouch ? 0.92 : 1.02;
      ctx.reelTop = reel.offsetTop;
      if (!barOnly) {
        reel.style.height = (ctx.H + travel / pace) + 'px';
        ctx.maxScroll = Math.max(1, reel.offsetHeight - ctx.H);
      }

      sync(0, true);
    }

    function progress() {
      const y = (window.scrollY || window.pageYOffset || 0) - ctx.reelTop;
      return clamp(y / ctx.maxScroll, 0, 1);
    }

    function flash() {
      if (ctx.lite || reduce) return;
      burn.classList.remove('is-on');
      void burn.offsetWidth;
      burn.classList.add('is-on');
      if (shutter) {
        shutter.classList.remove('is-on');
        void shutter.offsetWidth;
        shutter.classList.add('is-on');
      }
      clearTimeout(burnTimer);
      burnTimer = setTimeout(function () {
        burn.classList.remove('is-on');
        if (shutter) shutter.classList.remove('is-on');
      }, 560);
    }

    function setText(n) {
      if (n === ctx.shown) return;
      const prev = ctx.shown;
      ctx.shown = n;
      counter.textContent = n > 0 ? String(n).padStart(2, '0') : '00';
      ticks.forEach(function (t, i) { t.classList.toggle('is-on', i === n - 1); });
      const numEl = counter.parentElement;
      numEl.classList.remove('is-flip');
      void numEl.offsetWidth;
      numEl.classList.add('is-flip');
      if (n > 0 && prev > 0) flash();
    }

    function drawWarp(ts, frame, dev) {
      if (!warp || !warpCtx || ctx.lite || !ctx.warpOn) return;
      const box = frame.__box;
      const im = frame.__img;
      if (!box || !im || !im.complete || !im.naturalWidth) return;

      const w = box.clientWidth, h = box.clientHeight;
      if (!w || !h) return;

      if (warpHost !== frame) {
        box.appendChild(warp);
        warpHost = frame;
      }

      const scale = isTouch ? 0.5 : 0.78;
      const cw = Math.max(2, Math.round(w * scale));
      const ch = Math.max(2, Math.round(h * scale));
      if (cw !== warpW || ch !== warpH) {
        warp.width = cw; warp.height = ch;
        warpW = cw; warpH = ch;
      }

      const ir = im.naturalWidth / im.naturalHeight;
      const cr = cw / ch;
      let sw, sh, sx, sy;
      if (ir > cr) { sh = im.naturalHeight; sw = sh * cr; sx = (im.naturalWidth - sw) / 2; sy = 0; }
      else { sw = im.naturalWidth; sh = sw / cr; sx = 0; sy = (im.naturalHeight - sh) / 2; }

      const sp = Math.min(Math.abs(ctx.vel || 0), 46);
      const amp = (26 * Math.pow(1 - dev, 1.4) + sp * 0.5) * (isTouch ? 0.62 : 1);
      const rows = isTouch ? 12 : 20;
      const rh = ch / rows;
      const t = ts * 0.0022;

      warpCtx.clearRect(0, 0, cw, ch);
      for (let i = 0; i < rows; i++) {
        const n = Math.sin(i * 0.85 + t * 2.6) * 0.5 + Math.sin(i * 2.1 - t * 1.4) * 0.5;
        const dx = clamp(n * amp, -46, 46);
        warpCtx.drawImage(
          im,
          sx, sy + (i * sh) / rows, sw, sh / rows + sh / rows * 0.06,
          dx, i * rh, cw, rh + 1
        );
      }

      /* 走片拖影：只在桌面端、速度快时叠两层 */
      if (!isTouch && sp > 5) {
        const off = clamp(sp * 0.55, 0, 24) * (ctx.vel < 0 ? -1 : 1);
        warpCtx.globalAlpha = 0.12;
        warpCtx.drawImage(im, sx, sy, sw, sh, -off, 0, cw, ch);
        warpCtx.drawImage(im, sx, sy, sw, sh, off * 1.35, 0, cw, ch);
        warpCtx.globalAlpha = 1;
      }

      /* 湿片上的高光带 */
      if (dev < 0.9) {
        const hy = (((ts * 0.00009 + 0.15) % 1) * (ch + 120)) - 60;
        const hg = warpCtx.createLinearGradient(0, hy - ch * 0.1, 0, hy + ch * 0.1);
        hg.addColorStop(0, 'rgba(255,236,200,0)');
        hg.addColorStop(0.5, 'rgba(255,248,228,.16)');
        hg.addColorStop(1, 'rgba(255,236,200,0)');
        warpCtx.fillStyle = hg;
        warpCtx.fillRect(0, hy - ch * 0.1, cw, ch * 0.2);
      }
      warp.style.opacity = String(clamp((1 - dev * dev) * 1.25, 0, 1));
    }

    function hideWarp() {
      if (warp) warp.style.opacity = '0';
    }

    function sync(dt, force) {
      const p = progress();
      ctx.target = ctx.pathA + p * (ctx.pathB - ctx.pathA);
      const prevPos = ctx.pos;
      if (force) ctx.pos = ctx.target;
      else {
        const k = 1 - Math.pow(0.86, Math.max(dt, 8) / 16.667);
        ctx.pos += (ctx.target - ctx.pos) * k;
      }
      const vRaw = force ? 0 : (ctx.pos - prevPos) / Math.max(dt, 8) * 16.667;
      ctx.vel = ctx.vel == null ? vRaw : ctx.vel * 0.7 + vRaw * 0.3;

      /* 胶片在片门里的轻微跳动 */
      const wob = ctx.lite ? 0 : clamp(Math.sin(ctx.pos * 0.032) * Math.abs(ctx.vel) * 0.05, -1.6, 1.6);
      strip.style.transform = 'translate3d(' + (ctx.W / 2 - ctx.pos).toFixed(2) + 'px,' + wob.toFixed(2) + 'px,0)';

      const fw = ctx.fw || 1;
      let near = 0, nearD = 1e9;

      for (let i = 0; i < frames.length; i++) {
        const f = frames[i];
        const d = (f.__center - ctx.pos) / fw;
        const ad = Math.abs(d);
        if (ad < nearD) { nearD = ad; near = i; }

        if (ad < 1.35) {
          const dev = clamp(1 - ad * 1.12, 0, 1);
          f.style.setProperty('--dev', dev.toFixed(3));
          f.style.setProperty('--ry', ctx.lite ? '0deg' : (-d * 24).toFixed(2) + 'deg');
          f.style.setProperty('--tz', ctx.lite ? '0px' : (dev * 46).toFixed(1) + 'px');
          f.style.setProperty('--py', ctx.lite ? '0px' : clamp(d * 9, -14, 14).toFixed(1) + 'px');
          f.style.setProperty('--fo', (1 - Math.min(ad, 1.3) * 0.12).toFixed(3));
          f.classList.remove('is-far');
        } else {
          f.style.setProperty('--dev', '0');
          f.style.setProperty('--ry', ctx.lite ? '0deg' : (d > 0 ? '-40deg' : '40deg'));
          f.style.setProperty('--tz', '0px');
          f.style.setProperty('--py', '0px');
          f.style.setProperty('--fo', '0.35');
          f.classList.add('is-far');
        }
      }

      ctx.idx = near;
      setText(nearD < 0.62 ? near + 1 : 0);

      const cur = frames[near];
      const dev = Number(cur.style.getPropertyValue('--dev')) || 0;
      if (dev > 0.02 && dev < 0.94) drawWarp(performance.now(), cur, dev);
      else hideWarp();

      const tc = p * 8 * 2.4;
      const ss = Math.floor(tc);
      const ff = Math.floor((tc - ss) * 24);
      const tcText = '00:00:' + String(ss).padStart(2, '0') + ':' + String(ff).padStart(2, '0');
      if (timecode.textContent !== tcText) timecode.textContent = tcText;
    }

    let raf = null, last = 0, running = false;

    function loop(ts) {
      if (!running) return;
      raf = requestAnimationFrame(loop);
      const dt = last ? clamp(ts - last, 8, 60) : 16.667;
      last = ts;
      sync(dt, false);
    }

    function start() {
      if (reduce || running) return;
      running = true;
      measure();
      raf = requestAnimationFrame(loop);
    }

    let rt = null;
    function onResize() {
      clearTimeout(rt);
      rt = setTimeout(function () {
        measure();
        warpW = warpH = 0;
      }, 120);
    }

    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.addEventListener('load', measure);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure).catch(function () {});

    /* 胶片格导航 */
    ticks.forEach(function (t) {
      t.addEventListener('click', function () {
        exitPlayback();
        const i = Number(t.dataset.jump);
        const target = frames[i].__center;
        const p = (target - ctx.pathA) / (ctx.pathB - ctx.pathA);
        window.scrollTo({
          top: ctx.reelTop + p * ctx.maxScroll,
          behavior: reduce ? 'auto' : 'smooth'
        });
      });
    });

    /* ---------------- 自动放映：逐格过片，首格先停住 ---------------- */
    const FIRST_HOLD = 3200;   /* 第一格读图停留（毫秒） */
    const DWELL = 2600;        /* 其余每格停留 */
    const MOVE = 1500;         /* 过片时长，缓入缓出 */
    const startBtn = $('#startBtn');
    const startTxt = $('#startTxt');
    const playBtn = $('#playBtn');
    const playTxt = $('#playTxt');
    let autoOn = false, autoDone = false, autoIdx = -1, autoTimer = null, autoRaf = 0;

    /* 放映背景：当前照片的低清放大 + CSS 虚化（两层交叉淡入） */
    const bgBox = $('#stageBg');
    const bgLayers = [$('#stageBgA'), $('#stageBgB')];
    let bgCur = 0, bgIndex = -1;

    function bgShow(i) {
      if (!bgBox || !bgLayers[0] || !bgLayers[1] || i === bgIndex) return;
      bgIndex = i;
      const next = bgLayers[1 - bgCur];
      next.style.backgroundImage = 'url("assets/img/' + PHOTOS[i].base + '-240.jpg")';
      next.classList.add('is-on');
      bgLayers[bgCur].classList.remove('is-on');
      bgCur = 1 - bgCur;
      bgBox.classList.add('is-on');
    }

    function bgHide() {
      bgIndex = -1;
      if (bgBox) bgBox.classList.remove('is-on');
    }

    const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

    function scrollTopFor(i) {
      const p = (frames[i].__center - ctx.pathA) / Math.max(1, ctx.pathB - ctx.pathA);
      return ctx.reelTop + clamp(p, 0, 1) * ctx.maxScroll;
    }

    function nearestFrame() {
      let best = 0, bd = Infinity;
      for (let i = 0; i < frames.length; i++) {
        const d = Math.abs(frames[i].__center - ctx.pos);
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    }

    function syncPlayUI() {
      if (playBtn) {
        playBtn.hidden = autoIdx < 0;
        playBtn.classList.toggle('is-on', autoOn);
        playBtn.setAttribute('aria-pressed', autoOn ? 'true' : 'false');
      }
      const label = autoOn ? '暂停放映' : autoDone ? '重新放映' : '继续放映';
      if (playTxt) playTxt.textContent = label;
      if (startTxt) startTxt.textContent = autoOn ? '暂停放映' : autoDone ? '重新放映' : '开始放映';
    }

    function stopAuto() {
      if (!autoOn) return;
      autoOn = false;
      if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
      if (autoRaf) { cancelAnimationFrame(autoRaf); autoRaf = 0; }
      syncPlayUI();
    }

    function tweenTo(i, done) {
      const from = window.scrollY;
      const to = scrollTopFor(i);
      const d = to - from;
      if (Math.abs(d) < 2) { done(); return; }
      const t0 = performance.now();
      function step(now) {
        if (!autoOn) return;
        const k = clamp((now - t0) / MOVE, 0, 1);
        window.scrollTo(0, from + d * easeInOut(k));
        if (k < 1) autoRaf = requestAnimationFrame(step);
        else { autoRaf = 0; done(); }
      }
      autoRaf = requestAnimationFrame(step);
    }

    function stepTo(i) {
      if (!autoOn) return;
      if (i >= frames.length) {
        autoOn = false;
        autoDone = true;
        autoIdx = frames.length - 1;
        syncPlayUI();
        return;
      }
      autoIdx = i;
      bgShow(i);
      tweenTo(i, function () {
        if (!autoOn) return;
        autoTimer = setTimeout(function () {
          if (!autoOn) return;
          stepTo(i + 1);
        }, i === 0 ? FIRST_HOLD : DWELL);
      });
    }

    function playFrom(i) {
      if (autoOn || reduce) return;
      autoOn = true;
      autoDone = false;
      autoIdx = i;
      syncPlayUI();
      bgShow(i);
      stepTo(i);
    }

    function togglePlay() {
      if (reduce) {
        if (frames[0]) frames[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
      if (autoOn) { stopAuto(); return; }
      playFrom(autoDone ? 0 : nearestFrame());
    }

    if (startBtn) startBtn.addEventListener('click', togglePlay);
    if (playBtn) playBtn.addEventListener('click', togglePlay);

    /* 用户一动手就让出控制权：暂停在当前格并退出虚化背景 */
    function exitPlayback() {
      stopAuto();
      bgHide();
    }
    window.addEventListener('wheel', function () { exitPlayback(); }, { passive: true });
    window.addEventListener('touchstart', function (e) {
      if (e.target && e.target.closest && e.target.closest('.hud, .rail')) return;
      exitPlayback();
    }, { passive: true });
    window.addEventListener('keydown', function (e) {
      if (['ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', ' '].indexOf(e.key) < 0) return;
      exitPlayback();
    });

    /* 顶部/末尾的胶片格被点到也不会误触 */
    frames.forEach(function (f) {
      f.addEventListener('focus', function () {
        if (reduce) return;
        const r = f.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        if (cx < 8 || cx > window.innerWidth - 8) {
          const p = (f.__center - ctx.pathA) / (ctx.pathB - ctx.pathA);
          window.scrollTo({ top: ctx.reelTop + p * ctx.maxScroll, behavior: 'auto' });
        }
      });
    });

    /* 手机：横向拖拽 = 拖胶片（同时挡掉浏览器横向手势） */
    (function enableDrag() {
      const vp = $('#viewport');
      if (!vp) return;
      let st = null;
      vp.addEventListener('pointerdown', function (e) {
        if (document.body.classList.contains('is-lb')) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        st = { id: e.pointerId, x: e.clientX, y: e.clientY, sy: window.scrollY, on: false };
      }, { passive: true });
      vp.addEventListener('pointermove', function (e) {
        if (!st || e.pointerId !== st.id) return;
        const dx = e.clientX - st.x, dy = e.clientY - st.y;
        if (!st.on) {
          if (Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(dy) * 1.15) {
            st.on = true;
            dragMoved = true;
            try { vp.setPointerCapture(e.pointerId); } catch (err) {}
          } else if (Math.abs(dy) > 14) {
            st = null;
            return;
          }
        }
        if (st.on) {
          const max = document.documentElement.scrollHeight - window.innerHeight;
          window.scrollTo(0, clamp(st.sy - dx * 1.15, 0, max));
        }
      }, { passive: true });
      function end(e) {
        if (!st || e.pointerId !== st.id) return;
        st = null;
        setTimeout(function () { dragMoved = false; }, 480);
      }
      ['pointerup', 'pointercancel'].forEach(function (t) {
        vp.addEventListener(t, end, { passive: true });
      });
    })();

    function degrade() {
      ctx.lite = true;
      root.classList.add('is-2d');
      hideWarp();
      sync(0, true);
    }

    if (reduce) {
      ctx.pos = ctx.target = ctx.pathA;
      setText(1);
    }

    return {
      start: start,
      measure: measure,
      degrade: degrade,
      mode: function () { return ctx.lite ? '2d' : 'film'; },
      play: togglePlay,
      playing: function () { return autoOn; },
      autoIndex: function () { return autoIdx; },
      bg: function () { return { on: !!bgBox && bgBox.classList.contains('is-on'), idx: bgIndex }; },
      state: function () {
        return {
          progress: progress(),
          shown: ctx.shown,
          index: ctx.idx,
          dev: frames[ctx.idx] ? Number(frames[ctx.idx].style.getPropertyValue('--dev')) : 0,
          transform: strip.style.transform,
          warp: !!warp && Number(warp.style.opacity) > 0.01,
          height: reel.offsetHeight
        };
      }
    };
  }

  /* ---------------- 背景音乐（WebAudio 实时合成，默认关） ---------------- */
  function createSound() {
    const btn = $('#soundBtn');
    const txt = $('#soundTxt');
    if (!btn) return { toggle: function () {}, isOn: function () { return false; } };

    const AC = window.AudioContext || window.webkitAudioContext;
    const LEVEL = 0.5;
    const BPM = 66;
    const STEP = 60 / BPM / 2;          /* 八分音符 */
    const BAR = STEP * 8;
    /* D 大调五声：D E F# A B；四小节和弦循环（原创进行，非游戏原曲） */
    const CHORDS = [
      [50, 57, 62, 64, 69],   /* D  add9 */
      [47, 54, 57, 62, 66],   /* Bm7     */
      [43, 50, 55, 57, 62],   /* Gmaj9   */
      [45, 52, 57, 59, 64]    /* Asus2   */
    ];

    let ctx = null, master = null, dry = null, wet = null, padBus = null;
    let built = false, on = false, timer = null, nextTime = 0, step = 0, bar = 0;
    let padVoices = [];

    const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
    const lowCpu = () => root.classList.contains('is-lite') || root.classList.contains('is-2d');

    function build() {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 5200;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -22;
      comp.ratio.value = 3;
      master.connect(lp).connect(comp).connect(ctx.destination);

      dry = ctx.createGain();
      dry.gain.value = 0.85;
      dry.connect(master);

      if (lowCpu()) {
        wet = null;
      } else {
        /* 生成一段 3.2s 的混响脉冲，不用任何音频文件 */
        const len = Math.floor(ctx.sampleRate * 3.2);
        const ir = ctx.createBuffer(2, len, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const d = ir.getChannelData(ch);
          for (let i = 0; i < len; i++) {
            d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.4);
          }
        }
        const conv = ctx.createConvolver();
        conv.buffer = ir;
        wet = ctx.createGain();
        wet.gain.value = 0.5;
        conv.connect(wet).connect(master);
        wet.__in = conv;
      }

      padBus = ctx.createGain();
      padBus.gain.value = 0.55;
      padBus.connect(dry);
      if (wet) padBus.connect(wet.__in || wet);

      built = true;
    }

    function send(node) {
      node.connect(dry);
      if (wet) node.connect(wet.__in || wet);
    }

    /* 空灵钢琴音色：正弦基频 + 两层泛音，快起音、长衰减 */
    function pluck(freq, at, vel) {
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, at);
      env.gain.linearRampToValueAtTime(vel, at + 0.014);
      env.gain.exponentialRampToValueAtTime(0.0001, at + 2.5);

      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.setValueAtTime(3000, at);
      tone.frequency.exponentialRampToValueAtTime(1100, at + 1.8);
      tone.Q.value = 0.4;

      [[1, 1], [2, 0.3], [3, 0.1]].forEach(function (h) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = freq * h[0];
        const g = ctx.createGain();
        g.gain.value = h[1];
        o.connect(g).connect(tone);
        o.start(at);
        o.stop(at + 2.7);
      });

      tone.connect(env);
      send(env);
    }

    /* 暖 pad：每个和弦长音，交叉淡入淡出 */
    function pad(index, at, dur) {
      const notes = CHORDS[index];
      const list = lowCpu() ? notes.slice(1, 3) : notes.slice(1);
      list.forEach(function (m, i) {
        const o = ctx.createOscillator();
        o.type = i % 2 ? 'triangle' : 'sine';
        o.frequency.value = hz(m) * (1 + (i - 1) * 0.0016);
        const g = ctx.createGain();
        const peak = 0.055 / (1 + i * 0.45);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(peak, at + 1.3);
        g.gain.setValueAtTime(peak, at + dur - 1.4);
        g.gain.linearRampToValueAtTime(0.0001, at + dur);
        o.connect(g);
        g.connect(padBus);
        o.start(at);
        o.stop(at + dur + 0.1);
        padVoices.push(o);
        if (padVoices.length > 40) padVoices = padVoices.slice(-20);
      });
    }

    function schedule() {
      if (!on || !ctx || document.hidden) return;
      const ahead = ctx.currentTime + 0.9;
      let guard = 0;
      while (nextTime < ahead && guard++ < 24) {
        const chord = CHORDS[bar % CHORDS.length];
        if (step % 8 === 0) pad(bar % CHORDS.length, nextTime, BAR + 1.3);

        /* 五声音阶琶音：上行、留白、偶尔落在高八度 */
        const density = lowCpu() ? 0.5 : 0.72;
        if (Math.random() < density) {
          const oct = [0, 0, 12, 12, 0, 12, 0, 12][step % 8];
          const pick = chord[1 + Math.floor(Math.random() * (chord.length - 1))] + oct;
          pluck(hz(pick), nextTime + (Math.random() - 0.5) * 0.014, 0.1 + Math.random() * 0.07);
        }
        nextTime += STEP;
        step++;
        if (step % 8 === 0) bar++;
      }
    }

    function stopPad() {
      padVoices.forEach(function (o) {
        try { o.stop(); } catch (e) {}
      });
      padVoices = [];
    }

    function fade(to, sec) {
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(master.gain.value, t);
      master.gain.linearRampToValueAtTime(to, t + sec);
    }

    function toggle() {
      try {
        if (!built) build();
        if (ctx.state === 'suspended') ctx.resume();
        on = !on;

        if (on) {
          step = 0;
          bar = 0;
          nextTime = ctx.currentTime + 0.25;
          pad(0, nextTime, BAR + 1.3);
          step = 1;
          schedule();
          if (!timer) timer = setInterval(schedule, 240);
          fade(LEVEL, 2.6);
        } else {
          fade(0, 1.5);
          setTimeout(stopPad, 1800);
          if (timer) { clearInterval(timer); timer = null; }
        }

        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        txt.textContent = on ? '背景音乐 开' : '背景音乐 关';
      } catch (err) {
        txt.textContent = '音乐不可用';
      }
    }

    /* 切后台自动静音，回来自动恢复 */
    document.addEventListener('visibilitychange', function () {
      if (!ctx || !on) return;
      if (document.hidden) {
        fade(0, 0.25);
        setTimeout(function () {
          if (document.hidden && ctx && ctx.state === 'running') ctx.suspend();
        }, 350);
      } else {
        if (ctx.state === 'suspended') ctx.resume();
        nextTime = Math.max(nextTime, ctx.currentTime + 0.15);
        fade(LEVEL, 1.4);
        schedule();
        if (!timer) timer = setInterval(schedule, 240);
      }
    });

    btn.addEventListener('click', toggle);
    return {
      toggle: toggle,
      isOn: function () { return on; },
      state: function () { return ctx ? ctx.state : 'none'; },
      gain: function () { return master ? master.gain.value : 0; }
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

    let idx = 0;
    let isOpen = false;
    let busy = false;
    let lastFocus = null;
    let drag = null;
    let moved = false;

    function originImg(i) {
      return $('.frame[data-index="' + i + '"] img') || $('.sheet__cell[data-index="' + i + '"] img');
    }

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

    async function open(i, thumb) {
      if (isOpen) return;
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

      const thumb = originImg(idx);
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

    document.addEventListener('click', function (e) {
      if (dragMoved) { dragMoved = false; return; }
      if (e.target.closest('.lb')) return;
      const el = e.target.closest('.frame, .sheet__cell');
      if (!el || !el.dataset.index) return;
      open(Number(el.dataset.index), $('img', el));
    });

    document.addEventListener('keydown', function (e) {
      if (!isOpen) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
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

  /* ---------------- 双角色小剧场（8 种动作循环） ---------------- */
  let dragMoved = false;
  const theater = createTheater();

  function createTheater() {
    const stage = $('#toonStage');
    if (!stage) {
      return { start: function () {}, stop: function () {}, scene: function () { return 0; } };
    }
    const DUR = [2600, 2800, 5600, 3400, 3400, 3000, 3800, 4600];
    /* 台词归属：谁说话，气泡就锚在谁头顶 */
    const LINES = [
      { who: 'crab', t: '夹你！咔咔~', at: 'claw' },
      { who: 'kid', t: '呀！' },
      { who: 'crab', t: '对不起嘛…' },
      { who: 'crab', t: '给你～' },
      { who: 'kid', t: '好看！' },
      { who: 'crab', t: '嘿咻～' },
      { who: 'kid', t: 'z z' },
      { who: 'kid', t: '点亮啦～' }
    ];
    const says = {
      crab: $('.toon-say--crab', stage),
      kid: $('.toon-say--kid', stage),
      both: $('.toon-say--both', stage)
    };
    const toons = { crab: $('.crab-root', stage), kid: $('.kid-root', stage) };
    let i = 0, timer = null, running = false, sayRaf = 0, sayOn = null, sayAt = null, sayDelay = 0;

    function placeSay(el, ax, ay) {
      const sr = stage.getBoundingClientRect();
      const w = el.offsetWidth, h = el.offsetHeight;
      let x = ax - sr.left - w / 2;
      x = clamp(x, 4 - sr.left, document.documentElement.clientWidth - 6 - sr.left - w);
      el.style.setProperty('--bx', x.toFixed(1) + 'px');
      el.style.setProperty('--by', (ay - sr.top - h - 12).toFixed(1) + 'px');
      el.style.setProperty('--tail', (ax - sr.left - x).toFixed(1) + 'px');
    }

    function followSay() {
      const el = sayOn && says[sayOn];
      if (!el || !toons.crab || !toons.kid) return;
      const cr = toons.crab.getBoundingClientRect();
      const kr = toons.kid.getBoundingClientRect();
      if (sayAt === 'claw') {
        const claw = document.querySelector('.claw--r');
        if (claw) {
          const cw = claw.getBoundingClientRect();
          placeSay(el, cw.right - 20, cw.top + cw.height * .5 + 10);
          sayRaf = requestAnimationFrame(followSay);
          return;
        }
      }
      if (sayOn === 'crab') placeSay(el, cr.left + cr.width / 2, cr.top + cr.height * .04);
      else if (sayOn === 'kid') placeSay(el, kr.left + kr.width / 2, kr.top + kr.height * .04);
      else placeSay(el, (cr.left + cr.width / 2 + kr.left + kr.width / 2) / 2, Math.min(cr.top, kr.top) + kr.height * .04);
      sayRaf = requestAnimationFrame(followSay);
    }

    function showLine(n) {
      const L = LINES[n] || LINES[0];
      Object.keys(says).forEach(function (k) { if (says[k]) says[k].classList.remove('is-on'); });
      if (sayRaf) { cancelAnimationFrame(sayRaf); sayRaf = 0; }
      sayOn = L.who;
      sayAt = L.at || null;
      const el = says[sayOn];
      if (!el) return;
      el.textContent = L.t;
      if (sayDelay) { clearTimeout(sayDelay); sayDelay = 0; }
      if (n === 2) {
        /* 第三幕：等螃蟹急停道歉后再说话 */
        sayDelay = setTimeout(function () { el.classList.add('is-on'); }, 3000);
        followSay();
        return;
      }
      if (n === 7) {
        /* 第八幕：等烛火点亮后再说话 */
        sayDelay = setTimeout(function () { el.classList.add('is-on'); }, 2300);
        followSay();
        return;
      }
      el.classList.add('is-on');
      followSay();
    }

    function hideLine() {
      if (sayDelay) { clearTimeout(sayDelay); sayDelay = 0; }
      Object.keys(says).forEach(function (k) { if (says[k]) says[k].classList.remove('is-on'); });
      if (sayRaf) { cancelAnimationFrame(sayRaf); sayRaf = 0; }
      sayOn = null;
      sayAt = null;
    }

    function tick() {
      stage.setAttribute('data-scene', String(i + 1));
      showLine(i);
      timer = setTimeout(function () {
        i = (i + 1) % DUR.length;
        tick();
      }, DUR[i]);
    }

    function start() {
      if (reduce || running) return;
      running = true;
      i = 0;
      tick();
    }

    function stop() {
      running = false;
      if (timer) { clearTimeout(timer); timer = null; }
      stage.removeAttribute('data-scene');
      hideLine();
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stop();
      else start();
    });

    start();
    return {
      start: start,
      stop: stop,
      scene: function () { return i + 1; },
      line: function () { return sayOn; },
      total: DUR.length
    };
  }

  /* ---------------- 组装 ---------------- */
  const reel = createReel();
  const lb = createLightbox();
  const sound = createSound();

  if (reduce) {
    if (root.classList.contains('is-static')) {
      const mb = $('#motionBtn');
      if (mb) {
        mb.hidden = false;
        mb.addEventListener('click', function () {
          const u = new URL(location.href);
          u.searchParams.set('motion', 'on');
          location.href = u.href;
        });
      }
    }
  } else if (perf === '2d') {
    reel.degrade();
    reel.start();
  } else {
    reel.start();
  }

  /* 单一主循环：掉帧自动降级（关液化/景深，保显影与手势） */
  let auto = perf !== 'off' && perf !== '2d';
  let frames = 0, secStart = 0, slow = 0;

  function tick(ts) {
    requestAnimationFrame(tick);
    if (reduce) return;
    if (document.hidden) return;
    if (!auto) return;

    frames++;
    if (!secStart) secStart = ts;
    if (ts - secStart > 1000) {
      const fps = frames * 1000 / (ts - secStart);
      frames = 0;
      secStart = ts;
      if (ts > 2600) {
        if (fps < 44) slow++; else slow = 0;
        if (slow >= 2) {
          reel.degrade();
          auto = false;
        }
      }
    }
  }
  if (!reduce) requestAnimationFrame(tick);

  /* 调试与自动化接口 */
  window.__toon = theater;
  window.__photoWall = lb;
  window.__reel = {
    state: reel.state,
    mode: reel.mode,
    degrade: reel.degrade,
    measure: reel.measure,
    play: reel.play,
    playing: reel.playing,
    autoIndex: reel.autoIndex,
    bg: reel.bg
  };
  window.__sound = sound;
})();
