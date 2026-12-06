# Sistema de referência — análise do ERP legado

> Movido do CLAUDE.md em 06/12/2026. O CLAUDE.md aponta para cá; abra quando a tarefa tocar este assunto.

## 2. O SISTEMA DE REFERÊNCIA — ERP DE REFERÊNCIA

### 2.1 O que é o ERP de referência

Sistema ERP agrícola desktop brasileiro, desenvolvido em **Delphi (Embarcadero XE2)**,
banco de dados **Firebird 2.5** (arquivo `.FDB`).
Distribuído como instalador Windows com múltiplos executáveis e DLLs.
É um sistema **local** — roda na máquina do cliente, não na nuvem.
Versão analisada: **versão analisada** (baseado nos informativos de versão).

O pacote completo foi entregue em um arquivo RAR de **260MB (272.552.665 bytes)**
contendo 5.747 arquivos identificados via leitura do binário do RAR
(sem descompactação — analisado diretamente pelo Claude).

### 2.2 Executáveis identificados — os módulos do sistema

| Executável | Função |
|---|---|
| `erp_gestao.exe` | ERP central — gestão geral, cadastros, financeiro |
| `erp_lavoura.exe` | Gestão de lavoura — safras, talhões, operações, colheita |
| `erp_pecuario.exe` | Gestão pecuária — rebanho, lotes, pesagens, reprodução |
| `erp_sementes.exe` | Gestão de sementes — UBS, beneficiamento, qualidade |
| `erp_cerealista.exe` | Trading de grãos — compra, venda, armazenagem, romaneio |
| `erp_rede.exe` | Versão em rede — acesso multi-estação local |
| `erp_rest.exe` | Servidor REST — já tinham API própria! |
| `erp_edi.exe` | Exportação EDI — integração com tradings |
| `ServicoEnvioAtualizacoes.exe` | Serviço de atualização automática |

**Conclusão crítica:** o ERP de referência já era modular. Cada executável é um módulo
independente. Nossa missão é unificar tudo em uma única aplicação web.

### 2.3 Arquitetura interna — pacotes BPL (Delphi)

O sistema usa arquitetura em camadas bem definida, revelada pelos nomes dos pacotes:

#### Camada de domínio
```
[pacote-dominio].bpl          tipos base (enums, constantes)
[pacote-dominio].bpl     interfaces do modelo agrícola
[pacote-dominio].bpl   interfaces do modelo geográfico
[pacote-dominio].bpl     interfaces visuais agrícolas
[pacote-dominio].bpl   interfaces visuais geográficas
```

#### Camada de regras de negócio
```
[pacote-dominio].bpl      regras agrícolas
[pacote-dominio].bpl    regras geográficas
[pacote-dominio].bpl        UI agrícola
[pacote-dominio].bpl      UI geográfica
```

#### Camada de banco de dados
```
[pacote-dominio].bpl     acesso a dados agrícolas
[pacote-dominio].bpl   acesso a dados geográficos
```

#### Pacotes funcionais (os módulos de negócio reais)
```
[pacote-base-agricola].bpl               base agrícola
[pacote-negocio].bpl                 ERP geral
[pacote-negocio].bpl              gestão
[pacote-negocio].bpl            contabilidade integrada
[pacote-negocio].bpl            pecuária
[pacote-negocio].bpl            sementes
[pacote-negocio].bpl            vínculos entre entidades
[pacote-negocio].bpl          nota fiscal
[pacote-negocio].bpl        itens de estoque
[pacote-negocio].bpl  contas a pagar e receber
[pacote-negocio].bpl              tabelas de conversão (De/Para)
[pacote-legado-base].bpl                       código legado módulo 1
[pacote-legado].bpl                  legado gestão
[pacote-legado].bpl                 legado lavoura
[pacote-legado].bpl                legado pecuária
[pacote-legado].bpl                legado sementes
```

