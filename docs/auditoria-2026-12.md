# Auditoria do Planwise · dezembro de 2026

Auditoria em 12 áreas, sobre a versão de produção (`npm run build`). Os problemas encontrados foram corrigidos na mesma ronda, salvo indicação em contrário. As medições foram repetidas no fim.

## Resumo

| Área | Resultado | Corrigido nesta ronda |
|---|---|---|
| Acessibilidade e contraste (WCAG 2.1 AA) | 71 ecrãs × 2 temas, 0 violações (axe); Lighthouse 100 | contraste do ciclo da campanha, cabeçalhos da grelha, nomes acessíveis, regiões duplicadas |
| Design system e cores | 51 tokens de cor; menu lateral passou a usar tokens | 5 tons do menu lateral tokenizados |
| Hierarquia visual e UX | 1 título e no máximo 1 ação principal por página | incoerências no passo "Briefing & Debrief" e no cartão de materiais |
| Conversão e psicologia das cores | cores com significado fixo e próximo passo sempre visível | — |
| Temas e dispositivos | claro e escuro, 1440 / 1024 / 390 px sem scroll horizontal | — |
| Técnica e desempenho | Lighthouse 100 (desktop) / 85 (telemóvel) | carregamento por página, PDF só quando é usado |
| Segurança | 0 vulnerabilidades conhecidas nas dependências | 6 vulnerabilidades (1 crítica, 2 altas); CSP; ligações só http(s) |
| Performance e carregamento | JS inicial 1,53 MB → 339 KB | fontes sem bloquear a primeira pintura |
| Validação W3C | 0 erros de estrutura | 30 `div` dentro de botões; 48 `aria-label` mal usados; 2 `fieldset` sem `legend` |
| SEO | interna: `noindex` e `robots.txt` (de propósito) | descrição, favicon, `theme-color` |
| Conteúdo | português de Portugal consistente | 1 expressão do Brasil ("você") |

## 1. Acessibilidade e contraste (WCAG)

- **Como foi testado:**
  - axe-core em 71 ecrãs (todas as ferramentas, páginas, separadores, gavetas e diálogos), nos temas claro e escuro;
  - os mesmos ecrãs percorridos a 1440, 1024 e 390 px para detetar quebras de layout;
  - Lighthouse em desktop e telemóvel.
- **Resultado:** 0 violações AA; Lighthouse Acessibilidade 100 nos dois.
- **Corrigido:**
  - o ciclo da campanha não tinha estilo próprio e falhava o contraste no tema escuro (4,49:1);
  - a grelha de edição rápida tinha cabeçalhos de grupo vazios e uma coluna sem título;
  - a vista Estrutura tinha duas regiões com o mesmo nome;
  - três botões do menu tinham um nome acessível diferente do texto visível;
  - ícones e avatares com `aria-label` sem `role="img"`;
  - formulários bloqueados sem `legend`.
- **Já existia e foi verificado:**
  - foco visível em todos os controlos e navegação por teclado;
  - o quadro de tarefas move cartões com Alt + setas;
  - Ctrl+K abre a pesquisa e `[` esconde o menu;
  - `prefers-reduced-motion` é respeitado e a língua é `pt-PT`.

## 2. Consistência e design system (inventário de cores)

- **Tokens:**
  - 51 tokens de cor (superfícies, texto, linhas, acento, estados bom/aviso/mau e versões suaves), redefinidos para o tema escuro;
  - tons por bloco de formulário e cores por meio.
