// Sariling calendar para mapalaki at ma-design (hindi puwedeng i-style ang calendar ng browser)
(() => {
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const pad = (n) => String(n).padStart(2, '0');
  const format = (d) => `${pad(d.getMonth() + 1)} / ${pad(d.getDate())} / ${d.getFullYear()}`;
  const parse = (s) => { const [m, d, y] = s.split('/').map(Number); return y ? new Date(y, m - 1, d) : null; };
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const closers = [];

  document.querySelectorAll('[data-picker]').forEach((input) => {
    const past = input.dataset.picker === 'past';
    const min = past ? new Date(1900, 0, 1) : today;
    const max = past ? today : new Date(today.getFullYear() + 30, 11, 31);
    let view;

    const cal = document.createElement('div');
    cal.className = 'calendar';
    cal.hidden = true;
    input.parentElement.append(cal);

    const close = () => { cal.hidden = true; };
    closers.push(close);

    function draw() {
      const y = view.getFullYear(), m = view.getMonth();
      const selected = parse(input.value);
      const years = [];
      for (let i = max.getFullYear(); i >= min.getFullYear(); i--) years.push(i);
      let days = '<span></span>'.repeat(new Date(y, m, 1).getDay());
      for (let d = 1; d <= new Date(y, m + 1, 0).getDate(); d++) {
        const date = new Date(y, m, d);
        const cls = [+date === +today ? 'today' : '', selected && +date === +selected ? 'selected' : ''].join(' ');
        days += `<button type="button" data-day="${d}" class="${cls}" ${date < min || date > max ? 'disabled' : ''}>${d}</button>`;
      }
      cal.innerHTML = `
        <div class="cal-head">
          <button type="button" data-step="-1" aria-label="Previous month" ${new Date(y, m, 0) < min ? 'disabled' : ''}>&lsaquo;</button>
          <select aria-label="Month">${MONTHS.map((n, i) => `<option value="${i}" ${i === m ? 'selected' : ''}>${n}</option>`).join('')}</select>
          <select aria-label="Year">${years.map((n) => `<option ${n === y ? 'selected' : ''}>${n}</option>`).join('')}</select>
          <button type="button" data-step="1" aria-label="Next month" ${new Date(y, m + 1, 1) > max ? 'disabled' : ''}>&rsaquo;</button>
        </div>
        <div class="cal-grid">${['Su','Mo','Tu','We','Th','Fr','Sa'].map((n) => `<b>${n}</b>`).join('')}${days}</div>
        <button type="button" class="cal-clear">Clear</button>`;
      const [month, year] = cal.querySelectorAll('select');
      month.onchange = year.onchange = () => { view = new Date(+year.value, +month.value, 1); draw(); };
    }

    function open() {
      closers.forEach((c) => c());
      const base = parse(input.value) || today;
      view = new Date(base.getFullYear(), base.getMonth(), 1);
      draw();
      cal.hidden = false;
      cal.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    cal.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.step) {
        view = new Date(view.getFullYear(), view.getMonth() + Number(b.dataset.step), 1);
        return draw();
      }
      input.value = b.dataset.day ? format(new Date(view.getFullYear(), view.getMonth(), +b.dataset.day)) : '';
      close();
    });

    input.addEventListener('click', (e) => { e.stopPropagation(); open(); });
    // Bawal mag-type: calendar lang ang puwedeng maglagay ng petsa
    ['beforeinput', 'paste', 'drop'].forEach((n) => input.addEventListener(n, (e) => e.preventDefault()));
    input.addEventListener('keydown', (e) => {
      if (['Enter', ' ', 'ArrowDown'].includes(e.key)) { e.preventDefault(); open(); }
      if (e.key === 'Tab') close();
    });
    input.form.addEventListener('reset', close);
  });

  const closeAll = () => closers.forEach((c) => c());
  document.addEventListener('click', (e) => { if (!e.target.closest('.calendar, label')) closeAll(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAll(); });
})();
