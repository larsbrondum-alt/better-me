import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  todayISO, addDays, weekday, weekStart, isoWeek, canEdit,
  dailyStreak, bestDailyStreak, weekGoals, weekStreak,
  comebackCount, isComebackDay, isWorkoutComebackDay,
  pushStatus, totals, normalizeData, emptyData, parseKg, linearTrend,
} from '../js/logic.js';

// Torsdag 10. december 2026
const TODAY = '2026-12-10';

/** Byg data hvor hver dag beskrives med et tegn: F=fuld, M=minimum, X=ikke gjort, .=ingen registrering.
 *  Sidste tegn er `today`. */
function daily(task, pattern, today = TODAY, startDate) {
  const data = emptyData(startDate ?? addDays(today, -(pattern.length - 1)));
  [...pattern].forEach((c, i) => {
    const iso = addDays(today, i - (pattern.length - 1));
    if (c === '.') return;
    const day = (data.days[iso] ??= {});
    if (task === 'wheat') day.wheat = c === 'X' ? 'missed' : 'done';
    else day.push = { status: c === 'F' ? 'full' : c === 'M' ? 'min' : 'missed', pushups: 0, squats: 0 };
  });
  return data;
}

function run(data, iso, opts = {}) {
  (data.days[iso] ??= {}).workout = { type: 'run', status: 'full', ...opts };
}
function wo(data, iso, type = 'strength', status = 'full') {
  (data.days[iso] ??= {}).workout = { type, status };
}
/** Fuld uge: mandag styrke, onsdag løb, lørdag lang tur. */
function fullWeek(data, monday) {
  wo(data, monday);
  run(data, addDays(monday, 2));
  run(data, addDays(monday, 5), { long: true, km: 25 });
}

describe('datoer og tidszone', () => {
  test('todayISO bruger Europe/Copenhagen', () => {
    // 23:30 UTC den 9. dec = 00:30 i København den 10. dec (vintertid)
    assert.equal(todayISO(new Date('2026-12-09T23:30:00Z')), '2026-12-10');
    // 21:59 UTC den 30. jun = 23:59 i København (sommertid)
    assert.equal(todayISO(new Date('2026-06-30T21:59:00Z')), '2026-06-30');
    assert.equal(todayISO(new Date('2026-06-30T22:00:00Z')), '2026-07-01');
  });
  test('uge = mandag–søndag', () => {
    assert.equal(weekday('2026-12-07'), 0); // mandag
    assert.equal(weekday('2026-12-13'), 6); // søndag
    assert.equal(weekStart('2026-12-13'), '2026-12-07');
    assert.equal(weekStart('2026-12-07'), '2026-12-07');
    assert.equal(weekStart('2026-03-29'), '2026-03-23'); // sommertidsskift
  });
  test('ISO-ugenummer', () => {
    assert.equal(isoWeek('2026-12-10'), 50);
    assert.equal(isoWeek('2027-01-01'), 53);
    assert.equal(isoWeek('2027-01-04'), 1);
  });
  test('efterregistrering kun i går', () => {
    assert.ok(canEdit(TODAY, TODAY));
    assert.ok(canEdit('2026-12-09', TODAY));
    assert.ok(!canEdit('2026-12-08', TODAY));
    assert.ok(!canEdit('2026-12-11', TODAY));
  });
});

