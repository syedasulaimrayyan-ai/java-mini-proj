package com.smartbin.web;

import com.smartbin.domain.Bin;
import com.smartbin.domain.Vehicle;
import com.smartbin.repo.BinRepository;
import com.smartbin.repo.VehicleRepository;
import com.smartbin.service.NotFoundException;
import com.smartbin.service.RouteService;
import com.smartbin.web.dto.Dtos.RoutePoint;
import com.smartbin.web.dto.Dtos.RouteResponse;
import com.smartbin.web.dto.Dtos.RouteStop;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Comparator;
import java.util.List;

@RestController
@RequestMapping("/api/routes")
public class RouteApiController {

    private final RouteService routes;
    private final BinRepository bins;
    private final VehicleRepository vehicles;

    @Value("${smartbin.depot.name:BBMP Central Depot — Hudson Circle}")
    private String depotName;

    @Value("${smartbin.depot.latitude:12.9611}")
    private double depotLat;

    @Value("${smartbin.depot.longitude:77.5850}")
    private double depotLng;

    public RouteApiController(RouteService routes, BinRepository bins, VehicleRepository vehicles) {
        this.routes = routes;
        this.bins = bins;
        this.vehicles = vehicles;
    }

    @GetMapping("/plan")
    public RouteResponse plan(@RequestParam(required = false) Long vehicleId,
                              @RequestParam(required = false) Double fromLat,
                              @RequestParam(required = false) Double fromLng,
                              @RequestParam Long toBinId) {
        Bin bin = bins.findById(toBinId)
                .orElseThrow(() -> new NotFoundException("Dustbin " + toBinId + " not found"));

        double startLat = depotLat;
        double startLng = depotLng;
        String startLabel = depotName;

        if (vehicleId != null) {
            Vehicle vehicle = vehicles.findById(vehicleId)
                    .orElseThrow(() -> new NotFoundException("Vehicle " + vehicleId + " not found"));
            startLat = vehicle.getLatitude();
            startLng = vehicle.getLongitude();
            startLabel = vehicle.getLabel() + " · " + vehicle.getRegistration();
        } else if (fromLat != null && fromLng != null) {
            startLat = fromLat;
            startLng = fromLng;
            startLabel = "Selected start point";
        }

        RouteService.Leg leg = routes.route(startLat, startLng, bin.getLatitude(), bin.getLongitude());
        String note = "OSRM".equals(leg.source())
                ? "Live driving route calculated on the OSRM road network."
                : "Routing service unreachable — the path is estimated from great-circle distance with a 1.32× urban road factor.";

        return new RouteResponse(
                leg.source(),
                "single",
                new RoutePoint(startLat, startLng, startLabel),
                new RoutePoint(bin.getLatitude(), bin.getLongitude(), bin.getCode() + " · " + bin.getName()),
                leg.distanceKm(),
                leg.durationMinutes(),
                leg.geometry(),
                List.of(),
                note
        );
    }

    @GetMapping("/optimize")
    public RouteResponse optimize(@RequestParam(required = false) Long vehicleId,
                                  @RequestParam(required = false) String zone,
                                  @RequestParam(defaultValue = "6") int limit) {
        double startLat = depotLat;
        double startLng = depotLng;
        String startLabel = depotName;

        if (vehicleId != null) {
            Vehicle vehicle = vehicles.findById(vehicleId)
                    .orElseThrow(() -> new NotFoundException("Vehicle " + vehicleId + " not found"));
            startLat = vehicle.getLatitude();
            startLng = vehicle.getLongitude();
            startLabel = vehicle.getLabel() + " · " + vehicle.getRegistration();
        }

        List<Bin> candidates = bins.findAll().stream()
                .filter(b -> b.getStatus() == Bin.Status.CRITICAL || b.getStatus() == Bin.Status.NEARLY_FULL)
                .filter(b -> zone == null || zone.isBlank() || "ALL".equalsIgnoreCase(zone) || zone.equalsIgnoreCase(b.getZone()))
                .sorted(Comparator.comparingDouble(Bin::getFillLevel).reversed())
                .limit(Math.max(2, Math.min(12, limit)))
                .toList();

        if (candidates.isEmpty()) {
            return new RouteResponse("ESTIMATED", "optimized",
                    new RoutePoint(startLat, startLng, startLabel), null, 0, 0,
                    List.of(), List.of(), "No bins currently need collection in this selection.");
        }

        RouteService.Optimization optimization = routes.optimize(startLat, startLng, candidates);
        List<RouteStop> stops = optimization.stops().stream()
                .map(s -> new RouteStop(
                        s.order(),
                        s.bin().getId(),
                        s.bin().getCode(),
                        s.bin().getName(),
                        s.bin().getLatitude(),
                        s.bin().getLongitude(),
                        Math.round(s.bin().getFillLevel() * 10) / 10.0,
                        s.legDistanceKm(),
                        s.etaMinutes()))
                .toList();

        double saving = optimization.naiveDistanceKm() > 0
                ? Math.max(0, (1 - optimization.totalDistanceKm() / optimization.naiveDistanceKm()) * 100)
                : 0;

        String note = String.format(
                "Nearest-neighbour optimisation over %d stops — %.1f km total, %.0f%% shorter than the default fill-level order.",
                stops.size(), optimization.totalDistanceKm(), saving);

        return new RouteResponse("ESTIMATED", "optimized",
                new RoutePoint(startLat, startLng, startLabel), null,
                optimization.totalDistanceKm(), optimization.totalDurationMinutes(),
                optimization.geometry(), stops, note);
    }
}
