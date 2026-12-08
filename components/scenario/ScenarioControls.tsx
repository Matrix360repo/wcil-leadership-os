'use client';

import React from 'react';
import styles from './ScenarioControls.module.css';

interface ScenarioParams {
  riskTolerance: number;
  timeHorizon: number;
  confidenceThreshold: number;
  depthMode: 'executive' | 'deep' | 'strategic';
}

interface Props {
  params: ScenarioParams;
  onChange: (params: ScenarioParams) => void;
  onClose: () => void;
}

const DEPTH_OPTIONS: Array<{ value: ScenarioParams['depthMode']; label: string; desc: string }> = [
  { value: 'executive', label: 'Executive', desc: 'Concise, decision-ready' },
  { value: 'deep',      label: 'Deep',      desc: 'Full analytical depth' },
  { value: 'strategic', label: 'Strategic', desc: 'Long-horizon framing' },
];

export function ScenarioControls({ params, onChange, onClose }: Props) {
  const set = <K extends keyof ScenarioParams>(key: K, value: ScenarioParams[K]) =>
    onChange({ ...params, [key]: value });

  return (
    <aside className={styles.panel} role="complementary" aria-label="Scenario parameters">
      <div className={styles.header}>
        <div>
          <div className={styles.title}>Scenario Intelligence</div>
          <div className={styles.subtitle}>Adjust parameters for this analysis</div>
        </div>
        <button className={styles.close} onClick={onClose} aria-label="Close scenario controls">✕</button>
      </div>

      <div className={styles.body}>
        {/* Risk Tolerance */}
        <SliderField
          label="Risk Tolerance"
          value={params.riskTolerance}
          min={0} max={100} step={5}
          lowLabel="Conservative"
          highLabel="Aggressive"
          color="var(--accent-amber)"
          onChange={v => set('riskTolerance', v)}
        />

        {/* Time Horizon */}
        <SliderField
          label="Time Horizon"
          value={params.timeHorizon}
          min={1} max={36} step={1}
          lowLabel="1 month"
          highLabel="36 months"
          unit="mo"
          color="var(--accent-blue-light)"
          onChange={v => set('timeHorizon', v)}
        />

        {/* Confidence Threshold */}
        <SliderField
          label="Confidence Threshold"
          value={params.confidenceThreshold}
          min={0} max={100} step={5}
          lowLabel="Include uncertain"
          highLabel="High confidence only"
          unit="%"
          color="var(--accent-green)"
          onChange={v => set('confidenceThreshold', v)}
        />

        {/* Depth Mode */}
        <div className={styles.fieldGroup}>
          <div className={styles.fieldLabel}>Analysis Depth</div>
          <div className={styles.depthRow}>
            {DEPTH_OPTIONS.map(opt => (
              <button
                key={opt.value}
                className={`${styles.depthBtn} ${params.depthMode === opt.value ? styles.depthActive : ''}`}
                onClick={() => set('depthMode', opt.value)}
                aria-pressed={params.depthMode === opt.value}
                title={opt.desc}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className={styles.depthDesc}>
            {DEPTH_OPTIONS.find(o => o.value === params.depthMode)?.desc}
          </div>
        </div>

        {/* Governance hint */}
        <div className={styles.govNote}>
          <span className={styles.govIcon}>🛡</span>
          <span>GVM-700 governance applied regardless of parameters</span>
        </div>
      </div>
    </aside>
  );
}

/* ── Slider helper ── */
interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  lowLabel: string;
  highLabel: string;
  unit?: string;
  color: string;
  onChange: (v: number) => void;
}

function SliderField({ label, value, min, max, step, lowLabel, highLabel, unit = '', color, onChange }: SliderProps) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className={styles.fieldGroup}>
      <div className={styles.fieldRow}>
        <span className={styles.fieldLabel}>{label}</span>
        <span className={styles.fieldValue} style={{ color }}>{value}{unit}</span>
      </div>
      <div className={styles.sliderWrap}>
        <input
          type="range"
          min={min} max={max} step={step}
          value={value}
          onChange={e => onChange(Number(e.target.value))}
          className={styles.slider}
          style={{ '--fill': `${pct}%`, '--color': color } as React.CSSProperties}
          aria-label={label}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
        />
      </div>
      <div className={styles.sliderLabels}>
        <span>{lowLabel}</span>
        <span>{highLabel}</span>
      </div>
    </div>
  );
}
