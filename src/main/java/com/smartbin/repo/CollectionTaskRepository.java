package com.smartbin.repo;

import com.smartbin.domain.CollectionTask;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

public interface CollectionTaskRepository extends JpaRepository<CollectionTask, Long> {

    List<CollectionTask> findAllByOrderByCreatedAtDesc();

    List<CollectionTask> findByStatusOrderByPriorityAscScheduledAtAsc(CollectionTask.Status status);

    List<CollectionTask> findByStatusInOrderByCreatedAtDesc(Collection<CollectionTask.Status> statuses);

    List<CollectionTask> findByCompletedAtAfter(Instant after);

    long countByStatus(CollectionTask.Status status);

    boolean existsByBinIdAndStatusIn(Long binId, Collection<CollectionTask.Status> statuses);

    List<CollectionTask> findByBinIdAndStatusIn(Long binId, Collection<CollectionTask.Status> statuses);

    List<CollectionTask> findByWorkerIdAndStatusIn(Long workerId, Collection<CollectionTask.Status> statuses);
}
