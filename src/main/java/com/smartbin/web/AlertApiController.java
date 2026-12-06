package com.smartbin.web;

import com.smartbin.service.AlertService;
import com.smartbin.service.SimulationService;
import com.smartbin.web.dto.Dtos.AlertDto;
import com.smartbin.web.dto.Dtos.SimulationStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api")
public class AlertApiController {

    private final AlertService alerts;
    private final SimulationService simulation;

    public AlertApiController(AlertService alerts, SimulationService simulation) {
        this.alerts = alerts;
        this.simulation = simulation;
    }

    public record AckRequest(String acknowledgedBy) {
    }

    @GetMapping("/alerts")
    public List<AlertDto> list(@RequestParam(required = false) Boolean acknowledged) {
        return alerts.list(acknowledged);
    }

    @PostMapping("/alerts/{id}/acknowledge")
    public AlertDto acknowledge(@PathVariable Long id, @RequestBody(required = false) AckRequest request) {
        return alerts.acknowledge(id, request != null ? request.acknowledgedBy() : null);
    }

    @GetMapping("/simulation")
    public SimulationStatus simulation() {
        return simulation.status();
    }

    @PostMapping("/simulation/tick")
    public SimulationStatus tick() {
        simulation.tick();
        return simulation.status();
    }
}
