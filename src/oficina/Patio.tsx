import { Placa } from './Placa';
// Pátio em 3D: elevadores, alinhamento e pátio numa cena que gira com o mouse.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import './patio.css';
import { FORMATOS, MODELOS, formatoDe, type Formato } from './modelos';
import { Mundo, type CarroInfo, type EstadoPatio } from './mundo3d';

type Carro = CarroInfo;
type Estado = EstadoPatio;
const SITUACAO = { servico: 'Em serviço', aprovacao: 'Esperando aprovação', peca: 'Esperando peça' };

const api = async (corpo?: object) => {
  const r = await fetch('/api/sdr/patio', corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } : undefined);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Não deu certo.');
  return j as Estado;
};
const tempo = (desde: number) => { const m = Math.max(0, Math.round((Date.now() - desde) / 60000)); return m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`; };

function usePatio() {
  const [e, setE] = useState<Estado | null>(null);
  const [erro, setErro] = useState('');
  const carregar = useCallback(() => api().then(setE).catch((x) => setErro(x.message)), []);
  useEffect(() => {
    void carregar();
    const t = setInterval(() => void carregar(), 4000);
    return () => clearInterval(t);
  }, [carregar]);
  const fazer = async (corpo: object) => {
    try { setErro(''); setE(await api(corpo)); } catch (x) { setErro(x instanceof Error ? x.message : 'Não deu certo.'); }
  };
  return { e, erro, fazer };
}

const tipoDe = (c: Carro): Formato => c.tipo || formatoDe(c.carro) || 'hatch';

export function Patio({ nome = 'Oficina' }: { nome?: string }) {
  const { e, erro, fazer } = usePatio();
  const host = useRef<HTMLDivElement>(null);
  const mundo = useRef<Mundo | null>(null);
  const [sel, setSel] = useState(() => new URLSearchParams(window.location.search).get('foco') || '');
  const [girar, setGirar] = useState(false);
  const pular = useRef(false);
  const [novo, setNovo] = useState({ carro: '', servico: '', mecanico: '', tipo: '' });
  const reconhecido = formatoDe(novo.carro);

  useEffect(() => {
    if (!host.current) return;
    const m = new Mundo(host.current, (k) => setSel((a) => (k === a ? '' : k)));
    mundo.current = m;
    return () => { m.destruir(); mundo.current = null; };
  }, []);
  useEffect(() => { if (e) mundo.current?.atualizar({ ...e, alinhamento: e.alinhamento ?? null }); }, [e]);
  useEffect(() => { mundo.current?.selecionar(sel, !pular.current); pular.current = false; }, [sel, e?.elevadores.length]);
  useEffect(() => { mundo.current?.girar(girar); }, [girar]);
  useEffect(() => { mundo.current?.definirNome(nome); }, [nome, e?.elevadores.length]);

  const doSel: Carro | null | undefined = !e ? undefined : sel === 'al' ? e.alinhamento : sel.startsWith('e') ? e.elevadores[Number(sel.slice(1))] : undefined;
  const doPatio = e && sel.startsWith('p:') ? e.patio.find((c) => c.id === sel.slice(2)) : undefined;
  const nomeSel = doPatio ? 'Aguardando no pátio' : sel === 'al' ? 'Alinhamento' : sel.startsWith('e') ? `Elevador ${Number(sel.slice(1)) + 1}` : '';
  const alvoSel = sel === 'al' ? 'alinhamento' : Number(sel.slice(1));
  const livre = e ? e.elevadores.findIndex((x) => !x) : -1;
  const ocupados = e ? e.elevadores.filter(Boolean).length + (e.alinhamento ? 1 : 0) : 0;
  const parados = e ? [...e.elevadores, e.alinhamento].filter((c) => c && c.situacao !== 'servico').length : 0;

  return (
    <div className="pt">
      <div className="pt-topo">
        <span><b>{ocupados}</b> de {e ? e.elevadores.length + 1 : 0} vagas ocupadas</span>
        {parados > 0 && <span className="pt-alerta"><b>{parados}</b> parado{parados > 1 ? 's' : ''} esperando</span>}
        <span><b>{e?.patio.length ?? 0}</b> aguardando no pátio</span>
        <label>Elevadores <input type="number" min={1} max={8} value={e?.elevadores.length ?? 3} onChange={(ev) => void fazer({ acao: 'quantidade', total: +ev.target.value })} /></label>
      </div>
      {erro && <p role="alert" className="pt-erro">{erro}</p>}

      <div className="m3">
        <div className="m3-host" ref={host} />
        <div className="m3-barra">
          {[['geral', 'Visão geral'], ['elevadores', 'Elevadores'], ['al', 'Alinhamento'], ['patio', 'Pátio']].map(([k, n]) => <button key={k} onClick={() => { if (k === 'al') { setSel('al'); } else { if (sel) pular.current = true; setSel(''); mundo.current?.foco(k); } }}>{n}</button>)}
          <button className={girar ? 'on' : ''} onClick={() => setGirar(!girar)}>{girar ? 'Parar giro' : 'Girar sozinho'}</button>
        </div>
        <p className="m3-dica">Arraste para girar · role para aproximar · botão direito para mover · clique num carro ou elevador para ver a ficha</p>
        {sel && e && doPatio && (
          <aside className="m3-card">
            <header><b>{nomeSel}</b><button onClick={() => setSel('')} aria-label="Fechar">×</button></header>
            <h3>{doPatio.carro}</h3>
            <dl>
              <div><dt>Serviço</dt><dd>{doPatio.servico}</dd></div>
              <div><dt>Tipo</dt><dd>{FORMATOS[tipoDe(doPatio)]}</dd></div>
              <div><dt>Mecânico</dt><dd>{doPatio.mecanico || 'Ainda sem mecânico'}</dd></div>
              <div><dt>Chegou</dt><dd>{tempo(doPatio.entrada)}</dd></div>
              <div><dt>Situação</dt><dd>Esperando vaga</dd></div>
            </dl>
            <button disabled={livre < 0} onClick={() => { void fazer({ acao: 'subir', id: doPatio.id }); setSel(''); }}>{livre < 0 ? 'Sem elevador livre' : `Levar para o elevador ${livre + 1}`}</button>
            <button disabled={Boolean(e.alinhamento)} onClick={() => { void fazer({ acao: 'subir', id: doPatio.id, destino: 'alinhamento' }); setSel(''); }}>{e.alinhamento ? 'Alinhamento ocupado' : 'Levar para o alinhamento'}</button>
          </aside>
        )}
        {sel && e && !doPatio && (
          <aside className="m3-card">
            <header><b>{nomeSel}</b><button onClick={() => setSel('')} aria-label="Fechar">×</button></header>
            {doSel ? (
              <>
                <h3>{doSel.carro}</h3>
                <dl>
                  <div><dt>Serviço</dt><dd>{doSel.servico}</dd></div>
                  <div><dt>Tipo</dt><dd>{FORMATOS[tipoDe(doSel)]}</dd></div>
                  <div><dt>Mecânico</dt><dd>{doSel.mecanico || 'Sem mecânico'}</dd></div>
                  <div><dt>No elevador</dt><dd>{tempo(doSel.entrada)}</dd></div>
                </dl>
                {doSel.situacao !== 'servico' && (
                  <div className="m3-aviso" data-sit={doSel.situacao}>
                    <b>{doSel.situacao === 'aprovacao' ? 'Por que está parado' : 'Por que está parado'}</b>
                    <p>{doSel.situacao === 'aprovacao' ? `O cliente ainda não aprovou o orçamento de ${doSel.servico.toLowerCase()}. Parado ${tempo(doSel.entrada).replace('há ', 'há ')} no elevador.` : `Falta uma peça para continuar ${doSel.servico.toLowerCase()}.`}</p>
                    <b>O que fazer</b>
                    <p>{doSel.situacao === 'aprovacao' ? 'Cobre o cliente: abra a conversa dele em Conversas e reenvie o link do orçamento. Se não aprovar, libere o elevador.' : 'Confirme o prazo com o fornecedor, avise o cliente e, se demorar, dê baixa para liberar o elevador.'}</p>
                  </div>
                )}
                <select aria-label="Situação" value={doSel.situacao} onChange={(ev) => void fazer({ acao: 'situacao', elevador: alvoSel, situacao: ev.target.value })}>{Object.entries(SITUACAO).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
                <button className="forte" onClick={() => void fazer({ acao: 'baixa', elevador: alvoSel })}>Dar baixa (liberar vaga)</button>
              </>
            ) : (
              <>
                <p>Vaga livre.</p>
                {e.patio.length ? e.patio.map((c) => <button key={c.id} onClick={() => void fazer({ acao: 'subir', id: c.id, destino: sel === 'al' ? 'alinhamento' : undefined })}>Colocar {c.carro}</button>) : <p className="of-vazio">Nenhum carro aguardando no pátio.</p>}
              </>
            )}
          </aside>
        )}
      </div>

      <section className="fp">
        <header className="fp-topo"><h2>Aguardando no pátio <em>{e?.patio.length ?? 0}</em></h2><button className="forte" onClick={() => { window.location.hash = '#/os'; }}>Carro chegou? Abrir ordem de serviço</button></header>
        <div className="fp-lista">
          {e?.patio.map((c) => {
            const placa = /\s([A-Z0-9]{6,7})$/.exec(c.carro)?.[1] || '';
            const nome = placa ? c.carro.slice(0, -placa.length).trim() : c.carro;
            const dias = Math.floor((Date.now() - c.entrada) / 864e5);
            const espera = dias >= 1 ? `há ${dias} dia${dias > 1 ? 's' : ''}` : tempo(c.entrada);
            return (
              <article key={c.id} className={`fp-c${dias >= 2 ? ' muito' : dias >= 1 ? ' medio' : ''}`}>
                <button className="fp-ver" onClick={() => { setSel('p:' + c.id); host.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }} aria-label={`Ver ${nome} no pátio`}>
                  {placa && <Placa v={placa} />}
                  <b>{nome}</b><span>{c.servico}</span><small>Esperando {espera}</small>
                </button>
                <div className="fp-acoes">
                  {livre >= 0 && <button className="forte" onClick={() => void fazer({ acao: 'subir', id: c.id })}>Elevador {livre + 1}</button>}
                  {!e.alinhamento && <button onClick={() => void fazer({ acao: 'subir', id: c.id, destino: 'alinhamento' })}>Alinhamento</button>}
                  {livre < 0 && e.alinhamento && <p>Aguardando vaga</p>}
                </div>
              </article>
            );
          })}
        </div>
        {!e?.patio.length && <p className="pf-vazio">Nenhum carro esperando.</p>}
      </section>
    </div>
  );
}

export function ResumoPatio({ abrir }: { abrir: () => void }) {
  const { e } = usePatio();
  if (!e) return null;
  const todos = [...e.elevadores, e.alinhamento ?? null].filter((x): x is Carro => Boolean(x));
  const parados = todos.filter((c) => c.situacao !== 'servico').length;
  return (
    <button className="pt-resumo" onClick={abrir}>
      <b>Pátio</b>
      <span>{todos.length} de {e.elevadores.length + 1} vagas ocupadas</span>
      {parados > 0 && <span className="pt-alerta">{parados} parado{parados > 1 ? 's' : ''} esperando</span>}
      <span>{e.patio.length} aguardando vaga</span>
      <span className="pt-ir">Abrir →</span>
    </button>
  );
}
