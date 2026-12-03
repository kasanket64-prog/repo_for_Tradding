import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        terminal: {
          bg: '#070a10',
          panel: '#0d121c',
          elevated: '#121826',
          border: '#1c2536',
          muted: '#64748b',
          bull: '#10b981',
          bear: '#f43f5e',
          liq: '#f59e0b',
          struct: '#06b6d4',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Cascadia Code', 'Consolas', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
