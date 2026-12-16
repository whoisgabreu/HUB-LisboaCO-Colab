/**
 * dashboard_mrr.js — Dashboard histórico de MRR, churn, clientes e LTV.
 * Consome window.MRR_DATA (resumo, serie, ranking) injetado pelo template.
 */
(function () {
    "use strict";

    const DATA = window.MRR_DATA || { resumo: {}, serie: [], ranking: [] };
    const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
    const brlCompact = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", compactDisplay: "short", maximumFractionDigits: 1 });
    const brlK = (v) => {
        const n = Number(v) || 0;
        if (Math.abs(n) >= 1e6) return "R$ " + (n / 1e6).toFixed(1).replace(".", ",") + "M";
        if (Math.abs(n) >= 1e3) return "R$ " + (n / 1e3).toFixed(1).replace(".", ",") + "k";
        return "R$ " + n.toFixed(0);
    };
    const num = new Intl.NumberFormat("pt-BR");
    const pct = (v) => `${((v || 0) * 100).toFixed(2)}%`;
    const pctBR = (v) => `${((v || 0) * 100).toFixed(1).replace(".", ",")}%`;
    const trunc = (s, n) => {
        const t = String(s == null ? "" : s);
        return t.length > n ? t.slice(0, n) + "…" : t;
    };

    let charts = {};

    function el(id) { return document.getElementById(id); }

    function periodoMeses() {
        const sel = el("mrrPeriodo");
        return sel ? parseInt(sel.value, 10) : 24;
    }

    function serieFiltrada() {
        const n = periodoMeses();
        return n > 0 ? DATA.serie.slice(-n) : DATA.serie.slice();
    }

    function renderKpis() {
        const r = DATA.resumo || {};
        const serie = DATA.serie || [];
        const ultima = serie.length ? serie[serie.length - 1] : {};
        const mrrAnterior = (ultima.mrr_anterior !== null && ultima.mrr_anterior !== undefined)
            ? ultima.mrr_anterior
            : ((r.mrr_atual || 0) - (r.delta_mrr || 0));

        if (el("kpiMrr")) el("kpiMrr").textContent = brlK(r.mrr_atual || 0);
        if (el("kpiMrrRef")) el("kpiMrrRef").textContent = r.ultimo ? `Ref. ${r.ultimo}` : "";

        const varPct = mrrAnterior ? (r.delta_mrr || 0) / mrrAnterior : null;
        if (el("kpiDelta")) {
            el("kpiDelta").textContent = varPct === null ? "—"
                : `${varPct >= 0 ? "+" : ""}${(varPct * 100).toFixed(1).replace(".", ",")}%`;
            el("kpiDelta").className = "mrr-kpi-center-value " + (varPct >= 0 ? "up" : "down");
        }
        if (el("kpiDeltaSub")) {
            const dv = r.delta_mrr;
            el("kpiDeltaSub").textContent = (dv === null || dv === undefined)
                ? "vs mês anterior"
                : `${dv >= 0 ? "+" : ""}${brl.format(dv)} vs mês anterior`;
        }

        if (el("kpiChurn")) el("kpiChurn").textContent = brlK(r.churn_valor || 0);
        if (el("kpiChurnSub")) {
            el("kpiChurnSub").textContent =
                `${pctBR(r.churn_pct || 0)} do MRR anterior · ${num.format(r.churn_qtd || 0)} cliente(s)`;
        }
        if (el("kpiChurnPct")) el("kpiChurnPct").textContent = pctBR(r.churn_pct || 0);
        if (el("kpiChurnRetencao")) el("kpiChurnRetencao").textContent = `Retenção ${pctBR(1 - (r.churn_pct || 0))}`;
        if (el("kpiClientes")) el("kpiClientes").textContent = num.format(r.clientes || 0);
        if (el("kpiClientesSub")) el("kpiClientesSub").textContent = `${num.format(r.churn_qtd || 0)} churns no mês`;
        if (el("kpiLtvMedio")) el("kpiLtvMedio").textContent = brlK(r.ltv_medio || 0);
        if (el("kpiLtvSub")) el("kpiLtvSub").textContent = `${num.format((DATA.ranking_ativos || []).length)} clientes ativos`;

        renderKpiDonuts(r, mrrAnterior);
    }

    function donutPayload(labels, data, colors, emptyLabel) {
        const total = data.reduce((a, b) => a + (Number(b) || 0), 0);
        if (total > 0) return { labels, data, colors };
        return { labels: [emptyLabel || "Sem dados"], data: [1], colors: ["rgba(148,163,184,0.25)"] };
    }

    function kpiDonut(key, canvasId, payload, fmt) {
        if (typeof Chart === "undefined") return;
        const canvas = el(canvasId);
        if (!canvas) return;
        destroy(key);
        charts[key] = new Chart(canvas, {
            type: "doughnut",
            data: {
                labels: payload.labels,
                datasets: [{
                    data: payload.data,
                    backgroundColor: payload.colors,
                    borderWidth: 0,
                    hoverOffset: 4,
                }],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: "72%",
                plugins: {
                    legend: { display: false },
                    tooltip: { callbacks: { label: (ctx) => `${ctx.label}: ${fmt(ctx.parsed)}` } },
                },
                animation: { duration: 350 },
            },
        });
    }

    function renderKpiDonuts(r, mrrAnterior) {
        if (typeof Chart === "undefined") return;
        Chart.defaults.font.family = Chart.defaults.font.family || "Poppins";

        // 1) MRR: por squad; com uma única squad (ex.: Geral), Top 5 clientes + Outros
        const squads = {};
        (DATA.ranking_ativos || []).forEach((c) => {
            const s = String(c.squad_atribuida || "Sem squad").trim() || "Sem squad";
            squads[s] = (squads[s] || 0) + (Number(c.mrr_atual) || 0);
        });
        const entries = Object.entries(squads).sort((a, b) => b[1] - a[1]);
        const palette = ["#378ADD", "#1D9E75", "#EF9F27", "#8B5CF6", "#F97316", "#94A3B8"];
        let labels;
        let data;
        let outros;
        let refTexto = r.ultimo ? `Ref. ${r.ultimo}` : "";
        if (entries.length <= 1) {
            const clientes = (DATA.ranking_ativos || [])
                .map((c) => ({ nome: c.nome || "Cliente", mrr: Number(c.mrr_atual) || 0 }))
                .sort((a, b) => b.mrr - a.mrr);
            const top = clientes.slice(0, 5);
            labels = top.map((c) => c.nome);
            data = top.map((c) => c.mrr);
            outros = clientes.slice(5).reduce((a, c) => a + c.mrr, 0);
            if (outros > 0) { labels.push("Outros"); data.push(outros); }
            refTexto += (refTexto ? " · " : "") + "Top 5 clientes";
        } else {
            labels = entries.slice(0, 5).map((e) => e[0]);
            data = entries.slice(0, 5).map((e) => e[1]);
            outros = entries.slice(5).reduce((a, e) => a + e[1], 0);
            if (outros > 0) { labels.push("Outros"); data.push(outros); }
        }
        const refEl = el("kpiMrrRef");
        if (refEl) refEl.textContent = refTexto;
        kpiDonut("kpiMrr", "kpiDonutMrr",
            donutPayload(labels, data, palette.slice(0, Math.max(labels.length, 1)), "Sem MRR"),
            (v) => brlCompact.format(v || 0));

        // 2) Variação (arco; escala 0-50%)
        const varPct = mrrAnterior ? (r.delta_mrr || 0) / mrrAnterior : 0;
        const frac = Math.min(Math.abs(varPct) / 0.5, 1) * 100;
        const varColor = varPct >= 0 ? "#1D9E75" : "#E24B4A";
        kpiDonut("kpiDelta", "kpiDonutDelta",
            { labels: ["Variação", "Restante"], data: [frac, Math.max(0, 100 - frac)], colors: [varColor, "rgba(148,163,184,0.18)"] },
            (v) => `${Number(v || 0).toFixed(0)}%`);

        // 3) Churn R$ (retido × churn)
        const churn = Number(r.churn_valor) || 0;
        const retido = Math.max((Number(mrrAnterior) || 0) - churn, 0);
        kpiDonut("kpiChurnValor", "kpiDonutChurnValor",
            donutPayload(["Retido", "Churn"], [retido, churn], ["#1D9E75", "#E24B4A"], "Sem churn"),
            (v) => brlCompact.format(v || 0));

        // 4) Churn % (retenção × churn)
        const cp = Number(r.churn_pct) || 0;
        kpiDonut("kpiChurnPct", "kpiDonutChurnPct",
            donutPayload(["Retenção", "Churn"], [Math.max(0, 1 - cp) * 100, cp * 100], ["#1D9E75", "#E24B4A"], "Sem churn"),
            (v) => `${Number(v || 0).toFixed(1).replace(".", ",")}%`);

        // 5) Clientes ativos × churns do mês
        kpiDonut("kpiClientes", "kpiDonutClientes",
            donutPayload(["Ativos", "Churn no mês"], [r.clientes || 0, r.churn_qtd || 0], ["#1D9E75", "#E24B4A"], "Sem clientes"),
            (v) => num.format(v || 0));

        // 6) LTV por faixa
        const bands = [
            { label: "< 50k", min: 0, max: 50000 },
            { label: "50–100k", min: 50000, max: 100000 },
            { label: "100–250k", min: 100000, max: 250000 },
            { label: "250k+", min: 250000, max: Infinity },
        ];
        const counts = bands.map(() => 0);
        (DATA.ranking_ativos || []).forEach((c) => {
            const ltv = Number(c.ltv) || 0;
            for (let i = 0; i < bands.length; i++) {
                if (ltv >= bands[i].min && ltv < bands[i].max) { counts[i]++; break; }
            }
        });
        kpiDonut("kpiLtv", "kpiDonutLtv",
            donutPayload(bands.map((b) => b.label), counts, ["#378ADD", "#1D9E75", "#EF9F27", "#8B5CF6"], "Sem dados"),
            (v) => `${num.format(v || 0)} cliente(s)`);
    }

    function baseOpts(extra) {
        return Object.assign({
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: "index", intersect: false },
            plugins: { legend: { display: false } },
        }, extra || {});
    }

    function destroy(name) {
        if (charts[name]) { charts[name].destroy(); charts[name] = null; }
    }

    function renderCharts() {
        if (typeof Chart === "undefined") return;
        Chart.defaults.font.family = "Poppins";
        Chart.defaults.color = getComputedStyle(document.body).getPropertyValue("--text-muted") || "#a1a1aa";

        const serie = serieFiltrada();
        const labels = serie.map((s) => s.label);

        // MRR
        destroy("mrr");
        charts.mrr = new Chart(el("mrrChart"), {
            type: "line",
            data: {
                labels,
                datasets: [{
                    label: "MRR",
                    data: serie.map((s) => s.mrr),
                    borderColor: "#378ADD",
                    backgroundColor: "rgba(55,138,221,0.08)",
                    fill: true,
                    tension: 0.3,
                    pointRadius: 2,
                }],
            },
            options: baseOpts({
                scales: {
                    y: { ticks: { callback: (v) => brlCompact.format(v) } },
                    x: { ticks: { autoSkip: true, maxRotation: 0 } },
                },
                plugins: {
                    legend: { display: false },
                    tooltip: { callbacks: { label: (c) => " MRR: " + brl.format(c.parsed.y) } },
                },
            }),
        });

        // Churn R$ (bar) + % (line)
        destroy("churn");
        charts.churn = new Chart(el("churnChart"), {
            data: {
                labels,
                datasets: [
                    {
                        type: "bar",
                        label: "Churn (R$)",
                        data: serie.map((s) => s.churn),
                        backgroundColor: "rgba(226,75,74,0.55)",
                        yAxisID: "y",
                        borderRadius: 4,
                    },
                    {
                        type: "line",
                        label: "Churn %",
                        data: serie.map((s) => (s.churn_pct || 0) * 100),
                        borderColor: "#EF9F27",
                        backgroundColor: "#EF9F27",
                        yAxisID: "y1",
                        tension: 0.3,
                        pointRadius: 2,
                    },
                ],
            },
            options: baseOpts({
                scales: {
                    y: { position: "left", ticks: { callback: (v) => brlCompact.format(v) } },
                    y1: { position: "right", grid: { drawOnChartArea: false }, ticks: { callback: (v) => v + "%" } },
                    x: { ticks: { autoSkip: true, maxRotation: 0 } },
                },
                plugins: {
                    legend: { display: true, position: "bottom", labels: { boxWidth: 10, font: { size: 10 } } },
                },
            }),
        });

        // Clientes
        destroy("clientes");
        charts.clientes = new Chart(el("clientesChart"), {
            type: "line",
            data: {
                labels,
                datasets: [{
                    label: "Clientes",
                    data: serie.map((s) => s.clientes),
                    borderColor: "#1D9E75",
                    backgroundColor: "rgba(29,158,117,0.08)",
                    fill: true,
                    tension: 0.3,
                    pointRadius: 2,
                }],
            },
            options: baseOpts({
                scales: {
                    y: { ticks: { precision: 0 } },
                    x: { ticks: { autoSkip: true, maxRotation: 0 } },
                },
                plugins: { legend: { display: false } },
            }),
        });

        // Top LTV
        const top = (DATA.ranking || []).slice(0, 10);
        destroy("ltv");
        charts.ltv = new Chart(el("ltvChart"), {
            type: "bar",
            data: {
                labels: top.map((c) => c.nome || `Projeto ${c.projeto_pipefy_id}`),
                datasets: [{
                    label: "LTV",
                    data: top.map((c) => c.ltv),
                    backgroundColor: "rgba(239,159,39,0.6)",
                    borderRadius: 4,
                }],
            },
            options: baseOpts({
                indexAxis: "y",
                scales: {
                    x: { ticks: { callback: (v) => brlCompact.format(v) } },
                    // No eixo de categorias o callback recebe o ÍNDICE; converte para o nome do cliente
                    y: { ticks: { autoSkip: false, callback: function (val) { return trunc(this.getLabelForValue(val), 22); } } },
                },
                plugins: {
                    legend: { display: false },
                    tooltip: { callbacks: { label: (c) => " LTV: " + brl.format(c.parsed.x) } },
                },
            }),
        });
    }

    function statusClasse(s) {
        if (s === "Ativo") return "ativo";
        if (s === "Inativo") return "inativo";
        return "neutro";
    }

    let filtroAtual = "";
    const pag = { page: 1, size: 10 };

    function linhasFiltradas(filtro) {
        const termo = (filtro || "").toLowerCase();
        return (DATA.ranking_ativos || DATA.ranking || []).filter((c) =>
            !termo || (c.nome || "").toLowerCase().includes(termo)
        );
    }

    function renderPaginacao(total) {
        const box = el("mrrPaginacao");
        if (!box) return;
        const numPag = Math.max(1, Math.ceil(total / pag.size));
        if (pag.page > numPag) pag.page = numPag;
        const ini = total === 0 ? 0 : (pag.page - 1) * pag.size + 1;
        const fim = Math.min(total, pag.page * pag.size);
        let paginas = "";
        for (let p = 1; p <= Math.min(numPag, 30); p++) {
            paginas += `<button class="mrr-pag-btn ${p === pag.page ? "atual" : ""}" onclick="MRR.paginar(${p})">${p}</button>`;
        }
        box.innerHTML = `
            <span class="mrr-pag-info">${num.format(ini)}–${num.format(fim)} de ${num.format(total)}</span>
            <select class="mrr-pag-size" onchange="MRR.mudarTamanho(this.value)">
                ${[10, 15, 25].map((s) => `<option value="${s}" ${s === pag.size ? "selected" : ""}>${s}/pág</option>`).join("")}
            </select>
            <button class="mrr-pag-btn" onclick="MRR.paginar(${pag.page - 1})" ${pag.page <= 1 ? "disabled" : ""}>‹</button>
            ${paginas}
            <button class="mrr-pag-btn" onclick="MRR.paginar(${pag.page + 1})" ${pag.page >= numPag ? "disabled" : ""}>›</button>
        `;
    }

    function renderTabela(filtro) {
        filtroAtual = filtro || "";
        const tbody = el("mrrTabela");
        if (!tbody) return;
        const rows = linhasFiltradas(filtroAtual);
        renderPaginacao(rows.length);
        const start = (pag.page - 1) * pag.size;
        const slice = rows.slice(start, start + pag.size);
        if (!slice.length) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:1.5rem;">Nenhum cliente ativo encontrado.</td></tr>';
            return;
        }
        tbody.innerHTML = slice.map((c) => `
            <tr class="mrr-linha-cliente" title="Ver extrato mensal"
                onclick="MRR.extrato(${c.projeto_pipefy_id}, '${(c.nome || "").replace(/'/g, "\\'")}')">
                <td>${c.nome || ("Projeto " + c.projeto_pipefy_id)}</td>
                <td>${brl.format(c.ltv || 0)}</td>
                <td>${num.format(c.meses_ativo || 0)}</td>
                <td>${brl.format(c.mrr_atual || 0)}</td>
                <td><span class="mrr-status ${statusClasse(c.status_atual)}">${c.status_atual || "—"}</span></td>
                <td>${c.data_inicio || "—"}</td>
            </tr>
        `).join("");
    }

    async function extrato(pid, nome) {
        let linhas = [];
        try {
            linhas = await apiExtrato(pid);
        } catch (e) {
            HubModal.alert(e.message);
            return;
        }
        if (!linhas.length) { HubModal.alert("Sem histórico cadastrado para este cliente."); return; }
        let prev = null;
        const html = `<div class="mrr-extrato">
            ${linhas.map((l) => {
                const fee = l.fee != null ? l.fee : "—";
                const variou = prev !== null && l.fee !== null && parseFloat(l.fee) !== prev;
                const sinal = variou && l.fee > prev ? "▲" : (variou ? "▼" : "");
                if (l.fee !== null && l.fee !== "") prev = parseFloat(l.fee);
                return `<div class="mrr-extrato-linha ${variou ? "variou" : ""}">
                    <span class="mrr-extrato-mes">${String(l.mes).padStart(2, "0")}/${l.ano}</span>
                    <span class="mrr-extrato-fee">${fee} ${l.moeda || ""} ${sinal ? `<em class="mrr-extrato-var">${sinal}</em>` : ""}</span>
                    <span class="mrr-extrato-brl">${l.fee_brl != null ? brl.format(l.fee_brl) : "—"}</span>
                    <span class="mrr-extrato-status ${statusClasse(l.status)}">${l.status || "—"}${l.manual ? " · manual" : ""}</span>
                </div>`;
            }).join("")}
        </div>`;
        HubModal.alert(html, { html: true, title: nome || ("Projeto " + pid), okLabel: "Fechar", wide: true });
    }

    async function apiExtrato(pid) {
        const r = await fetch(`/api/mrr/cliente/extrato?projeto=${pid}`);
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Erro ao carregar extrato");
        return d;
    }

    function paginar(p) { pag.page = Number(p); renderTabela(filtroAtual); }
    function mudarTamanho(s) { pag.size = Number(s); pag.page = 1; renderTabela(filtroAtual); }

    document.addEventListener("DOMContentLoaded", () => {
        if (!DATA.serie || !DATA.serie.length) return;
        renderKpis();
        renderCharts();
        renderTabela("");

        const sel = el("mrrPeriodo");
        if (sel) sel.addEventListener("change", renderCharts);

        const busca = el("mrrBusca");
        if (busca) busca.addEventListener("input", (e) => { pag.page = 1; renderTabela(e.target.value); });
    });

    window.MRR = { paginar, mudarTamanho, extrato };
})();

