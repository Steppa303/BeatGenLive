# BeatGen — Handover & Deployment

_Stand: 2026-08-10 14:42 CEST — Phase D (Drum Polyphonie & Mixing Fix) abgeschlossen_

---

## 🎯 Phase D: Drum Polyphonie & Mixing Fix (2026-08-10 11:37–11:41)

**Plan-Referenz:** `PLAN_PHASE_D.md`
**Build:** ✅ 0 Errors, `index-Clx9o-rQ.js` (440 KB unkomprimiert, 134 KB gzip)
**Diff:** Phase C → Phase D: 2 Dateien, ~80 Lines geändert

### Root Cause (warum Drums scheiße klangen)
1. Phase C war nie deployed — Server lief auf Phase B ohne `step.notes[]`
2. Alle Drum-Instrumente eines Steps teilten die gleiche Velocity → Brei
3. Drum-Weights (0–200%) steuerten nur Probability (an/aus), keine Lautstärke
4. CHH-Weight-Defaults waren 100–110 → Hihat übertönte Kick

### D1: Phase C deployen ✅
- Phase C Code (polyphone Drums, Mood-Neutralität, QoL) auf Server gebracht
- Vorher: `index-BsxQo2Z6.js` (Phase B) → Nachher: `index-Dqr33eKU.js` (Phase C)

### D2: Per-Instrument Velocity Scaling ✅

**Datei:** `PatternEngine.js` — Neue Konstante `DRUM_VELOCITY_SCALE` + `velocityScale` in `buildDrumSteps()`

```javascript
const DRUM_VELOCITY_SCALE = {
  kick: 1.00,   snare: 0.95,  loTom: 0.75,  midTom: 0.70,  hiTom: 0.65,
  rim: 0.65,    clap: 0.85,   chh: 0.55,     ohh: 0.50,     crash: 0.72,
  ride: 0.60,
};
```

- `buildDrumSteps()` speichert `velocityScale` pro Drum-Instrument im `notes[]` Array
- `PatternEngine.generate()` Schritt 4: `velocity = stepVel × velocityScale`
- Ergebnis: Techno Step 0 → Kick≈110, CHH≈60, Crash≈79, Ride≈66 — Kick dominiert klar

### D3: Drum-Weight als Velocity-Multiplikator ✅

**Datei:** `PatternEngine.js` — Velocity-Applikation in `generate()` Schritt 4

```javascript
const instrWeight = (dw[`${dn.instrument}Weight`] ?? 100) / 100;  // 0.0–2.0
const scaleVel = dn.velocityScale || 0.7;
const finalVel = Math.round(baseVel * scaleVel * instrWeight);
const velocity = step.active ? Math.max(1, Math.min(127, finalVel)) : 0;
```

- Weight-Slider (0–200%) steuern jetzt **sowohl** Probability (an/aus) **als auch** Velocity
- Weight=100 → normale Velocity, Weight=50 → halbe Velocity, Weight=0 → Instrument stumm
- Weight=200 → Velocity×2.0 (gecappt auf 127)
- Keine Änderung an `GenreMixer.js` — Probability-Filter bleibt unverändert

### D4: Default-Drum-Weights angepasst ✅

**Datei:** `GenreLibrary.js` — `GENRE_DEFAULTS` aller 6 Genres

| Genre | chhWeight | ohhWeight | crashWeight | rideWeight |
|-------|-----------|-----------|-------------|------------|
| Techno | 110→**65** | 50→**45** | 20→**25** | 40→**45** |
| House | 110→**65** | 50→**45** | 20→**25** | 30→**35** |
| Acid | 100→**60** | 40 (—) | 30 (—) | 20→**25** |
| Trance | 100→**65** | 70→**60** | 40→**35** | 30→**35** |
| DnB | 100→**65** | 60→**55** | 50→**45** | 20→**30** |
| HipHop | 100→**65** | 40 (—) | 15→**20** | 20→**25** |

**Regel:** Kein Hihat-Default > 65. Velocity-Scaling (D2) ist der strukturelle Fix, Default-Weights sind der Feinschliff.

### Datenfluss (nach Phase D)

```
GenreMixer.mixDrumPattern()
  ├─ drumWeights[inst] / 100 → Probability-Filter (an/aus)
  └─ → rawDrums[inst][i] = 0 oder 1

buildDrumSteps(rawDrums)
  ├─ Alle aktiven Instrumente pro Step → notes[]
  └─ velocityScale aus DRUM_VELOCITY_SCALE[instrument]

PatternEngine.generate() — Schritt 4 (Velocity)
  ├─ trackVelocityCurve[i] = Basis-Velocity pro Step
  ├─ × velocityScale           (D2: Per-Instrument Scale)
  ├─ × drumWeights[inst] / 100 (D3: User-Weight als Velocity-Multiplikator)
  └─ → finalVel, gecappt auf 1–127

MidiMapper.mapPattern()
  ├─ step.notes[] → pro Drum-Instrument ein NoteOn/Off
  └─ scaleVelocity() pro Note (Track-Volume)
```

### Erfolgskriterium ✅
> Techno 100%, alle Moods auf 50, alle Drum-Weights auf 100 → Four-on-the-floor Kick SOFORT und KLAR hörbar, CHH tickert dezent, Crash/Ride als Akzente wahrnehmbar. Kein Instrument übertönt die Kick. User muss NICHTS anpassen.

---

## 🎯 Phase A: Quick Wins (2026-08-09 ~21:38–22:03)

**Plan-Referenz:** `IMPLEMENTATION_PLAN.md`
**Build:** ✅ 0 Errors, `index-Bblxd0Ea.js` (422.53 KB unkomprimiert, 129.03 KB gzip)

### A1 — Diatonic Chord Mode ✅

**Problem:** `_applyMelodicParams()` in `PatternEngine.js` verwendete fest kodierte Intervalle: `+4` (große Terz) + `+7` (Quinte). Das waren IMMER Dur-Intervalle — auch wenn Darkness > 60 die Skala auf Minor/Phrygian schob.

**Änderungen:**
- `scales.js`: Neue Util-Funktion `getDiatonicChordIntervals(chordMode, scaleName)`
  - 2-note: perfect 5th (+7), safe across all scales
  - 3-note: diatonic 3rd (minor=+3, major=+4) + perfect 5th
  - Erkennt 7-note vs pentatonic Skalen (`scale.length >= 7` → scale[2], sonst scale[1])
