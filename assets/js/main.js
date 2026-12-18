/*
 * ImgFetch - smart image downloader
 * Copyright (C) 2026 Stillware
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Scroll reveals: add .in-view once, with a short stagger inside each group. */
  document.documentElement.classList.add('js-ready');
  var revealEls = document.querySelectorAll('.reveal');
  document.querySelectorAll('.reveal-group').forEach(function (group) {
    var kids = group.querySelectorAll(':scope > .reveal');
    kids.forEach(function (el, i) { el.style.setProperty('--i', String(Math.min(i, 6))); });
  });
  if ('IntersectionObserver' in window && !reduced) {
    var revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    revealEls.forEach(function (el) { revealObserver.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add('in-view'); });
  }

  /* Header shadow, scroll progress, back-to-top: one rAF-throttled handler. */
  var header = document.querySelector('.site-header');
  var progressBar = document.querySelector('.scroll-progress-bar');
  var toTop = document.querySelector('.to-top');
  var ticking = false;
  function onScroll() {
    if (ticking) { return; }
    ticking = true;
    window.requestAnimationFrame(function () {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      var progress = max > 0 ? Math.min(window.scrollY / max, 1) : 0;
      if (progressBar) { progressBar.style.transform = 'scaleX(' + progress + ')'; }
      if (toTop) { toTop.classList.toggle('is-visible', window.scrollY > 700); }
      if (header) { header.classList.toggle('is-scrolled', window.scrollY > 8); }
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();
  if (toTop) {
    toTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
      if (window.history && history.replaceState) { history.replaceState(null, '', window.location.pathname + window.location.search); }
    });
  }

  /* Scrollspy: mark the nav link of the section in view. */
  var navLinks = Array.prototype.slice.call(document.querySelectorAll('.site-nav > ul > li > a[href^="#"]'));
  if ('IntersectionObserver' in window && navLinks.length) {
    var map = {};
    navLinks.forEach(function (a) {
      var sec = document.getElementById(a.getAttribute('href').slice(1));
      if (sec) { map[sec.id] = a; }
    });
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var link = map[entry.target.id];
        if (!link) { return; }
        if (entry.isIntersecting) {
          navLinks.forEach(function (a) { a.classList.remove('is-active'); a.removeAttribute('aria-current'); });
          link.classList.add('is-active');
          link.setAttribute('aria-current', 'true');
        } else if (link.classList.contains('is-active')) {
          link.classList.remove('is-active');
          link.removeAttribute('aria-current');
        }
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(map).forEach(function (id) { spy.observe(document.getElementById(id)); });
  }

  /* Mobile menu: toggle, close on link click, outside click or Escape. */
  var menuToggle = document.querySelector('.menu-toggle');
  var nav = document.getElementById('site-nav');
  function closeMenu() {
    if (!header || !menuToggle) { return; }
    header.classList.remove('nav-open');
    menuToggle.setAttribute('aria-expanded', 'false');
  }
  if (menuToggle && header) {
    menuToggle.addEventListener('click', function () {
      var open = header.classList.toggle('nav-open');
      menuToggle.setAttribute('aria-expanded', String(open));
    });
    if (nav) {
      nav.addEventListener('click', function (e) {
        if (e.target.closest('a')) { closeMenu(); }
      });
    }
    document.addEventListener('click', function (e) {
      if (header.classList.contains('nav-open') && !header.contains(e.target)) { closeMenu(); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeMenu(); }
    });
    window.addEventListener('resize', function () { if (window.innerWidth > 860) { closeMenu(); } });
  }


  /* Mega menus: hover intent on fine pointers, click/tap everywhere,
     Escape closes and returns focus, one open at a time. */
  var menuItems = Array.prototype.slice.call(document.querySelectorAll('.has-menu'));
  var fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  function setMenu(item, open) {
    if (!open) { item._pinned = false; }
    item.classList.toggle('open', open);
    var btn = item.querySelector('.nav-btn');
    if (btn) { btn.setAttribute('aria-expanded', String(open)); }
    document.body.classList.toggle('menu-open', menuItems.some(function (i) { return i.classList.contains('open'); }) && window.innerWidth > 900);
  }
  function closeMenus(except) {
    menuItems.forEach(function (i) { if (i !== except) { setMenu(i, false); } });
  }
  menuItems.forEach(function (item) {
    var btn = item.querySelector('.nav-btn');
    var timer = null;
    btn.addEventListener('click', function () {
      window.clearTimeout(timer);
      /* Hover-opened menu: first click pins it open instead of closing. */
      if (item.classList.contains('open') && !item._pinned && fine.matches && window.innerWidth > 900) {
        item._pinned = true; return;
      }
      var willOpen = !item.classList.contains('open');
      closeMenus(item);
      setMenu(item, willOpen);
      item._pinned = willOpen;
      item._suppressHover = !willOpen; /* deliberate close: hover must not reopen until mouse leaves */
    });
    item.addEventListener('mouseenter', function () {
      if (item._suppressHover) { return; }
      if (!fine.matches || window.innerWidth <= 900) { return; }
      window.clearTimeout(timer);
      timer = window.setTimeout(function () { closeMenus(item); setMenu(item, true); }, 90);
    });
    item.addEventListener('mouseleave', function () {
      item._suppressHover = false;
      if (item._pinned) { return; }
      if (!fine.matches || window.innerWidth <= 900) { return; }
      window.clearTimeout(timer);
      timer = window.setTimeout(function () { setMenu(item, false); }, 180);
    });
    item.addEventListener('focusout', function (e) {
      /* Desktop only: on mobile accordions, tapping the next menu button
         first blurs this one; collapsing here shifts the tapped button
         mid-tap, the click lands outside the header and the whole sheet
         closes. Mobile menus close via their own button/outside tap. */
      if (!fine.matches || window.innerWidth <= 900) { return; }
      if (!item.contains(e.relatedTarget)) { setMenu(item, false); }
    });
    item.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', function () { setMenu(item, false); });
    });
  });
  /* Arrow keys: Down on a menu button opens it and focuses the first
     link; Up/Down move between links, Home/End jump to the ends. */
  menuItems.forEach(function (item) {
    var btn = item.querySelector('.nav-btn');
    var links = Array.prototype.slice.call(item.querySelectorAll('.mega a'));
    if (!btn || !links.length) { return; }
    btn.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') { return; }
      e.preventDefault();
      closeMenus(item);
      setMenu(item, true);
      item._pinned = true;
      (e.key === 'ArrowDown' ? links[0] : links[links.length - 1]).focus();
    });
    links.forEach(function (a, i) {
      a.addEventListener('keydown', function (e) {
        var target = null;
        if (e.key === 'ArrowDown') { target = links[(i + 1) % links.length]; }
        else if (e.key === 'ArrowUp') { target = links[(i - 1 + links.length) % links.length]; }
        else if (e.key === 'Home') { target = links[0]; }
        else if (e.key === 'End') { target = links[links.length - 1]; }
        if (target) { e.preventDefault(); target.focus(); }
      });
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') { return; }
    menuItems.forEach(function (item) {
      if (item.classList.contains('open')) {
        setMenu(item, false);
        var btn = item.querySelector('.nav-btn');
        if (btn && item.contains(document.activeElement)) { btn.focus(); }
      }
    });
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest('.has-menu')) { closeMenus(null); }
  });

  /* FAQ accordion: independent toggles, grid-rows animation in CSS. */
  document.querySelectorAll('.faq-q').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var item = btn.closest('.faq-item');
      var open = item.classList.toggle('open');
      btn.setAttribute('aria-expanded', String(open));
    });
  });

  /* Theme toggle: saved choice, else the OS setting (applied before first paint by the head script).
     Uses the View Transitions API for a soft cross-fade when available. Nothing leaves the browser. */
  var themeToggle = document.querySelector('.theme-toggle');
  var themeMeta = document.getElementById('theme-color');
  function syncTheme() {
    var light = root.getAttribute('data-theme') === 'light';
    if (themeToggle) {
      themeToggle.setAttribute('aria-pressed', String(!light)); /* pressed = dark theme on */
      themeToggle.setAttribute('aria-label', light ? 'Switch to dark theme' : 'Switch to light theme');
    }
    if (themeMeta) { themeMeta.setAttribute('content', light ? '#f7f5ef' : '#080a12'); }
  }
  if (themeToggle) {
    syncTheme();
    themeToggle.addEventListener('click', function () {
      var next = (root.getAttribute('data-theme') || 'dark') === 'light' ? 'dark' : 'light';
      function apply() {
        root.setAttribute('data-theme', next);
        try { localStorage.setItem('imgfetch-theme', next); } catch (e) { /* ignore */ }
        syncTheme();
      }
      /* Instant switch on every device: cross-fades washed the page grey and
         element colour transitions made buttons flash black/white mid-switch.
         Kill all transitions for one frame, apply, then restore. */
      root.classList.add('theme-switching');
      apply();
      void root.offsetHeight;
      requestAnimationFrame(function () { requestAnimationFrame(function () { root.classList.remove('theme-switching'); }); });
    });
  }

  /* Card spotlight follows the pointer (fine pointers only). */
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches && !reduced) {
    document.querySelectorAll('.bento .card').forEach(function (card) {
      card.addEventListener('pointermove', function (e) {
        var r = card.getBoundingClientRect();
        card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
        card.style.setProperty('--my', (e.clientY - r.top) + 'px');
      }, { passive: true });
    });
  }

  /* Hero stage: gentle parallax toward the pointer (fine pointers only). */
  var stage = document.querySelector('.stage');
  if (stage && window.matchMedia('(hover: hover) and (pointer: fine)').matches && !reduced) {
    var hero = document.querySelector('.hero');
    hero.addEventListener('pointermove', function (e) {
      var r = hero.getBoundingClientRect();
      var dx = (e.clientX - r.left) / r.width - 0.5;
      var dy = (e.clientY - r.top) / r.height - 0.5;
      stage.style.setProperty('--px', (dx * 10).toFixed(1) + 'px');
      stage.style.setProperty('--py', (dy * 8).toFixed(1) + 'px');
    }, { passive: true });
    hero.addEventListener('pointerleave', function () {
      stage.style.setProperty('--px', '0px'); stage.style.setProperty('--py', '0px');
    });
  }

  /* Copy button for chrome://extensions. */
  document.querySelectorAll('.copy-btn').forEach(function (btn) {
    var label = btn.querySelector('span');
    var original = label ? label.textContent : '';
    btn.addEventListener('click', function () {
      var text = btn.getAttribute('data-copy') || '';
      function done(ok) {
        if (!ok) {
          var tmp = document.createElement('input');
          tmp.value = text; tmp.setAttribute('readonly', '');
          tmp.style.position = 'fixed'; tmp.style.opacity = '0';
          document.body.appendChild(tmp); tmp.select();
          try { document.execCommand('copy'); } catch (e) { /* selection stays for Ctrl+C */ }
          window.setTimeout(function () { tmp.remove(); }, 4000);
        }
        if (label) { label.textContent = ok ? 'Copied' : 'Selected, press Ctrl+C'; }
        btn.classList.toggle('is-done', ok);
        window.setTimeout(function () { if (label) { label.textContent = original; } btn.classList.remove('is-done'); }, 1800);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
      } else { done(false); }
    });
  });

  /* Lightbox: native <dialog>, keyboard arrows, focus returns to the opener. */
  var dlg = document.getElementById('lightbox');
  var shots = Array.prototype.slice.call(document.querySelectorAll('a.shot'));
  if (dlg && typeof dlg.showModal === 'function' && shots.length) {
    var lbImg = dlg.querySelector('.lb-img');
    var lbCap = dlg.querySelector('.lb-caption');
    var lbCount = dlg.querySelector('.lb-count');
    var current = 0;
    var opener = null;
    if (shots.length < 2) { dlg.classList.add('lb-single'); }
    function show(i, dir) {
      current = (i + shots.length) % shots.length;
      var a = shots[current];
      var img = a.querySelector('img');
      lbImg.src = a.getAttribute('href');
      lbImg.alt = img ? img.alt : '';
      var cap = a.parentNode.querySelector('figcaption');
      lbCap.textContent = cap ? cap.textContent : '';
      lbCount.textContent = (current + 1) + ' / ' + shots.length;
      if (dir && !reduced && lbImg.animate) {
        lbImg.animate([
          { opacity: 0, transform: 'translateX(' + (dir * 34) + 'px) scale(0.985)' },
          { opacity: 1, transform: 'translateX(0) scale(1)' }
        ], { duration: 380, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
        lbCap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease' });
      }
    }
    shots.forEach(function (a, i) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        opener = a;
        show(i);
        dlg.showModal();
      });
    });
    dlg.querySelector('.lb-prev').addEventListener('click', function () { show(current - 1, -1); });
    dlg.querySelector('.lb-next').addEventListener('click', function () { show(current + 1, 1); });
    dlg.querySelector('.lb-close').addEventListener('click', function () { dlg.close(); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg || e.target.classList.contains('lb-frame')) { dlg.close(); } });
    dlg.addEventListener('keydown', function (e) {
      if (shots.length < 2) { return; }
      if (e.key === 'ArrowLeft') { show(current - 1, -1); }
      if (e.key === 'ArrowRight') { show(current + 1, 1); }
    });
    dlg.addEventListener('close', function () { if (opener) { opener.focus(); } });
    /* Warm the neighbours so arrows and swipes feel instant. */
    function warm() {
      [current + 1, current - 1].forEach(function (i) {
        var n = new Image();
        n.src = shots[(i + shots.length) % shots.length].getAttribute('href');
      });
    }
    dlg.addEventListener('keyup', warm);

    /* Swipe / drag between screenshots: the image follows the finger (or
       mouse), then snaps to the next/previous shot past a threshold or
       settles back. touch-action: pan-y (CSS) leaves vertical scrolling to
       the browser; a second pointer (pinch) cancels the drag untouched. */
    lbImg.draggable = false;
    var drag = null;
    var suppressClick = false;
    function settle() {
      lbImg.style.transition = 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s ease';
      lbImg.style.transform = '';
      lbImg.style.opacity = '';
      window.setTimeout(function () { lbImg.style.transition = ''; }, 300);
    }
    lbImg.addEventListener('pointerdown', function (e) {
      if (drag) { drag = null; settle(); return; } /* second pointer: pinch, hands off */
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, t: Date.now(), active: false };
    });
    lbImg.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) { return; }
      var dx = e.clientX - drag.x;
      var dy = e.clientY - drag.y;
      if (!drag.active) {
        if (Math.abs(dx) < 8) { return; }
        if (Math.abs(dy) > Math.abs(dx)) { drag = null; return; } /* vertical: not ours */
        drag.active = true;
        lbImg.style.transition = 'none';
        try { lbImg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      }
      drag.dx = dx;
      lbImg.style.transform = 'translateX(' + dx + 'px)';
      lbImg.style.opacity = String(1 - Math.min(Math.abs(dx) / 900, 0.35));
    });
    function endDrag(e) {
      if (!drag || e.pointerId !== drag.id) { return; }
      var dx = drag.dx;
      var wasActive = drag.active;
      var quick = Date.now() - drag.t < 300 && Math.abs(dx) > 40;
      drag = null;
      if (!wasActive) { return; }
      suppressClick = true;
      window.setTimeout(function () { suppressClick = false; }, 350);
      if (shots.length > 1 && (Math.abs(dx) > 56 || quick)) {
        show(current + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1); /* swipe left: next, like the arrows (wraps) */
        warm();
      }
      settle();
    }
    lbImg.addEventListener('pointerup', endDrag);
    lbImg.addEventListener('pointercancel', endDrag);
    dlg.addEventListener('click', function (e) {
      if (suppressClick) { e.stopPropagation(); e.preventDefault(); }
    }, true);
  }

  /* Gallery tilt: subtle, fine-pointer only, rAF-throttled, reduced-motion off. */
  if (!reduced && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.querySelectorAll('.shots .shot, .guide-shot .shot').forEach(function (el) {
      var raf = 0;
      el.addEventListener('pointermove', function (e) {
        if (raf) { return; }
        raf = requestAnimationFrame(function () {
          raf = 0;
          var r = el.getBoundingClientRect();
          var px = (e.clientX - r.left) / r.width - 0.5;
          var py = (e.clientY - r.top) / r.height - 0.5;
          el.classList.add('tilting');
          el.style.setProperty('--ry', (px * 4.4).toFixed(2) + 'deg');
          el.style.setProperty('--rx', (-py * 4.4).toFixed(2) + 'deg');
        });
      });
      el.addEventListener('pointerleave', function () {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        el.classList.remove('tilting');
        el.style.setProperty('--rx', '0deg');
        el.style.setProperty('--ry', '0deg');
      });
    });
  }
})();
