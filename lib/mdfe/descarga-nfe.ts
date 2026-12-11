// Município de descarga de uma NF-e transportada sem CT-e (MDF-e de carga própria): onde a carga é entregue.
// Ordem: local de entrega da nota (<entrega>), senão o endereço do destinatário (<enderDest>).

export interface MunicipioNfe { ibge: string; nome: string; uf: string }

function tag(bloco: string, nome: string): string {
  return bloco.match(new RegExp(`<${nome}>([^<]*)</${nome}>`))?.[1]?.trim() ?? "";
}

function municipioDoBloco(xml: string, bloco: string): MunicipioNfe | null {
  const trecho = xml.match(new RegExp(`<${bloco}>([\\s\\S]*?)</${bloco}>`))?.[1];
  if (!trecho) return null;
  const ibge = tag(trecho, "cMun").replace(/\D/g, "");
  if (ibge.length !== 7) return null;
  return { ibge, nome: tag(trecho, "xMun"), uf: tag(trecho, "UF") };
}

export function municipioDescargaDoXmlNfe(xml: string | null | undefined): MunicipioNfe | null {
  if (!xml) return null;
  return municipioDoBloco(xml, "entrega") ?? municipioDoBloco(xml, "enderDest");
}
