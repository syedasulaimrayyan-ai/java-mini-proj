package com.smartbin.config;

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
import com.smartbin.service.AlertService;
import com.smartbin.service.PredictionService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;

/**
 * Seeds a full demo city the first time the application boots.
 * Coordinates are real Bengaluru locations, applied by {@link BengaluruCity}, which also
 * upgrades an existing Pune-based database in place so no history is lost.
 */
@Component
public class DataSeeder implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DataSeeder.class);
    private final Random random = new Random(42);

    private final BinRepository bins;
    private final VehicleRepository vehicles;
    private final WorkerRepository workers;
    private final CollectionTaskRepository tasks;
    private final SensorReadingRepository readings;
    private final AlertRepository alerts;
    private final AlertService alertService;
    private final PredictionService predictionService;

    public DataSeeder(BinRepository bins, VehicleRepository vehicles, WorkerRepository workers,
                      CollectionTaskRepository tasks, SensorReadingRepository readings,
                      AlertRepository alerts, AlertService alertService, PredictionService predictionService) {
        this.bins = bins;
        this.vehicles = vehicles;
        this.workers = workers;
        this.tasks = tasks;
        this.readings = readings;
        this.alerts = alerts;
        this.alertService = alertService;
        this.predictionService = predictionService;
    }

    private record Seed(String code, String name, String zone, String address, double lat, double lng,
                        Bin.WasteType type, int capacity, double fill, double rate, boolean online, String notes) {
    }

    @Override
    @Transactional
    public void run(String... args) {
        if (bins.count() > 0) {
            List<Bin> existing = bins.findAll();
            boolean aligned = BengaluruCity.isApplied(existing);
            int moved = BengaluruCity.apply(existing, vehicles.findAll(), workers.findAll());
            refreshAlertText();
            if (!aligned) {
                log.info("Existing demo data moved onto the Bengaluru city layout ({} bins re-positioned)", moved);
            } else {
                log.info("SmartBin data already present ({} bins) — city layout verified", bins.count());
            }
            return;
        }
        log.info("Seeding SmartBin demo city…");

        List<Bin> saved = seedBins();
        List<Vehicle> fleet = seedVehicles();
        List<Worker> crew = seedWorkers(fleet);
        BengaluruCity.apply(saved, fleet, crew);
        seedReadings(saved);
        seedHistory(saved, fleet, crew);
        seedOpenWork(saved, fleet, crew);
        seedAlerts(saved);

        log.info("Seed complete: {} bins, {} vehicles, {} workers, {} readings, {} collection tasks",
                saved.size(), fleet.size(), crew.size(), readings.countBySimulatedTrue(), tasks.count());
    }

    private List<Bin> seedBins() {
        List<Seed> seeds = List.of(
                new Seed("SB-1001", "FC Road — Deccan Corner", "Zone A · Central",
                        "Fergusson College Road, Deccan Gymkhana", 18.5210, 73.8410,
                        Bin.WasteType.GENERAL, 120, 42, 0.9, true, "High-footfall student corridor"),
                new Seed("SB-1002", "JM Road — Sambhaji Park", "Zone A · Central",
                        "Jangli Maharaj Road, Shivajinagar", 18.5229, 73.8472,
                        Bin.WasteType.RECYCLABLE, 180, 71, 1.4, true, "Segregated recycling station"),
                new Seed("SB-1003", "Shivajinagar Bus Stand", "Zone A · Central",
                        "Shivajinagar ST Depot, Platform 3", 18.5310, 73.8497,
                        Bin.WasteType.GENERAL, 240, 93, 2.2, true, "Transit hub — peak load 8–11 AM"),
                new Seed("SB-1004", "Laxmi Road — Tulshibaug", "Zone A · Central",
                        "Laxmi Road, Tulshibaug Market", 18.5145, 73.8558,
                        Bin.WasteType.ORGANIC, 120, 66, 1.1, true, "Market waste, twice-daily pickup"),
                new Seed("SB-1005", "MG Road — Camp", "Zone B · Camp",
                        "Mahatma Gandhi Road, Camp", 18.5163, 73.8790,
                        Bin.WasteType.GENERAL, 180, 55, 0.8, true, "Commercial high street"),
                new Seed("SB-1006", "East Street — Camp", "Zone B · Camp",
                        "East Street, Camp", 18.5122, 73.8817,
                        Bin.WasteType.GLASS, 120, 88, 1.9, true, "Glass bank near restaurant strip"),
                new Seed("SB-1007", "Koregaon Park — Lane 7", "Zone B · Camp",
                        "Lane 7, Koregaon Park", 18.5362, 73.8940,
                        Bin.WasteType.RECYCLABLE, 180, 34, 0.6, true, "Residential recycling point"),
                new Seed("SB-1008", "Bund Garden Road", "Zone B · Camp",
                        "Bund Garden Road, near Ruby Hall", 18.5333, 73.8785,
                        Bin.WasteType.GENERAL, 120, 74, 1.5, true, "Hospital vicinity"),
                new Seed("SB-1009", "Aundh — Bremen Chowk", "Zone C · West",
                        "Bremen Chowk, Aundh", 18.5590, 73.8076,
                        Bin.WasteType.ORGANIC, 240, 61, 1.0, true, "Ward garden waste collection"),
                new Seed("SB-1010", "Baner — Balewadi Stadium", "Zone C · West",
                        "Balewadi Sports Complex, Baner", 18.5679, 73.7769,
                        Bin.WasteType.GENERAL, 180, 47, 0.9, true, "Event venue — spikes on match days"),
                new Seed("SB-1011", "Kothrud — Karve Road", "Zone C · West",
                        "Karve Road, Kothrud Stand", 18.5010, 73.8140,
                        Bin.WasteType.RECYCLABLE, 120, 82, 1.7, true, "Dense residential block"),
                new Seed("SB-1012", "Sinhagad Road — Nanded City", "Zone C · West",
                        "Nanded City Township, Sinhagad Road", 18.4750, 73.8170,
                        Bin.WasteType.GENERAL, 120, 23, 0.5, true, "Township cluster, low load"),
                new Seed("SB-1013", "Swargate Bus Terminal", "Zone A · Central",
                        "Swargate ST Stand, Gate 2", 18.5012, 73.8615,
                        Bin.WasteType.GENERAL, 240, 96, 2.5, true, "Intercity terminal — highest load"),
                new Seed("SB-1014", "Hadapsar — Magarpatta", "Zone D · East",
                        "Magarpatta City, Hadapsar", 18.5089, 73.9260,
                        Bin.WasteType.ORGANIC, 180, 58, 0.9, true, "IT park food court"),
                new Seed("SB-1015", "Kalyani Nagar — Joggers Park", "Zone D · East",
                        "Joggers Park, Kalyani Nagar", 18.5484, 73.9046,
                        Bin.WasteType.GENERAL, 120, 37, 0.7, true, "Park perimeter bin"),
                new Seed("SB-1016", "Viman Nagar — Phoenix Mall", "Zone D · East",
                        "Phoenix Marketcity, Viman Nagar", 18.5679, 73.9143,
                        Bin.WasteType.RECYCLABLE, 240, 79, 1.6, true, "Retail mall service yard"),
                new Seed("SB-1017", "Wakad — Dange Chowk", "Zone C · West",
                        "Dange Chowk, Wakad", 18.5986, 73.7625,
                        Bin.WasteType.GENERAL, 180, 69, 1.2, true, "New growth corridor"),
                new Seed("SB-1018", "Pimpri — Chinchwad Station", "Zone C · West",
                        "Chinchwad Railway Station, Pimpri", 18.6298, 73.7997,
                        Bin.WasteType.GLASS, 120, 44, 0.8, false, "Sensor node under maintenance")
        );

        List<Bin> entities = new ArrayList<>();
        for (Seed seed : seeds) {
            Bin bin = new Bin(seed.code(), seed.name(), seed.zone(), seed.address(),
                    seed.lat(), seed.lng(), seed.capacity(), seed.fill(), seed.type());
            bin.setSensorOnline(seed.online());
            bin.setNotes(seed.notes());
            bin.setFillRatePerHour(seed.rate());
            bin.setStatus(statusFor(seed.fill(), seed.online()));
            bin.setPredictedFullAt(Instant.now().plusSeconds((long) (((100 - seed.fill()) / seed.rate()) * 3600)));
            bin.setLastEmptiedAt(Instant.now().minusSeconds(60L * 60 * (3 + random.nextInt(28))));
            bin.setCollectionCount(18 + random.nextInt(40));
            bin.setTotalCollectedKg(Math.round((240 + random.nextDouble() * 640) * 10) / 10.0);
            entities.add(bin);
        }
        return bins.saveAll(entities);
    }

    private List<Vehicle> seedVehicles() {
        List<Vehicle> fleet = List.of(
                new Vehicle("KA-01-WM-4211", "Eco Hauler 01", 4500, 12.9611, 77.5850,
                        Vehicle.Status.AVAILABLE, 82, "BBMP Central Depot — Hudson Circle"),
                new Vehicle("KA-01-WM-4212", "Eco Hauler 02", 3500, 12.9719, 77.6412,
                        Vehicle.Status.ON_ROUTE, 64, "BBMP East Depot — Indiranagar"),
                new Vehicle("KA-01-WM-4213", "Eco Hauler 03", 4500, 12.9345, 77.6266,
                        Vehicle.Status.AVAILABLE, 71, "BBMP South Depot — Koramangala"),
                new Vehicle("KA-01-WM-4214", "Eco Hauler 04", 3000, 13.0358, 77.5970,
                        Vehicle.Status.ON_ROUTE, 48, "BBMP North Depot — Hebbal"),
                new Vehicle("KA-01-WM-4215", "Eco Hauler 05", 3500, 12.9611, 77.5850,
                        Vehicle.Status.MAINTENANCE, 26, "BBMP Central Depot — Hudson Circle")
        );
        return vehicles.saveAll(fleet);
    }

    private List<Worker> seedWorkers(List<Vehicle> fleet) {
        List<Worker> crew = List.of(
                new Worker("Rohan Deshmukh", "+91 98860 11741", "Zone A · Central",
                        "Lead Collection Driver", Worker.Shift.MORNING, fleet.get(0)),
                new Worker("Priya Kulkarni", "+91 98450 23418", "Zone C · East",
                        "Collection Driver", Worker.Shift.MORNING, fleet.get(1)),
                new Worker("Aman Shaikh", "+91 99640 55120", "Zone B · South",
                        "Lead Collection Driver", Worker.Shift.EVENING, fleet.get(2)),
                new Worker("Neha Patil", "+91 90080 41265", "Zone D · North",
                        "Collection Driver", Worker.Shift.MORNING, fleet.get(3)),
                new Worker("Vikram Rao", "+91 90210 87332", "Zone A · Central",
                        "Sanitation Supervisor", Worker.Shift.NIGHT, null),
                new Worker("Sneha Iyer", "+91 98800 22019", "Zone E · West",
                        "Sorting Crew", Worker.Shift.EVENING, null),
                new Worker("Arjun More", "+91 99010 66540", "Zone C · East",
                        "Sorting Crew", Worker.Shift.MORNING, null),
                new Worker("Farah Khan", "+91 97400 90214", "Zone B · South",
                        "Sanitation Supervisor", Worker.Shift.NIGHT, null)
        );
        return workers.saveAll(crew);
    }

    private void seedReadings(List<Bin> allBins) {
        Instant now = Instant.now();
        List<SensorReading> batch = new ArrayList<>();
        for (Bin bin : allBins) {
            double rate = bin.getFillRatePerHour();
            for (int h = 48; h >= 0; h -= 2) {
                double fill = bin.getFillLevel() - rate * h * (0.85 + random.nextDouble() * 0.25);
                fill = Math.max(3, Math.min(100, fill));
                batch.add(new SensorReading(bin, Math.round(fill * 10) / 10.0,
                        Math.round((bin.getTemperatureC() + (random.nextDouble() - 0.5) * 3) * 10) / 10.0,
                        bin.getBatteryPercent(), now.minus(h, ChronoUnit.HOURS)));
            }
            bin.setLastReadingAt(now);
        }
        bins.saveAll(allBins);
        readings.saveAll(batch);
    }

    private void seedHistory(List<Bin> allBins, List<Vehicle> fleet, List<Worker> crew) {
        List<CollectionTask> history = new ArrayList<>();
        Instant now = Instant.now();

        for (int day = 30; day >= 1; day--) {
            int count = 5 + random.nextInt(5);
            for (int i = 0; i < count; i++) {
                Bin bin = allBins.get(random.nextInt(allBins.size()));
                Vehicle vehicle = fleet.get(random.nextInt(3));
                Worker worker = crew.get(random.nextInt(crew.size()));

                int hour = 6 + random.nextInt(13);
                Instant completedAt = now.minus(day, ChronoUnit.DAYS)
                        .truncatedTo(ChronoUnit.HOURS)
                        .plusSeconds(hour * 3600L + random.nextInt(3500));
                long durationMin = 12 + random.nextInt(28);

                CollectionTask task = new CollectionTask(bin, CollectionTask.Status.COMPLETED, completedAt);
                task.setVehicle(vehicle);
                task.setWorker(worker);
                task.setCreatedAt(completedAt.minus(2, ChronoUnit.HOURS));
                task.setStartedAt(completedAt.minus(durationMin, ChronoUnit.MINUTES));
                task.setCompletedAt(completedAt);
                task.setDistanceKm(Math.round((1.2 + random.nextDouble() * 7.4) * 100) / 100.0);
                task.setEtaMinutes((int) Math.round(6 + random.nextDouble() * 18));
                task.setWasteKg(Math.round((6 + random.nextDouble() * 32) * 10) / 10.0);
                task.setFillAtCollection(Math.round((58 + random.nextDouble() * 39) * 10) / 10.0);
                task.setPriority(random.nextInt(3) + 1);
                task.setRouteSource(random.nextBoolean() ? "OSRM" : "ESTIMATED");
                task.setNotes("Scheduled pickup — simulated route");
                history.add(task);
            }
        }
        tasks.saveAll(history);

        for (CollectionTask task : history) {
            Bin bin = task.getBin();
            bin.setCollectionCount(bin.getCollectionCount() + 1);
            bin.setTotalCollectedKg(Math.round((bin.getTotalCollectedKg() + task.getWasteKg()) * 10) / 10.0);
        }
        bins.saveAll(allBins);
    }

    private void seedOpenWork(List<Bin> allBins, List<Vehicle> fleet, List<Worker> crew) {
        Set<Long> used = new HashSet<>();
        List<Bin> urgent = allBins.stream()
                .filter(b -> b.getFillLevel() >= 60 && b.isSensorOnline())
                .sorted((a, b) -> Double.compare(b.getFillLevel(), a.getFillLevel()))
                .limit(5)
                .toList();

        int index = 0;
        for (Bin bin : urgent) {
            if (!used.add(bin.getId())) {
                continue;
            }
            CollectionTask task = new CollectionTask(bin, CollectionTask.Status.ASSIGNED, Instant.now().plusSeconds(1800));
            task.setPriority(bin.getFillLevel() >= 85 ? 1 : 2);
            task.setVehicle(fleet.get(index % 3));
            task.setWorker(crew.get(index % 4));
            task.setDistanceKm(Math.round((1.4 + random.nextDouble() * 4.5) * 100) / 100.0);
            task.setEtaMinutes(8 + random.nextInt(16));
            task.setRouteSource("ESTIMATED");
            task.setNotes("Prioritised by fill prediction (simulated sensor data)");
            tasks.save(task);
            index++;

            if (index == 3) {
                CollectionTask pending = new CollectionTask(allBins.get(allBins.size() - 2), CollectionTask.Status.PENDING,
                        Instant.now().plusSeconds(5400));
                pending.setPriority(2);
                pending.setDistanceKm(0);
                pending.setNotes("Awaiting vehicle assignment");
                tasks.save(pending);
            }
        }
    }

    private void seedAlerts(List<Bin> allBins) {
        for (Bin bin : allBins) {
            if (bin.getFillLevel() >= 85) {
                alertService.raise(bin, Alert.Type.CRITICAL_FILL, Alert.Severity.CRITICAL,
                        bin.getCode() + " at " + Math.round(bin.getFillLevel()) + "% capacity near " + bin.getName()
                                + " — dispatch a collection vehicle");
            } else if (bin.getFillLevel() >= 70) {
                alertService.raise(bin, Alert.Type.PREDICTED_OVERFLOW, Alert.Severity.WARNING,
                        bin.getCode() + " is filling fast (" + bin.getFillRatePerHour()
                                + "%/h) and may overflow within 8 hours");
            }
            if (!bin.isSensorOnline()) {
                alertService.raise(bin, Alert.Type.SENSOR_OFFLINE, Alert.Severity.WARNING,
                        "Sensor " + bin.getCode() + " is offline at " + bin.getName() + " — last reading "
                                + Math.round(bin.getFillLevel()) + "%");
            }
        }

        List<Alert> all = alerts.findAllByOrderByCreatedAtDesc();
        if (!all.isEmpty()) {
            Alert first = all.get(0);
            first.setCreatedAt(Instant.now().minusSeconds(60L * 60 * 5));
            alerts.save(first);
        }
    }

    /**
     * Alert messages embed the bin's street name, so they are rebuilt after a city migration.
     */
    private void refreshAlertText() {
        for (Alert alert : alerts.findAllByOrderByCreatedAtDesc()) {
            Bin bin = alert.getBin();
            if (bin == null) {
                continue;
            }
            String message = switch (alert.getType()) {
                case CRITICAL_FILL -> bin.getCode() + " at " + Math.round(bin.getFillLevel())
                        + "% capacity near " + bin.getName() + " — dispatch a collection vehicle";
                case PREDICTED_OVERFLOW -> bin.getCode() + " is filling fast (" + bin.getFillRatePerHour()
                        + "%/h) and may overflow within 8 hours";
                case SENSOR_OFFLINE -> "Sensor " + bin.getCode() + " is offline at " + bin.getName()
                        + " — last reading " + Math.round(bin.getFillLevel()) + "%";
                case MAINTENANCE -> "Maintenance required at " + bin.getCode() + " · " + bin.getName();
            };
            alert.setMessage(message);
        }
    }

    private Bin.Status statusFor(double fill, boolean online) {
        if (!online) {
            return Bin.Status.OFFLINE;
        }
        if (fill >= 85) {
            return Bin.Status.CRITICAL;
        }
        if (fill >= 65) {
            return Bin.Status.NEARLY_FULL;
        }
        return Bin.Status.NORMAL;
    }
}
