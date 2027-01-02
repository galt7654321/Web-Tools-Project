const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_TEXT = 1000;

const el = {
  form: document.getElementById("suggest-form"),
  input: document.getElementById("suggestion-input"),
  file: document.getElementById("suggestion-image"),
  drop: document.getElementById("upload-drop"),
  preview: document.getElementById("image-preview"),
  previewImg: document.getElementById("preview-img"),
  previewName: document.getElementById("preview-name"),
  remove: document.getElementById("image-remove"),
  submit: document.getElementById("submit-btn"),
  message: document.getElementById("form-message"),
};

let selectedFile = null;
let previewUrl = null;

function showMessage(text, type) {
  el.message.textContent = text;
  el.message.className = `message ${type}`;
  el.message.hidden = false;
}

function formatSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function clearImage() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
  selectedFile = null;
  el.file.value = "";
  el.previewImg.removeAttribute("src");
  el.preview.hidden = true;
}

function setImage(file) {
  if (!file) {
    clearImage();
    return;
  }
  if (!ALLOWED_TYPES.includes(file.type)) {
    clearImage();
    showMessage("That file is not an image this page can use. Pick a PNG, JPG, GIF or WebP image.", "error");
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    clearImage();
    showMessage(`That image is ${formatSize(file.size)}. The limit is 5 MB.`, "error");
    return;
  }

  if (previewUrl) URL.revokeObjectURL(previewUrl);
  selectedFile = file;
  previewUrl = URL.createObjectURL(file);
  el.previewImg.src = previewUrl;
  el.previewName.textContent = `${file.name} · ${formatSize(file.size)}`;
  el.preview.hidden = false;
  el.message.hidden = true;
}

function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read the image. Try again."));
    reader.readAsDataURL(file);
  });
}

/* ---------- Image picker ---------- */

el.file.addEventListener("change", () => {
  setImage(el.file.files[0] || null);
});

el.remove.addEventListener("click", () => {
  clearImage();
  hideMessageIfError();
});

for (const type of ["dragenter", "dragover"]) {
  el.drop.addEventListener(type, (event) => {
    event.preventDefault();
    el.drop.classList.add("dragover");
  });
}

for (const type of ["dragleave", "drop"]) {
  el.drop.addEventListener(type, (event) => {
    event.preventDefault();
    el.drop.classList.remove("dragover");
  });
}

el.drop.addEventListener("drop", (event) => {
  const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
  if (file) setImage(file);
});

function hideMessageIfError() {
  if (el.message.classList.contains("error")) el.message.hidden = true;
}

/* ---------- Send ---------- */

el.form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const text = el.input.value.trim();
  if (!text) {
    showMessage("Type your suggestion first.", "error");
    el.input.focus();
    return;
  }
  if (text.length > MAX_TEXT) {
    showMessage(`Keep your suggestion under ${MAX_TEXT} characters.`, "error");
    return;
  }

  const originalLabel = el.submit.textContent;
  el.submit.disabled = true;
  el.submit.textContent = "Sending…";
  showMessage("Sending your suggestion…", "info");

  try {
    let image = null;
    if (selectedFile) {
      image = {
        name: selectedFile.name,
        type: selectedFile.type,
        data: await readAsDataURL(selectedFile),
      };
    }

    const res = await fetch("/api/suggestions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ suggestion: text, image }),
    });

    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (!res.ok) {
      if (res.status === 404) {
        throw new Error("This site cannot save suggestions right now. It needs the local server (npm start).");
      }
      throw new Error((data && data.error) || "Could not send your suggestion. Try again.");
    }

    el.form.reset();
    clearImage();
    showMessage("Thanks! Your suggestion was sent.", "success");
  } catch (err) {
    if (err instanceof TypeError) {
      showMessage("Could not reach the server. Check your connection and try again.", "error");
    } else {
      showMessage(err.message || "Could not send your suggestion. Try again.", "error");
    }
  } finally {
    el.submit.disabled = false;
    el.submit.textContent = originalLabel;
  }
});
