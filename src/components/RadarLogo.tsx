export function RadarLogo({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className="brand-svg"
    >
      <path
        d="M18 3.5A14.5 14.5 0 1 1 5.8 10.2"
        stroke="#1D5BFF"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M18 8.5A9.5 9.5 0 1 1 10.2 23.4"
        stroke="#3B82F6"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <circle cx="18" cy="18" r="3.4" stroke="#1D5BFF" strokeWidth="2.6" />
      <g className="radar-needle">
        <line
          x1="20.4"
          y1="15.6"
          x2="27.2"
          y2="8.8"
          stroke="#1D5BFF"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <circle cx="28.2" cy="7.8" r="2.6" fill="#1D5BFF" />
      </g>
    </svg>
  );
}
