// Controle de amostras (admin): mapa com cada amostra deixada pelos representantes, com foto, cliente e local exato.
// Os registros chegam pelo link /amostras (sem login). Aqui o escritório acompanha: em contato, virou cliente, sem interesse.
// Lê direto do banco (tabela "amostras"), sem copiar para o navegador: as fotos não pesam no sistema.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  RefreshCw,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { obterSessao } from '../../lib/auth';
import { formatarDataBR, hojeISO, somarDias } from '../../lib/datas';
import { carregarRcas } from '../../data/cadastrosData';
import { carregarEstoqueProdutos } from '../../data/produtosData';
import {
  Amostra,
  BUCKET_AMOSTRAS,
  COR_STATUS_AMOSTRA,
  ConfigAmostras,
  ID_CONFIG_AMOSTRAS,
  ItemAmostraConfig,
  ROTULO_STATUS_AMOSTRA,
  StatusAmostra,
  TABELA_AMOSTRAS,
  normalizarTexto,
  resumoItens,
  rotuloPeso,
  statusDaAmostra,
  telefoneWhatsApp,
} from '../../data/amostrasData';
import { CabecalhoPagina, BotaoPrimario, BotaoSecundario } from '../ui/CabecalhoPagina';
import { BarraFiltros, CampoBusca, Segmentado, SeletorFiltro } from '../ui/BarraFiltros';
import { EstadoVazio } from '../ui/EstadoVazio';
import { MapaLeaflet, MarcadorMapa } from '../mapa/MapaLeaflet';
import { EstoqueAmostras } from './EstoqueAmostras';

type FiltroStatus = StatusAmostra | 'TODAS';
type Periodo = '7' | '30' | '90' | 'TUDO';

const STATUS: StatusAmostra[] = ['NOVA', 'EM_CONTATO', 'VIROU_CLIENTE', 'SEM_INTERESSE'];
const LINK_FORMULARIO = () => `${window.location.origin}/amostras`;

const dataHora = (iso?: string) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';

function SeloStatus({ status, className = '' }: { status: StatusAmostra; className?: string }) {
  return (
    <span className={`inline-flex items-center rounded-[4px] border px-2 py-[3px] text-[11px] font-bold leading-tight whitespace-nowrap ${COR_STATUS_AMOSTRA[status].selo} ${className}`}>
      {ROTULO_STATUS_AMOSTRA[status]}
    </span>
  );
}

