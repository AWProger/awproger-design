// Each initializer owns one complete example. Omitted examples require no markup.
(() => {
  const root = document.querySelector('.aw');
  if (!root) return;
  const $ = s => root.querySelector(s);
  const all = s => Array.from(root.querySelectorAll(s));

  if ($('#theme')) {
    const theme = $('#theme');
    try { theme.checked = (localStorage.getItem('aw.studio.theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark'; } catch {}
    const apply = () => root.dataset.theme = theme.checked ? 'dark' : 'light';
    apply();
    theme.onchange = () => {
      apply();
      try { localStorage.setItem('aw.studio.theme', root.dataset.theme); } catch {}
    };
  }
  if ($('aside details')) $('aside details').open = matchMedia('(min-width:62.01rem)').matches;
  function mark() {
    for (const a of all('nav a')) {
      if (a.hash === (location.hash || '#studio')) a.setAttribute('aria-current','location');
      else a.removeAttribute('aria-current');
    }
  }
  window.addEventListener('hashchange', mark);
  mark();

  if ($('#studio')) {
    const original = ['#far','#ridge'].map(s => $(s).getAttribute('d'));
    const dunes = ['M0 72 Q245 210 720 79V236H0Z','M0 182 Q360 40 720 199V236H0Z'];
    for (const btn of all('[data-view]')) btn.onclick = () => {
      const second = btn.dataset.view === '1';
      for (const other of all('[data-view]')) other.setAttribute('aria-pressed', String(btn === other));
      $('#landscape').textContent = second ? 'Дюны на закате' : 'Хребет на закате';
      $('#far').setAttribute('fill', second ? '#d68360' : '#a16ac5');
      $('#ridge').setAttribute('fill', second ? '#502e49' : '#413669');
      ['#far','#ridge'].forEach((s,i) => $(s).setAttribute('d',(second ? dunes : original)[i]));
    };
    $('#height').oninput = e => {
      $('#sun').setAttribute('cy',140 - e.target.value);
      $('output[for=height]').value = e.target.value;
    };
  }

  if ($('#shop')) {
    const products = all('article[data-price]');
    function filter() {
      const query = $('#query').value.toLocaleLowerCase().trim();
      const format = $('#format').value;
      for (const item of products) item.hidden =
        !item.querySelector('h3').textContent.toLocaleLowerCase().includes(query) ||
        !!format && format !== item.dataset.format;
      $('#empty').hidden = products.some(p => !p.hidden);
    }
    $('#query').oninput = $('#format').onchange = filter;
    $('#reset').onclick = () => {
      $('#query').value = $('#format').value = '';
      filter();
      $('#query').focus();
    };
    const cart = new Set();
    function update() {
      const price = [...cart].reduce((sum,p) => sum + Number(p.dataset.price),0);
      $('#total').value = price * Number($('[name=plan]:checked').value) + ' ₽';
      $('#clear').disabled = $('#open').disabled = !cart.size;
      for (const p of products) {
        const button = p.querySelector('button');
        const label = cart.has(p) ? 'Убрать' : 'В корзину';
        button.textContent = label;
        button.setAttribute('aria-label',label + ' ' + p.querySelector('h3').textContent);
      }
    }
    for (const p of products) p.querySelector('button').onclick = () => {
      if (cart.has(p)) cart.delete(p);
      else cart.add(p);
      update();
    };
    for (const plan of all('[name=plan]')) plan.onchange = update;
    $('#clear').onclick = () => { cart.clear(); update(); $('#query').focus(); };
    $('#open').onclick = () => {
      const list = [...cart].map(item => item.querySelector('h3').textContent).join(', ');
      $('#summary').textContent = list + ' / ' + $('#total').value;
      $('dialog').showModal();
    };
    const tip = $('[data-ui=tooltip]');
    tip.onfocusin = tip.onpointerenter = tip.onclick = () => tip.classList.remove('dismiss');
    document.addEventListener('keydown',e => {
      if (e.key === 'Escape') tip.classList.add('dismiss');
    });
    update();
    filter();
  }

  if ($('#account')) {
    const form = $('#profile');
    function show() {
      const label = $('#public').checked ? $('#name').value.trim() : '';
      $('#notice').textContent = label ? 'Подпись на обложке: ' + label : 'На обложке подпись скрыта.';
      if ($('#signature')) $('#signature').textContent = label;
    }
    form.onsubmit = e => { e.preventDefault(); show(); };
    $('#restore').onclick = () => {
      form.reset();
      show();
      $('#actions').hidePopover();
      $('[popovertarget=actions]').focus();
    };
    $('#account').oncontextmenu = e => {
      if (e.target.closest('input,textarea')) return;
      e.preventDefault();
      $('#actions').showPopover();
      $('#restore').focus();
    };
  }

  if ($('#stats')) {
    const refresh = $('#refresh'), report = $('#report'), day = $('#day');
    const tbody = $('tbody'), rows = [...tbody.rows];
    const sort = $('#sort'), head = sort.parentElement;
    function arrange() {
      const direction = head.getAttribute('aria-sort') === 'ascending' ? 1 : -1;
      tbody.append(...[...rows].sort((a,b) => direction * (a.cells[1].textContent - b.cells[1].textContent)));
    }
    sort.onclick = () => {
      const asc = head.getAttribute('aria-sort') !== 'ascending';
      head.setAttribute('aria-sort',asc ? 'ascending' : 'descending');
      sort.textContent = asc ? 'Загрузки ↑' : 'Загрузки ↓';
      arrange();
    };
    refresh.onclick = () => {
      if (!day.reportValidity() || refresh.disabled) return;
      const count = Number(day.value.slice(-2));
      const values = [11 + count,25 - count % 24];
      const sum = values[0] + values[1];
      refresh.disabled = day.disabled = report.inert = true;
      report.setAttribute('aria-busy','true');
      $('progress').hidden = false;
      $('#result').textContent = 'Обновляем отчёт';
      setTimeout(() => {
        $('caption').textContent = 'На ' + day.value.split('-').reverse().join('.');
        all('meter').forEach((m,i) => {
          rows[i].cells[1].textContent = values[i];
          m.max = sum;
          m.value = values[i];
          m.nextElementSibling.textContent = Math.round(values[i] / sum * 100) + '%';
        });
        if (head.getAttribute('aria-sort') !== 'none') arrange();
        report.setAttribute('aria-busy','false');
        $('progress').hidden = true;
        refresh.disabled = day.disabled = report.inert = false;
        $('#result').textContent = 'Отчёт обновлён';
        if (document.activeElement === document.body) refresh.focus();
      },800);
    };
  }
})();