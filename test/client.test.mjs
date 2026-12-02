/**
 * Contract tests for the prebuilt browser bundle and the package wiring.
 *
 * The bundle is a hand-written client module in DSH's loader format, so these
 * tests pin what the Host, the module table and the sidebar shell depend on: one
 * registration under the package name, a factory that resolves only baseline
 * externals, the Cordis plugin face, a block that mounts (and disposes) beside
 * the core browser without replacing it, and a stylesheet that follows the
 * sidebar's own design tokens.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import vm from 'node:vm'

const read = async (relative) => readFile(new URL('../' + relative, import.meta.url), 'utf8')

/** Minimal React stand-in: the bundle only reads these at module scope. */
const react = {
  Fragment: 'fragment',
  createElement: (type, props, ...children) => ({ type, props, children }),
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
  useSyncExternalStore: () => undefined,
}

const primitives = { IconPinFillRegular: () => null }

/** Every root the bundle creates, so a test can assert mount and unmount. */
const roots = []
const reactDomClient = {
  createRoot: (host) => {
    const root = { host, rendered: null, unmounted: false }
    root.render = (node) => { root.rendered = node }
    root.unmount = () => { root.unmounted = true }
    roots.push(root)
    return root
  },
}

const resolveExternal = (specifier) => {
  if (specifier === 'react') return react
  if (specifier === 'react-dom/client') return reactDomClient
  if (specifier === '@deepseek-ai/dsh-client-ui-primitives') return primitives
  throw new Error('non-baseline external: ' + specifier)
}

/**
 * Document stub carrying the sidebar's browsing region: the scroll area that
 * binds it, the region box, one host element and one style element.
 */
function makeDocument() {
  const region = {
    children: [],
    firstElementChild: { tag: 'WorkspaceBrowser' },
    insertBefore(node) {
      node.isConnected = true
      this.children.unshift(node)
    },
  }
  const scrollport = { lastElementChild: region }
  const hosts = []
  const style = { id: '', textContent: '' }
  const doc = {
    body: { tag: 'body' },
    querySelector: (selector) => (selector === '[data-sidebar-scrollport]' ? scrollport : null),
    getElementById: () => null,
    // First request is the stylesheet, every later one is a host div.
    createElement: () => {
      if (style.id === '' && style.textContent === '') return style
      const host = {
        isConnected: false,
        className: '',
        attributes: {},
        setAttribute(name) { this.attributes[name] = '' },
        remove() { this.isConnected = false },
      }
      hosts.push(host)
      return host
    },
    head: { append() {} },
  }
  return { doc, region, hosts, style }
}

/** Load the bundle against the stub document and capture loader registrations. */
async function loadBundle() {
  roots.length = 0
  const registrations = []
  const dom = makeDocument()
  const observers = []
  class MutationObserverStub {
    constructor(callback) { this.callback = callback; this.disconnected = false }
    observe() {}
    disconnect() { this.disconnected = true }
  }
  // Record observers through the constructor the bundle instantiates.
  const RecordingObserver = class extends MutationObserverStub {
    constructor(callback) { super(callback); observers.push(this) }
  }
  vm.runInNewContext(await read('lib/client.js'), {
    window: { __ModuleLoader__: { load: (registration) => { registrations.push(registration) } } },
    document: dom.doc,
    MutationObserver: RecordingObserver,
    console,
  })
  return { registrations, dom, observers }
}

/** Client context stub: captures effect disposers and exposes the services. */
function makeContext() {
  const disposers = []
  return {
    disposers,
    ctx: {
      effect: (fn) => {
        const dispose = fn()
        disposers.push(dispose)
        return dispose
      },
      locale: {
        register: () => () => {},
        bind: () => () => '',
        subscribe: () => () => {},
        getSnapshot: () => ({ revision: 1 }),
      },
      get: () => ({ list: { getSnapshot: () => ({}), subscribe: () => () => {} } }),
    },
  }
}

test('the browser bundle registers once under the package name', async () => {
  const { registrations } = await loadBundle()
  assert.equal(registrations.length, 1)
  assert.equal(registrations[0].id, '@hust-open-atom-club/dsh-plugin-pinned-sessions')
})

test('the factory stays inside the module table and exposes the Cordis face', async () => {
  const { registrations } = await loadBundle()
  const requested = []
  const face = registrations[0].factory((specifier) => {
    requested.push(specifier)
    return resolveExternal(specifier)
  })
  assert.equal(typeof face.apply, 'function')
  assert.deepEqual([...face.inject], ['workspaces', 'sessions', 'uiWorkspace', 'locale'])
  assert.deepEqual(requested.sort(), ['@deepseek-ai/dsh-client-ui-primitives', 'react', 'react-dom/client'])
})

