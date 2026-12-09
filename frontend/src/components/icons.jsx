// XASprep's own icon set: one 24px grid, one 1.75 stroke, round caps and joins,
// and a soft current-colour fill on the shape that carries the meaning, so the
// science icons (edge, pellet, molecule, beam, balance) and the tool icons read
// as one family.
const Base = ({ size = 16, strokeWidth = 1.75, className = '', children, ...rest }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`xi ${className}`.trim()}
    focusable="false"
    {...rest}
  >
    {children}
  </svg>
);

const Tint = props => <path fill="currentColor" stroke="none" opacity="0.16" {...props} />;

// An absorption edge: flat pre-edge, the rise, a white line and the first wiggle.
export const EdgeIcon = props => (
  <Base {...props}>
    <Tint d="M3 17h4.8c.9 0 1.3-.5 1.6-1.6l1.4-6.2C11.2 7.4 11.9 5 13.2 5c1.6 0 1.8 3.4 3 4.2.9.6 1.6-.6 2.4-.6.7 0 1.4.6 2.4 1.4V19H3Z" />
    <path d="M3 17h4.8c.9 0 1.3-.5 1.6-1.6l1.4-6.2C11.2 7.4 11.9 5 13.2 5c1.6 0 1.8 3.4 3 4.2.9.6 1.6-.6 2.4-.6.7 0 1.4.6 2.4 1.4" />
    <path d="M3 20.5h18" opacity="0.45" />
  </Base>
);

// A pressed pellet, seen from a little above.
export const PelletIcon = props => (
  <Base {...props}>
    <ellipse cx="12" cy="8" rx="8.5" ry="3.6" fill="currentColor" fillOpacity="0.16" />
    <path d="M3.5 8v7.5c0 2 3.8 3.6 8.5 3.6s8.5-1.6 8.5-3.6V8" />
    <path d="M3.5 11.8c0 2 3.8 3.6 8.5 3.6s8.5-1.6 8.5-3.6" opacity="0.4" />
  </Base>
);

// Three bonded atoms: what the sample is made of.
export const MoleculeIcon = props => (
  <Base {...props}>
    <path d="m9 9.6 2 4.8M15 9.6l-2 4.8M9.6 7h4.8" />
    <circle cx="7" cy="7" r="2.6" fill="currentColor" fillOpacity="0.16" />
    <circle cx="17" cy="7" r="2.6" fill="currentColor" fillOpacity="0.16" />
    <circle cx="12" cy="17" r="3.2" fill="currentColor" fillOpacity="0.16" />
  </Base>
);

// A beam going into the sample whole and leaving it thinned.
export const BeamIcon = props => (
  <Base {...props}>
    <path d="M2.5 12H8" />
    <rect x="9" y="4" width="5" height="16" rx="1.6" fill="currentColor" fillOpacity="0.2" />
    <path d="M15.5 12h4" strokeDasharray="1.4 2.2" />
    <path d="m18.5 9.5 2.5 2.5-2.5 2.5" />
  </Base>
);

// A card of checked results.
export const SummaryIcon = props => (
  <Base {...props}>
    <Tint d="M4 6.5A3.5 3.5 0 0 1 7.5 3h9A3.5 3.5 0 0 1 20 6.5v11a3.5 3.5 0 0 1-3.5 3.5h-9A3.5 3.5 0 0 1 4 17.5Z" />
    <rect x="4" y="3" width="16" height="18" rx="3.5" />
    <path d="m7.8 9 1.4 1.4 2.6-2.6M14 9.2h2.2M7.8 15l1.4 1.4 2.6-2.6M14 15.2h2.2" />
  </Base>
);

// A two-pan balance: how much sample to weigh out.
export const BalanceIcon = props => (
  <Base {...props}>
    <path d="M12 5v15M8.5 20h7M5 7.5h14" />
    <circle cx="12" cy="4.5" r="1.3" />
    <path d="m5 7.5-2.5 6M5 7.5l2.5 6M19 7.5l-2.5 6M19 7.5l2.5 6" />
    <path d="M2.5 13.5h5a2.5 2.5 0 0 1-5 0ZM16.5 13.5h5a2.5 2.5 0 0 1-5 0Z" fill="currentColor" fillOpacity="0.2" />
  </Base>
);

export const PlusIcon = props => (
  <Base {...props}><path d="M12 5.5v13M5.5 12h13" /></Base>
);

export const TrashIcon = props => (
  <Base {...props}>
    <path d="M4.5 7h15M9.5 4h5" />
    <path d="m6.5 7 .8 11.3A2 2 0 0 0 9.3 20h5.4a2 2 0 0 0 2-1.7L17.5 7" />
    <path d="M10.3 10.5v6M13.7 10.5v6" />
  </Base>
);

