/* Animated "Interaction" illustration shown in the right card while the first row (01 / INTERACT) is open. */
(function () {
  var NS = 'http://www.w3.org/2000/svg';
  var CALL = 'M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z';
  var SVG =
  '<svg viewBox="0 0 1000 860" preserveAspectRatio="xMidYMid meet" xmlns="' + NS + '">' +
  '<defs>' +
   '<linearGradient id="hhTile" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fcfeff"/><stop offset="1" stop-color="#d7e6fa"/></linearGradient>' +
   '<linearGradient id="hhDisc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d4e6fb"/><stop offset="1" stop-color="#7fb0e6"/></linearGradient>' +
   '<linearGradient id="hhBub" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fafdff"/><stop offset="1" stop-color="#d3e4f9"/></linearGradient>' +
   '<linearGradient id="hhWa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#58d664"/><stop offset="1" stop-color="#1c9f38"/></linearGradient>' +
   '<linearGradient id="hhIg" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#fdb92f"/><stop offset=".35" stop-color="#f0533f"/><stop offset=".65" stop-color="#c2328a"/><stop offset="1" stop-color="#5b4fd8"/></linearGradient>' +
   '<filter id="hhSh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="16" stdDeviation="15" flood-color="#6a9bd6" flood-opacity=".34"/></filter>' +
   '<filter id="hhShS" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="#6a9bd6" flood-opacity=".3"/></filter>' +
  '</defs>' +
  // ring + moving highlight
  '<g class="e" style="--s0:.7;--d:0s"><circle class="ring" cx="500" cy="430" r="345" fill="none" stroke="#9ec3ec" stroke-width="3.5"/></g>' +
  '<g class="spin"><circle cx="500" cy="430" r="345" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="5" stroke-linecap="round" stroke-dasharray="150 2020"/></g>' +
  // discs
  '<g class="e" style="--s0:.5;--d:.1s"><circle cx="500" cy="430" r="268" fill="url(#hhDisc)" opacity=".92"/></g>' +
  // centre bubble
  '<g class="e" style="--s0:.4;--d:.2s"><g transform="translate(-17 -42)"><g class="pulse"><path filter="url(#hhSh)" fill="url(#hhBub)" d="M430 335H600C665 335 690 375 690 430V520C690 575 655 610 600 610H480L380 665L410 600C365 590 345 555 345 515V430C345 375 375 335 430 335Z"/>' +
   '<circle class="dot" cx="447" cy="472" r="17" fill="#5e82ad"/><circle class="dot" cx="517" cy="472" r="17" fill="#5e82ad"/><circle class="dot" cx="587" cy="472" r="17" fill="#5e82ad"/></g></g></g>' +
  // tile: phone (top-left)
  '<g class="e" style="--dx:250px;--dy:215px;--d:.35s"><g class="fl f1"><g transform="translate(250 215) rotate(-8)">' +
   '<rect x="-118" y="-118" width="236" height="236" rx="64" fill="url(#hhTile)" filter="url(#hhSh)"/><rect x="-117" y="-117" width="234" height="234" rx="63" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="2"/>' +
   '<path d="' + CALL + '" transform="translate(-58 -54) scale(4.8)" fill="#4a87d2"/>' +
   '<path class="wave" d="M18 -52a30 30 0 0 1 26 26" fill="none" stroke="#4a87d2" stroke-width="11" stroke-linecap="round"/>' +
   '<path class="wave w2" d="M22 -22a13 13 0 0 1 11 11" fill="none" stroke="#4a87d2" stroke-width="11" stroke-linecap="round"/>' +
  '</g></g></g>' +
  // tile: whatsapp (top-right)
  '<g class="e" style="--dx:-290px;--dy:100px;--d:.5s"><g class="fl f2"><g transform="translate(790 330) rotate(6)">' +
   '<rect x="-118" y="-118" width="236" height="236" rx="64" fill="url(#hhTile)" filter="url(#hhSh)"/><rect x="-117" y="-117" width="234" height="234" rx="63" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="2"/>' +
   '<path d="M-64 56L-96 96L-44 82Z" fill="#fff"/><circle r="82" fill="#fff"/><circle r="68" fill="url(#hhWa)"/>' +
   '<path d="' + CALL + '" transform="translate(-40 -40) scale(3.35)" fill="#fff"/>' +
  '</g></g></g>' +
  // tile: globe (bottom-left)
  '<g class="e" style="--dx:270px;--dy:-240px;--d:.65s"><g class="fl f3"><g transform="translate(230 670) rotate(8)">' +
   '<rect x="-118" y="-118" width="236" height="236" rx="64" fill="url(#hhTile)" filter="url(#hhSh)"/><rect x="-117" y="-117" width="234" height="234" rx="63" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="2"/>' +
   '<g fill="none" stroke="#5b7ba8" stroke-width="12" stroke-linecap="round"><circle r="78"/><ellipse class="mer" rx="36" ry="78"/><path d="M-78 0H78M-68 -38Q0 -16 68 -38M-68 38Q0 16 68 38"/></g>' +
  '</g></g></g>' +
  // tile: socials (bottom-right)
  '<g class="e" style="--dx:-270px;--dy:-260px;--d:.8s"><g class="fl f4"><g transform="translate(775 690) rotate(-12)">' +
   '<rect x="-118" y="-118" width="236" height="236" rx="64" fill="url(#hhTile)" filter="url(#hhSh)"/><rect x="-117" y="-117" width="234" height="234" rx="63" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="2"/>' +
   '<g filter="url(#hhShS)"><rect x="-42" y="-92" width="84" height="84" rx="22" fill="url(#hhIg)" transform="translate(0 2)"/>' +
   '<rect x="-24" y="-72" width="48" height="48" rx="14" fill="none" stroke="#fff" stroke-width="7" transform="translate(0 2)"/><circle cx="0" cy="-46" r="11" fill="none" stroke="#fff" stroke-width="7"/><circle cx="17" cy="-64" r="3.6" fill="#fff"/>' +
   '<rect x="-84" y="8" width="84" height="60" rx="15" fill="#e5342b"/><path d="M-52 22L-30 38L-52 54Z" fill="#fff"/>' +
   '<rect x="12" y="-2" width="72" height="72" rx="12" fill="#1f6fb5"/><text x="48" y="54" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="44" fill="#fff">in</text></g>' +
  '</g></g></g>' +
  '</svg>';

  var TILE2 = '<rect x="-110" y="-110" width="220" height="220" rx="60" fill="url(#hhTile)" filter="url(#hhSh)"/><rect x="-109" y="-109" width="218" height="218" rx="59" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="2"/>';
  var SVG2 =
  '<svg viewBox="0 -4 1000 900" preserveAspectRatio="xMidYMid meet" xmlns="' + NS + '">' +
  '<defs>' +
   '<linearGradient id="hhTile" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fcfeff"/><stop offset="1" stop-color="#d7e6fa"/></linearGradient>' +
   '<linearGradient id="hhDisc2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe4fc"/><stop offset="1" stop-color="#84b6ee"/></linearGradient>' +
   '<linearGradient id="hhPage" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbfdff"/><stop offset="1" stop-color="#dbe9fb"/></linearGradient>' +
   '<linearGradient id="hhBlue" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6aa6ea"/><stop offset="1" stop-color="#3c78cf"/></linearGradient>' +
   '<filter id="hhSh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="16" stdDeviation="15" flood-color="#6a9bd6" flood-opacity=".34"/></filter>' +
   '<filter id="hhShS" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="#6a9bd6" flood-opacity=".3"/></filter>' +
  '</defs>' +
  '<g class="e" style="--s0:.7;--d:0s"><circle class="ring" cx="500" cy="430" r="345" fill="none" stroke="#9ec3ec" stroke-width="3.5"/></g>' +
  '<g class="spin"><circle cx="500" cy="430" r="345" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="5" stroke-linecap="round" stroke-dasharray="150 2020"/></g>' +
  '<g class="e" style="--s0:.5;--d:.08s"><circle cx="500" cy="430" r="272" fill="url(#hhDisc2)" opacity=".9"/></g>' +
  // centre: stacked documents + checklist + magnifier
  '<g class="e" style="--s0:.4;--d:.2s"><g class="pulse"><g transform="translate(500 395)">' +
   '<rect x="-190" y="-150" width="250" height="330" rx="26" fill="#e3effc" transform="rotate(-5 -60 20)" filter="url(#hhShS)"/>' +
   '<rect x="-160" y="-170" width="260" height="345" rx="26" fill="#edf5fe" transform="rotate(-2.5 -30 0)" filter="url(#hhShS)"/>' +
   '<g filter="url(#hhSh)"><path d="M-120 -182H70L146 -106V150C146 168 132 182 114 182H-120C-138 182 -152 168 -152 150V-150C-152 -168 -138 -182 -120 -182Z" fill="url(#hhPage)"/></g>' +
   '<path d="M70 -182L146 -106H100C82 -106 70 -118 70 -136Z" fill="url(#hhBlue)"/>' +
   '<rect x="-96" y="-124" width="150" height="16" rx="8" fill="#7fb0ec"/><rect x="-106" y="-84" width="190" height="16" rx="8" fill="#9bc2f2"/>' +
   '<g><rect x="-108" y="-32" width="38" height="38" rx="9" fill="url(#hhBlue)"/><path class="tick" d="M-98 -13l8 8 14-17" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<rect x="-52" y="-24" width="120" height="12" rx="6" fill="#9bc2f2"/><rect x="-52" y="-2" width="86" height="12" rx="6" fill="#b6d3f6"/></g>' +
   '<g><rect x="-116" y="32" width="38" height="38" rx="9" fill="url(#hhBlue)"/><path class="tick t2" d="M-106 51l8 8 14-17" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<rect x="-60" y="40" width="120" height="12" rx="6" fill="#9bc2f2"/><rect x="-60" y="62" width="86" height="12" rx="6" fill="#b6d3f6"/></g>' +
   '<g><rect x="-124" y="96" width="38" height="38" rx="9" fill="url(#hhBlue)"/><path class="tick t3" d="M-114 115l8 8 14-17" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<rect x="-68" y="104" width="120" height="12" rx="6" fill="#9bc2f2"/><rect x="-68" y="126" width="86" height="12" rx="6" fill="#b6d3f6"/></g>' +
   '<g class="scan"><g filter="url(#hhShS)"><circle cx="70" cy="62" r="70" fill="#fff" fill-opacity=".4" stroke="url(#hhBlue)" stroke-width="17"/>' +
    '<path d="M120 112L190 190" stroke="url(#hhBlue)" stroke-width="24" stroke-linecap="round"/></g></g>' +
  '</g></g></g>' +
  // tile: DOC (top-left)
  '<g class="e" style="--dx:245px;--dy:225px;--d:.35s"><g class="fl f1"><g transform="translate(255 205) rotate(-10)">' + TILE2 +
   '<path d="M-52 -76H22L56 -42V50C56 58 50 64 42 64H-52C-60 64 -66 58 -66 50V-62C-66 -70 -60 -76 -52 -76Z" fill="url(#hhBlue)"/><path d="M22 -76L56 -42H34C27 -42 22 -47 22 -54Z" fill="#9cc4f4"/>' +
   '<rect x="-48" y="-52" width="52" height="9" rx="4.5" fill="#fff" fill-opacity=".85"/><rect x="-48" y="-32" width="78" height="9" rx="4.5" fill="#fff" fill-opacity=".85"/><rect x="-48" y="-12" width="68" height="9" rx="4.5" fill="#fff" fill-opacity=".85"/>' +
   '<rect x="-70" y="22" width="128" height="46" rx="10" fill="#3c78cf"/><text x="-6" y="56" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="800" font-size="31" fill="#fff" letter-spacing="1">DOC</text>' +
  '</g></g></g>' +
  // tile: user + history (top-right)
  '<g class="e" style="--dx:-330px;--dy:195px;--d:.5s"><g class="fl f2"><g transform="translate(830 235) rotate(8)">' + TILE2 +
   '<circle cx="-12" cy="-44" r="25" fill="url(#hhBlue)"/><path d="M-70 28C-70 -2 -52 -14 -12 -14S46 -2 46 28V30H-70Z" fill="url(#hhBlue)"/>' +
   '<g><circle cx="40" cy="30" r="36" fill="#f4f9ff" stroke="#3c78cf" stroke-width="9"/><path d="M4 12L4 32L22 30" fill="none" stroke="#3c78cf" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>' +
   '<g class="hand"><circle cx="40" cy="30" r="24" fill="none"/><path d="M40 30V10M40 30L54 36" stroke="#3c78cf" stroke-width="8" stroke-linecap="round"/></g></g>' +
  '</g></g></g>' +
  // tile: database (left)
  '<g class="e" style="--dx:310px;--dy:-115px;--d:.65s"><g class="fl f3"><g transform="translate(190 555) rotate(-4)">' + TILE2 +
   '<g fill="url(#hhBlue)"><g class="lay"><path d="M-56 22V42C-56 56 -32 66 0 66S56 56 56 42V22Z"/><ellipse cx="0" cy="22" rx="56" ry="20" fill="#6ca8ec"/></g>' +
   '<g class="lay l2"><path d="M-56 -14V6C-56 20 -32 30 0 30S56 20 56 6V-14Z"/><ellipse cx="0" cy="-14" rx="56" ry="20" fill="#6ca8ec"/></g>' +
   '<g class="lay l3"><path d="M-56 -50V-30C-56 -16 -32 -6 0 -6S56 -16 56 -30V-50Z"/><ellipse cx="0" cy="-50" rx="56" ry="20" fill="#7db4f0"/></g></g>' +
  '</g></g></g>' +
  // tile: hierarchy (right)
  '<g class="e" style="--dx:-360px;--dy:-90px;--d:.8s"><g class="fl f4"><g transform="translate(860 525) rotate(6)">' + TILE2 +
   '<g stroke="#3c78cf" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M0 -20V6M-48 40V6H48V40"/></g>' +
   '<g fill="url(#hhBlue)"><rect class="nd" x="-24" y="-64" width="48" height="44" rx="10"/><rect class="nd n2" x="-72" y="32" width="48" height="44" rx="10"/><rect class="nd n3" x="24" y="32" width="48" height="44" rx="10"/></g>' +
  '</g></g></g>' +
  // tile: shield (bottom)
  '<g class="e" style="--dx:0px;--dy:-300px;--d:.95s"><g class="fl f5"><g transform="translate(500 738)">' + TILE2 +
   '<g class="shield"><path d="M0 -78L58 -56V-4C58 34 32 62 0 78C-32 62 -58 34 -58 -4V-56Z" fill="url(#hhBlue)"/>' +
   '<path class="tick t4" d="M-26 -2L-6 18L28 -22" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/></g>' +
  '</g></g></g>' +
  '</svg>';

  // ---------- illustration 3 (03 / EXECUTE)
  function bubble(cx, cy, w, h, tail) {
    var x = cx - w / 2, y = cy - h / 2, d = '';
    if (tail === 'br') d = '<path d="M' + (x + w - 70) + ' ' + (y + h - 6) + 'L' + (x + w - 34) + ' ' + (y + h + 24) + 'L' + (x + w - 26) + ' ' + (y + h - 6) + 'Z"/>';
    if (tail === 'bl') d = '<path d="M' + (x + 26) + ' ' + (y + h - 6) + 'L' + (x + 34) + ' ' + (y + h + 24) + 'L' + (x + 70) + ' ' + (y + h - 6) + 'Z"/>';
    if (tail === 'tr') d = '<path d="M' + (x + w - 80) + ' ' + (y + 6) + 'L' + (x + w - 44) + ' ' + (y - 24) + 'L' + (x + w - 36) + ' ' + (y + 6) + 'Z"/>';
    return '<g fill="url(#hhCard)" filter="url(#hhSh3)"><rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="30"/>' + d + '</g>' +
           '<rect x="' + (x + 1) + '" y="' + (y + 1) + '" width="' + (w - 2) + '" height="' + (h - 2) + '" rx="29" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="2"/>';
  }
  function label(x, cy, l1, l2) {
    return '<text x="' + x + '" y="' + (cy - 5) + '" font-size="21" font-weight="600" fill="#17315e">' + l1 + '</text>' +
           '<text x="' + x + '" y="' + (cy + 20) + '" font-size="21" font-weight="600" fill="#17315e">' + l2 + '</text>';
  }
  function bars() {
    var H = [14, 30, 52, 84, 116, 76, 50, 34, 20], s = '', i, x;
    for (i = 0; i < H.length; i++) {
      x = 300 + i * 10;
      s += '<rect class="eq" style="animation-delay:' + (i * 0.11).toFixed(2) + 's" x="' + x + '" y="' + (263 - H[i] / 2) + '" width="4.6" height="' + H[i] + '" rx="2.3" fill="url(#hhEq)"/>';
      x = 700 - i * 10 - 4.6;
      s += '<rect class="eq" style="animation-delay:' + (i * 0.11 + 0.05).toFixed(2) + 's" x="' + x + '" y="' + (263 - H[i] / 2) + '" width="4.6" height="' + H[i] + '" rx="2.3" fill="url(#hhEq)"/>';
    }
    var C = [10, 22, 38, 22, 10];
    for (i = 0; i < C.length; i++) {
      s += '<rect class="eq eqc" style="animation-delay:' + (i * 0.09).toFixed(2) + 's" x="' + (420 + i * 8) + '" y="' + (263 - C[i] / 2) + '" width="3.6" height="' + C[i] + '" rx="1.8" fill="#bfe0ff"/>';
      s += '<rect class="eq eqc" style="animation-delay:' + (i * 0.09 + 0.2).toFixed(2) + 's" x="' + (546 + i * 8) + '" y="' + (263 - C[i] / 2) + '" width="3.6" height="' + C[i] + '" rx="1.8" fill="#bfe0ff"/>';
    }
    return s;
  }
  var SVG3 =
  '<svg viewBox="0 0 1000 563" preserveAspectRatio="xMidYMid meet" xmlns="' + NS + '">' +
  '<defs>' +
   '<linearGradient id="hhCard" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fdfeff"/><stop offset="1" stop-color="#e0ecfc"/></linearGradient>' +
   '<radialGradient id="hhOrb" cx=".35" cy=".28" r=".85"><stop offset="0" stop-color="#d6e7ff"/><stop offset=".38" stop-color="#6fa3f4"/><stop offset=".72" stop-color="#2d5ccf"/><stop offset="1" stop-color="#6d63e0"/></radialGradient>' +
   '<radialGradient id="hhGlow" cx=".5" cy=".5" r=".5"><stop offset=".55" stop-color="#cfe2ff" stop-opacity=".9"/><stop offset="1" stop-color="#cfe2ff" stop-opacity="0"/></radialGradient>' +
   '<linearGradient id="hhPlat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe2ff"/><stop offset="1" stop-color="#7ea8ef"/></linearGradient>' +
   '<linearGradient id="hhEq" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe6ff"/><stop offset=".5" stop-color="#5aa8ff"/><stop offset="1" stop-color="#cfe6ff"/></linearGradient>' +
   '<linearGradient id="hhMic" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#c3d8ff"/></linearGradient>' +
   '<filter id="hhSh3" x="-25%" y="-35%" width="150%" height="190%"><feDropShadow dx="0" dy="12" stdDeviation="11" flood-color="#6a9bd6" flood-opacity=".3"/></filter>' +
  '</defs>' +
  // soft background waves
  '<g class="drift" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.6"><path d="M-20 360C80 380 160 440 260 470"/><path d="M-20 378C90 398 170 458 270 488"/><path d="M-20 396C100 416 180 476 280 506"/>' +
   '<path d="M1020 420C930 400 860 360 770 340"/><path d="M1020 440C930 420 860 380 780 360"/><path d="M1020 460C930 440 860 400 790 380"/></g>' +
  // big ring
  '<g class="e" style="--s0:.7;--d:0s"><circle class="ring" cx="500" cy="263" r="225" fill="none" stroke="#fff" stroke-opacity=".95" stroke-width="3" pathLength="2170"/></g>' +
  '<g class="spin3"><circle cx="500" cy="263" r="225" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-dasharray="120 1300"/></g>' +
  // platform
  '<g class="e" style="--s0:.5;--d:.05s"><ellipse class="ripple" cx="500" cy="418" rx="240" ry="40" fill="none" stroke="#fff" stroke-width="4"/>' +
   '<ellipse cx="500" cy="400" rx="215" ry="46" fill="url(#hhPlat)"/><ellipse cx="500" cy="388" rx="178" ry="27" fill="#fff" fill-opacity=".35" stroke="#fff" stroke-opacity=".9" stroke-width="3"/></g>' +
  // waveform
  '<g class="e" style="--s0:.2;--d:.3s">' + bars() + '</g>' +
  // orb + mic
  '<g class="e" style="--s0:.3;--d:.1s"><g class="orb"><circle cx="500" cy="263" r="150" fill="url(#hhGlow)"/>' +
   '<circle cx="500" cy="263" r="116" fill="url(#hhOrb)"/><ellipse cx="462" cy="205" rx="62" ry="36" fill="#fff" fill-opacity=".28" transform="rotate(-24 462 205)"/>' +
   '<circle cx="500" cy="263" r="116" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="3.5"/>' +
   '<g transform="translate(500 258)"><g class="mic"><rect x="-20" y="-52" width="40" height="66" rx="20" fill="url(#hhMic)"/><path d="M-34 -4C-34 38 34 38 34 -4" fill="none" stroke="#dbe8ff" stroke-width="7" stroke-linecap="round"/><path d="M0 34V54M-22 56H22" stroke="#dbe8ff" stroke-width="7" stroke-linecap="round"/></g></g>' +
  '</g></g>' +
  // card 1: book appointments
  '<g class="e" style="--dx:218px;--dy:123px;--d:.45s"><g class="fl f1">' + bubble(282, 140, 292, 96, 'br') +
   '<g transform="translate(212 140)"><rect x="-32" y="-26" width="64" height="58" rx="11" fill="none" stroke="#2b5fcf" stroke-width="6.5"/><path d="M-32 -8H32" stroke="#2b5fcf" stroke-width="6.5"/>' +
   '<path d="M-14 -36V-20M14 -36V-20" stroke="#2b5fcf" stroke-width="6.5" stroke-linecap="round"/><g fill="#2b5fcf"><rect x="-20" y="2" width="11" height="9" rx="2"/><rect x="-2" y="2" width="11" height="9" rx="2"/><rect x="-20" y="17" width="11" height="9" rx="2"/><rect x="-2" y="17" width="11" height="9" rx="2"/></g></g>' +
   label(258, 140, 'Book', 'Appointments') +
   '<g transform="translate(404 148)"><g class="chk"><circle r="17" fill="#2b5fcf"/><path d="M-8 0L-2 6L9 -7" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></g></g>' +
  '</g></g>' +
  // card 2: follow up
  '<g class="e" style="--dx:-226px;--dy:123px;--d:.6s"><g class="fl f2">' + bubble(726, 140, 255, 96, 'bl') +
   '<g transform="translate(656 140)"><g class="rot"><g fill="none" stroke="#2b5fcf" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M-26 0A26 26 0 0 1 14 -22"/><path d="M26 0A26 26 0 0 1 -14 22"/></g>' +
   '<path d="M20 -34L20 -14L2 -20Z" fill="#2b5fcf"/><path d="M-20 34L-20 14L-2 20Z" fill="#2b5fcf"/></g></g>' +
   label(700, 140, 'Follow Up', 'Automatically') +
  '</g></g>' +
  // card 3: retrieve status
  '<g class="e" style="--dx:310px;--dy:-42px;--d:.75s"><g class="fl f3">' + bubble(190, 305, 215, 96, '') +
   '<g transform="translate(125 305)"><g fill="#2b5fcf"><rect class="gb" x="-40" y="4" width="13" height="24" rx="2"/><rect class="gb g2" x="-20" y="-12" width="13" height="40" rx="2"/><rect class="gb g3" x="0" y="-30" width="13" height="58" rx="2"/></g>' +
   '<path d="M-52 34H-34" stroke="#2b5fcf" stroke-width="5" stroke-linecap="round"/>' +
   '<g class="mag"><circle cx="8" cy="16" r="18" fill="#fff" fill-opacity=".7" stroke="#2b5fcf" stroke-width="6.5"/><path d="M21 30L36 45" stroke="#2b5fcf" stroke-width="8" stroke-linecap="round"/></g></g>' +
   label(172, 305, 'Retrieve', 'Status') +
  '</g></g>' +
  // card 4: update records
  '<g class="e" style="--dx:-305px;--dy:-42px;--d:.9s"><g class="fl f4">' + bubble(805, 305, 310, 96, '') +
   '<g transform="translate(722 305)"><g fill="#2b5fcf"><path d="M-30 -2V12C-30 22 -16 28 0 28S30 22 30 12V-2Z"/><path d="M-30 -22V-10C-30 0 -16 6 0 6S30 0 30 -10V-22Z"/><ellipse cx="0" cy="-24" rx="30" ry="11" fill="#5a8eea"/></g>' +
   '<path d="M-30 -6C-16 2 16 2 30 -6M-30 14C-16 22 16 22 30 14" fill="none" stroke="#fff" stroke-width="3"/>' +
   '<g transform="translate(24 20) rotate(40)"><g class="pen"><rect x="-6" y="-26" width="12" height="38" rx="2" fill="#2b5fcf" stroke="#fff" stroke-width="3"/><path d="M-6 12H6L0 24Z" fill="#2b5fcf" stroke="#fff" stroke-width="2"/></g></g></g>' +
   label(772, 305, 'Update', 'Permitted Records') +
  '</g></g>' +
  // card 5: human approval
  '<g class="e" style="--dx:0px;--dy:-199px;--d:1.05s"><g class="fl f5">' + bubble(500, 462, 280, 96, 'tr') +
   '<g transform="translate(418 462)"><circle cx="-4" cy="-18" r="14" fill="#2b5fcf"/><path d="M-34 32C-34 6 -22 -2 -4 -2S16 6 16 32Z" fill="#2b5fcf"/>' +
   '<g transform="translate(20 22)"><g class="chk"><circle r="18" fill="#2b5fcf" stroke="#fff" stroke-width="4"/><path d="M-8 1L-2 7L9 -7" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></g></g></g>' +
   label(470, 462, 'Request', 'Human Approval') +
  '</g></g>' +
  '</svg>';

  // ---------- illustration 4 (04 / IMPROVE)
  function label1(x, cy, s) { return '<text x="' + x + '" y="' + (cy + 8) + '" font-size="22" font-weight="600" fill="#17315e">' + s + '</text>'; }
  function wbars(x0, n, dir, cy, cls) {
    var H = [8, 16, 26, 16, 8, 14], s = '', i;
    for (i = 0; i < n; i++) s += '<rect class="eq ' + (cls || '') + '" style="animation-delay:' + (i * 0.12).toFixed(2) + 's" x="' + (x0 + dir * i * 8) + '" y="' + (cy - H[i % 6] / 2) + '" width="3" height="' + H[i % 6] + '" rx="1.5" fill="#5b94ee"/>';
    return s;
  }
  var SVG4 =
  '<svg viewBox="0 0 1000 563" preserveAspectRatio="xMidYMid meet" xmlns="' + NS + '">' +
  '<defs>' +
   '<linearGradient id="hhCard" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fdfeff"/><stop offset="1" stop-color="#e0ecfc"/></linearGradient>' +
   '<linearGradient id="hhBlue" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6aa6ea"/><stop offset="1" stop-color="#3c78cf"/></linearGradient>' +
   '<linearGradient id="hhFrame" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6c95ea"/><stop offset="1" stop-color="#3d67cc"/></linearGradient>' +
   '<linearGradient id="hhBase" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8dcfb"/><stop offset="1" stop-color="#86aaf0"/></linearGradient>' +
   '<radialGradient id="hhOrb4" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="#8fb8ff"/><stop offset=".55" stop-color="#3f6fdc"/><stop offset="1" stop-color="#2a54c4"/></radialGradient>' +
   '<filter id="hhSh3" x="-25%" y="-35%" width="150%" height="190%"><feDropShadow dx="0" dy="12" stdDeviation="11" flood-color="#6a9bd6" flood-opacity=".3"/></filter>' +
  '</defs>' +
  // background waves
  '<g class="drift"><path d="M-20 420C120 400 230 440 330 520V580H-20Z" fill="#fff" fill-opacity=".45"/><path d="M1020 440C900 410 800 440 690 520V580H1020Z" fill="#fff" fill-opacity=".45"/></g>' +
  // rings
  '<g class="e" style="--s0:.7;--d:0s"><circle class="ring" cx="500" cy="257" r="222" fill="none" stroke="#fff" stroke-opacity=".95" stroke-width="3" pathLength="2170"/><circle cx="500" cy="270" r="172" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2.5"/></g>' +
  '<g class="spin4"><circle cx="500" cy="257" r="222" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-dasharray="120 1280"/></g>' +
  '<g class="e" style="--s0:.5;--d:.05s"><ellipse class="ripple" cx="500" cy="410" rx="246" ry="36" fill="none" stroke="#fff" stroke-width="4"/><ellipse cx="500" cy="410" rx="246" ry="36" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="3"/></g>' +
  // laptop
  '<g class="e" style="--s0:.55;--d:.1s"><g class="lap">' +
   '<g filter="url(#hhSh3)"><rect x="317" y="168" width="366" height="216" rx="16" fill="url(#hhFrame)"/><path d="M287 386H713L705 404Q700 412 690 412H310Q300 412 295 404Z" fill="url(#hhBase)"/></g>' +
   '<rect x="470" y="386" width="60" height="5" rx="2.5" fill="#7fa5ee"/>' +
   '<rect x="329" y="180" width="342" height="192" rx="8" fill="#f1f6ff"/><rect x="329" y="180" width="52" height="192" rx="8" fill="#7ba2ec"/><rect x="368" y="180" width="13" height="192" fill="#7ba2ec"/>' +
   '<g fill="#fff">' + wbars(341, 5, 1, 202, '') + '</g>' +
   '<g fill="#fff"><circle cx="344" cy="236" r="3.5"/><rect x="352" y="233" width="22" height="6" rx="3" opacity=".85"/><circle cx="344" cy="258" r="3.5"/><rect x="352" y="255" width="22" height="6" rx="3" opacity=".85"/><circle cx="344" cy="280" r="3.5"/><rect x="352" y="277" width="22" height="6" rx="3" opacity=".85"/></g>' +
   '<rect x="392" y="192" width="270" height="64" rx="10" fill="#fff" fill-opacity=".85" stroke="#e1ecfc"/>' +
   '<g transform="translate(527 224)"><g class="mic"><rect x="-8" y="-18" width="16" height="26" rx="8" fill="#3c78cf"/><path d="M-15 -2C-15 14 15 14 15 -2M0 12V20M-9 21H9" fill="none" stroke="#3c78cf" stroke-width="3.5" stroke-linecap="round"/></g></g>' +
   wbars(455, 6, 1, 224, '').replace(/x="(\d+)"/g, function (m, a) { return 'x="' + (parseInt(a, 10)) + '"'; }) + wbars(600, 6, -1, 224, '') +
   '<rect x="392" y="266" width="160" height="92" rx="10" fill="#fff" fill-opacity=".85" stroke="#e1ecfc"/>' +
   '<g fill="url(#hhBlue)"><rect class="gb" x="406" y="328" width="14" height="18" rx="2.5"/><rect class="gb g2" x="430" y="318" width="14" height="28" rx="2.5"/><rect class="gb g3" x="454" y="310" width="14" height="36" rx="2.5"/><rect class="gb g2" x="478" y="298" width="14" height="48" rx="2.5"/><rect class="gb" x="502" y="284" width="14" height="62" rx="2.5"/></g>' +
   '<path class="ldraw" d="M413 322L437 308L461 302L485 290L509 274L528 266" fill="none" stroke="#2b5fcf" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M522 262L534 264L526 274Z" fill="#2b5fcf"/>' +
   '<g fill="#2b5fcf"><circle cx="413" cy="322" r="3.6"/><circle cx="437" cy="308" r="3.6"/><circle cx="461" cy="302" r="3.6"/><circle cx="485" cy="290" r="3.6"/></g>' +
   '<rect x="562" y="266" width="100" height="92" rx="10" fill="#fff" fill-opacity=".85" stroke="#e1ecfc"/>' +
   '<g class="rot"><circle cx="596" cy="293" r="16" fill="none" stroke="#c6dcfb" stroke-width="9"/><circle cx="596" cy="293" r="16" fill="none" stroke="#4f86ea" stroke-width="9" stroke-dasharray="60 41" stroke-linecap="round"/></g>' +
   '<g><rect x="572" y="318" width="13" height="13" rx="3" fill="#4cc38a"/><path class="tick" d="M575 325l3 3 5-6" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><rect x="592" y="321" width="52" height="5" rx="2.5" fill="#a9c9f7"/><rect x="592" y="328" width="38" height="4" rx="2" fill="#c8dcfa"/>' +
   '<rect x="572" y="338" width="13" height="13" rx="3" fill="#4cc38a"/><path class="tick t2" d="M575 345l3 3 5-6" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><rect x="592" y="341" width="52" height="5" rx="2.5" fill="#a9c9f7"/><rect x="592" y="348" width="38" height="4" rx="2" fill="#c8dcfa"/></g>' +
  '</g></g>' +
  // floating analytics orb
  '<g class="e" style="--dx:-110px;--dy:80px;--s0:.2;--d:.85s"><g class="fl f2"><g transform="translate(612 175)">' +
   '<circle r="62" fill="#fff" fill-opacity=".55"/><circle r="54" fill="url(#hhOrb4)" filter="url(#hhSh3)"/><circle r="54" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="3"/>' +
   '<g fill="#fff"><rect class="gb" x="-24" y="2" width="14" height="22" rx="2.5"/><rect class="gb g2" x="-6" y="-8" width="14" height="32" rx="2.5"/><rect class="gb g3" x="12" y="-20" width="14" height="44" rx="2.5"/></g>' +
   '<path d="M-26 -6L-8 -22L4 -14L22 -34" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 -36L26 -37L24 -23Z" fill="#fff"/>' +
  '</g></g></g>' +
  // card 1: review transcripts
  '<g class="e" style="--dx:285px;--dy:107px;--d:.45s"><g class="fl f1">' + bubble(215, 150, 245, 96, '') +
   '<g transform="translate(147 150)"><path d="M-26 -22H26C30 -22 32 -20 32 -16V12C32 16 30 18 26 18H-6L-20 30V18H-26C-30 18 -32 16 -32 12V-16C-32 -20 -30 -22 -26 -22Z" fill="url(#hhBlue)"/>' +
   '<g fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round"><path class="ty" d="M-8 -9H22"/><path class="ty t2" d="M-8 3H18"/></g><path d="M-21 -11v6M-15 -11v6" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/></g>' +
   label(197, 150, 'Review', 'Transcripts') +
  '</g></g>' +
  // card 2: tool actions
  '<g class="e" style="--dx:324px;--dy:-47px;--d:.6s"><g class="fl f3">' + bubble(176, 304, 215, 96, '') +
   '<g transform="translate(125 304)"><g class="ly l3"><path d="M0 4L30 19L0 34L-30 19Z" fill="#3c78cf"/></g><g class="ly l2"><path d="M0 -6L30 9L0 24L-30 9Z" fill="#5a92ea" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></g><g class="ly l1"><path d="M0 -18L30 -3L0 12L-30 -3Z" fill="#8fb8f6" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></g></g>' +
   label(172, 304, 'Tool', 'Actions') +
  '</g></g>' +
  // card 3: handoffs
  '<g class="e" style="--dx:-300px;--dy:107px;--d:.75s"><g class="fl f4">' + bubble(800, 150, 225, 96, '') +
   '<g transform="translate(745 150)"><g class="usr"><circle cx="-18" cy="-12" r="9" fill="#2b5fcf"/><path d="M-34 14C-34 -2 -28 -2 -18 -2S-2 -2 -2 14Z" fill="#2b5fcf"/></g>' +
   '<g class="usr u2"><circle cx="20" cy="-18" r="9" fill="#2b5fcf"/><path d="M4 8C4 -8 10 -8 20 -8S36 -8 36 8Z" fill="#2b5fcf"/></g>' +
   '<path class="flow" d="M-14 24C-6 36 10 36 20 20" fill="none" stroke="#2b5fcf" stroke-width="4" stroke-linecap="round" stroke-dasharray="6 6"/><path d="M14 14L24 18L16 27Z" fill="#2b5fcf"/></g>' +
   label1(792, 150, 'Handoffs') +
  '</g></g>' +
  // card 4: evaluation results
  '<g class="e" style="--dx:-326px;--dy:-47px;--d:.9s"><g class="fl f5">' + bubble(826, 304, 235, 96, '') +
   '<g transform="translate(765 304)"><g fill="url(#hhBlue)"><rect class="gb" x="-32" y="8" width="15" height="22" rx="2.5"/><rect class="gb g2" x="-12" y="-6" width="15" height="36" rx="2.5"/><rect class="gb g3" x="8" y="-20" width="15" height="50" rx="2.5"/></g>' +
   '<path class="star" d="M16 -52L20 -43L30 -42L23 -35L25 -25L16 -30L7 -25L9 -35L2 -42L12 -43Z" fill="#2b5fcf"/></g>' +
   label(808, 304, 'Evaluation', 'Results') +
  '</g></g>' +
  // card 5: completed business tasks
  '<g class="e" style="--dx:0px;--dy:-199px;--d:1.05s"><g class="fl f1">' + bubble(500, 456, 300, 96, '') +
   '<g transform="translate(410 456)"><circle class="pr" r="30" fill="#2b5fcf" fill-opacity=".25"/><circle r="30" fill="url(#hhBlue)"/><path class="tick" d="M-13 0L-4 10L14 -10" fill="none" stroke="#fff" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/></g>' +
   label(455, 456, 'Completed', 'Business Tasks') +
  '</g></g>' +
  '</svg>';

  var tries = 0;
  function build(sec) {
    var card = sec.querySelector('[class*="min-h-[670px]"]');
    var tabs = sec.querySelector('[data-slot="tabs"]');
    if (!card || !tabs || card.querySelector('.hh-it')) return;
    var visible = false;
    function make(svg, idx) {
      var box = document.createElement('div'); box.className = 'hh-it'; box.setAttribute('aria-hidden', 'true');
      box.innerHTML = svg;           // static, trusted markup defined above
      card.appendChild(box);
      var active = false, timer = 0;
      function readActive() { var items = tabs.querySelectorAll('.accordion__item'); var t = items[idx] && items[idx].querySelector('[data-slot="accordion-trigger"]'); return !!t && t.getAttribute('aria-expanded') === 'true'; }
      function apply() {
        var on = active && visible; clearTimeout(timer);
        if (on) { box.classList.add('hh-on'); requestAnimationFrame(function () { requestAnimationFrame(function () { box.classList.add('hh-in'); }); }); }
        else { box.classList.remove('hh-in'); timer = setTimeout(function () { box.classList.remove('hh-on'); }, 450); }
      }
      return { check: function () { var a = readActive(); if (a !== active) { active = a; apply(); } }, apply: apply, init: function () { active = readActive(); } };
    }
    var ills = [make(SVG, 0), make(SVG2, 1), make(SVG3, 2), make(SVG4, 3)];
    ills.forEach(function (i) { i.init(); });
    new MutationObserver(function () { ills.forEach(function (i) { i.check(); }); }).observe(tabs, { subtree: true, attributes: true, attributeFilter: ['aria-expanded', 'data-expanded'] });
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting !== visible) { visible = e.isIntersecting; ills.forEach(function (i) { i.apply(); }); } }); }, { threshold: 0.35 }).observe(card);
    } else { visible = true; ills.forEach(function (i) { i.apply(); }); }
  }
  function poll() {
    var sec = document.querySelector('section[data-track-view="use_cases"]');
    if (sec) {
      var hydrated = Object.keys(sec).some(function (k) { return k.indexOf('__react') === 0; });
      if (hydrated || tries > 60) return build(sec);
    }
    if (++tries < 200) setTimeout(poll, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll); else poll();
})();
