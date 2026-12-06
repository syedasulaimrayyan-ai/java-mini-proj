package com.smartbin.web.dto;

import java.time.Instant;
import java.util.List;

/**
 * All API payloads live here as immutable records so the REST contract is easy to audit.
 */
public final class Dtos {

    private Dtos() {
    }

    /* ---------------- Bins ---------------- */

    public record BinDto(
            Long id,
            String code,
            String name,
            String zone,
            String address,
            double latitude,
            double longitude,
            int capacityLiters,
            double fillLevel,
            String status,
            String wasteType,
            boolean sensorOnline,
            double batteryPercent,
            double temperatureC,
            double fillRatePerHour,
            Double hoursToFull,
            Instant predictedFullAt,
            Instant lastEmptiedAt,
            Instant lastReadingAt,
            double totalCollectedKg,
            int collectionCount,
            Instant installedAt,
            String notes
    ) {
    }

    public record ReadingDto(Instant at, double fillLevel, double temperatureC, boolean simulated) {
    }

    public record PredictionDto(
            double fillRatePerHour,
            Double hoursToFull,
            Instant predictedFullAt,
            String trend,
            String confidence,
            double projectedFill24h,
            String basis
    ) {
    }

    public record BinDetailDto(
            BinDto bin,
            List<ReadingDto> readings,
            List<AlertDto> alerts,
            TaskDto activeTask,
            PredictionDto prediction
    ) {
    }

    /* ---------------- Fleet ---------------- */

    public record VehicleDto(
            Long id,
            String registration,
            String label,
            int capacityLiters,
            double latitude,
            double longitude,
            String status,
            double fuelPercent,
            double odometerKm,
            Instant lastServiceAt,
            String depotName,
            String driverName,
            long activeTasks
    ) {
    }

    public record WorkerDto(
            Long id,
            String fullName,
            String phone,
            String zone,
            String role,
            String status,
            String shift,
            int tasksCompleted,
            double rating,
            Long vehicleId,
            String vehicleLabel,
            long activeTasks
    ) {
    }

    public record TaskDto(
            Long id,
            Long binId,
            String binCode,
            String binName,
            String zone,
            double fillLevel,
            double latitude,
            double longitude,
            Long vehicleId,
            String vehicleLabel,
            Long workerId,
            String workerName,
            String status,
            int priority,
            double distanceKm,
            int etaMinutes,
            Instant scheduledAt,
            Instant startedAt,
            Instant completedAt,
            double wasteKg,
            Instant createdAt,
            String notes
    ) {
    }

    public record AlertDto(
            Long id,
            Long binId,
            String binCode,
            String binName,
            String severity,
            String type,
            String message,
            Instant createdAt,
            boolean acknowledged,
            Instant acknowledgedAt,
            String acknowledgedBy
    ) {
    }

    /* ---------------- Routing ---------------- */

    public record RoutePoint(double latitude, double longitude, String label) {
    }

    public record RouteStop(
            int order,
            Long binId,
            String code,
            String name,
            double latitude,
            double longitude,
            double fillLevel,
            double distanceFromPreviousKm,
            double etaMinutes
    ) {
    }

    public record RouteResponse(
            String source,
            String mode,
            RoutePoint from,
            RoutePoint to,
            double distanceKm,
            double durationMinutes,
            List<double[]> geometry,
            List<RouteStop> stops,
            String note
    ) {
    }

    /* ---------------- Dashboard & analytics ---------------- */

    public record DailyPoint(String label, String date, double value) {
    }

    public record StatusSlice(String label, long value, String color) {
    }

    public record ZoneStat(String zone, long bins, double avgFill, double wasteKg, long collections) {
    }

    public record BinRank(Long id, String code, String name, String zone, long collections,
                          double wasteKg, double fillLevel, String status) {
    }

    public record DashboardSummary(
            long totalBins,
            long normalBins,
            long nearlyFullBins,
            long criticalBins,
            long offlineBins,
            long pendingCollections,
            long activeCollections,
            long completedToday,
            long activeVehicles,
            long totalVehicles,
            long workersOnDuty,
            double avgFillLevel,
            double wasteCollectedTodayKg,
            double wasteCollected30dKg,
            long unacknowledgedAlerts,
            List<DailyPoint> wasteSeries,
            List<StatusSlice> statusBreakdown,
            List<ZoneStat> zones,
            List<AlertDto> recentAlerts,
            List<TaskDto> upcomingCollections,
            Instant generatedAt
    ) {
    }

    public record AnalyticsResponse(
            int days,
            List<DailyPoint> dailyWaste,
            List<DailyPoint> dailyCollections,
            List<StatusSlice> byWasteType,
            List<ZoneStat> byZone,
            List<BinRank> topBins,
            double totalWasteKg,
            long totalCollections,
            double avgWastePerCollection,
            double collectionEfficiency,
            double avgFillAtCollection,
            double avgCollectionMinutes,
            List<DailyPoint> fillTrend,
            Instant generatedAt
    ) {
    }

    public record SimulationStatus(
            boolean enabled,
            long tick,
            Instant lastTickAt,
            String intervalLabel,
            long readingsStored,
            String disclaimer
    ) {
    }

    public record MessageResponse(boolean success, String message) {
    }
}
