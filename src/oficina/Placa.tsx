import React, { useId } from 'react';

/** Placa Mercosul (Brasil) desenhada em vetor: nítida em qualquer tamanho. */
export function Placa({ v, p }: { v?: string; p?: boolean }) {
  const t = (v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const id = useId().replace(/:/g, '');
  return (
    <svg className={`placa${p ? ' p' : ''}`} viewBox="0 0 400 132" role="img" aria-label={t ? `Placa ${t}` : 'Sem placa'}>
      <defs>
        <clipPath id={`c${id}`}><rect x="7" y="7" width="386" height="118" rx="12" /></clipPath>
        <pattern id={`m${id}`} width="34" height="30" patternUnits="userSpaceOnUse"><circle cx="8" cy="8" r="5" fill="#0b1f4a" opacity=".05" /><circle cx="25" cy="23" r="3.4" fill="#0b1f4a" opacity=".05" /></pattern>
      </defs>
      <rect x="1.5" y="1.5" width="397" height="129" rx="17" fill="#f4f5f7" stroke="#0d0f13" strokeWidth="3" />
      <g clipPath={`url(#c${id})`}>
        <rect x="7" y="7" width="386" height="118" fill="#fff" /><rect x="7" y="40" width="386" height="85" fill={`url(#m${id})`} />
        <rect x="7" y="7" width="386" height="33" fill="#0a3a9c" />
      </g>
      {/* Mercosul: estrelas e arco */}
      <g fill="#fff"><path d="M24 24q20-13 40 0" fill="none" stroke="#7fd08a" strokeWidth="2" />{[[34, 17], [44, 13], [54, 17], [44, 22]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="2" />)}<text x="44" y="35" textAnchor="middle" fontSize="9" fontWeight="700" fontFamily="Arial, sans-serif" letterSpacing=".5">MERCOSUL</text></g>
      <text x="200" y="31" textAnchor="middle" fill="#fff" fontSize="23" fontWeight="800" fontFamily="Arial, sans-serif" letterSpacing="4">BRASIL</text>
      <g transform="translate(340 12)"><rect width="40" height="24" rx="2" fill="#009b3a" stroke="#fff" strokeWidth="1.5" /><path d="M20 3 36 12 20 21 4 12Z" fill="#fedf00" /><circle cx="20" cy="12" r="5.6" fill="#002776" /><path d="M15 11q5-2 10 2" fill="none" stroke="#fff" strokeWidth="1" /></g>
      {t
        ? <text x="207" y="112" textAnchor="middle" textLength={Math.min(318, t.length * 46)} lengthAdjust="spacingAndGlyphs" fill="#111318" stroke="#111318" strokeWidth="1.2" fontSize="80" fontWeight="700" fontFamily="'DIN Condensed', Bahnschrift, 'Roboto Condensed', 'Arial Narrow', sans-serif">{t}</text>
        : <text x="200" y="94" textAnchor="middle" fill="#9aa1ac" fontSize="34" fontWeight="700" fontFamily="Arial, sans-serif" letterSpacing="5">SEM PLACA</text>}
      <text x="15" y="117" fill="#111318" fontSize="17" fontWeight="800" fontFamily="Arial, sans-serif">BR</text>
    </svg>
  );
}
