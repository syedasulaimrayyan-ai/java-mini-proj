/* ============================================================
   Landing page — isometric city, counters, live map preview
   ============================================================ */
(function () {
  /* ---------------- icon wiring ---------------- */
  const iconSlots = [
    ["navMark", "logo"],
    ["footMark", "logo"],
    ["fcRouteIcon", "route"],
    ["fcLeafIcon", "leaf"],
  ];
  iconSlots.forEach(([id, icon]) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = SB.icon(icon);
  });

  document.querySelectorAll(".feature-icon[data-icon]").forEach((el) => {
    el.innerHTML = SB.icon(el.getAttribute("data-icon"));
  });

  ["ctaArrow", "mapArrow"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = SB.icon("arrow");
  });

  /* ---------------- reveal ---------------- */
  SB.observeReveals();

  /* ---------------- nav scroll ---------------- */
  const nav = document.getElementById("siteNav");
  const onScroll = () => nav.classList.toggle("scrolled", window.scrollY > 24);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  /* ---------------- isometric city ---------------- */
  const S = 34;
  const GRID = 9;

  function iso(x, y, z) {
    return [(x - y) * 0.866 * S, (x + y) * 0.5 * S - (z || 0) * S];
  }

  function pts(points) {
    return points.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ");
  }

  function poly(points, fill, extra) {
    return '<polygon points="' + pts(points) + '" fill="' + fill + '"' + (extra || "") + " />";
  }

  // deterministic pseudo random
  let seed = 20260601;
  function rand() {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  }

  const buildingTops = ["#2a9c72", "#23946c", "#34b483", "#1f8961", "#43c795", "#2b8f6d"];
  const buildingSides = ["#0f5a41", "#0d4f39", "#116147", "#0a4531"];

  function buildCity() {
    const parts = [];

    parts.push(
      '<defs>' +
        '<linearGradient id="groundGrad" x1="0" y1="0" x2="0.4" y2="1">' +
        '<stop offset="0%" stop-color="#0c3a2a"/><stop offset="100%" stop-color="#072a1e"/></linearGradient>' +
        '<linearGradient id="roadGrad" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0%" stop-color="#123c2d"/><stop offset="100%" stop-color="#0a2b20"/></linearGradient>' +
        '<linearGradient id="beamGrad" x1="0" y1="1" x2="0" y2="0">' +
        '<stop offset="0%" stop-color="#34d399" stop-opacity="0.55"/>' +
        '<stop offset="100%" stop-color="#34d399" stop-opacity="0"/></linearGradient>' +
        '<radialGradient id="binGlowRed"><stop offset="0%" stop-color="#ff6b61" stop-opacity="0.75"/>' +
        '<stop offset="100%" stop-color="#ff6b61" stop-opacity="0"/></radialGradient>' +
        '<radialGradient id="binGlowGreen"><stop offset="0%" stop-color="#34d399" stop-opacity="0.65"/>' +
        '<stop offset="100%" stop-color="#34d399" stop-opacity="0"/></radialGradient>' +
        '<radialGradient id="binGlowAmber"><stop offset="0%" stop-color="#f5b544" stop-opacity="0.7"/>' +
        '<stop offset="100%" stop-color="#f5b544" stop-opacity="0"/></radialGradient>' +
        "</defs>"
    );

    // shadow under the slab
    parts.push('<ellipse cx="0" cy="150" rx="250" ry="120" fill="#03130e" opacity="0.55" filter="blur(12px)"/>');

    // platform
    parts.push(
      poly(
        [iso(0, 0, 0), iso(GRID, 0, 0), iso(GRID, GRID, 0), iso(0, GRID, 0)],
        "url(#groundGrad)",
        ' stroke="#1c6b4f" stroke-opacity="0.35" stroke-width="1.2"'
      )
    );

    // platform edge thickness
    const edge = [iso(0, GRID, 0), iso(GRID, GRID, 0), iso(GRID, GRID, 0)];
    parts.push(
      poly([iso(GRID, 0, 0), iso(GRID, GRID, 0), iso(GRID, GRID, -0.35), iso(GRID, 0, -0.35)], "#062017")
    );
    parts.push(
      poly([iso(0, GRID, 0), iso(GRID, GRID, 0), iso(GRID, GRID, -0.35), iso(0, GRID, -0.35)], "#05241a")
    );
    void edge;

    // roads
    const roads = [3, 6];
    roads.forEach((r) => {
      parts.push(
        poly(
          [iso(0, r, 0.02), iso(GRID, r, 0.02), iso(GRID, r + 0.55, 0.02), iso(0, r + 0.55, 0.02)],
          "url(#roadGrad)"
        )
      );
      parts.push(
        poly(
          [iso(r, 0, 0.02), iso(r + 0.55, 0, 0.02), iso(r + 0.55, GRID, 0.02), iso(r, GRID, 0.02)],
          "#0b3326"
        )
      );
    });

    // dashed lane markings
    for (let i = 0; i < GRID; i += 0.9) {
      parts.push(
        '<line x1="' + iso(i, 3.28)[0] + '" y1="' + iso(i, 3.28)[1] +
          '" x2="' + iso(i + 0.45, 3.28)[0] + '" y2="' + iso(i + 0.45, 3.28)[1] +
          '" stroke="#2f7a5c" stroke-width="1" stroke-opacity="0.55"/>'
      );
      parts.push(
        '<line x1="' + iso(6.28, i)[0] + '" y1="' + iso(6.28, i)[1] +
          '" x2="' + iso(6.28, i + 0.45)[0] + '" y2="' + iso(6.28, i + 0.45)[1] +
          '" stroke="#2f7a5c" stroke-width="1" stroke-opacity="0.55"/>'
      );
    }

    // buildings
    const occupied = [];
    for (let gx = 0; gx < GRID; gx++) {
      for (let gy = 0; gy < GRID; gy++) {
        const onRoad = (gx >= 3 && gx < 3.6) || (gy >= 3 && gy < 3.6) || (gx >= 6 && gx < 6.6) || (gy >= 6 && gy < 6.6);
        if (onRoad) continue;
        if (rand() < 0.34) continue;
        occupied.push([gx, gy]);
      }
    }

    // sort back to front
    occupied.sort((a, b) => a[0] + a[1] - (b[0] + b[1]));

    occupied.forEach(([gx, gy]) => {
      const w = 0.62 + rand() * 0.12;
      const d = 0.62 + rand() * 0.12;
      const h = 0.55 + rand() * 2.5;
      const x = gx + 0.16;
      const y = gy + 0.16;
      const topColor = buildingTops[Math.floor(rand() * buildingTops.length)];
      const sideA = buildingSides[Math.floor(rand() * buildingSides.length)];
      const sideB = buildingSides[Math.floor(rand() * buildingSides.length)];

      // side faces
      parts.push(poly([iso(x + w, y, 0), iso(x + w, y + d, 0), iso(x + w, y + d, h), iso(x + w, y, h)], sideA));
      parts.push(poly([iso(x, y + d, 0), iso(x + w, y + d, 0), iso(x + w, y + d, h), iso(x, y + d, h)], sideB));
      // top
      parts.push(
        poly(
          [iso(x, y, h), iso(x + w, y, h), iso(x + w, y + d, h), iso(x, y + d, h)],
          topColor,
          ' class="bldg-top"'
        )
      );
      // window lights
      if (h > 1.4) {
        const rows = Math.max(1, Math.floor(h / 0.55));
        for (let r = 0; r < rows; r++) {
          const z = 0.32 + r * 0.5;
          const a = iso(x + w, y + 0.08, z);
          const b = iso(x + w, y + d - 0.08, z);
          parts.push(
            '<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] +
              '" stroke="#7ff0bd" stroke-opacity="' + (0.16 + rand() * 0.3).toFixed(2) +
              '" stroke-width="1.4"/>'
          );
        }
      }
    });

    // trees
    const treeSpots = [
      [0.7, 3.75], [2.2, 3.6], [4.4, 3.7], [7.4, 3.65],
      [3.72, 1.4], [3.75, 4.8], [6.7, 2.2], [6.72, 7.2],
      [1.4, 6.7], [8.2, 6.7], [5.2, 6.7], [8.3, 0.9],
    ];
    treeSpots.forEach(([tx, ty]) => {
      const base = iso(tx, ty, 0);
      parts.push(
        '<line x1="' + base[0] + '" y1="' + base[1] + '" x2="' + base[0] + '" y2="' + (base[1] - 9) +
          '" stroke="#1d5c44" stroke-width="1.6"/>'
      );
      parts.push(
        '<ellipse class="tree-canopy" cx="' + base[0] + '" cy="' + (base[1] - 13) + '" rx="7" ry="8" fill="#27a878" opacity="0.9"/>'
      );
      parts.push(
        '<ellipse cx="' + (base[0] - 2) + '" cy="' + (base[1] - 15) + '" rx="3.2" ry="3.4" fill="#54d3a0" opacity="0.55"/>'
      );
    });

    // bins with glow + data beam
    const bins = [
      { x: 2.1, y: 3.75, tone: "Red" },
      { x: 5.1, y: 3.78, tone: "Green" },
      { x: 3.75, y: 1.05, tone: "Amber" },
      { x: 3.78, y: 5.2, tone: "Green" },
      { x: 6.75, y: 4.6, tone: "Red" },
      { x: 6.78, y: 0.6, tone: "Green" },
      { x: 0.9, y: 6.75, tone: "Amber" },
      { x: 8.15, y: 5.1, tone: "Green" },
    ];

    bins.forEach((bin, i) => {
      const base = iso(bin.x, bin.y, 0);
      const glowId = "url(#binGlow" + bin.tone + ")";
      parts.push(
        '<ellipse class="bin-glow d' + (i % 3) + '" cx="' + base[0] + '" cy="' + (base[1] - 2) +
          '" rx="14" ry="10" fill="' + glowId + '"/>'
      );
      parts.push(
        '<line x1="' + base[0] + '" y1="' + (base[1] - 4) + '" x2="' + base[0] + '" y2="' + (base[1] - 30) +
          '" stroke="url(#beamGrad)" stroke-width="1" stroke-dasharray="2 3"/>'
      );
      // bin body
      parts.push('<rect x="' + (base[0] - 3) + '" y="' + (base[1] - 12) + '" width="6" height="9" rx="2" fill="#0d3d2c"/>');
      parts.push('<rect x="' + (base[0] - 3) + '" y="' + (base[1] - 12) + '" width="6" height="3" rx="1.4" fill="#2ac08a"/>');
      parts.push(
        '<circle cx="' + base[0] + '" cy="' + (base[1] - 13) + '" r="2" fill="' +
          (bin.tone === "Red" ? "#ff6b61" : bin.tone === "Amber" ? "#f5b544" : "#34d399") + '"/>'
      );
    });

    // collection route through the street grid
    const routePoints = [
      [0.3, 3.28], [5.6, 3.28], [6.28, 3.28], [6.28, 6.28], [2.4, 6.28],
    ];
    const pathD = routePoints
      .map((p, i) => {
        const pt = iso(p[0], p[1], 0.05);
        return (i === 0 ? "M" : "L") + pt[0].toFixed(1) + " " + pt[1].toFixed(1);
      })
      .join(" ");

    parts.push(
      '<path id="cityRoute" d="' + pathD + '" fill="none" stroke="#34d399" stroke-opacity="0.85" ' +
        'stroke-width="2.2" stroke-linecap="round" class="route-path"/>'
    );
    parts.push(
      '<circle r="3.6" fill="#d1fae5" class="route-pulse">' +
        '<animateMotion dur="6.5s" repeatCount="indefinite" rotate="auto">' +
        '<mpath href="#cityRoute"/></animateMotion></circle>'
    );

    // waypoint markers
    routePoints.forEach((p) => {
      const pt = iso(p[0], p[1], 0.08);
      parts.push('<circle cx="' + pt[0] + '" cy="' + pt[1] + '" r="2.4" fill="#04231a" stroke="#7ff0bd" stroke-width="1.2"/>');
    });

    return parts.join("");
  }

  const cityArt = document.getElementById("cityArt");
  if (cityArt) {
    cityArt.setAttribute("viewBox", "-268 -132 536 424");
    cityArt.innerHTML = buildCity();
  }

  /* ---------------- subtle parallax ---------------- */
  const stage = document.querySelector(".city-stage");
  if (stage && window.matchMedia("(pointer: fine)").matches) {
    const art = document.getElementById("cityArt");
    window.addEventListener("mousemove", (e) => {
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      const dx = (e.clientX - cx) / cx;
      const dy = (e.clientY - cy) / cy;
      art.style.transform = "translate3d(" + dx * 9 + "px," + dy * 8 + "px,0)";
    });
  }

  /* ---------------- live numbers ---------------- */
  function animateCounters(summary) {
    const map = {
      totalBins: summary.totalBins,
      avgFill: summary.avgFillLevel,
      todayKg: Math.round(summary.wasteCollectedTodayKg || 0),
      critical: summary.criticalBins,
    };
    document.querySelectorAll("[data-counter]").forEach((el) => {
      const key = el.getAttribute("data-counter");
      const decimals = Number(el.getAttribute("data-decimals") || 0);
      const value = map[key];
      if (value === undefined) return;
      SB.animateNumber(el, value, { decimals });
    });

    const proofBins = document.getElementById("proofBins");
    const proofVehicles = document.getElementById("proofVehicles");
    if (proofBins) proofBins.textContent = SB.fmt.int(summary.totalBins);
    if (proofVehicles) proofVehicles.textContent = SB.fmt.int(summary.totalVehicles);

    const fcWaste = document.getElementById("fcWaste");
    if (fcWaste) fcWaste.textContent = SB.fmt.kg(summary.wasteCollected30dKg) + " / 30 days";

    const fcRoute = document.getElementById("fcRoute");
    if (fcRoute) fcRoute.textContent = summary.pendingCollections + " stops queued";
  }

  async function loadSummary() {
    try {
      const summary = await SB.api.get("/api/dashboard/summary");
      animateCounters(summary);
      const critical = summary.recentAlerts && summary.recentAlerts.find((a) => a.severity === "CRITICAL");
      const fcCritical = document.getElementById("fcCritical");
      if (fcCritical) {
        fcCritical.textContent = critical
          ? critical.binCode + " · " + critical.binName.split("—")[0].trim()
          : "All bins nominal";
      }
    } catch (e) {
      console.warn("summary unavailable", e);
      const fcCritical = document.getElementById("fcCritical");
      if (fcCritical) fcCritical.textContent = "Backend offline";
    }
  }
  loadSummary();

  /* ---------------- preview map ---------------- */
  async function initPreviewMap() {
    const el = document.getElementById("previewMap");
    if (!el || !window.L) return;

    const map = L.map(el, {
      center: [12.9611, 77.5850],
      zoom: 12,
      zoomControl: true,
      scrollWheelZoom: false,
      attributionControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "© OpenStreetMap contributors",
    }).addTo(map);

    try {
      const bins = await SB.api.get("/api/bins");
      const colors = { NORMAL: "#34d399", NEARLY_FULL: "#f5b544", CRITICAL: "#ff6b61", OFFLINE: "#94a3b8" };

      const group = L.featureGroup().addTo(map);
      bins.forEach((bin) => {
        const color = colors[bin.status] || "#34d399";
        L.circleMarker([bin.latitude, bin.longitude], {
          radius: 5 + (bin.fillLevel / 100) * 5,
          color: "rgba(4,24,18,.85)",
          weight: 1.4,
          fillColor: color,
          fillOpacity: 0.95,
        })
          .bindTooltip(bin.code + " · " + Math.round(bin.fillLevel) + "%", { direction: "top", offset: [0, -6] })
          .addTo(group);
      });
      map.fitBounds(group.getBounds().pad(0.28), { animate: false });
    } catch (e) {
      /* leave the base map */
    }
  }
  initPreviewMap();
})();
