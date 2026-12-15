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
  height: 100%;
  min-height: 0;
  overflow: hidden;
  flex: 1 1 auto;
  color: var(--ui-text-primary);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}
.kv-root *, .kv-root *::before, .kv-root *::after { box-sizing: border-box; }
.kv-root button, .kv-root input, .kv-root select { font: inherit; color: inherit; }
.kv-root button { cursor: pointer; }
.kv-root h1, .kv-root h2, .kv-root h3, .kv-root p { margin: 0; }
.kv-root ::selection { background: var(--ui-text-primary); color: var(--ui-bg-editor); }
.kv-root :focus-visible { outline: 2px solid var(--ui-accent); outline-offset: 2px; }
.kv-root * { scrollbar-width: thin; scrollbar-color: var(--ui-stroke-secondary) transparent; }
.kv-root *::-webkit-scrollbar { width: 8px; height: 8px; }
.kv-root *::-webkit-scrollbar-thumb { background: var(--ui-stroke-secondary); border-radius: 8px; }
.kv-header { flex: none; padding: 22px 26px 0; border-bottom: 1px solid var(--ui-stroke-tertiary); }
.kv-title-row { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 14px 20px; }
.kv-eyebrow { font-family: var(--kv-mono); font-size: 10px; line-height: 1.3; letter-spacing: .12em; text-transform: uppercase; color: var(--ui-text-tertiary); }
.kv-title { margin-top: 5px; font-size: 22px; line-height: 1.15; font-weight: 600; letter-spacing: -.02em; }
.kv-subtitle { margin-top: 4px; color: var(--ui-text-tertiary); font-size: 12px; }
.kv-toolbar { margin-left: auto; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
.kv-pill { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--ui-stroke-secondary); border-radius: 999px; padding: 3px 9px; font-family: var(--kv-mono); font-size: 10px; line-height: 1.3; letter-spacing: .06em; text-transform: uppercase; color: var(--ui-text-secondary); white-space: nowrap; }
.kv-pill-dot { width: 5px; height: 5px; border-radius: 50%; background: currentColor; opacity: .65; }
.kv-updated { font-family: var(--kv-mono); font-size: 10px; color: var(--ui-text-tertiary); white-space: nowrap; }
.kv-select { height: 30px; max-width: 250px; border: 1px solid var(--ui-stroke-tertiary); border-radius: 7px; padding: 0 28px 0 9px; background: var(--ui-bg-card); color: var(--ui-text-primary); font-size: 12px; }
.kv-tabs { display: flex; gap: 2px; margin-top: 18px; overflow-x: auto; scrollbar-width: none; }
.kv-tabs::-webkit-scrollbar { display: none; }
.kv-tab { flex: none; border: 0; border-bottom: 2px solid transparent; background: transparent; padding: 8px 12px 9px; color: var(--ui-text-tertiary); font-size: 12px; border-radius: 6px 6px 0 0; }
.kv-tab:hover { color: var(--ui-text-primary); background: var(--ui-bg-tertiary); }
.kv-tab[data-active="true"] { color: var(--ui-text-primary); border-bottom-color: var(--ui-text-primary); font-weight: 550; }
.kv-content { flex: 1; min-height: 0; overflow: auto; padding: 20px 26px 36px; }
.kv-metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
.kv-metric { min-width: 0; border: 1px solid var(--ui-stroke-tertiary); border-radius: 10px; background: var(--ui-bg-card); padding: 12px 14px; text-align: left; }
button.kv-metric:hover { background: var(--ui-bg-tertiary); }
.kv-metric-label { font-family: var(--kv-mono); font-size: 10px; letter-spacing: .08em; text-transform: uppercase; color: var(--ui-text-tertiary); }
.kv-metric-value { margin-top: 7px; font-size: 25px; line-height: 1; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: -.02em; }
.kv-metric-detail { margin-top: 5px; color: var(--ui-text-tertiary); font-size: 11px; }
.kv-grid-2 { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, .95fr); gap: 20px; align-items: start; margin-top: 22px; }
.kv-section { min-width: 0; margin-top: 24px; }
.kv-grid-2 .kv-section { margin-top: 0; }
.kv-section-head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 9px; }
.kv-section-title { font-family: var(--kv-mono); font-size: 10px; line-height: 1.4; letter-spacing: .1em; text-transform: uppercase; color: var(--ui-text-tertiary); font-weight: 500; }
.kv-section-count { font-family: var(--kv-mono); font-size: 10px; color: var(--ui-text-quaternary); }
.kv-panel { border: 1px solid var(--ui-stroke-tertiary); border-radius: 10px; background: var(--ui-bg-card); overflow: hidden; }
.kv-row { width: 100%; display: flex; align-items: flex-start; gap: 10px; border: 0; border-bottom: 1px solid var(--ui-stroke-quaternary); background: transparent; padding: 10px 12px; text-align: left; }
.kv-row:last-child { border-bottom: 0; }
button.kv-row:hover { background: var(--ui-bg-tertiary); }
.kv-row-main { min-width: 0; flex: 1; }
.kv-row-title { font-size: 12.5px; color: var(--ui-text-primary); overflow-wrap: anywhere; }
.kv-row-meta { margin-top: 3px; display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; color: var(--ui-text-tertiary); font-size: 11px; }
.kv-mono { font-family: var(--kv-mono); font-variant-numeric: tabular-nums; }
.kv-muted { color: var(--ui-text-tertiary); }
.kv-faint { color: var(--ui-text-quaternary); }
.kv-status { display: inline-flex; align-items: center; gap: 5px; font-family: var(--kv-mono); font-size: 10px; letter-spacing: .04em; text-transform: uppercase; color: var(--ui-text-secondary); white-space: nowrap; }
.kv-status-dot { width: 5px; height: 5px; border-radius: 50%; border: 1px solid currentColor; }
.kv-status[data-status="running"] .kv-status-dot { background: currentColor; }
.kv-status[data-status="blocked"] .kv-status-dot { background: currentColor; }
.kv-status[data-status="done"] .kv-status-dot { background: currentColor; }
.kv-status[data-status="review"] .kv-status-dot { background: currentColor; }
.kv-bar-list { padding: 12px 14px; display: grid; gap: 9px; }
.kv-bar-line { display: grid; grid-template-columns: 95px minmax(0, 1fr) 34px; gap: 10px; align-items: center; font-size: 11px; }
.kv-bar-track { height: 5px; border-radius: 5px; background: var(--ui-bg-tertiary); overflow: hidden; }
.kv-bar-fill { height: 100%; border-radius: 5px; background: var(--ui-text-secondary); }
.kv-bar-num { text-align: right; font-family: var(--kv-mono); color: var(--ui-text-tertiary); }
.kv-board { display: flex; gap: 12px; align-items: flex-start; overflow-x: auto; padding-bottom: 10px; }
.kv-col { flex: 0 0 272px; width: 272px; border: 1px solid var(--ui-stroke-tertiary); border-radius: 10px; background: var(--ui-bg-card); overflow: hidden; }
.kv-col-head { display: flex; align-items: center; gap: 7px; padding: 10px 12px; border-bottom: 1px solid var(--ui-stroke-tertiary); }
.kv-col-head .kv-status { flex: 1; }
.kv-col-count { font-family: var(--kv-mono); font-size: 10px; color: var(--ui-text-tertiary); }
.kv-col-body { display: grid; gap: 8px; padding: 9px; max-height: calc(100vh - 240px); overflow-y: auto; }
.kv-empty { padding: 16px 12px; color: var(--ui-text-quaternary); font-size: 11px; text-align: center; }
.kv-card { display: block; width: 100%; border: 1px solid var(--ui-stroke-tertiary); border-radius: 8px; background: transparent; padding: 9px 10px; text-align: left; }
.kv-card:hover { background: var(--ui-bg-tertiary); border-color: var(--ui-stroke-secondary); }
.kv-card-id { font-family: var(--kv-mono); font-size: 10px; color: var(--ui-text-quaternary); }
.kv-card-title { margin-top: 4px; font-size: 12px; line-height: 1.35; color: var(--ui-text-primary); overflow-wrap: anywhere; }
.kv-card-meta { margin-top: 8px; display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; font-size: 10px; color: var(--ui-text-tertiary); }
.kv-toolbar-line { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
.kv-input { height: 30px; min-width: 190px; flex: 1 1 220px; max-width: 360px; border: 1px solid var(--ui-stroke-tertiary); border-radius: 7px; background: var(--ui-bg-input, var(--ui-bg-card)); padding: 0 10px; font-size: 12px; }
.kv-toolbar-line .kv-select { min-width: 120px; max-width: 190px; }
.kv-count-line { margin-left: auto; font-family: var(--kv-mono); font-size: 10px; color: var(--ui-text-tertiary); }
.kv-table-wrap { border: 1px solid var(--ui-stroke-tertiary); border-radius: 10px; overflow: auto; background: var(--ui-bg-card); }
.kv-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.kv-table th { position: sticky; top: 0; z-index: 1; text-align: left; padding: 9px 11px; border-bottom: 1px solid var(--ui-stroke-tertiary); background: var(--ui-bg-elevated, var(--ui-bg-card)); font-family: var(--kv-mono); font-size: 9px; line-height: 1.4; letter-spacing: .08em; text-transform: uppercase; color: var(--ui-text-tertiary); font-weight: 500; white-space: nowrap; }
.kv-table td { padding: 9px 11px; border-bottom: 1px solid var(--ui-stroke-quaternary); vertical-align: middle; }
.kv-table tr:last-child td { border-bottom: 0; }
.kv-table tbody tr { cursor: pointer; }
.kv-table tbody tr:hover { background: var(--ui-bg-tertiary); }
.kv-ticket-cell { display: flex; align-items: baseline; gap: 8px; min-width: 220px; }
.kv-ticket-id { flex: none; font-family: var(--kv-mono); font-size: 10px; color: var(--ui-text-quaternary); }
.kv-ticket-title { overflow-wrap: anywhere; }
.kv-link-row { display: grid; grid-template-columns: minmax(0, 1fr) 24px minmax(0, 1fr); gap: 8px; align-items: stretch; padding: 8px 10px; border-bottom: 1px solid var(--ui-stroke-quaternary); }
.kv-link-row:last-child { border-bottom: 0; }
.kv-link-arrow { display: grid; place-items: center; color: var(--ui-text-quaternary); font-family: var(--kv-mono); font-size: 12px; }
.kv-link-node { display: block; width: 100%; border: 1px solid var(--ui-stroke-tertiary); border-radius: 8px; background: transparent; padding: 7px 9px; text-align: left; min-width: 0; }
.kv-link-node:hover { background: var(--ui-bg-tertiary); }
.kv-link-node-id { font-family: var(--kv-mono); font-size: 10px; color: var(--ui-text-quaternary); }
.kv-link-node-title { margin: 3px 0 5px; font-size: 11.5px; overflow-wrap: anywhere; }
.kv-agent-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 12px; }
.kv-agent-card { border: 1px solid var(--ui-stroke-tertiary); border-radius: 10px; background: var(--ui-bg-card); padding: 13px 14px; min-width: 0; }
.kv-agent-name { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 13px; font-weight: 550; }
.kv-agent-name .kv-mono { font-weight: 400; font-size: 10px; color: var(--ui-text-tertiary); }
.kv-agent-stages { display: flex; flex-wrap: wrap; gap: 5px 10px; margin-top: 9px; padding-bottom: 11px; border-bottom: 1px solid var(--ui-stroke-quaternary); }
.kv-stage { display: inline-flex; align-items: baseline; gap: 4px; font-family: var(--kv-mono); font-size: 10px; color: var(--ui-text-tertiary); text-transform: uppercase; letter-spacing: .04em; }
.kv-stage b { color: var(--ui-text-primary); font-weight: 550; }
.kv-agent-runs { margin-top: 9px; display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 11px; color: var(--ui-text-tertiary); }
.kv-agent-tickets { margin-top: 10px; display: grid; gap: 2px; }
.kv-agent-ticket { display: flex; gap: 7px; align-items: baseline; width: 100%; border: 0; background: transparent; padding: 3px 0; text-align: left; color: var(--ui-text-secondary); font-size: 11px; }
.kv-agent-ticket:hover { color: var(--ui-text-primary); }
.kv-agent-ticket .kv-mono { color: var(--ui-text-quaternary); font-size: 10px; flex: none; }
.kv-event-kind { display: inline-block; min-width: 88px; font-family: var(--kv-mono); font-size: 10px; letter-spacing: .03em; text-transform: uppercase; color: var(--ui-text-secondary); }
.kv-error { max-width: 640px; margin: 46px auto 0; border: 1px solid var(--ui-stroke-secondary); border-radius: 12px; background: var(--ui-bg-card); padding: 20px 22px; }
.kv-error h2 { font-size: 16px; font-weight: 600; }
.kv-error p { margin-top: 8px; color: var(--ui-text-secondary); font-size: 12px; line-height: 1.55; }
.kv-error code { font-family: var(--kv-mono); font-size: 11px; color: var(--ui-text-tertiary); overflow-wrap: anywhere; }
.kv-btn { display: inline-flex; align-items: center; justify-content: center; height: 30px; border: 1px solid var(--ui-stroke-secondary); border-radius: 7px; background: var(--ui-bg-card); padding: 0 11px; font-size: 12px; color: var(--ui-text-primary); white-space: nowrap; }
.kv-btn:hover { background: var(--ui-bg-tertiary); }
.kv-btn[disabled] { opacity: .5; cursor: default; }
.kv-loading { margin: 48px auto; max-width: 440px; color: var(--ui-text-tertiary); font-size: 12px; text-align: center; }
.kv-skeleton { height: 92px; border: 1px solid var(--ui-stroke-tertiary); border-radius: 10px; background: var(--ui-bg-card); opacity: .6; margin-top: 12px; }
.kv-drawer-layer { position: absolute; inset: 0; z-index: 30; display: flex; justify-content: flex-end; background: color-mix(in srgb, var(--ui-text-primary) 30%, transparent); }
.kv-drawer { display: flex; flex-direction: column; width: min(720px, 94vw); height: 100%; min-height: 0; border-left: 1px solid var(--ui-stroke-secondary); background: var(--ui-bg-elevated, var(--ui-bg-card)); }
.kv-drawer-head { flex: none; padding: 20px 24px 14px; border-bottom: 1px solid var(--ui-stroke-tertiary); }
.kv-drawer-head-top { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; }
.kv-drawer-close { margin-left: auto; }
.kv-drawer-title { margin-top: 10px; font-size: 19px; line-height: 1.2; font-weight: 600; letter-spacing: -.015em; overflow-wrap: anywhere; }
.kv-drawer-sub { margin-top: 7px; display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; color: var(--ui-text-tertiary); font-size: 11px; }
.kv-drawer-body { flex: 1; min-height: 0; overflow: auto; padding: 18px 24px 38px; }
.kv-props { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px 18px; margin-top: 18px; padding-bottom: 16px; border-bottom: 1px solid var(--ui-stroke-quaternary); }
.kv-prop-label { font-family: var(--kv-mono); font-size: 9px; letter-spacing: .08em; text-transform: uppercase; color: var(--ui-text-tertiary); }
.kv-prop-value { margin-top: 3px; font-size: 12px; color: var(--ui-text-primary); overflow-wrap: anywhere; }
.kv-drawer-section { margin-top: 20px; }
.kv-drawer-section-head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 8px; }
.kv-md { color: var(--ui-text-secondary); font-size: 12.5px; line-height: 1.6; overflow-wrap: anywhere; }
.kv-md + .kv-md { margin-top: 10px; }
.kv-md-p { margin: 0 0 8px; }
.kv-md-p:last-child { margin-bottom: 0; }
.kv-md-heading { margin: 13px 0 5px; color: var(--ui-text-primary); font-weight: 600; font-size: 13px; }
.kv-md-heading:first-child { margin-top: 0; }
.kv-md-list { margin: 0 0 8px; padding: 0; list-style: none; }
.kv-md-list li { position: relative; padding-left: 12px; margin: 3px 0; }
.kv-md-list li::before { content: "–"; position: absolute; left: 0; color: var(--ui-text-quaternary); }
.kv-md-pre { margin: 0 0 9px; padding: 10px 11px; border: 1px solid var(--ui-stroke-tertiary); border-radius: 7px; background: var(--ui-bg-tertiary); overflow-x: auto; font-family: var(--kv-mono); font-size: 11px; line-height: 1.5; color: var(--ui-text-secondary); white-space: pre; }
.kv-md-pre:last-child { margin-bottom: 0; }
.kv-code { font-family: var(--kv-mono); font-size: .92em; padding: 1px 4px; border-radius: 4px; background: var(--ui-bg-tertiary); color: var(--ui-text-primary); }
.kv-comment { padding: 10px 0 12px; border-bottom: 1px solid var(--ui-stroke-quaternary); }
.kv-comment:last-child { border-bottom: 0; padding-bottom: 0; }
.kv-comment-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 5px; }
.kv-comment-author { font-size: 11px; font-weight: 550; color: var(--ui-text-secondary); }
.kv-comment-time { font-family: var(--kv-mono); font-size: 10px; color: var(--ui-text-tertiary); }
.kv-run { padding: 9px 0 11px; border-bottom: 1px solid var(--ui-stroke-quaternary); }
.kv-run:last-child { border-bottom: 0; }
.kv-run-head { display: flex; flex-wrap: wrap; gap: 5px 10px; align-items: center; font-size: 11px; }
.kv-run-summary { margin-top: 6px; }
.kv-details > summary { cursor: pointer; list-style: none; }
.kv-details > summary::-webkit-details-marker { display: none; }
.kv-details > summary::before { content: "+"; display: inline-block; width: 12px; font-family: var(--kv-mono); color: var(--ui-text-quaternary); }
.kv-details[open] > summary::before { content: "–"; }
.kv-kv-list { padding: 8px 10px 10px; display: grid; gap: 5px; font-family: var(--kv-mono); font-size: 10.5px; color: var(--ui-text-secondary); }
.kv-kv-item { overflow-wrap: anywhere; }
.kv-kv-key { color: var(--ui-text-tertiary); }
@media (max-width: 820px) {
  .kv-header { padding: 16px 16px 0; }
  .kv-content { padding: 16px 16px 28px; }
  .kv-grid-2 { grid-template-columns: minmax(0, 1fr); }
  .kv-title { font-size: 20px; }
  .kv-toolbar { margin-left: 0; }
  .kv-drawer-head, .kv-drawer-body { padding-left: 16px; padding-right: 16px; }
  .kv-link-row { grid-template-columns: minmax(0, 1fr); }
  .kv-link-arrow { display: none; }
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
    const text = entries.map(([k, v]) => {
      let out
      try { out = typeof v === 'object' ? JSON.stringify(v) : String(v) } catch (_error) { out = String(v) }
      return k + ' ' + out
    }).join(' · ')
    return truncate(text.replace(/\s+/g, ' '), 140)
  }
  return truncate(String(payload), 120)
}

