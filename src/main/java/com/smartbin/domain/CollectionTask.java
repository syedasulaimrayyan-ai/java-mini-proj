package com.smartbin.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "collection_tasks", indexes = {
        @Index(name = "idx_task_status", columnList = "status"),
        @Index(name = "idx_task_completed", columnList = "completedAt")
})
@Getter
@Setter
@NoArgsConstructor
public class CollectionTask {

    public enum Status { PENDING, ASSIGNED, IN_PROGRESS, COMPLETED, CANCELLED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "bin_id", nullable = false)
    private Bin bin;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "vehicle_id")
    private Vehicle vehicle;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "worker_id")
    private Worker worker;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status = Status.PENDING;

    private int priority = 2;

    private double distanceKm;

    private int etaMinutes;

    @Column(length = 24)
    private String routeSource;

    private Instant scheduledAt;

    private Instant startedAt;

    private Instant completedAt;

    private double wasteKg;

    /** Fill level (percent) of the bin at the moment it was collected. */
    private double fillAtCollection;

    private Instant createdAt = Instant.now();

    @Column(length = 255)
    private String notes;

    public CollectionTask(Bin bin, Status status, Instant scheduledAt) {
        this.bin = bin;
        this.status = status;
        this.scheduledAt = scheduledAt;
    }
}
