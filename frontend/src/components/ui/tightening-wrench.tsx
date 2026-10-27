/** The platform's spanner icon repeatedly tightening a bolt: the bolt pops into the jaw, the spanner
 *  ratchets it round until it is tight, then the bolt vanishes, the spanner swings home and it
 *  starts again. All motion is CSS (see .tw-* in globals.css) so it stops for reduced motion. */
export function TighteningWrench({ size = 56 }: { size?: number }) {
  // Pivot shared by the spanner head and the gear (the centre of the spanner's jaw).
  const cx = 16.7;
  const cy = 7.3;
  // Hex bolt head with a round hole through it, as one even-odd path.
  const R = 2.25;
  const hex = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i;
    return `${(cx + R * Math.cos(a)).toFixed(3)} ${(cy + R * Math.sin(a)).toFixed(3)}`;
  });
  const bolt = `M${hex.join("L")}Z M${cx + 0.7} ${cy}a0.7 0.7 0 1 0 -1.4 0a0.7 0.7 0 1 0 1.4 0Z`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={(size * 34) / 24}
      height={(size * 34) / 24}
      viewBox="-5 -5 34 34"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
     
    >
      {/* spanner: same shape as the Wrench icon, swinging about the gear's centre */}
      <g className="tw-wrench">
        <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z" />
      </g>

      {/* bolt: appears, turns with the spanner, disappears */}
      <g className="tw-gear">
        <g className="tw-gear-spin">
          <path d={bolt} fill="currentColor" fillRule="evenodd" stroke="currentColor" strokeWidth="0.8" />
        </g>
      </g>
    </svg>
  );
}
