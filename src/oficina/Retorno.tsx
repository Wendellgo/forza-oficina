import { CATEGORIAS, WaPrevia } from './WaPrevia';
import { useCallback, useEffect, useState } from 'react';
import { Check, Plus, Send, Trash2 } from 'lucide-react';
import { api, brl } from './Oficina';
import './ordens.css';

type Camp = { categoria?: string; botao?: { texto: string; link: string } | null; id: string; exemplo?: boolean; nome: string; grupo: string; texto: string; status: 'rascunho' | 'aguardando' | 'aprovada' | 'enviada'; criada: number; qtd: number; entregues?: number; respostas?: number; voltaram?: number; receita?: number };
type Dados = { links?: { google: string; whatsapp: string; formulario: string }; campanhas: Camp[]; painel: { clientes: number; responderam: number; voltaram: number; receita: number; nota: number | null }; grupos: { id: string; nome: string; qtd: number }[] };
const ST = { rascunho: 'Rascunho', aguardando: 'Em análise na Meta', aprovada: 'Aprovada', enviada: 'Enviada' };
const PASSO = { rascunho: 0, aguardando: 1, aprovada: 2, enviada: 3 };
// Modelos prontos: o texto, a categoria, o público e o botão que recomendamos para cada um.
const PRONTOS: { nome: string; categoria: string; grupo: string; botao: string; destino: 'whatsapp' | 'formulario' | 'google'; texto: string }[] = [
  { nome: 'Revisão antes de viajar', categoria: 'marketing', grupo: 'sumidos', botao: 'Agendar revisão', destino: 'whatsapp', texto: 'Oi, {nome}! Vai pegar estrada? Antes de viajar, vale revisar freios, pneus e óleo do {carro}. Quer um horário?' },
  { nome: 'Troca de óleo vencendo', categoria: 'utilidade', grupo: 'vencidos', botao: 'Agendar troca', destino: 'whatsapp', texto: 'Oi, {nome}! Pelo nosso registro, já está no prazo da troca de óleo do {carro}. Quer que eu reserve um horário?' },
  { nome: 'Calor e arrefecimento', categoria: 'marketing', grupo: 'todos', botao: 'Quero a checagem', destino: 'whatsapp', texto: 'Oi, {nome}! Com esse calor, o arrefecimento do {carro} trabalha dobrado. Quer fazer uma checagem rápida?' },
  { nome: 'Sentimos sua falta', categoria: 'marketing', grupo: 'sumidos', botao: 'Agendar horário', destino: 'formulario', texto: 'Oi, {nome}! Faz um tempo que o {carro} não passa aqui. Separamos alguns horários para você.' },
  { nome: 'Serviço que ficou para depois', categoria: 'marketing', grupo: 'recusados', botao: 'Resolver agora', destino: 'whatsapp', texto: 'Oi, {nome}! Ficou um item pendente no {carro}. Consigo encaixar você nesta semana.' },
  { nome: 'Presente de aniversário', categoria: 'marketing', grupo: 'aniversario', botao: 'Resgatar presente', destino: 'whatsapp', texto: 'Feliz aniversário, {nome}! 🎉\n\nQue venha um ano com muita saúde, alegria e boas estradas.\n\nAh, e deixamos um presente: um alinhamento por nossa conta nos próximos 30 dias. 🎁' },
  { nome: 'Pedido de avaliação', categoria: 'utilidade', grupo: 'todos', botao: 'Avaliar o serviço', destino: 'google', texto: 'Oi, {nome}! Você fez um serviço no {carro} com a gente. Consegue avaliar como foi?' },
];
const BOTOES = ['Agendar horário', 'Ver orçamento', 'Avaliar o serviço', 'Falar com a oficina'];
const DESTINOS = [['whatsapp', 'WhatsApp da oficina'], ['formulario', 'Formulário do site'], ['google', 'Avaliação no Google']] as const;
const amostra = (t: string) => t.replaceAll('{nome}', 'Carlos').replaceAll('{carro}', 'BMW 320i');

