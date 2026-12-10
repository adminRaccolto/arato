import { test } from "node:test";
import assert from "node:assert/strict";
import { decidirEntregaPedido, nfsQueContamComoEntrega } from "./recalcular-entrega-pedido.ts";

const item = (id: string, quantidade: number, qtd_entregue = 0) =>
  ({ id, insumo_id: `ins-${id}`, quantidade, qtd_cancelada: 0, qtd_entregue, unidade: "kg" });

test("estorno da única NF do pedido: volta para Aprovado com entrega zerada (caso 04/12/2026)", () => {
  const r = decidirEntregaPedido({ itens: [item("a", 1000, 1000)], nfsVinculadas: [], nfItens: [], entregasManuais: [], perdeuNf: true });
  assert.ok(r);
  assert.equal(r.status, "aprovado");
  assert.equal(r.entregue.get("a"), 0);
});

test("pedido sem NF e sem aviso de NF retirada é manual: não é tocado", () => {
  const r = decidirEntregaPedido({ itens: [item("a", 1000, 400)], nfsVinculadas: [], nfItens: [], entregasManuais: [], perdeuNf: false });
  assert.equal(r, null);
});

test("saiu a última NF mas há entrega manual registrada: fica o que foi registrado à mão", () => {
  const r = decidirEntregaPedido({
    itens: [item("a", 1000, 1000), item("b", 50, 50)], nfsVinculadas: [], nfItens: [],
    entregasManuais: [{ item_id: "a", quantidade_entregue: 300 }, { item_id: "a", quantidade_entregue: 200 }], perdeuNf: true,
  });
  assert.ok(r);
  assert.equal(r.entregue.get("a"), 500);
  assert.equal(r.entregue.get("b"), 0);
  assert.equal(r.status, "parcialmente_entregue");
});

test("estorno de uma de duas NFs: a que ficou define a entrega", () => {
  const r = decidirEntregaPedido({
    itens: [item("a", 1000, 1000)],
    nfsVinculadas: [{ id: "nf2", status: "processada" }],
    nfItens: [{ insumo_id: "ins-a", pedido_item_id: "a", quantidade: 600, unidade: "kg" }],
    entregasManuais: [], perdeuNf: true,
  });
  assert.ok(r);
  assert.equal(r.entregue.get("a"), 600);
  assert.equal(r.status, "parcialmente_entregue");
});

test("NF estornada que continua ligada ao pedido (pendente) não conta como entrega", () => {
  const nfs = [{ id: "nf1", status: "pendente" }];
  assert.deepEqual(nfsQueContamComoEntrega(nfs), []);
  const r = decidirEntregaPedido({ itens: [item("a", 1000, 1000)], nfsVinculadas: nfs, nfItens: [], entregasManuais: [], perdeuNf: false });
  assert.ok(r);
  assert.equal(r.status, "aprovado");
  assert.equal(r.entregue.get("a"), 0);
});

test("NF aguardando confirmação na fazenda não conta como entrega", () => {
  assert.deepEqual(nfsQueContamComoEntrega([{ id: "x", status: "processada", entrega_status: "pendente" }, { id: "y", status: "processada", entrega_status: null }]), ["y"]);
});

test("todas as NFs processadas cobrindo o pedido: Entregue", () => {
  const r = decidirEntregaPedido({
    itens: [item("a", 1000)], nfsVinculadas: [{ id: "nf1", status: "processada" }],
    nfItens: [{ insumo_id: "ins-a", pedido_item_id: null, quantidade: 1000, unidade: "kg" }], entregasManuais: [], perdeuNf: false,
  });
  assert.equal(r?.status, "entregue");
});

test("NF estornada e religada ao pedido ainda pendente (caso 207556): entregas à mão continuam valendo", () => {
  const r = decidirEntregaPedido({
    itens: [item("a", 1000, 1000)], nfsVinculadas: [{ id: "nf1", status: "pendente" }], nfItens: [],
    entregasManuais: [{ item_id: "a", quantidade_entregue: 250 }], perdeuNf: false,
  });
  assert.ok(r);
  assert.equal(r.entregue.get("a"), 250);
  assert.equal(r.status, "parcialmente_entregue");
});
