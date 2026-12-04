# NexRedes

**NexRedes** é uma aplicação web para organização e controle de infraestrutura de redes. Ela permite gerenciar salas, racks, equipamentos, portas, pontos, testes, falhas, etiquetas e relatórios em uma interface administrativa responsiva.

## Demonstração

- Aplicação: https://nex-redes.vercel.app
- Repositório: https://github.com/afranio-jack/NexRedes

## Funcionalidades

- Gerenciamento de salas e racks
- Cadastro e organização de switches e patch panels
- Controle visual do estado das portas
- Vínculo entre portas de equipamentos e pontos de rede
- Registro e resolução de falhas
- Histórico de testes em portas e pontos
- Modelos de etiquetas e geração de etiquetas
- Relatórios com exportação em CSV, XLSX e JSON
- Importação de dados e backup/restauração
- Tema claro, escuro e automático
- Interface separada por usuário com sessão local

## Tecnologias

- React 18
- Vite 5
- JavaScript (sem TypeScript)
- CSS
- PostgreSQL / Neon
- Node.js
- Vercel

## Pré-requisitos

- Node.js 18 ou superior
- npm
- Uma instância PostgreSQL, como Neon

## Instalação

1. Clone o repositório:

```bash
git clone https://github.com/afranio-jack/NexRedes.git
cd NexRedes
```

2. Instale as dependências:

```bash
npm install
```

3. Crie o arquivo de ambiente:

```bash
cp .env.example .env
```

4. Configure a variável `DATABASE_URL` no arquivo `.env` com a URL de conexão do PostgreSQL:

```env
DATABASE_URL=postgresql://USUARIO:SENHA@HOST/BASE?sslmode=require
PORT=4173
```

> Nunca publique credenciais reais no repositório. Utilize o arquivo `.env`, que já está incluído no `.gitignore`.

## Executando o projeto

### Desenvolvimento

```bash
npm run dev
```

### Produção

```bash
npm run build
npm run start
```

### Pré-visualização da build

```bash
npm run preview
```

## Banco de dados

Os principais comandos disponíveis para migrations são:

```bash
# Executar migrations pendentes
npm run db:migrate

# Verificar o status das migrations
npm run db:status

# Simular migrations sem aplicar alterações
npm run db:dry-run

# Executar rollback
npm run db:rollback
```

## Testes

```bash
npm test
```

## Scripts disponíveis

| Comando | Descrição |
|---|---|
| `npm run dev` | Inicia o servidor de desenvolvimento do Vite |
| `npm run build` | Gera a versão de produção |
| `npm run preview` | Serve localmente a build de produção |
| `npm run start` | Inicia o servidor de aplicação |
| `npm run db:migrate` | Aplica migrations no banco |
| `npm run db:status` | Consulta o status das migrations |
| `npm run db:dry-run` | Simula as migrations |
| `npm run db:rollback` | Executa o rollback configurado |
| `npm test` | Executa os testes disponíveis |

## Estrutura do projeto

```text
api/          Integrações e endpoints da aplicação
public/       Arquivos estáticos públicos
server/       Servidor, banco de dados e migrations
src/          Código-fonte da interface React
  components/ Componentes organizados por funcionalidade
  utils/      Utilitários, armazenamento e regras de negócio
tests/        Arquivos de testes
```

## Implantação

O projeto está preparado para implantação na Vercel. As configurações de build e rotas estão definidas em:

- `vercel.json`
- `vite.config.js`

Defina `DATABASE_URL` nas variáveis de ambiente da plataforma de hospedagem.

## Contribuição

1. Crie uma branch a partir de `main`.
2. Faça as alterações no projeto.
3. Execute `npm run build` para validar a aplicação.
4. Abra uma Pull Request com uma descrição clara das mudanças.

Commits e interfaces devem seguir preferencialmente o português do Brasil.

## Licença

Este projeto ainda não possui uma licença definida.
