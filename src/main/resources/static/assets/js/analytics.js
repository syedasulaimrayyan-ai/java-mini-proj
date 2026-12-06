/* ============================================================
   SmartBin — historical analytics
   ============================================================ */
(function () {
  SB.mountShell({
    title: "Analytics",
    subtitle: "Reports, trends and collection performance",
  });
  SB.chartTheme();

  const state = { days: 30, data: null, charts: {} };

  function statLines(data) {
    const rows = [
      ["Total waste collected", SB.fmt.kg(data.totalWasteKg)],
      ["Collections completed", SB.fmt.int(data.totalCollections)],
      ["Average per collection", SB.fmt.num(data.avgWastePerCollection, 1) + " kg"],
      ["Collection efficiency", SB.fmt.num(data.collectionEfficiency, 1) + "%"],
      ["Average fill at pickup", SB.fmt.num(data.avgFillAtCollection, 1) + "%"],
      ["Average collection time", SB.fmt.num(data.avgCollectionMinutes, 0) + " min"],
      ["Zones covered", String(data.byZone.length)],
    ];
    document.getElementById("statLines").innerHTML = rows
      .map((r) => '<div class="stat-line"><span>' + r[0] + "</span><strong>" + r[1] + "</strong></div>")
      .join("");
    document.getElementById("summaryRange").textContent = "Last " + data.days + " days";
  }

  function alignFillSeries(waste, fill) {
    const byDate = new Map(fill.map((p) => [p.date, p.value]));
    return waste.map((p) => (byDate.has(p.date) ? byDate.get(p.date) : null));
  }

  function buildMainChart(data) {
    const labels = data.dailyWaste.map((p) => p.label);
    const waste = data.dailyWaste.map((p) => p.value);
    const fill = alignFillSeries(data.dailyWaste, data.fillTrend);

    if (state.charts.main) {
      state.charts.main.data.labels = labels;
      state.charts.main.data.datasets[0].data = waste;
      state.charts.main.data.datasets[1].data = fill;
      state.charts.main.update();
      return;
    }

    state.charts.main = new Chart(document.getElementById("mainChart"), {
      data: {
        labels,
        datasets: [
          {
            type: "bar",
            label: "Waste collected (kg)",
            data: waste,
            yAxisID: "y",
            backgroundColor: (context) => {
              const chart = context.chart;
              if (!chart.chartArea) return "rgba(16,185,129,.7)";
              const g = chart.ctx.createLinearGradient(0, chart.chartArea.top, 0, chart.chartArea.bottom);
              g.addColorStop(0, "rgba(16,185,129,.92)");
              g.addColorStop(1, "rgba(16,185,129,.22)");
              return g;
            },
            borderRadius: 5,
            maxBarThickness: 22,
          },
          {
            type: "line",
            label: "Average fill (%)",
            data: fill,
            yAxisID: "y1",
            borderColor: "#4f9cf7",
            backgroundColor: "#4f9cf7",
            borderWidth: 2,
            pointRadius: 0,
            pointHoverRadius: 4,
            tension: 0.35,
            spanGaps: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (item) =>
                item.dataset.yAxisID === "y1"
                  ? " Avg fill " + SB.fmt.num(item.parsed.y, 1) + "%"
                  : " " + SB.fmt.num(item.parsed.y, 1) + " kg",
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 16 } },
          y: {
            beginAtZero: true,
            position: "left",
            grid: { color: "rgba(10,45,32,.06)" },
            border: { display: false },
            ticks: { callback: (v) => v + " kg", maxTicksLimit: 5 },
          },
          y1: {
            beginAtZero: true,
            max: 100,
            position: "right",
            grid: { display: false },
            border: { display: false },
            ticks: { callback: (v) => v + "%", maxTicksLimit: 5 },
          },
        },
      },
    });
  }

  function buildCollectionsChart(data) {
    const labels = data.dailyCollections.map((p) => p.label);
    const values = data.dailyCollections.map((p) => p.value);
    if (state.charts.collections) {
      state.charts.collections.data.labels = labels;
      state.charts.collections.data.datasets[0].data = values;
      state.charts.collections.update("none");
      return;
    }
    state.charts.collections = new Chart(document.getElementById("collectionsChart"), {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: "Collections",
            data: values,
            borderColor: "#10b981",
            borderWidth: 2.2,
            pointRadius: 0,
            pointHoverRadius: 5,
            tension: 0.4,
            fill: true,
            backgroundColor: (context) => SB.gradient(context, "rgba(16,185,129,.26)", "rgba(16,185,129,0)"),
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (i) => " " + i.parsed.y + " collections" } },
        },
        scales: {
          x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 16 } },
          y: {
            beginAtZero: true,
            grid: { color: "rgba(10,45,32,.06)" },
            border: { display: false },
            ticks: { precision: 0, maxTicksLimit: 4 },
          },
        },
      },
    });
  }

  function buildStreamChart(data) {
    const labels = data.byWasteType.map((s) => s.label);
    const values = data.byWasteType.map((s) => s.value);
    const colors = data.byWasteType.map((s) => s.color);
    if (state.charts.stream) {
      state.charts.stream.data.labels = labels;
      state.charts.stream.data.datasets[0].data = values;
      state.charts.stream.data.datasets[0].backgroundColor = colors;
      state.charts.stream.update();
      return;
    }
    state.charts.stream = new Chart(document.getElementById("streamChart"), {
      type: "doughnut",
      data: {
        labels,
        datasets: [
          {
            data: values,
            backgroundColor: colors,
            borderColor: "#fff",
            borderWidth: 3,
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "64%",
        plugins: {
          legend: { position: "bottom", labels: { padding: 12, font: { size: 11 } } },
          tooltip: { callbacks: { label: (i) => " " + i.label + ": " + i.parsed + " collections" } },
        },
      },
    });
  }

  function renderZones(data) {
    const holder = document.getElementById("zoneTable");
    if (!data.byZone.length) {
      holder.innerHTML = '<tr><td colspan="5">' + SB.emptyState("No zone data", "No collections in this window yet.") + "</td></tr>";
      return;
    }
    holder.innerHTML = data.byZone
      .map((zone) => {
        const tone = zone.avgFill >= 80 ? "crit" : zone.avgFill >= 60 ? "warn" : "";
        return (
          "<tr><td class=\"cell-strong\">" + SB.esc(zone.zone) + "</td>" +
          '<td class="cell-muted">' + zone.bins + "</td>" +
          '<td><span class="fill-pill"><span class="fill-track"><span class="fill-bar ' + tone +
          '" style="width:' + Math.min(100, zone.avgFill) + '%"></span></span><b>' + Math.round(zone.avgFill) + "%</b></span></td>" +
          '<td class="cell-strong">' + SB.fmt.kg(zone.wasteKg) + "</td>" +
          '<td class="cell-muted">' + zone.collections + "</td></tr>"
        );
      })
      .join("");
  }

  function renderTopBins(data) {
    const holder = document.getElementById("topBins");
    if (!data.topBins.length) {
      holder.innerHTML = SB.emptyState("No collections", "Collect a few bins to build the ranking.");
      return;
    }
    holder.innerHTML = data.topBins
      .map(
        (bin, index) =>
          '<a class="rank-row" href="/map?bin=' + bin.id + '">' +
          '<span class="rank-num">' + String(index + 1).padStart(2, "0") + "</span>" +
          '<span class="rank-body"><span class="rank-name">' + SB.esc(bin.code) + " · " + SB.esc(bin.name) + "</span>" +
          '<span class="rank-sub">' + SB.esc(bin.zone || "—") + " · " + Math.round(bin.fillLevel) + "% now</span></span>" +
          '<span class="rank-value">' + bin.collections + "×</span></a>"
      )
      .join("");
  }

  async function load() {
    try {
      const data = await SB.api.get("/api/analytics?days=" + state.days);
      state.data = data;
      statLines(data);
      buildMainChart(data);
      buildCollectionsChart(data);
      buildStreamChart(data);
      renderZones(data);
      renderTopBins(data);
    } catch (e) {
      SB.toast("Could not load analytics", e.message, "error");
    }
  }

  document.getElementById("rangeSwitch").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-days]");
    if (!btn) return;
    document.querySelectorAll("#rangeSwitch button").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.days = Number(btn.getAttribute("data-days"));
    load();
  });

  load();
})();
