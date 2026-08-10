/**
 * MoodProcessor — Applies mood parameters to mixed patterns
 *
 * Mood parameters (all 0-100):
 *   density:    Note probability scaling
 *   complexity: Ghost notes, polyrhythms
 *   energy:     Velocity range adjustment
 *   darkness:   Minor/Major scale selection, low-end emphasis
 *   groove:     Micro-timing offsets
 *   weirdness:  Random mutations
 */

import { seededRandom } from '../utils/random.js';
import { SCALES, getScaleDegree, BASS_ROOTS, SYNTH_ROOTS, GENRE_SCALES } from '../utils/scales.js';
import { getDominantGenre } from './GenreMixer.js';

/**
 * Calculate mood effect factor with a neutral dead zone.
 * At neutral (40-60 by default), returns 0 = no effect.
 * Outside neutral: scales linearly from 0 to 1.0 toward extremes.
 * @param {number} value - Mood parameter (0-100)
 * @param {number} neutralMin - Lower bound of neutral zone
 * @param {number} neutralMax - Upper bound of neutral zone
 * @returns {number} - 0.0 (neutral) to 1.0 (extreme)
 */
export function moodFactor(value, neutralMin = 40, neutralMax = 60) {
  if (value >= neutralMin && value <= neutralMax) return 0;
  if (value < neutralMin) return (neutralMin - value) / neutralMin;
  return (value - neutralMax) / (100 - neutralMax);
}

/**
 * Apply density scaling — thin out or fill in notes
 * Neutral zone: 35-65 (no effect at center)
 * @param {Object} patterns - { drums, bass, synth }
 * @param {number} density - 0-100
 * @param {function} rng
 * @returns {Object} - Modified patterns
 */
function applyDensity(patterns, density, rng) {
  const factor = moodFactor(density, 35, 65);
  if (factor === 0) return patterns;

  const isAdding = density > 65; // density above neutral = add hits
  const isThinning = density < 35; // density below neutral = thin out

  // Drums: remove some hits if density is low, add ghost hits if high
  const drums = {};
  for (const [inst, steps] of Object.entries(patterns.drums)) {
    drums[inst] = steps.map((active, i) => {
      if (active === 0 && isAdding && rng() < factor * 0.35) {
        return 1; // Ghost hit at high density
      }
      if (active === 1 && isThinning && rng() < factor * 0.6) {
        return 0; // Thin out at low density
      }
      return active;
    });
  }

  // Bass & Synth: scale gate probability
  const applyMelodicDensity = (track) => ({
    notes: track.notes.map((n, i) => {
      if (n === 0 && isAdding && rng() < factor * 0.25) {
        return track.notes[Math.max(0, i - 1)] || n; // Repeat nearby note
      }
      if (n > 0 && isThinning && rng() < factor * 0.5) {
        return 0;
      }
      return n;
    }),
    gate: track.gate.map((g, i) => {
      if (g === 0 && isAdding && rng() < factor * 0.25) return 1;
      if (g === 1 && isThinning && rng() < factor * 0.5) return 0;
      return g;
    }),
  });

  return {
    drums,
    bass: applyMelodicDensity(patterns.bass),
    synth: applyMelodicDensity(patterns.synth),
  };
}

/**
 * Apply complexity — add ghost notes, polyrhythmic elements
 * Neutral zone: 40-60 (no effect at center)
 * @param {Object} patterns
 * @param {number} complexity - 0-100
 * @param {function} rng
 * @returns {Object}
 */
