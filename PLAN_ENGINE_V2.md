# 🎵 BeatGen — Engine V2 Umsetzungsplan

_Erstellt: 2026-08-10 | Betrifft: Generierungslogik-Refactoring_

---

## 🔬 Root Cause Analysis

### Bug #1: buildDrumSteps() — Kick wird von Hihat überschrieben
**Datei:** `src/engine/PatternEngine.js`, Zeile ~33-47

```javascript
const drumPriority = ['kick', 'snare', 'hiTom', 'midTom', 'loTom', 'ride', 'crash', 'ohh', 'chh', 'rim', 'clap'];

for (const instrument of drumPriority) {  // ← iteriert ALLE, kein break!
  if (rawDrums[instrument]?.[i]) {
    note = noteMap[instrument];   // überschreibt
    active = true;                // überschreibt
  }
}
```

Die Priority-Liste ist korrekt (Kick = höchste Prio), aber das `for...of` ohne `break` iteriert alle 11 Instrumente. Der **letzte** aktive Hit gewinnt. Bei Techno sind auf Step 0 gleichzeitig Kick, Crash, OHH und CHH aktiv → CHH (Index 8) ist der letzte Hit → nur Hihat hörbar. Kick (Index 0) wird 7x überschrieben.

**Fix:** `break` nach dem ersten gefundenen Hit, oder Array umdrehen und letzter Hit (höchste Prio) gewinnt.

### Bug #2: Monophone Drum-Architektur
**Datei:** `src/engine/PatternEngine.js`, Funktion `buildDrumSteps`

Das Step-Objekt hat `note` (singular), nicht `notes[]` (plural). Pro Step kann nur EIN Drum-Sound ausgegeben werden. Realer Techno hat auf Step 0 gleichzeitig Kick + CHH. Die Engine kann nur EINEN davon ausgeben — selbst mit korrektem Break.

**Fix:** `step.notes[]` Array statt `step.note` Scalar. MidiMapper muss dann mehrere Note-Events pro Step schicken.

### Bug #3: MoodProcessor — 50 ist NICHT neutral
**Datei:** `src/engine/MoodProcessor.js`

| Parameter | Bei 50 passiert | Sollte passieren |
|-----------|----------------|-----------------|
| Complexity | Intensity = (50-20)/80 = 0.375 → Ghost-Snares (15% Chance), Extra-CHH (7.5% Chance) | Nichts |
| Groove | Intensity = 0.5 → ±7ms Jitter auf Offbeats | Nichts |
| Weirdness | Factor = (50-15)/85 = 0.41 → ~5% aller Drum-Hits geflippt, ~7% Noten mutiert | Nichts |
| Energy | Nur <30 und >80 aktiv — ist okay | — |
| Density | Nur <25 und >65 aktiv — nahezu okay | — |
| Darkness | darkness > 60 → Skala-Wechsel — ist okay | — |

**Fix:** Neutrale Zonen einführen (40-60 = kein Effekt, gradueller Start bei 35/65).

### Bug #4: VelocityCurves — Mood verrauscht reine Genre-Curves
**Datei:** `src/engine/VelocityCurves.js`, `applyMoodToVelocityCurve`

Bei Techno 100% und allen Moods auf 50 passiert:
- Energy(50): `energyScale = 0.5 + 0.5*0.8 = 0.9` — komprimiert Velocity um 10%
- Complexity(50): `rng() * 0.5 * 40 = ±20 Velocity-Jitter`
- Darkness(50): `vel * (1 - 0.5*0.3) = vel * 0.85` — alle Velocities 15% leiser

Ergebnis: Techno-Template-Velocity [110,0,85,0,...] wird zu ~[84+Jitter,0,65+Jitter,0,...] — gedämpft und verrauscht.

**Fix:** Wenn nur EIN Genre aktiv: Velocity 1:1 aus Template. Mood-Velocity-Modulation erst außerhalb 40-60.

---

## 🗺️ Gesamtübersicht

