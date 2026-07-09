/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/views/**/*.ejs",
    "./src/views/layouts/*.ejs",
    "./src/views/partials/*.ejs",
    "./src/views/user/*.ejs",
    "./src/resources/js/**/*.js"
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#7C6AD8',
          hover:   '#6853C3',
          light:   '#F6F3FF',
        }
      },
      fontFamily: {
        outfit: ['Outfit', 'sans-serif'],
        playfair: ['"Playfair Display"', 'serif'],
      },
      boxShadow: {
        premium: '0 20px 40px -15px rgba(124,106,216,0.08)',
        card:    '0 4px 24px 0 rgba(124,106,216,0.07)',
      },
      borderRadius: {
        '2xl': '1rem',
        '3xl': '1.5rem',
        '4xl': '2rem',
      }
    },
  },
  plugins: [],
};
