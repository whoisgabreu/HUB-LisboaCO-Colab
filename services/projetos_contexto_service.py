"""Contexto de projeto: snapshots e aplicação de mapeamentos do Kanban.

O contexto é versionado: cada save cria uma nova linha, copiando os campos da
versão anterior. O helper é compartilhado entre o hub e o Kanban.
"""
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from models import Projeto, ProjetoContexto

# Campos de contexto que podem ser preenchidos por telas/mapeamentos.
# Ficam de fora:
# - cliente: identidade do snapshot (preenchido automaticamente)
# - contexto_geral: documento .md (aba própria)
# - act_meta/id_google: legado de contas (use projetos_contas)
CAMPOS_MAPEAVEIS: List[str] = [
    c for c in ProjetoContexto.CAMPOS if c not in ("cliente", "contexto_geral")
]

LABELS: Dict[str, str] = {
    "cliente": "Cliente",
    "segmento_nicho": "Segmento / Nicho",
    "localizacao_regiao_atuacao": "Localização / Região de Atuação",
    "contato_principal_decisor": "Contato Principal / Decisor",
    "outros_contatos_chave": "Outros Contatos-Chave",
    "equipe_responsavel": "Equipe Responsável",
    "canais_midia_ativos": "Canais de Mídia Ativos",
    "ids_rastreamento": "IDs de Rastreamento",
    "orcamento_midia_mensal": "Orçamento Mensal de Mídia",
    "objetivo_meta_principal": "Objetivo / Meta Principal",
    "ticket_medio_financeiro": "Ticket Médio",
    "publico_alvo": "Público-Alvo",
    "estrategia_campanha_atual": "Estratégia / Campanha Atual",
    "tom_voz_posicionamento": "Tom de Voz / Posicionamento",
    "must_donts_restricoes": "Must-dos / Don'ts e Restrições",
    "benchmark_cpl_referencia": "Benchmark / CPL de Referência",
    "tracking_crm": "Tracking / CRM",
    "o_que_funciona": "O que Funciona",
    "o_que_nao_funciona": "O que Não Funciona",
    "forma_pagamento": "Forma de Pagamento",
    "relacionamento_alertas": "Relacionamento / Alertas",
    "pendencias_proximos_passos": "Pendências / Próximos Passos",
    "link_drive_documentos": "Link do Drive",
    "contexto_geral": "Documento do Projeto",
}


def ultimo(db: Session, projeto_pipefy_id: int) -> Optional[ProjetoContexto]:
    return (
        db.query(ProjetoContexto)
        .filter_by(projeto_pipefy_id=projeto_pipefy_id)
        .order_by(ProjetoContexto.id.desc())
        .first()
    )


def novo_snapshot_contexto(projeto: Projeto, anterior: Optional[ProjetoContexto],
                           origem: str, motivo: Optional[str] = None) -> ProjetoContexto:
    """Cria um snapshot copiando os campos da versão anterior."""
    cliente = None
    if anterior is not None:
        cliente = getattr(anterior, "cliente", None)
    cliente = (cliente or projeto.nome or "").strip() or "—"

    ctx = ProjetoContexto(
        projeto_pipefy_id=projeto.pipefy_id,
        cliente=cliente,
        origem_contexto=origem,
        motivo_atualizacao=(motivo or None),
        contexto_anterior_id=(anterior.id if anterior else None),
    )
    if anterior is not None:
        for campo in ProjetoContexto.CAMPOS:
            if campo == "cliente":
                continue
            setattr(ctx, campo, getattr(anterior, campo, None))
    return ctx



class ContextoConflitoError(Exception):
    """A versão mais recente mudou entre a leitura e o salvamento."""

    def __init__(self, atual):
        self.atual = atual
        super().__init__("O contexto foi atualizado por outra pessoa ou rotina.")


class ContextoReducaoError(ValueError):
    """A redução do documento exige aprovação explícita."""


def _texto_entrada(valor: Any) -> str:
    if valor is None:
        return ""
    return str(valor).strip()


def _aplicar_campo(ctx: ProjetoContexto, anterior: Optional[ProjetoContexto],
                   campo: str, valor: Any, alteracoes: List[str]) -> None:
    texto = _texto_entrada(valor)

    if campo == "cliente":
        if texto and texto != "-":
            novo = texto
        else:
            return
    elif not texto:
        return
    elif texto == "-":
        novo = None
    else:
        novo = texto

    atual = getattr(anterior, campo, None) if anterior is not None else None
    if atual != novo:
        setattr(ctx, campo, novo)
        rotulo = LABELS.get(campo, campo)
        if rotulo not in alteracoes:
            alteracoes.append(rotulo)