- **Cores fixas por meio:** Digital `#2C6BED`, TV `#E4572E`, Rádio `#7A5AF8`, Imprensa `#0E9F6E`, Exterior `#E8A200`, Cinema `#D6336C`. São as mesmas na interface, no Excel, no PowerPoint e no PDF.
- **Cores escritas à mão fora dos tokens:** 34. A maioria é `#fff` sobre botões e marcas, mais o menu lateral (escuro nos dois temas). Os 5 tons do menu passaram a tokens (`--side-field`, `--side-line`, `--side-line-2`, `--side-line-3`, `--side-sep`).
- **Tipografia:** Inter no texto, Manrope nos títulos, JetBrains Mono em códigos e namings.
- **Recomendação:** há 17 tamanhos de letra e 12 raios de canto diferentes. Convém reduzir para uma escala, por exemplo 11 / 12 / 13 / 14 / 16 / 20 / 28 px e raios de 4 / 6 / 8 / 12 px. É uma limpeza gradual, sem impacto para quem usa a plataforma.

## 3. Hierarquia visual e UX

- **Títulos e ações:** cada página tem um único título principal (`h1`) e, no máximo, uma ação principal (botão azul cheio). As outras ações são secundárias.
- **Ferramentas:** um menu inicial com sete ferramentas, cada uma com o seu menu; o logótipo volta sempre ao início.
- **Campanha:** o Dashboard mostra a fase do ciclo e um botão para o próximo passo.
- **Corrigido:**
  - o separador "Briefing & Debrief" aparecia concluído com o debrief por fazer;
  - o cartão "Materiais" dizia "Por pedir" quando a fase dizia "materiais recebidos";
  - os seis separadores da campanha partiam-se em duas linhas.
- **Para decidir:** a interface mistura nomes de ferramenta em inglês (Dashboard, Workflow, Miner, CSBuilder, Settings) com o resto em português. Os nomes de ferramenta são marcas internas e estão bem, mas "Settings" pode passar a "Definições".

## 4. Conversão (CRO) e psicologia das cores

Numa ferramenta interna, "conversão" é a pessoa concluir a tarefa sem hesitar.
- **Azul (acento):** a ação a fazer e o "próximo passo" de cada campanha.
- **Verde:** concluído (fases, pagamentos, materiais recebidos, OP confirmada).
- **Âmbar:** atenção (abaixo do compromisso, plano alterado depois da OP, em curso).
- **Vermelho:** só erros, atrasos e eliminar (sempre com confirmação).
- **Cinzento:** bloqueado ou sem acesso (ferramentas e fichas de consulta), sempre com o motivo escrito.
- **Fricção útil:** avisos antes de enviar OPs (campanha não aprovada, cliente que exige PO). Uma OP nova anula a anterior com o mesmo formato, para não comprar duas vezes.

## 5. Temas e dispositivos

- **Temas:** claro e escuro, pela preferência do sistema ou pelo botão no menu. Os dois foram auditados com axe.
- **Ecrãs:** sem scroll horizontal da página a 1440, 1024 e 390 px. As tabelas largas fazem scroll dentro da sua área.
- **Telemóvel:** em ecrãs pequenos, o menu lateral é substituído por uma barra de navegação.
- **Documentos:** os exportados são A4 (PDF da OP) e estão preparados para impressão (Excel com ajuste à página e zoom de 130%).

## 6. Técnica e desempenho

- **Lighthouse (desktop):**
  - Desempenho 100, Acessibilidade 100, Boas práticas 100;
  - primeira pintura 0,4 s, maior pintura 0,7 s, bloqueio 10 ms, CLS 0,001.
- **Lighthouse (telemóvel, 4G lento simulado):**
  - Desempenho 85;
  - primeira pintura 1,5 s, maior pintura 3,4 s, bloqueio 290 ms.
  - A maior parte do tempo é avaliação de JavaScript e leitura dos dados guardados.
- **Escala:** testado com 55 clientes, 423 campanhas e 5 169 inserções. Todas as páginas abrem em menos de 0,3 s.
- **Corrigido:**
  - cada página é carregada só quando é aberta;
  - a biblioteca de PDF só é carregada ao exportar uma OP.
- **Recomendação:** o código de gráficos (recharts) tem transpilação antiga (~390 KB). Pode ser trocado por gráficos mais leves se o carregamento em telemóvel for prioritário.

## 7. Segurança

