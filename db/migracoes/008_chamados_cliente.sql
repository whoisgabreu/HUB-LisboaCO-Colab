ALTER TABLE painel_tech.chamados
    ADD COLUMN IF NOT EXISTS tipo TEXT NOT NULL DEFAULT 'interno'
        CHECK (tipo IN ('cliente', 'interno')),
    ADD COLUMN IF NOT EXISTS cliente_pipefy_id INTEGER,
    ADD COLUMN IF NOT EXISTS cliente_nome TEXT;

CREATE INDEX IF NOT EXISTS idx_chamados_cliente
    ON painel_tech.chamados (cliente_pipefy_id);
