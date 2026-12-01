import { useState } from 'react'
import toast from 'react-hot-toast'
import AV from '../../lib/engine'
import { useAuth } from '../../context/AuthContext'
import { useLive } from '../../context/LiveContext'
import { supabase, rpc } from '../../lib/supabase'
import { PageHead, Card, Chip, Modal, Empty, uname } from '../../components/ui'

const STATUS_CHIP = { Approved: 'serviceable', Proposed: 'pending', Rejected: 'scrapped', Suspended: 'quarantined' }

// Supplier onboarding. The Procurement Manager registers a company and decides which parts it supplies;
// the Compliance Officer approves it as certified to supply aircraft parts, or suspends it.
// Supplier logins are created here by the Procurement Manager.
export default function Suppliers() {
  const { role } = useAuth()
  const { S, act, reload } = useLive()
  const blank = { name: '', code: '', city: '', country: '', certificate: '', contact: '' }
  const [f, setF] = useState(blank)
  const [decide, setDecide] = useState(null)
  const [login, setLogin] = useState(null)
  const [issued, setIssued] = useState(null)
  const [src, setSrc] = useState({})
  const lead = S.leadStats || {}
  const approved = AV.suppliers.filter((s) => s.status === 'Approved')
  const logins = (id) => AV.users.filter((u) => u.role === 'supplier' && u.supplier === id)

  const giveLogin = async () => {
    try {
      await rpc('request_account', { p_email: login.email, p_name: login.name, p_role: 'supplier', p_scope: [], p_supplier: login.sup.id })
      const { data: q } = await supabase.from('account_requests').select('id').eq('email', login.email.trim().toLowerCase()).eq('status', 'Approved').order('id', { ascending: false }).limit(1).maybeSingle()
      const { data, error } = await supabase.functions.invoke('create-account', { body: { request_id: q?.id } })
      if (error) { let m = error.message; try { m = (await error.context.json()).error || m } catch (e) { /* keep */ } throw new Error(m) }
      setLogin(null); setIssued(data); reload()
    } catch (e) { toast.error(e.message) }
  }

  return (
    <>
      <PageHead title="Suppliers" sub="Who the airline buys from. A supplier can receive orders only once the Compliance Officer has checked its approval certificate." />

      <Card title="Supplier companies" aside={`${approved.length} approved · ${AV.suppliers.filter((s) => s.status === 'Proposed').length} waiting`}>
        <div className="list">
          {AV.suppliers.map((s) => {
            const parts = AV.parts.filter((p) => p.sup === s.id), L = lead[s.id]
            return (
              <div className="li" key={s.id}>
                <span className={`sev ${s.status === 'Approved' ? 'ok' : s.status === 'Proposed' ? 'warn' : 'bad'}`} />
                <div className="grow">
                  <b>{s.name} <span className="small muted mono">{s.id} · {s.code}</span></b>
                  <span className="small muted">{[s.city, s.country].filter(Boolean).join(', ')} · {s.certificate || 'no certificate recorded'}{s.contact ? ` · ${s.contact}` : ''}</span>
                  <span className="small">{parts.length ? `Supplies ${parts.length} part${parts.length > 1 ? 's' : ''}: ${parts.map((p) => p.name).join(', ')}` : 'Supplies no parts yet'}{L && L.n >= 3 ? ` · delivers at ${L.mean.toFixed(2)}× quoted lead time` : ''}</span>
                  <span className="small muted">Logins: {logins(s.id).length ? logins(s.id).map((u) => `${u.name}${u.active ? '' : ' (inactive)'}`).join(', ') : 'none'}</span>
                  <span><Chip k={STATUS_CHIP[s.status] || 'routine'}>{s.status === 'Proposed' ? `Waiting for Compliance · registered by ${uname(s.proposedBy)}` : s.status}</Chip>{s.note ? <span className="small muted"> {s.note}</span> : null}</span>
                </div>
                <div className="row">
                  {role === 'compliance' && s.status === 'Proposed' && <><button className="btn danger" onClick={() => setDecide({ s, to: 'Rejected' })}>Reject</button><button className="btn primary" onClick={() => setDecide({ s, to: 'Approved' })}>Approve</button></>}
                  {role === 'compliance' && s.status === 'Approved' && <button className="btn danger" onClick={() => setDecide({ s, to: 'Suspended' })}>Suspend</button>}
                  {role === 'compliance' && s.status === 'Suspended' && <button className="btn" onClick={() => setDecide({ s, to: 'Approved' })}>Reinstate</button>}
                  {role === 'procurement' && s.status === 'Approved' && <button className="btn" onClick={() => setLogin({ sup: s, name: '', email: '' })}>Create login</button>}
                </div>
              </div>
            )
          })}
        </div>
        {role === 'procurement' && (
          <form className="stack" onSubmit={(e) => { e.preventDefault(); act('propose_supplier', { p_name: f.name, p_code: f.code, p_city: f.city, p_country: f.country, p_certificate: f.certificate, p_contact: f.contact }).then((ok) => ok && setF(blank)) }}>
            <h3>Register a supplier</h3>
            <div className="grid g3">
              <label className="field">Company name<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
              <label className="field">Short code<input className="mono" maxLength={3} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="e.g. ACM" /></label>
              <label className="field">Contact (e-mail or phone)<input value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} /></label>
            </div>
            <div className="grid g3">
              <label className="field">City<input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></label>
              <label className="field">Country<input required value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} /></label>
              <label className="field">Approval or certificate held<input required value={f.certificate} onChange={(e) => setF({ ...f, certificate: e.target.value })} placeholder="e.g. EASA Part-145, FAA 8130-3, AS9120" /></label>
            </div>
            <div className="row"><span className="small muted">The Compliance Officer checks the certificate before the supplier can receive orders or have a login.</span><span className="spacer" /><button className="btn primary">Register supplier</button></div>
          </form>
        )}
      </Card>

      <Card title="Where each part is bought" aside="Quoted lead time sets the reorder point">
        <div className="tbl-wrap">
          <table>
            <thead><tr><th>Part</th><th>P/N</th><th>Supplier</th><th className="num">Quoted lead (days)</th>{role === 'procurement' && <th />}</tr></thead>
            <tbody>
              {AV.parts.map((p) => {
                const e = src[p.pn] || { sup: p.sup, lead: p.lead }, changed = e.sup !== p.sup || Number(e.lead) !== p.lead, s = AV.supBy[p.sup]
                return (
                  <tr key={p.pn}>
                    <td>{p.name}</td><td className="mono small">{p.pn}</td>
                    <td>{role === 'procurement' ? <select className="inp auto" value={e.sup} onChange={(ev) => setSrc({ ...src, [p.pn]: { ...e, sup: ev.target.value } })}>{AV.suppliers.filter((x) => x.status === 'Approved' || x.id === p.sup).map((x) => <option key={x.id} value={x.id}>{x.name}{x.status !== 'Approved' ? ` (${x.status.toLowerCase()})` : ''}</option>)}</select> : <>{s?.name}{s && s.status !== 'Approved' ? <Chip k="quarantined">{s.status}</Chip> : null}</>}</td>
                    <td className="num">{role === 'procurement' ? <input className="inp auto mono" type="number" min="1" max="365" style={{ width: 80 }} value={e.lead} onChange={(ev) => setSrc({ ...src, [p.pn]: { ...e, lead: ev.target.value } })} /> : <span className="mono">{p.lead}</span>}</td>
                    {role === 'procurement' && <td>{changed && <button className="btn primary sm" onClick={() => act('set_part_source', { p_pn: p.pn, p_sup: e.sup, p_lead: Number(e.lead) }).then((ok) => ok && setSrc({ ...src, [p.pn]: undefined }))}>Save</button>}</td>}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {AV.parts.some((p) => AV.supBy[p.sup]?.status !== 'Approved') && <p className="notice bad small">Some parts are bought from a supplier that is not approved. Orders for them are blocked until the Procurement Manager moves them to an approved supplier.</p>}
      </Card>

      {decide && (
        <Modal title={`${decide.to === 'Approved' ? (decide.s.status === 'Suspended' ? 'Reinstate' : 'Approve') : decide.to === 'Rejected' ? 'Reject' : 'Suspend'} ${decide.s.name}?`} onClose={() => setDecide(null)}
          actions={<><button className="btn" onClick={() => setDecide(null)}>Cancel</button><button className={`btn ${decide.to === 'Approved' ? 'primary' : 'danger'}`} onClick={() => act('decide_supplier', { p_id: decide.s.id, p_status: decide.to, p_note: decide.note || null }).then((ok) => ok && setDecide(null))}>Confirm</button></>}>
          <p className="small">Certificate on record: <b>{decide.s.certificate || 'none'}</b></p>
          {decide.to === 'Suspended' && <p className="small muted">Suspending blocks new orders to this supplier and switches off its logins until it is reinstated.</p>}
          <label className="field">{decide.to === 'Approved' ? 'Note (optional)' : 'Reason (required)'}<input value={decide.note || ''} onChange={(e) => setDecide({ ...decide, note: e.target.value })} placeholder={decide.to === 'Approved' ? 'e.g. Certificate checked against the EASA register' : 'e.g. Certificate expired'} /></label>
        </Modal>
      )}
      {login && (
        <Modal title={`Create a login for ${login.sup.name}`} onClose={() => setLogin(null)}
          actions={<><button className="btn" onClick={() => setLogin(null)}>Cancel</button><button className="btn primary" onClick={giveLogin}>Create login</button></>}>
          <label className="field">Person's name<input value={login.name} onChange={(e) => setLogin({ ...login, name: e.target.value })} /></label>
          <label className="field">Their e-mail<input type="email" value={login.email} onChange={(e) => setLogin({ ...login, email: e.target.value })} /></label>
          <p className="small muted">They will see only {login.sup.name}'s orders.</p>
        </Modal>
      )}
      {issued && (
        <Modal title="Supplier login created" onClose={() => setIssued(null)} actions={<button className="btn primary" onClick={() => setIssued(null)}>Done</button>}>
          <p>Give these details to <b>{issued.name}</b> by phone or in person. The password is shown only once.</p>
          <div className="why mono">E-mail: {issued.email}<br />Temporary password: <b>{issued.password}</b></div>
          <p className="small muted">They choose their own password at first sign-in.</p>
        </Modal>
      )}
    </>
  )
}
