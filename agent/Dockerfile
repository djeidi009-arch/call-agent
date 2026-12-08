FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
# Silero VAD model for local end-of-turn detection on phone calls
RUN python worker.py download-files
CMD ["python", "worker.py", "start"]
