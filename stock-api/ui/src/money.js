// Pure money math for RiskCalc + Portfolio, kept out of the components so it
// can be tested (money.test.js). 1 lot = 100 shares.

export const LOT = 100

// Broker fees, same as the backend's RoundTripCostPct (0.15 buy + 0.25 sell).
export const BUY_FEE_PCT = 0.15
export const SELL_FEE_PCT = 0.25

// IDX tick and rounding, mirror of analysis.tickSize / roundTick (Go): nearest tick.
export function tickSize(p) {
  if (p < 200) return 1
  if (p < 500) return 2
  if (p < 2000) return 5
  if (p < 5000) return 10
  return 25
}
export const roundTick = (p) => (p <= 0 ? 0 : Math.round(p / tickSize(p)) * tickSize(p))

// Position sizing: risk `riskPct`% of `modal` with the stop `atrMult` ATRs
// below entry. Risk per share = stop distance + buy fee on entry + sell fee
// on the stop (K-13). Lots round down so the real risk never exceeds the budget.
export function positionSize({ modal, riskPct, entry, atr, atrMult }) {
  const riskRp = modal * riskPct / 100
  const slDist = atr * atrMult
  const sl = roundTick(entry - slDist)
  const stopDist = entry - sl
  const perShare = stopDist + entry * BUY_FEE_PCT / 100 + sl * SELL_FEE_PCT / 100
  const lots = slDist > 0 && stopDist > 0 ? Math.floor(riskRp / (perShare * LOT)) : 0
  return {
    riskRp,
    sl,
    lots,
    shares: lots * LOT,
    actualRisk: perShare * lots * LOT,
    targets: [1, 2, 3].map(r => ({ r, price: roundTick(entry + r * slDist) })),
  }
}

// Weighted average buy price over rows of { lot, price }; rows with a
// non-positive lot or price are ignored.
export function averagePrice(rows) {
  const ok = rows.filter(r => r.lot > 0 && r.price > 0)
  const totLot = ok.reduce((a, r) => a + r.lot, 0)
  const totModal = ok.reduce((a, r) => a + r.lot * LOT * r.price, 0)
  return { totLot, totModal, avg: totLot > 0 ? totModal / (totLot * LOT) : 0 }
}

// % gain of `price` over `cost`; null when either is missing.
export const plPct = (cost, price) => cost > 0 && price > 0 ? (price - cost) / cost * 100 : null

export const STOP_PCT = -7 // discipline rule: flag a holding at −7%

// One holding { qty (shares), buyPrice } valued at `cur`.
export function positionPnL(pos, cur) {
  const invest = pos.buyPrice * pos.qty
  const curVal = cur * pos.qty
  const pnl = curVal - invest
  const pnlPct = invest > 0 ? pnl / invest * 100 : 0
  return { cur, lots: pos.qty / LOT, invest, curVal, pnl, pnlPct, stopHit: pnlPct <= STOP_PCT }
}

export function portfolioTotals(enriched) {
  const invest = enriched.reduce((s, p) => s + p.invest, 0)
  const cur = enriched.reduce((s, p) => s + p.curVal, 0)
  const pnl = cur - invest
  return { invest, cur, pnl, pct: invest > 0 ? pnl / invest * 100 : 0 }
}

// ── Profil risiko (modal + risiko per trade), dipakai header detail saham + RiskCalc ──
export const RISK_KEY = 'risk-profile'
export const RISK_DEFAULT = { modal: 10000000, riskPct: 0.5 } // K-13: sinyal bergerombol, rugi beruntun wajar
const defStore = () => { try { return globalThis.localStorage } catch { return null } }

export function getRiskProfile(store = defStore()) {
  try {
    const p = JSON.parse(store?.getItem(RISK_KEY) ?? 'null')
    const modal = Number(p?.modal), riskPct = Number(p?.riskPct)
    return {
      modal: Number.isFinite(modal) && modal > 0 ? modal : RISK_DEFAULT.modal,
      riskPct: Number.isFinite(riskPct) && riskPct > 0 && riskPct <= 10 ? riskPct : RISK_DEFAULT.riskPct,
    }
  } catch { return { ...RISK_DEFAULT } }
}
export function setRiskProfile(p, store = defStore()) {
  try { store?.setItem(RISK_KEY, JSON.stringify({ modal: Number(p.modal), riskPct: Number(p.riskPct) })) } catch { /* abaikan */ }
}

// Angka blok rencana di header: sama persis dengan skenario 1,5× ATR di tab Risiko.
// ATR diturunkan dari stop rencana (stop = acuan − 1,5 ATR, sudah dibulatkan tick),
// sehingga roundTick(acuan − 1,5·atr) = stop yang sama → lot & risiko identik.
export function planBlock(dec, profile) {
  const entry = dec?.entry_zone?.ideal, stop = dec?.stop_loss, target = dec?.take_profit?.[0]?.price
  if (!(entry > 0) || !(stop > 0) || !(target > 0)) return null
  const p = positionSize({ modal: profile.modal, riskPct: profile.riskPct, entry, atr: (entry - stop) / 1.5, atrMult: 1.5 })
  const res = dec.resistance?.find(r => r > entry) ?? null
  return {
    entry, stop, target,
    stopPct: (stop / entry - 1) * 100,
    targetPct: (target / entry - 1) * 100,
    lots: p.lots, shares: p.shares,
    modalUsed: entry * p.shares,
    actualRisk: p.actualRisk, riskBudget: p.riskRp,
    resistance: res,
    resistancePct: res != null ? (res / entry - 1) * 100 : null,
    resistanceBelowTarget: res != null && res < target,
  }
}
