#!/usr/bin/env node
/**
 * Install this plugin into a local DSH profile (default: the desktop profile).
 *
 * The plugin is not published to a registry, so this wires it the way the
 * profile expects a bundle layer:
 *   1. link the package inside <profile>/node_modules
 *   2. add a "file:" dependency and the package name to dsh.profile.bundles
 *   3. keep a backup of the previous package.json
 *
 * Restart DeepSeek Harness afterwards: profile bundles are read at Host boot.
 *
 *   node install.mjs                     # install into ~/.dsh/profiles/desktop
 *   node install.mjs --profile web       # another profile
 *   node install.mjs --dry-run           # print the plan only
 *   node install.mjs --uninstall         # remove the wiring again
 */
import {
  copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const PACKAGE = '@hust-open-atom-club/dsh-plugin-pinned-sessions'
const here = dirname(fileURLToPath(import.meta.url))

/** Parse the small flag surface this script needs. */
function parseArgs(argv) {
  const parsed = { profile: 'desktop', dryRun: false, uninstall: false }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--dry-run') parsed.dryRun = true
    else if (arg === '--uninstall') parsed.uninstall = true
    else if (arg === '--profile') { parsed.profile = argv[++index] }
    else if (arg.startsWith('--profile=')) { parsed.profile = arg.slice('--profile='.length) }
    else throw new Error('unknown argument: ' + arg)
  }
  return parsed
}

const options = parseArgs(process.argv.slice(2))
const dshHome = process.env.DSH_HOME ?? join(homedir(), '.dsh')
const profileDir = join(dshHome, 'profiles', options.profile)
const manifestPath = join(profileDir, 'package.json')
const linkPath = join(profileDir, 'node_modules', PACKAGE)

if (!existsSync(manifestPath)) {
  console.error('no DSH profile at ' + manifestPath)
  process.exit(1)
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
manifest.dependencies ??= {}
manifest.dsh ??= {}
manifest.dsh.profile ??= {}
manifest.dsh.profile.bundles ??= []

if (options.uninstall) {
  delete manifest.dependencies[PACKAGE]
  manifest.dsh.profile.bundles = manifest.dsh.profile.bundles.filter(name => name !== PACKAGE)
  console.log('plan: unlink ' + linkPath)
  console.log('plan: drop ' + PACKAGE + ' from dependencies and bundles')
  if (!options.dryRun) {
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
    try {
      if (lstatSync(linkPath).isSymbolicLink()) unlinkSync(linkPath)
    } catch {
      // nothing installed
    }
    console.log('done — restart DeepSeek Harness to unload the plugin')
  }
  process.exit(0)
}

const dependency = 'file:' + resolve(here)
manifest.dependencies[PACKAGE] = dependency
if (!manifest.dsh.profile.bundles.includes(PACKAGE)) manifest.dsh.profile.bundles.push(PACKAGE)

console.log('plan: link ' + linkPath + ' -> ' + resolve(here))
console.log('plan: set dependencies.' + PACKAGE + ' = ' + dependency)
console.log('plan: bundles = ' + manifest.dsh.profile.bundles.join(', '))
if (options.dryRun) process.exit(0)

mkdirSync(dirname(linkPath), { recursive: true })
replaceWithLink(linkPath)
symlinkSync(resolve(here), linkPath, 'dir')
copyFileSync(manifestPath, manifestPath + '.bak-pinned-sessions')
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
console.log('done — restart DeepSeek Harness to load the plugin')

/**
 * Remove whatever occupies the link slot: a stale symlink is unlinked, and a
 * previously copied package directory is replaced by the link.
 * @param path - node_modules entry owned by this installer.
 */
function replaceWithLink(path) {
  try {
    const stats = lstatSync(path)
    if (stats.isSymbolicLink()) unlinkSync(path)
    else rmSync(path, { recursive: true, force: true })
  } catch {
    // absent: nothing to replace
  }
}
