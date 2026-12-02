# Planwise Media — Media Planning & Campaign Management (protótipo v0.1)

Protótipo funcional de uma plataforma que junta num só sítio o planeamento de meios digital,
o cálculo de métricas, a geração de namings e a exportação para Excel.

## Correr localmente

```bash
npm install
npm run dev            # http://localhost:5173
npm run build          # build de produção em dist/
npm run build:single   # um único ficheiro HTML em dist-single/ (demo partilhável)
npm run check          # testes do motor de cálculo, namings e exportação Excel
```

## Estrutura da aplicação

**Barra lateral**
- Seletor de cliente com pesquisa.
- Campanhas do cliente escolhido, com pesquisa e separadores Em curso / Planeadas / Terminadas / Todas. A lista carrega mais à medida que é pedida.
- Botão "+" para criar uma nova campanha para o cliente ativo.

**Nível cliente**
- *Dashboard do cliente*: KPIs e gráficos agregados sobre todas as campanhas do cliente, com filtros por ano, estado, tipo, meio, canal e plataforma.
- *Todas as campanhas*: tabela com pesquisa, ordenação, paginação, duplicar e eliminar.

**Construtor da campanha** (4 passos)
1. *Dados gerais*: cliente, marca, nome, código, datas, budget, objetivo, funil, temas, racional, URL de destino e notas (segmentações, audiências e canais escolhem-se dentro de cada meio). Ao lado fica o resumo do plano (investimento face ao budget, impressões, cliques, views, leads/conversões, mix Branding/Performance). Mostra o padrão do naming da campanha: os campos já definidos aparecem a negrito e os que cada inserção preenche aparecem como marcadores.
2. *Inserções / formatos*: tabela das inserções já adicionadas no topo, flowchart sob pedido e, por baixo, o formulário completo da inserção selecionada (estratégia, segmentação, criatividades, custos, métricas com Manual/Auto) e os namings gerados para essa inserção. Há também uma vista em grelha para edição rápida, sempre por meio: cada meio mostra só os seus campos e métricas, e as linhas de TV/Rádio planeadas por break ficam só de leitura (editam-se no planeador).
3. *Namings*: toda a estrutura Campaign › Ad Group › Ad em árvore ou tabela, com validação e exportação. Os namings não se editam à mão (ver abaixo).
4. *Resumo & exportação*: vista executiva, flowchart por meio (uma linha por meio, com investimento e % do total) e exportação Excel / JSON / ficheiros de troca.

Branding ou Performance escolhe-se em cada inserção; a campanha mostra o mix que resulta das suas inserções.

**Settings**: clientes (nome, código, setor, marcas), listas de referência, abreviaturas, regras de naming, fórmulas e benchmarks.

## Todos os meios

Cada inserção escolhe o meio (Digital, TV, Rádio, Imprensa, Exterior, Cinema). Ao mudar de meio, o formulário adapta-se:
- **TV**: compra por CPP. GRP = Investimento ÷ CPP; Frequência = GRP ÷ Reach %. Inclui programa/daypart e duração do spot.
- **Rádio, Imprensa, Exterior, Cinema**: compra por inserção. Investimento = Inserções × Preço unitário. As unidades são spots, inserções, faces ou semanas, conforme o meio.
- **Digital**: mantém as métricas online e é o único meio que gera namings de plataforma.

## TV e Rádio por breaks (estilo Yumi)

Cada inserção de TV ou Rádio pode ser planeada num planeador de breaks: uma grelha com os breaks (hora, programa, daypart, rating % e milhares do target, preço de tabela ajustado à duração) nas linhas e os dias da inserção nas colunas. Clique numa célula para adicionar um spot e use o botão direito para o retirar.
- Atualiza em tempo real: spots, GRP, cobertura, OTS, contactos, % prime-time, bruto de tabela, líquido e CPP.
- "Sugerir plano" distribui os spots até ao budget, começando pelo prime-time.
- Os ratings e os preços são ilustrativos e gerados por canal, daypart e target (`src/domain/audiences.ts`). Em produção são substituídos por uma importação da Yumi/MediaMonitor e pelas tabelas de preços dos canais.

## Planeamento de TV e Rádio (sempre por break)