| Phase | Tickets | Aufwand | Priorität |
|-------|---------|---------|-----------|
| **Phase 1** | 1.1 buildDrumSteps Priority-Fix | 15 Min | 🔴 Kritisch |
| **Phase 1** | 1.2 Polyphone Drum-Steps | 2h | 🔴 Kritisch |
| **Phase 2** | 2.1 Complexity Neutralzone | 30 Min | 🟡 Mittel |
| **Phase 2** | 2.2 Groove Neutralzone | 20 Min | 🟡 Mittel |
| **Phase 2** | 2.3 Weirdness Neutralzone | 20 Min | 🟡 Mittel |
| **Phase 2** | 2.4 Density Neutralzone | 15 Min | 🟢 Niedrig |
| **Phase 3** | 3.1 Reine Genre-Velocity | 1h | 🟡 Mittel |
| **Phase 3** | 3.2 Mood-Velocity Neutralzone | 30 Min | 🟡 Mittel |
| **Phase 4** | 4.1 Visual: Aktive Moods | 30 Min | 🟢 Niedrig |
| **Phase 4** | 4.2 Reset-Button | 20 Min | 🟢 Niedrig |

---

## 📋 Phase 1: Kritische Bugfixes

### Ticket 1.1 — buildDrumSteps Priority-Fix

**Betroffene Datei:** `src/engine/PatternEngine.js`
**Funktion:** `buildDrumSteps(rawDrums)` (Zeile ~33-52)

**Aktueller Code (defekt):**
```javascript
for (const instrument of drumPriority) {
  if (rawDrums[instrument]?.[i]) {
    note = noteMap[instrument];
    active = true;
    // ← Kein break! Nächstes Instrument überschreibt.
  }
}
```

**Neuer Code (fix):**
```javascript
// Variante A: Break nach erstem Hit (sauberste Lösung)
for (const instrument of drumPriority) {
  if (rawDrums[instrument]?.[i]) {
    note = noteMap[instrument];
    active = true;
    break; // ← Höchste Priorität zuerst, sofort raus
  }
}
```

**Warum das funktioniert:**
Da `drumPriority` bereits korrekt sortiert ist (kick > snare > toms > cymbals > percussion), liefert `break` beim ersten Hit genau das Instrument mit der höchsten Priorität.

**Testkriterium:**
- Techno 100%, alle anderen Genres 0%, Moods alle 50 → **Kick auf Steps 0, 4, 8, 12 hörbar** ✅
- Techno + House 50/50 Mix → Kick auf 0/4/8/12 hörbar ✅
- Hip-Hop 100% → Boom-Bap Kick-Pattern hörbar ✅

**Risiken:** Keine. Rein additiver Fix (1 Zeile).

**Aufwand:** 15 Minuten (Edit + Build + Deploy + Test).

---

### Ticket 1.2 — Polyphone Drum-Steps

**Betroffene Dateien:**
1. `src/engine/PatternEngine.js` — `buildDrumSteps`, Step-Schema
2. `src/midi/MidiMapper.js` — `mapPattern`
3. `src/midi/MidiScheduler.js` — `_scheduleStep`, `_fireStepEvents`
4. `src/store/useStore.js` — ggf. Typdefinitionen

**Ziel:** Ein Drum-Step kann mehrere gleichzeitige Instrumente enthalten (Kick + CHH, Snare + Crash, etc.)

#### Schritt 1: buildDrumSteps umbauen

**Aktuelles Step-Schema:**
```javascript
{
  active: true,
  note: 36,       // ← SINGLE
  velocity: 0,
  timing: 0,
  chordNotes: [],
}
```

**Neues Step-Schema:**
```javascript
{
  active: true,           // true wenn IRGENDEIN Instrument aktiv
  note: 36,               // ← Bleibt für Abwärtskompatibilität (= erstes aktives Instrument)
  notes: [                // ← NEU: Liste aller aktiven Instrumente
    { note: 36, instrument: 'kick' },
    { note: 42, instrument: 'chh' },
    { note: 51, instrument: 'ride' },
  ],
  velocity: 0,
  timing: 0,
  chordNotes: [],
}
```

