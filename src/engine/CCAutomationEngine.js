/**
 * CCAutomationEngine — MIDI CC Automation via LFOs
 *
 * Generates per-step CC events for MIDI CC automation (filter sweeps,
 * volume modulation, pan, etc.) using LFOs with multiple waveforms.
 *
 * LFOs can run free (Hz-based) or beat-synced to the sequencer.
 *
 * Usage:
 *   const ccEngine = new CCAutomationEngine();
 *   ccEngine.addLFO({ waveform: 'sine', beatRate: '1/4', depth: 40, targetCC: 74, targetChannel: 3 });
 *   const ccEvents = ccEngine.getCCEventsForStep(stepIdx, bpm);
 *   // ccEvents = [{ type: 'cc', channel: 3, cc: 74, value: 84 }]
 */

/** @type {Record<string, (phase: number) => number>} */
export const LFO_WAVEFORMS = {
  sine: (phase) => Math.sin(phase * Math.PI * 2),
  square: (phase) => (phase < 0.5 ? 1 : -1),
  triangle: (phase) => {
    // Phase 0→0.25: -1→1; 0.25→0.75: 1→-1; 0.75→1: -1→-1 (reset)
    if (phase < 0.25) return phase * 4;
    if (phase < 0.75) return 2 - phase * 4;
    return phase * 4 - 4;
  },
  sawtooth: (phase) => phase * 2 - 1,
  reverseSaw: (phase) => 1 - phase * 2,
  random: () => Math.random() * 2 - 1, // S&H — new random value per sample
  noise: (phase) => {
    // Deterministic pseudo-noise via polynomial mixing (reproducible)
    const a = Math.sin(phase * 9973) * 127;
    const b = Math.cos(phase * 7919) * 127;
    return ((a * b) % 255) / 127.5 - 1;
  },
};

/** Beat-sync rate table: fraction name → cycles per step (1/16th note) */
export const BEAT_SYNC_RATES = {
  '1/1': 1 / 16,   // 1 cycle per bar (16 steps)
  '1/2': 2 / 16,   // 1 cycle per half bar (8 steps)
  '1/4': 4 / 16,   // 1 cycle per beat (4 steps)
  '1/8': 8 / 16,   // 1 cycle per 8th note (2 steps)
  '1/16': 1,       // 1 cycle per 16th note (1 step)
  '1/32': 2,       // 2 cycles per step
  '1/64': 4,       // 4 cycles per step
  '2/1': 1 / 32,   // 1 cycle per 2 bars (32 steps)
  '4/1': 1 / 64,   // 1 cycle per 4 bars (64 steps)
};

/** Human-readable beat rate labels */
export const BEAT_RATE_LABELS = {
  '1/1': '1 bar',
  '1/2': '1/2',
  '1/4': '1/4',
  '1/8': '1/8',
  '1/16': '1/16',
  '1/32': '1/32',
  '1/64': '1/64',
  '2/1': '2 bars',
  '4/1': '4 bars',
};

/** Common MIDI CC targets with human-readable labels */
export const CC_PRESETS = [
  { cc: 74, label: 'Filter Cutoff' },
  { cc: 71, label: 'Resonance' },
  { cc: 7,  label: 'Volume' },
  { cc: 10, label: 'Pan' },
  { cc: 1,  label: 'Mod Wheel' },
  { cc: 91, label: 'Reverb' },
  { cc: 93, label: 'Chorus' },
  { cc: 72, label: 'Release' },
  { cc: 73, label: 'Attack' },
];

/**
 * @typedef {Object} LFOConfig
 * @property {string} id - Unique ID
 * @property {string} waveform - LFO waveform name
 * @property {number} [rate=1] - Frequency in Hz (free mode)
 * @property {number} [depth=40] - 0-127, modulation depth
 * @property {number} [phase=0] - Initial phase 0-1
 * @property {number} targetCC - MIDI CC number (e.g. 74 = filter)
 * @property {number} targetChannel - MIDI channel 1-16
 * @property {string} [syncMode='beat'] - 'free' | 'beat'
 * @property {string} [beatRate='1/4'] - Beat-sync rate key
 */

class CCAutomationEngine {
  constructor() {
    /** @type {boolean} */
    this.enabled = false;

    /** @type {LFOConfig[]} */
    this.lfos = [];

    /** @type {Map<string, number>} LFO id → accumulated phase (0-1) */
    this._phases = new Map();

    /** @type {Map<string, number>} LFO id → last random/S&H value cache */
    this._randomCache = new Map();
  }

