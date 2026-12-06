package com.smartbin.web;

import com.smartbin.service.AnalyticsService;
import com.smartbin.web.dto.Dtos.AnalyticsResponse;
import com.smartbin.web.dto.Dtos.DashboardSummary;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class DashboardApiController {

    private final AnalyticsService analytics;

    public DashboardApiController(AnalyticsService analytics) {
        this.analytics = analytics;
    }

    @GetMapping("/dashboard/summary")
    public DashboardSummary summary() {
        return analytics.summary();
    }

    @GetMapping("/analytics")
    public AnalyticsResponse analytics(@RequestParam(defaultValue = "30") int days) {
        return analytics.analytics(days);
    }
}
