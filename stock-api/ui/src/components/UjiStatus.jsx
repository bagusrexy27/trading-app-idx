import { useEffect, useState } from 'react'
import { api } from '../api'
import { ujiLine } from '../ujiMaju'

// Satu kali per muat halaman (~1,5 dtk di server); tidak pernah memblokir render.
let pending = null
const load = () => (pending ??= api.researchStatus().then(d => ujiLine(d?.tests)).catch(() => null))

export default function UjiStatus({ className = '' }) {
  const [line, setLine] = useState(null)
  useEffect(() => {
    let alive = true
    load().then(l => alive && setLine(l))
    return () => { alive = false }
  }, [])
  if (!line) return null
  return <div className={`text-[11px] text-tv-muted ${className}`}>{line}</div>
}
