package com.smartbin.config;

import com.smartbin.domain.Bin;
import com.smartbin.domain.Vehicle;
import com.smartbin.domain.Worker;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The demo fleet operates across real Bengaluru locations. The layout is applied to
 * seeded data and also re-applied to an existing database so every map marker, route
 * and zone label lines up with the real street network.
 */
final class BengaluruCity {

    record Loc(String name, String zone, String address, double lat, double lng) {
    }

    static final String DEPOT_NAME = "BBMP Central Depot — Hudson Circle";
    static final double DEPOT_LAT = 12.9611;
    static final double DEPOT_LNG = 77.5850;

    private static final Map<String, Loc> BINS = new LinkedHashMap<>();

    static {
        BINS.put("SB-1001", new Loc("MG Road — Trinity Circle", "Zone A · Central",
                "Mahatma Gandhi Road, Trinity Circle", 12.9733, 77.6200));
        BINS.put("SB-1002", new Loc("Brigade Road Junction", "Zone A · Central",
                "Brigade Road, near Residency Road", 12.9719, 77.6064));
        BINS.put("SB-1003", new Loc("Majestic — KSR City Station", "Zone A · Central",
                "Kempegowda Bus Station, Platform 3", 12.9779, 77.5713));
        BINS.put("SB-1004", new Loc("KR Market — City Market", "Zone A · Central",
                "Krishna Rajendra Market, Avenue Road", 12.9613, 77.5761));
        BINS.put("SB-1005", new Loc("Cubbon Park — Kasturba Road", "Zone A · Central",
                "Kasturba Road, Cubbon Park Gate", 12.9763, 77.5929));
        BINS.put("SB-1006", new Loc("Commercial Street", "Zone A · Central",
                "Commercial Street, Tasker Town", 12.9825, 77.6085));
        BINS.put("SB-1007", new Loc("Koramangala 5th Block", "Zone B · South",
                "80 Feet Road, Koramangala 5th Block", 12.9345, 77.6266));
        BINS.put("SB-1008", new Loc("Indiranagar — 100 Feet Road", "Zone C · East",
                "100 Feet Road, Indiranagar", 12.9719, 77.6412));
        BINS.put("SB-1009", new Loc("HSR Layout — Sector 2", "Zone B · South",
                "27th Main Road, HSR Layout Sector 2", 12.9121, 77.6446));
        BINS.put("SB-1010", new Loc("Jayanagar 4th Block", "Zone B · South",
                "4th Block, Jayanagar Shopping Complex", 12.9299, 77.5826));
        BINS.put("SB-1011", new Loc("Basavanagudi — Bull Temple Road", "Zone B · South",
                "Bull Temple Road, Basavanagudi", 12.9426, 77.5680));
        BINS.put("SB-1012", new Loc("Banashankari 2nd Stage", "Zone B · South",
                "Kathriguppe Main Road, Banashankari", 12.9250, 77.5468));
        BINS.put("SB-1013", new Loc("Hebbal — Esteem Mall", "Zone D · North",
                "Bellary Road, Hebbal Flyover", 13.0358, 77.5970));
        BINS.put("SB-1014", new Loc("Rajajinagar — Orion Mall", "Zone E · West",
                "Brigade Gateway, Rajajinagar", 12.9945, 77.5555));
        BINS.put("SB-1015", new Loc("Whitefield — Phoenix Marketcity", "Zone C · East",
                "Whitefield Main Road, Mahadevapura", 12.9959, 77.6974));
        BINS.put("SB-1016", new Loc("Marathahalli — Kalamandir", "Zone C · East",
                "Old Airport Road, Marathahalli", 12.9569, 77.7011));
        BINS.put("SB-1017", new Loc("Yeshwanthpur — Railway Station", "Zone D · North",
                "Yeshwanthpur Railway Station", 13.0230, 77.5540));
        BINS.put("SB-1018", new Loc("Electronic City — Phase 1", "Zone B · South",
                "Hosur Road, Electronic City Phase 1", 12.8452, 77.6602));
    }

    private static final double[][] VEHICLE_POSITIONS = {
            {12.9611, 77.5850},
            {12.9719, 77.6412},
            {12.9345, 77.6266},
            {13.0358, 77.5970},
            {12.9611, 77.5850}
    };

    private static final String[] VEHICLE_REGISTRATIONS = {
            "KA-01-WM-4211", "KA-01-WM-4212", "KA-01-WM-4213", "KA-01-WM-4214", "KA-01-WM-4215"
    };

    private static final String[] VEHICLE_DEPOTS = {
            DEPOT_NAME,
            "BBMP East Depot — Indiranagar",
            "BBMP South Depot — Koramangala",
            "BBMP North Depot — Hebbal",
            DEPOT_NAME
    };

    private static final String[] WORKER_ZONES = {
            "Zone A · Central",
            "Zone C · East",
            "Zone B · South",
            "Zone D · North",
            "Zone A · Central",
            "Zone E · West",
            "Zone C · East",
            "Zone B · South"
    };

    private BengaluruCity() {
    }

    static boolean isApplied(List<Bin> bins) {
        return !bins.isEmpty() && bins.stream().allMatch(b ->
                b.getLatitude() > 12.5 && b.getLatitude() < 13.3
                        && b.getLongitude() > 77.3 && b.getLongitude() < 77.9);
    }

    static int apply(List<Bin> bins, List<Vehicle> vehicles, List<Worker> workers) {
        int moved = 0;
        for (Bin bin : bins) {
            Loc loc = BINS.get(bin.getCode());
            if (loc == null) {
                continue;
            }
            boolean changed = Math.abs(bin.getLatitude() - loc.lat()) > 1e-6
                    || Math.abs(bin.getLongitude() - loc.lng()) > 1e-6
                    || !loc.name().equals(bin.getName());
            bin.setName(loc.name());
            bin.setZone(loc.zone());
            bin.setAddress(loc.address());
            bin.setLatitude(loc.lat());
            bin.setLongitude(loc.lng());
            if (changed) {
                moved++;
            }
        }
        for (int i = 0; i < vehicles.size(); i++) {
            Vehicle vehicle = vehicles.get(i);
            double[] position = VEHICLE_POSITIONS[i % VEHICLE_POSITIONS.length];
            vehicle.setLatitude(position[0]);
            vehicle.setLongitude(position[1]);
            vehicle.setRegistration(VEHICLE_REGISTRATIONS[i % VEHICLE_REGISTRATIONS.length]);
            vehicle.setDepotName(VEHICLE_DEPOTS[i % VEHICLE_DEPOTS.length]);
        }
        for (int i = 0; i < workers.size(); i++) {
            workers.get(i).setZone(WORKER_ZONES[i % WORKER_ZONES.length]);
        }
        return moved;
    }
}
