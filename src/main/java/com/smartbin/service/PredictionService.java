package com.smartbin.service;

import com.smartbin.domain.Bin;
import com.smartbin.domain.SensorReading;
import com.smartbin.repo.SensorReadingRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

/**
 * Predicts when a bin will become full using a least-squares fit over the last 24 hours of
 * simulated sensor readings. When there is not enough history it falls back to the bin's
 * learned fill rate.
 */
@Service
public class PredictionService {

    private final SensorReadingRepository readings;

    public PredictionService(SensorReadingRepository readings) {
        this.readings = readings;
    }

    public record Result(double ratePerHour, Double hoursToFull, Instant predictedFullAt,
                         String trend, String confidence, double projectedFill24h, String basis) {
    }

    @Transactional(readOnly = true)
    public Result predict(Bin bin) {
        Instant now = Instant.now();
        List<SensorReading> history = readings.findByBinIdAndRecordedAtAfterOrderByRecordedAtAsc(
                bin.getId(), now.minus(24, ChronoUnit.HOURS));

        double rate;
        String confidence;
        String basis;

        if (history.size() >= 4) {
            double[] fit = linearFit(history);
            rate = fit[0];
            double r2 = fit[1];
            confidence = r2 > 0.85 && history.size() >= 8 ? "High" : r2 > 0.55 ? "Medium" : "Low";
            basis = "Linear regression over " + history.size() + " simulated readings (24 h, R² "
                    + String.format("%.2f", r2) + ")";
        } else {
            rate = Math.max(0.2, bin.getFillRatePerHour());
            confidence = "Estimated";
            basis = "Learned zone fill rate (insufficient recent readings)";
        }

        if (rate < 0.03) {
            rate = 0.03;
        }
        if (rate > 24) {
            rate = 24;
        }

        double remaining = Math.max(0, 100 - bin.getFillLevel());
        double hours = remaining / rate;
        if (hours > 720) {
            hours = 720;
        }
        Instant predictedFullAt = now.plusSeconds(Math.round(hours * 3600));
        double projected24h = Math.min(100, bin.getFillLevel() + rate * 24);

        String trend = rate >= 2 ? "rising_fast" : rate >= 0.6 ? "rising" : "steady";

        return new Result(round2(rate), round1(hours), predictedFullAt, trend, confidence,
                round1(projected24h), basis);
    }

    /**
     * @return [slope per hour, r squared]
     */
    private double[] linearFit(List<SensorReading> history) {
        Instant start = history.get(0).getRecordedAt();
        int n = history.size();
        double sumX = 0, sumY = 0;
        for (SensorReading r : history) {
            sumX += hoursBetween(start, r.getRecordedAt());
            sumY += r.getFillLevel();
        }
        double meanX = sumX / n;
        double meanY = sumY / n;

        double sxx = 0, sxy = 0;
        for (SensorReading r : history) {
            double x = hoursBetween(start, r.getRecordedAt());
            sxx += (x - meanX) * (x - meanX);
            sxy += (x - meanX) * (r.getFillLevel() - meanY);
        }
        if (sxx == 0) {
            return new double[]{0, 0};
        }
        double slope = sxy / sxx;
        double intercept = meanY - slope * meanX;

        double ssRes = 0, ssTot = 0;
        for (SensorReading r : history) {
            double x = hoursBetween(start, r.getRecordedAt());
            double predicted = intercept + slope * x;
            ssRes += Math.pow(r.getFillLevel() - predicted, 2);
            ssTot += Math.pow(r.getFillLevel() - meanY, 2);
        }
        double r2 = ssTot == 0 ? 0 : Math.max(0, 1 - ssRes / ssTot);
        return new double[]{slope, r2};
    }

    private double hoursBetween(Instant from, Instant to) {
        return Duration.between(from, to).toMinutes() / 60.0;
    }

    private double round2(double v) {
        return Math.round(v * 100) / 100.0;
    }

    private double round1(double v) {
        return Math.round(v * 10) / 10.0;
    }
}
