// ==UserScript==
// @name         Bilibili Blacklist Adder
// @namespace    https://bilibili.com/
// @match        *://www.bilibili.com/*
// @match        *://t.bilibili.com/*
// @grant        none
// @author       Kirito
// @version      1.0.0
// @description  Add a button to the video-card element to allow user add the target user to blacklist
// ==/UserScript==

(function () {
  "use strict";

  const BTN_CLASS = "blk-up-btn";
  const BTN_TEXT_IDLE = "拉黑";
  const BTN_TEXT_WORK = "处理中…";
  const BTN_TEXT_DONE = "已拉黑";
  const BTN_TEXT_ERR = "失败，重试";

  /** Read a cookie by name */
  function getCookie(name) {
    return document.cookie
      .split("; ")
      .map((s) => s.split("="))
      .reduce((acc, [k, v]) => (acc[k] = decodeURIComponent(v || ""), acc), {})[name];
  }

  /** Extract mid from an "owner" anchor like https://space.bilibili.com/89041710?... */
  function extractMidFromOwnerAnchor(anchor) {
    if (!anchor) return null;
    const href = anchor.getAttribute("href") || "";
    const m = href.match(/space\.bilibili\.com\/(\d+)/);
    return m ? m[1] : null;
  }

  /** Call relation/modify to blacklist (act=5) */
  async function blacklistUser(mid, buttonEl) {
    const csrf = getCookie("bili_jct");
    if (!csrf) {
      throw new Error("找不到 CSRF（bili_jct）");
    }

    const url = "https://api.bilibili.com/x/relation/modify";
    const body = new URLSearchParams({
      fid: String(mid),
      act: "5", // 5 = 拉黑
      re_src: "11",
      gaia_source: "web_main",
      spmid: "333.1387.0.0",
      extend_content: JSON.stringify({ entity: "user", entity_id: Number(mid) }),
      csrf,
      statistics: JSON.stringify({ appId: 100, platform: 5 }),
    }).toString();

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
      },
      credentials: "include", // VERY IMPORTANT so your cookies are sent
      body,
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    // Bilibili returns { code: 0, message: "0", ... } on success
    if (typeof data.code !== "number" || data.code !== 0) {
      throw new Error(data?.message || "接口返回异常");
    }
    return data;
  }

  /** Create the button element */
  function createButton(mid) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = BTN_TEXT_IDLE;
    btn.className = BTN_CLASS;
    btn.style.cssText = `
      margin-left: 8px;
      padding: 4px 8px;
      font-size: 12px;
      line-height: 1;
      border-radius: 6px;
      border: 1px solid rgba(255,255,255,.2);
      background: rgba(255,255,255,.08);
      color: currentColor;
      cursor: pointer;
    `;

    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (btn.dataset.state === "busy" || btn.dataset.state === "done") return;

      btn.dataset.state = "busy";
      btn.textContent = BTN_TEXT_WORK;
      btn.disabled = true;

      try {
        await blacklistUser(mid, btn);
        btn.textContent = BTN_TEXT_DONE;
        btn.dataset.state = "done";
        btn.style.opacity = "0.75";
        btn.title = "已成功拉黑";
      } catch (err) {
        console.error(err);
        btn.textContent = BTN_TEXT_ERR;
        btn.dataset.state = "idle";
        btn.disabled = false;
        btn.title = String(err);
      }
    });

    return btn;
  }

  /** Inject button into a single card (idempotent) */
  function injectIntoCard(card) {
    if (!card || card.dataset.hasBlkBtn === "1") return;

    // Find the owner anchor inside the card
    // Typical selector: .bili-video-card__info--owner
    const ownerAnchor = card.querySelector(".bili-video-card__info--owner");
    const mid = extractMidFromOwnerAnchor(ownerAnchor);
    if (!mid) return;

    // Where to place: right next to the owner (author) info line
    const place = ownerAnchor?.parentElement || ownerAnchor;
    if (!place) return;

    const btn = createButton(mid);
    place.appendChild(btn);

    card.dataset.hasBlkBtn = "1";
  }

  /** Scan current DOM once */
  function scan() {
    const cards = document.querySelectorAll(".bili-video-card, .bili-feed-card .bili-video-card");
    cards.forEach(injectIntoCard);
  }

  // Initial scan
  scan();

  // Observe for dynamically inserted cards
  const mo = new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (!(node instanceof HTMLElement)) continue;
        // If a card itself was added
        if (node.matches?.(".bili-video-card, .bili-feed-card .bili-video-card")) {
          injectIntoCard(node);
        }
        // Or if a subtree contains cards
        node.querySelectorAll?.(".bili-video-card, .bili-feed-card .bili-video-card").forEach(injectIntoCard);
      }
    }
  });

  mo.observe(document.documentElement, { childList: true, subtree: true });
})();
