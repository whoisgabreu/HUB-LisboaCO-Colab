"""Cria as tabelas do Health Score (avaliações + histórico).

Uso:
    python migrate_health_score.py --yes

A migration é aditiva: apenas cria tabelas/índices novos em
``plataforma_geral`` (não altera nada existente). Por segurança, exige a flag
``--yes`` e imprime o host/banco alvo antes de executar.
"""
import sys

from sqlalchemy import text, inspect

from database import engine


DDL = [
    """
    CREATE TABLE IF NOT EXISTS plataforma_geral.health_score_avaliacoes (
        id BIGSERIAL PRIMARY KEY,
        cliente_nome TEXT NOT NULL,
        projeto_pipefy_id INTEGER,
        data_avaliacao DATE NOT NULL,
        ciclo_vida TEXT,
        roi NUMERIC(10, 3),
        roi_fonte TEXT,
        nota_entregas_v4 SMALLINT CHECK (nota_entregas_v4 BETWEEN 1 AND 5),
        nota_entregas_cliente SMALLINT CHECK (nota_entregas_cliente BETWEEN 1 AND 5),
        nota_relacionamento SMALLINT CHECK (nota_relacionamento BETWEEN 1 AND 5),
        nps SMALLINT CHECK (nps BETWEEN 0 AND 10),
        resultado_informado NUMERIC(10, 3),
        nota_resultado SMALLINT CHECK (nota_resultado BETWEEN 1 AND 5),
        nota_nps SMALLINT CHECK (nota_nps BETWEEN 1 AND 5),
        score SMALLINT CHECK (score BETWEEN 0 AND 100),
        bandeira TEXT,
        motivo_teto TEXT,
        peso_considerado NUMERIC(5, 2),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        created_by TEXT,
        updated_at TIMESTAMPTZ,
        updated_by TEXT,
        CONSTRAINT uq_health_score_cliente_data UNIQUE (cliente_nome, data_avaliacao)
    )
    """,
    """
    CREATE INDEX IF NOT EXISTS ix_health_score_cliente_data
        ON plataforma_geral.health_score_avaliacoes (cliente_nome, data_avaliacao DESC)
    """,
    """
    CREATE INDEX IF NOT EXISTS ix_health_score_data
        ON plataforma_geral.health_score_avaliacoes (data_avaliacao)
    """,
    """
    CREATE TABLE IF NOT EXISTS plataforma_geral.health_score_historico (
        id BIGSERIAL PRIMARY KEY,
        avaliacao_id BIGINT NOT NULL
            REFERENCES plataforma_geral.health_score_avaliacoes(id) ON DELETE CASCADE,
        cliente_nome TEXT NOT NULL,
        data_avaliacao DATE,
        acao TEXT NOT NULL,
        dados_antes JSONB,
        dados_depois JSONB,
        score_antes SMALLINT,
        bandeira_antes TEXT,
        score_depois SMALLINT,
        bandeira_depois TEXT,
        alterado_por TEXT,
        alterado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE INDEX IF NOT EXISTS ix_health_score_hist_avaliacao
        ON plataforma_geral.health_score_historico (avaliacao_id)
    """,
    """
    CREATE INDEX IF NOT EXISTS ix_health_score_hist_cliente
        ON plataforma_geral.health_score_historico (cliente_nome, alterado_em DESC)
    """,
]


def migrate():
    if "--yes" not in sys.argv:
        print("Alvo:", engine.url.render_as_string(hide_password=True))
        print("Nada foi executado. Rode novamente com --yes para aplicar.")
        return

    print("Alvo:", engine.url.render_as_string(hide_password=True))
    with engine.begin() as conn:
        for ddl in DDL:
            conn.execute(text(ddl))

    insp = inspect(engine)
    existentes = set(insp.get_table_names(schema="plataforma_geral"))
    for tabela in ("health_score_avaliacoes", "health_score_historico"):
        print(f"  {'OK' if tabela in existentes else 'FALTA'}  plataforma_geral.{tabela}")
    print("Migração concluída.")


if __name__ == "__main__":
    migrate()
