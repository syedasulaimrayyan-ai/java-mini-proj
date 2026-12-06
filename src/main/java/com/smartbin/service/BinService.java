package com.smartbin.service;

import com.smartbin.domain.Bin;
import com.smartbin.domain.CollectionTask;
import com.smartbin.domain.SensorReading;
import com.smartbin.repo.BinRepository;
import com.smartbin.repo.CollectionTaskRepository;
import com.smartbin.repo.SensorReadingRepository;
import com.smartbin.web.dto.Dtos;
import com.smartbin.web.dto.Dtos.BinDetailDto;
import com.smartbin.web.dto.Dtos.BinDto;
import com.smartbin.web.dto.Dtos.PredictionDto;
import com.smartbin.web.dto.Dtos.ReadingDto;
import com.smartbin.web.dto.Dtos.TaskDto;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.stream.Stream;

@Service
@Transactional(readOnly = true)
public class BinService {

    private static final List<CollectionTask.Status> ACTIVE_STATUSES = List.of(
            CollectionTask.Status.PENDING,
            CollectionTask.Status.ASSIGNED,
            CollectionTask.Status.IN_PROGRESS);

    private final BinRepository bins;
    private final SensorReadingRepository readings;
    private final CollectionTaskRepository tasks;
    private final AlertService alertService;
    private final PredictionService predictionService;

    public BinService(BinRepository bins, SensorReadingRepository readings,
                      CollectionTaskRepository tasks, AlertService alertService,
                      PredictionService predictionService) {
        this.bins = bins;
        this.readings = readings;
        this.tasks = tasks;
        this.alertService = alertService;
        this.predictionService = predictionService;
    }

    public List<BinDto> list(String status, String zone, String wasteType, String q, String sort) {
        Stream<Bin> stream = bins.findAllByOrderByCodeAsc().stream();

        if (status != null && !status.isBlank() && !"ALL".equalsIgnoreCase(status)) {
            stream = stream.filter(b -> b.getStatus().name().equalsIgnoreCase(status));
        }
        if (zone != null && !zone.isBlank() && !"ALL".equalsIgnoreCase(zone)) {
            stream = stream.filter(b -> zone.equalsIgnoreCase(b.getZone()));
        }
        if (wasteType != null && !wasteType.isBlank() && !"ALL".equalsIgnoreCase(wasteType)) {
            stream = stream.filter(b -> b.getWasteType().name().equalsIgnoreCase(wasteType));
        }
        if (q != null && !q.isBlank()) {
            String needle = q.toLowerCase(Locale.ROOT);
            stream = stream.filter(b -> (b.getCode() + " " + b.getName() + " " + b.getZone() + " " + b.getAddress())
                    .toLowerCase(Locale.ROOT).contains(needle));
        }

        Comparator<Bin> order = switch (sort == null ? "" : sort) {
            case "fill_desc" -> Comparator.comparingDouble(Bin::getFillLevel).reversed();
            case "fill_asc" -> Comparator.comparingDouble(Bin::getFillLevel);
            case "name" -> Comparator.comparing(Bin::getName, String.CASE_INSENSITIVE_ORDER);
            case "zone" -> Comparator.comparing(Bin::getZone, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER));
            default -> Comparator.comparing(Bin::getCode);
        };

