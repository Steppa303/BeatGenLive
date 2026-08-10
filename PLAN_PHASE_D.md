# PLAN PHASE D — Drum Polyphonie & Mixing Fix

_Stand: 2026-08-10 11:30 CEST — basierend auf Audit Phase C_

---

## 🔍 Root Cause Analyse (warum Phase C nicht funktioniert)

### Problem #0: Phase C wurde nie deployed

Der Build in `dist/` (`index-Dqr33eKU.js`, 10:31 Uhr) enthält Phase C mit polyphonen Drums (`step.notes[]`) und Mood-Neutralität. Auf dem Server unter `/var/www/apps/beatgen/` liegt aber Phase B (`index-BsxQo2Z6.js`, 9. August 22:33).

**Symptom:** Du testest Code ohne `step.notes[]`. Der Drum-Priority-Fix (`4def295`) implementierte `break` nach dem ersten aktiven Instrument — das tötet Polyphonie komplett. Nur Kick wird gespielt, CHH/Crash/OHH verschwinden. Der Working-Tree-Code hat `step.notes[]` bereits, aber beides ist nie auf dem Server gelandet.

### Problem #1: Velocity-Desaster bei polyphonen Drums

Selbst MIT `step.notes[]`: Die aktuelle Velocity-Logik setzt ALLE Drum-Instrumente eines Steps auf die gleiche Velocity:

```javascript
// PatternEngine.generate() — Zeile ~190
const stepVel = trackVelocityCurve[i] || 80;
notes: step.notes.map(dn => ({
    ...dn,
    velocity: step.active ? stepVel : 0,
})),
```

Techno Step 0 → Kick, CHH, Crash, Ride bekommen ALLE Velocity 110. Auf MIDI Channel 10 gleichzeitig. Das klingt wie Brei — die Kick geht im Hihat/Crash-Lärm unter. Kein Wunder dass du Percussion auf 0 ziehen musst.

### Problem #2: Drum-Weights steuern nur Probability

`mixDrumPattern()` in `GenreMixer.js` nutzt weights als Wahrscheinlichkeits-Filter:

```javascript
// GenreMixer.js — mixDrumPattern()
const weight = (drumWeights[instrument] ?? 100) / 100;
if (prob > threshold) {
  pattern.push(rng() < weight ? 1 : 0);  // ← an/aus, keine Velocity
}
```

Weight < 100 → zufällig Hits entfernen. Weight = 0 → Instrument komplett weg. Es gibt keine "leiser"-Option. Du kannst CHH nicht leiser machen — nur an oder aus.

### Problem #3: `step.notes[].velocity` wird NACH `buildDrumSteps()` gesetzt

`buildDrumSteps()` erzeugt `notes[]` ohne Velocity (velocity=0 im Objekt nicht enthalten). Die Velocity wird erst in `PatternEngine.generate()` Schritt 4 gesetzt — und dort pauschal für ALLE Drum-Instrumente eines Steps mit dem gleichen Wert.

---

## 🎯 Der Plan — 4 Tickets

### D1: Phase C deployen — `deploy-phase-c`

**Ziel:** Phase C Code (polyphone Drums, Mood-Neutralität, Velocity-Fix, QoL) auf den Server bringen.

**Aktion:**
```bash
cd /root/.local/.openclaw/workspace/projects/beatgen
npm run build
rm -rf /var/www/apps/beatgen/assets /var/www/apps/beatgen/index.html /var/www/apps/beatgen/favicon.svg
cp -r dist/* /var/www/apps/beatgen/
curl -sI https://beatgen.steppa.online  # Verify 200 + neuer Hash
```

**Vorher:** Server hat Phase B (`index-BsxQo2Z6.js`)
**Nachher:** Server hat Phase C (`index-Dqr33eKU.js`)

**Risiko:** Build-Errors? Phase C wurde schon erfolgreich gebaut (0 Errors, 31. Juli). Kein Risiko.

**Bestehende Issues NACH D1 (zu fixen in D2-D4):**
- Kick + CHH + Crash + Ride teilen gleiche Velocity → Kick unterdrückt
- Drum-Weights sind reiner Probability-Filter → keine Feinabstimmung

---

### D2: Per-Instrument Velocity Scaling — `drum-velocity-scaling`

**Ziel:** Jedes Drum-Instrument hat eine eigene Default-Velocity-Skalierung. Kick bleibt bei 100%, Hihats werden leiser, Crash moderat. Mix ist sofort klar ohne manuelle Anpassung.

