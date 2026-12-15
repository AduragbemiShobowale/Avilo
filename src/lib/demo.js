// The vault is not in the public repository; a deployment that has it gets the one-click sign-in.
const found = Object.values(import.meta.glob('./demoVault.json', { eager: true, import: 'default' }))
const vault = found[0] || null
export const hasVault = !!vault

// One-click demo sign-in. The passwords ship encrypted (see scripts/make_demo_vault.mjs); the demo
// code unlocks them in this browser only and is remembered on this device.
const KEY = 'avilo-demo-code'
const b = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const norm = (code) => String(code || '').replace(/[^a-z0-9]/gi, '').toUpperCase()

export async function unlock(code) {
  if (!vault) throw new Error('One-click demo sign-in is not set up on this copy of Avilo.')
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(norm(code)), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b(vault.salt), iterations: vault.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt'])
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b(vault.iv) }, key, b(vault.ct))
    return JSON.parse(new TextDecoder().decode(pt))
  } catch { throw new Error('That demo code is not right.') }
}
export const savedCode = () => { try { return localStorage.getItem(KEY) || '' } catch { return '' } }
export const saveCode = (c) => { try { localStorage.setItem(KEY, norm(c)) } catch { /* private mode: ask again next time */ } }
export const forgetCode = () => { try { localStorage.removeItem(KEY) } catch { /* nothing stored */ } }

const P = {
  technician: { email: 'technician@avilo.test', name: 'M. Rahman', role: 'Technician', where: 'SIN' },
  storesSin: { email: 'stores.sin@avilo.test', name: 'L. Tan', role: 'Stores Operator', where: 'SIN' },
  storesLhr: { email: 'stores.lhr@avilo.test', name: 'J. Patel', role: 'Stores Operator', where: 'LHR, DXB' },
  storesLos: { email: 'stores.los@avilo.test', name: 'O. Bello', role: 'Stores Operator', where: 'LOS' },
  planner: { email: 'planner@avilo.test', name: 'A. Mensah', role: 'Supply Chain Planner', where: 'all stations' },
  procurement: { email: 'procurement@avilo.test', name: 'S. Weber', role: 'Procurement Manager', where: 'all stations' },
  supplier: { email: 'supplier@avilo.test', name: 'K. Ortiz', role: 'Supplier', where: 'Halcyon Aero Spares' },
  compliance: { email: 'compliance@avilo.test', name: 'N. Haddad', role: 'Compliance Officer', where: 'all stations' },
  admin: { email: 'admin@avilo.test', name: 'T. Okafor', role: 'Admin', where: 'all stations' },
  support: { email: 'support@avilo.test', name: 'Avilo Support', role: 'Super Admin', where: 'Avilo' },
}
const stores = [P.storesSin, P.storesLhr, P.storesLos]

// The walkthrough, in the order the work happens.
export const STEPS = [
  { title: 'A technician needs a part', who: [P.technician],
    text: 'Find a part → choose the part → Raise request for an aircraft. Choose AOG if the aircraft cannot fly: Avilo sets aside the nearest serviceable unit at once and, if it sits at another station, sends that station a transfer task.' },
  { title: 'Stores moves or issues it', who: stores,
    text: 'Stores shows what is waiting at the station. Issue a part that is set aside for a request, or send a transfer another station asked for. Receiving a transfer is one step at the other end.' },
  { title: 'The planner sees the network and decides what to buy', who: [P.planner],
    text: 'Control tower: every station, every part in transit and every late item. Replenishment: Avilo recommends reorders and says why. Approve, reject, or transfer from a station with spare stock instead. Under USD 5,000 the planner’s approval sends the order.' },
  { title: 'Procurement gives the second approval', who: [P.procurement],
    text: 'Orders of USD 5,000 or more wait here for a second approval before the supplier sees them. The Procurement Manager also approves new staff accounts and new stations, and onboards suppliers.' },
  { title: 'The supplier confirms and ships', who: [P.supplier],
    text: 'My orders: confirm the purchase order and its delivery date, then mark it shipped. A supplier sees only their own company’s orders.' },
  { title: 'Stores receives the delivery', who: stores,
    text: 'Sign in as the stores operator for the station on the order and receive it. It goes into stock as “pending inspection”, so nobody can fit it yet.' },
  { title: 'Compliance releases it', who: [P.compliance],
    text: 'Quality: check the certificate and Verify. The part becomes serviceable and Avilo sets it aside for whoever is waiting, AOG first. A part that fails is quarantined or scrapped.' },
  { title: 'The part reaches the aircraft', who: [...stores, P.technician],
    text: 'Stores issues the part to the aircraft. The technician’s request now reads Issued, and Part history shows every step: who did it and when.' },
]
export const BEHIND = [
  { title: 'Runs the system', who: [P.admin],
    text: 'Users & limits: request accounts and propose the approval limit. Stations & fleet: propose a new station and register its aircraft. Audit log of every change. Reset demo data puts the starting scenario back.' },
  { title: 'Avilo’s own support login', who: [P.support],
    text: 'Sees the whole system and runs the evidence tools: the visibility test and the H3 session.' },
]