function payloadItems(payload) {
  if (payload === null || payload === undefined || payload === '') return []
  if (typeof payload !== 'object') return [['value', String(payload)]]
  return Object.entries(payload).map(([k, v]) => {
    let text
    try { text = typeof v === 'object' ? JSON.stringify(v, null, 2) : String(v) } catch (_error) { text = String(v) }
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

function Status({ status }) {
  const key = String(status || 'unknown')
  return jsxs('span', {
    className: 'kv-status',
    'data-status': key,
    children: [jsx('span', { className: 'kv-status-dot' }), statusLabel(key)]
  })
}

function Section({ title, count, children, className }) {
  return jsxs('section', {
    className: 'kv-section ' + (className || ''),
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

function TaskRow({ task, onOpen, detail }) {
  const meta = []
  if (task.assignee) meta.push(task.assignee)
  if (task.priority) meta.push('P' + task.priority)
  if (detail) meta.push(detail)
  return jsx('button', {
    type: 'button',
    className: 'kv-row',
    onClick: () => onOpen(task.id),
    children: jsxs('div', {
      className: 'kv-row-main',
      children: [
        jsx('div', { className: 'kv-row-title', children: task.title || '(untitled)' }),
        jsxs('div', {
          className: 'kv-row-meta',
          children: [
            jsx('span', { className: 'kv-mono', children: task.id }),
            ...meta.map((item, i) => jsx('span', { children: item }, i))
          ]
        })
      ]
    })
  })
}

// ---------- overview ----------

function OverviewView({ snapshot, onOpen }) {
  const tasks = snapshot.tasks || []
  const counts = snapshot.counts || {}
  const byStatus = counts.by_status || {}
  const activeRuns = snapshot.active_runs || []
  const statuses = statusesInOrder(snapshot)
  const maxStatus = Math.max(1, ...statuses.map(s => toNum(byStatus[s])))
  const now = toNum(snapshot.meta && snapshot.meta.generated_at) || Date.now() / 1000
  const blocked = tasks.filter(t => t.status === 'blocked')
  const review = tasks.filter(t => t.status === 'review')

  const metrics = [
    { label: 'Tickets', value: counts.total || 0, detail: statuses.length + ' columns', open: null },
    { label: 'Active runs', value: activeRuns.length, detail: activeRuns.length ? 'workers in flight' : 'nothing running', open: null },
    { label: 'Blocked', value: blocked.length, detail: blocked.length ? 'needs attention' : 'clear', open: blocked.length ? 'board-blocked' : null },
    { label: 'Review', value: review.length, detail: review.length ? 'awaiting review' : 'clear', open: review.length ? 'board-review' : null },
    { label: 'Done', value: toNum(byStatus.done), detail: 'completed tickets', open: 'board-done' }
  ]

  return jsxs(Fragment, {
    children: [
      jsx('div', {
        className: 'kv-metrics',
        children: metrics.map(m => jsxs('button', {
          type: 'button',
          className: 'kv-metric',
          onClick: m.open ? () => onOpen(null, m.open) : undefined,
          disabled: !m.open,
          children: [
            jsx('div', { className: 'kv-metric-label', children: m.label }),
            jsx('div', { className: 'kv-metric-value', children: m.value }),
            jsx('div', { className: 'kv-metric-detail', children: m.detail })
          ]
        }, m.label))
      }),
      jsxs('div', {
        className: 'kv-grid-2',
        children: [
          jsxs('div', {
            children: [
              jsxs(Section, {
                title: 'Status composition',
                count: counts.total + ' total',
                children: jsx('div', {
                  className: 'kv-panel kv-bar-list',
                  children: statuses.map(s => jsxs('div', {
                    className: 'kv-bar-line',
                    children: [
                      jsx('span', { children: statusLabel(s) }),
                      jsx('div', {
                        className: 'kv-bar-track',
                        children: jsx('div', { className: 'kv-bar-fill', style: { width: (toNum(byStatus[s]) / maxStatus * 100) + '%' } })
                      }),
                      jsx('span', { className: 'kv-bar-num', children: toNum(byStatus[s]) })
                    ]
                  }, s))
                })
              }),
              jsxs(Section, {
                title: 'Blocked and in review',
                count: blocked.length + review.length,
                children: blocked.length || review.length
                  ? jsx('div', {
                    className: 'kv-panel',
                    children: [...blocked, ...review].slice(0, 14).map(t => jsx(TaskRow, {
                      task: t,
                      onOpen,
                      detail: t.status === 'blocked' && (t.block_kind || t.last_failure_error) ? truncate(t.block_kind || t.last_failure_error, 70) : undefined
                    }, t.id))
                  })
                  : jsx('div', { className: 'kv-panel' }, jsx('div', { className: 'kv-empty', children: 'Nothing blocked or waiting for review.' }))
              })
            ]
          }),
          jsxs('div', {
            children: [
              jsxs(Section, {
                title: 'Active runs',
                count: activeRuns.length,
                children: activeRuns.length
                  ? jsx('div', {
                    className: 'kv-panel',
                    children: activeRuns.map(run => jsx('button', {
                      type: 'button',
                      className: 'kv-row',
                      onClick: () => onOpen(run.task_id),
                      children: jsxs('div', {
                        className: 'kv-row-main',
                        children: [
                          jsx('div', { className: 'kv-row-title', children: run.task_title || run.task_id || 'Unknown task' }),
                          jsxs('div', {
                            className: 'kv-row-meta',
                            children: [
                              jsx('span', { className: 'kv-mono', children: run.task_id }),
                              run.profile ? jsx('span', { children: run.profile }) : null,
                              jsx('span', { children: fmtDuration(run.started_at, now) }),
                              run.last_heartbeat_at ? jsx('span', { children: 'heartbeat ' + fmtElapsed(Math.max(0, now - epochSec(run.last_heartbeat_at))) + ' ago' }) : null
                            ]
                          })
                        ]
                      })
                    }, run.id))
                  })
                  : jsx('div', { className: 'kv-panel' }, jsx('div', { className: 'kv-empty', children: 'No runs in flight.' }))
              }),
              jsxs(Section, {
                title: 'Recent activity',
                count: (snapshot.recent_events || []).length,
                children: jsx('div', {
                  className: 'kv-panel',
                  children: (snapshot.recent_events || []).slice(0, 8).map(event => jsxs('button', {
                    type: 'button',
                    className: 'kv-row',
                    onClick: () => onOpen(event.task_id),
                    children: [
                      jsx('span', { className: 'kv-event-kind', children: String(event.kind || 'event').replace(/_/g, ' ') }),
                      jsxs('span', {
                        className: 'kv-row-main',
                        children: [
                          jsx('div', { className: 'kv-row-title', children: event.task_title || event.task_id || 'Unknown task' }),
                          jsxs('div', {
                            className: 'kv-row-meta',
                            children: [
                              jsx('span', { children: fmtWhen(event.created_at) }),
                              shortPayload(event.payload) ? jsx('span', { children: shortPayload(event.payload) }) : null
                            ]
                          })
                        ]
                      })
                    ]
                  }, event.id))
                })
              })
            ]
          })
        ]
      })
    ]
  })
}

// ---------- board ----------

function BoardView({ snapshot, onOpen }) {
  const tasks = snapshot.tasks || []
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
        children: [
          jsxs('div', {
            className: 'kv-col-head',
            children: [
              jsx(Status, { status }),
              jsx('span', { className: 'kv-col-count', children: list.length })
            ]
          }),
          jsx('div', {
            className: 'kv-col-body',
            children: list.length ? list.map(task => jsxs('button', {
              type: 'button',
              className: 'kv-card',
              onClick: () => onOpen(task.id),
              children: [
                jsx('div', { className: 'kv-card-id', children: task.id }),
                jsx('div', { className: 'kv-card-title', children: task.title || '(untitled)' }),
                jsxs('div', {
                  className: 'kv-card-meta',
                  children: [
                    task.assignee ? jsx('span', { children: task.assignee }) : jsx('span', { className: 'kv-faint', children: 'unassigned' }),
                    toNum(task.priority) ? jsx('span', { className: 'kv-mono', children: 'P' + task.priority }) : null,
                    task.branch_name ? jsx('span', { className: 'kv-mono', children: truncate(task.branch_name, 24) }) : null,
                    task.block_kind ? jsx('span', { children: truncate(task.block_kind.replace(/_/g, ' '), 28) }) : null
                  ]
                })
              ]
            }, task.id)) : jsx('div', { className: 'kv-empty', children: 'Empty' })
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
        className: 'kv-toolbar-line',
        children: [
          jsx('input', {
            className: 'kv-input',
            type: 'search',
            placeholder: 'Search tickets by title or id',
            value: query,
            onChange: e => setQuery(e.target.value),
            'aria-label': 'Search tickets'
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
                        jsx('span', { className: 'kv-ticket-id', children: task.id }),
                        jsx('span', { className: 'kv-ticket-title', children: task.title || '(untitled)' })
                      ]
                    })
                  }),
                  jsx('td', { children: jsx(Status, { status: task.status }) }),
                  jsx('td', { children: task.assignee || jsx('span', { className: 'kv-faint', children: '—' }) }),
                  jsx('td', { className: 'kv-mono', children: toNum(task.priority) ? 'P' + task.priority : '—' }),
                  jsx('td', { className: 'kv-mono kv-muted', children: fmtWhen(task.last_activity_at || task.created_at) })
                ]
              }, task.id))
            })
          ]
        }) : jsx('div', { className: 'kv-empty', children: 'No tickets match this filter.' })
      })
    ]
  })
}

