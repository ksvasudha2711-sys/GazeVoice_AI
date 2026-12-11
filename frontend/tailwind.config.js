/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#070C16',
          900: '#0B1220',
          800: '#111B2E',
          700: '#182640',
        },
        teal: {
          glow: '#20D6C2',
          soft: '#2EE5D0',
        },
        cyan: {
          electric: '#22D3EE',
        },
        lavender: {
          soft: '#A78BFA',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        display: ['"Space Grotesk"', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      boxShadow: {
        'glass': '0 12px 40px -10px rgba(0, 0, 0, 0.55), inset 0 1px 0 0 rgba(255, 255, 255, 0.08)',
        'teal-glow': '0 0 28px -4px rgba(32, 214, 194, 0.35)',
        'cyan-glow': '0 0 32px -4px rgba(34, 211, 238, 0.35)',
        'sos-glow': '0 0 38px -4px rgba(244, 63, 94, 0.55)',
      },
    },
  },
  plugins: [],
};
