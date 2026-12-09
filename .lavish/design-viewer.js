// Tropos design viewer. The factory copies this file next to design.html and plan.html.
// Never edit the copies.
//
// <ds-screens> holds the mockup artboards:
//   <section class="ds-artboard" data-screen="S-1" data-name="Today" data-state="default" data-route="/">
// The viewer shows them as a board (every screen and state side by side) or as a
// click-through prototype ([data-goto="S-2"] or [data-goto="S-2:error"] links), at a
// chosen viewport and theme. Each artboard is the product's app root, so its product
// CSS uses `@container app (min-width: ...)` and responds to the viewport chosen here.
//
// <ds-tokens> is filled from the <style id="design-tokens"> block, so the token panel
// always shows the tokens the build copies.
//
// ?ds-shot=S-1:default&ds-vp=mobile&ds-theme=light renders one artboard alone for
// checks/design-shots.mjs, then sets <html data-ds-ready>.
//
// Native look on phones: the iPhone (393) and Pixel (412) viewports draw each artboard
// inside a device frame (status bar, Dynamic Island or punch-hole camera, home indicator
// or gesture bar). An artboard with data-platform="ios" or "android" is a platform
// variant; its state is "ios" or "android" for the default, or "ios-<state>" and
// "android-<state>" for other states. The Platform switch filters the board and, in the
// Prototype, opens the platform variant of each screen when one exists.
// The viewer sets --ds-safe-top and --ds-safe-bottom on each artboard (the device safe
// areas). Product tokens read them as a fallback of env(safe-area-inset-*), for example
// --layout-safe-top: max(env(safe-area-inset-top, 0px), var(--ds-safe-top, 0px)).
// data-note="..." on an artboard adds a design note under its caption (for example the
// haptic-style cues and the back behaviour). data-status-color="--color-x" on an artboard
// fills the device status bar with that token and draws light status icons (the Android
// theme colour of a standalone app).
(function () {
  'use strict';
  var VIEWPORTS = { mobile: [390, 844], tablet: [768, 1024], desktop: [1280, 800], iphone: [393, 852], pixel: [412, 915] };
  // Device frames: the platform, the safe areas (status bar, home indicator or gesture bar) and the bezel.
  var DEVICES = {
    iphone: { platform: 'ios', top: 59, bottom: 34, bezel: 12 },
    pixel: { platform: 'android', top: 48, bottom: 24, bezel: 10 }
  };
  var PLATFORM_DEVICE = { ios: 'iphone', android: 'pixel' };
  var STATUS_ICONS = '<svg viewBox="0 0 66 12" aria-hidden="true" focusable="false"><g fill="currentColor"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="6" width="3" height="6" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/>' +
    '<path d="M30 3.2a10 10 0 0 1 12 0l-1.4 1.6a7.8 7.8 0 0 0-9.2 0Zm2.6 3a5.6 5.6 0 0 1 6.8 0L36 10Z"/>' +
    '<rect x="47" y="1" width="17" height="10" rx="3" fill="none" stroke="currentColor" stroke-width="1"/><rect x="49" y="3" width="11" height="6" rx="1.5"/><rect x="64.6" y="4" width="1.4" height="4" rx=".7"/></g></svg>';
  function platformOf(a) { return a.getAttribute('data-platform') || 'web'; }
  function setSafe(a, vpKey) {
    var d = DEVICES[PLATFORM_DEVICE[platformOf(a)]] || DEVICES[vpKey];
    if (d) { a.style.setProperty('--ds-safe-top', d.top + 'px'); a.style.setProperty('--ds-safe-bottom', d.bottom + 'px'); }
    else { a.style.removeProperty('--ds-safe-top'); a.style.removeProperty('--ds-safe-bottom'); }
  }
  var params = new URLSearchParams(location.search);

  function load(k, d) { try { return localStorage.getItem('ds-' + k) || d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem('ds-' + k, v); } catch (e) { /* storage blocked: keep defaults */ } }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function el(tag, cls, html) { var n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; }
  function ready() {
    var done = function () { document.documentElement.setAttribute('data-ds-ready', '1'); };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(done, done); else done();
  }

  function shotMode(host) {
    var want = params.get('ds-shot').split(':');
    var vp = VIEWPORTS[params.get('ds-vp')] || VIEWPORTS.mobile;
    var match = Array.prototype.filter.call(host.querySelectorAll('.ds-artboard'), function (a) {
      return a.dataset.screen === want[0] && (a.dataset.state || 'default') === (want[1] || 'default');
    })[0];
    document.documentElement.classList.add('ds-shot');
    var root = el('div', 'ds-shot-root');
    if (match) {
      match.style.setProperty('--ds-vw', vp[0] + 'px');
      match.style.setProperty('--ds-vh', vp[1] + 'px');
      match.setAttribute('data-theme', params.get('ds-theme') || 'light');
      setSafe(match, params.get('ds-vp'));
      root.appendChild(match);
    } else {
      root.textContent = 'No artboard ' + want.join(':');
      root.setAttribute('data-ds-missing', '1');
    }
    document.body.replaceChildren(root);
    ready();
  }

  function initScreens(host) {
    var boards = Array.prototype.slice.call(host.querySelectorAll('.ds-artboard'));
    if (!boards.length) return;
    if (params.get('ds-shot')) { shotMode(host); return; }

    var st = {
      view: load('view', 'board'), vp: load('vp', 'mobile'), theme: load('theme', 'light'),
      states: load('states', 'all'), platform: load('platform', 'all'), current: null, history: []
    };
    if (!VIEWPORTS[st.vp]) st.vp = 'mobile';
    var hasPlatforms = boards.some(function (a) { return platformOf(a) !== 'web'; });
    if (!hasPlatforms) st.platform = 'all';

    var toolbar = el('div', 'ds-toolbar');
    function group(label, key, opts) {
      var g = el('div', 'ds-group', '<span>' + label + '</span>');
      g.setAttribute('role', 'group'); g.setAttribute('aria-label', label);
      opts.forEach(function (o) {
        var b = el('button', null, esc(o[1])); b.type = 'button'; b.dataset.key = key; b.dataset.val = o[0];
        b.addEventListener('click', function () {
          st[key] = o[0]; save(key, o[0]);
          // Picking iOS or Android also picks its device frame; the viewport stays free to change.
          if (key === 'platform' && PLATFORM_DEVICE[o[0]]) { st.vp = PLATFORM_DEVICE[o[0]]; save('vp', st.vp); }
          if (key === 'platform' && st.current) st.current = resolve(st.current);
          apply();
        });
        g.appendChild(b);
      });
      return g;
    }
    var gView = group('View', 'view', [['board', 'Board'], ['prototype', 'Prototype']]);
    var gVp = group('Viewport', 'vp', [['mobile', 'Mobile 390'], ['tablet', 'Tablet 768'], ['desktop', 'Desktop 1280'], ['iphone', 'iPhone 393'], ['pixel', 'Pixel 412']]);
    var gPlatform = group('Platform', 'platform', [['all', 'All'], ['web', 'Web'], ['ios', 'iOS'], ['android', 'Android']]);
    gPlatform.hidden = !hasPlatforms;
    var gTheme = group('Theme', 'theme', [['light', 'Light'], ['dark', 'Dark']]);
    var gStates = group('States', 'states', [['all', 'All'], ['default', 'Default only']]);
    var pick = el('select'); pick.setAttribute('aria-label', 'Screen');
    var count = el('span', 'ds-count');
    toolbar.append(gView, gVp, gPlatform, gTheme, gStates, pick, count);

    var protoBar = el('div', 'ds-proto-bar');
    var back = el('button', null, 'Back'); back.type = 'button';
    var where = el('span');
    protoBar.append(back, where);

    var board = el('div', 'ds-board');
    var cells = boards.map(function (a) {
      var fig = el('figure', 'ds-cell');
      var s = a.dataset.state || 'default';
      fig.dataset.screen = a.dataset.screen; fig.dataset.state = s; fig.dataset.platform = platformOf(a);
      fig.appendChild(el('figcaption', null,
        '<b>' + esc(a.dataset.screen) + '</b><span>' + esc(a.dataset.name || '') + '</span>' +
        '<span class="ds-state">' + esc(s) + '</span><span>' + esc(a.dataset.route || '') + '</span>' +
        (a.dataset.note ? '<span class="ds-note">' + esc(a.dataset.note) + '</span>' : '')));
      var sc = el('div', 'ds-scaler');
      fig.appendChild(sc);
      board.appendChild(fig);
      sc.appendChild(a);
      // Device chrome, shown only in the iPhone and Pixel viewports (CSS hides it elsewhere).
      var bar = el('div', 'ds-statusbar', '<span class="ds-time">9:41</span><span class="ds-cutout"></span>' + STATUS_ICONS);
      bar.setAttribute('aria-hidden', 'true');
      var sc0 = a.getAttribute('data-status-color');
      if (sc0 && /^--[\w-]+$/.test(sc0)) { bar.style.background = 'var(' + sc0 + ')'; bar.classList.add('ds-statusbar-light'); }
      var home = el('div', 'ds-homebar'); home.setAttribute('aria-hidden', 'true');
      sc.append(bar, home);
      return fig;
    });
    var seen = {};
    cells.forEach(function (c) {
      if (seen[c.dataset.screen]) return; seen[c.dataset.screen] = 1;
      var name = c.querySelector('figcaption span').textContent;
      var o = el('option', null, esc(c.dataset.screen + ' ' + name)); o.value = c.dataset.screen; pick.appendChild(o);
    });
    host.replaceChildren(toolbar, protoBar, board);

    // The platform variant of a target: S-13:mic-step on iOS opens S-13:ios-mic-step when it exists.
    function baseState(s) { return String(s || 'default').replace(/^(ios|android)(-|$)/, '').replace(/^$/, 'default'); }
    function exists(scr, s) { return cells.some(function (c) { return c.dataset.screen === scr && c.dataset.state === s; }); }
    function resolve(target) {
      var p = String(target).split(':'), scr = p[0], s = p[1] || 'default';
      var plat = st.view === 'prototype' ? st.platform : 'all';
      if (plat === 'all') return scr + ':' + s;
      var base = baseState(s);
      if (plat === 'web') return scr + ':' + (exists(scr, base) ? base : s);
      var want = base === 'default' ? plat : plat + '-' + base;
      if (exists(scr, want)) return scr + ':' + want;
      if (exists(scr, base)) return scr + ':' + base;
      return scr + ':' + s;
    }
    function cellFor(target) {
      var p = String(target).split(':');
      return cells.filter(function (c) { return c.dataset.screen === p[0] && c.dataset.state === (p[1] || 'default'); })[0] ||
        cells.filter(function (c) { return c.dataset.screen === p[0]; })[0];
    }
    function go(target, push) {
      var c = cellFor(resolve(target)); if (!c) return;
      if (push && st.current) st.history.push(st.current);
      st.current = c.dataset.screen + ':' + c.dataset.state;
      apply();
    }
    pick.addEventListener('change', function () { st.view = 'prototype'; save('view', 'prototype'); go(pick.value, true); });
    back.addEventListener('click', function () { if (st.history.length) { st.current = st.history.pop(); apply(); } });
    board.addEventListener('click', function (e) {
      var link = e.target.closest('[data-goto]');
      if (!link || !board.contains(link)) return;
      e.preventDefault();
      if (st.view === 'prototype') go(link.getAttribute('data-goto'), true);
    });

    function apply() {
      var vp = VIEWPORTS[st.vp], dev = DEVICES[st.vp];
      host.style.setProperty('--ds-vw', vp[0] + 'px');
      host.style.setProperty('--ds-vh', vp[1] + 'px');
      host.classList.toggle('ds-device', !!dev);
      host.classList.toggle('ds-device-iphone', st.vp === 'iphone');
      host.classList.toggle('ds-device-pixel', st.vp === 'pixel');
      var outer = vp[0] + (dev ? dev.bezel * 2 : 0);
      if (dev) host.style.setProperty('--ds-bezel', dev.bezel + 'px'); else host.style.removeProperty('--ds-bezel');
      var fit = Math.min(1, Math.max(0.25, (board.clientWidth || outer) / outer));
      host.style.setProperty('--ds-fit', fit.toFixed(3));
      host.classList.toggle('ds-prototype', st.view === 'prototype');
      if (!st.current) st.current = cells[0].dataset.screen + ':' + cells[0].dataset.state;
      var shown = 0;
      cells.forEach(function (c) {
        var plat = c.dataset.platform;
        var platOn = st.platform === 'all' || plat === st.platform;
        var stateOn = st.states === 'all' || c.dataset.state === 'default' || c.dataset.state === plat;
        var on = st.view === 'prototype'
          ? (c.dataset.screen + ':' + c.dataset.state) === st.current
          : (stateOn && platOn);
        c.hidden = !on; if (on) shown++;
        var art = c.querySelector('.ds-artboard');
        art.setAttribute('data-theme', st.theme);
        c.querySelector('.ds-scaler').setAttribute('data-theme', st.theme);
        setSafe(art, st.vp);
      });
      toolbar.querySelectorAll('button[data-key]').forEach(function (b) {
        b.setAttribute('aria-pressed', String(st[b.dataset.key] === b.dataset.val));
      });
      gStates.hidden = st.view === 'prototype';
      protoBar.hidden = st.view !== 'prototype';
      back.disabled = !st.history.length;
      pick.value = st.current.split(':')[0];
      where.textContent = st.current.replace(':', ' / ');
      count.textContent = st.view === 'prototype' ? 'click a link in the screen to move' : shown + ' of ' + cells.length + ' artboards';
    }
    if (window.ResizeObserver) new ResizeObserver(function () { apply(); }).observe(board);
    window.addEventListener('resize', apply);
    apply();
    ready();
  }

  // --- token panel ---
  function decls(block) {
    var out = [], re = /(--[\w-]+)\s*:\s*([^;]+);/g, m;
    while ((m = re.exec(block))) out.push([m[1], m[2].trim()]);
    return out;
  }
  function ruleBody(css, test) {
    var re = /([^{}]+)\{([^{}]*)\}/g, m;
    while ((m = re.exec(css))) if (test(m[1].trim())) return m[2];
    return '';
  }
  function initTokens(host) {
    var src = document.getElementById('design-tokens');
    if (!src) { host.textContent = 'No design-tokens style block.'; return; }
    var css = src.textContent.replace(/\/\*[\s\S]*?\*\//g, '');
    var light = decls(ruleBody(css, function (s) { return /:root/.test(s) && !/:not/.test(s); }));
    var darkMap = {};
    decls(ruleBody(css, function (s) { return /\[data-theme="?dark"?\]/.test(s) && !/:root:not/.test(s); }))
      .forEach(function (d) { darkMap[d[0]] = d[1]; });
    var by = function (p) { return light.filter(function (d) { return d[0].indexOf('--' + p) === 0; }); };
    var html = '';
    var colors = by('color-');
    if (colors.length) {
      html += '<div class="ds-tokens-group"><h4>Color (light | dark)</h4><div class="ds-swatches">' + colors.map(function (d) {
        var dk = darkMap[d[0]] || d[1];
        return '<div class="ds-swatch"><span class="ds-chip"><i style="background:' + esc(d[1]) + '"></i><i style="background:' + esc(dk) + '"></i></span>' +
          '<div><b>' + esc(d[0]) + '</b><span>' + esc(d[1]) + ' | ' + esc(dk) + '</span></div></div>';
      }).join('') + '</div></div>';
    }
    var fonts = by('font-');
    if (fonts.length) {
      html += '<div class="ds-tokens-group"><h4>Font</h4>' + fonts.map(function (d) {
        return '<div class="ds-type-row"><code>' + esc(d[0]) + '</code><p style="font-family:' + esc(d[1]) + ';font-size:22px">Ag Bb 0123 ' + esc(d[1].split(',')[0].replace(/["']/g, '')) + '</p></div>';
      }).join('') + '</div>';
    }
    var text = by('text-');
    if (text.length) {
      html += '<div class="ds-tokens-group"><h4>Type scale</h4>' + text.map(function (d) {
        var display = /display|h1|h2|title|hero/.test(d[0]);
        return '<div class="ds-type-row"><code>' + esc(d[0]) + ' ' + esc(d[1]) + '</code><p style="font-size:' + esc(d[1]) +
          ';font-family:var(' + (display ? '--font-display, var(--font-body)' : '--font-body') + ')">The quick brown fox</p></div>';
      }).join('') + '</div>';
    }
    var space = by('space-');
    if (space.length) {
      html += '<div class="ds-tokens-group"><h4>Space</h4><div class="ds-scale">' + space.map(function (d) {
        return '<div class="ds-scale-row"><span>' + esc(d[0]) + ' ' + esc(d[1]) + '</span><i class="ds-bar" style="width:' + esc(d[1]) + '"></i></div>';
      }).join('') + '</div></div>';
    }
    var shapes = by('radius-').map(function (d) { return [d, 'border-radius']; }).concat(by('shadow-').map(function (d) { return [d, 'box-shadow']; }));
    if (shapes.length) {
      html += '<div class="ds-tokens-group"><h4>Radius and shadow</h4><div class="ds-shapes">' + shapes.map(function (x) {
        return '<div class="ds-shape"><i style="' + x[1] + ':' + esc(x[0][1]) + '"></i>' + esc(x[0][0]) + '</div>';
      }).join('') + '</div></div>';
    }
    var motion = light.filter(function (d) { return /^--(motion|ease|duration)-/.test(d[0]); });
    if (motion.length) {
      html += '<div class="ds-tokens-group"><h4>Motion</h4><div class="ds-scale">' + motion.map(function (d) {
        return '<div class="ds-scale-row"><span>' + esc(d[0]) + '</span><span>' + esc(d[1]) + '</span></div>';
      }).join('') + '</div></div>';
    }
    host.innerHTML = html || 'No tokens found.';
  }

  function init() {
    document.querySelectorAll('ds-tokens').forEach(initTokens);
    document.querySelectorAll('ds-screens').forEach(initScreens);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
