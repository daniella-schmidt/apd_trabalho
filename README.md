# Cinelog: Plataforma de Filmes Distribuída

> **Repositório:** https://github.com/daniella-schmidt/apd_trabalho  
> **Estudantes:** Daniella Vitória Schmidt e Yuliangel Herrera  
> **Disciplina:** Aplicações Distribuídas  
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

**Alternativa adotada:** a professora autorizou usar uma ideia diferente do exemplo de vendas e bibliotecas diferentes das do roteiro. Por isso o domínio é um diário de filmes (e não o CRUD de vendas) e a stack é Flask no backend e React no frontend (no roteiro: FastAPI e Streamlit). A evolução do roteiro até a **versão 9** foi mantida, como mostra a tabela abaixo.

### Correspondência com o roteiro (versões 1 a 9)

| Versão do roteiro | Tema | Onde está no Cinelog |
|---|---|---|
| 1 e 2 | CRUD em memória com `Lock`; API Key | Superadas: o código final da V9 do roteiro também não usa mais `Lock` nem API Key. A concorrência passa a ser tratada pelas transações do banco |
| 3 | Persistência com ORM | SQLAlchemy em `backend/app/models.py` (SQLite ou PostgreSQL) |
| 4 | Cadastro, hash de senha e JWT | `POST /api/auth/register`, `hash_pw` e `make_access` em `security.py` |
| 5 | Perfis (RBAC) | Campo `role` (`user`/`admin`) e `scopes_for()` em `security.py` |
| 6 | OAuth2 Password | `POST /api/auth/token` (formulário) e `GET /api/me` |
| 7 | Scopes e 401 x 403 | `auth_required(scopes=...)` e cabeçalho `WWW-Authenticate` |
| 8 | Refresh token, rotação, logout e contador de inatividade | `POST /api/auth/refresh` e `/logout`, `frontend/src/api.ts` (renovação e repetição após 401) e `IdleGuard.tsx` (contador) |
| 9 | Sessão (`sid`), inatividade no backend e auditoria | `UserSession`, `check_session`, tabela `audit_logs`, `GET /api/auditoria` (escopo `auditoria:read`) e `SessionInfo.tsx` |

**Adaptações ao domínio:** os escopos `registros:*` fazem o papel de `vendas:*`. No roteiro só o admin exclui vendas; aqui cada usuário pode excluir os **próprios** registros (diário, listas, watchlist), e o admin tem, além disso, os escopos `admin:*` e `auditoria:read`. A tabela `LogAuditoria` do roteiro corresponde a `audit_logs`: `usuario` = `actor_id`, `operacao` = `action`, `recurso`, `recurso_id`, `data_hora` = `created_at`, `resultado` e `detalhes` = `detail`.

## Funcionalidades

### Conta e sessão
*   Cadastro e login por **nome de usuário ou e-mail** (o e-mail não diferencia maiúsculas).
*   Login no padrão **OAuth2 Password** (`POST /api/auth/token`), com **access token** JWT de 15 min e **refresh token** de 7 dias (rotação a cada renovação e detecção de reutilização).
*   **Sessão controlada pelo backend:** cada login cria uma sessão (`sid`) com limite de **30 min de inatividade**. Logout, inatividade e conta desativada encerram a sessão e revogam os tokens. O app renova o token sozinho e, ao perder a sessão, volta ao login com o aviso correspondente (inatividade, refresh token expirado, refresh reutilizado ou conta desativada).
*   **Painel de sessão** no perfil (o limite de inatividade vem do backend no login), com o tempo restante de inatividade, do access token e do refresh token, e um aviso nos últimos 2 minutos antes de encerrar por inatividade.
*   **Permissões por escopo (scopes):** `registros:*` para usuários e `admin:*` e `auditoria:read` para administradores. Sem login a API responde 401; sem permissão, 403. O perfil do usuário lista o perfil e as permissões vigentes (`GET /api/me` devolve `scopes` e `scope_info`).

