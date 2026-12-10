/* ─── Evolução do Health Score (componente compartilhado) ─────────────────
 * Uso: definir window.HS_EVOLUCAO (série) e window.HS_EVOLUCAO_TARGET (id do
 * canvas). Renderiza barras empilhadas por flag + linha da média do score.
 */
(function () {
    "use strict";

    var instances = {};
    var STORAGE_KEY = "hs.evolution.open";

    var BAND_COLORS = {
        Safe: "#1D9E75",
        Stable: "#378ADD",
        Care: "#EF9F27",
        Alert: "#F97316",
        Danger: "#E24B4A"
    };

    function bandColor(b) {
        return BAND_COLORS[b] || "#9CA3AF";
    }

    function render(canvasId, data) {
        var canvas = document.getElementById(canvasId);
        if (!canvas) return;

        if (instances[canvasId]) {
            instances[canvasId].destroy();
            instances[canvasId] = null;
        }

        var emptyEl = document.getElementById(canvasId + "Empty") ||
            document.getElementById("hsEvolutionEmpty");

        var buckets = (data && data.buckets) || [];
        var bandas = (data && data.bandas) || ["Safe", "Stable", "Care", "Alert", "Danger"];

        var temBarra = buckets.some(function (b) { return (b.total || 0) > 0; });
        var temLinha = buckets.some(function (b) {
            return b.score_medio !== null && b.score_medio !== undefined;
        });

        if (typeof Chart === "undefined" || !buckets.length || (!temBarra && !temLinha)) {
            canvas.style.display = "none";
            if (emptyEl) emptyEl.style.display = "";
            return;
        }
        canvas.style.display = "";
        if (emptyEl) emptyEl.style.display = "none";

        Chart.defaults.color = "#a1a1aa";
        Chart.defaults.font.family = "Poppins";

        var labels = buckets.map(function (b) { return b.label; });

        var datasets = bandas.map(function (band) {
            return {
                type: "bar",
                label: band,
                stack: "flags",
                data: buckets.map(function (b) {
                    return (b.contagem && b.contagem[band]) || 0;
                }),
                backgroundColor: bandColor(band),
                borderWidth: 0,
                borderRadius: 2,
                maxBarThickness: 28
            };
        });

        datasets.push({
            type: "line",
            label: "Score",
            data: buckets.map(function (b) {
                return (b.score_medio === undefined) ? null : b.score_medio;
            }),
            yAxisID: "y1",
            borderColor: "#E24B4A",
            backgroundColor: "#E24B4A",
            borderWidth: 2,
            pointRadius: 3,
            pointHoverRadius: 5,
            tension: 0.3,
            spanGaps: true,
            fill: false
        });

        instances[canvasId] = new Chart(canvas, {
            type: "bar",
            data: { labels: labels, datasets: datasets },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: "index", intersect: false },
                scales: {
                    x: {
                        stacked: true,
                        grid: { display: false },
                        ticks: { autoSkip: true, maxRotation: 0 }
                    },
                    y: {
                        stacked: true,
                        beginAtZero: true,
                        title: { display: true, text: "Clientes" },
                        grid: { color: "rgba(255,255,255,0.06)" },
                        ticks: { precision: 0 }
                    },
                    y1: {
                        position: "right",
                        beginAtZero: true,
                        min: 0,
                        max: 100,
                        title: { display: true, text: "Score" },
                        grid: { drawOnChartArea: false },
                        ticks: { stepSize: 25 }
                    }
                },
                plugins: {
                    legend: {
                        position: "bottom",
                        labels: { usePointStyle: true, boxWidth: 10, boxHeight: 10 }
                    },
                    tooltip: {
                        callbacks: {
                            label: function (ctx) {
                                var v = ctx.parsed.y;
                                if (v === null || v === undefined) return ctx.dataset.label + ": —";
                                return ctx.dataset.label + ": " + v;
                            },
                            footer: function (items) {
                                if (!items.length) return "";
                                var b = buckets[items[0].dataIndex];
                                if (!b) return "";
                                return "Total de flags: " + (b.total || 0);
                            }
                        }
                    }
                }
            }
        });
    }

    window.renderHealthEvolution = render;

    function renderNow(canvasId) {
        if (instances[canvasId]) {
            requestAnimationFrame(function () {
                if (instances[canvasId]) instances[canvasId].resize();
            });
        } else {
            render(canvasId, window.HS_EVOLUCAO);
        }
    }

    function init() {
        var canvasId = window.HS_EVOLUCAO_TARGET;
        if (!canvasId || !window.HS_EVOLUCAO) return;

        var canvas = document.getElementById(canvasId);
        if (!canvas) return;

        var details = canvas.closest("details");
        if (!details) {
            render(canvasId, window.HS_EVOLUCAO);
            return;
        }

        var stored = null;
        try { stored = localStorage.getItem(STORAGE_KEY); } catch (e) { /* noop */ }

        if (stored === "1") details.open = true;
        if (details.open) render(canvasId, window.HS_EVOLUCAO);

        details.addEventListener("toggle", function () {
            try { localStorage.setItem(STORAGE_KEY, details.open ? "1" : "0"); } catch (e) { /* noop */ }
            if (details.open) renderNow(canvasId);
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
