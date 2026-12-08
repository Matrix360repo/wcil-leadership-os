import { NextRequest, NextResponse } from 'next/server';
import { companyName } from '@/lib/company';
import { companyBrain } from '@/lib/brain';
import { governanceEngine } from '@/lib/governance';

export const runtime = 'nodejs';
export const maxDuration = 45;

// POST /api/research — multi-angle research synthesis
export async function POST(req: NextRequest) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: 'Service config error' }, { status: 500 });

  const body = await req.json();
  const { query, angles = ['factual', 'strategic', 'risk'], depth = 'standard' } = body;

  if (!query) return NextResponse.json({ error: 'query required' }, { status: 400 });

  // Parallel evidence gathering across angles
  const evidenceByAngle = await Promise.all(
    angles.map(async (angle: string) => {
      const angleQuery = `${angle} perspective: ${query}`;
      const results = await companyBrain.semanticSearch({
        query: angleQuery,
        type: 'all',
        limit: depth === 'deep' ? 15 : 8,
        minSimilarity: 0.4,
        apiKey,
      });
      return { angle, results, count: results.length };
    })
  );

  // Deduplicate evidence across angles
  const seenIds = new Set<string>();
  const uniqueEvidence = evidenceByAngle.flatMap((e) => e.results).filter((r) => {
    if (seenIds.has(r.id)) return false;
    seenIds.add(r.id);
    return true;
  });

  // Rank by relevance only; conflicting sources are shown, never ranked away
  const scoredEvidence = uniqueEvidence.sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0));

  // Identify gaps
  const gaps = await companyBrain.getByType('gaps');
  const relevantGaps = (gaps as Array<{ topic?: string; gap?: string }>).filter((g) =>
    g.topic && query.toLowerCase().includes(g.topic.toLowerCase())
  );

  // Research synthesis via research-coordinator agent
  const synthesisPrompt = `You are the Research Coordinator for the ${companyName()} Leadership OS.
Never mix consolidated and standalone figures, never double half-year figures, never treat order value as revenue, and show conflicting sources side by side.

Query: "${query}"
Depth: ${depth}
Evidence gathered: ${scoredEvidence.length} unique items across ${angles.length} angles

Evidence summary:
${scoredEvidence.slice(0, 10).map((e) => `- [${e.type}] ${e.content?.substring(0, 200)} (source: ${e.source})`).join('\n')}

Known gaps relevant to query:
${relevantGaps.map((g) => `- ${g.topic}: ${g.gap}`).join('\n') || 'None identified'}

Produce a research synthesis in JSON:
{
  "summary": "2-3 sentence synthesis",
  "keyFindings": ["finding1", "finding2"],
  "evidenceQuality": "HIGH|MEDIUM|LOW",
  "sourcePriority": "primary source name",
  "gaps": ["gap1"],
  "competitorContext": "if relevant",
  "recommendedAgents": ["agent-id"],
  "confidenceScore": 0.0-1.0
}`;

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-4o',
      temperature: 0.3,
      max_tokens: 1024,
      messages: [{ role: 'user', content: synthesisPrompt }],
      response_format: { type: 'json_object' },
    }),
  });

  if (!response.ok) {
    return NextResponse.json({ error: 'Research synthesis failed' }, { status: 502 });
  }

  const data = await response.json();
  const synthesis = JSON.parse(data.choices?.[0]?.message?.content || '{}');

  // GVM-700 source attribution check
  const govCheck = governanceEngine.checkSourceAttribution(scoredEvidence);

  return NextResponse.json({
    query,
    synthesis,
    evidence: scoredEvidence.slice(0, 20),
    evidenceByAngle: evidenceByAngle.map((e) => ({ angle: e.angle, count: e.count })),
    gaps: relevantGaps,
    governance: govCheck,
    totalEvidence: uniqueEvidence.length,
  });
}

// GET /api/research/gaps — knowledge gap inventory
export async function GET(_req: NextRequest) {
  const gaps = await companyBrain.getByType('gaps');
  return NextResponse.json({ gaps, count: gaps.length });
}
