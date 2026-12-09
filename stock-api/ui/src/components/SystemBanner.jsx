import { useEffect, useState } from 'react'
import { api } from '../api'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const short = d => `${+d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1]}`

export default function SystemBanner() {
  const [s, setS] = useState(null)

  useEffect(() => {
    const load = () => api.systemStatus().then(setS).catch(() => setS(null))
    load()
    const id = setInterval(load, 10 * 60_000)
    return () => clearInterval(id)
  }, [])

  if (!s) return null
  const failed = s.job_failed || []
  const stale = s.stale || []
  const cls = 'px-4 py-1.5 text-xs border-b border-tv-border bg-tv-card '
  return (
    <>
      {failed.length > 0 && (
        <div className={cls + 'text-tv-red'}>
          Job harian gagal/tidak selesai: {failed.map(short).join(', ')} — log uji maju hari itu menyusul di run
          berikutnya. Cek research/out/forward_daily.log.
        </div>
      )}
      {stale.length > 0 && (
        <div className={cls + 'text-tv-yellow'}>
          Data basi: {stale.length} saham belum punya data sesi {s.session} ({stale.slice(0, 5).join(', ')}
          {stale.length > 5 ? `, +${stale.length - 5}` : ''}) — jalankan Perbarui semua.
        </div>
      )}
    </>
  )
}
