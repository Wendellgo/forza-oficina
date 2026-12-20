import React, { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, BadgeCheck, CircleDollarSign, FileText, Percent, Receipt, SlidersHorizontal, Users, X } from 'lucide-react';
import { ResumoPatio } from './Patio';
import { brl, situacao, tom, valorDe, type Estado, type Lead } from './Oficina';
import { AreaChart, BarraEmpilhada, Blocos, Colunas, CORES, FunilGrafico, MapaDeCalor, Medidor, Sparkline, type Coluna, type Etapa, type Fatia } from './Graficos';

const DIA = 864e5;
// Blocos do relatório: o cliente liga e desliga em "Personalizar" (a escolha fica neste aparelho).
const CARDS: [string, string][] = [['fat', 'Faturamento'], ['orc', 'Em orçamento'], ['tk', 'Ticket médio'], ['ap', 'Aprovação'], ['ld', 'Leads novos'], ['cv', 'Conversão']];
const BLOCOS: [string, string, boolean][] = [['meta', 'Meta do mês', true], ['funil', 'Funil de vendas', true], ['servico', 'Receita por serviço', true], ['patio', 'Resumo do pátio', true], ['precisam', 'Precisam de você', false], ['agenda', 'Agenda de hoje', false], ['parados', 'Orçamentos parados', false], ['perdida', 'Receita perdida', false], ['leads', 'Leads e faturamento', false], ['origem', 'Origem dos leads', false], ['desempenho', 'Desempenho', false], ['chegam', 'Quando os leads chegam', false]];
const PADRAO: Record<string, boolean> = Object.fromEntries([...CARDS.map(([k]) => [k, true]), ...BLOCOS.map(([k, , v]) => [k, v])]);
const lerEscolha = () => { try { return { ...PADRAO, ...JSON.parse(localStorage.getItem('relatorio') || '{}') }; } catch { return PADRAO; } };
const PRESETS: [string, string][] = [['hoje', 'Hoje'], ['7', '7 dias'], ['15', '15 dias'], ['30', '30 dias'], ['90', '90 dias'], ['mes', 'Este mês'], ['mespassado', 'Mês passado'], ['custom', 'Personalizado']];
const soma = (ls: Lead[]) => ls.reduce((t, l) => t + valorDe(l), 0);
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const inicioDia = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dataIso = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const grupo = (ls: Lead[], chave: (l: Lead) => string) => { const m = new Map<string, Lead[]>(); ls.forEach((l) => { const k = chave(l) || 'Sem informação'; m.set(k, [...(m.get(k) || []), l]); }); return [...m.entries()]; };

function faixa(p: string, agora: number, de: string, ate: string): [number, number] {
  const hoje0 = inicioDia(agora), d = new Date(agora);
  if (p === 'hoje') return [hoje0, agora];
  if (p === 'mes') return [new Date(d.getFullYear(), d.getMonth(), 1).getTime(), agora];
  if (p === 'mespassado') return [new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(), new Date(d.getFullYear(), d.getMonth(), 1).getTime() - 1];
  if (p === 'custom') { const a = de ? new Date(`${de}T00:00:00`).getTime() : hoje0 - 29 * DIA; const b = ate ? new Date(`${ate}T23:59:59`).getTime() : agora; return [Math.min(a, b), Math.max(a, b)]; }
  return [agora - Number(p) * DIA, agora];
}

function metricas(leads: Lead[], ini: number, fim: number) {
  const novos = leads.filter((l) => l.criadoEm >= ini && l.criadoEm <= fim);
  const vendidos = leads.filter((l) => l.etapa === 'fechado' && (l.fechadoEm || l.criadoEm) >= ini && (l.fechadoEm || l.criadoEm) <= fim);
  const decididos = leads.filter((l) => l.orcamento && l.orcamento.status !== 'pendente' && (l.orcamento.atualizadoEm || 0) >= ini && (l.orcamento.atualizadoEm || 0) <= fim);
  const aprov = decididos.filter((l) => l.orcamento!.status === 'aprovado');
  const fat = soma(vendidos);
  return { novos, vendidos, decididos, aprov, fat, ticket: vendidos.length ? fat / vendidos.length : 0, taxa: pct(aprov.length, decididos.length), conv: pct(vendidos.length, novos.length) };
}

