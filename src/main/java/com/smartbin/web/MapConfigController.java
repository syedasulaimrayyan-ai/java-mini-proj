package com.smartbin.web;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Public map configuration for the Leaflet client.
 *
 * <p>The map token is a browser-side key: it has to reach the map page to load tiles.
 * It is read from {@code SMARTBIN_MAP_KEY} so it never lives in the repository, and it
 * must be restricted to this deployment's origin in the provider dashboard.</p>
 */
@RestController
@RequestMapping("/api/config")
public class MapConfigController {

    @Value("${smartbin.city.name:Bengaluru}")
    private String city;

    @Value("${smartbin.map.provider:mapbox}")
    private String provider;

    @Value("${smartbin.map.api-key:}")
    private String apiKey;

    @Value("${smartbin.depot.name:BBMP Central Depot — Hudson Circle}")
    private String depotName;

    @Value("${smartbin.depot.latitude:12.9611}")
    private double depotLat;

    @Value("${smartbin.depot.longitude:77.5850}")
    private double depotLng;

    public record MapCenter(double latitude, double longitude, double zoom) {
    }

    public record DepotPoint(double latitude, double longitude, String label) {
    }

    public record MapConfig(String city, String provider, boolean keyConfigured, String apiKey,
                            MapCenter center, DepotPoint depot, List<String> themes, String dashboardUrl) {
    }

    @GetMapping("/map")
    public ResponseEntity<MapConfig> map() {
        boolean configured = apiKey != null && !apiKey.isBlank();
        MapConfig config = new MapConfig(
                city,
                provider == null ? "mapbox" : provider.toLowerCase(),
                configured,
                configured ? apiKey.trim() : null,
                new MapCenter(depotLat, depotLng, 12.2),
                new DepotPoint(depotLat, depotLng, depotName),
                List.of("midnight", "streets", "satellite"),
                dashboardUrl(provider)
        );
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(config);
    }

    private String dashboardUrl(String provider) {
        if (provider == null) {
            return "https://account.mapbox.com/access-tokens/";
        }
        return switch (provider.toLowerCase()) {
            case "maptiler" -> "https://cloud.maptiler.com/account/keys/";
            default -> "https://account.mapbox.com/access-tokens/";
        };
    }
}