As inserções de TV e Rádio criam-se num planeador em 4 passos (botão "Planear TV por break" nos separadores TV e Rádio):
1. **Configuração:** nome do plano, target, período, budget, canais/rádios, a negociação associada a cada canal ou estação (qualquer acordo desse cliente) e os spots da campanha (nome e duração).
2. **Ranking:** todos os breaks dos canais escolhidos, com índice de eficiência (GRP por 1.000 € face ao melhor), Rat%, Rat% I4+, Shr%, 000, afinidade, preço para a duração do spot, desconto negociado, líquido, CPR e CPM.
   - Há filtros por dias da semana (Todos, WD, WE ou cada dia), canal, faixa horária e afinidade mínima, e cores, mapa Rat% × CPR e Top 5 para avaliar onde inserir.
   - Os breaks escolhidos formam a lista do calendário.
3. **Calendário:** os breaks escolhidos por canal (hora, código, programa e métricas) × dias, agrupados por semana. Escreve-se o nº de spots em cada célula para o spot em edição.
4. **Sumário:** custos e métricas por canal (com o cumprimento da negociação), por faixa horária, por semana (com cobertura acumulada) e por spot, mais a distribuição de frequência e a lista completa de spots.

## Audiências das últimas 3 semanas (simuladas)

O planeamento de TV e Rádio usa as audiências das últimas 3 semanas até à data de referência (o dia em que se faz o plano). Para cada canal, break e dia desses 21 dias existe:
- a hora real de emissão do break (normalmente alguns minutos depois da hora prevista);
- o Rat% do target e de I4+, o Shr% e a audiência média (000);
- eventos pontuais assinalados (futebol em direto, edições especiais, programação alterada).

O Rat% usado para planear um break numa data é a média do mesmo dia da semana nessas 3 semanas. No ranking, a vista "Audiências das últimas 3 semanas" mostra a grelha dia a dia, as médias (3 semanas, WD, WE e dias filtrados) e a tendência. Também permite escolher breaks para o calendário.

Os dados são uma ficção determinística (`src/domain/audiences.ts`, secção "Simulated audience history"). Em produção são substituídos pela exportação MediaMonitor/Yumi desses 21 dias.

## Negociações TV & Rádio

Acordos guardados por versões anteriores (por grupo) são divididos automaticamente num acordo por canal/estação, com o compromisso repartido.

O menu lateral tem a página "Negociações TV & Rádio". Os acordos são por canal de TV (SIC, TVI, RTP1, SIC Notícias, CNN Portugal…) e por estação de rádio (RFM, Rádio Comercial, Renascença…). O grupo (Impresa, Media Capital, RTP, Grupo Renascença…) aparece como informação. Para cada cliente, ano e canal/estação regista-se um acordo com:
- desconto base, descontos por faixa horária e escalões de desconto por volume bruto anual;
- bónus em GRP;
- CPP garantido por target;
- sobretaxa de posição preferencial;
- compromisso anual e quota mínima no meio;
- estado (Em negociação / Proposta enviada / Fechado), notas e histórico de passos com autor e data.

A página mostra, a partir das inserções planeadas, o investido face ao compromisso, o desconto efetivo (com o escalão atingido), a quota do canal/estação e o CPP real face ao garantido.

No planeador de breaks, o acordo do canal/estação aparece no topo e aplica-se com um clique: desconto efetivo, bónus (GRP pagos + bónus) e posições preferenciais com sobretaxa. O CPP fica a vermelho quando passa o garantido.

No separador TV ou Rádio das inserções há um "Plano consolidado":
- GRP, cobertura combinada entre canais, OTS, cobertura 3+, % prime e CPP;
- distribuição de frequência (1+ a 6+);
- GRP por canal e estado das negociações de cada canal/estação.

A cobertura combinada e a distribuição de frequência são estimativas por modelo. Uma ferramenta como a Yumi calcula-as a partir dos dados individuais do painel de audiências.

## Segmentação e audiências do cliente

Cada inserção de Digital tem segmentação estruturada: idade, género, classe social, geografia e tipo de audiência (Broad, Interesses, Contextual, Remarketing, Lookalike, CRM / 1st party, 3rd party data). As audiências guardadas pertencem a cada cliente e criam-se sempre com o mesmo construtor: os campos obrigatórios mudam com o tipo e o nome é gerado por uma regra fixa (`TIPO_FONTE_REGRA_JANELA`, ex.: `RMK_SITE_VISITANTES_30D`). Nomes repetidos são bloqueados. Cada audiência escolhida gera um ad group.

## Namings offline

As inserções de TV, Rádio, Imprensa, Exterior e Cinema têm namings próprios, com regras separadas das do Digital (Settings › Regras de naming):
- **Inserção offline:** um nome por ordem (ex.: `VELA_LANC5G_2027_TV_SIC_SPT30_2703`).
- **Peça / spot:** um nome por peça × versão (ex.: `VELA_LANC5G_SPT30_HERO30S_V1`).