- `MoodProcessor.js`: `applyDarkness()` returned jetzt `_scaleName` als Metadaten
- `MoodProcessor.js`: `applyMood()` extrahiert `scaleName` und reicht durch
- `PatternEngine.js`: `getDiatonicChordIntervals` importiert
- `PatternEngine.js`: `generate()` extrahiert `effectiveScale` aus mooded, reicht an `_applyMelodicParams()`
- `PatternEngine.js`: `_applyMelodicParams()` akzeptiert `scaleName` und ruft `getDiatonicChordIntervals()`

**Ergebnis:** Minor/Phrygian/Dorian → kleine Terz (+3), Major/Lydian → große Terz (+4), Pentatonic → korrektes Intervall

### A2 — Weirdness Post-Snap ✅

**Problem:** `applyWeirdness()` shiftete Noten um ±3 Halbtöne — NACH dem Skalen-Snap in `applyDarkness()`. Konnte perfekt gesnappte Noten wieder aus der Skala reißen.

**Lösung:** Skalen-bewusste Weirdness (Ansatz B aus dem Plan)

**Änderungen:**
- `MoodProcessor.js`: `applyWeirdness()` akzeptiert neuen `scaleName` Parameter
- `MoodProcessor.js`: Melodische Mutationen arbeiten auf Skalen-Degrees statt Halbtönen
  - ±1 oder ±2 Skalenstufen (gewichted: 70% ±1)
  - Noten außerhalb der Skala → gesnappt zum nächsten Skalenton
  - Oktav-Shift bei Scale-Wrapping automatisch
- `MoodProcessor.js`: Drum-Mutationen bleiben unverändert (keine Tonhöhenprobleme)
- `MoodProcessor.js`: `applyMood()` reicht `scaleName` an `applyWeirdness()`

### A3 — External Clock Status Text ✅

**Problem:** Disabled Play-Button in `TransportBar.jsx` zeigte kryptisches "EXT" oder "Wait" im Button. Nutzer dachten, die App sei abgestürzt.

**Änderungen:**
- `TransportBar.jsx`: Play-Button jetzt in flex-col div gewrapped
- `TransportBar.jsx`: Status-Label UNTER dem Button wenn `transportLocked`:
  - MIDI-Clock, wartend → `Waiting for Clock` (lila `#a855f7`)
  - MIDI-Clock, aktiv → `Ext Clock Active` (lila)
  - Externer Transport → `Ext Transport` (orange `#f59e0b`)

---

## 🎛️ Phase B: CC Automation Engine (2026-08-09 ~22:14–22:35)

**Build:** ✅ 0 Errors, `index-BsxQo2Z6.js` (435.74 KB unkomprimiert, 132.51 KB gzip)
**Diff:** Phase A → Phase B: +13.21 KB unkomprimiert, +3.48 KB gzip

### Architektur-Übersicht

```
┌─────────────────────────────────────────────────┐
│              BeatGen App                         │
│                                                   │
│  ┌─────────────────┐   ┌─────────────────────┐  │
│  │  PatternEngine  │   │  CCAutomationEngine  │  │
│  │  generate()     │   │                      │  │
│  └────────┬────────┘   │  LFO Pool             │  │
│           │            │  ├─ sine              │  │
│           ▼            │  ├─ square            │  │
│  ┌─────────────────┐   │  ├─ triangle          │  │
│  │   MidiMapper    │   │  ├─ sawtooth          │  │
│  │  mapPattern()   │◄──│  ├─ reverseSaw        │  │
│  │  + ccEvents[]   │   │  ├─ random (S&H)      │  │
│  └────────┬────────┘   │  └─ noise (pseudo)    │  │
│           │            │                      │  │
│           ▼            │  Beat-Sync Rates     │  │
│  ┌────────────────────┐│  1/1…4/1 + 1/32, 1/64│  │
│  │   MidiScheduler   ││  Free-Run (Hz)       │  │
│  │                    ││                      │  │
│  │  _mapPattern()     ││  CC Presets:         │  │
│  │  → ccEngine        ││  74=Filter 71=Res    │  │
│  │  → pattern + CC    ││  7=Volume 10=Pan     │  │
│  └────────┬───────────┘│  1=ModWheel etc.     │  │
│           │            └──────────┬───────────┘  │
│           ▼                       │              │
│  ┌─────────────────────┐         │              │
│  │    MidiEngine       │         │              │
│  │  sendCC(ch,cc,val)  │◄────────┘              │
│  │  (already existed)  │                        │
│  └─────────────────────┘                        │
└─────────────────────────────────────────────────┘
```

### B1 — CCAutomationEngine.js (262 lines, neu) ✅

**Datei:** `src/engine/CCAutomationEngine.js`

**Kern-Konzept:** Eigenständige Engine, die pro Step (0-15) CC-Werte für konfigurierte LFOs berechnet. Phasen-Akkumulation pro LFO (kontinuierlich über Steps) für saubere Wellenform-Übergänge.

**7 Waveforms:**
| Waveform | Funktion | Charakter |
|----------|----------|-----------|
| `sine` | `sin(phase × 2π)` | Sanft, klassisch |
| `square` | `phase < 0.5 ? 1 : -1` | Hart, on/off |
| `triangle` | Piecewise linear | Linear, symmetrisch |
| `sawtooth` | `phase × 2 - 1` | Aufsteigend, aggressiv |
| `reverseSaw` | `1 - phase × 2` | Absteigend |
| `random` | `Math.random()` | Sample & Hold (neuer Wert pro Step) |
| `noise` | Polynomial mixing | Deterministisch, reproduzierbar |

**Beat-Sync Rate Tabelle (9 Raten):**
| Rate | Cycles/Step | Bedeutung |
|------|------------|-----------|
| `1/1` | 1/16 | 1 Zyklus pro 16 Steps (1 Takt) |
| `1/2` | 2/16 | 1 Zyklus pro 8 Steps |
| `1/4` | 4/16 | 1 Zyklus pro 4 Steps (1 Beat) |
| `1/8` | 8/16 | 1 Zyklus pro 2 Steps |
| `1/16` | 1 | 1 Zyklus pro Step |
| `1/32` | 2 | 2 Zyklen pro Step |
| `1/64` | 4 | 4 Zyklen pro Step |
| `2/1` | 1/32 | 1 Zyklus pro 2 Takte |
| `4/1` | 1/64 | 1 Zyklus pro 4 Takte |

**Free-Run Mode:** Rate in Hz × Step-Dauer = Phase-Increment. Unabhängig von Beat-Grid.

**CC Value Mapping:**
- Center = 64 (Mittelstellung)
- Depth = Peak-to-Peak / 2 (0–127)
- `value = clamp(64 + rawValue × depth/2, 0, 127)`

