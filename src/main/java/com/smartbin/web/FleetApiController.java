package com.smartbin.web;

import com.smartbin.service.FleetService;
import com.smartbin.web.dto.Dtos.VehicleDto;
import com.smartbin.web.dto.Dtos.WorkerDto;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api")
public class FleetApiController {

    private final FleetService fleet;

    public FleetApiController(FleetService fleet) {
        this.fleet = fleet;
    }

    public record StatusRequest(String status) {
    }

    public record VehicleAssignmentRequest(Long vehicleId) {
    }

    @GetMapping("/vehicles")
    public List<VehicleDto> vehicles() {
        return fleet.vehicles();
    }

    @PatchMapping("/vehicles/{id}/status")
    public VehicleDto updateVehicle(@PathVariable Long id, @RequestBody StatusRequest request) {
        return fleet.updateVehicleStatus(id, request.status());
    }

    @GetMapping("/workers")
    public List<WorkerDto> workers() {
        return fleet.workers();
    }

    @PatchMapping("/workers/{id}/status")
    public WorkerDto updateWorker(@PathVariable Long id, @RequestBody StatusRequest request) {
        return fleet.updateWorkerStatus(id, request.status());
    }

    @PatchMapping("/workers/{id}/vehicle")
    public WorkerDto assignVehicle(@PathVariable Long id, @RequestBody VehicleAssignmentRequest request) {
        return fleet.assignWorkerVehicle(id, request.vehicleId());
    }
}
