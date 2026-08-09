# 🎵 BeatGen — Programmbeschreibung

_Stand: 2026-08-09 | URL: https://beatgen.steppa.online_

---

## Was ist BeatGen?

BeatGen ist eine **Web-App zur prozeduralen Echtzeit-Generierung von MIDI-Patterns**. Statt statische Loops abzuspielen oder Samples zu triggern, **errechnet** BeatGen in Echtzeit dreispurige Patterns (Drums, Bass, Synth) und streamt sie als MIDI-Noten an externe Hardware — Synthesizer, Drum Machines, Grooveboxen.

Die Patterns entstehen nicht zufällig, sondern aus einem **gewichteten Mix von 6 Genre-Templates**, modifiziert durch **6 Mood-Parameter**. Alle Änderungen wirken in Echtzeit — du drehst einen Regler, das Pattern ändert sich sofort.

**Kein Loop-Player. Kein Sampler. Eine Engine die Beats *denkt*.**

---

## Kern-Features

### 🎭 Genre Mix (gewichtete Kombination)
- **6 Genres**: Techno, House, Acid, Trance, Drum & Bass, Hip-Hop
- Keine "Genre-Auswahl" — alle 6 Genres haben einen **Gewichtungsregler (0–100%)**
- Die Engine mischt die Templates aller Genres nach ihren Gewichten
- 70% Techno + 30% Acid = Techno-Rhythmik mit Acid-Bassline
- **Scope-Selector**: 🌍 Global (alle 3 Spuren gleich) / 🥁 Drums / 🎸 Bass / 🎹 Synth (pro Spur unterschiedliche Genre-Mixe)
- Slider sind **unabhängig** — kein Zwangs-Normalisieren, "relative mix"-Anzeige

### 🎛️ Global Mood (6 Master-Regler)
| Parameter | Wirkung |
|-----------|---------|
| **Darkness** | Dur/Moll-Skala, Velocity-Betonung auf tiefen Frequenzen |
| **Energy** | BPM-Bereich, Pattern-Dichte, Velocity-Spreizung |
| **Complexity** | Ghost-Notes, Polyrhythmen, Note-Anzahl |
| **Density** | Noten pro Takt, Wahrscheinlichkeit pro Step |
| **Groove** | Swing-Amount, Micro-Timing-Offsets |
| **Weirdness** | Zufällige Mutationen, ungewöhnliche Intervalle |

### 🥁🎸🎹 Drei MIDI-Spuren mit Per-Track-Parametern

Jede Spur hat eigene Bedienelemente, die den Global-Mood-Wert **überschreiben** können. Default: "Auto" (inherit from Global).

**Drums (Channel 10):**
- Density, Complexity, Groove (Knobs)
- Swing, Weirdness (Knobs)
- **Drum Mix Panel**: Kick/Snare/Hihat/Clap/Perc Weight (0–200%) — steuert die relative Wahrscheinlichkeit jedes Instruments

**Bass (Channel 8):**
- Density, Complexity, Groove, Darkness, Weirdness, Swing (Knobs)
- **Octave** (-2 bis +2)
- **Note Range**: Range Low/High (MIDI-Note-Bereich), Gate Time (Staccato ↔ Legato)

**Synth (Channel 3):**
- Gleiche Knobs wie Bass
- **Chord Mode**: Off / 2-Note (Powerchords) / 3-Note (Dreiklänge)
- **Note Range** mit Gate Time

Jeder Track hat: Volume, Mute, Solo, Channel-Select (1–16), 🎲 Mutate, 🔄 Next Pattern

### 🔄 Swing System
- Global oder pro Track
- Swing-Amount 0–100%
- Berechnet Micro-Timing-Offsets auf Offbeat-Noten

### 🎲 Mutation & Next Pattern
- **🎲 Mutate** (pro Track): Ändert NUR diese eine Spur — die anderen laufen unverändert weiter. Klingt verwandt, aber anders (Seed + 7919 × n)
- **🔄 Next Pattern** (global): Komplett neue Patterns für alle 3 Spuren (Seed + 104729 × n)
- Beide Knöpfe funktionieren live während der Wiedergabe

### 🕐 MIDI Clock Sync (Dual-Mode)
- **Internal Mode**: BPM via internen Timer (60–200 BPM, regelbar)
- **External Mode**: Synchronisiert sich mit einem externen Master-Gerät via MIDI Clock (0xF8). BPM wird vom Master übernommen, Transport (Start/Stop) ebenfalls
- MIDI Input/Output Linking: "🔗 Use same device for input" matched automatisch

### 💾 Preset System
- Save/Load/Delete im localStorage
- Export/Import als JSON
- 3 Default-Presets: Techno Heavy, Chill House, Acid Madness
- Alle Parameter werden gespeichert (Genres, Mood, Track-Params, Swing, Channels, Mutation-Count)

