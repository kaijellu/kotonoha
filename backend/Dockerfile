FROM python:3.12.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app/backend
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ /app/backend/
COPY data/seed.json /app/data/seed.json
RUN adduser --system --no-create-home --uid 10001 kotonoha
USER kotonoha
EXPOSE 8000
CMD ["/bin/sh", "/app/backend/entrypoint.sh"]
