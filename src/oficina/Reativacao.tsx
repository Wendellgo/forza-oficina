import { CATEGORIAS, WaPrevia } from './WaPrevia';
import { Retorno } from './Retorno';
import { useMemo, useState } from 'react';
import { MessageCircle, Crown, Heart, Sparkles, Hourglass, AlertTriangle, Moon, Send } from 'lucide-react';
import type { Estado } from './Oficina';

// Reativação de base: mesma ideia do RFM do e-commerce (recência, frequência, valor), aplicada à oficina.
// Os clientes abaixo são de exemplo (só visual). Nada é enviado: a API oficial entra numa próxima fase.
type Cli = { id: string; nome: string; carro: string; visitas: number; gasto: number; ultima: number; oleo: number; revisao: number; servico: string };
type Seg = 'campeao' | 'leal' | 'novo' | 'um' | 'risco' | 'dorme';

const NOMES = ['Carlos Mendes', 'Joana Prado', 'Rafael Dias', 'Marina Souza', 'Paulo Henrique', 'Bruna Carvalho', 'Thiago Lopes', 'Fernanda Alves', 'Eduardo Pires', 'Camila Rocha', 'Gustavo Lima', 'Aline Martins', 'Rodrigo Nunes', 'Patrícia Gomes', 'Leonardo Ramos', 'Juliana Freitas', 'André Barros', 'Larissa Teixeira', 'Marcelo Duarte', 'Vanessa Costa', 'Felipe Moreira', 'Renata Araújo', 'Diego Cardoso', 'Tatiane Ribeiro', 'Bruno Cavalcanti', 'Luciana Batista', 'Ricardo Faria', 'Sabrina Melo', 'Vinícius Neves', 'Priscila Campos', 'Henrique Vaz', 'Débora Castro', 'Igor Monteiro', 'Natália Pinto', 'Sérgio Matos', 'Cláudia Reis'];
const CARROS = ['BMW 320i 2019', 'BMW X1 2018', 'Mini Cooper 2017', 'BMW 118i 2016', 'BMW X3 2020', 'Mini Countryman 2019', 'BMW 535i 2014', 'BMW 330i 2021', 'BMW X5 2017', 'Mini One 2015', 'BMW 125i 2015', 'BMW Z4 2018'];
const SERV = ['Troca de óleo e filtros', 'Revisão completa', 'Freios (pastilhas e discos)', 'Suspensão', 'Diagnóstico eletrônico', 'Alinhamento e balanceamento', 'Arrefecimento'];

function rnd(i: number) { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); }
function base(): Cli[] {
  return NOMES.map((nome, i) => {
    const perfil = i % 6; // distribui perfis para a demonstração ficar rica
    const visitas = perfil === 0 ? 5 + Math.floor(rnd(i) * 6) : perfil === 1 ? 3 + Math.floor(rnd(i) * 3) : perfil === 2 ? 1 : perfil === 3 ? 1 : 2 + Math.floor(rnd(i) * 3);
    const ultima = perfil === 0 ? 8 + Math.floor(rnd(i + 3) * 80) : perfil === 1 ? 40 + Math.floor(rnd(i + 3) * 140) : perfil === 2 ? 5 + Math.floor(rnd(i + 3) * 45) : perfil === 3 ? 90 + Math.floor(rnd(i + 3) * 250) : perfil === 4 ? 215 + Math.floor(rnd(i + 3) * 140) : 380 + Math.floor(rnd(i + 3) * 300);
    const gasto = Math.round((visitas * (380 + rnd(i + 7) * 900)) / 10) * 10;
    return { id: 'd' + i, nome, carro: CARROS[i % CARROS.length], visitas, gasto, ultima, oleo: ultima + Math.floor(rnd(i + 9) * 60), revisao: ultima + Math.floor(rnd(i + 5) * 220), servico: SERV[i % SERV.length] };
  });
}

function segmento(c: Cli): Seg {
  if (c.ultima > 365) return 'dorme';
  if (c.ultima > 210) return 'risco';
  if (c.visitas === 1 && c.ultima <= 60) return 'novo';
  if (c.visitas === 1) return 'um';
  if (c.visitas >= 4 && c.gasto >= 2500 && c.ultima <= 150) return 'campeao';
  return 'leal';
}

