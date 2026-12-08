(function () {
  "use strict";

  function iniciarChat() {
    var raiz = document.querySelector("[data-chamado-chat]");
    if (!raiz) return;
    var mensagens = raiz.querySelector("[data-chamado-chat-mensagens]");
    var form = raiz.querySelector("[data-chamado-chat-form]");
    if (!mensagens) return;

    var pollUrl = raiz.getAttribute("data-poll-url") || "";
    var postUrl = raiz.getAttribute("data-post-url") || "";
    var ultimoId = parseInt(raiz.getAttribute("data-ultimo-id") || "0", 10) || 0;
    var enviando = false;
    var consultando = false;

    function pertoDoFim() {
      return (
        mensagens.scrollHeight - mensagens.scrollTop - mensagens.clientHeight < 80
      );
    }

    function rolarParaFim() {
      mensagens.scrollTop = mensagens.scrollHeight;
    }

    function idsExistentes() {
      var ids = {};
      mensagens.querySelectorAll("[data-comentario-id]").forEach(function (item) {
        ids[item.getAttribute("data-comentario-id")] = true;
      });
      return ids;
    }

    function atualizarUltimo(header) {
      var valor = parseInt(header || "0", 10);
      if (!isNaN(valor) && valor > ultimoId) ultimoId = valor;
      raiz.setAttribute("data-ultimo-id", String(ultimoId));
    }

    function anexar(html, rolar) {
      if (!html) return;
      var template = document.createElement("template");
      template.innerHTML = html.trim();
      var existentes = idsExistentes();
      var adicionou = false;
      Array.prototype.forEach.call(template.content.children, function (no) {
        var id = no.getAttribute("data-comentario-id");
        if (id && existentes[id]) return;
        mensagens.appendChild(no);
        if (id) existentes[id] = true;
        adicionou = true;
      });
      if (adicionou && rolar) rolarParaFim();
    }

    function consultar() {
      if (consultando || document.hidden || !pollUrl) return;
      consultando = true;
      var rolar = pertoDoFim();
      fetch(pollUrl + "?desde=" + encodeURIComponent(ultimoId), {
        credentials: "same-origin",
        headers: { "X-Requested-With": "XMLHttpRequest" },
      })
        .then(function (resposta) {
          if (!resposta.ok) throw new Error("Falha ao atualizar o chat.");
          atualizarUltimo(resposta.headers.get("X-Ultimo-Comentario"));
          return resposta.text();
        })
        .then(function (html) {
          anexar(html, rolar);
        })
        .catch(function () {
          /* silencioso: tenta novamente no próximo ciclo */
        })
        .finally(function () {
          consultando = false;
        });
    }

    if (form && postUrl) {
      form.addEventListener("submit", function (evento) {
        evento.preventDefault();
        if (enviando) return;
        var botao = form.querySelector("button[type='submit']");
        var texto = form.querySelector("textarea[name='texto']");
        if (!texto || !texto.value.trim()) return;
        enviando = true;
        if (botao) botao.disabled = true;
        fetch(postUrl, {
          method: "POST",
          body: new FormData(form),
          credentials: "same-origin",
          headers: { "X-Requested-With": "XMLHttpRequest" },
        })
          .then(function (resposta) {
            if (!resposta.ok) {
              return resposta.json().then(function (dados) {
                throw new Error((dados && dados.erro) || "Não foi possível enviar.");
              }).catch(function (erro) {
                if (erro && erro.message) throw erro;
                throw new Error("Não foi possível enviar.");
              });
            }
            atualizarUltimo(resposta.headers.get("X-Ultimo-Comentario"));
            return resposta.text();
          })
          .then(function (html) {
            anexar(html, true);
            texto.value = "";
            texto.focus();
          })
          .catch(function (erro) {
            window.alert(erro.message || "Não foi possível enviar o comentário.");
          })
          .finally(function () {
            enviando = false;
            if (botao) botao.disabled = false;
          });
      });
    }

    rolarParaFim();
    window.setInterval(consultar, 5000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciarChat);
  } else {
    iniciarChat();
  }
})();
