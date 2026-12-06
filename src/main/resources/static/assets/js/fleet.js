/* ============================================================
   SmartBin — fleet and crew management
   ============================================================ */
(function () {
  SB.mountShell({
    title: "Fleet & crew",
    subtitle: "Vehicles, drivers, shifts and assignments",
  });

  const state = { vehicles: [], workers: [] };

  const STATUS_CLASS = {
    AVAILABLE: "",
    ON_ROUTE: "route",
    MAINTENANCE: "maint",
    OFFLINE: "offline",
  };

  function vehicleCard(vehicle) {
    const cls = STATUS_CLASS[vehicle.status] || "";
    const fuelLow = vehicle.fuelPercent < 30;
    return (
      '<article class="vehicle-card">' +
      '<div class="vc-head"><span class="vc-icon">' + SB.icon("truck") + "</span>" +
      "<div><div class=\"vc-title\">" + SB.esc(vehicle.label) + '</div><div class="vc-sub">' +
      SB.esc(vehicle.registration) + " · " + SB.esc(vehicle.driverName) + "</div></div>" +
      '<span class="vc-status ' + cls + '">' + vehicle.status.toLowerCase().replace("_", " ") + "</span></div>" +
      '<div class="vc-metrics">' +
      '<div class="vc-metric"><span>Capacity</span><strong>' + SB.fmt.int(vehicle.capacityLiters) + " L</strong></div>" +
      '<div class="vc-metric"><span>Active tasks</span><strong>' + vehicle.activeTasks + "</strong></div>" +
      '<div class="vc-metric"><span>Odometer</span><strong>' + SB.fmt.int(vehicle.odometerKm) + " km</strong></div>" +
      '<div class="vc-metric"><span>Last service</span><strong>' + SB.fmt.timeAgo(vehicle.lastServiceAt) + "</strong></div>" +
      "</div>" +
      '<div><div style="display:flex;justify-content:space-between;font-size:10.5px;color:#68796f;margin-bottom:5px">' +
      "<span>Fuel</span><span>" + vehicle.fuelPercent + "%</span></div>" +
      '<div class="meter"><span class="' + (fuelLow ? "low" : "") + '" style="width:' + vehicle.fuelPercent + '%"></span></div></div>' +
      '<div class="vc-foot">' + SB.icon("pin") + "<span>" + SB.esc(vehicle.depotName) + "</span></div>" +
      '<div style="display:flex;gap:6px;align-items:center">' +
      '<select class="select" data-vehicle-status="' + vehicle.id + '" style="height:32px;font-size:11.5px;flex:1">' +
      ["AVAILABLE", "ON_ROUTE", "MAINTENANCE", "OFFLINE"]
        .map(
          (s) =>
            '<option value="' + s + '"' + (s === vehicle.status ? " selected" : "") + ">" +
            s.toLowerCase().replace("_", " ") + "</option>"
        )
        .join("") +
      "</select>" +
      '<a class="link-btn" href="/map">Map</a></div>' +
      "</article>"
    );
  }

  function crewCard(worker) {
    const cls = worker.status === "ON_ROUTE" ? "route" : worker.status === "OFF_DUTY" ? "off" : "";
    return (
      '<article class="crew-card">' +
      '<span class="crew-avatar">' + SB.esc(SB.fmt.initials(worker.fullName)) + "</span>" +
      '<div class="crew-body"><div class="crew-name">' + SB.esc(worker.fullName) + "</div>" +
      '<div class="crew-meta">' + SB.esc(worker.role) + " · " + SB.esc(worker.zone || "All zones") +
      " · " + worker.shift.toLowerCase() + " shift</div>" +
      '<div class="crew-meta">' + worker.tasksCompleted + " collections · ★ " + worker.rating + "</div></div>" +
      '<div style="display:flex;flex-direction:column;gap:6px;align-items:flex-end">' +
      '<span class="crew-status ' + cls + '">' + worker.status.toLowerCase().replace("_", " ") + "</span>" +
      '<select class="select" data-worker-vehicle="' + worker.id + '" style="height:28px;font-size:10.5px;min-width:0;max-width:130px">' +
      '<option value="">No vehicle</option>' +
      state.vehicles
        .map(
          (v) =>
            '<option value="' + v.id + '"' + (v.id === worker.vehicleId ? " selected" : "") + ">" + SB.esc(v.label) + "</option>"
        )
        .join("") +
      "</select>" +
      '<select class="select" data-worker-status="' + worker.id + '" style="height:28px;font-size:10.5px;min-width:0;max-width:130px">' +
      ["ON_DUTY", "ON_ROUTE", "OFF_DUTY"]
        .map(
          (s) =>
            '<option value="' + s + '"' + (s === worker.status ? " selected" : "") + ">" +
            s.toLowerCase().replace("_", " ") + "</option>"
        )
        .join("") +
      "</select></div></article>"
    );
  }

  function render() {
    document.getElementById("vehicleGrid").innerHTML = state.vehicles.map(vehicleCard).join("");
    document.getElementById("crewGrid").innerHTML = state.workers.map(crewCard).join("");

    const active = state.vehicles.filter((v) => v.status === "ON_ROUTE" || v.status === "AVAILABLE").length;
    document.getElementById("fleetSummary").innerHTML =
      '<span class="dot"></span><span>' + active + " of " + state.vehicles.length + " operational</span>";
    const onDuty = state.workers.filter((w) => w.status !== "OFF_DUTY").length;
    document.getElementById("crewSummary").textContent = onDuty + " of " + state.workers.length + " crew on duty";

    document.querySelectorAll("[data-vehicle-status]").forEach((select) => {
      select.addEventListener("change", async (e) => {
        const id = Number(select.getAttribute("data-vehicle-status"));
        try {
          await SB.api.patch("/api/vehicles/" + id + "/status", { status: e.target.value });
          SB.toast("Vehicle updated", "Status set to " + e.target.value.toLowerCase().replace("_", " ") + ".");
          load();
        } catch (err) {
          SB.toast("Could not update vehicle", err.message, "error");
        }
      });
    });

    document.querySelectorAll("[data-worker-status]").forEach((select) => {
      select.addEventListener("change", async (e) => {
        const id = Number(select.getAttribute("data-worker-status"));
        try {
          await SB.api.patch("/api/workers/" + id + "/status", { status: e.target.value });
          SB.toast("Crew updated", "Status set to " + e.target.value.toLowerCase().replace("_", " ") + ".");
          load();
        } catch (err) {
          SB.toast("Could not update crew", err.message, "error");
        }
      });
    });

    document.querySelectorAll("[data-worker-vehicle]").forEach((select) => {
      select.addEventListener("change", async (e) => {
        const id = Number(select.getAttribute("data-worker-vehicle"));
        try {
          await SB.api.patch("/api/workers/" + id + "/vehicle", {
            vehicleId: e.target.value ? Number(e.target.value) : null,
          });
          SB.toast("Assignment saved", "Vehicle assignment updated.");
          load();
        } catch (err) {
          SB.toast("Could not assign vehicle", err.message, "error");
        }
      });
    });
  }

  async function load() {
    try {
      const [vehicles, workers] = await Promise.all([
        SB.api.get("/api/vehicles"),
        SB.api.get("/api/workers"),
      ]);
      state.vehicles = vehicles;
      state.workers = workers;
      render();
    } catch (e) {
      SB.toast("Could not load fleet", e.message, "error");
    }
  }

  document.getElementById("refreshBtn").addEventListener("click", () => {
    load();
    SB.toast("Fleet refreshed", "Vehicle and crew data reloaded.");
  });

  load();
  setInterval(load, 45000);
})();
