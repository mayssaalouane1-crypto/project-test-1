/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#060b16',
          900: '#0a1120',
          850: '#0e1728',
          800: '#131f36',
          700: '#1c2b47',
          600: '#27395c',
        },
        pitch: {
          300: '#6ee7a0',
          400: '#3ddc84',
          500: '#22c55e',
          600: '#16a34a',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