/* ─── Modo TV ─────────────────────────────────────────────────────────────
 * Layout de tela cheia para a TV do escritório. Entra pelo botão (fullscreen)
 * ou por ?tv=1 (kiosk). Auto-refresh a cada 10 min e relógio.
 */
(function () {
    "use strict";

    var REFRESH_MS = 10 * 60 * 1000;
    var clockTimer = null;
    var refreshTimer = null;

    function pad(n) { return String(n).padStart(2, "0"); }
    function isTv() { return document.body.classList.contains("mrr-tv"); }

    function tick() {
        var el = document.getElementById("tvClock");
        if (!el) return;
        var d = new Date();
        el.textContent = pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
    }

    function startClock() {
        tick();
        if (!clockTimer) clockTimer = setInterval(tick, 1000);
    }
    function stopClock() {
        if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
    }

    function startRefresh() {
        if (!refreshTimer) {
            refreshTimer = setInterval(function () { window.location.reload(); }, REFRESH_MS);
        }
    }
    function stopRefresh() {
        if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
    }

    function markUpdated() {
        var el = document.getElementById("tvUltimaAtualizacao");
        if (!el) return;
        var d = new Date();
        el.textContent = "Atualizado às " + pad(d.getHours()) + ":" + pad(d.getMinutes());
    }

    function resizeCharts() {
        setTimeout(function () { window.dispatchEvent(new Event("resize")); }, 60);
    }

    function setUrl(tv) {
        try {
            var url = new URL(window.location.href);
            if (tv) url.searchParams.set("tv", "1");
            else url.searchParams.delete("tv");
            window.history.replaceState({}, "", url.pathname + url.search);
        } catch (e) { /* noop */ }
    }

    function enterTv(fullscreen) {
        document.body.classList.add("mrr-tv");
        setUrl(true);
        startClock();
        markUpdated();
        startRefresh();
        resizeCharts();
        if (fullscreen) {
            var root = document.documentElement;
            if (root.requestFullscreen) root.requestFullscreen().catch(function () {});
        }
    }

    function exitTv() {
        document.body.classList.remove("mrr-tv");
        setUrl(false);
        stopClock();
        stopRefresh();
        if (document.fullscreenElement && document.exitFullscreen) {
            document.exitFullscreen().catch(function () {});
        }
        resizeCharts();
    }

    function init() {
        var tvQuery = new URLSearchParams(window.location.search).get("tv") === "1";
        if (tvQuery || isTv()) enterTv(false);

        var enter = document.getElementById("tvEnter");
        if (enter) enter.addEventListener("click", function () { enterTv(true); });

        var exit = document.getElementById("tvExit");
        if (exit) exit.addEventListener("click", exitTv);

        document.addEventListener("fullscreenchange", function () {
            if (!document.fullscreenElement && isTv()) exitTv();
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