**API:**
```js
const ccEngine = new CCAutomationEngine()
// LFO-Management
ccEngine.addLFO({ waveform:'sine', beatRate:'1/4', depth:40, targetCC:74, targetChannel:3 })
ccEngine.removeLFO(id)
ccEngine.updateLFO(id, { depth: 60 })
ccEngine.setLFOs([...])  // Bulk-Replace (Preset-Load)
ccEngine.getLFOs()       // Snapshot

// Runtime
ccEngine.enabled = true
ccEngine.getCCEventsForStep(stepIdx, bpm)  // → [{ type:'cc', channel, cc, value }]
ccEngine.getCCEventsForPattern(bpm)        // → 16-element 2D-Array
ccEngine.resetPhases()                     // Transport Start/Stop
```

**Cache-Strategie:**
- `_phases`: Map<lfoId, accumulatedPhase> — Phasen-Kontinuität über Steps
- `_randomCache`: Map<lfoId:stepIdx, value> — S&H pro Step stabil (kein Re-Roll)
- Random-Cache wird nach jedem Step geleert (Memory-Safety)

### B2 — MidiMapper CC-Integration ✅

**Datei:** `src/midi/MidiMapper.js` (114 lines, erweitert)

**Änderung:** `mapPattern(pattern, tracks, bpm, ccEvents = [])` — neuer optionaler Parameter:
```js
// Bestehend (backward-compatible):
mapper.mapPattern(pattern, tracks, bpm)

// Mit CC Automation:
mapper.mapPattern(pattern, tracks, bpm, ccEvents)
```

**Implementierung:**
- CC-Events werden pro Step mit Note-Events gemerged
- `ccEvents[stepIdx]` = Array von `{ type:'cc', channel, cc, value }`
- `events.push(...ccEvents[stepIdx])` nach Note-On/Off Events
- Default-Wert `ccEvents = []` → kein bestehender Code bricht

### B3 — MidiScheduler CC-Support ✅

**Datei:** `src/midi/MidiScheduler.js` (481 lines, erweitert)

**Neue Methode:** `setCCEngine(ccEngine)` — injiziert CC Engine in den Scheduler

**`_mapPattern()` (private):**
- Prüft `this.ccEngine` auf Existenz + `enabled` + LFO-Count
- Ruft `ccEngine.getCCEventsForPattern(bpm)` bei geladenem ccEngine
- Reicht `ccEvents` an `mapper.mapPattern()` durch
- Fallback: `ccEvents = []` wenn kein ccEngine

**CC-Event-Scheduling:**
- Internal Mode: CC-Events per `setTimeout` im Lookahead-Scheduler
- External Mode: CC-Events SOFORT bei Clock-Puls über `_onExternalStep()`
- `MidiEngine.sendCC(channel, cc, value)` existierte bereits — kein neuer MIDI-Code nötig

### B4 — Store CC-Slices ✅

**Datei:** `src/store/useStore.js` (428 lines, erweitert)

**Neuer State-Slice:**
```js
ccAutomation: {
  enabled: false,        // Master-Toggle
  lfos: [],              // [{ id, waveform, rate, depth, phase, targetCC, targetChannel, syncMode, beatRate }]
}
```

**Actions:**
| Action | Funktion |
|--------|----------|
| `setCCAutomationEnabled(bool)` | Master Enable/Disable |
| `addLFO(config)` | LFO hinzufügen (auto-generierte ID) |
| `removeLFO(id)` | LFO entfernen |
| `updateLFO(id, updates)` | Einzelne LFO-Parameter updaten |

**Preset-Integration:**
- `exportPreset()`: `ccAutomation` wird in Preset-JSON serialisiert (Deep Copy)
- `loadPreset()`: Migration für alte Presets ohne `ccAutomation` → `{ enabled: false, lfos: [] }`

### B5 — App.jsx Integration ✅

**Datei:** `src/App.jsx` (490 lines, erweitert)

**Globale ccEngine-Instanz:**
```js
import CCAutomationEngine from './engine/CCAutomationEngine'
const ccEngine = new CCAutomationEngine()  // Singleton, außerhalb Component
```

**Scheduler-Bridge (Zeile ~123):**
```js
scheduler.setCCEngine(ccEngine)
```
Wird einmalig beim Scheduler-Init gesetzt.

**Phase-Reset (3 Stellen):**
- `onStart` → `ccEngine.resetPhases()` — LFOs starten von Phase 0
- `onContinue` → `ccEngine.resetPhases()` — Nach Pause zurücksetzen
- `onStop` → `ccEngine.resetPhases()` — Cleanup

**Store→Engine Sync (useEffect, Zeile ~329-334):**
```js
useEffect(() => {
  ccEngine.setLFOs(ccAutomation.lfos)
  ccEngine.enabled = ccAutomation.enabled
}, [ccAutomation.lfos, ccAutomation.enabled])
```
Store-Änderungen (UI) werden automatisch in die Engine synchronisiert.

**Tab-Integration (Zeile ~433):**
```jsx
case 'cc': return <CCAutomationPanel />
```
Neuer Tab "🎛️ CC" in der Tab-Leiste, zwischen Synth und Settings.

### B6 — CCAutomationPanel.jsx (387 lines, neu) ✅

**Datei:** `src/components/CCAutomationPanel.jsx`

**UI-Komponenten:**

**Header:**
- "🎛️ CC Automation" Titel
- Master Enable/Disable Toggle (Framer Motion animated Switch)
- Disabled-State: Muted text "CC Automation is disabled. Toggle to enable LFO modulation."

**LFO-Editor Card (pro LFO):**
- **Mini Waveform Canvas:** 72×32px Canvas mit Live-Wellenform-Preview (lila `#a855f7` / grau wenn disabled)
- **Header:** "LFO 1", Waveform-Icon + Label, Channel-Badge (farblich)
- **Remove Button:** ✕ in rot, oben rechts
- **Waveform-Selector:** 7 Buttons mit Icons (∿ Sine, ⊓ Square, △ Tri, ◿ Saw, ◺ Rev, ? S&H, ~ Noise)
- **Depth Slider:** 0–127, lila Akzent, Zahlen-Anzeige
- **Rate/Beat-Rate:**
  - Beat-Mode: Select-Dropdown (9 Raten mit Labels: "1 bar", "1/2", ..., "4 bars")
  - Free-Mode: Slider 0.1–10 Hz (0.1 Steps)
