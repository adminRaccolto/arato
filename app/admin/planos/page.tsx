export default function PlanosPage() {
  const destino = URL.parse(process.env.ARATO_ERP_PUBLIC_URL ?? "");
  const disponivel = destino?.protocol === "https:" && !destino.username && !destino.password
    && destino.hostname !== "app.raccolto.com.br" && !/^(mentora|mentorasys)(-|\.)/i.test(destino.hostname);

  return (
    <div data-arato-page-heading="true">
      <h1 data-arato-h1="true">Planos &amp; Preços</h1>
      {disponivel ? <a href={destino.href}>Abrir Gestão Arato</a> : <p>O painel comercial do Arato está em transição.</p>}
    </div>
  );
}
