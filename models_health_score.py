"""Models do Health Score (tabelas isoladas em ``plataforma_geral``).

Mantidos fora de ``models.py`` para não alterar os models existentes.
"""
from sqlalchemy import (
    BigInteger,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    DECIMAL,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.sql import func

from database import Base


class HealthScoreAvaliacao(Base):
    __tablename__ = "health_score_avaliacoes"
    __table_args__ = (
        UniqueConstraint("cliente_nome", "data_avaliacao", name="uq_health_score_cliente_data"),
        {"schema": "plataforma_geral"},
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    cliente_nome = Column(Text, nullable=False)
    projeto_pipefy_id = Column(Integer)
    data_avaliacao = Column(Date, nullable=False)
    ciclo_vida = Column(String(20))

    # Inputs
    roi = Column(DECIMAL(10, 3))
    roi_fonte = Column(Text)
    nota_entregas_v4 = Column(Integer)
    nota_entregas_cliente = Column(Integer)
    nota_relacionamento = Column(Integer)
    nps = Column(Integer)
    resultado_informado = Column(DECIMAL(10, 3))

    # Snapshot calculado
    nota_resultado = Column(Integer)
    nota_nps = Column(Integer)
    score = Column(Integer)
    bandeira = Column(String(20))
    motivo_teto = Column(Text)
    peso_considerado = Column(DECIMAL(5, 2))

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    created_by = Column(Text)
    updated_at = Column(DateTime(timezone=True))
    updated_by = Column(Text)


class HealthScoreHistorico(Base):
    __tablename__ = "health_score_historico"
    __table_args__ = {"schema": "plataforma_geral"}

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    avaliacao_id = Column(
        BigInteger,
        ForeignKey("plataforma_geral.health_score_avaliacoes.id", ondelete="CASCADE"),
        nullable=False,
    )
    cliente_nome = Column(Text, nullable=False)
    data_avaliacao = Column(Date)
    acao = Column(String(20), nullable=False)
    dados_antes = Column(JSONB)
    dados_depois = Column(JSONB)
    score_antes = Column(Integer)
    bandeira_antes = Column(String(20))
    score_depois = Column(Integer)
    bandeira_depois = Column(String(20))
    alterado_por = Column(Text)
    alterado_em = Column(DateTime(timezone=True), server_default=func.now())
