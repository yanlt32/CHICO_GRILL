// Chico Grill V2: the store search. Rows that match stay lit, the rest dim; the list never reflows.
const input = document.getElementById('busca-loja');
const lojas = document.querySelector('[data-lojas]');
const status = document.querySelector('[data-lojas-status]');

if (input && lojas && status) {
  const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const rows = [...lojas.querySelectorAll('li')].map((li) => {
    const col = li.closest('.lojas__col');
    const region = col ? col.querySelector('.t-label')?.textContent || '' : '';
    return { li, text: fold(li.textContent + ' ' + region) };
  });
  const idle = status.textContent;

  const run = () => {
    const q = fold(input.value);
    if (!q) {
      lojas.classList.remove('is-filtering');
      rows.forEach((r) => r.li.classList.remove('is-hit'));
      status.textContent = idle;
      return [];
    }
    lojas.classList.add('is-filtering');
    const hits = rows.filter((r) => {
      const hit = r.text.includes(q);
      r.li.classList.toggle('is-hit', hit);
      return hit;
    });
    status.textContent = hits.length === 0
      ? 'Nenhuma loja com esse nome. Tente o bairro vizinho ou a cidade.'
      : hits.length === 1 ? '1 loja encontrada, marcada na lista abaixo.' : `${hits.length} lojas encontradas, marcadas na lista abaixo.`;
    return hits;
  };

  input.addEventListener('input', run);
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const hits = run();
    if (hits[0]) hits[0].li.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}
