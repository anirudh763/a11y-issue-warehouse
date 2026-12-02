// Explorer for docs/data/issues.json (written by `python3 -m warehouse.export_site`).
// Public paths identify screens; the query string preserves the selected records and result page.
// Issue titles and labels are untrusted text from GitHub: they only ever reach the page
// through textContent or attribute setters, never as HTML.
'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const M = window.WarehouseModel;
  const nf = new Intl.NumberFormat('en-US');
  const PAGE = 25;
  const MANIFEST_PREVIEW = 200;
  const SVG = 'http://www.w3.org/2000/svg';
  const APP = 'Issue Warehouse';

  const SAMPLE_OPTIONS = [
    ['a11y', 'Accessibility', 'accessibility issue', 'accessibility issues'],
    ['comparison', 'Comparison sample', 'comparison issue', 'comparison issues'],
    ['excluded', 'Excluded keyword hits', 'excluded keyword hit', 'excluded keyword hits'],
    ['all', 'All issues', 'issue', 'issues'],
  ];
  const CATEGORIES = Object.entries(M.CATEGORY_NAMES);
  const SORTS = ['created', 'days', 'comments', 'repo', 'title', 'state'];
  const MULTI = ['app', 'category', 'state', 'year', 'label'];
  const COHORT_ROUTES = new Set(['explore', 'issue', 'manifest', 'taxonomy']);
  const MAX_Q = 200;
  let queryNotice = '';
  const SORT_OPTIONS = new Set([...document.querySelectorAll('#sort option')].map((o) => o.value));

  const ROUTES = {
    overview: { title: 'Overview', h1: 'h-overview' },
    explore: { title: 'Browse', h1: 'h-explore' },
    issue: { title: 'Issue detail', h1: 'd-title' },
    manifest: { title: 'Export', h1: 'h-manifest' },
    taxonomy: { title: 'Taxonomy', h1: 'h-taxonomy' },
    sql: { title: 'SQL', h1: 'h-sql' },
    methods: { title: 'Help', h1: 'h-methods' },
    notfound: { title: 'Page not found', h1: 'h-notfound' },
  };

  let data = null;
  let dataHash = null;
  let issues = [];
  let facetDefs = [];
  let appLabel = new Map(); // repo -> App column text: the repo name, or the owner where names clash
  let state = null;
  let view = [];
  let labelFind = '';
  let activeIssue = null;
  let route = null;
  let loadError = null;
  let earlySearchEdited = false;
  let earlySortEdited = false;

  // ---------- state <-> URL ----------
  function emptyState() {
    return { sample: 'a11y', q: '', sort: 'created', dir: 'desc', page: 1,
      app: new Set(), category: new Set(), state: new Set(), year: new Set(), label: new Set() };
  }

  function allowedValues(key) {
    const def = facetDefs.find((f) => f.key === key);
    return def ? def.allowed : new Set();
  }

  function readURL(search=location.search) {
    const p = new URLSearchParams(search);
    const s = emptyState();
    const sample = p.get('sample');
    if (SAMPLE_OPTIONS.some(([k]) => k === sample)) s.sample = sample;
    queryNotice = '';
    if ((p.get('q') || '').length > MAX_Q) queryNotice = 'Search exceeds 200 characters. It was shortened; review the search or reset the view.';
    s.q = (p.get('q') || '').slice(0, MAX_Q);
    if (p.has('sample') && !SAMPLE_OPTIONS.some(([k]) => k === sample)) queryNotice = 'Unknown sample. Showing the accessibility sample; choose a sample or reset the view.';
    for (const key of MULTI) {
      const ok = allowedValues(key);
      for (const v of p.getAll(key)) {
        if (ok.has(v)) s[key].add(v);
        else queryNotice = 'An unsupported filter was removed. Review the active filters or reset the view.';
      }
    }
    const [sort, dir] = (p.get('sort') || '').split(':');
    if (SORTS.includes(sort)) { s.sort = sort; s.dir = dir === 'asc' ? 'asc' : 'desc'; }
    const page = Number(p.get('page'));
    if (Number.isSafeInteger(page) && page > 0) s.page = page;
    return s;
  }

  function savedFilters(filters) {
    if(typeof filters!=='string'||filters.length>8192)throw Error('Saved filters exceed supported bounds.');
    const params=new URLSearchParams(filters.replace(/^\?/,''));if((params.get('q')||'').length>MAX_Q)throw Error('Saved search exceeds 200 characters. Import a shorter search; the original record was retained.');
    return queryOf(readURL(params), true, false);
  }

  function queryOf(s, withView = true, withPage = true) {
    const p = new URLSearchParams();
    if (s.sample !== 'a11y') p.set('sample', s.sample);
    for (const key of MULTI) for (const v of [...s[key]].sort()) p.append(key, v);
    if (s.q) p.set('q', s.q);
    if (withView && (s.sort !== 'created' || s.dir !== 'desc')) p.set('sort', `${s.sort}:${s.dir}`);
    if (withView && withPage && s.page > 1) p.set('page', String(s.page));
    return p.toString();
  }

  function writeURL(push) {
    if (!COHORT_ROUTES.has(route)) return;
    const qs = queryOf(state, true, route === 'explore' || route === 'issue');
    const url = location.pathname + (qs ? `?${qs}` : '');
    if (url === location.pathname + location.search + location.hash) return;
    history[push ? 'pushState' : 'replaceState'](null, '', url);
  }

  // ---------- data ----------
  function buildFacetDefs() {
    const years = [...new Set(issues.map((i) => i.year))].sort();
    const labels = new Set(issues.flatMap((i) => i.labels));
    const short = (full) => full.split('/')[1].toLowerCase();
    appLabel = new Map(data.repos.map((r) => [r.name,
      r.name.split('/')[data.repos.filter((o) => short(o.name) === short(r.name)).length > 1 ? 0 : 1]]));
    facetDefs = [
      { key: 'app', title: 'App', values: data.repos.map((r) => [r.name, r.name]).sort((a, b) => a[0].localeCompare(b[0], 'en', { sensitivity: 'base' })), get: (i) => [i.repo] },
      { key: 'category', title: 'Inclusion basis', values: CATEGORIES, get: (i) => i.cats },
      { key: 'state', title: 'State', values: [['open', 'Open'], ['closed', 'Closed']], get: (i) => [i.state] },
      // Year is filtered from the issues-over-time strip, not from a checkbox list.
      { key: 'year', title: 'Year opened', values: years.map((y) => [y, y]), get: (i) => [i.year], strip: true },
      { key: 'label', title: 'GitHub label', values: null, get: (i) => i.labels },
    ];
    for (const def of facetDefs) {
      def.allowed = new Set(def.values ? def.values.map(([k]) => k) : labels);
    }
  }

  // ---------- filtering ----------
  function matchesSearch(issue, q) {
    if (!q) return true;
    const num = /^#?(\d+)$/.exec(q.trim());
    if (num) return String(issue.number) === num[1] || issue.lower.includes(q.trim().toLowerCase());
    return q.toLowerCase().split(/\s+/).filter(Boolean).every((t) => issue.lower.includes(t));
  }

  function matches(issue, s, skip) {
    if (skip !== 'sample' && s.sample !== 'all' && issue.sample !== s.sample) return false;
    if (!matchesSearch(issue, s.q)) return false;
    for (const def of facetDefs) {
      if (def.key === skip) continue;
      const sel = s[def.key];
      if (!sel.size) continue;
      let hit = false;
      for (const v of def.get(issue)) if (sel.has(v)) { hit = true; break; }
      if (!hit) return false;
    }
    return true;
  }

  function compare(a, b) {
    const dir = state.dir === 'asc' ? 1 : -1;
    const k = state.sort;
    let x; let y;
    if (k === 'days') { x = a.days; y = b.days; }
    else if (k === 'comments') { x = a.comments; y = b.comments; }
    else if (k === 'repo') { x = a.repo.toLowerCase(); y = b.repo.toLowerCase(); }
    else if (k === 'title') { x = a.lower; y = b.lower; }
    else if (k === 'state') { x = a.state; y = b.state; }
    else { x = a.created; y = b.created; }
    if (x === null && y !== null) return 1; // open issues last when sorting by days
    if (y === null && x !== null) return -1;
    if (x < y) return -dir;
    if (x > y) return dir;
    return a.created < b.created ? 1 : a.created > b.created ? -1 : a.idx - b.idx;
  }

  // ---------- DOM helpers ----------
  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k in node && typeof v !== 'string') node[k] = v;
        else node.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const c of children) if (c !== null && c !== undefined) node.append(c);
    return node;
  }

  function svgEl(tag, attrs, text) {
    const node = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, String(v));
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function stateIcon(st) {
    const svg = svgEl('svg', { width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': 'true', focusable: 'false', class: `st-icon ${st}` });
    svg.append(svgEl('circle', { cx: 8, cy: 8, r: 6.25, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5 }));
    if (st === 'open') svg.append(svgEl('circle', { cx: 8, cy: 8, r: 2, fill: 'currentColor' }));
    else svg.append(svgEl('path', { d: 'M5 8.2 7.1 10.3 11 6.2', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6 }));
    return svg;
  }

  function stateText(issue) {
    if (issue.state === 'open') return 'Open';
    if (issue.reason === 'not_planned') return 'Closed, not planned';
    if (issue.reason === 'duplicate') return 'Closed, duplicate';
    return 'Closed';
  }

  const day = (iso) => (iso ? iso.slice(0, 10) : '');
  const fullTime = (iso) => (iso ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : '');

  // ---------- facets ----------
  function renderFacets() {
    const list = $('facet-list');
    const focusedId = document.activeElement && document.activeElement.id;
    const findCaret = $('label-find') ? $('label-find').selectionStart : null;
    if (facetScroll) facetScroll.disconnect();
    list.replaceChildren();

    // Sample: single choice.
    const sampleCounts = {};
    for (const i of issues) if (matches(i, state, 'sample')) sampleCounts[i.sample] = (sampleCounts[i.sample] || 0) + 1;
    sampleCounts.all = Object.values(sampleCounts).reduce((a, b) => a + b, 0);
    const fsS = el('fieldset', { class: 'facet', id: 'facet-sample' }, el('legend', { text: 'Sample' }));
    for (const [key, name] of SAMPLE_OPTIONS) {
      fsS.append(facetRow('radio', 'sample', key, name, sampleCounts[key] || 0, sampleCounts.all, state.sample === key));
    }
    list.append(fsS);

    for (const def of facetDefs) {
      if (def.strip) continue;
      const counts = new Map();
      let total = 0;
      for (const i of issues) {
        if (!matches(i, state, def.key)) continue;
        total += 1;
        for (const v of def.get(i)) counts.set(v, (counts.get(v) || 0) + 1);
      }
      const fs = el('fieldset', { class: 'facet', id: `facet-${def.key}` }, el('legend', { text: def.title }));
      const options = el('div', { class: 'facet-options' });
      if (['app', 'category', 'label'].includes(def.key)) {
        options.dataset.region = `${def.title} filter options, scroll for more`;
        if (facetScroll) facetScroll.observe(options); else markScroll(options);
      }
      let values = def.values;
      if (!values) { // labels: selected ones, then the most frequent matches for the find box
        const find = labelFind.trim().toLowerCase();
        const ranked = [...counts.entries()]
          .filter(([name]) => !state.label.has(name) && (!find || name.toLowerCase().includes(find)))
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
        values = [...[...state.label].sort().map((n) => [n, n]), ...ranked.map(([n]) => [n, n])];
        const findInput = el('input', { id: 'label-find', class: 'input', type: 'search', autocomplete: 'off', spellcheck: 'false', value: labelFind });
        fs.append(el('label', { for: 'label-find', class: 'find-label', text: 'Find a GitHub label' }), findInput);
        if (!values.length) options.append(el('p', { class: 'muted small', text: 'No label matches.' }));
      }
      for (const [key, name] of values) {
        const n = counts.get(key) || 0;
        // keep a row that has focus (e.g. just unchecked at 0) so focus is not dropped to <body>
        if (!n && !state[def.key].has(key) && def.key !== 'state' && facetId(def.key, key) !== focusedId) continue;
        options.append(facetRow('checkbox', def.key, key, name, n, total, state[def.key].has(key)));
      }
      fs.append(options);
      list.append(fs);
    }
    const active = MULTI.reduce((a, k) => a + state[k].size, 0) + (state.q ? 1 : 0);
    $('facet-summary').textContent = active ? `${active} active` : '';
    if (focusedId && $(focusedId) && list.contains($(focusedId))) {
      $(focusedId).focus();
      if (focusedId === 'label-find' && findCaret !== null) $(focusedId).setSelectionRange(findCaret, findCaret);
    }
  }

  // A list that scrolls inside the band becomes a named, focusable region; one that shows
  // every option is neither, so it is not a dead tab stop.
  function markScroll(list) {
    const scrolls = !facetScroll || list.scrollHeight > list.clientHeight + 1;
    for (const [attr, value] of [['role', 'region'], ['aria-label', list.dataset.region], ['tabindex', '0']]) {
      if (scrolls) list.setAttribute(attr, value); else list.removeAttribute(attr);
    }
  }
  const facetScroll = 'ResizeObserver' in window ? new ResizeObserver((entries) => entries.forEach((e) => markScroll(e.target))) : null;

  // One stable element id per facet value, so focus survives a re-render.
  const facetIds = new Map();
  function facetId(key, value) {
    const k = `${key}\u0000${value}`;
    if (!facetIds.has(k)) facetIds.set(k, `f-${key}-${facetIds.size}`);
    return facetIds.get(k);
  }

  function facetRow(type, key, value, name, count, total, checked) {
    const input = el('input', { type, id: facetId(key, value), name: `f-${key}`, value, checked });
    input.dataset.facet = key;
    const bar = el('span', { class: 'bar', 'aria-hidden': 'true' });
    bar.style.setProperty('--w', total ? `${Math.round((count / total) * 100)}%` : '0%');
    return el('div', { class: `facet-row${count ? '' : ' zero'}` },
      input,
      el('label', { for: input.id },
        el('span', { class: 'f-name', text: name, title: name }),
        el('span', { class: 'f-count', text: nf.format(count) }),
        bar));
  }

  // ---------- issues-over-time strip ----------
  // One button per year; its count is live for every other filter. A bar toggles the year
  // filter (aria-pressed), and the table alternative carries the same numbers.
  function renderTimeline() {
    const def = facetDefs.find((d) => d.key === 'year');
    const counts = new Map(def.values.map(([y]) => [y, 0]));
    for (const i of issues) if (matches(i, state, 'year')) counts.set(i.year, counts.get(i.year) + 1);
    const max = Math.max(1, ...counts.values());
    const host = $('timeline');
    const focusedYear = host.contains(document.activeElement) ? document.activeElement.dataset.year : null;
    const bars = el('ul', { class: 'tl-bars' });
    const tbody = $('timeline-table').tBodies[0];
    tbody.replaceChildren();
    for (const [year, n] of counts) {
      const on = state.year.has(year);
      const btn = el('button', { type: 'button', class: 'tl-bar', 'data-year': year, 'data-count': String(n), 'aria-pressed': on ? 'true' : 'false' },
        // Read as "2019: 214 issues"; CSS orders it count, bar, year on screen.
        el('span', { class: 'tl-y', text: year }),
        el('span', { class: 'sr-only', text: ': ' }),
        el('span', { class: 'tl-n', text: nf.format(n) }),
        el('span', { class: 'sr-only', text: n === 1 ? ' issue' : ' issues' }),
        el('span', { class: 'tl-col', 'aria-hidden': 'true' }, el('span', { class: 'tl-fill' })));
      btn.querySelector('.tl-fill').style.setProperty('--h', `${Math.round((n / max) * 100)}%`);
      bars.append(el('li', null, btn));
      tbody.append(el('tr', null, el('th', { scope: 'row', text: year }), el('td', { class: 'num', text: nf.format(n) }),
        el('td', { text: on ? 'Selected' : '' })));
    }
    host.replaceChildren(bars);
    if (focusedYear) host.querySelector(`button[data-year="${CSS.escape(focusedYear)}"]`).focus();
  }

  // ---------- results ----------
  function describeCount(n) {
    const opt = SAMPLE_OPTIONS.find(([k]) => k === state.sample);
    const filtered = MULTI.some((k) => state[k].size) || state.q;
    const verb = n === 1 ? 'matches' : 'match';
    return `${nf.format(n)} ${n === 1 ? opt[2] : opt[3]}${filtered ? ` ${verb} the filters` : ''}`;
  }

  function renderResults(resetPage) {
    view = issues.filter((i) => matches(i, state)).sort(compare);
    const pages = Math.max(1, Math.ceil(view.length / PAGE));
    state.page = resetPage ? 1 : Math.min(state.page, pages);
    const start = (state.page - 1) * PAGE;
    const end = Math.min(start + PAGE, view.length);
    const count = $('count');
    count.dataset.count = String(view.length);
    count.replaceChildren(el('strong', { text: describeCount(view.length) }),
      pages > 1 ? el('span', { class: 'muted', text: `, showing ${nf.format(start + 1)}–${nf.format(end)}` }) : '');
    const body = $('rows');
    body.replaceChildren();
    if (!view.length) {
      body.append(el('tr', { role: 'row' }, el('td', { role: 'cell', colspan: 7, class: 'empty' },
        'No issues match. ', el('button', { type: 'button', class: 'btn link', 'data-action': 'clear', text: 'Clear filters' }))));
    }
    for (const issue of view.slice(start, end)) body.append(row(issue));
    $('facets-done').textContent = `Show ${nf.format(view.length)} ${view.length === 1 ? 'result' : 'results'}`;
    $('page-status').parentElement.hidden = pages <= 1;
    $('page-status').textContent = `Page ${nf.format(state.page)} of ${nf.format(pages)}`;
    $('page-prev').disabled = state.page <= 1;
    $('page-next').disabled = state.page >= pages;
    for (const th of document.querySelectorAll('#table th[data-key]')) {
      const on = th.dataset.key === state.sort;
      if (on) th.setAttribute('aria-sort', state.dir === 'asc' ? 'ascending' : 'descending');
      else th.removeAttribute('aria-sort');
    }
    $('sort').value = SORT_OPTIONS.has(`${state.sort}:${state.dir}`) ? `${state.sort}:${state.dir}` : '';
    updateScrollHint();
  }

  // The hint is shown exactly when the table is wider than its region (it normally stacks
  // its rows instead of scrolling, so this is a fallback, never the plan).
  function updateScrollHint() {
    const wrap = document.querySelector('#results .table-wrap');
    $('scroll-hint').hidden = !(wrap.offsetWidth && wrap.scrollWidth > wrap.clientWidth + 1);
  }

  // Explicit table roles keep rows and cells announced as a table when the narrow
  // layout stacks them with CSS display changes. The .c-key labels are shown only in
  // that layout and are hidden from assistive technology, which reads the column header.
  const key = (text) => el('span', { class: 'c-key', 'aria-hidden': 'true', text });
  const cell = (attrs, ...kids) => el('td', { role: 'cell', ...attrs }, ...kids);
  function highlightedTitle(title) {
    const fragment = document.createDocumentFragment();
    const terms = [...new Set(state.q.toLowerCase().split(/\s+/).filter(Boolean))];
    const lower = title.toLowerCase();
    let pos = 0;
    while (pos < title.length) {
      const hits = terms.map(term => [lower.indexOf(term, pos), term.length]).filter(([at]) => at >= 0).sort((a,b) => a[0] - b[0] || b[1] - a[1]);
      if (!hits.length) { fragment.append(title.slice(pos)); break; }
      const [at, length] = hits[0];
      fragment.append(title.slice(pos, at), el('mark', { text: title.slice(at, at + length) }));
      pos = at + length;
    }
    return fragment;
  }

  const issueCount = (n) => `${nf.format(n)} ${Number(n) === 1 ? 'issue' : 'issues'}`;

  function row(issue) {
    const [, name] = issue.repo.split('/');
    const basis = [];
    if (issue.sample === 'comparison') basis.push('Comparison');
    if (issue.sources & 1) basis.push('Label match');
    if (issue.wordBits) basis.push('Keyword match');
    if (!basis.length) basis.push('Unmatched keyword hit');
    return el('tr', { role: 'row' },
      cell({ class: 'c-title' },
        el('div', { class: 'c-title-content' },
          el('a', {
            class: 'gh-link num-ref', href: issue.url, rel: 'noopener noreferrer',
            text: `#${issue.number}`, 'aria-label': `GitHub issue ${issue.repo} #${issue.number}`,
          }),
          el('a', { class: 'title-btn', href: issueURL(issue), 'data-route': 'issue', 'data-idx': String(issue.idx) },
            el('span', null, highlightedTitle(issue.title))))),
      cell({ class: 'c-app' }, el('span', { title: issue.repo, text: appLabel.get(issue.repo) || name })),
      cell({ class: `c-state ${issue.state}` }, stateIcon(issue.state), el('span', { text: issue.state === 'open' ? 'Open' : 'Closed' })),
      cell({ class: 'c-date' }, key('Opened'), el('time', { datetime: issue.created, text: day(issue.created) })),
      cell({ class: 'num' }, key('Days to close'), issue.days === null
        ? el('span', null, el('span', { 'aria-hidden': 'true', class: 'muted', text: '–' }), el('span', { class: 'sr-only', text: 'not closed' }))
        : el('span', { text: nf.format(Math.round(issue.days)) })),
      cell({ class: 'num' }, key('Comments'), el('span', { text: nf.format(issue.comments) })),
      cell({ class: 'c-evidence' }, key('Inclusion basis'), ...basis.map(text => el('span', { class: 'ev', text }))));
  }

  function renderChips() {
    const ul = $('chips');
    ul.replaceChildren();
    const add = (k, value, text) => {
      ul.append(el('li', null, el('button', {
        type: 'button', class: 'chip', 'data-key': k, 'data-value': value,
        'aria-label': `Remove filter ${text}`,
      }, el('span', { text }), el('span', { 'aria-hidden': 'true', class: 'x', text: '×' }))));
    };
    if (state.q) add('q', '', `Title: ${state.q}`);
    for (const def of facetDefs) {
      for (const v of [...state[def.key]].sort()) {
        const nm = def.values ? (def.values.find(([k]) => k === v) || [v, v])[1] : v;
        add(def.key, v, `${def.title}: ${nm}`);
      }
    }
    const any = ul.children.length > 0;
    $('clear').hidden = !any;
    ul.parentElement.classList.toggle('none', !any);
  }

  function render(resetPage = true) {
    // Below 1000px an open filter panel holds still on screen while chips above it come and go.
    const sheet = $('facets').open && matchMedia('(max-width:999px)').matches;
    const before = sheet ? $('facets').getBoundingClientRect().top : 0;
    renderFacets();
    renderTimeline();
    renderChips();
    renderResults(resetPage);
    if (sheet) scrollBy(0, $('facets').getBoundingClientRect().top - before);
    if (route === 'taxonomy') renderTaxonomy();
    syncCohortLinks();
    const notice = $('query-status');
    notice.hidden = !queryNotice;
    notice.textContent = queryNotice;
    if (route === 'manifest') renderManifest();
    if ($('q') !== document.activeElement) $('q').value = state.q;
    window.dispatchEvent(new Event('warehouse-change'));
  }

  function withQuery(path, query) {
    return query ? `${path}?${query}` : path;
  }

  function issueURL(issue, page = state.page) {
    return withQuery(window.WarehousePages.issuePath(issue.key), queryOf({ ...state, page }));
  }

  function syncCohortLinks() {
    for (const a of document.querySelectorAll('a[data-cohort]')) {
      a.href = withQuery(a.pathname, queryOf(state, true, a.dataset.route === 'explore'));
    }
  }

  function taxonomyURL(key, value) {
    const params = new URLSearchParams(queryOf(state, true, false));
    params.set(key, value);
    return withQuery('/workbench', params.toString());
  }

  function renderTaxonomy() {
    $('taxonomy-sample').value = state.sample;
    $('taxonomy-basis').replaceChildren(); $('taxonomy-labels').replaceChildren(); $('taxonomy-bars').replaceChildren();
    if (!window.WarehouseSQL.isVerified()) { $('taxonomy-status').textContent = 'Snapshot verification failed. Recheck the snapshot in SQL.'; return; }
    $('taxonomy-status').textContent = `${issueCount(view.length)} · ${M.describeFilter(state)}`;
    for (const [key, name] of CATEGORIES) {
      const count = view.filter(issue => issue.cats.has(key)).length;
      const fill = el('span', { class: 'taxonomy-fill' });
      fill.style.setProperty('--share', `${view.length ? count / view.length * 100 : 0}%`);
      $('taxonomy-bars').append(el('div', { class: 'taxonomy-bar', 'data-category': key, 'data-count': count }, el('span', { text: name }), el('strong', { text: nf.format(count) }), el('span', { class: 'taxonomy-track' }, fill)));
      $('taxonomy-basis').append(el('tr', { 'data-category': key, 'data-count': count }, el('th', { scope: 'row' }, el('a', { href: taxonomyURL('category', key), 'data-route': 'explore', text: name })), el('td', { text: nf.format(count) })));
    }
    const labels = new Map();
    for (const issue of view) for (const label of issue.labels) labels.set(label, (labels.get(label) || 0) + 1);
    for (const [label, count] of [...labels].sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
      $('taxonomy-labels').append(el('tr', null, el('th', { scope: 'row' }, el('a', { href: taxonomyURL('label', label), 'data-route': 'explore', text: label })), el('td', { text: nf.format(count) })));
    }
    if (!labels.size) $('taxonomy-labels').append(el('tr', null, el('td', { colspan: 2, text: 'No labels in the selected set.' })));
  }
  $('taxonomy-sample').addEventListener('change', () => {
    state.sample = $('taxonomy-sample').value;
    render();
    writeURL(true);
  });
  window.addEventListener('warehouse-trust', () => {
    if (!data || !state || loadError) return;
    if (route === 'manifest') renderManifest();
    if (route === 'taxonomy') renderTaxonomy();
  });

  // ---------- sample manifest ----------
  function currentManifest() {
    return M.buildManifest({ raw: data, issues: view, filter: state, query: queryOf(state, false),
      sha256: dataHash, generatedAt: new Date().toISOString().replace(/\.\d+Z$/, 'Z') });
  }

  function renderManifest() {
    const list = [...view].sort((a, b) => (a.repo < b.repo ? -1 : a.repo > b.repo ? 1 : a.number - b.number));
    $('manifest-count').textContent = nf.format(list.length);
    $('manifest-count').dataset.count = String(list.length);
    const apps = new Set(list.map((i) => i.repo)).size;
    $('manifest-apps').textContent = `${nf.format(apps)} ${apps === 1 ? 'app' : 'apps'}`;
    $('manifest-filter').textContent = M.describeFilter(state);
    $('manifest-status').textContent = list.length
      ? `${issueCount(list.length)} ready to download.`
      : 'No matching issues. Change filters.';
    const trusted = window.WarehouseSQL.isVerified();
    $('download-export').disabled = !list.length || !trusted;
    if (!trusted) $('manifest-status').textContent = 'Snapshot verification failed. Recheck the snapshot in SQL before exporting.';
    const body = $('manifest-rows');
    body.replaceChildren();
    if (!list.length) {
      body.append(el('tr', null, el('td', { colspan: 4, class: 'empty' }, 'No issues match the current filters. ',
        el('a', { href: $('d-back').href, 'data-route': 'explore', text: 'Change filters' }))));
    }
    for (const i of list.slice(0, MANIFEST_PREVIEW)) {
      body.append(el('tr', null,
        el('td', null, el('span', { class: 'id', text: i.id })),
        el('td', { text: i.state }),
        el('td', { text: M.inclusionBasis(i, data).join('; ') }),
        el('td', null, el('a', { class: 'gh-link', href: i.url, rel: 'noopener noreferrer', text: 'GitHub' }, el('span', { class: 'sr-only', text: ` issue ${i.id}` })))));
    }
    $('manifest-shown').textContent = list.length > MANIFEST_PREVIEW
      ? `(showing ${nf.format(MANIFEST_PREVIEW)} of ${nf.format(list.length)}; the download has all of them)` : '';
  }

  function download(kind) {
    const status = $('manifest-status');
    try {
      if (!window.WarehouseSQL.isVerified()) throw Error('Snapshot verification failed. Recheck the snapshot in SQL before exporting.');
      if (!view.length) throw Error('No matching records to export. Reset the view or change filters.');
      const m = currentManifest();
      const text = kind === 'csv' ? M.manifestCSV(m) : `${JSON.stringify(m, null, 2)}\n`;
      const blob = new Blob([text], { type: kind === 'csv' ? 'text/csv;charset=utf-8' : 'application/json' });
      const stamp = /^\d{4}-\d{2}-\d{2}$/.test(day(data.about.collected_at)) ? day(data.about.collected_at) : 'undated';
      const a = el('a', { href: URL.createObjectURL(blob), download: `warehouse-manifest-${stamp}-${Number(m.count)}.${kind}` });
      try { document.body.append(a); a.click(); }
      finally { a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
      status.textContent = `Downloaded ${a.download} (${issueCount(m.count)}).`;
    } catch {
      status.textContent = 'Download unavailable. Check snapshot verification, reset filters if empty, then retry the download.';
    }
  }

  // ---------- issue detail ----------
  function renderDetail(key) {
    const issue = issues.find(row => row.key === key);
    $('d-loading').hidden = Boolean(issue);
    $('d-loading').textContent = 'This issue is not in the published snapshot.';
    $('d-record').hidden = !issue;
    if (!issue) {
      $('d-title').textContent = 'Issue not found';
      $('d-ref').textContent = '';
      return;
    }
    const detailIndex = view.indexOf(issue);
    $('d-ref').textContent = `${issue.repo} #${issue.number}`;
    $('d-title').textContent = issue.title;
    const facts = $('d-facts');
    facts.replaceChildren();
    const fact = (k, ...v) => facts.append(el('div', null, el('dt', { text: k }), el('dd', null, ...v)));
    fact('State', el('span', { class: `c-state ${issue.state}` }, stateIcon(issue.state), el('span', { text: stateText(issue) })));
    fact('Opened', el('time', { datetime: issue.created, text: day(issue.created) }));
    fact('Closed', issue.closed ? el('time', { datetime: issue.closed, text: day(issue.closed) }) : 'Not closed');
    if (issue.days !== null) fact('Days to close', issue.days.toFixed(1));
    fact('Comments', nf.format(issue.comments));
    $('d-labels').replaceChildren(...(issue.labels.length ? issue.labels.map((l) => el('li', null, el('span', { class: 'label', text: l })))
      : [el('li', { class: 'muted', text: 'No labels' })]));
    const sampleName = SAMPLE_OPTIONS.find(([k]) => k === issue.sample)[1];
    const sources = data.sources.filter((_, b) => issue.sources & (1 << b));
    const words = data.words.filter((_, b) => issue.wordBits & (1 << b));
    const why = $('d-why');
    why.replaceChildren(
      el('li', null, el('strong', { text: 'Sample: ' }), sampleName),
      el('li', null, el('strong', { text: 'Returned by: ' }), sources.map((s) => `${s} query`).join(', ')),
      el('li', null, el('strong', { text: 'Search words in title or body: ' }), words.length ? words.join(', ') : 'none'));
    if (issue.sources & 1) {
      const lab = (data.repos.find((r) => r.name === issue.repo) || {}).a11y_label;
      if (lab) why.append(el('li', null, el('strong', { text: "App's accessibility label: " }), lab));
    }
    const link = $('d-link');
    link.href = issue.url;
    link.textContent = `Open #${issue.number} on GitHub`;
    const adjacent = [
      ['d-prev', detailIndex > 0 ? view[detailIndex - 1] : null],
      ['d-next', detailIndex < 0 ? null : view[detailIndex + 1]],
    ];
    for (const [id, target] of adjacent) {
      const button = $(id);
      button.hidden = !target;
      if (target) button.href = issueURL(target, Math.floor(view.indexOf(target) / PAGE) + 1);
      else button.removeAttribute('href');
    }
    $('d-live').textContent = detailIndex < 0 ? '' : `Issue ${nf.format(detailIndex + 1)} of ${nf.format(view.length)}: ${issue.title}`;
  }

  // ---------- chart ----------
  function renderLeakage() {
    const rows = data.leakage;
    const name = (s) => (s.startsWith('keyword') ? 'Keyword rule' : 'TF-IDF + logistic regression');
    const text = (s) => (s.endsWith('masked text') ? 'words masked' : 'words left in');
    document.querySelector('#leak-table tbody').replaceChildren(...rows.map((r) => el('tr', null,
      el('th', { scope: 'row', text: name(r.system) }), el('td', { text: text(r.system) }),
      el('td', { class: 'num', text: r.precision.toFixed(3) }), el('td', { class: 'num', text: r.recall.toFixed(3) }),
      el('td', { class: 'num', text: r.f1.toFixed(3) }), el('td', { text: `${r.f1_ci95_low.toFixed(3)} to ${r.f1_ci95_high.toFixed(3)}` }),
      el('td', { class: 'num', text: r.recall_on_label_only.toFixed(3) }))));
    const masked = rows.find((r) => r.system.startsWith('tfidf') && r.system.endsWith('masked text'));
    if (masked) {
      bind('leak-issues', nf.format(masked.issues));
      bind('leak-label-only', `${(masked.recall_on_label_only * 100).toFixed(1)}%`);
      bind('leak-label-only-n', nf.format(masked.label_only_positives));
    }
    drawChart();
  }

  function drawChart() {
    const host = $('chart');
    const rows = data.leakage;
    const W = Math.max(260, Math.min(720, host.clientWidth || 640));
    const left = 0; const right = 52; const barH = 18; const gap = 34; const top = 8;
    const groups = [['keyword', 'Keyword rule'], ['tfidf', 'TF-IDF + logistic regression']];
    const H = top + groups.length * (2 * (barH + gap)) + 26;
    const x = (v) => left + v * (W - left - right);
    const desc = rows.map((r) => `${r.system}: F1 ${r.f1.toFixed(3)}`).join('; ');
    const svg = svgEl('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-labelledby': 'chart-t chart-d', class: 'leak-svg' });
    svg.append(svgEl('title', { id: 'chart-t' }, 'F1 with search words left in and masked'), svgEl('desc', { id: 'chart-d' }, desc));
    const axisY = H - 22;
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      svg.append(svgEl('line', { x1: x(t), x2: x(t), y1: top, y2: axisY, class: 'grid' }));
      svg.append(svgEl('text', { x: x(t), y: axisY + 16, 'text-anchor': t === 0 ? 'start' : t === 1 ? 'end' : 'middle', class: 'tick' }, t.toFixed(2)));
    }
    let y = top;
    for (const [prefix, gname] of groups) {
      for (const variant of ['raw text', 'masked text']) {
        const r = rows.find((row) => row.system.startsWith(prefix) && row.system.endsWith(variant));
        if (!r) continue;
        const cls = variant === 'raw text' ? 'bar-raw' : 'bar-masked';
        svg.append(svgEl('text', { x: left, y: y + 13, class: 'row-label' }, `${gname}, ${variant === 'raw text' ? 'words left in' : 'words masked'}`));
        const by = y + 20;
        svg.append(svgEl('rect', { x: x(0), y: by, width: Math.max(0, x(r.f1) - x(0)), height: barH, class: cls }));
        if (r.f1_ci95_high > r.f1_ci95_low) {
          svg.append(svgEl('line', { x1: x(r.f1_ci95_low), x2: x(r.f1_ci95_high), y1: by + barH / 2, y2: by + barH / 2, class: 'ci' }));
        }
        svg.append(svgEl('text', { x: x(Math.max(r.f1, r.f1_ci95_high)) + 6, y: by + 13, class: 'value' }, r.f1.toFixed(3)));
        y += barH + gap;
      }
    }
    host.replaceChildren(svg);
  }

  function bind(name, value) {
    for (const node of document.querySelectorAll(`[data-bind="${name}"]`)) node.textContent = value;
  }

  function bindAbout() {
    bind('collected', day(data.about.collected_at));
    bind('collected-full', fullTime(data.about.collected_at));
    for (const t of document.querySelectorAll('time[data-bind="collected-full"]')) t.dateTime = data.about.collected_at;
    bind('snapshot-issues', nf.format(issues.length));
    bind('n-apps', nf.format(data.repos.length));
    const a11y = issues.filter((i) => i.sample === 'a11y');
    $('summary-candidates').textContent = nf.format(a11y.length);
    $('summary-apps').textContent = nf.format(new Set(a11y.map((i) => i.repo)).size);
    $('summary-all').textContent = nf.format(issues.length);
    const fenix = a11y.filter((i) => i.repo === 'mozilla-mobile/fenix').length;
    const pct = (a, b) => `${((100 * a) / b).toFixed(1)}%`;
    bind('fenix-share', `${nf.format(fenix)} of the ${nf.format(a11y.length)} accessibility-sample issues (${pct(fenix, a11y.length)})`);
    const fenixAll = issues.filter((i) => i.repo === 'mozilla-mobile/fenix').length;
    bind('fenix-all', `${nf.format(fenixAll)} of the ${nf.format(issues.length)} loaded issues (${pct(fenixAll, issues.length)})`);
    bind('n-a11y', nf.format(a11y.length));
    bind('n-comparison', nf.format(issues.filter((i) => i.sample === 'comparison').length));
    bind('labelled-apps', nf.format(data.repos.filter((r) => r.a11y_label).length));
    bind('excluded', nf.format(issues.filter((i) => i.sample === 'excluded').length));
    bind('excluded-hits', nf.format(issues.filter((i) => (i.sources & 2) && i.wordBits === 0).length));
    $('manifest-caveat').textContent = M.CAVEAT;
    const hash = $('manifest-hash');
    if (dataHash) { hash.textContent = dataHash; hash.dataset.hash = dataHash; }
    else hash.textContent = 'SHA-256 unavailable; use HTTPS or localhost.';
  }

  // ---------- routing ----------
  function focusHelp(section) {
    const target = $(section);
    const heading = target.querySelector('h2');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    target.scrollIntoView();
  }

  function showRoute(destination, focus) {
    const { screen: next, issue, section } = destination;
    const previous = route;
    const previousIssue = activeIssue;
    route = next;
    activeIssue = issue;
    for (const screen of document.querySelectorAll('main > [data-screen]')) screen.hidden = screen.dataset.screen !== next;
    const { title, h1 } = ROUTES[next];
    $('crumb-current').textContent = title;
    document.documentElement.dataset.route = next;
    for (const link of document.querySelectorAll('.nav a[data-route]')) {
      if (link.dataset.route === next) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (data && state && !loadError) {
      if (next === 'issue') renderDetail(issue);
      if (next === 'manifest') {
        if (previous !== next) $('export-preview').open = false;
        renderManifest();
      }
      if (next === 'explore') updateScrollHint();
      if (next === 'taxonomy') renderTaxonomy();
    }
    document.title = `${next === 'issue' ? $(h1).textContent : title} – ${APP}`;
    if (next === 'methods' && data && !loadError) drawChart();
    if (section) {
      focusHelp(section);
      return;
    }
    if (!focus || (next === previous && issue === previousIssue)) return;
    if (next === 'explore' && previousIssue) {
      const opener = [...$('rows').querySelectorAll('a[data-idx]')]
        .find(link => issues[Number(link.dataset.idx)]?.key === previousIssue);
      if (opener) {
        opener.focus();
        return;
      }
    }
    window.scrollTo(0, 0);
    $(h1).focus({ preventScroll: true });
  }

  function syncFromURL(forceFocus = false) {
    cancelPendingSearch();
    const destination = window.WarehousePages.parse();
    let paging = false;
    if (data && state && !loadError && COHORT_ROUTES.has(destination.screen)) {
      const previousNotice = queryNotice;
      const next = readURL();
      const retainsCohort = queryOf(next, true, false) === queryOf(state, true, false);
      if (retainsCohort && ['manifest', 'taxonomy'].includes(destination.screen)) next.page = state.page;
      if (queryOf(next) !== queryOf(state) || previousNotice !== queryNotice) {
        paging = retainsCohort && destination.screen === 'explore' && route === 'explore' && next.page !== state.page;
        state = next;
        $('q').value = state.q;
        render(false);
      }
    }
    showRoute(destination, true);
    if (state && !loadError) writeURL(false);
    if (paging && (document.activeElement === document.body || document.activeElement.disabled)) {
      $('rows').querySelector('.title-btn')?.focus();
    }
    if (forceFocus === true && !destination.section
      && !document.activeElement.closest('main > [data-screen]:not([hidden])')) {
      $(ROUTES[route].h1).focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }

  // ---------- menu sheet and theme ----------
  function wireShell() {
    const sheet = $('menu-sheet');
    let navigating = false;
    $('menu-btn').addEventListener('click', () => { navigating = false; sheet.showModal(); });
    $('menu-close').addEventListener('click', () => sheet.close());
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet) sheet.close();
    });
    // Native modal dialogs let Tab leave for the browser toolbar; wrap it inside the sheet.
    sheet.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const items = [...sheet.querySelectorAll('a[href], button:not([disabled]), summary')].filter(e=>e.getClientRects().length&&!e.closest('details:not([open]) > :not(summary)'));
      const first = items[0]; const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    sheet.addEventListener('close', () => {
      if (!navigating) $('menu-btn').focus();
      navigating = false;
    });
    const toggles = document.querySelectorAll('.theme-toggle');
    const paint = () => {
      const dark = document.documentElement.dataset.theme === 'dark';
      for (const t of toggles) { t.setAttribute('aria-pressed', dark ? 'true' : 'false'); t.textContent = dark ? 'Light theme' : 'Dark theme'; }
      document.querySelector('meta[name="theme-color"]').content = dark ? '#17152e' : '#fafafa';
    };
    for (const t of toggles) {
      t.addEventListener('click', () => {
        const dark = document.documentElement.dataset.theme !== 'dark';
        document.documentElement.dataset.theme = dark ? 'dark' : 'light';
        try { localStorage.setItem('issue_warehouse_theme_v1', dark ? 'dark' : 'light'); } catch { /* storage blocked: choice lasts for this page */ }
        paint();
      });
    }
    paint();
    document.addEventListener('click', (e) => {
      const link = e.target.closest('a[data-route][href]');
      if (!link || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (sheet.open) {
        navigating = true;
        sheet.close();
      }
      if (timer !== null) writeURL(false);
      cancelPendingSearch();
      window.WarehousePages.navigate(link.pathname + link.search);
    });
    $('skip').addEventListener('click', (e) => {
      e.preventDefault();
      $(ROUTES[route || 'overview'].h1).focus();
    });
    document.querySelector('.toc').addEventListener('click', (e) => {
      const link = e.target.closest('a[data-section]');
      if (!link || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      focusHelp(link.hash.slice(1));
    });
    window.addEventListener('warehouse-navigate', () => syncFromURL(true));
    window.addEventListener('hashchange', syncFromURL);
    window.addEventListener('popstate', syncFromURL);
  }

  // ---------- events ----------
  let timer = null;
  const cancelPendingSearch = () => { clearTimeout(timer); timer = null; };

  function wire() {
    // The query is committed to state and the results re-rendered at once, so a title clicked
    // right after typing belongs to the new results; only the URL write is debounced. Anything
    // that reads the URL (Copy link) flushes it first with writeURL(false).
    $('q').addEventListener('input', (e) => {
      queryNotice = e.target.value.length > MAX_Q ? 'Search exceeds 200 characters. Use a shorter search.' : '';
      state.q = e.target.value.slice(0, MAX_Q);
      render();
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        writeURL(false);
      }, 120);
    });
    $('facet-list').addEventListener('change', (e) => {
      const t = e.target;
      if (!t.dataset.facet) return;
      if (t.dataset.facet === 'sample') state.sample = t.value;
      else if (t.checked) state[t.dataset.facet].add(t.value);
      else state[t.dataset.facet].delete(t.value);
      render();
      if ($('facets').open && matchMedia('(max-width:999px)').matches) {
        const overflow = $('facets-done').getBoundingClientRect().bottom - innerHeight;
        if (overflow > 0) scrollBy(0, Math.ceil(overflow));
      }
      writeURL(true);
    });
    $('facet-list').addEventListener('input', (e) => {
      if (e.target.id !== 'label-find') return;
      labelFind = e.target.value.slice(0, 100);
      renderFacets();
    });
    $('timeline').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-year]');
      if (!b) return;
      const y = b.dataset.year;
      if (state.year.has(y)) state.year.delete(y); else state.year.add(y);
      render();
      writeURL(true);
    });
    $('chips').addEventListener('click', (e) => {
      const b = e.target.closest('button.chip');
      if (!b) return;
      const next = b.closest('li').nextElementSibling || b.closest('li').previousElementSibling;
      const nextKey = next ? [next.firstChild.dataset.key, next.firstChild.dataset.value] : null;
      if (b.dataset.key === 'q') { cancelPendingSearch(); state.q = ''; $('q').value = ''; }
      else state[b.dataset.key].delete(b.dataset.value);
      render();
      writeURL(true);
      const target = nextKey && document.querySelector(`#chips button[data-key="${CSS.escape(nextKey[0])}"][data-value="${CSS.escape(nextKey[1])}"]`);
      (target || $('q')).focus();
    });
    const clearAll = () => {
      queryNotice = '';
      cancelPendingSearch();
      for (const k of MULTI) state[k].clear();
      state.q = '';
      $('q').value = ''; // render() leaves a focused box alone, so reset it here
      render();
      writeURL(true);
      $('q').focus();
    };
    $('clear').addEventListener('click', clearAll);
    $('rows').addEventListener('click', (e) => {
      if (e.target.closest('button[data-action="clear"]')) clearAll();
    });
    function turnPage(step) {
      if (timer !== null) writeURL(false);
      cancelPendingSearch();
      state.page += step;
      renderResults(false);
      syncCohortLinks();
      writeURL(true);
      const start = $('rows').querySelector('.title-btn');
      start?.focus();
    }
    $('page-prev').addEventListener('click', () => turnPage(-1));
    $('page-next').addEventListener('click', () => turnPage(1));
    $('sort').addEventListener('change', (e) => {
      const [s, d] = e.target.value.split(':');
      state.sort = s; state.dir = d;
      renderResults(true);
      syncCohortLinks();
      writeURL(true);
    });
    document.querySelector('#table thead').addEventListener('click', (e) => {
      const th = e.target.closest('th[data-key]');
      if (!th) return;
      const k = th.dataset.key;
      if (state.sort === k) state.dir = state.dir === 'asc' ? 'desc' : 'asc';
      else { state.sort = k; state.dir = k === 'title' || k === 'repo' ? 'asc' : 'desc'; }
      renderResults(true);
      syncCohortLinks();
      writeURL(true);
    });
    // On phones the Sort menu covers every header sort, so the visually hidden headers are plain
    // text (aria-sort stays on the th); wider screens get the sort buttons back.
    const phone = matchMedia('(max-width:640px)');
    const headerMode = () => {
      for (const th of document.querySelectorAll('#table th[data-key]')) {
        const want = phone.matches ? 'span' : 'button';
        const cur = th.firstElementChild;
        if (cur.localName === want) continue;
        const hadFocus = document.activeElement === cur;
        cur.replaceWith(el(want, want === 'button' ? { type: 'button', text: cur.textContent } : { text: cur.textContent }));
        // A focused header button that turns into hidden text hands focus to the Sort menu, which offers the same sort.
        if (hadFocus) $('sort').focus();
      }
    };
    phone.addEventListener('change', headerMode);
    headerMode();
    // Below 1000px an opened filter panel moves to the top of the screen, so its options and the
    // Show results button under them are all in view.
    $('facets').addEventListener('toggle', () => {
      if ($('facets').open && matchMedia('(max-width:999px)').matches) $('facets').scrollIntoView({ block: 'start' });
    });
    $('facets-done').addEventListener('click', () => {
      $('facets').open = false;
      $('results').focus();
      $('results').scrollIntoView({ block: 'start' });
    });
    // Offline, the issue's GitHub link cannot open; say so while it is true.
    // A polite live region that stays in the page: its text changes, so the change is announced.
    const net = () => {
      $('d-offline').textContent = navigator.onLine ? '' : 'GitHub needs a connection.';
      if (navigator.onLine) $('d-link').removeAttribute('aria-describedby');
      else $('d-link').setAttribute('aria-describedby', 'd-offline');
    };
    addEventListener('online', net);
    addEventListener('offline', net);
    net();
    $('copy-link').addEventListener('click', async () => {
      const status = $('copy-status');
      try {
        writeURL(false);
        await navigator.clipboard.writeText(location.href);
        status.textContent = 'Link copied';
      } catch {
        status.textContent = 'Copy failed; copy the address bar instead';
      }
      setTimeout(() => { status.textContent = ''; }, 4000);
    });
    $('download-export').addEventListener('click', () => download($('export-format').value));
    if ('ResizeObserver' in window) {
      let last = 0;
      new ResizeObserver(() => {
        const w = $('chart').clientWidth;
        if (w && Math.abs(w - last) > 8) { last = w; drawChart(); }
      }).observe($('chart'));
      new ResizeObserver(() => { if (route === 'explore') updateScrollHint(); }).observe(document.querySelector('#results .table-wrap'));
    }
  }

  // A failed or malformed data file leaves a visible, announced message on every screen,
  // never a blank page, and the downloads stay disabled.
  function showSnapshotRecovery(message) {
    const restoreFocus=!!document.activeElement?.closest('#snapshot-error');$('snapshot-error')?.remove();
    const retry=el('button',{type:'button',class:'btn',text:'Retry loading snapshot'});retry.addEventListener('click',()=>start(true,retry));
    $('workspace').prepend(el('div',{id:'snapshot-error',class:'note',role:'alert','aria-label':'Snapshot unavailable'},el('p',{text:message}),retry));if(restoreFocus)retry.focus();
  }
  function showLoadError(reason) {
    loadError = reason;
    const msg = `Could not load data/issues.json (${reason}). Retry loading the snapshot.`;
    showSnapshotRecovery('The public snapshot could not be loaded. Reconnect and retry. Current work is retained.');
    $('d-loading').textContent = 'Issue data unavailable. Retry loading the snapshot.';
    $('d-loading').hidden = false;
    $('d-record').hidden = true;
    $('page-status').parentElement.hidden = true;
    for (const id of ['count', 'manifest-status']) {
      const node = $(id);
      node.classList.add('load-error');
      node.setAttribute('role', 'alert');
      node.textContent = msg;
    }
    $('rows').replaceChildren(el('tr', { role: 'row' }, el('td', { role: 'cell', colspan: 7, class: 'empty', text: 'No issues to show: the data file did not load.' })));
    $('manifest-rows').replaceChildren(el('tr', null, el('td', { colspan: 4, class: 'empty', text: 'No manifest: the data file did not load.' })));
    $('taxonomy-status').textContent = msg;
    $('taxonomy-status').setAttribute('role', 'alert');
    $('taxonomy-sample').disabled = true;
    $('chart').replaceChildren(el('p', { class: 'muted', text: 'Chart unavailable: the data file did not load.' }));
    for (const id of ['summary-candidates', 'summary-apps', 'summary-all', 'manifest-count', 'manifest-apps', 'manifest-filter', 'manifest-hash']) $(id).textContent = 'unavailable';
    bind('collected-full', 'unavailable');
    for (const id of ['q', 'sort', 'copy-link', 'download-export']) $(id).disabled = true;
    for (const id of ['sql-run', 'split-run']) $(id).disabled = true;
    $('sql-status').textContent = 'SQL is disabled because the issue snapshot could not be loaded.';
    document.documentElement.dataset.ready = 'error';
  }

  function checkShape(d) {
    const ok = d && Array.isArray(d.issues) && Array.isArray(d.fields) && Array.isArray(d.repos) &&
      Array.isArray(d.labels) && Array.isArray(d.samples) && Array.isArray(d.leakage) && d.about &&
      Array.isArray(d.words) && Array.isArray(d.sources) &&
      ['repo', 'number', 'title', 'state', 'created_at', 'sample', 'labels', 'sources', 'words'].every((f) => d.fields.includes(f));
    if (!ok) throw new Error('unexpected file format');
  }

  async function sha256Hex(buf) {
    if (!(window.crypto && crypto.subtle)) return null;
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function readBounded(response, maxBytes) {
    const reader = response.body.getReader();
    const chunks = []; let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw new Error(`file exceeds ${maxBytes.toLocaleString()} bytes`); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return bytes.buffer;
  }

  let loadingSnapshot=false,shellWired=false,domainWired=false;
  async function start(retry=false,opener=null) {
    if(loadingSnapshot)return;loadingSnapshot=true;const requestedFocus=opener&&document.activeElement===opener;if(opener)opener.disabled=true;$('snapshot-error')?.setAttribute('aria-busy','true');
    if(!shellWired){wireShell();shellWired=true;}
    showRoute(window.WarehousePages.parse(), false);
    try {
      const res = await fetch('/data/issues.json', { mode: 'same-origin', credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await readBounded(res, 10_000_000);
      data = JSON.parse(new TextDecoder('utf-8').decode(buf));
      checkShape(data);
      issues = M.decode(data);
      buildFacetDefs();
      try { dataHash = await sha256Hex(buf); } catch { dataHash = null; }
    } catch (err) {
      loadingSnapshot=false;showLoadError(err instanceof SyntaxError ? 'not valid JSON' : err.message || 'network error');
      return;
    }
    loadError = null;
    const restoreFocus = retry && requestedFocus && (document.activeElement === opener || document.activeElement === document.body);
    $('snapshot-error')?.remove();
    for (const id of ['q', 'sort', 'copy-link', 'taxonomy-sample']) $(id).disabled = false;
    state = readURL();
    if (earlySearchEdited) state.q = $('q').value.slice(0, MAX_Q);
    if (earlySortEdited && SORT_OPTIONS.has($('sort').value)) [state.sort, state.dir] = $('sort').value.split(':');
    earlySearchEdited = earlySortEdited = false;
    if (!domainWired) { wire(); domainWired = true; }
    bindAbout();
    renderLeakage();
    await window.WarehouseSQL.configure(data, dataHash, issues, { preserveInput: retry });
    if (!window.WarehouseSQL.isVerified()) showSnapshotRecovery('The snapshot could not be verified. Trusted SQL and exports are disabled. Retry loading the snapshot.');
    render(false);
    showRoute(window.WarehousePages.parse(), false);
    writeURL(false);
    loadingSnapshot = false;
    await overviewReady;
    document.documentElement.dataset.ready = 'true';
    if (restoreFocus && document.activeElement === document.body) $(ROUTES[route || 'overview'].h1)?.focus({ preventScroll: true });
    window.dispatchEvent(new Event('warehouse-ready'));
  }

  async function loadOverview() {
    try {
      const response = await fetch('/data/overview.json', { mode: 'same-origin', credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      const summary = JSON.parse(new TextDecoder().decode(await readBounded(response, 8192)));
      const groups = ['accessibility', 'comparison'];
      for (const group of groups) {
        const row = summary[group];
        const median = Number(row?.median_days);
        if (!Number.isFinite(median) || median < 0 || !Number.isSafeInteger(row.closed_issues) || row.closed_issues < 1) {
          throw Error('Invalid closure result');
        }
        $(`overview-${group}-median`).textContent = row.median_days;
        $(`overview-${group}-count`).textContent = `${nf.format(row.closed_issues)} closed issues`;
      }
      const medians = groups.map(group => Number(summary[group].median_days));
      const difference = medians[0] - medians[1];
      $('overview-finding').textContent = difference === 0 ? 'Both samples had the same median time to close'
        : `${difference > 0 ? 'Accessibility-sample' : 'Comparison-sample'} issues took longer to close`;
      $('overview-finding').hidden = false;
      $('overview-comparison').hidden = false;
      $('overview-status').textContent = '';
    } catch {
      $('overview-status').textContent = 'Closure results could not be loaded. Reload to try again.';
    }
  }

  window.WarehouseExplorer = {
    read() {
      return data && state && !loadError ? {
        schema: 1, source_sha256: dataHash, collected_at: data.about.collected_at,
        total_rows: issues.length, filtered_rows: view.length, filters: queryOf(state, true, false), schema_version: 1,
      } : null;
    },
    search(q) {
      if (!data || loadError) return [];
      const selection = emptyState();
      selection.q = q.slice(0, MAX_Q);
      return issues.filter(issue => matches(issue, selection));
    },
    normalizeFilters: savedFilters,
    restore(filters) {
      history.replaceState(null, '', withQuery(location.pathname, savedFilters(filters)));
      syncFromURL();
    },
    clear() {
      history.replaceState(null, '', location.pathname);
      syncFromURL();
    },
  };
  $('q').addEventListener('input', () => { if (!domainWired) earlySearchEdited = true; });
  $('sort').addEventListener('change', () => { if (!domainWired) earlySortEdited = true; });
  const overviewReady = loadOverview();
  start();
})();
