import { fetchComTimeout } from "./http";
// Consulta de pagamentos já emitidos pela cobrança legada do Arato
// Docs: https://docs.asaas.com
// Env: ASAAS_API_KEY, ASAAS_ENV (sandbox | production)

const BASE_URL =
  process.env.ASAAS_ENV === "production"
    ? "https://api.asaas.com/v3"
    : "https://sandbox.asaas.com/api/v3";

function headers() {
  return {
    "Content-Type": "application/json",
    access_token: process.env.ASAAS_API_KEY ?? "",
  };
}

export class ErroAsaas extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; this.name = "ErroAsaas"; }
}
async function consultar<T>(path: string): Promise<T> {
  const res = await fetchComTimeout(`${BASE_URL}${path}`, {
    headers: headers(),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new ErroAsaas(res.status, `Asaas GET ${path} → ${res.status}: ${err}`);
  }
  return res.json() as Promise<T>;
}

// ── Tipos ──────────────────────────────────────────────────────────────────

export interface AsaasPayment {
  id: string;
  customer: string;
  billingType: "BOLETO" | "PIX" | "CREDIT_CARD" | "UNDEFINED";
  value: number;
  dueDate: string;
  status: "PENDING" | "RECEIVED" | "CONFIRMED" | "OVERDUE" | "REFUNDED" | "RECEIVED_IN_CASH" | "REFUND_REQUESTED" | "CHARGEBACK_REQUESTED" | "CHARGEBACK_DISPUTE" | "AWAITING_CHARGEBACK_REVERSAL" | "DUNNING_REQUESTED" | "DUNNING_RECEIVED" | "AWAITING_RISK_ANALYSIS";
  invoiceUrl?: string;
  bankSlipUrl?: string;
  pixQrCodeId?: string;
}

export async function buscarPagamento(paymentId: string): Promise<AsaasPayment> {
  return consultar<AsaasPayment>(`/payments/${encodeURIComponent(paymentId)}`);
}

export function statusAsaasParaLocal(status: AsaasPayment["status"]): "pago" | "pendente" | "vencido" | "cancelado" {
  if (["RECEIVED","CONFIRMED","RECEIVED_IN_CASH"].includes(status)) return "pago";
  if (["OVERDUE"].includes(status)) return "vencido";
  if (["REFUNDED","REFUND_REQUESTED","CHARGEBACK_REQUESTED"].includes(status)) return "cancelado";
  return "pendente";
}
