# Planejamento de funcionalidades futuras

Este documento reúne funcionalidades de menor urgência para avaliação e planejamento. São propostas, não funcionalidades já implementadas.

## 1. Informar andar e bloco da sala

- Adicionar ao formulário de salas os campos **Andar** e **Bloco**.
- O andar deve aceitar somente números, ser obrigatório e ter o **1º andar** como valor padrão.
- O bloco deve ser um campo de texto livre e opcional.
- Exibir andar e bloco nos detalhes e nas etiquetas da sala.
- Validar os dados no servidor e usar os campos como filtros indexados quando houver muitas salas.

## 2. Organizações e acesso compartilhado à rede

- Não exigir que uma conta pertença a uma organização. Qualquer pessoa com conta pode criar uma organização ou participar de uma ou mais organizações existentes.
- A pessoa que cria uma organização recebe o cargo exclusivo de **Proprietário**.
- Somente o Proprietário pode excluir a organização por completo.
- O Proprietário pode transferir esse cargo para um Administrador existente. Após a transferência, a pessoa anterior passa a ser Administradora e pode retomar a propriedade sem aprovação durante duas horas. Depois desse prazo, somente o novo Proprietário pode transferi-la novamente.
- Não permitir que outra pessoa altere ou remova o cargo do Proprietário.
- Os dados da rede devem pertencer à organização, não ficar isolados por usuário.
- Cada organização terá uma rede, que pode ser segmentada em diferentes VLANs; não haverá várias redes independentes dentro da mesma organização.
- Definir os seguintes cargos e permissões:
  - **Proprietário:** tem as permissões de Administrador, é o único cargo desse tipo na organização e pode transferir a propriedade ou excluir a organização.
  - **Administrador:** pode editar a rede, alterar os cargos dos integrantes (exceto o do Proprietário), remover integrantes (exceto o Proprietário), gerar convites, consultar e tratar reclamações e acessar o painel do administrador.
  - **Técnico de TI:** pode editar salas, racks, equipamentos, portas, VLANs e etiquetas; consultar erros e reclamações; e responder, resolver ou descartar reclamações. Não pode acessar o painel do administrador nem executar as funções exclusivas de Administrador ou Proprietário.
  - **Usuário comum:** pode visualizar a rede. Qualquer pessoa, com ou sem conta, pode enviar uma reclamação anônima pela página pública de um QR code.
  - **Convidado:** recebe acesso de leitura à rede da organização por três horas, contadas a partir da confirmação do convite; não pode editar dados nem gerenciar reclamações.
- Incluir no painel do administrador a alteração de cargos predefinidos, a remoção de integrantes, a geração de convites e o histórico de auditoria e versões. Não permitir que convites atribuam os cargos de Administrador ou Técnico de TI; esses cargos são atribuídos manualmente após a entrada na organização.
- Disponibilizar a gestão de reclamações fora do painel do administrador, para que Técnicos de TI também possam consultá-las e tratá-las.
- Permitir que Proprietários e Administradores gerem links de uso único para adicionar uma conta à organização. O link pode conceder Usuário comum, sem expiração da associação, ou Convidado, com acesso de leitura por três horas.
- Fazer cada link de convite expirar cinco minutos após a geração se ninguém clicar nele e confirmar a entrada na organização. Se a pessoa não estiver autenticada, direcioná-la à tela de login; após autenticar, ela confirma a associação. Para o cargo Convidado, iniciar o período de acesso de três horas após essa confirmação. Consumir o link após a confirmação.
- Manter o QR code separado do convite de organização: o QR code não adiciona a pessoa à organização nem concede um cargo.
- Permitir reclamações anônimas sem login pela página de um QR code. Vincular a reclamação ao item identificado e solicitar somente a descrição. Após o envio, mostrar uma confirmação, sem oferecer consulta de andamento à pessoa que reclamou.
- Não verificar o conteúdo das reclamações na primeira versão. Somente Técnicos de TI, Administradores e Proprietários podem consultar e responder, resolver ou descartar reclamações.
- Registrar no histórico de auditoria as alterações da rede, dos cargos, dos integrantes, dos convites e das reclamações, incluindo o objeto alterado, os valores anteriores e novos, quem fez cada alteração e quando. Permitir que Administradores e Proprietários consultem o histórico e restaurem a rede inteira ou itens selecionados, com prévia e confirmação; manter o histórico original e registrar cada restauração.
- Manter o histórico detalhado e as versões restauráveis por 12 meses.
- Usar papéis e permissões verificadas no servidor para todas as operações.
- Armazenar convites com token aleatório e seguro, guardar somente o hash do token e permitir expiração, revogação e uso limitado.
- Limitar o acesso público por QR code às informações básicas do item; se a pessoa autenticada pertencer à organização, aplicar as permissões do cargo dela.
- Testar o isolamento de dados entre organizações e a promoção ou remoção de membros.
- Preparar o modelo de banco com chaves estrangeiras, índices e relações claras entre organização, membro, papel, rede, VLAN e dados da rede.
- Paginar membros, convites e reclamações; não carregar grandes volumes em uma única consulta.
- Auditar criação e exclusão de organizações, convites, transferência de propriedade, alteração de papéis, remoção de integrantes, reclamações e ações administrativas sobre a rede.

## 3. Visualizar a topologia da rede

