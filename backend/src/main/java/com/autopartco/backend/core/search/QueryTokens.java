package com.autopartco.backend.core.search;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/** Tokens limpios ({@code [a-z0-9-]}), su forma original y si van marcados con {@code #}. */
final class QueryTokens {
    private static final Pattern TOKEN_JUNK = Pattern.compile("[^a-z0-9-]+");

    final List<String> values = new ArrayList<>();
    final List<String> raws = new ArrayList<>();
    final List<Boolean> hashed = new ArrayList<>();
    boolean[] used = new boolean[0];

    static QueryTokens of(String normalized) {
        QueryTokens tokens = new QueryTokens();
        boolean pendingHash = false;
        for (String raw : normalized.split(" ")) {
            String clean = TOKEN_JUNK.matcher(raw).replaceAll("").replaceAll("^-+|-+$", "");
            if (clean.isEmpty()) {
                pendingHash |= raw.contains("#");
                continue;
            }
            tokens.add(tokens.size(), clean, raw, pendingHash || raw.startsWith("#"));
            pendingHash = false;
        }
        tokens.used = new boolean[tokens.size()];
        return tokens;
    }

    int size() {
        return values.size();
    }

    String get(int i) {
        return values.get(i);
    }

    boolean free(int i) {
        return i >= 0 && i < size() && !used[i];
    }

    void add(int at, String value, String raw, boolean hash) {
        values.add(at, value);
        raws.add(at, raw);
        hashed.add(at, hash);
    }

    /** Sustituye el token {@code i} por dos (solo antes de marcar nada). */
    void split(int i, String first, String second) {
        values.set(i, first);
        raws.set(i, first);
        add(i + 1, second, second, false);
        used = new boolean[size()];
    }
}
