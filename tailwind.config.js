/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Plus Jakarta Sans"', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        sans: ['"DM Sans"', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        primary: 'var(--color-primary)',
        secondary: 'var(--color-secondary)',
        accent: 'var(--color-accent)',
        background: 'var(--color-background)',
        'background-secondary': 'var(--color-background-secondary)',
        surface: 'var(--color-surface)',
        'surface-elevated': 'var(--color-surface-elevated)',
        text: 'var(--color-text)',
        'text-secondary': 'var(--color-text-secondary)',
      },
      boxShadow: {
        'aurora': '0 12px 32px -8px rgba(121, 87, 255, 0.28), 0 4px 12px -4px rgba(50, 139, 255, 0.16)',
        'aurora-sm': '0 6px 20px -6px rgba(121, 87, 255, 0.35)',
        'panel': '0 24px 64px -16px rgba(2, 6, 23, 0.72)',
      },
      borderRadius: {
        '2xl': '1rem',
        '3xl': '1.375rem',
      },
      transitionTimingFunction: {
        'aurora': 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
    },
  },
  plugins: [],
}