def _motivo_hub(alteracoes: List[str], usuario: Optional[str], documento: bool,
                nota: Optional[str], aprovado: bool) -> str:
    nome = (usuario or "").strip()
    quem = f"por {nome} no Hub" if nome else "pelo Hub"
    if documento:
        motivo = f"Documento atualizado {quem}"
    elif alteracoes == ["Pendências / Próximos Passos"]:
        motivo = f"Pendências atualizadas {quem}"
    else:
        campos = ", ".join(alteracoes) if alteracoes else "contexto"
        motivo = f"Contexto atualizado {quem} — {campos}"
    if nota:
        motivo = f"{motivo} — {nota}"
    if aprovado:
        motivo = f"{motivo} [reducao-aprovada]"
    return motivo


CAMPOS_HUB = [c for c in ProjetoContexto.CAMPOS if c != "contexto_geral"]


def salvar_versao_hub(db: Session, projeto: Projeto, dados: Dict[str, Any],
                      base_id: Optional[int] = None, documento: bool = False,
                      usuario_nome: Optional[str] = None,
                      motivo_extra: Optional[str] = None,
                      reducao_aprovada: bool = False):
    """Cria uma versão completa do contexto, preservando campos omitidos/vazios."""
    anterior = ultimo(db, projeto.pipefy_id)
    if base_id not in (None, ""):
        try:
            base_id_int = int(base_id)
        except (TypeError, ValueError):
            raise ValueError("contexto_anterior_id inválido.")
        if anterior is not None and anterior.id != base_id_int:
            raise ContextoConflitoError(anterior)

    nota = _texto_entrada(motivo_extra).replace("[reducao-aprovada]", "").strip()
    aprovado = bool(reducao_aprovada) or "[reducao-aprovada]" in _texto_entrada(motivo_extra)

    ctx = novo_snapshot_contexto(
        projeto, anterior,
        "hub-documento" if documento else "hub",
    )
    alteracoes: List[str] = []

    if documento:
        if "contexto_geral" in dados:
            _aplicar_campo(ctx, anterior, "contexto_geral", dados.get("contexto_geral"), alteracoes)
    else:
        for campo in CAMPOS_HUB:
            if campo in dados:
                _aplicar_campo(ctx, anterior, campo, dados.get(campo), alteracoes)

    if not alteracoes:
        return anterior, []

    antigo_doc = (anterior.contexto_geral or "") if anterior is not None else ""
    novo_doc = (ctx.contexto_geral or "")
    if (documento and len(antigo_doc) >= 2000
            and len(novo_doc) < len(antigo_doc) * 0.6 and not aprovado):
        raise ContextoReducaoError(
            f"contexto_geral encolheu de {len(antigo_doc)} para {len(novo_doc)} caracteres. "
            "Confirme a opção 'Reduzir o documento' para aprovar."
        )

    ctx.motivo_atualizacao = _motivo_hub(
        alteracoes, usuario_nome, documento, nota, aprovado
    )
    ctx.contexto_anterior_id = anterior.id if anterior is not None else None
    agora = datetime.now(timezone.utc)
    ctx.data_contexto = agora
    ctx.created_at = agora

    db.add(ctx)
    db.flush()
    return ctx, alteracoes


def aplicar_mapeamentos_kanban(db: Session, projeto: Projeto,
                               valores: Dict[str, Any]) -> Optional[ProjetoContexto]:
    """Cria uma nova versão do contexto com os campos mapeados pelo Kanban.

    ``valores`` usa os nomes das colunas de ``projetos_contexto``.
    """
    valores = {k: v for k, v in (valores or {}).items() if k in CAMPOS_MAPEAVEIS}
    if not valores:
        return None

    anterior = ultimo(db, projeto.pipefy_id)
    ctx = novo_snapshot_contexto(
        projeto, anterior, "kanban", "Atualização via Kanban"
    )
    for campo, valor in valores.items():
        if isinstance(valor, (list, tuple)):
            texto = ", ".join(str(v) for v in valor if v not in (None, ""))
        else:
            texto = "" if valor is None else str(valor)
        texto = texto.strip()
        setattr(ctx, campo, texto or None)

    db.add(ctx)
    db.flush()
    return ctx
