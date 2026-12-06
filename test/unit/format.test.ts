// Canonical formatCost (src/model/format.ts) — the single dollar-formatting
// implementation shared by commands/shared.ts (re-exported), commands/
// report.ts, and render/dashboardHtml.ts. Also a regression check that
// report.ts's headline.costLabel goes through this canonical implementation
// rather than a divergent local copy (report.ts previously used an `abs < 1`
// 4dp threshold, which rendered $0.50 as "$0.5000").

import { homedir } from "node:os";
import { sep } from "node:path";
import { describe, expect, it } from "vitest";
import { buildListRow } from "../../src/commands/list.js";
import { buildReportData } from "../../src/commands/report.js";
import { formatCost, shortenCwd } from "../../src/model/format.js";
import type {
  Composition,
  CostBreakdown,
  NormalizedUsage,
  Session,
  Turn,
} from "../../src/model/types.js";

describe("formatCost", () => {
  it('$0.50 renders as "$0.50" (2dp), not "$0.5000"', () => {
    expect(formatCost(0.5)).toBe("$0.50");
  });

  it("sub-cent positive amounts render at 4dp", () => {
    expect(formatCost(0.005)).toBe("$0.0050");
  });

  it("does not round a nonzero micro-cost to a free-looking zero", () => {
    expect(formatCost(0.000_012_3)).toBe("$0.00001");
    expect(formatCost(-0.000_004_2)).toBe("-$0.000004");
    expect(formatCost(0)).toBe("$0.00");
  });

  it("negative amounts carry a leading sign", () => {
    expect(formatCost(-1.5)).toBe("-$1.50");
  });

  it("groups whole-dollar thousands without changing the sign or precision", () => {
    expect(formatCost(1234.5)).toBe("$1,234.50");
    expect(formatCost(-1_000_001.25)).toBe("-$1,000,001.25");
  });
});

// ---------------------------------------------------------------------------
// Regression: buildReportData's headline.costLabel through the canonical
// formatCost.
// ---------------------------------------------------------------------------

function zeroComposition(): Composition {
  return {
    categories: {
      assistantText: 0,
      compactionSummaries: 0,
      coordination: 0,
      instructionInjection: 0,
      systemPrompt: 0,
      thinking: 0,
      toolCallArgs: 0,
      toolResults: 0,
      toolSchemas: 0,
      userText: 0,
    },
    residual: 0,
    residualShare: 0,
    truncated: false,
  };
}

function makeTurn(costTotal: number): Turn {
  const usage: NormalizedUsage = {
    cacheRead: 0,
    cacheWrite1h: 0,
    cacheWrite5m: 0,
    inputUncached: 0,
    output: 0,
    raw: undefined,
  };
  const cost: CostBreakdown = {
    cacheRead: 0,
    cacheWrite1h: 0,
    cacheWrite5m: 0,
    input: costTotal,
    mode: "auto",
    output: 0,
    priced: true,
    total: costTotal,
  };
  return {
    composition: zeroComposition(),
    contentSpans: [],
    contextTotal: 0,
    cost,
    model: "claude-opus-5",
    role: "assistant",
    timestamp: new Date(0),
    usage,
  };
}

function makeSession(turns: Turn[]): Session {
  return {
    children: [],
    configSnapshot: { model: "claude-opus-5", modelChanges: [] },
    cwd: "/tmp/project",
    endedAt: new Date(0),
    events: [],
    harness: "claude-code",
    harnessVersion: "test",
    id: "session-1",
    startedAt: new Date(0),
    turns,
    warnings: [],
  };
}

describe("buildReportData headline.costLabel", () => {
  it('fifty cents renders as "$0.50"', () => {
    const session = makeSession([makeTurn(0.5)]);
    const data = buildReportData(session, new Date(0), "test");
    expect(data.headline.costLabel).toBe("$0.50");
  });

  it("groups large aggregated costs", () => {
    const session = makeSession([makeTurn(1000), makeTurn(234.5)]);
    const data = buildReportData(session, new Date(0), "test");
    expect(data.headline.costLabel).toBe("$1,234.50");
  });
});

describe("working-directory labels", () => {
  it("shortens the home directory and its descendants", () => {
    const home = homedir();
    const suffix = `${sep}project`;
    expect(shortenCwd(home)).toBe("~");
    expect(shortenCwd(`${home}${suffix}`)).toBe(`~${suffix}`);
  });

  it("does not relabel a sibling directory sharing the home prefix", () => {
    const cwd = `${homedir()}-other${sep}project`;
    expect(shortenCwd(cwd, Number.POSITIVE_INFINITY)).toBe(cwd);
  });

  it("uses the same directory boundary when building a list row", () => {
    const cwd = `${homedir()}-other`;
    const session = { ...makeSession([makeTurn(0.5)]), cwd };
    const row = buildListRow({
      ref: {
        harness: "claude-code",
        id: "session-1",
        kind: "main",
        mtime: new Date(0),
        path: "fixture.jsonl",
        sizeBytes: 0,
      },
      session,
    });
    expect(row.cwdLabel).toBe(shortenCwd(cwd));
    expect(row.cwdLabel).not.toContain("~");
  });
});
