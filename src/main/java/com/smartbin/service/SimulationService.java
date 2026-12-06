package com.smartbin.service;

import com.smartbin.domain.Alert;
import com.smartbin.domain.Bin;
import com.smartbin.domain.SensorReading;
import com.smartbin.repo.BinRepository;
import com.smartbin.repo.SensorReadingRepository;
import com.smartbin.web.dto.Dtos.SimulationStatus;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Simulated IoT layer. Every bin reports fill level, temperature and battery over time.
 * These values are generated in software — they are not hardware measurements.
 */
@Service
public class SimulationService {

    private static final Logger log = LoggerFactory.getLogger(SimulationService.class);

    private final BinRepository bins;
    private final SensorReadingRepository readings;
    private final PredictionService predictionService;
    private final AlertService alertService;
    private final AtomicLong ticks = new AtomicLong();

    @Value("${smartbin.simulation.enabled:true}")
    private boolean enabled;

    @Value("${smartbin.simulation.interval-ms:20000}")
    private long intervalMs;

    private volatile Instant lastTickAt;

    public SimulationService(BinRepository bins, SensorReadingRepository readings,
                             PredictionService predictionService, AlertService alertService) {
        this.bins = bins;
        this.readings = readings;
        this.predictionService = predictionService;
        this.alertService = alertService;
    }

    @Transactional
    public void tick() {
        if (!enabled) {
            return;
        }
        Instant now = Instant.now();
        double intervalHours = intervalMs / 3_600_000.0;
        long tick = ticks.incrementAndGet();
        List<Bin> all = bins.findAll();

        for (Bin bin : all) {
            if (Math.random() < 0.004 && bin.isSensorOnline()) {
                bin.setSensorOnline(false);
            } else if (Math.random() < 0.12 && !bin.isSensorOnline()) {
                bin.setSensorOnline(true);
            }

            if (!bin.isSensorOnline()) {
                bin.setStatus(Bin.Status.OFFLINE);
                bin.setLastReadingAt(now);
                bins.save(bin);
                alertService.raise(bin, Alert.Type.SENSOR_OFFLINE, Alert.Severity.WARNING,
                        "Sensor " + bin.getCode() + " stopped reporting at " + bin.getName()
                                + " — last fill reading " + Math.round(bin.getFillLevel()) + "%");
                continue;
            }

            double variation = 0.55 + Math.random() * 1.05;
            double growth = bin.getFillRatePerHour() * intervalHours * variation;

            // occasional real-world spike: a market closes, a festival, a busy street
            if (Math.random() < 0.06) {
                growth += 0.8 + Math.random() * 2.4;
            }

            double fill = Math.min(100, bin.getFillLevel() + growth);
            bin.setFillLevel(fill);
            bin.setTemperatureC(clamp(bin.getTemperatureC() + (Math.random() - 0.5) * 0.8, 16, 46));
            bin.setBatteryPercent(Math.max(4, round1(bin.getBatteryPercent() - 0.02 - Math.random() * 0.03)));
            bin.setLastReadingAt(now);
            bin.setStatus(statusFor(fill));

            if (tick % 3 == 0) {
                PredictionService.Result prediction = predictionService.predict(bin);
                bin.setFillRatePerHour(prediction.ratePerHour());
                bin.setPredictedFullAt(prediction.predictedFullAt());
            }

            bins.save(bin);
            readings.save(new SensorReading(bin, round1(fill), round1(bin.getTemperatureC()),
                    bin.getBatteryPercent(), now));

            if (fill >= 85) {
                alertService.raise(bin, Alert.Type.CRITICAL_FILL, Alert.Severity.CRITICAL,
                        bin.getCode() + " at " + Math.round(fill) + "% capacity near " + bin.getName()
                                + " — dispatch a collection vehicle");
            } else if (fill >= 62 && bin.getPredictedFullAt() != null
                    && bin.getPredictedFullAt().isBefore(now.plus(5, ChronoUnit.HOURS))) {
                alertService.raise(bin, Alert.Type.PREDICTED_OVERFLOW, Alert.Severity.WARNING,
                        bin.getCode() + " will reach capacity in under 5 hours (" + bin.getName() + ")");
            }
        }

        if (tick % 180 == 0) {
            int purged = readings.deleteOlderThan(now.minus(8, ChronoUnit.DAYS));
            log.info("Simulation tick {} — pruned {} old readings", tick, purged);
        }

        lastTickAt = now;
    }

    public SimulationStatus status() {
        return new SimulationStatus(
                enabled,
                ticks.get(),
                lastTickAt,
                (intervalMs / 1000) + "s",
                readings.countBySimulatedTrue(),
                "All fill levels, temperatures and battery values are simulated in software for this demo deployment. "
                        + "They are not measurements from physical bins."
        );
    }

    private Bin.Status statusFor(double fill) {
        if (fill >= 85) {
            return Bin.Status.CRITICAL;
        }
        if (fill >= 65) {
            return Bin.Status.NEARLY_FULL;
        }
        return Bin.Status.NORMAL;
    }

    private double clamp(double value, double min, double max) {
        return Math.max(min, Math.min(max, value));
    }

    private double round1(double v) {
        return Math.round(v * 10) / 10.0;
    }
}
