/**
 * Smoke tests for the prebuilt browser bundle and the package wiring.
 *
 * The bundle is a hand-written client module in DSH's loader format, so these
 * tests check the contract the Host and the browser depend on: one registration
 * under the package name, a factory that resolves only baseline externals, and
 * the Cordis plugin face with the services the seat needs.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import vm from 'node:vm'

const read = async (relative) => readFile(new URL('../' + relative, import.meta.url), 'utf8')

/** Minimal React stand-in: the bundle only reads these at module and component scope. */
const react = {
  Fragment: 'fragment',
  createElement: (type, props, ...children) => ({ type, props, children }),
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
  useSyncExternalStore: () => undefined,
}

const primitives = { IconPinFillRegular: () => null }

/** Load the bundle against captured loader registrations. */
async function loadBundle() {
  const registrations = []
  const context = {
    window: { __ModuleLoader__: { load: (registration) => { registrations.push(registration) } } },
    document: { getElementById: () => null },
    console,
  }
  vm.runInNewContext(await read('lib/client.js'), context)
  return registrations
}

test('the browser bundle registers once under the package name', async () => {
  const registrations = await loadBundle()
  assert.equal(registrations.length, 1)
  assert.equal(registrations[0].id, 'dsh-plugin-pinned-sessions')
})

test('the factory exposes the Cordis plugin face and stays inside the module table', async () => {
  const [registration] = await loadBundle()
  const requested = []
  const face = registration.factory((specifier) => {
    requested.push(specifier)
    if (specifier === 'react') return react
    if (specifier === '@deepseek-ai/dsh-client-ui-primitives') return primitives
    throw new Error('non-baseline external: ' + specifier)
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
  const patch = await read('cordis.patch.yml')
  assert.match(patch, /name: dsh-plugin-pinned-sessions/)
})
