// Estoque de amostras por representante (admin): quanto o escritório enviou a cada um, quanto ele já deixou
// nos clientes e quanto ainda tem. Os envios ficam na tabela "amostras_remessas"; o uso vem dos registros do link.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, Minus, PackagePlus, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { obterSessao } from '../../lib/auth';
import { formatarDataBR, hojeISO } from '../../lib/datas';
import {
  Amostra,
  ItemAmostraConfig,
  RemessaAmostra,
  RepresentanteAmostra,
  SaldoRepresentante,
  TABELA_REMESSAS_AMOSTRA,
  chaveRepresentante,
  resumoItens,
  rotuloPeso,
  saldosPorRepresentante,
} from '../../data/amostrasData';
import { BotaoPrimario, BotaoSecundario } from '../ui/CabecalhoPagina';
import { EstadoVazio } from '../ui/EstadoVazio';
import { SaldoAmostrasLista } from './SaldoAmostrasLista';

const n = (v: number) => v.toLocaleString('pt-BR');
const dataHora = (iso?: string) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';

interface Props {
  amostras: Amostra[];
  representantes: RepresentanteAmostra[];
  itensConfig: ItemAmostraConfig[];
  /** Abrir uma amostra (no painel de detalhe da tela). */
  onAbrirAmostra: (id: string) => void;
}

