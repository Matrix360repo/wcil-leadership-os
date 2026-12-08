type Row = Record<string, unknown>;
export function chunk(text: string, max?: number): string[];
export function buildBrainRows(
  pkg: Record<string, unknown>,
  cfg: { id: string; executiveResearch?: { sourceId: string; file: string; tags?: string[] } }
): Record<'sources' | 'facts' | 'passages' | 'entities' | 'events' | 'gaps' | 'scenarios' | 'citations' | 'revisions', Row[]>;