Têm campos próprios disponíveis: duração, programa/posição/local e mês de fim. Aparecem na inserção, no passo Namings (árvore e tabela), na coluna "Naming" de cada folha de meio offline do Excel e na folha de namings.

## UTMs

Cada anúncio (criatividade × versão × tema) gera os parâmetros utm_source, utm_medium, utm_campaign, utm_content, utm_term e utm_id, mais o URL final, a partir do URL de destino da inserção ou da campanha.
- As regras configuram-se em Settings › Regras de UTM, com o mesmo editor de campos dos namings e mapas de source por plataforma e de medium por canal.
- Um formato com vários temas gera um anúncio e um utm_content distintos para cada tema.
- Há validação de URL em falta, URL inválido e URLs repetidos.

## Exportação

No passo Resumo & exportação há três exportações:
- **Excel:** o plano total ou só os meios escolhidos. Inclui o resumo executivo, uma folha detalhada por meio (TV e Rádio com o detalhe spot a spot; Digital com a descrição das segmentações em linguagem clara), o flowchart por meio e, quando há Digital, a folha "Namings & UTMs".
- **JSON:** backup completo, que pode ser reimportado (só pela equipa de IT).
- **PowerPoint:** apresentação para o cliente (16:9) com capa, objetivos e racional, o plano em números (com o investimento por semana), a distribuição por meio, o calendário de ativação e, por meio, um diapositivo de síntese com gráficos (por suporte, por funil/faixa horária/formato e por semana) e outro com as inserções. Fecha com as audiências digitais explicadas.

## Plataforma 360º

- **Ficha de cliente** (menu lateral):
  - Dados de faturação (denominação social, NIF, morada, email, prazo de pagamento, PO), contactos e account responsável.
  - Estrutura de fees: comissão sobre media por meio, fee sobre custos técnicos, fee mensal fixo e fee por campanha, com validade.
  - Reporting planeado / executado / faturado, por campanha e por mês.
  - Só o account responsável pelo cliente, Finance, direção e IT a alteram; os outros perfis veem-na em leitura.
- **Faturação** (menu lateral):
  - Os itens são gerados a partir do plano: o media líquido e os custos técnicos de cada inserção repartem-se pelos dias de cada mês, e os fees aplicam-se por cima.
  - Cada item fica Por faturar, Faturado (com nº de fatura) ou Pago.
  - Pode filtrar-se por ano, campanha e estado, e exportar um CSV para o 360.
  - Só o financeiro e a direção marcam faturas.
- **Reporting** (5.º passo da campanha): dashboard planeado vs real.
  - Indicadores principais com o real, o planeado e o esperado à data.
  - Investimento por meio (planeado, esperado e real), custos unitários planeados vs reais (CPM, CTR, CPC, CPL, CPA, CPP) e execução por meio com alertas de ritmo.
  - Tabela para introduzir os valores reais de cada inserção; alerta abaixo de 90% ou acima de 110% do ritmo.
  - Detalhe por meio: cada meio pode ver-se por suporte, formato, canal, tema, segmentação, criatividade, fase do funil, Branding/Performance e tipo de compra (Digital); por canal/estação, spot, faixa horária, grupo e tema (TV e Rádio); por suporte, formato, local/posição, criatividade e tema (restantes). Abaixo do nível da inserção (tema, segmentação, criatividade, spot, faixa horária) o real é repartido pelo peso de cada valor no plano (no caso dos spots e faixas, pelo GRP do plano de breaks).
  - Exporta para Excel (resumo, por meio, por inserção e uma folha de detalhe por meio) e PowerPoint (resumo, cada meio e diapositivos de detalhe com gráficos) para enviar ao cliente.
- **Cores por meio:** cada meio tem uma cor fixa (Digital azul, TV laranja, Rádio roxo, Imprensa verde, Exterior âmbar, Cinema rosa), usada nos gráficos, flowcharts, separadores, Excel e PowerPoint.
- **Big numbers por meio:** cada separador de meio das inserções mostra os números essenciais desse meio no topo.

## Workflow: gestão de tarefas

A ferramenta Workflow é a gestão de tarefas da agência, ao estilo Jira / ClickUp / Asana.
- **Tarefas:** cada tarefa tem chave (ex.: `GVL-12`), campanha, estado (A fazer, Em curso, Em revisão, Concluído), prioridade, tipo (Briefing, Planeamento, Aprovação, Negociação, Criatividades, Implementação, Otimização, Reporting, Faturação), meio, responsável, início, prazo, checklist e comentários.
- **Vistas:**
  - Quadro Kanban com arrastar e largar (no teclado: Alt + setas).
  - Lista com mudança rápida de estado.
  - Cronograma semanal com a linha de hoje e as tarefas atrasadas assinaladas.
