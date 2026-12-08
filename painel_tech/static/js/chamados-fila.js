(function () {
  "use strict";

  function iniciar() {
    var raiz = document.querySelector("[data-chamado-posicoes-url]");
    if (!raiz) return;
    var url = raiz.getAttribute("data-chamado-posicoes-url");
    if (!url) return;
    var alvos = document.querySelectorAll("[data-chamado-posicao]");
    if (!alvos.length) return;

    var consultando = false;

    function atualizar() {
      if (consultando || document.hidden) return;
      consultando = true;
      fetch(url, {
        credentials: "same-origin",
        headers: { "X-Requested-With": "XMLHttpRequest" },
      })
        .then(function (resposta) {
          return resposta.ok ? resposta.json() : null;
        })
        .then(function (dados) {
          if (!dados || !dados.posicoes) return;
          alvos.forEach(function (elemento) {
            var id = elemento.getAttribute("data-chamado-posicao");
            var posicao = dados.posicoes[id];
            if (posicao === undefined || posicao === null) return;
            var valor = elemento.querySelector(
              "[data-chamado-posicao-valor]"
            );
            if (valor) {
              valor.textContent = "#" + posicao;
            } else {
              elemento.textContent = "#" + posicao;
            }
          });
        })
        .catch(function () {
          /* silencioso: tenta novamente no próximo ciclo */
        })
        .finally(function () {
          consultando = false;
        });
    }

    window.setInterval(atualizar, 5000);
    atualizar();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciar);
  } else {
    iniciar();
  }
})();
