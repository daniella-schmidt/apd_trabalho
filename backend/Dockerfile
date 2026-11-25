FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
# Inicializa o banco uma única vez e só então sobe os workers (evita corrida entre eles)
CMD ["sh", "-c", "flask --app wsgi init-db && gunicorn -b 0.0.0.0:5000 -w 2 wsgi:app"]