- **Filtros e indicadores:** filtros por campanha, responsável, prioridade, "só as minhas" e pesquisa; indicadores de tarefas em aberto, atrasadas, a vencer em 7 dias e concluídas.
- **Fluxo-tipo:** "Gerar fluxo-tipo" cria as tarefas habituais de uma campanha (briefing, plano, aprovação, reservas por meio, criatividades, implementação digital, arranque, otimização, reportings e faturação), com prazos relativos às datas da campanha e responsáveis atribuídos pela função de cada pessoa.
- **Na campanha:** o cabeçalho de cada campanha tem o botão "Tarefas", que abre as tarefas dessa campanha.

## Ferramentas e menu inicial

O Planwise é um conjunto de ferramentas no mesmo programa. Ao abrir, aparece o **menu inicial** com as ferramentas; cada uma tem o seu próprio menu lateral, e o logótipo no topo do menu volta ao menu inicial.

| Ferramenta | O que tem |
|---|---|
| **Clientes** | só a informação de cada cliente: visão geral, ficha de cliente (fees, dados de faturação, contactos), faturação e negociações TV & Rádio |
| **Campanhas** | as campanhas de cada cliente (plano, inserções, namings, resumo e exportações, reporting), as ordens de publicidade e a visão da agência (equipa de Media) |
| **Workflow** | Tarefas (quadro, lista, cronograma de todos os clientes), Media (pipeline e carga da equipa), Programmatic (linhas DSP: deals, configuração e ritmo) e AdOps (trafficking e validação do digital) |
| **Value** | valor gerado, todas as negociações e compromissos com os meios, volume por fornecedor |
| **Finance** | faturação de todos os clientes, pedidos de compra e centros de custo, resumo por cliente |
| **Miner** | todos os investimentos da agência numa tabela |
| **CSBuilder** | pedidos de materiais de todos os clientes, a biblioteca de especificações técnicas e o CSBuilder da agência ligado (endereço em Settings › Integrações) |

- Cada pessoa vê as ferramentas da sua equipa; as outras aparecem bloqueadas.
- Qualquer ligação, botão ou resultado da pesquisa abre a página na ferramenta certa (por exemplo, "Tarefas" no cabeçalho de uma campanha abre o Workflow já filtrado nessa campanha).
- A pesquisa global (Ctrl+K) funciona em qualquer ferramenta e no menu inicial.
- A estrutura da plataforma (IT) está em Settings, no fundo do menu.

### Quem altera a ficha de cliente

A ficha de cliente (fees, dados de faturação, centros de custo, contactos) só pode ser alterada pelo **account responsável por esse cliente**, por Finance, pela direção e pela equipa de IT. Para todos os outros abre em modo de consulta, sem campos editáveis. A ficha mostra quem fez a última alteração e quando.

### Idioma

A interface existe em **Português (PT)** e **English (US)**. O seletor está no menu inicial e no fundo do menu lateral, e a escolha fica guardada no browser.
- **O que muda:** textos, dicas, nomes acessíveis, e o formato de números e datas (1 234,5 € / €1,234.5; 01/03 / Mar 01).
- **O que não muda:** os dados (clientes, campanhas, namings, tarefas escritas pela equipa) ficam como foram escritos. Os documentos exportados (Excel, PowerPoint, PDF) continuam em português.
- **Como funciona:** o dicionário está em `src/i18n/src/*.txt` (uma linha por texto, `português ⇒ English`, com `{n}` para números). `npm run i18n` gera `src/i18n/en.json`.

### Briefing (fase 1)

- **Documentos:** carregam-se os ficheiros do cliente (PDF, Word, PowerPoint, Excel, imagens; até 25 MB cada), arrastando ou escolhendo. Ficam guardados no browser e podem ser descarregados.
- **Campos-padrão:** contexto e desafio, objetivos, público-alvo, KPIs, mensagem, mercados, concorrência, período e budget pretendidos, meios obrigatórios e excluídos, obrigatórios e restrições, materiais disponíveis, data de entrega do plano e aprovador do cliente.
- **Obrigatórios (8):** data de receção, documento ou contexto, objetivos, público-alvo, KPIs, budget, período e data de entrega do plano. A fase Briefing só fica concluída com todos.
- **Aplicar à campanha:** copia o budget e o período do brief para os dados da campanha.

### Workflow

