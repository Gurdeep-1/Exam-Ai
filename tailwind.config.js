/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans:  ['DM Sans', 'system-ui', 'sans-serif'],
        sora:  ['Sora', 'system-ui', 'sans-serif'],
        mono:  ['DM Mono', 'monospace'],
      },
      colors: {
        brand: {
          50:  '#eff6ff',
          100: '#dbeafe',
          200: '#bfdbfe',
          300: '#93c5fd',
          400: '#60a5fa',
          500: '#3b82f6',
          600: '#2563eb',
          700: '#1d4ed8',
          800: '#1e40af',
          900: '#1e3a8a',
        },
        surface: {
          DEFAULT: '#ffffff',
          2: '#f8fafc',
          3: '#f1f5f9',
          4: '#e2e8f0',
        },
        'surface-dark': {
          DEFAULT: '#1e293b',
          2: '#0f172a',
          3: '#243045',
          4: '#2d3b52',
        },
      },
      boxShadow: {
        'card':   '0 1px 3px rgba(0,0,0,0.06), 0 1px 2px rgba(0,0,0,0.04)',
        'panel':  '0 4px 16px rgba(0,0,0,0.06), 0 2px 6px rgba(0,0,0,0.04)',
        'modal':  '0 24px 64px rgba(0,0,0,0.12), 0 8px 24px rgba(0,0,0,0.08)',
        'glow':   '0 0 0 3px rgba(37,99,235,0.12)',
      },
      borderRadius: {
        'xl2': '1rem',
        'xl3': '1.25rem',
      },
      animation: {
        'fade-up':    'fadeUp 0.3s ease forwards',
        'fade-in':    'fadeIn 0.2s ease forwards',
        'slide-down': 'slideDown 0.3s ease forwards',
        'pulse-dot':  'pulseDot 1.5s ease-in-out infinite',
        'bounce-y':   'bounceY 1.6s ease-in-out infinite',
        'count-up':   'countUp 1.4s ease forwards',
      },
      keyframes: {
        fadeUp:    { from: { opacity: '0', transform: 'translateY(16px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        fadeIn:    { from: { opacity: '0' }, to: { opacity: '1' } },
        slideDown: { from: { opacity: '0', transform: 'translateY(-8px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        pulseDot:  { '0%,100%': { opacity: '1' }, '50%': { opacity: '0.3' } },
        bounceY:   { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(5px)' } },
      },
    },
  },
  plugins: [],
};
