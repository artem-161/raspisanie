import * as M from './model.js';
import { icon } from './icons.js';
import { esc, $, $$, toast, openSheet, confirmSheet } from './ui.js';
import * as cloud from './cloud.js';
import { lessonForm, eventForm, breakForm } from './forms.js';

export const VERSION = '1.0';

/* ---------- Состояние ---------- */

const load = (k, d) => { try { return JSON.parse(localStorage[k]) ?? d; } catch { return d; } };
export const me = load('rasp.me', { code: null, who: null });
export const db = { lessons: [], events: [], breaks: [], anchors: [], ...load('rasp.db', {}) };
const ui = { tab: me.who || 'a', date: M.today(), mode: 'day', past: false, status: 'offline' };
let shownToday = M.today();

const saveMe = () => { localStorage['rasp.me'] = JSON.stringify(me); };
const fail = (e) => toast(e.code === 'permission-denied' ? 'Нет доступа: введите код заново в настройках' : `Не сохранилось: ${e.message}`);
export const newId = () => crypto.randomUUID().slice(0, 13);
export function save(col, item) { try { cloud.put(col, item, fail); return true; } catch (e) { fail(e); return false; } }
export function removeItem(col, item, label) {
  try { cloud.remove(col, item.id, fail); } catch (e) { return fail(e); }
  toast(label, { action: 'Вернуть', onAction: () => save(col, item) });
}

/* ---------- Куски интерфейса ---------- */

const cap = (s) => s[0].toUpperCase() + s.slice(1);

function weekStrip() {
  const mon = M.monday(ui.date), t = M.today();
  const cells = Array.from({ length: 7 }, (_, i) => {
    const d = M.addDays(mon, i);
    const people = ui.tab === 'us' ? ['a', 'y'] : [ui.tab];
    const dots = people.map((p) => {
      const n = Math.min(M.blocks(M.lessonsOn(db, p, d).filter((l) => !l.off)).length, 4);
      return ui.tab === 'us' ? (n ? `<i class="p-${p}"></i>` : '') : '<i></i>'.repeat(n);
    }).join('');
    const ev = M.eventsOn(db, d, ui.tab === 'us' ? null : ui.tab).length ? '<i class="ev"></i>' : '';
    return `<button class="day ${d === ui.date ? 'is-sel' : ''} ${d === t ? 'is-today' : ''}" data-act="day" data-date="${d}" aria-label="${M.DAYS[i]}, ${M.dayMonth(d)}">
      <small>${M.DAYS_SHORT[i]}</small><b>${M.parse(d).getDate()}</b><span class="dots">${dots}${ev}</span></button>`;
  }).join('');
  return `<div class="week-nav">
    <button class="week-arrow" data-act="week" data-n="-7" aria-label="Предыдущая неделя">${icon('left')}</button>
    <div class="week">${cells}</div>
    <button class="week-arrow" data-act="week" data-n="7" aria-label="Следующая неделя">${icon('right')}</button></div>`;
}

const gearBtn = () => `<button class="glass-btn" data-act="settings" aria-label="Настройки">${icon('gear')}</button>`;

function parityChip(date) {
  const up = M.isUpper(date, db.anchors);
  return up === null ? '' : `<span class="chip parity">${icon('weeks')}${up ? 'Верхняя неделя' : 'Нижняя неделя'}</span>`;
}

function head(title) {
  const isToday = ui.date === M.today();
  return `<p class="eyebrow">${cap(M.DAYS[M.dow(ui.date) - 1])}, ${M.dayMonth(ui.date)}</p><header class="page-head">
    <h1 class="title">${title}</h1>
    <div class="head-actions">${isToday ? '' : '<button class="today-btn" data-act="today">Сегодня</button>'}${gearBtn()}</div></header>`;
}

