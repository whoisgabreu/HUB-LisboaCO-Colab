(function () {
  "use strict";

  var contador = 0;
  var comboAberto = null;

  function normalizar(texto) {
    return String(texto || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  function fecharComboAtual() {
    if (comboAberto && comboAberto.fechar) {
      comboAberto.fechar();
      comboAberto = null;
    }
  }

  function iniciarCombo(select) {
    if (!select || select.dataset.comboReady === "true") return;
    select.dataset.comboReady = "true";

    contador += 1;
    var opcoes = Array.prototype.map.call(select.options, function (opcao) {
      return {
        value: opcao.value,
        label: opcao.textContent.trim(),
        disabled: opcao.disabled,
      };
    });
    if (!opcoes.length) return;

    var statusSeletor = select.getAttribute("data-combo-status") || "";
    var status = statusSeletor ? document.querySelector(statusSeletor) : null;
    var statusPadrao = status ? status.textContent : "";
    var placeholder =
      select.getAttribute("data-combo-placeholder") || "Buscar...";
    var rotuloSelect = document.querySelector('label[for="' + select.id + '"]');
    var ariaLabel =
      select.getAttribute("data-combo-label") ||
      select.getAttribute("aria-label") ||
      (rotuloSelect ? rotuloSelect.textContent.trim() : "Selecionar opção");

    var combo = document.createElement("div");
    combo.className = "chamado-combo";
    select.parentNode.insertBefore(combo, select);
    combo.appendChild(select);
    select.classList.add("chamado-combo-nativo");
    select.setAttribute("tabindex", "-1");
    select.style.display = "none";

    var listaId = "chamado-combo-lista-" + contador;
    var input = document.createElement("input");
    input.type = "text";
    input.id = "chamado-combo-input-" + contador;
    input.className = "chamado-combo-input";
    input.autocomplete = "off";
    input.placeholder = placeholder;
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-controls", listaId);
    input.setAttribute("aria-label", ariaLabel);

    var lista = document.createElement("div");
    lista.id = listaId;
    lista.className = "chamado-combo-lista chamado-combo-lista-portal";
    lista.setAttribute("role", "listbox");
    lista.hidden = true;
    document.body.appendChild(lista);

    combo.appendChild(input);
    if (rotuloSelect) rotuloSelect.setAttribute("for", input.id);

    var filtrados = [];
    var ativo = -1;

    function valorSelecionado() {
      return select.selectedOptions[0] || select.options[0] || null;
    }

    function rotuloSelecionado() {
      var opcao = valorSelecionado();
      return opcao ? opcao.textContent.trim() : "";
    }

    function atualizarStatus(termo) {
      if (!status) return;
      var busca = String(termo || "").trim();
      if (!busca) {
        status.textContent = statusPadrao;
        return;
      }
      var total = filtrados.length;
      if (!total) {
        status.textContent = 'Nenhum resultado encontrado para "' + busca + '".';
      } else {
        status.textContent =
          total + (total === 1 ? " resultado encontrado." : " resultados encontrados.");
      }
    }

    function posicionar() {
      if (lista.hidden) return;
      var rect = input.getBoundingClientRect();
      var largura = Math.max(rect.width, 220);
      lista.style.width = largura + "px";
      lista.style.left = Math.min(rect.left, window.innerWidth - largura - 8) + "px";
      lista.style.top = rect.bottom + 4 + "px";
      var altura = lista.offsetHeight;
      if (
        rect.bottom + 4 + altura > window.innerHeight - 8 &&
        rect.top - 4 - altura > 8
      ) {
        lista.style.top = rect.top - 4 - altura + "px";
      }
    }

    function marcarAtivo(indice) {
      if (!filtrados.length) {
        ativo = -1;
        return;
      }
      ativo = (indice + filtrados.length) % filtrados.length;
      var itens = lista.querySelectorAll(".chamado-combo-opcao");
      itens.forEach(function (item, posicao) {
        item.classList.toggle("ativo", posicao === ativo);
      });
      var alvo = itens[ativo];
      if (alvo) {
        input.setAttribute("aria-activedescendant", alvo.id);
        alvo.scrollIntoView({ block: "nearest" });
      }
    }

    function renderizar(termo) {
      var busca = normalizar(termo);
      filtrados = opcoes.filter(function (opcao) {
        return !busca || normalizar(opcao.label).indexOf(busca) !== -1;
      });
      lista.replaceChildren();
      ativo = -1;
      input.removeAttribute("aria-activedescendant");

      if (!filtrados.length) {
        var vazio = document.createElement("div");
        vazio.className = "chamado-combo-vazio";
        vazio.textContent = "Nenhum resultado encontrado.";
        lista.appendChild(vazio);
      } else {
        filtrados.forEach(function (opcao, indice) {
          var item = document.createElement("button");
          item.type = "button";
          item.id = listaId + "-opcao-" + indice;
          item.className = "chamado-combo-opcao";
          item.setAttribute("role", "option");
          item.setAttribute("aria-selected", opcao.value === select.value ? "true" : "false");
          item.dataset.value = opcao.value;
          item.textContent = opcao.label;
          if (opcao.value === select.value) item.classList.add("selecionado");
          item.addEventListener("mousedown", function (evento) {
            evento.preventDefault();
          });
          item.addEventListener("click", function () {
            selecionar(opcao);
          });
          lista.appendChild(item);
        });
      }
      atualizarStatus(termo);
    }

    function abrir() {
      if (!lista.hidden) return;
      fecharComboAtual();
      lista.hidden = false;
      combo.classList.add("aberto");
      input.setAttribute("aria-expanded", "true");
      comboAberto = { fechar: fechar };
      var termo = input.value === rotuloSelecionado() ? "" : input.value;
      renderizar(termo);
      window.requestAnimationFrame(posicionar);
    }

    function fechar() {
      lista.hidden = true;
      combo.classList.remove("aberto");
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      input.value = rotuloSelecionado();
      if (status) status.textContent = statusPadrao;
      if (comboAberto && comboAberto.fechar === fechar) comboAberto = null;
    }

    function selecionar(opcao) {
      if (!opcao || opcao.disabled) return;
      select.value = opcao.value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
      input.value = opcao.label;
      fechar();
      input.focus();
    }

    function sincronizar() {
      input.value = rotuloSelecionado();
      if (!lista.hidden) renderizar(rotuloSelecionado());
    }

    input.addEventListener("focus", function () {
      abrir();
      input.select();
    });
    input.addEventListener("input", function () {
      abrir();
      renderizar(input.value);
      marcarAtivo(0);
    });

    input.addEventListener("keydown", function (evento) {
      if (evento.key === "ArrowDown") {
        evento.preventDefault();
        abrir();
        marcarAtivo(ativo + 1);
      } else if (evento.key === "ArrowUp") {
        evento.preventDefault();
        abrir();
        marcarAtivo(ativo - 1);
      } else if (evento.key === "Home" && !lista.hidden) {
        evento.preventDefault();
        marcarAtivo(0);
      } else if (evento.key === "End" && !lista.hidden) {
        evento.preventDefault();
        marcarAtivo(filtrados.length - 1);
      } else if (evento.key === "Enter") {
        if (!lista.hidden && ativo >= 0 && filtrados[ativo]) {
          evento.preventDefault();
          selecionar(filtrados[ativo]);
        } else if (!lista.hidden) {
          evento.preventDefault();
          fechar();
        }
      } else if (evento.key === "Escape") {
        evento.preventDefault();
        fechar();
      } else if (evento.key === "Tab") {
        fechar();
      }
    });

    input.addEventListener("blur", function () {
      window.setTimeout(function () {
        if (
          !combo.contains(document.activeElement) &&
          !lista.contains(document.activeElement)
        ) {
          fechar();
        }
      }, 120);
    });

    select.addEventListener("change", sincronizar);

    if (select.form) {
      select.form.addEventListener("submit", function () {
        fechar();
      });
    }

    var detalhes = select.closest("details");
    if (detalhes) {
      detalhes.addEventListener("toggle", function () {
        if (!detalhes.open) fechar();
      });
    }

    sincronizar();
  }

  function iniciarCombos() {
    document
      .querySelectorAll("select[data-chamado-combo]")
      .forEach(iniciarCombo);
  }

  document.addEventListener("click", function (evento) {
    if (
      comboAberto &&
      !evento.target.closest(".chamado-combo") &&
      !evento.target.closest(".chamado-combo-lista-portal")
    ) {
      fecharComboAtual();
    }
  });

  window.addEventListener("resize", fecharComboAtual);
  window.addEventListener(
    "scroll",
    function (evento) {
      if (evento.target.closest && evento.target.closest(".chamado-combo-lista-portal")) {
        return;
      }
      fecharComboAtual();
    },
    true
  );

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciarCombos);
  } else {
    iniciarCombos();
  }
})();
