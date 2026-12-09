FROM python:3.13-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY project.example.json .

COPY src/ ./src/

CMD ["uvicorn", "project.main:app", "--app-dir", "/app/src", "--host", "0.0.0.0", "--port", "8000"]
