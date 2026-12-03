import React, { useMemo, useState } from 'react';
import { ChevronDown, AlertTriangle } from 'lucide-react';
import { calcularConsumoProducao } from '../../data/pipelineIntegrado';
import { carregarMateriaPrima, carregarEstoqueProdutos, carregarReceitas, verificarDisponibilidadeProduto } from '../../data/produtosData';
import { formatarMoeda } from '../../data/financeiroData';

// Custo de produção do pedido pela receita de cada produto:
// gasto por pacote (quantidade da receita ÷ rendimento) × pacotes, vezes o custo médio de cada insumo no estoque.
// Só o administrador vê (é dado interno da fábrica).

export interface ItemCustoProducao {
  produto_id: string;
  produto_nome?: string;
  pacotes: number;
  peso_unitario_kg?: number;
  produzidos?: number; // pacotes já produzidos (pedido em produção)
}

interface LinhaInsumo {
  id: string;
  nome: string;
  unidade: string;
  quantidade: number;
  custoMedio: number;
  valor: number;
  incompativel: boolean;
}

const qtdBR = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

function calcular(itens: ItemCustoProducao[]) {
  const materias = carregarMateriaPrima();
  const produtos = carregarEstoqueProdutos();
  const receitas = carregarReceitas();

  const somarConsumo = (lista: { id: string; nome?: string; pacotes: number; peso?: number }[]) => {
    const mapa = new Map<string, LinhaInsumo>();
    lista.forEach(i => {
      if (i.pacotes <= 0) return;
      calcularConsumoProducao(i.id, i.pacotes, { produtoNome: i.nome, pesoUnitarioKg: i.peso, materias }).forEach(c => {
        const mp = materias.find(m => m.id === c.materia_prima_id);
        const custoMedio = Number(mp?.custo_medio_unitario) || 0;
        const atual = mapa.get(c.materia_prima_id) || {
          id: c.materia_prima_id, nome: c.materia_prima_nome, unidade: c.unidade, quantidade: 0, custoMedio, valor: 0, incompativel: false
        };
        atual.quantidade += c.quantidade_necessaria;
        atual.valor = atual.quantidade * custoMedio;
        atual.incompativel = atual.incompativel || !!c.unidade_incompativel;
        mapa.set(c.materia_prima_id, atual);
      });
    });
    return Array.from(mapa.values()).sort((a, b) => b.valor - a.valor);
  };

  // Pedido inteiro (base da margem)
  const validos = itens.filter(i => i.produto_id && (Number(i.pacotes) || 0) > 0);
  const insumos = somarConsumo(validos.map(i => ({ id: i.produto_id, nome: i.produto_nome, pacotes: Number(i.pacotes) || 0, peso: i.peso_unitario_kg })));
  const total = insumos.reduce((s, l) => s + l.valor, 0);

  // O que ainda precisa produzir: tira o já produzido e o que tem pronto no estoque
  const porProduto = new Map<string, { nome?: string; peso?: number; pacotes: number; produzidos: number }>();
  validos.forEach(i => {
    const a = porProduto.get(i.produto_id) || { nome: i.produto_nome, peso: i.peso_unitario_kg, pacotes: 0, produzidos: 0 };
    a.pacotes += Number(i.pacotes) || 0;
    a.produzidos += Number(i.produzidos) || 0;
    porProduto.set(i.produto_id, a);
  });
  let pacotesTotal = 0;
  let pacotesDoEstoque = 0;
  const aProduzir = Array.from(porProduto.entries()).map(([id, a]) => {
    const restante = Math.max(0, a.pacotes - a.produzidos);
    const doEstoque = Math.min(restante, verificarDisponibilidadeProduto(id, 0).disponivel);
    pacotesTotal += restante;
    pacotesDoEstoque += doEstoque;
    return { id, nome: a.nome, peso: a.peso, pacotes: restante - doEstoque };
  });
  const totalAProduzir = somarConsumo(aProduzir).reduce((s, l) => s + l.valor, 0);

  // Produtos sem receita: conta pelo padrão antigo (estimativa)
  const semReceita = Array.from(porProduto.entries())
    .filter(([id, a]) => {
      const prod = produtos.find(p => p.id === id) || produtos.find(p => p.nome === a.nome);
      const rec = prod?.receita_id ? receitas.find(r => r.id === prod.receita_id) : undefined;
      return !rec || !(rec.rendimento_pacotes > 0) || !(rec.materias_primas || []).length;
    })
    .map(([, a]) => a.nome || 'Produto');

  const semCusto = insumos.filter(l => l.custoMedio <= 0 && l.quantidade > 0).map(l => l.nome);
  const incompativeis = insumos.filter(l => l.incompativel).map(l => l.nome);

  return { insumos, total, totalAProduzir, pacotesTotal, pacotesDoEstoque, semReceita, semCusto, incompativeis };
}

interface Props {
  itens: ItemCustoProducao[];
  valorPedido: number;
  /** escuro: dentro do visualizador; claro: no formulário */
  tema?: 'escuro' | 'claro';
  abertoInicial?: boolean;
}

