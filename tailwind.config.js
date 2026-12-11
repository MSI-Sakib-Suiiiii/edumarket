/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./public/**/*.html', './public/js/**/*.js'],
  theme: {
    extend: {
      colors: {
        ink: '#161616',
        paper: '#F3EDE0',
        card: '#FFFDF7',
        chalk: { DEFAULT: '#1F5F4A', dark: '#164536', light: '#DCEBE3' },
        highlight: '#FFD449',
        coral: '#E4572E',
        sky: '#A9CFE8',
        mint: '#B9E3C6',
        peach: '#F4A582',
        lilac: '#CDBDF2',
        muted: '#5E5A52',
      },
      fontFamily: {
        display: ['"Fraunces Variable"', 'Georgia', 'serif'],
        sans: ['"Instrument Sans"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        hard: '4px 4px 0 0 #161616',
        'hard-sm': '2px 2px 0 0 #161616',
        'hard-lg': '7px 7px 0 0 #161616',
        none: 'none',
      },
      borderRadius: { card: '14px' },
    },
  },
  plugins: [],
};
