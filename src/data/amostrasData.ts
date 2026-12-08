// Controle de amostras: o representante registra pelo link /amostras (sem login) onde deixou amostra,
// com cliente, telefone, itens, fotos e a posição exata (GPS). O escritório acompanha no mapa.
// Tudo fica na tabela "amostras" do banco (id, dados, atualizado_em). As fotos ficam no bucket "amostras".
// A linha de id "__config" guarda o que o formulário precisa: representantes e itens da amostra.
// Este arquivo é usado pelo formulário do celular, então não importa nada pesado do sistema.

export const TABELA_AMOSTRAS = 'amostras';
export const BUCKET_AMOSTRAS = 'amostras';
export const ID_CONFIG_AMOSTRAS = '__config';
export const MAX_FOTOS_AMOSTRA = 3;

export type StatusAmostra = 'NOVA' | 'EM_CONTATO' | 'VIROU_CLIENTE' | 'SEM_INTERESSE';

export const ROTULO_STATUS_AMOSTRA: Record<StatusAmostra, string> = {
  NOVA: 'Nova',
  EM_CONTATO: 'Em contato',
  VIROU_CLIENTE: 'Virou cliente',
  SEM_INTERESSE: 'Sem interesse',
};

/** Cor do pino e do selo de cada situação. */
export const COR_STATUS_AMOSTRA: Record<StatusAmostra, { pino: string; selo: string }> = {
  NOVA: { pino: '#c9a24a', selo: 'bg-amber-100 text-amber-900 border-amber-300' },
  EM_CONTATO: { pino: '#0284c7', selo: 'bg-sky-100 text-sky-900 border-sky-300' },
  VIROU_CLIENTE: { pino: '#1f6b43', selo: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  SEM_INTERESSE: { pino: '#94a3b8', selo: 'bg-slate-200 text-slate-700 border-slate-300' },
};

export interface ItemAmostraConfig {
  id: string; // id do produto acabado
  nome: string;
  peso_kg?: number;
}

export interface RepresentanteAmostra {
  id: string;
  nome: string;
}

export interface ConfigAmostras {
  representantes: RepresentanteAmostra[];
  itens: ItemAmostraConfig[];
  atualizado_em?: string;
}

export interface ItemAmostraDeixado {
  id: string;
  nome: string;
  quantidade: number;
}

export interface Amostra {
  id: string;
  /** Quando o representante registrou (hora do celular). */
  criado_em: string;
  rca_id: string;
  rca_nome: string;
  cliente_nome: string;
  cliente_telefone: string;
  itens: ItemAmostraDeixado[];
  /** Algo que não está na lista (texto livre). */
  outro_item?: string;
  observacao?: string;
  /** Endereços públicos das fotos (bucket "amostras"). */
  fotos: string[];
  lat?: number;
  lng?: number;
  /** Precisão do GPS em metros (vazio quando o ponto foi marcado à mão no mapa). */
  precisao_m?: number;
  origem_local?: 'GPS' | 'MAPA';
  /** Rua/bairro/cidade aproximados do ponto (quando deu para descobrir). */
  endereco_aproximado?: string;
  // ----- acompanhamento do escritório -----
  status?: StatusAmostra;
  retorno_em?: string; // AAAA-MM-DD
  anotacao_escritorio?: string;
  atualizado_por?: string;
}

export const statusDaAmostra = (a: Pick<Amostra, 'status'>): StatusAmostra => a.status || 'NOVA';

/** "250 g", "1 kg", "1,5 kg" */
export function rotuloPeso(kg?: number): string {
  const v = Number(kg) || 0;
  if (v <= 0) return 'Outros';
  if (v < 1) return `${Math.round(v * 1000)} g`;
  return `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kg`;
}

/** Só os dígitos do telefone, com 55 na frente para o WhatsApp. */
export function telefoneWhatsApp(telefone: string): string {
  const d = (telefone || '').replace(/\D/g, '');
  if (!d) return '';
  return d.startsWith('55') && d.length >= 12 ? d : `55${d}`;
}

/** (14) 99872-3321 enquanto digita */
export function mascaraTelefone(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** Texto curto dos itens: "2x Tempera 250 g · 1x Tempera 1 kg" */
export function resumoItens(a: Pick<Amostra, 'itens' | 'outro_item'>): string {
  const partes = (a.itens || []).filter(i => i.quantidade > 0).map(i => `${i.quantidade}x ${i.nome}`);
  if (a.outro_item) partes.push(a.outro_item);
  return partes.join(' · ');
}

/** Nome sem acento e em minúsculas, para comparar. */
export const normalizarTexto = (s: string) =>
  (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// ---------- estoque de amostras de cada representante ----------
// Remessa = amostras que o escritório mandou ao representante. Uso = o que ele deixou nos clientes (registros do link).

export const TABELA_REMESSAS_AMOSTRA = 'amostras_remessas';
/** Função do banco que devolve o saldo de um representante (pode ser chamada pelo link, sem login). */
export const FUNCAO_SALDO_AMOSTRAS = 'amostras_saldo';

export interface RemessaAmostra {
  id: string;
  criado_em: string;
  /** Dia do envio (AAAA-MM-DD). */
  data: string;
  rca_id: string;
  rca_nome: string;
  itens: ItemAmostraDeixado[];
  observacao?: string;
  lancado_por?: string;
}

/** Saldo de um item para um representante. */
export interface SaldoItemAmostra {
  id: string;
  nome: string;
  enviado: number;
  usado: number;
}

export interface SaldoRepresentante {
  chave: string; // rca_id, ou "nome:..." quando o nome foi digitado
  rca_id: string;
  rca_nome: string;
  itens: SaldoItemAmostra[];
  enviado: number;
  usado: number;
  /** Clientes onde deixou amostra (quantidade de registros). */
  visitas: number;
  ultima_amostra?: string; // data/hora do último registro
  ultimo_envio?: string; // AAAA-MM-DD
}

export const chaveRepresentante = (x: { rca_id?: string; rca_nome?: string }) => x.rca_id || `nome:${x.rca_nome || ''}`;

/** Junta o que foi enviado e o que foi usado, por representante e por item. */
export function saldosPorRepresentante(amostras: Amostra[], remessas: RemessaAmostra[]): SaldoRepresentante[] {
  const mapa = new Map<string, SaldoRepresentante & { porItem: Map<string, SaldoItemAmostra> }>();
  const pegar = (x: { rca_id?: string; rca_nome?: string }) => {
    const chave = chaveRepresentante(x);
    let s = mapa.get(chave);
    if (!s) {
      s = { chave, rca_id: x.rca_id || '', rca_nome: x.rca_nome || '—', itens: [], enviado: 0, usado: 0, visitas: 0, porItem: new Map() };
      mapa.set(chave, s);
    }
    return s;
  };
  const item = (s: { porItem: Map<string, SaldoItemAmostra> }, i: ItemAmostraDeixado) => {
    let it = s.porItem.get(i.id);
    if (!it) {
      it = { id: i.id, nome: i.nome, enviado: 0, usado: 0 };
      s.porItem.set(i.id, it);
    }
    return it;
  };
  remessas.forEach(r => {
    const s = pegar(r);
    (r.itens || []).forEach(i => {
      const q = Number(i.quantidade) || 0;
      item(s, i).enviado += q;
      s.enviado += q;
    });
    if (!s.ultimo_envio || r.data > s.ultimo_envio) s.ultimo_envio = r.data;
  });
  amostras.forEach(a => {
    const s = pegar(a);
    s.visitas += 1;
    (a.itens || []).forEach(i => {
      const q = Number(i.quantidade) || 0;
      item(s, i).usado += q;
      s.usado += q;
    });
    if (!s.ultima_amostra || (a.criado_em || '') > s.ultima_amostra) s.ultima_amostra = a.criado_em;
  });
  return Array.from(mapa.values())
    .map(({ porItem, ...s }) => ({ ...s, itens: Array.from(porItem.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) }))
    .sort((a, b) => a.rca_nome.localeCompare(b.rca_nome, 'pt-BR'));
}
