# Cinelog (Django + React): plataforma de filmes distribuída

Atividade de Sistemas Distribuídos, alternativa 2 (mesma linguagem, novo modelo conceitual). Feito para o VS Code.

## Tecnologias e justificativas
- **Backend: Django 5 (sem DRF) + Pydantic + PyJWT.** O ORM e as migrações do Django dão persistência robusta; as views usam um decorador `@api` para método, autenticação (usuário/admin) e JSON; Pydantic valida as entradas.
- **Frontend: React + TypeScript + Vite**, CSS próprio para reproduzir o visual do Letterboxd.
- **Banco: PostgreSQL** (SQLite para desenvolvimento local e testes). Sem Redis: cache em memória (10 min) e em banco (filmes por 7 dias).

## Arquitetura
```
React (5173) --HTTP/JSON--> Django API (5000) --SQL--> PostgreSQL
                                  +--HTTPS--> TMDB (chave só no backend, via .env)
```
```
backend/config/ (settings, urls, wsgi)
backend/core/   models.py schemas.py security.py middleware.py urls.py tests.py
                views/ (auth, movies, me, admin)  services/tmdb.py  management/commands/seed.py
frontend/src/   pages/ components/ api.ts auth.tsx
```

## MER
```mermaid
erDiagram
  USER ||--o{ RATING : avalia
  USER ||--o{ WATCHLIST : guarda
  USER ||--o{ MOVIELIST : cria
  USER ||--o{ ACTIVITY : gera
  USER ||--o{ AUDITLOG : "age como admin"
  MOVIE ||--o{ RATING : recebe
  MOVIE ||--o{ WATCHLIST : "está em"
  MOVIELIST ||--o{ LISTITEM : contém
  MOVIE ||--o{ LISTITEM : "aparece em"
  MOVIE }o--o{ GENRE : classificado
  MOVIE ||--o{ ACTIVITY : referencia
```
`Movie.id` é o id do TMDB (cópia local). `Rating` (user+movie únicos) é o histórico de assistidos. `AuditLog` guarda ações administrativas, logins falhos e erros não tratados.

## Executando (Windows / PowerShell, VS Code)
Pré-requisitos: Python 3.12+, Node 20+. Chave TMDB: themoviedb.org > Configurações > API > **API Key (v3)**.

```powershell
cd cinelog\backend
python -m venv .venv ; .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env        # edite e coloque TMDB_API_KEY=sua_chave
python manage.py makemigrations core
python manage.py migrate
python manage.py seed
python manage.py runserver 5000
```
Em outro terminal: `cd cinelog\frontend ; npm install ; npm run dev` e abra http://localhost:5173.

Docker: `$env:TMDB_API_KEY="sua_chave"; docker compose up --build`.

Testes: `cd backend ; python manage.py test`. Endpoints: http://localhost:5000/api/docs.

Demonstração: `admin / admin12345` (painel em /admin) e `demo / demo12345`.

## Sistemas distribuídos
- Frontend, API e banco são processos independentes que falam HTTP/REST e SQL; podem rodar em máquinas distintas (`API_URL`, `DATABASE_URL`, `CORS_ORIGINS`).
- O TMDB é um serviço externo isolado em `services/tmdb.py`, com timeout, erro 502 padronizado e degradação graciosa: se cair, a aplicação usa o catálogo local.
- Dados centralizados no PostgreSQL, compartilhados por várias instâncias da API (gunicorn, JWT sem estado).
- Logs JSON por requisição, auditoria e erros consultáveis no painel admin; senhas com hash do Django; RBAC usuário/admin.

## Créditos
Este produto usa a API do TMDB, mas não é endossado nem certificado pelo TMDB. Dados e imagens: The Movie Database (https://www.themoviedb.org). Projeto acadêmico, sem vínculo com o Letterboxd.
