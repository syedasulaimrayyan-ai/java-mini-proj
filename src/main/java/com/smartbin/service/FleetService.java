package com.smartbin.service;

import com.smartbin.domain.CollectionTask;
import com.smartbin.domain.Vehicle;
import com.smartbin.domain.Worker;
import com.smartbin.repo.CollectionTaskRepository;
import com.smartbin.repo.VehicleRepository;
import com.smartbin.repo.WorkerRepository;
import com.smartbin.web.dto.Dtos.VehicleDto;
import com.smartbin.web.dto.Dtos.WorkerDto;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@Transactional(readOnly = true)
public class FleetService {

    private static final List<CollectionTask.Status> ACTIVE = List.of(
            CollectionTask.Status.PENDING,
            CollectionTask.Status.ASSIGNED,
            CollectionTask.Status.IN_PROGRESS);

    private final VehicleRepository vehicles;
    private final WorkerRepository workers;
    private final CollectionTaskRepository tasks;

    public FleetService(VehicleRepository vehicles, WorkerRepository workers, CollectionTaskRepository tasks) {
        this.vehicles = vehicles;
        this.workers = workers;
        this.tasks = tasks;
    }

    public List<VehicleDto> vehicles() {
        return vehicles.findAllByOrderByLabelAsc().stream().map(this::toDto).toList();
    }

    public List<WorkerDto> workers() {
        return workers.findAllByOrderByFullNameAsc().stream().map(this::toDto).toList();
    }

    @Transactional
    public VehicleDto updateVehicleStatus(Long id, String status) {
        Vehicle vehicle = vehicles.findById(id)
                .orElseThrow(() -> new NotFoundException("Vehicle " + id + " not found"));
        vehicle.setStatus(Vehicle.Status.valueOf(status.toUpperCase()));
        return toDto(vehicles.save(vehicle));
    }

    @Transactional
    public WorkerDto updateWorkerStatus(Long id, String status) {
        Worker worker = workers.findById(id)
                .orElseThrow(() -> new NotFoundException("Worker " + id + " not found"));
        worker.setStatus(Worker.Status.valueOf(status.toUpperCase()));
        return toDto(workers.save(worker));
    }

    @Transactional
    public WorkerDto assignWorkerVehicle(Long id, Long vehicleId) {
        Worker worker = workers.findById(id)
                .orElseThrow(() -> new NotFoundException("Worker " + id + " not found"));
        Vehicle vehicle = vehicleId == null ? null : vehicles.findById(vehicleId)
                .orElseThrow(() -> new NotFoundException("Vehicle " + vehicleId + " not found"));
        worker.setVehicle(vehicle);
        if (vehicle != null && worker.getZone() == null) {
            worker.setZone("All zones");
        }
        return toDto(workers.save(worker));
    }

    public VehicleDto toDto(Vehicle vehicle) {
        String driver = workers.findAll().stream()
                .filter(w -> w.getVehicle() != null && w.getVehicle().getId().equals(vehicle.getId()))
                .map(Worker::getFullName)
                .findFirst()
                .orElse("Unassigned");
        long active = tasks.findByStatusInOrderByCreatedAtDesc(ACTIVE).stream()
                .filter(t -> t.getVehicle() != null && t.getVehicle().getId().equals(vehicle.getId()))
                .count();
        return new VehicleDto(
                vehicle.getId(),
                vehicle.getRegistration(),
                vehicle.getLabel(),
                vehicle.getCapacityLiters(),
                vehicle.getLatitude(),
                vehicle.getLongitude(),
                vehicle.getStatus().name(),
                vehicle.getFuelPercent(),
                vehicle.getOdometerKm(),
                vehicle.getLastServiceAt(),
                vehicle.getDepotName(),
                driver,
                active
        );
    }

    public WorkerDto toDto(Worker worker) {
        long active = tasks.findByWorkerIdAndStatusIn(worker.getId(), ACTIVE).size();
        return new WorkerDto(
                worker.getId(),
                worker.getFullName(),
                worker.getPhone(),
                worker.getZone(),
                worker.getRole(),
                worker.getStatus().name(),
                worker.getShift().name(),
                worker.getTasksCompleted(),
                worker.getRating(),
                worker.getVehicle() != null ? worker.getVehicle().getId() : null,
                worker.getVehicle() != null ? worker.getVehicle().getLabel() : "No vehicle",
                active
        );
    }
}
