# Produto — oportunidades, comparativo, módulos e automações planejadas

> Movido do CLAUDE.md em 06/12/2026. O CLAUDE.md aponta para cá; abra quando a tarefa tocar este assunto.

> A tabela de módulos (§6) e a lista de automações (§8) são o retrato de abril/2026; o estado real está no código e em `app/atualizacoes/page.tsx`.

## 3. O QUE O ERP DE REFERÊNCIA FAZ MAL — NOSSAS OPORTUNIDADES

1. **100% manual** — cada NF-e, cada lançamento, cada relatório exige ação
   explícita. Zero automação proativa.

2. **Desktop/local** — não acessa de lugar nenhum além do PC instalado.
   Sem mobile, sem acesso remoto nativo.

3. **Interface datada** — ribbon Office 2010, grids pesados DevExpress,
   sem responsividade, sem UX moderna.

4. **Sem inteligência de mercado** — não puxa preços CBOT/B3, câmbio,
   clima automaticamente.

5. **Sem alertas proativos** — o usuário precisa ir checar; o sistema
   não avisa sobre nada.

6. **Sem análise preditiva** — tem pivot table, mas sem sugestões
   inteligentes ("seu custo por hectare tende a ser X").

7. **Multi-tenant inexistente** — a versão rede é para LAN local,
   não para múltiplos clientes em nuvem.

8. **Atualização complexa** — atualizador próprio em Java, exige
   instalação em cada máquina.

---

## 4. O RACTECH — NOSSA RESPOSTA

### Nome e identidade
- **Produto:** RacTech
- **Tagline:** "Menos cliques, mais campo"
- **Posicionamento:** o ERP agrícola que trabalha por você

### Filosofia central — NUNCA ABRIR MÃO
> Toda funcionalidade deve ser pensada com a pergunta:
> **"O sistema pode fazer isso automaticamente?"**
> Se sim → automatizar. Se precisar do usuário → 1 clique, nunca mais.

### Comparativo direto vs ERP de referência

| Situação | ERP de referência | RacTech |
|---|---|---|
| Venda de grão | Usuário emite NF-e manualmente | NF-e gerada e transmitida ao confirmar contrato |
| Vencimento de conta | Usuário verifica manualmente | Alerta 7, 3 e 1 dia antes |
| Preço de commodities | Usuário busca fora do sistema | Integrado, atualizado às 7h |
| Extrato bancário | Lançamento manual linha a linha | Importa OFX e concilia automaticamente |
| Nova safra | Usuário lança cada operação | Sistema gera cronograma completo |
| Certificado A1 | Usuário descobre quando vence | Alerta 30, 15, 7 e 1 dia antes |
| Relatório mensal | Gerado manualmente | Enviado por e-mail toda segunda |
| Acesso | Só no PC instalado | Web — qualquer lugar, qualquer device |

---

## 6. MÓDULOS DO SISTEMA

### Fase 1 — Foco atual

| Módulo | Arquivo | Status |
|---|---|---|
| Dashboard com automações | `app/page.tsx` | ✅ Pronto |
| Propriedades e Talhões | `app/propriedades/page.tsx` | ✅ Pronto |
| Lavoura — Safras | `app/lavoura/page.tsx` | ✅ Pronto |
| Fiscal / NF-e | `app/fiscal/page.tsx` | ✅ Pronto |

### Fase 2

| Módulo | Arquivo | Status |
|---|---|---|
| Fluxo de Caixa | `app/financeiro/page.tsx` | ✅ Pronto |
| Contas a Receber | `app/financeiro/receber/page.tsx` | ✅ Pronto |
| Contas a Pagar | `app/financeiro/pagar/page.tsx` | ✅ Pronto |
| Contratos Financeiros | `app/financeiro/contratos/page.tsx` | ✅ Pronto |
| Comercialização de Grãos | `app/contratos/page.tsx` | ✅ Pronto |
| Lavoura — Plantio | `app/lavoura/plantio/page.tsx` | ✅ Pronto |
| Lavoura — Pulverização | `app/lavoura/pulverizacao/page.tsx` | ✅ Pronto |
| Lavoura — Colheita Própria | `app/lavoura/colheita/page.tsx` | ✅ Pronto |
| Estoque | `app/estoque/page.tsx` | ✅ Pronto |
| Análise de Sensibilidade | inclusa em `app/relatorios/page.tsx` | ✅ Pronto |
| Relatórios + Fluxo de Caixa | `app/relatorios/page.tsx` | ✅ Pronto |
| Configurações | `app/configuracoes/page.tsx` | ✅ Pronto |
| Cadastros (11 abas) | `app/cadastros/page.tsx` | ✅ Pronto |
| Pedidos de Compra | `app/compras/page.tsx` | ✅ Pronto |
| Regras de Rateio | `app/configuracoes/rateio/page.tsx` | ✅ Pronto |
| Rel. Aplicações por Ciclo | `app/lavoura/relatorios/aplicacoes/page.tsx` | ✅ Pronto |

---

## 8. AUTOMAÇÕES DO SISTEMA

1. **NF-e automática** — contrato confirmado → NF-e gerada, assinada,
   transmitida SEFAZ, XML baixado, DANFE gerado, receita lançada
2. **Conciliação bancária** — cron 8h, importa OFX, concilia CP/CR
3. **Cronograma de lavoura** — ao cadastrar safra, gera operações com datas
4. **Alertas vencimento** — cron 7h, notifica 7/3/1 dia antes
5. **Preços de mercado** — cron 7h, atualiza CBOT/B3/câmbio
6. **Relatório semanal** — cron segunda 7h, envia PDF por e-mail
7. **Alerta certificado A1** — avisa 30/15/7/1 dias antes do vencimento
8. **Download XML SEFAZ** — após autorização, baixa e arquiva automaticamente
9. **Alerta climático** — integra API météo, alerta janelas de plantio
10. **Backup automático** — exporta dados críticos diariamente