- **Sync-Mode Toggle:** "Beat" / "Free" Pill-Buttons mit animiertem Hintergrund
- **Target CC:** Select-Dropdown (9 Presets: Filter Cutoff 74, Resonance 71, Volume 7, etc.)
- **Target Channel:** 16 nummerierte Buttons (farbcodiert: rot=Ch10 Drums, blau=Ch8 Bass, lila=Ch3 Synth)
- **Phase Offset:** Slider 0–360° (0.00–1.00)

**Animationen:**
- Cards: Framer Motion layout + spring enter/exit
- Master Toggle: Spring-basierter Switch
- Sync-Mode: Animierter Pill-Hintergrund
- Remove: AnimatePresence popLayout

**Disabled-State:** Alle LFO-Cards opacity-50 wenn Master-Toggle off

**Add LFO Button:** Gestrichelte Border, hover → solid, "+ Add LFO"

---

## 🎯 Phase C: Engine V2 (2026-08-10 ~10:14–10:31)

**Plan-Referenz:** `PLAN_ENGINE_V2.md`
**Build:** ✅ 0 Errors
**Diff:** Phase B → Phase C: 18 Dateien, +2056/−145 Lines

### Phase C1: Polyphone Drum-Steps + Priority-Fix

**Root Cause:** `buildDrumSteps()` iterierte alle 11 Instrumente OHNE `break` → Kick wurde von CHH überschrieben. Techno Step 0 = nur Hihat statt Kick+CHH.

**Änderungen:**

#### `PatternEngine.js` — `buildDrumSteps()` komplett umgebaut
- **Vorher:** Priority-Loop ohne break → letztes Instrument gewinnt
- **Nachher:** Alle aktiven Instrumente pro Step in `step.notes[]` Array gesammelt
  ```js
  step.notes = [
    { note: 36, instrument: 'kick', velocity: 110 },
    { note: 42, instrument: 'chh', velocity: 100 },
  ]
  ```
- `step.note` = erstes aktives Instrument (Abwärtskompatibilität)
- `step.active = true` wenn IRGENDEIN Instrument aktiv
- Velocity wird auf ALLE polyphonen Drum-Notes angewandt (per `notes_velocity`)

#### `MidiMapper.js` — Polyphone Drum-Events
- Drums: Nutzt `step.notes[]` wenn vorhanden, Fallback auf `step.note` scalar
- `drumNotes.map()` → pro Drum-Instrument ein NoteOn/NoteOff-Event-Paar
- Velocity pro Drum-Instrument aus `dn.velocity ?? step.velocity`

#### `MidiScheduler.js` — Unverändert
- `_scheduleStep()` und `_fireStepEvents()` iterieren bereits über ALLE Events pro Step
- Polyphone Drums = mehrere Note-Events im selben Step → korrekt gescheduled

**Ergebnis:** Techno 100% → Kick + CHH + Ride + Crash gleichzeitig auf Step 0 hörbar, Hihat auf Offbeats solo.

### Phase C2: Mood-Neutralität (50 = kein Effekt)

**Root Cause:** Mood-Regler auf 50 (Default-Mittelstellung) veränderten Velocity, fügten Jitter hinzu, mutierten Notes. 50 war kein echtes "Neutral".

**Neue Hilfsfunktion `moodFactor()` in `MoodProcessor.js`:**
```js
export function moodFactor(value, neutralMin=40, neutralMax=60) {
  if (value >= neutralMin && value <= neutralMax) return 0;
  if (value < neutralMin) return (neutralMin - value) / neutralMin;
  return (value - neutralMax) / (100 - neutralMax);
}
```

**Änderungen pro Mood-Funktion:**

| Funktion | Neutralzone | Effekt bei Faktor=0 |
|----------|-------------|---------------------|
| `applyDensity()` | 35–65 | Kein Thin-Out, keine Ghost-Hits |
| `applyComplexity()` | 40–60 | Keine Ghost-Snares, keine Offbeat-Kicks, keine CHH-Variationen |
| `applyGroove()` | 45–55 | Keine Timing-Offsets (±0ms Jitter) |
| `applyWeirdness()` | 40–60 | Keine Drum-Flips, keine Note-Mutationen |

**Energy** und **Darkness** waren bereits gut (nur Extreme aktiv) — unverändert.

**Ergebnis:** Techno 100%, alle Moods auf 50 → Pattern ist 100% deterministisch, kein Jitter, keine Mutationen, pure Genre-Templates.

### Phase C3: Velocity-Verbesserung

**Root Cause 1:** `applyMoodToVelocityCurve()` wurde IMMER aufgerufen — selbst bei Single-Genre 100% Techno mit allen Moods auf 50. Velocity wurde gedämpft und verrauscht.

**Root Cause 2:** `applyMoodToVelocityCurve()` nutzte `mood.energy / 100` direkt — Wert bei 50 = Faktor 0.5, nicht 0.

**Änderungen:**

#### `PatternEngine.generate()` — Single-Genre Detection
```js
const activeGenres = Object.entries(genreWeights).filter(([, w]) => w > 0);
const isSingleGenre = activeGenres.length === 1 && activeGenres[0][1] > 0;

if (isSingleGenre) {
  // Pure genre velocity curve — no mood modification
  trackVelocityCurve = GenreLibrary[singleGenreKey]?.velocityCurve;
} else {
  trackVelocityCurve = applyMoodToVelocityCurve(baseCurve, mood, seed);
}
```

#### `VelocityCurves.js` — `applyMoodToVelocityCurve()` mit `moodFactor()`
- `energyFactor`, `complexityFactor`, `darknessFactor` via `moodFactor()` (40–60 Neutralzone)
- Energy-Skalierung nur wenn `energyFactor !== 0`
- Complexity-Jitter nur wenn `complexityFactor !== 0`
- Darkness-Dämpfung nur wenn `darknessFactor !== 0`

**Ergebnis:** Techno 100% → Velocity exakt `[110,0,85,0,...]` aus GenreLibrary. Kein Dämpfen, kein Jitter.

### Phase C4: Quality of Life

#### `Knob.jsx` — Aktiver Mood-Indikator
- `isActive = value !== defaultValue && !inherited`
- Subtle Glow-Ring (`isActive && <div className="... ring-2 ring-purple-500/50 ...">`) um den Knob
- **Nur visuell** — keine Funktionsänderung am Knob-Wert

#### `GenreLibrary.js` — `GENRE_DEFAULTS` Export
- Pro Genre (6) × Track (3) = 18 Parameter-Sets
- Enthält: density, complexity, groove, darkness, weirdness + track-spezifische (octave, drumWeights, chordMode, ...)