- Abre nas tarefas da própria pessoa em todos os clientes; o filtro de cliente (e depois de campanha) restringe a vista, e "Só as minhas" mostra as de todos.
- Uma tarefa nova escolhe o cliente e a campanha; a chave (ex.: `GVL-27`) segue o cliente.
- O separador **Programmatic & AdOps** mostra o trafficking de todas as campanhas digitais. O media planner continua a avisar a AdOps no cabeçalho da campanha ("Materiais recebidos · enviar para AdOps").

## Value, Finance e Miner (visão da agência)

- **Value:** o espaço da equipa de Value, com todos os clientes da agência ou um só (filtro).
  - **Valor gerado:** valor de tabela vs. investimento negociado, poupança, desconto médio, fees e total gerido, por cliente, meio e fornecedor.
  - **Negociações e compromissos:** todos os acordos de TV e Rádio de todos os clientes, num só sítio.
    - Filtros por ano, meio, grupo de media, estado e pesquisa; vista "Abaixo do compromisso" (menos de 90% consumido).
    - Por acordo: desconto base e efetivo, escalão atingido e quanto falta para o seguinte, compromisso, investido, consumo, por cumprir e share no meio.
    - Cada acordo abre as condições completas (bónus, CPP garantido, target, sobretaxa de posição, share mínimo, descontos por daypart, escalões, notas e histórico) e tem "Editar", que leva às negociações do cliente.
    - Exportação para Excel (capa e folha "Acordos" com filtros e totais).
  - **Fornecedores:** o volume da agência com cada grupo de media somando todos os clientes, com poupança, desconto e peso no total. É a base para os acordos de agência.
- **Finance:** a compilação de todos os clientes, com um filtro para ver um só: Faturação, Pedidos de compra e Por cliente.
- **Miner:** espelho em tabela de todos os investimentos da plataforma.
  - **Granularidade:** uma linha por inserção e por mês (pro rata aos dias), mais os fees mensais do cliente.
  - **Colunas:** ano, mês, cliente, marca, campanha, estado, meio, canal, fornecedor, suporte, formato, funil, Branding/Performance e compra. Os valores são valor de tabela, negociado, poupança, desconto, custos técnicos, fee, total, real, impressões, cliques, views, leads, GRP, inserções, CPM e CPP.
  - **Vistas:** agrupada (até 4 níveis, pela ordem escolhida, com subtotais) ou tabela detalhada. Há filtros por qualquer dimensão, pesquisa e escolha de colunas.
  - **Exportação:** Excel (folha agrupada e folha "Dados" pronta para tabelas dinâmicas) ou CSV.
  - **Acesso aos fees:** os fees só aparecem para accounts, team leaders, finance, direção e IT.
  - **Confirmação:** os totais do Miner batem com a faturação (media e fees) ao cêntimo.

## Ciclo de uma campanha

Cada campanha segue as fases da agência, e o Dashboard da campanha mostra em que fase está e qual é o próximo passo (com um botão que leva ao sítio onde se faz):

1. **Briefing:** registado em Briefing & Debrief (data, quem enviou, o que o cliente pede, KPIs e obrigatórios).
2. **Debrief:** a resposta da agência, marcada como enviada e depois aprovada pelo cliente.
3. **Plano:** as inserções, construídas pelo media planner; fica concluído quando o plano está aprovado.
4. **Pedido de materiais:** no CSBuilder; concluído quando os materiais são recebidos.
5. **Enviar OPs:** concluído quando todos os formatos têm uma OP enviada ou confirmada.
6. **Implementação:** digital live na AdOps e OPs offline confirmadas pelos meios.
7. **Acompanhamento:** valores reais por inserção e insights no Reporting.
8. **Faturação:** todos os itens da campanha faturados.

O estado de cada fase é calculado a partir do que já está registado na plataforma. Nas campanhas criadas antes desta versão, o briefing e o debrief contam como feitos assim que a campanha sai de rascunho.

**Separadores da campanha:** Dashboard · Briefing & Debrief (com os dados da campanha) · Plano (inserções, grelha de edição rápida e OPs) · Namings · Resumo & exportação · Reporting.

**Vistas do Plano:**
- **Inserções:** a lista por meio, com o resumo de cada meio.
- **Grelha (edição rápida):** todos os campos editáveis numa tabela, como numa folha de cálculo.
- **Estrutura** (digital): para cada formato, os ad sets em linhas e os temas em colunas, com os anúncios gerados em cada cruzamento (clique copia os nomes). Os ad sets e os temas editam-se aqui. Uma campanha de social com 5 ad sets × 7 temas cabe num ecrã.
- **OPs:** as ordens de publicidade da campanha, por fornecedor ou por formato.
- **Compacto:** reduz o espaçamento das tabelas e da grelha para ver mais linhas e colunas de uma vez.

