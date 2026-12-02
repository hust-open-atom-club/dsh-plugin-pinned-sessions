/**
 * Browser half of dsh-plugin-pinned-sessions.
 *
 * Pinned sessions are an existing registry-global set (workspace.pinSession).
 * This plugin gives that set a dedicated "Pinned" block at the top of the left
 * sidebar: each row is an alias of a session that keeps living in its own
 * Workspace group, so pinning never moves a session between workspaces.
 *
 * It takes the seat of the sidebar's browsing region by wrapping the
 * registered occupant's component (adding a block above it), which keeps the
 * core workspace browser — search, tree, drag reorder, dialogs — untouched.
 */
window.__ModuleLoader__.load({
  id: '@hust-open-atom-club/dsh-plugin-pinned-sessions',
  factory: (require) => {
    'use strict'

    const React = require('react')
    const h = React.createElement

    let primitives
    try {
      primitives = require('@deepseek-ai/dsh-client-ui-primitives')
    } catch {
      primitives = {}
    }
    const PinIcon = primitives.IconPinFillRegular

    const NS = 'pinnedSessions'

    const DICTIONARIES = {
      zh: {
        title: '置顶',
        unpin: '取消置顶',
        untitled: '未命名',
        open: '打开会话',
        workspace: '工作区：{name}',
        ungrouped: '未分组',
      },
      en: {
        title: 'Pinned',
        unpin: 'Unpin',
        untitled: 'Untitled',
        open: 'Open session',
        workspace: 'Workspace: {name}',
        ungrouped: 'Ungrouped',
      },
    }

    const STYLE_ID = 'dsh-pinned-sessions/style'
    const STYLE_TEXT = [
      '.dsh-pinned{display:flex;flex-direction:column;padding:2px 0 4px}',
      '.dsh-pinned__header{display:flex;align-items:center;height:24px;padding:0 8px 0 12px;',
      'color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:20px;letter-spacing:0.01em}',
      '.dsh-pinned__list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}',
      '.dsh-pinned__row{display:flex;align-items:center;gap:6px;height:32px;box-sizing:border-box;',
      'padding:0 8px 0 12px;border-inline:3px solid transparent;background-clip:padding-box;',
      'border-radius:var(--dsw-radius-md);cursor:pointer;-webkit-user-select:none;user-select:none;',
      'color:var(--dsw-alias-label-primary);font-size:14px;line-height:20px}',
      '.dsh-pinned__row:hover{background-color:var(--dsw-alias-interactive-bg-hover)}',
      '.dsh-pinned__row.is-selected{background-color:var(--dsw-alias-interactive-bg-hover)}',
      '.dsh-pinned__row:focus-visible{outline:2px solid var(--dsw-alias-border-l4);outline-offset:-2px}',
      '.dsh-pinned__slot{flex:none;width:16px;height:20px;display:inline-flex;align-items:center;',
      'justify-content:center}',
      '.dsh-pinned__dot{width:6px;height:6px;border-radius:50%;',
      'background:var(--dsw-alias-state-success,#22c55e)}',
      '.dsh-pinned__row.is-waiting .dsh-pinned__dot{background:var(--dsw-alias-state-warning,#f59e0b)}',
      '.dsh-pinned__title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dsh-pinned__row.is-archived .dsh-pinned__title{color:var(--dsw-alias-label-tertiary)}',
      '.dsh-pinned__unpin{flex:none;display:inline-flex;align-items:center;justify-content:center;',
      'width:20px;height:20px;padding:0;border:none;border-radius:var(--dsw-radius-sm);',
      'background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer;opacity:0}',
      '.dsh-pinned__row:hover .dsh-pinned__unpin,.dsh-pinned__row:focus-within .dsh-pinned__unpin{opacity:1}',
      '.dsh-pinned__unpin:hover{background-color:var(--dsw-alias-interactive-bg-hover);',
      'color:var(--dsw-alias-label-secondary)}',
      '.dsh-pinned__unpin:focus-visible{opacity:1;outline:2px solid var(--dsw-alias-border-l4);outline-offset:1px}',
      '@media (hover:none){.dsh-pinned__unpin{opacity:1}}',
      '.dsh-pinned__separator{height:1px;margin:2px 12px 6px;background:var(--dsw-alias-border-l1,transparent)}',
    ].join('')

    /** Mount the section's stylesheet once per document. */
    function ensureStyle(doc) {
      if (doc.getElementById(STYLE_ID) !== null) return
      const style = doc.createElement('style')
      style.id = STYLE_ID
      style.textContent = STYLE_TEXT
      doc.head.append(style)
    }

    /** Basename of a host path, used when a Workspace carries no title. */
    function pathLabel(path) {
      if (typeof path !== 'string' || path === '') return ''
      const parts = path.split(/[\\/]+/).filter(Boolean)
      return parts.length === 0 ? path : parts[parts.length - 1]
    }

    /** Subscribe a component to one observable snapshot store. */
    function useSnapshot(store) {
      return React.useSyncExternalStore(
        React.useCallback(listener => store.subscribe(listener), [store]),
        React.useCallback(() => store.getSnapshot(), [store]),
      )
    }

    /** Translate through the plugin's own dictionary, re-rendered on locale changes. */
    function useTranslate(locale) {
      React.useSyncExternalStore(
        React.useCallback(listener => locale.subscribe(listener), [locale]),
        React.useCallback(() => locale.getSnapshot(), [locale]),
      )
      return React.useMemo(() => locale.bind(NS), [locale])
    }

    /** The selected Session id, the same retention signal the core tree uses. */
    function currentSessionId(list) {
      for (const summary of Object.values(list.byId)) {
        if ((summary.retainedBy?.mainView ?? 0) > 0) return summary.id
      }
      return undefined
    }

    /**
     * The row label: the Session's durable title, else the localized placeholder.
     * `displayTitle` is deliberately not used — its basename fallback would show a
     * Workspace name where the reader expects the Session's own name.
     */
    function sessionLabel(summary, t) {
      const title = (summary.title ?? '').trim()
      return title === '' ? t('untitled') : title
    }

    function PinnedRow({ summary, label, selected, running, waiting, t, onOpen, onUnpin }) {
      const title = sessionLabel(summary, t)
      return h(
        'li',
        { className: 'dsh-pinned__item' },
        h(
          'div',
          {
            role: 'button',
            tabIndex: 0,
            'aria-label': t('open') + ': ' + title,
            title: label === '' ? undefined : t('workspace', { name: label }),
            className: 'dsh-pinned__row'
              + (selected ? ' is-selected' : '')
              + (running ? ' is-running' : '')
              + (waiting ? ' is-waiting' : ''),
            onClick: () => { onOpen() },
            onKeyDown: (event) => {
              // The row owns Enter/Space for opening, but a key pressed on its
              // own unpin button must reach that button instead.
              if (event.target !== event.currentTarget) return
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              onOpen()
            },
          },
          h(
            'span',
            { className: 'dsh-pinned__slot', 'aria-hidden': 'true' },
            running || waiting ? h('span', { className: 'dsh-pinned__dot' }) : null,
          ),
          h('span', { className: 'dsh-pinned__title' }, title),
          h(
            'button',
            {
              type: 'button',
              title: t('unpin'),
              'aria-label': t('unpin') + ': ' + title,
              className: 'dsh-pinned__unpin',
              onClick: (event) => {
                event.stopPropagation()
                onUnpin()
              },
            },
            PinIcon === undefined ? h('span', { 'aria-hidden': 'true' }, '\u00d7') : h(PinIcon, { size: 14 }),
          ),
        ),
      )
    }

    /** The Pinned block: aliases of pinned sessions from every Workspace. */
    function PinnedSection({ services, locale }) {
      const t = useTranslate(locale)
      const { workspaces, sessions, uiWorkspace } = services
      const workspaceList = useSnapshot(workspaces.list)
      const sessionList = useSnapshot(sessions.list)

      const archived = new Set(workspaceList.archivedSessionIds ?? [])
      const owners = new Map()
      for (const workspace of workspaceList.items ?? []) {
        const label = workspace.title !== undefined && workspace.title !== ''
          ? workspace.title
          : pathLabel(workspace.path)
        for (const sessionId of workspace.sessionIds ?? []) owners.set(sessionId, label)
      }
      const current = currentSessionId(sessionList)
      const rows = []
      for (const sessionId of workspaceList.pinnedSessionIds ?? []) {
        if (archived.has(sessionId)) continue
        const summary = sessionList.byId[sessionId]
        if (summary === undefined || summary.blank === true || summary.origin === 'subagent') continue
        rows.push({
          summary,
          label: owners.get(sessionId) ?? t('ungrouped'),
          selected: sessionId === current,
        })
      }
      if (rows.length === 0) return null

      const open = sessionId => { uiWorkspace.openSession(sessionId) }
      const unpin = sessionId => {
        Promise.resolve(uiWorkspace.unpinSession(sessionId)).catch((reason) => {
          console.warn('pinned-sessions: unpin rejected:', reason)
        })
      }

      return h(
        'section',
        { className: 'dsh-pinned', 'aria-label': t('title') },
        h('div', { className: 'dsh-pinned__header' }, h('span', null, t('title'))),
        h(
          'ul',
          { className: 'dsh-pinned__list' },
          rows.map(row => h(PinnedRow, {
            key: row.summary.id,
            summary: row.summary,
            label: row.label,
            selected: row.selected,
            running: row.summary.running === true,
            waiting: false,
            t,
            onOpen: () => { open(row.summary.id) },
            onUnpin: () => { unpin(row.summary.id) },
          })),
        ),
        h('div', { className: 'dsh-pinned__separator', 'aria-hidden': 'true' }),
      )
    }

    /**
     * Wrap the sidebar's browsing region so the Pinned block renders above it.
     * Every wrap is recorded so disposing the plugin puts the occupant's own
     * component back: a disabled or reloaded plugin must leave the core browser
     * exactly as it found it.
     */
    function installSeat(ctx, services, locale) {
      const wraps = []
      const wrap = () => {
        for (const entry of ctx.slots.entries('sidebar.workspaces')) {
          if (entry === undefined || typeof entry.component !== 'function') continue
          if (entry.component.__dshPinnedWrapper === true) continue
          const Original = entry.component
          const Wrapped = function WorkspaceBrowserWithPinned(props) {
            const wide = props !== undefined && props.wide === true
            return h(
              React.Fragment,
              null,
              wide ? h(PinnedSection, { services, locale }) : null,
              h(Original, props),
            )
          }
          Wrapped.__dshPinnedWrapper = true
          Wrapped.__dshPinnedOriginal = Original
          entry.component = Wrapped
          wraps.push({ entry, original: Original, wrapped: Wrapped })
        }
      }
      ctx.effect(() => {
        const off = ctx.slots.subscribe('sidebar.workspaces', wrap)
        wrap()
        return () => {
          off()
          for (const { entry, original, wrapped } of wraps) {
            if (entry.component === wrapped) entry.component = original
          }
          wraps.length = 0
        }
      }, 'pinned-sessions: browsing-region seat')
    }

    const inject = ['slots', 'workspaces', 'sessions', 'uiWorkspace', 'locale']

    function apply(ctx) {
      ensureStyle(document)
      ctx.effect(() => ctx.locale.register(NS, DICTIONARIES), 'pinned-sessions: dictionaries')
      const services = {
        workspaces: ctx.get('workspaces'),
        sessions: ctx.get('sessions'),
        uiWorkspace: ctx.get('uiWorkspace'),
      }
      installSeat(ctx, services, ctx.locale)
    }

    return { apply, inject }
  },
})
