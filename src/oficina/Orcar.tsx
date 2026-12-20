// Orçamento por toque: a pessoa escolhe a opção e o valor já entra.
import { useState } from 'react';

export type ItemNovo = { nome: string; marca: string; qtd: string; pecaValor: string; maoObra: string; ref: string; pedido: boolean };
type Opcao = { marca: string; peca: number; mao: number; nota?: string };

const reais = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// PREÇOS DE EXEMPLO. O que a oficina cobrar de verdade passa a aparecer na frente, sozinho.
const oleos = (mao: number): Opcao[] => [['Ipiranga', 45], ['Petronas Selênia', 50], ['Mobil', 55], ['Shell Helix', 58], ['Castrol', 62], ['Motul', 82]].map(([marca, peca]) => ({ marca: String(marca), peca: Number(peca), mao, nota: 'por litro' }));
export const CATALOGO: Record<string, Opcao[]> = {
  'Óleo do motor': oleos(50),
  'Filtro de óleo': [{ marca: 'Tecfil', peca: 35, mao: 0 }, { marca: 'Mann', peca: 55, mao: 0 }],
  'Filtro de ar': [{ marca: 'Tecfil', peca: 70, mao: 0 }, { marca: 'Mann', peca: 95, mao: 0 }],
  'Filtro de ar-condicionado': [{ marca: 'Tecfil', peca: 60, mao: 0 }, { marca: 'Mann', peca: 85, mao: 0 }],
  'Pastilhas dianteiras': [{ marca: 'Linha padrão', peca: 180, mao: 80 }, { marca: 'Linha premium', peca: 310, mao: 80, nota: 'menos ruído e poeira' }],
  'Pastilhas traseiras': [{ marca: 'Linha padrão', peca: 160, mao: 80 }, { marca: 'Linha premium', peca: 290, mao: 80 }],
  'Discos de freio': [{ marca: 'Fremax', peca: 420, mao: 160 }, { marca: 'Brembo', peca: 780, mao: 160 }],
  'Fluido de freio': [{ marca: 'DOT 4 Bosch', peca: 70, mao: 80 }],
  'Arrefecimento': [{ marca: 'Aditivo Paraflu', peca: 90, mao: 90 }],
  'Bateria': [{ marca: 'Heliar 60Ah', peca: 520, mao: 30 }, { marca: 'Moura 60Ah', peca: 560, mao: 30 }],
  'Correias': [{ marca: 'Gates', peca: 280, mao: 350 }, { marca: 'Contitech', peca: 320, mao: 350 }],
  'Palhetas': [{ marca: 'Bosch (par)', peca: 90, mao: 0 }, { marca: 'Dyna (par)', peca: 60, mao: 0 }],
};

// Sugestão de óleo por modelo. Varia com motor e ano: a tela sempre pede para conferir no manual.
export const OLEO: [RegExp, string, number][] = [
  [/\b(gol|voyage|saveiro|fox)\b/i, '5W-40', 4], [/\b(onix|prisma|cobalt|spin)\b/i, '5W-30', 4], [/\bhb20\b/i, '5W-30', 4],
  [/\b(sandero|logan|duster)\b/i, '5W-40', 5], [/\bkwid\b/i, '5W-30', 3], [/\b(corolla|yaris)\b/i, '0W-20', 4],
  [/\b(civic|fit|city|hr-?v)\b/i, '0W-20', 4], [/\bbmw|320i\b/i, '5W-30', 5], [/\bmini\b|\bcooper\b/i, '5W-30', 4],
];

type Antigo = { nome: string; marca: string; pecaValor: number; maoObra: number };

