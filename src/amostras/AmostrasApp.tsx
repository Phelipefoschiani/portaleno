// Registro de amostra (link /amostras, sem login, feito para o celular).
// O representante escolhe o nome dele, preenche o cliente, marca o que deixou, tira a foto e o GPS marca o local.
// Tudo fica salvo no celular a cada toque; "Enviar" manda ao escritório (sem internet, fica na fila e vai sozinho depois).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Camera,
  Check,
  ChevronDown,
  Crosshair,
  History,
  ImagePlus,
  Loader2,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Send,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import '../index.css';
import {
  ConfigAmostras,
  ItemAmostraConfig,
  MAX_FOTOS_AMOSTRA,
  mascaraTelefone,
  resumoItens,
  rotuloPeso,
  SaldoItemAmostra,
} from '../data/amostrasData';
import { SaldoAmostrasLista } from '../components/amostras/SaldoAmostrasLista';
import {
  AmostraLocal,
  apagarRascunho,
  carregarConfig,
  carregarSaldo,
  lerSaldoGuardado,
  enviarFila,
  enviarOuGuardar,
  gravarRascunho,
  gravarUltimoRca,
  lerEnviadas,
  lerFila,
  lerRascunho,
  lerUltimoRca,
  novaAmostraLocal,
  reduzirFoto,
} from './envio';

type Tela = 'FORM' | 'ENVIADA' | 'GUARDADA';
type EstadoGps = 'PARADO' | 'BUSCANDO' | 'OK' | 'NEGADO' | 'ERRO';

const temConteudo = (a: AmostraLocal) =>
  !!(a.cliente_nome || a.cliente_telefone || a.observacao || a.outro_item || a.fotos_locais.length || a.itens.some(i => i.quantidade > 0));

const horaCurta = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

