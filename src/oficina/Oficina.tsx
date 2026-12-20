import { Placa } from './Placa';
import { CATEGORIAS, Texto, WaPrevia } from './WaPrevia';
import React, { useCallback, useEffect, useState } from 'react';
import { Patio } from './Patio';
import { Dashboard } from './Dashboard';
import { Agenda } from './Agenda';
import { Ordens } from './Ordens';
import { Estoque } from './Estoque';
import { AlertCircle, Bot, Building2, CalendarCheck, CalendarDays, Check, ClipboardList, Clock, Columns3, SendHorizontal, Link2, Phone, LayoutDashboard, Megaphone, MessageCircle, MessageSquarePlus, MessageSquareText, LogOut, Moon, Search, Sun, Plug, Plus, Receipt, Repeat, Settings, Target, Timer, Users, Warehouse, Wrench, X, type LucideIcon } from 'lucide-react';

type Msg = { em?: number; de: 'cliente' | 'oficina'; texto: string; followup?: number; auto?: string; humano?: boolean; falhou?: boolean };
export type Orc = { token?: string; itens: { nome: string; valor: number; ate?: number; aprovado?: boolean }[]; status: 'pendente' | 'aprovado' | 'recusado'; enviadoEm?: number; atualizadoEm?: number };
export type Item = { n: number; texto: string; situacao: 'ok' | 'atencao' | 'urgente'; em: number; foto: string | null };
export type Lead = { rastro?: { porta?: string; campanha?: string; codigo?: string; anuncio?: string; anuncioId?: string; utm?: string; link?: string; primeira?: string }; temFoto?: boolean; vistoria?: { token: string; itens: { texto: string; situacao: Item['situacao']; em: number; foto: boolean }[] }; adiados?: { nome: string; valor: number; em: number; avisado?: number }[]; avaliacaoPedida?: number; criadoEm: number; fechadoEm?: number; orcamento?: Orc; id: string; nome: string; telefone: string; teste: boolean; origem: string; anuncio: string; etapa: string; ficha: Record<string, string>; agendamento: string | null; motivo: string; precisaHumano: boolean; pausado: boolean; pendente: boolean; naoContatar?: boolean; remarcou?: boolean; bloqueio?: { tipo: string; motivo: string; em: number }; digitando?: boolean; tentativas: number; mensagens: Msg[]; historico?: { servico: string; data: number }[]; reativarEm: number | null ; proximas?: { tipo: string; em: number }[]};
type Servico = { nome: string; preco: string; tempo: string; explicar: string };
export type Modelo = { id: string; cat: string; auto: boolean; titulo: string; quando: string; padrao: string; texto: string };
export type Estado = { eu?: { id: string; nome: string; abas: Aba[] }; leads: Lead[]; origens: string[]; temChave: boolean; ultimoErro: string; agora: number; aberto: boolean; livres: { id: string; texto: string }[]; config: { abre: number; fecha: number; whatsapp: boolean; followups: number[]; reativacao: Record<string, number>; adiado: number; meta: number; avaliacao: { link: string; horas: number }; numero?: string }; modelos: Modelo[]; oficina: Record<string, any> & { servicos: Servico[] } };
export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
export const faixaDe = (preco: string): [number, number] => { const n = (String(preco).match(/\d[\d.]*/g) || []).map((x) => Number(x.replace(/\./g, ''))).filter((x) => x > 0); return [n[0] || 0, n.length > 1 ? n[n.length - 1] : 0]; };
export const valorDe = (l: Lead) => (l.orcamento?.itens || []).filter((i) => l.orcamento?.status !== 'aprovado' || i.aprovado !== false).reduce((t, i) => t + (i.ate && i.ate > i.valor ? (i.valor + i.ate) / 2 : i.valor), 0);
export type Acao = (url: string, corpo?: object) => Promise<boolean>;

const ETAPAS: Record<string, string> = { chegou: 'Novo lead', atendimento: 'Em atendimento', agendado: 'Agendado', oficina: 'Na oficina', fechado: 'Vendido', perdido: 'Perdido' };
export const quando = (v: string | number) => new Date(v).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const dia = (v: number) => new Date(v).toLocaleDateString('pt-BR');

export async function api(url: string, corpo?: object) {
  const r = await fetch(url, corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } : undefined);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Não deu certo.');
  return j;
}

export function situacao(l: Lead, agora: number) {
  const u = l.mensagens.at(-1);
  if (l.etapa === 'fechado') return 'Vendido';
  if (l.etapa === 'perdido') return 'Perdido';
  if (l.precisaHumano) return 'Chamar pessoa';
  if (l.pausado) return 'Com atendente';
  if (l.naoContatar) return 'Pediu para parar';
  if (l.etapa === 'oficina') return 'Na oficina';
  if (l.etapa === 'agendado') return new Date(l.agendamento || 0).getTime() < agora ? 'Confirmar se veio' : l.remarcou ? 'Remarcou' : 'Agendou';
  if (l.pendente) return 'Aguardando a IA';
  if (u?.auto === 'reativacao') return 'Reativação enviada';
  if (u?.followup) return `Follow-up ${u.followup}`;
  return u ? 'Em conversa' : 'Novo lead';
}

