
const API = "/api/content";
const token = localStorage.getItem("sc_token") || "";

const libraryList = document.getElementById("libraryList");
const summary = document.getElementById("summary");
const searchInput = document.getElementById("searchInput");

let savedContent = [];
let showFavouritesOnly = false;

// Add login token to API requests
function authHeaders() {
  return {
    "Content-Type": "application/json",
    "Authorization": "Bearer " + token
  };
}

// Read JSON response safely
async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      ...authHeaders(),
      ...(options.headers || {})
    }
  });

  const text = await response.text();
  let data = {};

  if (text.trim()) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error("The server returned an invalid response.");
    }
  }

  if (response.status === 401 || response.status === 403) {
    throw new Error("Your login session has expired. Please log in again.");
  }

  if (!response.ok) {
    throw new Error(data.error || "Something went wrong.");
  }

  return data;
}

// Load saved content from the backend
async function loadLibrary() {
  if (!token) {
    summary.textContent = "You are not logged in.";
    libraryList.innerHTML = `
      <div class="message">
        Please log in to view your saved content.<br><br>
        <a class="button" href="/">Go to Login</a>
      </div>`;
    return;
  }

  libraryList.innerHTML =
    '<div class="message">Loading your saved content...</div>';

  try {
    const data = await apiRequest(API);
    savedContent = Array.isArray(data.content) ? data.content : [];
    renderLibrary();
  } catch (error) {
    summary.textContent = "Could not load your library.";
    libraryList.innerHTML = "";

    const message = document.createElement("div");
    message.className = "message error";
    message.textContent = error.message + " ";
    libraryList.appendChild(message);

    const link = document.createElement("a");
    link.href = "/";
    link.className = "button";
    link.textContent = "Return to Home";
    message.appendChild(document.createElement("br"));
    message.appendChild(document.createElement("br"));
    message.appendChild(link);
  }
}

// Display saved content cards
function renderLibrary() {
  const search = searchInput.value.trim().toLowerCase();

  let items = savedContent.filter(item => {
    const searchableText = [
      item.contentType,
      item.platform,
      item.niche,
      item.tone,
      item.text
    ].join(" ").toLowerCase();

    const matchesSearch = searchableText.includes(search);
    const matchesFavourite = !showFavouritesOnly || Boolean(item.favourite);

    return matchesSearch && matchesFavourite;
  });

  summary.textContent =
    `${items.length} item${items.length === 1 ? "" : "s"} shown · ${savedContent.length} saved`;

  libraryList.innerHTML = "";

  if (items.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = savedContent.length
      ? "No matching content found."
      : "Your library is empty. Generate content on the Home page and press Save.";
    libraryList.appendChild(empty);
    return;
  }

  items.forEach(item => {
    const card = document.createElement("article");
    card.className = "item";

    const title = document.createElement("h3");
    title.textContent =
      (item.contentType || "Saved Content") +
      (item.favourite ? " ★" : "");

    const meta = document.createElement("div");
    meta.className = "meta";

    const date = item.createdAt
      ? new Date(item.createdAt).toLocaleDateString()
      : "Date unavailable";

    meta.textContent =
      `${item.platform || "Platform"} · ${item.niche || "Niche"} · ${date}`;

    const preview = document.createElement("div");
    preview.className = "preview";
    preview.textContent = item.text || "No content available.";

    const actions = document.createElement("div");
    actions.className = "item-actions";

    actions.appendChild(makeButton("View", "view", item.id));

    actions.appendChild(makeButton("Edit", "edit", item.id));

    actions.appendChild(
      makeButton(
        item.favourite ? "★ Unfavourite" : "☆ Favourite",
        "favourite",
        item.id
      )
    );

    actions.appendChild(makeButton("Delete", "delete", item.id));

    card.append(title, meta, preview, actions);
    libraryList.appendChild(card);
  });
}

function makeButton(label, action, id) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.dataset.action = action;
  button.dataset.id = id;
  return button;
}

function findItem(id) {
  return savedContent.find(item => String(item.id) === String(id));
}

// Handle all card button clicks
libraryList.addEventListener("click", async event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const id = button.dataset.id;
  const action = button.dataset.action;
  const item = findItem(id);

  if (!item) return;

  if (action === "view") {
    document.getElementById("viewTitle").textContent =
      item.contentType || "Saved Content";

    document.getElementById("viewText").textContent =
      item.text || "No content available.";

    document.getElementById("viewDialog").showModal();
  }

  if (action === "edit") {
    const updatedText = prompt("Edit your saved content:", item.text || "");

    if (updatedText === null || !updatedText.trim()) return;

    try {
      await apiRequest(`${API}/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify({ text: updatedText })
      });

      await loadLibrary();
      alert("Content updated successfully.");
    } catch (error) {
      alert(error.message);
    }
  }

  if (action === "favourite") {
    try {
      await apiRequest(`${API}/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify({ favourite: !item.favourite })
      });

      await loadLibrary();
    } catch (error) {
      alert(error.message);
    }
  }

  if (action === "delete") {
    if (!confirm("Are you sure you want to delete this saved content?")) {
      return;
    }

    try {
      await apiRequest(`${API}/${encodeURIComponent(id)}`, {
        method: "DELETE"
      });

      await loadLibrary();
      alert("Content deleted successfully.");
    } catch (error) {
      alert(error.message);
    }
  }
});

// Search saved content
searchInput.addEventListener("input", renderLibrary);

// Show all saved content
document.getElementById("allBtn").addEventListener("click", () => {
  showFavouritesOnly = false;
  renderLibrary();
});

// Show favourites only
document.getElementById("favouritesBtn").addEventListener("click", () => {
  showFavouritesOnly = true;
  renderLibrary();
});

// Refresh library
document.getElementById("refreshBtn").addEventListener("click", loadLibrary);

// Close content viewer
document.getElementById("closeDialog").addEventListener("click", () => {
  document.getElementById("viewDialog").close();
});

// Start
loadLibrary();