**Dateien:** `PatternEngine.js` (1 neue Konstante + 1 geänderte Sektion)

**Änderung 1: Velocity-Scale-Map in `buildDrumSteps()`**

```javascript
// Neue Konstante (vor oder in buildDrumSteps)
const DRUM_VELOCITY_SCALE = {
  kick: 1.00,      // voll durch — muss dominieren
  snare: 0.95,     // fast voll
  loTom: 0.75,     // Toms im Hintergrund
  midTom: 0.70,
  hiTom: 0.65,
  rim: 0.65,       // Rimshot dezent
  clap: 0.85,      // Clap prominent aber nicht dominant
  chh: 0.55,       // Closed HH — tickert dezent
  ohh: 0.50,       // Open HH — atmosphärisch
  crash: 0.72,     // Crash — Akzent aber nicht alles übertönend
  ride: 0.60,      // Ride — Hintergrund
};
```

**Änderung 2: Velocity in `notes[]` Objekte schreiben**

In `buildDrumSteps()`, nach dem Sammeln der `activeNotes`:

```javascript
for (const instrument of instruments) {
  if (rawDrums[instrument]?.[i]) {
    activeNotes.push({
      note: noteMap[instrument],
      instrument,
      velocityScale: DRUM_VELOCITY_SCALE[instrument] || 0.7,  // ← NEU
    });
  }
}
```

**Änderung 3: Velocity-Scaling in `PatternEngine.generate()` anwenden**

Statt pauschaler Velocity-Zuweisung, `velocityScale` aus dem Note-Objekt nutzen:

```javascript
// ALT (Zeile ~190):
notes: step.notes.map(dn => ({
    ...dn,
    velocity: step.active ? stepVel : 0,
})),

// NEU:
notes: step.notes.map(dn => ({
    ...dn,
    velocity: step.active ? Math.round(stepVel * (dn.velocityScale || 0.7)) : 0,
})),
```

**Ergebnis:** Techno Step 0 → Kick=110, CHH≈60, Crash≈79, Ride≈66. Kick dominiert klar, Hihat ist dezent hörbar. Kein Brei mehr.

**Test-Szenario:** Techno 100%, alle Moods 50, alle Drum-Weights 100 → Kick klar auf jedem Beat, CHH im Hintergrund, Crash als Akzent auf 1.

---

### D3: Drum-Weight als Velocity-Multiplikator — `drum-weight-velocity`

**Ziel:** Drum-Weights (kickWeight, chhWeight, etc.) steuern nicht nur Probability (an/aus), sondern auch die Velocity. Weight=100 → volle Velocity, Weight=50 → halbe Velocity, Weight=0 → Instrument komplett weg.

**Dateien:** `PatternEngine.js` (1 Stelle in `generate()`), `GenreMixer.js` (1 Stelle in `mixDrumPattern()`)

**Problem-Analyse (D3 vs Status Quo):**

Aktuell in `GenreMixer.mixDrumPattern()`:
```javascript
const weight = (drumWeights[instrument] ?? 100) / 100;
// ...
if (prob > threshold) {
  pattern.push(rng() < weight ? 1 : 0);  // ← pure Probability
}
```

Das bleibt so für den Probability-Filter. Neu: Der Weight-Wert wird zusätzlich an `PatternEngine.generate()` durchgereicht und dort auf Velocity angewandt.

**Änderung 1: Drum-Weights in `PatternEngine.generate()` nutzen**

In der Velocity-Application (Schritt 4), die drumWeights als Velocity-Multiplikator anwenden:

```javascript
// PatternEngine.generate() — nach buildDrumSteps, in Schritt 4
if (track === 'drums' && nextPattern[track]?.steps) {
  const dw = trackParams?.drums || {};
  nextPattern[track] = {
    ...nextPattern[track],
    steps: nextPattern[track].steps.map((step, i) => {
      if (!step.notes || step.notes.length === 0) return step;
      const stepVel = trackVelocityCurve[i] || 80;
      return {
        ...step,
        notes: step.notes.map(dn => {
          const baseVel = step.active ? stepVel : 0;
          const instrWeight = (dw[`${dn.instrument}Weight`] ?? 100) / 100;  // 0.0–2.0
          const scaleVel = dn.velocityScale || 0.7;
          // Combine: base velocity × instrument scale × drum weight
          const finalVel = Math.round(baseVel * scaleVel * instrWeight);
          return {
            ...dn,
            velocity: step.active ? Math.max(1, Math.min(127, finalVel)) : 0,
          };
        }),
      };
    }),
  };
}
```

