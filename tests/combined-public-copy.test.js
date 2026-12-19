"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {read,text}=require("./research-fixture");

test("obsolete combined CORE+EX archive is absent from public page and runtime",()=>{
  const page=text("algo-pnl.html");
  assert.doesNotMatch(page,/Archived Research|archivedCombinedResearch|\+924\.14%|Foxchase Combined|Multi-Day/);
  assert.doesNotMatch(page,/historical_comparison_20261013|combined_research_20261003|multiday_research_20261003/);
  assert.doesNotMatch(page,/loadHistoricalComparison|algo-pnl-research-integrity\.js/);
  assert.match(page,/core-period-page-dec18\.js/);
  assert.match(text("js/core-period-page-dec18.js"),/core-dec18\.json/);
});

test("SPY 0DTE strategy page identifies the five modeled setups and preserves the live disclosure",()=>{
  const page=text("algo-pnl.html");
  assert.match(page,/<h1 id="performance-title">Foxchase SPY 0DTE Strategy<\/h1>/);
  assert.doesNotMatch(page,/\bCORE\b/);
  assert.doesNotMatch(text("js/core-period-page-dec18.js"),/\bCORE\b/);
  const api=require("../js/core-period-research-dec18.js");
  const data=api.validatePayload(read("data/core-dec18.json"));
  for(const period of data.periods) {
    const view=api.periodView(data,period.id);
    for(const series of [api.performanceDatasets(view,"equity"),api.drawdownDatasets(view)]) {
      assert.deepEqual(series.map(row=>row.label),["Natural NBBO","Natural NBBO + $0.01 Slippage","SPY Buy & Hold"]);
    }
  }
  assert.ok(page.includes("The Foxchase SPY 0DTE Strategy uses five intraday setups — R1 EM Bear, R1 SPX Narrow, R4 Failed PML Reclaim, R4 PML Break and R5 Late Lower EM."));
  assert.match(page,/Results are modeled, not actual live-account P&amp;L/);
  assert.doesNotMatch(page,/enabled in production/i);
  assert.match(page,/Live Performance Reporting Paused/);
  assert.match(page,/Live algorithm performance reporting is temporarily unavailable while execution reliability and trade reconciliation are being reviewed/);
});

test("public page omits the standalone EX research presentation",()=>{
  const page=text("algo-pnl.html");
  assert.doesNotMatch(page,/selectedExResearch|selectedExTitle|Selected EX research|selected-ex-research\.js|selected-ex-section|selectedEx[A-Z]/);
  assert.match(page,/CorePeriodPage\.initialize\(\)/);
});

test("CORE fee payload is the independent fee-model source of display values",()=>{
  const payload=read("data/core_alpaca_fee_periods_20261016.json");
  assert.equal(payload.schema_version,3);
  assert.equal(payload.independent_verification,"PASS");
  assert.equal(payload.default_period,"2024_2026");
  assert.match(payload.classification,/RETROSPECTIVE_ALPACA_FEE_APPROXIMATION/);
  assert.match(payload.fee_model.commission,/\$0/);
  assert.match(payload.fee_model.historical_classification,/retrospective approximation/);
  const primary=payload.periods.find(period=>period.id==="2024_2026");
  assert.deepEqual(primary.comparisons.map(row=>row.id),["natural_nbbo","natural_nbbo_plus_slippage"]);
  assert.equal(primary.comparisons.find(row=>row.id==="natural_nbbo").net_pnl,29198.86);
  assert.equal(primary.comparisons.find(row=>row.id==="natural_nbbo_plus_slippage").net_pnl,23451.07);
  assert.doesNotMatch(JSON.stringify(payload),/Scenario [ABC]|scenario_[abc]|full[_ -]live[_ -]sequence/i);
  assert.ok(primary.limitations.some(line=>/R5VWAPB.*remains enabled in production/.test(line)));
});
