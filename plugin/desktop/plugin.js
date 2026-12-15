import {
  host,
  PALETTE_AREA,
  ROUTES_AREA,
  SIDEBAR_NAV_AREA,
  useQuery,
  useValue
} from '@hermes/plugin-sdk'
import { Fragment, useCallback, useEffect, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ROUTE = '/kanban-viewer'
const POLL_MS = 5000
const SELECTED_BOARDS = new Map()

let rest = null

const STATUS_ORDER = ['triage', 'todo', 'scheduled', 'ready', 'running', 'blocked', 'review', 'done', 'archived']
const STATUS_LABEL = {
  triage: 'Triage',
  todo: 'Todo',
  scheduled: 'Scheduled',
  ready: 'Ready',
  running: 'Running',
  blocked: 'Blocked',
  review: 'Review',
  done: 'Done',
  archived: 'Archived'
}
const VIEWS = [
  { id: 'overview', label: 'Overview' },
  { id: 'board', label: 'Board' },
  { id: 'tickets', label: 'Tickets' },
  { id: 'dependencies', label: 'Dependencies' },
  { id: 'agents', label: 'Agents' },
  { id: 'activity', label: 'Activity' }
]

const CSS = `
.kv-root {
  --kv-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  color: var(--ui-text-primary);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}
.kv-root *, .kv-root *::before, .kv-root *::after { box-sizing: border-box; }
.kv-root :where(button, input, select) { font: inherit; color: inherit; }
.kv-root :where(button) { cursor: pointer; background: none; border: 0; padding: 0; }
.kv-root h1, .kv-root h2, .kv-root h3, .kv-root p { margin: 0; }
.kv-root ::selection { background: var(--ui-text-primary); color: var(--ui-bg-editor); }
.kv-root :focus-visible { outline: 2px solid var(--ui-accent); outline-offset: 2px; }
.kv-root * { scrollbar-width: thin; scrollbar-color: var(--ui-stroke-secondary) transparent; }
.kv-root *::-webkit-scrollbar { width: 8px; height: 8px; }
.kv-root *::-webkit-scrollbar-thumb { background: var(--ui-stroke-secondary); border-radius: 8px; }

/* header */
.kv-header { flex: none; padding: 18px 28px 0; border-bottom: 1px solid var(--ui-stroke-tertiary); }
.kv-header-top { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px 20px; }
.kv-brand { min-width: 0; flex: 1 1 400px; }
.kv-brand-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 10px; }
.kv-mark { flex: none; display: block; color: var(--ui-text-primary); }
.kv-eyebrow { font-family: var(--kv-mono); font-size: 10px; line-height: 1.3; letter-spacing: .11em; text-transform: uppercase; color: var(--ui-text-tertiary); }
.kv-sep { width: 1px; height: 10px; background: var(--ui-stroke-secondary); }
.kv-readonly { display: inline-flex; align-items: center; gap: 5px; border: 1px solid var(--ui-stroke-secondary); border-radius: 999px; padding: 2px 8px; font-family: var(--kv-mono); font-size: 9px; line-height: 1.4; letter-spacing: .08em; text-transform: uppercase; color: var(--ui-text-secondary); white-space: nowrap; }
.kv-title { margin-top: 8px; font-size: 25px; line-height: 1.1; font-weight: 600; letter-spacing: -.028em; }
.kv-subtitle { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-top: 5px; color: var(--ui-text-tertiary); font-size: 12px; }
.kv-subtitle-item + .kv-subtitle-item::before { content: "·"; margin-right: 8px; color: var(--ui-text-quaternary); }
.kv-header-actions { margin-left: auto; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 12px; }
.kv-live { display: inline-flex; align-items: center; gap: 6px; font-family: var(--kv-mono); font-size: 10px; color: var(--ui-text-tertiary); white-space: nowrap; }
.kv-live-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--ui-text-secondary); }
.kv-select { height: 32px; max-width: 240px; border: 1px solid var(--ui-stroke-tertiary); border-radius: 8px; padding: 0 28px 0 10px; background: var(--ui-bg-card); color: var(--ui-text-primary); font-size: 12px; }
.kv-select:hover { border-color: var(--ui-stroke-secondary); }
.kv-tabs { display: flex; gap: 3px; margin-top: 15px; padding-bottom: 12px; overflow-x: auto; scrollbar-width: none; }
.kv-tabs::-webkit-scrollbar { display: none; }
.kv-tab { flex: none; display: inline-flex; align-items: center; gap: 7px; border-radius: 7px; padding: 6px 10px; color: var(--ui-text-tertiary); font-size: 12px; white-space: nowrap; }
.kv-tab:hover { color: var(--ui-text-primary); background: var(--ui-bg-tertiary); }
.kv-tab[data-active="true"] { color: var(--ui-text-primary); background: var(--ui-bg-tertiary); box-shadow: inset 0 0 0 1px var(--ui-stroke-tertiary); font-weight: 550; }
.kv-tab-count { display: inline-flex; align-items: center; height: 16px; padding: 0 5px; border: 1px solid var(--ui-stroke-tertiary); border-radius: 999px; font-family: var(--kv-mono); font-size: 9px; line-height: 1; color: var(--ui-text-tertiary); }

/* content */
.kv-content { flex: 1; min-height: 0; overflow: auto; padding: 22px 28px 40px; }
.kv-content[data-view="board"] { display: flex; flex-direction: column; overflow: hidden; padding-bottom: 18px; }
.kv-content[data-view="overview"] { padding-top: 20px; }
.kv-muted { color: var(--ui-text-tertiary); }
.kv-faint { color: var(--ui-text-tertiary); }
.kv-mono { font-family: var(--kv-mono); font-variant-numeric: tabular-nums; }
.kv-empty-inline { padding: 12px 0 4px; color: var(--ui-text-quaternary); font-size: 11.5px; }
.kv-empty-panel { padding: 20px 16px; color: var(--ui-text-quaternary); font-size: 12px; text-align: center; }

/* overview */
.kv-summary { display: grid; grid-template-columns: minmax(190px, 1.7fr) repeat(4, minmax(126px, 1fr)); border: 1px solid var(--ui-stroke-tertiary); border-radius: 12px; background: var(--ui-bg-card); overflow: hidden; }
.kv-summary-main { padding: 16px 18px 15px; background: color-mix(in srgb, var(--ui-text-primary) 4%, transparent); min-width: 0; }
.kv-summary-cell { min-width: 0; display: flex; flex-direction: column; gap: 4px; padding: 16px 15px 15px; text-align: left; border-left: 1px solid var(--ui-stroke-tertiary); background: transparent; }
.kv-summary-cell:hover:not(:disabled) { background: var(--ui-bg-tertiary); }
.kv-summary-cell:disabled { cursor: default; opacity: 1; }
.kv-summary-label { display: flex; align-items: center; gap: 6px; font-family: var(--kv-mono); font-size: 9.5px; line-height: 1.4; letter-spacing: .09em; text-transform: uppercase; color: var(--ui-text-tertiary); white-space: nowrap; }
.kv-indicator { width: 5px; height: 5px; border-radius: 50%; background: var(--ui-text-primary); }
.kv-summary-number { font-size: 25px; line-height: 1; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: -.025em; }
.kv-summary-main .kv-summary-number { font-size: 36px; letter-spacing: -.04em; }
.kv-summary-detail { color: var(--ui-text-tertiary); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kv-overview-grid { display: grid; grid-template-columns: minmax(0, 1.12fr) minmax(0, .88fr); gap: 30px 34px; align-items: start; margin-top: 24px; }
.kv-column-stack { display: grid; gap: 26px; min-width: 0; }
.kv-section { min-width: 0; }
.kv-section-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
.kv-section-title { font-family: var(--kv-mono); font-size: 10px; line-height: 1.4; letter-spacing: .1em; text-transform: uppercase; color: var(--ui-text-tertiary); font-weight: 500; }
.kv-section-count { font-family: var(--kv-mono); font-size: 10px; color: var(--ui-text-tertiary); white-space: nowrap; }
.kv-stack-bar { display: flex; gap: 3px; height: 10px; border-radius: 5px; overflow: hidden; background: var(--ui-bg-tertiary); margin: 2px 0 14px; }
.kv-seg { display: block; height: 100%; border-radius: 3px; min-width: 2px; }
.kv-seg[data-status="triage"], .kv-swatch[data-status="triage"] { background: color-mix(in srgb, var(--ui-text-primary) 18%, var(--ui-bg-tertiary)); }
.kv-seg[data-status="todo"], .kv-swatch[data-status="todo"] { background: color-mix(in srgb, var(--ui-text-primary) 28%, var(--ui-bg-tertiary)); }
.kv-seg[data-status="scheduled"], .kv-swatch[data-status="scheduled"] { background: color-mix(in srgb, var(--ui-text-primary) 38%, var(--ui-bg-tertiary)); }
.kv-seg[data-status="ready"], .kv-swatch[data-status="ready"] { background: color-mix(in srgb, var(--ui-text-primary) 52%, var(--ui-bg-tertiary)); }
.kv-seg[data-status="running"], .kv-swatch[data-status="running"] { background: var(--ui-text-primary); }
.kv-seg[data-status="blocked"], .kv-swatch[data-status="blocked"] { background: repeating-linear-gradient(135deg, var(--ui-text-secondary) 0 2px, var(--ui-bg-tertiary) 2px 5px); }
.kv-seg[data-status="done"], .kv-swatch[data-status="done"] { background: color-mix(in srgb, var(--ui-text-primary) 58%, var(--ui-bg-tertiary)); }
.kv-seg[data-status="review"], .kv-swatch[data-status="review"] { background: radial-gradient(circle, var(--ui-text-primary) 1.3px, transparent 1.4px) 0 0 / 4px 4px, var(--ui-bg-tertiary); }
.kv-seg[data-status="archived"], .kv-swatch[data-status="archived"] { background: color-mix(in srgb, var(--ui-text-primary) 12%, var(--ui-bg-tertiary)); }
.kv-seg[data-status="unknown"], .kv-swatch[data-status="unknown"] { background: var(--ui-stroke-secondary); }
.kv-legend { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 22px; }
.kv-legend-item { display: grid; grid-template-columns: 8px minmax(0, 1fr) auto; align-items: center; gap: 8px; padding: 6px 0; border-bottom: 1px solid var(--ui-stroke-quaternary); }
.kv-swatch { display: block; width: 8px; height: 8px; border-radius: 2px; }
.kv-legend-label { color: var(--ui-text-secondary); font-size: 11px; }
.kv-legend-value { font-family: var(--kv-mono); font-size: 10px; color: var(--ui-text-tertiary); white-space: nowrap; }
.kv-needs-group + .kv-needs-group { margin-top: 14px; }
.kv-subhead { display: flex; align-items: center; gap: 6px; margin-bottom: 3px; font-family: var(--kv-mono); font-size: 9px; line-height: 1.4; letter-spacing: .09em; text-transform: uppercase; color: var(--ui-text-tertiary); }
.kv-list { border-top: 1px solid var(--ui-stroke-tertiary); }
.kv-list-row { width: 100%; display: flex; align-items: flex-start; gap: 10px; padding: 11px 0; text-align: left; border-bottom: 1px solid var(--ui-stroke-quaternary); }
.kv-list-row:last-child { border-bottom: 0; }
button.kv-list-row:hover { background: color-mix(in srgb, var(--ui-text-primary) 3%, transparent); }
.kv-row-main { display: block; min-width: 0; flex: 1; }
.kv-row-title { display: block; font-size: 12px; line-height: 1.4; color: var(--ui-text-primary); overflow-wrap: anywhere; }
.kv-row-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-top: 4px; color: var(--ui-text-tertiary); font-size: 10.5px; }
.kv-run-elapsed { margin-left: auto; flex: none; font-family: var(--kv-mono); font-size: 11px; color: var(--ui-text-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; padding-top: 1px; }
.kv-pulse { flex: none; width: 6px; height: 6px; margin-top: 6px; border-radius: 50%; background: var(--ui-text-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ui-text-primary) 12%, transparent); animation: kv-pulse 2.4s ease-in-out infinite; }
@keyframes kv-pulse { 0%, 100% { opacity: .9; } 50% { opacity: .35; } }
.kv-event-list { overflow: hidden; border-top: 1px solid var(--ui-stroke-tertiary); }
.kv-event-row { display: grid; grid-template-columns: 68px 12px minmax(0, 1fr); gap: 9px; width: 100%; padding: 10px 0; text-align: left; border-bottom: 1px solid var(--ui-stroke-quaternary); }
.kv-event-row:last-child { border-bottom: 0; }
.kv-event-row:hover { background: color-mix(in srgb, var(--ui-text-primary) 3%, transparent); }
.kv-event-time { padding-top: 2px; font-family: var(--kv-mono); font-size: 10px; color: var(--ui-text-tertiary); white-space: nowrap; }
.kv-event-rail { position: relative; }
.kv-event-rail::before { content: ""; position: absolute; left: 50%; top: -10px; bottom: -10px; width: 1px; transform: translateX(-50%); background: var(--ui-stroke-tertiary); }
.kv-event-dot { position: absolute; left: 50%; top: 5px; width: 5px; height: 5px; transform: translateX(-50%); border-radius: 50%; border: 1px solid var(--ui-stroke-primary); background: var(--ui-bg-editor); }
.kv-event-body { min-width: 0; }
.kv-event-title { display: block; color: var(--ui-text-primary); font-size: 12px; line-height: 1.35; overflow-wrap: anywhere; }
.kv-event-line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 6px; margin-top: 4px; color: var(--ui-text-tertiary); font-size: 11px; line-height: 1.45; }
.kv-event-kind { color: var(--ui-text-tertiary); }
.kv-event-actor { color: var(--ui-text-primary); font-weight: 550; }
.kv-event-detail { color: var(--ui-text-secondary); overflow-wrap: anywhere; }
.kv-event-id { color: var(--ui-text-tertiary); font-size: 10px; }
.kv-event-row[data-kind="blocked"] .kv-event-dot,
.kv-event-row[data-kind="review_requested"] .kv-event-dot { background: var(--ui-text-primary); border-color: var(--ui-text-primary); }
.kv-event-row[data-kind="blocked"] .kv-event-kind { color: var(--ui-text-primary); }

/* status + labels */
.kv-status { display: inline-flex; align-items: center; gap: 5px; font-family: var(--kv-mono); font-size: 9.5px; line-height: 1.3; letter-spacing: .04em; text-transform: uppercase; color: var(--ui-text-secondary); white-space: nowrap; }
.kv-status-dot { flex: none; width: 5px; height: 5px; border-radius: 50%; border: 1px solid currentColor; }
.kv-status[data-status="running"] .kv-status-dot { background: currentColor; }
.kv-status[data-status="blocked"] .kv-status-dot { background: currentColor; }
.kv-status[data-status="done"] .kv-status-dot { background: currentColor; }
.kv-status[data-status="review"] .kv-status-dot { background: currentColor; }
.kv-status[data-status="archived"] .kv-status-dot { background: currentColor; opacity: .4; }
.kv-tag { display: inline-flex; align-items: center; height: 18px; max-width: 160px; padding: 0 6px; border-radius: 4px; background: var(--ui-bg-tertiary); color: var(--ui-text-secondary); font-family: var(--kv-mono); font-size: 9.5px; line-height: 1.2; letter-spacing: .01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kv-tag-strong { background: var(--ui-text-primary); color: var(--ui-bg-editor); font-weight: 600; }
.kv-tag-block { background: transparent; border: 1px solid var(--ui-stroke-secondary); color: var(--ui-text-secondary); }
.kv-id { display: inline-flex; align-items: center; height: 18px; padding: 0 5px; border-radius: 4px; background: var(--ui-bg-tertiary); color: var(--ui-text-tertiary); font-family: var(--kv-mono); font-size: 9.5px; line-height: 1; white-space: nowrap; }
.kv-avatar { flex: none; display: inline-grid; place-items: center; width: 19px; height: 19px; border: 1px solid var(--ui-stroke-tertiary); border-radius: 50%; background: var(--ui-bg-tertiary); color: var(--ui-text-secondary); font-family: var(--kv-mono); font-size: 8.5px; line-height: 1; text-transform: uppercase; }
.kv-avatar-lg { width: 31px; height: 31px; font-size: 11px; border-radius: 9px; }
.kv-assignee { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--ui-text-secondary); }
.kv-pill-count { display: inline-flex; align-items: center; height: 17px; padding: 0 6px; border: 1px solid var(--ui-stroke-tertiary); border-radius: 999px; font-family: var(--kv-mono); font-size: 9px; line-height: 1; color: var(--ui-text-tertiary); }

/* board */
.kv-board { display: flex; gap: 12px; align-items: stretch; flex: 1; min-height: 0; width: 100%; overflow-x: auto; padding-bottom: 10px; }
.kv-col { flex: 0 0 258px; width: 258px; min-height: 0; display: flex; flex-direction: column; border: 1px solid var(--ui-stroke-tertiary); border-radius: 12px; background: var(--ui-bg-card); overflow: hidden; }
.kv-col-head { flex: none; display: flex; align-items: center; gap: 8px; padding: 11px 13px; border-bottom: 1px solid var(--ui-stroke-tertiary); }
.kv-col-head .kv-status { flex: 1; }
.kv-col-count { font-family: var(--kv-mono); font-size: 9px; color: var(--ui-text-tertiary); border: 1px solid var(--ui-stroke-tertiary); border-radius: 999px; padding: 1px 6px; line-height: 1.4; font-variant-numeric: tabular-nums; }
.kv-col-body { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding: 10px; }
.kv-card { flex: none; display: flex; flex-direction: column; gap: 8px; width: 100%; padding: 12px; border: 1px solid var(--ui-stroke-secondary); border-radius: 9px; background: var(--ui-bg-editor); text-align: left; }
.kv-card:hover { background: var(--ui-bg-tertiary); border-color: var(--ui-stroke-primary); }
.kv-card[data-active="true"] { border-color: var(--ui-accent); box-shadow: 0 0 0 1px var(--ui-accent); }
.kv-card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.kv-card-id { font-family: var(--kv-mono); font-size: 9.5px; color: var(--ui-text-tertiary); }
.kv-card-title { font-size: 12px; line-height: 1.38; font-weight: 500; color: var(--ui-text-primary); overflow-wrap: anywhere; }
.kv-card-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }

/* controls + table */
.kv-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 14px; }
.kv-search { position: relative; display: flex; align-items: center; flex: 1 1 260px; max-width: 360px; }
.kv-search-icon { position: absolute; left: 10px; width: 10px; height: 10px; border: 1.5px solid var(--ui-text-tertiary); border-radius: 50%; pointer-events: none; }
.kv-search-icon::after { content: ""; position: absolute; width: 4px; height: 1.5px; background: var(--ui-text-tertiary); transform: rotate(45deg); right: -4px; bottom: 0; }
.kv-input { width: 100%; height: 32px; padding: 0 10px 0 28px; border: 1px solid var(--ui-stroke-tertiary); border-radius: 8px; background: var(--ui-bg-input, var(--ui-bg-card)); font-size: 12px; }
.kv-input::placeholder { color: var(--ui-text-quaternary); }
.kv-controls .kv-select { height: 32px; min-width: 112px; max-width: 185px; font-size: 11.5px; }
.kv-count-line { margin-left: auto; font-family: var(--kv-mono); font-size: 10px; color: var(--ui-text-tertiary); white-space: nowrap; }
.kv-table-wrap { border: 1px solid var(--ui-stroke-tertiary); border-radius: 12px; overflow: auto; background: var(--ui-bg-card); }
.kv-table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 12px; }
.kv-table th { position: sticky; top: 0; z-index: 1; padding: 10px 12px; text-align: left; background: var(--ui-bg-elevated, var(--ui-bg-card)); border-bottom: 1px solid var(--ui-stroke-tertiary); font-family: var(--kv-mono); font-size: 9px; line-height: 1.4; letter-spacing: .09em; text-transform: uppercase; color: var(--ui-text-tertiary); font-weight: 500; white-space: nowrap; }
.kv-table th:nth-child(1) { width: 44%; }
.kv-table th:nth-child(2) { width: 14%; }
.kv-table th:nth-child(3) { width: 14%; }
.kv-table th:nth-child(4) { width: 11%; }
.kv-table th:nth-child(5) { width: 17%; text-align: right; }
.kv-table td { padding: 10px 12px; border-bottom: 1px solid var(--ui-stroke-quaternary); vertical-align: middle; }
.kv-table td:nth-child(5) { text-align: right; }
.kv-table tr:last-child td { border-bottom: 0; }
.kv-table tbody tr { cursor: pointer; }
.kv-table tbody tr:hover { background: var(--ui-bg-tertiary); }
.kv-ticket-cell { display: flex; align-items: flex-start; gap: 8px; min-width: 0; }
.kv-ticket-title { color: var(--ui-text-primary); font-size: 12px; line-height: 1.4; overflow-wrap: anywhere; }
.kv-priority { display: inline-flex; align-items: center; height: 18px; padding: 0 5px; border: 1px solid var(--ui-stroke-tertiary); border-radius: 4px; font-family: var(--kv-mono); font-size: 9.5px; line-height: 1; color: var(--ui-text-tertiary); }
.kv-priority[data-strong="true"] { background: var(--ui-text-primary); color: var(--ui-bg-editor); border-color: transparent; font-weight: 600; }
.kv-activity-cell { font-family: var(--kv-mono); font-size: 10px; color: var(--ui-text-tertiary); white-space: nowrap; }

/* dependency graph */
.kv-graph-wrap { border: 1px solid var(--ui-stroke-tertiary); border-radius: 12px; background: var(--ui-bg-card); overflow: auto; max-height: 570px; }
.kv-graph { position: relative; margin: 0 auto; background-image: radial-gradient(circle, var(--ui-stroke-tertiary) 1px, transparent 1px); background-size: 18px 18px; }
.kv-graph-svg { position: absolute; inset: 0; overflow: visible; pointer-events: none; }
.kv-graph-edge { fill: none; stroke: var(--ui-stroke-primary); stroke-width: 1.3; opacity: .8; }
.kv-graph-node { position: absolute; display: flex; flex-direction: column; gap: 4px; padding: 9px 11px; border: 1px solid var(--ui-stroke-secondary); border-radius: 10px; background: var(--ui-bg-editor); text-align: left; overflow: hidden; }
.kv-graph-node .kv-status { font-size: 9px; }
.kv-graph-node:hover { border-color: var(--ui-stroke-primary); background: var(--ui-bg-tertiary); }
.kv-graph-node[data-active="true"] { border-color: var(--ui-accent); box-shadow: 0 0 0 1px var(--ui-accent); }
.kv-graph-node-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; }
.kv-graph-node-top .kv-status { flex: none; }
.kv-graph-node-id { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--kv-mono); font-size: 9px; color: var(--ui-text-tertiary); }
.kv-graph-node-title { font-size: 11.5px; line-height: 1.3; font-weight: 500; color: var(--ui-text-primary); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.kv-graph-node-foot { display: flex; align-items: center; gap: 5px; margin-top: auto; font-family: var(--kv-mono); font-size: 9px; color: var(--ui-text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kv-graph-legend { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 10px; color: var(--ui-text-tertiary); font-size: 11px; }

/* agents */
.kv-agent-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 14px; align-items: stretch; }
.kv-agent-card { min-width: 0; display: flex; flex-direction: column; padding: 15px 16px; border: 1px solid var(--ui-stroke-tertiary); border-radius: 12px; background: var(--ui-bg-card); }
.kv-agent-head { display: flex; align-items: center; gap: 10px; }
.kv-agent-identity { min-width: 0; flex: 1; }
.kv-agent-name { font-size: 13px; line-height: 1.3; font-weight: 600; overflow-wrap: anywhere; }
.kv-agent-sub { margin-top: 2px; font-family: var(--kv-mono); font-size: 9.5px; line-height: 1.4; letter-spacing: .03em; color: var(--ui-text-tertiary); }
.kv-agent-count { flex: none; font-family: var(--kv-mono); font-size: 9.5px; color: var(--ui-text-tertiary); white-space: nowrap; }
.kv-agent-stages { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 0; margin-top: 13px; padding: 10px 0 11px; border-top: 1px solid var(--ui-stroke-quaternary); border-bottom: 1px solid var(--ui-stroke-quaternary); }
.kv-stage { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.kv-stage b { font-size: 17px; line-height: 1; font-weight: 600; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.kv-stage span { font-family: var(--kv-mono); font-size: 8.5px; line-height: 1.4; letter-spacing: .06em; text-transform: uppercase; color: var(--ui-text-tertiary); }
.kv-stage[data-zero="true"] b { color: var(--ui-text-tertiary); opacity: .7; }
.kv-agent-runs { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-top: 10px; padding-top: 9px; border-top: 1px solid var(--ui-stroke-quaternary); color: var(--ui-text-tertiary); font-size: 11px; }
.kv-agent-runs span + span::before { content: "·"; margin-right: 8px; color: var(--ui-text-quaternary); }
.kv-run-stat-alert { color: var(--ui-text-primary); font-weight: 550; }
.kv-agent-tickets { display: grid; gap: 1px; margin-top: 8px; }
.kv-agent-ticket { display: flex; align-items: baseline; gap: 7px; width: 100%; padding: 5px 0; text-align: left; color: var(--ui-text-secondary); font-size: 11px; }
.kv-agent-ticket:hover { color: var(--ui-text-primary); }
.kv-agent-card .kv-empty-inline { margin-top: 8px; }
.kv-agent-more { margin-top: auto; padding-top: 8px; font-family: var(--kv-mono); font-size: 9px; color: var(--ui-text-tertiary); }

/* activity timeline */
.kv-day + .kv-day { margin-top: 18px; }
.kv-day-label { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; font-family: var(--kv-mono); font-size: 9.5px; line-height: 1.4; letter-spacing: .1em; text-transform: uppercase; color: var(--ui-text-tertiary); }
.kv-day-label::after { content: ""; flex: 1; height: 1px; background: var(--ui-stroke-tertiary); }
.kv-day .kv-event-row:last-child { border-bottom: 0; }

/* ticket drawer */
.kv-drawer-layer { position: absolute; inset: 0; z-index: 30; display: flex; justify-content: flex-end; background: color-mix(in srgb, var(--ui-text-primary) 28%, transparent); backdrop-filter: blur(2px); }
.kv-drawer { display: flex; flex-direction: column; width: min(760px, 96vw); height: 100%; min-height: 0; border-left: 1px solid var(--ui-stroke-secondary); background: var(--ui-bg-elevated, var(--ui-bg-card)); }
.kv-drawer-head { flex: none; padding: 20px 24px 15px; border-bottom: 1px solid var(--ui-stroke-tertiary); }
.kv-drawer-topline { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 10px; }
.kv-icon-btn { display: inline-grid; place-items: center; width: 28px; height: 28px; border: 1px solid var(--ui-stroke-tertiary); border-radius: 7px; background: var(--ui-bg-card); color: var(--ui-text-secondary); font-size: 16px; line-height: 1; }
.kv-icon-btn:hover { background: var(--ui-bg-tertiary); color: var(--ui-text-primary); }
.kv-drawer-close { margin-left: auto; }
.kv-drawer-title { margin-top: 10px; font-size: 20px; line-height: 1.2; font-weight: 600; letter-spacing: -.02em; overflow-wrap: anywhere; }
.kv-drawer-sub { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-top: 8px; font-size: 11px; color: var(--ui-text-tertiary); }
.kv-drawer-body { flex: 1; min-height: 0; overflow: auto; padding: 18px 24px 40px; }
.kv-props { display: flex; flex-wrap: wrap; gap: 11px 28px; padding-bottom: 4px; }
.kv-prop { min-width: 78px; }
.kv-prop-label { font-family: var(--kv-mono); font-size: 9px; line-height: 1.4; letter-spacing: .08em; text-transform: uppercase; color: var(--ui-text-tertiary); }
.kv-prop-value { margin-top: 3px; color: var(--ui-text-primary); font-size: 12px; overflow-wrap: anywhere; }
.kv-drawer-section { margin-top: 22px; padding-top: 16px; border-top: 1px solid var(--ui-stroke-tertiary); }
.kv-drawer-section:first-of-type { margin-top: 18px; }
.kv-drawer-section-head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.kv-drawer-section-head .kv-section-title { color: var(--ui-text-secondary); }
.kv-drawer-section-head .kv-pill-count { margin-left: 0; }
.kv-prose { padding: 13px 15px; border-radius: 8px; background: var(--ui-bg-tertiary); }
.kv-prose .kv-md { color: var(--ui-text-secondary); }
.kv-md { color: var(--ui-text-secondary); font-size: 12.5px; line-height: 1.6; overflow-wrap: anywhere; }
.kv-md-p { margin: 0 0 8px; }
.kv-md-p:last-child { margin-bottom: 0; }
.kv-md-heading { margin: 13px 0 5px; color: var(--ui-text-primary); font-size: 12.5px; font-weight: 600; }
.kv-md-heading:first-child { margin-top: 0; }
.kv-md-list { margin: 0 0 8px; padding: 0; list-style: none; }
.kv-md-list li { position: relative; margin: 3px 0; padding-left: 12px; }
.kv-md-list li::before { content: "–"; position: absolute; left: 0; color: var(--ui-text-quaternary); }
.kv-md-pre { margin: 0 0 9px; padding: 10px 11px; border: 1px solid var(--ui-stroke-tertiary); border-radius: 7px; background: var(--ui-bg-elevated, var(--ui-bg-card)); overflow-x: auto; font-family: var(--kv-mono); font-size: 11px; line-height: 1.5; color: var(--ui-text-secondary); white-space: pre; }
.kv-code { font-family: var(--kv-mono); font-size: .92em; padding: 1px 4px; border-radius: 4px; background: var(--ui-bg-tertiary); color: var(--ui-text-primary); }
.kv-dep-list { border-top: 1px solid var(--ui-stroke-quaternary); }
.kv-dep-row { display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 0; text-align: left; border-bottom: 1px solid var(--ui-stroke-quaternary); color: var(--ui-text-secondary); font-size: 11px; }
.kv-dep-row:last-child { border-bottom: 0; }
.kv-dep-row:hover { color: var(--ui-text-primary); }
.kv-dep-dir { font-family: var(--kv-mono); font-size: 9px; letter-spacing: .05em; text-transform: uppercase; color: var(--ui-text-quaternary); width: 42px; flex: none; }
.kv-dep-row .kv-status { margin-left: auto; }
.kv-run { padding: 11px 0; border-bottom: 1px solid var(--ui-stroke-quaternary); }
.kv-run:last-child { border-bottom: 0; }
.kv-run-head { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 10px; font-size: 11px; }
.kv-run-head .kv-mono { font-size: 10px; color: var(--ui-text-tertiary); }
.kv-run-summary { margin-top: 7px; }
.kv-comment { padding: 12px 0; border-bottom: 1px solid var(--ui-stroke-quaternary); }
.kv-comment:last-child { border-bottom: 0; padding-bottom: 0; }
.kv-comment-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.kv-comment-author { font-size: 11.5px; font-weight: 550; color: var(--ui-text-secondary); }
.kv-comment-time { margin-left: auto; font-family: var(--kv-mono); font-size: 10px; color: var(--ui-text-tertiary); }
.kv-comment-body { padding-left: 27px; }
.kv-attachment { display: flex; align-items: baseline; gap: 8px; padding: 9px 0; border-bottom: 1px solid var(--ui-stroke-quaternary); }
.kv-attachment:last-child { border-bottom: 0; }
.kv-attachment-name { font-size: 12px; color: var(--ui-text-primary); overflow-wrap: anywhere; }
.kv-attachment-meta { margin-top: 3px; display: flex; flex-wrap: wrap; gap: 4px 8px; color: var(--ui-text-tertiary); font-size: 10.5px; }
.kv-details > summary { display: flex; align-items: center; gap: 8px; cursor: pointer; list-style: none; }
.kv-details > summary::-webkit-details-marker { display: none; }
.kv-details > summary::before { content: "+"; display: inline-block; width: 10px; font-family: var(--kv-mono); font-size: 12px; color: var(--ui-text-quaternary); }
.kv-details[open] > summary::before { content: "–"; }
.kv-event-detail-row { display: flex; gap: 10px; padding: 9px 0; border-bottom: 1px solid var(--ui-stroke-quaternary); }
.kv-event-detail-row:last-child { border-bottom: 0; }
.kv-event-detail-kind { width: 92px; flex: none; font-family: var(--kv-mono); font-size: 9px; line-height: 1.5; letter-spacing: .04em; text-transform: uppercase; color: var(--ui-text-secondary); }
.kv-event-detail-body { min-width: 0; flex: 1; }
.kv-event-detail-time { font-family: var(--kv-mono); font-size: 9.5px; color: var(--ui-text-quaternary); }
.kv-payload-list { display: grid; gap: 4px; margin-top: 5px; font-family: var(--kv-mono); font-size: 10px; line-height: 1.5; color: var(--ui-text-tertiary); }
.kv-kv-key { color: var(--ui-text-quaternary); }

/* states */
.kv-error { max-width: 640px; margin: 46px auto 0; border: 1px solid var(--ui-stroke-secondary); border-radius: 12px; background: var(--ui-bg-card); padding: 20px 22px; }
.kv-error h2 { font-size: 16px; font-weight: 600; }
.kv-error p { margin-top: 8px; color: var(--ui-text-secondary); font-size: 12px; line-height: 1.55; }
.kv-error code { font-family: var(--kv-mono); font-size: 11px; color: var(--ui-text-tertiary); overflow-wrap: anywhere; }
.kv-btn { display: inline-flex; align-items: center; justify-content: center; height: 30px; padding: 0 11px; border: 1px solid var(--ui-stroke-secondary); border-radius: 7px; background: var(--ui-bg-card); color: var(--ui-text-primary); font-size: 12px; white-space: nowrap; }
.kv-btn:hover { background: var(--ui-bg-tertiary); }
.kv-loading { margin: 48px auto; max-width: 440px; color: var(--ui-text-tertiary); font-size: 12px; text-align: center; }
.kv-skeleton { height: 92px; margin-top: 12px; border: 1px solid var(--ui-stroke-tertiary); border-radius: 10px; background: var(--ui-bg-card); opacity: .6; }
.kv-empty-state { margin: 44px auto 0; max-width: 460px; text-align: center; color: var(--ui-text-tertiary); font-size: 12px; }

@media (prefers-reduced-motion: reduce) { .kv-pulse { animation: none; } }
@media (max-width: 980px) {
  .kv-overview-grid { grid-template-columns: minmax(0, 1fr); gap: 24px; }
  .kv-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .kv-summary-main { grid-column: span 2; }
  .kv-summary-cell:nth-child(odd) { border-left: 0; }
  .kv-summary-cell:nth-child(n+3) { border-top: 1px solid var(--ui-stroke-tertiary); }
}
@media (max-width: 820px) {
  .kv-header { padding: 16px 16px 0; }
  .kv-content { padding: 16px 16px 28px; }
  .kv-title { font-size: 21px; }
  .kv-header-actions { margin-left: 0; }
  .kv-tabs { margin-top: 12px; }
  .kv-legend { grid-template-columns: minmax(0, 1fr); }
  .kv-table th:nth-child(1) { width: 52%; }
  .kv-table th:nth-child(5) { display: none; }
  .kv-table td:nth-child(5) { display: none; }
  .kv-table th:nth-child(3), .kv-table td:nth-child(3) { width: 20%; }
  .kv-drawer-head, .kv-drawer-body { padding-left: 16px; padding-right: 16px; }
}
`

function installStyle() {
  const el = document.createElement('style')
  el.setAttribute('data-plugin-style', 'kanban-viewer')
  el.textContent = CSS
  document.head.appendChild(el)
  return () => el.remove()
}

// ---------- formatting helpers ----------

function toNum(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function epochSec(value) {
  let n = toNum(value)
  if (Math.abs(n) > 1e12) n /= 1000
  return n
}

function fmtWhen(value) {
  const sec = epochSec(value)
  if (!sec) return '—'
  const d = new Date(sec * 1000)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function fmtClock(value) {
  const sec = epochSec(value)
  if (!sec) return '—'
  const d = new Date(sec * 1000)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function fmtElapsed(seconds) {
  const s = Math.max(0, Math.round(toNum(seconds)))
  if (s < 60) return s + 's'
  const m = Math.floor(s / 60)
  if (m < 60) return m + 'm ' + (s % 60) + 's'
  const h = Math.floor(m / 60)
  if (h < 24) return h + 'h ' + (m % 60) + 'm'
  const d = Math.floor(h / 24)
  return d + 'd ' + (h % 24) + 'h'
}

function fmtDuration(start, end) {
  const a = epochSec(start)
  if (!a) return '—'
  const b = epochSec(end)
  return fmtElapsed((b || Date.now() / 1000) - a)
}

function fmtBytes(value) {
  let n = toNum(value)
  if (n < 1024) return n + ' B'
  n /= 1024
  if (n < 1024) return n.toFixed(1) + ' KB'
  n /= 1024
  return n.toFixed(1) + ' MB'
}

function truncate(value, max) {
  const text = value === null || value === undefined ? '' : String(value)
  if (text.length <= max) return text
  return text.slice(0, Math.max(0, max - 1)).replace(/\s+$/, '') + '…'
}

function statusLabel(status) {
  const key = String(status || 'unknown')
  return STATUS_LABEL[key] || key.replace(/_/g, ' ')
}

function statusesInOrder(snapshot) {
  const meta = snapshot && snapshot.meta && Array.isArray(snapshot.meta.status_order) ? snapshot.meta.status_order : STATUS_ORDER
  const present = new Set((snapshot && snapshot.tasks ? snapshot.tasks : []).map(t => String(t.status || 'unknown')))
  const out = meta.filter(s => s !== 'archived' || present.has('archived'))
  for (const status of present) {
    if (!out.includes(status)) out.push(status)
  }
  return out
}

function payloadValueText(key, value) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') {
    try { return JSON.stringify(value) } catch (_error) { return String(value) }
  }
  const numeric = Number(value)
  const timeKey = /(_at$|^until$|^deadline$|^scheduled|^expires?$|^started|^ended|^created)/i.test(String(key || ''))
  if (timeKey && Number.isFinite(numeric) && Math.abs(numeric) > 1e8) return fmtWhen(numeric)
  return String(value)
}

function shortPayload(payload) {
  if (payload === null || payload === undefined || payload === '') return ''
  if (typeof payload === 'string') return truncate(payload.replace(/\s+/g, ' '), 120)
  if (typeof payload === 'object') {
    const entries = Object.entries(payload).filter(([k, v]) => {
      if (v === null || v === undefined || v === '') return false
      if (k === 'title' || k === 'size') return false
      if (k === 'reviewer' && payload.review_requested) return false
      return true
    })
    if (!entries.length) return ''
    const text = entries.map(([k, v]) => k + ' ' + payloadValueText(k, v)).join(' · ')
    return truncate(text.replace(/\s+/g, ' '), 140)
  }
  return truncate(String(payload), 120)
}

function payloadItems(payload) {
  if (payload === null || payload === undefined || payload === '') return []
  if (typeof payload !== 'object') return [['value', String(payload)]]
  return Object.entries(payload).map(([k, v]) => {
    let text
    if (v && typeof v === 'object') {
      try { text = JSON.stringify(v, null, 2) } catch (_error) { text = String(v) }
    } else {
      text = payloadValueText(k, v)
    }
    return [k, text]
  })
}

function Markdown({ text, empty }) {
  const source = text === null || text === undefined ? '' : String(text)
  if (!source.trim()) return jsx('div', { className: 'kv-md kv-muted', children: empty || 'Nothing here.' })
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  const blocks = []
  let para = []
  let bullets = []
  let idx = 0

  function inline(value, keyBase) {
    const parts = String(value).split(/(`[^`]+`|\*\*[^*]+\*\*)/g).filter(Boolean)
    return parts.map((part, i) => {
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return jsx('code', { className: 'kv-code', children: part.slice(1, -1) }, keyBase + '-c' + i)
      }
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return jsx('strong', { children: part.slice(2, -2) }, keyBase + '-b' + i)
      }
      return part
    })
  }

  function flushPara() {
    if (!para.length) return
    blocks.push(jsx('p', { className: 'kv-md-p', children: inline(para.join(' '), 'p' + idx) }, 'p' + idx))
    idx += 1
    para = []
  }

  function flushBullets() {
    if (!bullets.length) return
    blocks.push(jsx('ul', { className: 'kv-md-list', children: bullets.map((item, i) => jsx('li', { children: inline(item, 'l' + idx + '-' + i) }, i)) }, 'ul' + idx))
    idx += 1
    bullets = []
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    const fence = line.trim().startsWith('```')
    if (fence) {
      flushPara(); flushBullets()
      const code = []
      i += 1
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        code.push(lines[i])
        i += 1
      }
      blocks.push(jsx('pre', { className: 'kv-md-pre', children: code.join('\n') }, 'pre' + idx))
      idx += 1
      continue
    }
    if (/^\s{0,3}#{1,4}\s+/.test(line)) {
      flushPara(); flushBullets()
      blocks.push(jsx('div', { className: 'kv-md-heading', children: inline(line.replace(/^\s{0,3}#{1,4}\s+/, ''), 'h' + idx) }, 'h' + idx))
      idx += 1
      continue
    }
    if (/^\s*[-*]\s+/.test(line)) {
      flushPara()
      bullets.push(line.replace(/^\s*[-*]\s+/, ''))
      continue
    }
    if (!line.trim()) {
      flushPara(); flushBullets()
      continue
    }
    flushBullets()
    para.push(line.trim())
  }
  flushPara(); flushBullets()
  return jsx('div', { className: 'kv-md', children: blocks })
}

// ---------- data ----------

function useScope() {
  return useValue(host.state.connectionId) || 'local'
}

function withBoard(path, slug) {
  return slug ? path + '?board=' + encodeURIComponent(slug) : path
}

function fetchBoards() {
  return rest('/boards')
}

function fetchSnapshot(boardSlug) {
  return rest(withBoard('/snapshot', boardSlug))
}

function fetchTask(taskId, boardSlug) {
  return rest(withBoard('/tasks/' + encodeURIComponent(taskId), boardSlug))
}

function taskAddress(task) {
  return task ? String(task.id) + ' · ' + statusLabel(task.status) : ''
}

// ---------- shared UI ----------

function initial(name) {
  const text = String(name || '').trim()
  return text ? text.charAt(0).toUpperCase() : '·'
}

function Avatar({ name, large }) {
  return jsx('span', {
    className: 'kv-avatar' + (large ? ' kv-avatar-lg' : ''),
    title: name || 'unassigned',
    children: initial(name)
  })
}

function Tag({ children, strong, block }) {
  return jsx('span', {
    className: 'kv-tag' + (strong ? ' kv-tag-strong' : '') + (block ? ' kv-tag-block' : ''),
    children
  })
}

function plural(count, word) {
  const n = toNum(count)
  return n + ' ' + word + (n === 1 ? '' : 's')
}

const EVENT_LABEL = {
  commented: 'commented',
  claimed: 'claimed',
  created: 'created',
  attached: 'attached',
  attachment_removed: 'removed attachment',
  review_requested: 'requested review',
  blocked: 'blocked',
  completed: 'completed',
  linked: 'linked',
  unlinked: 'unlinked',
  scheduled: 'scheduled',
  triaged: 'triaged'
}

function eventInfo(event) {
  const kind = String((event && event.kind) || 'event')
  const payload = event && event.payload && typeof event.payload === 'object' ? event.payload : {}
  const pick = (...keys) => {
    for (const key of keys) {
      const value = payload[key]
      if (value !== undefined && value !== null && value !== '') return value
    }
    return ''
  }
  let actor = pick('profile', 'assignee', 'author', 'actor', 'reviewer', 'uploaded_by', 'by')
  let detail = ''
  if (kind === 'commented') {
    actor = pick('author', 'profile')
    detail = payload.body ? '“' + truncate(String(payload.body).replace(/\s+/g, ' '), 96) + '”' : ''
  } else if (kind === 'claimed') {
    actor = pick('profile', 'assignee')
  } else if (kind === 'created') {
    actor = pick('assignee', 'author', 'profile')
    detail = payload.triage ? 'parked in triage' : ''
  } else if (kind === 'attached' || kind === 'attachment_removed') {
    actor = pick('uploaded_by', 'author', 'profile')
    detail = payload.filename ? truncate(String(payload.filename), 72) : ''
  } else if (kind === 'review_requested') {
    actor = pick('reviewer', 'profile', 'author')
  } else if (kind === 'blocked') {
    actor = pick('profile', 'author')
    detail = payload.reason ? truncate(String(payload.reason).replace(/\s+/g, ' '), 96) : String(payload.kind || '').replace(/_/g, ' ')
  } else if (kind === 'completed') {
    actor = pick('profile', 'author')
    detail = payload.summary ? truncate(String(payload.summary).replace(/\s+/g, ' '), 96) : ''
  } else if (kind === 'scheduled') {
    const until = pick('until', 'scheduled_at', 'scheduled_for')
    if (until) detail = 'until ' + fmtWhen(until)
  } else if (kind === 'linked' || kind === 'unlinked') {
    actor = pick('actor', 'profile', 'author')
    const parent = pick('parent', 'parent_id', 'from')
    const child = pick('child', 'child_id', 'to')
    if (parent && parent !== String(event && event.task_id || '')) detail = 'from ' + parent
    else if (child && child !== String(event && event.task_id || '')) detail = 'to ' + child
    else if (parent || child) detail = (parent || '?') + ' → ' + (child || '?')
  } else if (!detail) {
    detail = shortPayload(payload)
  }
  return {
    label: EVENT_LABEL[kind] || kind.replace(/_/g, ' '),
    actor: String(actor || ''),
    detail: String(detail || '')
  }
}

function dayKey(timestamp) {
  const sec = epochSec(timestamp)
  if (!sec) return 'unknown'
  const d = new Date(sec * 1000)
  if (Number.isNaN(d.getTime())) return 'unknown'
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

function dayLabel(timestamp) {
  const sec = epochSec(timestamp)
  if (!sec) return 'Undated'
  const d = new Date(sec * 1000)
  if (Number.isNaN(d.getTime())) return 'Undated'
  const now = new Date()
  const today = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0')
  const yesterdayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  const yesterday = yesterdayDate.getFullYear() + '-' + String(yesterdayDate.getMonth() + 1).padStart(2, '0') + '-' + String(yesterdayDate.getDate()).padStart(2, '0')
  const key = dayKey(timestamp)
  const date = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  if (key === today) return 'Today · ' + date
  if (key === yesterday) return 'Yesterday · ' + date
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

function EventRow({ event, onOpen }) {
  const info = eventInfo(event)
  const title = event.task_title || event.task_id || 'Unknown task'
  return jsxs('button', {
    type: 'button',
    className: 'kv-event-row',
    'data-kind': String(event.kind || 'event'),
    onClick: () => event.task_id && onOpen(event.task_id),
    children: [
      jsx('span', { className: 'kv-event-time', children: fmtClock(event.created_at) }),
      jsx('span', { className: 'kv-event-rail', children: jsx('span', { className: 'kv-event-dot' }) }),
      jsxs('span', {
        className: 'kv-event-body',
        children: [
          jsx('span', { className: 'kv-event-title', children: title }),
          jsxs('span', {
            className: 'kv-event-line',
            children: [
              info.actor ? jsx('span', { className: 'kv-event-actor', children: info.actor }) : null,
              jsx('span', { className: 'kv-event-kind', children: info.label }),
              info.detail ? jsx('span', { className: 'kv-event-detail', children: truncate(info.detail, 88) }) : null,
              event.task_id ? jsx('span', { className: 'kv-event-id kv-mono', children: event.task_id }) : null
            ]
          })
        ]
      })
    ]
  }, event.id)
}

function Status({ status }) {
  const key = String(status || 'unknown')
  return jsxs('span', {
    className: 'kv-status',
    'data-status': key,
    children: [jsx('span', { className: 'kv-status-dot' }), statusLabel(key)]
  })
}

function Section({ title, count, children }) {
  return jsxs('section', {
    className: 'kv-section',
    children: [
      jsxs('div', {
        className: 'kv-section-head',
        children: [
          jsx('h2', { className: 'kv-section-title', children: title }),
          count === undefined || count === null ? null : jsx('span', { className: 'kv-section-count', children: count })
        ]
      }),
      children
    ]
  })
}

function TaskListRow({ task, onOpen, detail }) {
  return jsx('button', {
    type: 'button',
    className: 'kv-list-row',
    onClick: () => onOpen(task.id),
    children: jsxs('span', {
      className: 'kv-row-main',
      children: [
        jsx('span', { className: 'kv-row-title', children: task.title || '(untitled)' }),
        jsxs('span', {
          className: 'kv-row-meta',
          children: [
            jsx('span', { className: 'kv-mono', children: task.id }),
            task.assignee ? jsx('span', { children: task.assignee }) : null,
            toNum(task.priority) ? jsx('span', { className: 'kv-mono', children: 'P' + task.priority }) : null,
            detail ? jsx('span', { children: detail }) : null
          ]
        })
      ]
    })
  }, task.id)
}

// ---------- overview ----------

function OverviewView({ snapshot, onOpen }) {
  const tasks = snapshot.tasks || []
  const counts = snapshot.counts || {}
  const total = toNum(counts.total)
  const byStatus = counts.by_status || {}
  const activeRuns = snapshot.active_runs || []
  const statuses = statusesInOrder(snapshot)
  const shownStatuses = statuses.filter(status => toNum(byStatus[status]) > 0)
  const now = toNum(snapshot.meta && snapshot.meta.generated_at) || Date.now() / 1000
  const blocked = tasks.filter(t => t.status === 'blocked')
  const review = tasks.filter(t => t.status === 'review')
  const recent = snapshot.recent_events || []

  const cells = [
    { label: 'Active runs', value: activeRuns.length, detail: activeRuns.length ? plural(activeRuns.length, 'worker') + ' in flight' : 'nothing running', alert: false, open: null },
    { label: 'Blocked', value: blocked.length, detail: blocked.length ? 'needs attention' : 'clear', alert: true, open: blocked.length ? 'board' : null },
    { label: 'Review', value: review.length, detail: review.length ? 'waiting on review' : 'clear', alert: true, open: review.length ? 'board' : null },
    { label: 'Done', value: toNum(byStatus.done), detail: 'completed tickets', alert: false, open: toNum(byStatus.done) ? 'board' : null }
  ]

  const groups = [
    { status: 'blocked', label: 'Blocked', items: blocked },
    { status: 'review', label: 'In review', items: review }
  ].filter(group => group.items.length)

  return jsxs(Fragment, {
    children: [
      jsxs('section', {
        className: 'kv-summary',
        children: [
          jsxs('div', {
            className: 'kv-summary-main',
            children: [
              jsx('div', { className: 'kv-summary-label', children: 'Tickets' }),
              jsx('div', { className: 'kv-summary-number', children: total }),
              jsx('div', { className: 'kv-summary-detail', children: statuses.length + ' columns · ' + toNum(byStatus.done) + ' done' })
            ]
          }),
          ...cells.map(cell => jsxs('button', {
            type: 'button',
            className: 'kv-summary-cell',
            disabled: !cell.open,
            onClick: cell.open ? () => onOpen(null, cell.open) : undefined,
            children: [
              jsxs('span', {
                className: 'kv-summary-label',
                children: [
                  cell.alert && cell.value > 0 ? jsx('span', { className: 'kv-indicator' }) : null,
                  cell.label
                ]
              }),
              jsx('span', { className: 'kv-summary-number', children: cell.value }),
              jsx('span', { className: 'kv-summary-detail', children: cell.detail })
            ]
          }, cell.label))
        ]
      }),
      jsxs('div', {
        className: 'kv-overview-grid',
        children: [
          jsxs('div', {
            className: 'kv-column-stack',
            children: [
              jsxs(Section, {
                title: 'Status distribution',
                count: total + (total === 1 ? ' ticket' : ' tickets'),
                children: total ? jsxs(Fragment, {
                  children: [
                    jsx('div', {
                      className: 'kv-stack-bar',
                      children: shownStatuses.map(status => {
                        const count = toNum(byStatus[status])
                        return jsx('span', {
                          className: 'kv-seg',
                          'data-status': status,
                          style: { flex: count + ' 1 0' },
                          title: statusLabel(status) + ': ' + count
                        }, status)
                      })
                    }),
                    jsx('div', {
                      className: 'kv-legend',
                      children: shownStatuses.map(status => {
                        const count = toNum(byStatus[status])
                        const pct = total ? Math.round((count / total) * 100) : 0
                        return jsxs('div', {
                          className: 'kv-legend-item',
                          children: [
                            jsx('span', { className: 'kv-swatch', 'data-status': status }),
                            jsx('span', { className: 'kv-legend-label', children: statusLabel(status) }),
                            jsx('span', { className: 'kv-legend-value', children: count + ' · ' + pct + '%' })
                          ]
                        }, status)
                      })
                    })
                  ]
                }) : jsx('div', { className: 'kv-empty-inline', children: 'No tickets on this board yet.' })
              }),
              jsxs(Section, {
                title: 'Needs attention',
                count: blocked.length + review.length,
                children: groups.length ? groups.map(group => jsxs('div', {
                  className: 'kv-needs-group',
                  children: [
                    jsxs('div', {
                      className: 'kv-subhead',
                      children: [jsx(Status, { status: group.status }), jsx('span', { className: 'kv-section-count', children: group.items.length })]
                    }),
                    jsx('div', {
                      className: 'kv-list',
                      children: group.items.slice(0, 8).map(task => jsx(TaskListRow, {
                        task,
                        onOpen,
                        detail: group.status === 'blocked' && (task.block_kind || task.last_failure_error) ? truncate(String(task.block_kind || task.last_failure_error).replace(/_/g, ' '), 72) : undefined
                      }, task.id))
                    })
                  ]
                }, group.status)) : jsx('div', { className: 'kv-empty-inline', children: 'Nothing blocked or waiting for review.' })
              })
            ]
          }),
          jsxs('div', {
            className: 'kv-column-stack',
            children: [
              jsxs(Section, {
                title: 'Active runs',
                count: activeRuns.length,
                children: activeRuns.length ? jsx('div', {
                  className: 'kv-list',
                  children: activeRuns.map(run => jsxs('button', {
                    type: 'button',
                    className: 'kv-list-row',
                    onClick: () => onOpen(run.task_id),
                    children: [
                      jsx('span', { className: 'kv-pulse' }),
                      jsxs('span', {
                        className: 'kv-row-main',
                        children: [
                          jsx('span', { className: 'kv-row-title', children: run.task_title || run.task_id || 'Unknown task' }),
                          jsxs('span', {
                            className: 'kv-row-meta',
                            children: [
                              jsx('span', { className: 'kv-mono', children: run.task_id }),
                              run.profile ? jsx('span', { children: run.profile }) : null,
                              run.last_heartbeat_at ? jsx('span', { children: 'heartbeat ' + fmtElapsed(Math.max(0, now - epochSec(run.last_heartbeat_at))) + ' ago' }) : null
                            ]
                          })
                        ]
                      }),
                      jsx('span', { className: 'kv-run-elapsed', children: fmtDuration(run.started_at, now) })
                    ]
                  }, run.id))
                }) : jsx('div', { className: 'kv-empty-inline', children: 'No runs in flight.' })
              }),
              jsxs(Section, {
                title: 'Recent activity',
                count: recent.length,
                children: recent.length ? jsx('div', {
                  className: 'kv-event-list',
                  children: recent.slice(0, 5).map(event => jsx(EventRow, { event, onOpen }, event.id))
                }) : jsx('div', { className: 'kv-empty-inline', children: 'No activity recorded yet.' })
              })
            ]
          })
        ]
      })
    ]
  })
}

// ---------- board ----------

function BoardView({ snapshot, onOpen, selectedTaskId }) {
  const tasks = snapshot.tasks || []
  if (!tasks.length) {
    return jsx('div', { className: 'kv-empty-state', children: 'This board has no tickets yet. Create one through Hermes Kanban or your agents.' })
  }
  const statuses = statusesInOrder(snapshot)
  return jsx('div', {
    className: 'kv-board',
    children: statuses.map(status => {
      const list = tasks.filter(t => String(t.status || 'unknown') === status).slice()
      list.sort((a, b) => {
        if (status === 'done' || status === 'archived') return toNum(b.completed_at) - toNum(a.completed_at)
        if (toNum(b.priority) !== toNum(a.priority)) return toNum(b.priority) - toNum(a.priority)
        return toNum(a.created_at) - toNum(b.created_at)
      })
      return jsxs('div', {
        className: 'kv-col',
        'data-status': status,
        children: [
          jsxs('div', {
            className: 'kv-col-head',
            children: [jsx(Status, { status }), jsx('span', { className: 'kv-col-count', children: list.length })]
          }),
          jsx('div', {
            className: 'kv-col-body',
            children: list.length ? list.map(task => jsxs('button', {
              type: 'button',
              className: 'kv-card',
              'data-active': selectedTaskId === task.id ? 'true' : 'false',
              onClick: () => onOpen(task.id),
              children: [
                jsxs('span', {
                  className: 'kv-card-top',
                  children: [
                    jsx('span', { className: 'kv-card-id', children: task.id }),
                    toNum(task.priority) ? jsx(Tag, { strong: true, children: 'P' + task.priority }) : null
                  ]
                }),
                jsx('span', { className: 'kv-card-title', children: task.title || '(untitled)' }),
                jsxs('span', {
                  className: 'kv-card-foot',
                  children: [
                    task.assignee ? jsx(Tag, { children: task.assignee }) : jsx('span', { className: 'kv-faint', children: 'unassigned' }),
                    task.branch_name ? jsx(Tag, { children: truncate(task.branch_name, 26) }) : null,
                    task.block_kind ? jsx(Tag, { block: true, children: truncate(String(task.block_kind).replace(/_/g, ' '), 28) }) : null
                  ]
                })
              ]
            }, task.id)) : jsx('div', { className: 'kv-empty-panel', children: 'No tickets' })
          })
        ]
      }, status)
    })
  })
}

// ---------- tickets ----------

function TicketsView({ snapshot, onOpen }) {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [assigneeFilter, setAssigneeFilter] = useState('all')
  const [sortBy, setSortBy] = useState('updated')
  const tasks = snapshot.tasks || []
  const statuses = statusesInOrder(snapshot)
  const assignees = Array.from(new Set(tasks.map(t => String(t.assignee || '')))).filter(Boolean).sort((a, b) => a.localeCompare(b))
  const needle = query.trim().toLowerCase()
  const filtered = tasks.filter(task => {
    if (statusFilter !== 'all' && String(task.status) !== statusFilter) return false
    if (assigneeFilter !== 'all' && String(task.assignee || '') !== assigneeFilter) return false
    if (!needle) return true
    return [task.id, task.title, task.assignee, task.branch_name, task.created_by].some(v => String(v || '').toLowerCase().includes(needle))
  })
  filtered.sort((a, b) => {
    if (sortBy === 'created') return toNum(b.created_at) - toNum(a.created_at)
    if (sortBy === 'priority') return toNum(b.priority) - toNum(a.priority) || toNum(b.created_at) - toNum(a.created_at)
    if (sortBy === 'title') return String(a.title || '').localeCompare(String(b.title || ''))
    return toNum(b.last_activity_at) - toNum(a.last_activity_at)
  })

  return jsxs(Fragment, {
    children: [
      jsxs('div', {
        className: 'kv-controls',
        children: [
          jsxs('label', {
            className: 'kv-search',
            children: [
              jsx('span', { className: 'kv-search-icon' }),
              jsx('input', {
                className: 'kv-input',
                type: 'search',
                placeholder: 'Search tickets',
                value: query,
                onChange: e => setQuery(e.target.value),
                'aria-label': 'Search tickets'
              })
            ]
          }),
          jsx('select', {
            className: 'kv-select',
            value: statusFilter,
            onChange: e => setStatusFilter(e.target.value),
            'aria-label': 'Filter by status',
            children: [jsx('option', { value: 'all', children: 'All statuses' }, 'all'), ...statuses.map(s => jsx('option', { value: s, children: statusLabel(s) }, s))]
          }),
          jsx('select', {
            className: 'kv-select',
            value: assigneeFilter,
            onChange: e => setAssigneeFilter(e.target.value),
            'aria-label': 'Filter by assignee',
            children: [jsx('option', { value: 'all', children: 'All assignees' }, 'all'), ...assignees.map(a => jsx('option', { value: a, children: a }, a))]
          }),
          jsx('select', {
            className: 'kv-select',
            value: sortBy,
            onChange: e => setSortBy(e.target.value),
            'aria-label': 'Sort tickets',
            children: [
              jsx('option', { value: 'updated', children: 'Latest activity' }, 'updated'),
              jsx('option', { value: 'created', children: 'Newest' }, 'created'),
              jsx('option', { value: 'priority', children: 'Priority' }, 'priority'),
              jsx('option', { value: 'title', children: 'Title A–Z' }, 'title')
            ]
          }),
          jsx('span', { className: 'kv-count-line', children: filtered.length + ' / ' + tasks.length })
        ]
      }),
      jsx('div', {
        className: 'kv-table-wrap',
        children: filtered.length ? jsxs('table', {
          className: 'kv-table',
          children: [
            jsx('thead', {
              children: jsxs('tr', {
                children: [
                  jsx('th', { children: 'Ticket' }),
                  jsx('th', { children: 'Status' }),
                  jsx('th', { children: 'Assignee' }),
                  jsx('th', { children: 'Priority' }),
                  jsx('th', { children: 'Activity' })
                ]
              })
            }),
            jsx('tbody', {
              children: filtered.map(task => jsxs('tr', {
                onClick: () => onOpen(task.id),
                tabIndex: 0,
                onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(task.id) } },
                children: [
                  jsx('td', {
                    children: jsxs('div', {
                      className: 'kv-ticket-cell',
                      children: [
                        jsx('span', { className: 'kv-id', children: task.id }),
                        jsx('span', { className: 'kv-ticket-title', children: task.title || '(untitled)' })
                      ]
                    })
                  }),
                  jsx('td', { children: jsx(Status, { status: task.status }) }),
                  jsx('td', {
                    children: task.assignee ? jsxs('span', {
                      className: 'kv-assignee',
                      children: [jsx(Avatar, { name: task.assignee }), task.assignee]
                    }) : jsx('span', { className: 'kv-faint', children: '—' })
                  }),
                  jsx('td', {
                    children: toNum(task.priority) ? jsx('span', {
                      className: 'kv-priority',
                      'data-strong': toNum(task.priority) >= 2 ? 'true' : 'false',
                      children: 'P' + task.priority
                    }) : jsx('span', { className: 'kv-faint', children: '—' })
                  }),
                  jsx('td', { className: 'kv-activity-cell', children: fmtWhen(task.last_activity_at || task.created_at) })
                ]
              }, task.id))
            })
          ]
        }) : jsx('div', { className: 'kv-empty-panel', children: 'No tickets match this filter.' })
      })
    ]
  })
}

// ---------- dependencies ----------

function buildGraphLayout(snapshot) {
  const tasks = snapshot.tasks || []
  const byId = new Map(tasks.map(t => [String(t.id), t]))
  const edges = (snapshot.links || [])
    .filter(pair => Array.isArray(pair) && pair[0] && pair[1] && byId.has(String(pair[0])) && byId.has(String(pair[1])))
    .map(pair => [String(pair[0]), String(pair[1])])
  const linked = new Set()
  for (const pair of edges) { linked.add(pair[0]); linked.add(pair[1]) }
  const linkedTasks = tasks.filter(t => linked.has(String(t.id)))
  const unlinked = tasks.filter(t => !linked.has(String(t.id)))
  if (!linkedTasks.length) return { linkedTasks, unlinked, positions: new Map(), paths: [], width: 0, height: 0, edges, maxDepth: 0 }

  const depth = new Map(linkedTasks.map(t => [String(t.id), 0]))
  for (let pass = 0; pass < linkedTasks.length; pass += 1) {
    let changed = false
    for (const [parentId, childId] of edges) {
      const parentDepth = depth.get(parentId)
      const childDepth = depth.get(childId)
      if (parentDepth === undefined || childDepth === undefined) continue
      if (parentDepth + 1 > childDepth) {
        depth.set(childId, Math.min(parentDepth + 1, linkedTasks.length))
        changed = true
      }
    }
    if (!changed) break
  }

  const NODE_W = 232
  const NODE_H = 84
  const GAP_X = 64
  const GAP_Y = 15
  const PAD = 28
  const maxDepth = Math.max(0, ...Array.from(depth.values()))
  const levels = new Map()
  for (const task of linkedTasks) {
    const d = depth.get(String(task.id)) || 0
    if (!levels.has(d)) levels.set(d, [])
    levels.get(d).push(task)
  }

  const positions = new Map()
  let maxRow = 0
  for (let d = 0; d <= maxDepth; d += 1) {
    const level = (levels.get(d) || []).slice()
    const items = level.map(task => {
      const parentYs = edges.filter(edge => edge[1] === String(task.id)).map(edge => positions.get(edge[0])).filter(Boolean).map(pos => pos.y)
      return {
        task,
        desired: parentYs.length ? parentYs.reduce((sum, y) => sum + y, 0) / parentYs.length : null
      }
    })
    items.sort((a, b) => {
      if (a.desired !== null && b.desired !== null) return a.desired - b.desired
      if (a.desired !== null) return -1
      if (b.desired !== null) return 1
      return toNum(a.task.created_at) - toNum(b.task.created_at) || String(a.task.id).localeCompare(String(b.task.id))
    })
    const usedRows = new Set()
    for (const item of items) {
      let row = 0
      if (item.desired !== null) row = Math.max(0, Math.round((item.desired - PAD) / (NODE_H + GAP_Y)))
      while (usedRows.has(row)) row += 1
      usedRows.add(row)
      positions.set(String(item.task.id), { x: PAD + d * (NODE_W + GAP_X), y: PAD + row * (NODE_H + GAP_Y), row })
      maxRow = Math.max(maxRow, row)
    }
  }

  const paths = []
  for (const [parentId, childId] of edges) {
    const a = positions.get(parentId)
    const b = positions.get(childId)
    if (!a || !b) continue
    const x1 = a.x + NODE_W
    const y1 = a.y + NODE_H / 2
    const x2 = b.x - 2
    const y2 = b.y + NODE_H / 2
    const dx = Math.max(28, (x2 - x1) * 0.55)
    paths.push({
      key: parentId + '>' + childId,
      d: 'M ' + x1 + ' ' + y1 + ' C ' + (x1 + dx) + ' ' + y1 + ', ' + (x2 - dx) + ' ' + y2 + ', ' + x2 + ' ' + y2
    })
  }
  return {
    linkedTasks,
    unlinked,
    positions,
    paths,
    edges,
    maxDepth,
    width: PAD * 2 + (maxDepth + 1) * NODE_W + maxDepth * GAP_X,
    height: PAD * 2 + Math.max(1, maxRow + 1) * NODE_H + Math.max(0, maxRow) * GAP_Y,
    nodeWidth: NODE_W,
    nodeHeight: NODE_H
  }
}

function LinksView({ snapshot, onOpen, selectedTaskId }) {
  const graph = buildGraphLayout(snapshot)
  const byId = new Map((snapshot.tasks || []).map(t => [String(t.id), t]))

  return jsxs(Fragment, {
    children: [
      jsxs(Section, {
        title: 'Dependency graph',
        count: graph.edges.length + (graph.edges.length === 1 ? ' link' : ' links'),
        children: graph.linkedTasks.length ? jsxs(Fragment, {
          children: [
            jsx('div', {
              className: 'kv-graph-wrap',
              children: jsxs('div', {
                className: 'kv-graph',
                style: { width: graph.width + 'px', height: graph.height + 'px' },
                children: [
                  jsxs('svg', {
                    className: 'kv-graph-svg',
                    width: graph.width,
                    height: graph.height,
                    viewBox: '0 0 ' + graph.width + ' ' + graph.height,
                    'aria-hidden': 'true',
                    children: [
                      jsx('defs', {
                        children: jsx('marker', {
                          id: 'kv-graph-arrow',
                          markerWidth: 8,
                          markerHeight: 8,
                          refX: 6.5,
                          refY: 4,
                          orient: 'auto',
                          markerUnits: 'userSpaceOnUse',
                          children: jsx('path', { d: 'M 0 0 L 8 4 L 0 8 z', fill: 'var(--ui-stroke-primary)' })
                        })
                      }),
                      ...graph.paths.map(path => jsx('path', {
                        className: 'kv-graph-edge',
                        d: path.d,
                        'marker-end': 'url(#kv-graph-arrow)'
                      }, path.key))
                    ]
                  }),
                  ...graph.linkedTasks.map(task => {
                    const id = String(task.id)
                    const pos = graph.positions.get(id)
                    if (!pos) return null
                    return jsxs('button', {
                      type: 'button',
                      className: 'kv-graph-node',
                      'data-status': String(task.status || 'unknown'),
                      'data-active': selectedTaskId === id ? 'true' : 'false',
                      style: { left: pos.x + 'px', top: pos.y + 'px', width: graph.nodeWidth + 'px', height: graph.nodeHeight + 'px' },
                      onClick: () => onOpen(id),
                      children: [
                        jsxs('span', {
                          className: 'kv-graph-node-top',
                          children: [jsx('span', { className: 'kv-graph-node-id', children: id }), jsx(Status, { status: task.status })]
                        }),
                        jsx('span', { className: 'kv-graph-node-title', children: task.title || '(untitled)' }),
                        jsx('span', { className: 'kv-graph-node-foot', children: task.assignee || 'unassigned' })
                      ]
                    }, id)
                  })
                ]
              })
            }),
            jsx('div', { className: 'kv-graph-legend', children: 'Arrows point from a parent ticket to the tickets that depend on it. Click a node to open the ticket.' })
          ]
        }) : jsx('div', { className: 'kv-empty-panel', children: 'No dependency links on this board.' })
      }),
      jsxs(Section, {
        title: 'Unlinked tickets',
        count: graph.unlinked.length,
        children: graph.unlinked.length ? jsx('div', {
          className: 'kv-list',
          children: graph.unlinked.map(task => jsx(TaskListRow, { task, onOpen }, task.id))
        }) : jsx('div', { className: 'kv-empty-inline', children: 'Every ticket is connected to the graph.' })
      })
    ]
  })
}

// ---------- agents ----------

function AgentsView({ snapshot, onOpen }) {
  const tasks = snapshot.tasks || []
  const runStats = snapshot.run_stats || {}
  const names = new Set()
  for (const task of tasks) if (task.assignee) names.add(String(task.assignee))
  for (const name of Object.keys(runStats)) names.add(name)
  if (!names.size) {
    return jsx('div', { className: 'kv-empty-state', children: 'No agents have appeared on this board yet.' })
  }
  const cards = Array.from(names).sort().map(name => {
    const owned = tasks.filter(t => String(t.assignee || '') === name)
    const stageCounts = {}
    for (const t of owned) stageCounts[t.status] = (stageCounts[t.status] || 0) + 1
    const open = owned.filter(t => !['done', 'archived'].includes(String(t.status))).sort((a, b) => toNum(b.last_activity_at) - toNum(a.last_activity_at))
    const stats = runStats[name] || {}
    return { name, owned, stageCounts, open, stats }
  }).sort((a, b) => b.open.length - a.open.length || a.name.localeCompare(b.name))

  return jsx('div', {
    className: 'kv-agent-grid',
    children: cards.map(card => jsxs('div', {
      className: 'kv-agent-card',
      children: [
        jsxs('div', {
          className: 'kv-agent-head',
          children: [
            jsx(Avatar, { name: card.name, large: true }),
            jsxs('div', {
              className: 'kv-agent-identity',
              children: [
                jsx('div', { className: 'kv-agent-name', children: card.name }),
                jsx('div', { className: 'kv-agent-sub', children: card.open.length + ' open · ' + plural(card.owned.length, 'ticket') })
              ]
            }),
            jsx('span', { className: 'kv-agent-count', children: plural(toNum(card.stats.total), 'run') })
          ]
        }),
        jsx('div', {
          className: 'kv-agent-stages',
          children: ['queued', 'running', 'blocked', 'review', 'done'].map(label => {
            let count = 0
            if (label === 'queued') count = ['triage', 'todo', 'scheduled', 'ready'].reduce((sum, s) => sum + toNum(card.stageCounts[s]), 0)
            else if (label === 'done') count = toNum(card.stageCounts.done)
            else count = toNum(card.stageCounts[label])
            return jsxs('div', {
              className: 'kv-stage',
              'data-zero': count === 0 ? 'true' : 'false',
              children: [jsx('b', { children: count }), jsx('span', { children: label })]
            }, label)
          })
        }),
        jsxs('div', {
          className: 'kv-agent-runs',
          children: [
            jsx('span', { children: plural(toNum(card.stats.completed), 'completed run') }),
            toNum(card.stats.active) ? jsx('span', { children: toNum(card.stats.active) + ' active' }) : null,
            toNum(card.stats.failed) ? jsx('span', { className: 'kv-run-stat-alert', children: toNum(card.stats.failed) + ' failed' }) : null
          ]
        }),
        card.open.length ? jsx('div', {
          className: 'kv-agent-tickets',
          children: card.open.slice(0, 6).map(t => jsxs('button', {
            type: 'button',
            className: 'kv-agent-ticket',
            onClick: () => onOpen(t.id),
            children: [
              jsx('span', { className: 'kv-id', children: t.id }),
              jsx('span', { children: truncate(t.title || '(untitled)', 80) })
            ]
          }, t.id))
        }) : jsx('div', { className: 'kv-empty-inline', children: 'No open tickets.' }),
        card.open.length > 6 ? jsx('div', { className: 'kv-agent-more', children: '+' + (card.open.length - 6) + ' more open' }) : null
      ]
    }, card.name))
  })
}

// ---------- activity ----------

function ActivityView({ snapshot, onOpen }) {
  const [kindFilter, setKindFilter] = useState('all')
  const events = snapshot.recent_events || []
  const kinds = Array.from(new Set(events.map(e => String(e.kind || 'event')))).sort()
  const filtered = kindFilter === 'all' ? events : events.filter(e => String(e.kind || 'event') === kindFilter)
  const groups = []
  const byDay = new Map()
  for (const event of filtered) {
    const key = dayKey(event.created_at)
    if (!byDay.has(key)) {
      const group = { key, label: dayLabel(event.created_at), events: [] }
      byDay.set(key, group)
      groups.push(group)
    }
    byDay.get(key).events.push(event)
  }
  return jsxs(Fragment, {
    children: [
      jsxs('div', {
        className: 'kv-controls',
        children: [
          jsx('select', {
            className: 'kv-select',
            value: kindFilter,
            onChange: e => setKindFilter(e.target.value),
            'aria-label': 'Filter activity by kind',
            children: [jsx('option', { value: 'all', children: 'All events' }, 'all'), ...kinds.map(k => jsx('option', { value: k, children: k.replace(/_/g, ' ') }, k))]
          }),
          jsx('span', { className: 'kv-count-line', children: filtered.length + ' events' })
        ]
      }),
      groups.length ? groups.map(group => jsxs('section', {
        className: 'kv-day',
        children: [
          jsx('div', { className: 'kv-day-label', children: group.label }),
          jsx('div', {
            className: 'kv-event-list',
            children: group.events.map(event => jsx(EventRow, { event, onOpen }, event.id))
          })
        ]
      }, group.key)) : jsx('div', { className: 'kv-empty-panel', children: 'No events for this board.' })
    ]
  })
}

// ---------- drawer ----------

function TaskDrawer({ taskId, boardSlug, onClose, onOpen }) {
  const scope = useScope()
  const query = useQuery({
    queryKey: ['kanban-viewer', 'task', scope, boardSlug, taskId],
    queryFn: () => fetchTask(taskId, boardSlug),
    enabled: !!taskId,
    refetchInterval: POLL_MS,
    retry: false
  })

  useEffect(() => {
    if (!taskId) return undefined
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [taskId, onClose])

  if (!taskId) return null
  const detail = query.data
  const task = detail && detail.task ? detail.task : null
  const links = detail && detail.links ? detail.links : { parents: [], children: [] }

  const props = []
  if (task) {
    if (toNum(task.priority)) props.push(['Priority', 'P' + task.priority])
    if (task.started_at) props.push(['Started', fmtWhen(task.started_at)])
    if (task.completed_at) props.push(['Completed', fmtWhen(task.completed_at)])
    if (task.workspace_kind) props.push(['Workspace', task.workspace_kind])
    if (task.branch_name) props.push(['Branch', task.branch_name])
    if (task.last_activity_at) props.push(['Last activity', fmtWhen(task.last_activity_at)])
  }

  return jsx('div', {
    className: 'kv-drawer-layer',
    role: 'presentation',
    onMouseDown: e => { if (e.target === e.currentTarget) onClose() },
    children: jsxs('aside', {
      className: 'kv-drawer',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': task ? 'Ticket ' + task.id : 'Ticket detail',
      children: [
        jsxs('div', {
          className: 'kv-drawer-head',
          children: [
            jsxs('div', {
              className: 'kv-drawer-topline',
              children: [
                jsx('span', { className: 'kv-eyebrow', children: detail && detail.board_name ? detail.board_name + ' · Ticket' : 'Ticket detail' }),
                task ? jsx(Status, { status: task.status }) : null,
                jsx('button', { type: 'button', className: 'kv-icon-btn kv-drawer-close', onClick: onClose, 'aria-label': 'Close ticket', children: '×' })
              ]
            }),
            jsx('h2', { className: 'kv-drawer-title', children: task ? task.title || '(untitled)' : taskId }),
            task ? jsxs('div', {
              className: 'kv-drawer-sub',
              children: [
                jsx('span', { className: 'kv-id', children: task.id }),
                task.assignee ? jsxs('span', { className: 'kv-assignee', children: [jsx(Avatar, { name: task.assignee }), task.assignee] }) : null,
                task.created_at ? jsx('span', { children: 'created ' + fmtWhen(task.created_at) }) : null
              ]
            }) : null
          ]
        }),
        jsx('div', {
          className: 'kv-drawer-body',
          children: query.isLoading && !detail
            ? jsx('div', { className: 'kv-loading', children: 'Loading ticket…' })
            : query.isError && !detail
              ? jsxs('div', {
                className: 'kv-error',
                style: { margin: '24px 0 0', padding: '16px' },
                children: [
                  jsx('h2', { children: 'Ticket could not be loaded' }),
                  jsx('p', { children: jsx('code', { children: String(query.error && query.error.message || query.error || 'Unknown error') }) })
                ]
              })
              : task ? jsxs(Fragment, {
                children: [
                  props.length ? jsx('div', {
                    className: 'kv-props',
                    children: props.map(([label, value]) => jsxs('div', {
                      className: 'kv-prop',
                      children: [
                        jsx('div', { className: 'kv-prop-label', children: label }),
                        jsx('div', { className: 'kv-prop-value', children: value })
                      ]
                    }, label))
                  }) : null,
                  task.block_kind || task.last_failure_error ? jsxs('section', {
                    className: 'kv-drawer-section',
                    children: [
                      jsx('div', { className: 'kv-drawer-section-head', children: jsx('h3', { className: 'kv-section-title', children: 'Attention' }) }),
                      jsx('div', {
                        className: 'kv-prose',
                        children: jsxs('div', {
                          className: 'kv-md',
                          children: [
                            task.block_kind ? jsxs('p', { className: 'kv-md-p', children: [jsx('strong', { children: 'Block: ' }), String(task.block_kind).replace(/_/g, ' ')] }) : null,
                            task.last_failure_error ? jsxs('p', { className: 'kv-md-p', children: [jsx('strong', { children: 'Last failure: ' }), task.last_failure_error] }) : null
                          ]
                        })
                      })
                    ]
                  }) : null,
                  jsxs('section', {
                    className: 'kv-drawer-section',
                    children: [
                      jsx('div', { className: 'kv-drawer-section-head', children: jsx('h3', { className: 'kv-section-title', children: 'Description' }) }),
                      jsx('div', { className: 'kv-prose', children: jsx(Markdown, { text: task.body, empty: 'No description.' }) })
                    ]
                  }),
                  task.result ? jsxs('section', {
                    className: 'kv-drawer-section',
                    children: [
                      jsx('div', { className: 'kv-drawer-section-head', children: jsx('h3', { className: 'kv-section-title', children: 'Result' }) }),
                      jsx('div', { className: 'kv-prose', children: jsx(Markdown, { text: task.result, empty: 'No result.' }) })
                    ]
                  }) : null,
                  (links.parents.length || links.children.length) ? jsxs('section', {
                    className: 'kv-drawer-section',
                    children: [
                      jsxs('div', {
                        className: 'kv-drawer-section-head',
                        children: [
                          jsx('h3', { className: 'kv-section-title', children: 'Dependencies' }),
                          jsx('span', { className: 'kv-pill-count', children: links.parents.length + ' parent(s) · ' + links.children.length + ' child(ren)' })
                        ]
                      }),
                      jsx('div', {
                        className: 'kv-dep-list',
                        children: [...links.parents.map(p => ({ ...p, direction: 'parent' })), ...links.children.map(c => ({ ...c, direction: 'child' }))].map(item => jsxs('button', {
                          type: 'button',
                          className: 'kv-dep-row',
                          onClick: () => onOpen(item.id),
                          children: [
                            jsx('span', { className: 'kv-dep-dir', children: item.direction }),
                            jsx('span', { className: 'kv-id', children: item.id }),
                            jsx('span', { children: truncate(item.title || '(untitled)', 52) }),
                            item.status ? jsx(Status, { status: item.status }) : null
                          ]
                        }, item.direction + ':' + item.id))
                      })
                    ]
                  }) : null,
                  jsxs('section', {
                    className: 'kv-drawer-section',
                    children: [
                      jsxs('div', {
                        className: 'kv-drawer-section-head',
                        children: [
                          jsx('h3', { className: 'kv-section-title', children: 'Runs' }),
                          jsx('span', { className: 'kv-pill-count', children: (detail.runs || []).length })
                        ]
                      }),
                      (detail.runs || []).length ? jsx('div', {
                        children: detail.runs.map(run => jsxs('div', {
                          className: 'kv-run',
                          children: [
                            jsxs('div', {
                              className: 'kv-run-head',
                              children: [
                                jsx('span', { className: 'kv-mono', children: '#' + run.id }),
                                jsx('span', { className: 'kv-mono', children: run.profile || 'unassigned' }),
                                jsx(Status, { status: run.status || 'unknown' }),
                                run.outcome ? jsx('span', { className: 'kv-mono kv-muted', children: run.outcome }) : null,
                                run.started_at ? jsx('span', { className: 'kv-mono kv-muted', children: fmtDuration(run.started_at, run.ended_at) }) : null,
                                run.started_at ? jsx('span', { className: 'kv-muted', children: fmtWhen(run.started_at) }) : null
                              ]
                            }),
                            run.summary ? jsx('div', { className: 'kv-run-summary', children: jsx(Markdown, { text: run.summary }) }) : null,
                            run.error ? jsx('div', { className: 'kv-run-summary kv-md kv-muted', children: String(run.error) }) : null
                          ]
                        }, run.id))
                      }) : jsx('div', { className: 'kv-empty-inline', children: 'No runs recorded.' })
                    ]
                  }),
                  jsxs('section', {
                    className: 'kv-drawer-section',
                    children: [
                      jsxs('div', {
                        className: 'kv-drawer-section-head',
                        children: [
                          jsx('h3', { className: 'kv-section-title', children: 'Comments' }),
                          jsx('span', { className: 'kv-pill-count', children: (detail.comments || []).length })
                        ]
                      }),
                      (detail.comments || []).length ? jsx('div', {
                        children: detail.comments.map(comment => jsxs('div', {
                          className: 'kv-comment',
                          children: [
                            jsxs('div', {
                              className: 'kv-comment-head',
                              children: [
                                jsx(Avatar, { name: comment.author }),
                                jsx('span', { className: 'kv-comment-author', children: comment.author || 'unknown' }),
                                jsx('span', { className: 'kv-comment-time', children: fmtWhen(comment.created_at) })
                              ]
                            }),
                            jsx('div', { className: 'kv-comment-body', children: jsx(Markdown, { text: comment.body }) })
                          ]
                        }, comment.id))
                      }) : jsx('div', { className: 'kv-empty-inline', children: 'No comments yet.' })
                    ]
                  }),
                  (detail.attachments || []).length ? jsxs('section', {
                    className: 'kv-drawer-section',
                    children: [
                      jsxs('div', {
                        className: 'kv-drawer-section-head',
                        children: [
                          jsx('h3', { className: 'kv-section-title', children: 'Attachments' }),
                          jsx('span', { className: 'kv-pill-count', children: detail.attachments.length })
                        ]
                      }),
                      jsx('div', {
                        children: detail.attachments.map(att => jsxs('div', {
                          className: 'kv-attachment',
                          children: [
                            jsx('span', { className: 'kv-id', children: 'FILE' }),
                            jsxs('div', {
                              className: 'kv-row-main',
                              children: [
                                jsx('div', { className: 'kv-attachment-name', children: att.filename || 'Attachment ' + att.id }),
                                jsxs('div', {
                                  className: 'kv-attachment-meta',
                                  children: [
                                    jsx('span', { children: fmtBytes(att.size) }),
                                    att.content_type ? jsx('span', { children: att.content_type }) : null,
                                    att.uploaded_by ? jsx('span', { children: 'by ' + att.uploaded_by }) : null,
                                    att.created_at ? jsx('span', { children: fmtWhen(att.created_at) }) : null
                                  ]
                                })
                              ]
                            })
                          ]
                        }, att.id))
                      })
                    ]
                  }) : null,
                  jsxs('section', {
                    className: 'kv-drawer-section',
                    children: [
                      jsx('details', {
                        className: 'kv-details',
                        children: [
                          jsxs('summary', {
                            className: 'kv-drawer-section-head',
                            style: { marginBottom: 0 },
                            children: [
                              jsx('h3', { className: 'kv-section-title', children: 'Event history' }),
                              jsx('span', { className: 'kv-pill-count', children: (detail.events || []).length })
                            ]
                          }),
                          (detail.events || []).length ? jsx('div', {
                            style: { marginTop: '6px' },
                            children: detail.events.map(event => {
                              const items = payloadItems(event.payload)
                              return jsxs('div', {
                                className: 'kv-event-detail-row',
                                children: [
                                  jsx('span', { className: 'kv-event-detail-kind', children: String(event.kind || 'event').replace(/_/g, ' ') }),
                                  jsxs('span', {
                                    className: 'kv-event-detail-body',
                                    children: [
                                      jsx('span', { className: 'kv-event-detail-time', children: fmtWhen(event.created_at) + ' · #' + event.id }),
                                      items.length ? jsx('div', {
                                        className: 'kv-payload-list',
                                        children: items.map(([key, value]) => jsxs('div', {
                                          children: [jsx('span', { className: 'kv-kv-key', children: key + ' ' }), value]
                                        }, key))
                                      }) : null
                                    ]
                                  })
                                ]
                              }, event.id)
                            })
                          }) : jsx('div', { className: 'kv-empty-inline', children: 'No events recorded.' })
                        ]
                      })
                    ]
                  })
                ]
              }) : null
        })
      ]
    })
  })
}

// ---------- page ----------

function viewCounts(snapshot) {
  if (!snapshot) return {}
  const tasks = snapshot.tasks || []
  const agents = new Set()
  for (const task of tasks) if (task.assignee) agents.add(String(task.assignee))
  for (const name of Object.keys(snapshot.run_stats || {})) agents.add(name)
  return {
    board: tasks.length,
    tickets: tasks.length,
    dependencies: (snapshot.links || []).length,
    agents: agents.size,
    activity: (snapshot.recent_events || []).length
  }
}

function KanbanViewerPage({ initialView = 'overview', initialTask = null } = {}) {
  const scope = useScope()
  const [boardSlug, setBoardSlugState] = useState(() => SELECTED_BOARDS.get(scope) || '')
  const [view, setView] = useState(initialView)
  const [selectedTask, setSelectedTask] = useState(initialTask)

  useEffect(() => {
    setBoardSlugState(SELECTED_BOARDS.get(scope) || '')
    setSelectedTask(null)
  }, [scope])

  const boardsQuery = useQuery({
    queryKey: ['kanban-viewer', 'boards', scope],
    queryFn: fetchBoards,
    refetchInterval: 30000,
    retry: false
  })

  const boards = boardsQuery.data
  const boardValue = boardSlug || (boards && boards.current) || ''

  useEffect(() => {
    if (!boards || !Array.isArray(boards.boards)) return
    if (boardSlug && !boards.boards.some(b => b.slug === boardSlug)) {
      SELECTED_BOARDS.set(scope, '')
      setBoardSlugState('')
    }
  }, [boards, boardSlug, scope])

  const snapshotQuery = useQuery({
    queryKey: ['kanban-viewer', 'snapshot', scope, boardSlug],
    queryFn: () => fetchSnapshot(boardSlug),
    refetchInterval: POLL_MS,
    retry: false
  })

  const selectBoard = useCallback(slug => {
    SELECTED_BOARDS.set(scope, slug)
    setBoardSlugState(slug)
    setSelectedTask(null)
  }, [scope])

  const openTask = useCallback((taskId, nextView) => {
    if (typeof taskId === 'string' && taskId) setSelectedTask(taskId)
    else if (typeof nextView === 'string') setSelectedTask(null)
    if (typeof nextView === 'string') setView(nextView)
  }, [])

  const snapshot = snapshotQuery.data
  const meta = snapshot && snapshot.meta ? snapshot.meta : null
  const counts = viewCounts(snapshot)
  const boardIdentifier = (meta && (meta.board || meta.slug)) || (boards && boards.current) || boardSlug || 'default'
  const boardName = meta && meta.board_name ? String(meta.board_name) : ''
  const title = meta && boardName && boardName.toLowerCase() !== 'default' ? boardName : (meta ? 'Kanban board' : 'Kanban Viewer')
  const subtitleItems = []
  if (meta) {
    subtitleItems.push('Board ' + boardIdentifier)
    if (snapshot && snapshot.counts) subtitleItems.push(snapshot.counts.total + (snapshot.counts.total === 1 ? ' ticket' : ' tickets'))
    if (meta.board_description) subtitleItems.push(String(meta.board_description))
  } else {
    subtitleItems.push('Reading the active gateway')
  }

  return jsxs('div', {
    className: 'kv-root',
    children: [
      jsx('header', {
        className: 'kv-header',
        children: jsxs(Fragment, {
          children: [
            jsxs('div', {
              className: 'kv-header-top',
              children: [
                jsxs('div', {
                  className: 'kv-brand',
                  children: [
                    jsxs('div', {
                      className: 'kv-brand-row',
                      children: [
                        jsxs('svg', {
                          className: 'kv-mark',
                          viewBox: '0 0 16 16',
                          width: 16,
                          height: 16,
                          fill: 'currentColor',
                          'aria-hidden': 'true',
                          focusable: 'false',
                          children: [
                            jsx('rect', { x: 0, y: 0, width: 4, height: 16, rx: 1 }, 'a'),
                            jsx('rect', { x: 6, y: 0, width: 4, height: 8, rx: 1 }, 'b'),
                            jsx('rect', { x: 12, y: 0, width: 4, height: 12, rx: 1 }, 'c')
                          ]
                        }),
                        jsx('span', { className: 'kv-eyebrow', children: 'Kanban viewer' }),
                        jsx('span', { className: 'kv-sep', 'aria-hidden': 'true' }),
                        jsx('span', { className: 'kv-readonly', children: 'Read only' })
                      ]
                    }),
                    jsx('h1', { className: 'kv-title', children: title }),
                    jsx('div', {
                      className: 'kv-subtitle',
                      children: subtitleItems.map((item, i) => jsx('span', { className: 'kv-subtitle-item', children: item }, i))
                    })
                  ]
                }),
                jsxs('div', {
                  className: 'kv-header-actions',
                  children: [
                    boards && boards.boards && boards.boards.length ? jsx('select', {
                      className: 'kv-select',
                      value: boardValue,
                      onChange: e => selectBoard(e.target.value),
                      'aria-label': 'Select board',
                      children: boards.boards.map(b => jsx('option', { value: b.slug, children: b.archived ? b.name + ' (archived)' : b.name }, b.slug))
                    }) : null,
                    meta && meta.generated_at ? jsxs('span', {
                      className: 'kv-live',
                      children: [jsx('span', { className: 'kv-live-dot' }), 'Updated ' + fmtClock(meta.generated_at)]
                    }) : null
                  ]
                })
              ]
            }),
            jsx('nav', {
              className: 'kv-tabs',
              'aria-label': 'Kanban viewer sections',
              children: VIEWS.map(item => {
                const count = item.id === 'overview' ? undefined : counts[item.id]
                return jsxs('button', {
                  type: 'button',
                  className: 'kv-tab',
                  'data-active': view === item.id ? 'true' : 'false',
                  onClick: () => { setView(item.id); setSelectedTask(null) },
                  children: [
                    jsx('span', { children: item.label }),
                    count === undefined || count === null ? null : jsx('span', { className: 'kv-tab-count', children: count })
                  ]
                }, item.id)
              })
            })
          ]
        })
      }),
      jsx('div', {
        className: 'kv-content',
        'data-view': view,
        children: snapshotQuery.isLoading && !snapshot
          ? jsxs('div', {
            className: 'kv-loading',
            children: [
              jsx('div', { children: 'Reading the board…' }),
              jsx('div', { className: 'kv-skeleton' }),
              jsx('div', { className: 'kv-skeleton' })
            ]
          })
          : snapshotQuery.isError && !snapshot
            ? jsxs('div', {
              className: 'kv-error',
              children: [
                jsx('h2', { children: 'The active gateway did not return this board.' }),
                jsxs('p', {
                  children: [
                    'The Desktop half is loaded, but the read-only API on the active gateway did not answer. Either the ',
                    jsx('code', { children: 'kanban-viewer' }),
                    ' package is not enabled on the gateway this connection points to, or its kanban board has not been initialized yet. Enable the package there, or switch to another connection; this page always follows the active one.'
                  ]
                }),
                jsx('p', { children: jsx('code', { children: String(snapshotQuery.error && snapshotQuery.error.message || snapshotQuery.error || 'Unknown error') }) }),
                jsx('div', { style: { marginTop: '14px' }, children: jsx('button', { type: 'button', className: 'kv-btn', onClick: () => snapshotQuery.refetch(), children: 'Retry' }) })
              ]
            })
            : snapshot ? (view === 'overview'
              ? jsx(OverviewView, { snapshot, onOpen: openTask })
              : view === 'board'
                ? jsx(BoardView, { snapshot, onOpen: openTask, selectedTaskId: selectedTask })
                : view === 'tickets'
                  ? jsx(TicketsView, { snapshot, onOpen: openTask })
                  : view === 'dependencies'
                    ? jsx(LinksView, { snapshot, onOpen: openTask, selectedTaskId: selectedTask })
                    : view === 'agents'
                      ? jsx(AgentsView, { snapshot, onOpen: openTask })
                      : jsx(ActivityView, { snapshot, onOpen: openTask })) : null
      }),
      selectedTask ? jsx(TaskDrawer, { taskId: selectedTask, boardSlug, onClose: () => setSelectedTask(null), onOpen: id => setSelectedTask(id) }) : null
    ]
  })
}

const plugin = {
  id: 'kanban-viewer',
  name: 'Kanban Viewer',
  description: 'Read-only overview, board, tickets, dependencies, agents and activity over a Hermes Kanban board. Follows the active gateway connection.',
  defaultEnabled: true,
  register(ctx) {
    rest = ctx.rest
    ctx.onDispose(installStyle())
    ctx.registerMany([
      {
        id: 'page',
        area: ROUTES_AREA,
        data: { path: ROUTE },
        render: () => jsx(KanbanViewerPage, {})
      },
      {
        id: 'nav',
        area: SIDEBAR_NAV_AREA,
        order: 55,
        data: { codicon: 'project', label: 'Kanban Viewer', path: ROUTE }
      },
      {
        id: 'open',
        area: PALETTE_AREA,
        data: {
          id: 'kanban-viewer.open',
          label: 'Open Kanban Viewer',
          keywords: ['kanban', 'board', 'tickets', 'viewer', 'read-only', 'readonly', 'agents'],
          run: () => host.navigate(ROUTE)
        }
      }
    ])
  }
}

export default plugin
