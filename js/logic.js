// Ren forretningslogik uden DOM – kan testes i Node (node --test).
// Datoer håndteres som ISO-strenge "YYYY-MM-DD" i tidszonen Europe/Copenhagen.

export const TZ = 'Europe/Copenhagen';
export const DAILY_TASKS = ['wheat', 'pushups'];
export const WORKOUT_TYPES = ['run', 'strength', 'other'];

export const DEFAULT_PLAN_B = [
  { if: 'Sygt barn / dårlig nat', then: '15 min hjemme (minimum)' },
  { if: 'Arbejde blokerer onsdag', then: 'Løb torsdag eller fredag' },
  { if: 'Lørdag falder', then: 'Lang tur søndag' },
  { if: 'Dårligt vejr', then: 'Løb i regntøj, ved storm 30 min indendørs' },
  { if: 'Brød/kage på arbejdet', then: 'Spis medbragt alternativ' },
];

export const DEFAULT_SETTINGS = {
  planB: DEFAULT_PLAN_B,
  bedtime: '22:30',
  raceDate: '2027-09-04',
  theme: 'dark',
};

// ---------- Datoer ----------

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86400000;

function tzParts(now) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const g = (t) => parts.find((p) => p.type === t).value;
  return { date: `${g('year')}-${g('month')}-${g('day')}`, h: Number(g('hour')), m: Number(g('minute')) };
}

/** Dagens dato i København som "YYYY-MM-DD". */
export function todayISO(now = new Date()) { return tzParts(now).date; }

/** Minutter efter midnat i København. */
export function minutesNow(now = new Date()) { const p = tzParts(now); return p.h * 60 + p.m; }

function toUTC(iso) { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); }
export function isISODate(s) { return typeof s === 'string' && ISO_RE.test(s) && !Number.isNaN(toUTC(s)) && new Date(toUTC(s)).toISOString().slice(0, 10) === s; }
export function addDays(iso, n) { return new Date(toUTC(iso) + n * DAY_MS).toISOString().slice(0, 10); }
export function diffDays(a, b) { return Math.round((toUTC(b) - toUTC(a)) / DAY_MS); }
/** 0 = mandag … 6 = søndag */
export function weekday(iso) { return (new Date(toUTC(iso)).getUTCDay() + 6) % 7; }
/** Mandagen i ugen der indeholder iso. */
export function weekStart(iso) { return addDays(iso, -weekday(iso)); }
export function weekDays(monday) { return Array.from({ length: 7 }, (_, i) => addDays(monday, i)); }
export function isoWeek(iso) {
  const thu = addDays(iso, 3 - weekday(iso));
  const wk1Mon = weekStart(`${thu.slice(0, 4)}-01-04`);
  return 1 + Math.floor(diffDays(wk1Mon, thu) / 7);
}
/** Kun i dag og i går kan registreres. */
export function canEdit(iso, today) { return iso === today || iso === addDays(today, -1); }

// ---------- Status ----------

export function isDone(status) { return status === 'done' || status === 'full' || status === 'min'; }

/** Effektiv status for armbøjninger+squats: højeste af manuel status og tællerne. */
export function pushStatus(day) {
  const p = day?.push;
  if (!p) return null;
  const pu = p.pushups || 0, sq = p.squats || 0;
  const derived = pu >= 100 && sq >= 100 ? 'full' : pu >= 30 && sq >= 30 ? 'min' : null;
  if (p.status === 'full' || derived === 'full') return 'full';
  if (p.status === 'min' || derived === 'min') return 'min';
  return p.status ?? null;
}

export function taskStatus(data, iso, task) {
  const day = data.days[iso];
  if (!day) return null;
  if (task === 'wheat') return day.wheat ?? null;
  if (task === 'pushups') return pushStatus(day);
  if (task === 'workout') return day.workout?.status ?? null;
  return null;
}

export function workoutDone(w) { return !!w && (w.status === 'full' || w.status === 'min'); }

/** Tidligste dato appen kender: startdato eller ældste registrering. */
export function floorDate(data, today) {
  let floor = data.startDate || today;
  for (const k of Object.keys(data.days)) if (k < floor) floor = k;
  return floor;
}

// ---------- Daglig streak ----------
// Tæller dage med fuld/minimum. Én misset dag tolereres (tæller ikke med),
// to missede dage i træk bryder. I dag er ikke misset før den er slut.

export function dailyStreak(data, task, today) {
  const floor = floorDate(data, today);
  let count = 0;
  let miss = 0;
  const todayDone = isDone(taskStatus(data, today, task));
  if (todayDone) count++;
  for (let d = addDays(today, -1); d >= floor; d = addDays(d, -1)) {
    if (isDone(taskStatus(data, d, task))) { count++; miss = 0; }
    else if (++miss >= 2) break;
  }
  const yesterday = addDays(today, -1);
  const yesterdayMissed = yesterday >= floor && !isDone(taskStatus(data, yesterday, task));
  return { count, atRisk: count > 0 && yesterdayMissed && !todayDone };
}

