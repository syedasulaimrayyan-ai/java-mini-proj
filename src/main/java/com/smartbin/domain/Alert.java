package com.smartbin.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "alerts", indexes = @Index(name = "idx_alert_ack", columnList = "acknowledged"))
@Getter
@Setter
@NoArgsConstructor
public class Alert {

    public enum Severity { CRITICAL, WARNING, INFO }

    public enum Type { CRITICAL_FILL, PREDICTED_OVERFLOW, SENSOR_OFFLINE, MAINTENANCE }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "bin_id")
    private Bin bin;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 24)
    private Severity severity = Severity.INFO;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 24)
    private Type type = Type.CRITICAL_FILL;

    @Column(nullable = false, length = 320)
    private String message;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    private boolean acknowledged;

    private Instant acknowledgedAt;

    @Column(length = 120)
    private String acknowledgedBy;

    @Column(nullable = false)
    private boolean resolved;
}
