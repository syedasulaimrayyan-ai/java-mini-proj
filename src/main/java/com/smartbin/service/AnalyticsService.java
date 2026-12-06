package com.smartbin.service;

import com.smartbin.domain.Alert;
import com.smartbin.domain.Bin;
import com.smartbin.domain.CollectionTask;
import com.smartbin.domain.SensorReading;
import com.smartbin.domain.Vehicle;
import com.smartbin.domain.Worker;
import com.smartbin.repo.AlertRepository;
import com.smartbin.repo.BinRepository;
import com.smartbin.repo.CollectionTaskRepository;
import com.smartbin.repo.SensorReadingRepository;
import com.smartbin.repo.VehicleRepository;
import com.smartbin.repo.WorkerRepository;
import com.smartbin.web.dto.Dtos;
import com.smartbin.web.dto.Dtos.AnalyticsResponse;
import com.smartbin.web.dto.Dtos.BinRank;
import com.smartbin.web.dto.Dtos.DailyPoint;
import com.smartbin.web.dto.Dtos.DashboardSummary;
import com.smartbin.web.dto.Dtos.StatusSlice;
import com.smartbin.web.dto.Dtos.ZoneStat;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;

@Service
@Transactional(readOnly = true)
public class AnalyticsService {

    private static final ZoneId ZONE = ZoneId.systemDefault();
    private static final DateTimeFormatter DAY_LABEL = DateTimeFormatter.ofPattern("d MMM");

    private final BinRepository bins;
    private final CollectionTaskRepository tasks;
    private final VehicleRepository vehicles;
    private final WorkerRepository workers;
    private final AlertRepository alerts;
    private final SensorReadingRepository readings;
    private final BinService binService;
    private final AlertService alertService;

    public AnalyticsService(BinRepository bins, CollectionTaskRepository tasks, VehicleRepository vehicles,
                            WorkerRepository workers, AlertRepository alerts, SensorReadingRepository readings,
                            BinService binService, AlertService alertService) {
        this.bins = bins;
        this.tasks = tasks;
        this.vehicles = vehicles;
        this.workers = workers;
        this.alerts = alerts;
        this.readings = readings;
        this.binService = binService;
        this.alertService = alertService;
    }

    public DashboardSummary summary() {
        List<Bin> allBins = bins.findAll();
        Instant now = Instant.now();
        LocalDate today = LocalDate.now(ZONE);

        List<CollectionTask> completed = tasks.findByCompletedAtAfter(now.minus(60, ChronoUnit.DAYS));

        long completedToday = completed.stream()
                .filter(t -> t.getCompletedAt() != null && toDate(t.getCompletedAt()).equals(today))
                .count();
        double wasteToday = completed.stream()
                .filter(t -> t.getCompletedAt() != null && toDate(t.getCompletedAt()).equals(today))
                .mapToDouble(CollectionTask::getWasteKg).sum();
        double waste30 = completed.stream()
                .filter(t -> t.getCompletedAt() != null && t.getCompletedAt().isAfter(now.minus(30, ChronoUnit.DAYS)))
                .mapToDouble(CollectionTask::getWasteKg).sum();

        return new DashboardSummary(
                allBins.size(),
                allBins.stream().filter(b -> b.getStatus() == Bin.Status.NORMAL).count(),
                allBins.stream().filter(b -> b.getStatus() == Bin.Status.NEARLY_FULL).count(),
                allBins.stream().filter(b -> b.getStatus() == Bin.Status.CRITICAL).count(),
                allBins.stream().filter(b -> b.getStatus() == Bin.Status.OFFLINE).count(),
                tasks.countByStatus(CollectionTask.Status.PENDING),
                tasks.countByStatus(CollectionTask.Status.ASSIGNED) + tasks.countByStatus(CollectionTask.Status.IN_PROGRESS),
                completedToday,
                vehicles.countByStatus(Vehicle.Status.ON_ROUTE) + vehicles.countByStatus(Vehicle.Status.AVAILABLE),
                vehicles.count(),
                workers.countByStatus(Worker.Status.ON_DUTY) + workers.countByStatus(Worker.Status.ON_ROUTE),
                round1(allBins.stream().mapToDouble(Bin::getFillLevel).average().orElse(0)),
                round1(wasteToday),
                round1(waste30),
                alerts.countByAcknowledgedFalse(),
                dailySeries(completed, 14, true),
                statusBreakdown(allBins),
                zoneStats(allBins, completed),
                alertService.recent(6),
                tasks.findByStatusInOrderByCreatedAtDesc(List.of(
                                CollectionTask.Status.PENDING,
                                CollectionTask.Status.ASSIGNED,
                                CollectionTask.Status.IN_PROGRESS,
                                CollectionTask.Status.COMPLETED))
                        .stream()
                        .filter(t -> t.getStatus() != CollectionTask.Status.COMPLETED)
                        .sorted(Comparator.comparingInt(CollectionTask::getPriority)
                                .thenComparing(t -> t.getScheduledAt() == null ? Instant.MAX : t.getScheduledAt()))
                        .limit(8)
                        .map(binService::toTaskDto)
                        .toList(),
                now
        );
    }

