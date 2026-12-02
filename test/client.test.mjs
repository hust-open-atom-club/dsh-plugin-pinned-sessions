/**
 * Smoke tests for the prebuilt browser bundle and the package wiring.
 *
 * The bundle is a hand-written client module in DSH's loader format, so these
 * tests check the contract the Host and the browser depend on: one registration
 * under the package name, a factory that resolves only baseline externals, the
 * Cordis plugin face with the services the seat needs, and a seat that leaves
 * the core occupant exactly as it found it.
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

const resolveExternal = (specifier) => {
  if (specifier === 'react') return react
  if (specifier === '@deepseek-ai/dsh-client-ui-primitives') return primitives
  throw new Error('non-baseline external: ' + specifier)
}

/**
 * Load the bundle against captured loader registrations and a document that
 * records the stylesheet it mounts.
 * @returns the loader registrations and the recorded style elements.
 */
async function loadBundle() {
  const registrations = []
  const styles = []
  const document = {
    getElementById: () => null,
    createElement: () => {
      const style = { id: '', textContent: '' }
      styles.push(style)
      return style
    },
    head: { append() {} },
  }
  vm.runInNewContext(await read('lib/client.js'), {
    window: { __ModuleLoader__: { load: (registration) => { registrations.push(registration) } } },
    document,
    console,
  })
  return { registrations, styles }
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
  assert.deepEqual([...face.inject], ['slots', 'workspaces', 'sessions', 'uiWorkspace', 'locale'])
  assert.deepEqual(requested.sort(), ['@deepseek-ai/dsh-client-ui-primitives', 'react'])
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

/** Build the client context the seat touches, with one registered occupant. */
function makeContext(occupant) {
  const entries = [{ component: occupant, options: { name: 'sidebar.workspaces' } }]
  const disposers = []
  return {
    entries,
    disposers,
    ctx: {
      effect: (fn) => { const dispose = fn(); disposers.push(dispose); return dispose },
      locale: {
        register: () => () => {},
        bind: () => () => '',
        subscribe: () => () => {},
        getSnapshot: () => ({ revision: 1 }),
      },
      get: () => ({ list: { getSnapshot: () => ({}), subscribe: () => () => {} } }),
      slots: { entries: () => entries, subscribe: () => () => {} },
    },
  }
}

test('the seat wraps the browsing-region occupant and restores it on dispose', async () => {
  const { registrations } = await loadBundle()
  const face = registrations[0].factory(resolveExternal)
  /** The core occupant this plugin must leave untouched when it goes away. */
  function Occupant() { return null }
  const { ctx, entries, disposers } = makeContext(Occupant)

  face.apply(ctx)
  assert.notEqual(entries[0].component, Occupant, 'the occupant must be wrapped while mounted')
  assert.equal(entries[0].component.__dshPinnedWrapper, true)
  assert.equal(entries[0].component.__dshPinnedOriginal, Occupant)

  for (const dispose of disposers.reverse()) if (typeof dispose === 'function') dispose()
  assert.equal(entries[0].component, Occupant, 'disposing must restore the core occupant')
})

test('applying mounts one stylesheet built from the sidebar design tokens', async () => {
  const { registrations, styles } = await loadBundle()
  const face = registrations[0].factory(resolveExternal)
  const { ctx } = makeContext(function Occupant() { return null })

  face.apply(ctx)
  assert.equal(styles.length, 1)
  const css = styles[0].textContent
  for (const selector of ['.dsh-pinned{', '.dsh-pinned__row{', '.dsh-pinned__unpin:focus-visible']) {
    assert.ok(css.includes(selector), 'missing ' + selector)
  }
  assert.ok(css.includes('var(--dsw-radius-md)'), 'rows must use the sidebar radius token')
  assert.ok(!css.includes('undefined'), 'no broken token interpolation')
})
