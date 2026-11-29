(function () {
  'use strict';

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Scroll reveals: add .in-view once an element enters the viewport. */
  var revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
    revealEls.forEach(function (el) { revealObserver.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add('in-view'); });
  }

  /* Animated counters: count up once, ease out, then stop. */
  var counters = document.querySelectorAll('.stat-num[data-count]');
  function setFinal(el) {
    el.textContent = el.getAttribute('data-count');
  }
  function countUp(el) {
    var target = parseInt(el.getAttribute('data-count'), 10);
    if (!target) { setFinal(el); return; }
    var duration = 700;
    var start = null;
    function step(timestamp) {
      if (start === null) { start = timestamp; }
      var progress = Math.min((timestamp - start) / duration, 1);
      var eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = String(Math.round(eased * target));
      if (progress < 1) { window.requestAnimationFrame(step); }
    }
    window.requestAnimationFrame(step);
  }
  if (reduced || !('IntersectionObserver' in window)) {
    counters.forEach(setFinal);
  } else {
    counters.forEach(function (el) { el.textContent = '0'; });
    var countObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          countUp(entry.target);
          countObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.5 });
    counters.forEach(function (el) { countObserver.observe(el); });
  }

  /* Scroll cue: fade it out once the user starts scrolling. */
  var cue = document.querySelector('.scroll-cue');
  if (cue) {
    var cueHidden = false;
    window.addEventListener('scroll', function () {
      var past = window.scrollY > 60;
      if (past !== cueHidden) {
        cueHidden = past;
        cue.classList.toggle('is-hidden', past);
      }
    }, { passive: true });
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
      var progress = max > 0 ? window.scrollY / max : 0;
      if (progressBar) { progressBar.style.transform = 'scaleX(' + progress + ')'; }
      if (toTop) { toTop.classList.toggle('is-visible', window.scrollY > 600); }
      if (header) { header.classList.toggle('is-scrolled', window.scrollY > 8); }
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  if (toTop) {
    toTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    });
  }

  /* Mobile menu: toggle, close on link click or Escape. */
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
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeMenu(); }
    });
  }

  /* FAQ accordion: independent toggles, grid-rows animation in CSS. */
  var faqButtons = document.querySelectorAll('.faq-q');
  faqButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var item = btn.closest('.faq-item');
      var open = item.classList.toggle('open');
      btn.setAttribute('aria-expanded', String(open));
    });
  });

  /* Theme toggle: saved choice in localStorage, else the OS preference
     (applied before first paint by the inline script in <head>).
     No JS means the page stays dark. Nothing leaves the browser. */
  var themeToggle = document.querySelector('.theme-toggle');
  function syncThemeButton() {
    if (!themeToggle) { return; }
    var light = document.documentElement.getAttribute('data-theme') === 'light';
    themeToggle.setAttribute('aria-pressed', String(light));
    themeToggle.setAttribute('aria-label', light ? 'Switch to dark theme' : 'Switch to light theme');
  }
  if (themeToggle) {
    syncThemeButton();
    themeToggle.addEventListener('click', function () {
      var current = document.documentElement.getAttribute('data-theme') || 'dark';
      var next = current === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('imgfetch-theme', next); } catch (e) {}
      syncThemeButton();
    });
  }
})();
