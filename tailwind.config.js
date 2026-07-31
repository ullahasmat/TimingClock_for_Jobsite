/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        accent: {
          50: '#eefaf3',
          100: '#d6f2e1',
          200: '#ade5c4',
          300: '#7ed1a3',
          400: '#4bb37f',
          500: '#2f9662',
          600: '#22794e',
          700: '#1c6040',
          800: '#194d35',
          900: '#153f2d',
        },
      },
    },
  },
  plugins: [],
}
