/* The public shell uses one path per screen, including shared issue links. */
'use strict';
(() => {
  const screens = {
    '/': 'overview', '/workbench': 'explore', '/export': 'manifest',
    '/taxonomy': 'taxonomy', '/sql': 'sql', '/help': 'methods', '/not-found': 'notfound',
  };
  const aliases = {
    '/index.html': '/', '/overview': '/', '/browse': '/workbench', '/explore': '/workbench',
    '/app': '/workbench', '/manifest': '/export', '/reports': '/export', '/methods': '/help',
    '/settings': '/help', '/login': '/help', '/signup': '/help', '/saved': '/help', '/profile': '/help',
  };
  const helpSections = new Set(['samples', 'about', 'leakage', 'pipeline', 'privacy', 'offline']);
  const browseParams = ['app', 'category', 'label', 'page', 'q', 'sample', 'scenario', 'sort', 'state', 'year'];
  const issuePattern = /^[a-z\d_.-]+\/[a-z\d_.-]+\/[1-9]\d*$/i;

  function issuePath(key) {
    return '/issue/' + key.split('/').map(encodeURIComponent).join('/');
  }

  function parse() {
    let path = location.pathname.replace(/\/+$/, '') || '/';
    const search = new URLSearchParams(location.search);
    let section = null;
    const hash = location.hash.slice(1);

    if (hash) {
      if (hash.startsWith('/')) {
        const [legacy, ...query] = hash.split('?');
        path = legacy.replace(/\/+$/, '') || '/';
        const hashSearch = new URLSearchParams(query.join('?'));
        for (const key of new Set(hashSearch.keys())) search.delete(key);
        for (const [key, value] of hashSearch) search.append(key, value);
        if (path === '/system' || path === '/app/system') path = '/help';
      } else if (helpSections.has(hash)) {
        path = '/help';
        section = hash;
      } else if (['explorer', 'results'].includes(hash)) {
        path = '/workbench';
      } else if (hash !== 'workspace') {
        path = '/not-found';
      }
    }

    path = path.replace(/^\/app(?=\/)/, '');
    const explicitOverview = path === '/overview' || path === '/index.html';
    path = aliases[path] || path;
    const legacyIssue = search.get('issue');
    search.delete('issue');
    if (!explicitOverview && (path === '/' || path === '/workbench') && legacyIssue && issuePattern.test(legacyIssue)) {
      path = issuePath(legacyIssue);
    } else if (!explicitOverview && path === '/' && browseParams.some(key => search.has(key))) {
      path = '/workbench';
    }

    let issue = null;
    if (path.startsWith('/issue/')) {
      try {
        const key = decodeURIComponent(path.slice('/issue/'.length));
        if (issuePattern.test(key)) issue = key;
      } catch { /* A malformed deep link falls through to the missing-page view. */ }
    }
    const screen = issue ? 'issue' : screens[path] || 'notfound';
    if (issue) path = issuePath(issue);
    else if (screen === 'notfound') path = '/not-found';

    if (!['explore', 'issue', 'manifest', 'taxonomy'].includes(screen)) {
      for (const key of new Set(search.keys())) search.delete(key);
    }
    if (!['explore', 'issue'].includes(screen)) search.delete('page');
    const query = search.toString();
    const url = path + (query ? '?' + query : '');
    if (url !== location.pathname + location.search + location.hash) history.replaceState(history.state, '', url);
    return { screen, issue, section };
  }

  function navigate(url) {
    if (url !== location.pathname + location.search + location.hash) history.pushState(null, '', url);
    window.dispatchEvent(new Event('warehouse-navigate'));
  }

  window.WarehousePages = { parse, navigate, issuePath };
})();
