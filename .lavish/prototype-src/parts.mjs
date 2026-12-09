import { ic, icSm } from './icons.mjs';
export { ic, icSm };

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

let uid = 0;
export const id = (p = 'f') => `${p}-${++uid}`;

export function art(screen, name, state, route, body, note) {
  return `<section class="ds-artboard" data-screen="${screen}" data-name="${esc(name)}" data-state="${state}" data-route="${esc(route)}"${note ? ` data-note="${esc(note)}"` : ''}>
<div class="page">${body}</div>
</section>\n`;
}

// ---- small components
export const badge = (text, v = '', icon = '') => `<span class="badge${v ? ' badge-' + v : ''}">${icon ? icSm(icon) : ''}${text}</span>`;
export const recBadge = (text = 'Recording') => `<span class="badge badge-accent"><span class="rec" aria-hidden="true"></span>${text}</span>`;
export const source = (t, label, goto = 'S-14:transcript', current = false) => `<a class="source" href="#" data-goto="${goto}"${current ? ' aria-current="true"' : ''} aria-label="Source: ${t} in the transcript${label ? ' of ' + esc(label) : ''}">${t}${icSm('arrowUpRight')}</a>`;
export const btn = (label, { v = '', icon = '', iconEnd = '', goto = '', size = '', attrs = '', href = false, block = false, disabled = false, busy = false } = {}) => {
  const cls = ['btn', v && 'btn-' + v, size && 'btn-' + size, block && 'btn-block'].filter(Boolean).join(' ');
  const inner = `${busy ? '<span class="spinner" aria-hidden="true"></span>' : icon ? ic(icon) : ''}${label}${iconEnd ? ic(iconEnd) : ''}`;
  const g = goto ? ` data-goto="${goto}"` : '';
  if (href) return `<a class="${cls}" href="#"${g} ${attrs}>${inner}</a>`;
  return `<button type="button" class="${cls}"${g}${disabled ? ' disabled' : ''}${busy ? ' aria-busy="true"' : ''} ${attrs}>${inner}</button>`;
};
export const iconBtn = (icon, label, { v = 'ghost', goto = '', size = '', attrs = '' } = {}) => `<button type="button" class="btn btn-icon${v ? ' btn-' + v : ''}${size ? ' btn-' + size : ''}" aria-label="${esc(label)}"${goto ? ` data-goto="${goto}"` : ''} ${attrs}>${ic(icon)}</button>`;
export const avatar = (initials, name, cls = '') => `<span class="avatar ${cls}" aria-hidden="true" title="${esc(name)}">${initials}</span>`;

