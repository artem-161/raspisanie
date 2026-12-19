// Формы: пара, событие, каникулы.
import * as M from './model.js';
import { icon } from './icons.js';
import { esc, $, $$, openSheet } from './ui.js';
import { save, removeItem, newId } from './app.js';

const opt = (v, t, cur) => `<option value="${esc(v)}" ${String(cur ?? '') === String(v) ? 'selected' : ''}>${esc(t)}</option>`;
const field = (label, inner) => `<label class="field"><span>${label}</span>${inner}</label>`;
const text = (name, v, ph = '') => `<input name="${name}" value="${esc(v || '')}" placeholder="${esc(ph)}" autocomplete="off" />`;
const pick = (type, name, v) => `<input type="${type}" name="${name}" value="${esc(v || '')}" />`;
const seg = (name, items, cur) => `<div class="seg wide" data-name="${name}">${items.map(([v, t]) => `<button type="button" data-v="${v}" class="${v === cur ? 'on' : ''}">${t}</button>`).join('')}</div>`;

/** Общая оболочка: собирает поля, проверяет, сохраняет, умеет удалять. */
function form({ title, col, item, body, read, removed, onMount }) {
  openSheet({
    title,
    body: `<form class="form" novalidate>${body}<p class="err" role="alert"></p>
      <button class="btn btn-primary">Сохранить</button>
      ${item.id ? `<button type="button" class="btn btn-ghost danger" data-del>${icon('trash')}Удалить</button>` : ''}</form>`,
    onMount: (el, close) => {
      const f = $('form', el);
      $$('.seg[data-name] button', f).forEach((b) => { b.onclick = () => $$('button', b.parentNode).forEach((x) => x.classList.toggle('on', x === b)); });
      onMount?.(f);
      f.onsubmit = (e) => {
        e.preventDefault();
        const v = Object.fromEntries([...new FormData(f)].map(([k, x]) => [k, x.trim()]));
        $$('.seg[data-name]', f).forEach((s) => { v[s.dataset.name] = $('.on', s)?.dataset.v; });
        const res = read(v);
        if (typeof res === 'string') { $('.err', f).textContent = res; return; }
        if (save(col, { ...item, ...res, id: item.id || newId() })) close();
      };
      const del = $('[data-del]', f);
      if (del) del.onclick = () => { close(); removeItem(col, item, removed); };
    },
  });
}

export function lessonForm(l) {
  const bells = M.BELLS[l.who];
  const at = bells.findIndex(([s]) => s === l.start);
  form({
    title: l.id ? 'Изменить пару' : `Новая пара ${M.PEOPLE[l.who].gen}`, col: 'lessons', item: l, removed: 'Пара удалена из расписания',
    body: `<div class="field-group">${field('Предмет', text('title', l.title, 'Например, Живопись'))}
        ${field('Вид', `<select name="kind">${['', 'Лекция', 'Семинар', 'Практика'].map((k) => opt(k, k || 'Не указан', l.kind)).join('')}</select>`)}
        ${field('Преподаватель', text('teacher', l.teacher, 'Фамилия И. О.'))}</div>
      <div class="field-group">${field('День', `<select name="day">${M.DAYS.map((d, i) => opt(i + 1, d, l.day)).join('')}</select>`)}
        ${field('Пара', `<select name="bell"><option value="">своё время</option>${bells.map(([s, e], i) => opt(i, `${i + 1}-я, ${M.short(s)}–${M.short(e)}`, at < 0 ? '' : at)).join('')}</select>`)}
        ${field('Начало', pick('time', 'start', l.start))}${field('Конец', pick('time', 'end', l.end))}</div>
      ${l.who === 'y' ? `<p class="form-title">Неделя</p>${seg('week', [['all', 'Каждая'], ['upper', 'Верхняя'], ['lower', 'Нижняя']], l.week || 'all')}` : ''}
      <div class="field-group">${field('Аудитория', text('room', l.room, 'Например, 305'))}
        ${field('Корпус', `<select name="place">${opt('', 'Не указан', l.place)}${Object.entries(M.PLACES).map(([k, p]) => opt(k, p.name, l.place)).join('')}</select>`)}
        <label class="field check"><span>Выделить аудиторию</span><input type="checkbox" name="mark" ${l.mark ? 'checked' : ''} /></label></div>
      <div class="field-group">${field('Идёт с', pick('date', 'from', l.from))}${field('По', pick('date', 'until', l.until))}</div>
      <p class="hint">Даты нужны, если курс начинается позже или уже закончился.</p>
      <div class="field-group"><label class="field"><textarea name="note" rows="2" placeholder="Заметка">${esc(l.note || '')}</textarea></label></div>`,
    onMount: (f) => {
      f.bell.onchange = () => { const b = bells[f.bell.value]; if (f.bell.value !== '' && b) { f.start.value = b[0]; f.end.value = b[1]; } };
      f.start.oninput = f.end.oninput = () => { f.bell.value = ''; };
    },
    read: ({ bell, ...v }) => {
      if (!v.title) return 'Напишите название предмета';
      if (!v.start || !v.end) return 'Укажите время начала и конца';
      if (v.end <= v.start) return 'Конец должен быть позже начала';
      if (v.from && v.until && v.until < v.from) return 'Дата «по» раньше даты «с»';
      return { ...v, day: +v.day, mark: !!v.mark, week: v.week || 'all' };
    },
  });
}

export function eventForm(e) {
  form({
    title: e.id ? 'Событие' : 'Новое событие', col: 'events', item: e, removed: 'Событие удалено',
    body: `${seg('who', [['a', 'Артём'], ['y', 'Юля'], ['both', 'Вместе']], e.who)}
      <div class="field-group">${field('Что', text('title', e.title, 'Например, билеты в театр'))}${field('Где', text('place', e.place, 'Необязательно'))}</div>
      <div class="field-group">${field('Дата', pick('date', 'date', e.date))}${field('По какое', pick('date', 'dateEnd', e.dateEnd))}
        ${field('Начало', pick('time', 'time', e.time))}${field('Конец', pick('time', 'timeEnd', e.timeEnd))}</div>
      <p class="hint">Второе число заполняйте для поездок на несколько дней. Без времени событие считается на весь день.</p>
      <div class="field-group"><label class="field"><textarea name="note" rows="3" placeholder="Заметка: что взять, адрес, номер брони">${esc(e.note || '')}</textarea></label></div>`,
    read: (v) => {
      if (!v.title) return 'Напишите, что запланировано';
      if (!v.date) return 'Выберите дату';
      if (v.dateEnd && v.dateEnd < v.date) return 'Последний день раньше первого';
      if (v.dateEnd === v.date) v.dateEnd = '';
      if (v.timeEnd && !v.time) return 'Укажите время начала';
      if (!v.dateEnd && v.timeEnd && v.timeEnd <= v.time) return 'Конец должен быть позже начала';
      return v;
    },
  });
}

export function breakForm(b = { who: 'both' }) {
  form({
    title: b.id ? 'Период без пар' : 'Новый период без пар', col: 'breaks', item: b, removed: 'Период удалён',
    body: `${seg('who', [['a', 'Артём'], ['y', 'Юля'], ['both', 'Оба']], b.who)}
      <div class="field-group">${field('Название', text('title', b.title, 'Каникулы, сессия'))}${field('С', pick('date', 'from', b.from))}${field('По', pick('date', 'to', b.to))}</div>`,
    read: (v) => (!v.from || !v.to ? 'Укажите обе даты' : v.to < v.from ? 'Дата «по» раньше даты «с»' : v),
  });
}
