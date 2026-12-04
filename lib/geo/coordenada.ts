// Latitude/longitude digitadas no cadastro do talhão (04/12/2026).
// O campo usava o mesmo componente dos valores em reais: não aceitava o sinal de menos e tratava o ponto como milhar,
// então "-13.8283" virava "138.283". No Brasil latitude é quase sempre e longitude é sempre negativa: ninguém
// conseguia cadastrar o GPS, e editar um talhão importado com GPS gravava a coordenada sem o sinal.

export type Eixo = "lat" | "lng";

// Limites do território brasileiro (com folga): pega coordenada sem o sinal ou com eixos trocados.
const LIMITES: Record<Eixo, { min: number; max: number; nome: string }> = {
  lat: { min: -34, max: 6, nome: "Latitude" },
  lng: { min: -75, max: -28, nome: "Longitude" },
};

/** Aceita "-13.8283", "-13,8283" e "−13.8283" (sinal tipográfico). Vazio → null. */
export function lerCoordenada(texto: string | null | undefined, eixo: Eixo): { valor: number | null; erro?: string } {
  const t = String(texto ?? "").trim().replace(/[−–—]/g, "-").replace(/\s+/g, "");
  if (!t) return { valor: null };
  const lim = LIMITES[eixo];
  if (!/^[-+]?\d+([.,]\d+)?$/.test(t)) return { valor: null, erro: `${lim.nome} inválida: "${texto}". Use graus decimais, ex.: ${eixo === "lat" ? "-13.8283" : "-56.0801"}.` };
  const valor = Number(t.replace(",", "."));
  if (valor < lim.min || valor > lim.max) {
    const semSinal = valor > 0 && -valor >= lim.min && -valor <= lim.max;
    return { valor: null, erro: semSinal
      ? `${lim.nome} ${t} está fora do Brasil. Faltou o sinal de menos? (-${t})`
      : `${lim.nome} ${t} está fora do Brasil (de ${lim.min} a ${lim.max}).` };
  }
  return { valor };
}

/** "-13.8283, -56.0801" colado de um mapa → as duas coordenadas. Vírgula decimal sozinha ("-13,8283") não é par. */
export function separarParColado(texto: string): { lat: string; lng: string } | null {
  const m = String(texto).trim().match(/^([-+−]?\d+(?:[.,]\d+)?)\s*(?:;|,\s+|\s+)\s*([-+−]?\d+(?:[.,]\d+)?)$/);
  return m ? { lat: m[1], lng: m[2] } : null;
}
