FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libgomp1 libglib2.0-0 libsm6 libxext6 libxrender1 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /srv
COPY requirements.txt .
RUN python -m pip install --no-cache-dir --only-binary=:all: -r requirements.txt
COPY services/ ./services/
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 \
    QSARIFY_MODEL_WORKER_HOST=0.0.0.0 QSARIFY_MODEL_WORKER_PORT=7860 \
    QSARIFY_MODEL_WORKER_REQUIRE_CHECKSUM=1 QSARIFY_MODEL_ARTIFACT_ROOT=/data/models
USER 1000:1000
EXPOSE 7860
CMD ["python", "-m", "services.isolated_model_worker_server"]
