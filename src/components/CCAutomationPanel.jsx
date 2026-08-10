import { motion, AnimatePresence } from 'framer-motion'
import useStore from '../store/useStore'
import { LFO_WAVEFORMS, BEAT_SYNC_RATES, BEAT_RATE_LABELS, CC_PRESETS } from '../engine/CCAutomationEngine'

const WAVEFORM_META = [
  { key: 'sine',       icon: '∿', label: 'Sine' },
  { key: 'square',     icon: '⊓', label: 'Square' },
  { key: 'triangle',   icon: '△', label: 'Tri' },
  { key: 'sawtooth',   icon: '◿', label: 'Saw' },
  { key: 'reverseSaw', icon: '◺', label: 'Rev' },
  { key: 'random',     icon: '?', label: 'S&H' },
  { key: 'noise',      icon: '~', label: 'Noise' },
]

const RATE_OPTIONS = Object.keys(BEAT_SYNC_RATES)

const CCAutomationPanel = () => {
  const ccAutomation = useStore(s => s.ccAutomation)
  const setCCAutomationEnabled = useStore(s => s.setCCAutomationEnabled)
  const addLFO = useStore(s => s.addLFO)
  const removeLFO = useStore(s => s.removeLFO)
  const updateLFO = useStore(s => s.updateLFO)

  const { enabled, lfos } = ccAutomation

  const handleAddLFO = () => {
    addLFO({
      id: `lfo-${Date.now().toString(36)}`,
      waveform: 'sine',
      rate: 0.5,
      depth: 40,
      phase: 0,
      targetCC: 74,
      targetChannel: 3,
      syncMode: 'beat',
      beatRate: '1/4',
    })
  }

  return (
    <motion.div
      key="cc-panel"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 25 }}
      className="space-y-3"
    >
      {/* Header with Master Toggle */}
      <div className="glass rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted flex items-center gap-2">
            <span>🎛️</span> CC Automation
          </h2>

          {/* Master Enable/Disable toggle */}
          <button
            onClick={() => setCCAutomationEnabled(!enabled)}
            className={`
              relative inline-flex items-center h-7 w-12 shrink-0 rounded-full
              transition-colors duration-200
              ${enabled ? 'bg-accent/60 border border-accent' : 'bg-white/10 border border-white/10'}
            `}
          >
            <motion.span
              className="inline-block w-5 h-5 rounded-full bg-white shadow-md"
              animate={{ x: enabled ? 26 : 2 }}
              transition={{ type: 'spring', stiffness: 500, damping: 30 }}
            />
          </button>
        </div>

        {!enabled && (
          <p className="text-xs text-muted italic text-center py-2">
            CC Automation is disabled. Toggle to enable LFO modulation.
          </p>
        )}
      </div>

      {/* LFO List */}
      <AnimatePresence mode="popLayout">
        {lfos.map((lfo, idx) => (
          <LFOEditor
            key={lfo.id}
            lfo={lfo}
            index={idx}
            onUpdate={(updates) => updateLFO(lfo.id, updates)}
            onRemove={() => removeLFO(lfo.id)}
            disabled={!enabled}
          />
        ))}
      </AnimatePresence>

      {/* Add LFO Button */}
      <motion.button
        onClick={handleAddLFO}
        className="w-full py-3 rounded-xl border border-dashed border-white/10
                   text-muted text-sm hover:text-white hover:border-white/25
                   hover:bg-white/5 transition-all duration-200 flex items-center
                   justify-center gap-2"
        whileHover={{ scale: 1.01 }}
        whileTap={{ scale: 0.98 }}
      >
        <span className="text-lg">+</span>
        <span>Add LFO</span>
      </motion.button>
    </motion.div>
  )
}