// ---------- mapa pequeno: mostra o ponto e deixa corrigir com um toque ----------
function MapaDoPonto({ lat, lng, onMarcar }: { lat?: number; lng?: number; onMarcar: (lat: number, lng: number) => void }) {
  const elRef = useRef<HTMLDivElement>(null);
  const mapaRef = useRef<L.Map | null>(null);
  const pinoRef = useRef<L.Marker | null>(null);
  const marcarRef = useRef(onMarcar);
  marcarRef.current = onMarcar;

  useEffect(() => {
    if (!elRef.current || mapaRef.current) return;
    const mapa = L.map(elRef.current, {
      center: [lat ?? -14.2, lng ?? -51.9],
      zoom: lat != null ? 17 : 4,
      zoomControl: true,
      attributionControl: false,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(mapa);
    mapa.on('click', e => marcarRef.current(e.latlng.lat, e.latlng.lng));
    mapaRef.current = mapa;
    return () => {
      mapa.remove();
      mapaRef.current = null;
      pinoRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa || lat == null || lng == null) return;
    const icone = L.divIcon({
      className: '',
      html: '<div style="width:22px;height:22px;border-radius:50%;background:#c9a24a;border:3px solid #fff;box-shadow:0 0 0 6px rgba(201,162,74,.28),0 2px 8px rgba(0,0,0,.4)"></div>',
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    });
    if (!pinoRef.current) pinoRef.current = L.marker([lat, lng], { icon: icone }).addTo(mapa);
    else pinoRef.current.setLatLng([lat, lng]);
    mapa.setView([lat, lng], Math.max(mapa.getZoom(), 16));
  }, [lat, lng]);

  return <div ref={elRef} className="h-48 w-full rounded-md overflow-hidden border border-linha z-0" />;
}

// ---------- etapa numerada ----------
function Etapa({ n, titulo, dica, children }: { n: number; titulo: string; dica?: string; children: React.ReactNode }) {
  return (
    <section className="px-4 py-5 border-b border-linha last:border-b-0">
      <div className="flex items-baseline gap-3 mb-3">
        <span className="text-[28px] leading-none font-extrabold tabular-nums text-ouro-escuro/80">{String(n).padStart(2, '0')}</span>
        <div>
          <h2 className="text-[16px] font-extrabold tracking-tight text-tinta">{titulo}</h2>
          {dica && <p className="text-[12.5px] text-cinza leading-snug">{dica}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

const campo =
  'w-full h-12 rounded-md border border-linha-forte bg-papel px-3 text-base text-tinta placeholder:text-cinza-claro focus:outline-none focus:ring-2 focus:ring-eno-600';

export function AmostrasApp() {
  const [config, setConfig] = useState<ConfigAmostras>({ representantes: [], itens: [] });
  const [carregandoConfig, setCarregandoConfig] = useState(true);
  const [amostra, setAmostra] = useState<AmostraLocal>(() => {
    const r = lerRascunho();
    return r && r.id ? r : novaAmostraLocal(lerUltimoRca());
  });
  const [recuperada] = useState(() => {
    const r = lerRascunho();
    return !!r && temConteudo(r);
  });
  const [tela, setTela] = useState<Tela>('FORM');
  const [online, setOnline] = useState(() => navigator.onLine);
  const [naFila, setNaFila] = useState(() => lerFila().length);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [gps, setGps] = useState<EstadoGps>(() => (lerRascunho()?.lat != null ? 'OK' : 'PARADO'));
  const [processandoFoto, setProcessandoFoto] = useState(false);
  const [fotoAberta, setFotoAberta] = useState<string | null>(null);
  const [verEnviadas, setVerEnviadas] = useState(false);
  const inputFotoRef = useRef<HTMLInputElement>(null);
  const vigiaGps = useRef<number | null>(null);
  // Quanto o representante recebeu de amostra e quanto já usou (vem do escritório)
  const [saldo, setSaldo] = useState<SaldoItemAmostra[] | null>(null);
  const [verSaldo, setVerSaldo] = useState(false);

  useEffect(() => {
    if (!amostra.rca_id) {
      setSaldo(null);
      return;
    }
    let vivo = true;
    setSaldo(lerSaldoGuardado(amostra.rca_id));
    carregarSaldo(amostra.rca_id).then(r => {
      if (vivo && r) setSaldo(r);
    });
    return () => {
      vivo = false;
    };
    // Atualiza ao trocar de representante, ao voltar a internet e depois de cada envio
  }, [amostra.rca_id, online, tela]);

  const set = (parcial: Partial<AmostraLocal>) => setAmostra(a => ({ ...a, ...parcial }));

  // Rascunho salvo a cada alteração
  useEffect(() => {
    if (tela !== 'FORM') return;
    if (!gravarRascunho(amostra)) setAviso('O celular está sem espaço: apague uma foto para continuar salvando.');
  }, [amostra, tela]);

  // Representantes e itens liberados pelo escritório
  useEffect(() => {
    carregarConfig().then(({ config: c }) => {
      setConfig(c);
      setCarregandoConfig(false);
      setAmostra(a => {
        if (a.rca_id && !a.rca_nome) {
          const r = c.representantes.find(x => x.id === a.rca_id);
          return r ? { ...a, rca_nome: r.nome } : a;
        }
        return a;
      });
    });
  }, []);

  // Internet e fila
  useEffect(() => {
    const tentar = () =>
      enviarFila(resumoItens).then(r => {
        setNaFila(r.faltam);
        if (r.enviadas > 0) setAviso(`${r.enviadas} amostra${r.enviadas > 1 ? 's guardadas foram enviadas' : ' guardada foi enviada'} ao escritório.`);
      });
    const ligou = () => {
      setOnline(true);
      tentar();
    };
    const caiu = () => setOnline(false);
    window.addEventListener('online', ligou);
    window.addEventListener('offline', caiu);
    tentar();
    const t = window.setInterval(() => {
      if (lerFila().length > 0) tentar();
    }, 30_000);
    return () => {
      window.removeEventListener('online', ligou);
      window.removeEventListener('offline', caiu);
      window.clearInterval(t);
    };
  }, []);

  // ---------- GPS ----------
  const pararGps = () => {
    if (vigiaGps.current !== null) navigator.geolocation.clearWatch(vigiaGps.current);
    vigiaGps.current = null;
  };

  const pegarLocal = () => {
    if (!('geolocation' in navigator)) {
      setGps('ERRO');
      return;
    }
    pararGps();
    setGps('BUSCANDO');
    let melhor = Infinity;
    const inicio = Date.now();
    vigiaGps.current = navigator.geolocation.watchPosition(
      pos => {
        const prec = pos.coords.accuracy;
        if (prec < melhor) {
          melhor = prec;
          set({ lat: pos.coords.latitude, lng: pos.coords.longitude, precisao_m: Math.round(prec), origem_local: 'GPS', endereco_aproximado: undefined });
          setGps('OK');
        }
        // Bom o suficiente, ou já tentou 25 s: para de gastar bateria
        if (prec <= 20 || Date.now() - inicio > 25_000) pararGps();
      },
      err => {
        pararGps();
        setGps(err.code === err.PERMISSION_DENIED ? 'NEGADO' : 'ERRO');
      },
      { enableHighAccuracy: true, timeout: 25_000, maximumAge: 0 }
    );
    window.setTimeout(pararGps, 30_000);
  };

  useEffect(() => {
    if (amostra.lat == null) pegarLocal();
    return pararGps;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const marcarNoMapa = (lat: number, lng: number) => {
    pararGps();
    set({ lat, lng, precisao_m: undefined, origem_local: 'MAPA', endereco_aproximado: undefined });
    setGps('OK');
  };

  // ---------- fotos ----------
  const aoEscolherFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivos = Array.from(e.target.files || []);
    e.target.value = '';
    if (!arquivos.length) return;
    setProcessandoFoto(true);
    setErro('');
    try {
      const livres = MAX_FOTOS_AMOSTRA - amostra.fotos_locais.length;
      const novas: string[] = [];
      for (const arq of arquivos.slice(0, livres)) novas.push(await reduzirFoto(arq as File));
      setAmostra(a => ({ ...a, fotos_locais: [...a.fotos_locais, ...novas].slice(0, MAX_FOTOS_AMOSTRA) }));
      // Foto tirada = está no cliente: aproveita para marcar o local se ainda não tem
      if (amostra.lat == null && gps !== 'BUSCANDO') pegarLocal();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível usar essa foto.');
    } finally {
      setProcessandoFoto(false);
    }
  };

  // ---------- itens ----------
  const grupos = useMemo(() => {
    const mapa = new Map<string, ItemAmostraConfig[]>();
    config.itens.forEach(i => {
      const g = rotuloPeso(i.peso_kg);
      mapa.set(g, [...(mapa.get(g) || []), i]);
    });
    return Array.from(mapa.entries()).sort((a, b) => {
      const peso = (l: ItemAmostraConfig[]) => Number(l[0]?.peso_kg) || 99;
      return peso(a[1]) - peso(b[1]);
    });
  }, [config.itens]);

  const qtdItem = (id: string) => amostra.itens.find(i => i.id === id)?.quantidade || 0;
  const mudarQtd = (item: ItemAmostraConfig, delta: number) =>
    setAmostra(a => {
      const atual = a.itens.find(i => i.id === item.id)?.quantidade || 0;
      const nova = Math.max(0, Math.min(99, atual + delta));
      const outros = a.itens.filter(i => i.id !== item.id);
      return { ...a, itens: nova > 0 ? [...outros, { id: item.id, nome: item.nome, quantidade: nova }] : outros };
    });
  const totalItens = amostra.itens.reduce((s, i) => s + i.quantidade, 0);
  /** Quanto o representante ainda tem deste item (null quando o escritório não informou). */
  const saldoDoItem = (id: string): number | null => {
    const it = saldo?.find(i => i.id === id);
    return it ? it.enviado - it.usado : null;
  };

  // ---------- envio ----------
  const faltando = (): string | null => {
    if (!amostra.rca_nome.trim()) return 'Escolha o seu nome (representante).';
    if (!amostra.cliente_nome.trim()) return 'Digite o nome do cliente.';
    if (amostra.cliente_telefone.replace(/\D/g, '').length < 10) return 'Digite o telefone do cliente com DDD.';
    if (totalItens === 0 && !(amostra.outro_item || '').trim()) return 'Marque qual amostra você deixou.';
    if (amostra.fotos_locais.length === 0) return 'Tire pelo menos uma foto (fachada ou produto entregue).';
    if (amostra.lat == null || amostra.lng == null) return 'Falta o local: toque em "Usar minha localização" ou toque no mapa.';
    return null;
  };

  const enviar = async () => {
    const falta = faltando();
    if (falta) {
      setErro(falta);
      return;
    }
    setErro('');
    setEnviando(true);
    const final: AmostraLocal = {
      ...amostra,
      cliente_nome: amostra.cliente_nome.trim(),
      outro_item: (amostra.outro_item || '').trim() || undefined,
      observacao: (amostra.observacao || '').trim() || undefined,
    };
    const r = await enviarOuGuardar(final, resumoItens(final));
    setEnviando(false);
    if (r.semEspaco && !r.enviada) {
      setErro('O celular está sem espaço para guardar esta amostra. Conecte à internet e envie de novo.');
      return;
    }
    if (r.enviada) {
      apagarRascunho();
      setNaFila(lerFila().length);
      setTela('ENVIADA');
      return;
    }
    if (navigator.onLine && r.erro) {
      // Com internet e deu erro: mostra, mas a amostra já está guardada na fila
      setErro(`Não foi possível enviar agora (${r.erro}). A amostra ficou guardada e vai ser enviada de novo sozinha.`);
    }
    apagarRascunho();
    setNaFila(lerFila().length);
    setTela('GUARDADA');
  };

  const novaAmostra = () => {
    const nova = novaAmostraLocal(amostra.rca_id, amostra.rca_nome);
    setAmostra(nova);
    gravarRascunho(nova);
    setErro('');
    setAviso('');
    setGps('PARADO');
    setTela('FORM');
    window.scrollTo({ top: 0 });
    window.setTimeout(pegarLocal, 50);
  };

  const recomecar = () => {
    if (temConteudo(amostra) && !window.confirm('Apagar o que foi preenchido e começar de novo?')) return;
    novaAmostra();
  };

  const enviadas = verEnviadas ? lerEnviadas() : [];

  // ---------- telas ----------
  const topo = (
    <header className="relative overflow-hidden bg-[radial-gradient(120%_140%_at_100%_0%,#13502f_0%,#042013_55%,#031a0f_100%)] text-white px-4 pt-5 pb-4">
      <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-ouro/20 blur-3xl" aria-hidden />
      <div className="relative flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img src="/favicon-192.png" alt="" className="w-10 h-10 rounded-md shrink-0" />
          <div className="min-w-0">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-ouro-claro">Grupo ENO · Representantes</p>
            <h1 className="text-[21px] font-extrabold tracking-tight leading-tight">Registro de amostra</h1>
          </div>
        </div>
        <span
          className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
            online ? 'bg-white/10 text-eno-100' : 'bg-amber-400/20 text-amber-200'
          }`}
        >
          {online ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
          {online ? 'Online' : 'Sem internet'}
        </span>
      </div>
      {naFila > 0 && (
        <p className="relative mt-3 text-[12.5px] text-amber-100 bg-amber-400/15 rounded-md px-3 py-2">
          {naFila} amostra{naFila > 1 ? 's' : ''} guardada{naFila > 1 ? 's' : ''} neste celular, esperando internet para enviar.
        </p>
      )}
    </header>
  );

  if (tela !== 'FORM') {
    const enviada = tela === 'ENVIADA';
    return (
      <div className="min-h-dvh bg-papel-2 text-tinta">
        {topo}
        <main className="max-w-lg mx-auto px-4 py-10 text-center">
          <div
            className={`mx-auto w-20 h-20 rounded-full flex items-center justify-center ${
              enviada ? 'bg-eno-600 text-white shadow-[0_12px_40px_-12px_#1f6b43]' : 'bg-amber-100 text-amber-800'
            }`}
          >
            {enviada ? <Check className="w-10 h-10 stroke-[3]" /> : <WifiOff className="w-9 h-9" />}
          </div>
          <h2 className="mt-5 text-[24px] font-extrabold tracking-tight">{enviada ? 'Amostra enviada' : 'Amostra guardada'}</h2>
          <p className="mt-2 text-[14.5px] text-tinta-2 leading-relaxed">
            {enviada
              ? `${amostra.cliente_nome} já aparece no mapa do escritório.`
              : 'Está salva neste celular e vai para o escritório sozinha quando a internet voltar. Pode fechar o link: quando abrir de novo, ele envia.'}
          </p>
          {erro && <p className="mt-4 text-[13px] text-st-vencido bg-st-vencido-bg rounded-md px-3 py-2 text-left">{erro}</p>}
          <button
            type="button"
            onClick={novaAmostra}
            className="mt-8 w-full h-14 rounded-md bg-eno-800 text-white text-[16px] font-extrabold inline-flex items-center justify-center gap-2 active:bg-eno-900"
          >
            <Plus className="w-5 h-5" /> Registrar outra amostra
          </button>
        </main>
      </div>
    );
  }

  const precisaoRuim = (amostra.precisao_m || 0) > 60;

  return (
    <div className="min-h-dvh bg-papel-2 text-tinta pb-28">
      {topo}

      <main className="max-w-lg mx-auto">
        {recuperada && temConteudo(amostra) && (
          <div className="mx-4 mt-4 flex items-start gap-2 rounded-md bg-st-producao-bg text-st-producao px-3 py-2.5 text-[13px]">
            <History className="w-4 h-4 mt-0.5 shrink-0" />
            <span className="flex-1">Continuando a amostra que você tinha começado. Confira e envie.</span>
            <button type="button" onClick={recomecar} className="font-bold underline shrink-0">
              Começar de novo
            </button>
          </div>
        )}
        {aviso && (
          <div className="mx-4 mt-4 flex items-start gap-2 rounded-md bg-st-pago-bg text-st-pago px-3 py-2.5 text-[13px]">
            <Check className="w-4 h-4 mt-0.5 shrink-0" />
            <span className="flex-1">{aviso}</span>
            <button type="button" onClick={() => setAviso('')} aria-label="Fechar aviso">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="mt-4 bg-papel sm:rounded-md sm:border sm:border-linha">
          {/* 1. Representante */}
          <Etapa n={1} titulo="Representante" dica="Quem deixou a amostra.">
            {carregandoConfig ? (
              <div className="h-12 rounded-md bg-papel-3/70 animate-pulse" />
            ) : config.representantes.length > 0 ? (
              <div className="relative">
                <select
                  value={amostra.rca_id}
                  onChange={e => {
                    const r = config.representantes.find(x => x.id === e.target.value);
                    set({ rca_id: e.target.value, rca_nome: r?.nome || '' });
                    gravarUltimoRca(e.target.value);
                  }}
                  className={`${campo} appearance-none pr-10 font-semibold`}
                >
                  <option value="">Escolha seu nome</option>
                  {config.representantes.map(r => (
                    <option key={r.id} value={r.id}>
                      {r.nome}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-5 h-5 text-cinza absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            ) : (
              <input
                className={campo}
                value={amostra.rca_nome}
                onChange={e => set({ rca_nome: e.target.value, rca_id: '' })}
                placeholder="Seu nome completo"
                autoComplete="name"
              />
            )}
            {saldo && saldo.length > 0 && (
              <div className="mt-3 rounded-md border border-linha bg-papel-2 p-3">
                <button type="button" onClick={() => setVerSaldo(v => !v)} className="w-full flex items-center justify-between text-left mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-cinza">Suas amostras</span>
                  <span className="inline-flex items-center gap-1 text-[12px] font-bold text-eno-700">
                    {verSaldo ? 'Esconder' : 'Ver por produto'}
                    <ChevronDown className={`w-4 h-4 transition-transform ${verSaldo ? 'rotate-180' : ''}`} />
                  </span>
                </button>
                <SaldoAmostrasLista itens={saldo} soResumo={!verSaldo} />
              </div>
            )}
          </Etapa>

          {/* 2. Cliente */}
          <Etapa n={2} titulo="Cliente" dica="Nome do estabelecimento ou da pessoa e o telefone para o escritório falar.">
            <div className="space-y-3">
              <input
                className={campo}
                value={amostra.cliente_nome}
                onChange={e => set({ cliente_nome: e.target.value })}
                placeholder="Nome do cliente"
                autoCapitalize="words"
              />
              <input
                className={`${campo} tabular-nums`}
                value={amostra.cliente_telefone}
                onChange={e => set({ cliente_telefone: mascaraTelefone(e.target.value) })}
                placeholder="(00) 00000-0000"
                inputMode="tel"
                autoComplete="tel"
              />
            </div>
          </Etapa>

          {/* 3. Amostras */}
          <Etapa n={3} titulo="O que você deixou" dica="Toque no + para cada pacote deixado.">
            {grupos.length === 0 && !carregandoConfig && (
              <p className="text-[13px] text-cinza mb-3">A lista de produtos ainda não foi liberada pelo escritório. Escreva abaixo o que deixou.</p>
            )}
            <div className="space-y-4">
              {grupos.map(([grupo, itens]) => (
                <div key={grupo}>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-cinza mb-1.5">{grupo}</p>
                  <ul className="rounded-md border border-linha divide-y divide-linha bg-papel">
                    {itens.map(item => {
                      const q = qtdItem(item.id);
                      return (
                        <li key={item.id} className={`flex items-center gap-3 px-3 py-2.5 ${q > 0 ? 'bg-papel-3/60' : ''}`}>
                          <span className={`flex-1 text-[14.5px] leading-snug ${q > 0 ? 'font-bold text-tinta' : 'text-tinta-2'}`}>
                            {item.nome}
                            {saldoDoItem(item.id) !== null && (
                              <span className={`block text-[11.5px] font-semibold ${q > (saldoDoItem(item.id) as number) ? 'text-st-aguardando' : 'text-cinza'}`}>
                                {q > (saldoDoItem(item.id) as number)
                                  ? `você tem só ${Math.max(0, saldoDoItem(item.id) as number)}`
                                  : `você tem ${saldoDoItem(item.id)}`}
                              </span>
                            )}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => mudarQtd(item, -1)}
                              disabled={q === 0}
                              className="w-10 h-10 rounded-md border border-linha-forte flex items-center justify-center text-tinta-2 disabled:opacity-30 active:bg-papel-3"
                              aria-label={`Tirar um ${item.nome}`}
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <span className="w-8 text-center text-[17px] font-extrabold tabular-nums">{q}</span>
                            <button
                              type="button"
                              onClick={() => mudarQtd(item, 1)}
                              className="w-10 h-10 rounded-md bg-eno-800 text-white flex items-center justify-center active:bg-eno-900"
                              aria-label={`Mais um ${item.nome}`}
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              <input
                className={campo}
                value={amostra.outro_item || ''}
                onChange={e => set({ outro_item: e.target.value })}
                placeholder="Outro item (opcional)"
              />
            </div>
          </Etapa>

          {/* 4. Fotos */}
          <Etapa n={4} titulo="Foto" dica="Da fachada do local ou do produto entregue. Até 3 fotos.">
            <input
              ref={inputFotoRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={aoEscolherFoto}
              className="hidden"
            />
            {amostra.fotos_locais.length === 0 ? (
              <button
                type="button"
                onClick={() => inputFotoRef.current?.click()}
                disabled={processandoFoto}
                className="w-full h-36 rounded-md flex flex-col items-center justify-center gap-1.5 bg-[linear-gradient(135deg,#0b3d24,#13502f)] text-white font-bold shadow-[0_14px_30px_-16px_#0b3d24] active:brightness-95"
              >
                {processandoFoto ? (
                  <Loader2 className="w-8 h-8 animate-spin" />
                ) : (
                  <>
                    <Camera className="w-10 h-10 text-ouro-claro" />
                    <span className="text-[16px]">Tirar foto</span>
                  </>
                )}
              </button>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {amostra.fotos_locais.map((f, i) => (
                  <div key={i} className="relative aspect-square rounded-md overflow-hidden border border-linha bg-papel-3">
                    <button type="button" onClick={() => setFotoAberta(f)} className="w-full h-full" aria-label={`Ver foto ${i + 1}`}>
                      <img src={f} alt="" className="w-full h-full object-cover" />
                    </button>
                    <button
                      type="button"
                      onClick={() => set({ fotos_locais: amostra.fotos_locais.filter((_, j) => j !== i) })}
                      className="absolute top-1 right-1 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center"
                      aria-label={`Apagar foto ${i + 1}`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                {amostra.fotos_locais.length < MAX_FOTOS_AMOSTRA && (
                  <button
                    type="button"
                    onClick={() => inputFotoRef.current?.click()}
                    disabled={processandoFoto}
                    className="aspect-square rounded-md flex flex-col items-center justify-center gap-1.5 text-[12.5px] font-bold border-2 border-dashed border-linha-forte text-tinta-2 active:bg-papel-3"
                  >
                    {processandoFoto ? <Loader2 className="w-7 h-7 animate-spin" /> : <><ImagePlus className="w-6 h-6" />Mais uma</>}
                  </button>
                )}
              </div>
            )}
          </Etapa>

          {/* 5. Local */}
          <Etapa n={5} titulo="Local" dica="O GPS marca onde você está. Se o ponto ficou errado, toque no lugar certo no mapa.">
            <div
              className={`mb-3 rounded-md border px-3 py-2.5 flex items-center gap-3 ${
                gps === 'OK' && !precisaoRuim
                  ? 'border-eno-600/40 bg-st-pago-bg'
                  : gps === 'NEGADO' || gps === 'ERRO'
                  ? 'border-st-vencido/30 bg-st-vencido-bg'
                  : 'border-linha bg-papel-3/50'
              }`}
            >
              <MapPin className={`w-5 h-5 shrink-0 ${gps === 'OK' ? 'text-st-pago' : 'text-cinza'}`} />
              <div className="flex-1 min-w-0 text-[13px] leading-snug">
                {gps === 'BUSCANDO' && <span className="font-semibold">Procurando sua localização…</span>}
                {gps === 'OK' && (
                  <>
                    <span className="font-bold text-tinta">
                      {amostra.origem_local === 'MAPA' ? 'Marcado no mapa' : `Local marcado · precisão de ${Math.max(1, amostra.precisao_m || 0)} m`}
                    </span>
                    <span className="block text-cinza tabular-nums">
                      {amostra.lat?.toFixed(5)}, {amostra.lng?.toFixed(5)}
                    </span>
                    {precisaoRuim && <span className="block text-st-aguardando font-semibold">Precisão baixa: vá para perto da porta ou toque no mapa.</span>}
                  </>
                )}
                {gps === 'NEGADO' && (
                  <span className="text-st-vencido font-semibold">
                    A localização está bloqueada. Libere nas permissões do navegador ou toque no lugar certo no mapa.
                  </span>
                )}
                {gps === 'ERRO' && <span className="text-st-vencido font-semibold">Não deu para achar o GPS. Tente de novo ou toque no mapa.</span>}
                {gps === 'PARADO' && <span className="text-cinza">Ainda sem local.</span>}
              </div>
            </div>
            <MapaDoPonto lat={amostra.lat} lng={amostra.lng} onMarcar={marcarNoMapa} />
            <button
              type="button"
              onClick={pegarLocal}
              disabled={gps === 'BUSCANDO'}
              className="mt-3 w-full h-11 rounded-md border border-linha-forte text-tinta-2 text-[14px] font-bold inline-flex items-center justify-center gap-2 active:bg-papel-3 disabled:opacity-60"
            >
              {gps === 'BUSCANDO' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crosshair className="w-4 h-4" />}
              Usar minha localização agora
            </button>
          </Etapa>

          {/* 6. Observação */}
          <Etapa n={6} titulo="Observação" dica="Opcional. Ex.: falar com o dono à tarde, já compra de outra marca.">
            <textarea
              rows={3}
              value={amostra.observacao || ''}
              onChange={e => set({ observacao: e.target.value })}
              className="w-full rounded-md border border-linha-forte bg-papel px-3 py-2.5 text-base text-tinta focus:outline-none focus:ring-2 focus:ring-eno-600"
              placeholder="Escreva aqui"
            />
          </Etapa>
        </div>

        {/* Enviadas deste celular */}
        <div className="px-4 py-5">
          <button type="button" onClick={() => setVerEnviadas(v => !v)} className="text-[13px] font-bold text-tinta-2 inline-flex items-center gap-1.5">
            <History className="w-4 h-4" /> Enviadas deste celular
            <ChevronDown className={`w-4 h-4 transition-transform ${verEnviadas ? 'rotate-180' : ''}`} />
          </button>
          {verEnviadas && (
            <ul className="mt-2 rounded-md border border-linha bg-papel divide-y divide-linha">
              {enviadas.length === 0 && <li className="px-3 py-3 text-[13px] text-cinza">Nenhuma ainda.</li>}
              {enviadas.map(e => (
                <li key={e.id} className="px-3 py-2.5">
                  <div className="flex justify-between gap-2 text-[13.5px]">
                    <span className="font-bold truncate">{e.cliente_nome}</span>
                    <span className="text-cinza tabular-nums shrink-0">{horaCurta(e.enviado_em)}</span>
                  </div>
                  <p className="text-[12px] text-cinza truncate">{e.itens}</p>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={recomecar} className="mt-4 text-[12.5px] text-cinza inline-flex items-center gap-1.5 underline">
            <RotateCcw className="w-3.5 h-3.5" /> Limpar e começar de novo
          </button>
        </div>
      </main>

      {/* Barra de envio, ao alcance do polegar */}
      <div className="fixed inset-x-0 bottom-0 z-10 bg-papel/95 backdrop-blur border-t border-linha px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <div className="max-w-lg mx-auto">
          {erro && <p className="mb-2 text-[13px] font-semibold text-st-vencido">{erro}</p>}
          <button
            type="button"
            onClick={enviar}
            disabled={enviando || processandoFoto}
            className="w-full h-14 rounded-md bg-[linear-gradient(100deg,#0b3d24,#1f6b43)] text-white text-[16px] font-extrabold inline-flex items-center justify-center gap-2 shadow-[0_12px_30px_-14px_#0b3d24] active:brightness-95 disabled:opacity-70"
          >
            {enviando ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
            {enviando ? 'Enviando…' : online ? 'Enviar para o escritório' : 'Guardar e enviar quando tiver internet'}
          </button>
          <p className="mt-1.5 text-center text-[11px] text-cinza">Tudo fica salvo neste celular enquanto você preenche.</p>
        </div>
      </div>

      {fotoAberta && (
        <button type="button" onClick={() => setFotoAberta(null)} className="fixed inset-0 z-20 bg-black/90 flex items-center justify-center p-3" aria-label="Fechar foto">
          <img src={fotoAberta} alt="" className="max-w-full max-h-full object-contain rounded" />
        </button>
      )}
    </div>
  );
}
