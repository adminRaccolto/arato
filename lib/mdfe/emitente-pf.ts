// MDF-e emitido pelo produtor pessoa física (carga própria): quem é o emitente e qual IE usar.
// Regras puras — a leitura do banco fica em lib/mdfe/index.ts.
import { cpfValido, cnpjValido } from "../antt/validacao";

/** CPF/CNPJ do emitente gravado na chave de acesso (posições 7–20). NF-e de produtor leva o CPF com três zeros na frente. */
export function documentoEmitenteDaChave(chave: string | null | undefined): string {
  const d = (chave ?? "").replace(/\D/g, "");
  if (d.length !== 44) return "";
  const doc14 = d.slice(6, 20);
  if (doc14.startsWith("000") && cpfValido(doc14.slice(3)) && !cnpjValido(doc14)) return doc14.slice(3);
  return cnpjValido(doc14) ? doc14 : "";
}

/** Emitente comum às NF-e do MDF-e, quando todas são do mesmo CPF/CNPJ; senão "". */
export function emitenteUnicoDasNfes(chaves: (string | null | undefined)[]): string {
  const docs = new Set(chaves.map(documentoEmitenteDaChave));
  if (docs.size !== 1) return "";
  return [...docs][0];
}

/** Produtor pessoa física só emite MDF-e como Carga Própria (tpEmit 2): transporta a própria produção com a NF-e dele. */
export function tpEmitDoEmitente(documento: string, cargaPropriaConfig: string | undefined): "1" | "2" {
  if (documento.replace(/\D/g, "").length === 11) return "2";
  return cargaPropriaConfig === "true" ? "2" : "1";
}

/** IE usada nas NF-e do MDF-e (gravada na emissão), quando todas trazem a mesma. */
export function ieUnicaDasNfes(ies: (string | null | undefined)[]): string {
  const validas = new Set(ies.map(i => (i ?? "").replace(/\D/g, "")).filter(Boolean));
  return validas.size === 1 ? [...validas][0] : "";
}
