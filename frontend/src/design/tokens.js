// RigVerse design tokens: the single source for Tailwind (tailwind.config.js), the charts and the 3D scenes.
// The reasoning behind each value is in /DESIGN.md.
export const color = {
  // surfaces and text of the clinical screens
  canvas: '#f5f7f9', surface: '#ffffff', line: '#dbe1e8', 'line-strong': '#8794a5',
  ink: '#13202f', body: '#34455a', muted: '#546377',
  // the 3D stage and everything that sits on it
  navy: { 50: '#eef2f7', 100: '#d9e2ec', 200: '#b3c2d3', 300: '#8fa3ba', 400: '#647b96', 500: '#425a76', 600: '#2f4560', 700: '#22364e', 800: '#17283c', 900: '#0f1d2e', 950: '#0a1522' },
  // primary actions, selection
  teal: { 50: '#edf8f6', 100: '#d3eeea', 200: '#a8ddd5', 300: '#6fc7bb', 400: '#38aa9c', 500: '#16897c', 600: '#0d7268', 700: '#0c5b54', 800: '#0e4945', 900: '#0f3c39' },
  // assessment states. Each one also has its own icon and label, so colour is never the only cue.
  match: { 50: '#ebf7f0', 200: '#a9dcc0', 400: '#3fb67c', 600: '#0f7a4a', 800: '#0b5233' },
  adjust: { 50: '#fdf4e3', 200: '#f3d196', 400: '#eba62f', 600: '#94590a', 800: '#673d06' },
  unseen: { 50: '#eff1f8', 200: '#c3cae3', 400: '#93a0cf', 600: '#4d5b94', 800: '#343f6b' },
  danger: { 50: '#fdefee', 200: '#f3bdb8', 400: '#e2685e', 600: '#b3261e', 800: '#7e1812' },
};

export const radius = { sm: '4px', DEFAULT: '6px', md: '8px', lg: '10px', xl: '14px' };

export const shadow = {
  raised: '0 1px 2px rgba(15,29,46,.06)',
  float: '0 2px 6px rgba(15,29,46,.06), 0 12px 32px -12px rgba(15,29,46,.22)',
};

/** Fixed order for data series; every series also has its own marker shape. */
export const series = ['#0d7268', '#c97a12', '#4d5b94', '#a13d63', '#2f7fb5', '#6b7280'];

/** '#rrggbb' -> 0xrrggbb for three.js */
export const hex = (c) => parseInt(c.slice(1), 16);
