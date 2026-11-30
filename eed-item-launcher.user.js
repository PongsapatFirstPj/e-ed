// ==UserScript==
// @name         e-ed Item Launcher
// @namespace    local.e-ed
// @version      1.0.0
// @description  Adds an accessible button that opens each activity using e-ed's own interface.
// @match        https://e-ed.e-tech.ac.th/subject/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
  'use strict';

  const rowSelector = '.sidebar-v2 .menu-sub';
  const linkSelector = 'a.link-content, a.link-quiz';

  const style = document.createElement('style');
  style.textContent = `
    .sidebar-v2 .menu-sub { position: relative !important; padding-right: 92px !important; }
    .sidebar-v2 .eed-item-launcher {
      position: absolute; top: 50%; right: 10px; transform: translateY(-50%);
      min-height: 34px; padding: 0 12px; border: 1px solid #c9dced; border-radius: 8px;
      color: #245c8d; background: #f0f7fd; font: 600 12px/1.2 "Segoe UI", sans-serif; cursor: pointer;
    }
    .sidebar-v2 .eed-item-launcher:hover:not(:disabled) { background: #dfedfa; }
    .sidebar-v2 .eed-item-launcher:focus-visible { outline: 3px solid #f0bd2c; outline-offset: 2px; }
    .sidebar-v2 .eed-item-launcher:disabled { color: #78889a; cursor: not-allowed; opacity: .72; }
  `;
  document.head.append(style);

  function addLaunchers() {
    document.querySelectorAll(rowSelector).forEach((row) => {
      const link = row.querySelector(linkSelector);
      let button = row.querySelector(':scope > .eed-item-launcher');

      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'eed-item-launcher';
        button.textContent = 'เปิดกิจกรรม';
        button.addEventListener('click', () => {
          const currentLink = row.querySelector(linkSelector);
          if (!currentLink) return;
          button.dataset.busy = 'true';
          button.disabled = true;
          button.textContent = 'กำลังเปิด…';
          currentLink.click();
          window.setTimeout(() => {
            if (!button.isConnected) return;
            button.dataset.busy = 'false';
            button.disabled = false;
            button.textContent = 'เปิดกิจกรรม';
          }, 1200);
        });
        row.append(button);
      }

      button.disabled = !link || button.dataset.busy === 'true';
      button.title = link ? 'เปิดกิจกรรมด้วยหน้าของ e-ed' : 'กิจกรรมนี้ยังเปิดไม่ได้จากเมนู';
      button.setAttribute('aria-label', `${link ? 'เปิด' : 'ยังเปิดไม่ได้'}: ${link?.textContent.trim() || 'กิจกรรม'}`);
    });
  }

  addLaunchers();
  new MutationObserver(addLaunchers).observe(document.body, { childList: true, subtree: true });
})();