- Criar uma página para visualizar graficamente a topologia da rede.
- Mostrar salas, switches, roteadores, dispositivos, pontos de acesso (APs) e conexões.
- Permitir que qualquer pessoa autenticada que pertença à organização consulte a topologia.
- Organizar os elementos automaticamente; não será necessário mover elementos manualmente.
- Exibir somente as salas inicialmente. Ao expandir uma sala, mostrar seus racks; ao expandir um rack, mostrar seu conteúdo; ao expandir um item, mostrar seus detalhes e tudo o que estiver conectado a ele.
- Permitir filtrar a visualização por sala, bloco e andar.
- Incluir recursos para ampliar/reduzir, pesquisar dispositivos e exportar ou imprimir o diagrama.
- Representar os APs na topologia, mas não desenhar as conexões Wi-Fi dos dispositivos.
- Buscar na API apenas os objetos necessários ao filtro ou à expansão solicitada.
- Usar paginação, limites e cache apropriado para filtros pesquisados com frequência.
- Evitar enviar ao navegador dados ou conexões de outra organização.
- Tratar redes grandes com carregamento sob demanda em vez de montar o diagrama completo em uma única requisição.

## 4. Gerar QR codes para etiquetas

- Incluir um QR code único nas etiquetas de pontos de rede, salas, dispositivos e conexões.
- Para quem não pertence à organização, abrir uma página pública com informações básicas do item identificado e um campo para enviar uma reclamação anônima.
- Exibir no QR code de um ponto o nome, a localização e o dispositivo que deveria estar conectado. Exibir no QR code de uma sala o nome, o andar e o bloco; no QR code de um dispositivo, o nome e o tipo; e no QR code de uma conexão, os identificadores dos dois lados e o código.
- Se a pessoa estiver autenticada e tiver acesso à organização, disponibilizar os recursos permitidos pelo papel dela.
- Manter o endereço do QR code estável: renomear ou excluir o item não deve invalidar o código. Se o item tiver sido removido, a página deve informar que ele não está mais disponível, sem expor dados internos.
- A geração do QR code deve fazer parte da criação/impressão da etiqueta.
- Usar identificadores aleatórios ou não sequenciais no QR code; não usar IDs internos previsíveis como mecanismo de autorização.
- Separar o QR code do link de convite à organização: o QR code identifica o item e não adiciona pessoas à organização.
- Validar no servidor o item, a organização e o tipo de acesso antes de mostrar detalhes ou aceitar reclamações.
- Mostrar uma confirmação após a reclamação; não exigir login nem oferecer consulta de andamento.

## 5. Registrar conexão Wi-Fi nos dispositivos

- Permitir indicar o Wi-Fi como tipo de conexão de um dispositivo, sem registrar SSID ou credenciais.
- Não armazenar senhas de Wi-Fi.
- Não desenhar as conexões sem fio dos dispositivos na topologia; os pontos de acesso (APs) devem continuar aparecendo como elementos da rede.

## 6. Tornar a pesquisa funcional

- Na tela inicial da organização, pesquisar em todas as telas e informações que a pessoa pode acessar; ao selecionar um resultado, abrir a tela e o item correspondentes.
- Nas outras telas, limitar a pesquisa às informações da sala atual.
- Pesquisar por termos relevantes ao contexto da tela, como nome e código da sala, prédio, rack, equipamento, modelo, endereço IP, ponto de rede e identificação da porta.
- Exibir os resultados em uma lista vertical. Permitir percorrê-la com as setas do teclado ou por rolagem em tela sensível ao toque e abrir um resultado ao selecioná-lo.
- Atualizar os resultados conforme a pessoa digita e permitir limpar a pesquisa facilmente.
- Combinar pesquisa com os filtros já disponíveis, preservando a seleção e os critérios de ordenação.
- Exibir estados claros para pesquisa vazia, nenhum resultado e erro ao carregar os dados.
- Garantir que os resultados respeitem a organização, a sessão e as permissões da pessoa usuária; em redes grandes, aplicar a pesquisa no servidor com paginação e limites apropriados.
- Adicionar testes para correspondências, ausência de resultados, combinação de filtros e isolamento dos dados.

## 7. Planejar posteriormente uma assistente de IA para organização da rede

- Deixar para um planejamento posterior a definição do escopo, das capacidades, do provedor, dos dados que podem ser processados e dos controles de segurança.
- Não presumir funcionalidades nem iniciar a implementação antes desse planejamento.

## Requisitos gerais de segurança e escalabilidade

- Aplicar isolamento por organização em cada consulta e operação no backend.
- Manter autenticação HTTPS com cookies seguros, `HttpOnly`, `Secure` em produção e `SameSite`, além de proteção contra CSRF.
- Validar entradas, limitar o tamanho das requisições e proteger rotas sensíveis contra tentativas excessivas.
- Não confiar somente nas regras visuais da interface para controlar permissões.
- Registrar ações relevantes em auditoria, mantendo tokens, senhas e dados sensíveis fora dos logs.
- Criar índices para organização, filtros e relacionamentos usados pela topologia, salas e reclamações.
- Paginar listas e usar carregamento sob demanda para organizações e redes com muitos elementos.
- Monitorar desempenho, erros e crescimento da base de dados; executar migrações e backups com testes de restauração.
- Testar de forma contínua o isolamento entre organizações, os papéis de acesso e cenários de carga realistas.