export function Orcar({ inicial, carro, historico, ocupado, adicionar }: { inicial: ItemNovo; carro: string; historico: Antigo[]; ocupado: boolean; adicionar: (i: ItemNovo) => void }) {
  const [nome, setNome] = useState(inicial.nome);
  const sugestao = OLEO.find(([re]) => re.test(carro));
  const oleo = nome === 'Óleo do motor';
  const [litros, setLitros] = useState(sugestao?.[2] ?? 4);
  const [escolha, setEscolha] = useState<Opcao | null>(null);
  const [pedido, setPedido] = useState(false);
  const [manual, setManual] = useState<{ marca: string; peca: string; mao: string } | null>(null);
  // O último preço que a oficina usou para cada marca vem antes do exemplo.
  const usados = new Map<string, Opcao>();
  for (const i of historico) if (i.nome === nome && i.pecaValor + i.maoObra > 0) usados.set(i.marca || 'Sem marca', { marca: i.marca || 'Sem marca', peca: i.pecaValor, mao: i.maoObra, nota: 'preço que você usou' });
  const opcoes = [...usados.values(), ...(CATALOGO[nome] || []).filter((o) => !usados.has(o.marca))];
  const qtd = oleo ? litros : 1;
  const total = (o: Opcao) => o.peca * qtd + o.mao;
  const digitando = manual || !opcoes.length;
  const m = manual ?? { marca: '', peca: '', mao: '' };
  const numero = (v: string) => Number(v.replace(',', '.')) || 0;
  const valor = digitando ? numero(m.peca) * qtd + numero(m.mao) : escolha ? total(escolha) : 0;

  return (
    <form className="os-orcar jn-corpo" onSubmit={(ev) => {
      ev.preventDefault();
      if (!nome.trim() || !valor) return;
      adicionar({ nome: nome.trim(), marca: digitando ? m.marca : escolha!.marca, qtd: String(qtd), pecaValor: digitando ? m.peca : String(escolha!.peca), maoObra: digitando ? m.mao : String(escolha!.mao), ref: '', pedido });
    }}>
      <h3>{inicial.nome || 'Outro serviço'}</h3>
      {!inicial.nome && <input aria-label="Serviço ou peça" placeholder="Serviço ou peça" value={nome} onChange={(e) => setNome(e.target.value)} />}
      {oleo && (
        <>
          <p className="os-dica">{sugestao ? <><b>{carro}</b>: costuma usar <b>{sugestao[1]}</b>, cerca de {sugestao[2]} litros. Confira no manual.</> : 'Confira no manual o tipo de óleo e a quantidade.'}</p>
          <div className="os-litros"><span>Quantos litros?</span><button type="button" aria-label="Menos um litro" onClick={() => setLitros(Math.max(1, litros - 1))}>−</button><b>{litros}</b><button type="button" aria-label="Mais um litro" onClick={() => setLitros(Math.min(12, litros + 1))}>+</button></div>
        </>
      )}
      <label className="os-check"><input type="checkbox" checked={pedido} onChange={(e) => setPedido(e.target.checked)} />O cliente já tinha pedido</label>
      {!!opcoes.length && !manual && (
        <div className="os-opcoes">
          {opcoes.map((o) => (
            <button type="button" key={o.marca} className={escolha?.marca === o.marca ? 'on' : ''} aria-pressed={escolha?.marca === o.marca} onClick={() => setEscolha(o)}>
              <b>{o.marca}</b><small>{o.nota === 'preço que você usou' ? o.nota : `exemplo${o.nota ? ` · ${o.nota === 'por litro' ? `${reais(o.peca)} o litro` : o.nota}` : ''}`}</small><strong>{reais(total(o))}</strong>
            </button>
          ))}
        </div>
      )}
      {digitando && (
        <>
          <input aria-label="Marca" placeholder="Marca (se tiver)" value={m.marca} onChange={(e) => setManual({ ...m, marca: e.target.value })} />
          <div className="os-dois">
            <label>{oleo ? 'Óleo (R$ o litro)' : 'Peça (R$)'}<input inputMode="decimal" value={m.peca} onChange={(e) => setManual({ ...m, peca: e.target.value })} /></label>
            <label>Mão de obra (R$)<input inputMode="decimal" value={m.mao} onChange={(e) => setManual({ ...m, mao: e.target.value })} /></label>
          </div>
        </>
      )}
      {!!opcoes.length && <button type="button" className="os-link" onClick={() => setManual(manual ? null : { marca: '', peca: '', mao: '' })}>{manual ? 'Voltar para as opções' : 'Outra marca ou outro valor'}</button>}
      <button className="forte os-grande os-fixo" disabled={ocupado || !valor || !nome.trim()}>{valor ? `Adicionar · ${reais(valor)}` : 'Escolha uma opção'}</button>
    </form>
  );
}
