// Agenda semanal com calendário do mês e gaveta de detalhes (no estilo da agenda do ZapFlow).
import React, { useMemo, useState } from 'react';
import { BatteryCharging, CalendarPlus, ChevronLeft, ChevronRight, Disc, Droplet, Snowflake, Wrench, X } from 'lucide-react';
import { brl, situacao, tom, valorDe, type Acao, type Estado, type Lead } from './Oficina';

const DIA = 864e5;
const HORAS = Array.from({ length: 13 }, (_, i) => i + 7); // 7h às 19h
const SEMANA = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const inicioSemana = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const somaDias = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

type Gaveta = { tipo: 'novo'; dia: string; hora: number } | { tipo: 'ver'; id: string } | null;

export function Agenda({ e, abrir, fazer }: { e: Estado; abrir: (id: string) => void; fazer?: Acao }) {
  const hoje = new Date(e.agora);
  const [ref, setRef] = useState(() => inicioSemana(hoje));
  const [sel, setSel] = useState(iso(hoje));
  const [mes, setMes] = useState(() => new Date(hoje.getFullYear(), hoje.getMonth(), 1));
  const [gaveta, setGaveta] = useState<Gaveta>(null);

  const marcados = useMemo(() => e.leads.filter((l) => l.agendamento && ['agendado', 'oficina'].includes(l.etapa)), [e.leads]);
  const porDia = useMemo(() => { const m = new Map<string, Lead[]>(); marcados.forEach((l) => { const k = l.agendamento!.slice(0, 10); m.set(k, [...(m.get(k) || []), l]); }); m.forEach((v) => v.sort((a, b) => a.agendamento!.localeCompare(b.agendamento!))); return m; }, [marcados]);
  const dias = Array.from({ length: 7 }, (_, i) => somaDias(ref, i));
  const irPara = (d: Date) => { setRef(inicioSemana(d)); setSel(iso(d)); setMes(new Date(d.getFullYear(), d.getMonth(), 1)); };

  // mini calendário
  const primeiro = new Date(mes.getFullYear(), mes.getMonth(), 1);
  const vazios = (primeiro.getDay() + 6) % 7;
  const nDias = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
  const doDia = porDia.get(sel) || [];
  const titulo = `${dias[0].toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })} – ${dias[6].toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const lead = gaveta?.tipo === 'ver' ? e.leads.find((l) => l.id === gaveta.id) : undefined;

  return (
    <div className="ag">
      <section className="ag-semana">
        <div className="ag-topo">
          <div className="ag-nav">
            <button aria-label="Semana anterior" onClick={() => irPara(somaDias(ref, -7))}><ChevronLeft size={16} /></button>
            <button onClick={() => irPara(hoje)}>Hoje</button>
            <button aria-label="Próxima semana" onClick={() => irPara(somaDias(ref, 7))}><ChevronRight size={16} /></button>
            <b>{titulo}</b>
          </div>
          <button className="forte" onClick={() => setGaveta({ tipo: 'novo', dia: sel, hora: 9 })}><CalendarPlus size={14} /> Novo agendamento</button>
        </div>
        <div className="ad-dias">
          {dias.map((d) => { const k = iso(d), n = porDia.get(k)?.length || 0; return <button key={k} className={`${k === sel ? 'sel' : ''}${k === iso(hoje) ? ' hoje' : ''}`} onClick={() => setSel(k)}><span>{SEMANA[(d.getDay() + 6) % 7]}</span><b>{d.getDate()}</b><small>{n ? `${n} carro${n > 1 ? 's' : ''}` : 'livre'}</small></button>; })}
        </div>
        <div className="ad-resumo"><span><b>{doDia.length}</b> marcados</span><span><b>{doDia.filter((l) => l.etapa === 'oficina').length}</b> já na oficina</span><span><b>{doDia.filter((l) => l.etapa === 'agendado').length}</b> a chegar</span></div>
        <ol className="ad-horas">
          {HORAS.map((h) => {
            const itens = doDia.filter((l) => Number(l.agendamento!.slice(11, 13)) === h);
            const passado = new Date(`${sel}T${String(h).padStart(2, '0')}:59:59`).getTime() < e.agora;
            return (
              <li key={h} className={passado ? 'passado' : ''}>
                <time>{String(h).padStart(2, '0')}:00</time>
                <div>
                  {itens.map((l) => { const serv = l.ficha.servico || l.ficha.problema || ''; const Ic = /[óo]leo|filtro/i.test(serv) ? Droplet : /frei|pastilha/i.test(serv) ? Disc : /ar.?cond/i.test(serv) ? Snowflake : /bateria|el[ée]tr/i.test(serv) ? BatteryCharging : Wrench; const atrasado = l.etapa === 'agendado' && new Date(l.agendamento!).getTime() < e.agora; return (
                    <article key={l.id} className={`ad-car${l.etapa === 'oficina' ? ' na' : atrasado ? ' atr' : ''}`}>
                      <button className="ad-info" onClick={() => setGaveta({ tipo: 'ver', id: l.id })}><i><Ic size={20} /></i><span><b>{[l.ficha.carro, l.ficha.ano].filter(Boolean).join(' ') || 'Carro não informado'}</b><small>{serv || 'Serviço a confirmar'} · {l.nome} · {l.agendamento!.slice(11, 16)}</small></span></button>
                      {l.etapa === 'oficina' ? <em>Na oficina</em> : <button className="ad-chegou" onClick={() => { window.location.hash = `#/os/novo-${l.id}`; }}>Chegou</button>}
                    </article>
                  ); })}
                  {!itens.length && passado && <span className="ad-fim">{h === 19 ? "Expediente encerrado" : "—"}</span>}
                  {!itens.length && !passado && <button className="ad-livre" onClick={() => setGaveta({ tipo: 'novo', dia: sel, hora: h })}>+ Horário livre</button>}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <aside className="ag-lado">
        <section className="pn">
          <div className="ag-mes">
            <button aria-label="Mês anterior" onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1))}><ChevronLeft size={14} /></button>
            <b>{mes.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase())}</b>
            <button aria-label="Próximo mês" onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1))}><ChevronRight size={14} /></button>
          </div>
          <div className="ag-cal">
            {['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((x, i) => <span key={i} className="sem">{x}</span>)}
            {Array.from({ length: vazios }, (_, i) => <span key={'v' + i} />)}
            {Array.from({ length: nDias }, (_, i) => {
              const d = new Date(mes.getFullYear(), mes.getMonth(), i + 1), k = iso(d), n = porDia.get(k)?.length || 0;
              return <button key={k} className={`${k === sel ? 'sel' : ''} ${k === iso(hoje) ? 'hoje' : ''}`} onClick={() => irPara(d)}>{i + 1}{n > 0 && <i>{n}</i>}</button>;
            })}
          </div>
        </section>
      </aside>

      {gaveta && (
        <div className="gv-fundo" onClick={() => setGaveta(null)}>
          <aside className="gv" onClick={(ev) => ev.stopPropagation()} role="dialog">
            <header><div><h2>{gaveta.tipo === 'novo' ? 'Novo agendamento' : lead?.nome}</h2>{lead && <p>{[lead.ficha.carro, lead.ficha.ano].filter(Boolean).join(' ')}</p>}</div><button onClick={() => setGaveta(null)} aria-label="Fechar"><X size={16} /></button></header>
            {gaveta.tipo === 'novo' && <Novo e={e} dia={gaveta.dia} hora={gaveta.hora} fazer={fazer} fechar={() => setGaveta(null)} />}
            {lead && <Detalhe e={e} l={lead} fazer={fazer} abrir={abrir} fechar={() => setGaveta(null)} />}
          </aside>
        </div>
      )}
    </div>
  );
}