const ABAS = { dashboard: 'Dashboard', os: 'Ordens de serviço', patio: 'Pátio', conversas: 'Conversas', quadro: 'Funil de vendas', agenda: 'Agendamentos', retornos: 'Reativação', ajustes: 'Configurações' } as const;
type Aba = keyof typeof ABAS;
const WaIcon = ({ size = 16 }: { size?: number; strokeWidth?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.15h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.38c0-4.54 3.7-8.23 8.25-8.23 2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 0 1 2.41 5.82c0 4.54-3.7 8.23-8.23 8.23Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.12-.17.25-.64.81-.78.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.15.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.23.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.23-.16-.48-.29Z" /></svg>);
const ICONES: Record<Aba, LucideIcon> = { dashboard: LayoutDashboard, os: Wrench, patio: Warehouse, conversas: WaIcon as unknown as LucideIcon, quadro: Columns3, agenda: CalendarDays, retornos: Repeat, ajustes: Settings };
const CURTOS: Partial<Record<Aba, string>> = { dashboard: 'Início', os: 'Ordens', quadro: 'Funil', agenda: 'Agenda' };
const lerHash = (): { aba: Aba; id: string } => {
  const [a, id] = window.location.hash.replace('#/', '').split('/');
  return { aba: (a in ABAS ? a : 'dashboard') as Aba, id: id || '' };
};

export const tom = (l: Lead, agora: number) => {
  const t = situacao(l, agora);
  if (/Chamar|Pediu/.test(t)) return 'urgente';
  if (/Follow|Reativa/.test(t)) return 'follow';
  if (/Aguardando/.test(t)) return 'ia';
  if (/Confirmar|Agend|Remarcou/.test(t)) return 'agenda';
  if (/oficina|Com atendente/.test(t)) return 'oficina';
  if (/Vendido/.test(t)) return 'ok';
  if (/Perdido/.test(t)) return 'perdido';
  return 'novo';
};
const cor = (nome: string) => `hsl(${[...nome].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 360} 45% 48%)`;
const Avatar = ({ nome, lead }: { nome: string; lead?: Lead }) => (lead?.temFoto ? <i className="av"><img src={`/api/sdr/foto/${lead.id}`} alt={nome} /></i> : <i className="av" style={{ background: cor(nome) }}>{nome.trim().slice(0, 1).toUpperCase()}</i>);

const SUBTITULOS: Record<Aba, string> = { os: 'Do check-in à entrega', patio: 'Elevadores e carros em tempo real', conversas: '', dashboard: '', quadro: 'Arraste os cartões entre as etapas', agenda: 'Carros marcados e horários livres', retornos: 'Clientes antigos para chamar de volta', ajustes: 'Oficina, atendente e WhatsApp' };

function Busca({ e, paginas, fechar }: { e: Estado; paginas: Aba[]; fechar: () => void }) {
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase();
  const itens = [
    ...paginas.filter((k) => ABAS[k].toLowerCase().includes(t)).map((k) => ({ id: k as string, nome: ABAS[k] as string, sub: 'Ir para', hash: `#/${k}` })),
    ...e.leads.filter((l) => t && `${l.nome} ${l.ficha.carro || ''} ${l.telefone}`.toLowerCase().includes(t)).map((l) => ({ id: l.id, nome: l.nome, sub: l.ficha.carro || situacao(l, e.agora), hash: `#/conversas/${l.id}` })),
  ].slice(0, 8);
  const abrir = (hash: string) => { window.location.hash = hash; fechar(); };
  return (
    <div className="folha-fundo bs-fundo" onClick={fechar}>
      <div className="bs" role="dialog" aria-label="Busca" onClick={(ev) => ev.stopPropagation()}>
        <input autoFocus value={q} placeholder="Buscar cliente, carro ou tela…" onChange={(ev) => setQ(ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Escape') fechar(); if (ev.key === 'Enter' && itens[0]) abrir(itens[0].hash); }} />
        {itens.map((i) => <button key={i.id} onClick={() => abrir(i.hash)}><b>{i.nome}</b><span>{i.sub}</span></button>)}
        {!itens.length && <p>Nada encontrado.</p>}
      </div>
    </div>
  );
}

function AlertaUrgente({ e, abrir }: { e: Estado; abrir: (id: string) => void }) {
  const urg = e.leads.filter((l) => l.precisaHumano || (l.pausado && l.mensagens.at(-1)?.de === 'cliente'));
  const [vistos, setVistos] = useState<string[]>(() => JSON.parse(sessionStorage.getItem('alerta-vistos') || '[]'));
  const novos = urg.filter((l) => !vistos.includes(l.id));
  if (!novos.length || window.location.search.includes('sem-alerta')) return null;
  const fechar = (id: string) => { const v = [...new Set([...vistos, id])]; sessionStorage.setItem('alerta-vistos', JSON.stringify(v)); setVistos(v); };
  const l = novos[0];
  return (
    <div className="nt-pilha" role="region" aria-label="Notificações">
      <div className="nt" role="alert">
        <i className="nt-ponto" />
        <strong>Resolver agora</strong>
        <div className="nt-c"><b>{l.nome}</b><span>{l.motivo || situacao(l, e.agora)}{novos.length > 1 ? ` · mais ${novos.length - 1}` : ''}</span></div>
        <button className="nt-ver" onClick={() => { fechar(l.id); abrir(l.id); }}>Atender</button>
        <button className="nt-x" aria-label="Fechar notificação" onClick={() => fechar(l.id)}><X size={13} /></button>
      </div>
    </div>
  );
}

export function Raiz() {
  const [e, setE] = useState<Estado | null>(null);
  const [rota, setRota] = useState(lerHash);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState(false);
  const [tema, setTema] = useState(() => localStorage.getItem('tema') || 'claro');
  useEffect(() => { document.documentElement.dataset.tema = tema; localStorage.setItem('tema', tema); }, [tema]);
  useEffect(() => {
    const k = (ev: KeyboardEvent) => { if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') { ev.preventDefault(); setBusca((v) => !v); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const carregar = useCallback(() => api('/api/sdr/estado').then(setE).catch((x) => setErro(x.message)), []);
  useEffect(() => {
    void carregar();
    const t = setInterval(() => void carregar(), 4000);
    const h = () => setRota(lerHash());
    window.addEventListener('hashchange', h);
    return () => { clearInterval(t); window.removeEventListener('hashchange', h); };
  }, [carregar]);
  const ir = (aba: Aba, id = '') => { window.location.hash = `#/${aba}${id ? `/${id}` : ''}`; };
  const fazer: Acao = async (url, corpo = {}) => {
    try {
      setErro('');
      await api(url, corpo);
      return true;
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Não deu certo.');
      return false;
    } finally {
      await carregar();
    }
  };
  if (!e) return <p className="of-vazio">{erro || 'Carregando…'}</p>;
  const eu = e.eu || { id: 'dono', nome: 'Dono', abas: FUNCOES.dono.abas };
  const permitidas = eu.abas;
  const abrir = (id: string) => ir('conversas', id);
  const lead = e.leads.find((l) => l.id === rota.id);
  if (!permitidas.includes(rota.aba)) { setTimeout(() => ir(permitidas[0]), 0); return null; }
  const urgentes = e.leads.filter((l) => l.precisaHumano || (l.pausado && l.mensagens.at(-1)?.de === 'cliente')).length;

  return (
    <div className={`of aba-${rota.aba}`}>
      <header className="tp">
        <a className="tp-marca" href="#/dashboard"><img src="/logo-fachada/forza.png" alt="" width={36} height={36} /><span><b>{e.oficina.nome}</b><small className={e.aberto ? 'ok' : ''}>{e.aberto ? 'Bia atendendo' : `Bia volta às ${e.config.abre}h`}{e.config.whatsapp ? '' : ' · teste'}</small></span></a>
        <nav className="tp-nav" aria-label="Seções">
          {(Object.keys(ABAS) as Aba[]).filter((k) => k !== 'ajustes' && permitidas.includes(k)).map((k) => { const Ic = ICONES[k]; return (
            <button key={k} className={rota.aba === k ? 'on' : ''} onClick={() => ir(k)} title={ABAS[k]}><Ic size={17} strokeWidth={1.7} /><span>{CURTOS[k] || ABAS[k]}</span>{k === 'conversas' && urgentes > 0 && <em>{urgentes}</em>}</button>
          ); })}
        </nav>
        <div className="tp-acoes">
          <a className="tp-sair" href="/sair" aria-label="Sair" title="Sair"><LogOut size={17} /></a>
          {eu.id !== 'dono' && <span className="chip c-ambar">{eu.nome}</span>}
          <button onClick={() => setBusca(true)} aria-label="Buscar (Ctrl+K)" title="Buscar (Ctrl+K)"><Search size={17} /></button>
          <button onClick={() => setTema(tema === 'claro' ? 'escuro' : 'claro')} aria-label="Trocar tema" title="Claro ou escuro">{tema === 'claro' ? <Moon size={17} /> : <Sun size={17} />}</button>
          {permitidas.includes('ajustes') && <button className={rota.aba === 'ajustes' ? 'on' : ''} onClick={() => ir('ajustes')} aria-label="Configurações" title="Configurações"><Settings size={17} /></button>}
        </div>
      </header>
      {busca && <Busca e={e} paginas={permitidas} fechar={() => setBusca(false)} />}
      {permitidas.includes('conversas') && <AlertaUrgente e={e} abrir={abrir} />}
      <main>
        {(erro || e.ultimoErro) && <p role="alert" className="of-erro">{erro || e.ultimoErro}</p>}
        {!e.temChave && <p className="of-erro">Falta a chave do Gemini no arquivo .env do sistema.</p>}
        {!['dashboard', 'conversas'].includes(rota.aba) && <header className="pg"><h1>{ABAS[rota.aba]}</h1><p>{SUBTITULOS[rota.aba]}</p></header>}
        {rota.aba === 'dashboard' && <Dashboard e={e} abrir={abrir} ir={ir} />}
        {rota.aba === 'patio' && <div className="ilha-escura"><Patio nome={e.oficina.nome} /></div>}
        {rota.aba === 'conversas' && <Conversas e={e} lead={lead} abrir={abrir} fazer={fazer} />}
        {rota.aba === 'quadro' && <Quadro e={e} abrir={abrir} fazer={fazer} />}
        {rota.aba === 'agenda' && <Agenda e={e} abrir={abrir} fazer={fazer} />}
        {rota.aba === 'os' && <Ordens id={rota.id} abrir={(id) => ir('os', id)} />}
        {rota.aba === 'retornos' && <ReativacaoPag e={e} />}
        {rota.aba === 'ajustes' && <Ajustes e={e} fazer={fazer} />}
      </main>
    </div>
  );
}

// Preenche as variáveis de um modelo com os dados da conversa. Cada linha vira uma mensagem; no campo de texto ficam juntas (use Enter no WhatsApp para separar).
export function preencherModelo(texto: string, lead: Lead, e: Estado) {
  const primeiro = lead.nome && lead.nome !== 'Cliente' ? lead.nome.split(' ')[0] : '';
  const carro = lead.ficha.carro ? `o ${lead.ficha.carro}` : 'o seu carro';
  const ag = lead.agendamento ? new Date(lead.agendamento) : null;
  const hoje = new Date(e.agora).toDateString();
  const v: Record<string, string> = { nome: primeiro, carro, carro_de: 'd' + carro, hora: ag ? ag.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '', dia: ag ? (ag.toDateString() === hoje ? 'hoje' : ag.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })) : '', servico: (lead.ficha.servico || lead.ficha.problema || '').toLowerCase(), meses: '', link: lead.orcamento?.token ? `${window.location.origin}/o/${lead.orcamento.token}` : e.config.avaliacao?.link || '', oficina: e.oficina.nome || '', endereco: e.oficina.endereco || '', horario: e.oficina.horario || '' };
  return texto.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '').replace(/[ \t]+([,!?.:;])/g, '$1').replace(/[ \t]{2,}/g, ' ').split('\n').map((x) => x.trim()).filter(Boolean).join(' ');
}

const VARS: [string, string][] = [['nome', 'Nome do cliente'], ['carro', 'Carro'], ['carro_de', 'Carro (do Onix)'], ['dia', 'Dia'], ['hora', 'Hora'], ['servico', 'Serviço'], ['meses', 'Meses'], ['link', 'Link'], ['oficina', 'Oficina'], ['endereco', 'Endereço'], ['horario', 'Horário']];
function Modelos({ e, fazer }: { e: Estado; fazer: Acao }) {
  const [t, setT] = useState<Record<string, string>>(() => Object.fromEntries(e.modelos.map((m) => [m.id, m.texto])));
  const [ok, setOk] = useState('');
  const [foco, setFoco] = useState('');
  const salvar = async () => { setOk(''); if (await fazer('/api/sdr/config', { modelos: t })) { setOk('Salvo.'); setTimeout(() => setOk(''), 3000); } };
  const exemplo: Record<string, string> = { nome: 'Carlos', carro: 'o Onix', carro_de: 'do Onix', dia: 'sexta', hora: '14h', servico: 'troca de óleo', meses: '6', link: `${window.location.host}/o/ab12`, oficina: e.oficina.nome || 'Oficina', endereco: e.oficina.endereco || '', horario: e.oficina.horario || '' };
  const previa = (x: string) => x.replace(/\{(\w+)\}/g, (_, k) => (k === 'validade' ? '19/01' : exemplo[k] ?? '')).split('\n').map((l) => l.trim());
  const inserir = (k: string) => { if (foco) setT({ ...t, [foco]: (t[foco] || '').replace(/\s*$/, ' ') + `{${k}}` }); };
  const card = (m: Estado['modelos'][number]) => (
    <article className={`md-c${foco === m.id ? ' foco' : ''}`} key={m.id}>
      <header><b>{m.titulo}</b><span className={m.auto ? 'auto' : 'man'}>{m.auto ? 'Automática' : 'Manual'}</span><span className={`cat c-${m.cat}`}>{CATEGORIAS[m.cat]}</span></header>
      <small className="quando"><Clock size={12} /> {m.quando}</small>
      <textarea aria-label={m.titulo} rows={Math.max(3, (t[m.id] || '').split('\n').reduce((n, l) => n + Math.ceil((l.length || 1) / 40), 0) + 1)} value={t[m.id] ?? ''} onFocus={() => setFoco(m.id)} onChange={(ev) => setT({ ...t, [m.id]: ev.target.value })} />
      <WaPrevia linhas={previa(t[m.id] ?? '')} nome={e.oficina.nome || undefined} imagem={m.id === 'aniversario' ? '/logo-fachada/aniversario.jpg' : undefined} />
      <button className="md-r" disabled={t[m.id] === m.padrao} onClick={() => setT({ ...t, [m.id]: m.padrao })}>Voltar ao texto original</button>
    </article>
  );
  return (
    <div className="of-caixa of-form">
      <h2>Mensagens modelo</h2>
      <div className="md-vars">
        <span>{foco ? 'Clique para colocar no texto selecionado:' : 'Clique em uma mensagem e depois numa variável para inseri-la:'}</span>
        {VARS.map(([k, n]) => <button key={k} title={n} disabled={!foco} onClick={() => inserir(k)}>{`{${k}}`}</button>)}
      </div>
      <p className="of-md-ajuda">Cada modelo chega ao cliente como uma única mensagem. A prévia mostra como ela aparece no WhatsApp, com dados de exemplo.</p>
      <h2 className="md-sec"><Bot size={15} /> Enviadas sozinhas pela Bia</h2>
      <div className="md-grid">{e.modelos.filter((m) => m.auto).map(card)}</div>
      <h2 className="md-sec"><MessageSquareText size={15} /> Para você usar nas conversas <small className="of-md-tag">aparecem em "Modelos…" ao responder</small></h2>
      <div className="md-grid">{e.modelos.filter((m) => !m.auto).map(card)}</div>
      <p><button className="cf-btn" onClick={() => void salvar()}>Salvar mensagens</button> {ok}</p>
    </div>
  );
}

type Campanha = { id: string; nome: string; canal: string; codigo: string; texto: string };
function Campanhas({ e, fazer }: { e: Estado; fazer: Acao }) {
  const [lista, setLista] = useState<Campanha[]>([]);
  const [numero, setNumero] = useState('');
  const [novo, setNovo] = useState({ nome: '', canal: e.origens[0], texto: '' });
  const [erro, setErro] = useState('');
  const [copiado, setCopiado] = useState('');
  const aplicar = (r: { lista: Campanha[]; numero: string }) => { setLista(r.lista); setNumero((n) => n || r.numero); };
  useEffect(() => { void api('/api/sdr/campanhas').then(aplicar).catch((x) => setErro(x.message)); }, []);
  const copiar = (id: string, txt: string) => { void navigator.clipboard.writeText(txt); setCopiado(id); setTimeout(() => setCopiado(''), 2000); };
  const criar = async () => { try { setErro(''); aplicar(await api('/api/sdr/campanhas', novo)); setNovo({ ...novo, nome: '' }); } catch (x) { setErro(x instanceof Error ? x.message : 'Não deu certo.'); } };
  const wa = (c: Campanha) => `https://wa.me/${numero}?text=${encodeURIComponent(`${c.texto} #${c.codigo}`)}`;
  return (
    <div className="of-caixa of-form">
      <h2>Origem dos leads</h2>
      <div className="or-passos">
        <div><i>1</i><b>Crie a campanha</b><small>Ela ganha um código curto</small></div>
        <div><i>2</i><b>Use o link no anúncio</b><small>WhatsApp, landing page ou formulário</small></div>
        <div><i>3</i><b>O cliente chega</b><small>O código revela de onde ele veio</small></div>
      </div>
      <section className="cf-card">
        <h3><Phone size={16} /> WhatsApp da oficina</h3>
        <Campo n="Número com DDI e DDD, só números" d="É para este número que os links levam o cliente"><input inputMode="numeric" placeholder="5511912345678" value={numero} onChange={(ev) => setNumero(ev.target.value.replace(/\D/g, ''))} onBlur={() => numero !== (e.config.numero || '') && void fazer('/api/sdr/config', { numero })} /></Campo>
      </section>
      <section className="cf-card">
        <h3><Plus size={16} /> Nova campanha</h3>
        <div className="or-nova">
          <Campo n="Nome"><input placeholder="Ex.: Troca de óleo - Instagram" value={novo.nome} onChange={(ev) => setNovo({ ...novo, nome: ev.target.value })} /></Campo>
          <Campo n="De onde vem"><select value={novo.canal} onChange={(ev) => setNovo({ ...novo, canal: ev.target.value })}>{e.origens.map((o) => <option key={o}>{o}</option>)}</select></Campo>
          <Campo n="Mensagem que o cliente envia"><input placeholder="Oi, vi o anúncio da troca de óleo" value={novo.texto} onChange={(ev) => setNovo({ ...novo, texto: ev.target.value })} /></Campo>
          <button className="cf-btn" onClick={() => void criar()} disabled={!novo.nome.trim()}><Plus size={16} /> Criar</button>
        </div>
        {erro && <p role="alert" className="of-erro">{erro}</p>}
      </section>
      <div className="or-lista">
        {lista.map((c) => {
          const n = e.leads.filter((l) => l.anuncio === c.nome).length;
          const form = `${window.location.origin}/f/${c.codigo}`;
          return (
            <article className="or-c" key={c.id}>
              <header><div><b>{c.nome}</b><small>{c.canal}</small></div><span className="cod">#{c.codigo}</span><span className="qt"><b>{n}</b> lead{n === 1 ? '' : 's'}</span></header>
              <div className="or-b">
                <button disabled={!numero} onClick={() => copiar(c.id + 'w', wa(c))}><Link2 size={14} />{copiado === c.id + 'w' ? 'Copiado!' : 'Link do WhatsApp'}</button>
                <button onClick={() => copiar(c.id + 'f', form)}><Link2 size={14} />{copiado === c.id + 'f' ? 'Copiado!' : 'Link do formulário'}</button>
                <button onClick={() => copiar(c.id + 'b', `<a href="${wa(c)}" target="_blank" rel="noopener">Falar no WhatsApp</a>`)}><Link2 size={14} />{copiado === c.id + 'b' ? 'Copiado!' : 'Botão para landing page'}</button>
                <button className="rm" aria-label="Remover campanha" onClick={() => window.confirm('Remover esta campanha? Os leads já registrados continuam.') && void api('/api/sdr/campanhas', { acao: 'remover', id: c.id }).then(aplicar)}><X size={14} /></button>
              </div>
            </article>
          );
        })}
      </div>
      {!lista.length && <p className="of-vazio">Nenhuma campanha ainda. Crie a primeira acima.</p>}
      {['localhost', '127.0.0.1'].includes(window.location.hostname) && <p className="of-md-ajuda">O link do formulário usa o endereço deste computador. Para mandar ao cliente, copie o link no sistema publicado na internet.</p>}
    </div>
  );
}

type SubAba = 'estoque' | 'dados' | 'servicos' | 'bia' | 'modelos' | 'auto' | 'origens' | 'whatsapp' | 'equipe' | 'teste';
const SECOES: { grupo: string; itens: { k: SubAba; n: string; d: string; ic: LucideIcon }[] }[] = [
  { grupo: 'Oficina', itens: [
    { k: 'dados', n: 'Dados da oficina', d: 'Nome, endereço, horário e pagamento', ic: Building2 },
    { k: 'servicos', n: 'Serviços e preços', d: 'O que você faz e quanto custa', ic: Wrench },
    { k: 'estoque', n: 'Estoque e preços', d: 'Peças que o orçamento usa sozinho', ic: Warehouse },
  ] },
  { grupo: 'Atendimento', itens: [
    { k: 'bia', n: 'Atendimento da Bia', d: 'Jeito de falar e o que ela pode fazer', ic: Bot },
    { k: 'modelos', n: 'Mensagens modelo', d: 'Textos prontos e automáticos', ic: MessageSquareText },
    { k: 'auto', n: 'Lembretes e metas', d: 'Quando a Bia volta a chamar o cliente', ic: Timer },
    { k: 'origens', n: 'Origem dos leads', d: 'Campanhas, links e formulário', ic: Megaphone },
  ] },
  { grupo: 'Conexões e equipe', itens: [
    { k: 'whatsapp', n: 'WhatsApp', d: 'Conectar o número da oficina', ic: Plug },
    { k: 'equipe', n: 'Equipe e acessos', d: 'Quem vê o quê', ic: Users },
    { k: 'teste', n: 'Relógio de teste', d: 'Avançar o tempo para testar', ic: Clock },
  ] },
];

function Ajustes({ e, fazer }: { e: Estado; fazer: Acao }) {
  const [sub, setSub] = useState<SubAba>((new URLSearchParams(location.search).get('aj') as SubAba) || 'dados');
  // Cópia local: a atualização automática não apaga o que está sendo digitado.
  const [o, setO] = useState(e.oficina);
  const [c, setC] = useState(e.config);
  const [ok, setOk] = useState('');
  const sujo = JSON.stringify(o) !== JSON.stringify(e.oficina) || JSON.stringify([c.abre, c.fecha, c.followups, c.reativacao, c.adiado, c.meta, c.avaliacao]) !== JSON.stringify([e.config.abre, e.config.fecha, e.config.followups, e.config.reativacao, e.config.adiado, e.config.meta, e.config.avaliacao]);
  const salvar = async () => {
    setOk('');
    if ((await fazer('/api/sdr/oficina', o)) && (await fazer('/api/sdr/config', { abre: c.abre, fecha: c.fecha, followups: c.followups, reativacao: c.reativacao, adiado: c.adiado, meta: c.meta, avaliacao: c.avaliacao }))) { setOk('Salvo!'); setTimeout(() => setOk(''), 2500); }
  };
  const atual = SECOES.flatMap((g) => g.itens).find((i) => i.k === sub)!;
  return (
    <div className="cf">
      <nav className="cf-nav" aria-label="Configurações">
        {SECOES.map((g) => (
          <div key={g.grupo}>
            <h4>{g.grupo}</h4>
            {g.itens.map((i) => <button key={i.k} className={sub === i.k ? 'on' : ''} onClick={() => setSub(i.k)}><i><i.ic size={17} /></i><span><b>{i.n}</b><small>{i.d}</small></span></button>)}
          </div>
        ))}
      </nav>
      <div className="cf-main">
        <header className="cf-h"><i><atual.ic size={22} /></i><div><h2>{atual.n}</h2><p>{atual.d}</p></div></header>
        {sub === 'dados' && <SecDados o={o} setO={setO} />}
        {sub === 'servicos' && <SecServicos o={o} setO={setO} />}
        {sub === 'estoque' && <Estoque />}
        {sub === 'bia' && <GuiaBia />}
        {sub === 'modelos' && <Modelos e={e} fazer={fazer} />}
        {sub === 'auto' && <SecAutomacao c={c} setC={setC} />}
        {sub === 'origens' && <Campanhas e={e} fazer={fazer} />}
        {sub === 'whatsapp' && <WhatsApp e={e} fazer={fazer} />}
        {sub === 'equipe' && <Equipe dono={!e.eu || e.eu.id === 'dono'} />}
        {sub === 'teste' && (
          <div className="cf-card">
            <p><b>{quando(e.agora)}</b> · avance o tempo para ver os lembretes, o follow-up e a reativação acontecendo.</p>
            <div className="cf-chips">{[[30, '+30 min'], [180, '+3 h'], [720, '+12 h'], [1440, '+1 dia'], [10080, '+7 dias'], [262800, '+6 meses'], [0, 'Hora real']].map(([m, n]) => <button key={n} onClick={() => void fazer('/api/sdr/relogio', { minutos: m })}>{n}</button>)}</div>
          </div>
        )}
      </div>
      {sujo && ['dados', 'servicos', 'auto'].includes(sub) && (
        <div className="cf-salvar" role="status"><span>Você tem alterações que ainda não foram salvas</span><button onClick={() => { setO(e.oficina); setC(e.config); }}>Descartar</button><button className="forte" onClick={() => void salvar()}>Salvar alterações</button></div>
      )}
      {ok && <div className="cf-ok" role="status">{ok}</div>}
    </div>
  );
}

const Campo = ({ n, d, children, largo }: { n: string; d?: string; children: React.ReactNode; largo?: boolean }) => <label className={`cf-f${largo ? ' largo' : ''}`}><span>{n}</span>{children}{d && <small>{d}</small>}</label>;

function SecDados({ o, setO }: { o: Estado['oficina']; setO: (v: Estado['oficina']) => void }) {
  const set = (k: string) => (ev: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setO({ ...o, [k]: ev.target.value });
  return (
    <>
      <div className="cf-hero"><img src="/logo-fachada/forza.png" alt="" width={64} height={64} style={{ borderRadius: 999 }} /><div><b>{o.nome || 'Nome da oficina'}</b><span>{o.endereco || 'Endereço'}</span><small>{o.horario || 'Horário de funcionamento'}</small></div></div>
      <section className="cf-card">
        <h3><Building2 size={16} /> Quem é a oficina</h3>
        <div className="cf-g">
          <Campo n="Nome da oficina" d="Aparece na placa, no orçamento e nas mensagens"><input value={o.nome || ''} onChange={set('nome')} /></Campo>
          <Campo n="Nome da atendente" d="Como a Bia se apresenta ao cliente"><input value={o.atendente || ''} onChange={set('atendente')} /></Campo>
          <Campo n="Endereço" largo><input value={o.endereco || ''} onChange={set('endereco')} /></Campo>
          <Campo n="Horário de funcionamento" largo><input value={o.horario || ''} onChange={set('horario')} /></Campo>
        </div>
      </section>
      <section className="cf-card">
        <h3><Receipt size={16} /> Como o cliente paga e o que garante</h3>
        <div className="cf-g">
          <Campo n="Formas de pagamento" d="A Bia só fala do que estiver escrito aqui" largo><input value={o.pagamento || ''} onChange={set('pagamento')} /></Campo>
          <Campo n="Garantia" largo><input value={o.garantia || ''} onChange={set('garantia')} /></Campo>
          <Campo n="Regras de orçamento" d="Ex.: avaliação grátis quando aprova, diagnóstico pago quando não aprova" largo><textarea rows={3} value={o.regras || ''} onChange={set('regras')} /></Campo>
        </div>
      </section>
    </>
  );
}

const tempoMin = (m: number) => (m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} dia${Math.round(m / 1440) > 1 ? 's' : ''}`);

const TEMPOS = ['30 min', '1 hora', '1h30', '2 horas', '3 horas', '4 horas', '1 dia', '2 dias', '3 dias', '5 dias'];

function SecServicos({ o, setO }: { o: Estado['oficina']; setO: (v: Estado['oficina']) => void }) {
  const upd = (i: number, k: keyof Servico, v: string) => setO({ ...o, servicos: o.servicos.map((s, j) => (j === i ? { ...s, [k]: v } : s)) });
  const novo = () => setO({ ...o, servicos: [{ nome: '', preco: '', tempo: '2 horas', explicar: '' }, ...o.servicos] });
  return (
    <>
      <div className="cf-topo">
        <p className="cf-dica">Preencha <b>de quanto até quanto</b> cada serviço custa. A Bia sempre diz "entre R$ X e R$ Y" e avisa que o valor final é confirmado na oficina. No tempo, coloque <b>com folga</b>: é melhor combinar mais e entregar antes.</p>
        <button className="cf-btn" onClick={novo}><Plus size={16} /> Novo serviço</button>
      </div>
      <div className="cf-serv">
        {o.servicos.map((s, i) => {
          const [de, ate] = faixaDe(s.preco);
          const tempos = TEMPOS.includes(s.tempo) || !s.tempo ? TEMPOS : [s.tempo, ...TEMPOS];
          return (
            <article className="cf-sv" key={i}>
              <button className="x" aria-label="Remover serviço" title="Remover serviço" onClick={() => setO({ ...o, servicos: o.servicos.filter((_, j) => j !== i) })}><X size={14} /></button>
              <textarea className="nome" rows={s.nome.length > 26 ? 2 : 1} aria-label="Serviço" placeholder="Nome do serviço" value={s.nome} onChange={(ev) => upd(i, 'nome', ev.target.value.replace(/\n/g, ' '))} />
              <div className="pv">
                <span className="rot">Preço (cliente vê uma faixa)</span>
                <div className="faixa">
                  <label><b>R$</b><input type="number" min={0} placeholder="mín." aria-label="Preço mínimo" value={de || ''} onChange={(ev) => upd(i, 'preco', precoTxt(Number(ev.target.value), ate))} /></label>
                  <i>até</i>
                  <label><b>R$</b><input type="number" min={0} placeholder="máx." aria-label="Preço máximo" value={ate || ''} onChange={(ev) => upd(i, 'preco', precoTxt(de, Number(ev.target.value)))} /></label>
                </div>
              </div>
              <label className="tempo"><Clock size={14} /><span>Fica pronto em</span>
                <select aria-label="Tempo" value={s.tempo} onChange={(ev) => upd(i, 'tempo', ev.target.value)}>
                  {!s.tempo && <option value="">escolher…</option>}
                  {tempos.map((t) => <option key={t}>{t}</option>)}
                </select>
              </label>
              <details className="expl">
                <summary>{s.explicar ? 'Como a Bia explica' : 'Adicionar explicação para a Bia'}</summary>
                <textarea aria-label="Como explicar" rows={3} placeholder="Ex.: troca do óleo e do filtro, com revisão de nível…" value={s.explicar} onChange={(ev) => upd(i, 'explicar', ev.target.value)} />
              </details>
            </article>
          );
        })}
      </div>
    </>
  );
}

function SecAutomacao({ c, setC }: { c: Estado['config']; setC: (v: Estado['config']) => void }) {
  const horas = Array.from({ length: 24 }, (_, h) => h);
  return (
    <>
      <section className="cf-card">
        <h3><Clock size={16} /> Horário em que a Bia atende</h3>
        <div className="cf-24" aria-hidden="true">{horas.map((h) => <i key={h} className={h >= c.abre && h < c.fecha ? 'on' : ''} title={`${h}h`} />)}</div>
        <div className="cf-24l"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>24h</span></div>
        <p className="cf-lin">Ela responde das <input type="number" min={0} max={23} value={c.abre} onChange={(ev) => setC({ ...c, abre: +ev.target.value })} /> às <input type="number" min={1} max={24} value={c.fecha} onChange={(ev) => setC({ ...c, fecha: +ev.target.value })} /> horas. Fora desse horário ela fica quieta e retoma de manhã.</p>
      </section>
      <section className="cf-card">
        <h3><Repeat size={16} /> Quando o cliente para de responder</h3>
        <p className="cf-dica">A Bia volta a chamar sozinha, em ordem, e depois desiste sem insistir.</p>
        <ol className="cf-tl">
          <li className="ini"><i>•</i><span>O cliente some depois da última mensagem</span></li>
          {c.followups.map((v, i) => (
            <li key={i}><i>{i + 1}</i><span>{i + 1}º lembrete depois de <input type="number" min={1} value={v} onChange={(ev) => setC({ ...c, followups: c.followups.map((x, j) => (j === i ? +ev.target.value : x)) })} /> min <small>= {tempoMin(v)}</small></span></li>
          ))}
          <li className="fim"><i>✕</i><span>Depois do último, a conversa fica em paz</span></li>
        </ol>
      </section>
      <section className="cf-card">
        <h3><CalendarCheck size={16} /> Depois do serviço</h3>
        <div className="cf-g">
          <Campo n="Lembrar do serviço deixado para depois" d="Dias depois do orçamento"><input type="number" min={1} value={c.adiado} onChange={(ev) => setC({ ...c, adiado: +ev.target.value })} /></Campo>
          <Campo n="Pedir avaliação" d="Horas depois da venda"><input type="number" min={1} value={c.avaliacao?.horas ?? 24} onChange={(ev) => setC({ ...c, avaliacao: { ...c.avaliacao, horas: +ev.target.value } })} /></Campo>
          <Campo n="Link da avaliação no Google" d="Só vai para lá quem disser que gostou. Vazio = usa um exemplo" largo><input value={c.avaliacao?.link || ''} onChange={(ev) => setC({ ...c, avaliacao: { ...c.avaliacao, link: ev.target.value } })} /></Campo>
        </div>
      </section>
      <section className="cf-card">
        <h3><Repeat size={16} /> Hora de chamar o cliente de volta</h3>
        <p className="cf-dica">Depois de quantos meses a Bia lembra o cliente de cada tipo de serviço.</p>
        <div className="cf-meses">{Object.entries(c.reativacao).map(([k, v]) => <label key={k}><span>{k}</span><div><input type="number" min={1} value={v} onChange={(ev) => setC({ ...c, reativacao: { ...c.reativacao, [k]: +ev.target.value } })} /><small>meses</small></div></label>)}</div>
      </section>
      <section className="cf-card">
        <h3><Target size={16} /> Meta do mês</h3>
        <div className="cf-g"><Campo n="Meta de faturamento (R$)" d="0 = sem meta. Aparece no Dashboard com a projeção"><input type="number" min={0} step={500} value={c.meta || 0} onChange={(ev) => setC({ ...c, meta: +ev.target.value })} /></Campo></div>
      </section>
    </>
  );
}


function Conversas({ e, lead, abrir, fazer }: { e: Estado; lead?: Lead; abrir: (id: string) => void; fazer: Acao }) {
  const [texto, setTexto] = useState('');
  const [como, setComo] = useState<'cliente' | 'enviar'>('cliente');
  const [novo, setNovo] = useState({ nome: '', origem: e.origens[0], anuncio: '' });
  const [enviando, setEnviando] = useState(false);
  const fim = useCallback((el: HTMLDivElement | null) => { if (el) el.scrollTop = el.scrollHeight; }, [lead?.id, lead?.mensagens.length]);
  const modo = lead?.teste && !lead.pausado ? como : 'enviar';
  const mandar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const t = texto.trim();
    if (!t || !lead || enviando) return;
    setEnviando(true);
    setTexto('');
    if (!(await fazer(`/api/sdr/leads/${lead.id}/${modo}`, { texto: t }))) setTexto(t);
    setEnviando(false);
  };
  const ordem = [...e.leads].sort((a, b) => (b.mensagens.at(-1)?.em || b.criadoEm) - (a.mensagens.at(-1)?.em || a.criadoEm)); // como no WhatsApp: a mais recente em cima
  const [busca, setBusca] = useState('');
  const [criar, setCriar] = useState(false);
  const [ficha, setFicha] = useState(false);
  useEffect(() => setFicha(false), [lead?.id]);
  const vistos = ordem.filter((l) => l.nome.toLowerCase().includes(busca.trim().toLowerCase()));
  const horaDe = (em?: number) => { if (!em) return ''; const d = new Date(em); return d.toDateString() === new Date(e.agora).toDateString() ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }); };

  return (
    <div className={`wz${lead ? ' tem' : ''}${lead && ficha ? ' com-ficha' : ''}`}>
      <section className="wz-lista">
        <header className="wz-cab"><img src="/logo-fachada/app-icon.png" alt="" /><b>Conversas</b><button aria-label="Novo lead de teste" title="Novo lead de teste" className={criar ? 'on' : ''} onClick={() => setCriar(!criar)}><MessageSquarePlus size={19} /></button></header>
        {criar && <form className="wz-novo" onSubmit={(ev) => { ev.preventDefault(); void fazer('/api/sdr/leads', novo); setNovo({ ...novo, nome: '' }); setCriar(false); }}>
          <input autoFocus placeholder="Novo lead de teste" value={novo.nome} onChange={(ev) => setNovo({ ...novo, nome: ev.target.value })} />
          <select value={novo.origem} onChange={(ev) => setNovo({ ...novo, origem: ev.target.value })}>{e.origens.map((o) => <option key={o}>{o}</option>)}</select>
          <input placeholder="Tema do anúncio (opcional)" value={novo.anuncio} onChange={(ev) => setNovo({ ...novo, anuncio: ev.target.value })} />
          <button>Criar</button>
        </form>}
        <label className="wz-busca"><Search size={15} /><input placeholder="Pesquisar conversa" value={busca} onChange={(ev) => setBusca(ev.target.value)} /></label>
        <div className="wz-itens">
          {vistos.map((l) => { const u = l.mensagens.at(-1); return (
            <button key={l.id} data-tom={tom(l, e.agora)} className={`wz-item${l.id === lead?.id ? ' on' : ''}`} onClick={() => abrir(l.id)}>
              <Avatar nome={l.nome} lead={l} />
              <div>
                <p><b>{l.nome}</b><time>{horaDe(u?.em)}</time></p>
                <p><span>{u?.de === 'oficina' && <i>✓✓ </i>}{u?.texto || l.ficha.servico || ETAPAS[l.etapa]}</span>{l.precisaHumano && <u title="Precisa de você">!</u>}</p>
                <small>{situacao(l, e.agora)}</small>
              </div>
            </button>
          ); })}
        </div>
      </section>
      <section className="wz-chat">
        {!lead ? <div className="wz-nada"><MessageCircle size={46} strokeWidth={1.3} /><p>Escolha uma conversa</p></div> : (
          <>
            <header className="wz-cab">
              <button className="wz-voltar" aria-label="Voltar para as conversas" onClick={() => abrir('')}>‹</button>
              <Avatar nome={lead.nome} lead={lead} /><div><b>{lead.nome}</b><small>{lead.digitando ? 'digitando…' : situacao(lead, e.agora)}</small></div>
              <button className={`wz-abre${ficha ? ' on' : ''}`} onClick={() => setFicha(!ficha)}><ClipboardList size={16} /> <span>{ficha ? 'Recolher ficha' : 'Ficha do cliente'}</span></button>
            </header>
            <div className="of-msgs" ref={fim}>
              {lead.mensagens.map((m, i) => (
                <div key={i} className={`of-m ${m.de}`}>
                  {(m.followup || m.auto || m.humano) && <small>{m.followup ? `follow-up ${m.followup}` : m.auto ? (({ lembrete: 'lembrete', adiado: 'serviço adiado', cobranca: 'orçamento parado', pesquisa: 'pesquisa', nota: 'pesquisa', campanha: 'campanha', reativacao: 'reativação', aniversario: 'aniversário', avaliacao: 'avaliação', orcamento: 'orçamento', entrada: 'carro chegou', pronto: 'carro pronto' } as Record<string, string>)[String(m.auto)] || 'automática') : 'atendente'}</small>}
                  {(m.auto === 'aniversario' || (m as { imagem?: boolean }).imagem) && <img className="wa-img" src="/logo-fachada/aniversario.jpg" alt="Imagem de aniversário" />}
                  <Texto t={m.texto} rotulo={(m as { botao?: string }).botao} />
                  {m.falhou ? <small>não enviada</small> : <span className="tk">{m.em ? new Date(m.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''}{m.de === 'oficina' && <b> ✓✓</b>}</span>}
                </div>
              ))}
              {(enviando || lead.digitando) && <div className="of-m">digitando…</div>}
            </div>
            <form className="wz-linha" onSubmit={mandar}>
              {lead.teste && !lead.pausado && <select aria-label="Falar como" value={como} onChange={(ev) => setComo(ev.target.value as 'cliente' | 'enviar')}><option value="cliente">Como cliente</option><option value="enviar">Como oficina</option></select>}
              {modo === 'enviar' && <label className="wz-mais" title="Mensagens prontas"><Plus size={21} /><select aria-label="Mensagem modelo" value="" onChange={(ev) => { const m = e.modelos.find((x) => x.id === ev.target.value); if (m) setTexto(preencherModelo(m.texto, lead, e)); }}><option value="">Modelos…</option>{e.modelos.map((m) => <option key={m.id} value={m.id}>{m.titulo}</option>)}</select></label>}
              <input value={texto} onChange={(ev) => setTexto(ev.target.value)} placeholder={modo === 'cliente' ? 'Fale como cliente' : 'Mensagem (responder pausa a IA)'} />
              <button className="wz-env" aria-label="Enviar" disabled={enviando}><SendHorizontal size={19} /></button>
            </form>
          </>
        )}
      </section>
      {lead && ficha && (
        <section className="wz-ficha of-ficha">
          <button className="wz-fecha" onClick={() => setFicha(false)}>Recolher ficha <X size={15} /></button>
          <FichaLead e={e} lead={lead} fazer={fazer} />
        </section>
      )}
    </div>
  );
}

function Orcamento({ e, lead, fazer }: { e: Estado; lead: Lead; fazer: Acao }) {
  const [itens, setItens] = useState<{ nome: string; valor: number; ate?: number; aprovado?: boolean }[]>(lead.orcamento?.itens.length ? lead.orcamento.itens : [{ nome: '', valor: 0 }]);
  const [status, setStatus] = useState<'pendente' | 'aprovado' | 'recusado'>(lead.orcamento?.status || 'pendente');
  const de = itens.reduce((t, i) => t + (Number(i.valor) || 0), 0);
  const muda = (k: number, c: 'nome' | 'valor', v: string) => setItens(itens.map((i, j) => (j === k ? { ...i, [c]: c === 'nome' ? v : Number(v) } : i)));
  const daTabela = (nome: string) => { const sv = e.oficina.servicos.find((x) => x.nome === nome); if (!sv) return; const [a] = faixaDe(sv.preco); setItens([...itens.filter((i) => i.nome || i.valor), { nome: sv.nome, valor: a }]); };
  return (
    <div className="orc">
      <h4>Orçamento {lead.orcamento && <span className={`chip c-${status === 'aprovado' ? 'verde' : status === 'recusado' ? 'verm' : 'ambar'}`}>{status === 'pendente' ? 'aguardando' : status}</span>}</h4>
      <select value="" onChange={(ev) => daTabela(ev.target.value)} aria-label="Adicionar serviço da tabela"><option value="">+ Adicionar da tabela de serviços…</option>{e.oficina.servicos.map((x) => <option key={x.nome} value={x.nome}>{x.nome} · {x.preco}</option>)}</select>
      {itens.map((i, k) => (
        <div key={k} className="orc-i">
          <input placeholder="Item" value={i.nome} onChange={(ev) => muda(k, 'nome', ev.target.value)} className={lead.orcamento?.itens[k]?.aprovado === true ? 'it-ok' : lead.orcamento?.itens[k]?.aprovado === false && lead.orcamento?.status !== 'pendente' ? 'it-no' : ''} title={lead.orcamento?.itens[k]?.aprovado === true ? 'Aprovado pelo cliente' : lead.orcamento?.itens[k]?.aprovado === false && lead.orcamento?.status !== 'pendente' ? 'Cliente não aprovou' : ''} />
          <input type="number" min={0} placeholder="Valor R$" aria-label="Valor" value={i.valor || ''} onChange={(ev) => muda(k, 'valor', ev.target.value)} />
          <button aria-label="Remover item" onClick={() => setItens(itens.filter((_, j) => j !== k))}>×</button>
        </div>
      ))}
      <button onClick={() => setItens([...itens, { nome: '', valor: 0 }])}>+ item</button>
      <p>Total <b>{brl(de)}</b> <small>confira cada valor antes de enviar</small></p>
      <select value={status} onChange={(ev) => setStatus(ev.target.value as typeof status)}><option value="pendente">Aguardando aprovação</option><option value="aprovado">Aprovado</option><option value="recusado">Recusado</option></select>
      <button className="forte" onClick={() => void fazer(`/api/sdr/leads/${lead.id}/dados`, { orcamento: { itens: itens.map((i, k) => ({ ...i, aprovado: lead.orcamento?.itens[k]?.aprovado })), status } })}>Salvar orçamento</button>
      {lead.orcamento && <LinkOrcamento lead={lead} fazer={fazer} />}
    </div>
  );
}

const SIT = { ok: 'Tudo certo', atencao: 'Atenção', urgente: 'Urgente' } as const;
const CAMPOS: [string, string][] = [['carro', 'Carro'], ['ano', 'Ano'], ['servico', 'Serviço'], ['problema', 'Problema'], ['urgencia', 'Urgência']];
function NaOficina({ lead }: { lead: Lead }) {
  const [os, setOs] = useState<{ numero: number; placa: string; carro: string; status: string; km: string } | null>(null);
  useEffect(() => { api('/api/sdr/os').then((d) => setOs(d.ordens.filter((o: { leadId: string }) => o.leadId === lead.id).at(0) || null)).catch(() => {}); }, [lead.id, lead.mensagens.length]);
  const ETAPA: Record<string, string> = { checkin: 'Fazendo o check-in', fila: 'Aguardando a vez', diagnostico: 'Em inspeção', aprovacao: 'Esperando o cliente aprovar', servico: 'Em serviço', recusado: 'Não aprovou', pronto: 'Pronto para retirar', entregue: 'Entregue' };
  const orc = lead.orcamento;
  if (!os && !orc) return null;
  return (
    <a className="nof" href="#/os">
      {os?.placa && <Placa v={os.placa} />}
      {os && <><b>{ETAPA[os.status] || os.status}</b><small>OS {os.numero} · {os.carro}{os.km ? ` · ${os.km} km` : ''}</small></>}
      {orc && <span>Orçamento {brl(valorDe(lead))} · {orc.status === 'pendente' ? 'aguardando' : orc.status}</span>}
    </a>
  );
}

function FichaLead({ e, lead, fazer }: { e: Estado; lead: Lead; fazer: Acao }) {
  const [aba, setAba] = useState<'dados' | 'orcamento' | 'vistoria' | 'historico'>('dados');
  const [edit, setEdit] = useState<Record<string, string>>({});
  useEffect(() => setEdit({}), [lead.id]);
  const salvar = (k: string) => { if (edit[k] !== undefined && edit[k] !== (lead.ficha[k] || '')) void fazer(`/api/sdr/leads/${lead.id}/dados`, { ficha: { [k]: edit[k] } }); };
  return (
    <>
      <div className="fh" data-tom={tom(lead, e.agora)}>
        <Avatar nome={lead.nome} lead={lead} />
        <div><b>{lead.nome}</b><small>{lead.teste ? 'Contato de teste' : lead.telefone}</small></div>
        <span className="chip" style={{ background: 'var(--tbg)', color: 'var(--tfg)' }}>{situacao(lead, e.agora)}</span>
      </div>
      <div className="ft" role="tablist">
        {([['dados', 'Dados'], ['orcamento', 'Orçamento'], ['vistoria', 'Vistoria'], ['historico', 'Jornada']] as const).map(([k, n]) => <button key={k} role="tab" className={aba === k ? 'on' : ''} onClick={() => setAba(k)}>{n}{k === 'orcamento' && lead.orcamento && <i />}{k === 'vistoria' && lead.vistoria?.itens.length ? <i /> : null}</button>)}
      </div>
      {lead.bloqueio && <div className="fora"><b>Fora da reativação</b><span>{lead.bloqueio.motivo}</span><button onClick={() => window.confirm(`Voltar a chamar ${lead.nome} nas campanhas e retornos?`) && void fazer(`/api/sdr/leads/${lead.id}/bloqueio`, { liberar: true })}>Liberar</button></div>}
      <div className="fb">
        {aba === 'dados' && (
          <dl className="fd">
          <NaOficina lead={lead} />
            <div><dt>Origem</dt><dd><select value={lead.origem} onChange={(ev) => void fazer(`/api/sdr/leads/${lead.id}/dados`, { origem: ev.target.value })}>{e.origens.map((o) => <option key={o}>{o}</option>)}</select></dd></div>
            {lead.anuncio && <div><dt>Anúncio</dt><dd>{lead.anuncio}</dd></div>}
            <div><dt>Etapa</dt><dd><select value={lead.etapa} onChange={(ev) => void fazer(`/api/sdr/leads/${lead.id}/dados`, { etapa: ev.target.value })}>{Object.entries(ETAPAS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></dd></div>
            {CAMPOS.map(([k, n]) => <div key={k}><dt>{n}</dt><dd><input value={edit[k] ?? (lead.ficha[k] || '')} placeholder="—" onChange={(ev) => setEdit({ ...edit, [k]: ev.target.value })} onBlur={() => salvar(k)} onKeyDown={(ev) => ev.key === 'Enter' && (ev.target as HTMLInputElement).blur()} /></dd></div>)}
            <div><dt>Agendamento</dt><dd>{lead.agendamento ? quando(lead.agendamento) : '—'}</dd></div>
            {lead.motivo && <div><dt>Motivo</dt><dd>{lead.motivo}</dd></div>}
          </dl>
        )}
        {aba === 'orcamento' && <Orcamento key={lead.id + (lead.orcamento?.atualizadoEm || 0)} e={e} lead={lead} fazer={fazer} />}
        {aba === 'vistoria' && <VistoriaBloco lead={lead} fazer={fazer} />}
        {aba === 'historico' && <Historico lead={lead} />}
      </div>
      <div className="ff">
        <button onClick={() => void fazer(`/api/sdr/leads/${lead.id}/assumir`)}>{lead.pausado ? 'Devolver para a IA' : 'Assumir conversa'}</button>
        {!lead.bloqueio && <button onClick={() => { const motivo = window.prompt(`Por que não chamar ${lead.nome} de novo? (só a equipe vê)`); if (motivo !== null) void fazer(`/api/sdr/leads/${lead.id}/bloqueio`, { motivo }); }}>Não chamar mais</button>}
        <button className="perigo" onClick={() => window.confirm(`Apagar ${lead.nome} e a conversa?`) && void fazer(`/api/sdr/leads/${lead.id}/apagar`)}>Apagar</button>
      </div>
    </>
  );
}

function VistoriaBloco({ lead, fazer }: { lead: Lead; fazer: Acao }) {
  const [aviso, setAviso] = useState('');
  const itens = lead.vistoria?.itens || [];
  const token = lead.vistoria?.token;
  const link = async () => {
    try {
      const r = await api(`/api/sdr/leads/${lead.id}/vistoria/link`, {});
      await navigator.clipboard.writeText(window.location.origin + r.caminho);
      setAviso('Link do mecânico copiado.');
    } catch (x) { setAviso(x instanceof Error ? x.message : 'Não deu certo.'); }
  };
  return (
    <div className="orc vist">
      <h4>Vistoria {itens.length > 0 && <span className="chip">{itens.length} {itens.length === 1 ? 'item' : 'itens'}</span>}</h4>
      {itens.length === 0 && <small className="vz">O mecânico tira fotos pelo celular e o cliente vê no orçamento.</small>}
      <div className="vt">{itens.map((i, n) => (
        <div key={n} className={`vi s-${i.situacao}`}>{i.foto ? <a href={`/api/v/${token}/foto/${n}`} target="_blank" rel="noreferrer"><img src={`/api/v/${token}/foto/${n}`} alt="" /></a> : <i />}<div><b>{SIT[i.situacao]}</b><span>{i.texto}</span></div></div>
      ))}</div>
      <button onClick={() => void link()}>{token ? 'Copiar link do mecânico' : 'Gerar link para o mecânico'}</button>
      {token && <a className="vl" href={`/m/${token}`} target="_blank" rel="noreferrer">Abrir a tela do mecânico</a>}
      {itens.some((i) => i.situacao !== 'ok') && <button onClick={async () => { if (await fazer(`/api/sdr/leads/${lead.id}/vistoria/orcamento`, {})) setAviso('Itens levados para o orçamento. Preencha os valores.'); }}>Levar itens para o orçamento</button>}
      {aviso && <small className="ok">{aviso}</small>}
    </div>
  );
}

type OsResumo = { id: string; leadId: string; numero: number; carro: string; placa: string; criadoEm: number; checkinEm?: number; enviadoEm?: number; respondidoEm?: number; prontoEm?: number; entregueEm?: number; valor?: number };
const DISPAROS: Record<string, string> = { lembrete: 'Lembrete de horário', adiado: 'Lembrete de serviço adiado', cobranca: 'Cobrança de orçamento', pesquisa: 'Pesquisa de satisfação', campanha: 'Campanha', reativacao: 'Chamado de retorno', avaliacao: 'Pedido de avaliação', orcamento: 'Orçamento enviado pelo WhatsApp', pronto: 'Aviso de carro pronto' };

function Historico({ lead }: { lead: Lead }) {
  const [ordens, setOrdens] = useState<OsResumo[]>([]);
  useEffect(() => { api('/api/sdr/os').then((d) => setOrdens(d.ordens.filter((o: OsResumo) => o.leadId === lead.id))).catch(() => {}); }, [lead.id]);
  const r = lead.rastro;
  const msgs = lead.mensagens as (typeof lead.mensagens[number] & { auto?: string; em: number })[];
  const primeira = msgs.find((m) => m.de === 'cliente' && !/^(Aprovei no link|Vi o orçamento e não)/.test(m.texto)), resposta = primeira && msgs.find((m) => m.de === 'oficina' && m.em >= primeira.em);
  const gasto = (lead.historico || []).reduce((t, h) => t + ((h as { valor?: number }).valor || 0), 0);
  const ev: { em: number; texto: string }[] = [{ em: lead.criadoEm, texto: `Chegou por ${lead.origem}${lead.anuncio ? ` · ${lead.anuncio}` : ''}` }];
  if (primeira) ev.push({ em: primeira.em, texto: 'Primeira mensagem do cliente' });
  if (resposta) ev.push({ em: resposta.em, texto: `Primeira resposta, em ${Math.max(1, Math.round((resposta.em - primeira!.em) / 60000))} min` });
  const agendadoEm = (lead as { agendadoEm?: number }).agendadoEm;
  if (agendadoEm) ev.push({ em: agendadoEm, texto: `Agendou${lead.agendamento ? ` para ${quando(lead.agendamento)}` : ' um horário'}` });
  if (lead.vistoria?.itens.length) ev.push({ em: lead.vistoria.itens[0].em, texto: `Vistoria: ${lead.vistoria.itens.length} itens registrados` });
  ordens.forEach((o) => {
    const n = `OS ${o.numero}`;
    ([[o.criadoEm, `${n} aberta · ${o.carro} ${o.placa}`], [o.checkinEm, `${n}: check-in concluído`], [o.enviadoEm, `${n}: orçamento enviado`], [o.respondidoEm, `${n}: cliente respondeu o orçamento`], [o.prontoEm, `${n}: carro pronto`], [o.entregueEm, `${n}: entregue · ${brl(o.valor || 0)}`]] as [number | undefined, string][]).forEach(([em, texto]) => em && ev.push({ em, texto }));
  });
  if (!ordens.length && lead.orcamento?.enviadoEm) ev.push({ em: lead.orcamento.enviadoEm, texto: `Orçamento de ${brl(lead.orcamento.itens.reduce((t, i) => t + i.valor, 0))} enviado` });
  if (!ordens.length && lead.orcamento && lead.orcamento.status !== 'pendente') ev.push({ em: lead.orcamento.atualizadoEm || 0, texto: lead.orcamento.status === 'aprovado' ? `Cliente aprovou ${brl(valorDe(lead))}` : 'Cliente recusou o orçamento' });
  msgs.forEach((m, i) => m.auto && DISPAROS[m.auto] && !(msgs[i - 1]?.auto === m.auto && m.em - msgs[i - 1].em < 60000) && ev.push({ em: m.em, texto: DISPAROS[m.auto] }));
  (lead.adiados || []).forEach((a) => ev.push({ em: a.em, texto: `Deixou "${a.nome}" para depois` }));
  (lead.historico || []).forEach((h) => { ev.push({ em: h.data, texto: `Serviço feito: ${h.servico}` }); const nota = (h as { nota?: number }).nota; if (nota !== undefined) ev.push({ em: h.data + 86400e3, texto: `Nota de satisfação: ${nota}` }); });
  const ord = ev.filter((x) => x.em).sort((a, b) => b.em - a.em);
  const origem: [string, string | undefined][] = [['Canal', lead.origem], ['Entrou por', r?.porta], ['Campanha', r?.campanha || lead.anuncio], ['Anúncio', r?.anuncio], ['ID do anúncio', r?.anuncioId], ['Código do link', r?.codigo], ['Parâmetros', r?.utm], ['Página', r?.link], ['Primeira frase', r?.primeira || (msgs[0]?.de === 'cliente' ? msgs[0].texto : undefined)]];
  return (
    <div className="orc hist">
      <h4>De onde veio</h4>
      <dl className="fd">{origem.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd style={{ overflowWrap: 'anywhere' }}>{v}</dd></div>)}</dl>
      <h4>Relação com a oficina</h4>
      <dl className="fd">
        <div><dt>Cliente desde</dt><dd>{new Date(lead.criadoEm).toLocaleDateString('pt-BR')}</dd></div>
        <div><dt>Serviços feitos</dt><dd>{lead.historico?.length || 0}</dd></div>
        <div><dt>Total gasto</dt><dd>{brl(gasto)}</dd></div>
      </dl>
      <h4>Linha do tempo</h4>
      <ol>{ord.map((x, i) => <li key={i}><time>{new Date(x.em).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</time><span>{x.texto}</span></li>)}</ol>
    </div>
  );
}

function LinkOrcamento({ lead, fazer }: { lead: Lead; fazer: Acao }) {
  const [aviso, setAviso] = useState('');
  const gerar = async (enviar = false) => (await api(`/api/sdr/leads/${lead.id}/link`, { enviar })).url as string;
  const copiar = async () => { try { const url = await gerar(); await navigator.clipboard.writeText(url); setAviso('Link copiado.'); } catch (x) { setAviso(x instanceof Error ? x.message : 'Não deu certo.'); } };
  const enviar = async () => { try { await gerar(true); setAviso('Link enviado na conversa.'); } catch (x) { setAviso(x instanceof Error ? x.message : 'Não deu certo.'); } };
  return (
    <div className="orc-link">
      <button onClick={() => void enviar()}>Enviar link ao cliente</button>
      <button onClick={() => void copiar()}>Copiar link</button>
      {lead.orcamento?.token && <a href={`/o/${lead.orcamento.token}`} target="_blank" rel="noreferrer">Ver como o cliente vê</a>}
      {aviso && <small>{aviso}</small>}
    </div>
  );
}

function Quadro({ e, abrir, fazer }: { e: Estado; abrir: (id: string) => void; fazer: Acao }) {
  const CORES: Record<string, string> = { chegou: '#db2777', atendimento: '#d97706', agendado: '#2563eb', oficina: '#0d9488', fechado: '#16a34a', perdido: '#64748b' };
  return (
    <div className="fq">
      {Object.entries(ETAPAS).map(([k, n]) => {
        const lista = e.leads.filter((l) => l.etapa === k);
        const soma = lista.reduce((t, l) => t + valorDe(l), 0);
        return (
          <section key={k} style={{ ['--cc' as string]: CORES[k] || '#64748b' }} onDragOver={(ev) => ev.preventDefault()} onDrop={(ev) => { const id = ev.dataTransfer.getData('lead'); if (id) void fazer(`/api/sdr/leads/${id}/dados`, { etapa: k }); }}>
            <header><h3>{n} <span>{lista.length}</span></h3><b>{brl(soma)}</b></header>
            <div className="fq-lista">
              {lista.map((l) => (
                <article key={l.id} data-tom={tom(l, e.agora)} draggable onDragStart={(ev) => ev.dataTransfer.setData('lead', l.id)}>
                  <button onClick={() => abrir(l.id)} title={k === 'perdido' && l.motivo ? `Motivo: ${l.motivo}` : l.origem}>
                    <span className="l1f"><b>{l.nome}</b>{l.orcamento && <strong>{brl(valorDe(l))}</strong>}</span>
                    <span className="ln">{[l.ficha.carro, l.ficha.ano].filter(Boolean).join(' ') || 'Carro não informado'}</span>
                    <span className="ln">{l.agendamento && k === 'agendado' ? quando(l.agendamento) : l.ficha.servico || l.ficha.problema || l.origem}</span>
                    <em>{situacao(l, e.agora)}</em>
                  </button>
                  <select aria-label={`Etapa de ${l.nome}`} value={l.etapa} onChange={(ev) => void fazer(`/api/sdr/leads/${l.id}/dados`, { etapa: ev.target.value })}>{Object.entries(ETAPAS).map(([v, t]) => <option key={v} value={v}>Mover: {t}</option>)}</select>
                </article>
              ))}
              {!lista.length && <p className="vazio">Ninguém aqui</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export { Agenda } from './Agenda';

import { Reativacao as ReativacaoPag } from './Reativacao';
export { Reativacao } from './Reativacao';

type FormBia = {
  tom: number; emoji: 'nunca' | 'pouco' | 'sempre'; usarNome: boolean; curtas: boolean; proibidas: string;
  pode: Record<string, boolean>; nunca: Record<string, boolean>; nuncaExtra: string; chamar: Record<string, boolean>; chamarExtra: string;
  preco: { modo: 'faixa' | 'presencial'; frase: string }; faq: { p: string; r: string }[]; extras: string;
};
type InfoBia = { modo: 'padrao' | 'form' | 'texto'; form: FormBia; texto: string; personalizado: boolean };
const POSSO: [string, string][] = [['precos', 'Passar valores aproximados (sempre em faixa)'], ['agendar', 'Agendar o cliente nos horários livres'], ['remarcar', 'Remarcar e cancelar agendamentos'], ['parcelamento', 'Explicar pagamento e parcelamento'], ['servicos', 'Explicar o que cada serviço inclui e o tempo médio'], ['endereco', 'Passar endereço e horário de funcionamento']];
const NUNCA: [string, string][] = [['prazo', 'Prometer prazo de entrega'], ['precoFinal', 'Dizer que o preço é fechado'], ['desconto', 'Dar desconto, brinde ou cortesia'], ['diagnostico', 'Dar diagnóstico por mensagem'], ['concorrente', 'Falar mal de outra oficina'], ['risco', 'Dizer que dá para rodar com problema de segurança']];
const CHAMAR: [string, string][] = [['reclamacao', 'Reclamação de serviço já feito'], ['garantia', 'Garantia acionada'], ['desconto', 'Pedido de desconto ou cortesia'], ['carroParado', 'Carro parado na rua / guincho'], ['irritado', 'Cliente irritado ou que cita Procon e advogado'], ['acidente', 'Acidente, batida ou seguro'], ['duvidaTecnica', 'Dúvida técnica que ela não sabe responder'], ['pedeHumano', 'Cliente pede para falar com uma pessoa'], ['audio', 'Áudio ou foto que ela não entende']];

function Marcas({ itens, valor, mudar, tom }: { itens: [string, string][]; valor: Record<string, boolean>; mudar: (v: Record<string, boolean>) => void; tom: 'ok' | 'no' | 'call' }) {
  return <div className="gb-marcas">{itens.map(([k, n]) => <button type="button" role="switch" aria-checked={Boolean(valor[k])} key={k} data-tom={tom} className={`tc${valor[k] ? ' on' : ''}`} onClick={() => mudar({ ...valor, [k]: !valor[k] })}><i>{valor[k] ? '✓' : ''}</i>{n}</button>)}</div>;
}

function Fluxo() {
  const passos: [string, string][] = [['Cliente chama', 'pelo anúncio, site ou WhatsApp'], ['Bia responde', '1 · jeito de falar'], ['Resolve sozinha', '2 · e respeita o que ela nunca faz (3)'], ['Chama uma pessoa', '4 · nos casos difíceis'], ['Cliente agenda', 'ou fecha o serviço']];
  return <ol className="gb-fluxo">{passos.map(([t, d], i) => <li key={t}><b>{t}</b><small>{d}</small>{i < passos.length - 1 && <em>›</em>}</li>)}</ol>;
}

function GuiaBia() {
  const [info, setInfo] = useState<InfoBia | null>(null);
  const [f, setF] = useState<FormBia | null>(null);
  const [txt, setTxt] = useState('');
  const [avancado, setAvancado] = useState(false);
  const [msg, setMsg] = useState('');
  const [testes, setTestes] = useState<{ pergunta: string; respostas: string[]; erro?: string }[] | null>(null);
  const [testando, setTestando] = useState(false);
  const aplicar = (r: InfoBia) => { setInfo(r); setF(r.form); setTxt(r.texto); setAvancado(r.modo === 'texto'); };
  useEffect(() => { void api('/api/sdr/guia').then((r: InfoBia) => aplicar(r)).catch((x) => setMsg(x.message)); }, []);
  const aviso = (t: string) => { setMsg(t); setTimeout(() => setMsg(''), 4000); };
  const enviar = async (corpo: object, ok: string) => { try { aplicar(await api('/api/sdr/guia', corpo) as InfoBia); aviso(ok); } catch (x) { setMsg(x instanceof Error ? x.message : 'Não deu certo.'); } };
  const testar = async () => {
    setTestando(true); setTestes(null); setMsg('');
    try { const r = await api('/api/sdr/guia/testar', avancado ? { texto: txt } : { form: f }) as { testes: { pergunta: string; respostas: string[]; erro?: string }[] }; setTestes(r.testes); } catch (x) { setMsg(x instanceof Error ? x.message : 'Não deu certo.'); }
    setTestando(false);
  };
  if (!f || !info) return <p className="of-vazio">Carregando…</p>;
  const up = (p: Partial<FormBia>) => setF({ ...f, ...p });
  const tomTxt = f.tom < 35 ? 'mais formal' : f.tom < 70 ? 'equilibrada' : 'bem descontraída';
  return (
    <>
      <p className="cf-modo">Situação: <b>{info.modo === 'padrao' ? 'usando o texto padrão do sistema' : info.modo === 'texto' ? 'texto personalizado (modo avançado)' : 'formulário guiado'}</b></p>
      <Fluxo />
      <p className="of-md-ajuda">Responda como se estivesse explicando para uma funcionária nova. Ao salvar, vale na próxima mensagem que a Bia enviar.</p>
      {!avancado ? (
        <div className="gb">
          <section className="gb-voz"><h3><span>1</span> Jeito de falar</h3>
            <div className="gb-tom">
              <div className="gb-tom-t"><span>Formal</span><b>{tomTxt}</b><span>Descontraída</span></div>
              <input type="range" aria-label="Tom" min={0} max={100} value={f.tom} style={{ ['--p' as string]: `${f.tom}%` }} onChange={(ev) => up({ tom: +ev.target.value })} />
            </div>
            <div className="gb-lado">
              <div className="gb-seg" role="radiogroup" aria-label="Emojis">
                <span className="rot">Emojis</span>
                <div>{([['nunca', '😐', 'Nunca'], ['pouco', '🙂', 'Às vezes'], ['sempre', '😄', 'Sempre']] as const).map(([k, em, n]) => <button type="button" role="radio" aria-checked={f.emoji === k} className={f.emoji === k ? 'on' : ''} key={k} onClick={() => up({ emoji: k })}><i>{em}</i>{n}</button>)}</div>
              </div>
              <div className="gb-sws">
                <button type="button" role="switch" aria-checked={f.usarNome} className={`sw${f.usarNome ? ' on' : ''}`} onClick={() => up({ usarNome: !f.usarNome })}><i /><span>Chamar o cliente pelo nome</span></button>
                <button type="button" role="switch" aria-checked={f.curtas} className={`sw${f.curtas ? ' on' : ''}`} onClick={() => up({ curtas: !f.curtas })}><i /><span>Mensagens curtas</span></button>
              </div>
            </div>
            <label className="cf-f"><span>Palavras que ela nunca deve usar</span><input placeholder="separe por vírgula" value={f.proibidas} onChange={(ev) => up({ proibidas: ev.target.value })} /></label>
          </section>
          <section className="ok"><h3><span>2</span> O que ela pode fazer sozinha</h3><Marcas tom="ok" itens={POSSO} valor={f.pode} mudar={(v) => up({ pode: v })} /></section>
          <section className="no"><h3><span>3</span> O que ela nunca faz</h3><Marcas tom="no" itens={NUNCA} valor={f.nunca} mudar={(v) => up({ nunca: v })} />
            <label>Mais alguma coisa que ela nunca deve fazer? (uma por linha)<textarea rows={2} value={f.nuncaExtra} onChange={(ev) => up({ nuncaExtra: ev.target.value })} /></label></section>
          <section className="call"><h3><span>4</span> Quando chamar uma pessoa</h3><Marcas tom="call" itens={CHAMAR} valor={f.chamar} mudar={(v) => up({ chamar: v })} />
            <label>Outras situações (uma por linha)<textarea rows={2} value={f.chamarExtra} onChange={(ev) => up({ chamarExtra: ev.target.value })} /></label></section>
          <section className="gb-preco"><h3><span>5</span> Como falar de preço</h3>
            <div className="gb-op">
              <button type="button" role="radio" aria-checked={f.preco.modo === 'faixa'} className={f.preco.modo === 'faixa' ? 'on' : ''} onClick={() => up({ preco: { ...f.preco, modo: 'faixa' } })}><b>Sempre uma faixa</b><small>"Fica entre R$ 180 e R$ 380"</small></button>
              <button type="button" role="radio" aria-checked={f.preco.modo === 'presencial'} className={f.preco.modo === 'presencial' ? 'on' : ''} onClick={() => up({ preco: { ...f.preco, modo: 'presencial' } })}><b>Só depois de avaliar</b><small>"Preciso ver o carro antes"</small></button>
            </div>
            <label className="cf-f"><span>Frase para lembrar que o valor pode mudar</span><input value={f.preco.frase} onChange={(ev) => up({ preco: { ...f.preco, frase: ev.target.value } })} /></label></section>
          <section><h3><span>6</span> Respostas para dúvidas comuns</h3>
            {f.faq.map((x, i) => (
              <div className="gb-faq" key={i}>
                <input placeholder="Pergunta do cliente" value={x.p} onChange={(ev) => up({ faq: f.faq.map((y, j) => (j === i ? { ...y, p: ev.target.value } : y)) })} />
                <input placeholder="Como a Bia deve responder" value={x.r} onChange={(ev) => up({ faq: f.faq.map((y, j) => (j === i ? { ...y, r: ev.target.value } : y)) })} />
                <button aria-label="Remover" className="x" onClick={() => up({ faq: f.faq.filter((_, j) => j !== i) })}><X size={14} /></button>
              </div>
            ))}
            <button className="gb-add" onClick={() => up({ faq: [...f.faq, { p: '', r: '' }] })}><Plus size={14} /> Adicionar pergunta</button></section>
          <section><h3><span>7</span> Regras extras</h3><label>Qualquer outra orientação, em texto normal<textarea rows={3} value={f.extras} onChange={(ev) => up({ extras: ev.target.value })} /></label></section>
        </div>
      ) : (
        <>
          <p className="of-md-ajuda">Modo avançado: você edita o texto exato (Markdown) que a Bia lê. Enquanto estiver assim, o formulário não é usado.</p>
          <textarea className="of-md" spellCheck={false} value={txt} onChange={(ev) => setTxt(ev.target.value)} aria-label="Regras de atendimento em Markdown" />
        </>
      )}
      <p className="of-md-rodape gb-rod">
        {!avancado
          ? <button className="cf-btn" onClick={() => void enviar({ form: f }, 'Salvo. A Bia já usa estas regras.')}>Salvar regras</button>
          : <button className="forte" disabled={txt === info.texto} onClick={() => void enviar({ texto: txt }, 'Texto salvo. A Bia já usa o novo texto.')}>Salvar texto</button>}
        <button onClick={() => void testar()} disabled={testando}>{testando ? 'Testando…' : 'Testar a Bia'}</button>
        {!avancado ? <button onClick={() => { setTxt(info.personalizado ? info.texto : txt); setAvancado(true); }}>Modo avançado (texto)</button> : <button onClick={() => { if (window.confirm('Voltar ao formulário? O texto editado à mão será substituído ao salvar o formulário.')) { setAvancado(false); } }}>Voltar ao formulário</button>}
        <button onClick={() => { if (window.confirm('Voltar ao padrão do sistema? Suas regras serão apagadas.')) void enviar({ texto: '' }, 'Voltou ao padrão.'); }} disabled={!info.personalizado}>Restaurar padrão</button>
        {msg && <span role="status">{msg}</span>}
      </p>
      {testes && (
        <div className="gb-teste">
          <b>Como a Bia responderia agora (teste, nada foi enviado):</b>
          {testes.map((t, i) => <div key={i}><p className="gb-q">{t.pergunta}</p>{t.erro ? <p className="of-erro">{t.erro}</p> : t.respostas.map((r, j) => <p className="gb-r" key={j}>{r}</p>)}</div>)}
        </div>
      )}
    </>
  );
}

const precoTxt = (a: number, b: number) => (a && b > a ? `R$ ${a.toLocaleString('pt-BR')} a R$ ${b.toLocaleString('pt-BR')}` : a ? `R$ ${a.toLocaleString('pt-BR')}` : '');
export function MinhaOficina({ e, fazer }: { e: Estado; fazer: Acao }) {
  // Cópia local: a atualização automática não apaga o que está sendo digitado.
  const [o, setO] = useState(e.oficina);
  const [c, setC] = useState(e.config);
  const [ok, setOk] = useState('');
  const salvar = async () => {
    setOk('');
    if ((await fazer('/api/sdr/oficina', o)) && (await fazer('/api/sdr/config', { abre: c.abre, fecha: c.fecha, followups: c.followups, reativacao: c.reativacao, adiado: c.adiado, meta: c.meta, avaliacao: c.avaliacao }))) setOk('Salvo.');
  };
  const servico = (i: number, k: keyof Servico, v: string) => setO({ ...o, servicos: o.servicos.map((s, j) => (j === i ? { ...s, [k]: v } : s)) });
  return (
    <div className="of-caixa of-form">
      <h2>Dados da oficina</h2>
      {[['nome', 'Nome'], ['atendente', 'Nome da atendente'], ['endereco', 'Endereço'], ['horario', 'Horário da oficina'], ['pagamento', 'Pagamento'], ['garantia', 'Garantia'], ['regras', 'Regras de orçamento']].map(([k, n]) => (
        <label key={k}>{n}<input value={o[k] || ''} onChange={(ev) => setO({ ...o, [k]: ev.target.value })} /></label>
      ))}
      <GuiaBia />
      <h2>Serviços e preços <small className="of-md-tag">a Bia sempre fala em faixa: de X até Y</small></h2>
      {o.servicos.map((s, i) => (
        <div className="of-linha" key={i}>
          <input aria-label="Serviço" placeholder="Serviço" value={s.nome} onChange={(ev) => servico(i, 'nome', ev.target.value)} />
          <input aria-label="Preço de" type="number" min={0} placeholder="De R$" value={faixaDe(s.preco)[0] || ''} onChange={(ev) => servico(i, 'preco', precoTxt(Number(ev.target.value), faixaDe(s.preco)[1]))} />
          <input aria-label="Preço até" type="number" min={0} placeholder="Até R$" value={faixaDe(s.preco)[1] || ''} onChange={(ev) => servico(i, 'preco', precoTxt(faixaDe(s.preco)[0], Number(ev.target.value)))} />
          <input aria-label="Tempo" placeholder="Tempo" value={s.tempo} onChange={(ev) => servico(i, 'tempo', ev.target.value)} />
          <input aria-label="Como explicar" placeholder="Como explicar" value={s.explicar} onChange={(ev) => servico(i, 'explicar', ev.target.value)} />
          <button onClick={() => setO({ ...o, servicos: o.servicos.filter((_, j) => j !== i) })}>×</button>
        </div>
      ))}
      <button onClick={() => setO({ ...o, servicos: [...o.servicos, { nome: '', preco: '', tempo: '', explicar: '' }] })}>Adicionar serviço</button>
      <h2>Automação</h2>
      <p>A IA atende das <input type="number" value={c.abre} onChange={(ev) => setC({ ...c, abre: +ev.target.value })} /> às <input type="number" value={c.fecha} onChange={(ev) => setC({ ...c, fecha: +ev.target.value })} /> h</p>
      <p>Follow-up (minutos de silêncio antes de cada tentativa): {c.followups.map((v, i) => <input key={i} type="number" value={v} onChange={(ev) => setC({ ...c, followups: c.followups.map((x, j) => (j === i ? +ev.target.value : x)) })} />)} <small>1440 = 1 dia</small></p>
      <p>Reativação (meses): {Object.entries(c.reativacao).map(([k, v]) => <label className="of-mes" key={k}>{k} <input type="number" value={v} onChange={(ev) => setC({ ...c, reativacao: { ...c.reativacao, [k]: +ev.target.value } })} /></label>)}</p>
      <h2>Metas e pós-venda</h2>
      <p>Meta de faturamento do mês: R$ <input type="number" min={0} step={500} value={c.meta || 0} onChange={(ev) => setC({ ...c, meta: +ev.target.value })} /> <small>0 = sem meta</small></p>
      <p>Lembrar do serviço que o cliente deixou para depois, após <input type="number" min={1} value={c.adiado} onChange={(ev) => setC({ ...c, adiado: +ev.target.value })} /> dias</p>
      <p>Pedir avaliação <input type="number" min={1} value={c.avaliacao?.horas ?? 24} onChange={(ev) => setC({ ...c, avaliacao: { ...c.avaliacao, horas: +ev.target.value } })} /> horas depois da venda. Link do Google: <input style={{ width: 280 }} placeholder="cole o link de avaliação" value={c.avaliacao?.link || ''} onChange={(ev) => setC({ ...c, avaliacao: { ...c.avaliacao, link: ev.target.value } })} /> <small>sem link, não envia</small></p>
      <p><button className="forte" onClick={() => void salvar()}>Salvar</button> {ok}</p>
    </div>
  );
}

export type Funcao = 'dono' | 'atendente' | 'mecanico';
type Pessoa = { id: string; nome: string; funcao: Funcao; telefone: string; ativo: boolean; usuario?: string; abas?: Aba[] };
export const FUNCOES: Record<Funcao, { nome: string; abas: Aba[]; resumo: string }> = {
  dono: { nome: 'Dono', abas: ['dashboard', 'os', 'patio', 'conversas', 'quadro', 'agenda', 'retornos', 'ajustes'], resumo: 'Vê tudo, inclusive faturamento, e mexe nas configurações.' },
  atendente: { nome: 'Atendente', abas: ['os', 'patio', 'conversas', 'quadro', 'agenda', 'retornos'], resumo: 'Conversas, funil, agenda e reativação. Não vê faturamento nem configurações.' },
  mecanico: { nome: 'Mecânico', abas: ['os', 'patio', 'agenda'], resumo: 'Só o pátio e a agenda do dia.' },
};
const MATRIZ: [Aba, string][] = [['dashboard', 'Dashboard (faturamento)'], ['os', 'Ordens de serviço'], ['patio', 'Pátio e elevadores'], ['conversas', 'Conversas'], ['quadro', 'Funil de vendas'], ['agenda', 'Agendamentos'], ['retornos', 'Reativação'], ['ajustes', 'Configurações']];

const pessoaNova = () => ({ id: '', nome: '', funcao: 'mecanico' as Funcao, telefone: '', ativo: true, usuario: '', abas: [...FUNCOES.mecanico.abas], novaSenha: '' });

function Equipe({ dono }: { dono: boolean }) {
  const [lista, setLista] = useState<Pessoa[]>([]);
  const [ed, setEd] = useState<(Pessoa & { novaSenha: string }) | null>(null);
  const [erro, setErro] = useState('');
  const carregar = useCallback(() => api('/api/sdr/equipe').then(setLista).catch((x) => setErro(x.message)), []);
  useEffect(() => { void carregar(); }, [carregar]);
  const enviar = async (corpo: object) => { try { setErro(''); setLista(await api('/api/sdr/equipe', corpo)); return true; } catch (x) { setErro(x instanceof Error ? x.message : 'Não deu certo.'); return false; } };
  const funcs = Object.keys(FUNCOES) as Funcao[];
  const nomeTela = (a: Aba) => MATRIZ.find(([k]) => k === a)?.[1] || a;
  return (
    <>
      {erro && !ed && <p role="alert" className="of-erro">{erro}</p>}
      <section className="cf-card">
        <h3><Users size={16} /> Quem acessa o sistema</h3>
        <p className="cf-dica">Cada pessoa entra com o próprio usuário e senha e vê só as telas marcadas.{!dono && ' Só o dono pode mudar.'}</p>
        <div className="eq-lista">
          {lista.map((p) => (
            <article key={p.id} className={p.ativo ? '' : 'off'}>
              <i style={{ background: cor(p.nome) }}>{p.nome.slice(0, 1).toUpperCase()}</i>
              <div><b>{p.nome}</b><small>{p.funcao === 'dono' && !p.usuario ? 'Entra com o login principal (admin)' : p.usuario ? `${FUNCOES[p.funcao].nome} · usuário ${p.usuario}` : 'Ainda sem usuário e senha'}{!p.ativo && ' · pausado'}</small>
                {!!p.usuario && <p>{(p.abas || []).map((a) => <em key={a}>{nomeTela(a)}</em>)}</p>}
              </div>
              {dono && !(p.funcao === 'dono' && !p.usuario) && <button onClick={() => { setErro(''); setEd({ ...pessoaNova(), ...p, abas: p.abas?.length ? p.abas : [...FUNCOES[p.funcao].abas], usuario: p.usuario || '', novaSenha: '' }); }}>Editar</button>}
            </article>
          ))}
        </div>
        {dono && <button className="forte eq-novo" onClick={() => { setErro(''); setEd(pessoaNova()); }}><Plus size={15} /> Criar login</button>}
      </section>
      {ed && (
        <div className="folha-fundo" onClick={() => setEd(null)}>
          <form className="folha eq-form" role="dialog" aria-label="Login" onClick={(ev) => ev.stopPropagation()} onSubmit={async (ev) => { ev.preventDefault(); if (await enviar(ed)) setEd(null); }}>
            <h3>{ed.id ? 'Editar login' : 'Novo login'}</h3>
            <label>Nome<input autoFocus required value={ed.nome} placeholder="Ex.: Mecânico João" onChange={(ev) => setEd({ ...ed, nome: ev.target.value })} /></label>
            <div className="eq-2">
              <label>Usuário<input required value={ed.usuario} autoCapitalize="none" placeholder="joao" onChange={(ev) => setEd({ ...ed, usuario: ev.target.value.toLowerCase().replace(/\s/g, '') })} /></label>
              <label>Senha<input value={ed.novaSenha} required={!ed.id || !lista.find((p) => p.id === ed.id)?.usuario} placeholder={ed.id ? 'Deixe vazio para manter' : 'Mínimo 4'} onChange={(ev) => setEd({ ...ed, novaSenha: ev.target.value })} /></label>
            </div>
            <label>Função<select value={ed.funcao} onChange={(ev) => { const f = ev.target.value as Funcao; setEd({ ...ed, funcao: f, abas: [...FUNCOES[f].abas] }); }}>{funcs.map((f) => <option key={f} value={f}>{FUNCOES[f].nome}</option>)}</select></label>
            <label>O que essa pessoa vê</label>
            <div className="eq-telas">{MATRIZ.map(([a, n]) => { const on = ed.abas!.includes(a); return <button type="button" key={a} className={on ? 'on' : ''} aria-pressed={on} onClick={() => setEd({ ...ed, abas: on ? ed.abas!.filter((x) => x !== a) : [...ed.abas!, a] })}><Check size={14} />{n}</button>; })}</div>
            {erro && <p role="alert" className="of-erro">{erro}</p>}
            <footer>
              {ed.id && <button type="button" className="eq-x" onClick={async () => { if (window.confirm(`Remover ${ed.nome}?`) && await enviar({ acao: 'remover', id: ed.id })) setEd(null); }}>Remover</button>}
              {ed.id && <button type="button" onClick={() => setEd({ ...ed, ativo: !ed.ativo })}>{ed.ativo ? 'Pausar acesso' : 'Reativar acesso'}</button>}
              <button type="button" onClick={() => setEd(null)}>Cancelar</button>
              <button className="forte">Salvar</button>
            </footer>
          </form>
        </div>
      )}
    </>
  );
}

function WhatsApp({ e, fazer }: { e: Estado; fazer: Acao }) {
  const [w, setW] = useState<{ status: string; qrDataUrl: string | null; lastError?: string } | null>(null);
  useEffect(() => {
    const ver = () => api('/api/sdr/whatsapp').then(setW).catch(() => {});
    void ver();
    const t = setInterval(ver, 3000);
    return () => clearInterval(t);
  }, []);
  const [tel, setTel] = useState('');
  const [codigo, setCodigo] = useState('');
  const [erroCod, setErroCod] = useState('');
  const gerar = async () => {
    setErroCod(''); setCodigo('');
    try { const r = await api('/api/sdr/whatsapp/codigo', { telefone: tel }) as { codigo: string }; setCodigo(r.codigo); } catch (x) { setErroCod(x instanceof Error ? x.message : 'Não deu certo.'); }
  };
  const status = w?.status === 'connected' ? 'Conectado' : w?.status === 'qr' ? 'Aguardando leitura' : w?.status === 'connecting' ? 'Conectando…' : 'Desconectado';
  return (
    <div className="of-caixa">
      <section className="meta-api">
        <header><h2>WhatsApp oficial (Meta)</h2><em>Ainda não ligado</em></header>
        <p>É o que libera botão de verdade, templates aprovados e disparos em quantidade. A conexão será em três passos:</p>
        <ol>
          <li><b>Entrar</b> com o login do Facebook da oficina</li>
          <li><b>Informar o número</b> que vai atender</li>
          <li><b>Digitar o código</b> que chega por SMS ou ligação</li>
        </ol>
        <button className="forte" disabled>Entrar com a Meta</button>
        <small>O botão libera quando o aplicativo da Meta estiver aprovado para o sistema.</small>
      </section>
      <h2>Conexão simples, para testar (QR ou código)</h2>
      <p>Situação: <b>{status}</b> {w?.lastError}</p>
      {w?.status !== 'connected' && (
        <div className="wa-con">
          <div className="wa-opc">
            <b>1. Pelo QR Code</b>
            <ol><li>No celular, abra o WhatsApp.</li><li>Toque em <b>Aparelhos conectados</b> e depois em <b>Conectar um aparelho</b>.</li><li>Aponte a câmera para o código ao lado.</li></ol>
            {w?.qrDataUrl ? <img width={220} src={w.qrDataUrl} alt="QR Code para conectar o WhatsApp" /> : <p className="of-vazio">Clique em Conectar para gerar o QR.</p>}
          </div>
          <div className="wa-opc">
            <b>2. Pelo código (sem câmera)</b>
            <ol><li>Clique em <b>Conectar</b> e informe o número do WhatsApp da oficina.</li><li>No celular: <b>Aparelhos conectados → Conectar um aparelho → Conectar com número de telefone</b>.</li><li>Digite o código que aparecer aqui.</li></ol>
            <p><input inputMode="numeric" placeholder="DDD + número, só números" value={tel} onChange={(ev) => setTel(ev.target.value.replace(/\D/g, ''))} /> <button onClick={() => void gerar()} disabled={tel.length < 10}>Gerar código</button></p>
            {codigo && <p className="wa-cod">{codigo.replace(/(.{4})(.+)/, '$1-$2')}</p>}
            {erroCod && <p role="alert" className="of-erro">{erroCod}</p>}
          </div>
        </div>
      )}
      <p>
        <button className="forte" onClick={() => void fazer('/api/sdr/whatsapp/conectar')}>{w?.status === 'connected' ? 'Reconectar' : 'Conectar'}</button>{' '}
        <button onClick={() => void fazer('/api/sdr/whatsapp/desconectar')}>Desconectar</button>
      </p>
      <h2>IA no WhatsApp</h2>
      <p>Ligada, a IA responde <b>toda mensagem nova</b> que chegar nesse número, inclusive de amigos e fornecedores. Use um número só da oficina.</p>
      <button className="forte" onClick={() => (e.config.whatsapp || window.confirm('A IA vai responder toda mensagem nova neste número. Ligar?')) && void fazer('/api/sdr/config', { whatsapp: !e.config.whatsapp })}>{e.config.whatsapp ? 'Desligar a IA' : 'Ligar a IA'}</button>
    </div>
  );
}
