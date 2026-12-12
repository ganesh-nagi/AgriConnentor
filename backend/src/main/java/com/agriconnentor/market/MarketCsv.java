package com.agriconnentor.market;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public final class MarketCsv {
    private MarketCsv() {}

    public static List<String> parseLine(String line) {
        var cells = new ArrayList<String>();
        var cell = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < line.length(); i++) {
            char current = line.charAt(i);
            if (current == '"') {
                if (quoted && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    cell.append('"');
                    i++;
                } else {
                    quoted = !quoted;
                }
            } else if (current == ',' && !quoted) {
                cells.add(cell.toString());
                cell.setLength(0);
            } else {
                cell.append(current);
            }
        }
        if (quoted) throw new IllegalArgumentException("Unclosed quoted CSV field");
        cells.add(cell.toString());
        return cells;
    }

    public static String normalizeHeader(String header) {
        return header.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
    }

    /** Normalizes the accepted regional CSV aliases; other states return null and are skipped. */
    public static String normalizeRegionalState(String state) {
        if (state == null) return null;
        String key = state.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-z]", "");
        return switch (key) {
            case "andhrapradesh", "andhrapradeshstate", "ap" -> "Andhra Pradesh";
            case "telangana", "telanganaa", "telanganastate", "telengana", "telenganastate", "tg", "ts" -> "Telangana";
            default -> null;
        };
    }
}
