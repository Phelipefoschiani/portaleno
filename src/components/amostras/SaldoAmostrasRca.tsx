// Portal do representante: quanto de amostra ele recebeu do escritório e quanto já deixou nos clientes.
// Lê pela função do banco "amostras_saldo" (só o saldo dele). Some quando não há nada enviado nem usado.
import React, { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { FUNCAO_SALDO_AMOSTRAS, SaldoItemAmostra } from '../../data/amostrasData';
import { Painel } from '../ui/Painel';
import { SaldoAmostrasLista } from './SaldoAmostrasLista';

export function SaldoAmostrasRca({ rcaId }: { rcaId: string }) {
  const [itens, setItens] = useState<SaldoItemAmostra[] | null>(null);

  useEffect(() => {
    let vivo = true;
    setItens(null);
    if (!supabase || !rcaId) return;
    supabase.rpc(FUNCAO_SALDO_AMOSTRAS, { p_rca_id: rcaId }).then(({ data, error }) => {
      if (!vivo || error || !Array.isArray(data)) return;
      setItens(
        data
          .filter((i: any) => i && i.id)
          .map((i: any) => ({ id: String(i.id), nome: String(i.nome || ''), enviado: Number(i.enviado) || 0, usado: Number(i.usado) || 0 }))
      );
    });
    return () => {
      vivo = false;
    };
  }, [rcaId]);

  if (!itens || itens.length === 0) return null;

  return (
    <Painel titulo="Minhas amostras" contexto="recebidas do escritório x deixadas nos clientes">
      <SaldoAmostrasLista itens={itens} />
      <a
        href="/amostras"
        target="_blank"
        rel="noreferrer"
        className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-bold text-eno-700 hover:underline"
      >
        <ExternalLink className="w-4 h-4" /> Registrar amostra deixada
      </a>
    </Painel>
  );
}