export const ResetIcon = props => (
  <Base {...props}>
    <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9" />
    <path d="M4.5 4.5V9H9" />
  </Base>
);

export const DownloadIcon = props => (
  <Base {...props}>
    <path d="M12 4v10.5M7.5 10.5 12 15l4.5-4.5M5 19.5h14" />
  </Base>
);

// Legend toggle: a key swatch beside each label.
export const LegendIcon = props => (
  <Base {...props}>
    <path d="M4 7h3.5M11 7h9M11 12h9M11 17h9" />
    <path d="M4 12h3.5" strokeDasharray="1.2 1.8" />
    <path d="M4 17h3.5" opacity="0.5" />
  </Base>
);

export const AlertIcon = props => (
  <Base {...props}>
    <Tint d="M10.3 4.3 2.8 17.2A2 2 0 0 0 4.5 20h15a2 2 0 0 0 1.7-2.8L13.7 4.3a2 2 0 0 0-3.4 0Z" />
    <path d="M10.3 4.3 2.8 17.2A2 2 0 0 0 4.5 20h15a2 2 0 0 0 1.7-2.8L13.7 4.3a2 2 0 0 0-3.4 0Z" />
    <path d="M12 9.5v4" />
    <circle cx="12" cy="16.6" r="0.4" fill="currentColor" />
  </Base>
);

export const InfoAlertIcon = props => (
  <Base {...props}>
    <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.16" />
    <path d="M12 8v4.5" />
    <circle cx="12" cy="15.8" r="0.4" fill="currentColor" />
  </Base>
);

export const MailIcon = props => (
  <Base {...props}>
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="m4.5 7.5 7.5 5.5 7.5-5.5" />
  </Base>
);

export const HeartIcon = ({ filled = false, ...props }) => (
  <Base {...props}>
    <path d="M12 19.5s-7-4.3-7-9.6A4 4 0 0 1 12 7.3a4 4 0 0 1 7 2.6c0 5.3-7 9.6-7 9.6Z" fill={filled ? 'currentColor' : 'none'} />
  </Base>
);

export const MonitorIcon = props => (
  <Base {...props}>
    <rect x="3" y="4.5" width="18" height="12" rx="2.5" />
    <path d="M9 20h6M12 16.5V20" />
  </Base>
);

export const SunIcon = props => (
  <Base {...props}>
    <circle cx="12" cy="12" r="3.6" fill="currentColor" fillOpacity="0.16" />
    <path d="M12 3v1.8M12 19.2V21M3 12h1.8M19.2 12H21M5.6 5.6l1.3 1.3M17.1 17.1l1.3 1.3M5.6 18.4l1.3-1.3M17.1 6.9l1.3-1.3" />
  </Base>
);

export const MoonIcon = props => (
  <Base {...props}>
    <path d="M19.5 14.6A7.8 7.8 0 1 1 9.4 4.5a6.2 6.2 0 0 0 10.1 10.1Z" fill="currentColor" fillOpacity="0.16" />
  </Base>
);

// Brand marks stay the brands' own shapes, filled.
export const GithubIcon = ({ size = 16, className = '', ...rest }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={`xi ${className}`.trim()} focusable="false" {...rest}>
    <path d="M12 1.5C6.2 1.5 1.5 6.2 1.5 12c0 4.6 3 8.6 7.2 10 .5.1.7-.2.7-.5v-1.8c-2.9.6-3.5-1.4-3.5-1.4-.5-1.2-1.2-1.5-1.2-1.5-.9-.7.1-.6.1-.6 1 .1 1.6 1.1 1.6 1.1.9 1.6 2.5 1.1 3.1.9.1-.7.4-1.1.7-1.4-2.3-.3-4.8-1.2-4.8-5.2 0-1.1.4-2.1 1.1-2.8-.1-.3-.5-1.3.1-2.8 0 0 .9-.3 2.9 1.1a10 10 0 0 1 5.3 0c2-1.4 2.9-1.1 2.9-1.1.6 1.5.2 2.5.1 2.8.7.7 1.1 1.7 1.1 2.8 0 4-2.5 4.9-4.8 5.2.4.3.7 1 .7 1.9v2.9c0 .3.2.6.7.5 4.2-1.4 7.2-5.4 7.2-10C22.5 6.2 17.8 1.5 12 1.5Z" />
  </svg>
);

export const XLogoIcon = ({ size = 16, className = '', ...rest }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={`xi ${className}`.trim()} focusable="false" {...rest}>
    <path d="M17.2 3.5h2.9l-6.3 7.2 7.4 9.8h-5.8l-4.5-5.9-5.2 5.9H2.8l6.8-7.7-7.1-9.3h5.9l4.1 5.4 4.7-5.4Zm-1 15.3h1.6L7.9 5.1H6.2l10 13.7Z" />
  </svg>
);
