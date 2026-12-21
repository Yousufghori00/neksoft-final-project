(() => {
  'use strict';

  const grid = document.getElementById('blogCards');
  const pagination = document.getElementById('blogPagination');
  if (!grid || !pagination || grid.dataset.paginationReady) return;

  const cards = Array.from(grid.children).filter(card => card.classList.contains('neksoft-blog__card'));
  const pageSize = 6;
  const pageCount = Math.ceil(cards.length / pageSize);
  let currentPage = 1;
  grid.dataset.paginationReady = 'true';

  function makeButton(label, page, options = {}) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'neksoft-blog__page' + (options.direction ? ' neksoft-blog__page--direction' : '');
    button.dataset.page = String(page);
    button.textContent = label;
    if (options.ariaLabel) button.setAttribute('aria-label', options.ariaLabel);
    if (options.current) button.setAttribute('aria-current', 'page');
    if (options.disabled) button.disabled = true;
    return button;
  }

  function render() {
    const start = (currentPage - 1) * pageSize;
    cards.forEach((card, index) => {
      card.hidden = index < start || index >= start + pageSize;
    });

    pagination.replaceChildren();
    pagination.append(makeButton('Previous', currentPage - 1, {
      ariaLabel: 'Previous page',
      direction: true,
      disabled: currentPage === 1,
    }));

    for (let number = 1; number <= pageCount; number += 1) {
      pagination.append(makeButton(String(number), number, {
        ariaLabel: 'Page ' + number,
        current: number === currentPage,
      }));
    }

    pagination.append(makeButton('Next', currentPage + 1, {
      ariaLabel: 'Next page',
      direction: true,
      disabled: currentPage === pageCount,
    }));
  }

  pagination.addEventListener('click', event => {
    const button = event.target.closest('button[data-page]');
    if (!button || button.disabled || !pagination.contains(button)) return;

    const page = Number(button.dataset.page);
    if (!Number.isInteger(page) || page < 1 || page > pageCount || page === currentPage) return;

    currentPage = page;
    render();
    pagination.querySelector('[aria-current="page"]')?.focus({ preventScroll: true });
    grid.scrollIntoView({
      block: 'start',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  });

  render();
})();