### Catálogo
*   Home com carrossel de destaques da semana (em alta, com populares como alternativa), sinopse, nota do TMDB e atalho para avaliar. O catálogo completo fica na aba Filmes.
*   Busca por título com filtros de gênero, ano e ordenação (popularidade ou nota), inclusive quando há texto na busca.
*   Página do filme com sinopse, elenco (até 12 nomes), direção e gêneros. Um filme inexistente mostra "Filme não encontrado".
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
*   Dashboard com indicadores, séries diárias, rankings, dispersão de avaliações x nota média, mapa de calor de atividade e falhas de login por IP e por conta.
*   Histórico de logins (sucesso e falha, com IP e navegador), usuários, listas, auditoria e erros, atividades e exportação em CSV.
*   Desativar e reativar usuários, alterar o papel (usuário/admin) e excluir listas. As ações destrutivas pedem confirmação e ficam registradas na auditoria.
*   **Auditoria (`GET /api/auditoria`, escopo `auditoria:read`):** login, falha de login, refresh, reutilização de refresh, logout, sessão expirada por inatividade, acesso negado (falta de permissão, token ausente ou token inválido) e as operações de criação, edição e exclusão (avaliações, visto, curtidas, watchlist, listas, favoritos e perfil), com o `sid` quando há sessão. Cada registro traz `recurso`, `recurso_id` e `resultado` (`sucesso`, `falha`, `negado` ou `encerrada`), e a rota aceita os filtros `action`, `recurso`, `resultado`, `q` e `limit`. A expiração normal do access token não é registrada como tentativa inválida.

### Experiência
*   Confirmações e avisos com diálogos e *toasts* próprios do app, sem `alert()`/`confirm()` do navegador.

---

## Tecnologias Utilizadas