export function field({ label, type = 'text', value = '', placeholder = '', error = '', opt = false, mono = false, auto = '', icon = '', disabled = false, inputmode = '' }) {
  const i = id('in');
  const e = error ? id('err') : '';
  const control = `<input class="input${mono ? ' input-mono' : ''}" id="${i}" type="${type}"${value ? ` value="${esc(value)}"` : ''}${placeholder ? ` placeholder="${esc(placeholder)}"` : ''}${auto ? ` autocomplete="${auto}"` : ''}${inputmode ? ` inputmode="${inputmode}"` : ''}${disabled ? ' disabled' : ''}${error ? ` aria-invalid="true" aria-describedby="${e}"` : ''}>`;
  return `<div class="field${error ? ' has-error' : ''}"><label class="label" for="${i}">${label}${opt ? ' <span class="opt">(optional)</span>' : ''}</label>${icon ? `<div class="input-group">${ic(icon)}${control}</div>` : control}${error ? `<span class="field-error" id="${e}" role="alert">${icSm('alertCircle')}<span>${error}</span></span>` : ''}</div>`;
}
export function textarea({ label, value = '', placeholder = '', error = '' }) {
  const i = id('ta'); const e = error ? id('err') : '';
  return `<div class="field${error ? ' has-error' : ''}"><label class="label" for="${i}">${label}</label><textarea class="textarea" id="${i}"${placeholder ? ` placeholder="${esc(placeholder)}"` : ''}${error ? ` aria-invalid="true" aria-describedby="${e}"` : ''}>${esc(value)}</textarea>${error ? `<span class="field-error" id="${e}" role="alert">${icSm('alertCircle')}<span>${error}</span></span>` : ''}</div>`;
}
// shadcn Select: a button that opens a listbox
export function select({ label, value, options = null, open = false, error = '' }) {
  const i = id('sel'); const l = id('lbl'); const lb = id('lb'); const e = error ? id('err') : '';
  const list = open && options ? `<div class="listbox" role="listbox" id="${lb}" aria-labelledby="${l}">${options.map((o) => `<div class="option" role="option" aria-selected="${o === value}">${o}${o === value ? icSm('check') : ''}</div>`).join('')}</div>` : '';
  return `<div class="field${error ? ' has-error' : ''}"><span class="label" id="${l}">${label}</span><button type="button" class="select" id="${i}" aria-haspopup="listbox" aria-expanded="${open}" aria-labelledby="${l} ${i}"${open ? ` aria-controls="${lb}"` : ''}${error ? ` aria-invalid="true" aria-describedby="${e}"` : ''}><span class="value">${value}</span>${icSm('chevronDown')}</button>${list}${error ? `<span class="field-error" id="${e}" role="alert">${icSm('alertCircle')}<span>${error}</span></span>` : ''}</div>`;
}
export function toggleGroup(label, items, pressed, { block = false, icons = {} } = {}) {
  return `<div class="toggle-group${block ? ' block' : ''}" role="group" aria-label="${esc(label)}">${items.map((t) => `<button type="button" class="toggle-item" aria-pressed="${t === pressed}">${icons[t] ? icSm(icons[t]) : ''}${t}</button>`).join('')}</div>`;
}
export function check(text, checked = false, error = '') {
  const i = id('cb'); const e = error ? id('err') : '';
  return `<div class="field${error ? ' has-error' : ''}"><label class="check" for="${i}"><input type="checkbox" id="${i}"${checked ? ' checked' : ''}${error ? ` aria-invalid="true" aria-describedby="${e}"` : ''}><span class="check-text">${text}</span></label>${error ? `<span class="field-error" id="${e}" role="alert">${icSm('alertCircle')}<span>${error}</span></span>` : ''}</div>`;
}
export function switchRow(label, on, desc = '') {
  const l = id('sw');
  return `<div class="switch-row"><span><span class="label" id="${l}">${label}</span>${desc ? `<span class="caption block">${desc}</span>` : ''}</span><button type="button" class="switch" role="switch" aria-checked="${on}" aria-label="${esc(label.replace(/<[^>]*>/g, ''))}"></button></div>`;
}
export const themeSwitch = (pressed = 'System') => toggleGroup('Theme', ['Light', 'Dark', 'System'], pressed, { icons: { Light: 'sun', Dark: 'moon', System: 'monitor' } });

export const alert = (v, icon, title, body = '', actions = '', role = '') => `<div class="alert alert-${v}"${role ? ` role="${role}"` : ''}>${ic(icon)}<p class="alert-title">${title}</p>${body ? `<p class="alert-body">${body}</p>` : ''}${actions ? `<div class="alert-actions">${actions}</div>` : ''}</div>`;
export const empty = (icon, title, desc, actions = '') => `<div class="empty">${`<div class="empty-media">${ic(icon)}</div>`}<h2 class="empty-title">${title}</h2><p class="empty-desc">${desc}</p>${actions ? `<div class="btn-row">${actions}</div>` : ''}</div>`;
export const sk = (cls, w = '') => `<span class="skeleton ${cls}"${w ? ` style="width:${w}"` : ''}></span>`;
export const loadingLabel = (t) => `<p class="loading-label" role="status"><span class="spinner" aria-hidden="true"></span>${t}</p>`;
export const errorCard = (title, body, req, retryLabel = 'Try again') => `<div class="card"><div class="empty">${`<div class="empty-media">${ic('wifiOff')}</div>`}<h2 class="empty-title">${title}</h2><p class="empty-desc">${body}</p><div class="btn-row">${btn(retryLabel, { icon: 'refresh' })}</div><p class="meta">Request ID <span class="mono">${req}</span></p></div></div>`;

export const brand = (goto = 'S-1') => `<a class="brand" href="#" data-goto="${goto}" aria-label="MeetScript home"><span class="brand-mark" aria-hidden="true"></span><span class="brand-word" aria-hidden="true">MeetScript</span></a>`;