/** Længste daglige streak nogensinde (samme regler). */
export function bestDailyStreak(data, task, today) {
  const floor = floorDate(data, today);
  let best = 0, cur = 0, miss = 0;
  for (let d = floor; d <= today; d = addDays(d, 1)) {
    if (isDone(taskStatus(data, d, task))) { cur++; miss = 0; best = Math.max(best, cur); }
    else if (d !== today && ++miss >= 2) cur = 0;
  }
  return best;
}

// ---------- Ugemål ----------

export function weekGoals(data, monday) {
  const days = weekDays(monday);
  const wo = days.map((d) => data.days[d]?.workout);
  const monDone = workoutDone(wo[0]);
  const comeback = !monDone && workoutDone(wo[1]);
  const count = wo.filter(workoutDone).length;
  const A = monDone || comeback;
  const B = count >= 3;
  const C = wo.slice(0, 5).some((w) => workoutDone(w) && w.type === 'run');
  const D = wo.slice(5).some((w) => workoutDone(w) && w.type === 'run' && !!w.long);
  return {
    A, B, C, D,
    aStatus: monDone ? wo[0].status : comeback ? 'min' : null,
    aComeback: comeback,
    workouts: count,
    met: [A, B, C, D].filter(Boolean).length,
    all: A && B && C && D,
  };
}

/** Uger i træk med alle mål opfyldt. Én misset uge tolereres, to bryder.
 *  Indeværende uge tæller ikke som misset, før den er slut. */
export function weekStreak(data, today) {
  const cur = weekStart(today);
  const floor = weekStart(floorDate(data, today));
  let count = 0;
  let miss = 0;
  if (weekGoals(data, cur).all) count++;
  for (let w = addDays(cur, -7); w >= floor; w = addDays(w, -7)) {
    if (weekGoals(data, w).all) { count++; miss = 0; }
    else if (++miss >= 2) break;
  }
  return { count };
}

// ---------- Comeback ----------

/** En afsluttet dag hvor mindst én daglig opgave ikke blev gennemført. */
export function isDayMissed(data, iso) {
  return DAILY_TASKS.some((t) => !isDone(taskStatus(data, iso, t)));
}
export function isDayComplete(data, iso) {
  return DAILY_TASKS.every((t) => isDone(taskStatus(data, iso, t)));
}
/** Dagen efter en misset dag (inden for appens levetid). */
export function isComebackDay(data, iso, today) {
  const prev = addDays(iso, -1);
  return prev >= floorDate(data, today) && iso <= today && isDayMissed(data, prev);
}
/** Mandagsworkout misset → tirsdag er comeback for mål A. */
export function isWorkoutComebackDay(data, iso, today) {
  if (weekday(iso) !== 1) return false;
  const mon = addDays(iso, -1);
  return mon >= floorDate(data, today) && !workoutDone(data.days[mon]?.workout);
}

export function comebackCount(data, today) {
  const floor = floorDate(data, today);
  let daily = 0, workout = 0;
  for (let d = addDays(floor, 1); d <= today; d = addDays(d, 1)) {
    if (isComebackDay(data, d, today) && isDayComplete(data, d)) daily++;
    if (isWorkoutComebackDay(data, d, today) && workoutDone(data.days[d]?.workout)) workout++;
  }
  return { daily, workout, total: daily + workout };
}

// ---------- Totaler ----------

export function totals(data, today) {
  let wheatDays = 0, pushups = 0, squats = 0, km = 0, workouts = 0, runs = 0;
  for (const [iso, day] of Object.entries(data.days)) {
    if (iso > today) continue;
    if (day.wheat === 'done') wheatDays++;
    const st = pushStatus(day);
    const implied = st === 'full' ? 100 : st === 'min' ? 30 : 0;
    pushups += Math.max(day.push?.pushups || 0, implied);
    squats += Math.max(day.push?.squats || 0, implied);
    if (workoutDone(day.workout)) {
      workouts++;
      if (day.workout.type === 'run') { runs++; km += Number(day.workout.km) || 0; }
    }
  }
  return { wheatDays, pushups, squats, km: Math.round(km * 10) / 10, workouts, runs, comebacks: comebackCount(data, today).total };
}

/** 0–3: antal opgaver gennemført en dag (hvede/sukker, armb./squats, workout). */
export function dayScore(data, iso) {
  const day = data.days[iso];
  if (!day) return 0;
  return (day.wheat === 'done' ? 1 : 0) + (isDone(pushStatus(day)) ? 1 : 0) + (workoutDone(day.workout) ? 1 : 0);
}

