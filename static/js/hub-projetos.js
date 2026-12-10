let currentSlide = 'ativos';
let currentClientData = null;
let currentProjectData = null;
let currentHistorico = null;
let isEditMode = false;
let podeEditarProjetoAtual = false;
let projectVinculosLocal = []; // ESTADO LOCAL DE VÍNCULOS
let ctxDocPodeEditar = false;
let ctxDocEditando = false;
let ctxDocOriginal = '';
let ctxDocCarregado = false;
let ctxVersaoId = null;
let ctxDocBaseId = null;
let contasProjeto = [];
let contasPodeEditar = false;
let contaEditandoId = null;
const PROJETOS_CACHE = {}; // cache cliente→projetos (chave: `${tipo}::${nomeLower}`)
const TIPO_STATUS = { ativo: 'Ativo', onetime: 'Onetime', onboarding: 'Onboarding', inativo: 'Inativo' };

const FIELD_LABELS = {
    nome: 'Nome', documento: 'Documento', fee: 'Fee', moeda: 'Moeda',
    squad_atribuida: 'Squad', produto_contratado: 'Produto contratado',
    data_de_inicio: 'Data de início', data_fim: 'Data fim', cohort: 'Cohort', step: 'Step',
    meta_account_id: 'Meta account', google_account_id: 'Google account',
    orcamento_midia_meta: 'Orçamento Meta', orcamento_midia_google: 'Orçamento Google',
    fase_do_pipefy: 'Fase do Pipefy', informacoes_gerais: 'Informações gerais',
    url_webhook_gchat: 'Webhook', ekyte_workspace: 'Ekyte workspace',
    responsavel_projeto: 'Responsável', contrato_variavel: 'Contrato variável',
    status: 'Status', pipefy_id: 'Pipefy ID', id: 'ID',
    cliente: 'Cliente', localizacao_regiao_atuacao: 'Região de atuação',
    segmento_nicho: 'Segmento / nicho', publico_alvo: 'Público-alvo',
    objetivo_meta_principal: 'Objetivo / meta', contato_principal_decisor: 'Contato principal',
    equipe_responsavel: 'Equipe responsável', outros_contatos_chave: 'Outros contatos-chave',
    canais_midia_ativos: 'Canais de mídia', id_google: 'ID do Google', act_meta: 'ID da Meta (act)',
    ids_rastreamento: 'IDs de rastreamento', tracking_crm: 'Ferramenta de tracking / CRM',
    orcamento_midia_mensal: 'Orçamento mensal', benchmark_cpl_referencia: 'Benchmark / CPL',
    estrategia_campanha_atual: 'Estratégia / campanha', tom_voz_posicionamento: 'Tom de voz / posicionamento',
    must_donts_restricoes: "Must-dos / Don'ts e restrições",
    o_que_funciona: 'O que funciona', o_que_nao_funciona: 'O que não funciona',
    ticket_medio_financeiro: 'Ticket médio', forma_pagamento: 'Forma de pagamento',
    relacionamento_alertas: 'Relacionamento / alertas',
    pendencias_proximos_passos: 'Pendências / próximos passos',
    link_drive_documentos: 'Link do Drive', motivo_atualizacao: 'Motivo da atualização',
    contexto_geral: 'Documento do projeto',
};

function rotuloCampo(field) {
    return FIELD_LABELS[field] || String(field || '').replace(/_/g, ' ');
}

