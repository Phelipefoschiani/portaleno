// Dados institucionais exibidos nos documentos (tabela de preço, pedido/orçamento)
// Logo embutido no próprio sistema (data URL): aparece no PDF mesmo sem buscar arquivo no servidor
import logoDocumentos from '../assets/images/logo_eno_documentos.png?inline';

// Só o nome e o logo têm padrão. CNPJ, endereço, telefone e e-mail vêm SEMPRE do que o administrador
// preencheu em Conta > Dados da empresa; sem preenchimento, ficam em branco (nunca dado inventado).
export const EMPRESA = {
  nome: 'GRUPO ENO',
  subtitulo: 'Agroindústria · Fecularia & Mandioca Gourmet',
  logo: logoDocumentos // PNG com fundo transparente
};

/** Junta só as partes preenchidas: juntar(['CNPJ 1', '', 'Tel 2'], ' · ') -> "CNPJ 1 · Tel 2" */
export const juntar = (partes: (string | undefined | false | null)[], sep = ' · ') => partes.filter(Boolean).join(sep);

/** Endereço, CNPJ, IE, telefone e e-mail da empresa numa linha (só o que foi preenchido). */
export const linhaContatoEmpresa = () => {
  const e = empresaAtual();
  return juntar([e.endereco, e.cnpj && `CNPJ ${e.cnpj}`, e.ie && `IE ${e.ie}`, e.telefone, e.email]);
};

// ---------- dados da empresa (editáveis; aparecem nos documentos e no cabeçalho) ----------

export interface DadosEmpresa {
  nome_fantasia?: string;
  razao_social?: string;
  cpf_cnpj?: string;
  cep?: string;
  logradouro?: string;
  numero?: string;
  bairro?: string;
  cidade?: string;
  uf?: string;
  telefone?: string;
  email?: string;
  inscricao_estadual?: string;
}

export const CHAVE_DADOS_EMPRESA = 'grupo_eno_empresa_v1';

export function carregarDadosEmpresa(): DadosEmpresa {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_DADOS_EMPRESA) || '{}') || {};
  } catch {
    return {};
  }
}

export function salvarDadosEmpresa(dados: DadosEmpresa): void {
  localStorage.setItem(CHAVE_DADOS_EMPRESA, JSON.stringify(dados));
  window.dispatchEvent(new Event('empresa_updated'));
}

/** Dados da empresa para os documentos: o que o administrador preencheu. O que não foi preenchido fica vazio. */
export function empresaAtual() {
  const d = carregarDadosEmpresa();
  const cidadeUf = [d.cidade, d.uf].filter(Boolean).join('/');
  const endereco = [d.logradouro, d.numero, d.bairro, cidadeUf, d.cep ? `CEP ${d.cep}` : ''].filter(Boolean).join(', ');
  const nome = d.nome_fantasia || EMPRESA.nome;
  return {
    nome,
    razao: d.razao_social || nome,
    subtitulo: EMPRESA.subtitulo,
    endereco,
    cidade_uf: cidadeUf,
    cnpj: d.cpf_cnpj || '',
    ie: d.inscricao_estadual || '',
    telefone: d.telefone || '',
    email: d.email || '',
    logo: EMPRESA.logo,
  };
}
