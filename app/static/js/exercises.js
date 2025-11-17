/* global appApi */
(function () {
  const listEl = document.getElementById("exercise-list");
  const form = document.getElementById("exercise-form");
  const cancelBtn = document.getElementById("exercise-cancel");
  const newBtn = document.getElementById("exercise-new");
  const formTitle = document.getElementById("exercise-form-title");
  const searchInput = document.getElementById("exercise-search");
  const statusBanner = document.getElementById("exercise-status");

  if (!listEl || !form) return;

  let exercises = [];
  let filtered = [];
  let searchTerm = "";

  async function loadExercises() {
    try {
      exercises = await appApi.request("/api/exercises");
      applyFilter();
    } catch (error) {
      setStatus(error.message, "error");
    }
  }

  function applyFilter() {
    if (!searchTerm) {
      filtered = [...exercises];
    } else {
      const term = searchTerm.toLowerCase();
      filtered = exercises.filter((exercise) => {
        return (
          exercise.name.toLowerCase().includes(term) ||
          (exercise.primary_muscle || "").toLowerCase().includes(term) ||
          (exercise.equipment || "").toLowerCase().includes(term)
        );
      });
    }
    renderTable();
  }

  function renderTable() {
    const rowsSource = filtered.length || searchTerm ? filtered : exercises;
    if (!rowsSource.length) {
      listEl.innerHTML = `<p class="muted">Non hai ancora definito esercizi personali.</p>`;
      return;
    }
    const rows = rowsSource
      .map(
        (exercise) => `
        <tr data-id="${exercise.id}">
          <td>
            <strong>${exercise.name}</strong>
            <div class="muted">${translateType(exercise.type)}</div>
          </td>
          <td>
            <div>${exercise.primary_muscle || "-"}</div>
            <div class="tag-row">${formatMuscles(exercise.secondary_muscles)}</div>
          </td>
          <td>${exercise.equipment || "-"}</td>
          <td>${translateDifficulty(exercise.difficulty)}</td>
          <td>${formatSetsReps(exercise)}</td>
          <td>${exercise.default_rest_seconds || "-"}</td>
          <td>
            ${
              exercise.video_url
                ? `<a href="${exercise.video_url}" target="_blank" rel="noopener">Video</a>`
                : "-"
            }
          </td>
          <td>${exercise.description || "-"}</td>
          <td class="table-actions">
            <button class="btn ghost small" data-action="edit">Modifica</button>
            <button class="btn ghost small" data-action="delete">Elimina</button>
          </td>
        </tr>`
      )
      .join("");
    listEl.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Nome</th>
            <th>Muscoli</th>
            <th>Attrezzatura</th>
            <th>Livello</th>
            <th>Set x Rip</th>
            <th>Recupero (s)</th>
            <th>Video</th>
            <th>Descrizione</th>
            <th></th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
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

  function translateDifficulty(value) {
    switch (value) {
      case "beginner":
        return "Base";
      case "intermediate":
        return "Intermedio";
      case "advanced":
        return "Avanzato";
      default:
        return "-";
    }
  }

  function formatSetsReps(exercise) {
    if (!exercise.default_sets && !exercise.default_reps) return "-";
    return `${exercise.default_sets || "?"} x ${exercise.default_reps || "?"}`;
  }

  function formatMuscles(list) {
    if (!list?.length) return "<span class=\"muted\">-</span>";
    return list.map((tag) => `<span class="status-pill">${tag}</span>`).join(" ");
  }

  function gatherPayload() {
    const formData = new FormData(form);
    return {
      name: formData.get("name"),
      type: formData.get("type"),
      description: formData.get("description"),
      video_url: formData.get("video_url"),
      primary_muscle: formData.get("primary_muscle"),
      secondary_muscles: formData.get("secondary_muscles"),
      equipment: formData.get("equipment"),
      difficulty: formData.get("difficulty"),
      default_rest_seconds: formData.get("default_rest_seconds"),
      default_sets: formData.get("default_sets"),
      default_reps: formData.get("default_reps"),
    };
  }

  function populateForm(exercise) {
    form.querySelector('input[name="exercise_id"]').value = exercise.id;
    form.querySelector('input[name="name"]').value = exercise.name;
    form.querySelector('select[name="type"]').value = exercise.type;
    form.querySelector('textarea[name="description"]').value = exercise.description || "";
    form.querySelector('input[name="video_url"]').value = exercise.video_url || "";
    form.querySelector('input[name="primary_muscle"]').value = exercise.primary_muscle || "";
    form.querySelector('input[name="secondary_muscles"]').value = (
      exercise.secondary_muscles || []
    ).join(", ");
    form.querySelector('input[name="equipment"]').value = exercise.equipment || "";
    form.querySelector('select[name="difficulty"]').value = exercise.difficulty || "";
    form.querySelector('input[name="default_rest_seconds"]').value =
      exercise.default_rest_seconds || "";
    form.querySelector('input[name="default_sets"]').value = exercise.default_sets || "";
    form.querySelector('input[name="default_reps"]').value = exercise.default_reps || "";
  }

  function resetForm() {
    form.reset();
    form.querySelector('input[name="exercise_id"]').value = "";
    formTitle.textContent = "Crea nuovo esercizio";
  }

  listEl.addEventListener("click", async (event) => {
    const btn = event.target.closest("button[data-action]");
    if (!btn) return;
    const row = btn.closest("tr");
    const id = Number(row.dataset.id);
    const exercise = exercises.find((item) => item.id === id);
    if (btn.dataset.action === "edit" && exercise) {
      populateForm(exercise);
      formTitle.textContent = "Modifica esercizio";
      window.scrollTo({ top: form.offsetTop - 80, behavior: "smooth" });
    }
    if (btn.dataset.action === "delete") {
      const confirmed = confirm("Eliminare definitivamente questo esercizio?");
      if (!confirmed) return;
      try {
        await appApi.request(`/api/exercises/${id}`, { method: "DELETE" });
        setStatus("Esercizio eliminato.", "success");
        await loadExercises();
        resetForm();
      } catch (error) {
        setStatus(error.message, "error");
      }
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const payload = gatherPayload();
    const exerciseId = form.querySelector('input[name="exercise_id"]').value;
    try {
      if (exerciseId) {
        await appApi.request(`/api/exercises/${exerciseId}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        setStatus("Esercizio aggiornato correttamente.", "success");
      } else {
        await appApi.request("/api/exercises", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setStatus("Esercizio creato con successo.", "success");
      }
      await loadExercises();
      resetForm();
    } catch (error) {
      setStatus(error.message || "Errore durante il salvataggio.", "error");
    }
  });

  cancelBtn?.addEventListener("click", resetForm);
  newBtn?.addEventListener("click", () => {
    resetForm();
    form.querySelector('input[name="name"]').focus();
  });

  searchInput?.addEventListener("input", (event) => {
    searchTerm = event.target.value.trim();
    applyFilter();
  });

  function setStatus(message, variant = "success") {
    if (!statusBanner) return;
    statusBanner.textContent = message;
    statusBanner.classList.remove("success", "error", "muted");
    if (variant === "success") {
      statusBanner.classList.add("success");
    } else if (variant === "error") {
      statusBanner.classList.add("error");
    } else {
      statusBanner.classList.add("muted");
    }
  }

  loadExercises();
})();