/** Single LFO editor card */
const LFOEditor = ({ lfo, index, onUpdate, onRemove, disabled }) => {
  const waveform = WAVEFORM_META.find(w => w.key === lfo.waveform) || WAVEFORM_META[0]
  const ccPreset = CC_PRESETS.find(c => c.cc === lfo.targetCC)

  // Mini waveform canvas preview
  const canvasRef = (el) => {
    if (!el) return
    const ctx = el.getContext('2d')
    const w = el.width
    const h = el.height
    ctx.clearRect(0, 0, w, h)

    const fn = LFO_WAVEFORMS[lfo.waveform] || LFO_WAVEFORMS.sine
    ctx.strokeStyle = disabled ? '#52525b' : '#a855f7'
    ctx.lineWidth = 1.5
    ctx.beginPath()

    for (let x = 0; x < w; x++) {
      const phase = x / w
      const val = fn(phase)
      const y = h / 2 - (val * h * 0.4)
      if (x === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.95, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95, y: -10 }}
      transition={{ type: 'spring', stiffness: 300, damping: 25 }}
      className={`glass rounded-2xl p-5 transition-opacity duration-200 ${disabled ? 'opacity-50' : ''}`}
    >
      {/* Header row */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-3">
          {/* Waveform mini canvas */}
          <canvas
            ref={canvasRef}
            width={72}
            height={32}
            className="rounded-lg bg-black/30 border border-white/5"
          />

          <div className="flex flex-col">
            <span className="text-sm font-semibold text-white">
              LFO {index + 1}
            </span>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xs text-muted">
                {waveform.icon} {waveform.label}
              </span>
              <span
                className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
                style={{
                  backgroundColor: getChannelColor(lfo.targetChannel) + '20',
                  color: getChannelColor(lfo.targetChannel),
                }}
              >
                CH {lfo.targetChannel}
              </span>
            </div>
          </div>
        </div>

        {/* Remove button */}
        <button
          onClick={onRemove}
          className="w-7 h-7 rounded-full bg-red-500/10 hover:bg-red-500/25
                     text-red-400 flex items-center justify-center text-sm
                     transition-colors duration-150"
          title="Remove LFO"
        >
          ✕
        </button>
      </div>

      {/* Waveform selector */}
      <div className="mb-3">
        <label className="text-[10px] uppercase tracking-wider text-muted mb-1.5 block">Waveform</label>
        <div className="flex gap-1 flex-wrap">
          {WAVEFORM_META.map(w => (
            <button
              key={w.key}
              onClick={() => onUpdate({ waveform: w.key })}
              className={`
                px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all duration-150
                ${lfo.waveform === w.key
                  ? 'bg-accent/25 text-white border border-accent/50 shadow-sm shadow-accent/20'
                  : 'bg-white/5 text-muted hover:bg-white/10 hover:text-gray-300 border border-transparent'
                }
              `}
              title={w.label}
            >
              <span className="mr-1">{w.icon}</span>
              {w.label}
            </button>
          ))}
        </div>
      </div>

      {/* Parameter knobs row */}
      <div className="grid grid-cols-2 gap-3 mb-3">
        {/* Depth */}
        <div className="bg-black/20 rounded-xl p-3">
          <label className="text-[10px] uppercase tracking-wider text-muted mb-1 block">Depth</label>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={127}
              step={1}
              value={lfo.depth}
              onChange={(e) => onUpdate({ depth: Number(e.target.value) })}
              className="flex-1 accent-purple-500 h-1"
              style={{ minHeight: 32 }}
            />
            <span className="text-xs font-bold tabular-nums w-8 text-right" style={{ color: '#a855f7' }}>
              {lfo.depth}
            </span>
          </div>
        </div>

        {/* Rate (free mode) or Beat Rate (sync mode) */}
        {lfo.syncMode === 'free' ? (
          <div className="bg-black/20 rounded-xl p-3">
            <label className="text-[10px] uppercase tracking-wider text-muted mb-1 block">Rate (Hz)</label>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0.1}
                max={10}
                step={0.1}
                value={lfo.rate}
                onChange={(e) => onUpdate({ rate: Number(e.target.value) })}
                className="flex-1 accent-purple-500 h-1"
                style={{ minHeight: 32 }}
              />
              <span className="text-xs font-bold tabular-nums w-10 text-right" style={{ color: '#a855f7' }}>
                {lfo.rate.toFixed(1)}
              </span>
            </div>
          </div>
        ) : (
          <div className="bg-black/20 rounded-xl p-3">
            <label className="text-[10px] uppercase tracking-wider text-muted mb-1 block">Beat Rate</label>
            <select
              value={lfo.beatRate}
              onChange={(e) => onUpdate({ beatRate: e.target.value })}
              className="w-full bg-black/40 text-white text-xs rounded-lg px-3 py-2 border border-white/10
                         focus:outline-none focus:border-accent/50 appearance-none cursor-pointer"
            >
              {RATE_OPTIONS.map(rate => (
                <option key={rate} value={rate}>
                  {BEAT_RATE_LABELS[rate] || rate}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Sync mode toggle + Target CC */}
      <div className="grid grid-cols-2 gap-3 mb-3">
        {/* Sync mode toggle */}
        <div className="bg-black/20 rounded-xl p-3">
          <label className="text-[10px] uppercase tracking-wider text-muted mb-1.5 block">Sync</label>
          <div className="relative flex bg-black/40 rounded-full p-0.5 border border-white/5">
            <motion.div
              className="absolute top-0.5 bottom-0.5 rounded-full bg-accent/25 border border-accent/40"
              animate={{
                left: lfo.syncMode === 'beat' ? 2 : '50%',
                right: lfo.syncMode === 'beat' ? '50%' : 2,
              }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            />
            {[
              { key: 'beat', label: 'Beat' },
              { key: 'free', label: 'Free' },
            ].map(mode => (
              <button
                key={mode.key}
                onClick={() => onUpdate({ syncMode: mode.key })}
                className={`relative z-10 flex-1 py-1.5 text-[11px] font-semibold uppercase tracking-wider 
                            rounded-full transition-colors ${
                              lfo.syncMode === mode.key ? 'text-white' : 'text-muted hover:text-gray-300'
                            }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        {/* Target CC */}
        <div className="bg-black/20 rounded-xl p-3">
          <label className="text-[10px] uppercase tracking-wider text-muted mb-1.5 block">Target CC</label>
          <select
            value={lfo.targetCC}
            onChange={(e) => onUpdate({ targetCC: Number(e.target.value) })}
            className="w-full bg-black/40 text-white text-xs rounded-lg px-3 py-2 border border-white/10
                       focus:outline-none focus:border-accent/50 appearance-none cursor-pointer"
          >
            {CC_PRESETS.map(preset => (
              <option key={preset.cc} value={preset.cc}>
                {preset.cc} — {preset.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Target Channel */}
      <div className="bg-black/20 rounded-xl p-3">
        <label className="text-[10px] uppercase tracking-wider text-muted mb-1.5 block">Target Channel</label>
        <div className="flex gap-1.5">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].map(ch => {
            const color = getChannelColor(ch)
            const isActive = lfo.targetChannel === ch
            return (
              <button
                key={ch}
                onClick={() => onUpdate({ targetChannel: ch })}
                className={`
                  w-7 h-7 rounded-lg text-[10px] font-bold transition-all duration-150
                  ${isActive
                    ? 'text-white shadow-md scale-110 border'
                    : 'text-muted border border-transparent hover:text-gray-300 hover:scale-105'
                  }
                `}
                style={isActive ? {
                  backgroundColor: color + '30',
                  borderColor: color + '60',
                  boxShadow: `0 0 8px ${color}30`,
                } : { backgroundColor: 'rgba(255,255,255,0.04)' }}
              >
                {ch}
              </button>
            )
          })}
        </div>
      </div>

      {/* Phase slider */}
      <div className="bg-black/20 rounded-xl p-3 mt-3">
        <label className="text-[10px] uppercase tracking-wider text-muted mb-1 block">
          Phase Offset: {Math.round(lfo.phase * 360)}°
        </label>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={lfo.phase}
          onChange={(e) => onUpdate({ phase: Number(e.target.value) })}
          className="w-full accent-purple-500 h-1"
          style={{ minHeight: 32 }}
        />
      </div>
    </motion.div>
  )
}

/** Get color for a MIDI channel */
function getChannelColor(channel) {
  if (channel === 10) return '#ef4444'     // Drums - red
  if (channel === 8) return '#3b82f6'      // Bass - blue
  if (channel === 3) return '#a855f7'      // Synth - purple
  if (channel <= 4) return '#a78bfa'       // Low channels - purple-ish
  if (channel <= 9) return '#60a5fa'       // Mid channels - blue-ish
  if (channel <= 14) return '#fbbf24'      // High channels - amber
  return '#22c55e'                          // Ch 15-16 - green
}

export default CCAutomationPanel