## Ordens de publicidade (OP)

A OP é o documento que se envia a cada fornecedor (canal, estação, publisher, exibidor) para comprar a campanha.
- **Por formato:** cada inserção tem o botão de OP na tabela de inserções, com o estado da OP ao lado.
- **Em bulk:** em Plano › OPs escolhem-se os formatos e exporta-se:
  - uma OP por fornecedor (junta os formatos desse fornecedor) ou uma OP por formato;
  - "Exportar em falta": só os formatos sem OP ou alterados desde a última emissão;
  - "Exportar todas".
- **Numeração:** `OP-{CLIENTE}-{ANO}-{NNNN}`. Se o plano muda, a OP volta a ser emitida com o mesmo número e nova versão (v2, v3…).
- **Sem compras em duplicado:** um formato só está numa OP ativa. Uma OP nova anula a anterior (se a substitui por completo) ou reemite-a sem esses formatos.
- **O documento (PDF, com o aspeto de uma fatura):**
  - cabeçalho com a agência, o número da OP, a data, a campanha e a PO do cliente;
  - três caixas: fornecedor, anunciante (razão social, NIF, morada, marca) e faturar a (com a referência a indicar na fatura e o centro de custo);
  - as linhas compradas: suporte e formato, período, quantidade, preço de tabela, bruto, desconto e líquido;
  - totais: bruto, desconto, líquido, IVA e total com IVA;
  - condições, assinaturas e rodapé com o número da OP e a página;
  - TV e Rádio: página "Mapa de spots" com cada spot por dia, hora e programa.
- **Alertas antes de enviar:** campanha ainda não aprovada pelo cliente, e cliente que exige PO sem PO recebida.
- **Página "Ordens de publicidade"** (menu lateral): todas as OPs do cliente, com filtros por campanha e estado.
  - Estados: Emitida, Enviada, Confirmada, Anulada.
  - Aviso quando o plano mudou depois da emissão, com "Reemitir alteradas".
  - Exportação e mudança de estado em bulk.

## Pasta de exportação

No Chrome e no Edge pode escolher-se uma pasta do computador (no fundo do menu lateral, ou em Resumo & exportação, ou na página das OPs). A plataforma lembra-se dela entre visitas e passa a guardar lá todas as exportações:
- organizadas em subpastas `Cliente › nº Campanha › Planos | OPs | Reporting | Materiais | Namings` (opcional);
- Miner, Faturação e Backups têm pastas próprias;
- ao guardar, a mensagem indica o caminho do ficheiro.

Se o browser pedir de novo autorização (por segurança, em cada sessão), basta clicar em "reativar". Noutros browsers, ou quando a plataforma está embebida noutra página, os ficheiros vão para as transferências.

## Uso numa agência com muitos clientes

- **Pesquisa global (Ctrl+K ou "Pesquisar na agência…"):** clientes, campanhas por número, nome ou código, OPs, POs e pedidos de materiais.
- **Escolha de cliente:** pesquisa por nome, número ou marca, Enter abre o primeiro, e filtro "Os meus" (clientes de que a pessoa é responsável).
- **Desempenho:** testado com 55 clientes, 423 campanhas e 5 169 inserções. As páginas abrem em menos de 0,3 s; a faturação da agência abre nos itens por faturar e mostra 300 itens de cada vez.
- **Gravação segura:**
  - nada é gravado antes de os dados guardados estarem lidos;
  - as últimas alterações são gravadas ao fechar ou esconder o separador.
- **Várias equipas em simultâneo:** neste protótipo os dados ficam no browser de cada pessoa. Para todas as equipas trabalharem nos mesmos dados em tempo real é preciso um servidor (base de dados partilhada, contas e permissões, histórico de alterações).

## Capa dos documentos exportados

Todos os Excel exportados (plano, reporting, Miner, pedido de materiais e negociações) abrem numa folha "Capa":
- tipo de documento, título, cliente e marca, agência e data;
- os dados principais (campanha, período, meios, investimento…);
- o índice das folhas, com ligação para cada uma.

As apresentações em PowerPoint já começam com capa. A OP é um PDF ao estilo de uma fatura: o cabeçalho faz de capa. O JSON e os CSV são ficheiros de dados para importação, por isso não têm capa.

## Pedidos de materiais (PM)

