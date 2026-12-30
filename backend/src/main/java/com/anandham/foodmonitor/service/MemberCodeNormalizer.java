package com.anandham.foodmonitor.service;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Normalizes Member IDs for duplicate checks so variants such as
 * {@code O001}, {@code o0001}, {@code O-01}, and {@code O1} are treated as the same ID.
 */
public final class MemberCodeNormalizer {

    private static final Pattern DIGITS_PATTERN = Pattern.compile("\\d+");

    private MemberCodeNormalizer() {
    }

    public static String normalizeDisplay(String raw) {
        return raw == null ? "" : raw.trim().toUpperCase(Locale.ROOT);
    }

    public static String canonicalKey(String raw) {
        if (raw == null) {
            return "";
        }
        String compact = raw.trim()
                .toUpperCase(Locale.ROOT)
                .replaceAll("[\\s\\-_./]+", "");
        Matcher matcher = DIGITS_PATTERN.matcher(compact);
        StringBuilder sb = new StringBuilder(compact.length());
        while (matcher.find()) {
            String digits = matcher.group();
            String stripped = digits.replaceFirst("^0+(?!$)", "");
            matcher.appendReplacement(sb, stripped);
        }
        matcher.appendTail(sb);
        return sb.toString();
    }
}
