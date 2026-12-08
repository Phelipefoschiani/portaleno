// Formulário de amostras (link /amostras, sem login): rascunho no celular, fila de envio e envio ao banco.
// O rascunho é salvo a cada alteração: fechar o link não perde nada.
// "Enviar" sem internet guarda na fila e envia sozinho quando a conexão voltar.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  Amostra,
  BUCKET_AMOSTRAS,
  ConfigAmostras,
  FUNCAO_SALDO_AMOSTRAS,
  ID_CONFIG_AMOSTRAS,
  SaldoItemAmostra,
  TABELA_AMOSTRAS,
  RepresentanteAmostra,
} from '../data/amostrasData';

const URL_SUPABASE = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const CHAVE_PUBLICA = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

// Cliente próprio, sem sessão: o formulário é sempre anônimo, mesmo se alguém estiver logado no sistema neste navegador
let cliente: SupabaseClient | null = null;
function banco(): SupabaseClient | null {
  if (!URL_SUPABASE || !CHAVE_PUBLICA) return null;
  if (!cliente) {
    cliente = createClient(URL_SUPABASE, CHAVE_PUBLICA, {
      auth: { persistSession: false, autoRefreshToken: false, storageKey: 'eno_amostras_anon' },
    });
  }
  return cliente;
}

// ---------- guardado no celular ----------

const CHAVE_RASCUNHO = 'eno_amostra_rascunho_v1';
const CHAVE_FILA = 'eno_amostra_fila_v1';
const CHAVE_ENVIADAS = 'eno_amostra_enviadas_v1';
const CHAVE_CONFIG = 'eno_amostra_config_v1';
const CHAVE_RCA = 'eno_amostra_rca_v1';

/** Amostra ainda no celular: as fotos são data URLs até o envio. */
export interface AmostraLocal extends Omit<Amostra, 'fotos'> {
  fotos_locais: string[];
}

function ler<T>(chave: string, padrao: T): T {
  try {
    const raw = localStorage.getItem(chave);
    return raw ? (JSON.parse(raw) as T) : padrao;
  } catch {
    return padrao;
  }
}

/** Grava; devolve false se o celular estiver sem espaço. */
function gravar(chave: string, valor: unknown): boolean {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
    return true;
  } catch {
    return false;
  }
}

export const lerRascunho = () => ler<AmostraLocal | null>(CHAVE_RASCUNHO, null);
export const gravarRascunho = (a: AmostraLocal) => gravar(CHAVE_RASCUNHO, a);
export const apagarRascunho = () => {
  try {
    localStorage.removeItem(CHAVE_RASCUNHO);
  } catch {
    /* ignora */
  }
};

export const lerFila = () => ler<AmostraLocal[]>(CHAVE_FILA, []);
const gravarFila = (f: AmostraLocal[]) => gravar(CHAVE_FILA, f);

/** Últimas enviadas deste celular (sem as fotos, só para consulta). */
export interface EnviadaResumo {
  id: string;
  enviado_em: string;
  cliente_nome: string;
  rca_nome: string;
  itens: string;
}
export const lerEnviadas = () => ler<EnviadaResumo[]>(CHAVE_ENVIADAS, []);

export const lerUltimoRca = () => ler<string>(CHAVE_RCA, '');
export const gravarUltimoRca = (id: string) => gravar(CHAVE_RCA, id);

