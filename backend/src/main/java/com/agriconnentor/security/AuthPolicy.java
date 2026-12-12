package com.agriconnentor.security;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;

public final class AuthPolicy {
    private AuthPolicy() {}

    public static List<String> rolesFor(String accountType) {
        return switch (accountType) {
            case "SELLER" -> List.of("SELLER");
            case "BUYER" -> List.of("BUYER");
            case "SELLER_BUYER" -> List.of("SELLER", "BUYER");
            case "TRANSPORTER" -> List.of("TRANSPORTER");
            default -> throw new IllegalArgumentException("INVALID_ROLE_CONFIGURATION");
        };
    }

    public static void validatePassword(String password) {
        int bytes = password.getBytes(StandardCharsets.UTF_8).length;
        if (bytes < 10 || bytes > 72 || !password.matches("(?s).*[A-Za-z].*") || !password.matches("(?s).*[0-9].*")
                || List.of("password1234", "qwerty12345", "welcome1234").contains(password.toLowerCase(Locale.ROOT))) {
            throw new IllegalArgumentException("Password does not meet the account security requirements");
        }
    }
}