test('the host half is a Cordis plugin', async () => {
  const host = await import('../lib/index.js')
  assert.equal(typeof host.apply, 'function')
})

test('the manifest wires the browser bundle and the bundle layer', async () => {
  const manifest = JSON.parse(await read('package.json'))
  assert.equal(manifest.exports['./client'], './lib/client.js')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.match(await read('cordis.patch.yml'), /name: '@hust-open-atom-club\/dsh-plugin-pinned-sessions'/)
})

test('applying mounts the block beside the core browser instead of replacing it', async () => {
  const { registrations, dom } = await loadBundle()
  const face = registrations[0].factory(resolveExternal)
  const { ctx } = makeContext()

  face.apply(ctx)
  assert.equal(dom.hosts.length, 1, 'exactly one host is created')
  assert.equal(dom.hosts[0].isConnected, true, 'the host attaches to the browsing region')
  assert.equal(dom.region.children[0], dom.hosts[0], 'the host renders above the core browser')
  assert.equal(dom.region.firstElementChild.tag, 'WorkspaceBrowser', 'the core browser element is untouched')
  assert.equal(roots.length, 1, 'the block renders in its own root')
  assert.notEqual(roots[0].rendered, null, 'the section is rendered')
})

test('disposing unmounts the block and drops the host', async () => {
  const { registrations, dom, observers } = await loadBundle()
  const face = registrations[0].factory(resolveExternal)
  const { ctx, disposers } = makeContext()

  face.apply(ctx)
  const host = dom.hosts[0]
  const observer = observers[0]
  for (const dispose of disposers.reverse()) if (typeof dispose === 'function') dispose()
  assert.equal(host.isConnected, false, 'the host leaves the DOM')
  assert.equal(roots[0].unmounted, true, 'the React root is unmounted')
  assert.equal(observer.disconnected, true, 'the attach observer stops watching')
})

test('applying mounts one stylesheet built from the sidebar design tokens', async () => {
  const { registrations, dom } = await loadBundle()
  const face = registrations[0].factory(resolveExternal)
  const { ctx } = makeContext()

  face.apply(ctx)
  const css = dom.style.textContent
  for (const selector of ['.dsh-pinned{', '.dsh-pinned__row{', '.dsh-pinned__unpin:focus-visible', '.dsh-pinned-host{']) {
    assert.ok(css.includes(selector), 'missing ' + selector)
  }
  assert.ok(css.includes('var(--dsw-radius-md)'), 'rows must use the sidebar radius token')
  assert.ok(css.includes('[data-sidebar-scrollport] .dsh-pinned-host'), 'the host hides on the collapsed rail')
  assert.ok(!css.includes('undefined'), 'no broken token interpolation')
})
test('the package carries the display name and icon the Plugins page reads', async () => {
  const manifest = JSON.parse(await read('package.json'))
  assert.equal(manifest.exports['./icon'], './icon.svg', 'the icon export is what the inventory serves')
  assert.equal(manifest.exports['./locale/*.json'], './locale/*.json')
  assert.ok(manifest.files.includes('icon.svg'), 'the icon must ship in the tarball')
  assert.ok(manifest.files.includes('locale/*.json'), 'the locale metadata must ship in the tarball')
  for (const [locale, title] of [['zh', '置顶会话'], ['en', 'Pinned sessions']]) {
    const meta = JSON.parse(await read('locale/' + locale + '.json'))
    assert.equal(meta.meta.title, title)
    assert.ok(typeof meta.meta.description === 'string' && meta.meta.description.length > 20)
  }
  const icon = await read('icon.svg')
  assert.match(icon, /^<svg[^>]+viewBox="0 0 512 512"/, 'a standalone 512px SVG')
  for (const fill of ['#161b32', '#8799ff', '#adbcfa', '#e6ebff']) {
    assert.ok(icon.toLowerCase().includes(fill), 'missing layer ' + fill)
  }
})
test('the package licence matches the LICENSE file', async () => {
  const manifest = JSON.parse(await read('package.json'))
  const licence = await read('LICENSE')
  assert.equal(manifest.license, 'MIT')
  assert.match(licence, /^MIT License/)
  assert.match(licence, /Permission is hereby granted, free of charge/)
})
