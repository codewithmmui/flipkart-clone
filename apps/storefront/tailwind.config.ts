import type { Config } from 'tailwindcss';

const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    screens: { xs: '390px', sm: '640px', md: '768px', lg: '1024px', xl: '1280px', '2xl': '1440px' },
    extend: {
      colors: {
        brand: { DEFAULT: '#2874F0', dark: '#1F5FCC', light: '#E7F0FF', search: '#2EA1FF' },
        kyellow: '#FFE500',
        page: v('page'),
        surface: v('surface'),
        ink: v('ink'),
        muted: v('muted'),
        line: v('line'),
        good: '#388E3C',
        cart: '#FF9F00',
        buy: '#FB641B',
        footer: '#172337',
      },
      // Text-only shades: brand blue / green backgrounds keep the reference colours, while text in
      // those colours uses darker (light mode) or lighter (dark mode) values that meet WCAG AA 4.5:1.
      textColor: {
        brand: { DEFAULT: v('brand-text'), dark: '#1F5FCC', light: '#E7F0FF', search: '#2EA1FF' },
        good: v('good-text'),
        buy: '#C2410C',
      },
      fontFamily: { sans: ['var(--font-inter)', 'Inter', '-apple-system', 'Helvetica', 'Arial', 'sans-serif'] },
      fontSize: { '2xs': ['10px', '14px'], xs: ['12px', '16px'], sm: ['14px', '20px'] },
      boxShadow: { card: '0 1px 2px 0 rgba(0,0,0,.08)', pop: '0 4px 16px 0 rgba(0,0,0,.2)', head: '0 1px 4px rgba(0,0,0,.08)' },
      maxWidth: { site: '1248px' },
      keyframes: { shimmer: { '100%': { transform: 'translateX(100%)' } } },
      animation: { shimmer: 'shimmer 1.4s infinite' },
    },
  },
  plugins: [],
} satisfies Config;