// ---- Marketing shell
export function mkNav({ current = '', signedIn = false } = {}) {
  const link = (t, goto, cur) => `<a href="#" data-goto="${goto}"${cur ? ' aria-current="page"' : ''}>${t}</a>`;
  const right = signedIn
    ? `${btn('Open your notebook', { goto: 'S-10', href: true, iconEnd: 'arrowRight' })}`
    : `<a class="arrow-link signin" href="#" data-goto="S-6">Sign in</a>${btn('Sign up', { goto: 'S-6:sign-up', href: true })}`;
  return `<header class="mk-nav"><div class="wrap">${brand()}<nav class="mk-links" aria-label="Main">${link('How it works', 'S-1', false)}${link('Privacy', 'S-4', current === 'privacy')}${link('About', 'S-2', current === 'about')}${link('Sample meeting', 'S-10:sample', false)}</nav><div class="mk-account" role="group" aria-label="Account">${right}${iconBtn('menu', 'Open the menu', { attrs: 'aria-expanded="false"' }).replace('class="btn btn-icon btn-ghost"', 'class="btn btn-icon btn-ghost mk-menu-btn"')}</div></div></header>`;
}
export function footer() {
  return `<footer class="footer"><div class="wrap"><div class="footer-brand">${brand()}<p class="small muted">A personal meeting agent for Google Meet. It attends visibly, records with consent and writes minutes you can check against what was said.</p></div><div class="footer-cols"><div class="footer-col"><h2>Product</h2><a href="#" data-goto="S-1">How it works</a><a href="#" data-goto="S-10:sample">Sample meeting</a><a href="#" data-goto="S-6">Sign in</a></div><div class="footer-col"><h2>Company</h2><a href="#" data-goto="S-2">About</a><a href="mailto:hello@meetscript.app">hello@meetscript.app</a></div><div class="footer-col"><h2>Legal</h2><a href="#" data-goto="S-4">Privacy</a><a href="#" data-goto="S-3">Terms</a></div></div><div class="footer-base"><p class="meta">Runs on Cloudflare · Google Meet only · No paid plans</p>${themeSwitch('System')}</div></div></footer>`;
}
export const site = (body, opts = {}) => `<div class="site"><a class="skip-link" href="#main">Skip to content</a>${mkNav(opts)}<main class="site-main" id="main">${body}</main>${opts.noFooter ? '' : footer()}</div>`;

