package com.smartbin.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "workers")
@Getter
@Setter
@NoArgsConstructor
public class Worker {

    public enum Status { ON_DUTY, ON_ROUTE, OFF_DUTY }

    public enum Shift { MORNING, EVENING, NIGHT }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 120)
    private String fullName;

    @Column(length = 24)
    private String phone;

    @Column(length = 64)
    private String zone;

    @Column(length = 80)
    private String role = "Collection Crew";

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status = Status.ON_DUTY;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Shift shift = Shift.MORNING;

    private int tasksCompleted;

    private double rating = 4.5;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "vehicle_id")
    private Vehicle vehicle;

    public Worker(String fullName, String phone, String zone, String role, Shift shift, Vehicle vehicle) {
        this.fullName = fullName;
        this.phone = phone;
        this.zone = zone;
        this.role = role;
        this.shift = shift;
        this.vehicle = vehicle;
        this.status = vehicle != null ? Status.ON_DUTY : Status.ON_DUTY;
        this.tasksCompleted = 20 + (int) Math.round(Math.random() * 80);
        this.rating = Math.round((4.2 + Math.random() * 0.8) * 10) / 10.0;
    }
}