/** Representantes ativos e itens padrão (produtos com "empana" no nome) para o formulário. */
function representantesAtivos() {
  return carregarRcas()
    .filter(r => r.status !== 'Inativo')
    .map(r => ({
      id: r.id,
      nome: r.nome_fantasia && r.nome_fantasia !== r.nome_completo ? `${r.nome_completo} (${r.nome_fantasia})` : r.nome_completo,
    }))
    .filter(r => r.nome)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

function itensPadrao(): ItemAmostraConfig[] {
  return carregarEstoqueProdutos()
    .filter(p => normalizarTexto(p.nome).includes('empana'))
    .map(p => ({ id: p.id, nome: p.nome, peso_kg: Number(p.peso_unitario_kg) || undefined }));
}

interface Props {
  onNavigate?: (tabId: string) => void;
}

export function ControleAmostras(_props: Props) {
  const [amostras, setAmostras] = useState<Amostra[]>([]);
  const [config, setConfig] = useState<ConfigAmostras | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [faltaSql, setFaltaSql] = useState(false);
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatus>('TODAS');
  const [filtroRca, setFiltroRca] = useState('TODOS');
  const [periodo, setPeriodo] = useState<Periodo>('90');
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null);
  const [modalItens, setModalItens] = useState(false);
  const [copiado, setCopiado] = useState(false);
  // Mapa das amostras deixadas, ou o estoque de cada representante (enviado x usado)
  const [visao, setVisao] = useState<'MAPA' | 'ESTOQUE'>('MAPA');

  // ---------- leitura ----------
  const carregar = useCallback(async () => {
    if (!supabase) {
      setCarregando(false);
      return;
    }
    setErro('');
    const { data, error } = await supabase
      .from(TABELA_AMOSTRAS)
      .select('id, dados')
      .order('atualizado_em', { ascending: false })
      .limit(3000);
    setCarregando(false);
    if (error) {
      if (/does not exist|schema cache|42P01|PGRST205/i.test(`${error.code} ${error.message}`)) setFaltaSql(true);
      else setErro(error.message);
      return;
    }
    setFaltaSql(false);
    const linhas = data || [];
    const cfg = linhas.find(l => l.id === ID_CONFIG_AMOSTRAS);
    setConfig(cfg ? (cfg.dados as ConfigAmostras) : null);
    setAmostras(
      linhas
        .filter(l => l.id !== ID_CONFIG_AMOSTRAS && l.dados)
        .map(l => ({ ...(l.dados as Amostra), id: l.id }))
        .sort((a, b) => (b.criado_em || '').localeCompare(a.criado_em || ''))
    );
  }, []);

  useEffect(() => {
    carregar();
    // Novas amostras chegam sozinhas enquanto a tela está aberta
    const t = window.setInterval(() => {
      if (!document.hidden) carregar();
    }, 60_000);
    return () => window.clearInterval(t);
  }, [carregar]);

  // ---------- o que o formulário mostra (representantes e itens) ----------
  const salvarConfig = useCallback(async (nova: ConfigAmostras) => {
    if (!supabase) return false;
    const dados = { ...nova, atualizado_em: new Date().toISOString() };
    const { error } = await supabase
      .from(TABELA_AMOSTRAS)
      .upsert({ id: ID_CONFIG_AMOSTRAS, dados, atualizado_em: dados.atualizado_em }, { onConflict: 'id' });
    if (error) {
      setErro(`Não foi possível atualizar o formulário: ${error.message}`);
      return false;
    }
    setConfig(dados);
    return true;
  }, []);

  // Mantém a lista de representantes do formulário igual ao cadastro (ativos)
  useEffect(() => {
    if (carregando || faltaSql || !supabase) return;
    const reps = representantesAtivos();
    const itens = config?.itens?.length ? config.itens : itensPadrao();
    const igual =
      config &&
      JSON.stringify(config.representantes || []) === JSON.stringify(reps) &&
      JSON.stringify(config.itens || []) === JSON.stringify(itens);
    if (!igual) salvarConfig({ representantes: reps, itens });
  }, [carregando, faltaSql, config, salvarConfig]);

  // ---------- filtros ----------
  const rcasNasAmostras = useMemo(() => {
    const m = new Map<string, string>();
    amostras.forEach(a => m.set(a.rca_id || `nome:${a.rca_nome}`, a.rca_nome));
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  }, [amostras]);

  const noPeriodo = useMemo(() => {
    if (periodo === 'TUDO') return amostras;
    const corte = somarDias(hojeISO(), -Number(periodo));
    return amostras.filter(a => (a.criado_em || '').slice(0, 10) >= corte);
  }, [amostras, periodo]);

  const base = useMemo(
    () =>
      noPeriodo.filter(a => {
        if (filtroRca !== 'TODOS' && (a.rca_id || `nome:${a.rca_nome}`) !== filtroRca) return false;
        if (busca) {
          const t = normalizarTexto(busca);
          const alvo = normalizarTexto(`${a.cliente_nome} ${a.cliente_telefone} ${a.rca_nome} ${a.endereco_aproximado || ''} ${a.observacao || ''}`);
          if (!alvo.includes(t)) return false;
        }
        return true;
      }),
    [noPeriodo, filtroRca, busca]
  );

  const contagem = useMemo(() => {
    const c: Record<FiltroStatus, number> = { TODAS: base.length, NOVA: 0, EM_CONTATO: 0, VIROU_CLIENTE: 0, SEM_INTERESSE: 0 };
    base.forEach(a => c[statusDaAmostra(a)]++);
    return c;
  }, [base]);

  const lista = useMemo(
    () => (filtroStatus === 'TODAS' ? base : base.filter(a => statusDaAmostra(a) === filtroStatus)),
    [base, filtroStatus]
  );

  const hoje = hojeISO();
  const paraRetornar = base.filter(a => a.retorno_em && a.retorno_em <= hoje && statusDaAmostra(a) !== 'VIROU_CLIENTE' && statusDaAmostra(a) !== 'SEM_INTERESSE').length;
  const taxa = base.length ? Math.round((contagem.VIROU_CLIENTE / base.length) * 100) : 0;
  const totalPacotes = base.reduce((s, a) => s + (a.itens || []).reduce((x, i) => x + (Number(i.quantidade) || 0), 0), 0);

  const marcadores: MarcadorMapa[] = useMemo(
    () =>
      lista
        .filter(a => a.lat != null && a.lng != null)
        .map(a => ({
          id: a.id,
          lat: a.lat as number,
          lng: a.lng as number,
          imagem: a.fotos?.[0],
          cor: COR_STATUS_AMOSTRA[statusDaAmostra(a)].pino,
          destacado: a.id === selecionadaId,
          titulo: `${a.cliente_nome} · ${a.rca_nome}`,
        })),
    [lista, selecionadaId]
  );

  const selecionada = amostras.find(a => a.id === selecionadaId) || null;

  // ---------- ações ----------
  const copiarLink = async () => {
    try {
      await navigator.clipboard.writeText(LINK_FORMULARIO());
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2000);
    } catch {
      window.prompt('Copie o link:', LINK_FORMULARIO());
    }
  };

  const atualizarAmostra = async (id: string, parcial: Partial<Amostra>) => {
    if (!supabase) return false;
    const atual = amostras.find(a => a.id === id);
    if (!atual) return false;
    const dados: Amostra = { ...atual, ...parcial, atualizado_por: obterSessao()?.nome || undefined };
    const { error } = await supabase
      .from(TABELA_AMOSTRAS)
      .update({ dados, atualizado_em: new Date().toISOString() })
      .eq('id', id);
    if (error) {
      setErro(`Não foi possível salvar: ${error.message}`);
      return false;
    }
    setAmostras(lista => lista.map(a => (a.id === id ? dados : a)));
    return true;
  };

  const excluirAmostra = async (a: Amostra) => {
    if (!supabase) return;
    if (!window.confirm(`Excluir a amostra de ${a.cliente_nome}? As fotos também serão apagadas.`)) return;
    const caminhos = (a.fotos || []).map((_, i) => `${a.id}/${i + 1}.jpg`);
    if (caminhos.length) await supabase.storage.from(BUCKET_AMOSTRAS).remove(caminhos);
    const { error } = await supabase.from(TABELA_AMOSTRAS).delete().eq('id', a.id);
    if (error) {
      setErro(`Não foi possível excluir: ${error.message}`);
      return;
    }
    setAmostras(lista => lista.filter(x => x.id !== a.id));
    setSelecionadaId(null);
  };

  // ---------- telas de aviso ----------
  if (!supabase) {
    return (
      <div className="h-full overflow-y-auto bg-papel-2 p-6">
        <EstadoVazio titulo="Banco de dados não ligado" texto="O controle de amostras precisa do banco (Supabase) para receber os registros do link." />
      </div>
    );
  }

  const resumo = (
    <>
      <span className="font-semibold text-tinta-2">
        {base.length} {base.length === 1 ? 'amostra' : 'amostras'}
      </span>
      <span> · {totalPacotes} pacotes deixados</span>
      {contagem.VIROU_CLIENTE > 0 && <span> · {contagem.VIROU_CLIENTE} viraram cliente</span>}
    </>
  );

  return (
    <div className="relative h-full flex flex-col overflow-hidden bg-papel-2 text-tinta">
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1700px]">
          <CabecalhoPagina
            titulo="Controle de amostras"
            resumo={resumo}
            acoes={
              <div className="flex flex-wrap gap-2">
                <BotaoSecundario onClick={() => setModalItens(true)}>
                  <Settings2 className="w-4 h-4" /> Itens da amostra
                </BotaoSecundario>
                <BotaoSecundario onClick={() => { setCarregando(true); carregar(); }} aria-label="Atualizar">
                  <RefreshCw className={`w-4 h-4 ${carregando ? 'animate-spin' : ''}`} />
                </BotaoSecundario>
                <BotaoPrimario onClick={copiarLink}>
                  {copiado ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copiado ? 'Link copiado' : 'Copiar link do formulário'}
                </BotaoPrimario>
              </div>
            }
          >
            <Segmentado<'MAPA' | 'ESTOQUE'>
              className="mt-3 w-full sm:w-fit"
              rotuloAria="O que ver"
              valor={visao}
              onChange={setVisao}
              opcoes={[
                { valor: 'MAPA', rotulo: 'Mapa das amostras' },
                { valor: 'ESTOQUE', rotulo: 'Estoque dos representantes' },
              ]}
            />
          </CabecalhoPagina>

          {visao === 'ESTOQUE' ? (
            <div className="px-4 sm:px-6 pb-6 pt-4">
              <EstoqueAmostras
                amostras={amostras}
                representantes={representantesAtivos()}
                itensConfig={config?.itens?.length ? config.itens : itensPadrao()}
                onAbrirAmostra={setSelecionadaId}
              />
            </div>
          ) : (
          <>
          {/* Faixa: link do formulário + números do período */}
          <div className="px-4 sm:px-6">
            <div className="relative overflow-hidden rounded-md bg-[radial-gradient(120%_160%_at_100%_0%,#13502f_0%,#042013_60%)] text-white">
              <div className="absolute -right-16 -top-16 w-56 h-56 rounded-full bg-ouro/15 blur-3xl" aria-hidden />
              <div className="relative grid grid-cols-2 lg:grid-cols-[1.6fr_repeat(4,1fr)] gap-px bg-white/10">
                <div className="col-span-2 lg:col-span-1 bg-eno-900/40 px-4 py-3.5">
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ouro-claro">Link para os representantes</p>
                  <p className="mt-1 text-[15px] font-extrabold tracking-tight break-all">{LINK_FORMULARIO().replace(/^https?:\/\//, '')}</p>
                  <div className="mt-2 flex flex-wrap gap-3 text-[12px] font-semibold text-eno-100">
                    <a href="/amostras" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-white">
                      <ExternalLink className="w-3.5 h-3.5" /> Abrir
                    </a>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(`Registro de amostra Grupo ENO: ${LINK_FORMULARIO()}`)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 hover:text-white"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> Mandar no WhatsApp
                    </a>
                  </div>
                </div>
                {[
                  { rotulo: 'Amostras', valor: String(base.length) },
                  { rotulo: 'Em contato', valor: String(contagem.EM_CONTATO) },
                  { rotulo: 'Viraram cliente', valor: `${contagem.VIROU_CLIENTE}`, extra: base.length ? `${taxa}%` : '' },
                  { rotulo: 'Retornar hoje', valor: String(paraRetornar), alerta: paraRetornar > 0 },
                ].map(k => (
                  <div key={k.rotulo} className="bg-eno-900/40 px-4 py-3.5">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-eno-100/70">{k.rotulo}</p>
                    <p className={`mt-1 text-[26px] font-extrabold tracking-tight tabular-nums leading-none ${k.alerta ? 'text-ouro-claro' : ''}`}>
                      {k.valor}
                      {k.extra && <span className="ml-1.5 text-[13px] font-bold text-ouro-claro">{k.extra}</span>}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <BarraFiltros>
            <Segmentado<FiltroStatus>
              rotuloAria="Situação"
              valor={filtroStatus}
              onChange={setFiltroStatus}
              opcoes={(['TODAS', ...STATUS] as FiltroStatus[]).map(s => ({
                valor: s,
                rotulo: s === 'TODAS' ? 'Todas' : ROTULO_STATUS_AMOSTRA[s],
                contagem: contagem[s],
              }))}
            />
            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              <CampoBusca valor={busca} onChange={setBusca} placeholder="Cliente, telefone, cidade" className="flex-1 md:flex-none md:w-64" />
              <SeletorFiltro value={filtroRca} onChange={e => setFiltroRca(e.target.value)} aria-label="Representante">
                <option value="TODOS">Todos os representantes</option>
                {rcasNasAmostras.map(([id, nome]) => (
                  <option key={id} value={id}>
                    {nome}
                  </option>
                ))}
              </SeletorFiltro>
              <SeletorFiltro value={periodo} onChange={e => setPeriodo(e.target.value as Periodo)} aria-label="Período">
                <option value="7">Últimos 7 dias</option>
                <option value="30">Últimos 30 dias</option>
                <option value="90">Últimos 90 dias</option>
                <option value="TUDO">Todo o período</option>
              </SeletorFiltro>
            </div>
          </BarraFiltros>

          <div className="px-4 sm:px-6 pb-6">
            {erro && <p className="mb-3 text-[13px] font-semibold text-st-vencido bg-st-vencido-bg rounded-md px-3 py-2">{erro}</p>}

            {faltaSql ? (
              <div className="bg-papel border border-linha rounded-md">
                <EstadoVazio
                  titulo="Falta ligar o controle de amostras no banco"
                  texto="Rode no Supabase o SQL das amostras (tabela e fotos). Depois clique em atualizar."
                />
              </div>
            ) : carregando && amostras.length === 0 ? (
              <div className="h-[60vh] rounded-md bg-papel-3/60 animate-pulse" />
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-4">
                {/* Mapa */}
                <div className="rounded-md border border-linha bg-papel overflow-hidden lg:sticky lg:top-0 self-start">
                  <MapaLeaflet marcadores={marcadores} onClickMarcador={setSelecionadaId} altura="min(64vh, 640px)" />
                  <div className="flex flex-wrap gap-x-4 gap-y-1 px-3 py-2 border-t border-linha text-[11.5px] text-cinza">
                    {STATUS.map(s => (
                      <span key={s} className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ background: COR_STATUS_AMOSTRA[s].pino }} />
                        {ROTULO_STATUS_AMOSTRA[s]}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Lista */}
                <div className="rounded-md border border-linha bg-papel lg:max-h-[calc(64vh+38px)] lg:overflow-y-auto">
                  {lista.length === 0 ? (
                    <EstadoVazio
                      titulo={amostras.length === 0 ? 'Nenhuma amostra registrada ainda' : 'Nenhuma amostra com esses filtros'}
                      texto={
                        amostras.length === 0
                          ? 'Mande o link do formulário para os representantes. Cada amostra registrada aparece aqui e no mapa.'
                          : 'Mude a situação, o representante ou o período.'
                      }
                      acao={amostras.length === 0 ? <BotaoPrimario onClick={copiarLink}><Copy className="w-4 h-4" /> Copiar link</BotaoPrimario> : undefined}
                    />
                  ) : (
                    <ul className="divide-y divide-linha">
                      {lista.map(a => {
                        const st = statusDaAmostra(a);
                        const atrasada = a.retorno_em && a.retorno_em <= hoje && st !== 'VIROU_CLIENTE' && st !== 'SEM_INTERESSE';
                        return (
                          <li key={a.id}>
                            <button
                              type="button"
                              onClick={() => setSelecionadaId(a.id)}
                              className={`w-full text-left flex gap-3 px-3 py-3 border-l-4 transition-colors hover:bg-papel-3/50 ${
                                a.id === selecionadaId ? 'bg-papel-3/70' : ''
                              }`}
                              style={{ borderLeftColor: COR_STATUS_AMOSTRA[st].pino }}
                            >
                              <div className="w-14 h-14 rounded-md overflow-hidden bg-papel-3 shrink-0 flex items-center justify-center">
                                {a.fotos?.[0] ? (
                                  <img src={a.fotos[0]} alt="" loading="lazy" className="w-full h-full object-cover" />
                                ) : (
                                  <Package className="w-5 h-5 text-cinza-claro" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-start justify-between gap-2">
                                  <span className="font-bold text-[14px] text-tinta truncate">{a.cliente_nome}</span>
                                  <SeloStatus status={st} className="shrink-0" />
                                </div>
                                <p className="text-[12px] text-cinza truncate">
                                  {a.rca_nome} · {dataHora(a.criado_em)}
                                </p>
                                <p className="text-[12px] text-tinta-2 truncate">{resumoItens(a) || '—'}</p>
                                {(a.endereco_aproximado || atrasada) && (
                                  <p className={`text-[11.5px] truncate ${atrasada ? 'text-st-aguardando font-bold' : 'text-cinza'}`}>
                                    {atrasada ? `Retornar: ${formatarDataBR(a.retorno_em)}` : a.endereco_aproximado}
                                  </p>
                                )}
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
          </>
          )}
        </div>
      </div>

      {selecionada && (
        <React.Fragment key={selecionada.id}>
          <DetalheAmostra
            amostra={selecionada}
            onFechar={() => setSelecionadaId(null)}
            onSalvar={parcial => atualizarAmostra(selecionada.id, parcial)}
            onExcluir={() => excluirAmostra(selecionada)}
          />
        </React.Fragment>
      )}

      {modalItens && (
        <ModalItens
          atuais={config?.itens?.length ? config.itens : itensPadrao()}
          onFechar={() => setModalItens(false)}
          onSalvar={async itens => {
            const ok = await salvarConfig({ representantes: representantesAtivos(), itens });
            if (ok) setModalItens(false);
          }}
        />
      )}
    </div>
  );
}

// ---------- detalhe de uma amostra ----------
function DetalheAmostra({
  amostra,
  onFechar,
  onSalvar,
  onExcluir,
}: {
  amostra: Amostra;
  onFechar: () => void;
  onSalvar: (p: Partial<Amostra>) => Promise<boolean>;
  onExcluir: () => void;
}) {
  const [fotoGrande, setFotoGrande] = useState(0);
  const [verFoto, setVerFoto] = useState(false);
  const [status, setStatus] = useState<StatusAmostra>(statusDaAmostra(amostra));
  const [retorno, setRetorno] = useState(amostra.retorno_em || '');
  const [anotacao, setAnotacao] = useState(amostra.anotacao_escritorio || '');
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const fone = telefoneWhatsApp(amostra.cliente_telefone);
  const mudou =
    status !== statusDaAmostra(amostra) || retorno !== (amostra.retorno_em || '') || anotacao !== (amostra.anotacao_escritorio || '');

  const salvar = async () => {
    setSalvando(true);
    const ok = await onSalvar({ status, retorno_em: retorno || undefined, anotacao_escritorio: anotacao.trim() || undefined });
    setSalvando(false);
    if (ok) {
      setSalvo(true);
      window.setTimeout(() => setSalvo(false), 1800);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex justify-end bg-black/40" onClick={onFechar}>
      <aside
        className="w-full sm:w-[460px] h-full bg-papel shadow-2xl flex flex-col animate-fadeIn"
        onClick={e => e.stopPropagation()}
        aria-label={`Amostra de ${amostra.cliente_nome}`}
      >
        <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-linha bg-eno-900 text-white">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ouro-claro">Amostra · {dataHora(amostra.criado_em)}</p>
            <h3 className="text-[18px] font-extrabold tracking-tight truncate">{amostra.cliente_nome}</h3>
            <p className="text-[12px] text-eno-100/80 truncate">Deixada por {amostra.rca_nome}</p>
          </div>
          <button type="button" onClick={onFechar} className="w-10 h-10 -mr-2 rounded-md hover:bg-eno-800 flex items-center justify-center" aria-label="Fechar">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {/* Fotos */}
          {amostra.fotos?.length > 0 ? (
            <div>
              <button type="button" onClick={() => setVerFoto(true)} className="block w-full bg-black" aria-label="Ampliar foto">
                <img src={amostra.fotos[fotoGrande]} alt="" className="w-full max-h-72 object-contain" />
              </button>
              {amostra.fotos.length > 1 && (
                <div className="flex gap-2 px-4 py-2 border-b border-linha">
                  {amostra.fotos.map((f, i) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFotoGrande(i)}
                      className={`w-14 h-14 rounded overflow-hidden border-2 ${i === fotoGrande ? 'border-ouro' : 'border-transparent'}`}
                    >
                      <img src={f} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="px-4 py-3 text-[13px] text-cinza border-b border-linha">Sem foto.</p>
          )}

          {/* Contato */}
          <div className="px-4 py-4 border-b border-linha">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-cinza">Telefone</p>
            <p className="text-[18px] font-extrabold tabular-nums">{amostra.cliente_telefone || '—'}</p>
            {fone && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <a
                  href={`https://wa.me/${fone}`}
                  target="_blank"
                  rel="noreferrer"
                  className="h-10 rounded-md bg-eno-800 text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5 hover:bg-eno-900"
                >
                  <MessageCircle className="w-4 h-4" /> WhatsApp
                </a>
                <a
                  href={`tel:+${fone}`}
                  className="h-10 rounded-md border border-linha-forte text-tinta-2 text-[13px] font-bold inline-flex items-center justify-center gap-1.5 hover:bg-papel-3"
                >
                  <Phone className="w-4 h-4" /> Ligar
                </a>
              </div>
            )}
          </div>

          {/* O que deixou */}
          <div className="px-4 py-4 border-b border-linha">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-cinza mb-1.5">Amostras deixadas</p>
            <ul className="space-y-1">
              {(amostra.itens || []).map(i => (
                <li key={i.id} className="flex justify-between gap-3 text-[13.5px]">
                  <span>{i.nome}</span>
                  <span className="font-extrabold tabular-nums">{i.quantidade}</span>
                </li>
              ))}
              {amostra.outro_item && <li className="text-[13.5px]">{amostra.outro_item}</li>}
            </ul>
            {amostra.observacao && (
              <>
                <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.14em] text-cinza mb-1">Observação do representante</p>
                <p className="text-[13.5px] whitespace-pre-line">{amostra.observacao}</p>
              </>
            )}
          </div>

          {/* Local */}
          <div className="px-4 py-4 border-b border-linha">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-cinza mb-1">Local</p>
            {amostra.lat != null && amostra.lng != null ? (
              <>
                {amostra.endereco_aproximado && <p className="text-[13.5px]">{amostra.endereco_aproximado}</p>}
                <p className="text-[12px] text-cinza tabular-nums">
                  {amostra.lat.toFixed(5)}, {amostra.lng.toFixed(5)}
                  {amostra.origem_local === 'MAPA' ? ' · marcado no mapa' : amostra.precisao_m ? ` · GPS ± ${amostra.precisao_m} m` : ''}
                </p>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${amostra.lat},${amostra.lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-bold text-eno-700 hover:underline"
                >
                  <MapPin className="w-4 h-4" /> Abrir no Google Maps
                </a>
              </>
            ) : (
              <p className="text-[13px] text-cinza">Sem local.</p>
            )}
          </div>

          {/* Acompanhamento do escritório */}
          <div className="px-4 py-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-cinza mb-2">Acompanhamento</p>
            <div className="grid grid-cols-2 gap-2">
              {STATUS.map(s => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatus(s)}
                  className={`h-10 rounded-md border text-[13px] font-bold transition-colors ${
                    status === s ? COR_STATUS_AMOSTRA[s].selo + ' ring-2 ring-offset-1 ring-eno-700/30' : 'border-linha-forte text-tinta-2 hover:bg-papel-3'
                  }`}
                >
                  {ROTULO_STATUS_AMOSTRA[s]}
                </button>
              ))}
            </div>
            <label className="block mt-3 text-[12.5px] font-bold text-tinta-2">
              Retornar em
              <input
                type="date"
                value={retorno}
                onChange={e => setRetorno(e.target.value)}
                className="mt-1 w-full h-10 rounded-md border border-linha-forte bg-papel px-3 text-[13px]"
              />
            </label>
            <label className="block mt-3 text-[12.5px] font-bold text-tinta-2">
              Anotação do escritório
              <textarea
                rows={3}
                value={anotacao}
                onChange={e => setAnotacao(e.target.value)}
                className="mt-1 w-full rounded-md border border-linha-forte bg-papel px-3 py-2 text-[13px] font-normal"
                placeholder="Ex.: gostou do sabor X, pediu tabela de preço"
              />
            </label>
            {amostra.atualizado_por && <p className="mt-1 text-[11px] text-cinza">Última alteração por {amostra.atualizado_por}</p>}
          </div>
        </div>

        <div className="px-4 py-3 border-t border-linha flex items-center gap-2 bg-papel-2">
          <button
            type="button"
            onClick={onExcluir}
            className="h-10 w-10 rounded-md border border-linha-forte text-cinza hover:text-st-vencido hover:bg-st-vencido-bg flex items-center justify-center"
            aria-label="Excluir amostra"
            title="Excluir"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={salvar}
            disabled={!mudou || salvando}
            className="flex-1 h-10 rounded-md bg-eno-900 text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 hover:bg-eno-950 disabled:opacity-50"
          >
            {salvo ? <Check className="w-4 h-4" /> : null}
            {salvando ? 'Salvando…' : salvo ? 'Salvo' : 'Salvar acompanhamento'}
          </button>
        </div>
      </aside>

      {verFoto && amostra.fotos?.[fotoGrande] && (
        <button
          type="button"
          onClick={e => {
            e.stopPropagation();
            setVerFoto(false);
          }}
          className="fixed inset-0 z-[95] bg-black/90 flex items-center justify-center p-4"
          aria-label="Fechar foto"
        >
          <img src={amostra.fotos[fotoGrande]} alt="" className="max-w-full max-h-full object-contain" />
        </button>
      )}
    </div>
  );
}

// ---------- itens que aparecem no formulário ----------
function ModalItens({
  atuais,
  onFechar,
  onSalvar,
}: {
  atuais: ItemAmostraConfig[];
  onFechar: () => void;
  onSalvar: (itens: ItemAmostraConfig[]) => void;
}) {
  const produtos = useMemo(
    () =>
      carregarEstoqueProdutos()
        .map(p => ({ id: p.id, nome: p.nome, peso_kg: Number(p.peso_unitario_kg) || undefined }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    []
  );
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set(atuais.map(i => i.id)));
  const [busca, setBusca] = useState('');
  const visiveis = produtos.filter(p => !busca || normalizarTexto(p.nome).includes(normalizarTexto(busca)));

  return (
    <div className="fixed inset-0 z-[90] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-6" onClick={onFechar}>
      <div className="w-full sm:max-w-lg bg-papel rounded-t-lg sm:rounded-md shadow-2xl flex flex-col max-h-[90dvh]" onClick={e => e.stopPropagation()}>
        <div className="px-4 py-3 border-b border-linha">
          <h3 className="text-[16px] font-extrabold">Itens da amostra</h3>
          <p className="text-[12.5px] text-cinza">Marque os produtos que aparecem no formulário. Ficam agrupados pelo peso do pacote.</p>
          <input
            value={busca}
            onChange={e => setBusca(e.target.value)}
            placeholder="Buscar produto"
            className="mt-2 w-full h-10 rounded-md border border-linha-forte bg-papel px-3 text-[13px]"
          />
        </div>
        <ul className="flex-1 overflow-y-auto divide-y divide-linha">
          {visiveis.length === 0 && <li className="px-4 py-4 text-[13px] text-cinza">Nenhum produto acabado cadastrado com esse nome.</li>}
          {visiveis.map(p => (
            <li key={p.id}>
              <label className="flex items-center gap-3 px-4 py-2.5 cursor-pointer hover:bg-papel-3/50">
                <input
                  type="checkbox"
                  checked={marcados.has(p.id)}
                  onChange={e =>
                    setMarcados(m => {
                      const n = new Set(m);
                      if (e.target.checked) n.add(p.id);
                      else n.delete(p.id);
                      return n;
                    })
                  }
                  className="w-4 h-4 accent-eno-700"
                />
                <span className="flex-1 text-[13.5px]">{p.nome}</span>
                <span className="text-[11.5px] text-cinza tabular-nums">{rotuloPeso(p.peso_kg)}</span>
              </label>
            </li>
          ))}
        </ul>
        <div className="px-4 py-3 border-t border-linha flex justify-end gap-2">
          <BotaoSecundario onClick={onFechar}>Cancelar</BotaoSecundario>
          <BotaoPrimario onClick={() => onSalvar(produtos.filter(p => marcados.has(p.id)))}>
            Salvar ({marcados.size})
          </BotaoPrimario>
        </div>
      </div>
    </div>
  );
}