describe('daglig streak', () => {
  for (const task of ['wheat', 'pushups']) {
    test(`${task}: tæller sammenhængende dage`, () => {
      assert.equal(dailyStreak(daily(task, 'FFFF'), task, TODAY).count, 4);
    });
    test(`${task}: minimum tæller som gennemført`, () => {
      if (task === 'wheat') return; // hvedefri har ikke minimum
      assert.equal(dailyStreak(daily(task, 'FMMF'), task, TODAY).count, 4);
    });
    test(`${task}: én misset dag bryder ikke, men tæller ikke med`, () => {
      assert.equal(dailyStreak(daily(task, 'FFXFF'), task, TODAY).count, 4);
      assert.equal(dailyStreak(daily(task, 'FXFXF'), task, TODAY).count, 3);
    });
    test(`${task}: uregistreret dag tæller som misset`, () => {
      assert.equal(dailyStreak(daily(task, 'FF.FF'), task, TODAY).count, 4);
      assert.equal(dailyStreak(daily(task, 'FF..F'), task, TODAY).count, 1);
    });
    test(`${task}: to missede dage i træk bryder`, () => {
      assert.equal(dailyStreak(daily(task, 'FFFXXFF'), task, TODAY).count, 2);
    });
    test(`${task}: i dag tæller ikke som misset før den er slut`, () => {
      // I går gjort, i dag ikke registreret endnu
      assert.equal(dailyStreak(daily(task, 'FFF.'), task, TODAY).count, 3);
      // I går misset, i dag endnu ikke gjort → stadig i live (i fare)
      const r = dailyStreak(daily(task, 'FFX.'), task, TODAY);
      assert.equal(r.count, 2);
      assert.equal(r.atRisk, true);
      // I går + i forgårs misset → brudt
      assert.equal(dailyStreak(daily(task, 'FFXX.'), task, TODAY).count, 0);
    });
    test(`${task}: i dag registreret som ikke gjort tæller heller ikke som misset før dagen er slut`, () => {
      // X i dag + X i går ville være to i træk, men i dag er ikke slut
      assert.equal(dailyStreak(daily(task, 'FFXX'), task, TODAY).count, 2);
    });
    test(`${task}: atRisk er falsk når i dag er gjort`, () => {
      assert.equal(dailyStreak(daily(task, 'FXF'), task, TODAY).atRisk, false);
    });
    test(`${task}: tom data giver 0`, () => {
      assert.equal(dailyStreak(emptyData(TODAY), task, TODAY).count, 0);
    });
    test(`${task}: bedste streak`, () => {
      assert.equal(bestDailyStreak(daily(task, 'FFFXFFXXFF'), task, TODAY), 5);
      assert.equal(bestDailyStreak(daily(task, 'FF.'), task, TODAY), 2);
    });
  }
  test('tælleren for armbøjninger/squats giver status', () => {
    assert.equal(pushStatus({ push: { pushups: 100, squats: 100 } }), 'full');
    assert.equal(pushStatus({ push: { pushups: 100, squats: 40 } }), 'min');
    assert.equal(pushStatus({ push: { pushups: 30, squats: 20 } }), null);
    assert.equal(pushStatus({ push: { status: 'min', pushups: 100, squats: 100 } }), 'full');
    assert.equal(pushStatus({ push: { status: 'missed', pushups: 30, squats: 30 } }), 'min');
  });
});

describe('ugemål A–D', () => {
  const MON = '2026-11-30';
  test('fuld uge', () => {
    const d = emptyData('2026-11-01');
    fullWeek(d, MON);
    const g = weekGoals(d, MON);
    assert.deepEqual([g.A, g.B, g.C, g.D, g.all], [true, true, true, true, true]);
    assert.equal(g.workouts, 3);
  });
  test('morgenløb tæller både mod B og C', () => {
    const d = emptyData('2026-11-01');
    run(d, MON);
    const g = weekGoals(d, MON);
    assert.ok(g.A && g.C);
    assert.equal(g.workouts, 1);
  });
  test('løb lørdag tæller ikke som C, kun lang tur weekend tæller som D', () => {
    const d = emptyData('2026-11-01');
    run(d, addDays(MON, 5));
    let g = weekGoals(d, MON);
    assert.equal(g.C, false);
    assert.equal(g.D, false);
    run(d, addDays(MON, 6), { long: true });
    g = weekGoals(d, MON);
    assert.equal(g.D, true);
  });
  test('lang tur på hverdag tæller ikke som D', () => {
    const d = emptyData('2026-11-01');
    run(d, addDays(MON, 3), { long: true });
    assert.equal(weekGoals(d, MON).D, false);
  });
  test('styrke-workout tæller ikke som løb', () => {
    const d = emptyData('2026-11-01');
    wo(d, addDays(MON, 2), 'strength');
    assert.equal(weekGoals(d, MON).C, false);
  });
  test('minimum-workout tæller, "ikke gjort" gør ikke', () => {
    const d = emptyData('2026-11-01');
    wo(d, MON, 'other', 'min');
    wo(d, addDays(MON, 1), 'other', 'missed');
    const g = weekGoals(d, MON);
    assert.equal(g.A, true);
    assert.equal(g.workouts, 1);
  });
  test('comeback: mandag misset, tirsdag gennemført → A opfyldt som minimum', () => {
    const d = emptyData('2026-11-01');
    wo(d, MON, null, 'missed');
    wo(d, addDays(MON, 1), 'strength', 'full');
    const g = weekGoals(d, MON);
    assert.equal(g.A, true);
    assert.equal(g.aStatus, 'min');
    assert.equal(g.aComeback, true);
  });
  test('workout onsdag opfylder ikke A', () => {
    const d = emptyData('2026-11-01');
    wo(d, addDays(MON, 2));
    assert.equal(weekGoals(d, MON).A, false);
  });
});