        return stream.sorted(order).map(this::toDto).toList();
    }

    public BinDetailDto detail(Long id) {
        Bin bin = require(id);
        List<ReadingDto> history = readings
                .findByBinIdAndRecordedAtAfterOrderByRecordedAtAsc(id, Instant.now().minus(24, ChronoUnit.HOURS))
                .stream()
                .map(r -> new ReadingDto(r.getRecordedAt(), round1(r.getFillLevel()),
                        round1(r.getTemperatureC()), r.isSimulated()))
                .toList();

        PredictionService.Result prediction = predictionService.predict(bin);
        PredictionDto predictionDto = new PredictionDto(
                prediction.ratePerHour(),
                prediction.hoursToFull(),
                prediction.predictedFullAt(),
                prediction.trend(),
                prediction.confidence(),
                prediction.projectedFill24h(),
                prediction.basis());

        List<Dtos.AlertDto> alertDtos = alertService.list(Boolean.FALSE).stream()
                .filter(a -> id.equals(a.binId()))
                .toList();

        TaskDto activeTask = tasks.findByBinIdAndStatusIn(id, ACTIVE_STATUSES).stream()
                .findFirst().map(this::toTaskDto).orElse(null);

        return new BinDetailDto(toDto(bin), history, alertDtos, activeTask, predictionDto);
    }

    public List<ReadingDto> readings(Long id, int hours) {
        require(id);
        return readings.findByBinIdAndRecordedAtAfterOrderByRecordedAtAsc(id, Instant.now().minus(hours, ChronoUnit.HOURS))
                .stream()
                .map(r -> new ReadingDto(r.getRecordedAt(), round1(r.getFillLevel()),
                        round1(r.getTemperatureC()), r.isSimulated()))
                .toList();
    }

    @Transactional
    public BinDto empty(Long id, Double collectedKg) {
        Bin bin = require(id);
        double kg = collectedKg != null && collectedKg > 0
                ? collectedKg
                : Math.max(1.5, bin.getFillLevel() / 100.0 * bin.getCapacityLiters() * 0.28);
        bin.setFillLevel(2 + Math.random() * 3);
        bin.setLastEmptiedAt(Instant.now());
        bin.setCollectionCount(bin.getCollectionCount() + 1);
        bin.setTotalCollectedKg(round1(bin.getTotalCollectedKg() + kg));
        bin.setStatus(Bin.Status.NORMAL);
        bin.setFillRatePerHour(Math.min(bin.getFillRatePerHour(), 1.4));
        bin.setPredictedFullAt(Instant.now().plus(72, ChronoUnit.HOURS));
        bins.save(bin);
        readings.save(new SensorReading(bin, bin.getFillLevel(), bin.getTemperatureC(),
                bin.getBatteryPercent(), Instant.now()));
        alertService.resolveForBin(id);
        return toDto(bin);
    }

    public Bin require(Long id) {
        return bins.findById(id).orElseThrow(() -> new NotFoundException("Dustbin " + id + " not found"));
    }

    public List<String> zones() {
        return bins.findAll().stream()
                .map(Bin::getZone)
                .filter(z -> z != null && !z.isBlank())
                .distinct()
                .sorted()
                .toList();
    }

    public BinDto toDto(Bin bin) {
        Double hoursToFull = null;
        if (bin.getPredictedFullAt() != null) {
            double h = Duration.between(Instant.now(), bin.getPredictedFullAt()).toMinutes() / 60.0;
            hoursToFull = round1(Math.max(0, h));
        }
        return new BinDto(
                bin.getId(),
                bin.getCode(),
                bin.getName(),
                bin.getZone(),
                bin.getAddress(),
                bin.getLatitude(),
                bin.getLongitude(),
                bin.getCapacityLiters(),
                round1(bin.getFillLevel()),
                bin.getStatus().name(),
                bin.getWasteType().name(),
                bin.isSensorOnline(),
                round1(bin.getBatteryPercent()),
                round1(bin.getTemperatureC()),
                round2(bin.getFillRatePerHour()),
                hoursToFull,
                bin.getPredictedFullAt(),
                bin.getLastEmptiedAt(),
                bin.getLastReadingAt(),
                round1(bin.getTotalCollectedKg()),
                bin.getCollectionCount(),
                bin.getInstalledAt(),
                bin.getNotes()
        );
    }

    public TaskDto toTaskDto(CollectionTask task) {
        Bin bin = task.getBin();
        var vehicle = task.getVehicle();
        var worker = task.getWorker();
        return new TaskDto(
                task.getId(),
                bin != null ? bin.getId() : null,
                bin != null ? bin.getCode() : null,
                bin != null ? bin.getName() : null,
                bin != null ? bin.getZone() : null,
                bin != null ? round1(bin.getFillLevel()) : 0,
                bin != null ? bin.getLatitude() : 0,
                bin != null ? bin.getLongitude() : 0,
                vehicle != null ? vehicle.getId() : null,
                vehicle != null ? vehicle.getLabel() : null,
                worker != null ? worker.getId() : null,
                worker != null ? worker.getFullName() : null,
                task.getStatus().name(),
                task.getPriority(),
                round2(task.getDistanceKm()),
                task.getEtaMinutes(),
                task.getScheduledAt(),
                task.getStartedAt(),
                task.getCompletedAt(),
                round1(task.getWasteKg()),
                task.getCreatedAt(),
                task.getNotes()
        );
    }

    private double round1(double v) {
        return Math.round(v * 10) / 10.0;
    }

    private double round2(double v) {
        return Math.round(v * 100) / 100.0;
    }
}
