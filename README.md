# Cinelog: Plataforma de Filmes Distribuída

> **Estudantes:** Daniella Vitória Schmidt e Yuliangel Herrera  
> **Disciplina:** Aplicações Distribuídos  
> **Ambiente Recomendado:** VS Code

---

## Sumário
1. [Sobre o Projeto](#sobre-o-projeto)
2. [Funcionalidades](#funcionalidades)
3. [Tecnologias Utilizadas](#tecnologias-utilizadas)
4. [Arquitetura do Sistema](#arquitetura-do-sistema)
5. [Estrutura de Pastas](#estrutura-de-pastas)
6. [Modelo Conceitual (MER)](#modelo-conceitual-mer)
7. [Como Executar o Projeto](#como-executar-o-projeto)
8. [Como este projeto demonstra Sistemas Distribuídos](#como-este-projeto-demonstra-sistemas-distribuídos)
9. [Limitações Conhecidas](#️-limitações-conhecidas)
10. [Créditos](#créditos)

---

## Sobre o Projeto
O **Cinelog** é uma plataforma web para registro e catalogação de filmes, inspirada em aplicações como o Letterboxd. O sistema permite que usuários criem contas, avaliem filmes, mantenham um diário de sessões, criem listas personalizadas e gerenciem seus favoritos, além de contar com um painel administrativo completo para auditoria e análise de dados (analytics).

---

## Funcionalidades

### Conta e sessão
*   Cadastro e login por **nome de usuário ou e-mail** (o e-mail não diferencia maiúsculas).
*   Login no padrão **OAuth2 Password** (`POST /api/auth/token`), com **access token** JWT de 15 min e **refresh token** de 7 dias (rotação a cada renovação e detecção de reutilização).
*   **Sessão controlada pelo backend:** cada login cria uma sessão (`sid`) com limite de **30 min de inatividade**. Logout, inatividade e conta desativada encerram a sessão e revogam os tokens. O app renova o token sozinho e, ao perder a sessão, volta ao login com o aviso correspondente.
*   **Permissões por escopo (scopes):** `registros:*` para usuários e `admin:*` e `auditoria:read` para administradores. Sem login a API responde 401; sem permissão, 403.

### Catálogo
*   Home com destaques (em alta, populares, mais bem avaliados e em cartaz).
*   Busca por título com filtros de gênero, ano e ordenação (popularidade ou nota), inclusive quando há texto na busca.
*   Página do filme com sinopse, elenco, direção e gêneros. Um filme inexistente mostra "Filme não encontrado".
*   **Modo degradado:** se o TMDB estiver indisponível (ou a chave for inválida), a busca e a home usam os filmes já salvos no banco local e exibem um aviso.

### Registro de filmes
*   **Visto, Curtir e Watchlist** na página do filme. Avaliar um filme marca como visto e o tira da watchlist.
*   **Diário com nota (0,5 a 5), review e curtida:**
    *   **Editar registro** altera o registro mais recente.
    *   **Registrar de novo** cria uma nova entrada no diário (assistiu outra vez).
    *   **Remover avaliação** apaga todos os registros do filme, com confirmação. O filme continua marcado como visto.
*   **Só filmes já lançados** podem ser marcados como vistos, avaliados ou curtidos (a Watchlist aceita também os que ainda vão estrear).
*   Um filme com registros no diário não pode ser desmarcado como visto. É preciso remover os registros antes.

### Perfil
*   Bio, avatar (URL) e até **4 filmes favoritos**.
*   Contadores de filmes vistos, watchlist, listas e nota média, mais o histograma das notas.
*   **Abas:**
    *   **Perfil:** favoritos, avaliados recentemente e diário recente. No diário, cada entrada pode ser excluída individualmente.
    *   **Atividade:** linha do tempo com todas as ações (assistiu, avaliou, curtiu, adicionou à watchlist, criou ou alimentou listas).
    *   **Filmes:** todos os filmes vistos, sem repetição e com a nota mais recente.
    *   **Curtidos:** todos os filmes curtidos.
    *   **Watchlist:** filmes guardados para ver.
    *   **Listas:** criar, abrir, remover filmes e excluir listas. Os filmes são adicionados pela página de cada filme.

### Painel administrativo (`/admin`)
*   Dashboard com indicadores, séries diárias, rankings, mapa de calor de atividade e falhas de login por IP e por conta.
*   Histórico de logins (sucesso e falha, com IP e navegador), usuários, listas, auditoria e erros, atividades e exportação em CSV.
*   Desativar e reativar usuários, alterar o papel (usuário/admin) e excluir listas. As ações destrutivas pedem confirmação e ficam registradas na auditoria.
*   **Auditoria de sessão (`GET /api/auditoria`, escopo `auditoria:read`):** login, falha de login, refresh, logout, sessão expirada, acesso negado e ações sobre os registros, sempre com o `sid`.

### Experiência
*   Confirmações e avisos com diálogos e *toasts* próprios do app, sem `alert()`/`confirm()` do navegador.

---

## Tecnologias Utilizadas

### **Backend**
*   **Flask + SQLAlchemy + Pydantic + PyJWT:** Flask foi escolhido por ser leve e explícito (blueprints, serviços). O Pydantic é usado para validação rigorosa de entradas, enquanto o JWT (access token curto + refresh token) faz a autenticação, e as sessões ficam no banco, o que mantém a API escalável e permite revogar o acesso.
*   **PostgreSQL:** Banco de dados relacional (utiliza SQLite em ambiente de testes).
*   **Cache:** Sem Redis. O cache é feito em memória (TTL de 10 minutos) e em banco (filmes sincronizados por 7 dias), o que é suficiente para o porte do projeto.

### **Frontend**
*   **React + TypeScript + Vite:** Uma Single Page Application (SPA) independente.
*   **CSS Próprio (Design System):** O CSS foi escrito manualmente para reproduzir um visual cinematográfico (paleta de cores fixa, pôsteres 2:3, sem gradientes e sem emojis), garantindo alta performance e acessibilidade (WCAG).

---

## Arquitetura do Sistema

O projeto é dividido em processos independentes que se comunicam via rede.

```text
React (5173) --HTTP/JSON--> Flask API (5000) --SQL--> PostgreSQL
                                  |
                                  +--HTTPS--> TMDB (chave API exclusiva no backend)
```

*   **Desacoplamento:** O frontend nunca acessa o banco ou o TMDB diretamente. A API Flask atua como o único ponto de acesso seguro.
*   **Integração Externa:** A comunicação com a API do TMDB é isolada, com tratamento de timeout e degradação graciosa (se o TMDB cair, a aplicação continua funcionando com o banco local).

---

## Estrutura de Pastas

```text
cinelog/
├── backend/
│   ├── app/
│   │   ├── __init__.py      # App factory, tratamento de erros, logs JSON
│   │   ├── models.py        # Modelos do SQLAlchemy
│   │   ├── schemas.py       # Validações com Pydantic
│   │   ├── security.py      # JWT, refresh, sessões, scopes e auditoria
│   │   ├── seed.py          # Script para popular o banco inicial
│   │   ├── routes/          # Controladores (auth, movies, me, admin, auditoria)
│   │   └── services/        # Integração externa (tmdb.py)
│   ├── tests/               # Testes unitários e de integração
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── pages/           # Home, Films, Film, Auth, Profile, Admin
│   │   ├── components/      # Componentes reutilizáveis (Poster, Charts, ReviewModal, Feedback etc.)
│   │   ├── api.ts           # Cliente HTTP para consumo da API
│   │   └── auth.tsx         # Contexto de autenticação
│   └── package.json
└── docker-compose.yml       # Orquestração dos containers
```

---

## Modelo Conceitual (MER)

```mermaid
erDiagram
  USERS ||--o{ RATINGS : "avalia (diário)"
  USERS ||--o{ LIKES : "curte filmes"
  USERS ||--o{ WATCHLIST : guarda
  USERS ||--o{ WATCHED : "marca como visto"
  USERS ||--o{ FAVORITES : "escolhe (máx. 4)"
  USERS ||--o{ LISTS : cria
  USERS ||--o{ ACTIVITIES : gera
  USERS ||--o{ AUDIT_LOGS : "age como admin"
  MOVIES ||--o{ RATINGS : recebe
  MOVIES ||--o{ LIKES : recebe
  MOVIES ||--o{ WATCHLIST : "está em"
  MOVIES ||--o{ WATCHED : "visto por"
  MOVIES ||--o{ FAVORITES : "favorito de"
  LISTS ||--o{ LIST_ITEMS : contém
  MOVIES ||--o{ LIST_ITEMS : "aparece em"
  MOVIES }o--o{ GENRES : "movie_genres"
  MOVIES ||--o{ ACTIVITIES : referencia
```

---

## Como Executar o Projeto

### Pré-requisitos
*   Python 3.10+
*   Node 20+
*   Docker (opcional, para execução via containers)
*   **Chave TMDB:** Crie uma conta em [themoviedb.org](https://www.themoviedb.org/), acesse Configurações > API e copie a *API Key (v3)*.

> ⚠️ **Aviso de Migração Importante:** Devido a alterações recentes no banco (adição de `avatar_url`, `liked` e remoção de restrição única em `ratings`), se você possui um banco antigo, **você deve deletá-lo** para que o SQLAlchemy recrie a estrutura corretamente (o projeto não utiliza Alembic).
> Execute: `rm backend/instance/cinelog.db`

### Opção 1: Via Docker Compose
```bash
TMDB_API_KEY=sua_chave docker compose up --build
```
No PowerShell: `$env:TMDB_API_KEY="sua_chave"; docker compose up --build`. Depois acesse `http://localhost:5173`.

### Opção 2: Execução Manual (dois terminais)

**Terminal 1: backend**

Windows (PowerShell):
```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env          # edite o .env e informe TMDB_API_KEY
$env:DATABASE_URL="sqlite:///cinelog.db"   # opcional: SQLite local, sem Postgres
$env:TMDB_API_KEY="sua_chave"
python -m flask --app wsgi init-db         # cria as tabelas e o seed
python -m flask --app wsgi run --port 5000
```

Linux/Mac:
```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # edite o .env e informe TMDB_API_KEY
export $(grep -v '^#' .env | xargs)
flask --app wsgi init-db
flask --app wsgi run --port 5000
```

**Terminal 2: frontend**
```bash
cd frontend
npm install
npm run dev
```
Acesse `http://localhost:5173`. O frontend encaminha `/api` para a API em `localhost:5000`.

### Variáveis de ambiente
| Variável | Padrão | Função |
|---|---|---|
| `TMDB_API_KEY` | (vazio) | Chave do TMDB; sem ela o app usa o banco local |
| `DATABASE_URL` | `sqlite:///cinelog.db` | Banco de dados |
| `SECRET_KEY` | `dev-secret-change-me` | Assinatura dos JWT (**troque em produção**) |
| `ACCESS_MINUTES` | 15 | Validade do access token |
| `REFRESH_DAYS` | 7 | Validade do refresh token |
| `INACTIVITY_MINUTES` | 30 | Limite de inatividade da sessão |
| `CORS_ORIGINS` | `http://localhost:5173` | Origens permitidas |
| `AUTO_INIT` | 1 | Cria as tabelas ao iniciar |

### Inicialização do Banco
Com `AUTO_INIT=1` a API cria as tabelas e o seed ao iniciar. Com vários workers (gunicorn) use `AUTO_INIT=0` e rode `flask --app wsgi init-db` antes. O Docker já faz isso.

> **Banco já existente:** `init-db` só **adiciona tabelas novas** (como `sessions` e `refresh_tokens`) e não altera as existentes. Se aparecer "Erro interno" ao criar conta ou entrar, rode `init-db` de novo ou apague o banco (`backend/instance/cinelog.db`) para recriá-lo do zero.

### Credenciais de Demonstração
*   **Admin:** Usuário `admin` | Senha `admin12345` *(Acesse o painel em `/admin`)*
*   **Usuário Padrão:** Usuário `demo` | Senha `demo12345`

### Testes e Documentação
*   **Testes do Backend:** `cd backend && pytest`
*   **Documentação da API:** `http://localhost:5000/api/docs` (lista em JSON de todas as rotas, com métodos e descrição)

---

## Como este projeto demonstra Sistemas Distribuídos

*   **Processos Independentes:** Frontend, API e Banco de Dados rodam como processos separados, comunicando-se via HTTP/REST e SQL. Eles podem facilmente ser hospedados em máquinas diferentes apenas alterando `API_URL`, `DATABASE_URL` e `CORS_ORIGINS`.
*   **Integração com Serviço Externo (TMDB):** Isolada em `services/tmdb.py`, com timeout e tratamento de falhas (HTTP 502 padronizado).
*   **Degradação Graciosa:** Se a API do TMDB cair, as rotas de home, busca e filmes salvos continuam funcionando perfeitamente puxando dados do banco local.
*   **Persistência Centralizada:** Uso do PostgreSQL compartilhado. Como o estado da sessão fica no banco (e não na memória do processo), qualquer instância da API valida o mesmo token, o que permite escalar horizontalmente (ex.: Gunicorn com vários workers).
*   **Observabilidade:** Logs estruturados em JSON por requisição, trilha de auditoria e registro de erros consultáveis diretamente no painel admin.
*   **Segurança:** senhas com hash (Werkzeug), RBAC (usuário/admin) com escopos por rota, OAuth2 Password, refresh token com rotação (só o hash é guardado), sessão com limite de inatividade, auditoria de eventos e validação de entrada com Pydantic.

---

## ⚠️ Limitações Conhecidas
1.  **Migrações de Banco:** O projeto usa `db.create_all()` em vez de ferramentas como Alembic. Alterações futuras no `models.py` exigirão exclusão manual do banco de dados no ambiente de desenvolvimento.
2.  **Cache em Memória:** O cache em memória é por processo. Se a API for escalada para múltiplos workers, cada um terá seu próprio cache (o cache em banco mitiga esse problema para os filmes do TMDB).
3.  **Tokens no `localStorage`:** o refresh token fica no navegador, o que é simples para o projeto, mas um cookie `HttpOnly` seria mais seguro em produção.
4.  **Testes só no backend:** O backend tem testes automatizados (`pytest`); o frontend é validado apenas pela checagem de tipos e pelo build (`npm run build`), sem testes de interface.

---

## Equipe e repositório
*   Daniella Vitória Schmidt
*   Yuliangel Herrera
*   Repositório: _cole aqui a URL do GitHub_

## Créditos
*   Dados e imagens: [The Movie Database (TMDB)](https://www.themoviedb.org)