export function novaAmostraLocal(rcaId = '', rcaNome = ''): AmostraLocal {
  const id = `amo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    criado_em: new Date().toISOString(),
    rca_id: rcaId,
    rca_nome: rcaNome,
    cliente_nome: '',
    cliente_telefone: '',
    itens: [],
    observacao: '',
    fotos_locais: [],
  };
}

// ---------- configuração (representantes e itens) ----------

/** Busca a lista de representantes e itens que o escritório liberou; sem internet usa a última guardada. */
export async function carregarConfig(): Promise<{ config: ConfigAmostras; doCelular: boolean }> {
  const guardada = ler<ConfigAmostras>(CHAVE_CONFIG, { representantes: [], itens: [] });
  const db = banco();
  if (!db || !navigator.onLine) return { config: guardada, doCelular: true };
  try {
    const { data, error } = await db.from(TABELA_AMOSTRAS).select('dados').eq('id', ID_CONFIG_AMOSTRAS).maybeSingle();
    if (error) throw error;
    const config = (data?.dados || null) as ConfigAmostras | null;
    if (config && Array.isArray(config.representantes)) {
      const limpa: ConfigAmostras = {
        representantes: config.representantes.filter((r: RepresentanteAmostra) => r && r.id && r.nome),
        itens: Array.isArray(config.itens) ? config.itens.filter(i => i && i.id && i.nome) : [],
        atualizado_em: config.atualizado_em,
      };
      gravar(CHAVE_CONFIG, limpa);
      return { config: limpa, doCelular: false };
    }
  } catch {
    /* usa a guardada */
  }
  return { config: guardada, doCelular: true };
}

// ---------- saldo do representante (quanto recebeu e quanto já usou) ----------

const CHAVE_SALDO = 'eno_amostra_saldo_v1';

/** Saldo guardado no celular na última vez que teve internet. */
export function lerSaldoGuardado(rcaId: string): SaldoItemAmostra[] | null {
  return ler<Record<string, SaldoItemAmostra[]>>(CHAVE_SALDO, {})[rcaId] || null;
}

/** Busca o saldo no escritório. Null quando não dá (sem internet, ou o controle ainda não foi ligado no banco). */
export async function carregarSaldo(rcaId: string): Promise<SaldoItemAmostra[] | null> {
  const db = banco();
  if (!db || !rcaId || !navigator.onLine) return null;
  try {
    const { data, error } = await db.rpc(FUNCAO_SALDO_AMOSTRAS, { p_rca_id: rcaId });
    if (error || !Array.isArray(data)) return null;
    const itens: SaldoItemAmostra[] = data
      .filter((i: any) => i && i.id)
      .map((i: any) => ({ id: String(i.id), nome: String(i.nome || ''), enviado: Number(i.enviado) || 0, usado: Number(i.usado) || 0 }));
    gravar(CHAVE_SALDO, { ...ler<Record<string, SaldoItemAmostra[]>>(CHAVE_SALDO, {}), [rcaId]: itens });
    return itens;
  } catch {
    return null;
  }
}

// ---------- fotos ----------

/** Reduz a foto da câmera (lado maior 1280 px, JPEG) para caber no celular e subir rápido. */
export function reduzirFoto(arquivo: File, ladoMaior = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, ladoMaior / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * escala);
      const h = Math.round(img.naturalHeight * escala);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      URL.revokeObjectURL(url);
      if (!ctx) return reject(new Error('Não foi possível preparar a foto.'));
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.74));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Essa foto não abriu. Tente tirar de novo.'));
    };
    img.src = url;
  });
}

async function dataUrlParaBlob(dataUrl: string): Promise<Blob> {
  return (await fetch(dataUrl)).blob();
}

// ---------- posição ----------

/** Rua/bairro/cidade do ponto (OpenStreetMap). Falha em silêncio: é só um complemento. */
async function enderecoDoPonto(lat: number, lng: number): Promise<string | undefined> {
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&zoom=18&addressdetails=1&lat=${lat}&lon=${lng}`,
      { headers: { 'Accept-Language': 'pt-BR' } }
    );
    if (!r.ok) return undefined;
    const d = await r.json();
    const a = d.address || {};
    const rua = [a.road, a.house_number].filter(Boolean).join(', ');
    const cidade = a.city || a.town || a.village || a.municipality || '';
    const uf = (a['ISO3166-2-lvl4'] || '').replace('BR-', '') || a.state || '';
    return [rua, a.suburb || a.neighbourhood, cidade && uf ? `${cidade} - ${uf}` : cidade].filter(Boolean).join(', ') || undefined;
  } catch {
    return undefined;
  }
}