/** Главная карточка: что сейчас / что дальше / итог дня. */
function hero(who) {
  const s = M.summary(db, who, ui.date), isToday = ui.date === M.today(), now = M.nowTime();
  const bl = M.blocks(M.lessonsOn(db, who, ui.date).filter((l) => !l.off));
  const box = (big, text, sub = '', pct = null) => `<section class="hero"><div class="hero-text"><small>${text}</small><b>${esc(big)}</b>${sub ? `<p>${sub}</p>` : ''}</div>
    ${pct === null ? '' : `<div class="hero-bar"><i style="width:${pct}%"></i></div>`}</section>`;
  if (s.free) {
    const next = nextStudyDay(who, ui.date);
    return box(s.text, M.breakOn(db, who, ui.date) ? 'Отдых' : 'Свободный день', next ? `Ближайшие пары ${M.DAYS_SHORT[M.dow(next) - 1].toLowerCase()}, ${M.dayMonth(next)}` : '');
  }
  if (isToday) {
    const cur = bl.find((l) => l.start <= now && now < l.end);
    if (cur) {
      const total = M.mins(cur.end) - M.mins(cur.start), left = M.mins(cur.end) - M.mins(now);
      return box(cur.title, `Сейчас, ещё ${M.duration(left)}`, where(cur), Math.round((1 - left / total) * 100));
    }
    const next = bl.find((l) => l.start > now);
    if (next) return box(next.title, `Через ${M.duration(M.mins(next.start) - M.mins(now))}, в ${M.short(next.start)}`, where(next));
    return box('Пары закончились', 'На сегодня всё', `Были с ${M.short(s.start)} до ${M.short(s.end)}`);
  }
  return box(`${M.short(s.start)} – ${M.short(s.end)}`, cap(M.relDay(ui.date)), M.plural(s.count, 'пара', 'пары', 'пар') );
}

function nextStudyDay(who, from) {
  for (let i = 1; i < 60; i++) {
    const d = M.addDays(from, i);
    if (M.lessonsOn(db, who, d).some((l) => !l.off)) return d;
  }
  return null;
}

const room = (l) => (l.room ? `ауд. ${esc(l.room)}` : '');
const where = (l) => [room(l), l.place && M.PLACES[l.place].name].filter(Boolean).join(', ');
const color = (l) => (l.place ? M.PLACES[l.place].color : 'var(--accent)');

function lessonCard(l) {
  const now = M.nowTime(), live = ui.date === M.today() && !l.off && l.start <= now && now < l.end;
  const tags = [
    l.off && '<span class="tag bad">Отменена</span>',
    l.room && `<span class="tag ${l.mark ? 'hot' : 'strong'}">${room(l)}</span>`,
    l.place && `<span class="tag"><i style="background:${color(l)}"></i>${M.PLACES[l.place].name}</span>`,
    l.week && l.week !== 'all' && `<span class="tag">${l.week === 'upper' ? 'верхняя' : 'нижняя'} неделя</span>`,
  ].filter(Boolean).join('');
  const sub = [l.kind, l.teacher].filter(Boolean).map(esc).join(', ');
  return `<button class="card lesson ${l.off ? 'is-off' : ''} ${live ? 'is-live' : ''}" data-act="lesson" data-ids="${l.parts.map((p) => esc(p.id)).join(',')}">
    <span class="l-time"><b>${M.short(l.start)}</b><small>${M.short(l.end)}</small>${l.parts.length > 1 ? `<em>${M.plural(l.parts.length, 'пара', 'пары', 'пар')}</em>` : ''}</span>
    <span class="l-bar" style="background:${color(l)}"></span>
    <span class="l-main"><b>${esc(l.title)}</b>${sub ? `<small>${sub}</small>` : ''}${tags ? `<span class="tags">${tags}</span>` : ''}</span></button>`;
}