#### `TrackCard.jsx` — Reset-to-Genre-Button
- Button "↺ techno" (Genre-Name dynamisch) im Parameters-Header
- Nur sichtbar wenn dominantes Genre >50% Weight
- Klick → `setTrackParam()` für alle genre-typischen Defaults

---

## 📦 Build-Info

| Build | Hash | Größe (gzip) | Diff |
|-------|------|-------------|------|
| 2026-08-10 11:41 | `index-Clx9o-rQ.js` | 134 KB | Phase D (Drum Mix Fix) |
| 2026-08-10 10:31 | `index-Dqr33eKU.js` | 440 KB (unkomp) | Phase C (Engine V2) |
| 2026-08-09 22:33 | `index-BsxQo2Z6.js` | 132.51 KB | Phase B (CC Automation) |
| 2026-08-09 21:53 | `index-Bblxd0Ea.js` | 129.03 KB | Phase A (Quick Wins) |
| 2026-08-08 20:52 | `index-BbJsskEG.js` | 126.57 KB | Audit Fix |
| 2026-08-08 20:28 | `index-Df_rOwN4.js` | 126.47 KB | Phase 5 |
| 2026-08-08 19:44 | `index-Ce6s1V5h.js` | 123.93 KB | Clock Fix |
| 2026-08-08 19:23 | `index-dQyMzEEL.js` | 123.94 KB | Phase 4 |
| 2026-08-08 18:58 | `index-CLkH1mnk.js` | 388 KB | (Build-Explosion, fixed) |
| 2026-08-08 18:20 | `index-BgmdDuJ4.js` | 121.66 KB | Phase 3 |
| 2026-08-06 15:09 | `index-Cx8a4WeZ.js` | 121.68 KB | Baseline |

JS-Bundle enthält React 19 + Framer Motion + Zustand + Pattern Engine + MIDI Engine + Clock Parser + CC Automation Engine (~435 KB unkomprimiert).

---

## 🚀 Deployment

| Key | Value |
|-----|-------|
| **URL** | `https://beatgen.steppa.online` |
| **Server** | Caddy (Port 80, Cloudflare HTTPS) |
| **Pfad** | `/var/www/apps/beatgen/` |
| **Source** | `projects/beatgen/` |
| **Build** | `npm run build` → `dist/` → nach `/var/www/apps/beatgen/` kopieren |

### Deploy-Befehl
```bash
cd /root/.local/.openclaw/workspace/projects/beatgen
npm run build
rm -rf /var/www/apps/beatgen/assets /var/www/apps/beatgen/index.html /var/www/apps/beatgen/favicon.svg
cp -r dist/* /var/www/apps/beatgen/
```

### Caddy Snippet
```caddy
beatgen.steppa.online:80 {
	encode gzip
	root * /var/www/apps/beatgen
	try_files {path} /index.html
	file_server

	@assets {
		path /assets/*
	}
	header @assets Cache-Control "public, max-age=31536000, immutable"

	@html {
		path /index.html
	}
	header @html Cache-Control "public, max-age=3600, must-revalidate"
}
```

### Cloudflare DNS
- **Typ:** A Record, Proxied ✅
- **Name:** `beatgen.steppa.online`
- **Content:** `185.217.126.72`
- **SSL:** Cloudflare macht Full/Strict TLS — Caddy nur HTTP

---

## 🐛 Bug: Weiße Seite nach Deploy (2026-08-08)

### Symptom
- `https://beatgen.steppa.online` zeigt leere weiße Seite
- JS und CSS laden mit 200 OK, aber React-App rendert nicht
- `#root` DIV bleibt leer

### Ursache
`MidiScheduler.js` Constructor rief `this._tick.bind(this)` auf — aber `_tick` existierte nicht.
→ `undefined.bind()` = `TypeError: Cannot read properties of undefined (reading 'bind')`
→ React crasht komplett → weißer Bildschirm

### Fix
Zeile 65 in `src/midi/MidiScheduler.js` entfernt:
```diff
-    this._tick = this._tick.bind(this);
```

`_updateUI` binding war auch überflüssig (wird nie ungebunden aufgerufen), wurde ebenfalls entfernt.

### Debugging-Methode
1. `agent-browser open https://beatgen.steppa.online` → "no interactive elements" = App nicht gerendert
2. Chrome DevTools Protocol via WebSocket auf Browser-Page verbunden
3. `Runtime.enable` → Exception abgefangen
4. Stack Trace zeigte Zeile 56/57 im minified Bundle → `new w5(...)` mit TypeError

---

## 🔍 Testing

### Browser-Test
```bash
agent-browser open https://beatgen.steppa.online
agent-browser wait --load networkidle
agent-browser snapshot -i --json  # Sollte 90+ refs zeigen
agent-browser screenshot page.png  # Visueller Check
```

### CDP Debug
```bash
# Browser page-URL holen
curl -s http://127.0.0.1:$(agent-browser get cdp-url --json | jq -r '.data.cdpUrl' | grep -oP '\d+')/json \
  | jq '.[] | select(.url | contains("beatgen")) | .webSocketDebuggerUrl'

# Per Python websockets verbinden und Runtime.enable + auf exceptionThrown lauschen
```

### curl-Test
```bash
curl -sI https://beatgen.steppa.online
# → 200 OK, content-type: text/html
curl -sI https://beatgen.steppa.online/assets/index-*.js
# → 200 OK, content-type: text/javascript
```

---

## 🆕 Feature Expansion (2026-08-08, Phasen 1–5)

### Phase 1: StepSequencer entfernt ✅
- `StepSequencer.jsx` gelöscht — 16-Step-LED-Leiste in `TransportBar` bleibt

### Phase 2: Genre Mix Scaling + Scope Selector ✅
- Genre-Slider: **Keine Normalisierung mehr im Store** — jeder Slider unabhängig 0–100%
- Normalisierung passiert nur im `GenreMixer.normalizeWeights()` (Engine-Layer)
- **Scope-Selector** (🌍 Global / 🥁 Drums / 🎸 Bass / 🎹 Synth) — pro Track verschiedene Genre-Mixes
- `mixTrack()` in `GenreMixer.js` extrahiert, `PatternEngine.generate()` ruft pro Track separat auf

### Phase 3: 🎲 Mutate & 🔄 Next Pattern Buttons ✅
- **🎲 Mutate**: Button pro Track — mutiert NUR diese Spur, andere laufen weiter
  - Seed: `baseSeed + (mutationCount × 7919)` pro Track
  - Kein Loop-Reset, läuft live weiter mit `loadPatternLive()`
