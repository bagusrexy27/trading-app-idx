import { useEffect, useState } from 'react'
import { api } from '../api'
import { statusInfo, usageNote, progressOf, interimRows, isArchived, isUjiB, gateList, cohortSummary, ujiBRows, UJI_B_FIRST } from '../ujiMaju'

function Card({ t }) {
  const [open, setOpen] = useState(false)
  const st = statusInfo(t.status)
  const rows = interimRows(t)
  const note = usageNote(t.status)
  return (
    <div className="border border-tv-border rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.35)] p-4 space-y-3 text-xs">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-sm font-medium">{t.name}</h2>
        <span title={st.hint} className={`px-2 py-0.5 rounded-md border font-semibold whitespace-nowrap ${st.cls}`}>{t.status}</span>
      </div>
      <p className="text-tv-text/85 leading-relaxed">{t.rule}</p>
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        <span><span className="text-tv-muted">Perkiraan vonis: </span><b>{t.verdict_est || '–'}</b></span>
        {progressOf(t).map(p => <span key={p.label}><span className="text-tv-muted">{p.label}: </span><b>{p.text}</b></span>)}
      </div>
      {note && <p className={t.status === 'lulus' ? 'text-tv-green font-semibold' : t.status === 'gagal' ? 'text-tv-red font-semibold' : 'text-tv-muted font-semibold'}>{note}</p>}
      {t.stopped && <p className="text-tv-muted">{t.stopped}</p>}
      {t.status === 'belum mulai' && <p className="text-tv-muted">{st.hint}</p>}
      {rows.length > 0 && (
        <div className="bg-tv-bg border border-tv-border rounded-md px-3 py-2">
          <div className="text-[10px] font-medium text-tv-yellow mb-1">{t.interim.label || 'sementara — belum vonis'}</div>
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3"><span className="text-tv-muted">{k}</span><span className="tabular-nums text-right">{v}</span></div>
          ))}
        </div>
      )}
      {(t.notes || []).map(n => <p key={n} className="text-tv-muted">• {n}</p>)}
      <div>
        <button onClick={() => setOpen(o => !o)} className="text-tv-blue hover:underline">
          {open ? '▾' : '▸'} Syarat lulus ({(t.criteria || []).length})
        </button>
        {open && <ul className="mt-1 space-y-1 list-disc pl-5 text-tv-text/85">{t.criteria.map(c => <li key={c}>{c}</li>)}</ul>}
      </div>
    </div>
  )
}

function UjiBCard({ t }) {
  const st = statusInfo(t.status)
  const rows = ujiBRows(t)
  const v = t.verdict
  return (
    <div className="border border-tv-border rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.35)] p-4 space-y-3 text-xs">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-sm font-medium">{t.name}</h2>
        <span title={st.hint} className={`px-2 py-0.5 rounded-md border font-semibold whitespace-nowrap ${st.cls}`}>{t.status}</span>
      </div>
      <p className={t.id === 'uji_b' ? 'text-tv-muted' : 'text-tv-text/85 font-medium'}>{t.role}</p>
      <p className="text-tv-text/85 leading-relaxed">{t.rule}</p>
      {t.status === 'belum mulai' ? <p className="text-tv-muted">{UJI_B_FIRST}</p> : (
        <>
          {v && <p className={`font-semibold ${v.status === 'lulus' ? 'text-tv-green' : 'text-tv-red'}`}>Vonis: {v.status} — {v.alasan}</p>}
          <div className="space-y-0.5">
            {(t.cohorts || []).map(cohortSummary).map(c => (
              <div key={c.date} className={`flex justify-between gap-3 ${c.running ? 'text-tv-muted' : ''}`}>
                <span className="tabular-nums">{c.date}</span><span className="tabular-nums text-right">{c.text}</span>
              </div>
            ))}
          </div>
          {rows.length > 0 && (
            <div className="bg-tv-bg border border-tv-border rounded-md px-3 py-2">
              <div className="text-[10px] font-medium text-tv-yellow mb-1">{t.interim.label || 'sementara — belum vonis'}</div>
              {rows.map(([k, val]) => (
                <div key={k} className="flex justify-between gap-3"><span className="text-tv-muted">{k}</span><span className="tabular-nums text-right">{val}</span></div>
              ))}
            </div>
          )}
          <ul className="space-y-1">
            {gateList(t).map(g => (
              <li key={g.key} className="flex gap-2"><span className={`w-28 shrink-0 ${g.cls}`}>{g.key} {g.label}</span><span className="text-tv-muted">{g.note}</span></li>
            ))}
          </ul>
        </>
      )}
      {(t.notes || []).map(n => <p key={n} className="text-tv-muted">• {n}</p>)}
    </div>
  )
}

const CardOf = ({ t }) => (isUjiB(t) ? <UjiBCard t={t} /> : <Card t={t} />)

export default function UjiMaju() {
  const [d, setD] = useState(null)
  const [err, setErr] = useState(null)
  useEffect(() => {
    let alive = true
    api.researchStatus().then(r => alive && setD(r)).catch(e => alive && setErr(e.message))
    return () => { alive = false }
  }, [])
  if (err) return <p className="text-sm text-tv-red">{err}</p>
  if (!d) return <p className="text-sm text-tv-muted">Memuat status…</p>
  return (
    <div>
      <p className="text-xs text-tv-yellow mb-1 max-w-3xl leading-relaxed">
        Sinyal teknikal kebanyakan kalah dari pasar setelah biaya; penilaian berdasarkan nilai (murah) tampak lebih menjanjikan; data fundamental baru tersedia sejak 2022.
      </p>
      <p className="text-xs text-tv-muted mb-4">Uji maju = hasil dicatat dulu, baru dinilai belakangan, sehingga tidak bisa dicocok-cocokkan. Per {d.as_of}.</p>
      <div className="grid gap-3 md:grid-cols-2">{d.tests.filter(t => !isArchived(t)).map(t => <CardOf key={t.id} t={t} />)}</div>
      {d.tests.some(isArchived) && (
        <details className="mt-4">
          <summary className="text-xs text-tv-muted cursor-pointer hover:text-tv-text">Arsip Uji ({d.tests.filter(isArchived).length}) — gagal atau dihentikan, tidak dipakai di aplikasi</summary>
          <div className="grid gap-3 md:grid-cols-2 mt-3 opacity-80">{d.tests.filter(isArchived).map(t => <CardOf key={t.id} t={t} />)}</div>
        </details>
      )}
    </div>
  )
}
