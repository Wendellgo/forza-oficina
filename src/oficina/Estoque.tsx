import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownUp, Copy, Download, Droplet, Filter, Lightbulb, LifeBuoy, List, Package, Pencil, Plus, Search, Share2, SlidersHorizontal, Trash2, Upload, Disc, BatteryCharging, Wind, X } from 'lucide-react';
import { api } from './Oficina';
import './estoque.css';

type Var = { id?: string; nome: string; qtd: number | string; min: number | string; preco: number | string; promo: number | string };
type Prod = { id?: string; nome: string; categoria: string; tags: string[]; foto: string; criado?: number; variacoes: Var[] };

const CATEGORIAS = ['Óleos e fluidos', 'Filtros', 'Freios', 'Pneus', 'Lâmpadas', 'Elétrica', 'Acessórios', 'Outros'];
const ICONE: Record<string, typeof Package> = { 'Óleos e fluidos': Droplet, Filtros: Wind, Freios: Disc, Pneus: LifeBuoy, 'Lâmpadas': Lightbulb, 'Elétrica': BatteryCharging };
const ORDENS = { novo: 'Mais novo', nome: 'Nome A–Z', estoque: 'Menor estoque', preco: 'Maior preço' };
const vazio = (): Prod => ({ nome: '', categoria: CATEGORIAS[0], tags: [], foto: '', variacoes: [{ nome: '', qtd: '', min: '', preco: '', promo: '' }] });
const reais = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const total = (p: Prod) => p.variacoes.reduce((s, v) => s + Number(v.qtd), 0);
const baixo = (v: Var) => Number(v.qtd) <= Number(v.min);
const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Foto reduzida no navegador antes de salvar.
const reduzir = (f: File) => new Promise<string>((ok, erro) => {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = c.height = 160;
    const l = Math.min(img.width, img.height);
    c.getContext('2d')!.drawImage(img, (img.width - l) / 2, (img.height - l) / 2, l, l, 0, 0, 160, 160);
    URL.revokeObjectURL(img.src); ok(c.toDataURL('image/jpeg', 0.82));
  };
  img.onerror = () => erro(new Error('Imagem inválida.'));
  img.src = URL.createObjectURL(f);
});