export function Retorno({ parte, chamar }: { parte: 'painel' | 'campanha'; chamar?: { n: number; ver: () => void } }) {
  const [d, setD] = useState<Dados | null>(null);
  const [ed, setEd] = useState<Partial<Camp> | null>(null);
  const [aviso, setAviso] = useState('');
  const [conf, setConf] = useState<{ titulo: string; texto: string; link?: string; sim: string; perigo?: boolean; fazer: () => Promise<void> } | null>(null);
  const [feito, setFeito] = useState('');
  useEffect(() => { if (!feito) return; const t = setTimeout(() => setFeito(''), 4000); return () => clearTimeout(t); }, [feito]);
  const carregar = useCallback(() => api('/api/sdr/disparos').then(setD).catch((x) => setAviso(x.message)), []);
  useEffect(() => { void carregar(); }, [carregar]);
  if (!d) return <p className="of-vazio">{aviso || 'Carregando…'}</p>;
  const agir = async (corpo: object) => {
    try { setAviso(''); setD(await api('/api/sdr/disparos', corpo)); return true; }
    catch (x) { setAviso(x instanceof Error ? x.message : 'Não deu certo.'); return false; }
  };

  if (parte === 'painel') {
    const real = d.painel.clientes > 0;
    const p = real ? d.painel : { clientes: 38, responderam: 14, voltaram: 6, receita: 5480, nota: 9.4 };
    return (
      <>
        <div className="rv">
          <section className="rv-card agora">
            <small>Para chamar agora</small><b>{chamar?.n ?? 0} clientes</b>
            <span>estão com óleo ou revisão vencida</span>
            <button onClick={chamar?.ver}>Ver quem são</button>
          </section>
          <section className="rv-card voltou">
            <small>Voltaram pelas nossas mensagens</small><b>{p.voltaram} clientes</b>
            <span>e gastaram {brl(p.receita)} na oficina</span>
          </section>
          <section className="rv-card nota">
            <small>Nota dos clientes</small><b>{p.nota === null ? '—' : p.nota.toFixed(1).replace('.', ',')}<i> de 10</i></b>
            <span>respondida depois do serviço</span>
          </section>
        </div>
        <p className="rv-frase">De <b>{p.clientes}</b> clientes que receberam mensagem, <b>{p.responderam}</b> responderam e <b>{p.voltaram}</b> voltaram.{!real && <em className="ex">Exemplo</em>}</p>
      </>
    );
  }

  const usar = (m: (typeof PRONTOS)[number]) => setEd({ ...ed, nome: m.nome, categoria: m.categoria, grupo: m.grupo, texto: m.texto, botao: { texto: m.botao, link: d.links?.[m.destino] || '' } });
  const botao = (parte: { texto?: string; link?: string }) => setEd({ ...ed, botao: { texto: ed?.botao?.texto || '', link: ed?.botao?.link || '', ...parte } });
  const enviar = (c: Camp) => setConf({ titulo: 'Disparar agora?', texto: c.exemplo ? 'Campanha de exemplo: nada sai de verdade, só muda o status.' : `"${c.nome}" vai para ${c.qtd} cliente(s).`, link: c.botao?.link, sim: 'Disparar', fazer: async () => { if (await agir({ acao: 'enviar', id: c.id })) setFeito('Campanha enviada'); } });
  // Sem a API oficial, a análise da Meta é simulada: o texto da confirmação deixa isso claro.
  const paraMeta = (c: Partial<Camp>, salvarAntes: boolean) => setConf({ titulo: 'Enviar para a Meta?', texto: `"${c.nome || 'Sem nome'}" vai para análise. Enquanto a API oficial não estiver ligada, a análise é só simulada.`, link: c.botao?.link, sim: 'Enviar para a Meta', fazer: async () => { if (await agir({ acao: 'salvar', ...c, pedir: true })) { if (salvarAntes) setEd(null); setFeito('Enviado para a Meta'); } } });
  const excluir = (c: Partial<Camp>) => setConf({ titulo: 'Excluir este template?', texto: `"${c.nome}" será apagado. Não dá para desfazer.`, sim: 'Excluir', perigo: true, fazer: async () => { if (await agir({ acao: 'apagar', id: c.id })) { setEd(null); setFeito('Template excluído'); } } });
  const salvar = async () => { if (await agir({ acao: 'salvar', ...ed, pedir: false })) { setEd(null); setFeito('Rascunho salvo'); } };
  return (
    <div className="cp">
      <div className="cp-topo">
        <p>Você cria, o responsável aprova e só então a mensagem sai.</p>
        <button className="forte" onClick={() => setEd({ nome: '', categoria: 'marketing', grupo: 'sumidos', texto: 'Oi, {nome}! Faz um tempo que o {carro} não passa aqui. Quer que eu veja um horário?', botao: null })}><Plus size={15} /> Nova campanha</button>
      </div>
      {aviso && !ed && <p role="alert" className="of-erro">{aviso}</p>}
      <div className="cp-lista">
        {d.campanhas.map((c) => (
          <article key={c.id} className={`cp-item ${c.status}`}>
            <header><em>{ST[c.status]}</em><em className={`cat c-${c.categoria || 'marketing'}`}>{CATEGORIAS[c.categoria || 'marketing']}</em>{c.exemplo && <em className="ex">Exemplo</em>}<time>{new Date(c.criada).toLocaleDateString('pt-BR')}</time></header>
            <h3>{c.nome}</h3>
            <small>{d.grupos.find((g) => g.id === c.grupo)?.nome} · {c.qtd} cliente{c.qtd === 1 ? '' : 's'}</small>
            <WaPrevia botao={c.botao?.texto} linhas={amostra(c.texto)} imagem={c.grupo === 'aniversario' ? '/logo-fachada/aniversario.jpg' : undefined} />
            <ol className="cp-passos">{['Criada', 'Aprovada', 'Enviada'].map((n, i) => <li key={n} className={i < PASSO[c.status] ? 'ok' : ''}>{n}</li>)}</ol>
            {c.status === 'enviada' && c.respostas !== undefined && <dl><div><dt>Entregues</dt><dd>{c.entregues}</dd></div><div><dt>Respostas</dt><dd>{c.respostas}</dd></div><div><dt>Voltaram</dt><dd>{c.voltaram}</dd></div><div><dt>Receita</dt><dd>{brl(c.receita || 0)}</dd></div></dl>}
            <footer>
              {c.status === 'rascunho' && <button className="forte" onClick={() => paraMeta(c, false)}><Send size={14} /> Enviar para a Meta</button>}
              {c.status === 'aguardando' && <button className="forte" onClick={() => void agir({ acao: 'aprovar', id: c.id }).then((ok) => ok && setFeito('Template aprovado'))}><Check size={14} /> Marcar como aprovado</button>}
              {c.status === 'aprovada' && <button className="forte" onClick={() => enviar(c)}><Send size={14} /> Enviar agora</button>}
              {c.status !== 'enviada' && <button onClick={() => setEd(c)}>Editar</button>}
              <button className="cp-excluir" onClick={() => excluir(c)}><Trash2 size={14} /> Excluir</button>
            </footer>
          </article>
        ))}
      </div>
      {ed && (
        <div className="folha-fundo" onClick={() => setEd(null)}>
          <div className="folha" role="dialog" aria-label="Campanha" onClick={(ev) => ev.stopPropagation()}>
            <div className="folha-form">
              <h3>{ed.id ? 'Editar campanha' : 'Nova campanha'}</h3>
              {!ed.id && <><label>Começar de um modelo pronto</label><div className="pm-chips">{PRONTOS.map((m) => <button type="button" key={m.nome} className={ed.nome === m.nome ? 'on' : ''} onClick={() => usar(m)}>{m.nome}</button>)}</div></>}
              <label>Nome<input autoFocus value={ed.nome} onChange={(ev) => setEd({ ...ed, nome: ev.target.value })} placeholder="Ex.: Revisão de férias" /></label>
              <label>Categoria</label>
              <div className="pm-chips">{Object.entries(CATEGORIAS).map(([k, n]) => <button type="button" key={k} className={(ed.categoria || 'marketing') === k ? 'on' : ''} onClick={() => setEd({ ...ed, categoria: k })}>{n}</button>)}</div>
              <label>Base (quem recebe)</label>
              <div className="pm-chips">{d.grupos.map((g) => <button key={g.id} className={g.id === ed.grupo ? 'on' : ''} onClick={() => setEd({ ...ed, grupo: g.id })}>{g.nome}<em>{g.qtd}</em></button>)}</div>
              <label>Mensagem<textarea rows={4} value={ed.texto} onChange={(ev) => setEd({ ...ed, texto: ev.target.value })} /></label>
              <small>{'Use {nome} e {carro} para personalizar.'}</small>
              <label>Botão (recomendado)</label>
              <div className="pm-chips"><button type="button" className={!ed.botao?.texto ? 'on' : ''} onClick={() => setEd({ ...ed, botao: null })}>Sem botão</button>{BOTOES.map((b) => <button type="button" key={b} className={ed.botao?.texto === b ? 'on' : ''} onClick={() => botao({ texto: b })}>{b}</button>)}</div>
              {ed.botao && <>
                <label>Texto do botão<input maxLength={25} value={ed.botao.texto} onChange={(ev) => botao({ texto: ev.target.value })} /></label>
                <label>Para onde o botão leva</label>
                <div className="pm-chips">{DESTINOS.map(([k, n]) => <button type="button" key={k} disabled={!d.links?.[k]} title={d.links?.[k] ? '' : 'Ainda não cadastrado em Configurações'} className={!!d.links?.[k] && ed.botao?.link === d.links[k] ? 'on' : ''} onClick={() => botao({ link: d.links![k] })}>{n}</button>)}</div>
                <label>Link<input value={ed.botao.link} placeholder="https://..." onChange={(ev) => botao({ link: ev.target.value.trim() })} /></label>
              </>}
              {aviso && <p role="alert" className="of-erro">{aviso}</p>}
              <footer>{ed.id && <button className="cp-excluir" onClick={() => excluir(ed)}><Trash2 size={14} /> Excluir</button>}<button onClick={() => setEd(null)}>Cancelar</button><button onClick={() => void salvar()}>Salvar rascunho</button><button className="forte" onClick={() => paraMeta(ed, true)}><Send size={14} /> Enviar para a Meta</button></footer>
            </div>
            <div className="folha-fone"><small>Como o cliente recebe</small><WaPrevia botao={ed.botao?.texto} linhas={amostra(ed.texto || '')} imagem={ed.grupo === 'aniversario' ? '/logo-fachada/aniversario.jpg' : undefined} /></div>
          </div>
        </div>
      )}
      {conf && (
        <div className="cp-conf" onClick={() => setConf(null)}>
          <div role="alertdialog" aria-label={conf.titulo} onClick={(ev) => ev.stopPropagation()}>
            <h3>{conf.titulo}</h3><p>{conf.texto}</p>
            {conf.link && <p className="cp-link">Confira o link do botão:<a href={conf.link} target="_blank" rel="noreferrer">{conf.link}</a></p>}
            <footer><button onClick={() => setConf(null)}>Cancelar</button><button className={conf.perigo ? 'perigo' : 'forte'} onClick={() => { const f = conf.fazer; setConf(null); void f(); }}>{conf.sim}</button></footer>
          </div>
        </div>
      )}
      {feito && <div className="cp-feito" role="status"><Check size={16} /> {feito}</div>}
    </div>
  );
}
