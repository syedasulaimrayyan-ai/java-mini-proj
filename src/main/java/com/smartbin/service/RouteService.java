package com.smartbin.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartbin.domain.Bin;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Driving routes are requested from the public OSRM demo server (real road network).
 * When OSRM is unreachable the service degrades gracefully to a geometry-aware
 * estimate so the navigation experience keeps working offline.
 */
@Service
public class RouteService {

    private static final Logger log = LoggerFactory.getLogger(RouteService.class);
    private static final double ROAD_FACTOR = 1.32;
    private static final double URBAN_SPEED_KMH = 26.0;
    private static final long CACHE_TTL_SECONDS = 900;

    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();
    private final ObjectMapper mapper;
    private final Map<String, CacheEntry> cache = new ConcurrentHashMap<>();

    @Value("${smartbin.routing.osrm-base-url:https://router.project-osrm.org}")
    private String osrmBaseUrl;

    @Value("${smartbin.routing.osrm-enabled:true}")
    private boolean osrmEnabled;

    @Value("${smartbin.routing.timeout-ms:4000}")
    private long timeoutMs;

    public RouteService(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    public record Leg(double distanceKm, double durationMinutes, List<double[]> geometry, String source) {
    }

    public record OptimizedStop(Bin bin, int order, double legDistanceKm, double cumulativeKm, double etaMinutes) {
    }

    public record Optimization(List<OptimizedStop> stops, List<double[]> geometry, double totalDistanceKm,
                               double totalDurationMinutes, double naiveDistanceKm) {
    }

    private record CacheEntry(Leg leg, Instant storedAt) {
    }

    /* ------------------------------ single leg ------------------------------ */

    public Leg route(double fromLat, double fromLng, double toLat, double toLng) {
        double direct = haversineKm(fromLat, fromLng, toLat, toLng);
        if (direct < 0.02) {
            return new Leg(0, 0, List.of(new double[]{fromLat, fromLng}, new double[]{toLat, toLng}), "LOCAL");
        }

        String key = key(fromLat, fromLng, toLat, toLng);
        CacheEntry entry = cache.get(key);
        if (entry != null && Duration.between(entry.storedAt(), Instant.now()).getSeconds() < CACHE_TTL_SECONDS) {
            return entry.leg();
        }

        Leg leg = osrmEnabled ? tryOsrm(fromLat, fromLng, toLat, toLng) : null;
        if (leg == null) {
            leg = estimatedLeg(fromLat, fromLng, toLat, toLng);
        }

        if (cache.size() > 600) {
            cache.clear();
        }
        cache.put(key, new CacheEntry(leg, Instant.now()));
        return leg;
    }

    private Leg tryOsrm(double fromLat, double fromLng, double toLat, double toLng) {
        try {
            String url = String.format("%s/route/v1/driving/%s,%s;%s,%s?overview=full&geometries=geojson&steps=false",
                    osrmBaseUrl.replaceAll("/$", ""), fromLng, fromLat, toLng, toLat);
            HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofMillis(timeoutMs))
                    .header("User-Agent", "SmartBin/1.0 (city waste management demo)")
                    .GET()
                    .build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                return null;
            }
            JsonNode root = mapper.readTree(response.body());
            JsonNode route = root.path("routes").path(0);
            if (route.isMissingNode()) {
                return null;
            }
            double distanceKm = route.path("distance").asDouble() / 1000.0;
            double durationMinutes = route.path("duration").asDouble() / 60.0;

            List<double[]> geometry = new ArrayList<>();
            for (JsonNode coordinate : route.path("geometry").path("coordinates")) {
                geometry.add(new double[]{coordinate.get(1).asDouble(), coordinate.get(0).asDouble()});
            }
            if (geometry.size() < 2) {
                return null;
            }
            return new Leg(round2(distanceKm), round1(durationMinutes), geometry, "OSRM");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return null;
        } catch (Exception e) {
            log.debug("OSRM routing unavailable: {}", e.getMessage());
            return null;
        }
    }

    /** Curved, road-factor adjusted estimate used when the routing service cannot be reached. */
    private Leg estimatedLeg(double fromLat, double fromLng, double toLat, double toLng) {
        double direct = haversineKm(fromLat, fromLng, toLat, toLng);
        double distanceKm = direct * ROAD_FACTOR;
        double durationMinutes = distanceKm / URBAN_SPEED_KMH * 60 + 2.5;

        double dLat = toLat - fromLat;
        double dLng = toLng - fromLng;
        // perpendicular offset gives the polyline a street-like bend instead of a ruler line
        double offsetLat = -dLng * 0.16;
        double offsetLng = dLat * 0.16;

        int segments = 28;
        List<double[]> geometry = new ArrayList<>(segments + 1);
        for (int i = 0; i <= segments; i++) {
            double t = i / (double) segments;
            double bow = Math.sin(Math.PI * t);
            double jitter = Math.sin(Math.PI * t * 3) * 0.02 * bow;
            double lat = fromLat + dLat * t + offsetLat * bow + offsetLng * jitter;
            double lng = fromLng + dLng * t + offsetLng * bow - offsetLat * jitter;
            geometry.add(new double[]{lat, lng});
        }
        return new Leg(round2(distanceKm), round1(durationMinutes), geometry, "ESTIMATED");
    }

    /* ------------------------------ optimization ------------------------------ */

    /**
     * Nearest-neighbour route optimisation: always drive to the closest remaining stop.
     * Returns the ordered stops plus one continuous polyline for the map.
     */
    public Optimization optimize(double startLat, double startLng, List<Bin> candidates) {
        List<Bin> remaining = new ArrayList<>(candidates);
        List<OptimizedStop> ordered = new ArrayList<>();
        List<double[]> geometry = new ArrayList<>();
        geometry.add(new double[]{startLat, startLng});

        double cursorLat = startLat;
        double cursorLng = startLng;
        double cumulative = 0;
        double elapsed = 0;
        int index = 1;

        while (!remaining.isEmpty()) {
            Bin nearest = null;
            double best = Double.MAX_VALUE;
            for (Bin bin : remaining) {
                double d = haversineKm(cursorLat, cursorLng, bin.getLatitude(), bin.getLongitude());
                if (d < best) {
                    best = d;
                    nearest = bin;
                }
            }
            remaining.remove(nearest);
            double legKm = haversineKm(cursorLat, cursorLng, nearest.getLatitude(), nearest.getLongitude()) * ROAD_FACTOR;
            cumulative += legKm;
            elapsed += legKm / URBAN_SPEED_KMH * 60 + 3;
            ordered.add(new OptimizedStop(nearest, index++, round2(legKm), round2(cumulative), Math.round(elapsed)));

            appendCurved(geometry, cursorLat, cursorLng, nearest.getLatitude(), nearest.getLongitude());
            cursorLat = nearest.getLatitude();
            cursorLng = nearest.getLongitude();
        }

        double naive = naiveDistance(startLat, startLng, candidates);
        return new Optimization(ordered, geometry, round2(cumulative), Math.round(elapsed), round2(naive));
    }

    private void appendCurved(List<double[]> geometry, double fromLat, double fromLng, double toLat, double toLng) {
        double dLat = toLat - fromLat;
        double dLng = toLng - fromLng;
        double offsetLat = -dLng * 0.1;
        double offsetLng = dLat * 0.1;
        int segments = 16;
        for (int i = 1; i <= segments; i++) {
            double t = i / (double) segments;
            double bow = Math.sin(Math.PI * t);
            geometry.add(new double[]{
                    fromLat + dLat * t + offsetLat * bow,
                    fromLng + dLng * t + offsetLng * bow
            });
        }
    }

    private double naiveDistance(double startLat, double startLng, List<Bin> bins) {
        double total = 0;
        double lat = startLat;
        double lng = startLng;
        for (Bin bin : bins) {
            total += haversineKm(lat, lng, bin.getLatitude(), bin.getLongitude()) * ROAD_FACTOR;
            lat = bin.getLatitude();
            lng = bin.getLongitude();
        }
        return total;
    }

    /* ------------------------------ helpers ------------------------------ */

    public static double haversineKm(double lat1, double lon1, double lat2, double lon2) {
        double earthRadius = 6371.0;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        double c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return earthRadius * c;
    }

    private String key(double aLat, double aLng, double bLat, double bLng) {
        return String.format("%.4f,%.4f|%.4f,%.4f", aLat, aLng, bLat, bLng);
    }

    private double round1(double v) {
        return Math.round(v * 10) / 10.0;
    }

    private double round2(double v) {
        return Math.round(v * 100) / 100.0;
    }

    @SuppressWarnings("unused")
    private Set<String> sourcesSeen() {
        Set<String> seen = new LinkedHashSet<>();
        cache.values().forEach(e -> seen.add(e.leg().source()));
        return seen;
    }
}
