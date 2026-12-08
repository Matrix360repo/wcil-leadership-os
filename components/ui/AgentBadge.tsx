'use client';

import React from 'react';
import styles from './AgentBadge.module.css';

interface Props {
  agentId: string;
  agentName?: string;
  streaming?: boolean;
}

// Map agent IDs to short display labels and color hints
const AGENT_META: Record<string, { short: string; color: string }> = {
  'financial-intelligence':  { short: 'FIN', color: '#00D68F' },
  'strategy-navigator':      { short: 'STR', color: '#0D6EFD' },
  'operations-optimizer':    { short: 'OPS', color: '#FFAA00' },
  'commercial-intelligence': { short: 'COM', color: '#4D9FFF' },
  'risk-sentinel':           { short: 'RSK', color: '#FF4757' },
  'execution-tracker':       { short: 'EXE', color: '#00D68F' },
  'evidence-curator':        { short: 'EVC', color: '#94A3B8' },
  'scenario-architect':      { short: 'SCN', color: '#A78BFA' },
  'research-coordinator':    { short: 'RES', color: '#38BDF8' },
  'decision-advisor':        { short: 'DEC', color: '#FFAA00' },
  'governance-guardian':     { short: 'GOV', color: '#00D68F' },
  'learning-curator':        { short: 'LRN', color: '#4D9FFF' },
  'synthesis-director':      { short: 'SYN', color: '#E879F9' },
};

export function AgentBadge({ agentId, agentName, streaming }: Props) {
  const meta = AGENT_META[agentId] ?? { short: agentId.slice(0, 3).toUpperCase(), color: '#94A3B8' };
  const displayName = agentName ?? agentId.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

  return (
    <div className={styles.badge} role="status" aria-label={`Active agent: ${displayName}`}>
      <span
        className={styles.icon}
        style={{ background: `${meta.color}20`, color: meta.color, borderColor: `${meta.color}40` }}
      >
        {meta.short}
      </span>
      <span className={styles.name}>{displayName}</span>
      {streaming && (
        <span className={styles.pulse} style={{ background: meta.color }} aria-label="Streaming" />
      )}
    </div>
  );
}
