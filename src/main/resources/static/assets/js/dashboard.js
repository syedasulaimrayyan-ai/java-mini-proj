/* ============================================================
   SmartBin — operations dashboard
   ============================================================ */
(function () {
  SB.mountShell({
    title: "Dashboard",
    subtitle: "Municipal waste operations · live",
  });
  SB.chartTheme();

  document.getElementById("refreshIcon").innerHTML = SB.icon("refresh");

  const charts = { waste: null, status: null, collections: null };

  const KPIS = [
    { key: "totalBins", label: "Total dustbins", icon: "bin", tone: "", foot: "monitored across the city" },
    { key: "normalBins", label: "Normal bins", icon: "check", tone: "", foot: "under 65% fill" },
    { key: "nearlyFullBins", label: "Nearly full", icon: "alert", tone: "warn", foot: "65% – 85% fill" },
    { key: "criticalBins", label: "Critical bins", icon: "alert", tone: "crit", foot: "85% and above" },
    { key: "pendingCollections", label: "Pending collections", icon: "clock", tone: "cool", foot: "awaiting a vehicle" },
    { key: "completedToday", label: "Completed today", icon: "truck", tone: "", foot: "closed pickups since midnight" },
    { key: "activeVehicles", label: "Active vehicles", icon: "truck", tone: "slate", foot: "on the road or ready" },
    { key: "wasteCollected30dKg", label: "Waste collected", icon: "leaf", tone: "", foot: "logged over 30 days", suffix: " kg" },
  ];

  function renderKpis(summary, animate) {
    const grid = document.getElementById("kpiGrid");
    grid.innerHTML = KPIS.map(
      (kpi) =>
        '<article class="kpi">' +
        '<div class="kpi-top"><span class="kpi-label">' + kpi.label + "</span>" +
        '<span class="kpi-icon ' + kpi.tone + '">' + SB.icon(kpi.icon) + "</span></div>" +
        '<div class="kpi-value"><span data-kpi="' + kpi.key + '">0</span>' +
        (kpi.suffix ? '<small>' + kpi.suffix.trim() + "</small>" : "") + "</div>" +
        '<div class="kpi-foot">' +
        (kpi.key === "activeVehicles" ? summary.activeVehicles + " of " + summary.totalVehicles + " vehicles" : kpi.foot) +
        "</div></article>"
    ).join("");

    KPIS.forEach((kpi) => {
      const el = grid.querySelector('[data-kpi="' + kpi.key + '"]');
      const value = summary[kpi.key] || 0;
      if (animate) {
        SB.animateNumber(el, value, { duration: 1200 });
      } else {
        el.textContent = SB.fmt.int(value);
      }
    });
  }

  function renderZoneBars(zones) {
    const holder = document.getElementById("zoneBars");
    if (!zones || !zones.length) {
      holder.innerHTML = SB.emptyState("No zones yet", "Zone statistics appear once bins are seeded.");
      return;
    }
    holder.innerHTML = zones
      .map((zone) => {
        const tone = zone.avgFill >= 80 ? "crit" : zone.avgFill >= 60 ? "warn" : "";
        return (
          '<div class="zone-row"><span class="zone-name">' + SB.esc(zone.zone) + "</span>" +
          '<span class="zone-val">' + Math.round(zone.avgFill) + "% · " + SB.fmt.kg(zone.wasteKg) + "</span>" +
          '<span class="zone-track"><span class="zone-fill ' + tone + '" style="width:' + Math.min(100, zone.avgFill) + '%"></span></span></div>'
        );
      })
      .join("");
  }

  function renderAlerts(alerts) {
    const holder = document.getElementById("alertList");
    if (!alerts || !alerts.length) {
      holder.innerHTML = SB.emptyState("No open alerts", "Every bin is within safe capacity.");
      return;
    }
    holder.innerHTML = alerts
      .map(
        (a) =>
          '<div class="alert-row ' + (a.severity === "CRITICAL" ? "critical" : a.severity === "WARNING" ? "warn" : "info") + '">' +
          '<span class="alert-mark"></span>' +
          '<div class="alert-body"><div class="alert-title">' + SB.esc(a.message) + "</div>" +
          '<div class="alert-meta"><span>' + SB.esc(a.type.replace(/_/g, " ").toLowerCase()) + "</span>" +
          "<span>·</span><span>" + SB.fmt.timeAgo(a.createdAt) + "</span></div></div>" +
          (a.acknowledged
            ? '<span class="alert-ack" style="opacity:.6">' + SB.esc(a.acknowledgedBy || "Acknowledged") + "</span>"
            : '<button class="alert-ack" data-ack="' + a.id + '">Acknowledge</button>') +
          "</div>"
      )
      .join("");

    holder.querySelectorAll("[data-ack]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        try {
          await SB.api.post("/api/alerts/" + btn.getAttribute("data-ack") + "/acknowledge", {
            acknowledgedBy: "Admin Console",
          });
          btn.closest(".alert-row").style.opacity = "0.45";
          btn.replaceWith(Object.assign(document.createElement("span"), {
            className: "alert-ack",
            textContent: "Acknowledged",
          }));
          SB.toast("Alert acknowledged", "The operations desk has been notified.");
        } catch (e) {
          btn.disabled = false;
          SB.toast("Could not acknowledge", e.message, "error");
        }
      });
    });
  }

  function renderUpcoming(tasks) {
    const holder = document.getElementById("upcomingList");
    if (!tasks || !tasks.length) {
      holder.innerHTML = SB.emptyState("No open collections", "Dispatch a collection from the city map.");
      return;
    }
    holder.innerHTML = tasks
      .map((task) => {
        const meta = SB.statusMeta(task.fillLevel >= 85 ? "CRITICAL" : task.fillLevel >= 65 ? "NEARLY_FULL" : "NORMAL");
        return (
          '<a class="upcoming-row" href="/collections">' +
          '<span class="priority-tag p' + task.priority + '">P' + task.priority + "</span>" +
          '<span class="upcoming-body"><strong>' + SB.esc(task.binCode) + " · " + SB.esc(task.binName) + "</strong>" +
          "<span>" + SB.esc(task.zone || "—") + " · " + SB.esc(task.status.toLowerCase()) +
          (task.vehicleLabel ? " · " + SB.esc(task.vehicleLabel) : "") + "</span></span>" +
          '<span class="upcoming-fill" style="color:' + meta.color + '">' + Math.round(task.fillLevel) + "%</span></a>"
        );
      })
      .join("");
  }

  /* ---------------- charts ---------------- */
  function buildWasteChart(series) {
    const ctx = document.getElementById("wasteChart");
    if (charts.waste) {
      charts.waste.data.labels = series.map((p) => p.label);
      charts.waste.data.datasets[0].data = series.map((p) => p.value);
      charts.waste.update("none");
      return;
    }
    charts.waste = new Chart(ctx, {
      type: "line",
      data: {
        labels: series.map((p) => p.label),
        datasets: [
          {
            label: "Waste collected",
            data: series.map((p) => p.value),
            borderColor: "#10b981",
            borderWidth: 2.4,
            pointRadius: 0,
            pointHoverRadius: 5,
            pointHoverBackgroundColor: "#10b981",
            pointHoverBorderColor: "#fff",
            pointHoverBorderWidth: 2,
            tension: 0.38,
            fill: true,
            backgroundColor: (context) => SB.gradient(context, "rgba(16,185,129,.32)", "rgba(16,185,129,0)"),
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
              label: (item) => " " + SB.fmt.num(item.parsed.y, 1) + " kg collected",
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxRotation: 0, autoSkipPadding: 18 },
          },
          y: {
            beginAtZero: true,
            grid: { color: "rgba(10,45,32,.06)", drawBorder: false },
            border: { display: false },
            ticks: { callback: (v) => v + " kg", maxTicksLimit: 5 },
          },
        },
      },
    });
  }

  function buildStatusChart(slices) {
    const ctx = document.getElementById("statusChart");
    const data = {
      labels: slices.map((s) => s.label),
      datasets: [
        {
          data: slices.map((s) => s.value),
          backgroundColor: slices.map((s) => s.color),
          borderColor: "#ffffff",
          borderWidth: 3,
          hoverOffset: 6,
        },
      ],
    };
    if (charts.status) {
      charts.status.data = data;
      charts.status.update();
      return;
    }
    const centerText = {
      id: "centerText",
      afterDraw(chart) {
        const total = chart.data.datasets[0].data.reduce((a, b) => a + b, 0);
        const { ctx: c, chartArea } = chart;
        if (!chartArea) return;
        const x = (chartArea.left + chartArea.right) / 2;
        const y = (chartArea.top + chartArea.bottom) / 2;
        c.save();
        c.textAlign = "center";
        c.fillStyle = "#0b3d29";
        c.font = "600 26px Sora, sans-serif";
        c.fillText(String(total), x, y + 2);
        c.fillStyle = "#68796f";
        c.font = "500 10px Inter, sans-serif";
        c.fillText("BINS", x, y + 18);
        c.restore();
      },
    };
    charts.status = new Chart(ctx, {
      type: "doughnut",
      data,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "72%",
        plugins: {
          legend: { position: "bottom", labels: { padding: 14, font: { size: 11 } } },
          tooltip: { callbacks: { label: (item) => " " + item.label + ": " + item.parsed + " bins" } },
        },
      },
      plugins: [centerText],
    });
  }

  function buildCollectionChart(series) {
    const ctx = document.getElementById("collectionChart");
    const data = {
      labels: series.map((p) => p.label),
      datasets: [
        {
          label: "Completed collections",
          data: series.map((p) => p.value),
          backgroundColor: (context) => {
            const chart = context.chart;
            if (!chart.chartArea) return "#10b981";
            const g = chart.ctx.createLinearGradient(0, chart.chartArea.top, 0, chart.chartArea.bottom);
            g.addColorStop(0, "rgba(16,185,129,.9)");
            g.addColorStop(1, "rgba(16,185,129,.25)");
            return g;
          },
          borderRadius: 6,
          borderSkipped: false,
          maxBarThickness: 26,
        },
      ],
    };
    if (charts.collections) {
      charts.collections.data = data;
      charts.collections.update("none");
      return;
    }
    charts.collections = new Chart(ctx, {
      type: "bar",
      data,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (i) => " " + i.parsed.y + " collections" } },
        },
        scales: {
          x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 14 } },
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

  /* ---------------- load ---------------- */
  let firstLoad = true;

  async function load(showToast) {
    const btn = document.getElementById("refreshBtn");
    btn.disabled = true;
    try {
      const [summary, analytics] = await Promise.all([
        SB.api.get("/api/dashboard/summary"),
        SB.api.get("/api/analytics?days=14"),
      ]);

      renderKpis(summary, firstLoad);
      renderZoneBars(summary.zones);
      renderAlerts(summary.recentAlerts);
      renderUpcoming(summary.upcomingCollections);
      buildWasteChart(summary.wasteSeries);
      buildStatusChart(summary.statusBreakdown);
      buildCollectionChart(analytics.dailyCollections);

      document.getElementById("dashSubtitle").textContent =
        "Snapshot generated " + SB.fmt.timeAgo(summary.generatedAt) + " · " + summary.totalBins +
        " bins, " + summary.totalVehicles + " vehicles, " + summary.unacknowledgedAlerts + " open alerts.";

      if (showToast) SB.toast("Dashboard refreshed", "Latest simulator readings loaded.");
      firstLoad = false;
      if (location.hash === "#alerts") {
        document.getElementById("alerts").scrollIntoView({ behavior: "smooth", block: "center" });
      }
    } catch (e) {
      SB.toast("Could not load dashboard", e.message, "error");
    } finally {
      btn.disabled = false;
    }
  }

  document.getElementById("refreshBtn").addEventListener("click", () => load(true));

  load(false);
  setInterval(() => load(false), 30000);
})();