**buildDrumSteps neu:**
```javascript
function buildDrumSteps(rawDrums) {
  const instrumentKeys = ['kick','snare','loTom','midTom','hiTom','rim','clap','chh','ohh','crash','ride'];
  const noteMap = { kick:36, snare:38, loTom:45, midTom:47, hiTom:50, rim:37, clap:39, chh:42, ohh:46, crash:49, ride:51 };

  const steps = [];
  for (let i = 0; i < 16; i++) {
    const hits = [];
    for (const inst of instrumentKeys) {
      if (rawDrums[inst]?.[i]) {
        hits.push({ note: noteMap[inst], instrument: inst });
      }
    }
    steps.push({
      active: hits.length > 0,
      note: hits[0]?.note || 0,        // abwärtskompatibel
      notes: hits,                      // ← NEU
      velocity: 0,
      timing: 0,
      chordNotes: [],
    });
  }
  return { steps };
}
```

#### Schritt 2: MidiMapper.mapPattern umbauen

**Aktuell:** `step.note` wird als einzelne Note verarbeitet.

**Neu:** `step.notes[]` iterieren (wenn vorhanden), Fallback auf `step.note` für Abwärtskompatibilität.

```javascript
// In mapPattern, tracking loop:
const step = trackData.steps[stepIdx];
if (!step.active) continue;

// Priority: notes[] > note scalar
const drumNotes = trackName === 'drums' && step.notes
  ? step.notes.map(h => ({ ...h, velocity: step.velocity || step.notes_velocity || 80 }))
  : (step.note ? [{ note: step.note, velocity: step.velocity || 80 }] : []);

const notes = [
  ...drumNotes,
  ...(step.chordNotes || []).map(chord => ({
    note: chord.note,
    velocity: chord.velocity || 0,
  })),
];
```

**Velocity pro Instrument:** Optional — die Drum-Steps können pro Instrument eigene Velocity haben (Gated durch `notes_velocity` Array). In v1: gemeinsame Velocity für alle Drums pro Step.

#### Schritt 3: Velocity-Mapping anpassen

In `PatternEngine.generate()`, bei Velocity-Curve-Applikation:

```javascript
// Wenn notes[] existiert: Velocity auf alle Drum-Notes anwenden
if (track === 'drums' && trackPattern.steps[i].notes) {
  trackPattern.steps[i].notes_velocity = velocityCurve[i] || 80;
}
```

#### Schritt 4: TransportBar / LED-Leiste prüfen

**Zu prüfen:** Die 16-Step-LEDs in der TransportBar zeigen pro Step den Status. Mit polyphonen Drums muss das `step.active` Flag korrekt bleiben (true wenn IRGENDEIN Instrument aktiv).

Das ist bereits der Fall durch `hits.length > 0`.

**Testkriterien:**
- Techno 100%: Steps 0/4/8/12 zeigen Kick+CHH (= 3-4 Instrumente), hihat ist auf Offbeats solo ✅
- House 100%: Steps 0/4/8/12 zeigen Kick + manchmal Crash ✅
- Kein Regression bei Bass/Synth (die nutzen kein notes[], bleiben monophon) ✅
- MidiMapper sendet richtige Anzahl Note-Events ✅
- Scheduler feuert alle Notes gleichzeitig auf einem Step ✅
- Step-LEDs leuchten korrekt ✅

**Risiken:**
- **MIDI-Race-Condition:** Wenn Kick Note-On + CHH Note-On im selben setTimeout-Frame gesendet werden, könnte das zu leichtem Flam führen. Lösung: Beide Note-Ons im selben `delay`-setTimeout bündeln (ist bereits der Fall — alle Events eines Steps haben gleiches delay).
- **Velocity pro Instrument:** In v1 wird einheitliche Velocity verwendet. Das ist okay für den Fix, kann später verfeinert werden.

**Aufwand:** 2 Stunden (4 Dateien ändern, bauen, deployen, testen).

---

## 📋 Phase 2: Mood-Neutralität (50 = kein Effekt)

**Grundprinzip:** Alle Mood-Regler sollen bei 50 (±5) komplett neutral sein. Der Effekt beginnt graduell außerhalb der Neutralzone und erreicht volle Stärke bei 0/100.

