const LEVELS = [
  { max: 2.999, label: "Low", color: "#2f9e5b", advice: "No protection needed for most people. You can be outside safely." },
  { max: 5.999, label: "Moderate", color: "#c48a12", advice: "Stay in the shade around midday. Use sunscreen and a hat if you are outside." },
  { max: 7.999, label: "High", color: "#e0661a", advice: "Use sunscreen (SPF 30+), a hat and sunglasses. Limit sun between 10:00 and 16:00." },
  { max: 10.999, label: "Very high", color: "#d33a3a", advice: "Extra protection needed. Avoid direct sun around midday. Skin can burn in minutes." },
  { max: Infinity, label: "Extreme", color: "#7a3fd1", advice: "Avoid being outside around midday. Cover up and use sunscreen. Skin can burn fast." },
];

const GAUGE_R = 52;
const GAUGE_C = 2 * Math.PI * GAUGE_R;

const el = {
  geoBtn: document.getElementById("geo-btn"),
  geoBtnText: document.getElementById("geo-btn-text"),
  placeForm: document.getElementById("place-form"),
  placeInput: document.getElementById("place-input"),
  placeList: document.getElementById("place-suggestions"),
  message: document.getElementById("message"),
  result: document.getElementById("result"),
  place: document.getElementById("result-place"),
  time: document.getElementById("result-time"),
  gauge: document.getElementById("gauge"),
  gaugeFill: document.getElementById("gauge-fill"),
  uvNow: document.getElementById("uv-now"),
  level: document.getElementById("uv-level"),
  headline: document.getElementById("uv-headline"),
  advice: document.getElementById("uv-advice"),
  todayMax: document.getElementById("today-max"),
  peakTime: document.getElementById("peak-time"),
  chart: document.getElementById("chart"),
  legend: document.getElementById("legend"),
  days: document.getElementById("days"),
};

let requestId = 0;
let placeResults = [];
let activePlaceIndex = -1;
let searchTimer = null;

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

