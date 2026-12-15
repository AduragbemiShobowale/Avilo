import { Component, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, matchPath } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useLive } from '../context/LiveContext'
import { ROLE_LABEL, fDT, initials } from '../lib/format'
import { SCREENS } from '../pages/screens/registry'
import Icon from './icons'
import Logo from './Logo'
import { Loading, Modal } from './ui'
import { rpc } from '../lib/supabase'
import PageGuide from './PageGuide'
import { savedCode } from '../lib/demo'

// Keeps a crash in one page from blanking the whole app. Resets when the route changes.
class PageErrorBoundary extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }
  componentDidUpdate(prev) { if (prev.path !== this.props.path && this.state.error) this.setState({ error: null }) }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="notice bad">
        <strong>This page could not be shown.</strong> Reload to try again.
        <div className="small mono">{String(this.state.error.message || this.state.error)}</div>
      </div>
    )
  }
}

function Clock() {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(id) }, [])
  return <span className="pill mono hide-sm">{fDT(now)}</span>
}

// Notifications for this person: supplier order alerts, confirmations, shipments, inspections.
function Bell({ S, reload }) {
  const [open, setOpen] = useState(false)
  if (!S) return null
  const list = S.notifications.slice(0, 15)
  const unread = S.notifications.filter((n) => !S.readIds.has(n.id))
  const markAll = async () => { if (unread.length) { try { await rpc('mark_read', { p_ids: unread.map((n) => n.id) }); reload() } catch (e) { /* shown on next load */ } } }
  return (
    <div className="bell-wrap">
      <button className="icon-btn bell" aria-label={`Notifications, ${unread.length} unread`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="bell" />{unread.length > 0 && <span className="badge">{unread.length}</span>}
      </button>
      {open && (
        <div className="bell-pop" role="dialog" aria-label="Notifications">
          <div className="row"><b>Notifications</b><span className="spacer" />{unread.length > 0 && <button className="btn ghost sm" onClick={markAll}>Mark all read</button>}</div>
          {list.length ? list.map((n) => (
            <div key={n.id} className={`note-item ${S.readIds.has(n.id) ? '' : 'unread'}`}>
              <small>{n.kind} · {fDT(n.ts)}</small>
              <span>{n.body}</span>
            </div>
          )) : <p className="small muted">Nothing yet.</p>}
        </div>
      )}
    </div>
  )
}

export default function Layout() {
  const { profile, role, signOut } = useAuth()
  const { S, error, scanner, setScanner, reload } = useLive()
  const [open, setOpen] = useState(false)
  const [confirmOut, setConfirmOut] = useState(false)
  const loc = useLocation()
  useEffect(() => setOpen(false), [loc.pathname])

  const screens = (SCREENS[role] || []).filter((s) => !s.hidden)
  const groups = []
  for (const s of screens) {
    let g = groups.find((x) => x.name === s.group)
    if (!g) groups.push((g = { name: s.group, items: [] }))
    g.items.push(s)
  }
  const current = (SCREENS[role] || []).find((s) => matchPath({ path: s.path, end: true }, loc.pathname))
  const scope = profile?.scope?.length === 4 ? 'All stations' : profile?.scope?.join(' · ') || 'Own orders'

  return (
    <div className="shell" data-role={role}>
      <aside className={`side ${open ? 'open' : ''}`} aria-label="Main menu">
        <NavLink to="/" className="brand" aria-label="Avilo home"><Logo height={24} /></NavLink>
        <div className="role-chip"><i /><b>{ROLE_LABEL[role]}</b><span>{scope}</span></div>
        <nav>
          {groups.map((g) => (
            <div className="nav-group" key={g.name}>
              <small>{g.name}</small>
              {g.items.map((m) => {
                const n = S && m.count ? m.count(S, profile) : 0
                return (
                  <NavLink key={m.path} to={m.path} end={m.path === '/'}>
                    <Icon name={m.icon} /><span>{m.label}</span>{n > 0 && <span className="count">{n}</span>}
                  </NavLink>
                )
              })}
            </div>
          ))}
        </nav>
        <div className="side-foot">
          <NavLink to="/account" className="me" title="My account">
            <span className="avatar">{initials(profile?.name)}</span>
            <div><b>{profile?.name}</b><small>{profile?.email}</small></div>
          </NavLink>
          {savedCode() && <button className="side-out" onClick={async () => { await signOut(); window.location.assign('/demo') }}><Icon name="out" /> Switch demo account</button>}
          <button className="side-out" onClick={() => setConfirmOut(true)}><Icon name="out" /> Sign out</button>
        </div>
      </aside>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" aria-label="Open menu" onClick={() => setOpen(true)}><Icon name="menu" /></button>
          <div className="top-title"><span className="crumb">Avilo · {ROLE_LABEL[role]}</span><b>{loc.pathname === '/account' ? 'My account' : current?.label || 'Avilo'}</b></div>
          <span className="spacer" />
          <span className="pill sim" title="All data in this demo is simulated"><span className="lbl-long">Simulated data</span><span className="lbl-short">Demo</span></span>
          <Clock />
          <Bell S={S} reload={reload} />
          {role !== 'supplier' && (
            <button className={`pill ${scanner ? 'live' : ''}`} onClick={() => setScanner(!scanner)} title="The scanner simulator posts stock movements through the same server door as a real scanner">
              <span className="dot" /><span className="lbl-long">{scanner ? 'Scanner feed live' : 'Scanner feed off'}</span><span className="lbl-short">{scanner ? 'Scan on' : 'Scan off'}</span>
            </button>
          )}
        </header>
        <main className="page">
          {error && <div className="notice bad">Could not load data: {error}</div>}
          {current?.guide && <PageGuide key={current.guide} id={current.guide} />}
          {!S ? <Loading /> : <PageErrorBoundary path={loc.pathname}><Outlet /></PageErrorBoundary>}
        </main>
      </div>
      {confirmOut && (
        <Modal title="Sign out of Avilo?" onClose={() => setConfirmOut(false)}
          actions={<><button className="btn" autoFocus onClick={() => setConfirmOut(false)}>Stay signed in</button><button className="btn primary" onClick={() => { setConfirmOut(false); signOut() }}>Sign out</button></>}>
          <p className="muted">You are signed in as <b>{profile?.name}</b> ({ROLE_LABEL[role]}). You will need your e-mail and password to come back.</p>
        </Modal>
      )}
    </div>
  )
}
