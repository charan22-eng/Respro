import defaultTheme from 'tailwindcss/defaultTheme';
import plugin from 'tailwindcss/plugin';

const light = {
  surface: {
    paper: '#fffefb', rail: '#f1f0e9', 50: '#faf9f5', 100: '#f1f0eb', 200: '#deddd4', 300: '#a4a598', 400: '#68695e',
    500: '#606157', 600: '#54564b', 700: '#43463d', 800: '#30342c', 900: '#20231d', 950: '#151713',
  },
  brand: {
    action: '#b43818', 'action-hover': '#942b10', 50: '#fff5ed', 100: '#f8e5d9', 200: '#f3ccb8', 300: '#dda18a', 400: '#ac6a53',
    500: '#c44a26', 600: '#b43818', 700: '#a93113', 800: '#942f15', 900: '#72230e',
  },
  success: {
    50: '#f0f7f4', 100: '#e5f1ed', 200: '#c5e0d5', 300: '#9bc7b6', 400: '#78aa95',
    500: '#477b66', 600: '#346752', 700: '#245e4f', 800: '#245e4f', 900: '#193d33',
  },
  warning: {
    50: '#fdf8ef', 100: '#fbf1de', 200: '#ead5a8', 300: '#dbbd86', 400: '#ba9054',
    500: '#9a682c', 600: '#8a551c', 700: '#805016', 800: '#805016', 900: '#512f13',
  },
  danger: {
    50: '#fdf4f2', 100: '#fbece9', 200: '#edcdc6', 300: '#dbaca3', 400: '#c77970',
    500: '#aa5147', 600: '#a13c37', 700: '#9f312a', 800: '#9f312a', 900: '#672c26',
  },
  info: {
    50: '#eff5f7', 100: '#e2edf0', 200: '#cbdee5', 300: '#a6c6d1', 400: '#7aa4b6',
    500: '#547f91', 600: '#416777', 700: '#355360', 800: '#2b444f', 900: '#253944',
  },
  plum: {
    50: '#f6f0fa', 100: '#eee7f6', 200: '#dfcddd', 300: '#c7a9c3', 400: '#ab82a4',
    500: '#855b80', 600: '#70496a', 700: '#5a4175', 800: '#5a4175', 900: '#3d293a',
  },
  terminal: { 100: '#faf9f3', 300: '#dddfd5', 400: '#aeb59f', 600: '#51594d', 800: '#31382e', 900: '#22271f', accent: '#ffad8b', 'accent-hover': '#ffc3a4' },
};

const dark = {
  surface: {
    paper: '#22241f', rail: '#1c1e1a', 50: '#191b17', 100: '#2d302a', 200: '#43463c', 300: '#797d6e', 400: '#a5a999',
    500: '#b0b2a7', 600: '#c3c5bb', 700: '#d1d3c8', 800: '#e4e4dc', 900: '#f6f4eb', 950: '#fffffa',
  },
  brand: {
    action: '#b43e1f', 'action-hover': '#a73517', 50: '#332720', 100: '#492e23', 200: '#673927', 300: '#89503d', 400: '#c47b60',
    500: '#ee9476', 600: '#ffa483', 700: '#ffb495', 800: '#ffc1a8', 900: '#ffddcb',
  },
  success: {
    50: '#18291f', 100: '#22372a', 200: '#344d3d', 300: '#4b6b55', 400: '#669877',
    500: '#82b291', 600: '#9cc8a8', 700: '#a5d4b1', 800: '#bee4c8', 900: '#dcf3e1',
  },
  warning: {
    50: '#2a2118', 100: '#3b2b1b', 200: '#5c432b', 300: '#795632', 400: '#a77d4b',
    500: '#c89b61', 600: '#e0b279', 700: '#edbf85', 800: '#ffd6a2', 900: '#ffe9cc',
  },
  danger: {
    50: '#2d1d1a', 100: '#3d2622', 200: '#59352e', 300: '#794b42', 400: '#a16a5f',
    500: '#cd877a', 600: '#e49f90', 700: '#f3ab9c', 800: '#ffc4b6', 900: '#ffdfd7',
  },
  info: {
    50: '#18282c', 100: '#22353b', 200: '#345058', 300: '#4e6b76', 400: '#6d929e',
    500: '#83acb9', 600: '#9ec2cd', 700: '#aad0da', 800: '#bddfe8', 900: '#ddf0f4',
  },
  plum: {
    50: '#271f29', 100: '#36283a', 200: '#4d3850', 300: '#68506d', 400: '#907494',
    500: '#ae90b2', 600: '#caa7d0', 700: '#d6b2db', 800: '#ebc9ed', 900: '#f5dcf7',
  },
  terminal: light.terminal,
};

const colors = Object.fromEntries(Object.entries(light).map(([name, shades]) => [name,
  Object.fromEntries(Object.keys(shades).map(shade => [shade, `rgb(var(--${name}-${shade}-rgb) / <alpha-value>)`])),
]));

function paletteVariables(palette, scheme) {
  const variables = { '--scheme': scheme };
  for (const [name, shades] of Object.entries(palette)) {
    for (const [shade, hex] of Object.entries(shades)) {
      const token = `--${name}-${shade}`;
      variables[token + '-rgb'] = hex.slice(1).match(/../g).map(pair => Number.parseInt(pair, 16)).join(' ');
      variables[token] = `rgb(var(${token}-rgb))`;
    }
  }
  return variables;
}

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors,
      borderRadius: { md: '5px', lg: '7px', xl: '9px', '2xl': '12px' },
      fontFamily: {
        display: ['Newsreader Variable', 'Georgia', 'serif'],
        sans: ['Geist Variable', ...defaultTheme.fontFamily.sans],
        mono: ['IBM Plex Mono', ...defaultTheme.fontFamily.mono],
      },
      animation: {
        'slide-in': 'slideIn 0.2s ease-out',
        'slide-up': 'slideUp 0.25s ease-out',
        'fade-in': 'fadeIn 0.2s ease-out',
        'scale-in': 'scaleIn 0.18s ease-out',
      },
      keyframes: {
        slideIn: {
          from: { transform: 'translateY(8px)', opacity: '0' },
          to: { transform: 'translateY(0)', opacity: '1' },
        },
        slideUp: {
          from: { transform: 'translateY(8px)', opacity: '0' },
          to: { transform: 'translateY(0)', opacity: '1' },
        },
        fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } },
        scaleIn: {
          from: { transform: 'scale(0.98)', opacity: '0' },
          to: { transform: 'scale(1)', opacity: '1' },
        },
      },
      boxShadow: {
        card: '0 1px 2px rgb(0 0 0 / 0.04)',
        'card-hover': '0 4px 12px rgb(0 0 0 / 0.08)',
        elevated: '0 12px 36px rgb(0 0 0 / 0.24)',
      },
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      const darkVariables = paletteVariables(dark, 'dark');
      addBase({
        ':root': paletteVariables(light, 'light'),
        ':root[data-theme="dark"]': darkVariables,
        '@media (prefers-color-scheme: dark)': { ':root:not([data-theme])': darkVariables },
      });
    }),
  ],
};
