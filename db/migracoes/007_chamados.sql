CREATE TABLE IF NOT EXISTS painel_tech.chamados (
    id SERIAL PRIMARY KEY,
    titulo TEXT NOT NULL,
    descricao TEXT NOT NULL DEFAULT '',
    categoria TEXT NOT NULL DEFAULT 'suporte',
    status TEXT NOT NULL DEFAULT 'aberto'
        CHECK (status IN ('aberto', 'em_atendimento', 'concluido')),
    solicitante_hub_user_id TEXT,
    solicitante_nome TEXT NOT NULL,
    solicitante_email TEXT,
    responsavel_id INTEGER REFERENCES painel_tech.membros(id) ON DELETE SET NULL,
    projeto_id INTEGER REFERENCES painel_tech.projetos(id) ON DELETE SET NULL,
    atendido_em TIMESTAMPTZ,
    concluido_em TIMESTAMPTZ,
    observacao_conclusao TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chamados_fila
    ON painel_tech.chamados (created_at, id) WHERE status = 'aberto';
CREATE INDEX IF NOT EXISTS idx_chamados_status ON painel_tech.chamados (status);
CREATE INDEX IF NOT EXISTS idx_chamados_solicitante
    ON painel_tech.chamados (solicitante_hub_user_id);
CREATE INDEX IF NOT EXISTS idx_chamados_projeto ON painel_tech.chamados (projeto_id);
