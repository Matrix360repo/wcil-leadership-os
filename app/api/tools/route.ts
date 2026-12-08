import { NextRequest, NextResponse } from 'next/server';
import {
  calculateEBITDAMargin,
  calculateWorkingCapital,
  calculateDebtServiceCoverage,
  calculateRakeUtilisation,
  calculateROCE,
  formatCurrency,
} from '@/lib/tools/financial';

// GET /api/tools — list available tools
export async function GET() {
  return NextResponse.json({
    tools: [
      { id: 'ebitda-margin', name: 'EBITDA Margin Calculator', params: ['revenue', 'ebitda'] },
      { id: 'working-capital', name: 'Working Capital Analysis', params: ['currentAssets', 'currentLiabilities'] },
      { id: 'dscr', name: 'Debt Service Coverage Ratio', params: ['ebitda', 'debtService'] },
      { id: 'rake-utilisation', name: 'Rake Utilisation Calculator', params: ['rakes', 'tripsPerDay', 'revPerTrip'] },
      { id: 'roce', name: 'Return on Capital Employed', params: ['ebit', 'capitalEmployed'] },
    ],
  });
}

// POST /api/tools — execute a financial tool
export async function POST(req: NextRequest) {
  const body = await req.json();
  const { tool, params } = body;

  if (!tool) return NextResponse.json({ error: 'tool required' }, { status: 400 });
  if (!params || typeof params !== 'object') return NextResponse.json({ error: 'params required' }, { status: 400 });

  try {
    let result: Record<string, unknown>;

    switch (tool) {
      case 'ebitda-margin': {
        const { revenue, ebitda } = params;
        if (!revenue || !ebitda) return NextResponse.json({ error: 'revenue and ebitda required' }, { status: 400 });
        const margin = calculateEBITDAMargin(revenue, ebitda);
        result = {
          tool,
          margin: margin.toFixed(2) + '%',
          revenue: formatCurrency(revenue),
          ebitda: formatCurrency(ebitda),
          provenance: 'GVM-700 VERIFIED — computed from provided inputs',
        };
        break;
      }
      case 'working-capital': {
        const { currentAssets, currentLiabilities } = params;
        if (!currentAssets || !currentLiabilities) {
          return NextResponse.json({ error: 'currentAssets and currentLiabilities required' }, { status: 400 });
        }
        const wc = calculateWorkingCapital(currentAssets, currentLiabilities);
        result = {
          tool,
          workingCapital: formatCurrency(wc.amount),
          currentRatio: wc.ratio.toFixed(2),
          status: wc.ratio >= 1.5 ? 'HEALTHY' : wc.ratio >= 1.0 ? 'ADEQUATE' : 'STRESSED',
          provenance: 'GVM-700 VERIFIED — computed from provided inputs',
        };
        break;
      }
      case 'dscr': {
        const { ebitda, debtService } = params;
        if (!ebitda || !debtService) return NextResponse.json({ error: 'ebitda and debtService required' }, { status: 400 });
        const dscr = calculateDebtServiceCoverage(ebitda, debtService);
        result = {
          tool,
          dscr: dscr.toFixed(2),
          status: dscr >= 1.5 ? 'STRONG' : dscr >= 1.0 ? 'ADEQUATE' : 'BELOW_THRESHOLD',
          delegationNote: dscr < 1.0 ? 'L1 escalation required — debt service risk' : 'Within normal parameters',
          provenance: 'GVM-700 VERIFIED — computed from provided inputs',
        };
        break;
      }
      case 'rake-utilisation': {
        const { rakes, tripsPerDay, revPerTrip } = params;
        if (!rakes || !tripsPerDay || !revPerTrip) {
          return NextResponse.json({ error: 'rakes, tripsPerDay, revPerTrip required' }, { status: 400 });
        }
        const util = calculateRakeUtilisation(rakes, tripsPerDay, revPerTrip);
        result = {
          tool,
          annualRevenue: formatCurrency(util.annualRevenue),
          revenuePerRake: formatCurrency(util.revenuePerRake),
          utilizationRate: util.utilizationRate.toFixed(1) + '%',
          operationalFraming: `${rakes} rakes at ${tripsPerDay} trips/day generates ${formatCurrency(util.annualRevenue)} annually — equivalent to ${(util.revenuePerRake / 10000000).toFixed(1)} Cr per rake`,
          provenance: 'GVM-700 VERIFIED — computed from provided inputs',
        };
        break;
      }
      case 'roce': {
        const { ebit, capitalEmployed } = params;
        if (!ebit || !capitalEmployed) return NextResponse.json({ error: 'ebit and capitalEmployed required' }, { status: 400 });
        const roce = calculateROCE(ebit, capitalEmployed);
        result = {
          tool,
          roce: roce.toFixed(2) + '%',
          ebit: formatCurrency(ebit),
          capitalEmployed: formatCurrency(capitalEmployed),
          provenance: 'GVM-700 VERIFIED — computed from provided inputs',
        };
        break;
      }
      default:
        return NextResponse.json({ error: `Unknown tool: ${tool}` }, { status: 400 });
    }

    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Tool execution error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