    public AnalyticsResponse analytics(int days) {
        int window = Math.max(7, Math.min(90, days));
        Instant now = Instant.now();
        List<CollectionTask> completed = tasks.findByCompletedAtAfter(now.minus(window, ChronoUnit.DAYS));

        double totalWaste = completed.stream().mapToDouble(CollectionTask::getWasteKg).sum();
        double avgWaste = completed.isEmpty() ? 0 : totalWaste / completed.size();
        double avgFill = completed.isEmpty() ? 0
                : completed.stream().mapToDouble(CollectionTask::getFillAtCollection).average().orElse(0);
        double onTime = completed.isEmpty() ? 0
                : completed.stream().filter(t -> t.getFillAtCollection() < 85).count() * 100.0 / completed.size();
        double avgMinutes = completed.stream()
                .filter(t -> t.getCompletedAt() != null && t.getStartedAt() != null)
                .mapToDouble(t -> ChronoUnit.MINUTES.between(t.getStartedAt(), t.getCompletedAt()))
                .filter(v -> v > 0 && v < 600)
                .average().orElse(0);

        return new AnalyticsResponse(
                window,
                dailySeries(completed, window, true),
                dailySeries(completed, window, false),
                wasteTypeBreakdown(completed),
                zoneStats(bins.findAll(), completed),
                topBins(completed, window),
                round1(totalWaste),
                completed.size(),
                round1(avgWaste),
                round1(onTime),
                round1(avgFill),
                round1(avgMinutes),
                fillTrend(Math.min(window, 14)),
                now
        );
    }

    /* --------------------------- helpers --------------------------- */

    private List<DailyPoint> dailySeries(List<CollectionTask> completed, int days, boolean waste) {
        LocalDate today = LocalDate.now(ZONE);
        Map<LocalDate, Double> sums = new TreeMap<>();
        Map<LocalDate, Long> counts = new TreeMap<>();
        for (int i = days - 1; i >= 0; i--) {
            LocalDate date = today.minusDays(i);
            sums.put(date, 0.0);
            counts.put(date, 0L);
        }
        for (CollectionTask task : completed) {
            if (task.getCompletedAt() == null) {
                continue;
            }
            LocalDate date = toDate(task.getCompletedAt());
            if (sums.containsKey(date)) {
                sums.merge(date, task.getWasteKg(), Double::sum);
                counts.merge(date, 1L, Long::sum);
            }
        }
        List<DailyPoint> series = new ArrayList<>();
        sums.forEach((date, value) -> series.add(new DailyPoint(
                date.format(DAY_LABEL),
                date.toString(),
                round1(waste ? value : counts.get(date)))));
        return series;
    }

    private List<StatusSlice> statusBreakdown(List<Bin> allBins) {
        long normal = allBins.stream().filter(b -> b.getStatus() == Bin.Status.NORMAL).count();
        long nearly = allBins.stream().filter(b -> b.getStatus() == Bin.Status.NEARLY_FULL).count();
        long critical = allBins.stream().filter(b -> b.getStatus() == Bin.Status.CRITICAL).count();
        long offline = allBins.stream().filter(b -> b.getStatus() == Bin.Status.OFFLINE).count();
        return List.of(
                new StatusSlice("Normal", normal, "#10b981"),
                new StatusSlice("Nearly full", nearly, "#f59e0b"),
                new StatusSlice("Critical", critical, "#ef4444"),
                new StatusSlice("Offline", offline, "#64748b")
        );
    }

