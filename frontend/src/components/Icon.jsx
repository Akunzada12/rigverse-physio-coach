// One icon family: 24 px grid, 1.8 px stroke, round caps, single colour. Decorative by default (the label is next to it).
const P = {
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.4-3.6 3-6 6.5-6s6.1 2.4 6.5 6M16 4.4a3.5 3.5 0 0 1 0 6.2M18 14.6c2 .8 3.3 2.7 3.5 5.4',
  library: 'M4 4h6v7H4zM14 4h6v7h-6zM4 15h6v5H4zM14 15h6v5h-6z',
  studio: 'M12 7.2a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8ZM4.5 6.5 12 10.5l7.5-4M12 10.5V15M12 15l-4 6.5M12 15l4 6.5',
  research: 'M4 4v16h16M8 15.5l3.5-5 3 2.5L20 6',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4ZM9 19.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4Z',
  privacy: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  home: 'M4 11l8-7 8 7v9h-5.5v-5.5h-5V20H4z',
  language: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  signout: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9',
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6 6 18',
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M8 5v14M16 5v14',
  reset: 'M5 5v5h5M5.5 10A7.5 7.5 0 1 1 5 14',
  camera: 'M3 7h12v10H3zM15 11l6-3.5v9L15 13',
  cameraOff: 'M3 3l18 18M9 7h6v5M15 11l6-3.5v9M15 17H3V8',
  match: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM7.8 12.4l2.9 2.9 5.5-6',
  adjust: 'M12 3.5 21.5 20h-19zM12 10v4.5M12 17.2v.1',
  unseen: 'M3 3l18 18M10.6 6.2A9.8 9.8 0 0 1 12 6c4.5 0 7.6 2.8 9 6a11 11 0 0 1-2.4 3.4M6.2 7.8A11 11 0 0 0 3 12c1.4 3.2 4.5 6 9 6 1.4 0 2.6-.3 3.8-.7M9.9 9.9a3 3 0 0 0 4.2 4.2',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5.5M12 7.8v.1',
  record: 'M12 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z',
  stop: 'M6.5 6.5h11v11h-11z',
  back: 'M14.5 5.5 8 12l6.5 6.5',
  up: 'M5.5 14.5 12 8l6.5 6.5',
  down: 'M5.5 9.5 12 16l6.5-6.5',
  rotateL: 'M4 9h10a6 6 0 0 1 0 12h-3M8 5 4 9l4 4',
  rotateR: 'M20 9H10a6 6 0 0 0 0 12h3M16 5l4 4-4 4',
  zoomIn: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM20 20l-4.7-4.7M10.5 7.8v5.4M7.8 10.5h5.4',
  zoomOut: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM20 20l-4.7-4.7M7.8 10.5h5.4',
  bones: 'M5.5 5.5 12 10l6.5-4.5M12 10v5l-4 5M12 15l4 5M5.5 5.5v.1M18.5 5.5v.1M12 10v.1M12 15v.1M8 20v.1M16 20v.1',
  show: 'M3 12c1.4-3.2 4.5-6 9-6s7.6 2.8 9 6c-1.4 3.2-4.5 6-9 6s-7.6-2.8-9-6ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  plus: 'M12 5v14M5 12h14',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM20 20l-4.7-4.7',
  sound: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  download: 'M12 4v11M7.5 11 12 15.5 16.5 11M4 20h16',
};
const FLIP = new Set(['back', 'signout']); // point the other way in right-to-left layouts

export default function Icon({ name, className = 'h-5 w-5', filled = false }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`flex-none ${FLIP.has(name) ? 'rtl:-scale-x-100' : ''} ${className}`}
      fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={P[name]} />
    </svg>
  );
}