function Novo({ e, dia, hora, fazer, fechar }: { e: Estado; dia: string; hora: number; fazer?: Acao; fechar: () => void }) {
  const candidatos = e.leads.filter((l) => !['fechado', 'perdido', 'oficina'].includes(l.etapa));
  const [id, setId] = useState(candidatos[0]?.id || '');
  const [data, setData] = useState(dia);
  const [h, setH] = useState(`${String(hora).padStart(2, '0')}:00`);
  const [serv, setServ] = useState('');
  const l = e.leads.find((x) => x.id === id);
  return (
    <form className="gv-form" onSubmit={async (ev) => { ev.preventDefault(); if (!id || !fazer) return; if (await fazer(`/api/sdr/leads/${id}/dados`, { agendamento: `${data}T${h}`, ...(serv ? { ficha: { servico: serv } } : {}) })) fechar(); }}>
      <label>Cliente<select value={id} onChange={(ev) => setId(ev.target.value)}>{candidatos.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.ficha.carro ? ` · ${c.ficha.carro}` : ''}</option>)}</select></label>
      <div className="duas"><label>Data<input type="date" value={data} onChange={(ev) => setData(ev.target.value)} required /></label><label>Horário<input type="time" value={h} min="07:00" max="19:00" step={900} onChange={(ev) => setH(ev.target.value)} required /></label></div>
      <label>Serviço<input value={serv} placeholder={l?.ficha.servico || l?.ficha.problema || 'Ex.: troca de pastilhas'} onChange={(ev) => setServ(ev.target.value)} /></label>
      <p className="of-vazio">O cliente recebe os lembretes automáticos da Bia (véspera e 3 horas antes).</p>
      <button className="forte" disabled={!id}>Agendar</button>
    </form>
  );
}

