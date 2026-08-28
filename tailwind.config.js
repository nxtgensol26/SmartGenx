/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#818cf8',
          dark: '#6366f1',
          light: '#a5b4fc',
        },
        bg: {
          DEFAULT: '#0b0e1a',
          card: 'rgba(30,32,68,0.70)',
          elevated: '#151929',
          border: 'rgba(99,102,241,0.18)',
        },
      },
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
