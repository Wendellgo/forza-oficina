import React from 'react';

// Link na mensagem aparece como botão.
const LINK = /(https?:\/\/\S+|link da avaliação|link do orçamento)/;
export function Texto({ t, rotulo }: { t: string; rotulo?: string }) {
  const u = LINK.exec(t)?.[0];
  if (!u) return <>{t}</>;
  const nome = rotulo || (/\/o\/|orçamento$/.test(u) ? 'Ver orçamento' : /\/a\/|avaliação$/.test(u) ? 'Avaliar o serviço' : 'Abrir link');
  return <>{t.replace(u, '').trim()}{u.startsWith('http') ? <a className="wa-bt" href={u} target="_blank" rel="noreferrer">{nome}</a> : <span className="wa-bt">{nome}</span>}</>;
}
export const CATEGORIAS: Record<string, string> = { marketing: 'Marketing', utilidade: 'Utilidade', servico: 'Serviço' };

/** Mensagem mostrada como o cliente vê no WhatsApp. */
export function WaPrevia({ linhas, hora = '09:30', nome = 'FORZA Motors', imagem, botao }: { linhas: string | string[]; hora?: string; nome?: string; imagem?: string; botao?: string }) {
  const l = [(Array.isArray(linhas) ? linhas : linhas.split('\n')).map((x) => x.trim()).join('\n').trim()].filter(Boolean); // um disparo, um balão
  return (
    <div className="zap">
      <div className="zap-topo"><img src="/logo-fachada/app-icon.png" alt="" /><div><b>{nome}</b><small>conta comercial</small></div></div>
      <div className="zap-fundo">{(l.length ? l : ['Escreva a mensagem…']).map((x, i) => <p key={i}>{imagem && <img className="wa-img" src={imagem} alt="Imagem de aniversário" />}<Texto t={x} />{botao && <span className="wa-bt">{botao}</span>}<time>{hora}</time></p>)}</div>
    </div>
  );
}