// ---- App shell
const NAV = [
  ['home', 'Home', 'S-10', 'home'],
  ['meetings', 'Meetings', 'S-13', 'meetings'],
  ['inbox', 'Inbox', 'S-19', 'inbox', '2'],
  ['scheduled', 'Scheduled', 'S-20', 'calendar'],
  ['chat', 'Chat', 'S-16', 'chat'],
  ['actions', 'Actions', 'S-17', 'actions'],
];
export function appShell(body, { current = 'home', crumbs = [], title = '', overlay = '', menuOpen = false, toast = '', noJoin = false, inboxCount = '2', agentState = 'Ready', sample = false, visitor = false } = {}) {
  const navItem = ([k, label, goto, icon, count]) => `<a class="nav-item" href="#" data-goto="${goto}"${current === k ? ' aria-current="page"' : ''}>${ic(icon)}<span>${label}</span>${count && inboxCount ? `<span class="badge badge-count" aria-label="${inboxCount} need approval">${inboxCount}</span>` : ''}</a>`;
  const dockItems = NAV.slice(0, 5).map(([k, label, goto, icon, count]) => `<a href="#" data-goto="${goto}"${current === k ? ' aria-current="page"' : ''}>${ic(icon)}<span>${label}</span>${count && inboxCount ? `<span class="badge badge-count" aria-label="${inboxCount} need approval">${inboxCount}</span>` : ''}</a>`).join('');
  const crumbHtml = crumbs.length ? crumbs.map((c, i) => (i === crumbs.length - 1 ? `<b aria-current="page">${c[0]}</b>` : `<a class="link-quiet" href="#" data-goto="${c[1]}">${c[0]}</a>${icSm('chevronRight')}`)).join('') : `<b aria-current="page">${title}</b>`;
  const join = noJoin ? '' : btn('Join meeting', { icon: 'plus', goto: 'S-15', size: 'sm' });
  const menu = menuOpen ? accountMenu() : '';
  const acct = visitor ? btn('Sign up', { goto: 'S-6:sign-up', href: true, size: 'sm' }) : `<button type="button" class="btn btn-icon btn-ghost" aria-label="Account menu for Maya Okafor" aria-haspopup="menu" aria-expanded="${menuOpen}" data-goto="S-8">${avatar('MO', 'Maya Okafor')}</button>`;
  const agentDot = agentState === 'Ready' ? badge('Ready', 'success', 'checkCircle') : agentState === 'Suspended' ? badge('Suspended', 'danger', 'ban') : badge('Set up', 'warning', 'alert');
  return `<div class="shell"><a class="skip-link" href="#main">Skip to content</a>
<header class="app-header">${iconBtn('menu', 'Open navigation', { attrs: 'aria-expanded="false"' })}${brand('S-10')}${noJoin ? '' : btn('Join', { icon: 'plus', goto: 'S-15', size: 'sm' })}${acct}</header>
<aside class="side" aria-label="Notebook">${brand('S-10')}<button type="button" class="ws-switch" aria-haspopup="menu" aria-expanded="false"><span><span class="caption block">Workspace</span>Product team</span>${icSm('chevronDown')}</button><nav aria-label="Notebook"><div class="nav-list">${NAV.map(navItem).join('')}<p class="nav-group-label">Your agent</p>${navItem(['agent', 'Agent', 'S-18', 'agent'])}${navItem(['settings', 'Settings', 'S-21', 'settings'])}</div></nav><div class="side-foot"><a class="agent-chip" href="#" data-goto="S-18"><span class="row-between"><b>MeetScript — recording</b>${agentDot}</span><span class="addr">7k2q9f@agent.meetscript.app</span></a></div></aside>
<div class="sheet-main"><div class="topbar"><nav class="crumbs" aria-label="Breadcrumb">${crumbHtml}</nav>${join}${acct}</div>${menu}
<main class="content" id="main">${sample ? sampleBanner() : ''}${body}</main></div>
<nav class="dock" aria-label="Notebook shortcuts">${dockItems}</nav>${toast ? `<div class="toast-region" role="status">${toast}</div>` : '<div class="toast-region" role="status"></div>'}${overlay}</div>`;
}
export const sampleBanner = () => `<div class="sample-banner" role="note">${ic('info')}<span><b>Sample meeting — not a live recording.</b> These notes show how MeetScript works. No bot joins, and nothing here is saved.</span></div>`;
export function accountMenu() {
  return `<div class="menu menu-account" role="menu" aria-label="Account"><div class="menu-label"><b class="block">Maya Okafor</b><span class="muted">Owner · Product team</span></div><div class="menu-sep" role="separator"></div><a class="menu-item is-focused" role="menuitem" href="#" data-goto="S-11">${ic('user')}Account</a><a class="menu-item" role="menuitem" href="#" data-goto="S-18">${ic('agent')}Your agent</a><a class="menu-item" role="menuitem" href="#" data-goto="S-21">${ic('settings')}Workspace settings</a><div class="menu-sep" role="separator"></div><div class="menu-label"><span class="caption block">Theme</span>${themeSwitch('System')}</div><div class="menu-sep" role="separator"></div><button type="button" class="menu-item" role="menuitem" data-goto="S-9">${ic('logout')}Sign out</button></div>`;
}
export const pageHead = (title, desc = '', right = '', eyebrow = '') => `<header class="page-head">${eyebrow ? `<p class="eyebrow">${eyebrow}</p>` : ''}<div class="page-head-row"><div class="stack-2"><h1 class="title">${title}</h1>${desc ? `<p class="muted measure">${desc}</p>` : ''}</div>${right ? `<div class="btn-row">${right}</div>` : ''}</div></header>`;
export const settingsNav = (cur) => `<nav class="settings-nav" aria-label="Settings">${[['Workspace', 'S-21'], ['Members', 'S-22'], ['Privacy', 'S-23'], ['Usage', 'S-24'], ['Delivery', 'S-25']].map(([t, g]) => `<a href="#" data-goto="${g}"${t === cur ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