const CAB = ['produto', 'categoria', 'tags', 'variacao', 'estoque', 'minimo', 'preco', 'promocional'];
function lerCsv(txt: string): Prod[] {
  const linhas = txt.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  if (!linhas[0]?.startsWith('produto;')) throw new Error('Use o mesmo formato do arquivo exportado.');
  const mapa = new Map<string, Prod>();
  for (const linha of linhas.slice(1)) {
    const [nome, categoria, tags, variacao, qtd, min, preco, promo] = [...linha.matchAll(/(?:^|;)("(?:[^"]|"")*"|[^;]*)/g)].map((m) => m[1].replace(/^"|"$/g, '').replace(/""/g, '"'));
    if (!nome) continue;
    const p = mapa.get(nome) || { nome, categoria, tags: (tags || '').split(',').map((t) => t.trim()).filter(Boolean), foto: '', variacoes: [] };
    p.variacoes.push({ nome: variacao, qtd, min, preco, promo });
    mapa.set(nome, p);
  }
  return [...mapa.values()];
}

function Numero({ valor, rotulo, moeda, salvar }: { valor: number; rotulo: string; moeda?: boolean; salvar: (v: string) => void }) {
  const mostrar = () => (moeda ? (valor ? valor.toFixed(2).replace('.', ',') : '') : String(valor));
  const [v, setV] = useState(mostrar);
  useEffect(() => setV(mostrar()), [valor]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <label className={moeda ? 'es-num moeda' : 'es-num'}>
      {moeda && <span>R$</span>}
      <input aria-label={rotulo} inputMode="decimal" value={v} placeholder="—" onChange={(e) => setV(e.target.value)}
        onBlur={() => v !== mostrar() && salvar(v)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
    </label>
  );
}

export function Estoque() {
  const [lista, setLista] = useState<Prod[] | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [busca, setBusca] = useState('');
  const [cat, setCat] = useState('');
  const [sit, setSit] = useState('');
  const [ordem, setOrdem] = useState<keyof typeof ORDENS>('novo');
  const [agrupar, setAgrupar] = useState(false);
  const [filtro, setFiltro] = useState(false);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [edit, setEdit] = useState<Prod | null>(null);
  const arquivo = useRef<HTMLInputElement>(null);

  useEffect(() => { api('/api/sdr/estoque').then(setLista).catch((x) => setErro(x.message)); }, []);
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(''), 2500); return () => clearTimeout(t); }, [aviso]);
  const enviar = useCallback(async (corpo: object) => {
    try { setErro(''); setLista(await api('/api/sdr/estoque', corpo)); return true; }
    catch (x) { setErro(x instanceof Error ? x.message : 'Não deu certo.'); return false; }
  }, []);

  if (!lista) return <p className="of-vazio">{erro || 'Carregando…'}</p>;

  const termo = semAcento(busca.trim());
  const vistos = lista
    .filter((p) => !termo || semAcento([p.nome, p.categoria, ...p.tags, ...p.variacoes.map((v) => v.nome)].join(' ')).includes(termo))
    .filter((p) => !cat || p.categoria === cat)
    .filter((p) => !sit || p.variacoes.some((v) => (sit === 'zerado' ? Number(v.qtd) === 0 : baixo(v))))
    .sort((a, b) => (agrupar ? a.categoria.localeCompare(b.categoria) : 0) || (
      ordem === 'nome' ? a.nome.localeCompare(b.nome) : ordem === 'estoque' ? total(a) - total(b)
        : ordem === 'preco' ? Math.max(...b.variacoes.map((v) => Number(v.preco))) - Math.max(...a.variacoes.map((v) => Number(v.preco)))
          : (b.criado || 0) - (a.criado || 0)));
  const todas = lista.flatMap((p) => p.variacoes);
  const repor = todas.filter(baixo).length;
  const valor = todas.reduce((s, v) => s + Number(v.qtd) * Number(v.promo || v.preco), 0);

  const exportar = () => {
    const q = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const linhas = lista.flatMap((p) => p.variacoes.map((v) => [p.nome, p.categoria, p.tags.join(', '), v.nome, v.qtd, v.min, v.preco, v.promo].map(q).join(';')));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + [CAB.join(';'), ...linhas].join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = 'estoque.csv'; a.click(); URL.revokeObjectURL(a.href);
  };
  const importar = async (f: File) => {
    try {
      const produtos = lerCsv(await f.text());
      if (await enviar({ acao: 'importar', produtos })) setAviso(`${produtos.length} produtos importados`);
    } catch (x) { setErro(x instanceof Error ? x.message : 'Não deu certo.'); }
  };
  const compartilhar = async (p: Prod) => {
    const itens = p.variacoes.map((v) => `• ${v.nome}: ${reais(Number(v.promo || v.preco))}${Number(v.qtd) ? '' : ' (sob encomenda)'}`);
    try { await navigator.clipboard.writeText(`${p.nome}\n${itens.join('\n')}`); setAviso('Preços copiados para colar no WhatsApp'); }
    catch { setErro('O navegador não deixou copiar.'); }
  };
  const excluir = async (ids: string[], nome: string) => {
    if (window.confirm(`Excluir ${nome}?`) && await enviar({ acao: 'excluir', ids })) setMarcados([]);
  };
  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (edit && await enviar({ acao: 'salvar', produto: edit })) setEdit(null);
  };
  const mudarVar = (i: number, campo: keyof Var, v: string) => setEdit((p) => p && { ...p, variacoes: p.variacoes.map((x, j) => (j === i ? { ...x, [campo]: v } : x)) });

  return (
    <div className="es">
      <div className="pm-kpis">
        <div><small>Produtos</small><b>{lista.length}</b></div>
        <div><small>Para repor</small><b className={repor ? 'aviso' : ''}>{repor}</b></div>
        <div><small>Sem estoque</small><b className={todas.some((v) => Number(v.qtd) === 0) ? 'erro' : ''}>{todas.filter((v) => Number(v.qtd) === 0).length}</b></div>
        <div><small>Valor em estoque</small><b>{valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })}</b></div>
      </div>
      <div className="pm-chips">
        {['', ...CATEGORIAS.filter((c) => lista.some((p) => p.categoria === c))].map((c) => <button key={c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>{c || 'Tudo'}<em>{c ? lista.filter((p) => p.categoria === c).length : lista.length}</em></button>)}
      </div>
      <div className="es-topo">
        <p><button className={sit === 'baixo' ? 'es-repor on' : 'es-repor'} onClick={() => setSit(sit === 'baixo' ? '' : 'baixo')}>{sit === 'baixo' ? 'Mostrar todos' : 'Ver só o que repor'}</button></p>
        <div>
          <button className={agrupar ? 'on' : ''} aria-pressed={agrupar} onClick={() => setAgrupar(!agrupar)}><List size={14} />Organizar</button>
          <button onClick={exportar}><Download size={14} />Exportar</button>
          <button onClick={() => arquivo.current?.click()}><Upload size={14} />Importar</button>
          <input ref={arquivo} type="file" accept=".csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importar(f); e.target.value = ''; }} />
          <button className="forte" onClick={() => setEdit(vazio())}><Plus size={14} />Adicionar produto</button>
        </div>
      </div>

      <div className="es-barra">
        <label className="es-busca"><Search size={14} /><input placeholder="Buscar por nome, medida ou tag" value={busca} onChange={(e) => setBusca(e.target.value)} /></label>
        <button className={filtro || cat || sit ? 'on' : ''} onClick={() => setFiltro(!filtro)}><SlidersHorizontal size={14} />Filtrar</button>
        <label className="es-ordem"><ArrowDownUp size={14} /><select aria-label="Ordenar" value={ordem} onChange={(e) => setOrdem(e.target.value as keyof typeof ORDENS)}>{Object.entries(ORDENS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      </div>
      {filtro && (
        <div className="es-filtros">
          <Filter size={13} />
          <select aria-label="Categoria" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Todas as categorias</option>{CATEGORIAS.map((c) => <option key={c}>{c}</option>)}</select>
          <select aria-label="Situação" value={sit} onChange={(e) => setSit(e.target.value)}><option value="">Qualquer situação</option><option value="baixo">Para repor</option><option value="zerado">Sem estoque</option></select>
          {(cat || sit) && <button onClick={() => { setCat(''); setSit(''); }}>Limpar</button>}
        </div>
      )}
      {erro && <p role="alert" className="of-erro">{erro}</p>}

      <div className="es-tabela">
        <div className="es-linha es-cab">
          <input type="checkbox" aria-label="Selecionar todos" checked={vistos.length > 0 && vistos.every((p) => marcados.includes(p.id!))} onChange={(e) => setMarcados(e.target.checked ? vistos.map((p) => p.id!) : [])} />
          <span>Produto</span>
          <div className="es-vars"><div><span>Estoque</span><span>Preço</span><span>Promocional</span><span>Variação</span></div></div>
          <span className="es-acoes">{marcados.length ? <button onClick={() => void excluir(marcados, `${marcados.length} produto(s)`)}><Trash2 size={13} />Excluir {marcados.length}</button> : 'Ações'}</span>
        </div>
        {vistos.map((p, n) => {
          const Ic = ICONE[p.categoria] || Package;
          return (
            <div key={p.id}>
              {agrupar && p.categoria !== vistos[n - 1]?.categoria && <h4>{p.categoria}</h4>}
              <div className="es-linha">
                <input type="checkbox" aria-label={`Selecionar ${p.nome}`} checked={marcados.includes(p.id!)} onChange={(e) => setMarcados(e.target.checked ? [...marcados, p.id!] : marcados.filter((x) => x !== p.id))} />
                <div className="es-prod">
                  <i>{p.foto ? <img src={p.foto} alt="" /> : <Ic size={18} strokeWidth={1.6} />}</i>
                  <div>
                    <button className="es-nome" onClick={() => setEdit(structuredClone(p))}>{p.nome}</button>
                    <p>{p.tags.map((t) => <span key={t}>{t}</span>)}</p>
                  </div>
                </div>
                <div className="es-vars">
                  {p.variacoes.map((v) => {
                    const mudar = (campo: string) => (valor: string) => void enviar({ acao: 'variacao', id: p.id, variacao: v.id, campo, valor });
                    return (
                      <div key={v.id}>
                        <span className={`es-qtd${Number(v.qtd) === 0 ? ' zero' : baixo(v) ? ' baixo' : ''}`} title={`Mínimo: ${v.min}`}>
                          <Numero rotulo={`Estoque ${p.nome} ${v.nome}`} valor={Number(v.qtd)} salvar={mudar('qtd')} />
                          <small>{Number(v.qtd) === 0 ? 'zerado' : baixo(v) ? 'repor' : ''}</small>
                        </span>
                        <Numero moeda rotulo={`Preço ${p.nome} ${v.nome}`} valor={Number(v.preco)} salvar={mudar('preco')} />
                        <Numero moeda rotulo={`Promocional ${p.nome} ${v.nome}`} valor={Number(v.promo)} salvar={mudar('promo')} />
                        <span>{v.nome}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="es-acoes">
                  <button title="Editar" aria-label="Editar" onClick={() => setEdit(structuredClone(p))}><Pencil size={13} /></button>
                  <button title="Copiar preços" aria-label="Copiar preços" onClick={() => void compartilhar(p)}><Share2 size={13} /></button>
                  <button title="Duplicar" aria-label="Duplicar" onClick={() => void enviar({ acao: 'salvar', produto: { ...p, id: '', criado: 0, nome: `${p.nome} (cópia)`, variacoes: p.variacoes.map((v) => ({ ...v, id: '' })) } })}><Copy size={13} /></button>
                  <button title="Excluir" aria-label="Excluir" onClick={() => void excluir([p.id!], p.nome)}><Trash2 size={13} /></button>
                </div>
              </div>
            </div>
          );
        })}
        {!vistos.length && <p className="of-vazio es-nada">Nenhum produto encontrado.</p>}
      </div>
      {aviso && <div className="es-toast" role="status">{aviso}</div>}

      {edit && (
        <div className="es-fundo" onMouseDown={(e) => e.target === e.currentTarget && setEdit(null)}>
          <form className="es-modal" onSubmit={salvar} onKeyDown={(e) => e.key === 'Escape' && setEdit(null)}>
            <header><h3>{edit.id ? 'Editar produto' : 'Novo produto'}</h3><button type="button" aria-label="Fechar" onClick={() => setEdit(null)}><X size={15} /></button></header>
            {erro && <p role="alert" className="of-erro">{erro}</p>}
            <div className="es-campos">
              <label className="larga">Nome<input autoFocus required value={edit.nome} onChange={(e) => setEdit({ ...edit, nome: e.target.value })} placeholder="Ex.: Óleo 5W30 sintético" /></label>
              <label>Categoria<select value={edit.categoria} onChange={(e) => setEdit({ ...edit, categoria: e.target.value })}>{CATEGORIAS.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label>Tags (separe por vírgula)<input value={edit.tags.join(',')} onChange={(e) => setEdit({ ...edit, tags: e.target.value.split(',') })} /></label>
              <label className="larga">Foto (opcional)<input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) reduzir(f).then((foto) => setEdit((p) => p && { ...p, foto })).catch((x) => setErro(x.message)); }} /></label>
            </div>
            <div className="es-grade es-grade-cab"><span>Variação / medida</span><span>Estoque</span><span>Mínimo</span><span>Preço</span><span>Promo</span></div>
            {edit.variacoes.map((v, i) => (
              <div className="es-grade" key={v.id || i}>
                <input aria-label="Variação" placeholder="Ex.: 1 L, H7" value={v.nome} onChange={(e) => mudarVar(i, 'nome', e.target.value)} />
                {(['qtd', 'min', 'preco', 'promo'] as const).map((c) => <input key={c} aria-label={c} inputMode="decimal" value={v[c] || ''} placeholder="0" onChange={(e) => mudarVar(i, c, e.target.value)} />)}
                <button type="button" aria-label="Remover variação" disabled={edit.variacoes.length < 2} onClick={() => setEdit({ ...edit, variacoes: edit.variacoes.filter((_, j) => j !== i) })}><X size={13} /></button>
              </div>
            ))}
            <button type="button" className="es-mais" onClick={() => setEdit({ ...edit, variacoes: [...edit.variacoes, vazio().variacoes[0]] })}><Plus size={13} />Variação</button>
            <footer><button type="button" onClick={() => setEdit(null)}>Cancelar</button><button className="forte">Salvar</button></footer>
          </form>
        </div>
      )}
    </div>
  );
}
