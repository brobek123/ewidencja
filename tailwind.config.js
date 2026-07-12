/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef6fb',
          100: '#d6e9f4',
          200: '#b0d3e8',
          300: '#7fb6d7',
          400: '#4d95c2',
          500: '#2c78a8',
          600: '#215f89',
          700: '#1c4d6f',
          800: '#1a415c',
          900: '#19374e'
        }
      },
      fontFamily: {
        sans: ['Segoe UI', 'system-ui', 'Arial', 'sans-serif']
      }
    }
  },
  plugins: []
}
