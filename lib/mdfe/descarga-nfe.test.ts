import { test } from "node:test";
import assert from "node:assert/strict";
import { municipioDescargaDoXmlNfe } from "./descarga-nfe";

const dest = `<dest><CNPJ>11222333000181</CNPJ><xNome>ARMAZEM</xNome><enderDest><xLgr>ROD BR 163</xLgr><nro>SN</nro><xBairro>ZONA RURAL</xBairro><cMun>5107925</cMun><xMun>SORRISO</xMun><UF>MT</UF></enderDest><indIEDest>1</indIEDest></dest>`;
const entrega = `<entrega><CNPJ>11222333000181</CNPJ><xLgr>ROD MT 010</xLgr><nro>KM 5</nro><xBairro>ZONA RURAL</xBairro><cMun>5106224</cMun><xMun>NOVA MUTUM</xMun><UF>MT</UF></entrega>`;

test("descarga = local de entrega quando a NF-e tem <entrega>", () => {
  assert.deepEqual(municipioDescargaDoXmlNfe(`<NFe><infNFe>${dest}${entrega}</infNFe></NFe>`), { ibge: "5106224", nome: "NOVA MUTUM", uf: "MT" });
});

test("sem local de entrega: município do destinatário", () => {
  assert.deepEqual(municipioDescargaDoXmlNfe(`<NFe><infNFe>${dest}</infNFe></NFe>`), { ibge: "5107925", nome: "SORRISO", uf: "MT" });
});

test("XML sem destinatário ou vazio: sem município", () => {
  assert.equal(municipioDescargaDoXmlNfe("<NFe><infNFe></infNFe></NFe>"), null);
  assert.equal(municipioDescargaDoXmlNfe(null), null);
});