function escHtml(s) {
    return String(s === null || s === undefined ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* ==============================
UTILITÁRIOS DE MOEDA
================================ */

function formatCurrency(value, currency) {
    return window.ValorMonetario.formatCurrency(value, currency);
}

function parseValorMonetario(value) {
    return window.ValorMonetario.parse(value);
}

function formatarValorInteiro(value) {
    return window.ValorMonetario.formatInteger(value);
}

function formatarValorInput(input, tipo) {
    if (!input) return;
    if (tipo === 'moeda') {
        const moeda = (document.getElementById('modal_moeda') || {}).value || 'BRL';
        window.ValorMonetario.formatInput(input, moeda);
    } else {
        window.ValorMonetario.formatIntegerInput(input);
    }
}

/* ==============================
TABS / FILTRO
================================ */

function switchTab(ev, tab) {
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    ev.currentTarget.classList.add('active');

    document.querySelectorAll('.slide-content').forEach(slide => slide.classList.remove('active'));
    document.getElementById(`slide-${tab}`).classList.add('active');

    currentSlide = tab;
    filterClients();
}

// function filterClients() {
//     const searchValue = document.getElementById('searchInput').value.toLowerCase();
//     const activeSlide = document.querySelector('.slide-content.active');
//     const cards = activeSlide.querySelectorAll('.project-card');

//     cards.forEach(card => {
//         const clientName = (card.getAttribute('data-cliente') || '').toLowerCase();
//         card.style.display = clientName.includes(searchValue) ? 'block' : 'none';
//     });
// }

function filterClients(inputEl) {
    // Lê o valor do próprio campo que disparou o evento (evita pegar input errado/vazio)
    const searchEl = inputEl || document.getElementById('searchInput');
    const searchValue = (searchEl && searchEl.value ? searchEl.value : '').toLowerCase().trim();

    const squadFilterEl = document.getElementById('squadFilter');
    const squadValue = squadFilterEl ? squadFilterEl.value.toLowerCase().trim() : '';

    // Cards do slide ativo; com fallback se a classe .active não estiver presente
    const activeSlide = document.querySelector('.slide-content.active');
    const cards = (activeSlide || document).querySelectorAll('.project-card');

    cards.forEach(card => {
        const clientName = (card.getAttribute('data-cliente') || '').toLowerCase();
        const squadName  = (card.getAttribute('data-squad') || '').toLowerCase();

        const matchSearch = !searchValue
            || clientName.includes(searchValue)
            || squadName.includes(searchValue);

        const matchSquad = !squadValue || squadName === squadValue;

        // O CSS da página usa `.project-card { display: flex !important }`,
        // então é preciso usar !important para conseguir esconder o card.
        if (matchSearch && matchSquad) {
            card.style.removeProperty('display'); // volta ao display do CSS (flex)
        } else {
            card.style.setProperty('display', 'none', 'important');
        }
    });

    updateTabCounts();
}

function updateTabCounts() {
    const searchEl = document.getElementById('searchInput');
    const searchValue = (searchEl && searchEl.value ? searchEl.value : '').toLowerCase().trim();

    const squadFilterEl = document.getElementById('squadFilter');
    const squadValue = squadFilterEl ? squadFilterEl.value.toLowerCase().trim() : '';

    ['ativos', 'onetime', 'onboarding', 'inativos'].forEach(slideName => {
        const slide = document.getElementById(`slide-${slideName}`);
        if (!slide) return;

        const cards = slide.querySelectorAll('.project-card');
        let count = 0;

        if (!searchValue && !squadValue) {
            count = cards.length;
        } else {
            cards.forEach(card => {
                const clientName = (card.getAttribute('data-cliente') || '').toLowerCase();
                const squadName  = (card.getAttribute('data-squad') || '').toLowerCase();

                const matchSearch = !searchValue
                    || clientName.includes(searchValue)
                    || squadName.includes(searchValue);

                const matchSquad = !squadValue || squadName === squadValue;

                if (matchSearch && matchSquad) count++;
            });
        }

        const tabBtn = document.querySelector(`.tab-btn[onclick*="'${slideName}'"]`);
        if (tabBtn) {
            const countEl = tabBtn.querySelector('.tab-count');
            if (countEl) countEl.textContent = count;
        }
    });
}

function populateSquadFilter() {
    const select = document.getElementById('squadFilter');
    if (!select) return;

    while (select.options.length > 1) {
        select.remove(1);
    }

    const squads = new Set();
    document.querySelectorAll('.project-card').forEach(card => {
        const s = (card.getAttribute('data-squad') || '').trim();
        if (s) squads.add(s);
    });

    const sorted = Array.from(squads).sort();
    sorted.forEach(squad => {
        const opt = document.createElement('option');
        opt.value = squad;
        opt.textContent = squad.replace(/\b\w/g, c => c.toUpperCase());
        select.appendChild(opt);
    });
}

document.addEventListener('DOMContentLoaded', populateSquadFilter);

document.addEventListener('DOMContentLoaded', function () {
    const feeInput = document.getElementById('modal_fee');
    if (feeInput) {
        feeInput.addEventListener('blur', () => formatarValorInput(feeInput, 'moeda'));
    }

    ['modal_orcamento_midia_meta', 'modal_orcamento_midia_google'].forEach(id => {
        const input = document.getElementById(id);
        if (input) input.addEventListener('blur', () => formatarValorInput(input, 'inteiro'));
    });
});


/* ==============================
MODAL CLIENTE
================================ */

async function openClientModal(cardElement) {
    const clienteNome = cardElement.querySelector('.project-title').textContent;
    const tipo = cardElement.getAttribute('data-tipo');
    const chave = `${tipo}::${clienteNome.toLowerCase()}`;

    let projetos = PROJETOS_CACHE[chave];
    const nomeExato = cardElement.getAttribute('data-cliente-nome') || clienteNome;
    if (!projetos) {
        try {
            const resp = await fetch(
                `/api/projetos/por-cliente?nome=${encodeURIComponent(nomeExato)}&status=${encodeURIComponent(TIPO_STATUS[tipo] || '')}`
            );
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || 'Erro ao carregar projetos');
            projetos = Array.isArray(data) ? data : [];
            PROJETOS_CACHE[chave] = projetos;
        } catch (e) {
            if (window.HubModal) HubModal.alert('Erro ao carregar projetos: ' + e.message);
            return;
        }
    }

    const formatarData = (dataISO) => {
        if (!dataISO) return '—';
        const [ano, mes, dia] = dataISO.split('T')[0].split('-');
        return `${dia}/${mes}/${ano}`;
    };

    currentClientData = { nome: clienteNome, projetos, tipo };

    document.getElementById('clientModalTitle').textContent = `Projetos de: ${clienteNome}`;

    const projectsList = document.getElementById('projectsList');
    projectsList.innerHTML = '';

    // Totais por moeda
    const totais = {};
    projetos.forEach(projeto => {
        const m = (projeto.moeda || 'BRL').toUpperCase();
        const fee = Number(projeto.fee || 0);
        if (fee) totais[m] = (totais[m] || 0) + fee;
    });
    const totaisHtml = Object.entries(totais)
        .map(([m, v]) => formatCurrency(v, m))
        .filter(Boolean)
        .map(f => `<span class="project-total-item">${f}</span>`)
        .join(' ');

    const totalItem = document.createElement('div');
    totalItem.className = 'project-total-fee';
    totalItem.innerHTML = `<strong>Fees:</strong> ${totaisHtml || '—'}`;
    projectsList.appendChild(totalItem);

    // Lista projetos
    const statusTxt = (t) => ({ ativo: 'Ativo', onetime: 'One-time', onboarding: 'Onboarding', inativo: 'Inativo' }[t] || '');
    projetos.forEach(projeto => {
        const feeFormatado = formatCurrency(projeto.fee, projeto.moeda);

        const projectItem = document.createElement('div');
        projectItem.className = 'project-list-item';
        projectItem.innerHTML = `
            <div class="project-item-info">
                <div class="project-item-head">
                    <h4>${projeto.produto_contratado || 'Sem nome'}</h4>
                    ${statusTxt(tipo) ? `<span class="project-badge badge-${tipo}">${statusTxt(tipo)}</span>` : ''}
                </div>
                <div class="project-meta-chips">
                    <span class="project-meta-chip"><i class="fa-solid fa-sitemap"></i> ${projeto.squad_atribuida || 'N/A'}</span>
                    <span class="project-meta-chip"><i class="fa-solid fa-money-bill-wave"></i> ${feeFormatado || '—'}</span>
                    <span class="project-meta-chip"><i class="fa-regular fa-calendar"></i> Desde ${formatarData(projeto.data_de_inicio)}</span>
                </div>
            </div>
            <button class="btn-view">
                <i class="fa-solid fa-eye"></i> Ver Detalhes
            </button>
        `;

        projectItem.querySelector('.btn-view').addEventListener('click', (e) => {
            e.stopPropagation();
            openProjectModal(projeto, tipo);
        });

        projectsList.appendChild(projectItem);
    });

    document.getElementById('clientModal').classList.add('active');
    document.body.style.overflow = 'hidden';
}

function closeClientModal() {
    document.getElementById('clientModal').classList.remove('active');
    document.body.style.overflow = 'auto';
    currentClientData = null;
}

/* ==============================
MODAL PROJETO
================================ */

function openProjectModal(projectData, tipoProjeto) {
    currentProjectData = projectData;
    currentHistorico = projectData.extra?.historico || [];

    const acessos = (window.APP_CONFIG && window.APP_CONFIG.acessosTelas) || {};
    const souResponsavel = !!(projectData.responsavel_projeto && window.APP_CONFIG
        && projectData.responsavel_projeto === window.APP_CONFIG.userEmail);
    podeEditarProjetoAtual = acessos.projetos === 'editar' || souResponsavel;

    switchProjectTab('dados');
    carregarContextoProjeto(projectData.pipefy_id);
    carregarContasProjeto(projectData.pipefy_id);

    isEditMode = false;
    setEditMode(false);
    const editBtnModal = document.getElementById('editBtn');
    if (editBtnModal) editBtnModal.style.display = podeEditarProjetoAtual ? 'inline-flex' : 'none';

    document.getElementById('projectModalTitle').textContent =
        projectData.nome || 'Detalhes do Projeto';

    document.getElementById('modal_projeto_id').value = projectData.id || '';
    document.getElementById('modal_tipo_projeto').value = tipoProjeto || '';
    document.getElementById('modal_nome').value = projectData.nome || '';
    document.getElementById('modal_pipefy_id').value = projectData.pipefy_id || '';
    document.getElementById('modal_documento').value = projectData.documento || '';
    document.getElementById('modal_fee').value = formatCurrency(projectData.fee, projectData.moeda);
    document.getElementById('modal_moeda').value = projectData.moeda || 'BRL';
    document.getElementById('modal_squad').value = projectData.squad_atribuida || '';
    document.getElementById('modal_produto').value = projectData.produto_contratado || '';
    document.getElementById('modal_step').value = projectData.step || '';
    document.getElementById('modal_informacoes').value = projectData.informacoes_gerais || '';
    document.getElementById('modal_cohort').value = projectData.cohort || '';
    document.getElementById('modal_orcamento_midia_meta').value = formatarValorInteiro(projectData.orcamento_midia_meta);
    document.getElementById('modal_orcamento_midia_google').value = formatarValorInteiro(projectData.orcamento_midia_google);
    document.getElementById('modal_fase_pipefy').value = projectData.fase_do_pipefy || '';
    document.getElementById('modal_webhook_url').value = projectData.url_webhook_gchat || '';
    document.getElementById('modal_ekyte_workspace').value = projectData.ekyte_workspace || '';
    loadResponsavelOptions(projectData.responsavel_projeto || '');
    
    // Campo: Contrato Variável
    const checkboxContratoVar = document.getElementById('modal_contrato_variavel');
    const labelContratoVar = document.getElementById('contrato_variavel_label');
    if (checkboxContratoVar) {
        checkboxContratoVar.checked = !!projectData.contrato_variavel;
        if (labelContratoVar) {
            labelContratoVar.textContent = projectData.contrato_variavel
                ? 'Faturamento variável ativo'
                : 'Faturamento variável inativo';
        }
        // Atualiza label ao mudar o checkbox
        checkboxContratoVar.onchange = function() {
            if (labelContratoVar) {
                labelContratoVar.textContent = this.checked
                    ? 'Faturamento variável ativo'
                    : 'Faturamento variável inativo';
            }
        };
    }


    let pipefyButton = document.getElementById("pipefyButton");

    pipefyButton.onclick = (e) => {
        if (e.button === 0) {
            window.open(
                `/kanban?card_id=${projectData.pipefy_id}`,
                '_blank'
            );
        }
    };

    // if (projectData.data_de_inicio) {
    //     document.getElementById('modal_data_inicio').value =
    //         String(projectData.data_de_inicio).split('T')[0];
    // } else {
    //     document.getElementById('modal_data_inicio').value = '';
    // }

    // if (projectData.data_fim) {
    //     document.getElementById('modal_data_fim').value =
    //         String(projectData.data_fim).split('T')[0];
    // } else {
    //     document.getElementById('modal_data_fim').value = '';
    // }

    const dataInicio = projectData.data_de_inicio;

    if (dataInicio && !String(dataInicio).includes('2900')) {
        document.getElementById('modal_data_inicio').value =
            String(dataInicio).split('T')[0];
    } else {
        document.getElementById('modal_data_inicio').value = '';
    }

    const dataFim = projectData.data_fim;

    if (dataFim && !String(dataFim).includes('2900')) {
        document.getElementById('modal_data_fim').value =
            String(dataFim).split('T')[0];
    } else {
        document.getElementById('modal_data_fim').value = '';
    }

    // Mostrar/esconder botão de histórico
    const historyBtn = document.getElementById('historyBtn');
    if (historyBtn) {
        if (currentHistorico && currentHistorico.length > 0) {
            historyBtn.style.display = 'flex';
        } else {
            historyBtn.style.display = 'none';
        }
    }

    document.getElementById('clientModal').classList.remove('active');
    document.getElementById('projectModal').classList.add('active');

    // CARREGAR VÍNCULOS E INVESTIDORES ATIVOS
    loadProjectVinculos(projectData.pipefy_id);
    if (podeEditarProjetoAtual) {
        loadActiveInvestors();
        // Define data de hoje como padrão no date picker de vincular
        const vincularDataInput = document.getElementById('vincularDataInicio');
        if (vincularDataInput) vincularDataInput.value = _todayISO();
    }
}

function closeProjectModal() {
    document.getElementById('projectModal').classList.remove('active');
    document.body.style.overflow = 'auto';
    currentProjectData = null;
    currentHistorico = null;
    isEditMode = false;
    podeEditarProjetoAtual = false;
    ctxDocEditando = false;
    contasProjeto = [];
    contasPodeEditar = false;
    contaEditandoId = null;
    setEditMode(false);
}

function backToClientModal() {
    document.getElementById('projectModal').classList.remove('active');
    if (currentClientData) {
        const { nome, projetos, tipo } = currentClientData;

        document.getElementById('clientModalTitle').textContent = `Projetos de: ${nome}`;

        const projectsList = document.getElementById('projectsList');
        projectsList.innerHTML = '';

        const formatarData = (dataISO) => {
            if (!dataISO) return '—';
            const [ano, mes, dia] = dataISO.split('T')[0].split('-');
            return `${dia}/${mes}/${ano}`;
        };

        let totalFee = 0;
        let moeda = null;
        projetos.forEach(projeto => {
            if (projeto.fee) {
                totalFee += Number(projeto.fee);
                moeda = projeto.moeda;
            }
        });

        const totalFeeFormatado = formatCurrency(totalFee, moeda);

        const totalItem = document.createElement('div');
        totalItem.className = 'project-total-fee';
        totalItem.innerHTML = `
            <strong>Fee Total:</strong> ${totalFeeFormatado || '—'}
        `;
        projectsList.appendChild(totalItem);

        projetos.forEach(projeto => {
            const feeFormatado = formatCurrency(projeto.fee, projeto.moeda);

            const projectItem = document.createElement('div');
            projectItem.className = 'project-list-item';
            projectItem.innerHTML = `
                <div class="project-item-info">
                    <h4>${projeto.produto_contratado || 'Sem nome'}</h4>
                    <p>
                        Squad: ${projeto.squad_atribuida || 'N/A'} |
                        Fee: ${feeFormatado || '—'} |
                        Data Inicio: ${formatarData(projeto.data_de_inicio)}
                    </p>
                </div>
                <button class="btn-view">
                    <i class="fa-solid fa-eye"></i> Ver Detalhes
                </button>
            `;

            projectItem.querySelector('.btn-view').addEventListener('click', (e) => {
                e.stopPropagation();
                openProjectModal(projeto, tipo);
            });

            projectsList.appendChild(projectItem);
        });

        document.getElementById('clientModal').classList.add('active');
    }
    isEditMode = false;
    setEditMode(false);
}

function toggleEditMode() {
    if (!podeEditarProjetoAtual) return;
    isEditMode = !isEditMode;
    setEditMode(isEditMode);
    renderVinculos(); // 🔥 ESSENCIAL (Atualiza botões de remover)
}

function setEditMode(enable) {
    const inputs = document.querySelectorAll('#projectForm input, #projectForm select, #projectForm textarea');
    inputs.forEach(input => {
        // Documento e contas têm edição própria, independente do Editar global.
        if (input.closest && (input.closest('#ctxDocEditor') || input.closest('.contas-panel'))) return;
        // PERMITIR EDIÇÃO DE NOME E FEE NO HUB LOCAL
        if (input.id !== 'modal_projeto_id' && input.id !== 'modal_tipo_projeto' && input.id !== 'modal_pipefy_id' && input.id !== 'modal_fase_pipefy') {
            if (input.id === 'modal_contrato_variavel') {
                input.disabled = !enable || !podeEditarProjetoAtual;
            } else {
                input.disabled = !enable;
            }
        }
    });

    // Mostrar/esconder ações de vinculação
    const vinculosActions = document.getElementById('vinculosActions');
    if (vinculosActions) vinculosActions.style.display = enable ? 'flex' : 'none';

    const editBtn = document.getElementById('editBtn');
    const saveBtn = document.getElementById('saveBtn');

    if (!editBtn || !saveBtn) return;

    saveBtn.style.display = enable ? 'inline-flex' : 'none';
    editBtn.innerHTML = enable
        ? '<i class="fa-solid fa-xmark"></i> Cancelar'
        : '<i class="fa-solid fa-pen-to-square"></i> Editar';
}

/* ==============================
MODAL HISTÓRICO
================================ */

function openHistoryModal() {
    const historyContent = document.getElementById('historyContent');
    
    if (!currentHistorico || currentHistorico.length === 0) {
        historyContent.innerHTML = `
            <div class="empty-history">
                <i class="fa-solid fa-clock-rotate-left"></i>
                <h3>Sem histórico</h3>
                <p>Nenhuma alteração foi registrada para este projeto</p>
            </div>
        `;
    } else {
        // Ordenar por data (mais recente primeiro)
        const sortedHistory = [...currentHistorico].sort((a, b) => 
            new Date(b.data) - new Date(a.data)
        );
        
        historyContent.innerHTML = sortedHistory.map(item => {
            const date = new Date(item.data);
            const formattedDate = date.toLocaleString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
            
            const changes = Object.entries(item.alteracoes || {}).map(([field, values]) => {
                const antes = values.antes ?? '';
                const depois = values.depois ?? '';
                return `
                    <div class="change-item">
                        <div class="change-field">${escHtml(rotuloCampo(field))}</div>
                        <div class="change-values">
                            <div class="change-box before">
                                <span class="change-badge before">Antes</span>
                                <div class="change-value">${escHtml(antes) || '<em>vazio</em>'}</div>
                            </div>
                            <div class="change-arrow">
                                <i class="fa-solid fa-arrow-right"></i>
                            </div>
                            <div class="change-box after">
                                <span class="change-badge after">Depois</span>
                                <div class="change-value">${escHtml(depois) || '<em>vazio</em>'}</div>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');
            
            return `
                <div class="history-card">
                    <div class="history-header">
                        <div class="history-date">
                            <i class="fa-solid fa-calendar-days"></i>
                            ${formattedDate}
                        </div>
                        <div class="history-user">
                            <i class="fa-solid fa-user"></i>
                            ${escHtml(item.usuario || 'Sistema')}
                        </div>
                    </div>
                    <div class="history-changes">
                        ${changes}
                    </div>
                </div>
            `;
        }).join('');
    }
    
    document.getElementById('historyModal').classList.add('active');
}

function closeHistoryModal() {
    document.getElementById('historyModal').classList.remove('active');
}

/* ==============================
RECARREGAR DADOS
================================ */
async function recarregarDados() {
    try {
        const response = await fetch('/api/projetos/listar');
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const dados = await response.json();
        atualizarCards(dados);
    } catch (error) {
        console.error('Erro ao recarregar dados locais:', error);
        if (window.showToast) {
            window.showToast(
                'Alterações salvas, mas ocorreu um erro ao atualizar a página. Recarregue (F5) para ver os dados atualizados.',
                'error'
            );
        }
    }
}

/* ==============================
RECRIAR CARDS
============================== */
var HS_BADGE_CLS = {
    'Safe': 'safe', 'Stable': 'stable', 'Care': 'care', 'Alert': 'alert',
    'Danger': 'danger', 'Sem notas': 'empty', 'Onboarding': 'onboarding', 'Inativo': 'inativo'
};
var HS_BADGE_ICON = {
    'Safe': 'fa-shield-heart', 'Stable': 'fa-heart', 'Care': 'fa-hand-holding-heart',
    'Alert': 'fa-triangle-exclamation', 'Danger': 'fa-heart-crack', 'Sem notas': 'fa-minus',
    'Onboarding': 'fa-seedling', 'Inativo': 'fa-circle-minus'
};

function hsBadgeHtml(bandeira, score) {
    var b = HS_BADGE_CLS[bandeira] ? bandeira : 'Sem notas';
    var s = (score === null || score === undefined) ? '' : '<span class="hs-badge-score">' + score + '</span>';
    return '<span class="hs-badge hs-badge-' + HS_BADGE_CLS[b] + '">' +
        '<i class="fas ' + HS_BADGE_ICON[b] + '"></i>' +
        '<span class="hs-badge-label">' + b + '</span>' + s + '</span>';
}

function atualizarCards(dados) {
    const tiposMap = {
        'ativos': 'ativo',
        'onetime': 'onetime', 
        'onboarding': 'onboarding',
        'inativos': 'inativo'
    };

    ['ativos', 'onetime', 'onboarding', 'inativos'].forEach(tipoSlide => {
        const slide = document.getElementById(`slide-${tipoSlide}`);
        if (!slide) return;

        const grid = slide.querySelector('.projects-grid');
        if (!grid) return;

        const projetosPorCliente = {};
        const tipoProjeto = tiposMap[tipoSlide];
        
        // Agrupar projetos por cliente
        if (dados[tipoSlide] && Array.isArray(dados[tipoSlide])) {
            dados[tipoSlide].forEach(item => {
                const projeto = item.projetos; // Acessar o objeto interno
                const nomeCliente = projeto.nome || 'Sem nome'; // nome = cliente
                
                if (!projetosPorCliente[nomeCliente]) {
                    projetosPorCliente[nomeCliente] = [];
                }
                projetosPorCliente[nomeCliente].push(projeto);
            });
        }

        // Verificar se há projetos
        if (Object.keys(projetosPorCliente).length === 0) {
            grid.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-inbox"></i>
                    <h3>Nenhum cliente ${tipoSlide === 'onetime' ? 'one-time' : tipoSlide === 'onboarding' ? 'em onboarding' : tipoSlide}</h3>
                </div>
            `;
            return;
        }

        // Criar um card para cada CLIENTE (com todos seus projetos)
        grid.innerHTML = Object.entries(projetosPorCliente).map(([cliente, projetos]) => {
            const primeiroProj = projetos[0];
            const dataInicio = primeiroProj.data_de_inicio 
                ? new Date(primeiroProj.data_de_inicio).toLocaleDateString('pt-BR')
                : 'N/A';
            
            PROJETOS_CACHE[`${tipoProjeto}::${cliente.toLowerCase()}`] = projetos;

            var hsMap = window.HEALTH_POR_CLIENTE || {};
            var hsInfo = hsMap[cliente] || null;
            var bandeira = tipoSlide === 'onboarding' ? 'Onboarding'
                : tipoSlide === 'inativos' ? 'Inativo'
                : (hsInfo && hsInfo.bandeira) ? hsInfo.bandeira : 'Sem notas';
            var score = (tipoSlide === 'onboarding' || tipoSlide === 'inativos') ? null
                : (hsInfo ? hsInfo.score : null);
            var badge = hsBadgeHtml(bandeira, score);
            var badgeNode = tipoSlide === 'inativos'
                ? `<span class="project-health">${badge}</span>`
                : `<a class="project-health-link" href="/health-score?cliente=${encodeURIComponent(cliente)}" onclick="event.stopPropagation();" title="Abrir Health Score deste cliente">${badge}</a>`;

            return `
                <div class="project-card" 
                    data-cliente="${cliente.toLowerCase()}" data-cliente-nome="${cliente}"
                    data-tipo="${tipoProjeto}"
                    data-squad="${(primeiroProj.squad_atribuida || '').toLowerCase()}"
                    onclick="openClientModal(this)">
                    <div class="project-header">
                        <div class="project-icon ${tipoSlide === 'inativos' ? 'inactive' : ''}">
                            <i class="fa-solid fa-building"></i>
                        </div>
                        <div class="project-header-side">
                            <span class="project-status status-${tipoProjeto}">${projetos.length} projeto(s)</span>
                            ${badgeNode}
                        </div>
                    </div>
                    <h3 class="project-title">${cliente}</h3>
                    <p class="project-description">
                        Squad: ${primeiroProj.squad_atribuida || 'N/A'}
                    </p>
                    <div class="project-meta">
                        <span>
                            <i class="fa-solid fa-calendar"></i>
                            ${dataInicio}
                        </span>
                        <span>
                            <i class="fa-solid fa-layer-group"></i>
                            ${projetos.length} projeto${projetos.length > 1 ? 's' : ''}
                        </span>
                    </div>
                </div>
            `;
        }).join('');
    });

    populateSquadFilter();
    filterClients();
}

/* ==============================
UPDATE PROJETO (ATUALIZADO)
================================ */
async function updateProject(event) {
    event.preventDefault();
    if (!podeEditarProjetoAtual) {
        alert('Você não tem permissão para editar este projeto.');
        return;
    }

    const form = event.target;
    const data = {};
    
    // Coleta TODOS os campos, inclusive desabilitados
    const allInputs = form.querySelectorAll('input, select, textarea');
    allInputs.forEach(input => {
        if (input.name) {
            data[input.name] = input.value;
        }
    });

    // Converte valores monetários para número, bloqueando entradas inválidas
    const valoresNormalizados = {
        fee: parseValorMonetario(data.fee),
        orcamento_midia_meta: parseValorMonetario(data.orcamento_midia_meta),
        orcamento_midia_google: parseValorMonetario(data.orcamento_midia_google),
    };
    const rotulosValor = {
        fee: 'Fee',
        orcamento_midia_meta: 'Orçamento de Mídia - Meta',
        orcamento_midia_google: 'Orçamento de Mídia - Google',
    };
    const camposInvalidos = Object.keys(valoresNormalizados).filter(
        campo => valoresNormalizados[campo] === null || valoresNormalizados[campo] < 0
    );
    if (camposInvalidos.length) {
        const msg = `Valor inválido em: ${camposInvalidos.map(c => rotulosValor[c]).join(', ')}. Use o formato 6.006,88.`;
        if (window.HubModal) HubModal.alert(msg); else alert(msg);
        return;
    }

    data.fee = Math.round(valoresNormalizados.fee * 100) / 100;
    data.orcamento_midia_meta = Math.round(valoresNormalizados.orcamento_midia_meta);
    data.orcamento_midia_google = Math.round(valoresNormalizados.orcamento_midia_google);
    data.usuario = window.APP_CONFIG.userEmail;
    data.userToken = window.APP_CONFIG.userToken;

    // Flag de contrato variável
    const checkboxContratoVar = document.getElementById('modal_contrato_variavel');
    if (checkboxContratoVar) {
        data.contrato_variavel = checkboxContratoVar.checked;
    }

    // Coleta dados dos investidores vinculados do estado local
    data.investidores = projectVinculosLocal;

    // Salva o contexto do projeto (histórico — v2_)
    const contextoOk = await salvarContextoProjeto(data.pipefy_id);
    if (!contextoOk) return;

    try {
        // 1. Atualiza no HUB LOCAL (Backend Flask)
        const response = await fetch(`/api/projetos/${data.pipefy_id}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(data)
        });

        if (response.ok) {
            if (window.showToast) window.showToast("Projeto salvo com sucesso!", "success");
            window.location.href = `/hub-projetos?card_id=${data.pipefy_id}`;
        } else {
            const err = await response.json().catch(() => ({}));
            alert(`Erro ao salvar: ${err.error || 'Erro desconhecido'}`);
        }
    } catch (error) {
        console.error('Erro ao atualizar projeto:', error);
        const pipefyId = data?.pipefy_id;
        if (pipefyId) {
            window.location.href = `/hub-projetos?card_id=${pipefyId}`;
        } else {
            alert('Ocorreu um erro ao salvar as alterações.');
        }
    }
}

/* ==============================
MENU USUÁRIO / SENHA
================================ */

function toggleUserMenu(event) {
    event.stopPropagation();
    document.getElementById('userDropdown').classList.toggle('active');
}

document.addEventListener('click', function(event) {
    const dropdown = document.getElementById('userDropdown');
    const menuBtn = document.getElementById('userMenuBtn');
    if (!dropdown || !menuBtn) return;

    if (dropdown.classList.contains('active') &&
        !dropdown.contains(event.target) &&
        !menuBtn.contains(event.target)) {
        dropdown.classList.remove('active');
    }
});

function openManageUsers() {
    window.location.href = '/manage_users';
}

function openMyProfile() {
    alert('Meu Perfil - Em desenvolvimento');
}

function changePassword() {
    document.getElementById('passwordModal').classList.add('active');
    document.body.style.overflow = 'hidden';
}

function closePasswordModal() {
    document.getElementById('passwordModal').classList.remove('active');
    document.body.style.overflow = 'auto';
    document.getElementById('passwordForm').reset();
}

async function updatePassword(event) {
    event.preventDefault();


    const novaSenha = document.getElementById('nova_senha').value;
    const confirmarSenha = document.getElementById('confirmar_senha').value;

    if (novaSenha !== confirmarSenha) {
        alert('As senhas não coincidem!');
        return;
    }

    if (novaSenha.length < 6) {
        alert('A senha deve ter no mínimo 6 caracteres!');
        return;
    }

    try {
        const response = await fetch('https://n8n.v4lisboatech.com.br/webhook/update_user_info', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': window.APP_CONFIG.userToken
            },
            body: JSON.stringify({
                email: window.APP_CONFIG.userEmail,
                senha: novaSenha,
                switch: 'user_password'
            })
        });

        if (response.ok) {
            alert('Senha atualizada com sucesso!');
            closePasswordModal();
        }
    } catch (error) {
        console.error('Erro:', error);
    }
}

/* ==============================
CONTEXTO DO PROJETO (abas do modal)
=============================== */

function switchProjectTab(tab) {
    document.querySelectorAll('#projectModal .project-tab').forEach(b =>
        b.classList.toggle('active', b.dataset.ptab === tab));
    document.querySelectorAll('#projectModal .project-panel').forEach(p =>
        p.classList.toggle('active', p.dataset.ppanel === tab));
    // O motivo é de contexto (fora do modo de escrita do MCP); não exibir em Contas.
    const motivo = document.getElementById('contextoMotivoWrap');
    if (motivo) motivo.style.display = tab === 'ctx-contas' ? 'none' : '';
}

async function carregarContextoProjeto(pipefyId) {
    if (!pipefyId) return;
    ctxDocPodeEditar = false;
    ctxDocEditando = false;
    ctxDocOriginal = '';
    ctxDocCarregado = false;
    ctxVersaoId = null;
    ctxDocBaseId = null;
    const taReset = document.getElementById('ctxDocTexto');
    if (taReset) taReset.value = '';
    renderPreviewDocumento('');
    atualizarControlesDocumento();
    try {
        const resp = await fetch(`/api/projetos/${pipefyId}/contexto`);
        const data = await resp.json();
        const ctx = data.contexto || {};
        ctxVersaoId = ctx.id || null;
        ctxDocBaseId = ctx.id || null;
        document.querySelectorAll('#projectForm [data-ctx-field]').forEach(el => {
            const valor = ctx[el.dataset.ctxField];
            el.value = (valor === null || valor === undefined) ? '' : valor;
        });
        // Cliente padrão: nome do projeto
        const cli = document.querySelector('#projectForm [data-ctx-field="cliente"]');
        if (cli && !cli.value && currentProjectData) cli.value = currentProjectData.nome || '';

        ctxDocPodeEditar = !!data.pode_editar_documento;
        ctxDocEditando = false;
        ctxDocOriginal = ctx.contexto_geral || '';
        ctxDocCarregado = true;
        const ta = document.getElementById('ctxDocTexto');
        if (ta) ta.value = ctxDocOriginal;
        renderPreviewDocumento(ctxDocOriginal);
        atualizarControlesDocumento();
    } catch (e) {
        console.error('Erro ao carregar contexto do projeto:', e);
    }
}

function coletarContexto() {
    const ctx = {};
    document.querySelectorAll('#projectForm [data-ctx-field]').forEach(el => {
        ctx[el.dataset.ctxField] = el.value;
    });
    // O documento tem fluxo próprio; o backend preserva a versão atual.
    delete ctx.contexto_geral;
    ctx.contexto_anterior_id = ctxVersaoId;
    return ctx;
}

async function salvarContextoProjeto(pipefyId) {
    if (!pipefyId) return false;
    const ctx = coletarContexto();
    try {
        const resp = await fetch(`/api/projetos/${pipefyId}/contexto`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(ctx)
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.status === 409) {
            const msg = data.message || 'O contexto foi atualizado por outra pessoa ou rotina. Recarregando a versão mais recente.';
            if (window.HubModal && HubModal.alert) HubModal.alert(msg); else alert(msg);
            await carregarContextoProjeto(pipefyId);
            return false;
        }
        if (!resp.ok) {
            const msg = data.error || data.message || 'erro desconhecido';
            if (window.HubModal && HubModal.alert) HubModal.alert(`Erro ao salvar contexto: ${msg}`); else alert(`Erro ao salvar contexto: ${msg}`);
            return false;
        }
        if (data.id) {
            ctxVersaoId = data.id;
            ctxDocBaseId = data.id;
        }
        return true;
    } catch (e) {
        console.error('Erro ao salvar contexto:', e);
        return false;
    }
}

/* ==============================
DOCUMENTO DO PROJETO (context.md)
=============================== */

function setStatusDocumento(msg, tipo) {
    const el = document.getElementById('ctxDocStatus');
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'ctx-doc-status' + (tipo ? ` ${tipo}` : '');
    clearTimeout(el._timer);
    if (msg) {
        el._timer = setTimeout(() => {
            el.textContent = '';
            el.className = 'ctx-doc-status';
        }, 6000);
    }
}

function renderPreviewDocumento(texto) {
    const box = document.getElementById('ctxDocPreview');
    if (!box) return;

    const raw = (texto || '').trim();
    if (!raw) {
        box.innerHTML = '<p class="ctx-doc-vazio">Nenhum documento cadastrado.</p>';
        return;
    }

    const marked = window.marked;
    const purify = window.DOMPurify;
    const parse = marked && (marked.parse || marked);
    if (parse && purify) {
        try {
            const html = parse(raw, { gfm: true, breaks: true });
            box.innerHTML = purify.sanitize(html, {
                FORBID_TAGS: ['style', 'iframe', 'object', 'embed', 'form', 'input', 'button'],
                FORBID_ATTR: ['style'],
            });
            box.querySelectorAll('a').forEach((a) => {
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
            });
            return;
        } catch (e) {
            console.error('Erro ao renderizar Markdown:', e);
        }
    }

    box.innerHTML = '';
    const pre = document.createElement('pre');
    pre.className = 'ctx-doc-raw';
    pre.textContent = raw;
    box.appendChild(pre);
}

function atualizarControlesDocumento() {
    const editBtn = document.getElementById('ctxDocEditBtn');
    const downloadBtn = document.getElementById('ctxDocDownloadBtn');
    const editor = document.getElementById('ctxDocEditor');
    const preview = document.getElementById('ctxDocPreview');
    const ta = document.getElementById('ctxDocTexto');

    const temTexto = !!(ctxDocOriginal || '').trim();
    if (editBtn) editBtn.style.display = (ctxDocPodeEditar && !ctxDocEditando) ? 'inline-flex' : 'none';
    if (downloadBtn) downloadBtn.style.display = (temTexto && !ctxDocEditando) ? 'inline-flex' : 'none';
    if (editor) editor.style.display = ctxDocEditando ? 'block' : 'none';
    if (preview) preview.style.display = ctxDocEditando ? 'none' : 'block';
    if (ta) ta.disabled = !ctxDocEditando;
}

function editarDocumentoProjeto() {
    if (!ctxDocPodeEditar) return;
    const ta = document.getElementById('ctxDocTexto');
    if (ta) ta.value = ctxDocOriginal;
    ctxDocEditando = true;
    atualizarControlesDocumento();
    setStatusDocumento('', '');
    if (ta) ta.focus();
}

function cancelarDocumentoProjeto() {
    ctxDocEditando = false;
    const ta = document.getElementById('ctxDocTexto');
    if (ta) ta.value = ctxDocOriginal;
    renderPreviewDocumento(ctxDocOriginal);
    atualizarControlesDocumento();
    setStatusDocumento('', '');
}

async function salvarDocumentoProjeto() {
    const pipefyId = currentProjectData && currentProjectData.pipefy_id;
    if (!pipefyId) return;

    const ta = document.getElementById('ctxDocTexto');
    const texto = (ta && ta.value) || '';
    const motivoEl = document.querySelector('[data-ctx-field="motivo_atualizacao"]');
    const btn = document.getElementById('ctxDocSalvarBtn');

    let reducaoAprovada = false;
    const antigoLen = (ctxDocOriginal || '').length;
    const novoLen = texto.length;
    if (antigoLen >= 2000 && novoLen < antigoLen * 0.6) {
        const msg = `O documento será reduzido de ${antigoLen} para ${novoLen} caracteres. Deseja aprovar esta redução?`;
        const ok = (window.HubModal && HubModal.confirm)
            ? await HubModal.confirm(msg)
            : window.confirm(msg);
        if (!ok) return;
        reducaoAprovada = true;
    }

    if (btn) btn.disabled = true;

    try {
        const resp = await fetch(`/api/projetos/${pipefyId}/contexto-geral`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contexto_geral: texto,
                motivo_atualizacao: motivoEl ? motivoEl.value : '',
                contexto_anterior_id: ctxDocBaseId,
                reducao_aprovada: reducaoAprovada,
            }),
        });
        const data = await resp.json().catch(() => ({}));

        if (resp.status === 409) {
            const msg = data.message || 'O contexto foi atualizado por outra pessoa ou rotina. Recarregando a versão mais recente.';
            setStatusDocumento(msg, 'erro');
            if (window.HubModal && HubModal.alert) HubModal.alert(msg); else alert(msg);
            await carregarContextoProjeto(pipefyId);
            return;
        }
        if (!resp.ok) throw new Error(data.error || data.message || 'Erro ao salvar o documento.');

        if (data.id) {
            ctxVersaoId = data.id;
            ctxDocBaseId = data.id;
        }
        ctxDocOriginal = data.contexto && data.contexto.contexto_geral != null
            ? data.contexto.contexto_geral
            : '';
        if (ta) ta.value = ctxDocOriginal;
        ctxDocEditando = false;
        renderPreviewDocumento(ctxDocOriginal);
        atualizarControlesDocumento();
        setStatusDocumento('', '');
        if (typeof window.showToast === 'function') {
            window.showToast('Documento do projeto salvo!', 'success');
        }
    } catch (e) {
        setStatusDocumento(e.message || 'Erro ao salvar o documento.', 'erro');
    } finally {
        if (btn) btn.disabled = false;
    }
}

function anexarDocumentoProjeto(input) {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;

    const nome = (file.name || '').toLowerCase();
    if (!/\.(md|markdown|txt)$/.test(nome)) {
        setStatusDocumento('Use um arquivo .md, .markdown ou .txt.', 'erro');
        return;
    }
    if (file.size > 512 * 1024) {
        setStatusDocumento('O arquivo deve ter no máximo 512 KB.', 'erro');
        return;
    }

    const reader = new FileReader();
    reader.onload = () => {
        const ta = document.getElementById('ctxDocTexto');
        if (!ta) return;
        ta.value = String(reader.result || '').replace(/^\uFEFF/, '');
        setStatusDocumento(`"${file.name}" carregado. Clique em Salvar documento.`, 'ok');
    };
    reader.onerror = () => setStatusDocumento('Não foi possível ler o arquivo.', 'erro');
    reader.readAsText(file, 'utf-8');
}

function baixarDocumentoProjeto() {
    const texto = ctxDocOriginal || '';
    if (!texto.trim()) return;

    const pipefyId = currentProjectData && currentProjectData.pipefy_id;
    const blob = new Blob([texto], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `context-${pipefyId || 'projeto'}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}


/* ==============================
CONTAS DE MÍDIA DO PROJETO
============================== */

const CONTAS_PLATAFORMAS = {
    meta_ads: 'Meta Ads',
    facebook_page: 'Facebook Page',
    instagram: 'Instagram',
    google_ads: 'Google Ads',
    ga4: 'GA4',
};

async function contasApi(url, options) {
    const resp = await fetch(url, Object.assign({
        headers: { 'Content-Type': 'application/json' },
    }, options));
    let data = null;
    try { data = await resp.json(); } catch (e) { data = null; }
    if (!resp.ok) throw new Error((data && (data.error || data.erro)) || 'Falha na requisição.');
    return data;
}

function contasStatus(msg, tipo) {
    const el = document.getElementById('contasStatus');
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'contas-status' + (tipo ? ` ${tipo}` : '');
}

async function carregarContasProjeto(pipefyId) {
    if (!pipefyId) return;
    contasProjeto = [];
    contasPodeEditar = false;
    contaEditandoId = null;
    contasStatus('', '');

    const addBtn = document.getElementById('contasAddBtn');
    if (addBtn) addBtn.style.display = 'none';
    const form = document.getElementById('contasForm');
    if (form) form.style.display = 'none';
    const lista = document.getElementById('contasLista');
    if (lista) lista.innerHTML = '<p class="contas-vazio">Carregando...</p>';

    try {
        const data = await contasApi(`/api/projetos/${pipefyId}/contas?incluir_inativas=1`);
        if (!currentProjectData || String(currentProjectData.pipefy_id) !== String(pipefyId)) return;
        contasProjeto = data.contas || [];
        contasPodeEditar = !!data.pode_editar;
        if (addBtn) addBtn.style.display = contasPodeEditar ? 'inline-flex' : 'none';
        contasRender();
    } catch (e) {
        if (lista) lista.innerHTML = `<p class="contas-vazio">${escHtml(e.message)}</p>`;
    }
}

function contasRender() {
    const box = document.getElementById('contasLista');
    if (!box) return;
    const mostrarInativas = !!(document.getElementById('contasMostrarInativas') || {}).checked;
    const lista = (contasProjeto || []).filter(c => mostrarInativas || c.ativo);

    if (!lista.length) {
        box.innerHTML = '<p class="contas-vazio">Nenhuma conta cadastrada.</p>';
        return;
    }

    box.innerHTML = lista.map(c => {
        const plataforma = CONTAS_PLATAFORMAS[c.plataforma] || c.plataforma;
        const acoes = contasPodeEditar ? `
            <div class="conta-actions">
                <button type="button" class="conta-acao" title="Editar" onclick="ContasProjeto.editar(${c.id})"><i class="fa-solid fa-pen"></i></button>
                <button type="button" class="conta-acao" title="${c.principal ? 'Remover principal' : 'Tornar principal'}" onclick="ContasProjeto.principal(${c.id}, ${c.principal ? 'false' : 'true'})"><i class="fa-solid fa-star"></i></button>
                <button type="button" class="conta-acao ${c.ativo ? 'perigo' : ''}" title="${c.ativo ? 'Desativar' : 'Reativar'}" onclick="ContasProjeto.ativo(${c.id}, ${c.ativo ? 'false' : 'true'})"><i class="fa-solid ${c.ativo ? 'fa-ban' : 'fa-rotate-left'}"></i></button>
            </div>` : '';

        return `<div class="conta-row ${c.ativo ? '' : 'inativa'}">
            <div class="conta-info">
                <div class="conta-top">
                    <span class="conta-plataforma">${escHtml(plataforma)}</span>
                    <code class="conta-id">${escHtml(c.conta_id)}</code>
                    ${c.frente ? `<span class="conta-frente">${escHtml(c.frente)}</span>` : ''}
                    ${c.principal ? '<span class="conta-badge principal">Principal</span>' : ''}
                    ${!c.ativo ? '<span class="conta-badge inativa">Inativa</span>' : ''}
                </div>
                ${c.descricao ? `<div class="conta-desc">${escHtml(c.descricao)}</div>` : ''}
            </div>
            ${acoes}
        </div>`;
    }).join('');
}

function contasAbrirForm(conta) {
    if (!contasPodeEditar) return;
    contaEditandoId = conta ? conta.id : null;
    document.getElementById('contaPlataforma').value = (conta && conta.plataforma) || 'meta_ads';
    document.getElementById('contaId').value = (conta && conta.conta_id) || '';
    document.getElementById('contaFrente').value = (conta && conta.frente) || '';
    document.getElementById('contaDescricao').value = (conta && conta.descricao) || '';
    document.getElementById('contaPrincipal').checked = !!(conta && conta.principal);
    const ativo = document.getElementById('contaAtivo');
    if (ativo) ativo.checked = conta ? !!conta.ativo : true;
    const ativoWrap = document.getElementById('contaAtivoWrap');
    if (ativoWrap) ativoWrap.style.display = conta ? 'block' : 'none';
    contasStatus('', '');
    const form = document.getElementById('contasForm');
    if (form) form.style.display = 'block';
    const input = document.getElementById('contaId');
    if (input) input.focus();
}

function contasCancelar() {
    contaEditandoId = null;
    const form = document.getElementById('contasForm');
    if (form) form.style.display = 'none';
    contasStatus('', '');
}

async function contasSalvar() {
    const pipefyId = currentProjectData && currentProjectData.pipefy_id;
    if (!pipefyId) return;

    const payload = {
        plataforma: document.getElementById('contaPlataforma').value,
        conta_id: document.getElementById('contaId').value,
        frente: document.getElementById('contaFrente').value,
        descricao: document.getElementById('contaDescricao').value,
        principal: document.getElementById('contaPrincipal').checked,
        ativo: document.getElementById('contaAtivo').checked,
    };
    if (!payload.conta_id.trim()) {
        contasStatus('Informe o ID da conta.', 'erro');
        return;
    }

    try {
        const url = contaEditandoId
            ? `/api/projetos/${pipefyId}/contas/${contaEditandoId}`
            : `/api/projetos/${pipefyId}/contas`;
        await contasApi(url, {
            method: contaEditandoId ? 'PUT' : 'POST',
            body: JSON.stringify(payload),
        });
        contasCancelar();
        await carregarContasProjeto(pipefyId);
        if (typeof window.showToast === 'function') {
            window.showToast('Conta salva com sucesso!', 'success');
        }
    } catch (e) {
        contasStatus(e.message, 'erro');
    }
}

async function contasPrincipal(id, principal) {
    const pipefyId = currentProjectData && currentProjectData.pipefy_id;
    if (!pipefyId) return;
    try {
        await contasApi(`/api/projetos/${pipefyId}/contas/${id}/principal`, {
            method: 'POST',
            body: JSON.stringify({ principal: !!principal }),
        });
        await carregarContasProjeto(pipefyId);
    } catch (e) {
        contasStatus(e.message, 'erro');
    }
}

async function contasAtivo(id, ativo) {
    const pipefyId = currentProjectData && currentProjectData.pipefy_id;
    if (!pipefyId) return;
    try {
        await contasApi(`/api/projetos/${pipefyId}/contas/${id}/${ativo ? 'reativar' : 'desativar'}`, {
            method: 'POST',
        });
        await carregarContasProjeto(pipefyId);
    } catch (e) {
        contasStatus(e.message, 'erro');
    }
}

window.ContasProjeto = {
    render: contasRender,
    abrirForm: () => contasAbrirForm(null),
    editar: (id) => {
        const conta = (contasProjeto || []).find(c => Number(c.id) === Number(id));
        if (conta) contasAbrirForm(conta);
    },
    salvar: contasSalvar,
    cancelar: contasCancelar,
    principal: contasPrincipal,
    ativo: contasAtivo,
};

/* ==============================
EVENT LISTENERS GLOBAIS
================================ */

// window.addEventListener('click', function(event) {
//     const passwordModal = document.getElementById('passwordModal');
//     const historyModal = document.getElementById('historyModal');
//     const clientModal = document.getElementById('clientModal');
//     const projectModal = document.getElementById('projectModal');
//     const addNoteModal = document.getElementById('addNoteModal');
    
//     if (event.target === passwordModal) {
//         closePasswordModal();
//     } else if (event.target === historyModal) {
//         closeHistoryModal();
//     } else if (event.target === clientModal) {
//         closeClientModal();
//     } else if (event.target === projectModal) {
//         closeProjectModal();
//     } else if (event.target === addNoteModal) {
//         closeAddNoteModal();
//     }
// });

/* ==============================
VINCULAÇÃO DE INVESTIDORES
================================ */

async function loadActiveInvestors() {
    try {
        const response = await fetch('/api/admin/investidores-ativos');
        const investidores = await response.json();
        
        const select = document.getElementById('vinculoInvestidorSelect');
        if (!select) return;

        select.innerHTML = '<option value="">Vincular investidor...</option>';
        investidores.forEach(inv => {
            const option = document.createElement('option');
            option.value = inv.email;
            option.textContent = `${inv.nome} (${inv.email})`;
            select.appendChild(option);
        });
    } catch (error) {
        console.error('Erro ao carregar investidores ativos:', error);
    }
}

async function loadResponsavelOptions(selectedEmail = '') {
    try {
        const response = await fetch('/api/admin/investidores-ativos');
        const investidores = await response.json();

        const select = document.getElementById('modal_responsavel_projeto');
        if (!select) return;

        select.innerHTML = '<option value="">Selecione o responsável...</option>';
        investidores.forEach(inv => {
            const option = document.createElement('option');
            option.value = inv.email;
            option.textContent = `${inv.nome} (${inv.email})`;
            select.appendChild(option);
        });

        select.value = selectedEmail;
    } catch (error) {
        console.error('Erro ao carregar responsáveis:', error);
    }
}

async function loadProjectVinculos(pipefy_id) {
    const container = document.getElementById('vinculosContainer');
    if (!container) return;

    container.innerHTML = '<div class="loading"><i class="fa-solid fa-spinner fa-spin"></i> Carregando vínculos...</div>';
    
    try {
        const response = await fetch(`/api/projetos/${pipefy_id}/vinculos`);
        const vinculos = await response.json();
        
        // Inicializa estado local
        projectVinculosLocal = vinculos;
        renderVinculos();

    } catch (error) {
        console.error('Erro ao carregar vínculos:', error);
        container.innerHTML = '<div class="error">Erro ao carregar vínculos.</div>';
    }
}

function renderVinculos() {
    const container = document.getElementById('vinculosContainer');
    if (!container) return;

    if (projectVinculosLocal.length === 0) {
        container.innerHTML = `
            <div class="notes-empty">
                <i class="fa-solid fa-user-slash"></i>
                <p>Nenhum investidor vinculado</p>
            </div>
        `;
        return;
    }

    container.innerHTML = projectVinculosLocal.map(v => {
        const dataInicioExibir = _formatDateBR(v.data_inicio);
        const isChurn = v.active === false || (v.data_fim && new Date(v.data_fim) <= new Date());
        const nome = v.nome || v.email;
        const cargo = v.funcao || v.posicao || '';
        const initials = _buildInitials(nome);
        const avatarHTML = v.profile_picture
            ? `<img class="vinculo-avatar" src="${v.profile_picture}" alt="${nome}" onerror="this.outerHTML='<div class=\\'vinculo-avatar vinculo-avatar-fallback\\'>${initials}</div>'">`
            : `<div class="vinculo-avatar vinculo-avatar-fallback">${initials}</div>`;

        return `
        <div class="vinculo-card-v2 ${isChurn ? 'churn' : ''}" onclick="isEditMode ? openInvestidorVinculoModal('${v.email}', 'edit') : null">
            <div class="vinculo-card-header">
                <div class="vinculo-identity">
                    ${avatarHTML}
                    <div class="vinculo-user-info">
                        <span class="vinculo-name" title="${nome}">${nome}</span>
                        ${cargo ? `<span class="vinculo-role">${cargo}</span>` : ''}
                        <span class="vinculo-email" title="${v.email}">${v.email}</span>
                    </div>
                </div>
                ${isEditMode ? `
                <button type="button" class="btn-card-edit" title="Editar vínculo">
                    <i class="fa-solid fa-pen"></i>
                </button>
                ` : ''}
            </div>
            <div class="vinculo-card-body">
                <div class="vinculo-tags-row">
                    <span class="vinculo-status-tag ${isChurn ? 'status-inactive' : 'status-active'}">
                        ${isChurn ? 'Churn' : 'Ativo'}
                    </span>
                    ${v.cientista ? `
                        <span class="badge-cientista-v2" title="Entrada: ${_formatDateBR(v.cientista_entrada) || '—'}">
                            <i class="fa-solid fa-flask"></i> Cientista
                        </span>
                    ` : ''}
                </div>
                <div class="vinculo-meta-row">
                    <div class="meta-item">
                        <i class="fa-solid fa-calendar-plus"></i>
                        <span>${dataInicioExibir}</span>
                    </div>
                    ${v.data_fim ? `
                    <div class="meta-item">
                        <i class="fa-solid fa-calendar-minus"></i>
                        <span>${_formatDateBR(v.data_fim)}</span>
                    </div>
                    ` : ''}
                </div>
            </div>
            ${isEditMode ? `
            <button type="button" class="btn-remove-vinculo-v2"
                    onclick="event.stopPropagation(); removerVinculoLocal('${v.email}')"
                    title="Remover investidor">
                <i class="fa-solid fa-trash-can"></i>
            </button>
            ` : ''}
        </div>`;
    }).join('');
}

function _buildInitials(nome) {
    if (!nome) return '?';
    const parts = String(nome).trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
function _todayISO() {
    return new Date().toISOString().split('T')[0];
}

function _formatDateBR(iso) {
    if (!iso) return '—';
    const parts = iso.split('T')[0].split('-');
    if (parts.length !== 3) return iso;
    const [y, m, d] = parts;
    return `${d}/${m}/${y}`;
}

/* ==============================
MODAL DE VÍNCULO (V2)
================================ */

let _vinculoEditEmail = null;
let _vinculoMode = 'add'; // 'add' ou 'edit'

function openInvestidorVinculoModal(email = null, mode = 'add') {
    _vinculoMode = mode;
    _vinculoEditEmail = email;

    const modal = document.getElementById('investidorVinculoModal');
    const title = document.getElementById('vinculoModalTitle');
    const selectGroup = document.getElementById('vinculoSelectGroup');
    const nameGroup = document.getElementById('vinculoNameGroup');
    const nameInput = document.getElementById('vinculoInvestidorName');
    
    // Reset inputs
    document.getElementById('vinculoInvestidorSelect').value = '';
    document.getElementById('vinculoDataInicio').value = _todayISO();
    document.getElementById('vinculoDataFim').value = '';
    document.getElementById('vinculoIsCientista').checked = false;
    document.getElementById('vinculoCientistaInicio').value = '';
    document.getElementById('vinculoCientistaFim').value = '';
    
    if (mode === 'edit' && email) {
        title.innerHTML = '<i class="fa-solid fa-user-pen"></i> Editar Vínculo';
        if (selectGroup) selectGroup.style.display = 'none';
        if (nameGroup) nameGroup.style.display = 'block';
        if (nameInput) nameInput.value = email;

        const v = projectVinculosLocal.find(x => x.email === email);
        if (v) {
            document.getElementById('vinculoDataInicio').value = v.data_inicio ? v.data_inicio.split('T')[0] : '';
            document.getElementById('vinculoDataFim').value = v.data_fim ? v.data_fim.split('T')[0] : '';
            document.getElementById('vinculoIsCientista').checked = v.cientista || false;
            document.getElementById('vinculoCientistaInicio').value = v.cientista_entrada ? v.cientista_entrada.split('T')[0] : '';
            document.getElementById('vinculoCientistaFim').value = v.cientista_saida ? v.cientista_saida.split('T')[0] : '';
        }
    } else {
        title.innerHTML = '<i class="fa-solid fa-user-plus"></i> Vincular Investidor';
        if (selectGroup) selectGroup.style.display = 'block';
        if (nameGroup) nameGroup.style.display = 'none';
    }

    toggleScientistDates();
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
}

function closeInvestidorVinculoModal() {
    document.getElementById('investidorVinculoModal').classList.remove('active');
    document.body.style.overflow = 'auto';
    _vinculoEditEmail = null;
}

function toggleScientistDates() {
    const isCientista = document.getElementById('vinculoIsCientista').checked;
    const group = document.getElementById('scientistDatesGroup');
    if (group) group.style.display = isCientista ? 'block' : 'none';
}

function confirmarVinculo() {
    const email = _vinculoMode === 'add' 
        ? document.getElementById('vinculoInvestidorSelect').value 
        : _vinculoEditEmail;
    
    if (!email) {
        if (window.showToast) showToast('Selecione um investidor.', 'error');
        return;
    }

    const dataInicio = document.getElementById('vinculoDataInicio').value;
    const dataFim = document.getElementById('vinculoDataFim').value;
    const isCientista = document.getElementById('vinculoIsCientista').checked;
    const cientistaInicio = document.getElementById('vinculoCientistaInicio').value;
    const cientistaFim = document.getElementById('vinculoCientistaFim').value;

    if (!dataInicio) {
        if (window.showToast) showToast('A data de início é obrigatória.', 'error');
        return;
    }

    const vinculoData = {
        email: email,
        data_inicio: dataInicio,
        data_fim: dataFim || null,
        active: !dataFim,
        cientista: isCientista,
        cientista_entrada: isCientista ? (cientistaInicio || null) : null,
        cientista_saida: isCientista ? (cientistaFim || null) : null
    };

    if (_vinculoMode === 'add') {
        if (projectVinculosLocal.find(v => v.email === email)) {
            if (window.showToast) showToast('Este investidor já está vinculado.', 'error');
            return;
        }
        projectVinculosLocal.push(vinculoData);
    } else {
        const idx = projectVinculosLocal.findIndex(v => v.email === email);
        if (idx !== -1) {
            projectVinculosLocal[idx] = vinculoData;
        }
    }

    renderVinculos();
    closeInvestidorVinculoModal();
    if (window.showToast) showToast('Vínculo atualizado localmente. Clique em "Salvar" para confirmar no banco.', 'info');
}

async function removerVinculoLocal(email) {
    if (!(await HubModal.confirm(`Deseja remover o vínculo de ${email}?`, { okLabel: "Remover", danger: true }))) return;
    projectVinculosLocal = projectVinculosLocal.filter(v => v.email !== email);
    renderVinculos();
}

// ── Abrir projeto diretamente via ?card_id= na URL ──
document.addEventListener('DOMContentLoaded', async function autoOpenCard() {
    const params = new URLSearchParams(window.location.search);
    const cardId = params.get('card_id');
    if (!cardId) return;

    history.replaceState({}, '', '/hub-projetos');

    const tipoDeStatus = (s) =>
        ({ Ativo: 'ativo', Onetime: 'onetime', Onboarding: 'onboarding', Inativo: 'inativo' }[s || ''] || 'ativo');

    try {
        const resp = await fetch(`/api/projetos/${encodeURIComponent(cardId)}`);
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Erro ao carregar o projeto');
        openProjectModal(data, tipoDeStatus(data.status));
    } catch (e) {
        console.error('autoOpenCard:', e);
    }
});
