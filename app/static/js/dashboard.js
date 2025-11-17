/* global appApi, Chart */
(function () {
  const root = document.getElementById("app-data");
  if (!root) {
    return;
  }

  const state = {
    plans: JSON.parse(root.dataset.plans || "[]"),
    sessions: JSON.parse(root.dataset.sessions || "[]"),
    stats: JSON.parse(root.dataset.stats || "{}"),
    recoveryHours: Number(root.dataset.recoveryHours || 6),
  };

  const planListEl = document.getElementById("plan-list");
  const startSessionForm = document.getElementById("start-session-form");
  const sessionListEl = document.getElementById("session-list");
  const weightForm = document.getElementById("weight-form");

  const charts = {
    body: null,
    prs: null,
    volume: null,
  };

  function renderPlanList() {
    if (!planListEl) return;
    if (!state.plans.length) {
      planListEl.innerHTML = `<p class="muted">Crea il tuo primo piano per iniziare.</p>`;
      return;
    }
    planListEl.innerHTML = state.plans
      .map((plan) => {
        const dayHtml = plan.days
          .map(
            (day) =>
              `<li><strong>${day.title}</strong> · ${day.exercises.length} esercizi</li>`
          )
          .join("");
        const coachLine = plan.trainer_name
          ? `<p class="muted">Coach: ${plan.trainer_name}</p>`
          : "";
        const startLine = plan.start_date
          ? `<p class="muted">Inizio: ${new Date(plan.start_date).toLocaleDateString()}</p>`
          : "";
        return `
          <article class="plan-card">
            <h3><a class="plan-link" href="/plans/${plan.id}">${plan.title}</a></h3>
            <p class="muted">${plan.goal || ""}</p>
            ${coachLine}
            ${startLine}
            <ul>${dayHtml}</ul>
          </article>
        `;
      })
      .join("");
  }

  async function refreshPlans() {
    try {
      state.plans = await appApi.request("/api/plans?only_active=true");
      renderPlanList();
      refreshDayOptions();
    } catch (error) {
      console.error(error);
    }
  }

  function refreshDayOptions() {
    if (!startSessionForm) return;
    const select = startSessionForm.querySelector("select");
    select.innerHTML = `<option value="">Avvia nuova sessione...</option>`;
    state.plans.forEach((plan) => {
      plan.days.forEach((day) => {
        const option = document.createElement("option");
        option.value = day.id;
        option.textContent = `${plan.title} · ${day.title}`;
        select.appendChild(option);
      });
    });
  }

  function renderSessions() {
    if (!sessionListEl) return;
    if (!state.sessions.length) {
      sessionListEl.innerHTML = `<p class="muted">Nessuna sessione attiva.</p>`;
      return;
    }
    sessionListEl.innerHTML = state.sessions
      .map((session) => {
        const exercisesHtml = session.exercises
          .map((exercise) => {
            const suggestion = exercise.suggested_weight
              ? `<p class="muted">Suggerito: ${exercise.suggested_weight} kg</p>`
              : "";
            const meta = exercise.metadata || {};
            const metaInfo = meta.primary_muscle
              ? `<p class="muted">Muscolo: ${meta.primary_muscle}</p>`
              : "";
            const videoLink = meta.video_url
              ? `<a href="${meta.video_url}" target="_blank" rel="noopener">Video</a>`
              : "";
            const rows = exercise.sets
              .map(
                (set) => `
                <tr data-set-id="${set.id}">
                  <td>${set.set_index}</td>
                  <td>${set.weight ?? "-"}</td>
                  <td>${set.repetitions ?? "-"}</td>
                  <td>${set.duration_seconds ?? "-"}</td>
                  <td>
                    <button type="button" class="btn ghost small" data-action="delete-set" data-set-id="${set.id}">Elimina</button>
                  </td>
                </tr>`
              )
              .join("");
            return `
              <div class="session-exercise" data-exercise-id="${exercise.id}">
                <h5>${exercise.name}</h5>
                ${suggestion}
                ${metaInfo}
                ${videoLink ? `<p>${videoLink}</p>` : ""}
                <table>
                  <thead><tr><th>#</th><th>Peso</th><th>Rip.</th><th>Durata</th><th></th></tr></thead>
                  <tbody>${rows || "<tr><td colspan='5' class='muted'>Nessuna serie</td></tr>"}</tbody>
                </table>
                <form class="set-form">
                  <input type="hidden" name="exercise_id" value="${exercise.id}">
                  <input type="number" name="weight" step="0.5" placeholder="Peso (kg)">
                  <input type="number" name="repetitions" min="1" placeholder="Ripetizioni">
                  <input type="number" name="duration_seconds" min="10" placeholder="Durata (s)">
                  <button class="btn small" type="submit">Salva serie</button>
                </form>
              </div>`;
          })
          .join("");
        return `
          <article class="session-card" data-session-id="${session.id}">
            <div class="session-card-header">
              <h4>${session.title}</h4>
              <p class="muted">Ultimo aggiornamento: ${new Date(
                session.last_active_at
              ).toLocaleString()}</p>
            </div>
            <div class="actions">
              <a class="btn ghost small" href="/sessions/${session.id}">Apri</a>
              <button class="btn ghost small" data-action="resume">Riprendi</button>
              <button class="btn primary small" data-action="complete">Completa</button>
            </div>
            ${exercisesHtml}
          </article>
        `;
      })
      .join("");
  }

  function initCharts() {
    const weightCtx = document.getElementById("body-weight-chart");
    const prCtx = document.getElementById("pr-chart");
    const volumeCtx = document.getElementById("volume-chart");
    if (weightCtx) {
      const labels = (state.stats.body_weight || []).map((item) => item.date);
      const values = (state.stats.body_weight || []).map((item) => item.weight);
      charts.body = new Chart(weightCtx, {
        type: "line",
        data: {
          labels,
          datasets: [
            {
              data: values,
              borderColor: "#2563eb",
              tension: 0.4,
              fill: true,
              backgroundColor: "rgba(37, 99, 235, 0.15)",
            },
          ],
        },
        options: { plugins: { legend: { display: false } } },
      });
    }
    if (prCtx) {
      const labels = (state.stats.prs || []).map((item) => item.exercise);
      const values = (state.stats.prs || []).map((item) => item.max_weight);
      charts.prs = new Chart(prCtx, {
        type: "bar",
        data: {
          labels,
          datasets: [
            {
              label: "Record (kg)",
              data: values,
              backgroundColor: "rgba(16, 185, 129, 0.8)",
            },
          ],
        },
        options: { indexAxis: "y" },
      });
    }
    if (volumeCtx) {
      const labels = (state.stats.volume || []).map((item) => item.date);
      const values = (state.stats.volume || []).map((item) => item.volume);
      charts.volume = new Chart(volumeCtx, {
        type: "line",
        data: {
          labels,
          datasets: [
            {
              label: "Volume (kg)",
              data: values,
              borderColor: "#f97316",
              tension: 0.4,
              fill: false,
            },
          ],
        },
      });
    }
  }

  function appendSession(session) {
    const existingIndex = state.sessions.findIndex((s) => s.id === session.id);
    if (session.status === "completed") {
      if (existingIndex >= 0) {
        state.sessions.splice(existingIndex, 1);
      }
    } else if (existingIndex >= 0) {
      state.sessions[existingIndex] = session;
    } else {
      state.sessions.unshift(session);
    }
    renderSessions();
  }

  startSessionForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const select = startSessionForm.querySelector("select");
    if (!select.value) return;
    try {
      const session = await appApi.request("/api/sessions", {
        method: "POST",
        body: JSON.stringify({ training_day_id: Number(select.value) }),
      });
      window.location.href = `/sessions/${session.id}`;
    } catch (error) {
      alert(error.message);
    }
  });

  sessionListEl?.addEventListener("click", async (event) => {
    const target = event.target;
    const card = target.closest(".session-card");
    if (!card) return;
    const sessionId = Number(card.dataset.sessionId);
    if (target.matches("[data-action='resume']")) {
      const session = await appApi.request(`/api/sessions/${sessionId}/resume`, {
        method: "POST",
      });
      appendSession(session);
    }
    if (target.matches("[data-action='complete']")) {
      const session = await appApi.request(`/api/sessions/${sessionId}/complete`, {
        method: "POST",
      });
      appendSession(session);
    }
    if (target.matches("[data-action='delete-set']")) {
      const setId = target.dataset.setId;
      try {
        await appApi.request(`/api/sets/${setId}`, { method: "DELETE" });
        const session = await appApi.request(`/api/sessions/${sessionId}/resume`, {
          method: "POST",
        });
        appendSession(session);
      } catch (error) {
        alert(error.message);
      }
    }
  });

  sessionListEl?.addEventListener("submit", async (event) => {
    const form = event.target;
    if (!form.classList.contains("set-form")) return;
    event.preventDefault();
    const exerciseId = Number(form.querySelector('input[name="exercise_id"]').value);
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
      const sessionCard = form.closest(".session-card");
      const session = await appApi.request(
        `/api/sessions/${sessionCard.dataset.sessionId}/resume`,
        { method: "POST" }
      );
      appendSession(session);
      form.reset();
    } catch (error) {
      alert(error.message);
    }
  });

  weightForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const value = Number(weightForm.querySelector('input[name="weight"]').value);
    try {
      await appApi.request("/api/weight", {
        method: "POST",
        body: JSON.stringify({ weight: value }),
      });
      state.stats.body_weight = state.stats.body_weight || [];
      state.stats.body_weight.push({
        date: new Date().toISOString().slice(0, 10),
        weight: value,
      });
      if (charts.body) {
        charts.body.data.labels.push(new Date().toISOString().slice(0, 10));
        charts.body.data.datasets[0].data.push(value);
        charts.body.update();
      }
      weightForm.reset();
    } catch (error) {
      alert(error.message);
    }
  });

  refreshPlans();
  renderSessions();
  initCharts();
})();
