# syntax=docker/dockerfile:1.7

FROM python:3.12-slim-bookworm AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    UV_LINK_MODE=copy \
    UV_TORCH_BACKEND=cpu \
    HF_HOME=/opt/hf-cache \
    PORT=8000

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir uv==0.12.19

WORKDIR /app

COPY pyproject.toml uv.lock .python-version ./

# Keep the locked dependency versions, but replace Linux CUDA PyTorch packages
# with the CPU-only PyTorch build. This keeps the image small enough for
# Container Apps.
RUN uv export --frozen --no-dev --no-emit-project --no-hashes > /tmp/constraints.txt \
    && grep -Ev '^(triton|nvidia-|cuda-)' /tmp/constraints.txt > /tmp/constraints-cpu.txt \
    && uv venv --python 3.12 /opt/venv \
    && uv pip install --python /opt/venv/bin/python --torch-backend=cpu -c /tmp/constraints-cpu.txt -r pyproject.toml \
    && rm -f /tmp/constraints.txt /tmp/constraints-cpu.txt

COPY app ./app

# Bake the embedding and reranker models into the image so cold starts do not
# depend on downloading from Hugging Face at runtime.
RUN /opt/venv/bin/python -c "from app.embeddings.embedder import _model; _model(); from app.reranking.reranker import _default_model; _default_model()" \
    && useradd --create-home --uid 10001 app \
    && chown -R app:app /app /opt/hf-cache

USER app
EXPOSE 8000

CMD ["/opt/venv/bin/uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
