/* Hermes Kanban read-only viewer front-end. */
(function () {
  'use strict';

  var POLL_MS = 5000;

  var STATUS = {
    triage: { label: 'Triage', glyph: '◇', order: 0 },
    todo: { label: 'Todo', glyph: '◻', order: 1 },
    scheduled: { label: 'Scheduled', glyph: '⏱', order: 2 },
    ready: { label: 'Ready', glyph: '▶', order: 3 },
    running: { label: 'Running', glyph: '●', order: 4 },
    blocked: { label: 'Blocked', glyph: '⊘', order: 5 },
    review: { label: 'Review', glyph: '◎', order: 6 },
    done: { label: 'Done', glyph: '✓', order: 7 },
    archived: { label: 'Archived', glyph: '▢', order: 8 }
  };
  var STATUS_ORDER = ['triage', 'todo', 'scheduled', 'ready', 'running', 'blocked', 'review', 'done'];
  var BOARD_STATUS_ORDER = STATUS_ORDER.concat(['archived']);
  var DEFAULT_STATUS_LIST = STATUS_ORDER;

  var VIEWS = [
    { id: 'overview', label: 'Overview', eyebrow: 'BOARD OVERVIEW', title: 'Overview' },
    { id: 'board', label: 'Board', eyebrow: 'WORKFLOW', title: 'Board' },
    { id: 'tickets', label: 'Tickets', eyebrow: 'DIRECTORY', title: 'Tickets' },
    { id: 'dependencies', label: 'Dependencies', eyebrow: 'GRAPH', title: 'Dependencies' },
    { id: 'agents', label: 'Agents', eyebrow: 'PROFILES', title: 'Agents' },
    { id: 'activity', label: 'Activity', eyebrow: 'TIMELINE', title: 'Activity' }
  ];

  var ICONS = {
    overview: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="1.4"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.4"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.4"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.4"/></svg>',
    board: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"><rect x="3.5" y="4" width="4.8" height="16" rx="1.2"/><rect x="9.6" y="4" width="4.8" height="11" rx="1.2"/><rect x="15.7" y="4" width="4.8" height="7" rx="1.2"/></svg>',
    tickets: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"><path d="M8 6.5h12M8 12h12M8 17.5h12"/><circle cx="4.2" cy="6.5" r="0.9" fill="currentColor" stroke="none"/><circle cx="4.2" cy="12" r="0.9" fill="currentColor" stroke="none"/><circle cx="4.2" cy="17.5" r="0.9" fill="currentColor" stroke="none"/></svg>',
    dependencies: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"><circle cx="5" cy="6" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="M7 6h10M6 7.8l5 8.3M18 7.8l-5 8.3"/></svg>',
    agents: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"><circle cx="12" cy="8" r="3.4"/><path d="M5 20c.7-3.5 3.4-5.5 7-5.5s6.3 2 7 5.5"/></svg>',
    activity: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l2.2-6 4.2 12 2.4-6H21"/></svg>',
    search: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="10.8" cy="10.8" r="5.8"/><path d="M15.2 15.2L20 20"/></svg>',
    lock: '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>'
  };

  var els = {
    nav: document.getElementById('nav'),
    view: document.getElementById('view'),
    drawerRoot: document.getElementById('drawer-root'),
    banner: document.getElementById('banner'),
    viewEyebrow: document.getElementById('view-eyebrow'),
    viewTitle: document.getElementById('view-title'),
    liveDot: document.getElementById('live-dot'),
    updatedLabel: document.getElementById('updated-label'),
    updateLine: document.getElementById('update-line'),
    connDot: document.getElementById('conn-dot'),
    connText: document.getElementById('conn-text'),
    dbLine: document.getElementById('db-line'),
    sqliteVersion: document.getElementById('sqlite-version')
  };

  var state = {
    data: null,
    loading: true,
    error: null,
    pollError: null,
    view: 'overview',
    taskId: null,
    detail: null,
    detailRaw: null,
    detailLoading: false,
    detailError: null,
    tickets: { q: '', status: 'all', assignee: 'all', sort: 'updated' },
    activityKind: 'all',
    fingerprint: null,
    lastUpdated: null,
    fetching: false
  };

  // ---------- utilities ----------
  function esc(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function toNumber(value) {
    var n = Number(value);
    return isFinite(n) ? n : 0;
  }

  function epochSeconds(value) {
    var n = toNumber(value);
    if (Math.abs(n) > 1e12) n = n / 1000;
    return n;
  }

  function capitalize(text) {
    text = String(text || '');
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
  }

  function truncate(text, max) {
    text = String(text === null || text === undefined ? '' : text);
    if (text.length <= max) return text;
    return text.slice(0, Math.max(0, max - 1)).replace(/\s+$/, '') + '…';
  }

  function splitTitleLines(text, max) {
    var t = String(text === null || text === undefined ? '' : text).trim();
    if (t.length <= max) return [t, ''];
    var cut = t.slice(0, max);
    var idx = cut.lastIndexOf(' ');
    if (idx < Math.floor(max * 0.55)) idx = max;
    var first = t.slice(0, idx).trim();
    var rest = t.slice(idx).trim();
    return [first, truncate(rest, max)];
  }

  function fmtTime(sec) {
    if (!sec) return '—';
    var d = new Date(epochSeconds(sec) * 1000);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString(undefined, {
      month: 'short', day: 'numeric', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  }

  function timeOnly(sec) {
    if (!sec) return '—';
    var d = new Date(epochSeconds(sec) * 1000);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  function relTime(sec) {
    if (!sec) return '—';
    var now = Date.now() / 1000;
    var ts = epochSeconds(sec);
    var diff = now - ts;
    var future = diff < -10;
    var span = Math.abs(diff);
    var out;
    if (span < 15) return future ? 'in a few seconds' : 'just now';
    if (span < 60) out = Math.round(span) + 's';
    else if (span < 3600) out = Math.round(span / 60) + 'm';
    else if (span < 86400) out = Math.round(span / 3600) + 'h';
    else if (span < 7 * 86400) out = Math.round(span / 86400) + 'd';
    else {
      var d = new Date(ts * 1000);
      out = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      return future ? out : out;
    }
    return future ? 'in ' + out : out + ' ago';
  }

  function fmtDuration(seconds) {
    var s = Math.max(0, Math.round(toNumber(seconds)));
    if (s < 60) return s + 's';
    if (s < 3600) {
      var m = Math.floor(s / 60);
      var sec = s % 60;
      return m + 'm' + (sec ? ' ' + sec + 's' : '');
    }
    if (s < 86400) {
      var h = Math.floor(s / 3600);
      var mm = Math.floor((s % 3600) / 60);
      return h + 'h' + (mm ? ' ' + mm + 'm' : '');
    }
    var d = Math.floor(s / 86400);
    var hh = Math.floor((s % 86400) / 3600);
    return d + 'd' + (hh ? ' ' + hh + 'h' : '');
  }

  function fmtSize(bytes) {
    var n = toNumber(bytes);
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function safeSlug(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'unknown';
  }

  function statusInfo(key) {
    var k = String(key || '');
    if (STATUS[k]) return STATUS[k];
    return { label: capitalize(k.replace(/_/g, ' ')), glyph: '·', order: 99 };
  }

  function statusPill(status) {
    var info = statusInfo(status);
    return '<span class="status-pill st-' + safeSlug(status) + '"><span class="st-glyph" aria-hidden="true">' +
      esc(info.glyph) + '</span>' + esc(info.label) + '</span>';
  }

  function initialOf(name) {
    var s = String(name || '').trim();
    if (!s || s === '__unassigned__') return '–';
    return s.charAt(0).toUpperCase();
  }

  function agentChip(name) {
    var label = String(name || '').trim();
    if (!label) {
      return '<span class="agent is-unassigned"><span class="agent-mark" aria-hidden="true">–</span><span class="agent-name">Unassigned</span></span>';
    }
    return '<span class="agent"><span class="agent-mark" aria-hidden="true">' + esc(initialOf(label)) +
      '</span><span class="agent-name">' + esc(label) + '</span></span>';
  }

  function priorityChip(p) {
    var n = toNumber(p);
    if (n <= 0) return '';
    return '<span class="card-prio">P' + esc(n) + '</span>';
  }

  function optionTag(value, label, current) {
    return '<option value="' + esc(value) + '"' + (value === current ? ' selected' : '') + '>' + esc(label) + '</option>';
  }

  function plural(n, one, many) {
    return n + ' ' + (n === 1 ? one : (many || one + 's'));
  }

  function activityTime(t) {
    return toNumber(t && (t.last_activity_at || t.completed_at || t.started_at || t.created_at));
  }

  function byIdMap(tasks) {
    var map = {};
    (tasks || []).forEach(function (t) { map[t.id] = t; });
    return map;
  }

  function compareQueue(a, b) {
    var pa = toNumber(a.priority), pb = toNumber(b.priority);
    if (pb !== pa) return pb - pa;
    var ca = toNumber(a.created_at), cb = toNumber(b.created_at);
    if (ca !== cb) return ca - cb;
    return String(a.id).localeCompare(String(b.id));
  }

  function sortTasks(tasks, mode) {
    var out = tasks.slice();
    if (mode === 'oldest') {
      out.sort(function (a, b) { return toNumber(a.created_at) - toNumber(b.created_at); });
    } else if (mode === 'priority') {
      out.sort(function (a, b) {
        return toNumber(b.priority) - toNumber(a.priority) || toNumber(b.created_at) - toNumber(a.created_at);
      });
    } else if (mode === 'newest') {
      out.sort(function (a, b) { return toNumber(b.created_at) - toNumber(a.created_at); });
    } else {
      out.sort(function (a, b) { return activityTime(b) - activityTime(a); });
    }
    return out;
  }

  // ---------- markdown ----------
  function inlineMd(text) {
    var codes = [];
    var s = esc(text);
    s = s.replace(/`([^`]+)`/g, function (_m, code) {
      var idx = codes.length;
      codes.push('<code>' + code + '</code>');
      return '\u0000C' + idx + '\u0000';
    });
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, function (_m, label, url) {
      return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/\u0000C(\d+)\u0000/g, function (_m, idx) {
      return codes[Number(idx)] || '';
    });
    return s;
  }

  function mdToHtml(source) {
    var src = String(source === null || source === undefined ? '' : source).replace(/\r\n/g, '\n');
    if (!src.trim()) return '';
    var lines = src.split('\n');
    var out = [];
    var i = 0;
    var para = [];

    function flushPara() {
      if (!para.length) return;
      out.push('<p>' + inlineMd(para.join(' ')) + '</p>');
      para = [];
    }

    while (i < lines.length) {
      var line = lines[i];

      if (/^\s*```/.test(line)) {
        flushPara();
        var code = [];
        i += 1;
        while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
          code.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        out.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>');
        continue;
      }

      if (!line.trim()) {
        flushPara();
        i += 1;
        continue;
      }

      var heading = line.match(/^(#{1,6})\s+(.*)$/);
      if (heading) {
        flushPara();
        var level = Math.min(4, heading[1].length + 1);
        out.push('<h' + level + '>' + inlineMd(heading[2].trim()) + '</h' + level + '>');
        i += 1;
        continue;
      }

      if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) {
        flushPara();
        out.push('<hr>');
        i += 1;
        continue;
      }

      if (/^\s*>\s?/.test(line)) {
        flushPara();
        var quote = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          quote.push(lines[i].replace(/^\s*>\s?/, ''));
          i += 1;
        }
        out.push('<blockquote>' + mdToHtml(quote.join('\n')) + '</blockquote>');
        continue;
      }

      var listMatch = line.match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
      if (listMatch) {
        flushPara();
        var ordered = /^\d/.test(listMatch[1]);
        var items = [];
        while (i < lines.length) {
          var m = lines[i].match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
          if (!m) break;
          var itemText = m[2];
          var check = null;
          var cm = itemText.match(/^\[([ xX])\]\s+(.*)$/);
          if (cm) {
            check = cm[1].toLowerCase() === 'x';
            itemText = cm[2];
          }
          items.push({ text: itemText, check: check });
          i += 1;
        }
        var hasCheck = items.some(function (it) { return it.check !== null; });
        var orderedMixed = ordered && !hasCheck;
        var tag = orderedMixed ? 'ol' : 'ul';
        out.push('<' + tag + (hasCheck ? ' class="checklist"' : '') + '>' + items.map(function (it) {
          if (it.check === null) return '<li>' + inlineMd(it.text) + '</li>';
          return '<li class="task-item"><span class="task-check" aria-hidden="true">' +
            (it.check ? '☑' : '☐') + '</span><span>' + inlineMd(it.text) + '</span></li>';
        }).join('') + '</' + tag + '>');
        continue;
      }

      para.push(line.trim());
      i += 1;
    }
    flushPara();
    return out.join('');
  }

  // ---------- event helpers ----------
  var KIND_LABELS = {
    created: 'Created', claimed: 'Claimed', completed: 'Completed', blocked: 'Blocked',
    commented: 'Commented', linked: 'Linked', unlinked: 'Unlinked', reclaimed: 'Reclaimed',
    review_requested: 'Review requested', scheduled: 'Scheduled', attached: 'Attached',
    attachment_removed: 'Attachment removed', archived: 'Archived', edited: 'Edited',
    promoted_manual: 'Promoted manually', reprioritized: 'Reprioritized',
    claim_rejected: 'Claim rejected', status_changed: 'Status changed'
  };

  var KIND_GLYPHS = {
    created: '+', claimed: '●', completed: '✓', blocked: '⊘', commented: '“',
    linked: '↳', unlinked: '↺', reclaimed: '↺', review_requested: '◎',
    scheduled: '◷', attached: '⇧', archived: '▢', claim_rejected: '!'
  };

  function prettyKind(kind) {
    var k = String(kind || '');
    if (KIND_LABELS[k]) return KIND_LABELS[k];
    return capitalize(k.replace(/_/g, ' ')) || 'Event';
  }

  function kindGlyph(kind) {
    return KIND_GLYPHS[String(kind || '')] || '·';
  }

  function payloadSummary(payload) {
    if (payload === null || payload === undefined || payload === '') return '';
    if (typeof payload === 'string') return truncate(payload.replace(/\s+/g, ' '), 170);
    if (Array.isArray(payload)) return truncate(JSON.stringify(payload), 170);
    if (typeof payload !== 'object') return truncate(String(payload), 170);
    var parts = [];
    if (payload.from !== undefined || payload.to !== undefined) {
      parts.push((payload.from || '?') + ' → ' + (payload.to || '?'));
    }
    if (payload.kind) parts.push(String(payload.kind).replace(/_/g, ' '));
    if (payload.reason) parts.push(String(payload.reason));
    if (payload.error) parts.push(String(payload.error));
    if (payload.summary) parts.push(String(payload.summary));
    if (payload.parent) parts.push('parent ' + payload.parent);
    else if (payload.child) parts.push('child ' + payload.child);
    if (payload.author) parts.push('by ' + payload.author);
    if (payload.reviewer && payload.reviewer !== 'reviewer') parts.push('reviewer ' + payload.reviewer);
    if (payload.assignee) parts.push('assignee ' + payload.assignee);
    if (payload.filename) parts.push(String(payload.filename));
    if (payload.profile) parts.push(String(payload.profile));
    if (payload.scheduled_until) parts.push('until ' + fmtTime(payload.scheduled_until));
    if (!parts.length) {
      Object.keys(payload).some(function (key) {
        if (key === 'title' || key === 'size' || key === 'reviewer') return false;
        var val = payload[key];
        if (val !== null && typeof val !== 'object') {
          parts.push(key + ' ' + val);
          return parts.length >= 4;
        }
        return false;
      });
    }
    return truncate(parts.join(' · '), 170);
  }

  function eventRow(e, mode) {
    mode = mode || 'compact';
    var payload = payloadSummary(e.payload);
    var showTask = mode !== 'drawer';
    var timeText = mode === 'compact' ? relTime(e.created_at) : timeOnly(e.created_at);
    var line = '<span class="event-kind">' + esc(prettyKind(e.kind)) + '</span>';
    if (showTask) {
      line += '<span class="event-task" data-task="' + esc(e.task_id) + '">' + esc(e.task_id) + '</span>';
      if (e.task_title) line += '<span class="event-title" title="' + esc(e.task_title) + '">' + esc(e.task_title) + '</span>';
    }
    return '<div class="event-row">' +
      '<span class="event-mark" aria-hidden="true">' + esc(kindGlyph(e.kind)) + '</span>' +
      '<div class="event-main"><div class="event-line">' + line + '</div>' +
      (payload ? '<div class="event-payload">' + esc(payload) + '</div>' : '') +
      '</div>' +
      '<time class="event-time" title="' + esc(fmtTime(e.created_at)) + '">' + esc(timeText) + '</time>' +
      '</div>';
  }

  // ---------- small components ----------
  function panel(title, meta, bodyHtml, linkHtml) {
    return '<section class="panel">' +
      '<div class="panel-head"><div class="panel-title">' + esc(title) + '</div>' +
      '<div class="panel-meta">' + (meta ? '<span>' + esc(meta) + '</span>' : '') + (linkHtml || '') + '</div></div>' +
      bodyHtml + '</section>';
  }

  function compactEmpty(title, text, extraHtml) {
    return '<div class="empty-state compact">' +
      '<div class="empty-art" aria-hidden="true">' +
      '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="6" rx="1"/></svg>' +
      '</div><h2>' + esc(title) + '</h2><p>' + esc(text) + '</p>' + (extraHtml || '') + '</div>';
  }

  function createCommandHtml(command) {
    return '<pre class="empty-cmd"><code>' + esc(command) + '</code></pre>';
  }

  function errorState(title, message, extraHtml) {
    return '<div class="empty-state error-state">' +
      '<div class="empty-art" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M12 4.5L21 20H3L12 4.5z"/><path d="M12 10v4.5M12 17v.4"/></svg></div>' +
      '<p class="eyebrow">CANNOT READ BOARD</p>' +
      '<h2>' + esc(title) + '</h2><p>' + esc(message) + '</p>' + (extraHtml || '') +
      '<button class="btn" type="button" data-action="retry">Retry connection</button>' +
      '</div>';
  }

  // ---------- header / navigation / indicators ----------
  function viewDef(id) {
    for (var i = 0; i < VIEWS.length; i++) if (VIEWS[i].id === id) return VIEWS[i];
    return VIEWS[0];
  }

  function renderNav() {
    var counts = state.data && state.data.counts ? state.data.counts : null;
    var html = VIEWS.map(function (v) {
      var badge = '';
      if (v.id === 'tickets' && counts) badge = '<span class="nav-count">' + esc(counts.total) + '</span>';
      return '<a class="nav-item' + (state.view === v.id ? ' is-active' : '') + '" href="#/' + v.id + '"' +
        (state.view === v.id ? ' aria-current="page"' : '') + '>' +
        ICONS[v.id] + '<span>' + esc(v.label) + '</span>' + badge + '</a>';
    }).join('');
    els.nav.innerHTML = html;
  }

  function renderHeader() {
    var v = viewDef(state.view);
    els.viewEyebrow.textContent = v.eyebrow;
    els.viewTitle.textContent = v.title;
  }

  function ensureActiveNavVisible() {
    if (window.innerWidth > 880) return;
    var active = els.nav.querySelector('.is-active');
    if (active && typeof active.scrollIntoView === 'function') {
      active.scrollIntoView({ inline: 'center', block: 'nearest' });
    }
  }

  function renderIndicators() {
    var hasData = !!state.data;
    var failing = !!(state.error && !hasData) || !!state.pollError;
    if (!hasData && !state.error) {
      els.connDot.className = 'conn-dot';
      els.connText.textContent = 'Connecting…';
      els.liveDot.className = 'live-dot is-idle';
      els.updatedLabel.textContent = 'Connecting…';
    } else if (failing) {
      els.connDot.className = 'conn-dot is-error';
      els.connText.textContent = hasData ? 'Connection lost — retrying' : 'Connection failed';
      els.liveDot.className = 'live-dot is-error';
      els.updatedLabel.textContent = hasData ? 'Reconnecting…' : 'Offline';
    } else {
      els.connDot.className = 'conn-dot is-live';
      els.connText.textContent = 'Connected · live';
      els.liveDot.className = 'live-dot';
      els.updatedLabel.textContent = state.lastUpdated ? 'Updated ' + timeOnly(Math.floor(state.lastUpdated / 1000)) : 'Live';
    }
    if (state.data) {
      var meta = state.data.meta || {};
      els.dbLine.textContent = meta.db_path || '';
      els.sqliteVersion.textContent = meta.sqlite_version ? '· ' + meta.sqlite_version : '';
      els.dbLine.title = meta.db_path || '';
      els.updateLine.title = 'Read-only snapshot · polling every ' + (POLL_MS / 1000) + ' seconds';
    } else {
      els.dbLine.textContent = 'Waiting for board…';
      els.sqliteVersion.textContent = '';
    }
  }

  function renderBanner() {
    if (state.pollError && state.data) {
      els.banner.innerHTML = '<div class="banner" role="status"><span>Refresh failed: ' + esc(state.pollError) +
        '. Showing the last snapshot from ' + esc(state.lastUpdated ? timeOnly(Math.floor(state.lastUpdated / 1000)) : 'earlier') +
        '.</span><button class="panel-link" type="button" data-action="retry">Retry now</button></div>';
    } else {
      els.banner.innerHTML = '';
    }
  }

  // ---------- overview ----------
  function statCard(label, value, sub, attention) {
    return '<div class="stat' + (attention ? ' is-attention' : '') + '">' +
      '<div class="stat-label">' + esc(label) + '</div>' +
      '<div class="stat-value">' + esc(value) + '</div>' +
      '<div class="stat-sub">' + esc(sub) + '</div></div>';
  }

  function activeRunRow(run) {
    var t = null;
    if (state.data) {
      for (var i = 0; i < state.data.tasks.length; i++) if (state.data.tasks[i].id === run.task_id) { t = state.data.tasks[i]; break; }
    }
    var title = t ? t.title : (run.task_title || run.task_id);
    return '<div class="run-row" data-task="' + esc(run.task_id) + '" tabindex="0" role="button">' +
      '<span class="run-dot" aria-hidden="true"></span>' +
      '<div class="run-main"><div class="run-title">' + esc(title) + '</div>' +
      '<div class="run-sub"><span class="run-profile">' + esc(run.profile || 'unassigned') + '</span>' +
      '<span class="sep"></span><span class="live-elapsed" data-run-id="' + esc(String(run.id)) + '"></span>' +
      '<span class="sep"></span><span class="live-heartbeat" data-run-id="' + esc(String(run.id)) + '"></span></div></div>' +
      '<span class="run-id">' + esc(run.task_id) + '</span></div>';
  }

  function nextUpRow(t) {
    return '<div class="run-row" data-task="' + esc(t.id) + '" tabindex="0" role="button">' +
      '<span class="run-dot is-idle" aria-hidden="true"></span>' +
      '<div class="run-main"><div class="run-title">' + esc(t.title) + '</div>' +
      '<div class="run-sub"><span class="run-profile">' + esc(t.assignee || 'unassigned') + '</span>' +
      '<span class="sep"></span><span>Ready · waiting for a worker</span></div></div>' +
      '<span class="run-id">' + esc(t.id) + '</span></div>';
  }

  function attentionRow(t) {
    var reason = t.status === 'blocked'
      ? (t.block_kind ? 'blocked · ' + String(t.block_kind).replace(/_/g, ' ') : 'blocked')
      : 'awaiting review';
    if (t.status === 'blocked' && !t.block_kind && t.last_failure_error) reason = truncate(t.last_failure_error, 80);
    return '<div class="attention-row" data-task="' + esc(t.id) + '" tabindex="0" role="button">' +
      '<span class="attention-glyph" aria-hidden="true">' + esc(statusInfo(t.status).glyph) + '</span>' +
      '<div class="attention-main"><div class="attention-title">' + esc(t.title) + '</div>' +
      '<div class="attention-sub">' + esc(reason) + (t.assignee ? ' · ' + esc(t.assignee) : '') + '</div></div>' +
      '<span class="event-time" title="' + esc(fmtTime(activityTime(t))) + '">' + esc(relTime(activityTime(t))) + '</span></div>';
  }

  function renderOverview(data) {
    var tasks = data.tasks || [];
    var counts = data.counts && data.counts.by_status ? data.counts.by_status : {};
    var total = toNumber(data.counts && data.counts.total);
    if (!total) {
      var dbp = data.meta && data.meta.db_path ? data.meta.db_path : '~/.hermes/kanban.db';
      return '<div class="empty-state">' +
        '<div class="empty-art" aria-hidden="true">' +
        '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.25"><rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="6" rx="1"/></svg>' +
        '</div><p class="eyebrow">CONNECTED · READ ONLY</p>' +
        '<h2>No tickets on this board yet.</h2>' +
        '<p>When you or an agent create a ticket in Hermes, it will appear here within five seconds. This viewer only reads the board database; it never creates, edits or dispatches work.</p>' +
        createCommandHtml('hermes kanban create "First ticket" --assignee <profile>') +
        '<div class="empty-meta">Database <code>' + esc(dbp) + '</code> · opened <code>mode=ro</code> · <code>query_only=ON</code></div>' +
        '</div>';
    }

    var archived = toNumber(counts.archived);
    var done = toNumber(counts.done);
    var open = total - done - archived;
    var doneBase = total - archived;
    var pctDone = doneBase > 0 ? Math.round((done / doneBase) * 100) : 0;
    var activeRuns = data.active_runs || [];
    var blocked = tasks.filter(function (t) { return t.status === 'blocked'; });
    var review = tasks.filter(function (t) { return t.status === 'review'; });
    var ready = tasks.filter(function (t) { return t.status === 'ready'; }).sort(compareQueue);

    var stats = '<section class="stat-grid" aria-label="Board summary">' +
      statCard('Tickets', total, open + ' open' + (archived ? ' · ' + archived + ' archived' : '')) +
      statCard('Running', toNumber(counts.running), activeRuns.length ? plural(activeRuns.length, 'active run') : 'idle') +
      statCard('Blocked', toNumber(counts.blocked), blocked.length ? 'needs attention' : 'clear', blocked.length > 0) +
      statCard('Review', toNumber(counts.review), 'awaiting review') +
      statCard('Done', done, doneBase ? pctDone + '% complete' : 'no work yet') +
      '</section>';

    var inFlight;
    if (activeRuns.length) {
      inFlight = '<div class="run-list">' + activeRuns.map(activeRunRow).join('') + '</div>';
    } else if (ready.length) {
      inFlight = '<div class="run-list">' + ready.slice(0, 4).map(nextUpRow).join('') + '</div>';
    } else {
      inFlight = '<div class="panel-empty">No agents are running right now, and nothing is queued in ready.</div>';
    }

    var attentionRows = blocked.map(attentionRow).concat(review.map(attentionRow)).join('');
    var attention = attentionRows
      ? '<div class="attention-list">' + attentionRows + '</div>'
      : '<div class="panel-empty">Nothing is blocked or waiting for review.</div>';

    var compositionStatuses = BOARD_STATUS_ORDER.filter(function (s) { return toNumber(counts[s]) > 0; });
    var bar = compositionStatuses.map(function (s) {
      var pct = (toNumber(counts[s]) / total) * 100;
      return '<span class="comp-seg seg-' + safeSlug(s) + '" style="width:' + pct.toFixed(2) + '%"></span>';
    }).join('');
    var legend = compositionStatuses.map(function (s) {
      var info = statusInfo(s);
      return '<div class="legend-item"><span class="legend-swatch seg-' + safeSlug(s) + '"></span>' +
        '<span class="legend-label"><span class="legend-glyph" aria-hidden="true">' + esc(info.glyph) + '</span>' + esc(info.label) + '</span>' +
        '<span class="legend-count">' + esc(counts[s]) + '</span></div>';
    }).join('');
    var composition = panel('Board composition', total + ' tickets',
      '<div class="comp-body"><div class="comp-bar" role="img" aria-label="Ticket distribution by status">' + bar + '</div>' +
      '<div class="comp-legend">' + legend + '</div></div>');

    var events = (data.recent_events || []).slice(0, 8);
    var recentBody = events.length
      ? '<div class="event-list">' + events.map(function (e) { return eventRow(e, 'compact'); }).join('') + '</div>'
      : '<div class="panel-empty">No activity recorded yet.</div>';
    var recent = panel('Recent activity', '', recentBody,
      '<a class="panel-link" href="#/activity">View all →</a>');

    return stats +
      '<div class="overview-grid"><div class="stack">' +
      panel('In flight', activeRuns.length ? plural(activeRuns.length, 'active run') : (ready.length ? plural(ready.length, 'ready ticket') : 'idle'), inFlight) +
      panel('Needs attention', blocked.length + review.length ? String(blocked.length + review.length) : 'clear', attention) +
      composition +
      '</div><div class="stack">' + recent + '</div></div>';
  }

  // ---------- board ----------
  function taskCard(t) {
    var cls = 'task-card';
    if (t.status === 'blocked') cls += ' is-blocked';
    if (t.status === 'running') cls += ' is-running';
    var linked = (t.parent_ids ? t.parent_ids.length : 0) + (t.child_ids ? t.child_ids.length : 0);
    var foot = agentChip(t.assignee);
    if (linked) foot += '<span class="card-stat" title="' + linked + ' linked tickets">⇄ ' + linked + '</span>';
    if (t.comment_count) foot += '<span class="card-stat" title="' + t.comment_count + ' comments">“ ' + t.comment_count + '</span>';
    if (t.status === 'running') foot += '<span class="card-stat" title="Active run"><span class="mini-dot"></span></span>';
    if (t.status === 'scheduled') foot += '<span class="card-stat" title="Scheduled">◷</span>';
    if (t.status === 'blocked' && t.block_kind) foot += '<span class="card-stat" title="' + esc(t.block_kind) + '">⊘ ' + esc(String(t.block_kind).replace(/_/g, ' ')) + '</span>';
    return '<article class="' + cls + '" data-task="' + esc(t.id) + '" tabindex="0" role="button" aria-label="Open ticket ' + esc(t.id) + ': ' + esc(t.title) + '">' +
      '<div class="card-top"><span class="card-id">' + esc(t.id) + '</span>' + priorityChip(t.priority) + '</div>' +
      '<div class="card-title">' + esc(t.title) + '</div>' +
      '<div class="card-foot">' + foot + '</div></article>';
  }

  function renderBoard(data) {
    var tasks = data.tasks || [];
    var counts = data.counts && data.counts.by_status ? data.counts.by_status : {};
    if (!tasks.length) {
      return compactEmpty('This board is empty.', 'Tickets appear in their workflow column as soon as Hermes or an agent creates them.',
        createCommandHtml('hermes kanban create "First ticket" --assignee <profile>'));
    }
    var statuses = DEFAULT_STATUS_LIST.slice();
    if (toNumber(counts.archived) > 0) statuses.push('archived');
    Object.keys(counts).forEach(function (s) {
      if (!STATUS[s] && toNumber(counts[s]) > 0 && statuses.indexOf(s) === -1) statuses.push(s);
    });
    var columns = statuses.map(function (s) {
      var info = statusInfo(s);
      var items = tasks.filter(function (t) { return t.status === s; });
      if (s === 'done') {
        items.sort(function (a, b) { return toNumber(b.completed_at || b.last_activity_at) - toNumber(a.completed_at || a.last_activity_at); });
      } else if (s === 'archived') {
        items.sort(function (a, b) { return toNumber(b.completed_at || b.created_at) - toNumber(a.completed_at || a.created_at); });
      } else {
        items.sort(compareQueue);
      }
      var body = items.length ? items.map(taskCard).join('') : '<div class="col-empty">No tickets</div>';
      return '<section class="board-col" aria-label="' + esc(info.label) + ' column">' +
        '<div class="col-head"><span class="col-glyph" aria-hidden="true">' + esc(info.glyph) + '</span>' +
        '<span class="col-label">' + esc(info.label) + '</span>' +
        '<span class="col-count">' + items.length + '</span></div>' + body + '</section>';
    }).join('');
    var footer = '<div class="board-toolbar"><span>' + plural(tasks.length, 'ticket') + ' across ' + statuses.length +
      ' workflow columns</span><div class="board-tools"><span class="board-hint">Click a card to inspect · read-only</span>' +
      '<span class="board-scroll-controls" hidden>' +
      '<button class="scroll-btn" type="button" data-action="board-scroll" data-dir="-1" aria-label="Scroll columns left">←</button>' +
      '<button class="scroll-btn" type="button" data-action="board-scroll" data-dir="1" aria-label="Scroll columns right">→</button>' +
      '</span></div></div>' +
      '<div class="board-scroll"><div class="board-grid">' + columns + '</div></div>';
    return footer;
  }

  // ---------- tickets ----------
  function depSummary(t) {
    var p = t.parent_ids ? t.parent_ids.length : 0;
    var c = t.child_ids ? t.child_ids.length : 0;
    if (!p && !c) return '—';
    var text = (p ? '↑' + p : '') + ' ' + (c ? '↓' + c : '');
    return '<span title="' + esc(p + ' parent(s), ' + c + ' child ticket(s)') + '">' + esc(text.replace(/\s+/g, ' ').trim()) + '</span>';
  }

  function renderTickets(data) {
    var tasks = data.tasks || [];
    if (!tasks.length) {
      return compactEmpty('No tickets to list.', 'Once tickets exist they can be searched, filtered and opened here.',
        createCommandHtml('hermes kanban create "First ticket" --assignee <profile>'));
    }
    var statuses = DEFAULT_STATUS_LIST.slice();
    if (toNumber(data.counts && data.counts.by_status && data.counts.by_status.archived) > 0) statuses.push('archived');
    tasks.forEach(function (t) { if (statuses.indexOf(t.status) === -1) statuses.push(t.status); });

    var assigneeSet = {};
    var hasUnassigned = false;
    tasks.forEach(function (t) {
      if (t.assignee) assigneeSet[t.assignee] = true;
      else hasUnassigned = true;
    });
    var assignees = Object.keys(assigneeSet).sort(function (a, b) { return a.localeCompare(b); });

    if (state.tickets.status !== 'all' && statuses.indexOf(state.tickets.status) === -1) state.tickets.status = 'all';
    if (state.tickets.assignee !== 'all' && state.tickets.assignee !== '__unassigned' && !assigneeSet[state.tickets.assignee]) state.tickets.assignee = 'all';
    if (state.tickets.assignee === '__unassigned' && !hasUnassigned) state.tickets.assignee = 'all';

    var q = String(state.tickets.q || '').trim().toLowerCase();
    var filtered = tasks.filter(function (t) {
      if (state.tickets.status !== 'all' && t.status !== state.tickets.status) return false;
      if (state.tickets.assignee !== 'all') {
        if (state.tickets.assignee === '__unassigned') { if (t.assignee) return false; }
        else if (t.assignee !== state.tickets.assignee) return false;
      }
      if (q) {
        var hay = [t.id, t.title, t.assignee || '', t.status, t.branch_name || ''].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    filtered = sortTasks(filtered, state.tickets.sort);

    var toolbar = '<div class="toolbar">' +
      '<div class="search-wrap">' + ICONS.search +
      '<input id="ticket-search" class="input input-search" type="search" data-ticket-search placeholder="Search tickets…" autocomplete="off" value="' + esc(state.tickets.q) + '" aria-label="Search tickets"></div>' +
      '<div class="select-wrap"><select id="ticket-status" class="select" data-ticket-status aria-label="Filter by status">' +
      optionTag('all', 'All statuses', state.tickets.status) +
      statuses.map(function (s) { return optionTag(s, statusInfo(s).label, state.tickets.status); }).join('') +
      '</select></div>' +
      '<div class="select-wrap"><select id="ticket-assignee" class="select" data-ticket-assignee aria-label="Filter by assignee">' +
      optionTag('all', 'All assignees', state.tickets.assignee) +
      assignees.map(function (a) { return optionTag(a, a, state.tickets.assignee); }).join('') +
      (hasUnassigned ? optionTag('__unassigned', 'Unassigned', state.tickets.assignee) : '') +
      '</select></div>' +
      '<div class="select-wrap"><select id="ticket-sort" class="select" data-ticket-sort aria-label="Sort tickets">' +
      optionTag('updated', 'Recently updated', state.tickets.sort) +
      optionTag('newest', 'Newest', state.tickets.sort) +
      optionTag('priority', 'Priority', state.tickets.sort) +
      optionTag('oldest', 'Oldest', state.tickets.sort) +
      '</select></div>' +
      '<div class="toolbar-meta">' + filtered.length + ' of ' + tasks.length + ' tickets</div></div>';

    if (!filtered.length) {
      return toolbar + '<div class="panel"><div class="empty-table">' +
        '<div class="empty-art" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="10.8" cy="10.8" r="5.8"/><path d="M15.2 15.2L20 20"/></svg></div>' +
        '<h2>No tickets match these filters.</h2><p>Try a different search or clear the filters to see every ticket.</p>' +
        '<button class="btn" type="button" data-action="clear-filters">Clear filters</button></div></div>';
    }

    var rows = filtered.map(function (t) {
      return '<tr class="ticket-row" data-task="' + esc(t.id) + '" tabindex="0" role="button">' +
        '<td class="t-card-id">' + esc(t.id) + '</td>' +
        '<td><div class="t-title">' + esc(t.title) + '</div>' +
        (t.branch_name ? '<div class="t-sub">' + esc(t.branch_name) + '</div>' : '') + '</td>' +
        '<td>' + statusPill(t.status) + '</td>' +
        '<td class="col-assignee">' + agentChip(t.assignee) + '</td>' +
        '<td class="t-prio hide-sm">' + (toNumber(t.priority) > 0 ? 'P' + esc(t.priority) : '—') + '</td>' +
        '<td class="t-deps hide-md">' + depSummary(t) + '</td>' +
        '<td class="t-updated" title="' + esc(fmtTime(activityTime(t))) + '">' + esc(relTime(activityTime(t))) + '</td></tr>';
    }).join('');

    return toolbar + '<div class="panel table-panel"><div class="table-scroll"><table class="ticket-table">' +
      '<thead><tr><th>ID</th><th>Ticket</th><th>Status</th><th class="col-assignee">Assignee</th>' +
      '<th class="hide-sm">Prio</th><th class="hide-md">Links</th><th>Updated</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div></div>';
  }

  // ---------- dependencies ----------
  function renderDependencies(data) {
    var tasks = data.tasks || [];
    var byId = byIdMap(tasks);
    var rawLinks = data.links || [];
    var validLinks = [];
    var linkedIds = {};
    rawLinks.forEach(function (pair) {
      if (!Array.isArray(pair) || pair.length < 2) return;
      var p = pair[0], c = pair[1];
      if (byId[p] && byId[c]) {
        validLinks.push([p, c]);
        linkedIds[p] = true;
        linkedIds[c] = true;
      }
    });
    var linkedNodes = tasks.filter(function (t) { return linkedIds[t.id]; });
    if (!validLinks.length) {
      return compactEmpty('No dependencies recorded yet.',
        'Parent and child links will be drawn here as a left-to-right graph. Link tickets with the Hermes CLI:',
        createCommandHtml('hermes kanban link <parent-id> <child-id>'));
    }

    var parents = {}, children = {};
    validLinks.forEach(function (pair) {
      (children[pair[0]] = children[pair[0]] || []).push(pair[1]);
      (parents[pair[1]] = parents[pair[1]] || []).push(pair[0]);
    });

    var depthMemo = {};
    function depthOf(id, stack) {
      if (Object.prototype.hasOwnProperty.call(depthMemo, id)) return depthMemo[id];
      if (stack[id]) return 0;
      stack[id] = true;
      var d = 0;
      (parents[id] || []).forEach(function (p) {
        if (byId[p]) d = Math.max(d, depthOf(p, stack) + 1);
      });
      delete stack[id];
      depthMemo[id] = d;
      return d;
    }

    var nodes = linkedNodes.map(function (t) {
      return { task: t, depth: depthOf(t.id, {}) };
    });
    nodes.sort(function (a, b) {
      return a.depth - b.depth || String(a.task.title).localeCompare(String(b.task.title));
    });

    var NODE_W = 220, NODE_H = 64, COL_W = 276, ROW_H = 82, PAD_X = 30, PAD_Y = 24;
    var byDepth = {};
    nodes.forEach(function (n) {
      (byDepth[n.depth] = byDepth[n.depth] || []).push(n);
    });
    var maxDepth = 0, maxRows = 1;
    nodes.forEach(function (n) { maxDepth = Math.max(maxDepth, n.depth); });
    var rowIndexByNode = {};
    for (var d = 0; d <= maxDepth; d++) {
      var col = byDepth[d] || [];
      if (d > 0) {
        col.forEach(function (n) {
          var ps = parents[n.task.id] || [];
          var sum = 0, count = 0;
          ps.forEach(function (p) {
            if (Object.prototype.hasOwnProperty.call(rowIndexByNode, p)) {
              sum += rowIndexByNode[p];
              count += 1;
            }
          });
          n._order = count ? sum / count : 9999;
        });
        col.sort(function (a, b) {
          return a._order - b._order || String(a.task.title).localeCompare(String(b.task.title));
        });
      }
      col.forEach(function (n, idx) {
        n.x = PAD_X + d * COL_W;
        n.y = PAD_Y + idx * ROW_H;
        rowIndexByNode[n.task.id] = idx;
      });
      maxRows = Math.max(maxRows, col.length);
    }

    var positions = {};
    nodes.forEach(function (n) { positions[n.task.id] = n; });
    var svgW = PAD_X * 2 + maxDepth * COL_W + NODE_W;
    var svgH = PAD_Y * 2 + (maxRows - 1) * ROW_H + NODE_H;

    var edges = validLinks.map(function (pair) {
      var a = positions[pair[0]], b = positions[pair[1]];
      if (!a || !b) return '';
      var x1 = a.x + NODE_W, y1 = a.y + NODE_H / 2;
      var x2 = b.x, y2 = b.y + NODE_H / 2;
      var bend = Math.max(38, Math.abs(x2 - x1) * 0.42);
      var d = 'M ' + x1 + ' ' + y1 + ' C ' + (x1 + bend) + ' ' + y1 + ', ' + (x2 - bend) + ' ' + y2 + ', ' + x2 + ' ' + y2;
      return '<path class="dep-edge" d="' + d + '" marker-end="url(#dep-arrow)"/>';
    }).join('');

    var nodeMarkup = nodes.map(function (n) {
      var t = n.task;
      var info = statusInfo(t.status);
      var lines = splitTitleLines(t.title, 30);
      var idText = truncate(t.id, 16);
      return '<g class="dep-node st-' + safeSlug(t.status) + '" data-task="' + esc(t.id) + '" tabindex="0" role="button" aria-label="Open ticket ' + esc(t.id) + ': ' + esc(t.title) + '">' +
        '<title>' + esc(t.id + ' — ' + t.title + ' (' + info.label + ')') + '</title>' +
        '<rect x="' + n.x + '" y="' + n.y + '" width="' + NODE_W + '" height="' + NODE_H + '" rx="7"/>' +
        '<text class="dep-id" x="' + (n.x + 11) + '" y="' + (n.y + 18) + '">' + esc(idText) + '</text>' +
        '<text class="dep-status" x="' + (n.x + NODE_W - 10) + '" y="' + (n.y + 18) + '" text-anchor="end">' + esc(info.glyph + ' ' + info.label) + '</text>' +
        '<text class="dep-title" x="' + (n.x + 11) + '" y="' + (n.y + 37) + '">' + esc(lines[0]) + '</text>' +
        (lines[1] ? '<text class="dep-title" x="' + (n.x + 11) + '" y="' + (n.y + 51) + '">' + esc(lines[1]) + '</text>' : '') +
        '</g>';
    }).join('');

    var isolated = tasks.filter(function (t) { return !linkedIds[t.id] && t.status !== 'archived'; })
      .sort(function (a, b) { return String(a.title).localeCompare(String(b.title)); });
    var unlinkedHtml = isolated.length
      ? '<div class="unlinked"><span class="unlinked-label">Not linked</span>' + isolated.map(function (t) {
          return '<span class="unlinked-chip" data-task="' + esc(t.id) + '" tabindex="0" role="button">' +
            '<span class="mono">' + esc(t.id) + '</span> ' + esc(truncate(t.title, 42)) + '</span>';
        }).join('') + '</div>'
      : '';

    var svg = '<div class="dep-scroll"><svg class="dep-svg" width="' + svgW + '" height="' + svgH + '" viewBox="0 0 ' + svgW + ' ' + svgH + '" role="img" aria-label="Task dependency graph">' +
      '<defs><marker id="dep-arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" class="dep-arrow"/></marker></defs>' +
      '<g class="dep-edges">' + edges + '</g><g class="dep-nodes">' + nodeMarkup + '</g></svg></div>';

    return '<div class="board-toolbar"><span>' + linkedNodes.length + ' linked tickets · ' + validLinks.length +
      ' links · ' + (maxDepth + 1) + ' dependency levels</span><span class="board-hint">Left to right: parents → children · click a node to inspect</span></div>' +
      panel('Dependency graph', '', svg + unlinkedHtml);
  }

  // ---------- agents ----------
  function agentCard(name, tasks, stats, unassignedFlag) {
    var counts = { queued: 0, running: 0, blocked: 0, review: 0, done: 0 };
    tasks.forEach(function (t) {
      if (t.status === 'running' || t.status === 'blocked' || t.status === 'review' || t.status === 'done') {
        counts[t.status] += 1;
      } else if (t.status !== 'archived') {
        counts.queued += 1;
      }
    });
    var display = unassignedFlag ? 'Unassigned' : name;
    var open = tasks.filter(function (t) { return t.status !== 'done' && t.status !== 'archived'; });
    open.sort(function (a, b) {
      var sa = statusInfo(a.status).order, sb = statusInfo(b.status).order;
      return sa - sb || compareQueue(a, b);
    });
    var listLabel = open.length ? '<div class="agent-list-label">Open tickets</div>' : '';
    var activeList = open.length
      ? listLabel + '<div class="agent-active-list">' + open.slice(0, 5).map(function (t) {
          return '<div class="agent-active-row" data-task="' + esc(t.id) + '" tabindex="0" role="button">' +
            statusPill(t.status) + '<span class="agent-active-title">' + esc(t.title) + '</span>' +
            '<span class="agent-active-id">' + esc(t.id) + '</span></div>';
        }).join('') + (open.length > 5 ? '<div class="agent-empty">+' + (open.length - 5) + ' more open tickets</div>' : '') + '</div>'
      : '<div class="agent-empty">No open tickets.</div>';
    var runsText = stats
      ? plural(toNumber(stats.total), 'run') + ' · ' + toNumber(stats.completed) + ' completed' +
        (toNumber(stats.failed) ? ' · ' + toNumber(stats.failed) + ' failed' : '') +
        (toNumber(stats.active) ? ' · ' + toNumber(stats.active) + ' active' : '')
      : 'No runs recorded';
    return '<section class="panel agent-card">' +
      '<div class="agent-card-head"><span class="agent-mark" aria-hidden="true">' + esc(unassignedFlag ? '–' : initialOf(display)) + '</span>' +
      '<div><div class="agent-name-lg">' + esc(display) + '</div>' +
      '<div class="agent-role">' + (unassignedFlag ? 'No assignee' : 'Agent profile') + '</div></div></div>' +
      '<div class="agent-counts">' +
      ['queued', 'running', 'blocked', 'review', 'done'].map(function (s) {
        return '<div class="agent-count"><div class="agent-count-value">' + counts[s] + '</div>' +
          '<div class="agent-count-label">' + (s === 'queued' ? 'Queued' : esc(statusInfo(s).label)) + '</div></div>';
      }).join('') + '</div>' +
      '<div class="agent-card-body"><div class="agent-runs">' + esc(runsText) + '</div>' + activeList + '</div></section>';
  }

  function renderAgents(data) {
    var tasks = data.tasks || [];
    var runStats = data.run_stats || {};
    var names = {};
    tasks.forEach(function (t) { if (t.assignee) names[t.assignee] = true; });
    Object.keys(runStats).forEach(function (n) { if (n && n !== 'unassigned') names[n] = true; });
    var sortedNames = Object.keys(names).sort(function (a, b) { return a.localeCompare(b); });
    var unassigned = tasks.filter(function (t) { return !t.assignee; });
    if (!sortedNames.length && !unassigned.length) {
      return compactEmpty('No agent activity yet.', 'Profiles appear here once tickets are assigned or runs are recorded on the board.');
    }
    var html = '<div class="agent-grid">' + sortedNames.map(function (name) {
      var assigned = tasks.filter(function (t) { return t.assignee === name; });
      return agentCard(name, assigned, runStats[name], false);
    }).join('') + (unassigned.length ? agentCard('unassigned', unassigned, runStats.unassigned, true) : '') + '</div>';
    return '<div class="board-toolbar"><span>' + plural(sortedNames.length + (unassigned.length ? 1 : 0), 'profile') +
      ' on this board</span><span class="board-hint">Run counts come from task_runs · read-only</span></div>' + html;
  }

  // ---------- activity ----------
  function localDayKey(sec) {
    var d = new Date(epochSeconds(sec) * 1000);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function dayLabel(sec) {
    var d = new Date(epochSeconds(sec) * 1000);
    var now = new Date();
    var yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    var key = localDayKey(sec);
    if (key === localDayKey(Date.now() / 1000)) return 'Today';
    if (key === localDayKey(yesterday.getTime() / 1000)) return 'Yesterday';
    var opts = { weekday: 'long', month: 'short', day: 'numeric' };
    if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString(undefined, opts);
  }

  function renderActivity(data) {
    var events = (data.recent_events || []).slice(0);
    if (!events.length) {
      return compactEmpty('No activity recorded yet.', 'Task events, comments, status changes and dispatcher actions will appear here in reverse chronological order.');
    }
    var kinds = [];
    events.forEach(function (e) { if (kinds.indexOf(e.kind) === -1) kinds.push(e.kind); });
    kinds.sort();
    if (state.activityKind !== 'all' && kinds.indexOf(state.activityKind) === -1) state.activityKind = 'all';
    var filtered = events.filter(function (e) {
      return state.activityKind === 'all' || e.kind === state.activityKind;
    });

    var toolbar = '<div class="toolbar">' +
      '<div class="select-wrap"><select id="activity-kind" class="select" data-activity-kind aria-label="Filter activity by event kind">' +
      optionTag('all', 'All event kinds', state.activityKind) +
      kinds.map(function (k) { return optionTag(k, prettyKind(k), state.activityKind); }).join('') +
      '</select></div>' +
      '<div class="toolbar-meta">' + filtered.length + ' of ' + events.length + ' recent events</div></div>';

    if (!filtered.length) {
      return toolbar + compactEmpty('No events of this kind.', 'Choose another event kind to see more activity.');
    }

    var groups = [];
    var index = {};
    filtered.forEach(function (e) {
      var key = localDayKey(e.created_at);
      if (!Object.prototype.hasOwnProperty.call(index, key)) {
        index[key] = groups.length;
        groups.push({ key: key, sec: e.created_at, events: [] });
      }
      groups[index[key]].events.push(e);
    });
    groups.sort(function (a, b) { return epochSeconds(b.sec) - epochSeconds(a.sec); });

    var html = groups.map(function (g) {
      return '<div class="day-group"><div class="day-head"><span>' + esc(dayLabel(g.sec)) + '</span>' +
        '<span class="day-count">' + g.events.length + '</span></div>' +
        '<div class="panel"><div class="event-list">' + g.events.map(function (e) { return eventRow(e, 'full'); }).join('') + '</div></div></div>';
    }).join('');
    return toolbar + html;
  }

  // ---------- loading / errors ----------
  function renderLoading() {
    return '<div class="loading-state" aria-live="polite"><div class="sk-line sk-wide"></div><div class="sk-line sk-mid"></div>' +
      '<div class="sk-row"><div class="sk-card"></div><div class="sk-card"></div><div class="sk-card"></div></div>' +
      '<div class="sk-line sk-wide"></div><div class="sk-line sk-long"></div><div class="sk-line sk-mid"></div></div>';
  }

  function renderErrorView() {
    var message = state.error || 'The board database could not be read.';
    var extra = '<div class="empty-meta">Expected <code>~/.hermes/kanban.db</code>. Launch with <code>--db /path/to/kanban.db</code>. The file is opened <code>mode=ro</code> and never created.</div>';
    return errorState('The viewer could not read this board.', message, extra);
  }

  function renderView(opts) {
    opts = opts || {};
    var focus = opts.restoreFocus ? captureFocus() : null;
    var prevScroll = window.scrollY || 0;
    var html;
    if (!state.data) {
      html = state.error ? renderErrorView() : renderLoading();
    } else {
      try {
        if (state.view === 'board') html = renderBoard(state.data);
        else if (state.view === 'tickets') html = renderTickets(state.data);
        else if (state.view === 'dependencies') html = renderDependencies(state.data);
        else if (state.view === 'agents') html = renderAgents(state.data);
        else if (state.view === 'activity') html = renderActivity(state.data);
        else html = renderOverview(state.data);
      } catch (err) {
        html = errorState('This view could not be rendered.', String(err && err.message ? err.message : err), '');
      }
    }
    els.view.innerHTML = html;
    if (focus) restoreFocus(focus);
    if (!opts.keepScroll) window.scrollTo(0, 0);
    else window.scrollTo(0, prevScroll);
    syncActiveRunText();
    syncBoardScrollControls();
  }

  function syncBoardScrollControls() {
    var scroll = els.view.querySelector('.board-scroll');
    var controls = els.view.querySelector('.board-scroll-controls');
    if (!scroll || !controls) return;
    controls.hidden = !(scroll.scrollWidth > scroll.clientWidth + 4);
  }

  function captureFocus() {
    var el = document.activeElement;
    if (!el || !els.view.contains(el) || !el.id) return null;
    var data = { id: el.id, start: null, end: null };
    try {
      if (typeof el.selectionStart === 'number') {
        data.start = el.selectionStart;
        data.end = el.selectionEnd;
      }
    } catch (e) { /* ignore */ }
    return data;
  }

  function restoreFocus(data) {
    if (!data || !data.id) return;
    var el = document.getElementById(data.id);
    if (!el) return;
    try {
      el.focus({ preventScroll: true });
      if (data.start !== null && typeof el.setSelectionRange === 'function') {
        el.setSelectionRange(data.start, data.end);
      }
    } catch (e) { /* ignore */ }
  }

  // ---------- drawer ----------
  function drawerShell(headerHtml, bodyHtml) {
    return '<div class="drawer-backdrop" data-close-drawer></div>' +
      '<aside class="drawer" role="dialog" aria-modal="true" aria-label="Ticket detail" tabindex="-1">' +
      headerHtml + '<div class="drawer-body">' + bodyHtml + '</div></aside>';
  }

  function drawerBasicHeader(task, id) {
    var title = task ? task.title : id;
    var status = task ? statusPill(task.status) : '';
    var chips = '';
    if (task) {
      chips += agentChip(task.assignee);
      if (toNumber(task.priority) > 0) chips += '<span class="drawer-chip">P' + esc(task.priority) + '</span>';
      if (task.branch_name) chips += '<code class="drawer-chip-code">' + esc(task.branch_name) + '</code>';
    }
    return '<div class="drawer-head"><div class="drawer-topline"><span class="drawer-id">' + esc(id) + '</span>' + status +
      '<button class="drawer-close" type="button" data-close-drawer aria-label="Close ticket">×</button></div>' +
      '<h2 class="drawer-title">' + esc(title) + '</h2>' +
      '<div class="drawer-chips">' + chips + '</div></div>';
  }

  function drawerSkeleton(task) {
    return drawerShell(drawerBasicHeader(task, state.taskId),
      '<div class="drawer-skeleton" aria-live="polite"><div class="sk-line sk-wide"></div><div class="sk-line sk-long"></div>' +
      '<div class="sk-line sk-mid"></div><div class="sk-line sk-wide"></div><div class="sk-line sk-long"></div>' +
      '<div class="sk-line sk-short"></div></div>');
  }

  function drawerError(task) {
    return drawerShell(drawerBasicHeader(task, state.taskId),
      '<div class="empty-state compact error-state"><div class="empty-art" aria-hidden="true">!</div>' +
      '<h2>Ticket could not be read.</h2><p>' + esc(state.detailError || 'Unknown error') + '</p>' +
      '<button class="btn" type="button" data-action="retry-detail" data-task-id="' + esc(state.taskId) + '">Try again</button></div>');
  }

  function propRow(label, valueHtml, mono) {
    return '<div class="prop"><dt>' + esc(label) + '</dt><dd' + (mono ? ' class="mono"' : '') + '>' + valueHtml + '</dd></div>';
  }

  function depLinkRow(item) {
    var parts = [];
    Object.keys(item).forEach(function (k) { parts.push(k + '=' + item[k]); });
    return '<div class="dep-link-row" data-task="' + esc(item.id) + '" tabindex="0" role="button">' +
      '<span class="dep-link-id">' + esc(item.id) + '</span>' +
      '<span class="dep-link-title">' + esc(item.title || '(missing ticket)') + '</span>' +
      (item.status ? statusPill(item.status) : '') + '</div>';
  }

  function runCard(run) {
    var started = toNumber(run.started_at);
    var ended = toNumber(run.ended_at);
    var runStatus = String(run.status || '');
    var runOutcome = String(run.outcome || '');
    var statusText = runStatus + (runOutcome && runOutcome !== runStatus ? ' · ' + runOutcome : '');
    var timing;
    if (started && ended) {
      timing = fmtDuration(ended - started);
    } else if (started && String(run.status) === 'running') {
      timing = '<span data-live-elapsed="' + esc(started) + '"></span>';
    } else {
      timing = '—';
    }
    var summary = run.summary
      ? '<div class="prose run-summary">' + mdToHtml(run.summary) + '</div>'
      : '';
    var error = run.error
      ? '<div class="run-card-error">' + esc(run.error) + '</div>'
      : '';
    var metadata = '';
    if (run.metadata !== null && run.metadata !== undefined && run.metadata !== '') {
      var metaText = typeof run.metadata === 'string' ? run.metadata : JSON.stringify(run.metadata, null, 2);
      metadata = '<details class="run-meta"><summary>Run metadata</summary><pre class="run-pre">' + esc(metaText) + '</pre></details>';
    }
    return '<div class="run-card"><div class="run-card-head">' +
      '<span class="run-card-id">RUN #' + esc(run.id) + '</span>' +
      agentChip(run.profile || 'unassigned') +
      '<span class="run-status">' + esc(statusText) + '</span>' +
      '<span class="run-time">' + (started ? 'started ' + esc(fmtTime(started)) + ' · ' : '') + timing + '</span>' +
      '</div>' + summary + error + metadata + '</div>';
  }

  function buildDetailDrawer(detail) {
    var t = detail.task || {};
    var links = detail.links || { parents: [], children: [] };
    var comments = detail.comments || [];
    var runs = detail.runs || [];
    var events = detail.events || [];
    var attachments = detail.attachments || [];

    var header = '<div class="drawer-head"><div class="drawer-topline">' +
      '<span class="drawer-id">' + esc(t.id || state.taskId) + '</span>' + statusPill(t.status) +
      (toNumber(t.priority) > 0 ? '<span class="drawer-chip">P' + esc(t.priority) + '</span>' : '') +
      '<button class="drawer-close" type="button" data-close-drawer aria-label="Close ticket">×</button></div>' +
      '<h2 class="drawer-title">' + esc(t.title || '(untitled)') + '</h2>' +
      '<div class="drawer-chips">' + agentChip(t.assignee) +
      '<span class="drawer-chip">Created ' + esc(relTime(t.created_at)) + '</span>' +
      (t.branch_name ? '<code class="drawer-chip-code">' + esc(t.branch_name) + '</code>' : '') +
      '</div></div>';

    var body = '';

    if (t.body) {
      body += '<section class="detail-section"><h3 class="section-head">Brief</h3>' +
        '<div class="prose">' + mdToHtml(t.body) + '</div></section>';
    }

    if (t.status === 'blocked' || t.block_kind || t.last_failure_error) {
      var calloutBits = [];
      if (t.block_kind) calloutBits.push('kind <strong>' + esc(String(t.block_kind).replace(/_/g, ' ')) + '</strong>');
      if (t.status === 'blocked' && !t.block_kind && !t.last_failure_error) calloutBits.push('This ticket is blocked.');
      var callout = '<div class="callout"><span class="callout-label">Waiting on a person</span>' +
        '<div class="callout-main">' + calloutBits.join(' · ') + '</div>' +
        (t.last_failure_error ? '<div class="callout-line">' + esc(t.last_failure_error) + '</div>' : '') + '</div>';
      body += '<section class="detail-section">' + callout + '</section>';
    }

    if (t.result) {
      body += '<section class="detail-section"><h3 class="section-head">Result</h3>' +
        '<div class="prose">' + mdToHtml(t.result) + '</div></section>';
    }

    var props = '';
    props += propRow('Status', statusPill(t.status));
    props += propRow('Assignee', agentChip(t.assignee));
    props += propRow('Priority', toNumber(t.priority) > 0 ? 'P' + esc(t.priority) : '—');
    props += propRow('Created', esc(fmtTime(t.created_at)), true);
    props += propRow('Started', t.started_at ? esc(fmtTime(t.started_at)) : '—', true);
    props += propRow('Completed', t.completed_at ? esc(fmtTime(t.completed_at)) : '—', true);
    props += propRow('Last activity', esc(relTime(activityTime(t))), false);
    var ws = String(t.workspace_kind || 'scratch');
    if (t.branch_name) ws += ' · ' + t.branch_name;
    props += propRow('Workspace', esc(ws), true);
    props += propRow('Block kind', t.block_kind ? esc(String(t.block_kind).replace(/_/g, ' ')) : '—', false);
    var failText = toNumber(t.consecutive_failures) + ' failure' + (toNumber(t.consecutive_failures) === 1 ? '' : 's');
    if (t.max_retries !== null && t.max_retries !== undefined) failText += ' · max retries ' + esc(t.max_retries);
    props += propRow('Retries', failText, false);
    if (t.model_override || t.scheduled_until) {
      props += propRow('Model override', t.model_override ? esc(t.model_override) : '—', true);
      props += propRow('Scheduled until', t.scheduled_until ? esc(fmtTime(t.scheduled_until)) : '—', true);
    }
    body += '<section class="detail-section"><h3 class="section-head">Properties</h3><dl class="props">' + props + '</dl></section>';

    var parents = links.parents || [];
    var children = links.children || [];
    var depHtml = '';
    if (parents.length) depHtml += '<div class="sublabel">Parents</div>' + parents.map(depLinkRow).join('');
    if (children.length) depHtml += '<div class="sublabel">Children</div>' + children.map(depLinkRow).join('');
    if (!depHtml) depHtml = '<div class="muted-line">No linked tickets.</div>';
    body += '<section class="detail-section"><h3 class="section-head">Dependencies' +
      ((parents.length + children.length) ? '<span class="section-count">' + (parents.length + children.length) + '</span>' : '') +
      '</h3>' + depHtml + '</section>';

    body += '<section class="detail-section"><h3 class="section-head">Runs' +
      (runs.length ? '<span class="section-count">' + runs.length + '</span>' : '') + '</h3>' +
      (runs.length ? runs.map(runCard).join('') : '<div class="muted-line">No runs recorded.</div>') + '</section>';

    body += '<section class="detail-section"><h3 class="section-head">Comments' +
      (comments.length ? '<span class="section-count">' + comments.length + '</span>' : '') + '</h3>' +
      (comments.length ? comments.map(function (c) {
        return '<div class="comment"><div class="comment-head"><span class="comment-author">' + esc(c.author) + '</span>' +
          '<time class="comment-time" title="' + esc(fmtTime(c.created_at)) + '">' + esc(relTime(c.created_at)) + '</time></div>' +
          '<div class="prose">' + mdToHtml(c.body) + '</div></div>';
      }).join('') : '<div class="muted-line">No comments yet.</div>') + '</section>';

    if (attachments.length) {
      body += '<section class="detail-section"><h3 class="section-head">Attachments' +
        '<span class="section-count">' + attachments.length + '</span></h3>' +
        attachments.map(function (a) {
          return '<div class="att-row"><span class="att-icon" aria-hidden="true">' +
            '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M7 3.5h7l4 4V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1z"/><path d="M14 3.5V8h4"/></svg></span>' +
            '<div class="att-main"><div class="att-name">' + esc(a.filename) + '</div>' +
            '<div class="att-meta">' + esc(fmtSize(a.size)) + (a.content_type ? ' · ' + esc(a.content_type) : '') +
            (a.uploaded_by ? ' · ' + esc(a.uploaded_by) : '') + ' · ' + esc(fmtTime(a.created_at)) + '</div></div></div>';
        }).join('') + '<div class="att-note">Metadata only in this read-only viewer; file bytes are never served.</div></section>';
    }

    if (events.length) {
      body += '<details class="events-disclosure"><summary><span>Event history</span><span>' + events.length + '</span></summary>' +
        '<div class="event-list">' + events.map(function (e) { return eventRow(e, 'drawer'); }).join('') + '</div></details>';
    }

    return drawerShell(header, body);
  }

  function renderDrawer() {
    document.body.classList.toggle('drawer-open', !!state.taskId);
    var oldBody = els.drawerRoot.querySelector('.drawer-body');
    var oldScroll = oldBody ? oldBody.scrollTop : 0;
    if (!state.taskId) {
      els.drawerRoot.innerHTML = '';
      return;
    }
    var snapTask = null;
    if (state.data) {
      for (var i = 0; i < state.data.tasks.length; i++) if (state.data.tasks[i].id === state.taskId) { snapTask = state.data.tasks[i]; break; }
    }
    var html;
    if (state.detail && state.detail.task && state.detail.task.id === state.taskId) {
      html = buildDetailDrawer(state.detail);
    } else if (state.detailError) {
      html = drawerError(snapTask);
    } else {
      html = drawerSkeleton(snapTask);
    }
    els.drawerRoot.innerHTML = html;
    var newBody = els.drawerRoot.querySelector('.drawer-body');
    if (newBody && oldScroll) newBody.scrollTop = oldScroll;
    tickLiveClocks();
  }

  // ---------- data loading ----------
  function navigate(viewId, taskId) {
    var hash = '#/' + viewId;
    if (taskId) hash += '/task/' + encodeURIComponent(taskId);
    if (location.hash === hash) applyRoute();
    else location.hash = hash;
  }

  function openTask(id) {
    if (!id) return;
    navigate(state.view, id);
  }

  function closeDrawer() {
    navigate(state.view, null);
  }

  function parseHash() {
    var raw = (location.hash || '').replace(/^#\/?/, '');
    var parts = raw.split('/').filter(Boolean);
    var view = 'overview';
    for (var i = 0; i < VIEWS.length; i++) if (VIEWS[i].id === parts[0]) { view = parts[0]; break; }
    var taskId = null;
    if (parts[1] === 'task' && parts[2]) {
      try { taskId = decodeURIComponent(parts.slice(2).join('/')); }
      catch (e) { taskId = parts[2]; }
    }
    return { view: view, taskId: taskId };
  }

  function applyRoute() {
    var route = parseHash();
    var prevView = state.view;
    var prevTaskId = state.taskId;
    var viewChanged = route.view !== prevView;
    var taskChanged = route.taskId !== prevTaskId;

    state.view = route.view;
    state.taskId = route.taskId;

    if (!route.taskId) {
      state.detail = null;
      state.detailRaw = null;
      state.detailError = null;
      state.detailLoading = false;
    } else if (taskChanged) {
      state.detail = null;
      state.detailRaw = null;
      state.detailError = null;
      state.detailLoading = true;
    }

    renderNav();
    renderHeader();
    ensureActiveNavVisible();
    if (viewChanged || !state.data) {
      renderView({ keepScroll: false, restoreFocus: false });
    }
    if (taskChanged && route.taskId) {
      renderDrawer();
      var drawer = els.drawerRoot.querySelector('.drawer');
      if (drawer) drawer.focus({ preventScroll: true });
      loadDetail(route.taskId, { silent: false });
    } else if (route.taskId && !state.detail && !state.detailError) {
      loadDetail(route.taskId, { silent: false });
    } else {
      renderDrawer();
    }
  }

  function loadSnapshot(opts) {
    opts = opts || {};
    if (state.fetching) return;
    state.fetching = true;
    if (!state.data && !state.error) {
      state.loading = true;
    }
    fetch('/api/snapshot', { cache: 'no-store', headers: { Accept: 'application/json' } })
      .then(function (res) {
        if (!res.ok) {
          return res.json().catch(function () { return {}; }).then(function (payload) {
            throw new Error(payload.error || ('HTTP ' + res.status));
          });
        }
        return res.json();
      })
      .then(function (data) {
        var fp = data && data.meta ? data.meta.fingerprint : null;
        var changed = fp !== state.fingerprint;
        state.data = data;
        state.fingerprint = fp;
        state.lastUpdated = Date.now();
        state.loading = false;
        state.error = null;
        state.pollError = null;
        renderIndicators();
        renderBanner();
        renderNav();
        if (changed || opts.force) {
          renderView({ keepScroll: !!state.data, restoreFocus: true });
          if (state.taskId) loadDetail(state.taskId, { silent: true });
        } else {
          syncActiveRunText();
        }
      })
      .catch(function (err) {
        var message = String(err && err.message ? err.message : err);
        if (!state.data) {
          state.error = message;
          state.loading = false;
          renderIndicators();
          renderView({ keepScroll: false });
        } else {
          state.pollError = message;
          renderIndicators();
          renderBanner();
        }
      })
      .finally(function () {
        state.fetching = false;
      });
  }

  function loadDetail(id, opts) {
    opts = opts || {};
    if (!id) return;
    if (!opts.silent) {
      state.detailLoading = true;
      state.detailError = null;
      state.detail = null;
      state.detailRaw = null;
      renderDrawer();
    }
    fetch('/api/tasks/' + encodeURIComponent(id), { cache: 'no-store', headers: { Accept: 'application/json' } })
      .then(function (res) {
        if (!res.ok) {
          return res.json().catch(function () { return {}; }).then(function (payload) {
            throw new Error(payload.error || ('HTTP ' + res.status));
          });
        }
        return res.json();
      })
      .then(function (detail) {
        if (state.taskId !== id) return;
        var raw = JSON.stringify(detail);
        var changed = raw !== state.detailRaw;
        state.detail = detail;
        state.detailRaw = raw;
        state.detailLoading = false;
        state.detailError = null;
        if (changed || !opts.silent) renderDrawer();
      })
      .catch(function (err) {
        if (state.taskId !== id) return;
        if (!opts.silent) {
          state.detailLoading = false;
          state.detailError = String(err && err.message ? err.message : err);
          state.detail = null;
          state.detailRaw = null;
          renderDrawer();
        }
      });
  }

  // ---------- live clocks ----------
  function syncActiveRunText() {
    tickLiveClocks();
  }

  function tickLiveClocks() {
    var now = Date.now() / 1000;
    var activeMap = {};
    if (state.data && state.data.active_runs) {
      state.data.active_runs.forEach(function (r) { activeMap[String(r.id)] = r; });
    }
    var nodes = document.querySelectorAll('[data-run-id]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var run = activeMap[el.getAttribute('data-run-id')];
      if (!run) { el.textContent = ''; continue; }
      if (el.classList.contains('live-elapsed')) {
        el.textContent = 'elapsed ' + fmtDuration(now - epochSeconds(run.started_at));
      } else if (el.classList.contains('live-heartbeat')) {
        var hb = epochSeconds(run.last_heartbeat_at);
        el.textContent = hb ? 'heartbeat ' + relTime(hb) : 'no heartbeat yet';
      }
    }
    var elapsedNodes = document.querySelectorAll('[data-live-elapsed]');
    for (var j = 0; j < elapsedNodes.length; j++) {
      var node = elapsedNodes[j];
      var start = epochSeconds(node.getAttribute('data-live-elapsed'));
      node.textContent = start ? fmtDuration(now - start) + ' elapsed' : '';
    }
  }

  // ---------- actions and events ----------
  function handleAction(action, el) {
    if (action === 'retry') {
      state.error = null;
      state.pollError = null;
      if (!state.data) {
        renderIndicators();
        renderView({ keepScroll: false });
      } else {
        renderBanner();
      }
      loadSnapshot({ force: true });
    } else if (action === 'clear-filters') {
      state.tickets = { q: '', status: 'all', assignee: 'all', sort: 'updated' };
      renderView({ keepScroll: true, restoreFocus: false });
    } else if (action === 'retry-detail') {
      var id = el && el.getAttribute('data-task-id');
      if (id) loadDetail(id, { silent: false });
    } else if (action === 'board-scroll') {
      var board = els.view.querySelector('.board-scroll');
      var dir = Number(el && el.getAttribute('data-dir'));
      if (board && dir) {
        var amount = Math.max(280, Math.round(board.clientWidth * 0.72));
        if (typeof board.scrollBy === 'function') board.scrollBy({ left: dir * amount, behavior: 'smooth' });
        else board.scrollLeft += dir * amount;
      }
    }
  }

  document.addEventListener('click', function (e) {
    var target = e.target;
    if (!(target instanceof Element)) return;

    var closeEl = target.closest('[data-close-drawer]');
    if (closeEl) {
      e.preventDefault();
      closeDrawer();
      return;
    }

    var actionEl = target.closest('[data-action]');
    if (actionEl) {
      e.preventDefault();
      handleAction(actionEl.getAttribute('data-action'), actionEl);
      return;
    }

    var taskEl = target.closest('[data-task]');
    if (taskEl) {
      e.preventDefault();
      openTask(taskEl.getAttribute('data-task'));
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && state.taskId) {
      e.preventDefault();
      closeDrawer();
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      var target = e.target;
      if (!(target instanceof Element)) return;
      var taskEl = target.closest('[data-task]');
      if (taskEl && taskEl === target) {
        e.preventDefault();
        openTask(taskEl.getAttribute('data-task'));
      }
    }
  });

  els.view.addEventListener('input', function (e) {
    var target = e.target;
    if (!(target instanceof Element)) return;
    if (target.matches('[data-ticket-search]')) {
      state.tickets.q = target.value;
      renderView({ keepScroll: true, restoreFocus: true });
    }
  });

  els.view.addEventListener('change', function (e) {
    var target = e.target;
    if (!(target instanceof Element)) return;
    if (target.matches('[data-ticket-status]')) {
      state.tickets.status = target.value;
      renderView({ keepScroll: true, restoreFocus: true });
    } else if (target.matches('[data-ticket-assignee]')) {
      state.tickets.assignee = target.value;
      renderView({ keepScroll: true, restoreFocus: true });
    } else if (target.matches('[data-ticket-sort]')) {
      state.tickets.sort = target.value;
      renderView({ keepScroll: true, restoreFocus: true });
    } else if (target.matches('[data-activity-kind]')) {
      state.activityKind = target.value;
      renderView({ keepScroll: true, restoreFocus: true });
    }
  });

  window.addEventListener('hashchange', applyRoute);
  window.addEventListener('resize', syncBoardScrollControls);

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && state.data && !state.pollError) {
      loadSnapshot({ silent: true });
    }
  });

  // ---------- boot ----------
  function init() {
    var route = parseHash();
    state.view = route.view;
    state.taskId = route.taskId;
    if (state.taskId) state.detailLoading = true;
    renderNav();
    renderHeader();
    ensureActiveNavVisible();
    renderIndicators();
    renderBanner();
    renderView({ keepScroll: false, restoreFocus: false });
    renderDrawer();
    if (state.taskId) loadDetail(state.taskId, { silent: false });
    loadSnapshot({ force: true });
    window.setInterval(function () {
      if (document.visibilityState === 'visible') loadSnapshot({ silent: true });
    }, POLL_MS);
    window.setInterval(tickLiveClocks, 1000);
  }

  init();
})();
