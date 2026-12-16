/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)', surface: 'var(--surface)', raised: 'var(--raised)', line: 'var(--line)',
        ink: 'var(--ink)', mute: 'var(--mute)', accent: 'var(--accent)', 'accent-ink': 'var(--accent-ink)',
        atk: 'var(--atk)', sup: 'var(--sup)', ctl: 'var(--ctl)', def: 'var(--def)',
        mW: 'var(--mW)', mU: 'var(--mU)', mB: 'var(--mB)', mR: 'var(--mR)', mG: 'var(--mG)', mM: 'var(--mM)', mC: 'var(--mC)', mL: 'var(--mL)',
      },
      fontFamily: {
        sans: ['"IBM Plex Sans Condensed"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
        display: ['Fraunces', 'Georgia', 'serif'],
      },
      borderRadius: { DEFAULT: '3px', md: '4px', lg: '6px' },
    },
  },
  plugins: [],
};
