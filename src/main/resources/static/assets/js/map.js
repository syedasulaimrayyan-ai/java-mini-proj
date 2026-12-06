/* ============================================================
   SmartBin — city map (Bengaluru)
   Real-street basemap, glowing bin markers, animated routes and
   vehicle-based route planning on top of the existing REST API.
   ============================================================ */
(function () {
  SB.mountShell({
    title: "City map",
    subtitle: "Bengaluru · live dustbin telemetry, prediction and collection routing",
  });

  const byId = (id) => document.getElementById(id);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const LS = { theme: "smartbin.map.theme", provider: "smartbin.map.provider", key: "smartbin.map.key" };

  const THEMES = {
    midnight: { label: "Midnight", hint: "Dark operations", mapbox: "dark-v11", maptiler: "streets-v2-dark" },
    streets: { label: "Streets", hint: "Daylight roads", mapbox: "streets-v12", maptiler: "streets-v2" },
    satellite: { label: "Satellite", hint: "Aerial imagery", mapbox: "satellite-streets-v12", maptiler: "hybrid" },
  };

  const OSM_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  const ESRI_DARK_URL =
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}";
  const OSM_ATTRIBUTION =
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
  const ESRI_ATTRIBUTION = "Basemap &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors";

  const state = {
    cfg: {
      city: "Bengaluru",
      provider: "mapbox",
      apiKey: null,
      keyConfigured: false,
      center: { latitude: 12.9611, longitude: 77.585, zoom: 12.2 },
      depot: { latitude: 12.9611, longitude: 77.585, label: "BBMP Central Depot — Hudson Circle" },
      dashboardUrl: "https://account.mapbox.com/access-tokens/",
    },
    bins: [],
    vehicles: [],
    markers: new Map(),
    vehicleMarkers: new Map(),
    selectedBinId: null,
    selectedVehicleId: null,
    startKey: "",
    filters: { status: "ALL", zone: "ALL", q: "" },
    detail: null,
    route: null,
    routeBinId: null,
    routeStart: null,
    optimised: null,
    tilesFailed: false,
    theme: localStorage.getItem(LS.theme) || "midnight",
    provider: localStorage.getItem(LS.provider) || "mapbox",
    key: localStorage.getItem(LS.key) || "",
    lastSync: null,
  };

  let map = null;
  let tileLayers = [];
  let binLayer;
  let vehicleLayer;
  let stopLayer;
  let routeGroup;
  let destLayer;
  let revealRAF = 0;
  let revealToken = 0;
  let pulseRAF = 0;
  let pulseToken = 0;
  let tileErrors = 0;
  let fallbackUsed = false;

  /* ---------------- icons ---------------- */
  byId("searchIcon").innerHTML = SB.icon("search");
  byId("searchClear").innerHTML = SB.icon("close");
  byId("zoomIn").textContent = "+";
  byId("zoomOut").textContent = "−";
  byId("recenterBtn").innerHTML = SB.icon("target");
  byId("criticalBtn").insertAdjacentHTML("afterbegin", SB.icon("alert"));
  byId("vehicleBtn").innerHTML = SB.icon("truck");
  byId("tileToggle").innerHTML = SB.icon("layers");
  byId("optimiseBtn").innerHTML = SB.icon("route") + "<span>Optimise morning route</span>";

  /* ---------------- helpers ---------------- */
  function depot() {
    const d = state.cfg.depot || {};
    return {
      latitude: typeof d.latitude === "number" ? d.latitude : 12.9611,
      longitude: typeof d.longitude === "number" ? d.longitude : 77.585,
      label: d.label || "Central depot",
    };
  }

  function visibleBins() {
    return state.bins
      .filter((b) => state.filters.status === "ALL" || b.status === state.filters.status)
      .filter((b) => state.filters.zone === "ALL" || b.zone === state.filters.zone)
      .filter((b) => {
        if (!state.filters.q) return true;
        const status = SB.statusMeta(b.status).label;
        const hay = (b.code + " " + b.name + " " + (b.zone || "") + " " + (b.address || "") + " " + status).toLowerCase();
        return hay.includes(state.filters.q.toLowerCase());
      })
      .sort((a, b) => {
        const rank = { CRITICAL: 0, NEARLY_FULL: 1, NORMAL: 2, OFFLINE: 3 };
        const delta = (rank[a.status] || 4) - (rank[b.status] || 4);
        return delta !== 0 ? delta : b.fillLevel - a.fillLevel;
      });
  }

  function startDescriptor() {
    if (state.startKey.indexOf("vehicle:") === 0) {
      const id = Number(state.startKey.split(":")[1]);
      const vehicle = state.vehicles.find((v) => v.id === id);
      if (vehicle) {
        return { kind: "vehicle", id: vehicle.id, label: vehicle.label, sub: vehicle.registration };
      }
    }
    const d = depot();
    return { kind: "depot", id: null, label: d.label, sub: "Central depot" };
  }

  function ensureStart() {
    if (state.startKey) return;
    const preferred = state.vehicles.find((v) => v.status === "AVAILABLE") || state.vehicles[0];
    if (preferred) {
      state.startKey = "vehicle:" + preferred.id;
      state.selectedVehicleId = preferred.id;
    } else {
      state.startKey = "depot";
    }
  }

  /* ---------------- map + tiles ---------------- */
  function createMap() {
    const center = state.cfg.center || {};
    map = L.map("mapCanvas", {
      zoomControl: false,
      attributionControl: true,
      minZoom: 10,
      maxZoom: 19,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 90,
      bounceAtZoomLimits: false,
    }).setView(
      [typeof center.latitude === "number" ? center.latitude : 12.9611, typeof center.longitude === "number" ? center.longitude : 77.585],
      center.zoom || 12.2
    );

    binLayer = L.layerGroup().addTo(map);
    destLayer = L.layerGroup().addTo(map);
    routeGroup = L.layerGroup().addTo(map);
    stopLayer = L.layerGroup().addTo(map);
    vehicleLayer = L.layerGroup().addTo(map);

    const vignettePane = map.createPane("vignette");
    vignettePane.style.zIndex = "350";
    const vignette = document.querySelector(".map-vignette");
    if (vignette) vignettePane.appendChild(vignette);

    // debug handle for the running page (zoom level, basemap mode)
    window.__smartbinMap = map;

    applyTheme();
    map.on("zoomend", () => {
      document.body.classList.toggle("map-zoomed", map.getZoom() >= 15);
    });
  }

  function tileConfigs() {
    const theme = THEMES[state.theme] || THEMES.midnight;
    if (state.key && state.provider === "mapbox") {
      return [{
        mode: "key",
        url:
          "https://api.mapbox.com/styles/v1/mapbox/" + theme.mapbox +
          "/tiles/512/{z}/{x}/{y}@2x?access_token=" + encodeURIComponent(state.key),
        options: {
          tileSize: 512,
          zoomOffset: -1,
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.mapbox.com/about/maps/" target="_blank" rel="noopener">Mapbox</a> &copy; OpenStreetMap contributors',
        },
      }];
    }
    if (state.key && state.provider === "maptiler") {
      return [{
        mode: "key",
        url: "https://api.maptiler.com/maps/" + theme.maptiler + "/256/{z}/{x}/{y}.png?key=" + encodeURIComponent(state.key),
        options: {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.maptiler.com/" target="_blank" rel="noopener">MapTiler</a> &copy; OpenStreetMap contributors',
        },
      }];
    }
    if (state.theme === "satellite") {
      return [{
        mode: "esri",
        url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        options: { maxZoom: 19, attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics" },
      }];
    }
    if (state.tilesFailed) {
      return [{
        mode: "esri",
        url: ESRI_DARK_URL,
        options: { maxZoom: 19, maxNativeZoom: 16, attribution: ESRI_ATTRIBUTION },
      }];
    }

    /* Keyless and watermark-free: OpenStreetMap raster carries the full street network,
       locality names and landmarks at every zoom; the CSS treatment turns it into the
       dark palette without losing road hierarchy. */
    return [{
      mode: state.theme === "streets" ? "osm-light" : "osm-dark",
      url: OSM_URL,
      options: { maxZoom: 19, attribution: OSM_ATTRIBUTION },
    }];
  }

  function applyTheme() {
    if (!map) return;
    const configs = tileConfigs();
    tileLayers.forEach((layer) => map.removeLayer(layer));
    tileLayers = [];
    tileErrors = 0;
    configs.forEach((conf, index) => {
      const layer = L.tileLayer(conf.url, conf.options).addTo(map);
      if (index === 0) layer.on("tileerror", onTileError);
      tileLayers.push(layer);
    });

    const mode = configs[0].mode;
    const canvas = byId("mapCanvas");
    canvas.dataset.theme = state.theme;
    canvas.dataset.tileMode = mode;
    byId("mapMain").classList.toggle("light-tiles", mode === "osm-light");

    localStorage.setItem(LS.theme, state.theme);
    updateCredit(mode);
    renderStylePanel();
  }

  function onTileError() {
    tileErrors += 1;
    if (tileErrors < 5) return;

    if (state.key && !fallbackUsed) {
      fallbackUsed = true;
      state.key = "";
      localStorage.removeItem(LS.key);
      SB.toast("Map key rejected", "Falling back to OpenStreetMap tiles. Update the key in Map style.", "error");
      applyTheme();
      return;
    }

    if (!state.tilesFailed && state.theme !== "satellite") {
      state.tilesFailed = true;
      SB.toast("Basemap unavailable", "Switching to the Esri fallback basemap.", "error");
      applyTheme();
    }
  }

  function updateCredit(mode) {
    const el = byId("tileCredit");
    if (!el) return;
    const theme = THEMES[state.theme] || THEMES.midnight;
    if (mode === "key") el.textContent = (state.provider === "maptiler" ? "MapTiler" : "Mapbox") + " · " + theme.label;
    else if (mode === "esri") {
      el.textContent = state.theme === "satellite" ? "Esri imagery" : state.tilesFailed ? "Esri fallback" : "Esri · city view";
    } else el.textContent = "© OpenStreetMap";
  }

  /* ---------------- bins ---------------- */
  function markerHtml(bin, selected) {
    const meta = SB.statusMeta(bin.status);
    const extra = bin.status === "CRITICAL" ? " critical" : bin.status === "OFFLINE" ? " offline" : "";
    return (
      '<div class="bin-marker' + extra + (selected ? " selected" : "") +
      '" style="--tone:' + meta.color + ";--f:" + Math.min(100, bin.fillLevel) + '">' +
      '<span class="bm-glow"></span>' +
      (bin.status === "CRITICAL" ? '<span class="bm-ping"></span><span class="bm-ping bm-ping--2"></span>' : "") +
      '<span class="bm-ring"></span>' +
      '<span class="bm-core"></span>' +
      "</div>"
    );
  }

  function markerSignature(bin, selected) {
    return bin.status + "|" + Math.round(bin.fillLevel) + "|" + (selected ? 1 : 0);
  }

  function binIcon(bin, selected) {
    return L.divIcon({
      className: "bin-marker-wrap",
      html: markerHtml(bin, selected),
      iconSize: [40, 40],
      iconAnchor: [20, 20],
      tooltipAnchor: [0, -14],
    });
  }

  function renderBins() {
    const bins = visibleBins();
    const seen = new Set();

    bins.forEach((bin) => {
      seen.add(bin.id);
      const selected = state.selectedBinId === bin.id;
      const signature = markerSignature(bin, selected);
      let marker = state.markers.get(bin.id);

      if (!marker) {
        marker = L.marker([bin.latitude, bin.longitude], {
          icon: binIcon(bin, selected),
          riseOnHover: true,
          keyboard: false,
        });
        marker._signature = signature;
        marker.on("click", () => selectBin(bin.id));
        binLayer.addLayer(marker);
        state.markers.set(bin.id, marker);
      } else {
        marker.setLatLng([bin.latitude, bin.longitude]);
        if (marker._signature !== signature) {
          marker.setIcon(binIcon(bin, selected));
          marker._signature = signature;
        }
      }

      marker.setZIndexOffset(selected ? 1400 : bin.status === "CRITICAL" ? 800 : 0);
      marker.unbindTooltip();
      marker.bindTooltip(
        '<b>' + SB.esc(bin.code) + "</b> · " + SB.esc(bin.name) + "<br/>" +
          Math.round(bin.fillLevel) + "% full · " + SB.statusMeta(bin.status).label,
        { direction: "top", offset: [0, -16], opacity: 1, className: "bin-tip" }
      );
    });

    state.markers.forEach((marker, id) => {
      if (!seen.has(id)) {
        binLayer.removeLayer(marker);
        state.markers.delete(id);
      }
    });

    byId("listCount").textContent = bins.length + " of " + state.bins.length + " bins";
    byId("criticalCount").textContent = state.bins.filter((b) => b.status === "CRITICAL").length;
    renderList(bins);
  }

  function renderList(bins) {
    const list = byId("mapBinList");
    if (!bins.length) {
      list.innerHTML = SB.emptyState("No dustbins match", "Try clearing the search or switching status filters.");
      return;
    }
    list.innerHTML = bins
      .map((bin) => {
        const meta = SB.statusMeta(bin.status);
        return (
          '<button class="mp-item' + (state.selectedBinId === bin.id ? " selected" : "") + '" data-bin="' + bin.id + '">' +
          '<span class="mi-dot" style="background:' + meta.color + ';box-shadow:0 0 10px ' + meta.color + '"></span>' +
          '<span class="mi-body">' +
          '<span class="mi-code">' + SB.esc(bin.code) +
          '<span class="mi-fill" style="color:' + meta.color + '">' + Math.round(bin.fillLevel) + "%</span></span>" +
          '<span class="mi-name">' + SB.esc(bin.name) + "</span>" +
          '<span class="mi-bar"><i style="width:' + Math.min(100, bin.fillLevel) + "%;background:" + meta.color + '"></i></span>' +
          "</span></button>"
        );
      })
      .join("");

    list.querySelectorAll("[data-bin]").forEach((el) => {
      el.addEventListener("click", () => selectBin(Number(el.getAttribute("data-bin"))));
    });
  }

  function vehicleIcon(vehicle, active) {
    const status = vehicle.status === "MAINTENANCE" ? " maintenance" : vehicle.status === "ON_ROUTE" ? " enroute" : "";
    return L.divIcon({
      className: "",
      html:
        '<div class="vehicle-marker' + status + (active ? " active" : "") + '">' +
        '<span class="vm-halo"></span>' + SB.icon("truck") +
        '<span class="vehicle-label">' + SB.esc(vehicle.label) + "</span></div>",
      iconSize: [38, 38],
      iconAnchor: [19, 19],
    });
  }

  function renderVehicles() {
    state.vehicles.forEach((vehicle) => {
      const active = state.startKey === "vehicle:" + vehicle.id;
      let marker = state.vehicleMarkers.get(vehicle.id);
      if (!marker) {
        marker = L.marker([vehicle.latitude, vehicle.longitude], {
          icon: vehicleIcon(vehicle, active),
          zIndexOffset: 900,
        });
        marker.on("click", () => openVehiclePopup(vehicle));
        vehicleLayer.addLayer(marker);
        state.vehicleMarkers.set(vehicle.id, marker);
      } else {
        marker.setLatLng([vehicle.latitude, vehicle.longitude]);
        marker.setIcon(vehicleIcon(vehicle, active));
      }
      marker.setZIndexOffset(active ? 1200 : 900);
    });

    const seen = new Set(state.vehicles.map((v) => v.id));
    state.vehicleMarkers.forEach((marker, id) => {
      if (!seen.has(id)) {
        vehicleLayer.removeLayer(marker);
        state.vehicleMarkers.delete(id);
      }
    });
  }

  function openVehiclePopup(vehicle) {
    const current = state.vehicles.find((v) => v.id === vehicle.id) || vehicle;
    const meta = {
      AVAILABLE: { label: "Available", tone: "ok" },
      ON_ROUTE: { label: "On route", tone: "live" },
      MAINTENANCE: { label: "Maintenance", tone: "warn" },
      OFFLINE: { label: "Offline", tone: "off" },
    }[current.status] || { label: current.status, tone: "off" };

    const html =
      '<div class="vp-pop">' +
      '<div class="vp-pop-head"><span class="vp-ico">' + SB.icon("truck") + "</span>" +
      '<div><strong>' + SB.esc(current.label) + "</strong><span>" + SB.esc(current.registration) + "</span></div>" +
      '<i class="vp-pill ' + meta.tone + '">' + meta.label + "</i></div>" +
      '<div class="vp-pop-grid">' +
      '<div><span>Fuel</span><b>' + Math.round(current.fuelPercent) + "%</b></div>" +
      '<div><span>Odometer</span><b>' + SB.fmt.int(current.odometerKm) + " km</b></div>" +
      '<div><span>Depot</span><b>' + SB.esc(current.depotName || "—") + "</b></div>" +
      "</div>" +
      '<button class="btn btn-primary btn-sm btn-block" id="vpStart">' + SB.icon("route") + " Use as route start</button>" +
      "</div>";

    const marker = state.vehicleMarkers.get(current.id);
    if (!marker) return;
    marker.off("popupopen");
    marker.bindPopup(html, { className: "vehicle-pop", closeButton: true, offset: [0, -18], maxWidth: 280, minWidth: 240 });
    marker.on("popupopen", () => {
      const btn = document.getElementById("vpStart");
      if (btn) {
        btn.addEventListener("click", () => {
          map.closePopup();
          setStart("vehicle:" + current.id, true);
          map.flyTo([current.latitude, current.longitude], Math.max(map.getZoom(), 14.5), { duration: 0.9 });
        });
      }
    });
    marker.openPopup();
  }

  /* ---------------- data ---------------- */
  async function loadBins(fit) {
    try {
      const bins = await SB.api.get("/api/bins");
      state.bins = bins;
      if (fit) fitZones();
      renderBins();
      if (state.selectedBinId && !bins.some((b) => b.id === state.selectedBinId)) closeDrawer();
      populateZones(bins);
      state.lastSync = new Date().toISOString();
      refreshStatusBar();
    } catch (e) {
      if (fit) SB.toast("Could not load dustbins", e.message, "error");
      const bar = byId("mapStatusText");
      if (bar) bar.textContent = "Telemetry unavailable — retrying";
    }
  }

  function populateZones(bins) {
    const select = byId("zoneFilter");
    const zones = Array.from(new Set(bins.map((b) => b.zone).filter(Boolean))).sort();
    const current = select.value;
    select.innerHTML =
      '<option value="ALL">All zones</option>' +
      zones.map((z) => '<option value="' + SB.esc(z) + '">' + SB.esc(z) + "</option>").join("");
    select.value = zones.includes(current) ? current : "ALL";
    state.filters.zone = select.value;
  }

  async function loadVehicles() {
    try {
      state.vehicles = await SB.api.get("/api/vehicles");
      ensureStart();
      renderVehicles();
      if (!byId("vehiclePanel").hidden) renderVehiclePanel();
      refreshStatusBar();
    } catch (e) {
      /* keep the last known fleet */
    }
  }

  function refreshStatusBar() {
    const el = byId("mapStatusText");
    if (!el) return;
    const critical = state.bins.filter((b) => b.status === "CRITICAL").length;
    el.textContent =
      state.bins.length + " bins · " + state.vehicles.length + " vehicles · " +
      critical + " critical · updated " + SB.fmt.timeAgo(state.lastSync);
  }

  /* ---------------- view helpers ---------------- */
  function fitZones() {
    if (!state.bins.length) return;
    const bounds = L.latLngBounds(state.bins.map((b) => [b.latitude, b.longitude]));
    const desktop = window.innerWidth > 1000;
    map.flyToBounds(bounds, {
      duration: reduceMotion ? 0.01 : 1,
      paddingTopLeft: desktop ? [370, 90] : [30, 80],
      paddingBottomRight: desktop ? [80, 90] : [30, 220],
    });
  }

  function focusPoint(lat, lng, zoom) {
    const desktop = window.innerWidth > 1000;
    const point = map.project([lat, lng], zoom);
    const dx = desktop ? 26 : 0;
    const dy = desktop ? 0 : Math.round(window.innerHeight * 0.16);
    const target = map.unproject(point.add([dx, dy]), zoom);
    map.flyTo(target, zoom, { duration: reduceMotion ? 0.01 : 1.15, easeLinearity: 0.2 });
  }

  /* ---------------- selection + drawer ---------------- */
  async function selectBin(id) {
    const bin = state.bins.find((b) => b.id === id);
    if (!bin) return;
    if (state.routeBinId && state.routeBinId !== id) clearRoute();
    state.selectedBinId = id;
    state.optimised = null;
    openDrawer();
    focusPoint(bin.latitude, bin.longitude, Math.max(map.getZoom(), 15.4));
    renderBins();
    await loadDetail(id, false);
  }

  async function loadDetail(id, silent) {
    const drawer = byId("binDrawer");
    if (!silent) {
      drawer.innerHTML =
        '<div class="dr-head dr-head--loading"><div class="dr-top"><span class="dr-code">LOADING</span></div>' +
        '<div class="dr-name">Fetching telemetry…</div></div>' +
        '<div class="dr-body"><div class="skeleton" style="height:96px"></div>' +
        '<div class="skeleton" style="height:64px"></div><div class="skeleton" style="height:120px"></div></div>';
    }
    try {
      const detail = await SB.api.get("/api/bins/" + id);
      if (state.selectedBinId !== id) return;
      if (silent && drawer.contains(document.activeElement) && document.activeElement !== document.body) return;
      state.detail = detail;
      renderDrawer(detail);
    } catch (e) {
      if (!silent) {
        drawer.innerHTML = '<div class="dr-body">' + SB.emptyState("Could not load dustbin", e.message) + "</div>";
      }
    }
  }

  function ringSvg(fill, color) {
    const r = 38;
    const c = 2 * Math.PI * r;
    const offset = c * (1 - Math.min(100, Math.max(0, fill)) / 100);
    return (
      '<svg viewBox="0 0 92 92" class="dr-gauge">' +
      '<circle class="dr-ring-bg" cx="46" cy="46" r="' + r + '"/>' +
      '<circle class="dr-ring-fg" cx="46" cy="46" r="' + r + '" style="stroke:' + color + ";stroke-dasharray:" + c +
      ";stroke-dashoffset:" + offset + '"/></svg>'
    );
  }

  function sparkline(readings) {
    if (!readings || readings.length < 2) {
      return '<div class="dr-spark-empty">Collecting readings…</div>';
    }
    const w = 320;
    const h = 54;
    const values = readings.map((r) => r.fillLevel);
    const step = w / (values.length - 1);
    const points = values.map((v, i) => [i * step, h - (v / 100) * (h - 6) - 3]);
    const line = points.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
    const area = line + " L" + w + " " + h + " L0 " + h + " Z";
    return (
      '<svg viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none">' +
      '<defs><linearGradient id="sparkGrad" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#10b981" stop-opacity="0.3"/>' +
      '<stop offset="100%" stop-color="#10b981" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + area + '" fill="url(#sparkGrad)"/>' +
      '<path d="' + line + '" fill="none" stroke="#059669" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>' +
      "</svg>"
    );
  }

  function renderDrawer(detail) {
    const bin = detail.bin;
    const p = detail.prediction || {};
    const meta = SB.statusMeta(bin.status);
    const waste = SB.wasteMeta(bin.wasteType);
    const drawer = byId("binDrawer");
    const liters = Math.round((bin.fillLevel / 100) * bin.capacityLiters);
    const fillPct = Math.max(1, Math.min(100, bin.fillLevel));
    const etaText = bin.hoursToFull !== null && bin.hoursToFull !== undefined
      ? "Full in " + SB.fmt.hours(bin.hoursToFull)
      : "No overflow predicted";
    const trend = p.trend === "rising_fast" ? "Rising fast" : p.trend === "rising" ? "Rising" : "Steady";

    const alerts = (detail.alerts || [])
      .slice(0, 2)
      .map(
        (a) =>
          '<div class="dr-alert' + (a.severity === "CRITICAL" ? "" : " warn") + '">' +
          SB.icon("alert") + "<span>" + SB.esc(a.message) + "</span></div>"
      )
      .join("");

    const task = detail.activeTask
      ? '<div class="dr-task">' + SB.icon("truck") +
        "<span>Collection <b>#" + detail.activeTask.id + "</b> · " +
        SB.esc(String(detail.activeTask.status).toLowerCase().replace("_", " ")) +
        (detail.activeTask.vehicleLabel ? " · " + SB.esc(detail.activeTask.vehicleLabel) : "") + "</span></div>"
      : "";

    const startOptions =
      state.vehicles
        .map(
          (v) =>
            '<option value="vehicle:' + v.id + '"' + (state.startKey === "vehicle:" + v.id ? " selected" : "") + ">" +
            SB.esc(v.label) + " · " + SB.esc(v.registration) + "</option>"
        )
        .join("") +
      '<option value="depot"' + (state.startKey === "depot" ? " selected" : "") + ">" +
      SB.esc(depot().label) + " (depot)</option>";

    drawer.innerHTML =
      '<div class="dr-head" style="--tone:' + meta.color + '">' +
      '<div class="dr-top">' +
      '<span class="dr-code">' + SB.esc(bin.code) + "</span>" +
      '<span class="dr-status ' + meta.tone + '">' + meta.label + "</span>" +
      '<button class="dr-close" id="drawerClose" aria-label="Close details">' + SB.icon("close") + "</button>" +
      "</div>" +
      '<div class="dr-name">' + SB.esc(bin.name) + "</div>" +
      '<div class="dr-address">' + SB.icon("pin") + "<span>" + SB.esc(bin.address || bin.zone || "") + "</span></div>" +
      '<div class="dr-chiprow">' +
      '<span class="dr-chip">' + SB.esc(bin.zone || "Unzoned") + "</span>" +
      '<span class="dr-chip dr-chip--waste" style="--waste:' + waste.color + '"><i></i>' + waste.label + "</span>" +
      '<span class="dr-chip">' + SB.icon("clock") + " " + SB.fmt.timeAgo(bin.lastReadingAt) + "</span>" +
      "</div>" +
      '<div class="dr-fill">' +
      '<div class="dr-ring">' + ringSvg(bin.fillLevel, meta.color) +
      '<div class="dr-ring-label"><span data-fill-count>0%</span><small>full</small></div></div>' +
      '<div class="dr-fill-meta">' +
      '<span class="k">Current fill</span>' +
      '<span class="v">' + liters + " L <small>of " + bin.capacityLiters + " L</small></span>" +
      '<div class="dr-fill-bar"><span style="width:' + fillPct + "%;background:" + meta.color + '"></span></div>' +
      '<span class="k">Predicted</span><span class="v dr-eta">' + etaText + "</span>" +
      "</div></div></div>" +

      '<div class="dr-body">' +
      '<div class="dr-grid">' +
      '<div class="dr-stat"><span class="k">' + SB.icon("battery") + " Sensor battery</span><span class=\"v\">" +
      bin.batteryPercent + "%</span></div>" +
      '<div class="dr-stat"><span class="k">' + SB.icon("thermo") + "Temperature</span><span class=\"v\">" +
      Math.round(bin.temperatureC) + " °C</span></div>" +
      '<div class="dr-stat"><span class="k">' + SB.icon("clock") + "Last emptied</span><span class=\"v\">" +
      SB.fmt.timeAgo(bin.lastEmptiedAt) + "</span></div>" +
      '<div class="dr-stat"><span class="k">' + SB.icon("refresh") + "Fill rate</span><span class=\"v\">" +
      bin.fillRatePerHour + " %/h</span></div>" +
      "</div>" +

      '<div class="dr-sect">' +
      '<div class="dr-section-title"><span>Overflow prediction</span><span>' +
      (p.confidence ? SB.esc(p.confidence) + " confidence" : "—") + "</span></div>" +
      '<div class="dr-predict">' +
      '<div class="dr-predict-top"><strong>' + etaText + "</strong><span>" + trend + "</span></div>" +
      '<div class="dr-timebar"><span style="width:' + fillPct + "%\"></span><i style=\"left:" + fillPct + '%"></i></div>' +
      '<div class="dr-timebar-scale"><span>Now · ' + Math.round(bin.fillLevel) + "%</span><span>Capacity · 100%</span></div>" +
      "<p>" + (bin.predictedFullAt ? "Reaches capacity around " + SB.fmt.datetime(bin.predictedFullAt) + ". " : "") +
      SB.esc(p.basis || "Prediction from simulated sensor history.") + "</p>" +
      '<div class="dr-spark">' + sparkline(detail.readings) + "</div>" +
      "</div></div>" +

      '<div class="dr-sect dr-route-sect">' +
      '<div class="dr-section-title"><span>Get a collection route</span><span class="dr-route-hint">real road network</span></div>' +
      '<label class="dr-label" for="routeStart">Start from</label>' +
      '<select class="select dr-select" id="routeStart">' + startOptions + "</select>" +
      '<button class="btn btn-primary btn-block dr-route-btn" id="drGetRoute">' + SB.icon("route") +
      "<span>Get route</span></button>" +
      '<div class="drr-slot" id="drRouteResult"></div>' +
      "</div>" +

      (alerts ? '<div class="dr-sect">' + alerts + "</div>" : "") +
      (task ? '<div class="dr-sect">' + task + "</div>" : "") +

      '<div class="dr-actions">' +
      '<button class="btn btn-primary btn-sm" id="drawerDispatch">' + SB.icon("truck") + " Dispatch</button>" +
      '<button class="btn btn-ghost btn-sm" id="drawerEmpty">' + SB.icon("check") + " Mark emptied</button>" +
      "</div>" +

      '<div class="dr-foot">Coordinates ' + bin.latitude.toFixed(5) + ", " + bin.longitude.toFixed(5) +
      " · simulated telemetry every 20 s · last reading " + SB.fmt.timeAgo(bin.lastReadingAt) + ".</div>" +
      "</div>";

    const arc = drawer.querySelector(".dr-ring-fg");
    if (arc) {
      const c = 2 * Math.PI * 38;
      arc.style.strokeDasharray = String(c);
      arc.style.strokeDashoffset = String(c);
      requestAnimationFrame(() => {
        arc.style.strokeDashoffset = String(c * (1 - fillPct / 100));
      });
    }
    const counter = drawer.querySelector("[data-fill-count]");
    if (counter) SB.animateNumber(counter, Math.round(bin.fillLevel), { suffix: "%" });

    byId("drawerClose").addEventListener("click", closeDrawer);
    byId("routeStart").addEventListener("change", (e) => setStart(e.target.value, false));
    byId("drGetRoute").addEventListener("click", () => loadRoute());
    byId("drawerDispatch").addEventListener("click", dispatchCollection);
    byId("drawerEmpty").addEventListener("click", emptySelected);

    if (state.route && state.routeBinId === bin.id) {
      renderRouteResult(state.route, bin, state.routeStart || startDescriptor());
    }
  }

  function openDrawer() {
    const drawer = byId("binDrawer");
    drawer.classList.add("open");
    drawer.setAttribute("aria-hidden", "false");
    byId("mapMain").classList.add("drawer-open");
  }

  function closeDrawer() {
    const drawer = byId("binDrawer");
    drawer.classList.remove("open");
    drawer.setAttribute("aria-hidden", "true");
    byId("mapMain").classList.remove("drawer-open");
    state.selectedBinId = null;
    state.detail = null;
    clearRoute();
    renderBins();
  }

  /* ---------------- routing ---------------- */
  function clearRouteVisuals() {
    revealToken += 1;
    pulseToken += 1;
    if (revealRAF) cancelAnimationFrame(revealRAF);
    if (pulseRAF) cancelAnimationFrame(pulseRAF);
    revealRAF = 0;
    pulseRAF = 0;
    if (routeGroup) routeGroup.clearLayers();
    if (stopLayer) stopLayer.clearLayers();
    if (destLayer) destLayer.clearLayers();
  }

  function clearRoute() {
    clearRouteVisuals();
    state.route = null;
    state.routeBinId = null;
    state.routeStart = null;
    const card = byId("routeCard");
    if (card) {
      card.hidden = true;
      card.innerHTML = "";
    }
    const slot = byId("drRouteResult");
    if (slot) slot.innerHTML = "";
    byId("mapPanel").classList.remove("has-route");
  }

  function revealPolyline(polyline, points, duration, done) {
    if (reduceMotion || document.hidden || duration <= 0 || points.length < 3) {
      polyline.setLatLngs(points);
      done();
      return;
    }
    const token = ++revealToken;
    const started = performance.now();
    let settled = false;

    function settle() {
      if (settled || token !== revealToken) return;
      settled = true;
      polyline.setLatLngs(points);
      done();
    }

    // animation frames are paused in occluded tabs — never leave a half-drawn route
    setTimeout(settle, duration + 260);

    function step(now) {
      if (token !== revealToken || settled) return;
      const t = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const count = Math.max(2, Math.round(points.length * eased));
      polyline.setLatLngs(points.slice(0, count));
      if (t < 1) revealRAF = requestAnimationFrame(step);
      else settle();
    }
    revealRAF = requestAnimationFrame(step);
  }

  function startPulse(points, accent) {
    stopPulseMarker();
    const pulse = L.marker(points[0], {
      icon: L.divIcon({
        className: "",
        html: '<span class="route-pulse" style="--tone:' + accent + '"></span>',
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      }),
      interactive: false,
      zIndexOffset: 1500,
    }).addTo(routeGroup);

    if (reduceMotion) return;
    const segments = [];
    let total = 0;
    for (let i = 1; i < points.length; i++) {
      const distance = map.distance(points[i - 1], points[i]);
      segments.push({ a: points[i - 1], b: points[i], d: distance, at: total });
      total += distance;
    }
    if (!total) return;

    const token = ++pulseToken;
    const loop = 8000;
    const pause = 1400;
    const started = performance.now();

    function pointAt(distance) {
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        if (distance <= seg.at + seg.d) {
          const f = seg.d ? (distance - seg.at) / seg.d : 0;
          return L.latLng(
            seg.a.lat + (seg.b.lat - seg.a.lat) * f,
            seg.a.lng + (seg.b.lng - seg.a.lng) * f
          );
        }
      }
      return points[points.length - 1];
    }

    function frame(now) {
      if (token !== pulseToken) return;
      const elapsed = (now - started) % (loop + pause);
      const t = Math.min(1, elapsed / loop);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      pulse.setLatLng(pointAt(total * eased));
      pulseRAF = requestAnimationFrame(frame);
    }
    pulseRAF = requestAnimationFrame(frame);
  }

  function stopPulseMarker() {
    pulseToken += 1;
    if (pulseRAF) cancelAnimationFrame(pulseRAF);
    pulseRAF = 0;
  }

  function drawRoute(route, bin, animate) {
    clearRouteVisuals();
    const points = (route.geometry || []).map((p) => L.latLng(p[0], p[1]));
    if (points.length < 2) return;
    const accent = route.source === "OSRM" ? "#34d399" : "#7dd3fc";

    L.polyline(points, {
      color: "#03140e", weight: 13, opacity: 0.9, lineCap: "round", lineJoin: "round", interactive: false,
    }).addTo(routeGroup);
    L.polyline(points, {
      color: accent, weight: 19, opacity: 0.16, lineCap: "round", lineJoin: "round",
      className: "route-glow", interactive: false,
    }).addTo(routeGroup);

    const main = L.polyline(points.slice(0, 2), {
      color: accent, weight: 4.6, opacity: 1, lineCap: "round", lineJoin: "round",
      className: "route-main", interactive: false,
    }).addTo(routeGroup);

    if (bin) {
      L.marker([bin.latitude, bin.longitude], {
        icon: L.divIcon({
          className: "",
          html: '<span class="route-dest" style="--tone:' + accent + '"><i></i><i></i></span>',
          iconSize: [70, 70],
          iconAnchor: [35, 35],
        }),
        interactive: false,
        zIndexOffset: 700,
      }).addTo(destLayer);
    }

    revealPolyline(main, points, animate === false ? 0 : 1050, () => {
      L.polyline(points, {
        color: "#eafff5", weight: 2.2, opacity: 0.6, dashArray: "1 15", lineCap: "round",
        className: "route-flow", interactive: false,
      }).addTo(routeGroup);
      startPulse(points, accent);
    });
  }

  function fitRoute(route) {
    const points = (route.geometry || []).map((p) => [p[0], p[1]]);
    if (!points.length) return;
    const desktop = window.innerWidth > 1000;
    map.flyToBounds(L.latLngBounds(points), {
      duration: reduceMotion ? 0.01 : 1.1,
      paddingTopLeft: desktop ? [370, 100] : [26, 90],
      paddingBottomRight: desktop ? [430, 100] : [26, 280],
      maxZoom: 16.5,
    });
  }

  async function loadRoute() {
    const bin = state.bins.find((b) => b.id === state.selectedBinId);
    if (!bin) return;
    const start = startDescriptor();
    const button = byId("drGetRoute");
    const slot = byId("drRouteResult");

    if (button) {
      button.disabled = true;
      button.classList.add("is-busy");
      button.innerHTML = '<span class="spinner"></span><span>Calculating route…</span>';
    }
    if (slot) {
      slot.innerHTML = '<div class="drr-loading"><span class="spinner"></span> Searching the fastest road route…</div>';
    }

    const query =
      "/api/routes/plan?toBinId=" + bin.id +
      (start.kind === "vehicle"
        ? "&vehicleId=" + start.id
        : "&fromLat=" + depot().latitude + "&fromLng=" + depot().longitude);

    try {
      const route = await SB.api.get(query);
      state.route = route;
      state.routeBinId = bin.id;
      state.routeStart = start;
      state.optimised = null;
      drawRoute(route, bin, true);
      fitRoute(route);
      renderRouteCard(route, bin, start);
      renderRouteResult(route, bin, start);
      byId("mapPanel").classList.add("has-route");
      SB.toast(
        "Route ready",
        SB.fmt.distance(route.distanceKm) + " · " + SB.fmt.duration(route.durationMinutes) + " from " + start.label
      );
    } catch (e) {
      if (slot) {
        slot.innerHTML =
          '<div class="drr-error">' + SB.icon("alert") + "<span>Could not calculate the route: " + SB.esc(e.message) + "</span></div>";
      }
      SB.toast("Route unavailable", e.message, "error");
    } finally {
      const current = byId("drGetRoute");
      if (current) {
        current.disabled = false;
        current.classList.remove("is-busy");
        current.innerHTML = SB.icon("route") + "<span>Get route</span>";
      }
    }
  }

  function renderRouteResult(route, bin, start) {
    const slot = byId("drRouteResult");
    if (!slot) return;
    const arrival = new Date(Date.now() + (Number(route.durationMinutes) || 0) * 60000);
    const live = route.source === "OSRM";
    slot.innerHTML =
      '<div class="drr">' +
      '<div class="drr-head"><span class="drr-dot"></span><b>Route ready</b>' +
      '<span class="drr-src' + (live ? " live" : "") + '">' + (live ? "OSRM · live" : "Estimated") + "</span></div>" +
      '<div class="drr-metrics">' +
      '<div><span>Distance</span><strong>' + SB.fmt.distance(route.distanceKm) + "</strong></div>" +
      '<div><span>Drive time</span><strong>' + SB.fmt.duration(route.durationMinutes) + "</strong></div>" +
      '<div><span>Arrive</span><strong>' + SB.fmt.clock(arrival.toISOString()) + "</strong></div>" +
      "</div>" +
      '<div class="drr-from">' + SB.icon("truck") + "<span>From <b>" + SB.esc(start.label) + "</b>" +
      (start.sub ? " · " + SB.esc(start.sub) : "") + " to <b>" + SB.esc(bin.code) + "</b></span></div>" +
      '<div class="drr-actions">' +
      '<button class="link-btn" id="drrReplay">Replay animation</button>' +
      '<button class="link-btn link-btn--danger" id="drrClear">Clear route</button>' +
      "</div></div>";

    const replay = byId("drrReplay");
    if (replay) replay.addEventListener("click", () => {
      drawRoute(route, bin, true);
      fitRoute(route);
    });
    const clear = byId("drrClear");
    if (clear) clear.addEventListener("click", clearRoute);
  }

  function renderRouteCard(route, bin, start) {
    const card = byId("routeCard");
    if (!card) return;
    card.hidden = false;
    const source = route.source === "OSRM" ? "OSRM live" : "Estimated";
    card.innerHTML =
      '<div class="rc-top"><span>' + (route.mode === "optimized" ? "Optimised run" : "Collection route") + "</span>" +
      '<span class="rc-src">' + source + '</span>' +
      '<button class="rc-close" id="rcClose" aria-label="Clear route">' + SB.icon("close") + "</button></div>" +
      '<div class="rc-route">' +
      '<div class="rc-node">' + SB.icon("truck") + "<span>" + SB.esc(start.label) + "</span></div>" +
      '<div class="rc-dash"></div>' +
      '<div class="rc-node"><span>' + SB.esc(bin ? bin.code : "Destination") + "</span></div>" +
      "</div>" +
      '<div class="rc-metrics">' +
      '<div class="rc-metric"><span>Distance</span><strong>' + SB.fmt.distance(route.distanceKm) + "</strong></div>" +
      '<div class="rc-metric"><span>Travel time</span><strong>' + SB.fmt.duration(route.durationMinutes) + "</strong></div>" +
      '<div class="rc-metric"><span>Stops</span><strong>' + (route.stops && route.stops.length ? route.stops.length : 1) + "</strong></div>" +
      "</div>" +
      '<div class="rc-note">' + SB.esc(route.note || "") + "</div>" +
      '<div class="rc-actions">' +
      '<button class="btn btn-primary btn-sm" id="rcDispatch">' + SB.icon("truck") + " Start collection</button>" +
      '<button class="btn btn-ghost--light btn-sm" id="rcReplay">Replay</button>' +
      "</div>";

    byId("rcClose").addEventListener("click", clearRoute);
    byId("rcDispatch").addEventListener("click", dispatchCollection);
    byId("rcReplay").addEventListener("click", () => {
      drawRoute(route, bin, true);
      fitRoute(route);
    });
  }

  /* ---------------- optimise ---------------- */
  async function optimiseRoute() {
    const button = byId("optimiseBtn");
    button.disabled = true;
    button.classList.add("is-busy");
    button.innerHTML = '<span class="spinner"></span><span>Building route…</span>';
    try {
      const route = await SB.api.get(
        "/api/routes/optimize?limit=6" + (state.selectedVehicleId ? "&vehicleId=" + state.selectedVehicleId : "")
      );
      if (!route.stops || !route.stops.length) {
        SB.toast("Nothing to optimise", route.note || "No bins need collection right now.");
        return;
      }
      state.optimised = route;
      clearRouteVisuals();
      const last = route.stops[route.stops.length - 1];
      drawRoute(route, { latitude: last.latitude, longitude: last.longitude }, true);
      stopLayer.clearLayers();

      route.stops.forEach((stop) => {
        L.marker([stop.latitude, stop.longitude], {
          icon: L.divIcon({
            className: "",
            html: '<div class="stop-badge">' + stop.order + "</div>",
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          }),
          zIndexOffset: 950,
        })
          .bindTooltip(stop.order + ". " + SB.esc(stop.code) + " · " + Math.round(stop.fillLevel) + "%", {
            direction: "top",
            offset: [0, -12],
          })
          .addTo(stopLayer);
      });

      fitRoute(route);

      const card = byId("routeCard");
      card.hidden = false;
      card.innerHTML =
        '<div class="rc-top"><span>Optimised run</span><span class="rc-src">Nearest neighbour</span>' +
        '<button class="rc-close" id="rcClose" aria-label="Clear route">' + SB.icon("close") + "</button></div>" +
        '<div class="rc-route"><div class="rc-node">' + SB.icon("truck") + "<span>" +
        SB.esc(route.from.label.split("·")[0].trim()) + '</span></div><div class="rc-dash"></div>' +
        '<div class="rc-node"><span>' + route.stops.length + " stops</span></div></div>" +
        '<div class="rc-metrics">' +
        '<div class="rc-metric"><span>Distance</span><strong>' + SB.fmt.distance(route.distanceKm) + "</strong></div>" +
        '<div class="rc-metric"><span>Duration</span><strong>' + SB.fmt.duration(route.durationMinutes) + "</strong></div>" +
        '<div class="rc-metric"><span>Stops</span><strong>' + route.stops.length + "</strong></div>" +
        "</div>" +
        '<div class="rc-note">' + SB.esc(route.note || "") + "</div>" +
        '<div class="rc-actions"><a class="btn btn-primary btn-sm" href="/collections">Open collections</a>' +
        '<button class="btn btn-ghost--light btn-sm" id="rcClear2">Clear</button></div>' +
        '<div class="rc-stops">' +
        route.stops.map((s) => '<span><i>' + s.order + "</i>" + SB.esc(s.code) + " · " + Math.round(s.fillLevel) + "%</span>").join("") +
        "</div>";

      byId("rcClose").addEventListener("click", clearRoute);
      byId("rcClear2").addEventListener("click", clearRoute);
      SB.toast("Route optimised", route.stops.length + " stops · " + SB.fmt.distance(route.distanceKm));
    } catch (e) {
      SB.toast("Could not optimise route", e.message, "error");
    } finally {
      button.disabled = false;
      button.classList.remove("is-busy");
      button.innerHTML = SB.icon("route") + "<span>Optimise morning route</span>";
    }
  }

  /* ---------------- actions ---------------- */
  async function dispatchCollection() {
    if (!state.selectedBinId) return;
    const bin = state.bins.find((b) => b.id === state.selectedBinId);
    const start = startDescriptor();
    const vehicleId = start.kind === "vehicle" ? start.id : state.selectedVehicleId;
    try {
      const task = await SB.api.post("/api/collections", { binId: state.selectedBinId, vehicleId: vehicleId });
      await SB.api.post("/api/collections/" + task.id + "/start");
      SB.toast("Collection dispatched", bin.code + " assigned to " + (task.vehicleLabel || "a vehicle"));
      await Promise.all([loadBins(false), loadVehicles()]);
      await loadDetail(state.selectedBinId, false);
    } catch (e) {
      SB.toast("Dispatch failed", e.message, "error");
    }
  }

  async function emptySelected() {
    if (!state.selectedBinId) return;
    try {
      await SB.api.post("/api/bins/" + state.selectedBinId + "/empty", {});
      SB.toast("Dustbin marked emptied", "Fill level reset and alerts resolved.");
      await loadBins(false);
      await loadDetail(state.selectedBinId, false);
      if (state.routeBinId === state.selectedBinId) await loadRoute();
    } catch (e) {
      SB.toast("Could not update dustbin", e.message, "error");
    }
  }

  /* ---------------- vehicle + style panels ---------------- */
  function setStart(key, fly) {
    state.startKey = key;
    if (key.indexOf("vehicle:") === 0) {
      state.selectedVehicleId = Number(key.split(":")[1]);
      const vehicle = state.vehicles.find((v) => v.id === state.selectedVehicleId);
      if (vehicle && fly) map.flyTo([vehicle.latitude, vehicle.longitude], Math.max(map.getZoom(), 14.5), { duration: 0.9 });
    } else {
      const d = depot();
      if (fly) map.flyTo([d.latitude, d.longitude], Math.max(map.getZoom(), 14), { duration: 0.9 });
    }
    renderVehicles();
    const select = byId("routeStart");
    if (select) select.value = key;
    if (state.selectedBinId) loadRoute();
    else if (state.vehicles.length) SB.toast("Route start updated", startDescriptor().label + " is now the route start.");
  }

  function toggleDock(id) {
    const panel = byId(id);
    const other = id === "vehiclePanel" ? byId("stylePanel") : byId("vehiclePanel");
    other.hidden = true;
    panel.hidden = !panel.hidden;
    if (!panel.hidden) {
      if (id === "vehiclePanel") renderVehiclePanel();
      else renderStylePanel();
    }
  }

  function renderVehiclePanel() {
    const panel = byId("vehiclePanel");
    panel.innerHTML =
      '<div class="dock-head"><span>Vehicle locations</span><button class="dock-close" data-close="vehiclePanel" aria-label="Close">' +
      SB.icon("close") + "</button></div>" +
      '<div class="dock-sub">Pick the vehicle that should start the collection run.</div>' +
      '<div class="vp-list">' +
      state.vehicles
        .map((v) => {
          const labels = { AVAILABLE: "Available", ON_ROUTE: "On route", MAINTENANCE: "Maintenance", OFFLINE: "Offline" };
          const tone = v.status === "ON_ROUTE" ? "live" : v.status === "MAINTENANCE" ? "warn" : v.status === "OFFLINE" ? "off" : "ok";
          return (
            '<button class="vp-item' + (state.startKey === "vehicle:" + v.id ? " active" : "") + '" data-vehicle="' + v.id + '">' +
            '<span class="vp-ico">' + SB.icon("truck") + "</span>" +
            '<span class="vp-body"><span class="vp-name">' + SB.esc(v.label) +
            '<i class="vp-pill ' + tone + '">' + (labels[v.status] || v.status) + "</i></span>" +
            '<span class="vp-meta">' + SB.esc(v.registration) + " · " + SB.esc(v.depotName || "") + "</span>" +
            '<span class="vp-fuel"><span style="width:' + Math.round(v.fuelPercent) + '%"></span></span>' +
            "</span></button>"
          );
        })
        .join("") +
      '<button class="vp-item depot' + (state.startKey === "depot" ? " active" : "") + '" data-depot="1">' +
      '<span class="vp-ico">' + SB.icon("pin") + "</span>" +
      '<span class="vp-body"><span class="vp-name">' + SB.esc(depot().label) + "</span>" +
      '<span class="vp-meta">Central depot · default route start</span></span></button>' +
      "</div>";

    panel.querySelectorAll("[data-close]").forEach((b) =>
      b.addEventListener("click", () => {
        panel.hidden = true;
      })
    );
    panel.querySelectorAll("[data-vehicle]").forEach((el) =>
      el.addEventListener("click", () => {
        setStart("vehicle:" + el.getAttribute("data-vehicle"), true);
        renderVehiclePanel();
      })
    );
    const depotBtn = panel.querySelector("[data-depot]");
    if (depotBtn) {
      depotBtn.addEventListener("click", () => {
        setStart("depot", true);
        renderVehiclePanel();
      });
    }
  }

  function renderStylePanel() {
    const panel = byId("stylePanel");
    if (!panel) return;
    panel.innerHTML =
      '<div class="dock-head"><span>Map appearance</span><button class="dock-close" data-close="stylePanel" aria-label="Close">' +
      SB.icon("close") + "</button></div>" +
      '<div class="theme-grid">' +
      Object.keys(THEMES)
        .map((key) => {
          const theme = THEMES[key];
          return (
            '<button class="theme-card' + (state.theme === key ? " active" : "") + '" data-theme="' + key + '">' +
            '<span class="theme-swatch ' + key + '"></span>' +
            '<span class="theme-name">' + theme.label + "</span>" +
            '<span class="theme-hint">' + theme.hint + "</span></button>"
          );
        })
        .join("") +
      "</div>" +
      '<div class="sp-key">' +
      '<div class="sp-row"><label for="spProvider">Provider</label>' +
      '<select id="spProvider" class="select">' +
      '<option value="mapbox"' + (state.provider === "mapbox" ? " selected" : "") + ">Mapbox</option>" +
      '<option value="maptiler"' + (state.provider === "maptiler" ? " selected" : "") + ">MapTiler</option>" +
      "</select></div>" +
      '<div class="sp-row"><label for="spKey">Access token (optional)</label></div>' +
      '<div class="sp-key-row"><input id="spKey" type="password" spellcheck="false" autocomplete="off" placeholder="pk.…" value="' +
      SB.esc(state.key) + '" /><button id="spSave" class="btn btn-primary btn-sm">Apply</button></div>' +
      '<p class="sp-hint">' +
      (state.cfg.keyConfigured
        ? "A key is configured on the server through <code>SMARTBIN_MAP_KEY</code>. Applying one here overrides it for this browser only."
        : "No key needed — the map runs on OpenStreetMap tiles. Add <code>SMARTBIN_MAP_KEY</code> or paste a token here for Mapbox/MapTiler styling.") +
      "</p>" +
      '<div class="sp-status ' + (state.key ? "ok" : "") + '">' +
      (state.key ? "Premium tiles active · " + state.provider : "OpenStreetMap tiles · no key required") + "</div>" +
      '<a class="sp-link" href="' + SB.esc(state.cfg.dashboardUrl || "https://account.mapbox.com/access-tokens/") +
      '" target="_blank" rel="noopener">Get a free key in the provider dashboard →</a>' +
      "</div>";

    panel.querySelectorAll("[data-close]").forEach((b) =>
      b.addEventListener("click", () => {
        panel.hidden = true;
      })
    );
    panel.querySelectorAll("[data-theme]").forEach((el) =>
      el.addEventListener("click", () => {
        state.theme = el.getAttribute("data-theme");
        applyTheme();
        SB.toast("Map style", (THEMES[state.theme] || THEMES.midnight).label + " applied");
      })
    );
    byId("spProvider").addEventListener("change", (e) => {
      state.provider = e.target.value;
      if (state.key) applyKey(state.provider, state.key);
    });
    byId("spSave").addEventListener("click", () => {
      const input = byId("spKey");
      const value = (input.value || "").trim();
      if (!value) {
        applyKey(byId("spProvider").value, "");
        return;
      }
      if (!/^[A-Za-z0-9._-]{12,}$/.test(value)) {
        SB.toast("Key looks incomplete", "Paste the full public token from the provider dashboard.", "error");
        return;
      }
      applyKey(byId("spProvider").value, value);
    });
  }

  function applyKey(provider, key) {
    state.provider = provider || "mapbox";
    state.key = (key || "").trim();
    fallbackUsed = false;
    state.tilesFailed = false;
    localStorage.setItem(LS.provider, state.provider);
    if (state.key) localStorage.setItem(LS.key, state.key);
    else localStorage.removeItem(LS.key);
    applyTheme();
    if (state.key) {
      SB.toast("Map key applied", "Loading " + (THEMES[state.theme] || THEMES.midnight).label + " tiles from " + state.provider + ".");
    } else {
      SB.toast("Key cleared", "OpenStreetMap tiles are active again.");
    }
  }

  /* ---------------- controls ---------------- */
  function wireControls() {
    byId("zoomIn").addEventListener("click", () => map.zoomIn(0.75));
    byId("zoomOut").addEventListener("click", () => map.zoomOut(0.75));
    byId("recenterBtn").addEventListener("click", (e) => {
      e.currentTarget.classList.add("flash");
      setTimeout(() => e.currentTarget.classList.remove("flash"), 450);
      fitZones();
    });

    byId("tileToggle").addEventListener("click", () => toggleDock("stylePanel"));
    byId("vehicleBtn").addEventListener("click", () => toggleDock("vehiclePanel"));

    byId("criticalBtn").addEventListener("click", () => {
      const active = state.filters.status === "CRITICAL";
      state.filters.status = active ? "ALL" : "CRITICAL";
      byId("criticalBtn").classList.toggle("active", !active);
      byId("statusChips").querySelectorAll(".mp-chip").forEach((chip) => {
        chip.classList.toggle("active", chip.getAttribute("data-status") === state.filters.status);
      });
      renderBins();
      const critical = state.bins.filter((b) => b.status === "CRITICAL");
      if (!active && critical.length) {
        map.flyToBounds(L.latLngBounds(critical.map((b) => [b.latitude, b.longitude])), {
          padding: [100, 100], maxZoom: 14.5, duration: 0.9,
        });
      }
    });

    byId("optimiseBtn").addEventListener("click", optimiseRoute);

    byId("statusChips").addEventListener("click", (e) => {
      const chip = e.target.closest("[data-status]");
      if (!chip) return;
      byId("statusChips").querySelectorAll(".mp-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.filters.status = chip.getAttribute("data-status");
      byId("criticalBtn").classList.toggle("active", state.filters.status === "CRITICAL");
      renderBins();
    });

    const search = byId("binSearch");
    search.addEventListener(
      "input",
      SB.debounce((e) => {
        state.filters.q = e.target.value.trim();
        byId("searchClear").hidden = !state.filters.q;
        renderBins();
      }, 170)
    );
    byId("searchClear").addEventListener("click", () => {
      search.value = "";
      state.filters.q = "";
      byId("searchClear").hidden = true;
      renderBins();
      search.focus();
    });

    byId("zoneFilter").addEventListener("change", (e) => {
      state.filters.zone = e.target.value;
      renderBins();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      const stylePanel = byId("stylePanel");
      const vehiclePanel = byId("vehiclePanel");
      if (!stylePanel.hidden || !vehiclePanel.hidden) {
        stylePanel.hidden = true;
        vehiclePanel.hidden = true;
        return;
      }
      if (state.selectedBinId) closeDrawer();
    });

    document.addEventListener("click", (e) => {
      ["stylePanel", "vehiclePanel"].forEach((id) => {
        const panel = byId(id);
        if (panel.hidden) return;
        if (panel.contains(e.target)) return;
        if (e.target.closest("#tileToggle") || e.target.closest("#vehicleBtn")) return;
        panel.hidden = true;
      });
    });

    window.addEventListener("resize", () => map.invalidateSize());
  }

  /* ---------------- live refresh ---------------- */
  async function refreshLive() {
    await Promise.all([loadBins(false), loadVehicles()]);
    if (state.selectedBinId) await loadDetail(state.selectedBinId, true);
  }

  /* ---------------- boot ---------------- */
  (async function boot() {
    try {
      const cfg = await SB.api.get("/api/config/map");
      if (cfg && typeof cfg === "object") {
        state.cfg = Object.assign({}, state.cfg, cfg);
        if (!localStorage.getItem(LS.provider) && cfg.provider) state.provider = cfg.provider;
        if (!localStorage.getItem(LS.key) && cfg.apiKey) state.key = cfg.apiKey;
      }
    } catch (e) {
      /* defaults keep the map usable */
    }

    createMap();
    wireControls();
    await Promise.all([loadBins(false), loadVehicles()]);
    setTimeout(() => {
      map.invalidateSize();
      fitZones();
    }, 200);
    renderBins();

    const requested = new URLSearchParams(location.search).get("bin");
    if (requested) {
      const id = Number(requested);
      if (state.bins.some((b) => b.id === id)) setTimeout(() => selectBin(id), 520);
    }

    setInterval(refreshLive, 20000);
  })();
})();