### 🎨 UI
- Dark Theme mit Glass-Morphism, Neon-Glow, Framer Motion Animationen
- Mobile-First Responsive Design
- Touch-optimiert (44px Targets, Haptic Feedback)
- 16-Step LED-Leiste in der TransportBar
- Status-Badges (MIDI verbunden, INT/EXT Clock, EXT Transport)

---

## MIDI Setup

1. MIDI-Interface/Hardware per USB anschließen
2. `beatgen.steppa.online` öffnen
3. Browser fragt nach MIDI-Berechtigung → Erlauben
4. Settings → Output-Device auswählen
5. Optional: Clock Source = "MIDI (External)" für Sync mit Master-Gerät
6. ▶️ Play drücken

**Unterstützte Browser:** Chrome/Edge (volle Web MIDI API). Firefox hat keinen Web-MIDI-Support.
**Hardware:** TR-8S, Elektron-Geräte, DAW virtuelle Ports (IAC/loopMIDI), jeder MIDI-Synth

---

## Generierungs-Engine: Die Logik dahinter

### Architektur (Datenfluss)

```
Genre-Weights (6× 0-100%)  ──┐
Mood-Parameter (6× 0-100%) ──┤
Swing-Konfig ────────────────┼──→ hashParams() → baseSeed
BPM ────────────────────────┘         │
                                      │
patternNonce ──→ × 104729 ────────────┤
mutation[track] → × 7919 ─────────────┤
                                      ↓
                                 trackSeed
                                      │
         ┌────────────────────────────┤
         ▼                            ▼
   GenreMixer.mixTrack()     MoodProcessor.apply()
   (gewichteter Mix aus      (Darkness→Skala,
    6 Genre-Templates)        Density→Steps kicken,
         │                    Complexity→Ghost-Notes,
         ▼                    Weirdness→Random-Mutationen)
   SwingProcessor.apply()            │
   (Offbeat-Timing-Offsets)          ▼
         │                    VelocityCurves.apply()
         └────────┬──────────┘ (genre-spezifisch,
                  ▼             mood-modifiziert,
           Pattern pro Spur     pro Track separat)
          (16 Steps)           
                  │
                  ▼
           MidiMapper.mapPattern()
           (Steps → MIDI-Events)
                  │
                  ▼
           MidiScheduler
      ┌───────┴───────┐
  Internal Timer  External Clock
  (performance.now  (MIDI 0xF8 via
   + setTimeout)     MidiClockParser)
                  │
                  ▼
           Web MIDI API
           (Note On/Off an Hardware)
```

### 1. Genre Mix (GenreMixer.js)

**Genre-Templates**: Jeder der 6 Genres hat vollständige 16-Step-Templates für:
- Drums: Kick, Snare, Hihat, Clap, Perc (jeweils 16-Step-Arrays)
- Bass: Noten-Nummern + Gate-Array
- Synth: Noten-Nummern + Gate-Array
- Zusätzlich: BPM-Range, Swing-Charakteristik, Velocity-Curve

Beispiel Techno:
```
Kick:  [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0]  (Four-on-the-floor)
Snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0]  (Backbeat)
Hihat: [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0]  (Offbeat)
```

**Mix-Algorithmus** (`mixDrumPattern`):
1. Genre-Weights normalisieren (auf Summe = 1.0)
2. Für jeden der 16 Steps: gewichtete Wahrscheinlichkeit aus allen Genre-Templates berechnen
3. Jeder Genre steuert seinen Template-Wert × Gewicht bei
4. Schwellwert (0.45 + leichter Zufalls-Jitter) entscheidet: Note an/aus
5. **Drum-Weights** als zusätzlicher Multiplikator: < 100% killt zufällig Hits, > 100% fügt Ghost-Hits hinzu

### 2. Mood Processing (MoodProcessor.js)

Nach dem Mix greifen die Mood-Parameter ein:

- **Density** → Wahrscheinlichkeit pro Step wird skaliert (Note-Probability)
- **Complexity** → Fügt Ghost-Notes ein (leise Zwischen-Noten), Polyrhythmen
- **Energy** → Velocity-Range weiten/engen
- **Darkness** → Skala wechseln: Major → Minor → Phrygisch; Velocity auf tiefe Noten konzentrieren
- **Groove** → Micro-Timing-Offsets berechnen (nicht nur Swing, sondern subtile Timing-Verschiebungen)
- **Weirdness** → Zufällige Mutationen: Noten tauschen, Steps rotieren, ungewöhnliche Intervalle

