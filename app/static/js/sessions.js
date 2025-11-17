/* global appApi */
(function () {
  const tableEl = document.getElementById("session-history");
  const filterSelect = document.getElementById("session-filter");
  const detailEl = document.getElementById("session-detail");
  const form = document.getElementById("session-edit-form");

  if (!tableEl || !form) return;

  let sessions = [];
  let filtered = [];
  let selectedId = null;

  async function loadSessions() {
    sessions = await appApi.request("/api/sessions/history");
    applyFilter();
  }

  function applyFilter() {
    const value = filterSelect.value;
    filtered =
      value === "all" ? sessions : sessions.filter((session) => session.status === value);
    renderTable();
    if (selectedId) {
      const selected = sessions.find((session) => session.id === selectedId);
      if (selected) {
        renderDetail(selected);
      } else {
        resetDetail();
      }
    }
  }

  function renderTable() {
    if (!filtered.length) {
      tableEl.innerHTML = `<p class="muted">Nessuna sessione trovata.</p>`;
      return;
    }
    const rows = filtered
      .map((session) => {
        const started = new Date(session.started_at || session.last_active_at);
        const finished = session.finished_at ? new Date(session.finished_at) : null;
        return `
          <tr data-id="${session.id}">
            <td>${session.title}</td>
            <td><span class="status-pill ${session.status}">${translateStatus(
          session.status
        )}</span></td>
            <td>${started.toLocaleString()}</td>
            <td>${finished ? finished.toLocaleString() : "-"}</td>
            <td class="table-actions">
              <button class="btn ghost small" data-action="view">Apri</button>
            </td>
          </tr>
        `;
      })
      .join("");
    tableEl.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Titolo</th>
            <th>Stato</th>
            <th>Inizio</th>
            <th>Fine</th>
            <th></th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  function translateStatus(status) {
    switch (status) {
      case "completed":
        return "Completata";
      case "in_progress":
        return "In corso";
      case "draft":
      default:
        return "Bozza";
    }
  }

  function renderDetail(session) {
    selectedId = session.id;
    const exercises = session.exercises
      .map((exercise) => {
        const meta = exercise.metadata || {};
        const sets = exercise.sets
          .map(
            (set) =>
              `<li>Serie ${set.set_index}: ${set.weight ?? "-"} kg · ${
                set.repetitions ?? "-"
              } rip · ${set.duration_seconds ?? "-"} s</li>`
          )
          .join("");
        return `
          <div class="session-exercise">
            <h4>${exercise.name}</h4>
            ${
              meta.primary_muscle
                ? `<p class="muted">Muscolo target: ${meta.primary_muscle}</p>`
                : ""
            }
            ${
              meta.video_url
                ? `<p><a href="${meta.video_url}" target="_blank" rel="noopener">Video</a></p>`
                : ""
            }
            <ul>${sets || "<li class='muted'>Nessuna serie</li>"}</ul>
          </div>
        `;
      })
      .join("");
    detailEl.classList.remove("muted");
    detailEl.innerHTML = `
      <p><strong>Titolo:</strong> ${session.title}</p>
      <p><strong>Note:</strong> ${session.notes || "-"}</p>
      <p><strong>Stato:</strong> ${translateStatus(session.status)}</p>
      <div>${exercises || "<p class='muted'>Nessun esercizio registrato</p>"}</div>
    `;
    form.querySelector('input[name="session_id"]').value = session.id;
    form.querySelector('input[name="title"]').value = session.title || "";
    form.querySelector('textarea[name="notes"]').value = session.notes || "";
  }

  function resetDetail() {
    selectedId = null;
    form.reset();
    detailEl.classList.add("muted");
    detailEl.innerHTML = "Seleziona una sessione dalla tabella per visualizzarne i set.";
  }

  tableEl.addEventListener("click", async (event) => {
    const btn = event.target.closest("button[data-action='view']");
    if (!btn) return;
    const row = btn.closest("tr");
    const sessionId = Number(row.dataset.id);
    const session = sessions.find((item) => item.id === sessionId);
    if (session) {
      renderDetail(session);
    }
  });

  filterSelect.addEventListener("change", applyFilter);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const sessionId = form.querySelector('input[name="session_id"]').value;
    if (!sessionId) return;
    const payload = {
      title: form.querySelector('input[name="title"]').value,
      notes: form.querySelector('textarea[name="notes"]').value,
    };
    await appApi.request(`/api/sessions/${sessionId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    await loadSessions();
  });

  form.addEventListener("click", async (event) => {
    const actionBtn = event.target.closest("button[data-action]");
    if (!actionBtn) return;
    const sessionId = form.querySelector('input[name="session_id"]').value;
    if (!sessionId) {
      alert("Seleziona prima una sessione.");
      return;
    }
    if (actionBtn.dataset.action === "resume") {
      await appApi.request(`/api/sessions/${sessionId}/resume`, { method: "POST" });
    } else if (actionBtn.dataset.action === "complete") {
      await appApi.request(`/api/sessions/${sessionId}/complete`, { method: "POST" });
    } else if (actionBtn.dataset.action === "delete") {
      const confirmed = confirm("Eliminare questa sessione? L'operazione non è reversibile.");
      if (!confirmed) return;
      await appApi.request(`/api/sessions/${sessionId}`, { method: "DELETE" });
      resetDetail();
    }
    await loadSessions();
  });

  loadSessions();
})();
