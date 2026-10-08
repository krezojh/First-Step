import { RESOURCE_THEMES } from '../shared/resourceThemes.js';

// Use the same shapes as the center of each garden badge.
export default function ResourceIcon({ kind }) {
  const { accent, soft } = RESOURCE_THEMES[kind];
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={accent}
      strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === 'water' && <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" fill={soft} />}
      {kind === 'sun' && <>
        <circle cx="12" cy="12" r="4" fill={soft} />
        <path d="M12 2v2 M12 20v2 M4.93 4.93l1.41 1.41 M17.66 17.66l1.41 1.41 M2 12h2 M20 12h2 M6.34 17.66l-1.41 1.41 M19.07 4.93l-1.41 1.41" />
      </>}
      {kind === 'air' && <>
        <path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2" />
        <path d="M9.6 4.6A2 2 0 1 1 11 8H2" />
        <path d="M12.6 19.4A2 2 0 1 0 14 16H2" />
      </>}
      {kind === 'soil' && <>
        <path d="M12 10a6 6 0 0 0-6-6H3v3a6 6 0 0 0 6 6h3" fill={soft} />
        <path d="M12 14a6 6 0 0 1 6-6h3v3a6 6 0 0 1-6 6h-3" fill={soft} />
        <path d="M12 22V10" />
      </>}
    </svg>
  );
}
