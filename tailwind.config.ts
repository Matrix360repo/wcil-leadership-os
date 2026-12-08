import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      fontSize: {
        // Section 22: Premium typography scale
        'body': ['17px', { lineHeight: '1.75' }],
        'body-sm': ['15px', { lineHeight: '1.65' }],
        'heading-xl': ['28px', { lineHeight: '1.2', fontWeight: '700' }],
        'heading-lg': ['23px', { lineHeight: '1.3', fontWeight: '600' }],
        'heading-md': ['20px', { lineHeight: '1.35', fontWeight: '600' }],
        'metric': ['32px', { lineHeight: '1', fontWeight: '700' }],
        'metric-sm': ['22px', { lineHeight: '1', fontWeight: '700' }],
        'label': ['11px', { lineHeight: '1.4', fontWeight: '500', letterSpacing: '0.08em' }],
        'caption': ['13px', { lineHeight: '1.5' }],
      },
      colors: {
        // Matrix360 dark theme palette
        matrix: {
          bg: '#060B18',
          surface: '#0C1220',
          element: '#131D30',
          hover: '#1A2844',
          text: '#E4E9F2',
          muted: '#94A3B8',
          dim: '#8A9BB5',
          blue: '#0D6EFD',
          'blue-light': '#4D9FFF',
          green: '#00D68F',
          amber: '#FFAA00',
          red: '#FF4757',
          border: '#1A2844',
        }
      },
      animation: {
        'pulse-subtle': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'slide-up': 'slideUp 0.3s ease-out',
        'fade-in': 'fadeIn 0.2s ease-out',
        'stream': 'stream 0.1s ease-out',
      },
      keyframes: {
        slideUp: {
          '0%': { transform: 'translateY(10px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        stream: {
          '0%': { opacity: '0.5' },
          '100%': { opacity: '1' },
        },
      },
    },
  },
  plugins: [],
}

export default config