export function EstoqueAmostras({ amostras, representantes, itensConfig, onAbrirAmostra }: Props) {
  const [remessas, setRemessas] = useState<RemessaAmostra[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [faltaSql, setFaltaSql] = useState(false);
  const [erro, setErro] = useState('');
  const [aberto, setAberto] = useState<string | null>(null);
  const [modal, setModal] = useState<{ rcaId: string } | null>(null);

  const carregar = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase.from(TABELA_REMESSAS_AMOSTRA).select('id, dados').limit(5000);
    setCarregando(false);
    if (error) {
      if (/does not exist|schema cache|42P01|PGRST205/i.test(`${error.code} ${error.message}`)) setFaltaSql(true);
      else setErro(error.message);
      return;
    }
    setFaltaSql(false);
    setRemessas(
      (data || [])
        .filter(l => l.dados)
        .map(l => ({ ...(l.dados as RemessaAmostra), id: l.id }))
        .sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.criado_em || '').localeCompare(a.criado_em || ''))
    );
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // Saldos (inclui representantes ativos que ainda não receberam nem usaram nada)
  const saldos = useMemo(() => {
    const lista = saldosPorRepresentante(amostras, remessas);
    const tem = new Set(lista.map(s => s.chave));
    representantes.forEach(r => {
      if (!tem.has(r.id)) lista.push({ chave: r.id, rca_id: r.id, rca_nome: r.nome, itens: [], enviado: 0, usado: 0, visitas: 0 });
    });
    return lista.sort((a, b) => b.enviado + b.usado - (a.enviado + a.usado) || a.rca_nome.localeCompare(b.rca_nome, 'pt-BR'));
  }, [amostras, remessas, representantes]);

  const totalEnviado = saldos.reduce((s, r) => s + r.enviado, 0);
  const totalUsado = saldos.reduce((s, r) => s + r.usado, 0);

  const salvarRemessa = async (r: RemessaAmostra) => {
    if (!supabase) return false;
    const { error } = await supabase
      .from(TABELA_REMESSAS_AMOSTRA)
      .insert({ id: r.id, dados: r, atualizado_em: new Date().toISOString() });
    if (error) {
      setErro(`Não foi possível lançar o envio: ${error.message}`);
      return false;
    }
    setErro('');
    setRemessas(l => [r, ...l]);
    return true;
  };

  const excluirRemessa = async (r: RemessaAmostra) => {
    if (!supabase) return;
    if (!window.confirm(`Excluir o envio de ${formatarDataBR(r.data)} para ${r.rca_nome}?`)) return;
    const { error } = await supabase.from(TABELA_REMESSAS_AMOSTRA).delete().eq('id', r.id);
    if (error) {
      setErro(`Não foi possível excluir: ${error.message}`);
      return;
    }
    setRemessas(l => l.filter(x => x.id !== r.id));
  };

  if (faltaSql) {
    return (
      <div className="bg-papel border border-linha rounded-md">
        <EstadoVazio
          titulo="Falta ligar o estoque de amostras no banco"
          texto="Rode no Supabase o SQL do estoque de amostras (envios aos representantes). Depois volte nesta tela."
        />
      </div>
    );
  }

  return (
    <div>
      {erro && <p className="mb-3 text-[13px] font-semibold text-st-vencido bg-st-vencido-bg rounded-md px-3 py-2">{erro}</p>}

      {/* Números gerais + ação */}
      <div className="relative overflow-hidden rounded-md bg-[radial-gradient(120%_160%_at_0%_0%,#13502f_0%,#042013_60%)] text-white mb-4">
        <div className="grid grid-cols-3 sm:grid-cols-[repeat(3,1fr)_auto] gap-px bg-white/10">
          {[
            { rotulo: 'Enviado aos representantes', valor: totalEnviado },
            { rotulo: 'Deixado nos clientes', valor: totalUsado },
            { rotulo: 'Ainda com eles', valor: totalEnviado - totalUsado, destaque: true },
          ].map(k => (
            <div key={k.rotulo} className="bg-eno-900/40 px-4 py-3.5">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-eno-100/70">{k.rotulo}</p>
              <p className={`mt-1 text-[26px] font-extrabold tracking-tight tabular-nums leading-none ${k.destaque ? 'text-ouro-claro' : ''}`}>{n(k.valor)}</p>
            </div>
          ))}
          <div className="col-span-3 sm:col-span-1 bg-eno-900/40 px-4 py-3.5 flex items-center">
            <button
              type="button"
              onClick={() => setModal({ rcaId: '' })}
              className="w-full sm:w-auto h-11 px-4 rounded-md bg-ouro text-eno-950 text-[13.5px] font-extrabold inline-flex items-center justify-center gap-2 hover:bg-ouro-claro"
            >
              <PackagePlus className="w-4 h-4" /> Lançar envio de amostras
            </button>
          </div>
        </div>
      </div>

      {carregando ? (
        <div className="h-64 rounded-md bg-papel-3/60 animate-pulse" />
      ) : saldos.length === 0 ? (
        <div className="bg-papel border border-linha rounded-md">
          <EstadoVazio titulo="Nenhum representante ativo" texto="Cadastre os representantes para lançar os envios de amostra." />
        </div>
      ) : (
        <ul className="rounded-md border border-linha bg-papel divide-y divide-linha">
          {saldos.map(s => (
            <React.Fragment key={s.chave}>
              <LinhaRepresentante
                saldo={s}
                aberto={aberto === s.chave}
                onAlternar={() => setAberto(a => (a === s.chave ? null : s.chave))}
                remessas={remessas.filter(r => chaveRepresentante(r) === s.chave)}
                usos={amostras.filter(a => chaveRepresentante(a) === s.chave)}
                onLancar={() => setModal({ rcaId: s.rca_id })}
                onExcluirRemessa={excluirRemessa}
                onAbrirAmostra={onAbrirAmostra}
              />
            </React.Fragment>
          ))}
        </ul>
      )}

      {modal && (
        <ModalEnvio
          rcaIdInicial={modal.rcaId}
          representantes={representantes}
          itensConfig={itensConfig}
          onFechar={() => setModal(null)}
          onSalvar={async r => {
            if (await salvarRemessa(r)) setModal(null);
          }}
        />
      )}
    </div>
  );
}