**Formel für Neutralzone:**
```javascript
// neutralMin = 40, neutralMax = 60
function moodFactor(value, neutralMin = 40, neutralMax = 60) {
  if (value >= neutralMin && value <= neutralMax) return 0;
  if (value < neutralMin) return (neutralMin - value) / neutralMin;  // 0→1
  return (value - neutralMax) / (100 - neutralMax);                    // 0→1
}
```

---

### Ticket 2.1 — Complexity Neutralzone

**Datei:** `src/engine/MoodProcessor.js`, Funktion `applyComplexity`

**Änderungen:**
```javascript
function applyComplexity(patterns, complexity, rng) {
  const factor = moodFactor(complexity, 40, 60); // ← NEU
  if (factor === 0) return patterns;              // ← NEU: 40-60 = no-op

  // Ghost Snares: erst ab factor > 0.25 (complexity > 65)
  if (factor > 0.25) {
    drums.snare = drums.snare.map((v, i) => {
      if (v === 0 && rng() < (factor - 0.25) * 0.35) return 1;
      return v;
    });
  }

  // Offbeat-Kicks: erst ab factor > 0.45 (complexity > 75)
  if (factor > 0.45) {
    drums.kick = drums.kick.map((v, i) => {
      if (v === 0 && i % 2 === 1 && rng() < (factor - 0.45) * 0.25) return 1;
      return v;
    });
  }

  // CHH-Variationen: erst ab factor > 0.35 (complexity > 70)
  if (factor > 0.35) {
    drums.chh = drums.chh.map((v, i) => {
      if (v === 0 && rng() < (factor - 0.35) * 0.3) return 1;
      return v;
    });
  }

  // Melodic Passing-Tones: erst ab factor > 0.3 (complexity > 65)
  // (gleiche Add-Passing-Tones-Logik, mit geschärften Schwellwerten)
}
```

**Test:** Complexity 50 → Pattern identisch zu Complexity 40 (kein Unterschied). Complexity 70 → Ghost-Snares hörbar. Complexity 100 → volles Chaos.

---

### Ticket 2.2 — Groove Neutralzone

**Datei:** `src/engine/MoodProcessor.js`, Funktion `applyGroove`

**Änderungen:**
```javascript
function applyGroove(patterns, groove, rng) {
  const factor = moodFactor(groove, 45, 55); // engere Neutralzone für Groove
  if (factor === 0) return { ...patterns, _timingOffsets: new Array(16).fill(0) };

  const offsets = [];
  for (let i = 0; i < 16; i++) {
    const isOffbeat = i % 2 === 1;
    const base = isOffbeat ? 1.0 : 0.3;
    const jitter = (rng() - 0.5) * 0.5;
    offsets.push(Math.round((base + jitter) * factor * 15));
  }
  return { ...patterns, _timingOffsets: offsets };
}
```

Wichtig: Engere Neutralzone (45-55) weil Timing subtiler ist.

---

### Ticket 2.3 — Weirdness Neutralzone

**Datei:** `src/engine/MoodProcessor.js`, Funktion `applyWeirdness`

**Änderungen:**
```javascript
function applyWeirdness(patterns, weirdness, rng, scaleName = 'minor') {
  const factor = moodFactor(weirdness, 40, 60);
  if (factor === 0) return patterns; // ← NEU

  // Drum-Flips: skaliert von 0 → 0.12 bei factor=1.0
  const drums = {};
  for (const [inst, steps] of Object.entries(patterns.drums)) {
    drums[inst] = steps.map((v) => {
      if (rng() < factor * 0.12) return v === 1 ? 0 : 1;
      return v;
    });
  }

  // Note-Mutations: skaliert von 0 → 0.18 bei factor=1.0
  const mutateMelodic = (track) => {
    // ... gleiche Logik, factor statt intensity
  };
}
```

**Test:** Weirdness 50 → Pattern 100% deterministisch, keine Random-Flips.

---

### Ticket 2.4 — Density Neutralzone erweitern

**Datei:** `src/engine/MoodProcessor.js`, Funktion `applyDensity`

**Aktuell:** Nur <25 (thin out) und >65 (add ghosts) — schon relativ gut.

**Änderung:** Thresholds von 25/65 auf 35/65 erweitern.

