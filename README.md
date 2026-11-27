# Cinelog: Plataforma de Filmes Distribuída

> **Estudantes:** Daniella Vitória Schmidt e Yuliangel Herrera  
> **Disciplina:** Aplicações Distribuídas  
> **Ambiente Recomendado:** VS Code

---

## Sumário
1. [Sobre o Projeto](#sobre-o-projeto)
2. [Funcionalidades](#funcionalidades)
3. [Equivalência com o Roteiro (Versões 1 a 9)](#equivalência-com-o-roteiro-versões-1-a-9)
4. [Tecnologias Utilizadas](#tecnologias-utilizadas)
5. [Arquitetura do Sistema](#arquitetura-do-sistema)
6. [Estrutura de Pastas](#estrutura-de-pastas)
7. [Modelo Conceitual (MER)](#modelo-conceitual-mer)
8. [Como Executar o Projeto](#como-executar-o-projeto)
9. [Como este projeto demonstra Sistemas Distribuídos](#como-este-projeto-demonstra-sistemas-distribuídos)
10. [Limitações Conhecidas](#️-limitações-conhecidas)
11. [Créditos](#créditos)

---

## Sobre o Projeto
O **Cinelog** é uma plataforma web para registro e catalogação de filmes, inspirada em aplicações como o Letterboxd. O sistema permite que usuários criem contas, avaliem filmes, mantenham um diário de sessões, criem listas personalizadas e gerenciem seus favoritos, além de contar com um painel administrativo completo para auditoria e análise de dados (analytics).

---

## Funcionalidades

### Conta e sessão
*   Cadastro e login por **nome de usuário ou e-mail** (o e-mail não diferencia maiúsculas).
*   Login no padrão **OAuth2 Password** (`POST /api/auth/token`), com **access token de 15 min** e **refresh token de 7 dias**. O app renova o access token sozinho, sem o usuário perceber.
*   **Sessão controlada pelo backend:** encerra após **30 min sem atividade**, no logout ou quando a conta é desativada. O app volta ao login com o motivo ("sessão expirada" ou "encerrada por inatividade").
*   Painel **Sessão** no perfil e no admin, com o contador de inatividade, a validade dos tokens e as permissões (*scopes*) do usuário.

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
*   Um filme com registros no diário não pode ser desmarcado como visto. É preciso remover os registros antes.

### Perfil
*   Bio, avatar (URL) e até **4 filmes favoritos**.
*   Contadores de filmes vistos, watchlist, listas e nota média, mais o histograma das notas.
*   **Abas:**
    *   **Perfil:** favoritos, avaliados recentemente e diário recente. No diário, cada entrada pode ser excluída individualmente.
    *   **Atividade:** linha do tempo com todas as ações (assistiu, avaliou, curtiu, adicionou à watchlist, criou ou alimentou listas).
    *   **Filmes:** todos os filmes vistos, sem repetição e com a nota mais recente.
    *   **Watchlist:** filmes guardados para ver.
    *   **Listas:** criar, abrir, remover filmes e excluir listas. Os filmes são adicionados pela página de cada filme.

### Painel administrativo (`/admin`)
*   Dashboard com indicadores, séries diárias, rankings, mapa de calor de atividade e falhas de login por IP e por conta.
*   Histórico de logins (sucesso e falha, com IP e navegador), usuários, listas, auditoria e erros, atividades e exportação em CSV.
*   Desativar e reativar usuários, alterar o papel (usuário/admin) e excluir listas. As ações destrutivas pedem confirmação e ficam registradas na auditoria.

### Experiência
*   Confirmações e avisos com diálogos e *toasts* próprios do app, sem `alert()`/`confirm()` do navegador.

---

## Equivalência com o Roteiro (Versões 1 a 9)

O trabalho reproduz o estudo de caso do roteiro (*Estudo de Caso - Sistema Distribuído*) **até a versão 9**. Em relação ao exemplo de vendas, o Cinelog troca:
*   **a tecnologia:** Flask no lugar do FastAPI e React no lugar do Streamlit (a linguagem continua sendo Python no backend);
*   **o modelo conceitual:** uma plataforma de filmes no lugar do CRUD de `vendas`.

| Versão do roteiro | Conceito | Onde está no Cinelog |
|---|---|---|
| **Versão 1** | CRUD REST, validação, códigos HTTP | `routes/me.py` (diário, listas, watchlist, favoritos), Pydantic em `schemas.py`, respostas 201/204/400/404/409/422 |
| **Versão 2** | Modelagem dos dados | `models.py`. A API Key usada na versão 2 do roteiro foi substituída pelo JWT, assim como o próprio roteiro faz a partir da versão 4 |
| **Versão 3** | Persistência com ORM | SQLAlchemy com SQLite (desenvolvimento) ou PostgreSQL (Docker) |
| **Versão 4** | Usuários, hash de senha, JWT Bearer, login no frontend | `POST /api/auth/register` e `/token`, hash Werkzeug, header `Authorization: Bearer` |
| **Versão 5** | RBAC (perfis `user`/`admin`) | O papel define os scopes. O painel `/admin` só abre para admin |
| **Versão 6** | Fluxo OAuth2 Password e `GET /me` | `POST /api/auth/token` aceita **formulário** (`username`, `password`, `grant_type=password`) ou JSON e devolve `access_token` + `token_type: bearer`. `GET /api/me` valida o token. Se o token é recusado, o frontend faz logout local |
| **Versão 7** | Autorização por **scopes**, 401 x 403 | Scopes no JWT exigidos por rota com `@auth_required("diario:write")` etc. **401** = sem token, token inválido/expirado ou sessão encerrada. **403** = autenticado sem o scope. As permissões são **reconferidas no banco** a cada requisição: um admin rebaixado perde os scopes de admin na hora |
| **Versão 8** | Refresh token, rotação e renovação automática | Access token de 15 min e refresh token de 7 dias, guardado **só como hash**. `POST /api/auth/refresh` **rotaciona** o token; reapresentar um refresh antigo encerra a sessão (detecção de reuso). `POST /api/auth/logout` revoga. O frontend (`api.ts`) renova antes de expirar e, se receber 401, renova e **repete a chamada**. Há também um contador local de inatividade |
| **Versão 9** | Sessão no backend, inatividade e auditoria | Tabela `sessions`, com o **`sid` gravado no JWT**. A inatividade de **30 min é validada no servidor**: cada requisição renova o prazo e, se ele estourar, a sessão é revogada e a API responde 401. A tabela `audit_logs` registra usuário, ação, recurso, id, resultado (sucesso/falha) e detalhes para login, logout, CRUD, acessos negados (401/403) e expiração de sessão. `GET /api/auditoria` exige o scope `auditoria:read` (parâmetros `limite` de 1 a 500, `acao` e `resultado`) |

**Scopes**
*   **Usuário:** `perfil:read`, `perfil:write`, `diario:read`, `diario:write`, `listas:read`, `listas:write`.
*   **Admin:** os do usuário, mais `admin:read`, `admin:write` e `auditoria:read`.

**Rotas de autenticação**

| Método e rota | Função |
|---|---|
| `POST /api/auth/register` | Cria a conta e já abre uma sessão (201) |
| `POST /api/auth/token` | Login (OAuth2 Password). `/api/auth/login` é um alias |
| `POST /api/auth/refresh` | `{"refresh_token": "..."}` → novo par de tokens (mesmo `sid`) |
| `POST /api/auth/logout` | Revoga a sessão. Aceita o access token mesmo expirado ou o refresh token |
| `GET /api/me` | Perfil, `sid` da sessão e scopes efetivos |
| `GET /api/auditoria` | Trilha de auditoria (scope `auditoria:read`) |

---

## Tecnologias Utilizadas

### **Backend**
*   **Flask + SQLAlchemy + Pydantic + PyJWT:** Flask foi escolhido por ser leve e explícito (blueprints, serviços). O Pydantic é usado para validação rigorosa de entradas, enquanto o JWT garante uma autenticação sem estado (stateless) ideal para escalabilidade horizontal.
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
│   │   ├── security.py      # JWT, scopes, refresh token, sessões, inatividade e auditoria
│   │   ├── seed.py          # Script para popular o banco inicial
│   │   ├── routes/          # Controladores (auth, movies, me, admin, audit)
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
  USERS ||--o{ AUDIT_LOGS : "gera eventos auditados"
  USERS ||--o{ SESSIONS : "abre (sid, refresh token)"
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
1. Defina a chave no ambiente e suba os containers:
```bash
TMDB_API_KEY=sua_chave docker compose up --build
```
No PowerShell: `$env:TMDB_API_KEY="sua_chave"; docker compose up --build`

2. Acesse o frontend em `http://localhost:5173`.

### Opção 2: Execução Manual
O `.env.example` já vem configurado com **SQLite**, então não é preciso instalar banco de dados. O Flask lê o `.env` sozinho (via `python-dotenv`).

**1. Backend** (no terminal do VS Code, a partir da pasta do projeto)

Windows (PowerShell):
```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
flask --app wsgi run --port 5000
```

Linux/macOS:
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
flask --app wsgi run --port 5000
```

> Opcional: coloque sua chave do TMDB em `TMDB_API_KEY` no `.env`. Sem ela, o app funciona com os filmes do banco local e exibe o aviso de modo degradado.
> Se o PowerShell bloquear o `Activate.ps1`, rode antes `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass`.

**2. Frontend** (em um **segundo** terminal)
```bash
cd frontend
npm install
npm run dev
```

Acesse `http://localhost:5173`. A API fica em `http://localhost:5000`, e o Vite encaminha as chamadas `/api` para ela.

### Inicialização do Banco
Por padrão (`AUTO_INIT=1`), a API cria as tabelas e aplica o seed ao iniciar, o que basta para o desenvolvimento local. Com vários workers (gunicorn no Docker), use `AUTO_INIT=0` e rode uma vez, antes de subir a API:
```bash
flask --app wsgi init-db
```
O `Dockerfile` do backend e o `docker-compose.yml` já fazem isso automaticamente.

Bancos criados por versões anteriores do Cinelog **não precisam ser apagados**. Ao iniciar, a API cria a tabela `sessions` e adiciona as colunas novas da auditoria (`resource`, `resource_id` e `result`) sem perder os dados existentes.

**Variáveis de sessão** (opcionais, no `.env`):
*   `ACCESS_TOKEN_MINUTES`: validade do access token (padrão 15).
*   `REFRESH_TOKEN_DAYS`: validade do refresh token (padrão 7).
*   `SESSION_IDLE_MINUTES`: limite de inatividade (padrão 30).

Para demonstrar a expiração em sala, use valores curtos, por exemplo `ACCESS_TOKEN_MINUTES=1` e `SESSION_IDLE_MINUTES=2`.

### Credenciais de Demonstração
*   **Admin:** Usuário `admin` | Senha `admin12345` *(Acesse o painel em `/admin`)*
*   **Usuário Padrão:** Usuário `demo` | Senha `demo12345`

### Testes e Documentação
*   **Testes do Backend:** `cd backend && pytest`. São 33 testes, entre eles os de token OAuth2, scopes (401 x 403), rotação e reuso de refresh token, logout, inatividade e auditoria.
*   **Documentação da API:** `http://localhost:5000/api/docs` (lista em JSON de todas as rotas, com métodos e descrição)

---

## Como este projeto demonstra Sistemas Distribuídos

*   **Processos Independentes:** Frontend, API e Banco de Dados rodam como processos separados, comunicando-se via HTTP/REST e SQL. Eles podem facilmente ser hospedados em máquinas diferentes apenas alterando `API_URL`, `DATABASE_URL` e `CORS_ORIGINS`.
*   **Integração com Serviço Externo (TMDB):** Isolada em `services/tmdb.py`, com timeout e tratamento de falhas (HTTP 502 padronizado).
*   **Degradação Graciosa:** Se a API do TMDB cair, as rotas de home, busca e filmes salvos continuam funcionando perfeitamente puxando dados do banco local.
*   **Persistência Centralizada:** Uso do PostgreSQL compartilhado. O JWT carrega a identidade e os scopes, e as sessões (`sid`, refresh token e última atividade) ficam no banco compartilhado. Assim, qualquer worker ou réplica da API (ex.: Gunicorn com vários workers) valida, renova ou encerra a sessão de qualquer usuário, sem afinidade de servidor (*sticky session*).
*   **Observabilidade:** Logs estruturados em JSON por requisição, trilha de auditoria e registro de erros consultáveis diretamente no painel admin.
*   **Segurança:**
    *   senhas com hash forte (Werkzeug);
    *   RBAC (usuário/admin) e autorização por scopes, com 401 x 403;
    *   access token curto com refresh token rotativo, guardado só como hash;
    *   sessão revogável com inatividade validada no servidor;
    *   auditoria de acessos negados e validação de entrada com Pydantic.

---

## ⚠️ Limitações Conhecidas
1.  **Migrações de Banco:** O projeto usa `db.create_all()` mais uma migração leve (`upgrade_schema()`), em vez de uma ferramenta como o Alembic. Mudanças futuras no `models.py` que alterem tabelas existentes precisarão ser incluídas nessa função, ou o banco de desenvolvimento terá de ser recriado.
2.  **Cache em Memória:** O cache em memória é por processo. Se a API for escalada para múltiplos workers, cada um terá seu próprio cache (o cache em banco mitiga esse problema para os filmes do TMDB).
3.  **Testes só no backend:** O backend tem testes automatizados (`pytest`); o frontend é validado apenas pela checagem de tipos e pelo build (`npm run build`), sem testes de interface.

---

## Créditos
*   Dados e imagens: [The Movie Database (TMDB)](https://www.themoviedb.org)