**O que isso nos diz:**
- O módulo Geográfico é separado do Agrícola — talhões têm coordenadas GPS reais
- Existe "Vínculos" — entidades se relacionam de forma complexa (ex: talhão + safra + operação)
- Existe "De/Para" — conversão entre códigos, tabelas SEFAZ, tabelas externas
- Existe Contabilidade integrada — lançamentos contábeis automáticos das operações
- O módulo Pecuário é tão robusto quanto o Agrícola

### 2.4 Banco de dados — Firebird

- Engine: **Firebird 2.5.7**
- Arquivo banco demo: `STEN/AG2006PF.FDB`
- Ferramenta de administração: **IBExpert Personal** (inclusa no pacote)
- Acesso via: **FireDAC** (moderno) + **IBX** (legado)
- Drivers alternativos presentes: MySQL, PostgreSQL, MSSQL, Oracle, SQLite
- Porta padrão: 3050 (script de firewall incluso: `script_firewall_firebird.cmd`)

**Nossa decisão:** PostgreSQL via Supabase. A estrutura de tabelas será
construída inferindo da lógica de negócio do ERP de referência.

### 2.5 Módulo Fiscal — escopo completo identificado

Este é o ponto mais forte do ERP de referência. Suporta toda a cadeia fiscal brasileira.

#### Documentos eletrônicos com schemas XSD encontrados
```
NF-e   v3.10 e v4.00    Nota Fiscal Eletrônica
NFC-e  v4.00            Nota Fiscal ao Consumidor
NFSe   60+ provedores   Nota Fiscal de Serviços Eletrônica
CT-e   v2.00 e v3.00    Conhecimento de Transporte Eletrônico
MDF-e  v1.00 e v3.00    Manifesto de Documentos Fiscais
NF3e   v1.00            Nota Fiscal de Energia Elétrica
NFCom  v1.00            Nota Fiscal de Comunicação
BPe    v1.00            Bilhete de Passagem Eletrônico
GTVe   v3.00            Transporte de Valores
GNRE   v1.00 e v2.00    Guia Nacional de Recolhimento
GTIN                    Consulta produto por código de barras
```

#### Obrigações acessórias
```
eSocial  v2.04, v2.05, S-1.0   23 eventos trabalhistas rurais
Reinf    v1.01 até v1.05        retenções e contribuições previdenciárias
```

#### Provedores NFSe identificados (60+ municípios)
Abaco, Actcon, Adm, AEG, Agili, Asten, BHISS, Betha, CIGA, CTA, CTAConsult,
Centi, Citta, Conam, Coplan, DSF, DataSmart, DBSeller, DeISS, Desenvolve,
Digifred, EL, EloTech, Etherium, FGMaiss, FISSLex, Fiorilli, Fisco, Futurize,
GeisWeb, Giap, Ginfes, Giss, GovBR, GovDigital, Horus, IPM, ISSBarueri,
ISSCambe, ISSCuritiba, ISSDigital, ISSFortaleza, ISSGoiania, ISSIntel,
ISSJoinville, ISSLencois, ISSNatal, ISSNet, ISSPortoVelho, ISSRecife, ISSRio,
ISSSalvador, ISSSaoPaulo, ISSSJP, ISSVitoria, ISSe, Infisc, Lexsom, Link3,
MegaSoft, MetropolisWeb, Mitra, NEAInformatica, NFSeBrasil, NotaInteligente,
PadraoNacional, Prodata, Pronim, Publica, RLZ, SH3, Saatri, SafeWeb, SiapNet,
SiapSistemas, Siam, Siat, SigCorp, SigISS, Sigep, SilTecnologia, Simple,
SimplISS, Sintese, SisPMJP, SmarAPD, SoftPlan, SpeedGov, SSInformatica,
Sudoeste, SystemPro, TcheInfo, Tecnos, Thema, Tiplan, Tinus, Tributus,
VersaTecnologia, Virtual, WebFisco, WebISS, eGoverneISS, eReceita, fintelISS,
geNFe, iiBrasil

