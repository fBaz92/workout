/* global appApi */
(function () {
  const root = document.getElementById("session-data");
  if (!root) return;

  const state = {
    session: JSON.parse(root.dataset.session || "{}"),
  };

  const exercisesContainer = document.getElementById("session-exercises");
  const addExerciseForm = document.getElementById("session-add-exercise");
  const actionsBar = document.getElementById("session-actions");

  renderExercises();

  async function refreshSession() {
    try {
      const updated = await appApi.request(`/api/sessions/${state.session.id}`, {
        method: "GET",
      });
      state.session = updated;
      renderExercises();
      updateStatus();
    } catch (error) {
      alert(error.message);
    }
  }

  function updateStatus() {
    const statusPill = document.querySelector(".status-pill");
    if (statusPill) {
      statusPill.textContent = state.session.status.replace("_", " ");
      statusPill.className = `status-pill ${state.session.status}`;
    }
  }

  function renderExercises() {
    if (!exercisesContainer) return;
    if (!state.session.exercises?.length) {
      exercisesContainer.innerHTML = `<p class="muted">Non ci sono esercizi in questa sessione.</p>`;
      return;
    }
    exercisesContainer.innerHTML = state.session.exercises
      .map((exercise) => {
        const rows = exercise.sets
          .map(
            (set) => `
            <tr>
              <td>${set.set_index}</td>
              <td>${set.weight ?? "-"}</td>
              <td>${set.repetitions ?? "-"}</td>
              <td>${set.duration_seconds ?? "-"}</td>
              <td>
                <button class="btn ghost small" data-action="delete-set" data-set-id="${set.id}" data-exercise-id="${exercise.id}">Elimina</button>
              </td>
            </tr>`
          )
          .join("");
        return `
          <article class="session-card" data-exercise-id="${exercise.id}">
            <header class="card-header">
              <div>
                <h3>${exercise.name}</h3>
                <p class="muted">${exercise.type}</p>
              </div>
            </header>
            <table class="session-table">
              <thead>
                <tr><th>#</th><th>Peso</th><th>Rip.</th><th>Durata</th><th></th></tr>
              </thead>
              <tbody>${rows || "<tr><td colspan='5' class='muted'>Nessuna serie</td></tr>"}</tbody>
            </table>
            <form class="set-form inline-form">
              <input type="hidden" name="exercise_id" value="${exercise.id}">
              <input type="number" name="weight" step="0.5" placeholder="Peso (kg)">
              <input type="number" name="repetitions" min="1" placeholder="Ripetizioni">
              <input type="number" name="duration_seconds" min="10" placeholder="Durata (s)">
              <button class="btn small" type="submit">Salva serie</button>
            </form>
          </article>
        `;
      })
      .join("");
  }

  exercisesContainer?.addEventListener("submit", async (event) => {
    const form = event.target;
    if (!form.classList.contains("set-form")) return;
    event.preventDefault();
    const exerciseId = form.querySelector('input[name="exercise_id"]').value;
    const payload = {
      weight: Number(form.querySelector('input[name="weight"]').value) || null,
      repetitions: Number(form.querySelector('input[name="repetitions"]').value) || null,
      duration_seconds:
        Number(form.querySelector('input[name="duration_seconds"]').value) || null,
    };
    try {
      await appApi.request(`/api/exercises/${exerciseId}/sets`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      await refreshSession();
      form.reset();
    } catch (error) {
      alert(error.message);
    }
  });

  exercisesContainer?.addEventListener("click", async (event) => {
    const target = event.target;
    if (target.matches("[data-action='delete-set']")) {
      const setId = target.dataset.setId;
      try {
        await appApi.request(`/api/sets/${setId}`, { method: "DELETE" });
        await refreshSession();
      } catch (error) {
        alert(error.message);
      }
    }
  });

  addExerciseForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(addExerciseForm);
    const payload = {
      name: data.get("name"),
      type: data.get("type"),
    };
    try {
      await appApi.request(`/api/sessions/${state.session.id}/exercises`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      addExerciseForm.reset();
      await refreshSession();
    } catch (error) {
      alert(error.message);
    }
  });

  actionsBar?.addEventListener("click", async (event) => {
    const target = event.target;
    if (!target.matches("button[data-action]")) return;
    const action = target.dataset.action;
    try {
      if (action === "resume") {
        await appApi.request(`/api/sessions/${state.session.id}/resume`, { method: "POST" });
      } else if (action === "complete") {
        await appApi.request(`/api/sessions/${state.session.id}/complete`, { method: "POST" });
      }
      await refreshSession();
    } catch (error) {
      alert(error.message);
    }
  });
})();
