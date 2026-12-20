import { Placa } from './Placa';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, Camera, Check, ChevronRight, Plus, X } from 'lucide-react';
import { api } from './Oficina';
import './ordens.css';

import { Orcar, CATALOGO, OLEO } from './Orcar';

// Como achar no estoque a peça de cada ponto da inspeção.
const NO_ESTOQUE: Record<string, RegExp[]> = {
  'Óleo do motor': [/^óleo(?!.*c[âa]mbio)/i], 'Filtro de óleo': [/filtro de óleo/i], 'Filtro de ar': [/filtro de ar(?!-| condic)/i], 'Filtro de ar-condicionado': [/filtro de ar.?condicionado|cabine/i],
  'Pastilhas dianteiras': [/pastilha.*dianteir/i], 'Pastilhas traseiras': [/pastilha.*traseir/i], 'Discos de freio': [/disco/i], 'Fluido de freio': [/fluido de freio/i],
  'Arrefecimento': [/arrefecimento|aditivo/i], 'Pneus': [/pneu/i], 'Bateria': [/bateria/i], 'Correias': [/correia/i], 'Palhetas': [/palheta/i], 'Luzes': [/l[âa]mpada/i],
};
type Item = { id: string; nome: string; marca: string; qtd: number; pecaValor: number; maoObra: number; pedido: boolean; aprovado?: boolean; foto?: boolean; feito?: boolean };
type OS = { id: string; numero: number; cliente: string; carro: string; placa: string; km: string; combustivel: string; pedido: string; obs: string; mecanico: string; status: string; fotos: Record<string, number>; inspecao: Record<string, string>; itens: Item[]; link?: string; retornoEm?: number; criadoEm: number; recusados?: string[]; aprovacao?: { em: number; aparelho: string } };
type Dados = { ordens: OS[]; agendados: { id: string; nome: string; carro: string; pedido: string; quando: string; recusados?: string[] }[]; estoque: { ref: string; nome: string; preco: number; qtd: number }[]; aberta?: string };

const ETAPAS: Record<string, string> = { checkin: 'Check-in', fila: 'Na espera', diagnostico: 'Inspeção', aprovacao: 'Aguardando cliente', servico: 'Aprovado, pode fazer', recusado: 'Cliente não aprovou', pronto: 'Pronto', entregue: 'Entregue' };
// O que fazer em seguida, em português simples.
const PROXIMO: Record<string, string> = { checkin: 'Tirar as fotos do carro', fila: 'Começar a inspeção', diagnostico: 'Terminar a inspeção e enviar o orçamento', aprovacao: 'Aguardar o cliente responder', servico: 'Fazer o serviço e marcar o que já foi feito', recusado: 'Entregar o carro', pronto: 'Entregar o carro ao cliente' };
const PASSOS = [['checkin', 'Check-in'], ['fila', 'Espera'], ['diagnostico', 'Inspeção'], ['aprovacao', 'Aprovação'], ['servico', 'Serviço'], ['pronto', 'Pronto'], ['entregue', 'Entregue']];
const FOTOS = [
  ['frente', 'Frente do carro', 'Fique de frente, com o para-choque inteiro e a placa.'],
  ['frente-motorista', 'Quina dianteira do motorista', 'Pegue a frente e a lateral juntas.'],
  ['lado-motorista', 'Lateral do motorista', 'O carro inteiro, de roda a roda.'],
  ['traseira-motorista', 'Quina traseira do motorista', 'Pegue a traseira e a lateral juntas.'],
  ['traseira', 'Traseira', 'Para-choque, lanternas e placa.'],
  ['lado-passageiro', 'Lateral do passageiro', 'O carro inteiro, de roda a roda.'],
  ['painel', 'Painel ligado', 'Mostre a quilometragem, o combustível e as luzes acesas.'],
  ['interior', 'Interior', 'Bancos e console, com os objetos que ficaram no carro.'],
];
const PONTOS = ['Óleo do motor', 'Filtro de óleo', 'Filtro de ar', 'Filtro de ar-condicionado', 'Pastilhas dianteiras', 'Pastilhas traseiras', 'Discos de freio', 'Fluido de freio', 'Arrefecimento', 'Pneus', 'Suspensão', 'Bateria', 'Correias', 'Palhetas', 'Luzes'];
const reais = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const soma = (l: Item[]) => l.reduce((s, i) => s + i.pecaValor * i.qtd + i.maoObra, 0);
const novoItem = { nome: '', marca: '', qtd: '1', pecaValor: '', maoObra: '', ref: '', pedido: false };
// "Onix 2020" vira carro "Onix" e ano "2020".
const separa = (c = '') => { const m = /^(.*?)\s*((?:19|20)\d\d)$/.exec(c); return { carro: m ? m[1] : c, ano: m ? m[2] : '' }; };
const semNovo = { leadId: '', nome: '', telefone: '', carro: '', ano: '', pedido: '', placa: '', aniversario: '', outro: '' };
const PEDIDOS = ['Troca de óleo', 'Revisão', 'Freios', 'Suspensão', 'Alinhamento', 'Ar-condicionado', 'Barulho', 'Luz no painel'];

