/* ============================================================
   SmartBin — shared frontend runtime
   ============================================================ */
(function () {
  const SB = (window.SB = {});

  /* ---------------- API ---------------- */
  async function toError(res) {
    let message = "Request failed (" + res.status + ")";
    try {
      const data = await res.json();
      if (data && data.message) message = data.message;
    } catch (e) {
      /* ignore */
    }
    const err = new Error(message);
    err.status = res.status;
    return err;
  }

  SB.api = {
    async get(path) {
      const res = await fetch(path, { headers: { Accept: "application/json" } });
      if (!res.ok) throw await toError(res);
      return res.json();
    },
    async send(path, method, body) {
      const res = await fetch(path, {
        method,
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!res.ok) throw await toError(res);
      return res.json();
    },
    post(path, body) {
      return this.send(path, "POST", body);
    },
    patch(path, body) {
      return this.send(path, "PATCH", body);
    },
  };

  /* ---------------- formatting ---------------- */
  const numberFormat = new Intl.NumberFormat("en-IN");
  const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

  SB.fmt = {
    num(v, digits = 0) {
      if (v === null || v === undefined || Number.isNaN(v)) return "—";
      return Number(v).toLocaleString("en-IN", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
    },
    int(v) {
      return numberFormat.format(Math.round(Number(v) || 0));
    },
    pct(v) {
      return Math.round(Number(v) || 0) + "%";
    },
    kg(v) {
      const n = Number(v) || 0;
      if (n >= 1000) return (n / 1000).toFixed(1) + " t";
      return Math.round(n) + " kg";
    },
    hours(h) {
      if (h === null || h === undefined) return "—";
      const n = Number(h);
      if (n < 1) return Math.max(1, Math.round(n * 60)) + " min";
      if (n < 24) return n.toFixed(1) + " h";
      return (n / 24).toFixed(1) + " days";
    },
    distance(km) {
      const n = Number(km) || 0;
      if (n < 1) return Math.round(n * 1000) + " m";
      return n.toFixed(1) + " km";
    },
    duration(min) {
      const n = Math.round(Number(min) || 0);
      if (n < 60) return n + " min";
      return Math.floor(n / 60) + "h " + (n % 60) + "m";
    },
    timeAgo(iso) {
      if (!iso) return "—";
      const diff = (new Date(iso).getTime() - Date.now()) / 1000;
      const abs = Math.abs(diff);
      if (abs < 45) return "just now";
      if (abs < 3600) return relative.format(Math.round(diff / 60), "minute");
      if (abs < 86400) return relative.format(Math.round(diff / 3600), "hour");
      return relative.format(Math.round(diff / 86400), "day");
    },
    clock(iso) {
      const d = iso ? new Date(iso) : new Date();
      return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
    },
    datetime(iso) {
      if (!iso) return "—";
      return new Date(iso).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });
    },
    date(iso) {
      if (!iso) return "—";
      return new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
    },
    initials(name) {
      return (name || "?")
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0].toUpperCase())
        .join("");
    },
  };

  SB.statusMeta = function (status) {
    const map = {
      NORMAL: { label: "Normal", tone: "normal", color: "#10b981" },
      NEARLY_FULL: { label: "Nearly full", tone: "nearly", color: "#f0a33c" },
      CRITICAL: { label: "Critical", tone: "critical", color: "#e8554f" },
      OFFLINE: { label: "Sensor offline", tone: "offline", color: "#64748b" },
    };
    return map[status] || { label: status || "Unknown", tone: "offline", color: "#64748b" };
  };

  SB.wasteMeta = function (type) {
    const map = {
      GENERAL: { label: "General", color: "#34d399" },
      RECYCLABLE: { label: "Recyclable", color: "#60a5fa" },
      ORGANIC: { label: "Organic", color: "#a3e635" },
      GLASS: { label: "Glass", color: "#22d3ee" },
    };
    return map[type] || { label: type, color: "#94a3b8" };
  };

  SB.esc = function (value) {
    return String(value === null || value === undefined ? "" : value).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]));
  };

  /* ---------------- icons ---------------- */
  const paths = {
    logo: '<path d="M7 7h10l-1.2 12.2a2 2 0 0 1-2 1.8H10.2a2 2 0 0 1-2-1.8L7 7Z"/><path d="M6 7h12"/><path d="M10 7V5.2A1.2 1.2 0 0 1 11.2 4h1.6A1.2 1.2 0 0 1 14 5.2V7"/><path d="M10.5 11v5.5M13.5 11v5.5"/>',
    map: '<path d="m9 4 6 2.5L21 4v14l-6 2.5L9 18l-6 2.5V6.5L9 4Z"/><path d="M9 4v14M15 6.5v14"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>',
    bin: '<path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v5M14 11v5"/>',
    truck: '<path d="M3 7h11v9H3z"/><path d="M14 11h4l3 3v2h-7z"/><circle cx="7" cy="18.5" r="1.8"/><circle cx="17.5" cy="18.5" r="1.8"/>',
    crew: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5a5.5 5.5 0 0 1 11 0"/><path d="M16 6.5a3 3 0 0 1 0 5.6"/><path d="M17.5 19.5a5 5 0 0 0-2.2-4.1"/>',
    chart: '<path d="M4 20V4"/><path d="M4 20h16"/><path d="M8 16v-4M12.5 16V8M17 16v-6"/>',
    home: '<path d="M4 11.5 12 4l8 7.5"/><path d="M6 10.5V20h12v-9.5"/>',
    bell: '<path d="M18 15v-4a6 6 0 0 0-12 0v4l-1.5 2.5h15L18 15Z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    route: '<circle cx="6" cy="18" r="2.4"/><circle cx="18" cy="6" r="2.4"/><path d="M8.4 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.6"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.4 6.5"/><path d="M20 4v7h-7"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
    alert: '<path d="M12 3 2.8 19.5h18.4L12 3Z"/><path d="M12 9v4.5M12 17h.01"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.5l3.5 2"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
    filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    external: '<path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    leaf: '<path d="M20 4c0 9-5.5 14-13 14"/><path d="M4 20c0-7 4-12 11-13"/><path d="M4 20c2-4 5-6 9-7"/>',
    pin: '<path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/>',
    bolt: '<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z"/>',
    spark: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
    battery: '<rect x="3" y="8" width="15" height="8" rx="2"/><path d="M21 11v2"/><path d="M6 11v2"/>',
    thermo: '<path d="M10 14V5a2 2 0 1 1 4 0v9a3.5 3.5 0 1 1-4 0Z"/>',
    trash: '<path d="M4 7h16"/><path d="M9 7V5h6v2"/><path d="M6 7l1 13h10l1-13"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.8"/>',
  };

  SB.icon = function (name) {
    const p = paths[name] || paths.spark;
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + "</svg>";
  };

  /* ---------------- toasts ---------------- */
  function ensureToastStack() {
    let stack = document.querySelector(".toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.className = "toast-stack";
      document.body.appendChild(stack);
    }
    return stack;
  }

  SB.toast = function (title, detail, kind) {
    const stack = ensureToastStack();
    const el = document.createElement("div");
    el.className = "toast" + (kind === "error" ? " toast--error" : "");
    el.innerHTML =
      '<span class="toast-mark"></span><div><strong>' +
      SB.esc(title) +
      "</strong>" +
      (detail ? "<span>" + SB.esc(detail) + "</span>" : "") +
      "</div>";
    stack.appendChild(el);
    setTimeout(() => {
      el.classList.add("out");
      setTimeout(() => el.remove(), 380);
    }, 4200);
  };

  /* ---------------- shell ---------------- */
  const NAV = [
    {
      label: "Operate",
      items: [
        { href: "/map", label: "City map", icon: "map" },
        { href: "/dashboard", label: "Dashboard", icon: "grid" },
        { href: "/bins", label: "Dustbins", icon: "bin" },
        { href: "/collections", label: "Collections", icon: "truck" },
      ],
    },
    {
      label: "Manage",
      items: [
        { href: "/fleet", label: "Fleet & crew", icon: "crew" },
        { href: "/analytics", label: "Analytics", icon: "chart" },
      ],
    },
    {
      label: "Product",
      items: [{ href: "/", label: "Landing page", icon: "home" }],
    },
  ];

  SB.mountShell = function (options) {
    const opts = options || {};
    const path = location.pathname.replace(/\/+$/, "") || "/";
    const sidebar = document.getElementById("sidebar");
    const topbar = document.getElementById("topbar");
    if (!sidebar || !topbar) return;

    sidebar.innerHTML =
      '<a class="brand" href="/">' +
      '<span class="brand-mark">' + SB.icon("logo") + "</span>" +
      "<span><span class=\"brand-name\">SmartBin</span><span class=\"brand-sub\">City Waste OS</span></span>" +
      "</a>" +
      '<nav style="display:flex;flex-direction:column;gap:14px">' +
      NAV.map(
        (group) =>
          '<div class="nav-group"><span class="nav-label">' +
          group.label +
          "</span>" +
          group.items
            .map((item) => {
              const active = path === item.href;
              return (
                '<a class="nav-item' + (active ? " active" : "") + '" href="' + item.href + '">' +
                SB.icon(item.icon) +
                "<span>" + item.label + "</span></a>"
              );
            })
            .join("") +
          "</div>"
      ).join("") +
      "</nav>" +
      '<div class="sidebar-foot">' +
      '<div class="sim-card"><div class="sim-title"><span class="pulse-dot"></span> Simulated IoT feed</div>' +
      "<p>Fill levels, temperature and battery telemetry are generated by the built-in simulator every 20 s — not physical sensors.</p></div>" +
      '<div style="font-size:10.5px;letter-spacing:.08em;color:rgba(182,201,189,.42);padding-left:4px">SMARTBIN · BENGALURU · v1.0</div>' +
      "</div>";

    topbar.innerHTML =
      '<button class="icon-btn sidebar-toggle" id="sidebar-toggle" aria-label="Open navigation">' + SB.icon("menu") + "</button>" +
      '<div class="topbar-title"><h1>' + SB.esc(opts.title || "SmartBin") + "</h1>" +
      "<p>" + SB.esc(opts.subtitle || "Intelligent waste management") + "</p></div>" +
      '<div class="topbar-right">' +
      '<span class="live-pill"><span class="pulse-dot"></span><span>Live</span></span>' +
      '<span class="clock mono" id="shell-clock" style="font-size:12px;color:#35443f;opacity:.7"></span>' +
      '<button class="icon-btn" id="shell-bell" aria-label="Alerts">' + SB.icon("bell") +
      '<span class="badge-dot" id="shell-alert-count" style="display:none">0</span></button>' +
      '<div class="avatar" title="Operations administrator">AD</div>' +
      "</div>";

    const toggle = document.getElementById("sidebar-toggle");
    if (toggle) {
      toggle.addEventListener("click", () => sidebar.classList.toggle("open"));
    }
    document.addEventListener("click", (e) => {
      if (window.innerWidth <= 900 && sidebar.classList.contains("open")) {
        if (!sidebar.contains(e.target) && !toggle.contains(e.target)) sidebar.classList.remove("open");
      }
    });

    const bell = document.getElementById("shell-bell");
    bell.addEventListener("click", () => {
      location.href = "/dashboard#alerts";
    });

    function tickClock() {
      const el = document.getElementById("shell-clock");
      if (el) el.textContent = SB.fmt.clock();
    }
    tickClock();
    setInterval(tickClock, 30000);

    if (opts.title) document.title = opts.title + " · SmartBin";
    refreshAlerts();
    setInterval(refreshAlerts, 30000);
  };

  async function refreshAlerts() {
    try {
      const alerts = await SB.api.get("/api/alerts?acknowledged=false");
      const badge = document.getElementById("shell-alert-count");
      if (!badge) return;
      if (alerts.length) {
        badge.textContent = alerts.length > 9 ? "9+" : alerts.length;
        badge.style.display = "grid";
      } else {
        badge.style.display = "none";
      }
    } catch (e) {
      /* silent */
    }
  }

  /* ---------------- reveal + counters ---------------- */
  SB.observeReveals = function (root) {
    const scope = root || document;
    const nodes = scope.querySelectorAll(".reveal:not(.is-visible)");
    if (!("IntersectionObserver" in window)) {
      nodes.forEach((n) => n.classList.add("is-visible"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );
    nodes.forEach((n) => io.observe(n));
  };

  SB.animateNumber = function (el, target, options) {
    const opts = options || {};
    const decimals = opts.decimals || 0;
    const suffix = opts.suffix || "";
    const prefix = opts.prefix || "";
    const duration = opts.duration || 1100;
    const start = performance.now();
    const from = 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const setFinal = () => {
      el.textContent = prefix + SB.fmt.num(target, decimals) + suffix;
    };
    if (reduce || document.hidden) {
      setFinal();
      return;
    }
    // guarantee the final value lands even when animation frames are throttled
    setTimeout(setFinal, duration + 140);
    function frame(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const value = from + (target - from) * eased;
      el.textContent = prefix + SB.fmt.num(value, decimals) + suffix;
      if (t < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  };

  /* ---------------- chart defaults ---------------- */
  SB.chartTheme = function () {
    if (!window.Chart) return;
    Chart.defaults.font.family = "'Inter', system-ui, sans-serif";
    Chart.defaults.font.size = 11;
    Chart.defaults.color = "#68796f";
    Chart.defaults.borderColor = "rgba(10,45,32,.07)";
    Chart.defaults.plugins.legend.labels.usePointStyle = true;
    Chart.defaults.plugins.legend.labels.boxWidth = 8;
    Chart.defaults.plugins.legend.labels.padding = 14;
    Chart.defaults.plugins.tooltip.backgroundColor = "#0c1211";
    Chart.defaults.plugins.tooltip.padding = 11;
    Chart.defaults.plugins.tooltip.cornerRadius = 10;
    Chart.defaults.plugins.tooltip.titleFont = { weight: "600", size: 12 };
    Chart.defaults.plugins.tooltip.bodyFont = { size: 12 };
    Chart.defaults.plugins.tooltip.displayColors = false;
  };

  SB.gradient = function (ctx, from, to) {
    const chart = ctx.chart;
    const { ctx: c, chartArea } = chart;
    if (!chartArea) return from;
    const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
    g.addColorStop(0, from);
    g.addColorStop(1, to);
    return g;
  };

  SB.debounce = function (fn, wait) {
    let timer;
    return function () {
      const args = arguments;
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), wait || 220);
    };
  };

  SB.emptyState = function (title, detail) {
    return (
      '<div class="empty-state"><div class="empty-icon">' + SB.icon("bin") + "</div>" +
      "<h4>" + SB.esc(title) + "</h4><p>" + SB.esc(detail || "") + "</p></div>"
    );
  };
})();
