package com.smartbin.service;

import com.smartbin.domain.Alert;
import com.smartbin.domain.Bin;
import com.smartbin.repo.AlertRepository;
import com.smartbin.web.dto.Dtos.AlertDto;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

@Service
public class AlertService {

    private final AlertRepository alerts;

    public AlertService(AlertRepository alerts) {
        this.alerts = alerts;
    }

    /** Creates an alert unless an unacknowledged alert of the same type already exists for the bin. */
    @Transactional
    public Alert raise(Bin bin, Alert.Type type, Alert.Severity severity, String message) {
        if (alerts.existsByBinIdAndTypeAndAcknowledgedFalse(bin.getId(), type)) {
            return null;
        }
        Alert alert = new Alert();
        alert.setBin(bin);
        alert.setType(type);
        alert.setSeverity(severity);
        alert.setMessage(message);
        alert.setCreatedAt(Instant.now());
        alert.setAcknowledged(false);
        alert.setResolved(false);
        return alerts.save(alert);
    }

    @Transactional(readOnly = true)
    public List<AlertDto> list(Boolean acknowledged) {
        List<Alert> found = Boolean.FALSE.equals(acknowledged)
                ? alerts.findByAcknowledgedFalseOrderByCreatedAtDesc()
                : alerts.findAllByOrderByCreatedAtDesc();
        return found.stream().map(this::toDto).toList();
    }

    @Transactional(readOnly = true)
    public List<AlertDto> recent(int limit) {
        return alerts.findTop10ByOrderByCreatedAtDesc().stream().limit(limit).map(this::toDto).toList();
    }

    @Transactional
    public AlertDto acknowledge(Long id, String who) {
        Alert alert = alerts.findById(id).orElseThrow(() -> new NotFoundException("Alert " + id + " not found"));
        alert.setAcknowledged(true);
        alert.setAcknowledgedAt(Instant.now());
        alert.setAcknowledgedBy(who == null || who.isBlank() ? "Admin Console" : who);
        return toDto(alerts.save(alert));
    }

    @Transactional
    public void resolveForBin(Long binId) {
        for (Alert alert : alerts.findByBinIdAndResolvedFalseOrderByCreatedAtDesc(binId)) {
            alert.setResolved(true);
            if (!alert.isAcknowledged()) {
                alert.setAcknowledged(true);
                alert.setAcknowledgedAt(Instant.now());
                alert.setAcknowledgedBy("Auto-resolved on collection");
            }
            alerts.save(alert);
        }
    }

    @Transactional(readOnly = true)
    public long unacknowledgedCount() {
        return alerts.countByAcknowledgedFalse();
    }

    public AlertDto toDto(Alert a) {
        Bin bin = a.getBin();
        return new AlertDto(
                a.getId(),
                bin != null ? bin.getId() : null,
                bin != null ? bin.getCode() : null,
                bin != null ? bin.getName() : null,
                a.getSeverity().name(),
                a.getType().name(),
                a.getMessage(),
                a.getCreatedAt(),
                a.isAcknowledged(),
                a.getAcknowledgedAt(),
                a.getAcknowledgedBy()
        );
    }
}