describe('ugestreak', () => {
  const CUR = weekStart(TODAY); // 2026-12-07
  const w = (n) => addDays(CUR, -7 * n);
  test('uger i træk', () => {
    const d = emptyData(w(5));
    [1, 2, 3].forEach((n) => fullWeek(d, w(n)));
    assert.equal(weekStreak(d, TODAY).count, 3);
  });
  test('indeværende uge tæller med når den er fuld', () => {
    const d = emptyData(w(5));
    [0, 1].forEach((n) => fullWeek(d, w(n)));
    assert.equal(weekStreak(d, '2026-12-13').count, 2);
  });
  test('indeværende uge er ikke misset før den er slut', () => {
    const d = emptyData(w(5));
    [2, 3].forEach((n) => fullWeek(d, w(n)));
    // Uge -1 misset, indeværende uge i gang → stadig 2
    assert.equal(weekStreak(d, TODAY).count, 2);
  });
  test('én misset uge tolereres', () => {
    const d = emptyData(w(6));
    [1, 3, 4].forEach((n) => fullWeek(d, w(n)));
    assert.equal(weekStreak(d, TODAY).count, 3);
  });
  test('to missede uger i træk bryder', () => {
    const d = emptyData(w(8));
    [1, 4, 5].forEach((n) => fullWeek(d, w(n)));
    assert.equal(weekStreak(d, TODAY).count, 1);
  });
  test('comeback-tirsdag holder ugestreaken', () => {
    const d = emptyData(w(4));
    fullWeek(d, w(1));
    // uge -1: flyt mandag til tirsdag
    delete d.days[w(1)].workout;
    wo(d, addDays(w(1), 1));
    assert.equal(weekGoals(d, w(1)).all, true);
    assert.equal(weekStreak(d, TODAY).count, 1);
  });
});

