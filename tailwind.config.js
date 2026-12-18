/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Space Grotesk Variable"', '"Inter Variable"', 'ui-sans-serif', 'sans-serif'],
      },
      colors: {
        ink: { 950: '#050914', 900: '#080e1d', 850: '#0b1326', 800: '#101a33', 700: '#17233f', 600: '#22314f' },
        brand: { 300: '#8db4ff', 400: '#5f94ff', 500: '#3d7bff', 600: '#2a62e6', 700: '#214ec0' },
        violet: { 400: '#a78bfa', 500: '#8b5cf6', 600: '#7440e8' },
        lost: { 300: '#ff9aad', 400: '#ff6b87', 500: '#f43f5e', 600: '#d92d4b' },
        found: { 300: '#6ee7b7', 400: '#34d399', 500: '#10b981', 600: '#0b9a6c' },
      },
      boxShadow: {
        glass: '0 8px 32px -8px rgba(2, 6, 23, 0.55), inset 0 1px 0 0 rgba(255,255,255,0.06)',
        glow: '0 0 0 1px rgba(61,123,255,0.35), 0 10px 40px -10px rgba(61,123,255,0.55)',
        'glow-lost': '0 0 24px -4px rgba(244,63,94,0.55)',
        'glow-found': '0 0 24px -4px rgba(16,185,129,0.55)',
      },
      backgroundImage: {
        'brand-gradient': 'linear-gradient(135deg, #3d7bff 0%, #6d5cf6 55%, #8b5cf6 100%)',
      },
      keyframes: {
        float: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-8px)' } },
        pulseRing: { '0%': { transform: 'scale(0.6)', opacity: '0.8' }, '100%': { transform: 'scale(2.4)', opacity: '0' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
      },
      animation: {
        float: 'float 7s ease-in-out infinite',
        'pulse-ring': 'pulseRing 2s ease-out infinite',
      },
    },
  },
  plugins: [],
}