// ---------- dependencies ----------

function LinksView({ snapshot, onOpen }) {
  const tasks = snapshot.tasks || []
  const byId = new Map(tasks.map(t => [String(t.id), t]))
  const links = snapshot.links || []
  const linked = new Set()
  for (const pair of links) { if (pair && pair[0]) linked.add(String(pair[0])); if (pair && pair[1]) linked.add(String(pair[1])) }
  const unlinked = tasks.filter(t => !linked.has(String(t.id)))

  function node(taskId, missing) {
    const task = byId.get(String(taskId))
    if (!task) {
      return jsx('div', {
        className: 'kv-link-node',
        children: [
          jsx('div', { className: 'kv-link-node-id', children: taskId }),
          jsx('div', { className: 'kv-link-node-title kv-faint', children: missing || 'Missing from this board' })
        ]
      })
    }
    return jsxs('button', {
      type: 'button',
      className: 'kv-link-node',
      onClick: () => onOpen(task.id),
      children: [
        jsx('div', { className: 'kv-link-node-id', children: task.id }),
        jsx('div', { className: 'kv-link-node-title', children: task.title || '(untitled)' }),
        jsx(Status, { status: task.status })
      ]
    })
  }

  return jsxs(Fragment, {
    children: [
      jsxs(Section, {
        title: 'Parent to child links',
        count: links.length,
        children: jsx('div', {
          className: 'kv-panel',
          children: links.length ? links.map((pair, i) => jsxs('div', {
            className: 'kv-link-row',
            children: [
              node(pair[0]),
              jsx('span', { className: 'kv-link-arrow', children: '→' }),
              node(pair[1])
            ]
          }, pair[0] + ':' + pair[1] + ':' + i)) : jsx('div', { className: 'kv-empty', children: 'No dependency links on this board.' })
        })
      }),
      jsxs(Section, {
        title: 'Unlinked tickets',
        count: unlinked.length,
        children: unlinked.length
          ? jsx('div', {
            className: 'kv-panel',
            children: unlinked.map(t => jsx(TaskRow, { task: t, onOpen }, t.id))
          })
          : jsx('div', { className: 'kv-panel' }, jsx('div', { className: 'kv-empty', children: 'Every ticket is connected.' }))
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
    return jsx('div', { className: 'kv-panel' }, jsx('div', { className: 'kv-empty', children: 'No agents have appeared on this board yet.' }))
  }
  const stageOrder = ['triage', 'todo', 'scheduled', 'ready', 'running', 'blocked', 'review', 'done']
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
          className: 'kv-agent-name',
          children: [
            jsx('span', { children: card.name }),
            jsx('span', { className: 'kv-mono', children: card.owned.length + (card.owned.length === 1 ? ' ticket' : ' tickets') })
          ]
        }),
        jsx('div', {
          className: 'kv-agent-stages',
          children: ['queued', 'running', 'blocked', 'review', 'done'].map(label => {
            let count = 0
            if (label === 'queued') count = ['triage', 'todo', 'scheduled', 'ready'].reduce((sum, s) => sum + toNum(card.stageCounts[s]), 0)
            else if (label === 'done') count = toNum(card.stageCounts.done)
            else count = toNum(card.stageCounts[label])
            return jsxs('span', { className: 'kv-stage', children: [jsx('b', { children: count }), label] }, label)
          })
        }),
        jsxs('div', {
          className: 'kv-agent-runs',
          children: [
            jsx('span', { children: toNum(card.stats.total) + ' runs' }),
            jsx('span', { children: toNum(card.stats.completed) + ' completed' }),
            toNum(card.stats.failed) ? jsx('span', { children: toNum(card.stats.failed) + ' failed' }) : null,
            toNum(card.stats.active) ? jsx('span', { children: toNum(card.stats.active) + ' active' }) : null
          ]
        }),
        card.open.length ? jsx('div', {
          className: 'kv-agent-tickets',
          children: card.open.slice(0, 5).map(t => jsxs('button', {
            type: 'button',
            className: 'kv-agent-ticket',
            onClick: () => onOpen(t.id),
            children: [
              jsx('span', { className: 'kv-mono', children: t.id }),
              jsx('span', { children: truncate(t.title || '(untitled)', 78) })
            ]
          }, t.id))
        }) : jsx('div', { className: 'kv-agent-tickets kv-faint', children: 'No open tickets.' }),
        card.open.length > 5 ? jsx('div', { className: 'kv-meta kv-faint', style: { marginTop: '5px', fontSize: '11px' }, children: '+' + (card.open.length - 5) + ' more open' }) : null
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
  return jsxs(Fragment, {
    children: [
      jsxs('div', {
        className: 'kv-toolbar-line',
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
      jsx('div', {
        className: 'kv-panel',
        children: filtered.length ? filtered.map(event => jsxs('button', {
          type: 'button',
          className: 'kv-row',
          onClick: () => onOpen(event.task_id),
          children: [
            jsx('span', { className: 'kv-event-kind', children: String(event.kind || 'event').replace(/_/g, ' ') }),
            jsxs('span', {
              className: 'kv-row-main',
              children: [
                jsx('div', { className: 'kv-row-title', children: event.task_title || event.task_id || 'Unknown task' }),
                jsxs('div', {
                  className: 'kv-row-meta',
                  children: [
                    jsx('span', { className: 'kv-mono', children: fmtWhen(event.created_at) }),
                    event.task_id ? jsx('span', { className: 'kv-mono', children: event.task_id }) : null,
                    shortPayload(event.payload) ? jsx('span', { children: shortPayload(event.payload) }) : null
                  ]
                })
              ]
            })
          ]
        }, event.id)) : jsx('div', { className: 'kv-empty', children: 'No events for this board.' })
      })
    ]
  })
}

// ---------- drawer ----------

function EventItem({ event, taskTitle }) {
  const items = payloadItems(event.payload)
  return jsxs('div', {
    className: 'kv-comment',
    children: [
      jsxs('div', {
        className: 'kv-comment-head',
        children: [
          jsxs('span', {
            className: 'kv-comment-author',
            children: [
              jsx('span', { className: 'kv-event-kind', style: { display: 'inline', minWidth: 0, marginRight: '7px' }, children: String(event.kind || 'event').replace(/_/g, ' ') }),
              '#' + event.id
            ]
          }),
          jsx('span', { className: 'kv-comment-time', children: fmtWhen(event.created_at) })
        ]
      }),
      items.length ? jsxs('div', {
        className: 'kv-kv-list',
        style: { paddingLeft: 0, paddingTop: '2px' },
        children: items.map(([key, value]) => jsxs('div', {
          className: 'kv-kv-item',
          children: [jsx('span', { className: 'kv-kv-key', children: key + ' ' }), value]
        }, key))
      }) : null
    ]
  })
}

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
              className: 'kv-drawer-head-top',
              children: [
                jsx('span', { className: 'kv-eyebrow', children: detail && detail.board_name ? detail.board_name : 'Ticket' }),
                task ? jsx(Status, { status: task.status }) : null,
                jsx('button', { type: 'button', className: 'kv-btn kv-drawer-close', onClick: onClose, children: 'Close' })
              ]
            }),
            jsx('h2', { className: 'kv-drawer-title', children: task ? task.title || '(untitled)' : taskId }),
            task ? jsxs('div', {
              className: 'kv-drawer-sub',
              children: [
                jsx('span', { className: 'kv-mono', children: task.id }),
                task.assignee ? jsx('span', { children: task.assignee }) : jsx('span', { className: 'kv-faint', children: 'unassigned' }),
                toNum(task.priority) ? jsx('span', { className: 'kv-mono', children: 'priority ' + task.priority }) : null,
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
                style: { margin: '24px 0 0' },
                children: [
                  jsx('h2', { children: 'Ticket could not be loaded' }),
                  jsx('p', { children: 'The backend returned an error for this ticket.' }),
                  jsx('p', { children: jsx('code', { children: String(query.error && query.error.message || query.error || 'Unknown error') }) })
                ]
              })
              : task ? jsxs(Fragment, {
                children: [
                  jsx('div', {
                    className: 'kv-props',
                    children: [
                      ['Status', statusLabel(task.status)],
                      ['Assignee', task.assignee || '—'],
                      ['Priority', toNum(task.priority) ? 'P' + task.priority : '—'],
                      ['Workspace', task.workspace_kind || '—'],
                      ['Branch', task.branch_name || '—'],
                      ['Created', fmtWhen(task.created_at)],
                      ['Started', task.started_at ? fmtWhen(task.started_at) : '—'],
                      ['Completed', task.completed_at ? fmtWhen(task.completed_at) : '—'],
                      ['Last activity', task.last_activity_at ? fmtWhen(task.last_activity_at) : '—'],
                      ['Runs', String(toNum(task.run_count) || (detail.runs ? detail.runs.length : 0))]
                    ].map(([label, value]) => jsxs('div', {
                      children: [
                        jsx('div', { className: 'kv-prop-label', children: label }),
                        jsx('div', { className: 'kv-prop-value', children: value })
                      ]
                    }, label))
                  }),
                  task.block_kind || task.last_failure_error ? jsxs('section', {
                    className: 'kv-drawer-section',
                    children: [
                      jsx('div', { className: 'kv-drawer-section-head', children: jsx('h3', { className: 'kv-section-title', children: 'Attention' }) }),
                      jsx('div', {
                        className: 'kv-panel',
                        style: { padding: '10px 12px' },
                        children: jsxs('div', {
                          className: 'kv-md',
                          children: [
                            task.block_kind ? jsxs('p', { className: 'kv-md-p', children: [jsx('strong', { children: 'Block kind: ' }), String(task.block_kind).replace(/_/g, ' ')] }) : null,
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
                      jsx('div', { className: 'kv-panel', style: { padding: '12px 14px' }, children: jsx(Markdown, { text: task.body, empty: 'No description.' }) })
                    ]
                  }),
                  task.result ? jsxs('section', {
                    className: 'kv-drawer-section',
                    children: [
                      jsx('div', { className: 'kv-drawer-section-head', children: jsx('h3', { className: 'kv-section-title', children: 'Result' }) }),
                      jsx('div', { className: 'kv-panel', style: { padding: '12px 14px' }, children: jsx(Markdown, { text: task.result, empty: 'No result.' }) })
                    ]
                  }) : null,
                  (links.parents.length || links.children.length) ? jsxs('section', {
                    className: 'kv-drawer-section',
                    children: [
                      jsx('div', { className: 'kv-drawer-section-head', children: jsxs(Fragment, { children: [jsx('h3', { className: 'kv-section-title', children: 'Dependencies' }), jsx('span', { className: 'kv-section-count', children: links.parents.length + ' parents · ' + links.children.length + ' children' })] }) }),
                      jsx('div', {
                        className: 'kv-panel',
                        style: { padding: '6px 10px' },
                        children: [...links.parents.map(p => ({ ...p, direction: 'parent' })), ...links.children.map(c => ({ ...c, direction: 'child' }))].map(item => jsx('button', {
                          type: 'button',
                          className: 'kv-agent-ticket',
                          onClick: () => onOpen(item.id),
                          style: { padding: '6px 0' },
                          children: [
                            jsx('span', { className: 'kv-mono', children: item.direction === 'parent' ? 'parent' : 'child' }),
                            jsx('span', { className: 'kv-mono', children: item.id }),
                            jsx('span', { children: truncate(item.title || '(untitled)', 72) }),
                            item.status ? jsx(Status, { status: item.status }) : null
                          ]
                        }, item.direction + ':' + item.id))
                      })
                    ]
                  }) : null,
                  jsxs('section', {
                    className: 'kv-drawer-section',
                    children: [
                      jsx('div', { className: 'kv-drawer-section-head', children: jsxs(Fragment, { children: [jsx('h3', { className: 'kv-section-title', children: 'Runs' }), jsx('span', { className: 'kv-section-count', children: (detail.runs || []).length })] }) }),
                      (detail.runs || []).length ? jsx('div', {
                        className: 'kv-panel',
                        style: { padding: '0 12px' },
                        children: detail.runs.map(run => jsxs('div', {
                          className: 'kv-run',
                          children: [
                            jsxs('div', {
                              className: 'kv-run-head',
                              children: [
                                jsx('span', { className: 'kv-mono', children: '#' + run.id }),
                                jsx('span', { className: 'kv-mono', children: run.profile || 'unassigned' }),
                                jsx('span', { className: 'kv-status', 'data-status': run.status || 'unknown', children: [jsx('span', { className: 'kv-status-dot' }), String(run.status || 'unknown')] }),
                                run.outcome ? jsx('span', { className: 'kv-mono kv-muted', children: run.outcome }) : null,
                                jsx('span', { className: 'kv-mono kv-muted', children: fmtDuration(run.started_at, run.ended_at) }),
                                run.started_at ? jsx('span', { className: 'kv-muted', children: fmtWhen(run.started_at) }) : null
                              ]
                            }),
                            run.summary ? jsx('div', { className: 'kv-run-summary', children: jsx(Markdown, { text: run.summary }) }) : null,
                            run.error ? jsx('div', { className: 'kv-run-summary kv-md kv-muted', children: String(run.error) }) : null
                          ]
                        }, run.id))
                      }) : jsx('div', { className: 'kv-panel' }, jsx('div', { className: 'kv-empty', children: 'No runs recorded.' }))
                    ]
                  }),
                  jsxs('section', {
                    className: 'kv-drawer-section',
                    children: [
                      jsx('div', { className: 'kv-drawer-section-head', children: jsxs(Fragment, { children: [jsx('h3', { className: 'kv-section-title', children: 'Comments' }), jsx('span', { className: 'kv-section-count', children: (detail.comments || []).length })] }) }),
                      (detail.comments || []).length ? jsx('div', {
                        className: 'kv-panel',
                        style: { padding: '0 12px' },
                        children: detail.comments.map(comment => jsxs('div', {
                          className: 'kv-comment',
                          children: [
                            jsxs('div', {
                              className: 'kv-comment-head',
                              children: [
                                jsx('span', { className: 'kv-comment-author', children: comment.author || 'unknown' }),
                                jsx('span', { className: 'kv-comment-time', children: fmtWhen(comment.created_at) })
                              ]
                            }),
                            jsx(Markdown, { text: comment.body })
                          ]
                        }, comment.id))
                      }) : jsx('div', { className: 'kv-panel' }, jsx('div', { className: 'kv-empty', children: 'No comments yet.' }))
                    ]
                  }),
                  (detail.attachments || []).length ? jsxs('section', {
                    className: 'kv-drawer-section',
                    children: [
                      jsx('div', { className: 'kv-drawer-section-head', children: jsxs(Fragment, { children: [jsx('h3', { className: 'kv-section-title', children: 'Attachments' }), jsx('span', { className: 'kv-section-count', children: detail.attachments.length })] }) }),
                      jsx('div', {
                        className: 'kv-panel',
                        children: detail.attachments.map(att => jsxs('div', {
                          className: 'kv-row',
                          style: { cursor: 'default' },
                          children: jsxs('div', {
                            className: 'kv-row-main',
                            children: [
                              jsx('div', { className: 'kv-row-title', children: att.filename || 'Attachment ' + att.id }),
                              jsxs('div', {
                                className: 'kv-row-meta',
                                children: [
                                  jsx('span', { children: fmtBytes(att.size) }),
                                  att.content_type ? jsx('span', { children: att.content_type }) : null,
                                  att.uploaded_by ? jsx('span', { children: 'by ' + att.uploaded_by }) : null,
                                  att.created_at ? jsx('span', { children: fmtWhen(att.created_at) }) : null
                                ]
                              })
                            ]
                          })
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
                              jsx('span', { className: 'kv-section-count', children: (detail.events || []).length })
                            ]
                          }),
                          jsx('div', {
                            className: 'kv-panel',
                            style: { padding: '0 12px', marginTop: '8px' },
                            children: (detail.events || []).length ? detail.events.map(event => jsx(EventItem, { event }, event.id)) : jsx('div', { className: 'kv-empty', children: 'No events recorded.' })
                          })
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

function KanbanViewerPage() {
  const scope = useScope()
  const [boardSlug, setBoardSlugState] = useState(() => SELECTED_BOARDS.get(scope) || '')
  const [view, setView] = useState('overview')
  const [selectedTask, setSelectedTask] = useState(null)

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
    if (typeof nextView === 'string') setView(nextView)
  }, [])

  const snapshot = snapshotQuery.data
  const meta = snapshot && snapshot.meta ? snapshot.meta : null

  return jsxs('div', {
    className: 'kv-root',
    children: [
      jsx('header', {
        className: 'kv-header',
        children: jsxs(Fragment, {
          children: [
            jsxs('div', {
              className: 'kv-title-row',
              children: [
                jsxs('div', {
                  children: [
                    jsx('div', { className: 'kv-eyebrow', children: 'Read only · Kanban' }),
                    jsx('h1', { className: 'kv-title', children: meta && meta.board_name ? meta.board_name : 'Kanban Viewer' }),
                    jsx('div', {
                      className: 'kv-subtitle',
                      children: meta ? 'Board ' + meta.board + (meta.board_description ? ' · ' + meta.board_description : '') : 'Local board insights over the active gateway'
                    })
                  ]
                }),
                jsxs('div', {
                  className: 'kv-toolbar',
                  children: [
                    jsx('span', {
                      className: 'kv-pill',
                      children: [jsx('span', { className: 'kv-pill-dot' }), 'Observe only']
                    }),
                    boards && boards.boards && boards.boards.length ? jsx('select', {
                      className: 'kv-select',
                      value: boardValue,
                      onChange: e => selectBoard(e.target.value),
                      'aria-label': 'Select board',
                      children: boards.boards.map(b => jsx('option', { value: b.slug, children: b.archived ? b.name + ' (archived)' : b.name }, b.slug))
                    }) : null,
                    meta && meta.generated_at ? jsx('span', { className: 'kv-updated', children: 'Updated ' + fmtClock(meta.generated_at) }) : null
                  ]
                })
              ]
            }),
            jsx('nav', {
              className: 'kv-tabs',
              'aria-label': 'Kanban viewer sections',
              children: VIEWS.map(item => jsx('button', {
                type: 'button',
                className: 'kv-tab',
                'data-active': view === item.id ? 'true' : 'false',
                onClick: () => setView(item.id),
                children: item.label
              }, item.id))
            })
          ]
        })
      }),
      jsx('div', {
        className: 'kv-content',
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
                ? jsx(BoardView, { snapshot, onOpen: openTask })
                : view === 'tickets'
                  ? jsx(TicketsView, { snapshot, onOpen: openTask })
                  : view === 'dependencies'
                    ? jsx(LinksView, { snapshot, onOpen: openTask })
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
        data: { codicon: 'eye', label: 'Kanban Viewer', path: ROUTE }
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
