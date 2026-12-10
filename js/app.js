import * as L from './logic.js';
import * as S from './store.js';

let data = S.load();
const ui = { day: 'today', weekOffset: 0, lastToday: L.todayISO() };
const $view = document.getElementById('view');

const DAYS = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag'];
const DAYS_SHORT = ['Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør', 'Søn'];
const MONTHS = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'];
const TYPE_LABEL = { run: 'Løb', strength: 'Styrke', other: 'Andet' };
const TASK_LABEL = { wheat: 'Hvede- og sukkerfri', pushups: '100 armbøjninger + 100 squats', workout: 'Morgenworkout' };

// ---------- Hjælpere ----------

const today = () => L.todayISO();
const activeDate = () => (ui.day === 'yesterday' ? L.addDays(today(), -1) : today());
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (iso) => `${Number(iso.slice(8, 10))}. ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const fmtNum = (n, d = 0) => n.toLocaleString('da-DK', { maximumFractionDigits: d });
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const haptic = () => navigator.vibrate?.(8);

function dayObj(iso) { return (data.days[iso] ??= {}); }
function tidy(iso) {
  const d = data.days[iso];
  if (!d) return;
  if (d.push && !d.push.status && !d.push.pushups && !d.push.squats) delete d.push;
  if (d.workout === null) delete d.workout;
  if (!Object.keys(d).length) delete data.days[iso];
}
function commit(iso) {
  if (iso) tidy(iso);
  S.save(data);
  render();
  checkCelebrate();
}
function guardEdit(iso) {
  if (L.canEdit(iso, today())) return true;
  toast('Du kan kun registrere i dag og i går.');
  return false;
}

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2600);
}

// ---------- Handlinger ----------

const actions = {
  day(el) { ui.day = el.dataset.day; render(); },
  wheat() {
    const iso = activeDate(); if (!guardEdit(iso)) return;
    const d = dayObj(iso);
    if (d.wheat === 'done') delete d.wheat; else d.wheat = 'done';
    haptic(); commit(iso);
  },
  push(el) {
    const iso = activeDate(); if (!guardEdit(iso)) return;
    const d = dayObj(iso);
    d.push ??= { pushups: 0, squats: 0 };
    d.push.status = d.push.status === el.dataset.status ? undefined : el.dataset.status;
    if (!d.push.status) delete d.push.status;
    haptic(); commit(iso);
  },
  count(el) {
    const iso = activeDate(); if (!guardEdit(iso)) return;
    const d = dayObj(iso);
    d.push ??= { pushups: 0, squats: 0 };
    const k = el.dataset.which;
    d.push[k] = Math.max(0, Math.min(9999, (d.push[k] || 0) + Number(el.dataset.n)));
    haptic(); commit(iso);
  },
  wtype(el) {
    const iso = activeDate(); if (!guardEdit(iso)) return;
    const d = dayObj(iso);
    const type = el.dataset.type;
    if (L.workoutDone(d.workout)) d.workout.type = type;
    else d.workout = { type, status: 'full' };
    if (type !== 'run') delete d.workout.km;
    delete d.workout.long;
    haptic(); commit(iso);
  },
  wlongrun() {
    const iso = activeDate(); if (!guardEdit(iso)) return;
    const d = dayObj(iso);
    const w = d.workout;
    if (L.workoutDone(w) && w.type === 'run' && w.long) delete w.long;
    else if (L.workoutDone(w)) { w.type = 'run'; w.long = true; }
    else d.workout = { type: 'run', status: 'full', long: true };
    haptic(); commit(iso);
  },
  wstatus(el) {
    const iso = activeDate(); if (!guardEdit(iso)) return;
    const w = data.days[iso]?.workout; if (!w) return;
    w.status = el.dataset.status;
    haptic(); commit(iso);
  },
  wlong() {
    const iso = activeDate(); if (!guardEdit(iso)) return;
    const w = data.days[iso]?.workout; if (!w) return;
    if (w.long) delete w.long; else w.long = true;
    haptic(); commit(iso);
  },
  wclear() {
    const iso = activeDate(); if (!guardEdit(iso)) return;
    delete dayObj(iso).workout;
    commit(iso);
  },
  planb(el) { openPlanB(el.dataset.task); },
  share() { shareWeek(); },
  week(el) { ui.weekOffset = Math.min(0, ui.weekOffset + Number(el.dataset.n)); render(); },
  gotoWeek(el) {
    ui.weekOffset = L.diffDays(L.weekStart(today()), el.dataset.monday) / 7;
    location.hash = '#/uge';
  },
  pbAdd() { data.settings.planB.push({ if: '', then: '' }); commit(); focusLast('.pb-if'); },
  pbDel(el) { data.settings.planB.splice(Number(el.dataset.i), 1); commit(); },
  pbReset() {
    if (!confirm('Gendan standard-listen? Dine egne planer bliver erstattet.')) return;
    data.settings.planB = structuredClone(L.DEFAULT_PLAN_B); commit(); toast('Plan B gendannet');
  },
  export() { exportData(); },
  import() { document.getElementById('import-file').click(); },
  resetAll() {
    if (!confirm('Slet ALLE data på denne enhed? Lav en eksport først.')) return;
    if (!confirm('Er du helt sikker? Det kan ikke fortrydes.')) return;
    data = S.reset(); ui.day = 'today'; render(); toast('Alle data er slettet');
  },
};

const changes = {
  km(el) {
    const iso = activeDate(); if (!guardEdit(iso)) return;
    const w = data.days[iso]?.workout; if (!w) return;
    const v = Number(el.value.replace(',', '.'));
    if (el.value.trim() === '') delete w.km;
    else if (Number.isFinite(v) && v > 0 && v < 500) w.km = Math.round(v * 100) / 100;
    else { toast('Ugyldig distance'); }
    commit(iso);
  },
  weight(el) {
    const iso = el.dataset.date;
    if (!guardEdit(iso)) return;
    if (el.value.trim() === '') { delete data.weights[iso]; commit(); return; }
    const kg = L.parseKg(el.value);
    if (kg === null) { toast('Skriv vægten i kg, fx 82,4'); return; }
    data.weights[iso] = kg; commit(); toast(`Vægt gemt: ${fmtNum(kg, 1)} kg`);
  },
  pb(el) {
    const i = Number(el.dataset.i);
    data.settings.planB[i][el.dataset.field] = el.value.slice(0, 200);
    S.save(data);
  },
  bedtime(el) { if (/^\d{2}:\d{2}$/.test(el.value)) { data.settings.bedtime = el.value; commit(); } },
  raceDate(el) { if (L.isISODate(el.value)) { data.settings.raceDate = el.value; commit(); } },
  theme(el) { data.settings.theme = el.value; commit(); },
  importFile(el) {
    const file = el.files?.[0]; if (!file) return;
    file.text().then((text) => {
      if (!confirm('Importen erstatter alle nuværende data på denne enhed. Fortsæt?')) return;
      data = S.importJSON(text);
      render(); toast('Backup importeret');
    }).catch((e) => toast(e.message || 'Import fejlede')).finally(() => { el.value = ''; });
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.tagName === 'INPUT' || el.tagName === 'SELECT') return;
  e.preventDefault();
  actions[el.dataset.action]?.(el);
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (el) changes[el.dataset.change]?.(el);
});

document.addEventListener('toggle', (e) => {
  if (e.target.matches?.('details.counter')) ui.counterOpen = e.target.open;
}, true);

function focusLast(sel) { const els = document.querySelectorAll(sel); els[els.length - 1]?.focus(); }

// ---------- Plan B ----------

function openPlanB(task) {
  const iso = activeDate();
  if (!guardEdit(iso)) return;
  const dlg = document.getElementById('planb');
  document.getElementById('planb-task').textContent = `${TASK_LABEL[task]} – ${ui.day === 'yesterday' ? 'i går' : 'i dag'}. Hvad er din plan?`;
  const plans = data.settings.planB.filter((p) => p.if || p.then);
  document.getElementById('planb-list').innerHTML = plans.length
    ? plans.map((p) => `<li><span class="pb-when">Hvis ${esc(p.if)}</span><span class="pb-then">→ ${esc(p.then)}</span></li>`).join('')
    : '<li class="muted">Ingen planer endnu – tilføj dem under Indstillinger.</li>';
  let btns = '';
  if (task === 'pushups') btns += '<button class="btn amber wide" value="min">Tag minimum (30 + 30)</button>';
  if (task === 'workout') {
    btns += '<p class="muted small">Minimum 15 min:</p><div class="seg3">'
      + L.WORKOUT_TYPES.map((t) => `<button class="btn amber" value="min:${t}">${TYPE_LABEL[t]}</button>`).join('')
      + '</div>';
  }
  btns += '<button class="btn danger-ghost wide" value="missed">Ikke gjort i dag</button>';
  document.getElementById('planb-actions').innerHTML = btns;
  dlg.onclose = () => applyPlanB(task, iso, dlg.returnValue);
  dlg.returnValue = '';
  dlg.showModal();
}

function applyPlanB(task, iso, val) {
  if (!val || val === 'cancel') return;
  const d = dayObj(iso);
  if (task === 'wheat') d.wheat = 'missed';
  if (task === 'pushups') { d.push ??= { pushups: 0, squats: 0 }; d.push.status = val; }
  if (task === 'workout') {
    if (val === 'missed') d.workout = { type: null, status: 'missed' };
    else d.workout = { type: val.split(':')[1], status: 'min' };
  }
  toast(val === 'missed' ? 'Noteret. I morgen er en comeback-dag.' : 'Minimum noteret – godt valgt.');
  commit(iso);
}

// ---------- Del / eksport ----------

async function shareWeek() {
  const text = L.shareText(data, today());
  try {
    if (navigator.share) { await navigator.share({ title: 'Min uge', text }); return; }
    await navigator.clipboard.writeText(text);
    toast('Teksten er kopieret');
  } catch (e) {
    if (e.name !== 'AbortError') toast('Kunne ikke dele');
  }
}

async function exportData() {
  const json = S.exportJSON(data);
  const name = `100km-backup-${today()}.json`;
  const file = new File([json], name, { type: 'application/json' });
  // iOS-standalone kan ikke altid downloade; brug delingsark hvis muligt.
  if (navigator.canShare?.({ files: [file] }) && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Backup gemt');
}

// ---------- Fejring ----------

function checkCelebrate() {
  const cur = L.weekStart(today());
  for (const mon of [cur, L.addDays(cur, -7)]) {
    if (mon < L.weekStart(L.floorDate(data, today()))) continue;
    if (L.weekGoals(data, mon).all && !data.celebrated.includes(mon)) {
      data.celebrated.push(mon);
      S.save(data);
      celebrate();
      return;
    }
  }
}
function celebrate() {
  const el = document.getElementById('celebrate');
  el.hidden = false;
  el.classList.remove('play'); void el.offsetWidth; el.classList.add('play');
  navigator.vibrate?.([20, 60, 20]);
  const close = () => { el.hidden = true; el.classList.remove('play'); };
  el.onclick = close;
  setTimeout(close, 3200);
}

// ---------- Komponenter ----------

function statusIcon(st, extra = '') {
  if (st === 'full' || st === 'done') return `<span class="cell full" title="Fuld">✓${extra}</span>`;
  if (st === 'min') return `<span class="cell min" title="Minimum">½${extra}</span>`;
  if (st === 'missed') return `<span class="cell missed" title="Ikke gjort">✕</span>`;
  return '<span class="cell empty" title="Ikke registreret">·</span>';
}

function goalsBlock(mon, isCurrent) {
  const g = L.weekGoals(data, mon);
  const row = (key, label, ok, detail, progress) => `
    <li class="goal ${ok ? 'ok' : ''}">
      <span class="goal-key">${key}</span>
      <span class="goal-text">${label}${detail ? `<small>${detail}</small>` : ''}
        ${progress !== undefined ? `<span class="bar"><span style="width:${Math.min(100, progress * 100)}%"></span></span>` : ''}
      </span>
      <span class="goal-state">${ok ? '✓' : ''}</span>
    </li>`;
  return `
    <section class="card">
      <div class="card-head"><h2>Ugemål</h2><span class="muted">${g.met}/4${g.all ? ' · fuld uge' : ''}</span></div>
      <ul class="goals">
        ${row('A', 'Morgenworkout mandag', g.A, g.aComeback ? 'Klaret som comeback tirsdag (minimum)' : g.aStatus === 'min' ? 'Minimum' : '')}
        ${row('B', 'Tre morgenworkouts', g.B, `${Math.min(g.workouts, 3)}/3 denne uge${g.workouts > 3 ? ` (+${g.workouts - 3})` : ''}`, g.workouts / 3)}
        ${row('C', 'Løbetur mandag–fredag', g.C, g.C ? '' : isCurrent ? 'Mindst én' : '')}
        ${row('D', 'Lang tur lørdag–søndag', g.D, g.D ? '' : 'Tryk "Lang tur" på workout-kortet lørdag eller søndag')}
      </ul>
    </section>`;
}

function streakTiles(t) {
  const w = L.dailyStreak(data, 'wheat', t);
  const p = L.dailyStreak(data, 'pushups', t);
  const ws = L.weekStreak(data, t).count;
  const cb = L.comebackCount(data, t).total;
  const tile = (n, unit, label, risk) => `
    <div class="tile ${risk ? 'risk' : ''}"><b>${n}</b><span>${unit}</span><small>${label}</small>${risk ? '<em>Hold den i live i dag</em>' : ''}</div>`;
  return `
    <section class="tiles">
      ${tile(w.count, w.count === 1 ? 'dag' : 'dage', 'Hvede- og sukkerfri', w.atRisk)}
      ${tile(p.count, p.count === 1 ? 'dag' : 'dage', 'Armb. + squats', p.atRisk)}
      ${tile(ws, ws === 1 ? 'uge' : 'uger', 'Ugestreak')}
      ${tile(cb, '', 'Comebacks', false).replace('class="tile', 'class="tile proud')}
    </section>`;
}

function bedtimeBanner() {
  const [h, m] = data.settings.bedtime.split(':').map(Number);
  let diff = h * 60 + m - L.minutesNow();
  if (diff < -720) diff += 1440;
  if (diff > 720) diff -= 1440;
  if (diff > 0 && diff <= 90) return `<div class="banner calm">🌙 Sengetid om ${diff} min (kl. ${data.settings.bedtime}). Morgenworkouten starter i aften.</div>`;
  if (diff <= 0 && diff > -240) return `<div class="banner calm">🌙 Det er sengetid (kl. ${data.settings.bedtime}). Læg telefonen – i morgen tidlig skal du afsted.</div>`;
  return '';
}

// ---------- Skærme ----------

function viewToday() {
  const t = today();
  const iso = activeDate();
  const isToday = iso === t;
  const day = data.days[iso] || {};
  const wd = L.weekday(iso);
  const daysToRace = L.diffDays(t, data.settings.raceDate);
  const banners = [];

  if (isToday) {
    if (L.isComebackDay(data, t, t)) {
      banners.push(L.isDayComplete(data, t)
        ? '<div class="banner proud">💪 Comeback gennemført. +1 comeback.</div>'
        : '<div class="banner comeback"><b>Comeback-dag – i dag tæller dobbelt.</b><span>Gennemfør hvede- og sukkerfri og armbøjninger + squats, og du får et comeback-point.</span></div>');
    }
    if (L.isWorkoutComebackDay(data, t, t)) {
      banners.push(L.workoutDone(day.workout)
        ? '<div class="banner proud">💪 Mandags-comeback klaret. Mål A er opfyldt.</div>'
        : '<div class="banner comeback"><b>Mandagens workout blev misset.</b><span>Tag den i dag som comeback – så er mål A opfyldt (minimum).</span></div>');
    }
    banners.push(bedtimeBanner());
  } else {
    banners.push('<div class="banner calm">Du efterregistrerer <b>i går</b>. Længere tilbage kan ikke ændres.</div>');
  }

  // Hvedefri
  const wheatOn = day.wheat === 'done';
  const wheatMissed = day.wheat === 'missed';

  // Armbøjninger
  const push = day.push || {};
  const pst = L.pushStatus(day);
  const pu = push.pushups || 0, sq = push.squats || 0;
  const counter = (key, label, n) => `
    <div class="counter-row">
      <span class="counter-label">${label}<b>${n}</b><span class="bar thin"><span style="width:${Math.min(100, n)}%"></span></span></span>
      <button class="btn small ghost" data-action="count" data-which="${key}" data-n="-10" aria-label="${label} minus 10">−10</button>
      <button class="btn small" data-action="count" data-which="${key}" data-n="10">+10</button>
      <button class="btn small" data-action="count" data-which="${key}" data-n="20">+20</button>
    </div>`;

  // Workout
  const w = day.workout;
  const wDone = L.workoutDone(w);
  const wMissed = w?.status === 'missed';
  const weekend = wd >= 5;
  const longOn = wDone && w.type === 'run' && !!w.long;

  return `
    <header class="top">
      <div>
        <h1>${cap(DAYS[wd])} ${fmtDate(iso)}</h1>
        <p class="muted">Uge ${L.isoWeek(iso)}</p>
      </div>
      <div class="seg mini" role="group" aria-label="Vælg dag">
        <button data-action="day" data-day="today" aria-pressed="${ui.day === 'today'}">I dag</button>
        <button data-action="day" data-day="yesterday" aria-pressed="${ui.day === 'yesterday'}">I går</button>
      </div>
    </header>

    ${daysToRace > 0 ? (() => { const g = L.weekGoals(data, L.weekStart(iso)); return `
    <section class="race" aria-label="Nedtælling">
      <div class="race-count"><b>${fmtNum(daysToRace)}</b><span>dage til<br>100 km</span></div>
      <div class="race-week"><span>Ugemål</span><b>${g.met}<small>/4</small></b></div>
    </section>`; })() : ''}

    ${banners.join('')}

    <section class="card task ${wheatOn ? 'is-done' : ''}">
      <button class="check ${wheatOn ? 'on' : ''} ${wheatMissed ? 'off' : ''}" data-action="wheat" aria-pressed="${wheatOn}">
        <span class="box" aria-hidden="true">${wheatOn ? '✓' : wheatMissed ? '✕' : ''}</span>
        <span class="check-text"><b>Hvede- og sukkerfri</b><small>${wheatOn ? 'Gjort' : wheatMissed ? 'Ikke gjort – tryk hvis du klarede det alligevel' : 'Tryk når dagen er uden hvede og sukker'}</small></span>
      </button>
      <button class="link" data-action="planb" data-task="wheat">Kan ikke i dag</button>
    </section>

    <section class="card task ${L.isDone(pst) ? 'is-done' : ''}">
      <h2 class="task-title">100 armbøjninger + 100 squats</h2>
      <div class="seg2">
        <button class="check ${pst === 'full' ? 'on' : ''}" data-action="push" data-status="full" aria-pressed="${pst === 'full'}">
          <span class="box" aria-hidden="true">${pst === 'full' ? '✓' : ''}</span>
          <span class="check-text"><b>Fuld</b><small>100 + 100</small></span>
        </button>
        <button class="check amber ${pst === 'min' ? 'on' : ''}" data-action="push" data-status="min" aria-pressed="${pst === 'min'}">
          <span class="box" aria-hidden="true">${pst === 'min' ? '½' : ''}</span>
          <span class="check-text"><b>Minimum</b><small>30 + 30</small></span>
        </button>
      </div>
      ${pst === 'missed' ? '<p class="muted small">Markeret som ikke gjort.</p>' : ''}
      <details class="counter" ${pu || sq || ui.counterOpen ? 'open' : ''}>
        <summary>Tæl sæt løbende</summary>
        ${counter('pushups', 'Armbøjninger', pu)}
        ${counter('squats', 'Squats', sq)}
      </details>
      <button class="link" data-action="planb" data-task="pushups">Kan ikke i dag</button>
    </section>

    <section class="card task ${wDone ? 'is-done' : ''}">
      <h2 class="task-title">${weekend ? 'Weekend: lang tur eller workout' : 'Morgenworkout'}</h2>
      ${weekend ? `
        <button class="check long ${longOn ? 'on' : ''} ${longOn && w.status === 'min' ? 'amber' : ''}" data-action="wlongrun" aria-pressed="${longOn}">
          <span class="box" aria-hidden="true">${longOn ? (w.status === 'min' ? '½' : '✓') : ''}</span>
          <span class="check-text"><b>Lang tur</b><small>${longOn ? 'Mål D er i hus' : 'Ugens lange løb – opfylder mål D'}</small></span>
        </button>` : ''}
      <div class="seg3">
        ${L.WORKOUT_TYPES.map((tp) => { const on = wDone && w.type === tp && !(tp === 'run' && longOn); return `
          <button class="check ${on ? 'on' : ''} ${on && w.status === 'min' ? 'amber' : ''}" data-action="wtype" data-type="${tp}" aria-pressed="${on}">
            <span class="box" aria-hidden="true">${on ? (w.status === 'min' ? '½' : '✓') : ''}</span>
            <span class="check-text"><b>${TYPE_LABEL[tp]}</b></span>
          </button>`; }).join('')}
      </div>
      ${wMissed ? '<p class="muted small">Markeret som ikke gjort. Tryk en type, hvis du alligevel nåede det.</p>' : ''}
      ${wDone ? `
        <div class="w-details">
          <div class="seg mini" role="group" aria-label="Status">
            <button data-action="wstatus" data-status="full" aria-pressed="${w.status === 'full'}">Fuld</button>
            <button data-action="wstatus" data-status="min" aria-pressed="${w.status === 'min'}">Minimum 15 min</button>
          </div>
          ${w.type === 'run' ? `
            <div class="w-run">
              <label class="km">Distance <input type="text" inputmode="decimal" placeholder="km" value="${w.km ? String(w.km).replace('.', ',') : ''}" data-change="km" aria-label="Distance i km"> km</label>
            </div>` : ''}
          <button class="link" data-action="wclear">Fjern registrering</button>
        </div>` : ''}
      <button class="link" data-action="planb" data-task="workout">Kan ikke i dag</button>
    </section>

    ${wd === 0 ? `
      <section class="card">
        <div class="card-head"><h2>Mandagsvejning</h2><span class="muted">valgfri</span></div>
        <label class="weight">Vægt <input type="text" inputmode="decimal" placeholder="fx 82,4" value="${data.weights[iso] ? String(data.weights[iso]).replace('.', ',') : ''}" data-change="weight" data-date="${iso}"> kg</label>
      </section>` : ''}

    ${streakTiles(t)}
    ${goalsBlock(L.weekStart(iso), true)}

    ${isToday && wd === 6 ? '<button class="btn primary wide share" data-action="share">Del ugen</button>' : ''}
  `;
}

function viewWeek() {
  const t = today();
  const mon = L.addDays(L.weekStart(t), ui.weekOffset * 7);
  const days = L.weekDays(mon);
  const rows = days.map((iso, i) => {
    const day = data.days[iso] || {};
    const future = iso > t;
    const w = day.workout;
    const wCell = w
      ? (L.workoutDone(w)
        ? statusIcon(w.status, `<small>${TYPE_LABEL[w.type] || ''}${w.km ? ` ${fmtNum(w.km, 1)} km` : ''}${w.long ? ' · lang' : ''}</small>`)
        : statusIcon('missed'))
      : statusIcon(null);
    return `
      <tr class="${iso === t ? 'today' : ''} ${future ? 'future' : ''}">
        <th scope="row">${DAYS_SHORT[i]}<small>${fmtDate(iso)}</small></th>
        <td>${future ? '' : statusIcon(day.wheat)}</td>
        <td>${future ? '' : statusIcon(L.pushStatus(day))}</td>
        <td>${future ? '' : wCell}</td>
      </tr>`;
  }).join('');
  const weight = data.weights[mon];
  return `
    <header class="top">
      <div><h1>Uge ${L.isoWeek(mon)}</h1><p class="muted">${fmtDate(mon)} – ${fmtDate(days[6])}</p></div>
      <div class="seg mini">
        <button data-action="week" data-n="-1" aria-label="Forrige uge">‹</button>
        <button data-action="week" data-n="1" aria-label="Næste uge" ${ui.weekOffset >= 0 ? 'disabled' : ''}>›</button>
      </div>
    </header>
    <section class="card flush">
      <table class="week">
        <thead><tr><th></th><th>Hvede/<wbr>sukker</th><th>Armb.+sq.</th><th>Workout</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </section>
    <p class="legend muted small"><span class="cell full">✓</span> fuld <span class="cell min">½</span> minimum <span class="cell missed">✕</span> ikke gjort <span class="cell empty">·</span> ikke registreret</p>
    ${goalsBlock(mon, ui.weekOffset === 0)}
    ${weight ? `<p class="muted center">Mandagsvejning: ${fmtNum(weight, 1)} kg</p>` : ''}
    ${ui.weekOffset === 0 ? '<button class="btn ghost wide" data-action="share">Del ugen</button>' : ''}
  `;
}

function viewHistory() {
  const t = today();
  const tot = L.totals(data, t);
  const cb = L.comebackCount(data, t);
  const floor = L.floorDate(data, t);
  const WEEKS = 26;
  const startMon = L.addDays(L.weekStart(t), -7 * (WEEKS - 1));
  let cells = '';
  for (let wk = 0; wk < WEEKS; wk++) {
    const mon = L.addDays(startMon, wk * 7);
    for (let i = 0; i < 7; i++) {
      const iso = L.addDays(mon, i);
      if (iso > t || iso < floor) { cells += `<span class="hm-cell none"></span>`; continue; }
      const s = L.dayScore(data, iso);
      cells += `<button class="hm-cell s${s}" data-action="gotoWeek" data-monday="${mon}" title="${fmtDate(iso)}: ${s}/3" aria-label="${fmtDate(iso)}: ${s} af 3"></button>`;
    }
  }
  const months = [];
  for (let wk = 0; wk < WEEKS; wk++) {
    const mon = L.addDays(startMon, wk * 7);
    const prev = L.addDays(mon, -7);
    months.push(wk === 0 || mon.slice(5, 7) !== prev.slice(5, 7) ? MONTHS[Number(mon.slice(5, 7)) - 1].replace('.', '') : '');
  }
  const stat = (n, label, cls = '') => `<div class="tile ${cls}"><b>${n}</b><small>${label}</small></div>`;
  return `
    <header class="top"><div><h1>Historik</h1><p class="muted">Siden ${fmtDate(floor)} ${floor.slice(0, 4)}</p></div></header>

    <section class="card">
      <div class="card-head"><h2>Comebacks</h2></div>
      <div class="proud-stat"><b>${cb.total}</b><span>gange er du kommet stærkt igen efter en misset dag${cb.workout ? ` – heraf ${plural(cb.workout, 'mandags-comeback', 'mandags-comebacks')}` : ''}.</span></div>
    </section>

    <section class="card">
      <div class="card-head"><h2>Seneste 26 uger</h2><span class="muted small">tryk for uge</span></div>
      <div class="hm-wrap">
        <div class="hm-days">${DAYS_SHORT.map((d, i) => `<span>${i % 2 === 0 ? d : ''}</span>`).join('')}</div>
        <div>
          <div class="hm-months">${months.map((m) => `<span>${m}</span>`).join('')}</div>
          <div class="heatmap">${cells}</div>
        </div>
      </div>
      <p class="legend muted small">0 <span class="hm-cell s0"></span><span class="hm-cell s1"></span><span class="hm-cell s2"></span><span class="hm-cell s3"></span> 3 opgaver</p>
    </section>

    <section class="tiles">
      ${stat(fmtNum(tot.wheatDays), 'dage hvede- og sukkerfri')}
      ${stat(fmtNum(tot.km, 1), 'km løbet')}
      ${stat(fmtNum(tot.pushups), 'armbøjninger')}
      ${stat(fmtNum(tot.squats), 'squats')}
      ${stat(fmtNum(tot.workouts), 'morgenworkouts')}
      ${stat(fmtNum(L.weekStreak(data, t).count), 'ugestreak nu')}
      ${stat(fmtNum(L.bestDailyStreak(data, 'wheat', t)), 'bedste hvede/sukker-streak')}
      ${stat(fmtNum(L.bestDailyStreak(data, 'pushups', t)), 'bedste armb.-streak')}
    </section>

    ${weightChart()}
  `;
}

function weightChart() {
  const series = L.weightSeries(data);
  if (!series.length) {
    return `<section class="card"><div class="card-head"><h2>Vægt</h2></div><p class="muted">Vej dig valgfrit om mandagen – så vises tendensen her.</p></section>`;
  }
  const pts = series.slice(-26);
  const trend = L.linearTrend(pts);
  const W = 320, H = 150, P = { l: 34, r: 10, t: 12, b: 22 };
  const span = Math.max(1, L.diffDays(pts[0].date, pts[pts.length - 1].date));
  const kgs = pts.map((p) => p.kg);
  let lo = Math.min(...kgs), hi = Math.max(...kgs);
  if (hi - lo < 2) { const mid = (hi + lo) / 2; lo = mid - 1; hi = mid + 1; }
  const x = (iso) => P.l + (L.diffDays(pts[0].date, iso) / span) * (W - P.l - P.r);
  const y = (kg) => P.t + (1 - (kg - lo) / (hi - lo)) * (H - P.t - P.b);
  const line = pts.map((p) => `${x(p.date).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ');
  const dots = pts.map((p) => `<circle cx="${x(p.date).toFixed(1)}" cy="${y(p.kg).toFixed(1)}" r="3"><title>${fmtDate(p.date)}: ${fmtNum(p.kg, 1)} kg</title></circle>`).join('');
  let trendLine = '';
  if (trend && pts.length >= 2) {
    const k = (d) => trend.intercept + trend.slope * d;
    trendLine = `<line class="trend" x1="${x(pts[0].date)}" y1="${y(k(0)).toFixed(1)}" x2="${x(pts[pts.length - 1].date)}" y2="${y(k(span)).toFixed(1)}"/>`;
  }
  const last = pts[pts.length - 1];
  const change = last.kg - pts[0].kg;
  return `
    <section class="card">
      <div class="card-head"><h2>Vægt</h2><span class="muted">${fmtNum(last.kg, 1)} kg</span></div>
      <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Vægtudvikling">
        <text x="${P.l - 6}" y="${y(hi) + 4}" text-anchor="end">${fmtNum(hi, 1)}</text>
        <text x="${P.l - 6}" y="${y(lo) + 4}" text-anchor="end">${fmtNum(lo, 1)}</text>
        <line class="axis" x1="${P.l}" y1="${y(hi)}" x2="${W - P.r}" y2="${y(hi)}"/>
        <line class="axis" x1="${P.l}" y1="${y(lo)}" x2="${W - P.r}" y2="${y(lo)}"/>
        ${trendLine}
        <polyline class="series" points="${line}"/>
        ${dots}
        <text x="${P.l}" y="${H - 4}">${fmtDate(pts[0].date)}</text>
        <text x="${W - P.r}" y="${H - 4}" text-anchor="end">${fmtDate(last.date)}</text>
      </svg>
      ${pts.length >= 2 ? `<p class="muted small">${change <= 0 ? '−' : '+'}${fmtNum(Math.abs(change), 1)} kg siden ${fmtDate(pts[0].date)} · tendens ${trend.perWeek <= 0 ? '−' : '+'}${fmtNum(Math.abs(trend.perWeek), 2)} kg/uge</p>` : ''}
    </section>`;
}

