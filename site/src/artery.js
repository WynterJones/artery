/* Homepage enhancements are independent. Navigation, the poster and Studio
   links remain available even if either WebAssembly runtime fails to load. */
function initHomepage() {
  const shell = document.querySelector(".stage-shell");
  if (!shell) return;
  const menu = document.querySelector("#mobile-nav");
  menu.addEventListener("click", (event) => {
    if (event.target.closest("a")) menu.hidePopover?.();
  });

  // Both hosts read the system preference at construction. A preference
  // change must also stop an already-running preview.
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  // The stock player creates an open shadow root with its own poster, but
  // no slot. Project the high-priority HTML fallback below the live canvas.
  function projectPoster() {
    const player = shell.querySelector("cels-player");
    const stage = player.shadowRoot.querySelector(".stage");
    if (!stage.querySelector("slot")) stage.prepend(document.createElement("slot"));
  }
  customElements.whenDefined("cels-player").then(projectPoster);
  motion.addEventListener("change", () => {
    const player = shell.querySelector("cels-player");
    shell.removeAttribute("data-ready");
    player.replaceWith(player.cloneNode(true));
    if (customElements.get("cels-player")) projectPoster();
  });
  shell.addEventListener("cels-error", () => {
    shell.removeAttribute("data-ready");
    shell.querySelector('[role="status"]').textContent = "Static preview. Open Studio to run the demo.";
  });

  import("/rabbit/rabbit-host.js").then(({ mountRabbitSurface }) => {
    for (const surfaceEl of document.querySelectorAll("[data-rabbit-surface]")) {
      const mount = () => mountRabbitSurface(surfaceEl, {
        navigation: false,
        wasmUrl: "/rabbit/rabbit-runtime.wasm",
        theme: "obsidian",
        enableGpu: true,
      }).catch(() => null);
      let session = mount();
      motion.addEventListener("change", () => {
        session = session.then(current => {
          current?.destroy();
          for (const el of surfaceEl.querySelectorAll("[data-rabbit-id]")) {
            el.removeAttribute("data-rabbit-id");
            el.removeAttribute("data-rabbit-ready");
            el.style.removeProperty("transform");
            el.style.removeProperty("will-change");
          }
          return mount();
        });
      });
    }
  }).catch(() => { /* The native buttons and links still work. */ });
}

function initCopyButtons() {
  document.querySelectorAll("[data-copy-target]").forEach((btn) => {
    const label = btn.textContent;
    let restore;
    btn.setAttribute("aria-live", "polite");
    btn.addEventListener("click", async () => {
      const target = document.querySelector(btn.dataset.copyTarget);
      if (!target) return;
      try {
        await navigator.clipboard.writeText(target.textContent.trim());
        btn.dataset.copied = "true";
        btn.textContent = "Copied";
      } catch {
        const selection = window.getSelection();
        selection.selectAllChildren(target);
        btn.textContent = "Selected";
      }
      clearTimeout(restore);
      restore = setTimeout(() => {
        btn.removeAttribute("data-copied");
        btn.textContent = label;
      }, 1500);
    });
  });
}

function initTabs() {
  document.querySelectorAll("[data-tabs]").forEach((deck) => {
    const tabs = Array.from(deck.querySelectorAll('[role="tab"]'));
    const panels = Array.from(deck.querySelectorAll('[role="tabpanel"]'));

    function activate(nextTab, focusIt = false) {
      const targetId = nextTab.getAttribute("aria-controls");
      tabs.forEach((t) => {
        const active = t === nextTab;
        t.setAttribute("aria-selected", active ? "true" : "false");
        t.tabIndex = active ? 0 : -1;
      });
      panels.forEach((p) => {
        p.hidden = p.id !== targetId;
      });
      if (focusIt) nextTab.focus();
    }

    tabs.forEach((tab, idx) => {
      tab.tabIndex = tab.getAttribute("aria-selected") === "true" ? 0 : -1;
      tab.addEventListener("click", () => activate(tab, false));
      tab.addEventListener("keydown", (ev) => {
        if (ev.key === "ArrowRight" || ev.key === "ArrowLeft") {
          ev.preventDefault();
          const dir = ev.key === "ArrowRight" ? 1 : -1;
          const next = tabs[(idx + dir + tabs.length) % tabs.length];
          activate(next, true);
        }
      });
    });
  });
}

function initLightbox() {
  const dialog = document.getElementById("proof-lightbox");
  if (!dialog) return;
  const img = document.getElementById("lightbox-img");
  const cap = document.getElementById("lightbox-caption");
  const closeBtn = document.getElementById("lightbox-close");

  document.querySelectorAll("[data-lightbox-src], [data-board-preview]").forEach((control) => {
    control.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const btn = control.closest(".proof-card").querySelector("[data-lightbox-src]");
      event.preventDefault();
      const src = btn.getAttribute("data-lightbox-src") || "";
      const title = btn.getAttribute("data-lightbox-title") || "Artery Studio capture";
      const alt = btn.getAttribute("data-lightbox-alt") || title;
      if (img) {
        img.src = src;
        img.alt = alt;
      }
      if (cap) cap.textContent = title;
      dialog.showModal();
    });
  });

  closeBtn?.addEventListener("click", () => dialog.close());

  if (!("closedBy" in HTMLDialogElement.prototype)) {
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      const inside = r.top <= event.clientY && event.clientY <= r.top + r.height && r.left <= event.clientX && event.clientX <= r.left + r.width;
      if (!inside) dialog.close();
    });
  }
}

function initDocsToc() {
  const links = Array.from(document.querySelectorAll(".toc-list a[href^='#']"));
  if (!links.length) return;
  const byId = new Map();
  links.forEach((link) => {
    const id = (link.getAttribute("href") || "").slice(1);
    if (id) byId.set(id, link);
  });
  const sections = Array.from(byId.keys())
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  if (!sections.length) return;

  function setActive(activeId) {
    links.forEach((link) => {
      const match = link.getAttribute("href") === `#${activeId}`;
      link.classList.toggle("is-active", match);
    });
  }

  links.forEach((link) => {
    link.addEventListener("click", () => {
      const id = (link.getAttribute("href") || "").slice(1);
      if (id) setActive(id);
    });
  });

  if (!("IntersectionObserver" in window)) return;
  const visible = new Set();
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) visible.add(entry.target.id);
        else visible.delete(entry.target.id);
      });
      const current = sections.find((sec) => visible.has(sec.id));
      if (current) setActive(current.id);
    },
    { rootMargin: "-96px 0px -62% 0px", threshold: [0, 0.2] },
  );
  sections.forEach((sec) => io.observe(sec));
}

initCopyButtons();
initTabs();
initHomepage();
initLightbox();
initDocsToc();