// ---------- Vægt ----------

export function weightSeries(data) {
  return Object.entries(data.weights || {})
    .filter(([k, v]) => isISODate(k) && Number.isFinite(v))
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, kg]) => ({ date, kg }));
}

/** Lineær regression: kg som funktion af dage. */
export function linearTrend(series) {
  if (series.length < 2) return null;
  const x0 = series[0].date;
  const xs = series.map((p) => diffDays(x0, p.date));
  const ys = series.map((p) => p.kg);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  const slope = den ? num / den : 0;
  return { slope, intercept: my - slope * mx, perWeek: slope * 7 };
}

export function parseKg(input) {
  const v = Number(String(input).trim().replace(',', '.'));
  if (!Number.isFinite(v) || v < 20 || v > 400) return null;
  return Math.round(v * 10) / 10;
}

// ---------- Del ugen ----------

export function shareText(data, today) {
  const mon = weekStart(today);
  const g = weekGoals(data, mon);
  const ws = weekStreak(data, today).count;
  const wheat = dailyStreak(data, 'wheat', today).count;
  const push = dailyStreak(data, 'pushups', today).count;
  const cb = comebackCount(data, today).total;
  const mark = (b) => (b ? '✅' : '▫️');
  return [
    `Uge ${isoWeek(mon)} – på vej mod 100 km`,
    `Ugemål ${g.met}/4: ${mark(g.A)} A ${mark(g.B)} B ${mark(g.C)} C ${mark(g.D)} D (${g.workouts} workouts)`,
    `Hvede- og sukkerfri-streak: ${wheat} dage`,
    `Armbøjninger+squats-streak: ${push} dage`,
    `Ugestreak: ${ws} ${ws === 1 ? 'uge' : 'uger'}`,
    `Comebacks: ${cb}`,
  ].join('\n');
}

// ---------- Data / import ----------

export function emptyData(today) {
  return { version: 1, startDate: today, days: {}, weights: {}, settings: structuredClone(DEFAULT_SETTINGS), celebrated: [] };
}

const pick = (v, allowed) => (allowed.includes(v) ? v : undefined);
const clampInt = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(9999, Math.round(Number(v)))) : 0);

/** Validerer og normaliserer data (fx fra import). Kaster fejl ved ugyldigt format. */
export function normalizeData(raw, today) {
  if (!raw || typeof raw !== 'object' || typeof raw.days !== 'object' || raw.days === null) {
    throw new Error('Filen ligner ikke en backup fra appen.');
  }
  const out = emptyData(isISODate(raw.startDate) ? raw.startDate : today);
  for (const [iso, d] of Object.entries(raw.days)) {
    if (!isISODate(iso) || !d || typeof d !== 'object') continue;
    const day = {};
    const wheat = pick(d.wheat, ['done', 'missed']);
    if (wheat) day.wheat = wheat;
    if (d.push && typeof d.push === 'object') {
      const p = { pushups: clampInt(d.push.pushups), squats: clampInt(d.push.squats) };
      const st = pick(d.push.status, ['full', 'min', 'missed']);
      if (st) p.status = st;
      day.push = p;
    }
    if (d.workout && typeof d.workout === 'object') {
      const st = pick(d.workout.status, ['full', 'min', 'missed']);
      if (st) {
        const w = { status: st, type: pick(d.workout.type, WORKOUT_TYPES) ?? (st === 'missed' ? null : 'other') };
        const km = Number(d.workout.km);
        if (Number.isFinite(km) && km > 0) w.km = Math.round(km * 100) / 100;
        if (d.workout.long) w.long = true;
        day.workout = w;
      }
    }
    if (Object.keys(day).length) out.days[iso] = day;
  }
  if (raw.weights && typeof raw.weights === 'object') {
    for (const [iso, kg] of Object.entries(raw.weights)) {
      const v = parseKg(kg);
      if (isISODate(iso) && v !== null) out.weights[iso] = v;
    }
  }
  const s = raw.settings || {};
  if (Array.isArray(s.planB)) {
    out.settings.planB = s.planB
      .filter((p) => p && typeof p.if === 'string' && typeof p.then === 'string')
      .map((p) => ({ if: p.if.slice(0, 200), then: p.then.slice(0, 200) }));
  }
  if (/^\d{2}:\d{2}$/.test(s.bedtime)) out.settings.bedtime = s.bedtime;
  if (isISODate(s.raceDate)) out.settings.raceDate = s.raceDate;
  if (['dark', 'light'].includes(s.theme)) out.settings.theme = s.theme;
  if (Array.isArray(raw.celebrated)) out.celebrated = raw.celebrated.filter(isISODate);
  return out;
}
