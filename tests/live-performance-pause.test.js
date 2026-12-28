"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {text}=require("./research-fixture");

test("strategy introduction identifies the research phase and hypothetical results",()=>{
  const page=text("algo-pnl.html");
  assert.doesNotMatch(page,/Live Performance Reporting Paused|live-performance-paused-title/);
  assert.match(page,/All results are hypothetical and do not represent actual brokerage executions/);
  assert.match(page,/<p class="performance-intro">[^<]*research and validation phase[^<]*historical backtests and forward testing[^<]*All results are hypothetical/);
  assert.match(page,/<meta name="description" content="[^"]*hypothetical results/);
  assert.doesNotMatch(page,/reporting is (?:paused|temporarily unavailable)/i);
  assert.doesNotMatch(page,/Live Account Performance|Live Account Performance Index|Live vs Historical Behavior/);
  assert.doesNotMatch(page,/fetch\("\/data\/(?:algo-pnl|live-benchmarks)\.json"/);
});

test("site navigation and legacy redirect describe the same research",()=>{
  const index=text("index.html"),legacy=text("algo-pnl.backup_20260717_213556.html");
  assert.match(index,/historical algorithm research/i);
  assert.match(index,/hypothetical results for the Foxchase SPY 0DTE Strategy/);
  assert.match(legacy,/http-equiv="refresh" content="0; url=\/algo-pnl\.html"/);
  assert.match(legacy,/All results are hypothetical/);
  assert.doesNotMatch(index+legacy,/reporting (?:is )?(?:paused|temporarily unavailable)/i);
  assert.doesNotMatch(legacy,/Live Account Performance|fetch\("\/data\/(?:algo-pnl|live-benchmarks)\.json"/);
});