const reduzir = (f: File) => new Promise<string>((ok, erro) => {
  const img = new Image();
  img.onload = () => {
    const k = Math.min(1, 1280 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(img.src); ok(c.toDataURL('image/jpeg', 0.8));
  };
  img.onerror = () => erro(new Error('Não consegui ler a foto.'));
  img.src = URL.createObjectURL(f);
});

// Carro visto de cima: a bolinha mostra onde ficar para cada foto.
const PONTO: Record<string, [number, number]> = { frente: [100, 16], 'frente-motorista': [42, 36], 'lado-motorista': [34, 112], 'traseira-motorista': [42, 190], traseira: [100, 208], 'lado-passageiro': [166, 112], painel: [86, 84], interior: [100, 126] };
function Onde({ a }: { a: string }) {
  const [x, y] = PONTO[a] || [100, 112];
  return (
    <svg className="ci-carro" viewBox="0 0 200 224" aria-hidden>
      <rect x="62" y="40" width="76" height="146" rx="28" />
      <path d="M72 80q28-13 56 0l-5 18H77Z M77 148h46l5 16q-28 10-56 0Z" />
      <path d="M62 66h-9v26h9M138 66h9v26h-9M62 140h-9v26h9M138 140h9v26h-9" />
      <text x="100" y="60" textAnchor="middle">FRENTE</text>
      <circle className="onda" cx={x} cy={y} r="13" /><circle className="pt-foto" cx={x} cy={y} r="9" />
    </svg>
  );
}

// Janela que sobe de baixo no celular e aparece no centro no computador.
function Janela({ fechar, children }: { fechar: () => void; children: ReactNode }) {
  return (
    <div className="jn-fundo" onClick={fechar}>
      <div className="jn" role="dialog" onClick={(e) => e.stopPropagation()}>
        <button className="jn-x" aria-label="Fechar" onClick={fechar}><X size={16} /></button>
        {children}
      </div>
    </div>
  );
}

type Aviso = { titulo: string; texto: string } | null;
type Confirma = { titulo: string; texto: string; botao: string; fazer: () => void } | null;

export function Ordens({ id, abrir }: { id: string; abrir: (id: string) => void }) {
  const [d, setD] = useState<Dados | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [novo, setNovo] = useState(semNovo);
  const [chegou, setChegou] = useState(false);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [outro, setOutro] = useState(false);
  const [busca, setBusca] = useState('');
  const [fase, setFase] = useState('abertas');
  const [item, setItem] = useState(novoItem);
  const [somar, setSomar] = useState(false);
  const [editando, setEditando] = useState('');
  const [tela, setTela] = useState(0);
  const [perg, setPerg] = useState(0);
  const [foto, setFoto] = useState('');
  const [aviso, setAviso] = useState<Aviso>(null);
  const [confirma, setConfirma] = useState<Confirma>(null);
  const carregar = useCallback(() => api('/api/sdr/os').then(setD).catch((x) => setErro(x.message)), []);
  useEffect(() => { void carregar(); const t = setInterval(() => void carregar(), 4000); return () => clearInterval(t); }, [carregar]);
  useEffect(() => { setErro(''); setItem(novoItem); setSomar(false); setTela(0); setPerg(0); setFoto(''); setConfirma(null); }, [id]);
  const fazer = async (corpo: object): Promise<Dados | null> => {
    setOcupado(true);
    try { setErro(''); const r = await api('/api/sdr/os', corpo); setD(r); return r; }
    catch (x) { setErro(x instanceof Error ? x.message : 'Não deu certo.'); return null; }
    finally { setOcupado(false); }
  };
  useEffect(() => {
    if (!id.startsWith('novo-') || !d) return;
    const a = d.agendados.find((x) => x.id === id.slice(5));
    if (a) { setNovo({ ...semNovo, leadId: a.id, nome: a.nome, ...separa(a.carro) }); setChegou(true); }
    abrir('');
  }, [id, d]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <p className="of-vazio">{erro || 'Carregando…'}</p>;
  const os = d.ordens.find((o) => o.id === id);
  const alerta = erro && <p role="alert" className="of-erro">{erro}</p>;

  if (!os) {
    const lista = [...d.ordens].sort((a, b) => Number(a.status === 'entregue') - Number(b.status === 'entregue') || b.criadoEm - a.criadoEm);
    const vistas = lista.filter((o) => (busca ? `${o.placa} ${o.cliente}`.toLowerCase().includes(busca.trim().toLowerCase()) : fase === 'abertas' ? o.status !== 'entregue' : o.status === fase));
    const agendado = d.agendados.find((a) => a.id === novo.leadId);
    return (
      <div className="os os-inicio">
        {alerta}
        <button className="forte os-chegou" onClick={() => setChegou(true)}><Plus size={17} /> Carro chegou</button>
        <div className="pm-chips os-filtro">
          {([['abertas', 'Em aberto'], ['aprovacao', 'Aguardando cliente'], ['servico', 'Aprovadas'], ['pronto', 'Prontas'], ['entregue', 'Entregues']] as const).map(([k, n]) => <button key={k} className={fase === k ? 'on' : ''} onClick={() => setFase(k)}>{n}<em>{lista.filter((o) => (k === 'abertas' ? o.status !== 'entregue' : o.status === k)).length}</em></button>)}
        </div>
        <input placeholder="Buscar por placa ou cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <div className="os-cards">
          {vistas.map((o) => (
            <button key={o.id} className={`os-caixa os-card st-${o.status}`} onClick={() => abrir(o.id)}>
              <span className="oc-topo"><em><i />{ETAPAS[o.status]}</em><small>OS {o.numero}</small></span>
              <Placa v={o.placa} />
              <span className="oc-info"><b>{o.carro || 'Sem carro'}</b><span>{o.cliente} · {o.pedido || 'a avaliar'}</span>{!!o.itens.length && <strong>{reais(soma(o.itens))}</strong>}</span>
              <span className="oc-passos" aria-hidden>{PASSOS.map(([k], i) => <i key={k} className={i <= PASSOS.findIndex((x) => x[0] === (o.status === 'recusado' ? 'servico' : o.status)) ? 'ok' : ''} />)}</span>
              <span className="oc-prox">{PROXIMO[o.status] ? <span><small>{o.status === 'aprovacao' ? 'Agora' : 'Próximo passo'}</small>{PROXIMO[o.status]}</span> : <span><small>Concluída</small>Ver a ordem</span>}<i><ChevronRight size={17} /></i></span>
            </button>
          ))}
        </div>
        {!vistas.length && <p className="of-vazio">Nenhuma ordem aqui.</p>}
        {chegou && (
          <Janela fechar={() => setChegou(false)}>
            <form className="os-form jn-corpo cg" onSubmit={async (ev) => {
              ev.preventDefault();
              const nasc = novo.aniversario.split('/').slice(0, 2).join('/');
              const r = await fazer({ acao: 'abrir', ...novo, carro: [novo.carro, novo.ano].filter(Boolean).join(' '), pedido: [...marcados, outro ? novo.outro : ''].filter(Boolean).join(', '), aniversario: nasc });
              if (r?.aberta) { setNovo(semNovo); setMarcados([]); setOutro(false); setChegou(false); abrir(r.aberta); }
            }}>
              <h3>Carro chegou</h3>
              {alerta}
              {!!d.agendados.length && <div className="cg-marc"><small>Tinha horário marcado? Toque no nome</small><div>{d.agendados.slice(0, 6).map((a) => <button type="button" key={a.id} className={novo.leadId === a.id ? 'on' : ''} onClick={() => setNovo(novo.leadId === a.id ? semNovo : { ...semNovo, leadId: a.id, nome: a.nome, ...separa(a.carro), placa: novo.placa })}>{a.nome}</button>)}</div></div>}
              <label>Placa<input className="cg-placa" placeholder="ABC1D23" maxLength={8} autoCapitalize="characters" value={novo.placa} onChange={(e) => setNovo({ ...novo, placa: e.target.value.toUpperCase() })} /></label>
              {novo.placa && <Placa v={novo.placa} />}
              <label>Nome do cliente<input required={!novo.leadId && !d.ordens.some((o) => novo.placa && o.placa === novo.placa)} value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} /></label>
              <label>WhatsApp<input inputMode="tel" placeholder="DDD + número" value={novo.telefone} onChange={(e) => setNovo({ ...novo, telefone: e.target.value })} /></label>
              <div className="cg-2"><label>Carro<input placeholder="Onix" value={novo.carro} onChange={(e) => setNovo({ ...novo, carro: e.target.value })} /></label><label>Ano<input inputMode="numeric" maxLength={4} placeholder="2020" value={novo.ano} onChange={(e) => setNovo({ ...novo, ano: e.target.value.replace(/\D/g, '') })} /></label></div>
              <div className="cg-ped"><small>O que o cliente pediu?</small><div>
                {PEDIDOS.map((x) => <button type="button" key={x} className={marcados.includes(x) ? 'on' : ''} onClick={() => setMarcados(marcados.includes(x) ? marcados.filter((y) => y !== x) : [...marcados, x])}>{x}</button>)}
                <button type="button" className={outro ? 'on' : ''} onClick={() => setOutro(!outro)}>+ Outro</button>
              </div></div>
              {outro && <input autoFocus aria-label="Outro pedido" placeholder="Escreva o que o cliente pediu" value={novo.outro} onChange={(e) => setNovo({ ...novo, outro: e.target.value })} />}
              <label>Data de nascimento<input inputMode="numeric" placeholder="dia/mês/ano" maxLength={10} value={novo.aniversario} onChange={(e) => { const n = e.target.value.replace(/\D/g, '').slice(0, 8); setNovo({ ...novo, aniversario: [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join('/') }); }} /></label>
              {agendado?.recusados?.length ? <p>Ficou para depois: {agendado.recusados.join(', ')}</p> : null}
              <button className="forte os-grande" disabled={ocupado}>Começar check-in</button>
            </form>
          </Janela>
        )}
      </div>
    );
  }

  const enviarFoto = async (angulo: string, f?: File) => { if (f) try { if (await fazer({ acao: 'foto', id: os.id, angulo, foto: await reduzir(f) })) setFoto(''); } catch (x) { setErro((x as Error).message); } };
  const tiradas = FOTOS.filter(([a]) => os.fotos[a]).length;
  const atualFoto = FOTOS.find(([a]) => a === foto) || FOTOS.find(([a]) => !os.fotos[a]);
  const avarias = Object.keys(os.fotos).filter((a) => a.startsWith('avaria'));
  const campo = (k: 'carro' | 'placa' | 'km' | 'combustivel' | 'pedido' | 'obs' | 'mecanico', rotulo: string) => (
    <label key={os.id + k}>{rotulo}<input defaultValue={os[k]} onBlur={(e) => e.target.value !== os[k] && void fazer({ acao: 'dados', id: os.id, [k]: e.target.value })} /></label>
  );
  const miniatura = (a: string, nome: string) => <a key={a} href={`/api/sdr/os/${os.id}/foto/${a}`} target="_blank" rel="noreferrer"><img src={`/api/sdr/os/${os.id}/foto/${a}?v=${os.fotos[a]}`} alt={nome} /><small>{nome}</small></a>;
  const camera = (rotulo: ReactNode, angulo: string, classe = '') => <label className={`os-camera ${classe}`}>{rotulo}<input type="file" accept="image/*" capture="environment" hidden disabled={ocupado} onChange={(e) => { void enviarFoto(angulo, e.target.files?.[0]); e.target.value = ''; }} /></label>;
  // Faz a ação e mostra a janela dizendo o que vem depois.
  const avancar = async (acao: string, depois: Aviso) => { setConfirma(null); if (await fazer({ acao, id: os.id })) { setTela(0); setAviso(depois); window.scrollTo(0, 0); } };
  const botao = (rotulo: string, onClick: () => void, forte = true) => <button className={forte ? 'forte os-grande' : 'os-grande'} disabled={ocupado} onClick={onClick}>{rotulo}</button>;
  const diag = os.status === 'diagnostico';
  const passo = PASSOS.findIndex((p) => p[0] === (os.status === 'recusado' ? 'servico' : os.status));
  // Marcou "Trocar": se a peça está no estoque, já entra no orçamento com o preço. Senão, abre a escolha.
  const escolher = (p: string, v: string) => {
    void fazer({ acao: 'inspecao', id: os.id, ponto: p, valor: v });
    if (v !== 'trocar' || os.itens.some((i) => i.nome === p)) return;
    const viscosidade = OLEO.find(([re]) => re.test(os.carro));
    const oleo = p === 'Óleo do motor';
    const achados = d.estoque.filter((x) => x.qtd > 0 && x.preco > 0 && !/cópia/i.test(x.nome) && NO_ESTOQUE[p]?.some((re) => re.test(x.nome)));
    const peca = (oleo && achados.find((x) => viscosidade && x.nome.replace('-', '').includes(viscosidade[1].replace('-', '')) && /\(1 L\)/.test(x.nome))) || (oleo ? achados.find((x) => /\(1 L\)/.test(x.nome)) : achados[0]);
    if (!peca) { setItem({ ...novoItem, nome: p }); setSomar(true); return; }
    void fazer({ acao: 'item', id: os.id, nome: p, marca: peca.nome.slice(0, 30), qtd: oleo ? viscosidade?.[2] ?? 4 : 1, pecaValor: peca.preco, maoObra: CATALOGO[p]?.[0].mao ?? 0, ref: peca.ref });
  };
  const vistos = PONTOS.filter((p) => os.inspecao[p]).length;

  // Dados da chegada: uma pergunta por vez.
  const PERGUNTAS = [
    { k: 'carro', titulo: 'Confira o carro', dica: 'Já veio do cadastro. Corrija se precisar.' },
    { k: 'km', titulo: 'Quantos km marca?', dica: 'Só os números que aparecem no painel' },
    { k: 'gasolina', titulo: 'Foto da gasolina', dica: 'O ponteiro do combustível precisa aparecer' },
    { k: 'pedido', titulo: 'Confira o pedido', dica: 'Anote riscos ou objetos no carro, se houver.' },
  ] as const;
  const q = PERGUNTAS[perg];
  const ultima = perg === PERGUNTAS.length - 1;
  const responder = async (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const campos = Object.fromEntries([...new FormData(ev.currentTarget)].map(([k, v]) => [k, String(v).trim()]));
    if (Object.entries(campos).some(([k, v]) => v !== os[k as 'carro']) && !(await fazer({ acao: 'dados', id: os.id, ...campos }))) return;
    if (ultima) await avancar('concluirCheckin', { titulo: 'Check-in concluído', texto: 'O carro entrou na fila. Agora escolha o mecânico e inicie a inspeção.' });
    else setPerg(perg + 1);
  };

  let rodape: ReactNode = null;
  if (os.status === 'checkin') rodape = tela === 0
    ? botao(tiradas === FOTOS.length ? 'Continuar para os dados' : `Continuar (${tiradas} de ${FOTOS.length} fotos)`, () => setTela(1), tiradas === FOTOS.length)
    : <>{botao('Voltar', () => (perg ? setPerg(perg - 1) : setTela(0)), false)}<button form="os-pergunta" className="forte os-grande" disabled={ocupado}>{ultima ? 'Concluir check-in' : 'Continuar'}</button></>;
  if (os.status === 'fila') rodape = botao('Iniciar inspeção', () => void avancar('iniciarInspecao', { titulo: 'Inspeção iniciada', texto: 'Confira os itens do carro. Ao tocar em Trocar, você já monta o orçamento.' }));
  if (diag) rodape = tela === 0
    ? botao(`Revisar orçamento${os.itens.length ? ` · ${reais(soma(os.itens))}` : ''}`, () => setTela(1))
    : <>{botao('Voltar à inspeção', () => setTela(0), false)}{botao('Enviar ao cliente', () => setConfirma({ titulo: 'Enviar o orçamento?', texto: `${os.cliente} recebe ${os.itens.length} item(ns), total de ${reais(soma(os.itens))}.`, botao: 'Enviar orçamento', fazer: () => void avancar('enviarOrcamento', { titulo: 'Orçamento enviado', texto: 'Quando o cliente responder, esta tela muda sozinha.' }) }))}</>;
  if (os.status === 'aprovacao') rodape = botao('Reenviar orçamento', () => void avancar('enviarOrcamento', { titulo: 'Orçamento reenviado', texto: 'O cliente recebeu o link de novo.' }), false);
  // O botão de carro pronto só aparece depois que cada serviço aprovado foi marcado como feito.
  const aprovados = os.itens.filter((i) => i.aprovado), feitos = aprovados.filter((i) => i.feito).length;
  if ((os.status === 'servico' && feitos === aprovados.length) || os.status === 'recusado') rodape = botao('Carro pronto', () => setConfirma({ titulo: 'Avisar que está pronto?', texto: `${os.cliente} recebe a mensagem de carro pronto.`, botao: 'Avisar cliente', fazer: () => void avancar('pronto', { titulo: 'Cliente avisado', texto: 'Quando buscarem o carro, toque em Carro entregue.' }) }));
  if (os.status === 'pronto') rodape = botao('Carro entregue', () => setConfirma({ titulo: 'Confirmar a entrega?', texto: 'A ordem é encerrada e o retorno do cliente fica programado.', botao: 'Confirmar entrega', fazer: () => void avancar('entregue', { titulo: 'Entrega registrada', texto: 'Ordem encerrada. A pesquisa de satisfação e o retorno seguem sozinhos.' }) }));

  return (
    <div className="os os-app">
      <header className="os-cabeca">
        <button aria-label="Voltar para as ordens" onClick={() => abrir('')}><ArrowLeft size={18} /></button>
        <div><b>{os.carro || os.cliente}</b><small>OS {os.numero} · {os.cliente}</small>{os.placa && <Placa v={os.placa} p />}</div>
        <em className={`os-st ${os.status}`}>{ETAPAS[os.status]}</em>
      </header>
      <ol className="os-passos">{PASSOS.map(([k, n], i) => <li key={k} className={i < passo ? 'feito' : i === passo ? 'atual' : ''}><i />{n}</li>)}</ol>
      <p className="os-passo-nome">Etapa {passo + 1} de {PASSOS.length} · {PASSOS[passo]?.[1]}</p>

      <div className="os-corpo" key={os.status + tela}>
        {alerta}
        {os.status === 'checkin' && tela === 0 && (
          <section className="os-caixa os-foto ci">
            {atualFoto ? (
              <div key={atualFoto[0]} className="ci-passo">
                <small>Foto {FOTOS.indexOf(atualFoto) + 1} de {FOTOS.length}</small>
                <progress max={FOTOS.length} value={FOTOS.indexOf(atualFoto) + 1} />
                <h3>{atualFoto[1]}</h3>
                <p>{atualFoto[2]}</p>
                <Onde a={atualFoto[0]} />
                {os.fotos[atualFoto[0]] && <img className="ci-feita" src={`/api/sdr/os/${os.id}/foto/${atualFoto[0]}?v=${os.fotos[atualFoto[0]]}`} alt={atualFoto[1]} />}
                {camera(<><Camera size={24} /><span>{ocupado ? 'Enviando…' : os.fotos[atualFoto[0]] ? 'Tirar de novo' : 'Tirar foto'}</span></>, atualFoto[0], 'ci-bt')}
              </div>
            ) : <div className="os-ok"><Check size={30} /><h3>Todas as fotos tiradas</h3></div>}
            <div className="ci-lista">{FOTOS.map(([a, n]) => <button key={a} type="button" className={`${os.fotos[a] ? 'ok' : ''} ${atualFoto?.[0] === a ? 'on' : ''}`} onClick={() => setFoto(a)}><i>{os.fotos[a] ? <Check size={12} /> : ''}</i>{n}</button>)}</div>
            {!!avarias.length && <div className="os-fotos">{avarias.map((a, i) => miniatura(a, `Avaria ${i + 1}`))}</div>}
            {avarias.length < 20 && camera('Fotografar risco ou amassado', `avaria-${avarias.length + 1}`)}
          </section>
        )}
        {os.status === 'checkin' && tela === 1 && (
          <form id="os-pergunta" key={q.k} className="os-caixa os-pergunta" onSubmit={(ev) => void responder(ev)}>
            {tiradas < FOTOS.length && <button type="button" className="ci-falta" onClick={() => { setFoto(''); setTela(0); }}>Faltam {FOTOS.length - tiradas} foto(s). Toque para tirar agora →</button>}
            <small>Passo {perg + 1} de {PERGUNTAS.length}</small>
            <progress max={PERGUNTAS.length} value={perg + 1} />
            <h3>{q.titulo}</h3>
            <p>{q.dica}</p>
            {q.k === 'carro' && <><label>Carro e ano<input name="carro" defaultValue={os.carro} required /></label><label>Placa<input name="placa" defaultValue={os.placa} required autoCapitalize="characters" /></label>{os.placa && <Placa v={os.placa} />}</>}
            {q.k === 'km' && <input name="km" aria-label="Quilometragem" placeholder="45000" defaultValue={os.km} required inputMode="numeric" pattern="[0-9. ]+" title="Só números" />}
            {q.k === 'gasolina' && <>{os.fotos.painel && <img src={`/api/sdr/os/${os.id}/foto/painel?v=${os.fotos.painel}`} alt="Painel do carro" />}{camera(<><Camera size={22} /><span>{os.fotos.painel ? 'Tirar outra foto' : 'Tirar foto'}</span></>, 'painel')}</>}
            {q.k === 'pedido' && <><label>O que o cliente pediu<textarea name="pedido" rows={3} defaultValue={os.pedido} /></label><label>Observação (pode ficar em branco)<textarea name="obs" rows={3} defaultValue={os.obs} /></label></>}
            <button type="button" className="ci-voltar" onClick={() => { setFoto(''); setTela(0); }}><Camera size={16} /> Voltar para as fotos</button>
          </form>
        )}

        {os.status === 'fila' && <section className="os-caixa os-form">{campo('mecanico', 'Mecânico responsável')}<p><b>Cliente pediu:</b> {os.pedido || 'avaliar'}</p></section>}

        {diag && tela === 0 && (
          <section className="os-caixa">
            <b>Inspeção · {vistos} de {PONTOS.length}</b>
            <progress max={PONTOS.length} value={vistos} />
            {PONTOS.map((p) => (
              <div className="os-ponto" key={p}>
                <span>{p}</span>
                {['ok', 'trocar'].map((v) => <button key={v} className={os.inspecao[p] === v ? `on ${v}` : ''} onClick={() => escolher(p, v)}>{v === 'ok' ? 'OK' : 'Trocar'}</button>)}
              </div>
            ))}
          </section>
        )}

        {os.status === 'aprovacao' && <section className="os-caixa os-ok"><i className="os-espera" /><h3>Aguardando o cliente</h3><p>A tela muda sozinha quando a resposta chegar.</p>{os.link && <a href={os.link} target="_blank" rel="noreferrer">Ver o que o cliente recebeu</a>}</section>}

        {(os.status === 'servico' || os.status === 'recusado' || os.status === 'pronto' || os.status === 'entregue') && (
          <section className="os-caixa os-ficha">
            <h3>{os.status === 'recusado' ? 'Nada foi aprovado' : os.status === 'servico' ? 'O que fazer' : 'Resumo do serviço'}</h3>
            {os.status === 'servico' && aprovados.length > 0 && <>
              <p>Toque em cada serviço quando terminar. {feitos} de {aprovados.length} feitos.</p>
              <div className="fz">{aprovados.map((i) => <button key={i.id} type="button" className={i.feito ? 'ok' : ''} aria-pressed={!!i.feito} disabled={ocupado} onClick={() => void fazer({ acao: 'feito', id: os.id, item: i.id })}><i>{i.feito && <Check size={16} />}</i><span>{i.nome} {i.marca}</span></button>)}</div>
            </>}
            {os.status !== 'servico' && os.itens.length > 0 && <ul>{os.itens.map((i) => <li key={i.id} className={i.aprovado ? 'sim' : 'nao'}>{i.aprovado ? <Check size={15} /> : <X size={15} />}<span>{i.nome} {i.marca}</span></li>)}</ul>}
            <p><b>Cliente pediu:</b> {os.pedido || 'avaliar'}</p>
            {os.obs && <p><b>Observações:</b> {os.obs}</p>}
            <p>Mecânico: {os.mecanico || '—'} · {os.km || '—'} km</p>
          </section>
        )}
        {os.status === 'entregue' && os.retornoEm && <p className="os-caixa">Retorno programado para {new Date(os.retornoEm).toLocaleDateString('pt-BR')}.</p>}

        {((diag && tela === 1) || (!diag && os.itens.length > 0)) && (
          <section className="os-caixa">
            <b>Orçamento · {reais(soma(os.itens))}</b>
            {!os.itens.length && <p>Nenhum item ainda.</p>}
            {os.itens.map((i) => (
              <div className="os-item" key={i.id}>
                <span>{i.nome} {i.marca && `· ${i.marca}`}<small>Peça {i.qtd} x {reais(i.pecaValor)} · mão de obra {reais(i.maoObra)}</small>
                  {diag && <label className="os-camera">{i.foto ? 'Foto anexada · trocar' : 'Foto do problema'}<input type="file" accept="image/*" capture="environment" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) try { await fazer({ acao: 'fotoItem', id: os.id, item: i.id, foto: await reduzir(f) }); } catch (x) { setErro((x as Error).message); } }} /></label>}</span>
                <b>{reais(soma([i]))}</b>
                {os.status !== 'entregue' && <button className="vl-bt" onClick={() => setEditando(editando === i.id ? '' : i.id)}>{editando === i.id ? 'Fechar' : 'Mudar valor'}</button>}
                {editando === i.id && <form className="vl" onSubmit={async (ev) => { ev.preventDefault(); const f = new FormData(ev.currentTarget), n = (k: string) => Number(String(f.get(k)).replace(',', '.')) || 0; if (await fazer({ acao: 'editarItem', id: os.id, item: i.id, pecaValor: n('peca'), maoObra: n('mao') })) setEditando(''); }}>
                  <label>Peça{i.qtd > 1 ? ' (cada)' : ''} R$<input name="peca" inputMode="decimal" defaultValue={i.pecaValor} /></label><label>Mão de obra R$<input name="mao" inputMode="decimal" defaultValue={i.maoObra} /></label><button className="forte" disabled={ocupado}>Salvar</button>
                </form>}
                {diag ? <button aria-label={`Tirar ${i.nome}`} onClick={() => void fazer({ acao: 'tirarItem', id: os.id, item: i.id })}><X size={14} /></button> : i.aprovado !== undefined && <em className={`os-st ${i.aprovado ? 'servico' : 'recusado'}`}>{i.aprovado ? 'Aprovado' : 'Recusado'}</em>}
              </div>
            ))}
            {diag && <button onClick={() => { setItem(novoItem); setSomar(true); }}><Plus size={14} /> Adicionar outro item</button>}
          </section>
        )}
        {os.aprovacao && <p className="os-caixa"><small>Resposta do cliente registrada em {new Date(os.aprovacao.em).toLocaleString('pt-BR')}</small></p>}

        {!!os.recusados?.length && os.status !== 'entregue' && <p className="os-caixa">Ficou para depois em outra visita: <b>{os.recusados.join(', ')}</b></p>}
        {os.status !== 'checkin' && <details className="os-caixa"><summary>Fotos da chegada ({Object.keys(os.fotos).length})</summary><div className="os-fotos">{FOTOS.filter(([a]) => os.fotos[a]).map(([a, n]) => miniatura(a, n))}{avarias.map((a, i) => miniatura(a, `Avaria ${i + 1}`))}</div></details>}
        {os.placa && d.ordens.some((o) => o.id !== os.id && o.placa === os.placa) && (
          <details className="os-caixa"><summary>Histórico do carro <Placa v={os.placa} p /></summary>
            {d.ordens.filter((o) => o.id !== os.id && o.placa === os.placa).map((o) => <button key={o.id} onClick={() => abrir(o.id)}>OS {o.numero} · {new Date(o.criadoEm).toLocaleDateString('pt-BR')} · {o.km} km · {o.itens.filter((i) => i.aprovado).map((i) => i.nome).join(', ') || o.pedido}</button>)}
          </details>
        )}
      </div>

      {rodape && <footer className="os-rodape">{rodape}</footer>}

      {somar && diag && (
        <Janela fechar={() => setSomar(false)}>
          {alerta}
          <Orcar inicial={item} carro={os.carro} historico={d.ordens.flatMap((o) => o.itens)} ocupado={ocupado}
            adicionar={async (i) => { if (await fazer({ acao: 'item', id: os.id, ...i })) { setItem(novoItem); setSomar(false); } }} />
        </Janela>
      )}
      {confirma && (
        <Janela fechar={() => setConfirma(null)}>
          <div className="jn-corpo jn-meio"><h3>{confirma.titulo}</h3><p>{confirma.texto}</p>{botao(confirma.botao, confirma.fazer)}{botao('Agora não', () => setConfirma(null), false)}</div>
        </Janela>
      )}
      {aviso && (
        <Janela fechar={() => setAviso(null)}>
          <div className="jn-corpo jn-meio"><i className="jn-ok"><Check size={28} /></i><h3>{aviso.titulo}</h3><p>{aviso.texto}</p>{botao('Continuar', () => setAviso(null))}{botao('Voltar para as ordens', () => { setAviso(null); abrir(''); }, false)}</div>
        </Janela>
      )}
    </div>
  );
}
