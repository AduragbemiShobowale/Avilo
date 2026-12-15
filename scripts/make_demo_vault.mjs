// Builds src/lib/demoVault.json: the demo passwords, encrypted with a demo code (AES-GCM, key from
// PBKDF2-SHA-256). The repository is public, so the passwords never appear in it in the clear;
// only someone given the demo code can use the one-click sign-in.
// Usage: node scripts/make_demo_vault.mjs <logins.json: {"email": "password"}> <demo code>
import { readFileSync, writeFileSync } from 'node:fs'
import { webcrypto as crypto } from 'node:crypto'

const [file, code] = process.argv.slice(2)
if (!file || !code) { console.error('usage: node scripts/make_demo_vault.mjs logins.json CODE'); process.exit(1) }
const logins = JSON.parse(readFileSync(file, 'utf8'))
const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12))
const iter = 310000
const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code.replace(/[^a-z0-9]/gi, '').toUpperCase()), 'PBKDF2', false, ['deriveKey'])
const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt'])
const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(logins))))
const b64 = (u) => Buffer.from(u).toString('base64')
writeFileSync(new URL('../src/lib/demoVault.json', import.meta.url), JSON.stringify({ v: 1, iter, salt: b64(salt), iv: b64(iv), ct: b64(ct) }) + '\n')
console.log('wrote src/lib/demoVault.json for', Object.keys(logins).length, 'accounts')
