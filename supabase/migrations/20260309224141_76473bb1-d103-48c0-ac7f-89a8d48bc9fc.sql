ALTER TABLE purchases ADD COLUMN IF NOT EXISTS document_source text NOT NULL DEFAULT 'invoice';
COMMENT ON COLUMN purchases.document_source IS 'Source document type: invoice or weborder';