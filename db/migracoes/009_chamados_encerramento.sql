DO $$
DECLARE
    nome text;
BEGIN
    FOR nome IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'painel_tech.chamados'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%status%'
    LOOP
        EXECUTE format('ALTER TABLE painel_tech.chamados DROP CONSTRAINT %I', nome);
    END LOOP;
END $$;

ALTER TABLE painel_tech.chamados
    DROP CONSTRAINT IF EXISTS chamados_status_check;

ALTER TABLE painel_tech.chamados
    ADD CONSTRAINT chamados_status_check
    CHECK (status IN ('aberto', 'em_atendimento', 'concluido', 'fechado', 'cancelado'));

ALTER TABLE painel_tech.chamados
    ADD COLUMN IF NOT EXISTS encerrado_em TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS encerrado_por_nome TEXT,
    ADD COLUMN IF NOT EXISTS motivo_encerramento TEXT;

CREATE INDEX IF NOT EXISTS idx_chamados_encerrado_em
    ON painel_tech.chamados (encerrado_em);
