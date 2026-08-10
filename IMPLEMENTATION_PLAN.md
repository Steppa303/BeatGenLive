# BeatGen — Implementation Plan

*Erstellt: 09.08.2026 — Letztes Update: 10.08.2026*
*Basis: AUDIT.md + Code-Review der kompletten Engine/UI*

**Status:** ✅ Phase A–D komplett (A1–A3, B1–B6, C1–C4, D1–D4). Alle Phasen deployt auf `beatgen.steppa.online`. Details: `HANDOVER.md`.

---

## Teil A: Quick Wins (Engine-Audit-Fixes)

### A1 — Diatonic Chord Mode ⚠️ *Musikalisch kritisch*

**Problem:**
`_applyMelodicParams()` in `PatternEngine.js` (Zeile ~231) verwendet fest kodierte Intervalle:
```js
const intervals = chordMode === '2note' ? [7] : chordMode === '3note' ? [4, 7] : [];
```
`+4` = große Terz, `+7` = Quinte. Das sind IMMER Dur-Intervalle — auch wenn `Darkness > 60` die Skala auf Minor/Phrygian schiebt.

**Betroffene Dateien:**
- `src/engine/PatternEngine.js` → `_applyMelodicParams()`
- `src/engine/MoodProcessor.js` → `applyDarkness()` (wählt die Skala)
- `src/utils/scales.js` → `SCALES` (bereits vorhanden)

**Umsetzungsplan:**

**Schritt 1: Skala durch die Pipeline reichen**

Aktuell wählt `applyDarkness()` die Skala basierend auf Darkness + dominantem Genre, aber sie wird nur intern verwendet und nicht exportiert. Der `_applyMelodicParams()`-Call in `PatternEngine.generate()` hat keinen Zugriff darauf.

*Änderung A1.1 — `MoodProcessor.js` `applyDarkness()`:* Skalen-Namen als Metadaten zurückgeben:
```js
// In applyDarkness, zusätzlich zum Return:
return { ...patterns, bass, synth, _scaleName: scaleName };
```

*Änderung A1.2 — `MoodProcessor.js` `applyMood()`:* `_scaleName` durchreichen im Return-Objekt.

*Änderung A1.3 — `PatternEngine.js` `generate()`:* Nach `applyMood()` das `_scaleName` extrahieren:
```js
const mooded = applyMood(effectiveMood, safePattern, genreWeights, seed);
const effectiveScale = mooded._scaleName || 'minor';
```

*Änderung A1.4 — `PatternEngine.js` `_applyMelodicParams()`:* Neuen Parameter `scaleName` empfangen und diatonische Intervalle berechnen:
```js
_applyMelodicParams(melodicPattern, tp, track, bpm = 120, scaleName = 'minor') {
  // ...
  const intervals = getDiatonicChordIntervals(chordMode, scaleName);
  // ...
}
```

**Schritt 2: Diatonische Akkord-Intervalle berechnen**

Neue Utility-Funktion in `scales.js`:
```js
/**
 * Get diatonically correct chord intervals for a given scale.
 * 2-note: returns perfect 5th (always safe, same across major/minor)
 * 3-note: returns diatonic 3rd (minor=+3, major=+4) + perfect 5th
 */
export function getDiatonicChordIntervals(chordMode, scaleName) {
  if (chordMode === 'off') return [];
  
  const scale = SCALES[scaleName] || SCALES.minor;
  
  if (chordMode === '2note') {
    return [7]; // Perfect 5th — safe across all scales
  }
  
  // 3-note: Need diatonic third (scale degree 2, i.e. interval from 0 to index 1 or 2)
  // The third is the interval between scale[0] (=root) and scale[1] if the scale has a minor 2nd,
  // or between scale[0] and scale[2] for scales with major 2nd.
  // Actually: diatonic third = scale[2] - scale[0] for 7-note scales.
  // For pentatonic, we fall back to closest available.
  const diatonicThird = scale.length >= 3 
    ? (scale[2] || 4) // scale degree 2 → minor third = 3, major third = 4
    : 4;
  
  return [diatonicThird, 7]; // diatonic third + perfect fifth
}
```