function viewSettings() {
  const s = data.settings;
  return `
    <header class="top"><div><h1>Indstillinger</h1></div></header>

    <section class="card">
      <div class="card-head"><h2>Plan B – hvis/så</h2></div>
      <p class="muted small">Vises når du trykker "Kan ikke i dag".</p>
      <ul class="pb-edit">
        ${s.planB.map((p, i) => `
          <li>
            <label><span>Hvis</span><input class="pb-if" value="${esc(p.if)}" data-change="pb" data-i="${i}" data-field="if" maxlength="200"></label>
            <label><span>Så</span><input value="${esc(p.then)}" data-change="pb" data-i="${i}" data-field="then" maxlength="200"></label>
            <button class="btn small ghost" data-action="pbDel" data-i="${i}" aria-label="Slet plan">Slet</button>
          </li>`).join('')}
      </ul>
      <div class="row">
        <button class="btn" data-action="pbAdd">+ Tilføj plan</button>
        <button class="btn ghost" data-action="pbReset">Gendan standard</button>
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h2>Påmindelse og mål</h2></div>
      <label class="field"><span>Sengetid</span><input type="time" value="${s.bedtime}" data-change="bedtime"></label>
      <p class="muted small">Vises som påmindelse i appen om aftenen (ingen push-notifikationer).</p>
      <label class="field"><span>Dato for 100 km-løbet</span><input type="date" value="${s.raceDate}" data-change="raceDate"></label>
      <label class="field"><span>Tema</span>
        <select data-change="theme">
          <option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Mørk</option>
          <option value="light" ${s.theme === 'light' ? 'selected' : ''}>Lys</option>
        </select>
      </label>
    </section>

    <section class="card">
      <div class="card-head"><h2>Backup</h2></div>
      <p class="muted small">Data ligger kun på denne enhed. Eksportér jævnligt.</p>
      <div class="row">
        <button class="btn primary" data-action="export">Eksportér JSON</button>
        <button class="btn" data-action="import">Importér JSON</button>
      </div>
      <input type="file" id="import-file" accept="application/json,.json" data-change="importFile" hidden>
    </section>

    <section class="card">
      <div class="card-head"><h2>Regler</h2></div>
      <ul class="rules muted small">
        <li>Daglig streak tæller dage med fuld eller minimum. Én misset dag bryder ikke streaken, to i træk gør.</li>
        <li>Ugestreak: uger hvor A–D alle er opfyldt. Én misset uge tolereres.</li>
        <li>Misset mandagsworkout kan tages tirsdag som comeback (A = minimum).</li>
        <li>Dagen efter en misset dag er comeback-dag. Klarer du begge daglige opgaver, får du et comeback-point.</li>
        <li>Du kan efterregistrere i går, men ikke længere tilbage.</li>
      </ul>
    </section>

    <button class="btn danger-ghost wide" data-action="resetAll">Slet alle data</button>
    <p class="muted small center">Version 1.0 · tidszone Europe/Copenhagen</p>
  `;
}

// ---------- Router ----------

const VIEWS = { idag: viewToday, uge: viewWeek, historik: viewHistory, indstillinger: viewSettings };
function route() { const r = location.hash.replace('#/', ''); return VIEWS[r] ? r : 'idag'; }

function render() {
  document.documentElement.dataset.theme = data.settings.theme;
  const r = route();
  $view.innerHTML = VIEWS[r]();
  document.querySelectorAll('.tabs a').forEach((a) => a.setAttribute('aria-current', a.dataset.tab === r ? 'page' : 'false'));
}

window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
});

function tick() {
  const t = today();
  if (t !== ui.lastToday) { ui.lastToday = t; ui.day = 'today'; ui.weekOffset = 0; }
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'SELECT')) return;
  if (document.querySelector('dialog[open]')) return;
  render();
}
setInterval(tick, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
window.addEventListener('storage', (e) => { if (e.key?.startsWith('habit100km')) { data = S.load(); render(); } });

render();
checkCelebrate();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
