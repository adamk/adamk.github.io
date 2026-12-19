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
  assert.match(page,/core-period-page-dec19\.js/);
  assert.match(text("js/core-period-page-dec19.js"),/core-dec19\.json/);
  assert.doesNotMatch(page,/coreBenchmarkSelection/);
  assert.match(page,/corePortfolioChart/);
  assert.match(page,/Full replay \+ \$0\.01 slippage/);
  assert.doesNotMatch(page,/Scenario [ABC]|Archived Research/);
});

test("December strategy release reconciles each portfolio and keeps the September gap",()=>{
  const core=require("../js/core-period-research-dec19.js");
  const payload=core.validatePayload(read("data/core-dec19.json"));
  const verified={
    "2023_2026":[183,174,49992.58,23497.08,42608.99],
    "2024_2026":[148,143,54513.17,29026.84,47180.52],
    "2025_2026":[111,107,44797.05,25967.91,39492.29]
  };
  assert.equal(payload.schema_version,4);
  assert.deepEqual(core.COMPARISON_IDS,["natural_nbbo","full_slippage_replay"]);
  assert.equal(payload.default_period,"2023_2026");
  for(const period of payload.periods){
    const view=core.periodView(payload,period.id);
    assert.deepEqual(period.setups.map(row=>row.label),[
      "R1 EM Bear","R1 SPX Narrow","R4 Failed PML Reclaim","R4 PML Break","R5 Late Lower EM"
    ]);
    const curves=period.equity_curves;
    assert.deepEqual(Object.keys(curves).sort(),["basis","dates","spy",...core.COMPARISON_IDS].sort());
    assert.equal(curves.dates.at(-1),"2026-12-18");
    const spy=core.performanceDatasets(view,"equity")[2];
    assert.equal(spy.label,"SPY Buy & Hold");
    assert.deepEqual(spy.data,curves.spy);
    assert.equal(core.performanceDatasets(view,"index")[2].data.at(-1),100*curves.spy.at(-1)/10000);
    assert.equal(core.drawdownDatasets(view).length,3); assert.deepEqual(core.drawdownDatasets(view)[2].data,core.closedTradeDrawdown(curves.spy,10000));assert.equal(period.activity.natural_nbbo.length,8);
    const gap=curves.dates.indexOf("2026-09-22");
    assert.ok(gap>=0);
    const [natCount,fullCount,natEnd,fullEnd,matchedEnd]=verified[period.id];
    assert.equal(period.matched_sensitivity.ending_equity,matchedEnd);
    assert.equal(period.matched_sensitivity.trades,natCount);
    for(const row of period.comparisons){
      const full=row.id==="full_slippage_replay";
      assert.equal(row.trades,full?fullCount:natCount);
      assert.equal(row.ending_equity,full?fullEnd:natEnd);
      assert.equal(curves[row.id].at(-1),row.ending_equity);
      assert.equal(period.setups.reduce((n,s)=>n+s.comparisons[row.id].trades,0),row.trades);
      assert.equal(period.activity[row.id].length,8);
      assert.equal(curves[row.id][gap],null);
      assert.ok(Number.isFinite(row.cagr_pct));
      assert.ok(view.yearly.every(year=>Number.isFinite(year[row.id+"_return_pct"])));
    }
  }
});

test("revised chart pins both scripts and corrected data and keeps matched fills separate",()=>{
  const page=text("algo-pnl.html"), hash=path=>require("node:crypto").createHash("sha256").update(text(path)).digest("hex");
  for(const path of ["js/core-period-research-dec19.js","js/core-period-page-dec19.js"])
    assert.ok(page.includes("/"+path+"?v="+hash(path).slice(0,12)));
  const dataHash=hash("data/core-dec19.json"), app=text("js/core-period-page-dec19.js");
  assert.ok(app.includes(dataHash));
  assert.ok(app.includes("/data/core-dec19.json?v="+dataHash.slice(0,12)));
  assert.match(page,/value="full_slippage_replay" selected/);
  assert.match(page,/id="matchedSensitivity"/);
  assert.match(page,/id="replayRevision"/);
  assert.match(page,/\$23,497\.08/);
  assert.match(page,/\$81,891\.62/);
  assert.doesNotMatch(page,/natural_nbbo_plus_slippage|\$100,517\.63/);
});

test("revised data rejects a mismatched trade count, curve, or secondary sensitivity",()=>{
  const api=require("../js/core-period-research-dec19.js");
  for (const change of [
    p=>p.comparisons[1].trades=p.comparisons[0].trades,
    p=>p.equity_curves.full_slippage_replay[20]+=55,
    p=>p.matched_sensitivity.ending_equity+=1000,
    p=>p.setups[1].comparisons.full_slippage_replay.net_pnl+=1200
  ]){
    const data=read("data/core-dec19.json");
    change(data.periods[2]);
    assert.throws(()=>api.validatePayload(data));
  }
});
