const defaultTheme = require('tailwindcss/defaultTheme')
const windmill = require('@windmill/react-ui/config')
const Color = require('color')

function safeShadowOutlinePlugin({ addUtilities, theme, variants }) {
  const utilities = {}
  Object.entries(theme('colors')).forEach(([name, value]) => {
    if (name === 'transparent' || name === 'current') return
    const color = value && typeof value === 'object' ? value[300] : value
    if (typeof color !== 'string' || color.startsWith('var(')) return
    try {
      utilities[`.shadow-outline-${name}`] = {
        boxShadow: `0 0 0 3px ${Color(color).alpha(0.45).hsl().string()}`,
      }
    } catch (error) {
      return
    }
  })
  addUtilities(utilities, variants('boxShadow'))
}

const config = windmill({
  darkMode: 'class',
  purge: ['src/**/*.js'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', ...defaultTheme.fontFamily.sans],
      },
      boxShadow: {
        bottom: '0 5px 6px -7px rgba(0, 0, 0, 0.6), 0 2px 4px -5px rgba(0, 0, 0, 0.5)',
      },
      colors: {
        't-bg': 'var(--bg)',
        't-surface': 'var(--surface)',
        't-surface-2': 'var(--surface-2)',
        't-border': 'var(--border)',
        't-text': 'var(--text)',
        't-muted': 'var(--text-muted)',
        't-primary': 'var(--primary)',
        't-primary-contrast': 'var(--primary-contrast)',
        't-danger': 'var(--danger)',
        't-success': 'var(--success)',
        't-warning': 'var(--warning)',
        't-link': 'var(--link)',
        't-bg': 'var(--bg)',
        't-surface': 'var(--surface)',
        't-surface-2': 'var(--surface-2)',
        't-border': 'var(--border)',
        't-text': 'var(--text)',
        't-muted': 'var(--text-muted)',
        't-primary': 'var(--primary)',
        't-primary-contrast': 'var(--primary-contrast)',
        't-danger': 'var(--danger)',
        't-success': 'var(--success)',
        't-warning': 'var(--warning)',
        't-link': 'var(--link)',
        // Farming theme colors (real hex values only)
        primary: {
          50: '#f0fdf4',
          100: '#dcfce7',
          200: '#bbf7d0',
          300: '#86efac',
          400: '#4ade80',
          500: '#22c55e',
          600: '#16a34a',
          700: '#15803d',
          800: '#166534',
          900: '#145231',
        },
        harvest: {
          50: '#fffbeb',
          100: '#fef3c7',
          200: '#fde68a',
          300: '#fcd34d',
          400: '#fbbf24',
          500: '#f59e0b',
          600: '#d97706',
          700: '#b45309',
          800: '#92400e',
          900: '#78350f',
        },
        soil: {
          50: '#faf5f0',
          100: '#f5ede0',
          200: '#e8dcc8',
          300: '#d4bfa8',
          400: '#b8985f',
          500: '#a68860',
          600: '#8b7355',
          700: '#6b5344',
          800: '#5a4633',
          900: '#4a3728',
        },
      },
    },
  },
})

config.plugins = config.plugins.map((plugin) => plugin.name === 'shadowOutlinePlugin' ? safeShadowOutlinePlugin : plugin)

module.exports = config