export function CustoProducaoPedido({ itens, valorPedido, tema = 'claro', abertoInicial = false }: Props) {
  const [aberto, setAberto] = useState(abertoInicial);
  const r = useMemo(() => calcular(itens), [itens]);
  if (r.insumos.length === 0 && r.semReceita.length === 0) return null;

  const margem = valorPedido - r.total;
  const margemPct = valorPedido > 0 ? (margem / valorPedido) * 100 : 0;
  const escuro = tema === 'escuro';
  const negativo = margem < 0;

  const corTexto = escuro ? 'text-white' : 'text-tinta';
  const corSuave = escuro ? 'text-eno-100/70' : 'text-cinza';
  const linha = escuro ? 'border-white/10' : 'border-linha';

  return (
    <section
      className={`relative overflow-hidden rounded-md ${escuro ? 'bg-eno-950/70 border border-eno-800' : 'bg-[linear-gradient(110deg,var(--color-papel-2),var(--color-papel-3))] border border-linha'}`}
    >
      <div className="absolute inset-x-0 top-0 h-[2px] bg-[linear-gradient(90deg,#9c7a2e,#e2c27a,#9c7a2e)]" />
      <button
        type="button"
        onClick={() => setAberto(v => !v)}
        className={`w-full flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-ouro ${corTexto}`}
        aria-expanded={aberto}
      >
        <div className="mr-auto min-w-0">
          <span className={`block text-[10px] font-bold uppercase tracking-[0.16em] ${escuro ? 'text-ouro-claro' : 'text-ouro-escuro'}`}>
            Custo de produção · pela receita
          </span>
          <span className="block text-[22px] font-extrabold tracking-tight tabular-nums leading-tight">{formatarMoeda(r.total)}</span>
        </div>
        <div className="text-right">
          <span className={`block text-[10px] font-bold uppercase tracking-[0.14em] ${corSuave}`}>Margem bruta</span>
          <span className={`block text-[22px] font-extrabold tracking-tight tabular-nums leading-tight ${negativo ? 'text-st-vencido' : escuro ? 'text-ouro-claro' : 'text-eno-800'}`}>
            {margemPct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%
          </span>
          <span className={`block text-[11px] tabular-nums ${corSuave}`}>{formatarMoeda(margem)} de {formatarMoeda(valorPedido)}</span>
        </div>
        <ChevronDown className={`w-5 h-5 shrink-0 transition-transform duration-200 ${aberto ? 'rotate-180' : ''} ${corSuave}`} />
      </button>

      {(r.semReceita.length > 0 || r.semCusto.length > 0 || r.incompativeis.length > 0) && (
        <div className={`px-4 pb-2 space-y-1 text-[11.5px] ${escuro ? 'text-st-aguardando-bg' : 'text-st-aguardando'}`}>
          {r.semReceita.length > 0 && (
            <p className="flex gap-1.5"><AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />Sem receita, valor estimado (3,7 kg de mandioca por kg e 1 saco por embalagem): {r.semReceita.join(', ')}</p>
          )}
          {r.semCusto.length > 0 && (
            <p className="flex gap-1.5"><AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />Insumo sem custo médio no estoque (conta R$ 0): {r.semCusto.join(', ')}</p>
          )}
          {r.incompativeis.length > 0 && (
            <p className="flex gap-1.5"><AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />Unidade da receita não converte para a do estoque (parte não contada): {r.incompativeis.join(', ')}</p>
          )}
        </div>
      )}

      {aberto && (
        <div className={`px-4 pb-4 ${corTexto}`}>
          <table className="w-full text-[12px]">
            <thead>
              <tr className={`text-[10px] uppercase tracking-[0.12em] ${corSuave}`}>
                <th className="text-left font-bold py-1.5">Insumo</th>
                <th className="text-right font-bold py-1.5">Quantidade</th>
                <th className="text-right font-bold py-1.5 max-sm:hidden">Custo médio</th>
                <th className="text-right font-bold py-1.5">Valor</th>
              </tr>
            </thead>
            <tbody>
              {r.insumos.map(l => (
                <tr key={l.id} className={`border-t ${linha}`}>
                  <td className="py-1.5 pr-2 font-semibold">{l.nome}</td>
                  <td className="py-1.5 text-right tabular-nums whitespace-nowrap">{qtdBR(l.quantidade)} {l.unidade.toLowerCase()}</td>
                  <td className={`py-1.5 text-right tabular-nums whitespace-nowrap max-sm:hidden ${corSuave}`}>{formatarMoeda(l.custoMedio)}</td>
                  <td className="py-1.5 text-right tabular-nums font-bold whitespace-nowrap">{formatarMoeda(l.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {r.pacotesDoEstoque > 0 && (
            <p className={`mt-3 pt-3 border-t ${linha} text-[12px]`}>
              <span className="font-bold">{qtdBR(r.pacotesDoEstoque)}</span> de {qtdBR(r.pacotesTotal)} pacotes já estão prontos no estoque.
              Produzir o resto gasta <span className="font-extrabold tabular-nums">{formatarMoeda(r.totalAProduzir)}</span> em insumos.
            </p>
          )}
          <p className={`mt-2 text-[11px] ${corSuave}`}>
            Conta só a matéria-prima da receita, pelo custo médio do estoque. Lenha, energia e mão de obra só entram se estiverem na receita.
          </p>
        </div>
      )}
    </section>
  );
}