function eventCard(e, withDate = false) {
  const time = e.time ? `${M.short(e.time)}${e.timeEnd ? `–${M.short(e.timeEnd)}` : ''}` : '';
  const meta = [time || (withDate ? '' : 'весь день'), e.place && esc(e.place)].filter(Boolean).join(', ');
  const left = e.dateEnd
    ? `<b>${M.parse(e.date).getDate()}–${M.parse(e.dateEnd).getDate()}</b>` : `<b>${M.parse(e.date).getDate()}</b>`;
  const ongoing = e.date <= M.today() && M.today() <= (e.dateEnd || e.date);
  return `<button class="card event" data-act="event" data-id="${esc(e.id)}">
    ${withDate ? `<span class="e-date">${left}<small>${M.DAYS_SHORT[M.dow(e.date) - 1]}${e.dateEnd ? `–${M.DAYS_SHORT[M.dow(e.dateEnd) - 1]}` : ''}</small></span>` : `<span class="e-ico">${icon('star')}</span>`}
    <span class="l-main"><b>${esc(e.title)}</b>${meta ? `<small>${meta}</small>` : ''}
      <span class="tags"><span class="tag who-${e.who}">${e.who === 'both' ? 'Вместе' : M.PEOPLE[e.who].name}</span>${withDate ? `<span class="tag">${ongoing ? (e.dateEnd ? 'идёт сейчас' : 'сегодня') : M.relDay(e.date)}</span>` : ''}</span></span></button>`;
}

/* ---------- Экраны ---------- */

function personView(who) {
  const p = M.PEOPLE[who];
  const body = ui.mode === 'week' ? weekList(who) : dayList(who);
  return `${head(p.name)}${weekStrip()}
    <div class="bar-row"><div class="seg"><button data-act="mode" data-mode="day" class="${ui.mode === 'day' ? 'on' : ''}">День</button><button data-act="mode" data-mode="week" class="${ui.mode === 'week' ? 'on' : ''}">Неделя</button></div>
    ${who === 'y' ? parityChip(ui.date) : ''}</div>${body}`;
}

function dayList(who) {
  const bl = M.blocks(M.lessonsOn(db, who, ui.date)), ev = M.eventsOn(db, ui.date, who);
  let list = '', prev = null;
  for (const l of bl) {
    if (prev && !l.off) {
      const gap = M.mins(l.start) - M.mins(prev.end);
      if (gap > 45) list += `<p class="gap">окно ${M.duration(gap)}</p>`;
    }
    list += lessonCard(l);
    if (!l.off) prev = l;
  }
  const o = M.other(who), s = M.summary(db, o, ui.date);
  return `${hero(who)}
    ${ev.length ? `<h2 class="section-title">События</h2><div class="list">${ev.map((e) => eventCard(e)).join('')}</div>` : ''}
    ${bl.length ? `<h2 class="section-title">Пары</h2><div class="list">${list}</div>` : ''}
    <button class="card peer p-${o}" data-act="tab" data-tab="${o}"><span class="e-ico">${icon(o === 'a' ? 'cap' : 'brush')}</span>
      <span class="l-main"><small>${M.PEOPLE[o].at} в этот день</small><b>${esc(s.text)}${s.count ? `, ${M.plural(s.count, 'пара', 'пары', 'пар')}` : ''}</b></span>${icon('right')}</button>`;
}

function weekList(who) {
  const mon = M.monday(ui.date);
  return `<div class="list mt">${Array.from({ length: 7 }, (_, i) => M.addDays(mon, i)).map((d, i) => {
    const bl = M.blocks(M.lessonsOn(db, who, d)), ev = M.eventsOn(db, d, who), br = M.breakOn(db, who, d);
    if (i === 6 && !bl.length && !ev.length) return '';
    const rows = [
      ...ev.map((e) => [e.time || '', `<span class="w-row"><time>${e.time ? M.short(e.time) : '•'}</time><b class="ev">${esc(e.title)}</b></span>`]),
      ...bl.map((l) => [l.start, `<span class="w-row ${l.off ? 'is-off' : ''}"><time>${M.short(l.start)}</time><i style="background:${color(l)}"></i><b>${esc(l.title)}</b><small>${esc(l.room || (l.place === 'online' ? 'онлайн' : ''))}</small></span>`]),
    ].sort((x, y) => x[0].localeCompare(y[0])).map((x) => x[1]).join('');
    return `<button class="card w-day ${d === M.today() ? 'is-today' : ''}" data-act="open-day" data-date="${d}">
      <span class="w-head"><b>${cap(M.DAYS[i])}</b><small>${M.dayMonth(d)}</small></span>${rows || `<span class="w-row muted">${esc(br ? br.title || 'Каникулы' : 'Свободно')}</span>`}</button>`;
  }).join('')}</div>`;
}

