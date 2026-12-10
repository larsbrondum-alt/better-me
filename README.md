# 100 km – habit tracker (PWA)

En lille mobil-app til at holde fast i trænings- og kostplanen frem mod 100 km-løbet i september 2027.
Ren HTML/CSS/JavaScript: ingen backend, intet build-step og ingen afhængigheder. Data ligger i `localStorage` på telefonen.

- **I dag**: store afkrydsningsfelter (ét tryk), streaks, ugemål A–D med fremdrift, comeback-banner, sengetidspåmindelse om aftenen, "Del ugen" om søndagen, mandagsvejning.
- **Lang tur (mål D)**: Lørdag og søndag viser workout-kortet en stor "Lang tur"-knap øverst. Ét tryk logger et langt løb og opfylder mål D. Resten af ugen står mål D under Ugemål med en påmindelse.
- **Uge**: de 7 dage som grid (hvede- og sukkerfri / armbøjninger+squats / workout) + ugemål. Bladr tilbage med ‹ ›.
- **Historik**: comebacks, kalender-heatmap (26 uger, tryk for at åbne ugen), totaler, bedste streaks og vægt med tendenslinje.
- **Indstillinger**: plan B-listen (hvis/så), sengetid, løbsdato, tema, eksport/import af backup (JSON).

Virker offline via service worker og kan føjes til hjemmeskærmen.

## Kom i gang lokalt

En service worker kræver `http://localhost` eller HTTPS, så åbn ikke `index.html` direkte som fil.

```bash
cd habit-100km
```

```bash
python3 -m http.server 8080
```

Åbn http://localhost:8080. Vil du teste på telefonen, skal siden ligge på HTTPS (se nedenfor).

### Unit tests

Logikken for streaks, ugemål, comebacks og import ligger i `js/logic.js` og testes med Nodes indbyggede test-runner (Node 18+, ingen installation):

```bash
npm test
```

## Hosting

Det er en statisk mappe, så den kan hostes alle steder med HTTPS. Alle stier er relative, så appen også virker under en undermappe som `https://<bruger>.github.io/<repo>/`.

**GitHub Pages**
1. Læg indholdet af mappen i et repository (filerne i roden).
2. *Settings → Pages → Build and deployment → Deploy from a branch*, vælg `main` og `/ (root)`.
3. Efter et minut ligger appen på `https://<bruger>.github.io/<repo>/`.

**Netlify**
Træk mappen ind på https://app.netlify.com/drop, eller forbind repository'et. Build-kommando: ingen. Publish directory: `.`.

**Opdateringer:** Hæv `VERSION` i `sw.js`, når du udgiver en ny version. Appen henter så de nye filer i baggrunden, og de er i brug næste gang den åbnes.

## Installér på telefonen (Føj til hjemmeskærm)

### iPhone (Safari)
1. Åbn appens adresse i **Safari**. På iOS kan kun Safari installere web-apps; på nyere iOS virker det også fra andre browsere via deleknappen.
2. Tryk på **Del**-knappen (firkanten med pilen opad).
3. Rul ned og vælg **Føj til hjemmeskærm**.
4. Tryk **Tilføj**. Appen ligger nu som "100 km" på hjemmeskærmen og åbner i fuld skærm.

### Android (Chrome)
1. Åbn appens adresse i **Chrome**.
2. Tryk på **⋮** øverst til højre.
3. Vælg **Installer app** eller **Føj til startskærm**. Chrome viser ofte også selv et banner med "Installer".
4. Bekræft. Appen ligger i app-skuffen og på startskærmen.

### Vigtigt om data
- Data gemmes **kun på den enhed og i den browser**, hvor du bruger appen. Den installerede app på iPhone har sit eget lager, adskilt fra Safari.
- iOS kan i sjældne tilfælde rydde lageret for web-apps, du ikke har åbnet i lang tid. Tag derfor en **backup** jævnligt: *Indstillinger → Eksportér JSON*. På iPhone åbner delingsarket, så du kan gemme filen i Filer eller sende den til dig selv.
- Gendan eller flyt til en ny telefon: *Indstillinger → Importér JSON*. Importen erstatter alle data på enheden.

## Regler (som implementeret)

| Regel | Implementering |
|---|---|
| Daglig streak | Tæller dage med *fuld* eller *minimum* (hvede- og sukkerfri: *gjort*). Én misset dag bryder ikke streaken, men tæller ikke med. To missede dage i træk bryder. En dag uden registrering tæller som misset. I dag er aldrig misset, før den er slut. |
| Streak i fare | Hvis i går var misset og i dag endnu ikke er gjort, markeres streaken med "Hold den i live i dag". |
| Ugemål | **A** workout mandag · **B** ≥ 3 workouts man–søn · **C** ≥ 1 løb man–fre · **D** ≥ 1 løb markeret "lang tur" lør–søn. Både *fuld* og *minimum* tæller. Et løb tæller både mod B og C/D. |
| Mandags-comeback | Er mandagens workout ikke gennemført, opfylder en gennemført workout tirsdag mål A (med status minimum) og giver et comeback-point. |
| Ugestreak | Uger i træk med A–D opfyldt. Én misset uge tolereres, to i træk bryder. Indeværende uge er ikke misset, før den er slut. |
| Comeback-dag | Dagen efter en dag, hvor mindst én daglig opgave (hvede- og sukkerfri, armbøjninger+squats) ikke blev gennemført. Gennemføres begge daglige opgaver på comeback-dagen, gives et comeback-point. |
| Efterregistrering | Kun i dag og i går (vælg "I går" øverst på I dag). |
| Armbøjninger+squats | Tælleren sætter automatisk status: 30+30 giver minimum, 100+100 giver fuld. Den højeste af tæller og manuel status gælder. |
| Tidszone | Alle datoer beregnes i Europe/Copenhagen, også hvis telefonen står på en anden tidszone. Uge = mandag–søndag (ISO-ugenumre). |

"I dag tæller dobbelt" betyder i appen, at comeback-dagen både tæller i streaken og giver et comeback-point. Streaken tælles ikke dobbelt, så streak-reglerne forbliver enkle og forudsigelige.

## Filer

```
index.html             App-skal + Plan B-dialog + fejringsanimation
css/app.css            Sporty mørkt tema som standard (lyst kan vælges)
fonts/                 Barlow Condensed (SIL Open Font License, se fonts/OFL.txt)
js/logic.js            Ren logik: datoer, streaks, ugemål, comebacks, totaler, import-validering
js/store.js            localStorage + eksport/import
js/app.js              UI, routing (#/idag, #/uge, #/historik, #/indstillinger)
sw.js                  Service worker (offline, stale-while-revalidate)
manifest.webmanifest   PWA-manifest
icons/                 App-ikoner (PNG til iOS/Android + SVG)
tests/logic.test.js    Unit tests (node --test)
```

## Dataformat (backup)

```json
{
  "version": 1,
  "startDate": "2026-12-10",
  "days": {
    "2026-12-10": {
      "wheat": "done",
      "push": { "status": "min", "pushups": 40, "squats": 30 },
      "workout": { "type": "run", "status": "full", "km": 8.5, "long": false }
    }
  },
  "weights": { "2026-12-07": 82.4 },
  "settings": { "planB": [{ "if": "…", "then": "…" }], "bedtime": "22:30", "raceDate": "2027-09-04", "theme": "dark" },
  "celebrated": ["2026-11-30"]
}
```

Status-værdier: `wheat`: `done` | `missed` · `push.status` / `workout.status`: `full` | `min` | `missed` · `workout.type`: `run` | `strength` | `other`.