#### Relatórios fiscais encontrados (FastReport .fr3)
```
DANFe.fr3                                     DANFE padrão retrato
DANFePaisagem.fr3                             DANFE paisagem
DANFSe.fr3                                    DANFSE serviços
DACTE.fr3                                     DACTE transporte
DACTE_OS.fr3                                  DACTE Outros Serviços
DACTE_PAISAGEM.fr3                            DACTE paisagem
DACTE2Vias.fr3                                DACTE em 2 vias
DACTE2em1A4.fr3                               2 vias em 1 folha A4
DAMDFe.fr3                                    DAMDFe manifesto
DAMDFe_Retrato.fr3                            Retrato
DAMDFe_Paisagem.fr3                           Paisagem
EVENTOS.fr3                                   Relatório de eventos
EVENTOS_MDFE.fr3                              Eventos MDF-e
INUTILIZACAO.fr3                              Inutilização NF
INUTILIZACAONFCE.fr3                          Inutilização NFC-e
GNRE_GUIA.fr3                                 Guia GNRE
EventosNFCe.fr3                               Eventos NFC-e
DACTE_EVENTOS.fr3                             Eventos CT-e
DANFeNFCe5_00.fr3                             NFC-e v5
DANFE SIMPLIFICADO - ETIQUETA - NT2020.004    Etiqueta simplificada
```

#### Biblioteca fiscal usada
`biblioteca-fiscal.bpl` — integração com **ACBr** (Automação Comercial Brasil),
biblioteca open source mais usada no Brasil para emissão de documentos fiscais.

**Nossa decisão:** usar biblioteca Node.js equivalente ao ACBr para emissão
de NF-e via SEFAZ.

### 2.6 Integrações identificadas

#### Arquivos .ini de integração
```
Fiorilli.ini      NFSe — prefeituras Fiorilli
Equiplano.ini     NFSe — prefeituras Equiplano
SystemPro.ini     NFSe — prefeituras SystemPro
GovDigital.ini    NFSe — prefeituras GovDigital
Pronimv2.ini      NFSe — prefeituras Pronim v2
Centi.ini         NFSe — prefeituras Centi
Elotech.ini       NFSe — prefeituras Elotech
Balanca.Ini       INTEGRAÇÃO COM BALANÇA FÍSICA de pesagem de caminhões
Cidades.ini       tabela de municípios com códigos IBGE
```

**`Balanca.Ini` é crítico:** revela integração com balanças de pesagem de
caminhões (romaneio de grãos). Essencial para o módulo Cerealista.

#### DLLs de integração
```
inpout32.dll      porta paralela/serial (balanças antigas)
capicom.dll       certificado digital (assinatura NF-e)
fbclient.dll      cliente Firebird
AgExcel.dll       exportação Excel
DllInscE32.dll    consulta inscrição estadual
GDS32.DLL         BDE/Paradox legado
libxml2.dll       processamento XML (NF-e)
libxslt.dll       transformações XSLT (NF-e)
libxmlsec.dll     assinatura XML (NF-e)
libeay32.dll      OpenSSL criptografia
ssleay32.dll      OpenSSL SSL
midas.dll         DataSnap/MIDAS distribuição de dados
```

### 2.7 Arquivos de configuração e dados relevantes

```
CFOPsDevolucao.txt       tabela de CFOPs para devolução fiscal
TabServicos.txt          tabela de serviços para NFSe
printResumoDividas.xls   template Excel de resumo de dívidas
AnaliseSensibilidade.ini SIMULADOR FINANCEIRO — análise de sensibilidade!
Exportacoes.ini          configurações de exportação de dados
Propriedades.ini         configurações de propriedades rurais
DevExpress_PT_BR.ini     tradução PT-BR da biblioteca de UI
agrogestaonet.ini        configurações da versão em rede
IBConfig.ini             configurações do banco Firebird
```

**`AnaliseSensibilidade.ini`** — prova que o ERP de referência tem um simulador
financeiro de análise de sensibilidade de preços e custos. Funcionalidade
valiosa a replicar no RacTech como diferencial.

### 2.8 Logs de acesso reais encontrados

```
AgroGestao4.Acesso.2023.06.02.14.11.27.392.log
AgroGestao4.Acesso.2023.08.11.14.40.49.334.log
AgroGestao4.Acesso.2023.08.11.15.12.39.754.log
AgroGestao4.Acesso.2026.04.09.08.35.33.411.log  ← do dia da análise!
```

