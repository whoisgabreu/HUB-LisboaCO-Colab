"""Health Score — cálculo e persistência (módulo isolado).

Regras idênticas à planilha "Novo Health Score da carteira":
- 5 pilares com pesos; pilar sem nota sai da conta e o peso é redistribuído.
- Resultado vem do ROI (só com fonte); NPS vem da nota 0-10.
- Bandeira final = pior entre a régua do score e as "tampas".
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, Iterable, List, Optional, Tuple

from sqlalchemy import and_, func

from models_health_score import HealthScoreAvaliacao, HealthScoreHistorico


# ── Constantes do modelo ─────────────────────────────────────────────────────
PESOS = {
    "resultado": Decimal("0.30"),
    "entregas_v4": Decimal("0.20"),
    "entregas_cliente": Decimal("0.15"),
    "relacionamento": Decimal("0.25"),
    "nps": Decimal("0.10"),
}

# (label, score mínimo, nível). Nível 1 = melhor, 5 = pior.
BANDAS = [
    ("Safe", 85, 1),
    ("Stable", 75, 2),
    ("Care", 64, 3),
    ("Alert", 50, 4),
    ("Danger", None, 5),
]
NIVEL_LABEL = {1: "Safe", 2: "Stable", 3: "Care", 4: "Alert", 5: "Danger"}

ORDEM_BANDEIRA = ["Safe", "Stable", "Care", "Alert", "Danger", "Sem notas", "Onboarding", "Inativo"]

ROTULO_CICLO = {
    "ongoing": "Ongoing",
    "onboarding": "Onboarding",
    "inativo": "Inativo",
}

# Labels legíveis dos pilares
PILARES_LABEL = {
    "resultado": "Resultado (ROI)",
    "entregas_v4": "Entregas V4",
    "entregas_cliente": "Entregas Cliente",
    "relacionamento": "Relacionamento",
    "nps": "NPS",
}


# ── Helpers numéricos ────────────────────────────────────────────────────────
def _dec(value) -> Optional[Decimal]:
    if value is None or value == "":
        return None
    try:
        return Decimal(str(value))
    except Exception:
        return None


def _int_nota(value) -> Optional[int]:
    if value is None or value == "":
        return None
    n = int(round(float(value)))
    if n < 1 or n > 5:
        raise ValueError(f"Nota de pilar inválida: {value!r} (esperado 1..5).")
    return n


def _int_nps(value) -> Optional[int]:
    if value is None or value == "":
        return None
    n = int(round(float(value)))
    if n < 0 or n > 10:
        raise ValueError(f"NPS inválido: {value!r} (esperado 0..10).")
    return n


def nota_resultado(roi, roi_fonte) -> Optional[int]:
    """Nota 1..5 do pilar Resultado. Exige ROI e fonte preenchidos."""
    if not roi_fonte or not str(roi_fonte).strip():
        return None
    v = _dec(roi)
    if v is None:
        return None
    if v <= 0:
        return 1
    if v < Decimal("1.0"):
        return 2
    if v < Decimal("1.5"):
        return 3
    if v < Decimal("3.0"):
        return 4
    return 5


def nota_nps(nps) -> Optional[int]:
    """Nota 1..5 do pilar NPS (0-10)."""
    n = _int_nps(nps)
    if n is None:
        return None
    if n < 3:
        return 1
    if n < 5:
        return 2
    if n < 7:
        return 3
    if n < 9:
        return 4
    return 5


def nivel_por_score(score: Optional[int]) -> Optional[int]:
    if score is None:
        return None
    if score >= 85:
        return 1
    if score >= 75:
        return 2
    if score >= 64:
        return 3
    if score >= 50:
        return 4
    return 5


def _nivel_teto_por_nota(notas: Dict[str, Optional[int]]) -> int:
    presentes = [n for n in notas.values() if n is not None]
    if 1 in presentes:
        return 5
    if 2 in presentes:
        return 3
    return 1


def _nivel_teto_sem_roi(nota_resultado_val: Optional[int]) -> int:
    return 1 if nota_resultado_val is not None else 2


def _nivel_teto_nps(nota_nps_val: Optional[int]) -> int:
    if nota_nps_val is None:
        return 1
    return 6 - nota_nps_val  # 5→1 (Safe) ... 1→5 (Danger)


def calcular_score(notas: Dict[str, Optional[int]]) -> Tuple[Optional[int], Decimal]:
    soma = Decimal("0")
    peso = Decimal("0")
    for chave, peso_pilar in PESOS.items():
        n = notas.get(chave)
        if n is None:
            continue
        soma += Decimal(n) * peso_pilar
        peso += peso_pilar
    if peso == 0:
        return None, Decimal("0")
    media = soma / peso
    bruto = (media - Decimal("1")) / Decimal("4") * Decimal("100")
    score = int(bruto.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    score = max(0, min(100, score))
    return score, peso


def calcular_health(inputs: Dict[str, Any], ciclo_vida: str = "Ongoing") -> Dict[str, Any]:
    """Calcula notas/score/bandeira a partir dos inputs manuais."""
    n_resultado = nota_resultado(inputs.get("roi"), inputs.get("roi_fonte"))
    n_nps = nota_nps(inputs.get("nps"))
    notas = {
        "resultado": n_resultado,
        "entregas_v4": _int_nota(inputs.get("nota_entregas_v4")),
        "entregas_cliente": _int_nota(inputs.get("nota_entregas_cliente")),
        "relacionamento": _int_nota(inputs.get("nota_relacionamento")),
        "nps": n_nps,
    }

    score, peso = calcular_score(notas)
    nivel_regua = nivel_por_score(score)

    cap_nota = _nivel_teto_por_nota(notas)
    cap_roi = _nivel_teto_sem_roi(n_resultado)
    cap_nps = _nivel_teto_nps(n_nps)

    ciclo = ROTULO_CICLO.get(str(ciclo_vida or "").strip().lower(), "Ongoing")

    motivo = ""
    if ciclo == "Ongoing":
        if score is None:
            bandeira = "Sem notas"
            nivel_final = None
        else:
            nivel_final = max(nivel_regua, cap_nota, cap_roi, cap_nps)
            bandeira = NIVEL_LABEL[nivel_final]
            partes = []
            if cap_nota > nivel_regua:
                partes.append("Pilar com nota 1" if 1 in notas.values() else "Pilar com nota 2")
            if cap_roi > nivel_regua:
                partes.append("Sem ROI medido")
            if cap_nps > nivel_regua:
                partes.append("Teto do NPS")
            motivo = " · ".join(partes)
    else:
        bandeira = ciclo
        nivel_final = None

    return {
        "notas": notas,
        "nota_resultado": n_resultado,
        "nota_nps": n_nps,
        "score": score,
        "nivel_regua": nivel_regua,
        "nivel_final": nivel_final,
        "cap_nota": cap_nota,
        "cap_roi": cap_roi,
        "cap_nps": cap_nps,
        "bandeira": bandeira,
        "motivo_teto": motivo,
        "peso_considerado": float(peso),
        "ciclo_vida": ciclo,
    }


# ── Serialização ─────────────────────────────────────────────────────────────
def _jsonable(value):
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    return value


def model_to_dict(m: HealthScoreAvaliacao) -> Dict[str, Any]:
    return {
        "id": m.id,
        "cliente_nome": m.cliente_nome,
        "projeto_pipefy_id": m.projeto_pipefy_id,
        "data_avaliacao": m.data_avaliacao.isoformat() if m.data_avaliacao else None,
        "ciclo_vida": m.ciclo_vida,
        "roi": _jsonable(m.roi),
        "roi_fonte": m.roi_fonte,
        "nota_entregas_v4": m.nota_entregas_v4,
        "nota_entregas_cliente": m.nota_entregas_cliente,
        "nota_relacionamento": m.nota_relacionamento,
        "nps": m.nps,
        "resultado_informado": _jsonable(m.resultado_informado),
        "nota_resultado": m.nota_resultado,
        "nota_nps": m.nota_nps,
        "score": m.score,
        "bandeira": m.bandeira,
        "motivo_teto": m.motivo_teto,
        "peso_considerado": _jsonable(m.peso_considerado),
        "created_at": m.created_at.isoformat() if m.created_at else None,
        "created_by": m.created_by,
        "updated_at": m.updated_at.isoformat() if m.updated_at else None,
        "updated_by": m.updated_by,
    }


def _snapshot(cliente_nome, projeto_pipefy_id, data_avaliacao, ciclo_vida, inputs, calc) -> Dict[str, Any]:
    return {
        "cliente_nome": cliente_nome,
        "projeto_pipefy_id": projeto_pipefy_id,
        "data_avaliacao": data_avaliacao.isoformat() if data_avaliacao else None,
        "ciclo_vida": calc.get("ciclo_vida", ciclo_vida),
        "roi": _jsonable(_dec(inputs.get("roi"))),
        "roi_fonte": inputs.get("roi_fonte"),
        "nota_entregas_v4": calc["notas"].get("entregas_v4"),
        "nota_entregas_cliente": calc["notas"].get("entregas_cliente"),
        "nota_relacionamento": calc["notas"].get("relacionamento"),
        "nps": _jsonable(_int_nps(inputs.get("nps"))),
        "resultado_informado": _jsonable(_dec(inputs.get("resultado_informado"))),
        "nota_resultado": calc.get("nota_resultado"),
        "nota_nps": calc.get("nota_nps"),
        "score": calc.get("score"),
        "bandeira": calc.get("bandeira"),
        "motivo_teto": calc.get("motivo_teto"),
        "peso_considerado": calc.get("peso_considerado"),
    }


# ── Persistência ─────────────────────────────────────────────────────────────
def obter_avaliacao(db, cliente_nome: str, data_avaliacao) -> Optional[HealthScoreAvaliacao]:
    data = _parse_date(data_avaliacao)
    return (
        db.query(HealthScoreAvaliacao)
        .filter(
            HealthScoreAvaliacao.cliente_nome == cliente_nome,
            HealthScoreAvaliacao.data_avaliacao == data,
        )
        .first()
    )


def ultima_avaliacao_ate(db, cliente_nome: str, ate=None) -> Optional[HealthScoreAvaliacao]:
    q = db.query(HealthScoreAvaliacao).filter(HealthScoreAvaliacao.cliente_nome == cliente_nome)
    if ate:
        q = q.filter(HealthScoreAvaliacao.data_avaliacao <= _parse_date(ate))
    return q.order_by(HealthScoreAvaliacao.data_avaliacao.desc()).first()


def carregar_periodo(db, inicio, fim) -> Tuple[Dict[str, HealthScoreAvaliacao], Dict[str, List[HealthScoreAvaliacao]]]:
    """Retorna (última_até_fim por cliente, avaliações dentro do mês por cliente)."""
    inicio = _parse_date(inicio)
    fim = _parse_date(fim)

    sub = (
        db.query(
            HealthScoreAvaliacao.cliente_nome.label("cliente"),
            func.max(HealthScoreAvaliacao.data_avaliacao).label("ultima"),
        )
        .filter(HealthScoreAvaliacao.data_avaliacao <= fim)
        .group_by(HealthScoreAvaliacao.cliente_nome)
        .subquery()
    )
    ultimas_rows = (
        db.query(HealthScoreAvaliacao)
        .join(
            sub,
            and_(
                HealthScoreAvaliacao.cliente_nome == sub.c.cliente,
                HealthScoreAvaliacao.data_avaliacao == sub.c.ultima,
            ),
        )
        .all()
    )
    ultimas = {m.cliente_nome: m for m in ultimas_rows}

    do_mes_rows = (
        db.query(HealthScoreAvaliacao)
        .filter(
            HealthScoreAvaliacao.data_avaliacao >= inicio,
            HealthScoreAvaliacao.data_avaliacao <= fim,
        )
        .order_by(HealthScoreAvaliacao.data_avaliacao.asc())
        .all()
    )
    do_mes: Dict[str, List[HealthScoreAvaliacao]] = {}
    for m in do_mes_rows:
        do_mes.setdefault(m.cliente_nome, []).append(m)

    return ultimas, do_mes


def mapa_bandeiras(db, ate=None) -> Dict[str, Dict[str, Any]]:
    """Bandeira mais recente (<= ate) por cliente, para o badge do hub."""
    ate = _parse_date(ate) if ate else date.today()
    sub = (
        db.query(
            HealthScoreAvaliacao.cliente_nome.label("cliente"),
            func.max(HealthScoreAvaliacao.data_avaliacao).label("ultima"),
        )
        .filter(HealthScoreAvaliacao.data_avaliacao <= ate)
        .group_by(HealthScoreAvaliacao.cliente_nome)
        .subquery()
    )
    rows = (
        db.query(HealthScoreAvaliacao)
        .join(
            sub,
            and_(
                HealthScoreAvaliacao.cliente_nome == sub.c.cliente,
                HealthScoreAvaliacao.data_avaliacao == sub.c.ultima,
            ),
        )
        .all()
    )
    mapa: Dict[str, Dict[str, Any]] = {}
    for m in rows:
        mapa[m.cliente_nome] = {
            "bandeira": m.bandeira or "Sem notas",
            "score": m.score,
            "data_avaliacao": m.data_avaliacao.isoformat() if m.data_avaliacao else None,
            "motivo_teto": m.motivo_teto,
        }
    return mapa


def listar_historico(db, cliente_nome: str, limite: int = 300) -> List[Dict[str, Any]]:
    rows = (
        db.query(HealthScoreHistorico)
        .filter(HealthScoreHistorico.cliente_nome == cliente_nome)
        .order_by(HealthScoreHistorico.alterado_em.desc())
        .limit(limite)
        .all()
    )
    saida = []
    for h in rows:
        saida.append({
            "id": h.id,
            "acao": h.acao,
            "data_avaliacao": h.data_avaliacao.isoformat() if h.data_avaliacao else None,
            "score_antes": h.score_antes,
            "score_depois": h.score_depois,
            "bandeira_antes": h.bandeira_antes,
            "bandeira_depois": h.bandeira_depois,
            "alterado_por": h.alterado_por,
            "alterado_em": h.alterado_em.isoformat() if h.alterado_em else None,
            "dados_antes": h.dados_antes,
            "dados_depois": h.dados_depois,
        })
    return saida


def _aplicar_em_model(model, *, projeto_pipefy_id, ciclo_vida, inputs, calc, usuario, cria=False):
    model.projeto_pipefy_id = projeto_pipefy_id
    model.ciclo_vida = calc.get("ciclo_vida", ciclo_vida)
    model.roi = _dec(inputs.get("roi"))
    model.roi_fonte = (inputs.get("roi_fonte") or None)
    model.nota_entregas_v4 = calc["notas"].get("entregas_v4")
    model.nota_entregas_cliente = calc["notas"].get("entregas_cliente")
    model.nota_relacionamento = calc["notas"].get("relacionamento")
    model.nps = _int_nps(inputs.get("nps"))
    model.resultado_informado = _dec(inputs.get("resultado_informado"))
    model.nota_resultado = calc.get("nota_resultado")
    model.nota_nps = calc.get("nota_nps")
    model.score = calc.get("score")
    model.bandeira = calc.get("bandeira")
    model.motivo_teto = calc.get("motivo_teto")
    model.peso_considerado = Decimal(str(calc.get("peso_considerado") or 0))
    if cria:
        model.created_by = usuario
    else:
        model.updated_at = datetime.now(timezone.utc)
        model.updated_by = usuario


def salvar_avaliacao(
    db,
    *,
    cliente_nome: str,
    projeto_pipefy_id: Optional[int],
    data_avaliacao,
    ciclo_vida: str,
    inputs: Dict[str, Any],
    usuario: Optional[str],
) -> Tuple[HealthScoreAvaliacao, Dict[str, Any], str]:
    data = _parse_date(data_avaliacao)
    calc = calcular_health(inputs, ciclo_vida)

    atual = obter_avaliacao(db, cliente_nome, data)
    depois = _snapshot(cliente_nome, projeto_pipefy_id, data, ciclo_vida, inputs, calc)

    if atual:
        antes = model_to_dict(atual)
        acao = "atualizado"
        _aplicar_em_model(
            atual,
            projeto_pipefy_id=projeto_pipefy_id,
            ciclo_vida=ciclo_vida,
            inputs=inputs,
            calc=calc,
            usuario=usuario,
            cria=False,
        )
    else:
        antes = None
        acao = "criado"
        atual = HealthScoreAvaliacao(cliente_nome=cliente_nome, data_avaliacao=data)
        _aplicar_em_model(
            atual,
            projeto_pipefy_id=projeto_pipefy_id,
            ciclo_vida=ciclo_vida,
            inputs=inputs,
            calc=calc,
            usuario=usuario,
            cria=True,
        )
        db.add(atual)

    db.flush()

    db.add(
        HealthScoreHistorico(
            avaliacao_id=atual.id,
            cliente_nome=cliente_nome,
            data_avaliacao=data,
            acao=acao,
            dados_antes=antes,
            dados_depois=depois,
            score_antes=(antes or {}).get("score"),
            bandeira_antes=(antes or {}).get("bandeira"),
            score_depois=calc.get("score"),
            bandeira_depois=calc.get("bandeira"),
            alterado_por=usuario,
        )
    )

    return atual, calc, acao


# ── Utilidades de apresentação ───────────────────────────────────────────────
def _parse_date(value) -> Optional[date]:
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return datetime.strptime(str(value)[:10], "%Y-%m-%d").date()


def config_publica() -> Dict[str, Any]:
    """Config exposta ao JS (para prévia local idêntica ao backend)."""
    return {
        "pesos": {k: float(v) for k, v in PESOS.items()},
        "bandas": [
            {"label": label, "min": minimo, "nivel": nivel}
            for label, minimo, nivel in BANDAS
        ],
        "pilares_label": PILARES_LABEL,
        "ordem_bandeira": ORDEM_BANDEIRA,
        "roi_faixas": [
            {"op": "lte", "valor": 0, "nota": 1},
            {"op": "lt", "valor": 1.0, "nota": 2},
            {"op": "lt", "valor": 1.5, "nota": 3},
            {"op": "lt", "valor": 3.0, "nota": 4},
            {"op": "gte", "valor": 3.0, "nota": 5},
        ],
        "nps_faixas": [
            {"op": "lt", "valor": 3, "nota": 1},
            {"op": "lt", "valor": 5, "nota": 2},
            {"op": "lt", "valor": 7, "nota": 3},
            {"op": "lt", "valor": 9, "nota": 4},
            {"op": "gte", "valor": 9, "nota": 5},
        ],
    }


EVOLUCAO_BANDAS = ["Safe", "Stable", "Care", "Alert", "Danger"]


def serie_evolucao(db, inicio=None, fim=None) -> Dict[str, Any]:
    """Série semanal: distribuição de flags + média de score por semana preenchida.

    Para cada semana, considera a avaliação mais recente de cada cliente
    (evita duplicar clientes com mais de uma avaliação na semana). Conta apenas
    as 5 flags; Onboarding/Sem notas ficam fora das barras e da média.
    """
    hoje = date.today()
    ini = _parse_date(inicio) or (hoje - timedelta(weeks=11))
    fim_d = _parse_date(fim) or hoje
    if ini > fim_d:
        ini, fim_d = fim_d, ini

    ini_sem = ini - timedelta(days=ini.weekday())
    fim_sem = fim_d - timedelta(days=fim_d.weekday())

    rows = (
        db.query(HealthScoreAvaliacao)
        .filter(
            HealthScoreAvaliacao.data_avaliacao >= ini_sem,
            HealthScoreAvaliacao.data_avaliacao <= fim_d,
        )
        .order_by(HealthScoreAvaliacao.data_avaliacao.asc())
        .all()
    )

    por_semana: Dict[date, Dict[str, HealthScoreAvaliacao]] = {}
    for m in rows:
        semana = m.data_avaliacao - timedelta(days=m.data_avaliacao.weekday())
        bucket = por_semana.setdefault(semana, {})
        atual = bucket.get(m.cliente_nome)
        if atual is None or m.data_avaliacao > atual.data_avaliacao:
            bucket[m.cliente_nome] = m

    buckets = []
    scores_geral: List[int] = []
    atual = ini_sem
    while atual <= fim_sem:
        clientes = por_semana.get(atual, {})
        contagem = {b: 0 for b in EVOLUCAO_BANDAS}
        scores: List[int] = []
        for m in clientes.values():
            if m.bandeira in EVOLUCAO_BANDAS:
                contagem[m.bandeira] += 1
                if m.score is not None:
                    scores.append(int(m.score))
        buckets.append({
            "inicio": atual.isoformat(),
            "fim": (atual + timedelta(days=6)).isoformat(),
            "label": atual.strftime("%d/%m"),
            "contagem": contagem,
            "total": sum(contagem.values()),
            "score_medio": round(sum(scores) / len(scores), 2) if scores else None,
        })
        scores_geral.extend(scores)
        atual += timedelta(weeks=1)

    return {
        "bandas": EVOLUCAO_BANDAS,
        "buckets": buckets,
        "inicio": ini.isoformat(),
        "fim": fim_d.isoformat(),
        "inicio_semana": ini_sem.isoformat(),
        "fim_semana": fim_sem.isoformat(),
        "score_medio_geral": round(sum(scores_geral) / len(scores_geral), 2) if scores_geral else None,
    }


def resumo_carteira(itens: Iterable[Dict[str, Any]]) -> Dict[str, Any]:
    contagem = {label: 0 for label in ORDEM_BANDEIRA}
    receita_por_banda = {label: 0.0 for label in ORDEM_BANDEIRA}
    total = 0
    avaliados = 0
    receita_total = 0.0
    receita_avaliados = 0.0
    receita_risco = 0.0
    clientes_risco = 0

    for item in itens:
        total += 1
        bandeira = item.get("bandeira") or "Sem notas"
        contagem[bandeira] = contagem.get(bandeira, 0) + 1

        try:
            fee = float(item.get("fee_brl") or 0)
        except (TypeError, ValueError):
            fee = 0.0
        receita_total += fee
        receita_por_banda[bandeira] = receita_por_banda.get(bandeira, 0.0) + fee

        avaliado = (
            item.get("score") is not None
            and bandeira not in ("Sem notas", "Onboarding", "Inativo")
        )
        if avaliado:
            avaliados += 1
            receita_avaliados += fee

        if bandeira in ("Alert", "Danger"):
            clientes_risco += 1
            receita_risco += fee

    pct_risco = (receita_risco / receita_avaliados * 100) if receita_avaliados > 0 else 0.0

    receita_danger = receita_por_banda.get("Danger", 0.0)
    receita_alert = receita_por_banda.get("Alert", 0.0)
    pct_danger = (receita_danger / receita_avaliados * 100) if receita_avaliados > 0 else 0.0
    pct_alert = (receita_alert / receita_avaliados * 100) if receita_avaliados > 0 else 0.0

    distribuicao = []
    for label in ORDEM_BANDEIRA:
        qtd = contagem.get(label, 0)
        if qtd <= 0:
            continue
        distribuicao.append({
            "bandeira": label,
            "qtd": qtd,
            "pct": (qtd / total * 100) if total else 0.0,
            "receita": round(receita_por_banda.get(label, 0.0), 2),
        })

    return {
        "total": total,
        "avaliados": avaliados,
        "contagem": contagem,
        "receita_total": round(receita_total, 2),
        "receita_avaliados": round(receita_avaliados, 2),
        "receita_risco": round(receita_risco, 2),
        "clientes_risco": clientes_risco,
        "pct_risco": round(pct_risco, 1),
        "receita_danger": round(receita_danger, 2),
        "clientes_danger": contagem.get("Danger", 0),
        "pct_danger": round(pct_danger, 1),
        "receita_alert": round(receita_alert, 2),
        "clientes_alert": contagem.get("Alert", 0),
        "pct_alert": round(pct_alert, 1),
        "receita_por_banda": {k: round(v, 2) for k, v in receita_por_banda.items()},
        "distribuicao": distribuicao,
    }
