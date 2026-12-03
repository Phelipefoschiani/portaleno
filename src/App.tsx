import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { LoginModal, DestinoAcesso } from './components/LoginModal';
import { LandingPage } from './components/home/LandingPage';
import { executarLimpezaInicialSeNecessario } from './data/sistemaReset';
import {
  carregarCadastrosProvisorios,
  EVENTO_CADASTROS_ATUALIZADOS,
} from './data/cadastrosData';
import type { CadastroProvisorio } from './data/portfolioData';
import {
  obterSessao,
  encerrarSessao,
  podeAcessar,
  SessaoUsuario,
  EVENTO_AUTH_ATUALIZADO,
  EVENTO_NUVEM_CARREGANDO,
  iniciarAuthNuvem,
  nuvemCarregando,
} from './lib/auth';
import { MODO_NUVEM } from './lib/supabase';

// Cada tela é baixada só quando é aberta (o sistema abre mais rápido)
const AdminDashboard = lazy(() => import('./components/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
const PortalAgricultor = lazy(() => import('./components/portais/PortalAgricultor').then(m => ({ default: m.PortalAgricultor })));
const PortalRCA = lazy(() => import('./components/portais/PortalRCA').then(m => ({ default: m.PortalRCA })));
const PortalCliente = lazy(() => import('./components/portais/PortalCliente').then(m => ({ default: m.PortalCliente })));
const PortalConvidadoExclusivo = lazy(() => import('./components/portfolio/PortalConvidadoExclusivo').then(m => ({ default: m.PortalConvidadoExclusivo })));
const PortalControleSitio = lazy(() => import('./components/portais/PortalControleSitio').then(m => ({ default: m.PortalControleSitio })));
const PortalProducao = lazy(() => import('./components/producao/PortalProducao').then(m => ({ default: m.PortalProducao })));
const PaginaPropósito = lazy(() => import('./components/pages/PaginaPropósito').then(m => ({ default: m.PaginaPropósito })));
const PaginaNegocios = lazy(() => import('./components/pages/PaginaNegocios').then(m => ({ default: m.PaginaNegocios })));
const PaginaFornecedores = lazy(() => import('./components/pages/PaginaFornecedores').then(m => ({ default: m.PaginaFornecedores })));
const PaginaTrabalhe = lazy(() => import('./components/pages/PaginaTrabalhe').then(m => ({ default: m.PaginaTrabalhe })));
const PaginaSustentabilidade = lazy(() => import('./components/pages/PaginaSustentabilidade').then(m => ({ default: m.PaginaSustentabilidade })));
const PaginaContato = lazy(() => import('./components/pages/PaginaContato').then(m => ({ default: m.PaginaContato })));

export type PaginaInstitucional = 'PROPOSITO' | 'NEGOCIOS' | 'FORNECEDORES' | 'TRABALHE' | 'SUSTENTABILIDADE' | 'CONTATO';

const PORTAIS: DestinoAcesso[] = ['ADMIN', 'AGRICULTOR', 'RCA', 'PROVISORIO', 'PRODUCAO', 'SITIO', 'CLIENTE'];
const ehPortal = (t: string): t is DestinoAcesso => (PORTAIS as string[]).includes(t);

export default function App() {
  const [isLoginOpen, setIsLoginOpen] = useState<boolean>(false);

  // Sessão autenticada (restaurada do sessionStorage ao recarregar, se ainda válida)
  const [sessao, setSessao] = useState<SessaoUsuario | null>(() => obterSessao());

  // Controle de rota / tela dedicada ativa (com sessão válida, reabre o portal do usuário)
  const [telaAtiva, setTelaAtiva] = useState<'HOME' | DestinoAcesso | PaginaInstitucional>(
    () => obterSessao()?.perfil || 'HOME'
  );

  // Portal desejado antes do login (aberto após autenticar, se o perfil permitir)
  const [destinoPendente, setDestinoPendente] = useState<DestinoAcesso | null>(null);

  useEffect(() => {
    // Limpeza única dos dados fictícios antigos (preserva usuários 'grupo_eno_auth_*')
    if (executarLimpezaInicialSeNecessario()) {
      window.location.reload();
      return;
    }
    // Login e dados na nuvem (só depois da limpeza local, para nada local ir para o banco por engano)
    iniciarAuthNuvem();
  }, []);

  // Entrou: os dados estão chegando da nuvem
  const [carregandoNuvem, setCarregandoNuvem] = useState(() => MODO_NUVEM && nuvemCarregando());
  useEffect(() => {
    if (!MODO_NUVEM) return;
    const h = () => setCarregandoNuvem(nuvemCarregando());
    window.addEventListener(EVENTO_NUVEM_CARREGANDO, h);
    return () => window.removeEventListener(EVENTO_NUVEM_CARREGANDO, h);
  }, []);

  // Sessão restaurada pela nuvem (recarregou a página já logado): volta ao portal do usuário
  useEffect(() => {
    if (MODO_NUVEM && sessao && telaAtiva === 'HOME' && !isLoginOpen) setTelaAtiva(sessao.perfil);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessao?.usuario_id]);

  // Mantém a sessão em dia (expiração de 8h, usuário desativado/alterado pelo admin)
  useEffect(() => {
    const atualizar = () => setSessao(obterSessao());
    window.addEventListener(EVENTO_AUTH_ATUALIZADO, atualizar);
    window.addEventListener('storage', atualizar);
    const timer = window.setInterval(atualizar, 60 * 1000);
    return () => {
      window.removeEventListener(EVENTO_AUTH_ATUALIZADO, atualizar);
      window.removeEventListener('storage', atualizar);
      window.clearInterval(timer);
    };
  }, []);

  // Sem sessão (ou sem permissão) nenhum portal fica aberto
  useEffect(() => {
    if (ehPortal(telaAtiva) && !podeAcessar(sessao, telaAtiva)) {
      setTelaAtiva('HOME');
    }
  }, [sessao, telaAtiva]);

  // Cadastros provisórios (Portal VIP), lidos do armazenamento
  const [cadastrosProvisorios, setCadastrosProvisorios] = useState<CadastroProvisorio[]>(() => carregarCadastrosProvisorios());
  useEffect(() => {
    const h = () => setCadastrosProvisorios(carregarCadastrosProvisorios());
    window.addEventListener(EVENTO_CADASTROS_ATUALIZADOS, h);
    return () => window.removeEventListener(EVENTO_CADASTROS_ATUALIZADOS, h);
  }, []);
  const [cadastroVipAdminId, setCadastroVipAdminId] = useState<string>('');

  const handleLoginSuccess = (destino: DestinoAcesso) => {
    const s = obterSessao();
    setSessao(s);
    const alvo = destinoPendente && podeAcessar(s, destinoPendente) ? destinoPendente : destino;
    setDestinoPendente(null);
    setTelaAtiva(podeAcessar(s, alvo) ? alvo : 'HOME');
  };

  const handleVoltarHome = () => {
    setTelaAtiva('HOME');
  };

  // Sair/voltar de qualquer portal encerra a sessão
  const handleSair = useCallback(() => {
    encerrarSessao();
    setSessao(null);
    setTelaAtiva('HOME');
  }, []);

  // Já logado: volta direto ao portal do usuário; senão abre o login
  const abrirLogin = () => {
    const s = obterSessao();
    if (s) {
      setSessao(s);
      setTelaAtiva(s.perfil);
      return;
    }
    setIsLoginOpen(true);
  };

  // Navegação direta da Landing Page: portal só com sessão e perfil compatível
  const handleNavigateDirect = (destino: string) => {
    if (ehPortal(destino)) {
      if (podeAcessar(sessao, destino)) {
        setTelaAtiva(destino);
      } else {
        setDestinoPendente(destino);
        setIsLoginOpen(true);
      }
      return;
    }
    setTelaAtiva(destino as PaginaInstitucional);
  };

  const autorizado = (d: DestinoAcesso) => podeAcessar(sessao, d);
  const ehAdmin = sessao?.perfil === 'ADMIN';
  // Admin "visualizando como" volta ao painel; os demais perfis saem do sistema
  const sairDoPortal = ehAdmin ? () => setTelaAtiva('ADMIN') : handleSair;

  // Cadastro do Portal VIP: o vínculo da sessão; o ADMIN pode escolher qual visualizar
  const cadastroVipId = ehAdmin ? cadastroVipAdminId : (sessao?.vinculo_id || '');
  const cadastroVip = cadastrosProvisorios.find(c => c.id === cadastroVipId);

  // Renderizador principal com LoginModal sempre disponível em qualquer tela
  // Logado na nuvem e os dados ainda chegando: espera antes de abrir qualquer tela
  if (carregandoNuvem) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-4 bg-[linear-gradient(160deg,#042013_0%,#0b3d24_100%)] text-white px-6 text-center" role="status">
        <img src="/favicon-192.png" alt="" className="w-16 h-16 animate-pulse" />
        <div>
          <div className="text-lg font-extrabold">Grupo ENO</div>
          <div className="mt-1 text-sm text-white/75">Carregando seus dados…</div>
        </div>
      </div>
    );
  }

  return (
    <>
      <Suspense
        fallback={
          <div className="min-h-dvh flex items-center justify-center bg-[linear-gradient(160deg,#042013_0%,#0b3d24_100%)] text-white/80 text-sm" role="status">
            Abrindo…
          </div>
        }
      >
      {telaAtiva === 'PROPOSITO' && (
        <PaginaPropósito onVoltar={handleVoltarHome} onNavigatePortal={abrirLogin} onNavigate={setTelaAtiva} />
      )}
      {telaAtiva === 'NEGOCIOS' && (
        <PaginaNegocios onVoltar={handleVoltarHome} onNavigatePortal={abrirLogin} onNavigate={setTelaAtiva} />
      )}
      {telaAtiva === 'FORNECEDORES' && (
        <PaginaFornecedores onVoltar={handleVoltarHome} onNavigatePortal={abrirLogin} onNavigate={setTelaAtiva} />
      )}
      {telaAtiva === 'TRABALHE' && (
        <PaginaTrabalhe onVoltar={handleVoltarHome} onNavigatePortal={abrirLogin} onNavigate={setTelaAtiva} />
      )}
      {telaAtiva === 'SUSTENTABILIDADE' && (
        <PaginaSustentabilidade onVoltar={handleVoltarHome} onNavigatePortal={abrirLogin} onNavigate={setTelaAtiva} />
      )}
      {telaAtiva === 'CONTATO' && (
        <PaginaContato onVoltar={handleVoltarHome} onNavigatePortal={abrirLogin} onNavigate={setTelaAtiva} />
      )}

      {/* 1. Portal dos Agricultores (Fornecedores de Mandioca) */}
      {telaAtiva === 'AGRICULTOR' && autorizado('AGRICULTOR') && (
        <PortalAgricultor
          onVoltar={sairDoPortal}
          agricultorId={sessao?.perfil === 'AGRICULTOR' ? sessao.vinculo_id : undefined}
          permitirSelecaoAdmin={ehAdmin}
        />
      )}

      {/* 2. Portal do RCA (Representante Comercial Autônomo) */}
      {telaAtiva === 'RCA' && autorizado('RCA') && (
        <PortalRCA
          onVoltar={sairDoPortal}
          rcaId={sessao?.perfil === 'RCA' ? sessao.vinculo_id : undefined}
          permitirSelecaoAdmin={ehAdmin}
        />
      )}

      {/* 2b. Portal do Cliente (pedidos e histórico do próprio cliente) */}
      {telaAtiva === 'CLIENTE' && autorizado('CLIENTE') && (
        <PortalCliente
          onVoltar={sairDoPortal}
          clienteId={sessao?.perfil === 'CLIENTE' ? sessao.vinculo_id : undefined}
          permitirSelecaoAdmin={ehAdmin}
        />
      )}

      {/* 3. Portal do Cadastro Provisório (Portfólio / VIP) */}
      {telaAtiva === 'PROVISORIO' && autorizado('PROVISORIO') && (
        <div className="min-h-screen bg-[#02130b] text-white flex flex-col">
          {ehAdmin && (
            <div className="bg-amber-500/10 border-b border-amber-400/40 px-4 py-2 flex flex-wrap items-center gap-3 text-xs">
              <span className="font-bold text-amber-200">Administrador · visualizar cadastro:</span>
              <select
                value={cadastroVipId}
                onChange={e => setCadastroVipAdminId(e.target.value)}
                className="bg-[#041d13] border border-amber-400/40 text-amber-100 rounded-lg px-2 py-1 font-bold"
              >
                <option value="">Escolha um cadastro provisório</option>
                {cadastrosProvisorios.map(c => (
                  <option key={c.id} value={c.id}>{c.nome_convidado} · {c.empresa_solicitante}</option>
                ))}
              </select>
            </div>
          )}
          {cadastroVip ? (
            <React.Fragment key={cadastroVip.id}>
              <PortalConvidadoExclusivo
                cadastro={cadastroVip}
                onVoltar={handleSair}
                onNovoPedidoRealizado={() => setCadastrosProvisorios(carregarCadastrosProvisorios())}
              />
            </React.Fragment>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 p-6 text-center">
              <h2 className="text-xl font-black text-white">Usuário sem cadastro provisório vinculado</h2>
              <p className="text-sm text-emerald-200/80 max-w-md">
                {ehAdmin
                  ? 'Selecione um cadastro provisório acima para visualizar o portal.'
                  : 'Peça ao administrador para vincular seu usuário a um cadastro provisório em "Usuários e Acessos".'}
              </p>
              <button
                onClick={handleSair}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-bold text-white cursor-pointer"
              >
                Sair
              </button>
            </div>
          )}
        </div>
      )}

      {/* 4. Cadastro Produção (Página dedicada para a equipe da fábrica) */}
      {telaAtiva === 'PRODUCAO' && autorizado('PRODUCAO') && (
        <PortalProducao onVoltar={sairDoPortal} conta={sessao?.nome} ehAdmin={ehAdmin} />
      )}

      {/* 5. Cadastro Controle do Sítio (Mandiocultura & Talhões) */}
      {telaAtiva === 'SITIO' && autorizado('SITIO') && <PortalControleSitio onVoltar={handleSair} />}

      {/* 6. Painel Geral Administrativo (Visão Geral, Pedidos, Produtos, Financeiro, etc.) */}
      {telaAtiva === 'ADMIN' && autorizado('ADMIN') && (
        <AdminDashboard onLogout={handleSair} onAbrirPortal={destino => setTelaAtiva(destino)} />
      )}

      {/* TELA INICIAL (Landing Page Corporativa) */}
      {(telaAtiva === 'HOME' || (ehPortal(telaAtiva) && !autorizado(telaAtiva))) && (
        <LandingPage
          onOpenPortal={abrirLogin}
          onNavigateDirect={handleNavigateDirect}
        />
      )}
      </Suspense>

      {/* Modal de Autenticação (Globalmente Disponível em Todas as Páginas) */}
      <LoginModal
        isOpen={isLoginOpen}
        onClose={() => {
          setIsLoginOpen(false);
          setDestinoPendente(null);
        }}
        onLoginSuccess={handleLoginSuccess}
      />
    </>
  );
}
