// Line icons — no emoji. Stroke inherits currentColor; default 16px, `size` overrides.
const S = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }
const svg = ({ size = 16, ...p }) => ({ ...S, width: size, height: size, ...p })

export function IconToday(props) {
  return (
    <svg {...svg(props)}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18" />
      <path d="M8 2v4M16 2v4" />
      <path d="M8 14h3M13 14h3M8 17h8" />
    </svg>
  )
}

export function IconWatchlist(props) {
  return (
    <svg {...svg(props)}>
      <path d="M8 6h13M8 12h13M8 18h13" />
      <path d="M3 6h.01M3 12h.01M3 18h.01" />
    </svg>
  )
}

export function IconMarket(props) {
  return (
    <svg {...svg(props)}>
      <path d="M4 19V5" />
      <path d="M4 19h16" />
      <path d="M8 15l3-4 3 2 4-6" />
    </svg>
  )
}



export function IconPortfolio(props) {
  return (
    <svg {...svg(props)}>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M3 12h18" />
    </svg>
  )
}

export function IconPractice(props) {
  return (
    <svg {...svg(props)}>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M9 9h6M9 12h6M9 15h3" />
    </svg>
  )
}

export function IconCoin(props) {
  return (
    <svg {...svg(props)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M14.5 9.5c-.4-.9-1.4-1.5-2.5-1.5-1.4 0-2.5.8-2.5 2s1.1 1.6 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2c-1.1 0-2.1-.6-2.5-1.5M12 6.5v1.5M12 16v1.5" />
    </svg>
  )
}

export function IconBook(props) {
  return (
    <svg {...svg(props)}>
      <path d="M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2" />
      <path d="M4 19a2 2 0 0 0 2 2h13v-4" />
    </svg>
  )
}

export function IconRapor(props) {
  return (
    <svg {...svg(props)}>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 2h6v4H9z" />
      <path d="M9 12l2 2 4-4M9 17h6" />
    </svg>
  )
}

export function IconAlerts(props) {
  return (
    <svg {...svg(props)}>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10 21a2 2 0 0 0 4 0" />
    </svg>
  )
}

export function IconPlus(props) {
  return (
    <svg {...svg(props)}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

export function IconChevronLeft(props) {
  return (
    <svg {...svg(props)}>
      <path d="M15 18l-6-6 6-6" />
    </svg>
  )
}

export function IconChevronRight(props) {
  return (
    <svg {...svg(props)}>
      <path d="M9 18l6-6-6-6" />
    </svg>
  )
}

export function IconSharia(props) {
  return (
    <svg {...svg({ size: 14, ...props })}>
      <path d="M12 3v18" />
      <path d="M7 8c2.5-2 7.5-2 10 0" />
      <path d="M7 12c2.5-2 7.5-2 10 0" />
      <circle cx="12" cy="4" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconWarning(props) {
  return (
    <svg {...svg(props)}>
      <path d="M12 3l10 18H2L12 3z" />
      <path d="M12 10v5M12 18h.01" />
    </svg>
  )
}

export function IconCheck(props) {
  return (
    <svg {...svg(props)}>
      <path d="M5 12l5 5 9-10" />
    </svg>
  )
}

export function IconX(props) {
  return (
    <svg {...svg(props)}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

export function IconStar(props) {
  return (
    <svg {...svg(props)}>
      <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3z" />
    </svg>
  )
}

export function IconArrowUp(props) {
  return (
    <svg {...svg(props)}>
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  )
}

export function IconArrowDown(props) {
  return (
    <svg {...svg(props)}>
      <path d="M12 5v14M6 13l6 6 6-6" />
    </svg>
  )
}

export function IconInfo(props) {
  return (
    <svg {...svg(props)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7.5h.01" />
    </svg>
  )
}

export function IconTrash(props) {
  return (
    <svg {...svg(props)}>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
    </svg>
  )
}

export function IconEdit(props) {
  return (
    <svg {...svg(props)}>
      <path d="M4 20l4-1 11-11-3-3L5 16l-1 4zM14 6l3 3" />
    </svg>
  )
}

export function IconFullscreen(props) {
  return (
    <svg {...svg(props)}>
      <path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" />
    </svg>
  )
}

export function IconExitFullscreen(props) {
  return (
    <svg {...svg(props)}>
      <path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3" />
    </svg>
  )
}

export function IconMagnet(props) {
  return (
    <svg {...svg(props)}>
      <path d="M5 3v8a7 7 0 0 0 14 0V3M5 7h4M15 7h4" />
    </svg>
  )
}

export function IconReset(props) {
  return (
    <svg {...svg(props)}>
      <path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" />
    </svg>
  )
}

export function IconHLine(props) {
  return (
    <svg {...svg(props)}>
      <path d="M3 12h6M15 12h6" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  )
}

export function IconTrendLine(props) {
  return (
    <svg {...svg(props)}>
      <path d="M6.2 16.8L17.8 7.2" />
      <circle cx="5" cy="18" r="1.6" />
      <circle cx="19" cy="6" r="1.6" />
    </svg>
  )
}

export function IconSearch(props) {
  return (
    <svg {...svg(props)}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </svg>
  )
}

export function IconChevronDown(props) {
  return (
    <svg {...svg(props)}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  )
}

export function IconFilter(props) {
  return (
    <svg {...svg(props)}>
      <path d="M4 6h16M7 12h10M10 18h4" />
    </svg>
  )
}
