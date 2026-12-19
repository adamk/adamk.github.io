"use strict";

const CorePeriodResearch = (() => {
  const PERIOD_IDS = ["2024_2026", "2025_2026", "2023_2026"];
  const COMPARISON_IDS = ["natural_nbbo", "full_slippage_replay"];
  const DISPLAY_NAMES = {
    natural_nbbo:"Natural NBBO",
    full_slippage_replay:"Full replay + $0.01 slippage"
  };

  function assert(condition, code) {
    if (!condition) throw new Error(code);
  }

  function close(a,b,tolerance=0.005001) {
    return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b) <= tolerance;
  }

  function validMetrics(row) {
    const interval = row?.expectancy_ci_95;
    return row && Number.isInteger(row.trades) && row.trades > 0 &&
      [row.gross_pnl,row.net_pnl,row.net_expectancy_per_trade,row.maximum_drawdown_dollars,
        row.win_rate_pct].every(Number.isFinite) && row.maximum_drawdown_dollars <= 0 &&
      row.win_rate_pct >= 0 && row.win_rate_pct <= 100 &&
      close(row.net_pnl/row.trades,row.net_expectancy_per_trade) &&
      (row.net_profit_factor === null || (Number.isFinite(row.net_profit_factor) && row.net_profit_factor >= 0)) &&
      Array.isArray(interval) && interval.length === 2 && interval.every(Number.isFinite) &&
      interval[0] <= interval[1];
  }

  function validatePayload(payload) {
    assert(payload && payload.schema_version === 4 &&
      payload.classification === "R5_CORRECTED_FULL_EXECUTION_REPLAY" &&
      payload.independent_verification === "PASS", "period_payload_certificate_invalid");
    assert(Array.isArray(payload.execution_comparisons) && payload.execution_comparisons.length === 2 &&
      payload.execution_comparisons.every((row,index) => row.id === COMPARISON_IDS[index] &&
        row.label === DISPLAY_NAMES[row.id]), "period_comparison_names_invalid");
    const method = payload.comparison_methodology;
    assert(typeof method === "string" && method.includes("full replay") && method.includes("$0.01") &&
      method.includes("minimum credit") && method.includes("stop and target thresholds") &&
      method.includes("position sizing uses updated simulated equity"), "full_replay_methodology_missing");

    const feeModel = payload.fee_model;
    assert(feeModel && typeof feeModel.commission === "string" && feeModel.commission.includes("$0") &&
      typeof feeModel.aggregation === "string" && feeModel.aggregation.includes("account-day") &&
      feeModel.aggregation.includes("rounded up") &&
      typeof feeModel.historical_classification === "string" && feeModel.historical_classification.includes("retrospective approximation"),
    "period_fee_model_disclosure_invalid");
    assert(payload.default_period === "2023_2026" && payload.common_comparison_end === "2026-12-18" &&
      payload.candidate_end === "2026-12-18", "period_payload_endpoint_invalid");
    assert(Array.isArray(payload.periods) && payload.periods.length === PERIOD_IDS.length &&
      PERIOD_IDS.every((id, index) => payload.periods[index]?.id === id), "period_payload_period_set_invalid");

    for (const period of payload.periods) {
      assert(period.start && period.candidate_end === payload.candidate_end &&
        period.comparison_end === payload.common_comparison_end && period.starting_equity === 10000 &&
        Number.isInteger(period.candidate_sessions) && Number.isInteger(period.eligible_sessions) &&
        period.eligible_sessions > 0 && period.candidate_sessions >= period.eligible_sessions,
      "period_metadata_invalid");
      const curves = period.equity_curves;
      assert(curves && Array.isArray(curves.dates) && curves.dates.length === period.candidate_sessions && curves.dates.length > 1 &&
        curves.dates[0] === period.start && curves.dates.at(-1) === period.comparison_end &&
        curves.basis.includes("not intraday mark-to-market"), "period_curve_dates_invalid");
      const labels = curves.dates;
      assert(Array.isArray(curves.spy) && curves.spy.length === labels.length &&
        curves.spy.every(x => Number.isFinite(x) && x > 0), "invalid_spy_curve");
      const times = labels.map(value => Date.parse(value + "T00:00:00Z"));
      assert(times.every((value, index) => Number.isFinite(value) && (!index || value > times[index - 1])),
        "period_curve_dates_not_increasing");
      assert(Array.isArray(period.gap_dates) && period.gap_dates.length === labels.length-period.eligible_sessions,
        "period_gap_count_invalid");
      const gapSet = new Set(period.gap_dates);
      for (const key of COMPARISON_IDS) {
        assert(Array.isArray(curves[key]) && curves[key].length === labels.length, "period_curve_length_invalid");
      }
      assert(JSON.stringify(curves.dates.filter((_,index)=>curves[COMPARISON_IDS[0]][index]===null)) ===
        JSON.stringify(period.gap_dates) &&
        JSON.stringify(curves.dates.filter((_,index)=>curves[COMPARISON_IDS[1]][index]===null)) ===
        JSON.stringify(period.gap_dates), "period_gap_index_invalid");

      assert(Array.isArray(period.comparisons) && period.comparisons.length === COMPARISON_IDS.length &&
        COMPARISON_IDS.every((id,index)=>period.comparisons[index].id===id &&
          period.comparisons[index].label===DISPLAY_NAMES[id]), "period_comparisons_invalid");
      const [natural,full] = period.comparisons;
      const matched = period.matched_sensitivity;
      assert(natural.assumed_slippage_cost === 0 && full.assumed_slippage_cost > 0 &&
        matched && matched.trades === natural.trades && Number.isFinite(matched.net_pnl) &&
        close(matched.ending_equity,period.starting_equity+matched.net_pnl), "execution_comparisons_invalid");
      assert(Array.isArray(period.yearly_net_pnl) && period.yearly_net_pnl.length > 0,
        "period_yearly_missing");
      assert(Array.isArray(period.setups) && period.setups.length === 5 &&
        new Set(period.setups.map(row=>row.label)).size === 5, "period_setup_results_invalid");

      for (const comparison of period.comparisons) {
        const id = comparison.id, values = curves[id];
        assert(validMetrics(comparison) && comparison.trades <= period.eligible_sessions &&
          comparison.eligible_sessions === period.eligible_sessions &&
          [comparison.average_quantity,comparison.assumed_slippage_cost,comparison.assumed_fees].every(Number.isFinite) &&
          comparison.average_quantity >= 1 && comparison.assumed_fees >= 0 &&
          close(comparison.gross_pnl-comparison.assumed_fees,comparison.net_pnl),
          "period_comparison_metrics_invalid");
        const elapsedDays = (times.at(-1)-times[0])/86400000;
        const cagr = 100*((comparison.ending_equity/period.starting_equity)**(365.2425/elapsedDays)-1);
        assert(close(comparison.ending_equity,period.starting_equity+comparison.net_pnl) &&
          close(comparison.cumulative_return_pct,100*(comparison.ending_equity/period.starting_equity-1),1e-7) &&
          close(comparison.cagr_pct,cagr,0.000501), "period_comparison_return_invalid");

        let prior = period.starting_equity, peak = prior, drawdown = 0;
        const curveYearly = new Map(), changes = [];
        values.forEach((value,index) => {
          const shouldGap = gapSet.has(labels[index]);
          assert(shouldGap ? value === null : Number.isFinite(value) && value > 0,
            "period_comparison_point_invalid");
          if (value === null) return;
          const change = value-prior;
          const year = labels[index].slice(0,4);
          curveYearly.set(year,(curveYearly.get(year)||0)+change);
          if (change !== 0) changes.push(change);
          peak = Math.max(value, peak);
          drawdown = Math.min(drawdown,value-peak);
          prior = value;
        });
        // The retained study has at most one trade per day and no net break-even trades.
        const wins = changes.filter(v=>v>0), losses = changes.filter(v=>v<0);
        const sum = list => list.reduce((a,b)=>a+b,0);
        assert(close(prior,comparison.ending_equity) && changes.length === comparison.trades &&
          close(drawdown,comparison.maximum_drawdown_dollars) &&
          close(100*wins.length/comparison.trades,comparison.win_rate_pct) &&
          close(sum(wins)/-sum(losses),comparison.net_profit_factor,0.000051),
          "period_curve_reconciliation_failed");
        const years = Array.from(curveYearly.keys());
        assert(years.length === period.yearly_net_pnl.length,"period_year_count_invalid");
        let opening = period.starting_equity;
        period.yearly_net_pnl.forEach((row,index)=>{
          assert(String(row.year) === years[index] && close(curveYearly.get(years[index]),row[id]) &&
            close(100*row[id]/opening,row[id+"_return_pct"],0.000501),
            "period_daily_curve_annual_reconciliation_failed");
          opening += row[id];
        });
        assert(close(opening,comparison.ending_equity), "period_yearly_reconciliation_failed");

        const setupRows = period.setups.map(row=>row.comparisons?.[id]);
        assert(setupRows.every(validMetrics) &&
          sum(setupRows.map(row=>row.trades))===comparison.trades &&
          close(sum(setupRows.map(row=>row.net_pnl)),comparison.net_pnl) &&
          close(sum(setupRows.map(row=>row.gross_pnl)),comparison.gross_pnl),
          "period_setup_reconciliation_failed");
        const activity = period.activity?.[id];
        assert(Array.isArray(activity) && activity.length===8 && activity.every(Number.isFinite) &&
          activity.slice(0,2).every(n=>Number.isInteger(n) && n>0 && n<=comparison.trades) &&
          close(activity[2],sum(wins)/wins.length) && close(activity[3],sum(losses)/losses.length) &&
          close(activity[4],Math.max(...wins)) && close(activity[5],Math.min(...losses)) &&
          activity[6]>0, "period_activity_invalid");
      }
      assert(Array.isArray(period.limitations) &&
        period.limitations.some(row=>row.includes("R5VWAPB")) &&
        period.limitations.some(row=>row.includes("timestamps in Eastern time")) &&
        period.limitations.includes(method),"period_disclosure_missing");
    }
    return payload;
  }

  function periodView(payload, id, setupComparisonId = COMPARISON_IDS[1]) {
    validatePayload(payload);
    const period = payload.periods.find(row => row.id === id);
    assert(period, "period_selection_invalid");
    assert(COMPARISON_IDS.includes(setupComparisonId), "setup_comparison_selection_invalid");
    const comparisonMap = Object.fromEntries(period.comparisons.map(row=>[row.id,row]));
    return {
      period, comparisonMap, labels:period.equity_curves.dates,
      portfolioDatasets:COMPARISON_IDS.map(id => ({label:DISPLAY_NAMES[id], data:period.equity_curves[id]})),
      yearly:period.yearly_net_pnl, limitations:period.limitations
    };
  }

  // Presentation only: use the independently validated period equity without rebasing.
  function performanceDatasets(view, display = "index") {
    assert(["index", "equity"].includes(display), "performance_display_invalid");
    return [...view.portfolioDatasets, {label:"SPY Buy & Hold",data:view.period.equity_curves.spy}].map(row => ({...row,
      data:row.data.map(value => value === null ? null : display === "index" ? 100 * value / view.period.starting_equity : value)
    }));
  }

  function closedTradeDrawdown(values, startingEquity) {
    assert(Number.isFinite(startingEquity) && startingEquity > 0, "drawdown_baseline_invalid");
    let peak = startingEquity;
    return values.map(value => {
      if (value === null) return null; // Carry peak, never create an observation.
      assert(Number.isFinite(value) && value > 0, "drawdown_equity_invalid");
      peak = Math.max(peak, value);
      return 100 * (value / peak - 1);
    });
  }

  function drawdownDatasets(view) {
    return performanceDatasets(view,"equity").map(row => ({...row,
      data:closedTradeDrawdown(row.data, view.period.starting_equity)
    }));
  }

  return {validatePayload,periodView,performanceDatasets,closedTradeDrawdown,drawdownDatasets,COMPARISON_IDS,DISPLAY_NAMES};
})();
if (typeof window !== "undefined") window.CorePeriodResearch = CorePeriodResearch;
if (typeof module !== "undefined" && module.exports) module.exports = CorePeriodResearch;
