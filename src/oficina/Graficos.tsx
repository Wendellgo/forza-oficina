// Gráficos em SVG puro, sem biblioteca. Cada um reage aos dados que recebe.
import React, { useState } from 'react';

export const CORES = ['#e5313b', '#3ecf8e', '#f5a524', '#4da3ff', '#f472b6', '#2dd4bf', '#4d8dff', '#f2555a'];

export function Sparkline({ valores, cor = '#e5313b' }: { valores: number[]; cor?: string }) {
  const max = Math.max(1, ...valores);
  const pts = valores.map((v, i) => `${(i / Math.max(1, valores.length - 1)) * 100},${30 - (v / max) * 26 - 2}`).join(' ');
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="spark" aria-hidden>
      <polygon points={`0,30 ${pts} 100,30`} fill={cor} opacity=".14" />
      <polyline points={pts} fill="none" stroke={cor} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

export type Ponto = { rotulo: string; a: number; b: number };
export function AreaChart({ dados, nomeA, nomeB, formatoB }: { dados: Ponto[]; nomeA: string; nomeB: string; formatoB?: (v: number) => string }) {
  const [h, setH] = useState<number | null>(null);
  const W = 640, H = 220, pl = 34, pb = 22, pt = 8, pr = 8;
  const maxA = Math.max(4, ...dados.map((d) => d.a));
  const maxB = Math.max(1, ...dados.map((d) => d.b));
  const x = (i: number) => pl + (i / Math.max(1, dados.length - 1)) * (W - pl - pr);
  const ya = (v: number) => H - pb - (v / maxA) * (H - pb - pt);
  const yb = (v: number) => H - pb - (v / maxB) * (H - pb - pt);
  const curva = (f: (v: number) => number, k: 'a' | 'b') => dados.map((d, i) => { const px = x(i), py = f(d[k]); if (i === 0) return `M${px},${py}`; const cx = (x(i - 1) + px) / 2; return `C${cx},${f(dados[i - 1][k])} ${cx},${py} ${px},${py}`; }).join(' ');
  const area = (f: (v: number) => number, k: 'a' | 'b') => `${curva(f, k)} L${x(dados.length - 1)},${H - pb} L${x(0)},${H - pb} Z`;
  const marcas = [0, Math.floor((dados.length - 1) / 2), dados.length - 1];
  return (
    <div className="ac" onMouseLeave={() => setH(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${nomeA} e ${nomeB} ao longo do período`}
        onMouseMove={(ev) => { const r = ev.currentTarget.getBoundingClientRect(); const px = ((ev.clientX - r.left) / r.width) * W; setH(Math.max(0, Math.min(dados.length - 1, Math.round(((px - pl) / (W - pl - pr)) * (dados.length - 1))))); }}>
        <defs>
          <linearGradient id="ga" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#e5313b" stopOpacity=".35" /><stop offset="1" stopColor="#e5313b" stopOpacity="0" /></linearGradient>
          <linearGradient id="gb" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3ecf8e" stopOpacity=".3" /><stop offset="1" stopColor="#3ecf8e" stopOpacity="0" /></linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => <g key={t}><line x1={pl} x2={W - pr} y1={pt + t * (H - pb - pt)} y2={pt + t * (H - pb - pt)} stroke="var(--b1)" strokeWidth="1" /><text x={pl - 6} y={pt + t * (H - pb - pt) + 3} textAnchor="end" className="gr-t">{Math.round(maxA * (1 - t))}</text></g>)}
        <path d={area(ya, 'a')} fill="url(#ga)" /><path d={curva(ya, 'a')} fill="none" stroke="#e5313b" strokeWidth="2" />
        <path d={area(yb, 'b')} fill="url(#gb)" /><path d={curva(yb, 'b')} fill="none" stroke="#3ecf8e" strokeWidth="2" />
        {marcas.map((i) => <text key={i} x={x(i)} y={H - 5} textAnchor={i === 0 ? 'start' : i === dados.length - 1 ? 'end' : 'middle'} className="gr-t">{dados[i]?.rotulo}</text>)}
        {h !== null && <g><line x1={x(h)} x2={x(h)} y1={pt} y2={H - pb} stroke="#a0a7b5" strokeDasharray="3 3" /><circle cx={x(h)} cy={ya(dados[h].a)} r="4" fill="#e5313b" stroke="var(--s1)" strokeWidth="2" /><circle cx={x(h)} cy={yb(dados[h].b)} r="4" fill="#3ecf8e" stroke="var(--s1)" strokeWidth="2" /></g>}
      </svg>
      {h !== null && <div className="tip" style={{ left: `${(x(h) / W) * 100}%` }}><b>{dados[h].rotulo}</b><span><i style={{ background: '#e5313b' }} />{nomeA}: {dados[h].a}</span><span><i style={{ background: '#3ecf8e' }} />{nomeB}: {formatoB ? formatoB(dados[h].b) : dados[h].b}</span></div>}
    </div>
  );
}

export type Fatia = { nome: string; valor: number; cor: string; texto?: string; onClick?: () => void };
export function Donut({ fatias, centro, legenda }: { fatias: Fatia[]; centro: [string, string]; legenda?: boolean }) {
  const [h, setH] = useState<number | null>(null);
  const total = fatias.reduce((t, f) => t + f.valor, 0);
  const R = 42, C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <div className="dn">
      <svg viewBox="0 0 100 100" role="img" aria-label={centro[1]}>
        <circle cx="50" cy="50" r={R} fill="none" stroke="var(--s3)" strokeWidth="13" />
        {total > 0 && fatias.map((f, i) => {
          const len = (f.valor / total) * C, off = -acc; acc += len;
          return <circle key={f.nome} cx="50" cy="50" r={R} fill="none" stroke={f.cor} strokeWidth={h === i ? 16 : 13} strokeDasharray={`${Math.max(0, len - 1.2)} ${C}`} strokeDashoffset={off} transform="rotate(-90 50 50)" style={{ cursor: f.onClick ? 'pointer' : 'default', transition: 'stroke-width .12s' }} onMouseEnter={() => setH(i)} onMouseLeave={() => setH(null)} onClick={f.onClick}><title>{`${f.nome}: ${f.texto ?? f.valor}`}</title></circle>;
        })}
        <text x="50" y="49" textAnchor="middle" className="dn-v">{h !== null ? (fatias[h].texto ?? String(fatias[h].valor)) : centro[0]}</text>
        <text x="50" y="61" textAnchor="middle" className="dn-r">{h !== null ? fatias[h].nome : centro[1]}</text>
      </svg>
      {legenda !== false && (
        <ul>{fatias.map((f, i) => <li key={f.nome} onMouseEnter={() => setH(i)} onMouseLeave={() => setH(null)} onClick={f.onClick} className={f.onClick ? 'cl' : ''}><i style={{ background: f.cor }} /><span>{f.nome}</span><b>{f.texto ?? f.valor}</b><small>{total ? Math.round((f.valor / total) * 100) : 0}%</small></li>)}</ul>
      )}
    </div>
  );
}

export function Medidor({ valor, rotulo, cor, nota }: { valor: number; rotulo: string; cor: string; nota?: string }) {
  const v = Math.max(0, Math.min(100, valor)), R = 40, L = Math.PI * R;
  return (
    <div className="md">
      <svg viewBox="0 0 100 58" role="img" aria-label={`${rotulo}: ${v}%`}>
        <path d="M10,50 A40,40 0 0 1 90,50" fill="none" stroke="var(--s3)" strokeWidth="9" strokeLinecap="round" />
        <path d="M10,50 A40,40 0 0 1 90,50" fill="none" stroke={cor} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(v / 100) * L} ${L}`} style={{ transition: 'stroke-dasharray .5s' }} />
        <text x="50" y="44" textAnchor="middle" className="md-v">{v}%</text>
      </svg>
      <b>{rotulo}</b>{nota && <small>{nota}</small>}
    </div>
  );
}

export type Etapa = { chave: string; nome: string; qtd: number; valor: number; cor: string };
export function FunilGrafico({ etapas, onClick }: { etapas: Etapa[]; onClick?: (chave: string) => void }) {
  const [h, setH] = useState<number | null>(null);
  const total = etapas[0]?.qtd || 0;
  const W = 300, H = 46, G = 5;
  // Formato fixo: afunila sempre igual, para não entortar quando uma etapa tem mais que a anterior.
  const larg = (i: number) => (1 - (i * 0.6) / etapas.length) * W;
  return (
    <div className="fn">
      <svg viewBox={`0 0 ${W} ${etapas.length * (H + G)}`} role="img" aria-label="Funil de vendas">
        {etapas.map((e, i) => {
          const w1 = larg(i), w2 = larg(i + 1), y = i * (H + G), cx = W / 2;
          return (
            <g key={e.chave} onMouseEnter={() => setH(i)} onMouseLeave={() => setH(null)} onClick={() => onClick?.(e.chave)} style={{ cursor: onClick ? 'pointer' : 'default' }}>
              <path d={`M${cx - w1 / 2},${y} L${cx + w1 / 2},${y} L${cx + w2 / 2},${y + H} L${cx - w2 / 2},${y + H} Z`} fill={e.cor} opacity={1} stroke={h === i ? '#fff' : 'none'} strokeWidth={1.5} style={{ transition: 'opacity .12s, d .4s' }} />
              <text x={cx} y={y + H / 2 + 4} textAnchor="middle" className="fn-n">{e.qtd}</text>
            </g>
          );
        })}
      </svg>
      <ol>
        {etapas.map((e, i) => {
          return (
            <li key={e.chave} className={`e${i}${h === i ? ' on' : ''}`} style={{ ['--cor' as string]: e.cor }} onMouseEnter={() => setH(i)} onMouseLeave={() => setH(null)} onClick={() => onClick?.(e.chave)}>
              <span><i style={{ background: e.cor }} />{e.nome}</span>
              <small><strong>{total ? Math.round((e.qtd / total) * 100) : 0}%</strong>dos leads{e.valor > 0 && <b>{e.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })}</b>}</small>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export function MapaDeCalor({ momentos }: { momentos: number[] }) {
  const m = Array.from({ length: 7 }, () => Array(24).fill(0));
  momentos.forEach((t) => { const d = new Date(t); m[d.getDay()][d.getHours()]++; });
  const max = Math.max(1, ...m.flat());
  const horas = Array.from({ length: 18 }, (_, i) => i + 6);
  return (
    <div className="hm" role="img" aria-label="Quando chegam os leads, por dia da semana e hora">
      <div className="hm-h"><span />{horas.map((h) => <span key={h}>{h % 3 === 0 ? `${h}h` : ''}</span>)}</div>
      {m.map((linha, d) => (
        <div key={d} className="hm-l"><span>{DIAS[d]}</span>{horas.map((h) => <i key={h} title={`${DIAS[d]} ${h}h: ${linha[h]} leads`} style={{ background: linha[h] ? `rgba(124,134,255,${0.18 + (linha[h] / max) * 0.82})` : undefined }} />)}</div>
      ))}
    </div>
  );
}

// Colunas verticais: um valor por categoria (e uma nota embaixo).
export type Coluna = { nome: string; valor: number; cor: string; nota?: string; onClick?: () => void };
export function Colunas({ colunas, formato = (v: number) => String(v) }: { colunas: Coluna[]; formato?: (v: number) => string }) {
  const max = Math.max(1, ...colunas.map((c) => c.valor));
  return (
    <div className="col" style={{ gridTemplateColumns: `repeat(${colunas.length}, minmax(0, 1fr))` }}>
      {colunas.map((c) => (
        <button key={c.nome} onClick={c.onClick} title={`${c.nome}: ${formato(c.valor)}`}>
          <b>{formato(c.valor)}</b>
          <span className="cb"><u style={{ height: `${Math.max(4, (c.valor / max) * 100)}%`, background: c.cor }} /></span>
          <em>{c.nome}</em>
          {c.nota && <small>{c.nota}</small>}
        </button>
      ))}
    </div>
  );
}

// Um cartão do mesmo tamanho para cada item, do maior para o menor: nome, valor e fatia do total.
export function Blocos({ itens, formato }: { itens: Fatia[]; formato: (v: number) => string }) {
  const total = itens.reduce((t, i) => t + i.valor, 0) || 1;
  return (
    <div className="bl2">
      {[...itens].sort((a, b) => b.valor - a.valor).map((i) => { const p = Math.round((i.valor / total) * 100); return (
        <button key={i.nome} onClick={i.onClick} style={{ ['--cor' as string]: i.cor }} title={`${i.nome}: ${formato(i.valor)}`}>
          <span>{i.nome}</span><b>{formato(i.valor)}</b><i><u style={{ width: `${p}%` }} /></i><small>{p}% do total</small>
        </button>
      ); })}
    </div>
  );
}

// Uma barra única dividida em faixas.
export function BarraEmpilhada({ faixas, formato }: { faixas: Fatia[]; formato: (v: number) => string }) {
  const total = faixas.reduce((t, f) => t + f.valor, 0) || 1;
  return (
    <div className="be">
      <div className="be-b">{faixas.filter((f) => f.valor > 0).map((f) => <button key={f.nome} onClick={f.onClick} style={{ flex: `${f.valor} 1 0`, background: f.cor }} title={`${f.nome}: ${formato(f.valor)}`} />)}</div>
      <ul>{faixas.map((f) => <li key={f.nome} onClick={f.onClick} className={f.onClick ? 'cl' : ''}><i style={{ background: f.cor }} /><span>{f.nome}</span><b>{formato(f.valor)}</b><small>{Math.round((f.valor / total) * 100)}%</small></li>)}</ul>
    </div>
  );
}