describe('comeback', () => {
  test('dagen efter en misset dag er comeback-dag', () => {
    const d = daily('wheat', 'FX.');
    Object.values(d.days).forEach((day) => { day.push = { status: day.wheat === 'done' ? 'full' : 'missed' }; });
    assert.equal(isComebackDay(d, TODAY, TODAY), true);
    assert.equal(isComebackDay(d, addDays(TODAY, -1), TODAY), false);
  });
  test('en dag er misset hvis blot én daglig opgave mangler', () => {
    const d = emptyData('2026-12-08');
    d.days['2026-12-09'] = { wheat: 'done' }; // armbøjninger mangler
    assert.equal(isComebackDay(d, TODAY, TODAY), true);
  });
  test('ingen comeback-dag før appen blev taget i brug', () => {
    const d = emptyData(TODAY);
    assert.equal(isComebackDay(d, TODAY, TODAY), false);
  });
  test('gennemført comeback-dag giver et point', () => {
    const d = emptyData('2026-12-06');
    const both = { wheat: 'done', push: { status: 'min' } };
    d.days['2026-12-06'] = structuredClone(both);
    d.days['2026-12-07'] = { wheat: 'missed' };
    d.days['2026-12-08'] = structuredClone(both); // comeback ✓
    // 12-09 ikke registreret → misset
    assert.equal(comebackCount(d, TODAY).daily, 1);
    d.days[TODAY] = structuredClone(both); // comeback i dag ✓
    assert.equal(comebackCount(d, TODAY).daily, 2);
  });
  test('ufuldendt comeback-dag giver ikke point', () => {
    const d = emptyData('2026-12-07');
    d.days['2026-12-08'] = { wheat: 'done' };
    d.days['2026-12-09'] = { wheat: 'done' };
    assert.equal(comebackCount(d, TODAY).daily, 0);
  });
  test('tirsdags-comeback for mandagsworkout giver et point', () => {
    const d = emptyData('2026-11-30');
    wo(d, '2026-12-08'); // tirsdag, mandag 12-07 misset
    assert.equal(isWorkoutComebackDay(d, '2026-12-08', TODAY), true);
    assert.equal(comebackCount(d, TODAY).workout, 1);
    wo(d, '2026-12-07'); // mandag efterregistreret → intet comeback
    assert.equal(comebackCount(d, TODAY).workout, 0);
  });
});

describe('totaler', () => {
  test('summerer hvedefri, armbøjninger, squats og km', () => {
    const d = emptyData('2026-12-01');
    d.days['2026-12-01'] = { wheat: 'done', push: { status: 'full', pushups: 0, squats: 0 } };
    d.days['2026-12-02'] = { wheat: 'missed', push: { status: 'min', pushups: 50, squats: 30 } };
    d.days['2026-12-03'] = { workout: { type: 'run', status: 'full', km: 10.5 } };
    d.days['2026-12-04'] = { workout: { type: 'run', status: 'min', km: 3 } };
    d.days['2026-12-05'] = { workout: { type: 'run', status: 'missed', km: 99 } };
    const t = totals(d, TODAY);
    assert.equal(t.wheatDays, 1);
    assert.equal(t.pushups, 150);
    assert.equal(t.squats, 130);
    assert.equal(t.km, 13.5);
    assert.equal(t.runs, 2);
  });
});

describe('import og vægt', () => {
  test('normalizeData afviser forkert format', () => {
    assert.throws(() => normalizeData(null, TODAY));
    assert.throws(() => normalizeData({ foo: 1 }, TODAY));
  });
  test('normalizeData renser ugyldige felter', () => {
    const out = normalizeData({
      startDate: '2026-11-01',
      days: {
        '2026-12-01': { wheat: 'done', push: { status: 'hack', pushups: '40', squats: -5 } },
        'ikke-en-dato': { wheat: 'done' },
        '2026-02-30': { wheat: 'done' },
      },
      weights: { '2026-11-30': '82,35', '2026-12-07': 'abc' },
      settings: { bedtime: '23:00', planB: [{ if: 'A', then: 'B' }, { if: 1 }] },
    }, TODAY);
    assert.deepEqual(Object.keys(out.days), ['2026-12-01']);
    assert.deepEqual(out.days['2026-12-01'].push, { pushups: 40, squats: 0 });
    assert.deepEqual(out.weights, { '2026-11-30': 82.4 });
    assert.equal(out.settings.bedtime, '23:00');
    assert.deepEqual(out.settings.planB, [{ if: 'A', then: 'B' }]);
  });
  test('parseKg accepterer komma og én decimal', () => {
    assert.equal(parseKg('81,26'), 81.3);
    assert.equal(parseKg('81.2'), 81.2);
    assert.equal(parseKg(''), null);
    assert.equal(parseKg('5'), null);
  });
  test('tendenslinje', () => {
    const t = linearTrend([{ date: '2026-11-02', kg: 84 }, { date: '2026-11-09', kg: 83.5 }, { date: '2026-11-16', kg: 83 }]);
    assert.ok(Math.abs(t.perWeek + 0.5) < 1e-9);
  });
});
