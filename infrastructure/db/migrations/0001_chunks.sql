CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS chunks (
    chunk_id          text PRIMARY KEY,
    org_id            text NOT NULL,
    collection_id     text,
    document_id       text NOT NULL,
    version_id        text NOT NULL,
    ordinal           integer NOT NULL CHECK (ordinal >= 0),
    text              text NOT NULL CHECK (length(btrim(text)) > 0),
    token_count       integer NOT NULL CHECK (token_count > 0),
    page_start        integer NOT NULL CHECK (page_start >= 1),
    page_end          integer NOT NULL CHECK (page_end >= page_start),
    heading_path      text[] NOT NULL DEFAULT '{}',
    block_ids         text[] NOT NULL CHECK (cardinality(block_ids) > 0),
    chunker_version   text NOT NULL,
    embedding_model   text NOT NULL,
    is_active         boolean NOT NULL DEFAULT true,
    embedding         vector(384) NOT NULL,
    tsv               tsvector GENERATED ALWAYS AS (
                          to_tsvector('english', text)
                      ) STORED,
    created_at        timestamptz NOT NULL DEFAULT now(),

    UNIQUE (document_id, version_id, ordinal)
);

CREATE INDEX IF NOT EXISTS chunks_embedding_hnsw
    ON chunks USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS chunks_tsv_gin
    ON chunks USING gin (tsv);

CREATE INDEX IF NOT EXISTS chunks_org_active
    ON chunks (org_id, is_active);

CREATE INDEX IF NOT EXISTS chunks_doc_version
    ON chunks (document_id, version_id);

CREATE INDEX IF NOT EXISTS chunks_doc_active
    ON chunks (document_id)
    WHERE is_active;

ANALYZE chunks;