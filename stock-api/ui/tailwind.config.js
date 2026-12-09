/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        tv: {
          // unslop 2026-12-09: graphite ramp, cobalt accent (no violet). Green/red = price only.
          bg:     '#141415',
          deep:   '#0f0f10',
          card:   '#26272B', // = fin.grey: one grey card surface in every view
          hover:  '#2f3035', // one step above card
          border: 'rgba(237,237,237,0.08)',
          text:   '#ededed',
          sub:    '#a1a1a6',
          muted:  '#85858b',
          green:  '#2ebd85',
          red:    '#f6465d',
          blue:   '#7aa2f7',
          yellow: '#e5b454',
          purple: '#a1a1a6',
          input:  '#0f0f10',
          accent: '#2f6fde',
          paper:  '#ededed',
        },
        // kartu saham saja (ui-ux-pro-max "Financial Dashboard"); sisanya tetap tv-*
        fin: {
          bg:     '#020617',
          card:   '#0E1223',
          raised: '#1A1E2F',
          border: '#334155',
          text:   '#F8FAFC',
          sub:    '#94A3B8',
          up:     '#2ebd85', // = tv.green: one green/red/yellow app-wide
          down:   '#f6465d', // = tv.red
          accent: '#3B82F6',
          warn:   '#e5b454', // = tv.yellow; Tunggu / di luar zona
          grey:   '#26272B', // Hari ini cards: neutral grey on the graphite page
          float:  '#3A3B41', // floating bar/panel: solid neutral grey, clearly above the navy cards
          label:  '#7FA4D8', // label kecil di kartu (biru lembut)
        },
      },
      fontFamily: {
        finsans: ['"Fira Sans"', 'Inter', 'sans-serif'],
        finmono: ['"Fira Code"', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        xl:  '0.75rem',
        '2xl': '1rem',
      },
      transitionTimingFunction: {
        cinema: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      keyframes: {
        fadeIn: {
          '0%':   { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%':   { transform: 'translateY(8px)', opacity: '0' },
          '100%': { transform: 'translateY(0)',    opacity: '1' },
        },
        slideDown: {
          '0%':   { transform: 'translateY(-10px)', opacity: '0' },
          '100%': { transform: 'translateY(0)',     opacity: '1' },
        },
        ticker: {
          '0%':   { transform: 'translateY(-6px)', opacity: '0' },
          '100%': { transform: 'translateY(0)',    opacity: '1' },
        },
      },
      animation: {
        'fade-in':    'fadeIn 0.3s ease-out both',
        'slide-up':   'slideUp 0.35s cubic-bezier(0.22, 1, 0.36, 1) both',
        'slide-down': 'slideDown 0.25s ease-out both',
        'ticker':     'ticker 0.2s ease-out both',
      },
    },
  },
  plugins: [],
}