/** Две дорожки дня на одной шкале: сразу видно, кто когда занят. */
function lanes() {
  const b = { a: M.busy(db, 'a', ui.date), y: M.busy(db, 'y', ui.date) };
  const all = [...b.a, ...b.y];
  const from = Math.min(8, ...all.map((x) => Math.floor(M.mins(x.start) / 60))) * 60;
  const to = Math.max(20, ...all.map((x) => Math.ceil(M.mins(x.end) / 60))) * 60;
  const pos = (t) => ((M.mins(t) - from) / (to - from)) * 100;
  const now = M.nowTime(), n = M.mins(now), showNow = ui.date === M.today() && n >= from && n <= to;
  const row = (p) => {
    const s = M.summary(db, p, ui.date);
    return `<button class="lane p-${p}" data-act="tab" data-tab="${p}"><span class="lane-top"><b>${M.PEOPLE[p].name}</b><small>${esc(s.text)}</small></span>
      <span class="lane-track">${b[p].map((x) => `<i class="${x.event ? 'ev' : ''}" style="left:${pos(x.start)}%;width:${pos(x.end) - pos(x.start)}%"></i>`).join('')}${showNow ? `<u style="left:${pos(now)}%"></u>` : ''}</span></button>`;
  };
  const marks = [];
  for (let h = from / 60; h <= to / 60; h += 3) marks.push(`<span style="left:${((h * 60 - from) / (to - from)) * 100}%">${h}</span>`);
  return `<section class="card lanes">${row('a')}${row('y')}<div class="scale">${marks.join('')}</div>${M.eventsOn(db, ui.date).filter((e) => !e.time || e.dateEnd).map((e) => `<p class="free allday">${icon('star')}<span>${esc(e.title)}${e.who === 'both' ? '' : `, ${M.PEOPLE[e.who].name}`}</span></p>`).join('') || `<p class="free">${icon('sun')}${M.bothFree(db, ui.date)}</p>`}</section>`;
}

function usView() {
  const t = M.today();
  const sorted = [...db.events].sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const next = sorted.filter((e) => (e.dateEnd || e.date) >= t), past = sorted.filter((e) => (e.dateEnd || e.date) < t).reverse();
  let month = '', list = '';
  for (const e of next) {
    const d = M.parse(e.date < t ? t : e.date), key = `${M.MONTHS_NOM[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ''}`;
    if (key !== month) { list += `${month ? '</div>' : ''}<h2 class="section-title">${key}</h2><div class="list">`; month = key; }
    list += eventCard(e, true);
  }
  if (month) list += '</div>';
  return `${head('Вместе')}${weekStrip()}${lanes()}
    ${list || `<section class="empty"><span class="e-ico">${icon('star')}</span><h3>Пока ничего не запланировано</h3><p>Сюда удобно записывать поездки, дни рождения, врачей и билеты. Событие увидите оба.</p><button class="btn btn-primary" data-act="add">Добавить событие</button></section>`}
    ${past.length ? `<button class="link-btn" data-act="past">${ui.past ? 'Скрыть прошедшие' : `Прошедшие (${past.length})`}</button>${ui.past ? `<div class="list mt dim">${past.map((e) => eventCard(e, true)).join('')}</div>` : ''}` : ''}`;
}

function welcome() {
  return `<form class="welcome" id="join">
    <h1 class="title">Расписание<br><em>на двоих</em></h1>
    <p class="lead">Пары Артёма, пары Юли и общие планы. Введите код, и всё появится на этом телефоне.</p>
    <div class="seg big" role="radiogroup" aria-label="Чей это телефон">
      <button type="button" data-who="a">Я Артём</button><button type="button" data-who="y">Я Юля</button></div>
    <input class="code-input glass" name="code" placeholder="XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="14" aria-label="Код доступа" />
    <p class="err" role="alert"></p>
    <button class="btn btn-primary">Открыть</button></form>`;
}