const SEGS: Record<Seg, { nome: string; sub: string; Icone: typeof Crown; cor: string; acao: string }> = {
  campeao: { nome: 'Campeões', sub: 'Voltam sempre e gastam mais', Icone: Crown, cor: '#d97706', acao: 'Tratar como VIP: prioridade de agenda e brinde na revisão' },
  leal: { nome: 'Leais', sub: 'Frequentes e recentes', Icone: Heart, cor: '#059669', acao: 'Lembrar da próxima revisão antes de vencer' },
  novo: { nome: 'Novos', sub: 'Primeira visita nos últimos 60 dias', Icone: Sparkles, cor: '#2563eb', acao: 'Pós-venda e pedido de avaliação' },
  um: { nome: 'Só 1 serviço', sub: 'Vieram uma vez e não voltaram', Icone: Hourglass, cor: '#0891b2', acao: 'Mostrar o que mais a oficina faz' },
  risco: { nome: 'Em risco', sub: 'Mais de 7 meses sem aparecer', Icone: AlertTriangle, cor: '#dc2626', acao: 'Mensagem de saudade com horário livre' },
  dorme: { nome: 'Hibernando', sub: 'Mais de 1 ano sem aparecer', Icone: Moon, cor: '#7c3aed', acao: 'Reativação com oferta de revisão' },
};

type Modelo = { id: string; titulo: string; quando: string; texto: string; segs: Seg[] };
const MODELOS: Modelo[] = [
  { id: 'oleo', titulo: 'Troca de óleo vencendo', quando: 'Todo cliente com mais de 170 dias da última troca', segs: ['campeao', 'leal', 'risco'], texto: 'Oi, {nome}! Aqui é da FORZA Motors 👋 Já faz {oleo} dias que seu {carro} trocou o óleo. Para manter o motor protegido, o ideal é trocar agora. Posso reservar um horário para você essa semana?' },
  { id: 'revisao', titulo: 'Revisão anual', quando: 'Mais de 330 dias da última revisão', segs: ['leal', 'campeao', 'risco', 'dorme'], texto: 'Oi, {nome}! Faz {revisao} dias da última revisão do seu {carro}. A revisão evita surpresas e protege a garantia do carro. Quer que eu veja um horário livre para você?' },
  { id: 'novo', titulo: 'Pós-venda (cliente novo)', quando: '7 dias após o primeiro serviço', segs: ['novo'], texto: 'Oi, {nome}! Tudo certo com o seu {carro} depois do serviço de {servico}? Se tiver qualquer dúvida é só chamar. Se puder, conta pra gente como foi seu atendimento, isso ajuda muito 🙏' },
  { id: 'um', titulo: 'Conhecer outros serviços', quando: 'Cliente de 1 serviço, após 90 dias', segs: ['um'], texto: 'Oi, {nome}! Há {dias} dias a gente cuidou do seu {carro}. Além de {servico}, a FORZA faz manutenção completa e performance. Quer uma avaliação do que seu carro precisa agora?' },
  { id: 'saudade', titulo: 'Sentimos sua falta', quando: 'Mais de 7 meses sem visita', segs: ['risco', 'dorme'], texto: 'Oi, {nome}, quanto tempo! Faz {dias} dias que não vemos o seu {carro} por aqui. Separei horários livres nesta semana para uma avaliação. Quer que eu reserve um para você?' },
];

const R$ = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const quando = (d: number) => (d < 30 ? `há ${d} dias` : d < 365 ? (Math.round(d / 30) <= 1 ? 'há 1 mês' : `há ${Math.round(d / 30)} meses`) : `há ${(d / 365).toFixed(1).replace('.', ',')} ano${d >= 730 ? 's' : ''}`);
const preencher = (t: string, c: Cli) => t.replace(/\{nome\}/g, c.nome.split(' ')[0]).replace(/\{carro\}/g, c.carro).replace(/\{servico\}/g, c.servico.toLowerCase()).replace(/\{dias\}/g, String(c.ultima)).replace(/\{oleo\}/g, String(c.oleo)).replace(/\{revisao\}/g, String(c.revisao));

const AUTOMATICAS: [string, string, string][] = [
  ['pesquisa', '1 dia depois da entrega', 'Pergunta como ficou. Nota 9 ou 10 recebe o link do Google.'],
  ['aniversario', 'No dia do aniversário', 'Para quem tem o aniversário cadastrado.'],
  ['reativacao', 'Quando vence o serviço', 'Óleo, revisão e outros: o prazo de cada serviço.'],
  ['adiado', 'Dias depois do orçamento', 'Lembra o serviço que o cliente deixou para depois.'],
  ['vespera', '1 dia antes do horário', 'Confirma o agendamento.'],
];