function Delta({ atual, antes, inverso }: { atual: number; antes: number; inverso?: boolean }) {
  if (!antes && !atual) return <span className="dl z">—</span>;
  if (!antes) return <span className="dl up">novo</span>;
  const v = Math.round(((atual - antes) / antes) * 100);
  const bom = inverso ? v <= 0 : v >= 0;
  return <span className={`dl ${v === 0 ? 'z' : bom ? 'up' : 'dn'}`}>{v > 0 ? <ArrowUpRight size={11} /> : v < 0 ? <ArrowDownRight size={11} /> : null}{Math.abs(v)}%</span>;
}

type Gaveta = { titulo: string; sub?: string; leads: Lead[]; extra?: React.ReactNode; valor?: boolean } | null;

function MetaDoMes({ e, leads }: { e: Estado; leads: Lead[] }) {
  const agora = e.agora, d = new Date(agora);
  const ini = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const diasMes = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const feitos = Math.max(1, d.getDate());
  const fat = soma(leads.filter((l) => l.etapa === 'fechado' && (l.fechadoEm || l.criadoEm) >= ini));
  const meta = e.config.meta || 0;
  const proj = (fat / feitos) * diasMes;
  if (!meta) return <section className="pn meta"><h2>Meta do mês</h2><p className="of-vazio">Defina uma meta em Configurações → Metas e pós-venda para acompanhar o ritmo do mês. Faturado até agora: <b>{brl(fat)}</b>.</p></section>;
  const p = Math.min(100, pct(fat, meta));
  return (
    <section className="pn meta meta-mini">
      <div className="meta-l"><h2>Meta do mês</h2><b>{brl(fat)}</b><span>de {brl(meta)} · {p}%</span><em>faltam {brl(Math.max(0, meta - fat))} em {diasMes - d.getDate()} dias</em></div>
      <div className="meta-b"><u style={{ width: `${p}%` }} /><i style={{ left: `${Math.min(100, (feitos / diasMes) * 100)}%` }} title={`Onde deveria estar hoje. Projeção no ritmo atual: ${brl(proj)}`} /></div>
    </section>
  );
}