Das ist der Kernfix. Die `scale[2]` gibt den dritten Skalenton (bezogen auf den Grundton 0). Für Minor-Skalen ist das `3` (kleine Terz), für Major `4` (große Terz), für Phrygian `3`, für Dorian `3`, etc.

**Schritt 3: Root-Note-Offset für Akkorde**

Die Akkord-Noten müssen wissen, welche Stufe der aktuelle Ton in der Skala ist, damit die Terz relativ zum Skalen-Grundton berechnet wird. Aktuell wird einfach `note + interval` gerechnet — das muss bleiben, ABER die Intervalle müssen zur Skala passen in der die Root-Note liegt.

Da der Ton bereits durch `applyDarkness()` auf die Skala gesnappt wurde, ist die Rechnung `note + diatonicThird` tatsächlich korrekt — solange die Intervalle skalen-konform sind. Wenn die Skala `[0,2,3,5,7,8,10]` (Minor) ist und der Ton z.B. `C` (=0 in Skala), dann ist `note+3` die kleine Terz (`D#/Eb` = `0+3=3` was in der Skala liegt). Das funktioniert.

**Risiko:** Bei pentatonischen Skalen (`[0,3,5,7,10]`) gibt es nur 5 Töne. `scale[2]` = `5` wäre die Quinte, nicht die Terz. Für Pentatonik ist die Terz `scale[1]` = `3`. Das muss die Funktion erkennen:
```js
const diatonicThird = scale.length >= 7 ? (scale[2] || 4) : (scale[1] || 3);
```

**Tests nach Implementierung:**
- Darkness=0 (Major), Chord Mode=3note → große Terz (+4) + Quinte (+7)
- Darkness=80 (Minor), Chord Mode=3note → kleine Terz (+3) + Quinte (+7)
- Darkness=90 (Phrygian), Chord Mode=3note → kleine Terz (+3) + Quinte (+7)
- Darkness=50, DnB dominant (pentatonicMinor) → scale[1]=3 (kleine Terz)

**Geschätzter Aufwand:** ~30 Minuten

---

### A2 — Weirdness Post-Snap 🎲 *Tonal integrity*

**Problem:**
`applyWeirdness()` in `MoodProcessor.js` (Zeile ~235) shifted Noten um `±3` Halbtöne — aber NACH dem Skalen-Snap in `applyDarkness()`. Die Reihenfolge in `applyMood()` ist:
```
density → complexity → darkness (skalen-snap) → energy → groove → weirdness (random shift)
```
Das Problem: Weirdness kann eine perfekt gesnappte Note aus der Skala schieben.

**Betroffene Dateien:**
- `src/engine/MoodProcessor.js` → `applyWeirdness()`, `applyMood()`

**Zwei Lösungsansätze:**

**Ansatz A: Weirdness VOR Darkness ausführen (einfach)**
```js
// applyMood() Reihenfolge ändern:
density → complexity → weirdness → darkness (skalen-snap) → energy → groove
```
Das killt den "weird"-Effekt aber fast komplett, weil Darkness die randomisierten Noten sofort wieder in die Skala zwingt. Die Weirdness-Mutationen wären nur noch im Skalen-Kontext sichtbar (was musikalisch korrekt, aber weniger "weird" ist).

**Ansatz B: Skalen-bewusste Weirdness (besser)**
```js
function applyWeirdness(patterns, weirdness, rng, scaleName) {
  if (weirdness < 15) return patterns;
  
  const factor = (weirdness - 15) / 85;
  const scale = SCALES[scaleName] || SCALES.minor;
  
  const mutateMelodic = (track) => {
    const notes = track.notes.map((n) => {
      if (n > 0 && rng() < factor * 0.18) {
        // Shift by random scale degrees instead of semitones
        const degreeShift = rng() > 0.5 ? 1 : -1; // ±1 scale degree
        const semitone = n % 12;
        // Find current scale degree
        const currentDegree = scale.indexOf(semitone);
        if (currentDegree === -1) return n; // Not in scale, skip
        const newDegree = currentDegree + degreeShift;
        if (newDegree < 0 || newDegree >= scale.length) return n;
        const newSemitone = scale[newDegree];
        const octave = Math.floor(n / 12);
        return Math.max(24, Math.min(84, octave * 12 + newSemitone));
      }
      return n;
    });
    return { ...track, notes };
  };
  // ...
}
```

