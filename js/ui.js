// Шторки, тосты, подтверждения (по образцу «Оранжереи»).
import { icon } from './icons.js';

export const esc = (s = '') => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function toast(message, { action, onAction, timeout = 4200 } = {}) {
  const el = document.createElement('div');
  el.className = 'toast glass';
  el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(message)}</span>${action ? `<button>${esc(action)}</button>` : ''}`;
  $('#toast-root').replaceChildren(el);
  requestAnimationFrame(() => el.classList.add('in'));
  const close = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 300); };
  if (action) $('button', el).onclick = () => { onAction?.(); close(); };
  setTimeout(close, timeout);
}

export function openSheet({ title = '', body = '', onMount, onClose } = {}) {
  const root = $('#sheet-root');
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `
    <div class="sheet-scrim"></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-grab"><span></span></div>
      <header class="sheet-head"><h2>${esc(title)}</h2>
        <button class="glass-btn" data-close aria-label="Закрыть">${icon('close')}</button></header>
      <div class="sheet-body">${body}</div>
    </section>`;
  root.appendChild(wrap);
  document.body.classList.add('sheet-open');
  const sheet = $('.sheet', wrap);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    wrap.classList.remove('in');
    setTimeout(() => {
      wrap.remove();
      if (!root.children.length) document.body.classList.remove('sheet-open');
      onClose?.();
    }, 320);
  };
  $('.sheet-scrim', wrap).onclick = close;
  $('[data-close]', wrap).onclick = close;
  let startY = null, dy = 0;
  for (const z of [$('.sheet-grab', wrap), $('.sheet-head', wrap)]) {
    z.addEventListener('touchstart', (e) => { startY = e.touches[0].clientY; dy = 0; sheet.style.transition = 'none'; }, { passive: true });
    z.addEventListener('touchmove', (e) => {
      if (startY == null) return;
      dy = Math.max(0, e.touches[0].clientY - startY);
      sheet.style.transform = `translateY(${dy}px)`;
    }, { passive: true });
    z.addEventListener('touchend', () => { sheet.style.transition = ''; sheet.style.transform = ''; if (dy > 90) close(); startY = null; });
  }
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('in')));
  onMount?.(wrap, close);
  return close;
}

export function confirmSheet({ title, text = '', ok }) {
  return new Promise((resolve) => {
    let yes = false;
    openSheet({
      title,
      body: `<p class="lead">${esc(text)}</p><div class="stack mt">
        <button class="btn btn-danger" data-yes>${esc(ok)}</button>
        <button class="btn btn-soft" data-no>Оставить как есть</button></div>`,
      onMount: (el, close) => {
        $('[data-yes]', el).onclick = () => { yes = true; close(); };
        $('[data-no]', el).onclick = close;
      },
      onClose: () => resolve(yes),
    });
  });
}
