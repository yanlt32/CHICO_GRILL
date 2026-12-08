// Chico Grill V2: os atalhos de região da seção Unidades abrem o modal já na aba da região.
(function initRegioes() {
    const openBtn = document.getElementById('openModalBtn');
    if (!openBtn) return;
    document.querySelectorAll('[data-abrir-regiao]').forEach((btn) => {
        btn.addEventListener('click', () => {
            openBtn.click();
            const tab = document.querySelector('.tab-btn[data-regiao="' + btn.dataset.abrirRegiao + '"]');
            if (tab) tab.click();
        });
    });
})();

// No celular e no tablet, o texto da camada ativa do 3D aparece embaixo da grade de camadas.
(function initAnatCurrent() {
    const out = document.querySelector('[data-anat-current]');
    const list = document.querySelector('[data-anat-list]');
    if (!out || !list) return;
    const update = () => {
        const on = list.querySelector('button[aria-pressed="true"]');
        if (on) out.textContent = on.querySelector('.anat__name').textContent + ': ' + on.querySelector('.anat__text').textContent;
    };
    new MutationObserver(update).observe(list, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
})();