**Änderung 2: Drum-Weights via `buildDrumSteps` Parameter**

`buildDrumSteps()` akzeptiert bereits keine weights. Die Velocity-Scales sind in `notes[]` gespeichert, die Multiplikation mit drumWeights passiert in `generate()` — sauberere Trennung.

**Wichtig:** `drumWeights` kommen via `trackParams.drums.*Weight` aus dem Store. Das `DrumMixPanel` hat Slider 0–200%. Weight=100 → normale Velocity, Weight=50 → halbe Velocity, Weight=200 → doppelte Velocity.

**Ergebnis:** User zieht `chhWeight` auf 30% → CHH-Velocity = scaleVel(0.55) × weight(0.30) × stepVel(110) ≈ 18. Praktisch unhörbar, aber nicht komplett weg. Bei 0% → Velocity=0 → komplett stumm.

**Test-Szenarien:**
1. Alle Drum-Weights auf 100 → Mix wie D2 (Kick dominiert)
2. `chhWeight` auf 30 → Hihat sehr leise aber noch da
3. `crashWeight` auf 0 → Crash komplett weg
4. `kickWeight` auf 200 → Kick doppelt so laut (Velocity 127 gecappt)

---

### D4: Default-Drum-Weights anpassen — `adjust-drum-defaults`

**Ziel:** Techno-Defaults in `GENRE_DEFAULTS` anpassen, damit der Out-of-the-Box-Mix schon stimmt. Hihats und Percussion sind dezenter, Kick und Snare dominieren.

**Datei:** `GenreLibrary.js` → `GENRE_DEFAULTS.techno.drums`

**Aktuell (problematisch):**
```javascript
techno: {
  drums: {
    // ...
    chhWeight: 110,    // ← zu laut! Hihat übertönt Kick
    ohhWeight: 50,     // ← ok-ish
    crashWeight: 20,   // ← ok (nur auf Step 0)
    rideWeight: 40,    // ← ok
    rimWeight: 50,     // ← ok
    // ...
  },
}
```

**Neu (ausbalanciert):**
```javascript
techno: {
  drums: {
    // ...
    kickWeight: 110,     // unverändert — Kick muss ballern
    snareWeight: 80,     // unverändert
    chhWeight: 65,       // 110 → 65   dezenter Hihat-Tick
    ohhWeight: 45,       // 50  → 45   leicht reduziert
    crashWeight: 25,     // 20  → 25   minimal lauter (nur Step 0)
    rideWeight: 45,      // 40  → 45   Ride etwas präsenter
    rimWeight: 50,       // unverändert
    clapWeight: 60,      // unverändert
    loTomWeight: 80,     // unverändert
    midTomWeight: 60,    // unverändert
    hiTomWeight: 40,     // unverändert
    // ...
  },
}
```

**Auch checken: House, Acid, Trance Defaults**
- House: `chhWeight: 110 → 65` (same issue)
- Acid: `chhWeight: 100 → 60`
- Trance: `chhWeight: 100 → 65`
- DnB: `chhWeight: 100 → 65`
- HipHop: `chhWeight: 100 → 65`

**Generelle Regel:** Kein Hihat-Instrument sollte Default > 70 haben. Die Velocity-Scaling in D2 (0.55 für CHH) ist der strukturelle Fix — die Default-Weights sind der Feinschliff.

---

## 📊 Datenfluss (nach Phase D)

```
GenreMixer.mixDrumPattern()
  ├─ drumWeights[inst] / 100 → Probability-Filter (an/aus)
  └─ → rawDrums[inst][i] = 0 oder 1

buildDrumSteps(rawDrums)
  ├─ Alle aktiven Instrumente pro Step → notes[]
  └─ velocityScale aus DRUM_VELOCITY_SCALE[instrument]

PatternEngine.generate() — Schritt 4 (Velocity)
  ├─ trackVelocityCurve[i] = Basis-Velocity pro Step
  ├─ × dn.velocityScale            (D2: Per-Instrument Scale)
  ├─ × drumWeights[inst] / 100     (D3: User-Weight als Velocity-Multiplikator)
  └─ → finalVel, gecappt auf 1–127

MidiMapper.mapPattern()
  ├─ step.notes[] → pro Drum-Instrument ein NoteOn/Off
  └─ scaleVelocity() pro Note (Track-Volume)
```

