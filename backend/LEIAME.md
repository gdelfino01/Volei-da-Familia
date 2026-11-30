# Backend do app (Google Apps Script)

O app conversa com uma planilha própria, **"Vôlei da Família – App"**, por meio de um App da Web do Apps Script.
A planilha do caixa ("Vôlei da Família") continua separada. O app só lê a aba **Dados** dela e acrescenta ou apaga as linhas que ele mesmo grava (veja **Caixa** abaixo).

## Arquivos

- `Code.gs`: a API JSON (`doGet` para leitura pública, `doPost` para escrita), validação e segurança.
- `Setup.gs`: abas, colunas, dados iniciais (seed) e a função `configurarPlanilha()`.
- `Nota.gs`: cálculo da nota e do ranking, só com funções puras (sem planilha). A regra completa está no topo do arquivo.

Nenhum dos dois tem segredo: o PIN do organizador fica em **Propriedades do script**.

## Passo a passo (primeira vez)

1. **Crie a planilha.** No Google Drive: Novo > Planilhas Google. Dê o nome `Vôlei da Família – App`.
2. **Abra o Apps Script.** Na planilha: **Extensões > Apps Script**.
3. **Cole o código.**
   - Apague o conteúdo do `Código.gs` e cole o `backend/Code.gs`.
   - Clique em **+ > Script**, crie um arquivo `Setup` e cole o `backend/Setup.gs`.
   - Clique em **+ > Script** de novo, crie um arquivo `Nota` e cole o `backend/Nota.gs`.
   - Salve (ícone de disquete).
4. **Ajuste o fuso.** Engrenagem **Configurações do projeto** > Fuso horário: `(GMT-03:00) São Paulo`.
5. **Configure o PIN.** Ainda em **Configurações do projeto**, desça até **Propriedades do script** > **Adicionar propriedade**:
   - Propriedade: `ADMIN_PIN`
   - Valor: um PIN de **6 dígitos ou mais**, que só a organização sabe.
6. **Crie as abas e o seed.** Volte ao editor, escolha a função `configurarPlanilha` no menu ao lado de **Executar** e clique em **Executar**.
   O Google pede autorização na primeira vez (Revisar permissões > sua conta > Avançado > Acessar).
   Em **Registro de execução** aparece o que foi criado. As abas Jogadores, Domingos, Presencas, Times, Partidas, Escalacoes, Revezamentos, Lances, Notas e Config ficam prontas, com os 23 jogadores e os pesos na Config.
7. **Publique o App da Web.** **Implantar > Nova implantação** > engrenagem > **App da Web**:
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
   - Clique em **Implantar** e copie a URL que termina em `/exec`.
8. **Ligue o site.** Cole a URL em `API_URL` no arquivo `js/config.js`, faça o commit e o push.
   O GitHub Pages publica em `https://gdelfino01.github.io/Volei-da-Familia/`.
9. **Teste.** Abra a URL `/exec?acao=publico` no navegador: deve aparecer um JSON com `"ok":true` e os jogadores.
   No app, toque em **Organizador** e digite o PIN.

## Quando o código mudar

1. Cole os arquivos novos por cima dos antigos no editor do Apps Script e salve.
2. Rode `configurarPlanilha` de novo. Ela só **acrescenta** abas, colunas e chaves da Config que faltam; nunca apaga dados.
3. **Implantar > Gerenciar implantações** > lápis > Versão: **Nova versão** > **Implantar**. A URL continua a mesma.

## Como a segurança funciona

- **Jogadores** só leem nome, camisa, sexo, posição e tipo. Nota, nascimento, altura, idade aproximada e apelidos nunca saem na leitura pública.
- **Cadastro do jogador:** ao criar o cadastro, ou ao tocar em "Sou eu" num cadastro do seed, o celular recebe um código guardado só nele.
  - A planilha guarda só o hash desse código (coluna `token_hash`). Só esse celular, ou o organizador, edita aquele cadastro.
  - "Sou eu" só funciona em cadastros que ainda não estão ligados a nenhum celular. Se alguém pegar o cadastro errado, abra o jogador no Perfil (modo organizador) e marque **Desligar do celular atual**.
- **Organizador:** salvar presença, montar times e editar tipo, nota e apelidos exigem o `ADMIN_PIN`.
  - Depois de 20 PINs errados em 15 minutos, as ações de organizador ficam bloqueadas por 15 minutos.
  - Para trocar o PIN, edite a propriedade. Os celulares com o PIN antigo saem do modo organizador sozinhos.
- **Escrita:** tudo que chega é validado (sexo, posição, datas, altura de 100 a 230 cm, número de 0 a 99, nota de 1 a 5). Textos que começam com `=`, `+`, `-` ou `@` não viram fórmula. Cadastros públicos têm limite de 30 por hora.