**Empfehlung:** Ansatz B — skalen-bewusste Weirdness. Behält den Weirdness-Charakter (Noten bewegen sich) aber hält sie in der Skala.

**Änderungen:**
1. `applyMood()` gibt `_scaleName` bereits aus (von A1) → an `applyWeirdness()` durchreichen
2. `applyWeirdness()` akzeptiert `scaleName` Parameter
3. Melodische Mutationen arbeiten auf Skalen-Degrees statt Halbtönen
4. Drum-Mutationen (flip) bleiben unverändert — Drums haben keine Tonhöhenprobleme

**Geschätzter Aufwand:** ~15 Minuten

---

### A3 — External Clock Status Text 🏷️ *UI-Clarity*

**Problem:**
`TransportBar.jsx` zeigt einen disabled Play-Button bei `externalTransportActive`. Der Button zeigt entweder "EXT", "Wait", oder "EXT" (je nach Sub-State). Das ist kryptisch. Nutzer denken, die App sei abgestürzt.

**Betroffene Dateien:**
- `src/components/TransportBar.jsx`

**Umsetzungsplan:**

**Schritt 1: Status-Label unter dem Play-Button**

Statt nur das Symbol im Button zu ändern, ein kleines Text-Label UNTER dem Button platzieren, das den Status erklärt:

```
   ⏸ / ▶
  [Status]
```

**Schritt 2: State-Mapping für Label**

