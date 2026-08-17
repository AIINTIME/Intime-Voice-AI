export function Waveform() {
  const bars = [
    14, 22, 34, 20, 44, 30, 58, 38, 70, 46, 60, 36, 50, 28, 40, 18, 30, 16, 24,
    12,
  ];

  return (
    <svg
      viewBox="0 0 400 100"
      className="h-24 w-full max-w-md"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="waveGradient" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#6EC1FF" />
          <stop offset="100%" stopColor="#A78BFA" />
        </linearGradient>
      </defs>
      {bars.map((h, i) => (
        <rect
          key={i}
          x={i * 20 + 4}
          y={50 - h / 2}
          width="8"
          height={h}
          rx="4"
          fill="url(#waveGradient)"
          opacity={0.55 + (i % 5) * 0.09}
        />
      ))}
    </svg>
  );
}
