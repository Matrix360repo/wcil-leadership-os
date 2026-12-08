'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { company } from '@/lib/company';
import { MessageRenderer } from './MessageRenderer';
import { ScenarioControls } from '../scenario/ScenarioControls';
import { AgentBadge } from '../ui/AgentBadge';
import { GovernanceBadge } from '../ui/GovernanceBadge';
import styles from './ChatInterface.module.css';

interface Citation {
  id: string;
  title: string;
  source: string;
  relevance: number;
  date?: string;
}

interface GovernanceResult {
  passed: boolean;
  flags: string[];
  warnings: string[];
  delegationLevel: string;
  sourceCount: number;
  speculationLabelled: boolean;
}

interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  agentId?: string;
  agentName?: string;
  citations?: Citation[];
  governance?: GovernanceResult;
  timestamp: Date;
  streaming?: boolean;
}

interface ScenarioParams {
  riskTolerance: number;
  timeHorizon: number;
  confidenceThreshold: number;
  depthMode: 'executive' | 'deep' | 'strategic';
}

const SUGGESTED_QUERIES: string[] = (company.dashboard.suggestedQuestions as string[]).slice(0, 5);

export function ChatInterface() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [sessionId] = useState(() => `session_${Date.now()}`);
  const [isStreaming, setIsStreaming] = useState(false);
  const [showScenario, setShowScenario] = useState(false);
  const [scenario, setScenario] = useState<ScenarioParams>({
    riskTolerance: 50,
    timeHorizon: 12,
    confidenceThreshold: 70,
    depthMode: 'deep',
  });
  const [activeAgent, setActiveAgent] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = useCallback(async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || isStreaming) return;

    setInput('');
    const userMsg: Message = {
      id: `u_${Date.now()}`,
      role: 'user',
      content,
      timestamp: new Date(),
    };

    const assistantId = `a_${Date.now()}`;
    const assistantMsg: Message = {
      id: assistantId,
      role: 'assistant',
      content: '',
      timestamp: new Date(),
      streaming: true,
    };

    setMessages(prev => [...prev, userMsg, assistantMsg]);
    setIsStreaming(true);
    setActiveAgent(null);

    abortRef.current = new AbortController();

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: content,
          sessionId,
          scenario,
        }),
        signal: abortRef.current.signal,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Stream failed' }));
        throw new Error(err.error ?? `HTTP ${res.status}`);
      }

      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const raw = line.slice(6).trim();
          if (!raw || raw === '[DONE]') continue;
          try {
            const chunk = JSON.parse(raw);
            setMessages(prev => prev.map(m => {
              if (m.id !== assistantId) return m;
              switch (chunk.type) {
                case 'meta':
                  setActiveAgent(chunk.agentId ?? null);
                  return { ...m, agentId: chunk.agentId, agentName: chunk.agentName };
                case 'text':
                  return { ...m, content: m.content + (chunk.content ?? '') };
                case 'citation':
                  return { ...m, citations: [...(m.citations ?? []), chunk.citation] };
                case 'governance':
                  return { ...m, governance: chunk.result, streaming: false };
                case 'done':
                  return { ...m, streaming: false };
                case 'error':
                  return { ...m, content: m.content || `Error: ${chunk.message}`, streaming: false };
                default:
                  return m;
              }
            }));
          } catch { /* skip malformed chunk */ }
        }
      }
    } catch (err: unknown) {
      if ((err as Error).name === 'AbortError') {
        setMessages(prev => prev.map(m =>
          m.id === assistantId ? { ...m, content: m.content + '\n\n*Response interrupted.*', streaming: false } : m
        ));
      } else {
        const msg = err instanceof Error ? err.message : 'Unknown error';
        setMessages(prev => prev.map(m =>
          m.id === assistantId ? { ...m, content: `Connection error: ${msg}`, streaming: false } : m
        ));
      }
    } finally {
      setIsStreaming(false);
      setActiveAgent(null);
      abortRef.current = null;
    }
  }, [input, isStreaming, sessionId, scenario]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const stopStream = () => {
    abortRef.current?.abort();
  };

  return (
    <div className={styles.root}>
      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.logo}>
            <span className={styles.logoMark}>M</span>
            <div>
              <div className={styles.logoTitle}>{company.shortName} Leadership OS</div>
              <div className={styles.logoSub}>Powered by HIOF · V5.0 · GVM-700</div>
            </div>
          </div>
        </div>
        <div className={styles.headerRight}>
          {activeAgent && <AgentBadge agentId={activeAgent} />}
          <button
            className={`${styles.iconBtn} ${showScenario ? styles.iconBtnActive : ''}`}
            onClick={() => setShowScenario(v => !v)}
            title="Scenario controls"
            aria-label="Toggle scenario controls"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="3"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M4.93 4.93a10 10 0 0 0 0 14.14"/>
            </svg>
          </button>
        </div>
      </header>

      {/* Scenario panel */}
      {showScenario && (
        <ScenarioControls params={scenario} onChange={setScenario} onClose={() => setShowScenario(false)} />
      )}

      {/* Messages */}
      <div className={styles.messages}>
        {messages.length === 0 && (
          <div className={styles.empty}>
            <div className={styles.emptyTitle}>{company.shortName} Leadership Intelligence</div>
            <div className={styles.emptySub}>
              13 specialist agents · Company Intelligence Brain · GVM-700 governance
            </div>
            <div className={styles.suggestions}>
              {SUGGESTED_QUERIES.map((q, i) => (
                <button key={i} className={styles.suggestion} onClick={() => sendMessage(q)}>
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map(msg => (
          <div key={msg.id} className={`${styles.msgRow} ${styles[msg.role]}`}>
            {msg.role === 'assistant' && (
              <div className={styles.agentLabel}>
                {msg.agentName ?? 'Leadership OS'}
                {msg.agentId && <span className={styles.agentId}>{msg.agentId}</span>}
              </div>
            )}
            <div className={styles.bubble}>
              <MessageRenderer
                content={msg.content}
                streaming={msg.streaming}
              />
              {msg.citations && msg.citations.length > 0 && (
                <div className={styles.citations}>
                  <div className={styles.citationsLabel}>Sources</div>
                  {msg.citations.map(c => (
                    <div key={c.id} className={styles.citation}>
                      <span className={styles.citationTitle}>{c.title}</span>
                      <span className={styles.citationSource}>{c.source}</span>
                      {c.date && <span className={styles.citationDate}>{c.date}</span>}
                    </div>
                  ))}
                </div>
              )}
              {msg.governance && (
                <GovernanceBadge governance={msg.governance} />
              )}
            </div>
            <div className={styles.timestamp}>
              {msg.timestamp.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
            </div>
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className={styles.inputArea}>
        <div className={styles.inputWrap}>
          <textarea
            ref={inputRef}
            className={styles.textarea}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Ask anything about ${company.shortName} strategy, operations, finance, risk…`}
            rows={1}
            disabled={isStreaming}
          />
          <div className={styles.inputActions}>
            {isStreaming ? (
              <button className={styles.stopBtn} onClick={stopStream} title="Stop generation">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="4" y="4" width="16" height="16" rx="2"/>
                </svg>
              </button>
            ) : (
              <button
                className={styles.sendBtn}
                onClick={() => sendMessage()}
                disabled={!input.trim()}
                title="Send (Enter)"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/>
                </svg>
              </button>
            )}
          </div>
        </div>
        <div className={styles.inputHint}>Enter to send · Shift+Enter for new line · GVM-700 governance active</div>
      </div>
    </div>
  );
}