**Wichtig**: Für Bass und Synth werden Music-Theory-Regeln angewandt (Skalen aus `scales.js`, Noten-Clamping auf Range, Oktavierung).

### 3. Per-Track Override

Die Engine läuft pro Track separat:
1. `effectiveMood` = Global Mood als Basis
2. Wenn Track-Parameter ≠ `null` → Global-Wert wird überschrieben
3. `null` = "Auto" = inherit from Global
4. Jeder Track bekommt eigene Velocity-Curve, eigene Drum-Weights, eigenen Octave-Shift, eigene Range-Clamping

### 4. Swing Processing (SwingProcessor.js)

- Berechnet Timing-Offsets für Offbeat-Steps
- Formel: `offset = swingAmount × stepDuration × 0.5`
- Global Mode: ein Wert für alle Spuren
- Track Mode: drei unabhängige Werte
- Der Offset wird als `timing` (ms) im Step-Objekt gespeichert

### 5. Melodische Verarbeitung (Bass & Synth)

Zusätzliche Engine-Schritte für melodische Spuren:

- **Octave-Shift**: Note ± 12/24 Halbtöne
- **Range-Clamping**: Noten außerhalb `rangeLow`–`rangeHigh` werden oktaviert bis sie passen
- **Gate-Time**: `noteLength 0%` = Staccato (10% Step-Dauer), `100%` = Legato (100% Step-Dauer)
- **Chord-Mode** (nur Synth):
  - 2-Note: Root + Perfect 5th (+7 Halbtöne)
  - 3-Note: Root + Major 3rd (+4) + Perfect 5th (+7)
  - Chord-Notes werden als zusätzliche MIDI-Note-Events gesendet, Velocity auf 70% der Root

### 6. Velocity Curves (VelocityCurves.js)

Jeder Genre hat eine 16-Step-Basis-Velocity-Curve:
```
Techno:  [100,0,70,0, 100,0,70,0, 100,0,70,0, 100,0,70,0]  (hart, gleichmäßig)
House:   [90,0,60,0, 100,0,55,0, 90,0,65,0, 95,0,50,0]   (swingiger)
Acid:    [110,0,80,0, 105,0,85,0, 110,0,75,0, 105,0,90,0] (aggressiv)
```

Die Kurve wird pro Track mit dem `effectiveMood` des Tracks modifiziert:
- Energy → Velocity-Range skaliert
- Complexity → Variation erhöht
- Darkness → Low-End betont

### 7. Velocity Curves – Genre-Blending

Die finale Velocity-Curve ist ein Blend aller aktiven Genres:
- Genre-Weights bestimmen die Mischung der Basis-Curves
- Mood-Parameter modifizieren das Ergebnis
- Pro Track wird eine eigene Kurve berechnet (mit Per-Track-Mood-Override)

### 8. Seed-Architektur (Determinismus)

```
baseSeed = hashParams(genreWeights, moodParams, swingConfig, bpm)

trackSeed = baseSeed + (patternNonce × 104729) + (mutationCount[track] × 7919)
```

- **Hash-basiert**: Gleiche Parameter = gleiches Pattern (reproduzierbar)
- **Primzahl-Multiplikatoren**: `104729` und `7919` sind Primzahlen → Next Pattern und Mutate sind orthogonal
- **mutationCount resettet** bei Genre/Mood/Swing-Änderung auf 0 (du willst das "Original" mit neuen Settings hören)
- **mutationCount bleibt** bei BPM/Mute/Solo/Volume-Änderung (das sind Mix-Entscheidungen)

### 9. MIDI Scheduling (Echtzeit-Timing)

**Internal Clock:**
- `performance.now()` für hochpräzises Timing
- `setTimeout`-Lookahead (100ms voraus planen)
- Step-Duration: `60000 / bpm / 4` (16tel-Noten bei 4/4)
- Note-Off-Management: Aktive Noten tracken, Off vorm nächsten On

**External Clock (MIDI Sync):**
- `MidiClockParser` erkennt System-Realtime-Messages: `0xF8` (Clock), `0xFA` (Start), `0xFB` (Continue), `0xFC` (Stop)
- 24 PPQN (Pulses Per Quarter Note) → 6 Clocks = 1 Sechzehntel-Step
- BPM-Ermittlung: Gleitender Durchschnitt der letzten 24 Clock-Intervalle
- Hysterese: 1 BPM (kein Flackern)
- Scheduler hat keinen eigenen Timer — jeder Step feuert direkt beim Clock-Puls

**Echtzeit-Pattern-Update:**
- Parameter-Änderung → 50ms Debounce → `PatternEngine.generate()` → `Scheduler.loadPatternLive()`
- `loadPatternLive()` überschreibt das aktive Pattern sofort
- Der Scheduler-Lookahead greift die neuen Steps beim nächsten Lookahead-Zyklus
- Funktioniert in beiden Clock-Modi (Internal + External)

