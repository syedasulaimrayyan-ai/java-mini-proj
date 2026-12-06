package com.smartbin.web;

import com.smartbin.service.CollectionService;
import com.smartbin.web.dto.Dtos.TaskDto;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/collections")
public class CollectionApiController {

    private final CollectionService collections;

    public CollectionApiController(CollectionService collections) {
        this.collections = collections;
    }

    public record CreateTaskRequest(Long binId, Integer priority, Long vehicleId, Long workerId) {
    }

    public record AssignRequest(Long vehicleId, Long workerId) {
    }

    public record CompleteRequest(Double wasteKg) {
    }

    @GetMapping
    public List<TaskDto> list(@RequestParam(required = false) String status) {
        return collections.list(status);
    }

    @PostMapping
    public TaskDto create(@RequestBody CreateTaskRequest request) {
        return collections.create(request.binId(), request.priority(), request.vehicleId(), request.workerId());
    }

    @PostMapping("/{id}/assign")
    public TaskDto assign(@PathVariable Long id, @RequestBody AssignRequest request) {
        return collections.assign(id, request.vehicleId(), request.workerId());
    }

    @PostMapping("/{id}/start")
    public TaskDto start(@PathVariable Long id) {
        return collections.start(id);
    }

    @PostMapping("/{id}/complete")
    public TaskDto complete(@PathVariable Long id, @RequestBody(required = false) CompleteRequest request) {
        return collections.complete(id, request != null ? request.wasteKg() : null);
    }

    @PostMapping("/{id}/cancel")
    public TaskDto cancel(@PathVariable Long id) {
        return collections.cancel(id);
    }
}