/* ---------- Отрисовка ---------- */

let enter = true;
function render() {
  const v = $('#view');
  document.body.dataset.tab = me.code ? ui.tab : 'us';
  $('#dock').hidden = !me.code;
  if (!me.code) { if (!$('#join')) { v.innerHTML = welcome(); bindJoin(); } return; }
  v.innerHTML = ui.tab === 'us' ? usView() : personView(ui.tab);
  v.classList.toggle('enter', enter);
  if (enter) { v.style.animation = 'none'; void v.offsetWidth; v.style.animation = ''; }
  enter = false;
  const tabs = $$('.tab'), i = tabs.findIndex((t) => t.dataset.tab === ui.tab);
  tabs.forEach((t, k) => { t.classList.toggle('active', k === i); t.setAttribute('aria-current', k === i ? 'page' : 'false'); });
  $('#lens').style.transform = `translateX(${i * 100}%)`;
}
const go = (patch, scroll = true) => { Object.assign(ui, patch); enter = true; render(); if (scroll) scrollTo(0, 0); };

function bindJoin() {
  const f = $('#join'), err = $('.err', f), inp = f.code;
  let who = me.who;
  $$('[data-who]', f).forEach((b) => { b.onclick = () => { who = b.dataset.who; $$('[data-who]', f).forEach((x) => x.classList.toggle('on', x === b)); err.textContent = ''; }; });
  inp.oninput = () => { inp.value = (cloud.cleanCode(inp.value).slice(0, 12).match(/.{1,4}/g) || []).join('-'); };
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (!who) { err.textContent = 'Выберите, чей это телефон'; return; }
    const btn = $('.btn', f); btn.disabled = true; btn.textContent = 'Открываю…'; err.textContent = '';
    try {
      me.code = await cloud.join(inp.value); me.who = who; saveMe();
      inp.blur(); go({ tab: who }); start();
    } catch (x) { err.textContent = /offline|network/i.test(x.message) ? 'Нет интернета, попробуйте ещё раз' : x.message; }
    btn.disabled = false; btn.textContent = 'Открыть';
  };
}

/* ---------- Шторки ---------- */

function lessonSheet(ids) {
  const parts = ids.map((id) => db.lessons.find((l) => l.id === id)).filter(Boolean);
  if (!parts.length) return;
  const l = M.blocks(parts.map((p) => ({ ...p, off: (p.skip || []).includes(ui.date) })))[0], date = ui.date;
  const row = (ic, t) => (t ? `<div class="info">${icon(ic)}<span>${t}</span></div>` : '');
  openSheet({
    title: l.title,
    body: `<div class="field-group pad">
        ${row('clock', `${cap(M.DAYS[l.day - 1])}, ${M.short(l.start)}–${M.short(l.end)}`)}
        ${row('weeks', l.week === 'upper' ? 'Только верхняя неделя' : l.week === 'lower' ? 'Только нижняя неделя' : '')}
        ${row('pin', where(l))}${row('user', esc([l.kind, l.teacher].filter(Boolean).join(', ')))}
        ${row('note', esc(l.note || '').replace(/\n/g, '<br>'))}</div>
      <div class="stack mt">
        <button class="btn btn-soft" data-skip>${icon(l.off ? 'sun' : 'off')}${l.off ? 'Вернуть пару' : 'Отменить'} ${M.dayMonth(date)}</button>
        ${parts.map((p) => `<button class="btn btn-soft" data-edit="${esc(p.id)}">${icon('edit')}Изменить${parts.length > 1 ? ` пару в ${M.short(p.start)}` : ''}</button>`).join('')}</div>`,
    onMount: (el, close) => {
      $('[data-skip]', el).onclick = () => {
        parts.forEach((p) => save('lessons', { ...p, skip: l.off ? (p.skip || []).filter((d) => d !== date) : [...(p.skip || []), date] }));
        close();
      };
      $$('[data-edit]', el).forEach((b) => { b.onclick = () => { close(); lessonForm(parts.find((p) => p.id === b.dataset.edit)); }; });
    },
  });
}

