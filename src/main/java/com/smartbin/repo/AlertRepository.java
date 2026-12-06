package com.smartbin.repo;

import com.smartbin.domain.Alert;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface AlertRepository extends JpaRepository<Alert, Long> {

    List<Alert> findAllByOrderByCreatedAtDesc();

    List<Alert> findByAcknowledgedFalseOrderByCreatedAtDesc();

    List<Alert> findTop10ByOrderByCreatedAtDesc();

    long countByAcknowledgedFalse();

    boolean existsByBinIdAndTypeAndAcknowledgedFalse(Long binId, Alert.Type type);

    List<Alert> findByBinIdAndResolvedFalseOrderByCreatedAtDesc(Long binId);

    long countByResolvedFalse();
}
