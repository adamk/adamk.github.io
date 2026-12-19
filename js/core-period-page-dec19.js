"use strict";

(function (root) {
  const money = value => {
    if (typeof value !== "number" || !Number.isFinite(value)) return "—";
    const amount = Math.abs(value).toLocaleString("en-US", {minimumFractionDigits:2, maximumFractionDigits:2});
    return (value < 0 ? "−" : value > 0 ? "+" : "") + "$" + amount;
  };
  const balance = value => {
    if (typeof value !== "number" || !Number.isFinite(value)) return "—";
    return (value < 0 ? "−" : "") + "$" + Math.abs(value).toLocaleString("en-US", {minimumFractionDigits:2, maximumFractionDigits:2});
  };
  const percent = (value, digits=2) => typeof value === "number" && Number.isFinite(value)
    ? (value > 0 ? "+" : "") + value.toFixed(digits) + "%" : "—";
  const number = (value, digits=2) => typeof value === "number" && Number.isFinite(value)
    ? value.toFixed(digits) : "—";
  const dateLabel = value => new Date(value + "T12:00:00Z").toLocaleDateString("en-US", {
    month:"long", day:"numeric", year:"numeric", timeZone:"UTC"
  });
  function setText(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
  }
  function td(text, header=false) {
    const element = document.createElement(header ? "th" : "td");
    if (header) element.scope = "row";
    element.textContent = text;
    return element;
  }
  function replaceRows(bodyId, rows) {
    const body = document.getElementById(bodyId);
    if (!body) return;
    body.replaceChildren(...rows);
  }

  async function fetchPayload() {
    const response = await fetch("/data/core-dec19.json?v=d09a1fbf3714");
    if (!response.ok) throw new Error("period_source_unavailable");
    const body = await response.text();
    const expected = "d09a1fbf37142a455ce226f093386a93afb3faf2d025c6c164b37155a30e388c";
    if (!/^[a-f0-9]{64}$/.test(expected) || !root.crypto?.subtle || typeof TextEncoder === "undefined") {
      throw new Error("period_source_hash_unavailable");
    }
    const digest = await root.crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
    const actual = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2,"0")).join("");
    if (actual !== expected) throw new Error("period_source_hash_mismatch");
    return root.CorePeriodResearch.validatePayload(JSON.parse(body));
  }

  function comparison(view,key){
    const p=view.period, c=p.equity_curves, dates=c.dates;
    const pct=x=>Number.isFinite(x)?(100*x).toFixed(2)+'%':'—';
    const ratio=x=>Number.isFinite(x)?x.toFixed(2):'—';
    const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
    const table=(headers,rows)=>'<div class="research-table-wrap"><table class="research-table fc-table"><thead><tr>'+headers.map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr><th scope="row">'+r[0]+'</th>'+r.slice(1).map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
    const ids=['full_slippage_replay','natural_nbbo','spy'];
    function stats(k){
      let peak=10000,start=dates[0],dd=0,last=10000,longest=0, open=false;
      const returns=[],months={}, years={};
      dates.forEach((day,i)=>{
        const v=c[k][i],m=day.slice(0,7),y=day.slice(0,4);
        months[m]??={base:last,end:last,gap:false};
        years[y]??={base:last,end:last};
        if(v===null){months[m].gap=true;return}
        if(i>0 && c.full_slippage_replay[i]!=null && c.full_slippage_replay[i-1]!=null)returns.push(v/c[k][i-1]-1);
        if(v<peak){if(!open)open=true;dd=Math.min(dd,v/peak-1)}
        if(open)longest=Math.max(longest,(Date.parse(day)-Date.parse(start))/86400000);
        if(v>=peak){start=day;peak=v;open=false}
        months[m].end=years[y].end=last=v;
      });
      const mean=avg(returns),sd=Math.sqrt(returns.reduce((s,x)=>s+(x-mean)**2,0)/(returns.length-1)),down=Math.sqrt(avg(returns.map(x=>Math.min(0,x)**2)));
      const growth=(last/10000)**(365.2425*86400000/(Date.parse(dates.at(-1))-Date.parse(dates[0])))-1;
      return {months,years,values:[balance(10000),balance(last),pct(last/10000-1),pct(growth),pct(dd),ratio(mean*Math.sqrt(252)/sd),ratio(mean*Math.sqrt(252)/down),ratio(growth/Math.abs(dd)),longest+' days']};
    }
    const results=ids.map(stats);
    document.getElementById('score').innerHTML=table(['Metric','Full replay + $0.01 slippage','Natural NBBO','SPY Buy & Hold'],['Starting equity','Ending equity','Total return','CAGR','Max drawdown','Sharpe','Sortino','Calmar','Longest time below peak¹'].map((x,i)=>[x,...results.map(r=>r.values[i])]));
    const {months,years}=results[ids.indexOf(key)];
    const amount=o=>o.end/o.base-1;
    function cell(o){
      if(!o)return '—';
      const x=amount(o);
      return '<span style="background:'+(!x?'#edf1f5':x>0?'rgba(22,160,120,':'rgba(221,90,68,')+(x?Math.min(.42,.09+Math.abs(x)*1.6)+')':'')+'">'+pct(x)+(o.gap?'*':'')+'</span>';
    }
    document.getElementById('heat').innerHTML=table('Year Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec Total'.split(' '),Object.keys(years).map(y=>[y,...Array.from({length:12},(_,i)=>cell(months[y+'-'+String(i+1).padStart(2,'0')])),cell(years[y])]));
    const m=Object.values(months),n=view.comparisonMap[key].trades,[ws,ls,aw,al,b,w,h,r]=p.activity[key];
    const cards=[['Trades / month',ratio(n/m.length)],['Sessions traded',pct(n/p.eligible_sessions)],['Profitable months',pct(m.filter(o=>o.end>o.base).length/m.length)],['Average hold',h+' min'],['Longest win streak',ws],['Longest loss streak',ls],['Average win',money(aw)],['Average loss',money(al)],['Best trade',money(b)],['Worst trade',money(w)],['Mean return on risk',pct(r/100)],['Max drawdown',results[ids.indexOf(key)].values[4]]];
    document.getElementById('activity').innerHTML=cards.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('');
  }

  function renderComparisons(view) {
    for (const id of ["full_slippage_replay","natural_nbbo"]) {
      const row = view.comparisonMap[id];
      const prefix = id === "full_slippage_replay" ? "coreComparisonSlippage" : "coreComparisonNatural";
      setText(prefix + "EligibleSessions", String(row.eligible_sessions));
      setText(prefix + "Trades", String(row.trades));
      setText(prefix + "WinRate", percent(row.win_rate_pct).replace('+',''));
      setText(prefix + "GrossPnl", money(row.gross_pnl));
      setText(prefix + "NetPnl", money(row.net_pnl));
      setText(prefix + "ProfitFactor", number(row.net_profit_factor));
      setText(prefix + "EndingEquity", balance(row.ending_equity));
      setText(prefix + "Return", percent(row.cumulative_return_pct,2));
      setText(prefix + "Cagr", percent(row.cagr_pct));
      setText(prefix + "MaxDrawdown", money(row.maximum_drawdown_dollars));
      setText(prefix + "Expectancy", money(row.net_expectancy_per_trade));
      setText(prefix + "ExpectancyCI", row.expectancy_ci_95
        ? money(row.expectancy_ci_95[0]) + " to " + money(row.expectancy_ci_95[1]) + " / trade" : "—");
      setText(prefix + "Slippage", balance(row.assumed_slippage_cost));
      setText(prefix + "Fees", balance(row.assumed_fees));
    }
    const full = view.comparisonMap.full_slippage_replay;
    const drawdown = root.CorePeriodResearch.closedTradeDrawdown(
      view.period.equity_curves.full_slippage_replay, view.period.starting_equity
    );
    setText("summaryEquity", balance(full.ending_equity));
    setText("summaryNet", money(full.net_pnl));
    setText("summaryTrades", String(full.trades));
    setText("summaryDrawdown", percent(Math.min(...drawdown.filter(Number.isFinite))).replace("-", "−"));
    const matched = view.period.matched_sensitivity;
    setText("matchedSensitivity", "Applying the same slippage to the " + matched.trades +
      " Natural NBBO trades while keeping their timing and quantities fixed gives " + money(matched.net_pnl) +
      " in modeled net P&L and " + balance(matched.ending_equity) + " in ending equity. The full replay took " +
      full.trades + " trades after rechecking entry credits, exit triggers and position sizes.");
    const interval = full.expectancy_ci_95;
    setText("coreStudySlippageInterval", interval ? money(interval[0]) + " to " + money(interval[1]) : "—");
  }

  function renderSetups(view, comparisonId) {
    const rows = view.period.setups.map(setup => {
      const metric = setup.comparisons[comparisonId];
      const tr = document.createElement("tr");
      tr.append(
        td(setup.label,true), td(String(metric.trades)), td(percent(metric.win_rate_pct).replace('+','')),
        td(money(metric.gross_pnl)), td(money(metric.net_pnl)), td(number(metric.net_profit_factor)),
        td(money(metric.net_expectancy_per_trade)), td(money(metric.maximum_drawdown_dollars)),
        td(metric.expectancy_ci_95 ? money(metric.expectancy_ci_95[0]) + " to " + money(metric.expectancy_ci_95[1]) : "—")
      );
      return tr;
    });
    replaceRows("coreSetupTableBody", rows);
  }

  function renderYearly(view) {
    const rows = view.yearly.map(row => {
      const label = String(row.year) === "2026" ? "2026 YTD through December 18" : String(row.year);
      const tr = document.createElement("tr");
      tr.append(td(label,true), td(money(row.natural_nbbo) + " (" + percent(row.natural_nbbo_return_pct) + ")"), td(money(row.full_slippage_replay) + " (" + percent(row.full_slippage_replay_return_pct) + ")"));
      return tr;
    });
    replaceRows("coreYearlyTableBody", rows);
  }

  function renderLimitations(view) {
    const nodes = view.limitations.map(text => {
      const li = document.createElement("li");
      li.textContent = text;
      return li;
    });
    replaceRows("corePeriodLimitations", nodes);
  }

  function colors() {
    return {"SPY Buy & Hold":"#3979db","Natural NBBO":"#2f855a","Full replay + $0.01 slippage":"#c77724"};
  }
  function datasets(rows) {
    const palette = colors();
    return rows.map(row => ({...row, borderColor:palette[row.label], backgroundColor:"transparent",
      borderWidth:row.label === "Full replay + $0.01 slippage" ? 3 : 2,
      borderDash:row.label === "Natural NBBO" ? [6,4] : [],
      order:row.label === "Full replay + $0.01 slippage" ? 0 : 1,
      pointRadius:0,pointHitRadius:8,tension:0,borderJoinStyle:"round",spanGaps:false}));
  }

  function initialize() {

    const portfolioStatus = document.getElementById("corePortfolioStatus");
    const periodSelector = document.getElementById("corePeriodSelector");
    const setupSelector = document.getElementById("coreSetupComparison");

    let payload, drawdownChart, portfolioChart, currentPeriodId, labels;
    const displaySelector = document.getElementById("corePerformanceDisplay");
    const chartDateAxis = values => ({
      afterBuildTicks(axis) {
        const compact = axis.chart.width < 630;
        axis.ticks = axis.ticks.filter(({value:i}) => {
          if (i === 0 || i === values.length-1) return true;
          const date = values[i];
          return date.slice(0,4) !== values[i-1].slice(0,4) ||
            (!compact && date.slice(5,7) === "07" && values[i-1].slice(5,7) !== "07");
        });
      },
      ticks:{
        autoSkip:false, maxRotation:0,
        callback(i) {
          if (i === values.length-1) return "Dec 18";
          return values[i].slice(5,7)==="07" ? "Jul" : values[i].slice(0,4);
        }
      }
    });

    function render(periodId) {
      const view = root.CorePeriodResearch.periodView(payload, periodId, setupSelector.value);
      const period = view.period;

      currentPeriodId = periodId;
      setText("coreStudyPeriod", dateLabel(period.start) + " – " + dateLabel(period.comparison_end) +
        " · " + period.eligible_sessions.toLocaleString("en-US") + " of " +
        period.candidate_sessions.toLocaleString("en-US") + " sessions eligible. Each simulation starts with $10,000.");
      renderComparisons(view);
      comparison(view,setupSelector.value);
      setText("corePortfolioDescription", "Modeled daily equity includes closed trades through " +
        dateLabel(period.comparison_end) + ". Open positions can fluctuate during the day. The strategy curves leave " +
        period.gap_dates.length + " excluded sessions blank.");
      renderSetups(view, setupSelector.value);
      renderYearly(view);

      renderLimitations(view);

      if (!portfolioChart) return;
      labels = view.labels;
      portfolioChart.data.labels = labels;
      portfolioChart.data.datasets = datasets(root.CorePeriodResearch.performanceDatasets(view, displaySelector.value));
      portfolioChart.options.scales.x = chartDateAxis(labels);
      const equity = displaySelector.value === "equity";
      const log = document.getElementById("corePortfolioScale").value === "logarithmic";
      portfolioChart.options.scales.y.type = log ? "logarithmic" : "linear";
      portfolioChart.options.scales.y.title.text = (equity ? "Equity (USD" : "Index (100 baseline") + ", " + (log ? "logarithmic" : "linear") + " scale)";
      portfolioChart.options.scales.y.ticks = {maxTicksLimit:8, callback:value => equity
        ? (value === 0 ? "$0" : value >= 1000 ? "$" + Number((value/1000).toFixed(2)) + "k" : balance(value))
        : Number(value).toLocaleString("en-US")};
      setText("corePortfolioScaleStatus", log
        ? "On a logarithmic scale, equal spacing represents equal percentage changes."
        : "On a linear scale, equal spacing represents equal " + (equity ? "dollar" : "index-point") + " changes.");
      portfolioChart.update();
      drawdownChart.data.labels = labels;
      drawdownChart.data.datasets = datasets(root.CorePeriodResearch.drawdownDatasets(view));
      drawdownChart.options.scales.x = chartDateAxis(labels);
      drawdownChart.update();
      setText("coreDrawdownStatus", period.label + " · " + period.gap_dates.length + " excluded sessions. September 22, 2026 is excluded because the reconstructed opening strike differed from the recorded selection.");

      portfolioStatus.textContent = "SPY Buy & Hold (blue) includes dividends and stock splits. " + (view.period.id === "2023_2026" ? "SPY starts at the January 4, 2023 close because the prior close is unavailable." : "SPY starts at the close before the first session.");
      document.getElementById("corePortfolioChart").setAttribute("aria-label",
        "Foxchase SPY 0DTE Strategy modeled performance under the full replay with $0.01 slippage and Natural NBBO, compared with SPY Buy & Hold. " +
        (equity ? "$10,000 equity" : "100 index") + " pre-session baseline.");
    }

    return Promise.all([fetchPayload(), root.loadChartLibrary()]).then(([data, ChartLibrary]) => {
      payload = data;
      const initialId = payload.default_period;
      setupSelector.value = "full_slippage_replay";
      const initialView = root.CorePeriodResearch.periodView(payload, initialId, setupSelector.value);
      const tooltipTitle = items => items.length ? dateLabel(items[0].label) : "";
      portfolioChart = new ChartLibrary(document.getElementById("corePortfolioChart"), {
        type:"line",data:{labels:initialView.labels,datasets:[]},
        options:{responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:"index",intersect:false},
          plugins:{tooltip:{callbacks:{title:tooltipTitle,
            label:item => item.dataset.label + ": " + (item.parsed.y === null ? "not evaluable" :
              displaySelector.value === "equity" ? balance(item.parsed.y) : Number(item.parsed.y).toFixed(4) + " index points")
          }}},
          scales:{x:chartDateAxis(initialView.labels),y:{type:"linear",title:{display:true,text:"Modeled equity (USD)"}}}}
      });
      drawdownChart = new ChartLibrary(document.getElementById("coreDrawdownChart"), {
        type:"line",data:{labels:initialView.labels,datasets:[]},
        options:{responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:"index",intersect:false},
          plugins:{legend:{display:true},tooltip:{callbacks:{title:tooltipTitle,
            label:item => item.dataset.label + " closed-trade drawdown: " +
              (item.parsed.y === null ? "not evaluable" : percent(item.parsed.y))
          }}},
          scales:{x:chartDateAxis(initialView.labels),y:{type:"linear",max:0,
            title:{display:true,text:"Closed-trade drawdown (%)"},ticks:{callback:value=>value + "%"}}}}
      });
      document.getElementById("corePortfolioScale").addEventListener("change", () => render(currentPeriodId));
      displaySelector.addEventListener("change", () => render(currentPeriodId));
      render(initialId);
      periodSelector.value = initialId;
      periodSelector.addEventListener("change", () => render(periodSelector.value));
      setupSelector.addEventListener("change", () => render(currentPeriodId));
    }).catch(() => {
      portfolioStatus.textContent = "The chart is temporarily unavailable.";
      setText("coreStudyPeriod", "This historical study is temporarily unavailable.");
      setText("coreDrawdownStatus", "Drawdown is temporarily unavailable.");
      setText("coreSlippageDataStatus", "The chart or its data could not be verified. Please try again later.");
    });
  }

  root.CorePeriodPage = {initialize};
  if (typeof module !== "undefined" && module.exports) module.exports = {initialize};
})(typeof window === "undefined" ? globalThis : window);
