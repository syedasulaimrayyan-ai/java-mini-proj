package com.smartbin.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "vehicles")
@Getter
@Setter
@NoArgsConstructor
public class Vehicle {

    public enum Status { AVAILABLE, ON_ROUTE, MAINTENANCE, OFFLINE }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 32)
    private String registration;

    @Column(nullable = false, length = 80)
    private String label;

    private int capacityLiters = 4500;

    @Column(nullable = false)
    private double latitude;

    @Column(nullable = false)
    private double longitude;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status = Status.AVAILABLE;

    private double fuelPercent = 80;

    private double odometerKm;

    private Instant lastServiceAt;

    @Column(length = 120)
    private String depotName;

    private Instant createdAt = Instant.now();

    public Vehicle(String registration, String label, int capacityLiters, double latitude, double longitude,
                   Vehicle.Status status, double fuelPercent, String depotName) {
        this.registration = registration;
        this.label = label;
        this.capacityLiters = capacityLiters;
        this.latitude = latitude;
        this.longitude = longitude;
        this.status = status;
        this.fuelPercent = fuelPercent;
        this.depotName = depotName;
        this.odometerKm = 12000 + Math.round(Math.random() * 40000);
        this.lastServiceAt = Instant.now().minusSeconds(60L * 60 * 24 * (3 + (long) (Math.random() * 40)));
    }
}