### 10. MIDI Output

- **Drums**: GM Drum Map (Kick=36, Snare=38, Hihat Closed=42, Hihat Open=46, Clap=39, etc.)
- **Bass/Synth**: MIDI Note Numbers + Velocity + Gate-Time
- **Chord-Notes**: Zusätzliche Note-Events pro Step (gleicher Channel, 70% Velocity)
- **Note-Off**: Präzise nach `gateTime` (nicht einfach am Step-Ende)
- **CC-Output**: Volume (CC7) pro Spur

---

## Technischer Stack

| Layer | Technologie |
|-------|-------------|
| Frontend | React 19 + Vite |
| Styling | TailwindCSS v4 |
| State | Zustand |
| Animation | Framer Motion |
| MIDI | Web MIDI API |
| Persistenz | localStorage |
| Deployment | Caddy Reverse Proxy (Cloudflare HTTPS) |

---

## Reset-Regeln (wann passiert was)

| Aktion | mutationCount | patternNonce | Track-Parameter |
|--------|--------------|-------------|-----------------|
| 🎲 Mutate | track + 1 | unverändert | unverändert |
| 🔄 Next | unverändert | + 1 | unverändert |
| Genre ändern | Reset {0,0,0} | unverändert | Auto folgt neuem Wert |
| Mood ändern | Reset {0,0,0} | unverändert | Auto folgt neuem Wert |
| Swing ändern | Reset {0,0,0} | unverändert | unverändert |
| BPM ändern | unverändert | unverändert | unverändert |
| Per-Track-Regler | unverändert | unverändert | Explizit gesetzt |
| Doppelklick Regler | unverändert | unverändert | Reset auf null (Auto) |
| Preset laden | Aus Preset | Aus Preset | Aus Preset |
| Mute/Solo/Volume | unverändert | unverändert | unverändert |

---

## Projektstruktur

```
src/
├── engine/               ← Generierungslogik
│   ├── PatternEngine.js  ← Orchestrator (Mix → Mood → Swing → Velocity)
│   ├── GenreLibrary.js   ← 6 Genre-Templates (Drums, Bass, Synth)
│   ├── GenreMixer.js     ← Gewichteter Template-Mix + Drum-Weights
│   ├── MoodProcessor.js  ← 6 Mood-Parameter → Pattern-Modifikation
│   ├── SwingProcessor.js ← Timing-Offsets (Global + Track)
│   └── VelocityCurves.js ← Genre-Velocity-Curves + Mood-Modulation
├── midi/                 ← MIDI I/O + Scheduling
│   ├── MidiEngine.js     ← Web MIDI API (Output + Input Ports)
│   ├── MidiScheduler.js  ← Dual-Mode Timing (Internal/External)
│   ├── MidiMapper.js     ← Pattern → MIDI-Events (Note-On/Off, Chords)
│   └── MidiClockParser.js← MIDI System-Realtime-Parser (0xF8/FA/FB/FC)
├── components/           ← UI
│   ├── GenreWeights.jsx  ← 6 Slider + Scope-Selector
│   ├── MoodKnobs.jsx     ← 6 Master-Knobs
│   ├── TrackPanel.jsx    ← Spur-Container mit Per-Track-Controls
│   ├── TrackParamKnobs.jsx    ← Density/Complexity/Groove-Knobs
│   ├── TrackParamSliders.jsx  ← Darkness/Weirdness/Octave-Slider
│   ├── DrumMixPanel.jsx  ← Kick/Snare/Hihat/Clap/Perc Weights
│   ├── NoteRangePanel.jsx← Range Low/High + Gate Time + Chord Mode
│   ├── SwingControl.jsx  ← Swing-Regler + Global/Track-Toggle
│   ├── TransportBar.jsx  ← Play/Stop, BPM, Step-LEDs, EXT-Badge
│   ├── PresetManager.jsx ← Presets (Save/Load/Export/Import)
│   ├── SettingsPanel.jsx ← MIDI-Devices, Clock-Source, Channel-Mapping
│   └── Knob.jsx          ← SVG-Drehregler (Touch + Maus, Auto-Mode)
├── store/
│   └── useStore.js       ← Zustand (alle Parameter + MIDI-State)
├── presets/
│   ├── defaults.js       ← 3 Default-Presets
│   └── PresetStore.js    ← localStorage CRUD + Export/Import
└── utils/
    ├── scales.js         ← Musiktheorie (13 Skalen, Akkorde)
    ├── drumMap.js        ← GM Drum Map (Note → Instrument)
    └── random.js         ← Mulberry32 PRNG (Seeded Random)
```