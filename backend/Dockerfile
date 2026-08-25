FROM python:3.10-slim
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    libspeexdsp-dev \
    swig \
    git \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 8065
# Applies any pending migrations before serving traffic — a deploy that ships new model fields
# without a separate `alembic upgrade head` step used to 500 until someone remembered to run it
# manually; this makes that step unforgettable instead of a manual checklist item.
CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8065"]