function settings() {
  const mon = M.monday(M.today()), up = M.isUpper(mon, db.anchors);
  const st = { online: 'Синхронизация работает', offline: 'Нет связи, изменения отправятся позже', denied: 'Нет доступа, введите код заново' }[ui.status];
  const code = me.code.match(/.{4}/g).join('-');
  const closeMe = openSheet({
    title: 'Настройки',
    body: `<p class="form-title">Этот телефон</p>
      <div class="seg wide" data-seg="who"><button data-v="a" class="${me.who === 'a' ? 'on' : ''}">Артём</button><button data-v="y" class="${me.who === 'y' ? 'on' : ''}">Юля</button></div>
      <p class="form-title">Неделя с ${M.dayMonth(mon)} у Юли</p>
      <div class="seg wide" data-seg="week"><button data-v="1" class="${up === true ? 'on' : ''}">Верхняя</button><button data-v="" class="${up === false ? 'on' : ''}">Нижняя</button></div>
      <p class="hint">Дальше недели чередуются сами.</p>
      <p class="form-title">Каникулы и сессия</p>
      <div class="field-group">${[...db.breaks].sort((a, b) => a.from.localeCompare(b.from)).map((b) => `<button class="row-btn" data-break="${esc(b.id)}"><span><b>${esc(b.title || 'Каникулы')}</b><small>${b.who === 'both' ? 'Оба' : M.PEOPLE[b.who].name}, ${M.dayMonth(b.from)} – ${M.dayMonth(b.to)}</small></span>${icon('right')}</button>`).join('')}
        <button class="row-btn add" data-break="">${icon('plus')}Добавить период без пар</button></div>
      <p class="form-title">Новый семестр</p>
      <div class="field-group"><button class="row-btn" data-end="a"><span><b>Завершить семестр Артёма</b><small>Пары останутся в прошлом, дальше чистый лист</small></span>${icon('right')}</button>
        <button class="row-btn" data-end="y"><span><b>Завершить семестр Юли</b><small>То же для её расписания</small></span>${icon('right')}</button></div>
      <p class="form-title">Код для второго телефона</p>
      <div class="field-group"><button class="row-btn" data-copy><span><b class="code">${code}</b><small>Нажмите, чтобы скопировать. Не публикуйте: он открывает расписание.</small></span>${icon('copy')}</button></div>
      <div class="info status ${ui.status}">${icon('cloud')}<span>${st}</span></div>
      <button class="btn btn-ghost" data-leave>${icon('exit')}Выйти на этом телефоне</button>
      <p class="hint center">Версия ${VERSION}</p>`,
    onMount: (el, close) => {
      $$('[data-seg] button', el).forEach((b) => {
        b.onclick = () => {
          $$('button', b.parentNode).forEach((x) => x.classList.toggle('on', x === b));
          if (b.parentNode.dataset.seg === 'who') { me.who = b.dataset.v; saveMe(); return; }
          const upper = !!b.dataset.v;
          if (upper === M.isUpper(mon, db.anchors)) return;
          try { cloud.setAnchors([...db.anchors.filter((a) => a.from !== mon), { from: mon, upper }], fail); } catch (e) { fail(e); }
        };
      });
      $$('[data-break]', el).forEach((b) => { b.onclick = () => { close(); breakForm(db.breaks.find((x) => x.id === b.dataset.break)); }; });
      $$('[data-end]', el).forEach((b) => { b.onclick = async () => {
        const who = b.dataset.end, t = M.today(), y = M.addDays(t, -1);
        const active = db.lessons.filter((l) => l.who === who && (!l.until || l.until >= t));
        close();
        if (!await confirmSheet({ title: 'Завершить семестр?', text: `Со сегодняшнего дня из расписания ${M.PEOPLE[who].gen} уйдёт ${M.plural(active.length, 'пара', 'пары', 'пар')}. Прошедшие дни не изменятся.`, ok: 'Завершить семестр' })) return;
        if (active.every((l) => save('lessons', { ...l, until: y }))) toast('Семестр завершён', { action: 'Вернуть', onAction: () => active.forEach((l) => save('lessons', l)), timeout: 8000 });
      }; });
      $('[data-copy]', el).onclick = async () => { try { await navigator.clipboard.writeText(code); toast('Код скопирован'); } catch { toast('Не скопировалось, перепишите вручную'); } };
      $('[data-leave]', el).onclick = async () => {
        close();
        if (!await confirmSheet({ title: 'Выйти?', text: 'Расписание останется в облаке. Чтобы вернуться, понадобится код.', ok: 'Выйти' })) return;
        cloud.leave(); me.code = null; saveMe(); delete localStorage['rasp.db'];
        Object.assign(db, { lessons: [], events: [], breaks: [], anchors: [] }); render();
      };
    },
  });
  return closeMe;
}

