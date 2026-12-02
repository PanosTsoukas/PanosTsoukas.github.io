/* Page UI: works with or without WebGL. */

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const root = document.documentElement;

// A reload starts at the top so the sunrise intro plays (links with #section still work).
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
if (!location.hash) scrollTo(0, 0);

/* ---------- Entrance: wait for the first 3D frame (or give up after 2.5 s) ---------- */
let revealed = false;
function reveal() {
  if (revealed) return;
  revealed = true;
  root.classList.add('is-ready');
  setTimeout(() => document.querySelectorAll('.hero [data-count]').forEach(countUp), reduceMotion ? 0 : 1500);
}
if (window.__sceneReady) reveal();
addEventListener('scene:ready', () => setTimeout(reveal, reduceMotion ? 0 : 250));
setTimeout(reveal, 2500);

/* ---------- Counters ---------- */
function countUp(el) {
  if (el.dataset.done) return;
  el.dataset.done = '1';
  const end = Number(el.dataset.count);
  const suffix = el.dataset.suffix || '';
  if (reduceMotion || end === 0) { el.textContent = end + suffix; return; }
  const t0 = performance.now();
  const dur = 1600;
  const step = (now) => {
    const t = clamp((now - t0) / dur, 0, 1);
    el.textContent = Math.round(end * easeOut(t)) + (t === 1 ? suffix : '');
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------- Scroll: nav state, hero fade, progress bar ---------- */
const nav = document.querySelector('.nav');
const bar = document.querySelector('.progress span');
function onScroll() {
  const s = clamp(scrollY / innerHeight, 0, 1);
  root.style.setProperty('--s', s.toFixed(3));
  nav.classList.toggle('scrolled', scrollY > 24);
  nav.classList.toggle('past-hero', scrollY > innerHeight * 0.55);
  const max = root.scrollHeight - innerHeight;
  bar.style.transform = `scaleX(${max > 0 ? clamp(scrollY / max, 0, 1) : 0})`;
}
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', onScroll);
onScroll();

/* ---------- Reveal sections on scroll + count their numbers ---------- */
const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    e.target.classList.add('in');
    e.target.querySelectorAll('[data-count]').forEach(countUp);
    io.unobserve(e.target);
  }
}, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 });
document.querySelectorAll('.on-scroll').forEach((el, i) => {
  el.style.setProperty('--i', i % 4);
  io.observe(el);
});

/* ---------- Active nav link ---------- */
const links = [...document.querySelectorAll('.nav-links a')];
const byId = new Map(links.map((a) => [a.getAttribute('href').slice(1), a]));
const sectionIO = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    links.forEach((a) => a.removeAttribute('aria-current'));
    byId.get(e.target.id)?.setAttribute('aria-current', 'true');
  }
}, { rootMargin: '-45% 0px -50% 0px' });
document.querySelectorAll('main > section[id]').forEach((s) => sectionIO.observe(s));

/* ---------- Mobile menu ---------- */
const toggle = document.querySelector('.menu-toggle');
const menu = document.getElementById('menu');
function setMenu(open) {
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  menu.classList.toggle('open', open);
  root.classList.toggle('menu-open', open);
}
toggle.addEventListener('click', () => setMenu(toggle.getAttribute('aria-expanded') !== 'true'));
menu.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });

/* ---------- Tabs (experience) ---------- */
document.querySelectorAll('[role="tablist"]').forEach((list) => {
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const select = (tab) => {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    }
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      const next = tabs[(i + d + tabs.length) % tabs.length];
      select(next);
      next.focus();
    });
  });
});

/* ---------- Card tilt + spotlight (desktop only) ---------- */
if (!reduceMotion && matchMedia('(hover: hover) and (pointer: fine)').matches) {
  document.querySelectorAll('.project, .skill-card').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      card.style.setProperty('--mx', `${x * 100}%`);
      card.style.setProperty('--my', `${y * 100}%`);
      card.style.setProperty('--rx', `${(0.5 - y) * 6}deg`);
      card.style.setProperty('--ry', `${(x - 0.5) * 8}deg`);
    });
    card.addEventListener('pointerleave', () => {
      card.style.setProperty('--rx', '0deg');
      card.style.setProperty('--ry', '0deg');
    });
  });
}

/* ---------- Contact form: compose an email (no server needed) ---------- */
const form = document.getElementById('contact-form');
const note = document.getElementById('form-note');
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const data = new FormData(form);
  const name = String(data.get('name') || '').trim();
  const subject = String(data.get('subject') || '').trim();
  const message = String(data.get('message') || '').trim();
  const missing = [...form.querySelectorAll('[required]')].filter((f) => !f.value.trim());
  form.querySelectorAll('.field').forEach((f) => f.classList.remove('invalid'));
  if (missing.length) {
    missing.forEach((f) => f.closest('.field').classList.add('invalid'));
    missing[0].focus();
    note.textContent = 'Please fill in all fields.';
    note.classList.add('error');
    return;
  }
  note.classList.remove('error');
  note.textContent = 'Opening your email app…';
  const body = `${message}\n\n— ${name}`;
  location.href = `mailto:panagiotis.tria@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
});

/* ---------- Footer year ---------- */
document.getElementById('year').textContent = new Date().getFullYear();
