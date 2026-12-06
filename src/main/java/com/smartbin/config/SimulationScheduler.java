package com.smartbin.config;

import com.smartbin.service.SimulationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class SimulationScheduler {

    private static final Logger log = LoggerFactory.getLogger(SimulationScheduler.class);

    private final SimulationService simulation;

    public SimulationScheduler(SimulationService simulation) {
        this.simulation = simulation;
    }

    @Scheduled(initialDelayString = "12000", fixedDelayString = "${smartbin.simulation.interval-ms:20000}")
    public void runTick() {
        try {
            simulation.tick();
        } catch (Exception e) {
            log.warn("Simulation tick failed: {}", e.getMessage(), e);
        }
    }
}