function applyComplexity(patterns, complexity, rng) {
  const factor = moodFactor(complexity, 40, 60);
  if (factor === 0) return patterns;

  const growing = complexity > 60; // above neutral zone

  const drums = { ...patterns.drums };

  // Add ghost snares at higher complexity
  if (growing) {
    drums.snare = drums.snare.map((v, i) => {
      if (v === 0 && rng() < factor * 0.3) return 1; // ghost snare
      return v;
    });
  }

  // Add offbeat kicks (polyrhythm feel) at high complexity
  if (factor > 0.4) {
    drums.kick = drums.kick.map((v, i) => {
      if (v === 0 && i % 2 === 1 && rng() < factor * 0.2) return 1;
      return v;
    });
  }

  // Add extra hihat variations
  if (factor > 0.2) {
    drums.chh = drums.chh.map((v, i) => {
      if (v === 0 && rng() < factor * 0.25) return 1;
      return v;
    });
  }

  // Melodic complexity: add passing tones
  const addPassingTones = (track) => {
    if (!growing || factor < 0.2) return track;
    const notes = [...track.notes];
    const gate = [...track.gate];
    for (let i = 0; i < 16; i++) {
      if (gate[i] === 0 && rng() < factor * 0.2) {
        // Find nearby active note and add a neighbor
        const nearby = notes[(i + 15) % 16] || notes[(i + 1) % 16] || 60;
        notes[i] = nearby + (rng() > 0.5 ? 1 : -1);
        gate[i] = 1;
      }
    }
    return { notes, gate };
  };

  return {
    drums,
    bass: addPassingTones(patterns.bass),
    synth: addPassingTones(patterns.synth),
  };
}

/**
 * Apply darkness — shift notes toward minor scale, emphasize low end
 * @param {Object} patterns
 * @param {number} darkness - 0-100
 * @param {Object} genreWeights
 * @param {function} rng
 * @returns {Object}
 */
function applyDarkness(patterns, darkness, genreWeights, rng) {
  const dominant = getDominantGenre(genreWeights);
  const darkFactor = darkness / 100;

  // Choose scale based on darkness
  const scaleOptions = GENRE_SCALES[dominant] || ['minor'];
  const scaleName = darkness > 60
    ? (darkness > 80 ? 'phrygian' : 'minor')
    : (darkness < 30 ? 'major' : scaleOptions[0]);

  const bassRoot = BASS_ROOTS[dominant] || 36;
  const synthRoot = SYNTH_ROOTS[dominant] || 48;

  // Remap melodic notes to chosen scale
  const remapToScale = (track, root, low, high) => {
    const scaleNotes = SCALES[scaleName] || SCALES.minor;
    const notes = track.notes.map((n) => {
      if (n === 0) return 0;
      // Find nearest scale note
      const semitone = n % 12;
      const octave = Math.floor(n / 12);
      let closest = scaleNotes[0];
      let minDist = 12;
      for (const interval of scaleNotes) {
        const dist = Math.abs(((semitone - interval + 12) % 12));
        const altDist = 12 - dist;
        const d = Math.min(dist, altDist);
        if (d < minDist) {
          minDist = d;
          closest = interval;
        }
      }
      let mapped = octave * 12 + closest;
      // Clamp to range
      while (mapped < low) mapped += 12;
      while (mapped > high) mapped -= 12;
      return mapped;
    });
    return { ...track, notes };
  };

  // Bass: emphasize lower octave at high darkness
  let bass = remapToScale(patterns.bass, bassRoot, 28, 48);
  if (darkness > 70) {
    bass.notes = bass.notes.map(n => n > 40 ? n - 12 : n);
  }

  // Synth: remap to scale
  const synth = remapToScale(patterns.synth, synthRoot, 48, 72);

  return { ...patterns, bass, synth, _scaleName: scaleName };
}

/**
 * Apply energy — adjust velocity range and pattern density
 * @param {Object} patterns
 * @param {number} energy - 0-100
 * @param {function} rng
 * @returns {Object} - Also returns energy metadata for velocity curve
 */
function applyEnergy(patterns, energy, rng) {
  const factor = energy / 100;

  // At low energy: remove some percussive elements
  // At high energy: add more hits
  const drums = { ...patterns.drums };
  if (energy < 30) {
    drums.rim = drums.rim.map(v => rng() > 0.6 ? 0 : v);
  }
  if (energy > 80) {
    drums.chh = drums.chh.map((v, i) => v === 0 && rng() < 0.15 ? 1 : v);
  }

  return { ...patterns, drums, _energy: energy };
}

/**
 * Apply groove — compute micro-timing offsets per step
 * Neutral zone: 45-55 (no micro-timing at center)
 * @param {Object} patterns
 * @param {number} groove - 0-100
 * @param {function} rng
 * @returns {Object} - Patterns with _timingOffsets added
 */