---

## 📋 Implementierungs-Reihenfolge & Abhängigkeiten

| # | Ticket | Dateien | Abhängig von | Aufwand |
|---|--------|---------|-------------|---------|
| D1 | Deploy Phase C | `dist/` → Server | — | 5 Min |
| D2 | Velocity Scaling | `PatternEngine.js` | D1 | 30 Min |
| D3 | Weight als Velocity | `PatternEngine.js` | D2 | 20 Min |
| D4 | Default-Weights | `GenreLibrary.js` | D3 | 10 Min |

**Reihenfolge ist kritisch:** D2 muss VOR D3 kommen, weil D3 die `velocityScale` aus D2 als Basis nutzt. D4 ist unabhängig aber sinnvoll nach D3 (testet die neuen Defaults gleich mit).

---

## 🧪 Test-Szenarien (Post-Deploy)

| # | Setup | Erwartung | Was testet |
|---|-------|-----------|------------|
| T1 | Techno 100%, alle Moods 50, alle Weights 100 | Kick (4-on-floor) klar hörbar, CHH dezent auf 8ths, Crash auf 1, Ride auf 2,6,10,14 | D2 Polyphonie + Mix |
| T2 | Wie T1, `chhWeight` auf 0 | Kick klar, keine Hihats | D3 Weight→0 killt Instrument |
| T3 | Wie T1, `chhWeight` auf 30 | Kick klar, Hihats sehr leise aber hörbar | D3 Weight→Velocity |
| T4 | Wie T1, `kickWeight` auf 200 | Kick Velocity=127 (gecappt), trotzdem hörbar | D3 Cap-Verhalten |
| T5 | Techno 100%, `chhWeight` auf 70 (Default nach D4) | Out-of-the-box guter Mix | D4 Defaults |
| T6 | House 100%, alle Moods 50, alle Weights 100 | Kick+CHH+Rim+Clap polyphon, keine Überschneidungs-Artefakte | Genre-übergreifend |
| T7 | Techno 50% + House 50%, alle Moods 50 | Blended Pattern, polyphone Drums funktionieren | Multi-Genre Polyphonie |
| T8 | Alle Genres 0% → alle Weights 0 | Stille (kein Crash) | Edge-Case |

---

## 📦 Build & Deploy (nach allen Tickets)

```bash
cd /root/.local/.openclaw/workspace/projects/beatgen
npm run build
rm -rf /var/www/apps/beatgen/assets /var/www/apps/beatgen/index.html /var/www/apps/beatgen/favicon.svg
cp -r dist/* /var/www/apps/beatgen/
curl -sI https://beatgen.steppa.online
```

---

## ⚠️ Risiken & Edge Cases

1. **Velocity-Cap bei 127:** Wenn kickWeight=200 + velocityScale=1.0 + stepVel=110 → 220, gecappt auf 127. Das ist fine — Kick kann nicht lauter als 127. Aber User muss verstehen dass Weight > 127/stepVel keine weitere Erhöhung bringt.

2. **Probability-Filter vs Velocity-Multiplier:** Zwei separate Mechanismen. Weight < 100 → sowohl weniger Hits (Probability) ALS AUCH leisere Hits (Velocity). Bei Weight=50: ~50% der Hits überleben, und die überlebenden sind halb so laut. Das ist intentional — "dieses Instrument weniger prominent".

3. **Weight=200 Edge Case:** Velocity × 2.0 kann 127 übersteigen → Cap greift. Probability: Weight > 100 fügt Ghost-Hits hinzu (30% Chance pro Prozentpunkt über 100). Beide Effekte parallel.

4. **Chord-Mode Drums:** Nicht betroffen. `chordNotes` sind nur für Bass/Synth relevant.

5. **CC Automation:** Nicht betroffen. CC-LFOs arbeiten auf separaten Channels, unabhängig von Drum-Velocity.

---

## 🎯 Erfolgskriterium

> Techno 100%, alle Moods auf 50, alle Drum-Weights auf 100 → Four-on-the-floor Kick ist SOFORT und KLAR hörbar, CHH tickert dezent im Hintergrund, Crash und Ride sind als Akzente wahrnehmbar. Kein Instrument übertönt die Kick. User muss NICHTS anpassen für einen guten Grund-Mix.