// ---------- envio ----------

/** Envia uma amostra: primeiro as fotos, depois o registro. Repetir não duplica (mesmo id). */
async function enviarUma(a: AmostraLocal): Promise<void> {
  const db = banco();
  if (!db) throw new Error('Link sem conexão com o banco. Avise o escritório.');
  const fotos: string[] = [];
  for (let i = 0; i < a.fotos_locais.length; i++) {
    const caminho = `${a.id}/${i + 1}.jpg`;
    const { error } = await db.storage
      .from(BUCKET_AMOSTRAS)
      .upload(caminho, await dataUrlParaBlob(a.fotos_locais[i]), { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' });
    // Já enviada numa tentativa anterior: segue
    if (error && !/exist|duplicate/i.test(error.message)) throw new Error(`Foto ${i + 1}: ${error.message}`);
    fotos.push(db.storage.from(BUCKET_AMOSTRAS).getPublicUrl(caminho).data.publicUrl);
  }
  const { fotos_locais: _semFotosLocais, ...resto } = a;
  const endereco =
    resto.endereco_aproximado || (resto.lat != null && resto.lng != null ? await enderecoDoPonto(resto.lat, resto.lng) : undefined);
  const registro: Amostra = { ...resto, fotos, endereco_aproximado: endereco, status: 'NOVA' };
  const { error } = await db
    .from(TABELA_AMOSTRAS)
    .insert({ id: a.id, dados: registro, atualizado_em: new Date().toISOString() });
  // 23505 = já existe (enviada antes e a resposta se perdeu): está no escritório
  if (error && error.code !== '23505') throw new Error(error.message);
}

function registrarEnviada(a: AmostraLocal, resumoItens: string) {
  const lista = lerEnviadas();
  lista.unshift({ id: a.id, enviado_em: new Date().toISOString(), cliente_nome: a.cliente_nome, rca_nome: a.rca_nome, itens: resumoItens });
  gravar(CHAVE_ENVIADAS, lista.slice(0, 15));
}

/** Coloca na fila (guardada no celular) e tenta enviar. Devolve se foi enviada agora. */
export async function enviarOuGuardar(
  a: AmostraLocal,
  resumoItens: string
): Promise<{ enviada: boolean; erro?: string; semEspaco?: boolean }> {
  const fila = lerFila().filter(x => x.id !== a.id);
  fila.push(a);
  const coube = gravarFila(fila);
  if (!navigator.onLine) return { enviada: false, semEspaco: !coube };
  try {
    await enviarUma(a);
    gravarFila(lerFila().filter(x => x.id !== a.id));
    registrarEnviada(a, resumoItens);
    return { enviada: true };
  } catch (e) {
    if (!coube) return { enviada: false, semEspaco: true, erro: e instanceof Error ? e.message : String(e) };
    return { enviada: false, erro: e instanceof Error ? e.message : String(e) };
  }
}

let enviandoFila = false;
/** Envia o que ficou na fila. Devolve quantas foram e quantas ainda faltam. */
export async function enviarFila(resumo: (a: AmostraLocal) => string): Promise<{ enviadas: number; faltam: number; erro?: string }> {
  if (enviandoFila || !navigator.onLine) return { enviadas: 0, faltam: lerFila().length };
  enviandoFila = true;
  let enviadas = 0;
  let erro: string | undefined;
  try {
    for (const a of lerFila()) {
      try {
        await enviarUma(a);
        gravarFila(lerFila().filter(x => x.id !== a.id));
        registrarEnviada(a, resumo(a));
        enviadas++;
      } catch (e) {
        erro = e instanceof Error ? e.message : String(e);
        break;
      }
    }
  } finally {
    enviandoFila = false;
  }
  return { enviadas, faltam: lerFila().length, erro };
}