| Zustand | Button-Symbol | Label-Text | Farbe |
|---------|--------------|------------|-------|
| `clockSource='midi'` + `!isExternalRunning` | ⏳ "Wait" | `Waiting for MIDI Clock...` | Violett (#a855f7) |
| `clockSource='midi'` + `isExternalRunning` | ⏯ "EXT" | `External Clock Active` | Violett (#a855f7) |
| `clockSource='internal'` + `externalTransportActive` | ⏯ "EXT" | `External Transport` | Orange (#f59e0b) |
| Normal spielend | ⏹ Stop | — | — |
| Normal gestoppt | ▶ Play | — | — |

**Schritt 3: Label-Markup**

```jsx
{transportLocked && (
  <span 
    className="text-[9px] font-medium text-center leading-tight mt-0.5"
    style={{ color: clockSource === 'midi' ? '#a855f7' : '#f59e0b' }}
  >
    {clockSource === 'midi' 
      ? (isExternalRunning ? 'Ext Clock Active' : 'Waiting for Clock') 
      : 'Ext Transport'}
  </span>
)}
```

Das Label kommt direkt unter dem Play-Button, in der Flex-Column der Button-Gruppe.

**Geschätzter Aufwand:** ~10 Minuten

---

## Teil B: MIDI CC Automation (LFO-System)

### Architektur-Übersicht

```
┌─────────────────────────────────────────────────────────┐
│                    BeatGen App                           │
│                                                         │
│  ┌──────────────┐    ┌──────────────────────────────┐  │
│  │ PatternEngine│    │     CCAutomationEngine        │  │
│  │              │    │                              │  │
│  │ generate()   │    │  ┌──────────┐ ┌───────────┐ │  │
│  │              │    │  │ LFO Pool │ │Envelope   │ │  │
│  └──────┬───────┘    │  │(sine, sq │ │Gen        │ │  │
│         │            │  │ tri, saw │ │(ADSR)     │ │  │
│         │            │  │ rnd, S&H)│ │           │ │  │
│         ▼            │  └────┬─────┘ └─────┬─────┘ │  │
│  ┌──────────────┐    │       │             │       │  │
│  │ MidiMapper   │    │       ▼             ▼       │  │
│  │              │    │  ┌──────────────────────┐   │  │
│  │ mapPattern() │    │  │   ModMatrix          │   │  │
│  └──────┬───────┘    │  │  source → target     │   │  │
│         │            │  │  depth, polarity      │   │  │
│         │            │  └──────────┬───────────┘   │  │
│         │            │             │               │  │
│         ▼            │             ▼               │  │
│  ┌──────────────────────────────────────────────┐   │  │
│  │           MidiScheduler                      │   │  │
│  │                                              │   │  │
│  │  Per-Step: Note Events + CC Events           │   │  │
│  │  CC Events: { type:'cc', channel, cc, value }│   │  │
│  └──────────────────────┬───────────────────────┘   │  │
│                         │                           │  │
│                         ▼                           │  │
│  ┌──────────────────────────────────────────────┐   │  │
│  │           MidiEngine                         │   │  │
│  │  sendCC(channel, cc, value) ✅ already exists │   │  │
│  └──────────────────────────────────────────────┘   │  │
└─────────────────────────────────────────────────────────┘
```

### B1 — Neue Engine: `CCAutomationEngine.js`

**Datei:** `src/engine/CCAutomationEngine.js`

**Konzept:**
Ein separater Engine-Modul, der pro Step CC-Werte berechnet und als Event-Array zurückgibt. Wird vom Scheduler parallel zu den Note-Events gesendet.

#### B1.1 — LFO-Typen

```js
export const LFO_WAVEFORMS = {
  sine:       (phase) => Math.sin(phase * Math.PI * 2),
  square:     (phase) => phase < 0.5 ? 1 : -1,
  triangle:   (phase) => phase < 0.25 ? phase * 4 : phase < 0.75 ? 2 - phase * 4 : phase * 4 - 4,
  sawtooth:   (phase) => (phase * 2) - 1,
  reverseSaw: (phase) => 1 - (phase * 2),
  random:     (phase) => Math.random() * 2 - 1, // S&H style
  noise:      (phase) => (Math.sin(phase * 9973) * Math.cos(phase * 7919)) % 1 * 2 - 1, // Deterministic pseudo-noise
};
```

#### B1.2 — LFO-Konfiguration

```js
/**
 * @typedef {Object} LFOConfig
 * @property {string} id - Unique ID
 * @property {string} waveform - 'sine'|'square'|'triangle'|'sawtooth'|'reverseSaw'|'random'|'noise'
 * @property {number} rate - In Hz (e.g. 0.25 = 1 bar at 120 BPM, 2.0 = 8th note)
 * @property {number} depth - 0-127 (CC range)
 * @property {number} phase - 0-1, initial phase offset
 * @property {number} targetCC - MIDI CC number (e.g. 74 = Filter Cutoff)
 * @property {number} targetChannel - MIDI channel
 * @property {string} syncMode - 'free'|'beat' (beat-synced rates: 1/1, 1/2, 1/4, etc.)
 */
```

#### B1.3 — Rate-Tabelle für Beat-Sync

```js
export const BEAT_SYNC_RATES = {
  '1/1': 1/16,    // 1 cycle per 16 steps (1 bar)
  '1/2': 2/16,    // 1 cycle per 8 steps
  '1/4': 4/16,    // 1 cycle per 4 steps (1 beat)
  '1/8': 8/16,
  '1/16': 1,      // 1 cycle per step
  '1/32': 2,
  '1/64': 4,
  '2/1': 1/32,    // 1 cycle per 2 bars
  '4/1': 1/64,
};
```

#### B1.4 — Core Klasse

```js
class CCAutomationEngine {
  constructor() {
    this.lfos = [];           // Active LFO instances
    this.envelopes = [];      // One-shot envelopes
    this.phaseAccumulator = new Map(); // lfoId → current phase
  }

  /**
   * Add an LFO
   */
  addLFO(config) {
    this.lfos.push({ ...config, id: config.id || crypto.randomUUID() });
  }

  /**
   * Remove an LFO
   */
  removeLFO(id) {
    this.lfos = this.lfos.filter(l => l.id !== id);
  }

  /**
   * Calculate CC values for a single step
   * @param {number} stepIndex - 0-15
   * @param {number} bpm - Current BPM
   * @returns {Array} - CC events [{ type:'cc', channel, cc, value }]
   */
  getCCEventsForStep(stepIndex, bpm) {
    const events = [];
    const stepDuration = 60000 / bpm / 4;

    for (const lfo of this.lfos) {
      // Calculate phase increment for this step
      let phaseIncrement;
      if (lfo.syncMode === 'beat' && lfo.beatRate) {
        phaseIncrement = BEAT_SYNC_RATES[lfo.beatRate] || 1/16;
      } else {
        // Free-running: rate in Hz × step duration
        phaseIncrement = lfo.rate * (stepDuration / 1000);
      }

      // Accumulate phase
      const currentPhase = (this.phaseAccumulator.get(lfo.id) || lfo.phase || 0) + phaseIncrement;
      this.phaseAccumulator.set(lfo.id, currentPhase % 1);

      // Get waveform value
      const waveform = LFO_WAVEFORMS[lfo.waveform] || LFO_WAVEFORMS.sine;
      const rawValue = waveform(currentPhase % 1);

      // Scale to CC range (0-127)
      const centerValue = 64;
      const ccValue = Math.round(centerValue + rawValue * (lfo.depth / 2));
      const clampedValue = Math.max(0, Math.min(127, ccValue));

      events.push({
        type: 'cc',
        channel: lfo.targetChannel,
        cc: lfo.targetCC,
        value: clampedValue,
      });
    }

    return events;
  }

  /**
   * Reset all LFO phases (e.g. on transport start)
   */
  resetPhases() {
    this.phaseAccumulator.clear();
  }
}
```

### B2 — MidiMapper-Erweiterung

**Datei:** `src/midi/MidiMapper.js`

**Änderung:** `mapPattern()` erweitern, um CC-Events einzufügen:

```js
mapPattern(pattern, tracks, bpm = 120, ccEvents = []) {
  // ... bestehende Logik ...
  
  for (let stepIdx = 0; stepIdx < 16; stepIdx++) {
    const events = [];
    
    // Note events (bestehend)
    // ...
    
    // CC events für diesen Step
    if (ccEvents[stepIdx]) {
      events.push(...ccEvents[stepIdx]);
    }
    
    allSteps.push(events);
  }
  
  return allSteps;
}
```

### B3 — MidiScheduler-Erweiterung

**Datei:** `src/midi/MidiScheduler.js`

**Änderung:** CC-Events in `_scheduleStep()` und `_fireStepEvents()` behandeln:

```js
_scheduleStep(stepIdx, time) {
  // ... bestehende Note-Event-Logik ...
  
  for (const event of events) {
    if (event.type === 'noteOn') {
      // bestehend
    } else if (event.type === 'cc') {
      const delay = Math.max(0, time - now);
      setTimeout(() => {
        this.midiEngine.sendCC(event.channel, event.cc, event.value);
      }, delay);
    }
  }
}
```

`sendCC()` existiert bereits in `MidiEngine` — muss nicht neu gebaut werden.

### B4 — Store-Erweiterung

**Datei:** `src/store/useStore.js`

Neue State-Slices:

```js
// CC Automation
ccAutomation: {
  enabled: false,
  lfos: [
    // Default: one LFO on synth channel
    // { id: 'lfo1', waveform: 'sine', rate: 0.5, depth: 40, targetCC: 74, targetChannel: 3, syncMode: 'beat', beatRate: '1/4' }
  ],
},

// Actions
setCCAutomationEnabled: (enabled) => set(state => ({
  ccAutomation: { ...state.ccAutomation, enabled }
})),
addLFO: (config) => set(state => ({
  ccAutomation: {
    ...state.ccAutomation,
    lfos: [...state.ccAutomation.lfos, { id: Date.now().toString(36), ...config }],
  }
})),
removeLFO: (id) => set(state => ({
  ccAutomation: {
    ...state.ccAutomation,
    lfos: state.ccAutomation.lfos.filter(l => l.id !== id),
  }
})),
updateLFO: (id, updates) => set(state => ({
  ccAutomation: {
    ...state.ccAutomation,
    lfos: state.ccAutomation.lfos.map(l => l.id === id ? { ...l, ...updates } : l),
  }
})),
```

### B5 — App.jsx Integration

**Datei:** `src/App.jsx`

In `generatePattern()` und im Scheduler-Setup die CCAutomationEngine einbinden:

```js
import CCAutomationEngine from './engine/CCAutomationEngine';

const ccEngine = new CCAutomationEngine();

// In der Step-Loop des Schedulers:
const ccEvents = [];
for (let i = 0; i < 16; i++) {
  ccEvents.push(ccEngine.getCCEventsForStep(i, bpm));
}
const pattern = mapper.mapPattern(rawPattern, tracks, bpm, ccEvents);
```

### B6 — UI: CCAutomation Panel (später)

Neues Component: `CCAutomationPanel.jsx`

- LFO-Liste mit Add/Remove
- Visualisierung der Wellenform (Canvas/SVG Mini-Preview)
- Parameter: Waveform-Dropdown, Rate-Knob (mit Beat-Sync-Toggle), Depth-Knob, Target-CC-Selector
- Target-Channel Badge (farblich: Drums/Bass/Synth)
- Enable/Disable Toggle für gesamte Automation

**MIDI CC Reference (für UI-Presets):**
```
74  = Filter Cutoff      — am häufigsten verwendet
71  = Filter Resonance
 7  = Channel Volume
10  = Pan
 1  = Modulation Wheel
91  = Reverb Send
93  = Chorus Send
72  = Release Time
73  = Attack Time
```

### B7 — Zukünftige Erweiterungen (Phase 2)

1. **Envelope-Generator:** ADSR-Envelope pro Step (für Filter-Sweeps, Pumps)
2. **Mod-Matrix:** LFO/Envelope → multiple CCs mit individueller Depth/Polarity
3. **Preset-gebundene Automation:** LFO-Konfigurationen in Presets speichern
4. **Morph-Automation:** LFO-Parameter zwischen zwei Konfigurationen interpolieren

---

## Teil C: Implementierungs-Reihenfolge

| Phase | Task | Aufwand | Prio | Status |
|-------|------|---------|------|--------|
| 🔴 **A1** | Diatonic Chord Mode | ~30 Min | ⚠️ Kritisch | ✅ Done |
| 🔴 **A2** | Weirdness Post-Snap | ~15 Min | ⚠️ Kritisch | ✅ Done |
| 🟢 **A3** | External Clock Status | ~10 Min | Low | ✅ Done |
| 🔵 **B1** | CCAutomationEngine (Core) | ~60 Min | Feature | ✅ Done |
| 🔵 **B2** | MidiMapper CC-Integration | ~15 Min | Feature | ✅ Done |
| 🔵 **B3** | MidiScheduler CC-Support | ~15 Min | Feature | ✅ Done |
| 🔵 **B4** | Store CC-Slices | ~20 Min | Feature | ✅ Done |
| 🔵 **B5** | App.jsx Integration | ~20 Min | Feature | ✅ Done |
| 🔵 **B6** | UI Panel | ~90 Min | Feature | ✅ Done |
| 🟣 **D1** | Deploy Phase C | ~5 Min | ⚠️ Kritisch | ✅ Done |
| 🟣 **D2** | Velocity Scaling | ~30 Min | ⚠️ Kritisch | ✅ Done |
| 🟣 **D3** | Weight als Velocity | ~20 Min | ⚠️ Kritisch | ✅ Done |
| 🟣 **D4** | Default-Weights | ~10 Min | Low | ✅ Done |

**Gesamt Quick Wins:** ~55 Minuten ✅
**Gesamt CC Automation:** ~3.5 Stunden ✅
**Gesamt Drum Mix Fix (Phase D):** ~65 Minuten ✅
**Gesamt alle Phasen:** ~5.5 Stunden ✅

---

## Teil D: Offene Diskussionspunkte

1. **Key/Scale Lock (AUDIT #3):** Eigenständiges Feature, braucht UI-Design + Store + Engine-Änderung. ⚠️ In Planung.

2. **Noten-Mittelwert (AUDIT #2.2):** ❌ Absichtlich so gelassen — das Averaging IST der Hybrid-Mix.

3. **Breakdown Button (AUDIT #5):** Gute Idee, für spätere Performance-Features-Runde.

### Abgeschlossene Punkte
- ✅ **Chord Mode (AUDIT #2.2):** Phase A1 — diatonische Intervalle aus der Skala
- ✅ **Weirdness (AUDIT #2.2):** Phase A2 — skalen-bewusste Mutationen
- ✅ **External Clock UI (AUDIT #1.2):** Phase A3 — Status-Label unter Play-Button
- ✅ **CC Automation (AUDIT #3.2):** Phase B1–B6 — LFO-System mit 7 Waveforms
- ✅ **Polyphone Drums + Mix (AUDIT):** Phase C+D — step.notes[], Velocity-Scaling, Weight→Velocity