  /**
   * Add a new LFO to the automation pool.
   * @param {LFOConfig} config
   * @returns {string} The LFO's id
   */
  addLFO(config) {
    const id = config.id || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const full = {
      id,
      waveform: config.waveform || 'sine',
      rate: config.rate ?? 1,
      depth: config.depth ?? 40,
      phase: config.phase ?? 0,
      targetCC: config.targetCC ?? 74,
      targetChannel: config.targetChannel ?? 3,
      syncMode: config.syncMode || 'beat',
      beatRate: config.beatRate || '1/4',
    };
    this.lfos.push(full);
    this._phases.set(id, full.phase);
    return id;
  }

  /**
   * Remove an LFO by id.
   * @param {string} id
   */
  removeLFO(id) {
    this.lfos = this.lfos.filter((l) => l.id !== id);
    this._phases.delete(id);
    this._randomCache.delete(id);
  }

  /**
   * Update an existing LFO's configuration.
   * @param {string} id
   * @param {Partial<LFOConfig>} updates
   */
  updateLFO(id, updates) {
    const idx = this.lfos.findIndex((l) => l.id === id);
    if (idx === -1) return;
    this.lfos[idx] = { ...this.lfos[idx], ...updates };
    if (updates.phase !== undefined) {
      this._phases.set(id, updates.phase);
    }
  }

  /**
   * Get a snapshot of all LFO configs.
   * @returns {LFOConfig[]}
   */
  getLFOs() {
    return this.lfos;
  }

  /**
   * Replace all LFOs (e.g. from preset load).
   * @param {LFOConfig[]} lfos
   */
  setLFOs(lfos) {
    this.lfos = (lfos || []).map((l) => ({ ...l }));
    this._phases.clear();
    this._randomCache.clear();
    for (const lfo of this.lfos) {
      this._phases.set(lfo.id, lfo.phase ?? 0);
    }
  }

  /**
   * Calculate CC events for a single step.
   * Call once per step (0-15) in sequence for phase continuity.
   *
   * @param {number} stepIndex - Current step 0-15
   * @param {number} bpm - Current BPM
   * @returns {Array<{type: string, channel: number, cc: number, value: number}>}
   */
  getCCEventsForStep(stepIndex, bpm) {
    const events = [];
    const stepDuration = 60000 / Math.max(1, bpm) / 4; // ms per 16th note

    for (const lfo of this.lfos) {
      let phaseIncrement;

      if (lfo.syncMode === 'beat' && lfo.beatRate) {
        phaseIncrement = BEAT_SYNC_RATES[lfo.beatRate] ?? (1 / 16);
      } else {
        // Free-running: rate (Hz) × step duration (seconds)
        phaseIncrement = (lfo.rate || 1) * (stepDuration / 1000);
      }

      // Accumulate phase (wraps at 1.0)
      const prevPhase = this._phases.get(lfo.id) ?? lfo.phase ?? 0;
      const currentPhase = (prevPhase + phaseIncrement) % 1;
      this._phases.set(lfo.id, currentPhase);

      // Get waveform value (-1 to +1)
      const waveformFn = LFO_WAVEFORMS[lfo.waveform] || LFO_WAVEFORMS.sine;
      let rawValue;

      if (lfo.waveform === 'random') {
        // S&H: cache random value per step (use stepIndex to avoid re-random)
        const cacheKey = `${lfo.id}:${stepIndex}`;
        if (this._randomCache.has(cacheKey)) {
          rawValue = this._randomCache.get(cacheKey);
        } else {
          rawValue = waveformFn(currentPhase);
          this._randomCache.set(cacheKey, rawValue);
        }
      } else {
        rawValue = waveformFn(currentPhase);
      }

      // Scale to CC range: center=64, depth is peak-to-peak / 2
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

    // Clean up random cache periodically to prevent memory growth
    this._randomCache = new Map();

    return events;
  }

  /**
   * Reset all LFO phases (call on transport start/stop).
   */
  resetPhases() {
    this._phases.clear();
    this._randomCache.clear();
    for (const lfo of this.lfos) {
      this._phases.set(lfo.id, lfo.phase ?? 0);
    }
  }

  /**
   * Generate CC events for all 16 steps and return as a 2D array
   * where ccEvents[stepIdx] = [{ type:'cc', ... }].
   * Convenience method — wraps getCCEventsForStep().
   *
   * @param {number} bpm
   * @returns {Array<Array>} 16-element array
   */
  getCCEventsForPattern(bpm) {
    const all = [];
    for (let i = 0; i < 16; i++) {
      all.push(this.getCCEventsForStep(i, bpm));
    }
    return all;
  }
}

export default CCAutomationEngine;