É a ferramenta **CSBuilder**, fora das campanhas: os pedidos de materiais reúnem, para as agências criativas, as especificações técnicas dos formatos propostos.
- **Lista:** os pedidos de todos os clientes, com filtros por cliente e estado e pesquisa.
- **Novo pedido:** escolhe-se o cliente e, opcionalmente, uma campanha.
- **A partir do plano:** com uma campanha escolhida, com todos os meios ou só os escolhidos.
  - É criado um formato por suporte × formato, com as peças a produzir. Os nomes dos ficheiros seguem as regras de naming (ads no digital, peças/spots no offline).
  - Cada peça digital leva o URL de destino com UTMs.
  - O prazo de cada formato é a data de início menos a antecedência da especificação, em dias úteis.
- **Sem plano:** cria-se um pedido em branco e adicionam-se formatos a partir da biblioteca de especificações.
- **Cada pedido tem:** referência `PM-{CLIENTE}-{ANO}-{NNN}`, agência criativa, contacto, prazo geral, estado (Rascunho, Enviado à agência, Materiais recebidos, Fechado), notas e, por formato, a confirmação de receção.
- **Por meio:** no editor, os formatos aparecem num separador por meio (com "Todos os meios" quando há vários).
- **Excel:** capa, uma folha por meio ("Materiais Digital", "Materiais TV"…) e a folha "Prazos". Cada folha tem uma linha por peça e só as colunas desse meio:
  - **Digital:** tema, dimensões, proporção, ficheiro, peso máximo, duração, texto e URL de destino com UTMs.
  - **TV e Cinema:** duração, vídeo, ficheiro e áudio.
  - **Rádio:** duração, ficheiro e áudio.
  - **Imprensa e Exterior:** dimensões, ficheiro, peso e duração (DOOH).
- **Biblioteca de especificações:** em CSBuilder › Especificações técnicas. Todos consultam; só a equipa de IT edita. Os valores são de referência e devem ser confirmados com as fichas de cada fornecedor.

## Pedidos de compra e centros de custo

Na Faturação de cada cliente há o separador **Pedidos de compra**, onde as equipas de Media criam as POs do seu cliente. O cliente envia o número da PO; do nosso lado cada PO segue sempre a mesma regra:
- **Referência interna sequencial:** `PO-{CLIENTE}-{ANO}-{NNN}`.
- **Nome gerado:** `{CLIENTE}_{CAMPANHA}_{MEIOS}_{PERÍODO}_{CENTRO DE CUSTO}`, por exemplo `GVL_NAT26_TODOS_202611-202612_CC130`.
- **Validação:** valor, validade, centro de custo (obrigatório quando o cliente tem centros de custo), nº da PO do cliente quando a PO está recebida, e nº do cliente sem repetições.
- **Na faturação:** a equipa de Finance associa cada fatura a uma PO (é obrigatório para clientes que exigem PO), e o saldo da PO atualiza-se.
- **Centros de custo:** definem-se na ficha de cliente › Dados de faturação.

## Perfis de acesso

- **Administrador (equipa de IT):** é o único perfil que altera a estrutura da plataforma: clientes e marcas, regras de naming e de UTM, meios/canais/formatos, abreviaturas, métricas e fórmulas, benchmarks, equipa (funções e acessos) e dados (repor e importar backups).
- **Utilizador (planners, accounts, negociação, financeiro, research):** cria e edita campanhas, inserções, planos de TV/Rádio, negociações e audiências do cliente. Em Settings vê a estrutura só em leitura.
- O acesso de cada pessoa define-se em Settings › Equipa, e tem de existir sempre pelo menos um administrador.
- As regras são aplicadas no ecrã e nas ações do estado da aplicação. Num servidor real têm também de ser aplicadas na API, com login individual. No protótipo, o seletor de utilizador simula o login.

## Trabalho em equipa

Qualquer pessoa pode editar qualquer meio. O utilizador ativo escolhe-se no fundo do menu lateral, e cada alteração regista quem a fez e quando. Neste protótipo os dados ficam no browser; para várias pessoas verem as alterações umas das outras em tempo real é preciso um servidor com contas de utilizador e sincronização.

## Dados de exemplo

Os dados de exemplo são 3 clientes fictícios (Grupo Vela, Nortiva Seguros, Fresko Alimentar) com 7 campanhas (a "Vela Empresas Natal 2026", a decorrer, é uma campanha grande com vários spots, temas, formatos e suportes em todos os meios), todas com Digital, TV, Rádio, Imprensa, Exterior e, em várias, Cinema. O estado fica guardado no IndexedDB do browser, com gravação diferida. Em produção, isto passa para uma API com paginação e filtros do lado do servidor; a UI já trabalha por cliente e por campanha.

