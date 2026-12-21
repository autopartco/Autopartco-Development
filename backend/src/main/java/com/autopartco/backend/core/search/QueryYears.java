package com.autopartco.backend.core.search;

import java.time.Year;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Años y rangos del texto de búsqueda («2015», «2010 a 2015», «'08», «modelo 08-13»); marca sus tokens como usados. */
final class QueryYears {
    /** Palabra que anuncia el año («modelo 2015», «año 08»): se descarta junto con el año. */
    static final Set<String> YEAR_WORDS = Set.of("modelo", "ano");
    /** Conectores de un rango de años («2010 a 2015»). */
    static final Set<String> RANGE_WORDS = Set.of("a", "al", "hasta");

    private static final Pattern YEAR = Pattern.compile("(19|20)\\d{2}");
    private static final Pattern YEAR_RANGE = Pattern.compile("((?:19|20)\\d{2})-((?:19|20)\\d{2})");
    private static final Pattern SHORT_YEAR = Pattern.compile("(\\d{2})(?:-(\\d{2}))?");
    /** Forma original de un año corto: sin puntos ni comas («1.6» no es «16»). */
    private static final Pattern RAW_SHORT_YEAR = Pattern.compile("'?\\d{2}(-'?\\d{2})?");

    private QueryYears() {
    }

    /** {@code [desde, hasta]} del primer año o rango de 4 dígitos, o de un año corto con apóstrofo («'08»). */
    static int[] find(QueryTokens tokens) {
        for (int i = 0; i < tokens.size(); i++) {
            if (tokens.used[i]) {
                continue;
            }
            String token = tokens.get(i);
            Matcher range = YEAR_RANGE.matcher(token);
            if (range.matches()) {
                int[] years = range(Integer.parseInt(range.group(1)), Integer.parseInt(range.group(2)));
                if (years != null) {
                    tokens.used[i] = true;
                    dropYearWord(tokens, i - 1);
                    return years;
                }
            }
            if (YEAR.matcher(token).matches() && validYear(Integer.parseInt(token))) {
                int from = Integer.parseInt(token);
                tokens.used[i] = true;
                dropYearWord(tokens, i - 1);
                int next = i + 1;
                if (tokens.free(next) && RANGE_WORDS.contains(tokens.get(next))) {
                    next++;
                }
                if (tokens.free(next) && YEAR.matcher(tokens.get(next)).matches()) {
                    int[] years = range(from, Integer.parseInt(tokens.get(next)));
                    if (years != null) {
                        for (int k = i + 1; k <= next; k++) {
                            tokens.used[k] = true;
                        }
                        return years;
                    }
                }
                return new int[] {from, from};
            }
        }
        for (int i = 0; i < tokens.size(); i++) {
            if (!tokens.used[i] && tokens.raws.get(i).startsWith("'")) {
                int[] years = shortYearAt(tokens, i);
                if (years != null) {
                    return years;
                }
            }
        }
        return null;
    }

    /** Año corto («08», «08-13», «08 a 13») en {@code start}, tras «modelo» o «año» opcionales. */
    static int[] findAfter(QueryTokens tokens, int start) {
        int i = start;
        if (tokens.free(i) && YEAR_WORDS.contains(tokens.get(i))) {
            i++;
        }
        int[] years = shortYearAt(tokens, i);
        if (years != null && i > start) {
            tokens.used[start] = true;
        }
        return years;
    }

    private static int[] shortYearAt(QueryTokens tokens, int i) {
        if (!tokens.free(i) || !RAW_SHORT_YEAR.matcher(tokens.raws.get(i)).matches()) {
            return null;
        }
        int[] years = shortYears(tokens.get(i));
        if (years == null) {
            return null;
        }
        tokens.used[i] = true;
        if (years[0] == years[1]) {
            int next = i + 1;
            if (tokens.free(next) && RANGE_WORDS.contains(tokens.get(next))) {
                next++;
            }
            if (tokens.free(next) && RAW_SHORT_YEAR.matcher(tokens.raws.get(next)).matches()) {
                int[] to = shortYears(tokens.get(next));
                int[] joined = to == null || to[0] != to[1] ? null : range(years[0], to[0]);
                if (joined != null) {
                    for (int k = i + 1; k <= next; k++) {
                        tokens.used[k] = true;
                    }
                    return joined;
                }
            }
        }
        return years;
    }

    /** «08» → 2008–2008, «08-13» → 2008–2013, o {@code null}. */
    static int[] shortYears(String token) {
        Matcher matcher = SHORT_YEAR.matcher(token);
        if (!matcher.matches()) {
            return null;
        }
        Integer from = expandShortYear(matcher.group(1));
        Integer to = matcher.group(2) == null ? from : expandShortYear(matcher.group(2));
        return from == null || to == null ? null : range(from, to);
    }

    /** {@code 00}–(año siguiente) → 20xx; {@code 50}–{@code 99} → 19xx; lo demás no es año. */
    private static Integer expandShortYear(String digits) {
        int value = Integer.parseInt(digits);
        int max = maxYear();
        if (value <= max % 100) {
            return 2000 + value;
        }
        return 1900 + value >= SearchQuery.MIN_YEAR ? 1900 + value : null;
    }

    private static int[] range(int from, int to) {
        int low = Math.min(from, to);
        int high = Math.max(from, to);
        return validYear(low) && validYear(high) ? new int[] {low, high} : null;
    }

    private static boolean validYear(int value) {
        return value >= SearchQuery.MIN_YEAR && value <= maxYear();
    }

    private static int maxYear() {
        return Year.now().getValue() + 1;
    }

    private static void dropYearWord(QueryTokens tokens, int i) {
        if (tokens.free(i) && YEAR_WORDS.contains(tokens.get(i))) {
            tokens.used[i] = true;
        }
    }
}
