"""Indicadores exclusivos de chamados usados no dashboard e nas métricas."""

from ..config import get_config
from ..ui import tempo_br
from . import db

SLA_RESPOSTA_PADRAO_HORAS = 8
SLA_CONCLUSAO_PADRAO_HORAS = 72


def _horas_config(valor, padrao):
    try:
        numero = float(valor)
    except (TypeError, ValueError):
        return padrao
    return numero if numero > 0 else padrao


def config_sla():
    chamados_cfg = get_config().get("chamados") or {}
    return (
        _horas_config(
            chamados_cfg.get("sla_primeira_resposta_horas"),
            SLA_RESPOSTA_PADRAO_HORAS,
        ),
        _horas_config(
            chamados_cfg.get("sla_conclusao_horas"),
            SLA_CONCLUSAO_PADRAO_HORAS,
        ),
    )


def _percentual(ok, atrasados):
    avaliados = (ok or 0) + (atrasados or 0)
    if not avaliados:
        return None
    return round((ok or 0) / avaliados * 100)


def _int(valor):
    return int(valor) if valor is not None else 0


def _segundos(valor):
    if valor is None:
        return None
    return int(float(valor))


def resumo(de=None, ate=None, status=None, tipo=None, responsavel_id=None, q=None):
    sla_resposta, sla_conclusao = config_sla()
    tem_filtro = any([de, ate, status, tipo, responsavel_id, q])
    if tem_filtro:
        linha = (
            db.metricas_periodo(
                de=de,
                ate=ate,
                status=status,
                tipo=tipo,
                responsavel_id=responsavel_id,
                q=q,
                sla_resposta_horas=sla_resposta,
                sla_conclusao_horas=sla_conclusao,
            )
            or {}
        )
    else:
        linha = db.metricas(sla_resposta, sla_conclusao) or {}
    total = _int(linha.get("total"))
    concluidos_total = _int(linha.get("concluidos_total"))
    concluidos_periodo = (
        concluidos_total
        if tem_filtro
        else _int(linha.get("concluidos_periodo"))
    )
    fechados_total = _int(linha.get("fechados"))
    fechados_periodo = (
        fechados_total if tem_filtro else _int(linha.get("fechados_periodo"))
    )
    cancelados_total = _int(linha.get("cancelados"))
    cancelados_periodo = (
        cancelados_total
        if tem_filtro
        else _int(linha.get("cancelados_periodo"))
    )
    taxa_conclusao = round(concluidos_total / total * 100) if total else 0
    media_resposta = _segundos(linha.get("media_resposta_segundos"))
    media_conclusao = _segundos(linha.get("media_conclusao_segundos"))
    return {
        "total": total,
        "fila": _int(linha.get("fila")),
        "em_atendimento": _int(linha.get("em_atendimento")),
        "concluidos_total": concluidos_total,
        "concluidos_periodo": concluidos_periodo,
        "fechados_total": fechados_total,
        "fechados_periodo": fechados_periodo,
        "cancelados_total": cancelados_total,
        "cancelados_periodo": cancelados_periodo,
        "taxa_conclusao": taxa_conclusao,
        "fila_fora_sla": _int(linha.get("fila_fora_sla")),
        "sla_resposta_pct": _percentual(
            linha.get("resposta_ok"), linha.get("resposta_atrasada")
        ),
        "sla_conclusao_pct": _percentual(
            linha.get("conclusao_ok"), linha.get("conclusao_atrasada")
        ),
        "sla_resposta_horas": sla_resposta,
        "sla_conclusao_horas": sla_conclusao,
        "media_resposta_segundos": media_resposta,
        "media_conclusao_segundos": media_conclusao,
        "media_resposta_br": tempo_br(media_resposta) if media_resposta else "—",
        "media_conclusao_br": tempo_br(media_conclusao) if media_conclusao else "—",
    }