## Arquitetura

```
src/
  domain/        modelo de dados canónico (types.ts), dados de exemplo e gerador do portefólio
  engine/
    calc.ts      motor de cálculo (solver de fórmulas), relevância de métricas, agregação
    naming.ts    gerador de namings (hierarquia 1:N, templates, validação)
  export/        Excel (ExcelJS) e helper de download
  integrations/  adaptadores (Digital2020, 360, Yumi, JSON) sobre o modelo canónico
  store/         estado da aplicação (Zustand + IndexedDB)
  pages/, ui/    interface React
```

**Motor de cálculo.** Cada fórmula (CPM, CPC, CTR, CPV, VTR, CPL, CPA, taxa de conversão,
reach/frequência, bruto/desconto/líquido/total) está escrita em todas as direções resolúveis.
Os campos marcados como *Manual* ficam fixos e o solver propaga até não haver mais nada para
calcular. Assim o planeador escolhe livremente o que introduz (ex.: investimento + CPM, ou
impressões + CPM, ou cliques + CPC). Há validação de divisões por zero, valores negativos,
taxas acima de 100%, reach > impressões e valores introduzidos incompatíveis entre si.
As métricas mostradas dependem do tipo de compra, do formato (vídeo) e do tipo de campanha.

**Namings.** Uma Campaign agrupa as linhas cujos campos de nível campanha dão o mesmo
resultado; cada segmento de uma linha gera um Ad Group; cada criatividade × versão gera um Ad.
Os namings são sempre gerados: não há edição manual, para evitar erros humanos e garantir que todos os nomes seguem a mesma estrutura. Para mudar um nome altera-se a origem: os campos da campanha ou da inserção, as abreviaturas ou as regras de naming (Settings). Edições manuais guardadas por versões anteriores são descartadas ao abrir.

**Integrações.** A UI só conhece o modelo canónico. Cada sistema externo tem um adaptador
(`integrations/adapters.ts`) que converte de/para o seu formato. Nesta fase existem ficheiros de
troca de exemplo para Digital2020 (estrutura de namings em JSON) e 360 (linhas de faturação em
CSV); Yumi (TV/Rádio) fica previsto como importação. Passar de ficheiros a APIs é trocar o adaptador.

## Exportação Excel

- Todas as folhas abrem com um cabeçalho em faixa (nome da campanha, nº, cliente, marca, período, versão), e o livro usa a fonte Arial Nova.
- **Resumo Executivo**: racional do plano, dados da campanha, KPIs e quebras por meio, canal, plataforma, funil e
  tipo de campanha.
- **Plano <meio>** (uma folha por meio, sem folha consolidada): as linhas desse meio com as suas métricas e fórmulas,
  total, filtros automáticos e painéis fixos; TV e Rádio com o detalhe spot a spot.
- **Flowchart**: calendário semanal de ativação por meio, com investimento, % do total e nº de inserções.
- **Namings**: Campaign / Ad Group / Ad e namings offline, todos gerados pelas regras, com validação.

## Qualidade: acessibilidade e responsividade

- **Acessibilidade (WCAG 2.1 AA):** 27 páginas e estados (dashboard, campanhas, negociações, todos os separadores de Settings, os 4 passos da campanha, cada meio e os 4 passos do planeador de TV/Rádio) passam no axe-core sem violações, em modo claro e escuro.
  - Contraste AA no texto secundário e nas etiquetas de faixa horária.
  - Hierarquia de títulos h1 › h2 › h3.
  - Todos os botões de ícone e campos têm nome acessível.
  - Linhas de tabela clicáveis e cabeçalhos ordenáveis funcionam por teclado (Tab + Enter), com foco visível.
- **Responsividade:** sem scroll horizontal da página a 1440, 1024 e 390 px. No telemóvel há um seletor de cliente na barra superior, e o planeador de TV/Rádio reorganiza o cabeçalho, os KPIs e o rodapé.
- **Dados:** o estado persiste ao recarregar (IndexedDB). O backup JSON inclui clientes, campanhas, inserções, negociações, audiências, equipa e settings, e a importação recusa ficheiros não reconhecidos ou inconsistentes.

## Limitações desta versão

- Sem backend nem autenticação: os dados ficam no browser (usar o JSON para mover planos).
- Sem integrações reais com Digital2020, 360 ou Yumi (a faturação exporta CSV para o 360).
- Os dados de exemplo usam um cliente fictício.
