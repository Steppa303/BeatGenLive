import { create } from 'zustand'
import PresetStore from '../presets/PresetStore.js'

const useStore = create((set, get) => ({
  // Transport
  isPlaying: false,
  bpm: 120,
  currentStep: 0,

  // Genre Weights (0-100, independent — normalization only in engine)
  genres: {
    acid: 20,
    house: 15,
    techno: 40,
    trance: 5,
    dnb: 10,
    hiphop: 10,
  },

  // Tab system (replaces genreScope)
  activeTab: 'global', // 'global' | 'drums' | 'bass' | 'synth'

  // Per-track genre overrides: null = synced with global, otherwise { techno: 40, ... }
  trackGenreOverrides: {
    drums: null,
    bass: null,
    synth: null,
  },

  // Mood (0-100)
  mood: {
    darkness: 50,
    energy: 50,
    complexity: 50,
    density: 50,
    groove: 50,
    weirdness: 50,
  },

  // Swing
  swingMode: 'global', // 'global' | 'track'
  swingAmount: 50,
  trackSwing: { drums: 50, bass: 50, synth: 50 },

  // Tracks
  tracks: {
    drums: { channel: 10, muted: false, solo: false, volume: 100 },
    bass:  { channel: 8,  muted: false, solo: false, volume: 100 },
    synth: { channel: 3,  muted: false, solo: false, volume: 100 },
  },

  // MIDI
  midiAccess: null,
  midiOutput: null,
  midiDevices: [],
  midiConnected: false,
  midiInitFailed: false,

  // MIDI Clock Sync
  clockSource: 'internal',      // 'internal' | 'midi'
  midiInputDevices: [],
  selectedInputDevice: null,
  externalBpm: 0,
  isExternalRunning: false,
  externalTransportActive: false,

  // Pattern dirty flag
  patternDirty: false,

  // Mutation & Next Pattern
  patternNonce: 0,
  mutationCount: { drums: 0, bass: 0, synth: 0 },

  // Per-track parameters (11 drum instruments)
  trackParams: {
    drums: {
      density: null, complexity: null, groove: null,
      kickWeight: 100, snareWeight: 100,
      loTomWeight: 80, midTomWeight: 60, hiTomWeight: 40,
      rimWeight: 50, clapWeight: 60,
      chhWeight: 100, ohhWeight: 40, crashWeight: 20, rideWeight: 30,
    },
    bass: {
      density: null, complexity: null, groove: null,
      darkness: null, weirdness: null, octave: 0,
      rangeLow: 28, rangeHigh: 60, noteLength: 80,
    },
    synth: {
      density: null, complexity: null, groove: null,
      darkness: null, weirdness: null, octave: 0,
      rangeLow: 48, rangeHigh: 84, noteLength: 65,
      chordMode: 'off',
    },
  },

  // CC Automation
  ccAutomation: {
    enabled: false,
    lfos: [
      {
        id: 'default-synth-filter',
        waveform: 'sine',
        rate: 0.5,
        depth: 40,
        phase: 0,
        targetCC: 74,
        targetChannel: 3,
        syncMode: 'beat',
        beatRate: '1/4',
      },
    ],
  },

  // Presets
  presets: [],
  activePreset: null,
  showSettings: false,
  showPresets: false,

  // ─── Actions — Transport ───
  togglePlay: () => set(state => ({ isPlaying: !state.isPlaying })),
  play: () => set({ isPlaying: true }),
  stop: () => set({ isPlaying: false, currentStep: 0 }),
  setBpm: (bpm) => set({ bpm: Math.max(60, Math.min(200, bpm)) }),
  setCurrentStep: (step) => set({ currentStep: step }),
  setPatternDirty: (dirty) => set({ patternDirty: dirty }),

  // ─── Actions — Active Tab ───
  setActiveTab: (tab) => set({ activeTab: tab }),

  // ─── Actions — Genres ───
  setGenreWeight: (genre, value) => set(state => ({
    genres: { ...state.genres, [genre]: Math.max(0, Math.min(100, value)) },
    mutationCount: { drums: 0, bass: 0, synth: 0 },
    patternDirty: true,
  })),

  // ─── Actions — Track Genre Sync ───
  // Toggle sync for a track. If syncing back (synced=true), discard local overrides.
  setTrackSync: (track, synced) => set(state => ({
    trackGenreOverrides: {
      ...state.trackGenreOverrides,
      [track]: synced ? null : (state.trackGenreOverrides[track] || { ...state.genres }),
    },
    patternDirty: true,
  })),

  // Set a single genre value for a track's override. Auto-creates override object from global if null.
  setTrackGenreOverride: (track, genre, value) => set(state => {
    const override = state.trackGenreOverrides[track] || { ...state.genres }
    return {
      trackGenreOverrides: {
        ...state.trackGenreOverrides,
        [track]: { ...override, [genre]: Math.max(0, Math.min(100, value)) },
      },
      mutationCount: { drums: 0, bass: 0, synth: 0 },
      patternDirty: true,
    }
  }),

  // ─── Actions — Mutate & Next Pattern ───
  mutateTrack: (track) => set(state => {
    const mutationCount = { ...state.mutationCount };
    mutationCount[track] = (mutationCount[track] || 0) + 1;
    return { mutationCount, patternDirty: true };
  }),
  nextPattern: () => set(state => ({
    patternNonce: (state.patternNonce || 0) + 1,
    patternDirty: true,
  })),
  resetMutationCounts: () => set({
    mutationCount: { drums: 0, bass: 0, synth: 0 },
  }),

  // ─── Actions — Per-track parameters ───
  setTrackParam: (track, param, value) => set(state => ({
    trackParams: {
      ...state.trackParams,
      [track]: { ...state.trackParams[track], [param]: value },
    },
    patternDirty: true,
  })),
  resetTrackParam: (track, param) => set(state => ({
    trackParams: {
      ...state.trackParams,
      [track]: { ...state.trackParams[track], [param]: null },
    },
    patternDirty: true,
  })),

  // ─── Actions — CC Automation ───
  setCCAutomationEnabled: (enabled) => set(state => ({
    ccAutomation: { ...state.ccAutomation, enabled },
    patternDirty: true,
  })),
  addLFO: (config) => {
    const id = config.id || (Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
    set(state => ({
      ccAutomation: {
        ...state.ccAutomation,
        lfos: [...state.ccAutomation.lfos, {
          id,
          waveform: 'sine',
          rate: 0.5,
          depth: 40,
          phase: 0,
          targetCC: 74,
          targetChannel: 3,
          syncMode: 'beat',
          beatRate: '1/4',
          ...config,
        }],
      },
      patternDirty: true,
    }));
    return id;
  },
  removeLFO: (id) => set(state => ({
    ccAutomation: {
      ...state.ccAutomation,
      lfos: state.ccAutomation.lfos.filter(l => l.id !== id),
    },
    patternDirty: true,
  })),
  updateLFO: (id, updates) => set(state => ({
    ccAutomation: {
      ...state.ccAutomation,
      lfos: state.ccAutomation.lfos.map(l => l.id === id ? { ...l, ...updates } : l),
    },
    patternDirty: true,
  })),

  // ─── Actions — Mood ───
  setMood: (param, value) => set(state => ({
    mood: { ...state.mood, [param]: Math.max(0, Math.min(100, value)) },
    mutationCount: { drums: 0, bass: 0, synth: 0 },
    patternDirty: true,
  })),

  // ─── Actions — Swing ───
  setSwingMode: (mode) => set({ swingMode: mode, mutationCount: { drums: 0, bass: 0, synth: 0 }, patternDirty: true }),
  setSwingAmount: (amount) => set({ swingAmount: Math.max(0, Math.min(100, amount)), mutationCount: { drums: 0, bass: 0, synth: 0 }, patternDirty: true }),
  setTrackSwing: (track, amount) => set(state => ({
    trackSwing: { ...state.trackSwing, [track]: Math.max(0, Math.min(100, amount)) },
    mutationCount: { drums: 0, bass: 0, synth: 0 },
    patternDirty: true,
  })),

  // ─── Actions — Tracks ───
  toggleMute: (track) => set(state => ({
    tracks: {
      ...state.tracks,
      [track]: { ...state.tracks[track], muted: !state.tracks[track].muted }
    }
  })),
  toggleSolo: (track) => set(state => ({
    tracks: {
      ...state.tracks,
      [track]: { ...state.tracks[track], solo: !state.tracks[track].solo }
    }
  })),
  setTrackVolume: (track, volume) => set(state => ({
    tracks: {
      ...state.tracks,
      [track]: { ...state.tracks[track], volume: Math.max(0, Math.min(127, volume)) }
    }
  })),
  setTrackChannel: (track, channel) => set(state => ({
    tracks: {
      ...state.tracks,
      [track]: { ...state.tracks[track], channel: Math.max(1, Math.min(16, channel)) }
    }
  })),

  // ─── Actions — MIDI ───
  setMidiAccess: (access) => set({ midiAccess: access }),
  setMidiOutput: (output) => set({ midiOutput: output, midiConnected: !!output }),
  setMidiDevices: (devices) => set({ midiDevices: devices }),
  setMidiInitFailed: (failed) => set({ midiInitFailed: failed }),

  // ─── Actions — MIDI Clock Sync ───
  setClockSource: (source) => set({ clockSource: source }),
  setMidiInputDevices: (devices) => set({ midiInputDevices: devices }),
  setSelectedInputDevice: (device) => set({ selectedInputDevice: device }),
  setExternalBpm: (bpm) => set({ externalBpm: bpm }),
  setIsExternalRunning: (running) => set({ isExternalRunning: running }),
  setExternalTransportActive: (active) => set({ externalTransportActive: active }),

  // ─── Actions — Presets ───
  setPresets: (presets) => set({ presets }),
  setActivePreset: (id) => set({ activePreset: id }),

  savePreset: (name) => {
    const state = get()
    const preset = {
      id: Date.now().toString(36),
      name,
      timestamp: Date.now(),
      genres: { ...state.genres },
      trackGenreOverrides: state.trackGenreOverrides
        ? {
            drums: state.trackGenreOverrides.drums ? { ...state.trackGenreOverrides.drums } : null,
            bass: state.trackGenreOverrides.bass ? { ...state.trackGenreOverrides.bass } : null,
            synth: state.trackGenreOverrides.synth ? { ...state.trackGenreOverrides.synth } : null,
          }
        : { drums: null, bass: null, synth: null },
      mood: { ...state.mood },
      swingMode: state.swingMode,
      swingAmount: state.swingAmount,
      trackSwing: { ...state.trackSwing },
      tracks: JSON.parse(JSON.stringify(state.tracks)),
      bpm: state.bpm,
      patternNonce: state.patternNonce,
      mutationCount: { ...state.mutationCount },
      trackParams: JSON.parse(JSON.stringify(state.trackParams)),
      ccAutomation: state.ccAutomation ? {
        enabled: state.ccAutomation.enabled,
        lfos: state.ccAutomation.lfos.map(l => ({ ...l })),
      } : { enabled: false, lfos: [] },
    }
    const presets = [...state.presets, preset]
    const { saved } = PresetStore.save(presets)
    set({ presets: saved, activePreset: preset.id })
    return preset
  },

  loadPreset: (id) => {
    const state = get()
    const preset = state.presets.find(p => p.id === id)
    if (!preset) return

    // Migrate trackParams: nullify legacy 50 values + expand drums from 5→11
    const trackParams = (() => {
      if (!preset.trackParams) return get().trackParams
      const next = JSON.parse(JSON.stringify(preset.trackParams))
      const migrate = ['density', 'complexity', 'groove', 'darkness', 'weirdness']
      for (const track of ['drums', 'bass', 'synth']) {
        const tp = next[track]
        if (!tp) continue
        for (const param of migrate) {
          if (tp[param] === 50) tp[param] = null
        }
        // Migrate old 5-instrument drums to 11 instruments
        if (track === 'drums') {
          if (tp.loTomWeight == null) tp.loTomWeight = 80
          if (tp.midTomWeight == null) tp.midTomWeight = 60
          if (tp.hiTomWeight == null) tp.hiTomWeight = 40
          if (tp.rimWeight == null) tp.rimWeight = 50
          if (tp.clapWeight == null) tp.clapWeight = 60
          if (tp.chhWeight == null) tp.chhWeight = tp.hihatWeight ?? 100
          if (tp.ohhWeight == null) tp.ohhWeight = 40
          if (tp.crashWeight == null) tp.crashWeight = 20
          if (tp.rideWeight == null) tp.rideWeight = 30
        }
      }
      return next
    })()

    // Migrate trackGenreOverrides: if old preset has trackGenres but no trackGenreOverrides,
    // set all to null (synced). If has trackGenreOverrides, use them.
    const trackGenreOverrides = (() => {
      if (preset.trackGenreOverrides) {
        return {
          drums: preset.trackGenreOverrides.drums ? { ...preset.trackGenreOverrides.drums } : null,
          bass: preset.trackGenreOverrides.bass ? { ...preset.trackGenreOverrides.bass } : null,
          synth: preset.trackGenreOverrides.synth ? { ...preset.trackGenreOverrides.synth } : null,
        }
      }
      // Old preset format: no trackGenreOverrides → everything synced
      return { drums: null, bass: null, synth: null }
    })()

    set({
      genres: { ...preset.genres },
      trackGenreOverrides,
      mood: { ...preset.mood },
      swingMode: preset.swingMode || 'global',
      swingAmount: preset.swingAmount ?? 50,
      trackSwing: preset.trackSwing ? { ...preset.trackSwing } : { drums: 50, bass: 50, synth: 50 },
      tracks: JSON.parse(JSON.stringify(preset.tracks || {
        drums: { channel: 10, muted: false, solo: false, volume: 100 },
        bass:  { channel: 8,  muted: false, solo: false, volume: 100 },
        synth: { channel: 3,  muted: false, solo: false, volume: 100 },
      })),
      bpm: preset.bpm ?? 120,
      patternNonce: preset.patternNonce || 0,
      mutationCount: preset.mutationCount ? { ...preset.mutationCount } : { drums: 0, bass: 0, synth: 0 },
      // CC Automation (with migration for old presets without ccAutomation)
      ccAutomation: preset.ccAutomation || {
        enabled: false,
        lfos: [{
          id: 'default-synth-filter',
          waveform: 'sine',
          rate: 0.5,
          depth: 40,
          phase: 0,
          targetCC: 74,
          targetChannel: 3,
          syncMode: 'beat',
          beatRate: '1/4',
        }],
      },
      trackParams,
      activePreset: id,
      patternDirty: true,
    })
  },

  deletePreset: (id) => {
    const state = get()
    const presets = state.presets.filter(p => p.id !== id)
    const { saved } = PresetStore.save(presets)
    set({ presets: saved, activePreset: state.activePreset === id ? null : state.activePreset })
  },

  // ─── UI ───
  toggleSettings: () => set(state => ({ showSettings: !state.showSettings })),
  togglePresets: () => set(state => ({ showPresets: !state.showPresets })),
}))

// Load presets from localStorage on init; seed defaults if empty
try {
  const saved = PresetStore.load()
  if (saved.length > 0) {
    useStore.setState({ presets: saved })
  }
} catch (e) { /* */ }

export default useStore