## API

`GET ?acao=publico&data=aaaa-mm-dd`: config, jogadores (campos públicos), domingo, presenças, times e jogos do dia.

`GET ?acao=ranking&data=aaaa-mm-dd`: ranking do mês e da temporada (pontos, aces, vitórias e partidas; sem nota). Fica 10 minutos em cache e é refeito quando chegam jogos novos.

`POST` (corpo JSON, `Content-Type: text/plain`), sempre com `acao`:

| acao | campos | quem |
|---|---|---|
| `admin_dados` | `pin`, `data` | organizador: tudo do dia, com notas, mais os times do domingo anterior |
| `salvar_jogador` | `jogador` (+ `pin` ou `token`) | cria (público ou organizador) ou edita (dono ou organizador) |
| `reivindicar` | `id` | liga um cadastro sem dono a este celular |
| `meu_perfil` | `id`, `token` | dados do próprio cadastro |
| `salvar_presencas` | `pin`, `data`, `jogador_ids` | organizador |
| `salvar_times` | `pin`, `data`, `times` (`[[id,…],…]`) | organizador |
| `sincronizar` | `pin`, `data`, `partidas`, `excluir` | organizador: placar em lote (veja abaixo) |
| `encerrar_domingo` | `pin`, `data` | organizador: recalcula as notas, grava na aba Notas e marca o domingo como encerrado |
| `caixa` | `pin`, `mes` (aaaa-mm), `data` | organizador: linhas de Mensalista e Avulso do caixa no mês e na semana do domingo |
| `registrar_pagamento` | `pin`, `id`, `categoria` (`Mensalista`/`Avulso`), `referencia` (aaaa-mm ou aaaa-mm-dd), `valor`, `forma` (`PIX`/`Dinheiro`), `jogador_id` ou `nome` | organizador: acrescenta uma linha no caixa |
| `desfazer_pagamento` | `pin`, `id` | organizador: apaga do caixa uma linha gravada pelo app |

`meu_perfil` também devolve `caixa`: `{hoje, linhas, presencas}` só com as linhas do próprio jogador, para o Perfil mostrar o que falta pagar.

Resposta: `{"ok":true, …}` ou `{"ok":false, "erro":"mensagem"}`.

### Placar (`sincronizar`)

O celular manda cada jogo inteiro: `{id, seq, time_a, time_b, alvo, inicio, fim, lances:[{id, time, jogador_id, tipo, criado_em}]}`.
- O script substitui o jogo com o mesmo `id` na aba Partidas e todos os lances dele na aba Lances. Reenviar o mesmo lote não duplica nada, e lances desfeitos somem.
- Os pontos e o vencedor são recalculados no script a partir dos lances.
- `excluir` é uma lista de ids de jogos a apagar, com os lances.
- Cada lance é um ponto para `time`, o número do time que pontuou. Os tipos são `ataque`, `bloqueio`, `ace`, `erro` e `erro_adversario`.
  - Em `erro`, `jogador_id` é quem errou, que é do outro time.
  - Em `erro_adversario` não há jogador.

## Caixa (planilha financeira)

A aba **Caixa** do app (só organizador) mostra quem já pagou a mensalidade do mês e o avulso do domingo, gera a cobrança para o grupo e lança cada recebimento direto na planilha do caixa.
No **Perfil**, cada jogador vê o que falta pagar (mensalidade do mês ou domingos como avulso) com a chave Pix e o Pix copia e cola já com o valor.

**Como ligar (uma vez):**
1. Abra a planilha do caixa e copie o id dela da URL: `docs.google.com/spreadsheets/d/`**`ESTE_TRECHO`**`/edit`.
2. No Apps Script do app: **Configurações do projeto > Propriedades do script > Adicionar propriedade**:
   - `FINANCEIRO_ID` = o id copiado.
   - (Opcional) `FINANCEIRO_ABA`, se a aba do livro-caixa não se chamar `Dados`.
3. Cole o `Code.gs` e o `Setup.gs` novos e rode `configurarPlanilha`. O Google pede autorização de novo, porque agora o script também abre a planilha do caixa. No registro deve aparecer `Caixa: planilha financeira ligada.`
4. Na aba **Config** da planilha do app, preencha:
   - `pix_chave`: a chave Pix (telefone com +55, e-mail, CPF só com números ou chave aleatória).
   - `pix_nome` e `pix_cidade`: nome do recebedor e cidade, como no banco. Com os três, o app gera o Pix copia e cola com o valor.
   - `valor_mensalidade` e `valor_avulso`: valores sugeridos (dá para mudar na hora de cobrar).
