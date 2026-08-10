# 🎵 BeatGen — Procedural MIDI Beat Generator

A real-time procedural beat generator that creates MIDI patterns on the fly and streams them to external hardware. Three tracks (Drums, Bass, Synth) with knobs and sliders to shape the groove in real time. Genres are combined as weighted influences — not as single selections.

<!-- screenshot-placeholder -->

---

## ✨ Features

- **Procedural Pattern Engine** — 6 genre templates mixed by weight, modified by 6 mood parameters
- **Real-time MIDI Output** — Web MIDI API sends Note On/Off to external hardware
- **CC Automation Engine** — 🆕 7 LFO waveforms (sine, square, triangle, saw, S&H, noise) with beat-sync or free-run
- **3 Tracks** — Drums (Ch 10), Bass (Ch 8), Synth (Ch 3), each with Mute/Solo/Volume/Channel
- **Dual-Mode Clock** — Internal timer or external MIDI Clock (sync to TR-8S, etc.)
- **16-Step Sequencer Visualization** — LED-strip playback indicator per track
- **Per-Track Controls** — Density, Complexity, Groove, Darkness, Weirdness, Octave, Drum Weights, Chord Mode
- **Swing System** — Global or per-track swing with smooth animation
- **Preset System** — Save/Load/Delete presets, Export/Import as JSON (incl. CC Automation)
- **3 Default Presets** — Techno Heavy, Chill House, Acid Madness
- **Touch-Optimized** — 44px minimum touch targets, haptic feedback on knobs
- **Responsive Layout** — Mobile-first, 2-column tablet, 3-column desktop
- **Dark Theme** — Glass morphism, neon glow effects, smooth Framer Motion animations

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19 + Vite |
| Styling | TailwindCSS v4 |
| State | Zustand |
| Animation | Framer Motion |
| MIDI | Web MIDI API |
| Persistence | localStorage |

---

## 🚀 Getting Started

```bash
# Install dependencies
npm install

# Start dev server
npm run dev

# Build for production
npm run build
```

The app runs at `http://localhost:5173` by default.

---

## 🎛️ How It Works

1. **Set genre weights** — Slide the 6 genre sliders to mix influences (auto-normalized to 100%)
2. **Shape the mood** — Turn the 6 mood knobs (Darkness, Energy, Complexity, Density, Groove, Weirdness)
3. **Connect MIDI** — Open Settings → select your MIDI output device
4. **Hit Play** — Patterns are generated in real time and sent as MIDI to your hardware

### Genre Weights

Each genre (Techno, House, Acid, Trance, D&B, Hip-Hop) contributes templates that are mixed by weight. A 70% Techno / 20% Acid mix produces patterns that lean heavily on techno rhythms with acid flavor.

### Mood Parameters

| Parameter | Effect |
|-----------|--------|
| Darkness | Minor/Major scale, low-end velocity |
| Energy | BPM range, pattern density, velocity range |
| Complexity | Ghost notes, polyrhythms, note count |
| Density | Notes per bar, probability per step |
| Groove | Swing amount, micro-timing offsets |
| Weirdness | Random mutations, unusual intervals |

---

## 🎹 MIDI Setup

### Requirements

- **Chrome or Edge** (Web MIDI API required)
- A MIDI interface connected via USB, or a virtual MIDI port

### Steps

1. Connect your MIDI interface / hardware
2. Click the ⚙️ Settings icon in the header
3. Select your output device from the dropdown
4. Click "Test MIDI Note" to verify the connection
5. Adjust channel mapping if needed (default: Drums=Ch10, Bass=Ch8, Synth=Ch3)

### Supported Devices

- **Hardware synths & drum machines** — via USB MIDI interface
- **DAW virtual ports** — IAC Driver (macOS), loopMIDI (Windows)
- **iOS devices** — via USB MIDI in Safari 15+

### Troubleshooting

- **"Web MIDI Not Supported"** — Use Chrome or Edge. Firefox has limited support.
- **No devices listed** — Check USB connection, try re-plugging the interface
- **Device disconnected** — The app attempts auto-reconnect. Re-select the device if needed.
- **No sound** — Verify the MIDI channel matches your hardware's receive channel

