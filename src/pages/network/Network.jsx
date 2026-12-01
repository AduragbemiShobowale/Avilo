import { useState } from 'react'
import AV from '../../lib/engine'
import { useAuth } from '../../context/AuthContext'
import { useLive } from '../../context/LiveContext'
import { PageHead, Card, Chip, Modal, Empty, uname } from '../../components/ui'
import { fDate } from '../../lib/format'
import { AIRPORTS, STATION_KINDS } from '../../lib/airports'

const STATUS_CHIP = { Active: 'serviceable', Proposed: 'pending', Rejected: 'scrapped' }

// Stations and the aircraft based at each. The Admin proposes stations and registers aircraft;
// the Procurement Manager approves a new station, because it opens a new place money can be spent.
export default function Network() {
  const { role } = useAuth()
  const { S, act } = useLive()
  const blank = { code: '', name: '', country: '', kind: 'Line station', lat: '', lon: '' }
  const [f, setF] = useState(blank)
  const [plane, setPlane] = useState(null)
  const [reject, setReject] = useState(null)
  const stations = AV.stationsAll || AV.stations
  const fleetAll = AV.fleetAll || AV.fleet
  const people = (code) => AV.users.filter((u) => u.active && ['operator', 'technician'].includes(u.role) && u.scope.includes(code)).length
  const onCode = (v) => {
    const c = v.toUpperCase().slice(0, 3), a = AIRPORTS.find((x) => x.code === c)
    setF(a ? { ...f, code: c, name: a.name, country: a.country, lat: String(a.lat), lon: String(a.lon) } : { ...f, code: c })
  }
  const num = (v) => (v === '' || v == null ? null : Number(v))

  return (
    <>
      <PageHead title="Stations & fleet" sub="Where the airline works and which aircraft are based where. Forecasts plan from the aircraft based at each station." />

      <Card title="Stations" aside={`${stations.filter((s) => s.status === 'Active').length} open · ${stations.filter((s) => s.status === 'Proposed').length} waiting`}>
        <div className="tbl-wrap">
          <table>
            <thead><tr><th>Code</th><th>Station</th><th>Country</th><th>Type</th><th className="num">Aircraft</th><th className="num">Stores and technicians</th><th>Status</th><th /></tr></thead>
            <tbody>
              {stations.map((s) => (
                <tr key={s.code}>
                  <td className="mono"><b>{s.code}</b></td><td>{s.name}</td><td>{s.country}</td><td className="small">{s.kind}</td>
                  <td className="num mono">{fleetAll.filter((a) => a.active && a.base === s.code).length}</td>
                  <td className="num mono">{people(s.code)}</td>
                  <td><Chip k={STATUS_CHIP[s.status] || 'routine'}>{s.status === 'Proposed' ? `Waiting for approval · ${uname(s.proposedBy)}` : s.status}</Chip>{s.note && <span className="small muted"> {s.note}</span>}</td>
                  <td className="nowrap">{role === 'procurement' && s.status === 'Proposed' && <>
                    <button className="btn danger sm" onClick={() => setReject(s)}>Reject</button>{' '}
                    <button className="btn primary sm" onClick={() => act('decide_station', { p_code: s.code, p_ok: true, p_note: null })}>Approve</button>
                  </>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {role === 'admin' && (
          <form className="stack" onSubmit={(e) => { e.preventDefault(); act('propose_station', { p_code: f.code, p_name: f.name, p_country: f.country, p_kind: f.kind, p_lat: num(f.lat), p_lon: num(f.lon) }).then((ok) => ok && setF(blank)) }}>
            <h3>Propose a new station</h3>
            <div className="grid g3">
              <label className="field">Airport code (IATA)<input className="mono" required maxLength={3} value={f.code} onChange={(e) => onCode(e.target.value)} placeholder="e.g. ACC" list="airports" /></label>
              <label className="field">Station name<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
              <label className="field">Country<input required value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} /></label>
            </div>
            <datalist id="airports">{AIRPORTS.map((a) => <option key={a.code} value={a.code}>{a.name}, {a.country}</option>)}</datalist>
            <div className="grid g3">
              <label className="field">Type<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{STATION_KINDS.map((k) => <option key={k}>{k}</option>)}</select></label>
              <label className="field">Latitude<input className="mono" value={f.lat} onChange={(e) => setF({ ...f, lat: e.target.value })} placeholder="for the globe" /></label>
              <label className="field">Longitude<input className="mono" value={f.lon} onChange={(e) => setF({ ...f, lon: e.target.value })} placeholder="for the globe" /></label>
            </div>
            <div className="row"><span className="small muted">Type the code: known airports fill in by themselves. The Procurement Manager must approve the station before anyone can be given it or order for it.</span><span className="spacer" /><button className="btn primary">Propose station</button></div>
          </form>
        )}
      </Card>

      <Card title="Fleet" aside={`${AV.fleet.length} active aircraft`}>
        <div className="tbl-wrap">
          <table>
            <thead><tr><th>Registration</th><th>Type</th><th>Home station</th><th>Status</th><th className="num">Flight hours / day</th><th>Since</th><th /></tr></thead>
            <tbody>
              {fleetAll.map((a) => (
                <tr key={a.tail} className={a.active ? '' : 'muted'}>
                  <td className="mono"><b>{a.tail}</b></td><td>{a.type}</td><td>{a.base}</td><td className="small">{a.active ? a.status : 'Retired'}</td>
                  <td className="num mono">{a.fhPerDay}</td><td className="small">{a.ts ? fDate(a.ts) : '–'}</td>
                  <td>{role === 'admin' && <button className="btn ghost sm" onClick={() => setPlane({ ...a, isNew: false, fh: String(a.fhPerDay) })}>Edit</button>}</td>
                </tr>
              ))}
              {!fleetAll.length && <tr><td colSpan="7"><Empty>No aircraft yet.</Empty></td></tr>}
            </tbody>
          </table>
        </div>
        {role === 'admin' && <div className="row"><span className="small muted">Forecasts plan with about 9 flight hours a day for each active aircraft at its home station, plus its check calendar.</span><span className="spacer" /><button className="btn primary" onClick={() => setPlane({ tail: '', type: 'B737-800', base: AV.stations[0]?.code, status: 'In service', fh: '9', active: true, isNew: true })}>Register aircraft</button></div>}
      </Card>

      {plane && (
        <Modal title={plane.isNew ? 'Register aircraft' : `Edit ${plane.tail}`} onClose={() => setPlane(null)}
          actions={<><button className="btn" onClick={() => setPlane(null)}>Cancel</button><button className="btn primary" onClick={() => act('save_aircraft', { p_tail: plane.tail, p_type: plane.type, p_base: plane.base, p_status: plane.status, p_fh: Number(plane.fh), p_active: plane.active }).then((ok) => ok && setPlane(null))}>Save</button></>}>
          <div className="grid g2">
            <label className="field">Registration<input className="mono" disabled={!plane.isNew} value={plane.tail} onChange={(e) => setPlane({ ...plane, tail: e.target.value.toUpperCase() })} placeholder="e.g. AVL-07" /></label>
            <label className="field">Type<input value={plane.type} onChange={(e) => setPlane({ ...plane, type: e.target.value })} /></label>
            <label className="field">Home station<select value={plane.base} onChange={(e) => setPlane({ ...plane, base: e.target.value })}>{AV.stations.map((s) => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}</select></label>
            <label className="field">Flight hours a day<input className="mono" type="number" min="0" max="20" step="0.1" value={plane.fh} onChange={(e) => setPlane({ ...plane, fh: e.target.value })} /></label>
            <label className="field">Status<input value={plane.status} onChange={(e) => setPlane({ ...plane, status: e.target.value })} placeholder="In service, C-check, AOG…" /></label>
            {!plane.isNew && <label className="field">In the fleet<select value={plane.active ? 'yes' : 'no'} onChange={(e) => setPlane({ ...plane, active: e.target.value === 'yes' })}><option value="yes">Active</option><option value="no">Retired</option></select></label>}
          </div>
        </Modal>
      )}
      {reject && (
        <Modal title={`Reject ${reject.code}?`} onClose={() => setReject(null)}
          actions={<><button className="btn" onClick={() => setReject(null)}>Cancel</button><button className="btn danger" onClick={() => act('decide_station', { p_code: reject.code, p_ok: false, p_note: reject.why || null }).then(() => setReject(null))}>Reject</button></>}>
          <label className="field">Reason (shown to the Admin)<input value={reject.why || ''} onChange={(e) => setReject({ ...reject, why: e.target.value })} /></label>
        </Modal>
      )}
    </>
  )
}