// ---------- uma linha por representante (abre o detalhe) ----------
function LinhaRepresentante({
  saldo,
  aberto,
  onAlternar,
  remessas,
  usos,
  onLancar,
  onExcluirRemessa,
  onAbrirAmostra,
}: {
  saldo: SaldoRepresentante;
  aberto: boolean;
  onAlternar: () => void;
  remessas: RemessaAmostra[];
  usos: Amostra[];
  onLancar: () => void;
  onExcluirRemessa: (r: RemessaAmostra) => void;
  onAbrirAmostra: (id: string) => void;
}) {
  const tem = saldo.enviado - saldo.usado;
  const pct = saldo.enviado > 0 ? Math.min(100, Math.round((saldo.usado / saldo.enviado) * 100)) : saldo.usado > 0 ? 100 : 0;

  return (
    <li>
      <button type="button" onClick={onAlternar} className="w-full text-left px-3 sm:px-4 py-3 hover:bg-papel-3/40 transition-colors" aria-expanded={aberto}>
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[14.5px] font-bold text-tinta truncate">{saldo.rca_nome}</p>
            <p className="text-[12px] text-cinza truncate">
              {saldo.visitas > 0
                ? `${saldo.visitas} ${saldo.visitas === 1 ? 'cliente' : 'clientes'} · último uso ${dataHora(saldo.ultima_amostra)}`
                : 'Ainda não deixou amostra'}
              {saldo.ultimo_envio ? ` · último envio ${formatarDataBR(saldo.ultimo_envio)}` : ''}
            </p>
          </div>
          <div className="hidden sm:grid grid-cols-3 gap-5 text-right tabular-nums shrink-0">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-cinza">Enviado</p>
              <p className="text-[17px] font-extrabold">{n(saldo.enviado)}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-cinza">Usou</p>
              <p className="text-[17px] font-extrabold">{n(saldo.usado)}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-cinza">{tem < 0 ? 'A mais' : 'Tem'}</p>
              <p className={`text-[17px] font-extrabold ${tem < 0 ? 'text-st-aguardando' : tem === 0 ? 'text-cinza' : 'text-eno-700'}`}>{n(Math.abs(tem))}</p>
            </div>
          </div>
          <ChevronDown className={`w-5 h-5 text-cinza shrink-0 transition-transform ${aberto ? 'rotate-180' : ''}`} />
        </div>
        {/* Celular: números em linha */}
        <p className="sm:hidden mt-1.5 text-[12.5px] tabular-nums text-tinta-2">
          Enviado <b>{n(saldo.enviado)}</b> · usou <b>{n(saldo.usado)}</b> ·{' '}
          <b className={tem < 0 ? 'text-st-aguardando' : 'text-eno-700'}>{tem < 0 ? `${n(-tem)} a mais` : `tem ${n(tem)}`}</b>
        </p>
        <div className="mt-2 h-1.5 rounded-full bg-papel-3 overflow-hidden">
          <div className={`h-full rounded-full ${tem < 0 ? 'bg-amber-500' : 'bg-eno-600'}`} style={{ width: `${pct}%` }} />
        </div>
      </button>

      {aberto && (
        <div className="px-3 sm:px-4 pb-4 grid gap-4 lg:grid-cols-3 bg-papel-2/60 border-t border-linha pt-4">
          {/* Por produto */}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-cinza mb-2">Por produto</p>
            {saldo.itens.length > 0 ? <SaldoAmostrasLista itens={saldo.itens} /> : <p className="text-[13px] text-cinza">Nada enviado nem usado ainda.</p>}
            <BotaoSecundario onClick={onLancar} className="mt-3 w-full sm:w-auto">
              <PackagePlus className="w-4 h-4" /> Lançar envio para ele
            </BotaoSecundario>
          </div>

          {/* Envios */}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-cinza mb-2">Envios do escritório ({remessas.length})</p>
            {remessas.length === 0 ? (
              <p className="text-[13px] text-cinza">Nenhum envio lançado.</p>
            ) : (
              <ul className="rounded-md border border-linha bg-papel divide-y divide-linha max-h-72 overflow-y-auto">
                {remessas.map(r => (
                  <li key={r.id} className="px-3 py-2 flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-bold tabular-nums">
                        {formatarDataBR(r.data)} · {n((r.itens || []).reduce((t, i) => t + (Number(i.quantidade) || 0), 0))} pacotes
                      </p>
                      <p className="text-[12px] text-tinta-2">{resumoItens({ itens: r.itens, outro_item: undefined })}</p>
                      {r.observacao && <p className="text-[11.5px] text-cinza">{r.observacao}</p>}
                      {r.lancado_por && <p className="text-[11px] text-cinza-claro">Lançado por {r.lancado_por}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => onExcluirRemessa(r)}
                      className="w-8 h-8 rounded-md text-cinza-claro hover:text-st-vencido hover:bg-st-vencido-bg flex items-center justify-center shrink-0"
                      aria-label="Excluir envio"
                      title="Excluir envio"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Uso: quando e onde deixou */}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-cinza mb-2">Onde usou ({usos.length})</p>
            {usos.length === 0 ? (
              <p className="text-[13px] text-cinza">Nenhuma amostra registrada.</p>
            ) : (
              <ul className="rounded-md border border-linha bg-papel divide-y divide-linha max-h-72 overflow-y-auto">
                {usos.map(a => (
                  <li key={a.id}>
                    <button type="button" onClick={() => onAbrirAmostra(a.id)} className="w-full text-left px-3 py-2 hover:bg-papel-3/50">
                      <div className="flex justify-between gap-2 text-[13px]">
                        <span className="font-bold truncate">{a.cliente_nome}</span>
                        <span className="text-cinza tabular-nums shrink-0">{dataHora(a.criado_em)}</span>
                      </div>
                      <p className="text-[12px] text-tinta-2 truncate">{resumoItens(a) || '—'}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

// ---------- lançar envio ----------
function ModalEnvio({
  rcaIdInicial,
  representantes,
  itensConfig,
  onFechar,
  onSalvar,
}: {
  rcaIdInicial: string;
  representantes: RepresentanteAmostra[];
  itensConfig: ItemAmostraConfig[];
  onFechar: () => void;
  onSalvar: (r: RemessaAmostra) => Promise<void>;
}) {
  const [rcaId, setRcaId] = useState(rcaIdInicial);
  const [data, setData] = useState(hojeISO());
  const [qtd, setQtd] = useState<Record<string, number>>({});
  const [observacao, setObservacao] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const grupos = useMemo(() => {
    const m = new Map<string, ItemAmostraConfig[]>();
    itensConfig.forEach(i => {
      const g = rotuloPeso(i.peso_kg);
      m.set(g, [...(m.get(g) || []), i]);
    });
    return Array.from(m.entries()).sort((a, b) => (Number(a[1][0]?.peso_kg) || 99) - (Number(b[1][0]?.peso_kg) || 99));
  }, [itensConfig]);

  const total = (Object.values(qtd) as number[]).reduce((s, v) => s + (Number(v) || 0), 0);
  const mudar = (id: string, v: number) => setQtd(q => ({ ...q, [id]: Math.max(0, Math.min(9999, Math.round(v) || 0)) }));

  const salvar = async () => {
    const rep = representantes.find(r => r.id === rcaId);
    if (!rep) return setErro('Escolha o representante.');
    if (!data) return setErro('Informe a data do envio.');
    if (total <= 0) return setErro('Informe a quantidade de pelo menos um produto.');
    setErro('');
    setSalvando(true);
    await onSalvar({
      id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      criado_em: new Date().toISOString(),
      data,
      rca_id: rep.id,
      rca_nome: rep.nome,
      itens: itensConfig.filter(i => (qtd[i.id] || 0) > 0).map(i => ({ id: i.id, nome: i.nome, quantidade: qtd[i.id] })),
      observacao: observacao.trim() || undefined,
      lancado_por: obterSessao()?.nome || undefined,
    });
    setSalvando(false);
  };

  const campo = 'w-full h-10 rounded-md border border-linha-forte bg-papel px-3 text-[13.5px] text-tinta focus:outline-none focus:ring-2 focus:ring-eno-600';

  return (
    <div className="fixed inset-0 z-[90] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-6" onClick={onFechar}>
      <div className="w-full sm:max-w-lg bg-papel rounded-t-lg sm:rounded-md shadow-2xl flex flex-col max-h-[92dvh]" onClick={e => e.stopPropagation()}>
        <div className="px-4 py-3 bg-eno-900 text-white sm:rounded-t-md">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ouro-claro">Estoque de amostras</p>
          <h3 className="text-[17px] font-extrabold tracking-tight">Lançar envio ao representante</h3>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_150px] gap-3">
            <label className="block text-[12.5px] font-bold text-tinta-2">
              Representante
              <select value={rcaId} onChange={e => setRcaId(e.target.value)} className={`${campo} mt-1 font-semibold`}>
                <option value="">Escolha</option>
                {representantes.map(r => (
                  <option key={r.id} value={r.id}>
                    {r.nome}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[12.5px] font-bold text-tinta-2">
              Data do envio
              <input type="date" value={data} onChange={e => setData(e.target.value)} className={`${campo} mt-1`} />
            </label>
          </div>

          {itensConfig.length === 0 ? (
            <p className="text-[13px] text-cinza">Nenhum produto marcado em "Itens da amostra". Marque os produtos primeiro.</p>
          ) : (
            grupos.map(([grupo, itens]) => (
              <div key={grupo}>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-cinza mb-1.5">{grupo}</p>
                <ul className="rounded-md border border-linha divide-y divide-linha">
                  {itens.map(i => {
                    const q = qtd[i.id] || 0;
                    return (
                      <li key={i.id} className={`flex items-center gap-3 px-3 py-2 ${q > 0 ? 'bg-papel-3/60' : ''}`}>
                        <span className={`flex-1 text-[13.5px] ${q > 0 ? 'font-bold' : 'text-tinta-2'}`}>{i.nome}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button type="button" onClick={() => mudar(i.id, q - 1)} disabled={q === 0} className="w-9 h-9 rounded-md border border-linha-forte flex items-center justify-center disabled:opacity-30" aria-label={`Menos ${i.nome}`}>
                            <Minus className="w-4 h-4" />
                          </button>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            value={q || ''}
                            onChange={e => mudar(i.id, Number(e.target.value))}
                            placeholder="0"
                            className="w-16 h-9 rounded-md border border-linha-forte bg-papel text-center text-[15px] font-extrabold tabular-nums"
                            aria-label={`Quantidade de ${i.nome}`}
                          />
                          <button type="button" onClick={() => mudar(i.id, q + 1)} className="w-9 h-9 rounded-md bg-eno-800 text-white flex items-center justify-center" aria-label={`Mais ${i.nome}`}>
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}

          <label className="block text-[12.5px] font-bold text-tinta-2">
            Observação
            <input value={observacao} onChange={e => setObservacao(e.target.value)} className={`${campo} mt-1 font-normal`} placeholder="Opcional. Ex.: foi pela transportadora" />
          </label>
          {erro && <p className="text-[13px] font-semibold text-st-vencido">{erro}</p>}
        </div>
        <div className="px-4 py-3 border-t border-linha flex items-center justify-between gap-2">
          <span className="text-[13px] text-cinza tabular-nums">
            Total: <b className="text-tinta">{n(total)}</b> pacotes
          </span>
          <div className="flex gap-2">
            <BotaoSecundario onClick={onFechar}>Cancelar</BotaoSecundario>
            <BotaoPrimario onClick={salvar} disabled={salvando}>
              {salvando ? 'Salvando…' : 'Lançar envio'}
            </BotaoPrimario>
          </div>
        </div>
      </div>
    </div>
  );
}