    private List<StatusSlice> wasteTypeBreakdown(List<CollectionTask> completed) {
        Map<String, Long> counts = new LinkedHashMap<>();
        counts.put("GENERAL", 0L);
        counts.put("RECYCLABLE", 0L);
        counts.put("ORGANIC", 0L);
        counts.put("GLASS", 0L);
        for (CollectionTask task : completed) {
            if (task.getBin() != null) {
                counts.merge(task.getBin().getWasteType().name(), 1L, Long::sum);
            }
        }
        List<String> colors = List.of("#34d399", "#60a5fa", "#a3e635", "#22d3ee");
        List<StatusSlice> slices = new ArrayList<>();
        int index = 0;
        for (Map.Entry<String, Long> entry : counts.entrySet()) {
            String label = entry.getKey().charAt(0) + entry.getKey().substring(1).toLowerCase();
            slices.add(new StatusSlice(label, entry.getValue(), colors.get(index++ % colors.size())));
        }
        return slices;
    }

    private List<ZoneStat> zoneStats(List<Bin> allBins, List<CollectionTask> completed) {
        Map<String, List<Bin>> byZone = allBins.stream()
                .filter(b -> b.getZone() != null)
                .collect(Collectors.groupingBy(Bin::getZone, TreeMap::new, Collectors.toList()));

        List<ZoneStat> stats = new ArrayList<>();
        byZone.forEach((zone, zoneBins) -> {
            double avg = zoneBins.stream().mapToDouble(Bin::getFillLevel).average().orElse(0);
            double waste = completed.stream()
                    .filter(t -> t.getBin() != null && zone.equals(t.getBin().getZone()))
                    .mapToDouble(CollectionTask::getWasteKg).sum();
            long collections = completed.stream()
                    .filter(t -> t.getBin() != null && zone.equals(t.getBin().getZone()))
                    .count();
            stats.add(new ZoneStat(zone, zoneBins.size(), round1(avg), round1(waste), collections));
        });
        return stats;
    }

    private List<BinRank> topBins(List<CollectionTask> completed, int days) {
        Map<Long, long[]> counts = new LinkedHashMap<>();
        Map<Long, Double> waste = new LinkedHashMap<>();
        for (CollectionTask task : completed) {
            if (task.getBin() == null) {
                continue;
            }
            Long id = task.getBin().getId();
            counts.computeIfAbsent(id, k -> new long[]{0})[0]++;
            waste.merge(id, task.getWasteKg(), Double::sum);
        }
        List<BinRank> ranks = new ArrayList<>();
        for (Bin bin : bins.findAll()) {
            long c = counts.getOrDefault(bin.getId(), new long[]{0})[0];
            if (c == 0) {
                continue;
            }
            ranks.add(new BinRank(bin.getId(), bin.getCode(), bin.getName(), bin.getZone(), c,
                    round1(waste.getOrDefault(bin.getId(), 0.0)), round1(bin.getFillLevel()),
                    bin.getStatus().name()));
        }
        ranks.sort(Comparator.comparingLong(BinRank::collections).reversed());
        return ranks.stream().limit(8).toList();
    }

    private List<DailyPoint> fillTrend(int days) {
        Instant from = Instant.now().minus(days, ChronoUnit.DAYS);
        List<SensorReading> recent = readings.findByRecordedAtAfter(from);
        Map<LocalDate, double[]> acc = new TreeMap<>();
        for (int i = days - 1; i >= 0; i--) {
            acc.put(LocalDate.now(ZONE).minusDays(i), new double[]{0, 0});
        }
        for (SensorReading reading : recent) {
            LocalDate date = toDate(reading.getRecordedAt());
            double[] bucket = acc.get(date);
            if (bucket != null) {
                bucket[0] += reading.getFillLevel();
                bucket[1] += 1;
            }
        }
        List<DailyPoint> trend = new ArrayList<>();
        acc.forEach((date, bucket) -> trend.add(new DailyPoint(
                date.format(DAY_LABEL), date.toString(),
                bucket[1] == 0 ? 0 : round1(bucket[0] / bucket[1]))));
        return trend;
    }

    private LocalDate toDate(Instant instant) {
        return instant.atZone(ZONE).toLocalDate();
    }

    private double round1(double v) {
        return Math.round(v * 10) / 10.0;
    }

    @SuppressWarnings("unused")
    private List<Dtos.AlertDto> unused() {
        return List.of();
    }
}
