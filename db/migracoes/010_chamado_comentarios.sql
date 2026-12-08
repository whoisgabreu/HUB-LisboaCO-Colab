CREATE TABLE IF NOT EXISTS painel_tech.chamado_comentarios (
    id SERIAL PRIMARY KEY,
    chamado_id INTEGER NOT NULL
        REFERENCES painel_tech.chamados(id) ON DELETE CASCADE,
    autor_hub_user_id TEXT,
    autor_nome TEXT,
    autor_email TEXT,
    perfil TEXT NOT NULL DEFAULT 'solicitante'
        CHECK (perfil IN ('solicitante', 'tech', 'sistema')),
    texto TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chamado_comentarios
    ON painel_tech.chamado_comentarios (chamado_id, created_at, id);
