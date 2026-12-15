function print(background: string, shapes: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600">
  <defs><filter id="paper"><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="3" stitchTiles="stitch"/></filter></defs>
  <rect width="800" height="600" fill="${background}"/>
  ${shapes}
  <rect width="100%" height="100%" filter="url(#paper)" opacity=".1"/>
  </svg>`
}

export const prints: [string, string, string][] = [
  [
    'Atrium.svg',
    'image/svg+xml',
    print(
      '#f1c38b',
      `
    <path d="M0 0h800L0 460z" fill="#f9dbad"/>
    <path d="M70 600V320a107 107 0 0 1 214 0v280m52 0V190a164 164 0 0 1 328 0v410" fill="#b66145"/>
    <path d="M384 600V195a140 140 0 0 1 280 0v405" fill="#81b6bb"/>
    <circle cx="588" cy="182" r="43" fill="#ffeec1"/>
    <path d="M384 364h280v236H384z" fill="#276a76"/>
    <path d="M0 518h800v82H0z" fill="#9a4330"/>
    <path d="M664 364H401l-17 12v142h-88l-102 82h200z" fill="#fce4b3"/>
    <path d="M800 329H670v44H573v46H473v50h-95v49H272v47H164v35h636z" fill="#d87e50"/>
    <path d="M664 370h136M570 416h230M472 466h328M377 516h423M272 562h528" fill="none" stroke="#ffcc88" stroke-width="6"/>`,
    ),
  ],
  [
    'Citrus study.svg',
    'image/svg+xml',
    print(
      '#f9e8c8',
      `
    <path d="M130 610Q358 486 382 -10M313 337Q630 357 615 80M213 545Q24 370 105 118" fill="none" stroke="#285f50" stroke-width="10"/>
    <path d="M371 157Q128 146 162 -18Q350 -16 371 157M358 214Q436 28 595 54Q525 226 358 214M425 317Q720 221 780 474Q573 535 425 317M171 513Q-15 503 -18 305Q176 316 171 513M194 541Q434 363 556 586Q300 665 194 541" fill="#266654"/>
    <circle cx="506" cy="302" r="133" fill="#e9612c"/><circle cx="208" cy="287" r="119" fill="#ff9f29"/>
    <path d="M440 229q60-44 118-4M135 261q12-43 59-50" fill="none" stroke="#ffe1a7" stroke-linecap="round" stroke-width="14"/>`,
    ),
  ],
  [
    'Orbital mark.svg',
    'image/svg+xml',
    print(
      '#212852',
      `
    <g transform="translate(400 300) rotate(-32)">
      <circle r="207" fill="#ff8263"/>
      <circle r="122" fill="#ffcca7"/>
      ${Array.from({ length: 9 }, (_, i) => '<ellipse fill="none" stroke="#e5e5fa" stroke-width="3" rx="' + (285 + i * 20) + '" ry="' + (65 + i * 10) + '"/>').join('')}
      <circle cx="-303" cy="28" r="26" fill="#ffcb80"/><circle cx="352" cy="-55" r="16" fill="#fed9bc"/>
    </g>`,
    ),
  ],
  [
    'Seaside.svg',
    'image/svg+xml',
    print(
      '#c3e2de',
      `
    <circle cx="216" cy="166" r="86" fill="#f9edb8"/>
    <path d="M0 214Q328 226 800 205V600H0Z" fill="#3e9eac"/>
    <path d="M0 477Q163 261 523 378T800 372V600H0" fill="#137386"/>
    <path d="M800 247L676 217 574 262 514 300 539 420 372 463 299 600H800" fill="#113b52"/>
    <path d="M612 258L624 97H670L682 252Z" fill="#fff1cb"/>
    <path d="M617 169H675L678 204H615ZM609 97L647 65L685 97Z" fill="#da644e"/>
    <path d="M31 300h170m60-31h53m28 161h125M56 507h216M474 240h24" stroke="#a4d3cd" stroke-width="8" stroke-linecap="round"/>`,
    ),
  ],
]
