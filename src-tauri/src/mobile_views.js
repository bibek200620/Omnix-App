function mobileViews(icons) {
  const base = desktopViews(icons);
  const { escape, icon, button, go, tools, mark, avatar, profilePhoto, heading, badge, state, date } = base;
  const tabs = [['Home', '/dashboard', 'House'], ['Search', '/search', 'Search'], ['Inbox', '/notifications', 'Inbox'], ['More', '/more', 'Menu']];
  const destinations = [
    ['Decisions', '/decisions', 'BookOpen'], ['Tasks', '/tasks', 'ListTodo'],
    ['Initiatives', '/initiatives', 'Flag'], ['Discussions', '/conversations', 'MessagesSquare'],
    ['Sources', '/sources', 'FolderOpen'], ['Integrations', '/integrations', 'Plug'],
    ['Team', '/team', 'Users'], ['Analytics', '/analytics', 'ChartNoAxesColumn'],
  ];
  const labels = { ...base.labels, '/more': 'More' };
  const content = body => '<main class="content phone-body">' + body + '</main>';
  const card = rows => '<div class="card record-list">' + rows.join('') + '</div>';
  function row(title, description, graphic, action, accessory = '', extra = '') {
    if (!action) return `<div class="record-row mobile-static-row">${rowContents()}</div>`;
    return `<button type="button" class="record-row${extra ? ' ' + extra : ''}" data-action="${escape(action)}">${rowContents()}</button>`;
    function rowContents() {
      return `<span class="icon-bubble">${icon(graphic)}</span><span class="grow"><strong>${escape(title)}</strong>${description ? '<small>' + escape(description) + '</small>' : ''}</span>${accessory || (action ? icon('ChevronRight') : '')}`;
    }
  }

  function shell(view, body) {
    const top = tabs.some(([, path]) => path === view.path);
    const active = top ? view.path : '/more';
    const chat = view.path === '/chat';
    const title = chat ? view.thread ? 'Conversation' : 'New chat' : view.path === '/settings' ? 'Settings' : 'Records';
    const workspace = escape(view.workspace?.name || 'Workspaces');
    const mode = `<button type="button" class="plain phone-mode" data-action="mobile-mode" aria-haspopup="dialog" aria-label="Switch app mode, Omnix selected">${mark}<span>Omnix</span>${icon('ChevronDown')}</button>`;
    const context = top
      ? `<div class="phone-context"><button type="button" class="plain phone-workspace" data-action="switch" aria-haspopup="dialog" aria-label="Switch workspace: ${workspace}">${icon('FolderOpen')}<span class="workspace-name">${workspace}</span>${icon('ChevronDown')}</button></div>`
      : `<div class="phone-context phone-route">${button('Back', 'mobile-back', 'ChevronLeft', 'plain', true)}<span>${title}</span></div>`;
    const name = view.profile?.display_name || view.profile?.username || 'Omnix user';
    const photo = profilePhoto(view.profile?.avatar_url);
    const profile = `<button type="button" class="plain icon phone-profile" data-action="nav:/settings" aria-label="Edit profile">${avatar(name)}${photo ? `<img src="${escape(photo)}" alt="">` : ''}</button>`;
    const bar = chat ? '' : `<nav class="navtab" aria-label="Mobile navigation">${tabs.map(([name, path, graphic]) => go(name, path, graphic, '', false, active === path ? 'aria-current="page"' : '')).join('')}</nav>`;
    const update = view.appUpdate ? button('Update', 'app-update', 'Download', 'phone-update', false,
      'aria-label="App update available" aria-haspopup="dialog"') : '';
    return `<div class="phone"><header class="topbar">${mode}<div class="phone-trailing">${update}${profile}</div></header>${context}${view.offlineCache ? '<p class="offline-cache" role="status">Offline · Showing saved content</p>' : ''}<div class="viewport">${body}</div>${bar}</div>`;
  }

  function modeChoices() {
    return `<div class="menu-list">${[
      ['Omnix', 'Chat, search, and team workspaces', mark, 'close', true],
      ['Omux', 'Mac terminals and coding agents', icon('Terminal'), 'mobile-control', false],
    ].map(([name, description, graphic, action, selected]) =>
      `<button type="button" class="${selected ? 'selected' : 'plain'}" data-action="${action}" ${selected ? 'aria-current="true"' : ''}><span class="mode-mark" aria-hidden="true">${graphic}</span><span class="grow"><strong>${name}</strong><small>${description}</small></span>${selected ? icon('Check') : ''}</button>`
    ).join('')}</div>`;
  }

  function home(view) {
    const work = view.work.map(item => row(item.title, item.subtitle, item.icon, 'nav:' + item.route));
    return content(heading(view.workspace.name, 'Start a chat or pick up recent work.') +
      `<div class="card stack"><h3>Ask Omnix</h3>${go('New chat', '/chat', 'SquarePen', 'primary')}${go('Summarize release readiness', '/chat?starter=release', 'MessagesSquare', 'plain')}</div><h2>Continue working</h2>` +
      (work.length ? card(work) : '<p>No recent work yet.</p>'));
  }

  function more() {
    return content(heading('More', 'Workspace tools and app settings.') +
      card(destinations.map(([name, path, graphic]) => row(name, '', graphic, 'nav:' + path))) +
      card([row('Settings', 'Account and workspace settings', 'Settings', 'nav:/settings'),
        row('App updates', 'Check for updates and manage automatic downloads', 'Download', 'app-update'),
        row('Omux', 'Connect to Mac terminal sessions', 'Terminal', 'mobile-control')]));
  }

  function records(view, model) {
    const graphic = 'FileText';
    const action = model.action ? button('Create', 'create', 'Plus', 'primary', true) :
      view.path === '/github' ? button('Open GitHub', 'github-open', 'ExternalLink', 'plain', true) : '';
    const list = model.rows.map(item => {
      const index = model.statusIndex ?? 0;
      const metadata = item.cells.filter((cell, i) => i !== index && cell && cell !== '—').join(' · ');
      return row(item.title, metadata, graphic, item.route ? 'nav:' + item.route : item.action, badge(item.cells[index]));
    });
    return content(heading(labels[view.path], view.workspace.name + ' workspace', action) +
      tools(button(view.filter || 'Filter', 'filter', 'Filter'), button(view.sort || 'Sort', 'sort', 'SlidersHorizontal')) +
      (list.length ? card(list) : state('Search', model.empty || 'No matching records', 'Change the selected filter.',
        view.filter ? button('Clear filters', 'clear-filter') : '')));
  }

  function search(view) {
    return content(heading('Search', 'Find work in ' + view.workspace.name + '.') +
      `<div class="row"><div class="grow search-input">${icon('Search')}<input id="search" type="search" aria-label="Search workspace" placeholder="Search workspace" value="${escape(view.query)}"></div>${button('Filter', 'filter', 'Filter', '', true)}</div><div id="search-results" aria-live="polite"></div>`);
  }

  function searchResults(view, items, pending, error) {
    if (pending || error) return base.searchResults(view, items, pending, error);
    const pictures = { 'AI chat': 'MessagesSquare', Decision: 'BookOpen', Task: 'ListTodo', Source: 'FolderOpen', Discussion: 'MessagesSquare', Initiative: 'Flag' };
    return items.length ? card(items.map(item => row(item.title, item.label, pictures[item.label] || 'FileText', 'nav:' + item.route)))
      : state('Search', view.query ? 'No results' : 'Search this workspace', view.query ? 'Try another search or clear the type filter.' : '');
  }

  function inbox(view) {
    const choice = view.tab || 'All activity';
    const filters = [['All', 'All activity'], ['Unread', 'Unread'], ['Mentions', 'Mentions']];
    const segments = `<div class="segments" role="group" aria-label="Inbox filters">${filters.map(([text, key]) => button(text, 'tab:' + key, '', '', false, `aria-pressed="${choice === key}"`)).join('')}</div>`;
    const markAll = button(view.markReadPending ? 'Marking…' : 'Mark all read', 'mark-read', 'Check', 'plain', true, view.unread && !view.markReadPending ? '' : 'disabled');
    return content(heading('Inbox', 'Mentions and workspace activity.', markAll) +
      (view.appUpdate ? card([row(`Omnix ${view.appUpdate} is available`, 'App update', 'Download', 'app-update')]) : '') +
      card([row('Mac agent activity', 'See sessions that need input, finished, or failed', 'Terminal', 'mobile-control-inbox')]) +
      segments + (view.inbox.length ? card(view.inbox.map(item => row(item.title, item.subtitle || date(item.updated), item.action.startsWith('mention:') ? 'Bell' : 'ListTodo', item.action, item.unread ? badge('Unread') : '')))
        : state('Inbox', 'You’re caught up', 'New activity will appear here.')));
  }

  function discussions(view) {
    if (view.channel) {
      const messages = view.messages.map(message => `<article><strong>${escape(message.author_name || 'Workspace member')}</strong> <small>${date(message.created_at)}</small><p>${escape(message.content)}</p></article>`);
      return `<main class="phone-chat"><div class="content phone-body">${heading(view.channel.name, view.workspace.name)}<div class="stack">${messages.join('') || '<p>No messages yet.</p>'}</div></div>${base.composer(view, 'reply')}</main>`;
    }
    const filters = ['All', 'Unread'];
    const segments = `<div class="segments" role="group" aria-label="Discussion filters">${filters.map(label => button(label, 'tab:' + label, '', '', false, `aria-pressed="${(view.tab || 'All') === label}"`)).join('')}</div>`;
    const rows = view.channels.map(channel => row(channel.name, [channel.last_message_author_name, date(channel.last_message_at)].filter(value => value && value !== '—').join(' · ') || channel.purpose, 'FileText', 'nav:/conversations?id=' + encodeURIComponent(channel.id)));
    return content(heading('Discussions', view.workspace.name + ' workspace', button('Create', 'create', 'Plus', 'primary', true)) + segments +
      (rows.length ? card(rows) : state('MessagesSquare', 'No discussions yet', 'Start a conversation with your workspace.')));
  }

  return { ...base, labels, shell, modeChoices, home, more, records, search, searchResults, inbox, discussions };
}
