// Saldo de amostras de um representante: quanto recebeu, quanto já deixou nos clientes e quanto ainda tem.
// Componente leve (sem dados do sistema): usado no formulário do link, no portal do representante e no admin.
import React from 'react';
import type { SaldoItemAmostra } from '../../data/amostrasData';

const n = (v: number) => v.toLocaleString('pt-BR');

export function SaldoAmostrasLista({ itens, className = '', soResumo = false }: { itens: SaldoItemAmostra[]; className?: string; /** Só os três números, sem a lista por produto. */ soResumo?: boolean }) {
  const enviado = itens.reduce((s, i) => s + i.enviado, 0);
  const usado = itens.reduce((s, i) => s + i.usado, 0);
  const tem = enviado - usado;

  return (
    <div className={className}>
      <div className="grid grid-cols-3 rounded-md overflow-hidden bg-eno-900 text-white">
        {[
          { rotulo: 'Recebeu', valor: enviado },
          { rotulo: 'Já usou', valor: usado },
          { rotulo: tem < 0 ? 'Usou a mais' : 'Tem agora', valor: Math.abs(tem), destaque: true },
        ].map((k, i) => (
          <div key={k.rotulo} className={`px-3 py-2.5 ${i > 0 ? 'border-l border-white/10' : ''}`}>
            <p className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-eno-100/70">{k.rotulo}</p>
            <p className={`text-[22px] font-extrabold tracking-tight tabular-nums leading-tight ${k.destaque ? (tem < 0 ? 'text-amber-300' : 'text-ouro-claro') : ''}`}>
              {n(k.valor)}
            </p>
          </div>
        ))}
      </div>

      {!soResumo && itens.length > 0 && (
        <ul className="mt-2 divide-y divide-linha">
          {itens.map(i => {
            const saldo = i.enviado - i.usado;
            const pct = i.enviado > 0 ? Math.min(100, Math.round((i.usado / i.enviado) * 100)) : i.usado > 0 ? 100 : 0;
            return (
              <li key={i.id} className="py-2">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[13px] font-semibold text-tinta leading-snug">{i.nome}</span>
                  <span className={`shrink-0 text-[13px] font-extrabold tabular-nums ${saldo < 0 ? 'text-st-aguardando' : saldo === 0 ? 'text-cinza' : 'text-eno-700'}`}>
                    {saldo < 0 ? `${n(-saldo)} a mais` : `tem ${n(saldo)}`}
                  </span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-papel-3 overflow-hidden">
                  <div className={`h-full rounded-full ${saldo < 0 ? 'bg-amber-500' : 'bg-eno-600'}`} style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-0.5 text-[11px] text-cinza tabular-nums">
                  recebeu {n(i.enviado)} · usou {n(i.usado)}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