export function Dashboard({ e, abrir, ir }: { e: Estado; abrir: (id: string) => void; ir: (a: any) => void }) {
  const [preset, setPreset] = useState('30');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [origem, setOrigem] = useState('');
  const [gaveta, setGaveta] = useState<Gaveta>(null);
  const [ver, setVer] = useState<Record<string, boolean>>(lerEscolha);
  const [personalizar, setPersonalizar] = useState(false);
  const mudar = (novo: Record<string, boolean>) => { setVer(novo); localStorage.setItem('relatorio', JSON.stringify(novo)); };
  const chave = (k: string, n: string) => <label key={k}>{n}<input type="checkbox" checked={ver[k]} onChange={() => mudar({ ...ver, [k]: !ver[k] })} /></label>;
  const agora = e.agora;
  const [ini, fim] = faixa(preset, agora, de, ate);
  const leads = useMemo(() => (origem ? e.leads.filter((l) => l.origem === origem) : e.leads), [e.leads, origem]);
  const m = metricas(leads, ini, fim);
  const dur = fim - ini;
  const ant = metricas(leads, ini - dur - 1, ini - 1);

  // série por dia (ou por semana em períodos longos)
  const dias = Math.max(1, Math.ceil((fim - inicioDia(ini)) / DIA));
  const passo = dias > 60 ? 7 : 1;
  const nb = Math.max(2, Math.ceil(dias / passo));
  const t0 = inicioDia(ini);
  const serie = Array.from({ length: nb }, (_, k) => {
    const a = t0 + k * passo * DIA, b = a + passo * DIA;
    const v = leads.filter((l) => l.etapa === 'fechado' && (l.fechadoEm || 0) >= a && (l.fechadoEm || 0) < b);
    return { rotulo: new Date(a).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }), a: leads.filter((l) => l.criadoEm >= a && l.criadoEm < b).length, b: soma(v), n: v.length };
  });

  const pend = leads.filter((l) => l.orcamento?.status === 'pendente' && !['fechado', 'perdido'].includes(l.etapa)).sort((a, b) => valorDe(b) - valorDe(a));
  const perdidoRecusado = leads.filter((l) => l.orcamento?.status === 'recusado' || l.etapa === 'perdido');
  const hoje = new Date(agora).toDateString();
  const deHoje = leads.filter((l) => l.agendamento && new Date(l.agendamento).toDateString() === hoje && ['agendado', 'oficina'].includes(l.etapa)).sort((a, b) => a.agendamento!.localeCompare(b.agendamento!));
  const precisam = leads.filter((l) => l.precisaHumano || (l.pausado && l.mensagens.at(-1)?.de === 'cliente'));
  const hora = (v: string | number) => new Date(v).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  // funil acumulado: largura de cada fase = quantos leads do período chegaram até ali
  const base = m.novos;
  const idx = (l: Lead) => ['chegou', 'atendimento', 'agendado', 'oficina', 'fechado'].indexOf(l.etapa);
  const f1 = base.filter((l) => idx(l) >= 1 || l.etapa === 'perdido');
  const f2 = base.filter((l) => l.orcamento);
  const f3 = base.filter((l) => idx(l) >= 2 || l.orcamento?.status === 'aprovado');
  const f4 = base.filter((l) => idx(l) >= 3);
  const f5 = base.filter((l) => l.etapa === 'fechado');
  const grupos: [string, string, Lead[], string][] = [['leads', 'Novos leads', base, '#e5313b'], ['atend', 'Em atendimento', f1, '#f5a524'], ['agenda', 'Agendados', f3, '#4d8dff'], ['orc', 'Orçamento enviado', f2, '#4da3ff'], ['oficina', 'Na oficina', f4, '#2dd4bf'], ['vendido', 'Vendidos', f5, '#3ecf8e']];
  const etapas: Etapa[] = grupos.map(([chave, nome, ls, cor]) => ({ chave, nome, qtd: ls.length, valor: chave === 'leads' || chave === 'atend' ? 0 : soma(ls), cor }));
  const abreFunil = (chave: string) => { const g = grupos.find((x) => x[0] === chave)!; setGaveta({ titulo: g[1], sub: `Leads do período que chegaram até esta etapa`, leads: g[2], valor: true }); };

  const porOrigem = grupo(m.novos, (l) => l.origem).sort((a, b) => b[1].length - a[1].length);
  const fOrigem: Fatia[] = porOrigem.map(([nome, ls], i) => ({ nome, valor: ls.length, cor: CORES[i % CORES.length], onClick: () => setGaveta({ titulo: `Origem: ${nome}`, sub: `${ls.filter((l) => l.etapa === 'fechado').length} vendas · ${pct(ls.filter((l) => l.etapa === 'fechado').length, ls.length)}% de conversão`, leads: ls }) }));
  const colOrigem: Coluna[] = fOrigem.map((f, i) => { const ls = porOrigem[i][1]; const v = ls.filter((l) => l.etapa === 'fechado').length; return { nome: f.nome.replace('Anúncio Facebook/Instagram', 'Anúncio').replace('Indicação / direto', 'Indicação'), valor: f.valor, cor: f.cor, nota: `${v} ${v === 1 ? 'venda' : 'vendas'}`, onClick: f.onClick }; });
  const porServico = grupo(m.vendidos, (l) => l.ficha.servico || l.ficha.problema).sort((a, b) => soma(b[1]) - soma(a[1]));
  const fServico: Fatia[] = porServico.slice(0, 6).map(([nome, ls], i) => ({ nome, valor: soma(ls), texto: brl(soma(ls)), cor: CORES[(i + 2) % CORES.length], onClick: () => setGaveta({ titulo: `Serviço: ${nome}`, leads: ls, valor: true }) }));
  const aging = [['Hoje', 0, 0], ['1–3 dias', 1, 3], ['4–7 dias', 4, 7], ['+7 dias', 8, 999]].map(([nome, a, b], i) => { const ls = pend.filter((l) => { const d = Math.floor((agora - (l.orcamento!.enviadoEm || agora)) / DIA); return d >= (a as number) && d <= (b as number); }); return { nome: nome as string, valor: soma(ls), texto: brl(soma(ls)), cor: ['#3ecf8e', '#f5a524', '#fb923c', '#f2555a'][i], onClick: () => setGaveta({ titulo: `Orçamentos parados: ${nome}`, leads: ls, valor: true }) } as Fatia; });

  const cards = [
    { k: 'fat', ic: CircleDollarSign, t: 'Faturamento', v: brl(m.fat), s: `${m.vendidos.length} ${m.vendidos.length === 1 ? 'venda' : 'vendas'}`, c: 'verde', a: m.fat, b: ant.fat, sp: serie.map((s) => s.b), open: () => setGaveta({ titulo: 'Faturamento', sub: `${brl(m.fat)} em ${m.vendidos.length} vendas`, leads: m.vendidos, valor: true, extra: <><h3>Receita por serviço</h3><Blocos itens={fServico} formato={brl} /></> }) },
    { k: 'orc', ic: FileText, t: 'Em orçamento', v: brl(soma(pend)), s: `${pend.length} aguardando`, c: 'ambar', a: soma(pend), b: 0, sp: aging.map((x) => x.valor), semDelta: true, open: () => setGaveta({ titulo: 'Orçamentos aguardando aprovação', sub: `${brl(soma(pend))} parados com o cliente`, leads: pend, valor: true, extra: <><h3>Há quanto tempo estão parados</h3><BarraEmpilhada faixas={aging} formato={brl} /></> }) },
    { k: 'tk', ic: Receipt, t: 'Ticket médio', v: brl(m.ticket), s: 'por serviço vendido', c: 'azul', a: m.ticket, b: ant.ticket, sp: serie.map((s) => (s.n ? s.b / s.n : 0)), open: () => setGaveta({ titulo: 'Ticket médio', sub: `Média de ${brl(m.ticket)} por venda`, leads: [...m.vendidos].sort((a, b) => valorDe(b) - valorDe(a)), valor: true }) },
    { k: 'ap', ic: BadgeCheck, t: 'Aprovação', v: `${m.taxa}%`, s: `${m.aprov.length} de ${m.decididos.length} orçamentos`, c: 'violeta', a: m.taxa, b: ant.taxa, sp: serie.map((s) => s.a), open: () => setGaveta({ titulo: 'Aprovação de orçamentos', sub: `${m.aprov.length} aprovados, ${m.decididos.length - m.aprov.length} recusados`, leads: m.decididos, valor: true, extra: <BarraEmpilhada formato={(v) => String(v)} faixas={[{ nome: 'Aprovados', valor: m.aprov.length, cor: '#3ecf8e' }, { nome: 'Recusados', valor: m.decididos.length - m.aprov.length, cor: '#f2555a' }, { nome: 'Aguardando', valor: pend.length, cor: '#f5a524' }]} /> }) },
    { k: 'ld', ic: Users, t: 'Leads novos', v: String(m.novos.length), s: `${leads.filter((l) => ['chegou', 'atendimento'].includes(l.etapa)).length} em atendimento`, c: 'neutro', a: m.novos.length, b: ant.novos.length, sp: serie.map((s) => s.a), open: () => setGaveta({ titulo: 'Leads novos', sub: `${m.novos.length} no período`, leads: m.novos, extra: <><h3>Quando chegam</h3><MapaDeCalor momentos={m.novos.map((l) => l.criadoEm)} /></> }) },
    { k: 'cv', ic: Percent, t: 'Conversão', v: `${m.conv}%`, s: 'leads que viraram venda', c: 'neutro', a: m.conv, b: ant.conv, sp: serie.map((s) => s.n), open: () => setGaveta({ titulo: 'Conversão', sub: `${m.vendidos.length} vendas de ${m.novos.length} leads`, leads: m.novos, extra: <FunilGrafico etapas={etapas} /> }) },
  ];

  return (
    <div className="db">
      <header className="pg pg-flex">
        <div><h1>Dashboard</h1><p>{new Date(ini).toLocaleDateString('pt-BR')} a {new Date(fim).toLocaleDateString('pt-BR')} · comparado ao período anterior</p></div>
        <div className="filtros">
          <select value={origem} onChange={(ev) => setOrigem(ev.target.value)} aria-label="Origem"><option value="">Todas as origens</option>{e.origens.map((o) => <option key={o}>{o}</option>)}</select>
          <select value={preset} onChange={(ev) => setPreset(ev.target.value)} aria-label="Período">{PRESETS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
          {preset === 'custom' && <><input type="date" value={de || dataIso(ini)} onChange={(ev) => setDe(ev.target.value)} aria-label="De" /><input type="date" value={ate || dataIso(fim)} onChange={(ev) => setAte(ev.target.value)} aria-label="Até" /></>}
          <button className="pers" onClick={() => setPersonalizar(true)}><SlidersHorizontal size={14} /> Personalizar</button>
        </div>
      </header>
      <div className="seg" role="tablist" aria-label="Atalhos de período">
        {PRESETS.slice(0, 7).map(([v, n]) => <button key={v} className={preset === v ? 'on' : ''} onClick={() => setPreset(v)}>{n}</button>)}
      </div>

      <div className="db-kpis">
        {cards.filter((c) => ver[c.k]).map((c) => (
          <button key={c.k} className={`kpi kc-${c.k}`} onClick={c.open}>
            <div><span>{c.t}</span><c.ic size={15} strokeWidth={1.8} /></div>
            <b>{c.v}</b>
            <small>{c.s} {!('semDelta' in c) && <Delta atual={c.a} antes={c.b} />}</small>
            <Sparkline valores={c.sp} cor="#fff" />
          </button>
        ))}
      </div>

      {ver.meta && <MetaDoMes e={e} leads={leads} />}

      <div className="db-blocos">
        {ver.funil && <section className="pn"><h2>Funil de vendas <em>clique numa etapa</em></h2><FunilGrafico etapas={etapas} onClick={abreFunil} /></section>}
        {ver.servico && <section className="pn receita"><h2>Receita por serviço</h2>{fServico.length ? <Blocos itens={fServico} formato={brl} /> : <p className="of-vazio">Sem vendas no período.</p>}</section>}
        {ver.precisam && <section className="pn">
          <h2>Precisam de você {precisam.length > 0 && <em className="chip c-verm">{precisam.length}</em>}</h2>
          {!precisam.length && <p className="of-vazio">Nada parado. A Bia está dando conta.</p>}
          {precisam.map((l) => <button key={l.id} data-tom="urgente" className="item" onClick={() => abrir(l.id)}><b>{l.nome}</b><span>{l.motivo || situacao(l, agora)}</span><small>{l.mensagens.at(-1)?.texto.slice(0, 80)}</small></button>)}
        </section>}
        {ver.agenda && <section className="pn">
          <h2>Agenda de hoje <em className="chip c-azul">{deHoje.length}</em></h2>
          {!deHoje.length && <p className="of-vazio">Nenhum carro marcado para hoje.</p>}
          {deHoje.map((l) => <button key={l.id} className={`ag ${l.etapa === 'oficina' ? 'na' : ''}`} onClick={() => abrir(l.id)}>
            <time>{hora(l.agendamento!)}</time>
            <span><b>{l.nome}</b><small>{[l.ficha.carro, l.ficha.servico || l.ficha.problema].filter(Boolean).join(' · ')}</small></span>
            <em>{l.etapa === 'oficina' ? 'Na oficina' : new Date(l.agendamento!).getTime() < agora ? 'Atrasado' : 'A caminho'}</em>
          </button>)}
        </section>}
        {ver.parados && <section className="pn"><h2>Orçamentos parados <em>{brl(soma(pend))}</em></h2>{pend.length ? <BarraEmpilhada faixas={aging} formato={brl} /> : <p className="of-vazio">Nenhum orçamento pendente.</p>}</section>}
        {ver.perdida && <section className="pn">
          <h2>Receita perdida <em>{perdidoRecusado.length} {perdidoRecusado.length === 1 ? "caso" : "casos"}</em></h2>
          <p className="grande">{brl(soma(perdidoRecusado))}</p>
          <p className="of-vazio">Orçamentos recusados e leads perdidos. Vale chamar de volta.</p>
          <button onClick={() => setGaveta({ titulo: 'Receita perdida', sub: 'Orçamentos recusados e leads perdidos', leads: perdidoRecusado, valor: true })}>Ver quem são</button>
        </section>}
        {ver.leads && <section className="pn"><h2>Leads e faturamento <em><i className="lg a" />Leads <i className="lg b" />Faturamento</em></h2><AreaChart dados={serie} nomeA="Leads" nomeB="Faturamento" formatoB={brl} /></section>}
        {ver.origem && <section className="pn"><h2>Origem dos leads</h2>{fOrigem.length ? <Colunas colunas={colOrigem} /> : <p className="of-vazio">Sem leads no período.</p>}</section>}
        {ver.desempenho && <section className="pn medidores"><h2>Desempenho</h2><div><Medidor valor={m.taxa} rotulo="Aprovação de orçamentos" cor="#4d8dff" nota={`${m.aprov.length} de ${m.decididos.length}`} /><Medidor valor={m.conv} rotulo="Conversão em venda" cor="#3ecf8e" nota={`${m.vendidos.length} de ${m.novos.length}`} /></div></section>}
        {ver.chegam && <section className="pn"><h2>Quando os leads chegam <em>dia da semana × hora</em></h2><MapaDeCalor momentos={m.novos.map((l) => l.criadoEm)} /></section>}
      </div>
      {ver.patio && <ResumoPatio abrir={() => ir('patio')} />}

      {personalizar && (
        <div className="gv-fundo" onClick={() => setPersonalizar(false)}>
          <aside className="gv pers-lista" onClick={(ev) => ev.stopPropagation()} role="dialog" aria-label="Personalizar relatório">
            <header><div><h2>Personalizar relatório</h2><p>Marque o que você quer ver. A escolha fica salva neste aparelho.</p></div><button onClick={() => setPersonalizar(false)} aria-label="Fechar"><X size={16} /></button></header>
            <h3>Cards do topo</h3>{CARDS.map(([k, n]) => chave(k, n))}
            <h3>Blocos</h3>{BLOCOS.map(([k, n]) => chave(k, n))}
            <p><button onClick={() => mudar(PADRAO)}>Voltar ao padrão</button></p>
          </aside>
        </div>
      )}

      {gaveta && (
        <div className="gv-fundo" onClick={() => setGaveta(null)}>
          <aside className="gv" onClick={(ev) => ev.stopPropagation()} role="dialog" aria-label={gaveta.titulo}>
            <header><div><h2>{gaveta.titulo}</h2>{gaveta.sub && <p>{gaveta.sub}</p>}</div><button onClick={() => setGaveta(null)} aria-label="Fechar"><X size={16} /></button></header>
            {gaveta.extra && <div className="gv-extra">{gaveta.extra}</div>}
            <h3>{gaveta.leads.length} {gaveta.leads.length === 1 ? 'lead' : 'leads'}</h3>
            {!gaveta.leads.length ? <p className="of-vazio">Nenhum lead aqui.</p> : (
              <table>
                <thead><tr><th>Cliente</th><th>Serviço</th><th>Situação</th>{gaveta.valor && <th className="dir">Valor</th>}</tr></thead>
                <tbody>{gaveta.leads.map((l) => (
                  <tr key={l.id} onClick={() => abrir(l.id)}>
                    <td><b>{l.nome}</b><small>{[l.ficha.carro, l.origem].filter(Boolean).join(' · ')}</small></td>
                    <td>{l.ficha.servico || l.ficha.problema || '—'}</td>
                    <td><span className="chip" data-tom={tom(l, agora)} style={{ background: 'var(--tbg)', color: 'var(--tfg)' }}>{situacao(l, agora)}</span></td>
                    {gaveta.valor && <td className="dir num">{valorDe(l) ? brl(valorDe(l)) : '—'}</td>}
                  </tr>))}</tbody>
              </table>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
