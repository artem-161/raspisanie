// Логика без интерфейса: даты, верхняя/нижняя неделя, что у кого в конкретный день.
// Даты — строки 'ГГГГ-ММ-ДД', время — 'ЧЧ:ММ'.

export const PEOPLE = {
  a: { name: 'Артём', gen: 'Артёма', at: 'У Артёма' },
  y: { name: 'Юля', gen: 'Юли', at: 'У Юли' },
};
export const other = (p) => (p === 'a' ? 'y' : 'a');

// Корпуса и цвета — как в легенде Юлиного расписания
export const PLACES = {
  bud: { name: 'Буденновский, 39', color: '#cf62c2' },
  gor: { name: 'М. Горького, 75/87', color: '#4f97d8' },
  sad: { name: 'Б. Садовая, 105/42', color: '#dfae35' },
  fil: { name: 'Филимоновская, 137', color: '#8d60d6' },
  online: { name: 'Онлайн', color: '#8c95a8' },
};

export const BELLS = {
  a: [['08:00', '09:35'], ['09:50', '11:25'], ['11:55', '13:30'], ['13:45', '15:20'], ['15:50', '17:25'], ['17:40', '19:15'], ['19:30', '21:00']],
  y: [['08:00', '09:35'], ['09:50', '11:25'], ['11:55', '13:30'], ['13:45', '15:20'], ['15:50', '17:25'], ['17:35', '19:10']],
};

export const DAYS = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
export const DAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export const MONTHS_NOM = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

/* ---------- Даты ---------- */

const pad = (n) => String(n).padStart(2, '0');
export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const today = () => toISO(new Date());
export const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return toISO(d); };
/** 1 — понедельник … 7 — воскресенье */
export const dow = (s) => parse(s).getDay() || 7;
export const monday = (s) => addDays(s, 1 - dow(s));
export const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
export const dayMonth = (s) => `${parse(s).getDate()} ${MONTHS[parse(s).getMonth()]}`;
export const mins = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const short = (t) => t.replace(/^0/, '');

export function plural(n, one, few, many) {
  const a = n % 10, b = n % 100;
  return `${n} ${a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many}`;
}
export function duration(m) {
  const h = Math.floor(m / 60), r = m % 60;
  return [h && `${h} ч`, r && `${r} мин`].filter(Boolean).join(' ') || '0 мин';
}
export function relDay(s, base = today()) {
  const n = diffDays(base, s);
  if (n === 0) return 'сегодня';
  if (n === 1) return 'завтра';
  if (n === 2) return 'послезавтра';
  if (n === -1) return 'вчера';
  return n > 0 ? `через ${plural(n, 'день', 'дня', 'дней')}` : `${plural(-n, 'день', 'дня', 'дней')} назад`;
}

/* ---------- Верхняя / нижняя неделя ---------- */

/**
 * anchors: [{ from: понедельник, upper: true|false }]. От каждой опорной недели идёт чередование,
 * пока не начнётся следующая: так учитываются сбои после каникул (две верхние подряд).
 */
export function isUpper(date, anchors) {
  if (!anchors?.length) return null;
  const mon = monday(date);
  const sorted = [...anchors].sort((a, b) => a.from.localeCompare(b.from));
  const base = sorted.filter((a) => a.from <= mon).pop() || sorted[0];
  const weeks = Math.round(diffDays(base.from, mon) / 7);
  return weeks % 2 === 0 ? base.upper : !base.upper;
}

/* ---------- Что в этот день ---------- */

export const breakOn = (db, who, date) =>
  db.breaks.find((b) => (b.who === who || b.who === 'both') && b.from <= date && date <= b.to) || null;

/** Пары человека на дату (с пометкой off, если в этот день отменены). В каникулы — пусто. */
export function lessonsOn(db, who, date) {
  if (breakOn(db, who, date)) return [];
  const d = dow(date), upper = isUpper(date, db.anchors);
  return db.lessons
    .filter((l) => l.who === who && l.day === d
      && (!l.from || l.from <= date) && (!l.until || date <= l.until)
      && (!l.week || l.week === 'all' || upper === null || (l.week === 'upper') === upper))
    .map((l) => ({ ...l, off: (l.skip || []).includes(date) }))
    .sort((a, b) => a.start.localeCompare(b.start));
}

/** Одинаковые пары подряд склеиваются в один блок. */
export function blocks(lessons) {
  const out = [];
  const key = (l) => [l.title, l.kind, l.teacher, l.room, l.place, l.off].join('|');
  for (const l of lessons) {
    const last = out[out.length - 1];
    const gap = last ? mins(l.start) - mins(last.end) : 0;
    if (last && key(last) === key(l) && gap >= 0 && gap <= 30) {
      last.end = l.end;
      last.parts.push(l);
      if (last.week !== l.week) last.week = 'all';
      if (l.note && !last.note?.includes(l.note)) last.note = [last.note, l.note].filter(Boolean).join('\n');
    } else out.push({ ...l, parts: [l] });
  }
  return out;
}

export const eventsOn = (db, date, who) => db.events
  .filter((e) => e.date <= date && date <= (e.dateEnd || e.date) && (!who || e.who === 'both' || e.who === who))
  .sort((a, b) => (a.time || '').localeCompare(b.time || ''));

/** Занятые промежутки человека: пары и события с временем. */
export function busy(db, who, date) {
  const out = lessonsOn(db, who, date).filter((l) => !l.off).map((l) => ({ start: l.start, end: l.end, title: l.title }));
  for (const e of eventsOn(db, date, who)) {
    if (!e.time || e.dateEnd) continue;
    const m = Math.min(mins(e.time) + 60, 1439);
    out.push({ start: e.time, end: e.timeEnd || `${pad(Math.floor(m / 60))}:${pad(m % 60)}`, title: e.title, event: true });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

/** Сколько звонковых пар занято (длинное занятие может занимать несколько). */
const pairCount = (who, ls) => Math.max(ls.length, BELLS[who].filter(([s, e]) => ls.some((l) => l.start < e && s < l.end)).length);

/** Сводка: сколько пар и с какого по какой час. */
export function summary(db, who, date) {
  const br = breakOn(db, who, date);
  if (br) return { text: br.title || 'Каникулы', free: true };
  const ls = lessonsOn(db, who, date).filter((l) => !l.off);
  if (!ls.length) return { text: 'Пар нет', free: true };
  const end = ls.map((l) => l.end).sort().pop();
  return { text: `${short(ls[0].start)}–${short(end)}`, count: pairCount(who, ls), start: ls[0].start, end };
}

export function bothFree(db, date) {
  const all = [...busy(db, 'a', date), ...busy(db, 'y', date)];
  if (!all.length) return 'Оба свободны весь день';
  return `Оба свободны после ${short(all.map((x) => x.end).sort().pop())}`;
}
