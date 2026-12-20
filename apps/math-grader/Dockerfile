# docker build apps/math-grader
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY grader.py service.py ./
USER nobody
# Render sets $PORT; the shell form expands it.
CMD uvicorn service:app --host 0.0.0.0 --port ${PORT:-8099}
