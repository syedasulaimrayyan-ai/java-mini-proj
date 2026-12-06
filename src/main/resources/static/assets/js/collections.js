/* ============================================================
   SmartBin — collection dispatch board
   ============================================================ */
(function () {
  SB.mountShell({
    title: "Collections",
    subtitle: "Assign, run and close every pickup",
  });

  const state = { tasks: [], bins: [], vehicles: [], workers: [] };

  const COLUMNS = [
    { key: "PENDING", label: "Pending", empty: "Nothing waiting for a vehicle." },
    { key: "ASSIGNED", label: "Assigned", empty: "Assigned runs appear here." },
    { key: "IN_PROGRESS", label: "In progress", empty: "No crew is on the road right now." },
    { key: "COMPLETED", label: "Completed", empty: "Completed pickups appear here." },
  ];

  /* ---------------- modal ---------------- */
  const modal = document.getElementById("modal");
  const modalTitle = document.getElementById("modalTitle");
  const modalBody = document.getElementById("modalBody");
  const modalFoot = document.getElementById("modalFoot");

  function closeModal() {
    modal.hidden = true;
    modalBody.innerHTML = "";
    modalFoot.innerHTML = "";
  }

  function openModal(title, bodyHtml, actions) {
    modalTitle.textContent = title;
    modalBody.innerHTML = bodyHtml;
    modalFoot.innerHTML = "";
    actions.forEach((action) => {
      const btn = document.createElement("button");
      btn.className = "btn btn-sm " + (action.variant || "btn-ghost");
      btn.textContent = action.label;
      btn.addEventListener("click", () => action.onClick(btn));
      modalFoot.appendChild(btn);
    });
    modal.hidden = false;
  }

  document.getElementById("modalClose").addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modal.hidden) closeModal();
  });

  /* ---------------- helpers ---------------- */
  function statusBadge(status) {
    const map = {
      PENDING: "pending",
      ASSIGNED: "assigned",
      IN_PROGRESS: "progress",
      COMPLETED: "completed",
      CANCELLED: "cancelled",
    };
    return '<span class="badge badge--' + map[status] + '">' + status.replace("_", " ").toLowerCase() + "</span>";
  }

  function vehicleOptions(selected) {
    return (
      '<option value="">Unassigned</option>' +
      state.vehicles
        .map(
          (v) =>
            '<option value="' + v.id + '"' + (v.id === selected ? " selected" : "") + ">" +
            SB.esc(v.label) + " · " + SB.esc(v.registration) + " (" + v.status.toLowerCase().replace("_", " ") + ")</option>"
        )
        .join("")
    );
  }

  function workerOptions(selected) {
    return (
      '<option value="">Unassigned</option>' +
      state.workers
        .map(
          (w) =>
            '<option value="' + w.id + '"' + (w.id === selected ? " selected" : "") + ">" +
            SB.esc(w.fullName) + " · " + SB.esc(w.role) + "</option>"
        )
        .join("")
    );
  }

  function taskCard(task) {
    const meta = SB.statusMeta(task.fillLevel >= 85 ? "CRITICAL" : task.fillLevel >= 65 ? "NEARLY_FULL" : "NORMAL");
    const actions = [];

    if (task.status === "PENDING") {
      actions.push('<button class="link-btn" data-assign="' + task.id + '">Assign</button>');
      actions.push('<button class="link-btn link-btn--danger" data-cancel="' + task.id + '">Cancel</button>');
    } else if (task.status === "ASSIGNED") {
      actions.push('<button class="link-btn" data-start="' + task.id + '">Start run</button>');
      actions.push('<button class="link-btn" data-assign="' + task.id + '">Reassign</button>');
    } else if (task.status === "IN_PROGRESS") {
      actions.push('<button class="link-btn" data-complete="' + task.id + '">Complete</button>');
      actions.push('<button class="link-btn link-btn--danger" data-cancel="' + task.id + '">Cancel</button>');
    } else {
      actions.push('<a class="link-btn" href="/map?bin=' + task.binId + '">View bin</a>');
    }

    return (
      '<article class="task-card">' +
      '<div class="task-top"><span class="task-code">' + SB.esc(task.binCode) + "</span>" +
      '<span class="task-priority">P' + task.priority + " · " + Math.round(task.fillLevel) + "%</span></div>" +
      '<div class="task-name">' + SB.esc(task.binName) + "</div>" +
      '<div class="task-meta">' +
      "<span>" + SB.esc(task.zone || "—") + "</span>" +
      (task.distanceKm ? "<span>" + SB.fmt.distance(task.distanceKm) + "</span>" : "") +
      (task.etaMinutes ? "<span>ETA " + task.etaMinutes + " min</span>" : "") +
      (task.vehicleLabel ? "<span>" + SB.esc(task.vehicleLabel) + "</span>" : "") +
      (task.workerName ? "<span>" + SB.esc(task.workerName) + "</span>" : "") +
      (task.status === "COMPLETED" ? "<span>" + SB.fmt.timeAgo(task.completedAt) + "</span>" : "") +
      (task.status === "COMPLETED" ? "<span>" + SB.fmt.kg(task.wasteKg) + "</span>" : "") +
      "</div>" +
      "<div>" + statusBadge(task.status) + " " +
      '<span style="font-size:10.5px;color:' + meta.color + ';margin-left:6px">' + meta.label + "</span></div>" +
      '<div class="task-actions">' + actions.join("") + "</div>" +
      "</article>"
    );
  }

  function render() {
    const board = document.getElementById("board");
    board.innerHTML = COLUMNS.map((col) => {
      let tasks = state.tasks.filter((t) => t.status === col.key);
      if (col.key === "COMPLETED") {
        tasks = tasks
          .slice()
          .sort((a, b) => new Date(b.completedAt || b.createdAt) - new Date(a.completedAt || a.createdAt))
          .slice(0, 10);
      } else {
        tasks = tasks.sort((a, b) => a.priority - b.priority || new Date(a.createdAt) - new Date(b.createdAt));
      }

      return (
        '<div class="board-col"><div class="board-head"><h4>' + col.label + "</h4><span>" + tasks.length + "</span></div>" +
        (tasks.length ? tasks.map(taskCard).join("") : SB.emptyState(col.label, col.empty)) +
        "</div>"
      );
    }).join("");

    board.querySelectorAll("[data-assign]").forEach((b) =>
      b.addEventListener("click", () => assignModal(Number(b.getAttribute("data-assign"))))
    );
    board.querySelectorAll("[data-start]").forEach((b) =>
      b.addEventListener("click", () => startTask(Number(b.getAttribute("data-start")), b))
    );
    board.querySelectorAll("[data-complete]").forEach((b) =>
      b.addEventListener("click", () => completeModal(Number(b.getAttribute("data-complete"))))
    );
    board.querySelectorAll("[data-cancel]").forEach((b) =>
      b.addEventListener("click", () => cancelTask(Number(b.getAttribute("data-cancel")), b))
    );
  }

  function renderKpis() {
    const count = (status) => state.tasks.filter((t) => t.status === status).length;
    const today = new Date().toDateString();
    const completedToday = state.tasks.filter(
      (t) => t.status === "COMPLETED" && t.completedAt && new Date(t.completedAt).toDateString() === today
    ).length;
    const cards = [
      { label: "Pending", value: count("PENDING"), icon: "clock", tone: "warn", foot: "awaiting assignment" },
      { label: "Assigned", value: count("ASSIGNED"), icon: "truck", tone: "cool", foot: "vehicles scheduled" },
      { label: "In progress", value: count("IN_PROGRESS"), icon: "route", tone: "", foot: "crews on the road" },
      { label: "Completed today", value: completedToday, icon: "check", tone: "", foot: "closed pickups" },
    ];
    document.getElementById("collectionKpis").innerHTML = cards
      .map(
        (c) =>
          '<article class="kpi"><div class="kpi-top"><span class="kpi-label">' + c.label + "</span>" +
          '<span class="kpi-icon ' + c.tone + '">' + SB.icon(c.icon) + "</span></div>" +
          '<div class="kpi-value">' + c.value + "</div>" +
          '<div class="kpi-foot">' + c.foot + "</div></article>"
      )
      .join("");
  }

  /* ---------------- actions ---------------- */
  async function load() {
    try {
      const [tasks, vehicles, workers, bins] = await Promise.all([
        SB.api.get("/api/collections"),
        SB.api.get("/api/vehicles"),
        SB.api.get("/api/workers"),
        SB.api.get("/api/bins?sort=fill_desc"),
      ]);
      state.tasks = tasks;
      state.vehicles = vehicles;
      state.workers = workers;
      state.bins = bins;
      render();
      renderKpis();
    } catch (e) {
      SB.toast("Could not load collections", e.message, "error");
    }
  }

  function assignModal(taskId) {
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) return;
    openModal(
      "Assign " + task.binCode,
      '<div class="field"><label>Vehicle</label><select class="select" id="assignVehicle">' +
        vehicleOptions(task.vehicleId) + "</select></div>" +
        '<div class="field"><label>Worker</label><select class="select" id="assignWorker">' +
        workerOptions(task.workerId) + "</select></div>" +
        '<p style="font-size:11.5px;color:#84a08f;margin-top:12px">Distance and ETA are recalculated from the vehicle\'s current position.</p>',
      [
        { label: "Cancel", onClick: closeModal },
        {
          label: "Save assignment",
          variant: "btn-primary",
          onClick: async (btn) => {
            btn.disabled = true;
            try {
              const vehicleId = document.getElementById("assignVehicle").value || null;
              const workerId = document.getElementById("assignWorker").value || null;
              const updated = await SB.api.post("/api/collections/" + taskId + "/assign", {
                vehicleId: vehicleId ? Number(vehicleId) : null,
                workerId: workerId ? Number(workerId) : null,
              });
              closeModal();
              SB.toast("Crew assigned", updated.binCode + " · " + (updated.vehicleLabel || "vehicle pending") +
                (updated.etaMinutes ? " · ETA " + updated.etaMinutes + " min" : ""));
              load();
            } catch (e) {
              btn.disabled = false;
              SB.toast("Assignment failed", e.message, "error");
            }
          },
        },
      ]
    );
  }

  async function startTask(taskId, btn) {
    btn.disabled = true;
    try {
      const task = await SB.api.post("/api/collections/" + taskId + "/start");
      SB.toast("Run started", task.binCode + " is now in progress.");
      load();
    } catch (e) {
      btn.disabled = false;
      SB.toast("Could not start", e.message, "error");
    }
  }

  function completeModal(taskId) {
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) return;
    const suggested = Math.max(2, Math.round((task.fillLevel / 100) * 120 * 0.3));
    openModal(
      "Complete " + task.binCode,
      '<div class="field"><label>Waste collected (kg)</label>' +
        '<input class="input" id="completeKg" type="number" min="1" step="0.5" value="' + suggested + '" /></div>' +
        '<p style="font-size:11.5px;color:#84a08f;margin-top:10px">Completing resets the bin fill level, resolves its alerts and closes the task.</p>',
      [
        { label: "Cancel", onClick: closeModal },
        {
          label: "Mark completed",
          variant: "btn-primary",
          onClick: async (btn) => {
            btn.disabled = true;
            try {
              const kg = Number(document.getElementById("completeKg").value) || null;
              const done = await SB.api.post("/api/collections/" + taskId + "/complete", { wasteKg: kg });
              closeModal();
              SB.toast("Collection completed", done.binCode + " · " + SB.fmt.kg(done.wasteKg) + " collected.");
              load();
            } catch (e) {
              btn.disabled = false;
              SB.toast("Could not complete", e.message, "error");
            }
          },
        },
      ]
    );
  }

  async function cancelTask(taskId, btn) {
    btn.disabled = true;
    try {
      await SB.api.post("/api/collections/" + taskId + "/cancel");
      SB.toast("Collection cancelled", "The vehicle has been released.");
      load();
    } catch (e) {
      btn.disabled = false;
      SB.toast("Could not cancel", e.message, "error");
    }
  }

  function newTaskModal() {
    const urgent = state.bins.filter((b) => b.fillLevel >= 55 || b.status === "CRITICAL");
    const candidates = urgent.length ? urgent : state.bins;
    openModal(
      "New collection",
      '<div class="field"><label>Dustbin</label><select class="select" id="newBin">' +
        candidates
          .map(
            (b) =>
              '<option value="' + b.id + '">' + SB.esc(b.code) + " · " + SB.esc(b.name) + " (" + Math.round(b.fillLevel) + "%)</option>"
          )
          .join("") +
        "</select></div>" +
        '<div class="field"><label>Vehicle (optional)</label><select class="select" id="newVehicle">' +
        vehicleOptions(null) + "</select></div>" +
        '<div class="field"><label>Worker (optional)</label><select class="select" id="newWorker">' +
        workerOptions(null) + "</select></div>",
      [
        { label: "Cancel", onClick: closeModal },
        {
          label: "Create task",
          variant: "btn-primary",
          onClick: async (btn) => {
            btn.disabled = true;
            try {
              const binId = Number(document.getElementById("newBin").value);
              const vehicleId = document.getElementById("newVehicle").value;
              const workerId = document.getElementById("newWorker").value;
              const task = await SB.api.post("/api/collections", {
                binId,
                vehicleId: vehicleId ? Number(vehicleId) : null,
                workerId: workerId ? Number(workerId) : null,
              });
              closeModal();
              SB.toast("Collection created", task.binCode + " queued with priority P" + task.priority + ".");
              load();
            } catch (e) {
              btn.disabled = false;
              SB.toast("Could not create task", e.message, "error");
            }
          },
        },
      ]
    );
  }

  document.getElementById("newTaskBtn").addEventListener("click", newTaskModal);
  document.getElementById("refreshBtn").addEventListener("click", () => {
    load();
    SB.toast("Board refreshed", "Collection tasks reloaded.");
  });

  load();
  setInterval(load, 30000);
})();
