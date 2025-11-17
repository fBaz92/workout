/* global appApi */
(function () {
  const root = document.getElementById("plan-data");
  if (!root) return;

  const plan = JSON.parse(root.dataset.plan || "{}");
  const form = document.getElementById("plan-detail-form");
  const builderDays = document.getElementById("detail-builder-days");
  const addDayBtn = form?.querySelector('[data-action="add-day"]');
  const statusBanner = document.getElementById("plan-detail-status");
  const exercisePicker = window.ExercisePicker;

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

  if (!form || !builderDays) return;

  initForm();

  function initForm() {
    form.querySelector('input[name="title"]').value = plan.title || "";
    form.querySelector('input[name="goal"]').value = plan.goal || "";
    form.querySelector('input[name="trainer_name"]').value = plan.trainer_name || "";
    form.querySelector('input[name="start_date"]').value = plan.start_date || "";
    form.querySelector('input[name="notes"]').value = plan.notes || "";
    form.querySelector('select[name="is_active"]').value = plan.is_active ? "true" : "false";
    builderDays.innerHTML = "";
    if (plan.days?.length) {
      plan.days.forEach((day, idx) => createDayBlock(day, idx));
    } else {
      createDayBlock(null, 0);
    }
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
        <label>Titolo
          <input type="text" name="day-title" value="${day?.title || ""}" placeholder="Giorno ${index + 1}" required>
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
        container.appendChild(createExerciseRow(exercise));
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

  builderDays.addEventListener("click", (event) => {
    const target = event.target;
    if (target.matches("[data-action='add-exercise']")) {
      if (!exercisePicker) {
        alert("Catalogo esercizi non disponibile.");
        return;
      }
      const dayEl = target.closest(".builder-day");
      exercisePicker.open({
        onSelect(exercise) {
          const row = createExerciseRow({
            exercise_id: exercise.id,
            definition: exercise,
            target_sets: exercise.default_sets,
            target_reps: exercise.default_reps,
          });
          dayEl.querySelector(".exercises").appendChild(row);
        },
      });
    }
    if (target.matches("[data-action='remove-day']")) {
      target.closest(".builder-day").remove();
    }
    if (target.matches("[data-action='remove-exercise']")) {
      target.closest(".exercise-row").remove();
    }
    if (target.matches("[data-action='pick-exercise']")) {
      if (!exercisePicker) return;
      const row = target.closest(".exercise-row");
      exercisePicker.open({
        onSelect(exercise) {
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
        },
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
      setStatus("Aggiungi almeno una giornata con esercizi.", "error");
      return;
    }
    try {
      const updated = await appApi.request(`/api/plans/${plan.id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      plan.title = updated.title;
      plan.goal = updated.goal;
      plan.trainer_name = updated.trainer_name;
      plan.start_date = updated.start_date;
      plan.notes = updated.notes;
      plan.is_active = updated.is_active;
      plan.days = updated.days;
      setStatus("Piano aggiornato con successo.", "success");
      initForm();
    } catch (error) {
      setStatus(error.message || "Errore nel salvataggio del piano.", "error");
    }
  });

  function serializePlan() {
    const formData = new FormData(form);
    const payload = {
      title: formData.get("title"),
      goal: formData.get("goal"),
      trainer_name: formData.get("trainer_name"),
      start_date: formData.get("start_date"),
      notes: formData.get("notes"),
      is_active: formData.get("is_active") === "true",
      days: [],
    };
    builderDays.querySelectorAll(".builder-day").forEach((dayEl) => {
      const titleInput = dayEl.querySelector('input[name="day-title"]');
      const notesInput = dayEl.querySelector('input[name="day-notes"]');
      const exercises = [];
      dayEl.querySelectorAll(".exercise-row").forEach((row) => {
        const exerciseId = row.querySelector('input[name="exercise-id"]').value;
        if (!exerciseId) return;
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
})();
