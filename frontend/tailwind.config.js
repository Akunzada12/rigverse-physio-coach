import { color, radius, shadow } from './src/design/tokens.js';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: color,
      borderRadius: radius,
      boxShadow: shadow,
      fontFamily: {
        sans: ['"Manrope Variable"', 'system-ui', 'sans-serif'],
        urdu: ['"Noto Naskh Arabic"', '"Manrope Variable"', 'serif'],
      },
      keyframes: {
        enter: { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'none' } },
        tick: { from: { opacity: '.35', transform: 'translateY(-.18em)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: {
        enter: 'enter .28s cubic-bezier(.22,1,.36,1) backwards',
        rise: 'enter .6s cubic-bezier(.22,1,.36,1) backwards',
        tick: 'tick .24s cubic-bezier(.22,1,.36,1)',
      },
    },
  },
  // low browser windows (small laptops): the live session must still show the count and the correction without scrolling
  plugins: [({ addVariant }) => addVariant('short', '@media (max-height: 680px)')],
};
