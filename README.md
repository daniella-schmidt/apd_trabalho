# Cinelog: plataforma de filmes distribuída

*Estudante: Daniella Vitória Schmidt e Yuliangel Herrera*

Atividade de Sistemas Distribuídos. Desenvolvido para o **VS Code**.


## Tecnologias e justificativas
- **Backend: Flask + SQLAlchemy + Pydantic + PyJWT.** Flask é leve e explícito (blueprints, serviços), diferente do FastAPI do roteiro; Pydantic valida entradas; JWT dá autenticação sem estado entre processos.
- **Frontend: React + TypeScript + Vite, CSS próprio.** SPA independente; CSS manual permite reproduzir o visual (fundo `#14181c`, pôsteres 2:3, cabeçalhos em caixa alta, pontos laranja/verde/azul).
- **Banco: PostgreSQL** (SQLite em testes). **Sem Redis:** o cache é feito em memória (TTL 10 min) e em banco (filmes sincronizados por 7 dias), suficiente para este porte.

## Arquitetura
```
React (5173) --HTTP/JSON--> Flask API (5000) --SQL--> PostgreSQL
                                  |
                                  +--HTTPS--> TMDB (chave só no backend)
```
```
backend/app/  __init__.py (app factory, erros, logs JSON)  models.py  schemas.py  security.py  seed.py
              routes/ (controladores: auth, movies, me, admin)   services/tmdb.py (integração externa)
backend/tests/   frontend/src/ (pages, components, api.ts, auth.tsx)   docker-compose.yml
```

## Modelo conceitual / MER
```mermaid
erDiagram
  USERS ||--o{ RATINGS : avalia
  USERS ||--o{ WATCHLIST : guarda
  USERS ||--o{ LISTS : cria
  USERS ||--o{ ACTIVITIES : gera
  USERS ||--o{ AUDIT_LOGS : "age como admin"
  MOVIES ||--o{ RATINGS : recebe
  MOVIES ||--o{ WATCHLIST : "está em"
  LISTS ||--o{ LIST_ITEMS : contém
  MOVIES ||--o{ LIST_ITEMS : "aparece em"
  MOVIES }o--o{ GENRES : "movie_genres"
  MOVIES ||--o{ ACTIVITIES : referencia
```
`movies.id` é o id do TMDB (cópia local para consulta sem depender da API). `ratings` (user_id, movie_id únicos) representa também o histórico de assistidos. `watchlist` e `list_items` têm chaves compostas. `audit_logs` guarda ações administrativas, logins falhos e erros não tratados.

## Executando (VS Code)
Pré-requisitos: Python 3.12+, Node 20+, Docker (opcional). Chave TMDB: crie conta em themoviedb.org, depois Configurações > API, e copie a *API Key (v3)*.

**Docker Compose:** `TMDB_API_KEY=sua_chave docker compose up --build` e acesse http://localhost:5173.

**Manual:**
```
cd backend && python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env     # ajuste; para testar sem Postgres: DATABASE_URL=sqlite:///cinelog.db
export $(grep -v '^#' .env | xargs)   # ou defina as variáveis no terminal
flask --app wsgi run --port 5000
# outro terminal
cd frontend && npm install && npm run dev
```
Testes: `cd backend && pytest`. Documentação dos endpoints: http://localhost:5000/api/docs.

Credenciais de demonstração: `admin / admin12345` (painel em /admin) e `demo / demo12345`.

## Como demonstra sistemas distribuídos
- **Processos independentes** (frontend, API, banco) comunicando por HTTP/REST e SQL; podem rodar em máquinas diferentes mudando `API_URL`, `DATABASE_URL` e `CORS_ORIGINS`.
- **Serviço externo** (TMDB) isolado em `services/tmdb.py`, com timeout, tratamento de falha (HTTP 502 padronizado) e **degradação graciosa**: se o TMDB cair, home, busca e filmes já salvos continuam vindo do banco local.
- **Persistência centralizada** no PostgreSQL compartilhado por todas as instâncias da API (gunicorn com 2 workers; JWT sem estado permite escalar horizontalmente).
- **Observabilidade:** logs JSON por requisição, trilha de auditoria e registro de erros consultáveis no painel admin.
- **Segurança:** senhas com hash (werkzeug), RBAC (usuário/admin), validação Pydantic.

## Limitações conhecidas
Migrações via `db.create_all()` (sem Alembic); frontend não foi compilado nem a suíte de testes executada no ambiente de geração (sem acesso à rede), então rode `npm run build` e `pytest` na primeira execução; cache em memória é por processo.

## Créditos
Este produto usa a API do TMDB, mas não é endossado nem certificado pelo TMDB. Dados e imagens: The Movie Database (https://www.themoviedb.org). 