O log de **09/04/2026 às 08h35** é do próprio dia que analisamos o sistema.
O ERP de referência estava em uso ativo enquanto o pacote era extraído.
Sistema real, em produção, com usuários reais.

### 2.9 Sistema de atualização automática

```
atualizador/
├── atualizador.bat              script de atualização
├── atualizador.md5              verificação de integridade
├── atualizador.zip              pacote de atualização
├── atualizador-desktop.jar      interface gráfica do atualizador (Java!)
├── java/                        JRE 1.8 embutido (não exige Java instalado)
└── lib/
    ├── gson-2.2.4.jar           JSON
    ├── httpclient-4.3.4.jar     HTTP
    ├── httpmime-4.3.4.jar       upload multipart
    ├── jaybird-full-2.2.5.jar   driver JDBC Firebird
    ├── commons-io-2.4.jar       utilitários IO
    └── zip4j_1.3.2.jar          manipulação ZIP
```

O atualizador é em **Java** com JRE embutido. Mostra maturidade do produto —
preocupação com distribuição e atualização de campo.

### 2.10 Utilitários inclusos

```
Util/
├── IBExpert/                    ferramenta DBA Firebird (admin do banco)
│   ├── IBExpert.exe
│   ├── IBEUDB/                  banco embutido do IBExpert
│   └── Reports/                 relatórios de metadados do banco
├── Firebird-2.5.7.27050_0_x64.exe   instalador Firebird 64-bit
├── ibexpert_personal_15.06.2009.exe  versão antiga IBExpert
└── script_firewall_firebird.cmd      script firewall porta 3050
```

### 2.11 Biblioteca de UI — DevExpress (premium)

```
cxGridRS26.bpl              grid avançado (tipo Excel, editável)
cxTreeListRS26.bpl          tree list hierárquico
cxPivotGridRS26.bpl         PIVOT TABLE — análise multidimensional
cxSchedulerRS26.bpl         agenda e calendário
cxVerticalGridRS26.bpl      grid vertical (formulário)
dxRibbonRS26.bpl            interface ribbon (estilo Office)
dxSpreadSheetRS26.bpl       planilha embutida no sistema
dxSpreadSheetCoreRS26.bpl   core da planilha
dxBarRS26.bpl               barras de ferramentas
dxBarExtItemsRS26.bpl       itens extras de toolbar
dxPSCoreRS26.bpl            preview de impressão
dxPScxGridLnkRS26.bpl       impressão de grids
dxSkinsCoreRS26.bpl         temas visuais
dxGDIPlusRS26.bpl           renderização GDI+
```

**O pivot table (cxPivotGridRS26)** é especialmente relevante — significa
análise multidimensional real: cruzamento de safras × custos × produtividade × tempo.
O RacTech deve ter dashboard analítico equivalente.

### 2.12 Biblioteca de relatórios — FastReport

```
frx26.bpl      FastReport core
frxDB26.bpl    FastReport com banco de dados
frxIBX26.bpl   FastReport com IBX (Firebird direto)
frxTee26.bpl   FastReport com gráficos TeeChart
fqb26.bpl      FastReport Query Builder visual
fs26.bpl       FastScript (scripts em relatórios)
fsDB26.bpl     FastScript com banco
```

FastReport é equivalente ao Crystal Reports. Relatórios complexos com múltiplas
fontes de dados, gráficos integrados, exportação PDF/XLS/Word.

### 2.13 Informativos de versão — maturidade do produto

Encontrados centenas de arquivos HTML de versões:
```
Versao50200.html → Versao502140.html   série 5.02 (140+ updates)
Versao50210.html → Versao502119.html   série 5.021 (119+ updates)
Versao52200.html → Versao522202.html   série 5.22 (202+ updates)
```

Isso confirma produto **muito maduro**, com anos de desenvolvimento e
centenas de melhorias incrementais aplicadas a partir de feedback de campo.
As regras de negócio são profundas, testadas e validadas por usuários reais.