/* ---------- Действия ---------- */

const ACT = {
  tab: (d) => go({ tab: d.tab }),
  day: (d) => go({ date: d.date }, false),
  week: (d) => go({ date: M.addDays(ui.date, +d.n) }, false),
  today: () => go({ date: M.today() }),
  mode: (d) => go({ mode: d.mode }, false),
  'open-day': (d) => go({ date: d.date, mode: 'day' }),
  past: () => { ui.past = !ui.past; render(); },
  settings,
  lesson: (d) => lessonSheet(d.ids.split(',')),
  event: (d) => { const e = db.events.find((x) => x.id === d.id); if (e) eventForm(e); },
  add: () => {
    if (ui.tab === 'us') return eventForm({ who: 'both', date: ui.date < M.today() ? M.today() : ui.date });
    openSheet({
      title: 'Что добавить?',
      body: `<div class="stack"><button class="btn btn-primary" data-k="event">${icon('star')}Событие ${M.dayMonth(ui.date)}</button>
        <button class="btn btn-soft" data-k="lesson">${icon('cap')}Пару в расписание</button></div>`,
      onMount: (el, close) => $$('[data-k]', el).forEach((b) => { b.onclick = () => {
        close();
        if (b.dataset.k === 'event') eventForm({ who: ui.tab, date: ui.date }); else lessonForm({ who: ui.tab, day: M.dow(ui.date) });
      }; }),
    });
  },
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b) ACT[b.dataset.act]?.(b.dataset);
});

// Свайп по экрану листает дни (в режиме недели — недели)
let sx = 0, sy = 0;
$('#view').addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
$('#view').addEventListener('touchend', (e) => {
  if (!me.code) return;
  const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
  if (sx < 24 || Math.abs(dx) < 70 || Math.abs(dy) > 45) return;
  const step = ui.mode === 'week' && ui.tab !== 'us' ? 7 : 1;
  go({ date: M.addDays(ui.date, dx < 0 ? step : -step) }, false);
}, { passive: true });

/* ---------- Запуск ---------- */

let retry;
async function start() {
  clearTimeout(retry);
  try {
    await cloud.connect(me.code, (part) => {
      Object.assign(db, part);
      localStorage['rasp.db'] = JSON.stringify(db);
      render();
    }, (s) => { ui.status = s; });
  } catch (e) { console.error(e); ui.status = 'offline'; retry = setTimeout(start, 8000); }
}

// Раз в 30 секунд обновляем «ещё 25 мин», а после полуночи переходим на новый день
function tick() {
  if (!me.code || document.hidden) return;
  const t = M.today();
  if (t !== shownToday) { if (ui.date === shownToday) ui.date = t; shownToday = t; }
  render();
}
setInterval(tick, 30000);
document.addEventListener('visibilitychange', tick);

const TABS = { a: ['cap', 'Артём'], y: ['brush', 'Юля'], us: ['star', 'Вместе'] };
$$('.tab').forEach((t) => { const [i, n] = TABS[t.dataset.tab]; t.innerHTML = `${icon(i)}<span>${n}</span>`; });
$('.fab').innerHTML = icon('plus');
render();
if (me.code) start();
if ('serviceWorker' in navigator && localStorage['rasp.emu'] !== '1') navigator.serviceWorker.register('sw.js');
