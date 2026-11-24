/** Decorative, resolution-independent artwork for the database setup choices. */
export function ManagedServiceIllustration() {
  return (
    <svg viewBox="0 0 240 170" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="db-cloud-body" x1="94" y1="32" x2="135" y2="140" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FCFFFE" />
          <stop offset=".45" stopColor="#E0FAEF" />
          <stop offset="1" stopColor="#95E3C8" />
        </linearGradient>
        <linearGradient id="db-cloud-edge" x1="87" y1="38" x2="151" y2="139" gradientUnits="userSpaceOnUse">
          <stop stopColor="white" />
          <stop offset="1" stopColor="#C3F6E5" />
        </linearGradient>
        <linearGradient id="db-shield" x1="162" y1="92" x2="195" y2="142" gradientUnits="userSpaceOnUse">
          <stop stopColor="#96F3C7" />
          <stop offset=".48" stopColor="#36CB91" />
          <stop offset="1" stopColor="#009A64" />
        </linearGradient>
        <radialGradient id="db-cloud-light" cx="0" cy="0" r="1" gradientTransform="translate(104 62) rotate(66) scale(79 92)" gradientUnits="userSpaceOnUse">
          <stop stopColor="white" stopOpacity=".9" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <filter id="db-cloud-shadow" x="11" y="15" width="215" height="155" filterUnits="userSpaceOnUse">
          <feDropShadow dx="1" dy="7" stdDeviation="5" floodColor="#1AAB7C" floodOpacity=".25" />
        </filter>
        <filter id="db-shield-shadow" x="138" y="76" width="85" height="92" filterUnits="userSpaceOnUse">
          <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#00A574" floodOpacity=".25" />
        </filter>
        <filter id="db-cloud-ground" x="29" y="117" width="185" height="48" filterUnits="userSpaceOnUse">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>
      <ellipse cx="120" cy="141" rx="76" ry="9" fill="#3CC797" opacity=".18" filter="url(#db-cloud-ground)" />
      <g filter="url(#db-cloud-shadow)">
        <path d="M67 135C46 135 33 123 33 105C33 87 47 73 66 73H70C72 47 90 30 114 30C136 30 152 43 158 62C177 61 191 76 191 94C191 116 177 135 154 135H67Z" fill="url(#db-cloud-body)" stroke="url(#db-cloud-edge)" strokeWidth="7" strokeLinejoin="round" />
        <path d="M67 131C48 131 37 121 37 105C37 90 50 78 67 78H75L76 71C78 49 94 35 114 35C133 35 148 48 152 67L154 71L161 70C176 69 186 81 186 96C186 116 174 131 154 131H67Z" fill="url(#db-cloud-light)" />
        <image href="/brand/hi-hello-mark-green.png" x="96" y="75" width="32" height="34" />
      </g>
      <g filter="url(#db-shield-shadow)">
        <path d="M180 87C188 92 195 94 203 96V116C203 132 194 143 180 150C166 143 157 132 157 116V96C165 94 172 92 180 87Z" fill="url(#db-shield)" stroke="#E9FFF6" strokeWidth="5" strokeLinejoin="round" />
        <path d="m170 119 7 7 14-15" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M162 99C169 97 174 95 180 92" stroke="white" strokeOpacity=".65" strokeWidth="2" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function CustomServiceIllustration() {
  return (
    <svg viewBox="0 0 240 170" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="db-server-top" x1="64" y1="27" x2="145" y2="63" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F3FCFF" />
          <stop offset="1" stopColor="#CBF0F9" />
        </linearGradient>
        <linearGradient id="db-server-side" x1="53" y1="61" x2="78" y2="75" gradientUnits="userSpaceOnUse">
          <stop stopColor="#D6F2EF" />
          <stop offset=".5" stopColor="#B0DEDC" />
          <stop offset="1" stopColor="#EFFDF5" />
        </linearGradient>
        <linearGradient id="db-server-front" x1="88" y1="56" x2="159" y2="88" gradientUnits="userSpaceOnUse">
          <stop stopColor="#E3F9EF" />
          <stop offset="1" stopColor="#7AD5BA" />
        </linearGradient>
        <linearGradient id="db-plug-disc" x1="156" y1="94" x2="199" y2="151" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F5FFF8" />
          <stop offset="1" stopColor="#BFF2DF" />
        </linearGradient>
        <linearGradient id="db-plug-stroke" x1="174" y1="104" x2="188" y2="139" gradientUnits="userSpaceOnUse">
          <stop stopColor="#28C887" />
          <stop offset="1" stopColor="#009E60" />
        </linearGradient>
        <filter id="db-server-shadow" x="27" y="19" width="185" height="148" filterUnits="userSpaceOnUse">
          <feDropShadow dx="0" dy="7" stdDeviation="5" floodColor="#248F83" floodOpacity=".23" />
        </filter>
        <filter id="db-plug-shadow" x="134" y="78" width="96" height="92" filterUnits="userSpaceOnUse">
          <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#0DA576" floodOpacity=".23" />
        </filter>
      </defs>
      <g filter="url(#db-server-shadow)">
        {[64, 32, 0].map((offset) => (
          <g key={offset} transform={`translate(0 ${offset})`}>
            <path d="m55 39 71-9c8-1 12 0 17 3l24 13c5 3 5 8 0 10L79 68 54 56c-8-4-8-14 1-17Z" fill="url(#db-server-top)" />
            <path d="m49 49 27 10v24L54 73c-5-2-7-5-7-11V52c0-2 1-3 2-3Z" fill="url(#db-server-side)" />
            <path d="m78 51 88-7c6 0 9 3 9 9v13c0 6-3 9-9 10l-88 7c-7 1-11-3-11-9V62c0-6 4-10 11-11Z" fill="url(#db-server-front)" stroke="#F0FFF8" strokeOpacity=".65" strokeWidth="1.5" />
            <path d="m79 53 85-7" stroke="white" strokeOpacity=".8" strokeWidth="2" strokeLinecap="round" />
            <g fill="#13AA7D">
              <ellipse cx="83" cy="68" rx="2.7" ry="3" />
              <ellipse cx="92" cy="67.3" rx="2.7" ry="3" />
              <ellipse cx="101" cy="66.6" rx="2.7" ry="3" />
            </g>
            <g fill="#E9FFF6">
              <circle cx="151" cy="62" r="3" />
              <circle cx="162" cy="61" r="3" />
            </g>
          </g>
        ))}
      </g>
      <g filter="url(#db-plug-shadow)">
        <circle cx="180" cy="122" r="33" fill="url(#db-plug-disc)" stroke="#E8FFF4" strokeWidth="1.5" />
        <path d="M173 106v10m14-10v10m-18 0h22v6c0 7-4 11-11 11s-11-4-11-11v-6Zm11 17v9" stroke="url(#db-plug-stroke)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M157 106a28 28 0 0 1 22-12" stroke="white" strokeOpacity=".7" strokeWidth="2" strokeLinecap="round" />
      </g>
    </svg>
  );
}
