(function () {
  "use strict";

  function cssColor(nome, fallback) {
    var valor = getComputedStyle(document.body)
      .getPropertyValue(nome)
      .trim();
    return valor || fallback;
  }

  function lerDados() {
    var node = document.getElementById("tech-dashboard-data");
    if (!node) return null;
    try {
      return JSON.parse(node.textContent);
    } catch (error) {
      return null;
    }
  }

  function mostrarErro() {
    var alvo = document.getElementById("dashboard-chart-runtime-error");
    if (alvo) alvo.hidden = false;
  }

  function renderRosca(canvasId, labels, valores, cores, palette) {
    var canvas = document.getElementById(canvasId);
    if (!canvas) return;
    new Chart(canvas, {
      type: "doughnut",
      data: {
        labels: labels,
        datasets: [
          {
            data: valores,
            backgroundColor: cores,
            borderColor: palette.surface,
            borderWidth: 4,
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "67%",
        plugins: {
          legend: { position: "bottom" },
          tooltip: {
            callbacks: {
              label: function (context) {
                var total = context.dataset.data.reduce(function (soma, valor) {
                  return soma + Number(valor || 0);
                }, 0);
                var valor = Number(context.raw || 0);
                var pct = total ? Math.round((valor / total) * 100) : 0;
                return context.label + ": " + valor + " (" + pct + "%)";
              },
            },
          },
        },
      },
    });
  }

  function renderIndicadores(dados, palette) {
    var canvas = document.getElementById("dashboard-indicadores-chart");
    if (!canvas) return;
    new Chart(canvas, {
      type: "bar",
      data: {
        labels: [
          "Cancelados",
          "Taxa de finalização",
          "SLA de resposta",
          "SLA de conclusão",
        ],
        datasets: [
          {
            label: "Cancelados (qtd)",
            data: [dados.cancelado, null, null, null],
            backgroundColor: palette.red,
            borderColor: palette.red,
            borderWidth: 1,
            borderRadius: 6,
            maxBarThickness: 56,
            yAxisID: "yCount",
          },
          {
            label: "Percentuais (%)",
            data: [
              null,
              dados.taxa_finalizacao,
              dados.sla_resposta,
              dados.sla_conclusao,
            ],
            backgroundColor: [
              palette.gray,
              palette.green,
              palette.blue,
              palette.amber,
            ],
            borderColor: [
              palette.gray,
              palette.green,
              palette.blue,
              palette.amber,
            ],
            borderWidth: 1,
            borderRadius: 6,
            maxBarThickness: 56,
            yAxisID: "yPct",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "bottom" },
          tooltip: {
            callbacks: {
              label: function (context) {
                if (context.raw === null || context.raw === undefined) return "";
                var sufixo = context.dataset.yAxisID === "yPct" ? "%" : "";
                return context.dataset.label + ": " + context.raw + sufixo;
              },
            },
          },
        },
        scales: {
          x: { grid: { display: false } },
          yCount: {
            position: "left",
            beginAtZero: true,
            ticks: { precision: 0 },
            title: { display: true, text: "Quantidade" },
            grid: { color: cssColor("--color-border", "rgba(148,163,184,.18)") },
          },
          yPct: {
            position: "right",
            beginAtZero: true,
            max: 100,
            ticks: {
              callback: function (valor) {
                return valor + "%";
              },
            },
            title: { display: true, text: "Percentual" },
            grid: { drawOnChartArea: false },
          },
        },
      },
    });
  }

  function iniciar() {
    var dados = lerDados();
    if (!window.Chart || !dados) {
      mostrarErro();
      return;
    }
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.color = cssColor("--color-text-secondary", "#9ca3af");
    var palette = {
      amber: cssColor("--dot-ambar", "#f0ad22"),
      blue: cssColor("--dot-azul", "#69a0ff"),
      green: cssColor("--dot-verde", "#38c98c"),
      gray: cssColor("--dot-cinza", "#8b8b96"),
      red: cssColor("--dot-vermelho", "#f05a5a"),
      surface: cssColor("--color-surface", "#18181b"),
    };

    var projetos = dados.projetos || [];
    renderRosca(
      "dashboard-projetos-chart",
      projetos.map(function (item) {
        return item.label;
      }),
      projetos.map(function (item) {
        return item.value;
      }),
      [palette.amber, palette.blue, palette.gray, palette.green],
      palette
    );

    var chamados = dados.chamados || {};
    renderRosca(
      "dashboard-chamados-chart",
      ["Na fila", "Em atendimento", "Finalizado", "Fechado"],
      [
        chamados.fila || 0,
        chamados.em_atendimento || 0,
        chamados.finalizado || 0,
        chamados.fechado || 0,
      ],
      [palette.amber, palette.blue, palette.green, palette.gray],
      palette
    );

    renderIndicadores(
      {
        cancelado: chamados.cancelado || 0,
        taxa_finalizacao: chamados.taxa_finalizacao || 0,
        sla_resposta: chamados.sla_resposta || 0,
        sla_conclusao: chamados.sla_conclusao || 0,
      },
      palette
    );
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciar);
  } else {
    iniciar();
  }
})();