function Detalhe({ e, l, fazer, abrir, fechar }: { e: Estado; l: Lead; fazer?: Acao; abrir: (id: string) => void; fechar: () => void }) {
  const [data, setData] = useState(l.agendamento!.slice(0, 10));
  const [h, setH] = useState(l.agendamento!.slice(11, 16));
  const dados = (corpo: object) => fazer?.(`/api/sdr/leads/${l.id}/dados`, corpo);
  return (
    <div className="gv-form">
      <div className="gv-info">
        <span className="chip" style={{ background: 'var(--tbg)', color: 'var(--tfg)' }} data-tom={tom(l, e.agora)}>{situacao(l, e.agora)}</span>
        <dl>
          <div><dt>Quando</dt><dd>{new Date(l.agendamento!).toLocaleString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit' })}</dd></div>
          <div><dt>Serviço</dt><dd>{l.ficha.servico || l.ficha.problema || '—'}</dd></div>
          <div><dt>Origem</dt><dd>{l.origem}</dd></div>
          {l.orcamento && <div><dt>Orçamento</dt><dd>{brl(valorDe(l))} · {l.orcamento.status === 'pendente' ? 'aguardando' : l.orcamento.status}</dd></div>}
        </dl>
      </div>
      <h3>Remarcar</h3>
      <div className="duas"><input type="date" value={data} onChange={(ev) => setData(ev.target.value)} /><input type="time" value={h} step={900} onChange={(ev) => setH(ev.target.value)} /></div>
      <button className="forte" onClick={async () => { if (await dados({ agendamento: `${data}T${h}` })) fechar(); }}>Salvar novo horário</button>
      <div className="gv-acoes">
        {l.etapa === 'agendado' && <button onClick={() => { fechar(); window.location.hash = `#/os/novo-${l.id}`; }}>Cliente chegou (abrir ordem)</button>}
        <button onClick={() => { fechar(); abrir(l.id); }}>Abrir conversa</button>
        <button className="perigo" onClick={async () => { if (window.confirm('Cancelar este agendamento?') && (await dados({ agendamento: null }))) fechar(); }}>Cancelar agendamento</button>
      </div>
    </div>
  );
}
