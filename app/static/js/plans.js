/* global appApi */
(function () {
  const listEl = document.getElementById("plan-list-manage");
  const editor = document.getElementById("plan-editor");
  const form = document.getElementById("plan-editor-form");
  const builderDays = document.getElementById("manage-builder-days");
  const addDayBtn = form?.querySelector('[data-action="add-day"]');
  const newBtn = document.getElementById("plan-new");
  const cancelBtn = document.getElementById("plan-cancel");
  const titleEl = document.getElementById("plan-editor-title");

  if (!listEl || !form) return;

  let plans = [];

  function formatDate(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString();
  }

  async function loadPlans() {
    plans = await appApi.request("/api/plans");
    renderList();
  }

  function renderList() {
    if (!plans.length) {
      listEl.innerHTML = `<p class="muted">Nessun piano creato. Usa "Nuovo piano" per iniziare.</p>`;
      return;
    }
    listEl.innerHTML = plans
      .map((plan) => {
        const days = plan.days
          .map(
            (day) =>
              `<li><strong>${day.title}</strong> · ${day.exercises.length} esercizi</li>`
          )
          .join("");
        const statusClass = plan.is_active ? "status-pill in_progress" : "status-pill draft";
        const statusLabel = plan.is_active ? "Attivo" : "Archiviato";
        const coachLine = plan.trainer_name
          ? `<p><strong>Coach:</strong> ${plan.trainer_name}</p>`
          : "";
        const startLine = plan.start_date
          ? `<p><strong>Inizio:</strong> ${formatDate(plan.start_date)}</p>`
          : "";
        const notesLine = plan.notes ? `<p class="muted">${plan.notes}</p>` : "";
        return `
          <article class="plan-card" data-id="${plan.id}">
            <div class="card-row">
              <h3><a class="plan-link" href="/plans/${plan.id}">${plan.title}</a></h3>
              <span class="${statusClass}">${statusLabel}</span>
            </div>
            <p class="muted">${plan.goal || "Nessun obiettivo"}</p>
            ${coachLine}
            ${startLine}
            ${notesLine}
            <ul>${days || "<li class='muted'>Nessuna giornata</li>"}</ul>
            <div class="actions">
              <button class="btn ghost small" data-action="edit">Modifica</button>
              <button class="btn ghost small" data-action="duplicate">Duplica</button>
              <button class="btn ghost small" data-action="toggle">${plan.is_active ? "Archivia" : "Attiva"}</button>
              <button class="btn ghost small" data-action="delete">Elimina</button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  const exercisePicker = window.ExercisePicker;

  function openExercisePicker(callback) {
    if (!exercisePicker) {
      alert("Catalogo esercizi non disponibile.");
      return;
    }
    exercisePicker.open({ onSelect: callback });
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

  function planToPayload(plan, overrides = {}) {
    return {
      title: overrides.title ?? plan.title,
      goal: overrides.goal ?? plan.goal,
      is_active: overrides.is_active ?? plan.is_active,
      trainer_name: overrides.trainer_name ?? plan.trainer_name,
      start_date: overrides.start_date ?? plan.start_date,
      notes: overrides.notes ?? plan.notes,
      days: plan.days.map((day) => ({
        title: day.title,
        notes: day.notes,
        exercises: day.exercises.map((exercise) => ({
          exercise_id: exercise.exercise_id,
          target_sets: exercise.target_sets,
          target_reps: exercise.target_reps,
          target_duration_seconds: exercise.target_duration_seconds,
          notes: exercise.notes,
        })),
      })),
    };
  }

  function openEditor(plan) {
    editor.classList.remove("hidden");
    builderDays.innerHTML = "";
    if (plan) {
      titleEl.textContent = `Modifica ${plan.title}`;
      form.querySelector('input[name="plan_id"]').value = plan.id;
      form.querySelector('input[name="title"]').value = plan.title;
      form.querySelector('input[name="goal"]').value = plan.goal || "";
      form.querySelector('select[name="is_active"]').value = plan.is_active ? "true" : "false";
      form.querySelector('input[name="trainer_name"]').value = plan.trainer_name || "";
      form.querySelector('input[name="start_date"]').value = plan.start_date || "";
      form.querySelector('textarea[name="notes"]').value = plan.notes || "";
      plan.days.forEach((day, idx) => createDayBlock(day, idx));
      if (!plan.days.length) {
        createDayBlock(null, 0);
      }
    } else {
      titleEl.textContent = "Nuovo piano";
      form.reset();
      form.querySelector('input[name="plan_id"]').value = "";
      builderDays.innerHTML = "";
      createDayBlock(null, 0);
    }
    window.scrollTo({ top: editor.offsetTop - 80, behavior: "smooth" });
  }

  function closeEditor() {
    editor.classList.add("hidden");
    builderDays.innerHTML = "";
    form.reset();
    form.querySelector('input[name="plan_id"]').value = "";
    titleEl.textContent = "Nuovo piano";
  }

  function createDayBlock(day, index) {
    const wrapper = document.createElement("div");
    wrapper.className = "builder-day";
    wrapper.dataset.index = String(index);
    wrapper.innerHTML = `
      <header>
        <strong>Giornata #${index + 1}</strong>
        <button type="button" class="btn ghost small" data-action="remove-day">Rimuovi</button>
      </header>
      <div class="field-row">
        <label>Nome
          <input type="text" name="day-title" value="${day?.title || ""}" placeholder="Giorno ${
      index + 1
    }" required>
        </label>
        <label>Note
          <input type="text" name="day-notes" value="${day?.notes || ""}" placeholder="Focus...">
        </label>
      </div>
      <div class="exercises"></div>
      <button type="button" class="btn ghost small" data-action="add-exercise">Aggiungi esercizio dal catalogo</button>
    `;
    builderDays.appendChild(wrapper);
    const container = wrapper.querySelector(".exercises");
    if (day?.exercises?.length) {
      day.exercises.forEach((exercise) => {
        const row = createExerciseRow(exercise);
        container.appendChild(row);
      });
    }
  }

  function createExerciseRow(data) {
    const definition = data.definition || data;
    const row = document.createElement("div");
    row.className = "exercise-row";
    row.dataset.exerciseId = data.exercise_id || definition.id;
    row.innerHTML = `
      <div class="exercise-summary">
        <strong class="exercise-name">${definition.name}</strong>
        <p class="muted">${translateType(definition.type)} • ${definition.primary_muscle || "-"}</p>
      </div>
      <div class="field-row">
        <label>Serie target
          <input type="number" name="exercise-sets" min="1" max="10" value="${data.target_sets ?? definition.default_sets ?? 3}">
        </label>
        <label>Ripetizioni/Durata
          <input type="number" name="exercise-reps" min="1" value="${data.target_reps ?? definition.default_reps ?? ""}">
        </label>
        <label>Durata (sec)
          <input type="number" name="exercise-duration" min="0" value="${data.target_duration_seconds ?? ""}">
        </label>
        <label>Note
          <input type="text" name="exercise-notes" value="${data.notes || ""}">
        </label>
      </div>
      <input type="hidden" name="exercise-id" value="${data.exercise_id || definition.id}">
      <div class="actions">
        <button type="button" class="btn ghost small" data-action="pick-exercise">Sostituisci</button>
        <button type="button" class="btn ghost small" data-action="remove-exercise">Rimuovi</button>
      </div>
    `;
    return row;
  }

  function serializePlan() {
    const formData = new FormData(form);
    const payload = {
      title: formData.get("title"),
      goal: formData.get("goal"),
      is_active: formData.get("is_active") === "true",
      trainer_name: formData.get("trainer_name"),
      start_date: formData.get("start_date"),
      notes: formData.get("notes"),
      days: [],
    };
    builderDays.querySelectorAll(".builder-day").forEach((dayEl) => {
      const titleInput = dayEl.querySelector('input[name="day-title"]');
      const notesInput = dayEl.querySelector('input[name="day-notes"]');
      const exercises = [];
      dayEl.querySelectorAll(".exercise-row").forEach((row) => {
        const exerciseId = row.querySelector('input[name="exercise-id"]').value;
        if (!exerciseId) {
          return;
        }
        const durationValue =
          Number(row.querySelector('input[name="exercise-duration"]').value || "") || null;
        exercises.push({
          exercise_id: Number(exerciseId),
          target_sets: Number(row.querySelector('input[name="exercise-sets"]').value || 0),
          target_reps: Number(row.querySelector('input[name="exercise-reps"]').value || 0),
          target_duration_seconds: durationValue,
          notes: row.querySelector('input[name="exercise-notes"]').value,
        });
      });
      if (exercises.length) {
        payload.days.push({
          title: titleInput.value,
          notes: notesInput.value,
          exercises,
        });
      }
    });
    return payload;
  }

  listEl.addEventListener("click", async (event) => {
    const btn = event.target.closest("button[data-action]");
    if (!btn) return;
    const card = btn.closest(".plan-card");
    const planId = Number(card.dataset.id);
    const plan = plans.find((item) => item.id === planId);
    if (!plan) return;

    switch (btn.dataset.action) {
      case "edit":
        openEditor(plan);
        break;
      case "duplicate": {
        const payload = planToPayload(plan, { title: `${plan.title} (copia)` });
        await appApi.request("/api/plans", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        await loadPlans();
        break;
      }
      case "toggle": {
        const payload = planToPayload(plan, { is_active: !plan.is_active });
        await appApi.request(`/api/plans/${planId}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        await loadPlans();
        break;
      }
      case "delete":
        if (confirm("Eliminare questo piano e tutte le giornate collegate?")) {
          await appApi.request(`/api/plans/${planId}`, { method: "DELETE" });
          await loadPlans();
        }
        break;
      default:
        break;
    }
  });

  builderDays?.addEventListener("click", (event) => {
    const target = event.target;
    if (target.matches("[data-action='add-exercise']")) {
      const dayEl = target.closest(".builder-day");
      openExercisePicker((exercise) => {
        const row = createExerciseRow({
          exercise_id: exercise.id,
          definition: exercise,
          target_sets: exercise.default_sets,
          target_reps: exercise.default_reps,
        });
        dayEl.querySelector(".exercises").appendChild(row);
      });
    }
    if (target.matches("[data-action='remove-day']")) {
      target.closest(".builder-day").remove();
    }
    if (target.matches("[data-action='remove-exercise']")) {
      target.closest(".exercise-row").remove();
    }
    if (target.matches("[data-action='pick-exercise']")) {
      const row = target.closest(".exercise-row");
      openExercisePicker((exercise) => {
        const updated = createExerciseRow({
          exercise_id: exercise.id,
          definition: exercise,
          target_sets: Number(row.querySelector('input[name="exercise-sets"]').value) || exercise.default_sets,
          target_reps: Number(row.querySelector('input[name="exercise-reps"]').value) || exercise.default_reps,
          target_duration_seconds:
            Number(row.querySelector('input[name="exercise-duration"]').value) || 0,
          notes: row.querySelector('input[name="exercise-notes"]').value,
        });
        row.replaceWith(updated);
      });
    }
  });

  addDayBtn?.addEventListener("click", () => {
    createDayBlock(null, builderDays.children.length);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const payload = serializePlan();
    if (!payload.days.length) {
      alert("Aggiungi almeno una giornata con almeno un esercizio.");
      return;
    }
    const planId = form.querySelector('input[name="plan_id"]').value;
    if (planId) {
      await appApi.request(`/api/plans/${planId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
    } else {
      await appApi.request("/api/plans", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }
    await loadPlans();
    closeEditor();
  });

  cancelBtn?.addEventListener("click", closeEditor);
  newBtn?.addEventListener("click", () => openEditor(null));

  loadPlans();
})();
