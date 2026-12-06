package com.smartbin.repo;

import com.smartbin.domain.SensorReading;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;
import java.util.List;

public interface SensorReadingRepository extends JpaRepository<SensorReading, Long> {

    List<SensorReading> findTop120ByBinIdOrderByRecordedAtDesc(Long binId);

    List<SensorReading> findByBinIdAndRecordedAtAfterOrderByRecordedAtAsc(Long binId, Instant after);

    List<SensorReading> findByRecordedAtAfter(Instant after);

    long countByRecordedAtAfter(Instant after);

    long countBySimulatedTrue();

    @Modifying
    @Query("delete from SensorReading r where r.recordedAt < :cutoff")
    int deleteOlderThan(Instant cutoff);
}
