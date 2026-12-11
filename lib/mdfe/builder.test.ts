import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMDFe, type MDFeInput } from "./builder";

function entrada(): MDFeInput {
  return {
    emitente: {
      cpf_cnpj: "12345678000195", razao_social: "Transportadora de teste", ie: "123456789",
      logradouro: "Rua Teste", numero: "1", bairro: "Centro", municipio_ibge: "5103403",
      municipio_nome: "Cuiaba", uf: "MT", cep: "78000000", tpEmit: "1",
      ambiente: "homologacao", serie: "1", numero_mdfe: 1,
    },
    uf_ini: "MT", municipio_ini_ibge: "5103403", municipio_ini_nome: "Cuiaba", uf_fim: "MT",
    municipios_descarga: [{ municipio_ibge: "5103403", municipio_nome: "Cuiaba", cte_chaves: ["1".repeat(44)], nfe_chaves: [] }],
    veiculo: { placa: "ABC1D23", tara_kg: 5000 }, condutores: [{ nome: "Motorista", cpf: "12345678909" }],
    peso_bruto_kg: 200, valor_carga: 1000,
    produto_predominante: { descricao: "Soja & milho <grãos>", tipo_carga: "01", ncm: "12019000", cep_carregamento: "78000000", cep_descarregamento: "78450000" },
  };
}

test("produto e lotação aparecem na ordem do leiaute, com texto escapado", () => {
  const { xml } = buildMDFe(entrada());
  assert.match(xml, /<\/seg><prodPred><tpCarga>01<\/tpCarga><xProd>Soja &amp; milho &lt;graos&gt;<\/xProd><NCM>12019000<\/NCM>/);
  assert.match(xml, /<infLotacao><infLocalCarrega><CEP>78000000<\/CEP><\/infLocalCarrega><infLocalDescarrega><CEP>78450000<\/CEP><\/infLocalDescarrega><\/infLotacao><\/prodPred><tot>/);
});

test("bloqueia produto ausente para prestador e carga própria com tpTransp", () => {
  const input = entrada();
  delete input.produto_predominante;
  assert.throws(() => buildMDFe(input), /produto predominante/);
  input.emitente.tpEmit = "2";
  assert.doesNotThrow(() => buildMDFe(input));
  input.emitente.tpTransp = "1";
  assert.throws(() => buildMDFe(input), /produto predominante/);
});

test("um documento exige locais; vários permitem omitir lotação e NCM", () => {
  const input = entrada();
  input.produto_predominante!.cep_carregamento = "";
  input.produto_predominante!.cep_descarregamento = "";
  input.produto_predominante!.ncm = "";
  assert.throws(() => buildMDFe(input), /CEPs reais/);
  input.municipios_descarga[0].cte_chaves.push("2".repeat(44));
  const { xml } = buildMDFe(input);
  assert.match(xml, /<prodPred>/);
  assert.doesNotMatch(xml, /<infLotacao>|<NCM>/);
});

test("rejeita tipo, NCM, descrição e CEPs inválidos antes da transmissão", () => {
  for (const [campo, valor] of [["tipo_carga", "99"], ["ncm", "123"], ["descricao", " "], ["cep_carregamento", "123"]] as const) {
    const input = entrada();
    input.produto_predominante![campo] = valor;
    assert.throws(() => buildMDFe(input));
  }
});

test("infPag (carga lotação, rejeição 302) entra em infANTT depois de infCIOT e infContratante", () => {
  const e = entrada();
  e.emitente.rntrc = "47964242";
  e.ciot = { codigo: "123456789012", cpf_cnpj: "12345678000195" };
  e.contratante_cnpj_cpf = "17679842949";
  e.pagamento = { nome: "Transportadora de teste", doc: "12345678000195", valor: 3479.7, aVista: true, pix: "12345678000195" };
  const { xml } = buildMDFe(e);
  assert.match(xml, /<infANTT><RNTRC>47964242<\/RNTRC><infCIOT>.*<\/infCIOT><infContratante><CPF>17679842949<\/CPF><\/infContratante><infPag><xNome>Transportadora de teste<\/xNome><CNPJ>12345678000195<\/CNPJ><Comp><tpComp>04<\/tpComp><vComp>3479\.70<\/vComp><\/Comp><vContrato>3479\.70<\/vContrato><indPag>0<\/indPag><infBanc><PIX>12345678000195<\/PIX><\/infBanc><\/infPag><\/infANTT>/);
});

test("conjunto: cavalo 03 + carretas em veicReboque, na ordem e depois do veicTracao", () => {
  const input = entrada();
  input.veiculo = { placa: "QBA1A11", tara_kg: 9000, uf: "MT", tpRod: "03", tpCar: "00" };
  input.reboques = [
    { placa: "QCA-1C11", tara_kg: 7000, cap_kg: 30000, tpCar: "03", uf: "MT" },
    { placa: "QCA2C22", renavam: "123.456", tara_kg: 6000, cap_kg: 25000, tpCar: "03" },
  ];
  const { xml } = buildMDFe(input);
  assert.match(xml, /<tpRod>03<\/tpRod><tpCar>00<\/tpCar><UF>MT<\/UF><\/veicTracao><veicReboque><placa>QCA1C11<\/placa><tara>7000<\/tara><capKG>30000<\/capKG><tpCar>03<\/tpCar><UF>MT<\/UF><\/veicReboque><veicReboque><placa>QCA2C22<\/placa><RENAVAM>123456<\/RENAVAM><tara>6000<\/tara><capKG>25000<\/capKG><tpCar>03<\/tpCar><\/veicReboque><\/rodo>/);
});

test("sem conjunto: nenhum veicReboque", () => {
  assert.doesNotMatch(buildMDFe(entrada()).xml, /veicReboque/);
});

test("produtor pessoa física (carga própria): emitente com CPF e IE, chave com o CPF e só NF-e", () => {
  const input = entrada();
  input.emitente = { ...input.emitente, cpf_cnpj: "52998224725", razao_social: "Produtor de teste", ie: "132725134", tpEmit: "2" };
  input.municipios_descarga = [{ municipio_ibge: "5107925", municipio_nome: "Sorriso", cte_chaves: [], nfe_chaves: ["5".repeat(44)] }];
  const { xml, chave } = buildMDFe(input);
  assert.match(xml, /<emit><CPF>52998224725<\/CPF><IE>132725134<\/IE>/);
  assert.match(xml, /<tpEmit>2<\/tpEmit>/);
  assert.equal(chave.slice(6, 20), "00052998224725");
  assert.match(xml, /<infMunDescarga><cMunDescarga>5107925<\/cMunDescarga><xMunDescarga>Sorriso<\/xMunDescarga><infNFe><chNFe>5{44}<\/chNFe>/);
  assert.doesNotMatch(xml, /<infResp>|<RNTRC>/);
});
