package com.smartbin.service;

import com.smartbin.domain.Bin;
import com.smartbin.domain.CollectionTask;
import com.smartbin.domain.Vehicle;
import com.smartbin.domain.Worker;
import com.smartbin.repo.BinRepository;
import com.smartbin.repo.CollectionTaskRepository;
import com.smartbin.repo.VehicleRepository;
import com.smartbin.repo.WorkerRepository;
import com.smartbin.web.dto.Dtos.TaskDto;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

@Service
@Transactional(readOnly = true)
public class CollectionService {

    private static final List<CollectionTask.Status> ACTIVE = List.of(
            CollectionTask.Status.PENDING,
            CollectionTask.Status.ASSIGNED,
            CollectionTask.Status.IN_PROGRESS);

    private final CollectionTaskRepository tasks;
    private final BinRepository bins;
    private final VehicleRepository vehicles;
    private final WorkerRepository workers;
    private final BinService binService;
    private final RouteService routeService;

    public CollectionService(CollectionTaskRepository tasks, BinRepository bins, VehicleRepository vehicles,
                             WorkerRepository workers, BinService binService, RouteService routeService) {
        this.tasks = tasks;
        this.bins = bins;
        this.vehicles = vehicles;
        this.workers = workers;
        this.binService = binService;
        this.routeService = routeService;
    }

    public List<TaskDto> list(String status) {
        List<CollectionTask> found = (status == null || status.isBlank() || "ALL".equalsIgnoreCase(status))
                ? tasks.findAllByOrderByCreatedAtDesc()
                : tasks.findByStatusInOrderByCreatedAtDesc(List.of(CollectionTask.Status.valueOf(status.toUpperCase())));
        return found.stream().map(binService::toTaskDto).toList();
    }

    @Transactional
    public TaskDto create(Long binId, Integer priority, Long vehicleId, Long workerId) {
        Bin bin = bins.findById(binId).orElseThrow(() -> new NotFoundException("Dustbin " + binId + " not found"));
        if (tasks.existsByBinIdAndStatusIn(binId, ACTIVE)) {
            throw new IllegalStateException("Dustbin " + bin.getCode() + " already has an open collection task");
        }
        CollectionTask task = new CollectionTask(bin, CollectionTask.Status.PENDING, Instant.now());
        task.setPriority(priority != null ? priority : defaultPriority(bin.getFillLevel()));
        task.setNotes("Auto-prioritised from fill level " + Math.round(bin.getFillLevel()) + "% (simulated sensor)");
        tasks.save(task);
        if (vehicleId != null) {
            assign(task.getId(), vehicleId, workerId);
        }
        return binService.toTaskDto(task);
    }

    @Transactional
    public TaskDto assign(Long taskId, Long vehicleId, Long workerId) {
        CollectionTask task = require(taskId);
        if (task.getStatus() == CollectionTask.Status.COMPLETED || task.getStatus() == CollectionTask.Status.CANCELLED) {
            throw new IllegalStateException("Finished tasks cannot be reassigned");
        }
        Vehicle vehicle = vehicleId != null
                ? vehicles.findById(vehicleId).orElseThrow(() -> new NotFoundException("Vehicle " + vehicleId + " not found"))
                : task.getVehicle();
        Worker worker = workerId != null
                ? workers.findById(workerId).orElseThrow(() -> new NotFoundException("Worker " + workerId + " not found"))
                : task.getWorker();

        task.setVehicle(vehicle);
        task.setWorker(worker);
        if (task.getStatus() == CollectionTask.Status.PENDING) {
            task.setStatus(CollectionTask.Status.ASSIGNED);
        }

        if (vehicle != null) {
            RouteService.Leg leg = routeService.route(vehicle.getLatitude(), vehicle.getLongitude(),
                    task.getBin().getLatitude(), task.getBin().getLongitude());
            task.setDistanceKm(leg.distanceKm());
            task.setEtaMinutes(Math.max(1, (int) Math.round(leg.durationMinutes())));
            task.setRouteSource(leg.source());
            if (vehicle.getStatus() == Vehicle.Status.AVAILABLE) {
                vehicle.setStatus(Vehicle.Status.ON_ROUTE);
                vehicles.save(vehicle);
            }
        }
        if (worker != null) {
            task.setWorker(worker);
        }
        return binService.toTaskDto(tasks.save(task));
    }