- **🔄 Next Pattern**: Button pro Track (alle lösen gleiche globale Aktion aus)
  - Seed: `baseSeed + (patternNonce × 104729)` — komplett neues Pattern für alle Spuren
  - Unterschiedliche Primzahlen → Mutation und Next Pattern sind orthogonal
- **Reset-Regeln**: Parameter-Änderung (Genre/Mood/Swing) → mutationCount = 0. BPM/Mute/Solo → unverändert

### Phase 4: Per-Track Parameter Panels ✅
- **TrackParamKnobs** — Density/Complexity/Groove (3 Knobs, wiederverwendet `Knob.jsx`)
- **TrackParamSliders** — Darkness/Weirdness/Octave (Slider, Bass & Synth)
- **DrumMixPanel** — Kick/Snare/Hihat/Clap/Perc Weight (5 Slider, nur Drums)
- **NoteRangePanel** — Range Low/High (MIDI Note-Namen), Note Length (%), Chord Mode (Off/2-Note/3-Note, nur Synth)
- `trackParams` im Store + Engine-Override: Track-Parameter überschreiben globale Mood-Werte pro Spur
- Engine: Octave-Shift, Range-Clamping, Note-Length → Velocity, Chord-Mode → Polyphonie, Drum-Weights → Wahrscheinlichkeits-Multiplikator
- Global Mood umbenannt zu "Global Mood (Master)"

### Phase 5: Integration & Testing ✅
- Build: 0 Errors, `index-Df_rOwN4.js` (126.47 KB gzip)
- CDP-Test: 131+ Refs, vollständiges Rendering
- Deploy nach `/var/www/apps/beatgen/`

### Pattern Audit Fix (2026-08-08 ~21:43, Commit `e9e39e00c`) ✅
**5 Engine-Fixes zur Korrektur der Generierungslogik, 13 Dateien, 0 Build-Errors.**

#### Fix 1: Per-Track "Inherit from Global" (null-Defaults)
- `useStore.js`: `density`, `complexity`, `groove`, `darkness`, `weirdness` → `null` initialisiert
- `resetTrackParam()` Action — setzt Parameter auf `null` zurück
- `PatternEngine.generate()`: `!= null` Checks (statt `!== undefined`) → null = Global-Wert übernehmen
- `loadPreset()`: Legacy-Migration — alte 50er-Werte → `null` für Mood-Parameter
- UI: `Knob.jsx` Auto-Modus (`inherited`, `inheritedValue`, `onReset` Props)
  - Auto-Knobs: dimmed (opacity-40), zeigen Global-Wert, Label "auto"
  - Doppelklick → Reset auf null/Auto
  - Erstes Drag → Knob "erwacht", vollfarbig, zeigt Zahlenwert
- `TrackParamKnobs.jsx` + `TrackParamSliders.jsx`: globalMood-Prop durchgereicht

#### Fix 2: Drum Weights implementieren
- `GenreMixer.js`: `mixDrumPattern(nw, instrument, seed, drumWeights)` — Weight als Wahrscheinlichkeits-Multiplikator
  - Weight < 1.0 → zufällig Hits entfernen
  - Weight > 1.0 → Ghost-Hits hinzufügen (30% Chance pro Prozentpunkt über 100)
- `mixTrack()`: `drumWeights` Parameter durchgereicht
- `PatternEngine.generate()`: drumWeights aus `trackParams` extrahiert
- `_applyDrumWeights()` Stub entfernt
- `DrumMixPanel.jsx`: Range auf 0–200% erweitert

#### Fix 3: Chord Mode fertiggestellt
- Step-Format: `chordNotes` Array `[{ note, velocity }]` pro Step
- `buildMelodicSteps()`: `chordNotes: []` initialisiert
- `_applyMelodicParams()`: Chord-Logik korrigiert — chordNotes als Array an Step, nicht als separate Steps
  - 2-Note: perfect 5th (+7 Halbtöne)
  - 3-Note: major 3rd + perfect 5th (+4, +7)
  - Velocity der Chord-Notes: 70% der Root-Velocity
- `MidiMapper.mapPattern()`: Chord-Notes als zusätzliche NoteOn/NoteOff Events pro Step

#### Fix 4: Velocity Curve per-track
- `VelocityCurves.js`: `applyVelocityCurveToTrack(trackPattern, velocityCurve)` — Curve auf Einzelspur
- `PatternEngine.generate()`: `effectiveMoods` Cache in Schritt 2, per-track Velocity-Curve in Schritt 4
- Jede Spur kriegt eigene Velocity-Curve mit `applyMoodToVelocityCurve()` + eigenem Seed-Offset

#### Fix 5: Note Length → echte Gate-Time
- Step-Format: `gateTime` Feld (ms, `null` = stepDuration)
- `buildDrumSteps()`: kein gateTime (Drums sind One-Shot, `null` = Mapper nutzt stepDuration)
- `buildMelodicSteps()`: `gateTime: null` initialisiert
- `_applyMelodicParams()`: noteLength → gateTime umgerechnet (0% = staccato 10%, 100% = legato 100% der Step-Dauer)
  - BPM als Parameter durchgereicht für korrekte ms-Berechnung
- `MidiMapper.mapPattern()`: Note-Off nach `gateTime` statt festem `sustainSteps`
  - `noteOff.timing = gateTime ?? stepDuration`
- `NoteRangePanel.jsx`: Label "Note Length" → "Gate Time"

#### Preset-Kompatibilität
- Alte Presets (50er-Werte für Mood-Params) → Migration im `loadPreset()`
- `MIGRATE_MOOD_PARAMS`: `density`, `complexity`, `groove`, `darkness`, `weirdness`
- Nur exakte 50 → `null` (andere Werte = User hat explizit gesetzt)

---

## ⚠️ Known Issues

