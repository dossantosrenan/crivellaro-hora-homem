/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      // Escala de letras padrão do site (dez/2026): nada menor que 13px.
      fontSize: {
        xs: ['0.8125rem', { lineHeight: '1.15rem' }],
      },
      colors: {
        crivellaro: {
          navy: '#153254',
          slate: '#0F172A',
          emerald: '#10B981',
          amber: '#F59E0B',
          red: '#EF4444',
        },
      },
    },
  },
  plugins: [],
};
