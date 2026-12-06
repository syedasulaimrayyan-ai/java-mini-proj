package com.smartbin.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "bins", indexes = {
        @Index(name = "idx_bin_status", columnList = "status"),
        @Index(name = "idx_bin_zone", columnList = "zone")
})
@Getter
@Setter
@NoArgsConstructor
public class Bin {

    public enum WasteType { GENERAL, RECYCLABLE, ORGANIC, GLASS }

    public enum Status { NORMAL, NEARLY_FULL, CRITICAL, OFFLINE }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 24)
    private String code;

    @Column(nullable = false)
    private String name;

    @Column(length = 64)
    private String zone;

    @Column(length = 255)
    private String address;

    @Column(nullable = false)
    private double latitude;

    @Column(nullable = false)
    private double longitude;

    private int capacityLiters = 120;

    /** Fill level in percent (0 - 100). */
    private double fillLevel;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private WasteType wasteType = WasteType.GENERAL;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status = Status.NORMAL;

    private boolean sensorOnline = true;

    private double batteryPercent = 95;

    private double temperatureC = 27;

    /** Average fill growth in percent per hour, derived from sensor readings. */
    private double fillRatePerHour = 0.6;

    private double totalCollectedKg;

    private int collectionCount;

    private Instant installedAt;

    private Instant lastEmptiedAt;

    private Instant lastReadingAt;

    private Instant predictedFullAt;

    @Column(length = 255)
    private String notes;

    public Bin(String code, String name, String zone, String address, double latitude, double longitude,
               int capacityLiters, double fillLevel, WasteType wasteType) {
        this.code = code;
        this.name = name;
        this.zone = zone;
        this.address = address;
        this.latitude = latitude;
        this.longitude = longitude;
        this.capacityLiters = capacityLiters;
        this.fillLevel = fillLevel;
        this.wasteType = wasteType;
        this.installedAt = Instant.now().minusSeconds(60L * 60 * 24 * 180);
        this.lastEmptiedAt = Instant.now().minusSeconds(60L * 60 * 18);
        this.lastReadingAt = Instant.now();
        this.batteryPercent = 70 + Math.round(Math.random() * 30);
        this.temperatureC = 22 + Math.round(Math.random() * 12);
    }
}
