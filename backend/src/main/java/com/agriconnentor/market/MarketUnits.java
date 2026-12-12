package com.agriconnentor.market;

import java.math.BigDecimal;
import java.util.Locale;

public final class MarketUnits {
    private MarketUnits() {}
    public static BigDecimal factorToKilograms(String sourceUnit) {
        return switch (sourceUnit.trim().toUpperCase(Locale.ROOT)) {
            case "KG", "KILOGRAM", "KILOGRAMS" -> BigDecimal.ONE;
            case "QUINTAL", "QUINTALS" -> new BigDecimal("0.010000");
            case "TONNE", "TONNES", "MT" -> new BigDecimal("0.001000");
            default -> throw new IllegalArgumentException("Unsupported source unit");
        };
    }
}
