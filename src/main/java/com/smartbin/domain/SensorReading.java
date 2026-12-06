package com.smartbin.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "sensor_readings", indexes = {
        @Index(name = "idx_reading_bin_time", columnList = "bin_id, recordedAt")
})
@Getter
@Setter
@NoArgsConstructor
public class SensorReading {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "bin_id", nullable = false)
    private Bin bin;

    private double fillLevel;

    private double temperatureC;

    private double batteryPercent;

    @Column(nullable = false)
    private Instant recordedAt;

    /** All readings in this build come from the built-in IoT simulator, never real hardware. */
    private boolean simulated = true;

    public SensorReading(Bin bin, double fillLevel, double temperatureC, double batteryPercent, Instant recordedAt) {
        this.bin = bin;
        this.fillLevel = fillLevel;
        this.temperatureC = temperatureC;
        this.batteryPercent = batteryPercent;
        this.recordedAt = recordedAt;
    }
}
