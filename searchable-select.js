import { icon } from './icons.js';

const controls = new WeakMap();
const menuKeys = ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'];

function searchableText(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('id-ID');
}

export function refreshSearchableSelect(select) {
  controls.get(select)?.();
}

export function enhanceSearchableSelect(select) {
  if (controls.has(select)) return;

  const field = select.closest('.field');
  const labelText = [...field.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent.trim()).join(' ').trim();
  const id = select.id || select.name;
  const wrapper = document.createElement('div');
  wrapper.className = field.className;
  wrapper.innerHTML = `
    <label class="dropdown-label" for="${id}-query"></label>
    <div class="dropdown">
      <div class="dropdown-input">
        <input id="${id}-query" type="text" role="combobox" aria-autocomplete="list"
          aria-expanded="false" aria-controls="${id}-options" autocomplete="off" spellcheck="false">
        <span class="dropdown-chevron">${icon('chevron')}</span>
      </div>
      <div class="dropdown-panel" hidden>
        <ul id="${id}-options" class="dropdown-options" role="listbox" aria-label="Pilihan"></ul>
        <p class="dropdown-empty" role="status" hidden>Pilihan tidak ditemukan.</p>
      </div>
    </div>`;
  wrapper.querySelector('.dropdown-label').textContent = labelText;
  field.replaceWith(wrapper);
  wrapper.append(select);
  select.hidden = true;

  const dropdown = wrapper.querySelector('.dropdown');
  const input = wrapper.querySelector('input');
  const panel = wrapper.querySelector('.dropdown-panel');
  const list = wrapper.querySelector('.dropdown-options');
  const empty = wrapper.querySelector('.dropdown-empty');
  list.setAttribute('aria-label', labelText);
  let shown = [];
  let active = -1;

  function revealOption(row) {
    const top = row.offsetTop;
    const bottom = top + row.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }

  function setActive(index, scroll = true) {
    list.children[active]?.removeAttribute('data-active');
    active = index;
    const row = list.children[active];
    if (!row) {
      input.removeAttribute('aria-activedescendant');
      return;
    }
    row.dataset.active = '';
    input.setAttribute('aria-activedescendant', row.id);
    if (scroll) revealOption(row);
  }

  function positionPanel() {
    const rect = dropdown.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom;
    const above = rect.top;
    const opensUp = below < 220 && above > below;
    dropdown.dataset.direction = opensUp ? 'up' : 'down';
    dropdown.dataset.align = rect.left + panel.offsetWidth > window.innerWidth - 8 ? 'end' : 'start';
    list.style.maxHeight = `${Math.max(80, Math.min(256, (opensUp ? above : below) - 24))}px`;
  }

  function render(query) {
    const words = searchableText(query).trim().split(/\s+/);
    shown = [...select.options].filter(option => {
      const text = searchableText(option.text);
      return !option.disabled && words.every(word => text.includes(word));
    });
    list.replaceChildren(...shown.map((option, index) => {
      const row = document.createElement('li');
      row.id = `${id}-option-${index}`;
      row.dataset.index = index;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(option.selected));
      row.textContent = option.text;
      if (option.selected) row.insertAdjacentHTML('beforeend', icon('check'));
      return row;
    }));
    empty.hidden = shown.length > 0;
    list.hidden = !shown.length;
    active = -1;
    positionPanel();
    setActive(query ? (shown.length ? 0 : -1) : shown.findIndex(option => option.selected), false);
    list.scrollTop = 0;
  }

  function close() {
    panel.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    input.value = select.selectedOptions[0]?.text ?? '';
    input.placeholder = 'Pilih opsi';
    if (document.activeElement === input) input.select();
  }

  function open() {
    if (!panel.hidden || input.disabled) return;
    panel.hidden = false;
    input.value = '';
    input.placeholder = 'Ketik untuk mencari';
    input.setAttribute('aria-expanded', 'true');
    render('');
    if (list.children[active]) revealOption(list.children[active]);
  }

  function choose(index) {
    const option = shown[index];
    if (!option) return;
    const changed = select.value !== option.value;
    select.value = option.value;
    close();
    if (!changed) return;
    select.dispatchEvent(new Event('input', {bubbles:true}));
    select.dispatchEvent(new Event('change', {bubbles:true}));
  }

  input.addEventListener('focus', open);
  input.addEventListener('click', open);
  input.addEventListener('blur', close);
  input.addEventListener('input', event => {
    event.stopPropagation();
    if (panel.hidden) {
      const typed = input.value;
      open();
      input.value = typed;
    }
    render(input.value);
  });
  input.addEventListener('keydown', event => {
    if (!menuKeys.includes(event.key) || event.isComposing) return;
    if (event.key === 'Escape') {
      if (!panel.hidden) {
        event.stopPropagation();
        event.preventDefault();
        close();
      }
      return;
    }
    event.preventDefault();
    if (panel.hidden) {
      open();
      return;
    }
    if (event.key === 'Enter') {
      choose(active);
      return;
    }
    if (!shown.length) return;
    const next = event.key === 'ArrowDown' ? Math.min(active + 1, shown.length - 1)
      : active < 0 ? shown.length - 1 : Math.max(active - 1, 0);
    setActive(next);
  });

  list.addEventListener('mousedown', event => {
    if (event.target.closest('[role="option"]')) event.preventDefault();
  });
  list.addEventListener('click', event => {
    const row = event.target.closest('[role="option"]');
    if (row) choose(Number(row.dataset.index));
  });

  function sync() {
    input.disabled = select.disabled;
    close();
  }
  select.addEventListener('change', sync);
  controls.set(select, sync);
  sync();
}