function applyGroove(patterns, groove, rng) {
  const factor = moodFactor(groove, 45, 55);
  if (factor === 0) {
    return { ...patterns, _timingOffsets: new Array(16).fill(0) };
  }

  const offsets = [];
  for (let i = 0; i < 16; i++) {
    // More offset on offbeats (odd steps)
    const isOffbeat = i % 2 === 1;
    const base = isOffbeat ? 1.0 : 0.3;
    const jitter = (rng() - 0.5) * 0.5;
    offsets.push(Math.round((base + jitter) * factor * 15)); // ±15ms max at full factor
  }

  return { ...patterns, _timingOffsets: offsets };
}

/**
 * Apply weirdness — random mutations
 * Neutral zone: 40-60 (no random mutations at center)
 * @param {Object} patterns
 * @param {number} weirdness - 0-100
 * @param {function} rng
 * @returns {Object}
 */
function applyWeirdness(patterns, weirdness, rng, scaleName = 'minor') {
  const factor = moodFactor(weirdness, 40, 60);
  if (factor === 0) return patterns;

  const scale = SCALES[scaleName] || SCALES.minor;

  // Randomly flip drum hits (no pitch concern)
  const drums = {};
  for (const [inst, steps] of Object.entries(patterns.drums)) {
    drums[inst] = steps.map((v) => {
      if (rng() < factor * 0.14) return v === 1 ? 0 : 1;
      return v;
    });
  }

  // Random note mutations on melodic tracks — scale-degree based
  const mutateMelodic = (track) => {
    const notes = track.notes.map((n) => {
      if (n > 0 && rng() < factor * 0.22) {
        // Find current note's scale degree and shift within the scale
        const semitone = n % 12;
        const currentDegree = scale.indexOf(semitone);
        if (currentDegree === -1) {
          // Note not in scale — snap to nearest scale degree
          let best = 0, bestDist = 12;
          for (let d = 0; d < scale.length; d++) {
            const dist = Math.min(Math.abs(semitone - scale[d]), 12 - Math.abs(semitone - scale[d]));
            if (dist < bestDist) { bestDist = dist; best = d; }
          }
          const octave = Math.floor(n / 12);
          return Math.max(24, Math.min(84, octave * 12 + scale[best]));
        }
        // Shift by ±1 or ±2 scale degrees (weighted toward ±1)
        const shift = rng() < 0.35 ? -2 : rng() < 0.7 ? -1 : rng() < 0.85 ? 1 : 2;
        const newDegree = ((currentDegree + shift) % scale.length + scale.length) % scale.length;
        const octaveShift = Math.floor((currentDegree + shift) / scale.length);
        const octave = Math.floor(n / 12) + octaveShift;
        const newNote = octave * 12 + scale[newDegree];
        return Math.max(24, Math.min(84, newNote));
      }
      return n;
    });
    return { ...track, notes };
  };

  return {
    drums,
    bass: mutateMelodic(patterns.bass),
    synth: mutateMelodic(patterns.synth),
  };
}

/**
 * Apply all mood parameters to mixed patterns
 * @param {Object} moodParams - { darkness, energy, complexity, density, groove, weirdness }
 * @param {Object} patterns - Raw mixed patterns { drums, bass, synth }
 * @param {Object} genreWeights - For darkness scale selection
 * @param {number} seed - For deterministic mutations
 * @returns {Object} - Processed patterns
 */
export function applyMood(moodParams, patterns, genreWeights, seed) {
  const rng = seededRandom(seed + 999);

  let result = { ...patterns };
  result = applyDensity(result, moodParams.density, rng);
  result = applyComplexity(result, moodParams.complexity, rng);
  result = applyDarkness(result, moodParams.darkness, genreWeights, rng);
  const scaleName = result._scaleName || 'minor';
  result = applyEnergy(result, moodParams.energy, rng);
  result = applyGroove(result, moodParams.groove, rng);
  result = applyWeirdness(result, moodParams.weirdness, rng, scaleName);

  // Pass scaleName through to caller
  if (!result._scaleName) result._scaleName = scaleName;
  return result;
}

export default { applyMood, moodFactor };