5. Publique uma **nova versão** (Implantar > Gerenciar implantações > lápis > Nova versão).

**Como o app lê e grava:**
- Fonte da verdade: a aba Dados (Data, Operação, Valor, Responsável, Categoria, Forma de Pagamento, Ano-Mês, Ano). As colunas são achadas pelo nome do cabeçalho.
- **Mensalidade paga:** existe linha com Categoria `Mensalista` e o nome da pessoa naquele mês.
- **Avulso pago:** existe linha com Categoria `Avulso` e o nome da pessoa no domingo ou até 6 dias depois. Os avulsos de cada domingo vêm da presença salva na aba Lista (quem não é mensalista).
- **Nome:** vale o campo "Nome na planilha do caixa" do cadastro (Perfil, modo organizador), o nome ou os apelidos. Os pagamentos novos são lançados com o "Nome na planilha do caixa" ou, se vazio, com o nome. Assim as tabelas dinâmicas continuam agrupando a pessoa na mesma linha (ex.: Roberto → `Robertinho`).
- **Ao tocar em Recebi:** o app acrescenta uma linha no fim da aba, copiando formato e fórmulas (Operação, Ano-Mês, Ano) da linha de cima. A Data é a do domingo (avulso) ou hoje (mensalidade; se for de outro mês, o 1º ou o último dia daquele mês, para cair no Ano-Mês certo).
- Na primeira gravação o app cria a coluna **ID app** no fim do cabeçalho. Só as linhas com id podem ser desfeitas pelo app; as lançadas à mão nunca são apagadas.
- Pagamento repetido (mesmo nome, mesmo mês ou mesmo domingo) é recusado.

## Nota (aba Notas)

Ao encerrar o domingo, o script grava uma linha por jogador ativo: `data`, `partidas` (nos últimos 8 domingos com jogos), `desempenho`, `nota_calculada` (percentil, separado por sexo) e `nota_final`.
- Recalcular o mesmo domingo substitui as linhas daquela data.
- A `nota_final` mais recente é a que o Equilibrar usa. Sem ela, vale a `nota_admin`.
- Ela muda no máximo `nota_variacao_max` (0,5) por semana, inclusive quando você muda a `nota_admin`.
- Pesos e limites ficam na aba Config: `peso_*`, `bonus_vitoria`, `domingos_janela`, `nota_percentis`, `nota_partidas_min/max`, `nota_peso_calc_meio/alto` e `nota_variacao_max`.
- `temporada_inicio` (aaaa-mm-dd) define o começo da temporada no ranking. Vazio = 1º de janeiro.

## Abas do placar

- **Times:** os times de cada domingo. `time_num` 0 é quem começou no revezamento.
- **Partidas:** um jogo por linha, com `alvo`, `gatilho` e `desempate` (as regras daquele jogo).
- **Escalacoes:** quem estava em quadra em cada partida (`time` A ou B). É ela que conta para vitórias, estatísticas e nota.
- **Revezamentos:** cada troca entre partidas (`sai_jogador_id`, `entra_jogador_id`; um dos dois pode ficar vazio quando alguém só sai ou só entra).

## Atualizando para as regras novas (desempate, revezamento, escalação por partida)

**Faça isto antes de publicar o site novo.** O app novo manda o revezamento e as escalações; um script antigo ignoraria esses dados.

1. Cole o `Code.gs`, o `Setup.gs` e o `Nota.gs` novos e salve.
2. Rode `configurarPlanilha`. Ela:
   - cria as abas `Escalacoes` e `Revezamentos`;
   - acrescenta `gatilho` e `desempate` em Partidas;
   - acrescenta `gatilho_desempate` e `pontos_desempate` na Config;
   - troca `pontos_partida` de 15 para 11, **só se ainda estiver 15**.
3. Publique uma **nova versão** (Implantar > Gerenciar implantações > lápis > Nova versão).

Não é preciso apagar nada:
- A coluna `posicao` da aba Jogadores e a chave `times` da Config deixam de ser usadas. Pode apagá-las se quiser.
- Jogos antigos, sem escalação salva, continuam contando pelos times do domingo.

## Atualizando da fase 2 para a fase 3

Crie o arquivo `Nota` com o `Nota.gs`, cole o `Code.gs` e o `Setup.gs` novos, rode `configurarPlanilha` (acrescenta `temporada_inicio` na Config) e publique uma **nova versão**.

## Atualizando da fase 1 para a fase 2

Cole o `Code.gs` e o `Setup.gs` novos, rode `configurarPlanilha` de novo e publique uma **nova versão**.
Isso marca como texto as colunas de data e hora das abas Partidas e Lances, para a planilha não convertê-las.
