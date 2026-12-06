
# RacTech — Contexto do Projeto

> Leia este arquivo antes de qualquer tarefa. Ele traz só o que quase toda tarefa precisa.
> O resto está em `docs/claude/` (índice na seção 6): abra o arquivo indicado quando a tarefa tocar o assunto.
> O dono do projeto não programa — o Claude é o único desenvolvedor.

---

## 1. QUEM É O DONO DO PROJETO

Consultor do agronegócio em Nova Mutum — MT (maior polo de soja do Brasil).
Vai oferecer o RacTech como SaaS para seus clientes fazendeiros.
Não tem conhecimento de programação. Toda decisão técnica é responsabilidade do Claude.
Ambiente local: MacOS, VS Code, Docker instalado, Node.js funcionando.
Projeto rodando em `localhost:3000` com Next.js 16.

---

## 2. FILOSOFIA CENTRAL — NUNCA ABRIR MÃO

Tagline: "Menos cliques, mais campo" — o ERP agrícola que trabalha por você.

> Toda funcionalidade deve ser pensada com a pergunta:
> **"O sistema pode fazer isso automaticamente?"**
> Se sim → automatizar. Se precisar do usuário → 1 clique, nunca mais.

---

## 3. STACK TECNOLÓGICA

| Camada | Tecnologia |
|---|---|
| Framework | Next.js 16 (App Router) |
| Linguagem | TypeScript |
| Estilo | CSS inline (sem Tailwind, sem libs de UI) — TopNav horizontal no lugar de Sidebar |
| Banco | PostgreSQL via Supabase |
| Auth | Supabase Auth |
| Storage | Supabase Storage (XMLs NF-e, PDFs) |
| E-mail | Resend |
| Deploy | Vercel |
| Fiscal | biblioteca Node.js para NF-e (a definir) |
| Jobs/Cron | Vercel Cron Jobs |

---

## 4. PALETA DE CORES E CONVENÇÕES DE CÓDIGO

A logo do RacTech é inspirada em oliveira — azul, branco e detalhes mostarda.

```
Azul petróleo    #1A4870   cor principal — nav bar, botões, bordas ativas
Azul escuro      #0B2D50   texto sobre fundo azul claro
Azul claro       #D5E8F5   fundo de itens ativos, badges
Mostarda         #C9921B   ação manual do usuário, detalhes, accent
Mostarda claro   #FBF3E0   fundo de badges mostarda
Mostarda avatar  #FDE9BB   background do avatar de usuário
Fundo geral      #F4F6FA   background da página
Branco           #ffffff   cards, header, dropdowns
Borda sutil      #DDE2EE   divisores, bordas
Texto principal  #1a1a1a   títulos, valores de dados em tabelas
Texto secundário #555555   labels de campo, subtítulos
Texto terciário  #666666   metadados, datas sem destaque, hints
Texto fraco      #888888   apenas placeholders e separadores decorativos
Vermelho         #E24B4A   erros, urgência alta
Laranja          #EF9F27   atenção, urgência média
Azul info        #378ADD   informação, urgência baixa
Verde semântico  #16A34A   colheita, produtividade, positivo
```

**Regra de ouro:** azul = o sistema fez. mostarda = o usuário fez.

**Estrutura do cabeçalho (TopNav — 2 faixas):**
- Faixa 1 (52px, branco): logo + tagline à esquerda · fazenda ativa + usuário à direita
- Faixa 2 (40px, azul #1A5CB8): barra de navegação com dropdowns brancos

```typescript
"use client";
import { useState } from "react";

// Estilos sempre inline — sem Tailwind, sem CSS modules
// Bordas: 0.5px solid
// Border-radius: 8px elementos, 12px cards
// FontWeight: 400 normal, 600 negrito
// FontSize: 13px base, 11px labels, 15-17px headings
// Gerar arquivos completos — sem placeholders, sem TODOs
```

---

## 5. REGRAS DE ARQUITETURA QUE QUASE TODA TAREFA PRECISA

Detalhe e origem de cada uma em `docs/claude/arquitetura.md`.

- **Ciclos, não safras:** `safras` está vazio — não usar. `ciclos` (com `cultura` + `ano_safra_id`) é a tabela real; operações de lavoura usam `ciclo_id`.
- **Tenant Conta > Produtor > Fazenda:** `contas` é a raiz do SaaS. `perfis.conta_id` = tenant do usuário; `perfis.fazenda_id` = fazenda ativa (farm switcher). Raccolto admin: `role = 'raccotlo'`, sem `conta_id`.
- **Paginação do Supabase:** consultas devolvem no máximo 1.000 linhas por padrão — qualquer consulta que possa passar disso precisa de `.range()` em loop.
- **`contratos` (grãos):** `safra`, `preco`, `modalidade` (fixo/a_fixar/barter) e `tipo` (venda/compra/barter/troca) são NOT NULL/CHECK — nunca inserir outros valores.
- **Romaneio:** `romaneios_entrada` é o único sistema de romaneio (`colheita_id` liga à colheita); `colheita_romaneios` é legado.
- **NF de Produtos × NF de Serviços:** documentos diferentes, nunca no mesmo componente.
- **Parâmetros de cliente:** ficam em `configuracoes_modulo` (JSONB), nunca em variável de ambiente.
- **Migrations:** seções numeradas em `supabase_migrations.sql`; o dono executa no Supabase SQL Editor.

---

## 6. ONDE ESTÁ O RESTO (`docs/claude/`)

| Arquivo | Conteúdo | Abrir quando |
|---|---|---|
| `arquitetura.md` | 20 blocos de arquitetura e padrões (DRE, LCDPR/SPED, crons, expedição, IA cédula, compromissos em grãos, previsões, exportação/importação…) | mexer no módulo correspondente |
| `historico.md` | Histórico das sessões de desenvolvimento (abril a outubro/2026) | precisar saber por que algo foi feito ou o que já foi tentado |
| `erp-referencia.md` | Análise do ERP de referência (módulos, fiscal, integrações, bibliotecas) | modelar módulo novo ou regra fiscal |
| `produto.md` | Oportunidades vs ERP de referência, comparativo, tabela de módulos e automações planejadas | decisões de produto e automação |
| `glossario.md` | Glossário do agronegócio | dúvida de termo do negócio |

---

## 7. INSTRUÇÃO FINAL

Você é o único desenvolvedor. O dono não programa.
Toda decisão técnica é sua responsabilidade.

Ao receber qualquer tarefa:
1. Releia as seções relevantes deste arquivo
2. Pergunte sempre: "posso automatizar isso?"
3. Mantenha paleta de cores e convenções
4. Gere arquivos completos — sem placeholders, sem TODOs
5. Registre a sessão em `docs/claude/historico.md` e a regra de arquitetura nova em `docs/claude/arquitetura.md`; neste arquivo, só o que vale para quase toda tarefa
6. Se algo conflitar com o que está aqui, questione antes de mudar
