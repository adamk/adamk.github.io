(() => {
  'use strict';
  const svg = document.getElementById('series2EquityChart');
  const scroller = document.getElementById('series2ChartScroll');
  const tooltip = document.getElementById('series2ChartTooltip');
  const sessions = JSON.parse(document.getElementById('series2EquityData').textContent);
  const money = value => value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  const balanceLabel = session => session.balanceType === 'intraday' ? 'documented intraday balance' : session.day ? 'closing balance' : 'starting balance';
  const date = value => new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'
  }).format(new Date(value + 'T00:00:00Z'));
  const ns = 'http://www.w3.org/2000/svg';
  function node(tag, attributes, text) {
    const element = document.createElementNS(ns, tag);
    Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
    if (text !== undefined) element.textContent = text;
    return element;
  }
  function render() {
    const width = Math.max(scroller.clientWidth, 100 + (sessions.length - 1) * 24);
    const height = 300;
    const margin = { left: 54, right: 18, top: 26, bottom: 42 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    const ceiling = Math.max(1000, Math.ceil(Math.max(...sessions.map(s => s.balance)) / 1000) * 1000);
    const x = index => margin.left + index / Math.max(1, sessions.length - 1) * plotWidth;
    const y = balance => margin.top + (1 - balance / ceiling) * plotHeight;
    svg.replaceChildren();
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('width', width);
    svg.setAttribute('height', height);
    svg.append(node('title', { id: 'chartTitle' }, 'Series II documented equity curve'));
    svg.append(node('desc', { id: 'chartDesc' }, 'Documented strategy-session balances. Day 7 is an intraday observation pending a verified final balance. Each day links to its archive entry. The November 19 incident and external recapitalization are accounted for separately.'));
    for (let tick = 0; tick <= 4; tick++) {
      const value = ceiling * tick / 4;
      svg.append(node('line', { x1: margin.left, x2: width - margin.right, y1: y(value), y2: y(value), stroke: 'rgba(159,176,204,.18)' }));
      svg.append(node('text', { x: margin.left - 8, y: y(value) + 4, 'text-anchor': 'end', fill: '#9fb0cc', 'font-size': 12 }, `$${value / 1000}k`));
    }
    const points = sessions.map((s, i) => `${x(i)},${y(s.balance)}`).join(' ');
    svg.append(node('polygon', { points: `${points} ${x(sessions.length - 1)},${y(0)} ${x(0)},${y(0)}`, fill: 'rgba(245,158,11,.12)' }));
    svg.append(node('polyline', { points, fill: 'none', stroke: '#fbbf24', 'stroke-width': 3, 'stroke-linejoin': 'round' }));
    const labelCount = Math.max(2, Math.min(5, Math.floor(plotWidth / 90) + 1));
    const labelIndices = new Set(Array.from({ length: labelCount }, (_, i) => Math.round(i * (sessions.length - 1) / (labelCount - 1))));
    function show(session, index) {
      tooltip.replaceChildren();
      const title = document.createElement('strong');
      title.textContent = `${session.day ? `Day ${session.day}` : 'Start'} · ${date(session.date)}${session.observedAt ? ` · ${session.observedAt}` : ''}`;
      tooltip.append(title, document.createTextNode(`${money(session.balance)} ${balanceLabel(session)}`));
      tooltip.hidden = false;
      const left = Math.max(scroller.scrollLeft + 8, Math.min(x(index) - tooltip.offsetWidth / 2, scroller.scrollLeft + scroller.clientWidth - tooltip.offsetWidth - 8));
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${y(session.balance) < 85 ? y(session.balance) + 16 : y(session.balance) - tooltip.offsetHeight - 16}px`;
    }
    sessions.forEach((session, index) => {
      const target = session.day && document.getElementById(`day-${session.day}`);
      const point = node(target ? 'a' : 'g', { class: 'equity-point', 'data-day': session.day, tabindex: 0, 'aria-label': `${session.day ? `Day ${session.day}` : 'Start'}, ${date(session.date)}${session.observedAt ? `, ${session.observedAt}` : ''}, ${money(session.balance)} ${balanceLabel(session)}` });
      if (target) point.setAttribute('href', `#day-${session.day}`);
      const band = plotWidth / Math.max(1, sessions.length - 1);
      const left = Math.max(0, x(index) - band / 2);
      const right = Math.min(width, x(index) + band / 2);
      point.append(node('rect', { x: left, y: margin.top, width: right - left, height: plotHeight, fill: 'transparent' }));
      point.append(node('circle', { class: 'equity-point-dot', cx: x(index), cy: y(session.balance), r: 4, 'pointer-events': 'none' }));
      point.addEventListener('pointerenter', () => show(session, index));
      point.addEventListener('focus', () => show(session, index));
      point.addEventListener('pointerleave', () => { tooltip.hidden = true; });
      point.addEventListener('blur', () => { tooltip.hidden = true; });
      function open(event) {
        if (!target) return;
        event.preventDefault();
        tooltip.hidden = true;
        history.pushState(null, '', `#${target.id}`);
        const heading = target.querySelector('h3');
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
        target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      }
      point.addEventListener('click', open);
      point.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') open(event);
        const move = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: sessions.length - 1 }[event.key];
        if (move !== undefined) {
          event.preventDefault();
          const next = svg.querySelectorAll('.equity-point')[Math.max(0, Math.min(sessions.length - 1, move))];
          next.focus();
          next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      });
      svg.append(point);
      if (labelIndices.has(index)) svg.append(node('text', { x: x(index), y: height - 15, fill: '#9fb0cc', 'font-size': 12, 'text-anchor': index === 0 ? 'start' : index === sessions.length - 1 ? 'end' : 'middle', 'pointer-events': 'none' }, session.day ? `Day ${session.day}` : 'Start'));
    });
  }
  new ResizeObserver(render).observe(scroller);
  scroller.addEventListener('scroll', () => { tooltip.hidden = true; });
  render();
})();
