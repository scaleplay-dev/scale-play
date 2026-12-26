/* VT-26: self-contained 360-degree equirectangular panorama viewer (WebGL1, Canvas 2D fallback).
   No external libraries. Mounted only while VN Mode UI is hidden on a 360 scene. */
(function () {
  'use strict';
  const DEFAULT_FOV = 68, MIN_FOV = 42, MAX_FOV = 98;
  const MIN_PITCH = -58, MAX_PITCH = 62;
  const PANO_NAME_RE = /(_360_|test_360_|pano360|_pano\.)/i;

  let S = null; // active viewer state

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const wrapYaw = (y) => { y = ((y + 180) % 360 + 360) % 360 - 180; return y; };
  const rad = (d) => d * Math.PI / 180;

  function pathOf(url) {
    try { return new URL(String(url || ''), location.href).pathname; } catch { return String(url || '').split(/[?#]/)[0]; }
  }

  function isPanoImage(imgEl, url, meta) {
    if (meta && meta.pano360 === true) return true;
    const name = pathOf(url || (imgEl && (imgEl.currentSrc || imgEl.src)) || '');
    if (PANO_NAME_RE.test(decodeURIComponent(name))) return true;
    if (imgEl && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
      return imgEl.naturalWidth / imgEl.naturalHeight >= 1.85;
    }
    return false;
  }

  // Async check: also loads the image to test its aspect ratio when name/meta don't decide it.
  function detectPano(url, meta) {
    if (!url) return Promise.resolve(false);
    if (isPanoImage(null, url, meta)) return Promise.resolve(true);
    return new Promise((resolve) => {
      const im = new Image();
      im.onload = () => resolve(isPanoImage(im, url, meta));
      im.onerror = () => resolve(false);
      im.src = url;
    });
  }

  const VS = 'attribute vec2 aPos; varying vec2 vUv; void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }';
  const FS = [
    'precision highp float;',
    'varying vec2 vUv;',
    'uniform sampler2D uTex;',
    'uniform float uYaw; uniform float uPitch; uniform float uFov; uniform float uAspect;',
    'const float PI = 3.141592653589793;',
    'void main(){',
    '  vec2 ndc = vUv * 2.0 - 1.0;',
    '  float t = tan(uFov * 0.5);',
    '  vec3 d = normalize(vec3(ndc.x * uAspect * t, ndc.y * t, -1.0));',
    '  float cp = cos(uPitch), sp = sin(uPitch);',
    '  d = vec3(d.x, d.y * cp - d.z * sp, d.y * sp + d.z * cp);',
    '  float cy = cos(uYaw), sy = sin(uYaw);',
    '  d = vec3(d.x * cy - d.z * sy, d.y, d.x * sy + d.z * cy);',
    '  float lon = atan(d.x, -d.z);',
    '  float lat = asin(clamp(d.y, -1.0, 1.0));',
    '  vec2 uv = vec2(0.5 + lon / (2.0 * PI), 0.5 - lat / PI);',
    '  gl_FragColor = texture2D(uTex, uv);',
    '}',
  ].join('\n');

  function compile(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { gl.deleteShader(sh); return null; }
    return sh;
  }

  function initGL(canvas) {
    let gl = null;
    try { gl = canvas.getContext('webgl', { antialias: true, alpha: false, preserveDrawingBuffer: true }) || canvas.getContext('experimental-webgl', { preserveDrawingBuffer: true }); } catch { gl = null; }
    if (!gl) return null;
    const vs = compile(gl, gl.VERTEX_SHADER, VS), fs = compile(gl, gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([20, 16, 32, 255]));
    return {
      gl, prog, tex, buf,
      u: {
        yaw: gl.getUniformLocation(prog, 'uYaw'), pitch: gl.getUniformLocation(prog, 'uPitch'),
        fov: gl.getUniformLocation(prog, 'uFov'), aspect: gl.getUniformLocation(prog, 'uAspect'),
      },
    };
  }

  function resize() {
    if (!S) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(S.overlay.clientWidth * dpr));
    const h = Math.max(1, Math.round(S.overlay.clientHeight * dpr));
    if (S.canvas.width !== w || S.canvas.height !== h) { S.canvas.width = w; S.canvas.height = h; S.dirty = true; }
  }

  function draw() {
    if (!S) return;
    resize();
    const W = S.canvas.width, H = S.canvas.height;
    if (S.glr) {
      const { gl, u } = S.glr;
      gl.viewport(0, 0, W, H);
      gl.useProgram(S.glr.prog);
      gl.uniform1f(u.yaw, rad(S.yaw));
      gl.uniform1f(u.pitch, rad(S.pitch));
      gl.uniform1f(u.fov, rad(S.fov));
      gl.uniform1f(u.aspect, W / H);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else if (S.ctx2d) {
      // Fallback: flat horizontal pan of the equirectangular strip (no spherical projection).
      const ctx = S.ctx2d, img = S.img;
      ctx.fillStyle = '#141020'; ctx.fillRect(0, 0, W, H);
      if (img && img.naturalWidth) {
        const iw = img.naturalWidth, ih = img.naturalHeight;
        const vfov = S.fov, hfov = Math.min(170, vfov * (W / H));
        const sw = iw * hfov / 360, sh = Math.min(ih, ih * vfov / 180);
        const cx = iw * (0.5 + S.yaw / 360);
        const sy = clamp(ih * (0.5 - S.pitch / 180) - sh / 2, 0, ih - sh);
        for (let x0 = cx - sw / 2; x0 < cx + sw / 2 + iw; ) {
          const srcX = ((x0 % iw) + iw) % iw;
          const take = Math.min(iw - srcX, cx + sw / 2 - x0);
          if (take <= 0) break;
          ctx.drawImage(img, srcX, sy, take, sh, (x0 - (cx - sw / 2)) / sw * W, 0, take / sw * W + 1, H);
          x0 += take;
        }
      }
    }
  }

  function tick() {
    if (!S) return;
    S.raf = 0;
    // Keyboard hold panning
    const k = S.keys;
    const speed = 1.1 * (S.fov / DEFAULT_FOV);
    let moving = false;
    if (k.left) { S.yawT -= speed; moving = true; }
    if (k.right) { S.yawT += speed; moving = true; }
    if (k.up) { S.pitchT += speed * 0.8; moving = true; }
    if (k.down) { S.pitchT -= speed * 0.8; moving = true; }
    S.pitchT = clamp(S.pitchT, MIN_PITCH, MAX_PITCH);
    // Smooth damping toward targets
    const ease = 0.22;
    const dy = S.yawT - S.yaw, dp = S.pitchT - S.pitch, df = S.fovT - S.fov;
    if (Math.abs(dy) > 0.01) { S.yaw += dy * ease; S.dirty = true; } else if (dy) { S.yaw = S.yawT; S.dirty = true; }
    if (Math.abs(dp) > 0.01) { S.pitch += dp * ease; S.dirty = true; } else if (dp) { S.pitch = S.pitchT; S.dirty = true; }
    if (Math.abs(df) > 0.01) { S.fov += df * ease; S.dirty = true; } else if (df) { S.fov = S.fovT; S.dirty = true; }
    if (S.yaw > 540 || S.yaw < -540) { const s = Math.round(S.yaw / 360) * 360; S.yaw -= s; S.yawT -= s; }
    if (S.dirty) { S.dirty = false; draw(); updateFovLabel(); }
    if (moving || Math.abs(S.yawT - S.yaw) > 0.005 || Math.abs(S.pitchT - S.pitch) > 0.005 || Math.abs(S.fovT - S.fov) > 0.005) schedule();
  }
  function schedule() { if (S && !S.raf) S.raf = requestAnimationFrame(tick); }

  function updateFovLabel() {
    if (S && S.fovLabel) S.fovLabel.textContent = Math.round(S.fov) + '°';
  }

  function zoomBy(delta) { if (!S) return; S.fovT = clamp(S.fovT + delta, MIN_FOV, MAX_FOV); schedule(); }

  function resetView() {
    if (!S) return;
    S.yawT = 0; S.pitchT = 0; S.fovT = DEFAULT_FOV;
    // keep yaw continuous: rotate back the short way
    S.yawT = S.yaw + wrapYaw(-S.yaw);
    schedule();
  }

  function onPointerDown(e) {
    if (!S || e.button > 0) return;
    if (e.target.closest && e.target.closest('.vn-pano-hud')) return;
    S.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    try { S.canvas.setPointerCapture(e.pointerId); } catch {}
    S.overlay.classList.add('is-dragging');
    e.preventDefault();
  }
  function onPointerMove(e) {
    if (!S || !S.drag || e.pointerId !== S.drag.id) return;
    const dx = e.clientX - S.drag.x, dy = e.clientY - S.drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) S.drag.moved = true;
    S.drag.x = e.clientX; S.drag.y = e.clientY;
    const rect = S.overlay.getBoundingClientRect();
    const degPerPx = S.fov / Math.max(1, rect.height);
    S.yawT -= dx * degPerPx; S.yaw -= dx * degPerPx;
    S.pitchT = clamp(S.pitchT + dy * degPerPx, MIN_PITCH, MAX_PITCH); S.pitch = clamp(S.pitch + dy * degPerPx, MIN_PITCH, MAX_PITCH);
    S.dirty = true;
    schedule();
  }
  function onPointerUp(e) {
    if (!S || !S.drag || (e.pointerId != null && e.pointerId !== S.drag.id)) return;
    try { S.canvas.releasePointerCapture(S.drag.id); } catch {}
    S.drag = null;
    S.overlay.classList.remove('is-dragging');
  }
  function onWheel(e) {
    if (!S) return;
    e.preventDefault();
    const d = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    zoomBy(d * 0.04);
  }

  const KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  };
  function typingTarget(t) {
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  }
  function onKeyDown(e) {
    if (!S || typingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (S.opts.isBlocked && S.opts.isBlocked()) return;
    const dir = KEYMAP[e.code];
    if (dir) { S.keys[dir] = true; schedule(); }
    else if (e.key === 'r' || e.key === 'R') resetView();
    else if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') zoomBy(-6);
    else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') zoomBy(6);
    else return;
    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }
  function onKeyUp(e) {
    if (!S) return;
    const dir = KEYMAP[e.code];
    if (dir) { S.keys[dir] = false; schedule(); }
  }
  function onBlur() { if (S) S.keys = {}; }

  function button(label, title, fn, cls) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'vn-pano-btn' + (cls ? ' ' + cls : '');
    b.textContent = label;
    b.title = title;
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
    return b;
  }

  function buildHud(opts) {
    const hud = document.createElement('div');
    hud.className = 'vn-pano-hud';
    hud.setAttribute('role', 'toolbar');
    hud.setAttribute('aria-label', '360 degree camera controls');
    const hint = document.createElement('span');
    hint.className = 'vn-pano-hint';
    hint.textContent = '360° · Drag to look · Scroll to zoom';
    const fovLabel = document.createElement('span');
    fovLabel.className = 'vn-pano-fov';
    fovLabel.title = 'Current field of view';
    hud.append(
      hint,
      button('−', 'Zoom out (+ wider view)', () => zoomBy(6)),
      fovLabel,
      button('+', 'Zoom in (− less distortion)', () => zoomBy(-6)),
      button('Reset (R)', 'Recenter view (R)', () => resetView()),
    );
    if (typeof opts.onShowUi === 'function') {
      hud.append(button('👁️ Show UI (H)', 'Show UI (H / Esc)', () => opts.onShowUi(), 'vn-pano-showui'));
    }
    ['pointerdown', 'click', 'wheel'].forEach((t) => hud.addEventListener(t, (e) => e.stopPropagation()));
    return { hud, fovLabel };
  }

  function mount(container, imageUrl, opts) {
    opts = opts || {};
    if (!container || !imageUrl) return false;
    if (S && S.container === container && S.url === imageUrl) return true;
    unmount();
    const overlay = document.createElement('div');
    overlay.className = 'vn-pano-overlay';
    overlay.dataset.url = imageUrl;
    const canvas = document.createElement('canvas');
    canvas.className = 'vn-pano-canvas';
    overlay.appendChild(canvas);
    const { hud, fovLabel } = buildHud(opts);
    overlay.appendChild(hud);
    container.appendChild(overlay);

    S = {
      container, overlay, canvas, url: imageUrl, opts, hud, fovLabel,
      yaw: 0, pitch: 0, fov: DEFAULT_FOV, yawT: 0, pitchT: 0, fovT: DEFAULT_FOV,
      keys: {}, drag: null, raf: 0, dirty: true, glr: null, ctx2d: null, img: null, listeners: [],
    };
    S.glr = initGL(canvas);
    if (!S.glr) { S.ctx2d = canvas.getContext('2d'); S.mode = '2d'; } else S.mode = 'webgl';
    overlay.dataset.mode = S.mode;

    const on = (target, type, fn, o) => { target.addEventListener(type, fn, o); S.listeners.push([target, type, fn, o]); };
    on(canvas, 'pointerdown', onPointerDown);
    on(canvas, 'pointermove', onPointerMove);
    on(canvas, 'pointerup', onPointerUp);
    on(canvas, 'pointercancel', onPointerUp);
    on(overlay, 'wheel', onWheel, { passive: false });
    on(overlay, 'click', (e) => e.stopPropagation());
    on(window, 'keydown', onKeyDown, true);
    on(window, 'keyup', onKeyUp, true);
    on(window, 'blur', onBlur);
    on(window, 'resize', () => { if (S) { S.dirty = true; schedule(); } });
    if (window.ResizeObserver) {
      S.ro = new ResizeObserver(() => { if (S) { S.dirty = true; schedule(); } });
      S.ro.observe(overlay);
    }

    const state = S;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (S !== state) return;
      S.img = img;
      S.loaded = true;
      if (S.glr) {
        const gl = S.glr.gl;
        gl.bindTexture(gl.TEXTURE_2D, S.glr.tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); } catch (err) { console.warn('[pano360] texture upload failed', err); }
      }
      S.dirty = true;
      schedule();
      if (typeof opts.onLoad === 'function') opts.onLoad();
    };
    img.onerror = () => { if (S === state && typeof opts.onError === 'function') opts.onError(); };
    img.src = imageUrl;
    S.imgEl = img;
    container.classList.add('vn-pano-active');
    schedule();
    return true;
  }

  function unmount() {
    if (!S) return;
    const s = S;
    S = null;
    if (s.raf) cancelAnimationFrame(s.raf);
    for (const [t, type, fn, o] of s.listeners) t.removeEventListener(type, fn, o);
    if (s.ro) s.ro.disconnect();
    if (s.imgEl) { s.imgEl.onload = null; s.imgEl.onerror = null; }
    if (s.glr) {
      const gl = s.glr.gl;
      try {
        gl.deleteTexture(s.glr.tex);
        gl.deleteBuffer(s.glr.buf);
        gl.deleteProgram(s.glr.prog);
        const lose = gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
      } catch {}
    }
    s.canvas.width = 0; s.canvas.height = 0;
    s.overlay.remove();
    s.container.classList.remove('vn-pano-active');
  }

  function getState() {
    if (!S) return null;
    return { yaw: S.yaw, pitch: S.pitch, fov: S.fov, yawTarget: S.yawT, pitchTarget: S.pitchT, fovTarget: S.fovT, mode: S.mode, url: S.url, loaded: !!S.loaded };
  }

  // Sample rendered pixels (verification / debugging).
  function samplePixels() {
    if (!S) return null;
    draw();
    const W = S.canvas.width, H = S.canvas.height;
    const pts = [[0.5, 0.5], [0.2, 0.3], [0.8, 0.3], [0.25, 0.75], [0.75, 0.75], [0.5, 0.15], [0.5, 0.85]];
    const out = [];
    if (S.glr) {
      const px = new Uint8Array(4);
      for (const [x, y] of pts) { S.glr.gl.readPixels(Math.floor(x * W), Math.floor((1 - y) * H), 1, 1, S.glr.gl.RGBA, S.glr.gl.UNSIGNED_BYTE, px); out.push([px[0], px[1], px[2]]); }
    } else if (S.ctx2d) {
      for (const [x, y] of pts) { const d = S.ctx2d.getImageData(Math.floor(x * W), Math.floor(y * H), 1, 1).data; out.push([d[0], d[1], d[2]]); }
    }
    return { width: W, height: H, samples: out };
  }

  window.VnPano360 = {
    mount, unmount, resetView,
    isActive: () => !!S,
    isPanoImage, detectPano,
    getState, samplePixels, zoomBy,
    DEFAULT_FOV, MIN_FOV, MAX_FOV,
  };
})();