### **Backend**
*   **Flask + SQLAlchemy + Pydantic + PyJWT** (versões fixas em `backend/requirements.txt`): Flask foi escolhido por ser leve e explícito (blueprints, serviços). O Pydantic é usado para validação rigorosa de entradas, enquanto o JWT (access token curto + refresh token) faz a autenticação, e as sessões ficam no banco, o que mantém a API escalável e permite revogar o acesso.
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
│   ├── tests/               # test_api.py, test_sessao.py e test_auditoria.py
│   ├── Dockerfile
│   ├── .env.example
│   ├── wsgi.py
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── pages/           # Home, Films, Film, Auth, Profile, Admin
│   │   ├── components/      # Componentes reutilizáveis (Poster, Charts, ReviewModal, Feedback etc.)
│   │   ├── api.ts           # Cliente HTTP para consumo da API
│   │   └── auth.tsx         # Contexto de autenticação
│   ├── Dockerfile
│   ├── vite.config.ts       # Proxy de /api para o backend (API_URL)
│   └── package.json
├── docker-compose.yml       # Orquestração dos containers (PostgreSQL, backend e frontend)
└── .gitignore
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
  USERS ||--o{ SESSIONS : "abre (sid)"
  SESSIONS ||--o{ REFRESH_TOKENS : "emite (rotação)"
  USERS |o--o{ AUDIT_LOGS : "origina eventos"
  MOVIES ||--o{ RATINGS : recebe
  MOVIES ||--o{ LIKES : recebe
  MOVIES ||--o{ WATCHLIST : "está em"
  MOVIES ||--o{ WATCHED : "visto por"
  MOVIES ||--o{ FAVORITES : "favorito de"
  LISTS ||--o{ LIST_ITEMS : contém
  MOVIES ||--o{ LIST_ITEMS : "aparece em"
  MOVIES }o--o{ GENRES : "movie_genres"
  MOVIES ||--o{ ACTIVITIES : referencia

  USERS {
    int id PK
    string username UK
    string email UK
    string password_hash
    string role "user ou admin"
    bool active
    string bio
    string avatar_url
    datetime created_at
  }
  MOVIES {
    int id PK "id do TMDB"
    string title
    string release_date
    int runtime
    float vote
    string director
    datetime fetched_at
  }
  RATINGS {
    int id PK
    int user_id FK
    int movie_id FK
    float score "0,5 a 5"
    text review
    bool liked
    datetime watched_at
  }
  SESSIONS {
    string id PK "sid"
    int user_id FK
    string scope
    datetime last_activity
    datetime ended_at
    string end_reason
  }
  REFRESH_TOKENS {
    int id PK
    string sid FK
    string token_hash UK "SHA-256"
    datetime expires_at
    datetime revoked_at
    int replaced_by
  }
  AUDIT_LOGS {
    int id PK
    int actor_id FK
    string action "operação"
    string recurso
    int recurso_id
    string resultado "sucesso, falha, negado ou encerrada"
    string detail
    datetime created_at
  }
```

---

## Como Executar o Projeto

### Pré-requisitos
*   Python 3.10+
*   Node 20+
*   Docker (opcional, para execução via containers)
*   **Chave TMDB:** Crie uma conta em [themoviedb.org](https://www.themoviedb.org/), acesse Configurações > API e copie a *API Key (v3)*.


### Opção 1: Via Docker Compose
```bash
TMDB_API_KEY=sua_chave docker compose up --build
```
No PowerShell: `$env:TMDB_API_KEY="sua_chave"; docker compose up --build`. Depois acesse `http://localhost:5173`.

> **Atualizando uma versão antiga:** a tabela `audit_logs` ganhou as colunas `recurso`, `recurso_id` e `resultado`, e `create_all()` não altera tabelas existentes. Apague o volume do Postgres (`docker compose down -v`) ou o arquivo `backend/instance/cinelog.db` e suba de novo.

### Opção 2: Execução Manual (dois terminais)

**Terminal 1: backend**

Windows (PowerShell):
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env          # edite o .env e informe TMDB_API_KEY
$env:DATABASE_URL="sqlite:///cinelog.db"   # opcional: SQLite local, sem Postgres do Docker
$env:TMDB_API_KEY="sua_chave"
python -m flask --app wsgi init-db         # cria as tabelas e o seed, se quiser
python -m flask --app wsgi run --port 5000
```

Linux/Mac:
```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # edite o .env e informe TMDB_API_KEY e SECRET_KEY
export DATABASE_URL="sqlite:///cinelog.db"   # opcional: SQLite local, sem Postgres do Docker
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
| `DATABASE_URL` | `sqlite:///cinelog.db` | Banco de dados. Para PostgreSQL com o driver psycopg 3 use `postgresql+psycopg://usuario:senha@host:5432/banco` |
| `SECRET_KEY` | chave de desenvolvimento | Assinatura dos JWT. **Precisa ter pelo menos 32 bytes** (a API não inicia com uma chave menor). Gere uma com `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Com o valor padrão a API registra um aviso no log |
| `SEED` | 1 | Cria os gêneros, os filmes de exemplo e as contas `admin` e `demo`. **Use `SEED=0` fora do ambiente de demonstração** |
| `ADMIN_INITIAL_PASSWORD` | `admin12345` | Senha inicial do usuário `admin` criado pelo seed |
| `ACTIVITY_THROTTLE_S` | 30 | Intervalo mínimo entre gravações da última atividade da sessão |
| `ACCESS_MINUTES` | 15 | Validade do access token |
| `REFRESH_DAYS` | 7 | Validade do refresh token |
| `INACTIVITY_MINUTES` | 30 | Limite de inatividade da sessão |
| `CORS_ORIGINS` | `http://localhost:5173` | Origens permitidas |
| `AUTO_INIT` | 1 | Cria as tabelas ao iniciar |

### Inicialização do Banco
Com `AUTO_INIT=1` a API cria as tabelas e o seed ao iniciar. Com vários workers (gunicorn) use `AUTO_INIT=0` e rode `flask --app wsgi init-db` antes. O Docker já faz isso.

> **Banco já existente:** `init-db` só **adiciona tabelas novas** (como `sessions` e `refresh_tokens`) e não altera as existentes. Se aparecer "Erro interno" ao criar conta ou entrar, rode `init-db` de novo ou apague o banco (`backend/instance/cinelog.db`) para recriá-lo do zero.

### Credenciais de Demonstração
> Servem só para a demonstração. Em qualquer ambiente real, use `SEED=0` ou troque as senhas (`ADMIN_INITIAL_PASSWORD`).

*   **Admin:** Usuário `admin` | Senha `admin12345` *(Acesse o painel em `/admin`)*
*   **Usuário Padrão:** Usuário `demo` | Senha `demo12345`

### Testes e Documentação
*   **Testes do Backend:** `cd backend && pytest` (51 testes). `test_api.py` cobre cadastro, validação, diário, visto, curtidas, busca, perfil e a listagem de listas no painel admin. `test_sessao.py` cobre as versões 4 a 9 do roteiro: OAuth2 Password, scopes 401 e 403, refresh com rotação e reutilização, logout, access expirado, inatividade, auditoria e `PATCH` parcial. `test_auditoria.py` cobre os campos `recurso`, `recurso_id` e `resultado`, os filtros da auditoria, o limite de inatividade enviado ao frontend e a validação da `SECRET_KEY` e as permissões devolvidas por `/api/me`.
*   **Documentação da API:** `http://localhost:5000/api/docs` (lista em JSON de todas as rotas, com métodos e descrição; não há Swagger porque o Flask não o gera sozinho)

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

## Créditos
*   Dados e imagens: [The Movie Database (TMDB)](https://www.themoviedb.org)