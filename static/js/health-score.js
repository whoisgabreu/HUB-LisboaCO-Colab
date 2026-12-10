/* ─── Health Score (tela) ────────────────────────────────────────────────── */
(function () {
    "use strict";

    var CFG = window.HEALTH_SCORE_CFG || { pesos: {}, bandas: [], pilares_label: {} };
    var DATA = window.HEALTH_SCORE_DATA || [];
    var META = window.HEALTH_SCORE_META || { pode_editar: false };
    var editing = null;
    var riskBand = null;

    var BADGE_CLS = {
        Safe: "safe", Stable: "stable", Care: "care", Alert: "alert",
        Danger: "danger", "Sem notas": "empty", Onboarding: "onboarding", Inativo: "inativo"
    };
    var BADGE_ICON = {
        Safe: "fa-shield-heart", Stable: "fa-heart", Care: "fa-hand-holding-heart",
        Alert: "fa-triangle-exclamation", Danger: "fa-heart-crack", "Sem notas": "fa-minus",
        Onboarding: "fa-seedling", Inativo: "fa-circle-minus"
    };
    var NIVEL_LABEL = { 1: "Safe", 2: "Stable", 3: "Care", 4: "Alert", 5: "Danger" };

    function byNome(nome) {
        for (var i = 0; i < DATA.length; i++) {
            if (DATA[i].nome === nome) return DATA[i];
        }
        return null;
    }

    function badgeHtml(bandeira, score) {
        var b = BADGE_CLS[bandeira] ? bandeira : "Sem notas";
        var s = (score === null || score === undefined) ? "" : '<span class="hs-badge-score">' + score + '</span>';
        return '<span class="hs-badge hs-badge-' + BADGE_CLS[b] + '">' +
            '<i class="fas ' + BADGE_ICON[b] + '"></i>' +
            '<span class="hs-badge-label">' + b + '</span>' + s + '</span>';
    }

    function num(v) {
        if (v === "" || v === null || v === undefined) return null;
        var n = Number(v);
        return isNaN(n) ? null : n;
    }

    function calcHealth(inputs, ciclo) {
        var roi = num(inputs.roi);
        var fonte = (inputs.roi_fonte || "").trim();
        var notaResultado = null;
        if (fonte && roi !== null) {
            if (roi <= 0) notaResultado = 1;
            else if (roi < 1.0) notaResultado = 2;
            else if (roi < 1.5) notaResultado = 3;
            else if (roi < 3.0) notaResultado = 4;
            else notaResultado = 5;
        }

        var nps = num(inputs.nps);
        if (nps !== null) { nps = Math.round(nps); if (nps < 0) nps = 0; if (nps > 10) nps = 10; }
        var notaNps = null;
        if (nps !== null) {
            if (nps < 3) notaNps = 1;
            else if (nps < 5) notaNps = 2;
            else if (nps < 7) notaNps = 3;
            else if (nps < 9) notaNps = 4;
            else notaNps = 5;
        }

        function nota(v) { var n = num(v); return n === null ? null : Math.round(n); }

        var notas = {
            resultado: notaResultado,
            entregas_v4: nota(inputs.nota_entregas_v4),
            entregas_cliente: nota(inputs.nota_entregas_cliente),
            relacionamento: nota(inputs.nota_relacionamento),
            nps: notaNps
        };

        var pesos = CFG.pesos || {};
        var soma = 0, peso = 0;
        Object.keys(pesos).forEach(function (k) {
            var n = notas[k];
            if (n !== null && n !== undefined) { soma += n * pesos[k]; peso += pesos[k]; }
        });

        var score = null;
        if (peso > 0) {
            var avg = soma / peso;
            score = Math.round(((avg - 1) / 4) * 100);
            score = Math.max(0, Math.min(100, score));
        }

        var nivelRegua = score === null ? null :
            (score >= 85 ? 1 : score >= 75 ? 2 : score >= 64 ? 3 : score >= 50 ? 4 : 5);

        var vals = Object.keys(notas).map(function (k) { return notas[k]; })
            .filter(function (v) { return v !== null && v !== undefined; });
        var capNota = 1;
        if (vals.indexOf(1) >= 0) capNota = 5;
        else if (vals.indexOf(2) >= 0) capNota = 3;
        var capRoi = notaResultado !== null ? 1 : 2;
        var capNps = notaNps !== null ? (6 - notaNps) : 1;

        var bandeira, motivo = "";
        if (ciclo && ciclo !== "Ongoing") {
            bandeira = ciclo;
        } else if (score === null) {
            bandeira = "Sem notas";
        } else {
            var nivelFinal = Math.max(nivelRegua, capNota, capRoi, capNps);
            bandeira = NIVEL_LABEL[nivelFinal];
            var partes = [];
            if (capNota > nivelRegua) partes.push(vals.indexOf(1) >= 0 ? "Pilar com nota 1" : "Pilar com nota 2");
            if (capRoi > nivelRegua) partes.push("Sem ROI medido");
            if (capNps > nivelRegua) partes.push("Teto do NPS");
            motivo = partes.join(" · ");
        }

        return { score: score, bandeira: bandeira, motivo: motivo, notas: notas, peso: Math.round(peso * 100) / 100 };
    }

    /* ── Filtros ─────────────────────────────────────────────────────────── */
    function aplicarFiltros() {
        var q = (document.getElementById("hsSearch").value || "").toLowerCase().trim();
        var fBand = document.getElementById("hsFiltroBandeira").value;
        var fCiclo = document.getElementById("hsFiltroCiclo").value;
        var fSquad = document.getElementById("hsFiltroSquad").value;

        var linhas = document.querySelectorAll("#hsTable tbody tr[data-nome]");
        var visiveis = 0;
        linhas.forEach(function (tr) {
            var ok = true;
            if (q && (tr.getAttribute("data-search") || "").indexOf(q) < 0) ok = false;
            if (fBand && tr.getAttribute("data-band") !== fBand) ok = false;
            if (fCiclo && tr.getAttribute("data-ciclo") !== fCiclo) ok = false;
            if (fSquad && tr.getAttribute("data-squad") !== fSquad) ok = false;
            if (riskBand && tr.getAttribute("data-band") !== riskBand) ok = false;
            tr.style.display = ok ? "" : "none";
            if (ok) visiveis++;
        });

        var vazio = document.getElementById("hsNoResults");
        if (vazio) vazio.style.display = visiveis === 0 ? "" : "none";
    }

    /* ── Modal de edição ─────────────────────────────────────────────────── */
    function setField(id, val) {
        var el = document.getElementById(id);
        if (!el) return;
        el.value = (val === null || val === undefined) ? "" : val;
    }

    function readField(id) {
        var el = document.getElementById(id);
        return el ? el.value : "";
    }

    function atualizarPreview() {
        var ciclo = editing ? editing.ciclo : "Ongoing";
        var inputs = {
            roi: readField("hsRoi"),
            roi_fonte: readField("hsRoiFonte"),
            nota_entregas_v4: readField("hsV4"),
            nota_entregas_cliente: readField("hsCliente"),
            nota_relacionamento: readField("hsRelac"),
            nps: readField("hsNps")
        };
        var r = calcHealth(inputs, ciclo);
        var alvo = document.getElementById("hsPreview");
        alvo.innerHTML =
            '<div class="hs-preview-score">' + (r.score === null ? "—" : r.score) + '</div>' +
            '<div>' + badgeHtml(r.bandeira, r.score) +
            '<div class="hs-preview-info" style="margin-top:6px;">' +
            (r.motivo ? 'Teto: <b>' + r.motivo + '</b>' : 'Sem teto') +
            ' · Peso considerado: <b>' + r.peso + '</b></div></div>';
    }

    function defaultDate() {
        var hoje = new Date();
        var y = hoje.getFullYear(), m = hoje.getMonth() + 1;
        var selY = META.ano || y, selM = META.mes || m;
        if (selY < y || (selY === y && selM < m)) {
            var last = new Date(selY, selM, 0).getDate();
            return selY + "-" + String(selM).padStart(2, "0") + "-" + String(last).padStart(2, "0");
        }
        return y + "-" + String(m).padStart(2, "0") + "-" + String(hoje.getDate()).padStart(2, "0");
    }

    function openEdit(nome) {
        var c = byNome(nome);
        if (!c) return;
        editing = c;
        var inp = c.inputs || {};
        document.getElementById("hsEditTitle").textContent = c.nome;

        setField("hsData", c.data_avaliacao || defaultDate());
        setField("hsRoi", inp.roi);
        setField("hsRoiFonte", inp.roi_fonte || "");
        setField("hsV4", inp.nota_entregas_v4);
        setField("hsCliente", inp.nota_entregas_cliente);
        setField("hsRelac", inp.nota_relacionamento);
        setField("hsNps", inp.nps);
        setField("hsResultado", inp.resultado_informado);

        var alerta = document.getElementById("hsError");
        alerta.classList.remove("show");
        alerta.textContent = "";
        atualizarPreview();
        document.getElementById("hsEditModal").classList.add("open");
    }

    function closeEdit() {
        document.getElementById("hsEditModal").classList.remove("open");
        editing = null;
    }

    function salvar() {
        if (!editing) return;
        var btn = document.getElementById("hsSalvarBtn");
        var alerta = document.getElementById("hsError");
        alerta.classList.remove("show");

        var payload = {
            cliente_nome: editing.nome,
            data_avaliacao: readField("hsData"),
            roi: readField("hsRoi"),
            roi_fonte: readField("hsRoiFonte"),
            nota_entregas_v4: readField("hsV4"),
            nota_entregas_cliente: readField("hsCliente"),
            nota_relacionamento: readField("hsRelac"),
            nps: readField("hsNps"),
            resultado_informado: readField("hsResultado")
        };

        btn.disabled = true;
        fetch("/health-score/salvar", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        })
            .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
            .then(function (res) {
                if (!res.ok) throw new Error(res.j.error || "Falha ao salvar.");
                window.location.reload();
            })
            .catch(function (e) {
                alerta.textContent = e.message;
                alerta.classList.add("show");
            })
            .finally(function () { btn.disabled = false; });
    }

    /* ── Histórico (drawer) ──────────────────────────────────────────────── */
    function fmt(dt) {
        if (!dt) return "—";
        try { return new Date(dt).toLocaleString("pt-BR"); } catch (e) { return dt; }
    }

    function fmtCurto(dt) {
        if (!dt) return "—";
        try {
            return new Date(dt).toLocaleString("pt-BR", {
                day: "2-digit", month: "2-digit", year: "2-digit",
                hour: "2-digit", minute: "2-digit"
            });
        } catch (e) { return dt; }
    }

    function bandColor(b) {
        return ({ Safe: "#1D9E75", Stable: "#378ADD", Care: "#EF9F27", Alert: "#F97316", Danger: "#E24B4A" })[b] || "#9CA3AF";
    }

    function dash(v) { return (v === null || v === undefined || v === "") ? "—" : v; }

    var PILARES = [
        ["resultado", "Resultado", "nota_resultado"],
        ["entregas_v4", "Entregas V4", "nota_entregas_v4"],
        ["entregas_cliente", "Entregas Cliente", "nota_entregas_cliente"],
        ["relacionamento", "Relacionamento", "nota_relacionamento"],
        ["nps", "NPS", "nota_nps"]
    ];

    var CAMPOS_DIFF = [
        ["ROI (x)", "roi"],
        ["Fonte do ROI", "roi_fonte"],
        ["Entregas V4", "nota_entregas_v4"],
        ["Entregas Cliente", "nota_entregas_cliente"],
        ["Relacionamento", "nota_relacionamento"],
        ["NPS", "nps"],
        ["Resultado informado", "resultado_informado"],
        ["Nota Resultado", "nota_resultado"],
        ["Nota NPS", "nota_nps"],
        ["Score", "score"],
        ["Bandeira", "bandeira"],
        ["Motivo do teto", "motivo_teto"]
    ];

    var hsHistoryChartInstance = null;

    function diffCampos(antes, depois) {
        antes = antes || {};
        depois = depois || {};
        var out = [];
        CAMPOS_DIFF.forEach(function (c) {
            if (dash(antes[c[1]]) !== dash(depois[c[1]])) {
                out.push({ label: c[0], antes: antes[c[1]], depois: depois[c[1]] });
            }
        });
        return out;
    }

    function pillarChips(antes, depois) {
        antes = antes || {};
        depois = depois || {};
        var html = '<div class="hs-ev-pillars">';
        PILARES.forEach(function (p) {
            var vDep = depois[p[2]];
            var vAnt = antes[p[2]];
            var mudou = dash(vAnt) !== dash(vDep);
            html += '<span class="hs-ev-pillar ' + (vDep ? "n" + vDep : "") + (mudou ? " changed" : "") + '" title="' +
                p[1] + ': ' + dash(vAnt) + ' → ' + dash(vDep) + '">' +
                '<b>' + dash(vDep) + '</b><small>' + p[1] + '</small></span>';
        });
        html += '</div>';
        return html;
    }

    function renderChart(itens) {
        var canvas = document.getElementById("hsHistoryChart");
        var empty = document.getElementById("hsHistoryChartEmpty");
        if (!canvas) return;
        if (hsHistoryChartInstance) { hsHistoryChartInstance.destroy(); hsHistoryChartInstance = null; }

        var cron = itens.slice().reverse().filter(function (h) {
            return h.score_depois !== null && h.score_depois !== undefined;
        });
        if (typeof Chart === "undefined" || !cron.length) {
            canvas.style.display = "none";
            if (empty) empty.style.display = "";
            return;
        }
        canvas.style.display = "";
        if (empty) empty.style.display = "none";

        Chart.defaults.color = "#a1a1aa";
        Chart.defaults.font.family = "Poppins";

        var labels = cron.map(function (h) { return fmtCurto(h.alterado_em); });
        var data = cron.map(function (h) { return h.score_depois; });
        var colors = cron.map(function (h) { return bandColor(h.bandeira_depois); });

        var bandLines = {
            id: "hsBandLines",
            afterDraw: function (chart) {
                var y = chart.scales.y, area = chart.chartArea, ctx = chart.ctx;
                [[85, "#1D9E75"], [75, "#378ADD"], [64, "#EF9F27"], [50, "#F97316"]].forEach(function (p) {
                    if (p[0] < y.min || p[0] > y.max) return;
                    var py = y.getPixelForValue(p[0]);
                    ctx.save();
                    ctx.setLineDash([4, 4]);
                    ctx.strokeStyle = p[1];
                    ctx.globalAlpha = 0.45;
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.moveTo(area.left, py);
                    ctx.lineTo(area.right, py);
                    ctx.stroke();
                    ctx.restore();
                });
            }
        };

        hsHistoryChartInstance = new Chart(canvas, {
            type: "line",
            data: {
                labels: labels,
                datasets: [{
                    label: "Score",
                    data: data,
                    borderColor: "#378ADD",
                    backgroundColor: "rgba(55,138,221,0.12)",
                    fill: true,
                    tension: 0.25,
                    pointRadius: 5,
                    pointHoverRadius: 7,
                    pointBackgroundColor: colors,
                    pointBorderColor: colors
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    y: { min: 0, max: 100, ticks: { stepSize: 20 }, grid: { color: "rgba(255,255,255,0.06)" } },
                    x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 6 } }
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: function (ctx) {
                                var h = cron[ctx.dataIndex];
                                var b = h.bandeira_depois || "Sem notas";
                                var m = h.motivo_teto ? " · " + h.motivo_teto : "";
                                return b + " · " + ctx.parsed.y + m;
                            },
                            afterLabel: function (ctx) {
                                var h = cron[ctx.dataIndex];
                                return "por " + (h.alterado_por || "—") + " em " + fmtCurto(h.alterado_em);
                            }
                        }
                    }
                }
            },
            plugins: [bandLines]
        });
    }

    function renderSummary(itens) {
        var el = document.getElementById("hsHistorySummary");
        if (!el) return;
        if (!itens.length) { el.innerHTML = ""; return; }
        var latest = itens[0];
        var datas = {};
        itens.forEach(function (h) { if (h.data_avaliacao) datas[h.data_avaliacao] = 1; });
        el.innerHTML =
            '<div class="hs-sum-item"><span class="hs-sum-label">Agora</span>' +
            badgeHtml(latest.bandeira_depois || "Sem notas", latest.score_depois) + '</div>' +
            '<div class="hs-sum-item"><span class="hs-sum-label">Alterações</span><b>' + itens.length + '</b></div>' +
            '<div class="hs-sum-item"><span class="hs-sum-label">Avaliações</span><b>' + Object.keys(datas).length + '</b></div>' +
            '<div class="hs-sum-item"><span class="hs-sum-label">Última</span><b>' + fmtCurto(latest.alterado_em) + '</b></div>';
    }

    function renderEvents(itens) {
        var html = '<div class="hs-events">';
        itens.forEach(function (h) {
            var antes = h.dados_antes || {};
            var depois = h.dados_depois || {};
            var criado = h.acao === "criado";
            var sAntes = (h.score_antes === null || h.score_antes === undefined) ? "—" : h.score_antes;
            var sDepois = (h.score_depois === null || h.score_depois === undefined) ? "—" : h.score_depois;
            var delta = "";
            if (!criado && typeof h.score_antes === "number" && typeof h.score_depois === "number") {
                var d = h.score_depois - h.score_antes;
                if (d !== 0) delta = '<span class="hs-delta ' + (d > 0 ? "up" : "down") + '">' + (d > 0 ? "+" : "") + d + '</span>';
            }
            var antesBadge = criado
                ? '<span class="hs-new">novo</span>'
                : badgeHtml(h.bandeira_antes || "Sem notas", h.score_antes);
            var diff = diffCampos(antes, depois);
            var diffRows = diff.length
                ? diff.map(function (r) {
                    return '<tr><td>' + r.label + '</td><td>' + dash(r.antes) + '</td><td>' + dash(r.depois) + '</td></tr>';
                }).join("")
                : '<tr><td colspan="3" class="hs-muted">Sem alteração de valores.</td></tr>';

            html += '<div class="hs-event">' +
                '<div class="hs-ev-head">' +
                '<div class="hs-ev-when">' +
                '<b>' + fmt(h.alterado_em) + '</b>' +
                '<small>' + (criado ? "Criado" : "Atualizado") + ' por ' + (h.alterado_por || "—") + '</small>' +
                '</div>' +
                '<div class="hs-ev-transition">' + antesBadge +
                '<i class="fas fa-arrow-right-long hs-ev-arrow"></i>' +
                badgeHtml(h.bandeira_depois || "Sem notas", h.score_depois) + delta +
                '</div>' +
                '</div>' +
                '<div class="hs-ev-meta">' +
                '<span><i class="far fa-calendar"></i> Avaliação de ' + dash(h.data_avaliacao) + '</span>' +
                '<span><i class="fas fa-gauge-high"></i> Score ' + sAntes + ' → ' + sDepois + '</span>' +
                (depois.motivo_teto ? '<span class="hs-ev-motivo"><i class="fas fa-triangle-exclamation"></i> ' + depois.motivo_teto + '</span>' : "") +
                '</div>' +
                pillarChips(antes, depois) +
                '<details class="hs-ev-details">' +
                '<summary>Ver mudanças (' + diff.length + ')</summary>' +
                '<table class="hs-diff"><thead><tr><th>Campo</th><th>Antes</th><th>Depois</th></tr></thead><tbody>' + diffRows + '</tbody></table>' +
                '</details>' +
                '</div>';
        });
        html += '</div>';
        return html;
    }

    function openHistory(nome) {
        var body = document.getElementById("hsHistoryBody");
        var drawer = document.getElementById("hsHistoryDrawer");
        var backdrop = document.getElementById("hsHistoryBackdrop");
        document.getElementById("hsHistoryTitle").textContent = "Histórico · " + nome;
        document.getElementById("hsHistorySub").textContent = "";
        body.innerHTML = '<div class="hs-empty"><i class="fas fa-spinner fa-spin"></i>Carregando…</div>';
        document.getElementById("hsHistorySummary").innerHTML = "";
        document.getElementById("hsHistoryChartWrap").style.display = "";
        drawer.classList.add("open");
        backdrop.classList.add("open");
        drawer.setAttribute("aria-hidden", "false");
        document.body.classList.add("hs-drawer-open");

        fetch("/health-score/historico/" + encodeURIComponent(nome))
            .then(function (r) { return r.json(); })
            .then(function (j) {
                var itens = j.historico || [];
                if (!itens.length) {
                    body.innerHTML = '<div class="hs-empty"><i class="fas fa-clock-rotate-left"></i>Sem histórico ainda.</div>';
                    document.getElementById("hsHistoryChartWrap").style.display = "none";
                    return;
                }
                document.getElementById("hsHistorySub").textContent = itens.length + " evento(s) · " + (j.cliente_nome || nome);
                renderSummary(itens);
                renderChart(itens);
                body.innerHTML = renderEvents(itens);
            })
            .catch(function () {
                body.innerHTML = '<div class="hs-empty"><i class="fas fa-triangle-exclamation"></i>Falha ao carregar histórico.</div>';
            });
    }

    function closeHistory() {
        var drawer = document.getElementById("hsHistoryDrawer");
        var backdrop = document.getElementById("hsHistoryBackdrop");
        if (drawer) { drawer.classList.remove("open"); drawer.setAttribute("aria-hidden", "true"); }
        if (backdrop) backdrop.classList.remove("open");
        document.body.classList.remove("hs-drawer-open");
        if (hsHistoryChartInstance) { hsHistoryChartInstance.destroy(); hsHistoryChartInstance = null; }
    }

    /* ── Bind ────────────────────────────────────────────────────────────── */
    document.addEventListener("DOMContentLoaded", function () {
        var busca = document.getElementById("hsSearch");
        if (busca) busca.addEventListener("input", aplicarFiltros);
        ["hsFiltroBandeira", "hsFiltroCiclo", "hsFiltroSquad"].forEach(function (id) {
            var el = document.getElementById(id);
            if (el) el.addEventListener("change", aplicarFiltros);
        });

        ["hsRoi", "hsRoiFonte", "hsV4", "hsCliente", "hsRelac", "hsNps"].forEach(function (id) {
            var el = document.getElementById(id);
            if (el) el.addEventListener("input", atualizarPreview);
            if (el) el.addEventListener("change", atualizarPreview);
        });

        document.querySelectorAll("[data-hs-edit]").forEach(function (btn) {
            btn.addEventListener("click", function () { openEdit(btn.getAttribute("data-hs-edit")); });
        });
        document.querySelectorAll("[data-hs-history]").forEach(function (btn) {
            btn.addEventListener("click", function () { openHistory(btn.getAttribute("data-hs-history")); });
        });

        var btnSalvar = document.getElementById("hsSalvarBtn");
        if (btnSalvar) btnSalvar.addEventListener("click", salvar);

        document.querySelectorAll("[data-hs-close]").forEach(function (el) {
            el.addEventListener("click", function () {
                var alvo = el.getAttribute("data-hs-close");
                if (alvo === "edit") closeEdit();
                if (alvo === "history") closeHistory();
            });
        });

        if (busca && busca.value.trim()) aplicarFiltros();

        document.querySelectorAll(".hs-modal").forEach(function (m) {
            m.addEventListener("click", function (e) {
                if (e.target === m && m.id === "hsEditModal") closeEdit();
            });
        });

        var riskCards = document.querySelectorAll("[data-risk-band]");
        riskCards.forEach(function (card) {
            var band = card.getAttribute("data-risk-band");
            var toggle = function () {
                riskBand = (riskBand === band) ? null : band;
                riskCards.forEach(function (c) {
                    var active = c.getAttribute("data-risk-band") === riskBand;
                    c.classList.toggle("active", active);
                    c.setAttribute("aria-pressed", active ? "true" : "false");
                    var hint = c.querySelector(".hs-risk-hint");
                    if (hint) {
                        hint.innerHTML = active
                            ? '<i class="fas fa-filter-circle-xmark"></i> Filtro ativo — clique para limpar'
                            : '<i class="fas fa-filter"></i> Clique para filtrar';
                    }
                });
                aplicarFiltros();
            };
            card.addEventListener("click", toggle);
            card.addEventListener("keydown", function (e) {
                if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
            });
        });

        var histBackdrop = document.getElementById("hsHistoryBackdrop");
        if (histBackdrop) histBackdrop.addEventListener("click", closeHistory);

        document.addEventListener("keydown", function (e) {
            if (e.key !== "Escape") return;
            var d = document.getElementById("hsHistoryDrawer");
            if (d && d.classList.contains("open")) closeHistory();
        });
    });

    window.HS = { openEdit: openEdit, openHistory: openHistory };
})();
