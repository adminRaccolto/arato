"use client";
// Filtro de seleção múltipla que fica salvo no navegador ao sair e voltar para a tela (pedido do dono, 12/12/2026:
// o filtro de produtor do Contas a Pagar/Receber sumia ao recarregar). Guardado por tela e por cliente (conta), porque
// os nomes de produtor de um cliente não valem no outro.
import { useCallback, useEffect, useState } from "react";

type Armazem = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function chaveFiltroSalvo(tela: string, filtro: string, cliente: string): string {
  return `arato:filtro:${tela}:${filtro}:${cliente}`;
}

export function lerFiltroSalvo(armazem: Armazem | null | undefined, chave: string): Set<string> {
  try {
    const bruto = armazem?.getItem(chave);
    const lista = bruto ? JSON.parse(bruto) : [];
    return new Set(Array.isArray(lista) ? lista.filter((v): v is string => typeof v === "string" && v !== "") : []);
  } catch {
    return new Set();
  }
}

export function gravarFiltroSalvo(armazem: Armazem | null | undefined, chave: string, valores: Set<string>): void {
  try {
    if (!armazem) return;
    if (valores.size === 0) armazem.removeItem(chave);
    else armazem.setItem(chave, JSON.stringify([...valores].sort()));
  } catch { /* navegador sem armazenamento (modo privado cheio): o filtro só não fica salvo */ }
}

function armazemDoNavegador(): Armazem | null {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
}

/** Set de valores marcados que sobrevive a sair e voltar para a tela. `cliente` nulo = ainda carregando (não lê nem grava). */
export function useFiltroSalvo(tela: string, filtro: string, cliente: string | null | undefined): [Set<string>, (novo: Set<string>) => void] {
  const [valores, setValores] = useState<Set<string>>(() => new Set());
  const chave = cliente ? chaveFiltroSalvo(tela, filtro, cliente) : null;

  useEffect(() => {
    if (!chave) return;
    let vivo = true;
    queueMicrotask(() => { if (vivo) setValores(lerFiltroSalvo(armazemDoNavegador(), chave)); });
    return () => { vivo = false; };
  }, [chave]);

  const alterar = useCallback((novo: Set<string>) => {
    setValores(novo);
    if (chave) gravarFiltroSalvo(armazemDoNavegador(), chave, novo);
  }, [chave]);

  return [valores, alterar];
}
