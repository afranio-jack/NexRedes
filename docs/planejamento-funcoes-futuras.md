# Planejamento de funcionalidades futuras

Este documento reúne funcionalidades de menor urgência para avaliação e planejamento. São propostas, não funcionalidades já implementadas.

## 1. Informar andar e bloco da sala

- Adicionar ao formulário de salas os campos **Andar** e **Bloco**.
- O andar deve aceitar somente números, ser obrigatório e ter o **1º andar** como valor padrão.
- O bloco deve ser um campo de texto livre e opcional.
- Exibir andar e bloco nos detalhes e nas etiquetas da sala.
- Validar os dados no servidor e usar os campos como filtros indexados quando houver muitas salas.

## 2. Organizações e acesso compartilhado à rede

- Permitir que uma pessoa usuária participe de várias organizações, seja criando uma ou sendo adicionada a uma existente.
- Os dados da rede devem pertencer à organização, não ficar isolados por usuário.
- Cada organização terá uma rede, que pode ser segmentada em diferentes VLANs; não haverá várias redes independentes dentro da mesma organização.
- Permitir convidar integrantes por meio de um link com token único e temporário.
- Definir os seguintes níveis de acesso:
  - **Administrador:** pode editar a rede e promover outros integrantes a administradores.
  - **Usuário comum:** pode visualizar a rede e registrar reclamações sobre possíveis erros nas conexões.
  - **Convidado:** recebe acesso temporário por link com token e pode visualizar e reclamar sobre a conexão a que o link dá acesso.
- Ao registrar uma reclamação sobre uma conexão, solicitar o computador, o ponto de rede, a sala e a descrição do erro.
- Permitir que administradores respondam às reclamações, marquem-nas como resolvidas ou as descartem.
- Definir com mais detalhe quem pode criar e excluir organizações; a criação de uma organização deve atribuir o papel de administrador à pessoa criadora.
- Usar papéis e permissões verificadas no servidor para todas as operações.
- Armazenar convites com token aleatório e seguro, guardar somente o hash do token e permitir expiração, revogação e uso limitado.
- Impedir que um convidado consulte dados além da conexão autorizada pelo link ou pelo QR code.
- Testar o isolamento de dados entre organizações e a promoção ou remoção de membros.
- Preparar o modelo de banco com chaves estrangeiras, índices e relações claras entre organização, membro, papel, rede, VLAN e dados da rede.
- Paginar membros, convites e reclamações; não carregar grandes volumes em uma única consulta.
- Auditar criação e exclusão de organizações, convites, alteração de papéis e ações administrativas sobre reclamações.

## 3. Visualizar a topologia da rede

- Criar uma página para visualizar graficamente a topologia da rede.
- Mostrar salas, switches, roteadores, dispositivos, pontos de acesso (APs) e conexões.
- Organizar os elementos automaticamente; não será necessário mover elementos manualmente.
- Exibir poucas informações inicialmente e permitir que a pessoa usuária clique em um objeto para expandir e consultar mais detalhes e suas conexões.
- Permitir filtrar a visualização por sala, bloco e andar.
- Incluir recursos para ampliar/reduzir, pesquisar dispositivos e exportar ou imprimir o diagrama.
- Representar os APs na topologia, mas não desenhar as conexões Wi-Fi dos dispositivos.
- Buscar na API apenas os objetos necessários ao filtro ou à expansão solicitada.
- Usar paginação, limites e cache apropriado para filtros pesquisados com frequência.
- Evitar enviar ao navegador dados ou conexões de outra organização.
- Tratar redes grandes com carregamento sob demanda em vez de montar o diagrama completo em uma única requisição.

## 4. Gerar QR codes para etiquetas

- Incluir um QR code único na etiqueta de cada item.
- Ao ler o código, abrir a página de detalhes da sala, dispositivo ou conexão identificada e permitir registrar uma reclamação sobre erros naquela conexão.
- Para quem não estiver autenticado, oferecer acesso de convidado limitado à visualização e a reclamações sobre a conexão correspondente ao QR code.
- Se a pessoa estiver autenticada e tiver acesso à organização, disponibilizar os recursos permitidos pelo papel dela.
- Manter o endereço do QR code estável: renomear ou excluir o item não deve invalidar o código. Se o item tiver sido removido, a página deve informar que ele não está mais disponível, sem revelar dados de outra organização.
- A geração do QR code deve fazer parte da criação/impressão da etiqueta.
- Usar identificadores aleatórios ou não sequenciais no QR code; não usar IDs internos previsíveis como mecanismo de autorização.
- Separar o QR code de um link de convite temporário: o código identifica o item, enquanto o acesso continua controlado pela sessão ou pelo token de convidado.
- Validar no servidor o item, a organização e o tipo de acesso antes de mostrar detalhes ou aceitar reclamações.
- Proteger o registro de reclamações contra spam e abuso com limite de frequência.

## 5. Registrar conexão Wi-Fi nos dispositivos

- Permitir indicar o Wi-Fi como tipo de conexão de um dispositivo, sem registrar SSID ou credenciais.
- Não armazenar senhas de Wi-Fi.
- Não desenhar as conexões sem fio dos dispositivos na topologia; os pontos de acesso (APs) devem continuar aparecendo como elementos da rede.

## Requisitos gerais de segurança e escalabilidade

- Aplicar isolamento por organização em cada consulta e operação no backend.
- Mantener autenticação HTTPS com cookies seguros, `HttpOnly`, `Secure` em produção e `SameSite`, além de proteção contra CSRF.
- Validar entradas, limitar o tamanho das requisições e proteger rotas sensíveis contra tentativas excessivas.
- Não confiar somente nas regras visuais da interface para controlar permissões.
- Registrar ações relevantes em auditoria, mantendo tokens, senhas e dados sensíveis fora dos logs.
- Criar índices para organização, filtros e relacionamentos usados pela topologia, salas e reclamações.
- Paginar listas e usar carregamento sob demanda para organizações e redes com muitos elementos.
- Monitorar desempenho, erros e crescimento da base de dados; executar migrações e backups com testes de restauração.
- Testar de forma contínua o isolamento entre organizações, os papéis de acesso e cenários de carga realistas.