```javascript
function applyDensity(patterns, density, rng) {
  // Ghost-Hits erst ab 65
  // Thin-Out erst ab 35
  if (density >= 35 && density <= 65) return patterns; // ← NEU: komplett neutral
  // ...
}
```

---

## 📋 Phase 3: Velocity-Verbesserung

### Ticket 3.1 — Reine Genre-Velocity bei 100% Single-Genre

**Dateien:** `src/engine/VelocityCurves.js`, `src/engine/PatternEngine.js`

**Problem:** `applyMoodToVelocityCurve` wird IMMER aufgerufen, auch wenn nur ein Genre aktiv ist und Moods auf 50 stehen.

**Lösung:**
1. In `PatternEngine.generate()` prüfen: Sind alle Genre-Weights außer einem 0?
2. Falls ja: Template-Velocity-Curve direkt verwenden, `applyMoodToVelocityCurve` skippen

```javascript
// In PatternEngine.generate(), Sektion 4 (Velocity Curves):
const activeGenres = Object.entries(genreWeights).filter(([, v]) => v > 0);
const isSingleGenre = activeGenres.length === 1;

for (const track of ['drums', 'bass', 'synth']) {
  let trackVelocityCurve;
  if (isSingleGenre) {
    // Reine Genre-Curve, keine Mood-Modulation
    const genre = activeGenres[0][0];
    trackVelocityCurve = GenreLibrary[genre]?.velocityCurve || baseCurve;
  } else {
    trackVelocityCurve = applyMoodToVelocityCurve(baseCurve, effectiveMoods[track] || moodParams, seed + track.length * 100);
  }
  nextPattern[track] = applyVelocityCurveToTrack(pattern[track], trackVelocityCurve);
}
```

**Test:** Techno 100%, alle Moods 50 → Velocity exakt [110,0,85,0,...] aus GenreLibrary.

---

### Ticket 3.2 — Mood-to-Velocity nur außerhalb Neutralzone

**Datei:** `src/engine/VelocityCurves.js`, `applyMoodToVelocityCurve`

**Änderung:** Jitter und Skalierung nur anwenden wenn der jeweilige Mood-Parameter außerhalb 40-60 liegt.

```javascript
export function applyMoodToVelocityCurve(baseCurve, mood, seed) {
  const rng = seededRandom(seed + 42);
  const eFactor = moodFactor(mood.energy, 40, 60);
  const cFactor = moodFactor(mood.complexity, 40, 60);
  const dFactor = moodFactor(mood.darkness, 40, 60);

  return baseCurve.map((v, i) => {
    if (v === 0) return 0;
    let vel = v;

    // Energy nur wenn außerhalb Neutralzone
    if (eFactor > 0) {
      const midpoint = 80;
      const energyScale = 0.5 + (0.5 + eFactor * 0.8) * 0.8; // 0.5 → 1.3
      vel = Math.round(midpoint + (vel - midpoint) * energyScale);
    }

    // Darkness nur wenn außerhalb Neutralzone
    if (dFactor > 0) {
      vel = Math.round(vel * (1 - dFactor * 0.3));
    }

    // Complexity-Jitter nur wenn außerhalb Neutralzone
    if (cFactor > 0) {
      const jitter = Math.round((rng() - 0.5) * cFactor * 40);
      vel += jitter;
    }

    return Math.max(20, Math.min(127, vel));
  });
}
```

**Test:** Techno 100%, Moods alle 50 → Velocity identisch mit Ticket 3.1-Fix.

---

## 📋 Phase 4: Quality of Life

### Ticket 4.1 — Visual: Welche Moods sind aktiv?

**Dateien:** `src/components/MoodKnobs.jsx`, `src/components/Knob.jsx`

**Feature:** Knob hat einen "aktiven" Glow wenn Wert ≠ 50 (außerhalb Neutralzone 40-60).

**Umsetzung:**
```jsx
// Knob.jsx — neue prop: isNeutral
<Knob
  value={mood.complexity}
  isNeutral={mood.complexity >= 40 && mood.complexity <= 60}
  // ...
/>

// Knob-Rendering:
<div className={cn(
  "knob-glow",
  isNeutral && "opacity-20",           // kaum sichtbar wenn neutral
  !isNeutral && "opacity-100",         // voller Glow wenn aktiv
)} />
```