1. **Kein MIDI-Device** → "No Device" Badge erscheint, aber App funktioniert (Pattern wird generiert, nur kein Output)
2. **Mobile:** Web MIDI nur in Chrome/Samsung Internet mit USB-OTG MIDI-Interface
3. **Firefox:** Web MIDI nicht unterstützt → Fallback "No MIDI" Badge
4. **MIDI-Init ohne User-Gesture** — Manche Browser blocken `requestMIDIAccess()` ohne Klick. Dann erscheint "CONNECT MIDI" Button im Header (amber), der mit User-Gesture den Permission-Dialog triggert.
5. **Chord Mode** — Sendet zusätzliche MIDI-Noten auf dem gleichen Channel via `chordNotes` Array pro Step. Velocity wird auf 70% der Root-Note skaliert. Bei monophonen Synths werden die Chord-Notes ignoriert (nur erste Note hörbar).
6. **Drum-Weights > 100%** — ✅ Gefixt (Pattern Audit). Range 0–200%, >100% fügt Ghost-Hits hinzu (30% Chance pro zusätzlichem Prozentpunkt über 100).
7. **CC Automation — Disabled by Default** — Kein Einfluss auf bestehende Funktionalität. CC-Events werden nur gesendet wenn Master-Toggle aktiviert + mindestens 1 LFO konfiguriert.
8. **CC Automation — Phase Reset** — LFOs resetten bei Transport Start/Stop/Continue. Bei Free-Run-LFOs kann das zu hörbaren Sprüngen führen (gewollt: Transport-Reset = Alles zurück auf Anfang).
9. **Drum-Velocity pro Instrument** — ✅ Gefixt (Phase D). `DRUM_VELOCITY_SCALE` gibt jedem Instrument eine eigene Velocity-Gewichtung (Kick=1.0, CHH=0.55, etc.). Drum-Weights (0-200%) steuern zusätzlich Velocity. Kein Instrument teilt mehr die Velocity anderer Instrumente auf demselben Step.
10. **Mood-Neutralität** — Bei exakt 50 sind alle Mood-Effekte inaktiv. Das betrifft auch Complexity-Extras wie Ghost-Snares. Wenn Complexity=50 → KEINE Ghost-Snares (vor Engine V2 gab es welche). Ist by Design, nicht Bug.
11. **Single-Genre Velocity** — Nur ein Genre aktiv + Moods auf 50 → Template-Velocity 1:1, kein Jitter, keine Dämpfung. Bei Multi-Genre-Blend wird `moodFactor()` trotzdem angewendet (auch bei Moods=50).

---

## 🕐 MIDI Clock Sync (🆕 2026-08-08)

### Clock Source
- **Internal** (default): BPM über internen Timer (`performance.now()` + `setTimeout` Lookahead)
- **MIDI (External):** BPM + Transport vom Master-Gerät via MIDI Clock

### MidiClockParser (`src/midi/MidiClockParser.js`)
- Parst System-Realtime-Messages: 0xF8 (Clock), 0xFA (Start), 0xFB (Continue), 0xFC (Stop)
- BPM-Berechnung: Gleitender Durchschnitt der letzten 24 Clock-Intervalle (24 PPQN)
- Hysterese: 1 BPM (kein Flackern bei minimalen Abweichungen)
- Alle 6 Clock-Pulse → 1 Sechzehntel-Step → `onClock()` Callback

### Dual-Mode im MidiScheduler
- **Internal Mode:** Schduler per setTimeout + Lookahead (100ms), wie vorher
- **External Mode:** `_onExternalStep()` feuert MIDI-Events SOFORT bei Clock-Puls — kein eigener Timer
  - Timing kommt komplett vom Master
  - Transport (Start/Stop) wird vom Master gesteuert
  - Play/Stop-Button im UI ist disabled, zeigt "Waiting for Clock..."
  - BPM-Anzeige ist read-only, zeigt `externalBpm`

### UI
- **Settings → Clock Source Toggle:** Pill-Buttons "Internal" / "MIDI (External)"
- **Settings → MIDI Input Select:** Dropdown immer sichtbar (Clock + Transport, auch bei Internal Mode)
- **Settings → MIDI I/O Link:** "🔗 Use [device] for input" Button matched Output-Device automatisch als Input
- **TransportBar:** "EXT" Badge + read-only BPM bei externem Mode; Play-Button disabled bei externem Transport
- **Header:** "INT" / "EXT" Mini-Badge + MIDI-Status; Play-Button disabled bei externem Transport

### Verwendung
1. Settings öffnen → Clock Source = "MIDI (External)"
2. MIDI Input = Master-Gerät auswählen (z.B. TR-8S)
3. Master-Gerät starten (Play drücken)
4. BeatGen synchronisiert sich, BPM wird vom Master übernommen
5. Master stoppt → BeatGen stoppt mit

### WebMIDI Permission (Fix 2026-08-08)
- `App.jsx` ruft `midiEngine.init()` jetzt beim Seiten-Load auf
- Browser fragt beim ersten Besuch nach MIDI-Zugriff
- Falls blockiert: "CONNECT MIDI" Button im Header (User-Gesture-Retry)

---

## 🩹 Fixes (2026-08-08)

### Fix 1: MIDI I/O Device Linking ✅
- `MidiEngine.js`: `matchInputForOutput(deviceId)` — matched per Name (case-insensitive, exact first, then substring)
- `SettingsPanel.jsx`: Input-Select immer sichtbar. "🔗 Use [device] for input" Button wenn Output ausgewählt + Match existiert

### Fix 2: Echtzeit-Pattern-Updates ✅
- `MidiScheduler.js`: `loadPatternLive(pattern, tracks)` — mapped und setzt `this.pattern` sofort, nur wenn `isPlaying`
- `App.jsx`: `useEffect` auf Genre/Mood/Swing/Tracks mit 50ms Debounce, ruft `loadPatternLive()` in beiden Clock-Modi
- `markDirty`/`onPatternRequest` bleibt als Fallback

### 🐛 Bugfix: patternEngine.generate() Crash nach Phase 4 (20:52) ✅
- **Problem:** Phase 4 Refactor rief `applyMood()` pro Track mit single-track-Objekt auf (`{ drums: {...} }`)
- **Root Cause:** `applyDensity()`/`applyComplexity()`/etc. greifen auf ALLE drei Tracks zu → `undefined.notes.map()` → TypeError
- **Symptom Internal Clock:** try-catch in `generatePattern()` fing Error → Fallback-Pattern (simple Kick). MIDI kam, aber Parameter ignoriert
- **Symptom External Clock:** Kein try-catch in `onStart`/`onContinue` → uncaught Error → `scheduler.start()` nie erreicht → keine Noten
- **Fix 1:** `PatternEngine.generate()` — `applyMood()` bekommt vollständiges 3-Track-Objekt mit leeren Arrays (16×0) für nicht-aktuelle Tracks
- **Fix 2:** `App.jsx` — `onStart`/`onContinue` Handler mit try-catch + Fallback-Pattern abgesichert
- **Build:** `index-BbJsskEG.js` (0 Errors)

### Fix 3: Externer MIDI Transport ✅
- `useStore.js`: `externalTransportActive` State + Action
- `App.jsx`: Alle `clockSource === 'midi'` Guards aus Transport-Callbacks entfernt. Start/Stop/Continue immer verarbeitet
- `TransportBar.jsx` + `Header.jsx`: Play-Button disabled, EXT Badge bei `externalTransportActive`

