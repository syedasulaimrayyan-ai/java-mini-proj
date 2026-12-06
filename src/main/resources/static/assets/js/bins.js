/* ============================================================
   SmartBin — dustbin inventory
   ============================================================ */
(function () {
  SB.mountShell({
    title: "Dustbins",
    subtitle: "Full inventory with live fill telemetry",
  });

  document.getElementById("binSearchIcon").innerHTML = SB.icon("search");

  const state = {
    bins: [],
    filters: { q: "", status: "ALL", zone: "ALL", sort: "" },
  };

  const els = {
    body: document.getElementById("binTableBody"),
    count: document.getElementById("binCount"),
    search: document.getElementById("binSearch"),
    status: document.getElementById("statusFilter"),
    zone: document.getElementById("zoneFilter"),
    sort: document.getElementById("sortFilter"),
  };

  function rowTemplate(bin) {
    const meta = SB.statusMeta(bin.status);
    const tone = bin.fillLevel >= 85 ? "crit" : bin.fillLevel >= 65 ? "warn" : "";
    return (
      "<tr>" +
      '<td><div class="cell-strong">' + SB.esc(bin.code) + '</div><div class="cell-muted">' + SB.esc(bin.name) + "</div></td>" +
      '<td class="cell-muted">' + SB.esc(bin.zone || "—") + "</td>" +
      '<td><span class="fill-pill"><span class="fill-track"><span class="fill-bar ' + tone +
      '" style="width:' + Math.min(100, bin.fillLevel) + '%"></span></span><b>' + Math.round(bin.fillLevel) + "%</b></span></td>" +
      '<td><span class="chip chip--' + meta.tone + '"><span class="dot"></span>' + meta.label + "</span></td>" +
      '<td class="cell-muted">' + bin.capacityLiters + " L</td>" +
      '<td class="cell-muted">+' + bin.fillRatePerHour + " %/h</td>" +
      '<td class="cell-muted">' + SB.fmt.hours(bin.hoursToFull) + "</td>" +
      '<td class="cell-muted">' + SB.fmt.timeAgo(bin.lastEmptiedAt) + "</td>" +
      '<td><div class="row-actions">' +
      '<a class="link-btn" href="/map?bin=' + bin.id + '">Map</a>' +
      '<button class="link-btn" data-empty="' + bin.id + '">Empty</button>' +
      "</div></td></tr>"
    );
  }

  function render() {
    if (!state.bins.length) {
      els.body.innerHTML = '<tr><td colspan="9">' + SB.emptyState("No dustbins found", "Adjust filters or clear the search.") + "</td></tr>";
      els.count.textContent = "0 bins";
      return;
    }
    els.body.innerHTML = state.bins.map(rowTemplate).join("");
    els.count.textContent = state.bins.length + " bins";
    els.body.querySelectorAll("[data-empty]").forEach((btn) => {
      btn.addEventListener("click", () => emptyBin(Number(btn.getAttribute("data-empty")), btn));
    });
  }

  async function load() {
    const params = new URLSearchParams();
    if (state.filters.status !== "ALL") params.set("status", state.filters.status);
    if (state.filters.zone !== "ALL") params.set("zone", state.filters.zone);
    if (state.filters.q) params.set("q", state.filters.q);
    if (state.filters.sort) params.set("sort", state.filters.sort);

    try {
      state.bins = await SB.api.get("/api/bins" + (params.toString() ? "?" + params.toString() : ""));
      render();
    } catch (e) {
      SB.toast("Could not load dustbins", e.message, "error");
    }
  }

  async function emptyBin(id, btn) {
    btn.disabled = true;
    try {
      const bin = await SB.api.post("/api/bins/" + id + "/empty", {});
      SB.toast("Dustbin emptied", bin.code + " reset to " + Math.round(bin.fillLevel) + "% fill.");
      await load();
    } catch (e) {
      btn.disabled = false;
      SB.toast("Could not empty bin", e.message, "error");
    }
  }

  /* filters */
  els.search.addEventListener(
    "input",
    SB.debounce((e) => {
      state.filters.q = e.target.value.trim();
      load();
    }, 220)
  );
  els.status.addEventListener("change", (e) => {
    state.filters.status = e.target.value;
    load();
  });
  els.zone.addEventListener("change", (e) => {
    state.filters.zone = e.target.value;
    load();
  });
  els.sort.addEventListener("change", (e) => {
    state.filters.sort = e.target.value;
    load();
  });

  /* zones */
  async function loadZones() {
    try {
      const zones = await SB.api.get("/api/bins/zones");
      els.zone.innerHTML =
        '<option value="ALL">All zones</option>' +
        zones.map((z) => '<option value="' + SB.esc(z) + '">' + SB.esc(z) + "</option>").join("");
    } catch (e) {
      /* silent */
    }
  }

  /* CSV export */
  document.getElementById("exportBtn").addEventListener("click", () => {
    if (!state.bins.length) {
      SB.toast("Nothing to export", "No dustbins match the current filters.");
      return;
    }
    const header = ["Code", "Name", "Zone", "Address", "Latitude", "Longitude", "Fill %", "Capacity (L)", "Status", "Waste type", "Fill rate %/h", "Predicted full"];
    const rows = state.bins.map((b) => [
      b.code, b.name, b.zone, b.address, b.latitude, b.longitude, b.fillLevel,
      b.capacityLiters, b.status, b.wasteType, b.fillRatePerHour, b.predictedFullAt || "",
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((cell) => '"' + String(cell === null || cell === undefined ? "" : cell).replace(/"/g, '""') + '"').join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "smartbin-dustbins.csv";
    link.click();
    URL.revokeObjectURL(link.href);
    SB.toast("Export ready", state.bins.length + " dustbins written to CSV.");
  });

  loadZones();
  load();
  setInterval(load, 30000);
})();
