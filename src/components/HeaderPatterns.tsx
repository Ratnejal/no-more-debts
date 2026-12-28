import type { MemberId } from '../types';

interface HeaderPatternProps {
  profile: MemberId;
}

/**
 * Delicate vector background patterns inspired directly by Zhenya's (cameras)
 * and Alisa's (cats & tiny hearts) Telegram profile headers.
 */
export function HeaderPattern({ profile }: HeaderPatternProps) {
  if (profile === 'alisa') {
    return (
      <svg
        className="header-pattern-svg"
        aria-hidden="true"
        focusable="false"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id="pattern-alisa"
            width="124"
            height="112"
            patternUnits="userSpaceOnUse"
          >
            {/* Minimalist cat silhouette */}
            <g transform="translate(18 16) rotate(-10)" fill="currentColor">
              <path d="M5 11 L7 3 L12 8 C14 7.5 16 7.5 18 8 L23 3 L25 11 C26.8 12.8 27.5 15 27.2 17.5 C26.7 21.5 22.8 24 15 24 C7.2 24 3.3 21.5 2.8 17.5 C2.5 15 3.2 12.8 5 11 Z" />
              <circle cx="11.5" cy="15.5" r="1.4" fill="var(--header-bg-top)" />
              <circle cx="18.5" cy="15.5" r="1.4" fill="var(--header-bg-top)" />
            </g>
            {/* Tiny heart */}
            <g transform="translate(82 22) rotate(12)" fill="currentColor">
              <path d="M9 15.6 C9 15.6 2 11.2 2 6.4 C2 4.1 3.8 2.4 6 2.4 C7.3 2.4 8.4 3.1 9 4.1 C9.6 3.1 10.7 2.4 12 2.4 C14.2 2.4 16 4.1 16 6.4 C16 11.2 9 15.6 9 15.6 Z" />
            </g>
            {/* Offset cat silhouette */}
            <g transform="translate(74 66) rotate(8) scale(0.9)" fill="currentColor">
              <path d="M5 11 L7 3 L12 8 C14 7.5 16 7.5 18 8 L23 3 L25 11 C26.8 12.8 27.5 15 27.2 17.5 C26.7 21.5 22.8 24 15 24 C7.2 24 3.3 21.5 2.8 17.5 C2.5 15 3.2 12.8 5 11 Z" />
              <circle cx="11.5" cy="15.5" r="1.4" fill="var(--header-bg-bottom)" />
              <circle cx="18.5" cy="15.5" r="1.4" fill="var(--header-bg-bottom)" />
            </g>
            {/* Offset tiny heart */}
            <g transform="translate(24 74) rotate(-14) scale(0.85)" fill="currentColor">
              <path d="M9 15.6 C9 15.6 2 11.2 2 6.4 C2 4.1 3.8 2.4 6 2.4 C7.3 2.4 8.4 3.1 9 4.1 C9.6 3.1 10.7 2.4 12 2.4 C14.2 2.4 16 4.1 16 6.4 C16 11.2 9 15.6 9 15.6 Z" />
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#pattern-alisa)" />
      </svg>
    );
  }

  return (
    <svg
      className="header-pattern-svg"
      aria-hidden="true"
      focusable="false"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <pattern
          id="pattern-zhenya"
          width="128"
          height="112"
          patternUnits="userSpaceOnUse"
        >
          {/* Minimalist camera icon */}
          <g
            transform="translate(18 18) rotate(-8)"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 8.5 C3 7.4 3.9 6.5 5 6.5 H8.2 L9.8 4.2 H16.2 L17.8 6.5 H21 C22.1 6.5 23 7.4 23 8.5 V18.5 C23 19.6 22.1 20.5 21 20.5 H5 C3.9 20.5 3 19.6 3 18.5 Z" />
            <circle cx="13" cy="13.5" r="3.6" />
          </g>
          {/* Second tilted camera */}
          <g
            transform="translate(80 62) rotate(10) scale(0.92)"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 8.5 C3 7.4 3.9 6.5 5 6.5 H8.2 L9.8 4.2 H16.2 L17.8 6.5 H21 C22.1 6.5 23 7.4 23 8.5 V18.5 C23 19.6 22.1 20.5 21 20.5 H5 C3.9 20.5 3 19.6 3 18.5 Z" />
            <circle cx="13" cy="13.5" r="3.6" />
          </g>
          {/* Small viewfinder frame accent */}
          <g
            transform="translate(88 18) rotate(6)"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            <path d="M2 6 V2 H6 M12 2 H16 V6 M16 12 V16 H12 M6 16 H2 V12" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#pattern-zhenya)" />
    </svg>
  );
}
