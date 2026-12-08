'use client';

import React, { useState } from 'react';
import styles from './GovernanceBadge.module.css';

interface GovernanceResult {
  passed: boolean;
  flags: string[];
  warnings: string[];
  delegationLevel: string;
  sourceCount: number;
  speculationLabelled: boolean;
}

interface Props {
  governance: GovernanceResult;
}

export function GovernanceBadge({ governance }: Props) {
  const [expanded, setExpanded] = useState(false);
  const { passed, flags, warnings, delegationLevel, sourceCount, speculationLabelled } = governance;

  const statusClass = passed ? styles.ok : styles.fail;
  const statusLabel = passed ? 'GVM-700 ✓' : 'GVM-700 ⚠';

  const delegClass =
    delegationLevel === 'L0' || delegationLevel === 'L1' ? styles.delHC :
    delegationLevel === 'L2' ? styles.delHS : styles.delAI;

  const delegLabel =
    delegationLevel === 'L0' || delegationLevel === 'L1' ? 'HUMAN-CRITICAL' :
    delegationLevel === 'L2' ? 'HUMAN-SUPERVISED' : 'AI-AGENTIVE';

  return (
    <div className={styles.root}>
      <button
        className={`${styles.summary} ${statusClass}`}
        onClick={() => setExpanded(v => !v)}
        aria-expanded={expanded}
        aria-label={`Governance result: ${statusLabel}. Click to ${expanded ? 'collapse' : 'expand'}`}
      >
        <span className={styles.gvmLabel}>{statusLabel}</span>
        <span className={`${styles.delBadge} ${delegClass}`}>{delegLabel} {delegationLevel}</span>
        <span className={styles.srcCount}>{sourceCount} source{sourceCount !== 1 ? 's' : ''}</span>
        <span className={`${styles.chevron} ${expanded ? styles.open : ''}`}>›</span>
      </button>

      {expanded && (
        <div className={styles.detail} role="region">
          {/* Four checks */}
          <div className={styles.checks}>
            <Check label="Source Attribution" ok={sourceCount > 0} />
            <Check label="Financial Precision" ok={passed} />
            <Check label="Speculation Labelled" ok={speculationLabelled} />
            <Check label="Delegation Classified" ok={!!delegationLevel} />
          </div>

          {flags.length > 0 && (
            <div className={styles.section}>
              <div className={styles.sectionTitle}>Flags</div>
              {flags.map((f, i) => (
                <div key={i} className={styles.flag}>{f}</div>
              ))}
            </div>
          )}

          {warnings.length > 0 && (
            <div className={styles.section}>
              <div className={styles.sectionTitle}>Warnings</div>
              {warnings.map((w, i) => (
                <div key={i} className={styles.warning}>{w}</div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Check({ label, ok }: { label: string; ok: boolean }) {
  return (
    <div className={`${styles.check} ${ok ? styles.checkOk : styles.checkFail}`}>
      <span>{ok ? '✓' : '✗'}</span>
      <span>{label}</span>
    </div>
  );
}
