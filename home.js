import { tools, searchTools } from "./tools.js";

const input = document.getElementById("tool-search");
const form = document.getElementById("tool-search-form");
const list = document.getElementById("tool-suggestions");
const cardsEl = document.getElementById("tool-cards");
const countEl = document.getElementById("tool-count");
const noToolsEl = document.getElementById("no-tools");

const icons = {
  sun: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="4.2" />
    <path d="M12 2.5v2.2M12 19.3v2.2M4.2 4.2l1.6 1.6M18.2 18.2l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.2 19.8l1.6-1.6M18.2 5.8l1.6-1.6" />
  </svg>`,
  bulb: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.6 1 1.5 1 2.5h6c0-1 .3-1.9 1-2.5A6 6 0 0 0 12 3z" />
  </svg>`,
};

let activeIndex = -1;
let currentResults = tools;

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

function renderCards(results) {
  cardsEl.innerHTML = results
    .map(
      (tool) => `
      <a class="card" href="${tool.href}">
        <span class="card-icon">${icons[tool.icon] || ""}</span>
        <span>
          <span class="card-name">${escapeHtml(tool.name)}</span>
          <p class="card-desc">${escapeHtml(tool.description)}</p>
        </span>
      </a>`
    )
    .join("");
  noToolsEl.hidden = results.length > 0;
}

function renderSuggestions(results) {
  activeIndex = -1;
  if (results.length === 0) {
    list.innerHTML = `<li class="suggestion-empty" role="presentation">No tools match that search yet.</li>`;
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    return;
  }
  list.innerHTML = results
    .map(
      (tool) => `
      <li role="option" aria-selected="false" data-href="${tool.href}" class="suggestion">
        <span class="suggestion-icon">${icons[tool.icon] || ""}</span>
        <span>
          <span class="suggestion-name">${escapeHtml(tool.name)}</span>
          <span class="suggestion-desc">${escapeHtml(tool.description)}</span>
        </span>
      </li>`
    )
    .join("");
  list.hidden = false;
  input.setAttribute("aria-expanded", "true");
}

function closeSuggestions() {
  list.hidden = true;
  input.setAttribute("aria-expanded", "false");
  activeIndex = -1;
}

function setActive(index, results) {
  const options = [...list.querySelectorAll('[role="option"]')];
  if (options.length === 0) return;
  activeIndex = (index + options.length) % options.length;
  options.forEach((option, i) => option.setAttribute("aria-selected", String(i === activeIndex)));
  input.setAttribute("aria-activedescendant", "");
  options[activeIndex].scrollIntoView({ block: "nearest" });
  currentResults = results;
}

function update() {
  currentResults = searchTools(input.value);
  renderCards(currentResults);
  renderSuggestions(currentResults);
}

input.addEventListener("input", update);
input.addEventListener("focus", () => {
  if (input.value.trim() !== "") renderSuggestions(searchTools(input.value));
});

input.addEventListener("keydown", (event) => {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    if (list.hidden) renderSuggestions(currentResults);
    event.preventDefault();
    const results = searchTools(input.value);
    const delta = event.key === "ArrowDown" ? 1 : -1;
    setActive(activeIndex === -1 ? (delta === 1 ? 0 : results.length - 1) : activeIndex + delta, results);
  } else if (event.key === "Escape") {
    closeSuggestions();
  }
});

list.addEventListener("click", (event) => {
  const option = event.target.closest("[data-href]");
  if (option) {
    event.preventDefault();
    window.location.href = option.dataset.href;
  }
});

document.addEventListener("click", (event) => {
  if (!event.target.closest(".search-wrap")) closeSuggestions();
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const results = searchTools(input.value);
  if (results.length === 0) {
    renderSuggestions(results);
    return;
  }
  const target = results[activeIndex >= 0 && activeIndex < results.length ? activeIndex : 0];
  window.location.href = target.href;
});

// About dialog
const aboutOpen = document.getElementById("about-open");
const aboutDialog = document.getElementById("about-dialog");
aboutOpen.addEventListener("click", () => {
  if (typeof aboutDialog.showModal === "function") aboutDialog.showModal();
  else aboutDialog.setAttribute("open", "");
});
aboutDialog.addEventListener("click", (event) => {
  if (event.target === aboutDialog) aboutDialog.close();
});

// Initial render
countEl.textContent = tools.length;
renderCards(tools);