### 🐛 Bugfix: Externer Clock + Echtzeit-Pattern (19:44) ✅
- **Problem:** Live-Update-Effect hatte `clockSource === 'midi'` Guards → im External-Mode kein Echtzeit-Update
- **Fix:** Beide Guards aus `App.jsx` entfernt. `loadPatternLive()` funktioniert für beide Modi — überschreibt `this.pattern` direkt, `_onExternalStep()` und `_scheduleSteps()` lesen aus demselben Array
- **Build:** `index-Ce6s1V5h.js` (0 Errors)

---

## 🏗️ Architektur-Übersicht (aktuell)

```
User (Browser) → BeatGen UI
                    ├─ GenreWeights (Scope: Global / per-Track, unabhängige 0–100%)
                    ├─ MoodKnobs (Global Master)
                    ├─ SwingControl (Global / per-Track)
                    ├─ TrackPanel (3 Tracks: Drums/Bass/Synth)
                    │   ├─ TrackParamKnobs (Density, Complexity, Groove)
                    │   ├─ TrackParamSliders (Darkness, Weirdness, Octave) — Bass/Synth
                    │   ├─ DrumMixPanel (Kick/Snare/Hihat/Clap/Perc Weight) — Drums only
                    │   ├─ NoteRangePanel (Range Low/High, Note Length, Chord Mode) — Bass/Synth
                    │   └─ 🎲 Mutate / 🔄 Next Buttons
                    ├─ CCAutomationPanel (🎛️ Tab: LFO-Editor, Waveform, Rate, Depth, CC-Presets)
                    │   └─ Store → ccEngine Sync (useEffect, auto-update)
                    ├─ CCAutomationEngine (7 Waveforms, Beat-Sync + Free-Run, Phase-Accumulation)
                    │   └─ Per-Step: getCCEventsForStep() → [{ type:'cc', channel, cc, value }]
                    ├─ Pattern Engine (Per-Track Mix → Mood Override → Swing → Velocity)
                    │   └─ Seed: baseSeed + (nonce×104729) + (mutation×7919)
                    ├─ MidiMapper (mapPattern: Notes + CC-Events merge)
                    ├─ MidiScheduler (_mapPattern: ccEngine integration, Dual-Mode CC-Scheduling)
                    ├─ MidiEngine (Web MIDI API: Output + Input Ports, sendCC())
                    └─ MidiClockParser (System-Realtime: Clock BPM + Transport)
                          ↓
                    MIDI Hardware (z.B. TR-8S)
```

**Datenfluss bei Parameter-Änderung (Echtzeit):**
```
Slider/Knob → Zustand Store → useEffect (50ms Debounce)
  → PatternEngine.generate(genres, mood, swing, bpm, trackGenres, mutationCount, patternNonce, trackParams)
  → Scheduler.loadPatternLive()
  → this.pattern überschrieben → nächster Step pickt neues Pattern

CC Automation (paralleler Pfad, unabhängig vom Pattern):
CCAutomationPanel UI → Store (lfos[], enabled) → useEffect Sync → ccEngine
  → Scheduler._mapPattern() → ccEngine.getCCEventsForPattern(bpm)
  → MidiMapper.mapPattern(pattern, tracks, bpm, ccEvents)
  → Per-Step: Note Events + CC Events → MIDI Output
```

**Datenfluss bei externem Transport (immer aktiv):**
```
MIDI Start/Stop/Continue → MidiClockParser → App.jsx Callback
  → Scheduler.start()/stop() + Store.play()/stop()
  → UI: Play-Button disabled, EXT Badge aktiv
```

**Seed-Architektur:**
```
genreWeights ──┐
moodParams ────┤
swingConfig ──┼──→ baseSeed = hashParams(...) ──┐
bpm ──────────┘                                  │
                                                  ├──→ trackSeed ──→ Per-Track Generation
patternNonce ──→ × 104729 ───────────────────────┤
mutation[track] → × 7919 ────────────────────────┘
```
- `baseSeed` = `hashParams(weights, mood, swing, bpm)` → deterministisch, reproduzierbar
- `trackSeed` = `baseSeed + (nonce × 104729) + (mutation × 7919)`
- Zwei verschiedene Primzahl-Multiplikatoren → Mutation und Next Pattern sind orthogonal
- `mutationCount === 0 && nonce === 0` → exakt gleiches Pattern wie vorher

### Per-Track Parameter Override-Logik (🆕 Pattern Audit Fix)
```
Global Mood (Master) → Basis für alle Spuren
  ↓ override nur wenn Track-Parameter ≠ null (null = "Auto" = inherit)

Track density/complexity/groove → ersetzt globalen Wert (null = inherit from Global)
Track darkness/weirdness → ersetzt globalen Wert (null = inherit, nur Bass/Synth)
Track octave → verschiebt alle Noten um ±12/24 Halbtöne (default: 0, kein Auto-Mode)
Track rangeLow/rangeHigh → oktaviert Noten außerhalb des Bereichs
Track noteLength → steuert Gate-Time (Staccato 0% ↔ Legato 100%), nicht mehr Velocity
Track chordMode (Synth only) → 'off' | '2note' | '3note', chordNotes Array pro Step
Track drumWeights → Multiplikator auf Mix-Wahrscheinlichkeit (100%=normal, 0-200%)

UI: Auto-Knobs sind dimmed (opacity-40), zeigen Global-Wert, Label "auto"
     Doppelklick auf Knob → Reset auf null/Auto
     Erstes Drag/Click → Knob wird aktiv, zeigt expliziten Wert
```

### Reset-Regeln
| Aktion | mutationCount | patternNonce | Per-Track-Parameter |
|--------|--------------|-------------|---------------------|
| 🎲 Mutate Track | `track++` | unverändert | unverändert |
| 🔄 Next Pattern | unverändert | `++` | unverändert |
| Genre/Mood/Swing ändern | Reset auf `{0,0,0}` | unverändert | unverändert (Auto folgt neuem Global-Wert) |
| BPM ändern | unverändert | unverändert | unverändert |
| Per-Track-Regler anfassen | unverändert | unverändert | Wird explizit gesetzt (nicht mehr null) |
| Per-Track-Regler doppelklicken | unverändert | unverändert | Reset auf null (Auto) |
| Preset laden | Aus Preset übernehmen | Aus Preset übernehmen | Aus Preset (null möglich → Auto) |
| Mute/Solo/Volume ändern | unverändert | unverändert | unverändert |