---

## 📁 Project Structure

```
src/
├── App.jsx                 # Main layout, MIDI wiring, CC Engine sync
├── index.css               # Global styles, glass effects, responsive
├── main.jsx                # Entry point
├── store/useStore.js       # Zustand state management (CC Automation included)
├── engine/                 # Pattern generation
│   ├── PatternEngine.js    # Core orchestrator
│   ├── GenreLibrary.js     # Genre templates
│   ├── GenreMixer.js       # Weighted genre mixing
│   ├── MoodProcessor.js    # Mood parameter effects
│   ├── SwingProcessor.js   # Swing calculation
│   ├── VelocityCurves.js   # Genre-specific velocity
│   └── CCAutomationEngine.js  # 🆕 LFO engine: 7 waveforms, beat-sync
├── midi/                   # MIDI output
│   ├── MidiEngine.js       # Web MIDI API wrapper (incl. sendCC)
│   ├── MidiMapper.js       # Pattern + CC-Events → MIDI events
│   ├── MidiScheduler.js    # Dual-mode timing, CC scheduling
│   └── MidiClockParser.js  # System-Realtime clock parser
├── components/             # UI components
│   ├── Header.jsx
│   ├── TransportBar.jsx
│   ├── GenreWeights.jsx
│   ├── MoodKnobs.jsx
│   ├── Knob.jsx
│   ├── TrackPanel.jsx
│   ├── CCAutomationPanel.jsx  # 🆕 LFO editor, waveform preview, target selection
│   ├── SwingControl.jsx
│   ├── PresetManager.jsx
│   ├── SettingsPanel.jsx
│   └── VolumeSlider.jsx
├── presets/                # Preset management
│   ├── defaults.js         # Default presets
│   └── PresetStore.js      # localStorage CRUD + export/import
└── utils/                  # Music theory helpers
    ├── scales.js
    ├── drumMap.js
    └── random.js
```

---

## 🎛️ CC Automation (NEW)

Automate any MIDI CC parameter (filter cutoff, resonance, volume, pan, etc.) with LFOs.

### Quick Start

1. Open the **🎛️ CC** tab (next to Synth)
2. Toggle the **master switch** on (top-right)
3. Click **+ Add LFO** to create your first LFO
4. Select a **waveform** (∿ Sine, ⊓ Square, △ Tri, ◿ Saw, ◺ Rev, ? S&H, ~ Noise)
5. Choose a **target CC**: Filter Cutoff (74), Resonance (71), Volume (7), Pan (10), etc.
6. Set the **target channel** (default: Ch 3 = Synth)
7. Adjust **depth** (modulation intensity) and **beat rate** or **free-run Hz**

### Beat-Sync vs Free-Run
- **Beat-Sync**: LFO cycles lock to the sequencer grid. Rates from 1/1 (1 bar) to 1/64 (fast). Perfect for rhythmic filter sweeps.
- **Free-Run**: Independent Hz rate (0.1–10 Hz). Unsynced, organic modulation.

### CC Targets
| CC | Name | Typical Use |
|----|------|-------------|
| 74 | Filter Cutoff | Classic filter sweeps |
| 71 | Resonance | Accent the filter |
| 7 | Volume | Tremolo, pumping |
| 10 | Pan | Auto-panning |
| 1 | Mod Wheel | LFO → Mod |
| 91 | Reverb | Ambient swells |

---

## 🕐 MIDI Clock Sync

BeatGen can sync to external MIDI Clock from any master device (TR-8S, Elektron, DAW).

### Setup
1. ⚙️ Settings → Clock Source → **MIDI (External)**
2. Select your master device as MIDI Input
3. Press Play on your master → BeatGen follows automatically
4. BPM is read from incoming MIDI Clock (displayed read-only)

### Notes
- Play/Stop buttons are disabled during external sync
- CC Automation LFOs remain active during external sync
- Patterns regenerate at bar boundaries automatically

---

## 📄 License

MIT
