"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {text,read}=require("./research-fixture");

test("adjusted SPY source remains available to the benchmark research pipeline",()=>{
  const source=read("data/benchmark_research_20261003.json");
  assert.ok(Array.isArray(source.daily)&&source.daily.length>0);
  for(const point of source.daily)assert.deepEqual(Object.keys(point),["date","SPY"]);
  assert.doesNotMatch(JSON.stringify(source),/JEPI/i);
});

test("public CORE page no longer loads the obsolete combined comparison datasets",()=>{
  const page=text("algo-pnl.html");
  for(const name of ["historical_comparison_20261013.json","combined_research_20261003.json","multiday_research_20261003.json"])
    assert.equal(page.includes(name),false,name);
  assert.match(page,/core-period-page-20261208\.js/);
  assert.match(text("js/core-period-page-20261208.js"),/core-strategy-20261208\.json/);
  assert.doesNotMatch(page,/coreBenchmarkSelection/);
  assert.match(page,/corePortfolioChart/);
  assert.match(page,/Natural NBBO \+ \$0\.01 Slippage/);
  assert.doesNotMatch(page,/Scenario [ABC]|Archived Research/);
});

test("December strategy release reconciles each portfolio and keeps the September gap",()=>{
  const core=require("../js/core-period-research-20261208.js");
  const payload=core.validatePayload(read("data/core-strategy-20261208.json"));
  const trades={"2023_2026":181,"2024_2026":146,"2025_2026":109};
  assert.equal(payload.default_period,"2024_2026");
  for(const period of payload.periods){
    const view=core.periodView(payload,period.id);
    assert.deepEqual(period.setups.map(row=>row.label),[
      "R1 EM Bear","R1 SPX Narrow","R4 Failed PML Reclaim","R4 PML Break","R5 Late Lower EM"
    ]);
    const curves=period.equity_curves;
    assert.deepEqual(Object.keys(curves).sort(),["basis","dates",...core.COMPARISON_IDS].sort());
    assert.equal(curves.dates.at(-1),"2026-12-08");
    const gap=curves.dates.indexOf("2026-09-22");
    assert.ok(gap>=0);
    for(const row of period.comparisons){
      assert.equal(row.trades,trades[period.id]);
      assert.equal(curves[row.id][gap],null);
      assert.ok(Number.isFinite(row.cagr_pct));
      assert.ok(view.yearly.every(year=>Number.isFinite(year[row.id+"_return_pct"])));
    }
  }
});