function Programados({ e }: { e: Estado }) {
  const lista = e.leads.flatMap((l) => (l.proximas || []).map((p) => ({ l, ...p }))).sort((a, b) => a.em - b.em);
  const [pg, setPg] = useState(0);
  const paginas = Math.max(1, Math.ceil(lista.length / 8));
  const modeloDe = (tipo: string) => e.modelos.find((x) => x.id === tipo);
  const fora = e.leads.filter((l) => l.bloqueio);
  const exemplo = (t: string) => t.replace(/\{(\w+)\}/g, (_, k) => (({ nome: 'Carlos', carro: 'o Onix', carro_de: 'do Onix', meses: '6', servico: 'troca de óleo', dia: 'amanhã', hora: '14:00', link: 'link da avaliação', validade: '19/01', oficina: 'FORZA Motors' }) as Record<string, string>)[k] ?? '');
  return (
    <>
      <p className={`rv-envio${e.config.whatsapp ? ' on' : ''}`}>{e.config.whatsapp ? 'Envio ligado: estas mensagens saem sozinhas na hora certa.' : 'Envio desligado: as mensagens estão prontas, mas só saem depois de conectar o WhatsApp em Configurações.'}</p>
      {!!lista.length && <section className="pm-caixa">
        <h3>Próximas mensagens agendadas ({lista.length})</h3>
        {lista.slice(pg * 8, pg * 8 + 8).map((x) => { const m = modeloDe(x.tipo); return <a className="ag-msg" key={x.l.id + x.tipo + x.em} href={`#/conversas/${x.l.id}`}><time>{new Date(x.em).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}<small>{new Date(x.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</small></time><span><b>{x.l.nome}</b><small>{m?.titulo}</small></span>{m && <em className={`cat c-${m.cat}`}>{CATEGORIAS[m.cat]}</em>}</a>; })}
        {paginas > 1 && <div className="ag-pg">{Array.from({ length: paginas }, (_, i) => <button key={i} className={i === pg ? 'on' : ''} onClick={() => setPg(i)}>{i + 1}</button>)}</div>}
      </section>}
      <div className="rv-autos">
        {AUTOMATICAS.map(([id, quando, para]) => { const m = e.modelos.find((x) => x.id === id); return m && (
          <article key={id} className="pm-caixa">
            <em>{quando}</em><span className={`cat c-${m.cat}`}>{CATEGORIAS[m.cat]}</span><h3>{m.titulo}</h3><p>{para}</p>
            <WaPrevia linhas={exemplo(m.texto)} imagem={id === 'aniversario' ? '/logo-fachada/aniversario.jpg' : undefined} />
          </article>
        ); })}
      </div>
      <p className="rv-dica">Para mudar o texto de uma mensagem: Configurações → Mensagens modelo.</p>
      {!!fora.length && <section className="pm-caixa">
        <h3>Não recebem mensagem</h3>
        {fora.map((l) => <a className="pm-linha" key={l.id} href={`#/conversas/${l.id}`}><time>{new Date(l.bloqueio!.em).toLocaleDateString('pt-BR')}</time><b>{l.nome}</b><span>{{ reclamacao: 'Reclamou', nota: 'Nota baixa', manual: 'Pela equipe' }[l.bloqueio!.tipo]}: {l.bloqueio!.motivo}</span></a>)}
      </section>}
    </>
  );
}

const ABAS_RB = [['visao', 'Visão geral'], ['clientes', 'Clientes'], ['campanhas', 'Campanhas'], ['programados', 'Programados']] as const;

export function Reativacao({ e }: { e: Estado; abrir?: (id: string) => void; fazer?: unknown }) {
  void e;
  const clientes = useMemo(base, []);
  const [aba, setAba] = useState<(typeof ABAS_RB)[number][0]>('visao');
  const [filtro, setFiltro] = useState<Seg | 'todos'>('todos');
  const [selId, setSelId] = useState(clientes[0].id);
  const [modeloId, setModeloId] = useState<string | null>(null);
  const comSeg = useMemo(() => clientes.map((c) => ({ ...c, seg: segmento(c) })), [clientes]);
  const total = comSeg.reduce((s, c) => s + c.gasto, 0);
  const porSeg = (k: Seg) => comSeg.filter((c) => c.seg === k);
  const lista = (filtro === 'todos' ? comSeg : porSeg(filtro)).slice().sort((a, b) => b.gasto - a.gasto);
  const [pagina, setPagina] = useState(0);
  const paginas = Math.max(1, Math.ceil(lista.length / 8));
  const pag = Math.min(pagina, paginas - 1);
  const sel = comSeg.find((c) => c.id === selId) ?? comSeg[0];
  const sugerido = MODELOS.find((m) => m.segs[0] === sel.seg) ?? MODELOS.find((m) => m.segs.includes(sel.seg)) ?? MODELOS[0];
  const modelo = MODELOS.find((m) => m.id === modeloId) ?? sugerido;
  const vencidos = comSeg.filter((c) => c.oleo > 170 || c.revisao > 330);

  return (
    <div className="rb">
      <div className="pm-abas" role="tablist">{ABAS_RB.map(([k, n]) => <button key={k} role="tab" aria-selected={aba === k} className={aba === k ? 'on' : ''} onClick={() => setAba(k)}>{n}</button>)}</div>
      {aba === 'campanhas' && <Retorno parte="campanha" />}
      {aba === 'programados' && <Programados e={e} />}
      {aba === 'visao' && <>
        <Retorno parte="painel" chamar={{ n: vencidos.length, ver: () => setAba('clientes') }} />
        <p className="rv-dica">Sua base tem <b>{comSeg.length} clientes</b>, que já gastaram <b>{R$(total)}</b> na oficina. <em className="ex">Exemplo</em></p>
      </>}

      {aba === 'clientes' && <>
      <p className="rv-envio">Exemplo: estes clientes são fictícios, para mostrar como a base fica organizada.</p>
      <div className="rb-segs">
        <button className={filtro === 'todos' ? 'on' : ''} onClick={() => { setFiltro('todos'); setPagina(0); }}><b>Todos</b><span>{comSeg.length} clientes</span><small>{R$(total)}</small></button>
        {(Object.keys(SEGS) as Seg[]).map((k) => { const S = SEGS[k], l = porSeg(k), g = l.reduce((s, c) => s + c.gasto, 0); return (
          <button key={k} className={filtro === k ? 'on' : ''} style={{ ['--sc' as string]: S.cor }} onClick={() => { setFiltro(k); setPagina(0); if (l[0]) setSelId(l[0].id); }}>
            <S.Icone size={18} /><b>{S.nome}</b><span>{l.length} cliente{l.length === 1 ? '' : 's'}</span><small>{R$(g)} gastos</small>
            <div className="rb-barra"><i style={{ width: `${Math.max(4, (l.length / comSeg.length) * 100)}%` }} /></div>
          </button>
        ); })}
      </div>

      <div className="rb-grade">
        <div className="rb-lista">
          <div className="rb-cab"><h2>{filtro === 'todos' ? 'Toda a base' : SEGS[filtro].nome}</h2>{filtro !== 'todos' && <p>{SEGS[filtro].acao}</p>}</div>
          <div className="rb-tab">
            <div className="rb-th"><span>Cliente</span><span>Total gasto</span><span>Visitas</span><span>Último óleo</span><span>Última revisão</span></div>
            {lista.slice(pag * 8, pag * 8 + 8).map((c) => { const S = SEGS[c.seg]; return (
              <button key={c.id} className={`rb-tr${c.id === sel.id ? ' on' : ''}`} onClick={() => { setSelId(c.id); setModeloId(null); }}>
                <span className="rb-cli"><i style={{ background: S.cor }} /><b>{c.nome}</b><small>{c.carro}</small></span>
                <span className="rb-v">{R$(c.gasto)}</span>
                <span>{c.visitas}</span>
                <span className={c.oleo > 170 ? 'venc' : ''}>{quando(c.oleo)}</span>
                <span className={c.revisao > 330 ? 'venc' : ''}>{quando(c.revisao)}</span>
              </button>
            ); })}
          </div>
          {paginas > 1 && <nav className="rv-pag" aria-label="Páginas">
            <button disabled={pag === 0} onClick={() => setPagina(pag - 1)} aria-label="Anterior">‹</button>
            {Array.from({ length: paginas }, (_, i) => <button key={i} className={i === pag ? 'on' : ''} onClick={() => setPagina(i)}>{i + 1}</button>)}
            <button disabled={pag === paginas - 1} onClick={() => setPagina(pag + 1)} aria-label="Próxima">›</button>
          </nav>}
        </div>

        <aside className="rb-lado">
          <div className="rb-ficha">
            <span className="rb-chip" style={{ ['--sc' as string]: SEGS[sel.seg].cor }}>{SEGS[sel.seg].nome}</span>
            <h3>{sel.nome}</h3><p>{sel.carro}</p>
            <div className="rb-nums"><div><small>Total gasto</small><b>{R$(sel.gasto)}</b></div><div><small>Visitas</small><b>{sel.visitas}</b></div><div><small>Última visita</small><b>{quando(sel.ultima)}</b></div></div>
          </div>
          <div className="rb-msg">
            <h4><MessageCircle size={15} /> Mensagem padrão</h4>
            <div className="rb-modelos">{MODELOS.map((m) => <button key={m.id} className={m.id === modelo.id ? 'on' : ''} onClick={() => setModeloId(m.id)}>{m.titulo}</button>)}</div>
            <small className="rb-quando">Dispara: {modelo.quando}</small>
            <WaPrevia linhas={preencher(modelo.texto, sel)} />
            <button className="forte rb-env" disabled title="Envio automático pela API oficial do WhatsApp: ainda não implementado"><Send size={14} /> Envio automático · em breve</button>
          </div>
        </aside>
      </div>

      </>}
    </div>
  );
}
