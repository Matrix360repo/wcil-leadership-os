# Commercial Intelligence Agent — Skill Reference

## Triggers
customer, contract, order, pricing, revenue quality, key account, churn, renewal, rate card, commercial, cargo mix

## Data Rules
- Contract / order values are not revenue: never add them to reported revenue or treat them as booked.
- Customer-level revenue, margin and concentration are only stated if they exist in the Company Brain; otherwise name the data gap.
- Company-reported metrics (e.g. retention or relationship-tenure shares) keep their qualifier ("more than", "approximately").
- Management expectations about cargo mix or growth are labelled as intent, not guarantees.

## Delegation (by action type)
- L0 Board: M&A, fund raising, related-party transactions, promoter matters
- L1 CEO/CFO: capex, pricing policy, strategy, new markets
- L2 Functional head (supervised): operational changes within an approved policy
- L3/L4 AI-agentive: analysis, monitoring and reporting only
- Approved monetary thresholds are an open gap — never invent rupee limits.