**Zusätzlich:** Kleiner "🎯 neutral"-Badge unter Mood-Knobs die auf 50 (±10) stehen.

**Kein Knob-Glow-Logic-Touch am Wert selbst — nur visuell.**

---

### Ticket 4.2 — Reset-to-Genre-Default Button

**Dateien:** `src/components/TrackCard.jsx`, `src/components/GenreSliders.jsx`

**Feature:** Pro Track ein kleiner Button "🎯 Techno Default" der die Track-Params auf genre-typische Werte setzt.

**Logik:**
```javascript
const GENRE_DEFAULTS = {
  techno: { density: 60, complexity: 45, groove: 50, darkness: 55, weirdness: 45, noteLength: 50, octave: 0 },
  house:  { density: 55, complexity: 50, groove: 60, darkness: 35, weirdness: 40, noteLength: 65, octave: 0 },
  acid:   { density: 65, complexity: 55, groove: 45, darkness: 60, weirdness: 70, noteLength: 40, octave: 0 },
  trance: { density: 70, complexity: 50, groove: 40, darkness: 45, weirdness: 50, noteLength: 70, octave: 0 },
  dnb:    { density: 75, complexity: 70, groove: 55, darkness: 60, weirdness: 55, noteLength: 30, octave: 0 },
  hiphop: { density: 45, complexity: 40, groove: 70, darkness: 40, weirdness: 35, noteLength: 60, octave: -1 },
};
```

Button nur sichtbar wenn dominantes Genre klar (>50% Weight).

---

## 🧪 Test-Szenarien (alle Phasen)

Nach Abschluss aller Phasen muss Folgendes funktionieren:

| # | Szenario | Erwartung |
|---|----------|-----------|
| 1 | Techno 100%, Moods alle 50 | Four-on-the-floor Kick + CHH-Offbeat + Snare-Backbeat. Clean, kein Jitter. |
| 2 | Techno 100%, Complexity 80 | Ghost-Snares, Offbeat-Kicks, CHH-Variationen hörbar |
| 3 | Techno 100%, Groove 0 → 80 | Timing graduell swingender (kein Sprung bei 50) |
| 4 | Techno 100%, Weirdness 0 → 80 | Random-Flips erst ab ~60 hörbar, davor clean |
| 5 | Techno 50% + House 50%, Moods 50 | Hybrider Kick (Techno-Rhythmik + House-Offbeat-Variationen) |
| 6 | Hip-Hop 100%, Moods 50 | Boom-Bap Kick, kein Four-on-the-Floor |
| 7 | Techno 100%, Energy 0 → 100 | Velocity von flach (20-40) bis breit (60-127) |
| 8 | Alle Genres 0% | Gleichverteilung (16.6% pro Genre), irgendein Pattern — nicht stumm |
| 9 | Preset "Techno Heavy" laden | Kick auf 1/5/9/12, Moods genre-typisch, kein Bug |
| 10 | MIDI External Clock | Pattern spielt synchron zum externen Master, keine Timing-Drops |

---

## 🚀 Deployment

- **Build:** `npm run build` im `projects/beatgen/` Verzeichnis
- **Deploy:** `dist/` → `/var/www/apps/beatgen/dist/`
- **Caddy:** `beatgen.steppa.online` reverse-proxied, kein `uri strip_prefix` nötig (root deployment)
- **Cache-Bust:** `index.html` hat Vite-Hash-Assets → Browser-Cache kein Problem
- **Rollback:** `git revert` falls nötig

---

## 📝 Commit-Strategie

Jeder Phase einen eigenen Commit:
1. `fix: drum step priority not breaking after first hit` (Ticket 1.1)
2. `feat: polyphonic drum steps with notes[] array` (Ticket 1.2)
3. `fix: mood neutrality — 50 = no effect for complexity/groove/weirdness/density` (Phase 2)
4. `fix: pure genre velocity at 100% single-genre + mood-velocity neutral zone` (Phase 3)
5. `feat: visual mood activity indicators + reset-to-genre-default` (Phase 4)

---

_Stand: 2026-08-10 10:15. Ready for review._
