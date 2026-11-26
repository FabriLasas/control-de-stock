/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{html,ts}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#FDF2F1',
          100: '#FBE2E0',
          200: '#F5BEB9',
          300: '#EB958D',
          400: '#DC6459',
          500: '#C33E33',
          600: '#B3261E',
          700: '#8F1E17',
          800: '#6E1712',
          900: '#4D0F0B',
        },
        carbon: '#1C1B1A',
        cream: '#FAF7F2',
        sage: {
          500: '#4A9270',
          600: '#3D7A5C',
          700: '#2F5F47',
        },
        stone: {
          100: '#F1ECE3',
          200: '#E8E1D4',
          300: '#DDD7CB',
          400: '#C9C2B8',
          500: '#9A9186',
        },
      },
      fontFamily: {
        display: ['"Archivo Expanded"', 'sans-serif'],
        sans: ['Inter', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
