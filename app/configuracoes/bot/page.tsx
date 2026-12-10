import { redirect } from "next/navigation";

// O Bot IA — WhatsApp é um só para todos os clientes: a tela mudou para a Gestão Arato.
export default function BotIaRedirect() {
  redirect("/admin/bot-whatsapp");
}
