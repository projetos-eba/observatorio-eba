FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg poppler-utils tesseract-ocr tesseract-ocr-por ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY processor.py .
USER nobody
EXPOSE 8080
CMD ["python", "-u", "processor.py"]
