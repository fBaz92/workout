/* global appApi */
(function () {
  const overlay = document.createElement("div");
  overlay.className = "picker-overlay hidden";
  overlay.innerHTML = `
    <div class="picker-dialog">
      <header>
        <h3>Seleziona un esercizio</h3>
        <button type="button" class="btn ghost small" data-action="close">Chiudi</button>
      </header>
      <div class="picker-controls">
        <input type="search" placeholder="Cerca per nome o muscolo" class="picker-search">
        <select class="picker-type">
          <option value="">Tutti i tipi</option>
          <option value="weighted">Pesi</option>
          <option value="body_weight">Corpo libero</option>
          <option value="stamina">Resistenza</option>
        </select>
        <select class="picker-difficulty">
          <option value="">Qualsiasi livello</option>
          <option value="beginner">Base</option>
          <option value="intermediate">Intermedio</option>
          <option value="advanced">Avanzato</option>
        </select>
      </div>
      <div class="picker-results"></div>
    </div>
  `;
  document.body.appendChild(overlay);

  const searchInput = overlay.querySelector(".picker-search");
  const typeSelect = overlay.querySelector(".picker-type");
  const difficultySelect = overlay.querySelector(".picker-difficulty");
  const listEl = overlay.querySelector(".picker-results");

  let exercises = [];
  let currentCallback = null;

  async function loadExercises() {
    listEl.innerHTML = `<p class="muted">Caricamento...</p>`;
    try {
      const query = searchInput.value.trim();
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      const type = typeSelect.value;
      if (type) params.set("type", type);
      const diff = difficultySelect.value;
      if (diff) params.set("difficulty", diff);
      const url = params.toString() ? `/api/exercises?${params.toString()}` : "/api/exercises";
      exercises = await appApi.request(url);
      renderList();
    } catch (error) {
      listEl.innerHTML = `<p class="muted">Errore nel caricamento del catalogo.</p>`;
    }
  }

  function renderList() {
    if (!exercises.length) {
      listEl.innerHTML = `<p class="muted">Nessun esercizio trovato con questi filtri.</p>`;
      return;
    }
    listEl.innerHTML = exercises
      .map(
        (exercise) => `
        <article class="picker-item" data-id="${exercise.id}">
          <div>
            <strong>${exercise.name}</strong>
            <p class="muted">${translateType(exercise.type)} • ${exercise.primary_muscle || "-"}</p>
          </div>
          <div class="picker-meta">
            <span>${exercise.equipment || "Attrezzatura libera"}</span>
            <span>${translateDifficulty(exercise.difficulty)}</span>
            <span>${formatSetsReps(exercise)}</span>
          </div>
          <button class="btn primary small" data-action="select">Scegli</button>
        </article>`
      )
      .join("");
  }

  function translateType(type) {
    switch (type) {
      case "body_weight":
        return "Corpo libero";
      case "stamina":
        return "Resistenza";
      default:
        return "Pesi";
    }
  }

  function translateDifficulty(level) {
    switch (level) {
      case "beginner":
        return "Base";
      case "intermediate":
        return "Intermedio";
      case "advanced":
        return "Avanzato";
      default:
        return "Livello misto";
    }
  }

  function formatSetsReps(exercise) {
    if (!exercise.default_sets && !exercise.default_reps) return "-";
    return `${exercise.default_sets || "?"}x${exercise.default_reps || "?"}`;
  }

  overlay.addEventListener("click", (event) => {
    const target = event.target;
    if (target.matches("[data-action='close']") || target === overlay) {
      close();
    }
    if (target.matches("[data-action='select']")) {
      const card = target.closest(".picker-item");
      const exerciseId = Number(card.dataset.id);
      const exercise = exercises.find((item) => item.id === exerciseId);
      if (exercise && currentCallback) {
        currentCallback(exercise);
        close();
      }
    }
  });

  searchInput.addEventListener("input", () => {
    loadExercises();
  });
  typeSelect.addEventListener("change", loadExercises);
  difficultySelect.addEventListener("change", loadExercises);

  function open(options = {}) {
    currentCallback = options.onSelect || null;
    overlay.classList.remove("hidden");
    loadExercises();
  }

  function close() {
    overlay.classList.add("hidden");
    currentCallback = null;
  }

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !overlay.classList.contains("hidden")) {
      close();
    }
  });

  window.ExercisePicker = {
    open,
    close,
  };
})();
