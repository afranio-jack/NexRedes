# Planejamento de funcionalidades do site

Este documento reúne as ideias para evolução do site e serve somente como registro de planejamento. Não descreve funcionalidades já implementadas.

## 1. Adaptar a interface para dispositivos móveis

- Suportar proporções verticais entre aproximadamente `19,5:9` e `20:9` (cerca de `9:19,5` a `9:20` em retrato).
- Priorizar layouts mais altos e estreitos, com conteúdo adaptável à largura da tela.
- Ajustar navegação, textos, botões e diagramas para celulares.
- Preservar o uso correto em tablets e computadores.
- Manter compatibilidade com as tecnologias já utilizadas pelo site.
- Utilizar uma identidade visual compatível com o design atual.
- Garantir que filtros, tabelas, diagramas e ações administrativas sejam utilizáveis em telas estreitas.
- Aplicar validações visuais e mensagens de erro no navegador sem substituir as validações obrigatórias da API.

## 2. Separar cada tela em um arquivo próprio

- Organizar todas as telas existentes em arquivos separados.
- Incluir a tela de apresentação, login, cadastro, dashboard e demais telas já existentes.
- Manter uma estrutura consistente para os arquivos e a navegação entre eles.
- Adaptar o roteamento atual sem trocar as tecnologias já utilizadas no projeto.
- Separar também a lógica de autenticação, autorização e dados para evitar que regras críticas fiquem apenas na interface.
- Preservar a compatibilidade das rotas existentes durante a reorganização.

## 3. Criar uma tela única de apresentação e boas-vindas

- Apresentar o propósito do site.
- Informar sobre o site em uma seção “Sobre o site”.
- Apresentar os colaboradores em uma seção “Colaboradores”.
- Disponibilizar um botão para acessar a tela de login.
- Disponibilizar uma opção para acessar a criação de conta, que já existe no projeto.
- Usar elementos visuais compatíveis com a identidade atual do site.
- Não mostrar dados privados ou rotas administrativas na tela pública.

## 4. Reorganizar o login e separar o dashboard

- Manter a tela de login já existente, porém reorganizada e em seu próprio arquivo.
- Separar o dashboard da tela de login.
- Após a autenticação bem-sucedida, direcionar o usuário para o dashboard separado.
- Manter a integração com a criação de conta já existente.
- Reaproveitar a autenticação e as tecnologias já implementadas.
- Preservar sessões com cookies seguros, `HttpOnly` e `Secure` em produção, além de proteção contra CSRF.
- Aplicar limite de tentativas de login e recuperação segura de senha.

## 5. Permitir conexões de switches entre salas diferentes

**Prioridade principal do planejamento.**

- Ampliar o campo existente de seleção de switches.
- Permitir selecionar switches pertencentes a salas diferentes da sala atual.
- Manter a seleção atual de switches de outras origens compatível com o formulário existente.
- Representar as novas conexões no diagrama da rede.
- Indicar visualmente as salas dos switches conectados.
- Permitir identificar claramente o switch e a sala de origem e o switch e a sala de destino.
- Validar a seleção antes de criar ou confirmar a conexão.
- Garantir que a implementação funcione no celular, tablet e computador.
- Validar no servidor que os dois switches existem, pertencem à organização autorizada e podem ser conectados.
- Carregar portas e conexões com paginação ou consultas específicas para evitar o carregamento desnecessário da rede inteira.

## Requisitos gerais de segurança e escalabilidade

- Autorizar toda operação no servidor, verificando sessão, organização e permissão do usuário em cada requisição.
- Nunca considerar o bloqueio visual da interface como uma medida suficiente de segurança.
- Validar tamanho, tipos e relações de todos os dados enviados à API.
- Limitar o tamanho de corpos de requisição, uploads e frequência de chamadas sensíveis.
- Usar consultas parametrizadas e índices para filtros, organização, sala, equipamento e conexão.
- Registrar ações administrativas e alterações relevantes em um histórico de auditoria, sem salvar tokens ou senhas nos logs.
- Fazer migrações, backups e testes de restauração antes do crescimento do volume de dados.
- Monitorar erros, latência e uso do banco para acompanhar o crescimento do uso real.
- Testar explicitamente o isolamento entre organizações e o acesso de usuários comuns e convidados.
