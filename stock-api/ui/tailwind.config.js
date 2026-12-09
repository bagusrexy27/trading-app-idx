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
          card:   '#19191b',
          hover:  '#232325',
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
