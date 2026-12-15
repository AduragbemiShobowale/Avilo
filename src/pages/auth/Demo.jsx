import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import Logo from '../../components/Logo'
import { STEPS, BEHIND, unlock, savedCode, saveCode, forgetCode, hasVault } from '../../lib/demo'

// Client walkthrough: every demo account in the order the work happens, one click to sign in as each.
export default function Demo() {
  const { signIn } = useAuth()
  const loc = useLocation()
  const [logins, setLogins] = useState(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(null)
  const [err, setErr] = useState(null)

  const open = async (c) => {
    setBusy('code'); setErr(null)
    try { const l = await unlock(c); saveCode(c); setLogins(l) } catch (x) { setErr(x.message); forgetCode() }
    setBusy(null)
  }
  useEffect(() => {
    // a shared link can carry the code after # so it never reaches a server log
    const fromLink = new URLSearchParams(loc.hash.slice(1)).get('code')
    if (fromLink) window.history.replaceState(null, '', '/demo')
    const c = fromLink || savedCode()
    if (c) open(c)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const go = async (p) => {
    setBusy(p.email); setErr(null)
    try { await signIn(p.email, logins[p.email]) } catch (x) { setErr(x.message); setBusy(null) }
  }
  const Who = ({ who }) => (
    <div className="demo-who">
      {who.map((p) => (
        <button key={p.email} className="demo-acct" disabled={!logins || !!busy} onClick={() => go(p)}>
          <b>{busy === p.email ? 'Signing in…' : p.name}</b><span>{p.role} · {p.where}</span>
        </button>
      ))}
    </div>
  )
  const Step = ({ s, n }) => (
    <li className="demo-step">
      <span className="demo-n">{n}</span>
      <div className="demo-body"><h3>{s.title}</h3><p>{s.text}</p><Who who={s.who} /></div>
    </li>
  )

  return (
    <div className="demo-page">
      <header className="demo-top"><Logo height={26} /><Link to="/login" className="small">Sign in with e-mail instead</Link></header>
      <div className="demo-wrap">
        <span className="kicker">Client walkthrough</span>
        <h1>Follow one part from request to aircraft</h1>
        <p className="demo-lead">Each step is done by a different person. Press a name to sign in as them, do the step, then use <b>Switch demo account</b> at the bottom of the menu to come back here for the next one. All data is simulated.</p>
        {!hasVault && <div className="notice">One-click sign-in is not set up on this copy of Avilo yet. The steps below still explain the flow; sign in with e-mail for each role.</div>}
        {hasVault && !logins && (
          <form className="demo-code" onSubmit={(e) => { e.preventDefault(); open(code) }}>
            <label className="field">Demo code<input value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXXX-XXXXX" autoComplete="off" autoCapitalize="characters" spellCheck="false" required /></label>
            <button className="btn primary" disabled={busy === 'code'}>{busy === 'code' ? 'Checking…' : 'Unlock'}</button>
            <p className="small">Asked once on each device. The code unlocks the demo passwords in this browser only.</p>
          </form>
        )}
        {err && <div className="notice bad">{err}</div>}
        <ol className="demo-steps">{STEPS.map((s, i) => <Step key={s.title} s={s} n={i + 1} />)}</ol>
        <h2>Behind the scenes</h2>
        <ol className="demo-steps plain">{BEHIND.map((s) => <Step key={s.title} s={s} n="•" />)}</ol>
        {logins && <p className="small demo-foot">Unlocked on this device. <button className="linkish" onClick={() => { forgetCode(); setLogins(null) }}>Lock it again</button></p>}
      </div>
    </div>
  )
}