function levelFor(uv) {
  return LEVELS.find((level) => uv <= level.max) || LEVELS[LEVELS.length - 1];
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function formatHour(iso) {
  return iso.slice(11, 16);
}

function showMessage(text, type = "info") {
  el.message.textContent = text;
  el.message.className = `message ${type}`;
  el.message.hidden = false;
}

function hideMessage() {
  el.message.hidden = true;
}

/* ---------- Forecast ---------- */

async function loadForecast(lat, lon, name) {
  const id = ++requestId;
  showMessage("Loading UV forecast…", "info");
  el.geoBtn.disabled = true;

  try {
    const url =
      "https://api.open-meteo.com/v1/forecast" +
      `?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}` +
      "&hourly=uv_index&daily=uv_index_max&timezone=auto&forecast_days=5";
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Forecast request failed (${res.status})`);
    const data = await res.json();
    if (id !== requestId) return;

    render(data, name || "Selected location");
    hideMessage();

    const params = new URLSearchParams({
      lat: Number(lat).toFixed(4),
      lon: Number(lon).toFixed(4),
      name: name || "Selected location",
    });
    history.replaceState(null, "", `?${params.toString()}`);
  } catch (err) {
    if (id !== requestId) return;
    console.error(err);
    showMessage("Could not load the UV forecast. Check your internet connection and try again.", "error");
  } finally {
    if (id === requestId) {
      el.geoBtn.disabled = false;
      el.geoBtnText.textContent = "Use my location";
    }
  }
}

function render(data, placeName) {
  const hourly = data.hourly;
  const daily = data.daily;
  const offset = data.utc_offset_seconds || 0;
  const localNow = new Date(Date.now() + offset * 1000);
  const currentIso = localNow.toISOString().slice(0, 13) + ":00";
  let nowIndex = hourly.time.indexOf(currentIso);
  if (nowIndex === -1) nowIndex = 0;

  const uvNow = Math.max(0, hourly.uv_index[nowIndex] ?? 0);
  const level = levelFor(uvNow);
  const today = daily.time[0];

  // Today's hourly values and peak
  const todayIndexes = [];
  hourly.time.forEach((t, i) => {
    if (t.startsWith(today)) todayIndexes.push(i);
  });
  let todayMax = 0;
  let peakIndex = todayIndexes[0] ?? nowIndex;
  for (const i of todayIndexes) {
    const value = hourly.uv_index[i] ?? 0;
    if (value > todayMax) {
      todayMax = value;
      peakIndex = i;
    }
  }
  const dayScale = Math.max(todayMax, 1);

  // Header
  el.place.textContent = placeName;
  el.time.textContent = `Local time ${formatHour(currentIso)} · ${data.timezone.replace(/_/g, " ")}`;

  // Gauge
  const clamped = Math.min(uvNow, 12);
  el.gaugeFill.style.strokeDasharray = `${GAUGE_C}`;
  el.gaugeFill.style.strokeDashoffset = `${GAUGE_C * (1 - clamped / 12)}`;
  el.gauge.style.setProperty("--gauge-color", level.color);
  el.uvNow.textContent = round1(uvNow);

  // Info
  el.level.textContent = level.label;
  el.level.style.setProperty("--level-color", level.color);
  el.headline.textContent = round1(uvNow) === 0 ? "The sun is down or weak right now" : `UV is ${level.label.toLowerCase()} right now`;
  el.advice.textContent = level.advice;
  el.todayMax.textContent = `${round1(todayMax)} (${levelFor(todayMax).label})`;
  el.peakTime.textContent = formatHour(hourly.time[peakIndex]);

  // Hourly chart for today
  const maxHourly = Math.max(...todayIndexes.map((i) => hourly.uv_index[i] ?? 0), 1);
  el.chart.innerHTML = todayIndexes
    .map((i) => {
      const time = hourly.time[i];
      const value = Math.max(0, hourly.uv_index[i] ?? 0);
      const hour = Number(time.slice(11, 13));
      const pct = Math.max(2, (value / maxHourly) * 100);
      const color = levelFor(value).color;
      const classes = ["bar-col"];
      if (i === nowIndex) classes.push("now");
      if (hour % 3 === 0) classes.push("show-label");
      return `
        <div class="${classes.join(" ")}" title="${formatHour(time)} · UV ${round1(value)}">
          <div class="bar" style="height:${pct}%;--bar-color:${color}"></div>
          <span class="bar-label">${hour % 3 === 0 || i === nowIndex ? hour : ""}</span>
        </div>`;
    })
    .join("");

  // Legend
  el.legend.innerHTML = LEVELS.map(
    (l, i) => {
      const min = i === 0 ? 0 : Math.floor(LEVELS[i - 1].max) + 1;
      const max = l.max === Infinity ? "11+" : Math.floor(l.max);
      return `<span><i style="background:${l.color}"></i>${l.label} (${min === 11 ? "11+" : `${min}–${max}`})</span>`;
    }
  ).join("");

  // Daily cards
  el.days.innerHTML = daily.time
    .map((date, i) => {
      const value = Math.max(0, daily.uv_index_max[i] ?? 0);
      const dayLevel = levelFor(value);
      const d = new Date(`${date}T12:00:00`);
      const label = i === 0 ? "Today" : d.toLocaleDateString("en-US", { weekday: "short" });
      const dateLabel = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
      return `
        <div class="day${i === 0 ? " today" : ""}">
          <div class="day-name">${label}</div>
          <div class="day-uv">${round1(value)}</div>
          <span class="day-level" style="background:${dayLevel.color}">${dayLevel.label}</span>
          <div class="day-name" style="margin-top:8px;font-weight:600;letter-spacing:0">${dateLabel}</div>
        </div>`;
    })
    .join("");

  el.result.hidden = false;
}

/* ---------- Geolocation ---------- */

async function reverseGeocode(lat, lon) {
  const res = await fetch(
    `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&localityLanguage=en`
  );
  if (!res.ok) throw new Error("Reverse geocoding failed");
  const d = await res.json();
  const parts = [d.city || d.locality || d.principalSubdivision, d.principalSubdivision, d.countryName].filter(Boolean);
  const unique = [...new Set(parts)];
  return unique.join(", ") || "Your location";
}

function useMyLocation() {
  if (!("geolocation" in navigator)) {
    showMessage("This browser cannot get your location. Search for a place instead.", "error");
    return;
  }

  el.geoBtn.disabled = true;
  el.geoBtnText.textContent = "Finding you…";
  showMessage("Asking your browser for your location. Allow access if it asks.", "info");

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const { latitude, longitude } = pos.coords;
      let name = "Your location";
      try {
        name = await reverseGeocode(latitude, longitude);
      } catch {
        // Keep the generic name if reverse geocoding is not available.
      }
      await loadForecast(latitude, longitude, name);
    },
    (err) => {
      el.geoBtn.disabled = false;
      el.geoBtnText.textContent = "Use my location";
      if (err.code === err.PERMISSION_DENIED) {
        showMessage("You blocked location access. Allow it in your browser settings, or search for a place above.", "error");
      } else if (err.code === err.TIMEOUT) {
        showMessage("Getting your location took too long. Try again, or search for a place above.", "error");
      } else {
        showMessage("Could not find your location. Try again, or search for a place above.", "error");
      }
    },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
  );
}

/* ---------- Place search ---------- */

function hidePlaceSuggestions() {
  el.placeList.hidden = true;
  el.placeInput.setAttribute("aria-expanded", "false");
  activePlaceIndex = -1;
}

function renderPlaceSuggestions(results) {
  placeResults = results;
  activePlaceIndex = -1;

  if (results.length === 0) {
    el.placeList.innerHTML = `<li class="suggestion-empty" role="presentation">No places found. Try another name.</li>`;
  } else {
    el.placeList.innerHTML = results
      .map((place, i) => {
        const detail = [place.admin1, place.country].filter(Boolean).join(", ");
        return `
          <li role="option" aria-selected="false" data-index="${i}">
            <button type="button" class="suggestion-place">
              ${escapeHtml(place.name)}
              <small>${escapeHtml(detail)}</small>
            </button>
          </li>`;
      })
      .join("");
  }
  el.placeList.hidden = false;
  el.placeInput.setAttribute("aria-expanded", "true");
}

function setActivePlace(index) {
  const options = [...el.placeList.querySelectorAll('[role="option"]')];
  if (options.length === 0) return;
  activePlaceIndex = (index + options.length) % options.length;
  options.forEach((option, i) => option.setAttribute("aria-selected", String(i === activePlaceIndex)));
  options[activePlaceIndex].scrollIntoView({ block: "nearest" });
}

function selectPlace(place) {
  const label = [place.name, place.admin1, place.country].filter(Boolean).join(", ");
  el.placeInput.value = label;
  hidePlaceSuggestions();
  loadForecast(place.latitude, place.longitude, label);
}

async function searchPlaces(query) {
  const q = query.trim();
  if (q.length < 2) {
    hidePlaceSuggestions();
    return;
  }
  try {
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=en&format=json`
    );
    if (!res.ok) throw new Error("Place search failed");
    const data = await res.json();
    if (el.placeInput.value.trim() !== q) return; // A newer search is running.
    renderPlaceSuggestions(data.results || []);
  } catch (err) {
    console.error(err);
    showMessage("Could not search for places right now. Try again.", "error");
  }
}

