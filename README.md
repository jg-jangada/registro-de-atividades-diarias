# Daily Workspace · Registro de Atividades

Aplicação estática para registrar atividades do expediente, acompanhar tempo e gerar relatórios. Não exige servidor, banco de dados externo ou instalação de dependências.

## Publicar no GitHub Pages

1. Crie um repositório no GitHub.
2. Envie **todo o conteúdo desta pasta** para a raiz do repositório (`index.html`, `css/`, `js/` e `assets/`).
3. Abra **Settings → Pages**.
4. Em **Build and deployment**, selecione **Deploy from a branch**, escolha `main` e `/ (root)` e salve.
5. Acesse o endereço publicado pelo GitHub Pages.

O projeto usa ES Modules (`type="module"`), então abra por um servidor HTTP (GitHub Pages, Live Server ou `python -m http.server`). A abertura por duplo clique (`file://`) pode ser bloqueada por alguns navegadores para módulos JavaScript.

## Identidade visual

O tema usa azul-marinho e azul-petróleo com acentos em teal, ciano, âmbar e coral. O favicon é um SVG próprio em `assets/favicon.svg`, servido localmente pelo próprio projeto. As fontes DM Sans e Manrope são carregadas do Google Fonts, com fontes de sistema como alternativa.

## Funcionalidades

- Cadastro manual com horário de início e fim em qualquer minuto, usando o seletor de horário do navegador.
- Categorias coloridas: Pessoas & RH, Endomarketing, Administrativo, Uniformes & EPIs, Notas fiscais, Reuniões, Desenvolvimento e Outros.
- Status de atividade: concluída ou pendente.
- Cronômetro com iniciar, pausar, retomar e finalizar; o estado permanece salvo ao atualizar a página.
- Histórico semanal e mensal, com volume de atividades e distribuição por categoria.
- Relatório inteligente editável, organizado por categoria e com pendências destacadas.
- Exportação Excel (`.xlsx` real, gerado localmente) com abas de Atividades e Resumo, estilos, filtros e cabeçalho congelado.
- Exportação PDF por meio da impressão do navegador: escolha **Salvar como PDF** na janela de impressão.
- Backup e restauração de dados em JSON.
- Cards de métricas clicáveis: abrem uma janela acessível com atividades, tempo contabilizado ou entregas concluídas do dia selecionado.
- Banners internos dismissíveis com variações de sucesso, erro, aviso e informação.
- Exportações Excel e PDF reposicionadas no cabeçalho da lista de atividades, com botões compactos e foco acessível.

## Privacidade e armazenamento

Os registros ficam no `localStorage` do navegador, com alternativa via IndexedDB quando o armazenamento principal não está disponível. Os dados não são enviados a um servidor. Para evitar perda de histórico ao trocar de navegador ou dispositivo, use o botão de backup no cabeçalho e guarde o arquivo JSON em local seguro.

A aplicação preserva a chave local `registro-atividades-v1` usada pela versão anterior. Registros antigos sem categoria/status são mantidos e recebem a categoria **Outros** e o status **Concluída**, desde que a versão antiga e a nova sejam abertas na mesma origem do navegador. Ao migrar de um HTML aberto como arquivo local (`file://`) para GitHub Pages (`https://`), o navegador separa o armazenamento por origem; nesse caso, os dados antigos podem não aparecer automaticamente.

## Observações

- O cronômetro pode continuar contando depois de atualizar ou fechar/reabrir a página, pois sua referência de tempo fica salva no navegador.
- O Excel é gerado como pacote `.xlsx` padrão Office Open XML, sem dependência de bibliotecas externas.
- O PDF usa o recurso nativo de impressão do navegador para não depender de bibliotecas externas. Na janela aberta, selecione **Salvar como PDF**.
- O relatório inteligente é baseado em regras locais (agrupamento por categoria, tempo e status); não envia dados para serviços de IA.


## Interações e acessibilidade

Os três cards de indicadores são botões nativos e abrem um `dialog` com os registros correspondentes à data selecionada. O diálogo pode ser fechado pelo botão, pelo fundo externo ou pela tecla Esc; ao fechar, o foco retorna ao card acionador. Os botões de exportação ficam ao lado do título da lista diária. Os banners usam `aria-live` educado e prioridade assertiva para erros, e podem ser dispensados pelo controle de fechar.

O favicon SVG próprio está em `assets/favicon.svg` e é referenciado no `<head>` de `index.html`, sem depender de CDN para o ícone.

## Horários e cronômetro

Os campos de início e fim utilizam o seletor nativo de horário do navegador com precisão de um minuto (qualquer minuto, sem arredondamentos). O cronômetro fica logo abaixo da seção **Organize suas atividades**.
