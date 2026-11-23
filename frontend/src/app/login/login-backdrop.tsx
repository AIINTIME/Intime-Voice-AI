/**
 * Full-screen decoration behind the login card: soft translucent swooshes. Purely visual, hidden from assistive tech.
 */
export function LoginBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 select-none overflow-hidden">
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1681 936" preserveAspectRatio="xMidYMid slice" fill="none">
        <defs>
          <linearGradient id="lb-wave-a" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.75" />
            <stop offset="1" stopColor="#d8ece0" stopOpacity="0.15" />
          </linearGradient>
          <linearGradient id="lb-wave-b" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#b2d9c3" stopOpacity="0.0" />
            <stop offset="1" stopColor="#9ccdb2" stopOpacity="0.42" />
          </linearGradient>
          <linearGradient id="lb-wave-c" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* top-left sweep */}
        <path d="M-120 330 C 60 -40 420 -170 940 -40 C 560 20 200 120 -120 330 Z" fill="url(#lb-wave-a)" />
        <path d="M-60 520 C 40 150 360 -20 760 -30" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="1.5" />
        <path d="M-120 640 C 20 220 400 20 880 -10" stroke="#ffffff" strokeOpacity="0.45" strokeWidth="1.2" />

        {/* top-right sweep */}
        <path d="M1340 -20 C 1480 120 1560 300 1681 420 L1681 -20 Z" fill="url(#lb-wave-c)" />
        <path d="M1500 -10 C 1470 160 1560 330 1681 380" stroke="#ffffff" strokeOpacity="0.6" strokeWidth="1.5" />

        {/* bottom-right waves */}
        <path d="M820 960 C 1060 800 1380 820 1681 560 L1681 960 Z" fill="url(#lb-wave-b)" />
        <path d="M1000 960 C 1250 850 1500 880 1681 760 L1681 960 Z" fill="#a6d3b9" fillOpacity="0.22" />
        <path d="M900 960 C 1180 790 1450 770 1681 590" stroke="#ffffff" strokeOpacity="0.65" strokeWidth="1.5" />
        <path d="M1100 960 C 1330 840 1540 830 1681 700" stroke="#ffffff" strokeOpacity="0.45" strokeWidth="1.2" />

        {/* bottom-left arcs */}
        <path d="M-80 1000 C 120 760 360 700 640 860" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="1.5" />
        <path d="M-120 900 C 80 700 300 650 520 760" stroke="#ffffff" strokeOpacity="0.4" strokeWidth="1.2" />
      </svg>
    </div>
  );
}