- **Dependências:** havia 6 vulnerabilidades conhecidas (crítica no jsPDF; altas no jspdf-autotable e no image-size; moderadas no DOMPurify, no uuid e no exceljs). Agora há 0.
  - jsPDF passou para a 4.2.1 e o jspdf-autotable para a 5.0.9.
  - image-size e uuid foram forçados para versões corrigidas (`overrides` no `package.json`).
  - As exportações foram testadas de novo.
- **CSP:** a versão de produção tem uma política de segurança de conteúdo:
  - scripts só da própria aplicação;
  - fontes só do Google Fonts;
  - sem plugins nem ligações externas;
  - foi confirmado que nada parte com ela.
  - A versão de ficheiro único (artifact) usa a política da página que a aloja.
- **Código:**
  - sem `innerHTML`, `eval` nem `new Function`;
  - as ligações nos documentos exportados só aceitam `http(s)`;
  - a importação de JSON valida o formato e só a equipa de IT a pode fazer.
- **Limitação do protótipo (importante para produção):** os perfis e permissões (quem altera a ficha de cliente, quem fatura, quem vê o Value) são aplicados no browser. Para produção é preciso:
  - um servidor com autenticação (por exemplo SSO da agência);
  - permissões verificadas no servidor;
  - base de dados partilhada com registo de alterações;
  - cópias de segurança.
  - Hoje os dados ficam no IndexedDB de cada browser, sem cifra.

## 8. Performance e carregamento

- **JavaScript inicial:** 1,53 MB → 339 KB. O resto vem por página (Excel 989 KB, PowerPoint 409 KB e PDF 430 KB só ao exportar; gráficos 390 KB).
- **Fontes:** carregadas depois da primeira pintura (antes bloqueavam cerca de 340 ms), com as do sistema entretanto.
- **Gravação:** com atraso de 0,6 s entre alterações; grava ao fechar o separador; nunca grava antes de ler os dados.
- **Favicon:** passou a existir (antes dava um erro 404 na consola).

## 9. Validação e sintaxe (W3C)

- **Como foi testado:** html-validate sobre o HTML gerado de 16 páginas.
- **Corrigido:**
  - 30 blocos `div` dentro de botões;
  - 48 `aria-label` em elementos que não o aceitam;
  - 2 `fieldset` sem `legend`.
- **Restam só recomendações sem efeito prático:**
  - `type` em botões (não há formulários a submeter);
  - `scope` em cabeçalhos de tabelas simples (já lidos corretamente com `thead`);
  - `type="text"` explícito em campos de texto.

## 10. SEO

- **Porque não deve aparecer no Google:** o Planwise é uma ferramenta interna, com dados de clientes. Por isso tem:
  - `<meta name="robots" content="noindex, nofollow">`;
  - `robots.txt` com `Disallow: /`.
  - É por isso que o SEO do Lighthouse fica em 63.
- **On-page:** título, descrição, língua `pt-PT`, favicon, `theme-color`, um `h1` por página e cabeçalhos por ordem.
- **Off-page:** não se aplica a uma ferramenta interna (sem links externos, sem backlinks).

## 11. Conteúdo

- **Língua:**
  - português de Portugal em toda a interface;
  - foi corrigida a única expressão do Brasil ("(você)" passou a "(eu)");
  - termos de media em inglês quando é o uso da agência (ad set, Branding / Performance, CPM, GRP, trafficking).
- **Números e datas:** formato pt-PT com separador de milhares em toda a parte, na interface e nos documentos.
- **Mensagens:**
  - cada bloqueio diz o motivo e quem pode fazer a alteração;
  - cada estado vazio diz o que fazer a seguir.

## Próximos passos recomendados

1. **Servidor:** autenticação, base de dados partilhada e permissões no servidor (requisito para várias equipas em simultâneo).
2. **Tipografia e raios:** reduzir para uma escala única (limpeza do design system).
3. **Settings:** decidir se passa a "Definições".
4. **Gráficos:** avaliar trocar o recharts se o uso em telemóvel for importante.