    @Transactional
    public TaskDto start(Long taskId) {
        CollectionTask task = require(taskId);
        if (task.getStatus() == CollectionTask.Status.COMPLETED) {
            throw new IllegalStateException("Task is already completed");
        }
        task.setStatus(CollectionTask.Status.IN_PROGRESS);
        task.setStartedAt(Instant.now());
        if (task.getVehicle() != null) {
            Vehicle vehicle = task.getVehicle();
            vehicle.setStatus(Vehicle.Status.ON_ROUTE);
            vehicles.save(vehicle);
        }
        if (task.getWorker() != null) {
            Worker worker = task.getWorker();
            worker.setStatus(Worker.Status.ON_ROUTE);
            workers.save(worker);
        }
        return binService.toTaskDto(tasks.save(task));
    }

    @Transactional
    public TaskDto complete(Long taskId, Double wasteKg) {
        CollectionTask task = require(taskId);
        if (task.getStatus() == CollectionTask.Status.COMPLETED) {
            throw new IllegalStateException("Task is already completed");
        }
        Bin bin = task.getBin();
        double fill = bin.getFillLevel();
        double kg = wasteKg != null && wasteKg > 0
                ? wasteKg
                : Math.max(2.0, fill / 100.0 * bin.getCapacityLiters() * 0.3);

        task.setFillAtCollection(fill);
        task.setStatus(CollectionTask.Status.COMPLETED);
        task.setCompletedAt(Instant.now());
        if (task.getStartedAt() == null) {
            task.setStartedAt(task.getCompletedAt().minus(18, ChronoUnit.MINUTES));
        }
        task.setWasteKg(kg);
        task.setEtaMinutes(0);

        binService.empty(bin.getId(), kg);

        Vehicle vehicle = task.getVehicle();
        if (vehicle != null) {
            vehicle.setOdometerKm(Math.round((vehicle.getOdometerKm() + task.getDistanceKm()) * 10) / 10.0);
            vehicle.setFuelPercent(Math.max(6, Math.round((vehicle.getFuelPercent() - task.getDistanceKm() * 0.4) * 10) / 10.0));
            boolean busy = tasks.findByStatusInOrderByCreatedAtDesc(List.of(CollectionTask.Status.IN_PROGRESS)).stream()
                    .anyMatch(t -> !t.getId().equals(task.getId()) && t.getVehicle() != null
                            && t.getVehicle().getId().equals(vehicle.getId()));
            vehicle.setStatus(busy ? Vehicle.Status.ON_ROUTE : Vehicle.Status.AVAILABLE);
            vehicles.save(vehicle);
        }

        Worker worker = task.getWorker();
        if (worker != null) {
            worker.setTasksCompleted(worker.getTasksCompleted() + 1);
            worker.setStatus(Worker.Status.ON_DUTY);
            workers.save(worker);
        }

        return binService.toTaskDto(tasks.save(task));
    }

    @Transactional
    public TaskDto cancel(Long taskId) {
        CollectionTask task = require(taskId);
        if (task.getStatus() == CollectionTask.Status.COMPLETED) {
            throw new IllegalStateException("Completed tasks cannot be cancelled");
        }
        task.setStatus(CollectionTask.Status.CANCELLED);
        Vehicle vehicle = task.getVehicle();
        if (vehicle != null) {
            vehicle.setStatus(Vehicle.Status.AVAILABLE);
            vehicles.save(vehicle);
        }
        return binService.toTaskDto(tasks.save(task));
    }

    public CollectionTask require(Long id) {
        return tasks.findById(id).orElseThrow(() -> new NotFoundException("Collection task " + id + " not found"));
    }

    public long countByStatus(CollectionTask.Status status) {
        return tasks.countByStatus(status);
    }

    private int defaultPriority(double fill) {
        if (fill >= 85) {
            return 1;
        }
        if (fill >= 65) {
            return 2;
        }
        return 3;
    }
}