/* ---------- Events ---------- */

el.geoBtn.addEventListener("click", useMyLocation);

el.placeInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  const value = el.placeInput.value;
  searchTimer = setTimeout(() => searchPlaces(value), 250);
});

el.placeInput.addEventListener("keydown", (event) => {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    if (el.placeList.hidden) return;
    event.preventDefault();
    setActivePlace(activePlaceIndex === -1 ? 0 : activePlaceIndex + (event.key === "ArrowDown" ? 1 : -1));
  } else if (event.key === "Escape") {
    hidePlaceSuggestions();
  } else if (event.key === "Enter") {
    if (activePlaceIndex >= 0 && placeResults[activePlaceIndex]) {
      event.preventDefault();
      selectPlace(placeResults[activePlaceIndex]);
    } else if (placeResults.length > 0 && !el.placeList.hidden) {
      event.preventDefault();
      selectPlace(placeResults[0]);
    }
  }
});

el.placeForm.addEventListener("submit", (event) => {
  event.preventDefault();
  clearTimeout(searchTimer);
  if (placeResults.length > 0 && !el.placeList.hidden) {
    selectPlace(placeResults[Math.max(0, activePlaceIndex)]);
  } else {
    searchPlaces(el.placeInput.value).then(() => {
      if (placeResults.length > 0 && !el.placeList.hidden) selectPlace(placeResults[Math.max(0, activePlaceIndex)]);
    });
  }
});

el.placeList.addEventListener("click", (event) => {
  const option = event.target.closest("[data-index]");
  if (!option) return;
  const place = placeResults[Number(option.dataset.index)];
  if (place) selectPlace(place);
});

document.addEventListener("click", (event) => {
  if (!event.target.closest(".place-search")) hidePlaceSuggestions();
});

/* ---------- Init ---------- */

el.gaugeFill.style.strokeDasharray = `${GAUGE_C}`;
el.gaugeFill.style.strokeDashoffset = `${GAUGE_C}`;

const params = new URLSearchParams(window.location.search);
const latParam = Number(params.get("lat"));
const lonParam = Number(params.get("lon"));
if (params.has("lat") && params.has("lon") && Number.isFinite(latParam) && Number.isFinite(lonParam)) {
  const name = params.get("name") || "Selected location";
  el.placeInput.value = name;
  loadForecast(latParam, lonParam, name);
} else {
  showMessage("Tap “Use my location”, or search for a city to see its UV forecast.", "info");
}
