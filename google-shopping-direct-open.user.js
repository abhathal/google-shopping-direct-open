// ==UserScript==
// @name         Google Shopping Direct Open
// @namespace    https://github.com/abhathal/google-shopping-direct-open
// @version      1.1.0
// @description  Open Google Popular products merchant listings in background tabs with middle-click or right-click.
// @author       abhathal
// @license      MIT
// @homepageURL  https://github.com/abhathal/google-shopping-direct-open
// @supportURL   https://github.com/abhathal/google-shopping-direct-open/issues
// @downloadURL  https://raw.githubusercontent.com/abhathal/google-shopping-direct-open/main/google-shopping-direct-open.user.js
// @match        https://www.google.com/search*
// @grant        GM_openInTab
// @run-at       document-start
// @noframes
// ==/UserScript==

(() => {
  "use strict";

  const PANEL_SELECTOR = "[data-mltuid]";
  const WAIT_TIMEOUT_MS = 8000;
  const POLL_INTERVAL_MS = 50;

  let busy = false;
  let ignoreMiddleAuxClickUntil = 0;

  function getVisiblePanel() {
    return [...document.querySelectorAll(PANEL_SELECTOR)].find((panel) => {
      const rect = panel.getBoundingClientRect();
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        getComputedStyle(panel).visibility === "visible"
      );
    });
  }

  function getMerchantLink(panel) {
    // Google creates the merchant link only after its product viewer opens.
    return panel.querySelector(
      'a[href^="http"]:not([href*="google.com"])',
    );
  }

  function closePanel(panel) {
    const closeButton = [
      ...panel.querySelectorAll('[role="button"][aria-label="Close"]'),
    ].find((button) => {
      const rect = button.getBoundingClientRect();
      return rect.width > 0 && getComputedStyle(button).visibility === "visible";
    });

    closeButton?.click();
  }

  function openMerchantLink(productButton) {
    productButton.click();

    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const panel = getVisiblePanel();
      const merchantLink = panel && getMerchantLink(panel);

      if (merchantLink) {
        window.clearInterval(timer);

        try {
          GM_openInTab(merchantLink.href, {
            active: false,
            insert: true,
          });
        } catch (error) {
          console.error(
            "Google Shopping Direct Open: could not open the merchant link.",
            error,
          );
        } finally {
          closePanel(panel);
          busy = false;
        }

        return;
      }

      if (Date.now() - startedAt >= WAIT_TIMEOUT_MS) {
        window.clearInterval(timer);
        if (panel) closePanel(panel);
        busy = false;
        console.warn(
          "Google Shopping Direct Open: the merchant link did not appear.",
        );
      }
    }, POLL_INTERVAL_MS);
  }

  function getProductButton(event) {
    if (!(event.target instanceof Element)) return;

    return event.target
      .closest("g-inner-card")
      ?.querySelector('[role="button"][aria-label]');
  }

  function consumeEvent(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function startOpening(productButton) {
    if (busy) return;
    busy = true;

    // Avoid extracting a stale link if a product viewer was already open.
    const existingPanel = getVisiblePanel();
    if (existingPanel) {
      closePanel(existingPanel);
      window.setTimeout(() => openMerchantLink(productButton), 0);
    } else {
      openMerchantLink(productButton);
    }
  }

  // Trigger on button-down so this does not depend on Firefox successfully
  // emitting its later `auxclick` event.
  document.addEventListener(
    "mousedown",
    (event) => {
      if (event.button !== 1) return;

      const productButton = getProductButton(event);
      if (!productButton) return;

      consumeEvent(event);
      ignoreMiddleAuxClickUntil = Date.now() + 1500;
      startOpening(productButton);
    },
    true,
  );

  // Keep auxclick as a fallback, while suppressing the duplicate event that
  // normally follows a handled middle-button mousedown.
  document.addEventListener(
    "auxclick",
    (event) => {
      if (event.button !== 1) return;

      const productButton = getProductButton(event);
      if (!productButton) return;

      consumeEvent(event);
      if (Date.now() < ignoreMiddleAuxClickUntil) return;
      startOpening(productButton);
    },
    true,
  );

  // Right-clicking a product tile is a direct fallback: it opens the merchant
  // in a background tab instead of showing Google's context menu.
  document.addEventListener(
    "contextmenu",
    (event) => {
      const productButton = getProductButton(event);
      if (!productButton) return;

      consumeEvent(event);
      startOpening(productButton);
    },
    true,
  );
})();
